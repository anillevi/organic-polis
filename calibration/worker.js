/**
 * Worker thread for parallel 500-year Monte Carlo A/B calibration runs.
 */

import { parentPort, workerData } from 'node:worker_threads';
import { World, TICKS_PER_YEAR, VOCATION_LABELS } from '../sim/index.js';

function mean(arr) {
  return arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
}

function std(arr) {
  if (arr.length <= 1) return 0;
  const m = mean(arr);
  const v = arr.reduce((acc, x) => acc + (x - m) * (x - m), 0) / (arr.length - 1);
  return Math.sqrt(v);
}

function cohensD(a, b) {
  const ma = mean(a);
  const mb = mean(b);
  const sa = std(a);
  const sb = std(b);
  const pooled = Math.sqrt((sa * sa + sb * sb) * 0.5);
  if (pooled < 1e-6) return Math.abs(mb - ma) > 1e-6 ? (mb > ma ? 9.99 : -9.99) : 0;
  return (mb - ma) / pooled;
}

function assertFiniteWorld(w, tag) {
  const m = w.computeMetrics();
  for (const [k, v] of Object.entries(m)) {
    if (typeof v === 'number' && !Number.isFinite(v)) {
      throw new Error(`Non-finite metric ${k}=${v} in ${tag} at Year ${w.year}`);
    }
  }
  if (w.agents.length > 460) throw new Error(`Agent blowup (${w.agents.length}) in ${tag}`);
  if (w.dynasties.gravestones.length > 540) throw new Error(`Gravestone blowup (${w.dynasties.gravestones.length}) in ${tag}`);
  return m;
}

function maxGenerationOf(world) {
  let maxG = 1;
  for (const p of world.dynasties.people.values()) {
    if (p.generation > maxG) maxG = p.generation;
  }
  return maxG;
}

function pickSpotlightDynastyDivergence(wA, wB) {
  let best = null;
  let bestScore = -1;
  for (let id = 1; id <= 16; id++) {
    const dA = wA.dynasties.dynasties.get(id);
    const dB = wB.dynasties.dynasties.get(id);
    if (!dA || !dB) continue;

    const livA = wA.agents.filter((a) => a.alive && a.dynastyId === id);
    const livB = wB.agents.filter((a) => a.alive && a.dynastyId === id);
    if (livA.length === 0 && livB.length === 0) continue;

    const wSumA = livA.reduce((s, a) => s + a.wealth, 0);
    const wSumB = livB.reduce((s, a) => s + a.wealth, 0);
    const elevA = livA.length ? mean(livA.map((a) => wA.terrain.sample(wA.terrain.elevation, a.homeX, a.homeY))) : 0;
    const elevB = livB.length ? mean(livB.map((a) => wB.terrain.sample(wB.terrain.elevation, a.homeX, a.homeY))) : 0;
    const propsA = wA.buildings.list.filter((b) => b.state === 'active' && b.dynastyId === id).length;
    const propsB = wB.buildings.list.filter((b) => b.state === 'active' && b.dynastyId === id).length;
    const ruinsB = wB.buildings.list.filter((b) => b.state !== 'active' && b.dynastyId === id).length;

    const score =
      Math.abs(livA.length - livB.length) * 3 +
      Math.abs(wSumA - wSumB) * 0.02 +
      Math.abs(elevA - elevB) * 2.5 +
      (dA.primaryVocation !== dB.primaryVocation ? 8 : 0) +
      ((livA.length === 0) !== (livB.length === 0) ? 12 : 0);

    if (score > bestScore) {
      bestScore = score;
      best = {
        surname: dA.surname,
        livingA: livA.length,
        livingB: livB.length,
        wealthA: Math.round(wSumA),
        wealthB: Math.round(wSumB),
        vocA: VOCATION_LABELS[dA.primaryVocation] || dA.primaryVocation,
        vocB: VOCATION_LABELS[dB.primaryVocation] || dB.primaryVocation,
        elevA: elevA.toFixed(1),
        elevB: elevB.toFixed(1),
        propsA,
        propsB,
        ruinsB,
        extinctA: dA.extinctYear,
        extinctB: dB.extinctYear,
      };
    }
  }
  return best;
}

const { mode, seed, exp, seeds, forkYear, finalYear, serializedForks } = workerData;

if (mode === 'baseline') {
  const t0 = performance.now();
  const w = new World(seed).init();
  const cps = {};
  let minPop = 9999;
  let maxPop = 0;
  let forkSerialized = null;

  for (let yr = 10; yr <= finalYear; yr += 10) {
    w.step(TICKS_PER_YEAR * 10);
    const m = assertFiniteWorld(w, `baseline-seed-${seed}`);
    if (m.population < minPop) minPop = m.population;
    if (m.population > maxPop) maxPop = m.population;
    if (yr === forkYear) {
      forkSerialized = w.serialize();
    }
    if (yr === 50 || yr === 100 || yr === 200 || yr === 300 || yr === 400 || yr === 500) {
      cps[yr] = {
        ...m,
        maxGen: maxGenerationOf(w),
        totalPeople: w.dynasties.people.size,
        gravestones: w.dynasties.gravestones.length,
      };
    }
  }

  parentPort.postMessage({
    seed,
    minPop,
    maxPop,
    cps,
    forkSerialized,
    elapsed: ((performance.now() - t0) / 1000).toFixed(2),
  });
} else if (mode === 'experiment') {
  const t0 = performance.now();
  const runsA = [];
  const runsB = [];
  let spotlight = null;

  for (let idx = 0; idx < seeds.length; idx++) {
    const s = seeds[idx];
    const base = World.deserialize(serializedForks[s]);
    const wA = base.clone('Universe A');
    const wB = base.clone('Universe B');
    Object.assign(wA.params, exp.paramsA);
    Object.assign(wB.params, exp.paramsB);

    const remainingYears = finalYear - forkYear;
    for (let done = 0; done < remainingYears; done += 60) {
      const chunk = Math.min(60, remainingYears - done);
      wA.step(TICKS_PER_YEAR * chunk);
      wB.step(TICKS_PER_YEAR * chunk);
      assertFiniteWorld(wA, `${exp.id}-A-seed-${s}`);
      assertFiniteWorld(wB, `${exp.id}-B-seed-${s}`);
    }

    runsA.push(wA.computeMetrics());
    runsB.push(wB.computeMetrics());
    if (idx === 0) {
      spotlight = pickSpotlightDynastyDivergence(wA, wB);
    }
  }

  const metricsKeys = [
    'population', 'livingDynasties', 'gini', 'top3DynastyShare', 'meanWealth',
    'meanElevation', 'forestCover', 'roadMileage', 'active', 'ruins', 'sunken',
    'avgStories', 'urbanRadius', 'seawalls', 'manors', 'warehouses', 'townhouses', 'aqueducts',
  ];
  const summary = {};
  for (const k of metricsKeys) {
    const arrA = runsA.map((r) => r[k]);
    const arrB = runsB.map((r) => r[k]);
    summary[k] = {
      meanA: mean(arrA),
      stdA: std(arrA),
      meanB: mean(arrB),
      stdB: std(arrB),
      delta: mean(arrB) - mean(arrA),
      d: cohensD(arrA, arrB),
    };
  }

  parentPort.postMessage({
    exp,
    summary,
    spotlight,
    elapsed: ((performance.now() - t0) / 1000).toFixed(2),
  });
}

/**
 * Organic Polis — Core World Engine (Milestone A: Watershed, Agents, Dynasties & Instant Deep-Clone)
 */

import { SeededRNG } from './rng.js';
import { Terrain, GRID_SIZE } from './terrain.js';
import { DynastyManager } from './dynasty.js';
import {
  TICKS_PER_YEAR,
  createAgentState,
  chooseVocationForLocation,
  findSafeSite,
  stepAgentsMovementAndEconomy,
  stepDemographics,
} from './agents.js';

export const DEFAULT_PARAMS = {
  seaLevelOffset: 0.0,     // -1.0 .. +5.5 meters
  floodAmplitude: 0.45,    // 0.0 .. 2.5 meters
  rainfall: 0.58,          // 0.15 .. 1.0
  winterSeverity: 0.42,    // 0.1 .. 1.0
  taxPolicy: 'georgist',   // 'georgist' | 'feudal' | 'mercantile'
  resourceResilience: 0.65,// 0.1 .. 1.0
  plagueFriction: 0.35,    // 0.0 .. 1.0
};

export class World {
  constructor(seed = 1337, customParams = {}) {
    this.seed = seed >>> 0;
    this.rng = new SeededRNG(this.seed);
    this.params = { ...DEFAULT_PARAMS, ...customParams };
    this.tick = 0;
    this.year = 0;
    this.forkYear = null;
    this.label = 'Universe A';

    this.terrain = new Terrain(GRID_SIZE);
    this.dynasties = new DynastyManager();
    this.roads = null;      // Wired in Milestone B
    this.buildings = null;  // Wired in Milestone B
    this.agents = [];
    this.livingCount = 0;

    const n = GRID_SIZE * GRID_SIZE;
    this.landValue = new Float32Array(n);
    this.crowding = new Float32Array(n);
    this.sanitation = new Float32Array(n);

    this.market = { food: 1.0, fuel: 1.0, stone: 1.0, tools: 1.0 };
    this.chronicle = []; // Global notable city events [{ year, type, text, x, y, dynastyId }]
    this.telemetry = []; // Time-series snapshots every 2 years for Divergence HUD sparklines
  }

  init() {
    this.terrain.generate(this.seed);
    this._seedFoundingFamilies(16);
    this._recomputeFields();
    this.dynasties.recordCensus(0, this.agents, null, this.terrain);
    this._recordTelemetry();
    this.addChronicle('founding', 'Sixteen pioneer families settle the river valley and coastal estuary.', this.terrain.valleyCenter.x, this.terrain.valleyCenter.y, null);
    return this;
  }

  _seedFoundingFamilies(count = 16) {
    const t = this.terrain;
    for (let k = 0; k < count; k++) {
      // Cluster early founders organically near the mid-valley riverbanks and estuary delta
      const anchor = k % 3 === 0 ? t.riverMouth : t.valleyCenter;
      const site = findSafeSite(t, this.rng, false, anchor);
      const voc = chooseVocationForLocation(t, site.x, site.y, this.params, this.rng, this.market);
      const dyn = this.dynasties.createDynasty(this.rng, 0, voc);

      const pF = this.dynasties.createPerson(this.rng, {
        dynastyId: dyn.id,
        year: 0,
        age: this.rng.int(20, 29),
        sex: 'F',
        vocation: voc,
        generation: 1,
        x: site.x,
        y: site.y,
      });
      const pM = this.dynasties.createPerson(this.rng, {
        dynastyId: dyn.id,
        year: 0,
        age: this.rng.int(21, 31),
        sex: 'M',
        vocation: voc,
        generation: 1,
        x: site.x + 0.7,
        y: site.y + 0.6,
      });
      this.dynasties.recordMarriage(pF.id, pM.id, 0);

      const aF = createAgentState({
        id: pF.id,
        dynastyId: dyn.id,
        name: `${pF.firstName} ${pF.surname}`,
        age: 24,
        sex: 'F',
        vocation: voc,
        x: site.x,
        y: site.y,
        wealth: this.rng.range(38, 65),
      });
      const aM = createAgentState({
        id: pM.id,
        dynastyId: dyn.id,
        name: `${pM.firstName} ${pM.surname}`,
        age: 26,
        sex: 'M',
        vocation: voc,
        x: site.x + 0.7,
        y: site.y + 0.6,
        wealth: this.rng.range(38, 65),
      });
      aF.married = true;
      aM.married = true;
      aF.spouseId = aM.id;
      aM.spouseId = aF.id;

      this.agents.push(aF, aM);
      this.dynasties.addEvent(
        dyn.id,
        0,
        'founding',
        `Founders ${pF.firstName} & ${pM.firstName} ${dyn.surname} settled the valley as ${voc}s`,
        site.x,
        site.y
      );
    }
    this.livingCount = this.agents.length;
  }

  addChronicle(type, text, x, y, dynastyId = null) {
    this.chronicle.push({
      year: Math.round(this.year * 10) / 10,
      type,
      text,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      dynastyId,
    });
    if (this.chronicle.length > 160) {
      this.chronicle.splice(1, 1);
    }
  }

  step(ticks = 1) {
    for (let stepIdx = 0; stepIdx < ticks; stepIdx++) {
      this.tick++;
      this.year = this.tick / TICKS_PER_YEAR;

      // 1. Dynamic water, tides, seasonal floods, and mud
      this.terrain.updateWaterAndClimate(this.params, this.tick);

      // 2. Agent movement, supply chains, market exchange
      stepAgentsMovementAndEconomy(this);

      // 3. Roads decay / upgrades (Milestone B hook)
      if (this.roads) this.roads.step(this);

      // 4. Organic building growth / upgrades / ruins (Milestone B hook)
      if (this.buildings) this.buildings.step(this);

      // 5. Demographics & inheritance
      stepDemographics(this);

      // Count living
      let alive = 0;
      for (let i = 0; i < this.agents.length; i++) {
        if (this.agents[i].alive) alive++;
      }
      this.livingCount = alive;

      // 6. Ecological regrowth & spatial fields every 4 ticks
      if (this.tick % 4 === 0) {
        this.terrain.stepEcology(this.params);
        this._recomputeFields();
      }

      // 7. Telemetry every 2 years & Dynasty census every 5 years
      if (this.tick % (TICKS_PER_YEAR * 2) === 0) {
        this._recordTelemetry();
      }
      if (this.tick % (TICKS_PER_YEAR * 5) === 0) {
        this.dynasties.recordCensus(this.year, this.agents, this.buildings ? this.buildings.list : null, this.terrain);
      }
    }
  }

  _recomputeFields() {
    const s = this.terrain.size;
    // Gentle decay of landValue & reset crowding
    for (let i = 0; i < this.landValue.length; i++) {
      this.landValue[i] *= 0.96;
      this.crowding[i] = 0;
      this.sanitation[i] = 0;
    }

    // Populate crowding & landValue from living agents
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (!a.alive) continue;
      const cx = a.homeX | 0;
      const cy = a.homeY | 0;
      for (let dy = -3; dy <= 3; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= s) continue;
        for (let dx = -3; dx <= 3; dx++) {
          const nx = cx + dx;
          if (nx < 0 || nx >= s) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 > 10) continue;
          const w = 1 / (1 + d2 * 0.45);
          const idx = ny * s + nx;
          this.crowding[idx] = Math.min(1.5, this.crowding[idx] + w * 0.085);
          this.landValue[idx] = Math.min(1.0, this.landValue[idx] + w * (0.012 + Math.min(0.04, a.wealth * 0.00018)));
        }
      }
    }
  }

  computeMetrics() {
    const living = this.agents.filter((a) => a.alive);
    const pop = living.length;
    let wealthSum = 0;
    let elevSum = 0;
    const wealths = [];

    for (let i = 0; i < pop; i++) {
      const a = living[i];
      wealthSum += a.wealth;
      wealths.push(a.wealth);
      elevSum += this.terrain.sample(this.terrain.elevation, a.homeX, a.homeY);
    }

    // Gini coefficient of household wealth
    wealths.sort((a, b) => a - b);
    let gini = 0;
    if (pop > 1 && wealthSum > 0) {
      let num = 0;
      for (let i = 0; i < pop; i++) {
        num += (2 * (i + 1) - pop - 1) * wealths[i];
      }
      gini = num / (pop * wealthSum);
    }

    const livingDynasties = this.dynasties.getLivingDynastyCount(this.agents);
    const forestCover = this.terrain.getForestCoverRatio();
    const roadMileage = this.roads ? this.roads.getPavedMileage() : 0;
    const buildingStats = this.buildings
      ? this.buildings.getStats()
      : { active: 0, ruins: 0, avgStories: 1, seawalls: 0, manors: 0, warehouses: 0, townhouses: 0 };

    return {
      year: Math.round(this.year * 10) / 10,
      population: pop,
      livingDynasties,
      totalDynasties: this.dynasties.dynasties.size,
      gini: Math.round(gini * 1000) / 1000,
      meanWealth: pop > 0 ? Math.round((wealthSum / pop) * 10) / 10 : 0,
      meanElevation: pop > 0 ? Math.round((elevSum / pop) * 100) / 100 : 0,
      forestCover: Math.round(forestCover * 1000) / 1000,
      roadMileage: Math.round(roadMileage * 10) / 10,
      ...buildingStats,
    };
  }

  _recordTelemetry() {
    this.telemetry.push(this.computeMetrics());
    if (this.telemetry.length > 260) {
      this.telemetry.shift();
    }
  }

  /**
   * Instantaneous 100% deterministic deep-clone for Split-Screen Parallel Universe Forking.
   */
  clone(newLabel = 'Universe B') {
    const w = new World(this.seed, this.params);
    w.rng = this.rng.clone();
    w.tick = this.tick;
    w.year = this.year;
    w.forkYear = this.year;
    w.label = newLabel;
    w.terrain = this.terrain.clone();
    w.dynasties = this.dynasties.clone();
    w.roads = this.roads ? this.roads.clone() : null;
    w.buildings = this.buildings ? this.buildings.clone() : null;
    w.agents = this.agents.map((a) => ({
      ...a,
      waypoints: a.waypoints.map((wp) => [wp[0], wp[1]]),
    }));
    w.livingCount = this.livingCount;
    w.landValue.set(this.landValue);
    w.crowding.set(this.crowding);
    w.sanitation.set(this.sanitation);
    w.market = { ...this.market };
    w.chronicle = this.chronicle.map((c) => ({ ...c }));
    w.telemetry = this.telemetry.map((t) => ({ ...t }));
    return w;
  }

  serialize() {
    return {
      seed: this.seed,
      rng: this.rng.serialize(),
      params: { ...this.params },
      tick: this.tick,
      year: this.year,
      forkYear: this.forkYear,
      label: this.label,
      terrain: this.terrain.serialize(),
      dynasties: this.dynasties.serialize(),
      roads: this.roads ? this.roads.serialize() : null,
      buildings: this.buildings ? this.buildings.serialize() : null,
      agents: this.agents.map((a) => ({
        ...a,
        waypoints: a.waypoints.map((wp) => [wp[0], wp[1]]),
      })),
      livingCount: this.livingCount,
      landValue: Array.from(this.landValue),
      crowding: Array.from(this.crowding),
      sanitation: Array.from(this.sanitation),
      market: { ...this.market },
      chronicle: this.chronicle.map((c) => ({ ...c })),
      telemetry: this.telemetry.map((t) => ({ ...t })),
    };
  }

  static deserialize(data) {
    const w = new World(data.seed, data.params);
    w.rng = SeededRNG.deserialize(data.rng);
    w.tick = data.tick;
    w.year = data.year;
    w.forkYear = data.forkYear;
    w.label = data.label;
    w.terrain = Terrain.deserialize(data.terrain);
    w.dynasties = DynastyManager.deserialize(data.dynasties);
    w.agents = data.agents.map((a) => ({
      ...a,
      waypoints: a.waypoints.map((wp) => [wp[0], wp[1]]),
    }));
    w.livingCount = data.livingCount;
    w.landValue.set(data.landValue);
    w.crowding.set(data.crowding);
    w.sanitation.set(data.sanitation);
    w.market = { ...data.market };
    w.chronicle = data.chronicle.map((c) => ({ ...c }));
    w.telemetry = data.telemetry.map((t) => ({ ...t }));
    return w;
  }
}

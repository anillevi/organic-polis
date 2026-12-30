/**
 * Organic Polis — Full Deterministic World Engine
 * Integrates:
 *  - Procedural Watershed Terrain (erosion, rivers, floodplains, forests, stone/iron)
 *  - Desire-Path Road Physics (footstep erosion, regrowth, bridges, harbor piers)
 *  - Zero-Grid Organic Architecture & Ruin Cycles (contour/road alignment, quarrying)
 *  - Multi-Century Dynasty & Bloodline Tracker (family trees, inheritance, gravestones)
 *  - Autonomous Supply-Chain Agents & Instant Deep-Clone Timeline Forking
 */

import { SeededRNG } from './rng.js';
import { Terrain, GRID_SIZE } from './terrain.js';
import { DynastyManager } from './dynasty.js';
import { RoadNetwork } from './roads.js';
import { BuildingManager } from './buildings.js';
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

export const AB_EXPERIMENTS = [
  {
    id: 'sea-rise',
    name: 'Stable Coast vs. +4m Sea Rise',
    shortName: '+4m Sea Rise',
    description: 'Drowns low-lying harbors into sunken ruins, triggering coastal seawalls and uphill terraced migration.',
    paramsA: { seaLevelOffset: 0.0, floodAmplitude: 0.4 },
    paramsB: { seaLevelOffset: 4.0, floodAmplitude: 1.75 },
  },
  {
    id: 'georgist-vs-feudal',
    name: 'Georgist Land Tax vs. Feudal Dynasties',
    shortName: 'Georgist vs. Feudal',
    description: 'Compares compact vertical guild townhouses & preserved greenbelts against entrenched aristocratic manors and high wealth Gini.',
    paramsA: { taxPolicy: 'georgist' },
    paramsB: { taxPolicy: 'feudal' },
  },
  {
    id: 'mercantile-vs-feudal',
    name: 'Free-Port Mercantile vs. Feudal Extraction',
    shortName: 'Mercantile vs. Feudal',
    description: 'Contrasts booming estuary docklands, harbor warehouses & merchant guilds against feudal land rents.',
    paramsA: { taxPolicy: 'mercantile' },
    paramsB: { taxPolicy: 'feudal' },
  },
  {
    id: 'deforestation-drought',
    name: 'Lush Resilience vs. Dust-Bowl Deforestation',
    shortName: 'Lush vs. Dust Bowl',
    description: 'Low soil resilience and drought turn logging and farming into barren eroded slopes and pioneer exodus.',
    paramsA: { resourceResilience: 0.85, rainfall: 0.68 },
    paramsB: { resourceResilience: 0.14, rainfall: 0.22 },
  },
  {
    id: 'sanitation-vs-plague',
    name: 'Mild Climate vs. Harsh Winter & Crowding Plague',
    shortName: 'Plague & Hard Winter',
    description: 'Extreme crowding friction and bitter winters punish slums, driving aqueducts, fuel scarcity, and dynastic churn.',
    paramsA: { plagueFriction: 0.12, winterSeverity: 0.25 },
    paramsB: { plagueFriction: 0.92, winterSeverity: 0.90 },
  },
];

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
    this.roads = new RoadNetwork(GRID_SIZE);
    this.buildings = new BuildingManager();
    this.agents = [];
    this.livingCount = 0;

    const n = GRID_SIZE * GRID_SIZE;
    this.landValue = new Float32Array(n);
    this.crowding = new Float32Array(n);
    this.sanitation = new Float32Array(n);

    this.market = { food: 1.0, fuel: 1.0, stone: 1.0, tools: 1.0 };
    this.chronicle = [];
    this.telemetry = [];
  }

  init() {
    this.terrain.generate(this.seed);
    this.buildings.marketCenter = { ...this.terrain.valleyCenter };
    this._seedFoundingFamilies(16);
    this._recomputeFields();
    this.dynasties.recordCensus(0, this.agents, this.buildings.list, this.terrain);
    this._recordTelemetry();
    this.addChronicle(
      'founding',
      'Sixteen founding families arrive in the watershed valley and coastal estuary.',
      this.terrain.valleyCenter.x,
      this.terrain.valleyCenter.y,
      null
    );
    return this;
  }

  _seedFoundingFamilies(count = 16) {
    const t = this.terrain;
    for (let k = 0; k < count; k++) {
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

      // Seed initial pioneer hut aligned to local contour
      const hutId = this.buildings.nextId++;
      this.buildings.list.push({
        id: hutId,
        type: voc === 'farmer' ? 'farm' : voc === 'woodcutter' ? 'lodge' : 'hut',
        state: 'active',
        x: site.x,
        y: site.y,
        angle: t.contourAngle(site.x, site.y),
        radius: voc === 'farmer' ? 1.8 : 1.32,
        stories: 1,
        dynastyId: dyn.id,
        ownerId: pF.id,
        builtYear: 0,
        ruinedYear: null,
        abandonedSince: null,
        ruinIntegrity: 1.0,
        overgrowth: 0.0,
        label: `House ${dyn.surname} Founding Homestead`,
      });
      dyn.propertiesBuilt++;

      const aF = createAgentState({
        id: pF.id,
        dynastyId: dyn.id,
        name: `${pF.firstName} ${pF.surname}`,
        age: 24,
        sex: 'F',
        vocation: voc,
        x: site.x,
        y: site.y,
        wealth: this.rng.range(42, 68),
        homeId: hutId,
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
        wealth: this.rng.range(42, 68),
        homeId: hutId,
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

      // 1. Dynamic water, tides, seasonal floods, and mud (every 2 ticks for high throughput)
      if (this.tick % 2 === 1) {
        this.terrain.updateWaterAndClimate(this.params, this.tick);
      }

      // 2. Agent movement, supply chains, market exchange & desire-path footstep wear
      stepAgentsMovementAndEconomy(this);

      // 3. Desire-path regrowth, road tier upgrades, automatic bridges & piers
      if (this.tick % 2 === 0) {
        this.roads.step(this);
      }

      // 4. Organic zero-grid parcel construction, vertical upgrades, seawalls, aqueducts & ruins
      this.buildings.step(this);

      // 5. Demographics, marriages, births, deaths, inheritance & burials
      stepDemographics(this);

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
        this.dynasties.recordCensus(this.year, this.agents, this.buildings.list, this.terrain);
      }
    }
  }

  _recomputeFields() {
    const s = this.terrain.size;
    for (let i = 0; i < this.landValue.length; i++) {
      this.landValue[i] *= 0.94;
      this.crowding[i] = 0;
      this.sanitation[i] = 0;
    }

    // Active buildings & desire paths raise local land value & crowding
    for (let i = 0; i < this.buildings.list.length; i++) {
      const b = this.buildings.list[i];
      if (b.state !== 'active') continue;
      const cx = b.x | 0;
      const cy = b.y | 0;
      const lvBoost =
        b.type === 'townhouse' ? 0.045 * b.stories
        : b.type === 'warehouse' ? 0.06
        : b.type === 'manor' || b.type === 'citadel' ? 0.055
        : b.type === 'workshop' || b.type === 'watermill' ? 0.035
        : 0.015;
      const crowdBoost = b.type === 'hut' ? 0.14 : b.type === 'townhouse' ? 0.09 : 0.04;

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
          this.landValue[idx] = Math.min(1.0, this.landValue[idx] + w * lvBoost);
          this.crowding[idx] = Math.min(1.6, this.crowding[idx] + w * crowdBoost);
        }
      }
    }

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (!a.alive) continue;
      const idx = this.terrain.idx(a.homeX, a.homeY);
      this.crowding[idx] = Math.min(1.6, this.crowding[idx] + 0.075);
      this.landValue[idx] = Math.min(1.0, this.landValue[idx] + Math.min(0.03, a.wealth * 0.00014));
    }

    // Re-apply seawall & aqueduct civic buffs
    this.buildings._applyCivicFields(this);
  }

  /**
   * Computes a comprehensive snapshot of urban morphology, economy, and dynasty metrics.
   */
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

    // Gini coefficient across living households
    wealths.sort((a, b) => a - b);
    let gini = 0;
    if (pop > 1 && wealthSum > 0) {
      let num = 0;
      for (let i = 0; i < pop; i++) {
        num += (2 * (i + 1) - pop - 1) * wealths[i];
      }
      gini = num / (pop * wealthSum);
    }

    // Also measure dynasty wealth concentration (top-3 dynasty wealth share)
    const dynWealth = new Map();
    for (let i = 0; i < pop; i++) {
      const a = living[i];
      dynWealth.set(a.dynastyId, (dynWealth.get(a.dynastyId) || 0) + a.wealth);
    }
    const sortedDynW = Array.from(dynWealth.values()).sort((a, b) => b - a);
    const top3Share =
      wealthSum > 0
        ? sortedDynW.slice(0, 3).reduce((acc, v) => acc + v, 0) / wealthSum
        : 0;

    const livingDynasties = this.dynasties.getLivingDynastyCount(this.agents);
    const forestCover = this.terrain.getForestCoverRatio();
    const roadMileage = this.roads.getPavedMileage();
    const buildingStats = this.buildings.getStats();

    return {
      year: Math.round(this.year * 10) / 10,
      population: pop,
      livingDynasties,
      totalDynasties: this.dynasties.dynasties.size,
      gini: Math.round(gini * 1000) / 1000,
      top3DynastyShare: Math.round(top3Share * 1000) / 1000,
      meanWealth: pop > 0 ? Math.round((wealthSum / pop) * 10) / 10 : 0,
      meanElevation: pop > 0 ? Math.round((elevSum / pop) * 100) / 100 : 0,
      forestCover: Math.round(forestCover * 1000) / 1000,
      roadMileage: Math.round(roadMileage * 10) / 10,
      bridges: this.roads.bridges.filter((b) => !b.collapsed).length,
      piers: this.roads.piers.filter((p) => !p.submerged).length,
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
    w.roads = this.roads.clone();
    w.buildings = this.buildings.clone();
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
      roads: this.roads.serialize(),
      buildings: this.buildings.serialize(),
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
    w.roads = RoadNetwork.deserialize(data.roads);
    w.buildings = BuildingManager.deserialize(data.buildings);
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

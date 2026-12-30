/**
 * Desire-Path Road Physics & Automatic Infrastructure Engine
 *
 * Every footstep and cart trip wears down vegetation on continuous terrain cells:
 *   0: Natural ground
 *   1: Trampled grass
 *   2: Dirt path
 *   3: Gravel lane
 *   4: Cobblestone street
 *   5: Grand paved avenue
 *
 * Unused trails regrow organically into meadow/brush. Bottleneck river crossings
 * automatically spawn Wooden Footbridges -> Stone Arch Bridges, and active
 * estuary shorelines automatically spawn Harbor Piers.
 */

import { GRID_SIZE } from './terrain.js';

export const ROAD_TIER_NAMES = [
  'Natural Ground',
  'Trampled Grass',
  'Dirt Path',
  'Gravel Lane',
  'Cobblestone Street',
  'Grand Paved Avenue',
];

export class RoadNetwork {
  constructor(size = GRID_SIZE) {
    this.size = size;
    const n = size * size;
    this.wear = new Float32Array(n);           // Continuous traffic wear (0 .. 150)
    this.trafficWealth = new Float32Array(n);  // Rolling traveler wealth along cell
    this.roadTier = new Uint8Array(n);         // 0..5 emergent road tier
    this.crossingWear = new Float32Array(n);   // River-ford crossing wear
    this.shoreWear = new Float32Array(n);      // Coastal landing wear
    this.bridgeMask = new Uint8Array(n);       // 1 = bridge span cell for O(1) A* check
    this.bridges = [];                         // [{ id, x0, y0, x1, y1, cx, cy, tier, builtYear, traffic, collapsed }]
    this.piers = [];                           // [{ id, x, y, waterX, waterY, angle, tier, builtYear, traffic, submerged }]
    this.nextBridgeId = 1;
    this.nextPierId = 1;
  }

  /**
   * Bilinearly deposits continuous footstep or cart wear along segment (x0,y0) -> (x1,y1).
   */
  depositTraffic(x0, y0, x1, y1, amount = 1.0, travelerWealth = 30) {
    const s = this.size;
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(dist * 1.4));
    const perStep = (amount * 0.72) / Math.max(1, steps * 0.55);
    const wealthDeposit = Math.min(2.5, travelerWealth * 0.012);

    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      const ix = px | 0;
      const iy = py | 0;
      if (ix < 1 || iy < 1 || ix >= s - 2 || iy >= s - 2) continue;

      const fx = px - ix;
      const fy = py - iy;
      const i00 = iy * s + ix;

      // Smooth 2x2 bilinear splat so curved paths never look grid-staircased
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      this.wear[i00] = Math.min(150, this.wear[i00] + perStep * w00);
      this.wear[i00 + 1] = Math.min(150, this.wear[i00 + 1] + perStep * w10);
      this.wear[i00 + s] = Math.min(150, this.wear[i00 + s] + perStep * w01);
      this.wear[i00 + s + 1] = Math.min(150, this.wear[i00 + s + 1] + perStep * w11);

      this.trafficWealth[i00] = Math.min(120, this.trafficWealth[i00] + wealthDeposit * w00);
      this.trafficWealth[i00 + 1] = Math.min(120, this.trafficWealth[i00 + 1] + wealthDeposit * w10);
      this.trafficWealth[i00 + s] = Math.min(120, this.trafficWealth[i00 + s] + wealthDeposit * w01);
      this.trafficWealth[i00 + s + 1] = Math.min(120, this.trafficWealth[i00 + s + 1] + wealthDeposit * w11);
    }
  }

  hasBridgeNear(x, y) {
    const xi = Math.max(0, Math.min(this.size - 1, x | 0));
    const yi = Math.max(0, Math.min(this.size - 1, y | 0));
    return this.bridgeMask[yi * this.size + xi] > 0;
  }

  /**
   * Computes local road tangent angle (radians) at (x, y) using the 2D gradient/structure
   * tensor of the wear field so buildings organically align parallel to curved streets.
   */
  roadTangent(x, y) {
    const s = this.size;
    const cx = Math.max(2, Math.min(s - 3, Math.round(x)));
    const cy = Math.max(2, Math.min(s - 3, Math.round(y)));
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    let totalW = 0;

    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const w = this.wear[(cy + dy) * s + (cx + dx)];
        if (w < 1.0) continue;
        sxx += dx * dx * w;
        syy += dy * dy * w;
        sxy += dx * dy * w;
        totalW += w;
      }
    }
    if (totalW < 4.0) return null;
    // Principal eigenvector of covariance matrix [[sxx, sxy], [sxy, syy]]
    return 0.5 * Math.atan2(2 * sxy, sxx - syy);
  }

  /**
   * Steps desire-path regrowth, tier upgrades, bridge emergence, and harbor pier emergence.
   */
  step(world) {
    const { terrain, params, year } = world;
    const s = this.size;
    const n = s * s;

    // Georgist & Mercantile regimes invest slightly better road maintenance; resilience speeds grass regrowth
    const baseRegrowth = 0.0085 + params.resourceResilience * 0.011 + params.rainfall * 0.005;
    const wealthDecay = 0.992;
    const policyPaveBonus = params.taxPolicy === 'georgist' ? 1.25 : params.taxPolicy === 'mercantile' ? 1.15 : 0.85;

    let bestCrossingIdx = -1;
    let bestCrossingVal = 0;
    let bestShoreIdx = -1;
    let bestShoreVal = 0;

    for (let i = 0; i < n; i++) {
      const wd = terrain.waterDepth[i];
      let w = this.wear[i];
      let tw = this.trafficWealth[i] * wealthDecay;

      if (w > 0.01) {
        const tier = this.roadTier[i];
        // Paved roads resist grass regrowth; submerged roads wash away rapidly
        if (wd > 0.14 && this.bridgeMask[i] === 0) {
          // Track river ford crossing wear where shallow/narrow water sees foot traffic
          if (terrain.riverDepth[i] > 0.15 && wd < 2.2) {
            this.crossingWear[i] = Math.min(100, this.crossingWear[i] + w * 0.18);
            if (this.crossingWear[i] > bestCrossingVal) {
              bestCrossingVal = this.crossingWear[i];
              bestCrossingIdx = i;
            }
          }
          w *= 0.84;
        } else {
          const tierShield = tier >= 5 ? 0.16 : tier === 4 ? 0.24 : tier === 3 ? 0.45 : tier === 2 ? 0.72 : 1.0;
          w = Math.max(0, w * (1 - baseRegrowth * tierShield) - 0.012 * tierShield);
          // Worn corridors clear forest brush along the trail
          if (w > 5.0 && terrain.forest[i] > 0.05) {
            terrain.forest[i] = Math.max(0, terrain.forest[i] - 0.018);
          }
          // Track shoreline wear for emergent harbor piers
          if (w > 4.0 && terrain.floodRisk[i] > 0.35 && wd < 0.05) {
            this.shoreWear[i] = Math.min(100, this.shoreWear[i] + w * 0.05);
            if (this.shoreWear[i] > bestShoreVal) {
              bestShoreVal = this.shoreWear[i];
              bestShoreIdx = i;
            }
          }
        }
      } else {
        this.crossingWear[i] *= 0.97;
        this.shoreWear[i] *= 0.98;
      }

      this.wear[i] = w;
      this.trafficWealth[i] = tw;

      // Determine emergent road tier from wear + corridor wealth
      let newTier = 0;
      if (wd <= 0.14 || this.bridgeMask[i] > 0) {
        const effWealth = tw * policyPaveBonus;
        if (w >= 68 && effWealth >= 24) newTier = 5;
        else if (w >= 38 && effWealth >= 11) newTier = 4;
        else if (w >= 19) newTier = 3;
        else if (w >= 7.5) newTier = 2;
        else if (w >= 2.0) newTier = 1;
      }
      this.roadTier[i] = newTier;
    }

    // Periodically evaluate automatic Bridge & Harbor Pier construction/upgrades/collapse
    if (world.tick % 6 === 0) {
      if (bestCrossingIdx >= 0 && bestCrossingVal > 14 && this.bridges.length < 18) {
        this._tryBuildBridge(bestCrossingIdx, world);
      }
      if (bestShoreIdx >= 0 && bestShoreVal > 16 && this.piers.length < 14) {
        this._tryBuildPier(bestShoreIdx, world);
      }
      this._maintainBridgesAndPiers(world, year);
    }
  }

  _tryBuildBridge(idx, world) {
    const { terrain, year } = world;
    const s = this.size;
    const cx = idx % s;
    const cy = (idx / s) | 0;

    // Ensure no existing bridge within 10 units
    for (let i = 0; i < this.bridges.length; i++) {
      const b = this.bridges[i];
      if (!b.collapsed && Math.hypot(b.cx - cx, b.cy - cy) < 10.5) return;
    }

    // Try 4 bridge orientations (E-W, N-S, NE-SW, NW-SE) and pick shortest span across dry banks
    const axes = [
      [1, 0],
      [0, 1],
      [0.707, 0.707],
      [0.707, -0.707],
    ];
    let bestSpan = 999;
    let bestSeg = null;

    for (const [dx, dy] of axes) {
      let p1 = null;
      let p2 = null;
      for (let step = 1; step <= 8; step++) {
        const ax = cx + dx * step;
        const ay = cy + dy * step;
        if (!terrain.inBounds(ax, ay)) break;
        if (terrain.waterDepth[terrain.idx(ax, ay)] < 0.06) {
          p1 = { x: ax, y: ay };
          break;
        }
      }
      for (let step = 1; step <= 8; step++) {
        const bx = cx - dx * step;
        const by = cy - dy * step;
        if (!terrain.inBounds(bx, by)) break;
        if (terrain.waterDepth[terrain.idx(bx, by)] < 0.06) {
          p2 = { x: bx, y: by };
          break;
        }
      }
      if (p1 && p2) {
        const span = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (span >= 2.2 && span <= 11.5 && span < bestSpan) {
          bestSpan = span;
          bestSeg = { x0: p1.x, y0: p1.y, x1: p2.x, y1: p2.y };
        }
      }
    }

    if (!bestSeg) return;

    const bridge = {
      id: this.nextBridgeId++,
      x0: bestSeg.x0,
      y0: bestSeg.y0,
      x1: bestSeg.x1,
      y1: bestSeg.y1,
      cx: (bestSeg.x0 + bestSeg.x1) * 0.5,
      cy: (bestSeg.y0 + bestSeg.y1) * 0.5,
      tier: 1, // 1 = wooden footbridge, 2 = stone arch bridge
      builtYear: Math.round(year * 10) / 10,
      traffic: 0,
      collapsed: false,
    };
    this.bridges.push(bridge);
    this._rebuildBridgeMask();
    world.addChronicle(
      'infrastructure',
      `Timber footbridge spanned the river crossing near (${Math.round(bridge.cx)}, ${Math.round(bridge.cy)}).`,
      bridge.cx,
      bridge.cy,
      null
    );
  }

  _tryBuildPier(idx, world) {
    const { terrain, year } = world;
    const s = this.size;
    const sx = idx % s;
    const sy = (idx / s) | 0;

    // Must be dry land adjacent to deep navigable water within 4.5 units
    if (terrain.waterDepth[idx] > 0.06) return;
    for (let i = 0; i < this.piers.length; i++) {
      const p = this.piers[i];
      if (!p.submerged && Math.hypot(p.x - sx, p.y - sy) < 9.5) return;
    }

    let bestWater = null;
    let bestDepth = 0.35;
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      const wx = sx + Math.cos(ang) * 3.8;
      const wy = sy + Math.sin(ang) * 3.8;
      if (!terrain.inBounds(wx, wy)) continue;
      const wd = terrain.waterDepth[terrain.idx(wx, wy)];
      if (wd > bestDepth) {
        bestDepth = wd;
        bestWater = { x: wx, y: wy, angle: ang };
      }
    }
    if (!bestWater) return;

    const pier = {
      id: this.nextPierId++,
      x: sx,
      y: sy,
      waterX: bestWater.x,
      waterY: bestWater.y,
      angle: bestWater.angle,
      tier: 1,
      builtYear: Math.round(year * 10) / 10,
      traffic: 0,
      submerged: false,
    };
    this.piers.push(pier);
    world.addChronicle(
      'infrastructure',
      `Harbor pier constructed along the estuary shore (${Math.round(pier.x)}, ${Math.round(pier.y)}).`,
      pier.x,
      pier.y,
      null
    );
  }

  _maintainBridgesAndPiers(world, year) {
    const { terrain } = world;
    let maskDirty = false;

    for (let i = 0; i < this.bridges.length; i++) {
      const b = this.bridges[i];
      if (b.collapsed) continue;
      const d0 = terrain.waterDepth[terrain.idx(b.x0, b.y0)];
      const d1 = terrain.waterDepth[terrain.idx(b.x1, b.y1)];
      if (d0 > 0.35 && d1 > 0.35) {
        b.collapsed = true;
        maskDirty = true;
        world.addChronicle('flood', `Floodwaters washed away the bridge at (${Math.round(b.cx)}, ${Math.round(b.cy)}).`, b.cx, b.cy, null);
        continue;
      }
      // Accumulate traffic from center cell -> upgrade wooden bridge to stone arch!
      const localWear = this.wear[terrain.idx(b.cx, b.cy)] + this.wear[terrain.idx(b.x0, b.y0)];
      b.traffic += localWear * 0.08;
      if (b.tier === 1 && b.traffic > 120 && year > b.builtYear + 5) {
        b.tier = 2;
        world.addChronicle('infrastructure', `Wooden footbridge rebuilt as a grand Stone Arch Bridge.`, b.cx, b.cy, null);
      }
    }

    for (let i = 0; i < this.piers.length; i++) {
      const p = this.piers[i];
      if (p.submerged) continue;
      const shoreDepth = terrain.waterDepth[terrain.idx(p.x, p.y)];
      const waterDepth = terrain.waterDepth[terrain.idx(p.waterX, p.waterY)];
      if (shoreDepth > 0.52 || waterDepth < 0.08) {
        p.submerged = true;
        world.addChronicle(
          'flood',
          shoreDepth > 0.52 ? `Rising tides drowned a harbor pier.` : `Receding waters stranded a harbor pier.`,
          p.x,
          p.y,
          null
        );
      } else if (p.tier === 1 && this.wear[terrain.idx(p.x, p.y)] > 25) {
        p.tier = 2;
      }
    }

    if (maskDirty) this._rebuildBridgeMask();
  }

  _rebuildBridgeMask() {
    this.bridgeMask.fill(0);
    const s = this.size;
    for (let i = 0; i < this.bridges.length; i++) {
      const b = this.bridges[i];
      if (b.collapsed) continue;
      const steps = Math.max(4, Math.ceil(Math.hypot(b.x1 - b.x0, b.y1 - b.y0) * 2));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const bx = Math.round(b.x0 + (b.x1 - b.x0) * t);
        const by = Math.round(b.y0 + (b.y1 - b.y0) * t);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = bx + dx;
            const ny = by + dy;
            if (nx >= 0 && ny >= 0 && nx < s && ny < s) {
              this.bridgeMask[ny * s + nx] = b.tier;
            }
          }
        }
      }
    }
  }

  /** Approximate paved + gravel road mileage metric for Divergence HUD. */
  getPavedMileage() {
    let weighted = 0;
    for (let i = 0; i < this.roadTier.length; i++) {
      const t = this.roadTier[i];
      if (t >= 2) weighted += t === 2 ? 0.35 : t === 3 ? 0.7 : t === 4 ? 1.1 : 1.5;
    }
    return weighted * 0.08;
  }

  clone() {
    const r = new RoadNetwork(this.size);
    r.wear.set(this.wear);
    r.trafficWealth.set(this.trafficWealth);
    r.roadTier.set(this.roadTier);
    r.crossingWear.set(this.crossingWear);
    r.shoreWear.set(this.shoreWear);
    r.bridgeMask.set(this.bridgeMask);
    r.bridges = this.bridges.map((b) => ({ ...b }));
    r.piers = this.piers.map((p) => ({ ...p }));
    r.nextBridgeId = this.nextBridgeId;
    r.nextPierId = this.nextPierId;
    return r;
  }

  serialize() {
    return {
      size: this.size,
      wear: Array.from(this.wear),
      trafficWealth: Array.from(this.trafficWealth),
      roadTier: Array.from(this.roadTier),
      crossingWear: Array.from(this.crossingWear),
      shoreWear: Array.from(this.shoreWear),
      bridges: this.bridges.map((b) => ({ ...b })),
      piers: this.piers.map((p) => ({ ...p })),
      nextBridgeId: this.nextBridgeId,
      nextPierId: this.nextPierId,
    };
  }

  static deserialize(data) {
    const r = new RoadNetwork(data.size);
    r.wear.set(data.wear);
    r.trafficWealth.set(data.trafficWealth);
    r.roadTier.set(data.roadTier);
    r.crossingWear.set(data.crossingWear);
    r.shoreWear.set(data.shoreWear);
    r.bridges = data.bridges.map((b) => ({ ...b }));
    r.piers = data.piers.map((p) => ({ ...p }));
    r.nextBridgeId = data.nextBridgeId;
    r.nextPierId = data.nextPierId;
    r._rebuildBridgeMask();
    return r;
  }
}

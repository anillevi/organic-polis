/**
 * Procedural Watershed Terrain Engine
 *
 * Generates a continuous 128x128 valley-to-estuary terrain with:
 * - Multi-octave highland ridges, amphitheater slopes, and a coastal bay
 * - Iterative hydraulic & thermal erosion carving a sinuous river valley & tributaries
 * - D8 flow accumulation computing navigable rivers, floodplains, and alluvial silt
 * - Living resource fields: timber forests, fertile soil, stone quarries, iron veins
 * - Dynamic sea level, seasonal flood pulse, muddiness, and flood risk mapping
 */

import { Noise2D, SeededRNG } from './rng.js';

export const GRID_SIZE = 128;

export class Terrain {
  constructor(size = GRID_SIZE) {
    this.size = size;
    const n = size * size;
    this.elevation = new Float32Array(n);     // meters (-6 .. +34)
    this.baseElevation = new Float32Array(n); // pre-erosion / reference
    this.slope = new Float32Array(n);         // gradient magnitude (0 .. 2+)
    this.flowAccum = new Float32Array(n);     // upstream drainage area
    this.riverDepth = new Float32Array(n);    // perennial river channel depth
    this.waterDepth = new Float32Array(n);    // current total water depth (sea + river + flood)
    this.floodRisk = new Float32Array(n);     // 0..1 structural flood hazard
    this.fertility = new Float32Array(n);     // 0..1 current soil fertility (can erode!)
    this.baseFertility = new Float32Array(n); // 0..1 natural potential fertility
    this.forest = new Float32Array(n);        // 0..1 timber density
    this.stone = new Float32Array(n);         // 0..1 stone deposit richness
    this.iron = new Float32Array(n);          // 0..1 iron ore richness
    this.mud = new Float32Array(n);           // 0..1 surface muddiness (slows agents)
    this.seawallProtection = new Float32Array(n); // meters of flood protection from dikes/seawalls
    this.effectiveSeaLevel = 0.0;
    this.currentFloodStage = 0.0;
    this.riverMouth = { x: 84, y: 100 };
    this.valleyCenter = { x: 60, y: 66 };
  }

  idx(x, y) {
    const xi = x < 0 ? 0 : x >= this.size ? this.size - 1 : x | 0;
    const yi = y < 0 ? 0 : y >= this.size ? this.size - 1 : y | 0;
    return yi * this.size + xi;
  }

  inBounds(x, y) {
    return x >= 1 && y >= 1 && x < this.size - 1 && y < this.size - 1;
  }

  /** Bilinear sample of any Float32Array field at continuous (x, y). */
  sample(field, x, y) {
    const s = this.size;
    const cx = Math.max(0, Math.min(s - 1.001, x));
    const cy = Math.max(0, Math.min(s - 1.001, y));
    const x0 = cx | 0;
    const y0 = cy | 0;
    const fx = cx - x0;
    const fy = cy - y0;
    const i00 = y0 * s + x0;
    const v00 = field[i00];
    const v10 = field[i00 + 1];
    const v01 = field[i00 + s];
    const v11 = field[i00 + s + 1];
    return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
  }

  /** Local elevation contour tangent angle (radians) for zero-grid terraced alignment. */
  contourAngle(x, y) {
    const s = this.size;
    const xi = Math.max(1, Math.min(s - 2, Math.round(x)));
    const yi = Math.max(1, Math.min(s - 2, Math.round(y)));
    const dx = this.elevation[yi * s + xi + 1] - this.elevation[yi * s + xi - 1];
    const dy = this.elevation[(yi + 1) * s + xi] - this.elevation[(yi - 1) * s + xi];
    // Contour runs perpendicular to gradient (dx, dy)
    return Math.atan2(dx, -dy);
  }

  generate(seed = 1337) {
    const s = this.size;
    const n1 = new Noise2D(seed * 7 + 11);
    const n2 = new Noise2D(seed * 13 + 37);
    const n3 = new Noise2D(seed * 29 + 73);
    const rng = new SeededRNG(seed ^ 0x5f3759df);

    // Randomize river bend phase slightly per seed so each valley feels unique
    const bendPhase = rng.range(0, Math.PI * 2);
    const bendFreq = rng.range(1.6, 2.3);
    const mouthOffset = rng.range(-10, 12);

    // 1. Sculpt macro topography: NW highland amphitheater sloping down to SE coastal estuary
    for (let y = 0; y < s; y++) {
      const ny = y / s; // 0 = north (highlands), 1 = south (coast)
      for (let x = 0; x < s; x++) {
        const nx = x / s; // 0 = west, 1 = east

        // Base continental tilt from NW uplands to SE bay
        let h = (1.0 - ny) * 18.0 + (1.0 - nx) * 5.0 - 4.2;

        // Sinuous river valley spine running roughly from (0.30, 0.08) down to (0.64, 0.88)
        const riverCenterX =
          0.32 + ny * 0.32 + Math.sin(ny * Math.PI * bendFreq + bendPhase) * 0.11 + (mouthOffset / s) * ny;
        const distRiver = Math.abs(nx - riverCenterX);
        const valleyWidth = 0.14 + ny * 0.13; // widens toward delta/estuary
        const valleyCarve = Math.exp(-(distRiver * distRiver) / (valleyWidth * valleyWidth));
        h -= valleyCarve * (8.5 - ny * 2.2);

        // Secondary western tributary joining near mid-valley
        const tribX = 0.12 + ny * 0.52;
        const tribDist = Math.abs(nx - tribX);
        if (ny < 0.62) {
          const tribCarve = Math.exp(-(tribDist * tribDist) / (0.075 * 0.075)) * (1 - ny / 0.65);
          h -= tribCarve * 4.0;
        }

        // Coastal estuary bay carving in the south-east
        const bayDx = nx - (0.62 + mouthOffset / s);
        const bayDy = ny - 0.94;
        const bayDist = Math.sqrt(bayDx * bayDx * 0.7 + bayDy * bayDy * 1.9);
        if (bayDist < 0.38) {
          h -= Math.pow(1 - bayDist / 0.38, 1.7) * 7.8;
        }
        // General southern shoreline drop
        if (ny > 0.76) {
          h -= Math.pow((ny - 0.76) / 0.24, 1.6) * 6.5;
        }

        // Multi-octave ridges & hills
        const fbm = n1.fbm(nx * 3.8, ny * 3.8, 5, 2.05, 0.5);
        const ridge = 1.0 - Math.abs(n2.fbm(nx * 5.2 + 7.1, ny * 5.2 + 3.4, 4));
        const uplandFactor = Math.max(0.18, 1.0 - valleyCarve * 0.75) * Math.max(0.15, 1.05 - ny);
        h += fbm * 9.5 + ridge * ridge * 6.8 * uplandFactor;

        // Gentle highland rim on north & west edges so drainage stays inside the basin
        if (ny < 0.08) h += (0.08 - ny) * 55;
        if (nx < 0.06) h += (0.06 - nx) * 40;
        if (nx > 0.94 && ny < 0.65) h += (nx - 0.94) * 35;

        this.elevation[y * s + x] = h;
      }
    }

    // 2. Hydraulic droplet erosion (carves realistic gullies and alluvial fans)
    this._runHydraulicErosion(rng, 2200);

    // 3. Light thermal relaxation for smooth traversable hillsides
    this._runThermalSmoothing(3);

    // Snapshot base elevation
    this.baseElevation.set(this.elevation);

    // 4. Compute slope & D8 flow accumulation
    this._computeSlope();
    this._computeFlowAccumulation();

    // 5. Carve smooth river channel & identify river mouth / valley center
    let mouthSumX = 0;
    let mouthSumY = 0;
    let mouthCnt = 0;
    let valleySumX = 0;
    let valleySumY = 0;
    let valleyCnt = 0;

    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const i = y * s + x;
        const acc = this.flowAccum[i];
        const elev = this.elevation[i];
        // Perennial river where drainage exceeds threshold and above sea
        if (acc > 75 && elev > -1.0) {
          const rDepth = Math.min(2.6, Math.log10(acc / 45) * 1.15);
          this.riverDepth[i] = rDepth;
          // Gently incise channel bed
          this.elevation[i] -= rDepth * 0.42;
          if (elev > -0.6 && elev < 2.2 && y > s * 0.55) {
            mouthSumX += x;
            mouthSumY += y;
            mouthCnt++;
          }
          if (elev > 1.2 && elev < 7.5 && y > s * 0.28 && y < s * 0.72) {
            valleySumX += x;
            valleySumY += y;
            valleyCnt++;
          }
        }
      }
    }

    if (mouthCnt > 0) {
      this.riverMouth = { x: mouthSumX / mouthCnt, y: mouthSumY / mouthCnt };
    }
    if (valleyCnt > 0) {
      this.valleyCenter = { x: valleySumX / valleyCnt, y: valleySumY / valleyCnt };
    }

    this._computeSlope();

    // 6. Compute natural fertility, timber forests, stone quarries, iron veins, flood risk
    // First compute proximity to river / water via quick distance transform
    const waterDist = new Float32Array(s * s);
    waterDist.fill(999);
    for (let i = 0; i < s * s; i++) {
      if (this.riverDepth[i] > 0.25 || this.elevation[i] <= 0.0) {
        waterDist[i] = 0;
      }
    }
    // 2-pass Chamfer distance transform
    for (let y = 1; y < s - 1; y++) {
      for (let x = 1; x < s - 1; x++) {
        const i = y * s + x;
        let d = waterDist[i];
        d = Math.min(d, waterDist[i - 1] + 1, waterDist[i - s] + 1, waterDist[i - s - 1] + 1.41, waterDist[i - s + 1] + 1.41);
        waterDist[i] = d;
      }
    }
    for (let y = s - 2; y >= 1; y--) {
      for (let x = s - 2; x >= 1; x--) {
        const i = y * s + x;
        let d = waterDist[i];
        d = Math.min(d, waterDist[i + 1] + 1, waterDist[i + s] + 1, waterDist[i + s + 1] + 1.41, waterDist[i + s - 1] + 1.41);
        waterDist[i] = d;
      }
    }

    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const i = y * s + x;
        const elev = this.elevation[i];
        const slp = this.slope[i];
        const wd = waterDist[i];

        // Fertile alluvial floodplains & gentle lowland terraces
        const riverMoisture = Math.exp(-wd / 14.0);
        const elevSuit = elev > 0.2 && elev < 14.0 ? Math.max(0, 1 - Math.abs(elev - 4.2) / 11.0) : 0;
        const flatSuit = Math.max(0, 1 - slp * 1.4);
        const soilNoise = 0.5 + 0.5 * n3.fbm(x * 0.05, y * 0.05, 3);
        const fert = Math.max(0, Math.min(1, (riverMoisture * 0.55 + elevSuit * 0.45) * flatSuit * (0.65 + 0.5 * soilNoise)));
        this.baseFertility[i] = fert;
        this.fertility[i] = fert;

        // Timber forests thrive on mid-elevation slopes & valley flanks
        if (elev > 0.8 && elev < 20.5 && this.riverDepth[i] < 0.2) {
          const treeNoise = 0.5 + 0.5 * n2.fbm(x * 0.075 + 21, y * 0.075 + 9, 4);
          const midElev = Math.max(0, 1 - Math.abs(elev - 8.5) / 11.5);
          const dense = Math.max(0, Math.min(1, (treeNoise * 0.72 + midElev * 0.45 - slp * 0.35 - 0.12)));
          this.forest[i] = dense > 0.18 ? dense : 0;
        }

        // Stone outcrops on steeper hills & upland ridges
        if (elev > 4.5 && this.riverDepth[i] < 0.15) {
          const stoneNoise = 0.5 + 0.5 * n1.fbm(x * 0.09 + 40, y * 0.09 + 14, 3);
          const st = Math.max(0, Math.min(1, (slp * 0.9 + (elev - 5) / 20) * stoneNoise));
          this.stone[i] = st > 0.22 ? st : 0;
        }

        // Iron veins clustered in high ridges
        if (elev > 9.0 && this.riverDepth[i] < 0.1) {
          const ironNoise = n3.fbm(x * 0.11 + 88, y * 0.11 + 52, 3);
          const ir = Math.max(0, Math.min(1, (ironNoise + 0.25) * 1.3 * Math.min(1, (elev - 8) / 12)));
          this.iron[i] = ir > 0.25 ? ir : 0;
        }
      }
    }

    // Initialize water depth at baseline parameters
    this.updateWaterAndClimate({ seaLevelOffset: 0, floodAmplitude: 0.4, rainfall: 0.55 }, 0);
  }

  _runHydraulicErosion(rng, droplets) {
    const s = this.size;
    const elev = this.elevation;
    for (let d = 0; d < droplets; d++) {
      let px = rng.range(4, s - 5);
      let py = rng.range(4, s * 0.78);
      let dirX = 0;
      let dirY = 0;
      let speed = 1.0;
      let water = 1.0;
      let sediment = 0.0;

      for (let step = 0; step < 36; step++) {
        const ix = px | 0;
        const iy = py | 0;
        if (ix < 1 || iy < 1 || ix >= s - 2 || iy >= s - 2) break;
        const fx = px - ix;
        const fy = py - iy;
        const idx = iy * s + ix;

        const h00 = elev[idx];
        const h10 = elev[idx + 1];
        const h01 = elev[idx + s];
        const h11 = elev[idx + s + 1];

        const gx = (h10 - h00) * (1 - fy) + (h11 - h01) * fy;
        const gy = (h01 - h00) * (1 - fx) + (h11 - h10) * fx;

        dirX = dirX * 0.35 - gx * 0.65;
        dirY = dirY * 0.35 - gy * 0.65;
        const len = Math.hypot(dirX, dirY);
        if (len < 1e-5) break;
        dirX /= len;
        dirY /= len;

        const nx = px + dirX;
        const ny = py + dirY;
        if (nx < 1 || ny < 1 || nx >= s - 2 || ny >= s - 2) break;

        const oldH = (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
        const newH = this.sample(elev, nx, ny);
        const dh = newH - oldH;

        const capacity = Math.max(-dh * speed * water * 2.2, 0.015);
        if (sediment > capacity || dh > 0) {
          const deposit = dh > 0 ? Math.min(dh, sediment) : (sediment - capacity) * 0.28;
          sediment -= deposit;
          elev[idx] += deposit * (1 - fx) * (1 - fy);
          elev[idx + 1] += deposit * fx * (1 - fy);
          elev[idx + s] += deposit * (1 - fx) * fy;
          elev[idx + s + 1] += deposit * fx * fy;
        } else {
          const erode = Math.min((capacity - sediment) * 0.24, -dh * 0.9, 0.35);
          sediment += erode;
          elev[idx] -= erode * (1 - fx) * (1 - fy);
          elev[idx + 1] -= erode * fx * (1 - fy);
          elev[idx + s] -= erode * (1 - fx) * fy;
          elev[idx + s + 1] -= erode * fx * fy;
        }

        px = nx;
        py = ny;
        speed = Math.sqrt(Math.max(0.1, speed * speed - dh * 1.4));
        water *= 0.96;
        if (newH < -2.0) break;
      }
    }
  }

  _runThermalSmoothing(passes) {
    const s = this.size;
    const tmp = new Float32Array(s * s);
    for (let p = 0; p < passes; p++) {
      tmp.set(this.elevation);
      for (let y = 1; y < s - 1; y++) {
        for (let x = 1; x < s - 1; x++) {
          const i = y * s + x;
          const avg =
            (tmp[i] * 4 + tmp[i - 1] + tmp[i + 1] + tmp[i - s] + tmp[i + s]) / 8;
          this.elevation[i] = tmp[i] * 0.65 + avg * 0.35;
        }
      }
    }
  }

  _computeSlope() {
    const s = this.size;
    const elev = this.elevation;
    for (let y = 1; y < s - 1; y++) {
      for (let x = 1; x < s - 1; x++) {
        const i = y * s + x;
        const dx = (elev[i + 1] - elev[i - 1]) * 0.5;
        const dy = (elev[i + s] - elev[i - s]) * 0.5;
        this.slope[i] = Math.hypot(dx, dy);
      }
    }
  }

  _computeFlowAccumulation() {
    const s = this.size;
    const n = s * s;
    const elev = this.elevation;
    const order = new Int32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((a, b) => elev[b] - elev[a]); // Highest cells drain first

    this.flowAccum.fill(1.0);
    const dirs = [
      [-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1],
      [-1, -1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [1, 1, 1.414],
    ];

    for (let k = 0; k < n; k++) {
      const i = order[k];
      const x = i % s;
      const y = (i / s) | 0;
      if (x === 0 || y === 0 || x === s - 1 || y === s - 1) continue;
      if (elev[i] < -1.5) continue;

      let bestSlope = 0;
      let bestIdx = -1;
      for (let d = 0; d < 8; d++) {
        const ni = (y + dirs[d][1]) * s + (x + dirs[d][0]);
        const drop = (elev[i] - elev[ni]) / dirs[d][2];
        if (drop > bestSlope) {
          bestSlope = drop;
          bestIdx = ni;
        }
      }
      if (bestIdx >= 0) {
        this.flowAccum[bestIdx] += this.flowAccum[i];
      }
    }
  }

  /**
   * Updates dynamic sea level, seasonal flood surges, muddiness, and flood risk.
   */
  updateWaterAndClimate(params, tick) {
    const s = this.size;
    const n = s * s;
    // Season phase: 24 ticks = 1 year; spring snowmelt & monsoon peak around tick % 24 ~ 6
    const yearPhase = ((tick % 24) / 24) * Math.PI * 2;
    const seasonalPulse = Math.max(0, Math.sin(yearPhase - 0.4));
    // Multi-year tidal/flood cycle (~7-year & 19-year climate harmonics)
    const decadalSurge = 0.5 + 0.5 * Math.sin(tick * 0.037) * Math.cos(tick * 0.015);
    const rainFactor = 0.45 + params.rainfall * 1.1;

    this.currentFloodStage =
      params.floodAmplitude * (0.35 + 0.65 * seasonalPulse * (0.5 + 0.7 * decadalSurge)) * rainFactor;
    this.effectiveSeaLevel = params.seaLevelOffset + this.currentFloodStage * 0.55;

    const seaLvl = this.effectiveSeaLevel;
    const riverBoost = this.currentFloodStage * 0.65;
    const rainMud = Math.max(0.05, params.rainfall * 0.85);

    for (let i = 0; i < n; i++) {
      const elev = this.elevation[i];
      const prot = this.seawallProtection[i];
      // Coastal water depth (seawalls hold back surge up to their height)
      const seaSubmerge = seaLvl - (elev + prot);
      // River channel + overbank flood stage
      let rivDepth = this.riverDepth[i];
      if (rivDepth > 0) {
        rivDepth = Math.max(0.05, rivDepth * (0.55 + params.rainfall * 0.75) + riverBoost * 0.55);
      } else if (this.flowAccum[i] > 28 && elev < seaLvl + 3.2) {
        // Low alluvial floodplain can briefly flood during big surges
        const floodplainSurge = seaLvl + riverBoost * 0.85 - (elev + prot);
        if (floodplainSurge > 0) rivDepth = floodplainSurge * 0.75;
      }

      const wd = Math.max(0, seaSubmerge, rivDepth);
      this.waterDepth[i] = wd;

      // Structural flood risk index (used by agents & Flood Risk X-Ray lens)
      const maxExpectedWater =
        params.seaLevelOffset + params.floodAmplitude * (0.8 + params.rainfall * 0.85);
      const margin = elev + prot - maxExpectedWater;
      let risk = 0;
      if (wd > 0.05) {
        risk = 1.0;
      } else if (margin < 2.8) {
        risk = Math.max(0, Math.min(1, 1.0 - margin / 2.8));
      }
      if (this.flowAccum[i] > 35 && margin < 4.0) {
        risk = Math.min(1, risk + 0.22);
      }
      this.floodRisk[i] = risk;

      // Surface muddiness (high near wet shorelines, riverbanks, and during heavy rain)
      if (wd > 0) {
        this.mud[i] = 1.0;
      } else {
        const nearWater = margin < 1.8 ? (1.8 - margin) / 1.8 : 0;
        this.mud[i] = Math.min(1, rainMud * (0.18 + nearWater * 0.65 + this.fertility[i] * 0.25));
      }
    }
  }

  /**
   * Slow ecological tick: forest regrowth & soil recovery/erosion governed by resourceResilience & rainfall.
   */
  stepEcology(params) {
    const n = this.size * this.size;
    const res = params.resourceResilience; // 0.1 .. 1.0
    const rain = params.rainfall;          // 0.1 .. 1.0
    const growBase = 0.0028 * res * (0.35 + rain * 0.9);
    const soilRecover = 0.002 * res * (0.4 + rain * 0.8);

    for (let i = 0; i < n; i++) {
      if (this.waterDepth[i] > 0.12) {
        // Submerged forests die back
        if (this.forest[i] > 0) this.forest[i] = Math.max(0, this.forest[i] - 0.04);
        continue;
      }
      const elev = this.elevation[i];
      // Forest regrowth if soil isn't barren
      if (elev > 1.0 && elev < 20.5 && this.fertility[i] > 0.08 && this.forest[i] < 0.95) {
        const cap = Math.min(0.95, 0.25 + this.fertility[i] * 0.85);
        if (this.forest[i] > 0.02 && this.forest[i] < cap) {
          this.forest[i] = Math.min(cap, this.forest[i] + growBase * (0.4 + this.forest[i]));
        } else if (this.forest[i] <= 0.02 && res > 0.45 && this.fertility[i] > 0.35) {
          // Pioneer saplings recolonize resilient cleared ground
          this.forest[i] = Math.min(cap, this.forest[i] + growBase * 0.25);
        }
      }

      // Soil fertility recovery vs. bare-slope erosion when deforested under low resilience
      if (this.forest[i] < 0.08 && this.slope[i] > 0.22 && res < 0.45) {
        // Deforested hillside erosion!
        this.fertility[i] = Math.max(0.04, this.fertility[i] - 0.0018 * (0.5 - res));
      } else if (this.fertility[i] < this.baseFertility[i]) {
        this.fertility[i] = Math.min(this.baseFertility[i], this.fertility[i] + soilRecover);
      }
    }
  }

  /** Summary metric: percentage of habitable dry land with forest cover > 0.2. */
  getForestCoverRatio() {
    const n = this.size * this.size;
    let dry = 0;
    let forested = 0;
    for (let i = 0; i < n; i++) {
      if (this.waterDepth[i] < 0.1) {
        dry++;
        if (this.forest[i] > 0.2) forested++;
      }
    }
    return dry > 0 ? forested / dry : 0;
  }

  clone() {
    const t = new Terrain(this.size);
    t.elevation.set(this.elevation);
    t.baseElevation.set(this.baseElevation);
    t.slope.set(this.slope);
    t.flowAccum.set(this.flowAccum);
    t.riverDepth.set(this.riverDepth);
    t.waterDepth.set(this.waterDepth);
    t.floodRisk.set(this.floodRisk);
    t.fertility.set(this.fertility);
    t.baseFertility.set(this.baseFertility);
    t.forest.set(this.forest);
    t.stone.set(this.stone);
    t.iron.set(this.iron);
    t.mud.set(this.mud);
    t.seawallProtection.set(this.seawallProtection);
    t.effectiveSeaLevel = this.effectiveSeaLevel;
    t.currentFloodStage = this.currentFloodStage;
    t.riverMouth = { ...this.riverMouth };
    t.valleyCenter = { ...this.valleyCenter };
    return t;
  }

  serialize() {
    return {
      size: this.size,
      elevation: Array.from(this.elevation),
      baseElevation: Array.from(this.baseElevation),
      slope: Array.from(this.slope),
      flowAccum: Array.from(this.flowAccum),
      riverDepth: Array.from(this.riverDepth),
      waterDepth: Array.from(this.waterDepth),
      floodRisk: Array.from(this.floodRisk),
      fertility: Array.from(this.fertility),
      baseFertility: Array.from(this.baseFertility),
      forest: Array.from(this.forest),
      stone: Array.from(this.stone),
      iron: Array.from(this.iron),
      mud: Array.from(this.mud),
      seawallProtection: Array.from(this.seawallProtection),
      effectiveSeaLevel: this.effectiveSeaLevel,
      currentFloodStage: this.currentFloodStage,
      riverMouth: { ...this.riverMouth },
      valleyCenter: { ...this.valleyCenter },
    };
  }

  static deserialize(data) {
    const t = new Terrain(data.size);
    t.elevation.set(data.elevation);
    t.baseElevation.set(data.baseElevation);
    t.slope.set(data.slope);
    t.flowAccum.set(data.flowAccum);
    t.riverDepth.set(data.riverDepth);
    t.waterDepth.set(data.waterDepth);
    t.floodRisk.set(data.floodRisk);
    t.fertility.set(data.fertility);
    t.baseFertility.set(data.baseFertility);
    t.forest.set(data.forest);
    t.stone.set(data.stone);
    t.iron.set(data.iron);
    t.mud.set(data.mud);
    t.seawallProtection.set(data.seawallProtection);
    t.effectiveSeaLevel = data.effectiveSeaLevel;
    t.currentFloodStage = data.currentFloodStage;
    t.riverMouth = { ...data.riverMouth };
    t.valleyCenter = { ...data.valleyCenter };
    return t;
  }
}

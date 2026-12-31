/**
 * Organic Polis — Sunlit Painterly 2.5D Living City Terrarium Renderer (60fps)
 *
 * Renders:
 * - Lush sunlit meadow, sandy beaches, limestone cliffs, shimmering turquoise coastal water with
 *   animated shoreline foam, curved desire-path lanes, and atmospheric highland mist
 * - Illustrated Nano Banana isometric building sprites (12 architectural classes + ruins)
 *   with animated rising chimney smoke wisps and sunken-ruin water reflections
 * - Lush painterly broadleaf oak & alpine pine forest groves swaying in the breeze
 * - Detailed full-body walking villagers (vocation-specific sprites with stride bounce,
 *   direction facing, dynasty crest badges, and street-level nameplates at deep zoom),
 *   covered wooden ox-carts, and billowing coastal sailboats with water wakes
 * - Street-level deep zoom (up to 9.5x), Citizen Follow-Cam, District/Section Box-Zoom marquee,
 *   6 Diagnostic X-Ray Lenses, and glowing Ancestral Dynasty Map Pins
 */

import { TICKS_PER_YEAR } from '../sim/agents.js';
import { GAME_SPRITES } from './assets.js';

export const LENS_OPTIONS = [
  { id: 'normal', label: 'Scenic' },
  { id: 'desire', label: 'Desire' },
  { id: 'landvalue', label: 'Value' },
  { id: 'dynasty', label: 'Dynasty' },
  { id: 'supply', label: 'Supply' },
  { id: 'flood', label: 'Flood' },
];

export function createCamera() {
  return {
    cx: 64,
    cy: 64,
    zoom: 1.55,   // 0.72 (valley overview) .. 9.5 (street-level household close-up!)
    yaw: 0.58,
    pitch: 0.54,  // 0.36 (dramatic diorama) .. 0.95 (top-down atlas)
  };
}

function villagerSpriteKey(vocation) {
  if (vocation === 'merchant') return 'villager_merchant';
  if (vocation === 'landowner') return 'villager_noble';
  if (vocation === 'woodcutter' || vocation === 'mason' || vocation === 'smith') return 'villager_worker';
  return 'villager_farmer';
}

export class TerrariumRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.width = 800;
    this.height = 600;
    this.dpr = 1;
    this.hitTargets = [];
    this._treeCacheSeed = -1;
    this._treeCoords = [];
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(100, Math.round(rect.width));
    const h = Math.max(100, Math.round(rect.height));
    if (this.width !== w || this.height !== h || this.dpr !== dpr) {
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
  }

  project(wx, wy, wz, cam) {
    const dx = wx - cam.cx;
    const dy = wy - cam.cy;
    const cosY = Math.cos(cam.yaw);
    const sinY = Math.sin(cam.yaw);
    const rx = dx * cosY - dy * sinY;
    const ry = dx * sinY + dy * cosY;

    const baseScale = Math.min(this.width, this.height) / 104;
    const scale = baseScale * cam.zoom;
    const elevScale = scale * 1.08 * Math.sqrt(Math.max(0.05, 1 - cam.pitch * cam.pitch));

    const sx = this.width * 0.5 + rx * scale;
    const sy = this.height * 0.55 + ry * scale * cam.pitch - wz * elevScale;
    return { sx, sy, depth: ry, scale, elevScale };
  }

  screenDeltaToWorld(dsx, dsy, cam) {
    const baseScale = Math.min(this.width, this.height) / 104;
    const scale = baseScale * cam.zoom;
    const drx = -dsx / scale;
    const dry = -dsy / (scale * cam.pitch);
    const cosY = Math.cos(cam.yaw);
    const sinY = Math.sin(cam.yaw);
    return {
      dx: drx * cosY + dry * sinY,
      dy: -drx * sinY + dry * cosY,
    };
  }

  /** Approximate inverse projection from screen (sx, sy) to world (wx, wy) on the valley plane. */
  screenToWorld(sx, sy, cam, refZ = 4.0) {
    const baseScale = Math.min(this.width, this.height) / 104;
    const scale = baseScale * cam.zoom;
    const elevScale = scale * 1.08 * Math.sqrt(Math.max(0.05, 1 - cam.pitch * cam.pitch));
    const rx = (sx - this.width * 0.5) / scale;
    const ry = (sy + refZ * elevScale - this.height * 0.55) / (scale * cam.pitch);
    const cosY = Math.cos(cam.yaw);
    const sinY = Math.sin(cam.yaw);
    return {
      wx: cam.cx + rx * cosY + ry * sinY,
      wy: cam.cy - rx * sinY + ry * cosY,
    };
  }

  _ensureTreeCoords(seed) {
    if (this._treeCacheSeed === seed) return;
    this._treeCacheSeed = seed;
    this._treeCoords = [];
    let s = (seed ^ 0x9e3779b9) >>> 0;
    const rand = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), s | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let k = 0; k < 560; k++) {
      this._treeCoords.push({
        x: 4 + rand() * 120,
        y: 4 + rand() * 120,
        scale: 0.78 + rand() * 0.52,
        kind: rand() < 0.48 ? 'pine' : 'oak',
        flip: rand() < 0.5 ? -1 : 1,
      });
    }
  }

  render(world, cam, opts = {}) {
    this.resize();
    this._ensureTreeCoords(world.seed);
    const ctx = this.ctx;
    const {
      lens = 'normal',
      selectedDynastyId = null,
      selectedBuildingId = null,
      followAgentId = null,
      districtBox = null,
      marqueeRect = null,
      clipRect = null,
      preserveHits = false,
      interp = 0,
      timeSec = 0,
      dayNight = false,
    } = opts;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Optional horizontal clip region for Parallel Universe Curtain Wipe mode!
    if (clipRect) {
      ctx.beginPath();
      ctx.rect(clipRect.x, 0, clipRect.w, this.height);
      ctx.clip();
    }

    // Seasonal & sunlit lighting (bright coastal daylight by default)
    const seasonPhase = (world.tick % TICKS_PER_YEAR) / TICKS_PER_YEAR;
    const winterAmt = Math.max(0, Math.sin((seasonPhase - 0.62) * Math.PI * 2)) * (0.22 + world.params.winterSeverity * 0.55);
    const autumnAmt = Math.max(0, Math.sin((seasonPhase - 0.38) * Math.PI * 2));
    const dayPhase = dayNight ? (timeSec * 0.065) % 1 : 0.25;
    const sunElev = dayNight ? 0.55 + 0.45 * Math.sin(dayPhase * Math.PI * 2) : 0.96;
    const duskGlow = dayNight ? Math.max(0, 1 - Math.abs(sunElev - 0.38) * 3.5) : 0.08;
    const isNight = dayNight && sunElev < 0.34;
    const focusActive = selectedDynastyId !== null || selectedBuildingId !== null;

    // 1. Atmospheric Sky & Distant Horizon Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    if (lens !== 'normal') {
      bgGrad.addColorStop(0, '#10171f');
      bgGrad.addColorStop(1, '#18222c');
    } else if (isNight) {
      bgGrad.addColorStop(0, '#121d2d');
      bgGrad.addColorStop(1, '#1f3145');
    } else {
      bgGrad.addColorStop(0, '#7eb0cf');
      bgGrad.addColorStop(0.45, '#b6d5e6');
      bgGrad.addColorStop(1, '#4c8ca8');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. Render Lush Sunlit 2.5D Elevation Terrain Mesh + Desire Paths + Animated Surf
    this._renderTerrainMesh(ctx, world, cam, {
      lens,
      winterAmt,
      autumnAmt,
      sunElev,
      duskGlow,
      timeSec,
    });

    // 3. Render X-Ray Supply Chain Flow Vectors if Supply lens active
    if (lens === 'supply') {
      this._renderSupplyVectors(ctx, world, cam, timeSec);
    }

    // 4. Render Bridges & Harbor Piers
    this._renderBridgesAndPiers(ctx, world, cam, sunElev);

    // 5. Highlight active District Survey Box on terrain if set
    if (districtBox) {
      this._renderDistrictBoxOnTerrain(ctx, world, cam, districtBox);
    }

    // 6. Depth-Sorted 3D World Objects with Semantic Zoom LOD
    if (!preserveHits) this.hitTargets = [];
    const drawables = [];
    const t = world.terrain;

    // 6a. Painterly Trees
    const trees = this._treeCoords;
    for (let i = 0; i < trees.length; i++) {
      const tr = trees[i];
      const idx = t.idx(tr.x, tr.y);
      const density = t.forest[idx];
      if (density < 0.24 || t.waterDepth[idx] > 0.08 || world.roads.wear[idx] > 6.5) continue;
      const elev = t.elevation[idx];
      const p = this.project(tr.x, tr.y, elev, cam);
      if (p.sx < -70 || p.sx > this.width + 70 || p.sy < -70 || p.sy > this.height + 70) continue;
      drawables.push({
        kind: 'tree',
        depth: p.depth,
        sx: p.sx,
        sy: p.sy,
        scale: p.scale * tr.scale * (0.72 + density * 0.45),
        treeKind: tr.kind,
        flip: tr.flip,
        elev,
        x: tr.x,
      });
    }

    // 6b. Illustrated Buildings, Wonders & Ruins
    const bList = world.buildings.list;
    for (let i = 0; i < bList.length; i++) {
      const b = bList[i];
      const elev = Math.max(t.effectiveSeaLevel - 0.35, t.sample(t.elevation, b.x, b.y));
      const p = this.project(b.x, b.y, elev, cam);
      if (p.sx < -120 || p.sx > this.width + 120 || p.sy < -120 || p.sy > this.height + 120) continue;
      drawables.push({
        kind: 'building',
        depth: p.depth + 0.2,
        sx: p.sx,
        sy: p.sy,
        scale: p.scale,
        elevScale: p.elevScale,
        b,
      });
    }

    // 6c. Memorial Gravestones (Semantic LOD: hidden at macro overview unless belonging to selected dynasty!)
    const graves = world.dynasties.gravestones;
    if (cam.zoom >= 2.6 || lens === 'dynasty' || selectedDynastyId !== null) {
      for (let i = 0; i < graves.length; i++) {
        const g = graves[i];
        const isSelectedDyn = selectedDynastyId !== null && g.dynastyId === selectedDynastyId;
        if (cam.zoom < 2.6 && !isSelectedDyn && lens !== 'dynasty') continue;
        if (cam.zoom < 4.0 && !isSelectedDyn && i % 3 !== 0) continue;
        const elev = t.sample(t.elevation, g.x, g.y);
        if (t.waterDepth[t.idx(g.x, g.y)] > 0.35 && !isSelectedDyn) continue;
        const p = this.project(g.x, g.y, elev, cam);
        if (p.sx < -25 || p.sx > this.width + 25 || p.sy < -25 || p.sy > this.height + 25) continue;
        drawables.push({
          kind: 'grave',
          depth: p.depth + 0.08,
          sx: p.sx,
          sy: p.sy,
          scale: p.scale,
          g,
          isSelectedDyn,
        });
      }
    }

    // 6d. Detailed Living Villagers, Covered Ox-Carts & Sailboats (Semantic LOD scales cleanly with zoom!)
    const agents = world.agents;
    const alpha = Math.max(0, Math.min(1, interp));
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.alive) continue;
      // At macro valley zoom, keep boats + select carts visible and skip dense pedestrian clutter
      const isFollowed = followAgentId === a.id;
      const isSelDyn = selectedDynastyId !== null && a.dynastyId === selectedDynastyId;
      if (cam.zoom < 2.35 && a.mode === 'foot' && !isFollowed && !isSelDyn && i % 3 !== 0) continue;

      const ax = a.prevX + (a.x - a.prevX) * alpha;
      const ay = a.prevY + (a.y - a.prevY) * alpha;
      const elev = Math.max(t.effectiveSeaLevel, t.sample(t.elevation, ax, ay));
      const p = this.project(ax, ay, elev, cam);
      if (p.sx < -50 || p.sx > this.width + 50 || p.sy < -50 || p.sy > this.height + 50) continue;

      const vx = a.x - a.prevX;
      const vy = a.y - a.prevY;
      const screenVx = vx * Math.cos(cam.yaw) - vy * Math.sin(cam.yaw);
      drawables.push({
        kind: 'agent',
        depth: p.depth + 0.36,
        sx: p.sx,
        sy: p.sy,
        scale: p.scale,
        a,
        ax,
        ay,
        facingLeft: screenVx < -0.01,
        moving: Math.hypot(vx, vy) > 0.02,
      });
    }

    drawables.sort((u, v) => u.depth - v.depth);

    for (let i = 0; i < drawables.length; i++) {
      const d = drawables[i];
      if (d.kind === 'tree') {
        this._drawTree(ctx, d, winterAmt, autumnAmt, timeSec, lens);
      } else if (d.kind === 'building') {
        this._drawBuilding(ctx, d, world, cam, selectedDynastyId, selectedBuildingId, timeSec, lens, focusActive, isNight);
      } else if (d.kind === 'grave') {
        this._drawGrave(ctx, d, world, selectedDynastyId, cam.zoom);
      } else if (d.kind === 'agent') {
        this._drawAgent(ctx, d, world, cam, selectedDynastyId, followAgentId, timeSec);
      }
    }

    // 7. Living Atmosphere: Drifting Cloud Shadows, Circling Coastal Gulls & Horizon Mist
    if (lens === 'normal') {
      this._renderLivingAtmosphere(ctx, world, cam, timeSec, isNight);
    }

    // 8. Highlighted Dynasty Ancestral Pins & Migration Arc
    if (selectedDynastyId !== null) {
      this._renderSelectedDynastyPins(ctx, world, cam, selectedDynastyId, timeSec);
    }

    // 9. Active Section/District Box-Zoom Selection Marquee
    if (marqueeRect) {
      this._renderMarquee(ctx, marqueeRect);
    }

    // 10. Compass Rose & Zoom Depth Readout (skip duplicate in right half of curtain wipe)
    if (!clipRect || clipRect.x === 0) {
      this._renderCompass(ctx, cam);
    }

    ctx.restore();
  }

  _renderTerrainMesh(ctx, world, cam, env) {
    const { terrain, roads } = world;
    const s = terrain.size;
    // Use finest step=1 when zoomed closely into a street or household for buttery detail!
    const step = cam.zoom >= 3.6 ? 1 : 2;
    const cosY = Math.cos(cam.yaw);
    const sinY = Math.sin(cam.yaw);

    const xStart = sinY >= 0 ? 0 : s - step - 1;
    const xEnd = sinY >= 0 ? s - step : -1;
    const xDir = sinY >= 0 ? step : -step;

    const yStart = cosY >= 0 ? 0 : s - step - 1;
    const yEnd = cosY >= 0 ? s - step : -1;
    const yDir = cosY >= 0 ? step : -step;

    const baseScale = Math.min(this.width, this.height) / 104;
    const scale = baseScale * cam.zoom;
    const elevScale = scale * 1.08 * Math.sqrt(Math.max(0.05, 1 - cam.pitch * cam.pitch));
    const halfW = this.width * 0.5;
    const halfH = this.height * 0.55;
    const camCx = cam.cx;
    const camCy = cam.cy;
    const pitch = cam.pitch;

    const elevArr = terrain.elevation;
    const wdArr = terrain.waterDepth;
    const fertArr = terrain.fertility;
    const forestArr = terrain.forest;
    const stoneArr = terrain.stone;
    const slopeArr = terrain.slope;
    const riskArr = terrain.floodRisk;
    const seaLvl = terrain.effectiveSeaLevel;
    const wearArr = roads.wear;
    const tierArr = roads.roadTier;
    const lvArr = world.landValue;

    const { lens, winterAmt, autumnAmt, sunElev, duskGlow, timeSec } = env;
    const wave = Math.sin(timeSec * 2.2) * 0.06;

    let dynGrid = null;
    if (lens === 'dynasty') {
      dynGrid = this._buildDynastyColorGrid(world);
    }

    const projX = (wx, wy) => halfW + ((wx - camCx) * cosY - (wy - camCy) * sinY) * scale;
    const projY = (wx, wy, wz) => halfH + ((wx - camCx) * sinY + (wy - camCy) * cosY) * scale * pitch - wz * elevScale;

    for (let y = yStart; y !== yEnd; y += yDir) {
      if (y < 0 || y + step >= s) continue;
      for (let x = xStart; x !== xEnd; x += xDir) {
        if (x < 0 || x + step >= s) continue;

        const i00 = y * s + x;
        const i10 = y * s + (x + step);
        const i01 = (y + step) * s + x;
        const i11 = (y + step) * s + (x + step);

        const e00 = elevArr[i00];
        const e10 = elevArr[i10];
        const e01 = elevArr[i01];
        const e11 = elevArr[i11];
        const wd = (wdArr[i00] + wdArr[i10] + wdArr[i01] + wdArr[i11]) * 0.25;
        const isWater = wd > 0.08;

        const z00 = wdArr[i00] > 0.05 ? Math.max(e00, seaLvl) + wave : e00;
        const z10 = wdArr[i10] > 0.05 ? Math.max(e10, seaLvl) + wave : e10;
        const z01 = wdArr[i01] > 0.05 ? Math.max(e01, seaLvl) + wave : e01;
        const z11 = wdArr[i11] > 0.05 ? Math.max(e11, seaLvl) + wave : e11;

        const sx00 = projX(x, y);
        const sy00 = projY(x, y, z00);
        if (sx00 < -50 || sx00 > this.width + 50 || sy00 < -50 || sy00 > this.height + 50) continue;

        const sx10 = projX(x + step, y);
        const sy10 = projY(x + step, y, z10);
        const sx11 = projX(x + step, y + step);
        const sy11 = projY(x + step, y + step, z11);
        const sx01 = projX(x, y + step);
        const sy01 = projY(x, y + step, z01);

        // Soft directional sunlit hillshade
        const gx = (e10 - e00 + e11 - e01) * 0.25;
        const gy = (e01 - e00 + e11 - e10) * 0.25;
        const shade = Math.max(0.76, Math.min(1.16, 1.0 - gx * 0.10 - gy * 0.08));

        let r, g, b;
        // Smooth rolling painterly color undulation (zero harsh per-cell checkerboard!)
        const micro = Math.sin(x * 0.22 + y * 0.17) * Math.cos(x * 0.13 - y * 0.24);

        if (isWater) {
          const depthFactor = Math.min(1, wd / 3.2);
          const shimmer = Math.sin(x * 0.36 + y * 0.28 + timeSec * 2.4) * 7;
          const foam = wd < 0.38 ? (1 - wd / 0.38) * (0.62 + 0.38 * Math.sin(x * 0.55 + timeSec * 2.8)) : 0;
          r = 58 + (1 - depthFactor) * 64 + foam * 112 + shimmer * 0.3;
          g = 132 + (1 - depthFactor) * 64 + foam * 84 + shimmer * 0.45;
          b = 172 + (1 - depthFactor) * 44 + foam * 52 + shimmer * 0.6;
          if (lens === 'flood') {
            r = 28;
            g = 124 + (1 - depthFactor) * 48;
            b = 188;
          }
        } else {
          const avgE = (e00 + e10 + e01 + e11) * 0.25;
          const fert = (fertArr[i00] + fertArr[i10] + fertArr[i01] + fertArr[i11]) * 0.25;
          const forest = (forestArr[i00] + forestArr[i10] + forestArr[i01] + forestArr[i11]) * 0.25;
          const stone = (stoneArr[i00] + stoneArr[i10] + stoneArr[i01] + stoneArr[i11]) * 0.25;
          const slp = (slopeArr[i00] + slopeArr[i10] + slopeArr[i01] + slopeArr[i11]) * 0.25;

          // Lush sunlit coastal meadow palette (velvety smooth!)
          r = 104 + fert * 22 - forest * 22 + micro * 7;
          g = 158 + fert * 28 - forest * 12 + micro * 9;
          b = 68 + fert * 8 - forest * 14 + micro * 5;

          // Steep rocky coastal cliffs & upland granite outcrops
          if (slp > 0.34 || stone > 0.42) {
            const rockMix = Math.min(0.86, Math.max((slp - 0.3) * 1.8, (stone - 0.38) * 1.15));
            r = r * (1 - rockMix) + (148 + micro * 8) * rockMix;
            g = g * (1 - rockMix) + (154 + micro * 7) * rockMix;
            b = b * (1 - rockMix) + (158 + micro * 7) * rockMix;
          }

          // Smooth golden sandy beaches & wet shore edge blending into water
          if (avgE < seaLvl + 1.65) {
            const sandMix = Math.max(0, 1 - Math.max(0, avgE - seaLvl) / 1.65);
            const sBlend = sandMix * sandMix * 0.85;
            r = r * (1 - sBlend) + 222 * sBlend;
            g = g * (1 - sBlend) + 205 * sBlend;
            b = b * (1 - sBlend) + 162 * sBlend;
          }
          if (wd > 0.01) {
            const wetMix = Math.min(0.65, wd / 0.12);
            r = r * (1 - wetMix) + 128 * wetMix;
            g = g * (1 - wetMix) + 178 * wetMix;
            b = b * (1 - wetMix) + 196 * wetMix;
          }

          // Autumn gold & winter frost dusting
          if (autumnAmt > 0.12 && forest > 0.15) {
            r += autumnAmt * forest * 40;
            g += autumnAmt * forest * 10;
            b -= autumnAmt * forest * 14;
          }
          if (winterAmt > 0.22 && avgE > 9.0 - winterAmt * 4.5) {
            const snow = Math.min(0.76, winterAmt * ((avgE - (6.8 - winterAmt * 4.0)) / 9.5));
            if (snow > 0) {
              r = r * (1 - snow) + 236 * snow;
              g = g * (1 - snow) + 242 * snow;
              b = b * (1 - snow) + 248 * snow;
            }
          }

          // Smooth continuous desire-path wear blending (no hard stepped road pixels!)
          const wear = (wearArr[i00] + wearArr[i10] + wearArr[i01] + wearArr[i11]) * 0.25;
          const tier = tierArr[i00];
          if (wear > 1.2) {
            const roadBlend = Math.min(1.0, Math.log1p(wear) / 3.6);
            let rr = 196, rg = 166, rb = 116; // Warm sunlit dirt path
            if (tier >= 5) { rr = 216; rg = 205; rb = 182; }
            else if (tier === 4) { rr = 192; rg = 182; rb = 164; }
            else if (tier === 3) { rr = 195; rg = 174; rb = 138; }
            r = r * (1 - roadBlend) + (rr + micro * 5) * roadBlend;
            g = g * (1 - roadBlend) + (rg + micro * 5) * roadBlend;
            b = b * (1 - roadBlend) + (rb + micro * 4) * roadBlend;
          }

          // Diagnostic X-Ray Lens Overrides
          if (lens === 'desire') {
            const heat = Math.min(1, Math.log1p(wear) / 4.2);
            r = 24 + heat * 228;
            g = 32 + Math.pow(heat, 1.35) * 168;
            b = 42 + (1 - heat) * 22;
          } else if (lens === 'landvalue') {
            const lv = Math.min(1, lvArr[i00] * 1.45);
            r = 26 + lv * 220;
            g = 48 + lv * 150;
            b = 58 + (1 - lv) * 44;
          } else if (lens === 'flood') {
            const rk = riskArr[i00];
            if (rk > 0.05) {
              r = 45 + rk * 205;
              g = 88 * (1 - rk * 0.65);
              b = 96 * (1 - rk * 0.7);
            } else {
              r = 42 + avgE * 2.1;
              g = 58 + avgE * 2.3;
              b = 58 + avgE * 1.7;
            }
          } else if (lens === 'dynasty') {
            const dCol = dynGrid ? dynGrid[(y & ~1) * s + (x & ~1)] : null;
            if (dCol) {
              r = dCol[0]; g = dCol[1]; b = dCol[2];
            } else {
              r = r * 0.34 + 26; g = g * 0.34 + 30; b = b * 0.34 + 34;
            }
          } else if (lens === 'supply') {
            r = r * 0.4 + 18; g = g * 0.4 + 24; b = b * 0.4 + 30;
          }

          // Hillshade, warm daylight, and subtle atmospheric haze on distant ridges
          const lit = lens === 'normal' ? shade * (0.64 + sunElev * 0.42) : shade * 0.96;
          r = r * lit + (lens === 'normal' ? duskGlow * 18 : 0);
          g = g * lit + (lens === 'normal' ? duskGlow * 8 : 0);
          b = b * lit;

          if (lens === 'normal' && sy00 < this.height * 0.35 && cam.zoom < 3.0) {
            const haze = Math.max(0, (1 - sy00 / (this.height * 0.35)) * 0.32);
            r = r * (1 - haze) + 182 * haze;
            g = g * (1 - haze) + 210 * haze;
            b = b * (1 - haze) + 228 * haze;
          }
        }

        const colStr = `rgb(${Math.max(0, Math.min(255, r | 0))},${Math.max(0, Math.min(255, g | 0))},${Math.max(0, Math.min(255, b | 0))})`;
        ctx.fillStyle = colStr;
        ctx.beginPath();
        ctx.moveTo(sx00, sy00);
        ctx.lineTo(sx10, sy10);
        ctx.lineTo(sx11, sy11);
        ctx.lineTo(sx01, sy01);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = colStr;
        ctx.lineWidth = 0.85;
        ctx.stroke();

        // Cobblestone pavers & garden texture speckles when zoomed closely into streets!
        if (lens === 'normal' && !isWater && cam.zoom >= 3.2 && tierArr[i00] >= 4) {
          ctx.fillStyle = 'rgba(120, 112, 98, 0.28)';
          ctx.fillRect((sx00 + sx11) * 0.5 - 1.5, (sy00 + sy11) * 0.5 - 1, 3, 2);
        }

        if (!isWater && (lens === 'flood' || lens === 'landvalue') && Math.floor(e00 / 3) !== Math.floor(e10 / 3)) {
          ctx.strokeStyle = 'rgba(240, 232, 214, 0.24)';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
      }
    }
  }

  _buildDynastyColorGrid(world) {
    const s = world.terrain.size;
    const grid = new Array(s * s);
    const rgbCache = new Map();
    for (const [id, d] of world.dynasties.dynasties) {
      const hex = d.crestColor.replace('#', '');
      rgbCache.set(id, [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ]);
    }
    for (let i = 0; i < world.buildings.list.length; i++) {
      const b = world.buildings.list[i];
      if (!b.dynastyId || b.state === 'sunken') continue;
      const col = rgbCache.get(b.dynastyId);
      if (!col) continue;
      const cx = b.x | 0;
      const cy = b.y | 0;
      const rad = b.type === 'manor' || b.type === 'citadel' ? 6 : 4;
      for (let dy = -rad; dy <= rad; dy += 2) {
        const ny = cy + dy;
        if (ny < 0 || ny >= s) continue;
        for (let dx = -rad; dx <= rad; dx += 2) {
          const nx = cx + dx;
          if (nx < 0 || nx >= s) continue;
          if (dx * dx + dy * dy <= rad * rad) {
            grid[(ny & ~1) * s + (nx & ~1)] = col;
          }
        }
      }
    }
    return grid;
  }

  _renderSupplyVectors(ctx, world, cam, timeSec) {
    const agents = world.agents;
    const t = world.terrain;
    ctx.save();
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -(timeSec * 26) % 16;

    const vocColors = {
      farmer: 'rgba(235, 198, 78, 0.85)',
      fisher: 'rgba(84, 196, 232, 0.85)',
      woodcutter: 'rgba(116, 206, 108, 0.82)',
      mason: 'rgba(206, 194, 178, 0.85)',
      smith: 'rgba(238, 124, 72, 0.85)',
      merchant: 'rgba(248, 208, 96, 0.92)',
      miller: 'rgba(238, 220, 148, 0.82)',
      landowner: 'rgba(224, 112, 112, 0.82)',
    };

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.alive || a.waypoints.length === 0) continue;
      const e0 = Math.max(t.effectiveSeaLevel, t.sample(t.elevation, a.x, a.y));
      const p0 = this.project(a.x, a.y, e0 + 0.3, cam);
      const lastWp = a.waypoints[a.waypoints.length - 1];
      const e1 = Math.max(t.effectiveSeaLevel, t.sample(t.elevation, lastWp[0], lastWp[1]));
      const p1 = this.project(lastWp[0], lastWp[1], e1 + 0.3, cam);

      ctx.strokeStyle = vocColors[a.vocation] || 'rgba(245, 225, 175, 0.7)';
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderBridgesAndPiers(ctx, world, cam, sunElev) {
    const t = world.terrain;
    const { bridges, piers } = world.roads;
    const lit = 0.72 + sunElev * 0.28;

    for (let i = 0; i < bridges.length; i++) {
      const b = bridges[i];
      const e0 = Math.max(t.effectiveSeaLevel + 0.35, t.sample(t.elevation, b.x0, b.y0));
      const e1 = Math.max(t.effectiveSeaLevel + 0.35, t.sample(t.elevation, b.x1, b.y1));
      const p0 = this.project(b.x0, b.y0, e0 + 0.35, cam);
      const p1 = this.project(b.x1, b.y1, e1 + 0.35, cam);
      const midZ = Math.max(e0, e1) + (b.tier === 2 ? 1.15 : 0.65);
      const pm = this.project(b.cx, b.cy, midZ, cam);

      ctx.save();
      // Drop shadow on water
      ctx.strokeStyle = 'rgba(18, 42, 54, 0.35)';
      ctx.lineWidth = Math.max(3.5, p0.scale * 1.15);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy + 3);
      ctx.quadraticCurveTo(pm.sx, pm.sy + 4, p1.sx, p1.sy + 3);
      ctx.stroke();

      if (b.collapsed) {
        ctx.strokeStyle = 'rgba(115, 98, 80, 0.6)';
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = Math.max(2.2, p0.scale * 0.75);
      } else if (b.tier === 2) {
        ctx.strokeStyle = `rgb(${(218 * lit) | 0}, ${(208 * lit) | 0}, ${(190 * lit) | 0})`;
        ctx.lineWidth = Math.max(4, p0.scale * 1.25);
      } else {
        ctx.strokeStyle = `rgb(${(162 * lit) | 0}, ${(116 * lit) | 0}, ${(72 * lit) | 0})`;
        ctx.lineWidth = Math.max(3, p0.scale * 0.92);
      }
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.quadraticCurveTo(pm.sx, pm.sy, p1.sx, p1.sy);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < piers.length; i++) {
      const pr = piers[i];
      const e0 = Math.max(t.effectiveSeaLevel + 0.25, t.sample(t.elevation, pr.x, pr.y));
      const p0 = this.project(pr.x, pr.y, e0 + 0.2, cam);
      const p1 = this.project(pr.waterX, pr.waterY, t.effectiveSeaLevel + 0.28, cam);

      ctx.save();
      ctx.strokeStyle = pr.submerged
        ? 'rgba(84, 122, 134, 0.52)'
        : `rgb(${(152 * lit) | 0}, ${(110 * lit) | 0}, ${(68 * lit) | 0})`;
      ctx.lineWidth = Math.max(3.2, p0.scale * 1.05);
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
      ctx.restore();
    }
  }

  _renderDistrictBoxOnTerrain(ctx, world, cam, box) {
    const t = world.terrain;
    const corners = [
      [box.x0, box.y0],
      [box.x1, box.y0],
      [box.x1, box.y1],
      [box.x0, box.y1],
    ].map(([wx, wy]) => this.project(wx, wy, Math.max(t.effectiveSeaLevel, t.sample(t.elevation, wx, wy)) + 0.4, cam));

    ctx.save();
    ctx.fillStyle = 'rgba(226, 178, 86, 0.14)';
    ctx.strokeStyle = '#f0c466';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(corners[0].sx, corners[0].sy);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].sx, corners[i].sy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawTree(ctx, d, winterAmt, autumnAmt, timeSec, lens) {
    const sprite = GAME_SPRITES[d.treeKind === 'pine' ? 'tree_pine' : 'tree_oak'];
    const size = Math.max(8, d.scale * 3.15);
    const sway = Math.sin(timeSec * 1.45 + d.x * 0.65) * Math.min(2.4, size * 0.045);

    if (lens !== 'normal') {
      ctx.fillStyle = 'rgba(72, 128, 76, 0.34)';
      ctx.beginPath();
      ctx.arc(d.sx, d.sy - size * 0.3, size * 0.25, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (sprite) {
      const aspect = sprite.width / sprite.height;
      const drawH = size;
      const drawW = drawH * aspect;
      ctx.save();
      ctx.translate(d.sx + sway * 0.4, d.sy + drawH * 0.08);
      if (d.flip < 0) ctx.scale(-1, 1);
      // Soft contact shadow
      ctx.fillStyle = 'rgba(22, 42, 18, 0.24)';
      ctx.beginPath();
      ctx.ellipse(0, -drawH * 0.04, drawW * 0.36, drawH * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(sprite, -drawW * 0.5, -drawH * 0.94, drawW, drawH);
      ctx.restore();
    } else {
      ctx.fillStyle = '#4e8f3c';
      ctx.beginPath();
      ctx.arc(d.sx, d.sy - size * 0.35, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawBuilding(ctx, d, world, cam, selectedDynastyId, selectedBuildingId, timeSec, lens, focusActive = false, isNight = false) {
    const { b, sx, sy, scale } = d;
    const dyn = b.dynastyId ? world.dynasties.dynasties.get(b.dynastyId) : null;
    const crest = dyn ? dyn.crestColor : '#d9a44b';
    const isSelDyn = selectedDynastyId !== null && b.dynastyId === selectedDynastyId;
    const isSelBld = selectedBuildingId !== null && b.id === selectedBuildingId;
    const isWonder = b.type === 'marketbell' || b.type === 'lighthouse' || b.type === 'abbey';
    const prog = typeof b.buildProgress === 'number' ? b.buildProgress : 1.0;

    const isRuin = b.state !== 'active';
    const spriteKey = isRuin
      ? 'ruin'
      : b.type === 'lighthouse'
        ? (prog < 0.45 ? 'ruin' : 'citadel')
        : b.type === 'abbey'
          ? (prog < 0.45 ? 'ruin' : 'manor')
          : b.type === 'marketbell'
            ? 'aqueduct'
            : b.type;
    const sprite = GAME_SPRITES[spriteKey] || GAME_SPRITES.hut;

    const typeMult =
      b.type === 'lighthouse' ? 4.65
      : b.type === 'abbey' ? 4.35
      : b.type === 'citadel' ? 4.4
      : b.type === 'manor' ? 4.1
      : b.type === 'marketbell' ? 3.25
      : b.type === 'warehouse' ? 3.55
      : b.type === 'townhouse' ? 3.15 + (b.stories - 1) * 0.38
      : b.type === 'watermill' || b.type === 'workshop' ? 3.35
      : b.type === 'aqueduct' || b.type === 'seawall' ? 3.4
      : b.type === 'farm' ? 3.3
      : 2.95;

    const drawSize = Math.max(15, b.radius * scale * typeMult * 0.72);
    const hitR = Math.max(10, drawSize * 0.44);
    this.hitTargets.push({ kind: 'building', entity: b, sx, sy: sy - drawSize * 0.3, r: hitR });

    ctx.save();
    ctx.translate(sx, sy);

    // Focus Dimming: gently soften unrelated buildings when inspecting a specific Household or Dynasty!
    const dimOthers = focusActive && !isSelBld && !isSelDyn && !isWonder;
    if (dimOthers) ctx.globalAlpha = 0.54;

    if (isSelBld || isSelDyn || lens === 'dynasty') {
      ctx.strokeStyle = isSelBld ? '#ffd978' : crest;
      ctx.fillStyle = isSelBld ? 'rgba(255, 217, 120, 0.24)' : 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = isSelBld ? 2.6 : 1.7;
      ctx.beginPath();
      ctx.ellipse(0, 1, drawSize * 0.48, drawSize * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (b.state !== 'sunken') {
      ctx.fillStyle = 'rgba(20, 28, 20, 0.28)';
      ctx.beginPath();
      ctx.ellipse(drawSize * 0.05, drawSize * 0.04, drawSize * 0.42, drawSize * 0.19, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (b.type === 'marketbell' && b.state === 'active') {
      // Bespoke painterly Crossroads Market Bell Pavilion & striped awnings!
      const s = drawSize * 0.48;
      // Cobblestone plaza base
      ctx.fillStyle = '#c9beaa';
      ctx.strokeStyle = '#7c6e58';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 1.05, s * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Striped market stalls
      ctx.fillStyle = '#c74c36';
      ctx.fillRect(-s * 0.82, -s * 0.42, s * 0.45, s * 0.24);
      ctx.fillStyle = '#f4ead2';
      ctx.fillRect(-s * 0.68, -s * 0.42, s * 0.15, s * 0.24);
      ctx.fillStyle = '#3c8596';
      ctx.fillRect(s * 0.36, -s * 0.38, s * 0.44, s * 0.22);
      ctx.fillStyle = '#f4ead2';
      ctx.fillRect(s * 0.52, -s * 0.38, s * 0.14, s * 0.22);
      // Timber belfry arch
      ctx.strokeStyle = '#5c3c22';
      ctx.lineWidth = Math.max(2, s * 0.14);
      ctx.beginPath();
      ctx.moveTo(-s * 0.26, 0);
      ctx.lineTo(-s * 0.26, -s * 0.92);
      ctx.lineTo(s * 0.26, -s * 0.92);
      ctx.lineTo(s * 0.26, 0);
      ctx.stroke();
      // Terracotta belfry roof
      ctx.fillStyle = '#c85a32';
      ctx.beginPath();
      ctx.moveTo(-s * 0.42, -s * 0.88);
      ctx.lineTo(0, -s * 1.28);
      ctx.lineTo(s * 0.42, -s * 0.88);
      ctx.closePath();
      ctx.fill();
      // Gently swaying golden bronze bell
      const swing = Math.sin(timeSec * 2.8 + b.id) * 0.18;
      ctx.save();
      ctx.translate(0, -s * 0.86);
      ctx.rotate(swing);
      ctx.fillStyle = '#ecc05a';
      ctx.strokeStyle = '#754e16';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-s * 0.14, s * 0.34);
      ctx.quadraticCurveTo(-s * 0.12, s * 0.04, 0, 0);
      ctx.quadraticCurveTo(s * 0.12, s * 0.04, s * 0.14, s * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (sprite) {
      const aspect = sprite.width / sprite.height;
      const drawW = drawSize * (aspect >= 1 ? 1.0 : aspect);
      const drawH = drawSize * (aspect >= 1 ? 1.0 / aspect : 1.0);
      const flip = Math.cos(b.angle + cam.yaw) < 0 ? -1 : 1;

      ctx.save();
      if (b.state === 'sunken') {
        ctx.globalAlpha *= 0.68;
      } else if (lens !== 'normal' && !isSelDyn && !isSelBld) {
        ctx.globalAlpha *= 0.72;
      }
      if (flip < 0) ctx.scale(-1, 1);
      // Monuments under construction rise visually as carts deliver stone!
      if (prog < 1.0) {
        const visH = Math.max(0.32, prog);
        ctx.drawImage(
          sprite,
          0,
          sprite.height * (1 - visH),
          sprite.width,
          sprite.height * visH,
          -drawW * 0.5,
          -drawH * (0.84 * visH),
          drawW,
          drawH * visH
        );
      } else {
        ctx.drawImage(sprite, -drawW * 0.5, -drawH * 0.84, drawW, drawH);
      }
      ctx.restore();

      // Wooden scaffolding & brass progress badge while Monument is under construction!
      if (prog < 1.0 && b.state === 'active') {
        ctx.strokeStyle = '#9c7244';
        ctx.lineWidth = Math.max(1.2, drawSize * 0.025);
        for (const px of [-drawW * 0.32, 0, drawW * 0.32]) {
          ctx.beginPath();
          ctx.moveTo(px, 0);
          ctx.lineTo(px, -drawH * 0.72);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(-drawW * 0.35, -drawH * 0.36);
        ctx.lineTo(drawW * 0.35, -drawH * 0.36);
        ctx.stroke();

        // Compact gold progress bar
        const bw = Math.max(36, drawW * 0.62);
        ctx.fillStyle = 'rgba(28, 20, 14, 0.88)';
        ctx.fillRect(-bw * 0.5, -drawH * 0.86, bw, 7);
        ctx.fillStyle = '#f0c45c';
        ctx.fillRect(-bw * 0.5 + 1, -drawH * 0.86 + 1, (bw - 2) * prog, 5);
      }

      // Completed Coastal Great Lighthouse: Luminous Glass Lantern & Sweeping Volumetric Beacon!
      if (b.type === 'lighthouse' && prog >= 1.0 && b.state === 'active') {
        const topY = -drawH * 0.84;
        const beamAng = timeSec * 0.75 + b.id;
        const beamLen = drawSize * (isNight ? 3.2 : 1.75);
        ctx.save();
        ctx.translate(0, topY);
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, beamLen);
        grad.addColorStop(0, isNight ? 'rgba(255, 232, 148, 0.78)' : 'rgba(255, 236, 165, 0.42)');
        grad.addColorStop(1, 'rgba(255, 232, 148, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, beamLen, beamAng - 0.22, beamAng + 0.22);
        ctx.closePath();
        ctx.fill();
        // Glowing beacon orb
        ctx.fillStyle = '#fff3b8';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(3.5, drawSize * 0.085), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Completed Hilltop Abbey: Warm golden sanctuary halo
      if (b.type === 'abbey' && prog >= 1.0 && b.state === 'active') {
        ctx.strokeStyle = 'rgba(240, 206, 114, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, drawW * 0.52, drawH * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Shimmering water wave ripple lapping across sunken flood ruins
      if (b.state === 'sunken') {
        ctx.strokeStyle = 'rgba(182, 232, 246, 0.68)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, -drawH * 0.14, drawW * 0.42, drawH * 0.14, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Warm twilight lantern window glow at dusk/night!
      if (isNight && b.state === 'active' && lens === 'normal' && drawSize > 18) {
        const glowR = drawSize * 0.26;
        const lg = ctx.createRadialGradient(0, -drawH * 0.34, 1, 0, -drawH * 0.34, glowR);
        lg.addColorStop(0, 'rgba(255, 204, 108, 0.55)');
        lg.addColorStop(1, 'rgba(255, 180, 76, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(0, -drawH * 0.34, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cozy chimney smoke wisps (Semantic LOD: fade in smoothly at neighborhood zoom >= 2.2!)
      if (
        b.state === 'active' &&
        lens === 'normal' &&
        cam.zoom >= 2.1 &&
        drawSize > 24 &&
        (b.type === 'hut' || b.type === 'farm' || b.type === 'townhouse' || b.type === 'workshop' || b.type === 'lodge' || b.type === 'manor')
      ) {
        const smokeAlpha = Math.min(1, (cam.zoom - 2.0) / 1.5);
        for (let p = 0; p < 3; p++) {
          const cycle = (timeSec * 0.42 + b.id * 0.37 + p * 0.33) % 1;
          const smX = Math.sin(cycle * 5 + b.id) * (drawSize * 0.08) + cycle * drawSize * 0.12;
          const smY = -drawH * 0.82 - cycle * drawH * 0.48;
          const smR = (2.2 + cycle * 4.5) * (drawSize / 48);
          ctx.fillStyle = `rgba(246, 248, 250, ${(1 - cycle) * 0.4 * smokeAlpha})`;
          ctx.beginPath();
          ctx.arc(smX, smY, Math.max(1.2, smR), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Heraldic crest pin only on selected dynasty/building (keeps overview uncluttered!)
      if ((isSelDyn || isSelBld) && b.dynastyId) {
        ctx.fillStyle = crest;
        ctx.strokeStyle = '#fff5e0';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, -drawH * 0.88, Math.max(3.2, Math.min(5.5, cam.zoom * 1.1)), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Floating house nameplate strictly on selected household
      if (isSelBld && b.state === 'active') {
        const label = b.label;
        ctx.font = '700 11px Georgia, serif';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(32, 22, 14, 0.90)';
        ctx.strokeStyle = '#f0c66c';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(-tw * 0.5 - 8, -drawH * 0.98 - 18, tw + 16, 20, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fbf1dc';
        ctx.textAlign = 'center';
        ctx.fillText(label, 0, -drawH * 0.98 - 4);
      }
    }

    ctx.restore();
  }

  _drawGrave(ctx, d, world, selectedDynastyId, zoom) {
    const { g, sx, sy, scale, isSelectedDyn } = d;
    const dyn = world.dynasties.dynasties.get(g.dynastyId);
    const r = Math.max(2.2, Math.min(8, scale * 0.36));

    this.hitTargets.push({ kind: 'grave', entity: g, sx, sy, r: Math.max(7, r * 2.4) });

    ctx.save();
    ctx.fillStyle = 'rgba(26, 36, 22, 0.32)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 0.5, r * 1.2, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isSelectedDyn ? (dyn ? dyn.crestColor : '#f2c15a') : '#d9d3c5';
    ctx.strokeStyle = '#4a463d';
    ctx.lineWidth = 0.8;
    ctx.fillRect(sx - r * 0.58, sy - r * 2.0, r * 1.16, r * 2.0);
    ctx.beginPath();
    ctx.arc(sx, sy - r * 2.0, r * 0.58, Math.PI, 0);
    ctx.fill();
    ctx.stroke();

    if (zoom >= 5.5 && isSelectedDyn) {
      ctx.font = '600 9px system-ui';
      ctx.fillStyle = 'rgba(24, 19, 14, 0.85)';
      ctx.textAlign = 'center';
      ctx.fillText(`✝ ${g.name.split(' ')[0]}`, sx, sy - r * 2.9);
    }
    ctx.restore();
  }

  _drawAgent(ctx, d, world, cam, selectedDynastyId, followAgentId, timeSec) {
    const { a, sx, sy, scale, facingLeft, moving } = d;
    const dyn = world.dynasties.dynasties.get(a.dynastyId);
    const crest = dyn ? dyn.crestColor : '#e8dfc8';
    const isSelDyn = selectedDynastyId !== null && a.dynastyId === selectedDynastyId;
    const isFollowed = followAgentId !== null && a.id === followAgentId;

    const bob = moving ? Math.abs(Math.sin(timeSec * 8.5 + a.id * 1.7)) * Math.min(3.5, scale * 0.25) : 0;

    ctx.save();
    ctx.translate(sx, sy);

    if (a.mode === 'boat') {
      const sprite = GAME_SPRITES.boat;
      const sz = Math.max(14, scale * 2.25);
      this.hitTargets.push({ kind: 'agent', entity: a, sx, sy: sy - sz * 0.3, r: Math.max(10, sz * 0.45) });

      ctx.strokeStyle = 'rgba(225, 246, 252, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 2, sz * 0.44, sz * 0.16, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (sprite) {
        const aspect = sprite.width / sprite.height;
        const w = sz * aspect;
        const h = sz;
        ctx.save();
        ctx.translate(0, Math.sin(timeSec * 3.0 + a.id) * 1.4);
        if (facingLeft) ctx.scale(-1, 1);
        ctx.drawImage(sprite, -w * 0.5, -h * 0.78, w, h);
        ctx.restore();
      }
    } else if (a.mode === 'cart') {
      // Semantic LOD: at macro overview, show subtle caravan dot; bloom into full covered ox-cart at zoom >= 2.2!
      if (cam.zoom < 2.2 && !isFollowed && !isSelDyn) {
        ctx.fillStyle = '#c88c44';
        ctx.beginPath();
        ctx.arc(0, -1, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }
      const sprite = GAME_SPRITES.cart;
      const sz = Math.max(13, scale * 2.0);
      this.hitTargets.push({ kind: 'agent', entity: a, sx, sy: sy - sz * 0.3, r: Math.max(10, sz * 0.45) });

      ctx.fillStyle = 'rgba(20, 22, 16, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 1, sz * 0.42, sz * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();

      if (sprite) {
        const aspect = sprite.width / sprite.height;
        const w = sz * aspect;
        const h = sz;
        ctx.save();
        ctx.translate(0, -bob * 0.5);
        if (facingLeft) ctx.scale(-1, 1);
        ctx.drawImage(sprite, -w * 0.5, -h * 0.82, w, h);
        ctx.restore();
      }
    } else {
      // Semantic Zoom LOD: at valley overview (< 2.6x), render delicate warm commuter specks so landscape breathes!
      if (cam.zoom < 2.6 && !isFollowed && !isSelDyn) {
        ctx.fillStyle = 'rgba(252, 238, 205, 0.72)';
        ctx.beginPath();
        ctx.arc(0, -1.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      const sprite = GAME_SPRITES[villagerSpriteKey(a.vocation)];
      const h = Math.max(12, Math.min(54, scale * 1.72));
      const w = sprite ? h * (sprite.width / sprite.height) : h * 0.6;
      this.hitTargets.push({ kind: 'agent', entity: a, sx, sy: sy - h * 0.45, r: Math.max(9, h * 0.52) });

      ctx.fillStyle = 'rgba(16, 22, 14, 0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 1, Math.max(3, w * 0.42), Math.max(1.8, w * 0.2), 0, 0, Math.PI * 2);
      ctx.fill();

      if (isFollowed || isSelDyn) {
        ctx.strokeStyle = isFollowed ? '#ffe078' : crest;
        ctx.lineWidth = isFollowed ? 2.4 : 1.8;
        ctx.beginPath();
        ctx.ellipse(0, 1, Math.max(4, w * 0.52), Math.max(2.2, w * 0.26), 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (sprite) {
        ctx.save();
        ctx.translate(0, -bob);
        const lean = moving ? Math.sin(timeSec * 8.5 + a.id) * 0.05 : 0;
        ctx.rotate(lean);
        if (facingLeft) ctx.scale(-1, 1);
        ctx.drawImage(sprite, -w * 0.5, -h * 0.95, w, h);
        ctx.restore();
      }

      if (isFollowed || (cam.zoom >= 6.4 && isSelDyn)) {
        const tag = `${a.name} · ${a.vocation}`;
        ctx.font = '600 10px system-ui, sans-serif';
        const tw = ctx.measureText(tag).width;
        ctx.fillStyle = isFollowed ? 'rgba(42, 28, 14, 0.94)' : 'rgba(26, 20, 14, 0.86)';
        ctx.strokeStyle = isFollowed ? '#f4c762' : crest;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-tw * 0.5 - 6, -h - 18, tw + 12, 15, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#faf1de';
        ctx.textAlign = 'center';
        ctx.fillText(tag, 0, -h - 7);
      }
    }

    ctx.restore();
  }

  /**
   * Living Atmosphere: slow sun-dappled drifting cloud shadows across hills,
   * graceful coastal gulls banking over the estuary bay, and soft distant horizon mist.
   */
  _renderLivingAtmosphere(ctx, world, cam, timeSec, isNight) {
    ctx.save();
    // 1. Drifting translucent cloud shadows across the valley
    if (!isNight && cam.zoom < 4.5) {
      for (let c = 0; c < 4; c++) {
        const cx = ((timeSec * (11 + c * 3) + c * 340) % (this.width + 420)) - 210;
        const cy = this.height * (0.22 + c * 0.19) + Math.sin(timeSec * 0.2 + c) * 28;
        const rx = 140 + c * 35;
        const ry = 55 + c * 14;
        const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, rx);
        grad.addColorStop(0, 'rgba(18, 42, 56, 0.085)');
        grad.addColorStop(1, 'rgba(18, 42, 56, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Graceful white coastal gulls circling over the estuary bay
    const mouth = world.terrain.riverMouth;
    const baseP = this.project(mouth.x, mouth.y + 8, 9, cam);
    if (baseP.sx > -200 && baseP.sx < this.width + 200) {
      ctx.strokeStyle = isNight ? 'rgba(200, 218, 232, 0.4)' : 'rgba(255, 255, 255, 0.82)';
      ctx.lineWidth = 1.4;
      for (let g = 0; g < 6; g++) {
        const ang = timeSec * (0.38 + (g % 3) * 0.09) + g * 1.15;
        const rad = (48 + g * 18) * Math.min(1.6, cam.zoom * 0.65);
        const gx = baseP.sx + Math.cos(ang) * rad;
        const gy = baseP.sy + Math.sin(ang) * rad * 0.45;
        const wing = 3.2 + Math.sin(timeSec * 6.5 + g * 2) * 1.8;
        ctx.beginPath();
        ctx.moveTo(gx - 4.5, gy - wing * 0.6);
        ctx.quadraticCurveTo(gx - 1.5, gy - wing, gx, gy);
        ctx.quadraticCurveTo(gx + 1.5, gy - wing, gx + 4.5, gy - wing * 0.6);
        ctx.stroke();
      }
    }

    // 3. Soft sunlit mountain horizon mist
    if (!isNight && cam.zoom < 3.0) {
      const mistH = this.height * 0.22;
      const mistGrad = ctx.createLinearGradient(0, 0, 0, mistH);
      mistGrad.addColorStop(0, 'rgba(195, 222, 238, 0.42)');
      mistGrad.addColorStop(1, 'rgba(195, 222, 238, 0)');
      ctx.fillStyle = mistGrad;
      ctx.fillRect(0, 0, this.width, mistH);
    }
    ctx.restore();
  }

  _renderSelectedDynastyPins(ctx, world, cam, dynastyId, timeSec) {
    const dyn = world.dynasties.dynasties.get(dynastyId);
    if (!dyn) return;
    const t = world.terrain;
    const pulse = 0.82 + 0.18 * Math.sin(timeSec * 4.0);

    ctx.save();
    const pins = [];
    for (let i = 0; i < world.buildings.list.length; i++) {
      const b = world.buildings.list[i];
      if (b.dynastyId === dynastyId) {
        pins.push({ x: b.x, y: b.y, kind: b.state === 'active' ? 'home' : 'ruin' });
      }
    }
    const dynGraves = world.dynasties.gravestones.filter((g) => g.dynastyId === dynastyId);
    const stepG = Math.max(1, Math.floor(dynGraves.length / 10));
    for (let i = 0; i < dynGraves.length; i += stepG) {
      pins.push({ x: dynGraves[i].x, y: dynGraves[i].y, kind: 'grave' });
    }

    if (pins.length > 1) {
      ctx.strokeStyle = dyn.crestColor;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      const pFirst = this.project(pins[0].x, pins[0].y, Math.max(t.effectiveSeaLevel, t.sample(t.elevation, pins[0].x, pins[0].y)) + 1.8, cam);
      for (let i = 1; i < Math.min(pins.length, 14); i++) {
        const pi = this.project(pins[i].x, pins[i].y, Math.max(t.effectiveSeaLevel, t.sample(t.elevation, pins[i].x, pins[i].y)) + 1.8, cam);
        ctx.beginPath();
        ctx.moveTo(pFirst.sx, pFirst.sy);
        ctx.lineTo(pi.sx, pi.sy);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1.0;
    }

    for (let i = 0; i < Math.min(pins.length, 24); i++) {
      const pn = pins[i];
      const elev = Math.max(t.effectiveSeaLevel, t.sample(t.elevation, pn.x, pn.y));
      const base = this.project(pn.x, pn.y, elev + 1.2, cam);
      if (base.sx < -25 || base.sx > this.width + 25 || base.sy < -25 || base.sy > this.height + 25) continue;
      const pinH = pn.kind === 'home' ? 22 : 14;

      ctx.strokeStyle = '#fff5dc';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(base.sx, base.sy);
      ctx.lineTo(base.sx, base.sy - pinH);
      ctx.stroke();

      ctx.fillStyle = pn.kind === 'ruin' ? '#9a9282' : pn.kind === 'grave' ? '#efe8d8' : dyn.crestColor;
      ctx.beginPath();
      ctx.arc(base.sx, base.sy - pinH, pn.kind === 'home' ? 5.2 * pulse : 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#251a11';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderMarquee(ctx, rect) {
    const x = Math.min(rect.x0, rect.x1);
    const y = Math.min(rect.y0, rect.y1);
    const w = Math.abs(rect.x1 - rect.x0);
    const h = Math.abs(rect.y1 - rect.y0);
    ctx.save();
    ctx.fillStyle = 'rgba(232, 184, 88, 0.16)';
    ctx.strokeStyle = '#f3c96b';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  _renderCompass(ctx, cam) {
    const cx = this.width - 36;
    const cy = this.height - 36;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(34, 24, 16, 0.84)';
    ctx.strokeStyle = '#c89e52';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.rotate(cam.yaw);
    ctx.fillStyle = '#e5b352';
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(-4, 0);
    ctx.lineTo(4, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#9c8c74';
    ctx.beginPath();
    ctx.moveTo(0, 13);
    ctx.lineTo(-4, 0);
    ctx.lineTo(4, 0);
    ctx.closePath();
    ctx.fill();

    ctx.rotate(-cam.yaw);
    ctx.font = '700 9px monospace';
    ctx.fillStyle = '#f3e5c8';
    ctx.textAlign = 'center';
    ctx.fillText(`${cam.zoom.toFixed(1)}x`, 0, 31);
    ctx.restore();
  }

  hitTest(mx, my) {
    let best = null;
    let bestD = 26;
    const priority = { agent: 0, building: 1, grave: 2 };
    for (let i = this.hitTargets.length - 1; i >= 0; i--) {
      const t = this.hitTargets[i];
      const d = Math.hypot(t.sx - mx, t.sy - my);
      if (d <= t.r + 5) {
        const eff = d + priority[t.kind] * 1.8;
        if (eff < bestD) {
          bestD = eff;
          best = t;
        }
      }
    }
    return best;
  }
}

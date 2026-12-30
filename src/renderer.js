/**
 * Organic Polis — High-DPI 2.5D Orbitable Terrain Diorama Renderer (60fps)
 *
 * Features:
 * - True 3D elevation-extruded relief mesh sorted back-to-front per camera yaw/pitch
 * - Smooth orbit (yaw), tilt (pitch), pan, and zoom (with split-screen Camera Lock sync)
 * - Seasonal palette (spring bloom, summer lush, autumn ochre, winter snowline) & day-night sun lighting
 * - Animated coastal tides, flowing river shimmer, rising/falling floodwater plane
 * - Desire-path road ribbons (trampled grass -> dirt -> gravel -> cobblestone -> grand paved avenue)
 * - Wooden footbridges, stone arch bridges, harbor piers, swaying forest groves
 * - Zero-grid contour- & street-aligned 3D-extruded buildings (huts, terraced farms, watermills,
 *   workshops, multi-story townhouses, dockland warehouses, walled manors, hill citadels,
 *   seawall dikes, civic aqueducts), ivy-overgrown ruins, sunken flood ruins, and memorial gravestones
 * - Bustling citizens (heraldic crest cloaks), ox carts, and estuary boats with sub-tick interpolation
 * - 6 Diagnostic X-Ray Lenses + glowing Ancestral Dynasty Map Pins
 */

import { TICKS_PER_YEAR } from '../sim/agents.js';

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
    zoom: 1.18,
    yaw: 0.62,    // radians (0..2pi)
    pitch: 0.56,  // 0.35 (steep 2.5D) .. 0.96 (near top-down)
  };
}

export class TerrariumRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.width = 800;
    this.height = 600;
    this.dpr = 1;
    this.hitTargets = []; // Cached screen-space pickable entities from latest frame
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

  /**
   * Projects continuous world (wx, wy, wz) -> screen (sx, sy, depth)
   */
  project(wx, wy, wz, cam) {
    const dx = wx - cam.cx;
    const dy = wy - cam.cy;
    const cosY = Math.cos(cam.yaw);
    const sinY = Math.sin(cam.yaw);
    const rx = dx * cosY - dy * sinY;
    const ry = dx * sinY + dy * cosY;

    const baseScale = Math.min(this.width, this.height) / 106;
    const scale = baseScale * cam.zoom;
    const elevScale = scale * 1.15 * Math.sqrt(Math.max(0.05, 1 - cam.pitch * cam.pitch));

    const sx = this.width * 0.5 + rx * scale;
    const sy = this.height * 0.54 + ry * scale * cam.pitch - wz * elevScale;
    return { sx, sy, depth: ry, scale, elevScale };
  }

  /** Inverse approximate screen delta -> world pan delta */
  screenDeltaToWorld(dsx, dsy, cam) {
    const baseScale = Math.min(this.width, this.height) / 106;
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

  _ensureTreeCoords(seed) {
    if (this._treeCacheSeed === seed) return;
    this._treeCacheSeed = seed;
    this._treeCoords = [];
    // Deterministic scattered organic forest positions across 128x128
    let s = (seed ^ 0x9e3779b9) >>> 0;
    const rand = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), s | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let k = 0; k < 680; k++) {
      this._treeCoords.push({
        x: 4 + rand() * 120,
        y: 4 + rand() * 120,
        scale: 0.72 + rand() * 0.55,
        kind: rand() < 0.55 ? 'pine' : 'oak',
      });
    }
  }

  /**
   * Main 60fps render entry point.
   */
  render(world, cam, opts = {}) {
    this.resize();
    this._ensureTreeCoords(world.seed);
    const ctx = this.ctx;
    const {
      lens = 'normal',
      selectedDynastyId = null,
      interp = 0,
      timeSec = 0,
      dayNight = true,
    } = opts;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Day-night & seasonal lighting computation
    const seasonPhase = (world.tick % TICKS_PER_YEAR) / TICKS_PER_YEAR; // 0..1
    const winterAmt = Math.max(0, Math.sin((seasonPhase - 0.62) * Math.PI * 2)) * (0.35 + world.params.winterSeverity * 0.65);
    const autumnAmt = Math.max(0, Math.sin((seasonPhase - 0.38) * Math.PI * 2));
    const dayPhase = dayNight ? (timeSec * 0.085) % 1 : 0.25; // Gentle sunlit day-dusk cycle
    const sunElev = 0.52 + 0.48 * Math.sin(dayPhase * Math.PI * 2); // 0.04 (twilight) .. 1.0 (noon)
    const duskGlow = Math.max(0, 1 - Math.abs(sunElev - 0.38) * 3.8);
    const isNight = sunElev < 0.34;

    // Sky / Drafting-Table Atmospheric Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    if (lens !== 'normal') {
      bgGrad.addColorStop(0, '#0e141a');
      bgGrad.addColorStop(1, '#161f27');
    } else if (isNight) {
      bgGrad.addColorStop(0, '#0f1722');
      bgGrad.addColorStop(1, '#1a2736');
    } else {
      bgGrad.addColorStop(0, `rgb(${Math.round(22 + duskGlow * 28)}, ${Math.round(30 + duskGlow * 14)}, ${Math.round(40 + sunElev * 16)})`);
      bgGrad.addColorStop(1, `rgb(${Math.round(16 + duskGlow * 18)}, ${Math.round(24 + sunElev * 12)}, ${Math.round(32 + sunElev * 12)})`);
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // 1. Render 2.5D Height-Extruded Terrain Relief Mesh (step = 2 -> 63x63 quads, back-to-front!)
    this._renderTerrainMesh(ctx, world, cam, {
      lens,
      winterAmt,
      autumnAmt,
      sunElev,
      duskGlow,
      timeSec,
    });

    // 2. Render X-Ray Supply Chain Flow Vectors if Supply lens active
    if (lens === 'supply') {
      this._renderSupplyVectors(ctx, world, cam, timeSec);
    }

    // 3. Render Bridges & Harbor Piers
    this._renderBridgesAndPiers(ctx, world, cam, sunElev);

    // 4. Depth-Sorted 3D World Objects: Trees, Buildings, Ruins, Gravestones, Citizens, Carts & Boats
    this.hitTargets = [];
    const drawables = [];

    // 4a. Swaying forest groves (cull where deforested or submerged)
    const t = world.terrain;
    const trees = this._treeCoords;
    for (let i = 0; i < trees.length; i++) {
      const tr = trees[i];
      const idx = t.idx(tr.x, tr.y);
      const density = t.forest[idx];
      if (density < 0.22 || t.waterDepth[idx] > 0.08 || world.roads.wear[idx] > 8) continue;
      const elev = t.elevation[idx];
      const p = this.project(tr.x, tr.y, elev, cam);
      if (p.sx < -25 || p.sx > this.width + 25 || p.sy < -25 || p.sy > this.height + 25) continue;
      drawables.push({
        kind: 'tree',
        depth: p.depth,
        sx: p.sx,
        sy: p.sy,
        scale: p.scale * tr.scale * (0.65 + density * 0.5),
        treeKind: tr.kind,
        elev,
        x: tr.x,
      });
    }

    // 4b. Buildings & Ruins (Active, Overgrown Ruins, Sunken Flood Ruins)
    const bList = world.buildings.list;
    for (let i = 0; i < bList.length; i++) {
      const b = bList[i];
      const elev = Math.max(t.effectiveSeaLevel - 0.3, t.sample(t.elevation, b.x, b.y));
      const p = this.project(b.x, b.y, elev, cam);
      if (p.sx < -40 || p.sx > this.width + 40 || p.sy < -40 || p.sy > this.height + 40) continue;
      drawables.push({
        kind: 'building',
        depth: p.depth + 0.15,
        sx: p.sx,
        sy: p.sy,
        scale: p.scale,
        elevScale: p.elevScale,
        b,
      });
    }

    // 4c. Memorial Gravestones (show prominently when zoomed in or belonging to selected dynasty!)
    const graves = world.dynasties.gravestones;
    const showAllGraves = cam.zoom >= 1.05 || lens === 'dynasty';
    for (let i = 0; i < graves.length; i++) {
      const g = graves[i];
      const isSelectedDyn = selectedDynastyId !== null && g.dynastyId === selectedDynastyId;
      if (!showAllGraves && !isSelectedDyn && i % 3 !== 0) continue;
      const elev = t.sample(t.elevation, g.x, g.y);
      if (t.waterDepth[t.idx(g.x, g.y)] > 0.35 && !isSelectedDyn) continue;
      const p = this.project(g.x, g.y, elev, cam);
      if (p.sx < -20 || p.sx > this.width + 20 || p.sy < -20 || p.sy > this.height + 20) continue;
      drawables.push({
        kind: 'grave',
        depth: p.depth + 0.05,
        sx: p.sx,
        sy: p.sy,
        scale: p.scale,
        g,
        isSelectedDyn,
      });
    }

    // 4d. Living Citizens, Carts & Boats (smoothly interpolated between prevX/Y and x/y!)
    const agents = world.agents;
    const alpha = Math.max(0, Math.min(1, interp));
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.alive) continue;
      const ax = a.prevX + (a.x - a.prevX) * alpha;
      const ay = a.prevY + (a.y - a.prevY) * alpha;
      const elev = Math.max(t.effectiveSeaLevel, t.sample(t.elevation, ax, ay));
      const p = this.project(ax, ay, elev, cam);
      if (p.sx < -18 || p.sx > this.width + 18 || p.sy < -18 || p.sy > this.height + 18) continue;
      drawables.push({
        kind: 'agent',
        depth: p.depth + 0.3,
        sx: p.sx,
        sy: p.sy,
        scale: p.scale,
        a,
        ax,
        ay,
      });
    }

    // Painter's algorithm sort (back-to-front)
    drawables.sort((u, v) => u.depth - v.depth);

    const lightMult = lens === 'normal' ? 0.62 + sunElev * 0.42 : 0.88;
    for (let i = 0; i < drawables.length; i++) {
      const d = drawables[i];
      if (d.kind === 'tree') {
        this._drawTree(ctx, d, winterAmt, autumnAmt, lightMult, timeSec, lens);
      } else if (d.kind === 'building') {
        this._drawBuilding(ctx, d, world, cam, selectedDynastyId, lightMult, isNight, lens);
      } else if (d.kind === 'grave') {
        this._drawGrave(ctx, d, world, selectedDynastyId);
      } else if (d.kind === 'agent') {
        this._drawAgent(ctx, d, world, selectedDynastyId);
      }
    }

    // 5. Highlighted Dynasty Ancestral Pins & Lineage Arcs (Overlay on top so always legible!)
    if (selectedDynastyId !== null) {
      this._renderSelectedDynastyPins(ctx, world, cam, selectedDynastyId, timeSec);
    }

    // 6. Subtle Compass Rose & Scale Indicator in bottom-right
    this._renderCompass(ctx, cam, isNight);

    ctx.restore();
  }

  _renderTerrainMesh(ctx, world, cam, env) {
    const { terrain, roads } = world;
    const s = terrain.size;
    const step = 2; // 63x63 elevation quads
    const cosY = Math.cos(cam.yaw);
    const sinY = Math.sin(cam.yaw);

    // Determine back-to-front traversal order based on yaw quadrant
    const xStart = sinY >= 0 ? 0 : s - step - 1;
    const xEnd = sinY >= 0 ? s - step : -1;
    const xDir = sinY >= 0 ? step : -step;

    const yStart = cosY >= 0 ? 0 : s - step - 1;
    const yEnd = cosY >= 0 ? s - step : -1;
    const yDir = cosY >= 0 ? step : -step;

    const baseScale = Math.min(this.width, this.height) / 106;
    const scale = baseScale * cam.zoom;
    const elevScale = scale * 1.15 * Math.sqrt(Math.max(0.05, 1 - cam.pitch * cam.pitch));
    const halfW = this.width * 0.5;
    const halfH = this.height * 0.54;
    const camCx = cam.cx;
    const camCy = cam.cy;
    const pitch = cam.pitch;

    const elevArr = terrain.elevation;
    const wdArr = terrain.waterDepth;
    const fertArr = terrain.fertility;
    const forestArr = terrain.forest;
    const stoneArr = terrain.stone;
    const mudArr = terrain.mud;
    const riskArr = terrain.floodRisk;
    const seaLvl = terrain.effectiveSeaLevel;
    const wearArr = roads.wear;
    const tierArr = roads.roadTier;
    const lvArr = world.landValue;

    const { lens, winterAmt, autumnAmt, sunElev, duskGlow, timeSec } = env;
    const wave = Math.sin(timeSec * 2.1) * 0.08;

    // Precompute dynasty territory grid only if dynasty lens is active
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
        const wd = wdArr[i00];
        const isWater = wd > 0.06;

        const z00 = isWater ? Math.max(e00, seaLvl) + wave : e00;
        const z10 = wdArr[i10] > 0.06 ? Math.max(e10, seaLvl) + wave : e10;
        const z01 = wdArr[i01] > 0.06 ? Math.max(e01, seaLvl) + wave : e01;
        const z11 = wdArr[i11] > 0.06 ? Math.max(e11, seaLvl) + wave : e11;

        const sx00 = projX(x, y);
        const sy00 = projY(x, y, z00);
        // Quick viewport cull
        if (sx00 < -35 || sx00 > this.width + 35 || sy00 < -35 || sy00 > this.height + 35) continue;

        const sx10 = projX(x + step, y);
        const sy10 = projY(x + step, y, z10);
        const sx11 = projX(x + step, y + step);
        const sy11 = projY(x + step, y + step, z11);
        const sx01 = projX(x, y + step);
        const sy01 = projY(x, y + step, z01);

        // Directional hillshade from NW sun
        const gx = (e10 - e00 + e11 - e01) * 0.25;
        const gy = (e01 - e00 + e11 - e10) * 0.25;
        const shade = Math.max(0.58, Math.min(1.24, 0.96 - gx * 0.14 - gy * 0.11));

        let r, g, b;

        if (isWater) {
          const depthFactor = Math.min(1, wd / 3.8);
          const shimmer = Math.sin(x * 0.45 + y * 0.32 + timeSec * 2.6) * 7;
          r = 32 + (1 - depthFactor) * 34 + shimmer * 0.3;
          g = 78 + (1 - depthFactor) * 48 + shimmer * 0.5;
          b = 104 + (1 - depthFactor) * 42 + shimmer;
          if (lens === 'flood') {
            r = 28;
            g = 115 + (1 - depthFactor) * 45;
            b = 175;
          }
        } else {
          // Base biome color: fertile alluvial green -> meadow -> rocky highland -> snowcap
          const avgE = (e00 + e10 + e01 + e11) * 0.25;
          const fert = fertArr[i00];
          const forest = forestArr[i00];
          const stone = stoneArr[i00];
          const mud = mudArr[i00];

          // Spring/summer meadow to warm highland stone
          r = 96 + (1 - fert) * 42 + stone * 34 - forest * 28;
          g = 126 + fert * 26 - stone * 12 - forest * 14;
          b = 76 + (1 - fert) * 18 + stone * 26 - forest * 20;

          // Coastal sandy/muddy bank tint
          if (avgE < seaLvl + 1.35) {
            r = r * 0.65 + 158 * 0.35 - mud * 18;
            g = g * 0.65 + 144 * 0.35 - mud * 16;
            b = b * 0.65 + 112 * 0.35 - mud * 14;
          }

          // Autumn & Winter seasonal transformation
          if (autumnAmt > 0.1 && forest > 0.15) {
            r += autumnAmt * forest * 46;
            g += autumnAmt * forest * 14;
            b -= autumnAmt * forest * 12;
          }
          if (winterAmt > 0.15 && avgE > 7.5 - winterAmt * 5.0) {
            const snow = Math.min(0.82, winterAmt * ((avgE - (5.5 - winterAmt * 4.5)) / 10));
            if (snow > 0) {
              r = r * (1 - snow) + 225 * snow;
              g = g * (1 - snow) + 232 * snow;
              b = b * (1 - snow) + 238 * snow;
            }
          }

          // Desire-path road surface blending (organic curved trails & paved avenues!)
          const tier = tierArr[i00];
          const wear = wearArr[i00];
          if (tier >= 1 || wear > 1.8) {
            if (tier >= 5) {
              // Grand Paved Avenue (warm limestone flagstone)
              r = 202; g = 191; b = 171;
            } else if (tier === 4) {
              // Cobblestone Street
              r = 166; g = 158; b = 146;
            } else if (tier === 3) {
              // Gravel Lane
              r = 156; g = 142; b = 122;
            } else if (tier === 2) {
              // Dirt Path
              r = 146; g = 121; b = 92;
            } else {
              // Trampled Grass
              const f = Math.min(0.6, wear / 6);
              r = r * (1 - f) + 142 * f;
              g = g * (1 - f) + 128 * f;
              b = b * (1 - f) + 88 * f;
            }
          }

          // Diagnostic X-Ray Lens Overrides
          if (lens === 'desire') {
            const heat = Math.min(1, Math.log1p(wear) / 4.4);
            r = 28 + heat * 225;
            g = 34 + Math.pow(heat, 1.4) * 165;
            b = 42 + (1 - heat) * 20;
          } else if (lens === 'landvalue') {
            const lv = Math.min(1, lvArr[i00] * 1.4);
            r = 26 + lv * 215;
            g = 46 + lv * 145;
            b = 54 + (1 - lv) * 42;
          } else if (lens === 'flood') {
            const rk = riskArr[i00];
            if (rk > 0.05) {
              r = 45 + rk * 200;
              g = 85 * (1 - rk * 0.65);
              b = 90 * (1 - rk * 0.7);
            } else {
              r = 38 + avgE * 2.2;
              g = 52 + avgE * 2.4;
              b = 54 + avgE * 1.8;
            }
          } else if (lens === 'dynasty') {
            const dCol = dynGrid ? dynGrid[i00] : null;
            if (dCol) {
              r = dCol[0];
              g = dCol[1];
              b = dCol[2];
            } else {
              r = r * 0.35 + 24;
              g = g * 0.35 + 28;
              b = b * 0.35 + 32;
            }
          } else if (lens === 'supply') {
            r = r * 0.42 + 18;
            g = g * 0.42 + 24;
            b = b * 0.42 + 30;
          }

          // Apply hillshade & time-of-day warmth
          const lit = lens === 'normal' ? shade * (0.58 + sunElev * 0.46) : shade * 0.96;
          r = r * lit + (lens === 'normal' ? duskGlow * 22 : 0);
          g = g * lit + (lens === 'normal' ? duskGlow * 8 : 0);
          b = b * lit;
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
        ctx.lineWidth = 0.75;
        ctx.stroke();

        // Crisp subtle contour lines on Land Value / Flood lenses
        if (!isWater && (lens === 'flood' || lens === 'landvalue') && Math.floor(e00 / 3) !== Math.floor(e10 / 3)) {
          ctx.strokeStyle = 'rgba(240, 232, 214, 0.22)';
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
      }
    }
  }

  _buildDynastyColorGrid(world) {
    const s = world.terrain.size;
    const grid = new Array(s * s);
    // Parse crest hex colors once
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
    ctx.lineWidth = 1.4;
    const dashOff = -(timeSec * 24) % 16;
    ctx.setLineDash([5, 5]);
    ctx.lineDashOffset = dashOff;

    const vocColors = {
      farmer: 'rgba(218, 186, 84, 0.72)',
      fisher: 'rgba(84, 188, 218, 0.75)',
      woodcutter: 'rgba(114, 192, 108, 0.72)',
      mason: 'rgba(196, 184, 168, 0.75)',
      smith: 'rgba(228, 118, 72, 0.78)',
      merchant: 'rgba(242, 198, 92, 0.85)',
      miller: 'rgba(232, 214, 142, 0.72)',
      landowner: 'rgba(214, 116, 116, 0.7)',
    };

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.alive || a.waypoints.length === 0) continue;
      const e0 = Math.max(t.effectiveSeaLevel, t.sample(t.elevation, a.x, a.y));
      const p0 = this.project(a.x, a.y, e0 + 0.3, cam);
      const lastWp = a.waypoints[a.waypoints.length - 1];
      const e1 = Math.max(t.effectiveSeaLevel, t.sample(t.elevation, lastWp[0], lastWp[1]));
      const p1 = this.project(lastWp[0], lastWp[1], e1 + 0.3, cam);

      ctx.strokeStyle = vocColors[a.vocation] || 'rgba(240, 220, 170, 0.6)';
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
    const lit = 0.65 + sunElev * 0.35;

    // Bridges
    for (let i = 0; i < bridges.length; i++) {
      const b = bridges[i];
      const e0 = Math.max(t.effectiveSeaLevel + 0.3, t.sample(t.elevation, b.x0, b.y0));
      const e1 = Math.max(t.effectiveSeaLevel + 0.3, t.sample(t.elevation, b.x1, b.y1));
      const p0 = this.project(b.x0, b.y0, e0 + 0.35, cam);
      const p1 = this.project(b.x1, b.y1, e1 + 0.35, cam);
      const midZ = Math.max(e0, e1) + (b.tier === 2 ? 1.0 : 0.6);
      const pm = this.project(b.cx, b.cy, midZ, cam);

      ctx.save();
      if (b.collapsed) {
        ctx.strokeStyle = 'rgba(110, 96, 82, 0.55)';
        ctx.setLineDash([3, 4]);
        ctx.lineWidth = Math.max(2, p0.scale * 0.65);
      } else if (b.tier === 2) {
        // Stone Arch Bridge
        ctx.strokeStyle = `rgb(${(206 * lit) | 0}, ${(197 * lit) | 0}, ${(182 * lit) | 0})`;
        ctx.lineWidth = Math.max(3.2, p0.scale * 1.15);
      } else {
        // Wooden Footbridge
        ctx.strokeStyle = `rgb(${(156 * lit) | 0}, ${(114 * lit) | 0}, ${(74 * lit) | 0})`;
        ctx.lineWidth = Math.max(2.4, p0.scale * 0.85);
      }
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.quadraticCurveTo(pm.sx, pm.sy, p1.sx, p1.sy);
      ctx.stroke();
      ctx.restore();
    }

    // Harbor Piers
    for (let i = 0; i < piers.length; i++) {
      const pr = piers[i];
      const e0 = Math.max(t.effectiveSeaLevel + 0.25, t.sample(t.elevation, pr.x, pr.y));
      const p0 = this.project(pr.x, pr.y, e0 + 0.2, cam);
      const p1 = this.project(pr.waterX, pr.waterY, t.effectiveSeaLevel + 0.25, cam);

      ctx.save();
      ctx.strokeStyle = pr.submerged
        ? 'rgba(92, 118, 128, 0.5)'
        : `rgb(${(142 * lit) | 0}, ${(106 * lit) | 0}, ${(72 * lit) | 0})`;
      ctx.lineWidth = Math.max(2.6, p0.scale * 0.95);
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawTree(ctx, d, winterAmt, autumnAmt, lightMult, timeSec, lens) {
    const r = Math.max(1.8, d.scale * 0.88);
    const sway = Math.sin(timeSec * 1.6 + d.x * 0.7) * r * 0.14;
    const x = d.sx;
    const y = d.sy;

    if (lens !== 'normal') {
      ctx.fillStyle = 'rgba(72, 115, 82, 0.28)';
      ctx.beginPath();
      ctx.arc(x, y - r * 0.6, r * 0.7, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Subtle ground shadow
    ctx.fillStyle = 'rgba(12, 18, 14, 0.26)';
    ctx.beginPath();
    ctx.ellipse(x + r * 0.25, y, r * 0.85, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Canopy color
    let cr = d.treeKind === 'pine' ? 46 : 68;
    let cg = d.treeKind === 'pine' ? 92 : 114;
    let cb = d.treeKind === 'pine' ? 56 : 54;
    if (d.treeKind === 'oak' && autumnAmt > 0.15) {
      cr += autumnAmt * 115;
      cg += autumnAmt * 22;
      cb -= autumnAmt * 18;
    }
    if (winterAmt > 0.25 && d.elev > 8 - winterAmt * 4) {
      const sn = Math.min(0.75, winterAmt * 0.7);
      cr = cr * (1 - sn) + 225 * sn;
      cg = cg * (1 - sn) + 232 * sn;
      cb = cb * (1 - sn) + 238 * sn;
    }
    ctx.fillStyle = `rgb(${(cr * lightMult) | 0},${(cg * lightMult) | 0},${(cb * lightMult) | 0})`;

    if (d.treeKind === 'pine') {
      ctx.beginPath();
      ctx.moveTo(x + sway, y - r * 2.15);
      ctx.lineTo(x - r * 0.78, y - r * 0.2);
      ctx.lineTo(x + r * 0.78, y - r * 0.2);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x + sway, y - r * 1.05, r * 0.88, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawBuilding(ctx, d, world, cam, selectedDynastyId, lightMult, isNight, lens) {
    const { b, sx, sy, scale, elevScale } = d;
    const dyn = b.dynastyId ? world.dynasties.dynasties.get(b.dynastyId) : null;
    const crest = dyn ? dyn.crestColor : '#a69882';
    const isSel = selectedDynastyId !== null && b.dynastyId === selectedDynastyId;

    // Register clickable target for Dynasty Inspector
    const hitR = Math.max(7, b.radius * scale * 0.9);
    this.hitTargets.push({ kind: 'building', entity: b, sx, sy: sy - scale * 0.5, r: hitR });

    const w = Math.max(3.2, b.radius * scale * 1.05);
    const hFoot = w * cam.pitch * 0.72;
    const rot = b.angle + cam.yaw; // True continuous orientation aligned to curved road or contour!

    ctx.save();
    ctx.translate(sx, sy);

    // Sunken or Overgrown Ruin rendering
    if (b.state !== 'active') {
      const isSunken = b.state === 'sunken';
      ctx.rotate(Math.sin(rot) * 0.35);
      ctx.fillStyle = isSunken ? 'rgba(64, 98, 114, 0.72)' : `rgba(116, 112, 102, ${0.55 + b.ruinIntegrity * 0.4})`;
      // Crumbled partial walls
      ctx.fillRect(-w * 0.55, -hFoot * 0.4, w * 1.1, hFoot * 0.35);
      ctx.fillRect(-w * 0.55, -hFoot * 0.4, w * 0.3, hFoot * 0.8);
      // Moss / ivy overgrowth
      if (!isSunken && b.overgrowth > 0.15) {
        ctx.fillStyle = `rgba(68, 108, 62, ${b.overgrowth * 0.85})`;
        ctx.beginPath();
        ctx.arc(w * 0.2, -hFoot * 0.2, w * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
      if (isSel) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(-w * 0.75, -hFoot * 0.75, w * 1.5, hFoot * 1.5);
      }
      ctx.restore();
      return;
    }

    // Active 3D-extruded architecture
    const storyH =
      b.type === 'citadel' ? elevScale * 2.5
      : b.type === 'manor' ? elevScale * 1.45
      : b.type === 'townhouse' ? elevScale * (0.78 * b.stories)
      : b.type === 'warehouse' ? elevScale * 1.15
      : b.type === 'seawall' ? elevScale * 0.72
      : b.type === 'aqueduct' ? elevScale * 0.95
      : elevScale * (0.68 + (b.stories - 1) * 0.45);

    const wallH = Math.max(2.5, storyH);

    // Shadow
    ctx.fillStyle = 'rgba(10, 14, 18, 0.34)';
    ctx.beginPath();
    ctx.ellipse(w * 0.22, hFoot * 0.12, w * 0.72, hFoot * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    // Special silhouettes: Seawall Dike & Civic Aqueduct
    if (b.type === 'seawall') {
      ctx.rotate(Math.sin(rot) * 0.45);
      ctx.fillStyle = `rgb(${(152 * lightMult) | 0},${(150 * lightMult) | 0},${(144 * lightMult) | 0})`;
      ctx.fillRect(-w * 0.85, -wallH, w * 1.7, wallH + 1.5);
      ctx.fillStyle = `rgb(${(188 * lightMult) | 0},${(184 * lightMult) | 0},${(176 * lightMult) | 0})`;
      ctx.fillRect(-w * 0.85, -wallH - 1.5, w * 1.7, 2.2);
      ctx.restore();
      return;
    }

    if (b.type === 'aqueduct') {
      // Stone well plaza & turquoise water basin
      ctx.fillStyle = `rgb(${(184 * lightMult) | 0},${(178 * lightMult) | 0},${(166 * lightMult) | 0})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.72, hFoot * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#48b8c4';
      ctx.beginPath();
      ctx.ellipse(0, -1, w * 0.42, hFoot * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Oriented rectangular base rotated by subtle screen-projected angle
    const skew = Math.sin(rot) * 0.22;
    const bw = w * (b.type === 'warehouse' ? 1.25 : b.type === 'manor' ? 1.35 : 0.95);
    const bh = hFoot * 0.92;

    // Wall color by architectural class
    let wallCol = '#d8ccb4';
    let roofCol = '#a6573b';
    if (b.type === 'hut') {
      wallCol = '#c4b192';
      roofCol = '#a88c56'; // Thatch
    } else if (b.type === 'farm') {
      wallCol = '#c9b998';
      roofCol = '#9b7b44';
    } else if (b.type === 'lodge') {
      wallCol = '#9c7852';
      roofCol = '#6c5238';
    } else if (b.type === 'watermill') {
      wallCol = '#cfc6b6';
      roofCol = '#5c7285';
    } else if (b.type === 'workshop') {
      wallCol = '#b8afa2';
      roofCol = '#7c5042';
    } else if (b.type === 'townhouse') {
      wallCol = '#e0d6c2';
      roofCol = '#b6543c'; // Terracotta guild tiles
    } else if (b.type === 'warehouse') {
      wallCol = '#c5b8a4';
      roofCol = '#4f6d7a'; // Maritime slate
    } else if (b.type === 'manor') {
      wallCol = '#e6decb';
      roofCol = '#7f3e3b'; // Crimson estate tile
    } else if (b.type === 'citadel') {
      wallCol = '#d4d0c5';
      roofCol = '#4d5d6b'; // Fortress slate
    }

    // In Dynasty lens, tint roof by Dynasty Crest Color!
    if (lens === 'dynasty' || isSel) {
      roofCol = crest;
    }

    // Extruded walls (front-left shaded, front-right sunlit)
    ctx.fillStyle = wallCol;
    ctx.beginPath();
    ctx.moveTo(-bw * 0.55, 0);
    ctx.lineTo(bw * 0.55, skew * bw);
    ctx.lineTo(bw * 0.55, skew * bw - wallH);
    ctx.lineTo(-bw * 0.55, -wallH);
    ctx.closePath();
    ctx.fill();

    // Subtle shadowed wall side
    ctx.fillStyle = 'rgba(20, 24, 30, 0.24)';
    ctx.beginPath();
    ctx.moveTo(0, skew * bw * 0.5);
    ctx.lineTo(bw * 0.55, skew * bw);
    ctx.lineTo(bw * 0.55, skew * bw - wallH);
    ctx.lineTo(0, skew * bw * 0.5 - wallH);
    ctx.closePath();
    ctx.fill();

    // Warm lantern windows at dusk/night!
    if (isNight && lens === 'normal' && scale > 4.2) {
      ctx.fillStyle = 'rgba(255, 206, 114, 0.85)';
      const winCount = Math.min(3, b.stories);
      for (let st = 0; st < winCount; st++) {
        ctx.fillRect(-bw * 0.28, -wallH * (0.28 + st * 0.28), Math.max(1.4, bw * 0.14), Math.max(1.4, wallH * 0.16));
      }
    }

    // Pitched Roof
    ctx.fillStyle = roofCol;
    const peak = Math.max(2.2, bh * 0.85);
    ctx.beginPath();
    ctx.moveTo(-bw * 0.62, -wallH + 0.5);
    ctx.lineTo(0, -wallH - peak);
    ctx.lineTo(bw * 0.62, skew * bw - wallH + 0.5);
    ctx.closePath();
    ctx.fill();

    // Dynasty crest pennant / ridge dot on roof
    if (scale > 4.8 || isSel) {
      ctx.fillStyle = crest;
      ctx.beginPath();
      ctx.arc(0, -wallH - peak * 0.55, Math.max(1.6, scale * 0.24), 0, Math.PI * 2);
      ctx.fill();
    }

    // Selection ring for highlighted bloodline
    if (isSel) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, bw * 0.85, bh * 0.85, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawGrave(ctx, d, world, selectedDynastyId) {
    const { g, sx, sy, scale, isSelectedDyn } = d;
    const dyn = world.dynasties.dynasties.get(g.dynastyId);
    const r = Math.max(1.6, scale * 0.28);

    this.hitTargets.push({ kind: 'grave', entity: g, sx, sy, r: Math.max(6, r * 2.5) });

    ctx.save();
    ctx.fillStyle = isSelectedDyn ? (dyn ? dyn.crestColor : '#ffd166') : 'rgba(202, 198, 188, 0.78)';
    ctx.fillRect(sx - r * 0.55, sy - r * 1.9, r * 1.1, r * 1.9);
    ctx.beginPath();
    ctx.arc(sx, sy - r * 1.9, r * 0.55, Math.PI, 0);
    ctx.fill();
    ctx.restore();
  }

  _drawAgent(ctx, d, world, selectedDynastyId) {
    const { a, sx, sy, scale } = d;
    const dyn = world.dynasties.dynasties.get(a.dynastyId);
    const crest = dyn ? dyn.crestColor : '#e8dfc8';
    const isSel = selectedDynastyId !== null && a.dynastyId === selectedDynastyId;

    const r = Math.max(1.9, Math.min(5.2, scale * 0.34));
    this.hitTargets.push({ kind: 'agent', entity: a, sx, sy: sy - r, r: Math.max(7, r * 2.4) });

    ctx.save();
    if (a.mode === 'boat') {
      // Sailing skiff on river/estuary
      ctx.fillStyle = '#8b5e3c';
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 1.9, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4efe2';
      ctx.beginPath();
      ctx.moveTo(sx, sy - r * 0.4);
      ctx.lineTo(sx, sy - r * 2.6);
      ctx.lineTo(sx + r * 1.4, sy - r * 0.7);
      ctx.closePath();
      ctx.fill();
    } else if (a.mode === 'cart') {
      // Merchant ox cart
      ctx.fillStyle = '#8a623e';
      ctx.fillRect(sx - r * 1.3, sy - r * 1.4, r * 2.6, r * 1.3);
      ctx.fillStyle = crest;
      ctx.fillRect(sx - r * 1.0, sy - r * 1.9, r * 2.0, r * 0.75);
    } else {
      // Walking citizen wearing dynasty crest cloak
      ctx.fillStyle = 'rgba(10, 14, 18, 0.38)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 0.5, r * 0.85, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = crest;
      ctx.beginPath();
      ctx.arc(sx, sy - r * 0.9, r * 0.88, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f2e6d0';
      ctx.beginPath();
      ctx.arc(sx, sy - r * 2.0, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isSel) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy - r, r * 2.1, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderSelectedDynastyPins(ctx, world, cam, dynastyId, timeSec) {
    const dyn = world.dynasties.dynasties.get(dynastyId);
    if (!dyn) return;
    const t = world.terrain;
    const pulse = 0.7 + 0.3 * Math.sin(timeSec * 4.2);

    ctx.save();
    // Collect ancestral homesteads, ruins, and gravestones of this bloodline
    const pins = [];
    for (let i = 0; i < world.buildings.list.length; i++) {
      const b = world.buildings.list[i];
      if (b.dynastyId === dynastyId) {
        pins.push({ x: b.x, y: b.y, kind: b.state === 'active' ? 'home' : 'ruin' });
      }
    }
    const dynGraves = world.dynasties.gravestones.filter((g) => g.dynastyId === dynastyId);
    // Show up to 14 notable gravestones so pins remain crisp
    const stepG = Math.max(1, Math.floor(dynGraves.length / 14));
    for (let i = 0; i < dynGraves.length; i += stepG) {
      pins.push({ x: dynGraves[i].x, y: dynGraves[i].y, kind: 'grave' });
    }

    // Draw delicate connecting lineage threads between ancestral sites
    if (pins.length > 1) {
      ctx.strokeStyle = dyn.crestColor;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 4]);
      const pFirst = this.project(pins[0].x, pins[0].y, Math.max(t.effectiveSeaLevel, t.sample(t.elevation, pins[0].x, pins[0].y)) + 1.5, cam);
      for (let i = 1; i < Math.min(pins.length, 16); i++) {
        const pi = this.project(pins[i].x, pins[i].y, Math.max(t.effectiveSeaLevel, t.sample(t.elevation, pins[i].x, pins[i].y)) + 1.5, cam);
        ctx.beginPath();
        ctx.moveTo(pFirst.sx, pFirst.sy);
        ctx.lineTo(pi.sx, pi.sy);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1.0;
    }

    // Draw crisp heraldic pins
    for (let i = 0; i < Math.min(pins.length, 28); i++) {
      const pn = pins[i];
      const elev = Math.max(t.effectiveSeaLevel, t.sample(t.elevation, pn.x, pn.y));
      const base = this.project(pn.x, pn.y, elev, cam);
      if (base.sx < -20 || base.sx > this.width + 20 || base.sy < -20 || base.sy > this.height + 20) continue;
      const pinH = pn.kind === 'home' ? 18 : 13;

      ctx.strokeStyle = '#f5ecd9';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(base.sx, base.sy);
      ctx.lineTo(base.sx, base.sy - pinH);
      ctx.stroke();

      ctx.fillStyle = pn.kind === 'ruin' ? '#9e978a' : pn.kind === 'grave' ? '#e0dacd' : dyn.crestColor;
      ctx.beginPath();
      ctx.arc(base.sx, base.sy - pinH, pn.kind === 'home' ? 4.8 * pulse : 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#151a20';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderCompass(ctx, cam, isNight) {
    const cx = this.width - 34;
    const cy = this.height - 34;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(18, 24, 30, 0.72)';
    ctx.strokeStyle = 'rgba(232, 221, 200, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.rotate(cam.yaw);
    // North pointer
    ctx.fillStyle = '#d6a249';
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(-3.5, 0);
    ctx.lineTo(3.5, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = isNight ? '#5c6b7a' : '#8e887a';
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(-3.5, 0);
    ctx.lineTo(3.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /**
   * Returns closest interactive entity (agent, building/ruin, or gravestone) near screen (mx, my).
   */
  hitTest(mx, my) {
    let best = null;
    let bestD = 20;
    // Prefer living citizens, then buildings/ruins, then gravestones
    const priority = { agent: 0, building: 1, grave: 2 };
    for (let i = this.hitTargets.length - 1; i >= 0; i--) {
      const t = this.hitTargets[i];
      const d = Math.hypot(t.sx - mx, t.sy - my);
      if (d <= t.r + 4) {
        const eff = d + priority[t.kind] * 1.5;
        if (eff < bestD) {
          bestD = eff;
          best = t;
        }
      }
    }
    return best;
  }
}

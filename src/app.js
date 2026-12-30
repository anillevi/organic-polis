/**
 * Organic Polis — Application Bootstrap & 60fps Single / Split-Screen Loop
 */

import { World, AB_EXPERIMENTS, TICKS_PER_YEAR, BUILDING_SPECS, VOCATION_LABELS } from '../sim/index.js';
import { TerrariumRenderer, createCamera } from './renderer.js';
import { buildAppShell, renderSidePanel, renderDynastyDossier, updateLiveHUD } from './ui.js';

export class OrganicPolisApp {
  constructor(rootEl) {
    this.rootEl = rootEl;
    this.seed = 1337;
    this.worldA = new World(this.seed).init();
    // Pre-warm 8 years so the terrarium opens with visible desire paths, pioneer cottages, and living lineages!
    this.worldA.step(TICKS_PER_YEAR * 8);
    this.worldB = null;

    this.splitMode = false;
    this.cameraLock = true;
    this.activeDeckTarget = 'B';
    this.activeTab = 'controls';
    this.lens = 'normal';
    this.dayNight = true;
    this.selectedDynastyId = null;

    this.paused = false;
    this.speed = 1; // 1x, 5x, 15x, 50x
    this.tickAccum = 0;

    this.camA = createCamera();
    this.camB = createCamera();

    buildAppShell(rootEl);

    this.canvasA = document.getElementById('canvas-a');
    this.canvasB = document.getElementById('canvas-b');
    this.rendererA = new TerrariumRenderer(this.canvasA);
    this.rendererB = new TerrariumRenderer(this.canvasB);

    this._centerCameraOnValley(this.camA, this.worldA);
    this._syncCam(this.camA, this.camB);

    this._bindGlobalControls();
    this._bindCanvasInteraction(this.canvasA, 'A');
    this._bindCanvasInteraction(this.canvasB, 'B');

    renderSidePanel(this);
    updateLiveHUD(this);

    // Expose cleanly for automated verification / debugging
    window.__ORGANIC_POLIS__ = this;

    this._lastFrameMs = performance.now();
    this._uiRefreshMs = 0;
    requestAnimationFrame((t) => this._loop(t));
  }

  _centerCameraOnValley(cam, world) {
    cam.cx = world.terrain.valleyCenter.x;
    cam.cy = world.terrain.valleyCenter.y + 4;
    cam.zoom = 1.25;
  }

  _syncCam(src, dst) {
    dst.cx = src.cx;
    dst.cy = src.cy;
    dst.zoom = src.zoom;
    dst.yaw = src.yaw;
    dst.pitch = src.pitch;
  }

  focusCameraOn(wx, wy) {
    this.camA.cx = wx;
    this.camA.cy = wy;
    this.camA.zoom = Math.max(this.camA.zoom, 1.8);
    if (this.cameraLock) this._syncCam(this.camA, this.camB);
  }

  selectDynasty(dynastyId) {
    this.selectedDynastyId = dynastyId;
    renderDynastyDossier(this);
    if (this.activeTab === 'dynasties') {
      renderSidePanel(this);
    }
  }

  forkParallelTimeline(customLabelB = 'Universe B (Counterfactual)') {
    if (!this.splitMode) {
      this.worldB = this.worldA.clone(customLabelB);
      this.splitMode = true;
      this.activeDeckTarget = 'B';
      this._syncCam(this.camA, this.camB);
      this._updateSplitLayoutUI();
      renderSidePanel(this);
      renderDynastyDossier(this);
      updateLiveHUD(this);
    } else {
      // Collapse back to Universe A
      this.promoteUniverse('A');
    }
  }

  promoteUniverse(which) {
    if (which === 'B' && this.worldB) {
      this.worldA = this.worldB;
      this.worldA.label = 'Universe A';
      this._syncCam(this.camB, this.camA);
    }
    this.worldB = null;
    this.splitMode = false;
    this.activeDeckTarget = 'A';
    this._updateSplitLayoutUI();
    renderSidePanel(this);
    renderDynastyDossier(this);
    updateLiveHUD(this);
  }

  launchExperiment(expId) {
    const exp = AB_EXPERIMENTS.find((e) => e.id === expId);
    if (!exp) return;

    // Fresh instant fork from current worldA!
    this.worldB = this.worldA.clone(`Universe B · ${exp.shortName}`);
    Object.assign(this.worldA.params, exp.paramsA);
    Object.assign(this.worldB.params, exp.paramsB);
    this.worldA.terrain.updateWaterAndClimate(this.worldA.params, this.worldA.tick);
    this.worldB.terrain.updateWaterAndClimate(this.worldB.params, this.worldB.tick);

    this.splitMode = true;
    this.activeDeckTarget = 'B';
    this._syncCam(this.camA, this.camB);
    this._updateSplitLayoutUI();

    const titleA = document.getElementById('title-a');
    const titleB = document.getElementById('title-b');
    if (titleA) titleA.textContent = 'Universe A (Baseline)';
    if (titleB) titleB.textContent = `Universe B (${exp.shortName})`;

    renderSidePanel(this);
    renderDynastyDossier(this);
    updateLiveHUD(this);
  }

  _updateSplitLayoutUI() {
    const viewports = document.getElementById('viewports');
    const paneB = document.getElementById('pane-b');
    const divHud = document.getElementById('divergence-hud');
    const btnFork = document.getElementById('btn-fork');
    const btnLock = document.getElementById('btn-cam-lock');

    if (this.splitMode) {
      viewports.classList.add('split-mode');
      paneB.style.display = 'block';
      divHud.classList.add('visible');
      btnFork.classList.add('is-split');
      btnFork.textContent = 'Exit Split-Screen';
      btnLock.style.display = 'inline-flex';
    } else {
      viewports.classList.remove('split-mode');
      paneB.style.display = 'none';
      divHud.classList.remove('visible');
      btnFork.classList.remove('is-split');
      btnFork.textContent = 'Fork Parallel Timeline (Split-Screen)';
      btnLock.style.display = 'none';
    }
  }

  _bindGlobalControls() {
    const btnPlay = document.getElementById('btn-play');
    btnPlay.addEventListener('click', () => {
      this.paused = !this.paused;
      btnPlay.textContent = this.paused ? 'Play' : 'Pause';
      btnPlay.classList.toggle('active', this.paused);
    });

    document.querySelectorAll('#speed-group button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.speed = parseInt(btn.dataset.speed, 10);
        document.querySelectorAll('#speed-group button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.getElementById('btn-fork').addEventListener('click', () => this.forkParallelTimeline());

    const btnLock = document.getElementById('btn-cam-lock');
    btnLock.addEventListener('click', () => {
      this.cameraLock = !this.cameraLock;
      btnLock.textContent = `Camera Lock: ${this.cameraLock ? 'ON' : 'OFF'}`;
      btnLock.classList.toggle('active', this.cameraLock);
      if (this.cameraLock) this._syncCam(this.camA, this.camB);
    });
    btnLock.classList.add('active');

    document.getElementById('btn-promote-a').addEventListener('click', () => this.promoteUniverse('A'));
    document.getElementById('btn-promote-b').addEventListener('click', () => this.promoteUniverse('B'));

    document.getElementById('btn-new-seed').addEventListener('click', () => {
      this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
      this.worldA = new World(this.seed).init();
      this.worldA.step(TICKS_PER_YEAR * 8);
      if (this.splitMode) {
        this.worldB = null;
        this.splitMode = false;
        this._updateSplitLayoutUI();
      }
      this.selectedDynastyId = null;
      this._centerCameraOnValley(this.camA, this.worldA);
      this._syncCam(this.camA, this.camB);
      renderSidePanel(this);
      renderDynastyDossier(this);
      updateLiveHUD(this);
    });

    document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
      document.getElementById('side-panel').classList.toggle('collapsed');
    });

    // Sidebar tabs
    document.querySelectorAll('.panel-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.activeTab = tab.dataset.tab;
        document.querySelectorAll('.panel-tab').forEach((t) => {
          const isAct = t.dataset.tab === this.activeTab;
          t.classList.toggle('active', isAct);
          t.setAttribute('aria-selected', String(isAct));
        });
        renderSidePanel(this);
      });
    });

    // X-Ray lenses
    document.querySelectorAll('#lens-bar button[data-lens]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.lens = btn.dataset.lens;
        document.querySelectorAll('#lens-bar button[data-lens]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    // Camera orbit & tilt buttons
    document.getElementById('btn-orbit-left').addEventListener('click', () => {
      this.camA.yaw -= 0.28;
      if (this.cameraLock) this._syncCam(this.camA, this.camB);
    });
    document.getElementById('btn-orbit-right').addEventListener('click', () => {
      this.camA.yaw += 0.28;
      if (this.cameraLock) this._syncCam(this.camA, this.camB);
    });
    const btnTilt = document.getElementById('btn-tilt');
    btnTilt.addEventListener('click', () => {
      const topDown = this.camA.pitch > 0.78;
      this.camA.pitch = topDown ? 0.56 : 0.94;
      btnTilt.textContent = topDown ? '2.5D' : 'Atlas';
      if (this.cameraLock) this._syncCam(this.camA, this.camB);
    });
    const btnDN = document.getElementById('btn-daynight');
    btnDN.addEventListener('click', () => {
      this.dayNight = !this.dayNight;
      btnDN.classList.toggle('active', !this.dayNight);
      btnDN.textContent = this.dayNight ? 'Sun' : 'Noon';
    });

    // Keyboard shortcuts (Space pause, Q/E orbit)
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        btnPlay.click();
      } else if (e.key === 'q' || e.key === 'Q') {
        this.camA.yaw -= 0.16;
        if (this.cameraLock) this._syncCam(this.camA, this.camB);
      } else if (e.key === 'e' || e.key === 'E') {
        this.camA.yaw += 0.16;
        if (this.cameraLock) this._syncCam(this.camA, this.camB);
      }
    });
  }

  _bindCanvasInteraction(canvas, paneKey) {
    let dragging = false;
    let dragMode = 'pan';
    let lastX = 0;
    let lastY = 0;
    let movedDist = 0;

    const getCam = () => (paneKey === 'B' ? this.camB : this.camA);
    const getOtherCam = () => (paneKey === 'B' ? this.camA : this.camB);
    const getRenderer = () => (paneKey === 'B' ? this.rendererB : this.rendererA);
    const getWorld = () => (paneKey === 'B' ? this.worldB : this.worldA);

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      dragMode = e.button === 2 || e.shiftKey ? 'orbit' : 'pan';
      lastX = e.clientX;
      lastY = e.clientY;
      movedDist = 0;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        movedDist += Math.hypot(dx, dy);
        lastX = e.clientX;
        lastY = e.clientY;

        const cam = getCam();
        if (dragMode === 'orbit') {
          cam.yaw += dx * 0.008;
          cam.pitch = Math.max(0.36, Math.min(0.96, cam.pitch + dy * 0.005));
        } else {
          const delta = getRenderer().screenDeltaToWorld(dx, dy, cam);
          cam.cx = Math.max(8, Math.min(120, cam.cx + delta.dx));
          cam.cy = Math.max(8, Math.min(120, cam.cy + delta.dy));
        }
        if (this.cameraLock && this.splitMode) {
          this._syncCam(cam, getOtherCam());
        }
      } else {
        this._updateHoverTooltip(getRenderer(), getWorld(), mx, my, e.clientX, e.clientY);
      }
    });

    canvas.addEventListener('pointerup', (e) => {
      if (dragging && movedDist < 6) {
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const hit = getRenderer().hitTest(mx, my);
        if (hit && hit.entity && hit.entity.dynastyId) {
          this.selectDynasty(hit.entity.dynastyId);
        }
      }
      dragging = false;
    });

    canvas.addEventListener('pointerleave', () => {
      const tt = document.getElementById('hover-tooltip');
      if (tt) tt.style.display = 'none';
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const cam = getCam();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        cam.zoom = Math.max(0.65, Math.min(4.2, cam.zoom * factor));
        if (this.cameraLock && this.splitMode) {
          this._syncCam(cam, getOtherCam());
        }
      },
      { passive: false }
    );
  }

  _updateHoverTooltip(renderer, world, mx, my, clientX, clientY) {
    const tt = document.getElementById('hover-tooltip');
    if (!tt || !world) return;
    const hit = renderer.hitTest(mx, my);
    if (!hit) {
      tt.style.display = 'none';
      return;
    }

    const dyn = hit.entity.dynastyId ? world.dynasties.dynasties.get(hit.entity.dynastyId) : null;
    let html = '';
    if (hit.kind === 'agent') {
      const a = hit.entity;
      html = `<strong>${a.name}</strong><br/>${VOCATION_LABELS[a.vocation] || a.vocation} · Age ${Math.floor(a.age)} · Wealth ${Math.round(a.wealth)}<br/><span style="color:var(--accent-gold);">Click to inspect House ${dyn ? dyn.surname : ''}</span>`;
    } else if (hit.kind === 'building') {
      const b = hit.entity;
      const st = b.state === 'active' ? `${b.stories} story` : b.state === 'sunken' ? 'Sunken Flood Ruin' : 'Overgrown Ruin';
      html = `<strong>${b.label}</strong><br/>${BUILDING_SPECS[b.type]?.name || b.type} (${st}) · Built Yr ${Math.floor(b.builtYear)}<br/><span style="color:var(--accent-gold);">Click to inspect Bloodline</span>`;
    } else if (hit.kind === 'grave') {
      const g = hit.entity;
      html = `<strong>✝ ${g.name}</strong><br/>${Math.floor(g.birthYear)}–${Math.floor(g.deathYear)} · ${VOCATION_LABELS[g.vocation] || g.vocation}<br/>Cause: ${g.causeOfDeath}`;
    }

    const vpRect = document.getElementById('viewports').getBoundingClientRect();
    tt.innerHTML = html;
    tt.style.display = 'block';
    tt.style.left = `${Math.min(vpRect.width - 230, Math.max(8, clientX - vpRect.left + 14))}px`;
    tt.style.top = `${Math.min(vpRect.height - 80, Math.max(8, clientY - vpRect.top + 14))}px`;
  }

  _loop(nowMs) {
    const dtSec = Math.min(0.05, (nowMs - this._lastFrameMs) / 1000);
    this._lastFrameMs = nowMs;

    if (!this.paused) {
      // 1x = ~3 ticks/sec (strolling pace), 5x = 15 ticks/sec, 15x = 45 ticks/sec, 50x = 140 ticks/sec
      const ticksPerSec = this.speed === 1 ? 3.2 : this.speed === 5 ? 16 : this.speed === 15 ? 48 : 135;
      this.tickAccum += dtSec * ticksPerSec;
      const maxStepsPerFrame = this.splitMode ? 3 : 5;
      let steps = Math.min(maxStepsPerFrame, Math.floor(this.tickAccum));
      if (steps > 0) {
        this.tickAccum -= steps;
        this.worldA.step(steps);
        if (this.splitMode && this.worldB) {
          this.worldB.step(steps);
        }
      }
      if (this.tickAccum > 4) this.tickAccum = 0;
    }

    const interp = Math.min(1, this.tickAccum);
    const timeSec = nowMs * 0.001;

    this.rendererA.render(this.worldA, this.camA, {
      lens: this.lens,
      selectedDynastyId: this.selectedDynastyId,
      interp,
      timeSec,
      dayNight: this.dayNight,
    });

    if (this.splitMode && this.worldB) {
      this.rendererB.render(this.worldB, this.camB, {
        lens: this.lens,
        selectedDynastyId: this.selectedDynastyId,
        interp,
        timeSec,
        dayNight: this.dayNight,
      });
    }

    // Throttle DOM HUD/Dossier updates to ~3Hz so canvas stays pinned at 60fps
    if (nowMs - this._uiRefreshMs > 340) {
      this._uiRefreshMs = nowMs;
      updateLiveHUD(this);
      if (this.selectedDynastyId) {
        renderDynastyDossier(this);
      }
      if (this.activeTab === 'dynasties' || this.activeTab === 'chronicle') {
        renderSidePanel(this);
      }
    }

    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('app');
  if (root) new OrganicPolisApp(root);
});

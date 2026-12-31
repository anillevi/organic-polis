/**
 * Organic Polis — Application Bootstrap, Smooth Camera Flight, Citizen Follow-Cam,
 * District Section Box-Zoom, and 60fps Single / Split-Screen Loop
 */

import { World, AB_EXPERIMENTS, TICKS_PER_YEAR, BUILDING_SPECS, VOCATION_LABELS } from '../sim/index.js';
import { TerrariumRenderer, createCamera } from './renderer.js';
import { buildAppShell, renderSidePanel, renderDossier, updateLiveHUD, describeErrand } from './ui.js';
import { loadGameAssets, SPRITE_URIS, PORTRAIT_URIS } from './assets.js';

export class OrganicPolisApp {
  constructor(rootEl) {
    this.rootEl = rootEl;
    this.seed = 1337;
    this.worldA = new World(this.seed).init();
    // Pre-warm 22 years so the village opens lush, lively, with cottages, townhouses, bridges & desire paths!
    this.worldA.step(TICKS_PER_YEAR * 22);
    this.worldB = null;

    this.splitMode = false;
    this.cameraLock = true;
    this.activeDeckTarget = 'B';
    this.activeTab = 'controls';
    this.lens = 'normal';
    this.dayNight = false; // Bright sunlit coastal daylight by default (toggleable!)

    // Selection & Inspector states
    this.dossierMode = null; // null | 'household' | 'citizen' | 'dynasty' | 'district'
    this.inspectPane = 'A';
    this.selectedDynastyId = null;
    this.selectedBuildingId = null;
    this.selectedAgentId = null;
    this.followAgentId = null;
    this.sectionZoomMode = false;
    this.districtBox = null;
    this.marqueeA = null;
    this.marqueeB = null;

    this.paused = false;
    this.speed = 1;
    this.tickAccum = 0;

    this.camA = createCamera();
    this.camB = createCamera();
    this.camTarget = null; // Smooth camera fly-to target { cx, cy, zoom }

    buildAppShell(rootEl);

    this.canvasA = document.getElementById('canvas-a');
    this.canvasB = document.getElementById('canvas-b');
    this.rendererA = new TerrariumRenderer(this.canvasA);
    this.rendererB = new TerrariumRenderer(this.canvasB);

    this.resetValleyCamera(true);

    // Load illustrated Nano Banana WebP sprites asynchronously (instant from inline data URIs)
    loadGameAssets(() => {});

    this._bindGlobalControls();
    this._bindCanvasInteraction(this.canvasA, 'A');
    this._bindCanvasInteraction(this.canvasB, 'B');

    renderSidePanel(this);
    updateLiveHUD(this);

    window.__ORGANIC_POLIS__ = this;

    this._lastFrameMs = performance.now();
    this._uiRefreshMs = 0;
    requestAnimationFrame((t) => this._loop(t));
  }

  resetValleyCamera(instant = false) {
    this.followAgentId = null;
    const mc = this.worldA.buildings.getMarketCenter();
    const target = { cx: mc.x, cy: mc.y + 2, zoom: 1.85 };
    if (instant) {
      this.camA.cx = target.cx;
      this.camA.cy = target.cy;
      this.camA.zoom = target.zoom;
      this._syncCam(this.camA, this.camB);
      this.camTarget = null;
    } else {
      this.camTarget = target;
    }
    this._updateCameraModeBanner();
  }

  _syncCam(src, dst) {
    dst.cx = src.cx;
    dst.cy = src.cy;
    dst.zoom = src.zoom;
    dst.yaw = src.yaw;
    dst.pitch = src.pitch;
  }

  focusCameraOn(wx, wy, targetZoom = 4.2) {
    this.followAgentId = null;
    this.camTarget = {
      cx: Math.max(6, Math.min(122, wx)),
      cy: Math.max(6, Math.min(122, wy)),
      zoom: Math.max(0.75, Math.min(9.5, targetZoom)),
    };
    this._updateCameraModeBanner();
  }

  selectBuilding(buildingId, paneKey = 'A', zoomIn = false) {
    const w = paneKey === 'B' && this.worldB ? this.worldB : this.worldA;
    const b = w.buildings.list.find((x) => x.id === buildingId);
    if (!b) return;
    this.inspectPane = paneKey;
    this.selectedBuildingId = b.id;
    this.selectedDynastyId = b.dynastyId || this.selectedDynastyId;
    this.dossierMode = 'household';
    if (zoomIn) {
      this.focusCameraOn(b.x, b.y, 6.2);
    }
    renderDossier(this);
  }

  selectCitizen(agentId, paneKey = 'A') {
    const w = paneKey === 'B' && this.worldB ? this.worldB : this.worldA;
    const a = w.agents.find((x) => x.id === agentId && x.alive);
    if (!a) return;
    this.inspectPane = paneKey;
    this.selectedAgentId = a.id;
    this.selectedDynastyId = a.dynastyId;
    this.dossierMode = 'citizen';
    renderDossier(this);
  }

  followCitizen(agentId) {
    const w = this.inspectPane === 'B' && this.worldB ? this.worldB : this.worldA;
    const a = w.agents.find((x) => x.id === agentId && x.alive);
    if (!a) return;
    this.followAgentId = a.id;
    this.selectedAgentId = a.id;
    this.selectedDynastyId = a.dynastyId;
    this.dossierMode = 'citizen';
    this.camTarget = { cx: a.x, cy: a.y, zoom: 6.2 };
    this._updateCameraModeBanner();
    renderDossier(this);
  }

  stopFollowing() {
    this.followAgentId = null;
    this._updateCameraModeBanner();
    renderDossier(this);
  }

  selectDynasty(dynastyId) {
    if (!dynastyId) {
      this.closeDossier();
      return;
    }
    this.selectedDynastyId = dynastyId;
    this.selectedBuildingId = null;
    this.dossierMode = 'dynasty';
    renderDossier(this);
    if (this.activeTab === 'dynasties') renderSidePanel(this);
  }

  closeDossier() {
    this.dossierMode = null;
    this.selectedDynastyId = null;
    this.selectedBuildingId = null;
    this.selectedAgentId = null;
    this.followAgentId = null;
    this.districtBox = null;
    this._updateCameraModeBanner();
    renderDossier(this);
    if (this.activeTab === 'dynasties') renderSidePanel(this);
  }

  toggleSectionZoomMode(forceState = null) {
    this.sectionZoomMode = forceState !== null ? forceState : !this.sectionZoomMode;
    document.getElementById('btn-section-zoom')?.classList.toggle('active', this.sectionZoomMode);
    document.getElementById('pane-a')?.classList.toggle('section-mode', this.sectionZoomMode);
    document.getElementById('pane-b')?.classList.toggle('section-mode', this.sectionZoomMode);
    this._updateCameraModeBanner();
  }

  fitCameraToDistrictBox(box) {
    const cx = (box.x0 + box.x1) * 0.5;
    const cy = (box.y0 + box.y1) * 0.5;
    const span = Math.max(8, Math.max(box.x1 - box.x0, box.y1 - box.y0));
    const zoom = Math.max(1.8, Math.min(8.8, 92 / span));
    this.focusCameraOn(cx, cy, zoom);
  }

  clearDistrictZoom() {
    this.districtBox = null;
    this.toggleSectionZoomMode(false);
    this.dossierMode = null;
    this.resetValleyCamera(false);
    renderDossier(this);
  }

  _updateCameraModeBanner() {
    const banner = document.getElementById('camera-mode-banner');
    const txt = document.getElementById('camera-mode-text');
    if (!banner || !txt) return;

    if (this.sectionZoomMode) {
      txt.textContent = 'Section Zoom: Drag a box over any neighborhood or district to zoom in';
      banner.classList.add('visible');
    } else if (this.followAgentId) {
      const w = this.inspectPane === 'B' && this.worldB ? this.worldB : this.worldA;
      const a = w.agents.find((x) => x.id === this.followAgentId && x.alive);
      txt.textContent = a ? `Following ${a.name} (${VOCATION_LABELS[a.vocation] || a.vocation})` : 'Following citizen';
      banner.classList.add('visible');
    } else {
      banner.classList.remove('visible');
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
      renderDossier(this);
      updateLiveHUD(this);
    } else {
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
    this.inspectPane = 'A';
    this._updateSplitLayoutUI();
    renderSidePanel(this);
    renderDossier(this);
    updateLiveHUD(this);
  }

  launchExperiment(expId) {
    const exp = AB_EXPERIMENTS.find((e) => e.id === expId);
    if (!exp) return;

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
    renderDossier(this);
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
      btnFork.textContent = 'Fork Parallel Timeline';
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

    document.getElementById('btn-section-zoom').addEventListener('click', () => this.toggleSectionZoomMode());
    document.getElementById('btn-exit-cam-mode').addEventListener('click', () => {
      this.toggleSectionZoomMode(false);
      this.stopFollowing();
    });

    document.getElementById('btn-fork').addEventListener('click', () => this.forkParallelTimeline());

    const btnLock = document.getElementById('btn-cam-lock');
    btnLock.addEventListener('click', () => {
      this.cameraLock = !this.cameraLock;
      btnLock.textContent = `Cam Lock: ${this.cameraLock ? 'ON' : 'OFF'}`;
      btnLock.classList.toggle('active', this.cameraLock);
      if (this.cameraLock) this._syncCam(this.camA, this.camB);
    });
    btnLock.classList.add('active');

    document.getElementById('btn-promote-a').addEventListener('click', () => this.promoteUniverse('A'));
    document.getElementById('btn-promote-b').addEventListener('click', () => this.promoteUniverse('B'));

    document.getElementById('btn-new-seed').addEventListener('click', () => {
      this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
      this.worldA = new World(this.seed).init();
      this.worldA.step(TICKS_PER_YEAR * 22);
      if (this.splitMode) {
        this.worldB = null;
        this.splitMode = false;
        this._updateSplitLayoutUI();
      }
      this.closeDossier();
      this.resetValleyCamera(true);
      renderSidePanel(this);
      updateLiveHUD(this);
    });

    document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
      document.getElementById('side-panel').classList.toggle('collapsed');
    });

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

    document.querySelectorAll('#lens-bar button[data-lens]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.lens = btn.dataset.lens;
        document.querySelectorAll('#lens-bar button[data-lens]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.getElementById('btn-zoom-in').addEventListener('click', () => {
      this.camA.zoom = Math.min(9.5, this.camA.zoom * 1.32);
      if (this.cameraLock) this._syncCam(this.camA, this.camB);
    });
    document.getElementById('btn-zoom-out').addEventListener('click', () => {
      this.camA.zoom = Math.max(0.72, this.camA.zoom * 0.76);
      if (this.cameraLock) this._syncCam(this.camA, this.camB);
    });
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
      this.camA.pitch = topDown ? 0.54 : 0.94;
      btnTilt.textContent = topDown ? '2.5D' : 'Atlas';
      if (this.cameraLock) this._syncCam(this.camA, this.camB);
    });
    const btnDN = document.getElementById('btn-daynight');
    btnDN.addEventListener('click', () => {
      this.dayNight = !this.dayNight;
      btnDN.classList.toggle('active', this.dayNight);
      btnDN.textContent = this.dayNight ? 'Cycle' : 'Day';
    });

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
      } else if (e.key === 'Escape') {
        this.toggleSectionZoomMode(false);
        this.stopFollowing();
      }
    });
  }

  _bindCanvasInteraction(canvas, paneKey) {
    let dragging = false;
    let dragMode = 'pan'; // 'pan' | 'orbit' | 'marquee'
    let lastX = 0;
    let lastY = 0;
    let startMx = 0;
    let startMy = 0;
    let movedDist = 0;

    const getCam = () => (paneKey === 'B' ? this.camB : this.camA);
    const getOtherCam = () => (paneKey === 'B' ? this.camA : this.camB);
    const getRenderer = () => (paneKey === 'B' ? this.rendererB : this.rendererA);
    const getWorld = () => (paneKey === 'B' ? this.worldB : this.worldA);
    const setMarquee = (r) => { if (paneKey === 'B') this.marqueeB = r; else this.marqueeA = r; };

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      startMx = e.clientX - rect.left;
      startMy = e.clientY - rect.top;
      lastX = e.clientX;
      lastY = e.clientY;
      movedDist = 0;
      dragging = true;
      this.camTarget = null;

      if (this.sectionZoomMode || e.altKey) {
        dragMode = 'marquee';
        setMarquee({ x0: startMx, y0: startMy, x1: startMx, y1: startMy });
      } else if (e.button === 2 || e.shiftKey) {
        dragMode = 'orbit';
      } else {
        dragMode = 'pan';
      }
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

        if (dragMode === 'marquee') {
          setMarquee({ x0: startMx, y0: startMy, x1: mx, y1: my });
          return;
        }

        if (movedDist > 5) this.followAgentId = null;
        const cam = getCam();
        if (dragMode === 'orbit') {
          cam.yaw += dx * 0.008;
          cam.pitch = Math.max(0.36, Math.min(0.95, cam.pitch + dy * 0.005));
        } else {
          const delta = getRenderer().screenDeltaToWorld(dx, dy, cam);
          cam.cx = Math.max(6, Math.min(122, cam.cx + delta.dx));
          cam.cy = Math.max(6, Math.min(122, cam.cy + delta.dy));
        }
        if (this.cameraLock && this.splitMode) {
          this._syncCam(cam, getOtherCam());
        }
      } else {
        this._updateHoverTooltip(getRenderer(), getWorld(), mx, my, e.clientX, e.clientY);
      }
    });

    canvas.addEventListener('pointerup', (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (dragging && dragMode === 'marquee') {
        setMarquee(null);
        dragging = false;
        if (Math.hypot(mx - startMx, my - startMy) > 16) {
          const cam = getCam();
          const rend = getRenderer();
          const p0 = rend.screenToWorld(Math.min(startMx, mx), Math.min(startMy, my), cam);
          const p1 = rend.screenToWorld(Math.max(startMx, mx), Math.max(startMy, my), cam);
          const p2 = rend.screenToWorld(Math.min(startMx, mx), Math.max(startMy, my), cam);
          const p3 = rend.screenToWorld(Math.max(startMx, mx), Math.min(startMy, my), cam);
          const xs = [p0.wx, p1.wx, p2.wx, p3.wx];
          const ys = [p0.wy, p1.wy, p2.wy, p3.wy];
          this.districtBox = {
            x0: Math.max(2, Math.min(...xs)),
            x1: Math.min(126, Math.max(...xs)),
            y0: Math.max(2, Math.min(...ys)),
            y1: Math.min(126, Math.max(...ys)),
          };
          this.inspectPane = paneKey;
          this.dossierMode = 'district';
          this.toggleSectionZoomMode(false);
          this.fitCameraToDistrictBox(this.districtBox);
          renderDossier(this);
        }
        return;
      }

      if (dragging && movedDist < 6) {
        const hit = getRenderer().hitTest(mx, my);
        if (hit && hit.entity) {
          if (hit.kind === 'building') {
            this.selectBuilding(hit.entity.id, paneKey, false);
          } else if (hit.kind === 'agent') {
            this.selectCitizen(hit.entity.id, paneKey);
          } else if (hit.kind === 'grave' && hit.entity.dynastyId) {
            this.inspectPane = paneKey;
            this.selectDynasty(hit.entity.dynastyId);
          }
        }
      }
      dragging = false;
    });

    canvas.addEventListener('dblclick', (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const hit = getRenderer().hitTest(mx, my);
      if (hit && hit.kind === 'building') {
        this.selectBuilding(hit.entity.id, paneKey, true);
      } else if (hit && hit.kind === 'agent') {
        this.followCitizen(hit.entity.id);
      } else {
        const pt = getRenderer().screenToWorld(mx, my, getCam());
        this.focusCameraOn(pt.wx, pt.wy, Math.min(8.5, getCam().zoom * 1.9));
      }
    });

    canvas.addEventListener('pointerleave', () => {
      const tt = document.getElementById('hover-tooltip');
      if (tt) tt.style.display = 'none';
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.camTarget = null;
        const cam = getCam();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        cam.zoom = Math.max(0.72, Math.min(9.5, cam.zoom * factor));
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

    let html = '';
    if (hit.kind === 'agent') {
      const a = hit.entity;
      const pUri = PORTRAIT_URIS[a.vocation] || PORTRAIT_URIS.farmer;
      html = `
        <div class="tooltip-flex">
          <img class="tooltip-thumb" style="object-fit:cover;" src="${pUri}" alt="${a.vocation}"/>
          <div>
            <strong>${a.name}</strong><br/>
            ${VOCATION_LABELS[a.vocation] || a.vocation} · Age ${Math.floor(a.age)}<br/>
            <span style="color:var(--brass-bright);">${describeErrand(a)}</span>
          </div>
        </div>`;
    } else if (hit.kind === 'building') {
      const b = hit.entity;
      const sUri = b.state !== 'active' ? SPRITE_URIS.ruin : (SPRITE_URIS[b.type] || SPRITE_URIS.hut);
      const st = b.state === 'active' ? `${b.stories} story` : b.state === 'sunken' ? 'Sunken Flood Ruin' : 'Overgrown Ruin';
      html = `
        <div class="tooltip-flex">
          <img class="tooltip-thumb" src="${sUri}" alt="${b.type}"/>
          <div>
            <strong>${b.label}</strong><br/>
            ${BUILDING_SPECS[b.type]?.name || b.type} (${st})<br/>
            <span style="color:var(--brass-bright);">Click to inspect · Double-click to zoom in</span>
          </div>
        </div>`;
    } else if (hit.kind === 'grave') {
      const g = hit.entity;
      html = `<strong>✝ ${g.name}</strong><br/>${Math.floor(g.birthYear)}–${Math.floor(g.deathYear)} · ${VOCATION_LABELS[g.vocation] || g.vocation}<br/>Cause: ${g.causeOfDeath}`;
    }

    const vpRect = document.getElementById('viewports').getBoundingClientRect();
    tt.innerHTML = html;
    tt.style.display = 'block';
    tt.style.left = `${Math.min(vpRect.width - 265, Math.max(8, clientX - vpRect.left + 14))}px`;
    tt.style.top = `${Math.min(vpRect.height - 92, Math.max(8, clientY - vpRect.top + 14))}px`;
  }

  _loop(nowMs) {
    const dtSec = Math.min(0.05, (nowMs - this._lastFrameMs) / 1000);
    this._lastFrameMs = nowMs;

    if (!this.paused) {
      const ticksPerSec = this.speed === 1 ? 3.0 : this.speed === 5 ? 15 : this.speed === 15 ? 45 : 130;
      this.tickAccum += dtSec * ticksPerSec;
      const maxStepsPerFrame = this.splitMode ? 3 : 5;
      const steps = Math.min(maxStepsPerFrame, Math.floor(this.tickAccum));
      if (steps > 0) {
        this.tickAccum -= steps;
        this.worldA.step(steps);
        if (this.splitMode && this.worldB) this.worldB.step(steps);
      }
      if (this.tickAccum > 4) this.tickAccum = 0;
    }

    const interp = Math.min(1, this.tickAccum);

    // Citizen Follow-Cam smooth tracking
    if (this.followAgentId) {
      const fw = this.inspectPane === 'B' && this.worldB ? this.worldB : this.worldA;
      const fa = fw.agents.find((x) => x.id === this.followAgentId && x.alive);
      if (fa) {
        const ax = fa.prevX + (fa.x - fa.prevX) * interp;
        const ay = fa.prevY + (fa.y - fa.prevY) * interp;
        this.camA.cx += (ax - this.camA.cx) * 0.14;
        this.camA.cy += (ay - this.camA.cy) * 0.14;
        if (this.camTarget) {
          this.camA.zoom += (this.camTarget.zoom - this.camA.zoom) * 0.1;
          if (Math.abs(this.camA.zoom - this.camTarget.zoom) < 0.05) this.camTarget = null;
        }
        if (this.cameraLock) this._syncCam(this.camA, this.camB);
      } else {
        this.stopFollowing();
      }
    } else if (this.camTarget) {
      // Smooth fly-to interpolation for Household Zoom & Section Zoom!
      const ease = Math.min(1, dtSec * 8.5);
      this.camA.cx += (this.camTarget.cx - this.camA.cx) * ease;
      this.camA.cy += (this.camTarget.cy - this.camA.cy) * ease;
      this.camA.zoom += (this.camTarget.zoom - this.camA.zoom) * ease;
      if (this.cameraLock) this._syncCam(this.camA, this.camB);
      if (
        Math.abs(this.camA.cx - this.camTarget.cx) < 0.08 &&
        Math.abs(this.camA.cy - this.camTarget.cy) < 0.08 &&
        Math.abs(this.camA.zoom - this.camTarget.zoom) < 0.04
      ) {
        this.camA.cx = this.camTarget.cx;
        this.camA.cy = this.camTarget.cy;
        this.camA.zoom = this.camTarget.zoom;
        if (this.cameraLock) this._syncCam(this.camA, this.camB);
        this.camTarget = null;
      }
    }

    const timeSec = nowMs * 0.001;

    this.rendererA.render(this.worldA, this.camA, {
      lens: this.lens,
      selectedDynastyId: this.selectedDynastyId,
      selectedBuildingId: this.inspectPane === 'A' ? this.selectedBuildingId : null,
      followAgentId: this.inspectPane === 'A' ? this.followAgentId : null,
      districtBox: this.inspectPane === 'A' ? this.districtBox : null,
      marqueeRect: this.marqueeA,
      interp,
      timeSec,
      dayNight: this.dayNight,
    });

    if (this.splitMode && this.worldB) {
      this.rendererB.render(this.worldB, this.camB, {
        lens: this.lens,
        selectedDynastyId: this.selectedDynastyId,
        selectedBuildingId: this.inspectPane === 'B' ? this.selectedBuildingId : null,
        followAgentId: this.inspectPane === 'B' ? this.followAgentId : null,
        districtBox: this.inspectPane === 'B' ? this.districtBox : null,
        marqueeRect: this.marqueeB,
        interp,
        timeSec,
        dayNight: this.dayNight,
      });
    }

    if (nowMs - this._uiRefreshMs > 380) {
      this._uiRefreshMs = nowMs;
      updateLiveHUD(this);
      if (this.dossierMode) renderDossier(this);
      if (this.activeTab === 'dynasties' || this.activeTab === 'chronicle') renderSidePanel(this);
    }

    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('app');
  if (root) new OrganicPolisApp(root);
});

/**
 * Organic Polis — Cinema-First Application Controller
 * Integrates:
 * - Unobstructed 90% sunlit living world with Semantic Zoom LOD
 * - Tactile World-Touch Implements (Market Bell, Coastal Lighthouse, Hilltop Abbey, Ancient Grove, Stone Causeway)
 * - Zoom-Reactive Procedural Web Audio Soundscape
 * - Clickable Human-Scale Story Vignettes
 * - Parallel Universe Side-by-Side Split AND Single-Canvas Draggable Curtain Wipe
 * - Household Close-Up Zoom, Citizen Follow-Cam & District Section Box-Zoom
 */

import { World, AB_EXPERIMENTS, TICKS_PER_YEAR, BUILDING_SPECS, VOCATION_LABELS } from '../sim/index.js';
import { TerrariumRenderer, createCamera } from './renderer.js';
import { buildAppShell, renderSidePanel, renderDossier, updateLiveHUD, describeErrand } from './ui.js';
import { loadGameAssets, SPRITE_URIS, PORTRAIT_URIS } from './assets.js';
import { SoundscapeEngine } from './audio.js';

export class OrganicPolisApp {
  constructor(rootEl) {
    this.rootEl = rootEl;
    this.seed = 1337;
    this.worldA = new World(this.seed).init();
    // Pre-warm 24 years so the valley opens alive with coastal cottages, bridges, & desire paths
    this.worldA.step(TICKS_PER_YEAR * 24);
    this.worldB = null;

    this.splitMode = false;
    this.curtainMode = false;
    this.curtainRatio = 0.5;
    this.cameraLock = true;
    this.activeDeckTarget = 'B';
    this.activeTab = 'controls';
    this.lens = 'normal';
    this.dayNight = false;

    // Tactile World-Touch Implements & Soundscape
    this.activeImplement = null; // null | 'marketbell' | 'lighthouse' | 'abbey' | 'grove' | 'causeway'
    this.sound = new SoundscapeEngine();

    // Story Vignette Toast state
    this.lastSeenVignetteIdA = this.worldA.vignettes.length
      ? this.worldA.vignettes[this.worldA.vignettes.length - 1].id
      : 0;
    this.lastSeenVignetteIdB = 0;
    this.activeVignette = null;
    this._vignetteHideAt = 0;

    // Selection & Inspector states
    this.dossierMode = null;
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
    this.camTarget = null;

    buildAppShell(rootEl);

    this.canvasA = document.getElementById('canvas-a');
    this.canvasB = document.getElementById('canvas-b');
    this.rendererA = new TerrariumRenderer(this.canvasA);
    this.rendererB = new TerrariumRenderer(this.canvasB);

    this.resetValleyCamera(true);
    loadGameAssets(() => {});

    this._bindGlobalControls();
    this._bindCurtainDrag();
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
    const target = { cx: mc.x, cy: mc.y + 3, zoom: 1.65 };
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

  focusCameraOn(wx, wy, targetZoom = 4.5) {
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
    this.selectedDynastyId = b.dynastyId || null;
    this.dossierMode = 'household';
    if (zoomIn) this.focusCameraOn(b.x, b.y, 6.2);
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

  setImplement(toolId) {
    this.activeImplement = this.activeImplement === toolId ? null : toolId;
    if (this.activeImplement) this.toggleSectionZoomMode(false);
    document.querySelectorAll('.implement-chip').forEach((el) => {
      el.classList.toggle('active', el.dataset.tool === this.activeImplement);
    });
    document.getElementById('pane-a')?.classList.toggle('section-mode', !!this.activeImplement || this.sectionZoomMode);
    document.getElementById('pane-b')?.classList.toggle('section-mode', !!this.activeImplement || this.sectionZoomMode);
    this._updateCameraModeBanner();
  }

  applyImplementAt(world, wx, wy) {
    const tool = this.activeImplement;
    if (!tool || !world) return false;
    let ok = false;
    if (tool === 'marketbell') {
      ok = !!world.placeMarketBell(wx, wy);
      if (ok) this.sound.playBell(523.25);
    } else if (tool === 'lighthouse') {
      ok = !!world.charterMonument('lighthouse', wx, wy);
      if (ok) this.sound.playStonePlace();
    } else if (tool === 'abbey') {
      ok = !!world.charterMonument('abbey', wx, wy);
      if (ok) this.sound.playStonePlace();
    } else if (tool === 'grove') {
      ok = world.seedAncientGrove(wx, wy);
      if (ok) this.sound.playGroveRustle();
    } else if (tool === 'causeway') {
      ok = world.raiseStoneCauseway(wx, wy);
      if (ok) this.sound.playStonePlace();
    }
    if (ok) {
      this._pollVignettes();
      if (this.activeTab === 'chronicle') renderSidePanel(this);
    }
    return ok;
  }

  toggleSectionZoomMode(forceState = null) {
    this.sectionZoomMode = forceState !== null ? forceState : !this.sectionZoomMode;
    if (this.sectionZoomMode) {
      this.activeImplement = null;
      document.querySelectorAll('.implement-chip').forEach((el) => el.classList.remove('active'));
    }
    document.getElementById('btn-section-zoom')?.classList.toggle('active', this.sectionZoomMode);
    document.getElementById('pane-a')?.classList.toggle('section-mode', this.sectionZoomMode || !!this.activeImplement);
    document.getElementById('pane-b')?.classList.toggle('section-mode', this.sectionZoomMode || !!this.activeImplement);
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

    if (this.activeImplement) {
      const names = {
        marketbell: 'Click dry ground to hang a Crossroads Market Bell',
        lighthouse: 'Click coastal headland to charter a Great Lighthouse',
        abbey: 'Click hillside to charter a Stone Abbey',
        grove: 'Click terrain to seed a lush Ancient Grove',
        causeway: 'Click shallow water to raise a Stone Causeway',
      };
      txt.textContent = names[this.activeImplement] || 'Click map to apply implement';
      banner.classList.add('visible');
    } else if (this.sectionZoomMode) {
      txt.textContent = 'Section Zoom: Drag a box over any neighborhood to zoom in';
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

  _pollVignettes() {
    const check = (w, lastId, univTag) => {
      if (!w || !w.vignettes.length) return lastId;
      const latest = w.vignettes[w.vignettes.length - 1];
      if (latest.id > lastId) {
        this._showVignette(latest, univTag);
        return latest.id;
      }
      return lastId;
    };
    this.lastSeenVignetteIdA = check(this.worldA, this.lastSeenVignetteIdA, this.splitMode ? 'Universe A' : '');
    if (this.splitMode && this.worldB) {
      this.lastSeenVignetteIdB = check(this.worldB, this.lastSeenVignetteIdB, 'Universe B');
    }
  }

  _showVignette(v, univTag = '') {
    this.activeVignette = v;
    this._vignetteHideAt = performance.now() + 14000;
    const toast = document.getElementById('vignette-toast');
    if (!toast) return;
    document.getElementById('vig-kicker').textContent = `Year ${Math.floor(v.year)}${univTag ? ` · ${univTag}` : ''} · Living Chronicle`;
    document.getElementById('vig-title').textContent = v.title;
    document.getElementById('vig-text').textContent = v.text;
    toast.classList.add('visible');
    if (v.kind === 'wonder' || v.kind === 'bell' || v.kind === 'bridge') {
      this.sound.playBell(440);
    }
  }

  dismissVignette() {
    this.activeVignette = null;
    document.getElementById('vignette-toast')?.classList.remove('visible');
  }

  forkParallelTimeline(customLabelB = 'Universe B (Counterfactual)') {
    if (!this.splitMode) {
      this.worldB = this.worldA.clone(customLabelB);
      this.lastSeenVignetteIdB = this.worldB.vignettes.length
        ? this.worldB.vignettes[this.worldB.vignettes.length - 1].id
        : 0;
      this.splitMode = true;
      this.curtainMode = false;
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

  toggleCurtainMode() {
    if (!this.splitMode) return;
    this.curtainMode = !this.curtainMode;
    this._syncCam(this.camA, this.camB);
    this._updateSplitLayoutUI();
  }

  promoteUniverse(which) {
    if (which === 'B' && this.worldB) {
      this.worldA = this.worldB;
      this.worldA.label = 'Universe A';
      this._syncCam(this.camB, this.camA);
    }
    this.worldB = null;
    this.splitMode = false;
    this.curtainMode = false;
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
    this.lastSeenVignetteIdB = this.worldB.vignettes.length
      ? this.worldB.vignettes[this.worldB.vignettes.length - 1].id
      : 0;
    Object.assign(this.worldA.params, exp.paramsA);
    Object.assign(this.worldB.params, exp.paramsB);
    this.worldA.terrain.updateWaterAndClimate(this.worldA.params, this.worldA.tick);
    this.worldB.terrain.updateWaterAndClimate(this.worldB.params, this.worldB.tick);

    this.splitMode = true;
    this.activeDeckTarget = 'B';
    this._syncCam(this.camA, this.camB);
    this._updateSplitLayoutUI();

    const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    setTxt('title-a', 'Universe A (Baseline)');
    setTxt('title-b', `Universe B (${exp.shortName})`);
    setTxt('curtain-lbl-a', 'Universe A (Baseline)');
    setTxt('curtain-lbl-b', `Universe B (${exp.shortName})`);

    renderSidePanel(this);
    renderDossier(this);
    updateLiveHUD(this);
  }

  _updateSplitLayoutUI() {
    const viewports = document.getElementById('viewports');
    const paneB = document.getElementById('pane-b');
    const badgeA = document.getElementById('badge-a');
    const divHud = document.getElementById('divergence-hud');
    const btnFork = document.getElementById('btn-fork');
    const btnLock = document.getElementById('btn-cam-lock');
    const btnWipe = document.getElementById('btn-wipe-mode');
    const curtainDiv = document.getElementById('curtain-divider');
    const curtainLbl = document.getElementById('curtain-labels');

    if (this.splitMode) {
      divHud.classList.add('visible');
      btnFork.classList.add('is-split');
      btnFork.textContent = 'Exit Parallel';
      btnLock.style.display = this.curtainMode ? 'none' : 'inline-flex';
      if (btnWipe) {
        btnWipe.textContent = this.curtainMode ? 'Side-by-Side' : 'Curtain Wipe';
        btnWipe.classList.toggle('active', this.curtainMode);
      }
      if (this.curtainMode) {
        viewports.classList.remove('split-mode');
        paneB.style.display = 'none';
        badgeA.style.display = 'none';
        curtainDiv.classList.add('visible');
        curtainDiv.style.left = `${(this.curtainRatio * 100).toFixed(2)}%`;
        curtainLbl.classList.add('visible');
      } else {
        viewports.classList.add('split-mode');
        paneB.style.display = 'block';
        badgeA.style.display = 'flex';
        curtainDiv.classList.remove('visible');
        curtainLbl.classList.remove('visible');
      }
    } else {
      viewports.classList.remove('split-mode');
      paneB.style.display = 'none';
      badgeA.style.display = 'flex';
      divHud.classList.remove('visible');
      btnFork.classList.remove('is-split');
      btnFork.textContent = 'Parallel Fork';
      btnLock.style.display = 'none';
      curtainDiv.classList.remove('visible');
      curtainLbl.classList.remove('visible');
    }
  }

  _bindCurtainDrag() {
    const divider = document.getElementById('curtain-divider');
    const viewports = document.getElementById('viewports');
    if (!divider || !viewports) return;
    let dragging = false;

    divider.addEventListener('pointerdown', (e) => {
      dragging = true;
      divider.setPointerCapture(e.pointerId);
      e.stopPropagation();
    });
    divider.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const rect = viewports.getBoundingClientRect();
      this.curtainRatio = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
      divider.style.left = `${(this.curtainRatio * 100).toFixed(2)}%`;
    });
    divider.addEventListener('pointerup', () => { dragging = false; });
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

    // Tactile Implements Tray
    const tray = document.getElementById('implements-tray');
    const btnImp = document.getElementById('btn-implements');
    btnImp.addEventListener('click', () => {
      const open = tray.classList.toggle('visible');
      btnImp.classList.toggle('active', open);
      if (!open) this.setImplement(null);
    });
    document.getElementById('btn-close-implements').addEventListener('click', () => {
      tray.classList.remove('visible');
      btnImp.classList.remove('active');
      this.setImplement(null);
    });
    document.querySelectorAll('.implement-chip').forEach((chip) => {
      chip.addEventListener('click', () => this.setImplement(chip.dataset.tool));
    });

    // Soundscape Toggle
    const btnSound = document.getElementById('btn-sound');
    btnSound.addEventListener('click', () => {
      const on = this.sound.toggle();
      btnSound.textContent = on ? 'Sound: ON' : 'Sound: OFF';
      btnSound.classList.toggle('active', on);
      if (on) this.sound.playBell(523.25);
    });

    // Story Vignette click-to-swoop & dismiss
    const vigToast = document.getElementById('vignette-toast');
    vigToast.addEventListener('click', (e) => {
      if (e.target.id === 'btn-dismiss-vig') return;
      if (this.activeVignette) {
        this.focusCameraOn(this.activeVignette.x, this.activeVignette.y, 5.2);
        if (this.activeVignette.dynastyId) this.selectDynasty(this.activeVignette.dynastyId);
        this.dismissVignette();
      }
    });
    document.getElementById('btn-dismiss-vig').addEventListener('click', (e) => {
      e.stopPropagation();
      this.dismissVignette();
    });

    document.getElementById('btn-section-zoom').addEventListener('click', () => this.toggleSectionZoomMode());
    document.getElementById('btn-exit-cam-mode').addEventListener('click', () => {
      this.toggleSectionZoomMode(false);
      this.setImplement(null);
      this.stopFollowing();
    });

    document.getElementById('btn-fork').addEventListener('click', () => this.forkParallelTimeline());
    document.getElementById('btn-wipe-mode').addEventListener('click', () => this.toggleCurtainMode());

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
      this.worldA.step(TICKS_PER_YEAR * 24);
      this.lastSeenVignetteIdA = this.worldA.vignettes.length
        ? this.worldA.vignettes[this.worldA.vignettes.length - 1].id
        : 0;
      if (this.splitMode) {
        this.worldB = null;
        this.splitMode = false;
        this.curtainMode = false;
        this._updateSplitLayoutUI();
      }
      this.closeDossier();
      this.resetValleyCamera(true);
      renderSidePanel(this);
      updateLiveHUD(this);
    });

    const btnSide = document.getElementById('btn-toggle-sidebar');
    btnSide.addEventListener('click', () => {
      const collapsed = document.getElementById('side-panel').classList.toggle('collapsed');
      btnSide.classList.toggle('active', !collapsed);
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
        this.setImplement(null);
        this.stopFollowing();
      }
    });
  }

  _bindCanvasInteraction(canvas, paneKey) {
    let dragging = false;
    let dragMode = 'pan';
    let lastX = 0;
    let lastY = 0;
    let startMx = 0;
    let startMy = 0;
    let movedDist = 0;

    const getCam = () => (paneKey === 'B' ? this.camB : this.camA);
    const getOtherCam = () => (paneKey === 'B' ? this.camA : this.camB);
    const getRenderer = () => (paneKey === 'B' ? this.rendererB : this.rendererA);
    const getWorld = (mx) => {
      if (paneKey === 'B') return this.worldB;
      if (this.splitMode && this.curtainMode && this.worldB && mx > this.rendererA.width * this.curtainRatio) {
        return this.worldB;
      }
      return this.worldA;
    };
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
        this._updateHoverTooltip(getRenderer(), getWorld(mx), mx, my, e.clientX, e.clientY);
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
        // If a World-Touch Implement is armed, apply it directly on the clicked terrain coordinate!
        if (this.activeImplement) {
          const pt = getRenderer().screenToWorld(mx, my, getCam());
          this.applyImplementAt(getWorld(mx), pt.wx, pt.wy);
          dragging = false;
          return;
        }

        const hit = getRenderer().hitTest(mx, my);
        const effPane = this.splitMode && this.curtainMode && mx > this.rendererA.width * this.curtainRatio ? 'B' : paneKey;
        if (hit && hit.entity) {
          if (hit.kind === 'building') {
            this.selectBuilding(hit.entity.id, effPane, false);
          } else if (hit.kind === 'agent') {
            this.selectCitizen(hit.entity.id, effPane);
          } else if (hit.kind === 'grave' && hit.entity.dynastyId) {
            this.inspectPane = effPane;
            this.selectDynasty(hit.entity.dynastyId);
          }
        }
      }
      dragging = false;
    });

    canvas.addEventListener('dblclick', (e) => {
      if (this.activeImplement) return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const hit = getRenderer().hitTest(mx, my);
      const effPane = this.splitMode && this.curtainMode && mx > this.rendererA.width * this.curtainRatio ? 'B' : paneKey;
      if (hit && hit.kind === 'building') {
        this.selectBuilding(hit.entity.id, effPane, true);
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
    if (!tt || !world || this.activeImplement) {
      if (tt) tt.style.display = 'none';
      return;
    }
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
      const sKey = b.state !== 'active' ? 'ruin' : b.type === 'lighthouse' ? 'citadel' : b.type === 'abbey' ? 'manor' : b.type === 'marketbell' ? 'aqueduct' : b.type;
      const sUri = SPRITE_URIS[sKey] || SPRITE_URIS.hut;
      const progNote = typeof b.buildProgress === 'number' && b.buildProgress < 1 ? ` · ${Math.round(b.buildProgress * 100)}% built` : '';
      const st = b.state === 'active' ? `${b.stories} story${progNote}` : b.state === 'sunken' ? 'Sunken Flood Ruin' : 'Overgrown Ruin';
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

    // Update zoom-reactive procedural Web Audio soundscape
    const camWater = this.worldA.terrain.waterDepth[this.worldA.terrain.idx(this.camA.cx, this.camA.cy)] > 0.05;
    this.sound.update(this.camA.zoom, timeSec, camWater);

    // Render Single, Side-by-Side Split, or Single-Canvas Draggable Curtain Wipe!
    if (this.splitMode && this.worldB && this.curtainMode) {
      this.rendererA.resize();
      const wipeX = Math.round(this.rendererA.width * this.curtainRatio);
      this.rendererA.render(this.worldA, this.camA, {
        lens: this.lens,
        selectedDynastyId: this.selectedDynastyId,
        selectedBuildingId: this.inspectPane === 'A' ? this.selectedBuildingId : null,
        followAgentId: this.inspectPane === 'A' ? this.followAgentId : null,
        districtBox: this.districtBox,
        marqueeRect: this.marqueeA,
        clipRect: { x: 0, w: wipeX },
        preserveHits: false,
        interp,
        timeSec,
        dayNight: this.dayNight,
      });
      this.rendererA.render(this.worldB, this.camA, {
        lens: this.lens,
        selectedDynastyId: this.selectedDynastyId,
        selectedBuildingId: this.inspectPane === 'B' ? this.selectedBuildingId : null,
        followAgentId: this.inspectPane === 'B' ? this.followAgentId : null,
        districtBox: this.districtBox,
        marqueeRect: this.marqueeA,
        clipRect: { x: wipeX, w: this.rendererA.width - wipeX },
        preserveHits: true,
        interp,
        timeSec,
        dayNight: this.dayNight,
      });
    } else {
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
    }

    if (nowMs - this._uiRefreshMs > 380) {
      this._uiRefreshMs = nowMs;
      updateLiveHUD(this);
      this._pollVignettes();
      if (this.activeVignette && nowMs > this._vignetteHideAt) {
        this.dismissVignette();
      }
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

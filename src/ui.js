/**
 * Organic Polis — Civilization-Game GUI, Illustrated Household Close-Up Inspector,
 * Citizen Follow-Cam Dossier, District/Section Zoom Survey, Dynasty Family Tree,
 * Split-Screen Divergence HUD, and Dual-Timeline Historical Chronicle.
 */

import { AB_EXPERIMENTS, VOCATION_LABELS, BUILDING_SPECS, ROAD_TIER_NAMES, TICKS_PER_YEAR } from '../sim/index.js';
import { LENS_OPTIONS } from './renderer.js';
import { SPRITE_URIS, PORTRAIT_URIS } from './assets.js';

const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

export function syncSliderCSS(input) {
  input.style.setProperty('--attr-min', input.min || 0);
  input.style.setProperty('--attr-max', input.max || 100);
  input.style.setProperty('--control-value', input.value);
}

export function describeErrand(a) {
  if (a.mode === 'boat') return 'Sailing estuary trade & fishing waters';
  if (a.tripType === 'migrate') return 'Relocating uphill away from floodwaters';
  if (a.tripType === 'quarry') return 'Quarrying reusable stone from ancient ruins';
  if (a.tripType === 'build') return 'Hauling cut stone & timber to a chartered monument';
  if (a.tripType === 'market') return a.mode === 'cart' ? 'Hauling goods by ox-cart to market' : 'Trading provisions in the town square';
  if (a.tripType === 'commute') return 'Returning home along worn lanes';
  const map = {
    farmer: 'Tending terraced grain fields',
    fisher: 'Casting nets along the estuary shore',
    woodcutter: 'Felling timber in the valley woods',
    miller: 'Grinding harvest grain at the river mill',
    mason: 'Cutting highland stone blocks',
    smith: 'Forging iron tools at the smithy',
    merchant: 'Managing guild caravans & warehouses',
    landowner: 'Collecting estate rents & overseeing lands',
  };
  return map[a.vocation] || 'Strolling through the settlement';
}

export function buildAppShell(rootEl) {
  rootEl.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <div class="brand-emblem" aria-hidden="true">OP</div>
        <h1>Organic Polis</h1>
        <div class="ledger-strip" id="ledger-strip" aria-label="City ledger" style="margin-left:6px;">
          <div class="ledger-pill"><span class="ledger-label">Pop</span><strong id="led-pop">0</strong></div>
          <div class="ledger-pill"><span class="ledger-label">Houses</span><strong id="led-bld">0</strong></div>
          <div class="ledger-pill"><span class="ledger-label">Dynasties</span><strong id="led-dyn">0</strong></div>
          <div class="ledger-pill"><span class="ledger-label">Gini</span><strong id="led-gini">0.00</strong></div>
        </div>
      </div>

      <div class="topbar-group">
        <div class="clock-pill" id="clock-pill">
          <span class="clock-year" id="clock-year">Year 0.0</span>
          <span class="clock-season" id="clock-season">Spring</span>
        </div>

        <button class="btn" id="btn-play" title="Play or Pause (Space)">Pause</button>

        <div class="segmented" id="speed-group" role="group" aria-label="Simulation speed">
          <button data-speed="1" class="active">1x</button>
          <button data-speed="5">5x</button>
          <button data-speed="15">15x</button>
          <button data-speed="50">50x</button>
        </div>

        <button class="btn" id="btn-implements" title="Place Market Bells, Charter Lighthouses or Abbeys, Seed Groves & Raise Causeways">Implements</button>
        <button class="btn" id="btn-section-zoom" title="Drag a box on the map to zoom into any neighborhood or district">Zoom Section</button>
        <button class="btn btn-fork" id="btn-fork">Parallel Fork</button>
        <button class="btn" id="btn-cam-lock" style="display:none;" title="Sync camera between Universe A and Universe B">Cam Lock: ON</button>
        <button class="btn" id="btn-toggle-sidebar" title="Open Decrees, Climate Sliders, Dynasties & Chronicle">Decrees</button>
        <button class="btn" id="btn-sound" title="Toggle Zoom-Reactive Coastal & Hearth Soundscape">Sound: OFF</button>
        <button class="btn" id="btn-new-seed" title="Generate a fresh procedural watershed valley">New</button>
      </div>
    </header>

    <div class="workspace">
      <aside class="side-panel collapsed" id="side-panel">
        <div class="panel-tabs" role="tablist">
          <button class="panel-tab active" data-tab="controls" role="tab" aria-selected="true">Decrees</button>
          <button class="panel-tab" data-tab="dynasties" role="tab" aria-selected="false">Dynasties</button>
          <button class="panel-tab" data-tab="chronicle" role="tab" aria-selected="false">Chronicle</button>
        </div>
        <div class="panel-body scroller" id="panel-body"></div>
      </aside>

      <main class="viewports" id="viewports">
        <section class="viewport-pane" id="pane-a">
          <canvas id="canvas-a" aria-label="Universe A living city canvas"></canvas>
          <div class="universe-badge" id="badge-a">
            <span class="universe-dot a"></span>
            <span class="universe-title" id="title-a">Universe A</span>
            <span class="universe-meta" id="meta-a">Pop 32 · 16 Dynasties</span>
          </div>
        </section>

        <section class="viewport-pane" id="pane-b" style="display:none;">
          <canvas id="canvas-b" aria-label="Universe B parallel counterfactual city canvas"></canvas>
          <div class="universe-badge" id="badge-b">
            <span class="universe-dot b"></span>
            <span class="universe-title" id="title-b">Universe B (Counterfactual)</span>
            <span class="universe-meta" id="meta-b">Pop 32 · 16 Dynasties</span>
          </div>
        </section>

        <div class="curtain-divider" id="curtain-divider" title="Drag left or right to wipe between Universe A and Universe B">
          <div class="curtain-handle">⇄</div>
        </div>
        <div class="curtain-labels" id="curtain-labels">
          <div class="universe-badge" style="position:static;"><span class="universe-dot a"></span><span class="universe-title" id="curtain-lbl-a">Universe A (Baseline)</span></div>
          <div class="universe-badge" style="position:static;"><span class="universe-dot b"></span><span class="universe-title" id="curtain-lbl-b">Universe B (Counterfactual)</span></div>
        </div>

        <div class="implements-tray" id="implements-tray" role="toolbar" aria-label="World-Touch Implements">
          <button class="implement-chip" data-tool="marketbell" title="Hang a crossroads bell — desire paths & market stalls organically converge here">Market Bell</button>
          <button class="implement-chip" data-tool="lighthouse" title="Charter a Coastal Lighthouse — ox-carts haul stone over years until its beam lights the bay">Lighthouse</button>
          <button class="implement-chip" data-tool="abbey" title="Charter a Hilltop Stone Abbey built stage-by-stage by masons">Stone Abbey</button>
          <button class="implement-chip" data-tool="grove" title="Seed a lush Ancient Grove & restore valley soil fertility">Seed Grove</button>
          <button class="implement-chip" data-tool="causeway" title="Raise a dry stone causeway across shallow water so footpaths can cross">Causeway</button>
          <button class="btn btn-sm" id="btn-close-implements">Done</button>
        </div>

        <div class="camera-mode-banner" id="camera-mode-banner">
          <span id="camera-mode-text">Drag a box over any neighborhood to zoom in</span>
          <button class="btn btn-sm" id="btn-exit-cam-mode">Done</button>
        </div>

        <div class="vignette-toast" id="vignette-toast" role="status" aria-live="polite">
          <div class="vignette-head">
            <span class="vignette-kicker" id="vig-kicker">Year 42 · Living Chronicle</span>
            <button class="btn btn-sm" id="btn-dismiss-vig" style="padding:1px 6px;" aria-label="Dismiss story">✕</button>
          </div>
          <div class="vignette-title" id="vig-title">The Market Bell Rings</div>
          <div class="vignette-text" id="vig-text">Click to swoop camera to this moment.</div>
        </div>

        <div class="divergence-hud" id="divergence-hud" aria-live="polite">
          <div class="divergence-header">
            <span class="divergence-title" id="divergence-title">Parallel Divergence (Forked Yr 0)</span>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              <button class="btn btn-sm" id="btn-wipe-mode" title="Toggle between Side-by-Side Split and Single-Canvas Draggable Curtain Wipe">Curtain Wipe</button>
              <button class="btn btn-sm" id="btn-promote-a" title="Promote Universe A back to full-screen">Promote A</button>
              <button class="btn btn-sm" id="btn-promote-b" title="Promote Universe B back to full-screen">Promote B</button>
            </div>
          </div>
          <div class="divergence-grid" id="divergence-grid"></div>
        </div>

        <div class="lens-bar" id="lens-bar">
          <span class="lens-label">Lens</span>
          ${LENS_OPTIONS.map((l, i) => `<button class="btn btn-sm${i === 0 ? ' active' : ''}" data-lens="${l.id}">${l.label}</button>`).join('')}
          <span class="lens-label" style="margin-left:4px;">Cam</span>
          <button class="btn btn-sm" id="btn-zoom-in" title="Zoom in (+)">+</button>
          <button class="btn btn-sm" id="btn-zoom-out" title="Zoom out (−)">−</button>
          <button class="btn btn-sm" id="btn-orbit-left" title="Orbit left (Q)">↺</button>
          <button class="btn btn-sm" id="btn-orbit-right" title="Orbit right (E)">↻</button>
          <button class="btn btn-sm" id="btn-tilt" title="Toggle 2.5D vs Top-Down">2.5D</button>
          <button class="btn btn-sm" id="btn-daynight" title="Toggle Daylight vs Day-Night Cycle">Day</button>
        </div>

        <div class="hover-tooltip" id="hover-tooltip"></div>
      </main>

      <aside class="dossier-panel" id="dossier-panel" aria-label="Inspector Dossier">
        <div class="dossier-header" id="dossier-header"></div>
        <div class="panel-body scroller" id="dossier-body"></div>
      </aside>
    </div>
  `;
}

export function renderSidePanel(app) {
  const body = document.getElementById('panel-body');
  if (!body) return;
  if (app.activeTab === 'controls') _renderControlsTab(body, app);
  else if (app.activeTab === 'dynasties') _renderDynastiesTab(body, app);
  else _renderChronicleTab(body, app);
}

function _renderControlsTab(body, app) {
  const isSplit = app.splitMode;
  const targetKey = isSplit ? app.activeDeckTarget : 'A';
  const world = targetKey === 'B' && app.worldB ? app.worldB : app.worldA;
  const p = world.params;
  const m = world.computeMetrics();
  const sliderClass = targetKey === 'B' ? 'deck-b' : 'deck-a';

  body.innerHTML = `
    ${isSplit ? `
      <div class="section-card">
        <div class="section-title">Editing Variable Deck</div>
        <div class="deck-target-toggle">
          <button class="deck-target-btn ${targetKey === 'A' ? 'active-a' : ''}" id="deck-btn-a">Universe A</button>
          <button class="deck-target-btn ${targetKey === 'B' ? 'active-b' : ''}" id="deck-btn-b">Universe B</button>
        </div>
      </div>
    ` : ''}

    <div class="section-card">
      <div class="section-title">
        <span>Tax &amp; Land Regime</span>
        <span style="color:var(--brass-bright); font-family:var(--font-mono); font-size:10px;">${p.taxPolicy.toUpperCase()}</span>
      </div>
      <div class="policy-grid" id="policy-grid">
        <button class="policy-btn ${p.taxPolicy === 'georgist' ? 'active' : ''}" data-policy="georgist">Georgist LVT</button>
        <button class="policy-btn ${p.taxPolicy === 'feudal' ? 'active' : ''}" data-policy="feudal">Feudal Rent</button>
        <button class="policy-btn ${p.taxPolicy === 'mercantile' ? 'active' : ''}" data-policy="mercantile">Free-Port</button>
      </div>
      <div style="font-size:11px; color:var(--text-secondary);">
        ${p.taxPolicy === 'georgist'
          ? 'Land-value tax spurs compact multi-story guild townhouses & preserves outer greenbelts.'
          : p.taxPolicy === 'feudal'
            ? 'Rent flows to aristocratic houses, raising walled manor estates & hill citadels.'
            : 'Low harbor tariffs fuel bustling estuary warehouses, piers & merchant guilds.'}
      </div>
    </div>

    <div class="section-card">
      <div class="section-title">Butterfly-Effect Environment</div>

      <div class="slider-row">
        <div class="slider-header">
          <label for="sl-sea">Sea Level Offset</label>
          <span class="slider-readout" id="val-sea">${p.seaLevelOffset >= 0 ? '+' : ''}${p.seaLevelOffset.toFixed(1)}m</span>
        </div>
        <input id="sl-sea" class="${sliderClass}" type="range" min="-1" max="5" step="0.1" value="${p.seaLevelOffset}" />
      </div>

      <div class="slider-row">
        <div class="slider-header">
          <label for="sl-flood">Flood Amplitude</label>
          <span class="slider-readout" id="val-flood">${p.floodAmplitude.toFixed(2)}m</span>
        </div>
        <input id="sl-flood" class="${sliderClass}" type="range" min="0" max="2.4" step="0.05" value="${p.floodAmplitude}" />
      </div>

      <div class="slider-row">
        <div class="slider-header">
          <label for="sl-rain">Rainfall / Moisture</label>
          <span class="slider-readout" id="val-rain">${Math.round(p.rainfall * 100)}%</span>
        </div>
        <input id="sl-rain" class="${sliderClass}" type="range" min="0.15" max="1" step="0.02" value="${p.rainfall}" />
      </div>

      <div class="slider-row">
        <div class="slider-header">
          <label for="sl-winter">Winter Severity</label>
          <span class="slider-readout" id="val-winter">${Math.round(p.winterSeverity * 100)}%</span>
        </div>
        <input id="sl-winter" class="${sliderClass}" type="range" min="0.1" max="1" step="0.02" value="${p.winterSeverity}" />
      </div>

      <div class="slider-row">
        <div class="slider-header">
          <label for="sl-resilience">Soil &amp; Forest Resilience</label>
          <span class="slider-readout" id="val-resilience">${Math.round(p.resourceResilience * 100)}%</span>
        </div>
        <input id="sl-resilience" class="${sliderClass}" type="range" min="0.1" max="1" step="0.02" value="${p.resourceResilience}" />
      </div>

      <div class="slider-row">
        <div class="slider-header">
          <label for="sl-plague">Plague / Crowding Friction</label>
          <span class="slider-readout" id="val-plague">${Math.round(p.plagueFriction * 100)}%</span>
        </div>
        <input id="sl-plague" class="${sliderClass}" type="range" min="0" max="1" step="0.02" value="${p.plagueFriction}" />
      </div>
    </div>

    <div class="section-card">
      <div class="section-title">1-Click A/B Parallel Experiments</div>
      <div class="exp-list">
        ${AB_EXPERIMENTS.map(
          (e) => `
          <button class="exp-btn" data-exp="${e.id}">
            <span class="exp-btn-name">${e.name}</span>
            <span class="exp-btn-desc">${e.description}</span>
          </button>`
        ).join('')}
      </div>
    </div>

    <div class="section-card">
      <div class="section-title">City Vitals (${targetKey === 'B' ? 'Universe B' : 'Universe A'})</div>
      <div class="kpi-grid">
        <div class="kpi-box"><div class="kpi-label">Population</div><div class="kpi-val">${m.population}</div></div>
        <div class="kpi-box"><div class="kpi-label">Wealth Gini</div><div class="kpi-val">${m.gini.toFixed(2)}</div></div>
        <div class="kpi-box"><div class="kpi-label">Mean Elev</div><div class="kpi-val">${m.meanElevation.toFixed(1)}m</div></div>
        <div class="kpi-box"><div class="kpi-label">Road Mileage</div><div class="kpi-val">${m.roadMileage.toFixed(1)}</div></div>
        <div class="kpi-box"><div class="kpi-label">Houses / Ruins</div><div class="kpi-val">${m.active} / ${m.ruins}</div></div>
        <div class="kpi-box"><div class="kpi-label">Forest Cover</div><div class="kpi-val">${Math.round(m.forestCover * 100)}%</div></div>
      </div>
    </div>
  `;

  const btnA = body.querySelector('#deck-btn-a');
  const btnB = body.querySelector('#deck-btn-b');
  if (btnA) btnA.addEventListener('click', () => { app.activeDeckTarget = 'A'; renderSidePanel(app); });
  if (btnB) btnB.addEventListener('click', () => { app.activeDeckTarget = 'B'; renderSidePanel(app); });

  body.querySelectorAll('.policy-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      world.params.taxPolicy = btn.dataset.policy;
      renderSidePanel(app);
    });
  });

  const bindSlider = (id, key, valId, fmt) => {
    const el = body.querySelector(`#${id}`);
    const out = body.querySelector(`#${valId}`);
    if (!el) return;
    syncSliderCSS(el);
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      world.params[key] = v;
      syncSliderCSS(el);
      if (out) out.textContent = fmt(v);
      el.setAttribute('aria-valuetext', fmt(v));
      if (key === 'seaLevelOffset' || key === 'floodAmplitude' || key === 'rainfall') {
        world.terrain.updateWaterAndClimate(world.params, world.tick);
      }
    });
  };

  bindSlider('sl-sea', 'seaLevelOffset', 'val-sea', (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}m`);
  bindSlider('sl-flood', 'floodAmplitude', 'val-flood', (v) => `${v.toFixed(2)}m`);
  bindSlider('sl-rain', 'rainfall', 'val-rain', (v) => `${Math.round(v * 100)}%`);
  bindSlider('sl-winter', 'winterSeverity', 'val-winter', (v) => `${Math.round(v * 100)}%`);
  bindSlider('sl-resilience', 'resourceResilience', 'val-resilience', (v) => `${Math.round(v * 100)}%`);
  bindSlider('sl-plague', 'plagueFriction', 'val-plague', (v) => `${Math.round(v * 100)}%`);

  body.querySelectorAll('.exp-btn').forEach((btn) => {
    btn.addEventListener('click', () => app.launchExperiment(btn.dataset.exp));
  });
}

function _renderDynastiesTab(body, app) {
  const wA = app.worldA;
  const wB = app.splitMode ? app.worldB : null;
  const rows = [];
  for (const [id, dyn] of wA.dynasties.dynasties) {
    const livA = wA.agents.filter((a) => a.alive && a.dynastyId === id);
    const wSumA = livA.reduce((s, a) => s + a.wealth, 0);
    const livBCount = wB ? wB.agents.filter((a) => a.alive && a.dynastyId === id).length : null;
    rows.push({ id, dyn, livA: livA.length, livB: livBCount, wealthA: Math.round(wSumA) });
  }
  rows.sort((a, b) => b.livA - a.livA || b.wealthA - a.wealthA);

  body.innerHTML = `
    <div class="section-card">
      <div class="section-title">
        <span>Valley Bloodlines (${rows.filter((r) => r.livA > 0).length} Living)</span>
        ${app.selectedDynastyId ? '<button class="btn btn-sm" id="btn-clear-dyn">Clear Pin</button>' : ''}
      </div>
      <div style="font-size:11px; color:var(--text-secondary);">
        Click any family — or click any house, villager, ruin, or gravestone on the map — to inspect portraits, households, and multi-century trees.
      </div>
      <div style="display:flex; flex-direction:column; gap:5px;">
        ${rows.map((r) => `
          <div class="dynasty-item ${app.selectedDynastyId === r.id ? 'selected' : ''}" data-dyn="${r.id}">
            <img class="portrait-frame" style="width:36px; height:40px;" src="${PORTRAIT_URIS[r.dyn.primaryVocation] || PORTRAIT_URIS.farmer}" alt="${r.dyn.primaryVocation}"/>
            <span class="crest-shield" style="background:${r.dyn.crestColor};"></span>
            <div class="dynasty-item-info">
              <div class="dynasty-item-name">
                <span>House ${r.dyn.surname}</span>
                <span style="font-family:var(--font-mono); font-size:11px;">
                  ${wB
                    ? `<span class="val-a">A:${r.livA}</span> / <span class="val-b">B:${r.livB}</span>`
                    : r.livA > 0 ? `${r.livA} living` : '<span style="color:var(--accent-danger);">Extinct</span>'}
                </span>
              </div>
              <div class="dynasty-item-sub">
                <span>${VOCATION_LABELS[r.dyn.primaryVocation] || r.dyn.primaryVocation}</span>
                <span>Wealth ${r.wealthA}</span>
              </div>
            </div>
          </div>`).join('')}
      </div>
    </div>
  `;

  const clearBtn = body.querySelector('#btn-clear-dyn');
  if (clearBtn) clearBtn.addEventListener('click', () => app.closeDossier());
  body.querySelectorAll('.dynasty-item').forEach((el) => {
    el.addEventListener('click', () => app.selectDynasty(parseInt(el.dataset.dyn, 10)));
  });
}

function _renderChronicleTab(body, app) {
  const entriesA = app.worldA.chronicle.slice(-40).reverse().map((e) => ({ ...e, univ: 'A' }));
  let all = entriesA;
  if (app.splitMode && app.worldB) {
    const entriesB = app.worldB.chronicle.slice(-40).reverse().map((e) => ({ ...e, univ: 'B' }));
    all = [...entriesA, ...entriesB].sort((a, b) => b.year - a.year).slice(0, 60);
  }

  body.innerHTML = `
    <div class="section-card">
      <div class="section-title">
        <span>${app.splitMode ? 'Dual-Timeline' : 'Historical'} Chronicle</span>
        <span style="font-family:var(--font-mono); font-size:10px;">${all.length} events</span>
      </div>
      <div style="display:flex; flex-direction:column; gap:5px;">
        ${all.map((e) => `
          <div class="chronicle-entry" data-x="${e.x}" data-y="${e.y}" data-dyn="${e.dynastyId || ''}">
            <span class="chronicle-year">Yr ${e.year.toFixed(0)}</span>
            ${app.splitMode ? `<span class="${e.univ === 'A' ? 'val-a' : 'val-b'}" style="margin-right:5px;">[${e.univ}]</span>` : ''}
            <span>${e.text}</span>
          </div>`).join('')}
      </div>
    </div>
  `;

  body.querySelectorAll('.chronicle-entry').forEach((el) => {
    el.addEventListener('click', () => {
      const x = parseFloat(el.dataset.x);
      const y = parseFloat(el.dataset.y);
      if (Number.isFinite(x) && Number.isFinite(y)) app.focusCameraOn(x, y, 3.6);
      if (el.dataset.dyn) app.selectDynasty(parseInt(el.dataset.dyn, 10));
    });
  });
}

/**
 * Unified Right-Hand Illustrated Dossier Drawer:
 * Supports 4 modes: 'household' | 'citizen' | 'dynasty' | 'district'
 */
export function renderDossier(app) {
  const panel = document.getElementById('dossier-panel');
  const header = document.getElementById('dossier-header');
  const body = document.getElementById('dossier-body');
  if (!panel || !header || !body) return;

  if (!app.dossierMode) {
    panel.classList.remove('open');
    return;
  }

  if (app.dossierMode === 'household' && app.selectedBuildingId) {
    _renderHouseholdDossier(app, panel, header, body);
  } else if (app.dossierMode === 'citizen' && app.selectedAgentId) {
    _renderCitizenDossier(app, panel, header, body);
  } else if (app.dossierMode === 'district' && app.districtBox) {
    _renderDistrictDossier(app, panel, header, body);
  } else if (app.selectedDynastyId) {
    _renderDynastyDossier(app, panel, header, body);
  } else {
    panel.classList.remove('open');
  }
}

function _renderHouseholdDossier(app, panel, header, body) {
  const w = app.inspectPane === 'B' && app.worldB ? app.worldB : app.worldA;
  const b = w.buildings.list.find((x) => x.id === app.selectedBuildingId);
  if (!b) {
    if (app.selectedDynastyId) {
      app.dossierMode = 'dynasty';
      _renderDynastyDossier(app, panel, header, body);
    } else {
      panel.classList.remove('open');
    }
    return;
  }

  panel.classList.add('open');
  const dyn = b.dynastyId ? w.dynasties.dynasties.get(b.dynastyId) : null;
  const spec = BUILDING_SPECS[b.type] || { name: b.type };
  const idx = w.terrain.idx(b.x, b.y);
  const elev = w.terrain.elevation[idx].toFixed(1);
  const lv = Math.round(w.landValue[idx] * 100);
  const risk = Math.round(w.terrain.floodRisk[idx] * 100);
  const wonderFallback = {
    lighthouse: SPRITE_URIS.citadel,
    abbey: SPRITE_URIS.manor,
    marketbell: SPRITE_URIS.aqueduct,
  };
  const spriteUri = b.state !== 'active'
    ? SPRITE_URIS.ruin
    : (SPRITE_URIS[b.type] || wonderFallback[b.type] || SPRITE_URIS.hut);
  const isBuildingWonder = typeof b.buildProgress === 'number' && b.buildProgress < 1;
  const buildPct = typeof b.buildProgress === 'number' ? Math.round(b.buildProgress * 100) : 100;

  // Find living residents tied to this homestead (by homeId or living within 3.2 units)
  const residents = w.agents.filter(
    (a) => a.alive && (a.homeId === b.id || Math.hypot(a.homeX - b.x, a.homeY - b.y) < 3.2)
  );

  header.innerHTML = `
    <div style="display:flex; gap:9px; align-items:center;">
      ${dyn ? `<span class="crest-shield" style="background:${dyn.crestColor}; width:20px; height:24px;"></span>` : ''}
      <div>
        <h2 class="dossier-name">${b.label}</h2>
        <div class="dossier-motto">${spec.name} · ${b.state === 'active' ? (isBuildingWonder ? `Under Construction (${buildPct}%) · Chartered Yr ${Math.floor(b.builtYear)}` : `${b.stories} Story · Est. Yr ${Math.floor(b.builtYear)}`) : b.state === 'sunken' ? `Sunken Ruin (Yr ${Math.floor(b.ruinedYear || 0)})` : `Overgrown Ruin (Yr ${Math.floor(b.ruinedYear || 0)})`}</div>
      </div>
    </div>
    <button class="btn btn-sm" id="btn-close-dossier" aria-label="Close">✕</button>
  `;
  header.querySelector('#btn-close-dossier').addEventListener('click', () => app.closeDossier());

  body.innerHTML = `
    <div class="hero-scene-card ${b.state === 'sunken' ? 'sunken' : ''}">
      <img class="hero-scene-img" src="${spriteUri}" alt="${b.label}"/>
      ${isBuildingWonder ? `
        <div style="width:100%; margin-top:4px;">
          <div style="display:flex; justify-content:space-between; font-size:10px; color:var(--brass-bright); margin-bottom:3px;">
            <span>Stone &amp; Timber Deliveries</span>
            <span style="font-family:var(--font-mono);">${buildPct}%</span>
          </div>
          <div class="stat-bar-track" style="height:6px;"><div class="stat-bar-fill" style="width:${buildPct}%; background:linear-gradient(90deg, #b88b3a, #f3d284);"></div></div>
        </div>` : ''}
      <div style="display:flex; gap:6px; flex-wrap:wrap; justify-content:center;">
        <button class="btn btn-sm active" id="btn-zoom-house">Zoom Into Landmark (6.5x)</button>
        <button class="btn btn-sm" id="btn-zoom-valley">Valley Overview</button>
        ${dyn ? `<button class="btn btn-sm" id="btn-open-dyn">House ${dyn.surname} Tree →</button>` : ''}
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-box"><div class="kpi-label">Elevation</div><div class="kpi-val">${elev}m</div></div>
      <div class="kpi-box"><div class="kpi-label">Land Value</div><div class="kpi-val">${lv}/100</div></div>
      <div class="kpi-box"><div class="kpi-label">Flood Risk</div><div class="kpi-val" style="color:${risk > 55 ? 'var(--accent-danger)' : 'var(--accent-emerald)'};">${risk}%</div></div>
      <div class="kpi-box"><div class="kpi-label">Residents</div><div class="kpi-val">${residents.length}</div></div>
    </div>

    <div class="section-card">
      <div class="section-title">
        <span>Household Residents &amp; Pantry</span>
        <span style="font-family:var(--font-mono); font-size:10px;">${residents.length} living</span>
      </div>
      ${residents.length === 0
        ? `<div style="font-size:12px; color:var(--text-muted);">${b.state === 'active' ? (isBuildingWonder ? 'Citizen ox-carts are actively hauling cut stone and timber up to raise this monument.' : spec.isWonder ? 'Civic landmark open to every citizen and guild caravan in the valley.' : 'No residents currently registered at this parcel.') : `Abandoned structure (${Math.round(b.ruinIntegrity * 100)}% quarriable stone remaining).`}</div>`
        : `<div style="display:flex; flex-direction:column; gap:7px;">
            ${residents.slice(0, 8).map((a) => `
              <div class="resident-row">
                <img class="portrait-frame" src="${PORTRAIT_URIS[a.vocation] || PORTRAIT_URIS.farmer}" alt="${a.vocation}"/>
                <div class="resident-info">
                  <div class="resident-name">${a.name} <span style="font-family:var(--font-mono); font-size:10px; color:var(--text-muted);">Age ${Math.floor(a.age)}</span></div>
                  <div class="resident-sub">${VOCATION_LABELS[a.vocation] || a.vocation} · Wealth ${Math.round(a.wealth)}</div>
                  <div style="font-size:10px; color:var(--brass-bright); margin-top:2px;">${describeErrand(a)}</div>
                  <div class="stat-bars">
                    <div class="stat-bar-wrap">
                      <div class="stat-bar-lbl"><span>Health</span><span>${Math.round(a.health * 100)}%</span></div>
                      <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.round(a.health * 100)}%; background:#6db862;"></div></div>
                    </div>
                    <div class="stat-bar-wrap">
                      <div class="stat-bar-lbl"><span>Food</span><span>${a.food.toFixed(0)}</span></div>
                      <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.min(100, Math.round(a.food * 10))}%; background:#e4b34c;"></div></div>
                    </div>
                    <div class="stat-bar-wrap">
                      <div class="stat-bar-lbl"><span>Fuel</span><span>${a.fuel.toFixed(0)}</span></div>
                      <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.min(100, Math.round(a.fuel * 14))}%; background:#d97648;"></div></div>
                    </div>
                  </div>
                </div>
                <div style="display:flex; flex-direction:column; gap:4px;">
                  <button class="btn btn-sm btn-follow-res" data-aid="${a.id}">Follow</button>
                  <button class="btn btn-sm btn-inspect-res" data-aid="${a.id}">Profile</button>
                </div>
              </div>`).join('')}
          </div>`}
    </div>
  `;

  body.querySelector('#btn-zoom-house').addEventListener('click', () => app.focusCameraOn(b.x, b.y, 6.5));
  body.querySelector('#btn-zoom-valley').addEventListener('click', () => app.resetValleyCamera());
  const dynBtn = body.querySelector('#btn-open-dyn');
  if (dynBtn && dyn) dynBtn.addEventListener('click', () => app.selectDynasty(dyn.id));

  body.querySelectorAll('.btn-follow-res').forEach((btn) => {
    btn.addEventListener('click', () => app.followCitizen(parseInt(btn.dataset.aid, 10)));
  });
  body.querySelectorAll('.btn-inspect-res').forEach((btn) => {
    btn.addEventListener('click', () => app.selectCitizen(parseInt(btn.dataset.aid, 10), app.inspectPane));
  });
}

function _renderCitizenDossier(app, panel, header, body) {
  const w = app.inspectPane === 'B' && app.worldB ? app.worldB : app.worldA;
  const a = w.agents.find((x) => x.id === app.selectedAgentId && x.alive);
  if (!a) {
    if (app.selectedDynastyId) {
      app.dossierMode = 'dynasty';
      _renderDynastyDossier(app, panel, header, body);
    } else {
      panel.classList.remove('open');
    }
    return;
  }

  panel.classList.add('open');
  const dyn = w.dynasties.dynasties.get(a.dynastyId);
  const rec = w.dynasties.people.get(a.id);
  const home = a.homeId ? w.buildings.list.find((b) => b.id === a.homeId) : null;
  const isFollowing = app.followAgentId === a.id;

  header.innerHTML = `
    <div style="display:flex; gap:10px; align-items:center;">
      <span class="crest-shield" style="background:${dyn ? dyn.crestColor : '#d5a24a'}; width:20px; height:24px;"></span>
      <div>
        <h2 class="dossier-name">${a.name}</h2>
        <div class="dossier-motto">${VOCATION_LABELS[a.vocation] || a.vocation} · Gen ${rec ? rec.generation : 1} of House ${dyn ? dyn.surname : ''}</div>
      </div>
    </div>
    <button class="btn btn-sm" id="btn-close-dossier" aria-label="Close">✕</button>
  `;
  header.querySelector('#btn-close-dossier').addEventListener('click', () => app.closeDossier());

  body.innerHTML = `
    <div class="section-card">
      <div style="display:flex; gap:12px; align-items:center;">
        <img class="portrait-frame-lg" src="${PORTRAIT_URIS[a.vocation] || PORTRAIT_URIS.farmer}" alt="${a.vocation}"/>
        <div style="flex:1; min-width:0;">
          <div style="font-size:12px; color:var(--brass-bright); font-weight:700;">${describeErrand(a)}</div>
          <div style="font-size:11px; color:var(--text-secondary); margin-top:4px;">
            Age ${Math.floor(a.age)} · ${a.married ? 'Married' : 'Unmarried'} · Mode: ${a.mode.toUpperCase()}
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
            <button class="btn btn-sm ${isFollowing ? 'active' : ''}" id="btn-follow-me">${isFollowing ? 'Following (6x)' : 'Follow Citizen (6x)'}</button>
            ${home ? `<button class="btn btn-sm" id="btn-visit-home">Zoom to Home</button>` : ''}
            ${dyn ? `<button class="btn btn-sm" id="btn-view-tree">Dynasty Tree →</button>` : ''}
          </div>
        </div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-box"><div class="kpi-label">Wealth</div><div class="kpi-val">${Math.round(a.wealth)}</div></div>
      <div class="kpi-box"><div class="kpi-label">Health</div><div class="kpi-val">${Math.round(a.health * 100)}%</div></div>
      <div class="kpi-box"><div class="kpi-label">Grain / Fish</div><div class="kpi-val">${a.food.toFixed(1)}</div></div>
      <div class="kpi-box"><div class="kpi-label">Timber / Fuel</div><div class="kpi-val">${a.fuel.toFixed(1)}</div></div>
    </div>

    <div class="section-card">
      <div class="section-title">Generational Family Tree (House ${dyn ? dyn.surname : ''})</div>
      <div class="tree-container scroller" id="family-tree-svg">${_buildFamilyTreeSVG(w, a.dynastyId, dyn ? dyn.crestColor : '#d5a24a')}</div>
    </div>
  `;

  body.querySelector('#btn-follow-me').addEventListener('click', () => {
    if (app.followAgentId === a.id) app.stopFollowing();
    else app.followCitizen(a.id);
  });
  const homeBtn = body.querySelector('#btn-visit-home');
  if (homeBtn && home) {
    homeBtn.addEventListener('click', () => app.selectBuilding(home.id, app.inspectPane, true));
  }
  const treeBtn = body.querySelector('#btn-view-tree');
  if (treeBtn && dyn) {
    treeBtn.addEventListener('click', () => app.selectDynasty(dyn.id));
  }
}

function _renderDistrictDossier(app, panel, header, body) {
  const w = app.inspectPane === 'B' && app.worldB ? app.worldB : app.worldA;
  const box = app.districtBox;
  panel.classList.add('open');

  const inBox = (x, y) => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
  const buildings = w.buildings.list.filter((b) => inBox(b.x, b.y));
  const activeBld = buildings.filter((b) => b.state === 'active');
  const ruins = buildings.filter((b) => b.state !== 'active');
  const people = w.agents.filter((a) => a.alive && inBox(a.x, a.y));

  // Count buildings by type & dynasties in this section
  const typeCounts = {};
  const dynCounts = {};
  for (const b of activeBld) {
    typeCounts[b.type] = (typeCounts[b.type] || 0) + 1;
    if (b.dynastyId) dynCounts[b.dynastyId] = (dynCounts[b.dynastyId] || 0) + 1;
  }

  // Average elevation, land value, max road tier inside box
  let elevSum = 0, lvSum = 0, maxTier = 0, cells = 0;
  for (let y = Math.max(1, Math.floor(box.y0)); y <= Math.min(126, Math.ceil(box.y1)); y++) {
    for (let x = Math.max(1, Math.floor(box.x0)); x <= Math.min(126, Math.ceil(box.x1)); x++) {
      const idx = w.terrain.idx(x, y);
      elevSum += w.terrain.elevation[idx];
      lvSum += w.landValue[idx];
      if (w.roads.roadTier[idx] > maxTier) maxTier = w.roads.roadTier[idx];
      cells++;
    }
  }
  const avgElev = cells > 0 ? (elevSum / cells).toFixed(1) : '0';
  const avgLv = cells > 0 ? Math.round((lvSum / cells) * 100) : 0;

  const topDyns = Object.entries(dynCounts).sort((a, b) => b[1] - a[1]).slice(0, 6);

  header.innerHTML = `
    <div>
      <h2 class="dossier-name">District Survey</h2>
      <div class="dossier-motto">Section (${Math.round(box.x0)},${Math.round(box.y0)}) → (${Math.round(box.x1)},${Math.round(box.y1)}) · ${ROAD_TIER_NAMES[maxTier]}</div>
    </div>
    <button class="btn btn-sm" id="btn-close-dossier" aria-label="Close">✕</button>
  `;
  header.querySelector('#btn-close-dossier').addEventListener('click', () => app.clearDistrictZoom());

  body.innerHTML = `
    <div style="display:flex; gap:6px;">
      <button class="btn btn-sm active" id="btn-refit-sec">Re-Center Section</button>
      <button class="btn btn-sm" id="btn-reset-sec">Zoom Out to Valley</button>
    </div>

    <div class="kpi-grid">
      <div class="kpi-box"><div class="kpi-label">Active Houses</div><div class="kpi-val">${activeBld.length}</div></div>
      <div class="kpi-box"><div class="kpi-label">Ruins</div><div class="kpi-val">${ruins.length}</div></div>
      <div class="kpi-box"><div class="kpi-label">Citizens Here</div><div class="kpi-val">${people.length}</div></div>
      <div class="kpi-box"><div class="kpi-label">Mean Elev / LV</div><div class="kpi-val">${avgElev}m · ${avgLv}</div></div>
    </div>

    <div class="section-card">
      <div class="section-title">Architecture in This Section</div>
      ${activeBld.length === 0
        ? '<div style="font-size:12px; color:var(--text-muted);">Unsettled wilderness or water in this section.</div>'
        : `<div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
            ${Object.entries(typeCounts).map(([t, c]) => `
              <div class="resident-row" style="padding:5px 7px;">
                <img class="tooltip-thumb" src="${SPRITE_URIS[t] || SPRITE_URIS.hut}" alt="${t}"/>
                <div>
                  <div style="font-weight:700; font-size:11px;">${BUILDING_SPECS[t]?.name || t}</div>
                  <div style="font-family:var(--font-mono); font-size:11px; color:var(--brass-bright);">${c} built</div>
                </div>
              </div>`).join('')}
          </div>`}
    </div>

    <div class="section-card">
      <div class="section-title">Households &amp; Inspectable Homes</div>
      <div style="display:flex; flex-direction:column; gap:5px;">
        ${activeBld.slice(0, 8).map((b) => `
          <button class="exp-btn btn-jump-home" data-bid="${b.id}" style="display:flex; align-items:center; gap:8px;">
            <img class="tooltip-thumb" style="width:34px; height:34px;" src="${SPRITE_URIS[b.type] || SPRITE_URIS.hut}" alt="${b.type}"/>
            <span>
              <span class="exp-btn-name">${b.label}</span>
              <span class="exp-btn-desc">${b.stories} story · Built Yr ${Math.floor(b.builtYear)} · Click to Zoom In</span>
            </span>
          </button>`).join('')}
      </div>
    </div>

    ${topDyns.length > 0 ? `
      <div class="section-card">
        <div class="section-title">Dominant Bloodlines Here</div>
        <div style="display:flex; flex-wrap:wrap; gap:5px;">
          ${topDyns.map(([did, cnt]) => {
            const d = w.dynasties.dynasties.get(parseInt(did, 10));
            return d ? `<button class="btn btn-sm btn-sec-dyn" data-dyn="${d.id}"><span style="width:8px;height:8px;border-radius:50%;background:${d.crestColor};display:inline-block;"></span> House ${d.surname} (${cnt})</button>` : '';
          }).join('')}
        </div>
      </div>` : ''}
  `;

  body.querySelector('#btn-refit-sec').addEventListener('click', () => app.fitCameraToDistrictBox(box));
  body.querySelector('#btn-reset-sec').addEventListener('click', () => app.clearDistrictZoom());
  body.querySelectorAll('.btn-jump-home').forEach((btn) => {
    btn.addEventListener('click', () => app.selectBuilding(parseInt(btn.dataset.bid, 10), app.inspectPane, true));
  });
  body.querySelectorAll('.btn-sec-dyn').forEach((btn) => {
    btn.addEventListener('click', () => app.selectDynasty(parseInt(btn.dataset.dyn, 10)));
  });
}

function _renderDynastyDossier(app, panel, header, body) {
  const dynId = app.selectedDynastyId;
  const dynA = app.worldA.dynasties.dynasties.get(dynId);
  const dynB = app.splitMode && app.worldB ? app.worldB.dynasties.dynasties.get(dynId) : null;
  const primaryDyn = dynA || dynB;
  if (!primaryDyn) {
    panel.classList.remove('open');
    return;
  }

  panel.classList.add('open');

  const summarize = (w, d) => {
    if (!w || !d) return null;
    const liv = w.agents.filter((a) => a.alive && a.dynastyId === dynId);
    const props = w.buildings.list.filter((b) => b.state === 'active' && b.dynastyId === dynId);
    const ruins = w.buildings.list.filter((b) => b.state !== 'active' && b.dynastyId === dynId);
    const graves = w.dynasties.gravestones.filter((g) => g.dynastyId === dynId);
    const wealth = Math.round(liv.reduce((s, a) => s + a.wealth, 0));
    const avgElev = liv.length
      ? (liv.reduce((s, a) => s + w.terrain.sample(w.terrain.elevation, a.homeX, a.homeY), 0) / liv.length).toFixed(1)
      : '—';
    return { d, liv, props, ruins, graves, wealth, avgElev };
  };

  const sumA = summarize(app.worldA, dynA);
  const sumB = app.splitMode && app.worldB ? summarize(app.worldB, dynB) : null;
  const portraitUri = PORTRAIT_URIS[primaryDyn.primaryVocation] || PORTRAIT_URIS.farmer;

  header.innerHTML = `
    <div style="display:flex; gap:10px; align-items:center;">
      <img class="portrait-frame" style="width:44px; height:50px;" src="${portraitUri}" alt="${primaryDyn.primaryVocation}"/>
      <div>
        <div style="display:flex; align-items:center; gap:6px;">
          <span class="crest-shield" style="background:${primaryDyn.crestColor}; width:14px; height:16px;"></span>
          <h2 class="dossier-name">House ${primaryDyn.surname}</h2>
        </div>
        <div class="dossier-motto">"${primaryDyn.motto}" · Est. Year ${Math.floor(primaryDyn.foundedYear)}</div>
      </div>
    </div>
    <button class="btn btn-sm" id="btn-close-dossier" aria-label="Close">✕</button>
  `;
  header.querySelector('#btn-close-dossier').addEventListener('click', () => app.closeDossier());

  const treeWorld = sumA && sumA.liv.length > 0 ? app.worldA : (app.worldB || app.worldA);
  const treeSvg = _buildFamilyTreeSVG(treeWorld, dynId, primaryDyn.crestColor);
  const wealthSvg = _buildWealthArcSVG(dynA, dynB);

  body.innerHTML = `
    ${sumB ? `
      <div class="section-card">
        <div class="section-title">Cross-Universe Bloodline Fate</div>
        <div class="compare-split">
          <div class="compare-col col-a">
            <div style="font-weight:700; color:var(--accent-a); font-size:11px; margin-bottom:4px;">UNIVERSE A</div>
            <div style="font-family:var(--font-mono); font-size:12px;">
              ${sumA.liv.length > 0 ? `${sumA.liv.length} Living` : `<span style="color:var(--accent-danger);">Extinct Yr ${Math.floor(sumA.d.extinctYear || 0)}</span>`}
            </div>
            <div style="font-size:11px; color:var(--text-secondary); margin-top:3px;">${VOCATION_LABELS[sumA.d.primaryVocation] || sumA.d.primaryVocation}</div>
            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">Wealth ${sumA.wealth} · Elev ${sumA.avgElev}m</div>
            <div style="font-size:11px; color:var(--text-muted);">${sumA.props.length} homes · ${sumA.ruins.length} ruins · ${sumA.graves.length} graves</div>
          </div>
          <div class="compare-col col-b">
            <div style="font-weight:700; color:var(--accent-b); font-size:11px; margin-bottom:4px;">UNIVERSE B</div>
            <div style="font-family:var(--font-mono); font-size:12px;">
              ${sumB.liv.length > 0 ? `${sumB.liv.length} Living` : `<span style="color:var(--accent-danger);">Extinct Yr ${Math.floor(sumB.d.extinctYear || 0)}</span>`}
            </div>
            <div style="font-size:11px; color:var(--text-secondary); margin-top:3px;">${VOCATION_LABELS[sumB.d.primaryVocation] || sumB.d.primaryVocation}</div>
            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">Wealth ${sumB.wealth} · Elev ${sumB.avgElev}m</div>
            <div style="font-size:11px; color:var(--text-muted);">${sumB.props.length} homes · ${sumB.ruins.length} ruins · ${sumB.graves.length} graves</div>
          </div>
        </div>
      </div>
    ` : `
      <div class="kpi-grid">
        <div class="kpi-box"><div class="kpi-label">Living Kin</div><div class="kpi-val">${sumA.liv.length}</div></div>
        <div class="kpi-box"><div class="kpi-label">House Wealth</div><div class="kpi-val">${sumA.wealth}</div></div>
        <div class="kpi-box"><div class="kpi-label">Vocation</div><div class="kpi-val" style="font-size:12px;">${VOCATION_LABELS[sumA.d.primaryVocation] || sumA.d.primaryVocation}</div></div>
        <div class="kpi-box"><div class="kpi-label">Mean Elev</div><div class="kpi-val">${sumA.avgElev}m</div></div>
      </div>
    `}

    <div class="section-card">
      <div class="section-title">
        <span>Generational Family Tree</span>
        <span style="font-family:var(--font-mono); font-size:10px;">${treeWorld.dynasties.getDynastyMembers(dynId).length} recorded</span>
      </div>
      <div class="tree-container scroller" id="family-tree-svg">${treeSvg}</div>
    </div>

    <div class="section-card">
      <div class="section-title">
        <span>Multi-Century Wealth Arc</span>
        <span style="font-size:10px; color:var(--text-muted);">${sumB ? 'Teal: A · Amber: B' : 'Total House Wealth'}</span>
      </div>
      ${wealthSvg}
    </div>

    <div class="section-card">
      <div class="section-title">Ancestral Homes &amp; Ruins (Click to Zoom In)</div>
      <div style="display:flex; flex-direction:column; gap:5px;">
        ${sumA.props.slice(0, 6).map((b) => `
          <button class="exp-btn btn-zoom-ancestral" data-bid="${b.id}" style="display:flex; align-items:center; gap:8px;">
            <img class="tooltip-thumb" style="width:34px; height:34px;" src="${SPRITE_URIS[b.type] || SPRITE_URIS.hut}" alt="${b.type}"/>
            <span>
              <span class="exp-btn-name">${BUILDING_SPECS[b.type]?.name || b.type} (${b.stories} story)</span>
              <span class="exp-btn-desc">Built Yr ${Math.floor(b.builtYear)} · Zoom into Household →</span>
            </span>
          </button>`).join('')}
        ${sumA.ruins.slice(0, 3).map((b) => `
          <button class="exp-btn btn-zoom-ancestral" data-bid="${b.id}" style="display:flex; align-items:center; gap:8px; opacity:0.8;">
            <img class="tooltip-thumb" style="width:34px; height:34px;" src="${SPRITE_URIS.ruin}" alt="ruin"/>
            <span>
              <span class="exp-btn-name">${b.state === 'sunken' ? 'Sunken Flood Ruin' : 'Overgrown Ruin'}</span>
              <span class="exp-btn-desc">Fell Yr ${Math.floor(b.ruinedYear || 0)} · Inspect Site →</span>
            </span>
          </button>`).join('')}
      </div>
    </div>

    <div class="section-card">
      <div class="section-title">Dynasty Chronicle</div>
      <div style="display:flex; flex-direction:column; gap:5px;">
        ${(dynA ? dynA.events : []).slice(-12).reverse().map((ev) => `
          <div class="chronicle-entry" data-x="${ev.x}" data-y="${ev.y}">
            <span class="chronicle-year">Yr ${Math.floor(ev.year)}</span>
            <span>${ev.text}</span>
          </div>`).join('')}
      </div>
    </div>
  `;

  body.querySelectorAll('.btn-zoom-ancestral').forEach((btn) => {
    btn.addEventListener('click', () => app.selectBuilding(parseInt(btn.dataset.bid, 10), 'A', true));
  });
  body.querySelectorAll('.chronicle-entry').forEach((el) => {
    el.addEventListener('click', () => {
      const x = parseFloat(el.dataset.x);
      const y = parseFloat(el.dataset.y);
      if (Number.isFinite(x) && Number.isFinite(y)) app.focusCameraOn(x, y, 4.2);
    });
  });
}

function _buildFamilyTreeSVG(world, dynId, crestColor) {
  const allMembers = world.dynasties.getDynastyMembers(dynId);
  if (allMembers.length === 0) return '<div style="font-size:11px; color:var(--text-muted);">No records yet.</div>';

  const byGen = new Map();
  for (const m of allMembers) {
    if (!byGen.has(m.generation)) byGen.set(m.generation, []);
    byGen.get(m.generation).push(m);
  }
  const gens = Array.from(byGen.keys()).sort((a, b) => a - b);
  const shownGens = gens.length <= 6 ? gens : [gens[0], ...gens.slice(-5)];

  const nodePos = new Map();
  const rowH = 44;
  const colW = 74;
  let maxCols = 1;

  shownGens.forEach((g, rIdx) => {
    const arr = byGen.get(g).slice(0, 7);
    if (arr.length > maxCols) maxCols = arr.length;
    arr.forEach((m, cIdx) => {
      nodePos.set(m.id, { m, x: 34 + cIdx * colW, y: 24 + rIdx * rowH });
    });
  });

  const svgW = Math.max(290, maxCols * colW + 40);
  const svgH = shownGens.length * rowH + 18;

  const edges = [];
  for (const [id, pos] of nodePos) {
    const m = pos.m;
    for (const pId of [m.parentA, m.parentB]) {
      if (pId && nodePos.has(pId)) {
        const pPos = nodePos.get(pId);
        edges.push(
          `<path d="M ${pPos.x} ${pPos.y + 10} C ${pPos.x} ${(pPos.y + pos.y) / 2}, ${pos.x} ${(pPos.y + pos.y) / 2}, ${pos.x} ${pos.y - 10}" fill="none" stroke="rgba(232,202,140,0.36)" stroke-width="1.3"/>`
        );
      }
    }
  }

  const nodes = [];
  for (const [id, pos] of nodePos) {
    const m = pos.m;
    const alive = m.deathYear === null;
    const fill = alive ? crestColor : 'rgba(62, 50, 38, 0.92)';
    const stroke = alive ? '#faecc8' : 'rgba(180, 160, 130, 0.45)';
    const yearsStr = alive ? `b.${Math.floor(m.birthYear)}` : `${Math.floor(m.birthYear)}–${Math.floor(m.deathYear)}`;
    nodes.push(`
      <g>
        <rect x="${pos.x - 31}" y="${pos.y - 11}" width="62" height="24" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="1.1"/>
        <text x="${pos.x}" y="${pos.y - 1}" text-anchor="middle" fill="#fbf3e2" font-size="9" font-weight="700" font-family="system-ui">${m.firstName}</text>
        <text x="${pos.x}" y="${pos.y + 9}" text-anchor="middle" fill="rgba(250,240,220,0.85)" font-size="8" font-family="monospace">G${m.generation} · ${yearsStr}</text>
      </g>
    `);
  }

  return `<svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">${edges.join('')}${nodes.join('')}</svg>`;
}

function _buildWealthArcSVG(dynA, dynB) {
  const hA = dynA ? dynA.history : [];
  const hB = dynB ? dynB.history : [];
  if (hA.length < 2 && hB.length < 2) {
    return '<div style="font-size:11px; color:var(--text-muted);">Accumulating 5-year census history...</div>';
  }
  const allVals = [...hA.map((p) => p.wealth), ...hB.map((p) => p.wealth), 10];
  const maxW = Math.max(...allVals);
  const w = 310;
  const h = 68;
  const toPoly = (arr) =>
    arr.length < 2 ? '' : arr.map((pt, i) => `${(6 + (i / (arr.length - 1)) * (w - 12)).toFixed(1)},${(h - 8 - (pt.wealth / maxW) * (h - 18)).toFixed(1)}`).join(' ');

  return `
    <svg width="100%" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block; background:rgba(20,15,10,0.75); border-radius:6px; border:1px solid var(--border-brass);">
      ${hA.length >= 2 ? `<polyline fill="none" stroke="#53b8aa" stroke-width="2" points="${toPoly(hA)}"/>` : ''}
      ${hB.length >= 2 ? `<polyline fill="none" stroke="#e27e4c" stroke-width="2" points="${toPoly(hB)}"/>` : ''}
      <text x="8" y="13" fill="#b4a07d" font-size="9" font-family="monospace">Peak: ${Math.round(maxW)}</text>
    </svg>
  `;
}

export function updateLiveHUD(app) {
  const wA = app.worldA;
  const wB = app.worldB;
  const seasonIdx = Math.floor(((wA.tick % TICKS_PER_YEAR) / TICKS_PER_YEAR) * 4) % 4;

  const yrEl = document.getElementById('clock-year');
  const seEl = document.getElementById('clock-season');
  if (yrEl) yrEl.textContent = `Year ${wA.year.toFixed(1)}`;
  if (seEl) seEl.textContent = SEASONS[seasonIdx];

  const mA = wA.computeMetrics();
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('led-pop', mA.population);
  setTxt('led-bld', mA.active);
  setTxt('led-dyn', mA.livingDynasties);
  setTxt('led-brg', `${mA.bridges}/${mA.piers}`);
  setTxt('led-gini', mA.gini.toFixed(2));
  setTxt('meta-a', `Pop ${mA.population} · ${mA.livingDynasties} Dyn · Gini ${mA.gini.toFixed(2)} · ${wA.params.taxPolicy}`);

  if (app.splitMode && wB) {
    const mB = wB.computeMetrics();
    setTxt('meta-b', `Pop ${mB.population} · ${mB.livingDynasties} Dyn · Gini ${mB.gini.toFixed(2)} · ${wB.params.taxPolicy}`);

    const fk = wB.forkYear !== null ? wB.forkYear.toFixed(0) : '0';
    setTxt('divergence-title', `Parallel Divergence (Forked Yr ${fk} → +${Math.max(0, wA.year - (wB.forkYear || 0)).toFixed(0)} yrs)`);

    const grid = document.getElementById('divergence-grid');
    if (grid) {
      const specs = [
        { key: 'population', label: 'Population', fmt: (v) => `${Math.round(v)}` },
        { key: 'gini', label: 'Wealth Gini', fmt: (v) => v.toFixed(2) },
        { key: 'meanElevation', label: 'Mean Elev', fmt: (v) => `${v.toFixed(1)}m` },
        { key: 'roadMileage', label: 'Road Mi', fmt: (v) => v.toFixed(0) },
        { key: 'forestCover', label: 'Forest %', fmt: (v) => `${Math.round(v * 100)}%` },
      ];
      grid.innerHTML = specs.map((sp) => {
        const histA = wA.telemetry.slice(-36).map((t) => t[sp.key]);
        const histB = wB.telemetry.slice(-36).map((t) => t[sp.key]);
        histA.push(mA[sp.key]);
        histB.push(mB[sp.key]);
        return `
          <div class="spark-card">
            <div class="spark-label">${sp.label}</div>
            <div class="spark-vals">
              <span class="val-a">${sp.fmt(mA[sp.key])}</span>
              <span class="val-b">${sp.fmt(mB[sp.key])}</span>
            </div>
            ${_buildMiniSparkline(histA, histB)}
          </div>`;
      }).join('');
    }
  }
}

function _buildMiniSparkline(arrA, arrB) {
  const all = [...arrA, ...arrB];
  const minV = Math.min(...all);
  const maxV = Math.max(...all, minV + 0.001);
  const w = 110;
  const h = 24;
  const pts = (arr) =>
    arr.map((v, i) => `${(arr.length > 1 ? (i / (arr.length - 1)) * w : w).toFixed(1)},${(h - 3 - ((v - minV) / (maxV - minV)) * (h - 6)).toFixed(1)}`).join(' ');
  return `
    <svg class="spark-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
      <polyline fill="none" stroke="#53b8aa" stroke-width="1.7" points="${pts(arrA)}"/>
      <polyline fill="none" stroke="#e27e4c" stroke-width="1.7" points="${pts(arrB)}"/>
    </svg>
  `;
}

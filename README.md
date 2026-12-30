# Organic Polis

**An autonomous, zero-grid, desire-path living city terrarium** where curved road networks, districts, bridges, harbors, skylines, family dynasties, and overgrown ruins emerge purely from citizen footsteps, watershed physics, and micro-economics — featuring **Multi-Century Bloodline Tracking** and a **Split-Screen "Parallel Universe" Mode** to fork any living city in time and watch both the skyline and individual family destinies diverge side by side.

> **Zero-build static app:** Open [`docs/index.html`](docs/index.html) directly in any modern browser (or enable GitHub Pages on `/docs`).

---

## Core Architecture

```
organic-polis/
├── sim/                    # Pure deterministic, 100% serializable ES simulation core (Node + Browser)
│   ├── rng.js              # Mulberry32 deterministic PRNG & 2D gradient fBM noise
│   ├── terrain.js          # Hydraulic droplet erosion, D8 river flow accumulation, forests, stone/iron & tides
│   ├── roads.js            # Continuous desire-path wear, vegetation regrowth, 5 road tiers, auto bridges & piers
│   ├── buildings.js        # Zero-grid parcel placement (road/contour aligned), dynamic upgrades, ruins & stone quarrying
│   ├── dynasty.js          # Multi-century bloodlines, crest colors, generational trees, inheritance & gravestones
│   ├── agents.js           # Autonomous supply-chain households, slope/mud/water/road A* pathfinding & demographics
│   ├── engine.js           # World integrator, instant deep-clone clone() / serialize() & 5 A/B experiment presets
│   └── index.js            # Barrel exports
├── calibration/            # Multi-core 500-year headless Monte Carlo verification suite
│   ├── test_determinism.js # Seed determinism, deep-clone equivalence, zero-grid angle & flood-ruin tests
│   ├── run_calibration.js  # Parallel 500-year Monte Carlo runner across 3 watersheds × 5 A/B regime pairs
│   └── worker.js           # Worker thread runner
├── src/                    # Interactive 60fps 2.5D web terrarium studio
│   ├── renderer.js         # High-DPI 2.5D orbit/tilt/pan/zoom Canvas diorama, seasons, day-night & 6 X-Ray lenses
│   ├── ui.js               # Variable decks, Split-Screen Divergence HUD sparklines, Dynasty Dossier & Family Tree SVG
│   ├── app.js              # Single & dual-universe 60fps loop with Camera Lock synchronization
│   └── styles.css          # Editorial cartographic UI & accessible custom range controls
├── scripts/
│   └── build_bundle.mjs    # Zero-dependency bundler producing self-contained docs/index.html
├── docs/
│   └── index.html          # Zero-build static interactive web studio (ready for GitHub Pages)
└── CALIBRATION_LOG.md      # Quantitative 500-year Monte Carlo stability & 5-pair A/B divergence report
```

---

## Key Emergent Mechanics

### 1. True Zero-Grid Emergent Urbanism
- **Procedural Watersheds**: Multi-octave ridges sculpted by 2,200 hydraulic erosion droplets and D8 drainage flow accumulation produce sinuous river valleys, fertile alluvial floodplains, timber-clad flanks, rocky stone/iron ridges, and a coastal estuary.
- **Desire-Path Road Erosion**: Every footstep and merchant cart bilinearly wears down vegetation (`Trampled Grass -> Dirt Path -> Gravel Lane -> Cobblestone Street -> Grand Paved Avenue`). Unused trails regrow organically. High-traffic river fords automatically spawn **Wooden Footbridges -> Stone Arch Bridges**, and active estuary shores spawn **Harbor Piers**.
- **Contour- & Street-Aligned Architecture**: Buildings settle in continuous `(x, y)` coordinates with continuous orientation angles derived from the local structure tensor of worn paths or hillside elevation contours — never an artificial square grid.
- **Ruin Weathering & Quarrying**: Flooded or abandoned structures weather into sunken or ivy-overgrown ruins retaining their founding family name, and future generations of masons quarry their stone for hillside rebuilding.

### 2. Multi-Century Dynasty & Bloodline Tracker
- Sixteen founding families (and occasional pioneer arrivals) carry persistent surnames, heraldic crest colors, mottos, life cycles (birth, cross-dynasty marriage, aging, inheritance, death, and memorial gravestones), and evolving vocations (*Fisherfolk, Farmers, Woodcutters, Millers, Masons, Blacksmiths, Guild Merchants, Landowners*).
- Clicking **any citizen, house, workshop, ruin, or gravestone** opens their **Dynasty Dossier** displaying an interactive multi-generation SVG Family Tree, Multi-Century Wealth Arc, highlighted Ancestral Map Pins across the valley, and a clickable Dynasty Chronicle.

### 3. Split-Screen "Parallel Universe" Timeline Forking
- Click **Fork Parallel Timeline (Split-Screen)** at any year to instantaneously deep-clone the entire world state (including every citizen ID, dynasty tree, terrain float array, road wear field, and PRNG state) into **Universe A (Baseline)** and **Universe B (Counterfactual)**.
- **Camera Lock** keeps pan, orbit, tilt, and zoom synchronized across both viewports.
- **Cross-Universe Bloodline Comparison** highlights the exact same family surname across BOTH maps and compares their surviving kin, wealth, elevation, active homes, and ruins side by side.
- **Live Divergence HUD** streams real-time dual-line sparklines (Population, Wealth Gini, Mean Elevation, Road Mileage, Forest Cover) with one-click **Promote A / Promote B** back to full-screen.

---

## Live Butterfly-Effect Regimes & 500-Year Calibration

All feedback loops were calibrated across **3 independent watersheds × 500 simulated years × 5 A/B parallel forks** (~14,100 simulated years). Full quantitative tables, Cohen's *d* effect sizes, and named bloodline divergence spotlights are logged in [`CALIBRATION_LOG.md`](CALIBRATION_LOG.md).

### Reproducing Verification & Build Locally

```bash
# Run seed determinism, deep-clone equivalence & zero-grid architecture tests
npm test

# Run the full parallel 500-year Monte Carlo calibration & regenerate CALIBRATION_LOG.md
npm run calibrate

# Rebuild the self-contained static studio in docs/index.html
npm run build
```

---

## Controls & Shortcuts

- **Left-drag**: Pan camera (`Camera Lock: ON` syncs both viewports in Split-Screen)
- **Right-drag** or **Shift + drag** (or **`Q` / `E`** keys): Orbit 3D camera yaw & tilt pitch
- **Mouse wheel**: Smooth zoom
- **Click** any citizen, building, ruin, or gravestone: Inspect their **Dynasty Dossier** & ancestral pins
- **`Space`**: Play / Pause simulation (1x strolling pace up to 50x century time-lapse)

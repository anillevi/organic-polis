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
│   ├── assets.js           # 28 bundled painterly WebP building, tree, villager, cart, boat & portrait sprites
│   ├── audio.js            # Zero-dependency Web Audio procedural soundscape (zoom-reactive surf, hearth, anvil, bells)
│   ├── renderer.js         # High-DPI 2.5D diorama with Semantic Zoom LOD, Focus Dimming, Curtain Wipe & living atmosphere
│   ├── ui.js               # Cinema-first wood-and-brass GUI, Household/Citizen/District/Dynasty Dossiers & Vignettes
│   ├── app.js              # 60fps single-, split-screen & Curtain Wipe loop with World-Touch Implements & Follow-Cam
│   └── styles.css          # Warm parchment-and-brass UI & accessible custom range controls
├── scripts/
│   ├── extract_sprites.py  # Transparent WebP sprite/portrait sheet extractor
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
- **Contour- & Street-Aligned Architecture**: Buildings settle in continuous `(x, y)` coordinates with continuous orientation angles derived from the local structure tensor of worn paths or hillside elevation contours — never an artificial square grid — with breathable meadow corridors between neighborhoods.
- **Ruin Weathering & Quarrying**: Flooded or abandoned structures weather into sunken or ivy-overgrown ruins retaining their founding family name, and future generations of masons quarry their stone for hillside rebuilding.

### 2. Multi-Century Dynasty & Bloodline Tracker & Close-Up Inspection
- Sixteen founding families (and occasional pioneer arrivals) carry persistent surnames, heraldic crest colors, mottos, life cycles (birth, cross-dynasty marriage, aging, inheritance, death, and memorial gravestones), and evolving vocations (*Fisherfolk, Farmers, Woodcutters, Millers, Masons, Blacksmiths, Guild Merchants, Landowners*).
- **Household Close-Up (6.5×), Citizen Follow-Cam & District Box-Zoom**: Click any homestead, monument, ruin, or walking villager to inspect their illustrated dossier, pantry & wealth stats, follow them through town at street level, or drag a **Zoom Section** marquee over any neighborhood to survey its households and resident dynasties.
- Clicking any family crest opens their **Dynasty Dossier** with an interactive multi-generation SVG Family Tree, Multi-Century Wealth Arc, highlighted Ancestral Map Pins across the valley, and a clickable Dynasty Chronicle.

### 3. Cinema-First Living Diorama & Tactile World-Touch Implements
- **Unobstructed Cinema-First Canvas + Semantic Zoom LOD**: Opens with Decrees collapsed (~95% unobstructed sunlit valley) and a single slim wood-and-brass bar. At macro zoom, the valley reads as clean neighborhoods, ribbons of road, drifting cloud shadows, and circling coastal gulls; zooming in smoothly blooms full-body villagers, ox-carts, lanterns, gravestones, and Focus Dimming.
- **Tactile World-Touch Implements**: Intervene organically without breaking the zero-grid simulation — hang a **Crossroads Market Bell** to bend desire paths into a bustling square, charter a **Coastal Great Lighthouse** (with a sweeping volumetric twilight beacon) or **Hilltop Stone Abbey** physically raised stone-by-stone by citizen ox-carts, **Seed an Ancient Grove**, or **Raise a Stone Causeway** across shallow marshes.
- **Zoom-Reactive Procedural Soundscape**: Toggle **Sound: ON** for zero-dependency Web Audio ambience that crossfades smoothly from ocean surf and valley breeze at overview zoom into warm hearth crackle, distant blacksmith anvil clinks, and coastal gulls at street level, with bronze bell chimes on placement.
- **Human-Scale Story Vignettes**: Milestone breakthroughs (new Stone Arch Bridges, rising Monuments, Hill Citadels, washed-out crossings) surface poetic clickable bottom-left story cards that swoop the camera directly to the unfolding scene.

### 4. Split-Screen & Draggable Curtain Wipe "Parallel Universe" Mode
- Click **Parallel Fork** at any year to instantaneously deep-clone the entire world state (including every citizen ID, dynasty tree, terrain float array, road wear field, and PRNG state) into **Universe A (Baseline)** and **Universe B (Counterfactual)**.
- **Draggable Curtain Wipe & Side-by-Side Toggle**: Compare both timelines side by side with **Camera Lock**, or switch to **Curtain Wipe** to drag a vertical brass curtain directly across the exact same live 60fps canvas pixels — wiping seamlessly between a thriving baseline harbor and its sunken counterfactual ruins.
- **Cross-Universe Bloodline Comparison & Live Divergence HUD**: Highlight any family surname across BOTH timelines simultaneously and monitor real-time dual-line sparklines (Population, Wealth Gini, Mean Elevation, Road Mileage, Forest Cover) with one-click **Promote A / Promote B**.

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

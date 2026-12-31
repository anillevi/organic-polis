/**
 * Autonomous Household & Merchant Agent Engine
 *
 * Citizens pursue survival and wealth across interconnected supply chains:
 * - Grain & Fish (food), Timber & Charcoal (fuel), Stone & Iron (tools/masonry), Market Trade
 * - Zero-allocation slope-, mud-, water-, and desire-path-aware A* routing
 * - Life cycles: aging, marriages/mergers, births, inheritance, flood evacuation, plague risk
 */

export const TICKS_PER_YEAR = 24;

// Pre-allocated coarse-grid (64x64) A* scratch buffers (zero GC per path)
const COARSE = 64;
const COARSE_N = COARSE * COARSE;

class PathFinder {
  constructor() {
    this.gScore = new Float32Array(COARSE_N);
    this.fScore = new Float32Array(COARSE_N);
    this.parent = new Int32Array(COARSE_N);
    this.closed = new Uint32Array(COARSE_N);
    this.opened = new Uint32Array(COARSE_N);
    this.heap = new Int32Array(COARSE_N);
    this.stamp = 1;
  }

  /**
   * Computes a terrain-, slope-, mud-, water-, bridge-, and desire-path-aware route
   * from continuous (sx, sy) to (tx, ty), returning an array of continuous [x, y] waypoints.
   */
  findPath(terrain, roads, sx, sy, tx, ty, isBoat = false, maxNodes = 145) {
    const csx = Math.max(0, Math.min(COARSE - 1, (sx * 0.5) | 0));
    const csy = Math.max(0, Math.min(COARSE - 1, (sy * 0.5) | 0));
    const ctx = Math.max(0, Math.min(COARSE - 1, (tx * 0.5) | 0));
    const cty = Math.max(0, Math.min(COARSE - 1, (ty * 0.5) | 0));

    if (csx === ctx && csy === cty) {
      return [[tx, ty]];
    }

    this.stamp++;
    if (this.stamp >= 0xfffffff0) {
      this.closed.fill(0);
      this.opened.fill(0);
      this.stamp = 1;
    }
    const stamp = this.stamp;

    const startIdx = csy * COARSE + csx;
    const goalIdx = cty * COARSE + ctx;

    const sdx = Math.abs(ctx - csx);
    const sdy = Math.abs(cty - csy);
    const initDist = sdx > sdy ? sdx + 0.414 * sdy : sdy + 0.414 * sdx;

    this.gScore[startIdx] = 0;
    this.fScore[startIdx] = initDist * 0.72;
    this.parent[startIdx] = -1;
    this.opened[startIdx] = stamp;

    let heapSize = 0;
    const heap = this.heap;
    const fScore = this.fScore;

    const push = (node) => {
      let i = heapSize++;
      heap[i] = node;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (fScore[heap[p]] <= fScore[heap[i]]) break;
        const tmp = heap[p];
        heap[p] = heap[i];
        heap[i] = tmp;
        i = p;
      }
    };

    const pop = () => {
      const top = heap[0];
      const last = heap[--heapSize];
      if (heapSize > 0) {
        heap[0] = last;
        let i = 0;
        while (true) {
          const l = (i << 1) + 1;
          const r = l + 1;
          let smallest = i;
          if (l < heapSize && fScore[heap[l]] < fScore[heap[smallest]]) smallest = l;
          if (r < heapSize && fScore[heap[r]] < fScore[heap[smallest]]) smallest = r;
          if (smallest === i) break;
          const tmp = heap[i];
          heap[i] = heap[smallest];
          heap[smallest] = tmp;
          i = smallest;
        }
      }
      return top;
    };

    push(startIdx);

    const dirs = [
      [-1, 0, 1.0], [1, 0, 1.0], [0, -1, 1.0], [0, 1, 1.0],
      [-1, -1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [1, 1, 1.414],
    ];

    let expanded = 0;
    let bestNode = startIdx;
    let bestDist = initDist;
    const s = terrain.size;
    const elevArr = terrain.elevation;
    const wdArr = terrain.waterDepth;
    const slpArr = terrain.slope;
    const mudArr = terrain.mud;
    const tierArr = roads ? roads.roadTier : null;
    const bridgeMask = roads ? roads.bridgeMask : null;

    while (heapSize > 0 && expanded < maxNodes) {
      const curr = pop();
      if (curr === goalIdx) {
        bestNode = curr;
        break;
      }
      if (this.closed[curr] === stamp) continue;
      this.closed[curr] = stamp;
      expanded++;

      const cx = curr % COARSE;
      const cy = (curr / COARSE) | 0;
      const gdx = Math.abs(ctx - cx);
      const gdy = Math.abs(cty - cy);
      const dGoal = gdx > gdy ? gdx + 0.414 * gdy : gdy + 0.414 * gdx;
      if (dGoal < bestDist) {
        bestDist = dGoal;
        bestNode = curr;
      }

      const baseG = this.gScore[curr];
      const currElev = elevArr[(cy << 1) * s + (cx << 1)];

      for (let d = 0; d < 8; d++) {
        const nx = cx + dirs[d][0];
        const ny = cy + dirs[d][1];
        if (nx < 1 || ny < 1 || nx >= COARSE - 1 || ny >= COARSE - 1) continue;
        const ni = ny * COARSE + nx;
        if (this.closed[ni] === stamp) continue;

        const gx = nx << 1;
        const gy = ny << 1;
        const ti = gy * s + gx;
        const wd = wdArr[ti];
        const slp = slpArr[ti];
        const mud = mudArr[ti];
        const dh = Math.abs(elevArr[ti] - currElev);

        let stepCost = 1.0;
        if (isBoat) {
          stepCost = wd < 0.08 ? 18.0 : 0.55;
        } else {
          const hasBridge = bridgeMask !== null && bridgeMask[ti] > 0;
          if (wd > 0.06 && !hasBridge) {
            stepCost = wd > 0.85 ? 28.0 : 4.2 + wd * 8.0;
          } else {
            stepCost = 1.0 + slp * slp * 4.8 + dh * 0.45 + mud * 1.15;
            if (hasBridge) {
              stepCost = 0.42;
            } else if (tierArr !== null) {
              const tier = tierArr[ti];
              if (tier >= 5) stepCost *= 0.24;
              else if (tier === 4) stepCost *= 0.34;
              else if (tier === 3) stepCost *= 0.48;
              else if (tier === 2) stepCost *= 0.66;
              else if (tier === 1) stepCost *= 0.84;
            }
          }
        }

        const tentativeG = baseG + dirs[d][2] * stepCost;
        if (this.opened[ni] !== stamp || tentativeG < this.gScore[ni]) {
          this.parent[ni] = curr;
          this.gScore[ni] = tentativeG;
          const hdx = Math.abs(ctx - nx);
          const hdy = Math.abs(cty - ny);
          const h = hdx > hdy ? hdx + 0.414 * hdy : hdy + 0.414 * hdx;
          this.fScore[ni] = tentativeG + h * 0.72;
          this.opened[ni] = stamp;
          push(ni);
        }
      }
    }

    // Reconstruct path (subsampled smoothly to continuous coords)
    const rev = [];
    let cur = bestNode;
    let guard = 0;
    while (cur !== -1 && cur !== startIdx && guard++ < 180) {
      const rx = (cur % COARSE) * 2 + 1.0;
      const ry = ((cur / COARSE) | 0) * 2 + 1.0;
      rev.push([rx, ry]);
      cur = this.parent[cur];
    }
    rev.reverse();
    if (rev.length === 0 || Math.hypot(rev[rev.length - 1][0] - tx, rev[rev.length - 1][1] - ty) > 2.0) {
      rev.push([tx, ty]);
    } else {
      rev[rev.length - 1] = [tx, ty];
    }
    return rev;
  }
}

export const sharedPathFinder = new PathFinder();

export function createAgentState({
  id,
  dynastyId,
  name,
  age,
  sex,
  vocation,
  x,
  y,
  wealth = 35,
  homeId = null,
  workplaceId = null,
}) {
  return {
    id,
    dynastyId,
    name,
    age,
    sex,
    vocation,
    x,
    y,
    prevX: x,
    prevY: y,
    homeX: x,
    homeY: y,
    homeId,
    workplaceId,
    wealth,
    food: 12,
    fuel: 8,
    timber: 2,
    stone: 1,
    tools: 1,
    health: 1.0,
    alive: true,
    married: false,
    spouseId: null,
    childrenCount: 0,
    fertilityCooldown: 0,
    // Movement state
    targetX: x,
    targetY: y,
    waypoints: [],
    tripType: 'idle', // 'gather' | 'market' | 'commute' | 'migrate' | 'quarry' | 'idle'
    mode: 'foot',     // 'foot' | 'cart' | 'boat'
    waitTicks: 0,
  };
}

/**
 * Picks a vocation suited to local terrain/resources and current city economy.
 */
export function chooseVocationForLocation(terrain, x, y, params, rng, cityMarket) {
  const s = terrain.size;
  const xi = Math.max(2, Math.min(s - 3, x | 0));
  const yi = Math.max(2, Math.min(s - 3, y | 0));
  const i = yi * s + xi;

  let nearCoast = false;
  let nearRiver = false;
  let localForest = 0;
  let localStone = 0;
  let localIron = 0;
  let localFert = 0;

  for (let dy = -4; dy <= 4; dy += 2) {
    for (let dx = -4; dx <= 4; dx += 2) {
      const ni = Math.max(0, Math.min(s - 1, yi + dy)) * s + Math.max(0, Math.min(s - 1, xi + dx));
      if (terrain.elevation[ni] <= terrain.effectiveSeaLevel + 0.5 && terrain.waterDepth[ni] > 0.4) nearCoast = true;
      if (terrain.riverDepth[ni] > 0.35) nearRiver = true;
      localForest += terrain.forest[ni];
      localStone += terrain.stone[ni];
      localIron += terrain.iron[ni];
      localFert += terrain.fertility[ni];
    }
  }

  const prices = cityMarket || { food: 1, fuel: 1, stone: 1, tools: 1 };
  const weights = [
    { item: 'farmer', weight: (0.8 + localFert * 0.45) * prices.food * (0.4 + params.rainfall) },
    { item: 'fisher', weight: (nearCoast ? 3.5 : nearRiver ? 1.8 : 0.25) * prices.food * (params.taxPolicy === 'mercantile' ? 1.45 : 1.0) },
    { item: 'woodcutter', weight: (0.3 + localForest * 0.5) * prices.fuel * (0.7 + params.winterSeverity * 0.8) },
    { item: 'miller', weight: (nearRiver ? 2.1 : 0.35) * prices.food * 0.9 },
    { item: 'mason', weight: (0.35 + localStone * 0.6) * prices.stone },
    { item: 'smith', weight: (0.2 + localIron * 0.8 + localStone * 0.2) * prices.tools },
    { item: 'merchant', weight: (params.taxPolicy === 'mercantile' ? 2.8 : params.taxPolicy === 'georgist' ? 1.8 : 0.9) * (nearCoast || nearRiver ? 1.4 : 0.8) },
    { item: 'landowner', weight: params.taxPolicy === 'feudal' ? 1.9 : params.taxPolicy === 'georgist' ? 0.2 : 0.55 },
  ];

  return rng.weightedPick(weights);
}

/**
 * Finds a dry, fertile, non-steep resettlement spot (used when floods, deforestation, or crowding push pioneers).
 */
export function findSafeSite(terrain, rng, preferHighGround = false, nearPoint = null) {
  const s = terrain.size;
  let bestX = terrain.valleyCenter.x;
  let bestY = terrain.valleyCenter.y;
  let bestScore = -1e9;

  for (let tries = 0; tries < 48; tries++) {
    let cx, cy;
    if (nearPoint && tries < 28) {
      const ang = rng.range(0, Math.PI * 2);
      const rad = rng.range(4, 24);
      cx = nearPoint.x + Math.cos(ang) * rad;
      cy = nearPoint.y + Math.sin(ang) * rad;
    } else {
      cx = rng.range(10, s - 10);
      cy = rng.range(10, s - 12);
    }
    if (!terrain.inBounds(cx, cy)) continue;
    const i = terrain.idx(cx, cy);
    if (terrain.waterDepth[i] > 0.05) continue;
    const elev = terrain.elevation[i];
    const slp = terrain.slope[i];
    const risk = terrain.floodRisk[i];
    const fert = terrain.fertility[i];
    const forest = terrain.forest[i];

    let score = fert * 3.5 + forest * 1.4 - slp * 5.2 - risk * (preferHighGround ? 9.5 : 4.5);
    if (preferHighGround) {
      score += Math.min(12, elev) * 0.45;
    } else {
      // Mid-low valley preference (near water & trade)
      score += Math.max(0, 1 - Math.abs(elev - 5.0) / 10.0) * 2.5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestX = cx;
      bestY = cy;
    }
  }
  return { x: bestX, y: bestY };
}

/**
 * Steps one tick of movement, resource gathering, market exchange, and wear deposition for all living agents.
 */
export function stepAgentsMovementAndEconomy(world) {
  const { terrain, roads, buildings, agents, rng, params, market, year } = world;
  const s = terrain.size;
  const seasonIdx = Math.floor(((world.tick % TICKS_PER_YEAR) / TICKS_PER_YEAR) * 4); // 0:Spr, 1:Sum, 2:Aut, 3:Win
  const isWinter = seasonIdx === 3;
  const harvestMult = isWinter
    ? Math.max(0.2, 0.55 - params.winterSeverity * 0.4)
    : seasonIdx === 2
      ? 1.35
      : 1.0;
  const droughtMult = Math.max(0.22, Math.min(1.35, 0.3 + params.rainfall * 1.25));

  // Track aggregate supply & demand to adjust organic market prices
  let foodProd = 0;
  let fuelProd = 0;
  let stoneProd = 0;
  let toolProd = 0;
  const livingCount = world.livingCount || 1;

  // Locate primary market / trade anchor (central hub or river mouth pier)
  const marketAnchor = buildings && buildings.getMarketCenter ? buildings.getMarketCenter() : terrain.valleyCenter;

  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a.alive) continue;

    a.prevX = a.x;
    a.prevY = a.y;

    const homeIdx = terrain.idx(a.homeX, a.homeY);

    // 1. Check if homestead is currently flooded -> emergency uphill migration!
    if (terrain.waterDepth[homeIdx] > 0.16) {
      const safe = findSafeSite(terrain, rng, true, { x: a.homeX, y: a.homeY });
      a.homeX = safe.x;
      a.homeY = safe.y;
      a.homeId = null;
      a.tripType = 'migrate';
      a.mode = 'foot';
      a.waypoints = sharedPathFinder.findPath(terrain, roads, a.x, a.y, safe.x, safe.y, false, 200);
      a.wealth = Math.max(5, a.wealth * 0.72); // flood loss
      const dyn = world.dynasties.dynasties.get(a.dynastyId);
      if (dyn) {
        dyn.relocations++;
        if (dyn.relocations <= 6 || rng.next() < 0.2) {
          world.dynasties.addEvent(
            a.dynastyId,
            year,
            'relocation',
            `${a.name} fled rising waters toward higher ground (${Math.round(terrain.sample(terrain.elevation, safe.x, safe.y))}m)`,
            safe.x,
            safe.y
          );
        }
      }
      const p = world.dynasties.people.get(a.id);
      if (p) {
        p.homesteadX = safe.x;
        p.homesteadY = safe.y;
      }
    }

    // 2. Advance along waypoints (or pick a new trip)
    if (a.waypoints.length === 0) {
      if (a.waitTicks > 0) {
        a.waitTicks--;
      } else {
        _assignNextTrip(a, world, marketAnchor);
      }
    }

    if (a.waypoints.length > 0) {
      // Speed depends on terrain slope, mud, water, and desire-path road tier
      const ci = terrain.idx(a.x, a.y);
      const slp = terrain.slope[ci];
      const mud = terrain.mud[ci];
      const wd = terrain.waterDepth[ci];
      const tier = roads ? roads.roadTier[ci] : 0;
      const onBridge = roads && roads.hasBridgeNear(a.x, a.y);

      let speed = a.mode === 'boat' ? 3.2 : a.mode === 'cart' ? 2.6 : 2.1;
      if (a.mode !== 'boat') {
        if (onBridge) {
          speed *= 1.35;
        } else if (wd > 0.1) {
          speed *= 0.42;
        } else {
          const roadBoost = [1.0, 1.15, 1.35, 1.6, 1.9, 2.25][tier] || 1.0;
          speed = (speed * roadBoost) / (1.0 + slp * 1.1 + mud * 0.45);
        }
      }

      let rem = Math.max(0.55, Math.min(4.8, speed));
      while (rem > 0 && a.waypoints.length > 0) {
        const wp = a.waypoints[0];
        const dx = wp[0] - a.x;
        const dy = wp[1] - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= rem) {
          const nx = wp[0];
          const ny = wp[1];
          if (roads && a.mode !== 'boat') {
            roads.depositTraffic(a.x, a.y, nx, ny, a.mode === 'cart' ? 2.4 : 1.0, a.wealth);
          }
          a.x = nx;
          a.y = ny;
          a.waypoints.shift();
          rem -= dist;
        } else {
          const ratio = rem / dist;
          const nx = a.x + dx * ratio;
          const ny = a.y + dy * ratio;
          if (roads && a.mode !== 'boat') {
            roads.depositTraffic(a.x, a.y, nx, ny, a.mode === 'cart' ? 2.4 : 1.0, a.wealth);
          }
          a.x = nx;
          a.y = ny;
          rem = 0;
        }
      }

      // Arrived at destination! Perform production / trade
      if (a.waypoints.length === 0) {
        const res = _resolveTripArrival(a, world, harvestMult, droughtMult, marketAnchor);
        foodProd += res.food;
        fuelProd += res.fuel;
        stoneProd += res.stone;
        toolProd += res.tools;
        a.waitTicks = rng.int(1, 3);
      }
    }

    // 3. Household upkeep: food & fuel consumption + tax policy redistribution
    const foodNeed = 0.62;
    const fuelNeed = 0.34 * (isWinter ? 1.0 + params.winterSeverity * 1.45 : 0.65);

    // Buy deficits from local market if wealthy enough
    if (a.food < foodNeed && a.wealth > market.food * 1.2) {
      const buy = Math.min(3.5, a.wealth / Math.max(0.5, market.food * 1.5));
      a.food += buy;
      a.wealth -= buy * market.food * 1.1;
    }
    if (a.fuel < fuelNeed && a.wealth > market.fuel * 1.2) {
      const buy = Math.min(2.5, a.wealth / Math.max(0.5, market.fuel * 1.5));
      a.fuel += buy;
      a.wealth -= buy * market.fuel * 1.1;
    }

    a.food = Math.max(0, a.food - foodNeed);
    a.fuel = Math.max(0, a.fuel - fuelNeed);

    // Sell surplus stocks at market price
    if (a.food > 8) {
      const sold = (a.food - 6) * 0.5;
      a.food -= sold;
      a.wealth += sold * market.food;
    }
    if (a.fuel > 7) {
      const sold = (a.fuel - 5) * 0.5;
      a.fuel -= sold;
      a.wealth += sold * market.fuel;
    }

    // Policy & Rent Mechanics (Physically distinct incentives!)
    const landVal = world.landValue ? world.landValue[homeIdx] : 0.3;
    if (params.taxPolicy === 'georgist') {
      // Georgist LVT: progressive land-value & idle-estate levy recycled into equal citizen dividend
      const lvt = landVal * (a.vocation === 'landowner' ? 2.8 : 0.9) + a.wealth * 0.011;
      const dividend = 1.45;
      a.wealth = Math.max(0, a.wealth - lvt + dividend);
      // Landowners gradually shift into productive urban guilds under Georgist LVT
      if (a.vocation === 'landowner' && rng.next() < 0.012) {
        a.vocation = 'merchant';
      }
    } else if (params.taxPolicy === 'feudal') {
      // Feudal rent extraction: commoners pay rent; hereditary aristocratic dynasties (top houses) hold estates
      const isNobleHouse = a.dynastyId <= 4;
      if (a.vocation === 'landowner') {
        a.wealth = Math.max(0, a.wealth + 3.6 + landVal * 5.0 - a.wealth * 0.005);
      } else {
        const rent = 0.85 + landVal * 1.9 + a.wealth * 0.0065;
        a.wealth = Math.max(0, a.wealth - rent);
        // Only hereditary noble houses or extraordinary fortunes buy feudal titles
        if ((isNobleHouse && a.wealth > 55 && rng.next() < 0.03) || (a.wealth > 260 && rng.next() < 0.008)) {
          a.vocation = 'landowner';
        }
      }
    } else {
      // Free-port mercantile: low land tax, brisk maritime & merchant guild trade surplus
      const upkeep = 0.2 + a.wealth * 0.0045;
      a.wealth = Math.max(0, a.wealth - upkeep);
      if (a.vocation === 'merchant' || a.vocation === 'fisher') {
        a.wealth += 2.1 + landVal * 1.35;
      }
    }

    // Health update based on nutrition, heating, crowding & plague friction
    const starved = a.food <= 0.05;
    const frozen = a.fuel <= 0.05 && isWinter && params.winterSeverity > 0.35;
    const crowd = world.crowding ? world.crowding[homeIdx] : 0;
    const sanitation = world.sanitation ? world.sanitation[homeIdx] : 0;
    const plagueRisk = Math.max(0, (crowd - 0.35 - sanitation * 0.7) * params.plagueFriction);

    if (starved || frozen) {
      a.health = Math.max(0.05, a.health - (starved ? 0.08 : 0.05));
    } else {
      a.health = Math.min(1.0, a.health + 0.04);
    }
    if (plagueRisk > 0.12 && rng.next() < plagueRisk * 0.08) {
      a.health = Math.max(0.02, a.health - 0.28);
    }

    // Clamp wealth to prevent numeric overflow or NaN
    if (!Number.isFinite(a.wealth)) a.wealth = 10;
    a.wealth = Math.max(0, Math.min(50000, a.wealth));
  }

  // Update organic market prices smoothly (bounded in [0.6, 3.8])
  const targetFood = Math.max(0.6, Math.min(3.5, (livingCount * 0.7) / Math.max(1, foodProd + livingCount * 0.35)));
  const targetFuel = Math.max(0.6, Math.min(3.5, (livingCount * 0.45 * (0.7 + params.winterSeverity)) / Math.max(1, fuelProd + livingCount * 0.25)));
  const targetStone = Math.max(0.7, Math.min(3.5, (livingCount * 0.2) / Math.max(1, stoneProd + livingCount * 0.12)));
  const targetTools = Math.max(0.8, Math.min(3.8, (livingCount * 0.18) / Math.max(1, toolProd + livingCount * 0.1)));

  market.food = market.food * 0.88 + targetFood * 0.12;
  market.fuel = market.fuel * 0.88 + targetFuel * 0.12;
  market.stone = market.stone * 0.88 + targetStone * 0.12;
  market.tools = market.tools * 0.88 + targetTools * 0.12;
}

function _assignNextTrip(a, world, marketAnchor) {
  const { terrain, roads, buildings, rng } = world;
  const s = terrain.size;
  const distHome = Math.hypot(a.x - a.homeX, a.y - a.homeY);

  // If far from home, return home first
  if (distHome > 6.5 && a.tripType !== 'commute') {
    a.tripType = 'commute';
    a.mode = a.vocation === 'merchant' || a.vocation === 'mason' || a.wealth > 90 ? 'cart' : 'foot';
    a.targetX = a.homeX;
    a.targetY = a.homeY;
    a.waypoints = sharedPathFinder.findPath(terrain, roads, a.x, a.y, a.homeX, a.homeY, false, 200);
    return;
  }

  // 1) If a Great Monument (Lighthouse / Abbey) is under construction, masons/woodcutters/merchants haul stone & timber there!
  const buildSite = buildings && buildings.getActiveConstructionSite ? buildings.getActiveConstructionSite() : null;
  if (
    buildSite &&
    (a.vocation === 'mason' || a.vocation === 'woodcutter' || a.vocation === 'merchant' || a.vocation === 'farmer') &&
    rng.next() < 0.36
  ) {
    a.tripType = 'build';
    a.mode = 'cart';
    a.targetX = buildSite.x;
    a.targetY = buildSite.y;
    a.waypoints = sharedPathFinder.findPath(terrain, roads, a.x, a.y, buildSite.x, buildSite.y, false, 160);
    return;
  }

  // 2) Placed Market Bells & Completed Lighthouses organically attract trade caravans and bend desire paths!
  const attractors = buildings && buildings.getTradeAttractors ? buildings.getTradeAttractors() : [];
  let tradeGoal = marketAnchor;
  if (attractors.length > 0 && rng.next() < 0.62) {
    tradeGoal = rng.pick(attractors);
  }

  let tx = tradeGoal.x + rng.range(-5, 5);
  let ty = tradeGoal.y + rng.range(-5, 5);
  let mode = 'foot';
  let tripType = 'gather';

  if (a.vocation === 'merchant') {
    tripType = 'market';
    if (attractors.length > 0 && rng.next() < 0.5) {
      const att = rng.pick(attractors);
      tx = att.x + rng.range(-2, 2);
      ty = att.y + rng.range(-2, 2);
      mode = 'cart';
    } else if (roads && roads.piers.length > 0 && rng.next() < 0.45) {
      const pier = rng.pick(roads.piers);
      tx = pier.x;
      ty = pier.y;
      mode = rng.next() < 0.35 ? 'boat' : 'cart';
    } else if (buildings && buildings.list.length > 3 && rng.next() < 0.65) {
      const b = rng.pick(buildings.list);
      tx = b.x;
      ty = b.y;
      mode = 'cart';
    } else {
      mode = 'cart';
    }
  } else if (a.vocation === 'fisher') {
    // Head to nearest pier or coastal estuary / river bank
    if (roads && roads.piers.length > 0 && rng.next() < 0.6) {
      const pier = rng.pick(roads.piers);
      tx = pier.x + rng.range(-1.5, 1.5);
      ty = pier.y + rng.range(-1.5, 1.5);
      mode = rng.next() < 0.4 ? 'boat' : 'foot';
    } else {
      const pt = _searchResourceCell(terrain, rng, a.homeX, a.homeY, 24, (i) =>
        terrain.waterDepth[i] < 0.08 && (terrain.floodRisk[i] > 0.35 || terrain.flowAccum[i] > 30) ? 1.0 : 0
      );
      tx = pt.x;
      ty = pt.y;
    }
  } else if (a.vocation === 'woodcutter') {
    const pt = _searchResourceCell(terrain, rng, a.homeX, a.homeY, 28, (i) =>
      terrain.waterDepth[i] < 0.05 ? terrain.forest[i] : 0
    );
    tx = pt.x;
    ty = pt.y;
    mode = a.wealth > 60 ? 'cart' : 'foot';
  } else if (a.vocation === 'farmer') {
    if (rng.next() < 0.28) {
      tripType = 'market';
      mode = 'cart';
    } else {
      const pt = _searchResourceCell(terrain, rng, a.homeX, a.homeY, 20, (i) =>
        terrain.waterDepth[i] < 0.05 ? terrain.fertility[i] * (1 - terrain.slope[i]) : 0
      );
      tx = pt.x;
      ty = pt.y;
    }
  } else if (a.vocation === 'mason' || a.vocation === 'smith') {
    // Masons prefer salvaging nearby ruins if available!
    const ruin = buildings && buildings.findNearestRuin ? buildings.findNearestRuin(a.homeX, a.homeY, 28) : null;
    if (a.vocation === 'mason' && ruin && rng.next() < 0.55) {
      tx = ruin.x;
      ty = ruin.y;
      tripType = 'quarry';
      mode = 'cart';
    } else {
      const pt = _searchResourceCell(terrain, rng, a.homeX, a.homeY, 32, (i) =>
        terrain.waterDepth[i] < 0.05 ? (a.vocation === 'smith' ? terrain.iron[i] + terrain.stone[i] * 0.3 : terrain.stone[i]) : 0
      );
      tx = pt.x;
      ty = pt.y;
      mode = 'cart';
    }
  } else if (a.vocation === 'miller') {
    if (rng.next() < 0.45) {
      tripType = 'market';
      mode = 'cart';
    } else {
      const pt = _searchResourceCell(terrain, rng, a.homeX, a.homeY, 22, (i) =>
        terrain.waterDepth[i] < 0.08 && terrain.flowAccum[i] > 20 ? terrain.fertility[i] + 0.5 : 0
      );
      tx = pt.x;
      ty = pt.y;
    }
  } else {
    // Landowner visits market / estate perimeter
    tripType = 'market';
    mode = 'cart';
  }

  tx = Math.max(3, Math.min(s - 4, tx));
  ty = Math.max(3, Math.min(s - 4, ty));
  a.tripType = tripType;
  a.mode = mode;
  a.targetX = tx;
  a.targetY = ty;
  a.waypoints = sharedPathFinder.findPath(terrain, roads, a.x, a.y, tx, ty, mode === 'boat', 220);
}

function _searchResourceCell(terrain, rng, ox, oy, radius, scoreFn) {
  const s = terrain.size;
  let bestX = ox;
  let bestY = oy;
  let bestScore = 0.01;

  for (let t = 0; t < 20; t++) {
    const ang = rng.range(0, Math.PI * 2);
    const r = rng.range(2.5, radius);
    const cx = Math.max(3, Math.min(s - 4, ox + Math.cos(ang) * r));
    const cy = Math.max(3, Math.min(s - 4, oy + Math.sin(ang) * r));
    const idx = terrain.idx(cx, cy);
    const sc = scoreFn(idx) - r * 0.008;
    if (sc > bestScore) {
      bestScore = sc;
      bestX = cx;
      bestY = cy;
    }
  }
  return { x: bestX, y: bestY };
}

function _resolveTripArrival(a, world, harvestMult, droughtMult, marketAnchor) {
  const { terrain, buildings, params, market, rng } = world;
  const idx = terrain.idx(a.x, a.y);
  const toolBonus = 1.0 + Math.min(0.6, a.tools * 0.25);
  let food = 0;
  let fuel = 0;
  let stone = 0;
  let tools = 0;

  if (a.tripType === 'build' && buildings && buildings.contributeToMonument) {
    if (buildings.contributeToMonument(a.x, a.y, 0.045, world)) {
      a.wealth += 4.2;
      if (world.landValue) world.landValue[idx] = Math.min(1.0, world.landValue[idx] + 0.04);
    }
    return { food: 0, fuel: 0, stone: 0.4, tools: 0 };
  }

  if (a.tripType === 'quarry' && buildings && buildings.quarryRuinNear) {
    const salvaged = buildings.quarryRuinNear(a.x, a.y, 4.5);
    if (salvaged > 0) {
      stone = salvaged * 2.2;
      a.stone += stone;
      a.wealth += stone * market.stone * 2.1;
      return { food, fuel, stone, tools };
    }
  }

  if (a.tripType === 'market') {
    const distCenter = Math.hypot(a.x - marketAnchor.x, a.y - marketAnchor.y);
    const tradeBonus = distCenter < 18 ? 1.35 : 1.0;
    const profit = (a.vocation === 'merchant' ? 4.8 : 2.3) * tradeBonus * (params.taxPolicy === 'mercantile' ? 1.35 : 1.0);
    a.wealth += profit;
    a.food += 1.4;
    a.fuel += 0.8;
    // Register land value boost where trade happens
    if (world.landValue) {
      world.landValue[idx] = Math.min(1.0, world.landValue[idx] + 0.035);
    }
    return { food: 0.6, fuel: 0.3, stone: 0, tools: 0 };
  }

  switch (a.vocation) {
    case 'farmer': {
      const fert = terrain.fertility[idx];
      food = (1.6 + fert * 3.8) * harvestMult * droughtMult * toolBonus;
      a.food += food;
      a.wealth += food * market.food * 0.55;
      // Intensive farming slowly depletes soil if resourceResilience is low
      if (params.resourceResilience < 0.55) {
        terrain.fertility[idx] = Math.max(0.05, terrain.fertility[idx] - 0.025 * (0.7 - params.resourceResilience));
      }
      break;
    }
    case 'fisher': {
      const waterBonus = terrain.floodRisk[idx] > 0.25 || terrain.flowAccum[idx] > 25 ? 1.4 : 0.7;
      food = 2.6 * waterBonus * (0.75 + params.rainfall * 0.4) * toolBonus;
      a.food += food;
      a.wealth += food * market.food * 0.6;
      break;
    }
    case 'woodcutter': {
      const avail = terrain.forest[idx];
      if (avail > 0.06) {
        const cut = Math.min(avail, 0.14 + (1 - params.resourceResilience) * 0.1);
        terrain.forest[idx] = Math.max(0, avail - cut);
        fuel = (1.5 + cut * 18) * toolBonus;
        a.fuel += fuel;
        a.timber += cut * 8;
        a.wealth += fuel * market.fuel * 0.75;
      } else {
        // Deforested! Pioneer must migrate or switch vocation
        a.wealth += 0.4;
        if (rng.next() < 0.25) {
          const safe = findSafeSite(terrain, rng, false, null);
          a.homeX = safe.x;
          a.homeY = safe.y;
          a.vocation = chooseVocationForLocation(terrain, safe.x, safe.y, params, rng, market);
        }
      }
      break;
    }
    case 'miller': {
      food = 2.8 * harvestMult * toolBonus;
      a.food += food;
      a.wealth += 3.1 * market.food;
      break;
    }
    case 'mason': {
      const st = terrain.stone[idx];
      stone = (0.7 + st * 2.5) * toolBonus;
      a.stone += stone;
      a.wealth += stone * market.stone * 1.45;
      break;
    }
    case 'smith': {
      const ir = terrain.iron[idx];
      tools = (0.5 + ir * 2.0) * toolBonus;
      a.tools = Math.min(3.5, a.tools + 0.35);
      a.wealth += tools * market.tools * 2.1;
      break;
    }
    default: {
      a.wealth += 2.2;
      a.food += 1.2;
      break;
    }
  }

  return { food, fuel, stone, tools };
}

/**
 * Steps demographic life cycles (aging, marriages, births, deaths, inheritance, burials) once per tick.
 * Calibrated with logistic carrying-capacity feedback to remain dynamically vibrant across 500+ years.
 */
export function stepDemographics(world) {
  const { agents, dynasties, terrain, buildings, rng, params, year } = world;
  const dtYears = 1 / TICKS_PER_YEAR;
  const living = agents.filter((a) => a.alive);
  const pop = living.length;

  // Build O(1) lookup maps for living agents & dynasty headcounts
  const agentById = new Map();
  const dynCounts = new Map();
  for (let i = 0; i < living.length; i++) {
    const a = living[i];
    agentById.set(a.id, a);
    dynCounts.set(a.dynastyId, (dynCounts.get(a.dynastyId) || 0) + 1);
  }

  // Dynamic carrying capacity reflects housing, rainfall, winter harshness, sea rise, and policy
  const activeBuildings = buildings ? buildings.getActiveCount() : 20;
  const targetCap = Math.max(
    75,
    Math.min(
      245,
      Math.round(
        78 +
          activeBuildings * 0.72 +
          params.rainfall * 48 -
          params.winterSeverity * 26 -
          params.plagueFriction * 28 +
          (params.taxPolicy === 'georgist' ? 22 : params.taxPolicy === 'mercantile' ? 18 : -14) -
          Math.max(0, params.seaLevelOffset) * 9
      )
    )
  );
  const popPressure = pop / targetCap;

  const newAgents = [];
  const singles = [];

  for (let i = 0; i < living.length; i++) {
    const a = living[i];
    a.age += dtYears;
    if (a.fertilityCooldown > 0) a.fertilityCooldown--;

    // Mortality hazard (Gompertz aging + nutrition/heating + crowding plague)
    let deathProb = 0.00022;
    if (a.age > 52) {
      deathProb += Math.pow((a.age - 52) / 25, 2.35) * 0.034;
    }
    if (a.age > 84) deathProb += 0.25;
    if (a.health < 0.42) {
      deathProb += (0.42 - a.health) * 0.075;
    }
    const crowd = world.crowding ? world.crowding[terrain.idx(a.x, a.y)] : 0;
    const sanit = world.sanitation ? world.sanitation[terrain.idx(a.x, a.y)] : 0;
    const excessCrowd = Math.max(0, crowd - 0.26 - sanit * 0.6);
    if (excessCrowd > 0) {
      deathProb += excessCrowd * params.plagueFriction * 0.028;
    }

    if (rng.next() < deathProb) {
      let cause = 'old age';
      if (a.age < 55) {
        if (excessCrowd * params.plagueFriction > 0.1) cause = 'plague';
        else if (a.food < 0.25) cause = 'famine';
        else if (a.fuel < 0.2 && params.winterSeverity > 0.55) cause = 'winter frost';
        else if (terrain.waterDepth[terrain.idx(a.x, a.y)] > 0.3) cause = 'flood';
        else cause = 'fever';
      }
      _handleDeathAndInheritance(a, world, cause, agentById);
      continue;
    }

    if (!a.married && a.age >= 19 && a.age <= 48) {
      singles.push(a);
    }

    // Birth check with smooth logistic damping around targetCap
    if (
      a.married &&
      a.sex === 'F' &&
      a.age >= 20 &&
      a.age <= 43 &&
      a.fertilityCooldown <= 0 &&
      a.childrenCount < 4 &&
      pop + newAgents.length < 285
    ) {
      const prosperityBoost = a.wealth > 55 ? 1.22 : a.wealth > 22 ? 1.0 : 0.62;
      const densityFactor = Math.max(0.03, 1.32 - popPressure * 1.15);
      const resilienceBoost = pop < 60 ? 2.1 : pop < 90 ? 1.3 : 1.0;
      const birthProb = 0.011 * prosperityBoost * densityFactor * resilienceBoost * (0.55 + a.health * 0.55);

      if (rng.next() < birthProb) {
        const spouse = agentById.get(a.spouseId) || null;
        // Balanced dynasty surname inheritance: preserves rarer historic bloodlines against monopolistic sweep
        let childDynastyId = a.dynastyId;
        if (spouse && spouse.dynastyId !== a.dynastyId) {
          const cntA = dynCounts.get(a.dynastyId) || 1;
          const cntB = dynCounts.get(spouse.dynastyId) || 1;
          if (cntB <= 4 && cntA > 6) {
            childDynastyId = spouse.dynastyId;
          } else if (cntA <= 4 && cntB > 6) {
            childDynastyId = a.dynastyId;
          } else {
            const pSpouse = 0.5 + (cntA - cntB) * 0.02;
            childDynastyId = rng.next() < Math.max(0.25, Math.min(0.75, pSpouse)) ? spouse.dynastyId : a.dynastyId;
          }
        }
        dynCounts.set(childDynastyId, (dynCounts.get(childDynastyId) || 0) + 1);

        const parentRec = dynasties.people.get(a.id);
        const spouseRec = spouse ? dynasties.people.get(spouse.id) : null;
        const gen = Math.max(parentRec ? parentRec.generation : 1, spouseRec ? spouseRec.generation : 1) + 1;

        // Child learns family vocation (higher dynastic rigidity in Feudal, higher mobility in Georgist/Mercantile)
        const vocInheritProb = params.taxPolicy === 'feudal' ? 0.78 : 0.56;
        const childVoc =
          rng.next() < vocInheritProb
            ? a.vocation
            : chooseVocationForLocation(terrain, a.homeX, a.homeY, params, rng, world.market);

        const spawnX = Math.max(3, Math.min(terrain.size - 4, a.homeX + rng.range(-2.2, 2.2)));
        const spawnY = Math.max(3, Math.min(terrain.size - 4, a.homeY + rng.range(-2.2, 2.2)));

        const person = dynasties.createPerson(rng, {
          dynastyId: childDynastyId,
          year,
          age: 0,
          parentA: a.id,
          parentB: spouse ? spouse.id : null,
          vocation: childVoc,
          generation: gen,
          x: spawnX,
          y: spawnY,
        });

        const childAgent = createAgentState({
          id: person.id,
          dynastyId: childDynastyId,
          name: `${person.firstName} ${person.surname}`,
          age: 6, // Realistic childhood -> ~22-26 year generational cadence across 500 years
          sex: person.sex,
          vocation: childVoc,
          x: spawnX,
          y: spawnY,
          wealth: Math.max(10, a.wealth * 0.14),
          homeId: a.homeId,
        });
        a.wealth *= 0.9;
        a.childrenCount++;
        a.fertilityCooldown = TICKS_PER_YEAR * 3;
        newAgents.push(childAgent);
      }
    }
  }

  // Pair singles for marriages (prefer different dynasties to weave lineages!)
  for (let i = 0; i < singles.length; i++) {
    const a = singles[i];
    if (a.married || !a.alive) continue;
    for (let j = i + 1; j < singles.length; j++) {
      const b = singles[j];
      if (b.married || !b.alive || a.sex === b.sex) continue;
      if (a.dynastyId === b.dynastyId && rng.next() < 0.88) continue;
      if (Math.abs(a.age - b.age) > 14) continue;

      a.married = true;
      b.married = true;
      a.spouseId = b.id;
      b.spouseId = a.id;
      if (b.wealth > a.wealth) {
        a.homeX = b.homeX;
        a.homeY = b.homeY;
        a.homeId = b.homeId;
      } else {
        b.homeX = a.homeX;
        b.homeY = a.homeY;
        b.homeId = a.homeId;
      }
      dynasties.recordMarriage(a.id, b.id, year);
      break;
    }
  }

  for (let i = 0; i < newAgents.length; i++) {
    agents.push(newAgents[i]);
  }

  // Occasional pioneer / merchant immigrant family if population dips or harbor thrives
  const newLivingCount = pop + newAgents.length;
  const pioneerProb = newLivingCount < 55 ? 0.15 : newLivingCount < 85 ? 0.04 : params.taxPolicy === 'mercantile' ? 0.012 : 0.005;
  if (newLivingCount < targetCap * 0.95 && rng.next() < pioneerProb) {
    _spawnImmigrantPair(world);
  }

  // Prune dead agents from active array periodically (genealogy remains intact in DynastyManager!)
  if (agents.length > 360) {
    world.agents = agents.filter((a) => a.alive);
  }
}

function _handleDeathAndInheritance(a, world, cause, agentById) {
  a.alive = false;
  const { agents, dynasties, buildings, terrain, rng, year } = world;

  let gx = a.homeX + rng.range(-3.0, 3.0);
  let gy = a.homeY + rng.range(-3.0, 3.0);
  if (!terrain.inBounds(gx, gy) || terrain.waterDepth[terrain.idx(gx, gy)] > 0.08) {
    const dry = findSafeSite(terrain, rng, true, { x: a.homeX, y: a.homeY });
    gx = dry.x;
    gy = dry.y;
  }
  dynasties.recordDeath(a.id, year, cause, gx, gy, a.wealth);

  let heir = null;
  if (a.spouseId) {
    const sp = agentById ? agentById.get(a.spouseId) : agents.find((x) => x.id === a.spouseId && x.alive);
    if (sp && sp.alive) {
      sp.married = false;
      sp.spouseId = null;
      heir = sp;
    }
  }

  const personRec = dynasties.people.get(a.id);
  if (personRec && personRec.children.length > 0) {
    for (let k = 0; k < personRec.children.length; k++) {
      const cid = personRec.children[k];
      const child = agentById ? agentById.get(cid) : agents.find((x) => x.id === cid && x.alive);
      if (child && child.alive) {
        heir = child;
        break;
      }
    }
  }
  if (!heir) {
    heir = agents.find((x) => x.alive && x.dynastyId === a.dynastyId && x.id !== a.id) || null;
  }

  if (heir) {
    const inheritRate = world.params.taxPolicy === 'feudal' ? 0.97 : world.params.taxPolicy === 'georgist' ? 0.65 : 0.84;
    heir.wealth += a.wealth * inheritRate;
    if (buildings && buildings.transferOwnership) {
      buildings.transferOwnership(a.id, heir.id, heir.dynastyId);
    }
  } else {
    if (buildings && buildings.markOwnerDeceased) {
      buildings.markOwnerDeceased(a.id, year);
    }
  }
}

function _spawnImmigrantPair(world) {
  const { terrain, dynasties, agents, rng, params, year, market } = world;
  const site = findSafeSite(terrain, rng, params.seaLevelOffset > 1.5, null);
  const voc = chooseVocationForLocation(terrain, site.x, site.y, params, rng, market);

  // Either reinforce a struggling existing dynasty or found a new pioneer dynasty (cap ~28 dynasties)
  let dynasty;
  const livingDynasties = dynasties.getLivingDynastyCount(agents);
  if (livingDynasties < 14 && dynasties.dynasties.size < 30) {
    dynasty = dynasties.createDynasty(rng, year, voc);
    dynasties.addEvent(
      dynasty.id,
      year,
      'founding',
      `House ${dynasty.surname} arrived in the valley as ${voc}s`,
      site.x,
      site.y
    );
  } else {
    // Pick a living dynasty with few members
    const counts = new Map();
    for (const ag of agents) {
      if (ag.alive) counts.set(ag.dynastyId, (counts.get(ag.dynastyId) || 0) + 1);
    }
    let minDyn = null;
    let minCnt = 999;
    for (const [id, d] of dynasties.dynasties) {
      const c = counts.get(id) || 0;
      if (c > 0 && c < minCnt) {
        minCnt = c;
        minDyn = d;
      }
    }
    dynasty = minDyn || dynasties.createDynasty(rng, year, voc);
  }

  const p1 = dynasties.createPerson(rng, {
    dynastyId: dynasty.id,
    year,
    age: rng.int(19, 26),
    sex: 'F',
    vocation: voc,
    generation: 1,
    x: site.x,
    y: site.y,
  });
  const p2 = dynasties.createPerson(rng, {
    dynastyId: dynasty.id,
    year,
    age: rng.int(20, 28),
    sex: 'M',
    vocation: voc,
    generation: 1,
    x: site.x + 0.8,
    y: site.y + 0.5,
  });
  dynasties.recordMarriage(p1.id, p2.id, year);

  const a1 = createAgentState({
    id: p1.id,
    dynastyId: dynasty.id,
    name: `${p1.firstName} ${p1.surname}`,
    age: 22,
    sex: 'F',
    vocation: voc,
    x: site.x,
    y: site.y,
    wealth: 36,
  });
  const a2 = createAgentState({
    id: p2.id,
    dynastyId: dynasty.id,
    name: `${p2.firstName} ${p2.surname}`,
    age: 24,
    sex: 'M',
    vocation: voc,
    x: site.x + 0.8,
    y: site.y + 0.5,
    wealth: 36,
  });
  a1.married = true;
  a2.married = true;
  a1.spouseId = a2.id;
  a2.spouseId = a1.id;
  agents.push(a1, a2);
}

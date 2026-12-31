/**
 * Zero-Grid Organic Parcel Subdivision, Architecture & Ruin-Cycle Engine
 *
 * Structures settle in continuous (x, y) coordinates with continuous orientation
 * angles aligned to nearby curved desire paths or hillside elevation contours
 * (never snapping to a square grid!).
 *
 * Buildings evolve dynamically with land value, wealth, resources, and tax policy:
 *   hut -> terraced farm / timber lodge / watermill / workshop ->
 *   multi-story guild townhouse / dockland warehouse / walled manor estate / hill citadel /
 *   coastal seawall-dike / civic aqueduct-well.
 *
 * Flooded or abandoned structures weather into visible overgrown or sunken ruins
 * retaining their ancestral Dynasty name, and future masons quarry their stone!
 */

export const BUILDING_SPECS = {
  hut:        { name: 'Thatched Hut',          radius: 1.32, baseCost: 22,  maxStories: 1 },
  farm:       { name: 'Terraced Farmstead',    radius: 1.85, baseCost: 28,  maxStories: 1 },
  lodge:      { name: 'Timber Lodge',          radius: 1.48, baseCost: 26,  maxStories: 1 },
  watermill:  { name: 'River Watermill',       radius: 1.62, baseCost: 48,  maxStories: 2 },
  workshop:   { name: 'Guild Workshop',        radius: 1.58, baseCost: 52,  maxStories: 2 },
  townhouse:  { name: 'Guild Townhouse',       radius: 1.42, baseCost: 70,  maxStories: 4 },
  warehouse:  { name: 'Harbor Warehouse',      radius: 1.82, baseCost: 68,  maxStories: 2 },
  manor:      { name: 'Walled Manor Estate',   radius: 2.38, baseCost: 115, maxStories: 2 },
  citadel:    { name: 'Hill Citadel',          radius: 2.65, baseCost: 185, maxStories: 4 },
  seawall:    { name: 'Coastal Seawall Dike',  radius: 1.45, baseCost: 36,  maxStories: 1 },
  aqueduct:   { name: 'Civic Well & Aqueduct', radius: 1.52, baseCost: 24,  maxStories: 1 },
  marketbell: { name: 'Crossroads Market Bell',radius: 1.55, baseCost: 0,   maxStories: 1, isWonder: true },
  lighthouse: { name: 'Coastal Great Lighthouse', radius: 2.15, baseCost: 0, maxStories: 4, isWonder: true },
  abbey:      { name: 'Hilltop Stone Abbey',   radius: 2.35, baseCost: 0,   maxStories: 3, isWonder: true },
};

export class BuildingManager {
  constructor() {
    this.list = [];
    this.nextId = 1;
    this.marketCenter = { x: 64, y: 64 };
  }

  getActiveCount() {
    let c = 0;
    for (let i = 0; i < this.list.length; i++) {
      if (this.list[i].state === 'active') c++;
    }
    return c;
  }

  getMarketCenter() {
    return this.marketCenter;
  }

  getTradeAttractors() {
    const out = [];
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (b.state === 'active' && (b.type === 'marketbell' || (b.type === 'lighthouse' && (b.buildProgress ?? 1) >= 1))) {
        out.push(b);
      }
    }
    return out;
  }

  getActiveConstructionSite() {
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (b.state === 'active' && typeof b.buildProgress === 'number' && b.buildProgress < 1.0) {
        return b;
      }
    }
    return null;
  }

  contributeToMonument(x, y, amount, world) {
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (b.state !== 'active' || typeof b.buildProgress !== 'number' || b.buildProgress >= 1.0) continue;
      if (Math.hypot(b.x - x, b.y - y) <= 6.5) {
        const prev = b.buildProgress;
        b.buildProgress = Math.min(1.0, b.buildProgress + amount);
        if (prev < 1.0 && b.buildProgress >= 1.0) {
          const title = b.type === 'lighthouse' ? 'The Great Beacon Lit' : 'The Hilltop Abbey Dedicated';
          const text =
            b.type === 'lighthouse'
              ? `After years of carting stone, citizens lit the ${b.label}. Its golden beam now guides estuary ships home.`
              : `Masons laid the keystone of the ${b.label}, bringing shelter, scholarship, and health to the valley.`;
          world.addChronicle('wonder', text, b.x, b.y, null);
          if (world.emitVignette) world.emitVignette({ kind: 'wonder', title, text, x: b.x, y: b.y, force: true });
        }
        return true;
      }
    }
    return false;
  }

  findNearestRuin(x, y, maxDist = 28) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (b.state !== 'ruin' || b.ruinIntegrity <= 0.08) continue;
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  /** Called by masons salvaging stone from abandoned ruins. Returns stone yielded. */
  quarryRuinNear(x, y, radius = 4.5) {
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (b.state !== 'ruin' || b.ruinIntegrity <= 0.05) continue;
      if (Math.hypot(b.x - x, b.y - y) <= radius) {
        const take = Math.min(b.ruinIntegrity, 0.22);
        b.ruinIntegrity = Math.max(0, b.ruinIntegrity - take);
        return take * 3.2;
      }
    }
    return 0;
  }

  transferOwnership(oldOwnerId, newOwnerId, newDynastyId) {
    let heirCount = 0;
    for (let i = 0; i < this.list.length; i++) {
      if (this.list[i].state === 'active' && this.list[i].ownerId === newOwnerId) heirCount++;
    }
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (b.ownerId === oldOwnerId && b.state === 'active') {
        if (heirCount < 5) {
          b.ownerId = newOwnerId;
          b.dynastyId = newDynastyId;
          heirCount++;
        } else {
          b.ownerId = null;
          b.abandonedSince = null;
        }
      }
    }
  }

  markOwnerDeceased(ownerId, year) {
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (b.ownerId === ownerId && b.state === 'active') {
        b.ownerId = null;
        b.abandonedSince = year;
      }
    }
  }

  /**
   * Checks continuous non-overlap with generous breathing room so neighborhoods
   * retain sunlit meadows, garden yards, and forest corridors between districts.
   */
  _isSpotClear(x, y, radius, terrain, roads, allowWaterEdge = false) {
    if (!terrain.inBounds(x, y)) return false;
    const idx = terrain.idx(x, y);
    if (!allowWaterEdge && terrain.waterDepth[idx] > 0.05) return false;
    if (terrain.slope[idx] > 0.82) return false;
    if (roads && roads.wear[idx] > 14) return false;
    if (roads && roads.hasBridgeNear(x, y)) return false;

    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (b.state === 'ruin' && b.ruinIntegrity < 0.2) continue;
      const minGap = b.radius + radius + 1.05;
      const dx = b.x - x;
      const dy = b.y - y;
      if (dx * dx + dy * dy < minGap * minGap) return false;
    }
    return true;
  }

  /**
   * Organic placement near anchor along curved desire-path margins or hillside contours.
   */
  _findOrganicParcel(anchorX, anchorY, type, world, preferHighGround = false, preferHarbor = false) {
    const { terrain, roads, rng, params } = world;
    const spec = BUILDING_SPECS[type];
    let best = null;
    let bestScore = -1e9;

    const searchRad = type === 'manor' || type === 'citadel' ? 28 : type === 'farm' ? 18 : 14;
    const attempts = 26;

    for (let t = 0; t < attempts; t++) {
      const ang = rng.range(0, Math.PI * 2);
      const r = rng.range(2.2, searchRad);
      const cx = anchorX + Math.cos(ang) * r;
      const cy = anchorY + Math.sin(ang) * r;
      if (!this._isSpotClear(cx, cy, spec.radius, terrain, roads, type === 'seawall')) continue;

      const idx = terrain.idx(cx, cy);
      const elev = terrain.elevation[idx];
      const slp = terrain.slope[idx];
      const risk = terrain.floodRisk[idx];
      const lv = world.landValue[idx];
      const fert = terrain.fertility[idx];
      const forest = terrain.forest[idx];

      // Check proximity to nearest worn road (buildings love fronting curved streets!)
      let nearRoadBonus = 0;
      if (roads) {
        const s = terrain.size;
        const xi = cx | 0;
        const yi = cy | 0;
        let maxAdjWear = 0;
        for (let dy = -3; dy <= 3; dy += 2) {
          for (let dx = -3; dx <= 3; dx += 2) {
            const ni = Math.max(0, Math.min(s - 1, yi + dy)) * s + Math.max(0, Math.min(s - 1, xi + dx));
            if (roads.wear[ni] > maxAdjWear) maxAdjWear = roads.wear[ni];
          }
        }
        nearRoadBonus = Math.min(3.5, Math.log1p(maxAdjWear) * 0.9);
      }

      let score = nearRoadBonus - slp * 3.8 - risk * (preferHighGround ? 8.5 : 3.2);

      if (type === 'farm') {
        score += fert * 6.5 - lv * 2.5;
      } else if (type === 'lodge') {
        score += forest * 6.0 - lv * 2.0;
      } else if (type === 'watermill') {
        score += (terrain.flowAccum[idx] > 18 ? 6.0 : -5.0) + (terrain.riverDepth[idx] > 0.05 ? -4.0 : 2.0);
      } else if (type === 'warehouse') {
        score += (preferHarbor ? 4.0 : 0) + lv * 3.5 + (risk > 0.15 && risk < 0.7 ? 2.8 : 0);
      } else if (type === 'townhouse') {
        // Georgist LVT pulls compact townhouses tightly into high-land-value core!
        score += lv * (params.taxPolicy === 'georgist' ? 9.0 : 4.5) - r * (params.taxPolicy === 'georgist' ? 0.25 : 0.05);
      } else if (type === 'manor') {
        score += Math.min(16, elev) * 0.55 - world.crowding[idx] * 4.5 + forest * 1.5;
      } else if (type === 'citadel') {
        score += elev * 0.95 - risk * 10.0;
      } else if (type === 'seawall') {
        // Seawalls sit directly along threatened waterfront edges
        score = (risk > 0.45 && risk < 0.98 ? 8.0 : -6.0) + lv * 5.0 - slp * 2.0;
      } else if (type === 'aqueduct') {
        score = world.crowding[idx] * 8.0 - world.sanitation[idx] * 6.0 + nearRoadBonus;
      } else {
        score += lv * 1.8 + fert * 1.5;
      }

      // Preserve greenbelt forest under Georgist tax policy (penalize sprawling into outer woods)
      if (params.taxPolicy === 'georgist' && type !== 'lodge' && forest > 0.45) {
        score -= 4.2;
      }

      if (score > bestScore) {
        bestScore = score;
        best = { x: cx, y: cy };
      }
    }

    if (!best || bestScore < -4.5) return null;

    // Continuous orientation angle: align to nearest curved road tangent, else hillside contour!
    let angle = roads ? roads.roadTangent(best.x, best.y) : null;
    if (angle === null) {
      angle = terrain.contourAngle(best.x, best.y);
    }
    return { x: best.x, y: best.y, angle };
  }

  step(world) {
    const { terrain, roads, agents, dynasties, rng, params, year } = world;
    const activeCount = this.getActiveCount();

    // 1. Update existing buildings: flood ruin transition, abandonment weathering, upgrades, civic buffs
    let marketSumX = 0;
    let marketSumY = 0;
    let marketWeight = 0;
    let agentMap = null;
    if (world.tick % 12 === 0) {
      agentMap = new Map();
      for (let i = 0; i < agents.length; i++) {
        if (agents[i].alive) agentMap.set(agents[i].id, agents[i]);
      }
    }

    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      const idx = terrain.idx(b.x, b.y);
      const wd = terrain.waterDepth[idx];

      if (b.state === 'active') {
        // Flood drowning check (seawalls endure shallow surge up to 0.85m)
        const floodLimit = b.type === 'seawall' ? 0.95 : b.type === 'warehouse' ? 0.28 : 0.16;
        if (wd > floodLimit) {
          b.state = 'sunken';
          b.ruinedYear = Math.round(year * 10) / 10;
          b.overgrowth = 0.2;
          if (b.dynastyId) {
            dynasties.addEvent(
              b.dynastyId,
              year,
              'ruin',
              `${b.label} was swallowed by rising waters`,
              b.x,
              b.y
            );
          }
          continue;
        }

        // Abandoned building weathering (civic infrastructure & player wonders never decay from lack of private owner)
        const isCivic =
          b.type === 'seawall' ||
          b.type === 'aqueduct' ||
          b.type === 'marketbell' ||
          b.type === 'lighthouse' ||
          b.type === 'abbey';
        if (b.ownerId === null && !isCivic) {
          if (!b.abandonedSince) b.abandonedSince = year;
          if (year - b.abandonedSince > 5.5) {
            b.state = 'ruin';
            b.ruinedYear = Math.round(year * 10) / 10;
            if (b.dynastyId) {
              dynasties.addEvent(
                b.dynastyId,
                year,
                'ruin',
                `Abandoned ${b.label} weathered into ivy-covered ruins`,
                b.x,
                b.y
              );
            }
            continue;
          }
        }

        // Deforestation abandonment for timber lodges
        if (b.type === 'lodge' && terrain.forest[idx] < 0.04 && rng.next() < 0.02) {
          b.state = 'ruin';
          b.ruinedYear = Math.round(year * 10) / 10;
          continue;
        }

        // Dynamic vertical/structural upgrades when owner prospers, or decay during crises
        if (agentMap && b.ownerId) {
          const owner = agentMap.get(b.ownerId);
          if (!owner) {
            b.ownerId = null;
            b.abandonedSince = year;
          } else {
            const crisisDecay =
              (b.type === 'hut' || b.type === 'farm' || b.type === 'lodge') &&
              owner.wealth < 14 &&
              (params.plagueFriction > 0.65 || params.rainfall < 0.3 || params.winterSeverity > 0.72) &&
              rng.next() < 0.06;
            if (crisisDecay) {
              b.state = 'ruin';
              b.ruinedYear = Math.round(year * 10) / 10;
              b.ownerId = null;
              if (b.dynastyId) {
                dynasties.addEvent(b.dynastyId, year, 'ruin', `${b.label} was abandoned amid hardship and fell into ruin`, b.x, b.y);
              }
              continue;
            }
            const lv = world.landValue[idx];
            const maxS = BUILDING_SPECS[b.type].maxStories;

            // Hut -> Townhouse or Workshop or Manor
            if (b.type === 'hut' && owner.wealth > 72) {
              if (params.taxPolicy === 'georgist' || lv > 0.35) {
                b.type = 'townhouse';
                b.stories = 2;
                b.radius = BUILDING_SPECS.townhouse.radius;
                owner.wealth -= 34;
                const dyn = dynasties.dynasties.get(b.dynastyId);
                b.label = `House ${dyn ? dyn.surname : 'Guild'} Townhouse`;
              } else if (owner.vocation === 'merchant' || params.taxPolicy === 'mercantile') {
                b.type = 'warehouse';
                b.stories = 2;
                b.radius = BUILDING_SPECS.warehouse.radius;
                owner.wealth -= 36;
              } else if (owner.vocation === 'mason' || owner.vocation === 'smith') {
                b.type = 'workshop';
                b.stories = 2;
                owner.wealth -= 30;
              }
            }

            // Vertical expansion of Townhouses (stronger under Georgist LVT!)
            const verticalThresh = params.taxPolicy === 'georgist' ? 68 : 115;
            if (b.type === 'townhouse' && b.stories < maxS && owner.wealth > verticalThresh * b.stories * 0.65) {
              b.stories++;
              owner.wealth -= 38;
            }
          }
        }

        // Contribute to weighted urban market center
        const mW =
          b.type === 'warehouse' ? 4.5 : b.type === 'townhouse' ? 3.2 * b.stories : b.type === 'workshop' ? 2.0 : 0.7;
        marketSumX += b.x * mW;
        marketSumY += b.y * mW;
        marketWeight += mW;

        // Clear trees under active building footprint
        if (terrain.forest[idx] > 0.05) terrain.forest[idx] = Math.max(0, terrain.forest[idx] - 0.08);
      } else {
        // Ruin or sunken structure slowly weathers & overgrows with moss/vines
        b.overgrowth = Math.min(1.0, b.overgrowth + 0.0025 * (0.4 + params.rainfall));
        // If sea recedes below a sunken ruin, it emerges as a weathered dry ruin!
        if (b.state === 'sunken' && wd < 0.08) {
          b.state = 'ruin';
        } else if (b.state === 'ruin' && wd > 0.22) {
          b.state = 'sunken';
        }
        // Very ancient fully quarried ruins fade out to keep array clean
        if (b.ruinIntegrity <= 0.05 || (b.ruinedYear && year - b.ruinedYear > 220 && this.list.length > 260)) {
          this.list.splice(i, 1);
          i--;
        }
      }
    }

    if (marketWeight > 1) {
      this.marketCenter = {
        x: this.marketCenter.x * 0.9 + (marketSumX / marketWeight) * 0.1,
        y: this.marketCenter.y * 0.9 + (marketSumY / marketWeight) * 0.1,
      };
    }

    // 2. Apply Seawall flood protection & Aqueduct sanitation fields
    if (world.tick % 4 === 0) {
      this._applyCivicFields(world);
    }

    // 3. Organic new construction (residential capped at 190 inside helper; civic seawalls/aqueducts always eligible!)
    if (world.tick % 4 === 0) {
      this._attemptHouseholdConstruction(world, activeCount);
    }
  }

  _applyCivicFields(world) {
    const { terrain, roads } = world;
    const s = terrain.size;
    terrain.seawallProtection.fill(0);

    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (b.state !== 'active') continue;

      if (b.type === 'seawall') {
        const cx = b.x | 0;
        const cy = b.y | 0;
        for (let dy = -6; dy <= 6; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= s) continue;
          for (let dx = -6; dx <= 6; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= s) continue;
            const d = Math.hypot(dx, dy);
            if (d <= 6.2) {
              const prot = 2.6 * (1 - d / 6.8);
              const idx = ny * s + nx;
              if (prot > terrain.seawallProtection[idx]) {
                terrain.seawallProtection[idx] = prot;
              }
            }
          }
        }
      } else if (b.type === 'aqueduct') {
        const cx = b.x | 0;
        const cy = b.y | 0;
        for (let dy = -11; dy <= 11; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= s) continue;
          for (let dx = -11; dx <= 11; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= s) continue;
            const d = Math.hypot(dx, dy);
            if (d <= 11.5) {
              const idx = ny * s + nx;
              world.sanitation[idx] = Math.min(1.0, world.sanitation[idx] + 0.85 * (1 - d / 12));
            }
          }
        }
      }
    }

    // Wide paved avenues (tier >= 4) also improve urban ventilation & sanitation!
    if (roads) {
      for (let i = 0; i < roads.roadTier.length; i++) {
        if (roads.roadTier[i] >= 4) {
          world.sanitation[i] = Math.min(1.0, world.sanitation[i] + (roads.roadTier[i] === 5 ? 0.38 : 0.2));
        }
      }
    }
  }

  _attemptHouseholdConstruction(world, activeCount) {
    const { agents, terrain, roads, dynasties, rng, params, year } = world;
    const living = agents.filter((a) => a.alive);
    if (living.length === 0) return;

    // Sample up to 6 households per construction check
    const checks = Math.min(6, living.length);
    for (let c = 0; c < checks; c++) {
      const a = rng.pick(living);
      if (a.wealth < 26) continue;

      // Determine desired building type from vocation, wealth, terrain threat & tax regime
      let desiredType = 'hut';
      let preferHigh = params.seaLevelOffset > 1.2 || params.floodAmplitude > 1.1;
      let preferHarbor = false;

      const homeIdx = terrain.idx(a.homeX, a.homeY);
      const localRisk = terrain.floodRisk[homeIdx];
      const localCrowd = world.crowding[homeIdx];
      const localSanit = world.sanitation[homeIdx];

      // 1) Civic defensive/sanitation emergence (allowed even in mature 190-building cities!)
      if (localRisk > 0.42 && a.wealth > 40 && params.seaLevelOffset > 0.6 && this._countType('seawall') < 16 && rng.next() < 0.45) {
        desiredType = 'seawall';
      } else if (localCrowd > 0.14 && localSanit < 0.45 && params.plagueFriction > 0.45 && a.wealth > 26 && this._countType('aqueduct') < 12 && rng.next() < 0.55) {
        desiredType = 'aqueduct';
      } else if (params.taxPolicy === 'feudal' && a.vocation === 'landowner' && a.wealth > 120 && this._countType('manor') < 18) {
        desiredType = 'manor';
        preferHigh = true;
      } else if (a.wealth > 210 && activeCount > 24 && this._countType('citadel') < 4 && rng.next() < 0.25) {
        desiredType = 'citadel';
        preferHigh = true;
      } else if (activeCount >= 122) {
        continue;
      } else if (params.taxPolicy === 'georgist' && a.wealth > 62 && rng.next() < 0.65) {
        desiredType = 'townhouse';
      } else if (params.taxPolicy === 'mercantile' && (a.vocation === 'merchant' || a.vocation === 'fisher') && a.wealth > 60) {
        desiredType = 'warehouse';
        preferHarbor = true;
      } else {
        switch (a.vocation) {
          case 'farmer': desiredType = a.wealth > 34 ? 'farm' : 'hut'; break;
          case 'woodcutter': desiredType = 'lodge'; break;
          case 'miller': desiredType = a.wealth > 50 ? 'watermill' : 'hut'; break;
          case 'mason':
          case 'smith': desiredType = a.wealth > 54 ? 'workshop' : 'hut'; break;
          case 'merchant': desiredType = a.wealth > 66 ? 'warehouse' : 'townhouse'; preferHarbor = true; break;
          case 'landowner': desiredType = a.wealth > 110 ? 'manor' : 'townhouse'; preferHigh = true; break;
          default: desiredType = 'hut'; break;
        }
      }

      const spec = BUILDING_SPECS[desiredType];
      if (a.wealth < spec.baseCost) continue;

      // Choose anchor point
      let ax = a.homeX;
      let ay = a.homeY;
      if (desiredType === 'townhouse' && params.taxPolicy === 'georgist') {
        ax = this.marketCenter.x;
        ay = this.marketCenter.y;
      } else if (preferHarbor && roads && roads.piers.length > 0) {
        const pier = rng.pick(roads.piers);
        ax = pier.x;
        ay = pier.y;
      }

      const parcel = this._findOrganicParcel(ax, ay, desiredType, world, preferHigh, preferHarbor);
      if (!parcel) continue;

      a.wealth -= spec.baseCost * 0.72;
      const dyn = dynasties.dynasties.get(a.dynastyId);
      const surname = dyn ? dyn.surname : 'Common';
      const label = `House ${surname} ${spec.name}`;

      const building = {
        id: this.nextId++,
        type: desiredType,
        state: 'active',
        x: parcel.x,
        y: parcel.y,
        angle: parcel.angle,
        radius: spec.radius,
        stories: desiredType === 'townhouse' ? (params.taxPolicy === 'georgist' ? 2 : 1) : desiredType === 'citadel' ? 3 : 1,
        dynastyId: a.dynastyId,
        ownerId: desiredType === 'seawall' || desiredType === 'aqueduct' ? null : a.id,
        builtYear: Math.round(year * 10) / 10,
        ruinedYear: null,
        abandonedSince: null,
        ruinIntegrity: 1.0,
        overgrowth: 0.0,
        label,
      };
      this.list.push(building);

      if (dyn) dyn.propertiesBuilt++;

      // Move household into their new home if it's residential
      if (desiredType === 'hut' || desiredType === 'farm' || desiredType === 'townhouse' || desiredType === 'manor') {
        a.homeId = building.id;
        a.homeX = parcel.x;
        a.homeY = parcel.y;
        const p = dynasties.people.get(a.id);
        if (p) {
          p.homesteadX = parcel.x;
          p.homesteadY = parcel.y;
        }
      }

      if (desiredType === 'citadel' || desiredType === 'manor' || desiredType === 'seawall' || desiredType === 'aqueduct') {
        const msg =
          desiredType === 'seawall'
            ? `House ${surname} funded a Coastal Seawall Dike against rising waters.`
            : desiredType === 'aqueduct'
              ? `House ${surname} built a Civic Well & Aqueduct to curb urban plague.`
              : `House ${surname} raised a ${spec.name} overlooking the valley.`;
        dynasties.addEvent(a.dynastyId, year, 'landmark', msg, parcel.x, parcel.y);
        world.addChronicle('landmark', msg, parcel.x, parcel.y, a.dynastyId);
      }
    }
  }

  _countType(type) {
    let c = 0;
    for (let i = 0; i < this.list.length; i++) {
      if (this.list[i].state === 'active' && this.list[i].type === type) c++;
    }
    return c;
  }

  getStats() {
    let active = 0;
    let ruins = 0;
    let sunken = 0;
    let storiesSum = 0;
    let seawalls = 0;
    let manors = 0;
    let warehouses = 0;
    let townhouses = 0;
    let aqueducts = 0;
    let spreadSum = 0;

    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (b.state === 'active') {
        active++;
        storiesSum += b.stories;
        spreadSum += Math.hypot(b.x - this.marketCenter.x, b.y - this.marketCenter.y);
        if (b.type === 'seawall') seawalls++;
        else if (b.type === 'manor' || b.type === 'citadel') manors++;
        else if (b.type === 'warehouse') warehouses++;
        else if (b.type === 'townhouse') townhouses++;
        else if (b.type === 'aqueduct') aqueducts++;
      } else if (b.state === 'sunken') {
        sunken++;
        ruins++;
      } else {
        ruins++;
      }
    }

    return {
      active,
      ruins,
      sunken,
      avgStories: active > 0 ? Math.round((storiesSum / active) * 100) / 100 : 1,
      urbanRadius: active > 0 ? Math.round((spreadSum / active) * 100) / 100 : 0,
      seawalls,
      manors,
      warehouses,
      townhouses,
      aqueducts,
    };
  }

  clone() {
    const bm = new BuildingManager();
    bm.nextId = this.nextId;
    bm.marketCenter = { ...this.marketCenter };
    bm.list = this.list.map((b) => ({ ...b }));
    return bm;
  }

  serialize() {
    return {
      nextId: this.nextId,
      marketCenter: { ...this.marketCenter },
      list: this.list.map((b) => ({ ...b })),
    };
  }

  static deserialize(data) {
    const bm = new BuildingManager();
    bm.nextId = data.nextId;
    bm.marketCenter = { ...data.marketCenter };
    bm.list = data.list.map((b) => ({ ...b }));
    return bm;
  }
}

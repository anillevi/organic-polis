/**
 * Multi-Century Dynasty & Bloodline Engine
 *
 * Tracks persistent family surnames, heraldic crest colors, generational family
 * trees, life cycles (birth, marriage/merger, aging, inheritance, death,
 * memorial gravestones), evolving family vocations, wealth arcs, and family
 * chronicles—100% deterministic and deep-cloneable for Parallel Universe forks.
 */

export const VOCATIONS = [
  'fisher',
  'farmer',
  'woodcutter',
  'miller',
  'mason',
  'smith',
  'merchant',
  'landowner',
];

export const VOCATION_LABELS = {
  fisher: 'Fisherfolk',
  farmer: 'Farmers',
  woodcutter: 'Woodcutters',
  miller: 'Millers',
  mason: 'Masons',
  smith: 'Blacksmiths',
  merchant: 'Guild Merchants',
  landowner: 'Landowners',
};

const SURNAMES = [
  'Aldermere', 'Blackford', 'Crestwell', 'Vane', 'Thornwick', 'Halstead',
  'Marlow', 'Oakhart', 'Fenwick', 'Ashworth', 'Riverton', 'Greymoor',
  'Solis', 'Corvus', 'Bellmont', 'Redwyne', 'Dunmore', 'Briarwood',
  'Calder', 'Hallowell', 'Tidemark', 'Stonehelm', 'Waverly', 'Kestrel',
  'Larkspur', 'Whitmore', 'Hawthorne', 'Cromwell', 'Sterling', 'Bracken',
  'Carrow', 'Devereaux', 'Fletcher', 'Garrick', 'Holbrook', 'Ironside',
];

const FIRST_NAMES_F = [
  'Clara', 'Eleanor', 'Maren', 'Sylvia', 'Beatrice', 'Anselma', 'Rowan',
  'Freya', 'Helena', 'Isolde', 'Nora', 'Linnea', 'Margot', 'Edith',
  'Vera', 'Tamsin', 'Rosalind', 'Sabine', 'Ada', 'Wren', 'Miriam', 'Celeste',
];

const FIRST_NAMES_M = [
  'Arthur', 'Bram', 'Cedric', 'Dorian', 'Edmund', 'Fletcher', 'Gideon',
  'Harlan', 'Ivor', 'Julian', 'Leander', 'Martin', 'Nolan', 'Osric',
  'Peregrine', 'Rowland', 'Soren', 'Thomas', 'Ulric', 'Victor', 'Willem', 'Alden',
];

const MOTTOS = [
  'By River and Stone',
  'Roots Outlast the Tide',
  'Timber, Hearth, and Hand',
  'First to the Ridge',
  'Gold Follows the Oar',
  'Built Upon High Ground',
  'No Flood Breaks Our Line',
  'Iron Forges Destiny',
  'From Seed to Spire',
  'Steady Across Centuries',
  'Grain in the Barn, Peace at Home',
  'The Road Remembers',
];

// Curated cartographic heraldic palette (high contrast on parchment & twilight terrain, avoiding neon/purple clichés)
const CREST_PALETTE = [
  ['#c94a38', '#f4d3c8'], // Vermilion
  ['#2b7a78', '#cdeae8'], // Deep Teal
  ['#d48a29', '#faebc8'], // Ochre Gold
  ['#3a6ea5', '#d0e2f5'], // Maritime Cobalt
  ['#7a9a3b', '#e3efd0'], // Olive Meadow
  ['#b85c38', '#f3d8cc'], // Terracotta
  ['#2e6f40', '#cee6d5'], // Pine Emerald
  ['#c46d82', '#f5d6de'], // Muted Rose
  ['#5b7c99', '#d9e5ef'], // Slate Harbor
  ['#a8763e', '#f0e0cc'], // Bronze Umber
  ['#3f8c6e', '#d2ede2'], // Verdigris
  ['#b3475e', '#f4d0d8'], // Crimson Berry
  ['#7f6a46', '#e9e2d4'], // Antique Brass
  ['#367588', '#cde4eb'], // Aegean Blue
  ['#c97b36', '#f7e1cb'], // Copper Amber
  ['#5c803b', '#dce8d0'], // Lichen Green
  ['#9b4d3f', '#edd3ce'], // Rust Clay
  ['#4b6b8a', '#d5e0ea'], // Steel Fjord
  ['#b58d2e', '#f4e9c9'], // Harvest Wheat
  ['#2f7e6c', '#cde9e3'], // Estuary Jade
  ['#a6534b', '#f0d5d2'], // Brick Sienna
  ['#497a91', '#d3e5ee'], // Coastal Slate
  ['#8d7c32', '#ece7cc'], // Moss Gold
  ['#6a8c4e', '#dfe9d6'], // Sage Canopy
];

export class DynastyManager {
  constructor() {
    this.nextDynastyId = 1;
    this.nextPersonId = 1;
    this.nextGraveId = 1;
    this.dynasties = new Map(); // id -> Dynasty
    this.people = new Map();    // id -> PersonRecord
    this.gravestones = [];      // array of Grave objects (map pins)
    this.surnameCursor = 0;
  }

  createDynasty(rng, year, initialVocation = 'farmer', customSurname = null) {
    const id = this.nextDynastyId++;
    let surname = customSurname;
    if (!surname) {
      if (this.surnameCursor < SURNAMES.length) {
        surname = SURNAMES[this.surnameCursor++];
      } else {
        const base = SURNAMES[this.surnameCursor % SURNAMES.length];
        const suffix = ['ton', 'son', 'ford', 'wood', 'mere', 'stead'][this.surnameCursor % 6];
        surname = base.slice(0, 4) + suffix;
        this.surnameCursor++;
      }
    }
    const palette = CREST_PALETTE[(id - 1) % CREST_PALETTE.length];
    const dynasty = {
      id,
      surname,
      crestColor: palette[0],
      crestSecondary: palette[1],
      motto: rng.pick(MOTTOS),
      foundedYear: year,
      extinctYear: null,
      founderId: null,
      primaryVocation: initialVocation,
      peakWealth: 0,
      peakLiving: 1,
      totalBirths: 0,
      totalDeaths: 0,
      relocations: 0,
      propertiesBuilt: 0,
      history: [], // [{ year, living, wealth, vocation, meanElev, properties }]
      events: [],  // [{ year, type, text, x, y }]
    };
    this.dynasties.set(id, dynasty);
    return dynasty;
  }

  createPerson(rng, {
    dynastyId,
    year,
    age = 20,
    sex = null,
    parentA = null,
    parentB = null,
    vocation = 'farmer',
    generation = 1,
    x = 64,
    y = 64,
  }) {
    const id = this.nextPersonId++;
    const resolvedSex = sex || (rng.next() < 0.5 ? 'F' : 'M');
    const firstName = resolvedSex === 'F' ? rng.pick(FIRST_NAMES_F) : rng.pick(FIRST_NAMES_M);
    const dynasty = this.dynasties.get(dynastyId);
    const birthYear = Math.max(0, Math.round((year - age) * 10) / 10);

    const person = {
      id,
      dynastyId,
      firstName,
      surname: dynasty ? dynasty.surname : 'Unknown',
      sex: resolvedSex,
      birthYear,
      deathYear: null,
      causeOfDeath: null,
      generation,
      parentA,
      parentB,
      spouseId: null,
      children: [],
      vocation,
      peakWealth: 0,
      homesteadX: x,
      homesteadY: y,
      graveId: null,
    };

    this.people.set(id, person);
    if (dynasty) {
      dynasty.totalBirths++;
      if (!dynasty.founderId) {
        dynasty.founderId = id;
      }
    }
    if (parentA && this.people.has(parentA)) {
      this.people.get(parentA).children.push(id);
    }
    if (parentB && this.people.has(parentB)) {
      this.people.get(parentB).children.push(id);
    }
    return person;
  }

  recordMarriage(personAId, personBId, year) {
    const a = this.people.get(personAId);
    const b = this.people.get(personBId);
    if (!a || !b) return;
    a.spouseId = personBId;
    b.spouseId = personAId;
    if (a.dynastyId !== b.dynastyId) {
      this.addEvent(
        a.dynastyId,
        year,
        'marriage',
        `${a.firstName} ${a.surname} wed ${b.firstName} ${b.surname}`,
        a.homesteadX,
        a.homesteadY
      );
    }
  }

  recordDeath(personId, year, cause, gx, gy, wealthAtDeath = 0) {
    const p = this.people.get(personId);
    if (!p || p.deathYear !== null) return null;
    p.deathYear = Math.round(year * 10) / 10;
    p.causeOfDeath = cause;
    p.peakWealth = Math.max(p.peakWealth, Math.round(wealthAtDeath));

    const dyn = this.dynasties.get(p.dynastyId);
    if (dyn) dyn.totalDeaths++;

    const grave = {
      id: this.nextGraveId++,
      personId: p.id,
      dynastyId: p.dynastyId,
      name: `${p.firstName} ${p.surname}`,
      birthYear: p.birthYear,
      deathYear: p.deathYear,
      vocation: p.vocation,
      causeOfDeath: cause,
      x: gx,
      y: gy,
    };
    p.graveId = grave.id;
    this.gravestones.push(grave);

    // Keep gravestone map array bounded for 60fps rendering while preserving founder/notable stones
    if (this.gravestones.length > 520) {
      // Drop oldest non-founder gravestone
      const dropIdx = this.gravestones.findIndex((g) => {
        const d = this.dynasties.get(g.dynastyId);
        return !d || d.founderId !== g.personId;
      });
      if (dropIdx >= 0) this.gravestones.splice(dropIdx, 1);
    }
    return grave;
  }

  addEvent(dynastyId, year, type, text, x, y) {
    const dyn = this.dynasties.get(dynastyId);
    if (!dyn) return;
    dyn.events.push({
      year: Math.round(year * 10) / 10,
      type,
      text,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
    });
    if (dyn.events.length > 55) {
      // Preserve earliest founding event (index 0) and trim older minor events
      dyn.events.splice(1, 1);
    }
  }

  /**
   * Periodic 5-year census snapshot per dynasty for wealth/vocation arc charts and extinction tracking.
   */
  recordCensus(year, agents, buildings, terrain) {
    const stats = new Map();
    for (const [id] of this.dynasties) {
      stats.set(id, {
        living: 0,
        wealth: 0,
        elevSum: 0,
        vocCounts: {},
        properties: 0,
      });
    }

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.alive) continue;
      const st = stats.get(a.dynastyId);
      if (!st) continue;
      st.living++;
      st.wealth += a.wealth;
      st.elevSum += terrain.sample(terrain.elevation, a.x, a.y);
      st.vocCounts[a.vocation] = (st.vocCounts[a.vocation] || 0) + 1;
      const p = this.people.get(a.id);
      if (p) {
        p.vocation = a.vocation;
        if (a.wealth > p.peakWealth) p.peakWealth = Math.round(a.wealth);
      }
    }

    if (buildings) {
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        if (b.state === 'active' && b.dynastyId) {
          const st = stats.get(b.dynastyId);
          if (st) st.properties++;
        }
      }
    }

    for (const [id, dyn] of this.dynasties) {
      const st = stats.get(id);
      if (st.living > 0) {
        dyn.extinctYear = null;
        if (st.living > dyn.peakLiving) dyn.peakLiving = st.living;
        if (st.wealth > dyn.peakWealth) dyn.peakWealth = Math.round(st.wealth);
        // Dominant vocation
        let bestVoc = dyn.primaryVocation;
        let bestCount = -1;
        for (const [voc, cnt] of Object.entries(st.vocCounts)) {
          if (cnt > bestCount) {
            bestCount = cnt;
            bestVoc = voc;
          }
        }
        dyn.primaryVocation = bestVoc;
      } else if (dyn.extinctYear === null && dyn.totalBirths > 0 && year > dyn.foundedYear + 1) {
        dyn.extinctYear = Math.round(year * 10) / 10;
        const lastGrave = [...this.gravestones].reverse().find((g) => g.dynastyId === id);
        this.addEvent(
          id,
          year,
          'extinction',
          `House ${dyn.surname} fell silent (line extinct in Year ${Math.floor(year)})`,
          lastGrave ? lastGrave.x : terrain.valleyCenter.x,
          lastGrave ? lastGrave.y : terrain.valleyCenter.y
        );
      }

      dyn.history.push({
        year: Math.round(year),
        living: st.living,
        wealth: Math.round(st.wealth),
        vocation: dyn.primaryVocation,
        meanElev: st.living > 0 ? Math.round((st.elevSum / st.living) * 10) / 10 : 0,
        properties: st.properties,
      });
      if (dyn.history.length > 140) {
        dyn.history.shift();
      }
    }
  }

  /** Returns all members of a dynasty sorted by generation & birthYear for Family Tree rendering. */
  getDynastyMembers(dynastyId) {
    const members = [];
    for (const p of this.people.values()) {
      if (p.dynastyId === dynastyId) members.push(p);
    }
    members.sort((a, b) => a.generation - b.generation || a.birthYear - b.birthYear || a.id - b.id);
    return members;
  }

  getLivingDynastyCount(agents) {
    const aliveSet = new Set();
    for (let i = 0; i < agents.length; i++) {
      if (agents[i].alive) aliveSet.add(agents[i].dynastyId);
    }
    return aliveSet.size;
  }

  clone() {
    const dm = new DynastyManager();
    dm.nextDynastyId = this.nextDynastyId;
    dm.nextPersonId = this.nextPersonId;
    dm.nextGraveId = this.nextGraveId;
    dm.surnameCursor = this.surnameCursor;

    for (const [id, d] of this.dynasties) {
      dm.dynasties.set(id, {
        ...d,
        history: d.history.map((h) => ({ ...h })),
        events: d.events.map((e) => ({ ...e })),
      });
    }
    for (const [id, p] of this.people) {
      dm.people.set(id, {
        ...p,
        children: p.children.slice(),
      });
    }
    dm.gravestones = this.gravestones.map((g) => ({ ...g }));
    return dm;
  }

  serialize() {
    return {
      nextDynastyId: this.nextDynastyId,
      nextPersonId: this.nextPersonId,
      nextGraveId: this.nextGraveId,
      surnameCursor: this.surnameCursor,
      dynasties: Array.from(this.dynasties.values()).map((d) => ({
        ...d,
        history: d.history.map((h) => ({ ...h })),
        events: d.events.map((e) => ({ ...e })),
      })),
      people: Array.from(this.people.values()).map((p) => ({
        ...p,
        children: p.children.slice(),
      })),
      gravestones: this.gravestones.map((g) => ({ ...g })),
    };
  }

  static deserialize(data) {
    const dm = new DynastyManager();
    dm.nextDynastyId = data.nextDynastyId;
    dm.nextPersonId = data.nextPersonId;
    dm.nextGraveId = data.nextGraveId;
    dm.surnameCursor = data.surnameCursor;
    for (const d of data.dynasties) {
      dm.dynasties.set(d.id, {
        ...d,
        history: d.history.map((h) => ({ ...h })),
        events: d.events.map((e) => ({ ...e })),
      });
    }
    for (const p of data.people) {
      dm.people.set(p.id, {
        ...p,
        children: p.children.slice(),
      });
    }
    dm.gravestones = data.gravestones.map((g) => ({ ...g }));
    return dm;
  }
}

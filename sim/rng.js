/**
 * Deterministic, 100% serializable PRNG (Mulberry32 + SplitMix32 seeding)
 * and 2D value/gradient fBM noise for procedural watershed generation.
 */

export class SeededRNG {
  constructor(seed = 1337) {
    this.seed = seed >>> 0;
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  /** Returns a deterministic float in [0, 1). */
  next() {
    let t = (this.state = (this.state + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Float in [min, max). */
  range(min, max) {
    return min + this.next() * (max - min);
  }

  /** Integer in [min, max] inclusive. */
  int(min, max) {
    return Math.floor(min + this.next() * (max - min + 1));
  }

  /** Gaussian approx (mean 0, std 1) via Irwin-Hall (fast & deterministic). */
  gaussian() {
    return (this.next() + this.next() + this.next() - 1.5) * 2;
  }

  /** Pick random element from non-empty array. */
  pick(arr) {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Weighted pick: items = [{ item, weight }, ...] */
  weightedPick(items) {
    let total = 0;
    for (let i = 0; i < items.length; i++) total += Math.max(0, items[i].weight);
    if (total <= 0) return items[0]?.item;
    let r = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      r -= Math.max(0, items[i].weight);
      if (r <= 0) return items[i].item;
    }
    return items[items.length - 1].item;
  }

  clone() {
    const copy = new SeededRNG(this.seed);
    copy.state = this.state;
    return copy;
  }

  serialize() {
    return { seed: this.seed, state: this.state };
  }

  static deserialize(data) {
    const rng = new SeededRNG(data.seed);
    rng.state = data.state | 0;
    return rng;
  }
}

/**
 * Deterministic 2D gradient noise (Perlin-style) for smooth watershed ridges & valleys.
 */
export class Noise2D {
  constructor(seed = 42) {
    const rng = new SeededRNG(seed);
    this.perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  _fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  _grad(hash, x, y) {
    switch (hash & 7) {
      case 0: return x + y;
      case 1: return -x + y;
      case 2: return x - y;
      case 3: return -x - y;
      case 4: return x;
      case 5: return -x;
      case 6: return y;
      default: return -y;
    }
  }

  noise(x, y) {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = this._fade(xf);
    const v = this._fade(yf);

    const p = this.perm;
    const aa = p[p[X] + Y];
    const ab = p[p[X] + Y + 1];
    const ba = p[p[X + 1] + Y];
    const bb = p[p[X + 1] + Y + 1];

    const x1 = this._grad(aa, xf, yf) * (1 - u) + this._grad(ba, xf - 1, yf) * u;
    const x2 = this._grad(ab, xf, yf - 1) * (1 - u) + this._grad(bb, xf - 1, yf - 1) * u;
    return x1 * (1 - v) + x2 * v;
  }

  fbm(x, y, octaves = 5, lacunarity = 2.0, gain = 0.5) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1.0;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.noise(x * freq, y * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }
}

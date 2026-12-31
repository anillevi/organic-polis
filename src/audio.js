/**
 * Organic Polis — Zoom-Reactive Procedural Web Audio Soundscape (Zero External Files)
 *
 * Smoothly crossfades by camera zoom depth:
 * - Valley Overview (zoom < 2.8x): rolling coastal ocean surf & upland breeze
 * - Street & Household Close-Up (zoom >= 2.8x): cozy hearth fire warmth, subtle
 *   blacksmith anvil clinks, and occasional coastal gull calls
 * - Tactile World-Touch Chimes: harmonic bronze Market Bell, stone mason thud, and grove chime
 */

export class SoundscapeEngine {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.masterGain = null;
    this.surfGain = null;
    this.surfFilter = null;
    this.hearthGain = null;
    this._lastAmbientMs = 0;
  }

  toggle() {
    if (!this.enabled) {
      this.enable();
    } else {
      this.disable();
    }
    return this.enabled;
  }

  enable() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) {
        this.ctx = new AC();
        this._buildGraph();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.enabled = true;
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.32, now, 0.35);
    } catch {
      this.enabled = false;
    }
  }

  disable() {
    this.enabled = false;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.25);
    }
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.masterGain.connect(ctx.destination);

    // 4-second looping pink-ish noise buffer for coastal surf & warm hearth crackle
    const sr = ctx.sampleRate;
    const len = sr * 4;
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
      b6 = white * 0.115926;
    }

    // Layer 1: Coastal Ocean Surf & Valley Wind
    const surfSrc = ctx.createBufferSource();
    surfSrc.buffer = buf;
    surfSrc.loop = true;
    this.surfFilter = ctx.createBiquadFilter();
    this.surfFilter.type = 'lowpass';
    this.surfFilter.frequency.value = 420;
    this.surfGain = ctx.createGain();
    this.surfGain.gain.value = 0.25;
    surfSrc.connect(this.surfFilter);
    this.surfFilter.connect(this.surfGain);
    this.surfGain.connect(this.masterGain);
    surfSrc.start();

    // Layer 2: Street-Level Cozy Hearth Warmth (bandpass rumble)
    const hearthSrc = ctx.createBufferSource();
    hearthSrc.buffer = buf;
    hearthSrc.loop = true;
    const hearthFilter = ctx.createBiquadFilter();
    hearthFilter.type = 'bandpass';
    hearthFilter.frequency.value = 1100;
    hearthFilter.Q.value = 0.9;
    this.hearthGain = ctx.createGain();
    this.hearthGain.gain.value = 0.0;
    hearthSrc.connect(hearthFilter);
    hearthFilter.connect(this.hearthGain);
    this.hearthGain.connect(this.masterGain);
    hearthSrc.start();
  }

  /**
   * Called each animation frame to crossfade surf/wind vs street hearth/forge by camera zoom!
   */
  update(zoom, timeSec, nearWater = false) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Slow 7-second coastal tide wave swell
    const waveSwell = 0.55 + 0.45 * Math.sin(timeSec * 0.85);
    const streetFactor = Math.max(0, Math.min(1, (zoom - 2.4) / 3.2));
    const macroFactor = 1 - streetFactor * 0.65;

    this.surfFilter.frequency.setTargetAtTime(260 + waveSwell * 320, now, 0.2);
    this.surfGain.gain.setTargetAtTime((0.14 + waveSwell * 0.14) * macroFactor * (nearWater ? 1.25 : 0.9), now, 0.25);
    this.hearthGain.gain.setTargetAtTime(0.18 * streetFactor, now, 0.25);

    // Subtle organic micro-sounds every 3-6 seconds (blacksmith ping at street zoom, distant gull at macro zoom)
    const nowMs = timeSec * 1000;
    if (nowMs - this._lastAmbientMs > 3600 + Math.random() * 2800) {
      this._lastAmbientMs = nowMs;
      if (streetFactor > 0.45 && Math.random() < 0.6) {
        this._playAnvilClink();
      } else if (streetFactor < 0.5 && Math.random() < 0.45) {
        this._playCoastalGull();
      }
    }
  }

  _playAnvilClink() {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480 + Math.random() * 220, now);
    g.gain.setValueAtTime(0.035, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  _playCoastalGull() {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const base = 1650 + Math.random() * 260;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, now + 0.28);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.018, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  /** Warm harmonic bronze bell for Market Bells, completed Wonders & Story Vignettes. */
  playBell(pitch = 440) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const partials = [
      [1.0, 0.14, 2.2],
      [2.0, 0.07, 1.5],
      [2.99, 0.04, 1.0],
    ];
    for (const [mult, amp, dur] of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitch * mult, now);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    }
  }

  playStonePlace() {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.16);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playGroveRustle() {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      g.gain.setValueAtTime(0.06, now + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.07 + 0.55);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.6);
    });
  }
}

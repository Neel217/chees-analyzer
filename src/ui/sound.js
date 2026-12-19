// Synthesised sound effects (Web Audio) - no audio files to ship or license.
// Sounds: move, capture, check, castle, promotion, game end, and a short
// "reaction" cue for brilliant / great / inaccuracy / mistake / blunder moves.

const STORAGE_KEY = 'cca:sound';

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    const saved = safeParse(localStorage.getItem(STORAGE_KEY)) ?? {};
    this.enabled = saved.enabled ?? true;
    this.volume = saved.volume ?? 0.7;
  }

  persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled: this.enabled, volume: this.volume }));
    } catch {
      /* storage unavailable */
    }
  }

  setEnabled(on) {
    this.enabled = on;
    this.persist();
  }

  setVolume(v) {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.master) this.master.gain.value = this.volume;
    this.persist();
  }

  /** Must be called from a user gesture at least once (browser autoplay policy). */
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      this.noise = this.makeNoise(0.4);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  makeNoise(seconds) {
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, Math.floor(rate * seconds), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // ---- building blocks -------------------------------------------------

  /** Filtered noise burst - the "wood on wood" click. */
  click({ at = 0, freq = 1100, q = 1.4, dur = 0.09, gain = 0.8 } = {}) {
    const t = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(env).connect(this.master);
    src.start(t, Math.random() * 0.2, dur + 0.05);
  }

  /** Pitched tone with a fast attack and exponential decay. */
  tone({ at = 0, freq = 440, endFreq = null, dur = 0.2, type = 'sine', gain = 0.3, attack = 0.005 }) {
    const t = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // ---- public sounds ---------------------------------------------------

  play(name, { quiet = false } = {}) {
    if (!this.enabled || !this.unlock()) return;
    const q = quiet ? 0.55 : 1;
    switch (name) {
      case 'move':
        this.click({ freq: 1000, gain: 0.7 * q });
        this.tone({ freq: 170, endFreq: 90, dur: 0.07, gain: 0.35 * q, type: 'sine' });
        break;
      case 'capture':
        this.click({ freq: 700, q: 0.9, dur: 0.15, gain: 1 * q });
        this.click({ at: 0.03, freq: 2200, q: 2, dur: 0.05, gain: 0.5 * q });
        this.tone({ freq: 140, endFreq: 60, dur: 0.12, gain: 0.5 * q });
        break;
      case 'castle':
        this.play('move', { quiet });
        setTimeout(() => this.play('move', { quiet }), 130);
        break;
      case 'promote':
        this.click({ freq: 1200, gain: 0.7 * q });
        [523, 659, 784, 1047].forEach((f, i) => this.tone({ at: 0.04 + i * 0.07, freq: f, dur: 0.22, gain: 0.18 * q, type: 'triangle' }));
        break;
      case 'check':
        this.play('move', { quiet });
        this.tone({ at: 0.06, freq: 988, dur: 0.16, gain: 0.2 * q, type: 'square' });
        this.tone({ at: 0.14, freq: 1319, dur: 0.22, gain: 0.2 * q, type: 'square' });
        break;
      case 'end':
        this.click({ freq: 900, gain: 0.8 * q });
        [392, 330, 262].forEach((f, i) => this.tone({ at: 0.1 + i * 0.16, freq: f, dur: 0.5, gain: 0.22 * q, type: 'triangle' }));
        break;
      case 'brilliant':
        [1047, 1319, 1568, 2093, 2637].forEach((f, i) => this.tone({ at: i * 0.07, freq: f, dur: 0.45, gain: 0.16, type: 'sine' }));
        break;
      case 'great':
        this.tone({ freq: 784, dur: 0.18, gain: 0.2, type: 'triangle' });
        this.tone({ at: 0.1, freq: 1175, dur: 0.3, gain: 0.2, type: 'triangle' });
        break;
      case 'inaccuracy':
        this.tone({ freq: 330, endFreq: 290, dur: 0.16, gain: 0.16, type: 'triangle' });
        break;
      case 'mistake':
        this.tone({ freq: 300, endFreq: 190, dur: 0.28, gain: 0.24, type: 'triangle' });
        this.tone({ at: 0.12, freq: 240, endFreq: 150, dur: 0.28, gain: 0.2, type: 'triangle' });
        break;
      case 'missed':
        this.tone({ freq: 392, endFreq: 262, dur: 0.3, gain: 0.22, type: 'triangle' });
        this.tone({ at: 0.14, freq: 330, endFreq: 196, dur: 0.34, gain: 0.2, type: 'triangle' });
        break;
      case 'start':
        [392, 523, 659].forEach((f, i) => this.tone({ at: i * 0.09, freq: f, dur: 0.25, gain: 0.16, type: 'triangle' }));
        break;
      case 'correct':
        this.tone({ freq: 659, dur: 0.14, gain: 0.2, type: 'sine' });
        this.tone({ at: 0.09, freq: 988, dur: 0.28, gain: 0.2, type: 'sine' });
        break;
      case 'wrong':
        this.tone({ freq: 220, endFreq: 160, dur: 0.25, gain: 0.22, type: 'square' });
        break;
      case 'blunder':
        this.tone({ freq: 260, endFreq: 90, dur: 0.5, gain: 0.3, type: 'sawtooth' });
        this.tone({ at: 0.18, freq: 200, endFreq: 70, dur: 0.5, gain: 0.26, type: 'sawtooth' });
        this.click({ freq: 300, q: 0.7, dur: 0.2, gain: 0.5 });
        break;
      default:
    }
  }

  /** Sound for stepping onto a move (chess.js verbose move + classification). */
  playMove(move, cls, { quiet = false } = {}) {
    if (!move) return;
    let name = 'move';
    if (move.san.endsWith('#')) name = 'end';
    else if (move.san.includes('+')) name = 'check';
    else if (move.promotion) name = 'promote';
    else if (move.flags?.includes('k') || move.flags?.includes('q')) name = 'castle';
    else if (move.captured) name = 'capture';
    this.play(name, { quiet });
    if (!quiet && ['brilliant', 'great', 'inaccuracy', 'mistake', 'blunder', 'missed'].includes(cls)) {
      setTimeout(() => this.play(cls), name === 'end' ? 700 : 170);
    }
  }
}

function safeParse(text) {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

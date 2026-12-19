// Voice coach: reads the commentary and the lesson aloud with the browser's speech synthesis.
import { speechChunks, toSpeech } from '../core/speech.js';
import { storage } from '../storage.js';

const DEFAULTS = { enabled: false, voiceURI: '', rate: 1, mode: 'teach' };

export class VoiceCoach {
  constructor() {
    this.synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    this.settings = { ...DEFAULTS, ...storage.get('voice', {}) };
    this.voices = [];
    this.token = 0;
    this.speaking = false;
    this.listeners = new Set();
    if (this.synth) {
      this.loadVoices();
      this.synth.addEventListener?.('voiceschanged', () => this.loadVoices());
    }
  }

  get supported() {
    return Boolean(this.synth);
  }
  get enabled() {
    return this.supported && this.settings.enabled;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit() {
    for (const fn of this.listeners) fn();
  }

  save() {
    storage.set('voice', this.settings);
    this.emit();
  }
  set(patch) {
    Object.assign(this.settings, patch);
    this.save();
  }

  loadVoices() {
    this.voices = (this.synth?.getVoices() ?? []).slice().sort((a, b) => Number(b.lang.startsWith('en')) - Number(a.lang.startsWith('en')) || a.name.localeCompare(b.name));
    this.emit();
  }

  voice() {
    const chosen = this.voices.find((v) => v.voiceURI === this.settings.voiceURI);
    if (chosen) return chosen;
    return this.voices.find((v) => v.lang.toLowerCase().startsWith('en') && /natural|online|google|samantha|aria|jenny|zira/i.test(v.name)) ?? this.voices.find((v) => v.lang.toLowerCase().startsWith('en')) ?? this.voices[0] ?? null;
  }

  /**
   * Speak coach text (SAN etc. is converted to speakable words). Resolves when finished or interrupted.
   * @param {string} text
   * @param {{force?: boolean, interrupt?: boolean}} o  force: speak even if the voice is switched off (the "Explain" button)
   */
  speak(text, { force = false, interrupt = true } = {}) {
    if (!this.supported || (!force && !this.settings.enabled) || !text) return Promise.resolve();
    if (interrupt) this.stop();
    const my = ++this.token;
    const chunks = speechChunks(toSpeech(text));
    this.speaking = true;
    this.emit();
    this.synth.resume?.();
    return new Promise((resolve) => {
      let i = 0;
      const next = () => {
        if (my !== this.token || i >= chunks.length) {
          if (my === this.token) {
            this.speaking = false;
            this.emit();
          }
          return resolve();
        }
        const u = new SpeechSynthesisUtterance(chunks[i++]);
        const v = this.voice();
        if (v) {
          u.voice = v;
          u.lang = v.lang;
        } else u.lang = 'en-US';
        u.rate = this.settings.rate;
        u.onend = next;
        u.onerror = next;
        this.synth.speak(u);
      };
      next();
    });
  }

  stop() {
    this.token++;
    if (this.speaking) {
      this.speaking = false;
      this.emit();
    }
    try {
      this.synth?.cancel();
    } catch {
      /* ignore */
    }
  }

  /** Resolves once nothing is being spoken (used by autoplay so the coach can finish talking). */
  whenIdle(maxMs = 30000) {
    if (!this.speaking) return Promise.resolve();
    return new Promise((resolve) => {
      const off = this.onChange(() => {
        if (!this.speaking) {
          off();
          clearTimeout(t);
          resolve();
        }
      });
      const t = setTimeout(() => {
        off();
        resolve();
      }, maxMs);
    });
  }

  /** What to say for one analysed move. */
  static moveSpeech(move, mode = 'teach') {
    if (!move) return '';
    return mode === 'short' || !move.lesson ? move.coach_comment : `${move.coach_comment} Lesson: ${move.lesson.text}`;
  }
}

import { setPreferProxy } from '../api.js';
import { DEPTH_PRESETS } from '../core/analyze.js';
import { storage } from '../storage.js';
import { createStore } from './store.js';

const defaults = { preset: 'balanced', theme: 'green', arrows: true, animate: true, quiz: false, forceSingle: false, proxyOnly: false, takeaways: true, lessons: true };

const saved = storage.get('settings', {}) ?? {};
const initial = { ...defaults, ...saved };
if (!DEPTH_PRESETS[initial.preset]) initial.preset = 'balanced';

export const settingsStore = createStore(initial);

export function applySettingsToDocument(s = settingsStore.get()) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = s.theme;
  document.body.classList.toggle('quiz-on', Boolean(s.quiz));
  setPreferProxy(s.proxyOnly);
}

export function updateSettings(patch) {
  settingsStore.set(patch);
  storage.set('settings', settingsStore.get());
  applySettingsToDocument();
}

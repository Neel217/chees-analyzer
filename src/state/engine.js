import { createStore } from './store.js';

/** Live engine status for the top bar / settings (written by the EngineService). */
export const engineStore = createStore({ state: 'idle', label: 'Engine: starting…', threadsNote: '', variant: null });

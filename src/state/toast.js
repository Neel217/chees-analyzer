import { createStore } from './store.js';

export const toastStore = createStore({ message: '', id: 0 });
let timer = null;

export function toast(message, ms = 5000) {
  toastStore.set((s) => ({ message, id: s.id + 1 }));
  clearTimeout(timer);
  timer = setTimeout(() => toastStore.set({ message: '' }), ms);
}

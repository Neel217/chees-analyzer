// A tiny external store + React hook (no extra dependency).
import { useSyncExternalStore } from 'react';

export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...next };
      for (const fn of [...subs]) fn();
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

/** Subscribe a component to a store (re-renders when the store changes). */
export function useStore(store) {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

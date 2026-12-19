import { storage } from '../storage.js';
import { createStore } from './store.js';

/** Which puzzles / openings the learner has completed ({solved: {id: true}, openings: {id: true}}). */
const initial = storage.get('learn:progress', { solved: {}, openings: {} }) ?? { solved: {}, openings: {} };
export const learnStore = createStore({ solved: initial.solved ?? {}, openings: initial.openings ?? {} });

export function markLearn(kind, id) {
  const s = learnStore.get();
  if (s[kind][id]) return;
  learnStore.set({ [kind]: { ...s[kind], [id]: true } });
  const { solved, openings } = learnStore.get();
  storage.set('learn:progress', { solved, openings });
}

// Persistent training data (localStorage): analysed-game stats, spaced-repetition
// puzzles and the user's chosen side per game. `kv` is injectable so the logic
// can be tested without a browser.
import { storage } from '../storage.js';

export const LIMITS = { games: 500, puzzles: 2000 };

export function createTrainingStore(kv = storage) {
  const read = (key) => kv.get(key, {}) ?? {};

  const trim = (obj, max, orderBy) => {
    const entries = Object.entries(obj);
    if (entries.length <= max) return obj;
    entries.sort((a, b) => (b[1][orderBy] ?? 0) - (a[1][orderBy] ?? 0));
    return Object.fromEntries(entries.slice(0, max));
  };

  return {
    games: () => read('train:games'),
    puzzles: () => read('train:puzzles'),
    colors: () => read('train:colors'),

    saveGames(map) {
      return kv.set('train:games', trim(map, LIMITS.games, 'endedAt'));
    },
    savePuzzles(map) {
      return kv.set('train:puzzles', trim(map, LIMITS.puzzles, 'updatedAt'));
    },
    saveColors(map) {
      return kv.set('train:colors', map);
    },

    upsertGame(rec) {
      const map = read('train:games');
      map[rec.id] = rec;
      return this.saveGames(map);
    },
    /** Insert puzzles that are new (same position + side = same puzzle); returns how many were added. */
    addPuzzles(list) {
      const map = read('train:puzzles');
      let added = 0;
      for (const p of list) {
        if (map[p.id]) continue;
        map[p.id] = p;
        added++;
      }
      if (added) this.savePuzzles(map);
      return added;
    },
    updatePuzzle(p) {
      const map = read('train:puzzles');
      map[p.id] = p;
      return this.savePuzzles(map);
    },
    removePuzzle(id) {
      const map = read('train:puzzles');
      delete map[id];
      return this.savePuzzles(map);
    },
    setColor(gameId, color) {
      const map = read('train:colors');
      if (color) map[gameId] = color;
      else delete map[gameId];
      return this.saveColors(map);
    },
    clearAll() {
      for (const k of ['train:games', 'train:puzzles', 'train:colors']) kv.remove(k);
    },
  };
}

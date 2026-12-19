import { describe, expect, it } from 'vitest';
import { FAMOUS_GAMES } from '../src/data/famous.js';
import { parseGame } from '../src/core/game.js';

describe('famous games', () => {
  it('has unique ids', () => {
    const ids = FAMOUS_GAMES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  for (const g of FAMOUS_GAMES) {
    it(`${g.id} replays legally`, () => {
      const game = parseGame(g.pgn);
      expect(game.moves.length).toBeGreaterThan(10);
      expect(game.fens).toHaveLength(game.moves.length + 1);
    });
  }
  it('rejects garbage', () => {
    expect(() => parseGame('')).toThrow();
    expect(() => parseGame('1. e4 e5 2. Ke5')).toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import { normaliseChessComMonth, normaliseLichess, parseLichessNdjson, validLichessId, validUsername } from '../shared/games.js';

describe('shared game helpers (used by the browser and the server)', () => {
  it('validates usernames and game ids', () => {
    expect(validUsername('Magnus_Carlsen-1')).toBe(true);
    for (const bad of ['a', '', '../x', 'x'.repeat(31), 'a b', null]) expect(validUsername(bad)).toBe(false);
    expect(validLichessId('abcd1234')).toBe(true);
    expect(validLichessId('abcd1234wxyz')).toBe(true);
    expect(validLichessId('abc')).toBe(false);
  });

  it('normalises a chess.com month: standard chess only, newest first', () => {
    const month = {
      games: [
        { url: 'https://www.chess.com/game/live/1', pgn: 'x', rules: 'chess', end_time: 10, white: { username: 'a', result: 'win' }, black: { username: 'b', result: 'resigned' } },
        { url: 'https://www.chess.com/game/live/2', pgn: 'x', rules: 'chess', end_time: 20, white: { username: 'a', result: 'timeout' }, black: { username: 'b', result: 'win' } },
        { url: 'https://www.chess.com/game/live/3', pgn: 'x', rules: 'crazyhouse', end_time: 30, white: {}, black: {} },
        { url: 'https://www.chess.com/game/live/4', rules: 'chess', end_time: 40, white: {}, black: {} },
      ],
    };
    const games = normaliseChessComMonth(month);
    expect(games.map((g) => g.id)).toEqual(['2', '1']);
    expect(games.map((g) => g.result)).toEqual(['0-1', '1-0']);
  });

  it('parses lichess NDJSON and survives junk lines', () => {
    const row = { id: 'abcd1234', variant: 'standard', speed: 'blitz', winner: 'white', players: { white: { user: { name: 'A' }, rating: 1500 }, black: { aiLevel: 4 } }, pgn: '1. e4' };
    const text = [JSON.stringify(row), 'not json', JSON.stringify({ ...row, id: 'zzzzzzzz', variant: 'chess960' }), ''].join('\n');
    const games = parseLichessNdjson(text);
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({ result: '1-0', black: { name: 'Stockfish level 4' }, url: 'https://lichess.org/abcd1234' });
    expect(normaliseLichess({ id: 'x', status: 'started', players: {} }).result).toBe('*');
  });
});

import { describe, expect, it } from 'vitest';
import { createTrainingStore } from '../src/training/store.js';
import { dueList, isMastered, newSchedule, review, trainerStats } from '../src/training/srs.js';
import { aggregate, openingFamily } from '../src/training/stats.js';
import { exportBackup, importBackup } from '../src/training/backup.js';
import { acceptableAlternatives, isAcceptableMove } from '../src/training/attempt.js';
import { detectUserColor, outcomeFor } from '../src/training/record.js';

const fakeKv = () => {
  const m = new Map();
  return { get: (k, f) => (m.has(k) ? JSON.parse(m.get(k)) : f), set: (k, v) => (m.set(k, JSON.stringify(v)), true), remove: (k) => m.delete(k) };
};
const DAY = 86_400_000;

const puzzle = (over = {}) => ({
  id: 'p1', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', side: 'w', bestUci: 'e2e4', bestSan: 'e4', alts: ['e2e4', 'd2d4'],
  line: ['e4', 'e5'], why: 'because', playedSan: 'a3', cls: 'mistake', loss: 12, tags: ['positional-slip'], gameId: 'g1', title: 't', ply: 1, createdAt: 1, ...newSchedule(1000), ...over,
});
const game = (over = {}) => ({
  id: 'g1', title: 'A vs B', source: 'lichess', color: 'w', result: 'win', opponent: 'B', opponentRating: 1500, endedAt: 1000, analysedAt: 2000, depth: 16, plies: 60,
  accuracy: 80, acpl: 30, estimatedElo: 1900, opening: { eco: 'B90', name: 'Sicilian Defense: Najdorf Variation' }, leftBookPly: 14,
  counts: { best: 20, mistake: 2, blunder: 1 }, phases: { opening: [160, 2], middlegame: [1200, 15], endgame: [300, 5] }, patterns: { 'hung-piece': 2, 'missed-tactic': 1 }, ...over,
});

describe('spaced repetition', () => {
  const now = 1_000_000;
  it('grows the interval on success: 1d, 3d, then by ease', () => {
    let p = puzzle();
    p = { ...p, ...review(p, 'good', now) };
    expect(p.interval).toBe(1);
    p = { ...p, ...review(p, 'good', now) };
    expect(p.interval).toBe(3);
    p = { ...p, ...review(p, 'good', now) };
    expect(p.interval).toBe(Math.round(3 * 2.5));
    expect(p.due).toBe(now + p.interval * DAY);
  });
  it('resets and lowers ease on failure', () => {
    const p = { ...puzzle(), interval: 10, reps: 4, ease: 2.5 };
    const r = review(p, 'fail', now);
    expect(r).toMatchObject({ interval: 0, reps: 0, lapses: 1, lastResult: 'fail' });
    expect(r.ease).toBeLessThan(2.5);
    expect(r.due).toBe(now + 10 * 60_000);
  });
  it('treats a hinted success as weaker than a clean one', () => {
    const p = { ...puzzle(), interval: 6, reps: 2, ease: 2.5 };
    expect(review(p, 'hint', now).interval).toBeLessThan(review(p, 'good', now).interval);
    expect(review(p, 'hint', now).ease).toBeLessThan(2.5);
  });
  it('lists due puzzles most-overdue first and counts stats', () => {
    const list = [puzzle({ id: 'a', due: 500 }), puzzle({ id: 'b', due: 100 }), puzzle({ id: 'c', due: now + DAY, interval: 40 })];
    expect(dueList(list, now).map((p) => p.id)).toEqual(['b', 'a']);
    expect(trainerStats(list, now)).toEqual({ total: 3, due: 2, mastered: 1, learning: 2 });
    expect(isMastered(list[2])).toBe(true);
  });
});

describe('attempt checking', () => {
  it('accepts the best move and engine-approved alternatives only', () => {
    expect(isAcceptableMove('e2e4', { bestUci: 'e2e4' })).toBe(true);
    expect(isAcceptableMove('d2d4', { bestUci: 'e2e4', alts: ['d2d4'] })).toBe(true);
    expect(isAcceptableMove('a2a3', { bestUci: 'e2e4', alts: ['d2d4'] })).toBe(false);
  });
  it('derives alternatives within a tolerance', () => {
    const lines = [{ cp: 50, pv: ['e2e4'] }, { cp: 40, pv: ['d2d4'] }, { cp: -300, pv: ['a2a3'] }];
    const win = (l) => 50 + l.cp / 20;
    expect(acceptableAlternatives(lines, win, 3)).toEqual(['e2e4', 'd2d4']);
  });
});

describe('store + stats', () => {
  it('stores games and puzzles, de-duplicating puzzles', () => {
    const store = createTrainingStore(fakeKv());
    store.upsertGame(game());
    expect(store.addPuzzles([puzzle(), puzzle({ id: 'p2' })])).toBe(2);
    expect(store.addPuzzles([puzzle()])).toBe(0);
    expect(Object.keys(store.puzzles())).toHaveLength(2);
    store.removePuzzle('p2');
    expect(Object.keys(store.puzzles())).toEqual(['p1']);
  });

  it('aggregates phases, openings and patterns', () => {
    const stats = aggregate([game(), game({ id: 'g2', result: 'loss', endedAt: 2000, accuracy: 60, phases: { opening: [100, 2], middlegame: [600, 15], endgame: [200, 5] }, patterns: { 'hung-piece': 3 } })]);
    expect(stats.games).toBe(2);
    expect(stats.record).toEqual({ wins: 1, losses: 1, draws: 0 });
    expect(stats.phases.middlegame.accuracy).toBeCloseTo((1200 + 600) / 30, 5);
    expect(stats.weakestPhase).toBe('endgame');
    expect(stats.openings[0]).toMatchObject({ name: 'Sicilian Defense', games: 2, winRate: 0.5 });
    expect(stats.patterns[0]).toMatchObject({ key: 'hung-piece', count: 5 });
    expect(openingFamily('Italian Game: Giuoco Piano')).toBe('Italian Game');
  });

  it('works with no data', () => {
    const stats = aggregate([]);
    expect(stats.games).toBe(0);
    expect(stats.accuracy).toBeNull();
    expect(stats.weakestPhase).toBeNull();
  });

  it('detects the user\'s colour and outcome', () => {
    expect(detectUserColor({ White: 'Alice', Black: 'bob' }, ['BOB'])).toBe('b');
    expect(detectUserColor({ White: 'bob', Black: 'bob' }, ['bob'])).toBeNull();
    expect(detectUserColor({ White: 'x', Black: 'y' }, ['z'])).toBeNull();
    expect(outcomeFor('1-0', 'b')).toBe('loss');
    expect(outcomeFor('1/2-1/2', 'w')).toBe('draw');
  });
});

describe('backup', () => {
  it('round-trips through JSON', () => {
    const a = createTrainingStore(fakeKv());
    a.upsertGame(game());
    a.addPuzzles([puzzle()]);
    a.setColor('g1', 'w');
    const json = JSON.stringify(exportBackup(a));
    const b = createTrainingStore(fakeKv());
    const r = importBackup(b, json);
    expect(r).toMatchObject({ games: 1, puzzles: 1, skipped: 0 });
    expect(b.puzzles().p1.bestUci).toBe('e2e4');
    expect(b.colors().g1).toBe('w');
  });

  it('merges without clobbering newer local progress', () => {
    const store = createTrainingStore(fakeKv());
    store.addPuzzles([puzzle({ updatedAt: 5000, interval: 9 })]);
    importBackup(store, { app: 'chess-coach', version: 1, games: [], puzzles: [puzzle({ updatedAt: 1000, interval: 1 })] });
    expect(store.puzzles().p1.interval).toBe(9);
  });

  it('rejects foreign or malformed files', () => {
    const store = createTrainingStore(fakeKv());
    expect(() => importBackup(store, 'not json')).toThrow(/valid JSON/);
    expect(() => importBackup(store, { app: 'other', version: 1 })).toThrow(/not a Chess Coach backup/);
    expect(() => importBackup(store, { app: 'chess-coach', version: 99 })).toThrow(/version/);
  });

  it('drops invalid entries and sanitises the rest', () => {
    const store = createTrainingStore(fakeKv());
    const bad = [puzzle({ id: 'x1', fen: 'garbage' }), puzzle({ id: 'x2', bestUci: 'zz' }), { nope: 1 }, puzzle({ id: 'ok', title: '<img src=x onerror=1>'.repeat(20), ease: 99 })];
    const r = importBackup(store, { app: 'chess-coach', version: 1, games: [{ id: 'g', color: 'q' }], puzzles: bad });
    expect(r.puzzles).toBe(1);
    expect(r.skipped).toBe(4);
    expect(store.puzzles().ok.ease).toBeLessThanOrEqual(3);
    expect(store.puzzles().ok.title.length).toBeLessThanOrEqual(80);
  });

  it('replace mode wipes existing data first', () => {
    const store = createTrainingStore(fakeKv());
    store.addPuzzles([puzzle({ id: 'old' })]);
    importBackup(store, { app: 'chess-coach', version: 1, games: [], puzzles: [puzzle({ id: 'new' })] }, { mode: 'replace' });
    expect(Object.keys(store.puzzles())).toEqual(['new']);
  });
});

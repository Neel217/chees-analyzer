import { describe, expect, it } from 'vitest';
import { CLASS_META, CLASS_ORDER, ERROR_CLASSES, classifyMove } from '../src/core/classify.js';
import { estimateElo } from '../src/core/analyze.js';
import { cpToWinPercent } from '../src/core/winprob.js';

const line = (cp, pv, multipv = 1) => ({ multipv, depth: 16, cp, pv });
const pos = (...lines) => ({ lines, terminal: null, winWhite: cpToWinPercent(lines[0].cp), scoreWhite: { cp: lines[0].cp } });
const base = { mover: 'w', legalMoves: 30 };

describe('Book and Missed Win', () => {
  it('has all nine classes in display order', () => {
    expect(CLASS_ORDER).toEqual(['brilliant', 'great', 'book', 'best', 'good', 'inaccuracy', 'mistake', 'blunder', 'missed']);
    for (const k of CLASS_ORDER) expect(CLASS_META[k].label).toBeTruthy();
    expect(ERROR_CLASSES).toEqual(['mistake', 'blunder', 'missed']);
  });

  it('labels theory moves as Book unless the engine strongly objects', () => {
    const before = pos(line(30, ['e2e4']), line(10, ['d2d4']));
    expect(classifyMove({ ...base, before, after: pos(line(-20, ['e7e5'])), playedUci: 'd2d4', inBook: true }).cls).toBe('book');
    // a "book" move that loses a lot is still judged on its merits
    expect(classifyMove({ ...base, before, after: pos(line(-400, ['e7e5'])), playedUci: 'a2a3', inBook: true }).cls).not.toBe('book');
  });

  it('calls it Missed Win when a won position is thrown away but not lost', () => {
    const before = pos(line(400, ['e2e4']), line(380, ['d2d4']));
    const r = classifyMove({ ...base, before, after: pos(line(100, ['e7e5'])), playedUci: 'h2h3' });
    expect(r.cls).toBe('missed');
    expect(r.winBefore).toBeGreaterThan(75);
  });

  it('still calls it a blunder when the position is lost afterwards', () => {
    const before = pos(line(400, ['e2e4']), line(380, ['d2d4']));
    expect(classifyMove({ ...base, before, after: pos(line(-500, ['e7e5'])), playedUci: 'h2h3' }).cls).toBe('blunder');
  });

  it('does not use Missed Win when the position was not winning', () => {
    const before = pos(line(100, ['e2e4']), line(90, ['d2d4']));
    expect(classifyMove({ ...base, before, after: pos(line(-200, ['e7e5'])), playedUci: 'h2h3' }).cls).toBe('blunder');
  });
});

describe('estimated Elo', () => {
  it('falls as average centipawn loss rises', () => {
    expect(estimateElo(10, 30)).toBeGreaterThan(estimateElo(40, 30));
    expect(estimateElo(40, 30)).toBeGreaterThan(estimateElo(120, 30));
  });
  it('lands in a believable range', () => {
    expect(estimateElo(25, 30)).toBeGreaterThan(2000);
    expect(estimateElo(100, 30)).toBeLessThan(1400);
  });
  it('needs enough moves', () => {
    expect(estimateElo(20, 3)).toBeNull();
    expect(estimateElo(null, 30)).toBeNull();
  });
});

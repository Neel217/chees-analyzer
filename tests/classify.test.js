import { describe, expect, it } from 'vitest';
import { classifyMove, THRESHOLDS } from '../src/core/classify.js';
import { cpToWinPercent } from '../src/core/winprob.js';

const line = (cp, pv, multipv = 1) => ({ multipv, depth: 16, cp, pv });
const pos = (...lines) => ({ lines, terminal: null, winWhite: cpToWinPercent(lines[0]?.cp ?? 0), scoreWhite: { cp: lines[0]?.cp ?? 0 } });

const base = { mover: 'w', legalMoves: 30 };

describe('classifyMove', () => {
  const before = pos(line(100, ['e2e4']), line(95, ['d2d4']), line(-300, ['a2a3']));

  it('best when it is the engine move', () => {
    const r = classifyMove({ ...base, before, after: pos(line(-100, ['e7e5'])), playedUci: 'e2e4' });
    expect(r.cls).toBe('best');
    expect(r.loss).toBe(0);
  });

  it('good for a small loss', () => {
    const r = classifyMove({ ...base, before, after: pos(line(-100, ['e7e5'])), playedUci: 'd2d4' });
    expect(['best', 'good']).toContain(r.cls);
  });

  it('walks up the thresholds for a move that is not in the MultiPV list', () => {
    const cases = [
      [60, 'good'], // 100 -> 60cp  ~ 3.6% loss
      [30, 'inaccuracy'], // ~ 6.5%
      [-10, 'mistake'], // ~ 10.2%
      [-150, 'blunder'], // ~ 22.9%
    ];
    for (const [afterCp, expected] of cases) {
      // After the move it's the opponent's turn, so engine scores are White-POV: cp stays as is.
      const r = classifyMove({ ...base, before, after: pos(line(afterCp, ['e7e5'])), playedUci: 'h2h3' });
      expect(r.cls, `after ${afterCp}cp (loss ${r.loss.toFixed(1)})`).toBe(expected);
    }
  });

  it('judges Black from Black\'s point of view', () => {
    const b = pos(line(-100, ['e7e5']), line(-110, ['d7d5']));
    const r = classifyMove({ mover: 'b', legalMoves: 30, before: b, after: pos(line(150, ['e2e4'])), playedUci: 'a7a6' });
    expect(r.cls).toBe('blunder');
    expect(r.winBefore).toBeGreaterThan(50);
    expect(r.winAfter).toBeLessThan(50);
  });

  it('great for an only-move', () => {
    const b = pos(line(100, ['e2e4']), line(-300, ['d2d4']));
    const r = classifyMove({ ...base, before: b, after: pos(line(-100, ['e7e5'])), playedUci: 'e2e4' });
    expect(r.cls).toBe('great');
    expect(r.onlyMove).toBe(true);
  });

  it('not great when the move is obvious (mate / free capture)', () => {
    const b = pos(line(100, ['e2e4']), line(-300, ['d2d4']));
    const r = classifyMove({ ...base, before: b, after: pos(line(-100, ['e7e5'])), playedUci: 'e2e4', isObvious: true });
    expect(r.cls).toBe('best');
  });

  it('plain recaptures need a much bigger gap to be great', () => {
    const b = pos(line(100, ['e2e4']), line(-150, ['d2d4']));
    const r = classifyMove({ ...base, before: b, after: pos(line(-100, ['e7e5'])), playedUci: 'e2e4', isRecapture: true });
    expect(r.cls).toBe('best');
  });

  it('brilliant for a sound sacrifice', () => {
    const b = pos(line(40, ['e2e4']), line(-10, ['d2d4']));
    const r = classifyMove({
      ...base,
      before: b,
      after: pos(line(-40, ['e7e5'])),
      playedUci: 'e2e4',
      sacrificeSwing: -5,
    });
    expect(r.cls).toBe('brilliant');
  });

  it('a sacrifice that loses is a mistake, not brilliant', () => {
    const b = pos(line(40, ['d2d4']), line(0, ['c2c4']));
    const r = classifyMove({ ...base, before: b, after: pos(line(-400, ['e7e5'])), playedUci: 'e2e4', sacrificeSwing: -5 });
    expect(['mistake', 'blunder']).toContain(r.cls);
  });

  it('a sacrifice in an already crushing position is not brilliant', () => {
    const b = pos(line(900, ['e2e4']), line(850, ['d2d4']));
    const r = classifyMove({ ...base, before: b, after: pos(line(880, ['e7e5'])), playedUci: 'e2e4', sacrificeSwing: -5 });
    expect(r.cls).not.toBe('brilliant');
  });

  it('forced moves are never judged harshly', () => {
    const r = classifyMove({ ...base, legalMoves: 1, before, after: pos(line(-900, ['e7e5'])), playedUci: 'h2h3' });
    expect(r.cls).toBe('best');
    expect(r.forced).toBe(true);
  });

  it('delivering mate counts as a win', () => {
    const b = pos({ multipv: 1, depth: 10, mate: 1, pv: ['a1a8'] });
    const r = classifyMove({ ...base, before: b, after: { lines: [], terminal: 'checkmate', winWhite: 100 }, playedUci: 'a1a8' });
    expect(r.winAfter).toBe(100);
    expect(r.cls).toBe('best');
  });

  it('exposes sane thresholds', () => {
    expect(THRESHOLDS.good).toBeLessThan(THRESHOLDS.inaccuracy);
    expect(THRESHOLDS.inaccuracy).toBeLessThan(THRESHOLDS.mistake);
  });
});

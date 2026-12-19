import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { extractMoveFacts, findDiscoveredAttacks, findPins, kingSafety, describeCandidate } from '../src/core/tactics.js';
import { gamePhase, tagMistake } from '../src/core/patterns.js';
import { bookMovesFrom, lookupBook } from '../src/core/book.js';
import openings from '../src/data/openings.json';

describe('pins and skewers', () => {
  it('finds an absolute pin to the king', () => {
    const pins = findPins(new Chess('4k3/4n3/8/8/8/8/8/4R1K1 w - - 0 1'), 'b');
    expect(pins).toHaveLength(1);
    expect(pins[0]).toMatchObject({ kind: 'pin', absolute: true, pinned: { square: 'e7', type: 'n' }, by: { square: 'e1', type: 'r' }, behind: { type: 'k' } });
  });

  it('finds a relative pin to a more valuable piece', () => {
    const pins = findPins(new Chess('3q2k1/3n4/8/8/8/8/8/3R2K1 w - - 0 1'), 'b');
    expect(pins.map((p) => [p.kind, p.absolute, p.pinned.type, p.behind.type])).toContainEqual(['pin', false, 'n', 'q']);
  });

  it('finds a skewer', () => {
    const pins = findPins(new Chess('3r2k1/8/8/3q4/8/8/8/3R2K1 w - - 0 1'), 'b');
    expect(pins.some((p) => p.kind === 'skewer' && p.pinned.type === 'q' && p.behind.type === 'r')).toBe(true);
  });

  it('reports no pin when nothing is behind', () => {
    expect(findPins(new Chess('6k1/4n3/8/8/8/8/8/4R1K1 w - - 0 1'), 'b')).toHaveLength(0);
  });
});

describe('discovered attacks', () => {
  it('detects a bishop move that uncovers a rook attack on the queen', () => {
    const c = new Chess('4q1k1/8/8/8/4B3/8/8/4R1K1 w - - 0 1');
    const move = c.move('Bb7');
    const found = findDiscoveredAttacks(new Chess(move.before), new Chess(move.after), move);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ attacker: { type: 'r', square: 'e1' }, target: { type: 'q', square: 'e8' } });
    expect(extractMoveFacts(move).discovered).toHaveLength(1);
  });

  it('flags a discovered check', () => {
    const c = new Chess('4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1');
    const move = c.move('Nc5');
    expect(extractMoveFacts(move).discoveredCheck).toBe(true);
  });
});

describe('king safety, phases and facts', () => {
  it('rates a castled king with a pawn shield above a bare king in the centre', () => {
    const safe = kingSafety(new Chess('r1bq1rk1/ppp2ppp/2n2n2/3pp3/1b1PP3/2N1BN2/PPP1BPPP/R2QK2R w KQ - 0 7'), 'b');
    const bare = kingSafety(new Chess('r1bq1rk1/ppp2ppp/2n2n2/3pp3/1b1PP3/2N1BN2/PPP1BPPP/R2QK2R w KQ - 0 7'), 'w');
    expect(safe.castled).toBe(true);
    expect(bare.castled).toBe(false);
    expect(safe.score).toBeGreaterThan(bare.score);
  });

  it('classifies game phases', () => {
    expect(gamePhase('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe('opening');
    expect(gamePhase('r2q1rk1/pp2ppbp/2np1np1/8/3NP3/2N1BP2/PPPQ2PP/R3KB1R w KQ - 0 12')).toBe('middlegame');
    expect(gamePhase('8/5pk1/6p1/8/8/6P1/5PK1/8 w - - 0 40')).toBe('endgame');
    expect(gamePhase('4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 30')).toBe('endgame');
  });

  it('describes a candidate move for the coach', () => {
    const d = describeCandidate('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7');
    expect(d).toMatchObject({ san: 'Nc7+', check: true });
    expect(d.fork.targets.map((t) => t.type).sort()).toEqual(['k', 'r']);
  });

  it('notices a developing move and a stopped mate threat', () => {
    const dev = new Chess().move('Nf3');
    expect(extractMoveFacts(dev).developing).toBe(true);
    // Black threatens Qxf2#; White's Qe2 would cover f2.
    const c = new Chess('rnb1kbnr/pppp1ppp/8/4p3/2B1P2q/8/PPPP1PPP/RNBQK1NR w KQkq - 0 3');
    const m = c.move('Qf3');
    expect(extractMoveFacts(m).stoppedMateThreat).toBeDefined();
  });
});

describe('tagging mistakes', () => {
  const facts = (over = {}) => ({ allowedMates: [], hangingOwn: [], hangingOwnAll: [], hangingOwnBefore: [], pinsOwn: [], kingSafety: {}, ...over });
  it('tags hung pieces and allowed mates', () => {
    expect(tagMistake({ facts: facts({ hangingOwn: [{ value: 3, square: 'f3' }] }), phase: 'middlegame' })).toContain('hung-piece');
    expect(tagMistake({ facts: facts({ allowedMates: ['Qh4#'] }), phase: 'middlegame' })).toContain('allowed-mate');
  });
  it('tags missed tactics from the best move', () => {
    expect(tagMistake({ facts: facts(), best: { fork: { targets: [] } }, phase: 'middlegame' })).toContain('missed-tactic');
  });
  it('always returns at least one tag', () => {
    expect(tagMistake({ facts: facts(), phase: 'endgame' })).toEqual(['endgame-technique']);
    expect(tagMistake({ facts: facts(), phase: 'middlegame' })).toEqual(['positional-slip']);
  });
});

describe('opening book', () => {
  it('knows the Sicilian and its continuations', () => {
    const c = new Chess();
    c.move('e4');
    c.move('c5');
    expect(lookupBook(openings, c.fen())?.[1]).toMatch(/Sicilian/);
    const next = bookMovesFrom(openings, c.fen(), 50).map((m) => m.san);
    expect(next).toContain('Nf3');
    // the most-travelled continuation is the main line, not an obscure side-line
    expect(bookMovesFrom(openings, c.fen(), 3).map((m) => m.san)).toContain('Nf3');
  });
  it('does not know nonsense', () => {
    const c = new Chess();
    c.move('a3');
    c.move('h6');
    c.move('a4');
    c.move('h5');
    expect(lookupBook(openings, c.fen())).toBeNull();
  });
});

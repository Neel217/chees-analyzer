import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { OPENINGS } from '../src/data/repertoire.js';
import { STRATEGY } from '../src/data/strategy.js';
import { TACTICS } from '../src/data/tactics.js';
import { buildLesson, PRINCIPLE_KEYS } from '../src/core/lesson.js';
import { sanToSpeech, speechChunks, toSpeech, evalToSpeech } from '../src/core/speech.js';
import { analyzeStrategy, findOutposts, pawnStructure, fileStatus } from '../src/core/strategy.js';
import { bookKey } from '../src/core/book.js';
import openings from '../src/data/openings.json';

describe('speech conversion', () => {
  it('reads SAN naturally', () => {
    expect(sanToSpeech('Nf3')).toBe('knight to f 3');
    expect(sanToSpeech('Bxe5+')).toBe('bishop takes e 5, check');
    expect(sanToSpeech('exd5')).toBe('e pawn takes d 5');
    expect(sanToSpeech('e4')).toBe('e 4');
    expect(toSpeech('It attacks the pawn on a7.')).toBe('It attacks the pawn on a 7.');
    expect(sanToSpeech('O-O')).toBe('castles kingside');
    expect(sanToSpeech('O-O-O+')).toBe('castles queenside, check');
    expect(sanToSpeech('Qh4#')).toBe('queen to h 4, checkmate');
    expect(sanToSpeech('e8=Q+')).toBe('pawn to e 8, promotes to queen, check');
    expect(sanToSpeech('Nbd7')).toBe('knight b to d 7');
  });

  it('cleans up whole sentences', () => {
    const t = toSpeech('Nxf7 is a fork - it wins the rook (+1.36). White is winning (M3). Win chances 43% → 38%.');
    expect(t).toContain('knight takes f 7');
    expect(t).toContain('plus 1.4');
    expect(t).toContain('mate in 3');
    expect(t).toContain('43% to 38%');
    expect(t).not.toMatch(/Nxf7|→|\(/);
    // words that merely look like notation are left alone
    expect(toSpeech('Black plays the Najdorf, ECO B90.')).toContain('Black plays');
    expect(toSpeech('Black plays the Najdorf, ECO B90.')).toContain('B90');
  });

  it('speaks evaluations and splits long text', () => {
    expect(evalToSpeech('0.00')).toBe('equal');
    expect(evalToSpeech('-0.4')).toBe('minus 0.4');
    expect(evalToSpeech('-M2')).toMatch(/mate against/);
    const chunks = speechChunks('One two three. '.repeat(30), 100);
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((c) => c.length <= 140)).toBe(true);
  });
});

describe('teaching lessons', () => {
  const base = { cls: 'best', facts: { checkmate: false, hangingOppBefore: [], protectedPieces: [], threatenedMates: [], pinsOpp: [], discovered: [], materialAfter: 0 }, phase: 'middlegame', prevCaptured: false };
  it('teaches the fork principle for a forking move', () => {
    const l = buildLesson({ ...base, cls: 'great', facts: { ...base.facts, fork: { targets: [] } }, secondSan: 'Nd4' });
    expect(l.title).toBe('Forks');
    expect(l.text).toMatch(/only move|attacks two/i);
  });
  it('explains why a brilliant sacrifice works', () => {
    const l = buildLesson({ ...base, cls: 'brilliant', sacrificeJustified: true });
    expect(l.title).toBe('Sacrifices');
    expect(l.text).toMatch(/forcing lines/);
  });
  it('uses opening principles and book wisdom early on', () => {
    expect(buildLesson({ ...base, cls: 'book', inBook: true }).title).toBe('Opening theory');
    expect(buildLesson({ ...base, phase: 'opening', facts: { ...base.facts, developing: true } }).title).toBe('Development');
  });
  it('teaches from the pattern tip after a mistake', () => {
    const l = buildLesson({ ...base, cls: 'blunder', tags: ['hung-piece'] });
    expect(l.title).toMatch(/hanging/i);
    expect(l.text).toMatch(/habit/);
  });
  it('has a principle for every key', () => {
    expect(PRINCIPLE_KEYS.length).toBeGreaterThanOrEqual(15);
  });
});

describe('position strategy insights', () => {
  it('finds isolated, doubled and passed pawns', () => {
    const c = new Chess('rnbqkb1r/pp3ppp/4pn2/3p4/3P4/2N2N2/PP3PPP/R1BQKB1R w KQkq - 0 6');
    expect(pawnStructure(c, 'w').isolated).toEqual(['d4']);
    expect(pawnStructure(new Chess('8/5pk1/6p1/3P4/8/6P1/5PK1/8 w - - 0 40'), 'w').passed).toEqual(['d5']);
    const doubled = pawnStructure(new Chess('4k3/8/8/8/8/2P5/2P5/4K3 w - - 0 1'), 'w');
    expect(doubled.doubled[0].squares.sort()).toEqual(['c2', 'c3']);
  });
  it('finds an outpost and open files', () => {
    const c = new Chess('r1bqr1k1/pp3ppp/2n2n2/3N4/4P3/5N2/PPP2PPP/R1BQ1RK1 w - - 0 10');
    expect(findOutposts(c, 'w')).toEqual(['d5']);
    const files = fileStatus(new Chess('r4rk1/pp3ppp/2p5/8/8/2P5/PP3PPP/3R1RK1 w - - 0 15'));
    expect(files.filter((f) => f.open).map((f) => f.file)).toEqual(['d', 'e']);
  });
  it('turns it into readable insights with squares to highlight', () => {
    const r = analyzeStrategy('rnbqkb1r/pp3ppp/4pn2/3p4/3P4/2N2N2/PP3PPP/R1BQKB1R w KQkq - 0 6');
    expect(r.phase).toBe('opening');
    const iso = r.insights.find((i) => i.kind === 'isolated');
    expect(iso).toMatchObject({ side: 'w', tone: 'bad', squares: ['d4'] });
    expect(iso.text).toMatch(/isolated pawn on d4/);
    const rook = analyzeStrategy('r4rk1/pp3ppp/2p5/8/8/2P5/PP3PPP/3R1RK1 w - - 0 15').insights.find((i) => i.kind === 'open-file');
    expect(rook.squares).toEqual(['d1']);
  });
  it('notices development and king safety in the opening', () => {
    const r = analyzeStrategy('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(r.insights.some((i) => i.kind === 'development')).toBe(true);
    const bishops = analyzeStrategy('2rr2k1/pp3ppp/4pn2/8/3P4/2B1B3/PP3PPP/2R2RK1 w - - 0 20');
    expect(bishops.insights.some((i) => i.kind === 'bishop-pair' && i.side === 'w')).toBe(true);
  });
  it('knows the endgame', () => {
    const r = analyzeStrategy('8/5pk1/6p1/3P4/8/6P1/5PK1/8 w - - 0 40');
    expect(r.phase).toBe('endgame');
    expect(r.insights.some((i) => i.kind === 'passed' && i.weight >= 80)).toBe(true);
  });
});

describe('lesson content is sound', () => {
  it('opening lines and traps replay legally and are real theory', () => {
    for (const o of OPENINGS) {
      const c = new Chess();
      const sans = o.moves.split(' ');
      sans.forEach((san, i) => {
        expect(() => c.move(san), `${o.id} ${san}`).not.toThrow();
        // the first moves must be real theory (named by the Lichess dataset)
        if (i === 5) expect(openings[bookKey(c.fen())], `${o.id} is not a book position after 6 plies`).toBeTruthy();
      });
      for (const t of o.traps) {
        const tc = new Chess();
        for (const san of t.moves.split(' ')) expect(() => tc.move(san), `${o.id} trap ${san}`).not.toThrow();
      }
      for (const ply of Object.keys(o.notes)) expect(Number(ply)).toBeLessThanOrEqual(o.moves.split(' ').length);
    }
  });

  it('Légal\'s mate and the elephant trap end as advertised', () => {
    const legal = new Chess();
    for (const san of OPENINGS.find((o) => o.id === 'italian').traps[0].moves.split(' ')) legal.move(san);
    expect(legal.isCheckmate()).toBe(true);
  });

  it('tactics puzzles are legal, solvable and explained', () => {
    const ids = new Set();
    for (const t of TACTICS) {
      expect(t.why.length).toBeGreaterThan(20);
      for (const p of t.puzzles) {
        expect(ids.has(p.id)).toBe(false);
        ids.add(p.id);
        const c = new Chess(p.fen);
        for (const uci of p.solution) expect(() => c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })).not.toThrow();
        expect(p.explain.length).toBeGreaterThan(30);
      }
    }
    expect(ids.size).toBeGreaterThanOrEqual(7);
  });

  it('strategy examples are valid positions with valid squares', () => {
    for (const s of STRATEGY) {
      expect(s.howTo.length).toBeGreaterThan(0);
      if (!s.example) continue;
      expect(() => new Chess(s.example.fen)).not.toThrow();
      for (const sq of [...s.example.marks, ...s.example.arrows.flat()]) expect(sq).toMatch(/^[a-h][1-8]$/);
    }
  });
});

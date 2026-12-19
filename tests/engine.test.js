// Integration test: drives the real Stockfish WASM build through the full pipeline.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { famousById } from '../src/data/famous.js';
import { parseGame } from '../src/core/game.js';
import { analyzeGame, analyzePosition, analyzeMoves, deserializePositions, serializePositions } from '../src/core/analyze.js';
import { startNodeEngine } from '../scripts/lib/node-engine.mjs';

let engine;
let engine2;
beforeAll(async () => {
  [engine, engine2] = await Promise.all([startNodeEngine({ multiPv: 3 }), startNodeEngine({ multiPv: 3 })]);
}, 60_000);
afterAll(() => {
  engine?.dispose();
  engine2?.dispose();
});

describe('stockfish integration', () => {
  it('reports its identity and finds a mate in one', async () => {
    expect(engine.id).toMatch(/Stockfish/i);
    const pos = await analyzePosition(engine, '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', { depth: 8, movetime: 3000 });
    expect(pos.lines[0].pv[0]).toBe('a1a8');
    expect(pos.lines[0].mate).toBe(1);
    expect(pos.winWhite).toBe(100);
  }, 30_000);

  it('normalises scores to White\'s point of view', async () => {
    // Black is a queen up with Black to move: engine says +big for the side to move, we expect negative for White.
    const pos = await analyzePosition(engine, '4k3/8/8/8/8/8/q7/4K3 b - - 0 1', { depth: 8, movetime: 3000 });
    expect(pos.winWhite).toBeLessThan(10);
  }, 30_000);

  it('handles terminal positions without searching', async () => {
    const mated = await analyzePosition(engine, 'R5k1/5ppp/8/8/8/8/8/4K3 b - - 0 1', { depth: 8 });
    expect(mated.terminal).toBe('checkmate');
    expect(mated.winWhite).toBe(100);
  });

  it('analyses the Opera Game and spots the queen sacrifice', async () => {
    const game = parseGame(famousById('opera-game').pgn);
    const seen = [];
    // Two engines in a pool: results must still arrive complete and in game order.
    const { moves, positions, summary } = await analyzeGame(game, [engine, engine2], {
      depth: 12,
      movetime: 12000, // depth-bound, not time-bound, so the result doesn't depend on CPU load
      onMove: (i) => seen.push(i),
    });
    expect(moves).toHaveLength(game.moves.length);
    expect(seen).toEqual(game.moves.map((_, i) => i));

    const qb8 = moves.find((m) => m.san === 'Qb8+');
    expect(qb8.cls).toBe('brilliant');
    expect(qb8.coach_comment).toMatch(/Qb8\+/);
    expect(qb8.coach_comment).toMatch(/sacrifice|Brilliant|material/i);
    const mate = moves.at(-1);
    expect(mate.san).toBe('Rd8#');
    expect(mate.coach_comment).toMatch(/Checkmate/);

    // Both sides play accurately here (~91% each), so which one is ahead varies run to run; only check the numbers are sane.
    for (const side of ['w', 'b']) {
      expect(summary.sides[side].accuracy).toBeGreaterThan(60);
      expect(summary.sides[side].accuracy).toBeLessThanOrEqual(100);
    }

    // Cache round-trip reproduces identical judgements.
    const restored = deserializePositions(game, JSON.parse(JSON.stringify(serializePositions(positions))));
    const again = analyzeMoves(game, restored);
    expect(again.map((m) => m.cls)).toEqual(moves.map((m) => m.cls));
  }, 120_000);

  it('can be cancelled mid-game', async () => {
    const game = parseGame(famousById('immortal-game').pgn);
    const controller = new AbortController();
    const run = analyzeGame(game, [engine, engine2], {
      depth: 12,
      movetime: 2000,
      signal: controller.signal,
      onProgress: ({ done }) => done >= 3 && controller.abort(),
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    // The engines must be usable again straight away.
    const pos = await analyzePosition(engine, '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', { depth: 6, movetime: 2000 });
    expect(pos.lines[0].pv[0]).toBe('a1a8');
  }, 60_000);
});

// ---------------------------------------------------------------- platform features (real engine)
import { Chess } from 'chess.js';
import openings from '../src/data/openings.json';
import { analyzeMove } from '../src/core/analyze.js';
import { buildCoachPacket, PACKET_SCHEMA } from '../src/core/packet.js';
import { botById } from '../src/play/bots.js';
import { PlaySession } from '../src/play/session.js';
import { buildGameRecord, buildPuzzles } from '../src/training/record.js';
import { parseInfoLine } from '../src/engine/uci-client.js';

describe('platform features', () => {
  it('parses UCI info lines', () => {
    expect(parseInfoLine('info depth 12 seldepth 18 multipv 2 score cp 34 nodes 1000 nps 5000 pv e2e4 e7e5')).toMatchObject({ depth: 12, multipv: 2, cp: 34, pv: ['e2e4', 'e7e5'] });
    expect(parseInfoLine('info depth 5 multipv 1 score mate -3 pv a1a8')).toMatchObject({ mate: -3 });
    expect(parseInfoLine('info depth 5 multipv 1 score cp 40 lowerbound pv a1a8')).toBeNull();
    expect(parseInfoLine('info string hello')).toBeNull();
  });

  it('explains a fork in plain English', async () => {
    const fen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';
    const c = new Chess(fen);
    const move = c.move('Nc7+');
    const before = await analyzePosition(engine, fen, { depth: 10, movetime: 3000 });
    const after = await analyzePosition(engine, move.after, { depth: 10, movetime: 3000 });
    const m = analyzeMove({ index: 0, move, before, after });
    expect(m.facts.fork).not.toBeNull();
    expect(m.coach_comment).toMatch(/forks/);
  }, 30_000);

  it('flags opening book, the exit move, Elo, phases and builds a coach packet + trainer data', async () => {
    const game = parseGame(famousById('immortal-game').pgn);
    const { moves, positions, summary } = await analyzeGame(game, [engine, engine2], { depth: 12, movetime: 12000, openings, userColor: 'b' });

    expect(moves.slice(0, 3).map((m) => m.cls)).toEqual(['book', 'book', 'book']);
    expect(moves.find((m) => m.inBook === false).leftBook).toBe(true);
    expect(summary.sides.w.leftBook).toMatchObject({ san: expect.any(String) });
    expect(summary.opening.name).toMatch(/King's Gambit/);
    expect(summary.sides.w.estimatedElo).toBeGreaterThan(300);
    expect(Object.keys(summary.sides.w.phases)).toEqual(['opening', 'middlegame', 'endgame']);
    // Every move carries the fields the UI relies on.
    for (const m of moves) {
      expect(typeof m.coach_comment).toBe('string');
      expect(m.coach_comment.length).toBeGreaterThan(10);
      expect(['opening', 'middlegame', 'endgame']).toContain(m.phase);
    }

    const packet = buildCoachPacket({ game, positions, moves, summary, engine: { name: 'Stockfish', depth: 12 }, userColor: 'b', title: 'Immortal' });
    expect(packet.schema).toBe(PACKET_SCHEMA);
    expect(packet.criticalMoments.length).toBeGreaterThan(0);
    expect(packet.criticalMoments.length).toBeLessThanOrEqual(14);
    expect(packet.winPercentByPly).toHaveLength(game.fens.length);
    expect(JSON.parse(JSON.stringify(packet)).players.black.counts).toBeDefined();
    expect(JSON.stringify(packet).length).toBeLessThan(60_000); // "compact"

    const record = buildGameRecord({ id: 'g', title: 'Immortal', source: 'pgn', game, moves, summary, userColor: 'b', depth: 12 });
    expect(record).toMatchObject({ color: 'b', result: 'loss' });
    const puzzles = buildPuzzles({ gameId: 'g', title: 'Immortal', moves, positions, userColor: 'b' });
    for (const p of puzzles) {
      expect(p.side).toBe('b');
      expect(['mistake', 'blunder', 'missed']).toContain(p.cls);
      expect(new Chess(p.fen).moves({ verbose: true }).some((mv) => mv.from + mv.to + (mv.promotion || '') === p.bestUci)).toBe(true);
    }
  }, 120_000);

  it('plays real bot moves at different strengths', async () => {
    for (const id of ['rookie', 'improver', 'master']) {
      const level = { ...botById(id), movetime: 150 };
      const s = new PlaySession({ engine, level, userColor: 'w' });
      s.userMove({ from: 'e2', to: 'e4' });
      const reply = await s.botMove();
      expect(reply, id).not.toBeNull();
      expect(new Chess(s.fen).history()).toEqual([]);
      expect(s.history).toHaveLength(2);
    }
    // restore full-strength analysis settings for any later test
    await engine.setOptions({ UCI_LimitStrength: 'false', MultiPV: 3 });
  }, 60_000);
});

describe('multi-threaded build', () => {
  it('runs with several threads and finds the same mate (the threaded engine files are healthy)', async () => {
    const mt = await startNodeEngine({ variant: 'multi', threads: 3, multiPv: 2, hashMb: 32 });
    try {
      expect(mt.id).toMatch(/Multithreaded/i);
      expect(mt.threads).toBe(3);
      const pos = await analyzePosition(mt, '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', { depth: 10, movetime: 5000 });
      expect(pos.lines[0].pv[0]).toBe('a1a8');
      expect(pos.lines[0].mate).toBe(1);
      expect(pos.lines).toHaveLength(2);
    } finally {
      mt.dispose();
    }
  }, 60_000);
});

// ---------------------------------------------------------------- takeaways + lessons on a real analysis
import { buildTakeaways, tacticsInGame } from '../src/core/takeaways.js';
import { TACTICS as TACTIC_LESSONS } from '../src/data/tactics.js';
import { winForColor } from '../src/core/classify.js';

describe('takeaways and learning content (real engine)', () => {
  it('writes a game summary with takeaways, a turning point and next steps; every move carries a lesson', async () => {
    const game = parseGame(famousById('immortal-game').pgn);
    const { moves, positions, summary } = await analyzeGame(game, [engine, engine2], { depth: 12, movetime: 12000, openings });
    for (const m of moves) {
      expect(m.lesson.title.length).toBeGreaterThan(2);
      expect(m.lesson.text.length).toBeGreaterThan(20);
    }
    const t = buildTakeaways({ game, moves, positions, summary, userColor: 'b', title: 'Immortal' });
    expect(t.headline).toMatch(/^You lost as Black/);
    expect(t.takeaways.length).toBeGreaterThan(1);
    expect(t.takeaways.length).toBeLessThanOrEqual(6);
    expect(t.turningPoint).toMatchObject({ ply: expect.any(Number) });
    expect(t.nextSteps.some((s) => s.quiz)).toBe(true);
    for (const k of t.takeaways) expect(['good', 'bad', 'info', 'turning', 'opening']).toContain(k.kind);
    // neutral version (no side chosen)
    const neutral = buildTakeaways({ game, moves, positions, summary, userColor: null });
    expect(neutral.headline).toMatch(/White won/);
    // tactics found in the game
    const found = tacticsInGame(moves);
    expect(found.some((x) => x.kind === 'mate')).toBe(true);
  }, 120_000);

  it('Stockfish agrees with every tactics puzzle solution', async () => {
    for (const theme of TACTIC_LESSONS) {
      for (const p of theme.puzzles) {
        const turn = new Chess(p.fen).turn();
        const pos = await analyzePosition(engine, p.fen, { depth: 14, movetime: 6000 });
        const best = Math.max(...pos.lines.map((l) => winForColor(l, turn)));
        const mine = pos.lines.find((l) => l.pv[0] === p.solution[0]);
        const ok = mine ? winForColor(mine, turn) >= best - 3 : pos.lines[0].pv[0] === p.solution[0];
        expect(ok, `${theme.id}/${p.id}`).toBe(true);
      }
    }
  }, 120_000);
});

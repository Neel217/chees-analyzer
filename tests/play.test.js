import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { BOT_LEVELS, botById, botOptions, botSearch, pickSampledMove } from '../src/play/bots.js';
import { PlaySession } from '../src/play/session.js';

const seq = (...values) => {
  let i = 0;
  return () => values[i++ % values.length];
};
const fakeEngine = (uci) => ({
  calls: [],
  async newGame() {},
  async setOptions(o) {
    this.calls.push(o);
  },
  async analyze() {
    return { lines: [{ multipv: 1, cp: 20, pv: [uci] }], bestmove: uci };
  },
  stop() {},
});

describe('bot levels', () => {
  it('span 800 to 2800+ in ascending order with sane options', () => {
    const elos = BOT_LEVELS.map((b) => b.elo);
    expect(elos[0]).toBe(800);
    expect([...elos].sort((a, b) => a - b)).toEqual(elos);
    expect(elos.at(-1)).toBeGreaterThanOrEqual(2800);
    for (const level of BOT_LEVELS.filter((b) => b.mode === 'limit')) {
      expect(botOptions(level)).toMatchObject({ UCI_LimitStrength: 'true', UCI_Elo: level.elo });
      expect(botOptions(level).UCI_Elo).toBeGreaterThanOrEqual(1320);
    }
    expect(botOptions(botById('rookie')).MultiPV).toBeGreaterThan(1);
    expect(botOptions(botById('max')).UCI_LimitStrength).toBe('false');
    expect(botSearch(botById('rookie')).depth).toBeLessThan(botSearch(botById('master')).depth);
  });
});

describe('beginner move sampling', () => {
  const lines = [
    { cp: 100, pv: ['e2e4'] },
    { cp: 60, pv: ['d2d4'] },
    { cp: -200, pv: ['a2a3'] },
  ];
  const level = { temperature: 100, slipChance: 0 };
  it('usually plays the best move', () => {
    let best = 0;
    let n = 0;
    let seed = 1;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 400; i++, n++) if (pickSampledMove(lines, level, rng) === 'e2e4') best++;
    expect(best / n).toBeGreaterThan(0.55);
    expect(best / n).toBeLessThan(0.95);
  });
  it('slips to a worse move when the dice say so', () => {
    expect(pickSampledMove(lines, { ...level, slipChance: 1 }, seq(0, 0))).toBe('d2d4');
  });
  it('never slips away from a mate in one', () => {
    const mate = [{ mate: 1, pv: ['a1a8'] }, { cp: 50, pv: ['h2h3'] }];
    expect(pickSampledMove(mate, { temperature: 100, slipChance: 1 }, seq(0, 0))).toBe('a1a8');
  });
  it('handles empty and single-line input', () => {
    expect(pickSampledMove([], level)).toBeNull();
    expect(pickSampledMove([{ cp: 0, pv: ['g1f3'] }], level)).toBe('g1f3');
  });
});

describe('PlaySession', () => {
  it('plays a user move and the bot reply', async () => {
    const s = new PlaySession({ engine: fakeEngine('e7e5'), level: botById('improver'), userColor: 'w' });
    expect(s.isUserTurn).toBe(true);
    expect(s.userMove({ from: 'e2', to: 'e4' }).san).toBe('e4');
    expect(s.isUserTurn).toBe(false);
    const reply = await s.botMove();
    expect(reply.san).toBe('e5');
    expect(s.isUserTurn).toBe(true);
    expect(s.engine.calls[0]).toMatchObject({ UCI_LimitStrength: 'true', UCI_Elo: 1400 });
  });

  it('rejects illegal moves and moves out of turn', () => {
    const s = new PlaySession({ engine: fakeEngine('e7e5'), level: botById('club'), userColor: 'w' });
    expect(s.userMove({ from: 'e2', to: 'e5' })).toBeNull();
    s.userMove({ from: 'e2', to: 'e4' });
    expect(s.userMove({ from: 'd2', to: 'd4' })).toBeNull();
  });

  it('survives an illegal engine answer by playing a legal move', async () => {
    const s = new PlaySession({ engine: fakeEngine('a1a8'), level: botById('club'), userColor: 'w' });
    s.userMove({ from: 'e2', to: 'e4' });
    const reply = await s.botMove();
    expect(reply).not.toBeNull();
    expect(new Chess(s.fen).history()).toEqual([]);
  });

  it('lets the bot open when the user is Black', async () => {
    const s = new PlaySession({ engine: fakeEngine('e2e4'), level: botById('club'), userColor: 'b' });
    expect(s.isUserTurn).toBe(false);
    expect((await s.botMove()).san).toBe('e4');
    expect(s.isUserTurn).toBe(true);
  });

  it('takes back to the user\'s previous turn', async () => {
    const s = new PlaySession({ engine: fakeEngine('e7e5'), level: botById('club'), userColor: 'w' });
    s.userMove({ from: 'e2', to: 'e4' });
    await s.botMove();
    expect(s.takeBack()).toBe(2);
    expect(s.history).toHaveLength(0);
    expect(s.takeBack()).toBe(0);
  });

  it('detects checkmate, resignation and draws', () => {
    const fresh = new PlaySession({ engine: fakeEngine('x'), level: botById('club'), userColor: 'w' });
    expect(fresh.status()).toMatchObject({ over: false, result: '*' });
    const done = new PlaySession({ engine: fakeEngine('x'), level: botById('club'), userColor: 'w', startFen: 'R5k1/5ppp/8/8/8/8/8/4K3 b - - 0 1' });
    expect(done.status()).toMatchObject({ over: true, result: '1-0', reason: 'checkmate' });
    expect(done.outcome()).toBe('win');
    const stale = new PlaySession({ engine: fakeEngine('x'), level: botById('club'), userColor: 'b', startFen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' });
    expect(stale.status()).toMatchObject({ over: true, result: '1/2-1/2', reason: 'stalemate' });
    const r = new PlaySession({ engine: fakeEngine('x'), level: botById('club'), userColor: 'w' });
    r.resign();
    expect(r.status()).toMatchObject({ over: true, result: '0-1', reason: 'resignation' });
    expect(r.outcome()).toBe('loss');
  });

  it('starts from any position and exports a replayable PGN', async () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const s = new PlaySession({ engine: fakeEngine('g8f6'), level: botById('club'), userColor: 'w', startFen: fen, userName: 'Me' });
    s.userMove({ from: 'f1', to: 'b5' });
    await s.botMove();
    const pgn = s.pgn('Bot');
    expect(pgn).toContain('[FEN "' + fen + '"]');
    expect(pgn).toContain('Bb5 Nf6');
    expect(pgn).toContain('[White "Me"]');
  });

  it('flags promotions', () => {
    const s = new PlaySession({ engine: fakeEngine('x'), level: botById('club'), userColor: 'w', startFen: '8/P6k/8/8/8/8/8/K7 w - - 0 1' });
    expect(s.isPromotion('a7', 'a8')).toBe(true);
    expect(s.isPromotion('a1', 'a2')).toBe(false);
    expect(s.legalDests('a7')).toEqual(['a8']);
  });
});

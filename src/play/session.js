// A game against a bot (or a "finish this position" sparring game from any FEN).
import { Chess } from 'chess.js';
import { botOptions, botSearch, pickSampledMove } from './bots.js';

export class PlaySession {
  /**
   * @param {{engine: import('../engine/uci-client.js').UciEngine, level: object, userColor: 'w'|'b', startFen?: string|null, rng?: () => number, userName?: string}} o
   */
  constructor({ engine, level, userColor, startFen = null, rng = Math.random, userName = 'You' }) {
    this.engine = engine;
    this.level = level;
    this.userColor = userColor;
    this.startFen = startFen;
    this.rng = rng;
    this.userName = userName;
    this.chess = startFen ? new Chess(startFen) : new Chess();
    this.resigned = null; // 'w' | 'b' = the side that resigned
    this.thinking = false;
    this.prepared = false;
  }

  get fen() {
    return this.chess.fen();
  }
  get turn() {
    return this.chess.turn();
  }
  get isUserTurn() {
    return !this.status().over && this.chess.turn() === this.userColor;
  }
  get history() {
    return this.chess.history({ verbose: true });
  }

  /** Configure the engine for this bot (call once before the first bot move). */
  async prepare() {
    await this.engine.newGame();
    await this.engine.setOptions(botOptions(this.level));
    this.prepared = true;
  }

  legalDests(square) {
    return [...new Set(this.chess.moves({ square, verbose: true }).map((m) => m.to))];
  }

  isPromotion(from, to) {
    const piece = this.chess.get(from);
    if (piece?.type !== 'p') return false;
    return (piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1');
  }

  /** Play the user's move; returns the verbose move or null if illegal / not their turn. */
  userMove({ from, to, promotion }) {
    if (this.status().over || this.chess.turn() !== this.userColor) return null;
    try {
      return this.chess.move({ from, to, promotion: promotion ?? 'q' });
    } catch {
      return null;
    }
  }

  /** Ask the engine for the bot's reply and play it. */
  async botMove() {
    if (this.status().over || this.chess.turn() === this.userColor) return null;
    if (!this.prepared) await this.prepare();
    this.thinking = true;
    try {
      const fen = this.chess.fen();
      const res = await this.engine.analyze(fen, botSearch(this.level));
      let uci = this.level.mode === 'sample' ? pickSampledMove(res.lines, this.level, this.rng) : res.bestmove ?? res.lines[0]?.pv?.[0];
      let move = null;
      if (this.chess.fen() !== fen) return null; // the position changed (takeback / resign) while thinking
      if (uci) {
        try {
          move = this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        } catch {
          move = null;
        }
      }
      if (!move) {
        // Engine hiccup: never leave the game stuck.
        const legal = this.chess.moves({ verbose: true });
        if (!legal.length) return null;
        const pick = legal[Math.floor(this.rng() * legal.length)];
        move = this.chess.move({ from: pick.from, to: pick.to, promotion: pick.promotion });
      }
      return move;
    } finally {
      this.thinking = false;
    }
  }

  /** Take back to the user's previous turn. Returns the number of plies undone (0 if there is nothing to undo). */
  takeBack() {
    if (this.resigned) return 0;
    const need = this.chess.turn() === this.userColor ? 2 : 1; // bot's reply + the user's move, or just the user's move
    if (this.chess.history().length < need) return 0;
    for (let i = 0; i < need; i++) this.chess.undo();
    return need;
  }

  resign() {
    this.resigned = this.userColor;
    this.engine.stop();
  }

  status() {
    if (this.resigned) {
      return { over: true, result: this.resigned === 'w' ? '0-1' : '1-0', reason: 'resignation' };
    }
    const c = this.chess;
    if (c.isCheckmate()) return { over: true, result: c.turn() === 'w' ? '0-1' : '1-0', reason: 'checkmate' };
    if (c.isStalemate()) return { over: true, result: '1/2-1/2', reason: 'stalemate' };
    if (c.isInsufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
    if (c.isThreefoldRepetition()) return { over: true, result: '1/2-1/2', reason: 'threefold repetition' };
    if (c.isDraw()) return { over: true, result: '1/2-1/2', reason: 'the fifty-move rule' };
    return { over: false, result: '*', reason: '' };
  }

  /** Outcome from the user's point of view: 'win' | 'loss' | 'draw' | null while playing. */
  outcome() {
    const s = this.status();
    if (!s.over) return null;
    if (s.result === '1/2-1/2') return 'draw';
    return (s.result === '1-0') === (this.userColor === 'w') ? 'win' : 'loss';
  }

  pgn(botName) {
    const c = new Chess(this.startFen ?? undefined);
    for (const m of this.history) c.move({ from: m.from, to: m.to, promotion: m.promotion });
    const status = this.status();
    const white = this.userColor === 'w' ? this.userName : botName;
    const black = this.userColor === 'b' ? this.userName : botName;
    const headers = { Event: this.startFen ? 'Sparring from a position' : 'Play vs bot', Site: 'Chess Coach', Date: new Date().toISOString().slice(0, 10).replaceAll('-', '.'), White: white, Black: black, Result: status.result };
    for (const [k, v] of Object.entries(headers)) c.setHeader(k, v);
    if (this.startFen) {
      c.setHeader('SetUp', '1');
      c.setHeader('FEN', this.startFen);
    }
    return c.pgn();
  }
}

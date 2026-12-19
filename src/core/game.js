// PGN -> a flat, engine-friendly game description.
import { Chess } from 'chess.js';

/**
 * @typedef {object} Game
 * @property {Record<string,string>} headers
 * @property {string} startFen
 * @property {import('chess.js').Move[]} moves   verbose chess.js moves (have before/after FEN)
 * @property {string[]} fens                      fens[i] is the position before move i; fens[moves.length] is the final one
 * @property {string} result
 */

/** Parse a single-game PGN. Throws a user-readable Error when it is invalid. */
export function parseGame(pgn) {
  const text = String(pgn ?? '').trim();
  if (!text) throw new Error('The PGN is empty.');
  if (text.length > 200_000) throw new Error('That PGN is too large.');
  const chess = new Chess();
  try {
    chess.loadPgn(text);
  } catch (err) {
    throw new Error(`Could not read that PGN: ${err.message ?? err}`);
  }
  const moves = chess.history({ verbose: true });
  if (!moves.length) throw new Error('That PGN contains no moves.');
  const headers = chess.header();
  const startFen = moves[0].before;
  const fens = [startFen, ...moves.map((m) => m.after)];
  return { headers, startFen, moves, fens, result: headers.Result || '*' };
}

export function uciOf(move) {
  return move.from + move.to + (move.promotion || '');
}

/** "1-0" -> "White won" etc. */
export function describeResult(result) {
  if (result === '1-0') return 'White won';
  if (result === '0-1') return 'Black won';
  if (result === '1/2-1/2') return 'Draw';
  return 'Unfinished';
}

/** Full-move number a verbose move was played on (reads it from the FEN before the move). */
export function moveNumberOf(move) {
  return Number(move.before.split(' ')[5]) || 1;
}

/** "12." for White's move, "12..." for Black's. */
export function moveLabel(move) {
  return `${moveNumberOf(move)}${move.color === 'w' ? '.' : '...'}`;
}

/**
 * Pick the first game out of a multi-game PGN export.
 * @returns {{pgn: string, count: number}}
 */
export function firstGameOf(text) {
  const normalised = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  const parts = normalised.split(/\n\s*\n(?=\[Event\s)/);
  return { pgn: parts[0], count: parts.length };
}

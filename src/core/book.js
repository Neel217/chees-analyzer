// Opening-book helpers on top of the generated openings.json map.
import { Chess } from 'chess.js';

/** Key used to look a position up in the opening book (placement + turn + castling). */
export const bookKey = (fen) => fen.split(' ').slice(0, 3).join(' ');

/** [eco, name, transit(0|1), lineCount] for a position, or null when it isn't in the book. */
export function lookupBook(openings, fen) {
  return openings?.[bookKey(fen)] ?? null;
}

/** SAN of the legal moves from `fen` that stay inside the book (most specific names first). */
export function bookMovesFrom(openings, fen, limit = 4) {
  if (!openings) return [];
  const chess = new Chess(fen);
  const out = [];
  for (const move of chess.moves({ verbose: true })) {
    const entry = openings[bookKey(move.after)];
    if (entry) out.push({ san: move.san, uci: move.from + move.to + (move.promotion || ''), eco: entry[0], name: entry[1], named: entry[2] === 0, lines: entry[3] ?? 1 });
  }
  // Most-travelled continuations first (how many known opening lines pass through the resulting position).
  out.sort((a, b) => b.lines - a.lines || Number(b.named) - Number(a.named));
  return out.slice(0, limit);
}

/** Closest named opening for a position (transit positions inherit their ancestor's name). */
export function openingName(openings, fen) {
  const e = lookupBook(openings, fen);
  return e ? { eco: e[0], name: e[1] } : null;
}

import { Chess } from 'chess.js';

/** Square of the king in check for the side to move, or null. */
export function checkSquareOf(fen) {
  const c = new Chess(fen);
  if (!c.isCheck()) return null;
  for (const row of c.board()) for (const cell of row) if (cell && cell.type === 'k' && cell.color === c.turn()) return cell.square;
  return null;
}

/** Board animation descriptor for a verbose chess.js move (castling moves the rook too). */
export function animationFor(mv, reverse = false) {
  let castle = null;
  if (mv.flags.includes('k') || mv.flags.includes('q')) {
    const rank = mv.color === 'w' ? '1' : '8';
    const king = mv.flags.includes('k');
    castle = { rookFrom: (king ? 'h' : 'a') + rank, rookTo: (king ? 'f' : 'd') + rank };
  }
  if (!reverse) return { from: mv.from, to: mv.to, castle };
  return { from: mv.to, to: mv.from, castle: castle && { rookFrom: castle.rookTo, rookTo: castle.rookFrom } };
}

/** Legal destination squares for the piece on `square` in `fen`. */
export function destsFrom(fen, square) {
  return [...new Set(new Chess(fen).moves({ square, verbose: true }).map((m) => m.to))];
}

export function isPromotionMove(fen, from, to) {
  const piece = new Chess(fen).get(from);
  if (piece?.type !== 'p') return false;
  return (piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1');
}

/** Try to play `from`->`to` in `fen`; returns the verbose move or null. */
export function tryMove(fen, from, to, promotion) {
  try {
    return new Chess(fen).move({ from, to, promotion: promotion ?? 'q' });
  } catch {
    return null;
  }
}

export const uciFromMove = (m) => m.from + m.to + (m.promotion || '');

/** Save a JSON-serialisable object as a file download. */
export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const safeFileName = (text) => String(text || 'game').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'game';

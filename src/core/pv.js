import { Chess } from 'chess.js';

/** Convert a UCI principal variation into SAN, e.g. ['e2e4','e7e5'] -> ['e4','e5'] (stops at the first illegal move). */
export function pvToSan(fen, pv, maxPlies = 8) {
  const chess = new Chess(fen);
  const out = [];
  for (const uci of pv.slice(0, maxPlies)) {
    try {
      out.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return out;
}

/** Full-move number + dots prefix for the first move of a PV ("12." or "12..."). */
export function pvPrefix(fen) {
  const parts = fen.split(' ');
  return `${parts[5]}${parts[1] === 'w' ? '.' : '...'}`;
}

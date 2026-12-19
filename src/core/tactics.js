// Basic tactical fact extraction, built purely on chess.js move generation:
// hanging pieces, checks, mate threats, forks, captures and material swings.
//
// These are deliberately "basic" - they don't see pins or x-rays - but they are
// fast, deterministic and good enough to explain *why* the engine likes or
// dislikes a move in plain language.
import { Chess } from 'chess.js';

export const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const PIECE_NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export const other = (color) => (color === 'w' ? 'b' : 'w');

/** Material (pawn units) for each colour. */
export function material(chess) {
  const total = { w: 0, b: 0 };
  for (const row of chess.board()) {
    for (const cell of row) if (cell) total[cell.color] += PIECE_VALUE[cell.type];
  }
  return total;
}

/** Material from `color`'s point of view (positive = `color` is ahead). */
export function materialDiff(chess, color) {
  const m = material(chess);
  return m[color] - m[other(color)];
}

function* piecesOf(chess, color) {
  for (const row of chess.board()) {
    for (const cell of row) if (cell && cell.color === color) yield cell;
  }
}

/** Same position with a different side to move; null when that is not a sane position. */
export function withTurn(chess, color) {
  if (chess.turn() === color) return chess;
  if (chess.isCheck()) return null; // the side we would hand the move to is giving check to a king that is "in check" already
  const parts = chess.fen().split(' ');
  parts[1] = color;
  parts[3] = '-';
  try {
    return new Chess(parts.join(' '));
  } catch {
    return null;
  }
}

/**
 * Pieces of `color` the opponent could win material on: attacked and either
 * undefended or attacked by something worth less. Kings are never reported.
 */
export function findHanging(chess, color) {
  const opp = other(color);
  const out = [];
  for (const piece of piecesOf(chess, color)) {
    if (piece.type === 'k') continue;
    const attackers = chess.attackers(piece.square, opp);
    if (!attackers.length) continue;
    const defenders = chess.attackers(piece.square, color);
    // A king can't capture a defended piece.
    const usable = attackers.filter((sq) => chess.get(sq).type !== 'k' || defenders.length === 0);
    if (!usable.length) continue;
    const cheapest = Math.min(...usable.map((sq) => PIECE_VALUE[chess.get(sq).type] || 100));
    const value = PIECE_VALUE[piece.type];
    if (defenders.length === 0 || cheapest < value) {
      // Attacked by an equal-value piece and defended = ordinary trade offer, handled above.
      if (piece.type === 'p' && defenders.length > 0) continue;
      out.push({
        square: piece.square,
        type: piece.type,
        value,
        undefended: defenders.length === 0,
        attackerSquares: usable,
      });
    }
  }
  return out.sort((a, b) => b.value - a.value);
}

/** SAN of every move by `color` that would be checkmate if `color` were on the move. */
export function matesInOne(chess, color) {
  if (chess.turn() !== color && chess.isCheck()) return [];
  const c = withTurn(chess, color);
  if (!c) return [];
  try {
    return c.moves({ verbose: true }).filter((m) => m.san.endsWith('#')).map((m) => m.san);
  } catch {
    return [];
  }
}

/**
 * Did `move` (already played; `after` is the resulting position) create a fork -
 * one piece attacking two or more targets it could profitably take?
 */
export function detectFork(after, move) {
  const mover = move.color;
  const opp = other(mover);
  const type = move.promotion || move.piece;
  if (type === 'k') return null;
  const myValue = PIECE_VALUE[type];

  const targets = [];
  for (const piece of piecesOf(after, opp)) {
    if (!after.attackers(piece.square, mover).includes(move.to)) continue;
    if (piece.type === 'k') {
      targets.push({ square: piece.square, type: 'k' });
      continue;
    }
    if (piece.type === 'p') continue; // forking pawns is rarely the point of a move
    const defended = after.attackers(piece.square, opp).length > 0;
    if (!defended || PIECE_VALUE[piece.type] > myValue) {
      targets.push({ square: piece.square, type: piece.type });
    }
  }
  if (targets.length < 2) return null;

  // The forking piece must not simply be captured for free.
  const attackersOfForker = after.attackers(move.to, opp);
  if (attackersOfForker.length) {
    const defended = after.attackers(move.to, mover).length > 0;
    const cheapest = Math.min(...attackersOfForker.map((sq) => PIECE_VALUE[after.get(sq).type] || 100));
    if (!defended || cheapest < myValue) {
      // ...unless the fork includes the king, in which case the opponent must answer the check first.
      if (!targets.some((t) => t.type === 'k')) return null;
    }
  }
  return { piece: type, square: move.to, targets };
}

/**
 * Material swing for `mover` along an engine PV that starts with the opponent's
 * reply from `fenAfterMove`. The swing is measured relative to `diffBefore`
 * (mover's material diff before the move) at the last point the mover has just
 * moved - so a queen sacrificed for a mating attack shows up as a large negative.
 * Returns null when the PV is too short to judge.
 */
export function materialSwingAlongPv(fenAfterMove, pv, mover, diffBefore, maxPlies = 8) {
  if (!pv || pv.length < 2) return null;
  let c;
  try {
    c = new Chess(fenAfterMove);
  } catch {
    return null;
  }
  let lastEvenDiff = null;
  let ply = 0;
  for (const uci of pv.slice(0, maxPlies)) {
    try {
      c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
    ply++;
    if (ply % 2 === 0) lastEvenDiff = materialDiff(c, mover);
  }
  if (lastEvenDiff == null) return null;
  return lastEvenDiff - diffBefore;
}

const FILES = 'abcdefgh';
const DIRS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
DIRS.q = [...DIRS.b, ...DIRS.r];
const sqName = (f, r) => FILES[f] + (r + 1);
const brief = (p) => ({ square: p.square, type: p.type });

/**
 * Pins and skewers against `color`'s pieces. A piece is pinned when an enemy
 * bishop/rook/queen looks through it at something behind it:
 *  - absolute pin: the piece behind is the king (the pinned piece cannot legally move)
 *  - relative pin: the piece behind is worth more
 *  - skewer: the front piece is worth more than the one behind it
 */
export function findPins(chess, color) {
  const opp = other(color);
  const out = [];
  for (const slider of piecesOf(chess, opp)) {
    const dirs = DIRS[slider.type];
    if (!dirs) continue;
    const f0 = FILES.indexOf(slider.square[0]);
    const r0 = Number(slider.square[1]) - 1;
    for (const [df, dr] of dirs) {
      let f = f0 + df;
      let r = r0 + dr;
      let first = null;
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        const raw = chess.get(sqName(f, r));
        const p = raw ? { ...raw, square: sqName(f, r) } : null;
        if (p) {
          if (!first) {
            if (p.color !== color) break;
            first = p;
          } else {
            if (p.color === color && first.type !== 'k' && first.type !== 'p') {
              const vf = PIECE_VALUE[first.type];
              const vs = p.type === 'k' ? 100 : PIECE_VALUE[p.type];
              if (p.type === 'k') out.push({ kind: 'pin', absolute: true, pinned: brief(first), behind: brief(p), by: brief(slider) });
              else if (vs > vf && first.type !== 'p') out.push({ kind: 'pin', absolute: false, pinned: brief(first), behind: brief(p), by: brief(slider) });
              else if (vf > vs && vf >= 5 && vs >= 3) out.push({ kind: 'skewer', absolute: false, pinned: brief(first), behind: brief(p), by: brief(slider) });
            }
            break;
          }
        }
        f += df;
        r += dr;
      }
    }
  }
  return out;
}

const samePin = (a, b) => a.pinned.square === b.pinned.square && a.by.square === b.by.square && a.kind === b.kind;

/**
 * Attacks uncovered by `move` on the mover's *other* pieces' lines (the moved piece unblocked them),
 * limited to targets worth talking about: the king, undefended pieces, or pieces worth more than the attacker.
 */
export function findDiscoveredAttacks(before, after, move) {
  const mover = move.color;
  const opp = other(mover);
  const out = [];
  for (const target of piecesOf(after, opp)) {
    if (target.type === 'p') continue;
    const now = after.attackers(target.square, mover).filter((sq) => sq !== move.to);
    const was = before.attackers(target.square, mover).filter((sq) => sq !== move.from);
    for (const sq of now.filter((s) => !was.includes(s))) {
      const attacker = after.get(sq);
      if (!attacker) continue;
      const defended = after.attackers(target.square, opp).length > 0;
      if (target.type === 'k' || !defended || PIECE_VALUE[target.type] > PIECE_VALUE[attacker.type]) {
        out.push({ attacker: brief({ ...attacker, square: sq }), target: brief(target), check: target.type === 'k' });
      }
    }
  }
  return out;
}

/** Rough king-safety read: castled?, pawn shield, open files, enemy pressure on the king zone. */
export function kingSafety(chess, color) {
  const opp = other(color);
  let king = null;
  for (const p of piecesOf(chess, color)) if (p.type === 'k') king = p;
  if (!king) return { score: 0, castled: false, centre: false, shield: 0, openFiles: 0, pressure: 0 };
  const f = FILES.indexOf(king.square[0]);
  const r = Number(king.square[1]) - 1;
  const home = color === 'w' ? 0 : 7;
  const dir = color === 'w' ? 1 : -1;
  const castled = r === home && (f <= 2 || f >= 6) && f !== 3 && f !== 4;
  const centre = f >= 3 && f <= 4;

  let shield = 0;
  let openFiles = 0;
  for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) {
    let hasPawn = false;
    for (let rr = 0; rr < 8; rr++) {
      const p = chess.get(sqName(ff, rr));
      if (p && p.type === 'p' && p.color === color) {
        hasPawn = true;
        if (rr === r + dir || rr === r + 2 * dir) shield++;
      }
    }
    if (!hasPawn) openFiles++;
  }
  let pressure = 0;
  for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) {
    for (let rr = Math.max(0, r - 1); rr <= Math.min(7, r + 1); rr++) {
      pressure += Math.min(2, chess.attackers(sqName(ff, rr), opp).length);
    }
  }
  const score = (castled ? 1 : 0) + Math.min(shield, 3) - openFiles * 1.5 - pressure * 0.5 - (centre && !castled ? 1.5 : 0);
  return { score, castled, centre, shield, openFiles, pressure, square: king.square };
}

/**
 * Collect everything worth saying about one move.
 * @param {import('chess.js').Move} move  verbose chess.js move (has before/after FENs)
 */
export function extractMoveFacts(move) {
  const before = new Chess(move.before);
  const after = new Chess(move.after);
  const mover = move.color;
  const opp = other(mover);

  const hangingBeforeOwn = findHanging(before, mover);
  const hangingOwnAll = findHanging(after, mover);
  // Only pieces this move newly exposed (or moved into danger) - and not the mover's own
  // capturing piece when it simply traded for something at least as valuable.
  const hangingOwn = hangingOwnAll.filter(
    (h) =>
      !hangingBeforeOwn.some((b) => b.square === h.square && b.type === h.type) &&
      !(h.square === move.to && move.captured && PIECE_VALUE[move.captured] >= h.value),
  );
  const hangingBeforeOpp = findHanging(before, opp);
  const hangingOppAll = findHanging(after, opp);
  const hangingOpp = hangingOppAll.filter(
    (h) => !hangingBeforeOpp.some((b) => b.square === h.square && b.type === h.type),
  );

  const isMate = after.isCheckmate();
  const check = after.isCheck();

  const pinsOppBefore = findPins(before, opp);
  const pinsOpp = findPins(after, opp).filter((p) => !pinsOppBefore.some((b) => samePin(b, p)));
  const pinsOwnBefore = findPins(before, mover);
  const pinsOwn = findPins(after, mover).filter((p) => !pinsOwnBefore.some((b) => samePin(b, p)));

  const discovered = isMate ? [] : findDiscoveredAttacks(before, after, move);

  const ksOwnBefore = kingSafety(before, mover);
  const ksOwnAfter = kingSafety(after, mover);
  const ksOppBefore = kingSafety(before, opp);
  const ksOppAfter = kingSafety(after, opp);

  const mateThreatBefore = before.isCheck() ? [] : matesInOne(before, opp);
  const mateAllowed = !isMate ? matesInOne(after, opp) : [];

  const homeRank = mover === 'w' ? '1' : '8';
  const developing = (move.piece === 'n' || move.piece === 'b') && move.from[1] === homeRank && !move.captured;

  return {
    san: move.san,
    uci: move.from + move.to + (move.promotion || ''),
    color: mover,
    piece: move.piece,
    from: move.from,
    to: move.to,
    captured: move.captured || null,
    promotion: move.promotion || null,
    castle: move.flags.includes('k') ? 'king' : move.flags.includes('q') ? 'queen' : null,
    enPassant: move.flags.includes('e'),
    check,
    checkmate: isMate,
    stalemate: after.isStalemate(),
    hangingOwn,
    hangingOpp,
    hangingOppBefore: hangingBeforeOpp,
    hangingOwnBefore: hangingBeforeOwn,
    hangingOwnAll,
    hangingOppAll,
    // The moved piece was en prise before and no longer is.
    escaped: hangingBeforeOwn.some((h) => h.square === move.from && h.type === move.piece) && !hangingOwnAll.some((h) => h.square === move.to),
    // Pieces that were en prise before and are safe now (excluding the moved piece).
    protectedPieces: hangingBeforeOwn.filter((h) => h.square !== move.from && !hangingOwnAll.some((a) => a.square === h.square && a.type === h.type)),
    threatenedMates: !check && !isMate ? matesInOne(after, mover) : [],
    allowedMates: mateAllowed,
    stoppedMateThreat: mateThreatBefore.length > 0 && mateAllowed.length === 0 && !isMate,
    fork: detectFork(after, move),
    pinsOpp,
    pinsOwn,
    discovered,
    discoveredCheck: discovered.some((d) => d.check),
    kingSafety: {
      own: { before: ksOwnBefore, after: ksOwnAfter },
      opp: { before: ksOppBefore, after: ksOppAfter },
      ownWeakened: ksOwnAfter.score <= ksOwnBefore.score - 2,
      oppExposed: ksOppAfter.score <= ksOppBefore.score - 2 && ksOppAfter.score <= -2,
      // King stuck in the centre, castling rights gone, well into the game.
      uncastledLong: ksOwnAfter.centre && !ksOwnAfter.castled && !(mover === 'w' ? /[KQ]/ : /[kq]/).test(move.after.split(' ')[2]) && Number(move.before.split(' ')[5]) >= 9,
    },
    developing,
    materialBefore: materialDiff(before, mover),
    materialAfter: materialDiff(after, mover),
    legalMoves: before.moves().length,
  };
}

/**
 * Describe a candidate move for the coach: everything extractMoveFacts knows, plus
 * the material the mover gains along the engine line (`pv` starts with this move).
 */
export function describeCandidate(fen, uci, pv = null) {
  if (!uci) return null;
  const c = new Chess(fen);
  let move;
  try {
    move = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
  const facts = extractMoveFacts(move);
  const gain = pv && pv.length > 2 ? materialSwingAlongPv(move.after, pv.slice(1), move.color, facts.materialBefore, 8) : null;
  return {
    ...facts,
    gain,
    winsHanging: facts.hangingOppBefore.some((h) => h.square === move.to),
  };
}

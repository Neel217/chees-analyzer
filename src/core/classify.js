// Move classification: Brilliant, Great, Book, Best, Good, Inaccuracy, Mistake, Blunder, Missed Win.
//
// Everything is measured in *win probability* (Lichess formula), from the point
// of view of the player who made the move:
//
//   loss = Win%(best move available) - Win%(move actually played)
//
// Brilliant and Great additionally need context (sacrifice / only-move), which
// the caller provides via `sacrificeSwing` and the MultiPV lines.
import { scoreToWinPercent } from './winprob.js';

export const CLASS_META = {
  brilliant: { key: 'brilliant', label: 'Brilliant', symbol: '!!', color: '#1baca6', rank: 7 },
  great: { key: 'great', label: 'Great', symbol: '!', color: '#5b8bb2', rank: 6 },
  book: { key: 'book', label: 'Book', symbol: 'B', color: '#a88865', rank: 5.5 },
  best: { key: 'best', label: 'Best', symbol: '★', color: '#7fb04a', rank: 5 },
  good: { key: 'good', label: 'Good', symbol: '✓', color: '#9fb78a', rank: 4 },
  inaccuracy: { key: 'inaccuracy', label: 'Inaccuracy', symbol: '?!', color: '#f2c12e', rank: 3 },
  mistake: { key: 'mistake', label: 'Mistake', symbol: '?', color: '#e8892b', rank: 2 },
  blunder: { key: 'blunder', label: 'Blunder', symbol: '??', color: '#ca3431', rank: 1 },
  missed: { key: 'missed', label: 'Missed Win', symbol: '✕', color: '#e0668a', rank: 0.5 },
};

export const CLASS_ORDER = ['brilliant', 'great', 'book', 'best', 'good', 'inaccuracy', 'mistake', 'blunder', 'missed'];

/** Classes that count as the player's errors (used by the trainer, quiz mode and the dashboard). */
export const ERROR_CLASSES = ['mistake', 'blunder', 'missed'];

/** Tunable limits, all in win-percentage points given up by the mover. */
export const THRESHOLDS = {
  best: 0.5, // <= this counts as "Best" even if it isn't the engine's first choice
  good: 5, // < this is "Good"
  inaccuracy: 10, // < this is an "Inaccuracy"
  mistake: 20, // < this is a "Mistake"; anything above is a "Blunder"
  greatGap: 20, // best move beats the 2nd-best line by this much => "only move"
  greatRecaptureGap: 35, // plain recaptures must be even more critical to be "Great"
  brilliantMaxLoss: 1.5,
  brilliantMinWinAfter: 40, // sacrifice must not leave the mover losing
  brilliantMaxWinBefore: 90, // ...and must not be a cheap flourish in a won game
  sacrificeMinSwing: 2, // pawn-units of material given up along the PV
  bookMaxLoss: 10, // a theory move is still "Book" unless the engine really dislikes it
  missedWinBefore: 75, // the mover was clearly winning...
  missedWinLoss: 10, // ...gave up at least this much...
  missedWinFloor: 30, // ...but isn't simply lost now (that would be a blunder)
};

const flipScore = (s) => (s.mate != null ? { mate: -s.mate } : { cp: -s.cp });

/** Win% for `color` given a score expressed from White's point of view. */
export function winForColor(scoreWhite, color) {
  return scoreToWinPercent(color === 'w' ? scoreWhite : flipScore(scoreWhite));
}

/**
 * @typedef {{cp?: number, mate?: number, pv: string[], multipv: number, depth: number}} Line   (score: White's POV)
 * @typedef {{lines: Line[], terminal: null|'checkmate'|'stalemate'|'draw'}} PositionAnalysis
 */

/**
 * @param {object} p
 * @param {'w'|'b'} p.mover
 * @param {PositionAnalysis} p.before   analysis of the position the move was played from
 * @param {PositionAnalysis} p.after    analysis of the position it produced
 * @param {string} p.playedUci
 * @param {number} p.legalMoves         number of legal moves available before the move
 * @param {number|null} p.sacrificeSwing material swing (pawn units, negative = gave up material) along the PV
 * @param {boolean} p.isRecapture
 * @param {boolean} p.inBook            the resulting position is still in opening theory
 * @param {boolean} p.isObvious         mate-in-one or grabbing a piece that was simply hanging: never "Great"
 */
export function classifyMove({
  mover,
  before,
  after,
  playedUci,
  legalMoves,
  sacrificeSwing = null,
  isRecapture = false,
  isObvious = false,
  inBook = false,
}) {
  const bestLine = before.lines[0];
  const secondLine = before.lines[1] ?? null;
  const bestUci = bestLine?.pv?.[0] ?? null;

  const winBefore = bestLine ? winForColor(bestLine, mover) : 50;
  const winSecond = secondLine ? winForColor(secondLine, mover) : null;

  // What did the played move actually lead to?
  const playedLine = before.lines.find((l) => l.pv?.[0] === playedUci);
  let winAfter;
  if (after.terminal === 'checkmate') winAfter = 100; // side to move is mated => the mover won
  else if (after.terminal) winAfter = 50;
  else if (playedLine) winAfter = winForColor(playedLine, mover);
  else if (after.lines[0]) winAfter = winForColor(after.lines[0], mover);
  else winAfter = winBefore;

  const isTop = bestUci != null && playedUci === bestUci;
  const loss = isTop ? 0 : Math.max(0, winBefore - winAfter);
  const gap = winSecond == null ? null : winBefore - winSecond;

  const base = {
    winBefore,
    winAfter: isTop ? Math.max(winAfter, winBefore) : winAfter,
    loss,
    bestUci,
    isTop,
    gapToSecond: gap,
    sacrifice: sacrificeSwing != null && sacrificeSwing <= -THRESHOLDS.sacrificeMinSwing,
  };

  // Forced move: nothing to judge.
  if (legalMoves <= 1) return { ...base, cls: 'best', forced: true };

  // --- Book: still following opening theory (and the engine doesn't strongly object).
  if (inBook && loss < THRESHOLDS.bookMaxLoss) return { ...base, cls: 'book' };

  const bestIsMateForMover = bestLine?.mate != null && winBefore === 100;

  // --- Brilliant: a real sacrifice that is still (near-)best and doesn't throw the game away.
  if (
    base.sacrifice &&
    loss <= THRESHOLDS.brilliantMaxLoss &&
    winAfter >= THRESHOLDS.brilliantMinWinAfter &&
    (winBefore < THRESHOLDS.brilliantMaxWinBefore || (bestIsMateForMover && sacrificeSwing <= -3))
  ) {
    return { ...base, cls: 'brilliant' };
  }

  // --- Great: the only move that holds/keeps the advantage.
  if (isTop && gap != null && !isObvious) {
    const needed = isRecapture ? THRESHOLDS.greatRecaptureGap : THRESHOLDS.greatGap;
    if (gap >= needed && winSecond < 97) return { ...base, cls: 'great', onlyMove: true };
  }

  if (isTop || loss <= THRESHOLDS.best) return { ...base, cls: 'best' };
  if (loss < THRESHOLDS.good) return { ...base, cls: 'good' };
  if (loss < THRESHOLDS.inaccuracy) return { ...base, cls: 'inaccuracy' };
  // --- Missed Win: was clearly winning, let most of it slip, but the game isn't lost.
  if (winBefore >= THRESHOLDS.missedWinBefore && loss >= THRESHOLDS.missedWinLoss && winAfter >= THRESHOLDS.missedWinFloor) {
    return { ...base, cls: 'missed' };
  }
  if (loss < THRESHOLDS.mistake) return { ...base, cls: 'mistake' };
  return { ...base, cls: 'blunder' };
}

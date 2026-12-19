// Win-probability maths.
//
// The centipawn -> win% mapping is the logistic curve Lichess fitted to
// millions of games (https://lichess.org/page/accuracy):
//
//   Win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
//
// Centipawns are clamped to +-1000 before conversion, as Lichess does.

export const WIN_PERCENT_K = 0.00368208;
export const CP_CLAMP = 1000;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Win probability (0..100) for the side the centipawn score favours when positive. */
export function cpToWinPercent(cp) {
  const c = clamp(cp, -CP_CLAMP, CP_CLAMP);
  return 50 + 50 * (2 / (1 + Math.exp(-WIN_PERCENT_K * c)) - 1);
}

/**
 * Convert an engine score into win% (0..100).
 * @param {{cp?: number, mate?: number}} score  from one fixed point of view
 */
export function scoreToWinPercent(score) {
  if (score == null) return 50;
  if (score.mate != null) {
    if (score.mate > 0) return 100;
    if (score.mate < 0) return 0;
    return 50; // mate 0 is handled by the caller (terminal position)
  }
  return cpToWinPercent(score.cp ?? 0);
}

/** Win% -> the equivalent centipawn value (inverse of the curve), for display only. */
export function winPercentToCp(win) {
  const w = clamp(win, 0.01, 99.99);
  const x = (w - 50) / 50; // -1..1
  return Math.log((1 + x) / (1 - x)) / WIN_PERCENT_K;
}

/**
 * Lichess' per-move accuracy from the win% the mover gave up (0..100 points).
 * https://github.com/lichess-org/lila/blob/master/modules/analyse/src/main/AccuracyPercent.scala
 */
export function accuracyFromWinLoss(loss) {
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * Math.max(0, loss)) - 3.166924740191411;
  return clamp(raw + 1, 0, 100); // +1 is the "uncertainty bonus" Lichess adds
}

/** Mean of arithmetic and harmonic mean - punishes a few terrible moves more than a plain average. */
export function aggregateAccuracy(values) {
  if (!values.length) return null;
  const arith = values.reduce((a, b) => a + b, 0) / values.length;
  const harmonic = values.length / values.reduce((a, b) => a + 1 / Math.max(b, 1), 0);
  return clamp((arith + harmonic) / 2, 0, 100);
}

/** "+0.35", "-1.20", "M3", "-M2". `score` is from White's point of view. */
export function formatScore(score) {
  if (!score) return '–';
  if (score.mate != null) {
    if (score.mate === 0) return '#';
    return `${score.mate < 0 ? '-' : ''}M${Math.abs(score.mate)}`;
  }
  const pawns = (score.cp ?? 0) / 100;
  const text = Math.abs(pawns).toFixed(2);
  if (pawns > 0) return `+${text}`;
  if (pawns < 0) return `-${text}`;
  return '0.00';
}

/** Plain-English description of who is better, from White's win%. */
export function describeBalance(whiteWin) {
  const edge = Math.abs(whiteWin - 50);
  if (edge < 6) return { side: null, text: 'The position is about equal.' };
  const side = whiteWin > 50 ? 'White' : 'Black';
  if (edge < 14) return { side, text: `${side} is slightly better.` };
  if (edge < 28) return { side, text: `${side} is clearly better.` };
  if (edge < 42) return { side, text: `${side} is winning.` };
  return { side, text: `${side} is completely winning.` };
}

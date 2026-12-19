// The analysis pipeline: engine searches -> win% -> classification -> coach text.
import { Chess } from 'chess.js';
import { classifyMove, winForColor, CLASS_META, CLASS_ORDER, ERROR_CLASSES } from './classify.js';
import { buildCoachComment, explainBestMove } from './coach.js';
import { buildLesson } from './lesson.js';
import { bookKey, bookMovesFrom, lookupBook } from './book.js';
import { gamePhase, PHASES, tagMistake } from './patterns.js';
import { pvToSan } from './pv.js';
import { describeCandidate, extractMoveFacts, materialSwingAlongPv } from './tactics.js';
import { accuracyFromWinLoss, aggregateAccuracy, formatScore, scoreToWinPercent } from './winprob.js';
import { moveNumberOf, uciOf } from './game.js';

export const DEPTH_PRESETS = {
  fast: { label: 'Fast', depth: 12, movetime: 1200 },
  balanced: { label: 'Balanced', depth: 16, movetime: 3000 },
  deep: { label: 'Deep', depth: 20, movetime: 9000 },
};

export { bookKey };

const flip = (s) => (s.mate != null ? { mate: -s.mate } : { cp: -s.cp });

/**
 * Search one position and normalise the result to White's point of view.
 * @returns {Promise<import('./classify.js').PositionAnalysis & {fen: string, scoreWhite: object, winWhite: number}>}
 */
export async function analyzePosition(engine, fen, opts) {
  const chess = new Chess(fen);
  const turn = chess.turn();

  if (chess.isCheckmate()) {
    // The side to move has been mated.
    return terminalPosition(fen, 'checkmate', turn === 'w' ? 0 : 100);
  }
  if (chess.isStalemate() || chess.isInsufficientMaterial()) {
    return terminalPosition(fen, chess.isStalemate() ? 'stalemate' : 'draw', 50);
  }

  const { lines } = await engine.analyze(fen, opts);
  const normalised = lines.map((l) => {
    const score = l.mate != null ? { mate: l.mate } : { cp: l.cp };
    const white = turn === 'w' ? score : flip(score);
    return { multipv: l.multipv, depth: l.depth, pv: l.pv, ...white };
  });
  return finishPosition(fen, normalised, null);
}

function terminalPosition(fen, terminal, winWhite) {
  return {
    fen,
    terminal,
    lines: [],
    scoreWhite: terminal === 'checkmate' ? { mate: 0 } : { cp: 0 },
    winWhite,
  };
}

function finishPosition(fen, lines, terminal) {
  const top = lines[0];
  const scoreWhite = top ? (top.mate != null ? { mate: top.mate } : { cp: top.cp }) : { cp: 0 };
  return { fen, terminal, lines, scoreWhite, winWhite: scoreToWinPercent(scoreWhite) };
}

/**
 * Judge one move from the analyses of the two surrounding positions.
 * Pure (no engine) so it can be re-run from cached analyses and unit-tested.
 */
export function analyzeMove({ index, move, prevMove = null, before, after, openings = null, prevInBook = true, userColor = null }) {
  const mover = move.color;
  const playedUci = uciOf(move);
  const facts = extractMoveFacts(move);

  const afterPv = after.lines[0]?.pv ?? before.lines.find((l) => l.pv?.[0] === playedUci)?.pv?.slice(1) ?? [];
  const sacrificeSwing = materialSwingAlongPv(move.after, afterPv, mover, facts.materialBefore);
  // A *deliberate* sacrifice: material really is lost along the engine line AND this move leaves a
  // piece worth a knight or more en prise. (Material that is merely lost later in a forced
  // sequence - e.g. a king being hunted - is not a sacrifice.)
  // Ignoring an attack on your queen (and the engine says that is fine) counts too - e.g. Fischer's 17...Be6!!
  const deliberateSacrifice =
    sacrificeSwing != null && (facts.hangingOwn.some((h) => h.value >= 3) || facts.hangingOwnAll.some((h) => h.value >= 9));

  const isRecapture = Boolean(move.captured && prevMove?.captured && prevMove.to === move.to);

  // Mating or simply grabbing a hanging piece is "Best", never "Great".
  const isObvious =
    facts.checkmate ||
    Boolean(
      move.captured &&
        facts.hangingOppBefore.some((h) => h.square === move.to) &&
        !facts.hangingOwn.some((h) => h.square === move.to),
    );

  // Opening theory: "continuous book" = every position so far (this one included) is known theory.
  const bookEntry = prevInBook && openings ? lookupBook(openings, move.after) : null;
  const inBook = Boolean(bookEntry);
  const leftBook = Boolean(openings) && prevInBook && !inBook;
  const openingEntry = bookEntry ?? (leftBook ? lookupBook(openings, move.before) : null);

  const verdict = classifyMove({
    mover,
    before,
    after,
    playedUci,
    legalMoves: facts.legalMoves,
    sacrificeSwing: deliberateSacrifice ? sacrificeSwing : null,
    isRecapture,
    isObvious,
    inBook,
  });

  // --- engine's preferred move in the position the player faced
  const bestUci = verdict.bestUci;
  const bestLine = before.lines[0] ?? null;
  const secondLine = before.lines[1] ?? null;
  const best = bestUci ? describeCandidate(move.before, bestUci, bestLine?.pv) : null;
  const bestSan = bestUci ? best?.san ?? null : null;
  const bestScoreText = bestLine ? formatScore(bestLine) : '';
  const bestLineSan = bestLine ? pvToSan(move.before, bestLine.pv, 6) : [];
  const secondSan = secondLine ? describeCandidate(move.before, secondLine.pv[0])?.san ?? null : null;

  // --- mate bookkeeping
  const topAfter = after.lines[0];
  let mateAfterSide = null;
  let mateAfterN = null;
  if (topAfter?.mate != null && topAfter.mate !== 0) {
    mateAfterSide = topAfter.mate > 0 ? 'w' : 'b';
    mateAfterN = Math.abs(topAfter.mate);
  }
  const mateAgainst = mateAfterSide && mateAfterSide !== mover ? mateAfterN : null;
  const bestMateForMover =
    bestLine?.mate != null && ((mover === 'w' && bestLine.mate > 0) || (mover === 'b' && bestLine.mate < 0))
      ? Math.abs(bestLine.mate)
      : null;
  const missedMate = bestUci !== playedUci && bestMateForMover != null && verdict.winAfter < 100 ? bestMateForMover : null;

  const isErrorClass = ERROR_CLASSES.includes(verdict.cls) || verdict.cls === 'inaccuracy';
  // What the opponent does next (the refutation of a bad move, or just the expected reply).
  const refutation = isErrorClass && afterPv[0] ? describeCandidate(move.after, afterPv[0], afterPv) : null;

  const phase = gamePhase(move.before);
  const bookAlternatives = leftBook ? bookMovesFrom(openings, move.before) : [];

  const ctx = {
    ply: index + 1,
    moveNumber: moveNumberOf(move),
    color: mover,
    userColor,
    phase,
    prevCaptured: Boolean(prevMove?.captured),
    prevTo: prevMove?.to ?? null,
    san: move.san,
    cls: verdict.cls,
    forced: Boolean(verdict.forced),
    loss: verdict.loss,
    winBefore: verdict.winBefore,
    winAfter: verdict.winAfter,
    winSecond: secondLine ? winForColor(secondLine, mover) : null,
    secondSan,
    facts,
    sacrificeSwing,
    sacrificeJustified: verdict.sacrifice && verdict.loss <= 5 && verdict.winAfter >= 40,
    best: bestUci !== playedUci ? best : null,
    bestSan: bestUci !== playedUci ? bestSan : move.san,
    bestScoreText,
    bestLineSan,
    refutation,
    missedMate,
    mateAgainst,
    mateAfterSide,
    mateAfterN,
    whiteWinAfter: after.winWhite,
    afterScoreText: formatScore(after.scoreWhite),
    opening: openingEntry ? { eco: openingEntry[0], name: openingEntry[1] } : null,
    inBook,
    leftBook,
    bookAlternatives,
  };

  const tags = ERROR_CLASSES.includes(verdict.cls)
    ? tagMistake({ facts, best: bestUci !== playedUci ? best : null, refutation, phase, leftBook, missedMate, mateAgainst })
    : [];

  // Why the engine's move works - explained for the best move even when it was the one played (quiz / trainer feedback).
  const bestWhy = explainBestMove({ ...ctx, best, bestSan, missedMate });
  const lesson = buildLesson({ ...ctx, tags });

  return {
    ply: index + 1,
    index,
    color: mover,
    san: move.san,
    uci: playedUci,
    from: move.from,
    to: move.to,
    captured: move.captured || null,
    fenBefore: move.before,
    fenAfter: move.after,
    cls: verdict.cls,
    forced: Boolean(verdict.forced),
    onlyMove: Boolean(verdict.onlyMove),
    sacrifice: verdict.sacrifice,
    loss: verdict.loss,
    cpLoss: verdict.isTop || inBook ? 0 : cpLossOf(before, after, playedUci, mover),
    winBefore: verdict.winBefore,
    winAfter: verdict.winAfter,
    accuracy: accuracyFromWinLoss(verdict.loss),
    gapToSecond: verdict.gapToSecond,
    bestUci,
    bestSan: bestUci !== playedUci ? bestSan : move.san,
    bestScoreText,
    bestLineSan,
    bestWhy,
    refutationSan: refutation?.san ?? null,
    facts,
    phase,
    tags,
    inBook,
    leftBook,
    bookAlternatives: bookAlternatives.map((a) => a.san),
    opening: ctx.opening,
    coach_comment: buildCoachComment(ctx),
    lesson,
  };
}

const MATE_CP = 1000;
const cpFor = (line, color) => {
  const white = line.mate != null ? (line.mate > 0 ? MATE_CP : -MATE_CP) : line.cp;
  return color === 'w' ? white : -white;
};

/** Centipawns the mover gave up versus the engine's best move (capped so one blunder can't dominate). */
function cpLossOf(before, after, playedUci, mover) {
  const bestLine = before.lines[0];
  if (!bestLine) return 0;
  const bestCp = cpFor(bestLine, mover);
  let playedCp;
  const playedLine = before.lines.find((l) => l.pv?.[0] === playedUci);
  if (after.terminal === 'checkmate') playedCp = MATE_CP;
  else if (after.terminal) playedCp = 0;
  else if (playedLine) playedCp = cpFor(playedLine, mover);
  else if (after.lines[0]) playedCp = cpFor(after.lines[0], mover);
  else return 0;
  return Math.min(600, Math.max(0, bestCp - playedCp));
}

/** Re-derive every move judgement from a list of position analyses (no engine needed). */
export function analyzeMoves(game, positions, { openings = null, userColor = null } = {}) {
  const out = [];
  let inBook = true;
  for (let i = 0; i < game.moves.length; i++) {
    if (!positions[i] || !positions[i + 1]) break;
    const m = analyzeMove({
      index: i,
      move: game.moves[i],
      prevMove: game.moves[i - 1] ?? null,
      before: positions[i],
      after: positions[i + 1],
      openings,
      prevInBook: inBook,
      userColor,
    });
    inBook = m.inBook;
    out.push(m);
  }
  return out;
}

/**
 * Run the whole analysis, emitting progress as positions complete so the UI can
 * show results while the engine is still working through the game.
 *
 * `engines` may be a single UciEngine or an array (a worker pool): positions are
 * independent searches, so extra engines simply pull the next unanalysed position.
 * Move verdicts are still emitted strictly in game order.
 */
export async function analyzeGame(game, engines, { depth = 16, movetime = 3500, openings = null, userColor = null, signal, onPosition, onMove, onProgress } = {}) {
  const pool = Array.isArray(engines) ? engines : [engines];
  const total = game.fens.length;
  const positions = new Array(total);
  const moves = [];
  let nextIndex = 0;
  let finished = 0;
  let emitted = 0; // moves[0..emitted) have been produced
  let inBook = true;

  const flushMoves = () => {
    while (emitted < total - 1 && positions[emitted] && positions[emitted + 1]) {
      moves[emitted] = analyzeMove({
        index: emitted,
        move: game.moves[emitted],
        prevMove: game.moves[emitted - 1] ?? null,
        before: positions[emitted],
        after: positions[emitted + 1],
        openings,
        prevInBook: inBook,
        userColor,
      });
      inBook = moves[emitted].inBook;
      onMove?.(emitted, moves[emitted]);
      emitted++;
    }
  };

  const runWorker = async (engine) => {
    while (!signal?.aborted) {
      const i = nextIndex++;
      if (i >= total) return;
      const analysis = await analyzePosition(engine, game.fens[i], { depth, movetime });
      if (signal?.aborted) return; // a stopped search returns partial lines - discard them
      positions[i] = analysis;
      finished++;
      onPosition?.(i, analysis);
      flushMoves();
      onProgress?.({ done: finished, total });
    }
  };

  const results = await Promise.allSettled(pool.map(runWorker));
  if (signal?.aborted) {
    for (const e of pool) e.stop?.();
    throw new DOMException('Analysis cancelled', 'AbortError');
  }
  const failure = results.find((r) => r.status === 'rejected');
  if (failure) throw failure.reason;
  return { positions, moves, summary: summarize(moves) };
}

/** Rough playing-strength estimate from average centipawn loss (calibrated to land near typical club ratings). */
export function estimateElo(acpl, moveCount) {
  if (acpl == null || moveCount < 6) return null;
  const raw = 3100 * Math.exp(-0.0105 * acpl);
  return Math.round(Math.min(3200, Math.max(300, raw)) / 10) * 10;
}

/** Per-side accuracy, ACPL, estimated Elo, classification counts, phase accuracy and book exits. */
export function summarize(moves) {
  const blank = () => ({
    accuracy: null,
    acpl: null,
    estimatedElo: null,
    counts: Object.fromEntries(CLASS_ORDER.map((k) => [k, 0])),
    phases: Object.fromEntries(PHASES.map((p) => [p, { sum: 0, n: 0, accuracy: null }])),
    leftBook: null,
  });
  const sides = { w: blank(), b: blank() };
  const acc = { w: [], b: [] };
  const losses = { w: [], b: [] };
  let opening = null;
  for (const m of moves) {
    if (!m) continue;
    const side = sides[m.color];
    side.counts[m.cls]++;
    if (!m.forced) {
      acc[m.color].push(m.accuracy);
      side.phases[m.phase].sum += m.accuracy;
      side.phases[m.phase].n++;
    }
    if (!m.forced && !m.inBook) losses[m.color].push(m.cpLoss ?? 0);
    if (m.leftBook && !side.leftBook) side.leftBook = { ply: m.ply, san: m.san, alternatives: m.bookAlternatives, opening: m.opening };
    if (m.inBook && m.opening) opening = m.opening;
  }
  for (const c of ['w', 'b']) {
    sides[c].accuracy = aggregateAccuracy(acc[c]);
    const l = losses[c];
    sides[c].acpl = l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
    sides[c].estimatedElo = estimateElo(sides[c].acpl, l.length);
    for (const p of PHASES) {
      const ph = sides[c].phases[p];
      ph.accuracy = ph.n ? ph.sum / ph.n : null;
    }
  }
  const pickMoves = (m) => ({ ply: m.ply, cls: m.cls, color: m.color, san: m.san, loss: m.loss });
  const swings = moves
    .filter((m) => m && ERROR_CLASSES.includes(m.cls))
    .map(pickMoves)
    .sort((a, b) => b.loss - a.loss)
    .slice(0, 5);
  const highlights = moves.filter((m) => m && (m.cls === 'brilliant' || m.cls === 'great')).map(pickMoves);
  return { sides, swings, highlights, opening };
}

// ---------------------------------------------------------------- caching

/** Compact, JSON-safe form of the positions (drops FENs; they are re-derivable from the game). */
export function serializePositions(positions) {
  return positions.map((p) => ({
    t: p.terminal,
    l: p.lines.map((l) => [l.mate != null ? null : l.cp, l.mate ?? null, l.depth, l.pv.slice(0, 12).join(' ')]),
  }));
}

export function deserializePositions(game, data) {
  return data.map((p, i) => {
    const fen = game.fens[i];
    if (p.t) {
      const turn = fen.split(' ')[1];
      return terminalPosition(fen, p.t, p.t === 'checkmate' ? (turn === 'w' ? 0 : 100) : 50);
    }
    const lines = p.l.map(([cp, mate, depth, pv], k) => ({
      multipv: k + 1,
      depth,
      pv: pv ? pv.split(' ') : [],
      ...(mate != null ? { mate } : { cp }),
    }));
    return finishPosition(fen, lines, null);
  });
}

export { CLASS_META };

// "Coach packet": a compact, self-contained JSON summary of a reviewed game that
// can be handed to an external coach (human or LLM) for deeper discussion.
import { CLASS_META, ERROR_CLASSES } from './classify.js';
import { PATTERNS } from './patterns.js';
import { formatScore } from './winprob.js';

export const PACKET_SCHEMA = 'chess-coach-packet/1';
const round1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {object} p
 * @param {import('./game.js').Game} p.game
 * @param {object[]} p.positions  PositionAnalysis[] (White POV)
 * @param {object[]} p.moves      MoveAnalysis[]
 * @param {object} p.summary
 * @param {{name: string, depth: number}} p.engine
 * @param {'w'|'b'|null} p.userColor
 * @param {string} [p.title]
 * @param {string} [p.source]
 * @param {number} [p.maxMoments]
 */
export function buildCoachPacket({ game, positions, moves, summary, engine, userColor = null, title = '', source = null, maxMoments = 14 }) {
  const h = game.headers;
  const sideInfo = (c) => ({
    name: c === 'w' ? h.White || 'White' : h.Black || 'Black',
    rating: Number(c === 'w' ? h.WhiteElo : h.BlackElo) || null,
    accuracy: summary.sides[c].accuracy == null ? null : round1(summary.sides[c].accuracy),
    estimatedElo: summary.sides[c].estimatedElo,
    averageCentipawnLoss: summary.sides[c].acpl == null ? null : Math.round(summary.sides[c].acpl),
    counts: summary.sides[c].counts,
    phaseAccuracy: Object.fromEntries(Object.entries(summary.sides[c].phases).map(([k, v]) => [k, v.accuracy == null ? null : round1(v.accuracy)])),
    leftBookAt: summary.sides[c].leftBook ? { ply: summary.sides[c].leftBook.ply, move: summary.sides[c].leftBook.san, theoryContinued: summary.sides[c].leftBook.alternatives } : null,
  });

  const interesting = moves
    .filter(Boolean)
    .filter((m) => ERROR_CLASSES.includes(m.cls) || m.cls === 'brilliant' || m.cls === 'great' || m.cls === 'inaccuracy' && m.loss >= 7 || m.leftBook)
    .map((m) => ({ m, weight: ERROR_CLASSES.includes(m.cls) ? 50 + m.loss : m.cls === 'brilliant' ? 60 : m.cls === 'great' ? 40 : m.leftBook ? 30 : m.loss }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, maxMoments)
    .sort((a, b) => a.m.ply - b.m.ply)
    .map(({ m }) => {
      const before = positions[m.ply - 1];
      return {
        ply: m.ply,
        moveNumber: Math.ceil(m.ply / 2),
        side: m.color === 'w' ? 'White' : 'Black',
        isUserMove: userColor ? m.color === userColor : null,
        phase: m.phase,
        played: m.san,
        classification: CLASS_META[m.cls].label,
        winProbability: { before: round1(m.winBefore), after: round1(m.winAfter) },
        evalAfter: formatScore(positions[m.ply]?.scoreWhite),
        bestMove: m.bestSan,
        bestEval: m.bestScoreText,
        bestLine: m.bestLineSan,
        whyBestWorks: m.uci === m.bestUci ? null : m.bestWhy,
        opponentReplyThatPunishes: m.refutationSan,
        leftOpeningBook: m.leftBook || undefined,
        patterns: m.tags.length ? m.tags.map((t) => PATTERNS[t]?.label ?? t) : undefined,
        fenBefore: m.fenBefore,
        engineTopLines: before?.lines?.slice(0, 3).map((l) => ({ eval: formatScore(l), line: l.pv.slice(0, 6).join(' ') })),
        coachComment: m.coach_comment,
      };
    });

  return {
    schema: PACKET_SCHEMA,
    generatedAt: new Date().toISOString(),
    engine,
    game: {
      title,
      source,
      event: h.Event || null,
      date: h.Date && !h.Date.includes('?') ? h.Date : null,
      result: game.result,
      opening: summary.opening ?? null,
      startFen: game.startFen,
      totalPlies: game.moves.length,
      pgn: game.moves.map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : '') + m.san).join(' '),
    },
    perspective: userColor ? (userColor === 'w' ? 'White' : 'Black') : null,
    players: { white: sideInfo('w'), black: sideInfo('b') },
    winPercentByPly: positions.map((p) => (p ? Math.round(p.winWhite) : null)),
    criticalMoments: interesting,
    howToUse: 'Win probabilities use the Lichess logistic formula from White\'s point of view unless stated; "ply" counts half-moves from 1. Ask a coach to focus on the critical moments and recurring patterns.',
  };
}

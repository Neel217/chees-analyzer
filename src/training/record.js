// Turning an analysed game into (a) a compact stats record for the weakness dashboard
// and (b) spaced-repetition puzzles from the user's own mistakes.
import { ERROR_CLASSES, winForColor } from '../core/classify.js';
import { PHASES } from '../core/patterns.js';
import { hash } from '../storage.js';
import { acceptableAlternatives } from './attempt.js';
import { newSchedule } from './srs.js';

const parseDate = (headers) => {
  const d = (headers.UTCDate || headers.Date || '').replace(/\./g, '-');
  const t = Date.parse(d);
  return Number.isFinite(t) ? t : Date.now();
};

/** 'win' | 'loss' | 'draw' | null for `userColor` */
export function outcomeFor(result, userColor) {
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return userColor === 'w' ? 'win' : 'loss';
  if (result === '0-1') return userColor === 'b' ? 'win' : 'loss';
  return null;
}

/** Work out which side the user played from stored account names (or null when unknown). */
export function detectUserColor(headers, names) {
  const lower = names.map((n) => n.toLowerCase()).filter(Boolean);
  const w = (headers.White ?? '').toLowerCase();
  const b = (headers.Black ?? '').toLowerCase();
  const isW = lower.includes(w);
  const isB = lower.includes(b);
  if (isW && !isB) return 'w';
  if (isB && !isW) return 'b';
  return null;
}

export function buildGameRecord({ id, title, source, game, moves, summary, userColor, depth, now = Date.now() }) {
  const side = summary.sides[userColor];
  const phases = Object.fromEntries(PHASES.map((p) => [p, [Math.round(side.phases[p].sum * 10) / 10, side.phases[p].n]]));
  const patterns = {};
  for (const m of moves) {
    if (!m || m.color !== userColor) continue;
    for (const t of m.tags ?? []) patterns[t] = (patterns[t] ?? 0) + 1;
  }
  const opening = summary.opening ?? null;
  return {
    id,
    title: String(title ?? '').slice(0, 120),
    source: source ?? null,
    color: userColor,
    result: outcomeFor(game.result, userColor),
    opponent: String((userColor === 'w' ? game.headers.Black : game.headers.White) ?? '').slice(0, 40),
    opponentRating: Number(userColor === 'w' ? game.headers.BlackElo : game.headers.WhiteElo) || null,
    endedAt: parseDate(game.headers),
    analysedAt: now,
    depth,
    plies: game.moves.length,
    accuracy: side.accuracy == null ? null : Math.round(side.accuracy * 10) / 10,
    acpl: side.acpl == null ? null : Math.round(side.acpl),
    estimatedElo: side.estimatedElo,
    opening: opening ? { eco: opening.eco, name: opening.name } : null,
    leftBookPly: side.leftBook?.ply ?? null,
    counts: side.counts,
    phases,
    patterns,
  };
}

/** Puzzles for every Mistake / Blunder / Missed Win the user played. */
export function buildPuzzles({ gameId, title, moves, positions, userColor, now = Date.now() }) {
  const out = [];
  for (const m of moves) {
    if (!m || m.color !== userColor || !ERROR_CLASSES.includes(m.cls) || !m.bestUci) continue;
    const before = positions[m.ply - 1];
    const alts = acceptableAlternatives(before?.lines, (l) => winForColor(l, m.color), 3);
    out.push({
      id: hash(`${m.fenBefore}|${userColor}`),
      fen: m.fenBefore,
      side: m.color,
      bestUci: m.bestUci,
      bestSan: m.bestSan,
      alts: alts.length ? alts : [m.bestUci],
      line: m.bestLineSan?.slice(0, 5) ?? [],
      why: m.bestWhy ?? '',
      playedSan: m.san,
      cls: m.cls,
      loss: Math.round(m.loss),
      tags: m.tags ?? [],
      gameId,
      title: String(title ?? '').slice(0, 80),
      ply: m.ply,
      createdAt: now,
      ...newSchedule(now),
    });
  }
  return out;
}

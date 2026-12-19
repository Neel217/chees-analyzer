// Aggregations for the weakness dashboard.
import { CLASS_ORDER } from '../core/classify.js';
import { PATTERNS, PHASES } from '../core/patterns.js';

export const openingFamily = (name) => String(name ?? 'Unknown opening').split(':')[0].trim() || 'Unknown opening';

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** @param {object[]} games  game records from record.js */
export function aggregate(games) {
  const list = [...games].sort((a, b) => a.endedAt - b.endedAt);

  const phases = Object.fromEntries(PHASES.map((p) => [p, { sum: 0, n: 0, accuracy: null }]));
  const classCounts = Object.fromEntries(CLASS_ORDER.map((k) => [k, 0]));
  const patternCounts = {};
  const openings = new Map();
  let wins = 0;
  let losses = 0;
  let draws = 0;

  for (const g of list) {
    for (const p of PHASES) {
      const [sum, n] = g.phases?.[p] ?? [0, 0];
      phases[p].sum += sum;
      phases[p].n += n;
    }
    for (const [k, v] of Object.entries(g.counts ?? {})) if (k in classCounts) classCounts[k] += v;
    for (const [k, v] of Object.entries(g.patterns ?? {})) patternCounts[k] = (patternCounts[k] ?? 0) + v;
    if (g.result === 'win') wins++;
    else if (g.result === 'loss') losses++;
    else if (g.result === 'draw') draws++;

    const family = openingFamily(g.opening?.name);
    const key = `${g.color}|${family}`;
    const o = openings.get(key) ?? { name: family, eco: g.opening?.eco ?? '', color: g.color, games: 0, w: 0, d: 0, l: 0, acc: [] };
    o.games++;
    if (g.result === 'win') o.w++;
    else if (g.result === 'draw') o.d++;
    else if (g.result === 'loss') o.l++;
    if (g.accuracy != null) o.acc.push(g.accuracy);
    openings.set(key, o);
  }
  for (const p of PHASES) phases[p].accuracy = phases[p].n ? phases[p].sum / phases[p].n : null;

  const openingRows = [...openings.values()]
    .map((o) => ({ ...o, winRate: o.games ? (o.w + 0.5 * o.d) / o.games : 0, accuracy: avg(o.acc) }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);

  const patterns = Object.entries(patternCounts)
    .map(([key, count]) => ({ key, count, label: PATTERNS[key]?.label ?? key, tip: PATTERNS[key]?.tip ?? '' }))
    .sort((a, b) => b.count - a.count);

  const weakest = PHASES.filter((p) => phases[p].accuracy != null).sort((a, b) => phases[a].accuracy - phases[b].accuracy)[0] ?? null;

  return {
    games: list.length,
    record: { wins, losses, draws },
    accuracy: avg(list.map((g) => g.accuracy).filter((x) => x != null)),
    estimatedElo: avg(list.slice(-10).map((g) => g.estimatedElo).filter((x) => x != null)),
    trend: list.slice(-20).map((g) => ({ id: g.id, accuracy: g.accuracy, elo: g.estimatedElo, endedAt: g.endedAt })),
    phases,
    weakestPhase: weakest,
    classCounts,
    openings: openingRows,
    patterns,
  };
}

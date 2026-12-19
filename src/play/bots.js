// Bot personalities, from beginner to full-strength Stockfish.
//
// Stockfish's own strength limiter (UCI_LimitStrength + UCI_Elo) bottoms out at 1320, so:
//   * 'limit'  levels (1400-2500)  use UCI_LimitStrength / UCI_Elo
//   * 'sample' levels (800-1200)   ask for the top few moves at a very shallow depth and pick one
//                                  at random, weighted towards the best (and sometimes deliberately
//                                  a lesser one), which feels like a human beginner
//   * 'full'   level               unrestricted Stockfish
export const BOT_LEVELS = [
  { id: 'rookie', name: 'Rookie', elo: 800, mode: 'sample', depth: 1, movetime: 120, temperature: 320, slipChance: 0.4 },
  { id: 'casual', name: 'Casual', elo: 1000, mode: 'sample', depth: 2, movetime: 150, temperature: 220, slipChance: 0.28 },
  { id: 'club', name: 'Club newcomer', elo: 1200, mode: 'sample', depth: 3, movetime: 200, temperature: 150, slipChance: 0.16 },
  { id: 'improver', name: 'Improver', elo: 1400, mode: 'limit', movetime: 250 },
  { id: 'regular', name: 'Club regular', elo: 1600, mode: 'limit', movetime: 350 },
  { id: 'strong', name: 'Strong club', elo: 1800, mode: 'limit', movetime: 500 },
  { id: 'expert', name: 'Expert', elo: 2000, mode: 'limit', movetime: 700 },
  { id: 'master', name: 'Master', elo: 2200, mode: 'limit', movetime: 900 },
  { id: 'im', name: 'International Master', elo: 2500, mode: 'limit', movetime: 1200 },
  { id: 'max', name: 'Stockfish', elo: 2850, label: '2800+', mode: 'full', movetime: 1800 },
];

export const botById = (id) => BOT_LEVELS.find((b) => b.id === id) ?? BOT_LEVELS[3];
export const botLabel = (b) => `${b.name} (${b.label ?? b.elo})`;

/** UCI options to apply before this bot moves. */
export function botOptions(level) {
  if (level.mode === 'limit') return { UCI_LimitStrength: 'true', UCI_Elo: Math.max(1320, Math.min(3190, level.elo)), MultiPV: 1 };
  if (level.mode === 'sample') return { UCI_LimitStrength: 'false', MultiPV: 4 };
  return { UCI_LimitStrength: 'false', MultiPV: 1 };
}

/** Search limits for this bot. */
export function botSearch(level) {
  if (level.mode === 'sample') return { depth: level.depth, movetime: level.movetime };
  return { depth: 40, movetime: level.movetime };
}

const scoreOf = (l) => (l.mate != null ? Math.sign(l.mate || 1) * (3000 - Math.min(Math.abs(l.mate), 50) * 10) : l.cp);

/**
 * Pick a move from MultiPV lines (side-to-move scores) the way a weak human might:
 * usually a decent move, sometimes a worse one. `rng` is injectable for tests.
 * @returns {string|null} UCI move
 */
export function pickSampledMove(lines, level, rng = Math.random) {
  const usable = lines.filter((l) => l.pv?.length);
  if (!usable.length) return null;
  if (usable.length === 1) return usable[0].pv[0];
  const scores = usable.map(scoreOf);
  const best = Math.max(...scores);
  // Never throw away a forced mate-in-one-ish win for a beginner "slip": slips only happen in unclear positions.
  const mating = usable[0].mate != null && usable[0].mate > 0 && usable[0].mate <= 1;
  if (!mating && rng() < (level.slipChance ?? 0)) {
    const rest = usable.slice(1);
    return rest[Math.floor(rng() * rest.length)].pv[0];
  }
  const weights = scores.map((s) => Math.exp((s - best) / (level.temperature ?? 150)));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < usable.length; i++) {
    r -= weights[i];
    if (r <= 0) return usable[i].pv[0];
  }
  return usable[0].pv[0];
}

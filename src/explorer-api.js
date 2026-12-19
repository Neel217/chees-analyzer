// Lichess masters opening explorer (public, CORS-enabled, no login needed).
// Results are cached per position so stepping back and forth costs nothing.
const cache = new Map();
const MAX_CACHE = 300;

const keyOf = (fen) => fen.split(' ').slice(0, 4).join(' ');

/**
 * @returns {Promise<{total: number, white: number, draws: number, black: number, opening: {eco: string, name: string}|null,
 *                    moves: {uci: string, san: string, games: number, white: number, draws: number, black: number, avgRating: number}[]}>}
 */
export async function fetchMasters(fen, { signal } = {}) {
  const key = keyOf(fen);
  if (cache.has(key)) return cache.get(key);
  const url = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=10&topGames=0&recentGames=0`;
  let res;
  try {
    res = await fetch(url, { signal, headers: { Accept: 'application/json' }, credentials: 'omit' });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new Error('Cannot reach the Lichess opening explorer.');
  }
  if (res.status === 429) throw new Error('The opening explorer is rate-limiting requests - try again in a moment.');
  if (!res.ok) throw new Error(`The opening explorer answered with ${res.status}.`);
  const raw = await res.json();
  const data = normaliseMasters(raw);
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(key, data);
  return data;
}

export function normaliseMasters(raw) {
  const n = (v) => (Number.isFinite(v) ? v : 0);
  const moves = (Array.isArray(raw?.moves) ? raw.moves : []).map((m) => ({
    uci: String(m.uci ?? ''),
    san: String(m.san ?? ''),
    white: n(m.white),
    draws: n(m.draws),
    black: n(m.black),
    games: n(m.white) + n(m.draws) + n(m.black),
    avgRating: n(m.averageRating),
  }));
  return {
    white: n(raw?.white),
    draws: n(raw?.draws),
    black: n(raw?.black),
    total: n(raw?.white) + n(raw?.draws) + n(raw?.black),
    opening: raw?.opening?.name ? { eco: String(raw.opening.eco ?? ''), name: String(raw.opening.name) } : null,
    moves,
  };
}

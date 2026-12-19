// Game import client. Order of attack:
//   1. call chess.com / Lichess directly from the browser (both send CORS headers) - works even on static hosting;
//   2. if that fails for network / CORS / server reasons, fall back to our own /api proxy.
// "Not found" and rate-limit answers are final - the proxy would get the same answer.
import {
  CHESSCOM_ARCHIVES,
  LICHESS_GAME,
  LICHESS_GAMES,
  chessComArchivePrefix,
  normaliseChessComMonth,
  normaliseLichess,
  parseLichessNdjson,
  validUsername,
} from '../shared/games.js';

const TIMEOUT_MS = 12000;

class ApiError extends Error {
  constructor(message, { final = false } = {}) {
    super(message);
    this.final = final;
  }
}

async function get(url, accept = 'application/json') {
  let res;
  try {
    res = await fetch(url, { headers: { Accept: accept }, signal: AbortSignal.timeout(TIMEOUT_MS), credentials: 'omit' });
  } catch {
    throw new ApiError('Cannot reach the chess site from this browser.');
  }
  if (res.status === 404) throw new ApiError('Player or game not found.', { final: true });
  if (res.status === 429) throw new ApiError('The chess site is rate-limiting requests. Try again in a minute.', { final: true });
  if (!res.ok) throw new ApiError(`The chess site answered with ${res.status}.`);
  return res;
}

// ------------------------------------------------------------------ direct

async function directChessCom(username, limit) {
  const { archives = [] } = await (await get(CHESSCOM_ARCHIVES(username))).json();
  const prefix = chessComArchivePrefix(username);
  const urls = archives.filter((u) => typeof u === 'string' && u.startsWith(prefix)).reverse();
  const games = [];
  for (const url of urls.slice(0, 6)) {
    if (games.length >= limit) break;
    games.push(...normaliseChessComMonth(await (await get(url)).json()));
  }
  return games.slice(0, limit);
}

async function directLichess(username, limit) {
  return parseLichessNdjson(await (await get(LICHESS_GAMES(username, limit), 'application/x-ndjson')).text());
}

async function directLichessGame(id) {
  const g = await (await get(LICHESS_GAME(id))).json();
  if (g.variant !== 'standard') throw new ApiError('Only standard chess games can be analysed.', { final: true });
  return normaliseLichess(g);
}

// ------------------------------------------------------------------ proxy

async function proxy(path) {
  let res;
  try {
    res = await fetch(path, { headers: { Accept: 'application/json' } });
  } catch {
    throw new Error('Cannot reach the chess site or the app server. Check your connection.');
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status}).`);
  return body;
}

let preferProxy = false;
/** When true, game imports go through our own server instead of straight to chess.com / Lichess. */
export function setPreferProxy(value) {
  preferProxy = Boolean(value);
}

async function withFallback(direct, viaProxy) {
  if (preferProxy) return viaProxy();
  try {
    return await direct();
  } catch (err) {
    if (err instanceof ApiError && err.final) throw err;
    return viaProxy();
  }
}

// ------------------------------------------------------------------ public

export async function fetchGames(source, username, limit = 20) {
  const name = username.trim();
  if (!validUsername(name)) throw new Error('That does not look like a valid username.');
  const key = source === 'chesscom' ? 'chesscom' : 'lichess';
  return withFallback(
    () => (key === 'chesscom' ? directChessCom(name, limit) : directLichess(name, limit)),
    async () => (await proxy(`/api/games/${key}/${encodeURIComponent(name)}?limit=${limit}`)).games,
  );
}

/** Accepts a lichess game URL or a bare 8/12-character id. */
export async function fetchLichessGame(input) {
  const match = String(input).match(/(?:lichess\.org\/(?:game\/export\/)?)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?:[/?#]|$)/);
  if (!match) throw new Error('Paste a lichess game URL such as https://lichess.org/AbCd1234');
  const id = match[1];
  return withFallback(
    () => directLichessGame(id),
    async () => (await proxy(`/api/games/lichess/game/${id}`)).game,
  );
}

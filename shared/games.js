// Code shared by the Node server (proxy) and the browser (direct CORS calls):
// username validation and normalisation of chess.com / Lichess game payloads to one shape.
//
//   { id, source, url, white: {name, rating}, black: {name, rating}, result,
//     timeClass, rated, endedAt (ms), opening?, pgn }

const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/;
const LICHESS_ID_RE = /^[A-Za-z0-9]{8}([A-Za-z0-9]{4})?$/;

export const validUsername = (name) => typeof name === 'string' && USERNAME_RE.test(name);
export const validLichessId = (id) => typeof id === 'string' && LICHESS_ID_RE.test(id);

const CHESSCOM_DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

export function normaliseChessCom(g) {
  const result = g.white?.result === 'win' ? '1-0' : g.black?.result === 'win' ? '0-1' : CHESSCOM_DRAWS.has(g.white?.result) ? '1/2-1/2' : '*';
  return {
    id: String(g.url ?? '').split('/').pop() || String(g.end_time),
    source: 'chess.com',
    url: typeof g.url === 'string' && g.url.startsWith('https://www.chess.com/') ? g.url : null,
    white: { name: g.white?.username ?? 'White', rating: g.white?.rating ?? null },
    black: { name: g.black?.username ?? 'Black', rating: g.black?.rating ?? null },
    result,
    timeClass: g.time_class ?? null,
    rated: Boolean(g.rated),
    endedAt: (g.end_time ?? 0) * 1000,
    opening: null,
    pgn: g.pgn,
  };
}

export function normaliseLichess(g) {
  const side = (p) => ({ name: p?.user?.name ?? (p?.aiLevel ? `Stockfish level ${p.aiLevel}` : 'Anonymous'), rating: p?.rating ?? null });
  return {
    id: g.id,
    source: 'lichess',
    url: `https://lichess.org/${g.id}`,
    white: side(g.players?.white),
    black: side(g.players?.black),
    result: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : g.status === 'started' ? '*' : '1/2-1/2',
    timeClass: g.speed ?? null,
    rated: Boolean(g.rated),
    endedAt: g.lastMoveAt ?? g.createdAt ?? 0,
    opening: g.opening?.name ?? null,
    pgn: g.pgn,
  };
}

/** Parse Lichess' NDJSON game stream into normalised standard-chess games. */
export function parseLichessNdjson(text) {
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter((g) => g && g.variant === 'standard' && g.pgn)
    .map(normaliseLichess);
}

/** Only standard chess games that actually have a PGN. */
export const normaliseChessComMonth = (month) =>
  (month.games ?? []).filter((g) => g.rules === 'chess' && g.pgn).map(normaliseChessCom).sort((a, b) => b.endedAt - a.endedAt);

export const CHESSCOM_ARCHIVES = (user) => `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`;
export const chessComArchivePrefix = (user) => `https://api.chess.com/pub/player/${user.toLowerCase()}/games/`;
export const LICHESS_GAMES = (user, limit) =>
  `https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${limit}&pgnInJson=true&clocks=false&evals=false&opening=true&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence`;
export const LICHESS_GAME = (id) => `https://lichess.org/game/export/${id}?pgnInJson=true&clocks=false&evals=false&opening=true`;

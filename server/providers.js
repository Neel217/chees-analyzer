// Fetching games from chess.com and lichess, normalised to one shape:
//
//   { id, source, url, white: {name, rating}, black: {name, rating}, result,
//     timeClass, rated, endedAt (ms), opening?, pgn }
import { HttpError } from './errors.js';
import {
  CHESSCOM_ARCHIVES,
  LICHESS_GAME,
  LICHESS_GAMES,
  chessComArchivePrefix,
  normaliseChessComMonth,
  normaliseLichess,
  parseLichessNdjson,
} from '../shared/games.js';

export { validLichessId, validUsername, normaliseChessCom, normaliseLichess } from '../shared/games.js';

export class GameProviders {
  /**
   * @param {{fetch?: typeof fetch, userAgent: string, timeoutMs: number}} opts
   */
  constructor({ fetch: fetchImpl = globalThis.fetch, userAgent, timeoutMs }) {
    this.fetch = fetchImpl;
    this.userAgent = userAgent;
    this.timeoutMs = timeoutMs;
  }

  async _get(url, accept = 'application/json') {
    let res;
    try {
      res = await this.fetch(url, {
        headers: { Accept: accept, 'User-Agent': this.userAgent },
        signal: AbortSignal.timeout(this.timeoutMs),
        redirect: 'error',
      });
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw new HttpError(504, 'The chess site took too long to respond.');
      throw new HttpError(502, 'Could not reach the chess site.');
    }
    if (res.status === 404) throw new HttpError(404, 'Player or game not found.');
    if (res.status === 429) throw new HttpError(429, 'The chess site is rate-limiting us. Try again in a minute.');
    if (!res.ok) throw new HttpError(502, `The chess site answered with ${res.status}.`);
    return res;
  }

  // ------------------------------------------------------------------ chess.com

  async chessCom(username, limit) {
    const archivesRes = await this._get(CHESSCOM_ARCHIVES(username));
    const { archives = [] } = await archivesRes.json();
    const prefix = chessComArchivePrefix(username);
    const urls = archives.filter((u) => typeof u === 'string' && u.startsWith(prefix)).reverse();

    const games = [];
    for (const url of urls.slice(0, 6)) {
      if (games.length >= limit) break;
      const month = await (await this._get(url)).json();
      games.push(...normaliseChessComMonth(month));
    }
    return games.slice(0, limit);
  }

  // ------------------------------------------------------------------ lichess

  async lichess(username, limit) {
    const res = await this._get(LICHESS_GAMES(username, limit), 'application/x-ndjson');
    return parseLichessNdjson(await res.text());
  }

  async lichessGame(id) {
    const res = await this._get(LICHESS_GAME(id), 'application/json');
    const g = await res.json();
    if (g.variant !== 'standard') throw new HttpError(422, 'Only standard chess games can be analysed.');
    const pgn = g.pgn ?? (await (await this._get(`https://lichess.org/game/export/${id}`, 'application/x-chess-pgn')).text());
    return normaliseLichess({ ...g, pgn });
  }
}

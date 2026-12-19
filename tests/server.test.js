import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const PGN = '[Event "x"]\n\n1. e4 e5 1/2-1/2';

function makeFetch() {
  return vi.fn(async (url) => {
    const u = String(url);
    if (u.endsWith('/games/archives')) {
      return json({ archives: ['https://api.chess.com/pub/player/magnus/games/2024/01', 'https://evil.example/steal'] });
    }
    if (u.endsWith('/games/2024/01')) {
      return json({
        games: [
          { url: 'https://www.chess.com/game/live/1', pgn: PGN, rules: 'chess', time_class: 'blitz', rated: true, end_time: 100, white: { username: 'magnus', rating: 2800, result: 'win' }, black: { username: 'bob', rating: 2700, result: 'resigned' } },
          { url: 'https://www.chess.com/game/live/2', pgn: PGN, rules: 'chess', time_class: 'rapid', rated: false, end_time: 200, white: { username: 'amy', rating: 1500, result: 'agreed' }, black: { username: 'magnus', rating: 1500, result: 'agreed' } },
          { url: 'https://www.chess.com/game/live/3', pgn: PGN, rules: 'chess960', end_time: 300, white: {}, black: {} },
        ],
      });
    }
    if (u.includes('lichess.org/api/games/user/')) {
      if (u.includes('/nobody')) return new Response('', { status: 404 });
      const row = { id: 'abcd1234', variant: 'standard', speed: 'blitz', rated: true, winner: 'black', lastMoveAt: 5, players: { white: { user: { name: 'Alice' }, rating: 1800 }, black: { user: { name: 'Bob' }, rating: 1900 } }, opening: { name: 'Sicilian Defense' }, pgn: PGN };
      return new Response([JSON.stringify(row), JSON.stringify({ ...row, id: 'zzzz9999', variant: 'crazyhouse' })].join('\n'), { status: 200 });
    }
    if (u.includes('lichess.org/game/export/')) {
      return json({ id: 'abcd1234', variant: 'standard', speed: 'rapid', players: { white: { user: { name: 'A' } }, black: { user: { name: 'B' } } }, winner: 'white', pgn: PGN });
    }
    return new Response('nope', { status: 500 });
  });
}

let server, base, fetchMock;
beforeAll(async () => {
  fetchMock = makeFetch();
  const config = { ...loadConfig({}), cacheTtlSeconds: 60, rateLimitPerMinute: 1000, upstreamRateLimitPerMinute: 1000 };
  const app = createApp({ config, fetch: fetchMock, serveStatic: false, log: { error() {} } });
  await new Promise((r) => (server = app.listen(0, '127.0.0.1', r)));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

describe('API', () => {
  it('reports health and sets security headers', async () => {
    const res = await fetch(`${base}/api/health`);
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    // cross-origin isolation => SharedArrayBuffer => multi-threaded Stockfish
    expect(res.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(res.headers.get('cross-origin-embedder-policy')).toBe('require-corp');
    // the page may call the public chess APIs directly
    const csp = res.headers.get('content-security-policy');
    expect(csp).toContain('https://api.chess.com');
    expect(csp).toContain('https://explorer.lichess.ovh');
    expect(csp).toContain("'wasm-unsafe-eval'");
  });

  it('normalises chess.com games, newest first, standard chess only', async () => {
    const res = await fetch(`${base}/api/games/chesscom/Magnus`);
    expect(res.status).toBe(200);
    const { games } = await res.json();
    expect(games.map((g) => g.id)).toEqual(['2', '1']);
    expect(games[1]).toMatchObject({ source: 'chess.com', result: '1-0', timeClass: 'blitz', white: { name: 'magnus', rating: 2800 } });
    expect(games[0].result).toBe('1/2-1/2');
  });

  it('never follows archive URLs that leave the chess.com API', async () => {
    await fetch(`${base}/api/games/chesscom/magnus?limit=5`);
    const called = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(called.some((u) => u.includes('evil.example'))).toBe(false);
  });

  it('serves repeated requests from the cache', async () => {
    await fetch(`${base}/api/games/chesscom/cacheuser`);
    const before = fetchMock.mock.calls.length;
    await fetch(`${base}/api/games/chesscom/cacheuser`);
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it('normalises lichess games and drops variants', async () => {
    const { games } = await (await fetch(`${base}/api/games/lichess/alice`)).json();
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({ id: 'abcd1234', source: 'lichess', result: '0-1', opening: 'Sicilian Defense', url: 'https://lichess.org/abcd1234' });
  });

  it('fetches a single lichess game by id', async () => {
    const { game } = await (await fetch(`${base}/api/games/lichess/game/abcd1234`)).json();
    expect(game).toMatchObject({ source: 'lichess', result: '1-0' });
  });

  it('validates input', async () => {
    expect((await fetch(`${base}/api/games/chesscom/a`)).status).toBe(400);
    expect((await fetch(`${base}/api/games/chesscom/${encodeURIComponent('../etc/passwd')}`)).status).toBe(400);
    expect((await fetch(`${base}/api/games/lichess/game/not_valid!`)).status).toBe(400);
  });

  it('maps upstream 404 to 404', async () => {
    const res = await fetch(`${base}/api/games/lichess/nobody`);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatch(/not found/i);
  });

  it('returns JSON 404 for unknown API routes', async () => {
    const res = await fetch(`${base}/api/nope`);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toMatch(/json/);
  });
});

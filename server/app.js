import compression from 'compression';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TtlCache } from './cache.js';
import { loadConfig } from './config.js';
import { HttpError } from './errors.js';
import { GameProviders, validLichessId, validUsername } from './providers.js';

const here = dirname(fileURLToPath(import.meta.url));
const distDir = join(here, '..', 'dist');

/**
 * Build the Express app. Everything that touches the outside world (config,
 * upstream fetch) is injectable so the app can be tested without a network.
 */
export function createApp({ config = loadConfig(), fetch: fetchImpl, serveStatic = true, log = console } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  const providers = new GameProviders({ fetch: fetchImpl ?? globalThis.fetch, userAgent: config.userAgent, timeoutMs: config.upstreamTimeoutMs });
  const cache = new TtlCache({ ttlMs: config.cacheTtlSeconds * 1000, maxEntries: config.cacheMaxEntries });

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          // 'wasm-unsafe-eval' lets the browser compile the Stockfish WebAssembly module (and nothing else).
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
          workerSrc: ["'self'", 'blob:'],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'"],
          // The browser may call the public CORS APIs directly (the server proxy is the fallback).
          connectSrc: ["'self'", 'https://api.chess.com', 'https://lichess.org', 'https://explorer.lichess.ovh'],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
        },
      },
      // require-corp + same-origin COOP => crossOriginIsolated => SharedArrayBuffer => multi-threaded Stockfish.
      crossOriginEmbedderPolicy: config.crossOriginIsolation ? { policy: 'require-corp' } : false,
      crossOriginOpenerPolicy: config.crossOriginIsolation ? { policy: 'same-origin' } : false,
    }),
  );
  app.use(compression());

  // ---- API
  const api = express.Router();
  api.use(rateLimit({ windowMs: 60_000, limit: config.rateLimitPerMinute, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many requests, slow down.' } }));
  const upstreamLimiter = rateLimit({ windowMs: 60_000, limit: config.upstreamRateLimitPerMinute, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many game lookups, try again in a minute.' } });

  api.get('/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ ok: true, uptime: Math.round(process.uptime()), cacheEntries: cache.size });
  });

  const parseLimit = (raw) => {
    const n = Number.parseInt(raw ?? '', 10);
    return Number.isFinite(n) ? Math.min(config.maxGames, Math.max(1, n)) : 20;
  };

  api.get('/games/chesscom/:username', upstreamLimiter, async (req, res, next) => {
    try {
      const { username } = req.params;
      if (!validUsername(username)) throw new HttpError(400, 'That does not look like a valid chess.com username.');
      const limit = parseLimit(req.query.limit);
      const games = await cache.wrap(`cc:${username.toLowerCase()}:${limit}`, () => providers.chessCom(username, limit));
      res.set('Cache-Control', 'public, max-age=60').json({ games });
    } catch (err) {
      next(err);
    }
  });

  api.get('/games/lichess/game/:id', upstreamLimiter, async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!validLichessId(id)) throw new HttpError(400, 'That does not look like a lichess game id.');
      const game = await cache.wrap(`li-game:${id.slice(0, 8)}`, () => providers.lichessGame(id.slice(0, 8)));
      res.set('Cache-Control', 'public, max-age=3600').json({ game });
    } catch (err) {
      next(err);
    }
  });

  api.get('/games/lichess/:username', upstreamLimiter, async (req, res, next) => {
    try {
      const { username } = req.params;
      if (!validUsername(username)) throw new HttpError(400, 'That does not look like a valid lichess username.');
      const limit = parseLimit(req.query.limit);
      const games = await cache.wrap(`li:${username.toLowerCase()}:${limit}`, () => providers.lichess(username, limit));
      res.set('Cache-Control', 'public, max-age=60').json({ games });
    } catch (err) {
      next(err);
    }
  });

  api.use((_req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use('/api', api);

  // ---- static front-end (built by `npm run build`)
  if (serveStatic && !existsSync(join(distDir, 'index.html'))) {
    log.warn?.('[chess-coach] dist/ not found - run "npm run build" (or use "npm run dev") to serve the web app. The API still works.');
  }
  if (serveStatic && existsSync(join(distDir, 'index.html'))) {
    app.use(
      '/assets',
      express.static(join(distDir, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }),
    );
    app.use(
      express.static(distDir, {
        maxAge: '1d',
        index: false,
        setHeaders: (res, path) => {
          if (path.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
          // Engine files sit in a versioned folder (see scripts/engine-version.mjs), so they never change in place.
          else if (/[\\/]engine[\\/]/.test(path)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      }),
    );
    app.get('*', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(join(distDir, 'index.html')));
  }

  // ---- errors
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' });
    log.error?.(`[error] ${req.method} ${req.originalUrl}`, err);
    return res.status(500).json({ error: 'Something went wrong on our side.' });
  });

  return app;
}

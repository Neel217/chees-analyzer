// All runtime configuration comes from environment variables (12-factor).
const int = (value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function loadConfig(env = process.env) {
  return {
    env: env.NODE_ENV || 'development',
    port: int(env.PORT, 3000, { min: 0, max: 65535 }),
    host: env.HOST || '0.0.0.0',
    // Set to the number of reverse proxies in front of the app (1 for most PaaS / nginx setups)
    // so rate-limiting sees the real client IP.
    trustProxy: int(env.TRUST_PROXY, 0, { min: 0, max: 10 }),
    rateLimitPerMinute: int(env.RATE_LIMIT_PER_MINUTE, 120, { min: 1 }),
    upstreamRateLimitPerMinute: int(env.UPSTREAM_RATE_LIMIT_PER_MINUTE, 20, { min: 1 }),
    cacheTtlSeconds: int(env.CACHE_TTL_SECONDS, 300, { min: 0 }),
    cacheMaxEntries: int(env.CACHE_MAX_ENTRIES, 500, { min: 1 }),
    upstreamTimeoutMs: int(env.UPSTREAM_TIMEOUT_MS, 12000, { min: 1000, max: 60000 }),
    // chess.com asks API clients to identify themselves. Keep it generic; add a contact URL
    // via UPSTREAM_USER_AGENT in your own deployment if you want to.
    userAgent: env.UPSTREAM_USER_AGENT || 'ChessCoachAnalyzer/1.0',
    maxGames: 50,
    // COOP/COEP headers enable SharedArrayBuffer => the multi-threaded engine. Set to 0 if you must embed the app
    // in a page that cannot be cross-origin isolated (the single-threaded engine is used automatically then).
    crossOriginIsolation: env.CROSS_ORIGIN_ISOLATION !== '0',
  };
}

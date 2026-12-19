import { createApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const app = createApp({ config });

const server = app.listen(config.port, config.host, () => {
  console.log(`[chess-coach] listening on http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port} (${config.env})`);
});

// Hardening against slow-loris style connections.
server.headersTimeout = 20_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 65_000;

function shutdown(signal) {
  console.log(`[chess-coach] ${signal} received, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => console.error('[chess-coach] unhandled rejection', err));

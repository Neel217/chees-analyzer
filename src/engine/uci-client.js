// Minimal, transport-agnostic UCI client.
//
// A "transport" is anything with:
//   send(line: string): void
//   onMessage(cb: (line: string) => void): void
//   terminate(): void
// The browser uses a Web Worker transport, the CLI/tests use a child process,
// so the exact same search/parse code is exercised in both places.

/**
 * Parse one `info ...` line. Returns null for lines we don't care about
 * (no score/pv, or lower/upper-bound scores that aren't final yet).
 * Scores are from the point of view of the SIDE TO MOVE.
 */
export function parseInfoLine(line) {
  if (!line.startsWith('info ') || !line.includes(' score ') || !line.includes(' pv ')) return null;
  const tokens = line.split(/\s+/);
  const out = { multipv: 1, depth: 0, pv: [] };
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'depth') out.depth = Number(tokens[++i]);
    else if (t === 'seldepth') out.seldepth = Number(tokens[++i]);
    else if (t === 'multipv') out.multipv = Number(tokens[++i]);
    else if (t === 'nodes') out.nodes = Number(tokens[++i]);
    else if (t === 'nps') out.nps = Number(tokens[++i]);
    else if (t === 'score') {
      const kind = tokens[++i];
      const value = Number(tokens[++i]);
      if (kind === 'cp') out.cp = value;
      else if (kind === 'mate') out.mate = value;
      const next = tokens[i + 1];
      if (next === 'lowerbound' || next === 'upperbound') return null;
    } else if (t === 'pv') {
      out.pv = tokens.slice(i + 1);
      break;
    }
  }
  if (out.cp == null && out.mate == null) return null;
  return out;
}

export class UciEngine {
  constructor(transport) {
    this.transport = transport;
    this.listeners = new Set();
    this.queue = Promise.resolve();
    this.ready = false;
    this.id = '';
    transport.onMessage((line) => {
      const text = String(line).trim();
      if (!text) return;
      if (text.startsWith('id name ')) this.id = text.slice(8);
      for (const fn of [...this.listeners]) fn(text);
    });
  }

  _send(cmd) {
    this.transport.send(cmd);
  }

  _waitFor(predicate, timeoutMs, what) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners.delete(handler);
        reject(new Error(`Engine timed out waiting for ${what}`));
      }, timeoutMs);
      const handler = (line) => {
        if (predicate(line)) {
          clearTimeout(timer);
          this.listeners.delete(handler);
          resolve(line);
        }
      };
      this.listeners.add(handler);
    });
  }

  async _sync() {
    const wait = this._waitFor((l) => l === 'readyok', 30000, 'readyok');
    this._send('isready');
    await wait;
  }

  /** Handshake and configure. Safe to call once after construction. */
  async init({ multiPv = 3, hashMb = 32, threads = 1, initTimeoutMs = 60000 } = {}) {
    const uciok = this._waitFor((l) => l === 'uciok', initTimeoutMs, 'uciok');
    this._send('uci');
    await uciok;
    this._send(`setoption name Hash value ${hashMb}`);
    if (threads > 1) this._send(`setoption name Threads value ${threads}`);
    this.threads = threads;
    this._send(`setoption name MultiPV value ${multiPv}`);
    this.multiPv = multiPv;
    await this._sync();
    this.ready = true;
    return this.id;
  }

  /** Set UCI options (e.g. {UCI_LimitStrength: true, UCI_Elo: 1500}) and wait until the engine has applied them. */
  async setOptions(options) {
    for (const [name, value] of Object.entries(options)) this._send(`setoption name ${name} value ${value}`);
    if ('MultiPV' in options) this.multiPv = Number(options.MultiPV);
    await this._sync();
  }

  async setMultiPv(n) {
    if (n === this.multiPv) return;
    this._send(`setoption name MultiPV value ${n}`);
    this.multiPv = n;
    await this._sync();
  }

  async newGame() {
    this._send('ucinewgame');
    await this._sync();
  }

  /** Abort the running search (its `analyze` promise resolves with what it had). */
  stop() {
    this._send('stop');
  }

  /**
   * Search one position. Calls are serialised, so it is safe to fire several.
   * @param {string} fen
   * @param {{depth?: number, movetime?: number, onUpdate?: (lines: object[]) => void}} opts
   * @returns {Promise<{lines: object[], bestmove: string|null}>}  scores from side-to-move's POV
   */
  analyze(fen, { depth = 16, movetime = 4000, onUpdate } = {}) {
    const run = () => this._analyze(fen, { depth, movetime, onUpdate });
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => {});
    return result;
  }

  _analyze(fen, { depth, movetime, onUpdate }) {
    return new Promise((resolve, reject) => {
      const byPv = new Map();
      let settled = false;
      const finish = (err, bestmove) => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        this.listeners.delete(handler);
        if (err) return reject(err);
        const lines = [...byPv.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
        resolve({ lines, bestmove });
      };
      const handler = (line) => {
        if (line.startsWith('bestmove')) {
          const mv = line.split(/\s+/)[1];
          finish(null, mv && mv !== '(none)' ? mv : null);
          return;
        }
        const info = parseInfoLine(line);
        if (!info) return;
        const prev = byPv.get(info.multipv);
        if (!prev || info.depth >= prev.depth) {
          byPv.set(info.multipv, info);
          if (onUpdate) onUpdate([...byPv.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v));
        }
      };
      // Hard guard in case the engine never answers (e.g. the worker died).
      const guard = setTimeout(() => {
        this._send('stop');
        setTimeout(() => finish(new Error('Engine did not respond')), 5000);
      }, movetime + 15000);
      this.listeners.add(handler);
      this._send(`position fen ${fen}`);
      this._send(`go depth ${depth} movetime ${movetime}`);
    });
  }

  dispose() {
    try {
      this._send('quit');
    } catch {
      /* worker already gone */
    }
    this.transport.terminate();
    this.listeners.clear();
  }
}

/** Browser transport: wraps a Web Worker running stockfish.js. */
export function createWorkerTransport(url) {
  const worker = new Worker(url);
  const handlers = [];
  worker.addEventListener('message', (e) => {
    const data = typeof e.data === 'string' ? e.data : e.data?.data ?? String(e.data);
    for (const h of handlers) h(data);
  });
  return {
    worker,
    send: (line) => worker.postMessage(line),
    onMessage: (cb) => handlers.push(cb),
    onError: (cb) => worker.addEventListener('error', cb),
    terminate: () => worker.terminate(),
  };
}

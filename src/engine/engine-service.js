// Owns the Stockfish Web Workers: lazy start, status reporting, stop and restart.
//
// Engine flavour is picked from what the page can do:
//  - cross-origin isolated (COOP/COEP headers present => SharedArrayBuffer works):
//      the multi-threaded WASM build, one engine using several threads
//  - otherwise: the single-threaded WASM build, a small pool of independent workers
// If the multi-threaded build fails to start for any reason we silently fall back to the
// single-threaded one, so analysis always works.
import { UciEngine, createWorkerTransport } from './uci-client.js';

// If the threaded build passed the probe but still failed to start, don't retry it again this session.
const MT_FAIL_KEY = 'cca:engine:mt-failed';
const mtFailedThisSession = () => {
  try {
    return sessionStorage.getItem(MT_FAIL_KEY) === '1';
  } catch {
    return false;
  }
};
const rememberMtFailure = () => {
  try {
    sessionStorage.setItem(MT_FAIL_KEY, '1');
  } catch {
    /* ignore */
  }
};
const resetMtFailure = () => {
  try {
    sessionStorage.removeItem(MT_FAIL_KEY);
  } catch {
    /* ignore */
  }
};

/**
 * Can this page run the multi-threaded WebAssembly build?  It needs SharedArrayBuffer (=> cross-origin isolation)
 * AND the ability to start workers from inside a worker (the engine spawns its own thread-workers).
 * Some embedded browsers (and old ones) block nested workers even when the page is isolated, so we test it.
 * @returns {Promise<{ok: boolean, reason: string}>}
 */
export async function probeThreadSupport(timeoutMs = 2500) {
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') return { ok: false, reason: 'this browser has no Web Workers / WebAssembly' };
  if (typeof SharedArrayBuffer === 'undefined' || globalThis.crossOriginIsolated !== true) {
    return { ok: false, reason: 'the page is not cross-origin isolated (no SharedArrayBuffer) - serve it with COOP/COEP headers' };
  }
  let url;
  let worker;
  try {
    const child = "postMessage('child-ok')";
    const parent = `onmessage=()=>{try{const c=new Worker(URL.createObjectURL(new Blob([${JSON.stringify(child)}])));c.onmessage=()=>postMessage('ok');c.onerror=()=>postMessage('fail')}catch(e){postMessage('fail')}}`;
    url = URL.createObjectURL(new Blob([parent], { type: 'text/javascript' }));
    worker = new Worker(url);
    const result = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve('timeout'), timeoutMs);
      worker.onmessage = (e) => {
        clearTimeout(timer);
        resolve(e.data);
      };
      worker.onerror = () => {
        clearTimeout(timer);
        resolve('fail');
      };
      worker.postMessage('go');
    });
    return result === 'ok' ? { ok: true, reason: '' } : { ok: false, reason: 'this browser does not allow workers to start workers (needed for engine threads)' };
  } catch {
    return { ok: false, reason: 'the worker probe failed' };
  } finally {
    worker?.terminate();
    if (url) URL.revokeObjectURL(url);
  }
}

const cores = () => (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2);

/** Half the logical cores (the page needs some), between 1 and 4 - each single-threaded engine holds ~50 MB. */
export function defaultPoolSize() {
  return Math.max(1, Math.min(4, Math.floor(cores() / 2)));
}

/** True when the browser can run the multi-threaded engine (SharedArrayBuffer + cross-origin isolation). */
export function canUseThreads() {
  return typeof SharedArrayBuffer !== 'undefined' && globalThis.crossOriginIsolated === true;
}

export class EngineService {
  /**
   * @param {{baseUrl: string, forceSingle?: boolean, onStatus?: (s: {state: 'idle'|'loading'|'ready'|'error', label: string, variant?: string}) => void}} opts
   *        baseUrl is the folder that holds stockfish.js / stockfish-mt.js (with a trailing slash)
   */
  constructor({ baseUrl, forceSingle = false, onStatus }) {
    this.baseUrl = baseUrl;
    this.forceSingle = forceSingle;
    this.onStatus = onStatus ?? (() => {});
    this.poolPromise = null;
    this.engines = [];
    this.playPromise = null;
    this.playEngineInstance = null;
    this.variant = null; // 'multi' | 'single'
    this.threadsNote = ''; // why threads are not in use (empty when they are)
  }

  setForceSingle(value) {
    if (value === this.forceSingle) return;
    if (!value) resetMtFailure(); // the user asked for threads again: give them a fresh try
    this.forceSingle = value;
    this.dispose();
  }

  async _boot(variant, { threads = 1, hashMb = 16, multiPv = 3, timeoutMs = 60000 } = {}) {
    const url = `${this.baseUrl}${variant === 'multi' ? 'stockfish-mt.js' : 'stockfish.js'}`;
    const transport = createWorkerTransport(url);
    const failed = new Promise((_, reject) => transport.onError((e) => reject(new Error(e.message || 'The engine worker crashed.'))));
    const engine = new UciEngine(transport);
    engine.variant = variant;
    try {
      await Promise.race([engine.init({ multiPv, hashMb, threads, initTimeoutMs: timeoutMs }), failed]);
    } catch (err) {
      engine.dispose();
      throw err;
    }
    return engine;
  }

  /** Resolves with the ready analysis engines (an array: a pool, or a single multi-threaded engine). */
  ready() {
    if (!this.poolPromise) {
      this.poolPromise = this._start().catch((err) => {
        this.dispose();
        this.onStatus({ state: 'error', label: 'Engine failed to start' });
        throw err;
      });
    }
    return this.poolPromise;
  }

  async _start() {
    if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') {
      throw new Error('This browser does not support Web Workers / WebAssembly, which the engine needs.');
    }
    this.onStatus({ state: 'loading', label: 'Loading Stockfish (7 MB, cached after the first visit)…' });

    let engines = null;
    this.threadsNote = '';
    if (this.forceSingle) this.threadsNote = 'single-threaded mode was chosen in Settings';
    else if (mtFailedThisSession()) this.threadsNote = 'the threaded build failed to start earlier in this session';
    else {
      const probe = await probeThreadSupport();
      if (!probe.ok) this.threadsNote = probe.reason;
      else {
        const threads = Math.max(1, Math.min(8, cores() - 1));
        try {
          const engine = await this._boot('multi', { threads, hashMb: 64, timeoutMs: 20000 });
          // Prove the threads really work before trusting them with a whole game.
          const warm = await Promise.race([engine.analyze('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { depth: 8, movetime: 3000 }), new Promise((_, rej) => setTimeout(() => rej(new Error('warm-up search timed out')), 8000))]);
          if (!warm.lines.length) throw new Error('warm-up search returned nothing');
          engines = [engine];
          this.variant = 'multi';
        } catch (err) {
          console.warn('[engine] multi-threaded build failed, using single-threaded:', err.message);
          this.threadsNote = `the threaded build failed to start (${err.message})`;
          rememberMtFailure();
        }
      }
    }
    if (!engines) {
      engines = await Promise.all(Array.from({ length: defaultPoolSize() }, () => this._boot('single')));
      this.variant = 'single';
    }
    this.engines = engines;
    for (const e of engines) {
      e.transport.onError(() => {
        // A crash after start: drop the pool so the next analysis restarts it.
        this.dispose();
        this.onStatus({ state: 'error', label: 'Engine stopped unexpectedly' });
      });
    }
    const name = engines[0].id || 'Stockfish';
    const label = this.variant === 'multi' ? `${name} · multi-threaded (${engines[0].threads} threads)` : `${name} · single-threaded WASM${engines.length > 1 ? ` ×${engines.length}` : ''}`;
    this.onStatus({ state: 'ready', label, variant: this.variant, threadsNote: this.threadsNote });
    return engines;
  }

  /** A dedicated engine for bots / sparring, so game play never fights with a review for the CPU. */
  playEngine() {
    if (!this.playPromise) {
      this.playPromise = (async () => {
        const multi = this.variant === 'multi' && !this.forceSingle;
        const threads = multi ? Math.max(1, Math.min(4, Math.floor(cores() / 2))) : 1;
        let engine;
        if (multi) {
          try {
            engine = await this._boot('multi', { threads, hashMb: 32, multiPv: 1, timeoutMs: 20000 });
          } catch {
            engine = null;
          }
        }
        engine ??= await this._boot('single', { hashMb: 32, multiPv: 1 });
        this.playEngineInstance = engine;
        engine.transport.onError(() => {
          this.playPromise = null;
          this.playEngineInstance = null;
        });
        return engine;
      })().catch((err) => {
        this.playPromise = null;
        throw err;
      });
    }
    return this.playPromise;
  }

  /** Stop whatever the analysis engines are searching right now. */
  stop() {
    for (const e of this.engines) e.stop();
  }

  stopPlay() {
    this.playEngineInstance?.stop();
  }

  dispose() {
    for (const e of this.engines) e.dispose();
    this.engines = [];
    this.poolPromise = null;
    this.playEngineInstance?.dispose();
    this.playEngineInstance = null;
    this.playPromise = null;
    this.variant = null;
  }
}

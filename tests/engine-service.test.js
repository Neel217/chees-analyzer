import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeThreadSupport } from '../src/engine/engine-service.js';

afterEach(() => vi.unstubAllGlobals());

describe('thread support probe', () => {
  it('explains when the page is not cross-origin isolated', async () => {
    vi.stubGlobal('Worker', class {});
    vi.stubGlobal('crossOriginIsolated', false);
    const r = await probeThreadSupport();
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/cross-origin isolated/);
  });

  it('explains when there are no workers at all', async () => {
    vi.stubGlobal('Worker', undefined);
    const r = await probeThreadSupport();
    expect(r).toMatchObject({ ok: false });
    expect(r.reason).toMatch(/Web Workers/);
  });

  it('reports nested workers as unsupported when the probe worker fails', async () => {
    class FakeWorker {
      postMessage() {
        setTimeout(() => this.onmessage?.({ data: 'fail' }), 0);
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('crossOriginIsolated', true);
    vi.stubGlobal('SharedArrayBuffer', SharedArrayBuffer);
    const r = await probeThreadSupport(500);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/workers to start workers/);
  });

  it('accepts a browser whose nested workers work', async () => {
    class FakeWorker {
      postMessage() {
        setTimeout(() => this.onmessage?.({ data: 'ok' }), 0);
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('crossOriginIsolated', true);
    expect((await probeThreadSupport(500)).ok).toBe(true);
  });
});

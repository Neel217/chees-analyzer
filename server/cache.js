// Tiny TTL cache with in-flight de-duplication, so a burst of identical requests
// results in a single upstream call.
export class TtlCache {
  constructor({ ttlMs, maxEntries }) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.store = new Map();
    this.inflight = new Map();
  }

  async wrap(key, loader) {
    const hit = this.store.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    if (hit) this.store.delete(key);

    if (this.inflight.has(key)) return this.inflight.get(key);
    const promise = (async () => {
      try {
        const value = await loader();
        if (this.ttlMs > 0) this.set(key, value);
        return value;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, promise);
    return promise;
  }

  set(key, value) {
    if (this.store.size >= this.maxEntries) {
      // Map iterates in insertion order, so the first key is the oldest.
      this.store.delete(this.store.keys().next().value);
    }
    this.store.set(key, { value, expires: Date.now() + this.ttlMs });
  }

  get size() {
    return this.store.size;
  }
}

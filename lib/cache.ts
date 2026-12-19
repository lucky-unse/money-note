type CacheEntry<T> = {
  value: T;
  expiresAt: number;
  storedAt: number;
};

const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export type CachedResult<T> = {
  data: T;
  stale: boolean;
  storedAt: number;
};

export async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  opts?: { fresh?: boolean; minFreshMs?: number },
): Promise<CachedResult<T>> {
  const now = Date.now();
  const hit = store.get(key) as CacheEntry<T> | undefined;
  const minFreshMs = opts?.minFreshMs ?? 15_000;

  if (hit && !opts?.fresh && hit.expiresAt > now) {
    return { data: hit.value, stale: false, storedAt: hit.storedAt };
  }

  if (hit && opts?.fresh && now - hit.storedAt < minFreshMs) {
    return { data: hit.value, stale: hit.expiresAt <= now, storedAt: hit.storedAt };
  }

  const pending = inflight.get(key) as Promise<CachedResult<T>> | undefined;
  if (pending) return pending;

  const task = (async () => {
    try {
      const value = await loader();
      const storedAt = Date.now();
      store.set(key, { value, expiresAt: storedAt + ttlMs, storedAt });
      return { data: value, stale: false, storedAt };
    } catch (error) {
      if (hit) {
        return { data: hit.value, stale: true, storedAt: hit.storedAt };
      }
      throw error;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, task);
  return task;
}

export function peekCache<T>(key: string): CachedResult<T> | null {
  const hit = store.get(key) as CacheEntry<T> | undefined;
  if (!hit) return null;
  return { data: hit.value, stale: hit.expiresAt <= Date.now(), storedAt: hit.storedAt };
}

// Tiny per-instance cache for admin reads that may be a few minutes stale.
// - TTL per key; a hit returns the stored value (its own generatedAt stays
//   honest: it is when the data was read, not when it was served).
// - In-flight dedupe: concurrent requests for the same key share one read.
// - A failed read is not cached.
// Per server instance (a cold serverless instance starts empty); no size limit
// to worry about, unlike unstable_cache's 2 MB item cap.

type Entry<T> = { at: number; value?: T; pending?: Promise<T> };

const store = new Map<string, Entry<unknown>>();
const MAX_KEYS = 64;

export async function cached<T>(key: string, ttlMs: number, read: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  const hit = store.get(key) as Entry<T> | undefined;
  if (hit?.pending) return hit.pending;
  if (hit && "value" in hit && now() - hit.at < ttlMs) return hit.value as T;

  const pending = read();
  store.set(key, { at: now(), pending });
  try {
    const value = await pending;
    store.set(key, { at: now(), value });
    if (store.size > MAX_KEYS) {
      // Drop the oldest entries (Map keeps insertion order).
      for (const k of store.keys()) {
        if (store.size <= MAX_KEYS) break;
        store.delete(k);
      }
    }
    return value;
  } catch (e) {
    store.delete(key);
    throw e;
  }
}

/** Test helper / manual reset. */
export function clearCached(prefix = ""): void {
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
}

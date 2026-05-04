// Lightweight edge cache wrapper.
//
// In Cloudflare Workers, `caches.default` provides a per-colo HTTP cache that's
// shared across all requests hitting that colo. We use it as a key/value store
// for serialised JSON payloads. Falls back to a per-process in-memory Map when
// running in Node/dev where `caches` doesn't exist.

type MemEntry = { body: string; expiresAt: number };
const memStore = new Map<string, MemEntry>();

const CACHE_ORIGIN = "https://edge-cache.local";

function getCfCache(): Cache | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = (globalThis as any).caches;
    if (c && typeof c.default !== "undefined") return c.default as Cache;
    return null;
  } catch {
    return null;
  }
}

function makeUrl(key: string): string {
  return `${CACHE_ORIGIN}/${encodeURIComponent(key)}`;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const cf = getCfCache();
  if (cf) {
    const res = await cf.match(makeUrl(key));
    if (!res) return null;
    try {
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }
  const entry = memStore.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    memStore.delete(key);
    return null;
  }
  try {
    return JSON.parse(entry.body) as T;
  } catch {
    return null;
  }
}

export async function cacheSet<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
  const body = JSON.stringify(value);
  const cf = getCfCache();
  if (cf) {
    const res = new Response(body, {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": `public, max-age=${ttlSeconds}`,
      },
    });
    await cf.put(makeUrl(key), res);
    return;
  }
  memStore.set(key, { body, expiresAt: Date.now() + ttlSeconds * 1000 });
}

export async function cacheDelete(key: string): Promise<void> {
  const cf = getCfCache();
  if (cf) {
    await cf.delete(makeUrl(key));
    return;
  }
  memStore.delete(key);
}

export async function cached<T>(
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T>,
): Promise<T> {
  const hit = await cacheGet<T>(key);
  if (hit !== null) return hit;
  const fresh = await loader();
  // Fire-and-forget; don't block response on cache write
  void cacheSet(key, fresh, ttlSeconds).catch(() => {});
  return fresh;
}

export const CACHE_KEYS = {
  homeData: "home:data:v1",
} as const;

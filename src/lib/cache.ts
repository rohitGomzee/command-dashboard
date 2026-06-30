// Simple in-memory cache with TTL — shared across all API routes
// Reduces upstream API hits when multiple endpoints (or polls) need the same data

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<any>>();

export function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setCached<T>(key: string, data: T, ttlMs: number): T {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
  return data;
}

export async function getOrFetch<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<{ data: T; cached: boolean }> {
  const existing = getCached<T>(key);
  if (existing !== null) {
    return { data: existing, cached: true };
  }
  const fresh = await fetcher();
  setCached(key, fresh, ttlMs);
  return { data: fresh, cached: false };
}

// Clear all cache entries (useful for forced refresh)
export function clearCache(): void {
  cache.clear();
}

export function cacheStats(): { size: number; keys: string[] } {
  return { size: cache.size, keys: [...cache.keys()] };
}

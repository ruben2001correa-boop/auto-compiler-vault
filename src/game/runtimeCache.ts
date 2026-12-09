import { getDistanceTierInfo, type DistanceTierInfo } from './worldGen';

export interface CacheStats {
  hits: number;
  misses: number;
  size: number;
  maxEntries: number;
}

/**
 * Bounded LRU + TTL cache to prevent stale lookups and avoid repeated per-frame work.
 */
export class TtlLruCache<K, V> {
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly store = new Map<K, { value: V; expiresAt: number }>();
  private hits = 0;
  private misses = 0;

  constructor(maxEntries = 128, ttlMs = 60_000) {
    this.maxEntries = Math.max(8, maxEntries);
    this.ttlMs = Math.max(250, ttlMs);
  }

  get(key: K, now = Date.now()): V | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (now > entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    // Refresh recency in insertion order
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(key: K, value: V, now = Date.now(), customTtlMs?: number): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    }
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAt: now + Math.max(250, customTtlMs ?? this.ttlMs),
    });
  }

  delete(key: K): boolean {
    return this.store.delete(key);
  }

  pruneExpired(now = Date.now()): number {
    let removed = 0;
    for (const [k, v] of this.store.entries()) {
      if (now > v.expiresAt) {
        this.store.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
  }

  getStats(): CacheStats {
    return {
      hits: this.hits,
      misses: this.misses,
      size: this.store.size,
      maxEntries: this.maxEntries,
    };
  }
}

/**
 * Fault containment wrapper for non-fatal subsystems (multiplayer, AI fallback, HUD extras).
 * Ensures an exception in an auxiliary module never crashes the core simulation loop.
 */
export function safeSubsystemRun<T>(fallback: T, fn: () => T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

// Quantized spatial cache for ocean distance tiers (avoids repeated hypot/tier lookup)
const distanceTierCache = new TtlLruCache<string, DistanceTierInfo>(256, 30_000);

export function getCachedDistanceTierInfo(x: number, y: number): DistanceTierInfo {
  const qx = Math.round(x / 180);
  const qy = Math.round(y / 180);
  const key = `${qx},${qy}`;
  const hit = distanceTierCache.get(key);
  if (hit) return hit;
  const computed = getDistanceTierInfo(x, y);
  distanceTierCache.set(key, computed);
  return computed;
}

// Shared bounded cache for offline/local contextual NPC replies
export const npcFallbackReplyCache = new TtlLruCache<string, string>(96, 120_000);

// Bounded cache for formatted bounty labels
const bountyTextCache = new TtlLruCache<number, string>(128, 60_000);

export function formatBountyLabel(bounty: number): string {
  const safe = Number.isFinite(bounty) ? Math.max(0, Math.round(bounty)) : 0;
  const cached = bountyTextCache.get(safe);
  if (cached) return cached;
  const formatted =
    safe <= 0
      ? '0 B (Sin orden)'
      : `${safe.toLocaleString('es-ES')} B`;
  bountyTextCache.set(safe, formatted);
  return formatted;
}

import type {
  CacheEntry,
  CachePolicyConfig,
  CacheStats,
  CircuitBreakerState,
  ExecutionMode,
  ICachePersistence,
  UpsPowerState,
} from './boardTypes';
import { computeStateChecksum } from './syncState';

export class MemoryPersistenceAdapter implements ICachePersistence {
  private store = new Map<string, CacheEntry>();

  async get<T = unknown>(key: string): Promise<CacheEntry<T> | null> {
    const item = this.store.get(key) as CacheEntry<T> | undefined;
    return item ? { ...item } : null;
  }

  async set<T = unknown>(entry: CacheEntry<T>): Promise<void> {
    this.store.set(entry.key, { ...entry });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async clear(): Promise<void> {
    this.store.clear();
  }

  async keys(): Promise<string[]> {
    return Array.from(this.store.keys());
  }
}

function estimateBytes(value: unknown): number {
  try {
    return JSON.stringify(value).length * 2;
  } catch {
    return 256;
  }
}

export interface PowerSafeExecuteOptions<T> {
  key?: string;
  primaryMode: ExecutionMode;
  fallbackModes?: ExecutionMode[];
  timeoutMs?: number;
  upsState?: UpsPowerState;
  pinResult?: boolean;
  ttlMs?: number;
  readThroughCache?: boolean;
  execute: (mode: ExecutionMode, signal: AbortSignal) => Promise<T>;
  onPowerContingency?: (reason: string) => Promise<void>;
}

export interface PowerSafeExecuteResult<T> {
  value: T;
  executedIn: ExecutionMode;
  usedFallback: boolean;
  fromCache: boolean;
  circuitState: CircuitBreakerState;
}

export class HybridCacheAndFallback {
  private policy: CachePolicyConfig;
  private l2: ICachePersistence;
  private l1 = new Map<string, CacheEntry>();
  private l1Bytes = 0;
  private hits = 0;
  private l1Hits = 0;
  private l2Hits = 0;
  private misses = 0;
  private evictions = 0;

  // Circuit breaker state
  private circuitState: CircuitBreakerState = 'closed';
  private failureCount = 0;
  private failureThreshold = 3;
  private cooldownMs = 8000;
  private openedAtMs = 0;
  private halfOpenProbeInFlight: Promise<unknown> | null = null;

  constructor(
    policy: CachePolicyConfig,
    persistence: ICachePersistence = new MemoryPersistenceAdapter(),
    breakerOptions?: { failureThreshold?: number; cooldownMs?: number },
  ) {
    this.policy = policy;
    this.l2 = persistence;
    if (breakerOptions?.failureThreshold) {
      this.failureThreshold = breakerOptions.failureThreshold;
    }
    if (breakerOptions?.cooldownMs) {
      this.cooldownMs = breakerOptions.cooldownMs;
    }
  }

  getCircuitState(): CircuitBreakerState {
    if (this.circuitState === 'open' && Date.now() - this.openedAtMs >= this.cooldownMs) {
      this.circuitState = 'half_open';
    }
    return this.circuitState;
  }

  recordRemoteSuccess(): void {
    this.failureCount = 0;
    this.circuitState = 'closed';
  }

  recordRemoteFailure(): void {
    this.failureCount += 1;
    if (this.circuitState === 'half_open' || this.failureCount >= this.failureThreshold) {
      this.circuitState = 'open';
      this.openedAtMs = Date.now();
    }
  }

  private touchL1(entry: CacheEntry): void {
    this.l1.delete(entry.key);
    entry.lastAccessMs = Date.now();
    this.l1.set(entry.key, entry);
  }

  private evictIfNeeded(incomingBytes: number): void {
    const maxEntries = Math.max(1, this.policy.l1MaxEntries);
    const maxBytes = Math.max(1024, this.policy.l1MaxBytes);

    while (this.l1.size >= maxEntries || this.l1Bytes + incomingBytes > maxBytes) {
      let evictKey: string | null = null;
      for (const [k, v] of this.l1.entries()) {
        if (!v.pinned) {
          evictKey = k;
          break;
        }
      }
      if (!evictKey) {
        // All entries are pinned; stop evicting to respect pin contract
        break;
      }
      const victim = this.l1.get(evictKey);
      if (victim) {
        this.l1Bytes = Math.max(0, this.l1Bytes - victim.sizeBytes);
      }
      this.l1.delete(evictKey);
      this.evictions += 1;
    }
  }

  async setCached<T>(
    key: string,
    value: T,
    options?: { ttlMs?: number; pinned?: boolean },
  ): Promise<CacheEntry<T>> {
    const now = Date.now();
    const ttlMs = options?.ttlMs ?? this.policy.defaultTtlMs;
    const sizeBytes = estimateBytes(value);
    const existing = this.l1.get(key);
    if (existing) {
      this.l1Bytes = Math.max(0, this.l1Bytes - existing.sizeBytes);
      this.l1.delete(key);
    }
    this.evictIfNeeded(sizeBytes);

    const entry: CacheEntry<T> = {
      key,
      value,
      sizeBytes,
      pinned: Boolean(options?.pinned),
      createdAtMs: now,
      expiresAtMs: now + ttlMs,
      lastAccessMs: now,
      checksum: computeStateChecksum(value),
    };
    this.l1.set(key, entry);
    this.l1Bytes += sizeBytes;
    await this.l2.set(entry);
    return entry;
  }

  async getCached<T>(key: string): Promise<T | null> {
    const now = Date.now();
    const l1Hit = this.l1.get(key) as CacheEntry<T> | undefined;
    if (l1Hit) {
      if (l1Hit.expiresAtMs > now) {
        this.hits += 1;
        this.l1Hits += 1;
        this.touchL1(l1Hit);
        return l1Hit.value;
      }
      this.l1Bytes = Math.max(0, this.l1Bytes - l1Hit.sizeBytes);
      this.l1.delete(key);
    }

    const l2Hit = await this.l2.get<T>(key);
    if (l2Hit && l2Hit.expiresAtMs > now) {
      this.hits += 1;
      this.l2Hits += 1;
      this.evictIfNeeded(l2Hit.sizeBytes);
      this.l1.set(key, l2Hit);
      this.l1Bytes += l2Hit.sizeBytes;
      return l2Hit.value;
    }

    this.misses += 1;
    return null;
  }

  async withTimeoutAbort<T>(
    timeoutMs: number,
    fn: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;

    try {
      return await new Promise<T>((resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort(new Error(`Timeout de ${timeoutMs}ms excedido`));
          reject(new Error(`Timeout de ${timeoutMs}ms excedido`));
        }, timeoutMs);

        fn(controller.signal).then(
          (val) => resolve(val),
          (err) => reject(err),
        );
      });
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  private async runRemoteWithBreaker<T>(
    mode: ExecutionMode,
    timeoutMs: number,
    execute: (mode: ExecutionMode, signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const state = this.getCircuitState();
    if (state === 'open') {
      throw new Error(`Circuit breaker abierto para "${mode}"`);
    }

    if (state === 'half_open') {
      if (this.halfOpenProbeInFlight) {
        return (await this.halfOpenProbeInFlight) as T;
      }
      const probe = this.withTimeoutAbort(timeoutMs, (sig) => execute(mode, sig))
        .then((res) => {
          this.recordRemoteSuccess();
          return res;
        })
        .catch((err) => {
          this.recordRemoteFailure();
          throw err;
        })
        .finally(() => {
          this.halfOpenProbeInFlight = null;
        });
      this.halfOpenProbeInFlight = probe;
      return await probe;
    }

    try {
      const res = await this.withTimeoutAbort(timeoutMs, (sig) => execute(mode, sig));
      this.recordRemoteSuccess();
      return res;
    } catch (err) {
      this.recordRemoteFailure();
      throw err;
    }
  }

  async executeWithPowerSafeFallback<T>(
    options: PowerSafeExecuteOptions<T>,
  ): Promise<PowerSafeExecuteResult<T>> {
    const timeoutMs = options.timeoutMs ?? 2500;
    const upsState = options.upsState ?? 'online_stable';

    if (options.readThroughCache && options.key) {
      const cached = await this.getCached<T>(options.key);
      if (cached !== null) {
        return {
          value: cached,
          executedIn: 'local',
          usedFallback: false,
          fromCache: true,
          circuitState: this.getCircuitState(),
        };
      }
    }

    if (upsState === 'battery_critical_shutdown') {
      if (options.onPowerContingency) {
        await options.onPowerContingency('battery_critical_shutdown');
      }
      const localRes = await this.withTimeoutAbort(timeoutMs, (sig) =>
        options.execute('local', sig),
      );
      if (options.key) {
        await this.setCached(options.key, localRes, {
          ttlMs: options.ttlMs,
          pinned: options.pinResult,
        });
      }
      return {
        value: localRes,
        executedIn: 'local',
        usedFallback: options.primaryMode !== 'local',
        fromCache: false,
        circuitState: this.getCircuitState(),
      };
    }

    const chain: ExecutionMode[] = [options.primaryMode];
    for (const m of options.fallbackModes ?? []) {
      if (!chain.includes(m)) chain.push(m);
    }
    if (!chain.includes('local')) chain.push('local');

    let lastError: unknown = null;
    for (let i = 0; i < chain.length; i++) {
      const mode = chain[i];
      try {
        const value =
          mode === 'local'
            ? await this.withTimeoutAbort(timeoutMs, (sig) => options.execute('local', sig))
            : await this.runRemoteWithBreaker(mode, timeoutMs, options.execute);

        if (options.key) {
          await this.setCached(options.key, value, {
            ttlMs: options.ttlMs,
            pinned: options.pinResult,
          });
        }
        return {
          value,
          executedIn: mode,
          usedFallback: i > 0,
          fromCache: false,
          circuitState: this.getCircuitState(),
        };
      } catch (err) {
        lastError = err;
      }
    }

    // Last resort: return cached snapshot if available
    if (options.key) {
      const cached = await this.getCached<T>(options.key);
      if (cached !== null) {
        return {
          value: cached,
          executedIn: 'local',
          usedFallback: true,
          fromCache: true,
          circuitState: this.getCircuitState(),
        };
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Fallo total en executeWithPowerSafeFallback');
  }

  getStats(): CacheStats {
    const total = this.hits + this.misses;
    const hitRatePct = total > 0 ? Number(((this.hits / total) * 100).toFixed(1)) : 0;
    return {
      entries: this.l1.size,
      bytes: this.l1Bytes,
      hits: this.hits,
      l1Hits: this.l1Hits,
      l2Hits: this.l2Hits,
      misses: this.misses,
      hitRatePct,
      evictions: this.evictions,
    };
  }
}

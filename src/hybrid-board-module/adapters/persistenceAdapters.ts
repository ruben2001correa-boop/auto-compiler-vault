import type {
  CacheEntry,
  ICachePersistence,
  IOutboxPersistence,
  OutboxRecord,
} from '../core/boardTypes';
import { MemoryPersistenceAdapter } from '../core/cacheAndFallback';
import { InMemoryOutboxPersistence } from '../core/syncState';

interface NodeFsModule {
  mkdir(path: string, opts?: { recursive?: boolean }): Promise<void>;
  readFile(path: string, encoding: 'utf8'): Promise<string>;
  writeFile(path: string, data: string, encoding: 'utf8'): Promise<void>;
  rename(oldPath: string, newPath: string): Promise<void>;
}

interface NodePathModule {
  dirname(p: string): string;
  join(...paths: string[]): string;
}

function isNodeRuntime(): boolean {
  return typeof process !== 'undefined' && Boolean(process.versions?.node) && typeof window === 'undefined';
}

async function loadNodeModules(): Promise<{ fs: NodeFsModule; path: NodePathModule } | null> {
  if (!isNodeRuntime()) return null;
  try {
    const fsSpec = 'node:fs/promises';
    const pathSpec = 'node:path';
    const fsMod = (await import(/* @vite-ignore */ fsSpec)) as NodeFsModule;
    const pathMod = (await import(/* @vite-ignore */ pathSpec)) as NodePathModule;
    return { fs: fsMod, path: pathMod };
  } catch {
    return null;
  }
}

export class NodeFsCachePersistence implements ICachePersistence {
  private filePath: string;
  private fallback = new MemoryPersistenceAdapter();
  private cacheMap: Record<string, CacheEntry> | null = null;

  constructor(filePath = '.data/hybrid-board-cache.json') {
    this.filePath = filePath;
  }

  private async ensureLoaded(): Promise<Record<string, CacheEntry> | null> {
    if (this.cacheMap) return this.cacheMap;
    const mods = await loadNodeModules();
    if (!mods) return null;
    try {
      const raw = await mods.fs.readFile(this.filePath, 'utf8');
      this.cacheMap = JSON.parse(raw) as Record<string, CacheEntry>;
    } catch {
      this.cacheMap = {};
    }
    return this.cacheMap;
  }

  private async flushToDisk(): Promise<void> {
    if (!this.cacheMap) return;
    const mods = await loadNodeModules();
    if (!mods) return;
    await mods.fs.mkdir(mods.path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await mods.fs.writeFile(tmp, JSON.stringify(this.cacheMap, null, 2), 'utf8');
    await mods.fs.rename(tmp, this.filePath);
  }

  async get<T = unknown>(key: string): Promise<CacheEntry<T> | null> {
    const map = await this.ensureLoaded();
    if (!map) return this.fallback.get<T>(key);
    return (map[key] as CacheEntry<T> | undefined) ?? null;
  }

  async set<T = unknown>(entry: CacheEntry<T>): Promise<void> {
    const map = await this.ensureLoaded();
    if (!map) return this.fallback.set(entry);
    map[entry.key] = entry;
    await this.flushToDisk();
  }

  async delete(key: string): Promise<void> {
    const map = await this.ensureLoaded();
    if (!map) return this.fallback.delete(key);
    delete map[key];
    await this.flushToDisk();
  }

  async clear(): Promise<void> {
    const map = await this.ensureLoaded();
    if (!map) return this.fallback.clear();
    this.cacheMap = {};
    await this.flushToDisk();
  }

  async keys(): Promise<string[]> {
    const map = await this.ensureLoaded();
    if (!map) return this.fallback.keys();
    return Object.keys(map);
  }
}

export class NodeFsOutboxPersistence implements IOutboxPersistence {
  private filePath: string;
  private checkpointPath: string;
  private fallback = new InMemoryOutboxPersistence();

  constructor(baseDir = '.data') {
    this.filePath = `${baseDir}/hybrid-board-outbox.json`;
    this.checkpointPath = `${baseDir}/hybrid-board-checkpoints.json`;
  }

  async loadAll(): Promise<OutboxRecord[]> {
    const mods = await loadNodeModules();
    if (!mods) return this.fallback.loadAll();
    try {
      const raw = await mods.fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as OutboxRecord[]) : [];
    } catch {
      return [];
    }
  }

  async saveAll(records: OutboxRecord[]): Promise<void> {
    const mods = await loadNodeModules();
    if (!mods) return this.fallback.saveAll(records);
    await mods.fs.mkdir(mods.path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await mods.fs.writeFile(tmp, JSON.stringify(records, null, 2), 'utf8');
    await mods.fs.rename(tmp, this.filePath);
  }

  async append(record: OutboxRecord): Promise<void> {
    const current = await this.loadAll();
    const idx = current.findIndex((r) => r.recordId === record.recordId);
    if (idx >= 0) {
      current[idx] = record;
    } else {
      current.push(record);
    }
    await this.saveAll(current);
  }

  async removeByIds(recordIds: string[]): Promise<void> {
    if (recordIds.length === 0) return;
    const idSet = new Set(recordIds);
    const current = await this.loadAll();
    await this.saveAll(current.filter((r) => !idSet.has(r.recordId)));
  }

  async saveCheckpoint(checkpointId: string, data: unknown): Promise<void> {
    const mods = await loadNodeModules();
    if (!mods) return this.fallback.saveCheckpoint(checkpointId, data);
    let store: Record<string, unknown> = {};
    try {
      store = JSON.parse(await mods.fs.readFile(this.checkpointPath, 'utf8')) as Record<string, unknown>;
    } catch {
      store = {};
    }
    store[checkpointId] = data;
    await mods.fs.mkdir(mods.path.dirname(this.checkpointPath), { recursive: true });
    await mods.fs.writeFile(this.checkpointPath, JSON.stringify(store, null, 2), 'utf8');
  }

  async loadCheckpoint<T = unknown>(checkpointId: string): Promise<T | null> {
    const mods = await loadNodeModules();
    if (!mods) return this.fallback.loadCheckpoint<T>(checkpointId);
    try {
      const store = JSON.parse(await mods.fs.readFile(this.checkpointPath, 'utf8')) as Record<string, unknown>;
      return (store[checkpointId] as T | undefined) ?? null;
    } catch {
      return null;
    }
  }
}

function openHybridBrowserDb(dbName: string): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('cache')) {
          db.createObjectStore('cache', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('outbox')) {
          db.createObjectStore('outbox', { keyPath: 'recordId' });
        }
        if (!db.objectStoreNames.contains('checkpoints')) {
          db.createObjectStore('checkpoints', { keyPath: 'checkpointId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLocalStorageJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalStorageJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / private mode errors
  }
}

export class BrowserIndexedDbCachePersistence implements ICachePersistence {
  private dbName: string;
  private lsKey: string;
  private memoryFallback = new MemoryPersistenceAdapter();

  constructor(dbName = 'hybrid_board_app_db') {
    this.dbName = dbName;
    this.lsKey = `${dbName}:cache_v1`;
  }

  async get<T = unknown>(key: string): Promise<CacheEntry<T> | null> {
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      const map = readLocalStorageJson<Record<string, CacheEntry<T>>>(this.lsKey, {});
      return map[key] ?? (await this.memoryFallback.get<T>(key));
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('cache', 'readonly');
        const req = tx.objectStore('cache').get(key);
        req.onsuccess = () => resolve((req.result as CacheEntry<T> | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async set<T = unknown>(entry: CacheEntry<T>): Promise<void> {
    await this.memoryFallback.set(entry);
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      const map = readLocalStorageJson<Record<string, CacheEntry>>(this.lsKey, {});
      map[entry.key] = entry;
      writeLocalStorageJson(this.lsKey, map);
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('cache', 'readwrite');
        tx.objectStore('cache').put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async delete(key: string): Promise<void> {
    await this.memoryFallback.delete(key);
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      const map = readLocalStorageJson<Record<string, CacheEntry>>(this.lsKey, {});
      delete map[key];
      writeLocalStorageJson(this.lsKey, map);
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('cache', 'readwrite');
        tx.objectStore('cache').delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async clear(): Promise<void> {
    await this.memoryFallback.clear();
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      writeLocalStorageJson(this.lsKey, {});
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('cache', 'readwrite');
        tx.objectStore('cache').clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async keys(): Promise<string[]> {
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      const map = readLocalStorageJson<Record<string, CacheEntry>>(this.lsKey, {});
      const lsKeys = Object.keys(map);
      return lsKeys.length > 0 ? lsKeys : this.memoryFallback.keys();
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('cache', 'readonly');
        const req = tx.objectStore('cache').getAllKeys();
        req.onsuccess = () => resolve((req.result || []).map(String));
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }
}

export class BrowserIndexedDbOutboxPersistence implements IOutboxPersistence {
  private dbName: string;
  private lsKey: string;
  private lsCheckpointKey: string;
  private memoryFallback = new InMemoryOutboxPersistence();

  constructor(dbName = 'hybrid_board_app_db') {
    this.dbName = dbName;
    this.lsKey = `${dbName}:outbox_v1`;
    this.lsCheckpointKey = `${dbName}:checkpoints_v1`;
  }

  async loadAll(): Promise<OutboxRecord[]> {
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      const ls = readLocalStorageJson<OutboxRecord[] | null>(this.lsKey, null);
      return ls ?? (await this.memoryFallback.loadAll());
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('outbox', 'readonly');
        const req = tx.objectStore('outbox').getAll();
        req.onsuccess = () => resolve((req.result as OutboxRecord[] | undefined) ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  async saveAll(records: OutboxRecord[]): Promise<void> {
    await this.memoryFallback.saveAll(records);
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      writeLocalStorageJson(this.lsKey, records);
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('outbox', 'readwrite');
        const store = tx.objectStore('outbox');
        store.clear();
        for (const rec of records) {
          store.put(rec);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async append(record: OutboxRecord): Promise<void> {
    await this.memoryFallback.append(record);
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      const current = readLocalStorageJson<OutboxRecord[]>(this.lsKey, []);
      const idx = current.findIndex((r) => r.recordId === record.recordId);
      if (idx >= 0) current[idx] = record;
      else current.push(record);
      writeLocalStorageJson(this.lsKey, current);
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('outbox', 'readwrite');
        tx.objectStore('outbox').put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async removeByIds(recordIds: string[]): Promise<void> {
    if (recordIds.length === 0) return;
    await this.memoryFallback.removeByIds(recordIds);
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      const idSet = new Set(recordIds);
      const current = readLocalStorageJson<OutboxRecord[]>(this.lsKey, []);
      writeLocalStorageJson(
        this.lsKey,
        current.filter((r) => !idSet.has(r.recordId)),
      );
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('outbox', 'readwrite');
        const store = tx.objectStore('outbox');
        for (const id of recordIds) {
          store.delete(id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async saveCheckpoint(checkpointId: string, data: unknown): Promise<void> {
    await this.memoryFallback.saveCheckpoint(checkpointId, data);
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      const store = readLocalStorageJson<Record<string, unknown>>(this.lsCheckpointKey, {});
      store[checkpointId] = data;
      writeLocalStorageJson(this.lsCheckpointKey, store);
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('checkpoints', 'readwrite');
        tx.objectStore('checkpoints').put({ checkpointId, data });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async loadCheckpoint<T = unknown>(checkpointId: string): Promise<T | null> {
    const db = await openHybridBrowserDb(this.dbName);
    if (!db) {
      const store = readLocalStorageJson<Record<string, unknown>>(this.lsCheckpointKey, {});
      return (store[checkpointId] as T | undefined) ?? null;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('checkpoints', 'readonly');
        const req = tx.objectStore('checkpoints').get(checkpointId);
        req.onsuccess = () => {
          const row = req.result as { checkpointId: string; data: T } | undefined;
          resolve(row ? row.data : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
}

export interface NvmeIoTelemetry {
  reads: number;
  writes: number;
  deletes: number;
  bytesWritten: number;
  lastLatencyMs: number;
  avgLatencyMs: number;
}

export class InstrumentedNvmeCachePersistence implements ICachePersistence {
  private inner: ICachePersistence;
  private telemetry: NvmeIoTelemetry = {
    reads: 0,
    writes: 0,
    deletes: 0,
    bytesWritten: 0,
    lastLatencyMs: 0,
    avgLatencyMs: 0,
  };

  constructor(inner: ICachePersistence) {
    this.inner = inner;
  }

  private recordIo(kind: 'read' | 'write' | 'delete', elapsedMs: number, bytes = 0): void {
    const prevOps = this.telemetry.reads + this.telemetry.writes + this.telemetry.deletes;
    if (kind === 'read') this.telemetry.reads += 1;
    else if (kind === 'write') {
      this.telemetry.writes += 1;
      this.telemetry.bytesWritten += bytes;
    } else {
      this.telemetry.deletes += 1;
    }
    this.telemetry.lastLatencyMs = elapsedMs;
    this.telemetry.avgLatencyMs =
      (this.telemetry.avgLatencyMs * prevOps + elapsedMs) / Math.max(1, prevOps + 1);
  }

  getIoTelemetry(): NvmeIoTelemetry {
    return { ...this.telemetry };
  }

  async get<T = unknown>(key: string): Promise<CacheEntry<T> | null> {
    const t0 = performance.now();
    const res = await this.inner.get<T>(key);
    this.recordIo('read', Math.max(0.01, performance.now() - t0));
    return res;
  }

  async set<T = unknown>(entry: CacheEntry<T>): Promise<void> {
    const t0 = performance.now();
    await this.inner.set(entry);
    this.recordIo('write', Math.max(0.01, performance.now() - t0), entry.sizeBytes);
  }

  async delete(key: string): Promise<void> {
    const t0 = performance.now();
    await this.inner.delete(key);
    this.recordIo('delete', Math.max(0.01, performance.now() - t0));
  }

  async clear(): Promise<void> {
    await this.inner.clear();
  }

  async keys(): Promise<string[]> {
    return this.inner.keys();
  }
}

export class InstrumentedNvmeOutboxPersistence implements IOutboxPersistence {
  private inner: IOutboxPersistence;
  private telemetry: NvmeIoTelemetry = {
    reads: 0,
    writes: 0,
    deletes: 0,
    bytesWritten: 0,
    lastLatencyMs: 0,
    avgLatencyMs: 0,
  };

  constructor(inner: IOutboxPersistence) {
    this.inner = inner;
  }

  getIoTelemetry(): NvmeIoTelemetry {
    return { ...this.telemetry };
  }

  async loadAll(): Promise<OutboxRecord[]> {
    const t0 = performance.now();
    const res = await this.inner.loadAll();
    this.telemetry.reads += 1;
    this.telemetry.lastLatencyMs = Math.max(0.01, performance.now() - t0);
    return res;
  }

  async saveAll(records: OutboxRecord[]): Promise<void> {
    const t0 = performance.now();
    await this.inner.saveAll(records);
    this.telemetry.writes += 1;
    this.telemetry.bytesWritten += JSON.stringify(records).length * 2;
    this.telemetry.lastLatencyMs = Math.max(0.01, performance.now() - t0);
  }

  async append(record: OutboxRecord): Promise<void> {
    const t0 = performance.now();
    await this.inner.append(record);
    this.telemetry.writes += 1;
    this.telemetry.bytesWritten += JSON.stringify(record).length * 2;
    this.telemetry.lastLatencyMs = Math.max(0.01, performance.now() - t0);
  }

  async removeByIds(recordIds: string[]): Promise<void> {
    const t0 = performance.now();
    await this.inner.removeByIds(recordIds);
    this.telemetry.deletes += recordIds.length;
    this.telemetry.lastLatencyMs = Math.max(0.01, performance.now() - t0);
  }

  async saveCheckpoint(checkpointId: string, data: unknown): Promise<void> {
    if (this.inner.saveCheckpoint) {
      await this.inner.saveCheckpoint(checkpointId, data);
      this.telemetry.writes += 1;
    }
  }

  async loadCheckpoint<T = unknown>(checkpointId: string): Promise<T | null> {
    if (this.inner.loadCheckpoint) {
      this.telemetry.reads += 1;
      return this.inner.loadCheckpoint<T>(checkpointId);
    }
    return null;
  }
}

export interface AutoPersistenceResult {
  backend: 'indexeddb' | 'localstorage' | 'node-fs' | 'memory';
  cachePersistence: ICachePersistence;
  outboxPersistence: IOutboxPersistence;
}

export function createAutoPersistence(options?: {
  browserDbName?: string;
  nodeBaseDir?: string;
  preferNvmeInstrumentation?: boolean;
}): AutoPersistenceResult {
  const wrapNvme = options?.preferNvmeInstrumentation ?? true;
  const dbName = options?.browserDbName || 'hybrid_board_app_db';

  if (typeof window !== 'undefined') {
    const hasIdb = typeof indexedDB !== 'undefined';
    const hasLs = typeof localStorage !== 'undefined';
    const rawCache = new BrowserIndexedDbCachePersistence(dbName);
    const rawOutbox = new BrowserIndexedDbOutboxPersistence(dbName);
    return {
      backend: hasIdb ? 'indexeddb' : hasLs ? 'localstorage' : 'memory',
      cachePersistence: wrapNvme ? new InstrumentedNvmeCachePersistence(rawCache) : rawCache,
      outboxPersistence: wrapNvme ? new InstrumentedNvmeOutboxPersistence(rawOutbox) : rawOutbox,
    };
  }

  if (isNodeRuntime()) {
    const baseDir = options?.nodeBaseDir || '.data';
    const rawCache = new NodeFsCachePersistence(`${baseDir}/hybrid-board-cache.json`);
    const rawOutbox = new NodeFsOutboxPersistence(baseDir);
    return {
      backend: 'node-fs',
      cachePersistence: wrapNvme ? new InstrumentedNvmeCachePersistence(rawCache) : rawCache,
      outboxPersistence: wrapNvme ? new InstrumentedNvmeOutboxPersistence(rawOutbox) : rawOutbox,
    };
  }

  const memCache = new MemoryPersistenceAdapter();
  const memOutbox = new InMemoryOutboxPersistence();
  return {
    backend: 'memory',
    cachePersistence: wrapNvme ? new InstrumentedNvmeCachePersistence(memCache) : memCache,
    outboxPersistence: wrapNvme ? new InstrumentedNvmeOutboxPersistence(memOutbox) : memOutbox,
  };
}

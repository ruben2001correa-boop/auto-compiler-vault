import type {
  ExecutionMode,
  FlushResult,
  IOutboxPersistence,
  OutboxRecord,
  SyncEnvelope,
} from './boardTypes';

function canonicalize(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'null';
  }
  if (typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalize(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys
      .map((k) => `${JSON.stringify(k)}:${canonicalize(record[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(String(value));
}

export function computeStateChecksum(payload: unknown): string {
  const serialized = canonicalize(payload);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < serialized.length; i++) {
    const c = serialized.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `fnv1a-${part1}${part2}`;
}

export class InMemoryOutboxPersistence implements IOutboxPersistence {
  private records: OutboxRecord[] = [];
  private checkpoints = new Map<string, unknown>();

  async loadAll(): Promise<OutboxRecord[]> {
    return this.records.map((r) => ({ ...r, envelope: { ...r.envelope } }));
  }

  async saveAll(records: OutboxRecord[]): Promise<void> {
    this.records = records.map((r) => ({ ...r, envelope: { ...r.envelope } }));
  }

  async append(record: OutboxRecord): Promise<void> {
    const idx = this.records.findIndex((r) => r.recordId === record.recordId);
    if (idx >= 0) {
      this.records[idx] = { ...record };
    } else {
      this.records.push({ ...record });
    }
  }

  async removeByIds(recordIds: string[]): Promise<void> {
    if (recordIds.length === 0) return;
    const idSet = new Set(recordIds);
    this.records = this.records.filter((r) => !idSet.has(r.recordId));
  }

  async saveCheckpoint(checkpointId: string, data: unknown): Promise<void> {
    this.checkpoints.set(checkpointId, data);
  }

  async loadCheckpoint<T = unknown>(checkpointId: string): Promise<T | null> {
    return (this.checkpoints.get(checkpointId) as T | undefined) ?? null;
  }
}

export interface PowerContingencyCheckpoint {
  checkpointId: string;
  reason: string;
  checksum: string;
  timestampMs: number;
  pendingCount: number;
  extraState?: Record<string, unknown>;
}

export class HybridSyncState {
  private persistence: IOutboxPersistence;
  private outbox: OutboxRecord[] = [];
  private latestEnvelopes = new Map<string, SyncEnvelope>();
  private revisionCounter = 0;
  private hydrated = false;
  private lastCheckpoint: PowerContingencyCheckpoint | null = null;

  constructor(persistence: IOutboxPersistence = new InMemoryOutboxPersistence()) {
    this.persistence = persistence;
  }

  async hydrate(): Promise<void> {
    if (this.hydrated) return;
    const loaded = await this.persistence.loadAll();
    this.outbox = Array.isArray(loaded) ? loaded : [];
    for (const rec of this.outbox) {
      const env = rec.envelope;
      if (env.revisionMonotonic > this.revisionCounter) {
        this.revisionCounter = env.revisionMonotonic;
      }
      const existing = this.latestEnvelopes.get(env.entityId);
      if (!existing || env.revisionMonotonic > existing.revisionMonotonic) {
        this.latestEnvelopes.set(env.entityId, env);
      }
    }
    this.hydrated = true;
  }

  private nextRevision(): number {
    this.revisionCounter += 1;
    return this.revisionCounter;
  }

  createEnvelope<T>(
    entityId: string,
    payload: T,
    originMode: ExecutionMode = 'local',
    explicitRevision?: number,
  ): SyncEnvelope<T> {
    const revisionMonotonic =
      typeof explicitRevision === 'number' && explicitRevision > this.revisionCounter
        ? (this.revisionCounter = explicitRevision)
        : this.nextRevision();
    return {
      entityId,
      payload,
      revisionMonotonic,
      checksum: computeStateChecksum(payload),
      updatedAtMs: Date.now(),
      originMode,
    };
  }

  async recordChange<T>(
    entityId: string,
    payload: T,
    originMode: ExecutionMode = 'local',
    priority: 'realtime' | 'bulk' = 'realtime',
    enqueueOutbox = true,
  ): Promise<SyncEnvelope<T>> {
    await this.hydrate();
    const envelope = this.createEnvelope(entityId, payload, originMode);
    this.latestEnvelopes.set(entityId, envelope);

    if (enqueueOutbox) {
      const record: OutboxRecord<T> = {
        recordId: `${entityId}:rev:${envelope.revisionMonotonic}`,
        envelope,
        attempts: 0,
        createdAtMs: envelope.updatedAtMs,
        priority,
      };
      this.outbox.push(record);
      await this.persistence.append(record);
    }

    return envelope;
  }

  async markEntityPendingSync<T>(
    entityId: string,
    payload: T,
    originMode: ExecutionMode = 'local',
    priority: 'realtime' | 'bulk' = 'realtime',
  ): Promise<OutboxRecord<T>> {
    await this.hydrate();
    const envelope = this.createEnvelope(entityId, payload, originMode);
    this.latestEnvelopes.set(entityId, envelope);

    const record: OutboxRecord<T> = {
      recordId: `${entityId}:rev:${envelope.revisionMonotonic}`,
      envelope,
      attempts: 0,
      createdAtMs: envelope.updatedAtMs,
      priority,
    };
    this.outbox.push(record);
    await this.persistence.append(record);
    return record;
  }

  async recordPowerContingencyCheckpoint(
    reason: string,
    extraState?: Record<string, unknown>,
  ): Promise<PowerContingencyCheckpoint> {
    await this.hydrate();
    const timestampMs = Date.now();
    const checkpointPayload = {
      reason,
      timestampMs,
      pendingCount: this.outbox.length,
      entities: Array.from(this.latestEnvelopes.entries()),
      extraState: extraState || {},
    };
    const checksum = computeStateChecksum(checkpointPayload);
    const checkpoint: PowerContingencyCheckpoint = {
      checkpointId: `ups-ckpt-${timestampMs}`,
      reason,
      checksum,
      timestampMs,
      pendingCount: this.outbox.length,
      extraState,
    };
    this.lastCheckpoint = checkpoint;
    if (this.persistence.saveCheckpoint) {
      await this.persistence.saveCheckpoint('latest_power_contingency', checkpoint);
    }
    await this.persistence.saveAll(this.outbox);
    return checkpoint;
  }

  getLastPowerCheckpoint(): PowerContingencyCheckpoint | null {
    return this.lastCheckpoint;
  }

  verifyIntegrity<T>(envelope: SyncEnvelope<T>): boolean {
    if (!envelope || typeof envelope.checksum !== 'string') return false;
    return computeStateChecksum(envelope.payload) === envelope.checksum;
  }

  async verifyPersistedIntegrity(): Promise<{
    total: number;
    valid: number;
    corruptedIds: string[];
  }> {
    const persisted = await this.persistence.loadAll();
    const corruptedIds: string[] = [];
    for (const rec of persisted) {
      if (!this.verifyIntegrity(rec.envelope)) {
        corruptedIds.push(rec.recordId);
      }
    }
    return {
      total: persisted.length,
      valid: persisted.length - corruptedIds.length,
      corruptedIds,
    };
  }

  reconcile<T>(
    entityId: string,
    remoteEnvelope: SyncEnvelope<T>,
  ): { winner: 'local' | 'remote'; resolved: SyncEnvelope<T>; conflict: boolean } {
    if (!this.verifyIntegrity(remoteEnvelope)) {
      const fallbackLocal = this.latestEnvelopes.get(entityId) as SyncEnvelope<T> | undefined;
      if (fallbackLocal) {
        return { winner: 'local', resolved: fallbackLocal, conflict: true };
      }
    }

    const local = this.latestEnvelopes.get(entityId) as SyncEnvelope<T> | undefined;
    if (!local) {
      this.latestEnvelopes.set(entityId, remoteEnvelope);
      if (remoteEnvelope.revisionMonotonic > this.revisionCounter) {
        this.revisionCounter = remoteEnvelope.revisionMonotonic;
      }
      return { winner: 'remote', resolved: remoteEnvelope, conflict: false };
    }

    const conflict = local.checksum !== remoteEnvelope.checksum;
    const remoteWins =
      remoteEnvelope.revisionMonotonic > local.revisionMonotonic ||
      (remoteEnvelope.revisionMonotonic === local.revisionMonotonic &&
        remoteEnvelope.updatedAtMs > local.updatedAtMs);

    if (remoteWins) {
      this.latestEnvelopes.set(entityId, remoteEnvelope);
      if (remoteEnvelope.revisionMonotonic > this.revisionCounter) {
        this.revisionCounter = remoteEnvelope.revisionMonotonic;
      }
      return { winner: 'remote', resolved: remoteEnvelope, conflict };
    }

    return { winner: 'local', resolved: local, conflict };
  }

  async flushOutbox(
    pushFn: (batch: OutboxRecord[]) => Promise<{ acknowledgedIds: string[] }>,
    options?: { maxBatchSize?: number; includeBulk?: boolean },
  ): Promise<FlushResult> {
    await this.hydrate();
    if (this.outbox.length === 0) {
      return {
        pushed: 0,
        remaining: 0,
        conflictsDetected: 0,
        acknowledgedIds: [],
        errors: [],
      };
    }

    const includeBulk = options?.includeBulk ?? true;
    const maxBatchSize = options?.maxBatchSize ?? 32;

    // QoS prioritization: realtime records always precede bulk records
    const sorted = [...this.outbox].sort((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority === 'realtime' ? -1 : 1;
      }
      return a.createdAtMs - b.createdAtMs;
    });

    const eligible = includeBulk
      ? sorted
      : sorted.filter((rec) => rec.priority === 'realtime');
    const batch = eligible.slice(0, maxBatchSize);

    if (batch.length === 0) {
      return {
        pushed: 0,
        remaining: this.outbox.length,
        conflictsDetected: 0,
        acknowledgedIds: [],
        errors: [],
      };
    }

    // Verify integrity before pushing
    const validBatch: OutboxRecord[] = [];
    const corruptedIds: string[] = [];
    let conflictsDetected = 0;

    for (const rec of batch) {
      if (!this.verifyIntegrity(rec.envelope)) {
        corruptedIds.push(rec.recordId);
        conflictsDetected += 1;
      } else {
        validBatch.push(rec);
      }
    }

    if (corruptedIds.length > 0) {
      const corruptedSet = new Set(corruptedIds);
      this.outbox = this.outbox.filter((r) => !corruptedSet.has(r.recordId));
      await this.persistence.removeByIds(corruptedIds);
    }

    if (validBatch.length === 0) {
      return {
        pushed: 0,
        remaining: this.outbox.length,
        conflictsDetected,
        acknowledgedIds: [],
        errors: ['Registros corruptos descartados durante validación de checksum'],
      };
    }

    try {
      const res = await pushFn(validBatch);
      const ackSet = new Set(res.acknowledgedIds || []);
      const ackIds = validBatch.filter((r) => ackSet.has(r.recordId)).map((r) => r.recordId);

      this.outbox = this.outbox
        .filter((r) => !ackSet.has(r.recordId))
        .map((r) =>
          validBatch.some((b) => b.recordId === r.recordId)
            ? { ...r, attempts: r.attempts + 1 }
            : r,
        );

      await this.persistence.removeByIds(ackIds);
      if (this.outbox.length > 0) {
        await this.persistence.saveAll(this.outbox);
      }

      return {
        pushed: ackIds.length,
        remaining: this.outbox.length,
        conflictsDetected,
        acknowledgedIds: ackIds,
        errors: [],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al sincronizar Outbox';
      const attemptedSet = new Set(validBatch.map((r) => r.recordId));
      this.outbox = this.outbox.map((r) =>
        attemptedSet.has(r.recordId)
          ? { ...r, attempts: r.attempts + 1, lastError: msg }
          : r,
      );
      await this.persistence.saveAll(this.outbox);
      return {
        pushed: 0,
        remaining: this.outbox.length,
        conflictsDetected,
        acknowledgedIds: [],
        errors: [msg],
      };
    }
  }

  getPendingCount(): number {
    return this.outbox.length;
  }

  getPendingRecords(): OutboxRecord[] {
    return [...this.outbox];
  }

  getLatestEnvelope<T = unknown>(entityId: string): SyncEnvelope<T> | null {
    return (this.latestEnvelopes.get(entityId) as SyncEnvelope<T> | undefined) ?? null;
  }
}

import type { RemotePlayerState } from './multiplayer';
import type {
  EnemyEntity,
  RoomEnemyDeltaPayload,
  RoomEnemyPosUpdate,
  RoomEnemySyncRecord,
} from './types';

function cleanSyncToken(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 48);
}

export function makeIslandEnemySyncId(islandId: string, slot: string): string {
  const safeIsl = cleanSyncToken(islandId || 'isl');
  const safeSlot = cleanSyncToken(slot || '0');
  return `ren_${safeIsl}_${safeSlot}`.slice(0, 64);
}

export function makeDynamicEnemySyncId(prefix: string, ownerId: string, seq: number): string {
  const safePrefix = cleanSyncToken(prefix || 'dyn');
  const safeOwner = cleanSyncToken(ownerId || 'loc').slice(0, 10);
  const stamp = Date.now().toString(36).slice(-4);
  return `ren_${safePrefix}_${safeOwner}_${seq.toString(36)}_${stamp}`.slice(0, 64);
}

export function buildEnemySyncSnapshot(enemy: EnemyEntity, ownerId: string): RoomEnemySyncRecord {
  return {
    syncId: enemy.syncId || `ren_tmp_${enemy.id}`,
    kind: enemy.kind,
    name: enemy.name,
    x: Math.round(enemy.x * 10) / 10,
    y: Math.round(enemy.y * 10) / 10,
    vx: Math.round(enemy.vx * 10) / 10,
    vy: Math.round(enemy.vy * 10) / 10,
    hp: Math.max(0, Math.round(enemy.hp)),
    maxHp: Math.max(1, Math.round(enemy.maxHp)),
    dmg: Math.max(0, Math.round(enemy.dmg)),
    speed: Math.round(enemy.speed),
    radius: Math.round(enemy.radius),
    color: enemy.color,
    fameReward: Math.max(0, Math.round(enemy.fameReward)),
    homeX: typeof enemy.homeX === 'number' ? Math.round(enemy.homeX) : undefined,
    homeY: typeof enemy.homeY === 'number' ? Math.round(enemy.homeY) : undefined,
    territoryRadius:
      typeof enemy.territoryRadius === 'number' ? Math.round(enemy.territoryRadius) : undefined,
    isBoss: Boolean(enemy.isBoss),
    isSemiBoss: Boolean(enemy.isSemiBoss),
    isLeviathan: Boolean(enemy.isLeviathan),
    leviathanStage: enemy.leviathanStage,
    rankMult: typeof enemy.rankMult === 'number' ? enemy.rankMult : undefined,
    provoked: Boolean(enemy.provoked),
    alerted: Boolean(enemy.alerted),
    targetPlayerId: enemy.targetPlayerId,
    alive: enemy.hp > 0,
    ownerId: enemy.roomOwnerId || ownerId,
    updatedAt: Date.now(),
  };
}

export function isLocalAuthorityForEnemy(
  enemy: EnemyEntity,
  localId: string,
  localX: number,
  localY: number,
  remotePlayers: RemotePlayerState[]
): boolean {
  if (!localId || remotePlayers.length === 0) {
    if (localId) enemy.roomOwnerId = localId;
    return true;
  }

  let bestId = localId;
  let bestDist = Math.hypot(enemy.x - localX, enemy.y - localY);
  // Hysteresis prevents rapid authority bouncing when two captains stand at similar distance
  if (enemy.roomOwnerId === localId) {
    bestDist = Math.max(0, bestDist - 65);
  }

  for (const rp of remotePlayers) {
    let d = Math.hypot(enemy.x - rp.x, enemy.y - rp.y);
    if (enemy.roomOwnerId === rp.id) {
      d = Math.max(0, d - 65);
    }
    if (d < bestDist - 1 || (Math.abs(d - bestDist) <= 1 && rp.id < bestId)) {
      bestDist = d;
      bestId = rp.id;
    }
  }

  enemy.roomOwnerId = bestId;
  return bestId === localId;
}

export function isLocalRandomSpawnOwner(
  x: number,
  y: number,
  localId: string,
  remotePlayers: RemotePlayerState[],
  sharedRadius = 1150
): boolean {
  if (!localId || remotePlayers.length === 0) return true;
  for (const rp of remotePlayers) {
    if (Math.hypot(rp.x - x, rp.y - y) <= sharedRadius && rp.id < localId) {
      return false;
    }
  }
  return true;
}

interface RemoteEnemyTargetState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  provoked?: boolean;
  alerted?: boolean;
  targetPlayerId?: string;
  ownerId?: string;
  updatedAt: number;
}

export class RoomEnemiesCoordinator {
  private defeatedSyncIds = new Map<string, number>();
  private recentLocalHits = new Map<string, number>();
  private targetStates = new Map<string, RemoteEnemyTargetState>();
  private syncedRegistry = new Map<string, number>();
  private lastSentEnemyPosSig = new Map<string, { sig: string; at: number }>();
  private lastPosSendAt = 0;

  reset(): void {
    this.defeatedSyncIds.clear();
    this.recentLocalHits.clear();
    this.targetStates.clear();
    this.syncedRegistry.clear();
    this.lastSentEnemyPosSig.clear();
    this.lastPosSendAt = 0;
  }

  markLocalHit(syncId?: string): void {
    if (!syncId) return;
    this.recentLocalHits.set(syncId, Date.now());
  }

  markLocalDefeated(syncId?: string, respawnAt?: number): void {
    if (!syncId) return;
    const now = Date.now();
    this.defeatedSyncIds.set(syncId, respawnAt && respawnAt > now ? respawnAt : now + 65_000);
    this.targetStates.delete(syncId);
    this.syncedRegistry.delete(syncId);
    this.lastSentEnemyPosSig.delete(syncId);
  }

  markRegistered(syncIds: string[]): void {
    const now = Date.now();
    for (const sid of syncIds) {
      if (sid) this.syncedRegistry.set(sid, now);
    }
  }

  isRecentlyDefeated(syncId?: string): boolean {
    if (!syncId) return false;
    const expiresAt = this.defeatedSyncIds.get(syncId);
    if (!expiresAt) return false;
    if (Date.now() >= expiresAt) {
      this.defeatedSyncIds.delete(syncId);
      return false;
    }
    return true;
  }

  private prune(now: number): void {
    for (const [sid, expiresAt] of this.defeatedSyncIds.entries()) {
      if (now >= expiresAt) this.defeatedSyncIds.delete(sid);
    }
    for (const [sid, at] of this.recentLocalHits.entries()) {
      if (now - at > 1200) this.recentLocalHits.delete(sid);
    }
    for (const [sid, st] of this.targetStates.entries()) {
      if (now - st.updatedAt > 20_000) this.targetStates.delete(sid);
    }
    for (const [sid, sigEntry] of this.lastSentEnemyPosSig.entries()) {
      if (now - sigEntry.at > 20_000) this.lastSentEnemyPosSig.delete(sid);
    }
  }

  reconcileServerEnemies(
    enemies: EnemyEntity[],
    records: RoomEnemySyncRecord[],
    spawnFromRecord: (rec: RoomEnemySyncRecord) => EnemyEntity | null
  ): { added: number; updated: number; removed: number } {
    const now = Date.now();
    this.prune(now);

    let added = 0;
    let updated = 0;
    let removed = 0;

    for (const rec of records) {
      if (!rec || !rec.syncId) continue;
      this.syncedRegistry.set(rec.syncId, now);
      const existingIdx = enemies.findIndex((e) => e.syncId === rec.syncId);

      if (!rec.alive || rec.hp <= 0) {
        this.defeatedSyncIds.set(
          rec.syncId,
          rec.respawnAt && rec.respawnAt > now ? rec.respawnAt : now + 65_000
        );
        this.targetStates.delete(rec.syncId);
        if (existingIdx >= 0) {
          enemies.splice(existingIdx, 1);
          removed += 1;
        }
        continue;
      }

      if (this.isRecentlyDefeated(rec.syncId)) {
        continue;
      }

      if (existingIdx >= 0) {
        const existing = enemies[existingIdx];
        const hitRecently = (this.recentLocalHits.get(rec.syncId) || 0) > now - 350;
        existing.maxHp = Math.max(1, rec.maxHp);
        existing.hp = hitRecently
          ? Math.min(existing.hp, rec.hp)
          : Math.max(1, Math.min(existing.maxHp, rec.hp));
        if (typeof rec.provoked === 'boolean') existing.provoked = rec.provoked;
        if (typeof rec.alerted === 'boolean') existing.alerted = rec.alerted;
        if (rec.targetPlayerId) existing.targetPlayerId = rec.targetPlayerId;
        if (rec.ownerId) existing.roomOwnerId = rec.ownerId;
        this.targetStates.set(rec.syncId, {
          x: rec.x,
          y: rec.y,
          vx: rec.vx,
          vy: rec.vy,
          provoked: rec.provoked,
          alerted: rec.alerted,
          targetPlayerId: rec.targetPlayerId,
          ownerId: rec.ownerId,
          updatedAt: now,
        });
        updated += 1;
      } else {
        const created = spawnFromRecord(rec);
        if (created) {
          created.syncId = rec.syncId;
          created.roomOwnerId = rec.ownerId;
          created.hp = Math.max(1, Math.min(created.maxHp, rec.hp));
          created.x = rec.x;
          created.y = rec.y;
          created.vx = rec.vx;
          created.vy = rec.vy;
          if (typeof rec.provoked === 'boolean') created.provoked = rec.provoked;
          if (typeof rec.alerted === 'boolean') created.alerted = rec.alerted;
          if (rec.targetPlayerId) created.targetPlayerId = rec.targetPlayerId;
          enemies.push(created);
          this.targetStates.set(rec.syncId, {
            x: rec.x,
            y: rec.y,
            vx: rec.vx,
            vy: rec.vy,
            provoked: rec.provoked,
            alerted: rec.alerted,
            targetPlayerId: rec.targetPlayerId,
            ownerId: rec.ownerId,
            updatedAt: now,
          });
          added += 1;
        }
      }
    }

    return { added, updated, removed };
  }

  applyEnemyDelta(
    enemies: EnemyEntity[],
    delta: RoomEnemyDeltaPayload
  ): { removedEnemy?: EnemyEntity; hitEnemy?: EnemyEntity; killedRemotely?: boolean; respawned?: boolean } {
    if (!delta || !delta.syncId) return {};
    const now = Date.now();
    const idx = enemies.findIndex((e) => e.syncId === delta.syncId);

    if (delta.respawned && delta.alive) {
      this.defeatedSyncIds.delete(delta.syncId);
      this.syncedRegistry.delete(delta.syncId);
      return { respawned: true };
    }

    if (!delta.alive || delta.hp <= 0) {
      this.defeatedSyncIds.set(
        delta.syncId,
        delta.respawnAt && delta.respawnAt > now ? delta.respawnAt : now + 65_000
      );
      this.targetStates.delete(delta.syncId);
      if (idx >= 0) {
        const [removedEnemy] = enemies.splice(idx, 1);
        return { removedEnemy, killedRemotely: true };
      }
      return { killedRemotely: false };
    }

    if (idx >= 0) {
      const e = enemies[idx];
      const hitRecently = (this.recentLocalHits.get(delta.syncId) || 0) > now - 300;
      e.maxHp = Math.max(e.maxHp, delta.maxHp || e.maxHp);
      e.hp = hitRecently ? Math.min(e.hp, delta.hp) : Math.max(1, Math.min(e.maxHp, delta.hp));
      e.hitT = 0.14;
      e.provoked = true;
      e.alerted = true;
      if (delta.targetPlayerId) e.targetPlayerId = delta.targetPlayerId;
      return { hitEnemy: e };
    }
    return {};
  }

  applyPositionUpdates(updates: RoomEnemyPosUpdate[], localId: string): void {
    const now = Date.now();
    for (const u of updates) {
      if (!u || !u.syncId || u.ownerId === localId) continue;
      this.targetStates.set(u.syncId, {
        x: u.x,
        y: u.y,
        vx: u.vx,
        vy: u.vy,
        provoked: u.provoked,
        alerted: u.alerted,
        targetPlayerId: u.targetPlayerId,
        ownerId: u.ownerId,
        updatedAt: now,
      });
    }
  }

  stepNonAuthorityInterpolation(
    enemies: EnemyEntity[],
    dt: number,
    isAuthorityFn: (e: EnemyEntity) => boolean
  ): void {
    if (dt <= 0) return;
    const now = Date.now();
    const alpha = Math.min(1, dt * 12);
    for (const e of enemies) {
      if (!e.syncId) continue;
      if (isAuthorityFn(e)) continue;
      const target = this.targetStates.get(e.syncId);
      if (!target || now - target.updatedAt > 6000) continue;
      const dx = target.x - e.x;
      const dy = target.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 260) {
        e.x = target.x;
        e.y = target.y;
      } else if (dist > 0.5) {
        e.x += dx * alpha;
        e.y += dy * alpha;
      }
      e.vx = target.vx;
      e.vy = target.vy;
      if (typeof target.provoked === 'boolean') {
        e.provoked = target.provoked;
      }
      if (typeof target.alerted === 'boolean') {
        e.alerted = target.alerted;
      }
      if (target.targetPlayerId) {
        e.targetPlayerId = target.targetPlayerId;
      }
      if (Math.hypot(target.vx, target.vy) > 6 || dist > 2) {
        e.gaitPhase += dt * 9;
      }
    }
  }

  collectOwnedPositionUpdates(
    enemies: EnemyEntity[],
    localId: string,
    localX: number,
    localY: number,
    isAuthorityFn: (e: EnemyEntity) => boolean
  ): RoomEnemyPosUpdate[] | null {
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowPerf - this.lastPosSendAt < 100) return null;
    this.lastPosSendAt = nowPerf;

    const nowMs = Date.now();
    const updates: RoomEnemyPosUpdate[] = [];
    const keepaliveQueue: RoomEnemyPosUpdate[] = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.syncId || e.hp <= 0) continue;
      const dx = e.x - localX;
      const dy = e.y - localY;
      if (dx * dx + dy * dy > 2_722_500) continue;
      if (!isAuthorityFn(e)) continue;
      const rx = Math.round(e.x * 10) / 10;
      const ry = Math.round(e.y * 10) / 10;
      const rvx = Math.round(e.vx * 10) / 10;
      const rvy = Math.round(e.vy * 10) / 10;
      const provoked = Boolean(e.provoked);
      const alerted = Boolean(e.alerted);
      const sig = `${rx},${ry},${rvx},${rvy},${provoked ? 1 : 0},${alerted ? 1 : 0},${e.targetPlayerId || ''}`;
      const prev = this.lastSentEnemyPosSig.get(e.syncId);
      const changed = !prev || prev.sig !== sig;
      if (changed) {
        this.lastSentEnemyPosSig.set(e.syncId, { sig, at: nowMs });
        updates.push({
          syncId: e.syncId,
          x: rx,
          y: ry,
          vx: rvx,
          vy: rvy,
          provoked,
          alerted,
          ...(e.targetPlayerId ? { targetPlayerId: e.targetPlayerId } : {}),
          ownerId: localId,
        });
        if (updates.length >= 24) break;
      } else if (nowMs - prev.at >= 350 && updates.length + keepaliveQueue.length < 24) {
        keepaliveQueue.push({
          syncId: e.syncId,
          x: rx,
          y: ry,
          vx: rvx,
          vy: rvy,
          provoked,
          alerted,
          ...(e.targetPlayerId ? { targetPlayerId: e.targetPlayerId } : {}),
          ownerId: localId,
        });
      }
    }
    for (let k = 0; k < keepaliveQueue.length && updates.length < 24; k++) {
      const ku = keepaliveQueue[k];
      const prev = this.lastSentEnemyPosSig.get(ku.syncId);
      if (prev) prev.at = nowMs;
      updates.push(ku);
    }
    return updates.length > 0 ? updates : null;
  }

  collectUnsyncedNearbyEnemies(
    enemies: EnemyEntity[],
    localId: string,
    localX: number,
    localY: number
  ): RoomEnemySyncRecord[] {
    const now = Date.now();
    const batch: RoomEnemySyncRecord[] = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.syncId || e.hp <= 0) continue;
      if (this.isRecentlyDefeated(e.syncId)) continue;
      const dx = e.x - localX;
      const dy = e.y - localY;
      if (dx * dx + dy * dy > 2_722_500) continue;
      const lastReg = this.syncedRegistry.get(e.syncId) || 0;
      if (now - lastReg < 15_000) continue;
      this.syncedRegistry.set(e.syncId, now);
      batch.push(buildEnemySyncSnapshot(e, localId));
      if (batch.length >= 24) break;
    }
    return batch;
  }
}

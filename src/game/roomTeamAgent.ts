import type { RoomMultiplayerClient } from './multiplayer';
import { safeSubsystemRun, TtlLruCache } from './runtimeCache';
import type {
  FloatingDrop,
  IslandEntity,
  NewsArticle,
  PersistentState,
  RoomWorldEntityDelta,
} from './types';

export interface RoomTeamAgentMetrics {
  lastDropsSyncAt: number;
  syncedDropCount: number;
  syncedEntityCount: number;
  dedupedClaims: number;
}

/**
 * Coordinator + 5 fault-isolated specialists for Multiplayer Room state synchronization:
 * 1) DropsSpecialist — throttled sync of important drops (`devil_fruit`, weapons, rare fragments) & deduped claims
 * 2) WorldEntitiesSpecialist — antennas, camps & monolith delta reconciliation across room members
 * 3) NewsSpecialist — room newspaper merge & censorship-safe article relay
 * 4) RewardsSpecialist — anti-duplicate / bounded reward sanity checks
 * 5) PvpSpecialist — rate-limited safe-zone & friendly-fire validation
 */
export class RoomTeamAgent {
  private seenDropSyncIds = new TtlLruCache<string, number>(320, 180_000);
  private claimedDropSyncIds = new TtlLruCache<string, boolean>(320, 240_000);
  private appliedEntityDeltas = new TtlLruCache<string, number>(420, 300_000);
  private appliedEntitySeqs = new TtlLruCache<string, number>(420, 300_000);
  private knownWorldDeltas = new Map<string, RoomWorldEntityDelta>();
  private seenNewsIds = new TtlLruCache<string, boolean>(120, 300_000);
  private lastPvpTargetHits = new TtlLruCache<string, number>(64, 15_000);
  private lastDropsSyncAt = 0;
  private syncedDropCount = 0;
  private syncedEntityCount = 0;
  private dedupedClaims = 0;

  reset(): void {
    this.seenDropSyncIds.clear();
    this.claimedDropSyncIds.clear();
    this.appliedEntityDeltas.clear();
    this.appliedEntitySeqs.clear();
    this.knownWorldDeltas.clear();
    this.seenNewsIds.clear();
    this.lastPvpTargetHits.clear();
    this.lastDropsSyncAt = 0;
    this.syncedDropCount = 0;
    this.syncedEntityCount = 0;
    this.dedupedClaims = 0;
  }

  getMetrics(): RoomTeamAgentMetrics {
    return {
      lastDropsSyncAt: this.lastDropsSyncAt,
      syncedDropCount: this.syncedDropCount,
      syncedEntityCount: this.syncedEntityCount,
      dedupedClaims: this.dedupedClaims,
    };
  }

  // -------------------------------------------------------------------------
  // Specialist 1: DropsSpecialist
  // -------------------------------------------------------------------------
  isImportantDrop(drop: FloatingDrop): boolean {
    if (drop.kind === 'devil_fruit' || drop.kind === 'weapon' || drop.kind === 'pvp_chest') return true;
    return (
      drop.resourceKey === 'mad_adan' ||
      drop.resourceKey === 'cel_frag' ||
      drop.resourceKey === 'nuc_frag' ||
      drop.resourceKey === 'frag_divino' ||
      drop.resourceKey === 'frag_legendario'
    );
  }

  ensureDropSyncId(drop: FloatingDrop, ownerId: string): string {
    if (drop.syncId) return drop.syncId;
    const syncId = `rdrop_${ownerId.slice(0, 8)}_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    drop.syncId = syncId;
    drop.ownerId = ownerId;
    return syncId;
  }

  syncImportantDrops(
    client: RoomMultiplayerClient | null,
    drops: FloatingDrop[],
    ownerId: string,
    force = false,
    includeCommon = true
  ): void {
    safeSubsystemRun(undefined, () => {
      if (!client) return;
      const snap = client.getSnapshot();
      if (snap.mode !== 'room' || snap.status !== 'connected') return;
      const now = Date.now();
      if (!force && now - this.lastDropsSyncAt < 500) return;

      const selected: FloatingDrop[] = [];
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        if (!includeCommon && !this.isImportantDrop(d)) continue;
        if (d.syncId && (this.claimedDropSyncIds.get(d.syncId) || client.isDropClaimed(d.syncId))) {
          continue;
        }
        this.ensureDropSyncId(d, ownerId);
        selected.push(d);
      }
      if (selected.length === 0 && !force) return;

      this.lastDropsSyncAt = now;
      this.syncedDropCount = selected.length;
      client.syncDropsRefState(selected, !includeCommon, force);
    });
  }

  reconcileRemoteDrops(
    localDrops: FloatingDrop[],
    remoteDrops: FloatingDrop[],
    nextLocalId: () => number,
    options?: { authoritative?: boolean; claimedDropIds?: string[] }
  ): number {
    return safeSubsystemRun(0, () => {
      if (options?.claimedDropIds) {
        for (let i = 0; i < options.claimedDropIds.length; i++) {
          const cid = options.claimedDropIds[i];
          if (cid) this.claimedDropSyncIds.set(cid, true);
        }
      }

      const remoteById = new Map<string, FloatingDrop>();
      for (let i = 0; i < remoteDrops.length; i++) {
        const rd = remoteDrops[i];
        if (!rd || !rd.syncId) continue;
        if (this.claimedDropSyncIds.get(rd.syncId)) continue;
        remoteById.set(rd.syncId, rd);
      }

      const isAuthoritative = Boolean(options?.authoritative);
      for (let i = localDrops.length - 1; i >= 0; i--) {
        const ld = localDrops[i];
        if (ld.syncId && this.claimedDropSyncIds.get(ld.syncId)) {
          localDrops.splice(i, 1);
          continue;
        }
        if (isAuthoritative) {
          if (!ld.syncId || !remoteById.has(ld.syncId)) {
            localDrops.splice(i, 1);
            continue;
          }
          const authDrop = remoteById.get(ld.syncId)!;
          ld.ownerId = authDrop.ownerId || ld.ownerId;
          ld.kind = authDrop.kind;
          ld.resourceKey = authDrop.resourceKey;
          ld.amount = authDrop.amount;
          ld.devilFruitKind = authDrop.devilFruitKind;
          ld.weaponId = authDrop.weaponId;
          ld.chestLoot = authDrop.chestLoot;
          ld.label = authDrop.label;
          ld.color = authDrop.color;
          if (Math.hypot(authDrop.x - ld.x, authDrop.y - ld.y) > 95) {
            ld.x = authDrop.x;
            ld.y = authDrop.y;
          }
        }
      }

      const existingSyncIds = new Set<string>();
      for (let i = 0; i < localDrops.length; i++) {
        if (localDrops[i].syncId) existingSyncIds.add(localDrops[i].syncId!);
      }

      let added = 0;
      for (const rd of remoteById.values()) {
        if (existingSyncIds.has(rd.syncId!)) continue;

        this.seenDropSyncIds.set(rd.syncId!, Date.now());
        if (localDrops.length >= 64) {
          const evictIdx = localDrops.findIndex((x) => !this.isImportantDrop(x));
          if (evictIdx >= 0) localDrops.splice(evictIdx, 1);
        }
        localDrops.push({
          ...rd,
          id: nextLocalId(),
          vx: Number.isFinite(rd.vx) ? rd.vx : 0,
          vy: Number.isFinite(rd.vy) ? rd.vy : 0,
          bob: Number.isFinite(rd.bob) ? rd.bob : Math.random() * 6,
          age: typeof rd.age === 'number' && Number.isFinite(rd.age) ? rd.age : 0,
          maxAge:
            rd.kind === 'devil_fruit'
              ? undefined
              : typeof rd.maxAge === 'number' && Number.isFinite(rd.maxAge)
                ? rd.maxAge
                : rd.kind === 'pvp_chest'
                  ? 95
                  : 52,
        });
        existingSyncIds.add(rd.syncId!);
        added += 1;
      }
      return added;
    });
  }

  markDropClaimed(localDrops: FloatingDrop[], syncId: string): boolean {
    return safeSubsystemRun(false, () => {
      if (!syncId) return false;
      this.claimedDropSyncIds.set(syncId, true);
      const idx = localDrops.findIndex((d) => d.syncId === syncId);
      if (idx >= 0) {
        localDrops.splice(idx, 1);
        this.dedupedClaims += 1;
        return true;
      }
      return false;
    });
  }

  // -------------------------------------------------------------------------
  // Specialist 2: WorldEntitiesSpecialist (antennas, camps, monoliths)
  // -------------------------------------------------------------------------
  publishWorldDelta(
    client: RoomMultiplayerClient | null,
    delta: Omit<RoomWorldEntityDelta, 'updatedAt'>
  ): void {
    safeSubsystemRun(undefined, () => {
      if (!client) return;
      const snap = client.getSnapshot();
      if (snap.mode !== 'room' || snap.status !== 'connected') return;
      this.syncedEntityCount += 1;
      client.syncWorldEntityDelta({
        ...delta,
        updatedAt: Date.now(),
      });
    });
  }

  publishStructureDelta(
    client: RoomMultiplayerClient | null,
    st: PersistentState['islandStructures'][number],
    updatedBy: string,
    clanId?: string
  ): void {
    this.publishWorldDelta(client, {
      id: st.id,
      kind: 'structure',
      islandId: st.islandId,
      x: st.x,
      y: st.y,
      hp: Math.round(st.hp ?? 220),
      maxHp: Math.round(st.maxHp ?? 220),
      depleted: (st.hp ?? 220) <= 0,
      structureKind: st.kind,
      structureLevel: Math.max(1, st.level || 1),
      customName: st.customName,
      clanId,
      updatedBy,
    });
  }

  private storeKnownWorldDelta(d: RoomWorldEntityDelta): void {
    const prev = this.knownWorldDeltas.get(d.id);
    if (
      prev &&
      typeof prev.seq === 'number' &&
      typeof d.seq === 'number' &&
      d.seq < prev.seq
    ) {
      return;
    }
    if (!this.knownWorldDeltas.has(d.id) && this.knownWorldDeltas.size >= 420) {
      const oldest = this.knownWorldDeltas.keys().next().value;
      if (oldest) this.knownWorldDeltas.delete(oldest);
    }
    this.knownWorldDeltas.set(d.id, d);
  }

  private applyNodeDeltaToIsland(
    isl: IslandEntity,
    d: RoomWorldEntityDelta,
    state: PersistentState
  ): boolean {
    let node = isl.nodes.find((n) => n.id === d.id);
    if (!node && d.nodeKind) {
      node = isl.nodes.find(
        (n) => n.kind === d.nodeKind && Math.hypot(n.x - d.x, n.y - d.y) <= 8
      );
    }
    if (!node) return false;
    if (d.depleted) {
      node.depleted = true;
      node.hp = 0;
      if (node.kind === 'village') {
        if (!state.pillagedVillages) state.pillagedVillages = [];
        if (!state.pillagedVillages.includes(node.id)) {
          state.pillagedVillages.push(node.id);
        }
      }
      if (node.mysteryId) {
        if (!state.discoveredMysteries) state.discoveredMysteries = [];
        if (!state.discoveredMysteries.includes(node.mysteryId)) {
          state.discoveredMysteries.push(node.mysteryId);
        }
      }
    } else {
      node.depleted = false;
      node.hp = Math.min(node.maxHp, Math.max(1, d.hp || node.maxHp));
    }
    return true;
  }

  applyWorldEntityDeltas(
    islands: IslandEntity[],
    deltas: RoomWorldEntityDelta[],
    state: PersistentState,
    options?: { forceReapply?: boolean }
  ): number {
    return safeSubsystemRun(0, () => {
      if (!deltas.length) return 0;
      const forceReapply = Boolean(options?.forceReapply);
      const byIsland = new Map<string, RoomWorldEntityDelta[]>();
      let updated = 0;

      for (let i = 0; i < deltas.length; i++) {
        const d = deltas[i];
        if (!d || !d.id) continue;
        this.storeKnownWorldDelta(d);

        if (!forceReapply) {
          if (typeof d.seq === 'number' && Number.isFinite(d.seq)) {
            const prevSeq = this.appliedEntitySeqs.get(d.id) || 0;
            if (d.seq <= prevSeq) continue;
          } else {
            const prevAt = this.appliedEntityDeltas.get(d.id) || 0;
            if (d.updatedAt <= prevAt && d.depleted === false) continue;
          }
        }

        if (d.kind === 'structure' && d.structureKind) {
          if (!state.islandStructures) state.islandStructures = [];
          const existingIdx = state.islandStructures.findIndex((st) => st.id === d.id);
          if (d.depleted) {
            if (existingIdx >= 0) state.islandStructures.splice(existingIdx, 1);
          } else if (existingIdx >= 0) {
            const st = state.islandStructures[existingIdx];
            st.islandId = d.islandId;
            st.x = d.x;
            st.y = d.y;
            st.hp = d.hp;
            st.maxHp = d.maxHp;
            st.level = Math.max(st.level || 1, d.structureLevel || 1);
            if (d.customName) st.customName = d.customName;
          } else if (state.islandStructures.length < 180) {
            state.islandStructures.push({
              id: d.id,
              islandId: d.islandId,
              kind: d.structureKind,
              x: d.x,
              y: d.y,
              level: Math.max(1, d.structureLevel || 1),
              timer: 0,
              hp: d.hp,
              maxHp: d.maxHp,
              customName: d.customName || `${d.updatedBy}`,
            });
          }
          if (typeof d.seq === 'number' && Number.isFinite(d.seq)) {
            this.appliedEntitySeqs.set(d.id, d.seq);
          }
          this.appliedEntityDeltas.set(d.id, d.updatedAt);
          updated += 1;
          continue;
        }

        const arr = byIsland.get(d.islandId);
        if (arr) arr.push(d);
        else byIsland.set(d.islandId, [d]);
      }

      for (let i = 0; i < islands.length; i++) {
        const isl = islands[i];
        const list = byIsland.get(isl.id);
        if (!list) continue;
        for (let j = 0; j < list.length; j++) {
          const d = list[j];
          if (this.applyNodeDeltaToIsland(isl, d, state)) {
            if (typeof d.seq === 'number' && Number.isFinite(d.seq)) {
              this.appliedEntitySeqs.set(d.id, d.seq);
            }
            this.appliedEntityDeltas.set(d.id, d.updatedAt);
            updated += 1;
          }
        }
      }
      return updated;
    });
  }

  reconcileNewlyLoadedIsland(
    isl: IslandEntity,
    state: PersistentState,
    externalDeltas: RoomWorldEntityDelta[] = []
  ): number {
    return safeSubsystemRun(0, () => {
      for (let i = 0; i < externalDeltas.length; i++) {
        const ext = externalDeltas[i];
        if (ext && ext.id) this.storeKnownWorldDelta(ext);
      }
      let updated = 0;
      for (const d of this.knownWorldDeltas.values()) {
        if (d.islandId !== isl.id || d.kind === 'structure') continue;
        if (this.applyNodeDeltaToIsland(isl, d, state)) {
          if (typeof d.seq === 'number' && Number.isFinite(d.seq)) {
            this.appliedEntitySeqs.set(d.id, d.seq);
          }
          this.appliedEntityDeltas.set(d.id, d.updatedAt);
          updated += 1;
        }
      }
      return updated;
    });
  }

  // -------------------------------------------------------------------------
  // Specialist 3: NewsSpecialist
  // -------------------------------------------------------------------------
  shouldRelayPublicNews(article: NewsArticle): boolean {
    return safeSubsystemRun(false, () => {
      if (article.censoredByMarina && !article.truthRevealed) return false;
      if (this.seenNewsIds.get(article.id)) return false;
      this.seenNewsIds.set(article.id, true);
      return true;
    });
  }

  // -------------------------------------------------------------------------
  // Specialist 4: RewardsSpecialist
  // -------------------------------------------------------------------------
  clampSafeRoomOroReward(rawOro: number): number {
    return safeSubsystemRun(1, () => Math.max(0, Math.min(250, Math.round(rawOro))));
  }

  // -------------------------------------------------------------------------
  // Specialist 5: PvpSpecialist
  // -------------------------------------------------------------------------
  canDispatchPvpHit(targetId: string, cooldownMs = 85): boolean {
    return safeSubsystemRun(false, () => {
      const now = Date.now();
      const prev = this.lastPvpTargetHits.get(targetId) || 0;
      if (now - prev < cooldownMs) return false;
      this.lastPvpTargetHits.set(targetId, now);
      return true;
    });
  }
}

import { computeProyectoNDna } from '../../game/proyectoNDna';
import type {
  AgentCachePriority,
  AgentRoleDomain,
  CreatureDnaPhenotype,
  RoomAgentCacheEntry,
  RoomAgentCacheStats,
  RoomAgentCompanyState,
  SpecializedAgentNode,
  SubAgentDescriptor,
} from './boardTypes';
import { computeStateChecksum } from './syncState';

const SUB_AGENT_META: Array<{
  domain: AgentRoleDomain;
  label: string;
  defaultPriority: AgentCachePriority;
  defaultFocus: string;
  specialties: Array<{ suffix: string; specialty: string; priority: AgentCachePriority }>;
}> = [
  {
    domain: 'sector_cache',
    label: 'Sub-Agente Sectores & Entidades',
    defaultPriority: 'high',
    defaultFocus: 'Chunks cercanos al capitán/cámara',
    specialties: [
      { suffix: 'chunk_layout', specialty: 'Geometría y nodos de chunk', priority: 'high' },
      { suffix: 'entity_summary', specialty: 'Resumen de entidades activas', priority: 'high' },
    ],
  },
  {
    domain: 'entity_ai_cache',
    label: 'Sub-Agente IA Táctica',
    defaultPriority: 'high',
    defaultFocus: 'Consultas activas de IA',
    specialties: [
      { suffix: 'ai_step', specialty: 'Consultas stepEntityAiHybrid', priority: 'high' },
      { suffix: 'threat_eval', specialty: 'Evaluación táctica cercana', priority: 'normal' },
    ],
  },
  {
    domain: 'dna_gen_cache',
    label: 'Sub-Agente ADN & Fenotipos',
    defaultPriority: 'normal',
    defaultFocus: 'Fenotipos de fauna y criaturas',
    specialties: [
      { suffix: 'fauna_dna', specialty: 'ADN y fenotipo de criaturas', priority: 'normal' },
      { suffix: 'biome_traits', specialty: 'Rasgos adaptativos por bioma', priority: 'low' },
    ],
  },
  {
    domain: 'room_sync',
    label: 'Sub-Agente Sincronía de Sala',
    defaultPriority: 'high',
    defaultFocus: 'Replicación priorizada P2P/Sala',
    specialties: [
      { suffix: 'cache_relay', specialty: 'Difusión room_agent_cache_share', priority: 'high' },
      { suffix: 'failover_guard', specialty: 'Reasignación por salida de nodo', priority: 'high' },
    ],
  },
];

export function buildLocalSoloAgentCompany(
  nodeId: string,
  nodeName: string,
  roomId: string | null = null,
  seq = 1,
  reassignmentCount = 0
): RoomAgentCompanyState {
  const now = Date.now();
  const subAgents: SubAgentDescriptor[] = SUB_AGENT_META.map((meta) => {
    const specialists: SpecializedAgentNode[] = meta.specialties.map((sp) => ({
      id: `spec:${meta.domain}:${sp.suffix}`,
      parentDomain: meta.domain,
      specialty: sp.specialty,
      assignedNodeId: nodeId,
      assignedNodeName: nodeName,
      priority: sp.priority,
      status: 'active',
      tasksHandled: 0,
      updatedAt: now,
    }));
    return {
      domain: meta.domain,
      label: meta.label,
      coordinatorNodeId: nodeId,
      coordinatorNodeName: nodeName,
      priority: meta.defaultPriority,
      activeFocus: meta.defaultFocus,
      specialists,
    };
  });

  return {
    roomId,
    motherAgentId: nodeId,
    motherNodeName: nodeName,
    prioritizedFocus: 'Cercano al jugador/cámara + consultas activas',
    subAgents,
    connectedNodes: [
      {
        nodeId,
        nodeName,
        role: 'mother',
        activeSpecialties: subAgents.reduce((acc, s) => acc + s.specialists.length, 0),
      },
    ],
    reassignmentCount,
    seq,
    updatedAt: now,
  };
}

export class HybridAgentCompanyCoordinator {
  private localNodeId: string;
  private localNodeName: string;
  private companyState: RoomAgentCompanyState;
  private sharedCache = new Map<string, RoomAgentCacheEntry>();
  private maxEntries: number;
  private localSeq = 0;
  private collectedCount = 0;
  private reusedCount = 0;
  private sharedOutCount = 0;

  constructor(localNodeId = 'local_captain', localNodeName = 'Capitán Local', maxEntries = 240) {
    this.localNodeId = localNodeId;
    this.localNodeName = localNodeName;
    this.maxEntries = Math.max(40, maxEntries);
    this.companyState = buildLocalSoloAgentCompany(localNodeId, localNodeName, null, 1, 0);
  }

  setLocalIdentity(nodeId: string, nodeName: string): void {
    const cleanId = nodeId || this.localNodeId;
    const cleanName = nodeName || this.localNodeName;
    const changed = cleanId !== this.localNodeId || cleanName !== this.localNodeName;
    this.localNodeId = cleanId;
    this.localNodeName = cleanName;
    if (changed && !this.companyState.roomId) {
      this.companyState = buildLocalSoloAgentCompany(
        this.localNodeId,
        this.localNodeName,
        null,
        this.companyState.seq + 1,
        this.companyState.reassignmentCount
      );
    }
  }

  getLocalNodeId(): string {
    return this.localNodeId;
  }

  resetForRoom(roomId: string | null): void {
    if (this.companyState.roomId !== roomId) {
      this.sharedCache.clear();
    }
    this.companyState = buildLocalSoloAgentCompany(
      this.localNodeId,
      this.localNodeName,
      roomId,
      1,
      0
    );
  }

  applyRoomCompanyNetwork(incoming: RoomAgentCompanyState): void {
    if (!incoming || typeof incoming !== 'object') return;
    if (
      this.companyState.roomId === incoming.roomId &&
      incoming.seq < this.companyState.seq
    ) {
      return;
    }
    this.companyState = {
      ...incoming,
      subAgents: Array.isArray(incoming.subAgents)
        ? incoming.subAgents.map((sub) => ({
            ...sub,
            specialists: Array.isArray(sub.specialists)
              ? sub.specialists.map((sp) => ({ ...sp }))
              : [],
          }))
        : [],
      connectedNodes: Array.isArray(incoming.connectedNodes)
        ? incoming.connectedNodes.map((n) => ({ ...n }))
        : [],
    };
  }

  getCompanyState(): RoomAgentCompanyState {
    return this.companyState;
  }

  private bumpSubAgentStats(domain: AgentRoleDomain, focusLabel?: string): void {
    const sub = this.companyState.subAgents.find((s) => s.domain === domain);
    if (!sub) return;
    if (focusLabel) sub.activeFocus = focusLabel;
    const primarySpec = sub.specialists[0];
    if (primarySpec) {
      primarySpec.tasksHandled += 1;
      primarySpec.updatedAt = Date.now();
    }
  }

  private evictIfOverCapacity(): void {
    if (this.sharedCache.size < this.maxEntries) return;
    const now = Date.now();
    for (const [k, entry] of this.sharedCache.entries()) {
      const ttl = entry.ttlMs ?? 120_000;
      if (now - entry.updatedAt > ttl) {
        this.sharedCache.delete(k);
      }
    }
    if (this.sharedCache.size < this.maxEntries) return;

    const passOrder: AgentCachePriority[] = ['low', 'normal', 'high'];
    for (const targetPriority of passOrder) {
      for (const [k, entry] of this.sharedCache.entries()) {
        if (this.sharedCache.size < this.maxEntries) return;
        if (entry.priority === targetPriority) {
          this.sharedCache.delete(k);
        }
      }
    }
  }

  getSharedEntry<T = unknown>(key: string): RoomAgentCacheEntry<T> | null {
    const entry = this.sharedCache.get(key) as RoomAgentCacheEntry<T> | undefined;
    if (!entry) return null;
    const now = Date.now();
    const ttl = entry.ttlMs ?? 180_000;
    if (now - entry.updatedAt > ttl) {
      this.sharedCache.delete(key);
      return null;
    }
    // Promote LRU order and count reuse
    this.sharedCache.delete(key);
    this.sharedCache.set(key, entry);
    this.reusedCount += 1;
    this.bumpSubAgentStats(entry.domain);
    return entry;
  }

  putLocalEntry<T = unknown>(params: {
    key: string;
    domain: AgentRoleDomain;
    priority: AgentCachePriority;
    payload: T;
    sectorKey?: string;
    ttlMs?: number;
    focusLabel?: string;
  }): { entry: RoomAgentCacheEntry<T>; shouldShare: boolean } {
    const now = Date.now();
    const existing = this.sharedCache.get(params.key);
    const checksum = computeStateChecksum(params.payload);
    const nextSeq = Math.max((existing?.seq ?? 0) + 1, ++this.localSeq);
    const unchanged =
      Boolean(existing) &&
      existing!.checksum === checksum &&
      existing!.priority === params.priority &&
      now - existing!.updatedAt < 15_000;

    const entry: RoomAgentCacheEntry<T> = {
      key: params.key,
      domain: params.domain,
      priority: params.priority,
      seq: unchanged ? existing!.seq : nextSeq,
      sectorKey: params.sectorKey,
      ownerNodeId: this.localNodeId,
      ownerNodeName: this.localNodeName,
      checksum,
      ttlMs: params.ttlMs ?? (params.priority === 'high' ? 180_000 : 240_000),
      updatedAt: now,
      payload: params.payload,
    };

    if (!existing) {
      this.evictIfOverCapacity();
      this.collectedCount += 1;
    }
    this.sharedCache.set(params.key, entry);
    this.bumpSubAgentStats(params.domain, params.focusLabel);

    if (!unchanged) {
      this.sharedOutCount += 1;
    }
    return { entry, shouldShare: !unchanged };
  }

  ingestRemoteEntries(entries: RoomAgentCacheEntry[]): number {
    if (!Array.isArray(entries) || entries.length === 0) return 0;
    let accepted = 0;
    const now = Date.now();
    for (const raw of entries) {
      if (!raw || typeof raw.key !== 'string' || !raw.key) continue;
      const existing = this.sharedCache.get(raw.key);
      if (existing) {
        const sameOwnerNewerSeq = raw.seq > existing.seq;
        const newerTimestamp = raw.updatedAt > existing.updatedAt;
        const upgradedPriority =
          existing.priority !== 'high' && raw.priority === 'high';
        if (!sameOwnerNewerSeq && !newerTimestamp && !upgradedPriority) {
          continue;
        }
      } else {
        this.evictIfOverCapacity();
      }
      const cleanEntry: RoomAgentCacheEntry = {
        ...raw,
        updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
      };
      this.sharedCache.set(cleanEntry.key, cleanEntry);
      this.collectedCount += 1;
      accepted += 1;
      this.bumpSubAgentStats(
        cleanEntry.domain,
        cleanEntry.sectorKey ? `Sector ${cleanEntry.sectorKey} (${cleanEntry.priority})` : undefined
      );
    }
    return accepted;
  }

  computeDeterministicCreatureDna(
    speciesKey: string,
    biome: string,
    seedKey: string,
    stage?: 'baby' | 'adult' | 'elder',
    worldSeed?: number
  ): CreatureDnaPhenotype {
    return computeProyectoNDna({
      speciesKey,
      biome,
      seedKey,
      stage,
      worldSeed,
    });
  }

  getCacheStats(): RoomAgentCacheStats {
    let highPriorityCount = 0;
    const now = Date.now();
    for (const entry of this.sharedCache.values()) {
      const ttl = entry.ttlMs ?? 180_000;
      if (now - entry.updatedAt <= ttl && entry.priority === 'high') {
        highPriorityCount += 1;
      }
    }
    return {
      collectedCount: this.collectedCount,
      reusedCount: this.reusedCount,
      sharedOutCount: this.sharedOutCount,
      highPriorityCount,
      totalEntries: this.sharedCache.size,
    };
  }
}

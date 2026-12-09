import { computeProyectoNDna } from '../../game/proyectoNDna';
import type { HybridAgentCompanyCoordinator } from '../core/agentCompanyCoordinator';
import type {
  AgentCachePriority,
  CreatureDnaPhenotype,
  ExecutionMode,
  LocalHostRuntimeState,
  NodeEndpointsTelemetry,
  RoomAgentCacheEntry,
  RouteDecision,
  SyncEnvelope,
  UpsPowerState,
} from '../core/boardTypes';
import type { HybridCacheAndFallback } from '../core/cacheAndFallback';
import type { HybridRoutePolicy } from '../core/routePolicy';
import type { HybridSyncState } from '../core/syncState';

export interface GameRuntimeCacheBridge {
  getSnapshot<T = unknown>(key: string): T | null;
  setSnapshot<T = unknown>(key: string, value: T): void;
}

export interface GameMultiplayerBridge {
  isConnected(): boolean;
  getLinkMetrics(): { rttMs: number; jitterMs: number; packetLossPct: number };
  sendStateDelta(channel: 'lan' | 'cloud', delta: SyncEnvelope): Promise<boolean>;
  fetchRemoteTick(
    channel: 'lan' | 'cloud',
    tickPayload: Record<string, unknown>,
  ): Promise<unknown>;
}

export interface GameEntityAiBridge {
  stepLocalAi(worldState: Record<string, unknown>, deltaMs: number): Promise<unknown>;
}

export interface OnePiceGameAdapterDeps {
  routePolicy: HybridRoutePolicy;
  cacheAndFallback: HybridCacheAndFallback;
  syncState: HybridSyncState;
  getHostRuntimeState: () => LocalHostRuntimeState;
  getEndpointsTelemetry: () => NodeEndpointsTelemetry;
  getUpsState?: () => UpsPowerState;
  runtimeCache: GameRuntimeCacheBridge;
  multiplayer: GameMultiplayerBridge;
  entityAi: GameEntityAiBridge;
  agentCompany?: HybridAgentCompanyCoordinator;
  onShareCacheEntry?: (entry: RoomAgentCacheEntry) => void;
}

export interface HybridEntityAiStepResult {
  result: unknown;
  decision: RouteDecision;
  executedIn: ExecutionMode;
  usedFallback: boolean;
  fromSharedCache?: boolean;
}

export interface HybridStateCommitResult<T> {
  envelope: SyncEnvelope<T>;
  syncedImmediately: boolean;
}

export class OnePiceGameAdapter {
  private deps: OnePiceGameAdapterDeps;

  constructor(deps: OnePiceGameAdapterDeps) {
    this.deps = deps;
  }

  private buildAiQueryCacheKey(entityId: string, worldState: Record<string, unknown>): string {
    const day = typeof worldState.day === 'number' ? worldState.day : 1;
    const weather = typeof worldState.weather === 'string' ? worldState.weather : 'despejado';
    const bx = typeof worldState.x === 'number' ? Math.round(worldState.x / 180) : 0;
    const by = typeof worldState.y === 'number' ? Math.round(worldState.y / 180) : 0;
    return `ai:${entityId}:d${day}:${weather}:${bx},${by}`;
  }

  async stepEntityAiHybrid(
    entityId: string,
    worldState: Record<string, unknown>,
    deltaMs: number,
    options?: {
      heavySimulation?: boolean;
      graphicsHeavy?: boolean;
      priority?: AgentCachePriority;
      sectorKey?: string;
    },
  ): Promise<HybridEntityAiStepResult> {
    const hostState = this.deps.getHostRuntimeState();
    const upsState = this.deps.getUpsState?.() ?? hostState.upsState ?? 'online_stable';
    const telemetry = this.deps.getEndpointsTelemetry();

    const decision = this.deps.routePolicy.decideRoute(telemetry, hostState, {
      workload: options?.graphicsHeavy
        ? 'graphics_heavy'
        : options?.heavySimulation
          ? 'ai_compute'
          : 'realtime_sync',
      requiresHeavyCompute: options?.heavySimulation,
      graphicsHeavy: options?.graphicsHeavy,
      upsState,
    });

    const aiCacheKey = this.buildAiQueryCacheKey(entityId, worldState);
    const sharedHit = this.deps.agentCompany?.getSharedEntry(aiCacheKey);
    if (sharedHit) {
      this.deps.runtimeCache.setSnapshot(`game:ai:${entityId}`, sharedHit.payload);
      const localNodeId = this.deps.agentCompany?.getLocalNodeId();
      return {
        result: sharedHit.payload,
        decision,
        executedIn:
          localNodeId && sharedHit.ownerNodeId === localNodeId ? 'local' : decision.mode,
        usedFallback: false,
        fromSharedCache: true,
      };
    }

    const exec = await this.deps.cacheAndFallback.executeWithPowerSafeFallback({
      key: `game:ai:${entityId}`,
      primaryMode: decision.mode,
      fallbackModes: decision.fallbackChain,
      timeoutMs: 1200,
      upsState,
      onPowerContingency: async (reason) => {
        await this.deps.syncState.recordPowerContingencyCheckpoint(`game_ai:${entityId}:${reason}`);
      },
      execute: async (mode) => {
        if (mode === 'local') {
          return this.deps.entityAi.stepLocalAi(worldState, deltaMs);
        }
        return this.deps.multiplayer.fetchRemoteTick(mode, {
          entityId,
          worldState,
          deltaMs,
        });
      },
    });

    this.deps.runtimeCache.setSnapshot(`game:ai:${entityId}`, exec.value);

    if (this.deps.agentCompany) {
      const { entry, shouldShare } = this.deps.agentCompany.putLocalEntry({
        key: aiCacheKey,
        domain: 'entity_ai_cache',
        priority: options?.priority ?? 'high',
        sectorKey: options?.sectorKey,
        payload: exec.value,
        ttlMs: 14_000,
        focusLabel: `IA activa: ${entityId}`,
      });
      if (shouldShare) {
        this.deps.onShareCacheEntry?.(entry);
      }
    }

    return {
      result: exec.value,
      decision,
      executedIn: exec.executedIn,
      usedFallback: exec.usedFallback,
      fromSharedCache: false,
    };
  }

  getOrComputeSectorCache<T>(params: {
    sectorKey: string;
    worldSeed: number;
    priority: AgentCachePriority;
    compute: () => T;
  }): { value: T; fromSharedCache: boolean } {
    const cacheKey = `sector:${params.worldSeed}:${params.sectorKey}`;
    const sharedHit = this.deps.agentCompany?.getSharedEntry<T>(cacheKey);
    if (sharedHit) {
      this.deps.runtimeCache.setSnapshot(cacheKey, sharedHit.payload);
      return { value: sharedHit.payload, fromSharedCache: true };
    }

    const localSnapshot = this.deps.runtimeCache.getSnapshot<T>(cacheKey);
    if (localSnapshot !== null) {
      return { value: localSnapshot, fromSharedCache: true };
    }

    const computed = params.compute();
    this.deps.runtimeCache.setSnapshot(cacheKey, computed);

    if (this.deps.agentCompany) {
      const { entry, shouldShare } = this.deps.agentCompany.putLocalEntry({
        key: cacheKey,
        domain: 'sector_cache',
        priority: params.priority,
        sectorKey: params.sectorKey,
        payload: computed,
        ttlMs: 300_000,
        focusLabel:
          params.priority === 'high'
            ? `Sector cercano ${params.sectorKey}`
            : `Sector ${params.sectorKey}`,
      });
      if (shouldShare) {
        this.deps.onShareCacheEntry?.(entry);
      }
    }
    return { value: computed, fromSharedCache: false };
  }

  getOrComputeCreatureDna(params: {
    speciesKey: string;
    biome: string;
    seedKey: string;
    stage?: 'baby' | 'adult' | 'elder';
    worldSeed?: number;
    priority?: AgentCachePriority;
    sectorKey?: string;
  }): { phenotype: CreatureDnaPhenotype; fromSharedCache: boolean } {
    const stageSuffix = params.stage ? `:${params.stage}` : '';
    const seedSuffix = typeof params.worldSeed === 'number' ? `:w${params.worldSeed}` : '';
    const dnaKey = `dna:${params.speciesKey}:${params.biome}:${params.seedKey}${stageSuffix}${seedSuffix}`;
    const sharedHit = this.deps.agentCompany?.getSharedEntry<CreatureDnaPhenotype>(dnaKey);
    if (sharedHit) {
      this.deps.runtimeCache.setSnapshot(dnaKey, sharedHit.payload);
      return { phenotype: sharedHit.payload, fromSharedCache: true };
    }

    const localSnapshot = this.deps.runtimeCache.getSnapshot<CreatureDnaPhenotype>(dnaKey);
    if (localSnapshot !== null) {
      return { phenotype: localSnapshot, fromSharedCache: true };
    }

    const phenotype = this.deps.agentCompany
      ? this.deps.agentCompany.computeDeterministicCreatureDna(
          params.speciesKey,
          params.biome,
          params.seedKey,
          params.stage,
          params.worldSeed
        )
      : computeProyectoNDna({
          speciesKey: params.speciesKey,
          biome: params.biome,
          seedKey: params.seedKey,
          stage: params.stage,
          worldSeed: params.worldSeed,
        });

    this.deps.runtimeCache.setSnapshot(dnaKey, phenotype);

    if (this.deps.agentCompany) {
      const { entry, shouldShare } = this.deps.agentCompany.putLocalEntry({
        key: dnaKey,
        domain: 'dna_gen_cache',
        priority: params.priority ?? 'normal',
        sectorKey: params.sectorKey,
        payload: phenotype,
        ttlMs: 360_000,
        focusLabel: `ADN ${params.speciesKey} (${params.biome})`,
      });
      if (shouldShare) {
        this.deps.onShareCacheEntry?.(entry);
      }
    }

    return { phenotype, fromSharedCache: false };
  }

  publishEntitySummaryCache(params: {
    sectorKey: string;
    priority: AgentCachePriority;
    summary: Record<string, unknown>;
  }): RoomAgentCacheEntry | null {
    const key = `entities:${params.sectorKey}`;
    this.deps.runtimeCache.setSnapshot(key, params.summary);
    if (!this.deps.agentCompany) return null;

    const { entry, shouldShare } = this.deps.agentCompany.putLocalEntry({
      key,
      domain: 'sector_cache',
      priority: params.priority,
      sectorKey: params.sectorKey,
      payload: params.summary,
      ttlMs: 30_000,
      focusLabel: `Entidades ${params.sectorKey} (${params.priority})`,
    });
    if (shouldShare) {
      this.deps.onShareCacheEntry?.(entry);
    }
    return entry;
  }

  async commitGameState<T>(
    entityId: string,
    statePayload: T,
    originMode: ExecutionMode = 'local',
  ): Promise<HybridStateCommitResult<T>> {
    this.deps.runtimeCache.setSnapshot(entityId, statePayload);
    const hostState = this.deps.getHostRuntimeState();
    const upsState = this.deps.getUpsState?.() ?? hostState.upsState ?? 'online_stable';
    const telemetry = this.deps.getEndpointsTelemetry();

    const decision = this.deps.routePolicy.decideRoute(telemetry, hostState, {
      workload: 'realtime_sync',
      upsState,
    });

    if (upsState === 'battery_critical_shutdown') {
      const envelope = await this.deps.syncState.recordChange(entityId, statePayload, 'local', 'realtime', true);
      await this.deps.syncState.recordPowerContingencyCheckpoint(`commit:${entityId}:battery_critical`);
      return { envelope, syncedImmediately: false };
    }

    const canSendLive =
      this.deps.multiplayer.isConnected() &&
      (decision.mode === 'lan' || decision.mode === 'cloud');

    if (canSendLive && (decision.mode === 'lan' || decision.mode === 'cloud')) {
      const envelope = await this.deps.syncState.recordChange(
        entityId,
        statePayload,
        originMode,
        'realtime',
        false,
      );
      const sent = await this.deps.multiplayer
        .sendStateDelta(decision.mode, envelope)
        .catch(() => false);
      if (sent) {
        return { envelope, syncedImmediately: true };
      }
    }

    const queuedEnvelope = await this.deps.syncState.recordChange(
      entityId,
      statePayload,
      originMode,
      'realtime',
      true,
    );
    return { envelope: queuedEnvelope, syncedImmediately: false };
  }
}

export function createOnePiceGameAdapter(deps: OnePiceGameAdapterDeps): OnePiceGameAdapter {
  return new OnePiceGameAdapter(deps);
}


import type {
  ExecutionMode,
  FlushResult,
  LocalHostRuntimeState,
  NodeEndpointsTelemetry,
  RouteDecision,
  UpsPowerState,
} from '../core/boardTypes';
import type { HybridCacheAndFallback } from '../core/cacheAndFallback';
import type { HybridRoutePolicy } from '../core/routePolicy';
import type { HybridSyncState } from '../core/syncState';
import type { OutboxRecord } from '../core/boardTypes';
import type { TitanExternalPort } from './titanExternalPort';

/**
 * Local fallback execution handle used ONLY when the external TITAN port is
 * offline, saturated, or under battery/thermal contingency. Game logic never lives here.
 */
export interface TitanCoreClient {
  getEngineStatus(): Promise<{ ready: boolean; loadPct: number }>;
  executeLocalTask<TPayload = unknown, TResult = unknown>(
    fnName: string,
    payload: TPayload,
  ): Promise<TResult>;
}

/**
 * Transport abstraction for bridging requests across the external TITAN Port (LAN / Cloud).
 */
export interface ServerTransportClient {
  ping(target: 'lan' | 'cloud'): Promise<{ ok: boolean; rttMs: number }>;
  dispatchRpc<TPayload = unknown, TResult = unknown>(
    target: 'lan' | 'cloud',
    fnName: string,
    payload: TPayload,
  ): Promise<TResult>;
  pushSyncBatch(
    target: 'lan' | 'cloud',
    records: OutboxRecord[],
  ): Promise<{ acknowledgedIds: string[] }>;
}

export interface TitanServerAdapterDeps {
  routePolicy: HybridRoutePolicy;
  cacheAndFallback: HybridCacheAndFallback;
  syncState: HybridSyncState;
  getHostRuntimeState: () => LocalHostRuntimeState;
  getUpsState?: () => UpsPowerState;
  titanCore: TitanCoreClient;
  serverTransport: ServerTransportClient;
  externalPort?: TitanExternalPort;
}

export interface TitanTaskOptions {
  cacheKey?: string;
  requiresHeavyCompute?: boolean;
  pinResult?: boolean;
  timeoutMs?: number;
  readThroughCache?: boolean;
}

export interface TitanTaskExecution<TResult = unknown> {
  result: TResult;
  decision: RouteDecision;
  executedIn: ExecutionMode;
  usedFallback: boolean;
  fromCache: boolean;
}

export function createTitanTransportFromExternalPort(
  port: TitanExternalPort,
): ServerTransportClient {
  return {
    async ping(target) {
      const cfg = port.getConfig();
      const prevChannel = cfg.channel;
      port.updateConfig({ channel: target });
      try {
        const res = await port.probeLatency();
        return { ok: res.ok, rttMs: res.ok ? res.latencyMs : 9999 };
      } finally {
        port.updateConfig({ channel: prevChannel });
      }
    },
    async dispatchRpc<TPayload, TResult>(
      target: 'lan' | 'cloud',
      fnName: string,
      payload: TPayload,
    ): Promise<TResult> {
      const cfg = port.getConfig();
      const prevChannel = cfg.channel;
      port.updateConfig({ channel: target });
      try {
        const res = await port.sendToTitan<TPayload, TResult>(fnName, payload);
        if (!res.ok) {
          throw new Error(res.error ?? res.summary);
        }
        return res.data;
      } finally {
        port.updateConfig({ channel: prevChannel });
      }
    },
    async pushSyncBatch(target, records) {
      const cfg = port.getConfig();
      const prevChannel = cfg.channel;
      port.updateConfig({ channel: target });
      try {
        const res = await port.sendToTitan<
          { records: OutboxRecord[] },
          { acknowledgedIds?: string[] }
        >('sync.pushBatch', { records });
        if (!res.ok) return { acknowledgedIds: [] };
        return {
          acknowledgedIds:
            res.data?.acknowledgedIds ?? records.map((r) => r.recordId),
        };
      } finally {
        port.updateConfig({ channel: prevChannel });
      }
    },
  };
}

export class TitanServerAdapter {
  private deps: TitanServerAdapterDeps;
  private lastTelemetry: NodeEndpointsTelemetry = {
    lan: { ok: true, rttMs: 1, jitterMs: 0.2, packetLossPct: 0, bandwidthMbps: 1000 },
    cloud: { ok: true, rttMs: 28, jitterMs: 3, packetLossPct: 0, bandwidthMbps: 150 },
    probedAtMs: Date.now(),
  };

  constructor(deps: TitanServerAdapterDeps) {
    this.deps = deps;
  }

  getExternalPort(): TitanExternalPort | null {
    return this.deps.externalPort ?? null;
  }

  getTelemetrySnapshot(): NodeEndpointsTelemetry {
    return this.lastTelemetry;
  }

  async probeEndpoints(bandwidthHintMbps?: {
    lan?: number;
    cloud?: number;
  }): Promise<NodeEndpointsTelemetry> {
    const [lanPing, cloudPing] = await Promise.all([
      this.deps.serverTransport.ping('lan').catch(() => ({ ok: false, rttMs: 9999 })),
      this.deps.serverTransport.ping('cloud').catch(() => ({ ok: false, rttMs: 9999 })),
    ]);

    this.deps.routePolicy.recordLinkOutcome('lan', lanPing.ok, lanPing.rttMs);
    this.deps.routePolicy.recordLinkOutcome('cloud', cloudPing.ok, cloudPing.rttMs);

    const now = Date.now();
    this.lastTelemetry = {
      lan: {
        ok: lanPing.ok,
        rttMs: lanPing.rttMs,
        jitterMs: lanPing.ok ? 0.3 : 50,
        packetLossPct: lanPing.ok ? 0 : 100,
        bandwidthMbps: lanPing.ok ? bandwidthHintMbps?.lan ?? 9400 : 0,
        probedAtMs: now,
      },
      cloud: {
        ok: cloudPing.ok,
        rttMs: cloudPing.rttMs,
        jitterMs: cloudPing.ok ? 2.5 : 80,
        packetLossPct: cloudPing.ok ? 0 : 100,
        bandwidthMbps: cloudPing.ok ? bandwidthHintMbps?.cloud ?? 250 : 0,
        probedAtMs: now,
      },
      probedAtMs: now,
    };

    return this.lastTelemetry;
  }

  async executeTitanTask<TPayload = unknown, TResult = unknown>(
    fnName: string,
    payload: TPayload,
    options: TitanTaskOptions = {},
  ): Promise<TitanTaskExecution<TResult>> {
    const hostState = this.deps.getHostRuntimeState();
    const upsState = this.deps.getUpsState?.() ?? hostState.upsState ?? 'online_stable';
    const decision = this.deps.routePolicy.decideRoute(this.lastTelemetry, hostState, {
      workload: options.requiresHeavyCompute ? 'ai_compute' : 'state_query',
      requiresHeavyCompute: options.requiresHeavyCompute,
      upsState,
    });

    const exec = await this.deps.cacheAndFallback.executeWithPowerSafeFallback<TResult>({
      key: options.cacheKey,
      primaryMode: decision.mode,
      fallbackModes: decision.fallbackChain,
      timeoutMs: options.timeoutMs ?? 2500,
      upsState,
      pinResult: options.pinResult,
      readThroughCache: options.readThroughCache,
      onPowerContingency: async (reason) => {
        await this.deps.syncState.recordPowerContingencyCheckpoint(`titan:${fnName}:${reason}`);
      },
      execute: async (mode) => {
        if (mode === 'local') {
          return this.deps.titanCore.executeLocalTask<TPayload, TResult>(fnName, payload);
        }
        return this.deps.serverTransport.dispatchRpc<TPayload, TResult>(mode, fnName, payload);
      },
    });

    return {
      result: exec.value,
      decision,
      executedIn: exec.executedIn,
      usedFallback: exec.usedFallback,
      fromCache: exec.fromCache,
    };
  }

  async flushPendingState(preferredTarget: 'lan' | 'cloud' = 'lan'): Promise<FlushResult> {
    const hostState = this.deps.getHostRuntimeState();
    const upsState = this.deps.getUpsState?.() ?? hostState.upsState ?? 'online_stable';

    if (upsState === 'battery_critical_shutdown') {
      await this.deps.syncState.recordPowerContingencyCheckpoint('flush_blocked_critical_battery');
      return {
        pushed: 0,
        remaining: this.deps.syncState.getPendingCount(),
        conflictsDetected: 0,
        acknowledgedIds: [],
        errors: ['Flush pospuesto por batería crítica de UPS'],
      };
    }

    const decision = this.deps.routePolicy.decideRoute(this.lastTelemetry, hostState, {
      workload: 'bulk_sync',
      isBulkSync: true,
      upsState,
    });

    let target: 'lan' | 'cloud' | null = null;
    if (decision.mode === 'lan' || decision.mode === 'cloud') {
      target = decision.mode;
    } else if (preferredTarget === 'lan' && this.lastTelemetry.lan.ok) {
      target = 'lan';
    } else if (this.lastTelemetry.cloud.ok && this.deps.routePolicy.getProfile().allowCloudFallback) {
      target = 'cloud';
    } else if (this.lastTelemetry.lan.ok && this.deps.routePolicy.getProfile().allowRemoteOffload) {
      target = 'lan';
    }

    if (!target) {
      return {
        pushed: 0,
        remaining: this.deps.syncState.getPendingCount(),
        conflictsDetected: 0,
        acknowledgedIds: [],
        errors: ['Sin enlace remoto saludable; los cambios permanecen en Outbox local'],
      };
    }

    const includeBulk = !decision.hardwareGuard.lanSaturated;
    return this.deps.syncState.flushOutbox(
      (records) => this.deps.serverTransport.pushSyncBatch(target, records),
      { includeBulk },
    );
  }
}

export function createTitanServerAdapter(deps: TitanServerAdapterDeps): TitanServerAdapter {
  return new TitanServerAdapter(deps);
}

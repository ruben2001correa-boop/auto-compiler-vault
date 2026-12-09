import {
  createAutoPersistence,
  createHybridBoardRuntime,
  createOnePiceGameAdapter,
  createTitanServerAdapter,
  runVirtualValidationSuite,
  type LocalHostRuntimeState,
} from './index';

export async function runHybridBootstrapExample() {
  const persistence = createAutoPersistence({ browserDbName: 'hybrid_board_example_db' });
  const runtime = createHybridBoardRuntime({
    profileName: 'tier3_discrete_local',
    cachePersistence: persistence.cachePersistence,
    outboxPersistence: persistence.outboxPersistence,
  });

  const hostState: LocalHostRuntimeState = {
    cpuLoadPct: 34,
    memoryAvailableMb: 24576,
    nvmeCacheHealthy: true,
    cpuTempC: 64,
    nvmeTempC: 45,
    trimHealthy: true,
    ddr5Channels: 2,
    ddr5SpeedMtPerSec: 6000,
    umaVramUsedMb: 4096,
    umaVramTotalMb: 8192,
    psuDrawWatts: 220,
    psuCapacityWatts: 850,
    rail12vStabilityPct: 99.5,
    upsState: 'online_stable',
    lanUtilizationPct: 28,
  };

  const titan = createTitanServerAdapter({
    routePolicy: runtime.routePolicy,
    cacheAndFallback: runtime.cacheAndFallback,
    syncState: runtime.syncState,
    getHostRuntimeState: () => hostState,
    titanCore: {
      async getEngineStatus() {
        return { ready: true, loadPct: hostState.cpuLoadPct };
      },
      async executeLocalTask<TPayload, TResult>(fnName: string, payload: TPayload): Promise<TResult> {
        return { source: 'local-titan-core', fnName, payload } as unknown as TResult;
      },
    },
    serverTransport: {
      async ping(target) {
        return target === 'lan' ? { ok: true, rttMs: 0.8 } : { ok: true, rttMs: 26 };
      },
      async dispatchRpc<TPayload, TResult>(
        target: 'lan' | 'cloud',
        fnName: string,
        payload: TPayload,
      ): Promise<TResult> {
        return { source: `remote-${target}`, fnName, payload } as unknown as TResult;
      },
      async pushSyncBatch(_target, records) {
        return { acknowledgedIds: records.map((r) => r.recordId) };
      },
    },
  });

  const memCache = new Map<string, unknown>();
  const game = createOnePiceGameAdapter({
    routePolicy: runtime.routePolicy,
    cacheAndFallback: runtime.cacheAndFallback,
    syncState: runtime.syncState,
    getHostRuntimeState: () => hostState,
    getEndpointsTelemetry: () => titan.getTelemetrySnapshot(),
    runtimeCache: {
      getSnapshot: <T>(key: string) => (memCache.get(key) as T | undefined) ?? null,
      setSnapshot: <T>(key: string, value: T) => {
        memCache.set(key, value);
      },
    },
    multiplayer: {
      isConnected: () => true,
      getLinkMetrics: () => ({ rttMs: 0.8, jitterMs: 0.2, packetLossPct: 0 }),
      async sendStateDelta() {
        return true;
      },
      async fetchRemoteTick(channel, tickPayload) {
        return { simulatedBy: channel, tickPayload };
      },
    },
    entityAi: {
      async stepLocalAi(worldState, deltaMs) {
        return { simulatedBy: 'local-ai', worldState, deltaMs };
      },
    },
  });

  const telemetry = await titan.probeEndpoints({ lan: 9400, cloud: 250 });
  const titanRes = await titan.executeTitanTask('evaluateSectorState', { sector: 'east-blue' }, {
    cacheKey: 'titan:sector:east-blue',
    requiresHeavyCompute: true,
  });
  const aiRes = await game.stepEntityAiHybrid('captain-1', { islands: 12 }, 16, { heavySimulation: true });
  const suite = await runVirtualValidationSuite();

  return {
    backend: persistence.backend,
    snapshot: runtime.getBoardSnapshot(telemetry, hostState),
    titanRes,
    aiRes,
    suite,
  };
}

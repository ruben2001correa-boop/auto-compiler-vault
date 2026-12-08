import rawProfileBundle from './config/hybrid.profile.json';
import type {
  BoardSnapshot,
  HybridProfileBundle,
  HybridProfileConfig,
  ICachePersistence,
  IOutboxPersistence,
  LocalHostCapabilities,
  LocalHostRuntimeState,
  NodeEndpointsTelemetry,
  ProfileName,
} from './core/boardTypes';
import { HybridCacheAndFallback, MemoryPersistenceAdapter } from './core/cacheAndFallback';
import { HybridRoutePolicy, evaluateHardwareGuard, runLinkDiagnostic } from './core/routePolicy';
import { HybridSyncState, InMemoryOutboxPersistence } from './core/syncState';

export * from './core/boardTypes';
export * from './core/syncState';
export * from './core/routePolicy';
export * from './core/cacheAndFallback';
export * from './core/deviceAdvisor';
export * from './core/agentCompanyCoordinator';
export * from './adapters/persistenceAdapters';
export * from './adapters/titanExternalPort';
export * from './adapters/titanServerAdapter';
export * from './adapters/titanBridgeClient';
export * from './adapters/onePiceGameAdapter';
export * from './simulation/virtualHardwareSim';

export const HYBRID_PROFILE_BUNDLE = rawProfileBundle as unknown as HybridProfileBundle;

export function getProfileConfig(profileName: ProfileName): HybridProfileConfig {
  return (
    HYBRID_PROFILE_BUNDLE.profiles[profileName] ??
    HYBRID_PROFILE_BUNDLE.profiles[HYBRID_PROFILE_BUNDLE.defaultProfile]
  );
}

export interface HybridBoardRuntimeOptions {
  profileName?: ProfileName;
  cachePersistence?: ICachePersistence;
  outboxPersistence?: IOutboxPersistence;
  getHostState?: () => LocalHostRuntimeState;
}

export interface HybridBoardRuntime {
  profileName: ProfileName;
  profile: HybridProfileConfig;
  hardwareProfile: LocalHostCapabilities;
  routePolicy: HybridRoutePolicy;
  cacheAndFallback: HybridCacheAndFallback;
  syncState: HybridSyncState;
  getBoardSnapshot: (
    telemetry: NodeEndpointsTelemetry,
    hostState?: LocalHostRuntimeState,
  ) => BoardSnapshot;
}

const DEFAULT_HOST_STATE: LocalHostRuntimeState = {
  cpuLoadPct: 30,
  memoryAvailableMb: 24576,
  nvmeCacheHealthy: true,
  cpuTempC: 60,
  nvmeTempC: 44,
  trimHealthy: true,
  ddr5Channels: 2,
  ddr5SpeedMtPerSec: 6000,
  umaVramUsedMb: 4096,
  umaVramTotalMb: 8192,
  psuDrawWatts: 220,
  psuCapacityWatts: 850,
  rail12vStabilityPct: 99.5,
  upsState: 'online_stable',
  lanUtilizationPct: 24,
};

export function createHybridBoardRuntime(
  options: HybridBoardRuntimeOptions = {},
): HybridBoardRuntime {
  const profileName = options.profileName ?? HYBRID_PROFILE_BUNDLE.defaultProfile;
  const profile = getProfileConfig(profileName);
  const routePolicy = new HybridRoutePolicy(profile);
  const cacheAndFallback = new HybridCacheAndFallback(
    profile.cache,
    options.cachePersistence ?? new MemoryPersistenceAdapter(),
  );
  const syncState = new HybridSyncState(
    options.outboxPersistence ?? new InMemoryOutboxPersistence(),
  );

  const getBoardSnapshot = (
    telemetry: NodeEndpointsTelemetry,
    hostState?: LocalHostRuntimeState,
  ): BoardSnapshot => {
    const effectiveHost = hostState ?? options.getHostState?.() ?? DEFAULT_HOST_STATE;
    const diag = runLinkDiagnostic(telemetry, profile);
    const guard = evaluateHardwareGuard(effectiveHost, profile);
    const cacheStats = cacheAndFallback.getStats();
    const lastDecision = routePolicy.getLastDecision();

    return {
      profileName,
      activeMode: lastDecision?.mode ?? diag.recommendedMode,
      lanStatus: diag.lanStatus,
      cloudStatus: diag.cloudStatus,
      circuitState: cacheAndFallback.getCircuitState(),
      pendingOutboxCount: syncState.getPendingCount(),
      l1Entries: cacheStats.entries,
      l1Bytes: cacheStats.bytes,
      cacheHitRatePct: cacheStats.hitRatePct ?? 0,
      l1Hits: cacheStats.l1Hits ?? 0,
      l2Hits: cacheStats.l2Hits ?? 0,
      cacheMisses: cacheStats.misses,
      hardwareGuard: guard,
      updatedAtMs: Date.now(),
    };
  };

  return {
    profileName,
    profile,
    hardwareProfile: HYBRID_PROFILE_BUNDLE.hardwareProfile,
    routePolicy,
    cacheAndFallback,
    syncState,
    getBoardSnapshot,
  };
}

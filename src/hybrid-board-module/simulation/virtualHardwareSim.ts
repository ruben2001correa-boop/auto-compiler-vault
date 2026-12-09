import type {
  FsrMode,
  HybridProfileConfig,
  LocalHostRuntimeState,
  NodeEndpointsTelemetry,
} from '../core/boardTypes';
import { HybridCacheAndFallback, MemoryPersistenceAdapter } from '../core/cacheAndFallback';
import { HybridRoutePolicy, evaluateHardwareGuard } from '../core/routePolicy';
import { HybridSyncState, InMemoryOutboxPersistence } from '../core/syncState';
import rawProfileBundle from '../config/hybrid.profile.json';
import type { HybridProfileBundle } from '../core/boardTypes';

export interface Ddr5UmaFrameEstimate {
  bandwidthGbps: number;
  umaPressurePct: number;
  estimatedFrameTimeMs: number;
  frameBudgetMs: number;
  withinFreeSyncWindow: boolean;
  recommendedFsrMode: FsrMode;
}

export function simulateDdr5UmaFrameEstimate(
  host: LocalHostRuntimeState,
  targetFps = 144,
): Ddr5UmaFrameEstimate {
  const channels = Math.max(1, host.ddr5Channels ?? 2);
  const speedMt = Math.max(3200, host.ddr5SpeedMtPerSec ?? 6000);
  // 8 bytes per 64-bit channel * MT/s -> GB/s
  const bandwidthGbps = Number(((channels * 8 * speedMt) / 1000).toFixed(2));
  const umaTotal = Math.max(1024, host.umaVramTotalMb ?? 8192);
  const umaUsed = Math.max(0, host.umaVramUsedMb ?? 4096);
  const umaPressurePct = Math.min(100, Number(((umaUsed / umaTotal) * 100).toFixed(1)));
  const frameBudgetMs = Number((1000 / Math.max(48, targetFps)).toFixed(2));

  const cpuFactor = 1 + Math.max(0, host.cpuLoadPct - 45) * 0.008;
  const bwFactor = Math.max(0.75, 96 / Math.max(32, bandwidthGbps));
  const vramPenalty = umaPressurePct > 85 ? 1.28 : umaPressurePct > 70 ? 1.1 : 1.0;
  const estimatedFrameTimeMs = Number((4.8 * cpuFactor * bwFactor * vramPenalty).toFixed(2));

  let recommendedFsrMode: FsrMode = 'native';
  if (estimatedFrameTimeMs > frameBudgetMs * 1.15) {
    recommendedFsrMode = 'fsr-balanced';
  } else if (estimatedFrameTimeMs > frameBudgetMs * 0.85 || umaPressurePct > 65) {
    recommendedFsrMode = 'fsr-quality';
  }

  return {
    bandwidthGbps,
    umaPressurePct,
    estimatedFrameTimeMs,
    frameBudgetMs,
    withinFreeSyncWindow: estimatedFrameTimeMs <= 1000 / 48,
    recommendedFsrMode,
  };
}

export interface ThermalEquilibriumResult {
  steadyCpuTempC: number;
  steadyNvmeTempC: number;
  thermalHeadroomC: number;
  throttlingRisk: boolean;
}

export function simulateThermalEquilibrium(
  host: LocalHostRuntimeState,
  workloadWatts: number,
  ambientC = 24,
): ThermalEquilibriumResult {
  const coolerTdp = 220;
  const loadRatio = Math.min(1.5, Math.max(0.1, workloadWatts / coolerTdp));
  const baseCpu = host.cpuTempC ?? ambientC + 28;
  const steadyCpuTempC = Number(
    Math.max(ambientC + 10, baseCpu * 0.4 + (ambientC + loadRatio * 48) * 0.6).toFixed(1),
  );
  const steadyNvmeTempC = Number(
    Math.max(ambientC + 8, (host.nvmeTempC ?? 42) * 0.5 + (ambientC + loadRatio * 24) * 0.5).toFixed(1),
  );
  const thermalHeadroomC = Number((85 - steadyCpuTempC).toFixed(1));
  return {
    steadyCpuTempC,
    steadyNvmeTempC,
    thermalHeadroomC,
    throttlingRisk: steadyCpuTempC >= 82 || steadyNvmeTempC >= 65,
  };
}

export interface BandwidthMonitorSample {
  lanUtilizationPct: number;
  lanHeadroomMbps: number;
  cloudHeadroomMbps: number;
  qosBulkThrottled: boolean;
}

export function buildBandwidthMonitorSample(
  host: LocalHostRuntimeState,
  lanLinkMbps = 9400,
  cloudLinkMbps = 250,
): BandwidthMonitorSample {
  const util = Math.min(100, Math.max(0, host.lanUtilizationPct ?? 25));
  return {
    lanUtilizationPct: util,
    lanHeadroomMbps: Math.round(lanLinkMbps * (1 - util / 100)),
    cloudHeadroomMbps: Math.round(cloudLinkMbps * 0.8),
    qosBulkThrottled: util > 85,
  };
}

export interface SystemHealthCheckReport {
  status: 'healthy' | 'degraded' | 'critical';
  frameEstimate: Ddr5UmaFrameEstimate;
  thermal: ThermalEquilibriumResult;
  bandwidth: BandwidthMonitorSample;
  warnings: string[];
}

export function runSystemHealthCheck(
  host: LocalHostRuntimeState,
  profile: HybridProfileConfig,
  telemetry: NodeEndpointsTelemetry,
): SystemHealthCheckReport {
  const guard = evaluateHardwareGuard(host, profile);
  const frameEstimate = simulateDdr5UmaFrameEstimate(host, profile.video.targetFps);
  const thermal = simulateThermalEquilibrium(host, host.psuDrawWatts ?? 220);
  const bandwidth = buildBandwidthMonitorSample(
    host,
    telemetry.lan.bandwidthMbps ?? 9400,
    telemetry.cloud.bandwidthMbps ?? 250,
  );

  const warnings = [...guard.warnings];
  if (!telemetry.lan.ok && !telemetry.cloud.ok) {
    warnings.push('Sin conectividad LAN ni Cloud: operando en modo offline local.');
  }

  const status = guard.criticalShutdown
    ? 'critical'
    : guard.thermalThrottled || guard.powerConstrained || warnings.length > 0
      ? 'degraded'
      : 'healthy';

  return {
    status,
    frameEstimate,
    thermal,
    bandwidth,
    warnings,
  };
}

export interface ValidationScenarioResult {
  id: string;
  name: string;
  ok: boolean;
  detail: string;
}

export interface VirtualValidationSuiteResult {
  passed: number;
  total: number;
  allPassed: boolean;
  results: ValidationScenarioResult[];
}

export async function runVirtualValidationSuite(): Promise<VirtualValidationSuiteResult> {
  const bundle = rawProfileBundle as unknown as HybridProfileBundle;
  const results: ValidationScenarioResult[] = [];

  const healthyTelemetry: NodeEndpointsTelemetry = {
    lan: { ok: true, rttMs: 0.8, jitterMs: 0.2, packetLossPct: 0, bandwidthMbps: 9400 },
    cloud: { ok: true, rttMs: 26, jitterMs: 2.5, packetLossPct: 0, bandwidthMbps: 250 },
    probedAtMs: Date.now(),
  };

  const healthyHost: LocalHostRuntimeState = {
    cpuLoadPct: 32,
    memoryAvailableMb: 24576,
    nvmeCacheHealthy: true,
    cpuTempC: 62,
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

  // V1: Tier 3 discrete local healthy routing
  {
    const policy = new HybridRoutePolicy(bundle.profiles.tier3_discrete_local);
    const d = policy.decideRoute(healthyTelemetry, healthyHost, { workload: 'realtime_sync' });
    results.push({
      id: 'V1',
      name: 'Tier 3 discrete local healthy',
      ok: d.mode === 'local' && d.hardwareGuard.ok,
      detail: `mode=${d.mode}, reason=${d.reason}`,
    });
  }

  // V2: DDR5 + UMA frame estimate
  {
    const est = simulateDdr5UmaFrameEstimate(healthyHost, 144);
    results.push({
      id: 'V2',
      name: 'DDR5 UMA bandwidth & frame pacing',
      ok: est.bandwidthGbps === 96 && est.withinFreeSyncWindow,
      detail: `bw=${est.bandwidthGbps}GB/s, frame=${est.estimatedFrameTimeMs}ms, fsr=${est.recommendedFsrMode}`,
    });
  }

  // V3: Graphics-heavy stays local even on lan_fast
  {
    const policy = new HybridRoutePolicy(bundle.profiles.lan_fast);
    const d = policy.decideRoute(healthyTelemetry, healthyHost, {
      workload: 'graphics_heavy',
      graphicsHeavy: true,
    });
    results.push({
      id: 'V3',
      name: 'Graphics-heavy pinned to local',
      ok: d.mode === 'local',
      detail: `mode=${d.mode}`,
    });
  }

  // V4: LAN offline -> Cloud fallback
  {
    const policy = new HybridRoutePolicy(bundle.profiles.lan_fast);
    const lanDown: NodeEndpointsTelemetry = {
      ...healthyTelemetry,
      lan: { ok: false, rttMs: 9999, jitterMs: 50, packetLossPct: 100, bandwidthMbps: 0 },
    };
    const d = policy.decideRoute(lanDown, healthyHost, { workload: 'ai_compute' });
    results.push({
      id: 'V4',
      name: 'LAN failure fallback to Cloud',
      ok: d.mode === 'cloud' && d.degraded,
      detail: `mode=${d.mode}`,
    });
  }

  // V5: Both LAN & Cloud offline -> Local + Outbox
  {
    const policy = new HybridRoutePolicy(bundle.profiles.cloud_internet);
    const allDown: NodeEndpointsTelemetry = {
      lan: { ok: false, rttMs: 9999, jitterMs: 50, packetLossPct: 100, bandwidthMbps: 0 },
      cloud: { ok: false, rttMs: 9999, jitterMs: 50, packetLossPct: 100, bandwidthMbps: 0 },
      probedAtMs: Date.now(),
    };
    const d = policy.decideRoute(allDown, healthyHost);
    results.push({
      id: 'V5',
      name: 'Offline fallback to Local',
      ok: d.mode === 'local' && d.degraded,
      detail: `mode=${d.mode}`,
    });
  }

  // V6: Circuit breaker open -> fallback
  {
    const cache = new HybridCacheAndFallback(bundle.profiles.lan_fast.cache, new MemoryPersistenceAdapter(), {
      failureThreshold: 2,
      cooldownMs: 5000,
    });
    const res = await cache.executeWithPowerSafeFallback({
      key: 'v6:probe',
      primaryMode: 'lan',
      fallbackModes: ['local'],
      execute: async (mode) => {
        if (mode === 'lan') throw new Error('LAN timeout');
        return { ok: true, mode };
      },
    });
    results.push({
      id: 'V6',
      name: 'Power-safe fallback on remote failure',
      ok: res.executedIn === 'local' && res.usedFallback,
      detail: `executedIn=${res.executedIn}, circuit=${res.circuitState}`,
    });
  }

  // V7: L1 LRU eviction respecting pinned
  {
    const cache = new HybridCacheAndFallback(
      { l1MaxEntries: 2, l1MaxBytes: 1024 * 1024, defaultTtlMs: 60000 },
      new MemoryPersistenceAdapter(),
    );
    await cache.setCached('pinned-key', { important: true }, { pinned: true });
    await cache.setCached('ephemeral-1', { v: 1 }, { pinned: false });
    await cache.setCached('ephemeral-2', { v: 2 }, { pinned: false });
    const pinnedStillInL1 = (await cache.getCached('pinned-key')) !== null;
    results.push({
      id: 'V7',
      name: 'L1 LRU eviction respects pinned',
      ok: pinnedStillInL1 && cache.getStats().evictions >= 1,
      detail: `evictions=${cache.getStats().evictions}`,
    });
  }

  // V8: Thermal throttle offloads to LAN
  {
    const policy = new HybridRoutePolicy(bundle.profiles.tier3_discrete_local);
    const hotHost: LocalHostRuntimeState = { ...healthyHost, cpuTempC: 88, cpuLoadPct: 90 };
    const d = policy.decideRoute(healthyTelemetry, hotHost, { requiresHeavyCompute: true });
    results.push({
      id: 'V8',
      name: 'Thermal throttle offloads compute to LAN',
      ok: d.mode === 'lan' && d.hardwareGuard.thermalThrottled,
      detail: `mode=${d.mode}, throttled=${d.hardwareGuard.thermalThrottled}`,
    });
  }

  // V9: UPS on_battery protects power
  {
    const policy = new HybridRoutePolicy(bundle.profiles.lan_fast);
    const batteryHost: LocalHostRuntimeState = { ...healthyHost, upsState: 'on_battery' };
    const d = policy.decideRoute(healthyTelemetry, batteryHost);
    results.push({
      id: 'V9',
      name: 'UPS on_battery keeps low-power local mode',
      ok: d.mode === 'local' && d.hardwareGuard.powerConstrained,
      detail: `mode=${d.mode}`,
    });
  }

  // V10: UPS battery_critical_shutdown records checkpoint & forces local
  {
    const sync = new HybridSyncState(new InMemoryOutboxPersistence());
    const cache = new HybridCacheAndFallback(bundle.profiles.lan_fast.cache, new MemoryPersistenceAdapter());
    const res = await cache.executeWithPowerSafeFallback({
      primaryMode: 'lan',
      upsState: 'battery_critical_shutdown',
      onPowerContingency: async (reason) => {
        await sync.recordPowerContingencyCheckpoint(reason);
      },
      execute: async (mode) => ({ mode }),
    });
    results.push({
      id: 'V10',
      name: 'UPS battery_critical_shutdown checkpoint & local lock',
      ok: res.executedIn === 'local' && sync.getLastPowerCheckpoint() !== null,
      detail: `checkpoint=${sync.getLastPowerCheckpoint()?.checkpointId}`,
    });
  }

  // V11: Outbox checksum integrity + LWW monotonic reconcile
  {
    const sync = new HybridSyncState(new InMemoryOutboxPersistence());
    const env1 = await sync.recordChange('ship:1', { hp: 100 }, 'local');
    const env2 = sync.createEnvelope('ship:1', { hp: 80 }, 'lan', env1.revisionMonotonic + 1);
    const rec = sync.reconcile('ship:1', env2);
    const integrity = await sync.verifyPersistedIntegrity();
    results.push({
      id: 'V11',
      name: 'Checksum integrity & LWW reconciliation',
      ok: rec.winner === 'remote' && integrity.valid === integrity.total && sync.verifyIntegrity(env2),
      detail: `winner=${rec.winner}, valid=${integrity.valid}/${integrity.total}`,
    });
  }

  // V12: QoS bulk-sync deferred when LAN saturated
  {
    const policy = new HybridRoutePolicy(bundle.profiles.lan_fast);
    const congestedHost: LocalHostRuntimeState = { ...healthyHost, lanUtilizationPct: 93 };
    const d = policy.decideRoute(healthyTelemetry, congestedHost, {
      workload: 'bulk_sync',
      isBulkSync: true,
    });
    results.push({
      id: 'V12',
      name: 'QoS bulk-sync avoids congested LAN',
      ok: d.mode !== 'lan' && d.hardwareGuard.lanSaturated && d.qosPriority === 'bulk',
      detail: `mode=${d.mode}, lanSaturated=${d.hardwareGuard.lanSaturated}`,
    });
  }

  const passed = results.filter((r) => r.ok).length;
  return {
    passed,
    total: results.length,
    allPassed: passed === results.length,
    results,
  };
}

import type {
  ExecutionMode,
  HardwareGuardStatus,
  HybridProfileConfig,
  LinkDiagnosticReport,
  LinkSample,
  LinkStatus,
  LinkThresholds,
  NodeEndpointsTelemetry,
  QosPriority,
  RouteContext,
  RouteDecision,
  LocalHostRuntimeState,
} from './boardTypes';

export function evaluateHardwareGuard(
  host: LocalHostRuntimeState,
  profile: HybridProfileConfig,
): HardwareGuardStatus {
  const warnings: string[] = [];
  const upsState = host.upsState ?? 'online_stable';
  const cpuTempC = host.cpuTempC ?? 55;
  const nvmeTempC = host.nvmeTempC ?? 42;
  const maxCpuTemp = profile.thermalLimits.maxCpuTempC;
  const throttleCpuTemp = profile.thermalLimits.throttleCpuTempC;
  const maxNvmeTemp = profile.thermalLimits.maxNvmeTempC;
  const maxLanUtil = profile.maxLanUtilizationPct ?? 85;
  const lanUtil = host.lanUtilizationPct ?? 0;

  let criticalShutdown = false;
  let thermalThrottled = false;
  let powerConstrained = false;
  let lanSaturated = false;

  if (upsState === 'battery_critical_shutdown') {
    criticalShutdown = true;
    powerConstrained = true;
    warnings.push('UPS en batería crítica: forzando modo local seguro y checkpoint.');
  } else if (upsState === 'on_battery') {
    powerConstrained = true;
    warnings.push('UPS en batería: reduciendo offload remoto no esencial.');
  } else if (upsState === 'avr_trim_boost') {
    warnings.push('UPS AVR activo (trim/boost): estabilizando voltaje de entrada.');
  }

  if (cpuTempC >= throttleCpuTemp) {
    thermalThrottled = true;
    warnings.push(
      `CPU en throttling térmico (${cpuTempC}°C >= ${throttleCpuTemp}°C): priorizar offload si el enlace es sano.`,
    );
  } else if (cpuTempC >= maxCpuTemp) {
    warnings.push(`CPU cerca del límite térmico (${cpuTempC}°C / ${maxCpuTemp}°C).`);
  }

  if (nvmeTempC >= maxNvmeTemp) {
    warnings.push(`NVMe caliente (${nvmeTempC}°C >= ${maxNvmeTemp}°C).`);
  }

  if (!host.nvmeCacheHealthy || host.trimHealthy === false) {
    warnings.push('Caché NVMe o estado TRIM degradado: validar persistencia local.');
  }

  if (
    typeof host.psuDrawWatts === 'number' &&
    typeof host.psuCapacityWatts === 'number' &&
    host.psuCapacityWatts > 0 &&
    host.psuDrawWatts / host.psuCapacityWatts >= 0.85
  ) {
    powerConstrained = true;
    warnings.push(
      `Consumo PSU elevado (${host.psuDrawWatts}W / ${host.psuCapacityWatts}W).`,
    );
  }

  if (typeof host.rail12vStabilityPct === 'number' && host.rail12vStabilityPct < 98.5) {
    powerConstrained = true;
    warnings.push(`Riel +12V inestable (${host.rail12vStabilityPct.toFixed(1)}%).`);
  }

  if (lanUtil > maxLanUtil) {
    lanSaturated = true;
    warnings.push(
      `LAN congestionada (${lanUtil}% > ${maxLanUtil}%): aplicando prioridad QoS realtime.`,
    );
  }

  return {
    ok: !criticalShutdown && !thermalThrottled && warnings.length === 0,
    criticalShutdown,
    thermalThrottled,
    powerConstrained,
    lanSaturated,
    warnings,
  };
}

function classifySample(sample: LinkSample, thresholds: LinkThresholds): { status: LinkStatus; reason: string } {
  if (!sample.ok || thresholds.maxRttMs <= 0) {
    return {
      status: 'offline',
      reason: thresholds.maxRttMs <= 0 ? 'Deshabilitado por perfil' : 'Sin respuesta al ping',
    };
  }
  if (
    sample.rttMs > thresholds.degradeRttMs ||
    sample.jitterMs > thresholds.maxJitterMs * 2 ||
    sample.packetLossPct > thresholds.maxPacketLossPct * 2
  ) {
    return {
      status: 'degraded',
      reason: `Latencia/pérdida fuera de umbral (RTT ${sample.rttMs}ms, pérdida ${sample.packetLossPct}%)`,
    };
  }
  if (
    sample.rttMs > thresholds.maxRttMs ||
    sample.jitterMs > thresholds.maxJitterMs ||
    sample.packetLossPct > thresholds.maxPacketLossPct ||
    (typeof sample.bandwidthMbps === 'number' && sample.bandwidthMbps < thresholds.minBandwidthMbps)
  ) {
    return {
      status: 'degraded',
      reason: `Enlace degradado (RTT ${sample.rttMs}ms, jitter ${sample.jitterMs}ms)`,
    };
  }
  return {
    status: 'healthy',
    reason: `Enlace saludable (RTT ${sample.rttMs}ms)`,
  };
}

export function runLinkDiagnostic(
  telemetry: NodeEndpointsTelemetry,
  profile: HybridProfileConfig,
): LinkDiagnosticReport {
  const lan = classifySample(telemetry.lan, profile.lanThresholds);
  const cloud = profile.allowCloudFallback
    ? classifySample(telemetry.cloud, profile.cloudThresholds)
    : { status: 'offline' as LinkStatus, reason: 'Cloud deshabilitado por perfil' };

  let recommendedMode: ExecutionMode = 'local';
  for (const candidate of profile.fallbackOrder) {
    if (candidate === 'local') {
      recommendedMode = 'local';
      break;
    }
    if (candidate === 'lan' && lan.status === 'healthy') {
      recommendedMode = 'lan';
      break;
    }
    if (candidate === 'cloud' && cloud.status === 'healthy') {
      recommendedMode = 'cloud';
      break;
    }
  }

  return {
    lanStatus: lan.status,
    cloudStatus: cloud.status,
    lanReason: lan.reason,
    cloudReason: cloud.reason,
    recommendedMode,
  };
}

interface HysteresisTracker {
  consecutiveFailures: number;
  status: LinkStatus;
  degradedSinceMs: number | null;
  healthySinceMs: number | null;
}

export class HybridRoutePolicy {
  private profile: HybridProfileConfig;
  private lastDecision: RouteDecision | null = null;
  private trackers: Record<'lan' | 'cloud', HysteresisTracker> = {
    lan: { consecutiveFailures: 0, status: 'healthy', degradedSinceMs: null, healthySinceMs: null },
    cloud: { consecutiveFailures: 0, status: 'healthy', degradedSinceMs: null, healthySinceMs: null },
  };

  constructor(profile: HybridProfileConfig) {
    this.profile = profile;
  }

  getProfile(): HybridProfileConfig {
    return this.profile;
  }

  getProfileName() {
    return this.profile.name;
  }

  getLastDecision(): RouteDecision | null {
    return this.lastDecision;
  }

  recordLinkOutcome(target: 'lan' | 'cloud', ok: boolean, rttMs?: number): void {
    const tracker = this.trackers[target];
    const now = Date.now();
    const thresholds = target === 'lan' ? this.profile.lanThresholds : this.profile.cloudThresholds;
    const isSlow = typeof rttMs === 'number' && thresholds.degradeRttMs > 0 && rttMs > thresholds.degradeRttMs;

    if (!ok || isSlow) {
      tracker.consecutiveFailures += 1;
      tracker.healthySinceMs = null;
      if (!ok) {
        tracker.status = 'offline';
        tracker.degradedSinceMs = tracker.degradedSinceMs ?? now;
      } else if (tracker.consecutiveFailures >= this.profile.hysteresis.consecutiveFailuresToDegrade) {
        tracker.status = 'degraded';
        tracker.degradedSinceMs = tracker.degradedSinceMs ?? now;
      }
      return;
    }

    tracker.consecutiveFailures = 0;
    if (tracker.status === 'healthy') {
      return;
    }
    if (tracker.healthySinceMs === null) {
      tracker.healthySinceMs = now;
    }
    if (now - tracker.healthySinceMs >= this.profile.hysteresis.stableRecoveryWindowMs) {
      tracker.status = 'healthy';
      tracker.degradedSinceMs = null;
    }
  }

  getLinkStatus(target: 'lan' | 'cloud', sample: LinkSample): LinkStatus {
    const thresholds = target === 'lan' ? this.profile.lanThresholds : this.profile.cloudThresholds;
    const raw = classifySample(sample, thresholds).status;
    const tracker = this.trackers[target];

    if (raw === 'offline') {
      tracker.status = 'offline';
      tracker.healthySinceMs = null;
      return 'offline';
    }
    if (raw === 'degraded') {
      tracker.consecutiveFailures += 1;
      tracker.healthySinceMs = null;
      if (tracker.consecutiveFailures >= this.profile.hysteresis.consecutiveFailuresToDegrade) {
        tracker.status = 'degraded';
        tracker.degradedSinceMs = tracker.degradedSinceMs ?? Date.now();
      }
      return tracker.status;
    }

    // Healthy sample: apply anti-flapping recovery window if recovering from degradation
    if (tracker.status !== 'healthy') {
      const now = Date.now();
      if (tracker.status === 'offline') {
        // Immediate promotion from offline when probe confirms connectivity, unless recovering from flap
        tracker.status = 'healthy';
        tracker.consecutiveFailures = 0;
        tracker.degradedSinceMs = null;
        tracker.healthySinceMs = now;
        return 'healthy';
      }
      if (tracker.healthySinceMs === null) {
        tracker.healthySinceMs = now;
      }
      if (now - tracker.healthySinceMs >= this.profile.hysteresis.stableRecoveryWindowMs) {
        tracker.status = 'healthy';
        tracker.consecutiveFailures = 0;
        tracker.degradedSinceMs = null;
      }
      return tracker.status;
    }

    tracker.consecutiveFailures = 0;
    return 'healthy';
  }

  decideRoute(
    telemetry: NodeEndpointsTelemetry,
    hostState: LocalHostRuntimeState,
    context: RouteContext = {},
  ): RouteDecision {
    const now = Date.now();
    const effectiveHost: LocalHostRuntimeState = context.upsState
      ? { ...hostState, upsState: context.upsState }
      : hostState;

    const hardwareGuard = evaluateHardwareGuard(effectiveHost, this.profile);
    const lanStatus = this.getLinkStatus('lan', telemetry.lan);
    const cloudStatus = this.profile.allowCloudFallback
      ? this.getLinkStatus('cloud', telemetry.cloud)
      : 'offline';

    const qosPriority: QosPriority =
      context.workload === 'bulk_sync' || context.isBulkSync
        ? 'bulk'
        : context.workload === 'realtime_sync'
          ? 'realtime'
          : 'high';

    const canUseLan = lanStatus === 'healthy' && !hardwareGuard.lanSaturated;
    const canUseCloud = this.profile.allowCloudFallback && cloudStatus === 'healthy';

    // 1. Critical UPS shutdown always locks to local safe mode
    if (hardwareGuard.criticalShutdown) {
      const decision: RouteDecision = {
        mode: 'local',
        reason: 'Batería crítica de UPS: bloqueando offload remoto y activando modo local seguro.',
        fallbackChain: ['local'],
        qosPriority,
        hardwareGuard,
        degraded: true,
        timestampMs: now,
      };
      this.lastDecision = decision;
      return decision;
    }

    // 2. Graphics-heavy rendering always stays local (FreeSync / 144Hz zero jitter)
    if (context.graphicsHeavy || context.workload === 'graphics_heavy') {
      const decision: RouteDecision = {
        mode: 'local',
        reason: 'Carga graphics-heavy retenida en local para proteger FreeSync 144Hz sin latencia de red.',
        fallbackChain: ['local'],
        qosPriority: 'realtime',
        hardwareGuard,
        degraded: false,
        timestampMs: now,
      };
      this.lastDecision = decision;
      return decision;
    }

    // 3. Offline local profile or remote offload disabled
    if (!this.profile.allowRemoteOffload) {
      const decision: RouteDecision = {
        mode: 'local',
        reason: `Perfil "${this.profile.name}" restringido a ejecución estrictamente local.`,
        fallbackChain: ['local'],
        qosPriority,
        hardwareGuard,
        degraded: false,
        timestampMs: now,
      };
      this.lastDecision = decision;
      return decision;
    }

    // 4. Bulk sync deferral when LAN is saturated: avoid starving realtime traffic
    if (qosPriority === 'bulk' && hardwareGuard.lanSaturated) {
      const mode: ExecutionMode = canUseCloud ? 'cloud' : 'local';
      const decision: RouteDecision = {
        mode,
        reason:
          mode === 'cloud'
            ? 'LAN saturada: desviando bulk-sync a Cloud para proteger tráfico realtime.'
            : 'LAN saturada: reteniendo bulk-sync en Outbox local hasta liberar ancho de banda.',
        fallbackChain: mode === 'cloud' ? ['cloud', 'local'] : ['local'],
        qosPriority: 'bulk',
        hardwareGuard,
        degraded: true,
        timestampMs: now,
      };
      this.lastDecision = decision;
      return decision;
    }

    // 5. Thermal throttle or high local CPU offload (only when not on battery critical)
    const shouldOffloadCpu =
      hardwareGuard.thermalThrottled ||
      effectiveHost.cpuLoadPct >= this.profile.localOffloadCpuThresholdPct;

    if (
      (shouldOffloadCpu || context.requiresHeavyCompute) &&
      !hardwareGuard.powerConstrained &&
      this.profile.preferLocalWhenHealthy
    ) {
      if (canUseLan) {
        const decision: RouteDecision = {
          mode: 'lan',
          reason: hardwareGuard.thermalThrottled
            ? 'Offload a LAN por throttling térmico de CPU local.'
            : `Offload a LAN por carga CPU (${effectiveHost.cpuLoadPct}% >= ${this.profile.localOffloadCpuThresholdPct}%) o cómputo pesado.`,
          fallbackChain: canUseCloud ? ['lan', 'cloud', 'local'] : ['lan', 'local'],
          qosPriority,
          hardwareGuard,
          degraded: hardwareGuard.thermalThrottled,
          timestampMs: now,
        };
        this.lastDecision = decision;
        return decision;
      }
      if (canUseCloud) {
        const decision: RouteDecision = {
          mode: 'cloud',
          reason: 'LAN no disponible; aplicando offload de cómputo a Cloud.',
          fallbackChain: ['cloud', 'local'],
          qosPriority,
          hardwareGuard,
          degraded: lanStatus !== 'healthy',
          timestampMs: now,
        };
        this.lastDecision = decision;
        return decision;
      }
    }

    // 6. On battery: prefer local if healthy unless preferredMode strictly requires remote and local overloaded
    if (effectiveHost.upsState === 'on_battery') {
      const decision: RouteDecision = {
        mode: 'local',
        reason: 'UPS en batería: priorizando ejecución local de bajo consumo y preservando Outbox.',
        fallbackChain: canUseLan ? ['local', 'lan'] : ['local'],
        qosPriority,
        hardwareGuard,
        degraded: true,
        timestampMs: now,
      };
      this.lastDecision = decision;
      return decision;
    }

    // 7. Standard profile fallback order evaluation
    const availableChain: ExecutionMode[] = [];
    for (const candidate of this.profile.fallbackOrder) {
      if (candidate === 'local') {
        availableChain.push('local');
      } else if (candidate === 'lan' && (canUseLan || (lanStatus === 'degraded' && !hardwareGuard.lanSaturated))) {
        if (canUseLan) availableChain.push('lan');
      } else if (candidate === 'cloud' && canUseCloud) {
        availableChain.push('cloud');
      }
    }
    if (!availableChain.includes('local')) {
      availableChain.push('local');
    }

    const chosen = availableChain[0] ?? 'local';
    const degraded = chosen !== this.profile.preferredMode;
    const reason =
      chosen === this.profile.preferredMode
        ? `Ruta óptima "${chosen}" activa según perfil "${this.profile.name}".`
        : `Fallback automático a "${chosen}" (preferido "${this.profile.preferredMode}", LAN=${lanStatus}, Cloud=${cloudStatus}).`;

    const decision: RouteDecision = {
      mode: chosen,
      reason,
      fallbackChain: availableChain,
      qosPriority,
      hardwareGuard,
      degraded,
      timestampMs: now,
    };
    this.lastDecision = decision;
    return decision;
  }
}

export function decideRoute(
  profile: HybridProfileConfig,
  telemetry: NodeEndpointsTelemetry,
  hostState: LocalHostRuntimeState,
  context: RouteContext = {},
): RouteDecision {
  return new HybridRoutePolicy(profile).decideRoute(telemetry, hostState, context);
}

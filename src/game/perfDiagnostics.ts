import type { GraphicsQualityMode } from './types';

let _cachedLowPowerDevice: boolean | null = null;

/**
 * Detects mobile/touch devices or constrained hardware (<=4 logical cores / <=4GB RAM)
 * so we cap canvas DPR cleanly without thermal throttling while honoring user graphics settings.
 */
export function isMobileOrLowPowerDevice(): boolean {
  if (_cachedLowPowerDevice !== null) return _cachedLowPowerDevice;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    _cachedLowPowerDevice = false;
    return false;
  }
  const ua = navigator.userAgent || '';
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const lowCores =
    typeof navigator.hardwareConcurrency === 'number' &&
    navigator.hardwareConcurrency > 0 &&
    navigator.hardwareConcurrency <= 4;
  const navMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const lowMem = typeof navMem === 'number' && navMem > 0 && navMem <= 4;
  _cachedLowPowerDevice = mobileUa || coarsePointer || lowCores || lowMem;
  return _cachedLowPowerDevice;
}

export function getCappedCanvasDpr(
  width: number,
  height: number,
  quality: GraphicsQualityMode,
  turboMode: boolean
): { dpr: number; backingW: number; backingH: number } {
  const nativeDpr = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  const cap = turboMode
    ? 0.95
    : quality === 'bajo'
      ? 1
      : quality === 'medio'
        ? 1.5
        : 2;
  const dpr = Math.max(0.75, Math.min(nativeDpr, cap));
  return {
    dpr,
    backingW: Math.max(1, Math.round(width * dpr)),
    backingH: Math.max(1, Math.round(height * dpr)),
  };
}

export type AdaptivePerfLevel = 0 | 1 | 2 | 3;

export interface AdaptivePerfProfile {
  level: AdaptivePerfLevel;
  label: 'Normal' | 'Ajuste Suave' | 'Alivio Combate' | 'Máxima Fluidez';
  autoAdaptEnabled: boolean;
  shadowEnabled: boolean;
  bloomEnabled: boolean;
  secondaryParticlesEnabled: boolean;
  obsRingsEnabled: boolean;
  maxPops: number;
  maxSlashes: number;
  maxExplosions: number;
  maxSplashes: number;
  maxLightEmitters: number;
  lightmapDivider: number;
  minimapStride: number;
  secondaryAnimStep: number;
  weatherDensityScale: number;
  workerIntervalMs: number;
  botTickStride: number;
}

const ADAPTIVE_PROFILES: ReadonlyArray<Omit<AdaptivePerfProfile, 'autoAdaptEnabled'>> = [
  {
    level: 0,
    label: 'Normal',
    shadowEnabled: true,
    bloomEnabled: true,
    secondaryParticlesEnabled: true,
    obsRingsEnabled: true,
    maxPops: 14,
    maxSlashes: 16,
    maxExplosions: 14,
    maxSplashes: 18,
    maxLightEmitters: 44,
    lightmapDivider: 6,
    minimapStride: 1,
    secondaryAnimStep: 1,
    weatherDensityScale: 1,
    workerIntervalMs: 150,
    botTickStride: 1,
  },
  {
    level: 1,
    label: 'Ajuste Suave',
    shadowEnabled: true,
    bloomEnabled: true,
    secondaryParticlesEnabled: true,
    obsRingsEnabled: true,
    maxPops: 11,
    maxSlashes: 11,
    maxExplosions: 10,
    maxSplashes: 10,
    maxLightEmitters: 28,
    lightmapDivider: 7,
    minimapStride: 2,
    secondaryAnimStep: 1,
    weatherDensityScale: 0.65,
    workerIntervalMs: 220,
    botTickStride: 1,
  },
  {
    level: 2,
    label: 'Alivio Combate',
    shadowEnabled: false,
    bloomEnabled: false,
    secondaryParticlesEnabled: false,
    obsRingsEnabled: false,
    maxPops: 8,
    maxSlashes: 8,
    maxExplosions: 7,
    maxSplashes: 5,
    maxLightEmitters: 18,
    lightmapDivider: 8,
    minimapStride: 3,
    secondaryAnimStep: 2,
    weatherDensityScale: 0.4,
    workerIntervalMs: 320,
    botTickStride: 2,
  },
  {
    level: 3,
    label: 'Máxima Fluidez',
    shadowEnabled: false,
    bloomEnabled: false,
    secondaryParticlesEnabled: false,
    obsRingsEnabled: false,
    maxPops: 6,
    maxSlashes: 5,
    maxExplosions: 5,
    maxSplashes: 0,
    maxLightEmitters: 12,
    lightmapDivider: 10,
    minimapStride: 4,
    secondaryAnimStep: 3,
    weatherDensityScale: 0.25,
    workerIntervalMs: 420,
    botTickStride: 3,
  },
];

export function getAdaptivePerfProfile(
  level: AdaptivePerfLevel,
  autoAdaptEnabled = true
): AdaptivePerfProfile {
  const base = ADAPTIVE_PROFILES[level] || ADAPTIVE_PROFILES[0];
  return {
    ...base,
    autoAdaptEnabled,
  };
}

export interface PerfSnapshot {
  fps: number;
  realFps: number;
  avgFrameMs: number;
  worstFrameMs: number;
  frameIntervalMs: number;
  baselineRealFps: number;
  baselineFrameMs: number;
  fpsGainPct: number;
  frameTimeDeltaMs: number;
  enemiesCount: number;
  projectilesCount: number;
  botShipsCount: number;
  islandsCount: number;
  tierLabel: 'Óptimo' | 'Estable' | 'Ajustado' | 'Pesado';
  adaptiveLevel: AdaptivePerfLevel;
  adaptiveLabel: 'Normal' | 'Ajuste Suave' | 'Alivio Combate' | 'Máxima Fluidez';
  autoAdaptEnabled: boolean;
}

/**
 * Zero-allocation circular frame-time sampler with smooth hysteresis adaptive degradation
 * for combat bursts, Government waves, and background screen recording.
 */
export class LightweightPerfTracker {
  private samples = new Float64Array(48);
  private rafDeltas = new Float64Array(48);
  private index = 0;
  private filled = 0;
  private totalSamplesRecorded = 0;
  private lastSnapshotAt = 0;
  private baselineFrameMs: number | null = null;
  private baselineRealFps: number | null = null;

  private adaptiveLevel: AdaptivePerfLevel = 0;
  private autoAdaptEnabled = true;
  private downgradeStreak = 0;
  private upgradeStreak = 0;

  private cachedSnapshot: PerfSnapshot = {
    fps: 60,
    realFps: 60,
    avgFrameMs: 16.7,
    worstFrameMs: 16.7,
    frameIntervalMs: 16.7,
    baselineRealFps: 60,
    baselineFrameMs: 16.7,
    fpsGainPct: 0,
    frameTimeDeltaMs: 0,
    enemiesCount: 0,
    projectilesCount: 0,
    botShipsCount: 0,
    islandsCount: 0,
    tierLabel: 'Óptimo',
    adaptiveLevel: 0,
    adaptiveLabel: 'Normal',
    autoAdaptEnabled: true,
  };

  setAutoAdaptEnabled(enabled: boolean): void {
    this.autoAdaptEnabled = enabled;
    if (!enabled) {
      this.adaptiveLevel = 0;
      this.downgradeStreak = 0;
      this.upgradeStreak = 0;
    }
    this.cachedSnapshot = {
      ...this.cachedSnapshot,
      adaptiveLevel: this.adaptiveLevel,
      adaptiveLabel: ADAPTIVE_PROFILES[this.adaptiveLevel].label,
      autoAdaptEnabled: this.autoAdaptEnabled,
    };
  }

  isAutoAdaptEnabled(): boolean {
    return this.autoAdaptEnabled;
  }

  getAdaptiveLevel(): AdaptivePerfLevel {
    return this.adaptiveLevel;
  }

  getEffectiveProfile(turboMode: boolean): AdaptivePerfProfile {
    const baseLevel = this.autoAdaptEnabled ? this.adaptiveLevel : 0;
    const effLevel = (turboMode && baseLevel < 2 ? 2 : baseLevel) as AdaptivePerfLevel;
    return getAdaptivePerfProfile(effLevel, this.autoAdaptEnabled);
  }

  recordSample(frameMs: number, rafDeltaMs?: number): void {
    const clamped = Number.isFinite(frameMs) ? Math.max(0.5, Math.min(250, frameMs)) : 16.7;
    const clampedRaf =
      typeof rafDeltaMs === 'number' && Number.isFinite(rafDeltaMs)
        ? Math.max(4, Math.min(250, rafDeltaMs))
        : Math.max(16.7, clamped);
    this.samples[this.index] = clamped;
    this.rafDeltas[this.index] = clampedRaf;
    this.index = (this.index + 1) % this.samples.length;
    if (this.filled < this.samples.length) this.filled += 1;
    this.totalSamplesRecorded += 1;

    // Capture initial baseline once the first short window stabilizes
    if (this.baselineFrameMs === null && this.totalSamplesRecorded >= 16) {
      let sumCpu = 0;
      let sumRaf = 0;
      for (let i = 0; i < this.filled; i++) {
        sumCpu += this.samples[i];
        sumRaf += this.rafDeltas[i];
      }
      this.baselineFrameMs = sumCpu / this.filled;
      this.baselineRealFps = Math.max(1, Math.min(240, 1000 / Math.max(4, sumRaf / this.filled)));
    }
  }

  captureBaseline(): void {
    if (this.filled === 0) return;
    let sumCpu = 0;
    let sumRaf = 0;
    for (let i = 0; i < this.filled; i++) {
      sumCpu += this.samples[i];
      sumRaf += this.rafDeltas[i];
    }
    this.baselineFrameMs = sumCpu / this.filled;
    this.baselineRealFps = Math.max(1, Math.min(240, 1000 / Math.max(4, sumRaf / this.filled)));
  }

  sampleIfDue(counts: {
    enemiesCount: number;
    projectilesCount: number;
    botShipsCount: number;
    islandsCount: number;
  }): PerfSnapshot | null {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastSnapshotAt < 500) return null;
    this.lastSnapshotAt = now;

    if (this.filled === 0) return this.cachedSnapshot;
    let sumCpu = 0;
    let sumRaf = 0;
    let worst = 0;
    for (let i = 0; i < this.filled; i++) {
      const cpu = this.samples[i];
      const raf = this.rafDeltas[i];
      sumCpu += cpu;
      sumRaf += raf;
      if (cpu > worst) worst = cpu;
    }

    const avgMs = sumCpu / this.filled;
    const avgRafMs = sumRaf / this.filled;
    const realFps = Math.max(1, Math.min(240, Math.round(1000 / Math.max(4, avgRafMs))));
    const fps = Math.max(1, Math.min(240, Math.round(1000 / Math.max(1, avgMs))));
    const baseFrameMs = this.baselineFrameMs ?? avgMs;
    const baseFps = this.baselineRealFps ?? realFps;
    const fpsGainPct = baseFps > 0 ? Number((((realFps - baseFps) / baseFps) * 100).toFixed(1)) : 0;
    const frameTimeDeltaMs = Number((avgMs - baseFrameMs).toFixed(1));

    // Smooth progressive hysteresis adaptation (steps 1 level at a time, never jolting)
    if (this.autoAdaptEnabled && this.filled >= 12) {
      const targetDown: AdaptivePerfLevel =
        realFps < 20 || avgMs >= 44
          ? 3
          : realFps < 26 || avgMs >= 34
            ? 2
            : realFps < 33 || avgMs >= 26
              ? 1
              : 0;

      if (targetDown > this.adaptiveLevel) {
        this.upgradeStreak = 0;
        this.downgradeStreak += 1;
        if (this.downgradeStreak >= 2) {
          this.adaptiveLevel = Math.min(3, this.adaptiveLevel + 1) as AdaptivePerfLevel;
          this.downgradeStreak = 0;
        }
      } else {
        this.downgradeStreak = 0;
        const canRecoverOne =
          (this.adaptiveLevel === 3 && realFps >= 27 && avgMs < 35) ||
          (this.adaptiveLevel === 2 && realFps >= 33 && avgMs < 28) ||
          (this.adaptiveLevel === 1 && realFps >= 40 && avgMs < 22);
        if (canRecoverOne) {
          this.upgradeStreak += 1;
          const needed = this.adaptiveLevel === 1 ? 5 : 4;
          if (this.upgradeStreak >= needed) {
            this.adaptiveLevel = Math.max(0, this.adaptiveLevel - 1) as AdaptivePerfLevel;
            this.upgradeStreak = 0;
          }
        } else {
          this.upgradeStreak = 0;
        }
      }
    } else if (!this.autoAdaptEnabled) {
      this.adaptiveLevel = 0;
      this.downgradeStreak = 0;
      this.upgradeStreak = 0;
    }

    const tierLabel: PerfSnapshot['tierLabel'] =
      realFps >= 50 ? 'Óptimo' : realFps >= 34 ? 'Estable' : realFps >= 22 ? 'Ajustado' : 'Pesado';

    this.cachedSnapshot = {
      fps,
      realFps,
      avgFrameMs: Number(avgMs.toFixed(1)),
      worstFrameMs: Number(worst.toFixed(1)),
      frameIntervalMs: Number(avgRafMs.toFixed(1)),
      baselineRealFps: Math.round(baseFps),
      baselineFrameMs: Number(baseFrameMs.toFixed(1)),
      fpsGainPct,
      frameTimeDeltaMs,
      enemiesCount: counts.enemiesCount,
      projectilesCount: counts.projectilesCount,
      botShipsCount: counts.botShipsCount,
      islandsCount: counts.islandsCount,
      tierLabel,
      adaptiveLevel: this.adaptiveLevel,
      adaptiveLabel: ADAPTIVE_PROFILES[this.adaptiveLevel].label,
      autoAdaptEnabled: this.autoAdaptEnabled,
    };
    return this.cachedSnapshot;
  }

  getLatest(): PerfSnapshot {
    return this.cachedSnapshot;
  }

  reset(): void {
    this.index = 0;
    this.filled = 0;
    this.totalSamplesRecorded = 0;
    this.lastSnapshotAt = 0;
    this.baselineFrameMs = null;
    this.baselineRealFps = null;
    this.adaptiveLevel = 0;
    this.downgradeStreak = 0;
    this.upgradeStreak = 0;
  }
}

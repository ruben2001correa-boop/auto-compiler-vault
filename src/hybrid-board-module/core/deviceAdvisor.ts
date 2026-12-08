import type { ProfileName, UpsPowerState } from './boardTypes';

export type DetectedDeviceClass =
  | 'desktop-discrete'
  | 'desktop-integrated'
  | 'mobile-touch'
  | 'server-host';

export interface HybridSimulationDefaults {
  profileName: ProfileName;
  lanOnline: boolean;
  cloudOnline: boolean;
  upsState: UpsPowerState;
  cpuLoadPct: number;
  cpuTempC: number;
  lanUtilPct: number;
}

export interface DeviceEnvironmentSignals {
  isTouchOrMobile: boolean;
  hasDiscreteGpu: boolean;
  gpuRenderer: string;
  cpuCores: number;
  deviceMemoryGb: number | null;
}

export interface DeviceProfileRecommendation {
  recommendedProfile: ProfileName;
  deviceClass: DetectedDeviceClass;
  deviceLabel: string;
  reason: string;
  signals: DeviceEnvironmentSignals;
  defaults: HybridSimulationDefaults;
}

const DISCRETE_GPU_PATTERN =
  /\b(nvidia|geforce|rtx|gtx|quadro|titan\s?(?:rtx|v|xp)?|radeon\s+rx|radeon\s+pro|rx\s*\d{3,4}|arc\s+[ab]\d{3})\b/i;

const INTEGRATED_OR_MOBILE_GPU_PATTERN =
  /\b(adreno|mali|powervr|apple\s+(?:gpu|m\d)|intel\s+(?:uhd|hd|iris)|radeon(?:\(tm\))?\s+graphics|radeon\s+\d{3}m|vega|swiftshader|llvmpipe|software\s+rasterizer|basic\s+render)\b/i;

function probeWebGlRenderer(): { renderer: string; hasDiscreteGpu: boolean } {
  if (typeof document === 'undefined') {
    return { renderer: 'Node/Server Host', hasDiscreteGpu: true };
  }

  let canvas: HTMLCanvasElement | null = null;
  try {
    canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const gl =
      (canvas.getContext('webgl2', { powerPreference: 'high-performance' }) as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl', { powerPreference: 'high-performance' }) as WebGLRenderingContext | null);

    if (!gl) {
      return { renderer: 'Canvas 2D / Sin WebGL', hasDiscreteGpu: false };
    }

    let renderer = String(gl.getParameter(gl.RENDERER) || '');
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      const unmasked = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === 'string' && unmasked.trim()) {
        renderer = unmasked.trim();
      }
    }

    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore cleanup errors
    }

    const cleanRenderer = renderer.trim() || 'WebGL Genérico';
    if (INTEGRATED_OR_MOBILE_GPU_PATTERN.test(cleanRenderer)) {
      return { renderer: cleanRenderer, hasDiscreteGpu: false };
    }
    if (DISCRETE_GPU_PATTERN.test(cleanRenderer)) {
      return { renderer: cleanRenderer, hasDiscreteGpu: true };
    }
    return { renderer: cleanRenderer, hasDiscreteGpu: false };
  } catch {
    return { renderer: 'WebGL Restringido', hasDiscreteGpu: false };
  } finally {
    canvas = null;
  }
}

export function collectDeviceSignals(): DeviceEnvironmentSignals {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isTouchOrMobile: false,
      hasDiscreteGpu: true,
      gpuRenderer: 'Node/Server Host',
      cpuCores: 8,
      deviceMemoryGb: 32,
    };
  }

  const ua = navigator.userAgent || '';
  const maxTouch = navigator.maxTouchPoints ?? 0;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const mobileUa = /android|iphone|ipad|ipod|mobile|tablet/i.test(ua);
  const compactViewport = Math.min(window.innerWidth || 1280, window.innerHeight || 720) <= 680;
  const isTouchOrMobile = mobileUa || coarsePointer || (maxTouch > 0 && compactViewport);

  const webgl = probeWebGlRenderer();
  const cpuCores = Math.max(1, navigator.hardwareConcurrency || 4);
  const rawMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const deviceMemoryGb = typeof rawMem === 'number' && Number.isFinite(rawMem) ? rawMem : null;

  // Mobile/touch environments always treat GPU as unified/integrated power-constrained
  const hasDiscreteGpu = !isTouchOrMobile && webgl.hasDiscreteGpu;

  return {
    isTouchOrMobile,
    hasDiscreteGpu,
    gpuRenderer: webgl.renderer,
    cpuCores,
    deviceMemoryGb,
  };
}

export function recommendDeviceConfigFromSignals(
  signals: DeviceEnvironmentSignals,
): DeviceProfileRecommendation {
  if (signals.isTouchOrMobile) {
    return {
      recommendedProfile: 'tier1_integrated_local',
      deviceClass: 'mobile-touch',
      deviceLabel: 'Móvil / Táctil',
      reason:
        'Dispositivo táctil o móvil detectado: tier1_integrated_local reduce carga gráfica y prioriza estabilidad energética y caché ligera.',
      signals,
      defaults: {
        profileName: 'tier1_integrated_local',
        lanOnline: true,
        cloudOnline: true,
        upsState: 'online_stable',
        cpuLoadPct: 28,
        cpuTempC: 48,
        lanUtilPct: 18,
      },
    };
  }

  if (!signals.hasDiscreteGpu) {
    return {
      recommendedProfile: 'tier1_integrated_local',
      deviceClass: 'desktop-integrated',
      deviceLabel: 'PC sin GPU discreta (Integrada)',
      reason: `GPU integrada o sin aceleración discreta detectada (${signals.gpuRenderer}): tier1_integrated_local optimiza memoria UMA y permite offload LAN/Cloud cuando sube la carga.`,
      signals,
      defaults: {
        profileName: 'tier1_integrated_local',
        lanOnline: true,
        cloudOnline: true,
        upsState: 'online_stable',
        cpuLoadPct: 32,
        cpuTempC: 58,
        lanUtilPct: 24,
      },
    };
  }

  return {
    recommendedProfile: 'tier3_discrete_local',
    deviceClass: 'desktop-discrete',
    deviceLabel: 'Desktop GPU Discreta',
    reason: `GPU discreta detectada (${signals.gpuRenderer}): tier3_discrete_local ejecuta render pesado localmente con respaldo LAN/Cloud.`,
    signals,
    defaults: {
      profileName: 'tier3_discrete_local',
      lanOnline: true,
      cloudOnline: true,
      upsState: 'online_stable',
      cpuLoadPct: 34,
      cpuTempC: 64,
      lanUtilPct: 28,
    },
  };
}

export function detectOptimalDeviceConfig(
  overrideSignals?: Partial<DeviceEnvironmentSignals>,
): DeviceProfileRecommendation {
  const detected = collectDeviceSignals();
  const merged: DeviceEnvironmentSignals = {
    ...detected,
    ...overrideSignals,
  };
  return recommendDeviceConfigFromSignals(merged);
}

import {
  Activity,
  CheckCircle2,
  Cpu,
  Database,
  Gauge,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PerfSnapshot } from '../game/perfDiagnostics';
import type { TitanLinkUiStatus } from '../client/titanBridgeClient';
import {
  runVirtualValidationSuite,
  type BoardSnapshot,
  type DeviceProfileRecommendation,
  type ProfileName,
  type RoomAgentCacheStats,
  type RoomAgentCompanyState,
  type RouteDecision,
  type TitanBridgeConfig,
  type TitanPortStatusSnapshot,
  type UpsPowerState,
  type VirtualValidationSuiteResult,
} from '../hybrid-board-module';

const PROFILES: ProfileName[] = [
  'tier3_discrete_local',
  'tier1_integrated_local',
  'lan_fast',
  'cloud_internet',
  'offline_local',
];

interface HybridBoardModalProps {
  open: boolean;
  onClose: () => void;
  backend: string;
  deviceRecommendation: DeviceProfileRecommendation;
  profileName: ProfileName;
  onChangeProfile: (profile: ProfileName) => void;
  turboMode: boolean;
  onToggleTurboMode: () => void;
  autoAdaptEnabled?: boolean;
  onToggleAutoAdapt?: () => void;
  onResetDefaults: () => Promise<void> | void;
  lanOnline: boolean;
  onToggleLan: (next: boolean) => void;
  cloudOnline: boolean;
  onToggleCloud: (next: boolean) => void;
  upsState: UpsPowerState;
  onChangeUpsState: (next: UpsPowerState) => void;
  cpuLoadPct: number;
  onChangeCpuLoadPct: (next: number) => void;
  cpuTempC: number;
  onChangeCpuTempC: (next: number) => void;
  lanUtilPct: number;
  onChangeLanUtilPct: (next: number) => void;
  snapshot: BoardSnapshot | null;
  pendingSync: number;
  perfSnapshot: PerfSnapshot | null;
  onRecalibrateBaseline: () => void;
  titanPortConfig?: TitanBridgeConfig;
  titanPortStatus?: TitanPortStatusSnapshot;
  onChangeTitanPortConfig?: (partial: Partial<TitanBridgeConfig>) => void;
  onConnectTitanPort?: () => Promise<void>;
  onDisconnectTitanPort?: () => Promise<void>;
  onTestTitanExchange?: (kind: 'send' | 'pull') => Promise<void>;
  lastDecision: RouteDecision | null;
  lastOutput: string;
  onRunTitanTask?: () => Promise<void>;
  onCommitGameTick: () => Promise<void>;
  onFlushOutbox: () => Promise<void>;
  titanLinkStatus?: TitanLinkUiStatus;
  titanSyncing?: boolean;
  onProbeAndSyncTitan?: () => Promise<void> | void;
  agentCompany?: RoomAgentCompanyState | null;
  agentCacheStats?: RoomAgentCacheStats | null;
}

export function HybridBoardModal({
  open,
  onClose,
  backend,
  deviceRecommendation,
  profileName,
  onChangeProfile,
  turboMode,
  onToggleTurboMode,
  autoAdaptEnabled = true,
  onToggleAutoAdapt,
  onResetDefaults,
  lanOnline,
  onToggleLan,
  cloudOnline,
  onToggleCloud,
  upsState,
  onChangeUpsState,
  cpuLoadPct,
  onChangeCpuLoadPct,
  cpuTempC,
  onChangeCpuTempC,
  lanUtilPct,
  onChangeLanUtilPct,
  snapshot,
  pendingSync,
  perfSnapshot,
  onRecalibrateBaseline,
  lastDecision,
  lastOutput,
  onCommitGameTick,
  onFlushOutbox,
  titanLinkStatus,
  titanSyncing = false,
  onProbeAndSyncTitan,
  agentCompany,
  agentCacheStats,
}: HybridBoardModalProps) {
  const [suiteResult, setSuiteResult] = useState<VirtualValidationSuiteResult | null>(null);
  const [runningSuite, setRunningSuite] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!resetNotice) return;
    const timer = window.setTimeout(() => setResetNotice(null), 4200);
    return () => window.clearTimeout(timer);
  }, [resetNotice]);

  if (!open) return null;

  const isOptimalProfile = profileName === deviceRecommendation.recommendedProfile;

  const realFps = perfSnapshot?.realFps ?? 60;
  const avgFrameMs = perfSnapshot?.avgFrameMs ?? 16.7;
  const engineCapFps = Math.round(1000 / Math.max(0.5, avgFrameMs));
  const worstFrameMs = perfSnapshot?.worstFrameMs ?? avgFrameMs;
  const baseFps = perfSnapshot?.baselineRealFps ?? realFps;
  const baseFrameMs = perfSnapshot?.baselineFrameMs ?? avgFrameMs;
  const fpsGainPct = perfSnapshot?.fpsGainPct ?? 0;
  const frameDeltaMs = perfSnapshot?.frameTimeDeltaMs ?? 0;

  const cacheHitRate = snapshot?.cacheHitRatePct ?? 0;
  const l1Hits = snapshot?.l1Hits ?? 0;
  const l2Hits = snapshot?.l2Hits ?? 0;
  const cacheMisses = snapshot?.cacheMisses ?? 0;

  const fpsColorClass =
    realFps >= 50 ? 'text-emerald-300' : realFps >= 34 ? 'text-amber-300' : 'text-rose-300';

  const gainColorClass =
    fpsGainPct > 1 || frameDeltaMs < -0.3
      ? 'text-emerald-300'
      : fpsGainPct < -2 || frameDeltaMs > 0.6
        ? 'text-rose-300'
        : 'text-sky-200';

  const handleRunSuite = async () => {
    setRunningSuite(true);
    try {
      const res = await runVirtualValidationSuite();
      setSuiteResult(res);
    } finally {
      setRunningSuite(false);
    }
  };

  const handleResetAllDefaults = async () => {
    setSuiteResult(null);
    await onResetDefaults();
    setResetNotice(
      `Ajustes predeterminados restablecidos (${deviceRecommendation.recommendedProfile} · ${deviceRecommendation.deviceLabel}).`,
    );
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-[#030b14]/95 flex items-center justify-center p-2 sm:p-4 safe-p-all"
    >
      <div className="w-full max-w-4xl max-h-[92dvh] rounded-2xl bg-[#071625] border border-[#2b5276] shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 bg-[#0b1f33] border-b border-[#204464] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
              <Cpu className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-extrabold tracking-tight text-slate-100 truncate">
                Hybrid Board Runtime · One Pice
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Persistencia <code className="text-emerald-400">{backend}</code> · Recomendado:{' '}
                <span className="text-cyan-300 font-semibold">{deviceRecommendation.recommendedProfile}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={profileName}
              onChange={(e) => onChangeProfile(e.target.value as ProfileName)}
              aria-label="Perfil híbrido"
              className="bg-[#081523] border border-[#2a5174] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-100"
            >
              {PROFILES.map((p) => (
                <option key={p} value={p}>
                  {p === deviceRecommendation.recommendedProfile ? `${p} (Óptimo)` : p}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleResetAllDefaults()}
              className="bg-[#122e47] hover:bg-[#193e5e] border border-[#2b5780] text-cyan-200 px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              title="Volver al perfil óptimo y valores base del dispositivo"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Restablecer predeterminados</span>
              <span className="sm:hidden">Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[34px] min-h-[34px] rounded-xl bg-[#112c44] hover:bg-[#1a4163] text-slate-200 flex items-center justify-center cursor-pointer"
              aria-label="Cerrar Hybrid Board"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Fixed Live Telemetry Metrics Bar (Always Visible at Top of Body) */}
        <div className="shrink-0 bg-[#05111d] border-b border-[#1d3f5e] px-3 sm:px-4 py-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            {/* 1. Real FPS, Frame Time & Engine Capacity */}
            <div className="rounded-xl bg-[#0a1d30] border border-[#1d4060] px-2.5 py-2 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide">
                  <Gauge className="w-3 h-3 text-emerald-400" />
                  FPS &amp; Frame Time
                </span>
                <span className="text-[10px] text-cyan-300 font-semibold">
                  {perfSnapshot?.tierLabel ?? 'Óptimo'}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <strong className={`font-mono-num text-sm sm:text-base font-extrabold ${fpsColorClass}`}>
                  {realFps} FPS
                </strong>
                <span className="font-mono-num text-[11px] text-slate-200">
                  {avgFrameMs.toFixed(1)} ms{' '}
                  <span className="text-slate-400 text-[10px]">(p.{worstFrameMs.toFixed(0)})</span>
                </span>
              </div>
              <div className="text-[9px] text-emerald-200/80 font-mono-num truncate">
                Capacidad motor: {engineCapFps} FPS (1000/ms)
              </div>
            </div>

            {/* 2. Performance Gain vs Base */}
            <div className="rounded-xl bg-[#0a1d30] border border-[#1d4060] px-2.5 py-2 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide">
                  <TrendingUp className="w-3 h-3 text-sky-400" />
                  Mejora vs Base
                </span>
                <button
                  type="button"
                  onClick={onRecalibrateBaseline}
                  className="text-[10px] text-sky-300 hover:text-sky-200 underline cursor-pointer"
                  title="Fijar promedio actual como línea base"
                >
                  Calibrar
                </button>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <strong className={`font-mono-num text-xs sm:text-sm font-extrabold ${gainColorClass}`}>
                  {fpsGainPct >= 0 ? '+' : ''}
                  {fpsGainPct.toFixed(1)}% FPS
                </strong>
                <span className={`font-mono-num text-[11px] ${gainColorClass}`}>
                  {frameDeltaMs > 0 ? '+' : ''}
                  {frameDeltaMs.toFixed(1)} ms
                </span>
              </div>
              <div className="text-[9px] text-slate-400 truncate">
                Base inicial: {baseFps} FPS · {baseFrameMs.toFixed(1)} ms
              </div>
            </div>

            {/* 3. Cache L1/L2 Hit Rate & Outbox */}
            <div className="rounded-xl bg-[#0a1d30] border border-[#1d4060] px-2.5 py-2 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide">
                  <Database className="w-3 h-3 text-amber-300" />
                  Caché L1/L2
                </span>
                <span className="font-mono-num text-amber-300 font-bold">
                  Outbox: {pendingSync}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <strong className="font-mono-num text-sm sm:text-base font-extrabold text-amber-200">
                  {cacheHitRate.toFixed(1)}% Hit
                </strong>
                <span className="font-mono-num text-[10px] text-slate-300">
                  L1:{l1Hits} · L2:{l2Hits} · M:{cacheMisses}
                </span>
              </div>
            </div>
          </div>

          {/* Modo Turbo / Máximos FPS Toggle Bar inside Live Metrics Strip */}
          <div
            className={`mt-2 rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
              turboMode
                ? 'bg-emerald-950/55 border-emerald-400/70 text-emerald-100 shadow-inner'
                : 'bg-[#091929] border-[#1d3f5e] text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Zap
                className={`w-4 h-4 shrink-0 ${
                  turboMode ? 'text-emerald-300 fill-emerald-300/30' : 'text-amber-300'
                }`}
              />
              <div className="min-w-0">
                <div className="font-bold flex flex-wrap items-center gap-2">
                  <span>Modo Turbo / Máximos FPS</span>
                  {turboMode && (
                    <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/50 text-emerald-200">
                      Activo
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-300 truncate sm:whitespace-normal">
                  {turboMode
                    ? 'Aplicando resolución reducida (DPR 0.85x), efectos simplificados y simulación escalonada para priorizar fluidez y menor tiempo de cuadro (ms).'
                    : 'Activa DPR 0.85x, render ligero y simulación escalonada para reducir tiempo de cuadro (ms) y maximizar FPS.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleTurboMode}
              aria-pressed={turboMode}
              className={`px-3 py-1.5 rounded-lg font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0 border ${
                turboMode
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300 shadow-md'
                  : 'bg-[#122e47] hover:bg-[#194063] text-amber-200 border-[#2e5d88]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{turboMode ? 'Modo Turbo: ON' : 'Modo Turbo: OFF'}</span>
            </button>
          </div>

          {/* Progressive Combat & Recording Auto-Adjust Bar */}
          {onToggleAutoAdapt && (
            <div className="mt-2 rounded-xl border border-[#1d3f5e] bg-[#071625] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex-1">
                <div className="font-bold flex flex-wrap items-center gap-2 text-slate-100">
                  <span>Auto-ajuste progresivo (Combate / Oleadas / Grabación)</span>
                  <span
                    className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded border ${
                      (perfSnapshot?.adaptiveLevel ?? 0) > 0
                        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                        : 'bg-slate-800/70 border-slate-600/50 text-slate-300'
                    }`}
                  >
                    {perfSnapshot?.adaptiveLabel ?? 'Normal'}
                    {(perfSnapshot?.adaptiveLevel ?? 0) > 0 ? ` · N${perfSnapshot?.adaptiveLevel}` : ''}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate sm:whitespace-normal">
                  {autoAdaptEnabled
                    ? 'Sin saltos bruscos ni cambiar tu preset gráfico guardado: reduce partículas, pops, sombras, minimapa e IA secundaria en picos de carga.'
                    : 'Desactivado: mantiene todos los efectos de combate y frecuencia al 100% aunque bajen los FPS.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleAutoAdapt}
                aria-pressed={autoAdaptEnabled}
                className={`px-3 py-1.5 rounded-lg font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0 border ${
                  autoAdaptEnabled
                    ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 border-cyan-300'
                    : 'bg-[#122e47] hover:bg-[#194063] text-slate-200 border-[#2e5d88]'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>{autoAdaptEnabled ? 'Auto-ajuste: ON' : 'Auto-ajuste: OFF'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto deck-scroll p-3.5 sm:p-4 space-y-3.5">
          {/* Reset Confirmation Visual Toast */}
          {resetNotice && (
            <div
              role="status"
              className="rounded-xl bg-cyan-950/55 border border-cyan-400/50 px-3 py-2 text-xs text-cyan-200 flex items-center justify-between gap-2"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-cyan-300 shrink-0" />
                {resetNotice}
              </span>
              <button
                type="button"
                onClick={() => setResetNotice(null)}
                className="text-[11px] text-cyan-300 hover:text-white underline cursor-pointer shrink-0"
              >
                Ocultar
              </button>
            </div>
          )}

          {/* Device Auto-Detection & Optimal Config Notification Banner */}
          <section
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2.5 ${
              isOptimalProfile
                ? 'bg-emerald-950/35 border-emerald-500/45 text-emerald-100'
                : 'bg-amber-950/35 border-amber-500/45 text-amber-100'
            }`}
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 font-bold">
                <Sparkles
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isOptimalProfile ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                />
                <span>
                  {isOptimalProfile
                    ? `Configuración óptima activa (${deviceRecommendation.deviceLabel})`
                    : `Perfil personalizado (${profileName}) · Recomendado: ${deviceRecommendation.recommendedProfile}`}
                </span>
                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-black/30 border border-white/10 text-slate-200">
                  {deviceRecommendation.signals.gpuRenderer} · {deviceRecommendation.signals.cpuCores} núcleos
                </span>
              </div>
              <p className="text-[11px] text-slate-300">{deviceRecommendation.reason}</p>
            </div>

            {!isOptimalProfile && (
              <button
                type="button"
                onClick={() => onChangeProfile(deviceRecommendation.recommendedProfile)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1.5 rounded-lg font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Aplicar óptimo
              </button>
            )}
          </section>

          {/* Discrete TITAN HTTP-RPC Link Indicator */}
          {titanLinkStatus && (
            <section className="rounded-xl border border-[#1d3f5e] bg-[#081726]/90 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-bold text-[11px] ${
                    titanLinkStatus.connected
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                      : 'bg-slate-800/80 border-slate-600/60 text-slate-300'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      titanLinkStatus.connected ? 'bg-emerald-400' : 'bg-slate-400'
                    }`}
                  />
                  {titanLinkStatus.statusLabel}
                </span>
                <span className="font-mono-num text-[11px] text-slate-300 truncate">
                  {titanLinkStatus.connected
                    ? `${titanLinkStatus.nodeId || titanLinkStatus.route.toUpperCase()}${
                        titanLinkStatus.endpointHost ? ` (${titanLinkStatus.endpointHost})` : ''
                      } · ${titanLinkStatus.latencyMs !== null ? `${titanLinkStatus.latencyMs} ms` : 'activo'}`
                    : titanLinkStatus.configured
                      ? `Respaldo local · ${titanLinkStatus.lastError ? titanLinkStatus.lastError : 'sin enlace HTTP-RPC'}`
                      : 'Respaldo local activo (VITE_TITAN_BRIDGE_URL vacía)'}
                </span>
              </div>
              {onProbeAndSyncTitan && (
                <button
                  type="button"
                  disabled={titanSyncing}
                  onClick={() => void onProbeAndSyncTitan()}
                  className="bg-[#112c44] hover:bg-[#194063] disabled:opacity-50 border border-[#2b5780] text-cyan-200 px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${titanSyncing ? 'animate-spin' : ''}`} />
                  <span>{titanSyncing ? 'Probando...' : 'Probar / Sincronizar'}</span>
                </button>
              )}
            </section>
          )}

          {/* Hybrid Snapshot Telemetry */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#0a1d30] border border-[#1d3f5e] rounded-xl p-3 text-xs">
            <div>
              <span className="text-slate-400 block text-[10px]">Modo Activo</span>
              <strong className="text-emerald-400 uppercase font-mono-num text-sm">
                {snapshot?.activeMode ?? '...'}
              </strong>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">LAN / Cloud</span>
              <span className="font-semibold text-sky-200">
                {snapshot?.lanStatus ?? '-'} / {snapshot?.cloudStatus ?? '-'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">L1 Entradas / Bytes</span>
              <strong className="font-mono-num text-cyan-200 text-xs">
                {snapshot?.l1Entries ?? 0} · {Math.round((snapshot?.l1Bytes ?? 0) / 1024)} KB
              </strong>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">Circuit Breaker</span>
              <span className="font-mono-num text-slate-200 uppercase">
                {snapshot?.circuitState ?? 'closed'}
              </span>
            </div>
          </section>

          {/* Compañía de Agentes (Agente Madre -> Sub-Agentes) + Caché Compartida Priorizada */}
          {agentCompany && (
            <section className="bg-[#071828] border border-cyan-500/35 rounded-xl p-3.5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 uppercase">
                    Agente Madre
                  </span>
                  <strong className="text-cyan-100 truncate">
                    {agentCompany.motherAgentId
                      ? `${agentCompany.motherNodeName} (${agentCompany.motherAgentId})`
                      : 'En espera'}
                  </strong>
                  <span className="text-[11px] text-slate-400">
                    · {agentCompany.roomId ? `Sala ${agentCompany.roomId}` : 'Modo Local'} ·{' '}
                    {agentCompany.connectedNodes.length || 1} nodo(s)
                    {agentCompany.reassignmentCount > 0
                      ? ` · ${agentCompany.reassignmentCount} reasignación(es)`
                      : ''}
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-amber-200 bg-amber-500/15 border border-amber-400/35 px-2 py-0.5 rounded">
                  Prioridad: {agentCompany.prioritizedFocus}
                </span>
              </div>

              {agentCacheStats && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-[#0a2035] border border-[#1a4164] rounded-lg px-2.5 py-2 text-[11px]">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Recopilado</span>
                    <strong className="font-mono-num text-cyan-200">
                      {agentCacheStats.collectedCount}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Reutilizado (Hits)</span>
                    <strong className="font-mono-num text-emerald-300">
                      {agentCacheStats.reusedCount}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Compartido Sala</span>
                    <strong className="font-mono-num text-sky-300">
                      {agentCacheStats.sharedOutCount}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Alta Prioridad</span>
                    <strong className="font-mono-num text-amber-300">
                      {agentCacheStats.highPriorityCount}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Entradas Activas</span>
                    <strong className="font-mono-num text-slate-100">
                      {agentCacheStats.totalEntries}
                    </strong>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {agentCompany.subAgents.map((sub) => (
                  <div
                    key={sub.domain}
                    className="bg-[#091c2e] border border-[#1b3c5a] rounded-lg p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-100 truncate">{sub.label}</span>
                      <span
                        className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                          sub.priority === 'high'
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            : sub.priority === 'normal'
                              ? 'bg-sky-500/20 border-sky-400/45 text-sky-200'
                              : 'bg-slate-700/40 border-slate-500/40 text-slate-300'
                        }`}
                      >
                        {sub.priority}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 truncate">
                      Coord: <span className="text-cyan-200">{sub.coordinatorNodeName}</span> ·{' '}
                      <span className="text-slate-400">{sub.activeFocus}</span>
                    </div>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {sub.specialists.map((sp) => (
                        <span
                          key={sp.id}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-[#0c2740] border border-[#224c72] text-slate-200 truncate max-w-full"
                        >
                          {sp.specialty} → <span className="text-emerald-300">{sp.assignedNodeName}</span> ({sp.tasksHandled})
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Interactive Controls */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#081827] border border-[#1a3955] rounded-xl p-3.5 text-xs">
            <label className="flex items-center justify-between gap-2 bg-[#0d2438] px-3 py-2 rounded-lg border border-[#204567]">
              <span className="font-semibold text-slate-200">Enlace LAN</span>
              <input
                type="checkbox"
                checked={lanOnline}
                onChange={(e) => onToggleLan(e.target.checked)}
                className="accent-emerald-400 w-4 h-4 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 bg-[#0d2438] px-3 py-2 rounded-lg border border-[#204567]">
              <span className="font-semibold text-slate-200">Enlace Cloud</span>
              <input
                type="checkbox"
                checked={cloudOnline}
                onChange={(e) => onToggleCloud(e.target.checked)}
                className="accent-sky-400 w-4 h-4 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 bg-[#0d2438] px-3 py-2 rounded-lg border border-[#204567]">
              <span className="font-semibold text-slate-200 shrink-0">Estado UPS</span>
              <select
                value={upsState}
                onChange={(e) => onChangeUpsState(e.target.value as UpsPowerState)}
                className="bg-[#071522] border border-[#2a5174] rounded px-2 py-1 text-[11px] text-amber-200 max-w-[160px]"
              >
                <option value="online_stable">online_stable</option>
                <option value="avr_trim_boost">avr_trim_boost</option>
                <option value="on_battery">on_battery</option>
                <option value="battery_critical_shutdown">battery_critical_shutdown</option>
              </select>
            </label>

            <label className="space-y-1 bg-[#0b2033] px-3 py-2 rounded-lg border border-[#193a58]">
              <span className="text-slate-300 flex justify-between font-semibold">
                <span>CPU Load</span>
                <span className="font-mono-num text-sky-300">{cpuLoadPct}%</span>
              </span>
              <input
                type="range"
                min={5}
                max={100}
                value={cpuLoadPct}
                onChange={(e) => onChangeCpuLoadPct(Number(e.target.value))}
                className="w-full accent-sky-400"
              />
            </label>
            <label className="space-y-1 bg-[#0b2033] px-3 py-2 rounded-lg border border-[#193a58]">
              <span className="text-slate-300 flex justify-between font-semibold">
                <span>CPU Temp</span>
                <span className={`font-mono-num ${cpuTempC >= 82 ? 'text-rose-400' : 'text-amber-300'}`}>
                  {cpuTempC}°C
                </span>
              </span>
              <input
                type="range"
                min={35}
                max={95}
                value={cpuTempC}
                onChange={(e) => onChangeCpuTempC(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
            </label>
            <label className="space-y-1 bg-[#0b2033] px-3 py-2 rounded-lg border border-[#193a58]">
              <span className="text-slate-300 flex justify-between font-semibold">
                <span>LAN Utilización</span>
                <span className={`font-mono-num ${lanUtilPct > 85 ? 'text-rose-400' : 'text-emerald-300'}`}>
                  {lanUtilPct}%
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={lanUtilPct}
                onChange={(e) => onChangeLanUtilPct(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </label>
          </section>

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void onCommitGameTick()}
              className="bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Simular Tick + Guardar Estado</span>
            </button>
            <button
              type="button"
              onClick={() => void onFlushOutbox()}
              className="bg-amber-600 hover:bg-amber-500 text-white px-3.5 py-2 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sincronizar Outbox ({pendingSync})</span>
            </button>
            <button
              type="button"
              onClick={onToggleTurboMode}
              aria-pressed={turboMode}
              className={`px-3 py-2 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer border ${
                turboMode
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300'
                  : 'bg-[#112c44] hover:bg-[#193d5d] text-amber-200 border-[#2b5780]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{turboMode ? 'Máximos FPS: ON' : 'Máximos FPS: OFF'}</span>
            </button>
            <button
              type="button"
              disabled={runningSuite}
              onClick={() => void handleRunSuite()}
              className="bg-cyan-700 hover:bg-cyan-600 disabled:opacity-50 text-white px-3.5 py-2 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer ml-auto"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>{runningSuite ? 'Validando V1..V12...' : 'Suite Hardware V1..V12'}</span>
            </button>
          </div>

          {/* Route Decision & Hardware Guard Warnings */}
          <section className="bg-[#081726] border border-[#1d3e5c] rounded-xl p-3.5 space-y-2 text-xs">
            <div className="font-bold text-slate-100">{lastOutput}</div>
            {lastDecision && (
              <p className="text-slate-300">
                Motivo de ruta (<strong className="text-emerald-300 uppercase">{lastDecision.mode}</strong> · QoS{' '}
                <span className="font-mono-num text-sky-300">{lastDecision.qosPriority}</span>):{' '}
                {lastDecision.reason}
              </p>
            )}
            {(lastDecision?.hardwareGuard?.warnings?.length || snapshot?.hardwareGuard?.warnings?.length) ? (
              <div className="pt-1 space-y-1">
                {(lastDecision?.hardwareGuard?.warnings || snapshot?.hardwareGuard?.warnings || []).map(
                  (w, idx) => (
                    <div key={idx} className="flex items-start gap-1.5 text-amber-300">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ),
                )}
              </div>
            ) : null}
          </section>

          {suiteResult && (
            <section className="bg-[#061320] border border-[#1c3e5e] rounded-xl p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between font-bold">
                <span className={suiteResult.allPassed ? 'text-emerald-300' : 'text-rose-300'}>
                  Validación Virtual V1..V12: {suiteResult.passed}/{suiteResult.total} aprobadas
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {suiteResult.results.map((r) => (
                  <div
                    key={r.id}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                      r.ok
                        ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                        : 'bg-rose-950/40 border-rose-500/45 text-rose-200'
                    }`}
                  >
                    <span className="truncate">
                      <b>{r.id}</b> · {r.name}
                    </span>
                    <span className="font-mono-num text-[10px] shrink-0">{r.ok ? 'OK' : 'FAIL'}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

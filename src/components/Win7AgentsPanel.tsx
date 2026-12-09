import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Cpu,
  FileCode2,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  clearWin7AgentsPipelineState,
  loadWin7AgentsPipelineState,
  loadWin7AgentsPipelineStateSync,
} from '../utils/win7PortPersistence';
import {
  createInitialWin7AgentPipelineState,
  rerunSingleWin7Agent,
  runWin7AgentsPipeline,
  WIN7_AGENT_DEFINITIONS,
  WIN7_STAGE_LABELS,
} from '../utils/win7PortAgents';
import type {
  Win7AgentExecutionReport,
  Win7AgentId,
  Win7AgentPipelineState,
  Win7AgentStage,
  Win7AgentStatus,
} from '../types/win7Agents';
import type {
  Win7LargeFileConfig,
  Win7PortAnalysisResult,
  Win7ShimOptions,
} from '../types/win7Port';

interface Win7AgentsPanelProps {
  sourceFile: File | null;
  analysis: Win7PortAnalysisResult | null;
  shimOptions: Win7ShimOptions | null;
  largeFileConfig: Win7LargeFileConfig;
  onLog?: (
    level: 'info' | 'warn' | 'success' | 'error',
    message: string,
    detail?: string
  ) => void;
}

const STAGE_FILTERS: Array<{ id: 'all' | Win7AgentStage; label: string }> = [
  { id: 'all', label: 'Todos (20)' },
  { id: 'reversing', label: 'Ing. Inversa' },
  { id: 'patching', label: 'Parcheo PE' },
  { id: 'runtime', label: 'Runtimes & Red' },
  { id: 'packaging', label: 'Empaquetado' },
  { id: 'qa-sustainment', label: 'QA & Sostenimiento' },
];

function getStatusMeta(status: Win7AgentStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'running':
      return {
        label: 'Ejecutando',
        badgeClass: 'border-[#00E5FF]/50 bg-[#00E5FF]/15 text-[#00E5FF]',
      };
    case 'completed':
      return {
        label: 'Completado',
        badgeClass: 'border-[#A3E635]/45 bg-[#A3E635]/15 text-[#A3E635]',
      };
    case 'warning':
      return {
        label: 'Advertencia',
        badgeClass: 'border-amber-400/50 bg-amber-400/15 text-amber-300',
      };
    case 'error':
      return {
        label: 'Error',
        badgeClass: 'border-rose-500/50 bg-rose-500/15 text-rose-300',
      };
    default:
      return {
        label: 'Pendiente',
        badgeClass: 'border-slate-700 bg-[#090D16] text-slate-400',
      };
  }
}

export function Win7AgentsPanel({
  sourceFile,
  analysis,
  shimOptions,
  largeFileConfig,
  onLog,
}: Win7AgentsPanelProps) {
  const [pipelineState, setPipelineState] = useState<Win7AgentPipelineState>(() => {
    const saved = loadWin7AgentsPipelineStateSync();
    return saved ?? createInitialWin7AgentPipelineState();
  });
  const [isRunningAll, setIsRunningAll] = useState(false);
  const [rerunningId, setRerunningId] = useState<Win7AgentId | null>(null);
  const [stageFilter, setStageFilter] = useState<'all' | Win7AgentStage>('all');
  const [selectedAgentId, setSelectedAgentId] =
    useState<Win7AgentId>('peReverseEngineer');
  const [copiedArtifactPath, setCopiedArtifactPath] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadWin7AgentsPipelineState().then((loaded) => {
      if (!cancelled && loaded) {
        setPipelineState(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleAgents = useMemo(() => {
    return WIN7_AGENT_DEFINITIONS.filter((def) =>
      stageFilter === 'all' ? true : def.stage === stageFilter
    ).map((def) => pipelineState.agentReports[def.id]);
  }, [pipelineState, stageFilter]);

  const selectedReport: Win7AgentExecutionReport =
    pipelineState.agentReports[selectedAgentId] ??
    pipelineState.agentReports.peReverseEngineer;

  const canRunWithLoadedFile = Boolean(sourceFile && analysis && shimOptions);

  const handleRunFullPipeline = async () => {
    if (!sourceFile || !analysis || !shimOptions || isRunningAll) return;

    setIsRunningAll(true);
    onLog?.(
      'info',
      `Iniciando pipeline de 20 agentes Win7 para "${shimOptions.programName}" (${sourceFile.name})...`
    );

    try {
      const finalState = await runWin7AgentsPipeline(
        {
          sourceFile,
          analysis,
          shimOptions,
          largeFileConfig,
        },
        (live) => {
          setPipelineState(live);
        }
      );

      setPipelineState(finalState);
      onLog?.(
        finalState.errorCount > 0
          ? 'error'
          : finalState.warningCount > 0
          ? 'warn'
          : 'success',
        `Pipeline 20 agentes Win7 finalizado (${finalState.overallPercent}% · ${finalState.totalArtifactsGenerated} artefactos, ${finalState.warningCount} avisos, ${finalState.errorCount} errores).`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error ejecutando pipeline de 20 agentes.';
      onLog?.('error', 'Fallo en coordinador maestro Win7', msg);
    } finally {
      setIsRunningAll(false);
    }
  };

  const handleRerunSingleAgent = async (agentId: Win7AgentId) => {
    if (!sourceFile || !analysis || !shimOptions || isRunningAll || rerunningId) return;

    setRerunningId(agentId);
    setSelectedAgentId(agentId);
    try {
      const next = await rerunSingleWin7Agent({
        agentId,
        currentState: pipelineState,
        input: {
          sourceFile,
          analysis,
          shimOptions,
          largeFileConfig,
        },
      });
      setPipelineState(next);
      const rep = next.agentReports[agentId];
      onLog?.(
        rep.status === 'error' ? 'error' : rep.status === 'warning' ? 'warn' : 'success',
        `Agente #${rep.order} (${rep.id}) relanzado: ${rep.summary}`
      );
    } finally {
      setRerunningId(null);
    }
  };

  const handleResetPipeline = async () => {
    if (isRunningAll || rerunningId) return;
    await clearWin7AgentsPipelineState();
    setPipelineState(
      createInitialWin7AgentPipelineState(
        analysis && shimOptions
          ? {
              programName: shimOptions.programName,
              fileName: analysis.fileName,
              fileSizeBytes: analysis.fileSizeBytes,
              portVersion: shimOptions.portVersion,
            }
          : undefined
      )
    );
    onLog?.('info', 'Estado de los 20 agentes de Port Windows 7 reiniciado.');
  };

  const handleCopyArtifact = async (path: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedArtifactPath(path);
      window.setTimeout(() => setCopiedArtifactPath(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const completedOrWarnCount = useMemo(
    () =>
      Object.values(pipelineState.agentReports).filter(
        (r) =>
          r.status === 'completed' || r.status === 'warning' || r.status === 'error'
      ).length,
    [pipelineState]
  );

  return (
    <section
      aria-label="Centro de 20 Agentes Especializados Port Windows 7"
      className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-6"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#00E5FF]">
            <Bot className="h-4 w-4 shrink-0" />
            <span>Orquestación Autónoma Segmento B</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-400">
              20 Agentes Especializados Win10/11 → Win7 SP1
            </span>
          </div>
          <h3 className="font-display text-lg font-semibold text-slate-50">
            Pipeline de 20 Agentes de Porting, Parcheo Binario y Sostenimiento
          </h3>
          <p className="text-xs text-slate-400">
            {canRunWithLoadedFile
              ? `Objetivo activo: ${shimOptions?.programName} (${analysis?.fileName}) · Aislado del Compilador APK.`
              : 'Carga un ejecutable .exe, .dll o paquete .zip arriba para activar los 20 agentes de ingeniería inversa, parcheo PE y sostenimiento.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {pipelineState.status !== 'idle' && (
            <button
              type="button"
              onClick={() => void handleResetPipeline()}
              disabled={isRunningAll || Boolean(rerunningId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reiniciar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleRunFullPipeline()}
            disabled={!canRunWithLoadedFile || isRunningAll || Boolean(rerunningId)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#00E5FF] px-4 py-2 text-xs font-bold text-slate-950 hover:bg-[#5ceeff] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45"
          >
            <Play className="h-3.5 w-3.5" />
            <span>
              {isRunningAll
                ? `Ejecutando (${completedOrWarnCount}/20)...`
                : 'Ejecutar 20 Agentes Win7'}
            </span>
          </button>
        </div>
      </div>

      {/* Overall Progress & Telemetry Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3 space-y-1">
          <span className="text-slate-400 block">Progreso Pipeline</span>
          <strong className="text-sm text-[#00E5FF]">
            {completedOrWarnCount}/20 ({pipelineState.overallPercent}%)
          </strong>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3 space-y-1">
          <span className="text-slate-400 block">Estado Global</span>
          <strong className="text-sm text-slate-100 uppercase">
            {pipelineState.status === 'completed'
              ? 'Completado'
              : pipelineState.status === 'completed-with-warnings'
              ? 'Con Avisos'
              : pipelineState.status === 'running'
              ? 'Activo'
              : pipelineState.status === 'failed'
              ? 'Con Errores'
              : 'Listo'}
          </strong>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3 space-y-1">
          <span className="text-slate-400 block">Artefactos</span>
          <strong className="text-sm text-[#A3E635]">
            {pipelineState.totalArtifactsGenerated} generados
          </strong>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3 space-y-1">
          <span className="text-slate-400 block">Advertencias</span>
          <strong className="text-sm text-amber-300">
            {pipelineState.warningCount}
          </strong>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3 space-y-1">
          <span className="text-slate-400 block">Errores</span>
          <strong
            className={`text-sm ${
              pipelineState.errorCount > 0 ? 'text-rose-300' : 'text-slate-300'
            }`}
          >
            {pipelineState.errorCount}
          </strong>
        </div>
      </div>

      {/* Stage Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {STAGE_FILTERS.map((f) => {
          const active = stageFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setStageFilter(f.id)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#00E5FF]/60 bg-[#00E5FF]/15 text-[#00E5FF]'
                  : 'border-slate-800 bg-[#090D16] text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* 20 Agents List + Deep Technical Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: 20 Agents Queue / Roster */}
        <div className="lg:col-span-6 space-y-2 max-h-[600px] overflow-auto pr-1">
          {visibleAgents.map((agent) => {
            const isSelected = selectedReport.id === agent.id;
            const statusMeta = getStatusMeta(agent.status);
            const isThisRerunning = rerunningId === agent.id;

            return (
              <div
                key={agent.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedAgentId(agent.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedAgentId(agent.id);
                  }
                }}
                className={`w-full text-left rounded-lg border p-3.5 transition-colors cursor-pointer space-y-2 ${
                  isSelected
                    ? 'border-[#00E5FF]/60 bg-[#090D16]'
                    : 'border-slate-800 bg-[#0B111C] hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono tabular-nums text-slate-500">
                        #{String(agent.order).padStart(2, '0')}
                      </span>
                      <strong className="font-display text-slate-100">
                        {agent.name}
                      </strong>
                      <span className="font-mono text-[11px] text-[#00E5FF]">
                        {agent.id}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-mono ${statusMeta.badgeClass}`}
                    >
                      {isThisRerunning ? 'Relanzando...' : statusMeta.label}
                    </span>
                    {canRunWithLoadedFile && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRerunSingleAgent(agent.id);
                        }}
                        disabled={isRunningAll || Boolean(rerunningId)}
                        title={`Relanzar ${agent.id}`}
                        className="rounded border border-slate-700 bg-[#0F1623] px-2 py-0.5 text-[10px] font-mono text-slate-300 hover:border-[#00E5FF]/60 hover:text-[#00E5FF] cursor-pointer disabled:opacity-40"
                      >
                        Relanzar
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-xs text-slate-400 leading-snug">
                  {agent.summary}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                  <span>{WIN7_STAGE_LABELS[agent.stage]}</span>
                  <span>
                    {agent.durationMs > 0 ? `${agent.durationMs} ms` : '—'}
                    {agent.artifacts.length > 0
                      ? ` · ${agent.artifacts.length} artefacto(s)`
                      : ''}
                    {agent.patches.length > 0
                      ? ` · ${agent.patches.length} parche(s)`
                      : ''}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Selected Agent Deep Technical Report */}
        <div className="lg:col-span-6 rounded-lg border border-slate-800 bg-[#090D16] p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-mono text-[#00E5FF]">
                <Cpu className="h-3.5 w-3.5" />
                <span>
                  Agente #{String(selectedReport.order).padStart(2, '0')} ·{' '}
                  {selectedReport.id}
                </span>
              </div>
              <h4 className="font-display text-base font-semibold text-slate-100">
                {selectedReport.name}
              </h4>
              <p className="text-xs text-slate-400">
                {WIN7_STAGE_LABELS[selectedReport.stage]}
              </p>
            </div>

            {canRunWithLoadedFile && (
              <button
                type="button"
                onClick={() => void handleRerunSingleAgent(selectedReport.id)}
                disabled={isRunningAll || Boolean(rerunningId)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#00E5FF]/50 hover:text-[#00E5FF] whitespace-nowrap cursor-pointer disabled:opacity-45"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Relanzar etapa</span>
              </button>
            )}
          </div>

          <p className="text-xs text-slate-200 leading-relaxed">
            {selectedReport.summary}
          </p>

          {/* Metrics Grid */}
          {Object.keys(selectedReport.metrics).length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono tabular-nums">
              {Object.entries(selectedReport.metrics).map(([k, v]) => (
                <div
                  key={k}
                  className="rounded border border-slate-800 bg-[#0F1623] px-3 py-2 space-y-0.5"
                >
                  <span className="text-[10px] text-slate-400 block">{k}</span>
                  <strong className="text-slate-100 break-words">{String(v)}</strong>
                </div>
              ))}
            </div>
          )}

          {/* Findings */}
          {selectedReport.findings.length > 0 && (
            <div className="space-y-2">
              <h5 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-amber-300" />
                <span>Hallazgos técnicos</span>
              </h5>
              <div className="space-y-2">
                {selectedReport.findings.map((f, idx) => (
                  <div
                    key={`${f.code}_${idx}`}
                    className="rounded border border-slate-800 bg-[#0F1623] p-3 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                        {f.severity === 'critical' ? (
                          <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                        ) : f.severity === 'warning' ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#A3E635] shrink-0" />
                        )}
                        {f.title}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {f.code}
                      </span>
                    </div>
                    <p className="text-slate-400 leading-relaxed">{f.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Binary Patches / Actions */}
          {selectedReport.patches.length > 0 && (
            <div className="space-y-2">
              <h5 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5 text-[#00E5FF]" />
                <span>Parches y redirecciones aplicadas</span>
              </h5>
              <div className="space-y-2">
                {selectedReport.patches.map((p, idx) => (
                  <div
                    key={`${p.target}_${idx}`}
                    className="rounded border border-slate-800 bg-[#0F1623] p-3 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono">
                      <span className="text-amber-300 break-all">{p.target}</span>
                      <span className="text-[10px] text-[#A3E635]">
                        {p.offsetHex ? `Offset ${p.offsetHex}` : p.applied ? 'Aplicado' : 'Omitido'}
                      </span>
                    </div>
                    <p className="text-slate-300 leading-snug">{p.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Generated Artifacts Preview */}
          {selectedReport.artifacts.length > 0 && (
            <div className="space-y-2">
              <h5 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <FileCode2 className="h-3.5 w-3.5 text-[#A3E635]" />
                <span>Artefactos generados por el agente</span>
              </h5>
              <div className="space-y-3">
                {selectedReport.artifacts.map((art) => (
                  <div
                    key={art.path}
                    className="rounded border border-slate-800 bg-[#060910] p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-[#00E5FF] break-all">
                        {art.path}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyArtifact(art.path, art.content)}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#0F1623] px-2 py-1 text-[10px] font-mono text-slate-300 hover:text-slate-100 cursor-pointer"
                      >
                        <ClipboardCopy className="h-3 w-3" />
                        <span>
                          {copiedArtifactPath === art.path ? 'Copiado' : 'Copiar'}
                        </span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-400">{art.description}</p>
                    <pre className="max-h-44 overflow-auto text-[11px] font-mono text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                      {art.content}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Logs */}
          {selectedReport.logs.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-800 pt-3">
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                <Terminal className="h-3 w-3" />
                <span>Traza de ejecución</span>
              </div>
              {selectedReport.logs.map((line, i) => (
                <p key={i} className="text-[11px] font-mono text-slate-300">
                  &gt; {line}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Continuous Sustainment Profile Banner */}
      {pipelineState.sustainmentProfile && (
        <div className="rounded-lg border border-[#A3E635]/30 bg-[#090D16] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-[#A3E635]">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>
                Perfil de Sostenimiento Win7 Guardado:{' '}
                {pipelineState.sustainmentProfile.programName} v
                {pipelineState.sustainmentProfile.portVersion}
              </span>
            </div>
            <p className="font-mono text-[11px] text-slate-300">
              KBs verificadas: {pipelineState.sustainmentProfile.requiredKbs.join(' · ')}
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
            <Clock className="h-3.5 w-3.5" />
            <span>
              {new Date(
                pipelineState.sustainmentProfile.lastAuditedAt
              ).toLocaleTimeString('es-ES', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

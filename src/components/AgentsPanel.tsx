import { useState } from 'react';
import {
  Bot,
  CheckCircle2,
  AlertTriangle,
  Wrench,
  Stethoscope,
  ShieldCheck,
  Loader2,
  RefreshCw,
  FileSearch,
  ChevronDown,
  ChevronUp,
  XCircle,
  GitCompareArrows,
  ClipboardCheck,
} from 'lucide-react';
import type {
  AgentCorrectedTarget,
  AgentStatus,
  AutoFixAction,
  CoordinatedAgentsReport,
} from '../types/builder';

function CorrectedTargetsList({
  targets,
  title = 'Archivos y configuraciones corregidas',
}: {
  targets: AgentCorrectedTarget[];
  title?: string;
}) {
  if (targets.length === 0) return null;
  return (
    <div className="border-t border-slate-800/80 pt-3 space-y-1.5">
      <p className="text-[11px] font-semibold text-[#A3E635]">
        {title} ({targets.length})
      </p>
      <ul className="max-h-36 overflow-auto space-y-1 pr-1">
        {targets.map((target, idx) => (
          <li
            key={`${target.file}-${idx}`}
            className="rounded border border-[#A3E635]/25 bg-[#0D1320] px-2.5 py-1.5 text-[11px] space-y-0.5"
          >
            <p className="font-mono text-[#00E5FF] break-all">{target.file}</p>
            <p className="text-slate-300 leading-snug">{target.change}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface AgentsPanelProps {
  report: CoordinatedAgentsReport;
  hasProject: boolean;
  hasBlockingErrors: boolean;
  isBusy: boolean;
  isPatchingPreview: boolean;
  manualLogText: string;
  onManualLogChange: (text: string) => void;
  onRunPrePatch: () => void;
  onInspectGeneratedFiles: () => void;
  onApplyDiagnosisFix: (action: AutoFixAction) => void;
}

const STATUS_BADGE: Record<
  AgentStatus,
  { label: string; className: string }
> = {
  idle: {
    label: 'En espera',
    className: 'border-slate-700 bg-[#090D16] text-slate-400',
  },
  running: {
    label: 'Procesando',
    className: 'border-[#00E5FF]/60 bg-[#00E5FF]/10 text-[#00E5FF]',
  },
  ready: {
    label: 'Listo',
    className: 'border-[#00E5FF]/50 bg-[#00E5FF]/10 text-[#00E5FF]',
  },
  warning: {
    label: 'Por completar',
    className: 'border-amber-500/50 bg-amber-950/30 text-amber-300',
  },
  fixed: {
    label: 'Corregido',
    className: 'border-[#A3E635]/60 bg-[#A3E635]/10 text-[#A3E635]',
  },
  error: {
    label: 'Diagnóstico activo',
    className: 'border-rose-500/60 bg-rose-950/35 text-rose-300',
  },
};

const PLATFORM_LABELS: Record<string, string> = {
  android: 'APK / Android',
  windows: 'EXE / Windows',
  upload: 'Carga ZIP',
  validation: 'Validación',
  general: 'Pipeline',
};

export function AgentsPanel({
  report,
  hasProject,
  hasBlockingErrors,
  isBusy,
  isPatchingPreview,
  manualLogText,
  onManualLogChange,
  onRunPrePatch,
  onInspectGeneratedFiles,
  onApplyDiagnosisFix,
}: AgentsPanelProps) {
  const [showManualLogInput, setShowManualLogInput] = useState(false);

  return (
    <section
      id="agentes-coordinados"
      aria-label="Panel de agentes coordinados locales"
      className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-[#00E5FF]" />
            <h2 className="font-display text-lg font-semibold text-slate-50">
              Agentes Coordinados de Auditoría, Coherencia y Diagnóstico
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Revisión local 100% autónoma (sin APIs externas de pago) para detectar descuidos, verificar coherencia transversal entre etapas, parchar configuraciones y resolver errores.
          </p>
        </div>

        {hasProject && (
          <button
            type="button"
            onClick={onRunPrePatch}
            disabled={isBusy || isPatchingPreview || hasBlockingErrors}
            className="inline-flex items-center gap-2 rounded-lg border border-[#00E5FF]/55 bg-[#00E5FF]/10 px-4 py-2 text-xs font-semibold text-[#00E5FF] transition-colors hover:bg-[#00E5FF]/20 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPatchingPreview ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wrench className="h-3.5 w-3.5" />
            )}
            <span>
              {isPatchingPreview
                ? 'Parcheando por fragmentos...'
                : report.agent3.isOutOfSync
                ? 'Re-sincronizar parches ahora'
                : 'Auditar y corregir paquete ahora'}
            </span>
          </button>
        )}
      </div>

      {/* Prevención aplicada */}
      {report.preventiveShields.length > 0 && (
        <div className="rounded-lg border border-[#A3E635]/30 bg-[#090D16] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-4 w-4 text-[#A3E635] shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100">
                Prevención aplicada
              </h3>
            </div>
            <span className="font-mono text-[11px] text-[#A3E635]">
              {report.preventiveShields.filter((s) => s.active).length}/{report.preventiveShields.length} blindajes preventivos activos
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {report.preventiveShields.map((shield) => (
              <div
                key={shield.id}
                className={`rounded-md border p-3 space-y-1.5 ${
                  shield.active
                    ? 'border-[#A3E635]/35 bg-[#0D1320]'
                    : 'border-slate-800 bg-[#0D1320]/60 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    {shield.title}
                  </span>
                  <span
                    className={`font-mono text-[10px] whitespace-nowrap shrink-0 ${
                      shield.active ? 'text-[#A3E635]' : 'text-slate-400'
                    }`}
                  >
                    {shield.active ? 'ACTIVO' : 'INACTIVO'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {shield.detail}
                </p>
                {shield.files.length > 0 && (
                  <p className="font-mono text-[10px] text-[#00E5FF] break-all">
                    {shield.files.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Revisor Transversal de Coherencia entre Etapas */}
      {report.crossStageChecks.length > 0 && (
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <GitCompareArrows className="h-4 w-4 text-[#00E5FF] shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100">
                Revisor Transversal entre Etapas
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">
                {report.crossStageSummary}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-mono whitespace-nowrap shrink-0 ${
                  STATUS_BADGE[report.crossStageStatus].className
                }`}
              >
                {STATUS_BADGE[report.crossStageStatus].label}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 pt-1">
            {report.crossStageChecks.map((check) => (
              <div
                key={check.id}
                className={`rounded-md border p-3 space-y-2 flex flex-col justify-between ${
                  check.status === 'error'
                    ? 'border-rose-500/45 bg-rose-950/20'
                    : check.status === 'warning'
                    ? 'border-amber-500/40 bg-amber-950/15'
                    : 'border-slate-800/90 bg-[#0D1320]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-slate-400 uppercase tracking-wide">
                      {check.stagePair}
                    </span>
                    {check.status === 'ok' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#A3E635] shrink-0" />
                    ) : check.status === 'warning' ? (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-100">
                    {check.summary}
                  </p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {check.detail}
                  </p>
                </div>

                {check.fixAction && (
                  <button
                    type="button"
                    disabled={isBusy || isPatchingPreview}
                    onClick={() => onApplyDiagnosisFix(check.fixAction!)}
                    className="mt-1 inline-flex items-center justify-center gap-1.5 rounded border border-[#00E5FF]/50 bg-[#00E5FF]/10 px-2.5 py-1 text-[11px] font-semibold text-[#00E5FF] transition-colors hover:bg-[#00E5FF]/20 disabled:opacity-45 cursor-pointer"
                  >
                    <Wrench className="h-3 w-3" />
                    <span>{check.fixLabel || 'Corregir ahora'}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Agente 1: Carga, Origen e Identidad */}
        <article className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-4 w-4 text-[#00E5FF] shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100 truncate">
                1. Agente de Carga, Origen e Identidad
              </h3>
            </div>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-mono whitespace-nowrap shrink-0 ${
                STATUS_BADGE[report.agent1.status].className
              }`}
            >
              {STATUS_BADGE[report.agent1.status].label}
            </span>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            {report.agent1.summary}
          </p>

          <ul className="space-y-1.5 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
            {report.agent1.details.map((detail, idx) => (
              <li key={idx} className="flex items-start gap-2 break-words">
                <span className="mt-1 h-1.5 w-1.5 rounded-sm bg-[#00E5FF] shrink-0" />
                <span>{detail}</span>
              </li>
            ))}
          </ul>

          <CorrectedTargetsList
            targets={report.agent1.correctedTargets}
            title="Identidad aplicada en archivos"
          />
        </article>

        {/* Agente 2: Auditoría y Entradas Faltantes */}
        <article className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <FileSearch className="h-4 w-4 text-[#00E5FF] shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100 truncate">
                2. Agente de Auditoría y Entradas Faltantes
              </h3>
            </div>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-mono whitespace-nowrap shrink-0 ${
                STATUS_BADGE[report.agent2.status].className
              }`}
            >
              {STATUS_BADGE[report.agent2.status].label}
            </span>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            {report.agent2.summary}
          </p>

          {report.agent2.findings.length > 0 && (
            <ul className="max-h-60 overflow-auto space-y-2 border-t border-slate-800/80 pt-3 pr-1">
              {report.agent2.findings.map((finding) => {
                const isDone = finding.severity === 'ok' || finding.resolved;
                return (
                  <li
                    key={finding.id}
                    className="rounded-md border border-slate-800/90 bg-[#0D1320] px-3 py-2 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isDone ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#A3E635] shrink-0" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        )}
                        <span className="font-medium text-slate-200 truncate">
                          {finding.title}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[10px] whitespace-nowrap shrink-0 ${
                          isDone ? 'text-[#A3E635]' : 'text-amber-300'
                        }`}
                      >
                        {finding.severity === 'ok'
                          ? 'OK'
                          : finding.resolved
                          ? 'Corregido'
                          : finding.severity === 'missing'
                          ? 'Falta'
                          : 'Ajuste'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {finding.resolved && finding.severity !== 'ok'
                        ? `Aplicado: ${finding.plannedFix}`
                        : finding.plannedFix}
                    </p>
                    {!isDone && finding.quickFixAction && (
                      <div className="pt-0.5">
                        <button
                          type="button"
                          disabled={isBusy || isPatchingPreview}
                          onClick={() => onApplyDiagnosisFix(finding.quickFixAction!)}
                          className="inline-flex items-center gap-1 rounded border border-[#00E5FF]/45 bg-[#00E5FF]/10 px-2 py-0.5 text-[11px] font-medium text-[#00E5FF] hover:bg-[#00E5FF]/20 disabled:opacity-45 cursor-pointer"
                        >
                          <Wrench className="h-3 w-3" />
                          <span>{finding.quickFixLabel || 'Aplicar ajuste'}</span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <CorrectedTargetsList
            targets={report.agent2.correctedTargets}
            title="Entradas faltantes completadas"
          />
        </article>

        {/* Agente 3: Corrección de Build y Parcheo */}
        <article className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Wrench className="h-4 w-4 text-[#A3E635] shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100 truncate">
                3. Agente de Corrección de Build y Parcheo
              </h3>
            </div>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-mono whitespace-nowrap shrink-0 ${
                STATUS_BADGE[report.agent3.status].className
              }`}
            >
              {STATUS_BADGE[report.agent3.status].label}
            </span>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            {report.agent3.summary}
          </p>

          {report.agent3.isOutOfSync && hasProject && (
            <div className="flex items-center justify-between gap-2 rounded border border-amber-500/40 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
              <span>Los cambios de identidad o plataformas aún no están en la vista de parches.</span>
              <button
                type="button"
                disabled={isBusy || isPatchingPreview}
                onClick={() => onApplyDiagnosisFix('reapply_patches')}
                className="font-semibold text-[#00E5FF] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Re-sincronizar
              </button>
            </div>
          )}

          {report.agent3.appliedPatches.length > 0 ? (
            <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
              <ul className="max-h-44 overflow-auto space-y-1.5 text-[11px] font-mono text-slate-300 pr-1">
                {report.agent3.appliedPatches.map((patch, idx) => (
                  <li
                    key={idx}
                    className="rounded border border-slate-800/80 bg-[#0D1320] px-2.5 py-1.5 break-words"
                  >
                    {patch}
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>
                  {report.agent3.lastRunAt
                    ? `Último parcheo: ${report.agent3.lastRunAt}`
                    : 'Parches aplicados en memoria'}
                </span>
                <button
                  type="button"
                  onClick={onInspectGeneratedFiles}
                  className="font-semibold text-[#00E5FF] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Ver archivos inyectados
                </button>
              </div>
            </div>
          ) : (
            hasProject && (
              <p className="border-t border-slate-800/80 pt-3 text-[11px] text-slate-400">
                Pulsa <strong className="text-slate-200">Auditar y corregir paquete ahora</strong> o inicia la compilación para ver cada archivo corregido.
              </p>
            )
          )}
        </article>

        {/* Agente 4: Diagnóstico de Errores */}
        <article className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Stethoscope className="h-4 w-4 text-[#00E5FF] shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100 truncate">
                4. Agente Diagnóstico de Errores
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-[11px] text-slate-400">
                Reintentos: {report.agent4.retryCount}/{report.agent4.maxRetries}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-mono whitespace-nowrap ${
                  STATUS_BADGE[report.agent4.status].className
                }`}
              >
                {STATUS_BADGE[report.agent4.status].label}
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            {report.agent4.summary}
          </p>

          {report.agent4.diagnoses.length > 0 && (
            <ul className="space-y-2.5 border-t border-slate-800/80 pt-3 max-h-64 overflow-auto pr-1">
              {report.agent4.diagnoses.map((diag) => {
                const usesRetry = diag.requiresRetryBudget !== false;
                const buttonDisabled =
                  isBusy || (usesRetry && !report.agent4.canRetry);

                return (
                  <li
                    key={diag.id}
                    className="rounded-md border border-rose-500/35 bg-rose-950/20 p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-start gap-2">
                      <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-rose-300/90 uppercase">
                            {PLATFORM_LABELS[diag.platform] || diag.platform}
                          </span>
                        </div>
                        <p className="font-semibold text-rose-200">{diag.cause}</p>
                        <p className="text-slate-300 leading-relaxed">
                          {diag.recommendedFix}
                        </p>
                        {diag.targetFiles && diag.targetFiles.length > 0 && (
                          <p className="font-mono text-[10px] text-[#00E5FF] break-all">
                            Archivos/workflows a corregir: {diag.targetFiles.join(', ')}
                          </p>
                        )}
                      </div>
                    </div>

                    {diag.canAutoApply && diag.autoFixAction && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        {diag.applied ? (
                          <span className="font-mono text-[10px] text-[#A3E635]">
                            Ajuste aplicado al proyecto
                          </span>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          disabled={buttonDisabled}
                          onClick={() => onApplyDiagnosisFix(diag.autoFixAction!)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#00E5FF] px-3 py-1.5 text-xs font-semibold text-[#041019] transition-colors hover:bg-[#52F0FF] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>
                            {usesRetry && !report.agent4.canRetry
                              ? 'Límite de reintentos alcanzado'
                              : diag.actionLabel || 'Aplicar arreglo y reintentar'}
                          </span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <CorrectedTargetsList
            targets={report.agent4.correctedTargets}
            title="Correcciones de error aplicadas"
          />

          {hasProject && (
            <div className="border-t border-slate-800/80 pt-2.5 space-y-2">
              <button
                type="button"
                onClick={() => setShowManualLogInput((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-[#00E5FF] cursor-pointer"
              >
                {showManualLogInput ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                <span>Analizar log de error manualmente (pegar fragmento)</span>
              </button>

              {showManualLogInput && (
                <textarea
                  rows={3}
                  value={manualLogText}
                  onChange={(e) => onManualLogChange(e.target.value)}
                  placeholder="Pega aquí líneas de error de Gradle, Capacitor o electron-builder para que el Agente 4 identifique la causa..."
                  aria-label="Fragmento de log para diagnóstico manual"
                  className="w-full rounded-md border border-slate-700 bg-[#060911] px-3 py-2 font-mono text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-[#00E5FF] focus:outline-none"
                />
              )}
            </div>
          )}
        </article>
      </div>

      {/* Errores auto-resueltos y correcciones */}
      {report.resolvedHistory.length > 0 && (
        <div className="rounded-lg border border-[#A3E635]/35 bg-[#090D16] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ClipboardCheck className="h-4 w-4 text-[#A3E635] shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100">
                Errores auto-resueltos y correcciones ({report.resolvedHistory.length})
              </h3>
            </div>
            <span className="font-mono text-[11px] text-[#A3E635] shrink-0">
              Auto-resueltos: {report.resolvedHistory.filter((item) => item.autoHealed).length}
            </span>
          </div>
          <ul className="space-y-2 max-h-56 overflow-auto pr-1">
            {report.resolvedHistory.map((item) => (
              <li
                key={item.id}
                className="rounded-md border border-slate-800/90 bg-[#0D1320] px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.agentName && (
                      <span className="font-mono text-[10px] uppercase tracking-wide text-[#00E5FF]">
                        {item.agentName}
                      </span>
                    )}
                    {item.autoHealed && (
                      <span className="rounded border border-[#A3E635]/50 bg-[#A3E635]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#A3E635]">
                        Auto-resuelto
                      </span>
                    )}
                  </div>
                  <p className="text-slate-200 font-medium">
                    Problema: <span className="text-amber-300">{item.detectedProblem}</span>
                  </p>
                  <p className="text-[11px] text-[#A3E635]">
                    Solución: {item.resolutionApplied}
                  </p>
                  {item.affectedFiles && item.affectedFiles.length > 0 && (
                    <p className="font-mono text-[10px] text-slate-400 break-all">
                      Archivos modificados: {item.affectedFiles.join(', ')}
                    </p>
                  )}
                </div>
                <span className="font-mono text-[10px] text-slate-500 whitespace-nowrap shrink-0">
                  {item.timestamp}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

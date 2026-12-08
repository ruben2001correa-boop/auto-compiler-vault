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
} from 'lucide-react';
import type {
  AgentStatus,
  AutoFixAction,
  CoordinatedAgentsReport,
} from '../types/builder';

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
              Agentes Coordinados de Preparación y Diagnóstico
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Ejecución 100% local en memoria (sin APIs externas de pago) para auditar entradas faltantes, aplicar parches seguros y diagnosticar fallos de APK/EXE.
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
                ? 'Parcheando en memoria...'
                : 'Auditar y corregir paquete ahora'}
            </span>
          </button>
        )}
      </div>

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
            <ul className="max-h-52 overflow-auto space-y-2 border-t border-slate-800/80 pt-3 pr-1">
              {report.agent2.findings.map((finding) => {
                const isDone = finding.severity === 'ok' || finding.resolved;
                return (
                  <li
                    key={finding.id}
                    className="rounded-md border border-slate-800/90 bg-[#0D1320] px-3 py-2 text-xs space-y-1"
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
                  </li>
                );
              })}
            </ul>
          )}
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

        {/* Agente 4: Diagnóstico de Errores de Compilación */}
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
            <ul className="space-y-2.5 border-t border-slate-800/80 pt-3">
              {report.agent4.diagnoses.map((diag) => (
                <li
                  key={diag.id}
                  className="rounded-md border border-rose-500/35 bg-rose-950/20 p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start gap-2">
                    <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 min-w-0">
                      <p className="font-semibold text-rose-200">{diag.cause}</p>
                      <p className="text-slate-300 leading-relaxed">
                        {diag.recommendedFix}
                      </p>
                    </div>
                  </div>

                  {diag.canAutoApply && diag.autoFixAction && hasProject && (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy || !report.agent4.canRetry}
                        onClick={() => onApplyDiagnosisFix(diag.autoFixAction!)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#00E5FF] px-3 py-1.5 text-xs font-semibold text-[#041019] transition-colors hover:bg-[#52F0FF] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>
                          {report.agent4.canRetry
                            ? 'Aplicar arreglo y reintentar'
                            : 'Límite de reintentos alcanzado'}
                        </span>
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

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
    </section>
  );
}

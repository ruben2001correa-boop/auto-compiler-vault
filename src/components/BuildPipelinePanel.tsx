import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  HardDriveDownload,
  Loader2,
  Monitor,
  Share2,
  Smartphone,
  XCircle,
} from 'lucide-react';
import type {
  BuildArtifactInfo,
  BuildPipelineState,
  TargetPlatforms,
} from '../types/builder';
import type { SavedFileRecord } from '../utils/universalFileSaver';

interface BuildPipelinePanelProps {
  pipeline: BuildPipelineState;
  platforms: TargetPlatforms;
  targetAppName?: string | null;
  downloadingArtifactId: number | null;
  onDownloadArtifact: (artifact: BuildArtifactInfo) => void;
  lastSavedRecord?: SavedFileRecord | null;
  onOpenOrShareSaved?: (record: SavedFileRecord) => void;
  onResaveSaved?: (record: SavedFileRecord) => void;
}

function formatArtifactSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getJobLabel(status: string, conclusion: string | null): string {
  if (status === 'completed') {
    if (conclusion === 'success') return 'Completado';
    if (conclusion === 'failure') return 'Fallido';
    if (conclusion === 'cancelled') return 'Cancelado';
    return conclusion ?? 'Finalizado';
  }
  if (status === 'in_progress') return 'Compilando';
  return 'En cola';
}

export function BuildPipelinePanel({
  pipeline,
  platforms,
  targetAppName,
  downloadingArtifactId,
  onDownloadArtifact,
  lastSavedRecord,
  onOpenOrShareSaved,
  onResaveSaved,
}: BuildPipelinePanelProps) {
  const [copiedJobId, setCopiedJobId] = useState<number | null>(null);

  if (pipeline.phase === 'idle') {
    return null;
  }

  const isSuccess =
    pipeline.phase === 'completed' && pipeline.runConclusion === 'success';
  const isFailure =
    pipeline.phase === 'failed' ||
    (pipeline.phase === 'completed' && pipeline.runConclusion !== 'success');

  const androidArtifact =
    pipeline.artifacts.find((a) => a.kind === 'android') ?? null;
  const windowsArtifact =
    pipeline.artifacts.find((a) => a.kind === 'windows') ?? null;

  const handleCopyLog = async (jobId: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedJobId(jobId);
      window.setTimeout(() => setCopiedJobId(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const stages = [
    { key: 'patching', label: '1. Parcheo' },
    { key: 'uploading', label: '2. Subida' },
    { key: 'dispatching', label: '3. Disparo' },
    { key: 'polling', label: '4. Compilación' },
    { key: 'completed', label: isFailure ? '5. Fallo' : '5. Listo' },
  ] as const;

  const phaseRank = (() => {
    switch (pipeline.phase) {
      case 'patching':
        return 0;
      case 'creating_branch':
      case 'uploading':
        return 1;
      case 'dispatching':
        return 2;
      case 'polling':
        return 3;
      case 'completed':
      case 'failed':
        return 4;
      default:
        return 0;
    }
  })();

  return (
    <section
      id="motor-compilacion"
      aria-live="polite"
      className={`rounded-xl border p-6 space-y-5 transition-colors duration-200 ${
        isSuccess
          ? 'border-[#A3E635]/65 bg-[#0F1623] neon-glow-lime'
          : isFailure
          ? 'border-rose-500/60 bg-[#0F1623]'
          : 'border-[#00E5FF]/55 bg-[#0F1623] neon-glow-cyan'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-semibold text-slate-50">
            {isSuccess
              ? 'Compilación completada con éxito'
              : isFailure
              ? 'Error durante la compilación'
              : 'Compilación en la nube en curso'}
          </h3>
          <p className="text-xs text-slate-400">{pipeline.statusMessage}</p>
        </div>

        <span
          className={`font-mono text-xl font-bold tabular-nums shrink-0 ${
            isSuccess
              ? 'text-[#A3E635]'
              : isFailure
              ? 'text-rose-400'
              : 'text-[#00E5FF]'
          }`}
        >
          {pipeline.progressPercent}%
        </span>
      </div>

      {/* 5-Stage Pipeline Stepper */}
      <ol
        aria-label="Etapas de compilación"
        className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono"
      >
        {stages.map((stage, idx) => {
          const isCurrent = idx === phaseRank && !isSuccess && !isFailure;
          const isDone = idx < phaseRank || isSuccess;
          const isFailedStage = isFailure && idx === phaseRank;
          return (
            <li
              key={stage.key}
              className={`rounded-md border px-2.5 py-1.5 truncate ${
                isFailedStage
                  ? 'border-rose-500/60 bg-rose-950/35 text-rose-300'
                  : isDone
                  ? 'border-[#A3E635]/40 bg-[#A3E635]/10 text-[#A3E635]'
                  : isCurrent
                  ? 'border-[#00E5FF]/60 bg-[#00E5FF]/10 text-[#00E5FF]'
                  : 'border-slate-800 bg-[#090D16] text-slate-500'
              }`}
            >
              {stage.label}
            </li>
          );
        })}
      </ol>

      {/* Progress Bar */}
      <div
        role="progressbar"
        aria-valuenow={pipeline.progressPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2.5 w-full overflow-hidden rounded-full bg-[#080C14] border border-slate-800"
      >
        <div
          className={`h-full transition-all duration-300 ${
            isSuccess
              ? 'bg-[#A3E635]'
              : isFailure
              ? 'bg-rose-500'
              : 'bg-[#00E5FF]'
          }`}
          style={{ width: `${pipeline.progressPercent}%` }}
        />
      </div>

      {/* Real-time Telemetry Metadata (unboxed with separators) */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 font-mono">
        {targetAppName && <span>App: {targetAppName}</span>}
        {targetAppName && pipeline.branchName && <span aria-hidden="true">·</span>}
        {pipeline.branchName && <span>Rama: {pipeline.branchName}</span>}
        {pipeline.totalUploadCount > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Archivos subidos: {pipeline.uploadedCount}/{pipeline.totalUploadCount}
            </span>
          </>
        )}
        {pipeline.lastCheckedAt && (
          <>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Última consulta: {pipeline.lastCheckedAt}
            </span>
          </>
        )}
        {pipeline.runUrl && (
          <>
            <span aria-hidden="true">·</span>
            <a
              href={pipeline.runUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#00E5FF] hover:underline"
            >
              <span>Ver ejecución en GitHub</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </>
        )}
      </div>

      {/* Individual Job Breakdown */}
      {pipeline.jobs.length > 0 && (
        <div className="border-t border-slate-800 pt-4 space-y-2">
          {pipeline.jobs.map((job) => {
            const jobOk =
              job.status === 'completed' && job.conclusion === 'success';
            const jobFail =
              job.status === 'completed' &&
              job.conclusion !== 'success' &&
              job.conclusion !== 'skipped';
            const completedSteps = job.steps.filter(
              (s) => s.status === 'completed'
            ).length;
            const activeStep =
              job.steps.find((s) => s.status === 'in_progress') ??
              job.steps.find((s) => s.conclusion === 'failure') ??
              null;

            return (
              <div
                key={job.id}
                className="rounded-lg border border-slate-800/90 bg-[#090D16] px-4 py-2.5 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {jobOk ? (
                      <CheckCircle2 className="h-4 w-4 text-[#A3E635] shrink-0" />
                    ) : jobFail ? (
                      <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
                    ) : job.status === 'in_progress' ? (
                      <Loader2 className="h-4 w-4 text-[#00E5FF] animate-spin shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 text-slate-500 shrink-0" />
                    )}
                    <span className="font-medium text-slate-200 truncate">
                      {job.name}
                    </span>
                  </div>
                  <span
                    className={`font-mono whitespace-nowrap shrink-0 ${
                      jobOk
                        ? 'text-[#A3E635]'
                        : jobFail
                        ? 'text-rose-400'
                        : job.status === 'in_progress'
                        ? 'text-[#00E5FF]'
                        : 'text-slate-400'
                    }`}
                  >
                    {getJobLabel(job.status, job.conclusion)}
                    {job.steps.length > 0 && (
                      <span className="ml-2 text-slate-500">
                        ({completedSteps}/{job.steps.length})
                      </span>
                    )}
                  </span>
                </div>

                {activeStep && (
                  <p className="pl-6 font-mono text-[11px] text-slate-400 truncate">
                    Paso {activeStep.number}: {activeStep.name}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pipeline.errorMessage && !isFailure && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-300"
        >
          {pipeline.errorMessage}
        </div>
      )}

      {/* In-App Failure Diagnostic Panel ("Registro de Error") */}
      {isFailure && (
        <div
          role="region"
          aria-label="Registro de Error"
          className="border-t border-rose-500/30 pt-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <h4 className="font-display text-sm font-semibold text-rose-200">
                Registro de Error
              </h4>
            </div>
            {pipeline.runUrl && (
              <a
                href={pipeline.runUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00E5FF] hover:underline whitespace-nowrap shrink-0"
              >
                <span>Abrir run completo</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {pipeline.isLoadingDiagnostics ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-[#090D16] px-4 py-3.5 text-xs text-slate-300">
              <Loader2 className="h-4 w-4 text-[#00E5FF] animate-spin shrink-0" />
              <span>
                Descargando jobs fallidos y extrayendo el registro de error desde GitHub Actions...
              </span>
            </div>
          ) : pipeline.errorDiagnostics.length > 0 ? (
            <div className="space-y-4">
              {pipeline.errorDiagnostics.map((diag) => (
                <div
                  key={diag.jobId}
                  className="rounded-lg border border-rose-500/35 bg-[#090D16] p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-semibold text-rose-200 truncate">
                        {diag.jobName}
                      </p>
                      <p className="text-xs font-mono text-rose-400">
                        Conclusión: {diag.jobConclusion}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {diag.logExcerpt && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyLog(diag.jobId, diag.logExcerpt!)
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#00E5FF]/50 hover:text-[#00E5FF] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {copiedJobId === diag.jobId ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#A3E635]" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copiar log</span>
                            </>
                          )}
                        </button>
                      )}

                      {diag.jobHtmlUrl && (
                        <a
                          href={diag.jobHtmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-xs font-medium text-[#00E5FF] hover:border-[#00E5FF]/60 transition-colors whitespace-nowrap"
                        >
                          <span>Ver job en GitHub</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Failed Steps List */}
                  {diag.failedSteps.length > 0 && (
                    <div className="border-t border-slate-800/80 pt-3 space-y-1.5">
                      <p className="text-xs font-medium text-slate-300">
                        Pasos que fallaron:
                      </p>
                      <ul className="space-y-1">
                        {diag.failedSteps.map((step) => (
                          <li
                            key={`${diag.jobId}-${step.number}`}
                            className="flex items-center justify-between gap-3 text-xs font-mono text-rose-300"
                          >
                            <span className="truncate">
                              Paso {step.number}: {step.name}
                            </span>
                            <span className="text-rose-400 shrink-0">
                              {step.conclusion}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Log Excerpt or CORS Fallback */}
                  {diag.logExcerpt ? (
                    <pre className="max-h-72 overflow-auto rounded-lg border border-slate-800 bg-[#05080F] p-3.5 font-mono text-[11px] leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
                      <code>{diag.logExcerpt}</code>
                    </pre>
                  ) : (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 px-3.5 py-3 space-y-2 text-xs text-amber-200">
                      <p>
                        {diag.logErrorNote ??
                          'No se pudo descargar el texto completo del log desde el navegador.'}
                      </p>
                      <p className="text-slate-300">
                        Usa el botón <strong className="text-slate-100">Ver job en GitHub</strong> para inspeccionar la salida completa del paso fallido en un toque.
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            pipeline.errorMessage && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-950/25 px-4 py-3 text-xs text-rose-300">
                {pipeline.errorMessage}
              </div>
            )
          )}
        </div>
      )}

      {/* Direct Installer Download Buttons */}
      {isSuccess && (
        <div className="border-t border-slate-800 pt-5 space-y-3">
          <p className="text-xs font-semibold text-slate-200">
            Instaladores listos para descargar directamente en tu dispositivo:
          </p>

          <div className="grid grid-cols-1 gap-3">
            {platforms.android && androidArtifact && (
              <button
                type="button"
                onClick={() => onDownloadArtifact(androidArtifact)}
                disabled={downloadingArtifactId === androidArtifact.id}
                className="w-full flex items-center justify-between gap-4 rounded-xl bg-[#00E5FF] px-5 py-4 text-left text-[#041019] transition-colors hover:bg-[#52F0FF] disabled:opacity-60 cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Smartphone className="h-6 w-6 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold leading-tight">
                      {downloadingArtifactId === androidArtifact.id
                        ? 'Descargando APK único...'
                        : 'Descargar APK único para Celular'}
                    </div>
                    <div className="text-xs font-mono text-[#041019]/80 truncate">
                      {androidArtifact.name} ·{' '}
                      {formatArtifactSize(androidArtifact.sizeInBytes)}
                    </div>
                  </div>
                </div>
                {downloadingArtifactId === androidArtifact.id && (
                  <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                )}
              </button>
            )}

            {platforms.windows && windowsArtifact && (
              <button
                type="button"
                onClick={() => onDownloadArtifact(windowsArtifact)}
                disabled={downloadingArtifactId === windowsArtifact.id}
                className="w-full flex items-center justify-between gap-4 rounded-xl bg-[#A3E635] px-5 py-4 text-left text-[#071404] transition-colors hover:bg-[#BEF264] disabled:opacity-60 cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Monitor className="h-6 w-6 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold leading-tight">
                      {downloadingArtifactId === windowsArtifact.id
                        ? 'Descargando Ejecutable Standalone (.exe)...'
                        : 'Descargar App / Instalador PC (.exe standalone)'}
                    </div>
                    <div className="text-xs font-mono text-[#071404]/80 truncate">
                      {windowsArtifact.name} ·{' '}
                      {formatArtifactSize(windowsArtifact.sizeInBytes)}
                    </div>
                  </div>
                </div>
                {downloadingArtifactId === windowsArtifact.id && (
                  <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                )}
              </button>
            )}

            {platforms.windows && (
              <div className="rounded-lg border border-[#A3E635]/30 bg-[#090D16] px-4 py-3 text-xs space-y-1.5">
                <p className="font-semibold text-[#A3E635]">
                  Ejecución independiente en PC (sin navegador web · Marea Mutante Estudio)
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-300">
                  <li>
                    Descarga el artifact generado por{' '}
                    <span className="font-mono text-slate-100">.github/workflows/build-exe.yml</span>.
                  </li>
                  <li>
                    Extrae el archivo <span className="font-mono text-slate-100">.zip</span> en tu PC con Windows y ejecuta el instalador o ejecutable <span className="font-mono text-slate-100">.exe</span>.
                  </li>
                  <li>
                    La aplicación abre su propia ventana nativa de escritorio Electron/NSIS sin requerir navegador ni conexión.
                  </li>
                </ol>
              </div>
            )}

            {lastSavedRecord && lastSavedRecord.status === 'saved' && (
              <div
                role="status"
                className="rounded-xl border border-[#A3E635]/45 bg-[#A3E635]/10 px-4 py-3.5 space-y-3 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <HardDriveDownload className="h-4 w-4 text-[#A3E635] shrink-0 mt-0.5" />
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-[#E2F7BA]">
                      Guardado en {lastSavedRecord.savedPathLabel}
                    </p>
                    <p className="font-mono text-[11px] text-slate-300 break-all">
                      Archivo: {lastSavedRecord.fileName}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {onOpenOrShareSaved && (
                    <button
                      type="button"
                      onClick={() => onOpenOrShareSaved(lastSavedRecord)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5FF] px-3 py-1.5 text-xs font-bold text-[#041019] hover:bg-[#52F0FF] whitespace-nowrap cursor-pointer"
                    >
                      {lastSavedRecord.runtime === 'android-capacitor' ? (
                        <Share2 className="h-3.5 w-3.5" />
                      ) : (
                        <FolderOpen className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {lastSavedRecord.runtime === 'android-capacitor'
                          ? 'Compartir / Instalar'
                          : 'Abrir carpeta'}
                      </span>
                    </button>
                  )}
                  {onResaveSaved && (
                    <button
                      type="button"
                      onClick={() => onResaveSaved(lastSavedRecord)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:border-[#A3E635]/60 whitespace-nowrap cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Volver a guardar / Descargar de nuevo</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {pipeline.artifacts.length === 0 && (
              <p className="text-xs text-slate-400">
                La compilación terminó sin artifacts disponibles en esta ejecución.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

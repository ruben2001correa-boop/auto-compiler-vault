import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type MouseEvent,
} from 'react';
import {
  FileArchive,
  Upload,
  Loader2,
  Trash2,
  FolderOpen,
  AlertTriangle,
  Info,
} from 'lucide-react';
import {
  formatBytesReadable,
  MAX_ZIP_SIZE_BYTES,
  MAX_ZIP_SIZE_LABEL,
  type ZipReadProgress,
} from '../utils/zipAnalyzer';

export interface LoadingFileInfo {
  name: string;
  sizeBytes: number;
}

export interface ZipLoadProgressState extends ZipReadProgress {
  fileName: string;
}

interface DropZoneProps {
  onFileSelected: (file: File) => Promise<void> | void;
  onSelectionError?: (message: string) => void;
  onClearProject?: () => void;
  onDismissRecoveryNotice?: () => void;
  isLoading: boolean;
  loadingFileInfo?: LoadingFileInfo | null;
  loadProgress?: ZipLoadProgressState | null;
  currentFileName: string | null;
  sourceOriginLabel?: string | null;
  needsReattachZip?: boolean;
  recoveryNotice?: string | null;
  errorMessage: string | null;
}

export const PICKER_PENDING_STORAGE_KEY = 'autobuilder_mobile_picker_pending_v2';
const LEGACY_PICKER_PENDING_KEY = 'autobuilder_mobile_picker_pending';
export const CONSTRAINED_MOBILE_FILE_THRESHOLD_BYTES = 20 * 1024 * 1024;

export interface MobilePickerMarker {
  kind: 'picker_opened' | 'reading_file';
  ts: number;
  inIframe: boolean;
  isMobile: boolean;
  fileName?: string;
  sizeBytes?: number;
  stage?: 'reading' | 'indexing' | 'analyzing';
  percent?: number;
}

export function detectConstrainedEnvironment(): {
  inIframe: boolean;
  isMobile: boolean;
} {
  let inIframe = false;
  try {
    inIframe = typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    inIframe = true;
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isMobile =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
  return { inIframe, isMobile };
}

export function writeMobilePickerMarker(marker: MobilePickerMarker): void {
  const serialized = JSON.stringify(marker);
  try {
    window.sessionStorage.setItem(PICKER_PENDING_STORAGE_KEY, serialized);
  } catch {
    // Ignore sessionStorage failures
  }
  try {
    window.localStorage.setItem(PICKER_PENDING_STORAGE_KEY, serialized);
  } catch {
    // Ignore localStorage failures
  }
}

export function updateMobilePickerMarkerStage(
  fileName: string,
  sizeBytes: number,
  stage: 'reading' | 'indexing' | 'analyzing',
  percent: number
): void {
  const env = detectConstrainedEnvironment();
  writeMobilePickerMarker({
    kind: 'reading_file',
    ts: Date.now(),
    inIframe: env.inIframe,
    isMobile: env.isMobile,
    fileName,
    sizeBytes,
    stage,
    percent,
  });
}

export function clearMobilePickerMarker(): void {
  try {
    window.sessionStorage.removeItem(PICKER_PENDING_STORAGE_KEY);
    window.sessionStorage.removeItem(LEGACY_PICKER_PENDING_KEY);
  } catch {
    // Ignore sessionStorage failures
  }
  try {
    window.localStorage.removeItem(PICKER_PENDING_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_PICKER_PENDING_KEY);
  } catch {
    // Ignore localStorage failures
  }
}

export function consumeMobilePickerMarker(): MobilePickerMarker | null {
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(PICKER_PENDING_STORAGE_KEY);
  } catch {
    raw = null;
  }

  if (!raw) {
    try {
      raw = window.localStorage.getItem(PICKER_PENDING_STORAGE_KEY);
    } catch {
      raw = null;
    }
  }

  let legacyRaw: string | null = null;
  if (!raw) {
    try {
      legacyRaw = window.sessionStorage.getItem(LEGACY_PICKER_PENDING_KEY);
    } catch {
      legacyRaw = null;
    }
  }

  clearMobilePickerMarker();

  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<MobilePickerMarker>;
      if (
        parsed &&
        (parsed.kind === 'picker_opened' || parsed.kind === 'reading_file') &&
        typeof parsed.ts === 'number'
      ) {
        return {
          kind: parsed.kind,
          ts: parsed.ts,
          inIframe: Boolean(parsed.inIframe),
          isMobile: Boolean(parsed.isMobile),
          fileName: typeof parsed.fileName === 'string' ? parsed.fileName : undefined,
          sizeBytes:
            typeof parsed.sizeBytes === 'number' ? parsed.sizeBytes : undefined,
          stage:
            parsed.stage === 'reading' ||
            parsed.stage === 'indexing' ||
            parsed.stage === 'analyzing'
              ? parsed.stage
              : undefined,
          percent: typeof parsed.percent === 'number' ? parsed.percent : undefined,
        };
      }
    } catch {
      return null;
    }
  }

  if (legacyRaw) {
    const parsedTs = Number(legacyRaw);
    if (Number.isFinite(parsedTs) && parsedTs > 0) {
      const env = detectConstrainedEnvironment();
      return {
        kind: 'picker_opened',
        ts: parsedTs,
        inIframe: env.inIframe,
        isMobile: env.isMobile,
      };
    }
  }

  return null;
}

function getStageLabel(stage: ZipReadProgress['stage'] | undefined): string {
  if (stage === 'indexing') return '2. Descomprimiendo e indexando';
  if (stage === 'analyzing') return '3. Analizando estructura';
  return '1. Leyendo fragmentos';
}

function getProgressHeadline(
  progress: ZipLoadProgressState | null | undefined,
  overallPercent: number
): string {
  if (!progress) return '1. Preparando lectura en fragmentos de 2 MB...';
  const loadedLabel = formatBytesReadable(progress.loadedBytes);
  const totalLabel = formatBytesReadable(progress.totalBytes);
  if (progress.stage === 'reading') {
    if (progress.detail) return progress.detail;
    return progress.totalBytes > 0
      ? `Leyendo fragmentos de 2 MB: ${loadedLabel} / ${totalLabel} (${overallPercent}%)`
      : `Leyendo fragmentos de 2 MB: ${loadedLabel}`;
  }
  if (progress.stage === 'indexing') {
    return (
      progress.detail ||
      `Descomprimiendo entradas (${loadedLabel} / ${totalLabel} · ${overallPercent}%)...`
    );
  }
  return (
    progress.detail ||
    `Analizando estructura (${loadedLabel} / ${totalLabel} · ${overallPercent}%)...`
  );
}

export function DropZone({
  onFileSelected,
  onSelectionError,
  onClearProject,
  onDismissRecoveryNotice,
  isLoading,
  loadingFileInfo,
  loadProgress,
  currentFileName,
  sourceOriginLabel,
  needsReattachZip = false,
  recoveryNotice,
  errorMessage,
}: DropZoneProps) {
  const zipInputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const onFileSelectedRef = useRef(onFileSelected);
  const onSelectionErrorRef = useRef(onSelectionError);
  const isLoadingRef = useRef(isLoading);
  const [isDragging, setIsDragging] = useState(false);
  const activeEnv = useMemo(() => detectConstrainedEnvironment(), []);

  useEffect(() => {
    onFileSelectedRef.current = onFileSelected;
  }, [onFileSelected]);

  useEffect(() => {
    onSelectionErrorRef.current = onSelectionError;
  }, [onSelectionError]);

  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  useEffect(() => {
    const inputEl = inputRef.current;
    if (!inputEl) return;

    const handleNativeCancel = () => {
      clearMobilePickerMarker();
    };

    inputEl.addEventListener('cancel', handleNativeCancel);
    return () => {
      inputEl.removeEventListener('cancel', handleNativeCancel);
    };
  }, []);

  const openFilePicker = useCallback((event?: MouseEvent<HTMLElement>) => {
    if (event) {
      event.stopPropagation();
    }
    if (isLoadingRef.current) return;

    const inputEl = inputRef.current;
    if (!inputEl) {
      onSelectionErrorRef.current?.(
        'No se encontró el control de entrada de archivos en el DOM.'
      );
      return;
    }

    // Synchronous lightweight marker only: no setState and no IndexedDB I/O right before opening mobile picker
    const env = detectConstrainedEnvironment();
    writeMobilePickerMarker({
      kind: 'picker_opened',
      ts: Date.now(),
      inIframe: env.inIframe,
      isMobile: env.isMobile,
    });

    if (inputEl.value !== '') {
      inputEl.value = '';
    }
    inputEl.click();
  }, []);

  const handleContainerClick = useCallback(() => {
    openFilePicker();
  }, [openFilePicker]);

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (isDragging) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (isDragging) {
      setIsDragging(false);
    }
    if (isLoadingRef.current) return;

    const droppedFile = event.dataTransfer.files?.[0];
    if (droppedFile) {
      if (droppedFile.size > MAX_ZIP_SIZE_BYTES) {
        onSelectionErrorRef.current?.(
          `El archivo "${droppedFile.name}" pesa ${formatBytesReadable(droppedFile.size)} (${droppedFile.size.toLocaleString('es-ES')} bytes) y supera el límite máximo de ${MAX_ZIP_SIZE_LABEL}.`
        );
        return;
      }
      writeMobilePickerMarker({
        kind: 'reading_file',
        ts: Date.now(),
        inIframe: activeEnv.inIframe,
        isMobile: activeEnv.isMobile,
        fileName: droppedFile.name || 'proyecto.zip',
        sizeBytes: droppedFile.size,
        stage: 'reading',
        percent: 0,
      });
      void onFileSelectedRef.current(droppedFile);
    }
  };

  const handleInputChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const inputEl = event.currentTarget;
      const selectedFile =
        event.target.files?.[0] ?? inputEl.files?.[0] ?? null;

      clearMobilePickerMarker();
      const env = detectConstrainedEnvironment();

      if (!selectedFile) {
        if (inputEl.value !== '') {
          inputEl.value = '';
        }
        onSelectionErrorRef.current?.(
          env.inIframe || env.isMobile
            ? 'El selector regresó con onChange pero el <input> NO recibió files[0] (el navegador móvil o el iframe del Preview descartó la selección). Si el .zip supera 20–30 MB, abre AutoBuilder Studio en una pestaña/ventana completa o desde escritorio.'
            : 'El selector de archivos regresó sin entregar ningún archivo (el <input> no recibió files[0]). Asegúrate de elegir un .zip local desde Descargas.'
        );
        return;
      }

      const exactBytesLabel = `${formatBytesReadable(selectedFile.size)} (${selectedFile.size.toLocaleString('es-ES')} bytes)`;

      if (selectedFile.size === 0) {
        if (inputRef.current) {
          inputRef.current.value = '';
        }
        onSelectionErrorRef.current?.(
          `El <input> recibió files[0] para "${selectedFile.name}", pero llegó vacío con tamaño exacto 0 bytes (el navegador o gestor de descargas en la nube descartó el contenido). Descarga el .zip localmente o prueba en una pestaña/ventana completa o escritorio.`
        );
        return;
      }

      if (selectedFile.size > MAX_ZIP_SIZE_BYTES) {
        if (inputRef.current) {
          inputRef.current.value = '';
        }
        onSelectionErrorRef.current?.(
          `El <input> recibió files[0] para "${selectedFile.name}" (${exactBytesLabel}), pero excede el límite máximo soportado de ${MAX_ZIP_SIZE_LABEL}.`
        );
        return;
      }

      writeMobilePickerMarker({
        kind: 'reading_file',
        ts: Date.now(),
        inIframe: env.inIframe,
        isMobile: env.isMobile,
        fileName: selectedFile.name || 'proyecto.zip',
        sizeBytes: selectedFile.size,
      });

      try {
        await onFileSelectedRef.current(selectedFile);
      } catch (err) {
        console.error('[AutoBuilder] Error procesando el archivo seleccionado:', err);
        const errName = err instanceof Error ? err.name : 'FileSelectError';
        const errMsg =
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar la lectura del archivo seleccionado.';
        const largeMobileHint =
          (env.inIframe || env.isMobile) &&
          selectedFile.size >= CONSTRAINED_MOBILE_FILE_THRESHOLD_BYTES
            ? ' En entornos móviles o iframe embebido (Preview), archivos mayores a 20–30 MB pueden fallar por límite de memoria; prueba en una pestaña/ventana completa o escritorio.'
            : '';
        onSelectionErrorRef.current?.(
          `[${errName}] ${errMsg} — Archivo: "${selectedFile.name}" (${exactBytesLabel}). El <input> SÍ recibió files[0], pero falló la lectura.${largeMobileHint}`
        );
      } finally {
        clearMobilePickerMarker();
        if (inputRef.current && inputRef.current.value !== '') {
          inputRef.current.value = '';
        }
      }
    },
    []
  );

  const progressPercent = loadProgress
    ? Math.min(
        100,
        Math.max(
          0,
          loadProgress.stage === 'reading'
            ? Math.round(loadProgress.percent * 0.45)
            : loadProgress.stage === 'indexing'
            ? 45 + Math.round(loadProgress.percent * 0.3)
            : 75 + Math.round(loadProgress.percent * 0.25)
        )
      )
    : 2;

  const activeLoadingName =
    loadingFileInfo?.name ?? loadProgress?.fileName ?? 'proyecto.zip';
  const activeLoadingSize =
    loadingFileInfo?.sizeBytes ?? loadProgress?.totalBytes ?? 0;
  const activeLoadedBytes = loadProgress?.loadedBytes ?? 0;
  const activeStage = loadProgress?.stage ?? 'reading';
  const showConstrainedLargeHint =
    isLoading &&
    (activeEnv.inIframe || activeEnv.isMobile) &&
    activeLoadingSize >= CONSTRAINED_MOBILE_FILE_THRESHOLD_BYTES;

  const stageSteps: Array<{ id: ZipReadProgress['stage']; label: string }> = [
    { id: 'reading', label: '1. Leyendo fragmentos' },
    { id: 'indexing', label: '2. Descomprimiendo' },
    { id: 'analyzing', label: '3. Analizando' },
  ];
  const activeStageIndex = stageSteps.findIndex((s) => s.id === activeStage);

  return (
    <section id="cargar-zip" className="w-full">
      <input
        id={zipInputId}
        ref={inputRef}
        type="file"
        accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream,*/*"
        disabled={isLoading}
        onChange={handleInputChange}
        aria-label="Seleccionar archivo ZIP del proyecto"
        className="fixed -left-[9999px] top-0 h-px w-px opacity-0"
      />

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleContainerClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openFilePicker();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="Zona para arrastrar o seleccionar el archivo ZIP del proyecto"
        className={`group relative rounded-xl border transition-colors duration-200 px-6 py-8 sm:px-10 sm:py-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00E5FF] ${
          isLoading
            ? 'cursor-wait border-[#00E5FF]/75 bg-[#0D1626] neon-glow-cyan'
            : isDragging
            ? 'cursor-pointer border-[#00E5FF] bg-[#00E5FF]/[0.07] neon-glow-cyan'
            : 'cursor-pointer border-slate-800 bg-[#0F1623] hover:border-[#00E5FF]/55 hover:bg-[#121B2B]'
        }`}
      >
        {isLoading ? (
          <div
            role="status"
            aria-live="polite"
            onClick={(e) => e.stopPropagation()}
            className="space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#00E5FF]/60 bg-[#00E5FF]/15 text-[#00E5FF]">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#A3E635] animate-pulse shrink-0" />
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#00E5FF]">
                      Carga activa en curso
                    </span>
                  </div>
                  <h2 className="text-base sm:text-lg font-semibold text-slate-50 truncate">
                    {activeLoadingName}
                  </h2>
                </div>
              </div>

              <div className="flex items-baseline gap-3 font-mono shrink-0">
                <span className="text-xs text-slate-300 tabular-nums">
                  {activeLoadingSize > 0
                    ? `${formatBytesReadable(activeLoadedBytes)} / ${formatBytesReadable(activeLoadingSize)}`
                    : formatBytesReadable(activeLoadingSize)}
                </span>
                <span className="text-2xl font-bold text-[#00E5FF] tabular-nums">
                  {progressPercent}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {stageSteps.map((step, idx) => {
                const isDone = idx < activeStageIndex;
                const isCurrent = idx === activeStageIndex;
                return (
                  <div
                    key={step.id}
                    className={`rounded-lg border px-3 py-2 text-xs font-mono flex items-center justify-between gap-2 ${
                      isCurrent
                        ? 'border-[#00E5FF]/70 bg-[#00E5FF]/12 text-[#00E5FF] font-semibold'
                        : isDone
                        ? 'border-[#A3E635]/50 bg-[#A3E635]/10 text-[#A3E635]'
                        : 'border-slate-800 bg-[#090D16] text-slate-500'
                    }`}
                  >
                    <span>{step.label}</span>
                    <span>{isDone ? 'OK' : isCurrent ? 'Activo' : 'Espera'}</span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <span className="text-slate-200">{getStageLabel(activeStage)}</span>
                <span className="text-slate-400 tabular-nums">
                  {activeLoadingSize > 0
                    ? `${formatBytesReadable(activeLoadedBytes)} / ${formatBytesReadable(activeLoadingSize)} (${activeLoadingSize.toLocaleString('es-ES')} bytes)`
                    : 'Calculando tamaño...'}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-3 w-full overflow-hidden rounded-md border border-slate-700 bg-[#080C14]"
              >
                <div
                  className="h-full bg-[#00E5FF] transition-all duration-150"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <p className="text-xs font-mono text-[#00E5FF]/90 break-words">
                {getProgressHeadline(loadProgress, progressPercent)}
              </p>
            </div>

            {showConstrainedLargeHint && (
              <p className="rounded-md border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-[11px] font-mono text-amber-300 leading-relaxed">
                El &lt;input&gt; recibió files[0] ({formatBytesReadable(activeLoadingSize)} / {activeLoadingSize.toLocaleString('es-ES')} bytes). Entorno móvil/iframe detectado: si el navegador recarga durante la lectura, se avisará al volver y puedes abrir en pestaña completa o escritorio.
              </p>
            )}
          </div>
        ) : (
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="flex items-start gap-5 min-w-0 flex-1">
            <div
              className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-lg border transition-colors duration-200 ${
                isDragging
                  ? 'border-[#00E5FF] bg-[#00E5FF]/15 text-[#00E5FF]'
                  : 'border-slate-700/80 bg-[#090E17] text-[#00E5FF] group-hover:border-[#00E5FF]/60'
              }`}
            >
              <FileArchive className="h-6 w-6" />
            </div>

            <div className="space-y-2 min-w-0 flex-1">
              <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-50 break-words">
                {currentFileName
                  ? `Proyecto cargado: ${currentFileName}`
                  : 'Arrastra o selecciona el archivo .zip de tu proyecto'}
              </h2>

              {currentFileName && sourceOriginLabel ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[#00E5FF] font-mono break-all">
                    <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                    <span>Origen: {sourceOriginLabel}</span>
                  </div>
                  {needsReattachZip && (
                    <p className="text-xs text-amber-300 font-mono">
                      Sesión restaurada desde IndexedDB: vuelve a seleccionar el archivo .zip para habilitar compilación o descarga local.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
                  Lectura directa por fragmentos de bajo consumo de RAM hasta{' '}
                  <span className="font-mono text-[#00E5FF] font-semibold">
                    {MAX_ZIP_SIZE_LABEL}
                  </span>{' '}
                  para detectar{' '}
                  <span className="font-mono text-slate-200">package.json</span>,{' '}
                  <span className="font-mono text-slate-200">index.html</span> y{' '}
                  <span className="font-mono text-slate-200">android/</span>.
                </p>
              )}
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-3 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={openFilePicker}
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#00E5FF] px-5 py-2.5 text-sm font-semibold text-[#041019] transition-colors duration-150 hover:bg-[#4FF0FF] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              <span>
                {needsReattachZip
                  ? 'Volver a seleccionar .zip'
                  : currentFileName
                  ? 'Cambiar archivo ZIP'
                  : 'Seleccionar .zip (hasta 1 GB)'}
              </span>
            </button>

            {currentFileName && onClearProject && (
              <button
                type="button"
                onClick={onClearProject}
                disabled={isLoading}
                className="inline-flex items-center gap-2 rounded-lg border border-rose-500/50 bg-rose-950/25 px-4 py-2.5 text-sm font-medium text-rose-200 transition-colors duration-150 hover:border-rose-400 hover:bg-rose-950/45 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                <span>Borrar / Limpiar proyecto</span>
              </button>
            )}
          </div>
        </div>
        )}

        {recoveryNotice && (
          <div
            role="status"
            onClick={(e) => e.stopPropagation()}
            className="mt-5 flex items-start justify-between gap-3 rounded-lg border border-[#00E5FF]/40 bg-[#00E5FF]/[0.07] p-4 text-sm text-slate-100"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Info className="h-4 w-4 text-[#00E5FF] shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0 break-words">
                <p className="font-semibold text-[#00E5FF]">
                  Estado tras recarga del navegador / Preview
                </p>
                <p className="text-xs font-mono text-slate-200 leading-relaxed">
                  {recoveryNotice}
                </p>
              </div>
            </div>
            {onDismissRecoveryNotice && (
              <button
                type="button"
                onClick={onDismissRecoveryNotice}
                className="rounded-md border border-[#00E5FF]/40 bg-[#090D16] px-2.5 py-1 text-[11px] font-medium text-[#00E5FF] hover:bg-[#00E5FF]/15 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cerrar aviso
              </button>
            )}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            onClick={(e) => e.stopPropagation()}
            className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-500/45 bg-rose-950/35 p-4 text-sm text-rose-200"
          >
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0 break-words">
              <p className="font-semibold text-rose-100">
                No se pudo cargar el archivo ZIP
              </p>
              <p className="text-xs font-mono text-rose-200/95 leading-relaxed">
                {errorMessage}
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

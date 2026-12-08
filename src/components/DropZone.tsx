import {
  useCallback,
  useEffect,
  useId,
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
} from 'lucide-react';
import type { ZipReadProgress } from '../utils/zipAnalyzer';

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
  isLoading: boolean;
  loadingFileInfo?: LoadingFileInfo | null;
  loadProgress?: ZipLoadProgressState | null;
  currentFileName: string | null;
  sourceOriginLabel?: string | null;
  errorMessage: string | null;
}

export const PICKER_PENDING_STORAGE_KEY = 'autobuilder_mobile_picker_pending';

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function getProgressHeadline(progress: ZipLoadProgressState | null | undefined): string {
  if (!progress) return 'Leyendo y analizando ZIP...';
  if (progress.stage === 'reading') {
    const loadedLabel = formatFileSize(progress.loadedBytes);
    const totalLabel = formatFileSize(progress.totalBytes);
    return progress.totalBytes > 0
      ? `Leyendo archivo... ${loadedLabel} / ${totalLabel} (${progress.percent}%)`
      : `Leyendo archivo... ${loadedLabel}`;
  }
  if (progress.stage === 'decompressing') {
    return `Descomprimiendo ZIP... (${formatFileSize(progress.totalBytes)})`;
  }
  return 'Analizando estructura y assets del proyecto...';
}

export function DropZone({
  onFileSelected,
  onSelectionError,
  onClearProject,
  isLoading,
  loadingFileInfo,
  loadProgress,
  currentFileName,
  sourceOriginLabel,
  errorMessage,
}: DropZoneProps) {
  const zipInputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const selectedFileRef = useRef<File | null>(null);
  const onFileSelectedRef = useRef(onFileSelected);
  const onSelectionErrorRef = useRef(onSelectionError);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    onFileSelectedRef.current = onFileSelected;
  }, [onFileSelected]);

  useEffect(() => {
    onSelectionErrorRef.current = onSelectionError;
  }, [onSelectionError]);

  useEffect(() => {
    const inputEl = inputRef.current;
    if (!inputEl) return;

    const handleNativeCancel = () => {
      try {
        window.sessionStorage.removeItem(PICKER_PENDING_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    };

    inputEl.addEventListener('cancel', handleNativeCancel);
    return () => {
      inputEl.removeEventListener('cancel', handleNativeCancel);
    };
  }, []);

  const openFilePicker = useCallback(
    (event?: MouseEvent<HTMLElement>) => {
      if (event) {
        event.stopPropagation();
      }
      if (isLoading) return;

      const inputEl = inputRef.current;
      if (!inputEl) {
        onSelectionErrorRef.current?.(
          'No se encontró el control de entrada de archivos en el DOM.'
        );
        return;
      }

      try {
        window.sessionStorage.setItem(
          PICKER_PENDING_STORAGE_KEY,
          String(Date.now())
        );
      } catch {
        // Ignore storage errors
      }

      // Reset before opening so selecting the same file on mobile always triggers onChange
      inputEl.value = '';
      inputEl.click();
    },
    [isLoading]
  );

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
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (isLoading) return;

    const droppedFile = event.dataTransfer.files?.[0];
    if (droppedFile) {
      selectedFileRef.current = droppedFile;
      void onFileSelectedRef.current(droppedFile);
    }
  };

  const handleInputChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const inputEl = event.currentTarget;
      const selectedFile =
        event.target.files?.[0] ?? inputEl.files?.[0] ?? null;

      try {
        window.sessionStorage.removeItem(PICKER_PENDING_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }

      if (!selectedFile) {
        inputEl.value = '';
        onSelectionErrorRef.current?.(
          'El selector de archivos regresó sin entregar ningún archivo (files[0] vacío). Asegúrate de elegir un .zip local desde Descargas.'
        );
        return;
      }

      selectedFileRef.current = selectedFile;

      try {
        await onFileSelectedRef.current(selectedFile);
      } catch (err) {
        console.error('[AutoBuilder] Error procesando el archivo seleccionado:', err);
        const errName = err instanceof Error ? err.name : 'FileSelectError';
        const errMsg =
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar la lectura del archivo seleccionado.';
        onSelectionErrorRef.current?.(
          `[${errName}] ${errMsg} (Archivo: ${selectedFile.name}, ${formatFileSize(selectedFile.size)})`
        );
      } finally {
        if (inputRef.current) {
          inputRef.current.value = '';
        }
      }
    },
    []
  );

  const progressPercent = loadProgress
    ? loadProgress.stage === 'reading'
      ? Math.max(2, Math.round(loadProgress.percent * 0.7))
      : loadProgress.stage === 'decompressing'
      ? 85
      : 95
    : 15;

  return (
    <section id="cargar-zip" className="w-full">
      <input
        id={zipInputId}
        ref={inputRef}
        type="file"
        accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream,*/*"
        disabled={isLoading}
        onChange={(e) => void handleInputChange(e)}
        aria-label="Seleccionar archivo ZIP del proyecto"
        className="fixed -left-[9999px] top-0 h-px w-px opacity-0"
      />

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => openFilePicker()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openFilePicker();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="Zona para arrastrar o seleccionar el archivo ZIP del proyecto"
        className={`group relative cursor-pointer rounded-xl border transition-colors duration-200 px-6 py-10 sm:px-10 sm:py-12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00E5FF] ${
          isDragging
            ? 'border-[#00E5FF] bg-[#00E5FF]/[0.07] neon-glow-cyan'
            : 'border-slate-800 bg-[#0F1623] hover:border-[#00E5FF]/55 hover:bg-[#121B2B]'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="flex items-start gap-5 min-w-0 flex-1">
            <div
              className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-lg border transition-colors duration-200 ${
                isDragging || isLoading
                  ? 'border-[#00E5FF] bg-[#00E5FF]/15 text-[#00E5FF]'
                  : 'border-slate-700/80 bg-[#090E17] text-[#00E5FF] group-hover:border-[#00E5FF]/60'
              }`}
            >
              {isLoading ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <FileArchive className="h-6 w-6" />
              )}
            </div>

            <div className="space-y-2 min-w-0 flex-1">
              <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-50 break-words">
                {isLoading
                  ? getProgressHeadline(loadProgress)
                  : currentFileName
                  ? `Proyecto cargado: ${currentFileName}`
                  : 'Arrastra o selecciona el archivo .zip de tu proyecto'}
              </h2>

              {isLoading && (loadingFileInfo || loadProgress) ? (
                <div className="space-y-2 max-w-xl">
                  <p className="text-xs sm:text-sm text-[#00E5FF] font-mono break-all">
                    {loadProgress?.stage === 'decompressing'
                      ? `Descomprimiendo ZIP en memoria: ${loadProgress.fileName} (${formatFileSize(loadProgress.totalBytes)})...`
                      : loadProgress?.stage === 'analyzing'
                      ? `Inspeccionando archivos y assets de ${loadProgress.fileName}...`
                      : `Archivo: ${loadingFileInfo?.name ?? loadProgress?.fileName ?? 'proyecto.zip'} (${formatFileSize(loadingFileInfo?.sizeBytes ?? loadProgress?.totalBytes ?? 0)})`}
                  </p>
                  <div
                    role="progressbar"
                    aria-valuenow={progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 w-full overflow-hidden rounded-md border border-slate-800 bg-[#080C14]"
                  >
                    <div
                      className="h-full bg-[#00E5FF] transition-all duration-150"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              ) : currentFileName && sourceOriginLabel ? (
                <div className="flex items-center gap-2 text-xs text-[#00E5FF] font-mono break-all">
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>Origen: {sourceOriginLabel}</span>
                </div>
              ) : (
                <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
                  Lectura directa en el navegador con JSZip para detectar{' '}
                  <span className="font-mono text-slate-200">package.json</span>,{' '}
                  <span className="font-mono text-slate-200">index.html</span> y{' '}
                  <span className="font-mono text-slate-200">android/</span>. Sube el archivo{' '}
                  <span className="font-mono text-slate-200">.zip</span> real de tu proyecto desde celular o escritorio.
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
                {isLoading
                  ? 'Procesando ZIP...'
                  : currentFileName
                  ? 'Cambiar archivo ZIP'
                  : 'Seleccionar .zip'}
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

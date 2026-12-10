import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Archive,
  Clock,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  FolderOpen,
  HardDriveUpload,
  History,
  Layers,
  MonitorCog,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  Terminal,
  Trash2,
  Upload,
  Wrench,
  XCircle,
} from 'lucide-react';
import { Win7AgentsPanel } from './Win7AgentsPanel';
import { formatBytesReadable } from '../utils/chunkedZip';
import { loadGitHubConfig } from '../utils/githubCompiler';
import {
  openOrShareSavedFile,
  resaveCompiledFileCopy,
  subscribeSavedFiles,
  type SavedFileRecord,
} from '../utils/universalFileSaver';
import {
  analyzeWindowsProgramForWin7,
  WIN7_SUPPORTED_INPUT_LABEL,
} from '../utils/win7PortAnalyzer';
import {
  planWin7FileChunks,
  processOrUploadWin7Port,
  shouldUseWin7ChunkedMode,
  WIN7_RECOMMENDED_MAX_FILE_BYTES,
} from '../utils/win7PortChunkUploader';
import {
  previewWin7PortPackage,
} from '../utils/win7PortPackager';
import {
  appendWin7PortHistory,
  clearWin7UploadSession,
  findResumableWin7SessionSync,
  formatWin7PortDate,
  loadWin7LargeFileConfigSync,
  loadWin7PortHistory,
  loadWin7PortHistorySync,
  loadWin7PortLogsSync,
  loadWin7UploadSession,
  normalizeWin7PortVersion,
  removeWin7PortHistoryRecord,
  saveWin7LargeFileConfigSync,
  saveWin7PortLogsSync,
} from '../utils/win7PortPersistence';
import type {
  Win7ChunkUploadProgress,
  Win7ChunkUploadSession,
  Win7LargeFileConfig,
  Win7PortAnalysisResult,
  Win7PortHistoryRecord,
  Win7PortLogEntry,
  Win7ShimOptions,
  Win7UploadTarget,
} from '../types/win7Port';

function createLogEntry(
  level: Win7PortLogEntry['level'],
  message: string,
  detail?: string
): Win7PortLogEntry {
  const now = new Date();
  const timestamp = now.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return {
    id: `w7log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp,
    level,
    message,
    detail,
  };
}

const THRESHOLD_PRESETS = [
  { label: '512 MB', bytes: 512 * 1024 * 1024 },
  { label: '1 GB', bytes: 1024 * 1024 * 1024 },
  { label: '2 GB (Recomendado)', bytes: 2 * 1024 * 1024 * 1024 },
];

const CHUNK_SIZE_PRESETS = [
  { label: '64 MB / parte', bytes: 64 * 1024 * 1024 },
  { label: '128 MB / parte', bytes: 128 * 1024 * 1024 },
  { label: '256 MB / parte (Estándar)', bytes: 256 * 1024 * 1024 },
  { label: '512 MB / parte', bytes: 512 * 1024 * 1024 },
];

export function Win7PortPanel() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pauseRequestedRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<Win7PortAnalysisResult | null>(null);
  const [shimOptions, setShimOptions] = useState<Win7ShimOptions | null>(null);
  const [largeFileConfig, setLargeFileConfig] = useState<Win7LargeFileConfig>(() =>
    loadWin7LargeFileConfigSync()
  );
  const [resumableSession, setResumableSession] =
    useState<Win7ChunkUploadSession | null>(null);
  const [transferProgress, setTransferProgress] =
    useState<Win7ChunkUploadProgress | null>(null);
  const [selectedPreviewPath, setSelectedPreviewPath] = useState<string>(
    'Lanzar-Win7-Compat.bat'
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isPackaging, setIsPackaging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastPackageNotice, setLastPackageNotice] = useState<string | null>(null);
  const [lastSavedWin7File, setLastSavedWin7File] = useState<SavedFileRecord | null>(null);
  const isPackagingRef = useRef(false);
  isPackagingRef.current = isPackaging;
  const [history, setHistory] = useState<Win7PortHistoryRecord[]>(() =>
    loadWin7PortHistorySync()
  );
  const [historyQuery, setHistoryQuery] = useState('');
  const [logs, setLogs] = useState<Win7PortLogEntry[]>(() =>
    loadWin7PortLogsSync()
  );

  const connectedGitHub = loadGitHubConfig();

  useEffect(() => {
    let cancelled = false;
    const unsubscribeSaved = subscribeSavedFiles((saved) => {
      if (!cancelled && isPackagingRef.current) {
        setLastSavedWin7File(saved);
      }
    });
    void loadWin7PortHistory().then((hydrated) => {
      if (!cancelled && hydrated.length > 0) {
        setHistory(hydrated);
      }
    });
    void loadWin7UploadSession().then((savedSession) => {
      if (!cancelled && savedSession && savedSession.status !== 'completed') {
        const hasPending = savedSession.parts.some((p) => p.status !== 'completed');
        if (hasPending) {
          setResumableSession(savedSession);
        }
      }
    });
    return () => {
      cancelled = true;
      unsubscribeSaved();
    };
  }, []);

  const pushLog = (
    level: Win7PortLogEntry['level'],
    message: string,
    detail?: string
  ) => {
    setLogs((prev) => {
      const next = saveWin7PortLogsSync([
        createLogEntry(level, message, detail),
        ...prev,
      ]);
      return next;
    });
  };

  const packagePreview = useMemo(() => {
    if (!analysis || !shimOptions) return null;
    return previewWin7PortPackage(analysis, shimOptions);
  }, [analysis, shimOptions]);

  const activePreviewFile = useMemo(() => {
    if (!packagePreview || packagePreview.generatedPreviews.length === 0) {
      return null;
    }
    return (
      packagePreview.generatedPreviews.find(
        (f) => f.path === selectedPreviewPath
      ) ?? packagePreview.generatedPreviews[0]
    );
  }, [packagePreview, selectedPreviewPath]);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (r) =>
        r.programName.toLowerCase().includes(q) ||
        r.sourceFileName.toLowerCase().includes(q) ||
        r.generatedPackageName.toLowerCase().includes(q) ||
        r.arch.toLowerCase().includes(q)
    );
  }, [history, historyQuery]);

  const chunkPlanSummary = useMemo(() => {
    if (!sourceFile || !analysis) return null;
    const isChunked = shouldUseWin7ChunkedMode(
      sourceFile.size,
      largeFileConfig.thresholdBytes
    );
    const partsCount = isChunked
      ? Math.max(1, Math.ceil(sourceFile.size / largeFileConfig.chunkSizeBytes))
      : 1;
    const sampleParts = isChunked
      ? planWin7FileChunks({
          fileSizeBytes: sourceFile.size,
          chunkSizeBytes: largeFileConfig.chunkSizeBytes,
          programName: shimOptions?.programName || analysis.programName,
          portVersion: shimOptions?.portVersion || '1.0.0',
        })
      : [];
    return {
      isChunked,
      partsCount,
      exceedsRecommended5Gb: sourceFile.size > WIN7_RECOMMENDED_MAX_FILE_BYTES,
      sampleFirstPart: sampleParts[0]?.partFileName ?? null,
    };
  }, [sourceFile, analysis, largeFileConfig, shimOptions]);

  const matchingResumableSession = useMemo(() => {
    if (!sourceFile) return null;
    if (
      resumableSession &&
      resumableSession.fileName === sourceFile.name &&
      resumableSession.fileSizeBytes === sourceFile.size &&
      resumableSession.chunkSizeBytes === largeFileConfig.chunkSizeBytes &&
      resumableSession.uploadTarget === largeFileConfig.uploadTarget &&
      resumableSession.parts.some((p) => p.status !== 'completed')
    ) {
      return resumableSession;
    }
    return findResumableWin7SessionSync(
      sourceFile.name,
      sourceFile.size,
      largeFileConfig.chunkSizeBytes,
      largeFileConfig.uploadTarget
    );
  }, [sourceFile, resumableSession, largeFileConfig]);

  const updateLargeFileConfig = (patch: Partial<Win7LargeFileConfig>) => {
    setLargeFileConfig((prev) => saveWin7LargeFileConfigSync({ ...prev, ...patch }));
  };

  const handleAnalyzeFile = async (file: File) => {
    const lower = (file.name || '').toLowerCase();
    if (
      !lower.endsWith('.exe') &&
      !lower.endsWith('.dll') &&
      !lower.endsWith('.zip')
    ) {
      const msg =
        'Formato no soportado en Port Windows 7. Selecciona un archivo .exe, .dll o .zip con el programa de Windows 10/11.';
      setErrorMessage(msg);
      pushLog('error', msg, `Archivo recibido: ${file.name}`);
      return;
    }

    setIsAnalyzing(true);
    setErrorMessage(null);
    setLastPackageNotice(null);
    setTransferProgress(null);

    const willSplit = shouldUseWin7ChunkedMode(
      file.size,
      largeFileConfig.thresholdBytes
    );
    pushLog(
      'info',
      `Analizando binario/paquete "${file.name}" (${formatBytesReadable(file.size)})`,
      willSplit
        ? `Supera umbral (${formatBytesReadable(largeFileConfig.thresholdBytes)}): se activará división automática en partes de ${formatBytesReadable(largeFileConfig.chunkSizeBytes)}.`
        : 'Dentro del umbral normal: se procesará de forma directa sin dividir.'
    );

    try {
      const result = await analyzeWindowsProgramForWin7(file);
      setSourceFile(file);
      setAnalysis(result);
      setShimOptions(result.recommendedShims);
      setSelectedPreviewPath('Lanzar-Win7-Compat.bat');

      const pendingResume = findResumableWin7SessionSync(
        file.name,
        file.size,
        largeFileConfig.chunkSizeBytes,
        largeFileConfig.uploadTarget
      );
      if (pendingResume) {
        setResumableSession(pendingResume);
        const doneCount = pendingResume.parts.filter(
          (p) => p.status === 'completed'
        ).length;
        pushLog(
          'warn',
          `Sesión previa recuperable detectada para "${file.name}": ${doneCount}/${pendingResume.totalParts} partes completadas.`
        );
      }

      pushLog(
        result.blockerCount > 0 ? 'warn' : 'success',
        `Auditoría completada: ${result.programName} (${result.peInfo?.arch.toUpperCase() || 'WIN'} · ${result.warningCount} avisos, ${result.blockerCount} bloqueantes)`,
        result.readinessSummary
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo analizar el ejecutable/paquete para Windows 7.';
      setErrorMessage(msg);
      pushLog('error', 'Error analizando programa de Windows 10/11', msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void handleAnalyzeFile(file);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleAnalyzeFile(file);
    }
  };

  const handleResetModule = () => {
    if (isPackaging) return;
    setSourceFile(null);
    setAnalysis(null);
    setShimOptions(null);
    setErrorMessage(null);
    setLastPackageNotice(null);
    setTransferProgress(null);
    pushLog('info', 'Espacio de Port Windows 7 reiniciado.');
  };

  const handlePauseTransfer = () => {
    pauseRequestedRef.current = true;
    abortControllerRef.current?.abort();
    pushLog(
      'warn',
      'Pausa solicitada por el usuario. Guardando progreso de partes completadas...'
    );
  };

  const handleDiscardSavedSession = async () => {
    await clearWin7UploadSession();
    setResumableSession(null);
    setTransferProgress(null);
    pushLog('info', 'Sesión fragmentada guardada descartada; la próxima subida iniciará desde la parte 1.');
  };

  const handleGeneratePortPackage = async (resumeExisting = false) => {
    if (!sourceFile || !analysis || !shimOptions) return;

    const cleanVersion = normalizeWin7PortVersion(shimOptions.portVersion);
    const normalizedOptions: Win7ShimOptions = {
      ...shimOptions,
      programName: shimOptions.programName.trim() || analysis.programName,
      portVersion: cleanVersion,
    };
    if (cleanVersion !== shimOptions.portVersion) {
      setShimOptions(normalizedOptions);
    }

    pauseRequestedRef.current = false;
    abortControllerRef.current = new AbortController();
    setIsPackaging(true);
    setErrorMessage(null);
    setLastPackageNotice(null);

    const isChunked = shouldUseWin7ChunkedMode(
      sourceFile.size,
      largeFileConfig.thresholdBytes
    );
    pushLog(
      'info',
      isChunked
        ? `${resumeExisting ? 'Reanudando' : 'Iniciando'} división y subida por partes de "${normalizedOptions.programName}" (${formatBytesReadable(sourceFile.size)})...`
        : `Generando Port Windows 7 directo para "${normalizedOptions.programName}" (v${cleanVersion})...`
    );

    try {
      const outcome = await processOrUploadWin7Port({
        sourceFile,
        analysis,
        options: normalizedOptions,
        largeFileConfig,
        resumeSession: resumeExisting ? matchingResumableSession : null,
        onProgress: (snap) => {
          setTransferProgress(snap);
          if (snap.session) {
            setResumableSession(snap.session);
          }
        },
        onLog: (lvl, msg, detail) => pushLog(lvl, msg, detail),
        control: {
          isPauseRequested: () => pauseRequestedRef.current,
          abortController: abortControllerRef.current,
        },
      });

      if (outcome.paused) {
        if (outcome.session) {
          setResumableSession(outcome.session);
        }
        const doneParts =
          outcome.session?.parts.filter((p) => p.status === 'completed').length ?? 0;
        const notice = `Transferencia pausada con ${doneParts} de ${outcome.totalParts} partes completadas. Puedes reanudar sin reiniciar desde cero.`;
        setLastPackageNotice(notice);
        pushLog('warn', notice);
        return;
      }

      setResumableSession(null);
      const nowIso = new Date().toISOString();
      const newRecord: Win7PortHistoryRecord = {
        id: `win7_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        programName: normalizedOptions.programName,
        sourceFileName: analysis.fileName,
        primaryExecutableName: analysis.primaryExecutableName,
        arch: analysis.peInfo?.arch ?? 'unknown',
        detectedOsLabel: analysis.peInfo?.detectedOsLabel ?? 'Windows 10/11',
        portVersion: cleanVersion,
        readinessStatus: analysis.readinessStatus,
        blockerCount: analysis.blockerCount,
        warningCount: analysis.warningCount,
        generatedPackageName: outcome.packageFileName,
        appliedShimsSummary: outcome.appliedShimsSummary,
        createdAt: nowIso,
        createdDisplay: formatWin7PortDate(nowIso),
        sourceSizeBytes: sourceFile.size,
        transferMode: outcome.mode,
        totalParts: outcome.totalParts,
        chunkSizeBytes: outcome.chunkSizeBytes,
        thresholdBytes: outcome.thresholdBytes,
        manifestFileName: outcome.manifestFileName,
        uploadTarget: largeFileConfig.uploadTarget,
        releaseTag: outcome.releaseTag,
        releaseUrl: outcome.releaseUrl,
        assemblyReady: true,
      };

      const nextHistory = await appendWin7PortHistory(history, newRecord);
      setHistory(nextHistory);

      const okMsg =
        outcome.mode === 'chunked'
          ? `Port Windows 7 completado en ${outcome.totalParts} partes + manifiesto SHA-256 (${outcome.manifestFileName}). Listo para ensamblaje.`
          : `Paquete Port Windows 7 completado en modo directo: ${outcome.packageFileName}.`;
      setLastPackageNotice(okMsg);
      pushLog('success', okMsg, outcome.releaseUrl ?? undefined);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo procesar o subir el port para Windows 7.';
      setErrorMessage(msg);
      pushLog('error', 'Error en empaquetado/subida Port Windows 7', msg);
    } finally {
      setIsPackaging(false);
      abortControllerRef.current = null;
    }
  };

  const handleRemoveHistoryRecord = async (id: string) => {
    const next = await removeWin7PortHistoryRecord(history, id);
    setHistory(next);
    pushLog('info', 'Registro eliminado del historial independiente de Port Windows 7.');
  };

  const handleClearLogs = () => {
    const cleared = saveWin7PortLogsSync([]);
    setLogs(cleared);
  };

  return (
    <section
      id="port-win7"
      aria-label="Segmento B: Port Windows 7"
      className="space-y-8"
    >
      {/* Segment B Header & Isolation Context */}
      <div className="rounded-xl border border-amber-500/30 bg-[#0F1623] p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-amber-300">
              <MonitorCog className="h-4 w-4 shrink-0" />
              <span>Segmento B · Marea Mutante Estudio · Módulo Independiente</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-slate-400">
                Aislado de AutoBuild APK, Keystore Android e historial móvil
              </span>
            </div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-50 text-balance">
              Port Windows 10/11 hacia ejecutable PC Windows 7 SP1 (.exe)
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Carga un ejecutable (<span className="font-mono text-slate-200">.exe</span>,{' '}
              <span className="font-mono text-slate-200">.dll</span>) o paquete{' '}
              <span className="font-mono text-slate-200">.zip</span> de Windows 10/11 para auditar
              sus DLLs, generar shims C compatibles, redirección{' '}
              <span className="font-mono text-slate-200">.local</span>, manifiesto Win7 y salida
              ejecutable standalone en PC (coordinada con{' '}
              <span className="font-mono text-slate-200">.github/workflows/build-exe.yml</span>).
            </p>
          </div>

          {analysis && (
            <button
              type="button"
              onClick={handleResetModule}
              disabled={isAnalyzing || isPackaging}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#090D16] px-4 py-2 text-xs font-medium text-slate-200 hover:border-amber-400/50 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Limpiar Port Win7</span>
            </button>
          )}
        </div>

        <div className="border-t border-slate-800/80 pt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-300">
          <span>
            <strong className="text-amber-300">Prueba directa en PC (sin navegador):</strong>{' '}
            descomprime el paquete generado junto a tu <span className="font-mono text-slate-100">.exe</span> (o reensambla partes con <span className="font-mono text-slate-100">Reconstruir-Port-Win7.bat</span>) y ejecuta <span className="font-mono text-slate-100">Lanzar-Win7-Compat.bat</span>.
          </span>
          <span className="font-mono text-[11px] text-slate-400 shrink-0">
            Marea Mutante Estudio
          </span>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed p-8 transition-colors ${
          isDragging
            ? 'border-amber-400 bg-amber-500/10'
            : 'border-slate-800 bg-[#0B111C] hover:border-slate-700'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".exe,.dll,.zip"
          onChange={handleFileInputChange}
          className="hidden"
        />

        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="flex items-start gap-4 min-w-0">
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-amber-300 shrink-0">
              <Upload className="h-6 w-6" />
            </div>
            <div className="space-y-1.5 min-w-0">
              <h3 className="font-display text-base font-semibold text-slate-100">
                {analysis
                  ? `Cargado en Segmento B: ${analysis.fileName}`
                  : 'Cargar programa o paquete Windows 10/11'}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Formatos admitidos:{' '}
                <span className="font-mono text-slate-200">
                  {WIN7_SUPPORTED_INPUT_LABEL}
                </span>
                . Analiza cabecera PE32/PE32+, tabla de importaciones DLL, Universal CRT, DirectX 12,
                Electron/Chromium y WebView2.
              </p>
              {analysis && (
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-300 pt-1">
                  <span>{formatBytesReadable(analysis.fileSizeBytes)}</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>
                    Ejecutable: <strong className="text-amber-300">{analysis.primaryExecutableName}</strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>
                    Archivos en paquete: {analysis.bundleTotalFiles}
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isAnalyzing || isPackaging}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <FolderOpen className="h-4 w-4" />
            <span>
              {isAnalyzing
                ? 'Analizando binario PE...'
                : analysis
                ? 'Cambiar programa (.exe / .zip)'
                : 'Seleccionar .exe / .dll / .zip'}
            </span>
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-500/45 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
          >
            <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {lastPackageNotice && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-[#A3E635]/45 bg-[#A3E635]/10 px-4 py-3 text-xs text-[#E2F7BA] space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#A3E635] shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <span>{lastPackageNotice}</span>
                {lastSavedWin7File && (
                  <p className="font-mono text-[11px] text-slate-300 break-all">
                    Guardado en {lastSavedWin7File.savedPathLabel}
                  </p>
                )}
              </div>
            </div>
            {lastSavedWin7File && (
              <div className="flex flex-wrap gap-2 pl-6">
                <button
                  type="button"
                  onClick={() => void openOrShareSavedFile(lastSavedWin7File)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5FF] px-3 py-1.5 text-xs font-bold text-[#041019] hover:bg-[#52F0FF] cursor-pointer"
                >
                  {lastSavedWin7File.runtime === 'android-capacitor' ? (
                    <Share2 className="h-3.5 w-3.5" />
                  ) : (
                    <FolderOpen className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {lastSavedWin7File.runtime === 'android-capacitor'
                      ? 'Compartir / Abrir'
                      : 'Abrir carpeta'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void resaveCompiledFileCopy(lastSavedWin7File).then((next) => {
                      if (next.status === 'saved') {
                        setLastSavedWin7File(next);
                      }
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:border-amber-400/50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Volver a guardar / Descargar de nuevo</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Analysis & Port Builder Workspace */}
      {analysis && shimOptions && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: PE Binary Metadata, Dependency Findings & Shim Config */}
          <div className="lg:col-span-6 space-y-6">
            {/* PE Header & Dependency Findings */}
            <section className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-5">
              <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-amber-300 shrink-0" />
                  <h3 className="font-display text-base font-semibold text-slate-50">
                    Auditoría PE y APIs Win10/11 vs Windows 7
                  </h3>
                </div>
                <span
                  className={`text-xs font-mono font-semibold whitespace-nowrap ${
                    analysis.blockerCount > 0
                      ? 'text-rose-300'
                      : analysis.warningCount > 0
                      ? 'text-amber-300'
                      : 'text-[#A3E635]'
                  }`}
                >
                  {analysis.blockerCount > 0
                    ? `${analysis.blockerCount} bloqueante(s)`
                    : analysis.warningCount > 0
                    ? `${analysis.warningCount} adaptable(s)`
                    : 'Compatible'}
                </span>
              </div>

              {analysis.peInfo && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3 space-y-1">
                    <span className="text-slate-400 block">Arquitectura</span>
                    <strong className="text-slate-100 uppercase">
                      {analysis.peInfo.arch}
                    </strong>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3 space-y-1">
                    <span className="text-slate-400 block">Subsistema</span>
                    <strong className="text-slate-100">
                      {analysis.peInfo.subsystem} (NT {analysis.peInfo.subsystemMajor}.
                      {analysis.peInfo.subsystemMinor})
                    </strong>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3 space-y-1">
                    <span className="text-slate-400 block">DLLs importadas</span>
                    <strong className="text-amber-300">
                      {analysis.peInfo.importedDlls.length}
                    </strong>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#090D16] p-3 space-y-1">
                    <span className="text-slate-400 block">APIs leídas</span>
                    <strong className="text-[#00E5FF]">
                      {analysis.peInfo.importedFunctionsSample.length}
                    </strong>
                  </div>
                </div>
              )}

              {analysis.peInfo && analysis.peInfo.importedDlls.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  <p className="text-slate-400 font-medium">
                    Librerías detectadas en tabla de importación:
                  </p>
                  <p className="font-mono text-slate-300 leading-relaxed break-words">
                    {analysis.peInfo.importedDlls.slice(0, 18).join(' · ')}
                    {analysis.peInfo.importedDlls.length > 18
                      ? ` · +${analysis.peInfo.importedDlls.length - 18} más`
                      : ''}
                  </p>
                </div>
              )}

              <div className="divide-y divide-slate-800/80 border-t border-slate-800/80">
                {analysis.findings.map((finding) => (
                  <div key={finding.id} className="py-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {finding.severity === 'blocker' ? (
                          <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" />
                        ) : finding.severity === 'warning' ? (
                          <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 text-[#A3E635] shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-slate-100">
                          {finding.title}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-mono shrink-0 ${
                          finding.severity === 'blocker'
                            ? 'text-rose-300'
                            : finding.severity === 'warning'
                            ? 'text-amber-300'
                            : 'text-[#A3E635]'
                        }`}
                      >
                        {finding.severity === 'blocker'
                          ? 'Bloqueante'
                          : finding.severity === 'warning'
                          ? 'Requiere Shim'
                          : 'OK'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      {finding.reason}
                    </p>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      <strong className="text-[#00E5FF]">Mitigación:</strong>{' '}
                      {finding.mitigation}
                    </p>
                    <div className="text-[11px] font-mono text-slate-400 break-all">
                      Tokens: {finding.detectedTokens.join(', ')} · {finding.shimProvider}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Shim & Runtime Packaging Options */}
            <section className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-5">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-4">
                <Wrench className="h-4 w-4 text-amber-300 shrink-0" />
                <h3 className="font-display text-base font-semibold text-slate-50">
                  Configuración de Shims y Empaquetado Win7
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-6 space-y-1.5">
                  <label
                    htmlFor="win7-port-name"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Nombre del programa
                  </label>
                  <input
                    id="win7-port-name"
                    type="text"
                    value={shimOptions.programName}
                    onChange={(e) =>
                      setShimOptions((prev) =>
                        prev ? { ...prev, programName: e.target.value } : null
                      )
                    }
                    className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-3 space-y-1.5">
                  <label
                    htmlFor="win7-port-version"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Versión Port
                  </label>
                  <input
                    id="win7-port-version"
                    type="text"
                    value={shimOptions.portVersion}
                    onChange={(e) =>
                      setShimOptions((prev) =>
                        prev ? { ...prev, portVersion: e.target.value } : null
                      )
                    }
                    onBlur={() =>
                      setShimOptions((prev) =>
                        prev
                          ? {
                              ...prev,
                              portVersion: normalizeWin7PortVersion(prev.portVersion),
                            }
                          : null
                      )
                    }
                    placeholder="1.0.0"
                    className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-3 space-y-1.5">
                  <label
                    htmlFor="win7-port-arch"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Arquitectura
                  </label>
                  <select
                    id="win7-port-arch"
                    value={shimOptions.targetArchMode}
                    onChange={(e) =>
                      setShimOptions((prev) =>
                        prev
                          ? {
                              ...prev,
                              targetArchMode: e.target.value as Win7ShimOptions['targetArchMode'],
                            }
                          : null
                      )
                    }
                    className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-2 text-xs font-mono text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                    <option value="auto">Auto ({analysis.peInfo?.arch || 'x64'})</option>
                    <option value="x64">x64 (64-bit)</option>
                    <option value="x86">x86 (32-bit)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {[
                  {
                    key: 'includeWin7CompatManifest' as const,
                    label: 'Manifiesto externo Win7 SP1 (.manifest)',
                  },
                  {
                    key: 'includeLocalDllRedirection' as const,
                    label: 'Redirección Side-by-Side (.local)',
                  },
                  {
                    key: 'includeKernel32Win7Shims' as const,
                    label: 'Shims C Kernel32/Synch/User32',
                  },
                  {
                    key: 'includeApiSetForwarders' as const,
                    label: 'Mapa API-Set + UCRT Report',
                  },
                  {
                    key: 'includeD3D11ToWin7Bridge' as const,
                    label: 'Bridge DXGI / D3D11 ANGLE',
                  },
                  {
                    key: 'includeElectronWin7Launcher' as const,
                    label: 'Flags Electron / Node Win7',
                  },
                  {
                    key: 'includeMinGwShimWorkflow' as const,
                    label: 'Workflow MinGW-w64 (build-win7-port-shims.yml)',
                  },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-[#090D16] px-3 py-2.5 text-slate-200 cursor-pointer hover:border-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(shimOptions[opt.key])}
                      onChange={(e) =>
                        setShimOptions((prev) =>
                          prev ? { ...prev, [opt.key]: e.target.checked } : null
                        )
                      }
                      className="h-3.5 w-3.5 accent-amber-400"
                    />
                    <span className="leading-snug">{opt.label}</span>
                  </label>
                ))}
              </div>

              {/* Large-file Automatic Splitting & Chunked Upload Configuration */}
              <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                  <div className="flex items-center gap-2">
                    <HardDriveUpload className="h-4 w-4 text-[#00E5FF] shrink-0" />
                    <h4 className="text-xs font-semibold text-slate-100">
                      Archivos Grandes (hasta ~5 GB · División y Subida por Partes)
                    </h4>
                  </div>
                  {chunkPlanSummary && (
                    <span
                      className={`text-[11px] font-mono tabular-nums font-semibold ${
                        chunkPlanSummary.isChunked ? 'text-amber-300' : 'text-[#A3E635]'
                      }`}
                    >
                      {chunkPlanSummary.isChunked
                        ? `División automática: ${chunkPlanSummary.partsCount} partes`
                        : 'Modo directo (sin dividir)'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="space-y-1">
                    <label
                      htmlFor="win7-threshold"
                      className="block text-[11px] text-slate-400"
                    >
                      Umbral automático
                    </label>
                    <select
                      id="win7-threshold"
                      value={largeFileConfig.thresholdBytes}
                      disabled={isPackaging}
                      onChange={(e) =>
                        updateLargeFileConfig({ thresholdBytes: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#0F1623] px-2.5 py-2 text-xs font-mono text-slate-100 focus:border-amber-400 focus:outline-none disabled:opacity-50"
                    >
                      {THRESHOLD_PRESETS.map((preset) => (
                        <option key={preset.bytes} value={preset.bytes}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="win7-chunk-size"
                      className="block text-[11px] text-slate-400"
                    >
                      Tamaño por parte
                    </label>
                    <select
                      id="win7-chunk-size"
                      value={largeFileConfig.chunkSizeBytes}
                      disabled={isPackaging}
                      onChange={(e) =>
                        updateLargeFileConfig({ chunkSizeBytes: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#0F1623] px-2.5 py-2 text-xs font-mono text-slate-100 focus:border-amber-400 focus:outline-none disabled:opacity-50"
                    >
                      {CHUNK_SIZE_PRESETS.map((preset) => (
                        <option key={preset.bytes} value={preset.bytes}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="win7-retries"
                      className="block text-[11px] text-slate-400"
                    >
                      Reintentos por parte
                    </label>
                    <select
                      id="win7-retries"
                      value={largeFileConfig.maxRetriesPerPart}
                      disabled={isPackaging}
                      onChange={(e) =>
                        updateLargeFileConfig({
                          maxRetriesPerPart: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#0F1623] px-2.5 py-2 text-xs font-mono text-slate-100 focus:border-amber-400 focus:outline-none disabled:opacity-50"
                    >
                      <option value={2}>2 intentos</option>
                      <option value={3}>3 intentos</option>
                      <option value={5}>5 intentos</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <label
                      htmlFor="win7-upload-target"
                      className="block text-[11px] text-slate-400"
                    >
                      Destino de entrega / subida
                    </label>
                    <select
                      id="win7-upload-target"
                      value={largeFileConfig.uploadTarget}
                      disabled={isPackaging}
                      onChange={(e) =>
                        updateLargeFileConfig({
                          uploadTarget: e.target.value as Win7UploadTarget,
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#0F1623] px-2.5 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none disabled:opacity-50"
                    >
                      <option value="local-parts">
                        Descarga local por partes + manifiesto (sin servidor)
                      </option>
                      <option value="github-release">
                        GitHub Releases ({connectedGitHub ? `${connectedGitHub.owner}/${connectedGitHub.repo}` : 'conectar repo'})
                      </option>
                      <option value="http-endpoint">
                        Endpoint HTTP personalizado (POST binario)
                      </option>
                    </select>
                  </div>

                  {largeFileConfig.uploadTarget === 'http-endpoint' ? (
                    <div className="space-y-1">
                      <label
                        htmlFor="win7-http-endpoint"
                        className="block text-[11px] text-slate-400"
                      >
                        URL Endpoint HTTP de recepción
                      </label>
                      <input
                        id="win7-http-endpoint"
                        type="url"
                        value={largeFileConfig.httpEndpointUrl}
                        disabled={isPackaging}
                        onChange={(e) =>
                          updateLargeFileConfig({ httpEndpointUrl: e.target.value })
                        }
                        placeholder="https://tu-servidor.ejemplo/win7-parts"
                        className="w-full rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-2 text-xs font-mono text-slate-100 focus:border-amber-400 focus:outline-none disabled:opacity-50"
                      />
                    </div>
                  ) : (
                    <div className="flex items-end">
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {chunkPlanSummary?.isChunked
                          ? `Se leerá por bloques con SHA-256 sin saturar RAM (${chunkPlanSummary.partsCount} partes de ${formatBytesReadable(largeFileConfig.chunkSizeBytes)}).`
                          : `Peso actual (${formatBytesReadable(analysis.fileSizeBytes)}) <= ${formatBytesReadable(largeFileConfig.thresholdBytes)}: envío directo sin fragmentación.`}
                      </p>
                    </div>
                  )}
                </div>

                {chunkPlanSummary?.exceedsRecommended5Gb && (
                  <p className="text-[11px] text-amber-300 leading-relaxed">
                    Aviso: el archivo supera los 5 GB recomendados ({formatBytesReadable(analysis.fileSizeBytes)}). Se procesará por bloques secuenciales; asegúrate de contar con conexión estable o espacio en disco suficiente.
                  </p>
                )}

                {matchingResumableSession && !isPackaging && (
                  <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="space-y-0.5 text-xs">
                      <p className="font-semibold text-amber-200">
                        Sesión interrumpida recuperable ({matchingResumableSession.parts.filter((p) => p.status === 'completed').length}/{matchingResumableSession.totalParts} partes listas)
                      </p>
                      <p className="text-[11px] text-slate-300 font-mono tabular-nums">
                        Archivo: {matchingResumableSession.fileName} · Última actualización:{' '}
                        {formatWin7PortDate(matchingResumableSession.updatedAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleGeneratePortPackage(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 whitespace-nowrap cursor-pointer"
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        <span>Reanudar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDiscardSavedSession()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs text-slate-300 hover:text-slate-100 whitespace-nowrap cursor-pointer"
                      >
                        <span>Reiniciar</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Real-time Chunked / Direct Transfer Progress Panel */}
              {transferProgress && (
                <div className="rounded-lg border border-[#00E5FF]/35 bg-[#090D16] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-100">
                      {transferProgress.statusText}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#00E5FF]">
                      {transferProgress.totalPercent}%
                    </span>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full transition-all duration-200 ${
                        transferProgress.phase === 'failed'
                          ? 'bg-rose-400'
                          : transferProgress.phase === 'paused'
                          ? 'bg-amber-400'
                          : transferProgress.phase === 'completed'
                          ? 'bg-[#A3E635]'
                          : 'bg-[#00E5FF]'
                      }`}
                      style={{ width: `${transferProgress.totalPercent}%` }}
                    />
                  </div>

                  {transferProgress.mode === 'chunked' && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                        <span>
                          Parte {transferProgress.currentPartNumber} de{' '}
                          {transferProgress.totalParts} ({transferProgress.partPercent}%)
                        </span>
                        <span>
                          {formatBytesReadable(transferProgress.bytesTransferred)} /{' '}
                          {formatBytesReadable(transferProgress.totalBytes)} · Listas:{' '}
                          {transferProgress.completedPartsCount}/{transferProgress.totalParts}
                        </span>
                      </div>

                      {transferProgress.session &&
                        transferProgress.session.parts.length > 0 && (
                          <div className="grid grid-cols-6 sm:grid-cols-10 gap-1 pt-1">
                            {transferProgress.session.parts.map((part) => (
                              <div
                                key={part.partNumber}
                                title={`${part.partFileName} (${part.status}${part.lastError ? `: ${part.lastError}` : ''})`}
                                className={`rounded px-1 py-1 text-center text-[10px] font-mono tabular-nums border ${
                                  part.status === 'completed'
                                    ? 'border-[#A3E635]/50 bg-[#A3E635]/15 text-[#A3E635]'
                                    : part.status === 'failed'
                                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                                    : part.status === 'uploading' ||
                                      part.status === 'hashing'
                                    ? 'border-[#00E5FF]/60 bg-[#00E5FF]/15 text-[#00E5FF]'
                                    : 'border-slate-800 bg-[#0F1623] text-slate-500'
                                }`}
                              >
                                P{part.partNumber}
                              </div>
                            ))}
                          </div>
                        )}
                    </>
                  )}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => void handleGeneratePortPackage(false)}
                  disabled={isPackaging || isAnalyzing}
                  className="flex-1 inline-flex items-center justify-center gap-2.5 rounded-lg bg-amber-400 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Archive className="h-4 w-4 shrink-0" />
                  <span>
                    {isPackaging
                      ? chunkPlanSummary?.isChunked
                        ? `Procesando parte ${transferProgress?.currentPartNumber || 1}/${chunkPlanSummary.partsCount}...`
                        : 'Empaquetando Port Windows 7...'
                      : chunkPlanSummary?.isChunked
                      ? `Dividir y ${
                          largeFileConfig.uploadTarget === 'local-parts'
                            ? 'exportar'
                            : 'subir'
                        } en ${chunkPlanSummary.partsCount} partes`
                      : `Generar Port Windows 7 (${
                          packagePreview?.packageFileName || 'port-win7.zip'
                        })`}
                  </span>
                </button>

                {isPackaging && chunkPlanSummary?.isChunked && (
                  <button
                    type="button"
                    onClick={handlePauseTransfer}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-amber-400/50 bg-[#090D16] px-4 py-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/10 whitespace-nowrap cursor-pointer"
                  >
                    <PauseCircle className="h-4 w-4 shrink-0" />
                    <span>Pausar</span>
                  </button>
                )}

                {!isPackaging &&
                  matchingResumableSession &&
                  transferProgress?.phase === 'failed' && (
                    <button
                      type="button"
                      onClick={() => void handleGeneratePortPackage(true)}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#00E5FF]/50 bg-[#00E5FF]/10 px-4 py-3 text-xs font-semibold text-[#00E5FF] hover:bg-[#00E5FF]/20 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className="h-4 w-4 shrink-0" />
                      <span>Reintentar parte pendiente</span>
                    </button>
                  )}
              </div>
            </section>
          </div>

          {/* Right Column: Live File Inspector for Win7 Port */}
          <div className="lg:col-span-6 space-y-6">
            <section className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-4">
                <div className="flex items-center gap-2">
                  <FileCode2 className="h-4 w-4 text-[#00E5FF] shrink-0" />
                  <h3 className="font-display text-base font-semibold text-slate-50">
                    Inspector de Archivos del Port Windows 7
                  </h3>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {packagePreview?.generatedPreviews.length ?? 0} módulos generados
                </span>
              </div>

              {packagePreview && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {packagePreview.generatedPreviews.map((file) => {
                      const isActive = activePreviewFile?.path === file.path;
                      const shortName = file.path.split('/').pop() || file.path;
                      return (
                        <button
                          key={file.path}
                          type="button"
                          onClick={() => setSelectedPreviewPath(file.path)}
                          className={`rounded-md border px-2.5 py-1.5 text-xs font-mono transition-colors whitespace-nowrap cursor-pointer ${
                            isActive
                              ? 'border-amber-400/70 bg-amber-400/15 text-amber-200'
                              : 'border-slate-800 bg-[#090D16] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {shortName}
                        </button>
                      );
                    })}
                  </div>

                  {activePreviewFile && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-[#00E5FF] break-all">
                          {activePreviewFile.path}
                        </span>
                        <span className="text-slate-400">
                          {activePreviewFile.description}
                        </span>
                      </div>
                      <pre className="max-h-[460px] overflow-auto rounded-lg border border-slate-800 bg-[#060910] p-4 text-[11px] font-mono text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                        {activePreviewFile.content}
                      </pre>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Isolated Segment B 20-Agent Orchestration System */}
      <Win7AgentsPanel
        sourceFile={sourceFile}
        analysis={analysis}
        shimOptions={shimOptions}
        largeFileConfig={largeFileConfig}
        onLog={pushLog}
      />

      {/* Isolated Segment B Log & History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Isolated Port Win7 History */}
        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-amber-300 shrink-0" />
                <h3 className="font-display text-base font-semibold text-slate-50">
                  Historial de Ports Windows 7 (Aislado de Android)
                </h3>
              </div>
              <p className="text-xs text-slate-400">
                Almacenado exclusivamente en{' '}
                <span className="font-mono text-slate-200">
                  autobuilder.win7port.history.v1
                </span>{' '}
                sin modificar el registro APK.
              </p>
            </div>

            {history.length > 2 && (
              <div className="relative w-full sm:w-56 shrink-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="search"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Buscar port Win7..."
                  className="w-full rounded-lg border border-slate-700 bg-[#090D16] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
            )}
          </div>

          {history.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 bg-[#090D16] px-4 py-6 text-xs text-slate-400 leading-relaxed">
              Aún no hay paquetes de Port Windows 7 generados. Al exportar un port desde este módulo se
              registrarán aquí la arquitectura, versión, shims aplicados y archivo `.zip` resultante.
            </div>
          ) : filteredHistory.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">
              Sin coincidencias para &ldquo;{historyQuery}&rdquo;.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {filteredHistory.map((item) => (
                <div
                  key={item.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2 text-xs">
                      <strong className="font-display text-sm text-slate-100">
                        {item.programName}
                      </strong>
                      <span className="font-mono text-amber-300">
                        v{item.portVersion}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="font-mono text-slate-400 uppercase">
                        {item.arch}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="font-mono text-slate-400">
                        {item.detectedOsLabel}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-300 break-all">
                      Paquete: {item.generatedPackageName}
                      {item.sourceSizeBytes
                        ? ` · ${formatBytesReadable(item.sourceSizeBytes)}`
                        : ''}
                    </p>
                    {item.transferMode === 'chunked' && (
                      <p className="text-[11px] font-mono text-[#00E5FF] flex flex-wrap items-center gap-2">
                        <span>
                          Dividido en {item.totalParts || '?'} partes (
                          {item.chunkSizeBytes
                            ? formatBytesReadable(item.chunkSizeBytes)
                            : 'partes'}
                          ) · Manifiesto listo ({item.manifestFileName || 'win7-port-parts-manifest.json'})
                        </span>
                        {item.releaseUrl && (
                          <a
                            href={item.releaseUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 underline text-amber-300 hover:text-amber-200"
                          >
                            <span>Release {item.releaseTag}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-400">
                      <Layers className="inline h-3 w-3 mr-1 text-slate-500" />
                      {item.appliedShimsSummary.join(' · ')}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-400">
                      <Clock className="h-3 w-3 text-slate-500" />
                      {item.createdDisplay}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveHistoryRecord(item.id)}
                      aria-label={`Eliminar ${item.programName} del historial Win7`}
                      className="rounded-lg border border-slate-800 bg-[#090D16] p-1.5 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Isolated Port Win7 Activity Log */}
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#00E5FF] shrink-0" />
              <h3 className="font-display text-base font-semibold text-slate-50">
                Log propio Port Win7
              </h3>
            </div>
            {logs.length > 0 && (
              <button
                type="button"
                onClick={handleClearLogs}
                className="text-xs text-slate-400 hover:text-slate-200 underline cursor-pointer"
              >
                Limpiar log
              </button>
            )}
          </div>

          {logs.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">
              Las auditorías binarias y exportaciones de Port Windows 7 aparecerán registradas aquí
              de forma independiente al flujo Android.
            </p>
          ) : (
            <div className="max-h-72 overflow-auto divide-y divide-slate-800/70">
              {logs.map((entry) => (
                <div key={entry.id} className="py-2.5 space-y-0.5 text-xs">
                  <div className="flex items-center justify-between gap-2 font-mono">
                    <span
                      className={
                        entry.level === 'error'
                          ? 'text-rose-300 font-semibold'
                          : entry.level === 'warn'
                          ? 'text-amber-300 font-semibold'
                          : entry.level === 'success'
                          ? 'text-[#A3E635] font-semibold'
                          : 'text-[#00E5FF] font-semibold'
                      }
                    >
                      {entry.level === 'error'
                        ? 'ERROR'
                        : entry.level === 'warn'
                        ? 'AVISO'
                        : entry.level === 'success'
                        ? 'LISTO'
                        : 'INFO'}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {entry.timestamp}
                    </span>
                  </div>
                  <p className="text-slate-200 leading-snug">{entry.message}</p>
                  {entry.detail && (
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {entry.detail}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

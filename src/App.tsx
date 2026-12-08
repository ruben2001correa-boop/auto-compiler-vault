import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  CheckSquare,
  Square,
  Rocket,
  Smartphone,
  Monitor,
  FolderCheck,
  Server,
  Package,
  FileCode,
  PlugZap,
  CloudUpload,
  Download,
  Cpu,
  AlertTriangle,
  XCircle,
  Archive,
  ImagePlus,
  Trash2,
  RotateCcw,
  FolderOpen,
  Sparkles,
} from 'lucide-react';
import {
  clearMobilePickerMarker,
  CONSTRAINED_MOBILE_FILE_THRESHOLD_BYTES,
  consumeMobilePickerMarker,
  detectConstrainedEnvironment,
  DropZone,
  writeMobilePickerMarker,
  type ZipLoadProgressState,
} from './components/DropZone';
import { FileExplorer } from './components/FileExplorer';
import { GitHubConfigModal } from './components/GitHubConfigModal';
import { BuildPipelinePanel } from './components/BuildPipelinePanel';
import { AgentsPanel } from './components/AgentsPanel';
import {
  analyzeProjectZip,
  formatBytesReadable,
  MAX_ZIP_SIZE_LABEL,
} from './utils/zipAnalyzer';
import { buildPatchedFileSet } from './utils/packagePatcher';
import { processAppIconFile } from './utils/iconProcessor';
import {
  evaluateCoordinatedAgents,
  MAX_AUTO_RETRIES,
} from './utils/buildAgents';
import {
  clearStudioSession,
  loadStudioSession,
  markPickerPendingInSession,
  saveStudioSession,
} from './utils/sessionPersistence';
import {
  clearGitHubConfig,
  createBuildBranch,
  dispatchBuildWorkflow,
  downloadAssembledProjectZip,
  downloadDirectInstaller,
  ensureWorkflowOnDefaultBranch,
  fetchJobFailureDiagnostics,
  fetchRunArtifacts,
  fetchRunStatusById,
  findLatestRunForBranch,
  loadGitHubConfig,
  saveGitHubConfig,
  uploadFilesToBranch,
  verifyGitHubRepository,
} from './utils/githubCompiler';
import type {
  AndroidOrientation,
  AppIdentityOverride,
  AutoFixAction,
  BuildArtifactInfo,
  BuildPipelineState,
  GeneratedArtifactFile,
  GitHubEngineConfig,
  ProjectAnalysis,
  ProjectKind,
  ResolvedIssueRecord,
  TargetPlatforms,
  WindowsTarget,
} from './types/builder';

const INITIAL_PIPELINE_STATE: BuildPipelineState = {
  phase: 'idle',
  progressPercent: 0,
  statusMessage: '',
  branchName: null,
  uploadedCount: 0,
  totalUploadCount: 0,
  runId: null,
  runUrl: null,
  runStatus: null,
  runConclusion: null,
  jobs: [],
  artifacts: [],
  errorDiagnostics: [],
  isLoadingDiagnostics: false,
  errorMessage: null,
  lastCheckedAt: null,
};

const PROJECT_KIND_LABELS: Record<ProjectKind, string> = {
  'vite-with-build': 'Vite / Node con script build',
  'node-without-build': 'Node sin script build (auto-parcheable)',
  'static-html': 'Juego / Web estática (index.html)',
  'prebuilt-dist': 'Compilado previo (dist/build íntegro)',
  invalid: 'Estructura incompleta',
};

function formatMb(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function computePatchSignature(
  identity: AppIdentityOverride | null,
  analysis: ProjectAnalysis | null,
  platforms: TargetPlatforms,
  forceRelativeBase: boolean
): string {
  const name = (identity?.appName ?? analysis?.projectName ?? '').trim();
  const desc = (identity?.description ?? analysis?.projectDescription ?? '').trim();
  const hasIcon = Boolean(identity?.iconPng512 || identity?.iconDataUrl);
  return JSON.stringify({
    name,
    desc,
    hasIcon,
    android: platforms.android,
    windows: platforms.windows,
    windowsTarget: platforms.windowsTarget,
    androidOrientation: platforms.androidOrientation,
    androidFullscreen: platforms.androidFullscreen,
    forceRelativeBase,
  });
}

export default function App() {
  const [sourceZipBlob, setSourceZipBlob] = useState<Blob | null>(null);
  const [analysis, setAnalysis] = useState<ProjectAnalysis | null>(null);
  const [identity, setIdentity] = useState<AppIdentityOverride | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [loadingFileInfo, setLoadingFileInfo] = useState<{
    name: string;
    sizeBytes: number;
  } | null>(null);
  const [zipLoadProgress, setZipLoadProgress] =
    useState<ZipLoadProgressState | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isProcessingIcon, setIsProcessingIcon] = useState(false);
  const [iconError, setIconError] = useState<string | null>(null);

  const [platforms, setPlatforms] = useState<TargetPlatforms>({
    android: true,
    windows: true,
    windowsTarget: 'win10',
    androidOrientation: 'unspecified',
    androidFullscreen: true,
  });
  const [isExportingLocalZip, setIsExportingLocalZip] = useState(false);

  const [githubConfig, setGithubConfig] = useState<GitHubEngineConfig | null>(() =>
    loadGitHubConfig()
  );
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);

  const [generatedFiles, setGeneratedFiles] = useState<GeneratedArtifactFile[]>([]);
  const [explorerTab, setExplorerTab] = useState<'detected' | 'generated'>('detected');
  const [pipeline, setPipeline] = useState<BuildPipelineState>(INITIAL_PIPELINE_STATE);
  const [downloadingArtifactId, setDownloadingArtifactId] = useState<number | null>(
    null
  );
  const [isPatchingPreview, setIsPatchingPreview] = useState(false);
  const [lastPatchRunAt, setLastPatchRunAt] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [manualLogText, setManualLogText] = useState('');
  const [appliedAutoFixes, setAppliedAutoFixes] = useState<string[]>([]);
  const [forceRelativeBase, setForceRelativeBase] = useState(false);
  const [lastPatchSignature, setLastPatchSignature] = useState<string | null>(null);
  const [resolvedIssues, setResolvedIssues] = useState<ResolvedIssueRecord[]>([]);

  const pollingIntervalRef = useRef<number | null>(null);
  const activeSessionRef = useRef<number>(0);
  const sourceZipBlobRef = useRef<Blob | null>(null);
  const hasHydratedSessionRef = useRef<boolean>(false);
  const iconInputRef = useRef<HTMLInputElement>(null);

  const stopPolling = () => {
    if (pollingIntervalRef.current !== null) {
      window.clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    // Consume and clear any pending picker/reading marker immediately on mount
    const consumedMarker = consumeMobilePickerMarker();

    const hydrateFromPersistence = async () => {
      try {
        const persisted = await loadStudioSession();
        if (cancelled) return;

        if (persisted?.pickerPendingAt != null) {
          void markPickerPendingInSession(null);
        }

        const hasRecentMarker =
          consumedMarker !== null &&
          Date.now() - consumedMarker.ts >= 0 &&
          Date.now() - consumedMarker.ts < 10 * 60 * 1000;

        if (persisted) {
          if (persisted.analysis) setAnalysis(persisted.analysis);
          if (persisted.identity) setIdentity(persisted.identity);
          if (persisted.platforms) setPlatforms(persisted.platforms);
          if (Array.isArray(persisted.generatedFiles)) {
            setGeneratedFiles(persisted.generatedFiles);
          }
          if (persisted.pipeline) {
            const restoredPipeline =
              persisted.pipeline.phase === 'patching' ||
              persisted.pipeline.phase === 'creating_branch' ||
              persisted.pipeline.phase === 'uploading' ||
              persisted.pipeline.phase === 'dispatching' ||
              persisted.pipeline.phase === 'polling'
                ? {
                    ...persisted.pipeline,
                    phase: 'failed' as const,
                    statusMessage:
                      'La pestaña se recargó mientras la compilación estaba en curso.',
                  }
                : persisted.pipeline;
            setPipeline(restoredPipeline);
          }
          setManualLogText(persisted.manualLogText ?? '');
          setAppliedAutoFixes(persisted.appliedAutoFixes ?? []);
          setRetryCount(persisted.retryCount ?? 0);
          setForceRelativeBase(Boolean(persisted.forceRelativeBase));
          setLastPatchRunAt(persisted.lastPatchRunAt ?? null);
          if (
            Array.isArray(persisted.generatedFiles) &&
            persisted.generatedFiles.length > 0
          ) {
            setLastPatchSignature(
              computePatchSignature(
                persisted.identity ?? null,
                persisted.analysis ?? null,
                persisted.platforms,
                Boolean(persisted.forceRelativeBase)
              )
            );
          }

          if (persisted.sourceFileBlob) {
            sourceZipBlobRef.current = persisted.sourceFileBlob;
            setSourceZipBlob(persisted.sourceFileBlob);
          }

          if (hasRecentMarker && consumedMarker.kind === 'reading_file') {
            const exactBytes = consumedMarker.sizeBytes ?? 0;
            const exactLabel =
              exactBytes > 0
                ? `${formatBytesReadable(exactBytes)} (${exactBytes.toLocaleString('es-ES')} bytes)`
                : 'tamaño desconocido';
            const isLargeConstrained =
              (consumedMarker.inIframe || consumedMarker.isMobile) &&
              exactBytes >= CONSTRAINED_MOBILE_FILE_THRESHOLD_BYTES;

            setErrorMessage(
              `La pestaña o el iframe se recargó durante la lectura de "${
                consumedMarker.fileName || 'proyecto.zip'
              }" (tamaño exacto: ${exactLabel}). El <input> SÍ recibió files[0], pero la lectura/descompresión se interrumpió${
                isLargeConstrained
                  ? ' al superar 20–30 MB en un entorno móvil o iframe restringido (Preview)'
                  : ''
              }. Para paquetes grandes (hasta 1 GB), abre AutoBuilder Studio en una pestaña/ventana completa o desde escritorio.`
            );
            if (persisted.analysis) {
              setRecoveryNotice(
                `Se conservó tu sesión previa ("${persisted.analysis.archiveName}", ${formatBytesReadable(persisted.analysis.archiveSizeBytes)}). Puedes volver a subir un .zip sin restricciones.`
              );
            }
          } else if (hasRecentMarker && consumedMarker.kind === 'picker_opened') {
            setErrorMessage(
              'El navegador móvil o el iframe del Preview se recargó al regresar del selector y descartó la selección antes de entregar files[0] al <input>. Si tu archivo .zip supera 20–30 MB, este entorno embebido suele reiniciar la pestaña; prueba abrir AutoBuilder Studio en una pestaña/ventana completa o desde escritorio.'
            );
            if (persisted.analysis) {
              setRecoveryNotice(
                `Se conservó tu sesión previa ("${persisted.analysis.archiveName}", ${formatBytesReadable(persisted.analysis.archiveSizeBytes)}).`
              );
            }
          } else if (persisted.analysis && !persisted.sourceFileBlob) {
            setRecoveryNotice(
              `Metadatos, identidad y logs de "${persisted.analysis.archiveName}" (${formatBytesReadable(persisted.analysis.archiveSizeBytes)}) recuperados desde IndexedDB. Vuelve a seleccionar el .zip cuando quieras exportar o compilar.`
            );
          }
        } else if (hasRecentMarker && consumedMarker.kind === 'reading_file') {
          const exactBytes = consumedMarker.sizeBytes ?? 0;
          const exactLabel =
            exactBytes > 0
              ? `${formatBytesReadable(exactBytes)} (${exactBytes.toLocaleString('es-ES')} bytes)`
              : 'tamaño desconocido';
          setErrorMessage(
            `La pestaña o el iframe se recargó durante la lectura de "${
              consumedMarker.fileName || 'proyecto.zip'
            }" (tamaño exacto: ${exactLabel}). El <input> SÍ recibió files[0], pero el entorno móvil/Preview interrumpió el proceso. Si el paquete supera 20–30 MB, ábrelo en una pestaña/ventana completa o desde escritorio.`
          );
        } else if (hasRecentMarker && consumedMarker.kind === 'picker_opened') {
          setErrorMessage(
            'El navegador móvil o el iframe del Preview se recargó al regresar del selector y descartó la selección antes de entregar files[0] al <input>. En entornos móviles embebidos, archivos mayores a 20–30 MB suelen causar recarga; prueba abrir la app en una pestaña/ventana completa o desde escritorio.'
          );
        }
      } catch (err) {
        console.warn('[AutoBuilder] Error hidratando sesión desde IndexedDB:', err);
      } finally {
        if (!cancelled) {
          hasHydratedSessionRef.current = true;
        }
      }
    };

    void hydrateFromPersistence();

    return () => {
      cancelled = true;
      stopPolling();
    };
  }, []);

  useEffect(() => {
    if (!hasHydratedSessionRef.current) return;
    if (
      !analysis &&
      !identity &&
      !manualLogText &&
      generatedFiles.length === 0 &&
      appliedAutoFixes.length === 0
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      void saveStudioSession({
        version: 1,
        savedAt: Date.now(),
        pickerPendingAt: null,
        analysis,
        identity,
        platforms,
        generatedFiles,
        pipeline,
        manualLogText,
        appliedAutoFixes,
        retryCount,
        forceRelativeBase,
        lastPatchRunAt,
        sourceFileBlob: sourceZipBlobRef.current,
        sourceFileName: analysis?.archiveName ?? null,
        sourceFileSize: analysis?.archiveSizeBytes ?? null,
      });
    }, 350);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    analysis,
    identity,
    platforms,
    generatedFiles,
    pipeline,
    manualLogText,
    appliedAutoFixes,
    retryCount,
    forceRelativeBase,
    lastPatchRunAt,
    sourceZipBlob,
  ]);

  const processZipInput = async (file: Blob, filename: string): Promise<void> => {
    stopPolling();
    activeSessionRef.current += 1;
    const sessionId = activeSessionRef.current;
    const safeName = filename.trim() || 'proyecto.zip';
    const fileSizeBytes = file.size || 0;
    const env = detectConstrainedEnvironment();

    writeMobilePickerMarker({
      kind: 'reading_file',
      ts: Date.now(),
      inIframe: env.inIframe,
      isMobile: env.isMobile,
      fileName: safeName,
      sizeBytes: fileSizeBytes,
    });

    setIsAnalyzing(true);
    setLoadingFileInfo({ name: safeName, sizeBytes: fileSizeBytes });
    setZipLoadProgress({
      stage: 'reading',
      fileName: safeName,
      loadedBytes: 0,
      totalBytes: fileSizeBytes,
      percent: 0,
    });
    setErrorMessage(null);
    setRecoveryNotice(null);
    setIconError(null);
    setGeneratedFiles([]);
    setPipeline(INITIAL_PIPELINE_STATE);
    setExplorerTab('detected');
    setLastPatchRunAt(null);
    setRetryCount(0);
    setManualLogText('');
    setAppliedAutoFixes([]);
    setForceRelativeBase(false);
    setLastPatchSignature(null);
    setResolvedIssues([]);

    try {
      const result = await analyzeProjectZip(file, safeName, (progress) => {
        if (activeSessionRef.current !== sessionId) return;
        setZipLoadProgress({
          ...progress,
          fileName: safeName,
        });
      });
      if (activeSessionRef.current !== sessionId) return;

      const nextIdentity: AppIdentityOverride = {
        appName: result.analysis.projectName,
        description: result.analysis.projectDescription,
        iconDataUrl: null,
        iconFileName: null,
        iconPng512: null,
        iconMipmaps: null,
      };

      sourceZipBlobRef.current = file;
      setSourceZipBlob(file);
      setAnalysis(result.analysis);
      setIdentity(nextIdentity);

      void saveStudioSession({
        version: 1,
        savedAt: Date.now(),
        pickerPendingAt: null,
        analysis: result.analysis,
        identity: nextIdentity,
        platforms,
        generatedFiles: [],
        pipeline: INITIAL_PIPELINE_STATE,
        manualLogText: '',
        appliedAutoFixes: [],
        retryCount: 0,
        forceRelativeBase: false,
        lastPatchRunAt: null,
        sourceFileBlob: file,
        sourceFileName: safeName,
        sourceFileSize: fileSizeBytes,
      });
    } catch (err) {
      console.error('[AutoBuilder] Error cargando o analizando archivo ZIP:', err);
      sourceZipBlobRef.current = null;
      setSourceZipBlob(null);
      setAnalysis(null);
      setIdentity(null);

      const errName =
        err instanceof Error
          ? err.name
          : typeof err === 'object' && err !== null && 'name' in err
          ? String((err as { name?: unknown }).name)
          : 'ZipLoadError';
      const errMsg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message?: unknown }).message)
          : String(err || 'No se pudo leer ni descomprimir el archivo ZIP.');

      const exactBytesLabel = `${formatBytesReadable(fileSizeBytes)} (${fileSizeBytes.toLocaleString('es-ES')} bytes)`;
      const largeMobileHint =
        (env.inIframe || env.isMobile) &&
        fileSizeBytes >= CONSTRAINED_MOBILE_FILE_THRESHOLD_BYTES
          ? ' Como el archivo supera 20–30 MB en un entorno móvil o iframe restringido (Preview), prueba abrir AutoBuilder Studio en una pestaña/ventana completa o desde escritorio.'
          : '';

      setErrorMessage(
        `[${errName}] ${errMsg} — Archivo: "${safeName}" (${exactBytesLabel}). El <input> SÍ recibió files[0], pero falló la lectura o descompresión.${largeMobileHint}`
      );
    } finally {
      clearMobilePickerMarker();
      if (activeSessionRef.current === sessionId) {
        setIsAnalyzing(false);
        setLoadingFileInfo(null);
        setZipLoadProgress(null);
      }
    }
  };

  const processZipInputRef = useRef(processZipInput);
  processZipInputRef.current = processZipInput;

  const handleFileSelected = useCallback(async (file: File): Promise<void> => {
    await processZipInputRef.current(file, file.name || 'proyecto.zip');
  }, []);

  const handleSelectionError = useCallback((msg: string) => {
    setErrorMessage(msg);
  }, []);

  const handleDismissRecoveryNotice = useCallback(() => {
    setRecoveryNotice(null);
  }, []);

  const handleClearProject = useCallback(() => {
    stopPolling();
    clearMobilePickerMarker();
    activeSessionRef.current += 1;
    sourceZipBlobRef.current = null;
    setSourceZipBlob(null);
    setAnalysis(null);
    setIdentity(null);
    setGeneratedFiles([]);
    setPipeline(INITIAL_PIPELINE_STATE);
    setExplorerTab('detected');
    setErrorMessage(null);
    setRecoveryNotice(null);
    setIconError(null);
    setLoadingFileInfo(null);
    setZipLoadProgress(null);
    setLastPatchRunAt(null);
    setRetryCount(0);
    setManualLogText('');
    setAppliedAutoFixes([]);
    setForceRelativeBase(false);
    setLastPatchSignature(null);
    setResolvedIssues([]);
    setDownloadingArtifactId(null);
    setIsExportingLocalZip(false);
    void clearStudioSession();
  }, []);

  const handleIconFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;

    setIsProcessingIcon(true);
    setIconError(null);
    try {
      const processed = await processAppIconFile(selected);
      setIdentity((prev) =>
        prev
          ? {
              ...prev,
              iconDataUrl: processed.previewDataUrl,
              iconFileName: processed.fileName,
              iconPng512: processed.png512,
              iconMipmaps: processed.androidMipmaps,
            }
          : null
      );
    } catch (err) {
      setIconError(
        err instanceof Error ? err.message : 'No se pudo procesar el ícono.'
      );
    } finally {
      setIsProcessingIcon(false);
    }
  };

  const handleClearIcon = () => {
    setIconError(null);
    setIdentity((prev) =>
      prev
        ? {
            ...prev,
            iconDataUrl: null,
            iconFileName: null,
            iconPng512: null,
            iconMipmaps: null,
          }
        : null
    );
  };

  const handleResetIdentity = () => {
    if (!analysis) return;
    setIconError(null);
    setIdentity({
      appName: analysis.projectName,
      description: analysis.projectDescription,
      iconDataUrl: null,
      iconFileName: null,
      iconPng512: null,
      iconMipmaps: null,
    });
  };

  const togglePlatform = (key: 'android' | 'windows') => {
    setPlatforms((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const setWindowsTarget = (target: WindowsTarget) => {
    setPlatforms((prev) => ({
      ...prev,
      windowsTarget: target,
    }));
  };

  const setAndroidOrientation = (orientation: AndroidOrientation) => {
    setPlatforms((prev) => ({
      ...prev,
      androidOrientation: orientation,
    }));
  };

  const toggleAndroidFullscreen = () => {
    setPlatforms((prev) => ({
      ...prev,
      androidFullscreen: !prev.androidFullscreen,
    }));
  };

  const applyPlatformPreset = (preset: 'apk' | 'exe' | 'both') => {
    setPlatforms((prev) => ({
      ...prev,
      android: preset === 'apk' || preset === 'both',
      windows: preset === 'exe' || preset === 'both',
    }));
  };

  const handleSaveGitHubConfig = (config: GitHubEngineConfig) => {
    saveGitHubConfig(config);
    setGithubConfig(config);
  };

  const handleDisconnectGitHub = () => {
    clearGitHubConfig();
    setGithubConfig(null);
  };

  const isCompiling =
    pipeline.phase === 'patching' ||
    pipeline.phase === 'creating_branch' ||
    pipeline.phase === 'uploading' ||
    pipeline.phase === 'dispatching' ||
    pipeline.phase === 'polling';

  const startCloudBuild = async (buildOverride?: {
    platformsOverride?: TargetPlatforms;
    forceRelativeBaseOverride?: boolean;
    isAutoRetry?: boolean;
  }) => {
    const activeBlob = sourceZipBlobRef.current ?? sourceZipBlob;
    if (!analysis) return;
    if (!activeBlob) {
      setErrorMessage(
        `La sesión de "${analysis.archiveName}" fue recuperada tras recargar la pestaña, pero debes volver a seleccionar el archivo .zip para compilar.`
      );
      return;
    }

    const effectivePlatforms = buildOverride?.platformsOverride ?? platforms;
    const effectiveForceRelativeBase =
      buildOverride?.forceRelativeBaseOverride ?? forceRelativeBase;

    if (analysis.validationErrors.length > 0) {
      setErrorMessage(analysis.validationErrors[0]);
      return;
    }

    if (!githubConfig) {
      setIsConfigModalOpen(true);
      return;
    }

    if (!effectivePlatforms.android && !effectivePlatforms.windows) {
      setErrorMessage('Marca al menos una plataforma de destino para compilar.');
      return;
    }

    if (!buildOverride?.isAutoRetry) {
      setRetryCount(0);
      setAppliedAutoFixes([]);
    }

    stopPolling();
    const sessionId = activeSessionRef.current + 1;
    activeSessionRef.current = sessionId;
    const isStale = () => activeSessionRef.current !== sessionId;

    setErrorMessage(null);

    try {
      setPipeline({
        ...INITIAL_PIPELINE_STATE,
        phase: 'patching',
        progressPercent: 10,
        statusMessage:
          'Agente 3 parcheando proyecto por fragmentos (Capacitor, Electron y workflow GitHub Actions)...',
      });

      const effectiveAppName = identity?.appName.trim() || analysis.projectName;

      const patched = await buildPatchedFileSet(
        activeBlob,
        analysis,
        effectivePlatforms,
        {
          includeAndroidPublicSync: false,
          identity: identity ?? undefined,
          forceRelativeBase: effectiveForceRelativeBase,
        }
      );
      if (isStale()) return;

      setGeneratedFiles(patched.generatedFiles);
      setLastPatchRunAt(nowTimeLabel());
      setLastPatchSignature(
        computePatchSignature(
          identity,
          analysis,
          effectivePlatforms,
          effectiveForceRelativeBase
        )
      );
      setExplorerTab('generated');

      setPipeline((prev) => ({
        ...prev,
        phase: 'creating_branch',
        progressPercent: 15,
        totalUploadCount: patched.files.length,
        statusMessage: `Verificando ${githubConfig.owner}/${githubConfig.repo} y preparando ${patched.files.length} archivos (${formatMb(patched.totalPatchedBytes)})...`,
      }));

      const repoInfo = await verifyGitHubRepository(githubConfig);
      if (isStale()) return;

      await ensureWorkflowOnDefaultBranch(
        githubConfig,
        repoInfo.defaultBranch,
        patched.workflowContent
      );
      if (isStale()) return;

      const branchName = await createBuildBranch(
        githubConfig,
        repoInfo.defaultBranch,
        effectiveAppName
      );
      if (isStale()) return;

      setPipeline((prev) => ({
        ...prev,
        phase: 'uploading',
        branchName,
        progressPercent: 18,
        statusMessage: `Subiendo archivos del proyecto a la rama ${branchName}...`,
      }));

      await uploadFilesToBranch(
        githubConfig,
        branchName,
        patched.files,
        (uploaded, total, currentPath) => {
          if (isStale()) return;
          const uploadPct = 18 + Math.round((uploaded / Math.max(total, 1)) * 34);
          setPipeline((prev) => ({
            ...prev,
            uploadedCount: uploaded,
            totalUploadCount: total,
            progressPercent: uploadPct,
            statusMessage: `Subiendo ${currentPath} (${uploaded}/${total})...`,
          }));
        }
      );
      if (isStale()) return;

      setPipeline((prev) => ({
        ...prev,
        phase: 'dispatching',
        progressPercent: 55,
        statusMessage: `Disparando workflow build-release.yml en ${branchName}...`,
      }));

      await dispatchBuildWorkflow(githubConfig, branchName);
      if (isStale()) return;

      setPipeline((prev) => ({
        ...prev,
        phase: 'polling',
        progressPercent: 60,
        statusMessage:
          'Workflow disparado. Consultando estado de GitHub Actions cada 10 segundos...',
        lastCheckedAt: nowTimeLabel(),
      }));

      let trackedRunId: number | null = null;

      const pollOnce = async () => {
        if (isStale()) return;
        try {
          const runDetails =
            trackedRunId !== null
              ? await fetchRunStatusById(githubConfig, trackedRunId)
              : await findLatestRunForBranch(githubConfig, branchName);

          if (isStale()) return;

          if (!runDetails) {
            setPipeline((prev) => ({
              ...prev,
              lastCheckedAt: nowTimeLabel(),
              statusMessage:
                'Esperando a que GitHub Actions registre la ejecución del workflow...',
            }));
            return;
          }

          trackedRunId = runDetails.id;
          const totalJobs = Math.max(runDetails.jobs.length, 1);
          const completedJobs = runDetails.jobs.filter(
            (j) => j.status === 'completed'
          ).length;

          if (runDetails.status === 'completed') {
            stopPolling();

            if (runDetails.conclusion === 'success') {
              const artifacts = await fetchRunArtifacts(
                githubConfig,
                runDetails.id
              );
              if (isStale()) return;

              setPipeline((prev) => ({
                ...prev,
                phase: 'completed',
                progressPercent: 100,
                runId: runDetails.id,
                runUrl: runDetails.htmlUrl,
                runStatus: runDetails.status,
                runConclusion: runDetails.conclusion,
                jobs: runDetails.jobs,
                artifacts,
                lastCheckedAt: nowTimeLabel(),
                statusMessage:
                  'Instaladores compilados y listos para descargar directamente.',
              }));
            } else {
              setPipeline((prev) => ({
                ...prev,
                phase: 'failed',
                progressPercent: 100,
                runId: runDetails.id,
                runUrl: runDetails.htmlUrl,
                runStatus: runDetails.status,
                runConclusion: runDetails.conclusion,
                jobs: runDetails.jobs,
                isLoadingDiagnostics: true,
                errorDiagnostics: [],
                lastCheckedAt: nowTimeLabel(),
                statusMessage: `El workflow finalizó con estado "${
                  runDetails.conclusion ?? 'failure'
                }". Consultando detalles del error...`,
                errorMessage: null,
              }));

              const diagnostics = await fetchJobFailureDiagnostics(
                githubConfig,
                runDetails.id,
                runDetails.jobs
              );
              if (isStale()) return;

              setPipeline((prev) => ({
                ...prev,
                isLoadingDiagnostics: false,
                errorDiagnostics: diagnostics,
                statusMessage: `El workflow finalizó con estado "${
                  runDetails.conclusion ?? 'failure'
                }".`,
                errorMessage:
                  diagnostics.length === 0
                    ? `La compilación terminó con estado "${
                        runDetails.conclusion ?? 'failure'
                      }" sin jobs detallados disponibles.`
                    : null,
              }));
            }
            return;
          }

          const computedPct =
            runDetails.status === 'queued'
              ? 65
              : Math.min(95, 70 + Math.round((completedJobs / totalJobs) * 25));

          setPipeline((prev) => ({
            ...prev,
            phase: 'polling',
            progressPercent: computedPct,
            runId: runDetails.id,
            runUrl: runDetails.htmlUrl,
            runStatus: runDetails.status,
            runConclusion: runDetails.conclusion,
            jobs: runDetails.jobs,
            lastCheckedAt: nowTimeLabel(),
            statusMessage:
              runDetails.status === 'queued'
                ? 'En cola de GitHub Actions. Consultando cada 10 segundos...'
                : 'Compilando ejecutables en GitHub Actions. Consultando cada 10 segundos...',
          }));
        } catch (pollErr) {
          if (isStale()) return;
          setPipeline((prev) => ({
            ...prev,
            lastCheckedAt: nowTimeLabel(),
            statusMessage: `Error temporal consultando estado: ${
              pollErr instanceof Error ? pollErr.message : 'reintentando en 10s'
            }`,
          }));
        }
      };

      // Initial check 3 seconds after dispatch, then every 10 seconds
      window.setTimeout(() => {
        if (!isStale()) {
          void pollOnce();
        }
      }, 3000);

      pollingIntervalRef.current = window.setInterval(() => {
        void pollOnce();
      }, 10000);
    } catch (err) {
      stopPolling();
      if (isStale()) return;
      setPipeline((prev) => ({
        ...prev,
        phase: 'failed',
        statusMessage: 'El proceso de compilación automática se detuvo.',
        errorMessage:
          err instanceof Error
            ? err.message
            : 'Ocurrió un error al comunicarse con la API de GitHub.',
      }));
    }
  };

  const handleDownloadLocalZip = async () => {
    const activeBlob = sourceZipBlobRef.current ?? sourceZipBlob;
    if (!analysis) return;
    if (!activeBlob) {
      setErrorMessage(
        `La sesión de "${analysis.archiveName}" fue recuperada desde IndexedDB; vuelve a seleccionar el .zip para empaquetar y descargar.`
      );
      return;
    }
    if (analysis.validationErrors.length > 0) {
      setErrorMessage(analysis.validationErrors[0]);
      return;
    }
    if (!platforms.android && !platforms.windows) {
      setErrorMessage('Marca al menos una plataforma de destino para ensamblar.');
      return;
    }

    setIsExportingLocalZip(true);
    setErrorMessage(null);
    try {
      const patched = await buildPatchedFileSet(activeBlob, analysis, platforms, {
        includeAndroidPublicSync: true,
        identity: identity ?? undefined,
        forceRelativeBase,
      });
      setGeneratedFiles(patched.generatedFiles);
      setLastPatchRunAt(nowTimeLabel());
      setLastPatchSignature(
        computePatchSignature(identity, analysis, platforms, forceRelativeBase)
      );
      setExplorerTab('generated');
      await downloadAssembledProjectZip(patched.files, patched.artifactPrefix);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el paquete ensamblado local.'
      );
    } finally {
      setIsExportingLocalZip(false);
    }
  };

  const recordResolvedIssue = (
    detectedProblem: string,
    resolutionApplied: string
  ) => {
    const entry: ResolvedIssueRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      detectedProblem,
      resolutionApplied,
      timestamp: nowTimeLabel(),
    };
    setResolvedIssues((prev) => [entry, ...prev].slice(0, 15));
  };

  const handleRunPrePatch = async () => {
    const activeBlob = sourceZipBlobRef.current ?? sourceZipBlob;
    if (!analysis) return;
    if (!activeBlob) {
      setErrorMessage(
        `Sesión de "${analysis.archiveName}" recuperada desde IndexedDB: vuelve a seleccionar el .zip para inspeccionar y parchear sus configuraciones.`
      );
      return;
    }
    if (analysis.validationErrors.length > 0) {
      setErrorMessage(analysis.validationErrors[0]);
      return;
    }
    if (!platforms.android && !platforms.windows) {
      setErrorMessage('Marca al menos una plataforma de destino para auditar y corregir.');
      return;
    }

    setIsPatchingPreview(true);
    setErrorMessage(null);
    try {
      const patched = await buildPatchedFileSet(activeBlob, analysis, platforms, {
        includeAndroidPublicSync: false,
        previewOnly: true,
        identity: identity ?? undefined,
        forceRelativeBase,
      });
      setGeneratedFiles(patched.generatedFiles);
      setLastPatchRunAt(nowTimeLabel());
      setLastPatchSignature(
        computePatchSignature(identity, analysis, platforms, forceRelativeBase)
      );
      setExplorerTab('generated');
      const previewPaths = patched.generatedFiles
        .slice(0, 3)
        .map((f) => f.path)
        .join(', ');
      recordResolvedIssue(
        'Configuraciones o entradas por verificar antes de compilar',
        `Agente 3 generó y sincronizó ${patched.generatedFiles.length} archivos de configuración (${previewPaths}${patched.generatedFiles.length > 3 ? '...' : ''}).`
      );
    } catch (err) {
      console.error('[AutoBuilder] Error en Agente 3 (Parcheo):', err);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo aplicar la corrección previa del paquete.'
      );
    } finally {
      setIsPatchingPreview(false);
    }
  };

  const handleApplyDiagnosisFix = (action: AutoFixAction) => {
    if (action === 'open_github_config') {
      setIsConfigModalOpen(true);
      recordResolvedIssue(
        'Falta conexión con el repositorio y token de GitHub Actions',
        'Se abrió el modal de configuración del motor GitHub para vincular repositorio y token.'
      );
      return;
    }

    if (action === 'enable_all_platforms') {
      setPlatforms((prev) => ({
        ...prev,
        android: true,
        windows: true,
      }));
      setErrorMessage(null);
      recordResolvedIssue(
        'Sin plataformas de destino activas (Android y Windows desmarcados)',
        'Se activaron automáticamente Celular Android (.apk) y Windows (.exe).'
      );
      return;
    }

    if (action === 'normalize_identity_defaults') {
      if (!analysis) return;
      const sanitizeName = (raw: string) =>
        raw.replace(/[<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim();
      const genericPattern =
        /^(proyecto|app|mi-app|vite-project|untitled|document)$/i;

      const currentName = sanitizeName(identity?.appName || '');
      const fromProject = sanitizeName(analysis.projectName || '');
      const fromArchive = sanitizeName(
        analysis.archiveName.replace(/\.zip$/i, '')
      );

      let cleanName = currentName;
      if (!cleanName || cleanName.length < 2 || genericPattern.test(cleanName)) {
        if (fromProject && fromProject.length >= 2 && !genericPattern.test(fromProject)) {
          cleanName = fromProject;
        } else if (
          fromArchive &&
          fromArchive.length >= 2 &&
          !genericPattern.test(fromArchive)
        ) {
          cleanName = fromArchive;
        } else {
          cleanName = 'AutoBuilderApp';
        }
      }

      const currentDesc = (identity?.description || '').trim();
      const fromProjectDesc = (analysis.projectDescription || '').trim();
      const cleanDesc =
        currentDesc.length >= 8
          ? currentDesc
          : fromProjectDesc.length >= 8
          ? fromProjectDesc
          : `Aplicación "${cleanName}" empaquetada para Android e instalador Windows sin conexión.`;

      setIdentity((prev) => ({
        appName: cleanName,
        description: cleanDesc,
        iconDataUrl: prev?.iconDataUrl ?? null,
        iconFileName: prev?.iconFileName ?? null,
        iconPng512: prev?.iconPng512 ?? null,
        iconMipmaps: prev?.iconMipmaps ?? null,
      }));
      setErrorMessage(null);
      recordResolvedIssue(
        'Metadatos de identidad incompletos o con caracteres no válidos',
        `Se normalizaron nombre ("${cleanName}") y descripción para APK, EXE y package.json.`
      );
      return;
    }

    if (action === 'reapply_patches') {
      void handleRunPrePatch();
      return;
    }

    const activeBlob = sourceZipBlobRef.current ?? sourceZipBlob;
    if (retryCount >= MAX_AUTO_RETRIES || !activeBlob || !analysis) {
      return;
    }

    const nextPlatforms: TargetPlatforms = { ...platforms };
    let nextForceRelative = forceRelativeBase;
    let problemLabel = 'Fallo detectado en el pipeline de compilación en la nube';
    let resolutionLabel = 'Se lanzó un nuevo reintento controlado en GitHub Actions.';

    if (action === 'force_relative_base') {
      nextForceRelative = true;
      setForceRelativeBase(true);
      problemLabel =
        'Rutas absolutas ("/") provocan pantalla en blanco o fallo de assets en WebView/Electron';
      resolutionLabel =
        'Se activó base relativa ("./") en Vite/HTML y se relanzó la compilación.';
    } else if (action === 'switch_win7_compat') {
      nextPlatforms.windowsTarget = 'win7';
      setPlatforms(nextPlatforms);
      problemLabel =
        'Incompatibilidad de Electron/NSIS o arquitectura en el target Windows actual';
      resolutionLabel =
        'Se activó compatibilidad Windows 7 (x64 + 32 bits) y se relanzó la compilación.';
    } else if (action === 'android_orientation_free') {
      nextPlatforms.androidOrientation = 'unspecified';
      setPlatforms(nextPlatforms);
      problemLabel =
        'Conflicto de orientación fija en AndroidManifest.xml al compilar APK';
      resolutionLabel =
        'Se ajustó orientación Android a Libre ("unspecified") y se relanzó la compilación.';
    } else if (action === 'ensure_android_no_fullscreen') {
      nextPlatforms.androidFullscreen = false;
      setPlatforms(nextPlatforms);
      problemLabel =
        'Error de estilo o tema NoActionBar/Fullscreen en recursos Android';
      resolutionLabel =
        'Se desactivó modo pantalla completa forzada y se relanzó la compilación.';
    }

    recordResolvedIssue(problemLabel, resolutionLabel);
    setRetryCount((prev) => prev + 1);
    setAppliedAutoFixes((prev) =>
      prev.includes(action) ? prev : [...prev, action]
    );

    void startCloudBuild({
      platformsOverride: nextPlatforms,
      forceRelativeBaseOverride: nextForceRelative,
      isAutoRetry: true,
    });
  };

  const currentPatchSignature = computePatchSignature(
    identity,
    analysis,
    platforms,
    forceRelativeBase
  );
  const isOutOfSync =
    Boolean(analysis) &&
    generatedFiles.length > 0 &&
    lastPatchSignature !== null &&
    currentPatchSignature !== lastPatchSignature;

  const agentsReport = evaluateCoordinatedAgents({
    analysis,
    identity,
    platforms,
    generatedFiles,
    pipeline,
    retryCount,
    manualLogText,
    appliedAutoFixes,
    lastPatchRunAt,
    isPatchingPreview,
    hasSourceBlob: Boolean(sourceZipBlob),
    hasGitHubConfig: Boolean(githubConfig),
    zipErrorMessage: !analysis ? errorMessage : null,
    isOutOfSync,
    resolvedHistory: resolvedIssues,
  });

  const handleDownloadArtifact = async (artifact: BuildArtifactInfo) => {
    if (!githubConfig) return;
    setDownloadingArtifactId(artifact.id);
    setErrorMessage(null);
    try {
      await downloadDirectInstaller(githubConfig, artifact);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el instalador desde GitHub.'
      );
    } finally {
      setDownloadingArtifactId(null);
    }
  };

  const buildButtonLabel =
    platforms.android && platforms.windows
      ? 'Compilar APK y EXE ahora'
      : platforms.android
      ? 'Compilar APK ahora'
      : platforms.windows
      ? 'Compilar EXE ahora'
      : 'Selecciona una plataforma';

  return (
    <div className="min-h-screen bg-[#080C14] text-slate-100 neon-grid-surface flex flex-col">
      {/* Top Bar: 3 zones separated by gap-8 */}
      <header className="border-b border-slate-800/90 bg-[#080C14]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#cargar-zip"
            className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
          >
            AutoBuilder <span className="text-[#00E5FF]">Studio</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <a
              href="#cargar-zip"
              className="hover:text-[#00E5FF] transition-colors whitespace-nowrap shrink-0"
            >
              Subir ZIP
            </a>
            <a
              href="#analisis"
              className="hover:text-[#00E5FF] transition-colors whitespace-nowrap shrink-0"
            >
              Análisis
            </a>
            <a
              href="#agentes-coordinados"
              className="hover:text-[#00E5FF] transition-colors whitespace-nowrap shrink-0"
            >
              Agentes
            </a>
            <a
              href="#plataformas"
              className="hover:text-[#00E5FF] transition-colors whitespace-nowrap shrink-0"
            >
              Plataformas
            </a>
            <a
              href="#motor-compilacion"
              className="hover:text-[#00E5FF] transition-colors whitespace-nowrap shrink-0"
            >
              Compilación
            </a>
          </nav>

          <button
            type="button"
            onClick={() => setIsConfigModalOpen(true)}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              githubConfig
                ? 'border-[#A3E635]/55 bg-[#A3E635]/10 text-[#A3E635] hover:bg-[#A3E635]/20'
                : 'border-[#00E5FF]/55 bg-[#00E5FF]/10 text-[#00E5FF] hover:bg-[#00E5FF]/20'
            }`}
          >
            <PlugZap className="h-3.5 w-3.5" />
            <span>
              {githubConfig
                ? `Motor: ${githubConfig.owner}/${githubConfig.repo}`
                : 'Conectar Motor de Compilación'}
            </span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-10 space-y-8">
        {/* Hero Intro */}
        <section className="max-w-3xl space-y-2.5">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-50 text-balance">
            Compilación directa a APK y EXE en un clic
          </h1>
          <p className="text-base text-slate-400 leading-relaxed">
            Arrastra el <span className="font-mono text-slate-200">.zip</span> de tu proyecto Vite o React (hasta{' '}
            <span className="font-mono text-[#00E5FF] font-semibold">
              {MAX_ZIP_SIZE_LABEL}
            </span>
            ). AutoBuilder Studio lo indexa por fragmentos, lo parchea y te entrega los instaladores APK y EXE listos para descargar.
          </p>
        </section>

        {/* Dropzone */}
        <DropZone
          onFileSelected={handleFileSelected}
          onSelectionError={handleSelectionError}
          onClearProject={handleClearProject}
          onDismissRecoveryNotice={handleDismissRecoveryNotice}
          isLoading={isAnalyzing}
          loadingFileInfo={loadingFileInfo}
          loadProgress={zipLoadProgress}
          currentFileName={analysis?.archiveName ?? null}
          sourceOriginLabel={analysis?.sourceOriginLabel ?? null}
          needsReattachZip={Boolean(analysis && !sourceZipBlob)}
          recoveryNotice={recoveryNotice}
          errorMessage={errorMessage}
        />

        {analysis ? (
          <div className="space-y-8">
            {/* Origin Bar & Quick Reset */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-slate-800 bg-[#0B111C] px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono text-slate-300 min-w-0">
                <FolderOpen className="h-4 w-4 text-[#00E5FF] shrink-0" />
                <span className="text-[#00E5FF] font-semibold">
                  ZIP: {analysis.archiveName}
                </span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="truncate">
                  Origen: {analysis.sourceOriginLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={handleClearProject}
                disabled={isCompiling}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-950/25 px-3.5 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:border-rose-400 hover:bg-rose-950/45 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Borrar / Limpiar proyecto</span>
              </button>
            </div>

            {/* Project Detection Strip */}
            <section
              id="analisis"
              aria-label="Resumen del proyecto analizado"
              className="rounded-xl border border-slate-800 bg-[#0F1623] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800"
            >
              <div className="p-5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
                  <Package className="h-3.5 w-3.5 text-[#00E5FF]" />
                  <span>Nombre de la aplicación</span>
                </div>
                <p className="font-display text-lg font-semibold text-slate-50 truncate">
                  {identity?.appName.trim() || analysis.projectName}
                </p>
                <p className="text-xs text-slate-400 font-mono truncate">
                  ZIP: {analysis.archiveName} ({analysis.rootPrefix ? `raíz: ${analysis.rootPrefix}` : 'raíz /'})
                </p>
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  v{analysis.projectVersion} · {formatMb(analysis.totalContentBytes)} contenido (ZIP {formatMb(analysis.archiveSizeBytes)})
                </p>
                <p className="text-xs text-[#00E5FF] font-medium">
                  {PROJECT_KIND_LABELS[analysis.projectKind]}
                </p>
              </div>

              <div className="p-5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
                  <FolderCheck className="h-3.5 w-3.5 text-[#00E5FF]" />
                  <span>Carpeta android/ (Capacitor)</span>
                </div>
                <p
                  className={`font-display text-lg font-semibold ${
                    analysis.hasAndroidFolder ? 'text-[#A3E635]' : 'text-slate-100'
                  }`}
                >
                  {analysis.hasAndroidFolder ? 'Detectada' : 'Se generará en CI'}
                </p>
                <p className="text-xs text-slate-400">
                  {analysis.hasCapacitorConfigJson
                    ? 'capacitor.config.json presente'
                    : analysis.hasCapacitorConfigTs
                    ? 'Se migrará a capacitor.config.json'
                    : 'Se generará capacitor.config.json + plugins'}
                </p>
              </div>

              <div className="p-5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
                  <Server className="h-3.5 w-3.5 text-[#00E5FF]" />
                  <span>Entorno & Salida web</span>
                </div>
                <p
                  className={`font-display text-lg font-semibold ${
                    analysis.hasServerTs ? 'text-[#00E5FF]' : 'text-slate-100'
                  }`}
                >
                  {analysis.hasServerTs ? 'Con server.ts' : '100% autónomo offline'}
                </p>
                <p className="text-xs text-slate-400">
                  {analysis.hasViteConfig
                    ? `${analysis.viteConfigPath} → ${analysis.viteOutDir}/`
                    : `Carpeta de salida: ${analysis.viteOutDir}/`}
                </p>
              </div>

              <div className="p-5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
                  <FileCode className="h-3.5 w-3.5 text-[#00E5FF]" />
                  <span>Archivos y assets preservados</span>
                </div>
                <p className="font-display text-lg font-semibold text-slate-50 tabular-nums">
                  {analysis.totalFiles} archivos ({analysis.assetCount} assets)
                </p>
                <p className="text-xs text-[#A3E635] font-mono tabular-nums">
                  {formatMb(analysis.assetTotalBytes)} en multimedia/datos (sin recorte)
                </p>
              </div>
            </section>

            {/* Editable App Identity Panel (Name, Description, Icon) */}
            {identity && (
              <section
                id="identidad-app"
                aria-label="Identidad editable de la aplicación"
                className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[#00E5FF]" />
                      <h2 className="font-display text-lg font-semibold text-slate-50">
                        Identidad de la Aplicación
                      </h2>
                    </div>
                    <p className="text-xs text-slate-400">
                      Edita el nombre, la descripción y el ícono antes de compilar. Se inyectan automáticamente en APK, EXE (.ico/.png), HTML y <span className="font-mono text-slate-300">package.json</span>.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleResetIdentity}
                    disabled={isCompiling}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-[#00E5FF]/50 hover:text-[#00E5FF] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Restaurar del ZIP</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7 space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="app-identity-name"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Nombre de la aplicación
                      </label>
                      <input
                        id="app-identity-name"
                        type="text"
                        value={identity.appName}
                        disabled={isCompiling}
                        onChange={(e) =>
                          setIdentity((prev) =>
                            prev ? { ...prev, appName: e.target.value } : null
                          )
                        }
                        placeholder="Ej. Mi Juego Aventura"
                        className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00E5FF] focus:outline-none disabled:opacity-60"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="app-identity-desc"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Descripción de la aplicación
                      </label>
                      <textarea
                        id="app-identity-desc"
                        rows={2}
                        value={identity.description}
                        disabled={isCompiling}
                        onChange={(e) =>
                          setIdentity((prev) =>
                            prev ? { ...prev, description: e.target.value } : null
                          )
                        }
                        placeholder="Descripción breve para package.json, HTML meta description y metadata.json..."
                        className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00E5FF] focus:outline-none disabled:opacity-60 resize-y"
                      />
                    </div>
                  </div>

                  <div className="lg:col-span-5 rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3">
                    <div className="flex items-start gap-4">
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-700 bg-[#0F1623]">
                        {identity.iconDataUrl ? (
                          <img
                            src={identity.iconDataUrl}
                            alt="Vista previa del ícono de la aplicación"
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <ImagePlus className="h-6 w-6 text-slate-500" />
                        )}
                      </div>

                      <div className="space-y-1 min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-200">
                          Ícono de la aplicación
                        </p>
                        <p className="text-[11px] text-slate-400 break-words">
                          {identity.iconFileName
                            ? `Cargado: ${identity.iconFileName} (512×512 + 5 mipmaps Android)`
                            : analysis.existingIconPath
                            ? `Detectado en paquete: ${analysis.existingIconPath}`
                            : 'Sin ícono personalizado (PNG, JPG o WEBP)'}
                        </p>
                      </div>
                    </div>

                    <input
                      ref={iconInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => void handleIconFileChange(e)}
                      aria-label="Seleccionar ícono de la aplicación"
                      className="sr-only"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isCompiling || isProcessingIcon}
                        onClick={() => {
                          if (iconInputRef.current) {
                            iconInputRef.current.value = '';
                            iconInputRef.current.click();
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#00E5FF]/55 bg-[#00E5FF]/10 px-3 py-1.5 text-xs font-semibold text-[#00E5FF] transition-colors hover:bg-[#00E5FF]/20 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        <span>
                          {isProcessingIcon
                            ? 'Procesando ícono...'
                            : identity.iconDataUrl
                            ? 'Cambiar ícono'
                            : 'Subir ícono'}
                        </span>
                      </button>

                      {identity.iconDataUrl && (
                        <button
                          type="button"
                          disabled={isCompiling}
                          onClick={handleClearIcon}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-400/60 hover:text-rose-300 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Quitar ícono</span>
                        </button>
                      )}
                    </div>

                    {iconError && (
                      <p role="alert" className="text-xs text-rose-300">
                        {iconError}
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {analysis.validationErrors.length > 0 && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/50 bg-rose-950/30 p-4 space-y-1.5"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-200">
                  <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>Errores de estructura que impiden compilar</span>
                </div>
                <ul className="space-y-1 pl-6 text-xs text-rose-300 list-disc">
                  {analysis.validationErrors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {analysis.validationWarnings.length > 0 && (
              <div
                role="status"
                className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-4 space-y-1.5"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>Ajustes automáticos detectados antes de compilar</span>
                </div>
                <ul className="space-y-1 pl-6 text-xs text-amber-200/90 list-disc">
                  {analysis.validationWarnings.map((warn, idx) => (
                    <li key={idx}>{warn}</li>
                  ))}
                </ul>
              </div>
            )}

            <AgentsPanel
              report={agentsReport}
              hasProject={Boolean(analysis)}
              hasBlockingErrors={analysis.validationErrors.length > 0}
              isBusy={isCompiling || isExportingLocalZip}
              isPatchingPreview={isPatchingPreview}
              manualLogText={manualLogText}
              onManualLogChange={setManualLogText}
              onRunPrePatch={() => void handleRunPrePatch()}
              onInspectGeneratedFiles={() => setExplorerTab('generated')}
              onApplyDiagnosisFix={handleApplyDiagnosisFix}
            />

            {/* 2-Column Interactive Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              {/* Left Control & Live Cloud Compilation Column */}
              <div className="lg:col-span-5 flex flex-col gap-6">
                <section
                  id="plataformas"
                  className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-6"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <h2 className="font-display text-lg font-semibold text-slate-50">
                        Plataformas de Destino
                      </h2>
                      <p className="text-xs text-slate-400">
                        Ensambla el 100% de assets en memoria para descarga local o compilación directa en GitHub.
                      </p>
                    </div>
                  </div>

                  {/* Quick 3-mode Selector: Solo APK / Solo EXE / Ambos */}
                  <div
                    role="group"
                    aria-label="Modo de compilación"
                    className="grid grid-cols-3 gap-2 rounded-lg border border-slate-800 bg-[#090D16] p-1"
                  >
                    <button
                      type="button"
                      disabled={isCompiling}
                      onClick={() => applyPlatformPreset('apk')}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                        platforms.android && !platforms.windows
                          ? 'bg-[#00E5FF]/20 text-[#00E5FF]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Solo APK
                    </button>
                    <button
                      type="button"
                      disabled={isCompiling}
                      onClick={() => applyPlatformPreset('exe')}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                        !platforms.android && platforms.windows
                          ? 'bg-[#A3E635]/20 text-[#A3E635]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Solo EXE
                    </button>
                    <button
                      type="button"
                      disabled={isCompiling}
                      onClick={() => applyPlatformPreset('both')}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                        platforms.android && platforms.windows
                          ? 'bg-[#172235] text-slate-50'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Ambos (APK+EXE)
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div
                      className={`rounded-lg border transition-colors duration-150 ${
                        platforms.android
                          ? 'border-[#00E5FF]/70 bg-[#00E5FF]/[0.07]'
                          : 'border-slate-800 bg-[#090D16] hover:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={platforms.android}
                        disabled={isCompiling}
                        onClick={() => togglePlatform('android')}
                        className="w-full text-left p-4 flex items-start gap-3.5 cursor-pointer disabled:opacity-60"
                      >
                        <span className="mt-0.5 text-[#00E5FF] shrink-0">
                          {platforms.android ? (
                            <CheckSquare className="h-5 w-5" />
                          ) : (
                            <Square className="h-5 w-5 text-slate-500" />
                          )}
                        </span>
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <Smartphone className="h-4 w-4 text-[#00E5FF] shrink-0" />
                            <span className="text-sm font-semibold text-slate-100">
                              Celular Android (.apk)
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            Sincroniza <span className="font-mono text-slate-300">capacitor.config.json</span>, permisos, <span className="font-mono text-slate-300">noCompress</span> para assets y compila <span className="font-mono text-slate-300">app-debug.apk</span>.
                          </p>
                        </div>
                      </button>

                      {platforms.android && (
                        <div className="border-t border-[#00E5FF]/20 px-4 py-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-slate-400">
                              Orientación:
                            </span>
                            <div className="grid grid-cols-3 gap-1.5">
                              {(
                                [
                                  { id: 'unspecified', label: 'Libre' },
                                  { id: 'landscape', label: 'Horizontal' },
                                  { id: 'portrait', label: 'Vertical' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  disabled={isCompiling}
                                  onClick={() => setAndroidOrientation(opt.id)}
                                  className={`rounded-md border px-2 py-1 text-[11px] font-mono transition-colors cursor-pointer disabled:opacity-60 ${
                                    platforms.androidOrientation === opt.id
                                      ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF] font-semibold'
                                      : 'border-slate-700 bg-[#080C14] text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-slate-400">
                              Modo pantalla completa (NoActionBar):
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={platforms.androidFullscreen}
                              disabled={isCompiling}
                              onClick={toggleAndroidFullscreen}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-mono transition-colors cursor-pointer disabled:opacity-60 ${
                                platforms.androidFullscreen
                                  ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF] font-semibold'
                                  : 'border-slate-700 bg-[#080C14] text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {platforms.androidFullscreen ? 'Activada' : 'Estándar'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div
                      className={`rounded-lg border transition-colors duration-150 ${
                        platforms.windows
                          ? 'border-[#A3E635]/70 bg-[#A3E635]/[0.07]'
                          : 'border-slate-800 bg-[#090D16] hover:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={platforms.windows}
                        disabled={isCompiling}
                        onClick={() => togglePlatform('windows')}
                        className="w-full text-left p-4 flex items-start gap-3.5 cursor-pointer disabled:opacity-60"
                      >
                        <span className="mt-0.5 text-[#A3E635] shrink-0">
                          {platforms.windows ? (
                            <CheckSquare className="h-5 w-5" />
                          ) : (
                            <Square className="h-5 w-5 text-slate-500" />
                          )}
                        </span>
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <Monitor className="h-4 w-4 text-[#A3E635] shrink-0" />
                            <span className="text-sm font-semibold text-slate-100">
                              Computadora Windows (.exe instalador)
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            Inyecta <span className="font-mono text-slate-300">electron/main.js</span> + <span className="font-mono text-slate-300">preload.js</span> y empaqueta el instalador NSIS <span className="font-mono text-slate-300">.exe</span> sin conexión.
                          </p>
                        </div>
                      </button>

                      {platforms.windows && (
                        <div className="border-t border-[#A3E635]/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-400">
                            Compatibilidad Windows:
                          </span>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={isCompiling}
                              onClick={() => setWindowsTarget('win10')}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-mono transition-colors cursor-pointer disabled:opacity-60 ${
                                platforms.windowsTarget === 'win10'
                                  ? 'border-[#A3E635] bg-[#A3E635]/20 text-[#A3E635] font-semibold'
                                  : 'border-slate-700 bg-[#080C14] text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Win 10/11 (x64)
                            </button>
                            <button
                              type="button"
                              disabled={isCompiling}
                              onClick={() => setWindowsTarget('win7')}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-mono transition-colors cursor-pointer disabled:opacity-60 ${
                                platforms.windowsTarget === 'win7'
                                  ? 'border-[#A3E635] bg-[#A3E635]/20 text-[#A3E635] font-semibold'
                                  : 'border-slate-700 bg-[#080C14] text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Win 7 (x64+32b)
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* GitHub Engine Connection Summary */}
                  <div className="border-t border-slate-800 pt-4 flex items-center justify-between gap-3 text-xs">
                    {githubConfig ? (
                      <>
                        <div className="min-w-0">
                          <span className="text-slate-400">Repositorio compilador: </span>
                          <span className="font-mono text-slate-100 truncate">
                            {githubConfig.owner}/{githubConfig.repo}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsConfigModalOpen(true)}
                          className="text-[#00E5FF] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Cambiar
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="text-amber-300">
                          Falta conectar tu token y repositorio de GitHub.
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsConfigModalOpen(true)}
                          className="text-[#00E5FF] font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Conectar ahora
                        </button>
                      </>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => void startCloudBuild()}
                      disabled={
                        isCompiling ||
                        !sourceZipBlob ||
                        (!platforms.android && !platforms.windows) ||
                        analysis.validationErrors.length > 0
                      }
                      className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg bg-[#00E5FF] px-5 py-3.5 text-sm font-bold text-[#041019] transition-colors duration-150 hover:bg-[#4FF0FF] disabled:opacity-45 disabled:cursor-not-allowed neon-glow-cyan whitespace-nowrap cursor-pointer"
                    >
                      <Rocket className="h-4 w-4" />
                      <span>
                        {isCompiling
                          ? 'Compilación automática en proceso...'
                          : !sourceZipBlob
                          ? 'Vuelve a seleccionar el .zip para compilar'
                          : buildButtonLabel}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDownloadLocalZip()}
                      disabled={
                        isCompiling ||
                        isExportingLocalZip ||
                        !sourceZipBlob ||
                        (!platforms.android && !platforms.windows) ||
                        analysis.validationErrors.length > 0
                      }
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#090D16] px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors duration-150 hover:border-[#A3E635]/60 hover:text-[#A3E635] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>
                        {isExportingLocalZip
                          ? 'Empaquetando proyecto completo (.zip)...'
                          : !sourceZipBlob
                          ? 'Vuelve a seleccionar el .zip para descargar'
                          : 'Descargar paquete ensamblado local (.zip)'}
                      </span>
                    </button>
                  </div>
                </section>

                <BuildPipelinePanel
                  pipeline={pipeline}
                  platforms={platforms}
                  targetAppName={identity?.appName.trim() || analysis.projectName}
                  downloadingArtifactId={downloadingArtifactId}
                  onDownloadArtifact={(artifact) => void handleDownloadArtifact(artifact)}
                />
              </div>

              {/* Right File Explorer & Generated Patch Inspector */}
              <div className="lg:col-span-7">
                <FileExplorer
                  key={`${analysis.archiveName}-${analysis.totalFiles}`}
                  keyFiles={analysis.keyFiles}
                  allFiles={analysis.allFiles}
                  generatedFiles={generatedFiles}
                  archiveName={analysis.archiveName}
                  sourceOriginLabel={analysis.sourceOriginLabel}
                  rootPrefix={analysis.rootPrefix}
                  activeTab={explorerTab}
                  onTabChange={setExplorerTab}
                />
              </div>
            </div>
          </div>
        ) : (
          /* Empty State Feature Summary */
          <section
            id="motor-compilacion"
            className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2"
          >
            <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-2.5">
              <PlugZap className="h-5 w-5 text-[#00E5FF]" />
              <h3 className="font-display text-base font-semibold text-slate-100">
                1. Conexión única con GitHub
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Configura tu PAT y repositorio compilador una sola vez en <span className="font-mono text-slate-200">localStorage</span> mediante el botón superior.
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-2.5">
              <CloudUpload className="h-5 w-5 text-[#00E5FF]" />
              <h3 className="font-display text-base font-semibold text-slate-100">
                2. Subida y compilación automática
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Sube el proyecto parcheado a una nueva rama vía API, dispara <span className="font-mono text-slate-200">build-release.yml</span> y monitorea el avance cada 10 segundos.
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-2.5">
              <Download className="h-5 w-5 text-[#A3E635]" />
              <h3 className="font-display text-base font-semibold text-slate-100">
                3. Descarga directa APK y EXE
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Al finalizar la ejecución en verde, descarga directamente tu instalador <span className="font-mono text-slate-200">.apk</span> para celular y <span className="font-mono text-slate-200">.exe</span> para Windows.
              </p>
            </div>
          </section>
        )}

        {!analysis && (
          <AgentsPanel
            report={agentsReport}
            hasProject={false}
            hasBlockingErrors={false}
            isBusy={isAnalyzing}
            isPatchingPreview={false}
            manualLogText={manualLogText}
            onManualLogChange={setManualLogText}
            onRunPrePatch={() => void handleRunPrePatch()}
            onInspectGeneratedFiles={() => setExplorerTab('generated')}
            onApplyDiagnosisFix={handleApplyDiagnosisFix}
          />
        )}
      </main>

      <footer className="border-t border-slate-800/80 bg-[#080C14] py-5">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-2 px-6 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5 text-[#00E5FF]" />
            <span>AutoBuilder Studio</span>
          </div>
          <span>Compilación automatizada vía API REST de GitHub Actions</span>
        </div>
      </footer>

      {isConfigModalOpen && (
        <GitHubConfigModal
          isOpen={isConfigModalOpen}
          initialConfig={githubConfig}
          onClose={() => setIsConfigModalOpen(false)}
          onSave={handleSaveGitHubConfig}
          onDisconnect={handleDisconnectGitHub}
        />
      )}
    </div>
  );
}

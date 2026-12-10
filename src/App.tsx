import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import studioAppIconUrl from './assets/images/autobuilder-studio-app-icon.png';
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
  updateMobilePickerMarkerStage,
  writeMobilePickerMarker,
  type ZipLoadProgressState,
} from './components/DropZone';
import { FileExplorer } from './components/FileExplorer';
import { GitHubConfigModal } from './components/GitHubConfigModal';
import { BuildPipelinePanel } from './components/BuildPipelinePanel';
import { AgentsPanel } from './components/AgentsPanel';
import { MultiplayerAuditPanel } from './components/MultiplayerAuditPanel';
import { NetworkApprovalModal } from './components/NetworkApprovalModal';
import { AppBuildRegistryPanel } from './components/AppBuildRegistryPanel';
import { Win7PortPanel } from './components/Win7PortPanel';
import { SavedFileModal } from './components/SavedFileModal';
import {
  openOrShareSavedFile,
  resaveCompiledFileCopy,
  subscribeSavedFiles,
  type SavedFileRecord,
} from './utils/universalFileSaver';
import {
  analyzeProjectZip,
  formatBytesReadable,
  MAX_ZIP_SIZE_LABEL,
} from './utils/zipAnalyzer';
import {
  buildPatchedFileSet,
  isZeroOrEmptyVersionName,
  sanitizeAppId,
} from './utils/packagePatcher';
import { processAppIconFile } from './utils/iconProcessor';
import {
  evaluateCoordinatedAgents,
  MAX_AUTO_RETRIES,
  selectSafeAutoHealFix,
} from './utils/buildAgents';
import {
  computeMultiplayerPatchPlan,
  createInitialMultiplayerConfig,
  requiresMultiplayerApprovalBeforeApk,
} from './utils/networkAuditor';
import {
  clearStudioSession,
  loadStudioSession,
  markPickerPendingInSession,
  saveStudioSession,
} from './utils/sessionPersistence';
import {
  findMatchingCompiledApp,
  loadCompiledAppsRegistry,
  loadCompiledAppsRegistrySync,
  normalizeApkVersionCode,
  normalizeApkVersionName,
  parseCompiledApkInfoFromArtifactName,
  removeCompiledAppRecord,
  resolveSuggestedNextVersionCode,
  saveLegacyNextVersionCodeForAppId,
  upsertCompiledAppBuild,
} from './utils/appBuildRegistry';
import {
  buildUniqueApkFileName,
  checkRepoSigningSecrets,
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
  type RepoSigningSecretStatus,
} from './utils/githubCompiler';
import type {
  AndroidOrientation,
  AppIdentityOverride,
  AutoFixAction,
  BuildArtifactInfo,
  BuildPipelineState,
  CompiledAppRecord,
  GeneratedArtifactFile,
  GitHubEngineConfig,
  JobErrorDiagnostic,
  MultiplayerAuditConfig,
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
  forceRelativeBase: boolean,
  gradleMemoryBoost: boolean,
  useLegacyNpmPeerDeps: boolean,
  hardenAndroidSdkJava: boolean,
  multiplayerConfig?: MultiplayerAuditConfig | null
): string {
  const name = (identity?.appName ?? analysis?.projectName ?? '').trim();
  const desc = (identity?.description ?? analysis?.projectDescription ?? '').trim();
  const appId = (identity?.appId ?? analysis?.existingAppId ?? '').trim();
  const versionName = normalizeApkVersionName(
    identity?.versionName,
    normalizeApkVersionName(analysis?.projectVersion, '1.0.0')
  );
  const versionCode = normalizeApkVersionCode(
    identity?.versionCode,
    normalizeApkVersionCode(analysis?.existingVersionCode, 1)
  );
  const hasIcon = Boolean(identity?.iconPng512 || identity?.iconDataUrl);
  return JSON.stringify({
    name,
    desc,
    appId,
    versionName,
    versionCode,
    hasIcon,
    iconBgHex: identity?.iconBgHex ?? null,
    android: platforms.android,
    windows: platforms.windows,
    windowsTarget: platforms.windowsTarget,
    androidOrientation: platforms.androidOrientation,
    androidFullscreen: platforms.androidFullscreen,
    forceRelativeBase,
    gradleMemoryBoost,
    useLegacyNpmPeerDeps,
    hardenAndroidSdkJava,
    mpEnabled: Boolean(multiplayerConfig?.enabled),
    mpApproved: Boolean(multiplayerConfig?.approvedForBuild),
    mpMode: multiplayerConfig?.selectedMode ?? null,
    mpUrl: multiplayerConfig?.proposedSignalingUrl ?? '',
    mpPublicUrl: multiplayerConfig?.publicUrlInput ?? '',
  });
}

export default function App() {
  const [activeSegment, setActiveSegment] = useState<'apk' | 'win7-port'>('apk');
  const [studioIconBroken, setStudioIconBroken] = useState(false);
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
  const [repoSigningStatus, setRepoSigningStatus] =
    useState<RepoSigningSecretStatus>('unknown');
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
  const [forceRelativeBase, setForceRelativeBase] = useState(true);
  const [gradleMemoryBoost, setGradleMemoryBoost] = useState(true);
  const [useLegacyNpmPeerDeps, setUseLegacyNpmPeerDeps] = useState(true);
  const [hardenAndroidSdkJava, setHardenAndroidSdkJava] = useState(false);
  const [lastPatchSignature, setLastPatchSignature] = useState<string | null>(null);
  const [resolvedIssues, setResolvedIssues] = useState<ResolvedIssueRecord[]>([]);
  const [multiplayerConfig, setMultiplayerConfig] =
    useState<MultiplayerAuditConfig | null>(null);
  const [isNetworkApprovalOpen, setIsNetworkApprovalOpen] = useState(false);
  const [pendingApkCompileAfterApproval, setPendingApkCompileAfterApproval] =
    useState(false);
  const [compiledApps, setCompiledApps] = useState<CompiledAppRecord[]>(() =>
    loadCompiledAppsRegistrySync()
  );
  const [pendingRegistryTarget, setPendingRegistryTarget] =
    useState<CompiledAppRecord | null>(null);
  const [registryNotice, setRegistryNotice] = useState<string | null>(null);
  const [activeSavedModal, setActiveSavedModal] = useState<SavedFileRecord | null>(null);
  const [lastPipelineSavedRecord, setLastPipelineSavedRecord] =
    useState<SavedFileRecord | null>(null);

  const pollingIntervalRef = useRef<number | null>(null);
  const autoHealTimerRef = useRef<number | null>(null);
  const activeSessionRef = useRef<number>(0);
  const sourceZipBlobRef = useRef<Blob | null>(null);
  const hasHydratedSessionRef = useRef<boolean>(false);
  const iconInputRef = useRef<HTMLInputElement>(null);

  const compiledAppsRef = useRef<CompiledAppRecord[]>(compiledApps);
  compiledAppsRef.current = compiledApps;
  const pendingRegistryTargetRef = useRef<CompiledAppRecord | null>(null);
  pendingRegistryTargetRef.current = pendingRegistryTarget;
  const retryCountRef = useRef(0);
  retryCountRef.current = retryCount;
  const appliedAutoFixesRef = useRef<string[]>([]);
  appliedAutoFixesRef.current = appliedAutoFixes;
  const platformsRef = useRef(platforms);
  platformsRef.current = platforms;
  const forceRelativeBaseRef = useRef(forceRelativeBase);
  forceRelativeBaseRef.current = forceRelativeBase;
  const gradleMemoryBoostRef = useRef(gradleMemoryBoost);
  gradleMemoryBoostRef.current = gradleMemoryBoost;
  const useLegacyNpmPeerDepsRef = useRef(useLegacyNpmPeerDeps);
  useLegacyNpmPeerDepsRef.current = useLegacyNpmPeerDeps;
  const hardenAndroidSdkJavaRef = useRef(hardenAndroidSdkJava);
  hardenAndroidSdkJavaRef.current = hardenAndroidSdkJava;
  const multiplayerConfigRef = useRef<MultiplayerAuditConfig | null>(null);
  multiplayerConfigRef.current = multiplayerConfig;

  const stopPolling = () => {
    if (pollingIntervalRef.current !== null) {
      window.clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
    if (autoHealTimerRef.current !== null) {
      window.clearTimeout(autoHealTimerRef.current);
      autoHealTimerRef.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (!githubConfig) {
      setRepoSigningStatus('unknown');
      return;
    }
    void checkRepoSigningSecrets(githubConfig).then((res) => {
      if (!cancelled) {
        setRepoSigningStatus(res.status);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [githubConfig]);

  useEffect(() => {
    let cancelled = false;
    // Consume and clear any pending picker/reading marker immediately on mount
    const consumedMarker = consumeMobilePickerMarker();
    const unsubscribeSaved = subscribeSavedFiles((saved) => {
      setActiveSavedModal(saved);
    });

    const hydrateFromPersistence = async () => {
      try {
        const [persisted, hydratedRegistry] = await Promise.all([
          loadStudioSession(),
          loadCompiledAppsRegistry(),
        ]);
        if (cancelled) return;

        compiledAppsRef.current = hydratedRegistry;
        setCompiledApps(hydratedRegistry);

        if (persisted?.pickerPendingAt != null) {
          void markPickerPendingInSession(null);
        }

        const hasRecentMarker =
          consumedMarker !== null &&
          Date.now() - consumedMarker.ts >= 0 &&
          Date.now() - consumedMarker.ts < 10 * 60 * 1000;

        if (persisted) {
          if (persisted.analysis) {
            setAnalysis(persisted.analysis);
            setMultiplayerConfig((prev) =>
              prev ?? createInitialMultiplayerConfig(persisted.analysis)
            );
          }
          if (persisted.identity) {
            setIdentity({
              ...persisted.identity,
              versionName: normalizeApkVersionName(
                persisted.identity.versionName,
                normalizeApkVersionName(persisted.analysis?.projectVersion, '1.0.0')
              ),
              versionCode: normalizeApkVersionCode(
                persisted.identity.versionCode,
                normalizeApkVersionCode(persisted.analysis?.existingVersionCode, 1)
              ),
            });
          }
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
          setForceRelativeBase(persisted.forceRelativeBase ?? true);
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
                persisted.forceRelativeBase ?? true,
                true,
                true,
                false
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
            const stageText =
              consumedMarker.stage === 'analyzing'
                ? '3. Analizando'
                : consumedMarker.stage === 'indexing'
                ? '2. Descomprimiendo'
                : '1. Leyendo fragmentos';
            const pctText =
              typeof consumedMarker.percent === 'number'
                ? ` (${consumedMarker.percent}%)`
                : '';
            const isLargeConstrained =
              (consumedMarker.inIframe || consumedMarker.isMobile) &&
              exactBytes >= CONSTRAINED_MOBILE_FILE_THRESHOLD_BYTES;

            setErrorMessage(
              `Carga interrumpida por recarga del navegador en etapa "${stageText}${pctText}" para "${
                consumedMarker.fileName || 'proyecto.zip'
              }" (tamaño exacto: ${exactLabel}). El <input> SÍ recibió files[0], pero la recarga detuvo el proceso${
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
          const stageText =
            consumedMarker.stage === 'analyzing'
              ? '3. Analizando'
              : consumedMarker.stage === 'indexing'
              ? '2. Descomprimiendo'
              : '1. Leyendo fragmentos';
          const pctText =
            typeof consumedMarker.percent === 'number'
              ? ` (${consumedMarker.percent}%)`
              : '';
          setErrorMessage(
            `Carga interrumpida por recarga del navegador en etapa "${stageText}${pctText}" para "${
              consumedMarker.fileName || 'proyecto.zip'
            }" (tamaño exacto: ${exactLabel}). El <input> SÍ recibió files[0], pero la recarga del navegador móvil/Preview interrumpió la lectura. Si el paquete supera 20–30 MB, ábrelo en una pestaña/ventana completa o desde escritorio.`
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
      unsubscribeSaved();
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
    setForceRelativeBase(true);
    setGradleMemoryBoost(true);
    setUseLegacyNpmPeerDeps(true);
    setHardenAndroidSdkJava(false);
    setLastPatchSignature(null);
    setResolvedIssues([]);
    setMultiplayerConfig(null);
    setIsNetworkApprovalOpen(false);
    setPendingApkCompileAfterApproval(false);

    let lastMarkerStage: 'reading' | 'indexing' | 'analyzing' = 'reading';
    let lastMarkerPercent = 0;

    try {
      const result = await analyzeProjectZip(file, safeName, (progress) => {
        if (activeSessionRef.current !== sessionId) return;
        if (
          progress.stage !== lastMarkerStage ||
          Math.abs(progress.percent - lastMarkerPercent) >= 10
        ) {
          lastMarkerStage = progress.stage;
          lastMarkerPercent = progress.percent;
          updateMobilePickerMarkerStage(
            safeName,
            fileSizeBytes,
            progress.stage,
            progress.percent
          );
        }
        setZipLoadProgress({
          ...progress,
          fileName: safeName,
        });
      });
      if (activeSessionRef.current !== sessionId) return;

      const explicitTarget = pendingRegistryTargetRef.current;
      const autoMatchedRecord =
        explicitTarget ??
        findMatchingCompiledApp(compiledAppsRef.current, {
          packageName: result.analysis.existingAppId,
          appName: result.analysis.projectName,
          archiveName: safeName,
        });

      const resolvedAppId = explicitTarget
        ? explicitTarget.packageName
        : autoMatchedRecord
        ? autoMatchedRecord.packageName
        : result.analysis.existingAppId?.trim() ||
          sanitizeAppId(result.analysis.projectName);

      const initialVersionCode = resolveSuggestedNextVersionCode(
        autoMatchedRecord,
        result.analysis.existingVersionCode,
        resolvedAppId
      );

      const zipVersion = isZeroOrEmptyVersionName(result.analysis.projectVersion)
        ? ''
        : normalizeApkVersionName(result.analysis.projectVersion, '1.0.0');
      const registeredVersionName = autoMatchedRecord
        ? normalizeApkVersionName(autoMatchedRecord.lastVersionName, '1.0.0')
        : '1.0.0';
      const resolvedVersionName =
        autoMatchedRecord && (!zipVersion || zipVersion === '1.0.0')
          ? registeredVersionName
          : normalizeApkVersionName(zipVersion, registeredVersionName);

      const genericNamePattern =
        /^(proyecto|app|mi-app|vite-project|react-app|untitled|document)$/i;
      const resolvedAppName = explicitTarget
        ? explicitTarget.appName
        : autoMatchedRecord &&
          genericNamePattern.test(result.analysis.projectName.trim())
        ? autoMatchedRecord.appName
        : result.analysis.projectName;

      const resolvedDescription =
        result.analysis.projectDescription?.trim() ||
        autoMatchedRecord?.description ||
        '';

      const nextIdentity: AppIdentityOverride = {
        appName: resolvedAppName,
        description: resolvedDescription,
        appId: resolvedAppId,
        versionName: resolvedVersionName,
        versionCode: initialVersionCode,
        iconDataUrl: null,
        iconFileName: null,
        iconPng512: null,
        iconMipmaps: null,
        iconBgHex: null,
      };
      const baseMpConfig = createInitialMultiplayerConfig(result.analysis);
      const initialMpConfig: MultiplayerAuditConfig =
        autoMatchedRecord?.publicUrl && !baseMpConfig.publicUrlInput
          ? {
              ...baseMpConfig,
              publicUrlInput: autoMatchedRecord.publicUrl,
            }
          : baseMpConfig;
      multiplayerConfigRef.current = initialMpConfig;

      if (autoMatchedRecord) {
        setRegistryNotice(
          `App reconocida en tu registro (${autoMatchedRecord.appName} · ${autoMatchedRecord.packageName}): último build v${autoMatchedRecord.lastVersionName} (#${autoMatchedRecord.lastVersionCode}). Se sugirió automáticamente Build #${initialVersionCode}.`
        );
      } else {
        setRegistryNotice(null);
      }
      if (explicitTarget) {
        pendingRegistryTargetRef.current = null;
        setPendingRegistryTarget(null);
      }

      sourceZipBlobRef.current = file;
      setSourceZipBlob(file);
      setAnalysis(result.analysis);
      setIdentity(nextIdentity);
      setMultiplayerConfig(initialMpConfig);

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
        forceRelativeBase: true,
        lastPatchRunAt: null,
        sourceFileBlob: file,
        sourceFileName: safeName,
        sourceFileSize: fileSizeBytes,
      });
    } catch (err) {
      console.error('[AutoBuilder] Error cargando o analizando archivo ZIP:', err);
      sourceZipBlobRef.current = null;
      multiplayerConfigRef.current = null;
      setSourceZipBlob(null);
      setAnalysis(null);
      setIdentity(null);
      setMultiplayerConfig(null);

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
    setForceRelativeBase(true);
    setGradleMemoryBoost(true);
    setUseLegacyNpmPeerDeps(true);
    setHardenAndroidSdkJava(false);
    setLastPatchSignature(null);
    setResolvedIssues([]);
    multiplayerConfigRef.current = null;
    setMultiplayerConfig(null);
    setIsNetworkApprovalOpen(false);
    setPendingApkCompileAfterApproval(false);
    pendingRegistryTargetRef.current = null;
    setPendingRegistryTarget(null);
    setRegistryNotice(null);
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
              iconBgHex: processed.iconBgHex,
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
            iconBgHex: null,
          }
        : null
    );
  };

  const handleResetIdentity = () => {
    if (!analysis) return;
    setIconError(null);
    const matched = findMatchingCompiledApp(compiledAppsRef.current, {
      packageName: analysis.existingAppId,
      appName: analysis.projectName,
      archiveName: analysis.archiveName,
    });
    const resolvedAppId =
      matched?.packageName ||
      analysis.existingAppId?.trim() ||
      sanitizeAppId(analysis.projectName);
    const nextCode = resolveSuggestedNextVersionCode(
      matched,
      analysis.existingVersionCode,
      resolvedAppId
    );
    setIdentity({
      appName: analysis.projectName,
      description: analysis.projectDescription,
      appId: resolvedAppId,
      versionName: normalizeApkVersionName(
        analysis.projectVersion,
        normalizeApkVersionName(matched?.lastVersionName, '1.0.0')
      ),
      versionCode: normalizeApkVersionCode(nextCode, 1),
      iconDataUrl: null,
      iconFileName: null,
      iconPng512: null,
      iconMipmaps: null,
      iconBgHex: null,
    });
  };

  const handleSelectRegisteredApp = (record: CompiledAppRecord) => {
    const nextCode = normalizeApkVersionCode(record.lastVersionCode, 1) + 1;
    const safeRegisteredVersionName = normalizeApkVersionName(
      record.lastVersionName,
      normalizeApkVersionName(analysis?.projectVersion, '1.0.0')
    );
    if (analysis) {
      setIdentity((prev) => ({
        appName: record.appName || prev?.appName || analysis.projectName,
        description:
          prev?.description?.trim() ||
          record.description ||
          analysis.projectDescription,
        appId: record.packageName,
        versionName: safeRegisteredVersionName,
        versionCode: nextCode,
        iconDataUrl: prev?.iconDataUrl ?? null,
        iconFileName: prev?.iconFileName ?? null,
        iconPng512: prev?.iconPng512 ?? null,
        iconMipmaps: prev?.iconMipmaps ?? null,
        iconBgHex: prev?.iconBgHex ?? null,
      }));
      saveLegacyNextVersionCodeForAppId(record.packageName, nextCode);
      if (record.publicUrl) {
        setMultiplayerConfig((prev) =>
          prev && !prev.publicUrlInput
            ? { ...prev, publicUrlInput: record.publicUrl ?? '' }
            : prev
        );
      }
      setRegistryNotice(
        `App "${record.appName}" (${record.packageName}) aplicada al proyecto: versión v${safeRegisteredVersionName} · Build #${nextCode} listo para actualizar.`
      );
      recordResolvedIssue(
        'Alineación con historial persistente de aplicaciones',
        `Se aplicó ${record.packageName} y Build #${nextCode} desde el registro de "${record.appName}".`,
        'Registro de Apps',
        ['android/app/build.gradle', 'capacitor.config.json', 'android/version.properties']
      );
      document
        .getElementById('identidad-app')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    pendingRegistryTargetRef.current = record;
    setPendingRegistryTarget(record);
    setRegistryNotice(
      `Actualización preparada para "${record.appName}" (${record.packageName}). Sube el .zip para continuar en Build #${nextCode}.`
    );
    document
      .getElementById('cargar-zip')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleCancelPendingRegistryTarget = () => {
    pendingRegistryTargetRef.current = null;
    setPendingRegistryTarget(null);
    setRegistryNotice(null);
  };

  const handleRemoveRegisteredApp = async (recordId: string) => {
    const nextList = await removeCompiledAppRecord(compiledAppsRef.current, recordId);
    compiledAppsRef.current = nextList;
    setCompiledApps(nextList);
    if (pendingRegistryTargetRef.current?.id === recordId) {
      pendingRegistryTargetRef.current = null;
      setPendingRegistryTarget(null);
    }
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

  const resolveAutoFixMutation = (
    action: AutoFixAction,
    baseState: {
      platforms: TargetPlatforms;
      forceRelativeBase: boolean;
      gradleMemoryBoost: boolean;
      useLegacyNpmPeerDeps: boolean;
      hardenAndroidSdkJava: boolean;
    }
  ) => {
    const nextPlatforms: TargetPlatforms = { ...baseState.platforms };
    let nextForceRelative = baseState.forceRelativeBase;
    let nextGradleBoost = baseState.gradleMemoryBoost;
    let nextLegacyNpm = baseState.useLegacyNpmPeerDeps;
    let nextHardenSdkJava = baseState.hardenAndroidSdkJava;
    let problemLabel = 'Fallo detectado en el pipeline de compilación';
    let resolutionLabel = 'Se aplicaron correcciones en parches y workflows.';
    let affectedFiles: string[] = ['.github/workflows/build-release.yml'];

    if (action === 'harden_gradle_memory') {
      nextGradleBoost = true;
      problemLabel =
        'Gradle / Kotlin agotó la memoria RAM (OutOfMemoryError / Heap / Metaspace)';
      resolutionLabel =
        'Se elevó heap Gradle a 4 GB (-Xmx4096m), Metaspace 1 GB, workers=2 y GRADLE_OPTS en workflows.';
      affectedFiles = [
        'android/gradle.properties',
        'scripts/configure-android-game.cjs',
        '.github/workflows/build-release.yml',
        '.github/workflows/build-apk.yml',
      ];
    } else if (action === 'harden_android_sdk_java') {
      nextHardenSdkJava = true;
      problemLabel =
        'Desajuste de versión Java / JVM target o configuración de Android SDK/NDK en Gradle';
      resolutionLabel =
        'Se alineó JavaVersion.VERSION_21 y kotlinOptions.jvmTarget="21" en android/app/build.gradle.';
      affectedFiles = [
        'android/app/build.gradle',
        'scripts/configure-android-game.cjs',
        '.github/workflows/build-release.yml',
      ];
    } else if (action === 'fix_npm_peer_deps') {
      nextLegacyNpm = true;
      problemLabel =
        'Conflicto de dependencias npm (ERESOLVE / peerDependencies) durante instalación';
      resolutionLabel =
        'Se inyectó .npmrc (legacy-peer-deps=true) y se actualizaron workflows a npm install --legacy-peer-deps.';
      affectedFiles = [
        '.npmrc',
        '.github/workflows/build-release.yml',
        '.github/workflows/build-apk.yml',
        '.github/workflows/build-exe.yml',
      ];
    } else if (action === 'force_relative_base') {
      nextForceRelative = true;
      problemLabel =
        'Rutas absolutas ("/") provocan pantalla en blanco o fallo de assets en WebView/Electron';
      resolutionLabel =
        'Se activó base relativa ("./") en Vite/HTML y se regeneró capacitor.config.json.';
      affectedFiles = ['vite.config.*', 'index.html', 'capacitor.config.json'];
    } else if (action === 'switch_win7_compat') {
      nextPlatforms.windowsTarget = 'win7';
      problemLabel =
        'Incompatibilidad de Electron/NSIS o arquitectura en el target Windows actual';
      resolutionLabel =
        'Se activó compatibilidad Windows 7 (Electron 22.3.27 LTS x64+ia32) en package.json y workflows.';
      affectedFiles = [
        'package.json',
        '.github/workflows/build-release.yml',
        '.github/workflows/build-exe.yml',
      ];
    } else if (action === 'android_orientation_free') {
      nextPlatforms.androidOrientation = 'unspecified';
      problemLabel =
        'Conflicto de orientación fija en AndroidManifest.xml al compilar APK';
      resolutionLabel =
        'Se ajustó orientación Android a Libre ("unspecified") en AndroidManifest.xml y scripts.';
      affectedFiles = [
        'android/app/src/main/AndroidManifest.xml',
        'scripts/configure-android-game.cjs',
      ];
    } else if (action === 'ensure_android_no_fullscreen') {
      nextPlatforms.androidFullscreen = false;
      problemLabel =
        'Error de estilo o tema NoActionBar/Fullscreen en recursos Android';
      resolutionLabel =
        'Se desactivó modo pantalla completa forzada en AndroidManifest.xml y scripts.';
      affectedFiles = [
        'android/app/src/main/AndroidManifest.xml',
        'scripts/configure-android-game.cjs',
      ];
    } else if (action === 'retry_cloud_build') {
      problemLabel =
        'Interrupción temporal de subida (límite secundario HTTP 403) o conflicto Kotlin Gradle';
      resolutionLabel =
        'Se reintentó el pipeline tras pausa preventiva y re-sincronización de blobs/parches.';
      affectedFiles = ['src/utils/githubCompiler.ts', '.github/workflows/build-release.yml'];
    }

    return {
      nextPlatforms,
      nextForceRelative,
      nextGradleBoost,
      nextLegacyNpm,
      nextHardenSdkJava,
      problemLabel,
      resolutionLabel,
      affectedFiles,
    };
  };

  const recordResolvedIssue = (
    detectedProblem: string,
    resolutionApplied: string,
    agentName?: string,
    affectedFiles?: string[],
    autoHealed = false
  ) => {
    const entry: ResolvedIssueRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      agentName,
      detectedProblem,
      resolutionApplied,
      affectedFiles,
      autoHealed,
      timestamp: nowTimeLabel(),
    };
    setResolvedIssues((prev) => [entry, ...prev].slice(0, 20));
  };

  const startCloudBuildRef = useRef<
    (buildOverride?: {
      platformsOverride?: TargetPlatforms;
      forceRelativeBaseOverride?: boolean;
      gradleMemoryBoostOverride?: boolean;
      useLegacyNpmPeerDepsOverride?: boolean;
      hardenAndroidSdkJavaOverride?: boolean;
      multiplayerConfigOverride?: MultiplayerAuditConfig | null;
      bypassNetworkApprovalGate?: boolean;
      isAutoRetry?: boolean;
    }) => Promise<void>
  >(async () => undefined);

  const triggerAutoHealFromFailure = (params: {
    sessionId: number;
    failedPipeline: BuildPipelineState;
    activeAnalysis: ProjectAnalysis;
    activeIdentity: AppIdentityOverride | null;
    activeGeneratedFiles: GeneratedArtifactFile[];
  }): boolean => {
    if (activeSessionRef.current !== params.sessionId) return false;
    if (!githubConfig || retryCountRef.current >= MAX_AUTO_RETRIES) return false;
    if (!(sourceZipBlobRef.current ?? sourceZipBlob)) return false;

    const currentReport = evaluateCoordinatedAgents({
      analysis: params.activeAnalysis,
      identity: params.activeIdentity,
      platforms: platformsRef.current,
      generatedFiles: params.activeGeneratedFiles,
      pipeline: params.failedPipeline,
      retryCount: retryCountRef.current,
      manualLogText,
      appliedAutoFixes: appliedAutoFixesRef.current,
      lastPatchRunAt,
      isPatchingPreview: false,
      hasSourceBlob: true,
      hasGitHubConfig: true,
      zipErrorMessage: null,
      isOutOfSync: false,
      resolvedHistory: resolvedIssues,
      gradleMemoryBoost: gradleMemoryBoostRef.current,
      useLegacyNpmPeerDeps: useLegacyNpmPeerDepsRef.current,
      forceRelativeBase: forceRelativeBaseRef.current,
      hardenAndroidSdkJava: hardenAndroidSdkJavaRef.current,
      multiplayerConfig: multiplayerConfigRef.current,
    });

    const autoFix = selectSafeAutoHealFix({
      report: currentReport,
      appliedAutoFixes: appliedAutoFixesRef.current,
      retryCount: retryCountRef.current,
      maxRetries: MAX_AUTO_RETRIES,
    });

    if (!autoFix || !autoFix.autoFixAction) {
      return false;
    }

    const action = autoFix.autoFixAction;
    const mutation = resolveAutoFixMutation(action, {
      platforms: platformsRef.current,
      forceRelativeBase: forceRelativeBaseRef.current,
      gradleMemoryBoost: gradleMemoryBoostRef.current,
      useLegacyNpmPeerDeps: useLegacyNpmPeerDepsRef.current,
      hardenAndroidSdkJava: hardenAndroidSdkJavaRef.current,
    });

    const nextRetry = retryCountRef.current + 1;
    retryCountRef.current = nextRetry;
    setRetryCount(nextRetry);

    const nextFixes = appliedAutoFixesRef.current.includes(action)
      ? appliedAutoFixesRef.current
      : [...appliedAutoFixesRef.current, action];
    appliedAutoFixesRef.current = nextFixes;
    setAppliedAutoFixes(nextFixes);

    platformsRef.current = mutation.nextPlatforms;
    forceRelativeBaseRef.current = mutation.nextForceRelative;
    gradleMemoryBoostRef.current = mutation.nextGradleBoost;
    useLegacyNpmPeerDepsRef.current = mutation.nextLegacyNpm;
    hardenAndroidSdkJavaRef.current = mutation.nextHardenSdkJava;

    setPlatforms(mutation.nextPlatforms);
    setForceRelativeBase(mutation.nextForceRelative);
    setGradleMemoryBoost(mutation.nextGradleBoost);
    setUseLegacyNpmPeerDeps(mutation.nextLegacyNpm);
    setHardenAndroidSdkJava(mutation.nextHardenSdkJava);

    recordResolvedIssue(
      autoFix.cause || mutation.problemLabel,
      `${mutation.resolutionLabel} Relanzado automáticamente (${nextRetry}/${MAX_AUTO_RETRIES}).`,
      'Agente 4 (Auto-Reparación)',
      autoFix.targetFiles ?? mutation.affectedFiles,
      true
    );

    const delayMs = action === 'retry_cloud_build' ? 3500 : 1800;
    setPipeline((prev) => ({
      ...prev,
      statusMessage: `Auto-reparación ${nextRetry}/${MAX_AUTO_RETRIES}: ${mutation.resolutionLabel} Relanzando compilación automáticamente...`,
    }));

    if (autoHealTimerRef.current !== null) {
      window.clearTimeout(autoHealTimerRef.current);
    }
    autoHealTimerRef.current = window.setTimeout(() => {
      autoHealTimerRef.current = null;
      if (activeSessionRef.current !== params.sessionId) return;
      void startCloudBuildRef.current({
        platformsOverride: mutation.nextPlatforms,
        forceRelativeBaseOverride: mutation.nextForceRelative,
        gradleMemoryBoostOverride: mutation.nextGradleBoost,
        useLegacyNpmPeerDepsOverride: mutation.nextLegacyNpm,
        hardenAndroidSdkJavaOverride: mutation.nextHardenSdkJava,
        isAutoRetry: true,
      });
    }, delayMs);

    return true;
  };

  const startCloudBuild = async (buildOverride?: {
    platformsOverride?: TargetPlatforms;
    forceRelativeBaseOverride?: boolean;
    gradleMemoryBoostOverride?: boolean;
    useLegacyNpmPeerDepsOverride?: boolean;
    hardenAndroidSdkJavaOverride?: boolean;
    multiplayerConfigOverride?: MultiplayerAuditConfig | null;
    bypassNetworkApprovalGate?: boolean;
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
    const effectiveGradleBoost =
      buildOverride?.gradleMemoryBoostOverride ?? gradleMemoryBoost;
    const effectiveLegacyNpm =
      buildOverride?.useLegacyNpmPeerDepsOverride ?? useLegacyNpmPeerDeps;
    const effectiveHardenSdkJava =
      buildOverride?.hardenAndroidSdkJavaOverride ?? hardenAndroidSdkJava;
    const effectiveMultiplayerConfig =
      buildOverride?.multiplayerConfigOverride ?? multiplayerConfigRef.current;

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

    if (
      !buildOverride?.bypassNetworkApprovalGate &&
      !buildOverride?.isAutoRetry &&
      requiresMultiplayerApprovalBeforeApk(
        effectiveMultiplayerConfig,
        effectivePlatforms.android
      )
    ) {
      setPendingApkCompileAfterApproval(true);
      setIsNetworkApprovalOpen(true);
      return;
    }

    if (!buildOverride?.isAutoRetry) {
      retryCountRef.current = 0;
      appliedAutoFixesRef.current = [];
      setRetryCount(0);
      setAppliedAutoFixes([]);
    }

    stopPolling();
    const sessionId = activeSessionRef.current + 1;
    activeSessionRef.current = sessionId;
    const isStale = () => activeSessionRef.current !== sessionId;

    setErrorMessage(null);
    let latestGeneratedFiles = generatedFiles;

    try {
      setPipeline({
        ...INITIAL_PIPELINE_STATE,
        phase: 'patching',
        progressPercent: 10,
        statusMessage:
          'Agente 3 parcheando proyecto con blindaje preventivo (npm, Gradle 4 GB, Node 4 GB y rutas "./")...',
      });

      const effectiveAppName = identity?.appName.trim() || analysis.projectName;
      const submittedAppId =
        identity?.appId?.trim() ||
        analysis.existingAppId?.trim() ||
        sanitizeAppId(effectiveAppName);
      const matchedForSubmit = findMatchingCompiledApp(compiledAppsRef.current, {
        packageName: submittedAppId,
        appName: effectiveAppName,
        archiveName: analysis.archiveName,
      });
      const submittedVersionName = normalizeApkVersionName(
        identity?.versionName,
        normalizeApkVersionName(
          matchedForSubmit?.lastVersionName,
          normalizeApkVersionName(analysis.projectVersion, '1.0.0')
        )
      );
      const submittedVersionCode = normalizeApkVersionCode(
        identity?.versionCode,
        resolveSuggestedNextVersionCode(
          matchedForSubmit,
          analysis.existingVersionCode,
          submittedAppId
        )
      );
      const normalizedIdentity: AppIdentityOverride | undefined = identity
        ? {
            ...identity,
            appId: submittedAppId,
            versionName: submittedVersionName,
            versionCode: submittedVersionCode,
          }
        : undefined;
      if (
        identity &&
        (identity.versionName !== submittedVersionName ||
          identity.versionCode !== submittedVersionCode)
      ) {
        setIdentity((prev) =>
          prev
            ? {
                ...prev,
                versionName: submittedVersionName,
                versionCode: submittedVersionCode,
              }
            : null
        );
      }
      const submittedDescription =
        identity?.description?.trim() || analysis.projectDescription || '';
      const submittedPublicUrl =
        effectiveMultiplayerConfig?.publicUrlInput?.trim() ||
        effectiveMultiplayerConfig?.proposedSignalingUrl?.trim() ||
        null;
      const submittedBuildVariant: 'debug' | 'release' =
        repoSigningStatus === 'configured' ? 'release' : 'debug';

      const patched = await buildPatchedFileSet(
        activeBlob,
        analysis,
        effectivePlatforms,
        {
          includeAndroidPublicSync: false,
          identity: normalizedIdentity,
          forceRelativeBase: effectiveForceRelativeBase,
          gradleMemoryBoost: effectiveGradleBoost,
          useLegacyNpmPeerDeps: effectiveLegacyNpm,
          hardenAndroidSdkJava: effectiveHardenSdkJava,
          multiplayerConfig: effectiveMultiplayerConfig ?? undefined,
        }
      );
      if (isStale()) return;

      latestGeneratedFiles = patched.generatedFiles;
      setGeneratedFiles(patched.generatedFiles);
      setLastPatchRunAt(nowTimeLabel());
      setLastPatchSignature(
        computePatchSignature(
          normalizedIdentity ?? identity,
          analysis,
          effectivePlatforms,
          effectiveForceRelativeBase,
          effectiveGradleBoost,
          effectiveLegacyNpm,
          effectiveHardenSdkJava,
          effectiveMultiplayerConfig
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
        statusMessage: `Subiendo archivos por lotes controlados a ${branchName}...`,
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

              const androidArtifact =
                artifacts.find((a) => a.kind === 'android') ?? null;
              const windowsArtifact =
                artifacts.find((a) => a.kind === 'windows') ?? null;
              const parsedApkMeta = androidArtifact
                ? parseCompiledApkInfoFromArtifactName(androidArtifact.name)
                : null;

              const compiledVersionCode = effectivePlatforms.android
                ? Math.max(
                    1,
                    submittedVersionCode,
                    normalizeApkVersionCode(parsedApkMeta?.versionCode, 1)
                  )
                : submittedVersionCode;
              const compiledVersionName = normalizeApkVersionName(
                parsedApkMeta?.versionName,
                submittedVersionName
              );
              const compiledVariant =
                parsedApkMeta?.buildType ?? submittedBuildVariant;

              const apkInstallerName = effectivePlatforms.android
                ? buildUniqueApkFileName({
                    appName: effectiveAppName,
                    versionName: compiledVersionName,
                    versionCode: compiledVersionCode,
                    buildType: compiledVariant,
                  })
                : null;
              const exeInstallerName = effectivePlatforms.windows
                ? windowsArtifact?.name
                  ? `${windowsArtifact.name}.exe`
                  : `${patched.artifactPrefix}-v${compiledVersionName}-Setup.exe`
                : null;

              const combinedInstallerName =
                [apkInstallerName, exeInstallerName].filter(Boolean).join(' · ') ||
                `${patched.artifactPrefix}-v${compiledVersionName}-b${compiledVersionCode}`;

              const buildTargetSummary =
                effectivePlatforms.android && effectivePlatforms.windows
                  ? 'APK + EXE'
                  : effectivePlatforms.android
                  ? 'APK'
                  : 'EXE';

              const nextCodeForFutureUpdate = compiledVersionCode + 1;
              saveLegacyNextVersionCodeForAppId(
                submittedAppId,
                nextCodeForFutureUpdate
              );
              setIdentity((prev) =>
                prev
                  ? {
                      ...prev,
                      appId: prev.appId?.trim() || submittedAppId,
                      versionName: compiledVersionName,
                      versionCode: nextCodeForFutureUpdate,
                    }
                  : prev
              );

              const { records: updatedRegistry, savedRecord } =
                await upsertCompiledAppBuild(compiledAppsRef.current, {
                  appName: effectiveAppName,
                  packageName: submittedAppId,
                  description: submittedDescription,
                  versionCode: compiledVersionCode,
                  versionName: compiledVersionName,
                  installerName: combinedInstallerName,
                  apkInstallerName,
                  exeInstallerName,
                  buildTargetSummary,
                  originOrUrl:
                    runDetails.htmlUrl ||
                    submittedPublicUrl ||
                    `${githubConfig.owner}/${githubConfig.repo}`,
                  sourceArchiveName: analysis.archiveName,
                  githubRepo: `${githubConfig.owner}/${githubConfig.repo}`,
                  runUrl: runDetails.htmlUrl,
                  publicUrl: submittedPublicUrl,
                });
              if (!isStale()) {
                compiledAppsRef.current = updatedRegistry;
                setCompiledApps(updatedRegistry);
                setRegistryNotice(
                  `Compilación guardada en el registro: "${savedRecord.appName}" (${savedRecord.packageName}) · v${savedRecord.lastVersionName} Build #${savedRecord.lastVersionCode}. Próximo build sugerido: #${nextCodeForFutureUpdate}.`
                );
              }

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
                  'Instaladores compilados con nombre único y guardados en el registro persistente.',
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

              const diagnostics: JobErrorDiagnostic[] =
                await fetchJobFailureDiagnostics(
                  githubConfig,
                  runDetails.id,
                  runDetails.jobs
                );
              if (isStale()) return;

              const failedSnapshot: BuildPipelineState = {
                ...INITIAL_PIPELINE_STATE,
                phase: 'failed',
                progressPercent: 100,
                branchName,
                totalUploadCount: patched.files.length,
                runId: runDetails.id,
                runUrl: runDetails.htmlUrl,
                runStatus: runDetails.status,
                runConclusion: runDetails.conclusion,
                jobs: runDetails.jobs,
                isLoadingDiagnostics: false,
                errorDiagnostics: diagnostics,
                lastCheckedAt: nowTimeLabel(),
                statusMessage: `El workflow finalizó con estado "${
                  runDetails.conclusion ?? 'failure'
                }".`,
                errorMessage:
                  diagnostics.length === 0
                    ? `La compilación terminó con estado "${
                        runDetails.conclusion ?? 'failure'
                      }" sin jobs detallados disponibles.`
                    : null,
              };

              setPipeline((prev) => ({
                ...prev,
                isLoadingDiagnostics: false,
                errorDiagnostics: diagnostics,
                statusMessage: failedSnapshot.statusMessage,
                errorMessage: failedSnapshot.errorMessage,
              }));

              triggerAutoHealFromFailure({
                sessionId,
                failedPipeline: failedSnapshot,
                activeAnalysis: analysis,
                activeIdentity: identity,
                activeGeneratedFiles: latestGeneratedFiles,
              });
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
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Ocurrió un error al comunicarse con la API de GitHub.';

      const failedSnapshot: BuildPipelineState = {
        ...INITIAL_PIPELINE_STATE,
        phase: 'failed',
        statusMessage: 'El proceso de compilación automática se detuvo.',
        errorMessage: errMsg,
      };

      setPipeline((prev) => ({
        ...prev,
        phase: 'failed',
        statusMessage: failedSnapshot.statusMessage,
        errorMessage: errMsg,
      }));

      triggerAutoHealFromFailure({
        sessionId,
        failedPipeline: failedSnapshot,
        activeAnalysis: analysis,
        activeIdentity: identity,
        activeGeneratedFiles: latestGeneratedFiles,
      });
    }
  };
  startCloudBuildRef.current = startCloudBuild;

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
      const exportAppName = identity?.appName.trim() || analysis.projectName;
      const exportAppId =
        identity?.appId?.trim() ||
        analysis.existingAppId?.trim() ||
        sanitizeAppId(exportAppName);
      const matchedForExport = findMatchingCompiledApp(compiledAppsRef.current, {
        packageName: exportAppId,
        appName: exportAppName,
        archiveName: analysis.archiveName,
      });
      const exportVersionName = normalizeApkVersionName(
        identity?.versionName,
        normalizeApkVersionName(
          matchedForExport?.lastVersionName,
          normalizeApkVersionName(analysis.projectVersion, '1.0.0')
        )
      );
      const exportVersionCode = normalizeApkVersionCode(
        identity?.versionCode,
        resolveSuggestedNextVersionCode(
          matchedForExport,
          analysis.existingVersionCode,
          exportAppId
        )
      );
      const normalizedExportIdentity: AppIdentityOverride | undefined = identity
        ? {
            ...identity,
            appId: exportAppId,
            versionName: exportVersionName,
            versionCode: exportVersionCode,
          }
        : undefined;

      const patched = await buildPatchedFileSet(activeBlob, analysis, platforms, {
        includeAndroidPublicSync: true,
        identity: normalizedExportIdentity,
        forceRelativeBase,
        gradleMemoryBoost,
        useLegacyNpmPeerDeps,
        hardenAndroidSdkJava,
        multiplayerConfig: multiplayerConfigRef.current ?? undefined,
      });
      setGeneratedFiles(patched.generatedFiles);
      setLastPatchRunAt(nowTimeLabel());
      setLastPatchSignature(
        computePatchSignature(
          normalizedExportIdentity ?? identity,
          analysis,
          platforms,
          forceRelativeBase,
          gradleMemoryBoost,
          useLegacyNpmPeerDeps,
          hardenAndroidSdkJava,
          multiplayerConfigRef.current
        )
      );
      setExplorerTab('generated');
      const downloadedZipName = await downloadAssembledProjectZip(
        patched.files,
        patched.artifactPrefix,
        {
          versionName: exportVersionName,
          versionCode: exportVersionCode,
        }
      );

      const nextCode = exportVersionCode + 1;
      saveLegacyNextVersionCodeForAppId(exportAppId, nextCode);
      setIdentity((prev) =>
        prev
          ? {
              ...prev,
              appId: prev.appId?.trim() || exportAppId,
              versionName: exportVersionName,
              versionCode: nextCode,
            }
          : prev
      );

      const exportPublicUrl =
        multiplayerConfigRef.current?.publicUrlInput?.trim() ||
        multiplayerConfigRef.current?.proposedSignalingUrl?.trim() ||
        null;
      const { records: updatedRegistry, savedRecord } =
        await upsertCompiledAppBuild(compiledAppsRef.current, {
          appName: exportAppName,
          packageName: exportAppId,
          description: identity?.description?.trim() || analysis.projectDescription,
          versionCode: exportVersionCode,
          versionName: exportVersionName,
          installerName: downloadedZipName,
          buildTargetSummary: 'ZIP',
          originOrUrl:
            exportPublicUrl || analysis.sourceOriginLabel || analysis.archiveName,
          sourceArchiveName: analysis.archiveName,
          publicUrl: exportPublicUrl,
        });
      compiledAppsRef.current = updatedRegistry;
      setCompiledApps(updatedRegistry);
      setRegistryNotice(
        `Ensamblado registrado: "${savedRecord.appName}" (${savedRecord.packageName}) · v${savedRecord.lastVersionName} Build #${savedRecord.lastVersionCode}. Próximo build sugerido: #${nextCode}.`
      );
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

  const handleRunPrePatch = async (overrideOpts?: {
    platformsOverride?: TargetPlatforms;
    forceRelativeBaseOverride?: boolean;
    gradleMemoryBoostOverride?: boolean;
    useLegacyNpmPeerDepsOverride?: boolean;
    hardenAndroidSdkJavaOverride?: boolean;
    multiplayerConfigOverride?: MultiplayerAuditConfig | null;
    customLog?: {
      agentName: string;
      detectedProblem: string;
      resolutionApplied: string;
      autoHealed?: boolean;
    };
  }) => {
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
    const targetPlatforms = overrideOpts?.platformsOverride ?? platforms;
    if (!targetPlatforms.android && !targetPlatforms.windows) {
      setErrorMessage('Marca al menos una plataforma de destino para auditar y corregir.');
      return;
    }

    const nextRel = overrideOpts?.forceRelativeBaseOverride ?? forceRelativeBase;
    const nextGradle =
      overrideOpts?.gradleMemoryBoostOverride ?? gradleMemoryBoost;
    const nextNpm =
      overrideOpts?.useLegacyNpmPeerDepsOverride ?? useLegacyNpmPeerDeps;
    const nextSdkJava =
      overrideOpts?.hardenAndroidSdkJavaOverride ?? hardenAndroidSdkJava;
    const nextMp =
      overrideOpts?.multiplayerConfigOverride ?? multiplayerConfigRef.current;

    setIsPatchingPreview(true);
    setErrorMessage(null);
    try {
      const normalizedPrePatchIdentity: AppIdentityOverride | undefined = identity
        ? {
            ...identity,
            versionName: normalizeApkVersionName(
              identity.versionName,
              normalizeApkVersionName(analysis.projectVersion, '1.0.0')
            ),
            versionCode: normalizeApkVersionCode(
              identity.versionCode,
              normalizeApkVersionCode(analysis.existingVersionCode, 1)
            ),
          }
        : undefined;
      const patched = await buildPatchedFileSet(
        activeBlob,
        analysis,
        targetPlatforms,
        {
          includeAndroidPublicSync: false,
          previewOnly: true,
          identity: normalizedPrePatchIdentity,
          forceRelativeBase: nextRel,
          gradleMemoryBoost: nextGradle,
          useLegacyNpmPeerDeps: nextNpm,
          hardenAndroidSdkJava: nextSdkJava,
          multiplayerConfig: nextMp ?? undefined,
        }
      );
      setGeneratedFiles(patched.generatedFiles);
      setLastPatchRunAt(nowTimeLabel());
      setLastPatchSignature(
        computePatchSignature(
          normalizedPrePatchIdentity ?? identity,
          analysis,
          targetPlatforms,
          nextRel,
          nextGradle,
          nextNpm,
          nextSdkJava,
          nextMp
        )
      );
      setExplorerTab('generated');
      const allPaths = patched.generatedFiles.map((f) => f.path);
      recordResolvedIssue(
        overrideOpts?.customLog?.detectedProblem ??
          'Blindaje preventivo y entradas faltantes antes de compilar',
        overrideOpts?.customLog?.resolutionApplied ??
          `Se aplicaron ${patched.generatedFiles.length} archivos con blindaje preventivo (.npmrc, Gradle/Node 4 GB, rutas "./" y workflows).`,
        overrideOpts?.customLog?.agentName ?? 'Agente 2 + Agente 3 (Parcheo)',
        allPaths,
        overrideOpts?.customLog?.autoHealed ?? false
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

  const handleApproveMultiplayerConfig = (launchApkBuild: boolean) => {
    const baseConfig =
      multiplayerConfigRef.current ?? createInitialMultiplayerConfig(analysis);
    const approvedConfig: MultiplayerAuditConfig = {
      ...baseConfig,
      enabled: true,
      approvedForBuild: true,
      approvedAt: nowTimeLabel(),
    };
    multiplayerConfigRef.current = approvedConfig;
    setMultiplayerConfig(approvedConfig);
    setIsNetworkApprovalOpen(false);
    setPendingApkCompileAfterApproval(false);

    const strictPlan = computeMultiplayerPatchPlan(analysis, approvedConfig);
    const affectedTargets = strictPlan.toCreateOrModify.map((item) => item.target);
    const resolvedTargets =
      affectedTargets.length > 0
        ? affectedTargets
        : ['Configuración de red aprobada (archivos originales intactos)'];

    recordResolvedIssue(
      'Validación estricta de URL pública, multijugador y respaldo local',
      affectedTargets.length > 0
        ? `Aprobado modo "${approvedConfig.selectedMode}" sin TITÁN. Solo se ajustarán: ${affectedTargets.join(', ')} (${strictPlan.keptIntact.length} elemento(s) intacto(s)).`
        : `Aprobado modo "${approvedConfig.selectedMode}" sin TITÁN dejando todos los archivos existentes intactos.`,
      'Auditoría de Red (Aprobación Explícita)',
      resolvedTargets
    );

    if (launchApkBuild) {
      void startCloudBuild({
        multiplayerConfigOverride: approvedConfig,
        bypassNetworkApprovalGate: true,
      });
    } else if (sourceZipBlobRef.current ?? sourceZipBlob) {
      void handleRunPrePatch({
        multiplayerConfigOverride: approvedConfig,
        customLog: {
          agentName: 'Auditoría de Red + Agente 3',
          detectedProblem: 'Revisión estricta de módulos multijugador y red sin TITÁN',
          resolutionApplied:
            affectedTargets.length > 0
              ? `Tras aprobación del usuario se aplicó solo lo faltante (${affectedTargets.join(', ')}) respetando ${strictPlan.keptIntact.length} elemento(s) intacto(s).`
              : 'No fue necesario crear ni sobrescribir archivos multijugador; todo lo existente se mantuvo intacto.',
        },
      });
    }
  };

  const handleApplyDiagnosisFix = (action: AutoFixAction) => {
    if (action === 'audit_multiplayer_network') {
      const nextCfg = multiplayerConfigRef.current
        ? { ...multiplayerConfigRef.current, enabled: true }
        : createInitialMultiplayerConfig(analysis);
      const ensured: MultiplayerAuditConfig = {
        ...nextCfg,
        enabled: true,
      };
      multiplayerConfigRef.current = ensured;
      setMultiplayerConfig(ensured);
      setPendingApkCompileAfterApproval(false);
      setIsNetworkApprovalOpen(true);
      document
        .getElementById('auditoria-red')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (action === 'open_github_config') {
      setIsConfigModalOpen(true);
      recordResolvedIssue(
        'Falta conexión con el repositorio y token de GitHub Actions',
        'Se abrió el modal de configuración del motor GitHub para vincular repositorio y token.',
        'Agente 2 / Transversal',
        ['Configuración GitHub Engine (PAT / repo)']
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
        'Se activaron automáticamente Celular Android (.apk) y Windows (.exe).',
        'Agente 2 (Auditoría)',
        ['TargetPlatforms (android=true, windows=true)']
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

      const currentAppId = (identity?.appId ?? analysis.existingAppId ?? '').trim();
      const validAppId = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(currentAppId)
        ? currentAppId
        : sanitizeAppId(cleanName);
      const cleanVersionName = normalizeApkVersionName(
        identity?.versionName,
        normalizeApkVersionName(analysis.projectVersion, '1.0.0')
      );
      const cleanVersionCode = normalizeApkVersionCode(
        identity?.versionCode,
        normalizeApkVersionCode(analysis.existingVersionCode, 1)
      );

      setIdentity((prev) => ({
        appName: cleanName,
        description: cleanDesc,
        appId: validAppId,
        versionName: cleanVersionName,
        versionCode: cleanVersionCode,
        iconDataUrl: prev?.iconDataUrl ?? null,
        iconFileName: prev?.iconFileName ?? null,
        iconPng512: prev?.iconPng512 ?? null,
        iconMipmaps: prev?.iconMipmaps ?? null,
        iconBgHex: prev?.iconBgHex ?? null,
      }));
      setErrorMessage(null);
      recordResolvedIssue(
        'Metadatos de identidad, ID Android o versión incompletos',
        `Se normalizaron nombre ("${cleanName}"), applicationId (${validAppId}) y versión v${cleanVersionName} (b${cleanVersionCode}).`,
        'Agente 1 (Identidad)',
        ['package.json', 'metadata.json', 'index.html', 'android/version.properties', 'strings.xml']
      );
      return;
    }

    if (action === 'reapply_patches') {
      void handleRunPrePatch();
      return;
    }

    const activeBlob = sourceZipBlobRef.current ?? sourceZipBlob;
    if (!activeBlob || !analysis) {
      return;
    }

    const hasCloudBuildFailure =
      pipeline.phase === 'failed' ||
      (pipeline.phase === 'completed' && pipeline.runConclusion !== 'success');
    const shouldLaunchCloudRetry = Boolean(githubConfig) && hasCloudBuildFailure;

    if (shouldLaunchCloudRetry && retryCount >= MAX_AUTO_RETRIES) {
      return;
    }

    const mutation = resolveAutoFixMutation(action, {
      platforms,
      forceRelativeBase,
      gradleMemoryBoost,
      useLegacyNpmPeerDeps,
      hardenAndroidSdkJava,
    });

    setPlatforms(mutation.nextPlatforms);
    setForceRelativeBase(mutation.nextForceRelative);
    setGradleMemoryBoost(mutation.nextGradleBoost);
    setUseLegacyNpmPeerDeps(mutation.nextLegacyNpm);
    setHardenAndroidSdkJava(mutation.nextHardenSdkJava);

    setAppliedAutoFixes((prev) =>
      prev.includes(action) ? prev : [...prev, action]
    );

    if (shouldLaunchCloudRetry) {
      recordResolvedIssue(
        mutation.problemLabel,
        `${mutation.resolutionLabel} Relanzando compilación en GitHub Actions.`,
        'Agente 4 (Diagnóstico + Reparación)',
        mutation.affectedFiles
      );
      setRetryCount((prev) => prev + 1);
      void startCloudBuild({
        platformsOverride: mutation.nextPlatforms,
        forceRelativeBaseOverride: mutation.nextForceRelative,
        gradleMemoryBoostOverride: mutation.nextGradleBoost,
        useLegacyNpmPeerDepsOverride: mutation.nextLegacyNpm,
        hardenAndroidSdkJavaOverride: mutation.nextHardenSdkJava,
        isAutoRetry: true,
      });
    } else {
      void handleRunPrePatch({
        platformsOverride: mutation.nextPlatforms,
        forceRelativeBaseOverride: mutation.nextForceRelative,
        gradleMemoryBoostOverride: mutation.nextGradleBoost,
        useLegacyNpmPeerDepsOverride: mutation.nextLegacyNpm,
        hardenAndroidSdkJavaOverride: mutation.nextHardenSdkJava,
        customLog: {
          agentName: 'Agente 4 (Reparación Aplicada)',
          detectedProblem: mutation.problemLabel,
          resolutionApplied: mutation.resolutionLabel,
        },
      });
    }
  };

  const currentPatchSignature = computePatchSignature(
    identity,
    analysis,
    platforms,
    forceRelativeBase,
    gradleMemoryBoost,
    useLegacyNpmPeerDeps,
    hardenAndroidSdkJava,
    multiplayerConfig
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
    signingSecretStatus: repoSigningStatus,
    zipErrorMessage: !analysis ? errorMessage : null,
    isOutOfSync,
    resolvedHistory: resolvedIssues,
    gradleMemoryBoost,
    useLegacyNpmPeerDeps,
    forceRelativeBase,
    hardenAndroidSdkJava,
    multiplayerConfig,
  });

  const handleDownloadArtifact = async (artifact: BuildArtifactInfo) => {
    if (!githubConfig) return;
    setDownloadingArtifactId(artifact.id);
    setErrorMessage(null);
    try {
      const saved = await downloadDirectInstaller(githubConfig, artifact);
      if (saved.status === 'saved') {
        setLastPipelineSavedRecord(saved);
      }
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
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 sm:px-6 py-3.5 sm:py-4">
          <a
            href="#cargar-zip"
            className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-50 flex items-center gap-2.5 min-w-0"
          >
            {studioIconBroken ? (
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#00E5FF]/40 bg-[#0F1623] shrink-0">
                <Cpu className="h-4 w-4 text-[#00E5FF]" />
              </span>
            ) : (
              <img
                src={studioAppIconUrl}
                alt="AutoBuilder Studio"
                width={28}
                height={28}
                referrerPolicy="no-referrer"
                onError={() => setStudioIconBroken(true)}
                className="h-7 w-7 rounded-md object-contain shrink-0"
              />
            )}
            <span className="flex items-baseline gap-2 min-w-0">
              <span className="truncate">
                AutoBuilder <span className="text-[#00E5FF]">Studio</span>
              </span>
              <span className="hidden sm:inline font-mono text-[11px] font-normal text-slate-400 shrink-0">
                · Marea Mutante Estudio
              </span>
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <a
              href="#cargar-zip"
              onClick={() => setActiveSegment('apk')}
              className={`hover:text-[#00E5FF] transition-colors whitespace-nowrap shrink-0 ${
                activeSegment === 'apk' ? 'text-slate-100' : ''
              }`}
            >
              Subir ZIP
            </a>
            <a
              href="#registro-apps"
              onClick={() => setActiveSegment('apk')}
              className="hover:text-[#00E5FF] transition-colors whitespace-nowrap shrink-0"
            >
              Registro
            </a>
            <a
              href="#agentes-coordinados"
              onClick={() => setActiveSegment('apk')}
              className="hover:text-[#00E5FF] transition-colors whitespace-nowrap shrink-0"
            >
              Agentes
            </a>
            <a
              href="#motor-compilacion"
              onClick={() => setActiveSegment('apk')}
              className="hover:text-[#00E5FF] transition-colors whitespace-nowrap shrink-0"
            >
              Compilación
            </a>
            <a
              href="#port-win7"
              onClick={() => setActiveSegment('win7-port')}
              className={`hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 ${
                activeSegment === 'win7-port' ? 'text-amber-300' : ''
              }`}
            >
              Port Win7
            </a>
          </nav>

          <button
            type="button"
            onClick={() => setIsConfigModalOpen(true)}
            title={
              githubConfig
                ? `Motor: ${githubConfig.owner}/${githubConfig.repo}`
                : 'Conectar Motor de Compilación'
            }
            className={`inline-flex min-w-0 max-w-full sm:max-w-[300px] items-center gap-2 rounded-lg border px-3.5 sm:px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              githubConfig
                ? 'border-[#A3E635]/55 bg-[#A3E635]/10 text-[#A3E635] hover:bg-[#A3E635]/20'
                : 'border-[#00E5FF]/55 bg-[#00E5FF]/10 text-[#00E5FF] hover:bg-[#00E5FF]/20'
            }`}
          >
            <PlugZap className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {githubConfig
                ? `Motor: ${githubConfig.owner}/${githubConfig.repo}`
                : 'Conectar Motor de Compilación'}
            </span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-10 space-y-8">
        {/* Isolated Workspace Segment Switcher */}
        <div
          role="tablist"
          aria-label="Segmentos independientes de AutoBuilder Studio"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-[#0F1623] p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSegment === 'apk'}
            onClick={() => setActiveSegment('apk')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSegment === 'apk'
                ? 'bg-[#00E5FF] text-[#041019]'
                : 'text-slate-300 hover:text-slate-100'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5 shrink-0" />
            <span>Segmento A · AutoBuild APK</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSegment === 'win7-port'}
            onClick={() => setActiveSegment('win7-port')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSegment === 'win7-port'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-amber-300'
            }`}
          >
            <Monitor className="h-3.5 w-3.5 shrink-0" />
            <span>Segmento B · Port Windows 7</span>
          </button>
        </div>

        <div className={activeSegment === 'apk' ? 'space-y-8' : 'hidden'}>
        {/* Hero Intro */}
        <section className="max-w-4xl flex flex-col sm:flex-row sm:items-start gap-5">
          {!studioIconBroken && (
            <img
              src={studioAppIconUrl}
              alt="Ícono oficial de AutoBuilder Studio"
              width={64}
              height={64}
              referrerPolicy="no-referrer"
              onError={() => setStudioIconBroken(true)}
              className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl object-contain shrink-0 shadow-[0_0_24px_rgba(0,229,255,0.16)]"
            />
          )}
          <div className="max-w-3xl space-y-2.5">
            <p className="text-xs font-mono text-[#00E5FF]">
              Marea Mutante Estudio · Salidas Standalone APK (.apk) y Escritorio (.exe)
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-50 text-balance">
              Compilación directa a APK y EXE en un clic
            </h1>
            <p className="text-base text-slate-400 leading-relaxed">
              Arrastra el <span className="font-mono text-slate-200">.zip</span> de tu proyecto Vite o React (hasta{' '}
              <span className="font-mono text-[#00E5FF] font-semibold">
                {MAX_ZIP_SIZE_LABEL}
              </span>
              ). AutoBuilder Studio de <strong className="text-slate-200 font-medium">Marea Mutante Estudio</strong> lo prepara y genera aplicaciones instalables e independientes del navegador: <span className="font-mono text-slate-200">.exe</span> para PC (<span className="font-mono text-slate-300">build-exe.yml</span>) y <span className="font-mono text-slate-200">.apk</span> nativo para Android (<span className="font-mono text-slate-300">build-apk.yml</span>).
            </p>
          </div>
        </section>

        {pendingRegistryTarget && !analysis && (
          <div
            role="status"
            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-[#00E5FF]/55 bg-[#00E5FF]/10 px-5 py-3.5 text-xs"
          >
            <div className="space-y-0.5 text-slate-200 min-w-0">
              <p className="font-semibold text-[#00E5FF]">
                Actualización preparada: {pendingRegistryTarget.appName} (
                {pendingRegistryTarget.packageName})
              </p>
              <p className="text-slate-300">
                Sube el nuevo <span className="font-mono text-slate-100">.zip</span>{' '}
                para conservar su ID Android y avanzar automáticamente a{' '}
                <span className="font-mono text-[#A3E635] font-semibold">
                  Build #{pendingRegistryTarget.lastVersionCode + 1}
                </span>{' '}
                (último: v{pendingRegistryTarget.lastVersionName} · b
                {pendingRegistryTarget.lastVersionCode}).
              </p>
            </div>
            <button
              type="button"
              onClick={handleCancelPendingRegistryTarget}
              className="rounded-lg border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        )}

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

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
                      <div className="sm:col-span-6 space-y-1.5">
                        <label
                          htmlFor="app-identity-appid"
                          className="block text-xs font-medium text-slate-300"
                        >
                          ID de paquete Android (actualizaciones limpias)
                        </label>
                        <input
                          id="app-identity-appid"
                          type="text"
                          value={identity.appId ?? ''}
                          disabled={isCompiling}
                          onChange={(e) =>
                            setIdentity((prev) =>
                              prev ? { ...prev, appId: e.target.value } : null
                            )
                          }
                          placeholder="com.empresa.miapp"
                          className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:border-[#00E5FF] focus:outline-none disabled:opacity-60"
                        />
                      </div>

                      <div className="sm:col-span-3 space-y-1.5">
                        <label
                          htmlFor="app-identity-vername"
                          className="block text-xs font-medium text-slate-300"
                        >
                          Versión APK
                        </label>
                        <input
                          id="app-identity-vername"
                          type="text"
                          value={identity.versionName ?? '1.0.0'}
                          disabled={isCompiling}
                          onChange={(e) =>
                            setIdentity((prev) =>
                              prev ? { ...prev, versionName: e.target.value } : null
                            )
                          }
                          onBlur={() => {
                            setIdentity((prev) => {
                              if (!prev) return null;
                              if (!isZeroOrEmptyVersionName(prev.versionName)) {
                                return {
                                  ...prev,
                                  versionName: normalizeApkVersionName(
                                    prev.versionName,
                                    '1.0.0'
                                  ),
                                };
                              }
                              const matchedOnBlur = findMatchingCompiledApp(
                                compiledAppsRef.current,
                                {
                                  packageName: prev.appId,
                                  appName: prev.appName,
                                  archiveName: analysis.archiveName,
                                }
                              );
                              const fallbackVer = normalizeApkVersionName(
                                matchedOnBlur?.lastVersionName,
                                normalizeApkVersionName(
                                  analysis.projectVersion,
                                  '1.0.0'
                                )
                              );
                              return { ...prev, versionName: fallbackVer };
                            });
                          }}
                          placeholder="1.0.0"
                          className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono tabular-nums text-slate-100 placeholder:text-slate-500 focus:border-[#00E5FF] focus:outline-none disabled:opacity-60"
                        />
                        {isZeroOrEmptyVersionName(identity.versionName) && (
                          <p className="text-[10px] font-mono text-amber-300 leading-tight">
                            Sin versión o 0.0.0: se asignará respaldo válido (1.0.0 o última registrada).
                          </p>
                        )}
                      </div>

                      <div className="sm:col-span-3 space-y-1.5">
                        <label
                          htmlFor="app-identity-vercode"
                          className="block text-xs font-medium text-slate-300"
                        >
                          Build (versionCode)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            id="app-identity-vercode"
                            type="number"
                            min={1}
                            value={identity.versionCode ?? 1}
                            disabled={isCompiling}
                            onChange={(e) => {
                              const nextVal = normalizeApkVersionCode(
                                e.target.value,
                                1
                              );
                              const activeId = (identity.appId ?? '').trim();
                              if (activeId) {
                                saveLegacyNextVersionCodeForAppId(activeId, nextVal);
                              }
                              setIdentity((prev) =>
                                prev ? { ...prev, versionCode: nextVal } : null
                              );
                            }}
                            className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-[#00E5FF] focus:outline-none disabled:opacity-60"
                          />
                          <button
                            type="button"
                            disabled={isCompiling}
                            onClick={() => {
                              const nextVal =
                                normalizeApkVersionCode(identity.versionCode, 1) +
                                1;
                              const activeId = (identity.appId ?? '').trim();
                              if (activeId) {
                                saveLegacyNextVersionCodeForAppId(activeId, nextVal);
                              }
                              setIdentity((prev) =>
                                prev ? { ...prev, versionCode: nextVal } : null
                              );
                            }}
                            title="Subir versionCode para generar una actualización limpia"
                            className="rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-2 text-xs font-mono font-semibold text-[#00E5FF] hover:border-[#00E5FF]/55 disabled:opacity-50 shrink-0 cursor-pointer"
                          >
                            +1
                          </button>
                        </div>
                      </div>
                    </div>

                    {(() => {
                      const activePkgMatch = findMatchingCompiledApp(compiledApps, {
                        packageName: identity.appId,
                        appName: identity.appName,
                      });
                      const currentCodeVal = normalizeApkVersionCode(
                        identity.versionCode,
                        1
                      );
                      const previewVersionName = normalizeApkVersionName(
                        identity.versionName,
                        normalizeApkVersionName(
                          activePkgMatch?.lastVersionName,
                          normalizeApkVersionName(analysis.projectVersion, '1.0.0')
                        )
                      );
                      const suggestedFromHistory = activePkgMatch
                        ? activePkgMatch.lastVersionCode + 1
                        : null;
                      const isBehindHistory =
                        suggestedFromHistory !== null &&
                        currentCodeVal < suggestedFromHistory;

                      return (
                        <div className="space-y-1.5 pt-1">
                          {platforms.android && (
                            <p className="text-[11px] font-mono text-slate-400 break-all">
                              Salida APK única:{' '}
                              <span className="text-[#00E5FF]">
                                {buildUniqueApkFileName({
                                  appName: identity.appName.trim() || analysis.projectName,
                                  versionName: previewVersionName,
                                  versionCode: currentCodeVal,
                                  buildType:
                                    repoSigningStatus === 'configured'
                                      ? 'release'
                                      : 'debug',
                                })}
                              </span>
                            </p>
                          )}

                          {activePkgMatch ? (
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono">
                              <span className="text-[#A3E635]">
                                Historial ({activePkgMatch.packageName}): último v
                                {activePkgMatch.lastVersionName} · Build #
                                {activePkgMatch.lastVersionCode} (
                                {activePkgMatch.lastBuildDisplay})
                              </span>
                              <span aria-hidden="true" className="text-slate-600">
                                ·
                              </span>
                              <span className="text-slate-300">
                                Siguiente sugerido: #{suggestedFromHistory}
                              </span>
                              {isBehindHistory && suggestedFromHistory !== null && (
                                <button
                                  type="button"
                                  disabled={isCompiling}
                                  onClick={() => {
                                    saveLegacyNextVersionCodeForAppId(
                                      activePkgMatch.packageName,
                                      suggestedFromHistory
                                    );
                                    setIdentity((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            appId: activePkgMatch.packageName,
                                            versionCode: suggestedFromHistory,
                                          }
                                        : null
                                    );
                                  }}
                                  className="text-amber-300 underline hover:text-amber-200 cursor-pointer disabled:opacity-50"
                                >
                                  Ajustar a #{suggestedFromHistory}
                                </button>
                              )}
                            </div>
                          ) : (
                            <p className="text-[11px] font-mono text-slate-500">
                              Sin builds previos para este packageName: se creará un registro nuevo al compilar o ensamblar.
                            </p>
                          )}
                        </div>
                      );
                    })()}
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
                            ? `Cargado: ${identity.iconFileName} (sin recortes · 512×512 + adaptive safe zone 62%)`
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

            {multiplayerConfig && (
              <MultiplayerAuditPanel
                analysis={analysis}
                config={multiplayerConfig}
                hasAndroidTarget={platforms.android}
                isDisabled={isCompiling || isExportingLocalZip}
                onChange={(updater) =>
                  setMultiplayerConfig((prev) => (prev ? updater(prev) : prev))
                }
                onOpenApprovalModal={() => {
                  setPendingApkCompileAfterApproval(false);
                  setIsNetworkApprovalOpen(true);
                }}
              />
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
                            Sincroniza <span className="font-mono text-slate-300">capacitor.config.json</span>, íconos sin recortes, <span className="font-mono text-slate-300">noCompress</span> y exporta APK único versionado (nunca solo <span className="font-mono text-slate-300">app-debug.apk</span>).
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
                              Computadora Windows (.exe standalone)
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            Inyecta <span className="font-mono text-slate-300">electron/main.js</span> + <span className="font-mono text-slate-300">preload.js</span> y empaqueta vía <span className="font-mono text-slate-300">.github/workflows/build-exe.yml</span> un instalador/ejecutable <span className="font-mono text-slate-300">.exe</span> independiente del navegador web.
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
                  lastSavedRecord={lastPipelineSavedRecord}
                  onOpenOrShareSaved={(record) => void openOrShareSavedFile(record)}
                  onResaveSaved={(record) =>
                    void resaveCompiledFileCopy(record).then((next) => {
                      if (next.status === 'saved') {
                        setLastPipelineSavedRecord(next);
                      }
                    })
                  }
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

        {registryNotice && (
          <div
            role="status"
            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-[#A3E635]/45 bg-[#A3E635]/10 px-5 py-3 text-xs text-[#E2F7BA]"
          >
            <span>{registryNotice}</span>
            <button
              type="button"
              onClick={() => setRegistryNotice(null)}
              className="text-slate-300 hover:text-white underline self-start sm:self-auto shrink-0 cursor-pointer"
            >
              Ocultar aviso
            </button>
          </div>
        )}

        <AppBuildRegistryPanel
          records={compiledApps}
          hasActiveProject={Boolean(analysis)}
          activePackageName={identity?.appId ?? analysis?.existingAppId ?? null}
          pendingTargetRecord={pendingRegistryTarget}
          isBusy={isCompiling || isExportingLocalZip || isAnalyzing}
          onSelectRecord={handleSelectRegisteredApp}
          onCancelPendingTarget={handleCancelPendingRegistryTarget}
          onRemoveRecord={(recordId) => void handleRemoveRegisteredApp(recordId)}
        />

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
        </div>

        <div className={activeSegment === 'win7-port' ? 'block' : 'hidden'}>
          <Win7PortPanel />
        </div>
      </main>

      <footer className="border-t border-slate-800/80 bg-[#080C14] py-5">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-2 px-6 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            {studioIconBroken ? (
              <Cpu className="h-3.5 w-3.5 text-[#00E5FF]" />
            ) : (
              <img
                src={studioAppIconUrl}
                alt="AutoBuilder Studio"
                width={20}
                height={20}
                referrerPolicy="no-referrer"
                onError={() => setStudioIconBroken(true)}
                className="h-5 w-5 rounded object-contain shrink-0"
              />
            )}
            <span className="font-medium text-slate-200">AutoBuilder Studio</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono text-[#00E5FF]">Marea Mutante Estudio</span>
          </div>
          <span className="text-slate-500">
            App Standalone PC (<span className="font-mono text-slate-300">build-exe.yml</span>) y Android (<span className="font-mono text-slate-300">build-apk.yml</span>)
          </span>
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

      {isNetworkApprovalOpen && multiplayerConfig && (
        <NetworkApprovalModal
          isOpen={isNetworkApprovalOpen}
          analysis={analysis}
          config={multiplayerConfig}
          pendingApkCompilation={pendingApkCompileAfterApproval}
          onClose={() => {
            setIsNetworkApprovalOpen(false);
            setPendingApkCompileAfterApproval(false);
          }}
          onApprove={handleApproveMultiplayerConfig}
        />
      )}

      <SavedFileModal
        record={activeSavedModal}
        onClose={() => setActiveSavedModal(null)}
        onUpdatedRecord={(next) => {
          setActiveSavedModal(next);
          setLastPipelineSavedRecord(next);
        }}
      />
    </div>
  );
}

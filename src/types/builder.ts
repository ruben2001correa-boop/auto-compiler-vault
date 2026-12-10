export type ProjectKind =
  | 'vite-with-build'
  | 'node-without-build'
  | 'static-html'
  | 'prebuilt-dist'
  | 'invalid';

export interface DetectedFileItem {
  path: string;
  name: string;
  sizeBytes: number;
  category: 'config' | 'source' | 'native' | 'server' | 'asset' | 'other';
  isKeyFile: boolean;
}

export interface ProjectAnalysis {
  archiveName: string;
  sourceOriginLabel: string;
  archiveSizeBytes: number;
  totalContentBytes: number;
  assetCount: number;
  assetTotalBytes: number;
  unbundledAssetDirs: string[];
  prebuiltDistDir: string | null;
  rootPrefix: string;
  projectName: string;
  projectDescription: string;
  projectVersion: string;
  projectKind: ProjectKind;
  hasPackageJson: boolean;
  hasMetadataJson: boolean;
  metadataJsonRaw: string | null;
  existingIconPath: string | null;
  existingAppId?: string | null;
  existingVersionCode?: number | null;
  hasBuildScript: boolean;
  hasViteDependency: boolean;
  hasIndexHtml: boolean;
  viteConfigPath: string | null;
  viteOutDir: string;
  packageJsonRaw: string | null;
  packageJsonError: string | null;
  validationWarnings: string[];
  validationErrors: string[];
  hasAndroidFolder: boolean;
  hasCapacitorConfigTs: boolean;
  hasCapacitorConfigJson: boolean;
  hasCapacitorPluginsJson: boolean;
  hasServerTs: boolean;
  hasViteConfig: boolean;
  hasElectronMain: boolean;
  totalFiles: number;
  keyFiles: DetectedFileItem[];
  allFiles: DetectedFileItem[];
  networkScan?: {
    detectedUrls: string[];
    detectedTitanRefs: string[];
    hasMultiplayerSignals: boolean;
    hasUnsafeJsonParse: boolean;
    scannedFilesCount: number;
    hasWebSocketModule: boolean;
    hasWebRtcOrPeerJs: boolean;
    hasHttpJsonRoomsClient: boolean;
    hasActiveRoomsFlow: boolean;
    hasLocalFallback: boolean;
    hasExistingNetworkGuard: boolean;
    existingMultiplayerFiles: string[];
    activeRoomsFiles: string[];
  };
}

export interface NetworkPatchPlanItem {
  id: string;
  target: string;
  action: 'create' | 'update' | 'keep_intact';
  reason: string;
}

export interface NetworkStrictPatchPlan {
  toCreateOrModify: NetworkPatchPlanItem[];
  keptIntact: NetworkPatchPlanItem[];
  needsManagerModule: boolean;
  needsNetworkGuard: boolean;
  needsConfigJson: boolean;
  needsHtmlScriptTag: boolean;
  needsTitanCleanup: boolean;
}

export type MultiplayerTransportMode =
  | 'webrtc-peerjs'
  | 'json-websocket'
  | 'single-player-local';

export type UrlProbeKind =
  | 'html-ui'
  | 'json-api'
  | 'websocket-signaling'
  | 'peerjs-signaling'
  | 'unreachable'
  | 'cors-opaque'
  | 'invalid-url'
  | 'untested';

export interface UrlSubpathProbe {
  path: string;
  status: number | null;
  contentType: string | null;
  kind: UrlProbeKind;
}

export interface PublicUrlAuditResult {
  url: string;
  auditedAt: string;
  httpStatus: number | null;
  contentType: string | null;
  kind: UrlProbeKind;
  diagnosisLabel: string;
  detail: string;
  bodySnippet: string | null;
  isHtmlResponse: boolean;
  isValidMultiplayerEndpoint: boolean;
  subpathChecks: UrlSubpathProbe[];
}

export interface SignalingCandidateProposal {
  id: string;
  mode: MultiplayerTransportMode;
  label: string;
  url: string;
  description: string;
  verificationStatus: 'unverified' | 'verifying' | 'verified' | 'failed';
  verificationDetail: string;
  verifiedFormat: string | null;
  titanFree: boolean;
  serverlessOrFree: boolean;
}

export interface MultiplayerAuditConfig {
  enabled: boolean;
  publicUrlInput: string;
  publicUrlAudit: PublicUrlAuditResult | null;
  selectedMode: MultiplayerTransportMode;
  proposedSignalingUrl: string;
  proposals: SignalingCandidateProposal[];
  selectedProposalVerification: SignalingCandidateProposal | null;
  fallbackBehavior: string;
  approvedForBuild: boolean;
  approvedAt: string | null;
  detectedUrlsInZip: string[];
  detectedTitanRefs: string[];
  hasMultiplayerSignalsInZip: boolean;
  hasUnsafeJsonParseInZip: boolean;
}

export interface AppIdentityOverride {
  appName: string;
  description: string;
  appId?: string;
  versionName?: string;
  versionCode?: number;
  iconBgHex?: string | null;
  iconDataUrl: string | null;
  iconFileName: string | null;
  iconPng512: Uint8Array | null;
  iconMipmaps: Record<string, Uint8Array> | null;
}

export type WindowsTarget = 'win10' | 'win7';
export type AndroidOrientation = 'unspecified' | 'landscape' | 'portrait';

export interface TargetPlatforms {
  android: boolean;
  windows: boolean;
  windowsTarget: WindowsTarget;
  androidOrientation: AndroidOrientation;
  androidFullscreen: boolean;
}

export interface GeneratedArtifactFile {
  path: string;
  action: 'created' | 'updated' | 'preserved';
  description: string;
  language: 'typescript' | 'javascript' | 'json' | 'yaml' | 'groovy' | 'xml';
  content: string;
}

export interface PatchedProjectFile {
  path: string;
  bytes: Uint8Array;
}

export interface PatchedFileSetResult {
  files: PatchedProjectFile[];
  generatedFiles: GeneratedArtifactFile[];
  workflowContent: string;
  artifactPrefix: string;
  totalPatchedBytes: number;
}

export interface GitHubEngineConfig {
  token: string;
  owner: string;
  repo: string;
}

export type PipelinePhase =
  | 'idle'
  | 'patching'
  | 'creating_branch'
  | 'uploading'
  | 'dispatching'
  | 'polling'
  | 'completed'
  | 'failed';

export interface WorkflowStepInfo {
  number: number;
  name: string;
  status: string;
  conclusion: string | null;
}

export interface WorkflowJobInfo {
  id: number;
  name: string;
  htmlUrl: string;
  status: string;
  conclusion: string | null;
  steps: WorkflowStepInfo[];
}

export interface JobErrorDiagnostic {
  jobId: number;
  jobName: string;
  jobHtmlUrl: string;
  jobConclusion: string;
  failedSteps: WorkflowStepInfo[];
  logExcerpt: string | null;
  logFetchStatus: 'loaded' | 'cors_blocked' | 'unavailable';
  logErrorNote: string | null;
}

export interface BuildArtifactInfo {
  id: number;
  name: string;
  sizeInBytes: number;
  archiveDownloadUrl: string;
  kind: 'android' | 'windows' | 'other';
}

export interface BuildPipelineState {
  phase: PipelinePhase;
  progressPercent: number;
  statusMessage: string;
  branchName: string | null;
  uploadedCount: number;
  totalUploadCount: number;
  runId: number | null;
  runUrl: string | null;
  runStatus: string | null;
  runConclusion: string | null;
  jobs: WorkflowJobInfo[];
  artifacts: BuildArtifactInfo[];
  errorDiagnostics: JobErrorDiagnostic[];
  isLoadingDiagnostics: boolean;
  errorMessage: string | null;
  lastCheckedAt: string | null;
}

export type AgentStatus = 'idle' | 'running' | 'ready' | 'warning' | 'fixed' | 'error';

export interface AuditFinding {
  id: string;
  target: 'android' | 'windows' | 'web' | 'identity' | 'pipeline';
  severity: 'missing' | 'inconsistent' | 'ok';
  title: string;
  detail: string;
  plannedFix: string;
  resolved: boolean;
  quickFixAction?: AutoFixAction;
  quickFixLabel?: string;
}

export type AutoFixAction =
  | 'force_relative_base'
  | 'switch_win7_compat'
  | 'android_orientation_free'
  | 'ensure_android_no_fullscreen'
  | 'harden_gradle_memory'
  | 'harden_android_sdk_java'
  | 'fix_npm_peer_deps'
  | 'enable_all_platforms'
  | 'normalize_identity_defaults'
  | 'reapply_patches'
  | 'open_github_config'
  | 'audit_multiplayer_network'
  | 'retry_cloud_build';

export interface CrossStageCheckItem {
  id: string;
  stagePair: string;
  status: 'ok' | 'warning' | 'error';
  summary: string;
  detail: string;
  fixAction?: AutoFixAction;
  fixLabel?: string;
}

export interface AgentCorrectedTarget {
  file: string;
  change: string;
}

export interface PreventionAppliedItem {
  id: string;
  title: string;
  detail: string;
  files: string[];
  active: boolean;
}

export interface ResolvedIssueRecord {
  id: string;
  agentName?: string;
  detectedProblem: string;
  resolutionApplied: string;
  affectedFiles?: string[];
  autoHealed?: boolean;
  timestamp: string;
}

export interface ErrorDiagnosisSuggestion {
  id: string;
  ruleId?: string;
  platform: 'android' | 'windows' | 'upload' | 'validation' | 'general';
  cause: string;
  recommendedFix: string;
  canAutoApply: boolean;
  autoFixAction?: AutoFixAction;
  actionLabel?: string;
  targetFiles?: string[];
  requiresRetryBudget?: boolean;
  applied?: boolean;
}

export interface CoordinatedAgentsReport {
  agent1: {
    status: AgentStatus;
    summary: string;
    details: string[];
    correctedTargets: AgentCorrectedTarget[];
  };
  agent2: {
    status: AgentStatus;
    summary: string;
    findings: AuditFinding[];
    correctedTargets: AgentCorrectedTarget[];
  };
  agent3: {
    status: AgentStatus;
    summary: string;
    appliedPatches: string[];
    correctedTargets: AgentCorrectedTarget[];
    lastRunAt: string | null;
    isOutOfSync: boolean;
  };
  agent4: {
    status: AgentStatus;
    summary: string;
    diagnoses: ErrorDiagnosisSuggestion[];
    correctedTargets: AgentCorrectedTarget[];
    retryCount: number;
    maxRetries: number;
    canRetry: boolean;
  };
  preventiveShields: PreventionAppliedItem[];
  crossStageStatus: AgentStatus;
  crossStageSummary: string;
  crossStageChecks: CrossStageCheckItem[];
  resolvedHistory: ResolvedIssueRecord[];
}

export type CompiledAppBuildTarget = 'APK' | 'EXE' | 'APK + EXE' | 'ZIP';

export interface CompiledAppRecord {
  id: string;
  appName: string;
  appSlug: string;
  packageName: string;
  description?: string;
  lastVersionCode: number;
  lastVersionName: string;
  lastInstallerName: string;
  lastApkInstallerName?: string | null;
  lastExeInstallerName?: string | null;
  buildTargetSummary: CompiledAppBuildTarget;
  originOrUrl: string;
  sourceArchiveName?: string | null;
  githubRepo?: string | null;
  runUrl?: string | null;
  publicUrl?: string | null;
  lastBuildAt: string;
  lastBuildDisplay: string;
  buildCount: number;
}

export interface DesktopWin7BrowserInfo {
  id: 'supermium' | 'r3dfox';
  label: string;
  exePath: string;
}

export interface AutoBuilderDesktopBridge {
  isDesktopApp?: boolean;
  platform?: string;
  osRelease?: string;
  isWindows7?: boolean;
  offlineReady?: boolean;
  githubRequest?: (payload: {
    url: string;
    method: string;
    headers?: Record<string, string>;
    bodyBase64?: string | null;
  }) => Promise<{
    ok: boolean;
    status: number;
    statusText: string;
    headers: Record<string, string>;
    bodyBase64: string;
    error?: string;
  }>;
  detectWin7Browsers?: () => Promise<{
    available: boolean;
    browsers: DesktopWin7BrowserInfo[];
  }>;
  launchWin7Browser?: (payload: {
    browserId: 'supermium' | 'r3dfox' | 'custom';
    customPath?: string;
    targetUrl: string;
  }) => Promise<{
    launched: boolean;
    exePath?: string;
    error?: string;
  }>;
  chooseSavePath?: (payload: {
    defaultFileName: string;
    title?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
  }) => Promise<{
    canceled: boolean;
    sessionId?: string;
    filePath?: string;
    error?: string;
  }>;
  writeSaveChunk?: (payload: {
    sessionId: string;
    dataBase64: string;
    append: boolean;
  }) => Promise<{
    ok: boolean;
    bytesWritten?: number;
    error?: string;
  }>;
  finishSaveSession?: (payload: {
    sessionId: string;
    abort?: boolean;
  }) => Promise<{
    ok: boolean;
    filePath?: string;
    error?: string;
  }>;
  revealSavedFile?: (payload: {
    filePath: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
  }>;
}

declare global {
  interface Window {
    autoBuilderDesktop?: AutoBuilderDesktopBridge;
  }
}



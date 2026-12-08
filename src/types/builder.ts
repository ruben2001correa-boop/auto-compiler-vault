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
}

export interface AppIdentityOverride {
  appName: string;
  description: string;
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
  | 'enable_all_platforms'
  | 'normalize_identity_defaults'
  | 'reapply_patches'
  | 'open_github_config'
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

export interface ResolvedIssueRecord {
  id: string;
  detectedProblem: string;
  resolutionApplied: string;
  timestamp: string;
}

export interface ErrorDiagnosisSuggestion {
  id: string;
  platform: 'android' | 'windows' | 'upload' | 'validation' | 'general';
  cause: string;
  recommendedFix: string;
  canAutoApply: boolean;
  autoFixAction?: AutoFixAction;
  actionLabel?: string;
  requiresRetryBudget?: boolean;
  applied?: boolean;
}

export interface CoordinatedAgentsReport {
  agent1: {
    status: AgentStatus;
    summary: string;
    details: string[];
  };
  agent2: {
    status: AgentStatus;
    summary: string;
    findings: AuditFinding[];
  };
  agent3: {
    status: AgentStatus;
    summary: string;
    appliedPatches: string[];
    lastRunAt: string | null;
    isOutOfSync: boolean;
  };
  agent4: {
    status: AgentStatus;
    summary: string;
    diagnoses: ErrorDiagnosisSuggestion[];
    retryCount: number;
    maxRetries: number;
    canRetry: boolean;
  };
  crossStageStatus: AgentStatus;
  crossStageSummary: string;
  crossStageChecks: CrossStageCheckItem[];
  resolvedHistory: ResolvedIssueRecord[];
}

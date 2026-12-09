export type Win7PortInputKind = 'exe-binary' | 'dll-binary' | 'windows-bundle-zip';

export type Win7BinaryArch = 'x64' | 'x86' | 'arm64' | 'unknown';

export type Win7Subsystem = 'GUI' | 'CUI' | 'unknown';

export type Win7DependencySeverity = 'blocker' | 'warning' | 'compatible';

export type Win7ApiCategory =
  | 'arch'
  | 'api-set'
  | 'win10-api'
  | 'directx'
  | 'runtime'
  | 'electron-node'
  | 'manifest';

export type Win7UploadTarget = 'local-parts' | 'github-release' | 'http-endpoint';

export type Win7ChunkPartStatus =
  | 'pending'
  | 'hashing'
  | 'uploading'
  | 'completed'
  | 'failed';

export interface Win7PeHeaderInfo {
  isValidPe: boolean;
  arch: Win7BinaryArch;
  isPe32Plus: boolean;
  subsystem: Win7Subsystem;
  osMajor: number;
  osMinor: number;
  subsystemMajor: number;
  subsystemMinor: number;
  detectedOsLabel: string;
  importedDlls: string[];
  importedFunctionsSample: string[];
  hasEmbeddedManifest: boolean;
  manifestSupportsWin7: boolean | null;
  parseNote: string | null;
}

export interface Win7ApiFinding {
  id: string;
  title: string;
  category: Win7ApiCategory;
  severity: Win7DependencySeverity;
  detectedTokens: string[];
  reason: string;
  mitigation: string;
  shimProvider: string;
}

export interface Win7PortAnalysisResult {
  fileName: string;
  fileSizeBytes: number;
  inputKind: Win7PortInputKind;
  programName: string;
  primaryExecutableName: string;
  executableCandidates: string[];
  bundleTotalFiles: number;
  peInfo: Win7PeHeaderInfo | null;
  findings: Win7ApiFinding[];
  blockerCount: number;
  warningCount: number;
  compatibleCount: number;
  detectedStackTags: string[];
  readinessStatus: 'ready-with-shims' | 'needs-native-bridge' | 'blocked-arch';
  readinessSummary: string;
  recommendedShims: Win7ShimOptions;
  analyzedAt: string;
}

export interface Win7ShimOptions {
  programName: string;
  portVersion: string;
  targetArchMode: 'auto' | 'x64' | 'x86';
  includeWin7CompatManifest: boolean;
  includeLocalDllRedirection: boolean;
  includeKernel32Win7Shims: boolean;
  includeApiSetForwarders: boolean;
  includeVcRedistAndUcrtNotes: boolean;
  includeD3D11ToWin7Bridge: boolean;
  includeElectronWin7Launcher: boolean;
  includeMinGwShimWorkflow: boolean;
}

export interface Win7GeneratedFilePreview {
  path: string;
  kind: 'created' | 'preserved';
  description: string;
  language: 'c' | 'xml' | 'batch' | 'powershell' | 'json' | 'yaml' | 'ini' | 'text';
  content: string;
}

export interface Win7PortPackageResult {
  packageFileName: string;
  totalFiles: number;
  totalBytes: number;
  generatedPreviews: Win7GeneratedFilePreview[];
  appliedShimsSummary: string[];
}

export interface Win7LargeFileConfig {
  thresholdBytes: number;
  chunkSizeBytes: number;
  maxRetriesPerPart: number;
  uploadTarget: Win7UploadTarget;
  httpEndpointUrl: string;
}

export interface Win7ChunkPartMeta {
  index: number;
  partNumber: number;
  partFileName: string;
  offsetStart: number;
  offsetEnd: number;
  sizeBytes: number;
  sha256: string;
  status: Win7ChunkPartStatus;
  attempts: number;
  lastError: string | null;
  remoteAssetId?: number | null;
  remoteUrl?: string | null;
  completedAt?: string | null;
}

export interface Win7PartsManifest {
  formatVersion: 'win7-port-parts-v1';
  programName: string;
  programSlug: string;
  portVersion: string;
  originalFileName: string;
  originalInputKind: Win7PortInputKind;
  primaryExecutableName: string;
  arch: Win7BinaryArch;
  totalSizeBytes: number;
  chunkSizeBytes: number;
  thresholdBytes: number;
  totalParts: number;
  hashAlgorithm: 'SHA-256';
  shimsArchiveName: string;
  reassembleBatName: string;
  reassemblePs1Name: string;
  uploadTarget: Win7UploadTarget;
  releaseTag: string | null;
  generatedAt: string;
  parts: Win7ChunkPartMeta[];
}

export interface Win7ChunkUploadSession {
  sessionId: string;
  fingerprint: string;
  fileName: string;
  fileSizeBytes: number;
  programName: string;
  portVersion: string;
  chunkSizeBytes: number;
  thresholdBytes: number;
  totalParts: number;
  uploadTarget: Win7UploadTarget;
  httpEndpointUrl: string;
  releaseTag: string | null;
  releaseId: number | null;
  releaseUploadUrl: string | null;
  releaseHtmlUrl: string | null;
  status: 'idle' | 'in_progress' | 'paused' | 'failed' | 'completed';
  parts: Win7ChunkPartMeta[];
  manifestFileName: string | null;
  shimsArchiveName: string | null;
  updatedAt: string;
}

export interface Win7ChunkUploadProgress {
  mode: 'direct' | 'chunked';
  phase:
    | 'idle'
    | 'preparing'
    | 'hashing'
    | 'uploading'
    | 'retrying'
    | 'finalizing'
    | 'paused'
    | 'completed'
    | 'failed';
  currentPartNumber: number;
  totalParts: number;
  partPercent: number;
  totalPercent: number;
  bytesTransferred: number;
  totalBytes: number;
  completedPartsCount: number;
  failedPartsCount: number;
  currentAttempt: number;
  maxRetriesPerPart: number;
  statusText: string;
  lastError: string | null;
  session: Win7ChunkUploadSession | null;
}

export interface Win7PortHistoryRecord {
  id: string;
  programName: string;
  sourceFileName: string;
  primaryExecutableName: string;
  arch: Win7BinaryArch;
  detectedOsLabel: string;
  portVersion: string;
  readinessStatus: Win7PortAnalysisResult['readinessStatus'];
  blockerCount: number;
  warningCount: number;
  generatedPackageName: string;
  appliedShimsSummary: string[];
  createdAt: string;
  createdDisplay: string;
  sourceSizeBytes?: number;
  transferMode?: 'direct' | 'chunked';
  totalParts?: number;
  chunkSizeBytes?: number;
  thresholdBytes?: number;
  manifestFileName?: string | null;
  uploadTarget?: Win7UploadTarget;
  releaseTag?: string | null;
  releaseUrl?: string | null;
  assemblyReady?: boolean;
}

export interface Win7PortLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'success' | 'error';
  message: string;
  detail?: string;
}

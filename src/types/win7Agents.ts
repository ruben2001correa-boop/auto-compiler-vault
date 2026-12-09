import type {
  Win7LargeFileConfig,
  Win7PortAnalysisResult,
  Win7ShimOptions,
} from './win7Port';

export type Win7AgentId =
  | 'peReverseEngineer'
  | 'winApiMapper'
  | 'binaryPatcherAgent'
  | 'shimGeneratorAgent'
  | 'runtimeBundlerAgent'
  | 'installerUnpackerAgent'
  | 'chunkStreamAgent'
  | 'integrityCheckAgent'
  | 'gfxCompatAgent'
  | 'tlsNetworkAgent'
  | 'registrySandboxAgent'
  | 'hardwareOptimizerAgent'
  | 'sustainmentAgent'
  | 'ciRunnerOrchestrator'
  | 'win7ReleasePackager'
  | 'peSecurityAuditor'
  | 'bootSmokeTester'
  | 'win7DiagnosticsAgent'
  | 'win7RegistryAgent'
  | 'win7MasterCoordinator';

export type Win7AgentStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'warning'
  | 'error';

export type Win7AgentStage =
  | 'reversing'
  | 'patching'
  | 'runtime'
  | 'packaging'
  | 'qa-sustainment';

export interface Win7AgentDefinition {
  id: Win7AgentId;
  order: number;
  name: string;
  shortRole: string;
  stage: Win7AgentStage;
  dependsOn: Win7AgentId[];
}

export interface Win7AgentFindingItem {
  code: string;
  title: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical' | 'fixed';
}

export interface Win7AgentPatchAction {
  target: string;
  description: string;
  applied: boolean;
  offsetHex?: string;
  artifactPath?: string;
}

export interface Win7AgentArtifact {
  path: string;
  description: string;
  content: string;
}

export interface Win7AgentExecutionReport {
  id: Win7AgentId;
  order: number;
  name: string;
  stage: Win7AgentStage;
  status: Win7AgentStatus;
  progressPercent: number;
  durationMs: number;
  summary: string;
  metrics: Record<string, string | number>;
  findings: Win7AgentFindingItem[];
  patches: Win7AgentPatchAction[];
  artifacts: Win7AgentArtifact[];
  logs: string[];
  lastRunAt: string | null;
  errorMessage: string | null;
}

export interface Win7SustainmentProfile {
  programName: string;
  sourceFileName: string;
  portVersion: string;
  arch: string;
  requiredKbs: string[];
  ntstatusRulesCount: number;
  binaryPatchReady: boolean;
  tls12PatchReady: boolean;
  chunkedRequired: boolean;
  lastAuditedAt: string;
}

export interface Win7AgentPipelineState {
  runId: string;
  status: 'idle' | 'running' | 'completed' | 'completed-with-warnings' | 'failed';
  activeStage: Win7AgentStage | null;
  overallPercent: number;
  targetProgramName: string;
  targetFileName: string;
  targetFileSizeBytes: number;
  portVersion: string;
  startedAt: string | null;
  finishedAt: string | null;
  agentReports: Record<Win7AgentId, Win7AgentExecutionReport>;
  sustainmentProfile: Win7SustainmentProfile | null;
  totalArtifactsGenerated: number;
  warningCount: number;
  errorCount: number;
}

export interface Win7AgentExecutionInput {
  sourceFile: File;
  analysis: Win7PortAnalysisResult;
  shimOptions: Win7ShimOptions;
  largeFileConfig: Win7LargeFileConfig;
}

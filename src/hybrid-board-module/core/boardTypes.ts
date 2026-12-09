export type ExecutionMode = 'local' | 'lan' | 'cloud';

export type ProfileName =
  | 'tier3_discrete_local'
  | 'tier1_integrated_local'
  | 'lan_fast'
  | 'cloud_internet'
  | 'offline_local';

export type UpsPowerState =
  | 'online_stable'
  | 'avr_trim_boost'
  | 'on_battery'
  | 'battery_critical_shutdown';

export type LinkStatus = 'healthy' | 'degraded' | 'offline';
export type CircuitBreakerState = 'closed' | 'open' | 'half_open';
export type QosPriority = 'realtime' | 'high' | 'bulk';
export type TaskWorkloadKind =
  | 'graphics_heavy'
  | 'ai_compute'
  | 'realtime_sync'
  | 'bulk_sync'
  | 'state_query';

export type FsrMode = 'native' | 'fsr-quality' | 'fsr-balanced' | 'fsr-performance';
export type VideoCodec = 'av1' | 'hevc' | 'h264';

export interface LinkThresholds {
  maxRttMs: number;
  degradeRttMs: number;
  maxJitterMs: number;
  maxPacketLossPct: number;
  minBandwidthMbps: number;
}

export interface HysteresisConfig {
  consecutiveFailuresToDegrade: number;
  stableRecoveryWindowMs: number;
  heartbeatTimeoutMs: number;
}

export interface ThermalLimitsConfig {
  maxCpuTempC: number;
  throttleCpuTempC: number;
  maxNvmeTempC: number;
}

export interface VideoPolicyConfig {
  preferredCodec: VideoCodec;
  fallbackCodec: VideoCodec;
  targetBitrateMbps: number;
  maxBitrateMbps: number;
  targetFps: number;
  freeSyncEnabled: boolean;
  frameTimeBudgetMs: number;
  recommendedFsrMode: FsrMode;
}

export interface CachePolicyConfig {
  l1MaxEntries: number;
  l1MaxBytes: number;
  defaultTtlMs: number;
}

export interface HybridProfileConfig {
  name: ProfileName;
  preferredMode: ExecutionMode;
  allowCloudFallback: boolean;
  allowRemoteOffload: boolean;
  preferLocalWhenHealthy: boolean;
  fallbackOrder: ExecutionMode[];
  lanThresholds: LinkThresholds;
  cloudThresholds: LinkThresholds;
  hysteresis: HysteresisConfig;
  video: VideoPolicyConfig;
  localOffloadCpuThresholdPct: number;
  maxLanUtilizationPct?: number;
  thermalLimits: ThermalLimitsConfig;
  cache: CachePolicyConfig;
}

export interface LocalHostCapabilities {
  platform: string;
  processor: string;
  iGpu: string;
  hasDiscreteGpu: boolean;
  preferredRenderTier: 'discrete-gpu' | 'integrated-igpu';
  targetResolution: string[];
  pcieGpuSlotMode: string;
  nicTier: string;
  secondaryNicTier: string;
  wirelessTier: string;
  memoryTotalMb: number;
  memorySpec: {
    channels: number;
    speedMtPerSec: number;
    expoEnabled: boolean;
    umaSharedVramMb: number;
    theoreticalBandwidthGbps: number;
  };
  nvmeSpec: {
    pcieGen: number;
    seqReadMbPerSec: number;
    seqWriteMbPerSec: number;
    trimEnabled: boolean;
    maxSafeTempC: number;
  };
  powerBudget: {
    psuCapacityWatts: number;
    expectedPeakWatts: number;
    minHeadroomWatts: number;
    minRail12vStabilityPct: number;
  };
  thermalLimits: ThermalLimitsConfig;
  displayPolicy: {
    targetRefreshHz: number;
    freeSyncEnabled: boolean;
    freeSyncMinHz: number;
    freeSyncMaxHz: number;
    frameTimeBudgetMs: number;
    defaultFsrMode: FsrMode;
  };
  upsSpec: {
    ratedVa: number;
    ratedWatts: number;
    avrSupported: boolean;
    lowBatteryThresholdPct: number;
    criticalShutdownMinutes: number;
  };
  coolingSpec: {
    coolerType: string;
    tdpRatingWatts: number;
    intakeFans: number;
    exhaustFans: number;
    targetAirflowCfm: number;
    ambientRefC: number;
  };
  expansionSpec: {
    primaryNicGbps: number;
    secondaryNicGbps: number;
    pcieExpansionLanesFree: number;
    maxSafeLanUtilizationPct: number;
    lanMtuBytes: number;
    cloudMtuBytes: number;
  };
  nvmeLayout: {
    primaryOsAndWalSlot: string;
    coldCacheSlot: string;
  };
  supportedVideoCodecs: VideoCodec[];
}

export interface TierPreset {
  tier: 1 | 2 | 3;
  hardware: {
    hasDiscreteGpu: boolean;
    preferredRenderTier: 'discrete-gpu' | 'integrated-igpu';
    targetResolution: string[];
    powerBudget: LocalHostCapabilities['powerBudget'];
    displayPolicy: LocalHostCapabilities['displayPolicy'];
  };
  routing: {
    allowRemoteOffload: boolean;
    preferLocalWhenHealthy: boolean;
    fallbackOrder: ExecutionMode[];
  };
}

export interface HybridProfileBundle {
  schemaVersion: string;
  hardwareProfile: LocalHostCapabilities;
  defaultProfile: ProfileName;
  tierPresets: Record<'tier1' | 'tier2' | 'tier3', TierPreset>;
  profiles: Record<ProfileName, HybridProfileConfig>;
}

export interface LocalHostRuntimeState {
  cpuLoadPct: number;
  memoryAvailableMb: number;
  nvmeCacheHealthy: boolean;
  cpuTempC?: number;
  nvmeTempC?: number;
  trimHealthy?: boolean;
  ddr5Channels?: number;
  ddr5SpeedMtPerSec?: number;
  umaVramUsedMb?: number;
  umaVramTotalMb?: number;
  psuDrawWatts?: number;
  psuCapacityWatts?: number;
  rail12vStabilityPct?: number;
  upsState?: UpsPowerState;
  lanUtilizationPct?: number;
}

export interface HardwareGuardStatus {
  ok: boolean;
  criticalShutdown: boolean;
  thermalThrottled: boolean;
  powerConstrained: boolean;
  lanSaturated: boolean;
  warnings: string[];
}

export interface LinkSample {
  ok: boolean;
  rttMs: number;
  jitterMs: number;
  packetLossPct: number;
  bandwidthMbps?: number;
  probedAtMs?: number;
}

export interface NodeEndpointsTelemetry {
  lan: LinkSample;
  cloud: LinkSample;
  probedAtMs: number;
}

export interface RouteContext {
  workload?: TaskWorkloadKind;
  requiresHeavyCompute?: boolean;
  graphicsHeavy?: boolean;
  isBulkSync?: boolean;
  upsState?: UpsPowerState;
}

export interface RouteDecision {
  mode: ExecutionMode;
  reason: string;
  fallbackChain: ExecutionMode[];
  qosPriority: QosPriority;
  hardwareGuard: HardwareGuardStatus;
  degraded: boolean;
  timestampMs: number;
}

export interface LinkDiagnosticReport {
  lanStatus: LinkStatus;
  cloudStatus: LinkStatus;
  lanReason: string;
  cloudReason: string;
  recommendedMode: ExecutionMode;
}

export interface SyncEnvelope<T = unknown> {
  entityId: string;
  payload: T;
  revisionMonotonic: number;
  checksum: string;
  updatedAtMs: number;
  originMode: ExecutionMode;
}

export interface OutboxRecord<T = unknown> {
  recordId: string;
  envelope: SyncEnvelope<T>;
  attempts: number;
  createdAtMs: number;
  lastError?: string;
  priority: 'realtime' | 'bulk';
}

export interface FlushResult {
  pushed: number;
  remaining: number;
  conflictsDetected: number;
  acknowledgedIds: string[];
  errors: string[];
}

export interface CacheEntry<T = unknown> {
  key: string;
  value: T;
  sizeBytes: number;
  pinned: boolean;
  createdAtMs: number;
  expiresAtMs: number;
  lastAccessMs: number;
  checksum: string;
}

export interface CacheStats {
  entries: number;
  bytes: number;
  hits: number;
  l1Hits?: number;
  l2Hits?: number;
  misses: number;
  hitRatePct?: number;
  evictions: number;
}

export interface BoardSnapshot {
  profileName: ProfileName;
  activeMode: ExecutionMode;
  lanStatus: LinkStatus;
  cloudStatus: LinkStatus;
  circuitState: CircuitBreakerState;
  pendingOutboxCount: number;
  l1Entries: number;
  l1Bytes: number;
  cacheHitRatePct?: number;
  l1Hits?: number;
  l2Hits?: number;
  cacheMisses?: number;
  hardwareGuard: HardwareGuardStatus;
  updatedAtMs: number;
}

export interface ICachePersistence {
  get<T = unknown>(key: string): Promise<CacheEntry<T> | null>;
  set<T = unknown>(entry: CacheEntry<T>): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
  keys(): Promise<string[]>;
}

export interface IOutboxPersistence {
  loadAll(): Promise<OutboxRecord[]>;
  saveAll(records: OutboxRecord[]): Promise<void>;
  append(record: OutboxRecord): Promise<void>;
  removeByIds(recordIds: string[]): Promise<void>;
  saveCheckpoint?(checkpointId: string, data: unknown): Promise<void>;
  loadCheckpoint?<T = unknown>(checkpointId: string): Promise<T | null>;
}

export type AgentRoleDomain = 'sector_cache' | 'entity_ai_cache' | 'dna_gen_cache' | 'room_sync';
export type AgentCachePriority = 'high' | 'normal' | 'low';

export interface SpecializedAgentNode {
  id: string;
  parentDomain: AgentRoleDomain;
  specialty: string;
  assignedNodeId: string;
  assignedNodeName: string;
  priority: AgentCachePriority;
  status: 'active' | 'standby' | 'reassigned';
  tasksHandled: number;
  updatedAt: number;
}

export interface SubAgentDescriptor {
  domain: AgentRoleDomain;
  label: string;
  coordinatorNodeId: string;
  coordinatorNodeName: string;
  priority: AgentCachePriority;
  activeFocus: string;
  specialists: SpecializedAgentNode[];
}

export interface AgentCompanyConnectedNode {
  nodeId: string;
  nodeName: string;
  role: 'mother' | 'sub_coordinator' | 'specialist';
  activeSpecialties: number;
}

export interface RoomAgentCompanyState {
  roomId: string | null;
  motherAgentId: string | null;
  motherNodeName: string;
  prioritizedFocus: string;
  subAgents: SubAgentDescriptor[];
  connectedNodes: AgentCompanyConnectedNode[];
  reassignmentCount: number;
  seq: number;
  updatedAt: number;
}

export interface RoomAgentCacheEntry<T = unknown> {
  key: string;
  domain: AgentRoleDomain;
  priority: AgentCachePriority;
  seq: number;
  sectorKey?: string;
  ownerNodeId: string;
  ownerNodeName: string;
  checksum?: string;
  ttlMs?: number;
  updatedAt: number;
  payload: T;
}

export interface RoomAgentCacheStats {
  collectedCount: number;
  reusedCount: number;
  sharedOutCount: number;
  highPriorityCount: number;
  totalEntries: number;
}

export interface CreatureDnaPhenotype {
  genomeHash: string;
  speciesKey: string;
  biome: string;
  coatTone: string;
  traitTag: string;
  vigorGene: number;
  temperamentGene: 'docil' | 'alerta' | 'feroz';
  scaleFactor: number;
  dnaCode: string;
  dnaMutantTier: 'comun' | 'variante' | 'alfa' | 'aberrante' | 'primordial';
  primaryHueShift: number;
  secondaryHueShift: number;
  accentTint: string;
  scaleMult: number;
  patternStyle: 'solid' | 'striped' | 'spotted' | 'brindle' | 'abyssal_runes';
  crestOrSpines: 'none' | 'ridge' | 'horns' | 'fins' | 'spines';
  bodyMorph: 'compact' | 'muscular' | 'lithe' | 'armored' | 'serpentine';
  tailStyle: 'stub' | 'whip' | 'plume' | 'spiked' | 'forked';
  earOrFinStyle: 'rounded' | 'tufted' | 'swept' | 'frilled' | 'bladed';
  eyeStyle: 'round' | 'slit' | 'glowing' | 'multi' | 'visored';
  auraStyle: 'none' | 'embers' | 'frost_mist' | 'bio_spores' | 'celestial_halo';
  mutationTag: string;
  seedHashNum: number;
  bioluminescent: boolean;
  scarred: boolean;
}


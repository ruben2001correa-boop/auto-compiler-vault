import type {
  Win7AgentPipelineState,
  Win7SustainmentProfile,
} from '../types/win7Agents';
import type {
  Win7ChunkPartMeta,
  Win7ChunkUploadSession,
  Win7LargeFileConfig,
  Win7PortHistoryRecord,
  Win7PortLogEntry,
  Win7UploadTarget,
} from '../types/win7Port';

const WIN7_HISTORY_STORAGE_KEY = 'autobuilder.win7port.history.v1';
const WIN7_LOGS_STORAGE_KEY = 'autobuilder.win7port.logs.v1';
const WIN7_CHUNK_CONFIG_STORAGE_KEY = 'autobuilder.win7port.chunkConfig.v1';
const WIN7_UPLOAD_SESSION_STORAGE_KEY = 'autobuilder.win7port.uploadSession.v1';
const WIN7_AGENTS_STATE_STORAGE_KEY = 'autobuilder.win7port.agentsState.v1';
const WIN7_SUSTAINMENT_STORAGE_KEY = 'autobuilder.win7port.sustainment.v1';

const WIN7_IDB_NAME = 'autobuilder_win7_port_db';
const WIN7_IDB_VERSION = 1;
const WIN7_IDB_STORE = 'win7_port_state';
const WIN7_IDB_HISTORY_KEY = 'history_v1';
const WIN7_IDB_UPLOAD_SESSION_KEY = 'upload_session_v1';
const WIN7_IDB_AGENTS_STATE_KEY = 'agents_state_v1';
const WIN7_IDB_SUSTAINMENT_KEY = 'sustainment_v1';

const MAX_WIN7_LOGS = 80;
const MAX_WIN7_HISTORY = 40;

export const DEFAULT_WIN7_THRESHOLD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB
export const DEFAULT_WIN7_CHUNK_SIZE_BYTES = 256 * 1024 * 1024; // 256 MB
export const DEFAULT_WIN7_MAX_RETRIES = 3;

export function getDefaultWin7LargeFileConfig(): Win7LargeFileConfig {
  return {
    thresholdBytes: DEFAULT_WIN7_THRESHOLD_BYTES,
    chunkSizeBytes: DEFAULT_WIN7_CHUNK_SIZE_BYTES,
    maxRetriesPerPart: DEFAULT_WIN7_MAX_RETRIES,
    uploadTarget: 'local-parts',
    httpEndpointUrl: '',
  };
}

export function buildWin7FileFingerprint(
  fileName: string,
  fileSizeBytes: number,
  chunkSizeBytes: number,
  uploadTarget: Win7UploadTarget
): string {
  return `${fileName.trim()}::${fileSizeBytes}::${chunkSizeBytes}::${uploadTarget}`;
}

export function formatWin7PortDate(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;
  try {
    return parsed.toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return parsed.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function normalizeWin7PortVersion(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/^v+/i, '')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  if (
    !cleaned ||
    /^0+(\.0+)*$/.test(cleaned) ||
    /^(null|undefined|nan)$/i.test(cleaned)
  ) {
    return '1.0.0';
  }
  return cleaned;
}

function sanitizeUploadTarget(raw: unknown): Win7UploadTarget | undefined {
  if (raw === 'github-release' || raw === 'http-endpoint' || raw === 'local-parts') {
    return raw;
  }
  return undefined;
}

function sanitizeHistoryRecord(raw: unknown): Win7PortHistoryRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<Win7PortHistoryRecord>;
  if (typeof item.programName !== 'string' || !item.programName.trim()) {
    return null;
  }
  const createdAt =
    typeof item.createdAt === 'string' && item.createdAt.trim()
      ? item.createdAt.trim()
      : new Date().toISOString();
  const arch =
    item.arch === 'x64' ||
    item.arch === 'x86' ||
    item.arch === 'arm64' ||
    item.arch === 'unknown'
      ? item.arch
      : 'unknown';
  const readinessStatus =
    item.readinessStatus === 'ready-with-shims' ||
    item.readinessStatus === 'needs-native-bridge' ||
    item.readinessStatus === 'blocked-arch'
      ? item.readinessStatus
      : 'ready-with-shims';

  const transferMode =
    item.transferMode === 'chunked' || item.transferMode === 'direct'
      ? item.transferMode
      : undefined;

  return {
    id:
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `win7_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    programName: item.programName.trim(),
    sourceFileName:
      typeof item.sourceFileName === 'string' && item.sourceFileName.trim()
        ? item.sourceFileName.trim()
        : 'programa.exe',
    primaryExecutableName:
      typeof item.primaryExecutableName === 'string' && item.primaryExecutableName.trim()
        ? item.primaryExecutableName.trim()
        : 'programa.exe',
    arch,
    detectedOsLabel:
      typeof item.detectedOsLabel === 'string' && item.detectedOsLabel.trim()
        ? item.detectedOsLabel.trim()
        : 'Windows 10/11',
    portVersion: normalizeWin7PortVersion(item.portVersion),
    readinessStatus,
    blockerCount: Math.max(0, Math.floor(Number(item.blockerCount ?? 0) || 0)),
    warningCount: Math.max(0, Math.floor(Number(item.warningCount ?? 0) || 0)),
    generatedPackageName:
      typeof item.generatedPackageName === 'string' && item.generatedPackageName.trim()
        ? item.generatedPackageName.trim()
        : 'port-win7.zip',
    appliedShimsSummary: Array.isArray(item.appliedShimsSummary)
      ? item.appliedShimsSummary.filter((s): s is string => typeof s === 'string')
      : [],
    createdAt,
    createdDisplay:
      typeof item.createdDisplay === 'string' && item.createdDisplay.trim()
        ? item.createdDisplay.trim()
        : formatWin7PortDate(createdAt),
    sourceSizeBytes:
      typeof item.sourceSizeBytes === 'number' && Number.isFinite(item.sourceSizeBytes)
        ? Math.max(0, Math.floor(item.sourceSizeBytes))
        : undefined,
    transferMode,
    totalParts:
      typeof item.totalParts === 'number' && Number.isFinite(item.totalParts)
        ? Math.max(1, Math.floor(item.totalParts))
        : undefined,
    chunkSizeBytes:
      typeof item.chunkSizeBytes === 'number' && Number.isFinite(item.chunkSizeBytes)
        ? Math.max(1, Math.floor(item.chunkSizeBytes))
        : undefined,
    thresholdBytes:
      typeof item.thresholdBytes === 'number' && Number.isFinite(item.thresholdBytes)
        ? Math.max(1, Math.floor(item.thresholdBytes))
        : undefined,
    manifestFileName:
      typeof item.manifestFileName === 'string' ? item.manifestFileName : item.manifestFileName ?? null,
    uploadTarget: sanitizeUploadTarget(item.uploadTarget),
    releaseTag: typeof item.releaseTag === 'string' ? item.releaseTag : item.releaseTag ?? null,
    releaseUrl: typeof item.releaseUrl === 'string' ? item.releaseUrl : item.releaseUrl ?? null,
    assemblyReady: typeof item.assemblyReady === 'boolean' ? item.assemblyReady : undefined,
  };
}

function sanitizeChunkPart(raw: unknown): Win7ChunkPartMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<Win7ChunkPartMeta>;
  if (
    typeof p.index !== 'number' ||
    typeof p.partNumber !== 'number' ||
    typeof p.partFileName !== 'string' ||
    typeof p.offsetStart !== 'number' ||
    typeof p.offsetEnd !== 'number' ||
    typeof p.sizeBytes !== 'number'
  ) {
    return null;
  }
  const status =
    p.status === 'completed' ||
    p.status === 'failed' ||
    p.status === 'pending' ||
    p.status === 'hashing' ||
    p.status === 'uploading'
      ? p.status === 'hashing' || p.status === 'uploading'
        ? 'pending'
        : p.status
      : 'pending';

  return {
    index: p.index,
    partNumber: p.partNumber,
    partFileName: p.partFileName,
    offsetStart: p.offsetStart,
    offsetEnd: p.offsetEnd,
    sizeBytes: p.sizeBytes,
    sha256: typeof p.sha256 === 'string' ? p.sha256 : '',
    status,
    attempts: Math.max(0, Math.floor(Number(p.attempts ?? 0) || 0)),
    lastError: typeof p.lastError === 'string' ? p.lastError : null,
    remoteAssetId: typeof p.remoteAssetId === 'number' ? p.remoteAssetId : null,
    remoteUrl: typeof p.remoteUrl === 'string' ? p.remoteUrl : null,
    completedAt: typeof p.completedAt === 'string' ? p.completedAt : null,
  };
}

function sanitizeUploadSession(raw: unknown): Win7ChunkUploadSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<Win7ChunkUploadSession>;
  if (
    typeof s.sessionId !== 'string' ||
    typeof s.fingerprint !== 'string' ||
    typeof s.fileName !== 'string' ||
    typeof s.fileSizeBytes !== 'number' ||
    !Array.isArray(s.parts)
  ) {
    return null;
  }
  const parts = s.parts
    .map(sanitizeChunkPart)
    .filter((p): p is Win7ChunkPartMeta => p !== null);
  if (parts.length === 0) return null;

  const uploadTarget = sanitizeUploadTarget(s.uploadTarget) ?? 'local-parts';
  const status =
    s.status === 'completed' ||
    s.status === 'failed' ||
    s.status === 'paused' ||
    s.status === 'in_progress' ||
    s.status === 'idle'
      ? s.status === 'in_progress'
        ? 'paused'
        : s.status
      : 'paused';

  return {
    sessionId: s.sessionId,
    fingerprint: s.fingerprint,
    fileName: s.fileName,
    fileSizeBytes: s.fileSizeBytes,
    programName: typeof s.programName === 'string' ? s.programName : s.fileName,
    portVersion: normalizeWin7PortVersion(s.portVersion),
    chunkSizeBytes:
      typeof s.chunkSizeBytes === 'number' && s.chunkSizeBytes > 0
        ? s.chunkSizeBytes
        : DEFAULT_WIN7_CHUNK_SIZE_BYTES,
    thresholdBytes:
      typeof s.thresholdBytes === 'number' && s.thresholdBytes > 0
        ? s.thresholdBytes
        : DEFAULT_WIN7_THRESHOLD_BYTES,
    totalParts: parts.length,
    uploadTarget,
    httpEndpointUrl: typeof s.httpEndpointUrl === 'string' ? s.httpEndpointUrl : '',
    releaseTag: typeof s.releaseTag === 'string' ? s.releaseTag : null,
    releaseId: typeof s.releaseId === 'number' ? s.releaseId : null,
    releaseUploadUrl: typeof s.releaseUploadUrl === 'string' ? s.releaseUploadUrl : null,
    releaseHtmlUrl: typeof s.releaseHtmlUrl === 'string' ? s.releaseHtmlUrl : null,
    status,
    parts,
    manifestFileName: typeof s.manifestFileName === 'string' ? s.manifestFileName : null,
    shimsArchiveName: typeof s.shimsArchiveName === 'string' ? s.shimsArchiveName : null,
    updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : new Date().toISOString(),
  };
}

function openWin7Idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible.'));
      return;
    }
    const req = indexedDB.open(WIN7_IDB_NAME, WIN7_IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(WIN7_IDB_STORE)) {
        db.createObjectStore(WIN7_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Error abriendo IndexedDB Win7 Port.'));
  });
}

async function readIdbKey<T>(key: string): Promise<T | null> {
  const db = await openWin7Idb();
  return new Promise<T | null>((resolve, reject) => {
    const tx = db.transaction(WIN7_IDB_STORE, 'readonly');
    const store = tx.objectStore(WIN7_IDB_STORE);
    const req = store.get(key);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as T | undefined) ?? null);
    };
    req.onerror = () => {
      const err = req.error ?? new Error(`Error leyendo ${key} Win7 Port.`);
      db.close();
      reject(err);
    };
  });
}

async function writeIdbKey(key: string, value: unknown): Promise<void> {
  const db = await openWin7Idb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(WIN7_IDB_STORE, 'readwrite');
    const store = tx.objectStore(WIN7_IDB_STORE);
    if (value === null || value === undefined) {
      store.delete(key);
    } else {
      store.put(value, key);
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      const err = tx.error ?? new Error(`Error guardando ${key} Win7 Port.`);
      db.close();
      reject(err);
    };
    tx.onabort = () => {
      const err = tx.error ?? new Error(`Transacción ${key} Win7 Port abortada.`);
      db.close();
      reject(err);
    };
  });
}

export function loadWin7PortHistorySync(): Win7PortHistoryRecord[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(WIN7_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeHistoryRecord)
      .filter((r): r is Win7PortHistoryRecord => r !== null)
      .slice(0, MAX_WIN7_HISTORY);
  } catch {
    return [];
  }
}

export async function loadWin7PortHistory(): Promise<Win7PortHistoryRecord[]> {
  const localRecords = loadWin7PortHistorySync();
  try {
    const rawIdb = await readIdbKey<unknown>(WIN7_IDB_HISTORY_KEY);
    const idbRecords = Array.isArray(rawIdb)
      ? rawIdb
          .map(sanitizeHistoryRecord)
          .filter((r): r is Win7PortHistoryRecord => r !== null)
      : [];
    const byId = new Map<string, Win7PortHistoryRecord>();
    [...idbRecords, ...localRecords].forEach((rec) => {
      if (!byId.has(rec.id)) byId.set(rec.id, rec);
    });
    const merged = Array.from(byId.values())
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
      .slice(0, MAX_WIN7_HISTORY);
    try {
      window.localStorage.setItem(WIN7_HISTORY_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage errors
    }
    return merged;
  } catch {
    return localRecords;
  }
}

export async function appendWin7PortHistory(
  current: Win7PortHistoryRecord[],
  record: Win7PortHistoryRecord
): Promise<Win7PortHistoryRecord[]> {
  const next = [record, ...current.filter((r) => r.id !== record.id)].slice(
    0,
    MAX_WIN7_HISTORY
  );
  try {
    window.localStorage.setItem(WIN7_HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota issues
  }
  try {
    await writeIdbKey(WIN7_IDB_HISTORY_KEY, next);
  } catch {
    // Ignore IDB fallback errors
  }
  return next;
}

export async function removeWin7PortHistoryRecord(
  current: Win7PortHistoryRecord[],
  id: string
): Promise<Win7PortHistoryRecord[]> {
  const next = current.filter((r) => r.id !== id);
  try {
    window.localStorage.setItem(WIN7_HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  try {
    await writeIdbKey(WIN7_IDB_HISTORY_KEY, next);
  } catch {
    // Ignore
  }
  return next;
}

export function loadWin7PortLogsSync(): Win7PortLogEntry[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(WIN7_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is Win7PortLogEntry =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof (entry as Win7PortLogEntry).message === 'string'
      )
      .slice(0, MAX_WIN7_LOGS);
  } catch {
    return [];
  }
}

export function saveWin7PortLogsSync(logs: Win7PortLogEntry[]): Win7PortLogEntry[] {
  const trimmed = logs.slice(0, MAX_WIN7_LOGS);
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(WIN7_LOGS_STORAGE_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // Ignore
  }
  return trimmed;
}

export function loadWin7LargeFileConfigSync(): Win7LargeFileConfig {
  const defaults = getDefaultWin7LargeFileConfig();
  try {
    if (typeof window === 'undefined') return defaults;
    const raw = window.localStorage.getItem(WIN7_CHUNK_CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Win7LargeFileConfig>;
    return {
      thresholdBytes:
        typeof parsed.thresholdBytes === 'number' && parsed.thresholdBytes >= 128 * 1024 * 1024
          ? parsed.thresholdBytes
          : defaults.thresholdBytes,
      chunkSizeBytes:
        typeof parsed.chunkSizeBytes === 'number' && parsed.chunkSizeBytes >= 16 * 1024 * 1024
          ? parsed.chunkSizeBytes
          : defaults.chunkSizeBytes,
      maxRetriesPerPart:
        typeof parsed.maxRetriesPerPart === 'number' &&
        parsed.maxRetriesPerPart >= 1 &&
        parsed.maxRetriesPerPart <= 10
          ? Math.floor(parsed.maxRetriesPerPart)
          : defaults.maxRetriesPerPart,
      uploadTarget: sanitizeUploadTarget(parsed.uploadTarget) ?? defaults.uploadTarget,
      httpEndpointUrl: typeof parsed.httpEndpointUrl === 'string' ? parsed.httpEndpointUrl : '',
    };
  } catch {
    return defaults;
  }
}

export function saveWin7LargeFileConfigSync(config: Win7LargeFileConfig): Win7LargeFileConfig {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(WIN7_CHUNK_CONFIG_STORAGE_KEY, JSON.stringify(config));
    }
  } catch {
    // Ignore storage issues
  }
  return config;
}

export function loadWin7UploadSessionSync(): Win7ChunkUploadSession | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(WIN7_UPLOAD_SESSION_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeUploadSession(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function loadWin7UploadSession(): Promise<Win7ChunkUploadSession | null> {
  const local = loadWin7UploadSessionSync();
  if (local) return local;
  try {
    const idbRaw = await readIdbKey<unknown>(WIN7_IDB_UPLOAD_SESSION_KEY);
    return sanitizeUploadSession(idbRaw);
  } catch {
    return null;
  }
}

export async function saveWin7UploadSession(
  session: Win7ChunkUploadSession
): Promise<void> {
  const stamped: Win7ChunkUploadSession = {
    ...session,
    updatedAt: new Date().toISOString(),
  };
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(WIN7_UPLOAD_SESSION_STORAGE_KEY, JSON.stringify(stamped));
    }
  } catch {
    // Ignore storage quota issues
  }
  try {
    await writeIdbKey(WIN7_IDB_UPLOAD_SESSION_KEY, stamped);
  } catch {
    // Ignore IDB errors
  }
}

export async function clearWin7UploadSession(): Promise<void> {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(WIN7_UPLOAD_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
  try {
    await writeIdbKey(WIN7_IDB_UPLOAD_SESSION_KEY, null);
  } catch {
    // Ignore
  }
}

export function findResumableWin7SessionSync(
  fileName: string,
  fileSizeBytes: number,
  chunkSizeBytes?: number,
  uploadTarget?: Win7UploadTarget
): Win7ChunkUploadSession | null {
  const session = loadWin7UploadSessionSync();
  if (!session) return null;
  if (session.fileName !== fileName || session.fileSizeBytes !== fileSizeBytes) {
    return null;
  }
  if (chunkSizeBytes && session.chunkSizeBytes !== chunkSizeBytes) {
    return null;
  }
  if (uploadTarget && session.uploadTarget !== uploadTarget) {
    return null;
  }
  const hasCompleted = session.parts.some((p) => p.status === 'completed');
  const hasPendingOrFailed = session.parts.some((p) => p.status !== 'completed');
  if (!hasCompleted || !hasPendingOrFailed) {
    return null;
  }
  return session;
}

export function loadWin7AgentsPipelineStateSync(): Win7AgentPipelineState | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(WIN7_AGENTS_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Win7AgentPipelineState>;
    if (!parsed || typeof parsed.runId !== 'string' || !parsed.agentReports) {
      return null;
    }
    return parsed as Win7AgentPipelineState;
  } catch {
    return null;
  }
}

export async function loadWin7AgentsPipelineState(): Promise<Win7AgentPipelineState | null> {
  const local = loadWin7AgentsPipelineStateSync();
  if (local) return local;
  try {
    const idb = await readIdbKey<Win7AgentPipelineState>(WIN7_IDB_AGENTS_STATE_KEY);
    return idb && typeof idb.runId === 'string' ? idb : null;
  } catch {
    return null;
  }
}

export async function saveWin7AgentsPipelineState(
  state: Win7AgentPipelineState
): Promise<void> {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(WIN7_AGENTS_STATE_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore localStorage quota issues for large artifact previews; IDB holds full payload
  }
  try {
    await writeIdbKey(WIN7_IDB_AGENTS_STATE_KEY, state);
  } catch {
    // Ignore IDB fallback errors
  }
}

export async function clearWin7AgentsPipelineState(): Promise<void> {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(WIN7_AGENTS_STATE_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
  try {
    await writeIdbKey(WIN7_IDB_AGENTS_STATE_KEY, null);
  } catch {
    // Ignore
  }
}

export function loadWin7SustainmentProfilesSync(): Win7SustainmentProfile[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(WIN7_SUSTAINMENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as Win7SustainmentProfile[]) : [];
  } catch {
    return [];
  }
}

export async function saveWin7SustainmentProfile(
  profile: Win7SustainmentProfile
): Promise<Win7SustainmentProfile[]> {
  const current = loadWin7SustainmentProfilesSync();
  const next = [
    profile,
    ...current.filter(
      (p) =>
        !(
          p.programName.toLowerCase() === profile.programName.toLowerCase() &&
          p.portVersion === profile.portVersion
        )
    ),
  ].slice(0, 30);

  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(WIN7_SUSTAINMENT_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore
  }
  try {
    await writeIdbKey(WIN7_IDB_SUSTAINMENT_KEY, next);
  } catch {
    // Ignore
  }
  return next;
}


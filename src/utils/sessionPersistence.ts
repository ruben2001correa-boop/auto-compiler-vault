import type {
  AppIdentityOverride,
  BuildPipelineState,
  GeneratedArtifactFile,
  ProjectAnalysis,
  TargetPlatforms,
} from '../types/builder';

const IDB_NAME = 'autobuilder_studio_db';
const IDB_VERSION = 1;
const IDB_STORE = 'session';
const IDB_KEY = 'current_session';
const LOCAL_FALLBACK_KEY = 'autobuilder_studio_session_fallback_v1';

// Store ZIP Blob in IndexedDB only up to 150 MB to stay within mobile quota
export const MAX_PERSISTABLE_BLOB_BYTES = 150 * 1024 * 1024;

export interface PersistedGitHubSessionMeta {
  owner: string;
  repo: string;
  authenticatedLogin: string | null;
  avatarUrl: string | null;
  scopes: string[];
  transportUsed:
    | 'browser_fetch'
    | 'electron_node_https'
    | 'local_node_proxy'
    | 'offline_saved';
  verifiedAt: string;
  offlineSaved: boolean;
}

export interface PersistedStudioSession {
  version: number;
  savedAt: number;
  pickerPendingAt: number | null;
  analysis: ProjectAnalysis | null;
  identity: AppIdentityOverride | null;
  platforms: TargetPlatforms;
  generatedFiles: GeneratedArtifactFile[];
  pipeline: BuildPipelineState;
  manualLogText: string;
  appliedAutoFixes: string[];
  retryCount: number;
  forceRelativeBase: boolean;
  lastPatchRunAt: string | null;
  sourceFileBlob: Blob | null;
  sourceFileName: string | null;
  sourceFileSize: number | null;
  githubSession?: PersistedGitHubSessionMeta | null;
}

interface LightweightFallbackSession {
  version: number;
  savedAt: number;
  pickerPendingAt: number | null;
  analysisSummary: Omit<ProjectAnalysis, 'allFiles' | 'keyFiles'> | null;
  identityMeta: {
    appName: string;
    description: string;
    appId?: string;
    versionName?: string;
    versionCode?: number;
    iconBgHex?: string | null;
    iconDataUrl: string | null;
    iconFileName: string | null;
  } | null;
  platforms: TargetPlatforms;
  manualLogText: string;
  appliedAutoFixes: string[];
  retryCount: number;
  forceRelativeBase: boolean;
  lastPatchRunAt: string | null;
  sourceFileName: string | null;
  sourceFileSize: number | null;
  githubSession?: PersistedGitHubSessionMeta | null;
}

function openSessionDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible en este navegador.'));
      return;
    }

    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('No se pudo abrir IndexedDB.'));
  });
}

function writeIdbRecord(record: PersistedStudioSession): Promise<void> {
  return openSessionDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.put(record, IDB_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          const err = tx.error ?? new Error('Error escribiendo en IndexedDB.');
          db.close();
          reject(err);
        };
        tx.onabort = () => {
          const err = tx.error ?? new Error('Transacción IndexedDB abortada.');
          db.close();
          reject(err);
        };
      })
  );
}

function readIdbRecord(): Promise<PersistedStudioSession | null> {
  return openSessionDb().then(
    (db) =>
      new Promise<PersistedStudioSession | null>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(IDB_KEY);
        req.onsuccess = () => {
          db.close();
          resolve((req.result as PersistedStudioSession | undefined) ?? null);
        };
        req.onerror = () => {
          const err = req.error ?? new Error('Error leyendo IndexedDB.');
          db.close();
          reject(err);
        };
      })
  );
}

function clearIdbRecord(): Promise<void> {
  return openSessionDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.delete(IDB_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('Error limpiando IndexedDB.'));
        };
      })
  );
}

function saveLightweightFallback(session: PersistedStudioSession): void {
  try {
    let safeAnalysisSummary: LightweightFallbackSession['analysisSummary'] = null;
    if (session.analysis) {
      const { allFiles: _a, keyFiles: _k, ...rest } = session.analysis;
      safeAnalysisSummary = rest;
    }

    const compactIconUrl =
      session.identity?.iconDataUrl && session.identity.iconDataUrl.length <= 120_000
        ? session.identity.iconDataUrl
        : null;

    const payload: LightweightFallbackSession = {
      version: session.version,
      savedAt: session.savedAt,
      pickerPendingAt: session.pickerPendingAt,
      analysisSummary: safeAnalysisSummary,
      identityMeta: session.identity
        ? {
            appName: session.identity.appName,
            description: session.identity.description,
            appId: session.identity.appId,
            versionName: session.identity.versionName,
            versionCode: session.identity.versionCode,
            iconBgHex: session.identity.iconBgHex ?? null,
            iconDataUrl: compactIconUrl,
            iconFileName: session.identity.iconFileName,
          }
        : null,
      platforms: session.platforms,
      manualLogText: session.manualLogText,
      appliedAutoFixes: session.appliedAutoFixes,
      retryCount: session.retryCount,
      forceRelativeBase: session.forceRelativeBase,
      lastPatchRunAt: session.lastPatchRunAt,
      sourceFileName: session.sourceFileName,
      sourceFileSize: session.sourceFileSize,
      githubSession: session.githubSession ?? readExistingFallbackGitHubSession(),
    };

    window.localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(payload));
  } catch {
    // Ignore localStorage quota failures
  }
}

function loadLightweightFallback(): PersistedStudioSession | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_FALLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LightweightFallbackSession>;
    if (!parsed || typeof parsed !== 'object' || !parsed.platforms) {
      return null;
    }

    const restoredAnalysis: ProjectAnalysis | null = parsed.analysisSummary
      ? {
          ...parsed.analysisSummary,
          keyFiles: [],
          allFiles: [],
        }
      : null;

    return {
      version: parsed.version ?? 1,
      savedAt: parsed.savedAt ?? Date.now(),
      pickerPendingAt: parsed.pickerPendingAt ?? null,
      analysis: restoredAnalysis,
      identity: parsed.identityMeta
        ? {
            appName: parsed.identityMeta.appName,
            description: parsed.identityMeta.description,
            appId: parsed.identityMeta.appId,
            versionName: parsed.identityMeta.versionName,
            versionCode: parsed.identityMeta.versionCode,
            iconBgHex: parsed.identityMeta.iconBgHex ?? null,
            iconDataUrl: parsed.identityMeta.iconDataUrl,
            iconFileName: parsed.identityMeta.iconFileName,
            iconPng512: null,
            iconMipmaps: null,
          }
        : null,
      platforms: parsed.platforms,
      generatedFiles: [],
      pipeline: {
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
      },
      manualLogText: parsed.manualLogText ?? '',
      appliedAutoFixes: parsed.appliedAutoFixes ?? [],
      retryCount: parsed.retryCount ?? 0,
      forceRelativeBase: parsed.forceRelativeBase ?? false,
      lastPatchRunAt: parsed.lastPatchRunAt ?? null,
      sourceFileBlob: null,
      sourceFileName: parsed.sourceFileName ?? null,
      sourceFileSize: parsed.sourceFileSize ?? null,
      githubSession: parsed.githubSession ?? null,
    };
  } catch {
    return null;
  }
}

function readExistingFallbackGitHubSession(): PersistedGitHubSessionMeta | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_FALLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LightweightFallbackSession>;
    return parsed?.githubSession ?? null;
  } catch {
    return null;
  }
}

function createEmptySessionWithGitHub(
  githubSession: PersistedGitHubSessionMeta | null
): PersistedStudioSession {
  return {
    version: 1,
    savedAt: Date.now(),
    pickerPendingAt: null,
    analysis: null,
    identity: null,
    platforms: {
      android: true,
      windows: true,
      windowsTarget: 'win10',
      androidOrientation: 'unspecified',
      androidFullscreen: true,
    },
    generatedFiles: [],
    pipeline: {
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
    },
    manualLogText: '',
    appliedAutoFixes: [],
    retryCount: 0,
    forceRelativeBase: false,
    lastPatchRunAt: null,
    sourceFileBlob: null,
    sourceFileName: null,
    sourceFileSize: null,
    githubSession,
  };
}

export async function saveStudioSession(
  session: PersistedStudioSession
): Promise<{ blobPersisted: boolean; storageKind: 'indexeddb' | 'localstorage' | 'none' }> {
  saveLightweightFallback(session);

  const canAttemptBlob =
    session.sourceFileBlob !== null &&
    session.sourceFileBlob.size <= MAX_PERSISTABLE_BLOB_BYTES;

  const primaryPayload: PersistedStudioSession = {
    ...session,
    sourceFileBlob: canAttemptBlob ? session.sourceFileBlob : null,
  };

  try {
    await writeIdbRecord(primaryPayload);
    return {
      blobPersisted: canAttemptBlob,
      storageKind: 'indexeddb',
    };
  } catch (err) {
    console.warn(
      '[AutoBuilder] Falló guardado completo en IndexedDB, reintentando sin Blob:',
      err
    );
    if (primaryPayload.sourceFileBlob !== null) {
      try {
        await writeIdbRecord({
          ...primaryPayload,
          sourceFileBlob: null,
        });
        return {
          blobPersisted: false,
          storageKind: 'indexeddb',
        };
      } catch {
        // Fallback below
      }
    }
    return {
      blobPersisted: false,
      storageKind: 'localstorage',
    };
  }
}

export async function loadStudioSession(): Promise<PersistedStudioSession | null> {
  try {
    const idbData = await readIdbRecord();
    if (idbData) {
      return idbData;
    }
  } catch (err) {
    console.warn('[AutoBuilder] No se pudo leer IndexedDB, usando respaldo:', err);
  }
  return loadLightweightFallback();
}

export async function markPickerPendingInSession(
  pendingAt: number | null
): Promise<void> {
  try {
    const current = await readIdbRecord();
    if (current) {
      await writeIdbRecord({
        ...current,
        pickerPendingAt: pendingAt,
        savedAt: Date.now(),
      });
    }
  } catch {
    // Ignore IDB update failure
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LightweightFallbackSession;
      parsed.pickerPendingAt = pendingAt;
      parsed.savedAt = Date.now();
      window.localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(parsed));
    }
  } catch {
    // Ignore localStorage update failure
  }
}

export async function saveGitHubSessionSnapshot(
  githubSession: PersistedGitHubSessionMeta | null
): Promise<void> {
  try {
    const current = await readIdbRecord();
    const updated: PersistedStudioSession = current
      ? {
          ...current,
          savedAt: Date.now(),
          githubSession,
        }
      : createEmptySessionWithGitHub(githubSession);
    await writeIdbRecord(updated);
  } catch {
    // Ignore IDB update failure
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LightweightFallbackSession;
      parsed.githubSession = githubSession;
      parsed.savedAt = Date.now();
      window.localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(parsed));
    } else if (githubSession) {
      const minimalFallback: LightweightFallbackSession = {
        version: 1,
        savedAt: Date.now(),
        pickerPendingAt: null,
        analysisSummary: null,
        identityMeta: null,
        platforms: {
          android: true,
          windows: true,
          windowsTarget: 'win10',
          androidOrientation: 'unspecified',
          androidFullscreen: true,
        },
        manualLogText: '',
        appliedAutoFixes: [],
        retryCount: 0,
        forceRelativeBase: false,
        lastPatchRunAt: null,
        sourceFileName: null,
        sourceFileSize: null,
        githubSession,
      };
      window.localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(minimalFallback));
    }
  } catch {
    // Ignore localStorage update failure
  }
}

export async function loadGitHubSessionSnapshot(): Promise<PersistedGitHubSessionMeta | null> {
  try {
    const idbData = await readIdbRecord();
    if (idbData?.githubSession) {
      return idbData.githubSession;
    }
  } catch {
    // Fallback below
  }
  return readExistingFallbackGitHubSession();
}

export async function clearGitHubSessionSnapshot(): Promise<void> {
  await saveGitHubSessionSnapshot(null);
}

export async function clearStudioSession(): Promise<void> {
  try {
    window.localStorage.removeItem(LOCAL_FALLBACK_KEY);
  } catch {
    // Ignore
  }
  try {
    await clearIdbRecord();
  } catch {
    // Ignore
  }
}

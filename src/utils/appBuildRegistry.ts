import type {
  CompiledAppBuildTarget,
  CompiledAppRecord,
} from '../types/builder';
import {
  normalizeApkVersionCode,
  normalizeApkVersionName,
  sanitizeAppId,
} from './packagePatcher';

export { normalizeApkVersionCode, normalizeApkVersionName };

const REGISTRY_LOCAL_STORAGE_KEY = 'autobuilder.compiledAppsRegistry.v1';
const LEGACY_ANDROID_VERSION_STORAGE_KEY = 'autobuilder.android.versionCodes.v1';
const REGISTRY_IDB_NAME = 'autobuilder_studio_registry_db';
const REGISTRY_IDB_VERSION = 1;
const REGISTRY_IDB_STORE = 'compiled_apps';
const REGISTRY_IDB_RECORD_KEY = 'registry_v1';

const GENERIC_PROJECT_SLUGS = new Set([
  '',
  'app',
  'proyecto',
  'mi-app',
  'vite-project',
  'react-app',
  'untitled',
  'document',
  'autobuilderapp',
  'proyecto-autobuilder',
  'src',
  'dist',
  'build',
  'game',
  'juego',
]);

export function buildAppSlug(appName: string): string {
  const cleaned = String(appName || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^@[^/]+\//, '')
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'proyecto-autobuilder';
}

export function normalizeRegistryPackageName(
  packageName: string | null | undefined,
  fallbackAppName: string
): string {
  const trimmed = String(packageName ?? '').trim().toLowerCase();
  if (/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(trimmed)) {
    return trimmed;
  }
  return sanitizeAppId(fallbackAppName).toLowerCase();
}

export function buildRegistryRecordId(packageName: string): string {
  return packageName.trim().toLowerCase();
}

export function formatRegistryBuildDate(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }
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

function sanitizeRecord(raw: unknown): CompiledAppRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<CompiledAppRecord>;
  const rawName = typeof item.appName === 'string' ? item.appName.trim() : '';
  const appName = rawName || 'App sin nombre';
  const appSlug =
    typeof item.appSlug === 'string' && item.appSlug.trim()
      ? buildAppSlug(item.appSlug)
      : buildAppSlug(appName);
  const packageName = normalizeRegistryPackageName(item.packageName, appName);
  const id =
    typeof item.id === 'string' && item.id.trim()
      ? item.id.trim().toLowerCase()
      : buildRegistryRecordId(packageName);

  const lastVersionCode = normalizeApkVersionCode(item.lastVersionCode, 1);
  const lastVersionName = normalizeApkVersionName(item.lastVersionName, '1.0.0');
  const lastInstallerName =
    typeof item.lastInstallerName === 'string' && item.lastInstallerName.trim()
      ? item.lastInstallerName.trim()
      : `${appSlug}-v${lastVersionName}-b${lastVersionCode}.apk`;

  const lastBuildAt =
    typeof item.lastBuildAt === 'string' && item.lastBuildAt.trim()
      ? item.lastBuildAt.trim()
      : new Date().toISOString();

  const targetSummary: CompiledAppBuildTarget =
    item.buildTargetSummary === 'APK' ||
    item.buildTargetSummary === 'EXE' ||
    item.buildTargetSummary === 'APK + EXE' ||
    item.buildTargetSummary === 'ZIP'
      ? item.buildTargetSummary
      : 'APK';

  return {
    id,
    appName,
    appSlug,
    packageName,
    description:
      typeof item.description === 'string' ? item.description.trim() : undefined,
    lastVersionCode,
    lastVersionName,
    lastInstallerName,
    lastApkInstallerName:
      typeof item.lastApkInstallerName === 'string'
        ? item.lastApkInstallerName.trim() || null
        : null,
    lastExeInstallerName:
      typeof item.lastExeInstallerName === 'string'
        ? item.lastExeInstallerName.trim() || null
        : null,
    buildTargetSummary: targetSummary,
    originOrUrl:
      typeof item.originOrUrl === 'string' && item.originOrUrl.trim()
        ? item.originOrUrl.trim()
        : 'Compilación local',
    sourceArchiveName:
      typeof item.sourceArchiveName === 'string'
        ? item.sourceArchiveName.trim() || null
        : null,
    githubRepo:
      typeof item.githubRepo === 'string' ? item.githubRepo.trim() || null : null,
    runUrl: typeof item.runUrl === 'string' ? item.runUrl.trim() || null : null,
    publicUrl:
      typeof item.publicUrl === 'string' ? item.publicUrl.trim() || null : null,
    lastBuildAt,
    lastBuildDisplay:
      typeof item.lastBuildDisplay === 'string' && item.lastBuildDisplay.trim()
        ? item.lastBuildDisplay.trim()
        : formatRegistryBuildDate(lastBuildAt),
    buildCount: Math.max(1, Math.floor(Number(item.buildCount ?? 1) || 1)),
  };
}

function sortRecordsNewestFirst(records: CompiledAppRecord[]): CompiledAppRecord[] {
  return [...records].sort((a, b) => {
    const tA = Date.parse(a.lastBuildAt) || 0;
    const tB = Date.parse(b.lastBuildAt) || 0;
    if (tB !== tA) return tB - tA;
    return a.appName.localeCompare(b.appName, 'es');
  });
}

function mergeRecordLists(
  primary: CompiledAppRecord[],
  secondary: CompiledAppRecord[]
): CompiledAppRecord[] {
  const byId = new Map<string, CompiledAppRecord>();

  const consider = (candidate: CompiledAppRecord) => {
    const key = buildRegistryRecordId(candidate.packageName);
    const existing = byId.get(key);
    if (!existing) {
      byId.set(key, candidate);
      return;
    }

    const existingTs = Date.parse(existing.lastBuildAt) || 0;
    const candidateTs = Date.parse(candidate.lastBuildAt) || 0;
    const winner =
      candidate.lastVersionCode > existing.lastVersionCode ||
      (candidate.lastVersionCode === existing.lastVersionCode &&
        candidateTs >= existingTs)
        ? candidate
        : existing;
    const loser = winner === candidate ? existing : candidate;

    byId.set(key, {
      ...loser,
      ...winner,
      lastVersionCode: Math.max(existing.lastVersionCode, candidate.lastVersionCode),
      buildCount: Math.max(existing.buildCount, candidate.buildCount),
      lastApkInstallerName:
        winner.lastApkInstallerName || loser.lastApkInstallerName || null,
      lastExeInstallerName:
        winner.lastExeInstallerName || loser.lastExeInstallerName || null,
      runUrl: winner.runUrl || loser.runUrl || null,
      publicUrl: winner.publicUrl || loser.publicUrl || null,
      githubRepo: winner.githubRepo || loser.githubRepo || null,
      sourceArchiveName: winner.sourceArchiveName || loser.sourceArchiveName || null,
    });
  };

  primary.forEach(consider);
  secondary.forEach(consider);

  return sortRecordsNewestFirst(Array.from(byId.values()));
}

export function loadCompiledAppsRegistrySync(): CompiledAppRecord[] {
  try {
    const raw = window.localStorage.getItem(REGISTRY_LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid = parsed
      .map(sanitizeRecord)
      .filter((r): r is CompiledAppRecord => r !== null);
    return sortRecordsNewestFirst(valid);
  } catch {
    return [];
  }
}

function saveLocalStorageMirror(records: CompiledAppRecord[]): void {
  try {
    window.localStorage.setItem(
      REGISTRY_LOCAL_STORAGE_KEY,
      JSON.stringify(sortRecordsNewestFirst(records))
    );
  } catch {
    // Ignore storage quota / private mode issues
  }
}

export function loadLegacyNextVersionCodeForAppId(appId: string): number | null {
  try {
    const cleanId = appId.trim().toLowerCase();
    if (!cleanId) return null;
    const raw = window.localStorage.getItem(LEGACY_ANDROID_VERSION_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, unknown>;
    const val = Number(map[cleanId] ?? map[appId.trim()]);
    return Number.isFinite(val) && val >= 1 ? Math.floor(val) : null;
  } catch {
    return null;
  }
}

export function saveLegacyNextVersionCodeForAppId(
  appId: string,
  nextVersionCode: number
): void {
  try {
    const cleanId = appId.trim();
    const safeCode = Math.max(1, Math.floor(Number(nextVersionCode) || 1));
    if (!cleanId) return;
    const raw = window.localStorage.getItem(LEGACY_ANDROID_VERSION_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    map[cleanId] = safeCode;
    map[cleanId.toLowerCase()] = safeCode;
    window.localStorage.setItem(
      LEGACY_ANDROID_VERSION_STORAGE_KEY,
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage errors
  }
}

function openRegistryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible.'));
      return;
    }
    const request = indexedDB.open(REGISTRY_IDB_NAME, REGISTRY_IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(REGISTRY_IDB_STORE)) {
        db.createObjectStore(REGISTRY_IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Error abriendo IndexedDB de registro.'));
  });
}

async function readRegistryFromIdb(): Promise<CompiledAppRecord[]> {
  const db = await openRegistryDb();
  return new Promise<CompiledAppRecord[]>((resolve, reject) => {
    const tx = db.transaction(REGISTRY_IDB_STORE, 'readonly');
    const store = tx.objectStore(REGISTRY_IDB_STORE);
    const req = store.get(REGISTRY_IDB_RECORD_KEY);
    req.onsuccess = () => {
      db.close();
      const raw = req.result as unknown;
      if (!Array.isArray(raw)) {
        resolve([]);
        return;
      }
      resolve(
        sortRecordsNewestFirst(
          raw
            .map(sanitizeRecord)
            .filter((r): r is CompiledAppRecord => r !== null)
        )
      );
    };
    req.onerror = () => {
      const err = req.error ?? new Error('Error leyendo registro de apps.');
      db.close();
      reject(err);
    };
  });
}

async function writeRegistryToIdb(records: CompiledAppRecord[]): Promise<void> {
  const db = await openRegistryDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(REGISTRY_IDB_STORE, 'readwrite');
    const store = tx.objectStore(REGISTRY_IDB_STORE);
    store.put(sortRecordsNewestFirst(records), REGISTRY_IDB_RECORD_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      const err = tx.error ?? new Error('Error guardando registro de apps.');
      db.close();
      reject(err);
    };
    tx.onabort = () => {
      const err = tx.error ?? new Error('Transacción de registro abortada.');
      db.close();
      reject(err);
    };
  });
}

async function persistRegistryAll(records: CompiledAppRecord[]): Promise<void> {
  const sorted = sortRecordsNewestFirst(records);
  saveLocalStorageMirror(sorted);
  try {
    await writeRegistryToIdb(sorted);
  } catch (err) {
    console.warn('[AutoBuilder] No se pudo escribir registro en IndexedDB:', err);
  }
}

export async function loadCompiledAppsRegistry(): Promise<CompiledAppRecord[]> {
  const localRecords = loadCompiledAppsRegistrySync();
  try {
    const idbRecords = await readRegistryFromIdb();
    const merged = mergeRecordLists(idbRecords, localRecords);
    if (merged.length > 0) {
      saveLocalStorageMirror(merged);
      if (merged.length !== idbRecords.length) {
        void writeRegistryToIdb(merged).catch(() => undefined);
      }
    }
    return merged;
  } catch {
    return localRecords;
  }
}

export interface UpsertCompiledAppInput {
  appName: string;
  packageName?: string | null;
  description?: string;
  versionCode: number;
  versionName: string;
  installerName: string;
  apkInstallerName?: string | null;
  exeInstallerName?: string | null;
  buildTargetSummary: CompiledAppBuildTarget;
  originOrUrl: string;
  sourceArchiveName?: string | null;
  githubRepo?: string | null;
  runUrl?: string | null;
  publicUrl?: string | null;
}

export async function upsertCompiledAppBuild(
  currentRecords: CompiledAppRecord[],
  input: UpsertCompiledAppInput
): Promise<{ records: CompiledAppRecord[]; savedRecord: CompiledAppRecord }> {
  const cleanName = input.appName.trim() || 'App sin nombre';
  const appSlug = buildAppSlug(cleanName);
  const packageName = normalizeRegistryPackageName(input.packageName, cleanName);
  const id = buildRegistryRecordId(packageName);

  const existing =
    currentRecords.find((r) => r.id === id || r.packageName.toLowerCase() === id) ??
    null;

  const nowIso = new Date().toISOString();
  const safeVersionCode = normalizeApkVersionCode(
    input.versionCode,
    existing ? existing.lastVersionCode + 1 : 1
  );
  const nextVersionName = normalizeApkVersionName(
    input.versionName,
    normalizeApkVersionName(existing?.lastVersionName, '1.0.0')
  );

  const savedRecord: CompiledAppRecord = {
    id,
    appName: cleanName,
    appSlug,
    packageName,
    description: input.description?.trim() || existing?.description,
    lastVersionCode: safeVersionCode,
    lastVersionName: nextVersionName,
    lastInstallerName: input.installerName.trim(),
    lastApkInstallerName:
      input.apkInstallerName !== undefined
        ? input.apkInstallerName
        : existing?.lastApkInstallerName ?? null,
    lastExeInstallerName:
      input.exeInstallerName !== undefined
        ? input.exeInstallerName
        : existing?.lastExeInstallerName ?? null,
    buildTargetSummary: input.buildTargetSummary,
    originOrUrl: input.originOrUrl.trim() || existing?.originOrUrl || 'Compilación local',
    sourceArchiveName:
      input.sourceArchiveName?.trim() || existing?.sourceArchiveName || null,
    githubRepo: input.githubRepo?.trim() || existing?.githubRepo || null,
    runUrl: input.runUrl?.trim() || existing?.runUrl || null,
    publicUrl: input.publicUrl?.trim() || existing?.publicUrl || null,
    lastBuildAt: nowIso,
    lastBuildDisplay: formatRegistryBuildDate(nowIso),
    buildCount: (existing?.buildCount ?? 0) + 1,
  };

  // Update strictly this record without touching any other app's history
  const withoutCurrent = currentRecords.filter(
    (r) => r.id !== id && r.packageName.toLowerCase() !== id
  );
  const nextRecords = sortRecordsNewestFirst([savedRecord, ...withoutCurrent]);

  saveLegacyNextVersionCodeForAppId(packageName, safeVersionCode + 1);
  await persistRegistryAll(nextRecords);

  return { records: nextRecords, savedRecord };
}

export async function removeCompiledAppRecord(
  currentRecords: CompiledAppRecord[],
  recordId: string
): Promise<CompiledAppRecord[]> {
  const targetId = recordId.trim().toLowerCase();
  const nextRecords = currentRecords.filter(
    (r) => r.id !== targetId && r.packageName.toLowerCase() !== targetId
  );
  await persistRegistryAll(nextRecords);
  return nextRecords;
}

function stripAssembledArchiveSuffix(archiveName: string): string {
  return archiveName
    .replace(/\.zip$/i, '')
    .replace(/-ensamblado$/i, '')
    .replace(/-v\d[\w.-]*-b\d+$/i, '')
    .trim();
}

export function findMatchingCompiledApp(
  records: CompiledAppRecord[],
  criteria: {
    packageName?: string | null;
    appName?: string | null;
    archiveName?: string | null;
  }
): CompiledAppRecord | null {
  if (records.length === 0) return null;

  const rawPkg = String(criteria.packageName ?? '').trim().toLowerCase();
  if (rawPkg) {
    const exactPkg = records.find(
      (r) => r.packageName.toLowerCase() === rawPkg || r.id === rawPkg
    );
    if (exactPkg) return exactPkg;
    // If user or ZIP explicitly specifies a valid distinct packageName that is NOT in registry,
    // do NOT fall back to matching another app by name so distinct packageIds never collide.
    if (/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(rawPkg)) {
      return null;
    }
  }

  const candidateSlug = criteria.appName ? buildAppSlug(criteria.appName) : '';
  if (candidateSlug && !GENERIC_PROJECT_SLUGS.has(candidateSlug)) {
    const slugMatch = records.find((r) => r.appSlug === candidateSlug);
    if (slugMatch) return slugMatch;
  }

  if (criteria.archiveName) {
    const cleanArchiveSlug = buildAppSlug(
      stripAssembledArchiveSuffix(criteria.archiveName)
    );
    if (cleanArchiveSlug && !GENERIC_PROJECT_SLUGS.has(cleanArchiveSlug)) {
      const archiveMatch = records.find(
        (r) =>
          r.appSlug === cleanArchiveSlug ||
          (r.sourceArchiveName &&
            buildAppSlug(stripAssembledArchiveSuffix(r.sourceArchiveName)) ===
              cleanArchiveSlug)
      );
      if (archiveMatch) return archiveMatch;
    }
  }

  return null;
}

export function resolveSuggestedNextVersionCode(
  matchedRecord: CompiledAppRecord | null,
  existingZipVersionCode?: number | null,
  appIdForLegacyFallback?: string | null
): number {
  const fromZip = normalizeApkVersionCode(existingZipVersionCode, 1);
  const fromLegacy = appIdForLegacyFallback
    ? normalizeApkVersionCode(
        loadLegacyNextVersionCodeForAppId(appIdForLegacyFallback),
        1
      )
    : 1;
  const fromRegistry = matchedRecord
    ? normalizeApkVersionCode(matchedRecord.lastVersionCode, 1) + 1
    : 1;

  return Math.max(1, fromRegistry, fromLegacy, fromZip);
}

export function parseCompiledApkInfoFromArtifactName(artifactName: string): {
  versionName: string;
  versionCode: number;
  buildType: 'debug' | 'release';
} | null {
  const match = artifactName.match(
    /-v([0-9]+(?:\.[0-9A-Za-z._-]+)?)-b(\d+)-(debug|release)(?:-APK)?$/i
  );
  if (!match) return null;
  const versionCode = normalizeApkVersionCode(Number.parseInt(match[2], 10), 1);
  return {
    versionName: normalizeApkVersionName(match[1], '1.0.0'),
    versionCode,
    buildType: match[3].toLowerCase() === 'release' ? 'release' : 'debug',
  };
}

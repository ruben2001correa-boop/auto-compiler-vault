/**
 * GESTOR DE MODO DE SERVIDOR INTERNO (WEB / APK / .EXE) Y ALMACENAMIENTO EXTERNO
 * (src/server/titanExternalStorage.ts)
 *
 * Prepara la resolución segura de rutas para que TITÁN pueda operar tanto como
 * servidor web estándar como servidor interno embebido dentro de una APK Android
 * o un ejecutable de escritorio (.exe), permitiendo asignar una carpeta local o
 * un dispositivo de almacenamiento externo (USB / tarjeta SD / carpeta dedicada).
 *
 * No altera `localMemoryStore.ts` ni el espacio de ONE PICE.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TitanNeuronMode, TitanNeuronPersistedState } from '../titan/titanNeuronModerator.ts';
import { normalizeNeuronMode } from '../titan/titanNeuronModerator.ts';
import type { TitanSkillPackagePersistedState } from '../titan/titanSkillPackageManager.ts';

export type TitanRuntimeMode = 'web' | 'apk' | 'exe';

export interface TitanStorageDeviceInspection {
  requestedPath: string;
  resolvedPath: string;
  writable: boolean;
  exists: boolean;
  usedByTitanBytes: number;
  usedSessionsBytes: number;
  usedCacheBytes: number;
  usedTrainingBytes: number;
  usedStateBytes: number;
  freeDeviceBytes: number | null;
  totalDeviceBytes: number | null;
  validationError?: string;
}

export interface TitanRuntimeStorageConfig {
  runtimeMode: TitanRuntimeMode;
  neuronMode: TitanNeuronMode;
  customStoragePath: string;
  resolvedStorageDir: string;
  trainingQuotaMb: number;
  dailyNeuronLimit: number;
  updatedAt: string;
}

export interface TitanExternalStorageController {
  getConfig(): TitanRuntimeStorageConfig;
  updateConfig(patch: {
    runtimeMode?: unknown;
    neuronMode?: unknown;
    customStoragePath?: unknown;
    trainingQuotaMb?: unknown;
  }): { ok: boolean; config: TitanRuntimeStorageConfig; error?: string };
  inspectStorage(targetPath?: string): TitanStorageDeviceInspection;
  getSubdirs(): {
    rootDir: string;
    sessionsDir: string;
    cacheDir: string;
    trainingDir: string;
    stateDir: string;
  };
  loadNeuronState(): TitanNeuronPersistedState | null;
  saveNeuronState(state: TitanNeuronPersistedState): void;
  loadSkillPackagesState(): TitanSkillPackagePersistedState | null;
  saveSkillPackagesState(state: TitanSkillPackagePersistedState): void;
  appendTitanChatSessionTurn(
    sessionId: string,
    turns: Array<{ role: 'user' | 'assistant'; text: string; createdAt?: string }>
  ): void;
  listTitanSavedSessions(limit?: number): Array<{
    sessionId: string;
    turns: Array<{ role: 'user' | 'assistant'; text: string; createdAt?: string }>;
  }>;
}

const DEFAULT_TRAINING_QUOTA_MB = 256;
const MIN_TRAINING_QUOTA_MB = 1;
const MAX_TRAINING_QUOTA_MB = 102400; // 100 GB

const FORBIDDEN_SYSTEM_PREFIXES = [
  '/etc',
  '/usr',
  '/bin',
  '/sbin',
  '/lib',
  '/lib64',
  '/boot',
  '/dev',
  '/proc',
  '/sys',
  '/system',
  '/library',
];

export function normalizeRuntimeMode(raw: unknown, fallback: TitanRuntimeMode = 'web'): TitanRuntimeMode {
  if (raw === 'web' || raw === 'apk' || raw === 'exe') {
    return raw;
  }
  return fallback;
}

export function clampTrainingQuotaMb(raw: unknown, fallback = DEFAULT_TRAINING_QUOTA_MB): number {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : Number.NaN;
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(MAX_TRAINING_QUOTA_MB, Math.max(MIN_TRAINING_QUOTA_MB, Math.round(num)));
}

/**
 * Valida que la ruta de almacenamiento local o externo sea segura, sin bytes nulos,
 * sin apuntar a directorios críticos del sistema operativo ni a archivos regulares.
 */
export function validateAndResolveStoragePath(
  rawPath: string,
  baseCwd = process.cwd()
): { valid: boolean; resolvedPath?: string; error?: string } {
  if (typeof rawPath !== 'string') {
    return { valid: false, error: 'La ruta debe ser una cadena de texto.' };
  }
  if (rawPath.includes('\0')) {
    return { valid: false, error: 'Ruta inválida: contiene caracteres nulos.' };
  }

  const trimmed = rawPath.trim();
  if (!trimmed) {
    return { valid: false, error: 'La ruta de almacenamiento está vacía.' };
  }

  // Valida rutas con unidad Windows explícita incluso si el servidor corre en Linux/Android
  if (/^[a-z]:(?:[\\/]|$)/i.test(trimmed)) {
    const winNormalized = path.win32.normalize(trimmed.replace(/\//g, '\\'));
    if (/^[a-z]:\\?$/i.test(winNormalized)) {
      return { valid: false, error: 'No se permite usar la raíz del sistema como carpeta de TITÁN.' };
    }
    if (
      /^[a-z]:\\(?:windows|program files|program files \(x86\)|programdata|system volume information)(?:\\|$)/i.test(
        winNormalized
      )
    ) {
      return {
        valid: false,
        error: 'Ruta bloqueada por seguridad: apunta a una carpeta protegida de Windows.',
      };
    }
  }

  const resolved = path.isAbsolute(trimmed)
    ? path.resolve(trimmed)
    : path.resolve(baseCwd, trimmed);
  const lower = resolved.toLowerCase();

  // Bloquea raíz del sistema operativo ("/" o "C:\")
  const parsedRoot = path.parse(resolved).root;
  if (resolved === parsedRoot) {
    return { valid: false, error: 'No se permite usar la raíz del sistema como carpeta de TITÁN.' };
  }

  if (
    FORBIDDEN_SYSTEM_PREFIXES.some(
      (prefix) => lower === prefix || lower.startsWith(`${prefix}/`) || lower.startsWith(`${prefix}\\`)
    )
  ) {
    return {
      valid: false,
      error: 'Ruta bloqueada por seguridad: apunta a un directorio protegido del sistema operativo.',
    };
  }

  if (
    /^([a-z]:\\(?:windows|program files|program files \(x86\)|programdata|system volume information))(?:\\|$)/i.test(
      resolved
    )
  ) {
    return {
      valid: false,
      error: 'Ruta bloqueada por seguridad: apunta a una carpeta protegida de Windows.',
    };
  }

  try {
    if (fs.existsSync(resolved)) {
      const stat = fs.statSync(resolved);
      if (!stat.isDirectory()) {
        return {
          valid: false,
          error: 'La ruta indicada corresponde a un archivo, no a un directorio.',
        };
      }
    }
  } catch {
    return { valid: false, error: 'No fue posible inspeccionar la ruta indicada.' };
  }

  return { valid: true, resolvedPath: resolved };
}

export function resolveDefaultStorageDirForRuntime(
  runtimeMode: TitanRuntimeMode,
  baseCwd = process.cwd()
): string {
  const envDir = process.env.TITAN_STORAGE_DIR?.trim();
  if (envDir) {
    const checked = validateAndResolveStoragePath(envDir, baseCwd);
    if (checked.valid && checked.resolvedPath) {
      return checked.resolvedPath;
    }
  }

  if (runtimeMode === 'apk') {
    const androidExternal = process.env.EXTERNAL_STORAGE?.trim();
    if (androidExternal) {
      const candidate = path.join(androidExternal, 'TitanIA');
      const checked = validateAndResolveStoragePath(candidate, baseCwd);
      if (checked.valid && checked.resolvedPath && fs.existsSync(androidExternal)) {
        return checked.resolvedPath;
      }
    }
    const termuxShared = path.join(os.homedir(), 'storage', 'shared', 'TitanIA');
    if (fs.existsSync(path.join(os.homedir(), 'storage', 'shared'))) {
      return termuxShared;
    }
    return path.resolve(baseCwd, '.titan-storage-apk');
  }

  if (runtimeMode === 'exe') {
    const localAppData = process.env.LOCALAPPDATA?.trim() || process.env.APPDATA?.trim();
    if (localAppData) {
      return path.join(localAppData, 'TitanIA', 'storage');
    }
    return path.resolve(baseCwd, '.titan-storage-exe');
  }

  return path.resolve(baseCwd, '.titan-storage');
}

function measureDirectoryBytesSync(dirPath: string, depth = 0): number {
  if (depth > 5 || !fs.existsSync(dirPath)) return 0;
  let total = 0;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      try {
        if (entry.isDirectory()) {
          total += measureDirectoryBytesSync(fullPath, depth + 1);
        } else if (entry.isFile()) {
          total += fs.statSync(fullPath).size;
        }
      } catch {
        // Ignora archivos inaccesibles puntuales
      }
    }
  } catch {
    return total;
  }
  return total;
}

function findExistingAncestorDir(targetPath: string): string | null {
  let current = path.resolve(targetPath);
  for (let i = 0; i < 16; i += 1) {
    if (fs.existsSync(current)) {
      try {
        if (fs.statSync(current).isDirectory()) return current;
      } catch {
        return null;
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

function checkDirectoryWritability(targetPath: string): boolean {
  try {
    if (fs.existsSync(targetPath)) {
      fs.accessSync(targetPath, fs.constants.W_OK | fs.constants.R_OK);
      return true;
    }
    const ancestor = findExistingAncestorDir(targetPath);
    if (!ancestor) return false;
    fs.accessSync(ancestor, fs.constants.W_OK | fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

export function inspectStorageDeviceSync(
  targetPath: string,
  baseCwd = process.cwd()
): TitanStorageDeviceInspection {
  const checked = validateAndResolveStoragePath(targetPath, baseCwd);
  if (!checked.valid || !checked.resolvedPath) {
    return {
      requestedPath: targetPath,
      resolvedPath: targetPath,
      writable: false,
      exists: false,
      usedByTitanBytes: 0,
      usedSessionsBytes: 0,
      usedCacheBytes: 0,
      usedTrainingBytes: 0,
      usedStateBytes: 0,
      freeDeviceBytes: null,
      totalDeviceBytes: null,
      validationError: checked.error || 'Ruta inválida.',
    };
  }

  const resolvedPath = checked.resolvedPath;
  const exists = fs.existsSync(resolvedPath);
  const writable = checkDirectoryWritability(resolvedPath);
  const ancestor = findExistingAncestorDir(resolvedPath);

  let freeDeviceBytes: number | null = null;
  let totalDeviceBytes: number | null = null;
  if (ancestor && typeof fs.statfsSync === 'function') {
    try {
      const stats = fs.statfsSync(ancestor);
      const bsize = Number(stats.bsize) || 4096;
      freeDeviceBytes = Math.max(0, Number(stats.bavail) * bsize);
      totalDeviceBytes = Math.max(0, Number(stats.blocks) * bsize);
    } catch {
      freeDeviceBytes = null;
      totalDeviceBytes = null;
    }
  }

  const usedSessionsBytes = measureDirectoryBytesSync(path.join(resolvedPath, 'sessions'));
  const usedCacheBytes = measureDirectoryBytesSync(path.join(resolvedPath, 'cache'));
  const usedTrainingBytes = measureDirectoryBytesSync(path.join(resolvedPath, 'training'));
  const usedStateBytes = measureDirectoryBytesSync(path.join(resolvedPath, 'state'));
  const usedByTitanBytes =
    usedSessionsBytes + usedCacheBytes + usedTrainingBytes + usedStateBytes;

  return {
    requestedPath: targetPath,
    resolvedPath,
    writable,
    exists,
    usedByTitanBytes,
    usedSessionsBytes,
    usedCacheBytes,
    usedTrainingBytes,
    usedStateBytes,
    freeDeviceBytes,
    totalDeviceBytes,
  };
}

function sanitizeSessionFileId(rawId: string): string {
  return rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
}

export function createTitanExternalStorageController(options?: {
  baseCwd?: string;
  configFilePath?: string | null;
  enablePersistence?: boolean;
}): TitanExternalStorageController {
  const baseCwd = options?.baseCwd ?? process.cwd();
  const enablePersistence = options?.enablePersistence !== false;
  const defaultPointerFile = path.resolve(baseCwd, '.titan-storage', 'runtime-config.json');
  const configFilePath =
    options?.configFilePath === null
      ? null
      : options?.configFilePath || defaultPointerFile;

  const envRuntimeMode = normalizeRuntimeMode(process.env.TITAN_RUNTIME_MODE, 'web');
  const envNeuronMode = normalizeNeuronMode(process.env.TITAN_NEURON_MODE, 'moderado');
  const envCustomStorage = process.env.TITAN_STORAGE_DIR?.trim() || '';
  const envQuotaMb = clampTrainingQuotaMb(
    process.env.TITAN_TRAINING_MAX_MB,
    DEFAULT_TRAINING_QUOTA_MB
  );
  const envDailyLimit = Math.max(
    100,
    Number(process.env.CLOUDFLARE_DAILY_NEURON_LIMIT || '10000') || 10000
  );

  let config: TitanRuntimeStorageConfig = {
    runtimeMode: envRuntimeMode,
    neuronMode: envNeuronMode,
    customStoragePath: envCustomStorage,
    resolvedStorageDir: resolveDefaultStorageDirForRuntime(envRuntimeMode, baseCwd),
    trainingQuotaMb: envQuotaMb,
    dailyNeuronLimit: envDailyLimit,
    updatedAt: new Date().toISOString(),
  };

  if (enablePersistence && configFilePath) {
    try {
      if (fs.existsSync(configFilePath)) {
        const raw = fs.readFileSync(configFilePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<TitanRuntimeStorageConfig>;
        const nextMode = normalizeRuntimeMode(parsed.runtimeMode, config.runtimeMode);
        const nextCustom =
          typeof parsed.customStoragePath === 'string' ? parsed.customStoragePath.trim() : '';
        const checked = nextCustom
          ? validateAndResolveStoragePath(nextCustom, baseCwd)
          : { valid: false };
        config = {
          runtimeMode: nextMode,
          neuronMode: normalizeNeuronMode(parsed.neuronMode, config.neuronMode),
          customStoragePath: checked.valid ? nextCustom : config.customStoragePath,
          resolvedStorageDir:
            checked.valid && checked.resolvedPath
              ? checked.resolvedPath
              : resolveDefaultStorageDirForRuntime(nextMode, baseCwd),
          trainingQuotaMb: clampTrainingQuotaMb(parsed.trainingQuotaMb, config.trainingQuotaMb),
          dailyNeuronLimit: envDailyLimit,
          updatedAt:
            typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        };
      }
    } catch {
      // Mantiene configuración por defecto si el archivo está corrupto
    }
  }

  function persistConfigSafely() {
    if (!enablePersistence || !configFilePath) return;
    try {
      fs.mkdirSync(path.dirname(configFilePath), { recursive: true });
      fs.writeFileSync(configFilePath, JSON.stringify(config, null, 2), 'utf8');
    } catch {
      // Operación resiliente ante sistemas en solo lectura
    }
  }

  function getSubdirs() {
    const rootDir = config.resolvedStorageDir;
    return {
      rootDir,
      sessionsDir: path.join(rootDir, 'sessions'),
      cacheDir: path.join(rootDir, 'cache'),
      trainingDir: path.join(rootDir, 'training'),
      stateDir: path.join(rootDir, 'state'),
    };
  }

  function ensureSubdir(dirPath: string): boolean {
    if (!enablePersistence) return false;
    try {
      fs.mkdirSync(dirPath, { recursive: true });
      return true;
    } catch {
      return false;
    }
  }

  return {
    getConfig: () => ({ ...config }),

    updateConfig(patch) {
      let nextRuntime = config.runtimeMode;
      if (patch.runtimeMode !== undefined) {
        nextRuntime = normalizeRuntimeMode(patch.runtimeMode, config.runtimeMode);
      }

      const nextNeuronMode =
        patch.neuronMode !== undefined
          ? normalizeNeuronMode(patch.neuronMode, config.neuronMode)
          : config.neuronMode;

      const nextQuotaMb =
        patch.trainingQuotaMb !== undefined
          ? clampTrainingQuotaMb(patch.trainingQuotaMb, config.trainingQuotaMb)
          : config.trainingQuotaMb;

      let nextCustomPath = config.customStoragePath;
      let nextResolvedDir =
        patch.runtimeMode !== undefined && !config.customStoragePath
          ? resolveDefaultStorageDirForRuntime(nextRuntime, baseCwd)
          : config.resolvedStorageDir;

      if (typeof patch.customStoragePath === 'string') {
        const trimmed = patch.customStoragePath.trim();
        if (!trimmed) {
          nextCustomPath = '';
          nextResolvedDir = resolveDefaultStorageDirForRuntime(nextRuntime, baseCwd);
        } else {
          const check = validateAndResolveStoragePath(trimmed, baseCwd);
          if (!check.valid || !check.resolvedPath) {
            return {
              ok: false,
              config: { ...config },
              error: check.error || 'Ruta de almacenamiento no válida.',
            };
          }
          const inspection = inspectStorageDeviceSync(check.resolvedPath, baseCwd);
          if (!inspection.writable) {
            return {
              ok: false,
              config: { ...config },
              error:
                'La ruta elegida no tiene permisos de escritura o la unidad externa no está montada.',
            };
          }
          nextCustomPath = trimmed;
          nextResolvedDir = check.resolvedPath;
        }
      }

      config = {
        ...config,
        runtimeMode: nextRuntime,
        neuronMode: nextNeuronMode,
        customStoragePath: nextCustomPath,
        resolvedStorageDir: nextResolvedDir,
        trainingQuotaMb: nextQuotaMb,
        updatedAt: new Date().toISOString(),
      };
      persistConfigSafely();
      return { ok: true, config: { ...config } };
    },

    inspectStorage(targetPath?: string) {
      const target = targetPath?.trim() || config.resolvedStorageDir;
      return inspectStorageDeviceSync(target, baseCwd);
    },

    getSubdirs,

    loadNeuronState() {
      if (!enablePersistence) return null;
      const stateFile = path.join(getSubdirs().stateDir, 'neuron-moderator.json');
      try {
        if (!fs.existsSync(stateFile)) return null;
        const raw = fs.readFileSync(stateFile, 'utf8');
        return JSON.parse(raw) as TitanNeuronPersistedState;
      } catch {
        return null;
      }
    },

    saveNeuronState(state: TitanNeuronPersistedState) {
      const { stateDir } = getSubdirs();
      if (!ensureSubdir(stateDir)) return;
      const stateFile = path.join(stateDir, 'neuron-moderator.json');
      const tmpFile = `${stateFile}.tmp`;
      try {
        fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
        fs.renameSync(tmpFile, stateFile);
      } catch {
        // Ignora silenciosamente si falla escritura puntual
      }
    },

    loadSkillPackagesState() {
      if (!enablePersistence) return null;
      const pkgFile = path.join(getSubdirs().stateDir, 'skills-packages.json');
      try {
        if (!fs.existsSync(pkgFile)) return null;
        const raw = fs.readFileSync(pkgFile, 'utf8');
        return JSON.parse(raw) as TitanSkillPackagePersistedState;
      } catch {
        return null;
      }
    },

    saveSkillPackagesState(state: TitanSkillPackagePersistedState) {
      const { stateDir } = getSubdirs();
      if (!ensureSubdir(stateDir)) return;
      const pkgFile = path.join(stateDir, 'skills-packages.json');
      const tmpFile = `${pkgFile}.tmp`;
      try {
        fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
        fs.renameSync(tmpFile, pkgFile);
      } catch {
        // Ignora silenciosamente si falla escritura puntual
      }
    },

    appendTitanChatSessionTurn(sessionId, turns) {
      if (!enablePersistence || !sessionId.trim()) return;
      const cleanId = sessionId.trim();
      // Nunca mezcla ni toca sesiones de One Pice
      if (/one[-_ ]?pice/i.test(cleanId)) return;

      const { sessionsDir } = getSubdirs();
      if (!ensureSubdir(sessionsDir)) return;

      const filePath = path.join(sessionsDir, `${sanitizeSessionFileId(cleanId)}.json`);
      let existing: Array<{ role: 'user' | 'assistant'; text: string; createdAt?: string }> = [];
      try {
        if (fs.existsSync(filePath)) {
          const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
            turns?: Array<{ role: 'user' | 'assistant'; text: string; createdAt?: string }>;
          };
          if (Array.isArray(parsed.turns)) existing = parsed.turns;
        }
      } catch {
        existing = [];
      }

      const nowIso = new Date().toISOString();
      const merged = [
        ...existing,
        ...turns.map((t) => ({
          role: t.role,
          text: t.text.slice(0, 1200),
          createdAt: t.createdAt ?? nowIso,
        })),
      ].slice(-40);

      try {
        fs.writeFileSync(
          filePath,
          JSON.stringify({ sessionId: cleanId, updatedAt: nowIso, turns: merged }, null, 2),
          'utf8'
        );
      } catch {
        // Mantiene operación sin bloquear el chat
      }
    },

    listTitanSavedSessions(limit = 30) {
      const { sessionsDir } = getSubdirs();
      if (!fs.existsSync(sessionsDir)) return [];
      const results: Array<{
        sessionId: string;
        turns: Array<{ role: 'user' | 'assistant'; text: string; createdAt?: string }>;
      }> = [];
      try {
        const files = fs.readdirSync(sessionsDir).filter((f) => f.endsWith('.json')).slice(0, limit);
        for (const file of files) {
          try {
            const parsed = JSON.parse(
              fs.readFileSync(path.join(sessionsDir, file), 'utf8')
            ) as {
              sessionId?: string;
              turns?: Array<{ role: 'user' | 'assistant'; text: string; createdAt?: string }>;
            };
            if (parsed && Array.isArray(parsed.turns) && parsed.turns.length > 0) {
              results.push({
                sessionId: parsed.sessionId || file.replace(/\.json$/, ''),
                turns: parsed.turns,
              });
            }
          } catch {
            // Omite archivo corrupto
          }
        }
      } catch {
        return results;
      }
      return results;
    },
  };
}

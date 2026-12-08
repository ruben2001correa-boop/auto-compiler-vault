import type { PersistentState } from './types';

export const BACKUP_SLOT_1_SUFFIX = '_backup_v1';
export const BACKUP_SLOT_2_SUFFIX = '_backup_v2';
const BACKUP_ROTATE_INTERVAL_MS = 30_000;

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const lastBackupRotateAt = new Map<string, number>();

export function finiteNum(raw: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function finiteInt(raw: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  return Math.round(finiteNum(raw, fallback, min, max));
}

export function isPlainRecord(val: unknown): val is Record<string, unknown> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

export function stripUnsafeObjectKeys<T>(input: T, depth = 0): T {
  if (depth > 14 || input === null || typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => stripUnsafeObjectKeys(item, depth + 1)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(input as Record<string, unknown>)) {
    if (UNSAFE_KEYS.has(key)) continue;
    out[key] = stripUnsafeObjectKeys((input as Record<string, unknown>)[key], depth + 1);
  }
  return out as T;
}

export function fnv1aHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export interface SaveBackupMeta {
  slot: 'primary' | 'backup_1' | 'backup_2';
  savedAt: number;
  dayCount: number;
  level: number;
  oro: number;
  raftLevel: number;
}

export interface SaveLoadResolution {
  rawObj: Record<string, unknown> | null;
  source: 'primary' | 'backup_1' | 'backup_2' | 'fresh';
  recoveredFromCorruption: boolean;
}

function parseValidatedSaveRecord(rawJson: string | null): Record<string, unknown> | null {
  if (!rawJson) return null;
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!isPlainRecord(parsed)) return null;
    const cleaned = stripUnsafeObjectKeys(parsed);
    const hasCore =
      typeof cleaned.hp === 'number' ||
      typeof cleaned.level === 'number' ||
      typeof cleaned.dayCount === 'number' ||
      isPlainRecord(cleaned.resources);
    return hasCore ? cleaned : null;
  } catch {
    return null;
  }
}

function wrapSnapshotEnvelope(stateJson: string, savedAt = Date.now()): string {
  return JSON.stringify({
    savedAt,
    checksum: fnv1aHash(stateJson),
    stateJson,
  });
}

function extractSnapshotEnvelope(raw: string | null): { stateObj: Record<string, unknown>; savedAt: number } | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed)) return null;
    if (typeof parsed.stateJson === 'string') {
      if (typeof parsed.checksum === 'string' && fnv1aHash(parsed.stateJson) !== parsed.checksum) {
        return null;
      }
      const stateObj = parseValidatedSaveRecord(parsed.stateJson);
      if (!stateObj) return null;
      return {
        stateObj,
        savedAt: finiteNum(parsed.savedAt, Date.now(), 0),
      };
    }
    const direct = parseValidatedSaveRecord(raw);
    if (!direct) return null;
    return { stateObj: direct, savedAt: Date.now() };
  } catch {
    return null;
  }
}

export function readSaveWithBackupFallback(primaryKey: string): SaveLoadResolution {
  try {
    const primaryRaw = localStorage.getItem(primaryKey);
    const primaryParsed = parseValidatedSaveRecord(primaryRaw);
    if (primaryParsed) {
      return { rawObj: primaryParsed, source: 'primary', recoveredFromCorruption: false };
    }
    const primaryWasCorrupt = Boolean(primaryRaw && primaryRaw.trim().length > 0);

    const b1 = extractSnapshotEnvelope(localStorage.getItem(`${primaryKey}${BACKUP_SLOT_1_SUFFIX}`));
    if (b1) {
      return {
        rawObj: b1.stateObj,
        source: 'backup_1',
        recoveredFromCorruption: primaryWasCorrupt,
      };
    }

    const b2 = extractSnapshotEnvelope(localStorage.getItem(`${primaryKey}${BACKUP_SLOT_2_SUFFIX}`));
    if (b2) {
      return {
        rawObj: b2.stateObj,
        source: 'backup_2',
        recoveredFromCorruption: primaryWasCorrupt,
      };
    }

    return { rawObj: null, source: 'fresh', recoveredFromCorruption: primaryWasCorrupt };
  } catch {
    return { rawObj: null, source: 'fresh', recoveredFromCorruption: false };
  }
}

export function writeRollingBackup(primaryKey: string, serializedState: string, forceRotate = false): void {
  try {
    if (!parseValidatedSaveRecord(serializedState)) return;
    const now = Date.now();
    const b1Key = `${primaryKey}${BACKUP_SLOT_1_SUFFIX}`;
    const b2Key = `${primaryKey}${BACKUP_SLOT_2_SUFFIX}`;
    const lastRot = lastBackupRotateAt.get(primaryKey) || 0;

    if (forceRotate || now - lastRot >= BACKUP_ROTATE_INTERVAL_MS) {
      const prevB1 = localStorage.getItem(b1Key);
      if (prevB1 && extractSnapshotEnvelope(prevB1)) {
        localStorage.setItem(b2Key, prevB1);
      }
      localStorage.setItem(b1Key, wrapSnapshotEnvelope(serializedState, now));
      lastBackupRotateAt.set(primaryKey, now);
    } else if (!localStorage.getItem(b1Key)) {
      localStorage.setItem(b1Key, wrapSnapshotEnvelope(serializedState, now));
      lastBackupRotateAt.set(primaryKey, now);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function clearBackupSnapshots(primaryKey: string): void {
  try {
    localStorage.removeItem(`${primaryKey}${BACKUP_SLOT_1_SUFFIX}`);
    localStorage.removeItem(`${primaryKey}${BACKUP_SLOT_2_SUFFIX}`);
    lastBackupRotateAt.delete(primaryKey);
  } catch {
    // Ignore
  }
}

export function getSaveBackupMetadataList(primaryKey: string): SaveBackupMeta[] {
  const result: SaveBackupMeta[] = [];
  const toMeta = (slot: SaveBackupMeta['slot'], obj: Record<string, unknown>, savedAt: number): SaveBackupMeta => {
    const res = isPlainRecord(obj.resources) ? obj.resources : {};
    const raft = isPlainRecord(obj.raft) ? obj.raft : {};
    return {
      slot,
      savedAt,
      dayCount: finiteInt(obj.dayCount, 1, 1, 99999),
      level: finiteInt(obj.level, 1, 1, 999),
      oro: finiteInt(res.oro, 0, 0, 999999),
      raftLevel: finiteInt(raft.level, 1, 1, 20),
    };
  };

  try {
    const pObj = parseValidatedSaveRecord(localStorage.getItem(primaryKey));
    if (pObj) result.push(toMeta('primary', pObj, Date.now()));
    const b1 = extractSnapshotEnvelope(localStorage.getItem(`${primaryKey}${BACKUP_SLOT_1_SUFFIX}`));
    if (b1) result.push(toMeta('backup_1', b1.stateObj, b1.savedAt));
    const b2 = extractSnapshotEnvelope(localStorage.getItem(`${primaryKey}${BACKUP_SLOT_2_SUFFIX}`));
    if (b2) result.push(toMeta('backup_2', b2.stateObj, b2.savedAt));
  } catch {
    // Ignore storage read errors
  }
  return result;
}

export function restoreBackupSlot(primaryKey: string, slot: 'backup_1' | 'backup_2'): Record<string, unknown> | null {
  try {
    const suffix = slot === 'backup_1' ? BACKUP_SLOT_1_SUFFIX : BACKUP_SLOT_2_SUFFIX;
    const snap = extractSnapshotEnvelope(localStorage.getItem(`${primaryKey}${suffix}`));
    if (!snap) return null;
    const serialized = JSON.stringify(snap.stateObj);
    localStorage.setItem(primaryKey, serialized);
    return snap.stateObj;
  } catch {
    return null;
  }
}

export function exportSaveToJsonString(state: PersistentState, roomId: string | null): string {
  const safeState = stripUnsafeObjectKeys(state);
  const stateJson = JSON.stringify(safeState);
  return JSON.stringify(
    {
      app: 'One Pice',
      schemaVersion: 1,
      roomId: roomId || null,
      exportedAt: Date.now(),
      checksum: fnv1aHash(stateJson),
      state: safeState,
    },
    null,
    2
  );
}

export function parseImportedSaveJson(rawText: string): {
  ok: true;
  stateObj: Record<string, unknown>;
  roomId: string | null;
} | {
  ok: false;
  error: string;
} {
  if (!rawText || rawText.length > 2_000_000) {
    return { ok: false, error: 'Archivo vacío o demasiado pesado.' };
  }
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!isPlainRecord(parsed)) {
      return { ok: false, error: 'El archivo JSON no contiene un objeto de partida válido.' };
    }
    const clean = stripUnsafeObjectKeys(parsed);
    if (isPlainRecord(clean.state)) {
      const stateStr = JSON.stringify(clean.state);
      if (typeof clean.checksum === 'string' && fnv1aHash(stateStr) !== clean.checksum) {
        return { ok: false, error: 'El respaldo está dañado o fue alterado (checksum inválido).' };
      }
      const validated = parseValidatedSaveRecord(stateStr);
      if (!validated) {
        return { ok: false, error: 'La estructura de la partida importada está incompleta.' };
      }
      return {
        ok: true,
        stateObj: validated,
        roomId: typeof clean.roomId === 'string' ? clean.roomId.slice(0, 32) : null,
      };
    }
    const direct = parseValidatedSaveRecord(JSON.stringify(clean));
    if (!direct) {
      return { ok: false, error: 'Formato de respaldo no reconocido.' };
    }
    return { ok: true, stateObj: direct, roomId: null };
  } catch {
    return { ok: false, error: 'El archivo no es un JSON válido.' };
  }
}

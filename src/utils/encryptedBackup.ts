/**
 * Ruta Cobro — Respaldo Diario Automático y Exportación Cifrada (.rcbak)
 * AES-256-GCM + PBKDF2-SHA256 con aislamiento estricto por ownerPhone
 * © Marea Mutante Studio — Dirigido por Rubén Correa | Ruta Cobro
 */
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import {
  AccountEntity,
  AccountRole,
  DisplaySettings,
  RutaCobroDb,
} from '../types/models';
import {
  cleanColombianPhone,
  isValidColombianMobile,
  sanitizePlainText,
} from '../services/workerApi';
import {
  portfolioDailyRcbakMetaKey,
  redactCredentialsForExport,
  resolveAccountRole,
  sanitizeImportedObject,
} from './authSecurity';

export const RCBAK_FORMAT = 'RUTACOBRO_RCBAK';
export const RCBAK_VERSION = 1;
const RCBAK_PBKDF2_ITERATIONS = 120_000;
const IDB_NAME = 'rutacobro_rcbak_store_v1';
const IDB_STORE = 'daily_backups';
const MAX_STORED_DAYS_PER_ACCOUNT = 10;

export interface EncryptedRcbakEnvelope {
  format: typeof RCBAK_FORMAT;
  version: number;
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  ownerPhone: string;
  createdDate: string; // YYYY-MM-DD
  createdAt: string; // ISO
  salt: string; // base64
  iv: string; // base64
  ciphertext: string; // base64
}

export interface DecryptedRcbakPayload {
  app: 'RutaCobro';
  version: number;
  ownerPhone: string;
  createdDate: string;
  exportedAt: string;
  settings?: Partial<DisplaySettings>;
  db: Partial<RutaCobroDb>;
}

export interface DailyRcbakMeta {
  ownerPhone: string;
  lastDate: string; // YYYY-MM-DD
  fileName: string;
  savedAt: string; // ISO
  sizeBytes: number;
  storageBackend: 'android_internal' | 'capacitor' | 'indexeddb' | 'local';
}

export interface StoredRcbakEntry {
  key: string;
  ownerPhone: string;
  dateStr: string;
  fileName: string;
  savedAt: string;
  sizeBytes: number;
  content?: string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function buildOwnerPassphrase(cleanOwnerPhone: string): string {
  return `RutaCobro::${cleanOwnerPhone}::MareaMutante::RCBAK-V1`;
}

function buildAadBytes(cleanOwnerPhone: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`RUTACOBRO_RCBAK_V1:${cleanOwnerPhone}`) as Uint8Array<ArrayBuffer>;
}

function assertWebCryptoAvailable(): SubtleCrypto {
  if (
    typeof crypto === 'undefined' ||
    !crypto.subtle ||
    typeof crypto.subtle.importKey !== 'function' ||
    typeof crypto.subtle.encrypt !== 'function' ||
    typeof crypto.subtle.decrypt !== 'function'
  ) {
    throw new Error(
      'WebCrypto AES-GCM/PBKDF2 no está disponible en este entorno.'
    );
  }
  return crypto.subtle;
}

async function deriveAesGcmKey(
  cleanOwnerPhone: string,
  saltBytes: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  const subtle = assertWebCryptoAvailable();
  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(buildOwnerPassphrase(cleanOwnerPhone)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    [usage]
  );
}

export async function encryptPortfolioRcbak(params: {
  ownerPhone: string;
  createdDate: string;
  db: RutaCobroDb;
  settings: DisplaySettings;
}): Promise<{
  envelope: EncryptedRcbakEnvelope;
  serializedJson: string;
  fileName: string;
}> {
  const cleanOwner = cleanColombianPhone(params.ownerPhone);
  if (!isValidColombianMobile(cleanOwner)) {
    throw new Error('Teléfono titular inválido para generar respaldo .rcbak.');
  }
  const subtle = assertWebCryptoAvailable();

  const createdDate =
    sanitizePlainText(params.createdDate, 10) ||
    new Date().toISOString().slice(0, 10);
  const createdAt = new Date().toISOString();

  const cleanDb: RutaCobroDb = {
    ...params.db,
    accounts: redactCredentialsForExport(params.db.accounts || []),
  };
  const cleanSettings: DisplaySettings = {
    ...params.settings,
    pinCode: '',
  };

  const innerPayload: DecryptedRcbakPayload = {
    app: 'RutaCobro',
    version: RCBAK_VERSION,
    ownerPhone: cleanOwner,
    createdDate,
    exportedAt: createdAt,
    settings: cleanSettings,
    db: cleanDb,
  };

  const salt = new Uint8Array(16) as Uint8Array<ArrayBuffer>;
  const iv = new Uint8Array(12) as Uint8Array<ArrayBuffer>;
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const aesKey = await deriveAesGcmKey(
    cleanOwner,
    salt,
    RCBAK_PBKDF2_ITERATIONS,
    'encrypt'
  );
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(innerPayload));
  const encryptedBuf = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: buildAadBytes(cleanOwner),
    },
    aesKey,
    plaintextBytes
  );

  const envelope: EncryptedRcbakEnvelope = {
    format: RCBAK_FORMAT,
    version: RCBAK_VERSION,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: RCBAK_PBKDF2_ITERATIONS,
    ownerPhone: cleanOwner,
    createdDate,
    createdAt,
    salt: uint8ToBase64(salt),
    iv: uint8ToBase64(iv),
    ciphertext: uint8ToBase64(new Uint8Array(encryptedBuf)),
  };

  const serializedJson = JSON.stringify(envelope, null, 2);
  const fileName = `rutacobro_${cleanOwner}_${createdDate}.rcbak`;

  return { envelope, serializedJson, fileName };
}

export function resolveAuthorizedOwnerForAccount(params: {
  sessionOwnerPhone: string;
  activeRole: AccountRole;
  activeAccount?: AccountEntity | null;
}): { ok: boolean; ownerPhone: string; error?: string } {
  const sessionOwner = cleanColombianPhone(params.sessionOwnerPhone);
  if (!isValidColombianMobile(sessionOwner)) {
    return {
      ok: false,
      ownerPhone: '',
      error: 'No hay una sesión activa con teléfono titular válido.',
    };
  }

  if (params.activeRole === 'TITULAR') {
    return { ok: true, ownerPhone: sessionOwner };
  }

  // Collector must be active and explicitly assigned to this titular ownerPhone
  const acc = params.activeAccount;
  if (!acc || acc.isActive === false || resolveAccountRole(acc) !== 'COBRADOR') {
    return {
      ok: false,
      ownerPhone: '',
      error: 'Tu perfil de cobrador no está habilitado para leer respaldos.',
    };
  }
  const accOwner = cleanColombianPhone(acc.ownerPhone || sessionOwner);
  if (!isValidColombianMobile(accOwner) || accOwner !== sessionOwner) {
    return {
      ok: false,
      ownerPhone: '',
      error:
        'El cobrador actual no coincide con el titular autorizado de esta cartera.',
    };
  }

  return { ok: true, ownerPhone: accOwner };
}

export async function decryptAndValidateRcbak(params: {
  rawText: string;
  sessionOwnerPhone: string;
  activeRole: AccountRole;
  activeAccount?: AccountEntity | null;
}): Promise<
  | { ok: true; payload: DecryptedRcbakPayload; envelope: EncryptedRcbakEnvelope }
  | { ok: false; error: string }
> {
  const authCheck = resolveAuthorizedOwnerForAccount({
    sessionOwnerPhone: params.sessionOwnerPhone,
    activeRole: params.activeRole,
    activeAccount: params.activeAccount,
  });
  if (!authCheck.ok) {
    return { ok: false, error: authCheck.error || 'Cuenta no autorizada.' };
  }
  const authorizedOwner = authCheck.ownerPhone;

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(String(params.rawText || '').trim());
  } catch {
    return {
      ok: false,
      error: 'El archivo .rcbak no tiene un formato válido o está dañado.',
    };
  }

  const envelope = sanitizeImportedObject(
    parsedRaw
  ) as Partial<EncryptedRcbakEnvelope>;

  if (
    !envelope ||
    envelope.format !== RCBAK_FORMAT ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.ciphertext
  ) {
    return {
      ok: false,
      error:
        'El archivo seleccionado no es un respaldo cifrado válido (.rcbak) de Ruta Cobro.',
    };
  }

  const fileOwnerPhone = cleanColombianPhone(envelope.ownerPhone || '');
  if (!isValidColombianMobile(fileOwnerPhone)) {
    return {
      ok: false,
      error: 'El archivo .rcbak no especifica un teléfono titular válido.',
    };
  }

  if (fileOwnerPhone !== authorizedOwner) {
    return {
      ok: false,
      error: `Acceso denegado: este respaldo cifrado pertenece al titular ${fileOwnerPhone} y no puede abrirse en la cuenta actual (${authorizedOwner}).`,
    };
  }

  try {
    const subtle = assertWebCryptoAvailable();
    const saltBytes = base64ToUint8(envelope.salt) as Uint8Array<ArrayBuffer>;
    const ivBytes = base64ToUint8(envelope.iv) as Uint8Array<ArrayBuffer>;
    const cipherBytes = base64ToUint8(envelope.ciphertext) as Uint8Array<ArrayBuffer>;
    const iterations =
      Number(envelope.iterations) >= 10000
        ? Math.min(500_000, Number(envelope.iterations))
        : RCBAK_PBKDF2_ITERATIONS;

    if (ivBytes.length < 12 || saltBytes.length < 8 || cipherBytes.length < 16) {
      return {
        ok: false,
        error: 'El encabezado criptográfico del archivo .rcbak está incompleto o alterado.',
      };
    }

    const aesKey = await deriveAesGcmKey(
      authorizedOwner,
      saltBytes,
      iterations,
      'decrypt'
    );

    const decryptedBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: ivBytes,
        additionalData: buildAadBytes(authorizedOwner),
      },
      aesKey,
      cipherBytes
    );

    const decodedJson = new TextDecoder().decode(decryptedBuffer);
    const inner = sanitizeImportedObject(
      JSON.parse(decodedJson)
    ) as Partial<DecryptedRcbakPayload>;

    if (
      !inner ||
      inner.app !== 'RutaCobro' ||
      cleanColombianPhone(inner.ownerPhone || '') !== authorizedOwner ||
      !inner.db ||
      !Array.isArray(inner.db.clients) ||
      !Array.isArray(inner.db.loans) ||
      !Array.isArray(inner.db.accounts)
    ) {
      return {
        ok: false,
        error:
          'El contenido descifrado del archivo .rcbak es inválido o no pertenece a esta cuenta.',
      };
    }

    return {
      ok: true,
      envelope: envelope as EncryptedRcbakEnvelope,
      payload: inner as DecryptedRcbakPayload,
    };
  } catch {
    return {
      ok: false,
      error:
        'No se pudo descifrar el archivo .rcbak: fue alterado, está corrupto o pertenece a otra cuenta.',
    };
  }
}

// IndexedDB helper for storing daily .rcbak backups safely without localStorage 5MB overflow
function openRcbakDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          const store = db.createObjectStore(IDB_STORE, { keyPath: 'key' });
          store.createIndex('ownerPhone', 'ownerPhone', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putIdbBackup(entry: StoredRcbakEntry): Promise<boolean> {
  const idb = await openRcbakDb();
  if (!idb) return false;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(entry);

      // Prune older entries beyond MAX_STORED_DAYS_PER_ACCOUNT for this ownerPhone
      const index = store.index('ownerPhone');
      const req = index.getAll(entry.ownerPhone);
      req.onsuccess = () => {
        const rows = (req.result as StoredRcbakEntry[] | undefined) || [];
        const sorted = rows
          .slice()
          .sort((a, b) => b.dateStr.localeCompare(a.dateStr));
        for (const stale of sorted.slice(MAX_STORED_DAYS_PER_ACCOUNT)) {
          store.delete(stale.key);
        }
      };
      tx.oncomplete = () => {
        idb.close();
        resolve(true);
      };
      tx.onerror = () => {
        idb.close();
        resolve(false);
      };
    } catch {
      idb.close();
      resolve(false);
    }
  });
}

export async function listStoredRcbakBackups(
  ownerPhone: string
): Promise<StoredRcbakEntry[]> {
  const cleanOwner = cleanColombianPhone(ownerPhone);
  if (!isValidColombianMobile(cleanOwner)) return [];

  const byFileName = new Map<string, StoredRcbakEntry>();

  // 1. IndexedDB entries
  const idb = await openRcbakDb();
  if (idb) {
    await new Promise<void>((resolve) => {
      try {
        const tx = idb.transaction(IDB_STORE, 'readonly');
        const index = tx.objectStore(IDB_STORE).index('ownerPhone');
        const req = index.getAll(cleanOwner);
        req.onsuccess = () => {
          const rows = (req.result as StoredRcbakEntry[] | undefined) || [];
          for (const row of rows) {
            byFileName.set(row.fileName, row);
          }
          resolve();
        };
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    idb.close();
  }

  // 2. Android internal filesDir entries (if running inside APK WebView)
  const w = window as unknown as {
    AndroidFileBridge?: {
      listInternalBackupFiles?: (phone: string) => string;
    };
  };
  if (w.AndroidFileBridge?.listInternalBackupFiles) {
    try {
      const rawJson = w.AndroidFileBridge.listInternalBackupFiles(cleanOwner);
      const parsed = JSON.parse(rawJson || '[]') as Array<{
        name: string;
        size: number;
        modifiedAt: number;
      }>;
      for (const f of parsed) {
        if (!f.name || byFileName.has(f.name)) continue;
        const dateMatch = f.name.match(/_(\d{4}-\d{2}-\d{2})\.rcbak$/);
        byFileName.set(f.name, {
          key: `${cleanOwner}_${dateMatch?.[1] || f.name}`,
          ownerPhone: cleanOwner,
          dateStr: dateMatch?.[1] || '',
          fileName: f.name,
          savedAt: new Date(f.modifiedAt || Date.now()).toISOString(),
          sizeBytes: f.size || 0,
        });
      }
    } catch {
      // ignore
    }
  }

  return Array.from(byFileName.values()).sort((a, b) =>
    b.dateStr.localeCompare(a.dateStr)
  );
}

export async function readStoredRcbakBackup(
  ownerPhone: string,
  fileName: string
): Promise<string | null> {
  const cleanOwner = cleanColombianPhone(ownerPhone);
  if (!isValidColombianMobile(cleanOwner) || !fileName) return null;

  // 1. Try Android internal storage
  const w = window as unknown as {
    AndroidFileBridge?: {
      readInternalBackupFile?: (filename: string) => string;
    };
  };
  if (w.AndroidFileBridge?.readInternalBackupFile) {
    try {
      const content = w.AndroidFileBridge.readInternalBackupFile(fileName);
      if (content && content.trim()) return content;
    } catch {
      // continue to Capacitor / IndexedDB
    }
  }

  // 2. Try Capacitor Data directory
  if (
    Capacitor.isNativePlatform() &&
    Capacitor.isPluginAvailable('Filesystem')
  ) {
    try {
      const res = await Filesystem.readFile({
        path: `backups/${cleanOwner}/${fileName}`,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
      });
      if (typeof res.data === 'string' && res.data.trim()) {
        return res.data;
      }
    } catch {
      // continue to IndexedDB
    }
  }

  // 3. IndexedDB
  const rows = await listStoredRcbakBackups(cleanOwner);
  const found = rows.find((r) => r.fileName === fileName);
  return found?.content || null;
}

export function getDailyRcbakMeta(ownerPhone: string): DailyRcbakMeta | null {
  if (typeof window === 'undefined') return null;
  const cleanOwner = cleanColombianPhone(ownerPhone);
  if (!isValidColombianMobile(cleanOwner)) return null;
  try {
    const raw = localStorage.getItem(portfolioDailyRcbakMetaKey(cleanOwner));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyRcbakMeta>;
    if (
      !parsed ||
      cleanColombianPhone(parsed.ownerPhone || '') !== cleanOwner ||
      !parsed.lastDate ||
      !parsed.fileName
    ) {
      return null;
    }
    return parsed as DailyRcbakMeta;
  } catch {
    return null;
  }
}

export async function saveDailyEncryptedBackupToAppStorage(params: {
  ownerPhone: string;
  dateStr: string;
  fileName: string;
  serializedJson: string;
}): Promise<DailyRcbakMeta> {
  const cleanOwner = cleanColombianPhone(params.ownerPhone);
  const sizeBytes = new Blob([params.serializedJson]).size;
  const savedAt = new Date().toISOString();
  let storageBackend: DailyRcbakMeta['storageBackend'] = 'local';

  // 1. IndexedDB persistence (primary cross-platform store)
  const idbSaved = await putIdbBackup({
    key: `${cleanOwner}_${params.dateStr}`,
    ownerPhone: cleanOwner,
    dateStr: params.dateStr,
    fileName: params.fileName,
    savedAt,
    sizeBytes,
    content: params.serializedJson,
  });
  if (idbSaved) {
    storageBackend = 'indexeddb';
  }

  // 2. Capacitor native internal Directory.Data
  if (
    Capacitor.isNativePlatform() &&
    Capacitor.isPluginAvailable('Filesystem')
  ) {
    try {
      await Filesystem.writeFile({
        path: `backups/${cleanOwner}/${params.fileName}`,
        data: params.serializedJson,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      storageBackend = 'capacitor';
    } catch {
      // keep indexeddb result
    }
  }

  // 3. Android APK WebView private filesDir/rcbak
  const w = window as unknown as {
    AndroidFileBridge?: {
      writeInternalBackupFile?: (filename: string, content: string) => boolean;
    };
  };
  if (w.AndroidFileBridge?.writeInternalBackupFile) {
    try {
      const ok = w.AndroidFileBridge.writeInternalBackupFile(
        params.fileName,
        params.serializedJson
      );
      if (ok) {
        storageBackend = 'android_internal';
      }
    } catch {
      // ignore
    }
  }

  const meta: DailyRcbakMeta = {
    ownerPhone: cleanOwner,
    lastDate: params.dateStr,
    fileName: params.fileName,
    savedAt,
    sizeBytes,
    storageBackend,
  };

  try {
    localStorage.setItem(
      portfolioDailyRcbakMetaKey(cleanOwner),
      JSON.stringify(meta)
    );
  } catch {
    // ignore quota errors
  }

  return meta;
}

export async function deleteStoredRcbakBackups(
  ownerPhone?: string
): Promise<void> {
  const cleanOwner = ownerPhone ? cleanColombianPhone(ownerPhone) : '';
  const hasSpecificOwner = isValidColombianMobile(cleanOwner);

  // 1. IndexedDB cleanup
  const idb = await openRcbakDb();
  if (idb) {
    await new Promise<void>((resolve) => {
      try {
        const tx = idb.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        if (hasSpecificOwner) {
          const index = store.index('ownerPhone');
          const req = index.getAllKeys(cleanOwner);
          req.onsuccess = () => {
            const keys = (req.result as IDBValidKey[] | undefined) || [];
            for (const k of keys) {
              store.delete(k);
            }
          };
        } else {
          store.clear();
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    idb.close();
  }

  // 2. Capacitor Data directory cleanup
  if (
    Capacitor.isNativePlatform() &&
    Capacitor.isPluginAvailable('Filesystem')
  ) {
    try {
      await Filesystem.rmdir({
        path: hasSpecificOwner ? `backups/${cleanOwner}` : 'backups',
        directory: Directory.Data,
        recursive: true,
      });
    } catch {
      // ignore if directory does not exist
    }
  }

  // 3. Android internal filesDir/rcbak cleanup
  const w = window as unknown as {
    AndroidFileBridge?: {
      clearInternalBackupFiles?: (ownerPhone: string) => boolean;
    };
  };
  if (w.AndroidFileBridge?.clearInternalBackupFiles) {
    try {
      w.AndroidFileBridge.clearInternalBackupFiles(
        hasSpecificOwner ? cleanOwner : ''
      );
    } catch {
      // ignore
    }
  }

  // 4. Meta key cleanup
  try {
    if (hasSpecificOwner) {
      localStorage.removeItem(portfolioDailyRcbakMetaKey(cleanOwner));
    } else if (typeof localStorage !== 'undefined') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('rutacobro_daily_rcbak_meta_')) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
}


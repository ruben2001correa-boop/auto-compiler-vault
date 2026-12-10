import { Capacitor, type PermissionState } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { formatBytesReadable, readBlobSliceAsArrayBuffer, yieldToUiFrame } from './chunkedZip';

export type SaveRuntimeEnvironment =
  | 'android-capacitor'
  | 'desktop-electron'
  | 'desktop-nwjs'
  | 'web-browser';

export type SaveDeliveryMethod =
  | 'capacitor-external-download'
  | 'capacitor-documents'
  | 'capacitor-external-files'
  | 'capacitor-cache-share'
  | 'electron-native-dialog'
  | 'nwjs-native-save'
  | 'web-save-picker'
  | 'web-blob-download'
  | 'none';

export type SaveRecordStatus = 'saved' | 'retrying' | 'failed' | 'cancelled';

export interface SavedFileRecord {
  id: string;
  status: SaveRecordStatus;
  runtime: SaveRuntimeEnvironment;
  method: SaveDeliveryMethod;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  savedPathLabel: string;
  nativeUri?: string | null;
  nativePath?: string | null;
  nativeDirectory?: Directory | null;
  nativeRelativePath?: string | null;
  manualDownloadUrl?: string | null;
  permissionState?: PermissionState | 'scoped-android' | 'not-required' | 'unknown' | null;
  shareSupported: boolean;
  revealSupported: boolean;
  sharedAutomatically?: boolean;
  savedAt: string;
  blob: Blob;
  subfolder?: string;
  warningNote?: string | null;
  errorMessage?: string | null;
  attemptsCount?: number;
}

export interface SaveCompiledFileOptions {
  blob: Blob;
  fileName: string;
  mimeType?: string;
  dialogTitle?: string;
  subfolder?: string;
  preferShareOnAndroid?: boolean;
  suppressUiCallback?: boolean;
  allowWebSavePicker?: boolean;
  onProgress?: (info: { percent: number; message: string }) => void;
}

interface SavePickerAcceptType {
  description?: string;
  accept: Record<string, string[]>;
}

interface FileSystemWritableStreamLike {
  write: (data: Blob | BufferSource | string) => Promise<void>;
  close: () => Promise<void>;
  abort?: () => Promise<void>;
}

interface FileSystemFileHandleLike {
  createWritable: () => Promise<FileSystemWritableStreamLike>;
}

type WindowWithSavePicker = Window & {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: SavePickerAcceptType[];
  }) => Promise<FileSystemFileHandleLike>;
  nw?: {
    require?: (mod: string) => unknown;
  };
};

// Divisible entre 3 (1.5 MB) para evitar padding "=" intermedio al concatenar fragmentos Base64
const CAPACITOR_BASE64_CHUNK_BYTES = 1_572_864;
const ELECTRON_IPC_CHUNK_BYTES = 2 * 1024 * 1024;
// Ventana amplia (15 minutos) para evitar revocar blob: antes de que concluya una descarga lenta o reintento manual
const WEB_BLOB_REVOKE_DELAY_MS = 15 * 60_000;
const DOM_ANCHOR_CLEANUP_DELAY_MS = 1_500;

interface ManagedBlobEntry {
  url: string;
  timerId: number | null;
}

const managedBlobUrls = new Map<string, ManagedBlobEntry>();
let pageHideCleanupRegistered = false;

type SavedFileListener = (record: SavedFileRecord) => void;
const listeners = new Set<SavedFileListener>();

export function subscribeSavedFiles(listener: SavedFileListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifySavedFileListeners(record: SavedFileRecord): void {
  if (record.status === 'cancelled') return;
  for (const listener of listeners) {
    try {
      listener(record);
    } catch {
      // Ignore UI subscriber errors
    }
  }
}

function registerPageHideBlobCleanup(): void {
  if (pageHideCleanupRegistered || typeof window === 'undefined') return;
  pageHideCleanupRegistered = true;
  window.addEventListener('pagehide', () => {
    for (const [key, entry] of managedBlobUrls.entries()) {
      if (entry.timerId !== null) {
        window.clearTimeout(entry.timerId);
      }
      try {
        URL.revokeObjectURL(entry.url);
      } catch {
        // Ignore revoke errors during page unload
      }
      managedBlobUrls.delete(key);
    }
  });
}

function normalizeBlobForSave(blob: Blob, mimeType: string): Blob {
  if (blob.type && blob.type === mimeType) {
    return blob;
  }
  return new Blob([blob], { type: mimeType });
}

export function ensureManagedBlobUrl(
  blob: Blob,
  mimeType: string,
  cacheKey?: string
): string | null {
  if (typeof window === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return null;
  }
  registerPageHideBlobCleanup();

  const resolvedKey =
    cacheKey ||
    `blob_${blob.size}_${mimeType}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const existing = managedBlobUrls.get(resolvedKey);
  if (existing) {
    if (existing.timerId !== null) {
      window.clearTimeout(existing.timerId);
    }
    existing.timerId = window.setTimeout(() => {
      releaseManagedBlobUrl(resolvedKey);
    }, WEB_BLOB_REVOKE_DELAY_MS);
    return existing.url;
  }

  try {
    const normalizedBlob = normalizeBlobForSave(blob, mimeType);
    const objectUrl = URL.createObjectURL(normalizedBlob);
    const timerId = window.setTimeout(() => {
      releaseManagedBlobUrl(resolvedKey);
    }, WEB_BLOB_REVOKE_DELAY_MS);
    managedBlobUrls.set(resolvedKey, { url: objectUrl, timerId });
    return objectUrl;
  } catch {
    return null;
  }
}

export function releaseManagedBlobUrl(cacheKeyOrUrl: string | null | undefined): void {
  if (!cacheKeyOrUrl || typeof window === 'undefined') return;
  for (const [key, entry] of managedBlobUrls.entries()) {
    if (key === cacheKeyOrUrl || entry.url === cacheKeyOrUrl) {
      if (entry.timerId !== null) {
        window.clearTimeout(entry.timerId);
      }
      try {
        URL.revokeObjectURL(entry.url);
      } catch {
        // Ignore already revoked URL
      }
      managedBlobUrls.delete(key);
    }
  }
}

export function sanitizeDownloadFileName(rawName: string): string {
  const base = String(rawName || 'archivo-compilado.bin')
    .split(/[/\\]/)
    .pop()!
    .replace(/[\0<>:"|?*\x00-\x1f]+/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return base || 'archivo-compilado.bin';
}

export function inferMimeTypeFromFileName(fileName: string, explicitMime?: string): string {
  if (explicitMime && explicitMime.trim()) {
    return explicitMime.trim();
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.apk')) return 'application/vnd.android.package-archive';
  if (lower.endsWith('.exe')) return 'application/vnd.microsoft.portable-executable';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.bat') || lower.endsWith('.ps1') || lower.endsWith('.txt')) {
    return 'text/plain;charset=utf-8';
  }
  return 'application/octet-stream';
}

function buildDialogFilters(fileName: string): Array<{ name: string; extensions: string[] }> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.apk')) {
    return [{ name: 'Instalador Android (.apk)', extensions: ['apk'] }];
  }
  if (lower.endsWith('.exe')) {
    return [{ name: 'Ejecutable Windows (.exe)', extensions: ['exe'] }];
  }
  if (lower.endsWith('.zip')) {
    return [{ name: 'Archivo ZIP (.zip)', extensions: ['zip'] }];
  }
  if (lower.endsWith('.json')) {
    return [{ name: 'Manifiesto JSON (.json)', extensions: ['json'] }];
  }
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < lower.length - 1) {
    const ext = lower.slice(dotIdx + 1);
    return [{ name: `Archivo .${ext}`, extensions: [ext] }];
  }
  return [{ name: 'Todos los archivos', extensions: ['*'] }];
}

function buildWebPickerTypes(
  fileName: string,
  mimeType: string
): SavePickerAcceptType[] | undefined {
  const lower = fileName.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx >= lower.length - 1) return undefined;
  const ext = lower.slice(dotIdx) as `.${string}`;
  const cleanMime = mimeType.split(';')[0] || 'application/octet-stream';
  return [
    {
      description: `Archivo ${ext.toUpperCase()}`,
      accept: {
        [cleanMime]: [ext],
      },
    },
  ];
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const SLICE = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += SLICE) {
    const chunk = bytes.subarray(i, Math.min(i + SLICE, bytes.length));
    parts.push(String.fromCharCode(...chunk));
  }
  return btoa(parts.join(''));
}

export function isAndroidWebViewBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android/i.test(ua);
}

export function detectSaveRuntimeEnvironment(): SaveRuntimeEnvironment {
  if (Capacitor.isNativePlatform()) {
    return 'android-capacitor';
  }
  if (typeof window !== 'undefined') {
    if (window.autoBuilderDesktop?.chooseSavePath) {
      return 'desktop-electron';
    }
    const win = window as WindowWithSavePicker;
    if (win.nw?.require) {
      return 'desktop-nwjs';
    }
  }
  return 'web-browser';
}

interface CapacitorPermissionOutcome {
  granted: boolean;
  state: PermissionState | 'scoped-android' | 'unknown';
  note?: string;
}

async function ensureCapacitorStoragePermissions(): Promise<CapacitorPermissionOutcome> {
  try {
    const initial = await Filesystem.checkPermissions();
    if (initial.publicStorage === 'granted') {
      return { granted: true, state: 'granted' };
    }

    const requested = await Filesystem.requestPermissions();
    if (requested.publicStorage === 'granted') {
      return { granted: true, state: 'granted' };
    }

    return {
      granted: false,
      state: requested.publicStorage || 'denied',
      note:
        'Permiso de almacenamiento público no concedido; se intentará guardar en Documentos o Caché segura para compartir/instalar.',
    };
  } catch {
    // Android 13+ o dispositivos sin permiso heredado WRITE_EXTERNAL_STORAGE funcionan con Documents / FileProvider
    return {
      granted: true,
      state: 'scoped-android',
      note: 'Almacenamiento con ámbito (Android 13+): se guardará en Documentos / Descargas accesibles o mediante Compartir.',
    };
  }
}

async function writeBlobChunkedToCapacitorDirectory(params: {
  blob: Blob;
  directory: Directory;
  path: string;
  onProgress?: SaveCompiledFileOptions['onProgress'];
}): Promise<string> {
  const { blob, directory, path, onProgress } = params;
  const totalBytes = Math.max(1, blob.size);

  if (blob.size === 0) {
    await Filesystem.writeFile({
      path,
      data: '',
      directory,
      recursive: true,
    });
  } else {
    let offset = 0;
    let chunkIndex = 0;
    while (offset < blob.size) {
      const end = Math.min(offset + CAPACITOR_BASE64_CHUNK_BYTES, blob.size);
      const slice = blob.slice(offset, end);
      const ab = await readBlobSliceAsArrayBuffer(slice);
      const base64 = uint8ArrayToBase64(new Uint8Array(ab));

      if (chunkIndex === 0) {
        await Filesystem.writeFile({
          path,
          data: base64,
          directory,
          recursive: true,
        });
      } else {
        await Filesystem.appendFile({
          path,
          data: base64,
          directory,
        });
      }

      offset = end;
      chunkIndex += 1;
      const percent = Math.min(98, Math.round((offset / totalBytes) * 100));
      onProgress?.({
        percent,
        message: `Guardando en dispositivo (${formatBytesReadable(offset)} / ${formatBytesReadable(totalBytes)})...`,
      });
      await yieldToUiFrame(4);
    }
  }

  // Verificar que el archivo existe físicamente y coincide con el tamaño esperado
  const stat = await Filesystem.stat({ directory, path });
  if (blob.size > 0 && stat.size > 0 && stat.size !== blob.size) {
    throw new Error(
      `Tamaño escrito incompleto (${stat.size} de ${blob.size} bytes).`
    );
  }

  const uriRes = await Filesystem.getUri({
    directory,
    path,
  });
  return uriRes.uri;
}

async function shareCapacitorUri(params: {
  fileName: string;
  uri: string;
  dialogTitle?: string;
}): Promise<void> {
  const text = `Archivo generado por AutoBuilder Studio (${params.fileName})`;
  const dialogTitle = params.dialogTitle || `Abrir, instalar o compartir ${params.fileName}`;
  try {
    await Share.share({
      title: params.fileName,
      text,
      url: params.uri,
      files: [params.uri],
      dialogTitle,
    });
  } catch {
    // Algunos proveedores Android aceptan únicamente `url` sin `files` o viceversa
    await Share.share({
      title: params.fileName,
      text,
      url: params.uri,
      dialogTitle,
    });
  }
}

async function saveViaCapacitorAndroid(
  options: SaveCompiledFileOptions,
  safeFileName: string,
  mimeType: string,
  recordId: string,
  attemptsCount: number
): Promise<SavedFileRecord> {
  const perm = await ensureCapacitorStoragePermissions();

  const subfolder =
    (options.subfolder || 'AutobuilderStudio')
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'AutobuilderStudio';

  const attempts: Array<{
    directory: Directory;
    path: string;
    method: SaveDeliveryMethod;
    label: string;
  }> = [
    {
      directory: Directory.ExternalStorage,
      path: `Download/${subfolder}/${safeFileName}`,
      method: 'capacitor-external-download',
      label: `Descargas/${subfolder}/${safeFileName}`,
    },
    {
      directory: Directory.Documents,
      path: `${subfolder}/${safeFileName}`,
      method: 'capacitor-documents',
      label: `Documentos/${subfolder}/${safeFileName}`,
    },
    {
      directory: Directory.External,
      path: `${subfolder}/${safeFileName}`,
      method: 'capacitor-external-files',
      label: `Almacenamiento de la app (${subfolder}/${safeFileName})`,
    },
    {
      directory: Directory.Cache,
      path: `${subfolder}/${safeFileName}`,
      method: 'capacitor-cache-share',
      label: `Caché segura (${safeFileName}) — usa Compartir/Instalar`,
    },
  ];

  let chosenUri = '';
  let chosenMethod: SaveDeliveryMethod = 'capacitor-documents';
  let chosenLabel = '';
  let chosenDirectory: Directory | null = null;
  let chosenRelativePath: string | null = null;
  let lastErr: unknown = null;

  for (const target of attempts) {
    // Reintento corto por carpeta antes de pasar al siguiente directorio de respaldo
    for (let writeTry = 0; writeTry < 2; writeTry += 1) {
      try {
        chosenUri = await writeBlobChunkedToCapacitorDirectory({
          blob: options.blob,
          directory: target.directory,
          path: target.path,
          onProgress: options.onProgress,
        });
        chosenMethod = target.method;
        chosenLabel = target.label;
        chosenDirectory = target.directory;
        chosenRelativePath = target.path;
        break;
      } catch (err) {
        lastErr = err;
        try {
          await Filesystem.deleteFile({
            directory: target.directory,
            path: target.path,
          });
        } catch {
          // Ignore cleanup failure
        }
        if (writeTry === 0) {
          await yieldToUiFrame(80);
        }
      }
    }
    if (chosenUri) break;
  }

  const fallbackBlobUrl = ensureManagedBlobUrl(options.blob, mimeType, recordId);

  if (!chosenUri) {
    const reason =
      lastErr instanceof Error
        ? lastErr.message
        : 'No se pudo escribir en almacenamiento Android.';
    return {
      id: recordId,
      status: 'failed',
      runtime: 'android-capacitor',
      method: 'none',
      fileName: safeFileName,
      mimeType,
      sizeBytes: options.blob.size,
      savedPathLabel: `Descargas/${subfolder}/${safeFileName} (sin permisos o espacio suficiente)`,
      nativeUri: null,
      nativePath: null,
      nativeDirectory: null,
      nativeRelativePath: null,
      manualDownloadUrl: fallbackBlobUrl,
      permissionState: perm.state,
      shareSupported: false,
      revealSupported: false,
      savedAt: new Date().toISOString(),
      blob: options.blob,
      subfolder,
      warningNote: perm.note || null,
      errorMessage: `No se pudo guardar "${safeFileName}" en Android: ${reason}`,
      attemptsCount,
    };
  }

  let sharedAutomatically = false;
  let warningNote: string | null = perm.note ?? null;
  if (options.preferShareOnAndroid !== false) {
    try {
      await shareCapacitorUri({
        fileName: safeFileName,
        uri: chosenUri,
        dialogTitle: options.dialogTitle,
      });
      sharedAutomatically = true;
    } catch {
      if (chosenMethod === 'capacitor-cache-share') {
        warningNote =
          'El archivo quedó guardado en caché segura; toca "Compartir / Instalar APK" para enviarlo a Descargas o abrir el instalador.';
      }
    }
  }

  options.onProgress?.({
    percent: 100,
    message: `Guardado en ${chosenLabel}`,
  });

  return {
    id: recordId,
    status: 'saved',
    runtime: 'android-capacitor',
    method: chosenMethod,
    fileName: safeFileName,
    mimeType,
    sizeBytes: options.blob.size,
    savedPathLabel: chosenLabel,
    nativeUri: chosenUri,
    nativePath: chosenLabel,
    nativeDirectory: chosenDirectory,
    nativeRelativePath: chosenRelativePath,
    manualDownloadUrl: fallbackBlobUrl,
    permissionState: perm.state,
    shareSupported: true,
    revealSupported: false,
    sharedAutomatically,
    savedAt: new Date().toISOString(),
    blob: options.blob,
    subfolder,
    warningNote,
    errorMessage: null,
    attemptsCount,
  };
}

async function saveViaElectronIpc(
  options: SaveCompiledFileOptions,
  safeFileName: string,
  mimeType: string,
  recordId: string,
  attemptsCount: number
): Promise<SavedFileRecord> {
  const bridge = window.autoBuilderDesktop;
  if (!bridge?.chooseSavePath || !bridge.writeSaveChunk || !bridge.finishSaveSession) {
    return saveViaWebBrowser(options, safeFileName, mimeType, recordId, attemptsCount);
  }

  const pick = await bridge.chooseSavePath({
    defaultFileName: safeFileName,
    title: options.dialogTitle || `Guardar ${safeFileName}`,
    filters: buildDialogFilters(safeFileName),
  });

  if (pick.canceled || !pick.sessionId || !pick.filePath) {
    if (pick.error) {
      const manualUrl = ensureManagedBlobUrl(options.blob, mimeType, recordId);
      return {
        id: recordId,
        status: 'failed',
        runtime: 'desktop-electron',
        method: 'electron-native-dialog',
        fileName: safeFileName,
        mimeType,
        sizeBytes: options.blob.size,
        savedPathLabel: 'No se pudo abrir el diálogo de guardado',
        manualDownloadUrl: manualUrl,
        permissionState: 'not-required',
        shareSupported: false,
        revealSupported: false,
        savedAt: new Date().toISOString(),
        blob: options.blob,
        subfolder: options.subfolder,
        errorMessage: pick.error,
        attemptsCount,
      };
    }
    return {
      id: recordId,
      status: 'cancelled',
      runtime: 'desktop-electron',
      method: 'electron-native-dialog',
      fileName: safeFileName,
      mimeType,
      sizeBytes: options.blob.size,
      savedPathLabel: 'Guardado cancelado por el usuario',
      permissionState: 'not-required',
      shareSupported: false,
      revealSupported: false,
      savedAt: new Date().toISOString(),
      blob: options.blob,
      subfolder: options.subfolder,
      attemptsCount,
    };
  }

  const sessionId = pick.sessionId;
  try {
    if (options.blob.size === 0) {
      const emptyWrite = await bridge.writeSaveChunk({
        sessionId,
        dataBase64: '',
        append: false,
      });
      if (!emptyWrite.ok) {
        throw new Error(emptyWrite.error || 'Fallo al crear el archivo en disco.');
      }
    } else {
      let offset = 0;
      let chunkIdx = 0;
      const total = Math.max(1, options.blob.size);
      while (offset < options.blob.size) {
        const end = Math.min(offset + ELECTRON_IPC_CHUNK_BYTES, options.blob.size);
        const slice = options.blob.slice(offset, end);
        const ab = await readBlobSliceAsArrayBuffer(slice);
        const base64 = uint8ArrayToBase64(new Uint8Array(ab));

        let writeOk = false;
        let lastChunkError = '';
        for (let tryIdx = 0; tryIdx < 2; tryIdx += 1) {
          const res = await bridge.writeSaveChunk({
            sessionId,
            dataBase64: base64,
            append: chunkIdx > 0,
          });
          if (res.ok) {
            writeOk = true;
            break;
          }
          lastChunkError = res.error || 'Error escribiendo bloque en el disco.';
          if (tryIdx === 0) await yieldToUiFrame(50);
        }
        if (!writeOk) {
          throw new Error(lastChunkError);
        }

        offset = end;
        chunkIdx += 1;
        options.onProgress?.({
          percent: Math.min(99, Math.round((offset / total) * 100)),
          message: `Escribiendo en PC (${formatBytesReadable(offset)} / ${formatBytesReadable(total)})...`,
        });
        await yieldToUiFrame(2);
      }
    }

    await bridge.finishSaveSession({ sessionId, abort: false });
    options.onProgress?.({
      percent: 100,
      message: `Guardado en ${pick.filePath}`,
    });

    return {
      id: recordId,
      status: 'saved',
      runtime: 'desktop-electron',
      method: 'electron-native-dialog',
      fileName: safeFileName,
      mimeType,
      sizeBytes: options.blob.size,
      savedPathLabel: pick.filePath,
      nativePath: pick.filePath,
      nativeUri: null,
      manualDownloadUrl: null,
      permissionState: 'not-required',
      shareSupported: false,
      revealSupported: Boolean(bridge.revealSavedFile),
      savedAt: new Date().toISOString(),
      blob: options.blob,
      subfolder: options.subfolder,
      errorMessage: null,
      attemptsCount,
    };
  } catch (err) {
    await bridge.finishSaveSession({ sessionId, abort: true }).catch(() => undefined);
    const manualUrl = ensureManagedBlobUrl(options.blob, mimeType, recordId);
    return {
      id: recordId,
      status: 'failed',
      runtime: 'desktop-electron',
      method: 'electron-native-dialog',
      fileName: safeFileName,
      mimeType,
      sizeBytes: options.blob.size,
      savedPathLabel: pick.filePath,
      nativePath: pick.filePath,
      manualDownloadUrl: manualUrl,
      permissionState: 'not-required',
      shareSupported: false,
      revealSupported: false,
      savedAt: new Date().toISOString(),
      blob: options.blob,
      subfolder: options.subfolder,
      errorMessage:
        err instanceof Error
          ? err.message
          : 'No se pudo completar la escritura en disco.',
      attemptsCount,
    };
  }
}

async function saveViaNwjsDesktop(
  options: SaveCompiledFileOptions,
  safeFileName: string,
  mimeType: string,
  recordId: string,
  attemptsCount: number
): Promise<SavedFileRecord | null> {
  const win = typeof window !== 'undefined' ? (window as WindowWithSavePicker) : null;
  if (!win?.nw?.require) return null;

  try {
    const fs = win.nw.require('fs') as {
      mkdirSync: (p: string, o?: { recursive?: boolean }) => void;
      writeFileSync: (p: string, data: Uint8Array) => void;
      appendFileSync: (p: string, data: Uint8Array) => void;
    };
    const path = win.nw.require('path') as {
      join: (...parts: string[]) => string;
    };
    const os = win.nw.require('os') as {
      homedir: () => string;
    };
    const subfolder = options.subfolder || 'AutobuilderStudio';
    const destDir = path.join(os.homedir(), 'Downloads', subfolder);
    fs.mkdirSync(destDir, { recursive: true });
    const destPath = path.join(destDir, safeFileName);

    let offset = 0;
    let idx = 0;
    while (offset < options.blob.size || idx === 0) {
      const end = Math.min(offset + ELECTRON_IPC_CHUNK_BYTES, options.blob.size);
      const ab = await readBlobSliceAsArrayBuffer(options.blob.slice(offset, end));
      const bytes = new Uint8Array(ab);
      if (idx === 0) {
        fs.writeFileSync(destPath, bytes);
      } else {
        fs.appendFileSync(destPath, bytes);
      }
      offset = end;
      idx += 1;
      if (offset >= options.blob.size) break;
      await yieldToUiFrame(2);
    }

    return {
      id: recordId,
      status: 'saved',
      runtime: 'desktop-nwjs',
      method: 'nwjs-native-save',
      fileName: safeFileName,
      mimeType,
      sizeBytes: options.blob.size,
      savedPathLabel: destPath,
      nativePath: destPath,
      manualDownloadUrl: null,
      permissionState: 'not-required',
      shareSupported: false,
      revealSupported: false,
      savedAt: new Date().toISOString(),
      blob: options.blob,
      subfolder: options.subfolder,
      errorMessage: null,
      attemptsCount,
    };
  } catch {
    return null;
  }
}

function triggerAnchorBlobDownload(
  blob: Blob,
  fileName: string,
  mimeType: string,
  cacheKey: string
): { objectUrl: string | null; triggered: boolean; error?: string } {
  const objectUrl = ensureManagedBlobUrl(blob, mimeType, cacheKey);
  if (!objectUrl || typeof document === 'undefined') {
    return {
      objectUrl: null,
      triggered: false,
      error: 'El navegador no pudo generar la URL temporal blob: para descargar.',
    };
  }

  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.type = mimeType;
    anchor.style.position = 'fixed';
    anchor.style.left = '-9999px';
    anchor.style.top = '-9999px';
    anchor.style.opacity = '0';
    document.body.appendChild(anchor);
    anchor.click();

    // Evita remover el nodo en el mismo tick para no abortar descargas en Android WebView / Safari / r3dfox
    window.setTimeout(() => {
      try {
        anchor.remove();
      } catch {
        // Ignore DOM removal errors
      }
    }, DOM_ANCHOR_CLEANUP_DELAY_MS);

    return { objectUrl, triggered: true };
  } catch (err) {
    return {
      objectUrl,
      triggered: false,
      error:
        err instanceof Error
          ? err.message
          : 'El navegador bloqueó el clic automático de descarga.',
    };
  }
}

function canUseWebFileShare(blob: Blob, fileName: string, mimeType: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  try {
    if (typeof File === 'undefined' || typeof navigator.canShare !== 'function') {
      return false;
    }
    const testFile = new File([blob.slice(0, Math.min(blob.size, 64))], fileName, {
      type: mimeType,
    });
    return navigator.canShare({ files: [testFile] });
  } catch {
    return false;
  }
}

async function saveViaWebBrowser(
  options: SaveCompiledFileOptions,
  safeFileName: string,
  mimeType: string,
  recordId: string,
  attemptsCount: number
): Promise<SavedFileRecord> {
  const win = typeof window !== 'undefined' ? (window as WindowWithSavePicker) : null;
  const isAndroidWebView = isAndroidWebViewBrowser();
  const webShareOk = canUseWebFileShare(options.blob, safeFileName, mimeType);
  const manualUrl = ensureManagedBlobUrl(options.blob, mimeType, recordId);

  if (win?.showSaveFilePicker && options.allowWebSavePicker !== false) {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: safeFileName,
        types: buildWebPickerTypes(safeFileName, mimeType),
      });
      const writable = await handle.createWritable();
      try {
        await writable.write(options.blob);
        await writable.close();
      } catch (writeErr) {
        await writable.abort?.().catch(() => undefined);
        return {
          id: recordId,
          status: 'failed',
          runtime: 'web-browser',
          method: 'web-save-picker',
          fileName: safeFileName,
          mimeType,
          sizeBytes: options.blob.size,
          savedPathLabel: `Carpeta elegida (${safeFileName}) — error al escribir`,
          manualDownloadUrl: manualUrl,
          permissionState: 'not-required',
          shareSupported: webShareOk,
          revealSupported: false,
          savedAt: new Date().toISOString(),
          blob: options.blob,
          subfolder: options.subfolder,
          errorMessage:
            writeErr instanceof Error
              ? writeErr.message
              : 'Error escribiendo en la ubicación elegida.',
          attemptsCount,
        };
      }

      options.onProgress?.({
        percent: 100,
        message: `Guardado en la ubicación elegida (${safeFileName})`,
      });

      return {
        id: recordId,
        status: 'saved',
        runtime: 'web-browser',
        method: 'web-save-picker',
        fileName: safeFileName,
        mimeType,
        sizeBytes: options.blob.size,
        savedPathLabel: `Carpeta elegida en tu dispositivo (${safeFileName})`,
        manualDownloadUrl: manualUrl,
        permissionState: 'not-required',
        shareSupported: webShareOk,
        revealSupported: false,
        savedAt: new Date().toISOString(),
        blob: options.blob,
        subfolder: options.subfolder,
        errorMessage: null,
        attemptsCount,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return {
          id: recordId,
          status: 'cancelled',
          runtime: 'web-browser',
          method: 'web-save-picker',
          fileName: safeFileName,
          mimeType,
          sizeBytes: options.blob.size,
          savedPathLabel: 'Guardado cancelado por el usuario',
          manualDownloadUrl: manualUrl,
          permissionState: 'not-required',
          shareSupported: webShareOk,
          revealSupported: false,
          savedAt: new Date().toISOString(),
          blob: options.blob,
          subfolder: options.subfolder,
          attemptsCount,
        };
      }
      // Si el navegador bloqueó showSaveFilePicker por activación asíncrona, seguimos con descarga por blob segura
    }
  }

  const anchorAttempt = triggerAnchorBlobDownload(
    options.blob,
    safeFileName,
    mimeType,
    recordId
  );

  if (!anchorAttempt.triggered) {
    return {
      id: recordId,
      status: 'failed',
      runtime: 'web-browser',
      method: 'web-blob-download',
      fileName: safeFileName,
      mimeType,
      sizeBytes: options.blob.size,
      savedPathLabel: `Descargas del navegador (${safeFileName})`,
      manualDownloadUrl: anchorAttempt.objectUrl ?? manualUrl,
      permissionState: 'not-required',
      shareSupported: webShareOk,
      revealSupported: true,
      savedAt: new Date().toISOString(),
      blob: options.blob,
      subfolder: options.subfolder,
      warningNote:
        'La descarga automática fue bloqueada o interrumpida. Usa el botón de reintento o el enlace directo manual.',
      errorMessage:
        anchorAttempt.error || 'No se pudo iniciar automáticamente la descarga web.',
      attemptsCount,
    };
  }

  options.onProgress?.({
    percent: 100,
    message: `Descarga iniciada: ${safeFileName}`,
  });

  return {
    id: recordId,
    status: 'saved',
    runtime: 'web-browser',
    method: 'web-blob-download',
    fileName: safeFileName,
    mimeType,
    sizeBytes: options.blob.size,
    savedPathLabel: isAndroidWebView
      ? `Descargas del navegador Android (${safeFileName})`
      : `Carpeta de Descargas del navegador (${safeFileName})`,
    manualDownloadUrl: anchorAttempt.objectUrl ?? manualUrl,
    permissionState: 'not-required',
    shareSupported: webShareOk,
    revealSupported: true,
    savedAt: new Date().toISOString(),
    blob: options.blob,
    subfolder: options.subfolder,
    warningNote: isAndroidWebView
      ? 'En navegadores/WebView de Android el enlace se mantiene activo 15 min por si necesitas reintentar manualmente o compartir.'
      : 'El enlace temporal de descarga sigue disponible si tu navegador pausó o bloqueó la descarga automática.',
    errorMessage: null,
    attemptsCount,
  };
}

export async function saveCompiledFile(
  options: SaveCompiledFileOptions,
  internalMeta?: { recordId?: string; attemptsCount?: number }
): Promise<SavedFileRecord> {
  const safeFileName = sanitizeDownloadFileName(options.fileName);
  const mimeType = inferMimeTypeFromFileName(safeFileName, options.mimeType);
  const runtime = detectSaveRuntimeEnvironment();
  const recordId =
    internalMeta?.recordId ||
    `save_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const attemptsCount = internalMeta?.attemptsCount ?? 1;

  let record: SavedFileRecord;
  try {
    if (runtime === 'android-capacitor') {
      record = await saveViaCapacitorAndroid(
        options,
        safeFileName,
        mimeType,
        recordId,
        attemptsCount
      );
    } else if (runtime === 'desktop-electron') {
      record = await saveViaElectronIpc(
        options,
        safeFileName,
        mimeType,
        recordId,
        attemptsCount
      );
    } else if (runtime === 'desktop-nwjs') {
      const nwRecord = await saveViaNwjsDesktop(
        options,
        safeFileName,
        mimeType,
        recordId,
        attemptsCount
      );
      record =
        nwRecord ??
        (await saveViaWebBrowser(
          options,
          safeFileName,
          mimeType,
          recordId,
          attemptsCount
        ));
    } else {
      record = await saveViaWebBrowser(
        options,
        safeFileName,
        mimeType,
        recordId,
        attemptsCount
      );
    }
  } catch (err) {
    const manualUrl = ensureManagedBlobUrl(options.blob, mimeType, recordId);
    record = {
      id: recordId,
      status: 'failed',
      runtime,
      method: 'none',
      fileName: safeFileName,
      mimeType,
      sizeBytes: options.blob?.size ?? 0,
      savedPathLabel: `Destino pendiente (${safeFileName})`,
      manualDownloadUrl: manualUrl,
      permissionState: 'unknown',
      shareSupported: runtime === 'android-capacitor',
      revealSupported: false,
      savedAt: new Date().toISOString(),
      blob: options.blob,
      subfolder: options.subfolder,
      errorMessage:
        err instanceof Error
          ? err.message
          : `Error inesperado al guardar ${safeFileName}.`,
      attemptsCount,
    };
  }

  if (!options.suppressUiCallback && record.status !== 'cancelled') {
    notifySavedFileListeners(record);
  }

  return record;
}

export async function openOrShareSavedFile(
  record: SavedFileRecord
): Promise<{ ok: boolean; detail: string; updatedRecord?: SavedFileRecord }> {
  if (record.runtime === 'android-capacitor') {
    let uri = record.nativeUri || '';
    if (!uri && record.nativeDirectory && record.nativeRelativePath) {
      try {
        const res = await Filesystem.getUri({
          directory: record.nativeDirectory,
          path: record.nativeRelativePath,
        });
        uri = res.uri;
      } catch {
        uri = '';
      }
    }

    if (!uri) {
      return {
        ok: false,
        detail:
          'El archivo aún no está escrito en almacenamiento Android. Toca "Reintentar guardado".',
      };
    }

    try {
      await shareCapacitorUri({
        fileName: record.fileName,
        uri,
      });
      return {
        ok: true,
        detail: `Hoja nativa de Android abierta para ${record.fileName}.`,
      };
    } catch (err) {
      return {
        ok: false,
        detail:
          err instanceof Error
            ? err.message
            : 'No se pudo abrir la hoja nativa para compartir o instalar el archivo.',
      };
    }
  }

  if (
    record.runtime === 'desktop-electron' &&
    record.nativePath &&
    window.autoBuilderDesktop?.revealSavedFile
  ) {
    const res = await window.autoBuilderDesktop.revealSavedFile({
      filePath: record.nativePath,
    });
    if (res.ok) {
      return {
        ok: true,
        detail: `Carpeta abierta en el Explorador: ${record.nativePath}`,
      };
    }
    return {
      ok: false,
      detail: res.error || 'No se pudo abrir la carpeta del archivo.',
    };
  }

  if (
    record.runtime === 'web-browser' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    canUseWebFileShare(record.blob, record.fileName, record.mimeType)
  ) {
    try {
      const file = new File([record.blob], record.fileName, {
        type: record.mimeType,
      });
      await navigator.share({
        title: record.fileName,
        text: `Archivo generado por AutoBuilder Studio (${record.fileName})`,
        files: [file],
      });
      return {
        ok: true,
        detail: `Archivo compartido mediante el selector del sistema: ${record.fileName}.`,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, detail: 'Compartido cancelado por el usuario.' };
      }
      // Si Web Share falla, recurrimos a guardar copia directamente
    }
  }

  // Navegador Web: gesto directo permite usar SaveFilePicker o descarga directa con blob estable
  const retriggered = await saveCompiledFile(
    {
      blob: record.blob,
      fileName: record.fileName,
      mimeType: record.mimeType,
      dialogTitle: `Guardar copia de ${record.fileName}`,
      subfolder: record.subfolder,
      allowWebSavePicker: true,
      suppressUiCallback: true,
    },
    {
      recordId: record.id,
      attemptsCount: (record.attemptsCount ?? 1) + 1,
    }
  );

  return {
    ok: retriggered.status === 'saved',
    detail:
      retriggered.status === 'saved'
        ? `Archivo guardado nuevamente (${retriggered.savedPathLabel}).`
        : retriggered.status === 'cancelled'
        ? 'Selección cancelada.'
        : retriggered.errorMessage || 'No se pudo completar el guardado.',
    updatedRecord: retriggered,
  };
}

export async function retrySaveCompiledFile(
  record: SavedFileRecord,
  options?: {
    onStatusChange?: (next: SavedFileRecord) => void;
    preferShareOnAndroid?: boolean;
    allowWebSavePicker?: boolean;
    suppressUiCallback?: boolean;
  }
): Promise<SavedFileRecord> {
  const nextAttempt = (record.attemptsCount ?? 1) + 1;
  const retryingSnapshot: SavedFileRecord = {
    ...record,
    status: 'retrying',
    attemptsCount: nextAttempt,
    errorMessage: null,
    warningNote: 'Reintentando guardado del archivo...',
  };
  options?.onStatusChange?.(retryingSnapshot);

  const result = await saveCompiledFile(
    {
      blob: record.blob,
      fileName: record.fileName,
      mimeType: record.mimeType,
      dialogTitle: `Guardar ${record.fileName}`,
      subfolder: record.subfolder,
      preferShareOnAndroid: options?.preferShareOnAndroid ?? true,
      allowWebSavePicker: options?.allowWebSavePicker ?? true,
      suppressUiCallback: options?.suppressUiCallback ?? true,
    },
    {
      recordId: record.id,
      attemptsCount: nextAttempt,
    }
  );

  options?.onStatusChange?.(result);
  return result;
}

export async function resaveCompiledFileCopy(
  record: SavedFileRecord
): Promise<SavedFileRecord> {
  return retrySaveCompiledFile(record, {
    preferShareOnAndroid: true,
    allowWebSavePicker: true,
    suppressUiCallback: false,
  });
}

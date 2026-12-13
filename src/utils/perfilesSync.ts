export const DEFAULT_PERFILES_JSON_PATH =
  'C:\\Program Files\\Win7Bridge\\config\\perfiles.json';
const LOCAL_STORAGE_KEY = 'win7bridge_perfiles_json_v1';
const BROADCAST_CHANNEL_NAME = 'win7bridge_perfiles_sync';

export interface PerfilProgramaJson {
  ruta_original: string;
  activo: boolean;
  simular_version: boolean;
  modo_caja: boolean;
  heredar_hijos: boolean;
  reporte_fuerte: boolean;
  actualizado_en_unix: number;
}

export interface PerfilesJsonDoc {
  version: number;
  actualizado_en_unix: number;
  programas: Record<string, PerfilProgramaJson>;
}

export interface PerfilesSyncResult {
  ok: boolean;
  ruta: string;
  existe: boolean;
  mtimeMs: number;
  hash?: string;
  origen?: 'electron_ipc' | 'focus' | 'fs_watch' | 'browser_file' | 'local_storage';
  data?: PerfilesJsonDoc;
  error?: string;
}

export interface Win7BridgeDesktopPerfilesApi {
  leer: () => Promise<PerfilesSyncResult>;
  guardar: (doc: PerfilesJsonDoc) => Promise<PerfilesSyncResult>;
  eliminarPrograma: (rutaExe: string) => Promise<PerfilesSyncResult>;
  suscribirCambios: (cb: (payload: PerfilesSyncResult) => void) => () => void;
}

declare global {
  interface Window {
    showOpenFilePicker?: (options?: unknown) => Promise<FileSystemFileHandle[]>;
  }
}

const PROCESOS_EXCLUIDOS_SEGURIDAD = new Set([
  'ntoskrnl.exe',
  'ntkrnlpa.exe',
  'hal.dll',
  'winload.exe',
  'winload.efi',
  'csrss.exe',
  'winlogon.exe',
  'lsass.exe',
  'services.exe',
  'smss.exe',
  'dwm.exe',
  'explorer.exe',
  'svchost.exe',
  'wininit.exe',
  'vgtray.exe',
  'vgc.exe',
  'valorant.exe',
  'valorant-win64-shipping.exe',
  'leagueclient.exe',
  'league of legends.exe',
  'easyanticheat.exe',
  'easyanticheat_eos.exe',
  'beservice.exe',
  'bedaisy.exe',
  'battleye.exe',
  'faceitclient.exe',
  'xhunter1.exe',
]);

export function normalizarRutaExe(ruta: string): string {
  let limpia = String(ruta || '')
    .trim()
    .replace(/^"+|"+$/g, '')
    .replace(/\//g, '\\')
    .toLowerCase();
  if (limpia.startsWith('\\\\?\\')) {
    limpia = limpia.slice(4);
  }
  return limpia.trim();
}

export function obtenerNombreExe(ruta: string): string {
  const norm = normalizarRutaExe(ruta);
  const idx = norm.lastIndexOf('\\');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

export function esRutaExcluidaWin7(ruta: string): boolean {
  const norm = normalizarRutaExe(ruta);
  if (!norm) return true;
  if (
    norm === 'c:\\windows' ||
    norm.startsWith('c:\\windows\\') ||
    norm.includes('\\windows\\system32\\') ||
    norm.includes('\\windows\\syswow64\\')
  ) {
    return true;
  }
  const base = obtenerNombreExe(norm);
  if (!base || base.endsWith('.sys') || PROCESOS_EXCLUIDOS_SEGURIDAD.has(base)) {
    return true;
  }
  return false;
}

export function crearDocumentoPerfilesVacio(): PerfilesJsonDoc {
  return {
    version: 1,
    actualizado_en_unix: Math.floor(Date.now() / 1000),
    programas: {},
  };
}

export function normalizarDocumentoPerfilesJson(rawDoc: unknown): PerfilesJsonDoc {
  const ahora = Math.floor(Date.now() / 1000);
  const obj = rawDoc && typeof rawDoc === 'object' ? (rawDoc as Record<string, unknown>) : {};
  const rawProgramas =
    obj.programas && typeof obj.programas === 'object'
      ? (obj.programas as Record<string, unknown>)
      : {};

  const programas: Record<string, PerfilProgramaJson> = {};
  const claves = Object.keys(rawProgramas).sort((a, b) =>
    normalizarRutaExe(a).localeCompare(normalizarRutaExe(b))
  );

  for (const rawKey of claves) {
    const clave = normalizarRutaExe(rawKey);
    if (esRutaExcluidaWin7(clave)) continue;
    const rawEntry = rawProgramas[rawKey];
    const entry =
      rawEntry && typeof rawEntry === 'object' ? (rawEntry as Record<string, unknown>) : {};
    const rutaOriginal =
      typeof entry.ruta_original === 'string' && entry.ruta_original.trim()
        ? entry.ruta_original.trim().replace(/^"+|"+$/g, '')
        : rawKey.trim().replace(/^"+|"+$/g, '');

    programas[clave] = {
      ruta_original: rutaOriginal || clave,
      activo: typeof entry.activo === 'boolean' ? entry.activo : true,
      simular_version: typeof entry.simular_version === 'boolean' ? entry.simular_version : true,
      modo_caja: typeof entry.modo_caja === 'boolean' ? entry.modo_caja : false,
      heredar_hijos: typeof entry.heredar_hijos === 'boolean' ? entry.heredar_hijos : true,
      reporte_fuerte: typeof entry.reporte_fuerte === 'boolean' ? entry.reporte_fuerte : false,
      actualizado_en_unix:
        typeof entry.actualizado_en_unix === 'number' && Number.isFinite(entry.actualizado_en_unix)
          ? Math.floor(entry.actualizado_en_unix)
          : ahora,
    };
  }

  return {
    version: 1,
    actualizado_en_unix:
      typeof obj.actualizado_en_unix === 'number' && Number.isFinite(obj.actualizado_en_unix)
        ? Math.floor(obj.actualizado_en_unix)
        : ahora,
    programas,
  };
}

export function parsearPerfilesJsonSeguro(texto: string): PerfilesJsonDoc | null {
  const limpio = String(texto || '').trim();
  if (!limpio) return null;
  try {
    const parsed = JSON.parse(limpio);
    return normalizarDocumentoPerfilesJson(parsed);
  } catch {
    return null;
  }
}

export function serializarPerfilesJson(doc: PerfilesJsonDoc): string {
  return `${JSON.stringify(normalizarDocumentoPerfilesJson(doc), null, 2)}\n`;
}

export function hayPuenteElectronPerfiles(): boolean {
  return typeof window !== 'undefined' && Boolean(window.win7BridgeDesktop?.perfiles);
}

export function soportaFileSystemAccessApi(): boolean {
  return typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function';
}

export function leerPerfilesDesdeLocalStorage(): PerfilesJsonDoc {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return crearDocumentoPerfilesVacio();
    return parsearPerfilesJsonSeguro(raw) ?? crearDocumentoPerfilesVacio();
  } catch {
    return crearDocumentoPerfilesVacio();
  }
}

export function guardarPerfilesEnLocalStorage(doc: PerfilesJsonDoc): PerfilesJsonDoc {
  const limpio = normalizarDocumentoPerfilesJson({
    ...doc,
    actualizado_en_unix: Math.floor(Date.now() / 1000),
  });
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, serializarPerfilesJson(limpio));
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.postMessage(limpio);
      ch.close();
    }
  } catch {
    // Ignorar restricciones de almacenamiento en modo privado
  }
  return limpio;
}

export function suscribirBroadcastPerfiles(
  cb: (doc: PerfilesJsonDoc) => void
): () => void {
  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_STORAGE_KEY && ev.newValue) {
      const parsed = parsearPerfilesJsonSeguro(ev.newValue);
      if (parsed) cb(parsed);
    }
  };
  window.addEventListener('storage', handleStorage);

  let ch: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.onmessage = (ev) => {
        if (ev.data) {
          cb(normalizarDocumentoPerfilesJson(ev.data));
        }
      };
    } catch {
      ch = null;
    }
  }

  return () => {
    window.removeEventListener('storage', handleStorage);
    if (ch) {
      ch.close();
    }
  };
}

export async function leerPerfilesDesdeHandle(
  handle: FileSystemFileHandle
): Promise<{ doc: PerfilesJsonDoc | null; mtimeMs: number; name: string }> {
  const file = await handle.getFile();
  const text = await file.text();
  const doc = parsearPerfilesJsonSeguro(text);
  return {
    doc,
    mtimeMs: file.lastModified || 0,
    name: file.name || 'perfiles.json',
  };
}

export async function escribirPerfilesEnHandle(
  handle: FileSystemFileHandle,
  doc: PerfilesJsonDoc
): Promise<number> {
  const writable = await handle.createWritable();
  await writable.write(serializarPerfilesJson(doc));
  await writable.close();
  const file = await handle.getFile();
  return file.lastModified || Date.now();
}

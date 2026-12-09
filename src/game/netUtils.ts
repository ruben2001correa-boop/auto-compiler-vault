export const DEFAULT_APP_SERVER_URL = 'https://marea-mutante.ruben2001correa.workers.dev';

export interface SafeJsonResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  isHtml: boolean;
}

let lastServerReachableAt = 0;
let lastNotifiedOnlineState: boolean | null = null;
let inflightHealthProbe: Promise<boolean> | null = null;

/**
 * Limpia espacios, comillas, barras `/` finales y `?` sobrantes,
 * devolviendo un origen HTTP/HTTPS válido (`https://dominio`) o `''`.
 */
export function normalizeServerOrigin(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/[/?#\s]+$/, '');
  if (!cleaned || cleaned.startsWith('/')) return '';

  const withScheme = /^https?:\/\//i.test(cleaned)
    ? cleaned
    : /^(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(cleaned)
      ? `http://${cleaned}`
      : `https://${cleaned}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin.replace(/[/?#\s]+$/, '');
  } catch {
    return '';
  }
}

function isCapacitorOrStandaloneLocalhost(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (typeof cap?.isNativePlatform === 'function') {
    try {
      if (cap.isNativePlatform()) return true;
    } catch {
      // Ignore Capacitor detection errors
    }
  }
  const proto = window.location.protocol;
  if (proto === 'capacitor:' || proto === 'ionic:' || proto === 'file:') {
    return true;
  }
  const host = (window.location.hostname || '').toLowerCase();
  const port = window.location.port || '';
  // Capacitor Android/iOS WebView sirve la app desde https://localhost o http://localhost sin puerto.
  // El servidor local Node/Vite de desarrollo siempre expone un puerto (:3000, :5173, etc.).
  return (host === 'localhost' || host === '127.0.0.1') && !port;
}

/**
 * Resuelve la URL base del servidor (REST + WebSocket).
 * Prioridad:
 * 1) `window.__APP_SERVER_URL__` (runtime / APK).
 * 2) `import.meta.env.VITE_APP_SERVER_URL` (build-time).
 * 3) En Capacitor/APK o WebView sin puerto local -> `DEFAULT_APP_SERVER_URL` (`https://marea-mutante.ruben2001correa.workers.dev`).
 * 4) `window.location.origin` en entorno web desplegado o dev local.
 */
export function getAppServerOrigin(): string {
  if (typeof globalThis !== 'undefined') {
    const fromGlobal = normalizeServerOrigin(
      (globalThis as { __APP_SERVER_URL__?: unknown }).__APP_SERVER_URL__
    );
    if (fromGlobal) return fromGlobal;
  }

  try {
    const fromEnv = normalizeServerOrigin(import.meta.env?.VITE_APP_SERVER_URL);
    if (fromEnv) return fromEnv;
  } catch {
    // Ignore missing import.meta.env in non-Vite contexts
  }

  if (typeof window !== 'undefined' && window.location) {
    if (isCapacitorOrStandaloneLocalhost()) {
      return DEFAULT_APP_SERVER_URL;
    }
    const proto = window.location.protocol;
    if ((proto === 'http:' || proto === 'https:') && window.location.origin && window.location.origin !== 'null') {
      return window.location.origin.replace(/[/?#\s]+$/, '');
    }
  }

  return DEFAULT_APP_SERVER_URL;
}

/**
 * Convierte una ruta relativa (/api/...) en URL absoluta usando getAppServerOrigin().
 * Limpia barras duplicadas y `?` finales vacíos.
 */
export function resolveApiUrl(pathOrUrl: string): string {
  const trimmed = String(pathOrUrl || '').trim().replace(/\?+$/, '');
  if (!trimmed) return getAppServerOrigin();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const normalizedPath = `/${trimmed.replace(/^\/+/, '')}`;
  const origin = getAppServerOrigin();
  return origin ? `${origin}${normalizedPath}` : normalizedPath;
}

/**
 * Construye la URL WebSocket (`ws://` o `wss://`) para `/ws` (u otra ruta)
 * a partir del origen activo (`__APP_SERVER_URL__`, `VITE_APP_SERVER_URL`, web o APK).
 */
export function resolveWsUrl(
  pathOrUrl = '/ws',
  queryParams?: Record<string, string | number | boolean | null | undefined>
): string {
  const trimmed = String(pathOrUrl || '/ws').trim().replace(/\?+$/, '') || '/ws';
  let baseWsUrl: string;

  if (/^wss?:\/\//i.test(trimmed)) {
    baseWsUrl = trimmed;
  } else if (/^https?:\/\//i.test(trimmed)) {
    baseWsUrl = trimmed.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  } else {
    const normalizedPath = `/${trimmed.replace(/^\/+/, '')}`;
    const origin = getAppServerOrigin();
    const wsOrigin = origin.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
    baseWsUrl = `${wsOrigin}${normalizedPath}`;
  }

  if (!queryParams) return baseWsUrl;
  try {
    const u = new URL(baseWsUrl);
    for (const [key, val] of Object.entries(queryParams)) {
      if (val !== undefined && val !== null && String(val) !== '') {
        u.searchParams.set(key, String(val));
      }
    }
    return u.toString();
  } catch {
    return baseWsUrl;
  }
}

export function isKnownServerReachable(maxAgeMs = 90_000): boolean {
  return lastServerReachableAt > 0 && Date.now() - lastServerReachableAt <= maxAgeMs;
}

export function notifyServerReachable(reachable: boolean): void {
  if (reachable) {
    lastServerReachableAt = Date.now();
  }
  if (typeof window !== 'undefined' && lastNotifiedOnlineState !== reachable) {
    lastNotifiedOnlineState = reachable;
    try {
      window.dispatchEvent(
        new CustomEvent('marea:connection-state', { detail: { online: reachable } })
      );
    } catch {
      // Ignore event dispatch errors in restricted runtimes
    }
  }
}

export async function probeServerHealth(timeoutMs = 2800): Promise<boolean> {
  if (inflightHealthProbe) return inflightHealthProbe;

  inflightHealthProbe = (async () => {
    const controller = new AbortController();
    const timerId =
      typeof globalThis.setTimeout === 'function'
        ? globalThis.setTimeout(() => controller.abort(), Math.max(800, timeoutMs))
        : null;
    try {
      const res = await fetch(resolveApiUrl('/api/health'), {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      const parsed = await readJsonSafe<{ ok?: boolean }>(res);
      const reachable = Boolean(res.ok && parsed.ok && parsed.data?.ok !== false);
      if (reachable) {
        notifyServerReachable(true);
      }
      return reachable;
    } catch {
      return false;
    } finally {
      if (timerId !== null && typeof globalThis.clearTimeout === 'function') {
        globalThis.clearTimeout(timerId);
      }
      inflightHealthProbe = null;
    }
  })();

  return inflightHealthProbe;
}

/**
 * Lee una respuesta HTTP de forma segura evitando el clásico error
 * `Unexpected token '<', "<!doctype ... is not valid JSON` cuando un proxy,
 * caché o Service Worker devuelve una página HTML en lugar de JSON.
 */
export async function readJsonSafe<T = Record<string, unknown>>(
  res: Response
): Promise<SafeJsonResult<T>> {
  let raw = '';
  try {
    raw = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `No se pudo leer la respuesta del servidor (HTTP ${res.status}).`,
      isHtml: false,
    };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      error: res.ok ? null : `Respuesta vacía del servidor (HTTP ${res.status}).`,
      isHtml: false,
    };
  }

  const lower = trimmed.slice(0, 64).toLowerCase();
  const isHtml =
    lower.startsWith('<!doctype') ||
    lower.startsWith('<html') ||
    lower.startsWith('<head') ||
    lower.startsWith('<body') ||
    lower.startsWith('<');

  if (isHtml) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `El servidor respondió en formato HTML en vez de JSON (HTTP ${res.status}).`,
      isHtml: true,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    if (res.ok) {
      notifyServerReachable(true);
    }
    return {
      ok: res.ok,
      status: res.status,
      data: parsed,
      error: res.ok
        ? null
        : typeof (parsed as { error?: unknown })?.error === 'string'
          ? String((parsed as { error: string }).error)
          : `Error del servidor (HTTP ${res.status}).`,
      isHtml: false,
    };
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `Respuesta JSON inválida del servidor (HTTP ${res.status}).`,
      isHtml: false,
    };
  }
}

export async function fetchJsonSafe<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeJsonResult<T>> {
  try {
    const target =
      typeof input === 'string' && input.startsWith('/') && !input.startsWith('//')
        ? resolveApiUrl(input)
        : input;
    const res = await fetch(target, init);
    return await readJsonSafe<T>(res);
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Error de red al conectar con el servidor.',
      isHtml: false,
    };
  }
}

export async function fetchJsonWithTimeout<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = 4500
): Promise<SafeJsonResult<T>> {
  const controller = new AbortController();
  const timerId =
    typeof globalThis.setTimeout === 'function'
      ? globalThis.setTimeout(() => controller.abort(), Math.max(800, timeoutMs))
      : null;
  try {
    const target =
      typeof input === 'string' && input.startsWith('/') && !input.startsWith('//')
        ? resolveApiUrl(input)
        : input;
    const res = await fetch(target, {
      ...init,
      signal: controller.signal,
    });
    return await readJsonSafe<T>(res);
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      data: null,
      error: isAbort
        ? 'Tiempo de espera agotado al consultar el servicio en línea.'
        : err instanceof Error
          ? err.message
          : 'Sin conexión con el servidor.',
      isHtml: false,
    };
  } finally {
    if (timerId !== null && typeof globalThis.clearTimeout === 'function') {
      globalThis.clearTimeout(timerId);
    }
  }
}

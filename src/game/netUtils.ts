export interface SafeJsonResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  isHtml: boolean;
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
    const res = await fetch(input, init);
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
    const res = await fetch(input, {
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


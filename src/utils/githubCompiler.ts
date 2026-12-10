import JSZip from 'jszip';
import type {
  BuildArtifactInfo,
  GitHubEngineConfig,
  JobErrorDiagnostic,
  PatchedProjectFile,
  WorkflowJobInfo,
} from '../types/builder';
import {
  normalizeApkVersionCode,
  normalizeApkVersionName,
} from './packagePatcher';
import { saveCompiledFile, type SavedFileRecord } from './universalFileSaver';
import {
  clearGitHubSessionSnapshot,
  saveGitHubSessionSnapshot,
  type PersistedGitHubSessionMeta,
} from './sessionPersistence';

const STORAGE_KEY = 'autobuilder_github_engine_v1';
const PROFILE_STORAGE_KEY = 'autobuilder_github_profile_v1';
const GITHUB_API_BASE = 'https://api.github.com';

export type GitHubTransportKind =
  | 'browser_fetch'
  | 'electron_node_https'
  | 'local_node_proxy';

export interface GitHubSessionProfile {
  login: string;
  name: string | null;
  avatarUrl: string | null;
  scopes: string[];
  hasRepoScope: boolean;
  hasWorkflowScope: boolean;
  transportUsed: GitHubTransportKind | 'offline_saved';
  verifiedAt: string;
  offlineSaved?: boolean;
}

let inMemoryGitHubConfig: GitHubEngineConfig | null = null;
let inMemoryGitHubProfile: GitHubSessionProfile | null = null;
let cachedLocalProxyAvailability: boolean | null = null;

const DEFAULT_API_TIMEOUT_MS = 12_000;
const BINARY_TRANSFER_TIMEOUT_MS = 45_000;
const TRANSPORT_RETRY_DELAYS_MS = [350, 800];

function cleanCredentialText(value: string): string {
  return String(value ?? '')
    .replace(/[\u200B-\u200D\uFEFF\r\n]/g, '')
    .trim();
}

function cleanPatToken(value: string): string {
  return cleanCredentialText(value)
    .replace(/^(?:bearer|token)\s+/i, '')
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

export function sanitizeGitHubEngineConfig(
  raw: Partial<GitHubEngineConfig>
): GitHubEngineConfig {
  let owner = cleanCredentialText(raw.owner ?? '').replace(/^@+/, '');
  let repo = cleanCredentialText(raw.repo ?? '');
  const token = cleanPatToken(raw.token ?? '');

  // Si el usuario pegó una URL completa de GitHub o "usuario/repo" en el campo repositorio
  const urlMatch = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)/i.exec(
    repo
  );
  if (urlMatch) {
    if (!owner) {
      owner = cleanCredentialText(urlMatch[1]).replace(/^@+/, '');
    }
    repo = cleanCredentialText(urlMatch[2]).replace(/\.git$/i, '');
  } else if (repo.includes('/')) {
    const parts = repo
      .split('/')
      .map((p) => cleanCredentialText(p))
      .filter(Boolean);
    if (parts.length >= 2) {
      if (!owner) {
        owner = parts[0].replace(/^@+/, '');
      }
      repo = parts[1].replace(/\.git$/i, '');
    }
  } else {
    repo = repo.replace(/\.git$/i, '');
  }

  return {
    owner: cleanCredentialText(owner),
    repo: cleanCredentialText(repo),
    token: cleanPatToken(token),
  };
}

function requireSanitizedGitHubConfig(
  config: GitHubEngineConfig
): GitHubEngineConfig {
  const clean = sanitizeGitHubEngineConfig(config);
  if (!clean.owner || !clean.repo || !clean.token) {
    throw new Error(
      'Faltan credenciales válidas de GitHub (usuario, repositorio o PAT) después de limpiar espacios.'
    );
  }
  return clean;
}

export function isCapacitorNativeEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = (
      window as unknown as {
        Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
      }
    ).Capacitor;
    if (typeof cap?.isNativePlatform === 'function') {
      return Boolean(cap.isNativePlatform());
    }
    if (typeof cap?.getPlatform === 'function') {
      const p = cap.getPlatform();
      return p === 'android' || p === 'ios';
    }
  } catch {
    // Ignore probe failures
  }
  return false;
}

export function loadGitHubConfig(): GitHubEngineConfig | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = sanitizeGitHubEngineConfig(
        JSON.parse(raw) as Partial<GitHubEngineConfig>
      );
      if (parsed.token && parsed.owner && parsed.repo) {
        inMemoryGitHubConfig = parsed;
        return parsed;
      }
    }
  } catch {
    // Fall back to in-memory config when localStorage is unavailable or restricted
  }
  return inMemoryGitHubConfig;
}

export function saveGitHubConfig(
  config: GitHubEngineConfig,
  profile?: GitHubSessionProfile | null
): void {
  const clean = sanitizeGitHubEngineConfig(config);
  inMemoryGitHubConfig = clean;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore localStorage quota/file:// restrictions; kept in memory
  }

  if (profile) {
    saveGitHubSessionProfile(profile, clean);
  } else {
    const existingProfile = loadGitHubSessionProfile();
    const snapshot: PersistedGitHubSessionMeta = {
      owner: clean.owner,
      repo: clean.repo,
      authenticatedLogin: existingProfile?.login ?? clean.owner,
      avatarUrl: existingProfile?.avatarUrl ?? null,
      scopes: existingProfile?.scopes ?? [],
      transportUsed: existingProfile?.transportUsed ?? 'browser_fetch',
      verifiedAt: existingProfile?.verifiedAt ?? new Date().toISOString(),
      offlineSaved: Boolean(existingProfile?.offlineSaved),
    };
    void saveGitHubSessionSnapshot(snapshot);
  }
}

export function saveGitHubSessionProfile(
  profile: GitHubSessionProfile,
  config?: GitHubEngineConfig
): void {
  inMemoryGitHubProfile = profile;
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore localStorage failures
  }
  const activeConfig = config ?? loadGitHubConfig();
  if (activeConfig) {
    void saveGitHubSessionSnapshot({
      owner: activeConfig.owner,
      repo: activeConfig.repo,
      authenticatedLogin: profile.login,
      avatarUrl: profile.avatarUrl,
      scopes: profile.scopes,
      transportUsed: profile.transportUsed,
      verifiedAt: profile.verifiedAt,
      offlineSaved: Boolean(profile.offlineSaved),
    });
  }
}

export function loadGitHubSessionProfile(): GitHubSessionProfile | null {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as GitHubSessionProfile;
      if (parsed && typeof parsed === 'object' && parsed.login) {
        inMemoryGitHubProfile = parsed;
        return parsed;
      }
    }
  } catch {
    // Ignore parse/storage errors
  }
  return inMemoryGitHubProfile;
}

export function clearGitHubConfig(): void {
  inMemoryGitHubConfig = null;
  inMemoryGitHubProfile = null;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(PROFILE_STORAGE_KEY);
  } catch {
    // Ignore
  }
  void clearGitHubSessionSnapshot();
}

function buildHeaders(token: string, extra?: Record<string, string>): HeadersInit {
  return {
    Authorization: `Bearer ${cleanCredentialText(token)}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...extra,
  };
}

export type GitHubNetworkErrorCategory =
  | 'tls_or_cert'
  | 'timeout'
  | 'network_blocked';

export class GitHubNetworkError extends Error {
  readonly isNetworkOrTlsFailure = true;
  readonly rawCause: string;
  readonly attemptedTransports: GitHubTransportKind[];
  readonly isLikelyWin7TlsIssue: boolean;
  readonly errorCategory: GitHubNetworkErrorCategory;

  constructor(params: {
    rawCause: string;
    attemptedTransports: GitHubTransportKind[];
    isLikelyWin7TlsIssue: boolean;
    errorCategory?: GitHubNetworkErrorCategory;
  }) {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isWin7 =
      params.isLikelyWin7TlsIssue ||
      /Windows NT 6\.1/i.test(ua) ||
      Boolean(typeof window !== 'undefined' && window.autoBuilderDesktop?.isWindows7);
    const category: GitHubNetworkErrorCategory =
      params.errorCategory ??
      (/timeout|tiempo de espera|abort/i.test(params.rawCause)
        ? 'timeout'
        : isWin7 || /cert|ssl|tls|leaf|chain|failed to fetch|load failed/i.test(params.rawCause)
        ? 'tls_or_cert'
        : 'network_blocked');

    const bridgesTried = params.attemptedTransports
      .filter((t) => t !== 'browser_fetch')
      .join(' / ');

    let message = '';
    if (category === 'timeout') {
      message = `Tiempo de espera agotado conectando directamente con api.github.com ("${params.rawCause}") antes de recibir respuesta HTTP. AutoBuilder Studio no necesita dominio propio; esto es un problema de conexión, firewall o proxy (no un rechazo 401/403 de tu PAT ni de tus scopes repo/workflow).${
        bridgesTried ? ` Respaldos intentados: ${bridgesTried}.` : ''
      } Puedes reintentar o continuar con el empaquetado local .zip sin bloquear el flujo.`;
    } else if (isWin7 || category === 'tls_or_cert') {
      message = `Fallo del entorno de red, TLS o certificados del equipo/runtime ("${params.rawCause}") antes de recibir respuesta HTTP de api.github.com. AutoBuilder Studio NO necesita dominio propio (opera directo contra la API de GitHub y tu repo compilador en Web, .exe y APK); en Windows 7 / .exe este bloqueo proviene de certificados raíz o TLS antiguos, no de falta de dominio.${
        bridgesTried ? ` Respaldos intentados: ${bridgesTried}.` : ''
      } Usa el puente Node HTTPS del .exe, abre en Supermium o r3dfox, o continúa con la descarga/empaquetado local .zip sin bloqueo.`;
    } else {
      message = `Error del entorno de red conectando directamente con api.github.com ("${params.rawCause}") antes de obtener respuesta HTTP. AutoBuilder Studio funciona sin dominio propio; esto indica bloqueo de red, proxy o antivirus HTTPS del equipo (no falta de dominio ni rechazo 401/403 de tu PAT/scopes repo/workflow).${
        bridgesTried ? ` Respaldos intentados: ${bridgesTried}.` : ''
      } Puedes usar Supermium/r3dfox o exportar el .zip local sin bloqueo.`;
    }

    super(message);
    this.name = 'GitHubNetworkError';
    this.rawCause = params.rawCause;
    this.attemptedTransports = params.attemptedTransports;
    this.isLikelyWin7TlsIssue = isWin7;
    this.errorCategory = category;
  }
}

class GitHubApiError extends Error {
  status: number;
  isSecondaryRateLimit: boolean;
  isPrimaryRateLimit: boolean;
  retryAfterMs: number | null;

  constructor(
    message: string,
    options: {
      status: number;
      isSecondaryRateLimit?: boolean;
      isPrimaryRateLimit?: boolean;
      retryAfterMs?: number | null;
    }
  ) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = options.status;
    this.isSecondaryRateLimit = Boolean(options.isSecondaryRateLimit);
    this.isPrimaryRateLimit = Boolean(options.isPrimaryRateLimit);
    this.retryAfterMs = options.retryAfterMs ?? null;
  }
}

function parseRetryAfterMs(response: Response): number | null {
  const retryAfter = response.headers.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter.trim());
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(120_000, Math.round(seconds * 1000));
    }
    const targetMs = Date.parse(retryAfter);
    if (Number.isFinite(targetMs)) {
      const delta = targetMs - Date.now();
      if (delta > 0) {
        return Math.min(120_000, delta);
      }
    }
  }

  const remaining = response.headers.get('x-ratelimit-remaining');
  const reset = response.headers.get('x-ratelimit-reset');
  if (remaining === '0' && reset) {
    const resetSec = Number(reset.trim());
    if (Number.isFinite(resetSec) && resetSec > 0) {
      const delta = resetSec * 1000 - Date.now();
      if (delta > 0) {
        return Math.min(120_000, delta);
      }
    }
  }

  return null;
}

async function buildGitHubHttpError(response: Response): Promise<GitHubApiError> {
  const status = response.status;
  let apiMessage = '';
  let apiDetails = '';

  try {
    const errBody = (await response.json()) as {
      message?: string;
      errors?: Array<{ message?: string; code?: string; field?: string }>;
    };
    if (errBody?.message) {
      apiMessage = errBody.message;
    }
    if (Array.isArray(errBody?.errors) && errBody.errors.length > 0) {
      apiDetails = errBody.errors
        .map((e) => e.message || `${e.field ?? 'campo'}: ${e.code ?? 'error'}`)
        .join('; ');
    }
  } catch {
    // Non-JSON response body
  }

  const remaining = response.headers.get('x-ratelimit-remaining');
  const retryAfterMs = parseRetryAfterMs(response);
  const lowerMsg = apiMessage.toLowerCase();
  const isSecondaryRateLimit =
    status === 429 ||
    (status === 403 &&
      /secondary rate limit|abuse detection|please wait a few minutes|too many requests|exceeded a secondary/i.test(
        lowerMsg
      ));
  const isPrimaryRateLimit = status === 403 && remaining === '0' && !isSecondaryRateLimit;

  if (status === 401) {
    return new GitHubApiError(
      `Token de GitHub inválido o expirado (HTTP 401). ${apiMessage}`.trim(),
      { status }
    );
  }
  if (isSecondaryRateLimit) {
    const waitHint = retryAfterMs
      ? ` Espera sugerida: ${Math.ceil(retryAfterMs / 1000)}s.`
      : '';
    return new GitHubApiError(
      `Límite secundario de velocidad de GitHub alcanzado (HTTP ${status}): ${
        apiMessage || 'You have exceeded a secondary rate limit'
      }.${waitHint}`.trim(),
      { status, isSecondaryRateLimit: true, retryAfterMs }
    );
  }
  if (isPrimaryRateLimit) {
    return new GitHubApiError(
      'Límite horario de peticiones de la API de GitHub alcanzado (HTTP 403). Espera unos minutos o usa otro token.',
      { status, isPrimaryRateLimit: true, retryAfterMs }
    );
  }
  if (status === 403) {
    return new GitHubApiError(
      `Permisos insuficientes en el token (HTTP 403). Verifica que tu PAT tenga los scopes "repo" y "workflow". ${apiMessage}`.trim(),
      { status, retryAfterMs }
    );
  }
  if (status === 404) {
    return new GitHubApiError(
      `Recurso no encontrado en GitHub (HTTP 404). Verifica usuario, repositorio o ruta del workflow. ${apiMessage}`.trim(),
      { status }
    );
  }
  if (status === 409) {
    return new GitHubApiError(
      `Conflicto de versión/rama en GitHub (HTTP 409). ${apiMessage}`.trim(),
      { status }
    );
  }
  if (status === 422) {
    const rawDetail = apiDetails || apiMessage || 'SHA faltante o parámetro inválido';
    const isWorkflowExpressionErr =
      /failed to parse workflow|unrecognized named-value/i.test(rawDetail);
    return new GitHubApiError(
      isWorkflowExpressionErr
        ? `Validación rechazada por GitHub (HTTP 422): ${rawDetail}. Re-parchea el proyecto para mover cualquier "secrets.*" desde "if:" hacia "env:" del step.`
        : `Validación rechazada por GitHub (HTTP 422): ${rawDetail}`,
      { status }
    );
  }

  return new GitHubApiError(
    `${apiMessage || 'Error en GitHub API'} (HTTP ${status})${
      apiDetails ? `: ${apiDetails}` : ''
    }`,
    { status, retryAfterMs }
  );
}

async function formatGitHubHttpError(response: Response): Promise<string> {
  const err = await buildGitHubHttpError(response);
  return err.message;
}

function base64ToUint8Array(base64: string): Uint8Array {
  if (!base64) return new Uint8Array(0);
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function buildSyntheticResponse(payload: {
  status: number;
  statusText?: string;
  headers?: Record<string, string>;
  bodyBase64?: string;
}): Response {
  const status = payload.status || 500;
  const responseHeaders = new Headers(payload.headers ?? {});
  const noBodyStatus = status === 204 || status === 205 || status === 304;
  if (noBodyStatus) {
    return new Response(null, {
      status,
      statusText: payload.statusText || '',
      headers: responseHeaders,
    });
  }
  const rawBytes = base64ToUint8Array(payload.bodyBase64 || '');
  const arrayBuffer = rawBytes.buffer.slice(
    rawBytes.byteOffset,
    rawBytes.byteOffset + rawBytes.byteLength
  ) as ArrayBuffer;
  return new Response(arrayBuffer, {
    status,
    statusText: payload.statusText || '',
    headers: responseHeaders,
  });
}

function normalizeHeaderRecord(headers?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (headers instanceof Headers) {
    headers.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  if (Array.isArray(headers)) {
    for (const [k, v] of headers) {
      out[k] = v;
    }
    return out;
  }
  for (const [k, v] of Object.entries(headers)) {
    if (typeof v === 'string') {
      out[k] = v;
    }
  }
  return out;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const externalSignal = init.signal;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timerId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new Error(
        `Tiempo de espera agotado (${Math.round(timeoutMs / 1000)}s) conectando con GitHub API.`
      );
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function isRetryableTransientStatus(method: string, status: number): boolean {
  const isSafeMethod = method === 'GET' || method === 'HEAD';
  return isSafeMethod && (status === 502 || status === 503 || status === 504);
}

function createAbortError(message = 'Operación cancelada por el usuario.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

function throwIfSignalAborted(signal?: AbortSignal | null): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

export interface GitHubTransportOptions {
  timeoutMs?: number;
  preferredTransport?: 'auto' | GitHubTransportKind;
  signal?: AbortSignal;
}

function canAttemptLocalNodeProxy(): boolean {
  if (typeof window === 'undefined') return false;
  if (isCapacitorNativeEnvironment()) return false;
  if (cachedLocalProxyAvailability === false) return false;
  return (
    window.location.protocol === 'http:' ||
    window.location.protocol === 'https:'
  );
}

async function tryBrowserFetchAttempt(
  url: string,
  init: RequestInit,
  method: string,
  timeoutMs: number,
  maxRetries: number,
  signal?: AbortSignal
): Promise<{
  response?: Response;
  errorMsg?: string;
  sawTimeout: boolean;
  sawTlsOrCert: boolean;
}> {
  let errorMsg: string | undefined;
  let sawTimeout = false;
  let sawTlsOrCert = false;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    throwIfSignalAborted(signal);
    try {
      const response = await fetchWithTimeout(
        url,
        signal ? { ...init, signal } : init,
        timeoutMs
      );
      if (isRetryableTransientStatus(method, response.status) && attempt < maxRetries) {
        await sleep(TRANSPORT_RETRY_DELAYS_MS[0], signal);
        continue;
      }
      return { response, sawTimeout, sawTlsOrCert };
    } catch (err) {
      if (signal?.aborted) {
        throw createAbortError();
      }
      const msg =
        err instanceof Error
          ? err.message || 'Failed to fetch'
          : String(err || 'Failed to fetch');
      errorMsg = msg;
      if (/tiempo de espera|timeout|abort/i.test(msg)) sawTimeout = true;
      if (/cert|ssl|tls|failed to fetch|load failed/i.test(msg)) sawTlsOrCert = true;
      if (attempt < maxRetries) {
        await sleep(TRANSPORT_RETRY_DELAYS_MS[0], signal);
      }
    }
  }

  return { errorMsg, sawTimeout, sawTlsOrCert };
}

async function tryElectronNodeHttps(
  url: string,
  method: string,
  headerMap: Record<string, string>,
  bodyBase64: string | null,
  signal?: AbortSignal
): Promise<{
  response?: Response;
  errorMsg?: string;
  sawTimeout: boolean;
  sawTlsOrCert: boolean;
}> {
  const bridge =
    typeof window !== 'undefined' ? window.autoBuilderDesktop?.githubRequest : undefined;
  if (!bridge) {
    return { sawTimeout: false, sawTlsOrCert: false };
  }

  let errorMsg: string | undefined;
  let sawTimeout = false;
  let sawTlsOrCert = false;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    throwIfSignalAborted(signal);
    try {
      const ipcResult = await bridge({
        url,
        method,
        headers: headerMap,
        bodyBase64,
      });
      throwIfSignalAborted(signal);
      if (ipcResult && typeof ipcResult.status === 'number' && !ipcResult.error) {
        if (isRetryableTransientStatus(method, ipcResult.status) && attempt === 0) {
          await sleep(TRANSPORT_RETRY_DELAYS_MS[0], signal);
          continue;
        }
        return {
          response: buildSyntheticResponse(ipcResult),
          sawTimeout,
          sawTlsOrCert,
        };
      }
      if (ipcResult?.error) {
        errorMsg = ipcResult.error;
        if (/tiempo de espera|timeout/i.test(ipcResult.error)) sawTimeout = true;
        if (/cert|ssl|tls/i.test(ipcResult.error)) sawTlsOrCert = true;
      }
    } catch (ipcErr) {
      if (isAbortError(ipcErr) || signal?.aborted) {
        throw createAbortError();
      }
      errorMsg = ipcErr instanceof Error ? ipcErr.message : errorMsg;
    }
    if (attempt === 0) {
      await sleep(TRANSPORT_RETRY_DELAYS_MS[0], signal);
    }
  }

  return { errorMsg, sawTimeout, sawTlsOrCert };
}

async function tryLocalNodeProxy(
  url: string,
  method: string,
  headerMap: Record<string, string>,
  bodyBase64: string | null,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{
  response?: Response;
  errorMsg?: string;
  sawTimeout: boolean;
  sawTlsOrCert: boolean;
}> {
  let errorMsg: string | undefined;
  let sawTimeout = false;
  let sawTlsOrCert = false;

  for (let attempt = 0; attempt <= 1; attempt += 1) {
    throwIfSignalAborted(signal);
    try {
      const proxyResp = await fetchWithTimeout(
        '/api/github-proxy',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url,
            method,
            headers: headerMap,
            bodyBase64,
            timeoutMs,
          }),
          ...(signal ? { signal } : {}),
        },
        timeoutMs + 4_000
      );
      const contentType = proxyResp.headers.get('content-type') || '';
      if (proxyResp.status === 404 || !contentType.includes('application/json')) {
        // Static deployment or environment without Express backend proxy
        cachedLocalProxyAvailability = false;
        break;
      }

      cachedLocalProxyAvailability = true;
      const proxyData = (await proxyResp.json()) as {
        status?: number;
        statusText?: string;
        headers?: Record<string, string>;
        bodyBase64?: string;
        error?: string;
        errorType?: string;
      };
      if (proxyResp.ok && typeof proxyData.status === 'number') {
        if (isRetryableTransientStatus(method, proxyData.status) && attempt === 0) {
          await sleep(TRANSPORT_RETRY_DELAYS_MS[0], signal);
          continue;
        }
        return {
          response: buildSyntheticResponse({
            status: proxyData.status,
            statusText: proxyData.statusText,
            headers: proxyData.headers,
            bodyBase64: proxyData.bodyBase64,
          }),
          sawTimeout,
          sawTlsOrCert,
        };
      }
      if (proxyData?.error) {
        errorMsg = proxyData.error;
        if (proxyData.errorType === 'timeout') sawTimeout = true;
        if (proxyData.errorType === 'tls_or_cert') sawTlsOrCert = true;
      }
    } catch (proxyErr) {
      if (isAbortError(proxyErr) || signal?.aborted) {
        throw createAbortError();
      }
      if (proxyErr instanceof Error) {
        if (/tiempo de espera/i.test(proxyErr.message)) {
          errorMsg = proxyErr.message;
          sawTimeout = true;
        } else {
          errorMsg = proxyErr.message || errorMsg;
        }
      }
    }
    if (attempt === 0) {
      await sleep(TRANSPORT_RETRY_DELAYS_MS[0], signal);
    }
  }

  return { errorMsg, sawTimeout, sawTlsOrCert };
}

async function executeGitHubTransport(
  url: string,
  init: RequestInit = {},
  options?: GitHubTransportOptions
): Promise<{ response: Response; transport: GitHubTransportKind }> {
  const signal = options?.signal ?? (init.signal ?? undefined);
  throwIfSignalAborted(signal);

  const attemptedTransports: GitHubTransportKind[] = [];
  let lastErrorMsg = 'Failed to fetch';
  let sawTimeout = false;
  let sawTlsOrCert = false;
  const method = String(init.method || 'GET').toUpperCase();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
  const preferred = options?.preferredTransport ?? 'auto';

  const headerMap = normalizeHeaderRecord(init.headers);
  const bodyBase64 =
    typeof init.body === 'string' && init.body.length > 0
      ? textToBase64(init.body)
      : null;

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const hasElectronBridge =
    typeof window !== 'undefined' && Boolean(window.autoBuilderDesktop?.githubRequest);
  const isWin7Desktop =
    Boolean(typeof window !== 'undefined' && window.autoBuilderDesktop?.isWindows7) ||
    /Windows NT 6\.1/i.test(ua);
  const isFileProtocol =
    typeof window !== 'undefined' && window.location.protocol === 'file:';

  // Construye orden óptimo de transportes para evitar esperas largas o bloqueos en Win7 .exe
  let order: GitHubTransportKind[];
  if (preferred === 'local_node_proxy') {
    order = ['local_node_proxy', 'browser_fetch'];
    if (hasElectronBridge) order.push('electron_node_https');
  } else if (preferred === 'electron_node_https' && hasElectronBridge) {
    order = ['electron_node_https', 'browser_fetch'];
    if (canAttemptLocalNodeProxy()) order.push('local_node_proxy');
  } else if (hasElectronBridge && (isWin7Desktop || isFileProtocol)) {
    // En .exe de escritorio (especialmente Win7), usar el puente nativo Node HTTPS primero evita colgarse en TLS del WebView
    order = ['electron_node_https', 'browser_fetch'];
    if (canAttemptLocalNodeProxy()) order.push('local_node_proxy');
  } else {
    order = ['browser_fetch'];
    if (hasElectronBridge) order.push('electron_node_https');
    if (canAttemptLocalNodeProxy()) order.push('local_node_proxy');
  }

  for (const transport of order) {
    throwIfSignalAborted(signal);
    if (transport === 'electron_node_https') {
      if (!hasElectronBridge) continue;
      attemptedTransports.push('electron_node_https');
      const res = await tryElectronNodeHttps(url, method, headerMap, bodyBase64, signal);
      if (res.response) {
        return { response: res.response, transport: 'electron_node_https' };
      }
      if (res.errorMsg) lastErrorMsg = res.errorMsg;
      sawTimeout = sawTimeout || res.sawTimeout;
      sawTlsOrCert = sawTlsOrCert || res.sawTlsOrCert;
    } else if (transport === 'local_node_proxy') {
      if (!canAttemptLocalNodeProxy() && preferred !== 'local_node_proxy') continue;
      attemptedTransports.push('local_node_proxy');
      const res = await tryLocalNodeProxy(
        url,
        method,
        headerMap,
        bodyBase64,
        timeoutMs,
        signal
      );
      if (res.response) {
        return { response: res.response, transport: 'local_node_proxy' };
      }
      if (res.errorMsg) lastErrorMsg = res.errorMsg;
      sawTimeout = sawTimeout || res.sawTimeout;
      sawTlsOrCert = sawTlsOrCert || res.sawTlsOrCert;
    } else {
      attemptedTransports.push('browser_fetch');
      const hasFallbackReady =
        hasElectronBridge || canAttemptLocalNodeProxy();
      const res = await tryBrowserFetchAttempt(
        url,
        init,
        method,
        timeoutMs,
        // Si hay respaldo Node/.exe disponible, pasar de inmediato al primer fallo sin duplicar esperas
        hasFallbackReady ? 0 : 1,
        signal
      );
      if (res.response) {
        return { response: res.response, transport: 'browser_fetch' };
      }
      if (res.errorMsg) lastErrorMsg = res.errorMsg;
      sawTimeout = sawTimeout || res.sawTimeout;
      sawTlsOrCert = sawTlsOrCert || res.sawTlsOrCert;
    }
  }

  const isWin7Suspected =
    isWin7Desktop ||
    sawTlsOrCert ||
    /CERT|SSL|TLS|Failed to fetch|Load failed/i.test(lastErrorMsg);

  const errorCategory: GitHubNetworkErrorCategory =
    sawTlsOrCert || /CERT|SSL|TLS/i.test(lastErrorMsg)
      ? 'tls_or_cert'
      : sawTimeout
      ? 'timeout'
      : 'network_blocked';

  throw new GitHubNetworkError({
    rawCause: lastErrorMsg,
    attemptedTransports,
    isLikelyWin7TlsIssue: isWin7Suspected,
    errorCategory,
  });
}

async function githubFetchJsonWithTransport<T>(
  url: string,
  token: string,
  init?: RequestInit,
  options?: GitHubTransportOptions
): Promise<{ data: T; response: Response; transport: GitHubTransportKind }> {
  const { response, transport } = await executeGitHubTransport(
    url,
    {
      ...init,
      headers: buildHeaders(
        token,
        init?.headers as Record<string, string> | undefined
      ),
    },
    options
  );

  if (!response.ok) {
    throw await buildGitHubHttpError(response);
  }

  if (response.status === 204) {
    return { data: undefined as T, response, transport };
  }
  return { data: (await response.json()) as T, response, transport };
}

async function githubFetchJson<T>(
  url: string,
  token: string,
  init?: RequestInit,
  options?: GitHubTransportOptions
): Promise<T> {
  const { data } = await githubFetchJsonWithTransport<T>(
    url,
    token,
    init,
    options
  );
  return data;
}

function encodeRepoPath(filePath: string): string {
  return filePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x4000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function textToBase64(text: string): string {
  return uint8ArrayToBase64(new TextEncoder().encode(text));
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface RepoVerificationResult {
  fullName: string;
  defaultBranch: string;
  isPrivate: boolean;
  transportUsed?: GitHubTransportKind;
}

export type RepoSigningSecretStatus = 'configured' | 'missing' | 'unknown';

export function sanitizeApkSlug(raw: string): string {
  return (
    String(raw || '')
      .toLowerCase()
      .replace(/^@[^/]+\//, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'autobuilder-app'
  );
}

export function buildUniqueApkFileName(params: {
  appName?: string;
  slug?: string;
  versionName?: string;
  versionCode?: number;
  buildType?: 'debug' | 'release';
}): string {
  const slug = sanitizeApkSlug(params.slug || params.appName || 'autobuilder-app');
  const versionName = normalizeApkVersionName(params.versionName, '1.0.0');
  const versionCode = normalizeApkVersionCode(params.versionCode, 1);
  const variant = params.buildType === 'release' ? 'release' : 'debug';
  return `${slug}-v${versionName}-b${versionCode}-${variant}.apk`;
}

export async function checkRepoSigningSecrets(config: GitHubEngineConfig): Promise<{
  status: RepoSigningSecretStatus;
  hasKeystoreSecret: boolean;
  secretNames: string[];
}> {
  try {
    const clean = sanitizeGitHubEngineConfig(config);
    const owner = encodeURIComponent(clean.owner);
    const repo = encodeURIComponent(clean.repo);
    const { response } = await executeGitHubTransport(
      `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/secrets?per_page=100&_t=${Date.now()}`,
      {
        headers: buildHeaders(clean.token),
      }
    );
    if (!response.ok) {
      return { status: 'unknown', hasKeystoreSecret: false, secretNames: [] };
    }
    const data = (await response.json()) as {
      secrets?: Array<{ name?: string }>;
    };
    const secretNames = (data.secrets ?? [])
      .map((s) => (s.name || '').trim())
      .filter(Boolean);
    const hasKeystoreSecret = secretNames.includes('ANDROID_KEYSTORE_BASE64');
    return {
      status: hasKeystoreSecret ? 'configured' : 'missing',
      hasKeystoreSecret,
      secretNames,
    };
  } catch {
    return { status: 'unknown', hasKeystoreSecret: false, secretNames: [] };
  }
}

export interface GitHubAuthVerificationResult {
  config: GitHubEngineConfig;
  profile: GitHubSessionProfile;
  repoStatus: 'verified' | 'missing_or_inaccessible' | 'not_checked';
  repoFullName: string | null;
  defaultBranch: string;
  isPrivate: boolean;
  warningMessage: string | null;
}

export async function authenticateAndVerifyGitHub(
  rawConfig: Partial<GitHubEngineConfig>,
  options?: GitHubTransportOptions & { skipRepoCheck?: boolean }
): Promise<GitHubAuthVerificationResult> {
  const cleanPartial = sanitizeGitHubEngineConfig(rawConfig);
  if (!cleanPartial.token) {
    throw new Error('Ingresa tu GitHub Personal Access Token (PAT) para iniciar sesión.');
  }

  // 1. Autentica la cuenta de GitHub y detecta usuario/scopes automáticamente con el PAT
  const {
    data: userData,
    response: userResponse,
    transport,
  } = await githubFetchJsonWithTransport<{
    login: string;
    name?: string | null;
    avatar_url?: string | null;
  }>(`${GITHUB_API_BASE}/user`, cleanPartial.token, undefined, options);

  const scopesRaw = userResponse.headers.get('x-oauth-scopes') || '';
  const scopes = scopesRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const resolvedOwner = cleanPartial.owner || userData.login;
  const resolvedRepo = cleanPartial.repo || 'auto-compiler-vault';
  const resolvedConfig: GitHubEngineConfig = {
    owner: resolvedOwner,
    repo: resolvedRepo,
    token: cleanPartial.token,
  };

  // Classic PATs expose X-OAuth-Scopes; Fine-grained PATs omit that header (empty string)
  const hasScopesHeader = scopesRaw.trim().length > 0;
  const hasRepoScope = !hasScopesHeader || scopes.includes('repo') || scopes.includes('public_repo');
  const hasWorkflowScope = !hasScopesHeader || scopes.includes('workflow');

  const profile: GitHubSessionProfile = {
    login: userData.login,
    name: userData.name ?? null,
    avatarUrl: userData.avatar_url ?? null,
    scopes,
    hasRepoScope,
    hasWorkflowScope,
    transportUsed: transport,
    verifiedAt: new Date().toISOString(),
    offlineSaved: false,
  };

  if (options?.skipRepoCheck) {
    return {
      config: resolvedConfig,
      profile,
      repoStatus: 'not_checked',
      repoFullName: `${resolvedOwner}/${resolvedRepo}`,
      defaultBranch: 'main',
      isPrivate: false,
      warningMessage:
        hasScopesHeader && (!hasRepoScope || !hasWorkflowScope)
          ? `Sesión iniciada como @${userData.login}, pero revisa que tu PAT incluya los scopes "repo" y "workflow".`
          : null,
    };
  }

  // 2. Verifica el repositorio compilador sin perder la autenticación del usuario si el repo falta
  const ownerEncoded = encodeURIComponent(resolvedOwner);
  const repoEncoded = encodeURIComponent(resolvedRepo);
  try {
    const repoResult = await githubFetchJsonWithTransport<{
      full_name: string;
      default_branch: string;
      private: boolean;
      permissions?: { push?: boolean };
    }>(
      `${GITHUB_API_BASE}/repos/${ownerEncoded}/${repoEncoded}`,
      resolvedConfig.token,
      undefined,
      options
    );

    if (repoResult.data.permissions && repoResult.data.permissions.push === false) {
      return {
        config: resolvedConfig,
        profile: { ...profile, transportUsed: repoResult.transport },
        repoStatus: 'missing_or_inaccessible',
        repoFullName: repoResult.data.full_name,
        defaultBranch: repoResult.data.default_branch || 'main',
        isPrivate: Boolean(repoResult.data.private),
        warningMessage: `Sesión iniciada como @${userData.login}, pero el token no tiene permiso de escritura (push) sobre "${repoResult.data.full_name}".`,
      };
    }

    const scopeWarn =
      hasScopesHeader && (!hasRepoScope || !hasWorkflowScope)
        ? `Tu PAT no reporta ambos scopes "repo" y "workflow" (detectados: ${scopes.join(', ') || 'ninguno'}).`
        : null;

    return {
      config: resolvedConfig,
      profile: { ...profile, transportUsed: repoResult.transport },
      repoStatus: 'verified',
      repoFullName: repoResult.data.full_name,
      defaultBranch: repoResult.data.default_branch || 'main',
      isPrivate: Boolean(repoResult.data.private),
      warningMessage: scopeWarn,
    };
  } catch (repoErr) {
    if (repoErr instanceof GitHubApiError && (repoErr.status === 404 || repoErr.status === 403)) {
      return {
        config: resolvedConfig,
        profile,
        repoStatus: 'missing_or_inaccessible',
        repoFullName: `${resolvedOwner}/${resolvedRepo}`,
        defaultBranch: 'main',
        isPrivate: false,
        warningMessage:
          repoErr.status === 404
            ? `Sesión verificada como @${userData.login}, pero aún no existe o no es accesible "${resolvedOwner}/${resolvedRepo}". Créalo en GitHub o corrige el nombre.`
            : `Sesión verificada como @${userData.login}, pero falta acceso al repositorio "${resolvedOwner}/${resolvedRepo}" (HTTP 403).`,
      };
    }
    throw repoErr;
  }
}

export async function verifyGitHubRepository(
  config: GitHubEngineConfig,
  options?: GitHubTransportOptions
): Promise<RepoVerificationResult> {
  const clean = requireSanitizedGitHubConfig(config);
  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);
  const { data, transport } = await githubFetchJsonWithTransport<{
    full_name: string;
    default_branch: string;
    private: boolean;
    permissions?: { push?: boolean };
  }>(`${GITHUB_API_BASE}/repos/${owner}/${repo}`, clean.token, undefined, options);

  if (data.permissions && data.permissions.push === false) {
    throw new Error(
      'El token no tiene permiso de escritura (push) sobre este repositorio.'
    );
  }

  return {
    fullName: data.full_name,
    defaultBranch: data.default_branch || 'main',
    isPrivate: Boolean(data.private),
    transportUsed: transport,
  };
}

async function getExistingFileSha(
  config: GitHubEngineConfig,
  filePath: string,
  branch: string
): Promise<string | undefined> {
  const clean = sanitizeGitHubEngineConfig(config);
  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${encodeRepoPath(
    filePath
  )}?ref=${encodeURIComponent(branch)}&_t=${Date.now()}`;

  const { response } = await executeGitHubTransport(url, {
    headers: buildHeaders(clean.token),
  });

  if (response.status === 404) {
    return undefined;
  }
  if (!response.ok) {
    throw new Error(await formatGitHubHttpError(response));
  }
  const data = (await response.json()) as { sha?: string };
  return data.sha;
}

export async function createBuildBranch(
  config: GitHubEngineConfig,
  defaultBranch: string,
  projectName: string
): Promise<string> {
  const clean = requireSanitizedGitHubConfig(config);
  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);

  let baseSha: string | null = null;
  const refUrl = `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(
    defaultBranch
  )}`;

  const refResponse = await githubWriteWithRateLimitRetry(
    async () => {
      const { response } = await executeGitHubTransport(refUrl, {
        headers: buildHeaders(clean.token),
      });
      return response;
    },
    `Error leyendo rama base "${defaultBranch}"`
  );

  if (refResponse.ok) {
    const refData = (await refResponse.json()) as { object?: { sha?: string } };
    baseSha = refData.object?.sha ?? null;
  } else if (refResponse.status === 404 || refResponse.status === 409) {
    // Empty repository: initialize default branch with README.md
    const initUrl = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/README.md`;
    const initResult = await githubWriteWithRateLimitRetry(
      () =>
        githubFetchJson<{ commit: { sha: string } }>(initUrl, clean.token, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: 'chore: inicializar repositorio compilador [skip ci]',
            content: textToBase64('# AutoBuilder Compiler Vault\n'),
            branch: defaultBranch,
          }),
        }),
      'Error inicializando repositorio vacío'
    );
    baseSha = initResult.commit.sha;
  } else {
    throw await buildGitHubHttpError(refResponse);
  }

  if (!baseSha) {
    throw new Error('No se pudo obtener el SHA inicial del repositorio.');
  }

  const slug =
    projectName
      .toLowerCase()
      .replace(/^@[^/]+\//, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '') || 'proyecto';

  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');

  const newBranch = `build/${slug}-${stamp}`;

  await githubWriteWithRateLimitRetry(
    () =>
      githubFetchJson(
        `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/refs`,
        clean.token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ref: `refs/heads/${newBranch}`,
            sha: baseSha,
          }),
        }
      ),
    `Error creando rama ${newBranch}`
  );

  return newBranch;
}

export function validateWorkflowYamlForGitHub(workflowContent: string): void {
  const lines = workflowContent.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const isIfExpression = /^(?:-\s*)?if\s*:/.test(trimmed);
    if (isIfExpression && /\bsecrets\.[A-Za-z0-9_]+/i.test(trimmed)) {
      throw new Error(
        `El workflow contiene una expresión inválida para GitHub Actions en la línea ${i + 1} ("secrets.*" dentro de "if:"). Mapea el secreto en "env:" y compruébalo en el script con "if [ -n \\"$VAR\\" ]".`
      );
    }
  }
}

export async function ensureWorkflowOnDefaultBranch(
  config: GitHubEngineConfig,
  defaultBranch: string,
  workflowContent: string
): Promise<void> {
  validateWorkflowYamlForGitHub(workflowContent);

  const clean = requireSanitizedGitHubConfig(config);
  const workflowPath = '.github/workflows/build-release.yml';
  const existingSha = await githubWriteWithRateLimitRetry(
    () => getExistingFileSha(clean, workflowPath, defaultBranch),
    'Error verificando workflow en rama base'
  );
  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);

  await githubWriteWithRateLimitRetry(
    () =>
      githubFetchJson(
        `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${encodeRepoPath(workflowPath)}`,
        clean.token,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: 'chore: registrar workflow build-release.yml [skip ci]',
            content: textToBase64(workflowContent),
            branch: defaultBranch,
            ...(existingSha ? { sha: existingSha } : {}),
          }),
        }
      ),
    'Error registrando workflow build-release.yml'
  );
}

const MAX_SINGLE_BLOB_BYTES = 95 * 1024 * 1024;
const SMALL_UPLOAD_CONCURRENCY = 2;
const LARGE_UPLOAD_THRESHOLD = 60;
const MICRO_BATCH_THRESHOLD = 120;
const BATCH_COOLDOWN_EVERY = 20;
const BATCH_COOLDOWN_MS = 2500;
const BASE_PACE_MS_SMALL = 90;
const BASE_PACE_MS_MEDIUM = 180;
const BASE_PACE_MS_LARGE = 320; // 120+ / 200+ files: paced with micro-batch cooldowns to stay below GitHub secondary rate limits
const MAX_PACE_MS = 1500;
const MAX_BLOB_RETRY_ATTEMPTS = 9;
const SECONDARY_RATE_LIMIT_BACKOFF_MS = [
  10_000,
  20_000,
  35_000,
  50_000,
  70_000,
  90_000,
];
const TREE_BATCH_SIZE = 1500;

interface UploadPacerState {
  intervalMs: number;
  nextSlotAt: number;
  cooldownUntil: number;
  gateChain: Promise<void>;
}

function createUploadPacer(totalFiles: number): UploadPacerState {
  const initialInterval =
    totalFiles >= MICRO_BATCH_THRESHOLD
      ? BASE_PACE_MS_LARGE
      : totalFiles >= LARGE_UPLOAD_THRESHOLD
      ? BASE_PACE_MS_MEDIUM
      : BASE_PACE_MS_SMALL;

  return {
    intervalMs: initialInterval,
    nextSlotAt: 0,
    cooldownUntil: 0,
    gateChain: Promise.resolve(),
  };
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function computeContentDedupKey(
  bytes: Uint8Array
): Promise<{ key: string; strongHash: boolean }> {
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    try {
      const cleanBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer;
      const digest = await crypto.subtle.digest('SHA-256', cleanBuffer);
      const hashArray = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < hashArray.length; i += 1) {
        hex += hashArray[i].toString(16).padStart(2, '0');
      }
      return { key: `${bytes.byteLength}:${hex}`, strongHash: true };
    } catch {
      // Fallback below
    }
  }

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const step = Math.max(1, Math.floor(bytes.byteLength / 256));
  for (let i = 0; i < bytes.byteLength; i += step) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[bytes.byteLength - 1 - i];
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return {
    key: `${bytes.byteLength}:${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}`,
    strongHash: false,
  };
}

async function acquireUploadSlot(pacer: UploadPacerState): Promise<void> {
  const waitTurn = pacer.gateChain.then(async () => {
    const now = Date.now();
    const targetTime = Math.max(now, pacer.nextSlotAt, pacer.cooldownUntil);
    const waitMs = targetTime - now;
    pacer.nextSlotAt = targetTime + pacer.intervalMs;
    if (waitMs > 0) {
      await sleep(waitMs);
    }
  });
  pacer.gateChain = waitTurn.catch(() => undefined);
  await waitTurn;
}

function isRateLimitFailure(err: unknown): {
  isRateLimit: boolean;
  isSecondary: boolean;
  retryAfterMs: number | null;
  isNonRetryable: boolean;
} {
  if (err instanceof GitHubApiError) {
    const isSecondary =
      err.isSecondaryRateLimit ||
      err.status === 429 ||
      (err.status === 403 && /secondary rate limit|exceeded a secondary/i.test(err.message));
    const isRateLimit = isSecondary || err.isPrimaryRateLimit || err.status === 403;
    const isNonRetryable =
      err.status === 401 ||
      err.status === 404 ||
      err.status === 422 ||
      (err.status === 403 &&
        !isSecondary &&
        !err.isPrimaryRateLimit &&
        /permisos insuficientes/i.test(err.message));
    return {
      isRateLimit,
      isSecondary,
      retryAfterMs: err.retryAfterMs,
      isNonRetryable,
    };
  }

  const msg = err instanceof Error ? err.message : String(err || '');
  const isSecondary =
    /secondary rate limit|HTTP 429|límite secundario|too many requests/i.test(msg);
  const isRateLimit = isSecondary || /HTTP 403|límite.*peticiones/i.test(msg);
  const isNonRetryable =
    msg.includes('HTTP 401') ||
    msg.includes('HTTP 404') ||
    msg.includes('HTTP 422') ||
    (msg.includes('HTTP 403') && !isSecondary && /permisos insuficientes/i.test(msg));
  return { isRateLimit, isSecondary, retryAfterMs: null, isNonRetryable };
}

function computeBackoffWaitMs(attempt: number, err: unknown): number {
  const info = isRateLimitFailure(err);
  if (info.retryAfterMs && info.retryAfterMs > 0) {
    return info.retryAfterMs + Math.round(Math.random() * 1000);
  }
  if (info.isSecondary || info.isRateLimit) {
    const base =
      SECONDARY_RATE_LIMIT_BACKOFF_MS[
        Math.min(attempt, SECONDARY_RATE_LIMIT_BACKOFF_MS.length - 1)
      ];
    const jitter = Math.round(Math.random() * 1500);
    return base + jitter;
  }
  return Math.min(20_000, 1800 * (attempt + 1));
}

async function createGitBlobWithRetry(
  config: GitHubEngineConfig,
  owner: string,
  repo: string,
  file: PatchedProjectFile,
  pacer: UploadPacerState,
  onPauseNotify: (waitMs: number, attempt: number, reason: string) => void
): Promise<string> {
  if (file.bytes.byteLength > MAX_SINGLE_BLOB_BYTES) {
    throw new Error(
      `El archivo "${file.path}" pesa ${(
        file.bytes.byteLength /
        (1024 * 1024)
      ).toFixed(1)} MB y supera el límite de 95 MB por archivo de la API de GitHub.`
    );
  }

  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/blobs`;
  const payload = JSON.stringify({
    content: uint8ArrayToBase64(file.bytes),
    encoding: 'base64',
  });

  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < MAX_BLOB_RETRY_ATTEMPTS; attempt++) {
    await acquireUploadSlot(pacer);

    try {
      const result = await githubFetchJson<{ sha: string }>(
        url,
        cleanCredentialText(config.token),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        },
        { timeoutMs: BINARY_TRANSFER_TIMEOUT_MS }
      );
      return result.sha;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error('Error subiendo blob');
      const info = isRateLimitFailure(err);

      if (info.isNonRetryable || attempt >= MAX_BLOB_RETRY_ATTEMPTS - 1) {
        break;
      }

      const waitMs = computeBackoffWaitMs(attempt, err);
      if (info.isRateLimit) {
        pacer.intervalMs = Math.min(
          MAX_PACE_MS,
          Math.max(450, Math.round(pacer.intervalMs * 1.5))
        );
        pacer.cooldownUntil = Math.max(pacer.cooldownUntil, Date.now() + waitMs);
      }

      onPauseNotify(waitMs, attempt + 1, lastErr.message);
      await sleep(waitMs);
    }
  }
  throw lastErr ?? new Error('fallo de red al subir blob');
}

async function githubWriteWithRateLimitRetry<T>(
  action: () => Promise<T>,
  label: string
): Promise<T> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await action();
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(label);
      const info = isRateLimitFailure(err);
      if (info.isNonRetryable || attempt >= 4) {
        break;
      }
      const waitMs = computeBackoffWaitMs(attempt, err);
      await sleep(waitMs);
    }
  }
  throw lastErr ?? new Error(label);
}

export async function uploadFilesToBranch(
  config: GitHubEngineConfig,
  branch: string,
  files: PatchedProjectFile[],
  onProgress: (uploaded: number, total: number, currentPath: string) => void
): Promise<void> {
  const clean = requireSanitizedGitHubConfig(config);
  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);

  const refData = await githubFetchJson<{ object?: { sha?: string } }>(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(
      branch
    )}`,
    clean.token
  );
  const parentCommitSha = refData.object?.sha;
  if (!parentCommitSha) {
    throw new Error(`No se encontró el commit inicial de la rama "${branch}".`);
  }

  const totalFiles = files.length;
  const treeEntries: Array<{
    path: string;
    mode: '100644' | '100755';
    type: 'blob';
    sha: string;
  }> = new Array(totalFiles);

  const pacer = createUploadPacer(totalFiles);
  const blobDedupCache = new Map<
    string,
    { sha: string; bytes: Uint8Array; strongHash: boolean }
  >();
  let nextIndex = 0;
  let completedCount = 0;
  let uploadedNewBlobs = 0;
  let dedupHits = 0;
  const useMicroBatchCooldowns = totalFiles >= MICRO_BATCH_THRESHOLD;
  const estimatedBatches = Math.max(
    1,
    Math.ceil(totalFiles / BATCH_COOLDOWN_EVERY)
  );
  let abortedError: {
    filePath: string;
    fileIndex: number;
    reason: string;
  } | null = null;

  const worker = async () => {
    while (true) {
      if (abortedError) break;
      const currentIdx = nextIndex;
      nextIndex += 1;
      if (currentIdx >= totalFiles) break;

      const file = files[currentIdx];
      onProgress(completedCount, totalFiles, file.path);

      try {
        const { key, strongHash } = await computeContentDedupKey(file.bytes);
        const cached = blobDedupCache.get(key);
        let blobSha: string | null = null;

        if (cached && (strongHash || uint8ArraysEqual(cached.bytes, file.bytes))) {
          blobSha = cached.sha;
          dedupHits += 1;
        }

        if (!blobSha) {
          blobSha = await createGitBlobWithRetry(
            clean,
            owner,
            repo,
            file,
            pacer,
            (waitMs, attemptNum) => {
              const waitSec = Math.max(1, Math.ceil(waitMs / 1000));
              onProgress(
                completedCount,
                totalFiles,
                `${file.path} (pausa anti-403 GitHub ${waitSec}s, reintento ${attemptNum}/${MAX_BLOB_RETRY_ATTEMPTS})`
              );
            }
          );

          blobDedupCache.set(key, {
            sha: blobSha,
            bytes: file.bytes,
            strongHash,
          });
          uploadedNewBlobs += 1;
        }

        treeEntries[currentIdx] = {
          path: file.path,
          mode: file.path === 'android/gradlew' ? '100755' : '100644',
          type: 'blob',
          sha: blobSha,
        };

        completedCount += 1;
        onProgress(
          completedCount,
          totalFiles,
          dedupHits > 0 && blobSha === cached?.sha
            ? `${file.path} (deduplicado)`
            : file.path
        );

        if (
          useMicroBatchCooldowns &&
          uploadedNewBlobs > 0 &&
          uploadedNewBlobs % BATCH_COOLDOWN_EVERY === 0 &&
          completedCount < totalFiles
        ) {
          const currentBatch = Math.min(
            estimatedBatches,
            Math.ceil(completedCount / BATCH_COOLDOWN_EVERY)
          );
          onProgress(
            completedCount,
            totalFiles,
            `Lote ${currentBatch}/${estimatedBatches} completado — pausa preventiva anti-403 (2.5s)...`
          );
          await sleep(BATCH_COOLDOWN_MS);
        }
      } catch (err) {
        if (!abortedError) {
          abortedError = {
            filePath: file.path,
            fileIndex: currentIdx + 1,
            reason: err instanceof Error ? err.message : 'Fallo de red o API GitHub',
          };
        }
        break;
      }
    }
  };

  // Sequential pacing for large projects (60+ files) avoids GitHub secondary rate limits on POST /git/blobs
  const concurrency =
    totalFiles >= LARGE_UPLOAD_THRESHOLD
      ? 1
      : Math.min(SMALL_UPLOAD_CONCURRENCY, Math.max(totalFiles, 1));

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  if (abortedError) {
    const failedInfo = abortedError as {
      filePath: string;
      fileIndex: number;
      reason: string;
    };
    const missingCount = Math.max(0, totalFiles - completedCount);
    throw new Error(
      `Subida detenida en el archivo ${completedCount + 1}/${totalFiles} ("${failedInfo.filePath}"). Se procesaron ${completedCount} de ${totalFiles} archivos (${dedupHits} reutilizados por hash); faltaron ${missingCount} archivo(s) por subir. Motivo: ${failedInfo.reason}`
    );
  }

  let currentTreeSha: string | undefined;
  for (let start = 0; start < treeEntries.length; start += TREE_BATCH_SIZE) {
    const batch = treeEntries.slice(start, start + TREE_BATCH_SIZE);
    const treeResult = await githubWriteWithRateLimitRetry(
      () =>
        githubFetchJson<{ sha: string }>(
          `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/trees`,
          clean.token,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(currentTreeSha ? { base_tree: currentTreeSha } : {}),
              tree: batch,
            }),
          }
        ),
      'Error construyendo árbol Git en GitHub'
    );
    currentTreeSha = treeResult.sha;
  }

  if (!currentTreeSha) {
    throw new Error('No se pudo construir el árbol Git del proyecto.');
  }

  const commitResult = await githubWriteWithRateLimitRetry(
    () =>
      githubFetchJson<{ sha: string }>(
        `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/commits`,
        clean.token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: 'chore: ensamblado completo AutoBuilder Studio [skip ci]',
            tree: currentTreeSha,
            parents: [parentCommitSha],
          }),
        }
      ),
    'Error creando commit en GitHub'
  );

  await githubWriteWithRateLimitRetry(
    () =>
      githubFetchJson(
        `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(
          branch
        )}`,
        clean.token,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sha: commitResult.sha,
            force: true,
          }),
        }
      ),
    'Error actualizando referencia de rama en GitHub'
  );
}

const PRECOMPRESSED_ASSET_REGEX =
  /\.(png|jpe?g|webp|gif|avif|mp3|ogg|m4a|aac|flac|opus|mp4|webm|mov|woff2|zip|apk|exe)$/i;

export async function downloadAssembledProjectZip(
  files: PatchedProjectFile[],
  artifactPrefix: string,
  versionMeta?: { versionName?: string; versionCode?: number }
): Promise<string> {
  const zip = new JSZip();
  for (const file of files) {
    const isMediaOrArchive = PRECOMPRESSED_ASSET_REGEX.test(file.path);
    zip.file(file.path, file.bytes, {
      unixPermissions: file.path === 'android/gradlew' ? '755' : undefined,
      compression: isMediaOrArchive ? 'STORE' : 'DEFLATE',
      compressionOptions: isMediaOrArchive ? undefined : { level: 3 },
    });
  }

  const blob = await zip.generateAsync({
    type: 'blob',
  });

  const cleanVersion = normalizeApkVersionName(versionMeta?.versionName, '1.0.0');
  const cleanCode = normalizeApkVersionCode(versionMeta?.versionCode, 1);
  const versionSuffix = `-v${cleanVersion}-b${cleanCode}`;

  const downloadName = `${artifactPrefix}${versionSuffix}-ensamblado.zip`;
  await saveCompiledFile({
    blob,
    fileName: downloadName,
    mimeType: 'application/zip',
    dialogTitle: `Guardar proyecto ensamblado (${downloadName})`,
  });

  return downloadName;
}

export async function dispatchBuildWorkflow(
  config: GitHubEngineConfig,
  branch: string
): Promise<void> {
  const clean = requireSanitizedGitHubConfig(config);
  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/workflows/build-release.yml/dispatches`;

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await githubFetchJson<void>(url, clean.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: branch }),
      });
      return;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Error al disparar workflow');
      const info = isRateLimitFailure(err);
      if (info.isNonRetryable || attempt >= 3) {
        break;
      }
      await sleep(1500);
    }
  }
  throw lastError ?? new Error('No se pudo disparar build-release.yml.');
}

export interface WorkflowRunDetails {
  id: number;
  htmlUrl: string;
  status: string;
  conclusion: string | null;
  jobs: WorkflowJobInfo[];
}

export async function findLatestRunForBranch(
  config: GitHubEngineConfig,
  branch: string
): Promise<WorkflowRunDetails | null> {
  const clean = requireSanitizedGitHubConfig(config);
  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/runs?branch=${encodeURIComponent(
    branch
  )}&per_page=5&_t=${Date.now()}`;

  const data = await githubFetchJson<{
    workflow_runs: Array<{
      id: number;
      html_url: string;
      status: string;
      conclusion: string | null;
    }>;
  }>(url, clean.token);

  const run = data.workflow_runs?.[0];
  if (!run) return null;

  const jobs = await fetchRunJobs(clean, run.id);
  return {
    id: run.id,
    htmlUrl: run.html_url,
    status: run.status,
    conclusion: run.conclusion,
    jobs,
  };
}

export async function fetchRunJobs(
  config: GitHubEngineConfig,
  runId: number,
  strict = false
): Promise<WorkflowJobInfo[]> {
  const clean = requireSanitizedGitHubConfig(config);
  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/runs/${runId}/jobs?_t=${Date.now()}`;

  try {
    const data = await githubFetchJson<{
      jobs: Array<{
        id: number;
        name: string;
        html_url: string;
        status: string;
        conclusion: string | null;
        steps?: Array<{
          number: number;
          name: string;
          status: string;
          conclusion: string | null;
        }>;
      }>;
    }>(url, clean.token);

    return (data.jobs ?? []).map((job) => ({
      id: job.id,
      name: job.name,
      htmlUrl: job.html_url,
      status: job.status,
      conclusion: job.conclusion,
      steps: (job.steps ?? []).map((step) => ({
        number: step.number,
        name: step.name,
        status: step.status,
        conclusion: step.conclusion,
      })),
    }));
  } catch (err) {
    if (strict) {
      throw err;
    }
    return [];
  }
}

function stripAnsiCodes(input: string): string {
  // Remove ANSI color/formatting escape codes cleanly
  return input.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '').replace(/\r/g, '');
}

export function extractRelevantLogLines(rawLog: string): string {
  const cleaned = stripAnsiCodes(rawLog);
  const allLines = cleaned
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);

  if (allLines.length === 0) {
    return 'El registro de GitHub Actions no devolvió líneas de texto.';
  }

  const errorPattern =
    /\b(error|err!|failed|exception|fatal|cannot find|syntaxerror|typeerror|referenceerror)\b|npm err!|exit code [1-9]\d*|process completed with exit code [1-9]\d*|FAILURE:/i;

  const tailStart = Math.max(0, allLines.length - 100);
  const selectedIndices = new Set<number>();

  for (let i = 0; i < tailStart; i++) {
    if (errorPattern.test(allLines[i])) {
      if (i > 0) selectedIndices.add(i - 1);
      selectedIndices.add(i);
      if (i + 1 < tailStart) selectedIndices.add(i + 1);
    }
  }

  const earlierErrorIndices = Array.from(selectedIndices)
    .sort((a, b) => a - b)
    .slice(0, 20);

  const tailLines = allLines.slice(tailStart);

  if (earlierErrorIndices.length > 0) {
    const earlierLines = earlierErrorIndices.map((idx) => allLines[idx]);
    return [
      ...earlierLines,
      '--- Últimas líneas del registro ---',
      ...tailLines,
    ]
      .slice(-120)
      .join('\n');
  }

  return tailLines.join('\n');
}

export async function fetchJobFailureDiagnostics(
  config: GitHubEngineConfig,
  runId: number,
  fallbackJobs: WorkflowJobInfo[] = []
): Promise<JobErrorDiagnostic[]> {
  const clean = requireSanitizedGitHubConfig(config);
  let jobs: WorkflowJobInfo[] = [];
  try {
    jobs = await fetchRunJobs(clean, runId, true);
  } catch {
    jobs = fallbackJobs;
  }
  if (jobs.length === 0) {
    jobs = fallbackJobs;
  }

  const failedJobs = jobs.filter(
    (job) =>
      job.conclusion !== null &&
      job.conclusion !== 'success' &&
      job.conclusion !== 'skipped'
  );

  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);

  const diagnostics: JobErrorDiagnostic[] = [];

  for (const job of failedJobs) {
    const failedSteps = job.steps.filter(
      (step) =>
        step.conclusion === 'failure' ||
        (job.conclusion === 'cancelled' && step.conclusion === 'cancelled') ||
        (step.conclusion !== null &&
          step.conclusion !== 'success' &&
          step.conclusion !== 'skipped')
    );

    const logUrl = `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/jobs/${job.id}/logs`;

    let logExcerpt: string | null = null;
    let logFetchStatus: JobErrorDiagnostic['logFetchStatus'] = 'unavailable';
    let logErrorNote: string | null = null;

    try {
      const { response } = await executeGitHubTransport(
        logUrl,
        {
          headers: buildHeaders(clean.token),
        },
        { timeoutMs: BINARY_TRANSFER_TIMEOUT_MS }
      );

      if (response.ok) {
        const rawText = await response.text();
        logExcerpt = extractRelevantLogLines(rawText);
        logFetchStatus = 'loaded';
      } else {
        logFetchStatus = 'unavailable';
        logErrorNote = `GitHub respondió HTTP ${response.status} al solicitar el log del job.`;
      }
    } catch {
      // Browser fetch across 302 redirect to GitHub log storage can be blocked by CORS
      logFetchStatus = 'cors_blocked';
      logErrorNote =
        'El navegador bloqueó la descarga directa del archivo de log por política CORS de GitHub.';
    }

    diagnostics.push({
      jobId: job.id,
      jobName: job.name,
      jobHtmlUrl: job.htmlUrl,
      jobConclusion: job.conclusion ?? 'failure',
      failedSteps,
      logExcerpt,
      logFetchStatus,
      logErrorNote,
    });
  }

  return diagnostics;
}

export async function fetchRunStatusById(
  config: GitHubEngineConfig,
  runId: number
): Promise<WorkflowRunDetails> {
  const clean = requireSanitizedGitHubConfig(config);
  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/runs/${runId}?_t=${Date.now()}`;

  const run = await githubFetchJson<{
    id: number;
    html_url: string;
    status: string;
    conclusion: string | null;
  }>(url, clean.token);

  const jobs = await fetchRunJobs(clean, run.id);

  return {
    id: run.id,
    htmlUrl: run.html_url,
    status: run.status,
    conclusion: run.conclusion,
    jobs,
  };
}

export async function fetchRunArtifacts(
  config: GitHubEngineConfig,
  runId: number
): Promise<BuildArtifactInfo[]> {
  const clean = requireSanitizedGitHubConfig(config);
  const owner = encodeURIComponent(clean.owner);
  const repo = encodeURIComponent(clean.repo);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/runs/${runId}/artifacts?_t=${Date.now()}`;

  const data = await githubFetchJson<{
    artifacts: Array<{
      id: number;
      name: string;
      size_in_bytes: number;
      archive_download_url: string;
      expired: boolean;
    }>;
  }>(url, clean.token);

  return (data.artifacts ?? [])
    .filter((a) => !a.expired)
    .map((a) => {
      const lower = a.name.toLowerCase();
      let kind: BuildArtifactInfo['kind'] = 'other';
      const isLogsArtifact = /\blogs?\b/i.test(lower);
      if (
        !isLogsArtifact &&
        (lower.includes('apk') ||
          lower.includes('android') ||
          lower.includes('celular') ||
          /-v\d[\w.-]*-b\d+-(debug|release)/i.test(a.name))
      ) {
        kind = 'android';
      } else if (
        !isLogsArtifact &&
        (lower.includes('exe') ||
          lower.includes('pc') ||
          lower.includes('setup') ||
          lower.includes('windows'))
      ) {
        kind = 'windows';
      }
      return {
        id: a.id,
        name: a.name,
        sizeInBytes: a.size_in_bytes,
        archiveDownloadUrl: a.archive_download_url,
        kind,
      };
    });
}

export async function downloadDirectInstaller(
  config: GitHubEngineConfig,
  artifact: BuildArtifactInfo
): Promise<SavedFileRecord> {
  const clean = requireSanitizedGitHubConfig(config);
  const { response } = await executeGitHubTransport(
    artifact.archiveDownloadUrl,
    {
      headers: {
        Authorization: `Bearer ${clean.token}`,
        Accept: 'application/vnd.github+json',
      },
    },
    { timeoutMs: BINARY_TRANSFER_TIMEOUT_MS }
  );

  if (!response.ok) {
    throw new Error(
      `No se pudo descargar el artifact "${artifact.name}" (HTTP ${response.status}).`
    );
  }

  const archiveBlob = await response.blob();
  const preferredExt = artifact.kind === 'android' ? '.apk' : '.exe';

  let downloadBlob: Blob = archiveBlob;
  let downloadName = `${artifact.name}.zip`;

  try {
    const zip = await JSZip.loadAsync(archiveBlob);
    let matchedEntry: JSZip.JSZipObject | null = null;

    zip.forEach((_relPath, entry) => {
      if (!entry.dir && !matchedEntry && entry.name.toLowerCase().endsWith(preferredExt)) {
        matchedEntry = entry;
      }
    });

    if (matchedEntry) {
      const entryObj = matchedEntry as JSZip.JSZipObject;
      const rawBlob = await entryObj.async('blob');
      downloadBlob = new Blob([rawBlob], {
        type:
          preferredExt === '.apk'
            ? 'application/vnd.android.package-archive'
            : 'application/vnd.microsoft.portable-executable',
      });
      downloadName = entryObj.name.split('/').pop() || `${artifact.name}${preferredExt}`;
    }
  } catch {
    // Fallback to raw artifact archive if unzipping fails
  }

  const savedRecord = await saveCompiledFile({
    blob: downloadBlob,
    fileName: downloadName,
    mimeType: downloadBlob.type || undefined,
    dialogTitle:
      artifact.kind === 'android'
        ? `Guardar e instalar APK (${downloadName})`
        : `Guardar ejecutable PC (${downloadName})`,
  });

  return savedRecord;
}

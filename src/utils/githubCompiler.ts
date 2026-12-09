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

const STORAGE_KEY = 'autobuilder_github_engine_v1';
const GITHUB_API_BASE = 'https://api.github.com';

export function loadGitHubConfig(): GitHubEngineConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GitHubEngineConfig>;
    if (
      typeof parsed.token === 'string' &&
      parsed.token.trim() &&
      typeof parsed.owner === 'string' &&
      parsed.owner.trim() &&
      typeof parsed.repo === 'string' &&
      parsed.repo.trim()
    ) {
      return {
        token: parsed.token.trim(),
        owner: parsed.owner.trim(),
        repo: parsed.repo.trim(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveGitHubConfig(config: GitHubEngineConfig): void {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      token: config.token.trim(),
      owner: config.owner.trim(),
      repo: config.repo.trim(),
    })
  );
}

export function clearGitHubConfig(): void {
  localStorage.removeItem(STORAGE_KEY);
}

function buildHeaders(token: string, extra?: Record<string, string>): HeadersInit {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...extra,
  };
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

async function githubFetchJson<T>(
  url: string,
  token: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: 'no-store',
    headers: buildHeaders(
      token,
      init?.headers as Record<string, string> | undefined
    ),
  });

  if (!response.ok) {
    throw await buildGitHubHttpError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export interface RepoVerificationResult {
  fullName: string;
  defaultBranch: string;
  isPrivate: boolean;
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
    const owner = encodeURIComponent(config.owner.trim());
    const repo = encodeURIComponent(config.repo.trim());
    const response = await fetch(
      `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/secrets?per_page=100&_t=${Date.now()}`,
      {
        cache: 'no-store',
        headers: buildHeaders(config.token),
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

export async function verifyGitHubRepository(
  config: GitHubEngineConfig
): Promise<RepoVerificationResult> {
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const data = await githubFetchJson<{
    full_name: string;
    default_branch: string;
    private: boolean;
    permissions?: { push?: boolean };
  }>(`${GITHUB_API_BASE}/repos/${owner}/${repo}`, config.token);

  if (data.permissions && data.permissions.push === false) {
    throw new Error(
      'El token no tiene permiso de escritura (push) sobre este repositorio.'
    );
  }

  return {
    fullName: data.full_name,
    defaultBranch: data.default_branch || 'main',
    isPrivate: Boolean(data.private),
  };
}

async function getExistingFileSha(
  config: GitHubEngineConfig,
  filePath: string,
  branch: string
): Promise<string | undefined> {
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${encodeRepoPath(
    filePath
  )}?ref=${encodeURIComponent(branch)}&_t=${Date.now()}`;

  const response = await fetch(url, {
    cache: 'no-store',
    headers: buildHeaders(config.token),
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
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());

  let baseSha: string | null = null;
  const refUrl = `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(
    defaultBranch
  )}`;

  const refResponse = await githubWriteWithRateLimitRetry(
    () =>
      fetch(refUrl, {
        cache: 'no-store',
        headers: buildHeaders(config.token),
      }),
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
        githubFetchJson<{ commit: { sha: string } }>(initUrl, config.token, {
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
        config.token,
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

  const workflowPath = '.github/workflows/build-release.yml';
  const existingSha = await githubWriteWithRateLimitRetry(
    () => getExistingFileSha(config, workflowPath, defaultBranch),
    'Error verificando workflow en rama base'
  );
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());

  await githubWriteWithRateLimitRetry(
    () =>
      githubFetchJson(
        `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${encodeRepoPath(workflowPath)}`,
        config.token,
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
      const result = await githubFetchJson<{ sha: string }>(url, config.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });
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
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());

  const refData = await githubFetchJson<{ object?: { sha?: string } }>(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(
      branch
    )}`,
    config.token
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
            config,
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
          config.token,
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
        config.token,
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
        config.token,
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
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = downloadName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);

  return downloadName;
}

export async function dispatchBuildWorkflow(
  config: GitHubEngineConfig,
  branch: string
): Promise<void> {
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/workflows/build-release.yml/dispatches`;

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await githubFetchJson<void>(url, config.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: branch }),
      });
      return;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Error al disparar workflow');
      if (attempt < 3) {
        await sleep(1500);
      }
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
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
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
  }>(url, config.token);

  const run = data.workflow_runs?.[0];
  if (!run) return null;

  const jobs = await fetchRunJobs(config, run.id);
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
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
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
    }>(url, config.token);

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
  let jobs: WorkflowJobInfo[] = [];
  try {
    jobs = await fetchRunJobs(config, runId, true);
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

  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());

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
      const response = await fetch(logUrl, {
        cache: 'no-store',
        headers: buildHeaders(config.token),
      });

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
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/runs/${runId}?_t=${Date.now()}`;

  const run = await githubFetchJson<{
    id: number;
    html_url: string;
    status: string;
    conclusion: string | null;
  }>(url, config.token);

  const jobs = await fetchRunJobs(config, run.id);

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
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/runs/${runId}/artifacts?_t=${Date.now()}`;

  const data = await githubFetchJson<{
    artifacts: Array<{
      id: number;
      name: string;
      size_in_bytes: number;
      archive_download_url: string;
      expired: boolean;
    }>;
  }>(url, config.token);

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
): Promise<string> {
  const response = await fetch(artifact.archiveDownloadUrl, {
    headers: {
      Authorization: `Bearer ${config.token.trim()}`,
      Accept: 'application/vnd.github+json',
    },
  });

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

  const objectUrl = URL.createObjectURL(downloadBlob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = downloadName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);

  return downloadName;
}

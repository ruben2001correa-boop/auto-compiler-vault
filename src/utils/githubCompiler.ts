import JSZip from 'jszip';
import type {
  BuildArtifactInfo,
  GitHubEngineConfig,
  JobErrorDiagnostic,
  PatchedProjectFile,
  WorkflowJobInfo,
} from '../types/builder';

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

async function formatGitHubHttpError(response: Response): Promise<string> {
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

  if (status === 401) {
    return `Token de GitHub inválido o expirado (HTTP 401). ${apiMessage}`.trim();
  }
  if (status === 403) {
    if (remaining === '0') {
      return 'Límite de peticiones de la API de GitHub alcanzado (HTTP 403). Espera unos minutos o usa otro token.';
    }
    return `Permisos insuficientes en el token (HTTP 403). Verifica que tu PAT tenga los scopes "repo" y "workflow". ${apiMessage}`.trim();
  }
  if (status === 404) {
    return `Recurso no encontrado en GitHub (HTTP 404). Verifica usuario, repositorio o ruta del workflow. ${apiMessage}`.trim();
  }
  if (status === 409) {
    return `Conflicto de versión/rama en GitHub (HTTP 409). ${apiMessage}`.trim();
  }
  if (status === 422) {
    return `Validación rechazada por GitHub (HTTP 422): ${
      apiDetails || apiMessage || 'SHA faltante o parámetro inválido'
    }`;
  }

  return `${apiMessage || 'Error en GitHub API'} (HTTP ${status})${
    apiDetails ? `: ${apiDetails}` : ''
  }`;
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
    throw new Error(await formatGitHubHttpError(response));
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

  const refResponse = await fetch(refUrl, {
    cache: 'no-store',
    headers: buildHeaders(config.token),
  });

  if (refResponse.ok) {
    const refData = (await refResponse.json()) as { object?: { sha?: string } };
    baseSha = refData.object?.sha ?? null;
  } else if (refResponse.status === 404 || refResponse.status === 409) {
    // Empty repository: initialize default branch with README.md
    const initUrl = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/README.md`;
    const initResult = await githubFetchJson<{ commit: { sha: string } }>(
      initUrl,
      config.token,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'chore: inicializar repositorio compilador [skip ci]',
          content: textToBase64('# AutoBuilder Compiler Vault\n'),
          branch: defaultBranch,
        }),
      }
    );
    baseSha = initResult.commit.sha;
  } else {
    throw new Error(
      `No se pudo leer la rama base "${defaultBranch}" (HTTP ${refResponse.status}).`
    );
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

  await githubFetchJson(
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
  );

  return newBranch;
}

export async function ensureWorkflowOnDefaultBranch(
  config: GitHubEngineConfig,
  defaultBranch: string,
  workflowContent: string
): Promise<void> {
  const workflowPath = '.github/workflows/build-release.yml';
  const existingSha = await getExistingFileSha(config, workflowPath, defaultBranch);
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());

  await githubFetchJson(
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
  );
}

const MAX_SINGLE_BLOB_BYTES = 95 * 1024 * 1024;
const BLOB_UPLOAD_CONCURRENCY = 4;
const TREE_BATCH_SIZE = 1500;

async function createGitBlobWithRetry(
  config: GitHubEngineConfig,
  owner: string,
  repo: string,
  file: PatchedProjectFile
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
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const result = await githubFetchJson<{ sha: string }>(url, config.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });
      return result.sha;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error('Error subiendo blob');
      const msg = lastErr.message;
      const isNonRetryable =
        msg.includes('HTTP 401') ||
        msg.includes('HTTP 404') ||
        msg.includes('HTTP 422');
      if (isNonRetryable || attempt >= 4) {
        break;
      }
      await sleep(1500 * (attempt + 1));
    }
  }
  throw new Error(`Error al subir "${file.path}": ${lastErr?.message ?? 'fallo de red'}`);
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

  const treeEntries: Array<{
    path: string;
    mode: '100644' | '100755';
    type: 'blob';
    sha: string;
  }> = new Array(files.length);

  let nextIndex = 0;
  let completedCount = 0;

  const worker = async () => {
    while (true) {
      const currentIdx = nextIndex;
      nextIndex += 1;
      if (currentIdx >= files.length) break;

      const file = files[currentIdx];
      onProgress(completedCount, files.length, file.path);

      const blobSha = await createGitBlobWithRetry(config, owner, repo, file);
      treeEntries[currentIdx] = {
        path: file.path,
        mode: file.path === 'android/gradlew' ? '100755' : '100644',
        type: 'blob',
        sha: blobSha,
      };

      completedCount += 1;
      onProgress(completedCount, files.length, file.path);
    }
  };

  const workerCount = Math.min(BLOB_UPLOAD_CONCURRENCY, Math.max(files.length, 1));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  let currentTreeSha: string | undefined;
  for (let start = 0; start < treeEntries.length; start += TREE_BATCH_SIZE) {
    const batch = treeEntries.slice(start, start + TREE_BATCH_SIZE);
    const treeResult = await githubFetchJson<{ sha: string }>(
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
    );
    currentTreeSha = treeResult.sha;
  }

  if (!currentTreeSha) {
    throw new Error('No se pudo construir el árbol Git del proyecto.');
  }

  const commitResult = await githubFetchJson<{ sha: string }>(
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
  );

  await githubFetchJson(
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
  );
}

const PRECOMPRESSED_ASSET_REGEX =
  /\.(png|jpe?g|webp|gif|avif|mp3|ogg|m4a|aac|flac|opus|mp4|webm|mov|woff2|zip|apk|exe)$/i;

export async function downloadAssembledProjectZip(
  files: PatchedProjectFile[],
  artifactPrefix: string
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

  const downloadName = `${artifactPrefix}-ensamblado.zip`;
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
      if (lower.includes('apk') || lower.includes('android') || lower.includes('celular')) {
        kind = 'android';
      } else if (
        lower.includes('exe') ||
        lower.includes('pc') ||
        lower.includes('setup') ||
        lower.includes('windows')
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

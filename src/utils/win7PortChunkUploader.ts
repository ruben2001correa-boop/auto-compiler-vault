import { formatBytesReadable, readBlobSliceAsArrayBuffer, yieldToUiFrame } from './chunkedZip';
import { loadGitHubConfig } from './githubCompiler';
import {
  buildAndDownloadWin7PortZip,
  buildWin7PartsManifestJson,
  buildWin7ReassembleBatchScript,
  buildWin7ReassemblePs1Script,
  buildWin7ShimsBundleZipBlob,
  sanitizeWin7Slug,
  triggerWin7BrowserDownload,
} from './win7PortPackager';
import {
  buildWin7FileFingerprint,
  clearWin7UploadSession,
  normalizeWin7PortVersion,
  saveWin7UploadSession,
} from './win7PortPersistence';
import type {
  Win7ChunkPartMeta,
  Win7ChunkUploadProgress,
  Win7ChunkUploadSession,
  Win7LargeFileConfig,
  Win7PartsManifest,
  Win7PortAnalysisResult,
  Win7ShimOptions,
} from '../types/win7Port';

export interface FileChunkManifest {
  fileName: string;
  fileSize: number;
  chunkSize: number;
  totalChunks: number;
  createdAt: string;
}

export interface FileChunkSlice {
  index: number;
  totalChunks: number;
  start: number;
  end: number;
  size: number;
  blob: Blob;
}

export const DEFAULT_CHUNK_SIZE_BYTES = 256 * 1024 * 1024; // 256 MB por parte
export const CHUNK_THRESHOLD_BYTES = 2 * 1024 * 1024 * 1024; // Umbral automático: 2 GB
export const WIN7_RECOMMENDED_MAX_FILE_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB

export interface Win7ChunkExecutionControl {
  isPauseRequested?: () => boolean;
  abortController?: AbortController;
}

export interface Win7PortTransferOutcome {
  mode: 'direct' | 'chunked';
  paused: boolean;
  packageFileName: string;
  shimsArchiveName: string | null;
  manifestFileName: string | null;
  totalParts: number;
  chunkSizeBytes: number;
  thresholdBytes: number;
  appliedShimsSummary: string[];
  manifest: Win7PartsManifest | null;
  session: Win7ChunkUploadSession | null;
  releaseTag: string | null;
  releaseUrl: string | null;
}

export function shouldSplitLargeFile(
  fileSize: number,
  thresholdBytes: number = CHUNK_THRESHOLD_BYTES
): boolean {
  return fileSize > thresholdBytes;
}

export function shouldUseWin7ChunkedMode(
  fileSizeBytes: number,
  thresholdBytes: number = CHUNK_THRESHOLD_BYTES
): boolean {
  return shouldSplitLargeFile(fileSizeBytes, thresholdBytes);
}

export function createChunkManifest(
  file: File,
  chunkSize: number = DEFAULT_CHUNK_SIZE_BYTES
): FileChunkManifest {
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
  return {
    fileName: file.name,
    fileSize: file.size,
    chunkSize,
    totalChunks,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Extrae un único fragmento usando File.slice() para no cargar todo el archivo en RAM.
 */
export function getFileChunkSlice(
  file: File,
  chunkIndex: number,
  chunkSize: number = DEFAULT_CHUNK_SIZE_BYTES
): FileChunkSlice {
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
  const start = chunkIndex * chunkSize;
  const end = Math.min(start + chunkSize, file.size);
  const blob = file.slice(start, end);

  return {
    index: chunkIndex,
    totalChunks,
    start,
    end,
    size: blob.size,
    blob,
  };
}

/**
 * Sube un archivo grande parte por parte de forma secuencial con reintentos por fragmento.
 */
export async function uploadFileInSlices(
  file: File,
  uploadChunkFn: (chunk: FileChunkSlice, manifest: FileChunkManifest) => Promise<void>,
  options?: {
    chunkSize?: number;
    maxRetries?: number;
    startFromChunk?: number;
    onProgress?: (info: {
      currentChunk: number;
      totalChunks: number;
      uploadedBytes: number;
      totalBytes: number;
      percent: number;
    }) => void;
  }
): Promise<FileChunkManifest> {
  const chunkSize = options?.chunkSize ?? DEFAULT_CHUNK_SIZE_BYTES;
  const maxRetries = options?.maxRetries ?? 3;
  const manifest = createChunkManifest(file, chunkSize);
  const startChunk = Math.max(0, Math.min(options?.startFromChunk ?? 0, manifest.totalChunks - 1));

  for (let i = startChunk; i < manifest.totalChunks; i++) {
    const slice = getFileChunkSlice(file, i, chunkSize);
    let attempt = 0;
    let uploaded = false;

    while (!uploaded) {
      try {
        await uploadChunkFn(slice, manifest);
        uploaded = true;
      } catch {
        attempt += 1;
        if (attempt > maxRetries) {
          throw new Error(
            `Falló la subida de la parte ${i + 1} de ${manifest.totalChunks} tras ${maxRetries} reintentos.`
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      }
    }

    const uploadedBytes = Math.min((i + 1) * chunkSize, file.size);
    const percent = Math.round((uploadedBytes / Math.max(1, file.size)) * 100);

    options?.onProgress?.({
      currentChunk: i + 1,
      totalChunks: manifest.totalChunks,
      uploadedBytes,
      totalBytes: file.size,
      percent,
    });
  }

  return manifest;
}

export function formatPartIndexPad(partNumber: number, totalParts: number): {
  num: string;
  total: string;
} {
  const width = Math.max(3, String(totalParts).length);
  return {
    num: String(partNumber).padStart(width, '0'),
    total: String(totalParts).padStart(width, '0'),
  };
}

export function planWin7FileChunks(params: {
  fileSizeBytes: number;
  chunkSizeBytes: number;
  programName: string;
  portVersion: string;
}): Win7ChunkPartMeta[] {
  const safeSize = Math.max(1, Math.floor(params.fileSizeBytes));
  const safeChunk = Math.max(1024 * 1024, Math.floor(params.chunkSizeBytes));
  const totalParts = Math.max(1, Math.ceil(safeSize / safeChunk));
  const slug = sanitizeWin7Slug(params.programName);
  const safeVersion = normalizeWin7PortVersion(params.portVersion);
  const parts: Win7ChunkPartMeta[] = [];

  for (let i = 0; i < totalParts; i++) {
    const offsetStart = i * safeChunk;
    const offsetEnd = Math.min(safeSize, offsetStart + safeChunk);
    const partNumber = i + 1;
    const { num, total } = formatPartIndexPad(partNumber, totalParts);
    parts.push({
      index: i,
      partNumber,
      partFileName: `${slug}-win7-v${safeVersion}.part${num}of${total}.bin`,
      offsetStart,
      offsetEnd,
      sizeBytes: offsetEnd - offsetStart,
      sha256: '',
      status: 'pending',
      attempts: 0,
      lastError: null,
      remoteAssetId: null,
      remoteUrl: null,
      completedAt: null,
    });
  }

  return parts;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export async function computeSliceSha256Hex(blobSlice: Blob): Promise<string> {
  const buf = await readBlobSliceAsArrayBuffer(blobSlice);
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
    return bytesToHex(new Uint8Array(digest));
  }
  // Fallback FNV-based fingerprint tag only when WebCrypto Subtle is unavailable in insecure test contexts
  const view = new Uint8Array(buf);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < view.length; i++) {
    h1 ^= view[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ view[i], 0x85ebca6b) >>> 0;
  }
  return `fallback_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}_${view.length}`;
}

export function buildWin7ManifestFromSession(params: {
  analysis: Win7PortAnalysisResult;
  options: Win7ShimOptions;
  session: Win7ChunkUploadSession;
  shimsArchiveName: string;
}): Win7PartsManifest {
  const safeVersion = normalizeWin7PortVersion(params.options.portVersion);
  const slug = sanitizeWin7Slug(params.options.programName);
  return {
    formatVersion: 'win7-port-parts-v1',
    programName: params.options.programName,
    programSlug: slug,
    portVersion: safeVersion,
    originalFileName: params.analysis.fileName,
    originalInputKind: params.analysis.inputKind,
    primaryExecutableName: params.analysis.primaryExecutableName,
    arch: params.analysis.peInfo?.arch ?? 'unknown',
    totalSizeBytes: params.session.fileSizeBytes,
    chunkSizeBytes: params.session.chunkSizeBytes,
    thresholdBytes: params.session.thresholdBytes,
    totalParts: params.session.totalParts,
    hashAlgorithm: 'SHA-256',
    shimsArchiveName: params.shimsArchiveName,
    reassembleBatName: 'Reconstruir-Port-Win7.bat',
    reassemblePs1Name: 'Reconstruir-Port-Win7.ps1',
    uploadTarget: params.session.uploadTarget,
    releaseTag: params.session.releaseTag,
    generatedAt: new Date().toISOString(),
    parts: params.session.parts.map((p) => ({ ...p })),
  };
}

interface GitHubReleaseRecord {
  id: number;
  tag_name: string;
  html_url: string;
  upload_url: string;
  assets?: Array<{ id: number; name: string; browser_download_url: string }>;
}

function stripUploadUrlTemplate(uploadUrl: string): string {
  return uploadUrl.replace(/\{[^}]*\}/g, '');
}

async function ensureGitHubReleaseForWin7Port(params: {
  tag: string;
  programName: string;
  portVersion: string;
}): Promise<GitHubReleaseRecord> {
  const gh = loadGitHubConfig();
  if (!gh) {
    throw new Error(
      'GitHub no está conectado en AutoBuilder Studio. Conecta un repositorio en la barra superior o usa "Descarga local por partes".'
    );
  }

  const headers = {
    Authorization: `Bearer ${gh.token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const tagEncoded = encodeURIComponent(params.tag);
  const existingRes = await fetch(
    `https://api.github.com/repos/${gh.owner}/${gh.repo}/releases/tags/${tagEncoded}`,
    { headers }
  );

  if (existingRes.ok) {
    return (await existingRes.json()) as GitHubReleaseRecord;
  }

  if (existingRes.status !== 404) {
    const errText = await existingRes.text().catch(() => '');
    throw new Error(
      `No se pudo consultar el Release "${params.tag}" en GitHub (HTTP ${existingRes.status}): ${errText.slice(0, 180)}`
    );
  }

  const createRes = await fetch(
    `https://api.github.com/repos/${gh.owner}/${gh.repo}/releases`,
    {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tag_name: params.tag,
        name: `Port Win7: ${params.programName} v${params.portVersion}`,
        body: 'Partes fragmentadas + manifiesto SHA-256 + shims de compatibilidad para Port Windows 7 (AutoBuilder Studio Segmento B).',
        draft: false,
        prerelease: true,
      }),
    }
  );

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(
      `No se pudo crear el Release "${params.tag}" en GitHub (HTTP ${createRes.status}): ${errText.slice(0, 200)}`
    );
  }

  return (await createRes.json()) as GitHubReleaseRecord;
}

async function deleteGitHubAssetIfPresent(assetId: number): Promise<void> {
  const gh = loadGitHubConfig();
  if (!gh) return;
  await fetch(
    `https://api.github.com/repos/${gh.owner}/${gh.repo}/releases/assets/${assetId}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${gh.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    }
  ).catch(() => undefined);
}

function uploadBlobWithXhrProgress(params: {
  url: string;
  method?: 'POST' | 'PUT';
  body: Blob;
  headers: Record<string, string>;
  onPercent: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ status: number; responseText: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(params.method ?? 'POST', params.url, true);

    Object.entries(params.headers).forEach(([k, v]) => {
      xhr.setRequestHeader(k, v);
    });

    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        // Ignore
      }
      reject(new Error('Subida pausada o cancelada por el usuario.'));
    };

    if (params.signal) {
      if (params.signal.aborted) {
        onAbort();
        return;
      }
      params.signal.addEventListener('abort', onAbort, { once: true });
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(100, Math.max(0, Math.round((ev.loaded / ev.total) * 100)));
        params.onPercent(pct);
      }
    };

    xhr.onload = () => {
      params.signal?.removeEventListener('abort', onAbort);
      resolve({ status: xhr.status, responseText: xhr.responseText || '' });
    };

    xhr.onerror = () => {
      params.signal?.removeEventListener('abort', onAbort);
      reject(
        new Error(
          'Error de red o CORS durante la transferencia del fragmento.'
        )
      );
    };

    xhr.ontimeout = () => {
      params.signal?.removeEventListener('abort', onAbort);
      reject(new Error('Tiempo de espera agotado subiendo el fragmento.'));
    };

    xhr.send(params.body);
  });
}

async function uploadAssetToGitHubRelease(params: {
  releaseUploadUrl: string;
  existingAssets?: Array<{ id: number; name: string }>;
  fileName: string;
  blob: Blob;
  contentType: string;
  onPercent: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ assetId: number | null; downloadUrl: string | null }> {
  const gh = loadGitHubConfig();
  if (!gh) {
    throw new Error('Falta configuración de GitHub conectada.');
  }

  const staleAsset = params.existingAssets?.find((a) => a.name === params.fileName);
  if (staleAsset) {
    await deleteGitHubAssetIfPresent(staleAsset.id);
  }

  const baseUpload = stripUploadUrlTemplate(params.releaseUploadUrl);
  const uploadUrl = `${baseUpload}?name=${encodeURIComponent(params.fileName)}`;

  const res = await uploadBlobWithXhrProgress({
    url: uploadUrl,
    method: 'POST',
    body: params.blob,
    headers: {
      Authorization: `Bearer ${gh.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': params.contentType,
    },
    onPercent: params.onPercent,
    signal: params.signal,
  });

  if (res.status < 200 || res.status >= 300) {
    let msg = `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(res.responseText) as { message?: string };
      if (parsed.message) msg = `${msg}: ${parsed.message}`;
    } catch {
      if (res.responseText) msg = `${msg}: ${res.responseText.slice(0, 160)}`;
    }
    throw new Error(`Fallo subiendo "${params.fileName}" a GitHub Release (${msg})`);
  }

  try {
    const json = JSON.parse(res.responseText) as {
      id?: number;
      browser_download_url?: string;
    };
    return {
      assetId: typeof json.id === 'number' ? json.id : null,
      downloadUrl:
        typeof json.browser_download_url === 'string' ? json.browser_download_url : null,
    };
  } catch {
    return { assetId: null, downloadUrl: null };
  }
}

async function uploadChunkToHttpEndpoint(params: {
  endpointUrl: string;
  sessionId: string;
  originalFileName: string;
  part: Win7ChunkPartMeta;
  totalParts: number;
  blob: Blob;
  onPercent: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ remoteUrl: string | null }> {
  const trimmed = params.endpointUrl.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    throw new Error(
      'Debes indicar una URL HTTP/HTTPS válida en "Endpoint HTTP de partes".'
    );
  }

  const res = await uploadBlobWithXhrProgress({
    url: trimmed,
    method: 'POST',
    body: params.blob,
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Win7Port-Session': params.sessionId,
      'X-Win7Port-Original-File': encodeURIComponent(params.originalFileName),
      'X-Win7Port-Part-Name': encodeURIComponent(params.part.partFileName),
      'X-Win7Port-Part-Number': String(params.part.partNumber),
      'X-Win7Port-Total-Parts': String(params.totalParts),
      'X-Win7Port-Part-Sha256': params.part.sha256,
    },
    onPercent: params.onPercent,
    signal: params.signal,
  });

  if (res.status < 200 || res.status >= 300) {
    throw new Error(
      `El endpoint HTTP rechazó la parte ${params.part.partNumber}/${params.totalParts} con HTTP ${res.status}.`
    );
  }

  return { remoteUrl: trimmed };
}

function buildProgressSnapshot(
  session: Win7ChunkUploadSession,
  overrides: Partial<Win7ChunkUploadProgress>
): Win7ChunkUploadProgress {
  const completedParts = session.parts.filter((p) => p.status === 'completed');
  const failedParts = session.parts.filter((p) => p.status === 'failed');
  const completedBytes = completedParts.reduce((acc, p) => acc + p.sizeBytes, 0);
  const totalBytes = Math.max(1, session.fileSizeBytes);
  const totalPercent = Math.min(100, Math.round((completedBytes / totalBytes) * 100));

  return {
    mode: 'chunked',
    phase: 'uploading',
    currentPartNumber: 1,
    totalParts: session.totalParts,
    partPercent: 0,
    totalPercent,
    bytesTransferred: completedBytes,
    totalBytes: session.fileSizeBytes,
    completedPartsCount: completedParts.length,
    failedPartsCount: failedParts.length,
    currentAttempt: 1,
    maxRetriesPerPart: 3,
    statusText: '',
    lastError: null,
    session,
    ...overrides,
  };
}

export async function processOrUploadWin7Port(params: {
  sourceFile: File;
  analysis: Win7PortAnalysisResult;
  options: Win7ShimOptions;
  largeFileConfig: Win7LargeFileConfig;
  resumeSession?: Win7ChunkUploadSession | null;
  onProgress?: (progress: Win7ChunkUploadProgress) => void;
  onLog?: (
    level: 'info' | 'warn' | 'success' | 'error',
    message: string,
    detail?: string
  ) => void;
  control?: Win7ChunkExecutionControl;
}): Promise<Win7PortTransferOutcome> {
  const { sourceFile, analysis, options, largeFileConfig, onProgress, onLog, control } =
    params;
  const safeVersion = normalizeWin7PortVersion(options.portVersion);
  const normalizedOptions: Win7ShimOptions = {
    ...options,
    programName: options.programName.trim() || analysis.programName,
    portVersion: safeVersion,
  };
  const slug = sanitizeWin7Slug(normalizedOptions.programName);

  // 1. Automatic size threshold check: <= threshold => Direct Mode (no splitting)
  if (!shouldUseWin7ChunkedMode(sourceFile.size, largeFileConfig.thresholdBytes)) {
    onProgress?.({
      mode: 'direct',
      phase: 'preparing',
      currentPartNumber: 1,
      totalParts: 1,
      partPercent: 25,
      totalPercent: 25,
      bytesTransferred: 0,
      totalBytes: sourceFile.size,
      completedPartsCount: 0,
      failedPartsCount: 0,
      currentAttempt: 1,
      maxRetriesPerPart: largeFileConfig.maxRetriesPerPart,
      statusText: `Archivo dentro del umbral (${formatBytesReadable(sourceFile.size)} <= ${formatBytesReadable(largeFileConfig.thresholdBytes)}). Procesando en modo directo sin dividir...`,
      lastError: null,
      session: null,
    });

    if (largeFileConfig.uploadTarget === 'local-parts') {
      if (sourceFile.size > 650 * 1024 * 1024) {
        const shimsBundle = await buildWin7ShimsBundleZipBlob(analysis, normalizedOptions);
        await triggerWin7BrowserDownload(shimsBundle.blob, shimsBundle.shimsArchiveName);
        onLog?.(
          'info',
          `Archivo de ${formatBytesReadable(sourceFile.size)} dentro del umbral (${formatBytesReadable(largeFileConfig.thresholdBytes)}): descargado paquete de shims ligero (${shimsBundle.shimsArchiveName}) para acompañar a ${sourceFile.name} sin saturar RAM del navegador.`
        );
        onProgress?.({
          mode: 'direct',
          phase: 'completed',
          currentPartNumber: 1,
          totalParts: 1,
          partPercent: 100,
          totalPercent: 100,
          bytesTransferred: sourceFile.size,
          totalBytes: sourceFile.size,
          completedPartsCount: 1,
          failedPartsCount: 0,
          currentAttempt: 1,
          maxRetriesPerPart: largeFileConfig.maxRetriesPerPart,
          statusText: `Paquete directo de shims generado: ${shimsBundle.shimsArchiveName} (descomprímelo junto a ${sourceFile.name}).`,
          lastError: null,
          session: null,
        });
        return {
          mode: 'direct',
          paused: false,
          packageFileName: shimsBundle.shimsArchiveName,
          shimsArchiveName: shimsBundle.shimsArchiveName,
          manifestFileName: null,
          totalParts: 1,
          chunkSizeBytes: sourceFile.size,
          thresholdBytes: largeFileConfig.thresholdBytes,
          appliedShimsSummary: shimsBundle.appliedShimsSummary,
          manifest: null,
          session: null,
          releaseTag: null,
          releaseUrl: null,
        };
      }

      const directPkg = await buildAndDownloadWin7PortZip(
        sourceFile,
        analysis,
        normalizedOptions
      );
      onProgress?.({
        mode: 'direct',
        phase: 'completed',
        currentPartNumber: 1,
        totalParts: 1,
        partPercent: 100,
        totalPercent: 100,
        bytesTransferred: sourceFile.size,
        totalBytes: sourceFile.size,
        completedPartsCount: 1,
        failedPartsCount: 0,
        currentAttempt: 1,
        maxRetriesPerPart: largeFileConfig.maxRetriesPerPart,
        statusText: `Paquete directo generado y descargado: ${directPkg.packageFileName}`,
        lastError: null,
        session: null,
      });
      return {
        mode: 'direct',
        paused: false,
        packageFileName: directPkg.packageFileName,
        shimsArchiveName: directPkg.packageFileName,
        manifestFileName: null,
        totalParts: 1,
        chunkSizeBytes: sourceFile.size,
        thresholdBytes: largeFileConfig.thresholdBytes,
        appliedShimsSummary: directPkg.appliedShimsSummary,
        manifest: null,
        session: null,
        releaseTag: null,
        releaseUrl: null,
      };
    }

    // Direct upload without splitting (<= threshold) to GitHub Release or HTTP endpoint
    const shimsBundle = await buildWin7ShimsBundleZipBlob(analysis, normalizedOptions);
    let releaseTag: string | null = null;
    let releaseUrl: string | null = null;

    if (largeFileConfig.uploadTarget === 'github-release') {
      releaseTag = `win7-port-${slug}-v${safeVersion}`;
      const release = await ensureGitHubReleaseForWin7Port({
        tag: releaseTag,
        programName: normalizedOptions.programName,
        portVersion: safeVersion,
      });
      releaseUrl = release.html_url;

      await uploadAssetToGitHubRelease({
        releaseUploadUrl: release.upload_url,
        existingAssets: release.assets,
        fileName: sourceFile.name,
        blob: sourceFile,
        contentType: 'application/octet-stream',
        onPercent: (pct) => {
          onProgress?.({
            mode: 'direct',
            phase: 'uploading',
            currentPartNumber: 1,
            totalParts: 1,
            partPercent: pct,
            totalPercent: pct,
            bytesTransferred: Math.round((sourceFile.size * pct) / 100),
            totalBytes: sourceFile.size,
            completedPartsCount: pct === 100 ? 1 : 0,
            failedPartsCount: 0,
            currentAttempt: 1,
            maxRetriesPerPart: largeFileConfig.maxRetriesPerPart,
            statusText: `Subiendo archivo directo a GitHub Release (${pct}%)...`,
            lastError: null,
            session: null,
          });
        },
        signal: control?.abortController?.signal,
      });

      await uploadAssetToGitHubRelease({
        releaseUploadUrl: release.upload_url,
        existingAssets: release.assets,
        fileName: shimsBundle.shimsArchiveName,
        blob: shimsBundle.blob,
        contentType: 'application/zip',
        onPercent: () => undefined,
        signal: control?.abortController?.signal,
      });
    } else {
      const dummyPart: Win7ChunkPartMeta = {
        index: 0,
        partNumber: 1,
        partFileName: sourceFile.name,
        offsetStart: 0,
        offsetEnd: sourceFile.size,
        sizeBytes: sourceFile.size,
        sha256: '',
        status: 'uploading',
        attempts: 1,
        lastError: null,
      };
      await uploadChunkToHttpEndpoint({
        endpointUrl: largeFileConfig.httpEndpointUrl,
        sessionId: `direct_${Date.now()}`,
        originalFileName: sourceFile.name,
        part: dummyPart,
        totalParts: 1,
        blob: sourceFile,
        onPercent: (pct) => {
          onProgress?.({
            mode: 'direct',
            phase: 'uploading',
            currentPartNumber: 1,
            totalParts: 1,
            partPercent: pct,
            totalPercent: pct,
            bytesTransferred: Math.round((sourceFile.size * pct) / 100),
            totalBytes: sourceFile.size,
            completedPartsCount: 0,
            failedPartsCount: 0,
            currentAttempt: 1,
            maxRetriesPerPart: largeFileConfig.maxRetriesPerPart,
            statusText: `Subiendo paquete completo directo al endpoint HTTP (${pct}%)...`,
            lastError: null,
            session: null,
          });
        },
        signal: control?.abortController?.signal,
      });
      await triggerWin7BrowserDownload(shimsBundle.blob, shimsBundle.shimsArchiveName);
    }

    onProgress?.({
      mode: 'direct',
      phase: 'completed',
      currentPartNumber: 1,
      totalParts: 1,
      partPercent: 100,
      totalPercent: 100,
      bytesTransferred: sourceFile.size,
      totalBytes: sourceFile.size,
      completedPartsCount: 1,
      failedPartsCount: 0,
      currentAttempt: 1,
      maxRetriesPerPart: largeFileConfig.maxRetriesPerPart,
      statusText: `Envío directo completado (${formatBytesReadable(sourceFile.size)}).`,
      lastError: null,
      session: null,
    });

    return {
      mode: 'direct',
      paused: false,
      packageFileName: sourceFile.name,
      shimsArchiveName: shimsBundle.shimsArchiveName,
      manifestFileName: null,
      totalParts: 1,
      chunkSizeBytes: sourceFile.size,
      thresholdBytes: largeFileConfig.thresholdBytes,
      appliedShimsSummary: shimsBundle.appliedShimsSummary,
      manifest: null,
      session: null,
      releaseTag,
      releaseUrl,
    };
  }

  // 2. Chunked Mode (> thresholdBytes, supports ~2 GB to ~5 GB+ via sequential Blob slices)
  const chunkSizeBytes = largeFileConfig.chunkSizeBytes;
  const fingerprint = buildWin7FileFingerprint(
    sourceFile.name,
    sourceFile.size,
    chunkSizeBytes,
    largeFileConfig.uploadTarget
  );

  let session: Win7ChunkUploadSession;
  if (
    params.resumeSession &&
    params.resumeSession.fingerprint === fingerprint
  ) {
    session = {
      ...params.resumeSession,
      status: 'in_progress',
      parts: params.resumeSession.parts.map((p) => ({ ...p })),
    };
    onLog?.(
      'info',
      `Reanudando sesión guardada: ${session.parts.filter((p) => p.status === 'completed').length}/${session.totalParts} partes ya completadas.`
    );
  } else {
    const plannedParts = planWin7FileChunks({
      fileSizeBytes: sourceFile.size,
      chunkSizeBytes,
      programName: normalizedOptions.programName,
      portVersion: safeVersion,
    });
    session = {
      sessionId: `w7chunk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      fingerprint,
      fileName: sourceFile.name,
      fileSizeBytes: sourceFile.size,
      programName: normalizedOptions.programName,
      portVersion: safeVersion,
      chunkSizeBytes,
      thresholdBytes: largeFileConfig.thresholdBytes,
      totalParts: plannedParts.length,
      uploadTarget: largeFileConfig.uploadTarget,
      httpEndpointUrl: largeFileConfig.httpEndpointUrl,
      releaseTag:
        largeFileConfig.uploadTarget === 'github-release'
          ? `win7-port-${slug}-v${safeVersion}`
          : null,
      releaseId: null,
      releaseUploadUrl: null,
      releaseHtmlUrl: null,
      status: 'in_progress',
      parts: plannedParts,
      manifestFileName: 'win7-port-parts-manifest.json',
      shimsArchiveName: `${slug}-win7-shims-v${safeVersion}.zip`,
      updatedAt: new Date().toISOString(),
    };
  }

  let releaseRecord: GitHubReleaseRecord | null = null;
  if (session.uploadTarget === 'github-release') {
    onProgress?.(
      buildProgressSnapshot(session, {
        phase: 'preparing',
        maxRetriesPerPart: largeFileConfig.maxRetriesPerPart,
        statusText: `Preparando GitHub Release "${session.releaseTag}" para ${session.totalParts} partes...`,
      })
    );
    releaseRecord = await ensureGitHubReleaseForWin7Port({
      tag: session.releaseTag || `win7-port-${slug}-v${safeVersion}`,
      programName: normalizedOptions.programName,
      portVersion: safeVersion,
    });
    session.releaseId = releaseRecord.id;
    session.releaseUploadUrl = releaseRecord.upload_url;
    session.releaseHtmlUrl = releaseRecord.html_url;
  }

  await saveWin7UploadSession(session);

  for (let i = 0; i < session.parts.length; i++) {
    const part = session.parts[i];

    if (part.status === 'completed') {
      continue;
    }

    if (control?.isPauseRequested?.() || control?.abortController?.signal.aborted) {
      session.status = 'paused';
      await saveWin7UploadSession(session);
      onProgress?.(
        buildProgressSnapshot(session, {
          phase: 'paused',
          currentPartNumber: part.partNumber,
          maxRetriesPerPart: largeFileConfig.maxRetriesPerPart,
          statusText: `Subida pausada antes de la parte ${part.partNumber} de ${session.totalParts}. Puedes reanudar en cualquier momento.`,
        })
      );
      return {
        mode: 'chunked',
        paused: true,
        packageFileName: session.shimsArchiveName || `${slug}-win7-shims-v${safeVersion}.zip`,
        shimsArchiveName: session.shimsArchiveName,
        manifestFileName: session.manifestFileName,
        totalParts: session.totalParts,
        chunkSizeBytes: session.chunkSizeBytes,
        thresholdBytes: session.thresholdBytes,
        appliedShimsSummary: [],
        manifest: null,
        session,
        releaseTag: session.releaseTag,
        releaseUrl: session.releaseHtmlUrl,
      };
    }

    // Slice ONLY the current part (never loads full multi-GB file into RAM)
    const slice = getFileChunkSlice(sourceFile, part.index, session.chunkSizeBytes);
    const sliceBlob = slice.blob;

    if (!part.sha256) {
      part.status = 'hashing';
      onProgress?.(
        buildProgressSnapshot(session, {
          phase: 'hashing',
          currentPartNumber: part.partNumber,
          currentAttempt: Math.max(1, part.attempts),
          maxRetriesPerPart: largeFileConfig.maxRetriesPerPart,
          statusText: `Calculando SHA-256 de parte ${part.partNumber} de ${session.totalParts} (${formatBytesReadable(part.sizeBytes)})...`,
        })
      );
      part.sha256 = await computeSliceSha256Hex(sliceBlob);
      await yieldToUiFrame(8);
    }

    let partSucceeded = false;
    let lastPartErr: string | null = null;
    const maxRetries = Math.max(1, largeFileConfig.maxRetriesPerPart);

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      if (control?.isPauseRequested?.() || control?.abortController?.signal.aborted) {
        part.status = 'pending';
        session.status = 'paused';
        await saveWin7UploadSession(session);
        onProgress?.(
          buildProgressSnapshot(session, {
            phase: 'paused',
            currentPartNumber: part.partNumber,
            maxRetriesPerPart: maxRetries,
            statusText: `Transferencia pausada en parte ${part.partNumber} de ${session.totalParts}.`,
          })
        );
        return {
          mode: 'chunked',
          paused: true,
          packageFileName: session.shimsArchiveName || `${slug}-win7-shims-v${safeVersion}.zip`,
          shimsArchiveName: session.shimsArchiveName,
          manifestFileName: session.manifestFileName,
          totalParts: session.totalParts,
          chunkSizeBytes: session.chunkSizeBytes,
          thresholdBytes: session.thresholdBytes,
          appliedShimsSummary: [],
          manifest: null,
          session,
          releaseTag: session.releaseTag,
          releaseUrl: session.releaseHtmlUrl,
        };
      }

      part.status = 'uploading';
      part.attempts += 1;
      part.lastError = null;

      const completedBefore = session.parts
        .filter((p) => p.status === 'completed')
        .reduce((acc, p) => acc + p.sizeBytes, 0);

      onProgress?.(
        buildProgressSnapshot(session, {
          phase: attempt > 1 ? 'retrying' : 'uploading',
          currentPartNumber: part.partNumber,
          partPercent: 0,
          currentAttempt: attempt,
          maxRetriesPerPart: maxRetries,
          statusText:
            attempt > 1
              ? `Reintentando parte ${part.partNumber} de ${session.totalParts} (intento ${attempt}/${maxRetries})...`
              : `Subiendo parte ${part.partNumber} de ${session.totalParts} (${part.partFileName})...`,
        })
      );

      try {
        if (session.uploadTarget === 'github-release') {
          if (!session.releaseUploadUrl) {
            throw new Error('Falta URL de subida del GitHub Release.');
          }
          const assetRes = await uploadAssetToGitHubRelease({
            releaseUploadUrl: session.releaseUploadUrl,
            existingAssets: releaseRecord?.assets,
            fileName: part.partFileName,
            blob: sliceBlob,
            contentType: 'application/octet-stream',
            onPercent: (pct) => {
              const liveBytes =
                completedBefore + Math.round((part.sizeBytes * pct) / 100);
              const totalPct = Math.min(
                99,
                Math.round((liveBytes / Math.max(1, session.fileSizeBytes)) * 100)
              );
              onProgress?.(
                buildProgressSnapshot(session, {
                  phase: 'uploading',
                  currentPartNumber: part.partNumber,
                  partPercent: pct,
                  totalPercent: totalPct,
                  bytesTransferred: liveBytes,
                  currentAttempt: attempt,
                  maxRetriesPerPart: maxRetries,
                  statusText: `Subiendo parte ${part.partNumber} de ${session.totalParts} (${pct}%)...`,
                })
              );
            },
            signal: control?.abortController?.signal,
          });
          part.remoteAssetId = assetRes.assetId;
          part.remoteUrl = assetRes.downloadUrl;
        } else if (session.uploadTarget === 'http-endpoint') {
          const httpRes = await uploadChunkToHttpEndpoint({
            endpointUrl: session.httpEndpointUrl,
            sessionId: session.sessionId,
            originalFileName: session.fileName,
            part,
            totalParts: session.totalParts,
            blob: sliceBlob,
            onPercent: (pct) => {
              const liveBytes =
                completedBefore + Math.round((part.sizeBytes * pct) / 100);
              const totalPct = Math.min(
                99,
                Math.round((liveBytes / Math.max(1, session.fileSizeBytes)) * 100)
              );
              onProgress?.(
                buildProgressSnapshot(session, {
                  phase: 'uploading',
                  currentPartNumber: part.partNumber,
                  partPercent: pct,
                  totalPercent: totalPct,
                  bytesTransferred: liveBytes,
                  currentAttempt: attempt,
                  maxRetriesPerPart: maxRetries,
                  statusText: `Subiendo parte ${part.partNumber} de ${session.totalParts} (${pct}%)...`,
                })
              );
            },
            signal: control?.abortController?.signal,
          });
          part.remoteUrl = httpRes.remoteUrl;
        } else {
          // 'local-parts': stream-save each slice sequentially without keeping previous slices in RAM
          await triggerWin7BrowserDownload(sliceBlob, part.partFileName, { silent: true });
          onProgress?.(
            buildProgressSnapshot(session, {
              phase: 'uploading',
              currentPartNumber: part.partNumber,
              partPercent: 100,
              totalPercent: Math.min(
                99,
                Math.round(
                  ((completedBefore + part.sizeBytes) /
                    Math.max(1, session.fileSizeBytes)) *
                    100
                )
              ),
              bytesTransferred: completedBefore + part.sizeBytes,
              currentAttempt: attempt,
              maxRetriesPerPart: maxRetries,
              statusText: `Exportando parte ${part.partNumber} de ${session.totalParts} (${part.partFileName})...`,
            })
          );
          await yieldToUiFrame(220);
        }

        part.status = 'completed';
        part.completedAt = new Date().toISOString();
        part.lastError = null;
        partSucceeded = true;
        await saveWin7UploadSession(session);
        onLog?.(
          'info',
          `Parte ${part.partNumber}/${session.totalParts} completada (${formatBytesReadable(part.sizeBytes)})`,
          `SHA-256: ${part.sha256.slice(0, 16)}...`
        );
        break;
      } catch (err) {
        if (control?.isPauseRequested?.() || control?.abortController?.signal.aborted) {
          part.status = 'pending';
          session.status = 'paused';
          await saveWin7UploadSession(session);
          onProgress?.(
            buildProgressSnapshot(session, {
              phase: 'paused',
              currentPartNumber: part.partNumber,
              maxRetriesPerPart: maxRetries,
              statusText: `Transferencia pausada en parte ${part.partNumber} de ${session.totalParts}.`,
            })
          );
          return {
            mode: 'chunked',
            paused: true,
            packageFileName: session.shimsArchiveName || `${slug}-win7-shims-v${safeVersion}.zip`,
            shimsArchiveName: session.shimsArchiveName,
            manifestFileName: session.manifestFileName,
            totalParts: session.totalParts,
            chunkSizeBytes: session.chunkSizeBytes,
            thresholdBytes: session.thresholdBytes,
            appliedShimsSummary: [],
            manifest: null,
            session,
            releaseTag: session.releaseTag,
            releaseUrl: session.releaseHtmlUrl,
          };
        }

        lastPartErr =
          err instanceof Error ? err.message : 'Error transfiriendo la parte.';
        part.lastError = lastPartErr;
        part.status = 'failed';
        await saveWin7UploadSession(session);

        if (attempt < maxRetries) {
          const waitMs = 1500 * attempt;
          onLog?.(
            'warn',
            `Fallo en parte ${part.partNumber}/${session.totalParts} (intento ${attempt}/${maxRetries}). Reintentando en ${(waitMs / 1000).toFixed(1)}s...`,
            lastPartErr
          );
          onProgress?.(
            buildProgressSnapshot(session, {
              phase: 'retrying',
              currentPartNumber: part.partNumber,
              currentAttempt: attempt,
              maxRetriesPerPart: maxRetries,
              lastError: lastPartErr,
              statusText: `Error en parte ${part.partNumber}: reintentando automáticamente (${attempt}/${maxRetries})...`,
            })
          );
          await yieldToUiFrame(waitMs);
        }
      }
    }

    if (!partSucceeded) {
      session.status = 'failed';
      await saveWin7UploadSession(session);
      onProgress?.(
        buildProgressSnapshot(session, {
          phase: 'failed',
          currentPartNumber: part.partNumber,
          maxRetriesPerPart: maxRetries,
          lastError: lastPartErr,
          statusText: `Fallo en parte ${part.partNumber} de ${session.totalParts} tras ${maxRetries} intentos. Puedes reanudar desde esta parte sin reiniciar desde el principio.`,
        })
      );
      throw new Error(
        `No se pudo completar la parte ${part.partNumber}/${session.totalParts}: ${lastPartErr || 'error desconocido'}. El progreso previo quedó guardado para reanudar.`
      );
    }
  }

  // 3. Finalize: build manifest + reassembly scripts + shims bundle ZIP
  onProgress?.(
    buildProgressSnapshot(session, {
      phase: 'finalizing',
      currentPartNumber: session.totalParts,
      partPercent: 100,
      totalPercent: 99,
      statusText: `Generando manifiesto de ${session.totalParts} partes y paquete de shims Win7...`,
    })
  );

  const shimsArchiveName = `${slug}-win7-shims-v${safeVersion}.zip`;
  const manifest = buildWin7ManifestFromSession({
    analysis,
    options: normalizedOptions,
    session,
    shimsArchiveName,
  });

  const manifestJson = buildWin7PartsManifestJson(manifest);
  const reassembleBat = buildWin7ReassembleBatchScript(manifest);
  const reassemblePs1 = buildWin7ReassemblePs1Script(manifest);

  const shimsBundle = await buildWin7ShimsBundleZipBlob(analysis, normalizedOptions, [
    { path: 'win7-port-parts-manifest.json', content: manifestJson },
    { path: 'Reconstruir-Port-Win7.bat', content: reassembleBat },
    { path: 'Reconstruir-Port-Win7.ps1', content: reassemblePs1 },
  ]);

  if (session.uploadTarget === 'github-release' && session.releaseUploadUrl) {
    const manifestBlob = new Blob([manifestJson], { type: 'application/json' });
    await uploadAssetToGitHubRelease({
      releaseUploadUrl: session.releaseUploadUrl,
      existingAssets: releaseRecord?.assets,
      fileName: 'win7-port-parts-manifest.json',
      blob: manifestBlob,
      contentType: 'application/json',
      onPercent: () => undefined,
      signal: control?.abortController?.signal,
    });
    await uploadAssetToGitHubRelease({
      releaseUploadUrl: session.releaseUploadUrl,
      existingAssets: releaseRecord?.assets,
      fileName: shimsBundle.shimsArchiveName,
      blob: shimsBundle.blob,
      contentType: 'application/zip',
      onPercent: () => undefined,
      signal: control?.abortController?.signal,
    });
  } else if (session.uploadTarget === 'http-endpoint') {
    const manifestPart: Win7ChunkPartMeta = {
      index: session.totalParts,
      partNumber: session.totalParts + 1,
      partFileName: 'win7-port-parts-manifest.json',
      offsetStart: 0,
      offsetEnd: manifestJson.length,
      sizeBytes: manifestJson.length,
      sha256: '',
      status: 'uploading',
      attempts: 1,
      lastError: null,
    };
    await uploadChunkToHttpEndpoint({
      endpointUrl: session.httpEndpointUrl,
      sessionId: session.sessionId,
      originalFileName: session.fileName,
      part: manifestPart,
      totalParts: session.totalParts,
      blob: new Blob([manifestJson], { type: 'application/json' }),
      onPercent: () => undefined,
      signal: control?.abortController?.signal,
    });
    await triggerWin7BrowserDownload(shimsBundle.blob, shimsBundle.shimsArchiveName);
  } else {
    await triggerWin7BrowserDownload(
      new Blob([manifestJson], { type: 'application/json' }),
      'win7-port-parts-manifest.json',
      { silent: true }
    );
    await yieldToUiFrame(150);
    await triggerWin7BrowserDownload(
      new Blob([reassemblePs1], { type: 'text/plain' }),
      'Reconstruir-Port-Win7.ps1',
      { silent: true }
    );
    await yieldToUiFrame(150);
    await triggerWin7BrowserDownload(
      new Blob([reassembleBat], { type: 'text/plain' }),
      'Reconstruir-Port-Win7.bat',
      { silent: true }
    );
    await yieldToUiFrame(150);
    await triggerWin7BrowserDownload(shimsBundle.blob, shimsBundle.shimsArchiveName);
  }

  session.status = 'completed';
  session.shimsArchiveName = shimsBundle.shimsArchiveName;
  session.manifestFileName = 'win7-port-parts-manifest.json';
  await clearWin7UploadSession();

  onProgress?.(
    buildProgressSnapshot(session, {
      phase: 'completed',
      currentPartNumber: session.totalParts,
      partPercent: 100,
      totalPercent: 100,
      bytesTransferred: session.fileSizeBytes,
      statusText: `Todas las ${session.totalParts} partes + manifiesto SHA-256 completados (${formatBytesReadable(session.fileSizeBytes)}). Listo para ensamblaje.`,
    })
  );

  return {
    mode: 'chunked',
    paused: false,
    packageFileName: shimsBundle.shimsArchiveName,
    shimsArchiveName: shimsBundle.shimsArchiveName,
    manifestFileName: 'win7-port-parts-manifest.json',
    totalParts: session.totalParts,
    chunkSizeBytes: session.chunkSizeBytes,
    thresholdBytes: session.thresholdBytes,
    appliedShimsSummary: [
      ...shimsBundle.appliedShimsSummary,
      `División automática (${session.totalParts} partes · ${formatBytesReadable(session.chunkSizeBytes)})`,
      'Manifiesto SHA-256 + reconstructor',
    ],
    manifest,
    session,
    releaseTag: session.releaseTag,
    releaseUrl: session.releaseHtmlUrl,
  };
}

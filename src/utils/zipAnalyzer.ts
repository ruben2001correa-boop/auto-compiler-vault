import JSZip from 'jszip';
import {
  extractBinaryErrorDetails,
  formatBytesReadable,
  indexZipFromBlobChunked,
  MAX_ZIP_SIZE_BYTES,
  MAX_ZIP_SIZE_LABEL,
  readBlobSliceAsArrayBuffer,
  readChunkedZipEntryText,
  verifyZipHeaderAndLimit,
  yieldToUiFrame,
  type ChunkedZipEntry,
  type ChunkedZipIndex,
  type ChunkedZipProgress,
  type ChunkedZipProgressCallback,
} from './chunkedZip';
import type {
  DetectedFileItem,
  ProjectAnalysis,
  ProjectKind,
} from '../types/builder';
import {
  isZeroOrEmptyVersionName,
  normalizeApkVersionName,
} from './packagePatcher';

export { formatBytesReadable, MAX_ZIP_SIZE_BYTES, MAX_ZIP_SIZE_LABEL };
export type ZipReadProgress = ChunkedZipProgress;
export type ZipReadProgressCallback = ChunkedZipProgressCallback;

const FALLBACK_SLICE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB slices for mobile RAM
const CHUNK_YIELD_DELAY_MS = 16;

const ASSET_EXTENSION_REGEX =
  /\.(png|jpe?g|svg|webp|gif|bmp|ico|avif|mp3|ogg|wav|m4a|aac|flac|opus|mp4|webm|mov|woff2?|ttf|otf|eot|wasm|bin|data|pck|glb|gltf|obj|fbx|atlas|tmx|tsx|json)$/i;

const KNOWN_ASSET_ROOT_DIRS = new Set([
  'assets',
  'src/assets',
  'images',
  'img',
  'audio',
  'sounds',
  'sfx',
  'music',
  'sprites',
  'textures',
  'models',
  'levels',
  'maps',
  'data',
  'fonts',
  'media',
  'videos',
  'locales',
  'shaders',
  'res',
  'resources',
  'packs',
  'content',
  'static',
  'game',
]);

const NON_ASSET_SYSTEM_PREFIXES = new Set([
  'node_modules',
  '.git',
  '.github',
  '.vite',
  '.bun',
  'android',
  'ios',
  'electron',
  'scripts',
  'dist',
  'build',
  'dist-electron',
  'release',
]);

function inferCategory(relPath: string): DetectedFileItem['category'] {
  const lower = relPath.toLowerCase();
  if (
    lower.startsWith('android/') ||
    lower.startsWith('ios/') ||
    lower.startsWith('capacitor.config.') ||
    lower === 'capacitor.plugins.json'
  ) {
    return 'native';
  }
  if (lower === 'server.ts' || lower === 'server.js' || lower.startsWith('server/')) {
    return 'server';
  }
  if (
    lower === 'package.json' ||
    lower === 'metadata.json' ||
    lower.startsWith('vite.config.') ||
    lower.startsWith('tsconfig') ||
    lower.startsWith('.github/') ||
    lower === 'index.html' ||
    lower === 'dist/index.html' ||
    lower === 'build/index.html' ||
    lower.startsWith('electron/') ||
    lower.startsWith('scripts/')
  ) {
    return 'config';
  }
  if (
    lower.startsWith('public/') ||
    lower.startsWith('assets/') ||
    lower.startsWith('src/assets/') ||
    lower.startsWith('audio/') ||
    lower.startsWith('sounds/') ||
    lower.startsWith('sprites/') ||
    lower.startsWith('images/') ||
    lower.startsWith('media/') ||
    lower.startsWith('levels/') ||
    ASSET_EXTENSION_REGEX.test(lower)
  ) {
    if (/\.(ts|tsx|js|jsx)$/i.test(lower) && !lower.startsWith('public/')) {
      return 'source';
    }
    return 'asset';
  }
  if (
    lower.startsWith('src/') ||
    /\.(tsx?|jsx?|css|scss|less|mjs|cjs)$/i.test(lower)
  ) {
    return 'source';
  }
  return 'other';
}

function isPriorityFile(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  const exactMatches = new Set([
    'package.json',
    'metadata.json',
    'index.html',
    'dist/index.html',
    'build/index.html',
    'server.ts',
    'server.js',
    'vite.config.ts',
    'vite.config.js',
    'vite.config.mts',
    'vite.config.mjs',
    'tsconfig.json',
    'capacitor.config.ts',
    'capacitor.config.json',
    'capacitor.plugins.json',
    'electron/main.js',
    'electron/main.cjs',
    'electron/preload.js',
    'src/main.tsx',
    'src/main.ts',
    'src/app.tsx',
    'src/app.jsx',
    'src/index.css',
    'android/app/src/main/androidmanifest.xml',
    'android/app/src/main/res/values/strings.xml',
    '.github/workflows/build-release.yml',
    '.github/workflows/build-apk.yml',
    '.github/workflows/build-exe.yml',
  ]);

  if (exactMatches.has(lower)) {
    return true;
  }
  if (lower === 'android/build.gradle' || lower === 'android/app/build.gradle') {
    return true;
  }
  return false;
}

const STANDARD_ROOT_FOLDERS = new Set([
  'src/',
  'public/',
  'android/',
  'ios/',
  'electron/',
  '.github/',
  'dist/',
  'build/',
  'assets/',
  'css/',
  'js/',
  'styles/',
  'components/',
  'pages/',
  'app/',
  'audio/',
  'sounds/',
  'sprites/',
  'images/',
  'media/',
  'levels/',
  'data/',
  'fonts/',
  'models/',
  'res/',
  'resources/',
]);

function isIgnoredZipEntryPath(rawName: string): boolean {
  return (
    !rawName ||
    rawName.startsWith('__MACOSX/') ||
    rawName.endsWith('.DS_Store')
  );
}

function detectRootPrefixInPlace(
  count: number,
  getRawPath: (index: number) => string | null
): string {
  let candidate: string | null = null;
  let validCount = 0;

  for (let i = 0; i < count; i++) {
    const p = getRawPath(i);
    if (!p || isIgnoredZipEntryPath(p)) continue;
    validCount += 1;
    const slashIdx = p.indexOf('/');
    if (slashIdx === -1) {
      return '';
    }
    const seg = p.slice(0, slashIdx + 1);
    if (candidate === null) {
      candidate = seg;
    } else if (candidate !== seg) {
      return '';
    }
  }

  if (validCount === 0 || !candidate) return '';
  if (STANDARD_ROOT_FOLDERS.has(candidate.toLowerCase())) {
    return '';
  }

  for (let i = 0; i < count; i++) {
    const p = getRawPath(i);
    if (!p || isIgnoredZipEntryPath(p)) continue;
    const stripped = p.slice(candidate.length).toLowerCase();
    if (
      stripped === 'package.json' ||
      stripped === 'index.html' ||
      stripped === 'dist/index.html' ||
      stripped === 'build/index.html' ||
      stripped.startsWith('vite.config.') ||
      stripped === 'src/main.tsx' ||
      stripped === 'src/main.ts' ||
      stripped.startsWith('android/')
    ) {
      return candidate;
    }
  }

  return '';
}

function getEntryUncompressedSize(entry: JSZip.JSZipObject): number {
  const internal = entry as unknown as { _data?: { uncompressedSize?: number } };
  if (typeof internal._data?.uncompressedSize === 'number') {
    return internal._data.uncompressedSize;
  }
  return 0;
}

function extractViteOutDir(viteConfigText: string): string {
  const match = viteConfigText.match(/outDir\s*:\s*['"`]([^'"`]+)['"`]/);
  if (match && match[1]) {
    const cleaned = match[1].replace(/^(\.\/|\/)+|\/+$/g, '');
    return cleaned || 'dist';
  }
  return 'dist';
}

function extractHtmlMeta(htmlText: string): {
  title: string | null;
  description: string | null;
} {
  const titleMatch = htmlText.match(/<title[^>]*>([^<]+)<\/title>/i);
  const descMatch = htmlText.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i
  );
  const descMatchAlt = htmlText.match(
    /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i
  );
  return {
    title: titleMatch?.[1]?.trim() || null,
    description: descMatch?.[1]?.trim() || descMatchAlt?.[1]?.trim() || null,
  };
}

function isToolingCachePath(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  return (
    lower.startsWith('node_modules/') ||
    lower.startsWith('.git/') ||
    lower.startsWith('.vite/') ||
    lower.startsWith('.bun/') ||
    lower.startsWith('android/app/build/') ||
    lower.startsWith('android/build/') ||
    lower.startsWith('android/.gradle/') ||
    lower.startsWith('dist-electron/') ||
    lower.startsWith('release/')
  );
}

const ICON_CANDIDATE_PRIORITY = [
  'public/icon.png',
  'public/app-icon.png',
  'public/favicon.png',
  'icon.png',
  'assets/icon.png',
  'src/assets/icon.png',
  'electron/icon.png',
  'build/icon.png',
  'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
  'android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png',
];

const ICON_CANDIDATE_PRIORITY_INDEX = new Map(
  ICON_CANDIDATE_PRIORITY.map((path, index) => [path, index])
);

const MAX_NET_SCAN_FILES = 45;
const MAX_NET_SCAN_ENTRY_BYTES = 180 * 1024;
const IGNORED_BOILERPLATE_URL_HOSTS =
  /^(www\.)?(w3\.org|schemas\.android\.com|xmlns\.com|reactjs\.org|react\.dev|vitejs\.dev|vite\.dev|tailwindcss\.com|capacitorjs\.com|electronjs\.org|npmjs\.org|registry\.npmjs\.org|github\.com|raw\.githubusercontent\.com|opensource\.org|mozilla\.org|developer\.mozilla\.org|fonts\.googleapis\.com|fonts\.gstatic\.com|example\.com|localhost|127\.0\.0\.1|0\.0\.0\.0)$/i;

function isNetworkScanCandidate(relPath: string, sizeBytes: number): boolean {
  if (sizeBytes <= 0 || sizeBytes > MAX_NET_SCAN_ENTRY_BYTES) return false;
  const lower = relPath.toLowerCase();
  if (
    lower === '.env' ||
    lower.startsWith('.env.') ||
    lower === 'metadata.json' ||
    lower === 'capacitor.config.json' ||
    lower === 'capacitor.config.ts' ||
    lower === 'index.html' ||
    lower === 'dist/index.html' ||
    lower === 'build/index.html' ||
    lower.includes('autobuilder-network') ||
    lower.includes('autobuilder-multiplayer')
  ) {
    return true;
  }
  if (
    /^(src\/|public\/)?.*(network|multiplayer|multijugador|socket|room|sala|salas|peer|webrtc|client|api|config|constants|env|game|lobby|app|main)\.(ts|tsx|js|jsx|mjs|cjs|json)$/i.test(
      lower
    )
  ) {
    return true;
  }
  return false;
}

function extractAppUrlsFromText(text: string): string[] {
  const matches = text.match(/(?:https?|wss?):\/\/[^\s'"`)<>\]}]+/gi) ?? [];
  const found = new Set<string>();
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:'"]+$/, '');
    try {
      const parsed = new URL(cleaned);
      if (IGNORED_BOILERPLATE_URL_HOSTS.test(parsed.hostname)) continue;
      if (cleaned.length > 220) continue;
      found.add(cleaned);
    } catch {
      // Ignore malformed URL literal
    }
  }
  return Array.from(found);
}

async function readFileInSlicesWithProgress(
  file: Blob,
  filename: string,
  onProgress?: ZipReadProgressCallback
): Promise<Uint8Array> {
  const fileSize = file.size;
  const totalLabel = formatBytesReadable(fileSize);
  const assembled = new Uint8Array(fileSize);
  let offset = 0;

  while (offset < fileSize) {
    const sliceEnd = Math.min(fileSize, offset + FALLBACK_SLICE_SIZE_BYTES);
    let chunkBuf: ArrayBuffer | null = await readBlobSliceAsArrayBuffer(
      file.slice(offset, sliceEnd)
    );
    const chunkLen = chunkBuf.byteLength;
    if (chunkLen > 0) {
      assembled.set(new Uint8Array(chunkBuf), offset);
      offset += chunkLen;
    }
    chunkBuf = null;

    const percent =
      fileSize > 0
        ? Math.min(99, Math.max(1, Math.round((offset / fileSize) * 100)))
        : 100;

    onProgress?.({
      stage: 'reading',
      loadedBytes: offset,
      totalBytes: fileSize,
      percent,
      detail: `Leyendo "${filename}" en fragmentos de 2 MB: ${formatBytesReadable(offset)} / ${totalLabel} (${percent}%)`,
    });

    if (chunkLen === 0) break;
    await yieldToUiFrame(CHUNK_YIELD_DELAY_MS);
  }

  return assembled;
}

export async function analyzeProjectZip(
  file: File | Blob,
  filename: string,
  onProgress?: ZipReadProgressCallback
): Promise<{ analysis: ProjectAnalysis }> {
  const fileSize = file.size || 0;
  const reportedSizeLabel = formatBytesReadable(fileSize);

  let chunkedIndex: ChunkedZipIndex | null = null;
  let fallbackZip: JSZip | null = null;
  let fallbackEntries: JSZip.JSZipObject[] = [];

  await verifyZipHeaderAndLimit(file, filename);

  try {
    chunkedIndex = await indexZipFromBlobChunked(file, filename, onProgress);
  } catch (chunkErr) {
    chunkedIndex = null;
    const { name, message } = extractBinaryErrorDetails(chunkErr);
    const canFallbackToJsZip =
      /MissingEOCD|InvalidCentralDirectory/i.test(message) &&
      fileSize > 0 &&
      fileSize <= 128 * 1024 * 1024;

    if (!canFallbackToJsZip) {
      console.error('[AutoBuilder] Error leyendo/indexando ZIP:', chunkErr);
      if (
        message.includes('excede el límite máximo') ||
        message.includes('InvalidZipSignature') ||
        message.includes('EmptyFile')
      ) {
        throw chunkErr;
      }
      const isMemoryIssue = /memory|allocation|oom|rangeerror|quota/i.test(
        `${name} ${message}`
      );
      const hint = isMemoryIssue
        ? 'Memoria insuficiente en el navegador móvil.'
        : 'Verifica que el archivo esté completo en el almacenamiento local y no esté dañado.';
      throw new Error(
        `Error [${name}] analizando "${filename}" (${reportedSizeLabel}): ${message} ${hint}`
      );
    }

    let slicedBytes: Uint8Array | null = null;
    try {
      slicedBytes = await readFileInSlicesWithProgress(file, filename, onProgress);
      onProgress?.({
        stage: 'indexing',
        loadedBytes: fileSize,
        totalBytes: fileSize,
        percent: 25,
        detail: `Descomprimiendo índice ZIP (${reportedSizeLabel})...`,
      });
      await yieldToUiFrame(CHUNK_YIELD_DELAY_MS);

      fallbackZip = await JSZip.loadAsync(slicedBytes);
      slicedBytes = null;

      const collected: JSZip.JSZipObject[] = [];
      fallbackZip.forEach((relativePath, zipEntry) => {
        if (!zipEntry.dir && !isIgnoredZipEntryPath(relativePath)) {
          collected.push(zipEntry);
        }
      });
      fallbackEntries = collected;

      onProgress?.({
        stage: 'indexing',
        loadedBytes: fileSize,
        totalBytes: fileSize,
        percent: 100,
        detail: `${fallbackEntries.length} entradas indexadas (${reportedSizeLabel}).`,
      });
    } catch (zipErr) {
      slicedBytes = null;
      fallbackZip = null;
      fallbackEntries = [];
      const zipErrInfo = extractBinaryErrorDetails(zipErr);
      throw new Error(
        `Error al descomprimir [${zipErrInfo.name}] "${filename}" (${reportedSizeLabel}): ${zipErrInfo.message}. El archivo ZIP podría estar dañado o protegido con contraseña.`
      );
    }
  }

  const totalRawCount = chunkedIndex
    ? chunkedIndex.entries.length
    : fallbackEntries.length;

  if (totalRawCount === 0) {
    chunkedIndex = null;
    fallbackZip = null;
    fallbackEntries = [];
    throw new Error('El archivo ZIP está vacío o no contiene archivos de proyecto.');
  }

  onProgress?.({
    stage: 'analyzing',
    loadedBytes: 0,
    totalBytes: fileSize,
    percent: 5,
    detail: `Analizando estructura de ${totalRawCount} entradas (0 B / ${reportedSizeLabel})...`,
  });
  await yieldToUiFrame(CHUNK_YIELD_DELAY_MS);

  const rootPrefix = chunkedIndex
    ? detectRootPrefixInPlace(chunkedIndex.entries.length, (idx) => {
        const entry = chunkedIndex!.entries[idx];
        return entry.isDirectory ? null : entry.rawName;
      })
    : detectRootPrefixInPlace(
        fallbackEntries.length,
        (idx) => fallbackEntries[idx].name
      );

  const relativePathProp =
    'webkitRelativePath' in file &&
    typeof (file as File).webkitRelativePath === 'string' &&
    (file as File).webkitRelativePath.trim()
      ? (file as File).webkitRelativePath.trim()
      : null;

  const sourceOriginLabel = relativePathProp
    ? relativePathProp
    : rootPrefix
    ? `${filename} → carpeta interna "${rootPrefix.replace(/\/$/, '')}/"`
    : `${filename} (raíz directa del paquete)`;

  const allFiles: DetectedFileItem[] = [];
  let totalContentBytes = 0;
  let assetCount = 0;
  let assetTotalBytes = 0;
  const detectedAssetDirs = new Set<string>();

  let hasAndroidFolder = false;
  let hasCapacitorConfigTs = false;
  let hasCapacitorConfigJson = false;
  let hasCapacitorPluginsJson = false;
  let hasServerTs = false;
  let hasElectronMain = false;
  let hasIndexHtml = false;
  let hasDistIndexHtml = false;
  let hasBuildIndexHtml = false;
  let hasSrcFolder = false;
  let viteConfigPath: string | null = null;

  let existingIconPath: string | null = null;
  let bestIconPriority = Number.POSITIVE_INFINITY;

  let chunkedViteConfigEntry: ChunkedZipEntry | null = null;
  let chunkedPackageJsonEntry: ChunkedZipEntry | null = null;
  let chunkedMetadataJsonEntry: ChunkedZipEntry | null = null;
  let chunkedIndexHtmlEntry: ChunkedZipEntry | null = null;
  let chunkedDistIndexHtmlEntry: ChunkedZipEntry | null = null;
  let chunkedCapConfigJsonEntry: ChunkedZipEntry | null = null;
  let chunkedAppBuildGradleEntry: ChunkedZipEntry | null = null;
  let chunkedVersionPropsEntry: ChunkedZipEntry | null = null;

  let jszipViteConfigObj: JSZip.JSZipObject | null = null;
  let jszipPackageJsonObj: JSZip.JSZipObject | null = null;
  let jszipMetadataJsonObj: JSZip.JSZipObject | null = null;
  let jszipIndexHtmlObj: JSZip.JSZipObject | null = null;
  let jszipDistIndexHtmlObj: JSZip.JSZipObject | null = null;
  let jszipCapConfigJsonObj: JSZip.JSZipObject | null = null;
  let jszipAppBuildGradleObj: JSZip.JSZipObject | null = null;
  let jszipVersionPropsObj: JSZip.JSZipObject | null = null;

  let hasPackageJson = false;
  let hasMetadataJson = false;
  const networkScanQueue: Array<{
    relPath: string;
    chunkedEntry: ChunkedZipEntry | null;
    jszipEntry: JSZip.JSZipObject | null;
  }> = [];

  const processSingleMetadataRecord = (
    rawName: string,
    sizeBytes: number,
    chunkedEntry: ChunkedZipEntry | null,
    jszipEntry: JSZip.JSZipObject | null
  ) => {
    const relPath =
      rootPrefix && rawName.startsWith(rootPrefix)
        ? rawName.slice(rootPrefix.length)
        : rawName;

    if (!relPath || isToolingCachePath(relPath)) return;

    const lower = relPath.toLowerCase();
    const iconPriority = ICON_CANDIDATE_PRIORITY_INDEX.get(lower);
    if (iconPriority !== undefined && iconPriority < bestIconPriority) {
      bestIconPriority = iconPriority;
      existingIconPath = relPath;
    }

    if (lower.startsWith('android/')) hasAndroidFolder = true;
    if (lower.startsWith('src/')) hasSrcFolder = true;
    if (lower === 'capacitor.config.ts') hasCapacitorConfigTs = true;
    if (lower === 'capacitor.config.json') {
      hasCapacitorConfigJson = true;
      if (chunkedEntry) chunkedCapConfigJsonEntry = chunkedEntry;
      if (jszipEntry) jszipCapConfigJsonObj = jszipEntry;
    }
    if (lower === 'android/app/build.gradle') {
      if (chunkedEntry) chunkedAppBuildGradleEntry = chunkedEntry;
      if (jszipEntry) jszipAppBuildGradleObj = jszipEntry;
    }
    if (lower === 'android/version.properties') {
      if (chunkedEntry) chunkedVersionPropsEntry = chunkedEntry;
      if (jszipEntry) jszipVersionPropsObj = jszipEntry;
    }
    if (lower === 'capacitor.plugins.json') hasCapacitorPluginsJson = true;
    if (lower === 'server.ts' || lower === 'server.js') hasServerTs = true;
    if (lower === 'index.html') {
      hasIndexHtml = true;
      if (chunkedEntry) chunkedIndexHtmlEntry = chunkedEntry;
      if (jszipEntry) jszipIndexHtmlObj = jszipEntry;
    }
    if (lower === 'dist/index.html') {
      hasDistIndexHtml = true;
      if (chunkedEntry) chunkedDistIndexHtmlEntry = chunkedEntry;
      if (jszipEntry) jszipDistIndexHtmlObj = jszipEntry;
    }
    if (lower === 'build/index.html') {
      hasBuildIndexHtml = true;
      if (chunkedEntry && !chunkedDistIndexHtmlEntry) {
        chunkedDistIndexHtmlEntry = chunkedEntry;
      }
      if (jszipEntry && !jszipDistIndexHtmlObj) {
        jszipDistIndexHtmlObj = jszipEntry;
      }
    }
    if (
      lower === 'vite.config.ts' ||
      lower === 'vite.config.js' ||
      lower === 'vite.config.mts' ||
      lower === 'vite.config.mjs'
    ) {
      viteConfigPath = relPath;
      if (chunkedEntry) chunkedViteConfigEntry = chunkedEntry;
      if (jszipEntry) jszipViteConfigObj = jszipEntry;
    }
    if (lower === 'electron/main.cjs' || lower === 'electron/main.js') {
      hasElectronMain = true;
    }
    if (lower === 'package.json') {
      hasPackageJson = true;
      if (chunkedEntry) chunkedPackageJsonEntry = chunkedEntry;
      if (jszipEntry) jszipPackageJsonObj = jszipEntry;
    }
    if (lower === 'metadata.json') {
      hasMetadataJson = true;
      if (chunkedEntry) chunkedMetadataJsonEntry = chunkedEntry;
      if (jszipEntry) jszipMetadataJsonObj = jszipEntry;
    }

    const category = inferCategory(relPath);
    totalContentBytes += sizeBytes;
    if (category === 'asset') {
      assetCount += 1;
      assetTotalBytes += sizeBytes;
    }

    const segments = relPath.split('/');
    if (segments.length >= 2) {
      const topDir = segments[0];
      const topLower = topDir.toLowerCase();
      const twoLevelDir =
        segments.length >= 3 ? `${segments[0]}/${segments[1]}` : '';
      const twoLevelLower = twoLevelDir.toLowerCase();

      if (
        twoLevelLower === 'src/assets' ||
        (topLower === 'src' && category === 'asset' && segments.length >= 3)
      ) {
        detectedAssetDirs.add(twoLevelDir);
      } else if (
        !NON_ASSET_SYSTEM_PREFIXES.has(topLower) &&
        (KNOWN_ASSET_ROOT_DIRS.has(topLower) || category === 'asset')
      ) {
        detectedAssetDirs.add(topDir);
      }
    }

    const name = segments[segments.length - 1] || relPath;
    if (
      networkScanQueue.length < MAX_NET_SCAN_FILES &&
      isNetworkScanCandidate(relPath, sizeBytes)
    ) {
      networkScanQueue.push({
        relPath,
        chunkedEntry,
        jszipEntry,
      });
    }
    allFiles.push({
      path: relPath,
      name,
      sizeBytes,
      category,
      isKeyFile: isPriorityFile(relPath),
    });
  };

  if (chunkedIndex) {
    const entries = chunkedIndex.entries;
    const len = entries.length;
    for (let idx = 0; idx < len; idx++) {
      const entry = entries[idx];
      if (!entry.isDirectory && !isIgnoredZipEntryPath(entry.rawName)) {
        processSingleMetadataRecord(
          entry.rawName,
          entry.uncompressedSize,
          entry,
          null
        );
      }
      if (idx > 0 && idx % 400 === 0) {
        const ratio = idx / len;
        const pct = Math.min(75, Math.max(10, Math.round(10 + ratio * 65)));
        const analyzedBytes = Math.round(fileSize * ratio);
        onProgress?.({
          stage: 'analyzing',
          loadedBytes: analyzedBytes,
          totalBytes: fileSize,
          percent: pct,
          detail: `Analizando ${idx}/${len} archivos (${formatBytesReadable(analyzedBytes)} / ${reportedSizeLabel})...`,
        });
        await yieldToUiFrame(CHUNK_YIELD_DELAY_MS);
      }
    }
    // Free full index array immediately after single-pass extraction
    chunkedIndex.entries.length = 0;
    chunkedIndex = null;
  } else {
    const len = fallbackEntries.length;
    for (let idx = 0; idx < len; idx++) {
      const entry = fallbackEntries[idx];
      processSingleMetadataRecord(
        entry.name,
        getEntryUncompressedSize(entry),
        null,
        entry
      );
      if (idx > 0 && idx % 400 === 0) {
        const ratio = idx / len;
        const pct = Math.min(75, Math.max(10, Math.round(10 + ratio * 65)));
        const analyzedBytes = Math.round(fileSize * ratio);
        onProgress?.({
          stage: 'analyzing',
          loadedBytes: analyzedBytes,
          totalBytes: fileSize,
          percent: pct,
          detail: `Analizando ${idx}/${len} archivos (${formatBytesReadable(analyzedBytes)} / ${reportedSizeLabel})...`,
        });
        await yieldToUiFrame(CHUNK_YIELD_DELAY_MS);
      }
    }
    fallbackEntries.length = 0;
    fallbackEntries = [];
  }

  onProgress?.({
    stage: 'analyzing',
    loadedBytes: fileSize,
    totalBytes: fileSize,
    percent: 82,
    detail: `Leyendo configuración de package.json, HTML y Vite (${reportedSizeLabel})...`,
  });

  allFiles.sort((a, b) => {
    if (a.isKeyFile !== b.isKeyFile) return a.isKeyFile ? -1 : 1;
    return a.path.localeCompare(b.path);
  });

  let projectName = filename.replace(/\.zip$/i, '');
  let projectDescription = '';
  let projectVersion = '1.0.0';
  let hasValidPackageVersion = false;
  let packageJsonRaw: string | null = null;
  let packageJsonError: string | null = null;
  let metadataJsonRaw: string | null = null;
  let hasBuildScript = false;
  let hasViteDependency = false;
  const validationWarnings: string[] = [];
  const validationErrors: string[] = [];

  const readPriorityConfigText = async (
    chunkedEntry: ChunkedZipEntry | null,
    jszipObj: JSZip.JSZipObject | null
  ): Promise<string | null> => {
    if (chunkedEntry) {
      return readChunkedZipEntryText(file, chunkedEntry);
    }
    if (jszipObj) {
      return jszipObj.async('string');
    }
    return null;
  };

  if (hasMetadataJson) {
    try {
      metadataJsonRaw = await readPriorityConfigText(
        chunkedMetadataJsonEntry,
        jszipMetadataJsonObj
      );
      if (metadataJsonRaw) {
        const parsedMeta = JSON.parse(metadataJsonRaw) as {
          name?: unknown;
          description?: unknown;
        };
        if (typeof parsedMeta.name === 'string' && parsedMeta.name.trim()) {
          projectName = parsedMeta.name.trim();
        }
        if (
          typeof parsedMeta.description === 'string' &&
          parsedMeta.description.trim()
        ) {
          projectDescription = parsedMeta.description.trim();
        }
      }
    } catch {
      // Non-fatal if metadata.json is malformed
    }
    chunkedMetadataJsonEntry = null;
    jszipMetadataJsonObj = null;
  }

  if (hasPackageJson) {
    try {
      packageJsonRaw = await readPriorityConfigText(
        chunkedPackageJsonEntry,
        jszipPackageJsonObj
      );
      if (packageJsonRaw) {
        const parsed = JSON.parse(packageJsonRaw) as {
          name?: unknown;
          description?: unknown;
          version?: unknown;
          scripts?: Record<string, unknown>;
          dependencies?: Record<string, unknown>;
          devDependencies?: Record<string, unknown>;
        };
        if (typeof parsed.name === 'string' && parsed.name.trim()) {
          projectName = parsed.name.trim();
        }
        if (
          !projectDescription &&
          typeof parsed.description === 'string' &&
          parsed.description.trim()
        ) {
          projectDescription = parsed.description.trim();
        }
        if (
          typeof parsed.version === 'string' &&
          !isZeroOrEmptyVersionName(parsed.version)
        ) {
          projectVersion = normalizeApkVersionName(parsed.version, '1.0.0');
          hasValidPackageVersion = true;
        }
        hasBuildScript = Boolean(
          parsed.scripts &&
            typeof parsed.scripts.build === 'string' &&
            parsed.scripts.build.trim().length > 0
        );
        hasViteDependency = Boolean(
          parsed.dependencies?.vite || parsed.devDependencies?.vite
        );
      }
    } catch {
      packageJsonError = 'package.json contiene JSON inválido y no se pudo analizar.';
      validationErrors.push(packageJsonError);
    }
    chunkedPackageJsonEntry = null;
    jszipPackageJsonObj = null;
  }

  if ((hasIndexHtml || hasDistIndexHtml || hasBuildIndexHtml) && !projectDescription) {
    try {
      const htmlText = await readPriorityConfigText(
        chunkedIndexHtmlEntry ?? chunkedDistIndexHtmlEntry,
        jszipIndexHtmlObj ?? jszipDistIndexHtmlObj
      );
      if (htmlText) {
        const meta = extractHtmlMeta(htmlText);
        if (meta.description) {
          projectDescription = meta.description;
        }
        if (
          meta.title &&
          (!hasPackageJson || projectName === filename.replace(/\.zip$/i, ''))
        ) {
          projectName = meta.title;
        }
      }
    } catch {
      // Ignore HTML parse failure
    }
  }
  chunkedIndexHtmlEntry = null;
  chunkedDistIndexHtmlEntry = null;
  jszipIndexHtmlObj = null;
  jszipDistIndexHtmlObj = null;

  if (!projectDescription) {
    projectDescription = `Aplicación ${projectName} empaquetada con AutoBuilder Studio.`;
  }

  const prebuiltDistDir = hasDistIndexHtml
    ? 'dist'
    : hasBuildIndexHtml
    ? 'build'
    : null;

  let viteOutDir = prebuiltDistDir ?? 'dist';
  if (viteConfigPath) {
    try {
      const viteText = await readPriorityConfigText(
        chunkedViteConfigEntry,
        jszipViteConfigObj
      );
      if (viteText) {
        viteOutDir = extractViteOutDir(viteText);
      }
    } catch {
      viteOutDir = prebuiltDistDir ?? 'dist';
    }
  }
  chunkedViteConfigEntry = null;
  jszipViteConfigObj = null;

  let existingAppId: string | null = null;
  let existingVersionCode: number | null = null;

  if (hasCapacitorConfigJson) {
    try {
      const capRaw = await readPriorityConfigText(
        chunkedCapConfigJsonEntry,
        jszipCapConfigJsonObj
      );
      if (capRaw) {
        const capParsed = JSON.parse(capRaw) as { appId?: unknown; appName?: unknown };
        if (typeof capParsed.appId === 'string' && capParsed.appId.trim()) {
          existingAppId = capParsed.appId.trim();
        }
      }
    } catch {
      // Ignore malformed capacitor.config.json
    }
  }
  chunkedCapConfigJsonEntry = null;
  jszipCapConfigJsonObj = null;

  if (chunkedVersionPropsEntry || jszipVersionPropsObj) {
    try {
      const propsRaw = await readPriorityConfigText(
        chunkedVersionPropsEntry,
        jszipVersionPropsObj
      );
      if (propsRaw) {
        const appIdMatch = propsRaw.match(/^appId\s*=\s*(.+)$/m);
        const vCodeMatch = propsRaw.match(/^versionCode\s*=\s*(\d+)/m);
        const vNameMatch = propsRaw.match(/^versionName\s*=\s*(.+)$/m);
        if (appIdMatch?.[1]?.trim()) {
          existingAppId = appIdMatch[1].trim();
        }
        if (vCodeMatch?.[1]) {
          const parsedCode = parseInt(vCodeMatch[1], 10);
          if (Number.isFinite(parsedCode) && parsedCode >= 1) {
            existingVersionCode = parsedCode;
          }
        }
        if (
          vNameMatch?.[1] &&
          !isZeroOrEmptyVersionName(vNameMatch[1]) &&
          (!hasPackageJson || !hasValidPackageVersion)
        ) {
          projectVersion = normalizeApkVersionName(vNameMatch[1], '1.0.0');
          hasValidPackageVersion = true;
        }
      }
    } catch {
      // Ignore malformed version.properties
    }
  }
  chunkedVersionPropsEntry = null;
  jszipVersionPropsObj = null;

  if (chunkedAppBuildGradleEntry || jszipAppBuildGradleObj) {
    try {
      const gradleRaw = await readPriorityConfigText(
        chunkedAppBuildGradleEntry,
        jszipAppBuildGradleObj
      );
      if (gradleRaw) {
        const appIdMatch = gradleRaw.match(/applicationId\s+["']([^"']+)["']/);
        const vCodeMatch = gradleRaw.match(/versionCode\s+(\d+)/);
        const vNameMatch = gradleRaw.match(/versionName\s+["']([^"']+)["']/);
        if (!existingAppId && appIdMatch?.[1]?.trim()) {
          existingAppId = appIdMatch[1].trim();
        }
        if (existingVersionCode === null && vCodeMatch?.[1]) {
          const parsedCode = parseInt(vCodeMatch[1], 10);
          if (Number.isFinite(parsedCode) && parsedCode >= 1) {
            existingVersionCode = parsedCode;
          }
        }
        if (
          vNameMatch?.[1] &&
          !isZeroOrEmptyVersionName(vNameMatch[1]) &&
          (!hasPackageJson || !hasValidPackageVersion)
        ) {
          projectVersion = normalizeApkVersionName(vNameMatch[1], '1.0.0');
          hasValidPackageVersion = true;
        }
      }
    } catch {
      // Ignore gradle parse failure
    }
  }
  projectVersion = normalizeApkVersionName(projectVersion, '1.0.0');
  chunkedAppBuildGradleEntry = null;
  jszipAppBuildGradleObj = null;

  const detectedUrlsSet = new Set<string>();
  const detectedTitanRefsSet = new Set<string>();
  const existingMultiplayerFilesSet = new Set<string>();
  const activeRoomsFilesSet = new Set<string>();
  let hasMultiplayerSignals = false;
  let hasUnsafeJsonParse = false;
  let hasWebSocketModule = false;
  let hasWebRtcOrPeerJs = false;
  let hasHttpJsonRoomsClient = false;
  let hasActiveRoomsFlow = false;
  let hasLocalFallback = false;
  let hasExistingNetworkGuard = allFiles.some(
    (f) =>
      f.path === 'public/autobuilder-network-guard.js' ||
      f.path === 'autobuilder-network-guard.js' ||
      f.path === `${viteOutDir}/autobuilder-network-guard.js`
  );
  let scannedFilesCount = 0;

  if (packageJsonRaw) {
    if (/\btitan\b|@titan/i.test(packageJsonRaw)) {
      detectedTitanRefsSet.add('package.json');
    }
    if (/peerjs|socket\.io|ws["']|multiplayer|webrtc/i.test(packageJsonRaw)) {
      hasMultiplayerSignals = true;
    }
    if (/peerjs/i.test(packageJsonRaw)) {
      hasWebRtcOrPeerJs = true;
    }
    if (/socket\.io|["']ws["']/i.test(packageJsonRaw)) {
      hasWebSocketModule = true;
    }
  }

  for (const item of networkScanQueue) {
    try {
      const content = await readPriorityConfigText(
        item.chunkedEntry,
        item.jszipEntry
      );
      if (!content) continue;
      scannedFilesCount += 1;

      for (const u of extractAppUrlsFromText(content)) {
        detectedUrlsSet.add(u);
      }

      if (/\b(titan|titán|titan-sdk|titan-server|@titan)\b/i.test(content)) {
        detectedTitanRefsSet.add(item.relPath);
      }

      const fileHasWs =
        /\bnew\s+WebSocket\s*\(|socket\.io|wss?:\/\/[^\s'"]+/i.test(content);
      const fileHasWebRtc =
        /\b(RTCPeerConnection|webkitRTCPeerConnection|createDataChannel|PeerJS|new\s+Peer\s*\()\b/i.test(
          content
        );
      const fileHasRoomsFlow =
        /\b(salas?\s+activas?|activeRooms|createRoom|joinRoom|crearSala|unirseASala|roomsList|listaSalas|\/api\/(rooms?|salas?))\b/i.test(
          content
        );
      const fileHasHttpJsonRooms =
        /\bfetch\s*\(/i.test(content) &&
        /\b(rooms?|salas?|lobby|match|signal)\b/i.test(content);
      const fileHasLocalFallback =
        /\b(single-player-local|un\s+jugador\s*\(?local\)?|localFallback|modo\s+local|autobuilder:local-fallback)\b/i.test(
          content
        );

      if (fileHasWs) {
        hasWebSocketModule = true;
        existingMultiplayerFilesSet.add(item.relPath);
      }
      if (fileHasWebRtc) {
        hasWebRtcOrPeerJs = true;
        existingMultiplayerFilesSet.add(item.relPath);
      }
      if (fileHasHttpJsonRooms) {
        hasHttpJsonRoomsClient = true;
        existingMultiplayerFilesSet.add(item.relPath);
      }
      if (fileHasRoomsFlow) {
        hasActiveRoomsFlow = true;
        activeRoomsFilesSet.add(item.relPath);
      }
      if (fileHasLocalFallback) {
        hasLocalFallback = true;
      }
      if (
        content.includes('__AUTOBUILDER_NETWORK__') ||
        content.includes('autobuilder-network-guard.js')
      ) {
        hasExistingNetworkGuard = true;
      }

      if (
        fileHasWs ||
        fileHasWebRtc ||
        fileHasRoomsFlow ||
        fileHasHttpJsonRooms ||
        /\b(multiplayer|multijugador|roomCode)\b/i.test(content)
      ) {
        hasMultiplayerSignals = true;
      }

      if (
        (/\bJSON\.parse\s*\(/i.test(content) || /\.json\s*\(\s*\)/i.test(content)) &&
        !/content-type/i.test(content) &&
        !content.includes('__AUTOBUILDER_NETWORK__')
      ) {
        hasUnsafeJsonParse = true;
      }
    } catch {
      // Skip unreadable scan candidate safely
    } finally {
      item.chunkedEntry = null;
      item.jszipEntry = null;
    }
  }
  networkScanQueue.length = 0;

  chunkedViteConfigEntry = null;
  jszipViteConfigObj = null;
  // Release JSZip container reference once all priority config & scan strings are extracted
  fallbackZip = null;

  const unbundledAssetDirs = Array.from(detectedAssetDirs).sort();
  detectedAssetDirs.clear();

  let projectKind: ProjectKind = 'invalid';
  if (hasPackageJson && !packageJsonError) {
    if (hasBuildScript && (hasSrcFolder || hasViteDependency || !prebuiltDistDir)) {
      projectKind = 'vite-with-build';
    } else if (prebuiltDistDir && !hasSrcFolder && !hasBuildScript) {
      projectKind = 'prebuilt-dist';
      validationWarnings.push(
        `Se detectó compilado previo en "${prebuiltDistDir}/"; se conservarán el 100% de sus archivos y assets sin sobrescribirlos.`
      );
    } else if (hasBuildScript) {
      projectKind = 'vite-with-build';
    } else {
      projectKind = 'node-without-build';
      if (hasViteDependency) {
        validationWarnings.push(
          'package.json no define script "build"; se inyectará "vite build --base=./" y preservación de assets.'
        );
      } else if (hasIndexHtml) {
        validationWarnings.push(
          'package.json no define script "build"; se empaquetará como web/juego estático copiando el 100% de archivos y assets a dist/.'
        );
      } else if (prebuiltDistDir) {
        projectKind = 'prebuilt-dist';
        validationWarnings.push(
          `Se conservará íntegramente la carpeta "${prebuiltDistDir}/" precompilada.`
        );
      } else {
        validationErrors.push(
          'package.json no tiene script "build", tampoco index.html en raíz ni dist/index.html.'
        );
      }
    }
  } else if (!hasPackageJson && prebuiltDistDir && !hasIndexHtml) {
    projectKind = 'prebuilt-dist';
    validationWarnings.push(
      `Proyecto precompilado detectado en "${prebuiltDistDir}/"; se preservará intacto al 100%.`
    );
  } else if (!hasPackageJson && hasIndexHtml) {
    projectKind = 'static-html';
    validationWarnings.push(
      'Proyecto/juego web estático sin package.json; se sintetizará uno manteniendo intactos el 100% de los assets.'
    );
  } else if (!hasPackageJson && !hasIndexHtml) {
    projectKind = 'invalid';
    validationErrors.push(
      'No se encontró package.json, index.html ni dist/index.html en la raíz del proyecto.'
    );
  }

  if (unbundledAssetDirs.length > 0 && projectKind === 'vite-with-build') {
    validationWarnings.push(
      `Carpetas de recursos detectadas (${unbundledAssetDirs.join(', ')}); se preservarán íntegras tras el build para que no se recorten.`
    );
  }

  if (rootPrefix) {
    validationWarnings.push(
      `Subcarpeta raíz "${rootPrefix}" normalizada automáticamente a la raíz del proyecto.`
    );
  }

  const keyFiles = allFiles.filter((f) => f.isKeyFile);
  const displayKeyFiles = keyFiles.length > 0 ? keyFiles : allFiles.slice(0, 12);

  onProgress?.({
    stage: 'analyzing',
    loadedBytes: fileSize,
    totalBytes: fileSize,
    percent: 100,
    detail: 'Análisis completado.',
  });

  return {
    analysis: {
      archiveName: filename,
      sourceOriginLabel,
      archiveSizeBytes: fileSize,
      totalContentBytes,
      assetCount,
      assetTotalBytes,
      unbundledAssetDirs,
      prebuiltDistDir,
      rootPrefix,
      projectName,
      projectDescription,
      projectVersion,
      projectKind,
      hasPackageJson,
      hasMetadataJson,
      metadataJsonRaw,
      existingIconPath,
      existingAppId,
      existingVersionCode,
      hasBuildScript,
      hasViteDependency,
      hasIndexHtml,
      viteConfigPath,
      viteOutDir,
      packageJsonRaw,
      packageJsonError,
      validationWarnings,
      validationErrors,
      hasAndroidFolder,
      hasCapacitorConfigTs,
      hasCapacitorConfigJson,
      hasCapacitorPluginsJson,
      hasServerTs,
      hasViteConfig: Boolean(viteConfigPath),
      hasElectronMain,
      totalFiles: allFiles.length,
      keyFiles: displayKeyFiles,
      allFiles,
      networkScan: {
        detectedUrls: Array.from(detectedUrlsSet),
        detectedTitanRefs: Array.from(detectedTitanRefsSet),
        hasMultiplayerSignals,
        hasUnsafeJsonParse,
        scannedFilesCount,
        hasWebSocketModule,
        hasWebRtcOrPeerJs,
        hasHttpJsonRoomsClient,
        hasActiveRoomsFlow,
        hasLocalFallback,
        hasExistingNetworkGuard,
        existingMultiplayerFiles: Array.from(existingMultiplayerFilesSet).slice(0, 10),
        activeRoomsFiles: Array.from(activeRoomsFilesSet).slice(0, 10),
      },
    },
  };
}

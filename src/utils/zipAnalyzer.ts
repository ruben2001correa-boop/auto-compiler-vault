import JSZip from 'jszip';
import {
  extractBinaryErrorDetails,
  formatBytesReadable,
  indexZipFromBlobChunked,
  MAX_ZIP_SIZE_BYTES,
  MAX_ZIP_SIZE_LABEL,
  readChunkedZipEntryText,
  yieldToUiFrame,
  type ChunkedZipEntry,
  type ChunkedZipProgress,
  type ChunkedZipProgressCallback,
} from './chunkedZip';
import type {
  DetectedFileItem,
  ProjectAnalysis,
  ProjectKind,
} from '../types/builder';

export { formatBytesReadable, MAX_ZIP_SIZE_BYTES, MAX_ZIP_SIZE_LABEL };
export type ZipReadProgress = ChunkedZipProgress;
export type ZipReadProgressCallback = ChunkedZipProgressCallback;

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

function detectRootPrefix(rawPaths: string[]): string {
  const nonIgnored = rawPaths.filter(
    (p) => !p.startsWith('__MACOSX/') && !p.endsWith('.DS_Store') && p.length > 0
  );
  if (nonIgnored.length === 0) return '';

  const firstSegments = new Set<string>();
  let allHaveSlash = true;

  for (const p of nonIgnored) {
    const slashIdx = p.indexOf('/');
    if (slashIdx === -1) {
      allHaveSlash = false;
      break;
    }
    firstSegments.add(p.slice(0, slashIdx + 1));
  }

  if (!allHaveSlash || firstSegments.size !== 1) {
    return '';
  }

  const candidate = Array.from(firstSegments)[0];
  const standardRootFolders = new Set([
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

  if (standardRootFolders.has(candidate.toLowerCase())) {
    return '';
  }

  const strippedPaths = nonIgnored.map((p) => p.slice(candidate.length).toLowerCase());
  const hasRootMarker = strippedPaths.some(
    (p) =>
      p === 'package.json' ||
      p === 'index.html' ||
      p === 'dist/index.html' ||
      p === 'build/index.html' ||
      p.startsWith('vite.config.') ||
      p === 'src/main.tsx' ||
      p === 'src/main.ts' ||
      p.startsWith('android/')
  );

  return hasRootMarker ? candidate : '';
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

type EntrySource =
  | { kind: 'chunked'; file: Blob; entry: ChunkedZipEntry }
  | { kind: 'jszip'; entry: JSZip.JSZipObject };

async function readEntryAsText(source: EntrySource | null): Promise<string | null> {
  if (!source) return null;
  if (source.kind === 'chunked') {
    return readChunkedZipEntryText(source.file, source.entry);
  }
  return source.entry.async('string');
}

export async function analyzeProjectZip(
  file: File | Blob,
  filename: string,
  onProgress?: ZipReadProgressCallback
): Promise<{ analysis: ProjectAnalysis }> {
  const fileSize = file.size || 0;
  const reportedSizeLabel = formatBytesReadable(fileSize);

  interface NormalizedRawEntry {
    rawName: string;
    sizeBytes: number;
    source: EntrySource;
  }

  const rawEntries: NormalizedRawEntry[] = [];
  const allRawPaths: string[] = [];

  try {
    const chunkedIndex = await indexZipFromBlobChunked(file, filename, onProgress);
    for (const entry of chunkedIndex.entries) {
      if (
        entry.isDirectory ||
        entry.rawName.startsWith('__MACOSX/') ||
        entry.rawName.endsWith('.DS_Store')
      ) {
        continue;
      }
      rawEntries.push({
        rawName: entry.rawName,
        sizeBytes: entry.uncompressedSize,
        source: { kind: 'chunked', file, entry },
      });
      allRawPaths.push(entry.rawName);
    }
  } catch (chunkErr) {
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

    onProgress?.({
      stage: 'indexing',
      loadedBytes: fileSize,
      totalBytes: fileSize,
      percent: 50,
      detail: `Usando lector ZIP alternativo (${reportedSizeLabel})...`,
    });
    await yieldToUiFrame();

    try {
      const zip = await JSZip.loadAsync(file);
      zip.forEach((relativePath, zipEntry) => {
        if (
          zipEntry.dir ||
          relativePath.startsWith('__MACOSX/') ||
          relativePath.endsWith('.DS_Store')
        ) {
          return;
        }
        rawEntries.push({
          rawName: relativePath,
          sizeBytes: getEntryUncompressedSize(zipEntry),
          source: { kind: 'jszip', entry: zipEntry },
        });
        allRawPaths.push(relativePath);
      });
    } catch (zipErr) {
      const zipErrInfo = extractBinaryErrorDetails(zipErr);
      throw new Error(
        `Error al descomprimir [${zipErrInfo.name}] "${filename}" (${reportedSizeLabel}): ${zipErrInfo.message}. El archivo ZIP podría estar dañado o protegido con contraseña.`
      );
    }
  }

  if (rawEntries.length === 0) {
    throw new Error('El archivo ZIP está vacío o no contiene archivos de proyecto.');
  }

  onProgress?.({
    stage: 'analyzing',
    loadedBytes: fileSize,
    totalBytes: fileSize,
    percent: 45,
    detail: `Analizando estructura de ${rawEntries.length} archivos...`,
  });
  await yieldToUiFrame();

  const rootPrefix = detectRootPrefix(allRawPaths);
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
  const lowerPathMap = new Map<string, string>();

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
  let viteConfigEntry: EntrySource | null = null;
  let packageJsonEntry: EntrySource | null = null;
  let metadataJsonEntry: EntrySource | null = null;
  let indexHtmlEntry: EntrySource | null = null;
  let distIndexHtmlEntry: EntrySource | null = null;

  for (let idx = 0; idx < rawEntries.length; idx++) {
    const item = rawEntries[idx];
    const relPath =
      rootPrefix && item.rawName.startsWith(rootPrefix)
        ? item.rawName.slice(rootPrefix.length)
        : item.rawName;

    if (!relPath || isToolingCachePath(relPath)) continue;

    const lower = relPath.toLowerCase();
    lowerPathMap.set(lower, relPath);

    if (lower.startsWith('android/')) hasAndroidFolder = true;
    if (lower.startsWith('src/')) hasSrcFolder = true;
    if (lower === 'capacitor.config.ts') hasCapacitorConfigTs = true;
    if (lower === 'capacitor.config.json') hasCapacitorConfigJson = true;
    if (lower === 'capacitor.plugins.json') hasCapacitorPluginsJson = true;
    if (lower === 'server.ts' || lower === 'server.js') hasServerTs = true;
    if (lower === 'index.html') {
      hasIndexHtml = true;
      indexHtmlEntry = item.source;
    }
    if (lower === 'dist/index.html') {
      hasDistIndexHtml = true;
      distIndexHtmlEntry = item.source;
    }
    if (lower === 'build/index.html') {
      hasBuildIndexHtml = true;
      if (!distIndexHtmlEntry) distIndexHtmlEntry = item.source;
    }
    if (
      lower === 'vite.config.ts' ||
      lower === 'vite.config.js' ||
      lower === 'vite.config.mts' ||
      lower === 'vite.config.mjs'
    ) {
      viteConfigPath = relPath;
      viteConfigEntry = item.source;
    }
    if (lower === 'electron/main.cjs' || lower === 'electron/main.js') {
      hasElectronMain = true;
    }
    if (lower === 'package.json') packageJsonEntry = item.source;
    if (lower === 'metadata.json') metadataJsonEntry = item.source;

    const sizeBytes = item.sizeBytes;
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
    allFiles.push({
      path: relPath,
      name,
      sizeBytes,
      category,
      isKeyFile: isPriorityFile(relPath),
    });

    if (idx > 0 && idx % 1500 === 0) {
      await yieldToUiFrame();
    }
  }

  onProgress?.({
    stage: 'analyzing',
    loadedBytes: fileSize,
    totalBytes: fileSize,
    percent: 80,
    detail: 'Leyendo configuración de package.json, HTML y Vite...',
  });

  allFiles.sort((a, b) => {
    if (a.isKeyFile !== b.isKeyFile) return a.isKeyFile ? -1 : 1;
    return a.path.localeCompare(b.path);
  });

  let projectName = filename.replace(/\.zip$/i, '');
  let projectDescription = '';
  let projectVersion = '1.0.0';
  let packageJsonRaw: string | null = null;
  let packageJsonError: string | null = null;
  let metadataJsonRaw: string | null = null;
  let hasBuildScript = false;
  let hasViteDependency = false;
  const validationWarnings: string[] = [];
  const validationErrors: string[] = [];

  if (metadataJsonEntry) {
    try {
      metadataJsonRaw = await readEntryAsText(metadataJsonEntry);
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
  }

  if (packageJsonEntry) {
    try {
      packageJsonRaw = await readEntryAsText(packageJsonEntry);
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
        if (typeof parsed.version === 'string' && parsed.version.trim()) {
          projectVersion = parsed.version.trim();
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
  }

  const htmlMetaEntry = indexHtmlEntry ?? distIndexHtmlEntry;
  if (htmlMetaEntry && !projectDescription) {
    try {
      const htmlText = await readEntryAsText(htmlMetaEntry);
      if (htmlText) {
        const meta = extractHtmlMeta(htmlText);
        if (meta.description) {
          projectDescription = meta.description;
        }
        if (
          meta.title &&
          (!packageJsonEntry || projectName === filename.replace(/\.zip$/i, ''))
        ) {
          projectName = meta.title;
        }
      }
    } catch {
      // Ignore HTML parse failure
    }
  }

  if (!projectDescription) {
    projectDescription = `Aplicación ${projectName} empaquetada con AutoBuilder Studio.`;
  }

  let existingIconPath: string | null = null;
  for (const candidate of ICON_CANDIDATE_PRIORITY) {
    const matched = lowerPathMap.get(candidate);
    if (matched) {
      existingIconPath = matched;
      break;
    }
  }

  const prebuiltDistDir = hasDistIndexHtml
    ? 'dist'
    : hasBuildIndexHtml
    ? 'build'
    : null;

  let viteOutDir = prebuiltDistDir ?? 'dist';
  if (viteConfigEntry) {
    try {
      const viteText = await readEntryAsText(viteConfigEntry);
      if (viteText) {
        viteOutDir = extractViteOutDir(viteText);
      }
    } catch {
      viteOutDir = prebuiltDistDir ?? 'dist';
    }
  }

  const unbundledAssetDirs = Array.from(detectedAssetDirs).sort();

  let projectKind: ProjectKind = 'invalid';
  if (packageJsonEntry && !packageJsonError) {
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
  } else if (!packageJsonEntry && prebuiltDistDir && !hasIndexHtml) {
    projectKind = 'prebuilt-dist';
    validationWarnings.push(
      `Proyecto precompilado detectado en "${prebuiltDistDir}/"; se preservará intacto al 100%.`
    );
  } else if (!packageJsonEntry && hasIndexHtml) {
    projectKind = 'static-html';
    validationWarnings.push(
      'Proyecto/juego web estático sin package.json; se sintetizará uno manteniendo intactos el 100% de los assets.'
    );
  } else if (!packageJsonEntry && !hasIndexHtml) {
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
      hasPackageJson: Boolean(packageJsonEntry),
      hasMetadataJson: Boolean(metadataJsonEntry),
      metadataJsonRaw,
      existingIconPath,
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
    },
  };
}

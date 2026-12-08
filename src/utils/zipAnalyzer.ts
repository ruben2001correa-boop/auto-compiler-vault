import JSZip from 'jszip';
import type {
  DetectedFileItem,
  ProjectAnalysis,
  ProjectKind,
} from '../types/builder';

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

export type ZipReadProgressStage = 'reading' | 'decompressing' | 'analyzing';

export interface ZipReadProgress {
  stage: ZipReadProgressStage;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
}

export type ZipReadProgressCallback = (progress: ZipReadProgress) => void;

function formatSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extractErrorDetails(err: unknown): { name: string; message: string } {
  if (err instanceof Error) {
    return {
      name: err.name || 'Error',
      message: err.message || 'Error sin descripción',
    };
  }
  if (typeof err === 'object' && err !== null) {
    const obj = err as { name?: unknown; message?: unknown };
    return {
      name: typeof obj.name === 'string' && obj.name ? obj.name : 'DOMError',
      message:
        typeof obj.message === 'string' && obj.message
          ? obj.message
          : JSON.stringify(err),
    };
  }
  return {
    name: 'UnknownError',
    message: String(err || 'Error desconocido'),
  };
}

function yieldToUiPaint(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 16);
  });
}

function readViaFileReader(
  file: Blob,
  onProgress?: ZipReadProgressCallback
): Promise<ArrayBuffer> {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    const expectedTotal = file.size || 0;

    reader.onprogress = (event) => {
      const total = event.lengthComputable && event.total > 0 ? event.total : expectedTotal;
      const loaded = event.loaded || 0;
      const percent = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 0;
      onProgress?.({
        stage: 'reading',
        loadedBytes: loaded,
        totalBytes: total,
        percent,
      });
    };

    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        const finalSize = reader.result.byteLength || expectedTotal;
        onProgress?.({
          stage: 'reading',
          loadedBytes: finalSize,
          totalBytes: finalSize,
          percent: 100,
        });
        resolve(reader.result);
      } else {
        reject(new Error('FileReader no devolvió un ArrayBuffer válido.'));
      }
    };

    reader.onerror = () => {
      reject(
        reader.error ??
          new Error('FileReader falló al leer el archivo desde el almacenamiento.')
      );
    };

    reader.onabort = () => {
      reject(new Error('La lectura del archivo fue cancelada por el navegador.'));
    };

    reader.readAsArrayBuffer(file);
  });
}

async function readFileAsArrayBuffer(
  file: Blob,
  onProgress?: ZipReadProgressCallback
): Promise<ArrayBuffer> {
  const expectedTotal = file.size || 0;
  onProgress?.({
    stage: 'reading',
    loadedBytes: 0,
    totalBytes: expectedTotal,
    percent: 0,
  });

  let readerError: unknown = null;
  if (typeof FileReader !== 'undefined') {
    try {
      return await readViaFileReader(file, onProgress);
    } catch (err) {
      readerError = err;
      console.warn('[AutoBuilder] FileReader falló, intentando file.arrayBuffer():', err);
    }
  }

  if (typeof file.arrayBuffer === 'function') {
    try {
      const buf = await file.arrayBuffer();
      onProgress?.({
        stage: 'reading',
        loadedBytes: buf.byteLength,
        totalBytes: buf.byteLength,
        percent: 100,
      });
      return buf;
    } catch (fallbackErr) {
      const first = readerError ? extractErrorDetails(readerError) : null;
      const second = extractErrorDetails(fallbackErr);
      throw new Error(
        `[${second.name}] ${second.message}${
          first ? ` (FileReader previo: [${first.name}] ${first.message})` : ''
        }`
      );
    }
  }

  if (readerError) {
    const first = extractErrorDetails(readerError);
    throw new Error(`[${first.name}] ${first.message}`);
  }
  throw new Error('El navegador no soporta lectura de archivos binarios (FileReader/arrayBuffer).');
}

export async function analyzeProjectZip(
  file: File | Blob,
  filename: string,
  onProgress?: ZipReadProgressCallback
): Promise<{ analysis: ProjectAnalysis; rawBuffer: ArrayBuffer }> {
  const reportedSizeLabel = formatSizeLabel(file.size || 0);
  let rawBuffer: ArrayBuffer;

  try {
    rawBuffer = await readFileAsArrayBuffer(file, onProgress);
  } catch (readErr) {
    console.error('[AutoBuilder] Error leyendo bytes del archivo ZIP:', readErr);
    const { name, message } = extractErrorDetails(readErr);
    const isMemoryIssue = /memory|allocation|oom|rangeerror|quota/i.test(`${name} ${message}`);
    const causeHint = isMemoryIssue
      ? 'Posible falta de memoria RAM disponible en el navegador móvil al cargar el archivo completo.'
      : 'Fallo de lectura o permisos del selector de archivos del dispositivo (si está en Google Drive/nube, descárgalo primero en almacenamiento interno).';
    throw new Error(
      `Error de lectura [${name}] en "${filename}" (${reportedSizeLabel}): ${message}. ${causeHint}`
    );
  }

  if (rawBuffer.byteLength === 0) {
    throw new Error(
      `Error de lectura [EmptyFile] en "${filename}": el archivo devolvió 0 bytes (tamaño reportado: ${reportedSizeLabel}). Es posible que aún esté descargándose o el proveedor de archivos del teléfono no entregó contenido.`
    );
  }

  const actualSizeLabel = formatSizeLabel(rawBuffer.byteLength);
  const header = new Uint8Array(rawBuffer, 0, Math.min(4, rawBuffer.byteLength));
  const hasZipSignature = header.length >= 2 && header[0] === 0x50 && header[1] === 0x4b;
  if (!hasZipSignature) {
    const hexHeader = Array.from(header)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
    throw new Error(
      `Error de formato [InvalidZipSignature] en "${filename}" (${actualSizeLabel}): no contiene cabecera ZIP válida (PK). Bytes iniciales: ${hexHeader || 'vacío'}.`
    );
  }

  onProgress?.({
    stage: 'decompressing',
    loadedBytes: rawBuffer.byteLength,
    totalBytes: rawBuffer.byteLength,
    percent: 100,
  });
  await yieldToUiPaint();

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(rawBuffer);
  } catch (zipErr) {
    console.error('[AutoBuilder] Error abriendo ZIP con JSZip:', zipErr);
    const { name, message } = extractErrorDetails(zipErr);
    const isMemoryIssue = /memory|allocation|oom|rangeerror/i.test(`${name} ${message}`);
    const causeHint = isMemoryIssue
      ? 'El archivo supera la memoria disponible para descomprimir en este navegador.'
      : 'El ZIP puede estar dañado, incompleto o protegido con contraseña.';
    throw new Error(
      `Error al descomprimir [${name}] "${filename}" (${actualSizeLabel}): ${message}. ${causeHint}`
    );
  }

  onProgress?.({
    stage: 'analyzing',
    loadedBytes: rawBuffer.byteLength,
    totalBytes: rawBuffer.byteLength,
    percent: 100,
  });
  await yieldToUiPaint();

  const fileEntries: JSZip.JSZipObject[] = [];
  const allRawPaths: string[] = [];

  zip.forEach((relativePath, zipEntry) => {
    if (relativePath.startsWith('__MACOSX/') || relativePath.endsWith('.DS_Store')) {
      return;
    }
    if (!zipEntry.dir) {
      fileEntries.push(zipEntry);
      allRawPaths.push(relativePath);
    }
  });

  if (fileEntries.length === 0) {
    throw new Error('El archivo ZIP está vacío o no contiene archivos de proyecto.');
  }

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
  let viteConfigEntry: JSZip.JSZipObject | null = null;
  let packageJsonEntry: JSZip.JSZipObject | null = null;
  let metadataJsonEntry: JSZip.JSZipObject | null = null;
  let indexHtmlEntry: JSZip.JSZipObject | null = null;
  let distIndexHtmlEntry: JSZip.JSZipObject | null = null;

  for (const entry of fileEntries) {
    const relPath =
      rootPrefix && entry.name.startsWith(rootPrefix)
        ? entry.name.slice(rootPrefix.length)
        : entry.name;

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
      indexHtmlEntry = entry;
    }
    if (lower === 'dist/index.html') {
      hasDistIndexHtml = true;
      distIndexHtmlEntry = entry;
    }
    if (lower === 'build/index.html') {
      hasBuildIndexHtml = true;
      if (!distIndexHtmlEntry) distIndexHtmlEntry = entry;
    }
    if (
      lower === 'vite.config.ts' ||
      lower === 'vite.config.js' ||
      lower === 'vite.config.mts' ||
      lower === 'vite.config.mjs'
    ) {
      viteConfigPath = relPath;
      viteConfigEntry = entry;
    }
    if (lower === 'electron/main.cjs' || lower === 'electron/main.js') {
      hasElectronMain = true;
    }
    if (lower === 'package.json') packageJsonEntry = entry;
    if (lower === 'metadata.json') metadataJsonEntry = entry;

    let sizeBytes = getEntryUncompressedSize(entry);
    if (sizeBytes === 0 && isPriorityFile(relPath)) {
      const contentBytes = await entry.async('uint8array');
      sizeBytes = contentBytes.byteLength;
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
    allFiles.push({
      path: relPath,
      name,
      sizeBytes,
      category,
      isKeyFile: isPriorityFile(relPath),
    });
  }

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
      metadataJsonRaw = await metadataJsonEntry.async('string');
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
    } catch {
      // Non-fatal if metadata.json is malformed
    }
  }

  if (packageJsonEntry) {
    try {
      packageJsonRaw = await packageJsonEntry.async('string');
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
    } catch {
      packageJsonError = 'package.json contiene JSON inválido y no se pudo analizar.';
      validationErrors.push(packageJsonError);
    }
  }

  const htmlMetaEntry = indexHtmlEntry ?? distIndexHtmlEntry;
  if (htmlMetaEntry && !projectDescription) {
    try {
      const htmlText = await htmlMetaEntry.async('string');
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
      const viteText = await viteConfigEntry.async('string');
      viteOutDir = extractViteOutDir(viteText);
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

  return {
    rawBuffer,
    analysis: {
      archiveName: filename,
      sourceOriginLabel,
      archiveSizeBytes: rawBuffer.byteLength,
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

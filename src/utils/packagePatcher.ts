import JSZip from 'jszip';
import {
  indexZipFromBlobChunked,
  readChunkedZipEntryBytes,
  yieldToUiFrame,
} from './chunkedZip';
import type {
  AndroidOrientation,
  AppIdentityOverride,
  GeneratedArtifactFile,
  PatchedFileSetResult,
  PatchedProjectFile,
  ProjectAnalysis,
  TargetPlatforms,
  WindowsTarget,
} from '../types/builder';

export interface PackagePatchOptions {
  appName?: string;
  description?: string;
  hasCustomIcon?: boolean;
  targetWindows?: WindowsTarget;
  outDir?: string;
}

export interface BuildPatchedOptions {
  includeAndroidPublicSync?: boolean;
  identity?: AppIdentityOverride;
  forceRelativeBase?: boolean;
  previewOnly?: boolean;
}

const CAPACITOR_VERSION = '^7.6.11';

const GAME_ASSET_FOLDERS = [
  'assets',
  'public',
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
];

export function sanitizeAppId(appName = ''): string {
  const cleaned = String(appName)
    .toLowerCase()
    .replace(/^@[^/]+\//, '')
    .replace(/[^a-z0-9]/g, '');

  const safeSlug =
    !cleaned || /^[0-9]/.test(cleaned)
      ? `app${cleaned || 'builder'}`
      : cleaned;

  return `com.autobuilder.${safeSlug}`;
}

function isValidCapacitorAppId(appId: unknown): appId is string {
  return (
    typeof appId === 'string' &&
    /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(appId.trim())
  );
}

function isValidElectronAppId(appId: unknown): appId is string {
  return (
    typeof appId === 'string' &&
    /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_-]+)+$/.test(appId.trim())
  );
}

function sanitizeProductName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || 'App';
}

function sanitizeZipFileBase(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/^@[^/]+\//, '')
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'proyecto-autobuilder';
}

export function sanitizeArtifactPrefix(name: string): string {
  const cleaned = name
    .replace(/^@[^/]+\//, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'App';
}

function buildPreserveAssetsScript(
  webDir: string,
  copyRootMode: boolean,
  detectedAssetDirs: string[]
): string {
  const safeOutDir = webDir.replace(/['"`\\]/g, '') || 'dist';
  const mergedFolders = Array.from(
    new Set([...GAME_ASSET_FOLDERS, ...detectedAssetDirs])
  );
  const assetListJson = JSON.stringify(mergedFolders, null, 2);

  return `const fs = require('fs');
const path = require('path');

const OUT_DIR = path.resolve(process.cwd(), '${safeOutDir}');
const COPY_ROOT = ${copyRootMode ? 'true' : 'false'};
const ASSET_DIRS = ${assetListJson};
const SKIP_ROOT_ENTRIES = new Set([
  '${safeOutDir}',
  'dist',
  'build',
  'dist-electron',
  'release',
  'node_modules',
  '.git',
  '.github',
  '.vite',
  '.bun',
  'android',
  'ios',
  'electron',
  'scripts',
  'package.json',
  'package-lock.json',
  'bun.lock',
  'bun.lockb',
  'tsconfig.json',
]);

function copyMissingRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return 0;
  fs.mkdirSync(destDir, { recursive: true });
  let count = 0;
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      count += copyMissingRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      if (!fs.existsSync(destPath)) {
        fs.copyFileSync(srcPath, destPath);
        count += 1;
      }
    }
  }
  return count;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
let copiedCount = 0;

if (COPY_ROOT) {
  for (const entry of fs.readdirSync(process.cwd(), { withFileTypes: true })) {
    if (SKIP_ROOT_ENTRIES.has(entry.name)) continue;
    const srcPath = path.join(process.cwd(), entry.name);
    const destPath = path.join(OUT_DIR, entry.name);
    if (entry.isDirectory()) {
      copiedCount += copyMissingRecursive(srcPath, destPath);
    } else if (entry.isFile() && !fs.existsSync(destPath)) {
      fs.copyFileSync(srcPath, destPath);
      copiedCount += 1;
    }
  }
}

for (const folder of ASSET_DIRS) {
  const normalized = String(folder).replace(/^\\/+|\\/+$/g, '');
  if (!normalized) continue;
  const srcFolder = path.resolve(process.cwd(), normalized);
  if (fs.existsSync(srcFolder) && fs.statSync(srcFolder).isDirectory()) {
    const destFolder =
      normalized === 'public' ? OUT_DIR : path.join(OUT_DIR, normalized);
    copiedCount += copyMissingRecursive(srcFolder, destFolder);
  }
}

console.log('[AutoBuilder] Assets verificados en ${safeOutDir}/ (nuevos copiados: ' + copiedCount + ')');
`;
}

function buildConfigureAndroidScript(
  orientation: AndroidOrientation,
  fullscreen: boolean,
  appName: string,
  hasCustomIcon: boolean
): string {
  return `const fs = require('fs');
const path = require('path');

const ORIENTATION = ${JSON.stringify(orientation)};
const FULLSCREEN = ${fullscreen ? 'true' : 'false'};
const APP_NAME = ${JSON.stringify(appName)};
const HAS_CUSTOM_ICON = ${hasCustomIcon ? 'true' : 'false'};

function escapeXmlValue(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, "\\\\'");
}

function patchManifest() {
  const manifestPath = path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) return;
  let xml = fs.readFileSync(manifestPath, 'utf8');

  if (!/android:hardwareAccelerated=/.test(xml)) {
    xml = xml.replace(/<application\\b/, '<application android:hardwareAccelerated="true"');
  }
  if (!/android:largeHeap=/.test(xml)) {
    xml = xml.replace(/<application\\b/, '<application android:largeHeap="true"');
  }
  if (FULLSCREEN && !/android:theme=/.test(xml)) {
    xml = xml.replace(/<application\\b/, '<application android:theme="@style/AppTheme.NoActionBar"');
  }

  if (ORIENTATION !== 'unspecified') {
    if (/android:screenOrientation=["'][^"']*["']/.test(xml)) {
      xml = xml.replace(
        /android:screenOrientation=["'][^"']*["']/,
        'android:screenOrientation="' + ORIENTATION + '"'
      );
    } else {
      xml = xml.replace(
        /<activity\\b/,
        '<activity\\n            android:screenOrientation="' + ORIENTATION + '"'
      );
    }
  }

  const requiredPerms = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
  ];

  const missing = requiredPerms.filter((perm) => {
    const m = perm.match(/android:name="([^"]+)"/);
    return m ? !xml.includes(m[1]) : false;
  });

  if (missing.length > 0 && xml.includes('</manifest>')) {
    xml = xml.replace('</manifest>', '    ' + missing.join('\\n    ') + '\\n</manifest>');
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('[AutoBuilder] AndroidManifest.xml configurado (orientación=' + ORIENTATION + ', fullscreen=' + FULLSCREEN + ')');
}

function patchAppGradle() {
  const gradlePath = path.resolve(process.cwd(), 'android/app/build.gradle');
  if (!fs.existsSync(gradlePath)) return;
  let content = fs.readFileSync(gradlePath, 'utf8');
  const noCompressLine = "noCompress 'mp3', 'ogg', 'wav', 'm4a', 'aac', 'flac', 'mp4', 'webm', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'json', 'wasm', 'bin', 'data', 'pck', 'glb', 'gltf', 'atlas', 'tmx', 'ttf', 'otf', 'woff', 'woff2'";

  if (!content.includes('noCompress')) {
    if (/aaptOptions\\s*\\{/.test(content)) {
      content = content.replace(/aaptOptions\\s*\\{/, 'aaptOptions {\\n            ' + noCompressLine);
    } else if (/defaultConfig\\s*\\{/.test(content)) {
      content = content.replace(
        /defaultConfig\\s*\\{/,
        'defaultConfig {\\n        aaptOptions {\\n            ' + noCompressLine + "\\n            ignoreAssetsPattern '!.svn:!.git:!.ds_store:!*.scc:.*:!CVS:!thumbs.db:!picasa.ini:!*~'\\n        }"
      );
    }
    fs.writeFileSync(gradlePath, content, 'utf8');
    console.log('[AutoBuilder] android/app/build.gradle actualizado con noCompress');
  }
}

function patchRootGradle() {
  const rootGradlePath = path.resolve(process.cwd(), 'android/build.gradle');
  if (!fs.existsSync(rootGradlePath)) return;
  let content = fs.readFileSync(rootGradlePath, 'utf8');
  if (!content.includes('AutoBuilder Kotlin Fix')) {
    content = content.trimEnd() + "\\n\\n// AutoBuilder Kotlin Fix\\nallprojects {\\n    configurations.all {\\n        exclude group: 'org.jetbrains.kotlin', module: 'kotlin-stdlib-jdk7'\\n        exclude group: 'org.jetbrains.kotlin', module: 'kotlin-stdlib-jdk8'\\n        resolutionStrategy {\\n            force 'org.jetbrains.kotlin:kotlin-stdlib:1.8.22'\\n            force 'org.jetbrains.kotlin:kotlin-stdlib-common:1.8.22'\\n        }\\n    }\\n}\\n";
    fs.writeFileSync(rootGradlePath, content, 'utf8');
    console.log('[AutoBuilder] android/build.gradle actualizado con resolución Kotlin stdlib');
  }
}

function patchGradleProperties() {
  const propsPath = path.resolve(process.cwd(), 'android/gradle.properties');
  if (!fs.existsSync(propsPath)) return;
  let content = fs.readFileSync(propsPath, 'utf8');
  if (/org\\.gradle\\.jvmargs=/.test(content)) {
    content = content.replace(
      /org\\.gradle\\.jvmargs=.*/,
      'org.gradle.jvmargs=-Xmx3072m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8'
    );
  } else {
    content += '\\norg.gradle.jvmargs=-Xmx3072m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8\\n';
  }
  if (!/org\\.gradle\\.daemon=/.test(content)) {
    content += 'org.gradle.daemon=false\\n';
  }
  fs.writeFileSync(propsPath, content, 'utf8');
}

function patchStringsXml() {
  const stringsPath = path.resolve(process.cwd(), 'android/app/src/main/res/values/strings.xml');
  if (!fs.existsSync(stringsPath) || !APP_NAME) return;
  let xml = fs.readFileSync(stringsPath, 'utf8');
  const escaped = escapeXmlValue(APP_NAME);
  let changed = false;

  if (/<string\\s+name="app_name">[^<]*<\\/string>/.test(xml)) {
    xml = xml.replace(
      /(<string\\s+name="app_name">)[^<]*(<\\/string>)/,
      '$1' + escaped + '$2'
    );
    changed = true;
  }
  if (/<string\\s+name="title_activity_main">[^<]*<\\/string>/.test(xml)) {
    xml = xml.replace(
      /(<string\\s+name="title_activity_main">)[^<]*(<\\/string>)/,
      '$1' + escaped + '$2'
    );
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(stringsPath, xml, 'utf8');
    console.log('[AutoBuilder] strings.xml actualizado con nombre: ' + APP_NAME);
  }
}

function patchAppIcons() {
  if (!HAS_CUSTOM_ICON) return;
  const resDir = path.resolve(process.cwd(), 'android/app/src/main/res');
  if (!fs.existsSync(resDir)) return;
  const fallbackIcon = path.resolve(process.cwd(), 'scripts/app-icon.png');
  const densities = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  const targets = ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'];
  let copied = 0;

  for (const density of densities) {
    const densitySrc = path.resolve(process.cwd(), 'scripts/android-icons/' + density + '.png');
    const srcFile = fs.existsSync(densitySrc) ? densitySrc : fallbackIcon;
    if (!fs.existsSync(srcFile)) continue;
    const destFolder = path.join(resDir, density);
    fs.mkdirSync(destFolder, { recursive: true });
    for (const target of targets) {
      fs.copyFileSync(srcFile, path.join(destFolder, target));
      copied += 1;
    }
  }
  if (copied > 0) {
    console.log('[AutoBuilder] Íconos Android actualizados (' + copied + ' archivos mipmap)');
  }
}

patchManifest();
patchStringsXml();
patchAppIcons();
patchAppGradle();
patchRootGradle();
patchGradleProperties();
`;
}

function buildCapacitorConfigJson(
  existingRaw: string | null,
  analysis: ProjectAnalysis,
  effectiveAppName: string,
  appNameOverridden: boolean
): { content: string; action: GeneratedArtifactFile['action']; description: string } {
  const defaultAppId = sanitizeAppId(effectiveAppName);
  const targetWebDir = analysis.viteOutDir || 'dist';

  if (existingRaw) {
    try {
      const parsed = JSON.parse(existingRaw) as Record<string, unknown>;
      const existingAppId = isValidCapacitorAppId(parsed.appId)
        ? parsed.appId.trim()
        : null;
      const validAppId =
        existingAppId &&
        !(appNameOverridden && existingAppId.startsWith('com.autobuilder.'))
          ? existingAppId
          : defaultAppId;
      const currentWebDir =
        typeof parsed.webDir === 'string' && parsed.webDir.trim()
          ? parsed.webDir.trim()
          : targetWebDir;
      const resolvedAppName =
        appNameOverridden ||
        typeof parsed.appName !== 'string' ||
        !parsed.appName.trim()
          ? effectiveAppName
          : parsed.appName.trim();

      const updated: Record<string, unknown> = {
        ...parsed,
        appId: validAppId,
        appName: resolvedAppName,
        webDir: currentWebDir === targetWebDir ? currentWebDir : targetWebDir,
        bundledWebRuntime: false,
        server: {
          ...(typeof parsed.server === 'object' && parsed.server !== null
            ? (parsed.server as Record<string, unknown>)
            : {}),
          androidScheme: 'https',
        },
        android: {
          ...(typeof parsed.android === 'object' && parsed.android !== null
            ? (parsed.android as Record<string, unknown>)
            : {}),
          allowMixedContent: true,
        },
      };

      const formatted = `${JSON.stringify(updated, null, 2)}\n`;
      const changed =
        validAppId !== parsed.appId ||
        resolvedAppName !== parsed.appName ||
        currentWebDir !== targetWebDir;

      return {
        content: formatted,
        action: changed ? 'updated' : 'preserved',
        description: changed
          ? `Se validó appId ("${validAppId}"), appName ("${resolvedAppName}") y webDir ("${targetWebDir}") en capacitor.config.json.`
          : 'capacitor.config.json válido y coherente con la salida del juego.',
      };
    } catch {
      // Malformed JSON: regenerate clean capacitor.config.json
    }
  }

  const freshConfig = {
    appId: defaultAppId,
    appName: effectiveAppName,
    webDir: targetWebDir,
    bundledWebRuntime: false,
    server: {
      androidScheme: 'https',
    },
    android: {
      allowMixedContent: true,
    },
  };

  return {
    content: `${JSON.stringify(freshConfig, null, 2)}\n`,
    action: existingRaw ? 'updated' : 'created',
    description: `Configuración determinista de Capacitor (appId: "${defaultAppId}", appName: "${effectiveAppName}", webDir: "${targetWebDir}").`,
  };
}

function patchViteConfigRelativeBase(viteConfigRaw: string): {
  content: string;
  changed: boolean;
} {
  // Rewrite explicit absolute base like `base: '/'` or `base: "/game/"` to relative `base: './'`
  const absoluteBaseRegex = /\bbase\s*:\s*(['"`])\/(?!\.)[^'"`]*\1/;
  if (absoluteBaseRegex.test(viteConfigRaw)) {
    return {
      content: viteConfigRaw.replace(absoluteBaseRegex, "base: './'"),
      changed: true,
    };
  }

  if (/\bbase\s*:/.test(viteConfigRaw)) {
    return { content: viteConfigRaw, changed: false };
  }

  const arrowObjRegex = /(defineConfig\s*\(\s*(?:\([^)]*\)|[a-zA-Z0-9_$]+)?\s*=>\s*\(\s*\{)/;
  if (arrowObjRegex.test(viteConfigRaw)) {
    return {
      content: viteConfigRaw.replace(arrowObjRegex, "$1\n  base: './',"),
      changed: true,
    };
  }

  const plainObjRegex = /(defineConfig\s*\(\s*\{)/;
  if (plainObjRegex.test(viteConfigRaw)) {
    return {
      content: viteConfigRaw.replace(plainObjRegex, "$1\n  base: './',"),
      changed: true,
    };
  }

  const exportDefaultObjRegex = /(export\s+default\s+\{)/;
  if (exportDefaultObjRegex.test(viteConfigRaw)) {
    return {
      content: viteConfigRaw.replace(exportDefaultObjRegex, "$1\n  base: './',"),
      changed: true,
    };
  }

  return { content: viteConfigRaw, changed: false };
}

function normalizeStaticIndexHtmlRelativePaths(htmlRaw: string): {
  content: string;
  changed: boolean;
} {
  const updated = htmlRaw
    .replace(/<base\s+href=(["'])\/(?!\/)[^"']*\1\s*\/?>/gi, '<base href="./" />')
    .replace(/(\b(?:src|href)\s*=\s*["'])\/(?!\/)/gi, '$1./')
    .replace(/(\b(?:src|href)\s*=\s*["'])\.\/\.\//gi, '$1./');
  return {
    content: updated,
    changed: updated !== htmlRaw,
  };
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlAttr(value: string): string {
  return escapeHtmlText(value).replace(/"/g, '&quot;');
}

function escapeAndroidXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, "\\'");
}

function patchHtmlIdentity(
  htmlRaw: string,
  appName: string,
  description: string,
  hasCustomIcon: boolean
): { content: string; changed: boolean } {
  let updated = htmlRaw;
  const safeTitle = escapeHtmlText(appName);
  const safeAttrTitle = escapeHtmlAttr(appName);
  const safeAttrDesc = escapeHtmlAttr(description);

  if (/<title[^>]*>[\s\S]*?<\/title>/i.test(updated)) {
    updated = updated.replace(
      /<title[^>]*>[\s\S]*?<\/title>/i,
      `<title>${safeTitle}</title>`
    );
  } else if (/<\/head>/i.test(updated)) {
    updated = updated.replace(/<\/head>/i, `  <title>${safeTitle}</title>\n</head>`);
  }

  if (/<meta[^>]+property=["']og:title["'][^>]*>/i.test(updated)) {
    updated = updated.replace(
      /<meta[^>]+property=["']og:title["'][^>]*>/i,
      `<meta property="og:title" content="${safeAttrTitle}" />`
    );
  }

  if (description) {
    if (/<meta[^>]+name=["']description["'][^>]*>/i.test(updated)) {
      updated = updated.replace(
        /<meta[^>]+name=["']description["'][^>]*>/i,
        `<meta name="description" content="${safeAttrDesc}" />`
      );
    } else if (/<\/head>/i.test(updated)) {
      updated = updated.replace(
        /<\/head>/i,
        `  <meta name="description" content="${safeAttrDesc}" />\n</head>`
      );
    }

    if (/<meta[^>]+property=["']og:description["'][^>]*>/i.test(updated)) {
      updated = updated.replace(
        /<meta[^>]+property=["']og:description["'][^>]*>/i,
        `<meta property="og:description" content="${safeAttrDesc}" />`
      );
    }
  }

  if (hasCustomIcon) {
    const iconTag = `<link rel="icon" type="image/png" href="./icon.png" />`;
    if (/<link[^>]+rel=["'](?:shortcut\s+)?icon["'][^>]*>/i.test(updated)) {
      updated = updated.replace(
        /<link[^>]+rel=["'](?:shortcut\s+)?icon["'][^>]*>/i,
        iconTag
      );
    } else if (/<\/head>/i.test(updated)) {
      updated = updated.replace(/<\/head>/i, `  ${iconTag}\n</head>`);
    }
  }

  return {
    content: updated,
    changed: updated !== htmlRaw,
  };
}

function patchAndroidStringsXmlContent(
  xmlRaw: string,
  appName: string
): { content: string; changed: boolean } {
  const escaped = escapeAndroidXmlText(appName);
  let updated = xmlRaw;

  if (/<string\s+name="app_name">[^<]*<\/string>/.test(updated)) {
    updated = updated.replace(
      /(<string\s+name="app_name">)[^<]*(<\/string>)/,
      `$1${escaped}$2`
    );
  }
  if (/<string\s+name="title_activity_main">[^<]*<\/string>/.test(updated)) {
    updated = updated.replace(
      /(<string\s+name="title_activity_main">)[^<]*(<\/string>)/,
      `$1${escaped}$2`
    );
  }

  return {
    content: updated,
    changed: updated !== xmlRaw,
  };
}

function patchMetadataJsonIdentity(
  raw: string,
  appName: string,
  description: string
): { content: string; changed: boolean } {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const updated: Record<string, unknown> = {
      ...parsed,
      name: appName,
      ...(description ? { description } : {}),
    };
    const formatted = `${JSON.stringify(updated, null, 2)}\n`;
    return {
      content: formatted,
      changed: formatted !== raw,
    };
  } catch {
    return { content: raw, changed: false };
  }
}

function patchAndroidManifestXml(
  manifestRaw: string,
  orientation: AndroidOrientation,
  fullscreen: boolean
): { content: string; changed: boolean } {
  let updated = manifestRaw;

  if (!/android:hardwareAccelerated=/.test(updated)) {
    updated = updated.replace(
      /<application\b/,
      '<application android:hardwareAccelerated="true"'
    );
  }
  if (!/android:largeHeap=/.test(updated)) {
    updated = updated.replace(
      /<application\b/,
      '<application android:largeHeap="true"'
    );
  }
  if (fullscreen && !/android:theme=/.test(updated)) {
    updated = updated.replace(
      /<application\b/,
      '<application android:theme="@style/AppTheme.NoActionBar"'
    );
  }

  if (orientation !== 'unspecified') {
    if (/android:screenOrientation=["'][^"']*["']/.test(updated)) {
      updated = updated.replace(
        /android:screenOrientation=["'][^"']*["']/,
        `android:screenOrientation="${orientation}"`
      );
    } else {
      updated = updated.replace(
        /<activity\b/,
        `<activity\n            android:screenOrientation="${orientation}"`
      );
    }
  }

  const requiredPermissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
  ];

  const missingPermissions = requiredPermissions.filter((perm) => {
    const nameMatch = perm.match(/android:name="([^"]+)"/);
    return nameMatch ? !updated.includes(nameMatch[1]) : false;
  });

  if (missingPermissions.length > 0 && updated.includes('</manifest>')) {
    updated = updated.replace(
      '</manifest>',
      `    ${missingPermissions.join('\n    ')}\n</manifest>`
    );
  }

  return {
    content: updated,
    changed: updated !== manifestRaw,
  };
}

function patchAndroidAppGradle(gradleRaw: string): {
  content: string;
  changed: boolean;
} {
  let updated = gradleRaw;

  const noCompressLine =
    "noCompress 'mp3', 'ogg', 'wav', 'm4a', 'aac', 'flac', 'mp4', 'webm', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'json', 'wasm', 'bin', 'data', 'pck', 'glb', 'gltf', 'atlas', 'tmx', 'ttf', 'otf', 'woff', 'woff2'";

  if (!updated.includes('noCompress')) {
    if (/aaptOptions\s*\{/.test(updated)) {
      updated = updated.replace(
        /aaptOptions\s*\{/,
        `aaptOptions {\n            ${noCompressLine}`
      );
    } else if (/defaultConfig\s*\{/.test(updated)) {
      updated = updated.replace(
        /defaultConfig\s*\{/,
        `defaultConfig {\n        aaptOptions {\n            ${noCompressLine}\n            ignoreAssetsPattern '!.svn:!.git:!.ds_store:!*.scc:.*:!CVS:!thumbs.db:!picasa.ini:!*~'\n        }`
      );
    }
  }

  return {
    content: updated,
    changed: updated !== gradleRaw,
  };
}

function buildElectronPackageJson(): string {
  return `${JSON.stringify({ type: 'commonjs' }, null, 2)}\n`;
}

function buildElectronPreloadJs(): string {
  return `const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('autoBuilderDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  offlineReady: true,
});
`;
}

function buildElectronMainJs(
  projectName: string,
  webDir: string,
  hasCustomIcon: boolean
): string {
  const safeTitle = projectName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const iconLine = hasCustomIcon
    ? `\n    icon: path.join(__dirname, 'icon.png'),`
    : '';
  return `const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');

function createMainWindow() {
  Menu.setApplicationMenu(null);

  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    title: '${safeTitle}',${iconLine}
    maximizable: true,
    fullscreenable: true,
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    }
  });

  mainWindow.loadFile(path.join(__dirname, '../${webDir}/index.html'));
}

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
`;
}

export function mergeElectronConfig(
  existingPkg: Record<string, unknown> = {},
  {
    appName,
    description,
    hasCustomIcon = false,
    targetWindows = 'win10',
    outDir = 'dist',
  }: PackagePatchOptions = {}
): Record<string, unknown> {
  const isWin7 = targetWindows === 'win7';
  const normalizedOutDir =
    String(outDir || 'dist').replace(/^(\.\/|\/)+|\/+$/g, '') || 'dist';

  const currentDeps =
    typeof existingPkg.dependencies === 'object' && existingPkg.dependencies !== null
      ? { ...(existingPkg.dependencies as Record<string, unknown>) }
      : {};
  const currentDevDeps =
    typeof existingPkg.devDependencies === 'object' && existingPkg.devDependencies !== null
      ? { ...(existingPkg.devDependencies as Record<string, unknown>) }
      : {};
  const currentScripts =
    typeof existingPkg.scripts === 'object' && existingPkg.scripts !== null
      ? { ...(existingPkg.scripts as Record<string, unknown>) }
      : {};
  const existingBuild =
    typeof existingPkg.build === 'object' && existingPkg.build !== null
      ? (existingPkg.build as Record<string, unknown>)
      : {};
  const existingBuildDirs =
    typeof existingBuild.directories === 'object' && existingBuild.directories !== null
      ? (existingBuild.directories as Record<string, unknown>)
      : {};
  const existingWin =
    typeof existingBuild.win === 'object' && existingBuild.win !== null
      ? (existingBuild.win as Record<string, unknown>)
      : {};
  const existingNsis =
    typeof existingBuild.nsis === 'object' && existingBuild.nsis !== null
      ? (existingBuild.nsis as Record<string, unknown>)
      : {};

  const buildScript =
    typeof currentScripts.build === 'string' && currentScripts.build.trim()
      ? currentScripts.build
      : 'vite build --base=./';

  const fallbackName =
    typeof existingPkg.name === 'string' && existingPkg.name.trim()
      ? existingPkg.name
      : 'App';
  const resolvedProductName = sanitizeProductName(
    appName ||
      (typeof existingBuild.productName === 'string' && existingBuild.productName.trim()
        ? existingBuild.productName
        : fallbackName)
  );

  const defaultFiles = [
    `${normalizedOutDir}/**/*`,
    'electron/**/*',
    'package.json',
  ];

  const mergedFiles = Array.isArray(existingBuild.files)
    ? Array.from(
        new Set([
          ...(existingBuild.files as unknown[]).filter(
            (item): item is string => typeof item === 'string'
          ),
          `${normalizedOutDir}/**/*`,
          'electron/**/*',
          'package.json',
        ])
      )
    : defaultFiles;

  const defaultAsarUnpack = [
    '**/*.{mp3,ogg,wav,m4a,flac,mp4,webm,wasm,bin,data,pck,glb,gltf}',
  ];

  const resolvedAppId =
    isValidElectronAppId(existingBuild.appId) &&
    !(appName && existingBuild.appId.trim().startsWith('com.autobuilder.'))
      ? existingBuild.appId.trim()
      : sanitizeAppId(resolvedProductName);

  const updatedWin: Record<string, unknown> = {
    ...existingWin,
    ...(hasCustomIcon ? { icon: 'electron/icon.png' } : {}),
    target: [
      {
        target: 'nsis',
        arch: isWin7 ? ['x64', 'ia32'] : ['x64'],
      },
    ],
  };

  return {
    ...existingPkg,
    ...(description ? { description } : {}),
    main: 'electron/main.js',
    scripts: {
      ...currentScripts,
      build: buildScript,
      'electron:build': 'electron-builder --win nsis --publish never',
    },
    ...(Object.keys(currentDeps).length > 0 ? { dependencies: currentDeps } : {}),
    devDependencies: {
      ...currentDevDeps,
      electron: isWin7 ? '22.3.27' : '^33.2.0',
      'electron-builder': isWin7 ? '24.13.3' : '^25.1.8',
    },
    build: {
      ...existingBuild,
      appId: resolvedAppId,
      productName: resolvedProductName,
      asar: existingBuild.asar ?? true,
      asarUnpack: Array.isArray(existingBuild.asarUnpack)
        ? existingBuild.asarUnpack
        : defaultAsarUnpack,
      directories: {
        ...existingBuildDirs,
        output: 'dist-electron',
      },
      files: mergedFiles,
      win: updatedWin,
      nsis: {
        ...existingNsis,
        oneClick: false,
        allowToChangeInstallationDirectory: true,
      },
    },
  };
}

function patchTargetPackageJson(
  existingRaw: string | null,
  analysis: ProjectAnalysis,
  platforms: TargetPlatforms,
  effectiveAppName: string,
  effectiveDescription: string,
  hasCustomIcon: boolean
): { content: string; action: GeneratedArtifactFile['action']; description: string } {
  let pkg: Record<string, unknown> = {};
  if (existingRaw) {
    try {
      pkg = JSON.parse(existingRaw) as Record<string, unknown>;
    } catch {
      throw new Error(
        'El package.json del proyecto contiene JSON inválido. Corrígelo antes de compilar.'
      );
    }
  }

  const appNameOverridden = effectiveAppName !== analysis.projectName;
  if (typeof pkg.name !== 'string' || !pkg.name.trim() || appNameOverridden) {
    pkg.name = sanitizeZipFileBase(effectiveAppName);
  }
  if (effectiveDescription) {
    pkg.description = effectiveDescription;
  }
  if (typeof pkg.version !== 'string' || !pkg.version.trim()) {
    pkg.version = '1.0.0';
  }

  const existingScripts =
    typeof pkg.scripts === 'object' && pkg.scripts !== null
      ? { ...(pkg.scripts as Record<string, unknown>) }
      : {};

  const notes: string[] = [];

  if (analysis.projectKind === 'prebuilt-dist') {
    existingScripts.build = 'node scripts/preserve-game-assets.cjs';
    notes.push(`preservación íntegra de ${analysis.viteOutDir}/`);
  } else if (!analysis.hasBuildScript) {
    if (analysis.hasViteDependency) {
      existingScripts.build = 'vite build --base=./';
      existingScripts.postbuild = 'node scripts/preserve-game-assets.cjs';
      notes.push('script "build" ("vite build --base=./") + preservación de assets');
    } else if (analysis.hasIndexHtml) {
      existingScripts.build = 'node scripts/preserve-game-assets.cjs';
      notes.push('copia íntegra de juego/web estático y 100% de assets');
    } else {
      throw new Error(
        'El proyecto no tiene script "build", tampoco index.html en raíz ni dist/index.html.'
      );
    }
  } else {
    // If Vite is present without vite.config.*, ensure `vite build` emits relative `./` paths
    if (
      analysis.hasViteDependency &&
      !analysis.viteConfigPath &&
      typeof existingScripts.build === 'string' &&
      /\bvite\s+build\b/.test(existingScripts.build) &&
      !/--base\b/.test(existingScripts.build)
    ) {
      existingScripts.build = `${existingScripts.build} --base=./`;
    }

    const currentPostbuild =
      typeof existingScripts.postbuild === 'string' && existingScripts.postbuild.trim()
        ? `${existingScripts.postbuild} && node scripts/preserve-game-assets.cjs`
        : 'node scripts/preserve-game-assets.cjs';
    if (!String(existingScripts.postbuild || '').includes('preserve-game-assets.cjs')) {
      existingScripts.postbuild = currentPostbuild;
    }
    notes.push('preservación post-build de assets');
  }

  const existingDeps =
    typeof pkg.dependencies === 'object' && pkg.dependencies !== null
      ? { ...(pkg.dependencies as Record<string, unknown>) }
      : {};

  const existingDevDeps =
    typeof pkg.devDependencies === 'object' && pkg.devDependencies !== null
      ? { ...(pkg.devDependencies as Record<string, unknown>) }
      : {};

  if (platforms.android) {
    if (!existingDeps['@capacitor/core']) {
      existingDeps['@capacitor/core'] = CAPACITOR_VERSION;
    }
    if (!existingDeps['@capacitor/android']) {
      existingDeps['@capacitor/android'] = CAPACITOR_VERSION;
    }
    if (!existingDevDeps['@capacitor/cli'] && !existingDeps['@capacitor/cli']) {
      existingDevDeps['@capacitor/cli'] = CAPACITOR_VERSION;
    }
    notes.push(`Capacitor ${CAPACITOR_VERSION}`);
  }

  pkg.scripts = existingScripts;
  if (Object.keys(existingDeps).length > 0) {
    pkg.dependencies = existingDeps;
  }
  if (Object.keys(existingDevDeps).length > 0) {
    pkg.devDependencies = existingDevDeps;
  }

  if (platforms.windows) {
    pkg = mergeElectronConfig(pkg, {
      appName: effectiveAppName,
      description: effectiveDescription,
      hasCustomIcon,
      targetWindows: platforms.windowsTarget,
      outDir: analysis.viteOutDir || 'dist',
    });
    notes.push(
      platforms.windowsTarget === 'win7'
        ? 'Electron 22.3.27 (Windows 7 x64/ia32 NSIS)'
        : 'Electron 33 (Windows 10/11 x64 NSIS)'
    );
  }

  return {
    content: `${JSON.stringify(pkg, null, 2)}\n`,
    action: analysis.hasPackageJson ? 'updated' : 'created',
    description:
      notes.length > 0
        ? `Actualizado con ${notes.join(', ')}.`
        : 'package.json validado sin cambios adicionales.',
  };
}

function buildAndroidJobYaml(artifactPrefix: string, webDir: string): string {
  return `  build-android:
    name: Generar APK Celular
    runs-on: ubuntu-latest
    env:
      GRADLE_OPTS: "-Dorg.gradle.jvmargs=-Xmx3072m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8"
      JAVA_OPTS: "-Xmx3072m"
    steps:
      - name: Descargar código de la rama compilada
        uses: actions/checkout@v4

      - name: Configurar Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Configurar Java 21 Temurin
        id: setup-java
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '21'

      - name: Fijar JAVA_HOME a JDK 21
        run: |
          echo "JAVA_HOME=\${{ steps.setup-java.outputs.path }}" >> "$GITHUB_ENV"
          echo "\${{ steps.setup-java.outputs.path }}/bin" >> "$GITHUB_PATH"
          java -version

      - name: Caché segura de Gradle
        uses: actions/cache@v4
        with:
          path: |
            ~/.gradle/caches
            ~/.gradle/wrapper
          key: gradle-\${{ runner.os }}-\${{ hashFiles('android/gradle/wrapper/gradle-wrapper.properties', 'android/**/*.gradle') }}
          restore-keys: |
            gradle-\${{ runner.os }}-

      - name: Instalar dependencias, compilar web y preservar 100% de assets
        run: |
          test -f package.json
          npm install
          npm run build
          test -f "${webDir}/index.html"
          echo "=== Peso total de ${webDir}/ ==="
          du -sh "${webDir}"

      - name: Sincronizar Capacitor Android y configurar proyecto para juego
        run: |
          if [ ! -d "android" ]; then
            npx cap add android
          fi
          npx cap sync android
          test -f android/gradlew
          test -f android/app/src/main/assets/public/index.html
          echo "=== Peso sincronizado en android/app/src/main/assets/public/ ==="
          du -sh android/app/src/main/assets/public
          node scripts/configure-android-game.cjs

      - name: Compilar APK completo con Gradle
        run: |
          set -o pipefail
          java -version
          chmod +x android/gradlew
          mkdir -p build-logs
          cd android
          ./gradlew assembleDebug --no-daemon --stacktrace -Dorg.gradle.java.home="$JAVA_HOME" 2>&1 | tee ../build-logs/gradle-android.log
          ls -lh app/build/outputs/apk/debug/app-debug.apk

      - name: Subir APK listo para descargar
        if: success()
        uses: actions/upload-artifact@v4
        with:
          name: ${artifactPrefix}-Celular-APK
          path: android/app/build/outputs/apk/debug/app-debug.apk
          if-no-files-found: error

      - name: Subir logs de diagnóstico en caso de fallo
        if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: ${artifactPrefix}-Android-Logs
          path: build-logs/*.log
          if-no-files-found: ignore`;
}

function buildWindowsJobYaml(artifactPrefix: string, webDir: string): string {
  return `  build-windows:
    name: Generar Instalador PC (.exe)
    runs-on: windows-latest
    steps:
      - name: Descargar código de la rama compilada
        uses: actions/checkout@v4

      - name: Configurar Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Instalar dependencias y preparar web/assets completos
        run: |
          npm install
          npm run build
          if (!(Test-Path "${webDir}/index.html")) { throw "Falta ${webDir}/index.html" }
          Get-ChildItem -Recurse -File "${webDir}" | Measure-Object -Property Length -Sum | Select-Object Count, @{N="MB";E={[math]::Round($_.Sum/1MB,2)}}

      - name: Empaquetar instalador Windows (.exe) con todos los recursos
        run: |
          if (!(Test-Path "electron/main.js")) { throw "Falta electron/main.js" }
          npm run electron:build
          Get-ChildItem -Recurse -File "dist-electron" | Select-Object Name, @{N="MB";E={[math]::Round($_.Length/1MB,2)}}

      - name: Subir Instalador PC listo para descargar
        if: success()
        uses: actions/upload-artifact@v4
        with:
          name: ${artifactPrefix}-PC-Setup
          path: dist-electron/*.exe
          if-no-files-found: error`;
}

function buildGithubWorkflowYml(
  platforms: TargetPlatforms,
  analysis: ProjectAnalysis,
  effectiveAppName: string
): string {
  const artifactPrefix = sanitizeArtifactPrefix(effectiveAppName);
  const webDir = analysis.viteOutDir || 'dist';
  const jobs: string[] = [];

  if (platforms.android) {
    jobs.push(buildAndroidJobYaml(artifactPrefix, webDir));
  }

  if (platforms.windows) {
    jobs.push(buildWindowsJobYaml(artifactPrefix, webDir));
  }

  return `name: Compilar APK y PC (.exe)

on:
  workflow_dispatch:

jobs:
${jobs.join('\n\n')}
`;
}

function buildStandaloneApkWorkflowYml(
  analysis: ProjectAnalysis,
  effectiveAppName: string
): string {
  const artifactPrefix = sanitizeArtifactPrefix(effectiveAppName);
  const webDir = analysis.viteOutDir || 'dist';
  return `name: Compilar APK Android (${artifactPrefix})

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
${buildAndroidJobYaml(artifactPrefix, webDir)}
`;
}

function buildStandaloneExeWorkflowYml(
  analysis: ProjectAnalysis,
  effectiveAppName: string
): string {
  const artifactPrefix = sanitizeArtifactPrefix(effectiveAppName);
  const webDir = analysis.viteOutDir || 'dist';
  return `name: Compilar Instalador Windows EXE (${artifactPrefix})

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
${buildWindowsJobYaml(artifactPrefix, webDir)}
`;
}

function shouldIgnoreForUpload(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  return (
    !lower ||
    lower.startsWith('__macosx/') ||
    lower.endsWith('.ds_store') ||
    lower.startsWith('node_modules/') ||
    lower.startsWith('.git/') ||
    lower.startsWith('.vite/') ||
    lower.startsWith('.bun/') ||
    lower === 'bun.lock' ||
    lower === 'bun.lockb' ||
    lower === 'package-lock.json' ||
    lower.startsWith('dist-electron/') ||
    lower.startsWith('release/') ||
    lower.startsWith('android/app/build/') ||
    lower.startsWith('android/build/') ||
    lower.startsWith('android/.gradle/') ||
    lower.startsWith('.github/workflows/')
  );
}

function isPreviewConfigPath(relPath: string, webDir: string): boolean {
  const lower = relPath.toLowerCase();
  const normalizedWebDir = (webDir || 'dist').toLowerCase();
  return (
    lower === 'package.json' ||
    lower === 'metadata.json' ||
    lower === 'index.html' ||
    lower === `${normalizedWebDir}/index.html` ||
    lower === 'capacitor.config.json' ||
    lower === 'capacitor.config.ts' ||
    lower === 'capacitor.plugins.json' ||
    lower.startsWith('vite.config.') ||
    lower === 'android/build.gradle' ||
    lower === 'android/app/build.gradle' ||
    lower === 'android/app/src/main/androidmanifest.xml' ||
    lower === 'android/app/src/main/res/values/strings.xml' ||
    lower === 'electron/main.js' ||
    lower === 'electron/main.cjs' ||
    lower === 'electron/preload.js'
  );
}

export async function buildPatchedFileSet(
  source: Blob | ArrayBuffer,
  analysis: ProjectAnalysis,
  platforms: TargetPlatforms,
  options: BuildPatchedOptions = {}
): Promise<PatchedFileSetResult> {
  if (!platforms.android && !platforms.windows) {
    throw new Error(
      'Selecciona al menos una plataforma de destino (Android o Windows).'
    );
  }

  if (analysis.validationErrors.length > 0) {
    throw new Error(analysis.validationErrors[0]);
  }

  const prefix = analysis.rootPrefix;
  const webDir = analysis.viteOutDir || 'dist';
  const fileMap = new Map<string, Uint8Array>();

  if (source instanceof Blob) {
    try {
      const chunkedIndex = await indexZipFromBlobChunked(
        source,
        analysis.archiveName
      );
      let processed = 0;
      for (const entry of chunkedIndex.entries) {
        if (entry.isDirectory) continue;
        const relPath =
          prefix && entry.rawName.startsWith(prefix)
            ? entry.rawName.slice(prefix.length)
            : entry.rawName;
        if (shouldIgnoreForUpload(relPath)) continue;
        if (options.previewOnly && !isPreviewConfigPath(relPath, webDir)) {
          continue;
        }
        const bytes = await readChunkedZipEntryBytes(source, entry);
        fileMap.set(relPath, bytes);
        processed += 1;
        if (processed % 200 === 0) {
          await yieldToUiFrame();
        }
      }
    } catch {
      const zip = await JSZip.loadAsync(source);
      const entries: Array<{ relPath: string; entry: JSZip.JSZipObject }> = [];
      zip.forEach((rawPath, entry) => {
        if (entry.dir) return;
        const relPath =
          prefix && rawPath.startsWith(prefix) ? rawPath.slice(prefix.length) : rawPath;
        if (shouldIgnoreForUpload(relPath)) return;
        if (options.previewOnly && !isPreviewConfigPath(relPath, webDir)) return;
        entries.push({ relPath, entry });
      });

      for (const { relPath, entry } of entries) {
        const bytes = await entry.async('uint8array');
        fileMap.set(relPath, bytes);
      }
    }
  } else {
    const zip = await JSZip.loadAsync(source);
    const entries: Array<{ relPath: string; entry: JSZip.JSZipObject }> = [];
    zip.forEach((rawPath, entry) => {
      if (entry.dir) return;
      const relPath =
        prefix && rawPath.startsWith(prefix) ? rawPath.slice(prefix.length) : rawPath;
      if (shouldIgnoreForUpload(relPath)) return;
      if (options.previewOnly && !isPreviewConfigPath(relPath, webDir)) return;
      entries.push({ relPath, entry });
    });

    for (const { relPath, entry } of entries) {
      const bytes = await entry.async('uint8array');
      fileMap.set(relPath, bytes);
    }
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const generatedFiles: GeneratedArtifactFile[] = [];

  const effectiveAppName =
    options.identity?.appName.trim() || analysis.projectName;
  const effectiveDescription =
    options.identity?.description.trim() ?? analysis.projectDescription;
  const appNameOverridden = effectiveAppName !== analysis.projectName;
  const descriptionOverridden =
    effectiveDescription !== analysis.projectDescription;
  const customIcon512 = options.identity?.iconPng512 ?? null;
  const customMipmaps = options.identity?.iconMipmaps ?? null;
  const hasCustomIcon = Boolean(customIcon512);

  // Ensure Vite uses relative asset paths (base: './') when present
  if (analysis.viteConfigPath && fileMap.has(analysis.viteConfigPath)) {
    const viteRaw = decoder.decode(fileMap.get(analysis.viteConfigPath)!);
    const vitePatched = patchViteConfigRelativeBase(viteRaw);
    if (vitePatched.changed) {
      fileMap.set(analysis.viteConfigPath, encoder.encode(vitePatched.content));
      generatedFiles.push({
        path: analysis.viteConfigPath,
        action: 'updated',
        description:
          "Se aseguró base: './' para que rutas de assets funcionen en APK WebView y Electron file://.",
        language: 'typescript',
        content: vitePatched.content,
      });
    }
  }

  // Patch metadata.json if present and identity was customized
  if (
    fileMap.has('metadata.json') &&
    (appNameOverridden || descriptionOverridden)
  ) {
    const metadataRaw = decoder.decode(fileMap.get('metadata.json')!);
    const metadataPatched = patchMetadataJsonIdentity(
      metadataRaw,
      effectiveAppName,
      effectiveDescription
    );
    if (metadataPatched.changed) {
      fileMap.set('metadata.json', encoder.encode(metadataPatched.content));
      generatedFiles.push({
        path: 'metadata.json',
        action: 'updated',
        description: `Actualizado nombre ("${effectiveAppName}") y descripción en metadata.json.`,
        language: 'json',
        content: metadataPatched.content,
      });
    }
  }

  // Normalize root-relative paths and apply app identity (title, meta description, icon) in HTML files
  const staticIndexPath =
    analysis.projectKind === 'prebuilt-dist'
      ? `${webDir}/index.html`
      : analysis.projectKind === 'static-html'
      ? 'index.html'
      : null;

  const htmlCandidates = Array.from(
    new Set(
      ['index.html', `${webDir}/index.html`].filter((candidate) =>
        fileMap.has(candidate)
      )
    )
  );

  for (const htmlPath of htmlCandidates) {
    const htmlRaw = decoder.decode(fileMap.get(htmlPath)!);
    let nextHtml = htmlRaw;
    let htmlChanged = false;

    if (staticIndexPath === htmlPath || options.forceRelativeBase) {
      const normalized = normalizeStaticIndexHtmlRelativePaths(nextHtml);
      nextHtml = normalized.content;
      htmlChanged = normalized.changed;
    }

    if (appNameOverridden || descriptionOverridden || hasCustomIcon) {
      const identityHtml = patchHtmlIdentity(
        nextHtml,
        effectiveAppName,
        effectiveDescription,
        hasCustomIcon
      );
      nextHtml = identityHtml.content;
      htmlChanged = htmlChanged || identityHtml.changed;
    }

    if (htmlChanged) {
      fileMap.set(htmlPath, encoder.encode(nextHtml));
      if (
        appNameOverridden ||
        descriptionOverridden ||
        hasCustomIcon ||
        options.forceRelativeBase
      ) {
        generatedFiles.push({
          path: htmlPath,
          action: 'updated',
          description: `Actualizados <title>, meta descripción${hasCustomIcon ? ', ícono' : ''}${options.forceRelativeBase ? ' y rutas relativas ./' : ''} en ${htmlPath}.`,
          language: 'xml',
          content: nextHtml,
        });
      }
    }
  }

  // Write custom web icon assets if provided
  if (customIcon512) {
    fileMap.set('public/icon.png', customIcon512);
    if (analysis.projectKind === 'prebuilt-dist') {
      fileMap.set(`${webDir}/icon.png`, customIcon512);
    } else if (analysis.projectKind === 'static-html') {
      fileMap.set('icon.png', customIcon512);
    }
    generatedFiles.push({
      path: 'public/icon.png',
      action: 'created',
      description: `Ícono PNG 512×512 (${options.identity?.iconFileName || 'personalizado'}) generado para la app web.`,
      language: 'json',
      content: `[Imagen PNG 512×512 · ${(customIcon512.byteLength / 1024).toFixed(1)} KB · public/icon.png]`,
    });
  }

  // Inject postbuild/asset-preservation script using dynamically discovered asset folders
  const copyRootMode =
    analysis.projectKind === 'static-html' ||
    (analysis.projectKind === 'node-without-build' && !analysis.hasViteDependency);
  const preserveScriptPath = 'scripts/preserve-game-assets.cjs';
  const preserveScriptContent = buildPreserveAssetsScript(
    webDir,
    copyRootMode,
    analysis.unbundledAssetDirs
  );
  fileMap.set(preserveScriptPath, encoder.encode(preserveScriptContent));
  generatedFiles.push({
    path: preserveScriptPath,
    action: 'created',
    description: `Garantiza que el 100% de assets, audios, sprites y niveles queden copiados en ${webDir}/ antes de empaquetar.`,
    language: 'javascript',
    content: preserveScriptContent,
  });

  // Patch/create package.json cleanly via JSON object
  const pkgResult = patchTargetPackageJson(
    analysis.packageJsonRaw,
    analysis,
    platforms,
    effectiveAppName,
    effectiveDescription,
    hasCustomIcon
  );
  fileMap.set('package.json', encoder.encode(pkgResult.content));
  generatedFiles.push({
    path: 'package.json',
    action: pkgResult.action,
    description: pkgResult.description,
    language: 'json',
    content: pkgResult.content,
  });

  if (platforms.android) {
    const capJsonPath = 'capacitor.config.json';
    const existingCapJsonRaw = fileMap.has(capJsonPath)
      ? decoder.decode(fileMap.get(capJsonPath)!)
      : null;

    if (fileMap.has('capacitor.config.ts')) {
      fileMap.delete('capacitor.config.ts');
    }

    const capJsonResult = buildCapacitorConfigJson(
      existingCapJsonRaw,
      analysis,
      effectiveAppName,
      appNameOverridden
    );
    fileMap.set(capJsonPath, encoder.encode(capJsonResult.content));
    generatedFiles.push({
      path: capJsonPath,
      action: capJsonResult.action,
      description: capJsonResult.description,
      language: 'json',
      content: capJsonResult.content,
    });

    const pluginsPath = 'capacitor.plugins.json';
    if (!fileMap.has(pluginsPath)) {
      const pluginsContent = '[]\n';
      fileMap.set(pluginsPath, encoder.encode(pluginsContent));
      generatedFiles.push({
        path: pluginsPath,
        action: 'created',
        description: 'Registro base de plugins de Capacitor sincronizado.',
        language: 'json',
        content: pluginsContent,
      });
    }

    const configureAndroidPath = 'scripts/configure-android-game.cjs';
    const configureAndroidContent = buildConfigureAndroidScript(
      platforms.androidOrientation,
      platforms.androidFullscreen,
      effectiveAppName,
      hasCustomIcon
    );
    fileMap.set(configureAndroidPath, encoder.encode(configureAndroidContent));
    generatedFiles.push({
      path: configureAndroidPath,
      action: 'created',
      description:
        'Aplica hardwareAccelerated, largeHeap, orientación, pantalla completa, nombre, íconos mipmap y noCompress en Android tras cap sync.',
      language: 'javascript',
      content: configureAndroidContent,
    });

    if (customIcon512) {
      fileMap.set('scripts/app-icon.png', customIcon512);
    }

    if (customMipmaps) {
      for (const [mipmapPath, pngBytes] of Object.entries(customMipmaps)) {
        const densityMatch = mipmapPath.match(/res\/(mipmap-[a-z]+)\/ic_launcher\.png$/);
        if (densityMatch) {
          fileMap.set(`scripts/android-icons/${densityMatch[1]}.png`, pngBytes);
        }
        if (analysis.hasAndroidFolder) {
          fileMap.set(mipmapPath, pngBytes);
        }
      }
      generatedFiles.push({
        path: 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
        action: analysis.hasAndroidFolder ? 'updated' : 'created',
        description:
          'Íconos Android mipmap (mdpi a xxxhdpi, launcher y adaptive foreground) generados desde el ícono personalizado.',
        language: 'json',
        content: `[5 densidades Android · ${Object.keys(customMipmaps).length} PNGs listos para APK]`,
      });
    }

    const stringsPath = 'android/app/src/main/res/values/strings.xml';
    if (fileMap.has(stringsPath) && appNameOverridden) {
      const stringsRaw = decoder.decode(fileMap.get(stringsPath)!);
      const stringsPatched = patchAndroidStringsXmlContent(
        stringsRaw,
        effectiveAppName
      );
      if (stringsPatched.changed) {
        fileMap.set(stringsPath, encoder.encode(stringsPatched.content));
        generatedFiles.push({
          path: stringsPath,
          action: 'updated',
          description: `Nombre de la app Android actualizado a "${effectiveAppName}" en strings.xml.`,
          language: 'xml',
          content: stringsPatched.content,
        });
      }
    }

    const manifestPath = 'android/app/src/main/AndroidManifest.xml';
    if (fileMap.has(manifestPath)) {
      const manifestRaw = decoder.decode(fileMap.get(manifestPath)!);
      const manifestPatched = patchAndroidManifestXml(
        manifestRaw,
        platforms.androidOrientation,
        platforms.androidFullscreen
      );
      if (manifestPatched.changed) {
        fileMap.set(manifestPath, encoder.encode(manifestPatched.content));
        generatedFiles.push({
          path: manifestPath,
          action: 'updated',
          description:
            'Configurado hardwareAccelerated, largeHeap, orientación, pantalla completa y permisos de juego.',
          language: 'xml',
          content: manifestPatched.content,
        });
      }
    }

    const appGradlePath = 'android/app/build.gradle';
    if (fileMap.has(appGradlePath)) {
      const appGradleRaw = decoder.decode(fileMap.get(appGradlePath)!);
      const appGradlePatched = patchAndroidAppGradle(appGradleRaw);
      if (appGradlePatched.changed) {
        fileMap.set(appGradlePath, encoder.encode(appGradlePatched.content));
        generatedFiles.push({
          path: appGradlePath,
          action: 'updated',
          description:
            'Configurado aaptOptions.noCompress para preservar audio, sprites, videos, WASM y datos sin compresión destructiva.',
          language: 'groovy',
          content: appGradlePatched.content,
        });
      }
    }

    const androidBuildGradlePath = 'android/build.gradle';
    const existingGradleBytes = fileMap.get(androidBuildGradlePath);
    if (existingGradleBytes) {
      const existingGradle = decoder.decode(existingGradleBytes);
      if (!existingGradle.includes('AutoBuilder Kotlin Fix')) {
        const kotlinFixBlock = `\n// AutoBuilder Kotlin Fix\nallprojects {\n    configurations.all {\n        exclude group: 'org.jetbrains.kotlin', module: 'kotlin-stdlib-jdk7'\n        exclude group: 'org.jetbrains.kotlin', module: 'kotlin-stdlib-jdk8'\n        resolutionStrategy {\n            force 'org.jetbrains.kotlin:kotlin-stdlib:1.8.22'\n            force 'org.jetbrains.kotlin:kotlin-stdlib-common:1.8.22'\n        }\n    }\n}\n`;
        const patchedGradle = `${existingGradle.trimEnd()}\n${kotlinFixBlock}`;
        fileMap.set(androidBuildGradlePath, encoder.encode(patchedGradle));
        generatedFiles.push({
          path: androidBuildGradlePath,
          action: 'updated',
          description:
            'Se excluyeron kotlin-stdlib-jdk7/jdk8 y se forzó kotlin-stdlib:1.8.22 para evitar clases duplicadas.',
          language: 'groovy',
          content: patchedGradle,
        });
      }
    }

    // Remove any stale android/app/src/main/assets/public/ template files before syncing
    for (const key of Array.from(fileMap.keys())) {
      if (key.startsWith('android/app/src/main/assets/public/')) {
        fileMap.delete(key);
      }
    }

    // For local ZIP export, mirror prebuilt webDir directly into android/app/src/main/assets/public/ when android/ exists
    if (options.includeAndroidPublicSync && analysis.hasAndroidFolder) {
      const webDirPrefix = `${webDir}/`;
      if (fileMap.has(`${webDirPrefix}index.html`)) {
        for (const [path, bytes] of Array.from(fileMap.entries())) {
          if (path.startsWith(webDirPrefix)) {
            const relInsideWeb = path.slice(webDirPrefix.length);
            if (relInsideWeb) {
              fileMap.set(
                `android/app/src/main/assets/public/${relInsideWeb}`,
                bytes
              );
            }
          }
        }
      }
      fileMap.set(
        'android/app/src/main/assets/capacitor.config.json',
        fileMap.get(capJsonPath)!
      );
      fileMap.set(
        'android/app/src/main/assets/capacitor.plugins.json',
        fileMap.get(pluginsPath)!
      );
    }
  }

  if (platforms.windows) {
    const electronPkgPath = 'electron/package.json';
    const electronPkgContent = buildElectronPackageJson();
    fileMap.set(electronPkgPath, encoder.encode(electronPkgContent));

    if (customIcon512) {
      fileMap.set('electron/icon.png', customIcon512);
      fileMap.set('build/icon.png', customIcon512);
      generatedFiles.push({
        path: 'electron/icon.png',
        action: 'created',
        description:
          'Ícono PNG 512×512 aplicado a la ventana de Electron y al instalador .exe NSIS.',
        language: 'json',
        content: `[Imagen PNG 512×512 · ${(customIcon512.byteLength / 1024).toFixed(1)} KB · electron/icon.png]`,
      });
    }

    const preloadPath = 'electron/preload.js';
    const preloadContent = buildElectronPreloadJs();
    fileMap.set(preloadPath, encoder.encode(preloadContent));
    generatedFiles.push({
      path: preloadPath,
      action: 'created',
      description:
        'Script preload seguro (contextBridge) para entorno de escritorio sin conexión.',
      language: 'javascript',
      content: preloadContent,
    });

    const electronPath = 'electron/main.js';
    const electronContent = buildElectronMainJs(
      effectiveAppName,
      webDir,
      hasCustomIcon
    );
    fileMap.set(electronPath, encoder.encode(electronContent));
    generatedFiles.push({
      path: electronPath,
      action: analysis.hasElectronMain ? 'updated' : 'created',
      description: `Proceso principal de Electron ("${effectiveAppName}", 1280×720, F11 pantalla completa, sin menú) cargando ${webDir}/index.html localmente.`,
      language: 'javascript',
      content: electronContent,
    });
  }

  const workflowPath = '.github/workflows/build-release.yml';
  const workflowContent = buildGithubWorkflowYml(
    platforms,
    analysis,
    effectiveAppName
  );
  fileMap.set(workflowPath, encoder.encode(workflowContent));
  generatedFiles.push({
    path: workflowPath,
    action: 'created',
    description:
      'Workflow unificado (.github/workflows/build-release.yml) para compilar APK y/o EXE en GitHub Actions.',
    language: 'yaml',
    content: workflowContent,
  });

  if (platforms.android) {
    const apkWorkflowPath = '.github/workflows/build-apk.yml';
    const apkWorkflowContent = buildStandaloneApkWorkflowYml(
      analysis,
      effectiveAppName
    );
    fileMap.set(apkWorkflowPath, encoder.encode(apkWorkflowContent));
    generatedFiles.push({
      path: apkWorkflowPath,
      action: 'created',
      description:
        'Workflow dedicado (.github/workflows/build-apk.yml) para compilar el APK completo con Capacitor y Gradle.',
      language: 'yaml',
      content: apkWorkflowContent,
    });
  }

  if (platforms.windows) {
    const exeWorkflowPath = '.github/workflows/build-exe.yml';
    const exeWorkflowContent = buildStandaloneExeWorkflowYml(
      analysis,
      effectiveAppName
    );
    fileMap.set(exeWorkflowPath, encoder.encode(exeWorkflowContent));
    generatedFiles.push({
      path: exeWorkflowPath,
      action: 'created',
      description:
        'Workflow dedicado (.github/workflows/build-exe.yml) en runner windows-latest para compilar el instalador .exe.',
      language: 'yaml',
      content: exeWorkflowContent,
    });
  }

  let totalPatchedBytes = 0;
  const files: PatchedProjectFile[] = Array.from(fileMap.entries()).map(
    ([path, bytes]) => {
      totalPatchedBytes += bytes.byteLength;
      return {
        path,
        bytes,
      };
    }
  );

  return {
    files,
    generatedFiles,
    workflowContent,
    artifactPrefix: sanitizeArtifactPrefix(effectiveAppName),
    totalPatchedBytes,
  };
}

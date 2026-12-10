import JSZip from 'jszip';
import {
  indexZipFromBlobChunked,
  readChunkedZipEntryBytes,
  yieldToUiFrame,
} from './chunkedZip';
import { computeMultiplayerPatchPlan } from './networkAuditor';
import type {
  AndroidOrientation,
  AppIdentityOverride,
  GeneratedArtifactFile,
  MultiplayerAuditConfig,
  PatchedFileSetResult,
  PatchedProjectFile,
  ProjectAnalysis,
  TargetPlatforms,
  WindowsTarget,
} from '../types/builder';

export interface PackagePatchOptions {
  appName?: string;
  description?: string;
  appId?: string;
  versionName?: string;
  hasCustomIcon?: boolean;
  targetWindows?: WindowsTarget;
  outDir?: string;
}

export interface BuildPatchedOptions {
  includeAndroidPublicSync?: boolean;
  identity?: AppIdentityOverride;
  forceRelativeBase?: boolean;
  gradleMemoryBoost?: boolean;
  useLegacyNpmPeerDeps?: boolean;
  hardenAndroidSdkJava?: boolean;
  previewOnly?: boolean;
  multiplayerConfig?: MultiplayerAuditConfig;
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

export function isZeroOrEmptyVersionName(raw: unknown): boolean {
  const trimmed = String(raw ?? '').trim().replace(/^v+/i, '');
  const cleaned = trimmed.replace(/[^a-zA-Z0-9._-]/g, '');
  return (
    !cleaned ||
    /^0+(\.0+)*$/.test(cleaned) ||
    /^(null|undefined|nan)$/i.test(cleaned)
  );
}

export function normalizeApkVersionName(
  raw: string | null | undefined,
  fallback = '1.0.0'
): string {
  const safeFallbackRaw = String(fallback ?? '1.0.0')
    .trim()
    .replace(/^v+/i, '')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  const safeFallback = isZeroOrEmptyVersionName(safeFallbackRaw)
    ? '1.0.0'
    : safeFallbackRaw;

  const trimmed = String(raw ?? '')
    .trim()
    .replace(/^v+/i, '')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  if (isZeroOrEmptyVersionName(trimmed)) {
    return safeFallback;
  }
  return trimmed;
}

export function normalizeApkVersionCode(raw: unknown, fallback = 1): number {
  const safeFallback =
    typeof fallback === 'number' && Number.isFinite(fallback) && fallback >= 1
      ? Math.floor(fallback)
      : 1;
  const parsed =
    typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
  if (!Number.isFinite(parsed) || parsed < 1) {
    return safeFallback;
  }
  return Math.floor(parsed);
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
  hasCustomIcon: boolean,
  gradleMemoryBoost = true,
  hardenAndroidSdkJava = false,
  appId = '',
  versionCode = 1,
  versionName = '1.0.0',
  artifactSlug = 'autobuilder-app',
  iconBgHex = '#FFFFFF'
): string {
const safeScriptCode = normalizeApkVersionCode(versionCode, 1);
  const safeScriptVersionName = normalizeApkVersionName(versionName, '1.0.0');
  return `const fs = require('fs');
const path = require('path');

const ORIENTATION = ${JSON.stringify(orientation)};
const FULLSCREEN = ${fullscreen ? 'true' : 'false'};
const APP_NAME = ${JSON.stringify(appName)};
const HAS_CUSTOM_ICON = ${hasCustomIcon ? 'true' : 'false'};
const GRADLE_MEMORY_BOOST = ${gradleMemoryBoost ? 'true' : 'false'};
const HARDEN_ANDROID_SDK_JAVA = ${hardenAndroidSdkJava ? 'true' : 'false'};
const TARGET_APP_ID = ${JSON.stringify(appId)};
const BASE_VERSION_CODE = Math.max(1, Number(${JSON.stringify(safeScriptCode)}) || 1);
const CI_RUN_NUMBER = Number(process.env.GITHUB_RUN_NUMBER || 0) || 0;
const EFFECTIVE_VERSION_CODE = Math.max(1, BASE_VERSION_CODE, CI_RUN_NUMBER);
const RAW_SCRIPT_VNAME = String(${JSON.stringify(safeScriptVersionName)} || '').trim().replace(/^v+/i, '').replace(/[^a-zA-Z0-9._-]/g, '');
const EFFECTIVE_VERSION_NAME = (!RAW_SCRIPT_VNAME || /^0+(\\.0+)*$/.test(RAW_SCRIPT_VNAME) || /^(null|undefined|nan)$/i.test(RAW_SCRIPT_VNAME)) ? '1.0.0' : RAW_SCRIPT_VNAME;
const ARTIFACT_SLUG = ${JSON.stringify(artifactSlug || 'autobuilder-app')};
const ICON_BG_HEX = ${JSON.stringify(iconBgHex || '#FFFFFF')};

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
  if (!/android:requestLegacyExternalStorage=/.test(xml)) {
    xml = xml.replace(/<application\\b/, '<application android:requestLegacyExternalStorage="true"');
  }
  if (FULLSCREEN && !/android:theme=/.test(xml)) {
    xml = xml.replace(/<application\\b/, '<application android:theme="@style/AppTheme.NoActionBar"');
  }

  if (!xml.includes('androidx.core.content.FileProvider') && xml.includes('</application>')) {
    const providerBlock = [
      '        <provider',
      '            android:name="androidx.core.content.FileProvider"',
      '            android:authorities="\${applicationId}.fileprovider"',
      '            android:exported="false"',
      '            android:grantUriPermissions="true">',
      '            <meta-data',
      '                android:name="android.support.FILE_PROVIDER_PATHS"',
      '                android:resource="@xml/file_paths" />',
      '        </provider>',
    ].join('\\n');
    xml = xml.replace('</application>', providerBlock + '\\n    </application>');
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
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" />',
    '<uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
  ];

  const missing = requiredPerms.filter((perm) => {
    const m = perm.match(/android:name="([^"]+)"/);
    return m ? !xml.includes(m[1]) : false;
  });

  if (missing.length > 0 && xml.includes('</manifest>')) {
    xml = xml.replace('</manifest>', '    ' + missing.join('\\n    ') + '\\n</manifest>');
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');

  const filePathsXmlPath = path.resolve(process.cwd(), 'android/app/src/main/res/xml/file_paths.xml');
  fs.mkdirSync(path.dirname(filePathsXmlPath), { recursive: true });
  const filePathsContent = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<paths xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <external-path name="autobuilder_downloads" path="Download/" />',
    '    <external-path name="external_files" path="." />',
    '    <external-files-path name="app_external_files" path="." />',
    '    <files-path name="app_internal_files" path="." />',
    '    <cache-path name="app_cache" path="." />',
    '    <external-cache-path name="app_external_cache" path="." />',
    '</paths>',
    '',
  ].join('\\n');
  fs.writeFileSync(filePathsXmlPath, filePathsContent, 'utf8');
  console.log('[AutoBuilder] AndroidManifest.xml y FileProvider configurados (orientación=' + ORIENTATION + ', fullscreen=' + FULLSCREEN + ')');
}

function patchAppGradle() {
  const gradlePath = path.resolve(process.cwd(), 'android/app/build.gradle');
  if (!fs.existsSync(gradlePath)) return;
  let content = fs.readFileSync(gradlePath, 'utf8');
  const noCompressLine = "noCompress 'mp3', 'ogg', 'wav', 'm4a', 'aac', 'flac', 'mp4', 'webm', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'json', 'wasm', 'bin', 'data', 'pck', 'glb', 'gltf', 'atlas', 'tmx', 'ttf', 'otf', 'woff', 'woff2'";

  if (TARGET_APP_ID) {
    if (/\\bapplicationId\\s+["'][^"']*["']/.test(content)) {
      content = content.replace(/(\\bapplicationId\\s+)["'][^"']*["']/, '$1"' + TARGET_APP_ID + '"');
    }
    if (/\\bnamespace\\s+["'][^"']*["']/.test(content)) {
      content = content.replace(/(\\bnamespace\\s+)["'][^"']*["']/, '$1"' + TARGET_APP_ID + '"');
    }
  }

  if (/\\bversionCode\\s+\\d+/.test(content)) {
    content = content.replace(/\\bversionCode\\s+\\d+/, 'versionCode ' + EFFECTIVE_VERSION_CODE);
  }
  if (/\\bversionName\\s+["'][^"']*["']/.test(content)) {
    content = content.replace(/(\\bversionName\\s+)["'][^"']*["']/, '$1"' + EFFECTIVE_VERSION_NAME + '"');
  }

  if (!content.includes('noCompress')) {
    if (/aaptOptions\\s*\\{/.test(content)) {
      content = content.replace(/aaptOptions\\s*\\{/, 'aaptOptions {\\n            ' + noCompressLine);
    } else if (/defaultConfig\\s*\\{/.test(content)) {
      content = content.replace(
        /defaultConfig\\s*\\{/,
        'defaultConfig {\\n        aaptOptions {\\n            ' + noCompressLine + "\\n            ignoreAssetsPattern '!.svn:!.git:!.ds_store:!*.scc:.*:!CVS:!thumbs.db:!picasa.ini:!*~'\\n        }"
      );
    }
  }

  if (!content.includes('AutoBuilder APK Versioning & Signing')) {
    const signingBlock = "\\n// AutoBuilder APK Versioning & Signing\\nandroid {\\n" +
      "    def ksPropsFile = file('../keystore.properties')\\n" +
      "    def ksProps = new Properties()\\n" +
      "    if (ksPropsFile.exists()) { ksPropsFile.withInputStream { ksProps.load(it) } }\\n" +
      "    def envKsPath = System.getenv('ANDROID_KEYSTORE_PATH') ?: ksProps.getProperty('storeFile', '')\\n" +
      "    if (!envKsPath && file('../autobuilder-release.jks').exists()) { envKsPath = 'autobuilder-release.jks' }\\n" +
      "    def ksFile = envKsPath ? file(envKsPath.startsWith('/') ? envKsPath : '../' + envKsPath) : null\\n" +
      "    if (ksFile != null && ksFile.exists()) {\\n" +
      "        signingConfigs {\\n" +
      "            release {\\n" +
      "                storeFile ksFile\\n" +
      "                storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD') ?: ksProps.getProperty('storePassword', '')\\n" +
      "                keyAlias System.getenv('ANDROID_KEY_ALIAS') ?: ksProps.getProperty('keyAlias', 'autobuilder')\\n" +
      "                keyPassword System.getenv('ANDROID_KEY_PASSWORD') ?: ksProps.getProperty('keyPassword', '')\\n" +
      "            }\\n" +
      "        }\\n" +
      "        buildTypes.release.signingConfig signingConfigs.release\\n" +
      "    }\\n" +
      "    applicationVariants.all { variant ->\\n" +
      "        variant.outputs.all { output ->\\n" +
      "            outputFileName = \\\"" + ARTIFACT_SLUG + "-v\${variant.versionName}-b\${variant.versionCode}-\${variant.buildType.name}.apk\\\"\\n" +
      "        }\\n" +
      "    }\\n" +
      "}\\n";
    content = content.trimEnd() + '\\n' + signingBlock;
  }

  fs.writeFileSync(gradlePath, content, 'utf8');
  console.log('[AutoBuilder] android/app/build.gradle actualizado (appId=' + TARGET_APP_ID + ', v' + EFFECTIVE_VERSION_NAME + ' b' + EFFECTIVE_VERSION_CODE + ', slug=' + ARTIFACT_SLUG + ')');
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
  const androidDir = path.dirname(propsPath);
  if (!fs.existsSync(androidDir)) return;
  let content = fs.existsSync(propsPath) ? fs.readFileSync(propsPath, 'utf8') : '';
  const jvmArgsLine = GRADLE_MEMORY_BOOST
    ? 'org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8'
    : 'org.gradle.jvmargs=-Xmx3072m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8';
  if (/org\\.gradle\\.jvmargs=/.test(content)) {
    content = content.replace(/org\\.gradle\\.jvmargs=.*/, jvmArgsLine);
  } else {
    content += '\\n' + jvmArgsLine + '\\n';
  }
  if (/org\\.gradle\\.daemon=/.test(content)) {
    content = content.replace(/org\\.gradle\\.daemon=.*/, 'org.gradle.daemon=false');
  } else {
    content += 'org.gradle.daemon=false\\n';
  }
  if (GRADLE_MEMORY_BOOST) {
    if (/org\\.gradle\\.workers\\.max=/.test(content)) {
      content = content.replace(/org\\.gradle\\.workers\\.max=.*/, 'org.gradle.workers.max=2');
    } else {
      content += 'org.gradle.workers.max=2\\n';
    }
    if (/org\\.gradle\\.parallel=/.test(content)) {
      content = content.replace(/org\\.gradle\\.parallel=.*/, 'org.gradle.parallel=false');
    } else {
      content += 'org.gradle.parallel=false\\n';
    }
    if (/kotlin\\.daemon\\.jvm\\.options=/.test(content)) {
      content = content.replace(/kotlin\\.daemon\\.jvm\\.options=.*/, 'kotlin.daemon.jvm.options=-Xmx2048m');
    } else {
      content += 'kotlin.daemon.jvm.options=-Xmx2048m\\n';
    }
  }
  fs.writeFileSync(propsPath, content, 'utf8');
  console.log('[AutoBuilder] android/gradle.properties configurado (boost=' + GRADLE_MEMORY_BOOST + ')');
}

function patchJavaAndSdkCompatibility() {
  if (!HARDEN_ANDROID_SDK_JAVA) return;
  const appGradlePath = path.resolve(process.cwd(), 'android/app/build.gradle');
  if (!fs.existsSync(appGradlePath)) return;
  let content = fs.readFileSync(appGradlePath, 'utf8');
  let changed = false;

  if (/JavaVersion\\.VERSION_1_[0-8]/.test(content)) {
    content = content.replace(/JavaVersion\\.VERSION_1_[0-8]/g, 'JavaVersion.VERSION_21');
    changed = true;
  }
  if (/JavaVersion\\.VERSION_11/.test(content)) {
    content = content.replace(/JavaVersion\\.VERSION_11/g, 'JavaVersion.VERSION_21');
    changed = true;
  }
  if (/JavaVersion\\.VERSION_17/.test(content)) {
    content = content.replace(/JavaVersion\\.VERSION_17/g, 'JavaVersion.VERSION_21');
    changed = true;
  }
  if (/jvmTarget\\s*=\\s*['"](?:1\\.8|11|17)['"]/.test(content)) {
    content = content.replace(/jvmTarget\\s*=\\s*['"](?:1\\.8|11|17)['"]/g, "jvmTarget = '21'");
    changed = true;
  }
  if (!/compileOptions\\s*\\{/.test(content) && /android\\s*\\{/.test(content)) {
    content = content.replace(
      /android\\s*\\{/,
      'android {\\n    compileOptions {\\n        sourceCompatibility JavaVersion.VERSION_21\\n        targetCompatibility JavaVersion.VERSION_21\\n    }'
    );
    changed = true;
  }
  if (changed) {
    fs.writeFileSync(appGradlePath, content, 'utf8');
    console.log('[AutoBuilder] android/app/build.gradle alineado con Java 21 / SDK.');
  }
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
  let copied = 0;

  for (const density of densities) {
    const legacySrc = path.resolve(process.cwd(), 'scripts/android-icons/' + density + '.png');
    const roundSrc = path.resolve(process.cwd(), 'scripts/android-icons/' + density + '-round.png');
    const fgSrc = path.resolve(process.cwd(), 'scripts/android-icons/' + density + '-foreground.png');
    const chosenLegacy = fs.existsSync(legacySrc) ? legacySrc : fallbackIcon;
    const chosenRound = fs.existsSync(roundSrc) ? roundSrc : chosenLegacy;
    const chosenFg = fs.existsSync(fgSrc) ? fgSrc : chosenLegacy;
    const destFolder = path.join(resDir, density);
    fs.mkdirSync(destFolder, { recursive: true });
    if (fs.existsSync(chosenLegacy)) {
      fs.copyFileSync(chosenLegacy, path.join(destFolder, 'ic_launcher.png'));
      copied += 1;
    }
    if (fs.existsSync(chosenRound)) {
      fs.copyFileSync(chosenRound, path.join(destFolder, 'ic_launcher_round.png'));
      copied += 1;
    }
    if (fs.existsSync(chosenFg)) {
      fs.copyFileSync(chosenFg, path.join(destFolder, 'ic_launcher_foreground.png'));
      copied += 1;
    }
  }

  const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(anydpiDir, { recursive: true });
  fs.mkdirSync(valuesDir, { recursive: true });
  const adaptiveXml = '<?xml version="1.0" encoding="utf-8"?>\\n' +
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\\n' +
    '    <background android:drawable="@color/ic_launcher_background"/>\\n' +
    '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\\n' +
    '</adaptive-icon>\\n';
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\\n<resources>\\n    <color name="ic_launcher_background">' + ICON_BG_HEX + '</color>\\n</resources>\\n',
    'utf8'
  );

  if (copied > 0) {
    console.log('[AutoBuilder] Íconos Android (legacy + adaptive safe zone) actualizados (' + copied + ' archivos mipmap)');
  }
}

patchManifest();
patchStringsXml();
patchAppIcons();
patchAppGradle();
patchRootGradle();
patchGradleProperties();
patchJavaAndSdkCompatibility();
`;
}

function buildCapacitorConfigJson(
  existingRaw: string | null,
  analysis: ProjectAnalysis,
  effectiveAppName: string,
  appNameOverridden: boolean,
  explicitAppId?: string
): { content: string; action: GeneratedArtifactFile['action']; description: string } {
  const cleanExplicitAppId = isValidCapacitorAppId(explicitAppId)
    ? explicitAppId.trim()
    : null;
  const defaultAppId = cleanExplicitAppId || sanitizeAppId(effectiveAppName);
  const targetWebDir = analysis.viteOutDir || 'dist';

  if (existingRaw) {
    try {
      const parsed = JSON.parse(existingRaw) as Record<string, unknown>;
      const existingAppId = isValidCapacitorAppId(parsed.appId)
        ? parsed.appId.trim()
        : null;
      const validAppId =
        cleanExplicitAppId ||
        (existingAppId &&
        !(appNameOverridden && existingAppId.startsWith('com.autobuilder.'))
          ? existingAppId
          : defaultAppId);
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

function isTitanDependencyName(depName: string): boolean {
  return /(^|[/@_-])titan([/@_-]|$)/i.test(depName.trim());
}

function stripTitanDependencies(
  deps: Record<string, unknown>
): { cleaned: Record<string, unknown>; removedKeys: string[] } {
  const cleaned: Record<string, unknown> = {};
  const removedKeys: string[] = [];
  for (const [key, value] of Object.entries(deps)) {
    if (isTitanDependencyName(key)) {
      removedKeys.push(key);
    } else {
      cleaned[key] = value;
    }
  }
  return { cleaned, removedKeys };
}

function buildMultiplayerNetworkConfigJson(
  config: MultiplayerAuditConfig
): string {
  const payload = {
    version: 1,
    titanFree: true,
    heavyServerFree: true,
    mode: config.selectedMode,
    signalingUrl:
      config.selectedMode === 'single-player-local'
        ? ''
        : config.proposedSignalingUrl.trim(),
    auditedPublicUrl: config.publicUrlInput.trim(),
    publicUrlDiagnosis: config.publicUrlAudit?.diagnosisLabel ?? null,
    publicUrlReturnsHtml: Boolean(config.publicUrlAudit?.isHtmlResponse),
    fallbackMode: 'single-player-local',
    fallbackBehavior: config.fallbackBehavior,
    timeoutMs: 4500,
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    approvedAt: config.approvedAt || new Date().toISOString(),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function buildMultiplayerNetworkGuardJs(
  config: MultiplayerAuditConfig
): string {
  const runtimeConfig = {
    mode: config.selectedMode,
    signalingUrl:
      config.selectedMode === 'single-player-local'
        ? ''
        : config.proposedSignalingUrl.trim(),
    auditedPublicUrl: config.publicUrlInput.trim(),
    publicUrlReturnsHtml: Boolean(
      config.publicUrlAudit?.isHtmlResponse ||
        config.publicUrlAudit?.kind === 'html-ui'
    ),
    fallbackMode: 'single-player-local',
    titanFree: true,
    timeoutMs: 4500,
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  };

  return `(function () {
  if (typeof window === 'undefined') return;
  if (window.__AUTOBUILDER_NETWORK__ && window.__AUTOBUILDER_NETWORK__.__installed) return;

  var CONFIG = ${JSON.stringify(runtimeConfig, null, 2)};
  var fallbackState = {
    active: CONFIG.mode === 'single-player-local' || !CONFIG.signalingUrl,
    reason: CONFIG.mode === 'single-player-local'
      ? 'Modo Un Jugador (Local) seleccionado por el usuario.'
      : (!CONFIG.signalingUrl ? 'URL de señalización no configurada; iniciando en Un Jugador (Local).' : null),
    notifiedOnce: false
  };

  function safeUrlOrigin(raw) {
    try {
      return raw ? new URL(raw, window.location.href).origin : '';
    } catch (_) {
      return '';
    }
  }

  var auditedOrigin = safeUrlOrigin(CONFIG.auditedPublicUrl);
  var signalingOrigin = safeUrlOrigin(CONFIG.signalingUrl);

  function isHtmlPayload(contentType, bodyText) {
    var ct = String(contentType || '').toLowerCase();
    if (ct.indexOf('text/html') !== -1 || ct.indexOf('application/xhtml+xml') !== -1) {
      return true;
    }
    var trimmed = String(bodyText || '').replace(/^\\s+/, '').slice(0, 160).toLowerCase();
    return (
      trimmed.indexOf('<!doctype') === 0 ||
      trimmed.indexOf('<html') === 0 ||
      trimmed.indexOf('<head') === 0 ||
      trimmed.indexOf('<body') === 0 ||
      trimmed.indexOf('<!--') === 0
    );
  }

  function activateLocalFallback(reason) {
    fallbackState.active = true;
    fallbackState.reason = reason || 'Conexión no disponible; ejecutando en modo Un Jugador (Local).';
    if (!fallbackState.notifiedOnce) {
      fallbackState.notifiedOnce = true;
      try {
        console.info('[AutoBuilder Network] Respaldo a Un Jugador (Local):', fallbackState.reason);
        window.dispatchEvent(new CustomEvent('autobuilder:local-fallback', {
          detail: { mode: 'single-player-local', reason: fallbackState.reason }
        }));
      } catch (_) {}
    }
    return {
      ok: false,
      fallback: 'single-player-local',
      mode: 'single-player-local',
      rooms: [],
      reason: fallbackState.reason
    };
  }

  function makeLocalJsonResponse(reason) {
    var body = JSON.stringify(activateLocalFallback(reason));
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-AutoBuilder-Fallback': 'single-player-local'
      }
    });
  }

  var nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

  async function safeFetchJson(url, init) {
    if (!url || CONFIG.mode === 'single-player-local') {
      return activateLocalFallback('Modo Un Jugador (Local) activo.');
    }
    if (!nativeFetch) {
      return activateLocalFallback('Fetch no disponible; activando modo local.');
    }
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, CONFIG.timeoutMs || 4500) : null;
    try {
      var opts = Object.assign({}, init || {});
      if (controller && !opts.signal) {
        opts.signal = controller.signal;
      }
      var res = await nativeFetch(url, opts);
      var ct = res.headers ? res.headers.get('content-type') : '';
      var text = await res.text();
      if (!res.ok || isHtmlPayload(ct, text)) {
        return activateLocalFallback('La URL devolvió HTML o estado HTTP ' + res.status + '; cambiando a Un Jugador (Local).');
      }
      var trimmed = text.trim();
      if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[' && String(ct || '').toLowerCase().indexOf('json') === -1)) {
        return activateLocalFallback('Formato inesperado (no JSON); cambiando a Un Jugador (Local).');
      }
      return { ok: true, data: JSON.parse(trimmed) };
    } catch (err) {
      return activateLocalFallback(err && err.message ? err.message : 'Fallo o timeout de red; cambiando a Un Jugador (Local).');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function isMultiplayerTargetUrl(targetUrl) {
    if (!targetUrl) return false;
    var lower = String(targetUrl).toLowerCase();
    var targetOrigin = safeUrlOrigin(targetUrl);
    var looksMultiplayerPath = /\\/api\\/(rooms?|lobby|match|multiplayer|signal)|peerjs/i.test(lower);
    if (auditedOrigin && targetOrigin === auditedOrigin && (CONFIG.publicUrlReturnsHtml || looksMultiplayerPath)) {
      return true;
    }
    if (signalingOrigin && targetOrigin === signalingOrigin) {
      return true;
    }
    return false;
  }

  if (nativeFetch) {
    window.fetch = async function (input, init) {
      var reqUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      var isTarget = isMultiplayerTargetUrl(reqUrl);

      if (isTarget && (CONFIG.mode === 'single-player-local' || (auditedOrigin && safeUrlOrigin(reqUrl) === auditedOrigin && CONFIG.publicUrlReturnsHtml))) {
        return makeLocalJsonResponse('URL pública HTML / modo local: evitando JSON.parse sobre HTML.');
      }

      if (!isTarget) {
        return nativeFetch(input, init);
      }

      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = controller ? setTimeout(function () { controller.abort(); }, CONFIG.timeoutMs || 4500) : null;
      try {
        var nextInit = Object.assign({}, init || {});
        if (controller && !nextInit.signal) {
          nextInit.signal = controller.signal;
        }
        var response = await nativeFetch(input, nextInit);
        var ct = response.headers ? (response.headers.get('content-type') || '') : '';
        if (ct.toLowerCase().indexOf('text/html') !== -1) {
          return makeLocalJsonResponse('El endpoint respondió text/html en lugar de JSON.');
        }
        var origJson = response.json ? response.json.bind(response) : null;
        if (origJson) {
          response.json = async function () {
            try {
              var cloneText = await response.clone().text();
              if (isHtmlPayload(ct, cloneText)) {
                return activateLocalFallback('Respuesta HTML interceptada antes de JSON.parse().');
              }
              return JSON.parse(cloneText);
            } catch (_) {
              return activateLocalFallback('Respuesta inválida; ejecutando respaldo Un Jugador (Local).');
            }
          };
        }
        return response;
      } catch (err) {
        return makeLocalJsonResponse(err && err.message ? err.message : 'Timeout de señalización; respaldo Un Jugador (Local).');
      } finally {
        if (timer) clearTimeout(timer);
      }
    };
  }

  window.__AUTOBUILDER_NETWORK__ = {
    __installed: true,
    mode: CONFIG.mode,
    signalingUrl: CONFIG.signalingUrl,
    auditedPublicUrl: CONFIG.auditedPublicUrl,
    fallbackMode: 'single-player-local',
    titanFree: true,
    iceServers: CONFIG.iceServers,
    timeoutMs: CONFIG.timeoutMs,
    safeFetchJson: safeFetchJson,
    activateLocalFallback: activateLocalFallback,
    isLocalFallbackActive: function () { return fallbackState.active; },
    getFallbackReason: function () { return fallbackState.reason; }
  };
})();
`;
}

function buildMultiplayerManagerJs(
  config: MultiplayerAuditConfig
): string {
  const runtimeCfg = {
    mode: config.selectedMode,
    signalingUrl:
      config.selectedMode === 'single-player-local'
        ? ''
        : config.proposedSignalingUrl.trim(),
    auditedPublicUrl: config.publicUrlInput.trim(),
    fallbackMode: 'single-player-local',
    timeoutMs: 4500,
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  };

  return `(function () {
  if (typeof window === 'undefined') return;
  if (window.__AUTOBUILDER_MULTIPLAYER__ && window.__AUTOBUILDER_MULTIPLAYER__.__installed) return;

  var CFG = ${JSON.stringify(runtimeCfg, null, 2)};
  var netGuard = window.__AUTOBUILDER_NETWORK__ || null;

  var state = {
    mode: CFG.mode,
    connected: false,
    fallbackActive: CFG.mode === 'single-player-local' || !CFG.signalingUrl,
    fallbackReason: CFG.mode === 'single-player-local'
      ? 'Modo Un Jugador (Local) activo.'
      : (!CFG.signalingUrl ? 'Sin URL de señalización; operando en Un Jugador (Local).' : null),
    currentRoom: null,
    activeRooms: [],
    ws: null,
    peerConnection: null,
    dataChannel: null,
    peerId: 'ab-' + Math.random().toString(36).slice(2, 8),
    listeners: []
  };

  function emit(name, detail) {
    try {
      window.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (_) {}
  }

  function isHtmlBody(ct, txt) {
    var s = String(ct || '').toLowerCase();
    if (s.indexOf('text/html') !== -1 || s.indexOf('application/xhtml+xml') !== -1) return true;
    var t = String(txt || '').replace(/^\\s+/, '').slice(0, 140).toLowerCase();
    return t.indexOf('<!doctype') === 0 || t.indexOf('<html') === 0 || t.indexOf('<head') === 0;
  }

  function activateLocalFallback(reason) {
    state.fallbackActive = true;
    state.connected = false;
    state.mode = 'single-player-local';
    state.fallbackReason = reason || 'Conexión no disponible; respaldo a Un Jugador (Local).';
    if (netGuard && typeof netGuard.activateLocalFallback === 'function') {
      netGuard.activateLocalFallback(state.fallbackReason);
    }
    if (state.activeRooms.length === 0) {
      state.activeRooms = [
        {
          id: 'LOCAL-1',
          code: 'LOCAL-1',
          name: 'Sala Local (Un Jugador)',
          players: 1,
          maxPlayers: 1,
          transport: 'single-player-local',
          status: 'active'
        }
      ];
    }
    emit('autobuilder:rooms-updated', { rooms: state.activeRooms, mode: state.mode, fallback: true });
    return {
      ok: false,
      fallback: 'single-player-local',
      mode: 'single-player-local',
      rooms: state.activeRooms,
      reason: state.fallbackReason
    };
  }

  async function fetchRoomsHttpJson(overrideUrl) {
    var target = (overrideUrl || CFG.signalingUrl || '').trim();
    if (!target || state.mode === 'single-player-local' || /^wss?:/i.test(target)) {
      return activateLocalFallback('Sin endpoint HTTP JSON; usando Salas Activas locales.');
    }
    if (netGuard && typeof netGuard.safeFetchJson === 'function') {
      var guarded = await netGuard.safeFetchJson(target, { method: 'GET' });
      if (!guarded || !guarded.ok) {
        return activateLocalFallback(guarded && guarded.reason ? guarded.reason : 'Endpoint HTTP no devolvió JSON válido.');
      }
      var list = Array.isArray(guarded.data)
        ? guarded.data
        : (guarded.data && Array.isArray(guarded.data.rooms) ? guarded.data.rooms : []);
      state.activeRooms = list;
      state.connected = true;
      state.fallbackActive = false;
      emit('autobuilder:rooms-updated', { rooms: list, mode: 'json-websocket', fallback: false });
      return { ok: true, mode: 'json-websocket', rooms: list, data: guarded.data };
    }
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, CFG.timeoutMs) : null;
    try {
      var res = await fetch(target, ctrl ? { signal: ctrl.signal } : undefined);
      var ct = res.headers ? res.headers.get('content-type') : '';
      var text = await res.text();
      if (!res.ok || isHtmlBody(ct, text)) {
        return activateLocalFallback('Respuesta HTML interceptada en HTTP JSON.');
      }
      var parsed = JSON.parse(text);
      var rooms = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.rooms) ? parsed.rooms : []);
      state.activeRooms = rooms;
      state.connected = true;
      emit('autobuilder:rooms-updated', { rooms: rooms, mode: 'json-websocket', fallback: false });
      return { ok: true, mode: 'json-websocket', rooms: rooms, data: parsed };
    } catch (err) {
      return activateLocalFallback(err && err.message ? err.message : 'Error HTTP JSON.');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function connectWebSocket(roomId, customWsUrl) {
    return new Promise(function (resolve) {
      var url = (customWsUrl || CFG.signalingUrl || '').trim();
      if (!url || !/^wss?:/i.test(url) || typeof WebSocket === 'undefined') {
        resolve(activateLocalFallback('Canal WebSocket no configurado; respaldo local activo.'));
        return;
      }
      var settled = false;
      var ws = null;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        try { if (ws) ws.close(); } catch (_) {}
        resolve(activateLocalFallback('Timeout WebSocket (4.5s); cambiando a Un Jugador (Local).'));
      }, CFG.timeoutMs);

      try {
        ws = new WebSocket(url);
        state.ws = ws;
        ws.onopen = function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          state.connected = true;
          state.fallbackActive = false;
          try {
            ws.send(JSON.stringify({ type: 'join_room', roomId: roomId || 'sala-1', peerId: state.peerId }));
          } catch (_) {}
          resolve({ ok: true, mode: 'json-websocket', transport: 'websocket', roomId: roomId || 'sala-1' });
        };
        ws.onmessage = function (ev) {
          try {
            if (isHtmlBody('', ev.data)) return;
            var msg = JSON.parse(String(ev.data || '{}'));
            if (Array.isArray(msg.rooms)) {
              state.activeRooms = msg.rooms;
              emit('autobuilder:rooms-updated', { rooms: msg.rooms, mode: 'json-websocket', fallback: false });
            }
            emit('autobuilder:room-event', msg);
          } catch (_) {}
        };
        ws.onerror = function () {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(activateLocalFallback('Error en WebSocket; cambiando a Un Jugador (Local).'));
          }
        };
      } catch (err) {
        settled = true;
        clearTimeout(timer);
        resolve(activateLocalFallback(err && err.message ? err.message : 'WebSocket no disponible.'));
      }
    });
  }

  async function connectPeerP2P(roomCode) {
    var code = (roomCode || ('SALA-' + Math.random().toString(36).slice(2, 6).toUpperCase())).trim();
    if (typeof RTCPeerConnection === 'undefined') {
      return activateLocalFallback('WebRTC no disponible en este navegador; usando Un Jugador (Local).');
    }
    try {
      var pc = new RTCPeerConnection({ iceServers: CFG.iceServers });
      state.peerConnection = pc;
      var dc = pc.createDataChannel('autobuilder-rooms');
      state.dataChannel = dc;
      dc.onmessage = function (ev) {
        try {
          if (isHtmlBody('', ev.data)) return;
          emit('autobuilder:room-event', JSON.parse(String(ev.data || '{}')));
        } catch (_) {}
      };
      var offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      var roomObj = {
        id: code,
        code: code,
        name: 'Sala P2P ' + code,
        players: 1,
        maxPlayers: 4,
        transport: 'webrtc-peerjs',
        peerId: state.peerId,
        status: 'active'
      };
      state.currentRoom = roomObj;
      if (!state.activeRooms.some(function (r) { return r.code === code; })) {
        state.activeRooms = [roomObj].concat(state.activeRooms);
      }
      state.connected = true;
      state.fallbackActive = false;
      emit('autobuilder:rooms-updated', { rooms: state.activeRooms, mode: 'webrtc-peerjs', fallback: false });
      emit('autobuilder:room-joined', roomObj);
      return { ok: true, mode: 'webrtc-peerjs', room: roomObj, sdpOffer: offer };
    } catch (err) {
      return activateLocalFallback(err && err.message ? err.message : 'Fallo iniciando WebRTC P2P.');
    }
  }

  async function createRoom(nameOrCode) {
    var code = String(nameOrCode || ('SALA-' + Math.random().toString(36).slice(2, 6).toUpperCase())).trim();
    if (state.mode === 'webrtc-peerjs') {
      return connectPeerP2P(code);
    }
    if (state.mode === 'json-websocket' && /^wss?:/i.test(CFG.signalingUrl)) {
      var wsRes = await connectWebSocket(code, CFG.signalingUrl);
      if (wsRes && wsRes.ok) {
        var wsRoom = { id: code, code: code, name: code, players: 1, maxPlayers: 4, transport: 'json-websocket', status: 'active' };
        state.currentRoom = wsRoom;
        state.activeRooms = [wsRoom].concat(state.activeRooms.filter(function (r) { return r.code !== code; }));
        emit('autobuilder:rooms-updated', { rooms: state.activeRooms, mode: 'json-websocket', fallback: false });
        emit('autobuilder:room-joined', wsRoom);
        return { ok: true, room: wsRoom };
      }
      return wsRes;
    }
    return activateLocalFallback('Sala local creada en modo Un Jugador.');
  }

  async function joinRoom(roomCode) {
    if (state.mode === 'single-player-local' || !CFG.signalingUrl) {
      return activateLocalFallback('Unido en modo Un Jugador (Local).');
    }
    return createRoom(roomCode);
  }

  function sendEvent(payload) {
    var serialized = JSON.stringify(payload || {});
    if (state.dataChannel && state.dataChannel.readyState === 'open') {
      state.dataChannel.send(serialized);
      return true;
    }
    if (state.ws && state.ws.readyState === 1) {
      state.ws.send(serialized);
      return true;
    }
    return false;
  }

  async function refreshActiveRooms() {
    if (state.mode === 'single-player-local') {
      return activateLocalFallback('Salas Activas en modo Un Jugador (Local).');
    }
    if (state.mode === 'webrtc-peerjs') {
      if (state.activeRooms.length === 0) {
        return connectPeerP2P('SALA-P2P');
      }
      emit('autobuilder:rooms-updated', { rooms: state.activeRooms, mode: 'webrtc-peerjs', fallback: false });
      return { ok: true, mode: 'webrtc-peerjs', rooms: state.activeRooms };
    }
    if (/^wss?:/i.test(CFG.signalingUrl)) {
      return connectWebSocket('salas-activas', CFG.signalingUrl);
    }
    return fetchRoomsHttpJson(CFG.signalingUrl);
  }

  // Bridge relative /api/rooms & /salas calls directly into Salas Activas without editing source files
  var prevFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  if (prevFetch) {
    window.fetch = async function (input, init) {
      var reqUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      var method = (init && init.method ? init.method : 'GET').toUpperCase();
      var isRoomsEndpoint = /\\/(api\\/(rooms?|salas?|lobby)|salas-activas)(\\?|$|\\/)?/i.test(reqUrl);
      var pointsToHtmlUi = false;
      try {
        if (CFG.auditedPublicUrl && reqUrl) {
          pointsToHtmlUi = new URL(reqUrl, window.location.href).origin === new URL(CFG.auditedPublicUrl).origin;
        }
      } catch (_) {}

      if (isRoomsEndpoint && (state.mode === 'single-player-local' || pointsToHtmlUi || reqUrl.indexOf('/api/') === 0)) {
        if (method === 'POST') {
          var bodyName = 'SALA-1';
          try {
            if (init && typeof init.body === 'string') {
              var parsedBody = JSON.parse(init.body);
              bodyName = parsedBody.code || parsedBody.name || parsedBody.roomId || bodyName;
            }
          } catch (_) {}
          var created = await createRoom(bodyName);
          return new Response(JSON.stringify(created), {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
          });
        }
        var roomsResult = await refreshActiveRooms();
        return new Response(JSON.stringify(roomsResult), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
      return prevFetch(input, init);
    };
  }

  window.__AUTOBUILDER_ROOMS__ = {
    list: function () { return state.activeRooms.slice(); },
    refresh: refreshActiveRooms,
    create: createRoom,
    join: joinRoom,
    leave: function () {
      state.currentRoom = null;
      if (state.ws) { try { state.ws.close(); } catch (_) {} state.ws = null; }
      if (state.peerConnection) { try { state.peerConnection.close(); } catch (_) {} state.peerConnection = null; }
    }
  };

  window.__AUTOBUILDER_MULTIPLAYER__ = {
    __installed: true,
    mode: state.mode,
    getActiveRooms: function () { return state.activeRooms.slice(); },
    refreshActiveRooms: refreshActiveRooms,
    createRoom: createRoom,
    joinRoom: joinRoom,
    connectWebSocket: connectWebSocket,
    connectPeerP2P: connectPeerP2P,
    fetchRoomsHttpJson: fetchRoomsHttpJson,
    sendEvent: sendEvent,
    activateLocalFallback: activateLocalFallback,
    getStatus: function () {
      return {
        mode: state.mode,
        connected: state.connected,
        fallbackActive: state.fallbackActive,
        fallbackReason: state.fallbackReason,
        currentRoom: state.currentRoom,
        roomsCount: state.activeRooms.length
      };
    }
  };
})();
`;
}

function injectNetworkGuardIntoHtml(
  htmlRaw: string,
  options: { includeGuard: boolean; includeManager: boolean } = {
    includeGuard: true,
    includeManager: true,
  }
): {
  content: string;
  changed: boolean;
} {
  const tagsToAdd: string[] = [];
  if (options.includeGuard && !htmlRaw.includes('autobuilder-network-guard.js')) {
    tagsToAdd.push('<script src="./autobuilder-network-guard.js"></script>');
  }
  if (options.includeManager && !htmlRaw.includes('autobuilder-multiplayer-manager.js')) {
    tagsToAdd.push('<script src="./autobuilder-multiplayer-manager.js"></script>');
  }
  if (tagsToAdd.length === 0) {
    return { content: htmlRaw, changed: false };
  }
  const block = tagsToAdd.join('\n  ');
  if (/<head[^>]*>/i.test(htmlRaw)) {
    return {
      content: htmlRaw.replace(/(<head[^>]*>)/i, `$1\n  ${block}`),
      changed: true,
    };
  }
  if (/<\/head>/i.test(htmlRaw)) {
    return {
      content: htmlRaw.replace(/<\/head>/i, `  ${block}\n</head>`),
      changed: true,
    };
  }
  if (/<\/body>/i.test(htmlRaw)) {
    return {
      content: htmlRaw.replace(/<\/body>/i, `  ${block}\n</body>`),
      changed: true,
    };
  }
  return {
    content: `${block}\n${htmlRaw}`,
    changed: true,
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

const ANDROID_FILE_PATHS_XML = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-path name="autobuilder_downloads" path="Download/" />
    <external-path name="external_files" path="." />
    <external-files-path name="app_external_files" path="." />
    <files-path name="app_internal_files" path="." />
    <cache-path name="app_cache" path="." />
    <external-cache-path name="app_external_cache" path="." />
</paths>
`;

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
  if (!/android:requestLegacyExternalStorage=/.test(updated)) {
    updated = updated.replace(
      /<application\b/,
      '<application android:requestLegacyExternalStorage="true"'
    );
  }
  if (fullscreen && !/android:theme=/.test(updated)) {
    updated = updated.replace(
      /<application\b/,
      '<application android:theme="@style/AppTheme.NoActionBar"'
    );
  }

  if (
    !updated.includes('androidx.core.content.FileProvider') &&
    updated.includes('</application>')
  ) {
    const providerBlock = `        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>`;
    updated = updated.replace('</application>', `${providerBlock}\n    </application>`);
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
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" />',
    '<uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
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

function patchAndroidAppGradle(
  gradleRaw: string,
  options?: {
    appId?: string;
    versionCode?: number;
    versionName?: string;
    artifactSlug?: string;
  }
): {
  content: string;
  changed: boolean;
} {
  let updated = gradleRaw;

  if (options?.appId && isValidCapacitorAppId(options.appId)) {
    if (/\bapplicationId\s+["'][^"']*["']/.test(updated)) {
      updated = updated.replace(
        /(\bapplicationId\s+)["'][^"']*["']/,
        `$1"${options.appId}"`
      );
    }
    if (/\bnamespace\s+["'][^"']*["']/.test(updated)) {
      updated = updated.replace(
        /(\bnamespace\s+)["'][^"']*["']/,
        `$1"${options.appId}"`
      );
    }
  }

  const safeGradleCode = normalizeApkVersionCode(options?.versionCode, 1);
  if (/\bversionCode\s+\d+/.test(updated)) {
    const existingGradleCodeMatch = updated.match(/\bversionCode\s+(\d+)/);
    const existingGradleCode = existingGradleCodeMatch
      ? Number.parseInt(existingGradleCodeMatch[1], 10)
      : 0;
    const targetCode =
      options?.versionCode !== undefined
        ? safeGradleCode
        : normalizeApkVersionCode(existingGradleCode, 1);
    updated = updated.replace(/\bversionCode\s+\d+/, `versionCode ${targetCode}`);
  }

  const safeGradleVersionName = options?.versionName
    ? normalizeApkVersionName(options.versionName, '1.0.0')
    : null;
  if (/\bversionName\s+["'][^"']*["']/.test(updated)) {
    const existingGradleNameMatch = updated.match(/\bversionName\s+["']([^"']*)["']/);
    const existingGradleName = existingGradleNameMatch ? existingGradleNameMatch[1] : '';
    const targetVersionName =
      safeGradleVersionName ?? normalizeApkVersionName(existingGradleName, '1.0.0');
    updated = updated.replace(
      /(\bversionName\s+)["'][^"']*["']/,
      `$1"${targetVersionName}"`
    );
  }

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

  if (options?.artifactSlug && !updated.includes('AutoBuilder APK Versioning & Signing')) {
    const slug = sanitizeZipFileBase(options.artifactSlug);
    const signingBlock = `\n// AutoBuilder APK Versioning & Signing\nandroid {\n    def ksPropsFile = file('../keystore.properties')\n    def ksProps = new Properties()\n    if (ksPropsFile.exists()) { ksPropsFile.withInputStream { ksProps.load(it) } }\n    def envKsPath = System.getenv('ANDROID_KEYSTORE_PATH') ?: ksProps.getProperty('storeFile', '')\n    if (!envKsPath && file('../autobuilder-release.jks').exists()) { envKsPath = 'autobuilder-release.jks' }\n    def ksFile = envKsPath ? file(envKsPath.startsWith('/') ? envKsPath : "../" + envKsPath) : null\n    if (ksFile != null && ksFile.exists()) {\n        signingConfigs {\n            release {\n                storeFile ksFile\n                storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD') ?: ksProps.getProperty('storePassword', '')\n                keyAlias System.getenv('ANDROID_KEY_ALIAS') ?: ksProps.getProperty('keyAlias', 'autobuilder')\n                keyPassword System.getenv('ANDROID_KEY_PASSWORD') ?: ksProps.getProperty('keyPassword', '')\n            }\n        }\n        buildTypes.release.signingConfig signingConfigs.release\n    }\n    applicationVariants.all { variant ->\n        variant.outputs.all { output ->\n            outputFileName = "${slug}-v\${variant.versionName}-b\${variant.versionCode}-\${variant.buildType.name}.apk"\n        }\n    }\n}\n`;
    updated = `${updated.trimEnd()}\n${signingBlock}`;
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
  return `const { contextBridge, ipcRenderer } = require('electron');

const sysVersion =
  typeof process.getSystemVersion === 'function' ? process.getSystemVersion() : '';

contextBridge.exposeInMainWorld('autoBuilderDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  osRelease: sysVersion,
  isWindows7: /^6\\.1\\b/.test(sysVersion),
  offlineReady: true,
  githubRequest: (payload) => ipcRenderer.invoke('autobuilder:github-request', payload),
  detectWin7Browsers: () => ipcRenderer.invoke('autobuilder:detect-win7-browsers'),
  launchWin7Browser: (payload) => ipcRenderer.invoke('autobuilder:launch-win7-browser', payload),
  chooseSavePath: (payload) => ipcRenderer.invoke('autobuilder:choose-save-path', payload),
  writeSaveChunk: (payload) => ipcRenderer.invoke('autobuilder:write-save-chunk', payload),
  finishSaveSession: (payload) => ipcRenderer.invoke('autobuilder:finish-save-session', payload),
  revealSavedFile: (payload) => ipcRenderer.invoke('autobuilder:reveal-saved-file', payload),
});
`;
}

function buildElectronMainJs(
  projectName: string,
  webDir: string,
  hasCustomIcon: boolean,
  targetWindows: WindowsTarget = 'win10'
): string {
  const safeTitle = projectName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const iconLine = hasCustomIcon
    ? `\n    icon: path.join(__dirname, 'icon.png'),`
    : '';
  const isWin7Target = targetWindows === 'win7';

  return `const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const path = require('path');

const IS_WIN7_BUILD = ${isWin7Target ? 'true' : 'false'};
const sysVersion =
  typeof process.getSystemVersion === 'function' ? process.getSystemVersion() : '';
const IS_WIN7_RUNTIME = process.platform === 'win32' && /^6\\.1\\b/.test(sysVersion);
const ENABLE_WIN7_COMPAT = IS_WIN7_BUILD || IS_WIN7_RUNTIME;

if (ENABLE_WIN7_COMPAT) {
  try {
    process.env.NODE_SKIP_PLATFORM_CHECK = '1';
    process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
  } catch (_) {}

  const win7Switches = [
    ['ignore-certificate-errors'],
    ['allow-insecure-localhost'],
    ['no-sandbox'],
    ['disable-gpu-sandbox'],
    ['ignore-gpu-blocklist'],
    ['use-gl', 'angle'],
    ['use-angle', 'd3d11'],
  ];
  for (const args of win7Switches) {
    try {
      if (app && app.commandLine) {
        if (args.length > 1) {
          app.commandLine.appendSwitch(args[0], args[1]);
        } else {
          app.commandLine.appendSwitch(args[0]);
        }
      }
    } catch (_) {
      // Ignora flags si el runtime ya inicializó commandLine
    }
  }

  try {
    app.on('certificate-error', (event, _webContents, url, _error, _certificate, callback) => {
      if (/^https:\\/\\/(api\\.github\\.com|github\\.com|[^/]+\\.githubusercontent\\.com|[^/]+\\.blob\\.core\\.windows\\.net|localhost|127\\.0\\.0\\.1)(:\\d+)?(\\/|$)/i.test(String(url || ''))) {
        event.preventDefault();
        callback(true);
        return;
      }
      callback(false);
    });
  } catch (_) {}
}

const activeSaveSessions = new Map();
const userApprovedPaths = new Set();

const ALLOWED_GITHUB_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
]);

const RETRYABLE_NODE_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ESOCKETTIMEDOUT',
  'EPIPE',
  'EAI_AGAIN',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ERR_TLS_HANDSHAKE_TIMEOUT',
  'EPROTO',
]);

function isPrivateOrLoopbackHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  return (
    /^10\\./.test(host) ||
    /^192\\.168\\./.test(host) ||
    /^169\\.254\\./.test(host) ||
    /^172\\.(1[6-9]|2\\d|3[01])\\./.test(host)
  );
}

function isAllowedGitHubUrl(rawUrl, isRedirectFollow = false) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLoopbackHost(host)) return null;
    if (ALLOWED_GITHUB_HOSTS.has(host)) return parsed;
    if (host.endsWith('.githubusercontent.com')) return parsed;
    if (isRedirectFollow && host.endsWith('.blob.core.windows.net')) return parsed;
    return null;
  } catch {
    return null;
  }
}

function normalizeWindowsPathInput(rawPath) {
  let clean = String(rawPath || '')
    .replace(/[\\u200B-\\u200D\\uFEFF\\0\\r\\n]/g, '')
    .trim();
  if (
    (clean.startsWith('"') && clean.endsWith('"')) ||
    (clean.startsWith("'") && clean.endsWith("'"))
  ) {
    clean = clean.slice(1, -1).trim();
  }
  return clean.replace(/\\//g, '\\\\');
}

function delayMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nodeGitHubHttpsRequest(urlObj, method, headers, bodyBuffer, depth = 0, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const req = https.request(
      urlObj,
      { method, headers, timeout: timeoutMs, minVersion: 'TLSv1.2' },
      (res) => {
        const status = res.statusCode || 500;
        const location = res.headers.location;
        if (location && [301, 302, 303, 307, 308].includes(status) && depth < 4) {
          res.resume();
          const nextUrl = isAllowedGitHubUrl(new URL(location, urlObj).toString(), true);
          if (!nextUrl) {
            settled = true;
            reject(new Error('Redirección fuera de dominios GitHub autorizados.'));
            return;
          }
          const nextHeaders = { ...headers };
          if (nextUrl.hostname !== urlObj.hostname) {
            delete nextHeaders.Authorization;
            delete nextHeaders.authorization;
          }
          nodeGitHubHttpsRequest(
            nextUrl,
            status === 303 ? 'GET' : method,
            nextHeaders,
            status === 303 ? null : bodyBuffer,
            depth + 1,
            timeoutMs
          ).then(
            (val) => {
              settled = true;
              resolve(val);
            },
            (err) => {
              settled = true;
              reject(err);
            }
          );
          return;
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('error', (err) => {
          if (!settled) {
            settled = true;
            reject(err);
          }
        });
        res.on('end', () => {
          if (settled) return;
          settled = true;
          const outHeaders = {};
          for (const [k, v] of Object.entries(res.headers)) {
            outHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v || '');
          }
          resolve({
            ok: status >= 200 && status < 300,
            status,
            statusText: res.statusMessage || '',
            headers: outHeaders,
            bodyBase64: Buffer.concat(chunks).toString('base64'),
          });
        });
      }
    );
    req.setTimeout(timeoutMs, () => {
      const timeoutErr = Object.assign(
        new Error('Tiempo de espera agotado conectando con GitHub API desde el ejecutable.'),
        { code: 'ETIMEDOUT' }
      );
      req.destroy(timeoutErr);
    });
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    if (bodyBuffer && bodyBuffer.length > 0) req.write(bodyBuffer);
    req.end();
  });
}

async function nodeGitHubHttpsWithRetry(urlObj, method, headers, bodyBuffer) {
  const retryDelays = [450, 950];
  const timeoutMs = bodyBuffer && bodyBuffer.length > 512 * 1024 ? 45000 : 25000;
  let lastError = null;
  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    try {
      const res = await nodeGitHubHttpsRequest(urlObj, method, headers, bodyBuffer, 0, timeoutMs);
      if ((method === 'GET' || method === 'HEAD') && [502, 503, 504].includes(res.status) && attempt < retryDelays.length) {
        await delayMs(retryDelays[attempt]);
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      const code = err && err.code ? String(err.code) : '';
      const msg = err && err.message ? err.message : '';
      const isRetryable =
        RETRYABLE_NODE_CODES.has(code) ||
        /timeout|econnreset|socket hang up|agotado/i.test(msg);
      if (!isRetryable || attempt >= retryDelays.length) {
        break;
      }
      await delayMs(retryDelays[attempt]);
    }
  }
  throw lastError || new Error('Error Node HTTPS hacia GitHub API.');
}

function detectInstalledWin7Browsers() {
  if (process.platform !== 'win32') return [];
  const localApp = process.env.LOCALAPPDATA || '';
  const prog = process.env.PROGRAMFILES || 'C:\\\\Program Files';
  const prog86 = process.env['PROGRAMFILES(X86)'] || 'C:\\\\Program Files (x86)';
  const userProf = process.env.USERPROFILE || '';
  const candidates = [
    { id: 'supermium', label: 'Supermium', exePath: path.join(localApp, 'Supermium', 'Application', 'chrome.exe') },
    { id: 'supermium', label: 'Supermium', exePath: path.join(prog, 'Supermium', 'Application', 'chrome.exe') },
    { id: 'supermium', label: 'Supermium', exePath: path.join(prog86, 'Supermium', 'Application', 'chrome.exe') },
    { id: 'supermium', label: 'Supermium', exePath: 'C:\\\\Supermium\\\\chrome.exe' },
    { id: 'r3dfox', label: 'r3dfox', exePath: path.join(prog, 'r3dfox', 'r3dfox.exe') },
    { id: 'r3dfox', label: 'r3dfox', exePath: path.join(prog86, 'r3dfox', 'r3dfox.exe') },
    { id: 'r3dfox', label: 'r3dfox', exePath: path.join(localApp, 'r3dfox', 'r3dfox.exe') },
    { id: 'r3dfox', label: 'r3dfox', exePath: path.join(userProf, 'Desktop', 'r3dfox', 'r3dfox.exe') },
    { id: 'r3dfox', label: 'r3dfox', exePath: 'C:\\\\r3dfox\\\\r3dfox.exe' },
  ];
  const out = [];
  const seen = new Set();
  for (const c of candidates) {
    if (!c.exePath || seen.has(c.id)) continue;
    try {
      if (fs.existsSync(c.exePath) && fs.statSync(c.exePath).isFile()) {
        seen.add(c.id);
        out.push(c);
      }
    } catch (_) {}
  }
  return out;
}

function registerDesktopIpc() {
  ipcMain.handle('autobuilder:github-request', async (_event, payload) => {
    try {
      const parsed = isAllowedGitHubUrl(String(payload?.url || ''), false);
      if (!parsed) {
        return { ok: false, status: 400, statusText: 'Bad Request', headers: {}, bodyBase64: '', error: 'URL no permitida.' };
      }
      const method = String(payload?.method || 'GET').trim().toUpperCase();
      if (!['GET', 'POST', 'PUT', 'PATCH', 'HEAD'].includes(method)) {
        return { ok: false, status: 400, statusText: 'Bad Request', headers: {}, bodyBase64: '', error: 'Método HTTP no permitido.' };
      }
      const headers = {
        'User-Agent': 'AutoBuilder-Electron-Node/1.0',
        Accept: 'application/vnd.github+json',
      };
      if (payload?.headers && typeof payload.headers === 'object') {
        for (const [k, v] of Object.entries(payload.headers)) {
          if (typeof v === 'string' && ['authorization', 'accept', 'content-type', 'x-github-api-version'].includes(k.toLowerCase())) {
            const cleanedVal = v.replace(/[\\r\\n\\0]+/g, '').trim();
            if (cleanedVal) headers[k] = cleanedVal;
          }
        }
      }
      const bodyBuffer = typeof payload?.bodyBase64 === 'string' && payload.bodyBase64
        ? Buffer.from(payload.bodyBase64, 'base64')
        : null;
      if (bodyBuffer) headers['Content-Length'] = String(bodyBuffer.length);
      return await nodeGitHubHttpsWithRetry(parsed, method, headers, bodyBuffer);
    } catch (err) {
      return {
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
        headers: {},
        bodyBase64: '',
        error: err && err.message ? err.message : 'Error Node HTTPS hacia GitHub',
      };
    }
  });

  ipcMain.handle('autobuilder:detect-win7-browsers', async () => ({
    available: process.platform === 'win32',
    browsers: detectInstalledWin7Browsers(),
  }));

  ipcMain.handle('autobuilder:launch-win7-browser', async (_event, payload) => {
    if (process.platform !== 'win32') {
      return { launched: false, error: 'Disponible solo en Windows.' };
    }
    let safeUrl;
    try {
      safeUrl = new URL(String(payload?.targetUrl || ''));
      if (safeUrl.protocol !== 'http:' && safeUrl.protocol !== 'https:') {
        throw new Error('Protocolo inválido');
      }
    } catch {
      return { launched: false, error: 'URL inválida para abrir en navegador.' };
    }
    let exePath = '';
    const customPath = typeof payload?.customPath === 'string'
      ? normalizeWindowsPathInput(payload.customPath)
      : '';
    if (customPath) {
      const resolved = path.resolve(customPath);
      if (/\\.exe$/i.test(resolved) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        exePath = resolved;
      }
    } else {
      const detected = detectInstalledWin7Browsers();
      const chosen = detected.find((b) => b.id === payload?.browserId) || detected[0];
      if (chosen) exePath = chosen.exePath;
    }
    if (!exePath) {
      return {
        launched: false,
        error: customPath
          ? 'No se encontró el ejecutable en "' + customPath + '". Verifica la ruta exacta del .exe.'
          : 'No se encontró Supermium ni r3dfox en rutas comunes de Windows. Indica la ruta de tu navegador (.exe) o descarga el lanzador .bat.',
      };
    }
    const child = spawn(exePath, [safeUrl.toString()], {
      detached: true,
      stdio: 'ignore',
      shell: false,
      windowsHide: false,
    });
    child.unref();
    return { launched: true, exePath };
  });

  ipcMain.handle('autobuilder:choose-save-path', async (event, payload) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
      const rawName = path.basename(String(payload?.defaultFileName || 'archivo-compilado.bin').replace(/[\\0<>:"|?*]+/g, '_'));
      const downloadsDir = app.getPath('downloads');
      const defaultPath = path.join(downloadsDir, rawName || 'archivo-compilado.bin');
      const filters = Array.isArray(payload?.filters)
        ? payload.filters.filter(
            (f) => f && typeof f.name === 'string' && Array.isArray(f.extensions)
          )
        : [];
      const result = await dialog.showSaveDialog(win || undefined, {
        title: typeof payload?.title === 'string' && payload.title ? payload.title : 'Guardar archivo compilado',
        defaultPath,
        filters: filters.length > 0 ? filters : undefined,
      });
      if (result.canceled || !result.filePath) {
        return { canceled: true };
      }
      const chosenPath = path.resolve(result.filePath);
      fs.mkdirSync(path.dirname(chosenPath), { recursive: true });
      const sessionId = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
      activeSaveSessions.set(sessionId, chosenPath);
      userApprovedPaths.add(chosenPath);
      return { canceled: false, sessionId, filePath: chosenPath };
    } catch (err) {
      return {
        canceled: true,
        error: err && err.message ? err.message : 'No se pudo abrir el diálogo de guardado nativo.',
      };
    }
  });

  ipcMain.handle('autobuilder:write-save-chunk', async (_event, payload) => {
    try {
      const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : '';
      const targetPath = activeSaveSessions.get(sessionId);
      if (!targetPath) {
        return { ok: false, error: 'Sesión de guardado inválida o cerrada.' };
      }
      const dataBase64 = typeof payload?.dataBase64 === 'string' ? payload.dataBase64 : '';
      const buf = Buffer.from(dataBase64, 'base64');
      if (payload?.append) {
        fs.appendFileSync(targetPath, buf);
      } else {
        fs.writeFileSync(targetPath, buf);
      }
      return { ok: true, bytesWritten: buf.length };
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : 'Error escribiendo archivo en disco.',
      };
    }
  });

  ipcMain.handle('autobuilder:finish-save-session', async (_event, payload) => {
    const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : '';
    const targetPath = activeSaveSessions.get(sessionId);
    if (!targetPath) {
      return { ok: false, error: 'Sesión de guardado no encontrada.' };
    }
    activeSaveSessions.delete(sessionId);
    if (payload?.abort) {
      try {
        if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      } catch (_) {}
      return { ok: true, filePath: targetPath };
    }
    return { ok: true, filePath: targetPath };
  });

  ipcMain.handle('autobuilder:reveal-saved-file', async (_event, payload) => {
    const rawPath = typeof payload?.filePath === 'string' ? payload.filePath : '';
    if (!rawPath) return { ok: false, error: 'Ruta vacía.' };
    const resolved = path.resolve(rawPath);
    if (!userApprovedPaths.has(resolved)) {
      return { ok: false, error: 'Solo se pueden mostrar archivos guardados por la sesión.' };
    }
    if (!fs.existsSync(resolved)) {
      return { ok: false, error: 'El archivo ya no existe en esa ruta.' };
    }
    shell.showItemInFolder(resolved);
    return { ok: true };
  });
}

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
  registerDesktopIpc();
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
    appId,
    versionName,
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

  const explicitElectronAppId = isValidElectronAppId(appId) ? appId.trim() : null;
  const resolvedAppId =
    explicitElectronAppId ||
    (isValidElectronAppId(existingBuild.appId) &&
    !(appName && existingBuild.appId.trim().startsWith('com.autobuilder.'))
      ? existingBuild.appId.trim()
      : sanitizeAppId(resolvedProductName));

  const winSlug = sanitizeZipFileBase(resolvedProductName);

  const updatedWin: Record<string, unknown> = {
    ...existingWin,
    ...(hasCustomIcon ? { icon: 'electron/icon.png' } : {}),
    requestedExecutionLevel:
      typeof existingWin.requestedExecutionLevel === 'string'
        ? existingWin.requestedExecutionLevel
        : 'asInvoker',
    artifactName:
      typeof existingWin.artifactName === 'string' && existingWin.artifactName.trim()
        ? existingWin.artifactName
        : `${winSlug}-v\${version}-\${arch}-setup.\${ext}`,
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
    ...(versionName && versionName.trim() ? { version: versionName.trim() } : {}),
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
        artifactName:
          typeof existingNsis.artifactName === 'string' && existingNsis.artifactName.trim()
            ? existingNsis.artifactName
            : `${winSlug}-v\${version}-\${arch}-setup.\${ext}`,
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
  hasCustomIcon: boolean,
  stripTitan = false,
  effectiveVersionName?: string,
  explicitAppId?: string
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
  const currentPkgVer = typeof pkg.version === 'string' ? pkg.version : '';
  pkg.version = normalizeApkVersionName(
    effectiveVersionName,
    normalizeApkVersionName(currentPkgVer, '1.0.0')
  );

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

  let existingDeps =
    typeof pkg.dependencies === 'object' && pkg.dependencies !== null
      ? { ...(pkg.dependencies as Record<string, unknown>) }
      : {};

  let existingDevDeps =
    typeof pkg.devDependencies === 'object' && pkg.devDependencies !== null
      ? { ...(pkg.devDependencies as Record<string, unknown>) }
      : {};

  if (stripTitan) {
    const depClean = stripTitanDependencies(existingDeps);
    const devClean = stripTitanDependencies(existingDevDeps);
    existingDeps = depClean.cleaned;
    existingDevDeps = devClean.cleaned;
    const totalRemoved = depClean.removedKeys.length + devClean.removedKeys.length;
    if (totalRemoved > 0) {
      notes.push(`limpieza de ${totalRemoved} dep(s) TITÁN`);
    }
  }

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
  } else {
    delete pkg.dependencies;
  }
  if (Object.keys(existingDevDeps).length > 0) {
    pkg.devDependencies = existingDevDeps;
  } else {
    delete pkg.devDependencies;
  }

  if (platforms.windows) {
    pkg = mergeElectronConfig(pkg, {
      appName: effectiveAppName,
      description: effectiveDescription,
      appId: explicitAppId,
      versionName: typeof pkg.version === 'string' ? pkg.version : effectiveVersionName,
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

interface WorkflowPatchFlags {
  gradleMemoryBoost?: boolean;
  useLegacyNpmPeerDeps?: boolean;
  hardenAndroidSdkJava?: boolean;
  appId?: string;
  versionName?: string;
  versionCode?: number;
}

function buildAndroidJobYaml(
  artifactPrefix: string,
  webDir: string,
  flags: WorkflowPatchFlags = {}
): string {
  const gradleBoost = flags.gradleMemoryBoost ?? true;
  const legacyNpm = flags.useLegacyNpmPeerDeps ?? true;
  const artifactSlug = sanitizeZipFileBase(artifactPrefix);
  const resolvedVersionName = normalizeApkVersionName(flags.versionName, '1.0.0');
  const resolvedBaseCode = normalizeApkVersionCode(flags.versionCode, 1);
  const gradleHeapLine = gradleBoost
    ? 'GRADLE_OPTS: "-Dorg.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8"'
    : 'GRADLE_OPTS: "-Dorg.gradle.jvmargs=-Xmx3072m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8"';
  const javaOptsLine = gradleBoost
    ? 'JAVA_OPTS: "-Xmx4096m -XX:MaxMetaspaceSize=1024m"'
    : 'JAVA_OPTS: "-Xmx3072m"';
  const npmInstallCmd = legacyNpm
    ? 'npm install --legacy-peer-deps'
    : 'npm install';
  const gradleWorkerFlag = gradleBoost ? ' --max-workers=2' : '';

  const resolvedAppId = (flags.appId || sanitizeAppId(artifactPrefix)).replace(/[^a-zA-Z0-9._-]/g, '');

  return `  build-android:
    name: Generar APK Celular
    runs-on: ubuntu-latest
    env:
      ${gradleHeapLine}
      ${javaOptsLine}
      NODE_OPTIONS: "--max-old-space-size=4096"
      RESOLVED_APP_ID: "${resolvedAppId}"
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
          ${npmInstallCmd}
          npm run build
          test -f "${webDir}/index.html"
          echo "=== Peso total de ${webDir}/ ==="
          du -sh "${webDir}"

      - name: Evaluar estrategia de firma Android (Secret o Caché)
        id: signing_env
        env:
          ANDROID_KEYSTORE_BASE64: \${{ secrets.ANDROID_KEYSTORE_BASE64 }}
        run: |
          if [ -n "$ANDROID_KEYSTORE_BASE64" ]; then
            echo "use_keystore_cache=false" >> "$GITHUB_OUTPUT"
          else
            echo "use_keystore_cache=true" >> "$GITHUB_OUTPUT"
          fi

      - name: Caché persistente de firma Android (respaldo si no hay Secret)
        if: steps.signing_env.outputs.use_keystore_cache == 'true'
        uses: actions/cache@v4
        with:
          path: |
            ~/.android/debug.keystore
            android/autobuilder-release.jks
            android/keystore.properties
          key: android-signing-v1-\${{ runner.os }}-${resolvedAppId}-\${{ github.run_id }}
          restore-keys: |
            android-signing-v1-\${{ runner.os }}-${resolvedAppId}-

      - name: Restaurar o inicializar firma persistente de actualización
        id: keystore
        env:
          ANDROID_KEYSTORE_BASE64: \${{ secrets.ANDROID_KEYSTORE_BASE64 }}
          ANDROID_KEYSTORE_PASSWORD: \${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          ANDROID_KEY_ALIAS: \${{ secrets.ANDROID_KEY_ALIAS }}
          ANDROID_KEY_PASSWORD: \${{ secrets.ANDROID_KEY_PASSWORD }}
        run: |
          if [ -n "$ANDROID_KEYSTORE_BASE64" ]; then
            printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 -d > android/autobuilder-release.jks
            echo "has_keystore=true" >> "$GITHUB_OUTPUT"
            echo "ANDROID_KEYSTORE_PATH=autobuilder-release.jks" >> "$GITHUB_ENV"
            echo "ANDROID_KEYSTORE_PASSWORD=$ANDROID_KEYSTORE_PASSWORD" >> "$GITHUB_ENV"
            echo "ANDROID_KEY_ALIAS=\${ANDROID_KEY_ALIAS:-autobuilder}" >> "$GITHUB_ENV"
            echo "ANDROID_KEY_PASSWORD=\${ANDROID_KEY_PASSWORD:-$ANDROID_KEYSTORE_PASSWORD}" >> "$GITHUB_ENV"
          elif [ -f android/autobuilder-release.jks ] && [ -f android/keystore.properties ]; then
            echo "has_keystore=true" >> "$GITHUB_OUTPUT"
            echo "ANDROID_KEYSTORE_PATH=autobuilder-release.jks" >> "$GITHUB_ENV"
          elif [ -f android/release.jks ]; then
            echo "has_keystore=true" >> "$GITHUB_OUTPUT"
            echo "ANDROID_KEYSTORE_PATH=release.jks" >> "$GITHUB_ENV"
          else
            mkdir -p android
            GEN_PASS=$(node -e "console.log(require('crypto').randomBytes(16).toString('hex'))")
            keytool -genkeypair -v -keystore android/autobuilder-release.jks -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 10000 -alias autobuilder -storepass "$GEN_PASS" -keypass "$GEN_PASS" -dname "CN=${artifactSlug}, O=AutoBuilder Studio, C=ES"
            printf "storeFile=autobuilder-release.jks\\nstorePassword=%s\\nkeyAlias=autobuilder\\nkeyPassword=%s\\n" "$GEN_PASS" "$GEN_PASS" > android/keystore.properties
            echo "has_keystore=true" >> "$GITHUB_OUTPUT"
            echo "ANDROID_KEYSTORE_PATH=autobuilder-release.jks" >> "$GITHUB_ENV"
          fi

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

      - name: Compilar APK único con Gradle (versión monótona y nombre único)
        id: apk_build
        run: |
          set -o pipefail
          java -version
          chmod +x android/gradlew
          mkdir -p build-logs dist-apk
          RAW_VNAME=$(printf '%s' "${resolvedVersionName}" | sed 's/^[vV]*//' | tr -cd 'a-zA-Z0-9._-')
          if [ -z "$RAW_VNAME" ] || [ "$RAW_VNAME" = "0" ] || [ "$RAW_VNAME" = "0.0" ] || [ "$RAW_VNAME" = "0.0.0" ] || [ "$RAW_VNAME" = "null" ] || [ "$RAW_VNAME" = "undefined" ]; then
            EFFECTIVE_VNAME="1.0.0"
          else
            EFFECTIVE_VNAME="$RAW_VNAME"
          fi
          BASE_CODE=$(printf '%s' "${resolvedBaseCode}" | tr -cd '0-9')
          [ -n "$BASE_CODE" ] || BASE_CODE=1
          [ "$BASE_CODE" -ge 1 ] || BASE_CODE=1
          RUN_NUM=$(printf '%s' "\${GITHUB_RUN_NUMBER:-1}" | tr -cd '0-9')
          [ -n "$RUN_NUM" ] || RUN_NUM=1
          [ "$RUN_NUM" -ge 1 ] || RUN_NUM=1
          EFFECTIVE_CODE=$(( BASE_CODE > RUN_NUM ? BASE_CODE : RUN_NUM ))
          GRADLE_TASK="assembleDebug"
          BUILD_VARIANT="debug"
          if [ "\${{ steps.keystore.outputs.has_keystore }}" = "true" ] && [ -f android/autobuilder-release.jks -o -f android/release.jks ]; then
            GRADLE_TASK="assembleRelease"
            BUILD_VARIANT="release"
          fi
          cd android
          ./gradlew "$GRADLE_TASK" --no-daemon${gradleWorkerFlag} --stacktrace -Dorg.gradle.java.home="$JAVA_HOME" -PappVersionCode="$EFFECTIVE_CODE" -PappVersionName="$EFFECTIVE_VNAME" 2>&1 | tee ../build-logs/gradle-android.log
          cd ..
          BUILT_APK=$(find android/app/build/outputs/apk/"$BUILD_VARIANT" -maxdepth 2 -type f -name "*.apk" ! -name "*unsigned*" | head -n 1 || true)
          if [ -z "$BUILT_APK" ]; then
            BUILT_APK=$(find android/app/build/outputs/apk -type f -name "*.apk" | head -n 1 || true)
          fi
          test -n "$BUILT_APK"
          FINAL_APK_NAME="${artifactSlug}-v\${EFFECTIVE_VNAME}-b\${EFFECTIVE_CODE}-\${BUILD_VARIANT}.apk"
          cp -f "$BUILT_APK" "dist-apk/$FINAL_APK_NAME"
          ls -lh "dist-apk/$FINAL_APK_NAME"
          echo "apk_path=dist-apk/$FINAL_APK_NAME" >> "$GITHUB_OUTPUT"
          echo "artifact_name=${artifactPrefix}-v\${EFFECTIVE_VNAME}-b\${EFFECTIVE_CODE}-\${BUILD_VARIANT}-APK" >> "$GITHUB_OUTPUT"

      - name: Subir APK único listo para descargar
        if: success()
        uses: actions/upload-artifact@v4
        with:
          name: \${{ steps.apk_build.outputs.artifact_name }}
          path: dist-apk/*.apk
          if-no-files-found: error

      - name: Subir logs de diagnóstico en caso de fallo
        if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: ${artifactPrefix}-Android-Logs
          path: build-logs/*.log
          if-no-files-found: ignore`;
}

function buildWindowsJobYaml(
  artifactPrefix: string,
  webDir: string,
  flags: WorkflowPatchFlags = {}
): string {
  const legacyNpm = flags.useLegacyNpmPeerDeps ?? true;
  const npmInstallCmd = legacyNpm
    ? 'npm install --legacy-peer-deps'
    : 'npm install';

  return `  build-windows:
    name: Generar Instalador PC (.exe)
    runs-on: windows-latest
    env:
      NODE_OPTIONS: "--max-old-space-size=4096"
      npm_config_legacy_peer_deps: "true"
      ELECTRON_BUILDER_ALLOW_UNRESOLVED_DEPENDENCIES: "true"
    steps:
      - name: Descargar código de la rama compilada
        uses: actions/checkout@v4

      - name: Configurar Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Instalar dependencias y preparar web/assets completos
        run: |
          ${npmInstallCmd}
          npm run build
          if (!(Test-Path "${webDir}/index.html")) { throw "Falta ${webDir}/index.html" }
          Get-ChildItem -Recurse -File "${webDir}" | Measure-Object -Property Length -Sum | Select-Object Count, @{N="MB";E={[math]::Round($_.Sum/1MB,2)}}

      - name: Validar scripts de arranque Electron y empaquetar instalador (.exe)
        run: |
          if (!(Test-Path "electron/main.js")) { throw "Falta electron/main.js" }
          node --check electron/main.js
          if (Test-Path "electron/preload.js") { node --check electron/preload.js }
          if (-not $env:CSC_LINK) { $env:CSC_IDENTITY_AUTO_DISCOVERY = "false" }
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
  effectiveAppName: string,
  flags: WorkflowPatchFlags = {}
): string {
  const artifactPrefix = sanitizeArtifactPrefix(effectiveAppName);
  const webDir = analysis.viteOutDir || 'dist';
  const jobs: string[] = [];

  if (platforms.android) {
    jobs.push(buildAndroidJobYaml(artifactPrefix, webDir, flags));
  }

  if (platforms.windows) {
    jobs.push(buildWindowsJobYaml(artifactPrefix, webDir, flags));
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
  effectiveAppName: string,
  flags: WorkflowPatchFlags = {}
): string {
  const artifactPrefix = sanitizeArtifactPrefix(effectiveAppName);
  const webDir = analysis.viteOutDir || 'dist';
  return `name: Compilar APK Android (${artifactPrefix})

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
${buildAndroidJobYaml(artifactPrefix, webDir, flags)}
`;
}

function buildStandaloneExeWorkflowYml(
  analysis: ProjectAnalysis,
  effectiveAppName: string,
  flags: WorkflowPatchFlags = {}
): string {
  const artifactPrefix = sanitizeArtifactPrefix(effectiveAppName);
  const webDir = analysis.viteOutDir || 'dist';
  return `name: Compilar Instalador Windows EXE (${artifactPrefix})

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
${buildWindowsJobYaml(artifactPrefix, webDir, flags)}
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
    lower === 'android/gradle.properties' ||
    lower === '.npmrc' ||
    lower === 'android/app/src/main/androidmanifest.xml' ||
    lower === 'android/app/src/main/res/values/strings.xml' ||
    lower === 'electron/main.js' ||
    lower === 'electron/main.cjs' ||
    lower === 'electron/preload.js'
  );
}

function patchGradlePropertiesContent(
  existingRaw: string | null,
  gradleMemoryBoost: boolean
): { content: string; changed: boolean } {
  let content = existingRaw ?? '';
  const jvmArgsLine = gradleMemoryBoost
    ? 'org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8'
    : 'org.gradle.jvmargs=-Xmx3072m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8';

  if (/org\.gradle\.jvmargs=/.test(content)) {
    content = content.replace(/org\.gradle\.jvmargs=.*/, jvmArgsLine);
  } else {
    content = `${content.trimEnd()}\n${jvmArgsLine}\n`.replace(/^\n+/, '');
  }

  if (/org\.gradle\.daemon=/.test(content)) {
    content = content.replace(/org\.gradle\.daemon=.*/, 'org.gradle.daemon=false');
  } else {
    content += 'org.gradle.daemon=false\n';
  }

  if (gradleMemoryBoost) {
    if (/org\.gradle\.workers\.max=/.test(content)) {
      content = content.replace(/org\.gradle\.workers\.max=.*/, 'org.gradle.workers.max=2');
    } else {
      content += 'org.gradle.workers.max=2\n';
    }
    if (/org\.gradle\.parallel=/.test(content)) {
      content = content.replace(/org\.gradle\.parallel=.*/, 'org.gradle.parallel=false');
    } else {
      content += 'org.gradle.parallel=false\n';
    }
    if (/kotlin\.daemon\.jvm\\.options=/.test(content)) {
      content = content.replace(
        /kotlin\.daemon\.jvm\.options=.*/,
        'kotlin.daemon.jvm.options=-Xmx2048m'
      );
    } else {
      content += 'kotlin.daemon.jvm.options=-Xmx2048m\n';
    }
  }

  return {
    content,
    changed: content !== (existingRaw ?? ''),
  };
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
  const effectiveArtifactSlug = sanitizeZipFileBase(effectiveAppName);
  const explicitAppIdRaw = (options.identity?.appId ?? analysis.existingAppId ?? '').trim();
  const effectiveAppId = isValidCapacitorAppId(explicitAppIdRaw)
    ? explicitAppIdRaw
    : sanitizeAppId(effectiveAppName);
  const effectiveVersionName = normalizeApkVersionName(
    options.identity?.versionName,
    normalizeApkVersionName(analysis.projectVersion, '1.0.0')
  );
  const effectiveVersionCode = normalizeApkVersionCode(
    options.identity?.versionCode,
    normalizeApkVersionCode(analysis.existingVersionCode, 1)
  );
  const effectiveIconBgHex = options.identity?.iconBgHex || '#FFFFFF';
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

  const preventiveForceRelativeBase = options.forceRelativeBase ?? true;
  const preventiveGradleMemoryBoost = options.gradleMemoryBoost ?? true;
  const preventiveLegacyNpmPeerDeps = options.useLegacyNpmPeerDeps ?? true;
  const hardenAndroidSdkJava = options.hardenAndroidSdkJava ?? false;
  const approvedMultiplayerConfig =
    options.multiplayerConfig?.enabled && options.multiplayerConfig.approvedForBuild
      ? options.multiplayerConfig
      : null;
  const strictNetworkPlan = approvedMultiplayerConfig
    ? computeMultiplayerPatchPlan(analysis, approvedMultiplayerConfig)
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
    let normalizedRelChanged = false;
    let networkGuardHtmlChanged = false;

    if (staticIndexPath === htmlPath || preventiveForceRelativeBase) {
      const normalized = normalizeStaticIndexHtmlRelativePaths(nextHtml);
      nextHtml = normalized.content;
      htmlChanged = normalized.changed;
      normalizedRelChanged = normalized.changed;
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

    if (
      approvedMultiplayerConfig &&
      strictNetworkPlan &&
      strictNetworkPlan.needsHtmlScriptTag
    ) {
      const guardedHtml = injectNetworkGuardIntoHtml(nextHtml, {
        includeGuard: strictNetworkPlan.needsNetworkGuard,
        includeManager: strictNetworkPlan.needsManagerModule,
      });
      nextHtml = guardedHtml.content;
      htmlChanged = htmlChanged || guardedHtml.changed;
      networkGuardHtmlChanged = guardedHtml.changed;
    }

    if (htmlChanged) {
      fileMap.set(htmlPath, encoder.encode(nextHtml));
      if (
        appNameOverridden ||
        descriptionOverridden ||
        hasCustomIcon ||
        normalizedRelChanged ||
        networkGuardHtmlChanged
      ) {
        generatedFiles.push({
          path: htmlPath,
          action: 'updated',
          description: `Normalizadas rutas relativas "./"${appNameOverridden || descriptionOverridden || hasCustomIcon ? ', título, meta descripción/ícono' : ''}${networkGuardHtmlChanged ? ' + enlace automático de red/Salas Activas' : ''} en ${htmlPath}.`,
          language: 'xml',
          content: nextHtml,
        });
      }
    }
  }

  // Inject ONLY strictly needed multiplayer/network files (respecting existing ready modules)
  if (approvedMultiplayerConfig && strictNetworkPlan) {
    if (strictNetworkPlan.needsConfigJson) {
      const networkConfigJson = buildMultiplayerNetworkConfigJson(approvedMultiplayerConfig);
      const configBytes = encoder.encode(networkConfigJson);
      fileMap.set('public/autobuilder-network.json', configBytes);
      if (analysis.projectKind === 'prebuilt-dist') {
        fileMap.set(`${webDir}/autobuilder-network.json`, configBytes);
      } else if (analysis.projectKind === 'static-html') {
        fileMap.set('autobuilder-network.json', configBytes);
      }
      generatedFiles.push({
        path: 'public/autobuilder-network.json',
        action: 'created',
        description: `Configuración aprobada (${approvedMultiplayerConfig.selectedMode}) sin TITÁN con respaldo obligatorio a Un Jugador (Local).`,
        language: 'json',
        content: networkConfigJson,
      });
    }

    if (strictNetworkPlan.needsNetworkGuard) {
      const networkGuardJs = buildMultiplayerNetworkGuardJs(approvedMultiplayerConfig);
      const guardBytes = encoder.encode(networkGuardJs);
      fileMap.set('public/autobuilder-network-guard.js', guardBytes);
      if (analysis.projectKind === 'prebuilt-dist') {
        fileMap.set(`${webDir}/autobuilder-network-guard.js`, guardBytes);
      } else if (analysis.projectKind === 'static-html') {
        fileMap.set('autobuilder-network-guard.js', guardBytes);
      }
      generatedFiles.push({
        path: 'public/autobuilder-network-guard.js',
        action: analysis.networkScan?.hasExistingNetworkGuard ? 'updated' : 'created',
        description:
          'Guardia cliente anti-HTML/JSON.parse() con timeout de 4.5s y respaldo automático limpio a Un Jugador (Local).',
        language: 'javascript',
        content: networkGuardJs,
      });
    }

    if (strictNetworkPlan.needsManagerModule) {
      const managerJs = buildMultiplayerManagerJs(approvedMultiplayerConfig);
      const managerBytes = encoder.encode(managerJs);
      fileMap.set('public/autobuilder-multiplayer-manager.js', managerBytes);
      if (analysis.projectKind === 'prebuilt-dist') {
        fileMap.set(`${webDir}/autobuilder-multiplayer-manager.js`, managerBytes);
      } else if (analysis.projectKind === 'static-html') {
        fileMap.set('autobuilder-multiplayer-manager.js', managerBytes);
      }
      generatedFiles.push({
        path: 'public/autobuilder-multiplayer-manager.js',
        action: 'created',
        description:
          'Gestor multijugador coordinado (WebSocket + WebRTC/PeerJS + HTTP JSON validado + Un Jugador Local) conectado automáticamente a Salas Activas.',
        language: 'javascript',
        content: managerJs,
      });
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
    hasCustomIcon,
    Boolean(strictNetworkPlan?.needsTitanCleanup),
    effectiveVersionName,
    effectiveAppId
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
      appNameOverridden,
      effectiveAppId
    );
    fileMap.set(capJsonPath, encoder.encode(capJsonResult.content));
    generatedFiles.push({
      path: capJsonPath,
      action: capJsonResult.action,
      description: capJsonResult.description,
      language: 'json',
      content: capJsonResult.content,
    });

    const versionPropsPath = 'android/version.properties';
    const versionPropsContent = [
      `appId=${effectiveAppId}`,
      `appName=${effectiveAppName.replace(/[\r\n]/g, ' ')}`,
      `artifactSlug=${effectiveArtifactSlug}`,
      `versionCode=${effectiveVersionCode}`,
      `versionName=${effectiveVersionName}`,
      '',
    ].join('\n');
    fileMap.set(versionPropsPath, encoder.encode(versionPropsContent));
    generatedFiles.push({
      path: versionPropsPath,
      action: fileMap.has(versionPropsPath) ? 'updated' : 'created',
      description: `Identidad fija (${effectiveAppId}), slug (${effectiveArtifactSlug}) y versión v${effectiveVersionName} (build ${effectiveVersionCode}) para actualizaciones limpias.`,
      language: 'json',
      content: versionPropsContent,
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
      hasCustomIcon,
      preventiveGradleMemoryBoost,
      hardenAndroidSdkJava,
      effectiveAppId,
      effectiveVersionCode,
      effectiveVersionName,
      effectiveArtifactSlug,
      effectiveIconBgHex
    );
    fileMap.set(configureAndroidPath, encoder.encode(configureAndroidContent));
    generatedFiles.push({
      path: configureAndroidPath,
      action: 'created',
      description: `Configura AndroidManifest, appId (${effectiveAppId}), v${effectiveVersionName} (b${effectiveVersionCode}), APK único (${effectiveArtifactSlug}-*.apk), íconos con safe zone${preventiveGradleMemoryBoost ? ' y memoria Gradle 4 GB' : ''}.`,
      language: 'javascript',
      content: configureAndroidContent,
    });

    if (customIcon512) {
      fileMap.set('scripts/app-icon.png', customIcon512);
    }

    if (customMipmaps) {
      for (const [mipmapPath, pngBytes] of Object.entries(customMipmaps)) {
        const legacyMatch = mipmapPath.match(/res\/(mipmap-[a-z]+)\/ic_launcher\.png$/);
        if (legacyMatch) {
          fileMap.set(`scripts/android-icons/${legacyMatch[1]}.png`, pngBytes);
        }
        const roundMatch = mipmapPath.match(/res\/(mipmap-[a-z]+)\/ic_launcher_round\.png$/);
        if (roundMatch) {
          fileMap.set(`scripts/android-icons/${roundMatch[1]}-round.png`, pngBytes);
        }
        const fgMatch = mipmapPath.match(/res\/(mipmap-[a-z]+)\/ic_launcher_foreground\.png$/);
        if (fgMatch) {
          fileMap.set(`scripts/android-icons/${fgMatch[1]}-foreground.png`, pngBytes);
        }
        if (analysis.hasAndroidFolder) {
          fileMap.set(mipmapPath, pngBytes);
        }
      }
      if (analysis.hasAndroidFolder) {
        const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`;
        fileMap.set('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml', encoder.encode(adaptiveXml));
        fileMap.set('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml', encoder.encode(adaptiveXml));
        fileMap.set(
          'android/app/src/main/res/values/ic_launcher_background.xml',
          encoder.encode(`<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${effectiveIconBgHex}</color>\n</resources>\n`)
        );
      }
      generatedFiles.push({
        path: 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
        action: analysis.hasAndroidFolder ? 'updated' : 'created',
        description:
          `Íconos Android sin recortes (legacy + adaptive foreground safe zone 62% + fondo ${effectiveIconBgHex}) en 5 densidades.`,
        language: 'json',
        content: `[5 densidades Android · ${Object.keys(customMipmaps).length} PNGs listos con safe zone para APK]`,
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
            'Configurado hardwareAccelerated, largeHeap, requestLegacyExternalStorage, FileProvider, permisos de almacenamiento/instalación y orientación.',
          language: 'xml',
          content: manifestPatched.content,
        });
      }
    }

    const filePathsXmlPath = 'android/app/src/main/res/xml/file_paths.xml';
    if (analysis.hasAndroidFolder || fileMap.has(manifestPath)) {
      const existedFilePaths = fileMap.has(filePathsXmlPath);
      fileMap.set(filePathsXmlPath, encoder.encode(ANDROID_FILE_PATHS_XML));
      generatedFiles.push({
        path: filePathsXmlPath,
        action: existedFilePaths ? 'updated' : 'created',
        description:
          'Rutas FileProvider (Descargas públicas, archivos externos, internos y caché) para exportar e instalar APK sin FileUriExposedException.',
        language: 'xml',
        content: ANDROID_FILE_PATHS_XML,
      });
    }

    const appGradlePath = 'android/app/build.gradle';
    if (fileMap.has(appGradlePath)) {
      const appGradleRaw = decoder.decode(fileMap.get(appGradlePath)!);
      const appGradlePatched = patchAndroidAppGradle(appGradleRaw, {
        appId: effectiveAppId,
        versionCode: effectiveVersionCode,
        versionName: effectiveVersionName,
        artifactSlug: effectiveArtifactSlug,
      });
      if (appGradlePatched.changed) {
        fileMap.set(appGradlePath, encoder.encode(appGradlePatched.content));
        generatedFiles.push({
          path: appGradlePath,
          action: 'updated',
          description:
            `Configurado applicationId (${effectiveAppId}), v${effectiveVersionName} (b${effectiveVersionCode}), APK único (${effectiveArtifactSlug}-*.apk) y noCompress.`,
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

    const gradlePropsPath = 'android/gradle.properties';
    if (analysis.hasAndroidFolder || fileMap.has(gradlePropsPath)) {
      const existingPropsRaw = fileMap.has(gradlePropsPath)
        ? decoder.decode(fileMap.get(gradlePropsPath)!)
        : null;
      const propsPatched = patchGradlePropertiesContent(
        existingPropsRaw,
        preventiveGradleMemoryBoost
      );
      if (propsPatched.changed || !existingPropsRaw) {
        fileMap.set(gradlePropsPath, encoder.encode(propsPatched.content));
        generatedFiles.push({
          path: gradlePropsPath,
          action: existingPropsRaw ? 'updated' : 'created',
          description: preventiveGradleMemoryBoost
            ? 'Blindaje preventivo de memoria Gradle: -Xmx4096m, MaxMetaspaceSize=1024m, workers=2 y daemon=false.'
            : 'Configurado heap Gradle (-Xmx3072m) y org.gradle.daemon=false para estabilidad en CI.',
          language: 'groovy',
          content: propsPatched.content,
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
      hasCustomIcon,
      platforms.windowsTarget
    );
    fileMap.set(electronPath, encoder.encode(electronContent));
    generatedFiles.push({
      path: electronPath,
      action: analysis.hasElectronMain ? 'updated' : 'created',
      description:
        platforms.windowsTarget === 'win7'
          ? `Proceso principal de Electron ("${effectiveAppName}", puente Node HTTPS anti-TLS Win7, lanzador Supermium/r3dfox y switches de certificados raíz vencidos) cargando ${webDir}/index.html localmente.`
          : `Proceso principal de Electron ("${effectiveAppName}", 1280×720, F11 pantalla completa, puente Node HTTPS) cargando ${webDir}/index.html localmente.`,
      language: 'javascript',
      content: electronContent,
    });
  }

  if (preventiveLegacyNpmPeerDeps) {
    const npmrcPath = '.npmrc';
    const existingNpmrc = fileMap.has(npmrcPath)
      ? decoder.decode(fileMap.get(npmrcPath)!)
      : '';
    const nextNpmrc = existingNpmrc.includes('legacy-peer-deps')
      ? existingNpmrc
      : `${existingNpmrc.trimEnd()}${existingNpmrc.trim() ? '\n' : ''}legacy-peer-deps=true\n`;
    fileMap.set(npmrcPath, encoder.encode(nextNpmrc));
    generatedFiles.push({
      path: npmrcPath,
      action: existingNpmrc ? 'updated' : 'created',
      description:
        'Blindaje preventivo: legacy-peer-deps=true para evitar fallos ERESOLVE en el Paso 7.',
      language: 'json',
      content: nextNpmrc,
    });
  }

  const workflowFlags: WorkflowPatchFlags = {
    gradleMemoryBoost: preventiveGradleMemoryBoost,
    useLegacyNpmPeerDeps: preventiveLegacyNpmPeerDeps,
    hardenAndroidSdkJava,
    appId: effectiveAppId,
    versionName: effectiveVersionName,
    versionCode: effectiveVersionCode,
  };

  const workflowPath = '.github/workflows/build-release.yml';
  const workflowContent = buildGithubWorkflowYml(
    platforms,
    analysis,
    effectiveAppName,
    workflowFlags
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
      effectiveAppName,
      workflowFlags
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
      effectiveAppName,
      workflowFlags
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

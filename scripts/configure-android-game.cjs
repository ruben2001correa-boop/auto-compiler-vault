const fs = require('fs');
const path = require('path');

const logDir = path.resolve(process.cwd(), 'build-logs');
const logFile = path.join(logDir, 'configure-android-game.log');

function recordFatalError(label, err) {
  try {
    fs.mkdirSync(logDir, { recursive: true });
    const details = err && err.stack ? err.stack : String(err);
    const entry = `[${new Date().toISOString()}] ${label}\n${details}\n\n`;
    fs.appendFileSync(logFile, entry, 'utf8');
    console.error(entry);
  } catch (_) {
    console.error(label, err);
  }
}

process.on('uncaughtException', (err) => {
  recordFatalError('uncaughtException', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  recordFatalError('unhandledRejection', reason);
  process.exit(1);
});

const ORIENTATION = "unspecified";
const FULLSCREEN = false;
const APP_NAME = "Ruta Cobro";
const HAS_CUSTOM_ICON = true;
const GRADLE_MEMORY_BOOST = true;
const HARDEN_ANDROID_SDK_JAVA = false;
const TARGET_APP_ID = "com.autobuilder.rutacobro";
const BASE_VERSION_CODE = Math.max(1, Number(77) || 1);
const CI_RUN_NUMBER = Number(process.env.GITHUB_RUN_NUMBER || 0) || 0;
const EFFECTIVE_VERSION_CODE = Math.max(1, BASE_VERSION_CODE, CI_RUN_NUMBER);
const RAW_SCRIPT_VNAME = String("1.0.0" || '').trim().replace(/^v+/i, '').replace(/[^a-zA-Z0-9._-]/g, '');
const EFFECTIVE_VERSION_NAME = (!RAW_SCRIPT_VNAME || /^0+(\.0+)*$/.test(RAW_SCRIPT_VNAME) || /^(null|undefined|nan)$/i.test(RAW_SCRIPT_VNAME)) ? '1.0.0' : RAW_SCRIPT_VNAME;
const ARTIFACT_SLUG = "ruta-cobro";
const ICON_BG_HEX = "#D61B1C";

function escapeXmlValue(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, "\\'");
}

function patchManifest() {
  const manifestPath = path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) return;
  let xml = fs.readFileSync(manifestPath, 'utf8');

  if (!/android:hardwareAccelerated=/.test(xml)) {
    xml = xml.replace(/<application\b/, '<application android:hardwareAccelerated="true"');
  }
  if (!/android:largeHeap=/.test(xml)) {
    xml = xml.replace(/<application\b/, '<application android:largeHeap="true"');
  }
  if (!/android:requestLegacyExternalStorage=/.test(xml)) {
    xml = xml.replace(/<application\b/, '<application android:requestLegacyExternalStorage="true"');
  }
  if (FULLSCREEN && !/android:theme=/.test(xml)) {
    xml = xml.replace(/<application\b/, '<application android:theme="@style/AppTheme.NoActionBar"');
  }

  if (!xml.includes('androidx.core.content.FileProvider') && xml.includes('</application>')) {
    const providerBlock = [
      '        <provider',
      '            android:name="androidx.core.content.FileProvider"',
      '            android:authorities="${applicationId}.fileprovider"',
      '            android:exported="false"',
      '            android:grantUriPermissions="true">',
      '            <meta-data',
      '                android:name="android.support.FILE_PROVIDER_PATHS"',
      '                android:resource="@xml/file_paths" />',
      '        </provider>',
    ].join('\n');
    xml = xml.replace('</application>', providerBlock + '\n    </application>');
  }

  if (ORIENTATION !== 'unspecified') {
    if (/android:screenOrientation=["'][^"']*["']/.test(xml)) {
      xml = xml.replace(
        /android:screenOrientation=["'][^"']*["']/,
        'android:screenOrientation="' + ORIENTATION + '"'
      );
    } else {
      xml = xml.replace(
        /<activity\b/,
        '<activity\n            android:screenOrientation="' + ORIENTATION + '"'
      );
    }
  }

  const requiredPerms = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />',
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
    xml = xml.replace('</manifest>', '    ' + missing.join('\n    ') + '\n</manifest>');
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
  ].join('\n');
  fs.writeFileSync(filePathsXmlPath, filePathsContent, 'utf8');
  console.log('[AutoBuilder] AndroidManifest.xml y FileProvider configurados (orientación=' + ORIENTATION + ', fullscreen=' + FULLSCREEN + ')');
}

function patchAppGradle() {
  const groovyGradlePath = path.resolve(process.cwd(), 'android/app/build.gradle');
  const ktsGradlePath = path.resolve(process.cwd(), 'android/app/build.gradle.kts');
  const isKts = !fs.existsSync(groovyGradlePath) && fs.existsSync(ktsGradlePath);
  const gradlePath = isKts ? ktsGradlePath : groovyGradlePath;
  if (!fs.existsSync(gradlePath)) return;

  let content = fs.readFileSync(gradlePath, 'utf8');
  const noCompressLine = "noCompress 'mp3', 'ogg', 'wav', 'm4a', 'aac', 'flac', 'mp4', 'webm', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'json', 'wasm', 'bin', 'data', 'pck', 'glb', 'gltf', 'atlas', 'tmx', 'ttf', 'otf', 'woff', 'woff2'";

  if (isKts) {
    if (TARGET_APP_ID) {
      content = content.replace(/(\bapplicationId\s*=\s*)["'][^"']*["']/, '$1"' + TARGET_APP_ID + '"');
      content = content.replace(/(\bnamespace\s*=\s*)["'][^"']*["']/, '$1"' + TARGET_APP_ID + '"');
    }
    content = content.replace(/\bversionCode\s*=\s*\d+/, 'versionCode = ' + EFFECTIVE_VERSION_CODE);
    content = content.replace(/(\bversionName\s*=\s*)["'][^"']*["']/, '$1"' + EFFECTIVE_VERSION_NAME + '"');
    fs.writeFileSync(gradlePath, content, 'utf8');
    console.log('[AutoBuilder] android/app/build.gradle.kts actualizado (appId=' + TARGET_APP_ID + ', v' + EFFECTIVE_VERSION_NAME + ' b' + EFFECTIVE_VERSION_CODE + ')');
    return;
  }

  if (TARGET_APP_ID) {
    if (/\bapplicationId\s+["'][^"']*["']/.test(content)) {
      content = content.replace(/(\bapplicationId\s+)["'][^"']*["']/, '$1"' + TARGET_APP_ID + '"');
    }
    if (/\bnamespace\s+["'][^"']*["']/.test(content)) {
      content = content.replace(/(\bnamespace\s+)["'][^"']*["']/, '$1"' + TARGET_APP_ID + '"');
    }
  }

  if (/\bversionCode\s+\d+/.test(content)) {
    content = content.replace(/\bversionCode\s+\d+/, 'versionCode ' + EFFECTIVE_VERSION_CODE);
  }
  if (/\bversionName\s+["'][^"']*["']/.test(content)) {
    content = content.replace(/(\bversionName\s+)["'][^"']*["']/, '$1"' + EFFECTIVE_VERSION_NAME + '"');
  }

  if (!content.includes('noCompress')) {
    if (/aaptOptions\s*\{/.test(content)) {
      content = content.replace(/aaptOptions\s*\{/, 'aaptOptions {\n            ' + noCompressLine);
    } else if (/defaultConfig\s*\{/.test(content)) {
      content = content.replace(
        /defaultConfig\s*\{/,
        'defaultConfig {\n        aaptOptions {\n            ' + noCompressLine + "\n            ignoreAssetsPattern '!.svn:!.git:!.ds_store:!*.scc:.*:!CVS:!thumbs.db:!picasa.ini:!*~'\n        }"
      );
    }
  }

  if (!content.includes('AutoBuilder APK Versioning & Signing')) {
    const signingBlock = "\n// AutoBuilder APK Versioning & Signing\nandroid {\n" +
      "    def ksPropsFile = file('../keystore.properties')\n" +
      "    def ksProps = new Properties()\n" +
      "    if (ksPropsFile.exists()) { ksPropsFile.withInputStream { ksProps.load(it) } }\n" +
      "    def envKsPath = System.getenv('ANDROID_KEYSTORE_PATH') ?: ksProps.getProperty('storeFile', '')\n" +
      "    if (!envKsPath && file('../autobuilder-release.jks').exists()) { envKsPath = 'autobuilder-release.jks' }\n" +
      "    def ksFile = envKsPath ? file(envKsPath.startsWith('/') ? envKsPath : '../' + envKsPath) : null\n" +
      "    if (ksFile != null && ksFile.exists()) {\n" +
      "        signingConfigs {\n" +
      "            release {\n" +
      "                storeFile ksFile\n" +
      "                storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD') ?: ksProps.getProperty('storePassword', '')\n" +
      "                keyAlias System.getenv('ANDROID_KEY_ALIAS') ?: ksProps.getProperty('keyAlias', 'autobuilder')\n" +
      "                keyPassword System.getenv('ANDROID_KEY_PASSWORD') ?: ksProps.getProperty('keyPassword', '')\n" +
      "            }\n" +
      "        }\n" +
      "        buildTypes.release.signingConfig signingConfigs.release\n" +
      "    }\n" +
      "    applicationVariants.all { variant ->\n" +
      "        variant.outputs.all { output ->\n" +
      "            try {\n" +
      "                output.outputFileName = \"" + ARTIFACT_SLUG + "-v${variant.versionName}-b${variant.versionCode}-${variant.buildType.name}.apk\"\n" +
      "            } catch (Throwable ignored) {}\n" +
      "        }\n" +
      "    }\n" +
      "}\n";
    content = content.trimEnd() + '\n' + signingBlock;
  }

  fs.writeFileSync(gradlePath, content, 'utf8');
  console.log('[AutoBuilder] android/app/build.gradle actualizado (appId=' + TARGET_APP_ID + ', v' + EFFECTIVE_VERSION_NAME + ' b' + EFFECTIVE_VERSION_CODE + ', slug=' + ARTIFACT_SLUG + ')');
}

function patchRootGradle() {
  const rootGradlePath = path.resolve(process.cwd(), 'android/build.gradle');
  if (!fs.existsSync(rootGradlePath)) return;
  let content = fs.readFileSync(rootGradlePath, 'utf8');
  if (!content.includes('AutoBuilder Kotlin Fix')) {
    content = content.trimEnd() + "\n\n// AutoBuilder Kotlin Fix\nallprojects {\n    configurations.all {\n        exclude group: 'org.jetbrains.kotlin', module: 'kotlin-stdlib-jdk7'\n        exclude group: 'org.jetbrains.kotlin', module: 'kotlin-stdlib-jdk8'\n        resolutionStrategy {\n            force 'org.jetbrains.kotlin:kotlin-stdlib:1.8.22'\n            force 'org.jetbrains.kotlin:kotlin-stdlib-common:1.8.22'\n        }\n    }\n}\n";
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
  if (/org\.gradle\.jvmargs=/.test(content)) {
    content = content.replace(/org\.gradle\.jvmargs=.*/, jvmArgsLine);
  } else {
    content += '\n' + jvmArgsLine + '\n';
  }
  if (/org\.gradle\.daemon=/.test(content)) {
    content = content.replace(/org\.gradle\.daemon=.*/, 'org.gradle.daemon=false');
  } else {
    content += 'org.gradle.daemon=false\n';
  }
  if (GRADLE_MEMORY_BOOST) {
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
    if (/kotlin\.daemon\.jvm\.options=/.test(content)) {
      content = content.replace(/kotlin\.daemon\.jvm\.options=.*/, 'kotlin.daemon.jvm.options=-Xmx2048m');
    } else {
      content += 'kotlin.daemon.jvm.options=-Xmx2048m\n';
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

  if (/JavaVersion\.VERSION_1_[0-8]/.test(content)) {
    content = content.replace(/JavaVersion\.VERSION_1_[0-8]/g, 'JavaVersion.VERSION_21');
    changed = true;
  }
  if (/JavaVersion\.VERSION_11/.test(content)) {
    content = content.replace(/JavaVersion\.VERSION_11/g, 'JavaVersion.VERSION_21');
    changed = true;
  }
  if (/JavaVersion\.VERSION_17/.test(content)) {
    content = content.replace(/JavaVersion\.VERSION_17/g, 'JavaVersion.VERSION_21');
    changed = true;
  }
  if (/jvmTarget\s*=\s*['"](?:1\.8|11|17)['"]/.test(content)) {
    content = content.replace(/jvmTarget\s*=\s*['"](?:1\.8|11|17)['"]/g, "jvmTarget = '21'");
    changed = true;
  }
  if (!/compileOptions\s*\{/.test(content) && /android\s*\{/.test(content)) {
    content = content.replace(
      /android\s*\{/,
      'android {\n    compileOptions {\n        sourceCompatibility JavaVersion.VERSION_21\n        targetCompatibility JavaVersion.VERSION_21\n    }'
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

  if (/<string\s+name="app_name">[^<]*<\/string>/.test(xml)) {
    xml = xml.replace(
      /(<string\s+name="app_name">)[^<]*(<\/string>)/,
      '$1' + escaped + '$2'
    );
    changed = true;
  }
  if (/<string\s+name="title_activity_main">[^<]*<\/string>/.test(xml)) {
    xml = xml.replace(
      /(<string\s+name="title_activity_main">)[^<]*(<\/string>)/,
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
  const adaptiveXml = '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
    '    <background android:drawable="@color/ic_launcher_background"/>\n' +
    '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n' +
    '</adaptive-icon>\n';
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">' + ICON_BG_HEX + '</color>\n</resources>\n',
    'utf8'
  );

  if (copied > 0) {
    console.log('[AutoBuilder] Íconos Android (legacy + adaptive safe zone) actualizados (' + copied + ' archivos mipmap)');
  }
}

function cleanupWorkspaceArtifacts() {
  const staleDirs = [
    path.resolve(process.cwd(), '.aistudio'),
    path.resolve(process.cwd(), '.gradle'),
    path.resolve(process.cwd(), 'android/.gradle'),
    path.resolve(process.cwd(), 'android/build'),
    path.resolve(process.cwd(), 'android/app/build'),
    path.resolve(process.cwd(), 'android/.cxx'),
    path.resolve(process.cwd(), 'android/app/src/main/assets/public/.aistudio'),
    path.resolve(process.cwd(), 'android/app/src/main/assets/public/.gradle'),
  ];
  if (
    fs.existsSync(path.resolve(process.cwd(), 'app/build.gradle')) ||
    fs.existsSync(path.resolve(process.cwd(), 'app/build.gradle.kts'))
  ) {
    staleDirs.push(
      path.resolve(process.cwd(), 'app/.gradle'),
      path.resolve(process.cwd(), 'app/build')
    );
  }
  for (const dirPath of staleDirs) {
    if (fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
      console.log('[AutoBuilder] Carpeta local excluida antes de Gradle: ' + path.relative(process.cwd(), dirPath));
    }
  }
  const staleFiles = [
    path.resolve(process.cwd(), 'scripts/android-packaging-state.json'),
    path.resolve(process.cwd(), 'android/local.properties'),
  ];
  for (const filePath of staleFiles) {
    if (fs.existsSync(filePath)) {
      fs.rmSync(filePath, { force: true });
      console.log('[AutoBuilder] Archivo de estado local limpiado: ' + path.relative(process.cwd(), filePath));
    }
  }
}

let currentStep = 'init';
function runStep(stepName, fn) {
  currentStep = stepName;
  fn();
}

try {
  runStep('cleanupWorkspaceArtifacts', cleanupWorkspaceArtifacts);
  runStep('patchManifest', patchManifest);
  runStep('patchStringsXml', patchStringsXml);
  runStep('patchAppIcons', patchAppIcons);
  runStep('patchAppGradle', patchAppGradle);
  runStep('patchRootGradle', patchRootGradle);
  runStep('patchGradleProperties', patchGradleProperties);
  runStep('patchJavaAndSdkCompatibility', patchJavaAndSdkCompatibility);
} catch (err) {
  recordFatalError('fatal:' + currentStep, err);
  process.exit(1);
}

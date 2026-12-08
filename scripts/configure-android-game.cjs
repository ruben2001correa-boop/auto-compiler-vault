const fs = require('fs');
const path = require('path');

const ORIENTATION = "unspecified";
const FULLSCREEN = true;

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
  if (FULLSCREEN && !/android:theme=/.test(xml)) {
    xml = xml.replace(/<application\b/, '<application android:theme="@style/AppTheme.NoActionBar"');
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
    xml = xml.replace('</manifest>', '    ' + missing.join('\n    ') + '\n</manifest>');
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
    if (/aaptOptions\s*\{/.test(content)) {
      content = content.replace(/aaptOptions\s*\{/, 'aaptOptions {\n            ' + noCompressLine);
    } else if (/defaultConfig\s*\{/.test(content)) {
      content = content.replace(
        /defaultConfig\s*\{/,
        'defaultConfig {\n        aaptOptions {\n            ' + noCompressLine + "\n            ignoreAssetsPattern '!.svn:!.git:!.ds_store:!*.scc:.*:!CVS:!thumbs.db:!picasa.ini:!*~'\n        }"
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
    content = content.trimEnd() + "\n\n// AutoBuilder Kotlin Fix\nallprojects {\n    configurations.all {\n        exclude group: 'org.jetbrains.kotlin', module: 'kotlin-stdlib-jdk7'\n        exclude group: 'org.jetbrains.kotlin', module: 'kotlin-stdlib-jdk8'\n        resolutionStrategy {\n            force 'org.jetbrains.kotlin:kotlin-stdlib:1.8.22'\n            force 'org.jetbrains.kotlin:kotlin-stdlib-common:1.8.22'\n        }\n    }\n}\n";
    fs.writeFileSync(rootGradlePath, content, 'utf8');
    console.log('[AutoBuilder] android/build.gradle actualizado con resolución Kotlin stdlib');
  }
}

function patchGradleProperties() {
  const propsPath = path.resolve(process.cwd(), 'android/gradle.properties');
  if (!fs.existsSync(propsPath)) return;
  let content = fs.readFileSync(propsPath, 'utf8');
  if (/org\.gradle\.jvmargs=/.test(content)) {
    content = content.replace(
      /org\.gradle\.jvmargs=.*/,
      'org.gradle.jvmargs=-Xmx3072m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8'
    );
  } else {
    content += '\norg.gradle.jvmargs=-Xmx3072m -XX:+HeapDumpOnOutOfMemoryError -Dfile.encoding=UTF-8\n';
  }
  if (!/org\.gradle\.daemon=/.test(content)) {
    content += 'org.gradle.daemon=false\n';
  }
  fs.writeFileSync(propsPath, content, 'utf8');
}

patchManifest();
patchAppGradle();
patchRootGradle();
patchGradleProperties();

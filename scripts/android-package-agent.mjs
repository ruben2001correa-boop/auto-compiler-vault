#!/usr/bin/env node
/**
 * AutoBuilder Android Packaging Agent
 * -----------------------------------
 * Automatiza de forma repetible e idempotente:
 * 1) Cuadre perfecto de íconos (PNG/JPG/WEBP) manteniendo relación de aspecto
 *    con safe zone para Adaptive Icons (108dp / 62% seguro) y todas las densidades mipmap-*.
 * 2) Identidad única por proyecto (applicationId / slug) y renombrado del APK final
 *    a <slug>-v<versionName>-b<versionCode>[-<tipo>].apk (nunca solo app-debug.apk).
 * 3) Ruta limpia de actualización entre versiones manteniendo el mismo applicationId,
 *    firma (keystore) consistente y versionCode entero ascendente.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT_DIR = process.cwd();
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const ANDROID_DIR = path.join(ROOT_DIR, 'android');
const ANDROID_RES_DIR = path.join(ANDROID_DIR, 'app/src/main/res');
const ANDROID_ASSETS_DIR = path.join(ANDROID_DIR, 'app/src/main/assets');
const ANDROID_ASSETS_PUBLIC_DIR = path.join(ANDROID_ASSETS_DIR, 'public');
const ANDROID_CAPACITOR_CONFIG_PATH = path.join(ANDROID_ASSETS_DIR, 'capacitor.config.json');
const VERSION_PROPS_PATH = path.join(ANDROID_DIR, 'version.properties');
const KEYSTORE_PROPS_PATH = path.join(ANDROID_DIR, 'keystore.properties');
const DEFAULT_KEYSTORE_FILE = path.join(ANDROID_DIR, 'autobuilder-release.jks');
const CAPACITOR_CONFIG_PATH = path.join(ROOT_DIR, 'capacitor.config.json');
const PACKAGE_JSON_PATH = path.join(ROOT_DIR, 'package.json');
const SCRIPTS_DIR = path.join(ROOT_DIR, 'scripts');
const STATE_PATH = path.join(SCRIPTS_DIR, 'android-packaging-state.json');
const DIST_APK_DIR = path.join(ROOT_DIR, 'dist-apk');

const LEGACY_DENSITIES = [
  { folder: 'mipmap-mdpi', size: 48, inner: 39, roundInner: 34 },
  { folder: 'mipmap-hdpi', size: 72, inner: 59, roundInner: 50 },
  { folder: 'mipmap-xhdpi', size: 96, inner: 79, roundInner: 67 },
  { folder: 'mipmap-xxhdpi', size: 144, inner: 118, roundInner: 101 },
  { folder: 'mipmap-xxxhdpi', size: 192, inner: 157, roundInner: 134 },
];

const ADAPTIVE_FOREGROUND_DENSITIES = [
  { folder: 'mipmap-mdpi', size: 108, inner: 66 },
  { folder: 'mipmap-hdpi', size: 162, inner: 100 },
  { folder: 'mipmap-xhdpi', size: 216, inner: 134 },
  { folder: 'mipmap-xxhdpi', size: 324, inner: 200 },
  { folder: 'mipmap-xxxhdpi', size: 432, inner: 268 },
];

function parseCliArgs(argv) {
  const opts = {
    iconPath: process.env.ANDROID_ICON_PATH || '',
    bgColor: process.env.ANDROID_ICON_BG || 'auto',
    appId: process.env.ANDROID_APP_ID || '',
    appName: process.env.ANDROID_APP_NAME || '',
    artifactSlug: process.env.ANDROID_ARTIFACT_SLUG || '',
    versionName: process.env.ANDROID_VERSION_NAME || '',
    versionCode: process.env.ANDROID_VERSION_CODE || '',
    bump: '',
    ciRunNumber: process.env.GITHUB_RUN_NUMBER || '',
    iconsOnly: false,
    bumpOnly: false,
    reapplyIcons: false,
    forceIcons: false,
    allowAppIdChange: false,
    initKeystore: false,
    syncWeb: false,
    verifySync: false,
    skipWebBuild: false,
    build: false,
    release: false,
    renameApk: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Falta valor para la opción ${arg}`);
      }
      i += 1;
      return argv[i];
    };

    switch (arg) {
      case '--icon':
        opts.iconPath = next();
        break;
      case '--bg-color':
        opts.bgColor = next();
        break;
      case '--app-id':
        opts.appId = next();
        break;
      case '--app-name':
        opts.appName = next();
        break;
      case '--slug':
        opts.artifactSlug = next();
        break;
      case '--version-name':
        opts.versionName = next();
        break;
      case '--version-code':
        opts.versionCode = next();
        break;
      case '--bump':
        opts.bump = next();
        break;
      case '--ci-run-number':
        opts.ciRunNumber = next();
        break;
      case '--icons-only':
        opts.iconsOnly = true;
        break;
      case '--bump-only':
        opts.bumpOnly = true;
        break;
      case '--reapply-icons':
        opts.reapplyIcons = true;
        break;
      case '--force-icons':
        opts.forceIcons = true;
        break;
      case '--allow-appid-change':
        opts.allowAppIdChange = true;
        break;
      case '--init-keystore':
        opts.initKeystore = true;
        break;
      case '--sync-web':
        opts.syncWeb = true;
        break;
      case '--verify-sync':
        opts.verifySync = true;
        break;
      case '--skip-web-build':
        opts.skipWebBuild = true;
        break;
      case '--build':
        opts.build = true;
        break;
      case '--release':
        opts.release = true;
        break;
      case '--rename-apk':
        opts.renameApk = true;
        break;
      case '-h':
      case '--help':
        opts.help = true;
        break;
      default:
        if (arg.startsWith('--icon=')) opts.iconPath = arg.slice('--icon='.length);
        else if (arg.startsWith('--bg-color=')) opts.bgColor = arg.slice('--bg-color='.length);
        else if (arg.startsWith('--app-id=')) opts.appId = arg.slice('--app-id='.length);
        else if (arg.startsWith('--app-name=')) opts.appName = arg.slice('--app-name='.length);
        else if (arg.startsWith('--slug=')) opts.artifactSlug = arg.slice('--slug='.length);
        else if (arg.startsWith('--version-name=')) opts.versionName = arg.slice('--version-name='.length);
        else if (arg.startsWith('--version-code=')) opts.versionCode = arg.slice('--version-code='.length);
        else if (arg.startsWith('--bump=')) opts.bump = arg.slice('--bump='.length);
        else if (arg.startsWith('--ci-run-number=')) opts.ciRunNumber = arg.slice('--ci-run-number='.length);
        break;
    }
  }
  return opts;
}

function printHelp() {
  console.log(`AutoBuilder Android Packaging Agent

Uso:
  node scripts/android-package-agent.mjs [opciones]

Opciones de ícono (sin recortes + Adaptive Safe Zone):
  --icon <ruta>           Imagen PNG, JPG o WEBP de entrada (opcional).
  --bg-color <hex|auto>   Color de fondo para adaptive icon (ej. "#0F1623" o "auto").
  --reapply-icons         Regenera los mipmaps desde scripts/app-icon-source.* si existe.
  --force-icons           Fuerza regeneración aunque coincida el hash SHA-256.
  --icons-only            Solo procesa íconos sin modificar versión ni compilar.

Opciones de identidad, versión y actualización limpia:
  --app-id <id>           applicationId único (ej. com.miempresa.mijuego).
  --app-name <nombre>     Nombre visible de la app en strings.xml y capacitor.config.json.
  --slug <slug>           Prefijo único del APK (ej. mi-juego).
  --version-name <x.y.z>  Versión semántica explícita.
  --version-code <n>      Código entero ascendente explícito.
  --bump <tipo>           Incrementa versión: code | patch | minor | major.
  --ci-run-number <n>     Asegura versionCode monotónico >= run_number en CI.
  --allow-appid-change    Permite cambiar applicationId sobre un proyecto ya existente.

Opciones de firma, sincronización, compilación y nombrado de APK:
  --sync-web              Copia dist/ limpio hacia android/app/src/main/assets/public/ y verifica SHA-256.
  --verify-sync           Verifica paridad SHA-256 entre dist/ y android/app/src/main/assets/public/.
  --skip-web-build        Omite npm run build:web antes de --build (si dist/ ya fue recién compilado).
  --init-keystore         Crea android/autobuilder-release.jks y keystore.properties si no existen.
  --build                 Compila dist/, sincroniza Android y ejecuta Gradle (assembleDebug o assembleRelease).
  --release               Usa buildType release (requiere keystore configurado).
  --rename-apk            Copia el APK generado a dist-apk/<slug>-v<versionName>-b<versionCode>.apk.
`);
}

function sanitizeSlug(raw) {
  return (
    String(raw || '')
      .toLowerCase()
      .replace(/^@[^/]+\//, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'autobuilder-app'
  );
}

function commandExists(bin, probeArgs = ['--version']) {
  const res = spawnSync(bin, probeArgs, { encoding: 'utf8' });
  return !res.error && res.status === 0;
}

function detectImageBackend() {
  if (commandExists('magick', ['-version'])) return 'magick';
  if (commandExists('convert', ['-version'])) return 'convert';
  const pilCheck = spawnSync('python3', ['-c', 'import PIL.Image'], { encoding: 'utf8' });
  if (!pilCheck.error && pilCheck.status === 0) return 'python-pil';
  if (commandExists('ffmpeg', ['-version'])) return 'ffmpeg';
  return null;
}

function readPropertiesFile(filePath) {
  const map = {};
  if (!fs.existsSync(filePath)) return map;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    map[key] = val;
  }
  return map;
}

function writeVersionProperties(props) {
  fs.mkdirSync(path.dirname(VERSION_PROPS_PATH), { recursive: true });
  const content = [
    '# AutoBuilder Studio - Android Packaging & Version Tracking',
    '# Mantén el mismo appId entre versiones para actualizar sin desinstalar.',
    `appId=${props.appId}`,
    `appName=${props.appName}`,
    `artifactSlug=${props.artifactSlug}`,
    `versionCode=${props.versionCode}`,
    `versionName=${props.versionName}`,
    '',
  ].join('\n');
  fs.writeFileSync(VERSION_PROPS_PATH, content, 'utf8');
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function isZeroOrEmptyVersionName(raw) {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/^v+/i, '')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  return (
    !cleaned ||
    /^0+(\.0+)*$/.test(cleaned) ||
    /^(null|undefined|nan)$/i.test(cleaned)
  );
}

function normalizeVersionName(raw, fallback = '1.0.0') {
  const safeFallbackRaw = String(fallback ?? '1.0.0')
    .trim()
    .replace(/^v+/i, '')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  const safeFallback = isZeroOrEmptyVersionName(safeFallbackRaw)
    ? '1.0.0'
    : safeFallbackRaw;
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/^v+/i, '')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  return isZeroOrEmptyVersionName(cleaned) ? safeFallback : cleaned;
}

function normalizeVersionCode(raw, fallback = 1) {
  const safeFallback =
    typeof fallback === 'number' && Number.isFinite(fallback) && fallback >= 1
      ? Math.floor(fallback)
      : 1;
  const parsed = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
  if (!Number.isFinite(parsed) || parsed < 1) {
    return safeFallback;
  }
  return Math.floor(parsed);
}

function incrementSemver(versionStr, bumpType) {
  const clean = normalizeVersionName(versionStr, '1.0.0');
  const parts = clean.split('.').map((n) => parseInt(n, 10));
  const major = Number.isFinite(parts[0]) && parts[0] >= 0 ? parts[0] : 1;
  const minor = Number.isFinite(parts[1]) && parts[1] >= 0 ? parts[1] : 0;
  const patch = Number.isFinite(parts[2]) && parts[2] >= 0 ? parts[2] : 0;

  if (bumpType === 'major') return `${major + 1}.0.0`;
  if (bumpType === 'minor') return `${major}.${minor + 1}.0`;
  if (bumpType === 'patch') return `${major}.${minor}.${patch + 1}`;
  return `${major}.${minor}.${patch}`;
}

function findSavedIconSource() {
  if (!fs.existsSync(SCRIPTS_DIR)) return '';
  for (const ext of ['.png', '.jpg', '.jpeg', '.webp']) {
    const candidate = path.join(SCRIPTS_DIR, `app-icon-source${ext}`);
    if (fs.existsSync(candidate)) return candidate;
  }
  return '';
}

function detectBackgroundHex(backend, sourcePath, requestedBg) {
  if (requestedBg && requestedBg !== 'auto') {
    const normalized = requestedBg.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {
      return normalized.toUpperCase();
    }
  }

  if (backend === 'magick' || backend === 'convert') {
    const res = spawnSync(
      backend,
      [`${sourcePath}[0]`, '-depth', '8', '-format', '%[hex:p{0,0}]', 'info:'],
      { encoding: 'utf8' }
    );
    if (!res.error && res.status === 0) {
      const hexRaw = (res.stdout || '').trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{6}$/.test(hexRaw)) {
        return `#${hexRaw.toUpperCase()}`;
      }
      if (/^[0-9a-fA-F]{8}$/.test(hexRaw)) {
        const alpha = parseInt(hexRaw.slice(6, 8), 16);
        if (alpha >= 245) {
          return `#${hexRaw.slice(0, 6).toUpperCase()}`;
        }
      }
      if (/^[0-9a-fA-F]{12}$/.test(hexRaw)) {
        return `#${hexRaw.slice(0, 2)}${hexRaw.slice(4, 6)}${hexRaw.slice(8, 10)}`.toUpperCase();
      }
      if (/^[0-9a-fA-F]{16}$/.test(hexRaw)) {
        const alpha = parseInt(hexRaw.slice(12, 14), 16);
        if (alpha >= 245) {
          return `#${hexRaw.slice(0, 2)}${hexRaw.slice(4, 6)}${hexRaw.slice(8, 10)}`.toUpperCase();
        }
      }
    }
  }

  return '#FFFFFF';
}

function renderContainedSquarePng(backend, inputPath, outputPath, canvasPx, innerPx) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  if (backend === 'magick' || backend === 'convert') {
    const args = [
      `${inputPath}[0]`,
      '-auto-orient',
      '-alpha',
      'set',
      '-background',
      'none',
      '-gravity',
      'center',
      '-resize',
      `${innerPx}x${innerPx}`,
      '-extent',
      `${canvasPx}x${canvasPx}`,
      `PNG32:${outputPath}`,
    ];
    const res = spawnSync(backend, args, { encoding: 'utf8' });
    if (res.error || res.status !== 0) {
      throw new Error(
        `Error ImageMagick generando ${outputPath}: ${res.stderr || res.error?.message || 'desconocido'}`
      );
    }
    return;
  }

  if (backend === 'python-pil') {
    const pyScript = `
import sys
from PIL import Image, ImageOps
src, dst, canvas_px, inner_px = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
img = Image.open(src)
img = ImageOps.exif_transpose(img).convert("RGBA")
img.thumbnail((inner_px, inner_px), Image.Resampling.LANCZOS)
canvas = Image.new("RGBA", (canvas_px, canvas_px), (0, 0, 0, 0))
offset = ((canvas_px - img.width) // 2, (canvas_px - img.height) // 2)
canvas.paste(img, offset, img)
canvas.save(dst, format="PNG")
`;
    const res = spawnSync(
      'python3',
      ['-c', pyScript, inputPath, outputPath, String(canvasPx), String(innerPx)],
      { encoding: 'utf8' }
    );
    if (res.error || res.status !== 0) {
      throw new Error(
        `Error Python PIL generando ${outputPath}: ${res.stderr || res.error?.message || 'desconocido'}`
      );
    }
    return;
  }

  if (backend === 'ffmpeg') {
    const vf = `scale=${innerPx}:${innerPx}:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,pad=${canvasPx}:${canvasPx}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;
    const res = spawnSync(
      'ffmpeg',
      ['-y', '-loglevel', 'error', '-i', inputPath, '-vf', vf, '-frames:v', '1', outputPath],
      { encoding: 'utf8' }
    );
    if (res.error || res.status !== 0) {
      throw new Error(
        `Error ffmpeg generando ${outputPath}: ${res.stderr || res.error?.message || 'desconocido'}`
      );
    }
    return;
  }

  throw new Error(
    'No se encontró motor de imagen (ImageMagick convert/magick, Python PIL ni ffmpeg) para procesar íconos.'
  );
}

function ensureAdaptiveIconXmls(bgHex) {
  if (!fs.existsSync(ANDROID_RES_DIR)) return;

  const anydpiDir = path.join(ANDROID_RES_DIR, 'mipmap-anydpi-v26');
  const valuesDir = path.join(ANDROID_RES_DIR, 'values');
  fs.mkdirSync(anydpiDir, { recursive: true });
  fs.mkdirSync(valuesDir, { recursive: true });

  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

  const bgXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${bgHex}</color>
</resources>
`;
  fs.writeFileSync(path.join(valuesDir, 'ic_launcher_background.xml'), bgXml, 'utf8');
}

function processIconsIfNeeded(opts, state) {
  let resolvedInput = opts.iconPath ? path.resolve(ROOT_DIR, opts.iconPath) : '';
  if (!resolvedInput && opts.reapplyIcons) {
    resolvedInput = findSavedIconSource();
  }

  if (!resolvedInput) {
    if (opts.iconsOnly) {
      const saved = findSavedIconSource();
      if (saved) {
        resolvedInput = saved;
      } else {
        console.log('[Android Agent] Sin ruta --icon nueva ni fuente previa guardada; mipmaps actuales preservados intactos.');
        return { updated: false, bgHex: state.iconBgHex || '#FFFFFF' };
      }
    } else {
      console.log('[Android Agent] No se pasó un ícono nuevo; resoluciones mipmap actuales preservadas.');
      return { updated: false, bgHex: state.iconBgHex || '#FFFFFF' };
    }
  }

  if (!fs.existsSync(resolvedInput)) {
    throw new Error(`No existe la imagen de ícono indicada: ${resolvedInput}`);
  }
  if (!/\.(png|jpe?g|webp)$/i.test(resolvedInput)) {
    throw new Error('El ícono de entrada debe ser PNG, JPG o WEBP.');
  }

  const inputHash = sha256File(resolvedInput);
  const bgRequested = opts.bgColor || 'auto';
  const mipmapSample = path.join(ANDROID_RES_DIR, 'mipmap-xxxhdpi/ic_launcher_foreground.png');

  if (
    !opts.forceIcons &&
    !opts.reapplyIcons &&
    state.iconSourceSha256 === inputHash &&
    state.iconBgRequest === bgRequested &&
    fs.existsSync(mipmapSample)
  ) {
    console.log('[Android Agent] El ícono coincide con el hash SHA-256 previo y todos los mipmaps están intactos (0 recorte / 0 re-muestreo).');
    return { updated: false, bgHex: state.iconBgHex || '#FFFFFF' };
  }

  const backend = detectImageBackend();
  if (!backend) {
    throw new Error(
      'No se encontró ImageMagick (convert/magick), Python Pillow ni ffmpeg para cuadrar el ícono sin recortes.'
    );
  }

  // Guarda copia maestra original intacta para futuras regeneraciones repetibles
  fs.mkdirSync(SCRIPTS_DIR, { recursive: true });
  const ext = path.extname(resolvedInput).toLowerCase() || '.png';
  const masterCopyPath = path.join(SCRIPTS_DIR, `app-icon-source${ext}`);
  if (path.resolve(resolvedInput) !== path.resolve(masterCopyPath)) {
    fs.copyFileSync(resolvedInput, masterCopyPath);
  }

  const bgHex = detectBackgroundHex(backend, masterCopyPath, bgRequested);
  console.log(`[Android Agent] Procesando ícono con motor "${backend}" (safe zone sin recortes, fondo=${bgHex})...`);

  // Alta resolución base (1024 y 512 con margen de seguridad 86%)
  renderContainedSquarePng(
    backend,
    masterCopyPath,
    path.join(SCRIPTS_DIR, 'app-icon-1024.png'),
    1024,
    880
  );
  renderContainedSquarePng(
    backend,
    masterCopyPath,
    path.join(ROOT_DIR, 'public/icon.png'),
    512,
    440
  );
  renderContainedSquarePng(
    backend,
    masterCopyPath,
    path.join(SCRIPTS_DIR, 'app-icon.png'),
    512,
    440
  );

  // Íconos legacy & round (con margen 82% para evitar recortes en máscaras redondas/squircle)
  if (fs.existsSync(ANDROID_RES_DIR)) {
    for (const d of LEGACY_DENSITIES) {
      const folderPath = path.join(ANDROID_RES_DIR, d.folder);
      renderContainedSquarePng(
        backend,
        masterCopyPath,
        path.join(folderPath, 'ic_launcher.png'),
        d.size,
        d.inner
      );
      renderContainedSquarePng(
        backend,
        masterCopyPath,
        path.join(folderPath, 'ic_launcher_round.png'),
        d.size,
        d.roundInner
      );
    }

    // Íconos adaptativos foreground (cuadrícula 108dp con zona segura ~62% centrada sin recortes)
    for (const d of ADAPTIVE_FOREGROUND_DENSITIES) {
      const folderPath = path.join(ANDROID_RES_DIR, d.folder);
      renderContainedSquarePng(
        backend,
        masterCopyPath,
        path.join(folderPath, 'ic_launcher_foreground.png'),
        d.size,
        d.inner
      );
    }

    ensureAdaptiveIconXmls(bgHex);
  }

  state.iconSourcePath = path.relative(ROOT_DIR, masterCopyPath);
  state.iconSourceSha256 = inputHash;
  state.iconBgRequest = bgRequested;
  state.iconBgHex = bgHex;
  state.iconsUpdatedAt = new Date().toISOString();

  console.log('[Android Agent] Todos los mipmap-* (legacy + adaptive 108dp safe zone) y public/icon.png (512x512) generados sin recortes.');
  return { updated: true, bgHex };
}

function syncProjectIdentityAndVersion(opts, state) {
  const pkgJson = readJsonSafe(PACKAGE_JSON_PATH) || {};
  const capJson = readJsonSafe(CAPACITOR_CONFIG_PATH) || {};
  const vProps = readPropertiesFile(VERSION_PROPS_PATH);

  const existingAppId =
    vProps.appId || capJson.appId || 'com.autobuilder.studio';
  const nextAppId = (opts.appId || existingAppId).trim();

  if (
    opts.appId &&
    existingAppId &&
    nextAppId !== existingAppId &&
    !opts.allowAppIdChange
  ) {
    throw new Error(
      `Cambio de applicationId bloqueado (${existingAppId} -> ${nextAppId}) para proteger actualizaciones limpias del mismo APK. Usa --allow-appid-change si realmente creas otro proyecto distinto.`
    );
  }

  const nextAppName = (
    opts.appName ||
    vProps.appName ||
    capJson.appName ||
    pkgJson.name ||
    'AutoBuilder Studio'
  ).trim();

  const nextSlug = sanitizeSlug(
    opts.artifactSlug || vProps.artifactSlug || pkgJson.name || nextAppName
  );

  const stateLastCode = normalizeVersionCode(state.lastVersionCode, 0) || 0;
  let versionCode = normalizeVersionCode(vProps.versionCode, 1);
  if (stateLastCode > versionCode) {
    versionCode = stateLastCode;
  }

  const stateLastName = !isZeroOrEmptyVersionName(state.lastVersionName)
    ? normalizeVersionName(state.lastVersionName, '1.0.0')
    : '1.0.0';
  const propsValidName = !isZeroOrEmptyVersionName(vProps.versionName)
    ? normalizeVersionName(vProps.versionName, stateLastName)
    : null;
  const pkgValidName = !isZeroOrEmptyVersionName(pkgJson.version)
    ? normalizeVersionName(pkgJson.version, stateLastName)
    : null;
  let versionName = propsValidName || stateLastName || pkgValidName || '1.0.0';

  if (opts.versionName !== undefined && opts.versionName !== '') {
    versionName = normalizeVersionName(opts.versionName, versionName);
  }
  if (opts.versionCode !== undefined && opts.versionCode !== '') {
    const explicitCode = parseInt(String(opts.versionCode), 10);
    if (!Number.isFinite(explicitCode) || explicitCode < 1) {
      const fallbackCode = Math.max(1, stateLastCode > 0 ? stateLastCode + 1 : versionCode);
      console.warn(
        `[Android Agent] --version-code inválido (${opts.versionCode}); usando respaldo seguro Build #${fallbackCode}.`
      );
      versionCode = fallbackCode;
    } else {
      versionCode = explicitCode;
    }
  } else if (opts.bump) {
    versionCode = Math.max(1, versionCode + 1);
    if (opts.bump === 'patch' || opts.bump === 'minor' || opts.bump === 'major') {
      versionName = incrementSemver(versionName, opts.bump);
    }
  }

  if (opts.ciRunNumber) {
    const runNum = parseInt(opts.ciRunNumber, 10);
    if (Number.isFinite(runNum) && runNum > 0) {
      // Garantiza versionCode estrictamente mayor o igual al contador de CI y mayor que el previo si ya se usó
      versionCode = Math.max(1, versionCode, runNum);
    }
  }

  versionCode = normalizeVersionCode(versionCode, 1);
  versionName = normalizeVersionName(versionName, '1.0.0');

  const nextProps = {
    appId: nextAppId,
    appName: nextAppName,
    artifactSlug: nextSlug,
    versionCode,
    versionName,
  };

  writeVersionProperties(nextProps);

  if (capJson && typeof capJson === 'object') {
    capJson.appId = nextAppId;
    capJson.appName = nextAppName;
    const formattedCap = `${JSON.stringify(capJson, null, 2)}\n`;
    fs.writeFileSync(CAPACITOR_CONFIG_PATH, formattedCap, 'utf8');
    if (fs.existsSync(ANDROID_ASSETS_DIR)) {
      fs.writeFileSync(ANDROID_CAPACITOR_CONFIG_PATH, formattedCap, 'utf8');
    }
  }

  if (pkgJson && typeof pkgJson === 'object') {
    if (
      opts.versionName ||
      opts.bump === 'patch' ||
      opts.bump === 'minor' ||
      opts.bump === 'major' ||
      isZeroOrEmptyVersionName(pkgJson.version)
    ) {
      pkgJson.version = versionName;
      fs.writeFileSync(PACKAGE_JSON_PATH, `${JSON.stringify(pkgJson, null, 2)}\n`, 'utf8');
    }
  }

  const stringsXmlPath = path.join(ANDROID_RES_DIR, 'values/strings.xml');
  if (fs.existsSync(stringsXmlPath)) {
    let xml = fs.readFileSync(stringsXmlPath, 'utf8');
    const escaped = nextAppName
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, "\\'");
    xml = xml.replace(
      /(<string\s+name="app_name">)[^<]*(<\/string>)/,
      `$1${escaped}$2`
    );
    xml = xml.replace(
      /(<string\s+name="title_activity_main">)[^<]*(<\/string>)/,
      `$1${escaped}$2`
    );
    fs.writeFileSync(stringsXmlPath, xml, 'utf8');
  }

  state.appId = nextAppId;
  state.artifactSlug = nextSlug;
  state.lastVersionCode = versionCode;
  state.lastVersionName = versionName;

  console.log(
    `[Android Agent] Identidad y versión sincronizadas: appId=${nextAppId}, slug=${nextSlug}, versionName=${versionName}, versionCode=${versionCode}`
  );
  return nextProps;
}

function ensureProjectKeystore(meta) {
  if (fs.existsSync(DEFAULT_KEYSTORE_FILE) && fs.existsSync(KEYSTORE_PROPS_PATH)) {
    console.log('[Android Agent] Keystore persistente ya existe en android/autobuilder-release.jks; se reutiliza para mantener compatibilidad de actualización.');
    return;
  }

  if (!commandExists('keytool', ['-help'])) {
    throw new Error('keytool (JDK) no está disponible para generar el keystore.');
  }

  const randomPass = crypto.randomBytes(16).toString('hex');
  const alias = meta.artifactSlug.replace(/[^a-z0-9]/gi, '').slice(0, 20) || 'autobuilder';

  if (!fs.existsSync(DEFAULT_KEYSTORE_FILE)) {
    const res = spawnSync(
      'keytool',
      [
        '-genkeypair',
        '-v',
        '-keystore',
        DEFAULT_KEYSTORE_FILE,
        '-storetype',
        'PKCS12',
        '-keyalg',
        'RSA',
        '-keysize',
        '2048',
        '-validity',
        '10000',
        '-alias',
        alias,
        '-storepass',
        randomPass,
        '-keypass',
        randomPass,
        '-dname',
        `CN=${meta.appName.replace(/[,=]/g, ' ')}, O=AutoBuilder Studio, L=Local, C=ES`,
      ],
      { encoding: 'utf8' }
    );
    if (res.error || res.status !== 0) {
      throw new Error(`No se pudo generar el keystore: ${res.stderr || res.error?.message}`);
    }
  }

  const propsContent = [
    '# Archivo local gitignored para firma consistente entre actualizaciones',
    'storeFile=autobuilder-release.jks',
    `storePassword=${randomPass}`,
    `keyAlias=${alias}`,
    `keyPassword=${randomPass}`,
    '',
  ].join('\n');
  fs.writeFileSync(KEYSTORE_PROPS_PATH, propsContent, 'utf8');
  console.log('[Android Agent] Keystore persistente generado en android/autobuilder-release.jks (conserva este archivo para futuras actualizaciones).');
}

function runGradleBuild(meta, isRelease) {
  const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  const task = isRelease ? 'assembleRelease' : 'assembleDebug';
  console.log(`[Android Agent] Ejecutando Gradle ${task} (v${meta.versionName} b${meta.versionCode})...`);

  const res = spawnSync(
    gradlew,
    [
      task,
      '--no-daemon',
      `-PappId=${meta.appId}`,
      `-PartifactSlug=${meta.artifactSlug}`,
      `-PappVersionCode=${meta.versionCode}`,
      `-PappVersionName=${meta.versionName}`,
    ],
    {
      cwd: ANDROID_DIR,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    }
  );
  if (res.error || res.status !== 0) {
    throw new Error(`Gradle ${task} falló con código ${res.status ?? 'desconocido'}.`);
  }
}

function collectApkFilesRecursively(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectApkFilesRecursively(full, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.apk')) {
      out.push(full);
    }
  }
  return out;
}

function exportUniqueApk(meta) {
  const outputsDir = path.join(ANDROID_DIR, 'app/build/outputs/apk');
  const candidates = collectApkFilesRecursively(outputsDir);
  if (candidates.length === 0) {
    throw new Error(`No se encontró ningún APK compilado en ${outputsDir}`);
  }

  // Priorizar release firmado > debug > unsigned
  candidates.sort((a, b) => {
    const score = (p) => {
      const l = p.toLowerCase();
      if (l.includes('release') && !l.includes('unsigned')) return 0;
      if (l.includes('debug')) return 1;
      return 2;
    };
    return score(a) - score(b);
  });

  const chosen = candidates[0];
  const isUnsigned = chosen.toLowerCase().includes('unsigned');
  const isRelease = chosen.toLowerCase().includes('release') && !isUnsigned;
  const variantTag = isRelease ? 'release' : isUnsigned ? 'release-unsigned' : 'debug';
  const uniqueName = `${meta.artifactSlug}-v${meta.versionName}-b${meta.versionCode}-${variantTag}.apk`;

  fs.mkdirSync(DIST_APK_DIR, { recursive: true });
  const destPath = path.join(DIST_APK_DIR, uniqueName);
  fs.copyFileSync(chosen, destPath);

  const manifest = {
    appId: meta.appId,
    appName: meta.appName,
    artifactSlug: meta.artifactSlug,
    versionName: meta.versionName,
    versionCode: meta.versionCode,
    variant: variantTag,
    fileName: uniqueName,
    sourceApk: path.relative(ROOT_DIR, chosen),
    sizeBytes: fs.statSync(destPath).size,
    builtAt: new Date().toISOString(),
  };
  fs.writeFileSync(
    path.join(DIST_APK_DIR, 'latest-apk.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  );

  console.log(`[Android Agent] APK exportado con nombre único: ${path.relative(ROOT_DIR, destPath)}`);
  return manifest;
}

function collectRelativeFiles(baseDir, currentDir = baseDir, out = []) {
  if (!fs.existsSync(currentDir)) return out;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectRelativeFiles(baseDir, full, out);
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, full).split(path.sep).join('/'));
    }
  }
  return out.sort();
}

function verifyAndroidWebAssetsParity() {
  const distIndex = path.join(DIST_DIR, 'index.html');
  const androidIndex = path.join(ANDROID_ASSETS_PUBLIC_DIR, 'index.html');
  if (!fs.existsSync(distIndex)) {
    throw new Error('Falta dist/index.html. Ejecuta primero "npm run build:web".');
  }
  if (!fs.existsSync(androidIndex)) {
    throw new Error(
      'Falta android/app/src/main/assets/public/index.html. Ejecuta "npm run cap:sync" o "npm run android:sync".'
    );
  }

  const distFiles = collectRelativeFiles(DIST_DIR);
  for (const relPath of distFiles) {
    const srcFile = path.join(DIST_DIR, relPath);
    const dstFile = path.join(ANDROID_ASSETS_PUBLIC_DIR, relPath);
    if (!fs.existsSync(dstFile)) {
      throw new Error(
        `Desincronización Android: falta "${relPath}" en android/app/src/main/assets/public/.`
      );
    }
    if (sha256File(srcFile) !== sha256File(dstFile)) {
      throw new Error(
        `Desincronización Android: "${relPath}" difiere en SHA-256 respecto a dist/.`
      );
    }
  }

  // Detecta bundles viejos en android/app/src/main/assets/public/assets/ que ya no existen en dist/assets/
  const distAssetsDir = path.join(DIST_DIR, 'assets');
  const androidAssetsSubDir = path.join(ANDROID_ASSETS_PUBLIC_DIR, 'assets');
  if (fs.existsSync(androidAssetsSubDir)) {
    const expectedAssets = new Set(collectRelativeFiles(distAssetsDir));
    const currentAndroidAssets = collectRelativeFiles(androidAssetsSubDir);
    const staleAssets = currentAndroidAssets.filter((f) => !expectedAssets.has(f));
    if (staleAssets.length > 0) {
      throw new Error(
        `Se detectaron assets antiguos en Android (${staleAssets.join(', ')}). Ejecuta "npm run android:sync" o "npm run cap:sync".`
      );
    }
  }

  console.log(
    `[Android Agent] Sincronización verificada (SHA-256 idéntico en ${distFiles.length} archivos) entre dist/ y android/app/src/main/assets/public/.`
  );
  return distFiles.length;
}

function syncWebAssetsToAndroid() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('No existe dist/index.html para sincronizar hacia Android.');
  }
  if (!fs.existsSync(ANDROID_DIR)) {
    console.log('[Android Agent] Carpeta android/ no presente; se omite sincronización.');
    return;
  }

  // Preserva stubs cordova*.js generados por Capacitor si existen y purga cualquier bundle anterior
  const preservedStubs = new Map();
  for (const stubName of ['cordova.js', 'cordova_plugins.js']) {
    const stubPath = path.join(ANDROID_ASSETS_PUBLIC_DIR, stubName);
    if (fs.existsSync(stubPath)) {
      preservedStubs.set(stubName, fs.readFileSync(stubPath));
    }
  }

  fs.rmSync(ANDROID_ASSETS_PUBLIC_DIR, { recursive: true, force: true });
  fs.mkdirSync(ANDROID_ASSETS_PUBLIC_DIR, { recursive: true });
  fs.cpSync(DIST_DIR, ANDROID_ASSETS_PUBLIC_DIR, { recursive: true, force: true });

  for (const [stubName, stubBytes] of preservedStubs.entries()) {
    const destStub = path.join(ANDROID_ASSETS_PUBLIC_DIR, stubName);
    if (!fs.existsSync(destStub)) {
      fs.writeFileSync(destStub, stubBytes);
    }
  }

  if (fs.existsSync(CAPACITOR_CONFIG_PATH) && fs.existsSync(ANDROID_ASSETS_DIR)) {
    fs.copyFileSync(CAPACITOR_CONFIG_PATH, ANDROID_CAPACITOR_CONFIG_PATH);
  }

  verifyAndroidWebAssetsParity();
}

function buildAndSyncBeforeGradle(skipWebBuild) {
  if (!skipWebBuild) {
    const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    console.log('[Android Agent] Compilando cambios recientes de src/ -> dist/ (npm run build:web)...');
    const buildRes = spawnSync(npmBin, ['run', 'build:web'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    if (buildRes.error || buildRes.status !== 0) {
      throw new Error(`Fallo compilando bundle web antes de Gradle (código ${buildRes.status ?? 'desconocido'}).`);
    }
  }

  const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  console.log('[Android Agent] Sincronizando Capacitor Android (npx cap sync android)...');
  const capRes = spawnSync(npxBin, ['cap', 'sync', 'android'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (capRes.error || capRes.status !== 0) {
    console.warn('[Android Agent] "npx cap sync android" no pudo ejecutarse; aplicando sincronización directa dist/ -> android/app/src/main/assets/public/...');
    syncWebAssetsToAndroid();
  } else {
    verifyAndroidWebAssetsParity();
  }
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.syncWeb) {
    syncWebAssetsToAndroid();
    return;
  }

  if (opts.verifySync) {
    verifyAndroidWebAssetsParity();
    return;
  }

  const state = readJsonSafe(STATE_PATH) || {};
  processIconsIfNeeded(opts, state);

  if (opts.iconsOnly) {
    fs.mkdirSync(SCRIPTS_DIR, { recursive: true });
    fs.writeFileSync(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    return;
  }

  const meta = syncProjectIdentityAndVersion(opts, state);

  if (opts.initKeystore) {
    ensureProjectKeystore(meta);
  }

  if (opts.build) {
    buildAndSyncBeforeGradle(opts.skipWebBuild);
    runGradleBuild(meta, opts.release);
  }

  if (opts.build || opts.renameApk) {
    exportUniqueApk(meta);
  }

  fs.mkdirSync(SCRIPTS_DIR, { recursive: true });
  fs.writeFileSync(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

try {
  main();
} catch (err) {
  console.error('[Android Agent] ERROR:', err instanceof Error ? err.message : String(err));
  process.exit(1);
}

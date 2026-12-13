// === [AutoBuilder Guard] Registro de fallos y salida segura ===
const __abFs = require('fs');
const __abPath = require('path');
const __abLogDir = __abPath.resolve(process.cwd(), 'build-logs');
const __abLogFile = __abPath.join(__abLogDir, 'configure-android-game.log');

function __abEnsureParentDir(targetPath) {
  try {
    if (targetPath && typeof targetPath === 'string') {
      __abFs.mkdirSync(__abPath.dirname(targetPath), { recursive: true });
    }
  } catch (_) {}
  return targetPath;
}

function __abRecordError(tag, err) {
  try {
    __abFs.mkdirSync(__abLogDir, { recursive: true });
    const stackOrMsg = err && err.stack ? err.stack : String(err);
    const line = '[' + new Date().toISOString() + '] [' + tag + '] ' + stackOrMsg + '\n\n';
    __abFs.appendFileSync(__abLogFile, line, 'utf8');
    console.error(line);
  } catch (e) {
    console.error(tag, err);
  }
}

process.on('uncaughtException', (err) => {
  __abRecordError('uncaughtException', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  __abRecordError('unhandledRejection', reason);
  process.exit(1);
});
// === [/AutoBuilder Guard] ===

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const TARGET_WIN = 'win7';
const PREFERRED_WEB_DIR = 'dist';

function findEntryHtml() {
  const candidates = [
    path.join(ROOT, PREFERRED_WEB_DIR, 'index.html'),
    path.join(ROOT, 'dist', 'index.html'),
    path.join(ROOT, 'build', 'index.html'),
    path.join(ROOT, 'index.html'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function repairRootAbsolutePaths(htmlPath) {
  const raw = fs.readFileSync(htmlPath, 'utf8');
  let next = raw
    .replace(/<base\s+[^>]*href=["']\/["'][^>]*>/gi, '<base href="./">')
    .replace(/((?:src|href)=["'])\/(?!\/)/gi, '$1./')
    .replace(/(url\(["']?)\/(?!\/)/gi, '$1./');
  if (next !== raw) {
    fs.writeFileSync(htmlPath, next, 'utf8');
    console.log('[AutoBuilder ValidateWin] Rutas absolutas "/" normalizadas a "./" en ' + path.relative(ROOT, htmlPath));
  }
  return next;
}

function validateReferencedAssets(htmlPath, htmlContent) {
  const baseDir = path.dirname(htmlPath);
  const missing = [];
  const tagRegex = /<(?:script|link)[^>]+(?:src|href)=["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = tagRegex.exec(htmlContent)) !== null) {
    const rawRef = (match[1] || '').trim();
    if (!rawRef || /^(?:https?:|data:|blob:|mailto:|tel:|#|\/\/)/i.test(rawRef)) {
      continue;
    }
    const cleanRef = rawRef.split('#')[0].split('?')[0];
    if (!cleanRef) continue;
    const relNormalized = cleanRef.replace(/^\//, '');
    const targetPath = path.resolve(baseDir, relNormalized);
    if (!fs.existsSync(targetPath)) {
      missing.push(rawRef + ' -> ' + path.relative(ROOT, targetPath));
    }
  }
  if (missing.length > 0) {
    throw new Error(
      '[AutoBuilder ValidateWin] Faltan recursos referenciados por ' +
        path.relative(ROOT, htmlPath) +
        ' (causaría pantalla negra en el .exe):\n - ' +
        missing.join('\n - ')
    );
  }
}

function validatePackageJson() {
  const pkgPath = path.join(ROOT, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    throw new Error('[AutoBuilder ValidateWin] Falta package.json en la raíz del proyecto.');
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const mainEntry = path.join(ROOT, String(pkg.main || 'electron/main.js'));
  if (!fs.existsSync(mainEntry)) {
    throw new Error('[AutoBuilder ValidateWin] Falta el punto de entrada Electron: ' + pkg.main);
  }
  const electronVer = String(
    (pkg.devDependencies && pkg.devDependencies.electron) ||
      (pkg.dependencies && pkg.dependencies.electron) ||
      ''
  );
  if (TARGET_WIN === 'win7' && electronVer) {
    const m = electronVer.match(/(\d{1,3})/);
    if (m && Number(m[1]) >= 23) {
      throw new Error(
        '[AutoBuilder ValidateWin] Electron ' +
          electronVer +
          ' no es compatible con Windows 7 SP1. Se requiere Electron 22.3.27.'
      );
    }
  }
}

function main() {
  validatePackageJson();
  const mainJs = path.join(ROOT, 'electron', 'main.js');
  const preloadJs = path.join(ROOT, 'electron', 'preload.js');
  if (!fs.existsSync(mainJs) || !fs.existsSync(preloadJs)) {
    throw new Error('[AutoBuilder ValidateWin] Faltan electron/main.js o electron/preload.js.');
  }
  const htmlPath = findEntryHtml();
  if (!htmlPath) {
    throw new Error(
      '[AutoBuilder ValidateWin] No se encontró index.html compilado en "' +
        PREFERRED_WEB_DIR +
        '/", "dist/", "build/" ni en la raíz. El .exe abriría en pantalla negra.'
    );
  }
  const repairedHtml = repairRootAbsolutePaths(htmlPath);
  validateReferencedAssets(htmlPath, repairedHtml);
  console.log('[AutoBuilder ValidateWin] OK: Entrada "' + path.relative(ROOT, htmlPath) + '" y recursos locales validados para ' + TARGET_WIN.toUpperCase() + '.');
}

main();

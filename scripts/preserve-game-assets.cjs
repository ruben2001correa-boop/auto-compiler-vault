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

const OUT_DIR = path.resolve(process.cwd(), 'dist');
const COPY_ROOT = false;
const ASSET_DIRS = [
  "assets",
  "public",
  "images",
  "img",
  "audio",
  "sounds",
  "sfx",
  "music",
  "sprites",
  "textures",
  "models",
  "levels",
  "maps",
  "data",
  "fonts",
  "media",
  "videos",
  "locales",
  "shaders",
  "res",
  "resources",
  "packs",
  "content",
  "static",
  "game",
  ".titan-storage",
  "src/hybrid-board-module",
  "src/titan"
];
const SKIP_ROOT_ENTRIES = new Set([
  'dist',
  'dist',
  'build',
  'dist-electron',
  'dist-apk',
  'build-logs',
  'release',
  'coverage',
  'node_modules',
  '.git',
  '.github',
  '.vite',
  '.bun',
  '.aistudio',
  '.autobuilder',
  '.autobuilder-cache',
  '.gradle',
  '.idea',
  '.vscode',
  '.cache',
  '.turbo',
  '.parcel-cache',
  '.next',
  '__MACOSX',
  '.DS_Store',
  'Thumbs.db',
  'android',
  'ios',
  'electron',
  'scripts',
  'package.json',
  'package-lock.json',
  'bun.lock',
  'bun.lockb',
  'tsconfig.json',
  'android-packaging-state.json',
]);

function copyMissingRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return 0;
  fs.mkdirSync(destDir, { recursive: true });
  let count = 0;
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.aistudio') || entry.name === '__MACOSX' || entry.name === '.DS_Store' || entry.name === 'Thumbs.db') {
      continue;
    }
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
    if (entry.name.startsWith('.') || SKIP_ROOT_ENTRIES.has(entry.name)) continue;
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
  const normalized = String(folder).replace(/^\/+|\/+$/g, '');
  if (!normalized) continue;
  const srcFolder = path.resolve(process.cwd(), normalized);
  if (fs.existsSync(srcFolder) && fs.statSync(srcFolder).isDirectory()) {
    const destFolder =
      normalized === 'public' ? OUT_DIR : path.join(OUT_DIR, normalized);
    copiedCount += copyMissingRecursive(srcFolder, destFolder);
  }
}

console.log('[AutoBuilder] Assets verificados en dist/ (nuevos copiados: ' + copiedCount + ')');

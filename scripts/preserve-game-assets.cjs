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
  ".aistudio",
  ".data",
  "src/assets",
  "src/hybrid-board-module"
];
const SKIP_ROOT_ENTRIES = new Set([
  'dist',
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

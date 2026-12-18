#!/usr/bin/env node
'use strict';

// === [AutoBuilder Guard] Registro de fallos y salida segura ===
const __abFs = require('fs');
const __abPath = require('path');
const { spawnSync } = require('child_process');

const ROOT_DIR = process.cwd();
const __abLogDir = __abPath.resolve(ROOT_DIR, 'build-logs');
const __abLogFile = __abPath.join(__abLogDir, 'npm-install.log');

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
    __abFs.appendFileSync(__abEnsureParentDir(__abLogFile), line, 'utf8');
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

const argv = process.argv.slice(2);
const USE_LEGACY_PEER_DEPS = !argv.includes('--no-legacy-peer-deps');
const CLEAN_NPM_CACHE = !argv.includes('--no-clean-cache');
const MAX_ETARGET_PASSES = 4;

function logLine(msg) {
  const line = String(msg || '');
  console.log(line);
  try {
    __abFs.appendFileSync(__abEnsureParentDir(__abLogFile), line + '\n', 'utf8');
  } catch (_) {}
}

function appendRawLog(text) {
  if (!text) return;
  try {
    __abFs.appendFileSync(__abEnsureParentDir(__abLogFile), String(text) + '\n', 'utf8');
  } catch (_) {}
}

function runNpm(args, quiet = false) {
  const isWin = process.platform === 'win32';
  if (!quiet) {
    logLine('[AutoBuilder npm] Ejecutando: npm ' + args.join(' '));
  }
  const res = spawnSync('npm', args, {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    shell: isWin,
    env: {
      ...process.env,
      npm_config_fund: 'false',
      npm_config_audit: 'false',
    },
    maxBuffer: 64 * 1024 * 1024,
  });

  const out = String(res.stdout || '');
  const err = String(res.stderr || '');
  if (!quiet) {
    if (out) process.stdout.write(out);
    if (err) process.stderr.write(err);
    appendRawLog(out);
    appendRawLog(err);
  }
  const status = typeof res.status === 'number' ? res.status : (res.error ? 1 : 0);
  return {
    status,
    combined: out + '\n' + err + (res.error ? '\n' + res.error.message : ''),
    stdout: out,
    stderr: err,
  };
}

function safeRemove(relPath) {
  const full = __abPath.resolve(ROOT_DIR, relPath);
  if (!__abFs.existsSync(full)) return;
  try {
    __abFs.rmSync(full, { recursive: true, force: true });
  } catch (err) {
    logLine('[AutoBuilder npm] Aviso eliminando ' + relPath + ': ' + (err && err.message ? err.message : err));
  }
}

function backupLockfileAndClean() {
  const lockPath = __abPath.resolve(ROOT_DIR, 'package-lock.json');
  if (__abFs.existsSync(lockPath)) {
    try {
      const backupDest = __abPath.join(__abLogDir, 'package-lock.backup.json');
      __abFs.copyFileSync(lockPath, __abEnsureParentDir(backupDest));
    } catch (_) {}
    safeRemove('package-lock.json');
    logLine('[AutoBuilder npm] package-lock.json desalineado/inválido respaldado y eliminado para resolución limpia.');
  }
  safeRemove('node_modules');
  if (CLEAN_NPM_CACHE) {
    runNpm(['cache', 'clean', '--force'], true);
  }
}

function parseSemverTuple(raw) {
  const m = String(raw || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  if (!m) return null;
  return {
    raw: m[0].replace(/^v/, ''),
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] || '',
  };
}

function compareSemverDesc(a, b) {
  if (a.major !== b.major) return b.major - a.major;
  if (a.minor !== b.minor) return b.minor - a.minor;
  if (a.patch !== b.patch) return b.patch - a.patch;
  if (!a.prerelease && b.prerelease) return -1;
  if (a.prerelease && !b.prerelease) return 1;
  return 0;
}

function queryPublishedVersions(pkgName) {
  const res = runNpm(['view', pkgName, 'versions', '--json'], true);
  if (res.status === 0 && res.stdout.trim()) {
    try {
      const parsed = JSON.parse(res.stdout.trim());
      if (Array.isArray(parsed)) return parsed.map(String);
      if (typeof parsed === 'string' && parsed.trim()) return [parsed.trim()];
    } catch (_) {}
  }
  const single = runNpm(['view', pkgName, 'dist-tags.latest'], true);
  if (single.status === 0 && single.stdout.trim()) {
    return [single.stdout.trim().replace(/^["']|["']$/g, '')];
  }
  return [];
}

function pickCompatibleVersion(versions, badSpec) {
  const parsed = versions.map(parseSemverTuple).filter(Boolean);
  if (parsed.length === 0) return null;

  const wantsPrerelease = /-/.test(badSpec);
  const pool = wantsPrerelease ? parsed : parsed.filter((v) => !v.prerelease);
  const candidates = (pool.length > 0 ? pool : parsed).sort(compareSemverDesc);

  const rangeMatch = String(badSpec || '').match(/(\d+)\.(\d+)\.(\d+)/);
  const majorOnlyMatch = String(badSpec || '').match(/(\d+)/);
  const targetMajor = rangeMatch ? Number(rangeMatch[1]) : (majorOnlyMatch ? Number(majorOnlyMatch[1]) : null);
  const targetMinor = rangeMatch ? Number(rangeMatch[2]) : null;

  if (String(badSpec || '').startsWith('~') && targetMajor !== null && targetMinor !== null) {
    const minorMatch = candidates.find((v) => v.major === targetMajor && v.minor === targetMinor);
    if (minorMatch) return minorMatch.raw;
  }

  if (targetMajor !== null) {
    const majorMatch = candidates.find((v) => v.major === targetMajor);
    if (majorMatch) return majorMatch.raw;
  }

  return candidates[0] ? candidates[0].raw : null;
}

function extractEtargetSpecs(outputText) {
  const found = [];
  const seen = new Set();
  const patterns = [
    /No matching version found for\s+(@?[a-z0-9._-]+(?:\/[a-z0-9._-]+)?)@([^\s,;'"`]+)/gi,
    /notarget\s+(?:No matching version found for\s+)?(@?[a-z0-9._-]+(?:\/[a-z0-9._-]+)?)@([^\s,;'"`]+)/gi,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(outputText)) !== null) {
      const pkg = (m[1] || '').trim();
      const spec = (m[2] || '').trim().replace(/\.+$/, '');
      if (!pkg || !spec) continue;
      const key = pkg + '@' + spec;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ pkg, spec });
    }
  }
  return found;
}

function applyEtargetResolutionToPackageJson(etargetItems) {
  const pkgPath = __abPath.resolve(ROOT_DIR, 'package.json');
  if (!__abFs.existsSync(pkgPath)) return false;

  const rawPkg = __abFs.readFileSync(pkgPath, 'utf8');
  const origBackup = __abPath.join(__abLogDir, 'package.json.orig');
  if (!__abFs.existsSync(origBackup)) {
    try {
      __abFs.writeFileSync(__abEnsureParentDir(origBackup), rawPkg, 'utf8');
    } catch (_) {}
  }

  const pkg = JSON.parse(rawPkg);
  let modified = false;

  for (const { pkg: depName, spec: badSpec } of etargetItems) {
    const versions = queryPublishedVersions(depName);
    const resolved = pickCompatibleVersion(versions, badSpec);
    if (!resolved) {
      logLine('[AutoBuilder ETARGET] No se encontró versión publicada compatible para ' + depName + '@' + badSpec);
      continue;
    }

    const prefix = badSpec.startsWith('~')
      ? '~'
      : (/^\d/.test(badSpec) ? '' : '^');
    const nextDirectSpec = prefix + resolved;
    let updatedDirect = false;

    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      if (pkg[section] && typeof pkg[section] === 'object' && Object.prototype.hasOwnProperty.call(pkg[section], depName)) {
        const prev = pkg[section][depName];
        if (prev !== nextDirectSpec) {
          pkg[section][depName] = nextDirectSpec;
          updatedDirect = true;
          modified = true;
          logLine('[AutoBuilder ETARGET Fix] ' + section + '["' + depName + '"]: "' + prev + '" -> "' + nextDirectSpec + '"');
        }
      }
    }

    if (updatedDirect) {
      if (pkg.overrides && typeof pkg.overrides === 'object' && Object.prototype.hasOwnProperty.call(pkg.overrides, depName)) {
        delete pkg.overrides[depName];
        modified = true;
      }
    } else {
      if (!pkg.overrides || typeof pkg.overrides !== 'object') {
        pkg.overrides = {};
      }
      if (pkg.overrides[depName] !== resolved) {
        pkg.overrides[depName] = resolved;
        modified = true;
        logLine('[AutoBuilder ETARGET Fix] overrides["' + depName + '"] = "' + resolved + '" (reemplaza rango inválido "' + badSpec + '")');
      }
    }
  }

  if (modified) {
    __abFs.writeFileSync(__abEnsureParentDir(pkgPath), JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  }
  return modified;
}

function buildInstallArgs(baseCmd, forceLegacy) {
  const args = [baseCmd];
  if (USE_LEGACY_PEER_DEPS || forceLegacy) {
    args.push('--legacy-peer-deps');
  }
  args.push('--no-audit', '--no-fund');
  return args;
}

function main() {
  __abFs.mkdirSync(__abLogDir, { recursive: true });
  __abFs.writeFileSync(__abEnsureParentDir(__abLogFile), '=== AutoBuilder Safe NPM Install (' + new Date().toISOString() + ') ===\n', 'utf8');

  const pkgJsonPath = __abPath.resolve(ROOT_DIR, 'package.json');
  if (!__abFs.existsSync(pkgJsonPath)) {
    logLine('::error::No se encontró package.json en la raíz del proyecto.');
    process.exit(1);
  }

  const lockPath = __abPath.resolve(ROOT_DIR, 'package-lock.json');
  if (__abFs.existsSync(lockPath)) {
    const ciRes = runNpm(buildInstallArgs('ci', false));
    if (ciRes.status === 0) {
      logLine('[AutoBuilder npm] Dependencias instaladas correctamente con npm ci.');
      process.exit(0);
    }
    logLine('[AutoBuilder npm] npm ci falló (código=' + ciRes.status + '); limpiando lockfile/caché y ejecutando npm install controlado...');
  }

  backupLockfileAndClean();
  let lastRes = runNpm(buildInstallArgs('install', false));
  if (lastRes.status === 0) {
    logLine('[AutoBuilder npm] Dependencias instaladas correctamente con npm install limpio.');
    process.exit(0);
  }

  for (let pass = 1; pass <= MAX_ETARGET_PASSES; pass += 1) {
    const isEtarget = /ETARGET|notarget|No matching version found for/i.test(lastRes.combined);
    const isEresolve = /ERESOLVE|unable to resolve dependency tree|peer dep/i.test(lastRes.combined);

    if (isEtarget) {
      const specs = extractEtargetSpecs(lastRes.combined);
      logLine('[AutoBuilder ETARGET] Intento ' + pass + '/' + MAX_ETARGET_PASSES + ' — paquetes detectados: ' + (specs.map((s) => s.pkg + '@' + s.spec).join(', ') || 'sin coincidencia exacta'));
      if (specs.length > 0 && applyEtargetResolutionToPackageJson(specs)) {
        backupLockfileAndClean();
        lastRes = runNpm(buildInstallArgs('install', true));
        if (lastRes.status === 0) {
          logLine('[AutoBuilder npm] Dependencias instaladas tras recuperación controlada de ETARGET.');
          process.exit(0);
        }
        continue;
      }
    }

    if (isEresolve && !USE_LEGACY_PEER_DEPS) {
      logLine('[AutoBuilder npm] Detectado ERESOLVE; reintentando con --legacy-peer-deps...');
      backupLockfileAndClean();
      lastRes = runNpm(buildInstallArgs('install', true));
      if (lastRes.status === 0) {
        logLine('[AutoBuilder npm] Dependencias instaladas con --legacy-peer-deps.');
        process.exit(0);
      }
      continue;
    }

    break;
  }

  logLine('::error::[AutoBuilder npm] No se pudieron instalar las dependencias tras recuperación controlada. Revisa build-logs/npm-install.log.');
  process.exit(lastRes.status || 1);
}

main();

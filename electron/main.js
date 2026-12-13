const { app, BrowserWindow, Menu, ipcMain, dialog, shell, powerSaveBlocker } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const path = require('path');

const IS_WIN7_BUILD = true;
const sysVersion =
  typeof process.getSystemVersion === 'function' ? process.getSystemVersion() : '';
const IS_WIN7_RUNTIME = process.platform === 'win32' && /^6\.1\b/.test(sysVersion);
const ENABLE_WIN7_COMPAT = IS_WIN7_BUILD || IS_WIN7_RUNTIME;
const FORCE_SW_FALLBACK =
  process.argv.includes('--ab-sw-fallback') || process.env.AB_SW_FALLBACK === '1';

if (FORCE_SW_FALLBACK) {
  try {
    app.disableHardwareAcceleration();
  } catch (_) {}
}

if (process.platform === 'linux') {
  try {
    if (app && app.commandLine) {
      app.commandLine.appendSwitch('no-sandbox');
    }
  } catch (_) {}
}

// Evita que Chromium suspenda Web Workers, temporizadores o subidas cuando la ventana está minimizada o en segundo plano
const backgroundSwitches = [
  ['disable-background-timer-throttling'],
  ['disable-renderer-backgrounding'],
  ['disable-backgrounding-occluded-windows'],
  ['disable-features', 'CalculateNativeWinOcclusion'],
];
for (const args of backgroundSwitches) {
  try {
    if (app && app.commandLine) {
      if (args.length > 1) {
        app.commandLine.appendSwitch(args[0], args[1]);
      } else {
        app.commandLine.appendSwitch(args[0]);
      }
    }
  } catch (_) {}
}

if (FORCE_SW_FALLBACK) {
  const swSwitches = [
    ['disable-gpu'],
    ['disable-gpu-compositing'],
    ['use-gl', 'swiftshader'],
    ['enable-unsafe-swiftshader'],
    ['no-sandbox'],
    ['disable-gpu-sandbox'],
  ];
  for (const args of swSwitches) {
    try {
      if (app && app.commandLine) {
        if (args.length > 1) {
          app.commandLine.appendSwitch(args[0], args[1]);
        } else {
          app.commandLine.appendSwitch(args[0]);
        }
      }
    } catch (_) {}
  }
}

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
    ...(FORCE_SW_FALLBACK
      ? []
      : [
          ['use-gl', 'angle'],
          ['use-angle', 'd3d11'],
        ]),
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
      if (/^https:\/\/(api\.github\.com|github\.com|[^/]+\.githubusercontent\.com|[^/]+\.blob\.core\.windows\.net|localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(String(url || ''))) {
        event.preventDefault();
        callback(true);
        return;
      }
      callback(false);
    });
  } catch (_) {}
}

let swRelaunchTriggered = false;
app.on('child-process-gone', (_event, details) => {
  if (
    details &&
    details.type === 'GPU' &&
    !FORCE_SW_FALLBACK &&
    !swRelaunchTriggered &&
    details.reason !== 'clean-exit'
  ) {
    swRelaunchTriggered = true;
    try {
      const nextArgs = process.argv.slice(1).filter((a) => a !== '--ab-sw-fallback');
      nextArgs.push('--ab-sw-fallback');
      app.relaunch({ args: nextArgs });
      app.exit(0);
    } catch (_) {}
  }
});

const activeSaveSessions = new Map();
const userApprovedPaths = new Set();
let activePowerSaveBlockerId = null;
let mainWindowRef = null;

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
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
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
    .replace(/[\u200B-\u200D\uFEFF\0\r\n]/g, '')
    .trim();
  if (
    (clean.startsWith('"') && clean.endsWith('"')) ||
    (clean.startsWith("'") && clean.endsWith("'"))
  ) {
    clean = clean.slice(1, -1).trim();
  }
  return clean.replace(/\//g, '\\');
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
  const prog = process.env.PROGRAMFILES || 'C:\\Program Files';
  const prog86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
  const userProf = process.env.USERPROFILE || '';
  const candidates = [
    { id: 'supermium', label: 'Supermium', exePath: path.join(localApp, 'Supermium', 'Application', 'chrome.exe') },
    { id: 'supermium', label: 'Supermium', exePath: path.join(prog, 'Supermium', 'Application', 'chrome.exe') },
    { id: 'supermium', label: 'Supermium', exePath: path.join(prog86, 'Supermium', 'Application', 'chrome.exe') },
    { id: 'supermium', label: 'Supermium', exePath: 'C:\\Supermium\\chrome.exe' },
    { id: 'r3dfox', label: 'r3dfox', exePath: path.join(prog, 'r3dfox', 'r3dfox.exe') },
    { id: 'r3dfox', label: 'r3dfox', exePath: path.join(prog86, 'r3dfox', 'r3dfox.exe') },
    { id: 'r3dfox', label: 'r3dfox', exePath: path.join(localApp, 'r3dfox', 'r3dfox.exe') },
    { id: 'r3dfox', label: 'r3dfox', exePath: path.join(userProf, 'Desktop', 'r3dfox', 'r3dfox.exe') },
    { id: 'r3dfox', label: 'r3dfox', exePath: 'C:\\r3dfox\\r3dfox.exe' },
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
            const cleanedVal = v.replace(/[\r\n\0]+/g, '').trim();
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
      if (/\.exe$/i.test(resolved) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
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
      const rawName = path.basename(String(payload?.defaultFileName || 'archivo-compilado.bin').replace(/[\0<>:"|?*]+/g, '_'));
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

  ipcMain.handle('autobuilder:set-background-task', async (_event, payload) => {
    const active = Boolean(payload && payload.active);
    if (active) {
      if (activePowerSaveBlockerId === null || !powerSaveBlocker.isStarted(activePowerSaveBlockerId)) {
        activePowerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension');
      }
      if (mainWindowRef && !mainWindowRef.isDestroyed()) {
        const pct = typeof payload?.progressPercent === 'number'
          ? Math.max(0, Math.min(1, payload.progressPercent / 100))
          : 2;
        try {
          mainWindowRef.setProgressBar(pct >= 0 ? pct : 2);
        } catch (_) {}
      }
      return { ok: true, active: true, blockerId: activePowerSaveBlockerId };
    }

    if (activePowerSaveBlockerId !== null) {
      try {
        if (powerSaveBlocker.isStarted(activePowerSaveBlockerId)) {
          powerSaveBlocker.stop(activePowerSaveBlockerId);
        }
      } catch (_) {}
      activePowerSaveBlockerId = null;
    }
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      try {
        mainWindowRef.setProgressBar(-1);
      } catch (_) {}
    }
    return { ok: true, active: false, blockerId: null };
  });
}

function getAppEntryCandidates() {
  return [
    path.join(__dirname, '../dist/index.html'),
    path.join(__dirname, '../dist/index.html'),
    path.join(__dirname, '../build/index.html'),
    path.join(__dirname, '../index.html'),
    process.resourcesPath ? path.join(process.resourcesPath, 'dist/index.html') : '',
    process.resourcesPath ? path.join(process.resourcesPath, 'app.asar', 'dist/index.html') : '',
  ].filter(Boolean);
}

function buildRecoveryHtmlDataUrl(reasonText, candidatesTried) {
  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Win7 Bridge Studio — Diagnóstico de Arranque</title><style>body{margin:0;font-family:Segoe UI,Arial,sans-serif;background:#0B101B;color:#E2E8F0;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px}main{max-width:620px;background:#11192A;border:1px solid #1E293B;border-radius:12px;padding:24px}h1{margin:0 0 12px;font-size:18px;color:#00E5FF}p{font-size:13px;line-height:1.55;color:#CBD5E1}pre{background:#080C14;padding:12px;border-radius:8px;overflow:auto;font-size:11px;color:#94A3B8}button{margin-top:12px;background:#00E5FF;color:#041019;border:0;border-radius:8px;padding:9px 14px;font-weight:700;cursor:pointer}</style></head><body><main><h1>Protección Anti-Pantalla Negra activada</h1><p>' +
    esc(reasonText) +
    '</p><pre>' +
    esc((candidatesTried || []).join('\n')) +
    '</pre><button onclick="location.reload()">Reintentar carga</button></main></body></html>';
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

function createMainWindow() {
  Menu.setApplicationMenu(null);

  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    show: false,
    title: 'Win7 Bridge Studio',
    icon: path.join(__dirname, 'icon.png'),
    maximizable: true,
    fullscreenable: true,
    autoHideMenuBar: true,
    backgroundColor: '#0B101B',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      backgroundThrottling: false,
    },
  });
  mainWindowRef = mainWindow;

  const ensureShownTimer = setTimeout(() => {
    if (!mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  }, 3500);

  mainWindow.once('ready-to-show', () => {
    clearTimeout(ensureShownTimer);
    if (!mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    }
  });

  const candidates = getAppEntryCandidates();
  let candidateIdx = candidates.findIndex((p) => {
    try {
      return fs.existsSync(p);
    } catch {
      return false;
    }
  });

  let rendererCrashCount = 0;
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDesc, validatedUrl, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || mainWindow.isDestroyed()) return;
    const nextIdx = candidates.findIndex((p, idx) => {
      if (idx <= candidateIdx) return false;
      try {
        return fs.existsSync(p);
      } catch {
        return false;
      }
    });
    if (nextIdx !== -1) {
      candidateIdx = nextIdx;
      void mainWindow.loadFile(candidates[nextIdx]);
      return;
    }
    void mainWindow.loadURL(
      buildRecoveryHtmlDataUrl(
        'No se pudo cargar la interfaz (' + errorDesc + ' · ' + validatedUrl + ').',
        candidates
      )
    );
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (!details || details.reason === 'clean-exit' || mainWindow.isDestroyed()) return;
    rendererCrashCount += 1;
    if (rendererCrashCount >= 2 && !FORCE_SW_FALLBACK && !swRelaunchTriggered) {
      swRelaunchTriggered = true;
      try {
        const nextArgs = process.argv.slice(1).filter((a) => a !== '--ab-sw-fallback');
        nextArgs.push('--ab-sw-fallback');
        app.relaunch({ args: nextArgs });
        app.exit(0);
        return;
      } catch (_) {}
    }
    if (candidateIdx >= 0 && candidates[candidateIdx]) {
      void mainWindow.loadFile(candidates[candidateIdx]);
    }
  });

  mainWindow.on('closed', () => {
    clearTimeout(ensureShownTimer);
    if (mainWindowRef === mainWindow) {
      mainWindowRef = null;
    }
  });

  if (candidateIdx >= 0) {
    void mainWindow.loadFile(candidates[candidateIdx]);
  } else {
    void mainWindow.loadURL(
      buildRecoveryHtmlDataUrl(
        'No se encontró index.html dentro del paquete empaquetado. Verifica que dist/index.html haya sido compilado antes de crear el .exe.',
        candidates
      )
    );
  }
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

app.on('will-quit', () => {
  if (activePowerSaveBlockerId !== null) {
    try {
      if (powerSaveBlocker.isStarted(activePowerSaveBlockerId)) {
        powerSaveBlocker.stop(activePowerSaveBlockerId);
      }
    } catch (_) {}
    activePowerSaveBlockerId = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

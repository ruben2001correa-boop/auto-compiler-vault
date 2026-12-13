const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { app, BrowserWindow, ipcMain, shell } = require('electron');

function esWindows7() {
  if (os.platform() !== 'win32') return false;
  const rel = os.release() || '';
  return rel === '6.1' || rel.startsWith('6.1.');
}

function esWindowsLegacySinD3D11_1() {
  if (os.platform() !== 'win32') return false;
  const parts = String(os.release() || '').split('.');
  const major = Number(parts[0] || 0);
  return major > 0 && major < 10;
}

const ES_WIN7_DETECTADO = esWindows7();
const DESACTIVAR_GPU_POR_ENTORNO =
  ES_WIN7_DETECTADO ||
  esWindowsLegacySinD3D11_1() ||
  process.argv.includes('--disable-gpu') ||
  fs.existsSync('C:\\Program Files\\Win7Bridge\\config\\win7_gpu_safe.flag') ||
  fs.existsSync('C:\\ProgramData\\Win7Bridge\\config\\win7_gpu_safe.flag');

// ============================================================================
// Blindaje para Windows 7 SP1 (6.1.*) y hardware antiguo (Intel Core2 Duo / GPU
// sin Direct3D 11.1 ni WebGL2): detecta Windows 7 y ejecuta
// app.disableHardwareAcceleration() + composición SwiftShader ANTES de ready.
// ============================================================================
if (DESACTIVAR_GPU_POR_ENTORNO) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  app.commandLine.appendSwitch('disable-direct-composition');
  app.commandLine.appendSwitch('use-gl', 'angle');
  app.commandLine.appendSwitch('use-angle', 'swiftshader-webgl');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  app.commandLine.appendSwitch(
    'disable-features',
    'Vulkan,DirectComposition,CalculateNativeWinOcclusion,HardwareMediaKeyHandling'
  );
}

let mainWindow = null;
let perfilesWatcher = null;
let watchDebounceTimer = null;
let lastLoadedMtimeMs = 0;
let lastLoadedHash = '';

const PROCESOS_EXCLUIDOS_SEGURIDAD = new Set([
  'ntoskrnl.exe',
  'ntkrnlpa.exe',
  'hal.dll',
  'winload.exe',
  'winload.efi',
  'csrss.exe',
  'winlogon.exe',
  'lsass.exe',
  'services.exe',
  'smss.exe',
  'dwm.exe',
  'explorer.exe',
  'svchost.exe',
  'wininit.exe',
  'vgtray.exe',
  'vgc.exe',
  'valorant.exe',
  'valorant-win64-shipping.exe',
  'leagueclient.exe',
  'league of legends.exe',
  'easyanticheat.exe',
  'easyanticheat_eos.exe',
  'beservice.exe',
  'bedaisy.exe',
  'battleye.exe',
  'faceitclient.exe',
  'xhunter1.exe',
]);

function normalizarRutaExe(ruta) {
  let norm = String(ruta || '')
    .trim()
    .replace(/^"+|"+$/g, '')
    .replace(/\//g, '\\')
    .toLowerCase();
  if (norm.startsWith('\\\\?\\')) {
    norm = norm.slice(4);
  }
  return norm.trim();
}

function esRutaSeguraModoUsuario(ruta) {
  const norm = normalizarRutaExe(ruta);
  if (!norm) return false;
  if (
    norm === 'c:\\windows' ||
    norm.startsWith('c:\\windows\\') ||
    norm.includes('\\windows\\system32\\') ||
    norm.includes('\\windows\\syswow64\\')
  ) {
    return false;
  }
  const base = path.win32.basename(norm);
  if (!base || base.endsWith('.sys') || PROCESOS_EXCLUIDOS_SEGURIDAD.has(base)) {
    return false;
  }
  return true;
}

function obtenerRutasPerfilesCandidatas() {
  const rawCandidates = [
    'C:\\Program Files\\Win7Bridge\\config\\perfiles.json',
    process.env.ProgramW6432
      ? path.join(process.env.ProgramW6432, 'Win7Bridge', 'config', 'perfiles.json')
      : null,
    process.env.ProgramFiles
      ? path.join(process.env.ProgramFiles, 'Win7Bridge', 'config', 'perfiles.json')
      : null,
    process.env.ProgramData
      ? path.join(process.env.ProgramData, 'Win7Bridge', 'config', 'perfiles.json')
      : null,
    'C:\\ProgramData\\Win7Bridge\\config\\perfiles.json',
  ].filter(Boolean);

  const vistas = [];
  for (const cand of rawCandidates) {
    const low = cand.toLowerCase();
    if (!low.includes('\\windows\\') && !vistas.some((x) => x.toLowerCase() === low)) {
      vistas.push(cand);
    }
  }
  return vistas;
}

function resolverRutaPerfilesLectura() {
  const candidatas = obtenerRutasPerfilesCandidatas();
  for (const p of candidatas) {
    try {
      if (fs.existsSync(p)) {
        return p;
      }
    } catch {
      // Continuar con ruta alternativa
    }
  }
  return candidatas[0];
}

function normalizarDocumentoPerfiles(rawDoc) {
  const ahora = Math.floor(Date.now() / 1000);
  const srcProgramas =
    rawDoc && typeof rawDoc === 'object' && rawDoc.programas && typeof rawDoc.programas === 'object'
      ? rawDoc.programas
      : {};
  const programasLimpios = {};
  const clavesOrdenadas = Object.keys(srcProgramas).sort((a, b) =>
    normalizarRutaExe(a).localeCompare(normalizarRutaExe(b))
  );

  for (const rawKey of clavesOrdenadas) {
    const clave = normalizarRutaExe(rawKey);
    if (!esRutaSeguraModoUsuario(clave)) continue;
    const entry = srcProgramas[rawKey] || {};
    programasLimpios[clave] = {
      ruta_original:
        typeof entry.ruta_original === 'string' && entry.ruta_original.trim()
          ? entry.ruta_original.trim()
          : rawKey,
      activo: typeof entry.activo === 'boolean' ? entry.activo : true,
      simular_version: typeof entry.simular_version === 'boolean' ? entry.simular_version : true,
      modo_caja: typeof entry.modo_caja === 'boolean' ? entry.modo_caja : false,
      heredar_hijos: typeof entry.heredar_hijos === 'boolean' ? entry.heredar_hijos : true,
      reporte_fuerte: typeof entry.reporte_fuerte === 'boolean' ? entry.reporte_fuerte : false,
      actualizado_en_unix:
        typeof entry.actualizado_en_unix === 'number' && Number.isFinite(entry.actualizado_en_unix)
          ? Math.floor(entry.actualizado_en_unix)
          : ahora,
    };
  }

  return {
    version: 1,
    actualizado_en_unix:
      rawDoc && typeof rawDoc.actualizado_en_unix === 'number' && Number.isFinite(rawDoc.actualizado_en_unix)
        ? Math.floor(rawDoc.actualizado_en_unix)
        : ahora,
    programas: programasLimpios,
  };
}

function leerPerfilesDesdeDisco() {
  const ruta = resolverRutaPerfilesLectura();
  try {
    if (!fs.existsSync(ruta)) {
      return {
        ok: true,
        ruta,
        existe: false,
        mtimeMs: 0,
        hash: '',
        data: normalizarDocumentoPerfiles(null),
      };
    }
    const stat = fs.statSync(ruta);
    const rawText = fs.readFileSync(ruta, 'utf8');
    if (!rawText.trim()) {
      return {
        ok: false,
        ruta,
        existe: true,
        mtimeMs: stat.mtimeMs,
        error: 'Archivo temporalmente vacío',
      };
    }
    const parsed = JSON.parse(rawText);
    const data = normalizarDocumentoPerfiles(parsed);
    const hash = crypto.createHash('sha1').update(rawText).digest('hex');
    lastLoadedMtimeMs = stat.mtimeMs;
    lastLoadedHash = hash;
    return {
      ok: true,
      ruta,
      existe: true,
      mtimeMs: stat.mtimeMs,
      hash,
      data,
    };
  } catch (err) {
    return {
      ok: false,
      ruta,
      existe: false,
      mtimeMs: 0,
      error: err ? String(err.message || err) : 'Error leyendo perfiles.json',
    };
  }
}

function escribirArchivoAtomicoSync(targetPath, textContent) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `perfiles.json.tmp.${process.pid}.${Date.now()}`);
  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeFileSync(fd, textContent, 'utf8');
    try {
      fs.fsyncSync(fd);
    } catch {
      // Algunos volúmenes no requieren fsync estricto
    }
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, targetPath);
}

function guardarPerfilesEnDisco(rawDoc) {
  const doc = normalizarDocumentoPerfiles(rawDoc);
  doc.actualizado_en_unix = Math.floor(Date.now() / 1000);
  const payload = `${JSON.stringify(doc, null, 2)}\n`;
  const candidatas = obtenerRutasPerfilesCandidatas();

  let ultimoError = null;
  for (const destino of candidatas) {
    try {
      escribirArchivoAtomicoSync(destino, payload);
      const stat = fs.statSync(destino);
      lastLoadedMtimeMs = stat.mtimeMs;
      lastLoadedHash = crypto.createHash('sha1').update(payload).digest('hex');
      iniciarVigíaPerfiles(path.dirname(destino));
      return {
        ok: true,
        ruta: destino,
        existe: true,
        mtimeMs: stat.mtimeMs,
        hash: lastLoadedHash,
        data: doc,
      };
    } catch (err) {
      ultimoError = err;
    }
  }

  return {
    ok: false,
    ruta: candidatas[0],
    existe: false,
    mtimeMs: 0,
    error: ultimoError ? String(ultimoError.message || ultimoError) : 'Sin permisos de escritura en config\\',
  };
}

function emitirSiCambioPerfiles(forzarEnFoco = false) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const res = leerPerfilesDesdeDisco();
  if (!res.ok) return;
  if (forzarEnFoco || res.mtimeMs !== lastLoadedMtimeMs || res.hash !== lastLoadedHash) {
    mainWindow.webContents.send('win7:perfiles:actualizado', {
      ...res,
      origen: forzarEnFoco ? 'focus' : 'fs_watch',
    });
  }
}

function detenerVigíaPerfiles() {
  if (watchDebounceTimer) {
    clearTimeout(watchDebounceTimer);
    watchDebounceTimer = null;
  }
  if (perfilesWatcher) {
    try {
      perfilesWatcher.close();
    } catch {
      // Ignorar al cerrar
    }
    perfilesWatcher = null;
  }
}

function iniciarVigíaPerfiles(dirOverride) {
  const configDir = dirOverride || path.dirname(resolverRutaPerfilesLectura());
  try {
    if (!fs.existsSync(configDir)) {
      return;
    }
    detenerVigíaPerfiles();
    perfilesWatcher = fs.watch(configDir, { persistent: false }, (_eventType, filename) => {
      if (filename && String(filename).toLowerCase().includes('.tmp.')) {
        return;
      }
      if (watchDebounceTimer) {
        clearTimeout(watchDebounceTimer);
      }
      watchDebounceTimer = setTimeout(() => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const previoHash = lastLoadedHash;
        const previoMtime = lastLoadedMtimeMs;
        const res = leerPerfilesDesdeDisco();
        if (res.ok && (res.hash !== previoHash || res.mtimeMs !== previoMtime)) {
          mainWindow.webContents.send('win7:perfiles:actualizado', {
            ...res,
            origen: 'fs_watch',
          });
        }
      }, 220);
    });
  } catch {
    // Si la carpeta aún no existe o no admite fs.watch, el evento focus mantiene la sincronización sin consumir CPU.
  }
}

// Evita múltiples instancias colgadas bloqueando caché o dejando procesos fantasma.
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
  }
});

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildDiagnosticHtml(titulo, detalle, rutasProbadas) {
  const listaRutas =
    rutasProbadas && rutasProbadas.length > 0
      ? `\n\nRutas comprobadas:\n- ${rutasProbadas.join('\n- ')}`
      : '';
  const body = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Win7 Bridge Studio — Diagnóstico</title>
</head>
<body style="margin:0;background:#f8fafc;color:#0f172a;font-family:'Segoe UI',system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;box-sizing:border-box;">
  <div style="max-width:620px;width:100%;background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;padding:24px;">
    <h1 style="margin:0 0 8px 0;font-size:18px;color:#0f172a;">${escapeHtml(titulo)}</h1>
    <p style="margin:0 0 14px 0;font-size:13px;color:#475569;line-height:1.5;">
      La ventana inició en modo seguro por software (sin GPU) para evitar pantallas negras en Windows 7, pero ocurrió un problema al cargar la interfaz.
    </p>
    <pre style="margin:0 0 16px 0;padding:12px;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;color:#991b1b;font-family:Consolas,monospace;font-size:12px;white-space:pre-wrap;word-break:break-word;">${escapeHtml(detalle + listaRutas)}</pre>
    <button onclick="window.location.reload()" style="padding:8px 14px;border:none;border-radius:6px;background:#1d4ed8;color:#ffffff;font-size:12px;font-weight:600;cursor:pointer;">
      Reintentar carga
    </button>
  </div>
</body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(body)}`;
}

function resolveDistEntry() {
  const candidates = [
    path.join(__dirname, '..', 'dist', 'index.html'),
    path.join(app.getAppPath(), 'dist', 'index.html'),
    path.join(process.resourcesPath || '', 'dist', 'index.html'),
    path.join(process.resourcesPath || '', 'app.asar', 'dist', 'index.html'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return { foundPath: candidate, candidates };
      }
    } catch {
      // Probar siguiente ruta candidata
    }
  }
  return { foundPath: null, candidates };
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'Win7 Bridge Studio',
    // Fondo claro explícito: nunca pinta negro mientras carga el bundle en Core2 Duo.
    backgroundColor: '#f8fafc',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  const revealTimer = setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  }, 2500);

  mainWindow.once('ready-to-show', () => {
    clearTimeout(revealTimer);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on('focus', () => {
    iniciarVigíaPerfiles();
    emitirSiCambioPerfiles(true);
  });

  mainWindow.on('closed', () => {
    clearTimeout(revealTimer);
    detenerVigíaPerfiles();
    mainWindow = null;
  });

  iniciarVigíaPerfiles();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || !mainWindow || mainWindow.isDestroyed()) return;
    if (String(validatedURL || '').startsWith('data:text/html')) return;
    const htmlUrl = buildDiagnosticHtml(
      'Error al cargar la interfaz de Win7 Bridge Studio',
      `Código: ${errorCode} (${errorDescription})\nURL: ${validatedURL || 'desconocida'}`,
      []
    );
    mainWindow.loadURL(htmlUrl).catch(() => {});
    mainWindow.show();
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const htmlUrl = buildDiagnosticHtml(
      'Proceso visual interrumpido en Windows 7',
      `Motivo: ${details.reason} (código ${details.exitCode}).\nSe activó la recuperación automática para evitar ventana en negro.`,
      []
    );
    mainWindow.loadURL(htmlUrl).catch(() => {});
    mainWindow.show();
  });

  const devUrl = !app.isPackaged ? process.env.VITE_DEV_SERVER_URL : '';
  if (devUrl) {
    mainWindow.loadURL(devUrl).catch(() => {});
    return;
  }

  const { foundPath, candidates } = resolveDistEntry();
  if (foundPath) {
    mainWindow.loadFile(foundPath).catch((err) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow
          .loadURL(
            buildDiagnosticHtml(
              'No se pudo abrir dist/index.html',
              err ? String(err) : 'Error de lectura de archivo local.',
              candidates
            )
          )
          .catch(() => {});
        mainWindow.show();
      }
    });
  } else {
    mainWindow
      .loadURL(
        buildDiagnosticHtml(
          'Falta compilar el paquete visual (dist/index.html)',
          'No se encontró dist/index.html en el ejecutable empaquetado. Ejecuta "npm run build" antes de generar el .exe.',
          candidates
        )
      )
      .catch(() => {});
    mainWindow.show();
  }
}

app.on('child-process-gone', (_event, details) => {
  // Evita bloqueos silenciosos si el subproceso GPU/utility termina inesperadamente
  if (details.type === 'GPU' && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
  }
});

function detectarNavegadoresChromium() {
  const bases = [
    process.env.ProgramW6432,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA,
  ].filter(Boolean);

  const candidatos = [
    { id: 'chrome', nombre: 'Google Chrome', rel: ['Google', 'Chrome', 'Application', 'chrome.exe'] },
    { id: 'msedge', nombre: 'Microsoft Edge', rel: ['Microsoft', 'Edge', 'Application', 'msedge.exe'] },
    {
      id: 'brave',
      nombre: 'Brave Browser',
      rel: ['BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'],
    },
    { id: 'opera', nombre: 'Opera', rel: ['Programs', 'Opera', 'opera.exe'] },
    { id: 'vivaldi', nombre: 'Vivaldi', rel: ['Vivaldi', 'Application', 'vivaldi.exe'] },
  ];

  const encontrados = [];
  const vistos = new Set();

  for (const item of candidatos) {
    for (const base of bases) {
      const fullPath = path.join(base, ...item.rel);
      const norm = normalizarRutaExe(fullPath);
      if (!vistos.has(norm) && fs.existsSync(fullPath)) {
        vistos.add(norm);
        encontrados.push({ id: item.id, nombre: item.nombre, ruta: fullPath });
      }
    }
  }

  return encontrados;
}

function crearLanzadorChromiumBat(navegador) {
  const dirs = [
    'C:\\Program Files\\Win7Bridge\\lanzadores',
    process.env.ProgramData
      ? path.join(process.env.ProgramData, 'Win7Bridge', 'lanzadores')
      : 'C:\\ProgramData\\Win7Bridge\\lanzadores',
  ];

  for (const dir of dirs) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const batPath = path.join(dir, `lanzar_${navegador.id}_sin_gpu.bat`);
      const content = [
        '@echo off',
        `echo Iniciando ${navegador.nombre} en modo compatible Windows 7 (--disable-gpu)...`,
        `start "" "${navegador.ruta}" --disable-gpu --disable-gpu-compositing --disable-direct-composition --ignore-gpu-blocklist`,
        '',
      ].join('\r\n');
      fs.writeFileSync(batPath, content, 'utf8');
      return batPath;
    } catch (_err) {
      // Intenta la ruta alternativa en ProgramData si Program Files requiere elevación
    }
  }
  return null;
}

function obtenerRutasFuentesEmpaquetadas() {
  const candidatas = [
    process.resourcesPath ? path.join(process.resourcesPath, 'assets', 'fonts') : null,
    process.resourcesPath ? path.join(process.resourcesPath, 'win7-bridge', 'fonts') : null,
    process.resourcesPath
      ? path.join(process.resourcesPath, 'app.asar.unpacked', 'assets', 'fonts')
      : null,
    path.join(__dirname, '..', 'assets', 'fonts'),
    'C:\\Program Files\\Win7Bridge\\assets\\fonts',
    'C:\\Program Files\\Win7Bridge\\fonts',
  ].filter(Boolean);

  const disponibles = [];
  for (const dir of candidatas) {
    try {
      if (fs.existsSync(dir)) {
        disponibles.push(dir);
      }
    } catch (_err) {
      // ignora rutas inaccesibles
    }
  }
  return disponibles;
}

function listarFuentesNotoDetectadas() {
  const archivosObjetivo = ['NotoColorEmoji.ttf', 'NotoSansSymbols2-Regular.ttf'];
  const dirs = obtenerRutasFuentesEmpaquetadas();
  const encontradas = [];
  for (const archivo of archivosObjetivo) {
    const dirMatch = dirs.find((d) => fs.existsSync(path.join(d, archivo)));
    if (dirMatch) {
      encontradas.push({ archivo, ruta: path.join(dirMatch, archivo) });
    }
  }
  return encontradas;
}

function buscarWin7AgenteLocalExe() {
  const candidatas = [
    process.resourcesPath
      ? path.join(process.resourcesPath, 'win7-bridge', 'win7_agente_local.exe')
      : null,
    path.join(__dirname, '..', 'build-artifacts', 'win7-bridge', 'win7_agente_local.exe'),
    'C:\\Program Files\\Win7Bridge\\win7_agente_local.exe',
    process.env.ProgramW6432
      ? path.join(process.env.ProgramW6432, 'Win7Bridge', 'win7_agente_local.exe')
      : null,
    process.env.ProgramFiles
      ? path.join(process.env.ProgramFiles, 'Win7Bridge', 'win7_agente_local.exe')
      : null,
    'C:\\ProgramData\\Win7Bridge\\win7_agente_local.exe',
  ].filter(Boolean);

  for (const exe of candidatas) {
    try {
      if (fs.existsSync(exe)) {
        return exe;
      }
    } catch (_err) {
      // continúa
    }
  }
  return null;
}

function resolverDirBaseWin7BridgeEscritura() {
  const candidatas = [
    'C:\\Program Files\\Win7Bridge',
    process.env.ProgramW6432 ? path.join(process.env.ProgramW6432, 'Win7Bridge') : null,
    process.env.ProgramData ? path.join(process.env.ProgramData, 'Win7Bridge') : null,
    'C:\\ProgramData\\Win7Bridge',
  ].filter(Boolean);

  for (const base of candidatas) {
    try {
      const logsDir = path.join(base, 'logs');
      fs.mkdirSync(logsDir, { recursive: true });
      const probe = path.join(logsDir, `.probe_gpu_${process.pid}`);
      fs.writeFileSync(probe, '1', 'utf8');
      fs.unlinkSync(probe);
      return base;
    } catch {
      // Probar ruta alternativa en ProgramData si Program Files requiere elevación
    }
  }
  return 'C:\\ProgramData\\Win7Bridge';
}

function registrarLogOptimizacion(linea) {
  try {
    const base = resolverDirBaseWin7BridgeEscritura();
    const logPath = path.join(base, 'logs', 'optimizacion.log');
    const ts = Math.floor(Date.now() / 1000);
    fs.appendFileSync(logPath, `[t=${ts}][chrome_gpu] ${linea}\n`, 'utf8');
    return logPath;
  } catch {
    return 'C:\\Program Files\\Win7Bridge\\logs\\optimizacion.log';
  }
}

function obtenerRutaChromeLocalState() {
  const localAppData =
    process.env.LOCALAPPDATA ||
    (process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'AppData', 'Local') : '');
  if (!localAppData) return null;
  return path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Local State');
}

function leerEstadoChromeGpuLocal() {
  const localStatePath = obtenerRutaChromeLocalState();
  if (!localStatePath || !fs.existsSync(localStatePath)) {
    return { existeLocalState: false, gpuDesactivada: false };
  }
  try {
    const raw = fs.readFileSync(localStatePath, 'utf8');
    const json = JSON.parse(raw);
    const desactivada =
      Boolean(json && json.hardware_acceleration_mode && json.hardware_acceleration_mode.enabled === false);
    return { existeLocalState: true, gpuDesactivada: desactivada };
  } catch {
    return { existeLocalState: true, gpuDesactivada: false };
  }
}

function execFilePromise(cmd, args, timeout = 15000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
        error: err ? String(err.message || err) : '',
      });
    });
  });
}

async function verificarChromeAbiertoWin32() {
  if (os.platform() !== 'win32') return false;
  const res = await execFilePromise('tasklist', ['/FI', 'IMAGENAME eq chrome.exe', '/NH'], 8000);
  return res.stdout.toLowerCase().includes('chrome.exe');
}

async function cerrarChromeControladoWin32() {
  if (!(await verificarChromeAbiertoWin32())) {
    return { cerrado: false, sigueAbierto: false };
  }
  registrarLogOptimizacion('chrome.exe en ejecución; solicitando cierre ordenado (taskkill /IM chrome.exe /T).');
  await execFilePromise('taskkill', ['/IM', 'chrome.exe', '/T'], 10000);
  for (let i = 0; i < 7; i += 1) {
    await new Promise((r) => setTimeout(r, 500));
    if (!(await verificarChromeAbiertoWin32())) {
      registrarLogOptimizacion('chrome.exe cerrado de forma ordenada.');
      return { cerrado: true, sigueAbierto: false };
    }
  }
  return { cerrado: false, sigueAbierto: true };
}

function ejecutarAgenteConArgs(args) {
  return new Promise((resolve) => {
    if (os.platform() !== 'win32') {
      resolve({
        ok: false,
        error: 'Esta acción solo se ejecuta en Windows.',
      });
      return;
    }

    const agenteExe = buscarWin7AgenteLocalExe();
    if (!agenteExe) {
      resolve({
        ok: false,
        noEncontrado: true,
        requiereBat: true,
        error: 'No se encontró win7_agente_local.exe en recursos o Program Files.',
      });
      return;
    }

    execFile(agenteExe, args, { windowsHide: true, timeout: 25000 }, (err, stdout, stderr) => {
      if (err) {
        const errTxt = String(stderr || err.message || err).trim();
        resolve({
          ok: false,
          requiereElevacion: !errTxt.includes('CHROME_ABIERTO'),
          chromeAbierto: errTxt.includes('CHROME_ABIERTO'),
          agenteExe,
          stdout: String(stdout || ''),
          error: errTxt,
        });
        return;
      }
      resolve({
        ok: true,
        agenteExe,
        stdout: String(stdout || '').trim(),
      });
    });
  });
}

function ejecutarAgenteFuentes(subcomando) {
  return ejecutarAgenteConArgs([subcomando]);
}

async function repararChromeGpuHandler(opts = {}) {
  if (os.platform() !== 'win32') {
    return {
      ok: false,
      error: 'La modificación de Chrome Local State solo se ejecuta en Windows.',
    };
  }

  const cerrarChrome = Boolean(opts && opts.cerrarChrome);
  const usarPoliticaHkcu = Boolean(opts && opts.usarPoliticaHkcu);

  const abierto = await verificarChromeAbiertoWin32();
  if (abierto && !cerrarChrome) {
    return {
      ok: false,
      chromeAbierto: true,
      error:
        'Google Chrome (chrome.exe) está abierto. Ciérralo antes de continuar (o pulsa "Cerrar chrome.exe y reparar") para evitar que sobrescriba Local State al cerrarse.',
    };
  }

  const agenteExe = buscarWin7AgenteLocalExe();
  if (agenteExe) {
    const args = ['reparar-chrome-gpu'];
    if (cerrarChrome) args.push('--cerrar-chrome');
    if (usarPoliticaHkcu) args.push('--via-politica');
    const res = await ejecutarAgenteConArgs(args);
    if (res.ok || res.chromeAbierto) {
      return res;
    }
  }

  if (abierto && cerrarChrome) {
    const cierre = await cerrarChromeControladoWin32();
    if (cierre.sigueAbierto) {
      return {
        ok: false,
        chromeAbierto: true,
        error:
          'Google Chrome sigue abierto (procesos en segundo plano o pestañas sin guardar). Ciérralo manualmente antes de editar Local State.',
      };
    }
  }

  const localStatePath = obtenerRutaChromeLocalState();
  if (!localStatePath) {
    return {
      ok: false,
      error: 'No se pudo localizar %LOCALAPPDATA%\\Google\\Chrome\\User Data\\Local State.',
    };
  }

  const baseDir = resolverDirBaseWin7BridgeEscritura();
  const backupsDir = path.join(baseDir, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const backupPath = path.join(backupsDir, 'chrome_Local_State.bak');

  let jsonObj = {};
  if (fs.existsSync(localStatePath)) {
    if (!fs.existsSync(backupPath)) {
      fs.copyFileSync(localStatePath, backupPath);
    } else {
      const tsBak = path.join(backupsDir, `chrome_Local_State_${Math.floor(Date.now() / 1000)}.bak`);
      fs.copyFileSync(localStatePath, tsBak);
    }
    const raw = fs.readFileSync(localStatePath, 'utf8');
    if (raw.trim()) {
      jsonObj = JSON.parse(raw);
    }
    registrarLogOptimizacion(`Respaldo creado en ${backupPath}`);
  } else {
    fs.mkdirSync(path.dirname(localStatePath), { recursive: true });
  }

  const actualMode =
    jsonObj.hardware_acceleration_mode && typeof jsonObj.hardware_acceleration_mode === 'object'
      ? jsonObj.hardware_acceleration_mode
      : {};
  jsonObj.hardware_acceleration_mode = {
    ...actualMode,
    enabled: false,
  };

  const tmpPath = `${localStatePath}.win7tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(jsonObj), 'utf8');
  fs.renameSync(tmpPath, localStatePath);
  const logPath = registrarLogOptimizacion(
    `Local State actualizado (${localStatePath}): hardware_acceleration_mode.enabled = false`
  );

  let politicaAplicada = false;
  if (usarPoliticaHkcu) {
    const regRes = await execFilePromise('reg', [
      'add',
      'HKCU\\Software\\Policies\\Google\\Chrome',
      '/v',
      'HardwareAccelerationModeEnabled',
      '/t',
      'REG_DWORD',
      '/d',
      '0',
      '/f',
    ]);
    politicaAplicada = regRes.ok;
    registrarLogOptimizacion(
      politicaAplicada
        ? 'Política HKCU\\Software\\Policies\\Google\\Chrome\\HardwareAccelerationModeEnabled = 0 aplicada.'
        : `No se pudo aplicar política HKCU: ${regRes.stderr || regRes.error}`
    );
  }

  return {
    ok: true,
    localStatePath,
    backupPath,
    logPath,
    politicaAplicada,
    stdout: `GPU de Google Chrome desactivada en Local State (respaldo en ${backupPath}${politicaAplicada ? ' + política HKCU aplicada' : ''}).`,
  };
}

async function revertirChromeGpuHandler(opts = {}) {
  if (os.platform() !== 'win32') {
    return {
      ok: false,
      error: 'La reversión de Chrome Local State solo se ejecuta en Windows.',
    };
  }

  const cerrarChrome = Boolean(opts && opts.cerrarChrome);
  const abierto = await verificarChromeAbiertoWin32();
  if (abierto && !cerrarChrome) {
    return {
      ok: false,
      chromeAbierto: true,
      error:
        'Google Chrome (chrome.exe) está abierto. Ciérralo antes de revertir Local State (o pulsa "Cerrar chrome.exe y revertir").',
    };
  }

  const agenteExe = buscarWin7AgenteLocalExe();
  if (agenteExe) {
    const args = ['revertir-chrome-gpu'];
    if (cerrarChrome) args.push('--cerrar-chrome');
    const res = await ejecutarAgenteConArgs(args);
    if (res.ok || res.chromeAbierto) {
      return res;
    }
  }

  if (abierto && cerrarChrome) {
    const cierre = await cerrarChromeControladoWin32();
    if (cierre.sigueAbierto) {
      return {
        ok: false,
        chromeAbierto: true,
        error:
          'Google Chrome sigue abierto. Ciérralo manualmente antes de revertir Local State.',
      };
    }
  }

  const localStatePath = obtenerRutaChromeLocalState();
  if (!localStatePath) {
    return {
      ok: false,
      error: 'No se pudo localizar %LOCALAPPDATA%\\Google\\Chrome\\User Data\\Local State.',
    };
  }

  const baseDir = resolverDirBaseWin7BridgeEscritura();
  const backupsCandidatas = [
    path.join(baseDir, 'backups', 'chrome_Local_State.bak'),
    'C:\\Program Files\\Win7Bridge\\backups\\chrome_Local_State.bak',
    'C:\\ProgramData\\Win7Bridge\\backups\\chrome_Local_State.bak',
  ];
  const backupEncontrado = backupsCandidatas.find((p) => fs.existsSync(p)) || null;

  if (backupEncontrado) {
    fs.mkdirSync(path.dirname(localStatePath), { recursive: true });
    const tmpPath = `${localStatePath}.win7tmp.${process.pid}`;
    fs.copyFileSync(backupEncontrado, tmpPath);
    fs.renameSync(tmpPath, localStatePath);
    registrarLogOptimizacion(`Local State restaurado desde respaldo ${backupEncontrado}.`);
  } else if (fs.existsSync(localStatePath)) {
    const raw = fs.readFileSync(localStatePath, 'utf8');
    const jsonObj = raw.trim() ? JSON.parse(raw) : {};
    const actualMode =
      jsonObj.hardware_acceleration_mode && typeof jsonObj.hardware_acceleration_mode === 'object'
        ? jsonObj.hardware_acceleration_mode
        : {};
    jsonObj.hardware_acceleration_mode = {
      ...actualMode,
      enabled: true,
    };
    const tmpPath = `${localStatePath}.win7tmp.${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(jsonObj), 'utf8');
    fs.renameSync(tmpPath, localStatePath);
    registrarLogOptimizacion('Local State revertido: hardware_acceleration_mode.enabled = true.');
  }

  await execFilePromise('reg', [
    'delete',
    'HKCU\\Software\\Policies\\Google\\Chrome',
    '/v',
    'HardwareAccelerationModeEnabled',
    '/f',
  ]);
  const logPath = registrarLogOptimizacion(
    'Política HKCU\\Software\\Policies\\Google\\Chrome\\HardwareAccelerationModeEnabled eliminada si existía.'
  );

  return {
    ok: true,
    localStatePath,
    backupPath: backupEncontrado,
    logPath,
    stdout: `GPU de Google Chrome revertida correctamente (${backupEncontrado ? `restaurado desde ${backupEncontrado}` : 'enabled = true en Local State'}).`,
  };
}

function intentarAutoInstalarFuentesPrimeraVez() {
  if (os.platform() !== 'win32') return;
  const marcadores = [
    'C:\\Program Files\\Win7Bridge\\config\\fuentes_instaladas.flag',
    'C:\\ProgramData\\Win7Bridge\\config\\fuentes_instaladas.flag',
  ];
  if (marcadores.some((m) => fs.existsSync(m))) {
    return;
  }
  if (listarFuentesNotoDetectadas().length === 0) {
    return;
  }
  void ejecutarAgenteFuentes('auto-instalar-fuentes');
}

app.whenReady().then(() => {
  ipcMain.handle('win7:perfiles:leer', () => {
    return leerPerfilesDesdeDisco();
  });

  ipcMain.handle('win7:perfiles:guardar', (_event, doc) => {
    return guardarPerfilesEnDisco(doc);
  });

  ipcMain.handle('win7:perfiles:eliminar-programa', (_event, rutaExe) => {
    const clave = normalizarRutaExe(rutaExe);
    const actual = leerPerfilesDesdeDisco();
    const doc = actual.data || normalizarDocumentoPerfiles(null);
    if (doc.programas && clave && Object.prototype.hasOwnProperty.call(doc.programas, clave)) {
      delete doc.programas[clave];
    }
    return guardarPerfilesEnDisco(doc);
  });

  ipcMain.handle('win7:visual:estado', async () => {
    const chromeEstado = leerEstadoChromeGpuLocal();
    const chromeAbierto = await verificarChromeAbiertoWin32();
    return {
      esWin7: ES_WIN7_DETECTADO,
      osRelease: os.release(),
      softwareRendering: DESACTIVAR_GPU_POR_ENTORNO,
      navegadoresChromium: detectarNavegadoresChromium(),
      fuentesEmpaquetadas: listarFuentesNotoDetectadas(),
      chromeAbierto,
      chromeGpuDesactivada: chromeEstado.gpuDesactivada,
    };
  });

  ipcMain.handle('win7:visual:instalar-fuentes', async () => {
    return ejecutarAgenteFuentes('instalar-fuentes');
  });

  ipcMain.handle('win7:visual:restaurar-fuentes', async () => {
    return ejecutarAgenteFuentes('restaurar-fuentes');
  });

  ipcMain.handle('win7:visual:reparar-chrome-gpu', async (_event, opts) => {
    return repararChromeGpuHandler(opts);
  });

  ipcMain.handle('win7:visual:revertir-chrome-gpu', async (_event, opts) => {
    return revertirChromeGpuHandler(opts);
  });

  ipcMain.handle('win7:visual:lanzar-chromium-sin-gpu', (_event, navegadorId) => {
    const navegadores = detectarNavegadoresChromium();
    const elegido =
      (navegadorId && navegadores.find((n) => n.id === navegadorId)) || navegadores[0] || null;
    if (!elegido) {
      return {
        ok: false,
        error:
          'No se detectó Chrome, Edge, Brave, Opera o Vivaldi instalado en rutas estándar.',
        navegadores: [],
      };
    }

    const batGenerado = crearLanzadorChromiumBat(elegido);
    try {
      const child = spawn(
        elegido.ruta,
        [
          '--disable-gpu',
          '--disable-gpu-compositing',
          '--disable-direct-composition',
          '--ignore-gpu-blocklist',
        ],
        { detached: true, stdio: 'ignore' }
      );
      child.unref();
      return {
        ok: true,
        navegador: elegido,
        batGenerado,
      };
    } catch (err) {
      return {
        ok: false,
        error: err ? String(err.message || err) : 'No se pudo lanzar el navegador.',
        navegador: elegido,
        batGenerado,
      };
    }
  });

  createMainWindow();
  intentarAutoInstalarFuentesPrimeraVez();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  detenerVigíaPerfiles();
});

app.on('window-all-closed', () => {
  detenerVigíaPerfiles();
  app.quit();
});

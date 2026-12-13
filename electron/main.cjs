const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, shell } = require('electron');

// ============================================================================
// Blindaje para Windows 7 SP1 64-bit y hardware antiguo (Intel Core2 Duo / GPU
// sin Direct3D 11.1 ni WebGL2): desactiva aceleración por hardware y fuerza
// composición por software / SwiftShader ANTES de inicializar Chromium.
// ============================================================================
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

let mainWindow = null;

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

  mainWindow.on('closed', () => {
    clearTimeout(revealTimer);
    mainWindow = null;
  });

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

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  app.quit();
});

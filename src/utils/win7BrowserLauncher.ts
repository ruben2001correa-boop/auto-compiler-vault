import type { DesktopWin7BrowserInfo } from '../types/builder';
import { saveCompiledFile } from './universalFileSaver';

const CUSTOM_BROWSER_PATH_KEY = 'autobuilder_win7_browser_path_v1';

export interface ClientWin7EnvironmentInfo {
  isWindows7: boolean;
  isLegacyWindows: boolean;
  isElectronDesktop: boolean;
  chromiumMajor: number | null;
  hasLegacyTlsRisk: boolean;
  hasDesktopGitHubBridge: boolean;
  summaryLabel: string;
}

export const COMMON_WIN7_BROWSER_PATHS: Record<
  'supermium' | 'r3dfox',
  string[]
> = {
  supermium: [
    '%LOCALAPPDATA%\\Supermium\\Application\\chrome.exe',
    '%ProgramFiles%\\Supermium\\Application\\chrome.exe',
    '%ProgramFiles(x86)%\\Supermium\\Application\\chrome.exe',
    'C:\\Supermium\\chrome.exe',
  ],
  r3dfox: [
    '%ProgramFiles%\\r3dfox\\r3dfox.exe',
    '%ProgramFiles(x86)%\\r3dfox\\r3dfox.exe',
    '%LOCALAPPDATA%\\r3dfox\\r3dfox.exe',
    '%USERPROFILE%\\Desktop\\r3dfox\\r3dfox.exe',
    'C:\\r3dfox\\r3dfox.exe',
  ],
};

export function detectClientWin7Environment(): ClientWin7EnvironmentInfo {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return {
      isWindows7: false,
      isLegacyWindows: false,
      isElectronDesktop: false,
      chromiumMajor: null,
      hasLegacyTlsRisk: false,
      hasDesktopGitHubBridge: false,
      summaryLabel: 'Navegador estándar',
    };
  }

  const ua = navigator.userAgent || '';
  const desktopBridge = window.autoBuilderDesktop;
  const isElectronDesktop =
    Boolean(desktopBridge?.isDesktopApp) || /\bElectron\/\d+/i.test(ua);

  const isWindows7 =
    Boolean(desktopBridge?.isWindows7) || /Windows NT 6\.1/i.test(ua);
  const isLegacyWindows =
    isWindows7 || /Windows NT (5\.\d|6\.0|6\.2|6\.3)/i.test(ua);

  const chromeMatch = /Chrome\/(\d+)/i.exec(ua);
  const chromiumMajor = chromeMatch ? Number.parseInt(chromeMatch[1], 10) : null;
  const hasLegacyTlsRisk =
    isWindows7 ||
    isLegacyWindows ||
    (isElectronDesktop && chromiumMajor !== null && chromiumMajor <= 115) ||
    (chromiumMajor !== null && chromiumMajor <= 109);

  const hasDesktopGitHubBridge = Boolean(desktopBridge?.githubRequest);

  let summaryLabel = 'Navegador moderno';
  if (isElectronDesktop && isWindows7) {
    summaryLabel = 'Ejecutable .exe en Windows 7 (NT 6.1)';
  } else if (isElectronDesktop) {
    summaryLabel = `Ejecutable .exe escritorio${
      chromiumMajor ? ` (Chromium ${chromiumMajor})` : ''
    }`;
  } else if (isWindows7) {
    summaryLabel = `Navegador sobre Windows 7${
      chromiumMajor ? ` (Chromium ${chromiumMajor})` : ''
    }`;
  } else if (chromiumMajor !== null && chromiumMajor <= 109) {
    summaryLabel = `Motor antiguo (Chromium ${chromiumMajor})`;
  }

  return {
    isWindows7,
    isLegacyWindows,
    isElectronDesktop,
    chromiumMajor,
    hasLegacyTlsRisk,
    hasDesktopGitHubBridge,
    summaryLabel,
  };
}

export const WIN7_BROWSER_FALLBACK_GUIDANCE =
  'No se encontró Supermium ni r3dfox en las rutas estándar de Windows. Opciones: (1) Indica manualmente la ruta exacta del .exe (puedes pegarla con comillas desde "Copiar como ruta"), (2) descarga Supermium (Chromium Win7) o r3dfox (Firefox Win7), o (3) descarga el lanzador .bat y ejecútalo en Windows 7.';

const KNOWN_WIN_ENV_VARS = [
  '%LOCALAPPDATA%',
  '%ProgramFiles%',
  '%ProgramFiles(x86)%',
  '%USERPROFILE%',
];

export function normalizeWindowsBrowserPath(rawPath: string): string {
  let clean = String(rawPath ?? '')
    .replace(/[\u200B-\u200D\uFEFF\0\r\n]/g, '')
    .trim();

  if (
    (clean.startsWith('"') && clean.endsWith('"')) ||
    (clean.startsWith("'") && clean.endsWith("'"))
  ) {
    clean = clean.slice(1, -1).trim();
  }

  return clean.replace(/\//g, '\\').replace(/\\{2,}/g, (match, offset) =>
    offset === 0 ? '\\\\' : '\\'
  );
}

function sanitizeBatchCustomExePath(rawPath: string): string {
  const normalized = normalizeWindowsBrowserPath(rawPath);
  if (!normalized) return '';
  const stripped = normalized.replace(/["^&|<>!;]/g, '');

  for (const envPrefix of KNOWN_WIN_ENV_VARS) {
    if (stripped.toLowerCase().startsWith(envPrefix.toLowerCase())) {
      const rest = stripped.slice(envPrefix.length).replace(/%/g, '%%');
      return `${envPrefix}${rest}`;
    }
  }
  return stripped.replace(/%/g, '%%');
}

function sanitizeBatchTargetUrl(rawUrl: string): string {
  return resolveSafeLaunchUrl(rawUrl)
    .replace(/[\r\n\0"^&|<>!]/g, '')
    .replace(/%/g, '%%');
}

export function loadSavedWin7BrowserPath(): string {
  try {
    return normalizeWindowsBrowserPath(
      localStorage.getItem(CUSTOM_BROWSER_PATH_KEY) ?? ''
    );
  } catch {
    return '';
  }
}

export function saveWin7BrowserPath(exePath: string): void {
  try {
    const clean = normalizeWindowsBrowserPath(exePath);
    if (!clean) {
      localStorage.removeItem(CUSTOM_BROWSER_PATH_KEY);
    } else {
      localStorage.setItem(CUSTOM_BROWSER_PATH_KEY, clean);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export async function detectInstalledWin7Browsers(): Promise<{
  canAutoLaunch: boolean;
  browsers: DesktopWin7BrowserInfo[];
  fallbackGuide?: string;
}> {
  if (typeof window === 'undefined') {
    return { canAutoLaunch: false, browsers: [] };
  }

  if (window.autoBuilderDesktop?.detectWin7Browsers) {
    try {
      const res = await window.autoBuilderDesktop.detectWin7Browsers();
      const browsers = Array.isArray(res?.browsers) ? res.browsers : [];
      return {
        canAutoLaunch: Boolean(res?.available),
        browsers,
        fallbackGuide:
          browsers.length === 0 ? WIN7_BROWSER_FALLBACK_GUIDANCE : undefined,
      };
    } catch {
      return {
        canAutoLaunch: false,
        browsers: [],
        fallbackGuide: WIN7_BROWSER_FALLBACK_GUIDANCE,
      };
    }
  }

  if (
    window.location.protocol === 'http:' ||
    window.location.protocol === 'https:'
  ) {
    try {
      const resp = await fetch('/api/win7/detect-browsers', {
        cache: 'no-store',
      });
      const contentType = resp.headers.get('content-type') || '';
      if (resp.ok && contentType.includes('application/json')) {
        const data = (await resp.json()) as {
          available?: boolean;
          browsers?: DesktopWin7BrowserInfo[];
          fallbackGuide?: string;
        };
        const browsers = Array.isArray(data.browsers) ? data.browsers : [];
        return {
          canAutoLaunch: Boolean(data.available),
          browsers,
          fallbackGuide:
            data.fallbackGuide ||
            (browsers.length === 0 ? WIN7_BROWSER_FALLBACK_GUIDANCE : undefined),
        };
      }
    } catch {
      // No local backend bridge running
    }
  }

  return {
    canAutoLaunch: false,
    browsers: [],
    fallbackGuide: WIN7_BROWSER_FALLBACK_GUIDANCE,
  };
}

export function resolveSafeLaunchUrl(preferredUrl?: string): string {
  if (preferredUrl && /^https?:\/\//i.test(preferredUrl.trim())) {
    return preferredUrl.trim();
  }
  if (
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:')
  ) {
    return window.location.href;
  }
  return 'http://localhost:3000';
}

export interface LaunchWin7BrowserResult {
  launched: boolean;
  mode: 'electron-ipc' | 'local-server' | 'manual-fallback';
  exePath?: string;
  searchedPaths?: string[];
  fallbackAdvice?: string;
  message: string;
}

export async function launchInWin7ModernBrowser(params: {
  browserId: 'supermium' | 'r3dfox' | 'custom';
  customPath?: string;
  targetUrl?: string;
}): Promise<LaunchWin7BrowserResult> {
  const targetUrl = resolveSafeLaunchUrl(params.targetUrl);
  const cleanCustomPath = normalizeWindowsBrowserPath(params.customPath ?? '');

  if (params.browserId === 'custom') {
    if (!cleanCustomPath) {
      return {
        launched: false,
        mode: 'manual-fallback',
        fallbackAdvice: WIN7_BROWSER_FALLBACK_GUIDANCE,
        message:
          'Indica una ruta válida hacia el ejecutable .exe de Supermium, r3dfox u otro navegador moderno (ej. "C:\\Program Files\\Supermium\\Application\\chrome.exe").',
      };
    }
    if (!/\.exe$/i.test(cleanCustomPath)) {
      return {
        launched: false,
        mode: 'manual-fallback',
        fallbackAdvice: WIN7_BROWSER_FALLBACK_GUIDANCE,
        message: `La ruta indicada ("${cleanCustomPath}") debe apuntar a un archivo .exe válido.`,
      };
    }
  }

  if (typeof window !== 'undefined' && window.autoBuilderDesktop?.launchWin7Browser) {
    try {
      const res = await window.autoBuilderDesktop.launchWin7Browser({
        browserId: params.browserId,
        customPath: cleanCustomPath || undefined,
        targetUrl,
      });
      if (res.launched) {
        return {
          launched: true,
          mode: 'electron-ipc',
          exePath: res.exePath,
          message: `Abriendo AutoBuilder Studio en ${
            res.exePath || params.browserId
          }...`,
        };
      }
      return {
        launched: false,
        mode: 'manual-fallback',
        fallbackAdvice: WIN7_BROWSER_FALLBACK_GUIDANCE,
        message:
          res.error ||
          `${WIN7_BROWSER_FALLBACK_GUIDANCE}`,
      };
    } catch (err) {
      return {
        launched: false,
        mode: 'manual-fallback',
        fallbackAdvice: WIN7_BROWSER_FALLBACK_GUIDANCE,
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo lanzar el navegador desde el ejecutable.',
      };
    }
  }

  if (
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:')
  ) {
    try {
      const resp = await fetch('/api/win7/open-browser', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          browserId: params.browserId,
          customPath: cleanCustomPath || undefined,
          targetUrl,
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await resp.json()) as {
          launched?: boolean;
          exePath?: string;
          searchedPaths?: string[];
          error?: string;
        };
        if (resp.ok && data.launched) {
          return {
            launched: true,
            mode: 'local-server',
            exePath: data.exePath,
            message: `Abriendo en ${data.exePath || params.browserId}...`,
          };
        }
        return {
          launched: false,
          mode: 'manual-fallback',
          searchedPaths: data.searchedPaths,
          fallbackAdvice: WIN7_BROWSER_FALLBACK_GUIDANCE,
          message:
            data.error ||
            WIN7_BROWSER_FALLBACK_GUIDANCE,
        };
      }
    } catch {
      // Static server / no backend route
    }
  }

  return {
    launched: false,
    mode: 'manual-fallback',
    fallbackAdvice: WIN7_BROWSER_FALLBACK_GUIDANCE,
    message:
      'Por seguridad del navegador web no se puede ejecutar un .exe directamente desde la pestaña. Usa "Descargar .bat" o copia la URL y ábrela en Supermium / r3dfox.',
  };
}

export function buildWin7BrowserLauncherBatContent(params: {
  targetUrl?: string;
  browserId?: 'supermium' | 'r3dfox' | 'custom';
  customPath?: string;
}): string {
  const safeUrl = sanitizeBatchTargetUrl(params.targetUrl || '');
  const cleanCustom = sanitizeBatchCustomExePath(params.customPath || '');

  const priorityOrder =
    params.browserId === 'r3dfox'
      ? [
          ...COMMON_WIN7_BROWSER_PATHS.r3dfox,
          ...COMMON_WIN7_BROWSER_PATHS.supermium,
        ]
      : [
          ...COMMON_WIN7_BROWSER_PATHS.supermium,
          ...COMMON_WIN7_BROWSER_PATHS.r3dfox,
        ];

  const uniqueCandidates = Array.from(
    new Set([
      ...(cleanCustom ? [cleanCustom] : []),
      ...priorityOrder.map((p) => sanitizeBatchCustomExePath(p)),
    ].filter(Boolean))
  );

  // Use a subroutine (:TryLaunch) without outer `if (...)` blocks so spaces and `(x86)` parentheses never break cmd.exe
  const candidateCalls = uniqueCandidates
    .map((exe) => `call :TryLaunch "${exe}"\nif "%LAUNCHED%"=="1" exit /b 0`)
    .join('\n');

  return `@echo off
setlocal EnableExtensions
title AutoBuilder Studio - Abrir en Navegador Moderno Windows 7

set "TARGET_URL=${safeUrl}"
set "LAUNCHED=0"

echo ==============================================================
echo  AutoBuilder Studio (Marea Mutante Estudio)
echo  Abriendo con TLS moderno en Supermium / r3dfox:
echo  %TARGET_URL%
echo ==============================================================
echo.

${candidateCalls}

echo [AVISO] No se encontro Supermium ni r3dfox en las rutas estandar de Windows.
echo.
echo Opciones recomendadas para Windows 7 SP1:
echo  1. Descarga Supermium (Chromium Win7) o r3dfox (Firefox Win7).
echo  2. O abre este archivo .bat en el Bloc de notas y agrega tu ruta .exe.
echo  3. Intentando abrir con el navegador predeterminado del sistema...
echo.
start "" "%TARGET_URL%"
pause
exit /b 1

:TryLaunch
set "CANDIDATE_EXE=%~1"
if "%CANDIDATE_EXE%"=="" goto :eof
if not exist "%CANDIDATE_EXE%" goto :eof
echo [OK] Lanzando: "%CANDIDATE_EXE%"
start "" "%CANDIDATE_EXE%" "%TARGET_URL%"
set "LAUNCHED=1"
goto :eof
`;
}

export function downloadWin7BrowserBatchLauncher(params: {
  targetUrl?: string;
  browserId?: 'supermium' | 'r3dfox' | 'custom';
  customPath?: string;
}): string {
  const batText = buildWin7BrowserLauncherBatContent(params);
  const fileName = 'Abrir-AutoBuilder-Win7-Navegador.bat';
  const blob = new Blob([batText], { type: 'text/plain;charset=utf-8' });
  void saveCompiledFile({
    blob,
    fileName,
    mimeType: 'text/plain;charset=utf-8',
    dialogTitle: `Guardar lanzador Win7 (${fileName})`,
  });
  return fileName;
}

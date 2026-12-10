import JSZip from 'jszip';
import { normalizeWin7PortVersion } from './win7PortPersistence';
import { saveCompiledFile } from './universalFileSaver';
import type {
  Win7GeneratedFilePreview,
  Win7PartsManifest,
  Win7PortAnalysisResult,
  Win7PortPackageResult,
  Win7ShimOptions,
} from '../types/win7Port';

export function sanitizeWin7Slug(name: string): string {
  return (
    String(name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'win7-port-app'
  );
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildExternalWin7Manifest(
  programName: string,
  arch: 'x64' | 'x86' | 'arm64' | 'unknown'
): string {
  const procArch = arch === 'x64' ? 'amd64' : arch === 'x86' ? 'x86' : '*';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0" xmlns:asmv3="urn:schemas-microsoft-com:asm.v3">
  <assemblyIdentity
    version="1.0.0.0"
    processorArchitecture="${procArch}"
    name="AutoBuilder.Win7Port.${sanitizeWin7Slug(programName)}"
    type="win32"
  />
  <description>${escapeXml(programName)} — Perfil de Compatibilidad Windows 7 SP1</description>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application>
      <!-- Windows 7 SP1 (NT 6.1) -->
      <supportedOS Id="{35138b9a-5d96-4fbd-8e2d-a2440225f93a}"/>
      <!-- Windows 8 (NT 6.2) -->
      <supportedOS Id="{4a2f28e3-53b9-4441-ba9c-d69d4a4a6e38}"/>
      <!-- Windows 8.1 (NT 6.3) -->
      <supportedOS Id="{1f676c76-80e1-4239-95bb-83d0f6d0da78}"/>
    </application>
  </compatibility>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security>
      <requestedPrivileges>
        <requestedExecutionLevel level="asInvoker" uiAccess="false"/>
      </requestedPrivileges>
    </security>
  </trustInfo>
  <asmv3:application>
    <asmv3:windowsSettings xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">
      <dpiAware>true</dpiAware>
    </asmv3:windowsSettings>
  </asmv3:application>
</assembly>
`;
}

function buildWin7ShimCSource(options: Win7ShimOptions): string {
  return `/*
 * AutoBuilder Studio — Módulo Port Windows 7 (Segmento B)
 * Capa de compatibilidad Kernel32 / Synch / User32 / Bcrypt para Windows 7 SP1 (NT 6.1)
 * Compilable con MinGW-w64:
 *   x64: x86_64-w64-mingw32-gcc -shared -O2 win7_compat_shim.c win7_compat_shim.def -o win7_compat_shim.dll -lkernel32 -luser32 -lgdi32 -ladvapi32
 *   x86: i686-w64-mingw32-gcc -shared -O2 win7_compat_shim.c win7_compat_shim.def -o win7_compat_shim.dll -lkernel32 -luser32 -lgdi32 -ladvapi32
 */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdint.h>
#include <string.h>

#ifdef __cplusplus
extern "C" {
#endif

/* 1. GetSystemTimePreciseAsFileTime -> Fallback a GetSystemTimeAsFileTime */
__declspec(dllexport) VOID WINAPI AutoBuilder_GetSystemTimePreciseAsFileTime(LPFILETIME lpSystemTimeAsFileTime) {
    if (lpSystemTimeAsFileTime) {
        GetSystemTimeAsFileTime(lpSystemTimeAsFileTime);
    }
}

/* 2. SetThreadDescription -> No-op seguro (S_OK) en NT 6.1 */
__declspec(dllexport) HRESULT WINAPI AutoBuilder_SetThreadDescription(HANDLE hThread, PCWSTR lpThreadDescription) {
    (void)hThread;
    (void)lpThreadDescription;
    return S_OK;
}

/* 3. GetDpiForWindow -> Fallback a GetDeviceCaps(LOGPIXELSX) */
__declspec(dllexport) UINT WINAPI AutoBuilder_GetDpiForWindow(HWND hwnd) {
    HDC hdc = GetDC(hwnd);
    UINT dpi = 96;
    if (hdc) {
        int val = GetDeviceCaps(hdc, LOGPIXELSX);
        if (val > 0) dpi = (UINT)val;
        ReleaseDC(hwnd, hdc);
    }
    return dpi;
}

/* 4. WaitOnAddress / WakeByAddressSingle / WakeByAddressAll (emulación segura Win7) */
static CRITICAL_SECTION g_waitLock;
static CONDITION_VARIABLE g_waitCv;
static LONG g_waitInitDone = 0;

static void EnsureWaitPrimitives(void) {
    if (InterlockedCompareExchange(&g_waitInitDone, 1, 0) == 0) {
        InitializeCriticalSection(&g_waitLock);
        InitializeConditionVariable(&g_waitCv);
        InterlockedExchange(&g_waitInitDone, 2);
    } else {
        while (InterlockedCompareExchange(&g_waitInitDone, 2, 2) != 2) {
            Sleep(0);
        }
    }
}

__declspec(dllexport) BOOL WINAPI AutoBuilder_WaitOnAddress(
    volatile VOID* Address,
    PVOID CompareAddress,
    SIZE_T AddressSize,
    DWORD dwMilliseconds
) {
    if (!Address || !CompareAddress) {
        SetLastError(ERROR_INVALID_PARAMETER);
        return FALSE;
    }
    EnsureWaitPrimitives();
    EnterCriticalSection(&g_waitLock);
    DWORD startTick = GetTickCount();
    for (;;) {
        BOOL isEqual = FALSE;
        if (AddressSize == 1) isEqual = (*(volatile BYTE*)Address == *(BYTE*)CompareAddress);
        else if (AddressSize == 2) isEqual = (*(volatile WORD*)Address == *(WORD*)CompareAddress);
        else if (AddressSize == 4) isEqual = (*(volatile DWORD*)Address == *(DWORD*)CompareAddress);
        else if (AddressSize == 8) isEqual = (*(volatile ULONGLONG*)Address == *(ULONGLONG*)CompareAddress);
        else {
            LeaveCriticalSection(&g_waitLock);
            SetLastError(ERROR_INVALID_PARAMETER);
            return FALSE;
        }
        if (!isEqual) {
            LeaveCriticalSection(&g_waitLock);
            return TRUE;
        }
        DWORD waitSlice = dwMilliseconds;
        if (dwMilliseconds != INFINITE) {
            DWORD elapsed = GetTickCount() - startTick;
            if (elapsed >= dwMilliseconds) {
                LeaveCriticalSection(&g_waitLock);
                SetLastError(ERROR_TIMEOUT);
                return FALSE;
            }
            waitSlice = dwMilliseconds - elapsed;
        }
        if (!SleepConditionVariableCS(&g_waitCv, &g_waitLock, waitSlice)) {
            DWORD err = GetLastError();
            LeaveCriticalSection(&g_waitLock);
            SetLastError(err ? err : ERROR_TIMEOUT);
            return FALSE;
        }
    }
}

__declspec(dllexport) VOID WINAPI AutoBuilder_WakeByAddressSingle(PVOID Address) {
    (void)Address;
    EnsureWaitPrimitives();
    WakeConditionVariable(&g_waitCv);
}

__declspec(dllexport) VOID WINAPI AutoBuilder_WakeByAddressAll(PVOID Address) {
    (void)Address;
    EnsureWaitPrimitives();
    WakeAllConditionVariable(&g_waitCv);
}

/* 5. ProcessPrng (bcryptprimitives Win10) -> SystemFunction036 (RtlGenRandom) */
typedef BOOLEAN (WINAPI *PFN_RtlGenRandom)(PVOID, ULONG);

__declspec(dllexport) BOOL WINAPI AutoBuilder_ProcessPrng(PBYTE pbData, SIZE_T cbData) {
    if (!pbData || cbData == 0) return TRUE;
    HMODULE hAdv = LoadLibraryA("advapi32.dll");
    if (!hAdv) return FALSE;
    PFN_RtlGenRandom pfn = (PFN_RtlGenRandom)GetProcAddress(hAdv, "SystemFunction036");
    BOOL ok = pfn ? (BOOL)pfn(pbData, (ULONG)cbData) : FALSE;
    FreeLibrary(hAdv);
    return ok;
}

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID lpvReserved) {
    (void)hinstDLL;
    (void)lpvReserved;
    if (fdwReason == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(hinstDLL);
    }
    return TRUE;
}

#ifdef __cplusplus
}
#endif
/* Perfil destino: ${options.programName} (Port v${normalizeWin7PortVersion(options.portVersion)}) */
`;
}

function buildWin7ShimDef(): string {
  return `LIBRARY win7_compat_shim
EXPORTS
    GetSystemTimePreciseAsFileTime=AutoBuilder_GetSystemTimePreciseAsFileTime
    SetThreadDescription=AutoBuilder_SetThreadDescription
    GetDpiForWindow=AutoBuilder_GetDpiForWindow
    WaitOnAddress=AutoBuilder_WaitOnAddress
    WakeByAddressSingle=AutoBuilder_WakeByAddressSingle
    WakeByAddressAll=AutoBuilder_WakeByAddressAll
    ProcessPrng=AutoBuilder_ProcessPrng
`;
}

function buildMinGwShimWorkflowYml(archMode: 'auto' | 'x64' | 'x86'): string {
  const compileBoth = archMode === 'auto';
  return `name: Compilar Shims y Ensamblar Port Windows 7

on:
  workflow_dispatch:
    inputs:
      port_release_tag:
        description: 'Tag de GitHub Release con partes divididas (opcional, ej. win7-port-app-v1.0.0)'
        required: false
        default: ''
      manifest_asset_name:
        description: 'Nombre del manifiesto JSON de partes en el Release'
        required: false
        default: 'win7-port-parts-manifest.json'

permissions:
  contents: write

jobs:
  build-win7-shims:
    name: Compilar DLL Shim Win7 SP1 (MinGW-w64)
    runs-on: ubuntu-latest
    steps:
      - name: Descargar código del port Win7
        uses: actions/checkout@v4

      - name: Instalar compilador cruzado MinGW-w64
        run: |
          sudo apt-get update
          sudo apt-get install -y mingw-w64

      - name: Compilar win7_compat_shim.dll
        run: |
          mkdir -p dist-win7-shims
          ${
            compileBoth || archMode === 'x64'
              ? 'x86_64-w64-mingw32-gcc -shared -O2 win7-port/win7_compat_shim.c win7-port/win7_compat_shim.def -o dist-win7-shims/win7_compat_shim_x64.dll -lkernel32 -luser32 -lgdi32 -ladvapi32'
              : 'echo "Compilación x64 omitida por configuración x86"'
          }
          ${
            compileBoth || archMode === 'x86'
              ? 'i686-w64-mingw32-gcc -shared -O2 win7-port/win7_compat_shim.c win7-port/win7_compat_shim.def -o dist-win7-shims/win7_compat_shim_x86.dll -lkernel32 -luser32 -lgdi32 -ladvapi32'
              : 'echo "Compilación x86 omitida por configuración x64"'
          }
          ls -lh dist-win7-shims/

      - name: Subir DLLs compiladas de compatibilidad Win7
        uses: actions/upload-artifact@v4
        with:
          name: Win7-Compat-Shims-DLL
          path: dist-win7-shims/*.dll
          if-no-files-found: error

  reassemble-win7-port:
    name: Reensamblar Partes y Empaquetar Port Win7
    needs: build-win7-shims
    runs-on: ubuntu-latest
    steps:
      - name: Descargar DLLs de shims compiladas
        uses: actions/download-artifact@v4
        with:
          name: Win7-Compat-Shims-DLL
          path: work-win7-port/win7-port

      - name: Descargar partes, validar SHA-256 y reconstruir programa completo
        env:
          GH_TOKEN: \${{ github.token }}
          PORT_RELEASE_TAG: \${{ inputs.port_release_tag }}
          MANIFEST_NAME: \${{ inputs.manifest_asset_name }}
        run: |
          if [ -z "$PORT_RELEASE_TAG" ]; then
            echo "Sin port_release_tag; se omite ensamblaje remoto de partes."
            exit 0
          fi

          mkdir -p parts-dl assembled-out
          gh release download "$PORT_RELEASE_TAG" --dir parts-dl --clobber
          MANIFEST_PATH="parts-dl/$MANIFEST_NAME"
          if [ ! -f "$MANIFEST_PATH" ]; then
            echo "No se encontró el manifiesto $MANIFEST_PATH en el release $PORT_RELEASE_TAG"
            exit 1
          fi

          node -e '
            const fs = require("fs");
            const path = require("path");
            const crypto = require("crypto");
            const manifest = JSON.parse(fs.readFileSync(process.env.MANIFEST_PATH || "parts-dl/win7-port-parts-manifest.json", "utf8"));
            const outFile = path.join("assembled-out", manifest.originalFileName);
            const fd = fs.openSync(outFile, "w");
            for (const part of manifest.parts.sort((a, b) => a.partNumber - b.partNumber)) {
              const partPath = path.join("parts-dl", part.partFileName);
              if (!fs.existsSync(partPath)) {
                throw new Error("Falta la parte " + part.partFileName);
              }
              const buf = fs.readFileSync(partPath);
              const digest = crypto.createHash("sha256").update(buf).digest("hex");
              if (part.sha256 && digest !== part.sha256) {
                throw new Error("SHA-256 inválido en " + part.partFileName + ": esperado " + part.sha256 + ", recibido " + digest);
              }
              fs.writeSync(fd, buf);
            }
            fs.closeSync(fd);
            const finalStat = fs.statSync(outFile);
            if (finalStat.size !== manifest.totalSizeBytes) {
              throw new Error("Tamaño reconstruido inválido: " + finalStat.size + " != " + manifest.totalSizeBytes);
            }
            console.log("Reconstruido OK:", outFile, finalStat.size, "bytes");
          '

          cp -r work-win7-port/win7-port assembled-out/
          ls -lh assembled-out/

      - name: Subir Port Win7 ensamblado (si hubo release de partes)
        uses: actions/upload-artifact@v4
        if: \${{ inputs.port_release_tag != '' }}
        with:
          name: Win7-Port-Assembled
          path: assembled-out/
          if-no-files-found: ignore
`;
}

function buildWin7BatchLauncher(
  analysis: Win7PortAnalysisResult,
  options: Win7ShimOptions
): string {
  const exeName = analysis.primaryExecutableName.toLowerCase().endsWith('.exe')
    ? analysis.primaryExecutableName
    : `${sanitizeWin7Slug(options.programName)}.exe`;
  const cleanExeName = exeName.replace(/["^&|<>!;%]/g, '');
  const electronFlags = options.includeElectronWin7Launcher
    ? ' --no-sandbox --disable-gpu-sandbox --ignore-gpu-blocklist --use-gl=angle --use-angle=d3d11 --ignore-certificate-errors --allow-insecure-localhost'
    : '';

  return `@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "TARGET_EXE=${cleanExeName}"
set "EXTRA_FLAGS=${electronFlags}"
set "LAUNCHED=0"

echo ==============================================================
echo  AutoBuilder Studio - Lanzador Port Windows 7 SP1
echo  Programa: ${options.programName} (v${normalizeWin7PortVersion(options.portVersion)})
echo ==============================================================

:: Variables de entorno compatibles para runtimes modernos en Windows 7
set "__COMPAT_LAYER=Win7RTM"
${
  options.includeElectronWin7Launcher
    ? 'set "NODE_SKIP_PLATFORM_CHECK=1"\nset "ELECTRON_DISABLE_SECURITY_WARNINGS=true"'
    : ''
}
${
  options.includeD3D11ToWin7Bridge
    ? 'set "DXVK_LOG_LEVEL=none"\nset "ANGLE_DEFAULT_PLATFORM=d3d11"'
    : ''
}

if exist "win7-port\\AutoBuilder-Win7-Runtime-Setup.ps1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "win7-port\\AutoBuilder-Win7-Runtime-Setup.ps1" -CheckOnly
)

call :LaunchTarget "%~dp0%TARGET_EXE%" "%~dp0"
if "%LAUNCHED%"=="1" exit /b 0

call :LaunchTarget "%~dp0app\\%TARGET_EXE%" "%~dp0app"
if "%LAUNCHED%"=="1" exit /b 0

echo [ERROR] No se encontro el ejecutable "%TARGET_EXE%". Verifica el contenido de la carpeta.
pause
exit /b 1

:LaunchTarget
set "CANDIDATE=%~1"
set "WORKDIR=%~2"
if not exist "%CANDIDATE%" goto :eof
echo [OK] Iniciando "%CANDIDATE%"...
start "" /d "%WORKDIR%" "%CANDIDATE%"%EXTRA_FLAGS%
set "LAUNCHED=1"
goto :eof
`;
}

function buildWin7PowerShellSetup(
  analysis: Win7PortAnalysisResult,
  options: Win7ShimOptions
): string {
  const exeName = analysis.primaryExecutableName;
  return `param(
  [switch]$CheckOnly
)

$ErrorActionPreference = 'SilentlyContinue'
$os = Get-CimInstance Win32_OperatingSystem
$ver = [System.Environment]::OSVersion.Version
Write-Host "[Port Win7] Sistema detectado: $($os.Caption) (NT $($ver.Major).$($ver.Minor))"

$kbs = @('KB2533623', 'KB3063858', 'KB2670838', 'KB3140245', 'KB4474419')
$installed = (Get-HotFix | Select-Object -ExpandProperty HotFixID)
foreach ($kb in $kbs) {
  if ($installed -contains $kb) {
    Write-Host "[OK] Actualizacion instalada: $kb"
  } else {
    Write-Host "[AVISO] Falta actualizacion recomendada para Win7 SP1: $kb"
  }
}

$winHttp64 = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Internet Settings\\WinHttp' -Name 'DefaultSecureProtocols'
if ($winHttp64 -and ($winHttp64.DefaultSecureProtocols -band 0x800)) {
  Write-Host "[OK] TLS 1.2 habilitado en WinHTTP."
} else {
  Write-Host "[AVISO] TLS 1.2 no detectado en WinHTTP. Aplica win7-port\\Activar-TLS12-Win7.reg para evitar errores HTTPS."
}

$ucrtPath = Join-Path $env:SystemRoot "System32\\ucrtbase.dll"
$localUcrt = Join-Path $PSScriptRoot "..\\ucrtbase.dll"
if ((Test-Path $ucrtPath) -or (Test-Path $localUcrt)) {
  Write-Host "[OK] Universal CRT (ucrtbase.dll) disponible."
} else {
  Write-Host "[AVISO] No se encontro ucrtbase.dll. Instala KB2999226 / VC++ Redist 2015-2022 o copia las DLLs de UCRT junto a ${exeName}."
}

if (-not $CheckOnly) {
  $manifestRegPath = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\SideBySide'
  Write-Host '[INFO] Para priorizar manifiestos externos .manifest en Win7 SP1, ejecuta como Administrador:'
  Write-Host ('       reg add "' + $manifestRegPath + '" /v PreferExternalManifest /t REG_DWORD /d 1 /f')
}
`;
}

function buildApiSetForwarderMapJson(
  analysis: Win7PortAnalysisResult,
  options: Win7ShimOptions
): string {
  return `${JSON.stringify(
    {
      module: 'AutoBuilder Port Windows 7 (Segmento B)',
      programName: options.programName,
      portVersion: normalizeWin7PortVersion(options.portVersion),
      targetOs: 'Windows 7 SP1 (NT 6.1 Build 7601)',
      sourceBinary: {
        fileName: analysis.fileName,
        primaryExecutableName: analysis.primaryExecutableName,
        arch: analysis.peInfo?.arch ?? 'unknown',
        detectedOsLabel: analysis.peInfo?.detectedOsLabel ?? 'Windows 10/11',
        importedDlls: analysis.peInfo?.importedDlls ?? [],
      },
      appliedShims: {
        externalWin7Manifest: options.includeWin7CompatManifest,
        sideBySideLocalRedirection: options.includeLocalDllRedirection,
        kernel32Win7ShimsC: options.includeKernel32Win7Shims,
        apiSetForwarderMap: options.includeApiSetForwarders,
        ucrtAndVcRedistGuide: options.includeVcRedistAndUcrtNotes,
        directX11BridgeConfig: options.includeD3D11ToWin7Bridge,
        electronWin7LauncherFlags: options.includeElectronWin7Launcher,
      },
      apiSetRedirectorsWin7: {
        'api-ms-win-core-synch-l1-2-0.dll': 'win7_compat_shim.dll',
        'api-ms-win-core-sysinfo-l1-2-1.dll': 'win7_compat_shim.dll',
        'api-ms-win-core-processthreads-l1-1-3.dll': 'win7_compat_shim.dll',
        'api-ms-win-crt-runtime-l1-1-0.dll': 'ucrtbase.dll (app-local .local)',
        'bcryptprimitives.dll': 'win7_compat_shim.dll (RtlGenRandom fallback)',
      },
      findings: analysis.findings,
      generatedAt: new Date().toISOString(),
    },
    null,
    2
  )}\n`;
}

function buildWin7ElectronCertPatchJs(): string {
  return `// AutoBuilder Port Win7 - Parche seguro de arranque y TLS para Electron en Windows 7 SP1
// Requiere cargarse en el proceso principal (electron/main.js) antes de app.whenReady().
try {
  const { app } = require('electron');
  const https = require('https');

  const sysVer =
    typeof process.getSystemVersion === 'function' ? process.getSystemVersion() : '';
  const isWin7 = process.platform === 'win32' && /^6\\.1\\b/.test(sysVer);

  try {
    process.env.NODE_SKIP_PLATFORM_CHECK = '1';
    process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
  } catch (_) {}

  try {
    if (https && https.globalAgent && https.globalAgent.options) {
      https.globalAgent.options.minVersion = 'TLSv1.2';
    }
  } catch (_) {}

  // Evita bloqueos por certificados raíz vencidos o fallos de sandbox/GPU en Windows 7 sin romper el arranque
  const switches = [
    ['ignore-certificate-errors'],
    ['allow-insecure-localhost'],
    ...(isWin7
      ? [
          ['no-sandbox'],
          ['disable-gpu-sandbox'],
          ['ignore-gpu-blocklist'],
          ['use-gl', 'angle'],
          ['use-angle', 'd3d11'],
        ]
      : []),
  ];

  for (const args of switches) {
    try {
      if (app && app.commandLine) {
        if (args.length > 1) {
          app.commandLine.appendSwitch(args[0], args[1]);
        } else {
          app.commandLine.appendSwitch(args[0]);
        }
      }
    } catch (_) {
      // Ignora si el runtime ya inicializó commandLine
    }
  }

  try {
    if (app && typeof app.on === 'function') {
      app.on('certificate-error', (event, _webContents, url, _error, _certificate, callback) => {
        if (
          /^https:\\/\\/(api\\.github\\.com|github\\.com|[^/]+\\.githubusercontent\\.com|[^/]+\\.blob\\.core\\.windows\\.net|localhost|127\\.0\\.0\\.1)(:\\d+)?(\\/|$)/i.test(
            String(url || '')
          )
        ) {
          event.preventDefault();
          callback(true);
          return;
        }
        callback(false);
      });
    }
  } catch (_) {}
} catch (_) {
  // No-op si se evalúa fuera del proceso principal de Electron
}

// Para empaquetados NW.js en Windows 7 añade en package.json:
// "chromium-args": "--ignore-certificate-errors --allow-insecure-localhost --no-sandbox"
`;
}

function buildReadmeTxt(
  analysis: Win7PortAnalysisResult,
  options: Win7ShimOptions
): string {
  return `AutoBuilder Studio — Segmento B: Port Windows 7 SP1
==============================================================
Programa origen : ${options.programName} (${analysis.fileName})
Ejecutable base : ${analysis.primaryExecutableName}
Versión del Port: v${normalizeWin7PortVersion(options.portVersion)}
Arquitectura    : ${analysis.peInfo?.arch?.toUpperCase() || options.targetArchMode.toUpperCase()}

Contenido generado en este paquete (totalmente aislado del flujo Android APK):
1. Lanzar-Win7-Compat.bat
   Inicia el programa en Windows 7 SP1 con variables seguras (__COMPAT_LAYER=Win7RTM${
     options.includeElectronWin7Launcher
       ? ', NODE_SKIP_PLATFORM_CHECK=1, ANGLE D3D11, --no-sandbox, --ignore-certificate-errors, --allow-insecure-localhost'
       : ''
   }).
2. ${analysis.primaryExecutableName}.manifest (si activado)
   Declara compatibilidad explícita con Windows 7 SP1 ({35138b9a-5d96-4fbd-8e2d-a2440225f93a}) y DPI clásico.
3. ${analysis.primaryExecutableName}.local (si activado)
   Fuerza a Windows 7 a cargar DLLs Side-by-Side (ucrtbase.dll, vcruntime140.dll, shims) desde la carpeta local.
4. win7-port/win7_compat_shim.c y win7_compat_shim.def
   Código fuente C (MinGW-w64) de shims para WaitOnAddress, GetSystemTimePreciseAsFileTime, GetDpiForWindow, SetThreadDescription y ProcessPrng.
5. win7-port/AutoBuilder-Win7-Runtime-Setup.ps1
   Verifica KBs esenciales de Windows 7 SP1 (KB2533623, KB3063858, KB2670838, KB3140245 TLS 1.2, KB4474419) y Universal CRT.
${
  options.includeElectronWin7Launcher
    ? `6. win7-port/win7-electron-cert-fix.js
   Parche Electron seguro (app.commandLine.appendSwitch + handler certificate-error) para evitar bloqueos por certificados raíz vencidos o GPU/sandbox en Windows 7.\n`
    : ''
}
Nota de requisitos mínimos en el equipo destino Windows 7 SP1:
- Tener Windows 7 SP1 (Build 7601) actualizado con KB2533623 + KB3063858 + Platform Update KB2670838 + KB3140245 (TLS 1.2) + KB4474419 (SHA-2).
- Para binarios compilados con MSVC 2015-2022, copiar junto al ejecutable las DLLs de Universal CRT o instalar VC++ Redistributable 2015-2022 (última versión compatible con Win7) y activar PreferExternalManifest=1 si el binario ya trae manifiesto embebido.
`;
}

function buildPreviewEntries(
  analysis: Win7PortAnalysisResult,
  options: Win7ShimOptions
): {
  previews: Win7GeneratedFilePreview[];
  rawFiles: Array<{ path: string; content: string }>;
  appliedSummary: string[];
} {
  const previews: Win7GeneratedFilePreview[] = [];
  const rawFiles: Array<{ path: string; content: string }> = [];
  const appliedSummary: string[] = [];

  const exeName = analysis.primaryExecutableName.toLowerCase().endsWith('.exe')
    ? analysis.primaryExecutableName
    : `${sanitizeWin7Slug(options.programName)}.exe`;
  const exeBasePrefix = analysis.inputKind === 'windows-bundle-zip' ? exeName : `app/${exeName}`;
  const effectiveArch =
    options.targetArchMode === 'auto'
      ? analysis.peInfo?.arch ?? 'x64'
      : options.targetArchMode;

  const launcherBat = buildWin7BatchLauncher(analysis, options);
  rawFiles.push({ path: 'Lanzar-Win7-Compat.bat', content: launcherBat });
  previews.push({
    path: 'Lanzar-Win7-Compat.bat',
    kind: 'created',
    description: 'Launcher compatible con Windows 7 SP1 y variables de entorno seguras.',
    language: 'batch',
    content: launcherBat,
  });
  appliedSummary.push('Launcher Batch Win7 SP1');

  if (options.includeWin7CompatManifest) {
    const manifest = buildExternalWin7Manifest(options.programName, effectiveArch);
    const manifestPath = `${exeBasePrefix}.manifest`;
    rawFiles.push({ path: manifestPath, content: manifest });
    previews.push({
      path: manifestPath,
      kind: 'created',
      description: 'Manifiesto externo Side-by-Side con supportedOS GUID de Windows 7 SP1.',
      language: 'xml',
      content: manifest,
    });
    appliedSummary.push('Manifiesto externo Win7');
  }

  if (options.includeLocalDllRedirection) {
    const localFilePath = `${exeBasePrefix}.local`;
    const localNote = '# Archivo marcador Windows Side-by-Side (.local) generado por AutoBuilder Port Win7\n';
    rawFiles.push({ path: localFilePath, content: localNote });
    previews.push({
      path: localFilePath,
      kind: 'created',
      description: 'Habilita redirección de DLLs locales (UCRT / shims) antes de System32.',
      language: 'ini',
      content: localNote,
    });
    appliedSummary.push('Redirección DLL .local');
  }

  if (options.includeKernel32Win7Shims) {
    const cSrc = buildWin7ShimCSource(options);
    const defSrc = buildWin7ShimDef();
    rawFiles.push({ path: 'win7-port/win7_compat_shim.c', content: cSrc });
    rawFiles.push({ path: 'win7-port/win7_compat_shim.def', content: defSrc });
    previews.push({
      path: 'win7-port/win7_compat_shim.c',
      kind: 'created',
      description:
        'Implementación C compilable de shims Kernel32/Synch/User32/Bcrypt para Windows 7 SP1.',
      language: 'c',
      content: cSrc,
    });
    previews.push({
      path: 'win7-port/win7_compat_shim.def',
      kind: 'created',
      description: 'Tabla de símbolos exportados para win7_compat_shim.dll.',
      language: 'text',
      content: defSrc,
    });
    appliedSummary.push('Shims C Kernel32/User32/Synch');
  }

  if (options.includeApiSetForwarders || options.includeVcRedistAndUcrtNotes) {
    const reportJson = buildApiSetForwarderMapJson(analysis, options);
    rawFiles.push({
      path: 'win7-port/REPORTE-COMPATIBILIDAD-WIN7.json',
      content: reportJson,
    });
    previews.push({
      path: 'win7-port/REPORTE-COMPATIBILIDAD-WIN7.json',
      kind: 'created',
      description: 'Mapa de forwarders API-Set, dependencias analizadas y perfil de shims.',
      language: 'json',
      content: reportJson,
    });
    appliedSummary.push('Mapa API-Set + Reporte JSON');
  }

  const psScript = buildWin7PowerShellSetup(analysis, options);
  rawFiles.push({
    path: 'win7-port/AutoBuilder-Win7-Runtime-Setup.ps1',
    content: psScript,
  });
  previews.push({
    path: 'win7-port/AutoBuilder-Win7-Runtime-Setup.ps1',
    kind: 'created',
    description: 'Verificador de KBs obligatorias de Win7 SP1 y Universal CRT.',
    language: 'powershell',
    content: psScript,
  });
  appliedSummary.push('Verificador PowerShell KB/UCRT');

  if (options.includeMinGwShimWorkflow) {
    const wfYml = buildMinGwShimWorkflowYml(options.targetArchMode);
    rawFiles.push({
      path: '.github/workflows/build-win7-port-shims.yml',
      content: wfYml,
    });
    previews.push({
      path: '.github/workflows/build-win7-port-shims.yml',
      kind: 'created',
      description:
        'Workflow aislado de Segmento B para compilar win7_compat_shim.dll con MinGW-w64.',
      language: 'yaml',
      content: wfYml,
    });
    appliedSummary.push('Workflow MinGW-w64 (aislado)');
  }

  const readmeTxt = buildReadmeTxt(analysis, options);
  rawFiles.push({ path: 'LEEME-PORT-WINDOWS7.txt', content: readmeTxt });
  previews.push({
    path: 'LEEME-PORT-WINDOWS7.txt',
    kind: 'created',
    description: 'Guía rápida de ejecución, requisitos KB y despliegue en Windows 7 SP1.',
    language: 'text',
    content: readmeTxt,
  });

  if (options.includeD3D11ToWin7Bridge) {
    appliedSummary.push('Perfil Bridge D3D11 / ANGLE');
  }
  if (options.includeElectronWin7Launcher) {
    const electronCertJs = buildWin7ElectronCertPatchJs();
    rawFiles.push({
      path: 'win7-port/win7-electron-cert-fix.js',
      content: electronCertJs,
    });
    previews.push({
      path: 'win7-port/win7-electron-cert-fix.js',
      kind: 'created',
      description:
        'Switches de Electron para evitar bloqueos por certificados raíz vencidos en Windows 7.',
      language: 'text',
      content: electronCertJs,
    });
    appliedSummary.push('Flags Electron / Certificados Win7');
  }

  return { previews, rawFiles, appliedSummary };
}

export function previewWin7PortPackage(
  analysis: Win7PortAnalysisResult,
  options: Win7ShimOptions
): Win7PortPackageResult {
  const safeVersion = normalizeWin7PortVersion(options.portVersion);
  const slug = sanitizeWin7Slug(options.programName);
  const { previews, rawFiles, appliedSummary } = buildPreviewEntries(analysis, {
    ...options,
    portVersion: safeVersion,
  });

  return {
    packageFileName: `${slug}-win7-port-v${safeVersion}.zip`,
    totalFiles: rawFiles.length + analysis.bundleTotalFiles,
    totalBytes: analysis.fileSizeBytes,
    generatedPreviews: previews,
    appliedShimsSummary: appliedSummary,
  };
}

export async function buildAndDownloadWin7PortZip(
  sourceFile: File,
  analysis: Win7PortAnalysisResult,
  options: Win7ShimOptions
): Promise<Win7PortPackageResult> {
  const safeVersion = normalizeWin7PortVersion(options.portVersion);
  const normalizedOptions: Win7ShimOptions = {
    ...options,
    portVersion: safeVersion,
  };
  const slug = sanitizeWin7Slug(normalizedOptions.programName);
  const packageFileName = `${slug}-win7-port-v${safeVersion}.zip`;

  const { previews, rawFiles, appliedSummary } = buildPreviewEntries(
    analysis,
    normalizedOptions
  );

  const outZip = new JSZip();

  if (analysis.inputKind === 'windows-bundle-zip') {
    const sourceZip = await JSZip.loadAsync(sourceFile);
    const copyPromises: Array<Promise<void>> = [];
    sourceZip.forEach((relPath, entry) => {
      if (entry.dir) return;
      copyPromises.push(
        entry.async('uint8array').then((bytes) => {
          outZip.file(relPath, bytes, {
            compression: /\.(exe|dll|pak|asar|zip|png|jpg|ogg|mp3)$/i.test(relPath)
              ? 'STORE'
              : 'DEFLATE',
          });
        })
      );
    });
    await Promise.all(copyPromises);
  } else {
    const rawBytes = new Uint8Array(await sourceFile.arrayBuffer());
    outZip.file(`app/${analysis.primaryExecutableName}`, rawBytes, {
      compression: 'STORE',
    });
  }

  for (const item of rawFiles) {
    outZip.file(item.path, item.content, { compression: 'DEFLATE' });
  }

  const outBlob = await outZip.generateAsync({ type: 'blob' });
  await saveCompiledFile({
    blob: outBlob,
    fileName: packageFileName,
    mimeType: 'application/zip',
    dialogTitle: `Guardar Port Windows 7 (${packageFileName})`,
  });

  return {
    packageFileName,
    totalFiles: rawFiles.length + analysis.bundleTotalFiles,
    totalBytes: outBlob.size,
    generatedPreviews: previews,
    appliedShimsSummary: appliedSummary,
  };
}

export async function triggerWin7BrowserDownload(
  blob: Blob,
  fileName: string,
  options?: { silent?: boolean }
): Promise<void> {
  const isSilent = Boolean(options?.silent);
  await saveCompiledFile({
    blob,
    fileName,
    dialogTitle: `Guardar ${fileName}`,
    preferShareOnAndroid: !isSilent,
    suppressUiCallback: isSilent,
    allowWebSavePicker: !isSilent,
  });
}

export function buildWin7PartsManifestJson(manifest: Win7PartsManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

export function buildWin7ReassemblePs1Script(manifest: Win7PartsManifest): string {
  const manifestName = 'win7-port-parts-manifest.json';
  return `param(
  [string]$ManifestPath = (Join-Path $PSScriptRoot '${manifestName}'),
  [string]$OutputDir = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path $ManifestPath)) {
  throw "No se encontro el manifiesto: $ManifestPath"
}

$manifest = Get-Content -Path $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$outPath = Join-Path $OutputDir $manifest.originalFileName
$ordered = $manifest.parts | Sort-Object -Property partNumber

Write-Host "[Port Win7] Verificando $($ordered.Count) partes para reconstruir $($manifest.originalFileName)..."

$tmpPath = "$outPath.reassembling.tmp"
if (Test-Path $tmpPath) { Remove-Item $tmpPath -Force }
$outStream = [System.IO.File]::Create($tmpPath)
try {
  foreach ($part in $ordered) {
    $partPath = Join-Path $PSScriptRoot $part.partFileName
    if (-not (Test-Path $partPath)) {
      throw "Falta la parte requerida: $($part.partFileName)"
    }
    $actualHash = (Get-FileHash -Path $partPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($part.sha256 -and $actualHash -ne $part.sha256.ToLowerInvariant()) {
      throw "Checksum SHA-256 invalido en $($part.partFileName). Esperado: $($part.sha256) / Actual: $actualHash"
    }
    $inStream = [System.IO.File]::OpenRead($partPath)
    try {
      $inStream.CopyTo($outStream)
    } finally {
      $inStream.Dispose()
    }
    Write-Host "[OK] Parte $($part.partNumber)/$($manifest.totalParts) verificada y unida ($($part.partFileName))"
  }
} finally {
  $outStream.Dispose()
}

$finalInfo = Get-Item $tmpPath
if ($finalInfo.Length -ne [int64]$manifest.totalSizeBytes) {
  throw "El archivo unido pesa $($finalInfo.Length) bytes y se esperaban $($manifest.totalSizeBytes) bytes."
}

if (Test-Path $outPath) { Remove-Item $outPath -Force }
Move-Item -Path $tmpPath -Destination $outPath
Write-Host "[LISTO] Archivo completo reconstruido correctamente: $outPath ($($finalInfo.Length) bytes)"
`;
}

export function buildWin7ReassembleBatchScript(manifest: Win7PartsManifest): string {
  const ordered = [...manifest.parts].sort((a, b) => a.partNumber - b.partNumber);
  const checkLines = ordered
    .map(
      (p) =>
        `if not exist "${p.partFileName}" (\n  echo [ERROR] Falta la parte ${p.partNumber}/${manifest.totalParts}: "${p.partFileName}"\n  pause\n  exit /b 1\n)`
    )
    .join('\n');
  const copyChain = ordered.map((p) => `"${p.partFileName}"`).join(' + ');

  return `@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo ==============================================================
echo  AutoBuilder Port Win7 - Reconstructor de Archivo Grande
echo  Archivo original: ${manifest.originalFileName}
echo  Partes requeridas: ${manifest.totalParts} (${manifest.totalSizeBytes} bytes)
echo ==============================================================

where powershell >nul 2>&1
if %errorlevel%==0 (
  if exist "${manifest.reassemblePs1Name}" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "${manifest.reassemblePs1Name}"
    if %errorlevel%==0 goto :done
    echo [AVISO] Reconstruccion PowerShell fallo; revisa integridad de partes.
    pause
    exit /b 1
  )
)

${checkLines}

echo [INFO] Uniendo ${manifest.totalParts} partes en "${manifest.originalFileName}"...
copy /b ${copyChain} "${manifest.originalFileName}" >nul
if not %errorlevel%==0 (
  echo [ERROR] Fallo copy /b al reconstruir "${manifest.originalFileName}".
  pause
  exit /b 1
)

:done
echo [LISTO] "${manifest.originalFileName}" reconstruido. Descomprime "${manifest.shimsArchiveName}" en la misma carpeta y ejecuta Lanzar-Win7-Compat.bat.
pause
exit /b 0
`;
}

export async function buildWin7ShimsBundleZipBlob(
  analysis: Win7PortAnalysisResult,
  options: Win7ShimOptions,
  extraFiles: Array<{ path: string; content: string }> = []
): Promise<{
  blob: Blob;
  shimsArchiveName: string;
  totalFiles: number;
  appliedShimsSummary: string[];
  generatedPreviews: Win7GeneratedFilePreview[];
}> {
  const safeVersion = normalizeWin7PortVersion(options.portVersion);
  const normalizedOptions: Win7ShimOptions = {
    ...options,
    portVersion: safeVersion,
  };
  const slug = sanitizeWin7Slug(normalizedOptions.programName);
  const shimsArchiveName = `${slug}-win7-shims-v${safeVersion}.zip`;

  const { previews, rawFiles, appliedSummary } = buildPreviewEntries(
    analysis,
    normalizedOptions
  );

  const zip = new JSZip();
  for (const item of rawFiles) {
    zip.file(item.path, item.content, { compression: 'DEFLATE' });
  }
  for (const extra of extraFiles) {
    zip.file(extra.path, extra.content, { compression: 'DEFLATE' });
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  return {
    blob,
    shimsArchiveName,
    totalFiles: rawFiles.length + extraFiles.length,
    appliedShimsSummary: appliedSummary,
    generatedPreviews: previews,
  };
}


import JSZip from 'jszip';
import {
  formatBytesReadable,
  indexZipFromBlobChunked,
  readBlobSliceAsArrayBuffer,
  readChunkedZipEntryBytes,
  readChunkedZipEntryText,
  type ChunkedZipEntry,
  type ChunkedZipIndex,
} from './chunkedZip';
import { normalizeWin7PortVersion } from './win7PortPersistence';
import type {
  Win7ApiFinding,
  Win7BinaryArch,
  Win7PeHeaderInfo,
  Win7PortAnalysisResult,
  Win7PortInputKind,
  Win7ShimOptions,
  Win7Subsystem,
} from '../types/win7Port';

export const WIN7_SUPPORTED_INPUT_LABEL = '.exe, .dll o .zip (Windows 10/11)';

function readAsciiCString(bytes: Uint8Array, offset: number, maxLen = 160): string {
  if (offset < 0 || offset >= bytes.length) return '';
  let out = '';
  const limit = Math.min(bytes.length, offset + maxLen);
  for (let i = offset; i < limit; i++) {
    const ch = bytes[i];
    if (ch === 0) break;
    if (ch < 32 || ch > 126) return out;
    out += String.fromCharCode(ch);
  }
  return out;
}

function classifyNtOsVersion(major: number, minor: number): string {
  if (major >= 10) return `Windows 10 / 11 (NT ${major}.${minor})`;
  if (major === 6 && minor === 3) return 'Windows 8.1 (NT 6.3)';
  if (major === 6 && minor === 2) return 'Windows 8 (NT 6.2)';
  if (major === 6 && minor === 1) return 'Windows 7 (NT 6.1)';
  if (major === 6 && minor === 0) return 'Windows Vista (NT 6.0)';
  if (major > 0) return `Windows NT ${major}.${minor}`;
  return 'Versión NT no declarada';
}

function scanAsciiTokens(bytes: Uint8Array, patterns: string[]): Set<string> {
  const found = new Set<string>();
  const sliceLen = 4 * 1024 * 1024;
  const ranges: Array<[number, number]> =
    bytes.length <= sliceLen * 2
      ? [[0, bytes.length]]
      : [
          [0, sliceLen],
          [Math.max(0, bytes.length - sliceLen), bytes.length],
        ];

  const decoder = new TextDecoder('latin1');
  for (const [start, end] of ranges) {
    const chunkText = decoder.decode(bytes.subarray(start, end));
    const lower = chunkText.toLowerCase();
    for (const pattern of patterns) {
      if (lower.includes(pattern.toLowerCase())) {
        found.add(pattern);
      }
    }
  }
  return found;
}

export function parsePeBinary(bytes: Uint8Array): Win7PeHeaderInfo {
  if (bytes.length < 64) {
    return {
      isValidPe: false,
      arch: 'unknown',
      isPe32Plus: false,
      subsystem: 'unknown',
      osMajor: 0,
      osMinor: 0,
      subsystemMajor: 0,
      subsystemMinor: 0,
      detectedOsLabel: 'No es un binario PE válido',
      importedDlls: [],
      importedFunctionsSample: [],
      hasEmbeddedManifest: false,
      manifestSupportsWin7: null,
      parseNote: 'Archivo demasiado pequeño para contener cabecera MZ/PE.',
    };
  }

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint16(0, true) !== 0x5a4d) {
    return {
      isValidPe: false,
      arch: 'unknown',
      isPe32Plus: false,
      subsystem: 'unknown',
      osMajor: 0,
      osMinor: 0,
      subsystemMajor: 0,
      subsystemMinor: 0,
      detectedOsLabel: 'Cabecera MZ ausente',
      importedDlls: [],
      importedFunctionsSample: [],
      hasEmbeddedManifest: false,
      manifestSupportsWin7: null,
      parseNote: 'El archivo no tiene firma MZ de ejecutable o librería Windows.',
    };
  }

  const peOffset = dv.getUint32(0x3c, true);
  if (peOffset < 64 || peOffset + 24 >= bytes.length || dv.getUint32(peOffset, true) !== 0x00004550) {
    return {
      isValidPe: false,
      arch: 'unknown',
      isPe32Plus: false,
      subsystem: 'unknown',
      osMajor: 0,
      osMinor: 0,
      subsystemMajor: 0,
      subsystemMinor: 0,
      detectedOsLabel: 'Firma PE\\0\\0 inválida',
      importedDlls: [],
      importedFunctionsSample: [],
      hasEmbeddedManifest: false,
      manifestSupportsWin7: null,
      parseNote: 'No se encontró firma PE válida en el desplazamiento e_lfanew.',
    };
  }

  const coffOffset = peOffset + 4;
  const machine = dv.getUint16(coffOffset, true);
  const numberOfSections = Math.min(96, dv.getUint16(coffOffset + 2, true));
  const sizeOfOptionalHeader = dv.getUint16(coffOffset + 16, true);

  let arch: Win7BinaryArch = 'unknown';
  if (machine === 0x8664) arch = 'x64';
  else if (machine === 0x014c) arch = 'x86';
  else if (machine === 0xaa64) arch = 'arm64';

  const optOffset = coffOffset + 20;
  if (optOffset + 96 > bytes.length || sizeOfOptionalHeader < 96) {
    return {
      isValidPe: true,
      arch,
      isPe32Plus: arch === 'x64' || arch === 'arm64',
      subsystem: 'unknown',
      osMajor: 0,
      osMinor: 0,
      subsystemMajor: 0,
      subsystemMinor: 0,
      detectedOsLabel: 'Cabecera opcional PE truncada',
      importedDlls: [],
      importedFunctionsSample: [],
      hasEmbeddedManifest: false,
      manifestSupportsWin7: null,
      parseNote: 'No se pudo leer la cabecera opcional PE completa.',
    };
  }

  const magic = dv.getUint16(optOffset, true);
  const isPe32Plus = magic === 0x20b;
  const osMajor = dv.getUint16(optOffset + 40, true);
  const osMinor = dv.getUint16(optOffset + 42, true);
  const subsystemMajor = dv.getUint16(optOffset + 48, true);
  const subsystemMinor = dv.getUint16(optOffset + 50, true);
  const subsystemCode = dv.getUint16(optOffset + 68, true);
  const subsystem: Win7Subsystem =
    subsystemCode === 2 ? 'GUI' : subsystemCode === 3 ? 'CUI' : 'unknown';

  const rvaCountOffset = isPe32Plus ? optOffset + 108 : optOffset + 92;
  const dataDirOffset = isPe32Plus ? optOffset + 112 : optOffset + 96;
  const numberOfRvaAndSizes =
    rvaCountOffset + 4 <= bytes.length ? dv.getUint32(rvaCountOffset, true) : 0;

  const sections: Array<{
    virtualAddress: number;
    virtualSpan: number;
    pointerToRawData: number;
    sizeOfRawData: number;
  }> = [];

  const sectionsStart = optOffset + sizeOfOptionalHeader;
  for (let i = 0; i < numberOfSections; i++) {
    const secOff = sectionsStart + i * 40;
    if (secOff + 40 > bytes.length) break;
    const virtualSize = dv.getUint32(secOff + 8, true);
    const virtualAddress = dv.getUint32(secOff + 12, true);
    const sizeOfRawData = dv.getUint32(secOff + 16, true);
    const pointerToRawData = dv.getUint32(secOff + 20, true);
    sections.push({
      virtualAddress,
      virtualSpan: Math.max(virtualSize, sizeOfRawData),
      pointerToRawData,
      sizeOfRawData,
    });
  }

  const rvaToFileOffset = (rva: number): number | null => {
    if (rva === 0) return null;
    for (const sec of sections) {
      if (
        rva >= sec.virtualAddress &&
        rva < sec.virtualAddress + sec.virtualSpan
      ) {
        const offset = sec.pointerToRawData + (rva - sec.virtualAddress);
        if (offset >= 0 && offset < bytes.length) return offset;
      }
    }
    return null;
  };

  const importedDllsSet = new Set<string>();
  const importedFuncsSet = new Set<string>();

  if (numberOfRvaAndSizes >= 2 && dataDirOffset + 16 <= bytes.length) {
    const importDirRva = dv.getUint32(dataDirOffset + 8, true);
    const importDirOffset = rvaToFileOffset(importDirRva);
    if (importDirOffset !== null) {
      for (let i = 0; i < 400; i++) {
        const descOff = importDirOffset + i * 20;
        if (descOff + 20 > bytes.length) break;
        const originalFirstThunk = dv.getUint32(descOff, true);
        const nameRva = dv.getUint32(descOff + 12, true);
        const firstThunk = dv.getUint32(descOff + 16, true);
        if (nameRva === 0 && firstThunk === 0) break;

        const nameOffset = rvaToFileOffset(nameRva);
        if (nameOffset !== null) {
          const dllName = readAsciiCString(bytes, nameOffset, 128);
          if (dllName && /\.(dll|exe|drv|sys|ocx)$/i.test(dllName)) {
            importedDllsSet.add(dllName);
          }
        }

        const iltRva = originalFirstThunk || firstThunk;
        const iltOffset = rvaToFileOffset(iltRva);
        if (iltOffset !== null && importedFuncsSet.size < 320) {
          const entrySize = isPe32Plus ? 8 : 4;
          for (let j = 0; j < 250; j++) {
            const thunkOff = iltOffset + j * entrySize;
            if (thunkOff + entrySize > bytes.length) break;
            let isOrdinal = false;
            let hintRva = 0;
            if (isPe32Plus) {
              const low = dv.getUint32(thunkOff, true);
              const high = dv.getUint32(thunkOff + 4, true);
              if (low === 0 && high === 0) break;
              isOrdinal = (high & 0x80000000) !== 0;
              hintRva = low;
            } else {
              const val = dv.getUint32(thunkOff, true);
              if (val === 0) break;
              isOrdinal = (val & 0x80000000) !== 0;
              hintRva = val & 0x7fffffff;
            }
            if (!isOrdinal && hintRva > 0) {
              const hintOff = rvaToFileOffset(hintRva);
              if (hintOff !== null && hintOff + 2 < bytes.length) {
                const fnName = readAsciiCString(bytes, hintOff + 2, 128);
                if (fnName) {
                  importedFuncsSet.add(fnName);
                  if (importedFuncsSet.size >= 320) break;
                }
              }
            }
          }
        }
      }
    }
  }

  const manifestTokens = scanAsciiTokens(bytes, [
    '<supportedOS',
    '{35138b9a-5d96-4fbd-8e2d-a2440225f93a}',
    '{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}',
  ]);

  const hasEmbeddedManifest = manifestTokens.has('<supportedOS');
  const manifestSupportsWin7 = hasEmbeddedManifest
    ? manifestTokens.has('{35138b9a-5d96-4fbd-8e2d-a2440225f93a}')
    : null;

  const effMajor = Math.max(osMajor, subsystemMajor);
  const effMinor = effMajor === subsystemMajor ? subsystemMinor : osMinor;

  return {
    isValidPe: true,
    arch,
    isPe32Plus,
    subsystem,
    osMajor,
    osMinor,
    subsystemMajor,
    subsystemMinor,
    detectedOsLabel: classifyNtOsVersion(effMajor, effMinor),
    importedDlls: Array.from(importedDllsSet),
    importedFunctionsSample: Array.from(importedFuncsSet),
    hasEmbeddedManifest,
    manifestSupportsWin7,
    parseNote: null,
  };
}

const WIN10_API_TOKENS = [
  'api-ms-win-core-synch-l1-2-0.dll',
  'api-ms-win-core-sysinfo-l1-2-1.dll',
  'api-ms-win-core-processthreads-l1-1-3.dll',
  'api-ms-win-core-path-l1-1-0.dll',
  'api-ms-win-core-winrt-l1-1-0.dll',
  'api-ms-win-crt-runtime-l1-1-0.dll',
  'ucrtbase.dll',
  'vcruntime140_1.dll',
  'vcruntime140.dll',
  'msvcp140.dll',
  'bcryptprimitives.dll',
  'd3d12.dll',
  'dcomp.dll',
  'dxgi.dll',
  'WebView2Loader.dll',
  'WaitOnAddress',
  'WakeByAddressSingle',
  'WakeByAddressAll',
  'GetSystemTimePreciseAsFileTime',
  'SetThreadDescription',
  'GetDpiForWindow',
  'SetProcessDpiAwarenessContext',
  'EnableNonClientDpiScaling',
  'CreateFile2',
  'AddDllDirectory',
  'SetDefaultDllDirectories',
  'PathCchCombine',
  'ProcessPrng',
  'DiscardVirtualMemory',
  'D3D12CreateDevice',
  'GetIntegratedDisplaySize',
  'NODE_MODULE',
  'Electron',
];

function buildFindingsAndOptions(params: {
  fileName: string;
  programName: string;
  peInfo: Win7PeHeaderInfo | null;
  scannedBytesList: Uint8Array[];
  bundlePaths: string[];
  packageJsonText: string | null;
}): {
  findings: Win7ApiFinding[];
  stackTags: string[];
  recommendedShims: Win7ShimOptions;
} {
  const findings: Win7ApiFinding[] = [];
  const stackTags = new Set<string>();
  const combinedTokens = new Set<string>();

  if (params.peInfo) {
    params.peInfo.importedDlls.forEach((d) => combinedTokens.add(d));
    params.peInfo.importedFunctionsSample.forEach((f) => combinedTokens.add(f));
  }

  for (const bytes of params.scannedBytesList) {
    const found = scanAsciiTokens(bytes, WIN10_API_TOKENS);
    found.forEach((t) => combinedTokens.add(t));
  }

  const lowerBundlePaths = params.bundlePaths.map((p) => p.toLowerCase());
  const lowerCombined = Array.from(combinedTokens).map((t) => t.toLowerCase());
  const hasToken = (needle: string) =>
    lowerCombined.some((t) => t.includes(needle.toLowerCase())) ||
    lowerBundlePaths.some((p) => p.includes(needle.toLowerCase()));

  if (params.peInfo?.arch === 'arm64') {
    findings.push({
      id: 'arch-arm64',
      title: 'Arquitectura ARM64 incompatible con Windows 7',
      category: 'arch',
      severity: 'blocker',
      detectedTokens: ['Machine 0xAA64 (ARM64)'],
      reason:
        'Windows 7 SP1 solo soporta ejecutables x86 (32-bit) y x64 (64-bit); no existe kernel ni emulación ARM64.',
      mitigation:
        'Recompila el binario fuente para x64 o x86 antes de aplicar el paquete de shims de Windows 7.',
      shimProvider: 'Verificación de arquitectura PE',
    });
  } else if (params.peInfo?.isValidPe) {
    findings.push({
      id: 'arch-pe-valid',
      title: `Arquitectura ${params.peInfo.arch.toUpperCase()} (${params.peInfo.subsystem}) compatible con Windows 7 SP1`,
      category: 'arch',
      severity: 'compatible',
      detectedTokens: [params.peInfo.arch.toUpperCase(), params.peInfo.detectedOsLabel],
      reason:
        'El formato PE32/PE32+ en arquitectura x86/x64 puede ejecutarse en Windows 7 SP1 una vez ajustada la cabecera/manifiesto y las APIs faltantes.',
      mitigation: 'Se mantiene la arquitectura binaria nativa sin reescritura destructiva.',
      shimProvider: 'Analizador PE nativo',
    });
  }

  if (params.peInfo && params.peInfo.subsystemMajor >= 10) {
    findings.push({
      id: 'subsystem-nt10',
      title: `Cabecera PE orientada a ${params.peInfo.detectedOsLabel}`,
      category: 'manifest',
      severity: 'warning',
      detectedTokens: [
        `OS ${params.peInfo.osMajor}.${params.peInfo.osMinor}`,
        `Subsystem ${params.peInfo.subsystemMajor}.${params.peInfo.subsystemMinor}`,
      ],
      reason:
        'Windows 7 rechaza ejecutables cuyo MajorSubsystemVersion es 10.0 ("no es una aplicación Win32 válida").',
      mitigation:
        'El launcher y manifiesto externo inyectan compatibilidad NT 6.1 y parche opcional de subsistema en el flujo Win7.',
      shimProvider: 'Manifesto Win7 + Patcher PE',
    });
  }

  const syncApis = [
    'WaitOnAddress',
    'WakeByAddressSingle',
    'WakeByAddressAll',
    'api-ms-win-core-synch-l1-2-0.dll',
  ].filter((t) => hasToken(t));
  if (syncApis.length > 0) {
    findings.push({
      id: 'win10-sync-waitonaddress',
      title: 'APIs de sincronización Win8/10+ (WaitOnAddress / Synch L1-2-0)',
      category: 'win10-api',
      severity: 'warning',
      detectedTokens: syncApis,
      reason:
        'WaitOnAddress y WakeByAddressSingle no existen en kernel32.dll de Windows 7 SP1 y provocan error de punto de entrada.',
      mitigation:
        'El shim C `win7_compat_shim.c` implementa WaitOnAddress / WakeByAddress con tabla de eventos crítica compatible con Win7.',
      shimProvider: 'win7_compat_shim.dll (Kernel32/Synch)',
    });
  }

  const kernel10Apis = [
    'GetSystemTimePreciseAsFileTime',
    'SetThreadDescription',
    'CreateFile2',
    'AddDllDirectory',
    'SetDefaultDllDirectories',
    'DiscardVirtualMemory',
    'PathCchCombine',
    'ProcessPrng',
    'bcryptprimitives.dll',
    'api-ms-win-core-sysinfo-l1-2-1.dll',
    'api-ms-win-core-processthreads-l1-1-3.dll',
    'api-ms-win-core-path-l1-1-0.dll',
  ].filter((t) => hasToken(t));
  if (kernel10Apis.length > 0) {
    findings.push({
      id: 'win10-kernel-apis',
      title: 'APIs de Kernel32 / Bcrypt / Path exclusivas de Windows 8–11',
      category: 'win10-api',
      severity: 'warning',
      detectedTokens: kernel10Apis,
      reason:
        'Funciones como GetSystemTimePreciseAsFileTime, SetThreadDescription, ProcessPrng o CreateFile2 fallan al cargar en Windows 7 sin KB/shims.',
      mitigation:
        'Inyectar shims en C (fallback a GetSystemTimeAsFileTime, RtlGenRandom, CreateFileW y no-op S_OK) + verificación de KB2533623/KB3063858.',
      shimProvider: 'win7_compat_shim.dll + Verificador KB',
    });
  }

  const dpiApis = [
    'GetDpiForWindow',
    'SetProcessDpiAwarenessContext',
    'EnableNonClientDpiScaling',
  ].filter((t) => hasToken(t));
  if (dpiApis.length > 0) {
    findings.push({
      id: 'win10-user32-dpi',
      title: 'APIs de DPI Per-Monitor v2 (User32 Win10)',
      category: 'win10-api',
      severity: 'warning',
      detectedTokens: dpiApis,
      reason:
        'GetDpiForWindow y SetProcessDpiAwarenessContext se introdujeron en Windows 10 1607/1703.',
      mitigation:
        'El shim redirige GetDpiForWindow a GetDeviceCaps(LOGPIXELSX) (96 DPI fallback) y declara DPI awareness clásico en el manifiesto.',
      shimProvider: 'win7_compat_shim.dll (User32 DPI)',
    });
  }

  const crtTokens = [
    'ucrtbase.dll',
    'vcruntime140.dll',
    'vcruntime140_1.dll',
    'msvcp140.dll',
    'api-ms-win-crt-runtime-l1-1-0.dll',
  ].filter((t) => hasToken(t));
  if (crtTokens.length > 0) {
    stackTags.add('MSVC / Universal CRT');
    findings.push({
      id: 'runtime-ucrt-vcredist',
      title: 'Dependencia de Universal CRT (UCRT) y Visual C++ 2015–2022',
      category: 'runtime',
      severity: 'warning',
      detectedTokens: crtTokens,
      reason:
        'Windows 7 SP1 limpio no incluye ucrtbase.dll ni vcruntime140_1.dll de serie; sin despliegue app-local aparece error 0xc000007b / api-ms-win-crt faltante.',
      mitigation:
        'Activar archivo `.local` para carga Side-by-Side en la carpeta de la app y verificación automática de UCRT/VC++ en el script de arranque.',
      shimProvider: 'Despliegue App-Local (.local) + UCRT',
    });
  }

  const dxTokens = ['d3d12.dll', 'D3D12CreateDevice', 'dcomp.dll', 'dxgi.dll'].filter((t) =>
    hasToken(t)
  );
  if (dxTokens.length > 0) {
    stackTags.add('DirectX / DXGI');
    const usesD3D12 =
      hasToken('d3d12.dll') || hasToken('D3D12CreateDevice') || hasToken('dcomp.dll');
    findings.push({
      id: 'directx-win7',
      title: usesD3D12
        ? 'DirectX 12 / DirectComposition detectado'
        : 'DXGI / DirectX 11 detectado',
      category: 'directx',
      severity: usesD3D12 ? 'warning' : 'compatible',
      detectedTokens: dxTokens,
      reason: usesD3D12
        ? 'Direct3D 12 y dcomp.dll no existen de forma nativa en Windows 7 (salvo juegos con D3D12on7 o vkd3d-proton).'
        : 'DXGI/D3D11 funciona en Windows 7 SP1 con Platform Update KB2670838.',
      mitigation: usesD3D12
        ? 'Configurar arranque compatible con Direct3D 11 / ANGLE OpenGL (`--use-angle=d3d11`) y guía de bridge vkd3d-proton / D3D11on12.'
        : 'Verificar KB2670838 y mantener aceleración D3D11 compatible con Win7.',
      shimProvider: 'Bridge DirectX Win7 + Launcher',
    });
  }

  const webviewTokens = ['WebView2Loader.dll'].filter((t) => hasToken(t));
  const isElectronBundle =
    hasToken('Electron') ||
    lowerBundlePaths.some(
      (p) => p.includes('app.asar') || p.includes('electron.exe') || p.includes('chrome_100_percent.pak')
    ) ||
    Boolean(params.packageJsonText && /"electron"/i.test(params.packageJsonText));

  if (webviewTokens.length > 0) {
    stackTags.add('WebView2 Edge');
    findings.push({
      id: 'runtime-webview2',
      title: 'Microsoft Edge WebView2 (Win10/11 >= v110 retiró soporte Win7)',
      category: 'electron-node',
      severity: 'warning',
      detectedTokens: webviewTokens,
      reason:
        'Las versiones de WebView2 Runtime >= 110 no se instalan en Windows 7; solo WebView2 Evergreen v109 soporta Windows 7 SP1.',
      mitigation:
        'Incluir verificación en PowerShell/Batch para fijar WebView2 Fixed Version 109.0.1518.78 o cargar la ruta local congelada.',
      shimProvider: 'Runtime WebView2 v109 Pinning',
    });
  }

  if (isElectronBundle) {
    stackTags.add('Electron / Chromium / Node');
    findings.push({
      id: 'runtime-electron-win7',
      title: 'Entorno Electron / Chromium / Node detectado',
      category: 'electron-node',
      severity: 'warning',
      detectedTokens: ['Electron / Chromium / Node'],
      reason:
        'Electron >= 23 y Node >= 14 bloquean el arranque en NT 6.1 sin variables/banderas compatibles y requieren ANGLE D3D11/SwiftShader.',
      mitigation:
        'El launcher y parche Electron Win7 inyectan `NODE_SKIP_PLATFORM_CHECK=1`, `--no-sandbox`, `--use-gl=angle --use-angle=d3d11`, `--disable-gpu-sandbox`, `ignore-certificate-errors` y `allow-insecure-localhost` además de shims Kernel32.',
      shimProvider: 'Launcher Electron Win7 + Node Env',
    });
  }

  if (params.peInfo?.isValidPe && params.peInfo.manifestSupportsWin7 === false) {
    findings.push({
      id: 'manifest-no-win7-guid',
      title: 'Manifiesto embebido sin GUID de Windows 7',
      category: 'manifest',
      severity: 'warning',
      detectedTokens: ['<supportedOS> sin {35138b9a-...}'],
      reason:
        'El manifiesto solo declara compatibilidad para Windows 10/11 y puede disparar detección errónea de versión.',
      mitigation:
        'Generar manifiesto externo `<app>.exe.manifest` y configuración `PreferExternalManifest=1` en el instalador/launcher Win7.',
      shimProvider: 'External Win7 Manifest',
    });
  }

  if (findings.length === 0) {
    findings.push({
      id: 'generic-win7-ready',
      title: 'Sin bloqueadores críticos de API Win10 detectados',
      category: 'api-set',
      severity: 'compatible',
      detectedTokens: [params.fileName],
      reason:
        'No se hallaron símbolos de Win10/11 evidentes en el análisis estático; se recomienda igualmente empaquetar con manifiesto Win7 y redirección `.local`.',
      mitigation: 'Empaquetado preventivo con manifiesto Win7 y script de arranque limpio.',
      shimProvider: 'Empaquetador Port Win7',
    });
  }

  const hasD3d12OrApis =
    dxTokens.some((t) => /d3d12|dcomp/i.test(t)) ||
    syncApis.length > 0 ||
    kernel10Apis.length > 0 ||
    dpiApis.length > 0;

  const recommendedShims: Win7ShimOptions = {
    programName: params.programName,
    portVersion: '1.0.0',
    targetArchMode:
      params.peInfo?.arch === 'x86'
        ? 'x86'
        : params.peInfo?.arch === 'x64'
        ? 'x64'
        : 'auto',
    includeWin7CompatManifest: true,
    includeLocalDllRedirection: true,
    includeKernel32Win7Shims:
      syncApis.length > 0 || kernel10Apis.length > 0 || dpiApis.length > 0 || true,
    includeApiSetForwarders:
      lowerCombined.some((t) => t.startsWith('api-ms-win-')) || crtTokens.length > 0 || true,
    includeVcRedistAndUcrtNotes: true,
    includeD3D11ToWin7Bridge: dxTokens.length > 0,
    includeElectronWin7Launcher: isElectronBundle || webviewTokens.length > 0,
    includeMinGwShimWorkflow: hasD3d12OrApis,
  };

  return {
    findings,
    stackTags: Array.from(stackTags),
    recommendedShims,
  };
}

function readUint64Le(view: DataView, byteOffset: number): number {
  const low = view.getUint32(byteOffset, true);
  const high = view.getUint32(byteOffset + 4, true);
  return high * 4294967296 + low;
}

async function indexLargeWin7ZipFromBlob(
  file: Blob,
  fileName: string
): Promise<ChunkedZipIndex> {
  const fileSize = file.size;
  const headBuf = await readBlobSliceAsArrayBuffer(
    file.slice(0, Math.min(4, fileSize))
  );
  const head = new Uint8Array(headBuf);
  if (head.length < 2 || head[0] !== 0x50 || head[1] !== 0x4b) {
    throw new Error(
      `El archivo "${fileName}" (${formatBytesReadable(fileSize)}) no tiene cabecera ZIP válida (PK).`
    );
  }

  const tailStart = Math.max(0, fileSize - 65558);
  const tailBuf = await readBlobSliceAsArrayBuffer(file.slice(tailStart, fileSize));
  const tailView = new DataView(tailBuf);
  let eocdRel = -1;
  for (let pos = tailBuf.byteLength - 22; pos >= 0; pos--) {
    if (tailView.getUint32(pos, true) === 0x06054b50) {
      const commentLen = tailView.getUint16(pos + 20, true);
      if (pos + 22 + commentLen <= tailBuf.byteLength) {
        eocdRel = pos;
        break;
      }
    }
  }
  if (eocdRel === -1) {
    throw new Error(
      `No se encontró el directorio central ZIP64 al final de "${fileName}".`
    );
  }

  let totalEntries = tailView.getUint16(eocdRel + 10, true);
  let cdSize = tailView.getUint32(eocdRel + 12, true);
  let cdOffset = tailView.getUint32(eocdRel + 16, true);

  if (
    eocdRel >= 20 &&
    tailView.getUint32(eocdRel - 20, true) === 0x07064b50
  ) {
    const zip64EocdOffset = readUint64Le(tailView, eocdRel - 12);
    if (zip64EocdOffset >= 0 && zip64EocdOffset + 56 <= fileSize) {
      const z64Buf = await readBlobSliceAsArrayBuffer(
        file.slice(zip64EocdOffset, zip64EocdOffset + 56)
      );
      const z64View = new DataView(z64Buf);
      if (z64View.getUint32(0, true) === 0x06064b50) {
        if (totalEntries === 0xffff) totalEntries = readUint64Le(z64View, 32);
        if (cdSize === 0xffffffff) cdSize = readUint64Le(z64View, 40);
        if (cdOffset === 0xffffffff) cdOffset = readUint64Le(z64View, 48);
      }
    }
  }

  const maxCdBytes = Math.min(cdSize, 96 * 1024 * 1024);
  const cdBuf = await readBlobSliceAsArrayBuffer(
    file.slice(cdOffset, cdOffset + maxCdBytes)
  );
  const cdView = new DataView(cdBuf);
  const cdBytes = new Uint8Array(cdBuf);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const entries: ChunkedZipEntry[] = [];
  let cursor = 0;
  let totalCompressedBytes = 0;
  let totalUncompressedBytes = 0;

  while (cursor + 46 <= cdBytes.length && entries.length < totalEntries) {
    if (cdView.getUint32(cursor, true) !== 0x02014b50) break;
    const flags = cdView.getUint16(cursor + 8, true);
    const compressionMethod = cdView.getUint16(cursor + 10, true);
    const crc32 = cdView.getUint32(cursor + 16, true);
    let compSize = cdView.getUint32(cursor + 20, true);
    let uncompSize = cdView.getUint32(cursor + 24, true);
    const nameLen = cdView.getUint16(cursor + 28, true);
    const extraLen = cdView.getUint16(cursor + 30, true);
    const commentLen = cdView.getUint16(cursor + 32, true);
    let localHeaderOffset = cdView.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > cdBytes.length) break;
    const rawName = decoder.decode(cdBytes.subarray(nameStart, nameEnd));

    let exCursor = nameEnd;
    const exEnd = Math.min(cdBytes.length, nameEnd + extraLen);
    while (exCursor + 4 <= exEnd) {
      const headerId = cdView.getUint16(exCursor, true);
      const dataSize = cdView.getUint16(exCursor + 2, true);
      let fieldPos = exCursor + 4;
      if (headerId === 0x0001 && fieldPos + dataSize <= exEnd) {
        if (uncompSize === 0xffffffff && fieldPos + 8 <= exEnd) {
          uncompSize = readUint64Le(cdView, fieldPos);
          fieldPos += 8;
        }
        if (compSize === 0xffffffff && fieldPos + 8 <= exEnd) {
          compSize = readUint64Le(cdView, fieldPos);
          fieldPos += 8;
        }
        if (localHeaderOffset === 0xffffffff && fieldPos + 8 <= exEnd) {
          localHeaderOffset = readUint64Le(cdView, fieldPos);
        }
      }
      exCursor += 4 + dataSize;
    }

    const isDirectory = rawName.endsWith('/');
    if (!isDirectory) {
      totalCompressedBytes += compSize;
      totalUncompressedBytes += uncompSize;
    }

    entries.push({
      rawName,
      compressedSize: compSize,
      uncompressedSize: uncompSize,
      compressionMethod,
      localHeaderOffset,
      crc32,
      flags,
      isDirectory,
      isEncrypted: (flags & 0x1) !== 0,
    });

    cursor = nameEnd + extraLen + commentLen;
  }

  return {
    entries,
    totalCompressedBytes,
    totalUncompressedBytes,
  };
}

export async function analyzeWindowsProgramForWin7(
  file: File
): Promise<Win7PortAnalysisResult> {
  const fileName = file.name || 'programa-win10.exe';
  const lowerName = fileName.toLowerCase();
  const baseProgramName =
    fileName.replace(/\.(exe|dll|zip)$/i, '').trim() || 'ProgramaWindows';

  let inputKind: Win7PortInputKind = 'exe-binary';
  let primaryExecutableName = fileName;
  const executableCandidates: string[] = [];
  let bundleTotalFiles = 1;
  let peInfo: Win7PeHeaderInfo | null = null;
  const scannedBytesList: Uint8Array[] = [];
  const bundlePaths: string[] = [];
  let packageJsonText: string | null = null;
  let resolvedProgramName = baseProgramName;

  if (lowerName.endsWith('.zip')) {
    inputKind = 'windows-bundle-zip';
    if (file.size > 80 * 1024 * 1024) {
      const idx =
        file.size > 1024 * 1024 * 1024
          ? await indexLargeWin7ZipFromBlob(file, fileName)
          : await indexZipFromBlobChunked(file, fileName);
      bundleTotalFiles = idx.entries.filter((e) => !e.isDirectory).length;
      const entriesByScore: ChunkedZipEntry[] = [];
      for (const entry of idx.entries) {
        if (entry.isDirectory) continue;
        bundlePaths.push(entry.rawName);
        if (/\.exe$/i.test(entry.rawName)) {
          executableCandidates.push(entry.rawName);
          entriesByScore.push(entry);
        }
        if (/package\.json$/i.test(entry.rawName) && !packageJsonText && entry.uncompressedSize < 512 * 1024) {
          try {
            packageJsonText = await readChunkedZipEntryText(file, entry);
          } catch {
            // Ignore malformed package.json
          }
        }
      }
      entriesByScore.sort((a, b) => {
        const aDepth = a.rawName.split('/').length;
        const bDepth = b.rawName.split('/').length;
        return aDepth - bDepth;
      });
      if (entriesByScore.length > 0) {
        primaryExecutableName = entriesByScore[0].rawName.split('/').pop() || entriesByScore[0].rawName;
        if (entriesByScore[0].uncompressedSize <= 64 * 1024 * 1024) {
          const exeBytes = await readChunkedZipEntryBytes(file, entriesByScore[0]);
          peInfo = parsePeBinary(exeBytes);
          scannedBytesList.push(exeBytes);
        }
      }
    } else {
      const zip = await JSZip.loadAsync(file);
      const exeEntries: JSZip.JSZipObject[] = [];
      let pkgEntry: JSZip.JSZipObject | null = null;
      let count = 0;

      zip.forEach((relPath, entry) => {
        if (entry.dir) return;
        count += 1;
        bundlePaths.push(relPath);
        if (/\.exe$/i.test(relPath)) {
          executableCandidates.push(relPath);
          exeEntries.push(entry);
        } else if (/(^|\/)package\.json$/i.test(relPath) && !pkgEntry) {
          pkgEntry = entry;
        }
      });

      bundleTotalFiles = count;
      if (pkgEntry) {
        try {
          packageJsonText = await (pkgEntry as JSZip.JSZipObject).async('string');
        } catch {
          // Ignore
        }
      }

      exeEntries.sort((a, b) => a.name.split('/').length - b.name.split('/').length);
      if (exeEntries.length > 0) {
        const mainEntry = exeEntries[0];
        primaryExecutableName = mainEntry.name.split('/').pop() || mainEntry.name;
        const mainBytes = await mainEntry.async('uint8array');
        peInfo = parsePeBinary(mainBytes);
        scannedBytesList.push(mainBytes);
      }
    }

    if (packageJsonText) {
      try {
        const parsed = JSON.parse(packageJsonText) as { name?: unknown; productName?: unknown };
        if (typeof parsed.productName === 'string' && parsed.productName.trim()) {
          resolvedProgramName = parsed.productName.trim();
        } else if (typeof parsed.name === 'string' && parsed.name.trim()) {
          resolvedProgramName = parsed.name.trim();
        }
      } catch {
        // Ignore JSON parse errors
      }
    } else if (primaryExecutableName && primaryExecutableName.toLowerCase().endsWith('.exe')) {
      resolvedProgramName = primaryExecutableName.replace(/\.exe$/i, '');
    }
  } else {
    inputKind = lowerName.endsWith('.dll') ? 'dll-binary' : 'exe-binary';
    executableCandidates.push(fileName);
    const maxReadBytes = Math.min(file.size, 64 * 1024 * 1024);
    const buffer = await file.slice(0, maxReadBytes).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    peInfo = parsePeBinary(bytes);
    scannedBytesList.push(bytes);
  }

  const { findings, stackTags, recommendedShims } = buildFindingsAndOptions({
    fileName,
    programName: resolvedProgramName,
    peInfo,
    scannedBytesList,
    bundlePaths,
    packageJsonText,
  });

  recommendedShims.portVersion = normalizeWin7PortVersion(recommendedShims.portVersion);

  const blockerCount = findings.filter((f) => f.severity === 'blocker').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const compatibleCount = findings.filter((f) => f.severity === 'compatible').length;

  const readinessStatus: Win7PortAnalysisResult['readinessStatus'] =
    blockerCount > 0
      ? 'blocked-arch'
      : warningCount > 0
      ? 'needs-native-bridge'
      : 'ready-with-shims';

  const readinessSummary =
    blockerCount > 0
      ? `Se detectó ${blockerCount} bloqueador de arquitectura (${formatBytesReadable(file.size)}). Windows 7 SP1 requiere binario x86 o x64.`
      : warningCount > 0
      ? `Detectadas ${warningCount} dependencias/APIs de Windows 10/11 adaptables mediante shims C, manifiesto externo y redirección .local.`
      : `Programa compatible (${formatBytesReadable(file.size)}); listo para empaquetado preventivo orientado a Windows 7 SP1.`;

  return {
    fileName,
    fileSizeBytes: file.size,
    inputKind,
    programName: resolvedProgramName,
    primaryExecutableName,
    executableCandidates,
    bundleTotalFiles,
    peInfo,
    findings,
    blockerCount,
    warningCount,
    compatibleCount,
    detectedStackTags: stackTags,
    readinessStatus,
    readinessSummary,
    recommendedShims,
    analyzedAt: new Date().toISOString(),
  };
}

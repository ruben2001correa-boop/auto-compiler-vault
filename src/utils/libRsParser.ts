import { WindowsSysFeature } from '../data/win7Shims';

export interface ParsedLibRs {
  exports: string[];
  hasDllMain: boolean;
  hasQpcRefinement: boolean;
  hasNtdllHookIntent: boolean;
  hasSystemProcessGuard: boolean;
  hasLongPathExpansion: boolean;
  hasBypassFlag: boolean;
  bypassFlagPath: string | null;
  blockedProcesses: string[];
  hasRegistryInstaller: boolean;
  registryBackupPath: string | null;
  usesStdOsString: boolean;
  detectedFeatures: WindowsSysFeature[];
  recommendations: string[];
}

const FEATURE_PATH_MAP: { pattern: RegExp; feature: WindowsSysFeature }[] = [
  { pattern: /Win32::Foundation/, feature: 'Win32_Foundation' },
  { pattern: /Win32::System::LibraryLoader/, feature: 'Win32_System_LibraryLoader' },
  { pattern: /Win32::System::Threading/, feature: 'Win32_System_Threading' },
  { pattern: /Win32::System::SystemInformation/, feature: 'Win32_System_SystemInformation' },
  { pattern: /Win32::System::Performance/, feature: 'Win32_System_Performance' },
  { pattern: /Win32::System::Memory/, feature: 'Win32_System_Memory' },
  { pattern: /Win32::System::Registry/, feature: 'Win32_System_Registry' },
];

export function parseLibRs(source: string): ParsedLibRs {
  const exportMatches = Array.from(
    source.matchAll(/#\[no_mangle\]\s*pub\s+(?:unsafe\s+)?extern\s+"system"\s+fn\s+([A-Za-z0-9_]+)/g)
  ).map((m) => m[1]);

  const hasDllMain = exportMatches.includes('DllMain');
  const exports = exportMatches.filter((name) => name !== 'DllMain');

  const detectedFeatures = FEATURE_PATH_MAP.filter(({ pattern }) => pattern.test(source)).map(
    ({ feature }) => feature
  );

  const hasQpcRefinement =
    /QueryPerformanceCounter/.test(source) && !/\/\/.*QueryPerformanceCounter/.test(source);
  const hasNtdllHookIntent = /ntdll/i.test(source);
  const hasSystemProcessGuard =
    /GetModuleFileNameW/.test(source) &&
    (/debe_activar_compatibilidad|es_proceso_del_sistema|c:\\\\windows\\\\|c:\\windows\\/i.test(
      source
    ));
  const hasLongPathExpansion = /32768/.test(source);

  const bypassMatch = source.match(/BYPASS_FLAG_PATH\s*:\s*&str\s*=\s*r?"([^"]+)"/);
  const bypassFlagPath = bypassMatch ? bypassMatch[1] : null;
  const hasBypassFlag = Boolean(bypassFlagPath) || /disable\.flag/i.test(source);

  const blocklistMatch = source.match(/PROCESOS_BLOQUEADOS\s*:\s*&\[&str\]\s*=\s*&\[([\s\S]*?)\]/);
  const blockedProcesses = blocklistMatch
    ? Array.from(blocklistMatch[1].matchAll(/"([^"]+)"/g)).map((m) => m[1])
    : [];

  const hasRegistryInstaller =
    /AppInit_DLLs|RegCreateKeyExW|activar_global|restaurar_global/.test(source);
  const backupMatch = source.match(/(?:BACKUP_FILE|REG_BACKUP_PATH)\s*:\s*&str\s*=\s*r?"([^"]+)"/);
  const registryBackupPath = backupMatch ? backupMatch[1] : null;

  const usesStdOsString = /OsString|OsStringExt|std::path::Path|vec!/.test(source);

  const recommendations: string[] = [];

  if (exports.includes('GetSystemTimePreciseAsFileTime') && !hasQpcRefinement) {
    recommendations.push(
      'GetSystemTimePreciseAsFileTime redirige actualmente de forma directa a GetSystemTimeAsFileTime (resolución de ~15,6 ms). Activa la interpolación delta con QPC para lograr precisión sub-microsegundo en intervalos de 100 ns.'
    );
  }

  if (hasSystemProcessGuard) {
    if (hasLongPathExpansion && !/len\s*==\s*0\s*\|\|\s*len\s*>=\s*buf\.len\(\)/.test(source)) {
      recommendations.push(
        'Tras ampliar el búfer a 32 768 caracteres, valida `len == 0 || len >= buf.len()` y retira el prefijo `\\\\?\\` antes de comprobar `c:\\windows\\`.'
      );
    }
    if (usesStdOsString) {
      recommendations.push(
        'El uso de `OsString`, `Vec` y `std::path::Path` requiere `std`. Al activar `#![no_std]`, el generador cambia automáticamente a búferes en pila y `GetFileAttributesW`.'
      );
    }
  }

  if (hasRegistryInstaller) {
    recommendations.push(
      'Mantén la lógica de registro en AppInit_DLLs (`activar_global` / `restaurar_global`) en el binario CLI elevado (`src/bin/win7_bridge_ctl.rs`) y nunca dentro de `DllMain`.'
    );
    if (/escribir_sz\([^)]+\)\?;/.test(source) && !/struct\s+\w*Guard|impl\s+Drop\s+for/.test(source)) {
      recommendations.push(
        'Envuelve `HKEY` en una estructura RAII con `Drop` (`RegCloseKey`) para evitar fugas de identificadores si `escribir_sz` o `escribir_dword` devuelven error con `?`.'
      );
    }
    recommendations.push(
      'AppInit_DLLs separa rutas por espacios o comas y solo carga en procesos enlazados con `user32.dll`. Instala la DLL en una ruta sin espacios como `C:\\ProgramData\\Win7Bridge\\win7_bridge.dll`.'
    );
  }

  if (hasDllMain && !/DisableThreadLibraryCalls/.test(source)) {
    recommendations.push(
      'Llama a DisableThreadLibraryCalls(hinst_dll) dentro de DLL_PROCESS_ATTACH para evitar notificaciones innecesarias de creación/cierre de hilos.'
    );
  }

  if (
    (hasNtdllHookIntent || hasSystemProcessGuard) &&
    !detectedFeatures.includes('Win32_System_LibraryLoader')
  ) {
    recommendations.push(
      'GetModuleFileNameW y la resolución de ntdll requieren añadir "Win32_System_LibraryLoader" en Cargo.toml.'
    );
  }

  if (hasRegistryInstaller && !detectedFeatures.includes('Win32_System_Registry')) {
    recommendations.push(
      'Las funciones del Registro (`RegCreateKeyExW`, `RegSetValueExW`) requieren añadir "Win32_System_Registry" a las features de `windows-sys` en `Cargo.toml`.'
    );
  }

  if (hasQpcRefinement && !detectedFeatures.includes('Win32_System_Performance')) {
    recommendations.push(
      'QueryPerformanceCounter y QueryPerformanceFrequency requieren añadir "Win32_System_Performance" a windows-sys en Cargo.toml.'
    );
  }

  if (/write_volatile[\s\S]*null_mut/.test(source)) {
    recommendations.push(
      'Se detectó una escritura sobre un puntero nulo (`write_volatile` en `null_mut()`). Sustitúyela por `SetLastError(ERROR_INVALID_PARAMETER)` y retorna `FALSE` para evitar fallos de acceso en `WaitOnAddress`.'
    );
  }

  return {
    exports,
    hasDllMain,
    hasQpcRefinement,
    hasNtdllHookIntent,
    hasSystemProcessGuard,
    hasLongPathExpansion,
    hasBypassFlag,
    bypassFlagPath,
    blockedProcesses,
    hasRegistryInstaller,
    registryBackupPath,
    usesStdOsString,
    detectedFeatures,
    recommendations,
  };
}

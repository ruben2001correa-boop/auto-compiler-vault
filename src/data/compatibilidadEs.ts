import { OpcionCompatibilidad } from '../types/compatibilidad';

export interface OpcionCompatibilidadConBinding extends OpcionCompatibilidad {
  shimId?: string;
  generatorFlag?:
    | 'includeNtdllHookStub'
    | 'useQpcPreciseTime'
    | 'includeSystemProcessGuard'
    | 'includeBypassFlag'
    | 'includeRegistryCtl'
    | 'enableVirtualView'
    | 'virtualRedirectResources'
    | 'inheritToChildProcesses';
}

export const OPCIONES_COMPATIBILIDAD: OpcionCompatibilidadConBinding[] = [
  {
    id: 'spoof_rtl_get_version',
    tituloEs: 'Simular versión de Windows 10 (22H2) en aplicaciones',
    descripcionEs:
      'Traduce RtlGetVersion y GetVersionExW en modo usuario (vista_virtual.rs + version_bridge.rs) para que instaladores y programas modernos detecten Windows 10 Build 19045 o Windows 11 sin alterar binarios del sistema.',
    categoria: 'Programas modernos',
    recomendada: true,
    simboloWinApi: 'RtlGetVersion',
    activadaPorDefecto: true,
    generatorFlag: 'includeNtdllHookStub',
  },
  {
    id: 'vista_virtual_entorno',
    tituloEs: 'Vista Virtual de identidad, Registro y entorno (modo usuario)',
    descripcionEs:
      'Presenta lecturas virtuales de CurrentMajorVersionNumber, CurrentBuildNumber, DisplayVersion, ProductName y variables WIN7_BRIDGE_* sin tocar ntoskrnl.exe, hal.dll ni el Registro real de Windows 7.',
    categoria: 'Programas modernos',
    recomendada: true,
    simboloWinApi: 'RegOpenKeyExW / RegQueryValueExW',
    activadaPorDefecto: true,
    generatorFlag: 'enableVirtualView',
  },
  {
    id: 'vista_virtual_rutas',
    tituloEs: 'Espejo seguro de rutas hacia C:\\Program Files\\Win7Bridge\\vista_virtual',
    descripcionEs:
      'Redirige CreateFileW y GetFileAttributesW únicamente cuando el archivo espejo existe en vista_virtual (bloqueando saltos .. y archivos del kernel), sin modificar C:\\Windows\\System32.',
    categoria: 'Programas modernos',
    recomendada: true,
    simboloWinApi: 'CreateFileW / GetFileAttributesW',
    activadaPorDefecto: true,
    generatorFlag: 'virtualRedirectResources',
  },
  {
    id: 'herencia_procesos_hijos',
    tituloEs: 'Herencia automática de Vista Virtual a procesos hijos (hijos_portal.rs)',
    descripcionEs:
      'Intercepta CreateProcessW y CreateProcessAsUserW para propagar win7_bridge.dll y la misma Vista Virtual a subinstaladores seguros, respetando DesactivarHijos y la lista de exclusiones críticas.',
    categoria: 'Programas modernos',
    recomendada: true,
    simboloWinApi: 'CreateProcessW / CreateProcessAsUserW',
    activadaPorDefecto: true,
    generatorFlag: 'inheritToChildProcesses',
  },
  {
    id: 'thread_description',
    tituloEs: 'Nombres de hilos modernos (SetThreadDescription)',
    descripcionEs:
      'Resuelve SetThreadDescription en kernel32.dll y devuelve S_OK en Windows 7 SP1 para evitar errores de punto de entrada en motores de juego, Rust y depuradores.',
    categoria: 'Programas modernos',
    recomendada: true,
    simboloWinApi: 'SetThreadDescription',
    activadaPorDefecto: true,
    shimId: 'set_thread_description',
  },
  {
    id: 'add_dll_directory',
    tituloEs: 'Carga segura de directorios DLL (AddDllDirectory)',
    descripcionEs:
      'Puentea AddDllDirectory en sistemas Windows 7 sin la actualización KB2533623 para evitar fallos al cargar complementos externos.',
    categoria: 'Programas modernos',
    recomendada: true,
    simboloWinApi: 'AddDllDirectory',
    activadaPorDefecto: true,
    shimId: 'add_dll_directory',
  },
  {
    id: 'precise_filetime_qpc',
    tituloEs: 'Reloj de alta precisión con interpolación QPC',
    descripcionEs:
      'Implementa GetSystemTimePreciseAsFileTime combinando GetSystemTimeAsFileTime con deltas de QueryPerformanceCounter para obtener resolución sub-microsegundo en intervalos de 100 ns.',
    categoria: 'Tiempo y sincronización',
    recomendada: true,
    simboloWinApi: 'GetSystemTimePreciseAsFileTime',
    activadaPorDefecto: true,
    shimId: 'get_system_time_precise',
    generatorFlag: 'useQpcPreciseTime',
  },
  {
    id: 'wait_on_address_futex',
    tituloEs: 'Primitivas futex en espacio de usuario (WaitOnAddress)',
    descripcionEs:
      'Emula WaitOnAddress, WakeByAddressSingle y WakeByAddressAll mediante CONDITION_VARIABLE y CRITICAL_SECTION en Windows 7 (requiere Win32_System_Threading).',
    categoria: 'Tiempo y sincronización',
    recomendada: false,
    simboloWinApi: 'WaitOnAddress',
    activadaPorDefecto: false,
    shimId: 'wait_on_address',
  },
  {
    id: 'system_process_guard',
    tituloEs: 'Exclusión automática de procesos críticos y C:\\Windows\\',
    descripcionEs:
      'Verifica GetModuleFileNameW con expansión hasta 32,768 caracteres y omite hooks en C:\\Windows\\ y procesos críticos (explorer.exe, lsass.exe, winlogon.exe, csrss.exe).',
    categoria: 'Seguridad y estabilidad',
    recomendada: true,
    simboloWinApi: 'GetModuleFileNameW',
    activadaPorDefecto: true,
    generatorFlag: 'includeSystemProcessGuard',
  },
  {
    id: 'disk_kill_switch',
    tituloEs: 'Interruptor de emergencia en disco (disable.flag)',
    descripcionEs:
      'Desactiva de inmediato todos los hooks y la Vista Virtual si existe el archivo de bandera en C:\\ProgramData\\Win7Bridge\\disable.flag al cargar la DLL.',
    categoria: 'Seguridad y estabilidad',
    recomendada: true,
    simboloWinApi: 'Path::exists / GetFileAttributesW',
    activadaPorDefecto: true,
    generatorFlag: 'includeBypassFlag',
  },
  {
    id: 'appinit_registry_ctl',
    tituloEs: 'Instalador global con respaldo en Registro (AppInit_DLLs)',
    descripcionEs:
      'Genera la utilidad win7_bridge_ctl para registrar la DLL en HKLM con respaldo automático en disco y restauración segura del estado previo.',
    categoria: 'Seguridad y estabilidad',
    recomendada: true,
    simboloWinApi: 'RegCreateKeyExW / AppInit_DLLs',
    activadaPorDefecto: true,
    generatorFlag: 'includeRegistryCtl',
  },
  {
    id: 'mitigation_policy_stub',
    tituloEs: 'Consulta segura de mitigaciones de proceso',
    descripcionEs:
      'Expone GetProcessMitigationPolicy devolviendo FALSE con ERROR_NOT_SUPPORTED en Windows 7 para que sandboxes modernos (Electron/Chromium) continúen el arranque.',
    categoria: 'Seguridad y estabilidad',
    recomendada: false,
    simboloWinApi: 'GetProcessMitigationPolicy',
    activadaPorDefecto: false,
    shimId: 'get_process_mitigation_policy',
  },
  {
    id: 'dpi_modern_scaling',
    tituloEs: 'Escalado DPI moderno (GetDpiForWindow / GetDpiForSystem)',
    descripcionEs:
      'Sondea user32.dll y usa el DPI real de GDI32 (LOGPIXELSX, respaldo 96 DPI) para aplicaciones Qt, Chromium, JavaFX y Electron en Windows 7.',
    categoria: 'Programas modernos',
    recomendada: true,
    simboloWinApi: 'GetDpiForWindow',
    activadaPorDefecto: true,
    shimId: 'get_dpi_for_window',
  },
  {
    id: 'path_cch_combine',
    tituloEs: 'Combinación segura de rutas largas (PathCchCombine)',
    descripcionEs:
      'Implementa PathCchCombine en espacio de usuario UTF-16 cuando falta api-ms-win-core-path en Windows 7 SP1.',
    categoria: 'Programas modernos',
    recomendada: true,
    simboloWinApi: 'PathCchCombine',
    activadaPorDefecto: true,
    shimId: 'path_cch_combine',
  },
  {
    id: 'discard_virtual_memory',
    tituloEs: 'Liberación rápida de memoria V8/JVM (DiscardVirtualMemory)',
    descripcionEs:
      'Emula DiscardVirtualMemory mediante VirtualAlloc(MEM_RESET) en Windows 7 para reducir el consumo de RAM en Chromium, Node.js y Electron.',
    categoria: 'Seguridad y estabilidad',
    recomendada: true,
    simboloWinApi: 'DiscardVirtualMemory',
    activadaPorDefecto: true,
    shimId: 'discard_virtual_memory',
  },
];

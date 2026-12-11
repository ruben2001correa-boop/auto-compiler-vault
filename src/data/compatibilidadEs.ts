import { OpcionCompatibilidad } from '../types/compatibilidad';

export interface OpcionCompatibilidadConBinding extends OpcionCompatibilidad {
  shimId?: string;
  generatorFlag?:
    | 'includeNtdllHookStub'
    | 'useQpcPreciseTime'
    | 'includeSystemProcessGuard'
    | 'includeBypassFlag'
    | 'includeRegistryCtl';
}

export const OPCIONES_COMPATIBILIDAD: OpcionCompatibilidadConBinding[] = [
  {
    id: 'spoof_rtl_get_version',
    tituloEs: 'Simular versión de Windows 10 (22H2) en aplicaciones',
    descripcionEs:
      'Prepara el hook sobre ntdll.dll (RtlGetVersion) en DllMain para que instaladores y programas modernos detecten Windows 10 Build 19045 sin alterar binarios del sistema.',
    categoria: 'Programas modernos',
    recomendada: true,
    simboloWinApi: 'RtlGetVersion',
    activadaPorDefecto: true,
    generatorFlag: 'includeNtdllHookStub',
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
      'Desactiva de inmediato todos los hooks y el spoofing si existe el archivo de bandera en C:\\ProgramData\\Win7Bridge\\disable.flag al cargar la DLL.',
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
];

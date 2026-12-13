import { Win32ShimSpec, WindowsSysFeature } from '../data/win7Shims';
import { ParsedCargoManifest } from './cargoParser';

export interface GeneratorOptions {
  targetArch: 'x86_64' | 'i686';
  includeSizeProfile: boolean;
  noStd: boolean;
  includeForwarders: boolean;
  useQpcPreciseTime: boolean;
  includeNtdllHookStub: boolean;
  includeSystemProcessGuard: boolean;
  includeBypassFlag: boolean;
  bypassFlagPath: string;
  blockedProcesses: string[];
  lockFeaturesToManifest: boolean;
  includeRegistryCtl: boolean;
  registryBackupPath: string;
  dllInstallPath: string;
  emergencyPauseMode?: boolean;
  enableVirtualView: boolean;
  virtualViewTarget: 'win10_22h2' | 'win11_23h2';
  virtualViewRoot: string;
  virtualRedirectResources: boolean;
  inheritToChildProcesses: boolean;
  enableInstallerSandbox: boolean;
  sandboxRoot: string;
  sandboxProgramIds: string[];
}

function buildPreciseTimeImpl(hasSysInfo: boolean, hasPerf: boolean, useQpc: boolean): string {
  const baseTimeCall = hasSysInfo
    ? 'GetSystemTimeAsFileTime(&raw mut base_ft);'
    : `type BaseTimeFn = unsafe extern "system" fn(*mut FILETIME);
    if let Some(get_sys_time) = resolve_kernel32_fn::<BaseTimeFn>(b"GetSystemTimeAsFileTime\\0") {
        get_sys_time(&raw mut base_ft);
    } else {
        return;
    }`;

  if (!useQpc) {
    const directFallback = hasSysInfo
      ? 'GetSystemTimeAsFileTime(lp_system_time_as_file_time);'
      : `type BaseTimeFn = unsafe extern "system" fn(*mut FILETIME);
    if let Some(get_sys_time) = resolve_kernel32_fn::<BaseTimeFn>(b"GetSystemTimeAsFileTime\\0") {
        get_sys_time(lp_system_time_as_file_time);
    }`;

    return `#[no_mangle]
pub unsafe extern "system" fn GetSystemTimePreciseAsFileTime(
    lp_system_time_as_file_time: *mut FILETIME,
) {
    if lp_system_time_as_file_time.is_null() {
        return;
    }
    type NativeFn = unsafe extern "system" fn(*mut FILETIME);
    if let Some(func) = resolve_kernel32_fn::<NativeFn>(b"GetSystemTimePreciseAsFileTime\\0") {
        func(lp_system_time_as_file_time);
        return;
    }
    ${directFallback}
}`;
  }

  const qpcCalls = hasPerf
    ? `let qpc_ok = QueryPerformanceFrequency(&raw mut freq) != 0
        && freq > 0
        && QueryPerformanceCounter(&raw mut now_qpc) != 0;`
    : `type QpcFn = unsafe extern "system" fn(*mut i64) -> BOOL;
    let qpc_ok = match (
        resolve_kernel32_fn::<QpcFn>(b"QueryPerformanceFrequency\\0"),
        resolve_kernel32_fn::<QpcFn>(b"QueryPerformanceCounter\\0"),
    ) {
        (Some(qpf), Some(qpc)) => qpf(&raw mut freq) != 0 && freq > 0 && qpc(&raw mut now_qpc) != 0,
        _ => false,
    };`;

  return `#[no_mangle]
pub unsafe extern "system" fn GetSystemTimePreciseAsFileTime(
    lp_system_time_as_file_time: *mut FILETIME,
) {
    if lp_system_time_as_file_time.is_null() {
        return;
    }

    type NativeFn = unsafe extern "system" fn(*mut FILETIME);
    if let Some(func) = resolve_kernel32_fn::<NativeFn>(b"GetSystemTimePreciseAsFileTime\\0") {
        func(lp_system_time_as_file_time);
        return;
    }

    // Windows 7 fallback: calibrate coarse FILETIME (100ns ticks) with QPC delta
    let mut base_ft = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    ${baseTimeCall}

    let mut freq: i64 = 0;
    let mut now_qpc: i64 = 0;
    ${qpcCalls}
    if !qpc_ok {
        *lp_system_time_as_file_time = base_ft;
        return;
    }

    let base_ticks = ((base_ft.dwHighDateTime as u64) << 32) | (base_ft.dwLowDateTime as u64);

    let prev_qpc = QPC_ANCHOR_COUNTER.load(Ordering::Relaxed);
    let prev_ft = QPC_ANCHOR_FILETIME.load(Ordering::Relaxed);

    let precise_ticks = if prev_qpc != 0 && base_ticks.saturating_sub(prev_ft) < 10_000_000 {
        let delta_qpc = (now_qpc - prev_qpc).max(0) as u128;
        let delta_100ns = ((delta_qpc * 10_000_000u128) / (freq as u128)) as u64;
        let interpolated = prev_ft.saturating_add(delta_100ns);
        if interpolated > base_ticks {
            interpolated
        } else {
            QPC_ANCHOR_COUNTER.store(now_qpc, Ordering::Relaxed);
            QPC_ANCHOR_FILETIME.store(base_ticks, Ordering::Relaxed);
            base_ticks
        }
    } else {
        QPC_ANCHOR_COUNTER.store(now_qpc, Ordering::Relaxed);
        QPC_ANCHOR_FILETIME.store(base_ticks, Ordering::Relaxed);
        base_ticks
    };

    (*lp_system_time_as_file_time).dwLowDateTime = (precise_ticks & 0xFFFF_FFFF) as u32;
    (*lp_system_time_as_file_time).dwHighDateTime = (precise_ticks >> 32) as u32;
}`;
}

function escapeRustRawString(input: string): string {
  return input.replace(/"/g, '');
}

function toUtf16ArrayLiteral(str: string): { len: number; literal: string } {
  const codes = Array.from(str).map((ch) => ch.charCodeAt(0));
  codes.push(0);
  const literal = codes
    .map((code) =>
      code >= 32 && code <= 126 && code !== 92 && code !== 39
        ? `b'${String.fromCharCode(code)}' as u16`
        : `${code}`
    )
    .join(', ');
  return { len: codes.length, literal };
}

export function generateLibRs(
  shims: Win32ShimSpec[],
  activeFeatures: WindowsSysFeature[],
  options: GeneratorOptions
): string {
  const hasThreading = activeFeatures.includes('Win32_System_Threading');
  const compilableShims = shims.filter((s) => {
    if (!hasThreading && s.requiredFeatures.includes('Win32_System_Threading')) {
      return false;
    }
    return true;
  });

  if (!options.noStd) {
    const pauseComment = options.emergencyPauseMode
      ? '// MODO PAUSA DE EMERGENCIA (disable.flag) PREACTIVADO: despliega en modo seguro sin aplicar ganchos hasta retirar la bandera.\n'
      : '';

    return `${pauseComment}#![allow(non_snake_case)]

pub mod api_shims;
pub mod caja_aislamiento;
pub mod guardia_estabilidad;
pub mod hijos_portal;
pub mod version_bridge;
pub mod vista_virtual;

pub use api_shims::*;
pub use caja_aislamiento::{
    CreateDirectoryW, Win7BridgeEstadoCaja, Win7BridgeResolverRutaCajaW,
};
pub use guardia_estabilidad::{
    debe_activar_compatibilidad, es_objetivo_seguro_para_puente, evaluar_motivo_exclusion,
    puente_encendido, registrar_carga_en_log, Win7BridgeEstadoActivo,
};
pub use hijos_portal::{CreateProcessAsUserW, CreateProcessW, Win7BridgeInyectarProcesoHijo};
pub use version_bridge::Win7BridgeLeerPebVersion;
pub use vista_virtual::{
    CreateFileW, GetFileAttributesW, GetVersionExW, RegCloseKey, RegGetValueW, RegOpenKeyExW,
    RegQueryValueExW, RtlGetVersion, Win7BridgeResolverRutaVirtualW,
};

use windows_sys::Win32::Foundation::{BOOL, HMODULE, TRUE};
use windows_sys::Win32::System::LibraryLoader::DisableThreadLibraryCalls;

const DLL_PROCESS_ATTACH: u32 = 1;

#[no_mangle]
pub unsafe extern "system" fn DllMain(
    hinst_dll: HMODULE,
    fdw_reason: u32,
    _lpv_reserved: *mut core::ffi::c_void,
) -> BOOL {
    if fdw_reason == DLL_PROCESS_ATTACH {
        guardia_estabilidad::registrar_hmodule_actual(hinst_dll);
        DisableThreadLibraryCalls(hinst_dll);

        // 1. Verifica primero disable.flag: si existe, no activar hooks ni aislamiento.
        if !guardia_estabilidad::puente_encendido() {
            return TRUE;
        }

        // 2. Excluye procesos críticos y antitrampas kernel registrando el rechazo en bridge.log.
        if let Some(motivo) = guardia_estabilidad::evaluar_motivo_exclusion() {
            guardia_estabilidad::registrar_carga_en_log(&format!("EXCLUIDO ({motivo})"));
            return TRUE;
        }

        // 3. Activa conectores, vista virtual y caja en modo usuario y registra el estado final.
        api_shims::inicializar_api_shims();
        version_bridge::inicializar_conector_version();
        vista_virtual::inicializar_vista_virtual();
        caja_aislamiento::inicializar_caja_aislamiento();
        hijos_portal::inicializar_portal_hijos();
        let estado = caja_aislamiento::resumen_estado_caja_proceso();
        guardia_estabilidad::registrar_carga_en_log(&estado);
    }
    TRUE
}
`;
  }

  const hasSysInfo = activeFeatures.includes('Win32_System_SystemInformation');
  const hasPerf = activeFeatures.includes('Win32_System_Performance');
  const hasMemory = activeFeatures.includes('Win32_System_Memory');
  const noStdShims = compilableShims.filter(
    (s) => !['rtl_get_version', 'get_version_ex_w', 'path_cch_combine'].includes(s.id)
  );

  const hasWaitOnAddress = noStdShims.some((s) =>
    ['wait_on_address', 'wake_by_address_single', 'wake_by_address_all'].includes(s.id)
  );
  const hasPreciseTime = noStdShims.some((s) => s.id === 'get_system_time_precise');
  const qpcActive = hasPreciseTime && options.useQpcPreciseTime;

  const needsFutex = hasWaitOnAddress && hasThreading;
  const needsSynchResolver = hasWaitOnAddress;
  const needsKernel32Resolver = noStdShims.some((s) => s.sourceDll === 'kernel32.dll');
  const needsModuleResolver =
    needsSynchResolver || needsKernel32Resolver || options.includeNtdllHookStub;

  const needsSetLastError = noStdShims.some((s) =>
    [
      'wait_on_address',
      'add_dll_directory',
      'get_process_mitigation_policy',
      'get_system_cpu_set_information',
    ].includes(s.id)
  );
  const needsBoolConsts = noStdShims.some((s) =>
    [
      'wait_on_address',
      'set_default_dll_directories',
      'get_process_mitigation_policy',
      'get_system_cpu_set_information',
    ].includes(s.id)
  );
  const needsHandle = noStdShims.some((s) =>
    [
      'set_thread_description',
      'get_thread_description',
      'get_process_mitigation_policy',
      'get_system_cpu_set_information',
    ].includes(s.id)
  );

  const foundationTypes = new Set<string>(['BOOL', 'HMODULE', 'TRUE']);
  if (needsBoolConsts) {
    foundationTypes.add('FALSE');
  }
  if (hasPreciseTime) {
    foundationTypes.add('FILETIME');
  }
  if (needsHandle) {
    foundationTypes.add('HANDLE');
  }
  if (needsSetLastError) {
    foundationTypes.add('SetLastError');
  }

  const imports: string[] = [];

  if (needsFutex || qpcActive) {
    const atomics: string[] = [];
    if (needsFutex) atomics.push('AtomicBool');
    if (qpcActive) {
      atomics.push('AtomicI64', 'AtomicU64');
    }
    atomics.push('Ordering');
    imports.push(`use core::sync::atomic::{${atomics.join(', ')}};`);
  }

  imports.push(
    `use windows_sys::Win32::Foundation::{${Array.from(foundationTypes).sort().join(', ')}};`
  );

  const loaderFns = ['DisableThreadLibraryCalls'];
  if (options.includeSystemProcessGuard) {
    loaderFns.push('GetModuleFileNameW');
  }
  if (needsModuleResolver) {
    loaderFns.push('GetModuleHandleW', 'GetProcAddress');
  }
  imports.push(
    `use windows_sys::Win32::System::LibraryLoader::{${loaderFns.sort().join(', ')}};`
  );

  if (hasSysInfo && hasPreciseTime) {
    imports.push('use windows_sys::Win32::System::SystemInformation::GetSystemTimeAsFileTime;');
  }

  if (qpcActive && hasPerf) {
    imports.push(
      'use windows_sys::Win32::System::Performance::{QueryPerformanceCounter, QueryPerformanceFrequency};'
    );
  }

  if (options.includeNtdllHookStub && hasMemory) {
    imports.push('use windows_sys::Win32::System::Memory::{PAGE_EXECUTE_READWRITE, VirtualProtect};');
  }

  if (needsFutex) {
    imports.push(
      'use windows_sys::Win32::System::Threading::{CONDITION_VARIABLE, CRITICAL_SECTION, EnterCriticalSection, InitializeConditionVariable, InitializeCriticalSection, LeaveCriticalSection, SleepConditionVariableCS, WakeAllConditionVariable, WakeConditionVariable};'
    );
  }

  const pauseComment = options.emergencyPauseMode
    ? '// MODO PAUSA DE EMERGENCIA (disable.flag) PREACTIVADO: despliega en modo seguro sin aplicar ganchos hasta retirar la bandera.\n'
    : '';

  const header = `${pauseComment}#![no_std]
#![allow(non_snake_case)]

#[panic_handler]
fn panic(_info: &core::panic::PanicInfo) -> ! {
    loop {}
}`;

  const qpcGlobals = qpcActive
    ? `
static QPC_ANCHOR_COUNTER: AtomicI64 = AtomicI64::new(0);
static QPC_ANCHOR_FILETIME: AtomicU64 = AtomicU64::new(0);
`
    : '';

  const normalizedBlocklist = options.blockedProcesses
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const cleanBypassPath = escapeRustRawString(
    options.bypassFlagPath.trim() || String.raw`C:\ProgramData\Win7Bridge\disable.flag`
  );

  let systemGuardFn = '';
  if (options.includeSystemProcessGuard) {
    const bypassUtf16 = toUtf16ArrayLiteral(cleanBypassPath);
    const bypassCheck = options.includeBypassFlag
      ? `
    const BYPASS_FLAG_W: [u16; ${bypassUtf16.len}] = [${bypassUtf16.literal}];
    if let Some(get_attrs) = resolve_kernel32_fn::<unsafe extern "system" fn(*const u16) -> u32>(b"GetFileAttributesW\\0") {
        if get_attrs(BYPASS_FLAG_W.as_ptr()) != u32::MAX {
            return false;
        }
    }
`
      : '';

    const blocklistBytes = normalizedBlocklist.map((p) => `    b"${p}",`).join('\n');

    systemGuardFn = `
const PROCESOS_BLOQUEADOS_ASCII: &[&[u8]] = &[
${blocklistBytes}
];

#[inline]
fn ascii_eq_ignore_case_u16(slice: &[u16], target: &[u8]) -> bool {
    if slice.len() != target.len() {
        return false;
    }
    let mut i = 0;
    while i < slice.len() {
        let ch = slice[i];
        let lower = if ch >= b'A' as u16 && ch <= b'Z' as u16 { ch + 32 } else { ch };
        if lower != target[i] as u16 {
            return false;
        }
        i += 1;
    }
    true
}

pub unsafe fn debe_activar_compatibilidad() -> bool {${bypassCheck}
    let mut buf = [0u16; 1024];
    let len = GetModuleFileNameW(core::ptr::null_mut(), buf.as_mut_ptr(), buf.len() as u32) as usize;
    if len == 0 || len >= buf.len() {
        return false;
    }

    let mut slice = &buf[..len];
    const EXT_PREFIX: [u16; 4] = [b'\\\\' as u16, b'\\\\' as u16, b'?' as u16, b'\\\\' as u16];
    if slice.len() >= 4 && slice[..4] == EXT_PREFIX {
        slice = &slice[4..];
    }

    const WIN_PREFIX: &[u8; 11] = b"c:\\\\windows\\\\";
    if slice.len() >= WIN_PREFIX.len() && ascii_eq_ignore_case_u16(&slice[..WIN_PREFIX.len()], WIN_PREFIX) {
        return false;
    }

    let mut start = slice.len();
    while start > 0 && slice[start - 1] != b'\\\\' as u16 && slice[start - 1] != b'/' as u16 {
        start -= 1;
    }
    let file_name = &slice[start..];

    let mut idx = 0;
    while idx < PROCESOS_BLOQUEADOS_ASCII.len() {
        if ascii_eq_ignore_case_u16(file_name, PROCESOS_BLOQUEADOS_ASCII[idx]) {
            return false;
        }
        idx += 1;
    }

    true
}
`;
  }

  const futexSection = needsFutex
    ? `
const BUCKET_COUNT: usize = 64;

#[repr(C)]
struct FutexBucket {
    lock: CRITICAL_SECTION,
    cond: CONDITION_VARIABLE,
}

#[repr(transparent)]
struct SyncBuckets(core::cell::UnsafeCell<[FutexBucket; BUCKET_COUNT]>);
unsafe impl Sync for SyncBuckets {}

static FUTEX_BUCKETS: SyncBuckets = SyncBuckets(core::cell::UnsafeCell::new([const {
    FutexBucket {
        lock: unsafe { core::mem::zeroed() },
        cond: unsafe { core::mem::zeroed() },
    }
}; BUCKET_COUNT]));

static BUCKETS_READY: AtomicBool = AtomicBool::new(false);

unsafe fn init_futex_buckets() {
    if !BUCKETS_READY.swap(true, Ordering::AcqRel) {
        let buckets = &mut *FUTEX_BUCKETS.0.get();
        let mut i = 0;
        while i < BUCKET_COUNT {
            InitializeCriticalSection(&raw mut buckets[i].lock);
            InitializeConditionVariable(&raw mut buckets[i].cond);
            i += 1;
        }
    }
}

#[inline]
unsafe fn futex_bucket(address: *const core::ffi::c_void) -> &'static mut FutexBucket {
    init_futex_buckets();
    let idx = ((address as usize) >> 3) & (BUCKET_COUNT - 1);
    &mut (*FUTEX_BUCKETS.0.get())[idx]
}
`
    : '';

  const resolverStrings: string[] = [];
  if (needsKernel32Resolver || needsSynchResolver || options.includeBypassFlag) {
    resolverStrings.push(`// UTF-16 "kernel32.dll\\0"
const KERNEL32_W: [u16; 13] = [
    b'k' as u16, b'e' as u16, b'r' as u16, b'n' as u16, b'e' as u16, b'l' as u16,
    b'3' as u16, b'2' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];`);
  }

  if (needsSynchResolver) {
    resolverStrings.push(`// UTF-16 "api-ms-win-core-synch-l1-2-0.dll\\0"
const SYNCH_APISET_W: [u16; 33] = [
    b'a' as u16, b'p' as u16, b'i' as u16, b'-' as u16, b'm' as u16, b's' as u16, b'-' as u16,
    b'w' as u16, b'i' as u16, b'n' as u16, b'-' as u16, b'c' as u16, b'o' as u16, b'r' as u16,
    b'e' as u16, b'-' as u16, b's' as u16, b'y' as u16, b'n' as u16, b'c' as u16, b'h' as u16,
    b'-' as u16, b'l' as u16, b'1' as u16, b'-' as u16, b'2' as u16, b'-' as u16, b'0' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];`);
  }

  if (options.includeNtdllHookStub) {
    resolverStrings.push(`// UTF-16 "ntdll.dll\\0"
const NTDLL_W: [u16; 10] = [
    b'n' as u16, b't' as u16, b'd' as u16, b'l' as u16, b'l' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];`);
  }

  const resolverFns: string[] = [];
  if (needsModuleResolver || options.includeBypassFlag) {
    resolverFns.push(`#[inline]
unsafe fn resolve_module_fn<T>(module_name: *const u16, proc_name: &[u8]) -> Option<T> {
    let hmod = GetModuleHandleW(module_name);
    if hmod.is_null() {
        return None;
    }
    let addr = GetProcAddress(hmod, proc_name.as_ptr());
    addr.map(|p| core::mem::transmute_copy(&p))
}`);
  }
  if (needsKernel32Resolver || needsSynchResolver || options.includeBypassFlag) {
    resolverFns.push(`#[inline]
unsafe fn resolve_kernel32_fn<T>(proc_name: &[u8]) -> Option<T> {
    resolve_module_fn::<T>(KERNEL32_W.as_ptr(), proc_name)
}`);
  }
  if (needsSynchResolver) {
    resolverFns.push(`#[inline]
unsafe fn resolve_synch_fn<T>(proc_name: &[u8]) -> Option<T> {
    resolve_module_fn::<T>(SYNCH_APISET_W.as_ptr(), proc_name)
        .or_else(|| resolve_module_fn::<T>(KERNEL32_W.as_ptr(), proc_name))
}`);
  }

  const ntdllInitFn = options.includeNtdllHookStub
    ? `
unsafe fn init_ntdll_hooks() {
    let ntdll = GetModuleHandleW(NTDLL_W.as_ptr());
    if ntdll.is_null() {
        return;
    }
    let _rtl_get_version = GetProcAddress(ntdll, b"RtlGetVersion\\0".as_ptr());
    ${
      hasMemory
        ? `let _ = PAGE_EXECUTE_READWRITE;
    let _ = VirtualProtect;`
        : '// Habilita Win32_System_Memory si deseas proteger páginas con VirtualProtect'
    }
}
`
    : '';

  const attachStatements: string[] = ['        DisableThreadLibraryCalls(hinst_dll);'];
  if (options.includeSystemProcessGuard && (needsFutex || options.includeNtdllHookStub)) {
    attachStatements.push('        if debe_activar_compatibilidad() {');
    if (needsFutex) {
      attachStatements.push('            init_futex_buckets();');
    }
    if (options.includeNtdllHookStub) {
      attachStatements.push('            init_ntdll_hooks();');
    }
    attachStatements.push('        }');
  } else {
    if (needsFutex) {
      attachStatements.push('        init_futex_buckets();');
    }
    if (options.includeNtdllHookStub) {
      attachStatements.push('        init_ntdll_hooks();');
    }
  }

  const helpers = `
const DLL_PROCESS_ATTACH: u32 = 1;
${resolverStrings.length > 0 ? '\n' + resolverStrings.join('\n\n') : ''}
${resolverFns.length > 0 ? '\n' + resolverFns.join('\n\n') : ''}
${systemGuardFn}${ntdllInitFn}
#[no_mangle]
pub unsafe extern "system" fn DllMain(
    hinst_dll: HMODULE,
    fdw_reason: u32,
    _lpv_reserved: *mut core::ffi::c_void,
) -> BOOL {
    if fdw_reason == DLL_PROCESS_ATTACH {
${attachStatements.join('\n')}
    }
    TRUE
}
`;

  const shimBodies = noStdShims
    .map((s) => {
      if (s.id === 'get_system_time_precise') {
        return buildPreciseTimeImpl(hasSysInfo, hasPerf, options.useQpcPreciseTime);
      }
      if (s.id === 'get_dpi_for_window') {
        return `#[no_mangle]
pub unsafe extern "system" fn GetDpiForWindow(_hwnd: *mut core::ffi::c_void) -> u32 {
    96
}`;
      }
      if (s.id === 'get_dpi_for_system') {
        return `#[no_mangle]
pub unsafe extern "system" fn GetDpiForSystem() -> u32 {
    96
}`;
      }
      if (s.id === 'discard_virtual_memory') {
        return `#[no_mangle]
pub unsafe extern "system" fn DiscardVirtualMemory(
    virtual_address: *mut core::ffi::c_void,
    _size: usize,
) -> u32 {
    if virtual_address.is_null() { 87 } else { 0 }
}`;
      }
      return s.rustImpl;
    })
    .join('\n\n');

  return `${header}

${imports.join('\n')}
${qpcGlobals}${helpers}${futexSection}
${shimBodies}
`;
}

export function generateModuleDef(
  manifest: ParsedCargoManifest,
  shims: Win32ShimSpec[],
  includeForwarders: boolean,
  noStd = false
): string {
  const exportSet = new Set<string>();
  const filteredShims = noStd
    ? shims.filter(
        (s) => !['rtl_get_version', 'get_version_ex_w', 'path_cch_combine'].includes(s.id)
      )
    : shims;

  for (const s of filteredShims) {
    exportSet.add(s.exportName);
  }

  if (!noStd) {
    // Exportaciones modulares de vista_virtual.rs, version_bridge.rs, hijos_portal.rs y guardia_estabilidad.rs
    exportSet.add('RtlGetVersion');
    exportSet.add('GetVersionExW');
    exportSet.add('Win7BridgeLeerPebVersion');
    exportSet.add('Win7BridgeEstadoActivo');
    exportSet.add('Win7BridgeResolverRutaVirtualW');
    exportSet.add('RegOpenKeyExW');
    exportSet.add('RegQueryValueExW');
    exportSet.add('RegGetValueW');
    exportSet.add('RegCloseKey');
    exportSet.add('CreateFileW');
    exportSet.add('GetFileAttributesW');
    exportSet.add('CreateDirectoryW');
    exportSet.add('CreateProcessW');
    exportSet.add('CreateProcessAsUserW');
    exportSet.add('Win7BridgeInyectarProcesoHijo');
    exportSet.add('Win7BridgeEstadoCaja');
    exportSet.add('Win7BridgeResolverRutaCajaW');
  }

  const lines: string[] = [
    `LIBRARY ${manifest.packageName}`,
    'EXPORTS',
    ...Array.from(exportSet).map((name) => `    ${name}`),
  ];

  if (includeForwarders) {
    lines.push(
      '    ; Pass-through kernel32 exports when acting as an IAT proxy DLL',
      '    GetCurrentProcess=kernel32.GetCurrentProcess',
      '    GetCurrentThread=kernel32.GetCurrentThread',
      '    GetCurrentThreadId=kernel32.GetCurrentThreadId',
      '    GetLastError=kernel32.GetLastError',
      '    SetLastError=kernel32.SetLastError',
      '    GetTickCount64=kernel32.GetTickCount64'
    );
  }

  return lines.join('\n') + '\n';
}

export function generateBuildRs(manifest: ParsedCargoManifest): string {
  return `fn main() {
    let target_os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if target_os == "windows" {
        let manifest_dir = std::env::var("CARGO_MANIFEST_DIR").unwrap();
        let def_path = std::path::Path::new(&manifest_dir).join("${manifest.packageName}.def");
        println!("cargo:rerun-if-changed={}", def_path.display());
        println!("cargo:rustc-cdylib-link-arg=/DEF:{}", def_path.display());
        // Keep Windows 7 subsystem compatibility (6.01)
        println!("cargo:rustc-cdylib-link-arg=/SUBSYSTEM:WINDOWS,6.01");
    }
}
`;
}

export function generateCargoConfig(options: GeneratorOptions): string {
  const targetTriple =
    options.targetArch === 'x86_64' ? 'x86_64-pc-windows-msvc' : 'i686-pc-windows-msvc';

  return `[build]
target = "${targetTriple}"

[target.${targetTriple}]
rustflags = [
    "-C", "target-feature=+crt-static",
    "-C", "link-arg=/DYNAMICBASE",
    "-C", "link-arg=/NXCOMPAT",
]
`;
}

export function buildRegistryCtlFn(
  registryBackupPath: string,
  dllInstallPath: string
): string {
  const cleanBackup = escapeRustRawString(
    registryBackupPath.trim() || String.raw`C:\ProgramData\Win7Bridge\registry_backup.txt`
  );
  const cleanDllPath = escapeRustRawString(
    dllInstallPath.trim() || String.raw`C:\Windows\System32\win7_bridge.dll`
  );

  return `const REG_BACKUP_PATH: &str = r"${cleanBackup}";
const DEFAULT_DLL_INSTALL_PATH: &str = r"${cleanDllPath}";`;
}

export function generateRegistryCtlRs(
  manifest: ParsedCargoManifest,
  options: GeneratorOptions
): string {
  const wow64Flag = options.targetArch === 'i686' ? 'KEY_WOW64_32KEY' : 'KEY_WOW64_64KEY';
  const ctlConstants = buildRegistryCtlFn(options.registryBackupPath, options.dllInstallPath);

  return `use std::fs;
use std::path::Path;
use windows_sys::Win32::Foundation::ERROR_SUCCESS;
use windows_sys::Win32::System::Registry::{
    HKEY, RegCloseKey, RegCreateKeyExW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
    HKEY_LOCAL_MACHINE, KEY_READ, KEY_WRITE, ${wow64Flag}, REG_DWORD,
    REG_OPTION_NON_VOLATILE, REG_SZ,
};

const SUBKEY_WINDOWS: &str = r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Windows";
${ctlConstants}

struct RegKeyGuard(HKEY);

impl Drop for RegKeyGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

unsafe fn leer_dword(hkey: HKEY, nombre: &str) -> Option<u32> {
    let wname = to_wide_null(nombre);
    let mut valor: u32 = 0;
    let mut tipo: u32 = 0;
    let mut tam: u32 = std::mem::size_of::<u32>() as u32;

    let status = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        std::ptr::null_mut(),
        &mut tipo,
        &mut valor as *mut u32 as *mut u8,
        &mut tam,
    );

    if status == ERROR_SUCCESS && tipo == REG_DWORD {
        Some(valor)
    } else {
        None
    }
}

unsafe fn leer_sz(hkey: HKEY, nombre: &str) -> Option<String> {
    let wname = to_wide_null(nombre);
    let mut tipo: u32 = 0;
    let mut tam: u32 = 0;

    let status = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        std::ptr::null_mut(),
        &mut tipo,
        std::ptr::null_mut(),
        &mut tam,
    );

    if status != ERROR_SUCCESS || tipo != REG_SZ || tam < 2 {
        return None;
    }

    let mut buf = vec![0u16; (tam as usize) / 2];
    let status2 = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        std::ptr::null_mut(),
        &mut tipo,
        buf.as_mut_ptr() as *mut u8,
        &mut tam,
    );

    if status2 == ERROR_SUCCESS {
        let sin_nulo: Vec<u16> = buf.into_iter().take_while(|&c| c != 0).collect();
        Some(String::from_utf16_lossy(&sin_nulo))
    } else {
        None
    }
}

unsafe fn escribir_dword(hkey: HKEY, nombre: &str, valor: u32) -> Result<(), String> {
    let wname = to_wide_null(nombre);
    let status = RegSetValueExW(
        hkey,
        wname.as_ptr(),
        0,
        REG_DWORD,
        &valor as *const u32 as *const u8,
        std::mem::size_of::<u32>() as u32,
    );
    if status == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("Error al escribir DWORD '{nombre}': código {status}"))
    }
}

unsafe fn escribir_sz(hkey: HKEY, nombre: &str, valor: &str) -> Result<(), String> {
    let wname = to_wide_null(nombre);
    let wval = to_wide_null(valor);
    let bytes = wval.len() * std::mem::size_of::<u16>();

    let status = RegSetValueExW(
        hkey,
        wname.as_ptr(),
        0,
        REG_SZ,
        wval.as_ptr() as *const u8,
        bytes as u32,
    );
    if status == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("Error al escribir SZ '{nombre}': código {status}"))
    }
}

pub fn activar_global(ruta_dll: &str) -> Result<(), String> {
    if ruta_dll.contains(' ') {
        return Err(
            "AppInit_DLLs no admite espacios en la ruta. Usa una ruta sin espacios (p. ej. C:\\\\ProgramData\\\\Win7Bridge\\\\win7_bridge.dll)."
                .to_string(),
        );
    }

    if let Some(parent) = Path::new(REG_BACKUP_PATH).parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("No se pudo crear carpeta de respaldo: {e}"))?;
    }

    unsafe {
        let wsubkey = to_wide_null(SUBKEY_WINDOWS);
        let mut raw_hkey: HKEY = std::ptr::null_mut();
        let status = RegCreateKeyExW(
            HKEY_LOCAL_MACHINE,
            wsubkey.as_ptr(),
            0,
            std::ptr::null_mut(),
            REG_OPTION_NON_VOLATILE,
            KEY_READ | KEY_WRITE | ${wow64Flag},
            std::ptr::null_mut(),
            &mut raw_hkey,
            std::ptr::null_mut(),
        );

        if status != ERROR_SUCCESS {
            return Err(format!("No se pudo abrir la clave del registro: código {status}"));
        }
        let key = RegKeyGuard(raw_hkey);

        let prev_load = leer_dword(key.0, "LoadAppInit_DLLs").unwrap_or(0);
        let prev_dlls = leer_sz(key.0, "AppInit_DLLs").unwrap_or_default();

        // Guardar respaldo solo si aún no existe uno previo
        if !Path::new(REG_BACKUP_PATH).exists() {
            let contenido = format!(
                "LoadAppInit_DLLs={prev_load}\\nAppInit_DLLs={prev_dlls}\\nDllPath={ruta_dll}\\n"
            );
            fs::write(REG_BACKUP_PATH, contenido)
                .map_err(|e| format!("No se pudo escribir respaldo: {e}"))?;
        }

        // Combinar DLL previa si existía y no está ya incluida
        let nueva_lista = if prev_dlls.trim().is_empty() {
            ruta_dll.to_string()
        } else if prev_dlls
            .split([',', ' '])
            .any(|entry| entry.eq_ignore_ascii_case(ruta_dll))
        {
            prev_dlls
        } else {
            format!("{prev_dlls},{ruta_dll}")
        };

        escribir_sz(key.0, "AppInit_DLLs", &nueva_lista)?;
        escribir_dword(key.0, "LoadAppInit_DLLs", 1)?;
    }

    Ok(())
}

pub fn restaurar_global() -> Result<(), String> {
    if !Path::new(REG_BACKUP_PATH).exists() {
        return Err("No existe archivo de respaldo para restaurar.".to_string());
    }

    let raw = fs::read_to_string(REG_BACKUP_PATH)
        .map_err(|e| format!("Error leyendo respaldo: {e}"))?;
    let mut prev_load: u32 = 0;
    let mut prev_dlls = String::new();

    for linea in raw.lines() {
        if let Some(v) = linea.strip_prefix("LoadAppInit_DLLs=") {
            prev_load = v.trim().parse::<u32>().unwrap_or(0);
        } else if let Some(v) = linea.strip_prefix("AppInit_DLLs=") {
            prev_dlls = v.to_string();
        }
    }

    unsafe {
        let wsubkey = to_wide_null(SUBKEY_WINDOWS);
        let mut raw_hkey: HKEY = std::ptr::null_mut();
        let status = RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            wsubkey.as_ptr(),
            0,
            KEY_WRITE | ${wow64Flag},
            &mut raw_hkey,
        );

        if status != ERROR_SUCCESS {
            return Err(format!(
                "No se pudo abrir la clave para restaurar: código {status}"
            ));
        }
        let key = RegKeyGuard(raw_hkey);

        escribir_sz(key.0, "AppInit_DLLs", &prev_dlls)?;
        escribir_dword(key.0, "LoadAppInit_DLLs", prev_load)?;
    }

    let _ = fs::remove_file(REG_BACKUP_PATH);
    Ok(())
}

pub unsafe fn activar_en_registro_win7(ruta_dll_opcional: Option<&str>) -> Result<(), String> {
    let dll_objetivo = ruta_dll_opcional
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_DLL_INSTALL_PATH);
    activar_global(dll_objetivo)
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let cmd = args.get(1).map(|s| s.as_str()).unwrap_or("help");

    let res = match cmd {
        "install" => {
            let dll_arg = args.get(2).map(String::as_str);
            let shown = dll_arg
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or(DEFAULT_DLL_INSTALL_PATH);
            unsafe { activar_en_registro_win7(dll_arg) }
                .map(|_| println!("${manifest.packageName} activado globalmente: {shown}"))
        }
        "restore" => {
            restaurar_global().map(|_| println!("Configuración original de AppInit_DLLs restaurada."))
        }
        _ => {
            println!("Uso: ${manifest.packageName}_ctl <install [ruta_dll] | restore>");
            Ok(())
        }
    };

    if let Err(err) = res {
        eprintln!("Error: {err}");
        std::process::exit(1);
    }
}
`;
}

export function generateInstallEnvRs(
  manifest: ParsedCargoManifest,
  options: GeneratorOptions
): string {
  const cleanBypass = escapeRustRawString(
    options.bypassFlagPath.trim() || String.raw`C:\ProgramData\Win7Bridge\disable.flag`
  );
  const cleanBackup = escapeRustRawString(
    options.registryBackupPath.trim() || String.raw`C:\ProgramData\Win7Bridge\registry_backup.txt`
  );
  const cleanDll = escapeRustRawString(
    options.dllInstallPath.trim() || String.raw`C:\ProgramData\Win7Bridge\${manifest.packageName}.dll`
  );
  const cleanVirtualRoot = escapeRustRawString(
    options.virtualViewRoot.trim() || String.raw`C:\Program Files\Win7Bridge\vista_virtual`
  );
  const cleanSandboxRoot = escapeRustRawString(
    options.sandboxRoot.trim() || String.raw`C:\Program Files\Win7Bridge\caja`
  );
  const preferX86 = options.targetArch === 'i686';

  return `use std::collections::HashSet;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::ptr::null_mut;
use windows_sys::Win32::Foundation::FALSE;
use windows_sys::Win32::Security::{
    AllocateAndInitializeSid, CheckTokenMembership, FreeSid, PSID, SECURITY_NT_AUTHORITY,
    SID_IDENTIFIER_AUTHORITY,
};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_ATTRIBUTE_HIDDEN, FILE_ATTRIBUTE_NORMAL, FILE_ATTRIBUTE_READONLY,
    FILE_ATTRIBUTE_REPARSE_POINT, FILE_ATTRIBUTE_SYSTEM, GetFileAttributesW,
    INVALID_FILE_ATTRIBUTES, SetFileAttributesW,
};

const SECURITY_BUILTIN_DOMAIN_RID: u32 = 0x0000_0020;
const DOMAIN_ALIAS_RID_ADMINS: u32 = 0x0000_0220;

const BYPASS_FLAG_DEFAULT: &str = r"${cleanBypass}";
const REG_BACKUP_DEFAULT: &str = r"${cleanBackup}";
const APPINIT_DLL_DEFAULT: &str = r"${cleanDll}";
const VISTA_VIRTUAL_DEFAULT: &str = r"${cleanVirtualRoot}";
const CAJA_ROOT_DEFAULT: &str = r"${cleanSandboxRoot}";
const PREFER_ARCH_X86: bool = ${preferX86 ? 'true' : 'false'};

#[derive(Debug, Clone)]
pub struct RutasInstalacionWin7 {
    pub dir_programa: PathBuf,
    pub dir_vista_virtual: PathBuf,
    pub dir_caja: PathBuf,
    pub dir_datos: PathBuf,
    pub dir_respaldos: PathBuf,
    pub dir_registros: PathBuf,
    pub archivo_respaldo: PathBuf,
    pub archivo_bypass: PathBuf,
    pub ruta_dll_appinit: PathBuf,
}

#[derive(Debug, Clone, Copy)]
pub struct EstadoAtributosRuta {
    pub existe: bool,
    pub oculto: bool,
    pub sistema: bool,
    pub solo_lectura: bool,
    pub reparse_o_union: bool,
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn normalizar_ruta_comparacion(ruta: &Path) -> String {
    let raw = ruta.to_string_lossy().replace('/', "\\\\").to_lowercase();
    let sin_prefijo = raw.strip_prefix(r"\\\\?\\").unwrap_or(&raw);
    sin_prefijo.trim_end_matches('\\\\').to_string()
}

pub fn es_administrador() -> bool {
    unsafe {
        let authority: SID_IDENTIFIER_AUTHORITY = SECURITY_NT_AUTHORITY;
        let mut admin_sid: PSID = null_mut();
        let ok = AllocateAndInitializeSid(
            &authority,
            2,
            SECURITY_BUILTIN_DOMAIN_RID,
            DOMAIN_ALIAS_RID_ADMINS,
            0,
            0,
            0,
            0,
            0,
            0,
            &mut admin_sid,
        );
        if ok == FALSE || admin_sid.is_null() {
            return false;
        }
        let mut es_miembro: i32 = 0;
        let checked = CheckTokenMembership(null_mut(), admin_sid, &mut es_miembro);
        let _ = FreeSid(admin_sid);
        checked != FALSE && es_miembro != FALSE
    }
}

pub fn es_ruta_sistema_protegida(ruta: &Path) -> bool {
    let norm = normalizar_ruta_comparacion(ruta);
    if norm.is_empty() || norm.len() <= 3 {
        return true;
    }

    let sys_root = env::var("SystemRoot")
        .or_else(|_| env::var("WINDIR"))
        .unwrap_or_else(|_| r"C:\\Windows".to_string())
        .replace('/', "\\\\")
        .to_lowercase();
    let sys_root = sys_root.trim_end_matches('\\\\');

    if norm == sys_root || norm.starts_with(&format!("{sys_root}\\\\")) {
        return true;
    }

    norm == r"c:\\windows"
        || norm.starts_with(r"c:\\windows\\")
        || norm.contains(r"\\system32")
        || norm.contains(r"\\syswow64")
        || norm.contains(r"\\winsxs")
        || norm.contains(r"\\$recycle.bin")
        || norm.contains(r"\\system volume information")
        || norm.ends_with(r"\\boot")
        || norm.ends_with(r"\\recovery")
}

pub fn detectar_carpeta_archivos_programa() -> PathBuf {
    let mut candidatas: Vec<String> = Vec::new();
    if PREFER_ARCH_X86 {
        if let Ok(v) = env::var("ProgramFiles(x86)") {
            candidatas.push(v);
        }
        if let Ok(v) = env::var("ProgramFiles") {
            candidatas.push(v);
        }
        candidatas.push(r"C:\\Program Files (x86)".to_string());
    } else {
        if let Ok(v) = env::var("ProgramW6432") {
            candidatas.push(v);
        }
        if let Ok(v) = env::var("ProgramFiles") {
            candidatas.push(v);
        }
        candidatas.push(r"C:\\Program Files".to_string());
        candidatas.push(r"C:\\Archivos de programa".to_string());
    }

    for cand in &candidatas {
        let p = PathBuf::from(cand);
        if p.is_dir() && !es_ruta_sistema_protegida(&p) {
            return p;
        }
    }

    PathBuf::from(
        candidatas
            .into_iter()
            .next()
            .unwrap_or_else(|| r"C:\\Program Files".to_string()),
    )
}

pub fn resolver_rutas_instalacion() -> RutasInstalacionWin7 {
    let base_programas = detectar_carpeta_archivos_programa();
    let base_datos = env::var("ProgramData")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\\ProgramData"));

    let dir_programa = base_programas.join("Win7Bridge");
    let dir_vista_virtual = if !es_ruta_sistema_protegida(Path::new(VISTA_VIRTUAL_DEFAULT)) {
        PathBuf::from(VISTA_VIRTUAL_DEFAULT)
    } else {
        dir_programa.join("vista_virtual")
    };
    let dir_caja = if !es_ruta_sistema_protegida(Path::new(CAJA_ROOT_DEFAULT)) {
        PathBuf::from(CAJA_ROOT_DEFAULT)
    } else {
        dir_programa.join("caja")
    };
    let dir_datos = base_datos.join("Win7Bridge");
    RutasInstalacionWin7 {
        dir_programa,
        dir_vista_virtual,
        dir_caja,
        dir_respaldos: dir_datos.join("backups"),
        dir_registros: dir_datos.join("logs"),
        dir_datos,
        archivo_respaldo: PathBuf::from(REG_BACKUP_DEFAULT),
        archivo_bypass: PathBuf::from(BYPASS_FLAG_DEFAULT),
        ruta_dll_appinit: PathBuf::from(APPINIT_DLL_DEFAULT),
    }
}

pub fn inspeccionar_atributos(ruta: &Path) -> EstadoAtributosRuta {
    let wpath = to_wide_null(&ruta.to_string_lossy());
    let attrs = unsafe { GetFileAttributesW(wpath.as_ptr()) };
    if attrs == INVALID_FILE_ATTRIBUTES {
        return EstadoAtributosRuta {
            existe: false,
            oculto: false,
            sistema: false,
            solo_lectura: false,
            reparse_o_union: false,
        };
    }

    EstadoAtributosRuta {
        existe: true,
        oculto: (attrs & FILE_ATTRIBUTE_HIDDEN) != 0,
        sistema: (attrs & FILE_ATTRIBUTE_SYSTEM) != 0,
        solo_lectura: (attrs & FILE_ATTRIBUTE_READONLY) != 0,
        reparse_o_union: (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0,
    }
}

pub fn es_reparse_o_sistema(ruta: &Path) -> bool {
    let estado = inspeccionar_atributos(ruta);
    estado.reparse_o_union || estado.sistema
}

fn limpiar_atributos_propios_win7bridge(ruta: &Path) -> Result<(), String> {
    if es_ruta_sistema_protegida(ruta) {
        return Err(format!(
            "Operación bloqueada: '{}' pertenece a una ruta protegida de Windows.",
            ruta.display()
        ));
    }

    let wpath = to_wide_null(&ruta.to_string_lossy());
    let attrs = unsafe { GetFileAttributesW(wpath.as_ptr()) };
    if attrs == INVALID_FILE_ATTRIBUTES {
        return Ok(());
    }
    if (attrs & FILE_ATTRIBUTE_SYSTEM) != 0 || (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Ok(());
    }

    let filtrados = attrs & !(FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_READONLY);
    let nuevo = if filtrados == 0 {
        FILE_ATTRIBUTE_NORMAL
    } else {
        filtrados
    };
    if nuevo != attrs {
        let ok = unsafe { SetFileAttributesW(wpath.as_ptr(), nuevo) };
        if ok == FALSE {
            return Err(format!(
                "No se pudieron normalizar los atributos de '{}'.",
                ruta.display()
            ));
        }
    }
    Ok(())
}

pub fn normalizar_carpeta_programa_usuario(ruta: &Path, quitar_oculto: bool) -> Result<String, String> {
    if !ruta.exists() {
        return Err(format!("La ruta '{}' no existe.", ruta.display()));
    }
    if es_ruta_sistema_protegida(ruta) {
        return Err(format!(
            "Rechazado por seguridad: '{}' es una carpeta protegida de Windows.",
            ruta.display()
        ));
    }

    let norm = normalizar_ruta_comparacion(ruta);
    if norm == r"c:\\programdata" || norm.ends_with(r"\\appdata") || norm.ends_with(r"\\appdata\\local") || norm.ends_with(r"\\appdata\\roaming") {
        return Err(format!(
            "No se modifican atributos de la raíz oculta del perfil '{}'; apunta solo a la subcarpeta de la aplicación.",
            ruta.display()
        ));
    }

    let estado = inspeccionar_atributos(ruta);
    if estado.sistema || estado.reparse_o_union {
        return Err(format!(
            "Omitido por seguridad: '{}' tiene atributo de sistema o unión NTFS (junction).",
            ruta.display()
        ));
    }

    if !quitar_oculto {
        return Ok(format!(
            "Atributos de '{}': oculto={}, solo_lectura={}, sistema={}, union_ntfs={}.",
            ruta.display(),
            estado.oculto,
            estado.solo_lectura,
            estado.sistema,
            estado.reparse_o_union
        ));
    }

    limpiar_atributos_propios_win7bridge(ruta)?;
    Ok(format!(
        "Atributos oculto/solo-lectura normalizados de forma controlada en '{}'.",
        ruta.display()
    ))
}

pub fn preparar_carpetas_instalacion_seguras() -> Result<Vec<String>, String> {
    let rutas = resolver_rutas_instalacion();
    let mut notas = Vec::new();

    for objetivo in [
        &rutas.dir_programa,
        &rutas.dir_vista_virtual,
        &rutas.dir_caja,
        &rutas.dir_datos,
        &rutas.dir_respaldos,
        &rutas.dir_registros,
        &rutas.ruta_dll_appinit,
    ] {
        if es_ruta_sistema_protegida(objetivo) {
            return Err(format!(
                "Ruta insegura rechazada por política del sistema: '{}'.",
                objetivo.display()
            ));
        }
    }

    if !es_administrador() && !rutas.dir_programa.exists() {
        return Err(format!(
            "Se requieren privilegios de Administrador para crear '{}'. Ejecuta consola o instalador como Administrador.",
            rutas.dir_programa.display()
        ));
    }

    let vista_sys32 = rutas.dir_vista_virtual.join("Windows").join("System32");
    let vista_syswow = rutas.dir_vista_virtual.join("Windows").join("SysWOW64");
    let vista_apps = rutas.dir_vista_virtual.join("Apps");
    let prog_backups = rutas.dir_programa.join("backups");
    let prog_logs = rutas.dir_programa.join("logs");
    let prog_perfiles = rutas.dir_programa.join("perfiles");
    let prog_cuarentena = rutas.dir_programa.join("cuarentena");

    for carpeta in [
        &rutas.dir_programa,
        &prog_backups,
        &prog_logs,
        &prog_perfiles,
        &prog_cuarentena,
        &rutas.dir_vista_virtual,
        &rutas.dir_caja,
        &vista_sys32,
        &vista_syswow,
        &vista_apps,
        &rutas.dir_datos,
        &rutas.dir_respaldos,
        &rutas.dir_registros,
    ] {
        if !carpeta.exists() {
            fs::create_dir_all(carpeta).map_err(|e| {
                format!(
                    "No se pudo crear '{}' (¿permisos de Administrador?): {e}",
                    carpeta.display()
                )
            })?;
            notas.push(format!("Carpeta creada: {}", carpeta.display()));
        } else {
            notas.push(format!("Carpeta verificada: {}", carpeta.display()));
        }
        let _ = limpiar_atributos_propios_win7bridge(carpeta);
    }

    Ok(notas)
}

pub fn rutas_escaneo_programas() -> Vec<PathBuf> {
    let mut candidatas: Vec<PathBuf> = Vec::new();

    for var in ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(val) = env::var(var) {
            candidatas.push(PathBuf::from(val));
        }
    }

    candidatas.push(PathBuf::from(r"C:\\Program Files"));
    candidatas.push(PathBuf::from(r"C:\\Program Files (x86)"));
    candidatas.push(PathBuf::from(r"C:\\Archivos de programa"));

    if let Ok(local_app) = env::var("LOCALAPPDATA") {
        let base = PathBuf::from(&local_app);
        candidatas.push(base.join("Programs"));
        candidatas.push(base.join("Google").join("Chrome").join("Application"));
        candidatas.push(base.join("Microsoft").join("Edge").join("Application"));
    }

    if let Ok(roaming_app) = env::var("APPDATA") {
        candidatas.push(PathBuf::from(roaming_app));
    }

    if let Ok(prog_data) = env::var("ProgramData") {
        candidatas.push(PathBuf::from(prog_data));
    } else {
        candidatas.push(PathBuf::from(r"C:\\ProgramData"));
    }

    let mut vistas: HashSet<String> = HashSet::new();
    let mut unicas: Vec<PathBuf> = Vec::new();

    for ruta in candidatas {
        if !ruta.is_dir() || es_ruta_sistema_protegida(&ruta) || es_reparse_o_sistema(&ruta) {
            continue;
        }
        let clave = normalizar_ruta_comparacion(&ruta);
        if vistas.insert(clave) {
            unicas.push(ruta);
        }
    }

    unicas
}
`;
}

export function generateAgenteLocalRs(
  manifest: ParsedCargoManifest,
  options: GeneratorOptions
): string {
  const wow64Flag = options.targetArch === 'i686' ? 'KEY_WOW64_32KEY' : 'KEY_WOW64_64KEY';
  const cleanBypass = escapeRustRawString(
    options.bypassFlagPath.trim() || String.raw`C:\ProgramData\Win7Bridge\disable.flag`
  );
  const cleanBackup = escapeRustRawString(
    options.registryBackupPath.trim() || String.raw`C:\ProgramData\Win7Bridge\registry_backup.txt`
  );
  const cleanDll = escapeRustRawString(
    options.dllInstallPath.trim() || String.raw`C:\ProgramData\Win7Bridge\${manifest.packageName}.dll`
  );

  return `#[path = "../app_settings.rs"]
pub mod app_settings;
#[path = "../install_env.rs"]
pub mod install_env;
#[path = "../auto_config.rs"]
pub mod auto_config;
#[path = "../drivers_diag.rs"]
pub mod drivers_diag;
#[path = "../system_readiness.rs"]
pub mod system_readiness;
#[path = "../optimizador_adaptativo.rs"]
pub mod optimizador_adaptativo;
#[path = "../reparador_visual.rs"]
pub mod reparador_visual;
#[path = "../instalador_fuentes.rs"]
pub mod instalador_fuentes;

use app_settings::{
    cargar_ajustes_programa, guardar_ajustes_programa, leer_documento_perfiles_json,
    listar_programas_configurados, ruta_perfiles_json_activa, AjustesProgramaWin7,
};
use auto_config::ejecutar_autoconfiguracion_pc;
use drivers_diag::{
    abrir_herramienta_oficial_drivers, exportar_respaldo_drivers, imprimir_reporte_drivers,
};
use install_env::{
    es_administrador, es_ruta_sistema_protegida, normalizar_carpeta_programa_usuario,
    preparar_carpetas_instalacion_seguras, resolver_rutas_instalacion,
};
use instalador_fuentes::{
    asegurar_fuentes_primera_vez, instalar_soporte_emojis_y_simbolos,
    restaurar_respaldo_fontlink,
};
use optimizador_adaptativo::{
    auditoria_seguridad::{aislar_en_cuarentena, ignorar_hallazgo},
    ejecutar_escaner_y_limpieza_amenazas, ejecutar_optimizacion_maxima_auto,
    mostrar_perfil_hardware_actual, restaurar_sistema_original,
};
use reparador_visual::{
    ejecutar_reparacion_visual_completa, lanzar_chromium_sin_gpu, mostrar_estado_visual,
    revertir_enlaces_fuentes,
};
use system_readiness::imprimir_reporte_base_lista;
use std::env;
use std::fs;
use std::path::Path;
use windows_sys::Win32::Foundation::ERROR_SUCCESS;
use windows_sys::Win32::System::Registry::{
    HKEY, RegCloseKey, RegCreateKeyExW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
    HKEY_CLASSES_ROOT, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WRITE, ${wow64Flag}, REG_DWORD,
    REG_OPTION_NON_VOLATILE, REG_SZ,
};
use windows_sys::Win32::System::SystemInformation::{GetVersionExW, OSVERSIONINFOW};

const SUBKEY_WINDOWS: &str = r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Windows";
const CLSID_SHELL_KEY: &str = r"CLSID\\{7B91E410-8A2C-4F55-9D11-3C8E7A201901}\\InprocServer32";
const BYPASS_FLAG: &str = r"${cleanBypass}";
const BACKUP_FILE: &str = r"${cleanBackup}";
const DEFAULT_DLL: &str = r"${cleanDll}";

struct RegKeyGuard(HKEY);

impl Drop for RegKeyGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

unsafe fn leer_dword(hkey: HKEY, nombre: &str) -> Option<u32> {
    let wname = to_wide_null(nombre);
    let mut valor: u32 = 0;
    let mut tipo: u32 = 0;
    let mut tam: u32 = std::mem::size_of::<u32>() as u32;

    let st = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        std::ptr::null_mut(),
        &mut tipo,
        &mut valor as *mut u32 as *mut u8,
        &mut tam,
    );

    if st == ERROR_SUCCESS && tipo == REG_DWORD {
        Some(valor)
    } else {
        None
    }
}

unsafe fn leer_sz(hkey: HKEY, nombre: &str) -> Option<String> {
    let wname = to_wide_null(nombre);
    let mut tipo: u32 = 0;
    let mut tam: u32 = 0;

    let st = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        std::ptr::null_mut(),
        &mut tipo,
        std::ptr::null_mut(),
        &mut tam,
    );

    if st != ERROR_SUCCESS || tipo != REG_SZ || tam < 2 {
        return None;
    }

    let mut buf = vec![0u16; (tam as usize) / 2];
    let st2 = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        std::ptr::null_mut(),
        &mut tipo,
        buf.as_mut_ptr() as *mut u8,
        &mut tam,
    );

    if st2 == ERROR_SUCCESS {
        let sin_nulo: Vec<u16> = buf.into_iter().take_while(|&c| c != 0).collect();
        Some(String::from_utf16_lossy(&sin_nulo))
    } else {
        None
    }
}

fn consultar_shell_com_registrada() -> Option<String> {
    unsafe {
        let wsub = to_wide_null(CLSID_SHELL_KEY);
        let mut raw_hkey: HKEY = std::ptr::null_mut();
        let st = RegOpenKeyExW(HKEY_CLASSES_ROOT, wsub.as_ptr(), 0, KEY_READ, &mut raw_hkey);
        if st != ERROR_SUCCESS {
            return None;
        }
        let key = RegKeyGuard(raw_hkey);
        let wempty = to_wide_null("");
        let mut tipo: u32 = 0;
        let mut tam: u32 = 0;
        let st2 = RegQueryValueExW(
            key.0,
            wempty.as_ptr(),
            std::ptr::null_mut(),
            &mut tipo,
            std::ptr::null_mut(),
            &mut tam,
        );
        if st2 != ERROR_SUCCESS || tipo != REG_SZ || tam < 2 {
            return None;
        }
        let mut buf = vec![0u16; (tam as usize) / 2];
        let st3 = RegQueryValueExW(
            key.0,
            wempty.as_ptr(),
            std::ptr::null_mut(),
            &mut tipo,
            buf.as_mut_ptr() as *mut u8,
            &mut tam,
        );
        if st3 == ERROR_SUCCESS {
            let sin_nulo: Vec<u16> = buf.into_iter().take_while(|&c| c != 0).collect();
            Some(String::from_utf16_lossy(&sin_nulo))
        } else {
            None
        }
    }
}

fn mostrar_diagnostico_pc() {
    let rutas = resolver_rutas_instalacion();
    let es_admin = es_administrador();
    let programas = listar_programas_configurados();

    unsafe {
        let mut osvi: OSVERSIONINFOW = std::mem::zeroed();
        osvi.dwOSVersionInfoSize = std::mem::size_of::<OSVERSIONINFOW>() as u32;
        if GetVersionExW(&mut osvi) != 0 {
            println!(
                "[Agente-PC] Versión detectada: {}.{} (Build {})",
                osvi.dwMajorVersion, osvi.dwMinorVersion, osvi.dwBuildNumber
            );
        } else {
            println!("[Agente-PC] No se pudo consultar la versión del sistema.");
        }
    }
    println!(
        "[Agente-PC] Privilegios de Administrador: {}",
        if es_admin { "Sí (elevado)" } else { "No (modo usuario estándar)" }
    );
    println!("[Agente-PC] Carpeta de instalación: {}", rutas.dir_programa.display());
    println!("[Agente-PC] Espejo Vista Virtual: {}", rutas.dir_vista_virtual.display());
    println!("[Agente-PC] Carpeta de caja: {}", rutas.dir_caja.display());
    println!("[Agente-PC] Carpeta de datos/respaldo: {}", rutas.dir_datos.display());
    println!(
        "[Agente-PC] Bypass de emergencia (disable.flag): {}",
        if Path::new(BYPASS_FLAG).exists() {
            "ACTIVO (parches pausados)"
        } else {
            "Inactivo"
        }
    );
    println!(
        "[Agente-PC] Respaldo de registro: {}",
        if Path::new(BACKUP_FILE).exists() {
            "Disponible"
        } else {
            "No creado"
        }
    );
    println!(
        "[Agente-PC] DLL objetivo ({}): {}",
        DEFAULT_DLL,
        if Path::new(DEFAULT_DLL).exists() {
            "Presente"
        } else {
            "Faltante (copiar DLL compilada aquí antes de activar)"
        }
    );
    println!(
        "[Agente-PC] Extensión COM Propiedades (win7_prop_shell.dll): {}",
        consultar_shell_com_registrada()
            .map(|p| format!("Registrada ({p})"))
            .unwrap_or_else(|| "No registrada (ejecuta regsvr32 como Administrador)".to_string())
    );
    println!(
        "[Agente-PC] Fuente sincronizada (perfiles.json): {}",
        ruta_perfiles_json_activa().display()
    );
    println!(
        "[Agente-PC] Programas con perfil guardado (perfiles.json + HKCU): {}",
        programas.len()
    );
    println!("[Agente-PC] Comandos recomendados: 'base-lista', 'vista-virtual', 'perfiles-json', 'drivers' y 'respaldo-drivers'.");
}

fn mostrar_estado_vista_virtual(crear_prueba: bool) -> Result<(), String> {
    let rutas = resolver_rutas_instalacion();
    let raiz = &rutas.dir_vista_virtual;
    let sys32 = raiz.join("Windows").join("System32");
    let syswow = raiz.join("Windows").join("SysWOW64");
    let apps = raiz.join("Apps");

    println!("============================================================");
    println!("  Win7 Bridge - Estado de Vista Virtual de Windows (x64)");
    println!("============================================================");
    println!("Raíz espejo   : {}", raiz.display());
    println!(
        "Bypass activo : {}",
        if Path::new(BYPASS_FLAG).exists() {
            "SÍ (disable.flag activo: la Vista Virtual está pausada)"
        } else {
            "NO (Vista Virtual operativa en modo usuario)"
        }
    );
    println!("Subcarpeta System32 : {}", if sys32.is_dir() { "Lista" } else { "Pendiente (ejecuta 'preparar')" });
    println!("Subcarpeta SysWOW64 : {}", if syswow.is_dir() { "Lista" } else { "Pendiente (ejecuta 'preparar')" });
    println!("Subcarpeta Apps     : {}", if apps.is_dir() { "Lista" } else { "Pendiente (ejecuta 'preparar')" });

    if crear_prueba {
        fs::create_dir_all(&sys32).map_err(|e| format!("No se pudo crear {}: {e}", sys32.display()))?;
        fs::create_dir_all(&apps).map_err(|e| format!("No se pudo crear {}: {e}", apps.display()))?;
        let marcador_sys = sys32.join("win7bridge_virtual_marker.txt");
        let marcador_app = apps.join("prueba_vista_virtual.txt");
        fs::write(
            &marcador_sys,
            "Archivo espejo en modo usuario (Vista Virtual Win7Bridge). No modifica System32 real.\\r\\n",
        )
        .map_err(|e| format!("No se pudo escribir marcador en {}: {e}", marcador_sys.display()))?;
        fs::write(
            &marcador_app,
            "Vista Virtual Win7Bridge activa para apps e instaladores de prueba.\\r\\n",
        )
        .map_err(|e| format!("No se pudo escribir marcador en {}: {e}", marcador_app.display()))?;
        println!("[OK] Archivos de prueba creados en vista_virtual sin tocar C:\\\\Windows\\\\System32.");
    }

    println!("Nota de prueba: abre C:\\\\Windows\\\\System32\\\\win7bridge_virtual_marker.txt desde un proceso con win7_bridge.dll para comprobar la redirección segura.");
    Ok(())
}

fn calcular_peso_carpeta_caja(dir: &Path) -> (usize, u64) {
    let mut archivos = 0usize;
    let mut bytes = 0u64;
    if let Ok(entradas) = fs::read_dir(dir) {
        for entrada in entradas.flatten() {
            let ruta = entrada.path();
            if ruta.is_dir() {
                let (sub_f, sub_b) = calcular_peso_carpeta_caja(&ruta);
                archivos += sub_f;
                bytes += sub_b;
            } else if let Ok(meta) = entrada.metadata() {
                archivos += 1;
                bytes += meta.len();
            }
        }
    }
    (archivos, bytes)
}

fn es_proceso_excluido_caja(ruta_exe: &str) -> bool {
    let norm = ruta_exe.trim().trim_matches('"').to_lowercase();
    let nombre = Path::new(&norm)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    matches!(
        nombre,
        "csrss.exe"
            | "winlogon.exe"
            | "lsass.exe"
            | "services.exe"
            | "smss.exe"
            | "dwm.exe"
            | "explorer.exe"
            | "svchost.exe"
            | "wininit.exe"
            | "vgtray.exe"
            | "vgc.exe"
            | "valorant.exe"
            | "valorant-win64-shipping.exe"
            | "leagueclient.exe"
            | "league of legends.exe"
            | "easyanticheat.exe"
            | "easyanticheat_eos.exe"
            | "beservice.exe"
            | "bedaisy.exe"
            | "battleye.exe"
    )
}

fn inspeccionar_caja_aislamiento() -> Result<(), String> {
    let rutas = resolver_rutas_instalacion();
    let raiz = &rutas.dir_caja;

    println!("============================================================");
    println!("  Win7 Bridge - Caja de Aislamiento para Instaladores (x64)");
    println!("============================================================");
    println!("Carpeta Caja  : {}", raiz.display());
    println!(
        "Bypass activo : {}",
        if Path::new(BYPASS_FLAG).exists() {
            "SÍ (disable.flag activo: aislamiento pausado)"
        } else {
            "NO (aislamiento en modo usuario operativo)"
        }
    );

    if !raiz.is_dir() {
        println!("[INFO] La carpeta caja aún no existe (ejecuta 'preparar' o inicia un instalador aislado).");
    } else {
        let mut total_cajas = 0usize;
        if let Ok(entries) = fs::read_dir(raiz) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_dir() {
                    total_cajas += 1;
                    let nombre = p.file_name().and_then(|n| n.to_str()).unwrap_or("proceso");
                    let (archivos, bytes) = calcular_peso_carpeta_caja(&p);
                    println!(
                        "  - {} -> {} archivo(s), {:.1} KB",
                        nombre,
                        archivos,
                        (bytes as f64) / 1024.0
                    );
                }
            }
        }
        if total_cajas == 0 {
            println!("  (Caja vacía: sin artefactos encapsulados)");
        }
    }

    let perfiles = listar_programas_configurados();
    let aislados: Vec<String> = perfiles
        .into_iter()
        .filter(|(_, c)| c.modo_caja)
        .map(|(r, _)| r)
        .collect();
    println!("Perfiles con ModoCaja=1: {}", aislados.len());
    for r in aislados {
        println!("  [CAJA] {r}");
    }

    Ok(())
}

fn limpiar_caja_aislamiento(filtro_proc: Option<&str>) -> Result<(), String> {
    let rutas = resolver_rutas_instalacion();
    let raiz = &rutas.dir_caja;
    if es_ruta_sistema_protegida(raiz) {
        return Err("Operación rechazada: la ruta de caja apunta a una carpeta protegida.".to_string());
    }
    if !raiz.is_dir() {
        println!("[Agente-PC] La carpeta de caja ({}) ya está vacía.", raiz.display());
        return Ok(());
    }

    if let Some(proc_name) = filtro_proc.map(str::trim).filter(|s| !s.is_empty()) {
        if proc_name.contains("..") || proc_name.contains('\\\\') || proc_name.contains('/') || proc_name.contains(':') {
            return Err("Nombre de subcarpeta de caja inválido.".to_string());
        }
        let objetivo = raiz.join(proc_name);
        if objetivo.is_dir() {
            fs::remove_dir_all(&objetivo)
                .map_err(|e| format!("No se pudo limpiar '{}': {e}", objetivo.display()))?;
            println!("[Agente-PC] Subcarpeta de caja eliminada: {}", objetivo.display());
        } else {
            println!("[Agente-PC] No existe subcarpeta '{}' en {}.", proc_name, raiz.display());
        }
        return Ok(());
    }

    let mut eliminadas = 0usize;
    for entry in fs::read_dir(raiz).map_err(|e| format!("Error leyendo caja: {e}"))?.flatten() {
        let p = entry.path();
        if p.is_dir() {
            fs::remove_dir_all(&p)
                .map_err(|e| format!("No se pudo limpiar '{}': {e}", p.display()))?;
            eliminadas += 1;
        } else if p.is_file() {
            let _ = fs::remove_file(&p);
        }
    }
    println!(
        "[Agente-PC] Caja limpiada correctamente en {} ({eliminadas} entorno(s) removidos).",
        raiz.display()
    );
    Ok(())
}

fn configurar_modo_caja_exe(ruta_exe: &str, activar: bool) -> Result<(), String> {
    let limpia = ruta_exe.trim().trim_matches('"');
    if limpia.is_empty() {
        return Err("Indica la ruta del ejecutable o instalador.".to_string());
    }
    if es_ruta_sistema_protegida(Path::new(limpia)) || es_proceso_excluido_caja(limpia) {
        return Err(format!(
            "Excluido por seguridad: '{limpia}' es un proceso crítico de Windows o antitrampa kernel incompatible."
        ));
    }
    let mut ajustes = cargar_ajustes_programa(limpia).unwrap_or_else(AjustesProgramaWin7::default);
    ajustes.habilitado = true;
    ajustes.modo_caja = activar;
    if activar {
        ajustes.reportar_win10 = true;
    }
    guardar_ajustes_programa(limpia, ajustes)?;
    println!(
        "[Agente-PC] ModoCaja={} guardado para '{}'.",
        if activar { 1 } else { 0 },
        limpia
    );
    Ok(())
}

fn abrir_carpeta_caja() -> Result<(), String> {
    let rutas = resolver_rutas_instalacion();
    let raiz = &rutas.dir_caja;
    if es_ruta_sistema_protegida(raiz) {
        return Err("Operación rechazada: la ruta de caja apunta a una carpeta protegida.".to_string());
    }
    if !raiz.is_dir() {
        fs::create_dir_all(raiz)
            .map_err(|e| format!("No se pudo preparar la carpeta de caja '{}': {e}", raiz.display()))?;
    }
    std::process::Command::new("explorer.exe")
        .arg(raiz)
        .spawn()
        .map_err(|e| format!("No se pudo abrir el Explorador en '{}': {e}", raiz.display()))?;
    println!("[Agente-PC] Carpeta de caja abierta en el Explorador: {}", raiz.display());
    Ok(())
}

unsafe fn escribir_registro_activacion(dll_path: &str) -> Result<(), String> {
    if !es_administrador() {
        return Err(
            "Se requieren privilegios de Administrador para modificar HKLM\\\\...\\\\AppInit_DLLs."
                .to_string(),
        );
    }
    if es_ruta_sistema_protegida(Path::new(dll_path)) {
        return Err(
            "Por estabilidad de Windows 7, no instales la DLL dentro de C:\\\\Windows\\\\."
                .to_string(),
        );
    }
    if dll_path.contains(' ') {
        return Err(
            "AppInit_DLLs no admite espacios en la ruta. Usa una ruta sin espacios (p. ej. C:\\\\ProgramData\\\\Win7Bridge\\\\win7_bridge.dll)."
                .to_string(),
        );
    }
    if !Path::new(dll_path).exists() {
        return Err(format!(
            "No se encontró la DLL en '{dll_path}'. Ejecuta primero instalar_win7_bridge.bat."
        ));
    }

    let rutas = resolver_rutas_instalacion();
    let _ = fs::create_dir_all(&rutas.dir_respaldos);
    if let Some(parent) = Path::new(BACKUP_FILE).parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Error creando carpeta: {e}"))?;
    }

    let subkey = to_wide_null(SUBKEY_WINDOWS);
    let mut raw_hkey: HKEY = std::ptr::null_mut();
    let st = RegCreateKeyExW(
        HKEY_LOCAL_MACHINE,
        subkey.as_ptr(),
        0,
        std::ptr::null_mut(),
        REG_OPTION_NON_VOLATILE,
        KEY_READ | KEY_WRITE | ${wow64Flag},
        std::ptr::null_mut(),
        &mut raw_hkey,
        std::ptr::null_mut(),
    );
    if st != ERROR_SUCCESS {
        return Err(format!(
            "No se pudo abrir la clave del registro (código {st}). ¿Ejecutaste como Administrador?"
        ));
    }
    let key = RegKeyGuard(raw_hkey);

    let prev_load = leer_dword(key.0, "LoadAppInit_DLLs").unwrap_or(0);
    let prev_dlls = leer_sz(key.0, "AppInit_DLLs").unwrap_or_default();

    let snapshot = format!(
        "LoadAppInit_DLLs={prev_load}\\nAppInit_DLLs={prev_dlls}\\nDllPath={dll_path}\\n"
    );
    if !Path::new(BACKUP_FILE).exists() {
        fs::write(BACKUP_FILE, &snapshot)
            .map_err(|e| format!("No se pudo guardar el respaldo previo: {e}"))?;
        let copia_seg = rutas.dir_respaldos.join("registry_backup_inicial.txt");
        let _ = fs::write(copia_seg, &snapshot);
    }

    let nueva_lista = if prev_dlls.trim().is_empty() {
        dll_path.to_string()
    } else if prev_dlls
        .split([',', ' '])
        .any(|entry| entry.eq_ignore_ascii_case(dll_path))
    {
        prev_dlls
    } else {
        format!("{prev_dlls},{dll_path}")
    };

    let val_dlls = to_wide_null("AppInit_DLLs");
    let data_dll = to_wide_null(&nueva_lista);
    let st_dll = RegSetValueExW(
        key.0,
        val_dlls.as_ptr(),
        0,
        REG_SZ,
        data_dll.as_ptr() as *const u8,
        (data_dll.len() * std::mem::size_of::<u16>()) as u32,
    );
    if st_dll != ERROR_SUCCESS {
        return Err(format!("Error escribiendo AppInit_DLLs (código {st_dll})."));
    }

    let val_load = to_wide_null("LoadAppInit_DLLs");
    let flag: u32 = 1;
    let st_load = RegSetValueExW(
        key.0,
        val_load.as_ptr(),
        0,
        REG_DWORD,
        &flag as *const u32 as *const u8,
        std::mem::size_of::<u32>() as u32,
    );
    if st_load != ERROR_SUCCESS {
        return Err(format!("Error escribiendo LoadAppInit_DLLs (código {st_load})."));
    }

    Ok(())
}

unsafe fn restaurar_registro() -> Result<(), String> {
    if !es_administrador() {
        return Err("Se requieren privilegios de Administrador para restaurar el Registro.".to_string());
    }

    let subkey = to_wide_null(SUBKEY_WINDOWS);
    let mut raw_hkey: HKEY = std::ptr::null_mut();
    let st = RegOpenKeyExW(
        HKEY_LOCAL_MACHINE,
        subkey.as_ptr(),
        0,
        KEY_WRITE | ${wow64Flag},
        &mut raw_hkey,
    );
    if st != ERROR_SUCCESS {
        return Err(format!("No se pudo abrir la clave para restaurar (código {st})."));
    }
    let key = RegKeyGuard(raw_hkey);

    let mut prev_load: u32 = 0;
    let mut prev_dlls = String::new();
    if let Ok(raw) = fs::read_to_string(BACKUP_FILE) {
        for line in raw.lines() {
            if let Some(v) = line.strip_prefix("LoadAppInit_DLLs=") {
                prev_load = v.trim().parse::<u32>().unwrap_or(0);
            } else if let Some(v) = line.strip_prefix("AppInit_DLLs=") {
                prev_dlls = v.to_string();
            }
        }
    }

    let val_dlls = to_wide_null("AppInit_DLLs");
    let data_dll = to_wide_null(&prev_dlls);
    let st_dll = RegSetValueExW(
        key.0,
        val_dlls.as_ptr(),
        0,
        REG_SZ,
        data_dll.as_ptr() as *const u8,
        (data_dll.len() * std::mem::size_of::<u16>()) as u32,
    );
    if st_dll != ERROR_SUCCESS {
        return Err(format!("Error restaurando AppInit_DLLs (código {st_dll})."));
    }

    let val_load = to_wide_null("LoadAppInit_DLLs");
    let st_load = RegSetValueExW(
        key.0,
        val_load.as_ptr(),
        0,
        REG_DWORD,
        &prev_load as *const u32 as *const u8,
        std::mem::size_of::<u32>() as u32,
    );
    if st_load != ERROR_SUCCESS {
        return Err(format!("Error restaurando LoadAppInit_DLLs (código {st_load})."));
    }

    let _ = fs::remove_file(BACKUP_FILE);
    Ok(())
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let cmd = args.get(1).map(|s| s.as_str()).unwrap_or("diagnostico");

    if !matches!(
        cmd,
        "restaurar"
            | "restaurar-fuentes"
            | "revertir-visual"
            | "revertir-fuentes"
            | "pausar"
            | "estado-visual"
            | "visual"
    ) {
        let _ = asegurar_fuentes_primera_vez();
    }

    let res: Result<(), String> = match cmd {
        "diagnostico" => {
            mostrar_diagnostico_pc();
            Ok(())
        }
        "base-lista" | "listo" | "preparacion" => {
            imprimir_reporte_base_lista();
            Ok(())
        }
        "vista-virtual" | "vista" => {
            let crear_prueba = args.iter().any(|a| a == "--crear-prueba");
            mostrar_estado_vista_virtual(crear_prueba)
        }
        "drivers" | "controladores" => {
            if let Some(pos) = args.iter().position(|a| a == "--abrir") {
                let herramienta = args.get(pos + 1).map(|s| s.as_str()).ok_or_else(|| {
                    "Uso: win7_agente_local drivers --abrir <devmgmt|msinfo|dxdiag|restaurar-sistema|catalogo|wu>"
                        .to_string()
                })?;
                let msg = abrir_herramienta_oficial_drivers(herramienta)?;
                println!("[Agente-PC] {msg}");
            } else {
                imprimir_reporte_drivers();
            }
            Ok(())
        }
        "respaldo-drivers" => {
            let msg = exportar_respaldo_drivers()?;
            println!("[Agente-PC] {msg}");
            Ok(())
        }
        "preparar" => {
            let notas = preparar_carpetas_instalacion_seguras()?;
            for linea in notas {
                println!("[Agente-PC] {linea}");
            }
            Ok(())
        }
        "autoconfig" | "auto" => {
            let forzar = args.iter().any(|a| a == "--forzar" || a == "-f");
            let resultados = ejecutar_autoconfiguracion_pc(forzar);
            if resultados.is_empty() {
                println!("[Agente-PC] No se detectaron ejecutables conocidos en las rutas estándar.");
            } else {
                for r in &resultados {
                    println!("[{}] {} -> {}", r.programa_detectado, r.ruta_exe, r.estado);
                }
                println!("[Agente-PC] Total procesado: {} ejecutables.", resultados.len());
            }
            Ok(())
        }
        "listar" => {
            let perfiles = listar_programas_configurados();
            if perfiles.is_empty() {
                println!("[Agente-PC] No hay perfiles por programa guardados aún en HKCU.");
            } else {
                for (ruta, cfg) in perfiles {
                    println!(
                        "{} -> habilitado={}, win10={}, fuerte={}, sin_hijos={}",
                        ruta,
                        cfg.habilitado,
                        cfg.reportar_win10,
                        cfg.reporte_fuerte,
                        cfg.desactivar_hijos
                    );
                }
            }
            Ok(())
        }
        "revisar-oculto" => {
            let ruta = args
                .get(2)
                .map(|s| s.as_str())
                .ok_or_else(|| "Uso: win7_agente_local revisar-oculto <ruta_carpeta> [--mostrar]".to_string())?;
            let quitar = args.iter().any(|a| a == "--mostrar");
            let msg = normalizar_carpeta_programa_usuario(Path::new(ruta), quitar)?;
            println!("[Agente-PC] {msg}");
            Ok(())
        }
        "activar" => {
            let dll = args
                .get(2)
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .unwrap_or(DEFAULT_DLL);
            println!("[SEGURIDAD] Se guardará respaldo previo de AppInit_DLLs en {BACKUP_FILE} antes de aplicar cambios.");
            let _ = fs::remove_file(BYPASS_FLAG);
            unsafe { escribir_registro_activacion(dll) }.map(|_| {
                println!("[Agente-PC] Activado en registro con DLL: {dll}");
                println!("[SEGURIDAD] Para pausar al instante usa 'pausar'; para revertir el Registro usa 'restaurar'.");
            })
        }
        "pausar" => {
            if let Some(parent) = Path::new(BYPASS_FLAG).parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("No se pudo crear la carpeta del bypass: {e}"))?;
            }
            fs::write(BYPASS_FLAG, "1")
                .map_err(|e| format!("No se pudo activar bypass: {e}"))?;
            let rutas = resolver_rutas_instalacion();
            for extra_flag in [
                rutas.dir_programa.join("disable.flag"),
                Path::new(r"C:\\Program Files\\Win7Bridge\\disable.flag").to_path_buf(),
            ] {
                if let Some(parent) = extra_flag.parent() {
                    let _ = fs::create_dir_all(parent);
                }
                let _ = fs::write(&extra_flag, "1");
            }
            println!("[Agente-PC] Modo seguro/bypass activado ({BYPASS_FLAG}).");
            Ok(())
        }
        "reanudar" => {
            if Path::new(BYPASS_FLAG).exists() {
                fs::remove_file(BYPASS_FLAG)
                    .map_err(|e| format!("No se pudo retirar disable.flag: {e}"))?;
            }
            let rutas = resolver_rutas_instalacion();
            for extra_flag in [
                rutas.dir_programa.join("disable.flag"),
                Path::new(r"C:\\Program Files\\Win7Bridge\\disable.flag").to_path_buf(),
            ] {
                if extra_flag.exists() {
                    let _ = fs::remove_file(&extra_flag);
                }
            }
            println!("[Agente-PC] Parches reanudados (disable.flag retirado).");
            Ok(())
        }
        "restaurar" => {
            let _ = fs::remove_file(BYPASS_FLAG);
            unsafe { restaurar_registro() }
                .map(|_| println!("[Agente-PC] Registro restaurado al estado previo."))
        }
        "perfil-hw" | "hardware" => {
            mostrar_perfil_hardware_actual();
            Ok(())
        }
        "optimizar" | "optimizar-auto" => ejecutar_optimizacion_maxima_auto(),
        "escanear-amenazas" | "auditar-amenazas" | "amenazas" => {
            ejecutar_escaner_y_limpieza_amenazas()
        }
        "cuarentena" => {
            let ruta = args
                .get(2)
                .map(|s| s.as_str())
                .ok_or_else(|| "Uso: win7_agente_local cuarentena <ruta_archivo>".to_string())?;
            let msg = aislar_en_cuarentena(Path::new(ruta))?;
            println!("[Agente-PC] {msg}");
            Ok(())
        }
        "ignorar" => {
            let ruta = args
                .get(2)
                .map(|s| s.as_str())
                .ok_or_else(|| "Uso: win7_agente_local ignorar <ruta_archivo>".to_string())?;
            let msg = ignorar_hallazgo(ruta)?;
            println!("[Agente-PC] {msg}");
            Ok(())
        }
        "caja" | "caja-estado" => inspeccionar_caja_aislamiento(),
        "abrir-caja" | "caja-abrir" => abrir_carpeta_caja(),
        "caja-activar" => {
            let ruta = args
                .get(2)
                .map(|s| s.as_str())
                .ok_or_else(|| "Uso: win7_agente_local caja-activar <ruta_instalador_exe>".to_string())?;
            configurar_modo_caja_exe(ruta, true)
        }
        "caja-desactivar" => {
            let ruta = args
                .get(2)
                .map(|s| s.as_str())
                .ok_or_else(|| "Uso: win7_agente_local caja-desactivar <ruta_instalador_exe>".to_string())?;
            configurar_modo_caja_exe(ruta, false)
        }
        "limpiar-caja" | "caja-limpiar" => {
            limpiar_caja_aislamiento(args.get(2).map(|s| s.as_str()))
        }
        "perfiles-json" | "sincronizar" => {
            let doc = leer_documento_perfiles_json();
            println!(
                "[Agente-PC] Archivo compartido: {} ({} programa(s), actualizado={})",
                ruta_perfiles_json_activa().display(),
                doc.programas.len(),
                doc.actualizado_en_unix
            );
            for p in &doc.programas {
                println!(
                    "  {} -> activo={}, simular_version={}, modo_caja={}, heredar_hijos={}",
                    p.clave_normalizada, p.activo, p.simular_version, p.modo_caja, p.heredar_hijos
                );
            }
            Ok(())
        }
        "restaurar-optimizacion" => restaurar_sistema_original(),
        "instalar-fuentes" | "instalar-emojis" => {
            instalar_soporte_emojis_y_simbolos(false).map(|_| ())
        }
        "auto-instalar-fuentes" => asegurar_fuentes_primera_vez().map(|_| ()),
        "restaurar-fuentes" | "revertir-fuentes" => restaurar_respaldo_fontlink(),
        "reparar-visual" | "reparar-fuentes" | "fuentes" => ejecutar_reparacion_visual_completa(),
        "revertir-visual" => {
            restaurar_respaldo_fontlink().or_else(|_| revertir_enlaces_fuentes())
        }
        "estado-visual" | "visual" => {
            mostrar_estado_visual();
            Ok(())
        }
        "chromium-sin-gpu" | "lanzar-chromium-sin-gpu" => {
            lanzar_chromium_sin_gpu(args.get(2).map(|s| s.as_str()))
        }
        "reparar-chrome-gpu" | "desactivar-chrome-gpu" => {
            let cerrar = args.iter().any(|a| a.eq_ignore_ascii_case("--cerrar-chrome"));
            let politica = args
                .iter()
                .any(|a| a.eq_ignore_ascii_case("--via-politica") || a.eq_ignore_ascii_case("--politica-hkcu"));
            reparar_chrome_gpu(cerrar, politica).map(|_| ())
        }
        "revertir-chrome-gpu" | "restaurar-chrome-gpu" => {
            let cerrar = args.iter().any(|a| a.eq_ignore_ascii_case("--cerrar-chrome"));
            revertir_chrome_gpu(cerrar).map(|_| ())
        }
        _ => {
            println!("Uso: win7_agente_local [diagnostico|base-lista|vista-virtual [--crear-prueba]|perfiles-json|caja|abrir-caja|caja-activar <exe>|caja-desactivar <exe>|limpiar-caja [proc]|drivers [--abrir <herramienta>]|respaldo-drivers|perfil-hw|optimizar|instalar-fuentes|auto-instalar-fuentes|restaurar-fuentes|reparar-visual|revertir-visual|estado-visual|chromium-sin-gpu [chrome|msedge|brave]|reparar-chrome-gpu [--cerrar-chrome] [--via-politica]|revertir-chrome-gpu [--cerrar-chrome]|escanear-amenazas|cuarentena <ruta>|ignorar <ruta>|restaurar-optimizacion|preparar|autoconfig [--forzar]|listar|revisar-oculto <ruta> [--mostrar]|activar [ruta_dll]|pausar|reanudar|restaurar]");
            Ok(())
        }
    };

    if let Err(e) = res {
        eprintln!("[Agente-PC] Error: {e}");
        std::process::exit(1);
    }
}
`;
}

export function generateAppSettingsRs(): string {
  return `use std::env;
use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::ptr::null_mut;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use windows_sys::Win32::Foundation::ERROR_SUCCESS;
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_DWORD, REG_OPTION_NON_VOLATILE, REG_SZ,
    RegCloseKey, RegCreateKeyExW, RegDeleteTreeW, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW,
    RegSetValueExW,
};

const APPS_BASE_SUBKEY: &str = r"Software\\Win7Bridge\\Apps";
const PERFILES_JSON_PRIMARIA: &str = r"C:\\Program Files\\Win7Bridge\\config\\perfiles.json";
const PERFILES_JSON_FALLBACK: &str = r"C:\\ProgramData\\Win7Bridge\\config\\perfiles.json";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AjustesProgramaWin7 {
    pub habilitado: bool,
    pub reportar_win10: bool,
    pub reporte_fuerte: bool,
    pub desactivar_hijos: bool,
    pub modo_caja: bool,
}

impl Default for AjustesProgramaWin7 {
    fn default() -> Self {
        Self {
            habilitado: true,
            reportar_win10: true,
            reporte_fuerte: false,
            desactivar_hijos: false,
            modo_caja: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PerfilProgramaJson {
    pub clave_normalizada: String,
    pub ruta_original: String,
    pub activo: bool,
    pub simular_version: bool,
    pub modo_caja: bool,
    pub heredar_hijos: bool,
    pub reporte_fuerte: bool,
    pub actualizado_en_unix: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DocumentoPerfilesJson {
    pub version: u32,
    pub actualizado_en_unix: u64,
    pub programas: Vec<PerfilProgramaJson>,
}

impl Default for DocumentoPerfilesJson {
    fn default() -> Self {
        Self {
            version: 1,
            actualizado_en_unix: timestamp_unix_actual(),
            programas: Vec::new(),
        }
    }
}

pub fn timestamp_unix_actual() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn normalizar_ruta_exe_json(ruta_exe: &str) -> String {
    let limpia = ruta_exe.trim().trim_matches('"').replace('/', "\\\\");
    limpia
        .strip_prefix(r"\\\\?\\")
        .unwrap_or(&limpia)
        .trim()
        .to_lowercase()
}

pub fn es_ruta_segura_para_json(ruta_normalizada: &str) -> bool {
    if ruta_normalizada.is_empty() {
        return false;
    }
    if ruta_normalizada == r"c:\\windows"
        || ruta_normalizada.starts_with(r"c:\\windows\\")
        || ruta_normalizada.contains(r"\\windows\\system32\\")
        || ruta_normalizada.contains(r"\\windows\\syswow64\\")
    {
        return false;
    }
    let nombre = Path::new(ruta_normalizada)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    !matches!(
        nombre,
        "ntoskrnl.exe"
            | "ntkrnlpa.exe"
            | "hal.dll"
            | "winload.exe"
            | "winload.efi"
            | "csrss.exe"
            | "winlogon.exe"
            | "lsass.exe"
            | "services.exe"
            | "smss.exe"
            | "dwm.exe"
            | "explorer.exe"
            | "svchost.exe"
            | "wininit.exe"
    ) && !nombre.ends_with(".sys")
}

pub fn rutas_perfiles_json_candidatas() -> Vec<PathBuf> {
    let mut rutas = Vec::new();
    rutas.push(PathBuf::from(PERFILES_JSON_PRIMARIA));
    if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
        let p = PathBuf::from(pw64)
            .join("Win7Bridge")
            .join("config")
            .join("perfiles.json");
        if !rutas.contains(&p) {
            rutas.push(p);
        }
    }
    if let Some(pd) = env::var_os("ProgramData") {
        let p = PathBuf::from(pd)
            .join("Win7Bridge")
            .join("config")
            .join("perfiles.json");
        if !rutas.contains(&p) {
            rutas.push(p);
        }
    }
    let fb = PathBuf::from(PERFILES_JSON_FALLBACK);
    if !rutas.contains(&fb) {
        rutas.push(fb);
    }
    rutas
}

pub fn ruta_perfiles_json_activa() -> PathBuf {
    for r in rutas_perfiles_json_candidatas() {
        if r.is_file() {
            return r;
        }
    }
    PathBuf::from(PERFILES_JSON_PRIMARIA)
}

fn json_escapar(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for ch in s.chars() {
        match ch {
            '"' => out.push_str(r#"\\""#),
            '\\\\' => out.push_str(r"\\\\"),
            '\\n' => out.push_str(r"\\n"),
            '\\r' => out.push_str(r"\\r"),
            '\\t' => out.push_str(r"\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!(r"\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

fn saltar_espacios(bytes: &[u8], mut i: usize) -> usize {
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    i
}

fn parsear_cadena_json(bytes: &[u8], i: usize) -> Option<(String, usize)> {
    if i >= bytes.len() || bytes[i] != b'"' {
        return None;
    }
    let mut idx = i + 1;
    let mut out = String::new();
    while idx < bytes.len() {
        let b = bytes[idx];
        if b == b'"' {
            return Some((out, idx + 1));
        }
        if b == b'\\\\' {
            idx += 1;
            let esc = *bytes.get(idx)?;
            match esc {
                b'"' => out.push('"'),
                b'\\\\' => out.push('\\\\'),
                b'/' => out.push('/'),
                b'n' => out.push('\\n'),
                b'r' => out.push('\\r'),
                b't' => out.push('\\t'),
                b'u' => {
                    if idx + 4 >= bytes.len() {
                        return None;
                    }
                    let hex = std::str::from_utf8(&bytes[idx + 1..idx + 5]).ok()?;
                    let code = u16::from_str_radix(hex, 16).ok()?;
                    if let Some(ch) = char::from_u32(code as u32) {
                        out.push(ch);
                    }
                    idx += 4;
                }
                other => out.push(other as char),
            }
            idx += 1;
        } else {
            let s = std::str::from_utf8(&bytes[idx..]).ok()?;
            let ch = s.chars().next()?;
            out.push(ch);
            idx += ch.len_utf8();
        }
    }
    None
}

fn saltar_valor_json(bytes: &[u8], mut i: usize) -> Option<usize> {
    i = saltar_espacios(bytes, i);
    match *bytes.get(i)? {
        b'"' => parsear_cadena_json(bytes, i).map(|(_, n)| n),
        b'{' | b'[' => {
            let mut depth = 0usize;
            let mut idx = i;
            while idx < bytes.len() {
                match bytes[idx] {
                    b'"' => {
                        let (_, next) = parsear_cadena_json(bytes, idx)?;
                        idx = next;
                        continue;
                    }
                    b'{' | b'[' => depth += 1,
                    b'}' | b']' => {
                        depth = depth.saturating_sub(1);
                        if depth == 0 {
                            return Some(idx + 1);
                        }
                    }
                    _ => {}
                }
                idx += 1;
            }
            None
        }
        _ => {
            let mut idx = i;
            while idx < bytes.len()
                && !matches!(bytes[idx], b',' | b'}' | b']' | b' ' | b'\\n' | b'\\r' | b'\\t')
            {
                idx += 1;
            }
            Some(idx)
        }
    }
}

fn parsear_bool_json(bytes: &[u8], mut i: usize) -> Option<(bool, usize)> {
    i = saltar_espacios(bytes, i);
    if bytes.get(i..i + 4) == Some(b"true") {
        Some((true, i + 4))
    } else if bytes.get(i..i + 5) == Some(b"false") {
        Some((false, i + 5))
    } else {
        None
    }
}

fn parsear_u64_json(bytes: &[u8], mut i: usize) -> Option<(u64, usize)> {
    i = saltar_espacios(bytes, i);
    let inicio = i;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == inicio {
        return None;
    }
    let s = std::str::from_utf8(&bytes[inicio..i]).ok()?;
    Some((s.parse::<u64>().ok()?, i))
}

fn parsear_objeto_perfil(
    bytes: &[u8],
    mut i: usize,
    clave: &str,
) -> Option<(PerfilProgramaJson, usize)> {
    i = saltar_espacios(bytes, i);
    if bytes.get(i) != Some(&b'{') {
        return None;
    }
    i += 1;
    let mut perfil = PerfilProgramaJson {
        clave_normalizada: normalizar_ruta_exe_json(clave),
        ruta_original: clave.to_string(),
        activo: true,
        simular_version: true,
        modo_caja: false,
        heredar_hijos: true,
        reporte_fuerte: false,
        actualizado_en_unix: 0,
    };
    loop {
        i = saltar_espacios(bytes, i);
        if *bytes.get(i)? == b'}' {
            return Some((perfil, i + 1));
        }
        let (campo, nk) = parsear_cadena_json(bytes, i)?;
        i = saltar_espacios(bytes, nk);
        if *bytes.get(i)? != b':' {
            return None;
        }
        i = saltar_espacios(bytes, i + 1);
        match campo.as_str() {
            "ruta_original" => {
                let (v, n) = parsear_cadena_json(bytes, i)?;
                if !v.trim().is_empty() {
                    perfil.ruta_original = v;
                }
                i = n;
            }
            "activo" => {
                let (v, n) = parsear_bool_json(bytes, i)?;
                perfil.activo = v;
                i = n;
            }
            "simular_version" => {
                let (v, n) = parsear_bool_json(bytes, i)?;
                perfil.simular_version = v;
                i = n;
            }
            "modo_caja" => {
                let (v, n) = parsear_bool_json(bytes, i)?;
                perfil.modo_caja = v;
                i = n;
            }
            "heredar_hijos" => {
                let (v, n) = parsear_bool_json(bytes, i)?;
                perfil.heredar_hijos = v;
                i = n;
            }
            "reporte_fuerte" => {
                let (v, n) = parsear_bool_json(bytes, i)?;
                perfil.reporte_fuerte = v;
                i = n;
            }
            "actualizado_en_unix" => {
                let (v, n) = parsear_u64_json(bytes, i)?;
                perfil.actualizado_en_unix = v;
                i = n;
            }
            _ => i = saltar_valor_json(bytes, i)?,
        }
        i = saltar_espacios(bytes, i);
        if bytes.get(i) == Some(&b',') {
            i += 1;
        } else if bytes.get(i) == Some(&b'}') {
            return Some((perfil, i + 1));
        } else {
            return None;
        }
    }
}

fn parsear_mapa_programas(bytes: &[u8], mut i: usize) -> Option<(Vec<PerfilProgramaJson>, usize)> {
    i = saltar_espacios(bytes, i);
    if bytes.get(i) != Some(&b'{') {
        return None;
    }
    i += 1;
    let mut lista = Vec::new();
    loop {
        i = saltar_espacios(bytes, i);
        if *bytes.get(i)? == b'}' {
            return Some((lista, i + 1));
        }
        let (clave, nk) = parsear_cadena_json(bytes, i)?;
        i = saltar_espacios(bytes, nk);
        if *bytes.get(i)? != b':' {
            return None;
        }
        i = saltar_espacios(bytes, i + 1);
        let (perfil, nv) = parsear_objeto_perfil(bytes, i, &clave)?;
        if es_ruta_segura_para_json(&perfil.clave_normalizada) {
            if let Some(pos) = lista
                .iter()
                .position(|p: &PerfilProgramaJson| p.clave_normalizada == perfil.clave_normalizada)
            {
                lista[pos] = perfil;
            } else {
                lista.push(perfil);
            }
        }
        i = saltar_espacios(bytes, nv);
        if bytes.get(i) == Some(&b',') {
            i += 1;
        } else if bytes.get(i) == Some(&b'}') {
            return Some((lista, i + 1));
        } else {
            return None;
        }
    }
}

pub fn parsear_documento_perfiles_json(texto: &str) -> Option<DocumentoPerfilesJson> {
    let bytes = texto.trim().as_bytes();
    if bytes.is_empty() {
        return None;
    }
    let mut i = saltar_espacios(bytes, 0);
    if bytes.get(i) != Some(&b'{') {
        return None;
    }
    i += 1;
    let mut doc = DocumentoPerfilesJson::default();
    loop {
        i = saltar_espacios(bytes, i);
        if *bytes.get(i)? == b'}' {
            return Some(doc);
        }
        let (campo, nk) = parsear_cadena_json(bytes, i)?;
        i = saltar_espacios(bytes, nk);
        if *bytes.get(i)? != b':' {
            return None;
        }
        i = saltar_espacios(bytes, i + 1);
        match campo.as_str() {
            "version" => {
                let (v, n) = parsear_u64_json(bytes, i)?;
                doc.version = v as u32;
                i = n;
            }
            "actualizado_en_unix" => {
                let (v, n) = parsear_u64_json(bytes, i)?;
                doc.actualizado_en_unix = v;
                i = n;
            }
            "programas" => {
                let (progs, n) = parsear_mapa_programas(bytes, i)?;
                doc.programas = progs;
                i = n;
            }
            _ => i = saltar_valor_json(bytes, i)?,
        }
        i = saltar_espacios(bytes, i);
        if bytes.get(i) == Some(&b',') {
            i += 1;
        } else if bytes.get(i) == Some(&b'}') {
            return Some(doc);
        } else {
            return None;
        }
    }
}

pub fn serializar_documento_perfiles_json(doc: &DocumentoPerfilesJson) -> String {
    let mut programas = doc.programas.clone();
    programas.sort_by(|a, b| a.clave_normalizada.cmp(&b.clave_normalizada));
    let mut out = String::with_capacity(512 + programas.len() * 240);
    out.push_str("{\\n");
    out.push_str(&format!("  \\"version\\": {},\\n", doc.version.max(1)));
    out.push_str(&format!(
        "  \\"actualizado_en_unix\\": {},\\n",
        doc.actualizado_en_unix
    ));
    out.push_str("  \\"programas\\": {\\n");
    for (idx, p) in programas.iter().enumerate() {
        let coma = if idx + 1 < programas.len() { "," } else { "" };
        out.push_str(&format!("    \\"{}\\": {{\\n", json_escapar(&p.clave_normalizada)));
        out.push_str(&format!("      \\"ruta_original\\": \\"{}\\",\\n", json_escapar(&p.ruta_original)));
        out.push_str(&format!("      \\"activo\\": {},\\n", p.activo));
        out.push_str(&format!("      \\"simular_version\\": {},\\n", p.simular_version));
        out.push_str(&format!("      \\"modo_caja\\": {},\\n", p.modo_caja));
        out.push_str(&format!("      \\"heredar_hijos\\": {},\\n", p.heredar_hijos));
        out.push_str(&format!("      \\"reporte_fuerte\\": {},\\n", p.reporte_fuerte));
        out.push_str(&format!("      \\"actualizado_en_unix\\": {}\\n", p.actualizado_en_unix));
        out.push_str(&format!("    }}{coma}\\n"));
    }
    out.push_str("  }\\n}\\n");
    out
}

pub fn leer_documento_perfiles_json() -> DocumentoPerfilesJson {
    for ruta in rutas_perfiles_json_candidatas() {
        if ruta.is_file() {
            if let Ok(texto) = fs::read_to_string(&ruta) {
                if let Some(doc) = parsear_documento_perfiles_json(&texto) {
                    return doc;
                }
            }
        }
    }
    DocumentoPerfilesJson::default()
}

pub fn buscar_perfil_en_json(ruta_exe: &str) -> Option<PerfilProgramaJson> {
    let clave = normalizar_ruta_exe_json(ruta_exe);
    if clave.is_empty() {
        return None;
    }
    leer_documento_perfiles_json()
        .programas
        .into_iter()
        .find(|p| p.clave_normalizada == clave)
}

fn escribir_atomico_json(destino: &Path, contenido: &str) -> Result<(), std::io::Error> {
    let parent = destino
        .parent()
        .ok_or_else(|| std::io::Error::new(ErrorKind::InvalidInput, "ruta sin carpeta"))?;
    fs::create_dir_all(parent)?;
    let tmp = parent.join(format!("perfiles.json.tmp.{}.{}", std::process::id(), timestamp_unix_actual()));
    {
        let mut f = OpenOptions::new().create(true).write(true).truncate(true).open(&tmp)?;
        f.write_all(contenido.as_bytes())?;
        f.flush()?;
        let _ = f.sync_all();
    }
    let mut ultimo_err = None;
    for intento in 0..4 {
        match fs::rename(&tmp, destino) {
            Ok(()) => return Ok(()),
            Err(e) => {
                ultimo_err = Some(e);
                if intento < 3 {
                    thread::sleep(Duration::from_millis(12));
                }
            }
        }
    }
    let _ = fs::remove_file(&tmp);
    Err(ultimo_err.unwrap_or_else(|| std::io::Error::new(ErrorKind::Other, "fallo rename")))
}

pub fn escribir_documento_perfiles_json(doc: &DocumentoPerfilesJson) -> Result<PathBuf, String> {
    let payload = serializar_documento_perfiles_json(doc);
    let mut ultimo = String::from("sin rutas");
    for destino in rutas_perfiles_json_candidatas() {
        match escribir_atomico_json(&destino, &payload) {
            Ok(()) => return Ok(destino),
            Err(e) => ultimo = format!("{}: {e}", destino.display()),
        }
    }
    Err(format!("No se pudo guardar perfiles.json ({ultimo})"))
}

pub fn guardar_perfil_en_json(
    ruta_exe: &str,
    ajustes: AjustesProgramaWin7,
) -> Result<PathBuf, String> {
    let clave = normalizar_ruta_exe_json(ruta_exe);
    if !es_ruta_segura_para_json(&clave) {
        return Err("Ruta excluida por seguridad de Windows 7 / kernel.".to_string());
    }
    let ahora = timestamp_unix_actual();
    let mut doc = leer_documento_perfiles_json();
    doc.version = 1;
    doc.actualizado_en_unix = ahora;
    let nuevo = PerfilProgramaJson {
        clave_normalizada: clave.clone(),
        ruta_original: ruta_exe.trim().trim_matches('"').to_string(),
        activo: ajustes.habilitado,
        simular_version: ajustes.reportar_win10,
        modo_caja: ajustes.modo_caja,
        heredar_hijos: !ajustes.desactivar_hijos,
        reporte_fuerte: ajustes.reporte_fuerte,
        actualizado_en_unix: ahora,
    };
    if let Some(pos) = doc.programas.iter().position(|p| p.clave_normalizada == clave) {
        doc.programas[pos] = nuevo;
    } else {
        doc.programas.push(nuevo);
    }
    escribir_documento_perfiles_json(&doc)
}

pub fn eliminar_perfil_de_json(ruta_exe: &str) -> Result<(), String> {
    let clave = normalizar_ruta_exe_json(ruta_exe);
    let mut doc = leer_documento_perfiles_json();
    let antes = doc.programas.len();
    doc.programas.retain(|p| p.clave_normalizada != clave);
    if doc.programas.len() != antes {
        doc.actualizado_en_unix = timestamp_unix_actual();
        let _ = escribir_documento_perfiles_json(&doc)?;
    }
    Ok(())
}

struct AppRegGuard(HKEY);

impl Drop for AppRegGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

pub fn clave_registro_programa(ruta_exe: &str) -> String {
    let normalizada = normalizar_ruta_exe_json(ruta_exe);
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for b in normalizada.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }

    let sanitizada: String = normalizada
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();

    let prefijo: String = sanitizada.chars().take(120).collect();
    format!("{APPS_BASE_SUBKEY}\\\\{prefijo}_{hash:016x}")
}

fn clave_corta_archivo(ruta_exe: &str) -> String {
    let sub = clave_registro_programa(ruta_exe);
    sub.rsplit('\\\\').next().unwrap_or("perfil_app").to_string()
}

fn directorios_perfiles_candidatos() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    dirs.push(PathBuf::from(r"C:\\Program Files\\Win7Bridge\\perfiles"));
    if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
        dirs.push(PathBuf::from(pw64).join("Win7Bridge").join("perfiles"));
    }
    if let Some(pd) = env::var_os("ProgramData") {
        dirs.push(PathBuf::from(pd).join("Win7Bridge").join("perfiles"));
    }
    dirs.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge\\perfiles"));
    if let Some(local) = env::var_os("LOCALAPPDATA") {
        dirs.push(PathBuf::from(local).join("Win7Bridge").join("perfiles"));
    }
    dirs
}

fn guardar_respaldo_archivo_perfil(ruta_exe: &str, ajustes: AjustesProgramaWin7) {
    let id = clave_corta_archivo(ruta_exe);
    let contenido = format!(
        "[Win7BridgePerfil]\\r\\nRutaExe={}\\r\\nHabilitado={}\\r\\nReportarWin10={}\\r\\nReporteFuerte={}\\r\\nDesactivarHijos={}\\r\\nHeredarHijos={}\\r\\nModoCaja={}\\r\\n",
        ruta_exe,
        u8::from(ajustes.habilitado),
        u8::from(ajustes.reportar_win10),
        u8::from(ajustes.reporte_fuerte),
        u8::from(ajustes.desactivar_hijos),
        u8::from(!ajustes.desactivar_hijos),
        u8::from(ajustes.modo_caja),
    );

    for dir in directorios_perfiles_candidatos() {
        if fs::create_dir_all(&dir).is_ok() {
            let archivo = dir.join(format!("{id}.ini"));
            if fs::write(&archivo, &contenido).is_ok() {
                break;
            }
        }
    }
}

fn eliminar_respaldo_archivo_perfil(ruta_exe: &str) {
    let id = clave_corta_archivo(ruta_exe);
    for dir in directorios_perfiles_candidatos() {
        let archivo = dir.join(format!("{id}.ini"));
        if archivo.is_file() {
            let _ = fs::remove_file(archivo);
        }
    }
}

unsafe fn leer_dword_app(hkey: HKEY, nombre: &str) -> Option<u32> {
    let wname = to_wide_null(nombre);
    let mut valor: u32 = 0;
    let mut tipo: u32 = 0;
    let mut tam: u32 = std::mem::size_of::<u32>() as u32;

    let st = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        &mut valor as *mut u32 as *mut u8,
        &mut tam,
    );

    if st == ERROR_SUCCESS && tipo == REG_DWORD {
        Some(valor)
    } else {
        None
    }
}

unsafe fn leer_sz_app(hkey: HKEY, nombre: &str) -> Option<String> {
    let wname = to_wide_null(nombre);
    let mut tipo: u32 = 0;
    let mut tam: u32 = 0;

    let st = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        null_mut(),
        &mut tam,
    );

    if st != ERROR_SUCCESS || tipo != REG_SZ || tam < 2 {
        return None;
    }

    let mut buf = vec![0u16; (tam as usize) / 2];
    let st2 = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        buf.as_mut_ptr() as *mut u8,
        &mut tam,
    );

    if st2 == ERROR_SUCCESS {
        let sin_nulo: Vec<u16> = buf.into_iter().take_while(|&c| c != 0).collect();
        Some(String::from_utf16_lossy(&sin_nulo))
    } else {
        None
    }
}

unsafe fn escribir_dword_app(hkey: HKEY, nombre: &str, valor: u32) -> Result<(), String> {
    let wname = to_wide_null(nombre);
    let st = RegSetValueExW(
        hkey,
        wname.as_ptr(),
        0,
        REG_DWORD,
        &valor as *const u32 as *const u8,
        std::mem::size_of::<u32>() as u32,
    );
    if st == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("Error escribiendo '{nombre}' en registro (código {st})."))
    }
}

pub fn guardar_ajustes_programa(
    ruta_exe: &str,
    ajustes: AjustesProgramaWin7,
) -> Result<(), String> {
    let json_res = guardar_perfil_en_json(ruta_exe, ajustes);

    let subkey = clave_registro_programa(ruta_exe);
    let wsub = to_wide_null(&subkey);

    unsafe {
        let mut raw_hkey: HKEY = null_mut();
        let st = RegCreateKeyExW(
            HKEY_CURRENT_USER,
            wsub.as_ptr(),
            0,
            null_mut(),
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            null_mut(),
            &mut raw_hkey,
            null_mut(),
        );
        if st != ERROR_SUCCESS {
            return Err(format!("No se pudo crear la clave de ajustes (código {st})."));
        }
        let key = AppRegGuard(raw_hkey);

        let wname_ruta = to_wide_null("RutaExe");
        let wval_ruta = to_wide_null(ruta_exe);
        let st_ruta = RegSetValueExW(
            key.0,
            wname_ruta.as_ptr(),
            0,
            REG_SZ,
            wval_ruta.as_ptr() as *const u8,
            (wval_ruta.len() * std::mem::size_of::<u16>()) as u32,
        );
        if st_ruta != ERROR_SUCCESS {
            return Err(format!("Error guardando RutaExe (código {st_ruta})."));
        }

        escribir_dword_app(key.0, "Habilitado", u32::from(ajustes.habilitado))?;
        escribir_dword_app(key.0, "ReportarWin10", u32::from(ajustes.reportar_win10))?;
        escribir_dword_app(key.0, "ReporteFuerte", u32::from(ajustes.reporte_fuerte))?;
        escribir_dword_app(key.0, "DesactivarHijos", u32::from(ajustes.desactivar_hijos))?;
        escribir_dword_app(key.0, "ModoCaja", u32::from(ajustes.modo_caja))?;
    }

    guardar_respaldo_archivo_perfil(ruta_exe, ajustes);
    json_res.map(|_| ())
}

pub fn cargar_ajustes_programa(ruta_exe: &str) -> Option<AjustesProgramaWin7> {
    if let Some(perfil) = buscar_perfil_en_json(ruta_exe) {
        return Some(AjustesProgramaWin7 {
            habilitado: perfil.activo,
            reportar_win10: perfil.simular_version,
            reporte_fuerte: perfil.reporte_fuerte,
            desactivar_hijos: !perfil.heredar_hijos,
            modo_caja: perfil.modo_caja,
        });
    }

    let subkey = clave_registro_programa(ruta_exe);
    let wsub = to_wide_null(&subkey);

    unsafe {
        let mut raw_hkey: HKEY = null_mut();
        let st = RegOpenKeyExW(HKEY_CURRENT_USER, wsub.as_ptr(), 0, KEY_READ, &mut raw_hkey);
        if st != ERROR_SUCCESS {
            return None;
        }
        let key = AppRegGuard(raw_hkey);

        Some(AjustesProgramaWin7 {
            habilitado: leer_dword_app(key.0, "Habilitado").unwrap_or(1) != 0,
            reportar_win10: leer_dword_app(key.0, "ReportarWin10").unwrap_or(1) != 0,
            reporte_fuerte: leer_dword_app(key.0, "ReporteFuerte").unwrap_or(0) != 0,
            desactivar_hijos: leer_dword_app(key.0, "DesactivarHijos").unwrap_or(0) != 0,
            modo_caja: leer_dword_app(key.0, "ModoCaja").unwrap_or(0) != 0,
        })
    }
}

pub fn eliminar_ajustes_programa(ruta_exe: &str) -> Result<(), String> {
    let _ = eliminar_perfil_de_json(ruta_exe);
    let subkey = clave_registro_programa(ruta_exe);
    let wsub = to_wide_null(&subkey);
    let st = unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, wsub.as_ptr()) };
    eliminar_respaldo_archivo_perfil(ruta_exe);
    if st == ERROR_SUCCESS || st == 2 {
        Ok(())
    } else {
        Err(format!("No se pudo eliminar la configuración guardada (código {st})."))
    }
}

pub fn listar_programas_configurados() -> Vec<(String, AjustesProgramaWin7)> {
    let mut salida: Vec<(String, AjustesProgramaWin7)> = Vec::new();
    let doc = leer_documento_perfiles_json();
    for p in doc.programas {
        salida.push((
            p.clave_normalizada,
            AjustesProgramaWin7 {
                habilitado: p.activo,
                reportar_win10: p.simular_version,
                reporte_fuerte: p.reporte_fuerte,
                desactivar_hijos: !p.heredar_hijos,
                modo_caja: p.modo_caja,
            },
        ));
    }

    let wbase = to_wide_null(APPS_BASE_SUBKEY);
    unsafe {
        let mut base_hkey: HKEY = null_mut();
        if RegOpenKeyExW(HKEY_CURRENT_USER, wbase.as_ptr(), 0, KEY_READ, &mut base_hkey) == ERROR_SUCCESS {
            let base = AppRegGuard(base_hkey);
            let mut idx: u32 = 0;
            loop {
                let mut nombre_buf = [0u16; 260];
                let mut nombre_len: u32 = nombre_buf.len() as u32;
                let st = RegEnumKeyExW(
                    base.0,
                    idx,
                    nombre_buf.as_mut_ptr(),
                    &mut nombre_len,
                    std::ptr::null(),
                    null_mut(),
                    null_mut(),
                    null_mut(),
                );
                if st != ERROR_SUCCESS {
                    break;
                }
                idx += 1;

                let subnombre = String::from_utf16_lossy(&nombre_buf[..nombre_len as usize]);
                let wsub = to_wide_null(&subnombre);
                let mut app_hkey: HKEY = null_mut();
                if RegOpenKeyExW(base.0, wsub.as_ptr(), 0, KEY_READ, &mut app_hkey) == ERROR_SUCCESS {
                    let app_guard = AppRegGuard(app_hkey);
                    let ruta = leer_sz_app(app_guard.0, "RutaExe").unwrap_or(subnombre);
                    let clave = normalizar_ruta_exe_json(&ruta);
                    if !salida.iter().any(|(k, _)| normalizar_ruta_exe_json(k) == clave) {
                        let ajustes = AjustesProgramaWin7 {
                            habilitado: leer_dword_app(app_guard.0, "Habilitado").unwrap_or(1) != 0,
                            reportar_win10: leer_dword_app(app_guard.0, "ReportarWin10").unwrap_or(1) != 0,
                            reporte_fuerte: leer_dword_app(app_guard.0, "ReporteFuerte").unwrap_or(0) != 0,
                            desactivar_hijos: leer_dword_app(app_guard.0, "DesactivarHijos").unwrap_or(0) != 0,
                            modo_caja: leer_dword_app(app_guard.0, "ModoCaja").unwrap_or(0) != 0,
                        };
                        salida.push((clave, ajustes));
                    }
                }
            }
        }
    }

    salida
}
`;
}

export function generateAutoConfigRs(): string {
  return `use crate::app_settings::{
    cargar_ajustes_programa, guardar_ajustes_programa, AjustesProgramaWin7,
};
use crate::install_env::{
    es_reparse_o_sistema, es_ruta_sistema_protegida, rutas_escaneo_programas,
};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone)]
pub struct ResultadoEscaneo {
    pub ruta_exe: String,
    pub programa_detectado: &'static str,
    pub estado: String,
}

struct FirmaPrograma {
    nombre_grupo: &'static str,
    ejecutables_objetivo: &'static [&'static str],
    viable: bool,
    ajustes: AjustesProgramaWin7,
}

const FIRMAS_CONOCIDAS: &[FirmaPrograma] = &[
    FirmaPrograma {
        nombre_grupo: "Python moderno",
        ejecutables_objetivo: &["python.exe", "pythonw.exe", "py.exe"],
        viable: true,
        ajustes: AjustesProgramaWin7 {
            habilitado: true,
            reportar_win10: true,
            reporte_fuerte: false,
            desactivar_hijos: false,
            modo_caja: false,
        },
    },
    FirmaPrograma {
        nombre_grupo: "Java / OpenJDK",
        ejecutables_objetivo: &["java.exe", "javaw.exe"],
        viable: true,
        ajustes: AjustesProgramaWin7 {
            habilitado: true,
            reportar_win10: true,
            reporte_fuerte: false,
            desactivar_hijos: false,
            modo_caja: false,
        },
    },
    FirmaPrograma {
        nombre_grupo: "Node.js",
        ejecutables_objetivo: &["node.exe"],
        viable: true,
        ajustes: AjustesProgramaWin7 {
            habilitado: true,
            reportar_win10: true,
            reporte_fuerte: false,
            desactivar_hijos: false,
            modo_caja: false,
        },
    },
    FirmaPrograma {
        nombre_grupo: "Google Chrome / Chromium / Edge",
        ejecutables_objetivo: &["chrome.exe", "chromium.exe", "msedge.exe"],
        viable: true,
        ajustes: AjustesProgramaWin7 {
            habilitado: true,
            reportar_win10: true,
            reporte_fuerte: true,
            desactivar_hijos: false,
            modo_caja: false,
        },
    },
    FirmaPrograma {
        nombre_grupo: "Cliente de Steam",
        ejecutables_objetivo: &["steam.exe", "steamwebhelper.exe"],
        viable: true,
        ajustes: AjustesProgramaWin7 {
            habilitado: true,
            reportar_win10: true,
            reporte_fuerte: true,
            desactivar_hijos: false,
            modo_caja: false,
        },
    },
    FirmaPrograma {
        nombre_grupo: "Git / VS Code",
        ejecutables_objetivo: &["git.exe", "code.exe"],
        viable: true,
        ajustes: AjustesProgramaWin7 {
            habilitado: true,
            reportar_win10: true,
            reporte_fuerte: false,
            desactivar_hijos: false,
            modo_caja: false,
        },
    },
    FirmaPrograma {
        nombre_grupo: "Instaladores compatibles (Modo Caja)",
        ejecutables_objetivo: &["setup.exe", "installer.exe", "install.exe"],
        viable: true,
        ajustes: AjustesProgramaWin7 {
            habilitado: true,
            reportar_win10: true,
            reporte_fuerte: true,
            desactivar_hijos: false,
            modo_caja: true,
        },
    },
    FirmaPrograma {
        nombre_grupo: "League of Legends (Riot Vanguard)",
        ejecutables_objetivo: &["leagueclient.exe", "league of legends.exe", "vgtray.exe"],
        viable: false,
        ajustes: AjustesProgramaWin7 {
            habilitado: false,
            reportar_win10: false,
            reporte_fuerte: false,
            desactivar_hijos: true,
            modo_caja: false,
        },
    },
];

fn escanear_directorio_acotado(
    dir: &Path,
    profundidad_restante: usize,
    forzar: bool,
    resultados: &mut Vec<ResultadoEscaneo>,
) {
    if profundidad_restante == 0 || !dir.is_dir() {
        return;
    }

    let Ok(entradas) = fs::read_dir(dir) else {
        return;
    };

    for entrada in entradas.flatten() {
        let ruta = entrada.path();
        if ruta.is_dir() {
            // Evitar carpetas protegidas de Windows y uniones NTFS (junctions)
            if es_ruta_sistema_protegida(&ruta) || es_reparse_o_sistema(&ruta) {
                continue;
            }
            escanear_directorio_acotado(&ruta, profundidad_restante - 1, forzar, resultados);
        } else if let Some(nombre_archivo) = ruta.file_name().and_then(|n| n.to_str()) {
            let nombre_lower = nombre_archivo.to_lowercase();
            for firma in FIRMAS_CONOCIDAS {
                if firma.ejecutables_objetivo.contains(&nombre_lower.as_str()) {
                    let ruta_str = ruta.to_string_lossy().to_string();
                    if !firma.viable {
                        let _ = guardar_ajustes_programa(&ruta_str, firma.ajustes);
                        resultados.push(ResultadoEscaneo {
                            ruta_exe: ruta_str,
                            programa_detectado: firma.nombre_grupo,
                            estado: "Omitido (antitrampa de kernel incompatible)".to_string(),
                        });
                    } else if !forzar && cargar_ajustes_programa(&ruta_str).is_some() {
                        resultados.push(ResultadoEscaneo {
                            ruta_exe: ruta_str,
                            programa_detectado: firma.nombre_grupo,
                            estado: "Conservado (ajuste manual previo en HKCU)".to_string(),
                        });
                    } else {
                        match guardar_ajustes_programa(&ruta_str, firma.ajustes) {
                            Ok(()) => resultados.push(ResultadoEscaneo {
                                ruta_exe: ruta_str,
                                programa_detectado: firma.nombre_grupo,
                                estado: "Autoconfigurado en el registro".to_string(),
                            }),
                            Err(e) => resultados.push(ResultadoEscaneo {
                                ruta_exe: ruta_str,
                                programa_detectado: firma.nombre_grupo,
                                estado: format!("Error al guardar: {e}"),
                            }),
                        }
                    }
                }
            }
        }
    }
}

pub fn ejecutar_autoconfiguracion_pc(forzar: bool) -> Vec<ResultadoEscaneo> {
    let mut resultados = Vec::new();
    for raiz in rutas_escaneo_programas() {
        // Profundidad acotada a 4 niveles para cubrir Program Files, ProgramData y AppData sin recorrer todo el disco
        escanear_directorio_acotado(&raiz, 4, forzar, &mut resultados);
    }
    resultados
}
`;
}

export function generateDriversDiagRs(): string {
  return `use crate::install_env::resolver_rutas_instalacion;
use std::fs;
use std::mem::{size_of, zeroed};
use std::path::Path;
use std::process::Command;
use std::ptr::{null, null_mut};
use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
    CM_Get_DevNode_Status, CM_PROB_FAILED_INSTALL, CR_SUCCESS, DIGCF_ALLCLASSES, DIGCF_PRESENT,
    DN_HAS_PROBLEM, HDEVINFO, SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInfo,
    SetupDiGetClassDevsW, SetupDiGetDeviceRegistryPropertyW, SPDRP_CLASS, SPDRP_DEVICEDESC,
    SPDRP_DRIVER, SPDRP_FRIENDLYNAME, SPDRP_HARDWAREID, SPDRP_MFG, SP_DEVINFO_DATA,
};
use windows_sys::Win32::Foundation::{
    ERROR_INSUFFICIENT_BUFFER, ERROR_SUCCESS, GetLastError, INVALID_HANDLE_VALUE,
};
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_LOCAL_MACHINE, KEY_READ, REG_SZ, RegCloseKey, RegOpenKeyExW, RegQueryValueExW,
};

const CONTROL_CLASS_BASE: &str = r"SYSTEM\\CurrentControlSet\\Control\\Class\\";
const MICROSOFT_UPDATE_CATALOG: &str = "https://www.catalog.update.microsoft.com/";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EstadoDriverDispositivo {
    Correcto,
    SinControlador,
    ConError,
    DesactualizadoOGen,
}

#[derive(Debug, Clone)]
pub struct DispositivoDriverInfo {
    pub nombre: String,
    pub clase: String,
    pub fabricante: String,
    pub hardware_id: String,
    pub driver_version: String,
    pub driver_date: String,
    pub provider_name: String,
    pub codigo_problema: u32,
    pub estado: EstadoDriverDispositivo,
    pub detalle_es: String,
    pub sugerencia_oficial_es: String,
}

#[derive(Debug, Clone)]
pub struct ResumenDriversWin7 {
    pub total_dispositivos: usize,
    pub correctos: usize,
    pub sin_controlador: usize,
    pub con_error: usize,
    pub desactualizados_o_genericos: usize,
    pub tiene_error_firma_sha2: bool,
    pub hallazgos: Vec<DispositivoDriverInfo>,
}

struct DriverRegGuard(HKEY);

impl Drop for DriverRegGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

unsafe fn leer_propiedad_dispositivo(
    dev_info: HDEVINFO,
    dev_data: &SP_DEVINFO_DATA,
    prop: u32,
) -> Option<String> {
    let mut reg_type: u32 = 0;
    let mut required_size: u32 = 0;

    let ok1 = SetupDiGetDeviceRegistryPropertyW(
        dev_info,
        dev_data,
        prop,
        &mut reg_type,
        null_mut(),
        0,
        &mut required_size,
    );

    if ok1 == 0 {
        let err = GetLastError();
        if err != ERROR_INSUFFICIENT_BUFFER && required_size == 0 {
            return None;
        }
    }
    if required_size < 2 {
        return None;
    }

    let mut buf = vec![0u8; required_size as usize];
    let ok2 = SetupDiGetDeviceRegistryPropertyW(
        dev_info,
        dev_data,
        prop,
        &mut reg_type,
        buf.as_mut_ptr(),
        required_size,
        &mut required_size,
    );

    if ok2 == 0 {
        return None;
    }

    let wide = std::slice::from_raw_parts(buf.as_ptr() as *const u16, buf.len() / 2);
    let len = wide.iter().position(|&c| c == 0).unwrap_or(wide.len());
    let texto = String::from_utf16_lossy(&wide[..len]).trim().to_string();
    if texto.is_empty() {
        None
    } else {
        Some(texto)
    }
}

unsafe fn leer_sz_reg(hkey: HKEY, nombre: &str) -> Option<String> {
    let wname = to_wide_null(nombre);
    let mut tipo: u32 = 0;
    let mut tam: u32 = 0;
    let st = RegQueryValueExW(hkey, wname.as_ptr(), null_mut(), &mut tipo, null_mut(), &mut tam);
    if st != ERROR_SUCCESS || tipo != REG_SZ || tam < 2 {
        return None;
    }
    let mut buf = vec![0u16; (tam as usize) / 2];
    let st2 = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        buf.as_mut_ptr() as *mut u8,
        &mut tam,
    );
    if st2 != ERROR_SUCCESS {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let val = String::from_utf16_lossy(&buf[..len]).trim().to_string();
    if val.is_empty() {
        None
    } else {
        Some(val)
    }
}

unsafe fn leer_metadatos_driver_clase(driver_subkey: &str) -> (String, String, String) {
    if driver_subkey.trim().is_empty() {
        return (String::new(), String::new(), String::new());
    }
    let ruta = format!("{CONTROL_CLASS_BASE}{driver_subkey}");
    let wruta = to_wide_null(&ruta);
    let mut raw_hkey: HKEY = null_mut();
    let st = RegOpenKeyExW(HKEY_LOCAL_MACHINE, wruta.as_ptr(), 0, KEY_READ, &mut raw_hkey);
    if st != ERROR_SUCCESS {
        return (String::new(), String::new(), String::new());
    }
    let guard = DriverRegGuard(raw_hkey);
    let ver = leer_sz_reg(guard.0, "DriverVersion").unwrap_or_default();
    let date = leer_sz_reg(guard.0, "DriverDate").unwrap_or_default();
    let prov = leer_sz_reg(guard.0, "ProviderName").unwrap_or_default();
    (ver, date, prov)
}

fn extraer_anio_fecha_driver(fecha: &str) -> Option<u32> {
    // Windows almacena DriverDate como MM-DD-YYYY o YYYY-MM-DD
    for parte in fecha.split(['-', '/']) {
        if parte.len() == 4 {
            if let Ok(anio) = parte.parse::<u32>() {
                if (1995..=2035).contains(&anio) {
                    return Some(anio);
                }
            }
        }
    }
    None
}

pub fn describir_codigo_problema_win7(codigo: u32) -> &'static str {
    match codigo {
        1 => "Código 1: Dispositivo no configurado correctamente.",
        10 => "Código 10: El dispositivo no puede iniciar (controlador o firmware incompatible).",
        12 => "Código 12: Conflicto de recursos libres (IRQ/E-S).",
        14 => "Código 14: Requiere reiniciar Windows 7 para completar la instalación.",
        18 => "Código 18: Vuelva a instalar los controladores de este dispositivo.",
        19 => "Código 19: Error en el Registro de configuración de hardware.",
        22 => "Código 22: Dispositivo deshabilitado manualmente.",
        24 => "Código 24: Dispositivo ausente o desconectado.",
        28 => "Código 28: No están instalados los controladores para este dispositivo.",
        31 => "Código 31: El dispositivo no funciona correctamente porque Windows no carga sus controladores.",
        32 | 37 | 39 => "Código 32/37/39: El archivo o servicio del controlador está dañado o ausente.",
        43 => "Código 43: Windows detuvo el dispositivo porque notificó problemas (hardware o driver incompatible).",
        52 => "Código 52: Windows 7 no puede comprobar la firma digital (puede requerir parche SHA-2 KB4474419/KB4490628 o driver firmado WHQL).",
        _ => "Error de dispositivo reportado por el Administrador de dispositivos.",
    }
}

pub fn sugerir_ruta_oficial_driver(hardware_id: &str, clase: &str, nombre: &str) -> String {
    let hw = hardware_id.to_ascii_uppercase();
    let cl = clase.to_ascii_lowercase();
    let nm = nombre.to_ascii_lowercase();

    if hw.contains("VEN_8086") {
        return format!(
            "Intel oficial (Chipset/GPU HD/Red para Windows 7 x64): https://www.intel.com/content/www/us/en/support/ o busca el ID '{}' en {}",
            hardware_id, MICROSOFT_UPDATE_CATALOG
        );
    }
    if hw.contains("VEN_10DE") {
        return format!(
            "NVIDIA oficial (rama R470/Legacy Windows 7 64-bit WHQL): https://www.nvidia.com/Download/index.aspx — Nota: GPUs RTX 40/50 o posteriores no tienen soporte oficial en Windows 7. Catálogo: {}",
            MICROSOFT_UPDATE_CATALOG
        );
    }
    if hw.contains("VEN_1002") || hw.contains("VEN_1022") {
        return format!(
            "AMD oficial (Radeon Adrenalin Legacy / Chipset Windows 7 64-bit): https://www.amd.com/en/support — Nota: series RX 7000+ no tienen driver oficial para Win7. Catálogo: {}",
            MICROSOFT_UPDATE_CATALOG
        );
    }
    if hw.contains("VEN_10EC") {
        return format!(
            "Realtek oficial (Audio HD / Red PCIe Win7 x64) en el sitio del fabricante de tu placa base o busca '{}' en {}",
            hardware_id, MICROSOFT_UPDATE_CATALOG
        );
    }
    if hw.contains("VEN_14E4") || hw.contains("VEN_168C") {
        return format!(
            "Controlador oficial Wi-Fi/Red (Broadcom/Qualcomm Atheros) desde la web de soporte de tu equipo o {}",
            MICROSOFT_UPDATE_CATALOG
        );
    }
    if cl == "usb" || nm.contains("xhci") || nm.contains("usb 3") {
        return format!(
            "Controladora USB 3.0 xHCI: usa el driver oficial Windows 7 x64 del fabricante de tu placa/chipset (Intel/AMD/ASMedia/Renesas) o busca '{}' en {}.",
            hardware_id, MICROSOFT_UPDATE_CATALOG
        );
    }
    if cl == "scsiadapter" || nm.contains("nvme") {
        return format!(
            "Almacenamiento/NVMe en Win7 x64: requiere actualización oficial Microsoft KB2990941 + KB3087873 o driver oficial Win7 x64 del fabricante de tu SSD; busca en {}.",
            MICROSOFT_UPDATE_CATALOG
        );
    }

    format!(
        "Consulta el portal oficial del fabricante de tu equipo/placa para Windows 7 64-bit o busca '{}' en {}. No instales paquetes de terceros ni drivers de Windows 10/11.",
        if hardware_id.is_empty() { nombre } else { hardware_id },
        MICROSOFT_UPDATE_CATALOG
    )
}

pub fn ejecutar_diagnostico_drivers() -> ResumenDriversWin7 {
    let mut hallazgos = Vec::new();
    let mut total_dispositivos = 0usize;
    let mut correctos = 0usize;
    let mut sin_controlador = 0usize;
    let mut con_error = 0usize;
    let mut desactualizados_o_genericos = 0usize;
    let mut tiene_error_firma_sha2 = false;

    unsafe {
        let dev_info = SetupDiGetClassDevsW(
            null(),
            null(),
            null_mut(),
            DIGCF_PRESENT | DIGCF_ALLCLASSES,
        );
        if dev_info == INVALID_HANDLE_VALUE as HDEVINFO {
            return ResumenDriversWin7 {
                total_dispositivos: 0,
                correctos: 0,
                sin_controlador: 0,
                con_error: 0,
                desactualizados_o_genericos: 0,
                tiene_error_firma_sha2: false,
                hallazgos,
            };
        }

        let mut dev_data: SP_DEVINFO_DATA = zeroed();
        dev_data.cbSize = size_of::<SP_DEVINFO_DATA>() as u32;
        let mut idx: u32 = 0;

        while SetupDiEnumDeviceInfo(dev_info, idx, &mut dev_data) != 0 {
            idx += 1;
            total_dispositivos += 1;

            let nombre = leer_propiedad_dispositivo(dev_info, &dev_data, SPDRP_FRIENDLYNAME)
                .or_else(|| leer_propiedad_dispositivo(dev_info, &dev_data, SPDRP_DEVICEDESC))
                .unwrap_or_else(|| "Dispositivo PnP desconocido".to_string());
            let clase = leer_propiedad_dispositivo(dev_info, &dev_data, SPDRP_CLASS)
                .unwrap_or_else(|| "SinClase".to_string());
            let fabricante = leer_propiedad_dispositivo(dev_info, &dev_data, SPDRP_MFG)
                .unwrap_or_else(|| "Fabricante no especificado".to_string());
            let hardware_id = leer_propiedad_dispositivo(dev_info, &dev_data, SPDRP_HARDWAREID)
                .unwrap_or_default();
            let driver_subkey = leer_propiedad_dispositivo(dev_info, &dev_data, SPDRP_DRIVER)
                .unwrap_or_default();

            let (driver_version, driver_date, provider_name) =
                leer_metadatos_driver_clase(&driver_subkey);

            let mut dev_status: u32 = 0;
            let mut problem_code: u32 = 0;
            let cr = CM_Get_DevNode_Status(
                &mut dev_status,
                &mut problem_code,
                dev_data.DevInst,
                0,
            );
            let tiene_problema = cr == CR_SUCCESS && (dev_status & DN_HAS_PROBLEM) != 0;

            let clase_lc = clase.to_ascii_lowercase();
            let nombre_lc = nombre.to_ascii_lowercase();
            let hw_lc = hardware_id.to_ascii_lowercase();
            let prov_lc = provider_name.to_ascii_lowercase();
            let anio = extraer_anio_fecha_driver(&driver_date);

            let es_sin_driver = (tiene_problema
                && (problem_code == CM_PROB_FAILED_INSTALL || problem_code == 28))
                || (driver_subkey.is_empty()
                    && (hw_lc.starts_with("pci\\\\")
                        || hw_lc.starts_with("usb\\\\")
                        || clase_lc == "unknown"));

            let es_vga_generico = clase_lc == "display"
                && (nombre_lc.contains("vga")
                    || nombre_lc.contains("basic display")
                    || nombre_lc.contains("adaptador de pantalla")
                    || (prov_lc.contains("microsoft") && anio.unwrap_or(2006) <= 2009));

            let es_clase_critica_antigua = matches!(
                clase_lc.as_str(),
                "display" | "net" | "media" | "usb" | "scsiadapter" | "hdc" | "bluetooth"
            ) && anio.map(|y| y < 2014).unwrap_or(false)
                && !hw_lc.starts_with("root\\\\");

            if es_sin_driver {
                sin_controlador += 1;
                hallazgos.push(DispositivoDriverInfo {
                    sugerencia_oficial_es: sugerir_ruta_oficial_driver(&hardware_id, &clase, &nombre),
                    nombre,
                    clase,
                    fabricante,
                    hardware_id,
                    driver_version,
                    driver_date,
                    provider_name,
                    codigo_problema: problem_code,
                    estado: EstadoDriverDispositivo::SinControlador,
                    detalle_es: "Sin controlador instalado para Windows 7 x64 (Código 28 o dispositivo PCI/USB sin INF asignado).".to_string(),
                });
            } else if tiene_problema && problem_code != 22 {
                con_error += 1;
                if problem_code == 52 {
                    tiene_error_firma_sha2 = true;
                }
                hallazgos.push(DispositivoDriverInfo {
                    sugerencia_oficial_es: sugerir_ruta_oficial_driver(&hardware_id, &clase, &nombre),
                    nombre,
                    clase,
                    fabricante,
                    hardware_id,
                    driver_version,
                    driver_date,
                    provider_name,
                    codigo_problema: problem_code,
                    estado: EstadoDriverDispositivo::ConError,
                    detalle_es: describir_codigo_problema_win7(problem_code).to_string(),
                });
            } else if es_vga_generico || es_clase_critica_antigua {
                desactualizados_o_genericos += 1;
                let detalle = if es_vga_generico {
                    "Usa adaptador gráfico VGA estándar/genérico de Windows 7 sin aceleración WDDM del fabricante; navegadores y apps modernas requerirán respaldo por software o driver oficial de GPU."
                        .to_string()
                } else {
                    format!(
                        "Controlador de clase '{clase}' con fecha antigua ({}) o proveedor genérico; verifica si existe versión oficial más reciente para Windows 7 x64.",
                        if driver_date.is_empty() { "sin fecha" } else { &driver_date }
                    )
                };
                hallazgos.push(DispositivoDriverInfo {
                    sugerencia_oficial_es: sugerir_ruta_oficial_driver(&hardware_id, &clase, &nombre),
                    nombre,
                    clase,
                    fabricante,
                    hardware_id,
                    driver_version,
                    driver_date,
                    provider_name,
                    codigo_problema: problem_code,
                    estado: EstadoDriverDispositivo::DesactualizadoOGen,
                    detalle_es: detalle,
                });
            } else {
                correctos += 1;
            }

            dev_data.cbSize = size_of::<SP_DEVINFO_DATA>() as u32;
        }

        SetupDiDestroyDeviceInfoList(dev_info);
    }

    ResumenDriversWin7 {
        total_dispositivos,
        correctos,
        sin_controlador,
        con_error,
        desactualizados_o_genericos,
        tiene_error_firma_sha2,
        hallazgos,
    }
}

pub fn exportar_respaldo_drivers() -> Result<String, String> {
    let rutas = resolver_rutas_instalacion();
    fs::create_dir_all(&rutas.dir_respaldos)
        .map_err(|e| format!("No se pudo crear la carpeta de respaldos: {e}"))?;

    let resumen = ejecutar_diagnostico_drivers();
    let mut salida = String::new();
    salida.push_str("=== Respaldo de inventario de hardware y controladores (Win7 Bridge) ===\\n");
    salida.push_str(&format!(
        "Total PnP: {} | Correctos: {} | Sin driver: {} | Con error: {} | Desactualizados/Genéricos: {}\\n\\n",
        resumen.total_dispositivos,
        resumen.correctos,
        resumen.sin_controlador,
        resumen.con_error,
        resumen.desactualizados_o_genericos
    ));

    for h in &resumen.hallazgos {
        salida.push_str(&format!(
            "- [{}] {} (Clase: {}, ID: {}, Versión: {}, Fecha: {}, Proveedor: {})\\n  Detalle: {}\\n  Ruta oficial: {}\\n\\n",
            match h.estado {
                EstadoDriverDispositivo::SinControlador => "SIN DRIVER",
                EstadoDriverDispositivo::ConError => "ERROR",
                EstadoDriverDispositivo::DesactualizadoOGen => "REVISAR/ANTIGUO",
                EstadoDriverDispositivo::Correcto => "OK",
            },
            h.nombre,
            h.clase,
            h.hardware_id,
            if h.driver_version.is_empty() { "N/D" } else { &h.driver_version },
            if h.driver_date.is_empty() { "N/D" } else { &h.driver_date },
            if h.provider_name.is_empty() { &h.fabricante } else { &h.provider_name },
            h.detalle_es,
            h.sugerencia_oficial_es
        ));
    }

    let archivo_inv = rutas.dir_respaldos.join("drivers_inventario.txt");
    fs::write(&archivo_inv, salida)
        .map_err(|e| format!("Error guardando inventario de drivers: {e}"))?;

    // Respaldo complementario de paquetes OEM firmados mediante pnputil.exe (solo lectura)
    let system_root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\\Windows".to_string());
    let cand_sys32 = Path::new(&system_root).join("System32").join("pnputil.exe");
    let cand_sysnative = Path::new(&system_root).join("Sysnative").join("pnputil.exe");
    let pnputil_bin = if cand_sysnative.exists() {
        cand_sysnative
    } else {
        cand_sys32
    };

    let mut nota_pnp = String::from("pnputil.exe no disponible o sin salida.");
    if pnputil_bin.exists() {
        if let Ok(out) = Command::new(&pnputil_bin).arg("-e").output() {
            if out.status.success() && !out.stdout.is_empty() {
                let archivo_oem = rutas.dir_respaldos.join("pnputil_oem.txt");
                let _ = fs::write(&archivo_oem, &out.stdout);
                nota_pnp = format!("paquetes OEM exportados en {}", archivo_oem.display());
            }
        }
    }

    Ok(format!(
        "Respaldo guardado en {} ({nota_pnp}).",
        archivo_inv.display()
    ))
}

pub fn abrir_herramienta_oficial_drivers(herramienta: &str) -> Result<String, String> {
    println!("[SEGURIDAD] Antes de actualizar o reinstalar un controlador en Windows 7 x64:");
    println!("  1) Crea un Punto de Restauración (win7_agente_local drivers --abrir restaurar-sistema).");
    println!("  2) Exporta tu inventario actual (win7_agente_local respaldo-drivers).");
    println!("  3) Usa únicamente controladores WHQL para Windows 7 64-bit de fuentes oficiales.");

    let h = herramienta.trim().to_ascii_lowercase();
    match h.as_str() {
        "devmgmt" | "administrador" => {
            Command::new("cmd")
                .args(["/C", "start", "", "devmgmt.msc"])
                .spawn()
                .map_err(|e| format!("No se pudo abrir devmgmt.msc: {e}"))?;
            Ok("Administrador de dispositivos (devmgmt.msc) abierto.".to_string())
        }
        "msinfo" | "sistema" => {
            Command::new("msinfo32.exe")
                .spawn()
                .map_err(|e| format!("No se pudo abrir msinfo32.exe: {e}"))?;
            Ok("Información del sistema (msinfo32.exe) abierta.".to_string())
        }
        "dxdiag" => {
            Command::new("dxdiag.exe")
                .spawn()
                .map_err(|e| format!("No se pudo abrir dxdiag.exe: {e}"))?;
            Ok("Herramienta de diagnóstico DirectX (dxdiag.exe) abierta.".to_string())
        }
        "restaurar-sistema" | "rstrui" => {
            Command::new("cmd")
                .args(["/C", "start", "", "rstrui.exe"])
                .spawn()
                .map_err(|e| format!("No se pudo abrir Restaurar sistema (rstrui.exe): {e}"))?;
            Ok("Asistente Restaurar sistema (rstrui.exe) abierto.".to_string())
        }
        "catalogo" | "microsoft" => {
            Command::new("rundll32.exe")
                .args(["url.dll,FileProtocolHandler", MICROSOFT_UPDATE_CATALOG])
                .spawn()
                .map_err(|e| format!("No se pudo abrir el Catálogo de Microsoft Update: {e}"))?;
            Ok(format!("Abierto catálogo oficial: {MICROSOFT_UPDATE_CATALOG}"))
        }
        "wu" | "windows-update" => {
            Command::new("control.exe")
                .args(["/name", "Microsoft.WindowsUpdate"])
                .spawn()
                .map_err(|e| format!("No se pudo abrir Windows Update: {e}"))?;
            Ok("Panel oficial de Windows Update abierto.".to_string())
        }
        _ => Err(
            "Herramienta no reconocida. Opciones seguras: devmgmt | msinfo | dxdiag | restaurar-sistema | catalogo | wu"
                .to_string(),
        ),
    }
}

pub fn imprimir_reporte_drivers() {
    let resumen = ejecutar_diagnostico_drivers();
    println!("==================================================================");
    println!("  DIAGNOSTICO DE HARDWARE Y CONTROLADORES (Windows 7 SP1 x64)");
    println!("==================================================================");
    println!(
        "Dispositivos PnP analizados: {} | Correctos: {} | Sin driver: {} | Con error: {} | Antiguos/Genéricos: {}",
        resumen.total_dispositivos,
        resumen.correctos,
        resumen.sin_controlador,
        resumen.con_error,
        resumen.desactualizados_o_genericos
    );

    if resumen.hallazgos.is_empty() {
        println!("[OK] No se detectaron dispositivos sin controlador, con error PnP ni drivers críticos genéricos.");
    } else {
        for (i, h) in resumen.hallazgos.iter().enumerate() {
            let etiqueta = match h.estado {
                EstadoDriverDispositivo::SinControlador => "SIN DRIVER",
                EstadoDriverDispositivo::ConError => "ERROR PNP",
                EstadoDriverDispositivo::DesactualizadoOGen => "REVISAR/GENÉRICO",
                EstadoDriverDispositivo::Correcto => "OK",
            };
            println!("\\n{}. [{}] {} (Clase: {})", i + 1, etiqueta, h.nombre, h.clase);
            if !h.hardware_id.is_empty() {
                println!("   Hardware ID: {}", h.hardware_id);
            }
            if !h.driver_version.is_empty() || !h.driver_date.is_empty() {
                println!(
                    "   Driver actual: v{} | Fecha: {} | Proveedor: {}",
                    if h.driver_version.is_empty() { "N/D" } else { &h.driver_version },
                    if h.driver_date.is_empty() { "N/D" } else { &h.driver_date },
                    if h.provider_name.is_empty() { &h.fabricante } else { &h.provider_name }
                );
            }
            println!("   Diagnóstico: {}", h.detalle_es);
            println!("   Ruta oficial Win7 x64: {}", h.sugerencia_oficial_es);
        }
    }

    if resumen.tiene_error_firma_sha2 {
        println!("\\n[AVISO SHA-2] Se detectó al menos un dispositivo con Código 52 (firma digital).");
        println!("  En Windows 7 SP1 x64, los drivers modernos firmados con SHA-2 requieren las actualizaciones oficiales KB4474419 y KB4490628.");
    }

    println!("\\n[LIMITES REALES DE HARDWARE Y KERNEL]");
    println!("  - Win7 Bridge opera en modo usuario (DLL shims). No modifica el kernel (ntoskrnl.exe) ni fuerza drivers de Windows 10/11.");
    println!("  - Si un componente moderno (ej. GPU RTX 40/50 o Wi-Fi reciente) no posee controlador oficial Windows 7 x64, no es posible habilitar aceleración nativa por software.");
    println!("\\n[RESPALDO Y HERRAMIENTAS OFICIALES ANTES DE CAMBIOS]");
    println!("  - Exportar inventario actual: win7_agente_local.exe respaldo-drivers");
    println!("  - Crear punto de restauración: win7_agente_local.exe drivers --abrir restaurar-sistema");
    println!("  - Abrir Administrador de dispositivos: win7_agente_local.exe drivers --abrir devmgmt");
    println!("  - Abrir Catálogo oficial Microsoft Update: win7_agente_local.exe drivers --abrir catalogo");
}
`;
}

export function generateSystemReadinessRs(
  manifest: ParsedCargoManifest,
  options: GeneratorOptions
): string {
  const cleanBypass = escapeRustRawString(
    options.bypassFlagPath.trim() || String.raw`C:\ProgramData\Win7Bridge\disable.flag`
  );
  const cleanBackup = escapeRustRawString(
    options.registryBackupPath.trim() || String.raw`C:\ProgramData\Win7Bridge\registry_backup.txt`
  );
  const cleanDll = escapeRustRawString(
    options.dllInstallPath.trim() || String.raw`C:\ProgramData\Win7Bridge\${manifest.packageName}.dll`
  );

  return `use crate::app_settings::listar_programas_configurados;
use crate::drivers_diag::{ejecutar_diagnostico_drivers, EstadoDriverDispositivo};
use crate::install_env::{es_administrador, resolver_rutas_instalacion};
use std::path::Path;
use std::ptr::null_mut;
use windows_sys::Win32::Foundation::ERROR_SUCCESS;
use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CLASSES_ROOT, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY, REG_DWORD, REG_SZ,
    RegCloseKey, RegOpenKeyExW, RegQueryValueExW,
};
use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};

const BYPASS_FLAG: &str = r"${cleanBypass}";
const BACKUP_FILE: &str = r"${cleanBackup}";
const DEFAULT_DLL: &str = r"${cleanDll}";
const CLSID_SHELL_KEY: &str = r"CLSID\\{7B91E410-8A2C-4F55-9D11-3C8E7A201901}\\InprocServer32";
const SUBKEY_WINDOWS: &str = r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Windows";

struct RegGuard(HKEY);

impl Drop for RegGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

unsafe fn leer_sz_hklm(subkey: &str, value_name: &str) -> Option<String> {
    let wsub = to_wide_null(subkey);
    let mut raw: HKEY = null_mut();
    if RegOpenKeyExW(
        HKEY_LOCAL_MACHINE,
        wsub.as_ptr(),
        0,
        KEY_READ | KEY_WOW64_64KEY,
        &mut raw,
    ) != ERROR_SUCCESS
    {
        return None;
    }
    let guard = RegGuard(raw);
    let wval = to_wide_null(value_name);
    let mut tipo: u32 = 0;
    let mut tam: u32 = 0;
    if RegQueryValueExW(guard.0, wval.as_ptr(), null_mut(), &mut tipo, null_mut(), &mut tam)
        != ERROR_SUCCESS
        || tipo != REG_SZ
        || tam < 2
    {
        return None;
    }
    let mut buf = vec![0u16; (tam as usize) / 2];
    if RegQueryValueExW(
        guard.0,
        wval.as_ptr(),
        null_mut(),
        &mut tipo,
        buf.as_mut_ptr() as *mut u8,
        &mut tam,
    ) != ERROR_SUCCESS
    {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let s = String::from_utf16_lossy(&buf[..len]).trim().to_string();
    if s.is_empty() { None } else { Some(s) }
}

unsafe fn leer_dword_hklm(subkey: &str, value_name: &str) -> Option<u32> {
    let wsub = to_wide_null(subkey);
    let mut raw: HKEY = null_mut();
    if RegOpenKeyExW(
        HKEY_LOCAL_MACHINE,
        wsub.as_ptr(),
        0,
        KEY_READ | KEY_WOW64_64KEY,
        &mut raw,
    ) != ERROR_SUCCESS
    {
        return None;
    }
    let guard = RegGuard(raw);
    let wval = to_wide_null(value_name);
    let mut tipo: u32 = 0;
    let mut data: u32 = 0;
    let mut tam: u32 = std::mem::size_of::<u32>() as u32;
    if RegQueryValueExW(
        guard.0,
        wval.as_ptr(),
        null_mut(),
        &mut tipo,
        &mut data as *mut u32 as *mut u8,
        &mut tam,
    ) == ERROR_SUCCESS
        && tipo == REG_DWORD
    {
        Some(data)
    } else {
        None
    }
}

fn es_so_64_bits() -> bool {
    cfg!(target_arch = "x86_64")
        || std::env::var("PROCESSOR_ARCHITECTURE")
            .map(|v| v.eq_ignore_ascii_case("AMD64"))
            .unwrap_or(false)
        || std::env::var_os("PROCESSOR_ARCHITEW6432").is_some()
        || std::env::var_os("ProgramW6432").is_some()
}

fn espacio_libre_gb(ruta: &str) -> Option<f64> {
    let w = to_wide_null(ruta);
    let mut free_avail: u64 = 0;
    let mut total: u64 = 0;
    let mut total_free: u64 = 0;
    unsafe {
        if GetDiskFreeSpaceExW(w.as_ptr(), &mut free_avail, &mut total, &mut total_free) != 0 {
            Some((free_avail as f64) / (1024.0 * 1024.0 * 1024.0))
        } else {
            None
        }
    }
}

fn memoria_ram_mb() -> Option<(u64, u64, u32)> {
    unsafe {
        let mut mem: MEMORYSTATUSEX = std::mem::zeroed();
        mem.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
        if GlobalMemoryStatusEx(&mut mem) != 0 {
            Some((
                mem.ullTotalPhys / (1024 * 1024),
                mem.ullAvailPhys / (1024 * 1024),
                mem.dwMemoryLoad,
            ))
        } else {
            None
        }
    }
}

fn com_shell_registrada() -> bool {
    unsafe {
        let wsub = to_wide_null(CLSID_SHELL_KEY);
        let mut raw: HKEY = null_mut();
        if RegOpenKeyExW(HKEY_CLASSES_ROOT, wsub.as_ptr(), 0, KEY_READ, &mut raw) == ERROR_SUCCESS {
            RegCloseKey(raw);
            true
        } else {
            false
        }
    }
}

pub fn imprimir_reporte_base_lista() {
    let rutas = resolver_rutas_instalacion();
    let es_admin = es_administrador();
    let x64 = es_so_64_bits();
    let sys_root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\\Windows".to_string());
    let sys32 = Path::new(&sys_root).join("System32");
    let sys_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
    let sys_drive_root = format!("{sys_drive}\\\\");

    let (product_name, build_num, csd_ver) = unsafe {
        (
            leer_sz_hklm(r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion", "ProductName")
                .unwrap_or_else(|| "Windows (desconocido)".to_string()),
            leer_sz_hklm(r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion", "CurrentBuildNumber")
                .unwrap_or_else(|| "0".to_string()),
            leer_sz_hklm(r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion", "CSDVersion")
                .unwrap_or_default(),
        )
    };

    let es_sp1_o_superior = build_num.parse::<u32>().unwrap_or(0) >= 7601
        || csd_ver.to_ascii_lowercase().contains("service pack 1");

    let ram = memoria_ram_mb();
    let disco_libre = espacio_libre_gb(&sys_drive_root);

    // Requisitos modernos de Windows 7 SP1 x64 (solo lectura)
    let winhttp_tls = unsafe {
        leer_dword_hklm(
            r"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Internet Settings\\WinHttp",
            "DefaultSecureProtocols",
        )
        .unwrap_or(0)
    };
    let tls12_winhttp_ok = (winhttp_tls & 0x0000_0800) != 0;
    let tls12_schannel_ok = unsafe {
        leer_dword_hklm(
            r"SYSTEM\\CurrentControlSet\\Control\\SecurityProviders\\SCHANNEL\\Protocols\\TLS 1.2\\Client",
            "Enabled",
        )
        .unwrap_or(0)
            == 1
    };
    let ucrt_ok = sys32.join("ucrtbase.dll").exists();
    let d3d11_ok = sys32.join("d3d11.dll").exists() && sys32.join("dxgi.dll").exists();
    let wintrust_ok = sys32.join("wintrust.dll").exists() && sys32.join("crypt32.dll").exists();
    let (vcpp_ok, vcpp_ver) = unsafe {
        let inst = leer_dword_hklm(r"SOFTWARE\\Microsoft\\VisualStudio\\14.0\\VC\\Runtimes\\x64", "Installed")
            .unwrap_or(0)
            == 1;
        let ver = leer_sz_hklm(r"SOFTWARE\\Microsoft\\VisualStudio\\14.0\\VC\\Runtimes\\x64", "Version")
            .unwrap_or_default();
        (inst, ver)
    };

    // Capa Win7 Bridge + respaldos
    let dll_presente = Path::new(DEFAULT_DLL).exists();
    let bypass_activo = Path::new(BYPASS_FLAG).exists();
    let backup_reg_ok = Path::new(BACKUP_FILE).exists()
        || rutas.dir_respaldos.join("registry_backup_inicial.txt").exists();
    let backup_drivers_ok = rutas.dir_respaldos.join("drivers_inventario.txt").exists();
    let com_ok = com_shell_registrada();
    let appinit_val = unsafe { leer_sz_hklm(SUBKEY_WINDOWS, "AppInit_DLLs").unwrap_or_default() };
    let load_appinit = unsafe { leer_dword_hklm(SUBKEY_WINDOWS, "LoadAppInit_DLLs").unwrap_or(0) };
    let capa_activa = load_appinit == 1
        && !appinit_val.trim().is_empty()
        && dll_presente
        && !bypass_activo;
    let perfiles_apps = listar_programas_configurados();

    // Diagnóstico de controladores
    let drivers = ejecutar_diagnostico_drivers();
    let tiene_vga_gen = drivers.hallazgos.iter().any(|h| {
        h.estado == EstadoDriverDispositivo::DesactualizadoOGen
            && h.clase.eq_ignore_ascii_case("display")
    });

    let mut criticos_pendientes: Vec<&str> = Vec::new();
    let mut observaciones: Vec<&str> = Vec::new();

    if !x64 || !es_sp1_o_superior {
        criticos_pendientes.push("Se requiere Windows 7 SP1 (Build 7601) de 64 bits como base estable.");
    }
    if !dll_presente {
        criticos_pendientes.push("Falta win7_bridge.dll en la ruta de destino (ejecuta instalar_win7_bridge.bat).");
    }
    if !backup_reg_ok {
        observaciones.push("Aún no existe respaldo del Registro (se creará al activar o usando win7_agente_local activar).");
    }
    if !backup_drivers_ok {
        observaciones.push("Sin inventario respaldado de drivers (ejecuta: win7_agente_local.exe respaldo-drivers).");
    }
    if !ucrt_ok {
        observaciones.push("Falta Universal C Runtime (ucrtbase.dll / KB2999226), necesario para Python 3.8+, Node y herramientas C++.");
    }
    if !vcpp_ok {
        observaciones.push("Falta Visual C++ Redistributable 2015-2022 x64 (recomendado para runtimes modernos).");
    }
    if !tls12_winhttp_ok || !tls12_schannel_ok {
        observaciones.push("TLS 1.2 no está habilitado completamente en WinHTTP/SCHANNEL (KB3140245) para pip/git/descargas HTTPS.");
    }
    if drivers.sin_controlador > 0 || drivers.con_error > 0 {
        observaciones.push("Hay dispositivos sin controlador o con error PnP (revisa con: win7_agente_local.exe drivers).");
    }
    if tiene_vga_gen {
        observaciones.push("Adaptador gráfico VGA genérico detectado: activa respaldo por software en apps Chromium/Electron.");
    }
    if let Some((total_mb, _, _)) = ram {
        if total_mb < 3500 {
            observaciones.push("RAM menor a 4 GB: evita ejecutar múltiples instancias pesadas de Chromium/Electron a la vez.");
        }
    }
    if let Some(gb) = disco_libre {
        if gb < 8.0 {
            observaciones.push("Espacio libre reducido en disco del sistema (< 8 GB).");
        }
    }

    let veredicto = if !criticos_pendientes.is_empty() {
        "REQUIERE ACCION PREVIA"
    } else if !observaciones.is_empty() || bypass_activo {
        "BASE LISTA CON OBSERVACIONES"
    } else {
        "BASE LISTA"
    };

    println!("==================================================================");
    println!("  REPORTE DE PREPARACION DEL SISTEMA - BASE LISTA (Win7 SP1 x64)");
    println!("==================================================================");
    println!("VEREDICTO GENERAL: [{veredicto}]");
    println!("\\n[1] SISTEMA OPERATIVO Y HARDWARE");
    println!(
        "  - SO: {product_name} {} (Build {build_num}) | Arquitectura: {}",
        if csd_ver.is_empty() { "sin SP" } else { &csd_ver },
        if x64 { "64 bits (x64)" } else { "32 bits (x86)" }
    );
    if let Some((total_mb, avail_mb, load)) = ram {
        println!("  - Memoria RAM: {total_mb} MB totales | {avail_mb} MB disponibles ({load}% en uso)");
    }
    if let Some(gb) = disco_libre {
        println!("  - Disco ({sys_drive}): {gb:.1} GB libres");
    }
    println!(
        "  - Privilegios de sesión actual: {}",
        if es_admin { "Administrador (elevado)" } else { "Usuario estándar" }
    );

    println!("\\n[2] COMPONENTES BASE PARA PROGRAMAS ACTUALES (solo lectura)");
    println!("  - Universal C Runtime (KB2999226 / ucrtbase.dll): {}", if ucrt_ok { "OK" } else { "FALTANTE" });
    println!("  - Visual C++ 2015-2022 x64: {}", if vcpp_ok { format!("OK ({vcpp_ver})") } else { "No detectado" });
    println!("  - TLS 1.2 WinHTTP (KB3140245): {} | SCHANNEL TLS 1.2: {}", if tls12_winhttp_ok { "OK" } else { "Deshabilitado/Pendiente" }, if tls12_schannel_ok { "OK" } else { "Pendiente" });
    println!("  - Direct3D 11 / DXGI (KB2670838): {} | Firma/Confianza base: {}", if d3d11_ok { "OK" } else { "Incompleto" }, if wintrust_ok { "OK" } else { "Revisar" });

    println!("\\n[3] CAPA DE COMPATIBILIDAD Y RESPALDOS");
    println!("  - Carpeta de programa: {}", rutas.dir_programa.display());
    println!("  - Carpeta de respaldos: {}", rutas.dir_respaldos.display());
    println!("  - DLL ({DEFAULT_DLL}): {}", if dll_presente { "Presente" } else { "Faltante" });
    println!(
        "  - Estado AppInit_DLLs: {} | Bypass (disable.flag): {}",
        if capa_activa { "ACTIVO" } else if load_appinit == 1 { "Cargado (verificar pausa/ruta)" } else { "Inactivo" },
        if bypass_activo { "PAUSADO" } else { "Inactivo" }
    );
    println!("  - Extensión COM Propiedades: {}", if com_ok { "Registrada" } else { "No registrada" });
    println!("  - Respaldo de Registro: {} | Respaldo de Drivers: {}", if backup_reg_ok { "Disponible" } else { "Pendiente" }, if backup_drivers_ok { "Disponible" } else { "Pendiente" });
    println!("  - Perfiles por programa guardados en HKCU: {}", perfiles_apps.len());

    println!("\\n[4] RESUMEN DE CONTROLADORES (DRIVERS)");
    println!(
        "  - PnP analizados: {} | Sin controlador: {} | Con error: {} | Antiguos/Genéricos: {}",
        drivers.total_dispositivos,
        drivers.sin_controlador,
        drivers.con_error,
        drivers.desactualizados_o_genericos
    );
    if drivers.tiene_error_firma_sha2 {
        println!("  - Alerta Código 52: aplica actualizaciones oficiales KB4474419 y KB4490628 para firmas SHA-2.");
    }

    println!("\\n[5] PERFILES RECOMENDADOS PARA PROGRAMAS COMPATIBLES EN WIN7 x64");
    println!("  - Viables con Win7 Bridge: Python moderno (3.8+ / builds Win7), OpenJDK 17/21, Git + VS Code (1.70), Node.js y lanzadores como Steam.");
    println!("  - Navegadores/Electron: usar forks compatibles o Chromium con respaldo gráfico por software si el adaptador es VGA genérico.");
    println!("  - No viables (límite del SO): software o juegos con antitrampa de kernel Win10/11 (p. ej. Riot Vanguard).");

    if !criticos_pendientes.is_empty() || !observaciones.is_empty() {
        println!("\\n[ACCIONES RECOMENDADAS]");
        for c in &criticos_pendientes {
            println!("  [CRITICO] {c}");
        }
        for o in &observaciones {
            println!("  [REVISAR] {o}");
        }
    }

    println!("\\n[ADVERTENCIAS DE SEGURIDAD Y PASOS DE RESPALDO / RESTAURACION]");
    println!("  1) Antes de cambiar Registro o drivers: ejecuta 'win7_agente_local.exe respaldo-drivers' y abre 'rstrui.exe' para crear un Punto de Restauración.");
    println!("  2) Pausa inmediata sin desinstalar: 'win7_agente_local.exe pausar' (crea {BYPASS_FLAG}).");
    println!("  3) Revertir AppInit_DLLs al valor original: 'win7_agente_local.exe restaurar' (usa {BACKUP_FILE}).");
    println!("  4) Desinstalación limpia completa: 'instalar_win7_bridge.bat /desinstalar' como Administrador.");
}
`;
}

export function generatePropShellCargoToml(options: GeneratorOptions): string {
  const profileBlock = options.includeSizeProfile
    ? `
[profile.release]
opt-level = "z"
lto = true
codegen-units = 1
panic = "abort"
strip = true
`
    : '';

  return `[package]
name = "win7_prop_shell"
version = "0.1.0"
edition = "2021"

[lib]
crate-type = ["cdylib"]

[dependencies]
windows-sys = { version = "0.59", features = [
    "Win32_Foundation",
    "Win32_System_Com",
    "Win32_System_LibraryLoader",
    "Win32_System_Ole",
    "Win32_System_Registry",
    "Win32_UI_Controls",
    "Win32_UI_Input_KeyboardAndMouse",
    "Win32_UI_Shell",
    "Win32_UI_WindowsAndMessaging",
] }
${profileBlock}`;
}

export function generatePropShellDef(): string {
  return `LIBRARY win7_prop_shell
EXPORTS
    DllGetClassObject     PRIVATE
    DllCanUnloadNow       PRIVATE
    DllRegisterServer     PRIVATE
    DllUnregisterServer   PRIVATE
`;
}

export function generatePropShellBuildRs(): string {
  return `fn main() {
    let target_os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if target_os == "windows" {
        let manifest_dir = std::env::var("CARGO_MANIFEST_DIR").unwrap();
        let def_path = std::path::Path::new(&manifest_dir).join("win7_prop_shell.def");
        println!("cargo:rerun-if-changed={}", def_path.display());
        println!("cargo:rustc-cdylib-link-arg=/DEF:{}", def_path.display());
        println!("cargo:rustc-cdylib-link-arg=/SUBSYSTEM:WINDOWS,6.01");
    }
}
`;
}

export function generatePropShellLibRs(
  manifest: ParsedCargoManifest,
  options: GeneratorOptions
): string {
  const cleanBypass = escapeRustRawString(
    options.bypassFlagPath.trim() || String.raw`C:\ProgramData\Win7Bridge\disable.flag`
  );

  return `#![allow(non_snake_case, non_camel_case_types)]

#[path = "../../src/app_settings.rs"]
mod app_settings;

use app_settings::{
    cargar_ajustes_programa, eliminar_ajustes_programa, guardar_ajustes_programa,
    AjustesProgramaWin7,
};
use core::ffi::c_void;
use core::sync::atomic::{AtomicU32, Ordering};
use std::env;
use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::mem::zeroed;
use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};
use std::time::{SystemTime, UNIX_EPOCH};
use windows_sys::core::{GUID, HRESULT};
use windows_sys::Win32::Foundation::{
    BOOL, ERROR_SUCCESS, FALSE, HANDLE, HINSTANCE, HMODULE, HWND, LPARAM, MAX_PATH, TRUE, WPARAM,
};
use windows_sys::Win32::System::Com::{DVASPECT_CONTENT, FORMATETC, STGMEDIUM, TYMED_HGLOBAL};
use windows_sys::Win32::System::LibraryLoader::{DisableThreadLibraryCalls, GetModuleFileNameW};
use windows_sys::Win32::System::Ole::ReleaseStgMedium;
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CLASSES_ROOT, HKEY_LOCAL_MACHINE, KEY_WRITE, REG_OPTION_NON_VOLATILE, REG_SZ,
    RegCloseKey, RegCreateKeyExW, RegDeleteKeyW, RegDeleteTreeW, RegDeleteValueW, RegOpenKeyExW,
    RegSetValueExW,
};
use windows_sys::Win32::UI::Controls::{
    CreatePropertySheetPageW, DestroyPropertySheetPage, HPROPSHEETPAGE, NMHDR, PROPSHEETPAGEW,
    PSPCB_RELEASE, PSM_CHANGED, PSN_APPLY, PSP_DLGINDIRECT, PSP_USECALLBACK, PSP_USETITLE,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::EnableWindow;
use windows_sys::Win32::UI::Shell::{DragQueryFileW, HDROP, ShellExecuteW};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    BS_AUTOCHECKBOX, BS_PUSHBUTTON, BST_CHECKED, BST_UNCHECKED, CheckDlgButton, DLGTEMPLATE,
    DS_SETFONT, GetDlgItem, GetParent, GetPropW, IsDlgButtonChecked, RemovePropW, SS_LEFT,
    SW_HIDE, SW_SHOWNORMAL, SendMessageW, SetDlgItemTextW, SetPropW, WM_COMMAND, WM_DESTROY,
    WM_INITDIALOG, WM_NOTIFY, WS_CHILD, WS_TABSTOP, WS_VISIBLE,
};

const DLL_PROCESS_ATTACH: u32 = 1;
const S_OK: HRESULT = 0;
const S_FALSE: HRESULT = 1;
const E_NOINTERFACE: HRESULT = 0x8000_4002u32 as i32;
const E_POINTER: HRESULT = 0x8000_4003u32 as i32;
const E_FAIL: HRESULT = 0x8000_4005u32 as i32;
const E_INVALIDARG: HRESULT = 0x8007_0057u32 as i32;
const CLASS_E_CLASSNOTAVAILABLE: HRESULT = 0x8004_0111u32 as i32;
const CLASS_E_NOAGGREGATION: HRESULT = 0x8004_0110u32 as i32;
const CF_HDROP: u16 = 15;

// {7B91E410-8A2C-4F55-9D11-3C8E7A201901}
const CLSID_WIN7_PROP_SHELL: GUID = GUID {
    data1: 0x7B91_E410,
    data2: 0x8A2C,
    data3: 0x4F55,
    data4: [0x9D, 0x11, 0x3C, 0x8E, 0x7A, 0x20, 0x19, 0x01],
};
const CLSID_STR: &str = "{7B91E410-8A2C-4F55-9D11-3C8E7A201901}";
const HANDLER_KEY: &str = r"exefile\\shellex\\PropertySheetHandlers\\Win7BridgeProp";
const APPROVED_KEY: &str =
    r"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Shell Extensions\\Approved";

const IID_IUNKNOWN: GUID = GUID {
    data1: 0x0000_0000,
    data2: 0x0000,
    data3: 0x0000,
    data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
};
const IID_ICLASS_FACTORY: GUID = GUID {
    data1: 0x0000_0001,
    data2: 0x0000,
    data3: 0x0000,
    data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
};
const IID_ISHELL_EXT_INIT: GUID = GUID {
    data1: 0x0002_14E8,
    data2: 0x0000,
    data3: 0x0000,
    data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
};
const IID_ISHELL_PROP_SHEET_EXT: GUID = GUID {
    data1: 0x0002_14E9,
    data2: 0x0000,
    data3: 0x0000,
    data4: [0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
};

// IDs de controles en la pestaña Propiedades -> Win7 Bridge
const IDC_LBL_RUTA: u16 = 100;
const IDC_LBL_ESTADO: u16 = 101;
const IDC_CHK_HABILITAR: u16 = 102;
const IDC_CHK_WIN10: u16 = 103;
const IDC_CHK_FUERTE: u16 = 104;
const IDC_CHK_CAJA: u16 = 105;
const IDC_CHK_HEREDAR_HIJOS: u16 = 106;
const IDC_CHK_BYPASS: u16 = 107;
const IDC_BTN_VER_LOG: u16 = 108;
const IDC_BTN_AUTOCONFIG: u16 = 109;
const IDC_BTN_DIAG: u16 = 110;
const IDC_BTN_RESTAURAR: u16 = 111;

const PROP_CTX_NAME: &str = "Win7BridgePropCtx";
const BYPASS_FLAG_PATH: &str = r"${cleanBypass}";
const BYPASS_FLAG_PRIMARY: &str = r"C:\\Program Files\\Win7Bridge\\disable.flag";
const BRIDGE_LOG_PRIMARY: &str = r"C:\\Program Files\\Win7Bridge\\logs\\bridge.log";

/// Procesos críticos de Windows 7 que jamás deben modificarse desde Propiedades.
const PROCESOS_CRITICOS_EXCLUIDOS: &[&str] = &[
    "csrss.exe",
    "winlogon.exe",
    "lsass.exe",
    "services.exe",
    "smss.exe",
    "dwm.exe",
    "explorer.exe",
    "svchost.exe",
    "wininit.exe",
];

/// Programas con antitrampa a nivel de kernel incompatible con modo usuario.
const ANTITRAMPAS_KERNEL_EXCLUIDOS: &[&str] = &[
    "vgtray.exe",
    "vgc.exe",
    "valorant.exe",
    "valorant-win64-shipping.exe",
    "leagueclient.exe",
    "league of legends.exe",
    "easyanticheat.exe",
    "easyanticheat_eos.exe",
    "beservice.exe",
    "bedaisy.exe",
    "battleye.exe",
    "faceitclient.exe",
    "xhunter1.exe",
];

static mut DLL_HINSTANCE: HINSTANCE = null_mut();
static DLL_REF_COUNT: AtomicU32 = AtomicU32::new(0);

#[inline]
fn guid_eq(a: &GUID, b: &GUID) -> bool {
    a.data1 == b.data1 && a.data2 == b.data2 && a.data3 == b.data3 && a.data4 == b.data4
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(core::iter::once(0)).collect()
}

fn es_ruta_windows_protegida(ruta: &str) -> bool {
    let norm = ruta.trim().trim_matches('"').replace('/', "\\\\").to_lowercase();
    let sin_prefijo = norm.strip_prefix(r"\\\\?\\").unwrap_or(&norm);
    let sys_root = env::var("SystemRoot")
        .or_else(|_| env::var("WINDIR"))
        .unwrap_or_else(|_| r"C:\\Windows".to_string())
        .replace('/', "\\\\")
        .to_lowercase();
    let sys_root = sys_root.trim_end_matches('\\\\');

    sin_prefijo == sys_root
        || sin_prefijo.starts_with(&format!("{sys_root}\\\\"))
        || sin_prefijo.starts_with(r"c:\\windows\\")
        || sin_prefijo.contains(r"\\windows\\system32\\")
        || sin_prefijo.contains(r"\\windows\\syswow64\\")
}

fn evaluar_exclusion_objetivo(ruta: &str) -> Option<&'static str> {
    let norm = ruta.trim().trim_matches('"').replace('/', "\\\\").to_lowercase();
    let sin_prefijo = norm.strip_prefix(r"\\\\?\\").unwrap_or(&norm);
    let nombre = Path::new(sin_prefijo)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");

    if matches!(
        nombre,
        "ntoskrnl.exe" | "ntkrnlpa.exe" | "hal.dll" | "winload.exe" | "winload.efi"
    ) || nombre.ends_with(".sys")
    {
        return Some("archivo protegido del núcleo/kernel");
    }

    if PROCESOS_CRITICOS_EXCLUIDOS.contains(&nombre) {
        return Some("proceso crítico del sistema Windows");
    }

    if ANTITRAMPAS_KERNEL_EXCLUIDOS.contains(&nombre) {
        return Some("antitrampa a nivel kernel incompatible");
    }

    if es_ruta_windows_protegida(sin_prefijo) {
        return Some("ruta protegida de C:\\\\Windows\\\\");
    }

    None
}

fn disable_flag_activo() -> bool {
    if Path::new(BYPASS_FLAG_PATH).exists() || Path::new(BYPASS_FLAG_PRIMARY).exists() {
        return true;
    }
    if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
        if PathBuf::from(pw64)
            .join("Win7Bridge")
            .join("disable.flag")
            .exists()
        {
            return true;
        }
    }
    if let Some(pd) = env::var_os("ProgramData") {
        if PathBuf::from(pd)
            .join("Win7Bridge")
            .join("disable.flag")
            .exists()
        {
            return true;
        }
    }
    false
}

fn rutas_log_bridge_candidatas() -> Vec<PathBuf> {
    let mut rutas = Vec::new();
    rutas.push(PathBuf::from(BRIDGE_LOG_PRIMARY));
    if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
        rutas.push(
            PathBuf::from(pw64)
                .join("Win7Bridge")
                .join("logs")
                .join("bridge.log"),
        );
    }
    if let Some(pd) = env::var_os("ProgramData") {
        rutas.push(
            PathBuf::from(pd)
                .join("Win7Bridge")
                .join("logs")
                .join("bridge.log"),
        );
    }
    rutas.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge\\logs\\bridge.log"));
    rutas
}

fn registrar_cambio_en_bridge_log(detalle: &str) {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let pid = std::process::id();

    for ruta_log in rutas_log_bridge_candidatas() {
        if let Some(parent) = ruta_log.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&ruta_log) {
            let _ = writeln!(
                file,
                "[ts={secs}][pid={pid}][win7_prop_shell][INFO] {detalle}"
            );
            break;
        }
    }
}

fn localizar_log_para_abrir() -> Option<PathBuf> {
    for ruta in rutas_log_bridge_candidatas() {
        if ruta.is_file() {
            return Some(ruta);
        }
    }
    for ruta in rutas_log_bridge_candidatas() {
        if let Some(parent) = ruta.parent() {
            if fs::create_dir_all(parent).is_ok()
                && OpenOptions::new().create(true).append(true).open(&ruta).is_ok()
            {
                return Some(ruta);
            }
        }
    }
    None
}

unsafe fn resolver_ruta_agente() -> Option<PathBuf> {
    if !DLL_HINSTANCE.is_null() {
        let mut buf = vec![0u16; MAX_PATH as usize];
        let len = GetModuleFileNameW(
            DLL_HINSTANCE as HMODULE,
            buf.as_mut_ptr(),
            buf.len() as u32,
        ) as usize;
        if len > 0 && len < buf.len() {
            let dll_path = String::from_utf16_lossy(&buf[..len]);
            if let Some(dir) = Path::new(&dll_path).parent() {
                let junto = dir.join("win7_agente_local.exe");
                if junto.is_file() {
                    return Some(junto);
                }
            }
        }
    }

    let mut bases: Vec<String> = Vec::new();
    for var in ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(v) = env::var(var) {
            bases.push(v);
        }
    }
    bases.push(r"C:\\Program Files".to_string());
    bases.push(r"C:\\Archivos de programa".to_string());
    bases.push(r"C:\\Program Files (x86)".to_string());

    for base in bases {
        let cand = PathBuf::from(base).join("Win7Bridge").join("win7_agente_local.exe");
        if cand.is_file() {
            return Some(cand);
        }
    }

    None
}

#[repr(C)]
struct IDataObjectVtbl {
    query_interface: unsafe extern "system" fn(*mut c_void, *const GUID, *mut *mut c_void) -> HRESULT,
    add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
    release: unsafe extern "system" fn(*mut c_void) -> u32,
    get_data: unsafe extern "system" fn(*mut c_void, *const FORMATETC, *mut STGMEDIUM) -> HRESULT,
}

#[repr(C)]
struct IDataObject {
    lp_vtbl: *const IDataObjectVtbl,
}

type LPFNADDPROPSHEETPAGE = unsafe extern "system" fn(HPROPSHEETPAGE, LPARAM) -> BOOL;

#[repr(C)]
struct IShellExtInitVtbl {
    query_interface: unsafe extern "system" fn(*mut c_void, *const GUID, *mut *mut c_void) -> HRESULT,
    add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
    release: unsafe extern "system" fn(*mut c_void) -> u32,
    initialize: unsafe extern "system" fn(*mut c_void, *const c_void, *mut c_void, HKEY) -> HRESULT,
}

#[repr(C)]
struct IShellPropSheetExtVtbl {
    query_interface: unsafe extern "system" fn(*mut c_void, *const GUID, *mut *mut c_void) -> HRESULT,
    add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
    release: unsafe extern "system" fn(*mut c_void) -> u32,
    add_pages: unsafe extern "system" fn(*mut c_void, LPFNADDPROPSHEETPAGE, LPARAM) -> HRESULT,
    replace_page: unsafe extern "system" fn(*mut c_void, u32, LPFNADDPROPSHEETPAGE, LPARAM) -> HRESULT,
}

#[repr(C)]
struct IClassFactoryVtbl {
    query_interface: unsafe extern "system" fn(*mut c_void, *const GUID, *mut *mut c_void) -> HRESULT,
    add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
    release: unsafe extern "system" fn(*mut c_void) -> u32,
    create_instance: unsafe extern "system" fn(*mut c_void, *mut c_void, *const GUID, *mut *mut c_void) -> HRESULT,
    lock_server: unsafe extern "system" fn(*mut c_void, BOOL) -> HRESULT,
}

#[repr(C)]
struct Win7PropSheetExt {
    vtbl_init: *const IShellExtInitVtbl,
    vtbl_prop: *const IShellPropSheetExtVtbl,
    ref_count: AtomicU32,
    target_exe: String,
}

#[repr(C)]
struct Win7ClassFactory {
    vtbl: *const IClassFactoryVtbl,
    ref_count: AtomicU32,
}

struct PaginaContexto {
    target_exe: String,
    _titulo: Vec<u16>,
    _plantilla: Vec<u16>,
}

fn push_u32(buf: &mut Vec<u16>, val: u32) {
    buf.push((val & 0xFFFF) as u16);
    buf.push(((val >> 16) & 0xFFFF) as u16);
}

fn align_dword(buf: &mut Vec<u16>) {
    if buf.len() % 2 != 0 {
        buf.push(0);
    }
}

fn agregar_control_dialogo(
    buf: &mut Vec<u16>,
    clase_atom: u16,
    texto: &str,
    id: u16,
    x: i16,
    y: i16,
    cx: i16,
    cy: i16,
    estilo: u32,
) {
    align_dword(buf);
    push_u32(buf, estilo);
    push_u32(buf, 0);
    buf.push(x as u16);
    buf.push(y as u16);
    buf.push(cx as u16);
    buf.push(cy as u16);
    buf.push(id);
    // Atom de clase Win32: 0x0080 = Button, 0x0082 = Static
    buf.push(0xFFFF);
    buf.push(clase_atom);
    buf.extend(to_wide_null(texto));
    buf.push(0); // cbCreationData = 0
}

// Construye una plantilla DLGTEMPLATE + DLGITEMTEMPLATE en unidades de diálogo Win32
// con fuente "MS Shell Dlg" (8 pt) para heredar el estilo nativo del Explorador en Windows 7.
fn construir_plantilla_dialogo() -> Vec<u16> {
    let mut buf: Vec<u16> = Vec::with_capacity(820);
    let cdit: u16 = 12;

    // DLGTEMPLATE (18 bytes exactos = 9 words)
    push_u32(&mut buf, WS_CHILD | WS_VISIBLE | DS_SETFONT as u32);
    push_u32(&mut buf, 0);
    buf.push(cdit);
    buf.push(0); // x
    buf.push(0); // y
    buf.push(252); // cx
    buf.push(258); // cy
    buf.push(0); // menu
    buf.push(0); // windowClass
    buf.push(0); // title
    buf.push(8); // pointsize (DS_SETFONT)
    buf.extend(to_wide_null("MS Shell Dlg"));

    let st_static = WS_CHILD | WS_VISIBLE | SS_LEFT;
    let st_chk = WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_AUTOCHECKBOX as u32;
    let st_btn = WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_PUSHBUTTON as u32;

    agregar_control_dialogo(
        &mut buf,
        0x0082,
        "Programa:",
        IDC_LBL_RUTA,
        12,
        8,
        228,
        22,
        st_static,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0082,
        "Estado:",
        IDC_LBL_ESTADO,
        12,
        32,
        228,
        22,
        st_static,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0080,
        "Activar puente Win7 Bridge en este programa (modo usuario)",
        IDC_CHK_HABILITAR,
        12,
        58,
        228,
        12,
        st_chk,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0080,
        "Simular versión Win10/11 y APIs modernas (version_bridge + api_shims)",
        IDC_CHK_WIN10,
        12,
        76,
        228,
        12,
        st_chk,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0080,
        "Modo versión reforzada (PEB + Win11 Build 22631)",
        IDC_CHK_FUERTE,
        12,
        94,
        228,
        12,
        st_chk,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0080,
        "Activar Modo Caja / Vista Virtual (aislar rutas en modo usuario)",
        IDC_CHK_CAJA,
        12,
        112,
        228,
        12,
        st_chk,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0080,
        "Heredar puente y Caja en procesos hijos lanzados",
        IDC_CHK_HEREDAR_HIJOS,
        12,
        130,
        228,
        12,
        st_chk,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0080,
        "Corte rápido global: pausar todo el puente (disable.flag)",
        IDC_CHK_BYPASS,
        12,
        152,
        228,
        12,
        st_chk,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0080,
        "Ver bridge.log",
        IDC_BTN_VER_LOG,
        12,
        174,
        110,
        16,
        st_btn,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0080,
        "Autoconfigurar PC",
        IDC_BTN_AUTOCONFIG,
        130,
        174,
        110,
        16,
        st_btn,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0080,
        "Diagnóstico local",
        IDC_BTN_DIAG,
        12,
        196,
        110,
        16,
        st_btn,
    );
    agregar_control_dialogo(
        &mut buf,
        0x0080,
        "Restaurar predeterminados",
        IDC_BTN_RESTAURAR,
        130,
        196,
        110,
        16,
        st_btn,
    );

    buf
}

unsafe fn actualizar_etiqueta_estado(
    hwnd: HWND,
    target_exe: &str,
    ajustes: AjustesProgramaWin7,
    pausado: bool,
    guardado: bool,
) {
    let estado = if let Some(motivo) = evaluar_exclusion_objetivo(target_exe) {
        format!("Estado: EXCLUIDO automáticamente ({motivo}).")
    } else if pausado {
        "Estado global: En pausa por corte rápido (disable.flag activo).".to_string()
    } else if !ajustes.habilitado {
        "Estado: Puente Win7 Bridge desactivado en este ejecutable.".to_string()
    } else {
        let modo = if ajustes.modo_caja {
            "Caja/Vista Virtual"
        } else {
            "Puente directo"
        };
        let hijos = if ajustes.desactivar_hijos {
            "sin hijos"
        } else {
            "con hijos"
        };
        if guardado {
            format!("Estado: Guardado y activo ({modo}, {hijos}) en ${manifest.packageName}.dll.")
        } else {
            format!("Estado: Pendiente de Aplicar ({modo}, {hijos}) en ${manifest.packageName}.dll.")
        }
    };
    let w_estado = to_wide_null(&estado);
    SetDlgItemTextW(hwnd, IDC_LBL_ESTADO as i32, w_estado.as_ptr());
}

unsafe fn aplicar_checks_a_controles(
    hwnd: HWND,
    ajustes: AjustesProgramaWin7,
    pausado: bool,
    excluido: bool,
) {
    CheckDlgButton(
        hwnd,
        IDC_CHK_HABILITAR as i32,
        if ajustes.habilitado { BST_CHECKED } else { BST_UNCHECKED },
    );
    CheckDlgButton(
        hwnd,
        IDC_CHK_WIN10 as i32,
        if ajustes.reportar_win10 { BST_CHECKED } else { BST_UNCHECKED },
    );
    CheckDlgButton(
        hwnd,
        IDC_CHK_FUERTE as i32,
        if ajustes.reporte_fuerte { BST_CHECKED } else { BST_UNCHECKED },
    );
    CheckDlgButton(
        hwnd,
        IDC_CHK_CAJA as i32,
        if ajustes.modo_caja { BST_CHECKED } else { BST_UNCHECKED },
    );
    CheckDlgButton(
        hwnd,
        IDC_CHK_HEREDAR_HIJOS as i32,
        if !ajustes.desactivar_hijos {
            BST_CHECKED
        } else {
            BST_UNCHECKED
        },
    );
    CheckDlgButton(
        hwnd,
        IDC_CHK_BYPASS as i32,
        if pausado { BST_CHECKED } else { BST_UNCHECKED },
    );

    let habilitar_controles = if excluido { FALSE } else { TRUE };
    for id in [
        IDC_CHK_HABILITAR,
        IDC_CHK_WIN10,
        IDC_CHK_FUERTE,
        IDC_CHK_CAJA,
        IDC_CHK_HEREDAR_HIJOS,
        IDC_BTN_RESTAURAR,
    ] {
        let ctrl = GetDlgItem(hwnd, id as i32);
        if !ctrl.is_null() {
            EnableWindow(ctrl, habilitar_controles);
        }
    }
}

unsafe fn leer_ajustes_desde_controles(hwnd: HWND, excluido: bool) -> AjustesProgramaWin7 {
    if excluido {
        return AjustesProgramaWin7 {
            habilitado: false,
            reportar_win10: false,
            reporte_fuerte: false,
            desactivar_hijos: true,
            modo_caja: false,
        };
    }

    AjustesProgramaWin7 {
        habilitado: IsDlgButtonChecked(hwnd, IDC_CHK_HABILITAR as i32) == BST_CHECKED,
        reportar_win10: IsDlgButtonChecked(hwnd, IDC_CHK_WIN10 as i32) == BST_CHECKED,
        reporte_fuerte: IsDlgButtonChecked(hwnd, IDC_CHK_FUERTE as i32) == BST_CHECKED,
        desactivar_hijos: IsDlgButtonChecked(hwnd, IDC_CHK_HEREDAR_HIJOS as i32) != BST_CHECKED,
        modo_caja: IsDlgButtonChecked(hwnd, IDC_CHK_CAJA as i32) == BST_CHECKED,
    }
}

unsafe fn aplicar_corte_rapido_disable_flag(hwnd: HWND, pausado_deseado: bool) {
    let ya_pausado = disable_flag_activo();
    if pausado_deseado == ya_pausado {
        return;
    }

    let mut necesita_elevacion = false;
    for flag_path in [BYPASS_FLAG_PRIMARY, BYPASS_FLAG_PATH] {
        let p = Path::new(flag_path);
        let res = if pausado_deseado {
            if let Some(parent) = p.parent() {
                let _ = fs::create_dir_all(parent);
            }
            fs::write(p, "1")
        } else if p.exists() {
            fs::remove_file(p)
        } else {
            Ok(())
        };
        if let Err(err) = res {
            if err.kind() == ErrorKind::PermissionDenied {
                necesita_elevacion = true;
            }
        }
    }

    if necesita_elevacion {
        if let Some(agente_path) = resolver_ruta_agente() {
            let verb = to_wide_null("runas");
            let exe = to_wide_null(&agente_path.to_string_lossy());
            let arg = to_wide_null(if pausado_deseado { "pausar" } else { "reanudar" });
            ShellExecuteW(
                hwnd,
                verb.as_ptr(),
                exe.as_ptr(),
                arg.as_ptr(),
                null(),
                SW_HIDE,
            );
        }
    }
}

unsafe extern "system" fn prop_page_callback(
    _hwnd: HWND,
    u_msg: u32,
    ppsp: *mut PROPSHEETPAGEW,
) -> u32 {
    if u_msg == PSPCB_RELEASE && !ppsp.is_null() {
        let ctx_ptr = (*ppsp).lParam as *mut PaginaContexto;
        if !ctx_ptr.is_null() {
            drop(Box::from_raw(ctx_ptr));
        }
        DLL_REF_COUNT.fetch_sub(1, Ordering::AcqRel);
    }
    1
}

unsafe extern "system" fn prop_dialog_proc(
    hwnd: HWND,
    msg: u32,
    w_param: WPARAM,
    l_param: LPARAM,
) -> isize {
    match msg {
        WM_INITDIALOG => {
            let ppsp = l_param as *const PROPSHEETPAGEW;
            if !ppsp.is_null() {
                let ctx_ptr = (*ppsp).lParam as *mut PaginaContexto;
                if !ctx_ptr.is_null() {
                    let prop_name = to_wide_null(PROP_CTX_NAME);
                    SetPropW(hwnd, prop_name.as_ptr(), ctx_ptr as HANDLE);

                    let ctx = &*ctx_ptr;
                    let w_ruta = to_wide_null(&format!("Programa: {}", ctx.target_exe));
                    SetDlgItemTextW(hwnd, IDC_LBL_RUTA as i32, w_ruta.as_ptr());

                    let excluido = evaluar_exclusion_objetivo(&ctx.target_exe).is_some();
                    let existente = cargar_ajustes_programa(&ctx.target_exe);
                    let mut ajustes = existente.unwrap_or_default();
                    if excluido {
                        ajustes = AjustesProgramaWin7 {
                            habilitado: false,
                            reportar_win10: false,
                            reporte_fuerte: false,
                            desactivar_hijos: true,
                            modo_caja: false,
                        };
                    }
                    let pausado = disable_flag_activo();

                    aplicar_checks_a_controles(hwnd, ajustes, pausado, excluido);
                    actualizar_etiqueta_estado(
                        hwnd,
                        &ctx.target_exe,
                        ajustes,
                        pausado,
                        existente.is_some(),
                    );
                }
            }
            1
        }
        WM_COMMAND => {
            let id = (w_param & 0xFFFF) as u16;
            match id {
                IDC_CHK_HABILITAR
                | IDC_CHK_WIN10
                | IDC_CHK_FUERTE
                | IDC_CHK_CAJA
                | IDC_CHK_HEREDAR_HIJOS
                | IDC_CHK_BYPASS => {
                    let parent = GetParent(hwnd);
                    if !parent.is_null() {
                        SendMessageW(parent, PSM_CHANGED, hwnd as WPARAM, 0);
                    }
                    let prop_name = to_wide_null(PROP_CTX_NAME);
                    let ctx_ptr = GetPropW(hwnd, prop_name.as_ptr()) as *const PaginaContexto;
                    if !ctx_ptr.is_null() {
                        let target = &(*ctx_ptr).target_exe;
                        let excluido = evaluar_exclusion_objetivo(target).is_some();
                        let ajustes = leer_ajustes_desde_controles(hwnd, excluido);
                        let pausado = IsDlgButtonChecked(hwnd, IDC_CHK_BYPASS as i32) == BST_CHECKED;
                        actualizar_etiqueta_estado(hwnd, target, ajustes, pausado, false);
                    }
                    1
                }
                IDC_BTN_VER_LOG => {
                    if let Some(log_path) = localizar_log_para_abrir() {
                        let verb = to_wide_null("open");
                        let exe = to_wide_null("notepad.exe");
                        let args = to_wide_null(&format!(r#""{}""#, log_path.display()));
                        ShellExecuteW(
                            hwnd,
                            verb.as_ptr(),
                            exe.as_ptr(),
                            args.as_ptr(),
                            null(),
                            SW_SHOWNORMAL,
                        );
                    } else {
                        let w_err = to_wide_null(
                            "Estado: No se pudo localizar ni crear bridge.log todavía.",
                        );
                        SetDlgItemTextW(hwnd, IDC_LBL_ESTADO as i32, w_err.as_ptr());
                    }
                    1
                }
                IDC_BTN_AUTOCONFIG | IDC_BTN_DIAG => {
                    let subcmd = if id == IDC_BTN_AUTOCONFIG {
                        "autoconfig"
                    } else {
                        "diagnostico"
                    };
                    if let Some(agente_path) = resolver_ruta_agente() {
                        let verb = to_wide_null("open");
                        let cmd = to_wide_null("cmd.exe");
                        let args = to_wide_null(&format!(
                            r#"/k ""{}" {subcmd}""#,
                            agente_path.display()
                        ));
                        ShellExecuteW(
                            hwnd,
                            verb.as_ptr(),
                            cmd.as_ptr(),
                            args.as_ptr(),
                            null(),
                            SW_SHOWNORMAL,
                        );
                    } else {
                        let w_err = to_wide_null(
                            "Estado: No se encontró win7_agente_local.exe en Win7Bridge.",
                        );
                        SetDlgItemTextW(hwnd, IDC_LBL_ESTADO as i32, w_err.as_ptr());
                    }
                    1
                }
                IDC_BTN_RESTAURAR => {
                    let prop_name = to_wide_null(PROP_CTX_NAME);
                    let ctx_ptr = GetPropW(hwnd, prop_name.as_ptr()) as *const PaginaContexto;
                    if !ctx_ptr.is_null() {
                        let ctx = &*ctx_ptr;
                        let excluido = evaluar_exclusion_objetivo(&ctx.target_exe).is_some();
                        if !excluido {
                            let _ = eliminar_ajustes_programa(&ctx.target_exe);
                            let def = AjustesProgramaWin7::default();
                            let pausado = disable_flag_activo();
                            aplicar_checks_a_controles(hwnd, def, pausado, false);
                            registrar_cambio_en_bridge_log(&format!(
                                "Perfil restaurado a predeterminados para {}",
                                ctx.target_exe
                            ));
                            let w_msg = to_wide_null(
                                "Estado: Perfil personalizado eliminado; valores predeterminados restaurados.",
                            );
                            SetDlgItemTextW(hwnd, IDC_LBL_ESTADO as i32, w_msg.as_ptr());
                        }
                    }
                    1
                }
                _ => 0,
            }
        }
        WM_NOTIFY => {
            let nmhdr = l_param as *const NMHDR;
            if !nmhdr.is_null() && (*nmhdr).code == PSN_APPLY {
                let prop_name = to_wide_null(PROP_CTX_NAME);
                let ctx_ptr = GetPropW(hwnd, prop_name.as_ptr()) as *const PaginaContexto;
                if !ctx_ptr.is_null() {
                    let ctx = &*ctx_ptr;
                    let motivo_exclusion = evaluar_exclusion_objetivo(&ctx.target_exe);
                    let excluido = motivo_exclusion.is_some();
                    let ajustes = leer_ajustes_desde_controles(hwnd, excluido);
                    let _ = guardar_ajustes_programa(&ctx.target_exe, ajustes);

                    let pausado_deseado =
                        IsDlgButtonChecked(hwnd, IDC_CHK_BYPASS as i32) == BST_CHECKED;
                    aplicar_corte_rapido_disable_flag(hwnd, pausado_deseado);

                    if let Some(motivo) = motivo_exclusion {
                        registrar_cambio_en_bridge_log(&format!(
                            "Aplicar en {} -> EXCLUIDO ({motivo}); CorteRapidoDisableFlag={}",
                            ctx.target_exe, pausado_deseado
                        ));
                    } else {
                        registrar_cambio_en_bridge_log(&format!(
                            "Aplicar en {} -> Habilitado={}, SimularWin10_APIs={}, VersionReforzada={}, ModoCajaVistaVirtual={}, HeredarHijos={}, CorteRapidoDisableFlag={}",
                            ctx.target_exe,
                            ajustes.habilitado,
                            ajustes.reportar_win10,
                            ajustes.reporte_fuerte,
                            ajustes.modo_caja,
                            !ajustes.desactivar_hijos,
                            pausado_deseado
                        ));
                    }

                    actualizar_etiqueta_estado(
                        hwnd,
                        &ctx.target_exe,
                        ajustes,
                        pausado_deseado,
                        true,
                    );
                }
                return 1;
            }
            0
        }
        WM_DESTROY => {
            let prop_name = to_wide_null(PROP_CTX_NAME);
            let _ = RemovePropW(hwnd, prop_name.as_ptr());
            0
        }
        _ => 0,
    }
}

unsafe fn ext_from_init<'a>(this: *mut c_void) -> &'a mut Win7PropSheetExt {
    &mut *(this as *mut Win7PropSheetExt)
}

unsafe fn ext_from_prop<'a>(this: *mut c_void) -> &'a mut Win7PropSheetExt {
    let base = (this as *mut u8).sub(core::mem::size_of::<*const IShellExtInitVtbl>());
    &mut *(base as *mut Win7PropSheetExt)
}

unsafe extern "system" fn ext_query_interface_common(
    ext: &mut Win7PropSheetExt,
    riid: *const GUID,
    ppv: *mut *mut c_void,
) -> HRESULT {
    if ppv.is_null() || riid.is_null() {
        return E_POINTER;
    }
    *ppv = null_mut();
    let iid = &*riid;
    if guid_eq(iid, &IID_IUNKNOWN) || guid_eq(iid, &IID_ISHELL_EXT_INIT) {
        *ppv = (&mut ext.vtbl_init as *mut _) as *mut c_void;
    } else if guid_eq(iid, &IID_ISHELL_PROP_SHEET_EXT) {
        *ppv = (&mut ext.vtbl_prop as *mut _) as *mut c_void;
    } else {
        return E_NOINTERFACE;
    }
    ext.ref_count.fetch_add(1, Ordering::Relaxed);
    S_OK
}

unsafe extern "system" fn init_qi(
    this: *mut c_void,
    riid: *const GUID,
    ppv: *mut *mut c_void,
) -> HRESULT {
    ext_query_interface_common(ext_from_init(this), riid, ppv)
}

unsafe extern "system" fn init_add_ref(this: *mut c_void) -> u32 {
    ext_from_init(this).ref_count.fetch_add(1, Ordering::Relaxed) + 1
}

unsafe extern "system" fn init_release(this: *mut c_void) -> u32 {
    let ext = ext_from_init(this);
    let prev = ext.ref_count.fetch_sub(1, Ordering::AcqRel);
    if prev == 1 {
        drop(Box::from_raw(ext as *mut Win7PropSheetExt));
        DLL_REF_COUNT.fetch_sub(1, Ordering::AcqRel);
    }
    prev - 1
}

unsafe extern "system" fn init_initialize(
    this: *mut c_void,
    _pidl_folder: *const c_void,
    pdtobj: *mut c_void,
    _hkey_prog_id: HKEY,
) -> HRESULT {
    if pdtobj.is_null() {
        return E_INVALIDARG;
    }
    let ext = ext_from_init(this);
    let data_obj = &*(pdtobj as *const IDataObject);
    let fmt = FORMATETC {
        cfFormat: CF_HDROP,
        ptd: null_mut(),
        dwAspect: DVASPECT_CONTENT,
        lindex: -1,
        tymed: TYMED_HGLOBAL as u32,
    };
    let mut medium: STGMEDIUM = zeroed();
    let hr = ((*data_obj.lp_vtbl).get_data)(pdtobj, &fmt, &mut medium);
    if hr < 0 {
        return hr;
    }

    let hdrop = medium.u.hGlobal as HDROP;
    let count = DragQueryFileW(hdrop, 0xFFFF_FFFF, null_mut(), 0);
    if count >= 1 {
        let len = DragQueryFileW(hdrop, 0, null_mut(), 0) as usize;
        let mut buf = vec![0u16; len + 1];
        DragQueryFileW(hdrop, 0, buf.as_mut_ptr(), buf.len() as u32);
        ext.target_exe = String::from_utf16_lossy(&buf[..len]);
    }
    ReleaseStgMedium(&mut medium);

    if ext.target_exe.is_empty() {
        E_FAIL
    } else {
        S_OK
    }
}

unsafe extern "system" fn prop_qi(
    this: *mut c_void,
    riid: *const GUID,
    ppv: *mut *mut c_void,
) -> HRESULT {
    ext_query_interface_common(ext_from_prop(this), riid, ppv)
}

unsafe extern "system" fn prop_add_ref(this: *mut c_void) -> u32 {
    ext_from_prop(this).ref_count.fetch_add(1, Ordering::Relaxed) + 1
}

unsafe extern "system" fn prop_release(this: *mut c_void) -> u32 {
    let ext = ext_from_prop(this);
    let prev = ext.ref_count.fetch_sub(1, Ordering::AcqRel);
    if prev == 1 {
        drop(Box::from_raw(ext as *mut Win7PropSheetExt));
        DLL_REF_COUNT.fetch_sub(1, Ordering::AcqRel);
    }
    prev - 1
}

unsafe extern "system" fn prop_add_pages(
    this: *mut c_void,
    lpfn_add_page: LPFNADDPROPSHEETPAGE,
    l_param: LPARAM,
) -> HRESULT {
    let ext = ext_from_prop(this);
    if ext.target_exe.is_empty() {
        return E_FAIL;
    }

    let titulo = to_wide_null("Win7 Bridge");
    let ptr_titulo = titulo.as_ptr();
    let plantilla = construir_plantilla_dialogo();
    let ptr_plantilla = plantilla.as_ptr() as *const DLGTEMPLATE;

    let ctx = Box::into_raw(Box::new(PaginaContexto {
        target_exe: ext.target_exe.clone(),
        _titulo: titulo,
        _plantilla: plantilla,
    }));

    DLL_REF_COUNT.fetch_add(1, Ordering::Relaxed);

    let mut psp: PROPSHEETPAGEW = zeroed();
    psp.dwSize = core::mem::size_of::<PROPSHEETPAGEW>() as u32;
    psp.dwFlags = PSP_USETITLE | PSP_DLGINDIRECT | PSP_USECALLBACK;
    psp.hInstance = DLL_HINSTANCE;
    psp.Anonymous1.pResource = ptr_plantilla;
    psp.pszTitle = ptr_titulo;
    psp.pfnDlgProc = Some(prop_dialog_proc);
    psp.lParam = ctx as LPARAM;
    psp.pfnCallback = Some(prop_page_callback);

    let hpage = CreatePropertySheetPageW(&psp);
    if hpage.is_null() {
        drop(Box::from_raw(ctx));
        DLL_REF_COUNT.fetch_sub(1, Ordering::AcqRel);
        return E_FAIL;
    }

    if lpfn_add_page(hpage, l_param) == FALSE {
        DestroyPropertySheetPage(hpage);
        return E_FAIL;
    }

    S_OK
}

unsafe extern "system" fn prop_replace_page(
    _this: *mut c_void,
    _page_id: u32,
    _lpfn_replace: LPFNADDPROPSHEETPAGE,
    _l_param: LPARAM,
) -> HRESULT {
    E_NOINTERFACE
}

static INIT_VTBL: IShellExtInitVtbl = IShellExtInitVtbl {
    query_interface: init_qi,
    add_ref: init_add_ref,
    release: init_release,
    initialize: init_initialize,
};

static PROP_VTBL: IShellPropSheetExtVtbl = IShellPropSheetExtVtbl {
    query_interface: prop_qi,
    add_ref: prop_add_ref,
    release: prop_release,
    add_pages: prop_add_pages,
    replace_page: prop_replace_page,
};

unsafe extern "system" fn cf_qi(
    this: *mut c_void,
    riid: *const GUID,
    ppv: *mut *mut c_void,
) -> HRESULT {
    if ppv.is_null() || riid.is_null() {
        return E_POINTER;
    }
    *ppv = null_mut();
    let iid = &*riid;
    if guid_eq(iid, &IID_IUNKNOWN) || guid_eq(iid, &IID_ICLASS_FACTORY) {
        let cf = &mut *(this as *mut Win7ClassFactory);
        cf.ref_count.fetch_add(1, Ordering::Relaxed);
        *ppv = this;
        S_OK
    } else {
        E_NOINTERFACE
    }
}

unsafe extern "system" fn cf_add_ref(this: *mut c_void) -> u32 {
    (*(this as *mut Win7ClassFactory))
        .ref_count
        .fetch_add(1, Ordering::Relaxed)
        + 1
}

unsafe extern "system" fn cf_release(this: *mut c_void) -> u32 {
    let cf = &mut *(this as *mut Win7ClassFactory);
    let prev = cf.ref_count.fetch_sub(1, Ordering::AcqRel);
    if prev == 1 {
        drop(Box::from_raw(cf as *mut Win7ClassFactory));
        DLL_REF_COUNT.fetch_sub(1, Ordering::AcqRel);
    }
    prev - 1
}

unsafe extern "system" fn cf_create_instance(
    _this: *mut c_void,
    p_unk_outer: *mut c_void,
    riid: *const GUID,
    ppv: *mut *mut c_void,
) -> HRESULT {
    if !p_unk_outer.is_null() {
        return CLASS_E_NOAGGREGATION;
    }
    let ext = Box::into_raw(Box::new(Win7PropSheetExt {
        vtbl_init: &INIT_VTBL,
        vtbl_prop: &PROP_VTBL,
        ref_count: AtomicU32::new(1),
        target_exe: String::new(),
    }));
    DLL_REF_COUNT.fetch_add(1, Ordering::Relaxed);
    let hr = ext_query_interface_common(&mut *ext, riid, ppv);
    init_release(ext as *mut c_void);
    hr
}

unsafe extern "system" fn cf_lock_server(_this: *mut c_void, f_lock: BOOL) -> HRESULT {
    if f_lock != FALSE {
        DLL_REF_COUNT.fetch_add(1, Ordering::Relaxed);
    } else {
        DLL_REF_COUNT.fetch_sub(1, Ordering::AcqRel);
    }
    S_OK
}

static CF_VTBL: IClassFactoryVtbl = IClassFactoryVtbl {
    query_interface: cf_qi,
    add_ref: cf_add_ref,
    release: cf_release,
    create_instance: cf_create_instance,
    lock_server: cf_lock_server,
};

#[no_mangle]
pub unsafe extern "system" fn DllMain(
    hinst_dll: HMODULE,
    fdw_reason: u32,
    _lpv_reserved: *mut c_void,
) -> BOOL {
    if fdw_reason == DLL_PROCESS_ATTACH {
        DLL_HINSTANCE = hinst_dll as HINSTANCE;
        DisableThreadLibraryCalls(hinst_dll);
    }
    TRUE
}

#[no_mangle]
pub unsafe extern "system" fn DllGetClassObject(
    rclsid: *const GUID,
    riid: *const GUID,
    ppv: *mut *mut c_void,
) -> HRESULT {
    if ppv.is_null() || rclsid.is_null() || riid.is_null() {
        return E_POINTER;
    }
    *ppv = null_mut();
    if !guid_eq(&*rclsid, &CLSID_WIN7_PROP_SHELL) {
        return CLASS_E_CLASSNOTAVAILABLE;
    }
    let cf = Box::into_raw(Box::new(Win7ClassFactory {
        vtbl: &CF_VTBL,
        ref_count: AtomicU32::new(1),
    }));
    DLL_REF_COUNT.fetch_add(1, Ordering::Relaxed);
    let hr = cf_qi(cf as *mut c_void, riid, ppv);
    cf_release(cf as *mut c_void);
    hr
}

#[no_mangle]
pub extern "system" fn DllCanUnloadNow() -> HRESULT {
    if DLL_REF_COUNT.load(Ordering::Acquire) == 0 {
        S_OK
    } else {
        S_FALSE
    }
}

unsafe fn set_reg_sz(root: HKEY, subkey: &str, name: Option<&str>, value: &str) -> Result<(), u32> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    let st = RegCreateKeyExW(
        root,
        wsub.as_ptr(),
        0,
        null_mut(),
        REG_OPTION_NON_VOLATILE,
        KEY_WRITE,
        null_mut(),
        &mut hkey,
        null_mut(),
    );
    if st != ERROR_SUCCESS {
        return Err(st);
    }
    let wname = name.map(to_wide_null);
    let wval = to_wide_null(value);
    let st2 = RegSetValueExW(
        hkey,
        wname.as_ref().map_or(null(), |v| v.as_ptr()),
        0,
        REG_SZ,
        wval.as_ptr() as *const u8,
        (wval.len() * 2) as u32,
    );
    RegCloseKey(hkey);
    if st2 == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(st2)
    }
}

#[no_mangle]
pub unsafe extern "system" fn DllRegisterServer() -> HRESULT {
    let mut buf = vec![0u16; MAX_PATH as usize];
    let len =
        GetModuleFileNameW(DLL_HINSTANCE as HMODULE, buf.as_mut_ptr(), buf.len() as u32) as usize;
    if len == 0 {
        return E_FAIL;
    }
    let dll_path = String::from_utf16_lossy(&buf[..len]);

    let clsid_key = format!(r"CLSID\\{CLSID_STR}");
    let inproc_key = format!(r"CLSID\\{CLSID_STR}\\InprocServer32");

    if set_reg_sz(HKEY_CLASSES_ROOT, &clsid_key, None, "Win7 Bridge Propiedades").is_err()
        || set_reg_sz(HKEY_CLASSES_ROOT, &inproc_key, None, &dll_path).is_err()
        || set_reg_sz(HKEY_CLASSES_ROOT, &inproc_key, Some("ThreadingModel"), "Apartment").is_err()
        || set_reg_sz(HKEY_CLASSES_ROOT, HANDLER_KEY, None, CLSID_STR).is_err()
        || set_reg_sz(
            HKEY_LOCAL_MACHINE,
            APPROVED_KEY,
            Some(CLSID_STR),
            "Win7 Bridge Propiedades",
        )
        .is_err()
    {
        return E_FAIL;
    }

    S_OK
}

#[no_mangle]
pub unsafe extern "system" fn DllUnregisterServer() -> HRESULT {
    let _ = RegDeleteKeyW(HKEY_CLASSES_ROOT, to_wide_null(HANDLER_KEY).as_ptr());
    let _ = RegDeleteTreeW(
        HKEY_CLASSES_ROOT,
        to_wide_null(&format!(r"CLSID\\{CLSID_STR}")).as_ptr(),
    );

    let mut approved_key: HKEY = null_mut();
    if RegOpenKeyExW(
        HKEY_LOCAL_MACHINE,
        to_wide_null(APPROVED_KEY).as_ptr(),
        0,
        KEY_WRITE,
        &mut approved_key,
    ) == ERROR_SUCCESS
    {
        let _ = RegDeleteValueW(approved_key, to_wide_null(CLSID_STR).as_ptr());
        RegCloseKey(approved_key);
    }

    S_OK
}
`;
}

export function generateInstalarBat(
  manifest: ParsedCargoManifest,
  options: GeneratorOptions
): string {
  const isX86 = options.targetArch === 'i686';
  const triple = isX86 ? 'i686-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  const dllFile = `${manifest.packageName}.dll`;
  const cleanDllTarget =
    options.dllInstallPath.trim() || `C:\\ProgramData\\Win7Bridge\\${dllFile}`;

  const bypassFlagTarget =
    options.bypassFlagPath.trim() || String.raw`C:\ProgramData\Win7Bridge\disable.flag`;
  const pauseStep = options.emergencyPauseMode
    ? `echo 1 > "${bypassFlagTarget}"
echo [AVISO] Modo pausa de emergencia activo ("${bypassFlagTarget}"). Los parches permaneceran inactivos hasta retirar la bandera.`
    : `if exist "${bypassFlagTarget}" del /F /Q "${bypassFlagTarget}" >nul 2>&1
if exist "%DEST_DIR%\\disable.flag" del /F /Q "%DEST_DIR%\\disable.flag" >nul 2>&1
echo [INFO] Interruptor de emergencia (disable.flag): desactivado por defecto (parches listos).`;

  const programFolderResolution = isX86
    ? `if defined ProgramFiles(x86) (
    set "BASE_PROG=%ProgramFiles(x86)%"
) else (
    set "BASE_PROG=%ProgramFiles%"
)`
    : `if defined ProgramW6432 (
    set "BASE_PROG=%ProgramW6432%"
) else if defined ProgramFiles (
    set "BASE_PROG=%ProgramFiles%"
) else if exist "C:\\Program Files" (
    set "BASE_PROG=C:\\Program Files"
) else (
    set "BASE_PROG=C:\\Archivos de programa"
)`;

  const regsvrCmd = isX86
    ? `if exist "%SystemRoot%\\SysWOW64\\regsvr32.exe" (
    set "REGSVR_EXE=%SystemRoot%\\SysWOW64\\regsvr32.exe"
) else (
    set "REGSVR_EXE=%SystemRoot%\\System32\\regsvr32.exe"
)`
    : `set "REGSVR_EXE=%SystemRoot%\\System32\\regsvr32.exe"`;

  return `@echo off
setlocal EnableExtensions EnableDelayedExpansion

:: ============================================================================
:: Instalador local seguro de Win7 Bridge para Windows 7 SP1 (Administrador)
:: Soporta: instalar_win7_bridge.bat [/autoconfig | /reparar-permisos | /desinstalar | /silencioso]
:: ============================================================================

:: 1. Solicitar elevacion a Administrador si no se tiene
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Solicitando permisos de Administrador...
    set "EXTRA_ARGS=%*"
    if defined EXTRA_ARGS (
        powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -ArgumentList '%*' -Verb RunAs" >nul 2>&1
    ) else (
        powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs" >nul 2>&1
    )
    if %errorlevel% neq 0 (
        echo [Error] No se pudo elevar automaticamente. Haz clic derecho -^> Ejecutar como administrador.
        pause
        exit /b 1
    )
    exit /b 0
)

${programFolderResolution}
if defined ProgramData (
    set "BASE_DATA=%ProgramData%"
) else (
    set "BASE_DATA=C:\\ProgramData"
)

set "DEST_DIR=%BASE_PROG%\\Win7Bridge"
set "VIRTUAL_ROOT=%DEST_DIR%\\vista_virtual"
set "CAJA_ROOT=%DEST_DIR%\\caja"
set "DATA_DIR=%BASE_DATA%\\Win7Bridge"
set "BACKUP_ROOT=%DATA_DIR%\\backups"
set "LOG_DIR=%DATA_DIR%\\logs"
set "APPINIT_DLL=${cleanDllTarget}"
set "SRC_DIR=%~dp0"
${regsvrCmd}

set "STAMP=manual"
for /f "tokens=2 delims==" %%a in ('wmic os get localdatetime /value 2^>nul ^| find "="') do set "DT=%%a"
if defined DT set "STAMP=!DT:~0,8!_!DT:~8,6!"
set "BACKUP_SNAPSHOT=%BACKUP_ROOT%\\backup_!STAMP!"
set "SCAN_LOG=%LOG_DIR%\\escaneo_!STAMP!.log"

:: Bloqueo estricto contra rutas del sistema Windows
echo "%DEST_DIR%" | findstr /I /C:"\\Windows\\" >nul && goto :RUTA_SISTEMA_BLOQUEADA
echo "%VIRTUAL_ROOT%" | findstr /I /C:"\\Windows\\" >nul && goto :RUTA_SISTEMA_BLOQUEADA
echo "%CAJA_ROOT%" | findstr /I /C:"\\Windows\\" >nul && goto :RUTA_SISTEMA_BLOQUEADA
echo "%DATA_DIR%" | findstr /I /C:"\\Windows\\" >nul && goto :RUTA_SISTEMA_BLOQUEADA
echo "%APPINIT_DLL%" | findstr /I /C:"\\Windows\\" >nul && goto :RUTA_SISTEMA_BLOQUEADA

if /I "%~1"=="/desinstalar" goto :DESINSTALAR
if /I "%~1"=="/reparar-permisos" goto :APLICAR_PERMISOS

echo ==================================================
echo   Instalador Local - Win7 Bridge (Windows 7 x64)
echo ==================================================
echo Origen  : "%SRC_DIR%"
echo Destino : "%DEST_DIR%"
echo Espejo  : "%VIRTUAL_ROOT%"
echo Caja    : "%CAJA_ROOT%"
echo Datos   : "%DATA_DIR%"
echo Respaldo: "%BACKUP_SNAPSHOT%"
echo.

:: 2. Crear respaldo de instalacion previa si existe
if not exist "%DATA_DIR%" mkdir "%DATA_DIR%" >nul 2>&1
if not exist "%BACKUP_ROOT%" mkdir "%BACKUP_ROOT%" >nul 2>&1
if not exist "%LOG_DIR%" mkdir "%LOG_DIR%" >nul 2>&1

if exist "%DEST_DIR%" (
    echo Creando respaldo de la instalacion anterior...
    mkdir "%BACKUP_SNAPSHOT%" >nul 2>&1
    xcopy "%DEST_DIR%\\*" "%BACKUP_SNAPSHOT%\\" /E /I /Y >nul 2>&1
)

:: 3. Crear estructura de carpetas en Program Files / Archivos de programa
mkdir "%DEST_DIR%" >nul 2>&1
mkdir "%DEST_DIR%\\backups" >nul 2>&1
mkdir "%DEST_DIR%\\config" >nul 2>&1
mkdir "%DEST_DIR%\\fonts" >nul 2>&1
mkdir "%DEST_DIR%\\lanzadores" >nul 2>&1
mkdir "%DEST_DIR%\\logs" >nul 2>&1
mkdir "%DEST_DIR%\\perfiles" >nul 2>&1
mkdir "%DEST_DIR%\\cuarentena" >nul 2>&1
mkdir "%DATA_DIR%\\config" >nul 2>&1
mkdir "%CAJA_ROOT%" >nul 2>&1
mkdir "%VIRTUAL_ROOT%" >nul 2>&1
mkdir "%VIRTUAL_ROOT%\\Windows" >nul 2>&1
mkdir "%VIRTUAL_ROOT%\\Windows\\System32" >nul 2>&1
mkdir "%VIRTUAL_ROOT%\\Windows\\SysWOW64" >nul 2>&1
mkdir "%VIRTUAL_ROOT%\\Apps" >nul 2>&1

:: 4. Copiar binarios desde raiz del script, .\build o target\...\release
set "COPIADO_DLL=0"
for %%F in (win7_agente_local.exe ${dllFile}) do (
    if exist "%SRC_DIR%%%F" (
        copy /Y "%SRC_DIR%%%F" "%DEST_DIR%\\%%F" >nul
        echo Copiado: %%F
        if /I "%%F"=="${dllFile}" set "COPIADO_DLL=1"
    ) else if exist "%SRC_DIR%build\\%%F" (
        copy /Y "%SRC_DIR%build\\%%F" "%DEST_DIR%\\%%F" >nul
        echo Copiado desde build: %%F
        if /I "%%F"=="${dllFile}" set "COPIADO_DLL=1"
    ) else if exist "%SRC_DIR%target\\${triple}\\release\\%%F" (
        copy /Y "%SRC_DIR%target\\${triple}\\release\\%%F" "%DEST_DIR%\\%%F" >nul
        echo Copiado desde release: %%F
        if /I "%%F"=="${dllFile}" set "COPIADO_DLL=1"
    ) else (
        echo [Aviso] No se encontro %%F en el origen, .\build ni target\\${triple}\\release.
    )
)

if exist "%SRC_DIR%win7_prop_shell.dll" (
    copy /Y "%SRC_DIR%win7_prop_shell.dll" "%DEST_DIR%\\win7_prop_shell.dll" >nul
    echo Copiado: win7_prop_shell.dll
) else if exist "%SRC_DIR%build\\win7_prop_shell.dll" (
    copy /Y "%SRC_DIR%build\\win7_prop_shell.dll" "%DEST_DIR%\\win7_prop_shell.dll" >nul
    echo Copiado desde build: win7_prop_shell.dll
) else if exist "%SRC_DIR%win7_prop_shell\\target\\${triple}\\release\\win7_prop_shell.dll" (
    copy /Y "%SRC_DIR%win7_prop_shell\\target\\${triple}\\release\\win7_prop_shell.dll" "%DEST_DIR%\\win7_prop_shell.dll" >nul
    echo Copiado desde win7_prop_shell release: win7_prop_shell.dll
) else (
    echo [Aviso] No se encontro win7_prop_shell.dll todavia.
)

if "!COPIADO_DLL!"=="1" (
    for %%D in ("%APPINIT_DLL%") do (
        if not exist "%%~dpD" mkdir "%%~dpD" >nul 2>&1
    )
    copy /Y "%DEST_DIR%\\${dllFile}" "%APPINIT_DLL%" >nul
    echo Copiado para AppInit_DLLs ^(sin espacios^): "%APPINIT_DLL%"
) else (
    echo [Aviso] ${dllFile} aun no compilada; compila con: cargo build --release --target ${triple}
)

:: 5. Configurar interruptor de emergencia en %DATA_DIR% (sin bloquear por defecto salvo modo pausa)
${pauseStep}

:: 6. Registrar win7_prop_shell.dll si ya esta disponible
if exist "%DEST_DIR%\\win7_prop_shell.dll" (
    echo Registrando extension de propiedades en el Explorador...
    "%REGSVR_EXE%" /s "%DEST_DIR%\\win7_prop_shell.dll"
)

:APLICAR_PERMISOS
:: 7. Permisos controlados con SIDs universales (validos en Windows 7 en español e ingles):
:: *S-1-5-18 = SYSTEM (Full), *S-1-5-32-544 = Administradores (Full), *S-1-5-32-545 = Usuarios (Lectura/Ejecucion)
if exist "%DEST_DIR%" (
    icacls "%DEST_DIR%" /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-32-545:(OI)(CI)RX" /Q >nul
    for %%S in (config logs perfiles caja) do (
        if exist "%DEST_DIR%\\%%S" icacls "%DEST_DIR%\\%%S" /grant:r "*S-1-5-32-545:(OI)(CI)M" /Q >nul
    )
    attrib -R -H "%DEST_DIR%\\*" /S /D >nul 2>&1
)
if exist "%DATA_DIR%" (
    icacls "%DATA_DIR%" /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-32-545:(OI)(CI)RX" /Q >nul
    for %%S in (config logs perfiles) do (
        if not exist "%DATA_DIR%\\%%S" mkdir "%DATA_DIR%\\%%S" >nul 2>&1
        icacls "%DATA_DIR%\\%%S" /grant:r "*S-1-5-32-545:(OI)(CI)M" /Q >nul
    )
    attrib -R -H "%DATA_DIR%\\*" /S /D >nul 2>&1
)
if /I "%~1"=="/reparar-permisos" (
    echo [OK] Permisos y atributos verificados de forma segura en "%DEST_DIR%" y "%DATA_DIR%".
    if /I not "%~2"=="/silencioso" pause
    endlocal
    exit /b 0
)

if exist "%SRC_DIR%assets\\fonts\\*.ttf" (
    copy /Y "%SRC_DIR%assets\\fonts\\*.ttf" "%DEST_DIR%\\fonts\\" >nul 2>&1
    echo Fuentes de emojis y simbolos copiadas desde assets\\fonts.
) else if exist "%SRC_DIR%fonts\\*.ttf" (
    copy /Y "%SRC_DIR%fonts\\*.ttf" "%DEST_DIR%\\fonts\\" >nul 2>&1
    echo Fuentes de emojis y simbolos copiadas desde fonts.
)

:: 8. Ejecutar win7_agente_local.exe para preparar, instalar fuentes, respaldar drivers y escanear programas
if exist "%DEST_DIR%\\win7_agente_local.exe" (
    if /I "%~1"=="/sin-escaneo" (
        "%DEST_DIR%\\win7_agente_local.exe" preparar
        "%DEST_DIR%\\win7_agente_local.exe" auto-instalar-fuentes
        "%DEST_DIR%\\win7_agente_local.exe" base-lista
    ) else (
        echo.
        echo Ejecutando escaneo automatico de programas, instalacion de fuentes y base-lista...
        ^(
            "%DEST_DIR%\\win7_agente_local.exe" preparar
            "%DEST_DIR%\\win7_agente_local.exe" auto-instalar-fuentes
            "%DEST_DIR%\\win7_agente_local.exe" respaldo-drivers
            "%DEST_DIR%\\win7_agente_local.exe" auto
            "%DEST_DIR%\\win7_agente_local.exe" base-lista
        ^) > "%SCAN_LOG%" 2>&1
        set "SCAN_ERR=!errorlevel!"
        type "%SCAN_LOG%"
        if exist "%DEST_DIR%\\logs" copy /Y "%SCAN_LOG%" "%DEST_DIR%\\logs\\escaneo_!STAMP!.log" >nul 2>&1
        if !SCAN_ERR! neq 0 (
            echo [Aviso] win7_agente_local.exe devolvio codigo !SCAN_ERR!. Revisa "%SCAN_LOG%".
        ) else (
            echo Escaneo completado. Log guardado en: "%SCAN_LOG%"
        )
    )
) else (
    echo.
    echo [Aviso] No se encontro "%DEST_DIR%\\win7_agente_local.exe"; se omitio el escaneo automatico.
)

echo.
echo [OK] Proceso finalizado en "%DEST_DIR%".
echo [INFO] Respaldos y logs en "%DATA_DIR%".
echo [INFO] Activar AppInit_DLLs: "%DEST_DIR%\\win7_agente_local.exe" activar "%APPINIT_DLL%"
echo [SEGURIDAD] Revertir en cualquier momento: pausar ^| restaurar ^| instalar_win7_bridge.bat /desinstalar
if /I not "%~1"=="/silencioso" pause
endlocal
exit /b 0

:DESINSTALAR
if exist "%DEST_DIR%\\win7_agente_local.exe" (
    "%DEST_DIR%\\win7_agente_local.exe" restaurar
)
if exist "%DEST_DIR%\\win7_prop_shell.dll" (
    "%REGSVR_EXE%" /u /s "%DEST_DIR%\\win7_prop_shell.dll"
)
if exist "%DEST_DIR%" rmdir /S /Q "%DEST_DIR%"
echo [OK] Win7 Bridge desinstalado de "%DEST_DIR%" ^(los respaldos en "%DATA_DIR%" se conservan por seguridad^).
if /I not "%~2"=="/silencioso" pause
endlocal
exit /b 0

:RUTA_SISTEMA_BLOQUEADA
echo [ERROR] Por seguridad de Windows 7, no se permite instalar ni modificar permisos dentro de la carpeta del sistema Windows.
pause
endlocal
exit /b 1
`;
}

export function generateGuardiaEstabilidadRs(options: GeneratorOptions): string {
  const cleanBypassPath = escapeRustRawString(
    options.bypassFlagPath.trim() || String.raw`C:\ProgramData\Win7Bridge\disable.flag`
  );

  const criticosDefault = [
    'csrss.exe',
    'winlogon.exe',
    'lsass.exe',
    'services.exe',
    'dwm.exe',
    'smss.exe',
    'explorer.exe',
    'svchost.exe',
    'wininit.exe',
  ];
  const mergedCriticos = Array.from(
    new Set([
      ...criticosDefault,
      ...options.blockedProcesses.map((p) => p.trim().toLowerCase()).filter(Boolean),
    ])
  );
  const blocklistLiteral = mergedCriticos
    .map((p) => `    "${escapeRustRawString(p)}",`)
    .join('\n');

  const logCheckBypass = options.includeBypassFlag ? 'true' : 'false';
  const guardEnabled = options.includeSystemProcessGuard ? 'true' : 'false';

  return `use core::ffi::c_void;
use std::env;
use std::ffi::OsString;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::os::windows::ffi::OsStringExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicPtr, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use windows_sys::Win32::Foundation::{
    BOOL, FALSE, HANDLE, HMODULE, INVALID_HANDLE_VALUE, MAX_PATH, TRUE,
};
use windows_sys::Win32::System::LibraryLoader::{
    GetModuleFileNameW, GetModuleHandleW, GetProcAddress, LoadLibraryW,
};

const BYPASS_FLAG_PATH: &str = r"${cleanBypassPath}";
const VERIFICAR_BYPASS_EN_DISCO: bool = ${logCheckBypass};
const GUARDIA_PROCESOS_ACTIVA: bool = ${guardEnabled};
const INVALID_ATTRS: u32 = u32::MAX;
const TH32CS_SNAPPROCESS_FLAG: u32 = 0x0000_0002;

const PROCESOS_BLOQUEADOS: &[&str] = &[
${blocklistLiteral}
];

const ANTITRAMPAS_KERNEL_INCOMPATIBLES: &[&str] = &[
    "vgtray.exe",
    "vgc.exe",
    "valorant.exe",
    "valorant-win64-shipping.exe",
    "leagueclient.exe",
    "league of legends.exe",
    "easyanticheat.exe",
    "easyanticheat_eos.exe",
    "beservice.exe",
    "bedaisy.exe",
    "battleye.exe",
    "faceitclient.exe",
    "xhunter1.exe",
];

// UTF-16 "kernel32.dll\\0" y "ntdll.dll\\0"
const KERNEL32_W: [u16; 13] = [
    b'k' as u16, b'e' as u16, b'r' as u16, b'n' as u16, b'e' as u16, b'l' as u16,
    b'3' as u16, b'2' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];
const NTDLL_W: [u16; 10] = [
    b'n' as u16, b't' as u16, b'd' as u16, b'l' as u16, b'l' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

static LOG_EXCLUSION_EMITIDO: AtomicBool = AtomicBool::new(false);
static MODULE_HANDLE_RAW: AtomicPtr<c_void> = AtomicPtr::new(core::ptr::null_mut());

#[repr(C)]
struct ProcessBasicInformationBridge {
    reserved1: *mut c_void,
    peb_base_address: *mut c_void,
    reserved2: [*mut c_void; 2],
    unique_process_id: usize,
    inherited_from_unique_process_id: usize,
}

#[repr(C)]
struct ProcessEntry32WBridge {
    dw_size: u32,
    cnt_usage: u32,
    th32_process_id: u32,
    th32_default_heap_id: usize,
    th32_module_id: u32,
    cnt_threads: u32,
    th32_parent_process_id: u32,
    pc_pri_class_base: i32,
    dw_flags: u32,
    sz_exe_file: [u16; 260],
}

pub fn registrar_hmodule_actual(hmod: HMODULE) {
    MODULE_HANDLE_RAW.store(hmod as *mut c_void, Ordering::Release);
}

pub fn obtener_ruta_dll_propia() -> Option<String> {
    let raw = MODULE_HANDLE_RAW.load(Ordering::Acquire);
    if raw.is_null() {
        return None;
    }
    unsafe {
        let mut buf = vec![0u16; MAX_PATH as usize];
        let mut len = GetModuleFileNameW(raw as HMODULE, buf.as_mut_ptr(), buf.len() as u32) as usize;
        if len >= buf.len() {
            buf = vec![0u16; 32768];
            len = GetModuleFileNameW(raw as HMODULE, buf.as_mut_ptr(), buf.len() as u32) as usize;
        }
        if len == 0 || len >= buf.len() {
            return None;
        }
        Some(OsString::from_wide(&buf[..len]).to_string_lossy().replace('/', "\\\\"))
    }
}

pub fn a_utf16_nulo(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(core::iter::once(0)).collect()
}

#[inline]
pub unsafe fn resolver_modulo_fn<T>(module_name: *const u16, proc_name: &[u8]) -> Option<T> {
    let hmod = GetModuleHandleW(module_name);
    if hmod.is_null() {
        return None;
    }
    let addr = GetProcAddress(hmod, proc_name.as_ptr());
    addr.map(|p| core::mem::transmute_copy(&p))
}

#[inline]
pub unsafe fn resolver_con_carga_fn<T>(module_name: *const u16, proc_name: &[u8]) -> Option<T> {
    let mut hmod = GetModuleHandleW(module_name);
    if hmod.is_null() {
        hmod = LoadLibraryW(module_name);
    }
    if hmod.is_null() {
        return None;
    }
    let addr = GetProcAddress(hmod, proc_name.as_ptr());
    addr.map(|p| core::mem::transmute_copy(&p))
}

#[inline]
pub unsafe fn resolver_kernel32_fn<T>(proc_name: &[u8]) -> Option<T> {
    resolver_modulo_fn::<T>(KERNEL32_W.as_ptr(), proc_name)
}

unsafe fn archivo_existe_win32(ruta: &Path) -> bool {
    let w = a_utf16_nulo(&ruta.to_string_lossy());
    type GetAttrsFn = unsafe extern "system" fn(*const u16) -> u32;
    if let Some(get_attrs) = resolver_kernel32_fn::<GetAttrsFn>(b"GetFileAttributesW\\0") {
        get_attrs(w.as_ptr()) != INVALID_ATTRS
    } else {
        ruta.exists()
    }
}

pub fn puente_encendido() -> bool {
    if !VERIFICAR_BYPASS_EN_DISCO {
        return true;
    }

    unsafe {
        if archivo_existe_win32(Path::new(BYPASS_FLAG_PATH)) {
            return false;
        }
        if let Some(prog_data) = env::var_os("ProgramData") {
            let p = PathBuf::from(prog_data).join("Win7Bridge").join("disable.flag");
            if archivo_existe_win32(&p) {
                return false;
            }
        }
        if let Some(prog_files) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
            let p = PathBuf::from(prog_files).join("Win7Bridge").join("disable.flag");
            if archivo_existe_win32(&p) {
                return false;
            }
        }
        if archivo_existe_win32(Path::new(r"C:\\Program Files\\Win7Bridge\\disable.flag")) {
            return false;
        }
    }

    true
}

pub fn obtener_ruta_proceso_actual() -> Option<String> {
    unsafe {
        let mut buf = vec![0u16; MAX_PATH as usize];
        let mut len = GetModuleFileNameW(
            core::ptr::null_mut(),
            buf.as_mut_ptr(),
            buf.len() as u32,
        ) as usize;

        if len >= buf.len() {
            buf = vec![0u16; 32768];
            len = GetModuleFileNameW(
                core::ptr::null_mut(),
                buf.as_mut_ptr(),
                buf.len() as u32,
            ) as usize;
        }

        if len == 0 || len >= buf.len() {
            return None;
        }

        Some(
            OsString::from_wide(&buf[..len])
                .to_string_lossy()
                .replace('/', "\\\\")
                .to_lowercase(),
        )
    }
}

pub fn obtener_nombre_exe_actual() -> String {
    obtener_ruta_proceso_actual()
        .and_then(|r| {
            Path::new(r.strip_prefix(r"\\\\?\\").unwrap_or(&r))
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.to_lowercase())
        })
        .unwrap_or_else(|| "desconocido.exe".to_string())
}

pub fn es_ruta_protegida_windows(ruta_normalizada: &str) -> bool {
    let limpia = ruta_normalizada
        .trim()
        .trim_matches('"')
        .replace('/', "\\\\")
        .to_lowercase();
    let sin_prefijo = limpia.strip_prefix(r"\\\\?\\").unwrap_or(&limpia);
    sin_prefijo == r"c:\\windows"
        || sin_prefijo.starts_with(r"c:\\windows\\")
        || sin_prefijo.contains(r"\\windows\\system32\\")
        || sin_prefijo.contains(r"\\windows\\syswow64\\")
        || sin_prefijo.contains(r"\\windows\\winsxs\\")
}

pub fn es_archivo_nucleo_protegido(ruta: &str) -> bool {
    let lower = ruta
        .trim()
        .trim_matches('"')
        .replace('/', "\\\\")
        .to_lowercase();
    let nombre = Path::new(lower.strip_prefix(r"\\\\?\\").unwrap_or(&lower))
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    matches!(
        nombre,
        "ntoskrnl.exe" | "ntkrnlpa.exe" | "hal.dll" | "winload.exe" | "winload.efi"
    ) || nombre.ends_with(".sys")
        || lower.contains(r"\\windows\\system32\\drivers\\")
}

pub fn es_objetivo_seguro_para_puente(ruta_objetivo: &str) -> bool {
    let limpia = ruta_objetivo
        .trim()
        .trim_matches('"')
        .replace('/', "\\\\")
        .to_lowercase();
    let normalizada = limpia.strip_prefix(r"\\\\?\\").unwrap_or(&limpia);
    if normalizada.is_empty() {
        return false;
    }

    if es_archivo_nucleo_protegido(normalizada) {
        registrar_evento_bridge(
            "AVISO",
            "guardia_estabilidad",
            &format!("Bloqueado intento de puente sobre archivo del núcleo: {normalizada}"),
        );
        return false;
    }

    if GUARDIA_PROCESOS_ACTIVA && es_ruta_protegida_windows(normalizada) {
        return false;
    }

    if let Some(nombre_archivo) = Path::new(normalizada).file_name().and_then(|n| n.to_str()) {
        if GUARDIA_PROCESOS_ACTIVA && PROCESOS_BLOQUEADOS.contains(&nombre_archivo) {
            return false;
        }
        if ANTITRAMPAS_KERNEL_INCOMPATIBLES.contains(&nombre_archivo) {
            registrar_evento_bridge(
                "AVISO",
                "guardia_estabilidad",
                &format!("Proceso hijo excluido automáticamente por antitrampa kernel: {nombre_archivo}"),
            );
            return false;
        }
    }

    true
}

fn ruta_log_bridge_candidata() -> PathBuf {
    let primaria = PathBuf::from(r"C:\\Program Files\\Win7Bridge\\logs\\bridge.log");
    if let Some(dir) = primaria.parent() {
        if fs::create_dir_all(dir).is_ok()
            && OpenOptions::new().create(true).append(true).open(&primaria).is_ok()
        {
            return primaria;
        }
    }

    if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
        let p = PathBuf::from(pw64).join("Win7Bridge").join("logs").join("bridge.log");
        if let Some(dir) = p.parent() {
            if fs::create_dir_all(dir).is_ok()
                && OpenOptions::new().create(true).append(true).open(&p).is_ok()
            {
                return p;
            }
        }
    }

    let fallback = env::var_os("ProgramData")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\\ProgramData"))
        .join("Win7Bridge")
        .join("logs")
        .join("bridge.log");
    if let Some(dir) = fallback.parent() {
        let _ = fs::create_dir_all(dir);
    }
    fallback
}

pub fn registrar_evento_bridge(nivel: &str, modulo: &str, detalle: &str) {
    let ruta_log = ruta_log_bridge_candidata();
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(ruta_log) {
        let secs = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let pid = std::process::id();
        let exe = obtener_nombre_exe_actual();
        let _ = writeln!(
            file,
            "[ts={secs}][pid={pid}][{exe}][{nivel}][{modulo}] {detalle}"
        );
    }
}

fn pid_padre_actual() -> u32 {
    type GetCurrentProcessFn = unsafe extern "system" fn() -> HANDLE;
    type NtQueryInfoProcFn =
        unsafe extern "system" fn(HANDLE, u32, *mut c_void, u32, *mut u32) -> i32;

    unsafe {
        let (Some(get_cur_proc), Some(nt_query)) = (
            resolver_kernel32_fn::<GetCurrentProcessFn>(b"GetCurrentProcess\\0"),
            resolver_modulo_fn::<NtQueryInfoProcFn>(
                NTDLL_W.as_ptr(),
                b"NtQueryInformationProcess\\0",
            ),
        ) else {
            return 0;
        };

        let mut pbi: ProcessBasicInformationBridge = core::mem::zeroed();
        let mut ret_len: u32 = 0;
        let status = nt_query(
            get_cur_proc(),
            0, // ProcessBasicInformation
            &mut pbi as *mut _ as *mut c_void,
            core::mem::size_of::<ProcessBasicInformationBridge>() as u32,
            &mut ret_len,
        );
        if status >= 0 {
            pbi.inherited_from_unique_process_id as u32
        } else {
            0
        }
    }
}

fn nombre_proceso_por_pid(target_pid: u32) -> String {
    if target_pid == 0 {
        return String::from("sin_padre_o_finalizado");
    }

    type CreateSnapshotFn = unsafe extern "system" fn(u32, u32) -> HANDLE;
    type Process32Fn = unsafe extern "system" fn(HANDLE, *mut ProcessEntry32WBridge) -> BOOL;
    type CloseHandleFn = unsafe extern "system" fn(HANDLE) -> BOOL;

    unsafe {
        let (Some(create_snap), Some(first_fn), Some(next_fn), Some(close_fn)) = (
            resolver_kernel32_fn::<CreateSnapshotFn>(b"CreateToolhelp32Snapshot\\0"),
            resolver_kernel32_fn::<Process32Fn>(b"Process32FirstW\\0"),
            resolver_kernel32_fn::<Process32Fn>(b"Process32NextW\\0"),
            resolver_kernel32_fn::<CloseHandleFn>(b"CloseHandle\\0"),
        ) else {
            return String::from("desconocido");
        };

        let snap = create_snap(TH32CS_SNAPPROCESS_FLAG, 0);
        if snap == INVALID_HANDLE_VALUE || snap.is_null() {
            return String::from("desconocido");
        }

        let mut entry: ProcessEntry32WBridge = core::mem::zeroed();
        entry.dw_size = core::mem::size_of::<ProcessEntry32WBridge>() as u32;

        let mut encontrado = String::from("desconocido");
        if first_fn(snap, &mut entry) != FALSE {
            loop {
                if entry.th32_process_id == target_pid {
                    let end = entry
                        .sz_exe_file
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(entry.sz_exe_file.len());
                    encontrado = OsString::from_wide(&entry.sz_exe_file[..end])
                        .to_string_lossy()
                        .into_owned();
                    break;
                }
                if next_fn(snap, &mut entry) == FALSE {
                    break;
                }
            }
        }

        let _ = close_fn(snap);
        encontrado
    }
}

pub fn registrar_carga_en_log(estado: &str) {
    if !puente_encendido() {
        return;
    }

    let hijo_pid = std::process::id();
    let hijo_nombre = obtener_nombre_exe_actual();
    let padre_pid = pid_padre_actual();
    let padre_nombre = nombre_proceso_por_pid(padre_pid);

    let ruta_log = ruta_log_bridge_candidata();
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(ruta_log) {
        let _ = writeln!(
            file,
            "CARGA DLL | Hijo: {} (PID {}) <- Padre: {} (PID {}) | Estado: {}",
            hijo_nombre, hijo_pid, padre_nombre, padre_pid, estado
        );
    }
}

pub fn evaluar_motivo_exclusion() -> Option<&'static str> {
    if !puente_encendido() {
        return Some("disable.flag activo");
    }

    if let Some(val) = env::var_os("WIN7_BRIDGE_DESACTIVAR_HIJOS") {
        let s = val.to_string_lossy();
        if s == "1" || s.eq_ignore_ascii_case("true") {
            return Some("herencia desactivada por DesactivarHijos=1");
        }
    }

    let Some(ruta) = obtener_ruta_proceso_actual() else {
        return Some("ruta de proceso no resoluble");
    };
    let normalizada = ruta.strip_prefix(r"\\\\?\\").unwrap_or(&ruta);

    if es_archivo_nucleo_protegido(normalizada)
        || (GUARDIA_PROCESOS_ACTIVA && es_ruta_protegida_windows(normalizada))
    {
        return Some("archivo del núcleo o ruta protegida de Windows");
    }

    if let Some(nombre_archivo) = Path::new(normalizada).file_name().and_then(|n| n.to_str()) {
        if GUARDIA_PROCESOS_ACTIVA && PROCESOS_BLOQUEADOS.contains(&nombre_archivo) {
            return Some("proceso crítico del sistema Windows");
        }
        if ANTITRAMPAS_KERNEL_INCOMPATIBLES.contains(&nombre_archivo) {
            if !LOG_EXCLUSION_EMITIDO.swap(true, Ordering::AcqRel) {
                registrar_evento_bridge(
                    "AVISO",
                    "guardia_estabilidad",
                    "Proceso excluido automáticamente por antitrampa a nivel kernel incompatible.",
                );
            }
            return Some("antitrampa a nivel kernel incompatible");
        }
    }

    None
}

pub fn debe_activar_compatibilidad() -> bool {
    evaluar_motivo_exclusion().is_none()
}

#[no_mangle]
pub unsafe extern "system" fn Win7BridgeEstadoActivo() -> BOOL {
    if debe_activar_compatibilidad() {
        TRUE
    } else {
        FALSE
    }
}
`;
}

export function generateVersionBridgeRs(options: GeneratorOptions): string {
  const hookInitNote =
    options.includeNtdllHookStub || options.enableVirtualView ? 'true' : 'false';
  const virtualViewDefault = options.enableVirtualView ? 'true' : 'false';
  const strongReportDefault = options.virtualViewTarget === 'win11_23h2' ? 'true' : 'false';
  const redirectDefault = options.virtualRedirectResources ? 'true' : 'false';
  const disableChildrenDefault = options.inheritToChildProcesses ? 'false' : 'true';

  return `use crate::guardia_estabilidad::{
    a_utf16_nulo, debe_activar_compatibilidad, obtener_nombre_exe_actual,
    obtener_ruta_proceso_actual, puente_encendido, registrar_evento_bridge,
    resolver_con_carga_fn, resolver_kernel32_fn, resolver_modulo_fn,
};
use core::ffi::c_void;
use core::mem::size_of;
use std::env;
use std::fs;
use std::path::PathBuf;
use std::sync::OnceLock;
use windows_sys::Win32::Foundation::{BOOL, FALSE, TRUE};

const HKEY_CURRENT_USER_RAW: isize = 0x8000_0001u32 as i32 as isize;
const KEY_READ_ACCESS: u32 = 0x20019;
const REG_DWORD_TYPE: u32 = 4;
const ERROR_SUCCESS_U32: u32 = 0;
const HABILITAR_TRADUCCION_VERSION: bool = ${hookInitNote};
const VISTA_VIRTUAL_POR_DEFECTO: bool = ${virtualViewDefault};
const REPORTE_FUERTE_POR_DEFECTO: bool = ${strongReportDefault};
const REDIRIGIR_RUTAS_POR_DEFECTO: bool = ${redirectDefault};
const DESACTIVAR_HIJOS_POR_DEFECTO: bool = ${disableChildrenDefault};

const APPS_BASE_SUBKEY: &str = r"Software\\Win7Bridge\\Apps";

// UTF-16 "ntdll.dll\\0"
const NTDLL_W: [u16; 10] = [
    b'n' as u16, b't' as u16, b'd' as u16, b'l' as u16, b'l' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

// UTF-16 "advapi32.dll\\0"
const ADVAPI32_W: [u16; 13] = [
    b'a' as u16, b'd' as u16, b'v' as u16, b'a' as u16, b'p' as u16, b'i' as u16,
    b'3' as u16, b'2' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

#[derive(Debug, Clone, Copy)]
pub struct AjustesIdentidadExe {
    pub habilitado: bool,
    pub reportar_win10: bool,
    pub reporte_fuerte: bool,
    pub vista_virtual: bool,
    pub redirigir_rutas: bool,
    pub desactivar_hijos: bool,
    pub modo_caja: bool,
}

impl Default for AjustesIdentidadExe {
    fn default() -> Self {
        let caja_env = env::var("WIN7_BRIDGE_CAJA")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false);
        Self {
            habilitado: true,
            reportar_win10: HABILITAR_TRADUCCION_VERSION,
            reporte_fuerte: REPORTE_FUERTE_POR_DEFECTO,
            vista_virtual: VISTA_VIRTUAL_POR_DEFECTO,
            redirigir_rutas: REDIRIGIR_RUTAS_POR_DEFECTO,
            desactivar_hijos: DESACTIVAR_HIJOS_POR_DEFECTO,
            modo_caja: caja_env,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct IdentidadVirtualSistema {
    pub major: u32,
    pub minor: u32,
    pub build: u32,
    pub current_version: &'static str,
    pub display_version: &'static str,
    pub release_id: &'static str,
    pub product_name: &'static str,
    pub edition_id: &'static str,
}

pub fn construir_identidad_virtual(ajustes: AjustesIdentidadExe) -> IdentidadVirtualSistema {
    if ajustes.reporte_fuerte {
        IdentidadVirtualSistema {
            major: 10,
            minor: 0,
            build: 22631,
            current_version: "10.0",
            display_version: "23H2",
            release_id: "23H2",
            product_name: "Windows 11 Pro",
            edition_id: "Professional",
        }
    } else {
        IdentidadVirtualSistema {
            major: 10,
            minor: 0,
            build: 19045,
            current_version: "10.0",
            display_version: "22H2",
            release_id: "2009",
            product_name: "Windows 10 Pro",
            edition_id: "Professional",
        }
    }
}

#[repr(C)]
pub struct OsversionInfoWBridge {
    pub dw_os_version_info_size: u32,
    pub dw_major_version: u32,
    pub dw_minor_version: u32,
    pub dw_build_number: u32,
    pub dw_platform_id: u32,
    pub sz_csd_version: [u16; 128],
}

#[repr(C)]
pub struct OsversionInfoExWBridge {
    pub dw_os_version_info_size: u32,
    pub dw_major_version: u32,
    pub dw_minor_version: u32,
    pub dw_build_number: u32,
    pub dw_platform_id: u32,
    pub sz_csd_version: [u16; 128],
    pub w_service_pack_major: u16,
    pub w_service_pack_minor: u16,
    pub w_suite_mask: u16,
    pub w_product_type: u8,
    pub w_reserved: u8,
}

type RegOpenKeyExWFn =
    unsafe extern "system" fn(*mut c_void, *const u16, u32, u32, *mut *mut c_void) -> u32;
type RegQueryValueExWFn =
    unsafe extern "system" fn(*mut c_void, *const u16, *mut u32, *mut u32, *mut u8, *mut u32) -> u32;
type RegCloseKeyFn = unsafe extern "system" fn(*mut c_void) -> u32;

struct RegKeyDrop {
    hkey: *mut c_void,
    close_fn: RegCloseKeyFn,
}

impl Drop for RegKeyDrop {
    fn drop(&mut self) {
        if !self.hkey.is_null() {
            unsafe {
                let _ = (self.close_fn)(self.hkey);
            }
        }
    }
}

static AJUSTES_CACHEADOS: OnceLock<AjustesIdentidadExe> = OnceLock::new();

fn construir_subclave_app(ruta_exe: &str) -> String {
    let normalizada = ruta_exe
        .trim()
        .strip_prefix(r"\\\\?\\")
        .unwrap_or(ruta_exe.trim())
        .to_lowercase();

    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for b in normalizada.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }

    let sanitizada: String = normalizada
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();

    let prefijo: String = sanitizada.chars().take(120).collect();
    format!("{APPS_BASE_SUBKEY}\\\\{prefijo}_{hash:016x}")
}

unsafe fn leer_dword_advapi(
    query_fn: RegQueryValueExWFn,
    hkey: *mut c_void,
    nombre: &str,
) -> Option<u32> {
    let wname = a_utf16_nulo(nombre);
    let mut valor: u32 = 0;
    let mut tipo: u32 = 0;
    let mut tam: u32 = size_of::<u32>() as u32;

    let st = query_fn(
        hkey,
        wname.as_ptr(),
        core::ptr::null_mut(),
        &mut tipo,
        &mut valor as *mut u32 as *mut u8,
        &mut tam,
    );

    if st == ERROR_SUCCESS_U32 && tipo == REG_DWORD_TYPE {
        Some(valor)
    } else {
        None
    }
}

fn normalizar_clave_exe_json(ruta_exe: &str) -> String {
    let limpia = ruta_exe.trim().trim_matches('"').replace('/', "\\\\");
    limpia
        .strip_prefix(r"\\\\?\\")
        .unwrap_or(&limpia)
        .trim()
        .to_lowercase()
}

fn saltar_ws(bytes: &[u8], mut i: usize) -> usize {
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    i
}

fn leer_str_json(bytes: &[u8], i: usize) -> Option<(String, usize)> {
    if bytes.get(i) != Some(&b'"') {
        return None;
    }
    let mut idx = i + 1;
    let mut out = String::new();
    while idx < bytes.len() {
        let b = bytes[idx];
        if b == b'"' {
            return Some((out, idx + 1));
        }
        if b == b'\\\\' {
            idx += 1;
            let esc = *bytes.get(idx)?;
            match esc {
                b'"' => out.push('"'),
                b'\\\\' => out.push('\\\\'),
                b'/' => out.push('/'),
                b'n' => out.push('\\n'),
                b'r' => out.push('\\r'),
                b't' => out.push('\\t'),
                other => out.push(other as char),
            }
            idx += 1;
        } else {
            let s = std::str::from_utf8(&bytes[idx..]).ok()?;
            let ch = s.chars().next()?;
            out.push(ch);
            idx += ch.len_utf8();
        }
    }
    None
}

fn saltar_val_json(bytes: &[u8], mut i: usize) -> Option<usize> {
    i = saltar_ws(bytes, i);
    match *bytes.get(i)? {
        b'"' => leer_str_json(bytes, i).map(|(_, n)| n),
        b'{' | b'[' => {
            let mut depth = 0usize;
            let mut idx = i;
            while idx < bytes.len() {
                match bytes[idx] {
                    b'"' => {
                        let (_, next) = leer_str_json(bytes, idx)?;
                        idx = next;
                        continue;
                    }
                    b'{' | b'[' => depth += 1,
                    b'}' | b']' => {
                        depth = depth.saturating_sub(1);
                        if depth == 0 {
                            return Some(idx + 1);
                        }
                    }
                    _ => {}
                }
                idx += 1;
            }
            None
        }
        _ => {
            let mut idx = i;
            while idx < bytes.len()
                && !matches!(bytes[idx], b',' | b'}' | b']' | b' ' | b'\\n' | b'\\r' | b'\\t')
            {
                idx += 1;
            }
            Some(idx)
        }
    }
}

fn parsear_ajustes_desde_objeto_json(
    bytes: &[u8],
    mut i: usize,
    base: AjustesIdentidadExe,
) -> Option<(AjustesIdentidadExe, usize)> {
    i = saltar_ws(bytes, i);
    if bytes.get(i) != Some(&b'{') {
        return None;
    }
    i += 1;
    let mut salida = base;

    loop {
        i = saltar_ws(bytes, i);
        if *bytes.get(i)? == b'}' {
            return Some((salida, i + 1));
        }
        let (k, nk) = leer_str_json(bytes, i)?;
        i = saltar_ws(bytes, nk);
        if *bytes.get(i)? != b':' {
            return None;
        }
        i = saltar_ws(bytes, i + 1);

        let leer_bool = |pos: usize| -> Option<(bool, usize)> {
            let p = saltar_ws(bytes, pos);
            if bytes.get(p..p + 4) == Some(b"true") {
                Some((true, p + 4))
            } else if bytes.get(p..p + 5) == Some(b"false") {
                Some((false, p + 5))
            } else {
                None
            }
        };

        match k.as_str() {
            "activo" => {
                let (v, n) = leer_bool(i)?;
                salida.habilitado = v;
                i = n;
            }
            "simular_version" => {
                let (v, n) = leer_bool(i)?;
                salida.reportar_win10 = v;
                i = n;
            }
            "modo_caja" => {
                let (v, n) = leer_bool(i)?;
                salida.modo_caja = v;
                i = n;
            }
            "heredar_hijos" => {
                let (v, n) = leer_bool(i)?;
                salida.desactivar_hijos = !v;
                i = n;
            }
            "reporte_fuerte" => {
                let (v, n) = leer_bool(i)?;
                salida.reporte_fuerte = v;
                i = n;
            }
            _ => i = saltar_val_json(bytes, i)?,
        }

        i = saltar_ws(bytes, i);
        if bytes.get(i) == Some(&b',') {
            i += 1;
        } else if bytes.get(i) == Some(&b'}') {
            return Some((salida, i + 1));
        } else {
            return None;
        }
    }
}

fn cargar_ajustes_desde_perfiles_json(
    ruta_exe: &str,
    base: AjustesIdentidadExe,
) -> Option<AjustesIdentidadExe> {
    let clave_objetivo = normalizar_clave_exe_json(ruta_exe);
    if clave_objetivo.is_empty() {
        return None;
    }
    let mut rutas = vec![PathBuf::from(r"C:\\Program Files\\Win7Bridge\\config\\perfiles.json")];
    if let Some(pd) = env::var_os("ProgramData") {
        rutas.push(PathBuf::from(pd).join("Win7Bridge").join("config").join("perfiles.json"));
    }
    rutas.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge\\config\\perfiles.json"));

    let texto = rutas
        .into_iter()
        .find(|p| p.is_file())
        .and_then(|p| fs::read_to_string(p).ok())?;
    let bytes = texto.trim().as_bytes();
    let mut i = saltar_ws(bytes, 0);
    if bytes.get(i) != Some(&b'{') {
        return None;
    }
    i += 1;
    loop {
        i = saltar_ws(bytes, i);
        if *bytes.get(i)? == b'}' {
            return None;
        }
        let (campo, nk) = leer_str_json(bytes, i)?;
        i = saltar_ws(bytes, nk);
        if *bytes.get(i)? != b':' {
            return None;
        }
        i = saltar_ws(bytes, i + 1);
        if campo == "programas" {
            if bytes.get(i) != Some(&b'{') {
                return None;
            }
            i += 1;
            loop {
                i = saltar_ws(bytes, i);
                if *bytes.get(i)? == b'}' {
                    return None;
                }
                let (clave_raw, nck) = leer_str_json(bytes, i)?;
                i = saltar_ws(bytes, nck);
                if *bytes.get(i)? != b':' {
                    return None;
                }
                i = saltar_ws(bytes, i + 1);
                let (ajustes, next_obj) = parsear_ajustes_desde_objeto_json(bytes, i, base)?;
                if normalizar_clave_exe_json(&clave_raw) == clave_objetivo {
                    return Some(ajustes);
                }
                i = saltar_ws(bytes, next_obj);
                if bytes.get(i) == Some(&b',') {
                    i += 1;
                } else {
                    return None;
                }
            }
        } else {
            i = saltar_val_json(bytes, i)?;
        }
        i = saltar_ws(bytes, i);
        if bytes.get(i) == Some(&b',') {
            i += 1;
        } else {
            return None;
        }
    }
}

fn cargar_ajustes_hkcu_actual() -> AjustesIdentidadExe {
    let mut base = AjustesIdentidadExe::default();
    let Some(ruta_exe) = obtener_ruta_proceso_actual() else {
        return base;
    };

    if let Some(desde_json) = cargar_ajustes_desde_perfiles_json(&ruta_exe, base) {
        return desde_json;
    }

    unsafe {
        let Some(reg_open) =
            resolver_con_carga_fn::<RegOpenKeyExWFn>(ADVAPI32_W.as_ptr(), b"RegOpenKeyExW\\0")
        else {
            return base;
        };
        let Some(reg_query) = resolver_con_carga_fn::<RegQueryValueExWFn>(
            ADVAPI32_W.as_ptr(),
            b"RegQueryValueExW\\0",
        ) else {
            return base;
        };
        let Some(reg_close) =
            resolver_con_carga_fn::<RegCloseKeyFn>(ADVAPI32_W.as_ptr(), b"RegCloseKey\\0")
        else {
            return base;
        };

        let subclave = construir_subclave_app(&ruta_exe);
        let wsub = a_utf16_nulo(&subclave);
        let mut raw_hkey: *mut c_void = core::ptr::null_mut();

        let st = reg_open(
            HKEY_CURRENT_USER_RAW as *mut c_void,
            wsub.as_ptr(),
            0,
            KEY_READ_ACCESS,
            &mut raw_hkey,
        );
        if st != ERROR_SUCCESS_U32 || raw_hkey.is_null() {
            return base;
        }

        let guard = RegKeyDrop {
            hkey: raw_hkey,
            close_fn: reg_close,
        };

        base.habilitado = leer_dword_advapi(reg_query, guard.hkey, "Habilitado").unwrap_or(1) != 0;
        base.reportar_win10 = leer_dword_advapi(reg_query, guard.hkey, "ReportarWin10")
            .unwrap_or(u32::from(base.reportar_win10))
            != 0;
        base.reporte_fuerte = leer_dword_advapi(reg_query, guard.hkey, "ReporteFuerte")
            .unwrap_or(u32::from(base.reporte_fuerte))
            != 0;
        base.vista_virtual = leer_dword_advapi(reg_query, guard.hkey, "VistaVirtual")
            .unwrap_or(u32::from(base.vista_virtual))
            != 0;
        base.redirigir_rutas = leer_dword_advapi(reg_query, guard.hkey, "RedirigirRutas")
            .unwrap_or(u32::from(base.redirigir_rutas))
            != 0;
        base.desactivar_hijos = leer_dword_advapi(reg_query, guard.hkey, "DesactivarHijos")
            .unwrap_or(u32::from(base.desactivar_hijos))
            != 0;
        base.modo_caja = leer_dword_advapi(reg_query, guard.hkey, "ModoCaja")
            .unwrap_or(u32::from(base.modo_caja))
            != 0;
    }

    base
}

pub fn obtener_ajustes_identidad() -> AjustesIdentidadExe {
    *AJUSTES_CACHEADOS.get_or_init(cargar_ajustes_hkcu_actual)
}

#[inline]
pub fn debe_traducir_version() -> Option<AjustesIdentidadExe> {
    if !puente_encendido() || !debe_activar_compatibilidad() {
        return None;
    }
    let ajustes = obtener_ajustes_identidad();
    if ajustes.habilitado && (ajustes.reportar_win10 || ajustes.vista_virtual || ajustes.modo_caja) {
        Some(ajustes)
    } else {
        None
    }
}

pub fn obtener_identidad_virtual_activa() -> Option<IdentidadVirtualSistema> {
    let ajustes = debe_traducir_version()?;
    Some(construir_identidad_virtual(ajustes))
}

pub fn resumen_identidad_activa() -> String {
    if let Some(id) = obtener_identidad_virtual_activa() {
        format!("{} (10.0 Build {})", id.product_name, id.build)
    } else {
        "Windows 7 SP1 nativo (6.1 Build 7601)".to_string()
    }
}

pub unsafe fn aplicar_identidad_win10(
    info: *mut OsversionInfoWBridge,
    ajustes: AjustesIdentidadExe,
) {
    if info.is_null() {
        return;
    }

    let tam = (*info).dw_os_version_info_size;
    if tam < size_of::<OsversionInfoWBridge>() as u32 {
        return;
    }

    let id = construir_identidad_virtual(ajustes);
    (*info).dw_major_version = id.major;
    (*info).dw_minor_version = id.minor;
    (*info).dw_build_number = id.build;
    (*info).dw_platform_id = 2; // VER_PLATFORM_WIN32_NT
    (*info).sz_csd_version.fill(0);

    if tam >= size_of::<OsversionInfoExWBridge>() as u32 {
        let ex = info as *mut OsversionInfoExWBridge;
        (*ex).w_service_pack_major = 0;
        (*ex).w_service_pack_minor = 0;
        if (*ex).w_product_type == 0 {
            (*ex).w_product_type = 1; // VER_NT_WORKSTATION
        }
    }
}

#[cfg(target_arch = "x86_64")]
unsafe fn puntero_peb_actual() -> *const u8 {
    let peb: *const u8;
    core::arch::asm!(
        "mov {}, gs:[0x60]",
        out(reg) peb,
        options(nostack, readonly, preserves_flags)
    );
    peb
}

#[cfg(target_arch = "x86")]
unsafe fn puntero_peb_actual() -> *const u8 {
    let peb: *const u8;
    core::arch::asm!(
        "mov {}, fs:[0x30]",
        out(reg) peb,
        options(nostack, readonly, preserves_flags)
    );
    peb
}

#[cfg(not(any(target_arch = "x86_64", target_arch = "x86")))]
unsafe fn puntero_peb_actual() -> *const u8 {
    core::ptr::null()
}

unsafe fn leer_peb_nativo() -> Option<(u32, u32, u32)> {
    let peb = puntero_peb_actual();
    if peb.is_null() {
        return None;
    }

    #[cfg(target_arch = "x86_64")]
    {
        let major = core::ptr::read_unaligned(peb.add(0x118) as *const u32);
        let minor = core::ptr::read_unaligned(peb.add(0x11C) as *const u32);
        let build = core::ptr::read_unaligned(peb.add(0x120) as *const u16) as u32;
        Some((major, minor, build))
    }
    #[cfg(target_arch = "x86")]
    {
        let major = core::ptr::read_unaligned(peb.add(0x0A4) as *const u32);
        let minor = core::ptr::read_unaligned(peb.add(0x0A8) as *const u32);
        let build = core::ptr::read_unaligned(peb.add(0x0AC) as *const u16) as u32;
        Some((major, minor, build))
    }
    #[cfg(not(any(target_arch = "x86_64", target_arch = "x86")))]
    {
        None
    }
}

pub unsafe fn inicializar_conector_version() {
    if !puente_encendido() {
        return;
    }

    let ajustes = obtener_ajustes_identidad();

    if ajustes.desactivar_hijos {
        type SetEnvWFn = unsafe extern "system" fn(*const u16, *const u16) -> BOOL;
        if let Some(set_env) = resolver_kernel32_fn::<SetEnvWFn>(b"SetEnvironmentVariableW\\0") {
            let var = a_utf16_nulo("WIN7_BRIDGE_DESACTIVAR_HIJOS");
            let val = a_utf16_nulo("1");
            let _ = set_env(var.as_ptr(), val.as_ptr());
        }
    }

    if resolver_modulo_fn::<*const c_void>(NTDLL_W.as_ptr(), b"RtlGetVersion\\0").is_none() {
        registrar_evento_bridge(
            "ERROR",
            "version_bridge",
            "No se pudo localizar ntdll!RtlGetVersion durante la carga inicial.",
        );
        return;
    }

    if !ajustes.habilitado {
        let exe = obtener_nombre_exe_actual();
        registrar_evento_bridge(
            "INFO",
            "version_bridge",
            &format!("Compatibilidad desactivada por perfil guardado para {exe}."),
        );
    }
}

#[no_mangle]
pub unsafe extern "system" fn Win7BridgeLeerPebVersion(
    major: *mut u32,
    minor: *mut u32,
    build: *mut u32,
) -> BOOL {
    if major.is_null() || minor.is_null() || build.is_null() {
        return FALSE;
    }

    let Some((nat_major, nat_minor, nat_build)) = leer_peb_nativo() else {
        return FALSE;
    };

    if let Some(ajustes) = debe_traducir_version() {
        let id = construir_identidad_virtual(ajustes);
        *major = id.major;
        *minor = id.minor;
        *build = id.build;
    } else {
        *major = nat_major;
        *minor = nat_minor;
        *build = nat_build;
    }

    TRUE
}
`;
}

export function generateApiShimsRs(
  shims: Win32ShimSpec[],
  activeFeatures: WindowsSysFeature[],
  options: GeneratorOptions
): string {
  const hasThreading = activeFeatures.includes('Win32_System_Threading');
  const hasSysInfo = activeFeatures.includes('Win32_System_SystemInformation');
  const hasPerf = activeFeatures.includes('Win32_System_Performance');

  const compilableShims = shims.filter((s) => {
    if (!hasThreading && s.requiredFeatures.includes('Win32_System_Threading')) {
      return false;
    }
    if (s.id === 'rtl_get_version' || s.id === 'get_version_ex_w') {
      return false;
    }
    return true;
  });

  const hasId = (id: string) => compilableShims.some((s) => s.id === id);

  const hasPreciseTime = hasId('get_system_time_precise');
  const qpcActive = hasPreciseTime && options.useQpcPreciseTime;
  const hasWait =
    hasId('wait_on_address') ||
    hasId('wake_by_address_single') ||
    hasId('wake_by_address_all');
  const needsFutex = hasWait && hasThreading;
  const hasDpi = hasId('get_dpi_for_window') || hasId('get_dpi_for_system');
  const hasPathCch = hasId('path_cch_combine');
  const hasDiscard = hasId('discard_virtual_memory');
  const hasSetThreadDesc = hasId('set_thread_description');
  const hasGetThreadDesc = hasId('get_thread_description');
  const hasAddDllDir = hasId('add_dll_directory');
  const hasSetDefDllDir = hasId('set_default_dll_directories');
  const hasMitigation = hasId('get_process_mitigation_policy');
  const hasCpuSet = hasId('get_system_cpu_set_information');

  const needsSetLastError =
    hasId('wait_on_address') || hasAddDllDir || hasMitigation || hasCpuSet;
  const needsBool =
    hasId('wait_on_address') || hasSetDefDllDir || hasMitigation || hasCpuSet;
  const needsHandle =
    hasSetThreadDesc || hasGetThreadDesc || hasMitigation || hasCpuSet;

  const foundationTypes = new Set<string>();
  if (needsBool) {
    foundationTypes.add('BOOL');
    foundationTypes.add('FALSE');
    if (hasId('wait_on_address') || hasSetDefDllDir) {
      foundationTypes.add('TRUE');
    }
  }
  if (hasPreciseTime) {
    foundationTypes.add('FILETIME');
  }
  if (needsHandle) {
    foundationTypes.add('HANDLE');
  }
  if (needsSetLastError) {
    foundationTypes.add('SetLastError');
  }

  const usesKernel32Resolver =
    hasPreciseTime ||
    hasWait ||
    hasDiscard ||
    hasSetThreadDesc ||
    hasGetThreadDesc ||
    hasAddDllDir ||
    hasSetDefDllDir ||
    hasMitigation ||
    hasCpuSet;

  const baseGuardiaImports = [
    'debe_activar_compatibilidad',
    'puente_encendido',
    'registrar_evento_bridge',
  ];
  if (usesKernel32Resolver) {
    baseGuardiaImports.push('resolver_kernel32_fn');
  }
  if (hasWait || hasDpi || hasPathCch) {
    baseGuardiaImports.push('resolver_modulo_fn');
  }
  if (hasDpi) {
    baseGuardiaImports.push('resolver_con_carga_fn');
  }

  const imports: string[] = [
    `use crate::guardia_estabilidad::{${baseGuardiaImports.sort().join(', ')}};`,
    'use crate::version_bridge::obtener_ajustes_identidad;',
  ];
  if (needsFutex) {
    imports.push('use core::cell::UnsafeCell;');
  }
  if (needsFutex || qpcActive) {
    const atomics: string[] = [];
    if (needsFutex) atomics.push('AtomicBool');
    if (qpcActive) atomics.push('AtomicI64', 'AtomicU64');
    atomics.push('Ordering');
    imports.push(`use core::sync::atomic::{${atomics.join(', ')}};`);
  }
  if (foundationTypes.size > 0) {
    imports.push(
      `use windows_sys::Win32::Foundation::{${Array.from(foundationTypes).sort().join(', ')}};`
    );
  }
  if (hasSysInfo && hasPreciseTime) {
    imports.push('use windows_sys::Win32::System::SystemInformation::GetSystemTimeAsFileTime;');
  }
  if (qpcActive && hasPerf) {
    imports.push(
      'use windows_sys::Win32::System::Performance::{QueryPerformanceCounter, QueryPerformanceFrequency};'
    );
  }
  if (needsFutex) {
    imports.push(
      'use windows_sys::Win32::System::Threading::{CONDITION_VARIABLE, CRITICAL_SECTION, EnterCriticalSection, InitializeConditionVariable, InitializeCriticalSection, LeaveCriticalSection, SleepConditionVariableCS, WakeAllConditionVariable, WakeConditionVariable};'
    );
  }

  const extraStrings: string[] = [];
  if (hasWait) {
    extraStrings.push(`// UTF-16 "api-ms-win-core-synch-l1-2-0.dll\\0"
const SYNCH_APISET_W: [u16; 33] = [
    b'a' as u16, b'p' as u16, b'i' as u16, b'-' as u16, b'm' as u16, b's' as u16, b'-' as u16,
    b'w' as u16, b'i' as u16, b'n' as u16, b'-' as u16, b'c' as u16, b'o' as u16, b'r' as u16,
    b'e' as u16, b'-' as u16, b's' as u16, b'y' as u16, b'n' as u16, b'c' as u16, b'h' as u16,
    b'-' as u16, b'l' as u16, b'1' as u16, b'-' as u16, b'2' as u16, b'-' as u16, b'0' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

#[inline]
unsafe fn resolve_synch_fn<T>(proc_name: &[u8]) -> Option<T> {
    resolver_modulo_fn::<T>(SYNCH_APISET_W.as_ptr(), proc_name)
        .or_else(|| resolver_kernel32_fn::<T>(proc_name))
}`);
  }
  if (hasDpi) {
    extraStrings.push(`// UTF-16 "user32.dll\\0" y "gdi32.dll\\0"
const USER32_W: [u16; 11] = [
    b'u' as u16, b's' as u16, b'e' as u16, b'r' as u16, b'3' as u16, b'2' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];
const GDI32_W: [u16; 10] = [
    b'g' as u16, b'd' as u16, b'i' as u16, b'3' as u16, b'2' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

unsafe fn leer_dpi_escritorio_gdi() -> u32 {
    type GetDcFn = unsafe extern "system" fn(*mut core::ffi::c_void) -> *mut core::ffi::c_void;
    type ReleaseDcFn =
        unsafe extern "system" fn(*mut core::ffi::c_void, *mut core::ffi::c_void) -> i32;
    type GetDeviceCapsFn = unsafe extern "system" fn(*mut core::ffi::c_void, i32) -> i32;

    let Some(get_dc) = resolver_con_carga_fn::<GetDcFn>(USER32_W.as_ptr(), b"GetDC\\0") else {
        return 96;
    };
    let Some(get_caps) =
        resolver_con_carga_fn::<GetDeviceCapsFn>(GDI32_W.as_ptr(), b"GetDeviceCaps\\0")
    else {
        return 96;
    };
    let hdc = get_dc(core::ptr::null_mut());
    if hdc.is_null() {
        return 96;
    }
    let dpi = get_caps(hdc, 88); // LOGPIXELSX = 88
    if let Some(release_dc) =
        resolver_modulo_fn::<ReleaseDcFn>(USER32_W.as_ptr(), b"ReleaseDC\\0")
    {
        let _ = release_dc(core::ptr::null_mut(), hdc);
    }
    if (96..=480).contains(&dpi) {
        dpi as u32
    } else {
        96
    }
}`);
  }
  if (hasPathCch) {
    extraStrings.push(`// UTF-16 "api-ms-win-core-path-l1-1-0.dll\\0" y "kernelbase.dll\\0"
const PATH_APISET_W: [u16; 32] = [
    b'a' as u16, b'p' as u16, b'i' as u16, b'-' as u16, b'm' as u16, b's' as u16, b'-' as u16,
    b'w' as u16, b'i' as u16, b'n' as u16, b'-' as u16, b'c' as u16, b'o' as u16, b'r' as u16,
    b'e' as u16, b'-' as u16, b'p' as u16, b'a' as u16, b't' as u16, b'h' as u16, b'-' as u16,
    b'l' as u16, b'1' as u16, b'-' as u16, b'1' as u16, b'-' as u16, b'0' as u16, b'.' as u16,
    b'd' as u16, b'l' as u16, b'l' as u16, 0,
];
const KERNELBASE_W: [u16; 15] = [
    b'k' as u16, b'e' as u16, b'r' as u16, b'n' as u16, b'e' as u16, b'l' as u16, b'b' as u16,
    b'a' as u16, b's' as u16, b'e' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

unsafe fn utf16_ptr_to_string(ptr: *const u16) -> String {
    if ptr.is_null() {
        return String::new();
    }
    let mut len = 0usize;
    while len < 32768 && *ptr.add(len) != 0 {
        len += 1;
    }
    String::from_utf16_lossy(core::slice::from_raw_parts(ptr, len))
}`);
  }

  const qpcGlobals = qpcActive
    ? `
static QPC_ANCHOR_COUNTER: AtomicI64 = AtomicI64::new(0);
static QPC_ANCHOR_FILETIME: AtomicU64 = AtomicU64::new(0);
`
    : '';

  const futexSection = needsFutex
    ? `
const BUCKET_COUNT: usize = 64;

#[repr(C)]
struct FutexBucket {
    lock: CRITICAL_SECTION,
    cond: CONDITION_VARIABLE,
}

#[repr(transparent)]
struct SyncBuckets(UnsafeCell<[FutexBucket; BUCKET_COUNT]>);
unsafe impl Sync for SyncBuckets {}

static FUTEX_BUCKETS: SyncBuckets = SyncBuckets(UnsafeCell::new([const {
    FutexBucket {
        lock: unsafe { core::mem::zeroed() },
        cond: unsafe { core::mem::zeroed() },
    }
}; BUCKET_COUNT]));

static BUCKETS_READY: AtomicBool = AtomicBool::new(false);

unsafe fn init_futex_buckets() {
    if !BUCKETS_READY.swap(true, Ordering::AcqRel) {
        let buckets = &mut *FUTEX_BUCKETS.0.get();
        let mut i = 0;
        while i < BUCKET_COUNT {
            InitializeCriticalSection(&raw mut buckets[i].lock);
            InitializeConditionVariable(&raw mut buckets[i].cond);
            i += 1;
        }
    }
}

#[inline]
unsafe fn futex_bucket(address: *const core::ffi::c_void) -> &'static mut FutexBucket {
    init_futex_buckets();
    let idx = ((address as usize) >> 3) & (BUCKET_COUNT - 1);
    &mut (*FUTEX_BUCKETS.0.get())[idx]
}
`
    : '';

  const shimBodies: string[] = [];

  for (const s of compilableShims) {
    if (s.id === 'get_system_time_precise') {
      const baseTimeCall = hasSysInfo
        ? 'GetSystemTimeAsFileTime(&raw mut base_ft);'
        : `type BaseTimeFn = unsafe extern "system" fn(*mut FILETIME);
    if let Some(get_sys_time) = resolver_kernel32_fn::<BaseTimeFn>(b"GetSystemTimeAsFileTime\\0") {
        get_sys_time(&raw mut base_ft);
    } else {
        return;
    }`;

      if (!options.useQpcPreciseTime) {
        const directFallback = hasSysInfo
          ? 'GetSystemTimeAsFileTime(lp_system_time_as_file_time);'
          : `type BaseTimeFn = unsafe extern "system" fn(*mut FILETIME);
    if let Some(get_sys_time) = resolver_kernel32_fn::<BaseTimeFn>(b"GetSystemTimeAsFileTime\\0") {
        get_sys_time(lp_system_time_as_file_time);
    }`;
        shimBodies.push(`#[no_mangle]
pub unsafe extern "system" fn GetSystemTimePreciseAsFileTime(
    lp_system_time_as_file_time: *mut FILETIME,
) {
    if lp_system_time_as_file_time.is_null() {
        return;
    }
    type NativeFn = unsafe extern "system" fn(*mut FILETIME);
    if let Some(func) = resolver_kernel32_fn::<NativeFn>(b"GetSystemTimePreciseAsFileTime\\0") {
        func(lp_system_time_as_file_time);
        return;
    }
    ${directFallback}
}`);
      } else {
        const qpcCalls = hasPerf
          ? `let qpc_ok = QueryPerformanceFrequency(&raw mut freq) != 0
        && freq > 0
        && QueryPerformanceCounter(&raw mut now_qpc) != 0;`
          : `type QpcFn = unsafe extern "system" fn(*mut i64) -> BOOL;
    let qpc_ok = match (
        resolver_kernel32_fn::<QpcFn>(b"QueryPerformanceFrequency\\0"),
        resolver_kernel32_fn::<QpcFn>(b"QueryPerformanceCounter\\0"),
    ) {
        (Some(qpf), Some(qpc)) => qpf(&raw mut freq) != 0 && freq > 0 && qpc(&raw mut now_qpc) != 0,
        _ => false,
    };`;
        shimBodies.push(`#[no_mangle]
pub unsafe extern "system" fn GetSystemTimePreciseAsFileTime(
    lp_system_time_as_file_time: *mut FILETIME,
) {
    if lp_system_time_as_file_time.is_null() {
        return;
    }
    type NativeFn = unsafe extern "system" fn(*mut FILETIME);
    if let Some(func) = resolver_kernel32_fn::<NativeFn>(b"GetSystemTimePreciseAsFileTime\\0") {
        func(lp_system_time_as_file_time);
        return;
    }
    let mut base_ft = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    ${baseTimeCall}
    if !shims_activos_para_proceso() {
        *lp_system_time_as_file_time = base_ft;
        return;
    }

    let mut freq: i64 = 0;
    let mut now_qpc: i64 = 0;
    ${qpcCalls}
    if !qpc_ok {
        *lp_system_time_as_file_time = base_ft;
        return;
    }

    let base_ticks = ((base_ft.dwHighDateTime as u64) << 32) | (base_ft.dwLowDateTime as u64);
    let prev_qpc = QPC_ANCHOR_COUNTER.load(Ordering::Relaxed);
    let prev_ft = QPC_ANCHOR_FILETIME.load(Ordering::Relaxed);

    let precise_ticks = if prev_qpc != 0 && base_ticks.saturating_sub(prev_ft) < 10_000_000 {
        let delta_qpc = (now_qpc - prev_qpc).max(0) as u128;
        let delta_100ns = ((delta_qpc * 10_000_000u128) / (freq as u128)) as u64;
        let interpolated = prev_ft.saturating_add(delta_100ns);
        if interpolated > base_ticks {
            interpolated
        } else {
            QPC_ANCHOR_COUNTER.store(now_qpc, Ordering::Relaxed);
            QPC_ANCHOR_FILETIME.store(base_ticks, Ordering::Relaxed);
            base_ticks
        }
    } else {
        QPC_ANCHOR_COUNTER.store(now_qpc, Ordering::Relaxed);
        QPC_ANCHOR_FILETIME.store(base_ticks, Ordering::Relaxed);
        base_ticks
    };

    (*lp_system_time_as_file_time).dwLowDateTime = (precise_ticks & 0xFFFF_FFFF) as u32;
    (*lp_system_time_as_file_time).dwHighDateTime = (precise_ticks >> 32) as u32;
}`);
      }
      continue;
    }

    if (s.id === 'get_dpi_for_window') {
      shimBodies.push(`#[no_mangle]
pub unsafe extern "system" fn GetDpiForWindow(hwnd: *mut core::ffi::c_void) -> u32 {
    type NativeFn = unsafe extern "system" fn(*mut core::ffi::c_void) -> u32;
    if let Some(func) = resolver_modulo_fn::<NativeFn>(USER32_W.as_ptr(), b"GetDpiForWindow\\0") {
        return func(hwnd);
    }
    if !shims_activos_para_proceso() {
        return 96;
    }
    leer_dpi_escritorio_gdi()
}`);
      continue;
    }

    if (s.id === 'get_dpi_for_system') {
      shimBodies.push(`#[no_mangle]
pub unsafe extern "system" fn GetDpiForSystem() -> u32 {
    type NativeFn = unsafe extern "system" fn() -> u32;
    if let Some(func) = resolver_modulo_fn::<NativeFn>(USER32_W.as_ptr(), b"GetDpiForSystem\\0") {
        return func();
    }
    if !shims_activos_para_proceso() {
        return 96;
    }
    leer_dpi_escritorio_gdi()
}`);
      continue;
    }

    if (s.id === 'path_cch_combine') {
      shimBodies.push(`#[no_mangle]
pub unsafe extern "system" fn PathCchCombine(
    psz_path_out: *mut u16,
    cch_path_out: usize,
    psz_path_in: *const u16,
    psz_more: *const u16,
) -> i32 {
    const E_INVALIDARG_HR: i32 = -2147024809i32; // 0x80070057
    const INSUFFICIENT_BUF_HR: i32 = -2147024774i32; // 0x8007007A

    type NativeFn = unsafe extern "system" fn(*mut u16, usize, *const u16, *const u16) -> i32;
    if let Some(func) = resolver_modulo_fn::<NativeFn>(PATH_APISET_W.as_ptr(), b"PathCchCombine\\0")
        .or_else(|| resolver_modulo_fn::<NativeFn>(KERNELBASE_W.as_ptr(), b"PathCchCombine\\0"))
    {
        return func(psz_path_out, cch_path_out, psz_path_in, psz_more);
    }

    if psz_path_out.is_null() || cch_path_out == 0 || cch_path_out > 32768 {
        return E_INVALIDARG_HR;
    }

    let base_in = utf16_ptr_to_string(psz_path_in).replace('/', "\\\\");
    let more_in = utf16_ptr_to_string(psz_more).replace('/', "\\\\");

    let combinado = if more_in.is_empty() {
        base_in
    } else if more_in.starts_with("\\\\\\\\")
        || (more_in.len() >= 2 && more_in.as_bytes()[1] == b':')
    {
        more_in
    } else if base_in.is_empty() {
        more_in
    } else if more_in.starts_with('\\\\') {
        if let Some(idx) = base_in.find(':') {
            format!("{}{}", &base_in[..=idx], more_in)
        } else {
            more_in
        }
    } else {
        format!("{}\\\\{}", base_in.trim_end_matches('\\\\'), more_in)
    };

    let es_unc = combinado.starts_with("\\\\\\\\");
    let mut prefijo = String::new();
    let mut resto = combinado.as_str();
    if !es_unc && resto.len() >= 2 && resto.as_bytes()[1] == b':' {
        prefijo = resto[..2].to_string();
        resto = &resto[2..];
        if resto.starts_with('\\\\') {
            prefijo.push('\\\\');
        }
    }

    let mut segmentos: Vec<&str> = Vec::new();
    for seg in resto.split('\\\\') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            let _ = segmentos.pop();
        } else {
            segmentos.push(seg);
        }
    }

    let resultado = if es_unc {
        format!("\\\\\\\\{}", segmentos.join("\\\\"))
    } else if prefijo.is_empty() {
        segmentos.join("\\\\")
    } else if prefijo.ends_with('\\\\') {
        format!("{prefijo}{}", segmentos.join("\\\\"))
    } else {
        format!("{prefijo}\\\\{}", segmentos.join("\\\\"))
    };

    let utf16: Vec<u16> = resultado.encode_utf16().collect();
    if utf16.len() + 1 > cch_path_out {
        *psz_path_out = 0;
        return INSUFFICIENT_BUF_HR;
    }

    core::ptr::copy_nonoverlapping(utf16.as_ptr(), psz_path_out, utf16.len());
    *psz_path_out.add(utf16.len()) = 0;
    0 // S_OK
}`);
      continue;
    }

    if (s.id === 'discard_virtual_memory') {
      shimBodies.push(`#[no_mangle]
pub unsafe extern "system" fn DiscardVirtualMemory(
    virtual_address: *mut core::ffi::c_void,
    size: usize,
) -> u32 {
    if virtual_address.is_null() {
        return 87; // ERROR_INVALID_PARAMETER
    }
    type NativeFn = unsafe extern "system" fn(*mut core::ffi::c_void, usize) -> u32;
    if let Some(func) = resolver_kernel32_fn::<NativeFn>(b"DiscardVirtualMemory\\0") {
        return func(virtual_address, size);
    }
    if size == 0 || !shims_activos_para_proceso() {
        return 0;
    }
    type VirtualAllocFn =
        unsafe extern "system" fn(*mut core::ffi::c_void, usize, u32, u32) -> *mut core::ffi::c_void;
    const MEM_RESET_FLAG: u32 = 0x0008_0000;
    const PAGE_NOACCESS_FLAG: u32 = 0x01;
    if let Some(valloc) = resolver_kernel32_fn::<VirtualAllocFn>(b"VirtualAlloc\\0") {
        let _ = valloc(virtual_address, size, MEM_RESET_FLAG, PAGE_NOACCESS_FLAG);
    }
    0
}`);
      continue;
    }

    // Reemplaza resolve_kernel32_fn / resolve_synch_fn locales por los de guardia_estabilidad / api_shims
    shimBodies.push(
      s.rustImpl.replace('resolve_kernel32_fn', 'resolver_kernel32_fn')
    );
  }

  return `${imports.join('\n')}
${extraStrings.length > 0 ? '\n' + extraStrings.join('\n\n') : ''}${qpcGlobals}${futexSection}

#[inline]
fn shims_activos_para_proceso() -> bool {
    puente_encendido() && debe_activar_compatibilidad() && obtener_ajustes_identidad().habilitado
}

pub unsafe fn inicializar_api_shims() {
    ${
      needsFutex
        ? 'init_futex_buckets();'
        : '// Sin cubetas futex requeridas para los shims activos'
    }
    if !puente_encendido() {
        registrar_evento_bridge(
            "INFO",
            "api_shims",
            "Inicialización omitida porque disable.flag está activo.",
        );
    }
}

${shimBodies.join('\n\n')}
`;
}

export function generateVistaVirtualRs(options: GeneratorOptions): string {
  const virtualRootDefault = escapeRustRawString(
    options.virtualViewRoot.trim() || String.raw`C:\Program Files\Win7Bridge\vista_virtual`
  );
  const mirrorEnabled = options.virtualRedirectResources ? 'true' : 'false';
  const virtualEnabled = options.enableVirtualView ? 'true' : 'false';

  return `use crate::guardia_estabilidad::{
    a_utf16_nulo, debe_activar_compatibilidad, es_archivo_nucleo_protegido,
    es_ruta_protegida_windows, obtener_nombre_exe_actual, puente_encendido,
    registrar_evento_bridge, resolver_con_carga_fn, resolver_kernel32_fn, resolver_modulo_fn,
};
use crate::version_bridge::{
    aplicar_identidad_win10, debe_traducir_version, obtener_ajustes_identidad,
    obtener_identidad_virtual_activa, IdentidadVirtualSistema, OsversionInfoWBridge,
};
use core::cell::Cell;
use core::ffi::c_void;
use std::collections::HashMap;
use std::env;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use windows_sys::Win32::Foundation::{BOOL, FALSE, HANDLE, INVALID_HANDLE_VALUE, TRUE};

const HKEY_LOCAL_MACHINE_RAW: isize = 0x8000_0002u32 as i32 as isize;
const ERROR_SUCCESS_U32: u32 = 0;
const ERROR_MORE_DATA_U32: u32 = 234;
const ERROR_INVALID_PARAMETER_U32: u32 = 87;
const REG_SZ_TYPE: u32 = 1;
const REG_DWORD_TYPE: u32 = 4;
const INVALID_ATTRS_U32: u32 = u32::MAX;
const STATUS_INVALID_PARAM_NT: i32 = -1073741811; // 0xC000000D

const VISTA_VIRTUAL_ACTIVA_DEFECTO: bool = ${virtualEnabled};
const REDIRIGIR_RUTAS_DEFECTO: bool = ${mirrorEnabled};
const RAIZ_VISTA_VIRTUAL_DEFECTO: &str = r"${virtualRootDefault}";

// UTF-16 "ntdll.dll\\0" y "advapi32.dll\\0"
const NTDLL_W: [u16; 10] = [
    b'n' as u16, b't' as u16, b'd' as u16, b'l' as u16, b'l' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];
const ADVAPI32_W: [u16; 13] = [
    b'a' as u16, b'd' as u16, b'v' as u16, b'a' as u16, b'p' as u16, b'i' as u16,
    b'3' as u16, b'2' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TipoClaveVirtual {
    CurrentVersion,
}

enum ValorRegistroVirtual {
    Dword(u32),
    Sz(String),
}

static CLAVES_VIRTUALES: OnceLock<Mutex<HashMap<usize, TipoClaveVirtual>>> = OnceLock::new();

thread_local! {
    static EN_HOOK_VISTA: Cell<bool> = const { Cell::new(false) };
}

struct GuardReentradaVista(bool);

impl GuardReentradaVista {
    fn entrar() -> Option<Self> {
        EN_HOOK_VISTA.with(|flag| {
            if flag.get() {
                None
            } else {
                flag.set(true);
                Some(Self(true))
            }
        })
    }
}

impl Drop for GuardReentradaVista {
    fn drop(&mut self) {
        if self.0 {
            EN_HOOK_VISTA.with(|flag| flag.set(false));
        }
    }
}

fn mapa_claves_virtuales() -> &'static Mutex<HashMap<usize, TipoClaveVirtual>> {
    CLAVES_VIRTUALES.get_or_init(|| Mutex::new(HashMap::new()))
}

unsafe fn leer_utf16_opcional(ptr: *const u16) -> Option<String> {
    if ptr.is_null() {
        return None;
    }
    let mut len = 0usize;
    while len < 32768 && *ptr.add(len) != 0 {
        len += 1;
    }
    Some(String::from_utf16_lossy(core::slice::from_raw_parts(ptr, len)))
}

fn tiene_segmentos_padre(ruta: &str) -> bool {
    Path::new(ruta)
        .components()
        .any(|c| matches!(c, Component::ParentDir))
}

pub fn resolver_raiz_vista_virtual() -> PathBuf {
    if let Some(env_root) = env::var_os("WIN7_BRIDGE_VIRTUAL_ROOT") {
        let s = env_root.to_string_lossy().trim().to_string();
        if !s.is_empty() && !tiene_segmentos_padre(&s) && !es_ruta_protegida_windows(&s) {
            return PathBuf::from(s);
        }
    }

    if !RAIZ_VISTA_VIRTUAL_DEFECTO.trim().is_empty()
        && !tiene_segmentos_padre(RAIZ_VISTA_VIRTUAL_DEFECTO)
        && !es_ruta_protegida_windows(RAIZ_VISTA_VIRTUAL_DEFECTO)
    {
        return PathBuf::from(RAIZ_VISTA_VIRTUAL_DEFECTO);
    }

    let base_prog = env::var_os("ProgramW6432")
        .or_else(|| env::var_os("ProgramFiles"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\\Program Files"));
    base_prog.join("Win7Bridge").join("vista_virtual")
}

unsafe fn native_archivo_existe(ruta: &Path) -> bool {
    let w = a_utf16_nulo(&ruta.to_string_lossy());
    type GetAttrsFn = unsafe extern "system" fn(*const u16) -> u32;
    if let Some(native_attrs) = resolver_kernel32_fn::<GetAttrsFn>(b"GetFileAttributesW\\0") {
        native_attrs(w.as_ptr()) != INVALID_ATTRS_U32
    } else {
        false
    }
}

fn vista_virtual_redirige_rutas() -> bool {
    if !VISTA_VIRTUAL_ACTIVA_DEFECTO && !obtener_ajustes_identidad().vista_virtual {
        return false;
    }
    if !puente_encendido() || !debe_activar_compatibilidad() {
        return false;
    }
    let ajustes = obtener_ajustes_identidad();
    ajustes.habilitado && ajustes.vista_virtual && (REDIRIGIR_RUTAS_DEFECTO || ajustes.redirigir_rutas)
}

unsafe fn resolver_ruta_virtual_segura(ruta_original: &str) -> Option<PathBuf> {
    if !vista_virtual_redirige_rutas() {
        return None;
    }

    let limpia = ruta_original.trim().trim_matches('"').replace('/', "\\\\");
    if limpia.is_empty() || tiene_segmentos_padre(&limpia) {
        return None;
    }

    let sin_prefijo = limpia.strip_prefix(r"\\\\?\\").unwrap_or(&limpia);
    let lower = sin_prefijo.to_lowercase();

    if es_archivo_nucleo_protegido(&lower) {
        return None;
    }

    let raiz = resolver_raiz_vista_virtual();
    let raiz_lower = raiz.to_string_lossy().replace('/', "\\\\").to_lowercase();
    if lower.starts_with(&raiz_lower) {
        return None;
    }

    let candidato = if let Some(rel) = lower.strip_prefix(r"c:\\windows\\system32\\") {
        let orig_rel = &sin_prefijo[r"c:\\windows\\system32\\".len()..];
        if rel.is_empty() || es_archivo_nucleo_protegido(rel) {
            return None;
        }
        raiz.join("Windows").join("System32").join(orig_rel)
    } else if let Some(rel) = lower.strip_prefix(r"c:\\windows\\syswow64\\") {
        let orig_rel = &sin_prefijo[r"c:\\windows\\syswow64\\".len()..];
        if rel.is_empty() || es_archivo_nucleo_protegido(rel) {
            return None;
        }
        raiz.join("Windows").join("SysWOW64").join(orig_rel)
    } else if lower.starts_with(r"c:\\windows\\win7bridge_virtual\\") {
        let orig_rel = &sin_prefijo[r"c:\\windows\\win7bridge_virtual\\".len()..];
        if orig_rel.is_empty() {
            return None;
        }
        raiz.join(orig_rel)
    } else if lower.starts_with(r"c:\\win7bridge_virtual\\") {
        let orig_rel = &sin_prefijo[r"c:\\win7bridge_virtual\\".len()..];
        if orig_rel.is_empty() {
            return None;
        }
        raiz.join(orig_rel)
    } else if lower.starts_with(r"c:\\programdata\\win7bridge\\vista_virtual_test\\") {
        let orig_rel = &sin_prefijo[r"c:\\programdata\\win7bridge\\vista_virtual_test\\".len()..];
        if orig_rel.is_empty() {
            return None;
        }
        raiz.join("Apps").join(orig_rel)
    } else {
        return None;
    };

    if native_archivo_existe(&candidato) {
        Some(candidato)
    } else {
        None
    }
}

fn es_subclave_current_version(subclave: &str) -> bool {
    let norm = subclave
        .trim()
        .trim_matches('\\\\')
        .replace('/', "\\\\")
        .to_lowercase();
    norm == r"software\\microsoft\\windows nt\\currentversion"
        || norm == r"software\\wow6432node\\microsoft\\windows nt\\currentversion"
}

fn consultar_valor_virtual_registro(
    nombre_valor: &str,
    identidad: IdentidadVirtualSistema,
) -> Option<ValorRegistroVirtual> {
    match nombre_valor.trim().to_ascii_lowercase().as_str() {
        "currentmajorversionnumber" => Some(ValorRegistroVirtual::Dword(identidad.major)),
        "currentminorversionnumber" => Some(ValorRegistroVirtual::Dword(identidad.minor)),
        "currentbuildnumber" | "currentbuild" => {
            Some(ValorRegistroVirtual::Sz(identidad.build.to_string()))
        }
        "currentversion" => {
            Some(ValorRegistroVirtual::Sz(identidad.current_version.to_string()))
        }
        "displayversion" => {
            Some(ValorRegistroVirtual::Sz(identidad.display_version.to_string()))
        }
        "releaseid" => Some(ValorRegistroVirtual::Sz(identidad.release_id.to_string())),
        "productname" => Some(ValorRegistroVirtual::Sz(identidad.product_name.to_string())),
        "editionid" => Some(ValorRegistroVirtual::Sz(identidad.edition_id.to_string())),
        _ => None,
    }
}

unsafe fn escribir_valor_registro_virtual(
    valor: &ValorRegistroVirtual,
    pdw_type: *mut u32,
    pv_data: *mut u8,
    pcb_data: *mut u32,
) -> u32 {
    if !pv_data.is_null() && pcb_data.is_null() {
        return ERROR_INVALID_PARAMETER_U32;
    }

    match valor {
        ValorRegistroVirtual::Dword(num) => {
            if !pdw_type.is_null() {
                *pdw_type = REG_DWORD_TYPE;
            }
            let req = core::mem::size_of::<u32>() as u32;
            if pv_data.is_null() {
                if !pcb_data.is_null() {
                    *pcb_data = req;
                }
                return ERROR_SUCCESS_U32;
            }
            if *pcb_data < req {
                *pcb_data = req;
                return ERROR_MORE_DATA_U32;
            }
            core::ptr::copy_nonoverlapping(num as *const u32 as *const u8, pv_data, req as usize);
            *pcb_data = req;
            ERROR_SUCCESS_U32
        }
        ValorRegistroVirtual::Sz(texto) => {
            if !pdw_type.is_null() {
                *pdw_type = REG_SZ_TYPE;
            }
            let wide = a_utf16_nulo(texto);
            let req = (wide.len() * core::mem::size_of::<u16>()) as u32;
            if pv_data.is_null() {
                if !pcb_data.is_null() {
                    *pcb_data = req;
                }
                return ERROR_SUCCESS_U32;
            }
            if *pcb_data < req {
                *pcb_data = req;
                return ERROR_MORE_DATA_U32;
            }
            core::ptr::copy_nonoverlapping(wide.as_ptr() as *const u8, pv_data, req as usize);
            *pcb_data = req;
            ERROR_SUCCESS_U32
        }
    }
}

pub unsafe fn inicializar_vista_virtual() {
    let Some(_guard) = GuardReentradaVista::entrar() else {
        return;
    };

    if !puente_encendido() || !debe_activar_compatibilidad() {
        return;
    }

    let ajustes = obtener_ajustes_identidad();
    if !ajustes.habilitado || !ajustes.vista_virtual {
        return;
    }

    let Some(identidad) = obtener_identidad_virtual_activa() else {
        return;
    };

    let raiz = resolver_raiz_vista_virtual();
    if !es_ruta_protegida_windows(&raiz.to_string_lossy()) {
        let _ = fs::create_dir_all(raiz.join("Windows").join("System32"));
        let _ = fs::create_dir_all(raiz.join("Windows").join("SysWOW64"));
        let _ = fs::create_dir_all(raiz.join("Apps"));
    }

    type SetEnvWFn = unsafe extern "system" fn(*const u16, *const u16) -> BOOL;
    if let Some(set_env) = resolver_kernel32_fn::<SetEnvWFn>(b"SetEnvironmentVariableW\\0") {
        let pairs = [
            ("WIN7_BRIDGE_VISTA_VIRTUAL", "1".to_string()),
            ("WIN7_BRIDGE_VIRTUAL_ROOT", raiz.to_string_lossy().to_string()),
            ("WIN7_BRIDGE_PROFILE_BUILD", identidad.build.to_string()),
            ("WIN7_BRIDGE_VIRTUAL_PRODUCT", identidad.product_name.to_string()),
        ];
        for (k, v) in pairs {
            let wk = a_utf16_nulo(k);
            let wv = a_utf16_nulo(&v);
            let _ = set_env(wk.as_ptr(), wv.as_ptr());
        }
    }

    let exe = obtener_nombre_exe_actual();
    registrar_evento_bridge(
        "INFO",
        "vista_virtual",
        &format!(
            "Vista Virtual activa para {exe}: {} (Build {}) | espejo={}",
            identidad.product_name,
            identidad.build,
            raiz.display()
        ),
    );
}

#[no_mangle]
pub unsafe extern "system" fn RtlGetVersion(
    lp_version_information: *mut OsversionInfoWBridge,
) -> i32 {
    if lp_version_information.is_null() {
        return STATUS_INVALID_PARAM_NT;
    }

    type NativeRtlFn = unsafe extern "system" fn(*mut OsversionInfoWBridge) -> i32;
    let Some(native_fn) = resolver_modulo_fn::<NativeRtlFn>(NTDLL_W.as_ptr(), b"RtlGetVersion\\0")
    else {
        return STATUS_INVALID_PARAM_NT;
    };

    let status = native_fn(lp_version_information);
    if status == 0 {
        if let Some(ajustes) = debe_traducir_version() {
            aplicar_identidad_win10(lp_version_information, ajustes);
        }
    }
    status
}

#[no_mangle]
pub unsafe extern "system" fn GetVersionExW(
    lp_version_information: *mut OsversionInfoWBridge,
) -> BOOL {
    if lp_version_information.is_null() {
        return FALSE;
    }

    type NativeGetVerFn = unsafe extern "system" fn(*mut OsversionInfoWBridge) -> BOOL;
    let Some(native_fn) = resolver_kernel32_fn::<NativeGetVerFn>(b"GetVersionExW\\0") else {
        return FALSE;
    };

    let ok = native_fn(lp_version_information);
    if ok != FALSE {
        if let Some(ajustes) = debe_traducir_version() {
            aplicar_identidad_win10(lp_version_information, ajustes);
        }
    }
    ok
}

#[no_mangle]
pub unsafe extern "system" fn RegOpenKeyExW(
    hkey: *mut c_void,
    lp_sub_key: *const u16,
    ul_options: u32,
    sam_desired: u32,
    phk_result: *mut *mut c_void,
) -> u32 {
    type NativeRegOpenFn =
        unsafe extern "system" fn(*mut c_void, *const u16, u32, u32, *mut *mut c_void) -> u32;
    let Some(native_fn) =
        resolver_con_carga_fn::<NativeRegOpenFn>(ADVAPI32_W.as_ptr(), b"RegOpenKeyExW\\0")
    else {
        return ERROR_INVALID_PARAMETER_U32;
    };

    let Some(_guard) = GuardReentradaVista::entrar() else {
        return native_fn(hkey, lp_sub_key, ul_options, sam_desired, phk_result);
    };

    let st = native_fn(hkey, lp_sub_key, ul_options, sam_desired, phk_result);
    if st == ERROR_SUCCESS_U32
        && !phk_result.is_null()
        && !(*phk_result).is_null()
        && hkey == (HKEY_LOCAL_MACHINE_RAW as *mut c_void)
        && obtener_identidad_virtual_activa().is_some()
    {
        if let Some(subclave) = leer_utf16_opcional(lp_sub_key) {
            if es_subclave_current_version(&subclave) {
                if let Ok(mut mapa) = mapa_claves_virtuales().lock() {
                    mapa.insert(*phk_result as usize, TipoClaveVirtual::CurrentVersion);
                }
            }
        }
    }
    st
}

#[no_mangle]
pub unsafe extern "system" fn RegQueryValueExW(
    hkey: *mut c_void,
    lp_value_name: *const u16,
    lp_reserved: *mut u32,
    lp_type: *mut u32,
    lp_data: *mut u8,
    lpcb_data: *mut u32,
) -> u32 {
    type NativeRegQueryFn = unsafe extern "system" fn(
        *mut c_void,
        *const u16,
        *mut u32,
        *mut u32,
        *mut u8,
        *mut u32,
    ) -> u32;
    let Some(native_fn) =
        resolver_con_carga_fn::<NativeRegQueryFn>(ADVAPI32_W.as_ptr(), b"RegQueryValueExW\\0")
    else {
        return ERROR_INVALID_PARAMETER_U32;
    };

    let Some(_guard) = GuardReentradaVista::entrar() else {
        return native_fn(hkey, lp_value_name, lp_reserved, lp_type, lp_data, lpcb_data);
    };

    let es_clave_rastreada = if !hkey.is_null() {
        mapa_claves_virtuales()
            .lock()
            .map(|m| m.get(&(hkey as usize)).copied())
            .ok()
            .flatten()
    } else {
        None
    };

    if let (Some(TipoClaveVirtual::CurrentVersion), Some(identidad), Some(nombre_valor)) = (
        es_clave_rastreada,
        obtener_identidad_virtual_activa(),
        leer_utf16_opcional(lp_value_name),
    ) {
        if let Some(val) = consultar_valor_virtual_registro(&nombre_valor, identidad) {
            return escribir_valor_registro_virtual(&val, lp_type, lp_data, lpcb_data);
        }
    }

    native_fn(hkey, lp_value_name, lp_reserved, lp_type, lp_data, lpcb_data)
}

#[no_mangle]
pub unsafe extern "system" fn RegGetValueW(
    hkey: *mut c_void,
    lp_sub_key: *const u16,
    lp_value: *const u16,
    dw_flags: u32,
    pdw_type: *mut u32,
    pv_data: *mut c_void,
    pcb_data: *mut u32,
) -> u32 {
    type NativeRegGetFn = unsafe extern "system" fn(
        *mut c_void,
        *const u16,
        *const u16,
        u32,
        *mut u32,
        *mut c_void,
        *mut u32,
    ) -> u32;
    let Some(native_fn) =
        resolver_con_carga_fn::<NativeRegGetFn>(ADVAPI32_W.as_ptr(), b"RegGetValueW\\0")
    else {
        return ERROR_INVALID_PARAMETER_U32;
    };

    let Some(_guard) = GuardReentradaVista::entrar() else {
        return native_fn(hkey, lp_sub_key, lp_value, dw_flags, pdw_type, pv_data, pcb_data);
    };

    if let Some(identidad) = obtener_identidad_virtual_activa() {
        let sub_texto = leer_utf16_opcional(lp_sub_key).unwrap_or_default();
        let clave_directa_cv =
            hkey == (HKEY_LOCAL_MACHINE_RAW as *mut c_void) && es_subclave_current_version(&sub_texto);
        let clave_abierta_cv = sub_texto.trim().is_empty()
            && mapa_claves_virtuales()
                .lock()
                .map(|m| matches!(m.get(&(hkey as usize)), Some(TipoClaveVirtual::CurrentVersion)))
                .unwrap_or(false);

        if clave_directa_cv || clave_abierta_cv {
            if let Some(nombre_valor) = leer_utf16_opcional(lp_value) {
                if let Some(val) = consultar_valor_virtual_registro(&nombre_valor, identidad) {
                    return escribir_valor_registro_virtual(
                        &val,
                        pdw_type,
                        pv_data as *mut u8,
                        pcb_data,
                    );
                }
            }
        }
    }

    native_fn(hkey, lp_sub_key, lp_value, dw_flags, pdw_type, pv_data, pcb_data)
}

#[no_mangle]
pub unsafe extern "system" fn RegCloseKey(hkey: *mut c_void) -> u32 {
    type NativeRegCloseFn = unsafe extern "system" fn(*mut c_void) -> u32;
    if !hkey.is_null() {
        if let Ok(mut mapa) = mapa_claves_virtuales().lock() {
            mapa.remove(&(hkey as usize));
        }
    }
    if let Some(native_fn) =
        resolver_con_carga_fn::<NativeRegCloseFn>(ADVAPI32_W.as_ptr(), b"RegCloseKey\\0")
    {
        native_fn(hkey)
    } else {
        ERROR_SUCCESS_U32
    }
}

#[no_mangle]
pub unsafe extern "system" fn CreateFileW(
    lp_file_name: *const u16,
    dw_desired_access: u32,
    dw_share_mode: u32,
    lp_security_attributes: *mut c_void,
    dw_creation_disposition: u32,
    dw_flags_and_attributes: u32,
    h_template_file: HANDLE,
) -> HANDLE {
    type NativeCreateFileWFn = unsafe extern "system" fn(
        *const u16,
        u32,
        u32,
        *mut c_void,
        u32,
        u32,
        HANDLE,
    ) -> HANDLE;
    let Some(native_fn) = resolver_kernel32_fn::<NativeCreateFileWFn>(b"CreateFileW\\0") else {
        return INVALID_HANDLE_VALUE;
    };

    let Some(_guard) = GuardReentradaVista::entrar() else {
        return native_fn(
            lp_file_name,
            dw_desired_access,
            dw_share_mode,
            lp_security_attributes,
            dw_creation_disposition,
            dw_flags_and_attributes,
            h_template_file,
        );
    };

    if let Some(ruta_orig) = leer_utf16_opcional(lp_file_name) {
        if let Some(ruta_caja) = crate::caja_aislamiento::resolver_ruta_caja_en_vista(
            &ruta_orig,
            dw_desired_access,
            dw_creation_disposition,
        ) {
            let w_caja = a_utf16_nulo(&ruta_caja.to_string_lossy());
            return native_fn(
                w_caja.as_ptr(),
                dw_desired_access,
                dw_share_mode,
                lp_security_attributes,
                dw_creation_disposition,
                dw_flags_and_attributes,
                h_template_file,
            );
        }

        if let Some(ruta_espejo) = resolver_ruta_virtual_segura(&ruta_orig) {
            let w_espejo = a_utf16_nulo(&ruta_espejo.to_string_lossy());
            return native_fn(
                w_espejo.as_ptr(),
                dw_desired_access,
                dw_share_mode,
                lp_security_attributes,
                dw_creation_disposition,
                dw_flags_and_attributes,
                h_template_file,
            );
        }
    }

    native_fn(
        lp_file_name,
        dw_desired_access,
        dw_share_mode,
        lp_security_attributes,
        dw_creation_disposition,
        dw_flags_and_attributes,
        h_template_file,
    )
}

#[no_mangle]
pub unsafe extern "system" fn GetFileAttributesW(lp_file_name: *const u16) -> u32 {
    type NativeGetAttrsFn = unsafe extern "system" fn(*const u16) -> u32;
    let Some(native_fn) = resolver_kernel32_fn::<NativeGetAttrsFn>(b"GetFileAttributesW\\0")
    else {
        return INVALID_ATTRS_U32;
    };

    let Some(_guard) = GuardReentradaVista::entrar() else {
        return native_fn(lp_file_name);
    };

    if let Some(ruta_orig) = leer_utf16_opcional(lp_file_name) {
        if let Some(ruta_caja) = crate::caja_aislamiento::resolver_ruta_caja_lectura(&ruta_orig) {
            let w_caja = a_utf16_nulo(&ruta_caja.to_string_lossy());
            return native_fn(w_caja.as_ptr());
        }

        if let Some(ruta_espejo) = resolver_ruta_virtual_segura(&ruta_orig) {
            let w_espejo = a_utf16_nulo(&ruta_espejo.to_string_lossy());
            return native_fn(w_espejo.as_ptr());
        }
    }

    native_fn(lp_file_name)
}

#[no_mangle]
pub unsafe extern "system" fn Win7BridgeResolverRutaVirtualW(
    ruta_entrada: *const u16,
    salida: *mut u16,
    capacidad_chars: u32,
) -> BOOL {
    if ruta_entrada.is_null() || salida.is_null() || capacidad_chars == 0 {
        return FALSE;
    }

    let Some(_guard) = GuardReentradaVista::entrar() else {
        return FALSE;
    };

    let Some(orig) = leer_utf16_opcional(ruta_entrada) else {
        return FALSE;
    };
    let Some(espejo) = resolver_ruta_virtual_segura(&orig) else {
        return FALSE;
    };

    let utf16: Vec<u16> = espejo.to_string_lossy().encode_utf16().collect();
    if utf16.len() + 1 > capacidad_chars as usize {
        *salida = 0;
        return FALSE;
    }

    core::ptr::copy_nonoverlapping(utf16.as_ptr(), salida, utf16.len());
    *salida.add(utf16.len()) = 0;
    TRUE
}
`;
}

export function generateHijosPortalRs(options: GeneratorOptions): string {
  const inheritEnabled = options.inheritToChildProcesses ? 'true' : 'false';
  const defaultDllPath = escapeRustRawString(
    options.dllInstallPath.trim() || String.raw`C:\ProgramData\Win7Bridge\win7_bridge.dll`
  );

  return `use crate::caja_aislamiento::caja_activa_para_proceso_actual;
use crate::guardia_estabilidad::{
    a_utf16_nulo, debe_activar_compatibilidad, es_objetivo_seguro_para_puente,
    obtener_ruta_dll_propia, puente_encendido, registrar_evento_bridge, resolver_con_carga_fn,
    resolver_kernel32_fn,
};
use crate::version_bridge::obtener_ajustes_identidad;
use core::cell::Cell;
use core::ffi::c_void;
use std::path::Path;
use windows_sys::Win32::Foundation::{BOOL, FALSE, HANDLE, TRUE};

const CREATE_SUSPENDED_FLAG: u32 = 0x0000_0004;
const MEM_COMMIT_RESERVE: u32 = 0x0000_1000 | 0x0000_2000;
const MEM_RELEASE_FLAG: u32 = 0x0000_8000;
const PAGE_READWRITE_PROT: u32 = 0x04;
const TIMEOUT_INYECCION_MS: u32 = 4000;
const INVALID_ATTRS_U32: u32 = u32::MAX;

const HERENCIA_HIJOS_POR_DEFECTO: bool = ${inheritEnabled};
const RUTA_DLL_RESPALDO: &str = r"${defaultDllPath}";

// UTF-16 "kernel32.dll\\0" y "advapi32.dll\\0"
const KERNEL32_W: [u16; 13] = [
    b'k' as u16, b'e' as u16, b'r' as u16, b'n' as u16, b'e' as u16, b'l' as u16,
    b'3' as u16, b'2' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];
const ADVAPI32_W: [u16; 13] = [
    b'a' as u16, b'd' as u16, b'v' as u16, b'a' as u16, b'p' as u16, b'i' as u16,
    b'3' as u16, b'2' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

#[repr(C)]
pub struct ProcessInformationBridge {
    pub h_process: HANDLE,
    pub h_thread: HANDLE,
    pub dw_process_id: u32,
    pub dw_thread_id: u32,
}

thread_local! {
    static EN_PORTAL_HIJOS: Cell<bool> = const { Cell::new(false) };
}

struct GuardReentradaHijos(bool);

impl GuardReentradaHijos {
    fn entrar() -> Option<Self> {
        EN_PORTAL_HIJOS.with(|flag| {
            if flag.get() {
                None
            } else {
                flag.set(true);
                Some(Self(true))
            }
        })
    }
}

impl Drop for GuardReentradaHijos {
    fn drop(&mut self) {
        if self.0 {
            EN_PORTAL_HIJOS.with(|flag| flag.set(false));
        }
    }
}

unsafe fn leer_utf16(ptr: *const u16) -> Option<String> {
    if ptr.is_null() {
        return None;
    }
    let mut len = 0usize;
    while len < 32768 && *ptr.add(len) != 0 {
        len += 1;
    }
    Some(String::from_utf16_lossy(core::slice::from_raw_parts(ptr, len)))
}

fn extraer_ruta_objetivo(app_name: Option<String>, cmd_line: Option<String>) -> Option<String> {
    if let Some(app) = app_name {
        let trimmed = app.trim().trim_matches('"');
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }

    let cmd = cmd_line?;
    let trimmed = cmd.trim_start();
    if trimmed.is_empty() {
        return None;
    }

    if let Some(sin_comilla) = trimmed.strip_prefix('"') {
        if let Some(fin) = sin_comilla.find('"') {
            let token = sin_comilla[..fin].trim();
            if !token.is_empty() {
                return Some(token.to_string());
            }
        }
    }

    if let Some(idx_exe) = trimmed.to_ascii_lowercase().find(".exe ") {
        return Some(trimmed[..idx_exe + 4].trim().to_string());
    }

    trimmed.split_whitespace().next().map(|s| s.to_string())
}

unsafe fn native_file_exists(ruta: &str) -> bool {
    let w = a_utf16_nulo(ruta);
    type GetAttrsFn = unsafe extern "system" fn(*const u16) -> u32;
    if let Some(native_attrs) = resolver_kernel32_fn::<GetAttrsFn>(b"GetFileAttributesW\\0") {
        native_attrs(w.as_ptr()) != INVALID_ATTRS_U32
    } else {
        Path::new(ruta).exists()
    }
}

unsafe fn resolver_ruta_dll_inyeccion() -> Option<String> {
    if let Some(propia) = obtener_ruta_dll_propia() {
        if native_file_exists(&propia) {
            return Some(propia);
        }
    }
    if native_file_exists(RUTA_DLL_RESPALDO) {
        return Some(RUTA_DLL_RESPALDO.to_string());
    }
    let prog_fallback = r"C:\\Program Files\\Win7Bridge\\win7_bridge.dll";
    if native_file_exists(prog_fallback) {
        return Some(prog_fallback.to_string());
    }
    None
}

unsafe fn misma_arquitectura_proceso(h_child: HANDLE) -> bool {
    type GetCurrentProcessFn = unsafe extern "system" fn() -> HANDLE;
    type IsWow64ProcessFn = unsafe extern "system" fn(HANDLE, *mut BOOL) -> BOOL;

    let (Some(get_cur), Some(is_wow64)) = (
        resolver_kernel32_fn::<GetCurrentProcessFn>(b"GetCurrentProcess\\0"),
        resolver_kernel32_fn::<IsWow64ProcessFn>(b"IsWow64Process\\0"),
    ) else {
        return true;
    };

    let mut cur_wow64: BOOL = FALSE;
    let mut child_wow64: BOOL = FALSE;
    if is_wow64(get_cur(), &mut cur_wow64) == FALSE
        || is_wow64(h_child, &mut child_wow64) == FALSE
    {
        return false;
    }

    cur_wow64 == child_wow64
}

unsafe fn inyectar_dll_en_proceso_suspendido(h_process: HANDLE, ruta_objetivo: &str) -> bool {
    if h_process.is_null() {
        return false;
    }

    if !misma_arquitectura_proceso(h_process) {
        registrar_evento_bridge(
            "AVISO",
            "hijos_portal",
            &format!("Arquitectura distinta (x64/WOW64) al propagar hacia: {ruta_objetivo}"),
        );
        return false;
    }

    let Some(ruta_dll) = resolver_ruta_dll_inyeccion() else {
        return false;
    };

    type GetModuleHandleWFn = unsafe extern "system" fn(*const u16) -> *mut c_void;
    type GetProcAddressFn =
        unsafe extern "system" fn(*mut c_void, *const u8) -> *const c_void;
    type VirtualAllocExFn =
        unsafe extern "system" fn(HANDLE, *mut c_void, usize, u32, u32) -> *mut c_void;
    type VirtualFreeExFn = unsafe extern "system" fn(HANDLE, *mut c_void, usize, u32) -> BOOL;
    type WriteProcessMemoryFn =
        unsafe extern "system" fn(HANDLE, *mut c_void, *const c_void, usize, *mut usize) -> BOOL;
    type CreateRemoteThreadFn = unsafe extern "system" fn(
        HANDLE,
        *mut c_void,
        usize,
        *const c_void,
        *mut c_void,
        u32,
        *mut u32,
    ) -> HANDLE;
    type WaitForSingleObjectFn = unsafe extern "system" fn(HANDLE, u32) -> u32;
    type CloseHandleFn = unsafe extern "system" fn(HANDLE) -> BOOL;

    let Some(get_mod) = resolver_kernel32_fn::<GetModuleHandleWFn>(b"GetModuleHandleW\\0") else {
        return false;
    };
    let Some(get_proc) = resolver_kernel32_fn::<GetProcAddressFn>(b"GetProcAddress\\0") else {
        return false;
    };
    let Some(valloc_ex) = resolver_kernel32_fn::<VirtualAllocExFn>(b"VirtualAllocEx\\0") else {
        return false;
    };
    let Some(vfree_ex) = resolver_kernel32_fn::<VirtualFreeExFn>(b"VirtualFreeEx\\0") else {
        return false;
    };
    let Some(write_mem) = resolver_kernel32_fn::<WriteProcessMemoryFn>(b"WriteProcessMemory\\0")
    else {
        return false;
    };
    let Some(create_remote) =
        resolver_kernel32_fn::<CreateRemoteThreadFn>(b"CreateRemoteThread\\0")
    else {
        return false;
    };
    let Some(wait_single) =
        resolver_kernel32_fn::<WaitForSingleObjectFn>(b"WaitForSingleObject\\0")
    else {
        return false;
    };
    let Some(close_handle) = resolver_kernel32_fn::<CloseHandleFn>(b"CloseHandle\\0") else {
        return false;
    };

    let h_k32 = get_mod(KERNEL32_W.as_ptr());
    if h_k32.is_null() {
        return false;
    }
    let load_library_w = get_proc(h_k32, b"LoadLibraryW\\0".as_ptr());
    if load_library_w.is_null() {
        return false;
    }

    let w_dll = a_utf16_nulo(&ruta_dll);
    let bytes_len = w_dll.len() * core::mem::size_of::<u16>();
    let remote_buf = valloc_ex(
        h_process,
        core::ptr::null_mut(),
        bytes_len,
        MEM_COMMIT_RESERVE,
        PAGE_READWRITE_PROT,
    );
    if remote_buf.is_null() {
        return false;
    }

    let mut written: usize = 0;
    let ok_write = write_mem(
        h_process,
        remote_buf,
        w_dll.as_ptr() as *const c_void,
        bytes_len,
        &mut written,
    );
    if ok_write == FALSE || written == 0 {
        let _ = vfree_ex(h_process, remote_buf, 0, MEM_RELEASE_FLAG);
        return false;
    }

    let mut tid: u32 = 0;
    let h_remote = create_remote(
        h_process,
        core::ptr::null_mut(),
        0,
        load_library_w,
        remote_buf,
        0,
        &mut tid,
    );
    if h_remote.is_null() {
        let _ = vfree_ex(h_process, remote_buf, 0, MEM_RELEASE_FLAG);
        return false;
    }

    let _ = wait_single(h_remote, TIMEOUT_INYECCION_MS);
    let _ = close_handle(h_remote);
    let _ = vfree_ex(h_process, remote_buf, 0, MEM_RELEASE_FLAG);

    let modo_origen = if caja_activa_para_proceso_actual() {
        "Caja + Vista Virtual"
    } else {
        "Vista Virtual"
    };
    registrar_evento_bridge(
        "INFO",
        "hijos_portal",
        &format!("{modo_origen} heredada al proceso hijo: {ruta_objetivo}"),
    );
    true
}

unsafe fn reanudar_hilo_si_corresponde(h_thread: HANDLE, flags_originales: u32) {
    if (flags_originales & CREATE_SUSPENDED_FLAG) == 0 && !h_thread.is_null() {
        type ResumeThreadFn = unsafe extern "system" fn(HANDLE) -> u32;
        if let Some(resume_fn) = resolver_kernel32_fn::<ResumeThreadFn>(b"ResumeThread\\0") {
            let _ = resume_fn(h_thread);
        }
    }
}

fn debe_heredar_hijos(ruta_objetivo: Option<&str>) -> Option<String> {
    let en_caja = caja_activa_para_proceso_actual();
    if !HERENCIA_HIJOS_POR_DEFECTO && !en_caja {
        return None;
    }
    if !puente_encendido() || !debe_activar_compatibilidad() {
        return None;
    }
    let ajustes = obtener_ajustes_identidad();
    if !ajustes.habilitado {
        return None;
    }
    let ruta = ruta_objetivo?;
    if ajustes.desactivar_hijos {
        registrar_evento_bridge(
            "INFO",
            "hijos_portal",
            &format!("Propagación omitida por DesactivarHijos=1 para subproceso: {ruta}"),
        );
        return None;
    }
    if !es_objetivo_seguro_para_puente(ruta) {
        registrar_evento_bridge(
            "AVISO",
            "hijos_portal",
            &format!("Subproceso excluido por seguridad del sistema/kernel: {ruta}"),
        );
        return None;
    }
    Some(ruta.to_string())
}

pub unsafe fn inicializar_portal_hijos() {
    let en_caja = caja_activa_para_proceso_actual();
    if (!HERENCIA_HIJOS_POR_DEFECTO && !en_caja) || !puente_encendido() || !debe_activar_compatibilidad() {
        return;
    }
    let ajustes = obtener_ajustes_identidad();
    if ajustes.habilitado && !ajustes.desactivar_hijos {
        registrar_evento_bridge(
            "INFO",
            "hijos_portal",
            if en_caja {
                "Portal de herencia activo para Caja de Aislamiento (CreateProcessW / CreateProcessAsUserW)."
            } else {
                "Portal de herencia a procesos hijos habilitado (CreateProcessW / CreateProcessAsUserW)."
            },
        );
    }
}

#[no_mangle]
pub unsafe extern "system" fn CreateProcessW(
    lp_application_name: *const u16,
    lp_command_line: *mut u16,
    lp_process_attributes: *mut c_void,
    lp_thread_attributes: *mut c_void,
    b_inherit_handles: BOOL,
    dw_creation_flags: u32,
    lp_environment: *mut c_void,
    lp_current_directory: *const u16,
    lp_startup_info: *mut c_void,
    lp_process_information: *mut ProcessInformationBridge,
) -> BOOL {
    type NativeCreateProcessWFn = unsafe extern "system" fn(
        *const u16,
        *mut u16,
        *mut c_void,
        *mut c_void,
        BOOL,
        u32,
        *mut c_void,
        *const u16,
        *mut c_void,
        *mut ProcessInformationBridge,
    ) -> BOOL;

    let Some(native_fn) = resolver_kernel32_fn::<NativeCreateProcessWFn>(b"CreateProcessW\\0")
    else {
        return FALSE;
    };

    let Some(_guard) = GuardReentradaHijos::entrar() else {
        return native_fn(
            lp_application_name,
            lp_command_line,
            lp_process_attributes,
            lp_thread_attributes,
            b_inherit_handles,
            dw_creation_flags,
            lp_environment,
            lp_current_directory,
            lp_startup_info,
            lp_process_information,
        );
    };

    let objetivo_detectado = extraer_ruta_objetivo(
        leer_utf16(lp_application_name),
        leer_utf16(lp_command_line as *const u16),
    );
    let objetivo_seguro = debe_heredar_hijos(objetivo_detectado.as_deref());

    let flags_efectivas = if objetivo_seguro.is_some() && !lp_process_information.is_null() {
        dw_creation_flags | CREATE_SUSPENDED_FLAG
    } else {
        dw_creation_flags
    };

    let ok = native_fn(
        lp_application_name,
        lp_command_line,
        lp_process_attributes,
        lp_thread_attributes,
        b_inherit_handles,
        flags_efectivas,
        lp_environment,
        lp_current_directory,
        lp_startup_info,
        lp_process_information,
    );

    if ok != FALSE {
        if let (Some(ruta), false) = (objetivo_seguro, lp_process_information.is_null()) {
            let pi = &*lp_process_information;
            let _ = inyectar_dll_en_proceso_suspendido(pi.h_process, &ruta);
            reanudar_hilo_si_corresponde(pi.h_thread, dw_creation_flags);
        }
    }

    ok
}

#[no_mangle]
pub unsafe extern "system" fn CreateProcessAsUserW(
    h_token: HANDLE,
    lp_application_name: *const u16,
    lp_command_line: *mut u16,
    lp_process_attributes: *mut c_void,
    lp_thread_attributes: *mut c_void,
    b_inherit_handles: BOOL,
    dw_creation_flags: u32,
    lp_environment: *mut c_void,
    lp_current_directory: *const u16,
    lp_startup_info: *mut c_void,
    lp_process_information: *mut ProcessInformationBridge,
) -> BOOL {
    type NativeCreateProcessAsUserWFn = unsafe extern "system" fn(
        HANDLE,
        *const u16,
        *mut u16,
        *mut c_void,
        *mut c_void,
        BOOL,
        u32,
        *mut c_void,
        *const u16,
        *mut c_void,
        *mut ProcessInformationBridge,
    ) -> BOOL;

    let Some(native_fn) = resolver_con_carga_fn::<NativeCreateProcessAsUserWFn>(
        ADVAPI32_W.as_ptr(),
        b"CreateProcessAsUserW\\0",
    ) else {
        return FALSE;
    };

    let Some(_guard) = GuardReentradaHijos::entrar() else {
        return native_fn(
            h_token,
            lp_application_name,
            lp_command_line,
            lp_process_attributes,
            lp_thread_attributes,
            b_inherit_handles,
            dw_creation_flags,
            lp_environment,
            lp_current_directory,
            lp_startup_info,
            lp_process_information,
        );
    };

    let objetivo_detectado = extraer_ruta_objetivo(
        leer_utf16(lp_application_name),
        leer_utf16(lp_command_line as *const u16),
    );
    let objetivo_seguro = debe_heredar_hijos(objetivo_detectado.as_deref());

    let flags_efectivas = if objetivo_seguro.is_some() && !lp_process_information.is_null() {
        dw_creation_flags | CREATE_SUSPENDED_FLAG
    } else {
        dw_creation_flags
    };

    let ok = native_fn(
        h_token,
        lp_application_name,
        lp_command_line,
        lp_process_attributes,
        lp_thread_attributes,
        b_inherit_handles,
        flags_efectivas,
        lp_environment,
        lp_current_directory,
        lp_startup_info,
        lp_process_information,
    );

    if ok != FALSE {
        if let (Some(ruta), false) = (objetivo_seguro, lp_process_information.is_null()) {
            let pi = &*lp_process_information;
            let _ = inyectar_dll_en_proceso_suspendido(pi.h_process, &ruta);
            reanudar_hilo_si_corresponde(pi.h_thread, dw_creation_flags);
        }
    }

    ok
}

#[no_mangle]
pub unsafe extern "system" fn Win7BridgeInyectarProcesoHijo(
    h_process: HANDLE,
    h_thread: HANDLE,
    dw_creation_flags: u32,
    ruta_objetivo: *const u16,
) -> BOOL {
    let Some(_guard) = GuardReentradaHijos::entrar() else {
        return FALSE;
    };
    let ruta = leer_utf16(ruta_objetivo).unwrap_or_default();
    let Some(ruta_segura) = debe_heredar_hijos(Some(&ruta)) else {
        reanudar_hilo_si_corresponde(h_thread, dw_creation_flags);
        return FALSE;
    };
    let ok = inyectar_dll_en_proceso_suspendido(h_process, &ruta_segura);
    reanudar_hilo_si_corresponde(h_thread, dw_creation_flags);
    if ok {
        TRUE
    } else {
        FALSE
    }
}
`;
}

export function generateCajaAislamientoRs(options: GeneratorOptions): string {
  const cajaRootDefault = escapeRustRawString(
    options.sandboxRoot.trim() || String.raw`C:\Program Files\Win7Bridge\caja`
  );
  const cajaEnabled = options.enableInstallerSandbox ? 'true' : 'false';

  return `use crate::guardia_estabilidad::{
    a_utf16_nulo, debe_activar_compatibilidad, es_archivo_nucleo_protegido,
    es_ruta_protegida_windows, obtener_nombre_exe_actual, puente_encendido,
    registrar_evento_bridge, resolver_kernel32_fn,
};
use crate::version_bridge::{obtener_ajustes_identidad, resumen_identidad_activa};
use core::cell::Cell;
use core::ffi::c_void;
use std::collections::HashSet;
use std::env;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock};
use windows_sys::Win32::Foundation::{BOOL, FALSE, TRUE};

const CREATE_NEW_DISP: u32 = 1;
const CREATE_ALWAYS_DISP: u32 = 2;
const OPEN_EXISTING_DISP: u32 = 3;
const OPEN_ALWAYS_DISP: u32 = 4;
const TRUNCATE_EXISTING_DISP: u32 = 5;

const GENERIC_WRITE_MASK: u32 = 0x4000_0000;
const GENERIC_ALL_MASK: u32 = 0x1000_0000;
const FILE_WRITE_DATA_MASK: u32 = 0x0000_0002;
const FILE_APPEND_DATA_MASK: u32 = 0x0000_0004;

const INVALID_ATTRS_U32: u32 = u32::MAX;
const MAX_RUTAS_LOG: usize = 24;

const CAJA_ACTIVA_POR_DEFECTO: bool = ${cajaEnabled};
const RAIZ_CAJA_DEFECTO: &str = r"${cajaRootDefault}";
const CAJA_GLOBAL_FLAG: &str = r"C:\\Program Files\\Win7Bridge\\caja_instaladores.flag";

#[derive(Debug, Clone)]
struct ContextoCajaProceso {
    activa: bool,
    raiz_caja: PathBuf,
    prefijo_temp: String,
    prefijo_tmp: String,
    prefijo_localapp: String,
    prefijo_appdata: String,
    prefijo_progdata: String,
    prefijo_workdir: Option<String>,
}

static CONTEXTO_CAJA: OnceLock<ContextoCajaProceso> = OnceLock::new();
static RUTAS_REGISTRADAS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
static CONTEO_LOG_RUTAS: AtomicUsize = AtomicUsize::new(0);

thread_local! {
    static EN_HOOK_CAJA: Cell<bool> = const { Cell::new(false) };
}

struct GuardReentradaCaja(bool);

impl GuardReentradaCaja {
    fn entrar() -> Option<Self> {
        EN_HOOK_CAJA.with(|flag| {
            if flag.get() {
                None
            } else {
                flag.set(true);
                Some(Self(true))
            }
        })
    }
}

impl Drop for GuardReentradaCaja {
    fn drop(&mut self) {
        if self.0 {
            EN_HOOK_CAJA.with(|flag| flag.set(false));
        }
    }
}

unsafe fn leer_utf16_opcional(ptr: *const u16) -> Option<String> {
    if ptr.is_null() {
        return None;
    }
    let mut len = 0usize;
    while len < 32768 && *ptr.add(len) != 0 {
        len += 1;
    }
    Some(String::from_utf16_lossy(core::slice::from_raw_parts(ptr, len)))
}

fn normalizar_ruta_str(ruta: &str) -> String {
    let limpia = ruta.trim().trim_matches('"').replace('/', "\\\\");
    let sin_prefijo = limpia.strip_prefix(r"\\\\?\\").unwrap_or(&limpia);
    sin_prefijo.trim_end_matches('\\\\').to_lowercase()
}

fn tiene_segmentos_padre(ruta: &str) -> bool {
    Path::new(ruta)
        .components()
        .any(|c| matches!(c, Component::ParentDir))
}

fn sanitizar_nombre_proceso_caja(nombre_exe: &str) -> String {
    let limpio: String = nombre_exe
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if limpio.is_empty() || limpio == "." || limpio == ".." {
        String::from("instalador_generico")
    } else {
        limpio
    }
}

fn es_nombre_instalador_compatible(nombre_exe: &str) -> bool {
    let lower = nombre_exe.to_ascii_lowercase();
    lower.contains("setup")
        || lower.contains("install")
        || lower.contains("instalador")
        || lower.contains("unins")
        || lower.contains("bootstrap")
}

unsafe fn archivo_existe_win32_raw(ruta: &Path) -> bool {
    let w = a_utf16_nulo(&ruta.to_string_lossy());
    type GetAttrsFn = unsafe extern "system" fn(*const u16) -> u32;
    if let Some(native_attrs) = resolver_kernel32_fn::<GetAttrsFn>(b"GetFileAttributesW\\0") {
        native_attrs(w.as_ptr()) != INVALID_ATTRS_U32
    } else {
        ruta.exists()
    }
}

fn verificar_o_crear_raiz_caja(nombre_proc: &str) -> PathBuf {
    let mut bases = Vec::new();
    if !RAIZ_CAJA_DEFECTO.trim().is_empty()
        && !tiene_segmentos_padre(RAIZ_CAJA_DEFECTO)
        && !es_ruta_protegida_windows(RAIZ_CAJA_DEFECTO)
    {
        bases.push(PathBuf::from(RAIZ_CAJA_DEFECTO));
    }
    if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
        bases.push(PathBuf::from(pw64).join("Win7Bridge").join("caja"));
    }
    if let Some(pd) = env::var_os("ProgramData") {
        bases.push(PathBuf::from(pd).join("Win7Bridge").join("caja"));
    }
    bases.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge\\caja"));

    for base in bases {
        let candidato = base.join(nombre_proc);
        if es_ruta_protegida_windows(&candidato.to_string_lossy()) {
            continue;
        }
        let work = candidato.join("Work");
        if fs::create_dir_all(&work).is_ok() {
            let probe = work.join(".caja_probe");
            if fs::write(&probe, "1").is_ok() {
                let _ = fs::remove_file(&probe);
                return candidato;
            }
        }
    }

    PathBuf::from(r"C:\\ProgramData\\Win7Bridge\\caja").join(nombre_proc)
}

fn detectar_workdir_seguro(raiz_caja: &Path) -> Option<String> {
    let cur = env::current_dir().ok()?;
    let norm = normalizar_ruta_str(&cur.to_string_lossy());
    if norm.len() <= 3 || es_ruta_protegida_windows(&norm) {
        return None;
    }
    let caja_norm = normalizar_ruta_str(&raiz_caja.to_string_lossy());
    if norm.starts_with(&caja_norm) || norm.contains(r"\\win7bridge") {
        return None;
    }
    if norm == r"c:\\program files"
        || norm == r"c:\\program files (x86)"
        || norm == r"c:\\programdata"
    {
        return None;
    }
    Some(norm)
}

fn construir_contexto_caja() -> ContextoCajaProceso {
    let exe_nombre = sanitizar_nombre_proceso_caja(&obtener_nombre_exe_actual());
    let flag_global = unsafe { archivo_existe_win32_raw(Path::new(CAJA_GLOBAL_FLAG)) };

    let activa = if !puente_encendido() || !debe_activar_compatibilidad() {
        false
    } else {
        let ajustes = obtener_ajustes_identidad();
        let env_caja = env::var("WIN7_BRIDGE_CAJA")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false);
        ajustes.habilitado
            && (ajustes.modo_caja
                || env_caja
                || ((CAJA_ACTIVA_POR_DEFECTO || flag_global)
                    && es_nombre_instalador_compatible(&exe_nombre)))
    };

    let raiz_caja = if activa {
        verificar_o_crear_raiz_caja(&exe_nombre)
    } else {
        PathBuf::from(RAIZ_CAJA_DEFECTO).join(&exe_nombre)
    };

    let workdir = if activa {
        detectar_workdir_seguro(&raiz_caja)
    } else {
        None
    };

    ContextoCajaProceso {
        activa,
        raiz_caja,
        prefijo_temp: env::var("TEMP").map(|s| normalizar_ruta_str(&s)).unwrap_or_default(),
        prefijo_tmp: env::var("TMP").map(|s| normalizar_ruta_str(&s)).unwrap_or_default(),
        prefijo_localapp: env::var("LOCALAPPDATA")
            .map(|s| normalizar_ruta_str(&s))
            .unwrap_or_default(),
        prefijo_appdata: env::var("APPDATA")
            .map(|s| normalizar_ruta_str(&s))
            .unwrap_or_default(),
        prefijo_progdata: env::var("ProgramData")
            .map(|s| normalizar_ruta_str(&s))
            .unwrap_or_else(|_| r"c:\\programdata".to_string()),
        prefijo_workdir: workdir,
    }
}

fn contexto_caja() -> &'static ContextoCajaProceso {
    CONTEXTO_CAJA.get_or_init(construir_contexto_caja)
}

pub fn caja_activa_para_proceso_actual() -> bool {
    if !puente_encendido() || !debe_activar_compatibilidad() {
        return false;
    }
    contexto_caja().activa
}

pub fn resumen_estado_caja_proceso() -> String {
    if caja_activa_para_proceso_actual() {
        format!("ENTRÓ EN CAJA ({})", contexto_caja().raiz_caja.display())
    } else {
        String::from("PUENTE ACTIVO (sin caja)")
    }
}

fn registrar_ruta_virtualizada_una_vez(origen: &str, destino: &Path) {
    let idx = CONTEO_LOG_RUTAS.load(Ordering::Relaxed);
    if idx >= MAX_RUTAS_LOG {
        return;
    }
    let set = RUTAS_REGISTRADAS.get_or_init(|| Mutex::new(HashSet::new()));
    if let Ok(mut guard) = set.lock() {
        let clave = origen.to_lowercase();
        if guard.insert(clave) {
            CONTEO_LOG_RUTAS.fetch_add(1, Ordering::Relaxed);
            registrar_evento_bridge(
                "INFO",
                "caja_aislamiento",
                &format!("Ruta virtualizada: '{}' -> '{}'", origen, destino.display()),
            );
        }
    }
}

fn extraer_relativo_desde_prefijo<'a>(
    ruta_norm: &str,
    ruta_orig: &'a str,
    prefijo_norm: &str,
) -> Option<&'a str> {
    if prefijo_norm.is_empty() {
        return None;
    }
    if ruta_norm == prefijo_norm {
        return Some("");
    }
    let prefijo_slash = format!("{prefijo_norm}\\\\");
    if ruta_norm.starts_with(&prefijo_slash) && ruta_orig.len() >= prefijo_slash.len() {
        return Some(&ruta_orig[prefijo_slash.len()..]);
    }
    None
}

pub unsafe fn resolver_ruta_caja_segura(ruta_original: &str) -> Option<PathBuf> {
    if !caja_activa_para_proceso_actual() {
        return None;
    }

    let limpia = ruta_original.trim().trim_matches('"').replace('/', "\\\\");
    if limpia.is_empty() || tiene_segmentos_padre(&limpia) {
        return None;
    }

    let sin_prefijo = limpia.strip_prefix(r"\\\\?\\").unwrap_or(&limpia);
    let lower = sin_prefijo.to_lowercase();

    if es_archivo_nucleo_protegido(&lower)
        || es_ruta_protegida_windows(&lower)
        || lower.contains(r"\\win7bridge\\logs")
        || lower.contains(r"\\win7bridge\\backups")
        || lower.contains(r"\\win7bridge\\disable.flag")
    {
        return None;
    }

    let ctx = contexto_caja();
    let caja_lower = normalizar_ruta_str(&ctx.raiz_caja.to_string_lossy());
    if !caja_lower.is_empty() && lower.starts_with(&caja_lower) {
        return None;
    }

    if let Some(rel) = extraer_relativo_desde_prefijo(&lower, sin_prefijo, r"c:\\win7bridge_caja") {
        return Some(if rel.is_empty() {
            ctx.raiz_caja.join("Work")
        } else {
            ctx.raiz_caja.join("Work").join(rel)
        });
    }

    if let Some(rel) = extraer_relativo_desde_prefijo(&lower, sin_prefijo, &ctx.prefijo_temp)
        .or_else(|| extraer_relativo_desde_prefijo(&lower, sin_prefijo, &ctx.prefijo_tmp))
    {
        return Some(if rel.is_empty() {
            ctx.raiz_caja.join("Temp")
        } else {
            ctx.raiz_caja.join("Temp").join(rel)
        });
    }

    if let Some(rel) = extraer_relativo_desde_prefijo(&lower, sin_prefijo, &ctx.prefijo_localapp) {
        return Some(if rel.is_empty() {
            ctx.raiz_caja.join("AppData").join("Local")
        } else {
            ctx.raiz_caja.join("AppData").join("Local").join(rel)
        });
    }
    if let Some(rel) = extraer_relativo_desde_prefijo(&lower, sin_prefijo, &ctx.prefijo_appdata) {
        return Some(if rel.is_empty() {
            ctx.raiz_caja.join("AppData").join("Roaming")
        } else {
            ctx.raiz_caja.join("AppData").join("Roaming").join(rel)
        });
    }
    if !lower.contains(r"\\win7bridge\\") {
        if let Some(rel) = extraer_relativo_desde_prefijo(&lower, sin_prefijo, &ctx.prefijo_progdata) {
            return Some(if rel.is_empty() {
                ctx.raiz_caja.join("ProgramData")
            } else {
                ctx.raiz_caja.join("ProgramData").join(rel)
            });
        }
    }

    if let Some(ref workdir) = ctx.prefijo_workdir {
        if let Some(rel) = extraer_relativo_desde_prefijo(&lower, sin_prefijo, workdir) {
            return Some(if rel.is_empty() {
                ctx.raiz_caja.join("Work")
            } else {
                ctx.raiz_caja.join("Work").join(rel)
            });
        }
    }

    None
}

fn es_operacion_escritura(desired_access: u32, creation_disposition: u32) -> bool {
    matches!(
        creation_disposition,
        CREATE_NEW_DISP | CREATE_ALWAYS_DISP | OPEN_ALWAYS_DISP | TRUNCATE_EXISTING_DISP
    ) || (desired_access
        & (GENERIC_WRITE_MASK | GENERIC_ALL_MASK | FILE_WRITE_DATA_MASK | FILE_APPEND_DATA_MASK))
        != 0
}

pub unsafe fn resolver_ruta_caja_en_vista(
    ruta_original: &str,
    desired_access: u32,
    creation_disposition: u32,
) -> Option<PathBuf> {
    let ruta_caja = resolver_ruta_caja_segura(ruta_original)?;
    let escritura = es_operacion_escritura(desired_access, creation_disposition);
    let existe_en_caja = archivo_existe_win32_raw(&ruta_caja);

    if escritura {
        if let Some(parent) = ruta_caja.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if !existe_en_caja
            && matches!(creation_disposition, OPEN_EXISTING_DISP | OPEN_ALWAYS_DISP)
            && Path::new(ruta_original).is_file()
        {
            let _ = fs::copy(ruta_original, &ruta_caja);
        }
        registrar_ruta_virtualizada_una_vez(ruta_original, &ruta_caja);
        return Some(ruta_caja);
    }

    if existe_en_caja {
        registrar_ruta_virtualizada_una_vez(ruta_original, &ruta_caja);
        return Some(ruta_caja);
    }

    None
}

pub unsafe fn resolver_ruta_caja_lectura(ruta_original: &str) -> Option<PathBuf> {
    let ruta_caja = resolver_ruta_caja_segura(ruta_original)?;
    if archivo_existe_win32_raw(&ruta_caja) {
        Some(ruta_caja)
    } else {
        None
    }
}

pub unsafe fn inicializar_caja_aislamiento() {
    let Some(_guard) = GuardReentradaCaja::entrar() else {
        return;
    };

    if !puente_encendido() || !debe_activar_compatibilidad() {
        return;
    }

    let ajustes = obtener_ajustes_identidad();
    if ajustes.desactivar_hijos {
        type SetEnvWFn = unsafe extern "system" fn(*const u16, *const u16) -> BOOL;
        if let Some(set_env) = resolver_kernel32_fn::<SetEnvWFn>(b"SetEnvironmentVariableW\\0") {
            let wk = a_utf16_nulo("WIN7_BRIDGE_DESACTIVAR_HIJOS");
            let wv = a_utf16_nulo("1");
            let _ = set_env(wk.as_ptr(), wv.as_ptr());
        }
    }

    if !caja_activa_para_proceso_actual() {
        return;
    }

    let ctx = contexto_caja();
    let dir_temp = ctx.raiz_caja.join("Temp");
    let dir_work = ctx.raiz_caja.join("Work");
    let dir_local = ctx.raiz_caja.join("AppData").join("Local");
    let dir_roam = ctx.raiz_caja.join("AppData").join("Roaming");
    let dir_pd = ctx.raiz_caja.join("ProgramData");

    for dir in [&ctx.raiz_caja, &dir_temp, &dir_work, &dir_local, &dir_roam, &dir_pd] {
        if !es_ruta_protegida_windows(&dir.to_string_lossy()) {
            let _ = fs::create_dir_all(dir);
        }
    }

    type SetEnvWFn = unsafe extern "system" fn(*const u16, *const u16) -> BOOL;
    if let Some(set_env) = resolver_kernel32_fn::<SetEnvWFn>(b"SetEnvironmentVariableW\\0") {
        let temp_s = dir_temp.to_string_lossy().to_string();
        let vars = [
            ("WIN7_BRIDGE_CAJA", "1".to_string()),
            ("WIN7_BRIDGE_CAJA_DIR", ctx.raiz_caja.to_string_lossy().to_string()),
            ("TEMP", temp_s.clone()),
            ("TMP", temp_s),
        ];
        for (k, v) in vars {
            let wk = a_utf16_nulo(k);
            let wv = a_utf16_nulo(&v);
            let _ = set_env(wk.as_ptr(), wv.as_ptr());
        }
    }

    let exe = obtener_nombre_exe_actual();
    let pid = std::process::id();
    let identidad = resumen_identidad_activa();
    let herencia = if ajustes.desactivar_hijos {
        "DESACTIVADA por DesactivarHijos=1"
    } else {
        "ACTIVA hacia subprocesos seguros"
    };

    registrar_evento_bridge(
        "INFO",
        "caja_aislamiento",
        &format!(
            "Instalador encapsulado en Caja: exe={exe} (PID {pid}) | carpeta={} | identidad=[{identidad}] | shims=[version_bridge+api_shims] | hijos={herencia}",
            ctx.raiz_caja.display()
        ),
    );
}

#[no_mangle]
pub unsafe extern "system" fn CreateDirectoryW(
    lp_path_name: *const u16,
    lp_security_attributes: *mut c_void,
) -> BOOL {
    type NativeCreateDirFn = unsafe extern "system" fn(*const u16, *mut c_void) -> BOOL;
    let Some(native_fn) = resolver_kernel32_fn::<NativeCreateDirFn>(b"CreateDirectoryW\\0") else {
        return FALSE;
    };

    let Some(_guard) = GuardReentradaCaja::entrar() else {
        return native_fn(lp_path_name, lp_security_attributes);
    };

    if let Some(ruta_orig) = leer_utf16_opcional(lp_path_name) {
        if let Some(ruta_caja) = resolver_ruta_caja_segura(&ruta_orig) {
            if let Some(parent) = ruta_caja.parent() {
                let _ = fs::create_dir_all(parent);
            }
            registrar_ruta_virtualizada_una_vez(&ruta_orig, &ruta_caja);
            let w_caja = a_utf16_nulo(&ruta_caja.to_string_lossy());
            return native_fn(w_caja.as_ptr(), lp_security_attributes);
        }
    }

    native_fn(lp_path_name, lp_security_attributes)
}

#[no_mangle]
pub unsafe extern "system" fn Win7BridgeEstadoCaja() -> BOOL {
    if caja_activa_para_proceso_actual() {
        TRUE
    } else {
        FALSE
    }
}

#[no_mangle]
pub unsafe extern "system" fn Win7BridgeResolverRutaCajaW(
    ruta_entrada: *const u16,
    salida: *mut u16,
    capacidad_chars: u32,
) -> BOOL {
    if ruta_entrada.is_null() || salida.is_null() || capacidad_chars == 0 {
        return FALSE;
    }

    let Some(_guard) = GuardReentradaCaja::entrar() else {
        return FALSE;
    };

    let Some(orig) = leer_utf16_opcional(ruta_entrada) else {
        return FALSE;
    };
    let Some(en_caja) = resolver_ruta_caja_segura(&orig) else {
        return FALSE;
    };

    let utf16: Vec<u16> = en_caja.to_string_lossy().encode_utf16().collect();
    if utf16.len() + 1 > capacidad_chars as usize {
        *salida = 0;
        return FALSE;
    }

    core::ptr::copy_nonoverlapping(utf16.as_ptr(), salida, utf16.len());
    *salida.add(utf16.len()) = 0;
    TRUE
}
`;
}

export function generatePerfilHardwareRs(options: GeneratorOptions): string {
  const targetArchLabel = options.targetArch === 'i686' ? 'x86 (32-bit)' : 'x64 (64-bit)';
  return `use std::env;
use std::mem::{size_of, zeroed};
use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};
use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};

const KERNEL32_W: [u16; 13] = [
    b'k' as u16, b'e' as u16, b'r' as u16, b'n' as u16, b'e' as u16, b'l' as u16,
    b'3' as u16, b'2' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

#[repr(C)]
struct SystemInfoBridge {
    w_processor_architecture: u16,
    w_reserved: u16,
    dw_page_size: u32,
    lp_minimum_application_address: *mut core::ffi::c_void,
    lp_maximum_application_address: *mut core::ffi::c_void,
    dw_active_processor_mask: usize,
    dw_number_of_processors: u32,
    dw_processor_type: u32,
    dw_allocation_granularity: u32,
    w_processor_level: u16,
    w_processor_revision: u16,
}

#[repr(C)]
#[derive(Copy, Clone)]
struct LogicalProcInfoBridge {
    processor_mask: usize,
    relationship: u32,
    data: [u64; 2],
}

#[repr(C)]
#[derive(Default, Copy, Clone)]
struct SystemPowerStatusBridge {
    ac_line_status: u8,
    battery_flag: u8,
    battery_life_percent: u8,
    reserved1: u8,
    battery_life_time: u32,
    battery_full_life_time: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ModoOptimizacionHw {
    RendimientoMaximoLigero,
    EquilibradoMultitarea,
}

#[derive(Debug, Clone)]
pub struct PerfilHardwareWin7 {
    pub nucleos_logicos: u32,
    pub nucleos_fisicos: u32,
    pub ram_total_mb: u64,
    pub arquitectura_so: &'static str,
    pub en_corriente_ac: bool,
    pub tiene_bateria: bool,
    pub modo: ModoOptimizacionHw,
    pub resumen_es: String,
    pub recomendaciones_es: Vec<String>,
}

unsafe fn resolver_kernel32_fn<T>(nombre: &[u8]) -> Option<T> {
    let hmod = GetModuleHandleW(KERNEL32_W.as_ptr());
    if hmod.is_null() {
        return None;
    }
    let addr = GetProcAddress(hmod, nombre.as_ptr());
    addr.map(|p| core::mem::transmute_copy(&p))
}

fn detectar_arquitectura_sistema() -> &'static str {
    let arch_env = env::var("PROCESSOR_ARCHITECTURE").unwrap_or_default();
    let arch_wow = env::var("PROCESSOR_ARCHITEW6432").unwrap_or_default();
    if arch_env.eq_ignore_ascii_case("AMD64")
        || arch_wow.eq_ignore_ascii_case("AMD64")
        || env::var_os("ProgramW6432").is_some()
        || cfg!(target_arch = "x86_64")
    {
        "x64 (Windows 7 64-bit)"
    } else if arch_env.eq_ignore_ascii_case("x86") {
        "x86 (Windows 7 32-bit)"
    } else {
        "${targetArchLabel}"
    }
}

fn detectar_nucleos_fisicos(logicos_respaldo: u32) -> u32 {
    type GetLogicalProcFn = unsafe extern "system" fn(*mut LogicalProcInfoBridge, *mut u32) -> i32;
    unsafe {
        let Some(func) = resolver_kernel32_fn::<GetLogicalProcFn>(b"GetLogicalProcessorInformation\\0") else {
            return logicos_respaldo.max(1);
        };
        let mut len: u32 = 0;
        let _ = func(core::ptr::null_mut(), &mut len);
        if len == 0 {
            return logicos_respaldo.max(1);
        }
        let entry_size = size_of::<LogicalProcInfoBridge>() as u32;
        let count = (len / entry_size).max(1) as usize;
        let mut buffer = vec![
            LogicalProcInfoBridge {
                processor_mask: 0,
                relationship: 0,
                data: [0; 2],
            };
            count + 2
        ];
        let mut real_len = (buffer.len() * size_of::<LogicalProcInfoBridge>()) as u32;
        if func(buffer.as_mut_ptr(), &mut real_len) == 0 {
            return logicos_respaldo.max(1);
        }
        let usados = (real_len as usize) / size_of::<LogicalProcInfoBridge>();
        let fisicos = buffer[..usados]
            .iter()
            .filter(|item| item.relationship == 0)
            .count() as u32;
        fisicos.max(1)
    }
}

fn detectar_energia_ac() -> (bool, bool) {
    type GetPowerFn = unsafe extern "system" fn(*mut SystemPowerStatusBridge) -> i32;
    unsafe {
        let Some(func) = resolver_kernel32_fn::<GetPowerFn>(b"GetSystemPowerStatus\\0") else {
            return (true, false);
        };
        let mut st = SystemPowerStatusBridge::default();
        if func(&mut st) == 0 {
            return (true, false);
        }
        let sin_bateria = (st.battery_flag & 128) != 0;
        let en_ac = st.ac_line_status == 1 || (st.ac_line_status == 255 && sin_bateria);
        (en_ac, !sin_bateria)
    }
}

pub fn detectar_perfil_hardware() -> PerfilHardwareWin7 {
    let mut nucleos_logicos: u32 = env::var("NUMBER_OF_PROCESSORS")
        .ok()
        .and_then(|s| s.trim().parse::<u32>().ok())
        .unwrap_or(2)
        .max(1);

    unsafe {
        type GetNativeSysInfoFn = unsafe extern "system" fn(*mut SystemInfoBridge);
        if let Some(func) = resolver_kernel32_fn::<GetNativeSysInfoFn>(b"GetNativeSystemInfo\\0") {
            let mut info: SystemInfoBridge = zeroed();
            func(&mut info);
            if info.dw_number_of_processors > 0 {
                nucleos_logicos = info.dw_number_of_processors;
            }
        }
    }

    let nucleos_fisicos = detectar_nucleos_fisicos(nucleos_logicos);

    let mut ram_total_mb: u64 = 4096;
    unsafe {
        let mut mem: MEMORYSTATUSEX = zeroed();
        mem.dwLength = size_of::<MEMORYSTATUSEX>() as u32;
        if GlobalMemoryStatusEx(&mut mem) != 0 {
            ram_total_mb = (mem.ullTotalPhys / (1024 * 1024)).max(512);
        }
    }

    let arquitectura_so = detectar_arquitectura_sistema();
    let (en_corriente_ac, tiene_bateria) = detectar_energia_ac();

    let modo = if nucleos_fisicos <= 2 || nucleos_logicos <= 2 || ram_total_mb <= 8192 {
        ModoOptimizacionHw::RendimientoMaximoLigero
    } else if nucleos_logicos >= 4 && ram_total_mb > 8192 {
        ModoOptimizacionHw::EquilibradoMultitarea
    } else {
        ModoOptimizacionHw::RendimientoMaximoLigero
    };

    let (resumen_es, recomendaciones_es) = match modo {
        ModoOptimizacionHw::RendimientoMaximoLigero => (
            format!(
                "Perfil Ligero / Máximo Rendimiento ({} núcleos físicos / {} lógicos, {:.1} GB RAM, {}).",
                nucleos_fisicos,
                nucleos_logicos,
                ram_total_mb as f64 / 1024.0,
                arquitectura_so
            ),
            vec![
                "Priorizar ciclos de CPU reduciendo animaciones pesadas de escritorio y barra.".to_string(),
                if en_corriente_ac {
                    "Equipo conectado a corriente: activar plan de energía Alto rendimiento para evitar caídas de reloj.".to_string()
                } else {
                    "Equipo funcionando con batería: mantener plan Equilibrado hasta conectar el cargador.".to_string()
                },
                "Limpiar caché temporal segura (%TEMP%) y validar archivo de paginación administrado por Windows.".to_string(),
            ],
        ),
        ModoOptimizacionHw::EquilibradoMultitarea => (
            format!(
                "Perfil Equilibrado Multitarea ({} núcleos físicos / {} lógicos, {:.1} GB RAM, {}).",
                nucleos_fisicos,
                nucleos_logicos,
                ram_total_mb as f64 / 1024.0,
                arquitectura_so
            ),
            vec![
                "Conservar fluidez visual y multitarea sin recortes agresivos en el Escritorio.".to_string(),
                if en_corriente_ac {
                    "Corriente alterna detectada: habilitar plan Alto rendimiento para respuesta inmediata en apps modernas.".to_string()
                } else {
                    "En batería: conservar plan Equilibrado para proteger autonomía.".to_string()
                },
                "Verificar ausencia de truncatememory en bcdedit y depurar archivos temporales antiguos.".to_string(),
            ],
        ),
    };

    PerfilHardwareWin7 {
        nucleos_logicos,
        nucleos_fisicos,
        ram_total_mb,
        arquitectura_so,
        en_corriente_ac,
        tiene_bateria,
        modo,
        resumen_es,
        recomendaciones_es,
    }
}

pub fn imprimir_perfil_hardware(perfil: &PerfilHardwareWin7) {
    println!("==================================================================");
    println!("  PERFIL ADAPTATIVO DE HARDWARE (Windows 7 SP1)");
    println!("==================================================================");
    println!("Arquitectura SO   : {}", perfil.arquitectura_so);
    println!(
        "CPU detectada     : {} núcleos físicos / {} hilos lógicos",
        perfil.nucleos_fisicos, perfil.nucleos_logicos
    );
    println!(
        "RAM total         : {} MB ({:.2} GB)",
        perfil.ram_total_mb,
        perfil.ram_total_mb as f64 / 1024.0
    );
    println!(
        "Alimentación      : {}",
        if perfil.en_corriente_ac {
            "Conectado a corriente (AC)"
        } else {
            "Batería activa"
        }
    );
    println!("Perfil calculado  : {}", perfil.resumen_es);
    for rec in &perfil.recomendaciones_es {
        println!("  - {rec}");
    }
}
`;
}

export function generateAjustesWin7Rs(): string {
  return `use super::perfil_hardware::{detectar_perfil_hardware, ModoOptimizacionHw, PerfilHardwareWin7};
use std::env;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr::null_mut;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use windows_sys::Win32::Foundation::ERROR_SUCCESS;
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WRITE, REG_DWORD, REG_MULTI_SZ,
    REG_OPTION_NON_VOLATILE, REG_SZ, RegCloseKey, RegCreateKeyExW, RegOpenKeyExW,
    RegQueryValueExW, RegSetValueExW,
};

const SUBKEY_DESKTOP: &str = r"Control Panel\\Desktop";
const SUBKEY_VISUAL_FX: &str =
    r"Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VisualEffects";
const SUBKEY_EXPLORER_ADV: &str =
    r"Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced";
const SUBKEY_MEM_MGMT: &str =
    r"SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Memory Management";

const PLAN_ALTO_RENDIMIENTO: &str = "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c";
const PLAN_EQUILIBRADO: &str = "381b4222-f694-41f0-9685-ff5bb260df2e";

struct RegHandleGuard(HKEY);

impl Drop for RegHandleGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn timestamp_epoch() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn dir_base_win7bridge_escribible() -> PathBuf {
    let mut candidatas = Vec::new();
    if let Ok(v) = env::var("ProgramW6432") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    if let Ok(v) = env::var("ProgramFiles") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    candidatas.push(PathBuf::from(r"C:\\Program Files\\Win7Bridge"));
    if let Ok(v) = env::var("ProgramData") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    candidatas.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge"));

    for base in &candidatas {
        let probe = base.join("logs");
        if fs::create_dir_all(&probe).is_ok() {
            let test_file = probe.join(".write_probe");
            if fs::write(&test_file, "1").is_ok() {
                let _ = fs::remove_file(&test_file);
                return base.clone();
            }
        }
    }

    PathBuf::from(r"C:\\ProgramData\\Win7Bridge")
}

pub fn ruta_carpeta_backups_opt() -> PathBuf {
    let dir = dir_base_win7bridge_escribible().join("backups");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn ruta_log_optimizacion() -> PathBuf {
    let dir = dir_base_win7bridge_escribible().join("logs");
    let _ = fs::create_dir_all(&dir);
    dir.join("optimizacion.log")
}

pub fn registrar_log_optimizacion(linea: &str) {
    let ruta = ruta_log_optimizacion();
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(&ruta) {
        let _ = writeln!(f, "[t={}] {}", timestamp_epoch(), linea);
    }
}

unsafe fn leer_dword_reg(root: HKEY, subkey: &str, name: &str) -> Option<u32> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    if RegOpenKeyExW(root, wsub.as_ptr(), 0, KEY_READ, &mut hkey) != ERROR_SUCCESS {
        return None;
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let mut tipo: u32 = 0;
    let mut val: u32 = 0;
    let mut tam: u32 = std::mem::size_of::<u32>() as u32;
    if RegQueryValueExW(
        guard.0,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        &mut val as *mut u32 as *mut u8,
        &mut tam,
    ) == ERROR_SUCCESS
        && tipo == REG_DWORD
    {
        Some(val)
    } else {
        None
    }
}

unsafe fn escribir_dword_reg(root: HKEY, subkey: &str, name: &str, val: u32) -> Result<(), String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    let st = RegCreateKeyExW(
        root,
        wsub.as_ptr(),
        0,
        null_mut(),
        REG_OPTION_NON_VOLATILE,
        KEY_WRITE,
        null_mut(),
        &mut hkey,
        null_mut(),
    );
    if st != ERROR_SUCCESS {
        return Err(format!("No se pudo abrir '{subkey}' (código {st})."));
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let st2 = RegSetValueExW(
        guard.0,
        wname.as_ptr(),
        0,
        REG_DWORD,
        &val as *const u32 as *const u8,
        std::mem::size_of::<u32>() as u32,
    );
    if st2 == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("Error guardando DWORD {name} (código {st2})."))
    }
}

unsafe fn leer_sz_reg(root: HKEY, subkey: &str, name: &str) -> Option<String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    if RegOpenKeyExW(root, wsub.as_ptr(), 0, KEY_READ, &mut hkey) != ERROR_SUCCESS {
        return None;
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let mut tipo: u32 = 0;
    let mut tam: u32 = 0;
    if RegQueryValueExW(guard.0, wname.as_ptr(), null_mut(), &mut tipo, null_mut(), &mut tam)
        != ERROR_SUCCESS
        || (tipo != REG_SZ && tipo != REG_MULTI_SZ)
        || tam < 2
    {
        return None;
    }
    let mut buf = vec![0u16; (tam as usize) / 2];
    if RegQueryValueExW(
        guard.0,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        buf.as_mut_ptr() as *mut u8,
        &mut tam,
    ) != ERROR_SUCCESS
    {
        return None;
    }

    if tipo == REG_MULTI_SZ {
        let partes: Vec<String> = buf
            .split(|&c| c == 0)
            .map(String::from_utf16_lossy)
            .filter(|s| !s.trim().is_empty())
            .collect();
        if partes.is_empty() {
            None
        } else {
            Some(partes.join(" | "))
        }
    } else {
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        Some(String::from_utf16_lossy(&buf[..len]))
    }
}

unsafe fn escribir_sz_reg(root: HKEY, subkey: &str, name: &str, value: &str) -> Result<(), String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    let st = RegCreateKeyExW(
        root,
        wsub.as_ptr(),
        0,
        null_mut(),
        REG_OPTION_NON_VOLATILE,
        KEY_WRITE,
        null_mut(),
        &mut hkey,
        null_mut(),
    );
    if st != ERROR_SUCCESS {
        return Err(format!("No se pudo abrir '{subkey}' (código {st})."));
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let wval = to_wide_null(value);
    let st2 = RegSetValueExW(
        guard.0,
        wname.as_ptr(),
        0,
        REG_SZ,
        wval.as_ptr() as *const u8,
        (wval.len() * std::mem::size_of::<u16>()) as u32,
    );
    if st2 == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("Error guardando REG_SZ {name} (código {st2})."))
    }
}

fn consultar_guid_energia_activo() -> Option<String> {
    let out = Command::new("powercfg").args(["/getactivescheme"]).output().ok()?;
    let texto = String::from_utf8_lossy(&out.stdout);
    for token in texto.split_whitespace() {
        let limpio = token.trim_matches(|c: char| !c.is_ascii_hexdigit() && c != '-');
        if limpio.len() == 36 && limpio.chars().filter(|&c| c == '-').count() == 4 {
            return Some(limpio.to_ascii_lowercase());
        }
    }
    None
}

pub fn exportar_respaldo_optimizacion() -> Result<PathBuf, String> {
    let backups_dir = ruta_carpeta_backups_opt();
    let archivo_principal = backups_dir.join("optimizacion_backup.txt");
    let archivo_historico = backups_dir.join(format!("optimizacion_backup_{}.txt", timestamp_epoch()));

    let power_guid = consultar_guid_energia_activo().unwrap_or_else(|| PLAN_EQUILIBRADO.to_string());
    unsafe {
        let menu_delay = leer_sz_reg(HKEY_CURRENT_USER, SUBKEY_DESKTOP, "MenuShowDelay")
            .unwrap_or_else(|| "400".to_string());
        let drag_full = leer_sz_reg(HKEY_CURRENT_USER, SUBKEY_DESKTOP, "DragFullWindows")
            .unwrap_or_else(|| "1".to_string());
        let visual_fx = leer_dword_reg(HKEY_CURRENT_USER, SUBKEY_VISUAL_FX, "VisualFXSetting")
            .map(|v| v.to_string())
            .unwrap_or_else(|| "0".to_string());
        let taskbar_anim =
            leer_dword_reg(HKEY_CURRENT_USER, SUBKEY_EXPLORER_ADV, "TaskbarAnimations")
                .map(|v| v.to_string())
                .unwrap_or_else(|| "1".to_string());
        let listview_alpha =
            leer_dword_reg(HKEY_CURRENT_USER, SUBKEY_EXPLORER_ADV, "ListviewAlphaSelect")
                .map(|v| v.to_string())
                .unwrap_or_else(|| "1".to_string());
        let paging_files = leer_sz_reg(HKEY_LOCAL_MACHINE, SUBKEY_MEM_MGMT, "PagingFiles")
            .unwrap_or_else(|| "?:\\\\pagefile.sys".to_string());

        let contenido = format!(
            "PowerSchemeGuid={power_guid}\\nMenuShowDelay={menu_delay}\\nDragFullWindows={drag_full}\\nVisualFXSetting={visual_fx}\\nTaskbarAnimations={taskbar_anim}\\nListviewAlphaSelect={listview_alpha}\\nPagingFiles={paging_files}\\n"
        );

        let _ = fs::write(&archivo_historico, &contenido);
        if !archivo_principal.exists() {
            fs::write(&archivo_principal, &contenido)
                .map_err(|e| format!("No se pudo guardar respaldo inicial: {e}"))?;
        }
    }

    registrar_log_optimizacion(&format!(
        "Respaldo de registro y energía exportado en {}",
        archivo_principal.display()
    ));
    Ok(archivo_principal)
}

fn verificar_memoria_y_paginacion() -> Vec<String> {
    let mut notas = Vec::new();

    if let Ok(out) = Command::new("bcdedit").args(["/enum", "{current}"]).output() {
        let texto = String::from_utf8_lossy(&out.stdout).to_ascii_lowercase();
        if texto.contains("truncatememory") || texto.contains("removememory") {
            notas.push(
                "[ALERTA RAM] Se detectó 'truncatememory' o límite en bcdedit. Ejecuta como Administrador: bcdedit /deletevalue {current} truncatememory"
                    .to_string(),
            );
            registrar_log_optimizacion("ALERTA bcdedit: truncatememory detectado en {current}.");
        } else {
            notas.push("BCD sin límites artificiales de memoria RAM (truncatememory ausente).".to_string());
        }
    } else {
        notas.push("Verificación bcdedit omitida (requiere consola elevada de Administrador).".to_string());
    }

    let paging = unsafe { leer_sz_reg(HKEY_LOCAL_MACHINE, SUBKEY_MEM_MGMT, "PagingFiles") };
    match paging {
        Some(ref v) if v.to_ascii_lowercase().contains("pagefile.sys") => {
            if v.contains("0 0") || !v.chars().any(|c| c.is_ascii_digit()) {
                notas.push(format!("Archivo de paginación gestionado por el sistema ({v})."));
            } else {
                notas.push(format!("Archivo de paginación configurado manualmente ({v}). Se conserva sin alteraciones bruscas."));
            }
        }
        _ => {
            let wsub = to_wide_null(SUBKEY_MEM_MGMT);
            unsafe {
                let mut hkey: HKEY = null_mut();
                if RegOpenKeyExW(HKEY_LOCAL_MACHINE, wsub.as_ptr(), 0, KEY_WRITE, &mut hkey) == ERROR_SUCCESS {
                    let guard = RegHandleGuard(hkey);
                    let wname = to_wide_null("PagingFiles");
                    let multi: Vec<u16> = "?:\\\\pagefile.sys\\0\\0".encode_utf16().collect();
                    if RegSetValueExW(
                        guard.0,
                        wname.as_ptr(),
                        0,
                        REG_MULTI_SZ,
                        multi.as_ptr() as *const u8,
                        (multi.len() * std::mem::size_of::<u16>()) as u32,
                    ) == ERROR_SUCCESS
                    {
                        notas.push("Archivo de paginación restaurado a gestión automática de Windows (?:\\\\pagefile.sys).".to_string());
                        registrar_log_optimizacion("PagingFiles restaurado a ?:pagefile.sys gestionado por el sistema.");
                    } else {
                        notas.push("PagingFiles deshabilitado; activa 'Tamaño administrado por el sistema' en Propiedades del sistema.".to_string());
                    }
                } else {
                    notas.push("PagingFiles no verificable sin privilegios de Administrador.".to_string());
                }
            }
        }
    }

    notas
}

fn es_carpeta_temp_segura(dir: &Path) -> bool {
    let raw = dir.to_string_lossy().replace('/', "\\\\").to_lowercase();
    if raw.contains(r"\\windows\\system32") || raw.contains(r"\\windows\\syswow64") || raw.contains(r"\\winsxs") {
        return false;
    }
    raw.ends_with(r"\\temp") || raw.contains(r"\\appdata\\local\\temp")
}

fn limpiar_carpeta_temp_segura(dir: &Path, edad_minima: Duration) -> (usize, u64) {
    if !dir.is_dir() || !es_carpeta_temp_segura(dir) {
        return (0, 0);
    }
    let Ok(entradas) = fs::read_dir(dir) else {
        return (0, 0);
    };
    let ahora = SystemTime::now();
    let mut archivos_borrados = 0usize;
    let mut bytes_liberados = 0u64;

    for entrada in entradas.flatten() {
        let ruta = entrada.path();
        let Ok(meta) = entrada.metadata() else {
            continue;
        };
        let antiguo = meta
            .modified()
            .ok()
            .and_then(|m| ahora.duration_since(m).ok())
            .map(|d| d >= edad_minima)
            .unwrap_or(false);
        if !antiguo {
            continue;
        }
        if meta.is_file() {
            let tam = meta.len();
            if fs::remove_file(&ruta).is_ok() {
                archivos_borrados += 1;
                bytes_liberados += tam;
            }
        } else if meta.is_dir() {
            let nombre = ruta
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if nombre.starts_with("tmp") || nombre.starts_with("win7bridge") || nombre.ends_with(".tmp") {
                if fs::remove_dir_all(&ruta).is_ok() {
                    archivos_borrados += 1;
                }
            }
        }
    }

    (archivos_borrados, bytes_liberados)
}

pub fn ejecutar_limpieza_temporal_segura() -> (usize, u64) {
    let mut candidatas = Vec::new();
    for var in ["TEMP", "TMP"] {
        if let Ok(val) = env::var(var) {
            candidatas.push(PathBuf::from(val));
        }
    }
    if let Ok(local_app) = env::var("LOCALAPPDATA") {
        candidatas.push(PathBuf::from(local_app).join("Temp"));
    }

    let mut total_archivos = 0usize;
    let mut total_bytes = 0u64;
    let mut vistas = std::collections::HashSet::new();

    for dir in candidatas {
        let key = dir.to_string_lossy().to_lowercase();
        if !vistas.insert(key) {
            continue;
        }
        let (a, b) = limpiar_carpeta_temp_segura(&dir, Duration::from_secs(60 * 60 * 12));
        total_archivos += a;
        total_bytes += b;
    }

    registrar_log_optimizacion(&format!(
        "Limpieza segura de temporales: {total_archivos} elemento(s), {:.2} MB liberados.",
        total_bytes as f64 / (1024.0 * 1024.0)
    ));
    (total_archivos, total_bytes)
}

pub fn aplicar_optimizacion_adaptativa() -> Result<PerfilHardwareWin7, String> {
    let backup_path = exportar_respaldo_optimizacion()?;
    let perfil = detectar_perfil_hardware();

    registrar_log_optimizacion(&format!("Iniciando optimización adaptativa: {}", perfil.resumen_es));

    if perfil.en_corriente_ac {
        let _ = Command::new("powercfg")
            .args(["/setactive", PLAN_ALTO_RENDIMIENTO])
            .output();
        registrar_log_optimizacion("Plan de energía cambiado a Alto rendimiento (AC conectado).");
    } else {
        let _ = Command::new("powercfg")
            .args(["/setactive", PLAN_EQUILIBRADO])
            .output();
        registrar_log_optimizacion("Batería activa: plan mantenido en Equilibrado.");
    }

    unsafe {
        match perfil.modo {
            ModoOptimizacionHw::RendimientoMaximoLigero => {
                escribir_dword_reg(HKEY_CURRENT_USER, SUBKEY_VISUAL_FX, "VisualFXSetting", 2)?;
                escribir_dword_reg(HKEY_CURRENT_USER, SUBKEY_EXPLORER_ADV, "TaskbarAnimations", 0)?;
                escribir_dword_reg(HKEY_CURRENT_USER, SUBKEY_EXPLORER_ADV, "ListviewAlphaSelect", 0)?;
                escribir_sz_reg(HKEY_CURRENT_USER, SUBKEY_DESKTOP, "DragFullWindows", "0")?;
                escribir_sz_reg(HKEY_CURRENT_USER, SUBKEY_DESKTOP, "MenuShowDelay", "120")?;
                registrar_log_optimizacion("Efectos visuales ajustados a Máximo rendimiento para CPU ligera/media.");
            }
            ModoOptimizacionHw::EquilibradoMultitarea => {
                escribir_dword_reg(HKEY_CURRENT_USER, SUBKEY_VISUAL_FX, "VisualFXSetting", 0)?;
                escribir_dword_reg(HKEY_CURRENT_USER, SUBKEY_EXPLORER_ADV, "TaskbarAnimations", 1)?;
                escribir_sz_reg(HKEY_CURRENT_USER, SUBKEY_DESKTOP, "MenuShowDelay", "200")?;
                registrar_log_optimizacion("Efectos visuales mantenidos en modo Equilibrado Multitarea.");
            }
        }
    }

    let notas_mem = verificar_memoria_y_paginacion();
    for nota in &notas_mem {
        println!("[Memoria/BCD] {nota}");
    }

    let (archivos, bytes) = ejecutar_limpieza_temporal_segura();
    println!(
        "[Limpieza segura] {archivos} archivo(s) temporal(es) depurado(s) ({:.2} MB). Respaldo en {}.",
        bytes as f64 / (1024.0 * 1024.0),
        backup_path.display()
    );

    Ok(perfil)
}

pub fn restaurar_ajustes_originales() -> Result<String, String> {
    let backup_path = ruta_carpeta_backups_opt().join("optimizacion_backup.txt");
    if !backup_path.exists() {
        return Err(format!(
            "No existe respaldo previo en '{}'. No se aplicaron cambios de reversión.",
            backup_path.display()
        ));
    }

    let raw = fs::read_to_string(&backup_path)
        .map_err(|e| format!("No se pudo leer el respaldo de optimización: {e}"))?;

    let mut power_guid = PLAN_EQUILIBRADO.to_string();
    let mut menu_delay = "400".to_string();
    let mut drag_full = "1".to_string();
    let mut visual_fx: u32 = 0;
    let mut taskbar_anim: u32 = 1;
    let mut listview_alpha: u32 = 1;

    for linea in raw.lines() {
        if let Some(v) = linea.strip_prefix("PowerSchemeGuid=") {
            if !v.trim().is_empty() {
                power_guid = v.trim().to_string();
            }
        } else if let Some(v) = linea.strip_prefix("MenuShowDelay=") {
            menu_delay = v.trim().to_string();
        } else if let Some(v) = linea.strip_prefix("DragFullWindows=") {
            drag_full = v.trim().to_string();
        } else if let Some(v) = linea.strip_prefix("VisualFXSetting=") {
            visual_fx = v.trim().parse::<u32>().unwrap_or(0);
        } else if let Some(v) = linea.strip_prefix("TaskbarAnimations=") {
            taskbar_anim = v.trim().parse::<u32>().unwrap_or(1);
        } else if let Some(v) = linea.strip_prefix("ListviewAlphaSelect=") {
            listview_alpha = v.trim().parse::<u32>().unwrap_or(1);
        }
    }

    let _ = Command::new("powercfg").args(["/setactive", &power_guid]).output();

    unsafe {
        escribir_dword_reg(HKEY_CURRENT_USER, SUBKEY_VISUAL_FX, "VisualFXSetting", visual_fx)?;
        escribir_dword_reg(HKEY_CURRENT_USER, SUBKEY_EXPLORER_ADV, "TaskbarAnimations", taskbar_anim)?;
        escribir_dword_reg(HKEY_CURRENT_USER, SUBKEY_EXPLORER_ADV, "ListviewAlphaSelect", listview_alpha)?;
        escribir_sz_reg(HKEY_CURRENT_USER, SUBKEY_DESKTOP, "DragFullWindows", &drag_full)?;
        escribir_sz_reg(HKEY_CURRENT_USER, SUBKEY_DESKTOP, "MenuShowDelay", &menu_delay)?;
    }

    registrar_log_optimizacion(&format!(
        "Ajustes originales restaurados desde {} (plan energía {power_guid}).",
        backup_path.display()
    ));

    Ok(format!(
        "Ajustes visuales y plan de energía ({power_guid}) restaurados desde {}.",
        backup_path.display()
    ))
}
`;
}

export function generateAuditoriaSeguridadRs(): string {
  return `use std::collections::HashSet;
use std::env;
use std::ffi::OsString;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::mem::{size_of, zeroed};
use std::os::windows::ffi::OsStringExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr::null_mut;
use std::time::{SystemTime, UNIX_EPOCH};
use windows_sys::Win32::Foundation::{CloseHandle, ERROR_SUCCESS, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
    TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress, LoadLibraryW};
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY,
    REG_EXPAND_SZ, REG_SZ, RegCloseKey, RegEnumValueW, RegOpenKeyExW,
};
use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};

const KERNEL32_W: [u16; 13] = [
    b'k' as u16, b'e' as u16, b'r' as u16, b'n' as u16, b'e' as u16, b'l' as u16,
    b'3' as u16, b'2' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

const WINTRUST_W: [u16; 13] = [
    b'w' as u16, b'i' as u16, b'n' as u16, b't' as u16, b'r' as u16, b'u' as u16,
    b's' as u16, b't' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

#[repr(C)]
struct GuidBridge {
    data1: u32,
    data2: u16,
    data3: u16,
    data4: [u8; 8],
}

#[repr(C)]
struct WinTrustFileInfoBridge {
    cb_struct: u32,
    pcwsz_file_path: *const u16,
    h_file: *mut core::ffi::c_void,
    pg_known_subject: *const GuidBridge,
}

#[repr(C)]
struct WinTrustDataBridge {
    cb_struct: u32,
    p_policy_callback_data: *mut core::ffi::c_void,
    p_sip_client_data: *mut core::ffi::c_void,
    dw_ui_choice: u32,
    fdw_revocation_checks: u32,
    dw_union_choice: u32,
    p_file: *mut WinTrustFileInfoBridge,
    dw_state_action: u32,
    h_wvt_state_data: *mut core::ffi::c_void,
    pwsz_url_reference: *const u16,
    dw_prov_flags: u32,
    dw_ui_context: u32,
}

#[derive(Debug, Clone)]
pub struct HallazgoSeguridad {
    pub origen: String,
    pub nombre: String,
    pub ruta_archivo: String,
    pub pid: Option<u32>,
    pub firmado_digitalmente: bool,
    pub motivo_es: String,
}

#[derive(Debug, Clone)]
pub struct ResumenAuditoriaSeguridad {
    pub hallazgos: Vec<HallazgoSeguridad>,
    pub motor_av_oficial: String,
    pub resultado_av_es: String,
}

struct RegAuditGuard(HKEY);

impl Drop for RegAuditGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn normalizar_ruta(ruta: &str) -> String {
    ruta.trim()
        .trim_matches('"')
        .replace('/', "\\\\")
        .to_lowercase()
}

fn es_ruta_protegida_windows(ruta: &Path) -> bool {
    let norm = normalizar_ruta(&ruta.to_string_lossy());
    norm.is_empty()
        || norm.starts_with(r"c:\\windows")
        || norm.contains(r"\\system32")
        || norm.contains(r"\\syswow64")
        || norm.contains(r"\\winsxs")
        || norm.contains(r"\\win7bridge\\")
}

fn dir_base_cuarentena_y_perfiles() -> PathBuf {
    let mut candidatas = Vec::new();
    if let Ok(v) = env::var("ProgramW6432") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    if let Ok(v) = env::var("ProgramFiles") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    candidatas.push(PathBuf::from(r"C:\\Program Files\\Win7Bridge"));
    if let Ok(v) = env::var("ProgramData") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    candidatas.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge"));

    for base in &candidatas {
        let probe = base.join("cuarentena");
        if fs::create_dir_all(&probe).is_ok() {
            let marker = probe.join(".write_probe");
            if fs::write(&marker, "1").is_ok() {
                let _ = fs::remove_file(&marker);
                return base.clone();
            }
        }
    }
    PathBuf::from(r"C:\\ProgramData\\Win7Bridge")
}

pub fn ruta_cuarentena() -> PathBuf {
    let p = dir_base_cuarentena_y_perfiles().join("cuarentena");
    let _ = fs::create_dir_all(&p);
    p
}

fn ruta_lista_ignorados() -> PathBuf {
    let perfiles = dir_base_cuarentena_y_perfiles().join("perfiles");
    let _ = fs::create_dir_all(&perfiles);
    perfiles.join("amenazas_ignoradas.txt")
}

fn cargar_ignorados() -> HashSet<String> {
    let mut set = HashSet::new();
    if let Ok(raw) = fs::read_to_string(ruta_lista_ignorados()) {
        for linea in raw.lines() {
            let n = normalizar_ruta(linea);
            if !n.is_empty() {
                set.insert(n);
            }
        }
    }
    set
}

pub fn ignorar_hallazgo(ruta_archivo: &str) -> Result<String, String> {
    let norm = normalizar_ruta(ruta_archivo);
    if norm.is_empty() {
        return Err("Ruta vacía: indica el ejecutable a ignorar.".to_string());
    }
    let lista = ruta_lista_ignorados();
    let mut actuales = cargar_ignorados();
    if actuales.insert(norm.clone()) {
        let mut f = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&lista)
            .map_err(|e| format!("No se pudo guardar en lista de ignorados: {e}"))?;
        writeln!(f, "{norm}").map_err(|e| format!("Error escribiendo ignorados: {e}"))?;
    }
    Ok(format!("'{ruta_archivo}' agregado a la lista segura de ignorados ({}).", lista.display()))
}

pub fn aislar_en_cuarentena(ruta_archivo: &Path) -> Result<String, String> {
    if !ruta_archivo.exists() || !ruta_archivo.is_file() {
        return Err(format!("El archivo '{}' no existe o no es un archivo regular.", ruta_archivo.display()));
    }
    if es_ruta_protegida_windows(ruta_archivo) {
        return Err(format!(
            "Operación bloqueada por seguridad: '{}' pertenece al sistema Windows o Win7Bridge.",
            ruta_archivo.display()
        ));
    }

    let carpeta = ruta_cuarentena();
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let nombre = ruta_archivo
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("archivo_sospechoso");

    let destino = carpeta.join(format!("{nombre}_{stamp}.cuarentena"));
    let meta = carpeta.join(format!("{nombre}_{stamp}.cuarentena.meta.txt"));

    if fs::rename(ruta_archivo, &destino).is_err() {
        fs::copy(ruta_archivo, &destino)
            .map_err(|e| format!("No se pudo copiar a cuarentena (¿archivo en uso?): {e}"))?;
        if let Err(e) = fs::remove_file(ruta_archivo) {
            let _ = fs::remove_file(&destino);
            return Err(format!(
                "El archivo está bloqueado por un proceso activo y no pudo moverse todavía ({e}). Cierra el proceso primero."
            ));
        }
    }

    let _ = fs::write(
        &meta,
        format!("Origen={}\\nTimestamp={stamp}\\n", ruta_archivo.display()),
    );

    Ok(format!(
        "Archivo aislado en cuarentena (no se eliminó definitivamente): {}",
        destino.display()
    ))
}

pub fn verificar_firma_digital(ruta: &Path) -> bool {
    if !ruta.is_file() {
        return false;
    }
    type WinVerifyTrustFn = unsafe extern "system" fn(
        *mut core::ffi::c_void,
        *mut GuidBridge,
        *mut core::ffi::c_void,
    ) -> i32;

    unsafe {
        let mut hmod = GetModuleHandleW(WINTRUST_W.as_ptr());
        if hmod.is_null() {
            hmod = LoadLibraryW(WINTRUST_W.as_ptr());
        }
        if hmod.is_null() {
            return false;
        }
        let Some(addr) = GetProcAddress(hmod, b"WinVerifyTrust\\0".as_ptr()) else {
            return false;
        };
        let win_verify: WinVerifyTrustFn = core::mem::transmute_copy(&addr);

        let wpath = to_wide_null(&ruta.to_string_lossy());
        let mut policy = GuidBridge {
            data1: 0x00AA_C56B,
            data2: 0xCD44,
            data3: 0x11D0,
            data4: [0x8C, 0xC2, 0x00, 0xC0, 0x4F, 0xC2, 0x95, 0xEE],
        };
        let mut file_info = WinTrustFileInfoBridge {
            cb_struct: size_of::<WinTrustFileInfoBridge>() as u32,
            pcwsz_file_path: wpath.as_ptr(),
            h_file: null_mut(),
            pg_known_subject: null_mut(),
        };
        let mut data = WinTrustDataBridge {
            cb_struct: size_of::<WinTrustDataBridge>() as u32,
            p_policy_callback_data: null_mut(),
            p_sip_client_data: null_mut(),
            dw_ui_choice: 2,          // WTD_UI_NONE
            fdw_revocation_checks: 0, // WTD_REVOKE_NONE
            dw_union_choice: 1,       // WTD_CHOICE_FILE
            p_file: &mut file_info,
            dw_state_action: 1,       // WTD_STATEACTION_VERIFY
            h_wvt_state_data: null_mut(),
            pwsz_url_reference: null_mut(),
            dw_prov_flags: 0x1000,    // WTD_CACHE_ONLY_URL_RETRIEVAL
            dw_ui_context: 0,
        };

        let status = win_verify(
            INVALID_HANDLE_VALUE,
            &mut policy,
            &mut data as *mut WinTrustDataBridge as *mut core::ffi::c_void,
        );

        data.dw_state_action = 2; // WTD_STATEACTION_CLOSE
        let _ = win_verify(
            INVALID_HANDLE_VALUE,
            &mut policy,
            &mut data as *mut WinTrustDataBridge as *mut core::ffi::c_void,
        );

        status == 0
    }
}

fn es_ruta_sospechosa_usuario(ruta_norm: &str) -> bool {
    ruta_norm.contains(r"\\appdata\\local\\temp\\")
        || ruta_norm.contains(r"\\windows\\temp\\")
        || ruta_norm.contains(r"\\temp\\")
        || ruta_norm.contains(r"\\tmp\\")
        || ruta_norm.contains(r"\\appdata\\roaming\\")
}

fn extraer_ejecutable_de_comando(comando: &str) -> Option<String> {
    let trimmed = comando.trim();
    if trimmed.is_empty() {
        return None;
    }
    let candidato = if let Some(rest) = trimmed.strip_prefix('"') {
        rest.split('"').next().unwrap_or("")
    } else if let Some(idx) = trimmed.to_ascii_lowercase().find(".exe") {
        &trimmed[..idx + 4]
    } else {
        trimmed.split_whitespace().next().unwrap_or("")
    };
    let limpio = candidato.trim().trim_matches('"');
    if limpio.is_empty() {
        None
    } else {
        Some(limpio.to_string())
    }
}

fn inspeccionar_clave_run(
    root: HKEY,
    subkey: &str,
    flags: u32,
    etiqueta: &str,
    ignorados: &HashSet<String>,
    hallazgos: &mut Vec<HallazgoSeguridad>,
) {
    let wsub = to_wide_null(subkey);
    unsafe {
        let mut hkey: HKEY = null_mut();
        if RegOpenKeyExW(root, wsub.as_ptr(), 0, KEY_READ | flags, &mut hkey) != ERROR_SUCCESS {
            return;
        }
        let guard = RegAuditGuard(hkey);
        let mut idx: u32 = 0;
        loop {
            let mut val_name = [0u16; 260];
            let mut val_name_len: u32 = val_name.len() as u32;
            let mut tipo: u32 = 0;
            let mut data = [0u8; 2048];
            let mut data_len: u32 = data.len() as u32;
            let st = RegEnumValueW(
                guard.0,
                idx,
                val_name.as_mut_ptr(),
                &mut val_name_len,
                null_mut(),
                &mut tipo,
                data.as_mut_ptr(),
                &mut data_len,
            );
            if st != ERROR_SUCCESS {
                break;
            }
            idx += 1;
            if tipo != REG_SZ && tipo != REG_EXPAND_SZ {
                continue;
            }
            let nombre = String::from_utf16_lossy(&val_name[..val_name_len as usize]);
            let wide_slice = std::slice::from_raw_parts(
                data.as_ptr() as *const u16,
                (data_len as usize) / 2,
            );
            let nul_pos = wide_slice.iter().position(|&c| c == 0).unwrap_or(wide_slice.len());
            let comando = String::from_utf16_lossy(&wide_slice[..nul_pos]);
            let Some(exe) = extraer_ejecutable_de_comando(&comando) else {
                continue;
            };
            let norm = normalizar_ruta(&exe);
            if ignorados.contains(&norm) || es_ruta_protegida_windows(Path::new(&exe)) {
                continue;
            }
            let en_temp_appdata = es_ruta_sospechosa_usuario(&norm);
            let firmado = verificar_firma_digital(Path::new(&exe));
            if en_temp_appdata || !firmado {
                hallazgos.push(HallazgoSeguridad {
                    origen: etiqueta.to_string(),
                    nombre,
                    ruta_archivo: exe,
                    pid: None,
                    firmado_digitalmente: firmado,
                    motivo_es: if en_temp_appdata && !firmado {
                        "Entrada de inicio sin firma digital ejecutándose desde Temp/AppData.".to_string()
                    } else if en_temp_appdata {
                        "Entrada de inicio apuntando a carpeta temporal (%TEMP%/%APPDATA%).".to_string()
                    } else {
                        "Ejecutable en inicio automático sin firma digital válida.".to_string()
                    },
                });
            }
        }
    }
}

fn escanear_carpetas_inicio_y_tareas(
    ignorados: &HashSet<String>,
    hallazgos: &mut Vec<HallazgoSeguridad>,
) {
    let mut carpetas = Vec::new();
    if let Ok(appdata) = env::var("APPDATA") {
        carpetas.push(
            PathBuf::from(appdata)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
                .join("Startup"),
        );
    }
    if let Ok(progdata) = env::var("ProgramData") {
        carpetas.push(
            PathBuf::from(progdata)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
                .join("Startup"),
        );
    }

    for dir in carpetas {
        if let Ok(entries) = fs::read_dir(&dir) {
            for e in entries.flatten() {
                let ruta = e.path();
                if !ruta.is_file() {
                    continue;
                }
                let ext = ruta
                    .extension()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if matches!(ext.as_str(), "exe" | "bat" | "cmd" | "vbs" | "ps1" | "js") {
                    let s = ruta.to_string_lossy().to_string();
                    let norm = normalizar_ruta(&s);
                    if ignorados.contains(&norm) {
                        continue;
                    }
                    let firmado = ext == "exe" && verificar_firma_digital(&ruta);
                    if !firmado {
                        hallazgos.push(HallazgoSeguridad {
                            origen: "Carpeta Inicio".to_string(),
                            nombre: ruta
                                .file_name()
                                .and_then(|n| n.to_str())
                                .unwrap_or("inicio")
                                .to_string(),
                            ruta_archivo: s,
                            pid: None,
                            firmado_digitalmente: false,
                            motivo_es: "Script o binario sin firma ubicado directamente en Startup.".to_string(),
                        });
                    }
                }
            }
        }
    }

    if let Ok(out) = Command::new("schtasks").args(["/query", "/fo", "CSV", "/v"]).output() {
        let texto = String::from_utf8_lossy(&out.stdout);
        for linea in texto.lines().skip(1) {
            let cols: Vec<&str> = linea.split("\",\"").collect();
            if cols.len() < 9 {
                continue;
            }
            let tarea = cols[1].trim_matches('"');
            let accion = cols[8].trim_matches('"');
            let Some(exe) = extraer_ejecutable_de_comando(accion) else {
                continue;
            };
            let norm = normalizar_ruta(&exe);
            if !es_ruta_sospechosa_usuario(&norm) || ignorados.contains(&norm) {
                continue;
            }
            let firmado = verificar_firma_digital(Path::new(&exe));
            if !firmado {
                hallazgos.push(HallazgoSeguridad {
                    origen: "Tarea Programada".to_string(),
                    nombre: tarea.to_string(),
                    ruta_archivo: exe,
                    pid: None,
                    firmado_digitalmente: false,
                    motivo_es: "Tarea programada apuntando a binario sin firma en %TEMP%/%APPDATA%.".to_string(),
                });
            }
        }
    }
}

fn escanear_procesos_activos(
    ignorados: &HashSet<String>,
    hallazgos: &mut Vec<HallazgoSeguridad>,
) {
    type QueryFullNameFn =
        unsafe extern "system" fn(*mut core::ffi::c_void, u32, *mut u16, *mut u32) -> i32;

    unsafe {
        let hmod = GetModuleHandleW(KERNEL32_W.as_ptr());
        let query_name_fn: Option<QueryFullNameFn> = if hmod.is_null() {
            None
        } else {
            GetProcAddress(hmod, b"QueryFullProcessImageNameW\\0".as_ptr())
                .map(|p| core::mem::transmute_copy(&p))
        };

        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return;
        }

        let mut pe: PROCESSENTRY32W = zeroed();
        pe.dwSize = size_of::<PROCESSENTRY32W>() as u32;

        if Process32FirstW(snap, &mut pe) != 0 {
            loop {
                let hproc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pe.th32ProcessID);
                if !hproc.is_null() {
                    if let Some(qfn) = query_name_fn {
                        let mut buf = [0u16; 1024];
                        let mut len = buf.len() as u32;
                        if qfn(hproc, 0, buf.as_mut_ptr(), &mut len) != 0 && len > 0 {
                            let ruta = OsString::from_wide(&buf[..len as usize])
                                .to_string_lossy()
                                .to_string();
                            let norm = normalizar_ruta(&ruta);
                            if es_ruta_sospechosa_usuario(&norm)
                                && !es_ruta_protegida_windows(Path::new(&ruta))
                                && !ignorados.contains(&norm)
                            {
                                let firmado = verificar_firma_digital(Path::new(&ruta));
                                if !firmado {
                                    let len_exe = pe
                                        .szExeFile
                                        .iter()
                                        .position(|&c| c == 0)
                                        .unwrap_or(pe.szExeFile.len());
                                    let nombre = OsString::from_wide(&pe.szExeFile[..len_exe])
                                        .to_string_lossy()
                                        .to_string();
                                    hallazgos.push(HallazgoSeguridad {
                                        origen: "Proceso Activo".to_string(),
                                        nombre,
                                        ruta_archivo: ruta,
                                        pid: Some(pe.th32ProcessID),
                                        firmado_digitalmente: false,
                                        motivo_es: "Proceso activo sin firma digital ejecutándose desde ruta temporal.".to_string(),
                                    });
                                }
                            }
                        }
                    }
                    CloseHandle(hproc);
                }

                if Process32NextW(snap, &mut pe) == 0 {
                    break;
                }
            }
        }

        CloseHandle(snap);
    }
}

pub fn ejecutar_escaneo_antivirus_oficial() -> (String, String) {
    let mut rutas_mp = Vec::new();
    for var in ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(base) = env::var(var) {
            rutas_mp.push(("Microsoft Security Essentials", PathBuf::from(&base).join("Microsoft Security Client").join("MpCmdRun.exe")));
            rutas_mp.push(("Windows Defender", PathBuf::from(&base).join("Windows Defender").join("MpCmdRun.exe")));
        }
    }

    for (nombre, exe) in rutas_mp {
        if exe.is_file() {
            match Command::new(&exe).args(["-Scan", "-ScanType", "1"]).output() {
                Ok(out) => {
                    let code = out.status.code().unwrap_or(-1);
                    let msg = match code {
                        0 => format!("{nombre} completó el análisis rápido oficial sin amenazas."),
                        2 => format!("{nombre} detectó amenazas potenciales durante el análisis rápido (código 2)."),
                        _ => format!("{nombre} finalizó con código {code}. Revisa la interfaz de {nombre}."),
                    };
                    return (nombre.to_string(), msg);
                }
                Err(e) => {
                    return (nombre.to_string(), format!("No se pudo iniciar {nombre}: {e}"));
                }
            }
        }
    }

    let sys_root = env::var("SystemRoot").unwrap_or_else(|_| r"C:\\Windows".to_string());
    let mrt = PathBuf::from(sys_root).join("System32").join("MRT.exe");
    if mrt.is_file() {
        match Command::new(&mrt).args(["/Q", "/N"]).output() {
            Ok(out) => {
                let code = out.status.code().unwrap_or(-1);
                return (
                    "Microsoft Malicious Software Removal Tool (MRT)".to_string(),
                    format!("MRT.exe ejecutado en modo silencioso oficial (código de salida {code})."),
                );
            }
            Err(e) => {
                return (
                    "Microsoft Malicious Software Removal Tool (MRT)".to_string(),
                    format!("MRT.exe encontrado pero no pudo ejecutarse: {e}"),
                );
            }
        }
    }

    (
        "No detectado".to_string(),
        "No se encontró Microsoft Security Essentials, Windows Defender ni MRT.exe instalado en el equipo.".to_string(),
    )
}

pub fn ejecutar_auditoria_seguridad() -> ResumenAuditoriaSeguridad {
    let ignorados = cargar_ignorados();
    let mut hallazgos = Vec::new();

    inspeccionar_clave_run(
        HKEY_CURRENT_USER,
        r"Software\\Microsoft\\Windows\\CurrentVersion\\Run",
        0,
        "Registro HKCU Run",
        &ignorados,
        &mut hallazgos,
    );
    inspeccionar_clave_run(
        HKEY_CURRENT_USER,
        r"Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce",
        0,
        "Registro HKCU RunOnce",
        &ignorados,
        &mut hallazgos,
    );
    inspeccionar_clave_run(
        HKEY_LOCAL_MACHINE,
        r"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
        KEY_WOW64_64KEY,
        "Registro HKLM Run (64-bit)",
        &ignorados,
        &mut hallazgos,
    );
    inspeccionar_clave_run(
        HKEY_LOCAL_MACHINE,
        r"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
        KEY_WOW64_32KEY,
        "Registro HKLM Run (32-bit WOW64)",
        &ignorados,
        &mut hallazgos,
    );

    escanear_carpetas_inicio_y_tareas(&ignorados, &mut hallazgos);
    escanear_procesos_activos(&ignorados, &mut hallazgos);

    let (motor_av_oficial, resultado_av_es) = ejecutar_escaneo_antivirus_oficial();

    ResumenAuditoriaSeguridad {
        hallazgos,
        motor_av_oficial,
        resultado_av_es,
    }
}
`;
}

export function generateOptimizadorAdaptativoRs(): string {
  return `#[path = "perfil_hardware.rs"]
pub mod perfil_hardware;
#[path = "ajustes_win7.rs"]
pub mod ajustes_win7;
#[path = "auditoria_seguridad.rs"]
pub mod auditoria_seguridad;

use ajustes_win7::{
    aplicar_optimizacion_adaptativa, registrar_log_optimizacion, restaurar_ajustes_originales,
    ruta_log_optimizacion,
};
use auditoria_seguridad::{ejecutar_auditoria_seguridad, ruta_cuarentena};
use perfil_hardware::{detectar_perfil_hardware, imprimir_perfil_hardware};

pub fn mostrar_perfil_hardware_actual() {
    let perfil = detectar_perfil_hardware();
    imprimir_perfil_hardware(&perfil);
}

pub fn ejecutar_optimizacion_maxima_auto() -> Result<(), String> {
    println!("==================================================================");
    println!("  AUTO-OPTIMIZACION Y GUARDIA DEL SISTEMA (Win7 Bridge)");
    println!("==================================================================");
    let perfil = aplicar_optimizacion_adaptativa()?;
    imprimir_perfil_hardware(&perfil);
    println!(
        "\\n[OK] Optimización adaptativa completada. Bitácora: {}",
        ruta_log_optimizacion().display()
    );
    println!("[SEGURIDAD] Para revertir todo: win7_agente_local.exe restaurar-optimizacion");
    Ok(())
}

pub fn ejecutar_escaner_y_limpieza_amenazas() -> Result<(), String> {
    println!("==================================================================");
    println!("  ESCANER DE INTEGRIDAD Y AMENAZAS (MODO SEGURO)");
    println!("==================================================================");
    let resumen = ejecutar_auditoria_seguridad();
    println!(
        "Motor oficial MS : {} -> {}",
        resumen.motor_av_oficial, resumen.resultado_av_es
    );
    println!("Carpeta cuarentena: {}", ruta_cuarentena().display());

    if resumen.hallazgos.is_empty() {
        println!("[OK] No se detectaron entradas sospechosas ni procesos sin firma en Temp/AppData.");
    } else {
        println!(
            "\\n[AVISO] {} elemento(s) sospechoso(s) detectado(s). Nunca se eliminan sin tu confirmación:",
            resumen.hallazgos.len()
        );
        for (idx, h) in resumen.hallazgos.iter().enumerate() {
            println!(
                "\\n{}. [{}] {}{}",
                idx + 1,
                h.origen,
                h.nombre,
                h.pid.map(|p| format!(" (PID {p})")).unwrap_or_default()
            );
            println!("   Ruta   : {}", h.ruta_archivo);
            println!(
                "   Firma  : {}",
                if h.firmado_digitalmente { "Válida" } else { "Sin firma digital verificada" }
            );
            println!("   Motivo : {}", h.motivo_es);
            println!("   Aislar : win7_agente_local.exe cuarentena \\"{}\\"", h.ruta_archivo);
            println!("   Ignorar: win7_agente_local.exe ignorar \\"{}\\"", h.ruta_archivo);
        }
    }

    registrar_log_optimizacion(&format!(
        "Auditoría de amenazas completada: {} hallazgo(s); motor MS: {}",
        resumen.hallazgos.len(),
        resumen.motor_av_oficial
    ));
    Ok(())
}

pub fn restaurar_sistema_original() -> Result<(), String> {
    let msg = restaurar_ajustes_originales()?;
    println!("[Agente-PC] {msg}");
    Ok(())
}
`;
}

export function generateReparadorVisualRs(): string {
  return `use std::collections::HashSet;
use std::env;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr::null_mut;
use std::time::{SystemTime, UNIX_EPOCH};
use windows_sys::Win32::Foundation::{ERROR_SUCCESS, LPARAM, WPARAM};
use windows_sys::Win32::Graphics::Gdi::AddFontResourceW;
use windows_sys::Win32::System::Registry::{
    HKEY, RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW,
    RegSetValueExW, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY, KEY_WRITE, REG_MULTI_SZ,
    REG_OPTION_NON_VOLATILE, REG_SZ,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_FONTCHANGE,
};

const SUBKEY_FONTS: &str = r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts";
const SUBKEY_SYSTEM_LINK: &str =
    r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\FontLink\\SystemLink";

const FUENTES_BASE_SYSTEMLINK: &[&str] = &["Segoe UI", "Tahoma", "Microsoft Sans Serif"];

const FUENTES_SIMBOLOS_CONOCIDAS: &[(&str, &str, &str)] = &[
    (
        "NotoSansSymbols2-Regular.ttf",
        "Noto Sans Symbols 2 (TrueType)",
        "NotoSansSymbols2-Regular.ttf,Noto Sans Symbols 2",
    ),
    (
        "NotoColorEmoji.ttf",
        "Noto Color Emoji (TrueType)",
        "NotoColorEmoji.ttf,Noto Color Emoji",
    ),
    (
        "seguiemj.ttf",
        "Segoe UI Emoji (TrueType)",
        "seguiemj.ttf,Segoe UI Emoji",
    ),
    (
        "seguisym.ttf",
        "Segoe UI Symbol (TrueType)",
        "seguisym.ttf,Segoe UI Symbol",
    ),
];

const FUENTES_SISTEMA_PROTEGIDAS: &[&str] = &[
    "segoeui.ttf",
    "segoeuib.ttf",
    "segoeuii.ttf",
    "segoeuil.ttf",
    "segoeuiz.ttf",
    "tahoma.ttf",
    "tahomabd.ttf",
    "micross.ttf",
    "arial.ttf",
    "arialbd.ttf",
    "times.ttf",
    "cour.ttf",
    "marlett.ttf",
    "vgasys.fon",
    "wingding.ttf",
    "symbol.ttf",
    "lucon.ttf",
    "consola.ttf",
];

#[derive(Debug, Clone)]
pub struct NavegadorChromiumDetectado {
    pub id: String,
    pub nombre: String,
    pub ruta_exe: PathBuf,
}

#[derive(Debug, Clone)]
pub struct ResumenReparacionVisual {
    pub backups_dir: PathBuf,
    pub log_path: PathBuf,
    pub fuentes_instaladas: usize,
    pub enlaces_agregados: usize,
    pub lanzadores_chromium: Vec<PathBuf>,
    pub notas: Vec<String>,
}

struct RegHandleGuard(HKEY);

impl Drop for RegHandleGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn timestamp_epoch() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn dir_base_win7bridge_escribible() -> PathBuf {
    let mut candidatas = Vec::new();
    candidatas.push(PathBuf::from(r"C:\\Program Files\\Win7Bridge"));
    if let Ok(v) = env::var("ProgramW6432") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    if let Ok(v) = env::var("ProgramFiles") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    if let Ok(v) = env::var("ProgramData") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    candidatas.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge"));

    for base in &candidatas {
        let probe = base.join("logs");
        if fs::create_dir_all(&probe).is_ok() {
            let test_file = probe.join(".write_probe_visual");
            if fs::write(&test_file, "1").is_ok() {
                let _ = fs::remove_file(&test_file);
                return base.clone();
            }
        }
    }

    PathBuf::from(r"C:\\ProgramData\\Win7Bridge")
}

pub fn ruta_backups_visual() -> PathBuf {
    let dir = dir_base_win7bridge_escribible().join("backups");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn ruta_log_optimizacion_visual() -> PathBuf {
    let dir = dir_base_win7bridge_escribible().join("logs");
    let _ = fs::create_dir_all(&dir);
    dir.join("optimizacion.log")
}

pub fn registrar_log_visual(linea: &str) {
    let ruta = ruta_log_optimizacion_visual();
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(&ruta) {
        let _ = writeln!(f, "[t={}][reparador_visual] {}", timestamp_epoch(), linea);
    }
}

fn carpeta_windows_fonts() -> PathBuf {
    let win_dir = env::var("SystemRoot")
        .or_else(|_| env::var("WINDIR"))
        .unwrap_or_else(|_| r"C:\\Windows".to_string());
    PathBuf::from(win_dir).join("Fonts")
}

fn es_fuente_protegida_win7(nombre_archivo: &str) -> bool {
    let low = nombre_archivo.trim().to_ascii_lowercase();
    FUENTES_SISTEMA_PROTEGIDAS.contains(&low.as_str())
}

fn es_archivo_fuente_soportado(path: &Path) -> bool {
    matches!(
        path.extension().and_then(|e| e.to_str()).map(|s| s.to_ascii_lowercase()).as_deref(),
        Some("ttf" | "ttc" | "otf")
    )
}

unsafe fn leer_multi_sz_reg(root: HKEY, subkey: &str, name: &str) -> Option<Vec<String>> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    if RegOpenKeyExW(root, wsub.as_ptr(), 0, KEY_READ | KEY_WOW64_64KEY, &mut hkey) != ERROR_SUCCESS
    {
        return None;
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let mut tipo: u32 = 0;
    let mut tam: u32 = 0;
    if RegQueryValueExW(
        guard.0,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        null_mut(),
        &mut tam,
    ) != ERROR_SUCCESS
        || tam < 2
    {
        return None;
    }

    let mut buf = vec![0u16; (tam as usize) / 2];
    if RegQueryValueExW(
        guard.0,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        buf.as_mut_ptr() as *mut u8,
        &mut tam,
    ) != ERROR_SUCCESS
    {
        return None;
    }

    if tipo == REG_MULTI_SZ {
        let items: Vec<String> = buf
            .split(|&c| c == 0)
            .map(String::from_utf16_lossy)
            .filter(|s| !s.trim().is_empty())
            .collect();
        Some(items)
    } else if tipo == REG_SZ {
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        let txt = String::from_utf16_lossy(&buf[..len]);
        if txt.trim().is_empty() {
            Some(Vec::new())
        } else {
            Some(vec![txt])
        }
    } else {
        None
    }
}

unsafe fn escribir_multi_sz_reg(
    root: HKEY,
    subkey: &str,
    name: &str,
    items: &[String],
) -> Result<(), String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    let st = RegCreateKeyExW(
        root,
        wsub.as_ptr(),
        0,
        null_mut(),
        REG_OPTION_NON_VOLATILE,
        KEY_WRITE | KEY_WOW64_64KEY,
        null_mut(),
        &mut hkey,
        null_mut(),
    );
    if st != ERROR_SUCCESS {
        return Err(format!("No se pudo abrir '{subkey}' (código {st})."));
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);

    let mut wide_multi: Vec<u16> = Vec::new();
    for item in items {
        let limpio = item.trim();
        if !limpio.is_empty() {
            wide_multi.extend(limpio.encode_utf16());
            wide_multi.push(0);
        }
    }
    if wide_multi.is_empty() {
        wide_multi.push(0);
    }
    wide_multi.push(0);

    let st2 = RegSetValueExW(
        guard.0,
        wname.as_ptr(),
        0,
        REG_MULTI_SZ,
        wide_multi.as_ptr() as *const u8,
        (wide_multi.len() * std::mem::size_of::<u16>()) as u32,
    );
    if st2 == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("Error guardando REG_MULTI_SZ '{name}' (código {st2})."))
    }
}

unsafe fn leer_sz_reg_64(root: HKEY, subkey: &str, name: &str) -> Option<String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    if RegOpenKeyExW(root, wsub.as_ptr(), 0, KEY_READ | KEY_WOW64_64KEY, &mut hkey) != ERROR_SUCCESS
    {
        return None;
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let mut tipo: u32 = 0;
    let mut tam: u32 = 0;
    if RegQueryValueExW(
        guard.0,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        null_mut(),
        &mut tam,
    ) != ERROR_SUCCESS
        || tipo != REG_SZ
        || tam < 2
    {
        return None;
    }
    let mut buf = vec![0u16; (tam as usize) / 2];
    if RegQueryValueExW(
        guard.0,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        buf.as_mut_ptr() as *mut u8,
        &mut tam,
    ) != ERROR_SUCCESS
    {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    Some(String::from_utf16_lossy(&buf[..len]))
}

unsafe fn escribir_sz_reg_64(
    root: HKEY,
    subkey: &str,
    name: &str,
    value: &str,
) -> Result<(), String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    let st = RegCreateKeyExW(
        root,
        wsub.as_ptr(),
        0,
        null_mut(),
        REG_OPTION_NON_VOLATILE,
        KEY_WRITE | KEY_WOW64_64KEY,
        null_mut(),
        &mut hkey,
        null_mut(),
    );
    if st != ERROR_SUCCESS {
        return Err(format!("No se pudo abrir '{subkey}' (código {st})."));
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let wval = to_wide_null(value);
    let st2 = RegSetValueExW(
        guard.0,
        wname.as_ptr(),
        0,
        REG_SZ,
        wval.as_ptr() as *const u8,
        (wval.len() * std::mem::size_of::<u16>()) as u32,
    );
    if st2 == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("Error guardando REG_SZ '{name}' (código {st2})."))
    }
}

unsafe fn eliminar_valor_reg_64(root: HKEY, subkey: &str, name: &str) -> Result<(), String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    let st = RegOpenKeyExW(root, wsub.as_ptr(), 0, KEY_WRITE | KEY_WOW64_64KEY, &mut hkey);
    if st != ERROR_SUCCESS {
        return Err(format!("No se pudo abrir '{subkey}' para revertir (código {st})."));
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let st2 = RegDeleteValueW(guard.0, wname.as_ptr());
    if st2 == ERROR_SUCCESS || st2 == 2 {
        Ok(())
    } else {
        Err(format!("No se pudo eliminar valor '{name}' (código {st2})."))
    }
}

fn notificar_cambio_fuentes_windows() {
    unsafe {
        let mut res_dword: usize = 0;
        let _ = SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_FONTCHANGE,
            0 as WPARAM,
            0 as LPARAM,
            SMTO_ABORTIFHUNG,
            3000,
            &mut res_dword,
        );
    }
    registrar_log_visual("Difusión SendMessageTimeoutW(HWND_BROADCAST, WM_FONTCHANGE) ejecutada.");
}

pub fn respaldar_registro_fuentes() -> Result<PathBuf, String> {
    let backups_dir = ruta_backups_visual();
    let ts = timestamp_epoch();

    let reg_syslink_inicial = backups_dir.join("fontlink_systemlink_inicial.reg");
    let reg_fonts_inicial = backups_dir.join("fonts_inicial.reg");
    let reg_syslink_ts = backups_dir.join(format!("fontlink_systemlink_{ts}.reg"));
    let reg_fonts_ts = backups_dir.join(format!("fonts_{ts}.reg"));

    for (clave_reg, destino_ts, destino_inicial) in [
        (
            r"HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\FontLink\\SystemLink",
            &reg_syslink_ts,
            &reg_syslink_inicial,
        ),
        (
            r"HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts",
            &reg_fonts_ts,
            &reg_fonts_inicial,
        ),
    ] {
        let out = Command::new("reg")
            .args([
                "export",
                clave_reg,
                &destino_ts.to_string_lossy(),
                "/y",
                "/reg:64",
            ])
            .output()
            .map_err(|e| format!("No se pudo invocar reg.exe para respaldar {clave_reg}: {e}"))?;

        if !out.status.success() {
            let err_txt = String::from_utf8_lossy(&out.stderr);
            registrar_log_visual(&format!(
                "Aviso exportando '{clave_reg}': {}",
                err_txt.trim()
            ));
        } else if !destino_inicial.exists() {
            let _ = fs::copy(destino_ts, destino_inicial);
        }
    }

    let snapshot_original = backups_dir.join("fontlink_systemlink_original.txt");
    let snapshot_ts = backups_dir.join(format!("fontlink_systemlink_snapshot_{ts}.txt"));
    let mut lineas = Vec::new();
    unsafe {
        for base_font in FUENTES_BASE_SYSTEMLINK {
            match leer_multi_sz_reg(HKEY_LOCAL_MACHINE, SUBKEY_SYSTEM_LINK, base_font) {
                Some(items) => {
                    let encoded = items
                        .iter()
                        .map(|s| s.replace('|', " "))
                        .collect::<Vec<_>>()
                        .join("||");
                    lineas.push(format!("{base_font}={encoded}"));
                }
                None => {
                    lineas.push(format!("{base_font}=__AUSENTE__"));
                }
            }
        }
    }
    let contenido_txt = lineas.join("\\n") + "\\n";
    let _ = fs::write(&snapshot_ts, &contenido_txt);
    if !snapshot_original.exists() {
        fs::write(&snapshot_original, &contenido_txt)
            .map_err(|e| format!("No se pudo escribir respaldo inicial de SystemLink: {e}"))?;
    }

    registrar_log_visual(&format!(
        "Respaldo previo de FontLink\\SystemLink y Fonts guardado en {}",
        backups_dir.display()
    ));
    Ok(backups_dir)
}

fn descubrir_carpetas_fuentes_paquete() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(exe) = env::current_exe() {
        if let Some(parent) = exe.parent() {
            dirs.push(parent.join("fonts"));
            dirs.push(parent.join("assets").join("fonts"));
            dirs.push(parent.join("resources").join("fonts"));
        }
    }
    dirs.push(dir_base_win7bridge_escribible().join("fonts"));
    dirs.push(PathBuf::from(r"C:\\Program Files\\Win7Bridge\\fonts"));
    dirs.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge\\fonts"));
    if let Ok(cwd) = env::current_dir() {
        dirs.push(cwd.join("fonts"));
    }

    let mut unicas = Vec::new();
    let mut vistas = HashSet::new();
    for d in dirs {
        let key = d.to_string_lossy().to_ascii_lowercase();
        if vistas.insert(key) && d.is_dir() {
            unicas.push(d);
        }
    }
    unicas
}

fn metadata_fuente_desde_archivo(nombre_archivo: &str) -> (String, String) {
    let low = nombre_archivo.to_ascii_lowercase();
    for (conocida, reg_name, link_spec) in FUENTES_SIMBOLOS_CONOCIDAS {
        if conocida.eq_ignore_ascii_case(&low) {
            return ((*reg_name).to_string(), (*link_spec).to_string());
        }
    }
    let stem = Path::new(nombre_archivo)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Win7BridgeSymbol");
    let display = stem.replace('-', " ").replace('_', " ");
    (
        format!("{display} (TrueType)"),
        format!("{nombre_archivo},{display}"),
    )
}

pub fn instalar_y_enlazar_fuentes_simbolos() -> Result<(usize, usize, Vec<String>), String> {
    let win_fonts = carpeta_windows_fonts();
    let carpetas_paquete = descubrir_carpetas_fuentes_paquete();
    let mut notas = Vec::new();
    let mut fuentes_instaladas = 0usize;
    let mut archivos_disponibles_enlace: Vec<(String, String)> = Vec::new();
    let mut archivos_procesados = HashSet::new();

    // 1. Instalar fuentes .ttf/.ttc/.otf incluidas en el paquete sin pisar fuentes protegidas
    for carpeta in &carpetas_paquete {
        let Ok(entradas) = fs::read_dir(carpeta) else {
            continue;
        };
        for ent in entradas.flatten() {
            let origen = ent.path();
            if !origen.is_file() || !es_archivo_fuente_soportado(&origen) {
                continue;
            }
            let Some(nombre_os) = origen.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let nombre_archivo = nombre_os.to_string();
            let low = nombre_archivo.to_ascii_lowercase();
            if es_fuente_protegida_win7(&low) {
                registrar_log_visual(&format!(
                    "Omitida fuente protegida del sistema al copiar: {nombre_archivo}"
                ));
                continue;
            }

            let destino = win_fonts.join(&nombre_archivo);
            if !destino.exists() {
                match fs::copy(&origen, &destino) {
                    Ok(_) => {
                        fuentes_instaladas += 1;
                        registrar_log_visual(&format!(
                            "Fuente copiada a Windows\\Fonts: {}",
                            destino.display()
                        ));
                    }
                    Err(e) => {
                        let msg = format!(
                            "No se pudo copiar '{nombre_archivo}' a C:\\Windows\\Fonts (requiere Administrador): {e}"
                        );
                        registrar_log_visual(&msg);
                        notas.push(msg);
                        continue;
                    }
                }
            }

            let (reg_name, link_spec) = metadata_fuente_desde_archivo(&nombre_archivo);
            unsafe {
                if leer_sz_reg_64(HKEY_LOCAL_MACHINE, SUBKEY_FONTS, &reg_name).is_none() {
                    if let Err(e) =
                        escribir_sz_reg_64(HKEY_LOCAL_MACHINE, SUBKEY_FONTS, &reg_name, &nombre_archivo)
                    {
                        registrar_log_visual(&format!("Aviso registro Fonts ({reg_name}): {e}"));
                        notas.push(e);
                    } else {
                        registrar_log_visual(&format!(
                            "Registrada en HKLM\\...\\Fonts: {reg_name} -> {nombre_archivo}"
                        ));
                    }
                }

                let wpath = to_wide_null(&destino.to_string_lossy());
                let added = AddFontResourceW(wpath.as_ptr());
                registrar_log_visual(&format!(
                    "AddFontResourceW({}) => {} recurso(s)",
                    destino.display(),
                    added
                ));
            }

            if archivos_procesados.insert(low) {
                archivos_disponibles_enlace.push((nombre_archivo, link_spec));
            }
        }
    }

    // 2. Detectar también fuentes de símbolos/emojis ya presentes en C:\\Windows\\Fonts
    for (archivo_conocido, reg_name, link_spec) in FUENTES_SIMBOLOS_CONOCIDAS {
        let low = archivo_conocido.to_ascii_lowercase();
        let ruta_win = win_fonts.join(archivo_conocido);
        if ruta_win.is_file() && archivos_procesados.insert(low) {
            unsafe {
                if leer_sz_reg_64(HKEY_LOCAL_MACHINE, SUBKEY_FONTS, reg_name).is_none() {
                    let _ = escribir_sz_reg_64(
                        HKEY_LOCAL_MACHINE,
                        SUBKEY_FONTS,
                        reg_name,
                        archivo_conocido,
                    );
                }
                let wpath = to_wide_null(&ruta_win.to_string_lossy());
                let _ = AddFontResourceW(wpath.as_ptr());
            }
            archivos_disponibles_enlace.push(((*archivo_conocido).to_string(), (*link_spec).to_string()));
        }
    }

    if archivos_disponibles_enlace.is_empty() {
        let msg = format!(
            "No se encontraron fuentes .ttf modernas en fonts\\ ni en C:\\Windows\\Fonts. Copia NotoSansSymbols2-Regular.ttf, NotoColorEmoji.ttf o seguiemj.ttf en '{}' y vuelve a pulsar Reparar.",
            dir_base_win7bridge_escribible().join("fonts").display()
        );
        registrar_log_visual(&msg);
        notas.push(msg);
        return Ok((fuentes_instaladas, 0, notas));
    }

    // 3. Enlazar en HKLM\\...\\FontLink\\SystemLink bajo Segoe UI, Tahoma y Microsoft Sans Serif
    let mut enlaces_agregados = 0usize;
    unsafe {
        for base_font in FUENTES_BASE_SYSTEMLINK {
            let mut lista_actual =
                leer_multi_sz_reg(HKEY_LOCAL_MACHINE, SUBKEY_SYSTEM_LINK, base_font)
                    .unwrap_or_default();
            let mut cambio = false;

            for (archivo_ttf, link_spec) in &archivos_disponibles_enlace {
                let ya_enlazada = lista_actual.iter().any(|entry| {
                    let prefix = entry.split(',').next().unwrap_or(entry).trim();
                    prefix.eq_ignore_ascii_case(archivo_ttf)
                });
                if !ya_enlazada {
                    lista_actual.push(link_spec.clone());
                    enlaces_agregados += 1;
                    cambio = true;
                    registrar_log_visual(&format!(
                        "SystemLink[{base_font}] += {link_spec}"
                    ));
                }
            }

            if cambio {
                escribir_multi_sz_reg(
                    HKEY_LOCAL_MACHINE,
                    SUBKEY_SYSTEM_LINK,
                    base_font,
                    &lista_actual,
                )?;
            }
        }
    }

    notificar_cambio_fuentes_windows();
    notas.push(format!(
        "FontLink\\SystemLink actualizado para Segoe UI, Tahoma y Microsoft Sans Serif (+{enlaces_agregados} enlace(s))."
    ));

    Ok((fuentes_instaladas, enlaces_agregados, notas))
}

pub fn revertir_enlaces_fuentes() -> Result<(), String> {
    let backups_dir = ruta_backups_visual();
    let snapshot_original = backups_dir.join("fontlink_systemlink_original.txt");
    let reg_inicial = backups_dir.join("fontlink_systemlink_inicial.reg");

    if snapshot_original.is_file() {
        let texto = fs::read_to_string(&snapshot_original)
            .map_err(|e| format!("No se pudo leer {}: {e}", snapshot_original.display()))?;

        unsafe {
            for linea in texto.lines() {
                let Some((clave, valor_raw)) = linea.split_once('=') else {
                    continue;
                };
                let clave_limpia = clave.trim();
                if clave_limpia.is_empty() {
                    continue;
                }
                if valor_raw.trim() == "__AUSENTE__" {
                    eliminar_valor_reg_64(HKEY_LOCAL_MACHINE, SUBKEY_SYSTEM_LINK, clave_limpia)?;
                } else {
                    let items: Vec<String> = valor_raw
                        .split("||")
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty())
                        .collect();
                    escribir_multi_sz_reg(
                        HKEY_LOCAL_MACHINE,
                        SUBKEY_SYSTEM_LINK,
                        clave_limpia,
                        &items,
                    )?;
                }
            }
        }

        notificar_cambio_fuentes_windows();
        let msg = format!(
            "FontLink\\SystemLink revertido desde {}",
            snapshot_original.display()
        );
        registrar_log_visual(&msg);
        println!("[Reparador-Visual] {msg}");
        return Ok(());
    }

    if reg_inicial.is_file() {
        let out = Command::new("reg")
            .args(["import", &reg_inicial.to_string_lossy(), "/reg:64"])
            .output()
            .map_err(|e| format!("Error ejecutando reg import: {e}"))?;
        if !out.status.success() {
            return Err(format!(
                "reg import falló al restaurar FontLink\\SystemLink: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            ));
        }
        notificar_cambio_fuentes_windows();
        let msg = format!(
            "FontLink\\SystemLink restaurado desde {}",
            reg_inicial.display()
        );
        registrar_log_visual(&msg);
        println!("[Reparador-Visual] {msg}");
        return Ok(());
    }

    Err(format!(
        "No existe respaldo previo en {}. Ejecuta primero la reparación visual.",
        backups_dir.display()
    ))
}

pub fn detectar_navegadores_chromium() -> Vec<NavegadorChromiumDetectado> {
    let mut bases = Vec::new();
    for var in ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
        if let Ok(val) = env::var(var) {
            bases.push(PathBuf::from(val));
        }
    }

    let candidatos: &[(&str, &str, &[&str])] = &[
        (
            "chrome",
            "Google Chrome",
            &["Google", "Chrome", "Application", "chrome.exe"],
        ),
        (
            "msedge",
            "Microsoft Edge",
            &["Microsoft", "Edge", "Application", "msedge.exe"],
        ),
        (
            "brave",
            "Brave Browser",
            &["BraveSoftware", "Brave-Browser", "Application", "brave.exe"],
        ),
        ("opera", "Opera", &["Programs", "Opera", "opera.exe"]),
        ("vivaldi", "Vivaldi", &["Vivaldi", "Application", "vivaldi.exe"]),
    ];

    let mut encontrados = Vec::new();
    let mut vistas = HashSet::new();

    for (id, nombre, rel) in candidatos {
        for base in &bases {
            let mut full = base.clone();
            for seg in *rel {
                full.push(seg);
            }
            let key = full.to_string_lossy().to_ascii_lowercase();
            if full.is_file() && vistas.insert(key) {
                encontrados.push(NavegadorChromiumDetectado {
                    id: (*id).to_string(),
                    nombre: (*nombre).to_string(),
                    ruta_exe: full,
                });
            }
        }
    }

    encontrados
}

pub fn configurar_modo_gpu_seguro_win7() -> Result<(PathBuf, Vec<PathBuf>), String> {
    let base = dir_base_win7bridge_escribible();
    let config_dir = base.join("config");
    let lanzadores_dir = base.join("lanzadores");
    fs::create_dir_all(&config_dir)
        .map_err(|e| format!("No se pudo crear carpeta config: {e}"))?;
    fs::create_dir_all(&lanzadores_dir)
        .map_err(|e| format!("No se pudo crear carpeta lanzadores: {e}"))?;

    let flag_path = config_dir.join("win7_gpu_safe.flag");
    let _ = fs::write(
        &flag_path,
        "disable_hardware_acceleration=1\\nchromium_disable_gpu=1\\n",
    );
    registrar_log_visual(&format!(
        "Modo GPU por software activado para Electron en {}",
        flag_path.display()
    ));

    let navegadores = detectar_navegadores_chromium();
    let mut lanzadores = Vec::new();
    for nav in &navegadores {
        let bat_path = lanzadores_dir.join(format!("lanzar_{}_sin_gpu.bat", nav.id));
        let script = format!(
            "@echo off\\r\\necho Iniciando {} en Windows 7 sin aceleracion GPU (--disable-gpu)...\\r\\nstart \\"\\" \\"{}\\" --disable-gpu --disable-gpu-compositing --disable-direct-composition --ignore-gpu-blocklist\\r\\n",
            nav.nombre,
            nav.ruta_exe.display()
        );
        if fs::write(&bat_path, script).is_ok() {
            lanzadores.push(bat_path.clone());
            registrar_log_visual(&format!(
                "Lanzador Chromium --disable-gpu creado: {}",
                bat_path.display()
            ));
        }
    }

    Ok((flag_path, lanzadores))
}

pub fn lanzar_chromium_sin_gpu(filtro_opcional: Option<&str>) -> Result<(), String> {
    let _ = configurar_modo_gpu_seguro_win7();
    let navegadores = detectar_navegadores_chromium();
    let filtro = filtro_opcional.unwrap_or("").trim().to_ascii_lowercase();

    let elegido = if filtro.is_empty() {
        navegadores.first()
    } else {
        navegadores
            .iter()
            .find(|n| n.id == filtro || n.nombre.to_ascii_lowercase().contains(&filtro))
    };

    let Some(nav) = elegido else {
        return Err(
            "No se encontró ningún navegador Chromium (Chrome, Edge, Brave, Opera o Vivaldi) instalado."
                .to_string(),
        );
    };

    Command::new(&nav.ruta_exe)
        .args([
            "--disable-gpu",
            "--disable-gpu-compositing",
            "--disable-direct-composition",
            "--ignore-gpu-blocklist",
        ])
        .spawn()
        .map_err(|e| format!("No se pudo iniciar {} sin GPU: {e}", nav.nombre))?;

    registrar_log_visual(&format!(
        "Navegador lanzado con --disable-gpu: {} ({})",
        nav.nombre,
        nav.ruta_exe.display()
    ));
    println!(
        "[Reparador-Visual] {} lanzado con --disable-gpu y --disable-gpu-compositing.",
        nav.nombre
    );
    Ok(())
}

pub fn ejecutar_reparacion_visual_completa() -> Result<(), String> {
    println!("==================================================================");
    println!("  REPARADOR DE FUENTES, SIMBOLOS Y RENDERIZADO VISUAL (Win7 SP1)");
    println!("==================================================================");

    let backups_dir = respaldar_registro_fuentes()?;
    let (fuentes_instaladas, enlaces_agregados, notas) = instalar_y_enlazar_fuentes_simbolos()?;
    let (flag_gpu, lanzadores) = configurar_modo_gpu_seguro_win7()?;
    let log_path = ruta_log_optimizacion_visual();

    println!("Respaldo Registro   : {}", backups_dir.display());
    println!("Fuentes instaladas  : {fuentes_instaladas}");
    println!("Enlaces SystemLink  : +{enlaces_agregados}");
    println!("Bandera Electron GPU: {}", flag_gpu.display());
    println!("Lanzadores Chromium : {} creado(s)", lanzadores.len());
    for l in &lanzadores {
        println!("  -> {}", l.display());
    }
    for nota in &notas {
        println!("[Nota] {nota}");
    }
    println!("Bitácora            : {}", log_path.display());
    println!("[SEGURIDAD] Para revertir SystemLink: win7_agente_local.exe revertir-visual");
    Ok(())
}

pub fn mostrar_estado_visual() {
    let backups_dir = ruta_backups_visual();
    let log_path = ruta_log_optimizacion_visual();
    let navegadores = detectar_navegadores_chromium();
    println!("==================================================================");
    println!("  ESTADO VISUAL Y FUENTES (Win7 Bridge)");
    println!("==================================================================");
    println!("Respaldos : {}", backups_dir.display());
    println!("Bitácora  : {}", log_path.display());
    println!("Chromium  : {} navegador(es) detectado(s)", navegadores.len());
    for nav in &navegadores {
        println!("  - {} ({})", nav.nombre, nav.ruta_exe.display());
    }
    unsafe {
        for base_font in FUENTES_BASE_SYSTEMLINK {
            let items =
                leer_multi_sz_reg(HKEY_LOCAL_MACHINE, SUBKEY_SYSTEM_LINK, base_font)
                    .unwrap_or_default();
            println!("SystemLink[{base_font}] -> {} entrada(s)", items.len());
        }
    }
}
`;
}

export function generateInstaladorFuentesRs(): string {
  return `use std::collections::HashSet;
use std::env;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr::null_mut;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use windows_sys::Win32::Foundation::{
    CloseHandle, ERROR_SUCCESS, INVALID_HANDLE_VALUE, LPARAM, WPARAM,
};
use windows_sys::Win32::Graphics::Gdi::AddFontResourceW;
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY, KEY_WRITE, REG_DWORD,
    REG_MULTI_SZ, REG_OPTION_NON_VOLATILE, REG_SZ, RegCloseKey, RegCreateKeyExW, RegDeleteValueW,
    RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_FONTCHANGE,
};

const CLAVE_REG_FONTLINK: &str =
    r"HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\FontLink\\SystemLink";
const SUBKEY_FONTS: &str = r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts";
const SUBKEY_SYSTEM_LINK: &str =
    r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\FontLink\\SystemLink";
const SUBKEY_CHROME_POLICY: &str = r"Software\\Policies\\Google\\Chrome";
const VALOR_CHROME_POLICY_GPU: &str = "HardwareAccelerationModeEnabled";

const FUENTES_BASE_SYSTEMLINK: &[&str] = &["Segoe UI", "Tahoma", "Microsoft Sans Serif"];

/// Fuentes oficiales Noto empaquetadas en assets/fonts/ durante la compilación.
const FUENTES_NOTO_SOPORTADAS: &[(&str, &str, &str)] = &[
    (
        "NotoSansSymbols2-Regular.ttf",
        "Noto Sans Symbols 2 (TrueType)",
        "NotoSansSymbols2-Regular.ttf,Noto Sans Symbols 2",
    ),
    (
        "NotoColorEmoji.ttf",
        "Noto Color Emoji (TrueType)",
        "NotoColorEmoji.ttf,Noto Color Emoji",
    ),
];

const FUENTES_SISTEMA_PROTEGIDAS: &[&str] = &[
    "segoeui.ttf",
    "segoeuib.ttf",
    "segoeuii.ttf",
    "segoeuil.ttf",
    "segoeuiz.ttf",
    "tahoma.ttf",
    "tahomabd.ttf",
    "micross.ttf",
    "arial.ttf",
    "times.ttf",
    "cour.ttf",
    "marlett.ttf",
    "wingding.ttf",
    "symbol.ttf",
];

#[derive(Debug, Clone)]
pub struct ResultadoInstalacionFuentes {
    pub ya_inicializado: bool,
    pub backup_reg_path: PathBuf,
    pub log_path: PathBuf,
    pub fuentes_copiadas: usize,
    pub fuentes_registradas: usize,
    pub enlaces_systemlink_agregados: usize,
    pub detalles: Vec<String>,
}

struct RegHandleGuard(HKEY);

impl Drop for RegHandleGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn timestamp_epoch() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn dir_base_win7bridge() -> PathBuf {
    let mut candidatas = Vec::new();
    candidatas.push(PathBuf::from(r"C:\\Program Files\\Win7Bridge"));
    if let Ok(v) = env::var("ProgramW6432") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    if let Ok(v) = env::var("ProgramFiles") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    if let Ok(v) = env::var("ProgramData") {
        candidatas.push(PathBuf::from(v).join("Win7Bridge"));
    }
    candidatas.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge"));

    for base in &candidatas {
        let probe = base.join("logs");
        if fs::create_dir_all(&probe).is_ok() {
            let test_file = probe.join(".write_probe_fonts");
            if fs::write(&test_file, "1").is_ok() {
                let _ = fs::remove_file(&test_file);
                return base.clone();
            }
        }
    }

    PathBuf::from(r"C:\\ProgramData\\Win7Bridge")
}

pub fn ruta_backup_fontlink_reg() -> PathBuf {
    let dir = dir_base_win7bridge().join("backups");
    let _ = fs::create_dir_all(&dir);
    dir.join("fontlink_backup.reg")
}

pub fn ruta_log_optimizacion() -> PathBuf {
    let dir = dir_base_win7bridge().join("logs");
    let _ = fs::create_dir_all(&dir);
    dir.join("optimizacion.log")
}

fn ruta_marcador_inicializado() -> PathBuf {
    let dir = dir_base_win7bridge().join("config");
    let _ = fs::create_dir_all(&dir);
    dir.join("fuentes_instaladas.flag")
}

pub fn registrar_log_fuentes(linea: &str) {
    let log_path = ruta_log_optimizacion();
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(&log_path) {
        let _ = writeln!(f, "[t={}][instalador_fuentes] {}", timestamp_epoch(), linea);
    }
}

fn carpeta_windows_fonts() -> PathBuf {
    let win_dir = env::var("SystemRoot")
        .or_else(|_| env::var("WINDIR"))
        .unwrap_or_else(|_| r"C:\\Windows".to_string());
    PathBuf::from(win_dir).join("Fonts")
}

fn descubrir_rutas_fuentes_paquete() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(exe) = env::current_exe() {
        if let Some(parent) = exe.parent() {
            dirs.push(parent.join("assets").join("fonts"));
            dirs.push(parent.join("resources").join("assets").join("fonts"));
            dirs.push(parent.join("fonts"));
            if let Some(grandparent) = parent.parent() {
                dirs.push(grandparent.join("assets").join("fonts"));
                dirs.push(grandparent.join("fonts"));
                if let Some(great) = grandparent.parent() {
                    dirs.push(great.join("assets").join("fonts"));
                }
            }
        }
    }

    let base = dir_base_win7bridge();
    dirs.push(base.join("assets").join("fonts"));
    dirs.push(base.join("fonts"));
    dirs.push(PathBuf::from(r"C:\\Program Files\\Win7Bridge\\assets\\fonts"));
    dirs.push(PathBuf::from(r"C:\\Program Files\\Win7Bridge\\fonts"));
    dirs.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge\\assets\\fonts"));
    dirs.push(PathBuf::from(r"C:\\ProgramData\\Win7Bridge\\fonts"));

    if let Ok(cwd) = env::current_dir() {
        dirs.push(cwd.join("assets").join("fonts"));
        dirs.push(cwd.join("fonts"));
    }

    let mut unicas = Vec::new();
    let mut vistas = HashSet::new();
    for d in dirs {
        let key = d.to_string_lossy().to_ascii_lowercase();
        if vistas.insert(key) && d.is_dir() {
            unicas.push(d);
        }
    }
    unicas
}

fn localizar_fuente_empaquetada(nombre_archivo: &str, carpetas: &[PathBuf]) -> Option<PathBuf> {
    for dir in carpetas {
        let cand = dir.join(nombre_archivo);
        if cand.is_file() {
            return Some(cand);
        }
    }
    None
}

unsafe fn leer_sz_reg_64(root: HKEY, subkey: &str, name: &str) -> Option<String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    if RegOpenKeyExW(root, wsub.as_ptr(), 0, KEY_READ | KEY_WOW64_64KEY, &mut hkey) != ERROR_SUCCESS
    {
        return None;
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let mut tipo: u32 = 0;
    let mut tam: u32 = 0;
    if RegQueryValueExW(
        guard.0,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        null_mut(),
        &mut tam,
    ) != ERROR_SUCCESS
        || tipo != REG_SZ
        || tam < 2
    {
        return None;
    }
    let mut buf = vec![0u16; (tam as usize) / 2];
    if RegQueryValueExW(
        guard.0,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        buf.as_mut_ptr() as *mut u8,
        &mut tam,
    ) != ERROR_SUCCESS
    {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    Some(String::from_utf16_lossy(&buf[..len]))
}

unsafe fn escribir_sz_reg_64(
    root: HKEY,
    subkey: &str,
    name: &str,
    value: &str,
) -> Result<(), String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    let st = RegCreateKeyExW(
        root,
        wsub.as_ptr(),
        0,
        null_mut(),
        REG_OPTION_NON_VOLATILE,
        KEY_WRITE | KEY_WOW64_64KEY,
        null_mut(),
        &mut hkey,
        null_mut(),
    );
    if st != ERROR_SUCCESS {
        return Err(format!("No se pudo abrir '{subkey}' (código {st})."));
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let wval = to_wide_null(value);
    let st2 = RegSetValueExW(
        guard.0,
        wname.as_ptr(),
        0,
        REG_SZ,
        wval.as_ptr() as *const u8,
        (wval.len() * std::mem::size_of::<u16>()) as u32,
    );
    if st2 == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("Error guardando REG_SZ '{name}' (código {st2})."))
    }
}

unsafe fn leer_multi_sz_reg_64(root: HKEY, subkey: &str, name: &str) -> Option<Vec<String>> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    if RegOpenKeyExW(root, wsub.as_ptr(), 0, KEY_READ | KEY_WOW64_64KEY, &mut hkey) != ERROR_SUCCESS
    {
        return None;
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let mut tipo: u32 = 0;
    let mut tam: u32 = 0;
    if RegQueryValueExW(
        guard.0,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        null_mut(),
        &mut tam,
    ) != ERROR_SUCCESS
        || tam < 2
    {
        return None;
    }

    let mut buf = vec![0u16; (tam as usize) / 2];
    if RegQueryValueExW(
        guard.0,
        wname.as_ptr(),
        null_mut(),
        &mut tipo,
        buf.as_mut_ptr() as *mut u8,
        &mut tam,
    ) != ERROR_SUCCESS
    {
        return None;
    }

    if tipo == REG_MULTI_SZ {
        Some(
            buf.split(|&c| c == 0)
                .map(String::from_utf16_lossy)
                .filter(|s| !s.trim().is_empty())
                .collect(),
        )
    } else if tipo == REG_SZ {
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        let txt = String::from_utf16_lossy(&buf[..len]);
        if txt.trim().is_empty() {
            Some(Vec::new())
        } else {
            Some(vec![txt])
        }
    } else {
        None
    }
}

unsafe fn escribir_multi_sz_reg_64(
    root: HKEY,
    subkey: &str,
    name: &str,
    items: &[String],
) -> Result<(), String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    let st = RegCreateKeyExW(
        root,
        wsub.as_ptr(),
        0,
        null_mut(),
        REG_OPTION_NON_VOLATILE,
        KEY_WRITE | KEY_WOW64_64KEY,
        null_mut(),
        &mut hkey,
        null_mut(),
    );
    if st != ERROR_SUCCESS {
        return Err(format!("No se pudo abrir '{subkey}' (código {st})."));
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);

    let mut wide_multi: Vec<u16> = Vec::new();
    for item in items {
        let limpio = item.trim();
        if !limpio.is_empty() {
            wide_multi.extend(limpio.encode_utf16());
            wide_multi.push(0);
        }
    }
    if wide_multi.is_empty() {
        wide_multi.push(0);
    }
    wide_multi.push(0);

    let st2 = RegSetValueExW(
        guard.0,
        wname.as_ptr(),
        0,
        REG_MULTI_SZ,
        wide_multi.as_ptr() as *const u8,
        (wide_multi.len() * std::mem::size_of::<u16>()) as u32,
    );
    if st2 == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("Error guardando REG_MULTI_SZ '{name}' (código {st2})."))
    }
}

fn notificar_wm_fontchange() {
    unsafe {
        let mut res_dword: usize = 0;
        let _ = SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_FONTCHANGE,
            0 as WPARAM,
            0 as LPARAM,
            SMTO_ABORTIFHUNG,
            3000,
            &mut res_dword,
        );
    }
    registrar_log_fuentes("Notificado SendMessageTimeoutW(HWND_BROADCAST, WM_FONTCHANGE).");
}

pub fn exportar_respaldo_fontlink_reg() -> Result<PathBuf, String> {
    let backup_principal = ruta_backup_fontlink_reg();
    let backups_dir = backup_principal
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| dir_base_win7bridge().join("backups"));
    let backup_ts = backups_dir.join(format!("fontlink_backup_{}.reg", timestamp_epoch()));

    let destino = if backup_principal.exists() {
        &backup_ts
    } else {
        &backup_principal
    };

    let out = Command::new("reg")
        .args([
            "export",
            CLAVE_REG_FONTLINK,
            &destino.to_string_lossy(),
            "/y",
            "/reg:64",
        ])
        .output()
        .map_err(|e| format!("No se pudo ejecutar reg.exe export: {e}"))?;

    if !out.status.success() {
        let stderr_txt = String::from_utf8_lossy(&out.stderr);
        let msg = format!(
            "No se pudo exportar FontLink\\SystemLink a {}: {}",
            destino.display(),
            stderr_txt.trim()
        );
        registrar_log_fuentes(&msg);
        return Err(msg);
    }

    if !backup_principal.exists() {
        let _ = fs::copy(destino, &backup_principal);
    }

    registrar_log_fuentes(&format!(
        "Respaldo previo exportado en {}",
        backup_principal.display()
    ));
    Ok(backup_principal)
}

pub fn instalar_soporte_emojis_y_simbolos(
    solo_primera_vez: bool,
) -> Result<ResultadoInstalacionFuentes, String> {
    let marker_path = ruta_marcador_inicializado();
    let backup_reg_path = ruta_backup_fontlink_reg();
    let log_path = ruta_log_optimizacion();

    if solo_primera_vez && marker_path.exists() {
        return Ok(ResultadoInstalacionFuentes {
            ya_inicializado: true,
            backup_reg_path,
            log_path,
            fuentes_copiadas: 0,
            fuentes_registradas: 0,
            enlaces_systemlink_agregados: 0,
            detalles: vec!["Las fuentes ya fueron inicializadas previamente.".to_string()],
        });
    }

    let carpetas = descubrir_rutas_fuentes_paquete();
    let win_fonts = carpeta_windows_fonts();
    let mut detalles = Vec::new();
    let mut fuentes_copiadas = 0usize;
    let mut fuentes_registradas = 0usize;
    let mut enlaces_agregados = 0usize;

    // 1. Exportar respaldo previo de FontLink\\SystemLink antes de tocar el Registro
    let backup_exportado = exportar_respaldo_fontlink_reg()?;
    detalles.push(format!("Respaldo previo: {}", backup_exportado.display()));

    // 2. Copiar fuentes Noto si faltan en C:\\Windows\\Fonts, registrar en HKLM\\...\\Fonts y AddFontResourceW
    let mut fuentes_listas_para_link: Vec<(&str, &str)> = Vec::new();
    for (archivo_ttf, reg_name, link_entry) in FUENTES_NOTO_SOPORTADAS {
        if FUENTES_SISTEMA_PROTEGIDAS.contains(&archivo_ttf.to_ascii_lowercase().as_str()) {
            continue;
        }

        let destino_win = win_fonts.join(archivo_ttf);
        if !destino_win.exists() {
            if let Some(origen) = localizar_fuente_empaquetada(archivo_ttf, &carpetas) {
                match fs::copy(&origen, &destino_win) {
                    Ok(_) => {
                        fuentes_copiadas += 1;
                        let msg = format!(
                            "Copiada {} desde '{}' hacia '{}'",
                            archivo_ttf,
                            origen.display(),
                            destino_win.display()
                        );
                        registrar_log_fuentes(&msg);
                        detalles.push(msg);
                    }
                    Err(e) => {
                        let msg = format!(
                            "No se pudo copiar {} a C:\\Windows\\Fonts (requiere Administrador): {e}",
                            archivo_ttf
                        );
                        registrar_log_fuentes(&msg);
                        detalles.push(msg);
                        continue;
                    }
                }
            } else {
                let msg = format!(
                    "Fuente {archivo_ttf} no localizada en assets\\fonts ni en C:\\Windows\\Fonts."
                );
                registrar_log_fuentes(&msg);
                detalles.push(msg);
                continue;
            }
        }

        if destino_win.is_file() {
            unsafe {
                let actual_reg = leer_sz_reg_64(HKEY_LOCAL_MACHINE, SUBKEY_FONTS, reg_name);
                if actual_reg.as_deref() != Some(*archivo_ttf) {
                    escribir_sz_reg_64(HKEY_LOCAL_MACHINE, SUBKEY_FONTS, reg_name, archivo_ttf)?;
                    fuentes_registradas += 1;
                    registrar_log_fuentes(&format!(
                        "Registrada en HKLM\\...\\Fonts: '{reg_name}' = '{archivo_ttf}'"
                    ));
                }
                let wpath = to_wide_null(&destino_win.to_string_lossy());
                let added = AddFontResourceW(wpath.as_ptr());
                registrar_log_fuentes(&format!(
                    "AddFontResourceW('{}') => {added}",
                    destino_win.display()
                ));
            }
            fuentes_listas_para_link.push((*archivo_ttf, *link_entry));
        }
    }

    if fuentes_listas_para_link.is_empty() {
        let msg = "No hay fuentes Noto disponibles para enlazar en SystemLink.".to_string();
        registrar_log_fuentes(&msg);
        return Err(msg);
    }

    // 3. Añadir al final de Segoe UI, Tahoma y Microsoft Sans Serif sin duplicados
    unsafe {
        for base_font in FUENTES_BASE_SYSTEMLINK {
            let mut lista = leer_multi_sz_reg_64(HKEY_LOCAL_MACHINE, SUBKEY_SYSTEM_LINK, base_font)
                .unwrap_or_default();
            let mut modificada = false;

            for (archivo_ttf, link_entry) in &fuentes_listas_para_link {
                let ya_existe = lista.iter().any(|linea| {
                    let parte_archivo = linea.split(',').next().unwrap_or(linea).trim();
                    parte_archivo.eq_ignore_ascii_case(archivo_ttf)
                        || linea.trim().eq_ignore_ascii_case(link_entry)
                });
                if !ya_existe {
                    lista.push((*link_entry).to_string());
                    enlaces_agregados += 1;
                    modificada = true;
                    registrar_log_fuentes(&format!(
                        "FontLink\\SystemLink[{base_font}] += '{link_entry}'"
                    ));
                }
            }

            if modificada {
                escribir_multi_sz_reg_64(
                    HKEY_LOCAL_MACHINE,
                    SUBKEY_SYSTEM_LINK,
                    base_font,
                    &lista,
                )?;
            }
        }
    }

    notificar_wm_fontchange();

    let _ = fs::write(
        &marker_path,
        format!("installed_at={}\\n", timestamp_epoch()),
    );
    detalles.push(format!(
        "FontLink\\SystemLink actualizado (+{enlaces_agregados} enlace(s) sin duplicados)."
    ));
    registrar_log_fuentes(&format!(
        "Instalación completada: copiadas={fuentes_copiadas}, registradas={fuentes_registradas}, enlaces_agregados={enlaces_agregados}."
    ));

    println!("==================================================================");
    println!("  SOPORTE DE EMOJIS Y SIMBOLOS INSTALADO (Windows 7 Modo Usuario)");
    println!("==================================================================");
    println!("Respaldo .reg       : {}", backup_exportado.display());
    println!("Fuentes copiadas    : {fuentes_copiadas}");
    println!("Fuentes registradas : {fuentes_registradas}");
    println!("Enlaces SystemLink  : +{enlaces_agregados}");
    println!("Bitácora            : {}", log_path.display());

    Ok(ResultadoInstalacionFuentes {
        ya_inicializado: false,
        backup_reg_path: backup_exportado,
        log_path,
        fuentes_copiadas,
        fuentes_registradas,
        enlaces_systemlink_agregados: enlaces_agregados,
        detalles,
    })
}

pub fn asegurar_fuentes_primera_vez() -> Result<(), String> {
    let marker = ruta_marcador_inicializado();
    if marker.exists() {
        return Ok(());
    }
    let carpetas = descubrir_rutas_fuentes_paquete();
    let hay_alguna = FUENTES_NOTO_SOPORTADAS
        .iter()
        .any(|(archivo, _, _)| localizar_fuente_empaquetada(archivo, &carpetas).is_some());
    if !hay_alguna {
        return Ok(());
    }
    instalar_soporte_emojis_y_simbolos(true).map(|_| ())
}

pub fn restaurar_respaldo_fontlink() -> Result<(), String> {
    let backup_reg = ruta_backup_fontlink_reg();
    if !backup_reg.is_file() {
        return Err(format!(
            "No existe el respaldo '{}' todavía. Instala primero el soporte de fuentes.",
            backup_reg.display()
        ));
    }

    let out = Command::new("reg")
        .args(["import", &backup_reg.to_string_lossy(), "/reg:64"])
        .output()
        .map_err(|e| format!("No se pudo invocar reg.exe import: {e}"))?;

    if !out.status.success() {
        let err_txt = String::from_utf8_lossy(&out.stderr);
        let msg = format!(
            "Error restaurando '{}': {}",
            backup_reg.display(),
            err_txt.trim()
        );
        registrar_log_fuentes(&msg);
        return Err(msg);
    }

    notificar_wm_fontchange();
    let marker = ruta_marcador_inicializado();
    let _ = fs::write(&marker, format!("reverted_at={}\\n", timestamp_epoch()));

    let ok_msg = format!(
        "FontLink\\SystemLink restaurado desde '{}' y WM_FONTCHANGE notificado.",
        backup_reg.display()
    );
    registrar_log_fuentes(&ok_msg);
    println!("[Instalador-Fuentes] {ok_msg}");
    Ok(())
}

// ============================================================================
// REPARACIÓN DE BOTONES Y CUADROS EN BLANCO DE GOOGLE CHROME EN WINDOWS 7
// Modo usuario estricto: backup de Local State + JSON + política opcional HKCU
// ============================================================================

#[derive(Debug, Clone)]
pub struct ResultadoChromeGpu {
    pub local_state_path: PathBuf,
    pub backup_path: PathBuf,
    pub log_path: PathBuf,
    pub politica_hkcu_aplicada: bool,
    pub chrome_cerrado: bool,
    pub resumen: String,
}

pub fn ruta_backup_chrome_local_state() -> PathBuf {
    let dir = dir_base_win7bridge().join("backups");
    let _ = fs::create_dir_all(&dir);
    dir.join("chrome_Local_State.bak")
}

fn ruta_backup_chrome_meta() -> PathBuf {
    let dir = dir_base_win7bridge().join("backups");
    let _ = fs::create_dir_all(&dir);
    dir.join("chrome_Local_State.bak.meta")
}

pub fn ruta_chrome_local_state() -> Option<PathBuf> {
    if let Ok(local_app_data) = env::var("LOCALAPPDATA") {
        let p = PathBuf::from(local_app_data)
            .join("Google")
            .join("Chrome")
            .join("User Data")
            .join("Local State");
        return Some(p);
    }
    if let Ok(user_profile) = env::var("USERPROFILE") {
        let p = PathBuf::from(user_profile)
            .join("AppData")
            .join("Local")
            .join("Google")
            .join("Chrome")
            .join("User Data")
            .join("Local State");
        return Some(p);
    }
    None
}

pub fn esta_chrome_abierto() -> bool {
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE || snap.is_null() {
            return false;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;

        let mut encontrado = false;
        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let exe_name = String::from_utf16_lossy(&entry.szExeFile[..len]);
                if exe_name.eq_ignore_ascii_case("chrome.exe") {
                    encontrado = true;
                    break;
                }
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
        encontrado
    }
}

pub fn cerrar_chrome_de_forma_controlada() -> Result<bool, String> {
    if !esta_chrome_abierto() {
        return Ok(false);
    }

    registrar_log_fuentes("chrome.exe activo; solicitando cierre ordenado (taskkill /IM chrome.exe /T).");
    let _ = Command::new("taskkill")
        .args(["/IM", "chrome.exe", "/T"])
        .output();

    for _ in 0..8 {
        thread::sleep(Duration::from_millis(500));
        if !esta_chrome_abierto() {
            registrar_log_fuentes("chrome.exe cerrado de forma ordenada antes de editar Local State.");
            return Ok(true);
        }
    }

    let msg = "CHROME_ABIERTO: chrome.exe sigue ejecutándose (puede tener pestañas sin guardar o procesos en segundo plano). Cierra Google Chrome por completo antes de editar Local State.";
    registrar_log_fuentes(msg);
    Err(msg.to_string())
}

fn saltar_espacios_json(bytes: &[u8], mut i: usize) -> usize {
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    i
}

fn leer_string_json(bytes: &[u8], inicio: usize) -> Option<(String, usize)> {
    if inicio >= bytes.len() || bytes[inicio] != b'"' {
        return None;
    }
    let mut i = inicio + 1;
    let mut out = String::new();
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'\\\\' {
            if i + 1 >= bytes.len() {
                return None;
            }
            out.push(bytes[i + 1] as char);
            i += 2;
            continue;
        }
        if b == b'"' {
            return Some((out, i + 1));
        }
        out.push(b as char);
        i += 1;
    }
    None
}

fn encontrar_cierre_bloque_json(bytes: &[u8], inicio_llave: usize) -> Option<usize> {
    if inicio_llave >= bytes.len() || bytes[inicio_llave] != b'{' {
        return None;
    }
    let mut i = inicio_llave;
    let mut depth = 0usize;
    let mut en_string = false;
    while i < bytes.len() {
        let b = bytes[i];
        if en_string {
            if b == b'\\\\' {
                i += 2;
                continue;
            }
            if b == b'"' {
                en_string = false;
            }
        } else {
            match b {
                b'"' => en_string = true,
                b'{' => depth += 1,
                b'}' => {
                    depth = depth.saturating_sub(1);
                    if depth == 0 {
                        return Some(i);
                    }
                }
                _ => {}
            }
        }
        i += 1;
    }
    None
}

pub fn establecer_hardware_acceleration_en_local_state(
    contenido: &str,
    enabled: bool,
) -> Result<String, String> {
    let valor_bool = if enabled { "true" } else { "false" };
    let trimmed = contenido.trim();
    if trimmed.is_empty() {
        return Ok(format!(
            "{{\\n  \\"hardware_acceleration_mode\\": {{\\n    \\"enabled\\": {valor_bool}\\n  }}\\n}}\\n"
        ));
    }

    let bytes = contenido.as_bytes();
    let root_start = bytes
        .iter()
        .position(|&b| b == b'{')
        .ok_or_else(|| "El archivo Local State de Chrome no contiene un objeto JSON raíz válido.".to_string())?;
    let root_end = encontrar_cierre_bloque_json(bytes, root_start)
        .ok_or_else(|| "El archivo Local State de Chrome tiene llaves JSON desbalanceadas.".to_string())?;

    // Buscar clave "hardware_acceleration_mode" en el nivel raíz (depth == 1)
    let mut i = root_start + 1;
    let mut depth = 1usize;
    let mut obj_range: Option<(usize, usize)> = None;

    while i < root_end {
        let b = bytes[i];
        if b == b'"' {
            if let Some((clave, fin_str)) = leer_string_json(bytes, i) {
                if depth == 1 && clave == "hardware_acceleration_mode" {
                    let pos_colon = saltar_espacios_json(bytes, fin_str);
                    if pos_colon < root_end && bytes[pos_colon] == b':' {
                        let pos_val = saltar_espacios_json(bytes, pos_colon + 1);
                        if pos_val < root_end && bytes[pos_val] == b'{' {
                            if let Some(sub_end) = encontrar_cierre_bloque_json(bytes, pos_val) {
                                obj_range = Some((pos_val, sub_end));
                                break;
                            }
                        }
                    }
                }
                i = fin_str;
                continue;
            }
        } else if b == b'{' {
            depth += 1;
        } else if b == b'}' {
            depth = depth.saturating_sub(1);
        }
        i += 1;
    }

    if let Some((sub_start, sub_end)) = obj_range {
        // Buscar "enabled" dentro del sub-objeto hardware_acceleration_mode
        let mut j = sub_start + 1;
        let mut sub_depth = 1usize;
        while j < sub_end {
            let b = bytes[j];
            if b == b'"' {
                if let Some((clave, fin_str)) = leer_string_json(bytes, j) {
                    if sub_depth == 1 && clave == "enabled" {
                        let pos_colon = saltar_espacios_json(bytes, fin_str);
                        if pos_colon < sub_end && bytes[pos_colon] == b':' {
                            let val_start = saltar_espacios_json(bytes, pos_colon + 1);
                            let mut val_end = val_start;
                            while val_end < sub_end
                                && !matches!(bytes[val_end], b',' | b'}' | b' ' | b'\\t' | b'\\r' | b'\\n')
                            {
                                val_end += 1;
                            }
                            let mut out = String::with_capacity(contenido.len() + 16);
                            out.push_str(&contenido[..val_start]);
                            out.push_str(valor_bool);
                            out.push_str(&contenido[val_end..]);
                            return Ok(out);
                        }
                    }
                    j = fin_str;
                    continue;
                }
            } else if b == b'{' {
                sub_depth += 1;
            } else if b == b'}' {
                sub_depth = sub_depth.saturating_sub(1);
            }
            j += 1;
        }

        // Insertar "enabled": false dentro del objeto existente hardware_acceleration_mode
        let interior = contenido[sub_start + 1..sub_end].trim();
        let prefijo_coma = if interior.is_empty() { "" } else { "," };
        let mut out = String::with_capacity(contenido.len() + 32);
        out.push_str(&contenido[..sub_end]);
        out.push_str(prefijo_coma);
        out.push_str(&format!("\\"enabled\\":{valor_bool}"));
        out.push_str(&contenido[sub_end..]);
        return Ok(out);
    }

    // Insertar "hardware_acceleration_mode":{"enabled":false} al final del objeto raíz
    let interior_raiz = contenido[root_start + 1..root_end].trim();
    let prefijo_coma = if interior_raiz.is_empty() { "" } else { "," };
    let mut out = String::with_capacity(contenido.len() + 64);
    out.push_str(&contenido[..root_end]);
    out.push_str(prefijo_coma);
    out.push_str(&format!(
        "\\"hardware_acceleration_mode\\":{{\\"enabled\\":{valor_bool}}}"
    ));
    out.push_str(&contenido[root_end..]);
    Ok(out)
}

unsafe fn escribir_dword_reg_hkcu(subkey: &str, name: &str, value: u32) -> Result<(), String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    let st = RegCreateKeyExW(
        HKEY_CURRENT_USER,
        wsub.as_ptr(),
        0,
        null_mut(),
        REG_OPTION_NON_VOLATILE,
        KEY_WRITE,
        null_mut(),
        &mut hkey,
        null_mut(),
    );
    if st != ERROR_SUCCESS {
        return Err(format!("No se pudo abrir HKCU\\{subkey} (código {st})."));
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let bytes = value.to_le_bytes();
    let st2 = RegSetValueExW(
        guard.0,
        wname.as_ptr(),
        0,
        REG_DWORD,
        bytes.as_ptr(),
        bytes.len() as u32,
    );
    if st2 == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(format!("Error guardando DWORD HKCU\\{subkey}\\{name} (código {st2})."))
    }
}

unsafe fn eliminar_valor_reg_hkcu(subkey: &str, name: &str) -> Result<(), String> {
    let wsub = to_wide_null(subkey);
    let mut hkey: HKEY = null_mut();
    let st = RegOpenKeyExW(HKEY_CURRENT_USER, wsub.as_ptr(), 0, KEY_WRITE, &mut hkey);
    if st != ERROR_SUCCESS {
        return Ok(());
    }
    let guard = RegHandleGuard(hkey);
    let wname = to_wide_null(name);
    let _ = RegDeleteValueW(guard.0, wname.as_ptr());
    Ok(())
}

fn escribir_archivo_atomico(destino: &Path, contenido: &[u8]) -> Result<(), String> {
    if let Some(parent) = destino.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("No se pudo crear directorio '{}': {e}", parent.display()))?;
    }
    let tmp = destino.with_extension(format!("win7tmp.{}", timestamp_epoch()));
    fs::write(&tmp, contenido)
        .map_err(|e| format!("No se pudo escribir archivo temporal '{}': {e}", tmp.display()))?;
    if destino.exists() {
        let _ = fs::remove_file(destino);
    }
    fs::rename(&tmp, destino).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("No se pudo reemplazar '{}': {e}", destino.display())
    })
}

pub fn reparar_chrome_gpu(
    cerrar_si_abierto: bool,
    usar_politica_hkcu: bool,
) -> Result<ResultadoChromeGpu, String> {
    let log_path = ruta_log_optimizacion();
    let backup_path = ruta_backup_chrome_local_state();
    let meta_path = ruta_backup_chrome_meta();

    let chrome_cerrado = if esta_chrome_abierto() {
        if !cerrar_si_abierto {
            let msg = "CHROME_ABIERTO: Google Chrome (chrome.exe) está abierto. Ciérralo antes de editar Local State (o usa --cerrar-chrome) para evitar que sobrescriba el ajuste.";
            registrar_log_fuentes(msg);
            return Err(msg.to_string());
        }
        cerrar_chrome_de_forma_controlada()?
    } else {
        false
    };

    let local_state_path = ruta_chrome_local_state().ok_or_else(|| {
        "No se pudo determinar %LOCALAPPDATA%\\\\Google\\\\Chrome\\\\User Data\\\\Local State."
            .to_string()
    })?;

    if local_state_path.is_file() {
        if !backup_path.exists() {
            fs::copy(&local_state_path, &backup_path).map_err(|e| {
                format!(
                    "No se pudo respaldar '{}' en '{}': {e}",
                    local_state_path.display(),
                    backup_path.display()
                )
            })?;
            let _ = fs::write(&meta_path, "estado=existente\\n");
        } else if let Some(bdir) = backup_path.parent() {
            let ts_bak = bdir.join(format!("chrome_Local_State_{}.bak", timestamp_epoch()));
            let _ = fs::copy(&local_state_path, ts_bak);
        }
        registrar_log_fuentes(&format!(
            "Respaldo de Chrome Local State asegurado en {}",
            backup_path.display()
        ));
    } else if !meta_path.exists() {
        let _ = fs::write(&meta_path, "estado=creado_nuevo\\n");
        registrar_log_fuentes(
            "Local State de Chrome no existía previamente; se generará archivo inicial con GPU desactivada.",
        );
    }

    let contenido_actual = if local_state_path.is_file() {
        fs::read_to_string(&local_state_path).map_err(|e| {
            format!("No se pudo leer '{}': {e}", local_state_path.display())
        })?
    } else {
        String::new()
    };

    let nuevo_json = establecer_hardware_acceleration_en_local_state(&contenido_actual, false)?;
    escribir_archivo_atomico(&local_state_path, nuevo_json.as_bytes())?;
    registrar_log_fuentes(&format!(
        "Chrome Local State actualizado: hardware_acceleration_mode.enabled = false ({})",
        local_state_path.display()
    ));

    if usar_politica_hkcu {
        unsafe {
            escribir_dword_reg_hkcu(SUBKEY_CHROME_POLICY, VALOR_CHROME_POLICY_GPU, 0)?;
        }
        registrar_log_fuentes(
            "Política HKCU\\\\Software\\\\Policies\\\\Google\\\\Chrome\\\\HardwareAccelerationModeEnabled = 0 aplicada.",
        );
    }

    let resumen = format!(
        "GPU de Google Chrome desactivada en Local State (hardware_acceleration_mode.enabled = false). Respaldo: {}{}",
        backup_path.display(),
        if usar_politica_hkcu {
            " + política HKCU aplicada"
        } else {
            ""
        }
    );
    println!("[Reparador-Chrome] {resumen}");

    Ok(ResultadoChromeGpu {
        local_state_path,
        backup_path,
        log_path,
        politica_hkcu_aplicada: usar_politica_hkcu,
        chrome_cerrado,
        resumen,
    })
}

pub fn revertir_chrome_gpu(cerrar_si_abierto: bool) -> Result<ResultadoChromeGpu, String> {
    let log_path = ruta_log_optimizacion();
    let backup_path = ruta_backup_chrome_local_state();
    let meta_path = ruta_backup_chrome_meta();

    let chrome_cerrado = if esta_chrome_abierto() {
        if !cerrar_si_abierto {
            let msg = "CHROME_ABIERTO: Cierra Google Chrome (chrome.exe) antes de revertir Local State (o usa --cerrar-chrome).";
            registrar_log_fuentes(msg);
            return Err(msg.to_string());
        }
        cerrar_chrome_de_forma_controlada()?
    } else {
        false
    };

    let local_state_path = ruta_chrome_local_state().ok_or_else(|| {
        "No se pudo determinar %LOCALAPPDATA%\\\\Google\\\\Chrome\\\\User Data\\\\Local State."
            .to_string()
    })?;

    if backup_path.is_file() {
        let bak_bytes = fs::read(&backup_path)
            .map_err(|e| format!("No se pudo leer respaldo '{}': {e}", backup_path.display()))?;
        escribir_archivo_atomico(&local_state_path, &bak_bytes)?;
        registrar_log_fuentes(&format!(
            "Chrome Local State restaurado desde {}",
            backup_path.display()
        ));
    } else if local_state_path.is_file() {
        let contenido = fs::read_to_string(&local_state_path)
            .map_err(|e| format!("No se pudo leer '{}': {e}", local_state_path.display()))?;
        let revertido = establecer_hardware_acceleration_en_local_state(&contenido, true)?;
        escribir_archivo_atomico(&local_state_path, revertido.as_bytes())?;
        registrar_log_fuentes(
            "Chrome Local State revertido: hardware_acceleration_mode.enabled = true (sin .bak previo).",
        );
    }

    let _ = fs::remove_file(&meta_path);
    unsafe {
        let _ = eliminar_valor_reg_hkcu(SUBKEY_CHROME_POLICY, VALOR_CHROME_POLICY_GPU);
    }
    registrar_log_fuentes(
        "Política HKCU\\\\Software\\\\Policies\\\\Google\\\\Chrome\\\\HardwareAccelerationModeEnabled eliminada si existía.",
    );

    let resumen = format!(
        "Configuración GPU de Chrome revertida y política HKCU limpiada (Bitácora: {}).",
        log_path.display()
    );
    println!("[Reparador-Chrome] {resumen}");

    Ok(ResultadoChromeGpu {
        local_state_path,
        backup_path,
        log_path,
        politica_hkcu_aplicada: false,
        chrome_cerrado,
        resumen,
    })
}
`;
}



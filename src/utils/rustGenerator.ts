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
  const hasSysInfo = activeFeatures.includes('Win32_System_SystemInformation');
  const hasPerf = activeFeatures.includes('Win32_System_Performance');
  const hasMemory = activeFeatures.includes('Win32_System_Memory');

  // Filter out shims whose hard compile-time types require Win32_System_Threading if disabled
  const compilableShims = shims.filter((s) => {
    if (!hasThreading && s.requiredFeatures.includes('Win32_System_Threading')) {
      return false;
    }
    return true;
  });

  const hasWaitOnAddress = compilableShims.some((s) =>
    ['wait_on_address', 'wake_by_address_single', 'wake_by_address_all'].includes(s.id)
  );
  const hasPreciseTime = compilableShims.some((s) => s.id === 'get_system_time_precise');
  const qpcActive = hasPreciseTime && options.useQpcPreciseTime;

  const needsFutex = hasWaitOnAddress && hasThreading;
  const needsSynchResolver = hasWaitOnAddress;
  const needsKernel32Resolver = compilableShims.some((s) => s.sourceDll === 'kernel32.dll');
  const needsModuleResolver =
    needsSynchResolver || needsKernel32Resolver || options.includeNtdllHookStub;

  const needsSetLastError = compilableShims.some((s) =>
    [
      'wait_on_address',
      'add_dll_directory',
      'get_process_mitigation_policy',
      'get_system_cpu_set_information',
    ].includes(s.id)
  );
  const needsBoolConsts = compilableShims.some((s) =>
    [
      'wait_on_address',
      'set_default_dll_directories',
      'get_process_mitigation_policy',
      'get_system_cpu_set_information',
    ].includes(s.id)
  );
  const needsHandle = compilableShims.some((s) =>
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
  if (options.includeSystemProcessGuard && !options.noStd) {
    foundationTypes.add('MAX_PATH');
  }
  if (needsSetLastError) {
    foundationTypes.add('SetLastError');
  }

  const imports: string[] = [];

  if (options.includeSystemProcessGuard && !options.noStd) {
    imports.push('use std::ffi::OsString;');
    imports.push('use std::os::windows::ffi::OsStringExt;');
    imports.push('use std::path::Path;');
  }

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

  const header = options.noStd
    ? `#![no_std]
#![allow(non_snake_case)]

#[panic_handler]
fn panic(_info: &core::panic::PanicInfo) -> ! {
    loop {}
}`
    : `#![allow(non_snake_case)]`;

  const qpcGlobals = qpcActive
    ? `
static QPC_ANCHOR_COUNTER: AtomicI64 = AtomicI64::new(0);
static QPC_ANCHOR_FILETIME: AtomicU64 = AtomicU64::new(0);
`
    : '';

  const normalizedBlocklist = options.blockedProcesses
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const blocklistLiteral = normalizedBlocklist
    .map((p) => `    "${escapeRustRawString(p)}",`)
    .join('\n');
  const cleanBypassPath = escapeRustRawString(
    options.bypassFlagPath.trim() || String.raw`C:\ProgramData\Win7Bridge\disable.flag`
  );

  let systemGuardFn = '';
  if (options.includeSystemProcessGuard) {
    if (options.noStd) {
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
    } else {
      const bypassSection = options.includeBypassFlag
        ? `const BYPASS_FLAG_PATH: &str = r"${cleanBypassPath}";\n\n`
        : '';
      const bypassCheck = options.includeBypassFlag
        ? `    // 1. Interruptor de emergencia en disco
    if Path::new(BYPASS_FLAG_PATH).exists() {
        return false;
    }

`
        : '';
      const blocklistSection =
        normalizedBlocklist.length > 0
          ? `const PROCESOS_BLOQUEADOS: &[&str] = &[
${blocklistLiteral}
];

`
          : '';
      const blocklistCheck =
        normalizedBlocklist.length > 0
          ? `
    // 4. Excluir nombres de procesos críticos aunque estén en otra ruta
    if let Some(nombre_archivo) = Path::new(normalizada).file_name().and_then(|n| n.to_str()) {
        if PROCESOS_BLOQUEADOS.contains(&nombre_archivo) {
            return false;
        }
    }
`
          : '';

      systemGuardFn = `
${blocklistSection}${bypassSection}fn obtener_ruta_proceso_actual() -> Option<String> {
    unsafe {
        let mut buf = vec![0u16; MAX_PATH as usize];
        let mut len = GetModuleFileNameW(
            std::ptr::null_mut(),
            buf.as_mut_ptr(),
            buf.len() as u32,
        ) as usize;

        // Si la ruta supera MAX_PATH, ampliamos el buffer una vez (hasta 32,768 wchars)
        if len >= buf.len() {
            buf = vec![0u16; 32768];
            len = GetModuleFileNameW(
                std::ptr::null_mut(),
                buf.as_mut_ptr(),
                buf.len() as u32,
            ) as usize;
        }

        if len == 0 || len >= buf.len() {
            return None;
        }

        Some(OsString::from_wide(&buf[..len]).to_string_lossy().to_lowercase())
    }
}

pub fn debe_activar_compatibilidad() -> bool {
${bypassCheck}    // 2. Obtener ruta del ejecutable actual
    let Some(ruta) = obtener_ruta_proceso_actual() else {
        return false;
    };
    let normalizada = ruta.strip_prefix(r"\\\\?\\").unwrap_or(&ruta);

    // 3. Excluir binarios base de Windows para proteger la estabilidad del sistema
    if normalizada.starts_with(r"c:\\windows\\") {
        return false;
    }
${blocklistCheck}
    true
}
`;
    }
  }

  const futexSection = needsFutex
    ? `
const BUCKET_COUNT: usize = 64;

#[repr(C)]
struct FutexBucket {
    lock: CRITICAL_SECTION,
    cond: CONDITION_VARIABLE,
}

static mut FUTEX_BUCKETS: [FutexBucket; BUCKET_COUNT] = [const {
    FutexBucket {
        lock: unsafe { core::mem::zeroed() },
        cond: unsafe { core::mem::zeroed() },
    }
}; BUCKET_COUNT];

static BUCKETS_READY: AtomicBool = AtomicBool::new(false);

unsafe fn init_futex_buckets() {
    if !BUCKETS_READY.swap(true, Ordering::AcqRel) {
        let mut i = 0;
        while i < BUCKET_COUNT {
            InitializeCriticalSection(&raw mut FUTEX_BUCKETS[i].lock);
            InitializeConditionVariable(&raw mut FUTEX_BUCKETS[i].cond);
            i += 1;
        }
    }
}

#[inline]
unsafe fn futex_bucket(address: *const core::ffi::c_void) -> &'static mut FutexBucket {
    init_futex_buckets();
    let idx = ((address as usize) >> 3) & (BUCKET_COUNT - 1);
    &mut FUTEX_BUCKETS[idx]
}
`
    : '';

  const resolverStrings: string[] = [];
  if (needsKernel32Resolver || needsSynchResolver || (options.noStd && options.includeBypassFlag)) {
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
  if (needsModuleResolver || (options.noStd && options.includeBypassFlag)) {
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
  if (needsKernel32Resolver || needsSynchResolver || (options.noStd && options.includeBypassFlag)) {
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
    // Resolve native ntdll exports for Windows 10 version spoofing / syscall shims
    let _rtl_get_version = GetProcAddress(ntdll, b"RtlGetVersion\\0".as_ptr());
    ${
      hasMemory
        ? `// Example page-protection guard when installing inline/IAT hooks:
    // let mut old_protect = 0u32;
    // VirtualProtect(target_addr, patch_len, PAGE_EXECUTE_READWRITE, &raw mut old_protect);`
        : '// Enable Win32_System_Memory feature for VirtualProtect inline patching'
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

  const shimBodies = compilableShims
    .map((s) => {
      if (s.id === 'get_system_time_precise') {
        return buildPreciseTimeImpl(hasSysInfo, hasPerf, options.useQpcPreciseTime);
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
  includeForwarders: boolean
): string {
  const lines: string[] = [
    `LIBRARY ${manifest.packageName}`,
    'EXPORTS',
    ...shims.map((s) => `    ${s.exportName}`),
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
    options.dllInstallPath.trim() || String.raw`C:\Windows\System32\${manifest.packageName}.dll`
  );

  return `use std::env;
use std::fs;
use std::path::Path;
use windows_sys::Win32::Foundation::ERROR_SUCCESS;
use windows_sys::Win32::System::Registry::{
    HKEY, RegCloseKey, RegCreateKeyExW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
    HKEY_LOCAL_MACHINE, KEY_READ, KEY_WRITE, ${wow64Flag}, REG_DWORD,
    REG_OPTION_NON_VOLATILE, REG_SZ,
};
use windows_sys::Win32::System::SystemInformation::{GetVersionExW, OSVERSIONINFOW};

const SUBKEY_WINDOWS: &str = r"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Windows";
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

fn mostrar_diagnostico_pc() {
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
}

unsafe fn escribir_registro_activacion(dll_path: &str) -> Result<(), String> {
    if dll_path.contains(' ') {
        return Err(
            "AppInit_DLLs no admite espacios en la ruta. Usa una ruta sin espacios (p. ej. C:\\\\ProgramData\\\\Win7Bridge\\\\win7_bridge.dll)."
                .to_string(),
        );
    }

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

    if !Path::new(BACKUP_FILE).exists() {
        fs::write(
            BACKUP_FILE,
            format!("LoadAppInit_DLLs={prev_load}\\nAppInit_DLLs={prev_dlls}\\nDllPath={dll_path}\\n"),
        )
        .map_err(|e| format!("No se pudo guardar el respaldo previo: {e}"))?;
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

    let res: Result<(), String> = match cmd {
        "diagnostico" => {
            mostrar_diagnostico_pc();
            Ok(())
        }
        "activar" => {
            let dll = args
                .get(2)
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .unwrap_or(DEFAULT_DLL);
            let _ = fs::remove_file(BYPASS_FLAG);
            unsafe { escribir_registro_activacion(dll) }.map(|_| {
                println!("[Agente-PC] Activado en registro con DLL: {dll}");
            })
        }
        "pausar" => {
            if let Some(parent) = Path::new(BYPASS_FLAG).parent() {
                if let Err(e) = fs::create_dir_all(parent) {
                    eprintln!("[Agente-PC] No se pudo crear la carpeta del bypass: {e}");
                    std::process::exit(1);
                }
            }
            fs::write(BYPASS_FLAG, "1")
                .map(|_| println!("[Agente-PC] Modo seguro/bypass activado ({BYPASS_FLAG})."))
                .map_err(|e| format!("No se pudo activar bypass: {e}"))
        }
        "restaurar" => {
            let _ = fs::remove_file(BYPASS_FLAG);
            unsafe { restaurar_registro() }
                .map(|_| println!("[Agente-PC] Registro restaurado al estado previo."))
        }
        _ => {
            println!("Uso: win7_agente_local [diagnostico|activar [ruta_dll]|pausar|restaurar]");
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

use core::ffi::c_void;
use core::sync::atomic::{AtomicU32, Ordering};
use std::fs;
use std::path::Path;
use std::ptr::{null, null_mut};
use windows_sys::core::{GUID, HRESULT};
use windows_sys::Win32::Foundation::{
    BOOL, ERROR_SUCCESS, FALSE, HINSTANCE, HMODULE, HWND, LPARAM, LRESULT, MAX_PATH, TRUE, WPARAM,
};
use windows_sys::Win32::System::Com::{DVASPECT_CONTENT, FORMATETC, STGMEDIUM, TYMED_HGLOBAL};
use windows_sys::Win32::System::LibraryLoader::{DisableThreadLibraryCalls, GetModuleFileNameW};
use windows_sys::Win32::System::Ole::ReleaseStgMedium;
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CLASSES_ROOT, HKEY_LOCAL_MACHINE, KEY_WRITE, REG_OPTION_NON_VOLATILE, REG_SZ,
    RegCloseKey, RegCreateKeyExW, RegDeleteKeyW, RegSetValueExW,
};
use windows_sys::Win32::UI::Controls::{
    CreatePropertySheetPageW, HPROPSHEETPAGE, PROPSHEETPAGEW, PSPCB_RELEASE, PSP_DLGINDIRECT,
    PSP_USETITLE,
};
use windows_sys::Win32::UI::Shell::{DragQueryFileW, HDROP, ShellExecuteW};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    BM_GETCHECK, BM_SETCHECK, BS_AUTOCHECKBOX, BS_PUSHBUTTON, BST_CHECKED, BST_UNCHECKED,
    CreateWindowExW, DLGTEMPLATE, GetDlgItem, SS_LEFT, SW_SHOWNORMAL, SendMessageW, SetDlgItemTextW,
    WM_COMMAND, WM_INITDIALOG, WS_CHILD, WS_TABSTOP, WS_VISIBLE,
};

const DLL_PROCESS_ATTACH: u32 = 1;
const S_OK: HRESULT = 0;
const S_FALSE: HRESULT = 1;
const E_NOINTERFACE: HRESULT = 0x8000_4002u32 as i32;
const E_POINTER: HRESULT = 0x8000_4003u32 as i32;
const E_FAIL: HRESULT = 0x8000_4005u32 as i32;
const CLASS_E_CLASSNOTAVAILABLE: HRESULT = 0x8004_0111u32 as i32;
const CF_HDROP: u16 = 15;

const IDC_CHK_BYPASS: i32 = 2001;
const IDC_BTN_DIAG: i32 = 2002;
const IDC_LBL_STATUS: i32 = 2003;

const BYPASS_FLAG_PATH: &str = r"${cleanBypass}";
const AGENTE_EXE_PATH: &str = r"C:\\Program Files\\Win7Bridge\\win7_agente_local.exe";
const CLSID_STR: &str = "{7B4A9E21-5C3D-4F18-9A12-3E8D70F1C707}";
const CLSID_WIN7_PROP_SHELL: GUID = GUID {
    data1: 0x7B4A_9E21,
    data2: 0x5C3D,
    data3: 0x4F18,
    data4: [0x9A, 0x12, 0x3E, 0x8D, 0x70, 0xF1, 0xC7, 0x07],
};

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

static mut DLL_HINSTANCE: HINSTANCE = null_mut();
static DLL_REF_COUNT: AtomicU32 = AtomicU32::new(0);

#[inline]
fn guid_eq(a: &GUID, b: &GUID) -> bool {
    a.data1 == b.data1 && a.data2 == b.data2 && a.data3 == b.data3 && a.data4 == b.data4
}

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(core::iter::once(0)).collect()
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

#[repr(C, align(4))]
struct AlignedDlgTemplate {
    dlg: DLGTEMPLATE,
    menu: u16,
    class: u16,
    title: u16,
}

static PROP_DLG_TEMPLATE: AlignedDlgTemplate = AlignedDlgTemplate {
    dlg: DLGTEMPLATE {
        style: WS_CHILD | WS_VISIBLE,
        dwExtendedStyle: 0,
        cdit: 0,
        x: 0,
        y: 0,
        cx: 252,
        cy: 218,
    },
    menu: 0,
    class: 0,
    title: 0,
};

struct PageContext {
    target_exe: String,
}

unsafe extern "system" fn prop_page_callback(
    _hwnd: HWND,
    u_msg: u32,
    ppsp: *mut PROPSHEETPAGEW,
) -> u32 {
    if u_msg == PSPCB_RELEASE && !ppsp.is_null() {
        let ctx_ptr = (*ppsp).lParam as *mut PageContext;
        if !ctx_ptr.is_null() {
            drop(Box::from_raw(ctx_ptr));
        }
        DLL_REF_COUNT.fetch_sub(1, Ordering::AcqRel);
    }
    1
}

unsafe fn actualizar_estado_etiqueta(hwnd: HWND, target_exe: &str) {
    let lower = target_exe.to_lowercase();
    let en_windows = lower.starts_with(r"c:\\windows\\");
    let pausado = Path::new(BYPASS_FLAG_PATH).exists();

    let texto = if en_windows {
        "Protección: Excluido automáticamente por estar en C:\\Windows\\."
    } else if pausado {
        "Estado global: En pausa (existe disable.flag en disco)."
    } else {
        "Estado global: Puente ${manifest.packageName}.dll habilitado para este ejecutable."
    };

    let wtext = to_wide_null(texto);
    SetDlgItemTextW(hwnd, IDC_LBL_STATUS, wtext.as_ptr());

    let chk = GetDlgItem(hwnd, IDC_CHK_BYPASS);
    if !chk.is_null() {
        SendMessageW(
            chk,
            BM_SETCHECK,
            if pausado { BST_CHECKED } else { BST_UNCHECKED } as WPARAM,
            0,
        );
    }
}

unsafe extern "system" fn prop_dialog_proc(
    hwnd: HWND,
    msg: u32,
    w_param: WPARAM,
    l_param: LPARAM,
) -> isize {
    if msg == WM_INITDIALOG {
        let ppsp = l_param as *const PROPSHEETPAGEW;
        if !ppsp.is_null() {
            let ctx_ptr = (*ppsp).lParam as *mut PageContext;
            if !ctx_ptr.is_null() {
                let ctx = &*ctx_ptr;
                let cls_static = to_wide_null("STATIC");
                let cls_btn = to_wide_null("BUTTON");

                let lbl_title = to_wide_null("Capa de compatibilidad ${manifest.packageName} (Windows 7)");
                CreateWindowExW(
                    0,
                    cls_static.as_ptr(),
                    lbl_title.as_ptr(),
                    WS_CHILD | WS_VISIBLE | SS_LEFT,
                    16,
                    18,
                    360,
                    20,
                    hwnd,
                    null_mut(),
                    DLL_HINSTANCE,
                    null(),
                );

                let ruta_txt = to_wide_null(&format!("Ejecutable: {}", ctx.target_exe));
                CreateWindowExW(
                    0,
                    cls_static.as_ptr(),
                    ruta_txt.as_ptr(),
                    WS_CHILD | WS_VISIBLE | SS_LEFT,
                    16,
                    44,
                    360,
                    36,
                    hwnd,
                    null_mut(),
                    DLL_HINSTANCE,
                    null(),
                );

                let lbl_status = to_wide_null("");
                CreateWindowExW(
                    0,
                    cls_static.as_ptr(),
                    lbl_status.as_ptr(),
                    WS_CHILD | WS_VISIBLE | SS_LEFT,
                    16,
                    86,
                    360,
                    34,
                    hwnd,
                    IDC_LBL_STATUS as isize as *mut c_void,
                    DLL_HINSTANCE,
                    null(),
                );

                let chk_txt = to_wide_null("Pausar parches globalmente (crear disable.flag)");
                CreateWindowExW(
                    0,
                    cls_btn.as_ptr(),
                    chk_txt.as_ptr(),
                    WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_AUTOCHECKBOX as u32,
                    16,
                    128,
                    340,
                    24,
                    hwnd,
                    IDC_CHK_BYPASS as isize as *mut c_void,
                    DLL_HINSTANCE,
                    null(),
                );

                let btn_txt = to_wide_null("Ejecutar diagnóstico local (win7_agente_local.exe)");
                CreateWindowExW(
                    0,
                    cls_btn.as_ptr(),
                    btn_txt.as_ptr(),
                    WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_PUSHBUTTON as u32,
                    16,
                    164,
                    280,
                    28,
                    hwnd,
                    IDC_BTN_DIAG as isize as *mut c_void,
                    DLL_HINSTANCE,
                    null(),
                );

                actualizar_estado_etiqueta(hwnd, &ctx.target_exe);
            }
        }
        return 1;
    }

    if msg == WM_COMMAND {
        let ctrl_id = (w_param & 0xFFFF) as i32;
        if ctrl_id == IDC_CHK_BYPASS {
            let chk = GetDlgItem(hwnd, IDC_CHK_BYPASS);
            let checked = SendMessageW(chk, BM_GETCHECK, 0, 0) == BST_CHECKED as isize;
            if checked {
                if let Some(parent) = Path::new(BYPASS_FLAG_PATH).parent() {
                    let _ = fs::create_dir_all(parent);
                }
                let _ = fs::write(BYPASS_FLAG_PATH, "1");
            } else {
                let _ = fs::remove_file(BYPASS_FLAG_PATH);
            }
            actualizar_estado_etiqueta(hwnd, "");
            return 1;
        }
        if ctrl_id == IDC_BTN_DIAG {
            let verb = to_wide_null("open");
            let cmd = to_wide_null("cmd.exe");
            let args = to_wide_null(&format!(r#"/k ""{AGENTE_EXE_PATH}" diagnostico""#));
            ShellExecuteW(
                hwnd,
                verb.as_ptr(),
                cmd.as_ptr(),
                args.as_ptr(),
                null(),
                SW_SHOWNORMAL,
            );
            return 1;
        }
    }

    0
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

unsafe extern "system" fn init_qi(this: *mut c_void, riid: *const GUID, ppv: *mut *mut c_void) -> HRESULT {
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
        return E_FAIL;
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
    let mut medium: STGMEDIUM = core::mem::zeroed();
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

unsafe extern "system" fn prop_qi(this: *mut c_void, riid: *const GUID, ppv: *mut *mut c_void) -> HRESULT {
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
    let titulo = to_wide_null("Win7 Bridge");
    let ctx = Box::into_raw(Box::new(PageContext {
        target_exe: ext.target_exe.clone(),
    }));

    DLL_REF_COUNT.fetch_add(1, Ordering::Relaxed);

    let mut psp: PROPSHEETPAGEW = core::mem::zeroed();
    psp.dwSize = core::mem::size_of::<PROPSHEETPAGEW>() as u32;
    psp.dwFlags = PSP_USETITLE | PSP_DLGINDIRECT | 0x0000_0080; // PSP_USECALLBACK
    psp.hInstance = DLL_HINSTANCE;
    psp.Anonymous1.pResource = (&PROP_DLG_TEMPLATE.dlg as *const DLGTEMPLATE) as *const _;
    psp.pszTitle = titulo.as_ptr();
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

unsafe extern "system" fn cf_qi(this: *mut c_void, riid: *const GUID, ppv: *mut *mut c_void) -> HRESULT {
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
        return E_NOINTERFACE;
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
    let len = GetModuleFileNameW(DLL_HINSTANCE as HMODULE, buf.as_mut_ptr(), buf.len() as u32) as usize;
    if len == 0 {
        return E_FAIL;
    }
    let dll_path = String::from_utf16_lossy(&buf[..len]);

    let clsid_key = format!(r"CLSID\\{CLSID_STR}");
    let inproc_key = format!(r"CLSID\\{CLSID_STR}\\InprocServer32");
    let handler_key = r"exefile\\shellex\\PropertySheetHandlers\\Win7Bridge";
    let approved_key = r"SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Shell Extensions\\Approved";

    if set_reg_sz(HKEY_CLASSES_ROOT, &clsid_key, None, "Win7 Bridge Propiedades").is_err()
        || set_reg_sz(HKEY_CLASSES_ROOT, &inproc_key, None, &dll_path).is_err()
        || set_reg_sz(HKEY_CLASSES_ROOT, &inproc_key, Some("ThreadingModel"), "Apartment").is_err()
        || set_reg_sz(HKEY_CLASSES_ROOT, handler_key, None, CLSID_STR).is_err()
        || set_reg_sz(HKEY_LOCAL_MACHINE, approved_key, Some(CLSID_STR), "Win7 Bridge Propiedades").is_err()
    {
        return E_FAIL;
    }

    S_OK
}

#[no_mangle]
pub unsafe extern "system" fn DllUnregisterServer() -> HRESULT {
    let _ = RegDeleteKeyW(
        HKEY_CLASSES_ROOT,
        to_wide_null(r"exefile\\shellex\\PropertySheetHandlers\\Win7Bridge").as_ptr(),
    );
    let _ = RegDeleteKeyW(
        HKEY_CLASSES_ROOT,
        to_wide_null(&format!(r"CLSID\\{CLSID_STR}\\InprocServer32")).as_ptr(),
    );
    let _ = RegDeleteKeyW(
        HKEY_CLASSES_ROOT,
        to_wide_null(&format!(r"CLSID\\{CLSID_STR}")).as_ptr(),
    );
    S_OK
}
`;
}

export function generateInstalarBat(
  manifest: ParsedCargoManifest,
  options: GeneratorOptions
): string {
  const triple = options.targetArch === 'i686' ? 'i686-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  const cleanDllTarget =
    options.dllInstallPath.trim() || `C:\\ProgramData\\Win7Bridge\\${manifest.packageName}.dll`;

  return `@echo off
setlocal EnableExtensions

:: ============================================================================
:: Instalador oficial de Win7 Bridge para Windows 7 SP1
:: Ejecutar como Administrador. Soporta: instalar_win7_bridge.bat /desinstalar
:: ============================================================================

set "INSTALL_DIR=C:\\Program Files\\Win7Bridge"
set "DATA_DIR=C:\\ProgramData\\Win7Bridge"
set "APPINIT_DLL=${cleanDllTarget}"

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [Error] Debes ejecutar este script como Administrador.
    pause
    exit /b 1
)

if /I "%~1"=="/desinstalar" goto :DESINSTALAR

echo.
echo === Instalando Win7 Bridge en "%INSTALL_DIR%" ===

set "BIN_DIR=%~dp0"
if not exist "%BIN_DIR%${manifest.packageName}.dll" (
    if exist "%~dp0target\\${triple}\\release\\${manifest.packageName}.dll" (
        set "BIN_DIR=%~dp0target\\${triple}\\release\\"
    )
)

set "SHELL_DIR=%BIN_DIR%"
if not exist "%SHELL_DIR%win7_prop_shell.dll" (
    if exist "%~dp0win7_prop_shell\\target\\${triple}\\release\\win7_prop_shell.dll" (
        set "SHELL_DIR=%~dp0win7_prop_shell\\target\\${triple}\\release\\"
    )
)

for %%F in ("%BIN_DIR%${manifest.packageName}.dll" "%BIN_DIR%win7_agente_local.exe" "%SHELL_DIR%win7_prop_shell.dll") do (
    if not exist "%%~F" (
        echo [Error] No se encuentra el binario compilado: %%~F
        echo Compila primero ambos crates con:
        echo   cargo build --release --target ${triple}
        echo   cargo build --release --target ${triple} --manifest-path win7_prop_shell\\Cargo.toml
        pause
        exit /b 1
    )
)

if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"
if not exist "%DATA_DIR%" mkdir "%DATA_DIR%"

copy /Y "%BIN_DIR%${manifest.packageName}.dll" "%INSTALL_DIR%\\${manifest.packageName}.dll" >nul
copy /Y "%BIN_DIR%win7_agente_local.exe" "%INSTALL_DIR%\\win7_agente_local.exe" >nul
copy /Y "%SHELL_DIR%win7_prop_shell.dll" "%INSTALL_DIR%\\win7_prop_shell.dll" >nul

:: AppInit_DLLs en Windows no admite rutas con espacios ("Program Files"),
:: por lo que se copia la DLL activa tambien a la ruta sin espacios configurada.
for %%D in ("%APPINIT_DLL%") do (
    if not exist "%%~dpD" mkdir "%%~dpD"
)
copy /Y "%INSTALL_DIR%\\${manifest.packageName}.dll" "%APPINIT_DLL%" >nul

echo [1/3] Registrando extension de propiedades (.exe)...
%SystemRoot%\\System32\\regsvr32.exe /s "%INSTALL_DIR%\\win7_prop_shell.dll"

echo [2/3] Activando ${manifest.packageName}.dll en AppInit_DLLs con respaldo...
"%INSTALL_DIR%\\win7_agente_local.exe" activar "%APPINIT_DLL%"

echo [3/3] Ejecutando diagnostico inicial...
"%INSTALL_DIR%\\win7_agente_local.exe" diagnostico

echo.
echo Instalacion completada correctamente.
echo Ruta de utilidades: %INSTALL_DIR%
echo Ruta DLL AppInit  : %APPINIT_DLL%
pause
exit /b 0

:DESINSTALAR
echo.
echo === Desinstalando Win7 Bridge ===
if exist "%INSTALL_DIR%\\win7_agente_local.exe" (
    "%INSTALL_DIR%\\win7_agente_local.exe" restaurar
)
if exist "%INSTALL_DIR%\\win7_prop_shell.dll" (
    %SystemRoot%\\System32\\regsvr32.exe /u /s "%INSTALL_DIR%\\win7_prop_shell.dll"
)
if exist "%INSTALL_DIR%" rmdir /S /Q "%INSTALL_DIR%"
echo Desinstalacion completada.
pause
exit /b 0
`;
}




#![allow(non_snake_case)]

use core::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering};
use std::ffi::{c_void, OsString};
use std::os::windows::ffi::OsStringExt;
use std::path::Path;
use windows_sys::Win32::Foundation::{
    BOOL, ERROR_INVALID_PARAMETER, FALSE, FILETIME, HMODULE, MAX_PATH, SetLastError, TRUE,
};
use windows_sys::Win32::System::LibraryLoader::{
    DisableThreadLibraryCalls, GetModuleFileNameW, GetModuleHandleW, GetProcAddress,
};
use windows_sys::Win32::System::Performance::{
    QueryPerformanceCounter, QueryPerformanceFrequency,
};
use windows_sys::Win32::System::SystemInformation::GetSystemTimeAsFileTime;
use windows_sys::Win32::System::Threading::{
    CONDITION_VARIABLE, CRITICAL_SECTION, EnterCriticalSection, InitializeConditionVariable,
    InitializeCriticalSection, LeaveCriticalSection, SleepConditionVariableCS,
    WakeAllConditionVariable, WakeConditionVariable,
};

const DLL_PROCESS_ATTACH: u32 = 1;
const BYPASS_FLAG_PATH: &str = r"C:\ProgramData\Win7Bridge\disable.flag";

const PROCESOS_BLOQUEADOS: &[&str] = &[
    "explorer.exe",
    "winlogon.exe",
    "csrss.exe",
    "services.exe",
    "lsass.exe",
    "smss.exe",
    "svchost.exe",
    "dwm.exe",
];

static QPC_ANCHOR_COUNTER: AtomicI64 = AtomicI64::new(0);
static QPC_ANCHOR_FILETIME: AtomicU64 = AtomicU64::new(0);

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
unsafe fn futex_bucket(address: *const c_void) -> &'static mut FutexBucket {
    init_futex_buckets();
    let idx = ((address as usize) >> 3) & (BUCKET_COUNT - 1);
    &mut FUTEX_BUCKETS[idx]
}

fn obtener_ruta_proceso_actual() -> Option<String> {
    unsafe {
        let mut buf = vec![0u16; MAX_PATH as usize];
        let mut len = GetModuleFileNameW(
            std::ptr::null_mut(),
            buf.as_mut_ptr(),
            buf.len() as u32,
        ) as usize;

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
    if Path::new(BYPASS_FLAG_PATH).exists() {
        return false;
    }

    let Some(ruta) = obtener_ruta_proceso_actual() else {
        return false;
    };

    let normalizada = ruta.strip_prefix(r"\\?\").unwrap_or(&ruta);

    if normalizada.starts_with(r"c:\windows\") {
        return false;
    }

    if let Some(nombre_archivo) = Path::new(normalizada)
        .file_name()
        .and_then(|n| n.to_str())
    {
        if PROCESOS_BLOQUEADOS.contains(&nombre_archivo) {
            return false;
        }
    }

    true
}

#[inline]
unsafe fn resolve_kernel32_fn<T>(proc_name: &[u8]) -> Option<T> {
    let kernel32_w: [u16; 13] = [
        b'k' as u16, b'e' as u16, b'r' as u16, b'n' as u16, b'e' as u16, b'l' as u16,
        b'3' as u16, b'2' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
    ];
    let hmod = GetModuleHandleW(kernel32_w.as_ptr());
    if hmod.is_null() {
        return None;
    }
    let addr = GetProcAddress(hmod, proc_name.as_ptr());
    addr.map(|p| core::mem::transmute_copy(&p))
}

#[no_mangle]
pub unsafe extern "system" fn GetSystemTimePreciseAsFileTime(
    lp_system_time_as_file_time: *mut FILETIME,
) {
    if lp_system_time_as_file_time.is_null() {
        return;
    }

    type NativeFn = unsafe extern "system" fn(*mut FILETIME);
    if let Some(func) = resolve_kernel32_fn::<NativeFn>(b"GetSystemTimePreciseAsFileTime\0") {
        func(lp_system_time_as_file_time);
        return;
    }

    let mut base_ft = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    GetSystemTimeAsFileTime(&raw mut base_ft);

    let mut freq: i64 = 0;
    let mut now_qpc: i64 = 0;
    let qpc_ok = QueryPerformanceFrequency(&raw mut freq) != 0
        && freq > 0
        && QueryPerformanceCounter(&raw mut now_qpc) != 0;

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
}

fn memory_equal_bytes(a: *const c_void, b: *const c_void, size: usize) -> bool {
    if a.is_null() || b.is_null() || size == 0 {
        return false;
    }
    unsafe {
        let sa = core::slice::from_raw_parts(a as *const u8, size);
        let sb = core::slice::from_raw_parts(b as *const u8, size);
        sa == sb
    }
}

#[no_mangle]
pub unsafe extern "system" fn WaitOnAddress(
    address: *const c_void,
    compare_address: *const c_void,
    address_size: usize,
    dw_milliseconds: u32,
) -> BOOL {
    if address.is_null()
        || compare_address.is_null()
        || !matches!(address_size, 1 | 2 | 4 | 8)
    {
        SetLastError(ERROR_INVALID_PARAMETER);
        return FALSE;
    }

    let bucket = futex_bucket(address);
    EnterCriticalSection(&raw mut bucket.lock);

    if !memory_equal_bytes(address, compare_address, address_size) {
        LeaveCriticalSection(&raw mut bucket.lock);
        return TRUE;
    }

    let ok = SleepConditionVariableCS(
        &raw mut bucket.cond,
        &raw mut bucket.lock,
        dw_milliseconds,
    );

    LeaveCriticalSection(&raw mut bucket.lock);

    if ok != 0 {
        TRUE
    } else {
        FALSE
    }
}

#[no_mangle]
pub unsafe extern "system" fn WakeByAddressSingle(address: *const c_void) {
    if address.is_null() {
        return;
    }
    let bucket = futex_bucket(address);
    EnterCriticalSection(&raw mut bucket.lock);
    WakeConditionVariable(&raw mut bucket.cond);
    LeaveCriticalSection(&raw mut bucket.lock);
}

#[no_mangle]
pub unsafe extern "system" fn WakeByAddressAll(address: *const c_void) {
    if address.is_null() {
        return;
    }
    let bucket = futex_bucket(address);
    EnterCriticalSection(&raw mut bucket.lock);
    WakeAllConditionVariable(&raw mut bucket.cond);
    LeaveCriticalSection(&raw mut bucket.lock);
}

#[no_mangle]
pub unsafe extern "system" fn DllMain(
    hinst_dll: HMODULE,
    fdw_reason: u32,
    _lpv_reserved: *mut c_void,
) -> BOOL {
    if fdw_reason == DLL_PROCESS_ATTACH {
        DisableThreadLibraryCalls(hinst_dll);
        if debe_activar_compatibilidad() {
            init_futex_buckets();
        }
    }
    TRUE
}

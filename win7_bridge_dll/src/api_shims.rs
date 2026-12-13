// ============================================================================
// Win7 Bridge v0.1.0 — Módulo api_shims.rs
// Estudio / Empresa: María Mutante Estudio — Director: Rubén Correa
// ============================================================================
use crate::guardia_estabilidad::{
    debe_activar_compatibilidad, puente_encendido, registrar_evento_bridge, resolver_con_carga_fn,
    resolver_kernel32_fn, resolver_modulo_fn,
};
use crate::version_bridge::obtener_ajustes_identidad;
use core::cell::UnsafeCell;
use core::ffi::c_void;
use core::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering};
use windows_sys::Win32::Foundation::{
    BOOL, ERROR_INVALID_PARAMETER, FALSE, FILETIME, HANDLE, SetLastError, TRUE,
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

// UTF-16 "user32.dll\0", "gdi32.dll\0", "kernelbase.dll\0" y apiset path
const USER32_W: [u16; 11] = [
    b'u' as u16, b's' as u16, b'e' as u16, b'r' as u16, b'3' as u16, b'2' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];
const GDI32_W: [u16; 10] = [
    b'g' as u16, b'd' as u16, b'i' as u16, b'3' as u16, b'2' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];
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

static QPC_ANCHOR_COUNTER: AtomicI64 = AtomicI64::new(0);
static QPC_ANCHOR_FILETIME: AtomicU64 = AtomicU64::new(0);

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
unsafe fn futex_bucket(address: *const c_void) -> &'static mut FutexBucket {
    init_futex_buckets();
    let idx = ((address as usize) >> 3) & (BUCKET_COUNT - 1);
    &mut (*FUTEX_BUCKETS.0.get())[idx]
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

unsafe fn leer_dpi_escritorio_gdi() -> u32 {
    type GetDcFn = unsafe extern "system" fn(*mut c_void) -> *mut c_void;
    type ReleaseDcFn = unsafe extern "system" fn(*mut c_void, *mut c_void) -> i32;
    type GetDeviceCapsFn = unsafe extern "system" fn(*mut c_void, i32) -> i32;

    let Some(get_dc) = resolver_con_carga_fn::<GetDcFn>(USER32_W.as_ptr(), b"GetDC\0") else {
        return 96;
    };
    let Some(get_caps) =
        resolver_con_carga_fn::<GetDeviceCapsFn>(GDI32_W.as_ptr(), b"GetDeviceCaps\0")
    else {
        return 96;
    };

    let hdc = get_dc(core::ptr::null_mut());
    if hdc.is_null() {
        return 96;
    }
    let dpi = get_caps(hdc, 88); // LOGPIXELSX = 88
    if let Some(release_dc) = resolver_modulo_fn::<ReleaseDcFn>(USER32_W.as_ptr(), b"ReleaseDC\0")
    {
        let _ = release_dc(core::ptr::null_mut(), hdc);
    }
    if (96..=480).contains(&dpi) {
        dpi as u32
    } else {
        96
    }
}

unsafe fn utf16_ptr_to_string(ptr: *const u16) -> String {
    if ptr.is_null() {
        return String::new();
    }
    let mut len = 0usize;
    while len < 32768 && *ptr.add(len) != 0 {
        len += 1;
    }
    String::from_utf16_lossy(core::slice::from_raw_parts(ptr, len))
}

#[inline]
fn shims_activos_para_proceso() -> bool {
    puente_encendido() && debe_activar_compatibilidad() && obtener_ajustes_identidad().habilitado
}

pub unsafe fn inicializar_api_shims() {
    init_futex_buckets();
    if !puente_encendido() {
        registrar_evento_bridge(
            "INFO",
            "api_shims",
            "Inicialización en espera porque disable.flag está activo.",
        );
    }
}

#[no_mangle]
pub unsafe extern "system" fn GetSystemTimePreciseAsFileTime(
    lp_system_time_as_file_time: *mut FILETIME,
) {
    if lp_system_time_as_file_time.is_null() {
        return;
    }

    type NativeFn = unsafe extern "system" fn(*mut FILETIME);
    if let Some(func) = resolver_kernel32_fn::<NativeFn>(b"GetSystemTimePreciseAsFileTime\0") {
        func(lp_system_time_as_file_time);
        return;
    }

    let mut base_ft = FILETIME {
        dwLowDateTime: 0,
        dwHighDateTime: 0,
    };
    GetSystemTimeAsFileTime(&raw mut base_ft);

    if !shims_activos_para_proceso() {
        *lp_system_time_as_file_time = base_ft;
        return;
    }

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
pub unsafe extern "system" fn SetThreadDescription(
    h_thread: HANDLE,
    lp_thread_description: *const u16,
) -> i32 {
    type NativeFn = unsafe extern "system" fn(HANDLE, *const u16) -> i32;
    if let Some(func) = resolver_kernel32_fn::<NativeFn>(b"SetThreadDescription\0") {
        return func(h_thread, lp_thread_description);
    }
    if h_thread.is_null() {
        return -2147024890i32; // HRESULT_FROM_WIN32(ERROR_INVALID_HANDLE)
    }
    0 // S_OK respaldo seguro en Win7
}

#[no_mangle]
pub unsafe extern "system" fn GetThreadDescription(
    h_thread: HANDLE,
    ppsz_thread_description: *mut *mut u16,
) -> i32 {
    type NativeFn = unsafe extern "system" fn(HANDLE, *mut *mut u16) -> i32;
    if let Some(func) = resolver_kernel32_fn::<NativeFn>(b"GetThreadDescription\0") {
        return func(h_thread, ppsz_thread_description);
    }
    if ppsz_thread_description.is_null() || h_thread.is_null() {
        return -2147024809i32; // E_INVALIDARG
    }
    type LocalAllocFn = unsafe extern "system" fn(u32, usize) -> *mut u16;
    if let Some(lalloc) = resolver_kernel32_fn::<LocalAllocFn>(b"LocalAlloc\0") {
        let buf = lalloc(0x0040, core::mem::size_of::<u16>()); // LPTR (LMEM_FIXED | LMEM_ZEROINIT)
        if !buf.is_null() {
            *ppsz_thread_description = buf;
            return 0;
        }
    }
    *ppsz_thread_description = core::ptr::null_mut();
    -2147024882i32 // E_OUTOFMEMORY
}

#[no_mangle]
pub unsafe extern "system" fn GetDpiForWindow(hwnd: *mut c_void) -> u32 {
    type NativeFn = unsafe extern "system" fn(*mut c_void) -> u32;
    if let Some(func) = resolver_modulo_fn::<NativeFn>(USER32_W.as_ptr(), b"GetDpiForWindow\0") {
        return func(hwnd);
    }
    if !shims_activos_para_proceso() {
        return 96;
    }
    leer_dpi_escritorio_gdi()
}

#[no_mangle]
pub unsafe extern "system" fn GetDpiForSystem() -> u32 {
    type NativeFn = unsafe extern "system" fn() -> u32;
    if let Some(func) = resolver_modulo_fn::<NativeFn>(USER32_W.as_ptr(), b"GetDpiForSystem\0") {
        return func();
    }
    if !shims_activos_para_proceso() {
        return 96;
    }
    leer_dpi_escritorio_gdi()
}

#[no_mangle]
pub unsafe extern "system" fn DiscardVirtualMemory(
    virtual_address: *mut c_void,
    size: usize,
) -> u32 {
    if virtual_address.is_null() {
        return 87; // ERROR_INVALID_PARAMETER
    }
    type NativeFn = unsafe extern "system" fn(*mut c_void, usize) -> u32;
    if let Some(func) = resolver_kernel32_fn::<NativeFn>(b"DiscardVirtualMemory\0") {
        return func(virtual_address, size);
    }
    if size == 0 || !shims_activos_para_proceso() {
        return 0;
    }
    type VirtualAllocFn = unsafe extern "system" fn(*mut c_void, usize, u32, u32) -> *mut c_void;
    const MEM_RESET_FLAG: u32 = 0x0008_0000;
    const PAGE_NOACCESS_FLAG: u32 = 0x01;
    if let Some(valloc) = resolver_kernel32_fn::<VirtualAllocFn>(b"VirtualAlloc\0") {
        let _ = valloc(virtual_address, size, MEM_RESET_FLAG, PAGE_NOACCESS_FLAG);
    }
    0
}

#[no_mangle]
pub unsafe extern "system" fn PathCchCombine(
    psz_path_out: *mut u16,
    cch_path_out: usize,
    psz_path_in: *const u16,
    psz_more: *const u16,
) -> i32 {
    const E_INVALIDARG_HR: i32 = -2147024809i32; // 0x80070057
    const INSUFFICIENT_BUF_HR: i32 = -2147024774i32; // 0x8007007A

    type NativeFn = unsafe extern "system" fn(*mut u16, usize, *const u16, *const u16) -> i32;
    if let Some(func) = resolver_modulo_fn::<NativeFn>(PATH_APISET_W.as_ptr(), b"PathCchCombine\0")
        .or_else(|| resolver_modulo_fn::<NativeFn>(KERNELBASE_W.as_ptr(), b"PathCchCombine\0"))
    {
        return func(psz_path_out, cch_path_out, psz_path_in, psz_more);
    }

    if psz_path_out.is_null() || cch_path_out == 0 || cch_path_out > 32768 {
        return E_INVALIDARG_HR;
    }

    let base_in = utf16_ptr_to_string(psz_path_in).replace('/', "\\");
    let more_in = utf16_ptr_to_string(psz_more).replace('/', "\\");

    let combinado = if more_in.is_empty() {
        base_in
    } else if more_in.starts_with("\\\\")
        || (more_in.len() >= 2 && more_in.as_bytes()[1] == b':')
    {
        more_in
    } else if base_in.is_empty() {
        more_in
    } else if more_in.starts_with('\\') {
        if let Some(idx) = base_in.find(':') {
            format!("{}{}", &base_in[..=idx], more_in)
        } else {
            more_in
        }
    } else {
        format!("{}\\{}", base_in.trim_end_matches('\\'), more_in)
    };

    let es_unc = combinado.starts_with("\\\\");
    let mut prefijo = String::new();
    let mut resto = combinado.as_str();
    if !es_unc && resto.len() >= 2 && resto.as_bytes()[1] == b':' {
        prefijo = resto[..2].to_string();
        resto = &resto[2..];
        if resto.starts_with('\\') {
            prefijo.push('\\');
        }
    }

    let mut segmentos: Vec<&str> = Vec::new();
    for seg in resto.split('\\') {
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
        format!("\\\\{}", segmentos.join("\\"))
    } else if prefijo.is_empty() {
        segmentos.join("\\")
    } else if prefijo.ends_with('\\') {
        format!("{prefijo}{}", segmentos.join("\\"))
    } else {
        format!("{prefijo}\\{}", segmentos.join("\\"))
    };

    let utf16: Vec<u16> = resultado.encode_utf16().collect();
    if utf16.len() + 1 > cch_path_out {
        *psz_path_out = 0;
        return INSUFFICIENT_BUF_HR;
    }

    core::ptr::copy_nonoverlapping(utf16.as_ptr(), psz_path_out, utf16.len());
    *psz_path_out.add(utf16.len()) = 0;
    0 // S_OK
}

export type WindowsSysFeature =
  | 'Win32_Foundation'
  | 'Win32_Graphics_Gdi'
  | 'Win32_Devices_DeviceAndDriverInstallation'
  | 'Win32_Security'
  | 'Win32_Storage_FileSystem'
  | 'Win32_System_LibraryLoader'
  | 'Win32_System_Threading'
  | 'Win32_System_SystemInformation'
  | 'Win32_System_Diagnostics_ToolHelp'
  | 'Win32_System_Performance'
  | 'Win32_System_Memory'
  | 'Win32_System_Registry'
  | 'Win32_System_Com'
  | 'Win32_System_Ole'
  | 'Win32_UI_Controls'
  | 'Win32_UI_Shell'
  | 'Win32_UI_WindowsAndMessaging';

export type ShimCategory =
  | 'Sincronización'
  | 'Tiempo'
  | 'Hilos'
  | 'Cargador DLL'
  | 'Sistema'
  | 'Seguridad';

export interface Win32ShimSpec {
  id: string;
  exportName: string;
  sourceDll: string;
  apiSet: string;
  introducedIn: string;
  category: ShimCategory;
  requiredFeatures: WindowsSysFeature[];
  signature: string;
  strategy: string;
  description: string;
  defaultEnabled: boolean;
  forwardFallback: boolean;
  rustImpl: string;
}

export const INITIAL_RAW_CARGO_TOML = `[package]name = "win7_bridge"version = "0.1.0"edition = "2021"[lib]crate-type = ["cdylib"][dependencies]windows-sys = { version = "0.59", features = [    "Win32_Foundation",    "Win32_System_LibraryLoader",    "Win32_System_Threading",    "Win32_System_SystemInformation",] }`;

export const MINIMAL_2_FEATURE_CARGO_TOML = `[package]
name = "win7_bridge"
version = "0.1.0"
edition = "2021"

[lib]
crate-type = ["cdylib"]

[dependencies]
windows-sys = { version = "0.59", features = [
    "Win32_Foundation",
    "Win32_System_LibraryLoader",
] }`;

export const THREE_FEATURE_CARGO_TOML = `[package]
name = "win7_bridge"
version = "0.1.0"
edition = "2021"

[lib]
crate-type = ["cdylib"]

[[bin]]
name = "win7_bridge_ctl"
path = "src/bin/win7_bridge_ctl.rs"

[dependencies]
windows-sys = { version = "0.59", features = [
    "Win32_Foundation",
    "Win32_System_LibraryLoader",
    "Win32_System_Registry",
] }`;

export const DLL_5_FEATURE_CARGO_TOML = `[package]
name = "win7_bridge"
version = "0.1.0"
edition = "2021"

[lib]
crate-type = ["cdylib"]

[dependencies]
windows-sys = { version = "0.59", features = [
    "Win32_Foundation",
    "Win32_System_LibraryLoader",
    "Win32_System_SystemInformation",
    "Win32_System_Performance",
    "Win32_System_Threading",
] }

[profile.release]
opt-level = "z"
lto = true
codegen-units = 1
panic = "abort"
strip = true`;

export const DEFAULT_BLOCKED_PROCESSES: string[] = [
  'explorer.exe',
  'winlogon.exe',
  'csrss.exe',
  'services.exe',
  'lsass.exe',
  'smss.exe',
  'svchost.exe',
  'dwm.exe',
];

export const DEFAULT_BYPASS_FLAG_PATH = String.raw`C:\ProgramData\Win7Bridge\disable.flag`;
export const DEFAULT_REGISTRY_BACKUP_PATH = String.raw`C:\ProgramData\Win7Bridge\registry_backup.txt`;
export const DEFAULT_DLL_INSTALL_PATH = String.raw`C:\ProgramData\Win7Bridge\win7_bridge.dll`;
export const DEFAULT_VIRTUAL_VIEW_ROOT = String.raw`C:\Program Files\Win7Bridge\vista_virtual`;
export const DEFAULT_SANDBOX_ROOT = String.raw`C:\Program Files\Win7Bridge\caja`;

export const INITIAL_USER_LIB_RS = `// ============================================================================
// Win7 Bridge v0.1.0 — María Mutante Estudio — Director: Rubén Correa
// ============================================================================
use std::ffi::{c_void, OsString};
use std::os::windows::ffi::OsStringExt;
use std::path::Path;
use windows_sys::Win32::Foundation::{FILETIME, MAX_PATH};
use windows_sys::Win32::System::LibraryLoader::GetModuleFileNameW;
use windows_sys::Win32::System::SystemInformation::GetSystemTimeAsFileTime;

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

const BYPASS_FLAG_PATH: &str = r"C:\\ProgramData\\Win7Bridge\\disable.flag";

fn obtener_ruta_proceso_actual() -> Option<String> {
    unsafe {
        let mut buf = vec![0u16; MAX_PATH as usize];
        let mut len = GetModuleFileNameW(std::ptr::null_mut(), buf.as_mut_ptr(), buf.len() as u32) as usize;

        // Si la ruta supera MAX_PATH, ampliamos el buffer una vez
        if len >= buf.len() {
            buf = vec![0u16; 32768];
            len = GetModuleFileNameW(std::ptr::null_mut(), buf.as_mut_ptr(), buf.len() as u32) as usize;
        }

        if len == 0 {
            return None;
        }

        Some(OsString::from_wide(&buf[..len]).to_string_lossy().to_lowercase())
    }
}

pub fn debe_activar_compatibilidad() -> bool {
    // 1. Interruptor de emergencia en disco
    if Path::new(BYPASS_FLAG_PATH).exists() {
        return false;
    }

    // 2. Obtener ruta del ejecutable actual
    let Some(ruta) = obtener_ruta_proceso_actual() else {
        return false;
    };

    // 3. Excluir binarios base de Windows para proteger la estabilidad del sistema
    if ruta.starts_with(r"c:\\windows\\") {
        return false;
    }

    // 4. Excluir nombres de procesos críticos aunque estén en otra ruta
    if let Some(nombre_archivo) = Path::new(&ruta).file_name().and_then(|n| n.to_str()) {
        if PROCESOS_BLOQUEADOS.contains(&nombre_archivo) {
            return false;
        }
    }

    true
}

#[no_mangle]
pub extern "system" fn GetSystemTimePreciseAsFileTime(lp_system_time_as_file_time: *mut FILETIME) {
    // Implementación base: redirigir a la función disponible en Win7
    // (Luego se refina sumando el delta de QueryPerformanceCounter)
    unsafe {
        GetSystemTimeAsFileTime(lp_system_time_as_file_time);
    }
}

#[no_mangle]
pub extern "system" fn DllMain(
    _hinst_dll: *mut c_void,
    fdw_reason: u32,
    _lpv_reserved: *mut c_void,
) -> i32 {
    if fdw_reason == 1 {
        // DLL_PROCESS_ATTACH: Aquí inicializarás tus hooks de ntdll
        if debe_activar_compatibilidad() {
            // Inicializar hooks de ntdll / spoofing de Windows 10
        }
    }
    1
}`;

export const FEATURE_CATALOG: {
  id: WindowsSysFeature;
  modulePath: string;
  purpose: string;
  inInitialManifest: boolean;
}[] = [
  {
    id: 'Win32_Foundation',
    modulePath: 'windows_sys::Win32::Foundation',
    purpose: 'Tipos Win32 base (BOOL, HANDLE, HMODULE, FILETIME, GetLastError, SetLastError)',
    inInitialManifest: true,
  },
  {
    id: 'Win32_Graphics_Gdi',
    modulePath: 'windows_sys::Win32::Graphics::Gdi',
    purpose: 'Registro dinámico de fuentes TrueType de símbolos y emojis en sesión (AddFontResourceW)',
    inInitialManifest: false,
  },
  {
    id: 'Win32_System_LibraryLoader',
    modulePath: 'windows_sys::Win32::System::LibraryLoader',
    purpose: 'Sondeo dinámico del sistema (GetModuleHandleW, GetProcAddress, DisableThreadLibraryCalls)',
    inInitialManifest: true,
  },
  {
    id: 'Win32_System_Threading',
    modulePath: 'windows_sys::Win32::System::Threading',
    purpose: 'Secciones críticas, variables de condición y primitivas de hilos para emular futex',
    inInitialManifest: true,
  },
  {
    id: 'Win32_System_SystemInformation',
    modulePath: 'windows_sys::Win32::System::SystemInformation',
    purpose: 'Reloj FileTime alternativo, GetTickCount64 y consultas nativas del sistema',
    inInitialManifest: true,
  },
  {
    id: 'Win32_System_Performance',
    modulePath: 'windows_sys::Win32::System::Performance',
    purpose: 'Contadores QPC de alta resolución para calibrar tiempo sub-microsegundo',
    inInitialManifest: false,
  },
  {
    id: 'Win32_System_Memory',
    modulePath: 'windows_sys::Win32::System::Memory',
    purpose: 'Protección de páginas VirtualProtect para parches inline/IAT y memoria moderna',
    inInitialManifest: false,
  },
  {
    id: 'Win32_System_Registry',
    modulePath: 'windows_sys::Win32::System::Registry',
    purpose: 'Instalador global en HKLM (AppInit_DLLs y LoadAppInit_DLLs) con respaldo y restauración',
    inInitialManifest: false,
  },
  {
    id: 'Win32_System_Com',
    modulePath: 'windows_sys::Win32::System::Com',
    purpose: 'Estructuras COM/OLE (FORMATETC, STGMEDIUM) para win7_prop_shell.dll',
    inInitialManifest: false,
  },
  {
    id: 'Win32_System_Ole',
    modulePath: 'windows_sys::Win32::System::Ole',
    purpose: 'Liberación de almacenamiento COM (ReleaseStgMedium) en extensión Shell',
    inInitialManifest: false,
  },
  {
    id: 'Win32_UI_Controls',
    modulePath: 'windows_sys::Win32::UI::Controls',
    purpose: 'Páginas de propiedades (PROPSHEETPAGEW, CreatePropertySheetPageW) para .exe',
    inInitialManifest: false,
  },
  {
    id: 'Win32_UI_Shell',
    modulePath: 'windows_sys::Win32::UI::Shell',
    purpose: 'DragQueryFileW y ShellExecuteW para la pestaña Win7 Bridge en el Explorador',
    inInitialManifest: false,
  },
  {
    id: 'Win32_UI_WindowsAndMessaging',
    modulePath: 'windows_sys::Win32::UI::WindowsAndMessaging',
    purpose: 'Controles Win32 y plantilla de diálogo (CreateWindowExW, DLGTEMPLATE)',
    inInitialManifest: false,
  },
  {
    id: 'Win32_Security',
    modulePath: 'windows_sys::Win32::Security',
    purpose: 'Verificación de privilegios de Administrador (AllocateAndInitializeSid, CheckTokenMembership)',
    inInitialManifest: false,
  },
  {
    id: 'Win32_Storage_FileSystem',
    modulePath: 'windows_sys::Win32::Storage::FileSystem',
    purpose: 'Lectura y ajuste controlado de atributos ocultos/sistema (GetFileAttributesW, SetFileAttributesW, GetDiskFreeSpaceExW)',
    inInitialManifest: false,
  },
  {
    id: 'Win32_Devices_DeviceAndDriverInstallation',
    modulePath: 'windows_sys::Win32::Devices::DeviceAndDriverInstallation',
    purpose: 'Consulta PnP de hardware y controladores (SetupDiGetClassDevsW, CM_Get_DevNode_Status)',
    inInitialManifest: false,
  },
  {
    id: 'Win32_System_Diagnostics_ToolHelp',
    modulePath: 'windows_sys::Win32::System::Diagnostics::ToolHelp',
    purpose: 'Instantánea de procesos activos (CreateToolhelp32Snapshot, Process32FirstW, Process32NextW)',
    inInitialManifest: false,
  },
];

export const WIN7_SHIM_CATALOG: Win32ShimSpec[] = [
  {
    id: 'wait_on_address',
    exportName: 'WaitOnAddress',
    sourceDll: 'api-ms-win-core-synch-l1-2-0.dll',
    apiSet: 'Synchronization',
    introducedIn: 'Windows 8',
    category: 'Sincronización',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_Threading', 'Win32_System_LibraryLoader'],
    signature:
      'BOOL WaitOnAddress(volatile VOID *Address, PVOID CompareAddress, SIZE_T AddressSize, DWORD dwMilliseconds)',
    strategy: 'Reenvío dinámico si existe o tabla futex con variables de condición',
    description:
      'Requerido por Python, Java, Rust std::sync, C++20 y Chromium. Emula esperas futex por dirección en Windows 7 usando CONDITION_VARIABLE y CRITICAL_SECTION.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `#[no_mangle]
pub unsafe extern "system" fn WaitOnAddress(
    address: *const core::ffi::c_void,
    compare_address: *const core::ffi::c_void,
    address_size: usize,
    dw_milliseconds: u32,
) -> BOOL {
    if address.is_null() || compare_address.is_null() {
        SetLastError(87); // ERROR_INVALID_PARAMETER
        return FALSE;
    }

    // Forward to native Win8+ implementation when present on host
    type NativeFn = unsafe extern "system" fn(
        *const core::ffi::c_void,
        *const core::ffi::c_void,
        usize,
        u32,
    ) -> BOOL;
    if let Some(func) = resolve_synch_fn::<NativeFn>(b"WaitOnAddress\\0") {
        return func(address, compare_address, address_size, dw_milliseconds);
    }

    if !matches!(address_size, 1 | 2 | 4 | 8) {
        SetLastError(87);
        return FALSE;
    }

    let bucket = futex_bucket(address);
    EnterCriticalSection(&raw mut bucket.lock);
    let matches = core::slice::from_raw_parts(address as *const u8, address_size)
        == core::slice::from_raw_parts(compare_address as *const u8, address_size);

    let ok = if matches {
        SleepConditionVariableCS(&raw mut bucket.cond, &raw mut bucket.lock, dw_milliseconds)
    } else {
        TRUE
    };
    LeaveCriticalSection(&raw mut bucket.lock);
    ok
}`,
  },
  {
    id: 'wake_by_address_single',
    exportName: 'WakeByAddressSingle',
    sourceDll: 'api-ms-win-core-synch-l1-2-0.dll',
    apiSet: 'Synchronization',
    introducedIn: 'Windows 8',
    category: 'Sincronización',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_Threading', 'Win32_System_LibraryLoader'],
    signature: 'void WakeByAddressSingle(PVOID Address)',
    strategy: 'Reenvío dinámico o WakeConditionVariable en la cubeta correspondiente',
    description:
      'Despierta un único hilo bloqueado en WaitOnAddress sobre la cubeta de memoria indicada.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `#[no_mangle]
pub unsafe extern "system" fn WakeByAddressSingle(address: *const core::ffi::c_void) {
    if address.is_null() {
        return;
    }
    type NativeFn = unsafe extern "system" fn(*const core::ffi::c_void);
    if let Some(func) = resolve_synch_fn::<NativeFn>(b"WakeByAddressSingle\\0") {
        func(address);
        return;
    }
    let bucket = futex_bucket(address);
    EnterCriticalSection(&raw mut bucket.lock);
    WakeConditionVariable(&raw mut bucket.cond);
    LeaveCriticalSection(&raw mut bucket.lock);
}`,
  },
  {
    id: 'wake_by_address_all',
    exportName: 'WakeByAddressAll',
    sourceDll: 'api-ms-win-core-synch-l1-2-0.dll',
    apiSet: 'Synchronization',
    introducedIn: 'Windows 8',
    category: 'Sincronización',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_Threading', 'Win32_System_LibraryLoader'],
    signature: 'void WakeByAddressAll(PVOID Address)',
    strategy: 'Reenvío dinámico o WakeAllConditionVariable en la cubeta correspondiente',
    description:
      'Despierta a todos los hilos en espera sobre una cubeta futex compartida en Windows 7.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `#[no_mangle]
pub unsafe extern "system" fn WakeByAddressAll(address: *const core::ffi::c_void) {
    if address.is_null() {
        return;
    }
    type NativeFn = unsafe extern "system" fn(*const core::ffi::c_void);
    if let Some(func) = resolve_synch_fn::<NativeFn>(b"WakeByAddressAll\\0") {
        func(address);
        return;
    }
    let bucket = futex_bucket(address);
    EnterCriticalSection(&raw mut bucket.lock);
    WakeAllConditionVariable(&raw mut bucket.cond);
    LeaveCriticalSection(&raw mut bucket.lock);
}`,
  },
  {
    id: 'get_system_time_precise',
    exportName: 'GetSystemTimePreciseAsFileTime',
    sourceDll: 'kernel32.dll',
    apiSet: 'api-ms-win-core-sysinfo-l1-2-1.dll',
    introducedIn: 'Windows 8',
    category: 'Tiempo',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_SystemInformation', 'Win32_System_LibraryLoader'],
    signature: 'void GetSystemTimePreciseAsFileTime(LPFILETIME lpSystemTimeAsFileTime)',
    strategy: 'Sondeo del sistema con respaldo en GetSystemTimeAsFileTime + QPC',
    description:
      'Evita errores de punto de entrada en Python, Java, .NET, Go, Node.js y Rust sobre Windows 7 SP1.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `#[no_mangle]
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
    GetSystemTimeAsFileTime(lp_system_time_as_file_time);
}`,
  },
  {
    id: 'set_thread_description',
    exportName: 'SetThreadDescription',
    sourceDll: 'kernel32.dll',
    apiSet: 'api-ms-win-core-processthreads-l1-1-3.dll',
    introducedIn: 'Windows 10 1607',
    category: 'Hilos',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature: 'HRESULT SetThreadDescription(HANDLE hThread, PCWSTR lpThreadDescription)',
    strategy: 'Sondeo en kernel32.dll con retorno S_OK seguro si no existe',
    description:
      'Usado por navegadores Chromium, depuradores, Rust y motores modernos para nombrar hilos sin fallos de carga en Windows 7.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `#[no_mangle]
pub unsafe extern "system" fn SetThreadDescription(
    h_thread: HANDLE,
    lp_thread_description: *const u16,
) -> i32 {
    type NativeFn = unsafe extern "system" fn(HANDLE, *const u16) -> i32;
    if let Some(func) = resolve_kernel32_fn::<NativeFn>(b"SetThreadDescription\\0") {
        return func(h_thread, lp_thread_description);
    }
    // S_OK (0) avoids breaking callers that treat non-zero HRESULT as fatal
    0
}`,
  },
  {
    id: 'get_thread_description',
    exportName: 'GetThreadDescription',
    sourceDll: 'kernel32.dll',
    apiSet: 'api-ms-win-core-processthreads-l1-1-3.dll',
    introducedIn: 'Windows 10 1607',
    category: 'Hilos',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature: 'HRESULT GetThreadDescription(HANDLE hThread, PWSTR *ppszThreadDescription)',
    strategy: 'Sondeo del sistema con E_NOTIMPL y limpieza segura del puntero de salida',
    description:
      'Limpia el puntero de salida y devuelve E_NOTIMPL (0x80004001) en Windows 7 cuando programas o perfiladores consultan nombres de hilos.',
    defaultEnabled: false,
    forwardFallback: true,
    rustImpl: `#[no_mangle]
pub unsafe extern "system" fn GetThreadDescription(
    h_thread: HANDLE,
    ppsz_thread_description: *mut *mut u16,
) -> i32 {
    type NativeFn = unsafe extern "system" fn(HANDLE, *mut *mut u16) -> i32;
    if let Some(func) = resolve_kernel32_fn::<NativeFn>(b"GetThreadDescription\\0") {
        return func(h_thread, ppsz_thread_description);
    }
    if !ppsz_thread_description.is_null() {
        *ppsz_thread_description = core::ptr::null_mut();
    }
    -2147467263i32 // E_NOTIMPL (0x80004001)
}`,
  },
  {
    id: 'add_dll_directory',
    exportName: 'AddDllDirectory',
    sourceDll: 'kernel32.dll',
    apiSet: 'api-ms-win-core-libraryloader-l1-1-0.dll',
    introducedIn: 'Windows 8 / KB2533623',
    category: 'Cargador DLL',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature: 'DLL_DIRECTORY_COOKIE AddDllDirectory(PCWSTR NewDirectory)',
    strategy: 'Sondeo en kernel32.dll para KB2533623; devuelve ERROR_NOT_SUPPORTED si falta',
    description:
      'Resuelve la falta de KB2533623 en instalaciones Windows 7 cuando programas como Python o Steam cargan rutas de DLL adicionales.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `#[no_mangle]
pub unsafe extern "system" fn AddDllDirectory(
    new_directory: *const u16,
) -> *mut core::ffi::c_void {
    type NativeFn = unsafe extern "system" fn(*const u16) -> *mut core::ffi::c_void;
    if let Some(func) = resolve_kernel32_fn::<NativeFn>(b"AddDllDirectory\\0") {
        return func(new_directory);
    }
    SetLastError(50); // ERROR_NOT_SUPPORTED
    core::ptr::null_mut()
}`,
  },
  {
    id: 'set_default_dll_directories',
    exportName: 'SetDefaultDllDirectories',
    sourceDll: 'kernel32.dll',
    apiSet: 'api-ms-win-core-libraryloader-l1-1-0.dll',
    introducedIn: 'Windows 8 / KB2533623',
    category: 'Cargador DLL',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature: 'BOOL SetDefaultDllDirectories(DWORD DirectoryFlags)',
    strategy: 'Sondeo en kernel32.dll para KB2533623; devuelve TRUE si está ausente',
    description:
      'Permite arrancar en Windows 7 a aplicaciones que solicitan banderas LOAD_LIBRARY_SEARCH_SYSTEM32.',
    defaultEnabled: false,
    forwardFallback: true,
    rustImpl: `#[no_mangle]
pub unsafe extern "system" fn SetDefaultDllDirectories(directory_flags: u32) -> BOOL {
    type NativeFn = unsafe extern "system" fn(u32) -> BOOL;
    if let Some(func) = resolve_kernel32_fn::<NativeFn>(b"SetDefaultDllDirectories\\0") {
        return func(directory_flags);
    }
    TRUE
}`,
  },
  {
    id: 'get_process_mitigation_policy',
    exportName: 'GetProcessMitigationPolicy',
    sourceDll: 'kernel32.dll',
    apiSet: 'api-ms-win-core-processthreads-l1-1-1.dll',
    introducedIn: 'Windows 8',
    category: 'Seguridad',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature:
      'BOOL GetProcessMitigationPolicy(HANDLE hProcess, PROCESS_MITIGATION_POLICY MitigationPolicy, PVOID lpBuffer, SIZE_T dwLength)',
    strategy: 'Sondeo nativo o respuesta limpia FALSE + ERROR_NOT_SUPPORTED',
    description:
      'Utilizado por Chrome, Electron, Steam WebHelper y Edge WebView2 para consultar políticas ASLR/DEP al iniciar.',
    defaultEnabled: false,
    forwardFallback: true,
    rustImpl: `#[no_mangle]
pub unsafe extern "system" fn GetProcessMitigationPolicy(
    h_process: HANDLE,
    mitigation_policy: i32,
    lp_buffer: *mut core::ffi::c_void,
    dw_length: usize,
) -> BOOL {
    type NativeFn = unsafe extern "system" fn(HANDLE, i32, *mut core::ffi::c_void, usize) -> BOOL;
    if let Some(func) = resolve_kernel32_fn::<NativeFn>(b"GetProcessMitigationPolicy\\0") {
        return func(h_process, mitigation_policy, lp_buffer, dw_length);
    }
    SetLastError(50); // ERROR_NOT_SUPPORTED
    FALSE
}`,
  },
  {
    id: 'get_system_cpu_set_information',
    exportName: 'GetSystemCpuSetInformation',
    sourceDll: 'kernel32.dll',
    apiSet: 'api-ms-win-core-sysinfo-l1-2-3.dll',
    introducedIn: 'Windows 10 1507',
    category: 'Sistema',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_SystemInformation', 'Win32_System_LibraryLoader'],
    signature:
      'BOOL GetSystemCpuSetInformation(PSYSTEM_CPU_SET_INFORMATION Information, ULONG BufferLength, PULONG ReturnedLength, HANDLE Process, ULONG Flags)',
    strategy: 'Sondeo nativo o respuesta limpia FALSE + ERROR_NOT_SUPPORTED con longitud en cero',
    description:
      'Consultado por navegadores Chromium, motores gráficos y planificadores modernos para detectar topología de núcleos.',
    defaultEnabled: false,
    forwardFallback: true,
    rustImpl: `#[no_mangle]
pub unsafe extern "system" fn GetSystemCpuSetInformation(
    information: *mut core::ffi::c_void,
    buffer_length: u32,
    returned_length: *mut u32,
    process: HANDLE,
    flags: u32,
) -> BOOL {
    type NativeFn =
        unsafe extern "system" fn(*mut core::ffi::c_void, u32, *mut u32, HANDLE, u32) -> BOOL;
    if let Some(func) = resolve_kernel32_fn::<NativeFn>(b"GetSystemCpuSetInformation\\0") {
        return func(information, buffer_length, returned_length, process, flags);
    }
    if !returned_length.is_null() {
        *returned_length = 0;
    }
    SetLastError(50); // ERROR_NOT_SUPPORTED
    FALSE
}`,
  },
  {
    id: 'rtl_get_version',
    exportName: 'RtlGetVersion',
    sourceDll: 'ntdll.dll',
    apiSet: 'ntdll.dll (version_bridge)',
    introducedIn: 'Windows 10 / 11 spoofing',
    category: 'Sistema',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature: 'NTSTATUS RtlGetVersion(PRTL_OSVERSIONINFOW lpVersionInformation)',
    strategy: 'Conector version_bridge.rs: traduce versión a Win10/11 solo si el puente está encendido',
    description:
      'Consulta ajustes por ejecutable (ReportarWin10 / ReporteFuerte) y traduce RtlGetVersion en modo usuario cuando el interruptor maestro no está en APAGADO.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `// Implementado de forma modular en src/version_bridge.rs (RtlGetVersion)
// Respeta al instante disable.flag y los ajustes HKCU\\Software\\Win7Bridge\\Apps.`,
  },
  {
    id: 'get_version_ex_w',
    exportName: 'GetVersionExW',
    sourceDll: 'kernel32.dll',
    apiSet: 'api-ms-win-core-sysinfo-l1-2-0.dll',
    introducedIn: 'Windows 10 / 11 spoofing',
    category: 'Sistema',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature: 'BOOL GetVersionExW(LPOSVERSIONINFOW lpVersionInformation)',
    strategy: 'Conector version_bridge.rs: reenvía a kernel32.dll y aplica traducción controlada',
    description:
      'Traduce la estructura OSVERSIONINFOW / OSVERSIONINFOEXW en espacio de usuario para instaladores y runtimes modernos sin alterar archivos del sistema.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `// Implementado de forma modular en src/version_bridge.rs (GetVersionExW)
// Devuelve versión nativa de Windows 7 si ReportarWin10 = 0 o disable.flag existe.`,
  },
  {
    id: 'get_dpi_for_window',
    exportName: 'GetDpiForWindow',
    sourceDll: 'user32.dll',
    apiSet: 'api-ms-win-shcore-scaling-l1-1-1.dll',
    introducedIn: 'Windows 10 1607',
    category: 'Sistema',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature: 'UINT GetDpiForWindow(HWND hwnd)',
    strategy: 'Sondeo user32.dll o consulta segura de LOGPIXELSX en GDI32 (respaldo 96 DPI)',
    description:
      'Evita fallos de carga en navegadores Chromium, Electron, Qt moderno, JavaFX y Steam al consultar el escalado DPI en Windows 7.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `// Implementado en src/api_shims.rs: sondeo en user32.dll + GetDeviceCaps(LOGPIXELSX) / 96 DPI`,
  },
  {
    id: 'get_dpi_for_system',
    exportName: 'GetDpiForSystem',
    sourceDll: 'user32.dll',
    apiSet: 'user32.dll',
    introducedIn: 'Windows 10 1607',
    category: 'Sistema',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature: 'UINT GetDpiForSystem(void)',
    strategy: 'Sondeo user32.dll o lectura segura de DPI del escritorio en Win7 (96 DPI por defecto)',
    description:
      'Proporciona la densidad DPI global del escritorio para Electron, Python GUI y aplicaciones modernas en Windows 7 SP1.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `// Implementado en src/api_shims.rs: sondeo en user32.dll + GetDC(NULL)/GetDeviceCaps o 96 DPI`,
  },
  {
    id: 'path_cch_combine',
    exportName: 'PathCchCombine',
    sourceDll: 'api-ms-win-core-path-l1-1-0.dll',
    apiSet: 'api-ms-win-core-path-l1-1-0.dll',
    introducedIn: 'Windows 8',
    category: 'Cargador DLL',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature:
      'HRESULT PathCchCombine(PWSTR pszPathOut, size_t cchPathOut, PCWSTR pszPathIn, PCWSTR pszMore)',
    strategy: 'Sondeo en KernelBase/ApiSet o combinación UTF-16 segura con normalización . y ..',
    description:
      'Usada por Node.js, Electron, Chromium y compiladores modernos para combinar rutas largas sin desbordamientos en Windows 7.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `// Implementado en src/api_shims.rs: normalización UTF-16 en modo usuario con S_OK / STRSAFE_E_INSUFFICIENT_BUFFER`,
  },
  {
    id: 'discard_virtual_memory',
    exportName: 'DiscardVirtualMemory',
    sourceDll: 'kernel32.dll',
    apiSet: 'api-ms-win-core-memory-l1-1-2.dll',
    introducedIn: 'Windows 8.1',
    category: 'Seguridad',
    requiredFeatures: ['Win32_Foundation', 'Win32_System_LibraryLoader'],
    signature: 'DWORD DiscardVirtualMemory(PVOID VirtualAddress, SIZE_T Size)',
    strategy: 'Sondeo en kernel32.dll con respaldo seguro VirtualAlloc(MEM_RESET)',
    description:
      'Permite a motores V8 (Chromium/Electron/Node.js) y JVM liberar páginas físicas descartables de forma segura en Windows 7.',
    defaultEnabled: true,
    forwardFallback: true,
    rustImpl: `// Implementado en src/api_shims.rs: sondeo nativo o VirtualAlloc(addr, size, MEM_RESET, PAGE_NOACCESS)`,
  },
];

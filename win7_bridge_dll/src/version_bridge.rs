use crate::guardia_estabilidad::{
    a_utf16_nulo, debe_activar_compatibilidad, obtener_nombre_exe_actual,
    obtener_ruta_proceso_actual, puente_encendido, registrar_evento_bridge,
    resolver_kernel32_fn, resolver_modulo_fn,
};
use core::ffi::c_void;
use core::mem::size_of;
use std::env;
use std::sync::OnceLock;
use windows_sys::Win32::Foundation::{BOOL, ERROR_SUCCESS, FALSE, TRUE};
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, KEY_READ, REG_DWORD, RegCloseKey, RegOpenKeyExW, RegQueryValueExW,
};

const APPS_BASE_SUBKEY: &str = r"Software\Win7Bridge\Apps";
const STATUS_INVALID_PARAM_NT: i32 = -1073741811; // 0xC000000D

// UTF-16 "ntdll.dll\0"
const NTDLL_W: [u16; 10] = [
    b'n' as u16, b't' as u16, b'd' as u16, b'l' as u16, b'l' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

#[derive(Debug, Clone, Copy)]
pub struct AjustesIdentidadExe {
    pub habilitado: bool,
    pub reportar_win10: bool,
    pub reporte_fuerte: bool,
    pub desactivar_hijos: bool,
    pub modo_caja: bool,
}

impl Default for AjustesIdentidadExe {
    fn default() -> Self {
        let perfil_win11 = env::var("WIN7_BRIDGE_PERFIL_VERSION")
            .map(|v| v.eq_ignore_ascii_case("win11") || v == "22631")
            .unwrap_or(false);
        let caja_env = env::var("WIN7_BRIDGE_CAJA")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false);
        Self {
            habilitado: true,
            reportar_win10: true,
            reporte_fuerte: perfil_win11,
            desactivar_hijos: false,
            modo_caja: caja_env,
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

struct RegKeyGuard(HKEY);

impl Drop for RegKeyGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                let _ = RegCloseKey(self.0);
            }
        }
    }
}

static AJUSTES_CACHEADOS: OnceLock<AjustesIdentidadExe> = OnceLock::new();

fn construir_subclave_app(ruta_exe: &str) -> String {
    let normalizada = ruta_exe
        .trim()
        .strip_prefix(r"\\?\")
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
    format!("{APPS_BASE_SUBKEY}\\{prefijo}_{hash:016x}")
}

unsafe fn leer_dword_hkcu(hkey: HKEY, nombre: &str) -> Option<u32> {
    let wname = a_utf16_nulo(nombre);
    let mut valor: u32 = 0;
    let mut tipo: u32 = 0;
    let mut tam: u32 = size_of::<u32>() as u32;

    let st = RegQueryValueExW(
        hkey,
        wname.as_ptr(),
        core::ptr::null_mut(),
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

fn cargar_ajustes_hkcu_actual() -> AjustesIdentidadExe {
    let mut base = AjustesIdentidadExe::default();
    let Some(ruta_exe) = obtener_ruta_proceso_actual() else {
        return base;
    };

    let subclave = construir_subclave_app(&ruta_exe);
    let wsub = a_utf16_nulo(&subclave);
    let mut raw_hkey: HKEY = core::ptr::null_mut();

    unsafe {
        let st = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            wsub.as_ptr(),
            0,
            KEY_READ,
            &mut raw_hkey,
        );
        if st != ERROR_SUCCESS || raw_hkey.is_null() {
            return base;
        }

        let guard = RegKeyGuard(raw_hkey);
        base.habilitado = leer_dword_hkcu(guard.0, "Habilitado").unwrap_or(1) != 0;
        base.reportar_win10 = leer_dword_hkcu(guard.0, "ReportarWin10")
            .unwrap_or(u32::from(base.reportar_win10))
            != 0;
        base.reporte_fuerte = leer_dword_hkcu(guard.0, "ReporteFuerte")
            .unwrap_or(u32::from(base.reporte_fuerte))
            != 0;
        base.desactivar_hijos = leer_dword_hkcu(guard.0, "DesactivarHijos")
            .unwrap_or(u32::from(base.desactivar_hijos))
            != 0;
        base.modo_caja = leer_dword_hkcu(guard.0, "ModoCaja")
            .unwrap_or(u32::from(base.modo_caja))
            != 0;
    }

    base
}

pub fn obtener_ajustes_identidad() -> AjustesIdentidadExe {
    *AJUSTES_CACHEADOS.get_or_init(cargar_ajustes_hkcu_actual)
}

#[inline]
fn debe_traducir_version() -> Option<AjustesIdentidadExe> {
    if !puente_encendido() || !debe_activar_compatibilidad() {
        return None;
    }
    let ajustes = obtener_ajustes_identidad();
    if ajustes.habilitado && (ajustes.reportar_win10 || ajustes.modo_caja) {
        Some(ajustes)
    } else {
        None
    }
}

#[inline]
fn build_objetivo(ajustes: AjustesIdentidadExe) -> u32 {
    if ajustes.reporte_fuerte {
        22631 // Windows 11 23H2
    } else {
        19045 // Windows 10 22H2
    }
}

pub fn resumen_identidad_activa() -> String {
    if let Some(ajustes) = debe_traducir_version() {
        if ajustes.reporte_fuerte {
            "Windows 11 Pro (10.0 Build 22631)".to_string()
        } else {
            "Windows 10 Pro (10.0 Build 19045)".to_string()
        }
    } else {
        "Windows 7 SP1 nativo (6.1 Build 7601)".to_string()
    }
}

unsafe fn aplicar_identidad_virtual(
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

    (*info).dw_major_version = 10;
    (*info).dw_minor_version = 0;
    (*info).dw_build_number = build_objetivo(ajustes);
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
        if let Some(set_env) = resolver_kernel32_fn::<SetEnvWFn>(b"SetEnvironmentVariableW\0") {
            let var = a_utf16_nulo("WIN7_BRIDGE_DESACTIVAR_HIJOS");
            let val = a_utf16_nulo("1");
            let _ = set_env(var.as_ptr(), val.as_ptr());
        }
    }

    if resolver_modulo_fn::<*const c_void>(NTDLL_W.as_ptr(), b"RtlGetVersion\0").is_none() {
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
pub unsafe extern "system" fn RtlGetVersion(
    lp_version_information: *mut OsversionInfoWBridge,
) -> i32 {
    if lp_version_information.is_null() {
        return STATUS_INVALID_PARAM_NT;
    }

    type NativeRtlFn = unsafe extern "system" fn(*mut OsversionInfoWBridge) -> i32;
    let Some(native_fn) = resolver_modulo_fn::<NativeRtlFn>(NTDLL_W.as_ptr(), b"RtlGetVersion\0")
    else {
        return STATUS_INVALID_PARAM_NT;
    };

    let status = native_fn(lp_version_information);
    if status == 0 {
        if let Some(ajustes) = debe_traducir_version() {
            aplicar_identidad_virtual(lp_version_information, ajustes);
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
    let Some(native_fn) = resolver_kernel32_fn::<NativeGetVerFn>(b"GetVersionExW\0") else {
        return FALSE;
    };

    let ok = native_fn(lp_version_information);
    if ok != FALSE {
        if let Some(ajustes) = debe_traducir_version() {
            aplicar_identidad_virtual(lp_version_information, ajustes);
        }
    }
    ok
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
        *major = 10;
        *minor = 0;
        *build = build_objetivo(ajustes);
    } else {
        *major = nat_major;
        *minor = nat_minor;
        *build = nat_build;
    }

    TRUE
}

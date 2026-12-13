// ============================================================================
// Win7 Bridge v0.1.0 — Módulo version_bridge.rs
// Estudio / Empresa: María Mutante Estudio — Director: Rubén Correa
// ============================================================================
use crate::guardia_estabilidad::{
    a_utf16_nulo, debe_activar_compatibilidad, obtener_nombre_exe_actual,
    obtener_ruta_proceso_actual, puente_encendido, registrar_evento_bridge,
    resolver_kernel32_fn, resolver_modulo_fn,
};
use core::ffi::c_void;
use core::mem::size_of;
use std::env;
use std::fs;
use std::path::PathBuf;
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

fn normalizar_clave_exe_json(ruta_exe: &str) -> String {
    let limpia = ruta_exe.trim().trim_matches('"').replace('/', "\\");
    limpia
        .strip_prefix(r"\\?\")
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
        if b == b'\\' {
            idx += 1;
            let esc = *bytes.get(idx)?;
            match esc {
                b'"' => out.push('"'),
                b'\\' => out.push('\\'),
                b'/' => out.push('/'),
                b'n' => out.push('\n'),
                b'r' => out.push('\r'),
                b't' => out.push('\t'),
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
                && !matches!(bytes[idx], b',' | b'}' | b']' | b' ' | b'\n' | b'\r' | b'\t')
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

        let parse_bool = |pos: usize| -> Option<(bool, usize)> {
            if bytes.get(pos..pos + 4) == Some(b"true") {
                Some((true, pos + 4))
            } else if bytes.get(pos..pos + 5) == Some(b"false") {
                Some((false, pos + 5))
            } else {
                None
            }
        };

        match k.as_str() {
            "activo" => {
                let (v, n) = parse_bool(i)?;
                salida.habilitado = v;
                i = n;
            }
            "simular_version" => {
                let (v, n) = parse_bool(i)?;
                salida.reportar_win10 = v;
                i = n;
            }
            "modo_caja" => {
                let (v, n) = parse_bool(i)?;
                salida.modo_caja = v;
                i = n;
            }
            "heredar_hijos" => {
                let (v, n) = parse_bool(i)?;
                salida.desactivar_hijos = !v;
                i = n;
            }
            "reporte_fuerte" => {
                let (v, n) = parse_bool(i)?;
                salida.reporte_fuerte = v;
                i = n;
            }
            _ => {
                i = saltar_val_json(bytes, i)?;
            }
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

    let mut candidatas = vec![PathBuf::from(
        r"C:\Program Files\Win7Bridge\config\perfiles.json",
    )];
    if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
        candidatas.push(
            PathBuf::from(pw64)
                .join("Win7Bridge")
                .join("config")
                .join("perfiles.json"),
        );
    }
    if let Some(pd) = env::var_os("ProgramData") {
        candidatas.push(
            PathBuf::from(pd)
                .join("Win7Bridge")
                .join("config")
                .join("perfiles.json"),
        );
    }
    candidatas.push(PathBuf::from(
        r"C:\ProgramData\Win7Bridge\config\perfiles.json",
    ));

    let texto = candidatas
        .into_iter()
        .find(|p| p.is_file())
        .and_then(|p| fs::read_to_string(p).ok())?;
    let bytes = texto.trim().as_bytes();
    let mut i = saltar_ws(bytes, 0);
    if *bytes.get(i)? != b'{' {
        return None;
    }
    i += 1;

    loop {
        i = saltar_ws(bytes, i);
        if *bytes.get(i)? == b'}' {
            break;
        }
        let (campo, nk) = leer_str_json(bytes, i)?;
        i = saltar_ws(bytes, nk);
        if *bytes.get(i)? != b':' {
            return None;
        }
        i = saltar_ws(bytes, i + 1);

        if campo == "programas" && bytes.get(i) == Some(&b'{') {
            i += 1;
            loop {
                i = saltar_ws(bytes, i);
                if *bytes.get(i)? == b'}' {
                    i += 1;
                    break;
                }
                let (clave, nck) = leer_str_json(bytes, i)?;
                i = saltar_ws(bytes, nck);
                if *bytes.get(i)? != b':' {
                    return None;
                }
                i = saltar_ws(bytes, i + 1);
                let norm = normalizar_clave_exe_json(&clave);
                if norm == clave_objetivo {
                    let (res, _) = parsear_ajustes_desde_objeto_json(bytes, i, base)?;
                    return Some(res);
                }
                i = saltar_val_json(bytes, i)?;
                i = saltar_ws(bytes, i);
                if bytes.get(i) == Some(&b',') {
                    i += 1;
                } else if bytes.get(i) == Some(&b'}') {
                    i += 1;
                    break;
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
        } else if bytes.get(i) == Some(&b'}') {
            break;
        } else {
            return None;
        }
    }

    None
}

fn cargar_ajustes_hkcu_actual() -> AjustesIdentidadExe {
    let mut base = AjustesIdentidadExe::default();
    let Some(ruta_exe) = obtener_ruta_proceso_actual() else {
        return base;
    };

    if let Some(desde_json) = cargar_ajustes_desde_perfiles_json(&ruta_exe, base) {
        return desde_json;
    }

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

// ============================================================================
// Win7 Bridge v0.1.0 — Módulo guardia_estabilidad.rs
// Estudio / Empresa: María Mutante Estudio — Director: Rubén Correa
// ============================================================================
use core::ffi::c_void;
use std::env;
use std::ffi::OsString;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::os::windows::ffi::OsStringExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicPtr, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use windows_sys::Win32::Foundation::{BOOL, FALSE, HMODULE, MAX_PATH, TRUE};
use windows_sys::Win32::System::LibraryLoader::{
    GetModuleFileNameW, GetModuleHandleW, GetProcAddress, LoadLibraryW,
};

pub const DISABLE_FLAG_PRIMARY: &str = r"C:\Program Files\Win7Bridge\disable.flag";
pub const DISABLE_FLAG_FALLBACK: &str = r"C:\ProgramData\Win7Bridge\disable.flag";
pub const BRIDGE_LOG_PRIMARY: &str = r"C:\Program Files\Win7Bridge\logs\bridge.log";

const INVALID_ATTRS: u32 = u32::MAX;

/// Procesos críticos de Windows 7 SP1 que nunca deben recibir parches.
const PROCESOS_BLOQUEADOS: &[&str] = &[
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

/// Programas protegidos con antitrampas a nivel kernel incompatibles con shims en modo usuario.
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

// UTF-16 "kernel32.dll\0"
const KERNEL32_W: [u16; 13] = [
    b'k' as u16, b'e' as u16, b'r' as u16, b'n' as u16, b'e' as u16, b'l' as u16,
    b'3' as u16, b'2' as u16, b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

static LOG_EXCLUSION_EMITIDO: AtomicBool = AtomicBool::new(false);
static MODULE_HANDLE_RAW: AtomicPtr<c_void> = AtomicPtr::new(core::ptr::null_mut());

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
        Some(
            OsString::from_wide(&buf[..len])
                .to_string_lossy()
                .replace('/', "\\"),
        )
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
    if let Some(get_attrs) = resolver_kernel32_fn::<GetAttrsFn>(b"GetFileAttributesW\0") {
        get_attrs(w.as_ptr()) != INVALID_ATTRS
    } else {
        ruta.exists()
    }
}

/// Devuelve `true` solo si no existe `disable.flag` en ninguna ruta de control.
pub fn puente_encendido() -> bool {
    unsafe {
        if archivo_existe_win32(Path::new(DISABLE_FLAG_PRIMARY))
            || archivo_existe_win32(Path::new(DISABLE_FLAG_FALLBACK))
        {
            return false;
        }
        if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
            let p = PathBuf::from(pw64).join("Win7Bridge").join("disable.flag");
            if archivo_existe_win32(&p) {
                return false;
            }
        }
        if let Some(prog_data) = env::var_os("ProgramData") {
            let p = PathBuf::from(prog_data).join("Win7Bridge").join("disable.flag");
            if archivo_existe_win32(&p) {
                return false;
            }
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
                .replace('/', "\\")
                .to_lowercase(),
        )
    }
}

pub fn obtener_nombre_exe_actual() -> String {
    obtener_ruta_proceso_actual()
        .and_then(|r| {
            Path::new(r.strip_prefix(r"\\?\").unwrap_or(&r))
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.to_string())
        })
        .unwrap_or_else(|| String::from("desconocido.exe"))
}

pub fn es_ruta_protegida_windows(ruta_normalizada: &str) -> bool {
    let limpia = ruta_normalizada
        .trim()
        .trim_matches('"')
        .replace('/', "\\")
        .to_lowercase();
    let sin_prefijo = limpia.strip_prefix(r"\\?\").unwrap_or(&limpia);
    sin_prefijo == r"c:\windows"
        || sin_prefijo.starts_with(r"c:\windows\")
        || sin_prefijo.contains(r"\windows\system32\")
        || sin_prefijo.contains(r"\windows\syswow64\")
        || sin_prefijo.contains(r"\windows\winsxs\")
}

pub fn es_archivo_nucleo_protegido(ruta: &str) -> bool {
    let lower = ruta
        .trim()
        .trim_matches('"')
        .replace('/', "\\")
        .to_lowercase();
    let nombre = Path::new(lower.strip_prefix(r"\\?\").unwrap_or(&lower))
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    matches!(
        nombre,
        "ntoskrnl.exe" | "ntkrnlpa.exe" | "hal.dll" | "winload.exe" | "winload.efi"
    ) || nombre.ends_with(".sys")
        || lower.contains(r"\windows\system32\drivers\")
}

pub fn ruta_log_bridge_candidata() -> PathBuf {
    let primaria = PathBuf::from(BRIDGE_LOG_PRIMARY);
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
        .unwrap_or_else(|| PathBuf::from(r"C:\ProgramData"))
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
        let necesita_cabecera = file.metadata().map(|m| m.len() == 0).unwrap_or(false);
        if necesita_cabecera {
            let _ = writeln!(
                file,
                "=== Win7 Bridge v0.1.0 | María Mutante Estudio — Director: Rubén Correa ==="
            );
        }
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
    let normalizada = ruta.strip_prefix(r"\\?\").unwrap_or(&ruta);

    if es_archivo_nucleo_protegido(normalizada) || es_ruta_protegida_windows(normalizada) {
        return Some("archivo del núcleo o ruta protegida de Windows");
    }

    if let Some(nombre_archivo) = Path::new(normalizada).file_name().and_then(|n| n.to_str()) {
        if PROCESOS_BLOQUEADOS.contains(&nombre_archivo) {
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

pub fn es_objetivo_seguro_para_puente(ruta_exe: &str) -> bool {
    let limpia = ruta_exe
        .trim()
        .trim_matches('"')
        .replace('/', "\\")
        .to_lowercase();
    if limpia.is_empty() {
        return false;
    }
    let normalizada = limpia.strip_prefix(r"\\?\").unwrap_or(&limpia);

    if es_archivo_nucleo_protegido(normalizada) || es_ruta_protegida_windows(normalizada) {
        return false;
    }

    if let Some(nombre_archivo) = Path::new(normalizada).file_name().and_then(|n| n.to_str()) {
        if PROCESOS_BLOQUEADOS.contains(&nombre_archivo)
            || ANTITRAMPAS_KERNEL_INCOMPATIBLES.contains(&nombre_archivo)
        {
            return false;
        }
    }

    true
}

#[no_mangle]
pub unsafe extern "system" fn Win7BridgeEstadoActivo() -> BOOL {
    if debe_activar_compatibilidad() {
        TRUE
    } else {
        FALSE
    }
}

// Re-export simbólico de *mut c_void usado por submódulos sin warnings
#[allow(dead_code)]
type _OpaquePtr = *mut c_void;

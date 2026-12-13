// ============================================================================
// Win7 Bridge v0.1.0 — Módulo app_settings.rs (win7_prop_shell)
// Estudio / Empresa: María Mutante Estudio — Director: Rubén Correa
// ============================================================================
use crate::perfiles_json::{
    buscar_perfil_en_json, eliminar_perfil_de_json, guardar_perfil_en_json,
};
use std::env;
use std::fs;
use std::path::PathBuf;
use std::ptr::null_mut;
use windows_sys::Win32::Foundation::ERROR_SUCCESS;
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_DWORD, REG_OPTION_NON_VOLATILE, REG_SZ,
    RegCloseKey, RegCreateKeyExW, RegDeleteTreeW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
};

const APPS_BASE_SUBKEY: &str = r"Software\Win7Bridge\Apps";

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
    let normalizada = ruta_exe
        .trim()
        .trim_matches('"')
        .strip_prefix(r"\\?\")
        .unwrap_or(ruta_exe.trim().trim_matches('"'))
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

fn clave_corta_archivo(ruta_exe: &str) -> String {
    let sub = clave_registro_programa(ruta_exe);
    sub.rsplit('\\').next().unwrap_or("perfil_app").to_string()
}

fn directorios_perfiles_candidatos() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    dirs.push(PathBuf::from(r"C:\Program Files\Win7Bridge\perfiles"));
    if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
        dirs.push(PathBuf::from(pw64).join("Win7Bridge").join("perfiles"));
    }
    if let Some(pd) = env::var_os("ProgramData") {
        dirs.push(PathBuf::from(pd).join("Win7Bridge").join("perfiles"));
    }
    dirs.push(PathBuf::from(r"C:\ProgramData\Win7Bridge\perfiles"));
    if let Some(local) = env::var_os("LOCALAPPDATA") {
        dirs.push(PathBuf::from(local).join("Win7Bridge").join("perfiles"));
    }
    dirs
}

fn guardar_respaldo_archivo_perfil(ruta_exe: &str, ajustes: AjustesProgramaWin7) {
    let id = clave_corta_archivo(ruta_exe);
    let contenido = format!(
        "[Win7BridgePerfil]\r\nRutaExe={}\r\nHabilitado={}\r\nReportarWin10={}\r\nReporteFuerte={}\r\nDesactivarHijos={}\r\nHeredarHijos={}\r\nModoCaja={}\r\n",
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
    let json_res = guardar_perfil_en_json(
        ruta_exe,
        ajustes.habilitado,
        ajustes.reportar_win10,
        ajustes.modo_caja,
        !ajustes.desactivar_hijos,
        ajustes.reporte_fuerte,
    );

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

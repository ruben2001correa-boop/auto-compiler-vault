// ============================================================================
// Win7 Bridge v0.1.0 — Módulo caja_aislamiento.rs
// Estudio / Empresa: María Mutante Estudio — Director: Rubén Correa
// ============================================================================
use crate::guardia_estabilidad::{
    a_utf16_nulo, debe_activar_compatibilidad, es_archivo_nucleo_protegido,
    es_objetivo_seguro_para_puente, es_ruta_protegida_windows, obtener_nombre_exe_actual,
    obtener_ruta_dll_propia, puente_encendido, registrar_evento_bridge, resolver_con_carga_fn,
    resolver_kernel32_fn,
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
use windows_sys::Win32::Foundation::{BOOL, FALSE, HANDLE, INVALID_HANDLE_VALUE, TRUE};

const CREATE_NEW_DISP: u32 = 1;
const CREATE_ALWAYS_DISP: u32 = 2;
const OPEN_EXISTING_DISP: u32 = 3;
const OPEN_ALWAYS_DISP: u32 = 4;
const TRUNCATE_EXISTING_DISP: u32 = 5;

const GENERIC_WRITE_MASK: u32 = 0x4000_0000;
const GENERIC_ALL_MASK: u32 = 0x1000_0000;
const FILE_WRITE_DATA_MASK: u32 = 0x0000_0002;
const FILE_APPEND_DATA_MASK: u32 = 0x0000_0004;

const CREATE_SUSPENDED_FLAG: u32 = 0x0000_0004;
const MEM_COMMIT_RESERVE: u32 = 0x0000_1000 | 0x0000_2000;
const MEM_RELEASE_FLAG: u32 = 0x0000_8000;
const PAGE_READWRITE_PROT: u32 = 0x04;
const TIMEOUT_INYECCION_MS: u32 = 4000;
const INVALID_ATTRS_U32: u32 = u32::MAX;
const MAX_RUTAS_LOG: usize = 24;

const CAJA_PRIMARY_ROOT: &str = r"C:\Program Files\Win7Bridge\caja";
const CAJA_GLOBAL_FLAG: &str = r"C:\Program Files\Win7Bridge\caja_instaladores.flag";

// UTF-16 "kernel32.dll\0" y "advapi32.dll\0"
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
    let limpia = ruta.trim().trim_matches('"').replace('/', "\\");
    let sin_prefijo = limpia.strip_prefix(r"\\?\").unwrap_or(&limpia);
    sin_prefijo.trim_end_matches('\\').to_lowercase()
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
    if let Some(native_attrs) = resolver_kernel32_fn::<GetAttrsFn>(b"GetFileAttributesW\0") {
        native_attrs(w.as_ptr()) != INVALID_ATTRS_U32
    } else {
        ruta.exists()
    }
}

fn verificar_o_crear_raiz_caja(nombre_proc: &str) -> PathBuf {
    let mut bases = Vec::new();
    bases.push(PathBuf::from(CAJA_PRIMARY_ROOT));
    if let Some(pw64) = env::var_os("ProgramW6432").or_else(|| env::var_os("ProgramFiles")) {
        bases.push(PathBuf::from(pw64).join("Win7Bridge").join("caja"));
    }
    if let Some(pd) = env::var_os("ProgramData") {
        bases.push(PathBuf::from(pd).join("Win7Bridge").join("caja"));
    }
    bases.push(PathBuf::from(r"C:\ProgramData\Win7Bridge\caja"));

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

    PathBuf::from(r"C:\ProgramData\Win7Bridge\caja").join(nombre_proc)
}

fn detectar_workdir_seguro(raiz_caja: &Path) -> Option<String> {
    let cur = env::current_dir().ok()?;
    let norm = normalizar_ruta_str(&cur.to_string_lossy());
    if norm.len() <= 3 || es_ruta_protegida_windows(&norm) {
        return None;
    }
    let caja_norm = normalizar_ruta_str(&raiz_caja.to_string_lossy());
    if norm.starts_with(&caja_norm) || norm.contains(r"\win7bridge") {
        return None;
    }
    // No capturar la raíz del directorio de usuario o System32/Program Files completo
    if norm == r"c:\program files"
        || norm == r"c:\program files (x86)"
        || norm == r"c:\programdata"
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
                || (flag_global && es_nombre_instalador_compatible(&exe_nombre)))
    };

    let raiz_caja = if activa {
        verificar_o_crear_raiz_caja(&exe_nombre)
    } else {
        PathBuf::from(CAJA_PRIMARY_ROOT).join(&exe_nombre)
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
            .unwrap_or_else(|_| r"c:\programdata".to_string()),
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

fn extraer_relativo_desde_prefijo<'a>(ruta_norm: &str, ruta_orig: &'a str, prefijo_norm: &str) -> Option<&'a str> {
    if prefijo_norm.is_empty() {
        return None;
    }
    if ruta_norm == prefijo_norm {
        return Some("");
    }
    let prefijo_slash = format!("{prefijo_norm}\\");
    if ruta_norm.starts_with(&prefijo_slash) && ruta_orig.len() >= prefijo_slash.len() {
        return Some(&ruta_orig[prefijo_slash.len()..]);
    }
    None
}

pub unsafe fn resolver_ruta_caja_segura(ruta_original: &str) -> Option<PathBuf> {
    if !caja_activa_para_proceso_actual() {
        return None;
    }

    let limpia = ruta_original.trim().trim_matches('"').replace('/', "\\");
    if limpia.is_empty() || tiene_segmentos_padre(&limpia) {
        return None;
    }

    let sin_prefijo = limpia.strip_prefix(r"\\?\").unwrap_or(&limpia);
    let lower = sin_prefijo.to_lowercase();

    // Nunca interceptar archivos de kernel, drivers ni carpetas protegidas de Windows o Win7Bridge
    if es_archivo_nucleo_protegido(&lower)
        || es_ruta_protegida_windows(&lower)
        || lower.contains(r"\win7bridge\logs")
        || lower.contains(r"\win7bridge\backups")
        || lower.contains(r"\win7bridge\disable.flag")
    {
        return None;
    }

    let ctx = contexto_caja();
    let caja_lower = normalizar_ruta_str(&ctx.raiz_caja.to_string_lossy());
    if !caja_lower.is_empty() && lower.starts_with(&caja_lower) {
        return None;
    }

    // 1. Prefijo explícito de pruebas de caja
    if let Some(rel) = extraer_relativo_desde_prefijo(&lower, sin_prefijo, r"c:\win7bridge_caja") {
        return Some(if rel.is_empty() {
            ctx.raiz_caja.join("Work")
        } else {
            ctx.raiz_caja.join("Work").join(rel)
        });
    }

    // 2. Temporales (%TEMP% / %TMP% / \AppData\Local\Temp)
    if let Some(rel) = extraer_relativo_desde_prefijo(&lower, sin_prefijo, &ctx.prefijo_temp)
        .or_else(|| extraer_relativo_desde_prefijo(&lower, sin_prefijo, &ctx.prefijo_tmp))
    {
        return Some(if rel.is_empty() {
            ctx.raiz_caja.join("Temp")
        } else {
            ctx.raiz_caja.join("Temp").join(rel)
        });
    }

    // 3. LocalAppData / Roaming AppData / ProgramData (excluyendo Win7Bridge)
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
    if !lower.contains(r"\win7bridge\") {
        if let Some(rel) = extraer_relativo_desde_prefijo(&lower, sin_prefijo, &ctx.prefijo_progdata) {
            return Some(if rel.is_empty() {
                ctx.raiz_caja.join("ProgramData")
            } else {
                ctx.raiz_caja.join("ProgramData").join(rel)
            });
        }
    }

    // 4. Carpeta de trabajo propia del instalador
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
        if let Some(set_env) = resolver_kernel32_fn::<SetEnvWFn>(b"SetEnvironmentVariableW\0") {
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
    if let Some(set_env) = resolver_kernel32_fn::<SetEnvWFn>(b"SetEnvironmentVariableW\0") {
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
    let Some(native_fn) = resolver_kernel32_fn::<NativeCreateFileWFn>(b"CreateFileW\0") else {
        return INVALID_HANDLE_VALUE;
    };

    let Some(_guard) = GuardReentradaCaja::entrar() else {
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
        if let Some(ruta_caja) = resolver_ruta_caja_segura(&ruta_orig) {
            let escritura = es_operacion_escritura(dw_desired_access, dw_creation_disposition);
            let existe_en_caja = archivo_existe_win32_raw(&ruta_caja);

            if escritura {
                if let Some(parent) = ruta_caja.parent() {
                    let _ = fs::create_dir_all(parent);
                }
                if !existe_en_caja
                    && matches!(dw_creation_disposition, OPEN_EXISTING_DISP | OPEN_ALWAYS_DISP)
                    && Path::new(&ruta_orig).is_file()
                {
                    let _ = fs::copy(&ruta_orig, &ruta_caja);
                }
                registrar_ruta_virtualizada_una_vez(&ruta_orig, &ruta_caja);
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
            } else if existe_en_caja {
                registrar_ruta_virtualizada_una_vez(&ruta_orig, &ruta_caja);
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
    let Some(native_fn) = resolver_kernel32_fn::<NativeGetAttrsFn>(b"GetFileAttributesW\0") else {
        return INVALID_ATTRS_U32;
    };

    let Some(_guard) = GuardReentradaCaja::entrar() else {
        return native_fn(lp_file_name);
    };

    if let Some(ruta_orig) = leer_utf16_opcional(lp_file_name) {
        if let Some(ruta_caja) = resolver_ruta_caja_segura(&ruta_orig) {
            if archivo_existe_win32_raw(&ruta_caja) {
                let w_caja = a_utf16_nulo(&ruta_caja.to_string_lossy());
                return native_fn(w_caja.as_ptr());
            }
        }
    }

    native_fn(lp_file_name)
}

#[no_mangle]
pub unsafe extern "system" fn CreateDirectoryW(
    lp_path_name: *const u16,
    lp_security_attributes: *mut c_void,
) -> BOOL {
    type NativeCreateDirFn = unsafe extern "system" fn(*const u16, *mut c_void) -> BOOL;
    let Some(native_fn) = resolver_kernel32_fn::<NativeCreateDirFn>(b"CreateDirectoryW\0") else {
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

unsafe fn resolver_ruta_dll_inyeccion() -> Option<String> {
    if let Some(propia) = obtener_ruta_dll_propia() {
        if archivo_existe_win32_raw(Path::new(&propia)) {
            return Some(propia);
        }
    }
    let pd_fallback = r"C:\ProgramData\Win7Bridge\win7_bridge.dll";
    if archivo_existe_win32_raw(Path::new(pd_fallback)) {
        return Some(pd_fallback.to_string());
    }
    let pf_fallback = r"C:\Program Files\Win7Bridge\win7_bridge.dll";
    if archivo_existe_win32_raw(Path::new(pf_fallback)) {
        return Some(pf_fallback.to_string());
    }
    None
}

unsafe fn misma_arquitectura_proceso(h_child: HANDLE) -> bool {
    type GetCurrentProcessFn = unsafe extern "system" fn() -> HANDLE;
    type IsWow64ProcessFn = unsafe extern "system" fn(HANDLE, *mut BOOL) -> BOOL;

    let (Some(get_cur), Some(is_wow64)) = (
        resolver_kernel32_fn::<GetCurrentProcessFn>(b"GetCurrentProcess\0"),
        resolver_kernel32_fn::<IsWow64ProcessFn>(b"IsWow64Process\0"),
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
            "caja_aislamiento",
            &format!("Arquitectura distinta (x64/WOW64); omitida propagación a: {ruta_objetivo}"),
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

    let Some(get_mod) = resolver_kernel32_fn::<GetModuleHandleWFn>(b"GetModuleHandleW\0") else {
        return false;
    };
    let Some(get_proc) = resolver_kernel32_fn::<GetProcAddressFn>(b"GetProcAddress\0") else {
        return false;
    };
    let Some(valloc_ex) = resolver_kernel32_fn::<VirtualAllocExFn>(b"VirtualAllocEx\0") else {
        return false;
    };
    let Some(vfree_ex) = resolver_kernel32_fn::<VirtualFreeExFn>(b"VirtualFreeEx\0") else {
        return false;
    };
    let Some(write_mem) = resolver_kernel32_fn::<WriteProcessMemoryFn>(b"WriteProcessMemory\0")
    else {
        return false;
    };
    let Some(create_remote) =
        resolver_kernel32_fn::<CreateRemoteThreadFn>(b"CreateRemoteThread\0")
    else {
        return false;
    };
    let Some(wait_single) =
        resolver_kernel32_fn::<WaitForSingleObjectFn>(b"WaitForSingleObject\0")
    else {
        return false;
    };
    let Some(close_handle) = resolver_kernel32_fn::<CloseHandleFn>(b"CloseHandle\0") else {
        return false;
    };

    let h_k32 = get_mod(KERNEL32_W.as_ptr());
    if h_k32.is_null() {
        return false;
    }
    let load_library_w = get_proc(h_k32, b"LoadLibraryW\0".as_ptr());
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

    registrar_evento_bridge(
        "INFO",
        "caja_aislamiento",
        &format!("Caja propagada a subproceso hijo: {ruta_objetivo}"),
    );
    true
}

unsafe fn reanudar_hilo_si_corresponde(h_thread: HANDLE, flags_originales: u32) {
    if (flags_originales & CREATE_SUSPENDED_FLAG) == 0 && !h_thread.is_null() {
        type ResumeThreadFn = unsafe extern "system" fn(HANDLE) -> u32;
        if let Some(resume_fn) = resolver_kernel32_fn::<ResumeThreadFn>(b"ResumeThread\0") {
            let _ = resume_fn(h_thread);
        }
    }
}

fn evaluar_propagacion_hijo(ruta_objetivo: Option<&str>) -> Option<String> {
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
            "caja_aislamiento",
            &format!("Propagación omitida por perfil DesactivarHijos=1 para: {ruta}"),
        );
        return None;
    }
    if !es_objetivo_seguro_para_puente(ruta) {
        registrar_evento_bridge(
            "AVISO",
            "caja_aislamiento",
            &format!("Subproceso excluido de Caja por seguridad del sistema/kernel: {ruta}"),
        );
        return None;
    }
    Some(ruta.to_string())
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

    let Some(native_fn) = resolver_kernel32_fn::<NativeCreateProcessWFn>(b"CreateProcessW\0")
    else {
        return FALSE;
    };

    let Some(_guard) = GuardReentradaCaja::entrar() else {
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

    let objetivo = extraer_ruta_objetivo(
        leer_utf16_opcional(lp_application_name),
        leer_utf16_opcional(lp_command_line as *const u16),
    );
    let objetivo_seguro = evaluar_propagacion_hijo(objetivo.as_deref());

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
        b"CreateProcessAsUserW\0",
    ) else {
        return FALSE;
    };

    let Some(_guard) = GuardReentradaCaja::entrar() else {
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

    let objetivo = extraer_ruta_objetivo(
        leer_utf16_opcional(lp_application_name),
        leer_utf16_opcional(lp_command_line as *const u16),
    );
    let objetivo_seguro = evaluar_propagacion_hijo(objetivo.as_deref());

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
    let Some(_guard) = GuardReentradaCaja::entrar() else {
        return FALSE;
    };
    let objetivo = leer_utf16_opcional(ruta_objetivo);
    let Some(ruta_segura) = evaluar_propagacion_hijo(objetivo.as_deref()) else {
        reanudar_hilo_si_corresponde(h_thread, dw_creation_flags);
        return FALSE;
    };

    let inyectado = inyectar_dll_en_proceso_suspendido(h_process, &ruta_segura);
    reanudar_hilo_si_corresponde(h_thread, dw_creation_flags);
    if inyectado { TRUE } else { FALSE }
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

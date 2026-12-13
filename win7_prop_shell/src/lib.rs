// ============================================================================
// Win7 Bridge v0.1.0 (win7_prop_shell.dll)
// Estudio / Empresa: María Mutante Estudio — Director: Rubén Correa
// Extensión de hoja de propiedades en modo usuario para Windows 7 SP1
// ============================================================================
#![allow(non_snake_case, non_camel_case_types)]

pub mod app_settings;
pub mod perfiles_json;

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
const HANDLER_KEY: &str = r"exefile\shellex\PropertySheetHandlers\Win7BridgeProp";
const APPROVED_KEY: &str =
    r"SOFTWARE\Microsoft\Windows\CurrentVersion\Shell Extensions\Approved";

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

// IDs de controles de la pestaña Propiedades -> Win7 Bridge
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
const IDC_LBL_CREDITO: u16 = 112;

const PROP_CTX_NAME: &str = "Win7BridgePropCtx";
const BYPASS_FLAG_PRIMARY: &str = r"C:\Program Files\Win7Bridge\disable.flag";
const BYPASS_FLAG_FALLBACK: &str = r"C:\ProgramData\Win7Bridge\disable.flag";
const BRIDGE_LOG_PRIMARY: &str = r"C:\Program Files\Win7Bridge\logs\bridge.log";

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
    let norm = ruta.trim().trim_matches('"').replace('/', "\\").to_lowercase();
    let sin_prefijo = norm.strip_prefix(r"\\?\").unwrap_or(&norm);
    let sys_root = env::var("SystemRoot")
        .or_else(|_| env::var("WINDIR"))
        .unwrap_or_else(|_| r"C:\Windows".to_string())
        .replace('/', "\\")
        .to_lowercase();
    let sys_root = sys_root.trim_end_matches('\\');

    sin_prefijo == sys_root
        || sin_prefijo.starts_with(&format!("{sys_root}\\"))
        || sin_prefijo.starts_with(r"c:\windows\")
        || sin_prefijo.contains(r"\windows\system32\")
        || sin_prefijo.contains(r"\windows\syswow64\")
}

fn evaluar_exclusion_objetivo(ruta: &str) -> Option<&'static str> {
    let norm = ruta.trim().trim_matches('"').replace('/', "\\").to_lowercase();
    let sin_prefijo = norm.strip_prefix(r"\\?\").unwrap_or(&norm);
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
        return Some("ruta protegida de C:\\Windows\\");
    }

    None
}

fn disable_flag_activo() -> bool {
    if Path::new(BYPASS_FLAG_PRIMARY).exists() || Path::new(BYPASS_FLAG_FALLBACK).exists() {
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
    rutas.push(PathBuf::from(r"C:\ProgramData\Win7Bridge\logs\bridge.log"));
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
            let necesita_cabecera = file.metadata().map(|m| m.len() == 0).unwrap_or(false);
            if necesita_cabecera {
                let _ = writeln!(
                    file,
                    "=== Win7 Bridge v0.1.0 | María Mutante Estudio — Director: Rubén Correa ==="
                );
            }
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
    bases.push(r"C:\Program Files".to_string());
    bases.push(r"C:\Archivos de programa".to_string());
    bases.push(r"C:\Program Files (x86)".to_string());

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
    // Atom Win32: 0x0080 = Button, 0x0082 = Static
    buf.push(0xFFFF);
    buf.push(clase_atom);
    buf.extend(to_wide_null(texto));
    buf.push(0); // cbCreationData = 0
}

fn construir_plantilla_dialogo() -> Vec<u16> {
    let mut buf: Vec<u16> = Vec::with_capacity(880);
    let cdit: u16 = 13;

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
    agregar_control_dialogo(
        &mut buf,
        0x0082,
        "María Mutante Estudio • Rubén Correa",
        IDC_LBL_CREDITO,
        12,
        222,
        228,
        12,
        st_static,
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
            format!("Estado: Guardado y activo ({modo}, {hijos}) en win7_bridge.dll.")
        } else {
            format!("Estado: Pendiente de Aplicar ({modo}, {hijos}) en win7_bridge.dll.")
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
    for flag_path in [BYPASS_FLAG_PRIMARY, BYPASS_FLAG_FALLBACK] {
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

    let clsid_key = format!(r"CLSID\{CLSID_STR}");
    let inproc_key = format!(r"CLSID\{CLSID_STR}\InprocServer32");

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
        to_wide_null(&format!(r"CLSID\{CLSID_STR}")).as_ptr(),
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

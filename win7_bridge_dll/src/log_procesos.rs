// ============================================================================
// Win7 Bridge v0.1.0 — Módulo log_procesos.rs
// Estudio / Empresa: María Mutante Estudio — Director: Rubén Correa
// ============================================================================
use crate::guardia_estabilidad::{
    obtener_nombre_exe_actual, puente_encendido, resolver_modulo_fn, ruta_log_bridge_candidata,
};
use core::ffi::c_void;
use core::mem::{size_of, zeroed};
use std::ffi::OsString;
use std::fs::OpenOptions;
use std::io::Write;
use std::os::windows::ffi::OsStringExt;
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
    TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, GetCurrentProcessId};

#[repr(C)]
struct ProcessBasicInformation {
    reserved1: *mut c_void,
    peb_base_address: *mut c_void,
    reserved2: [*mut c_void; 2],
    unique_process_id: usize,
    inherited_from_unique_process_id: usize,
}

// UTF-16 "ntdll.dll\0"
const NTDLL_W: [u16; 10] = [
    b'n' as u16, b't' as u16, b'd' as u16, b'l' as u16, b'l' as u16,
    b'.' as u16, b'd' as u16, b'l' as u16, b'l' as u16, 0,
];

fn pid_padre_actual() -> u32 {
    type NtQueryInfoProcFn =
        unsafe extern "system" fn(HANDLE, u32, *mut c_void, u32, *mut u32) -> i32;

    unsafe {
        if let Some(nt_query) =
            resolver_modulo_fn::<NtQueryInfoProcFn>(NTDLL_W.as_ptr(), b"NtQueryInformationProcess\0")
        {
            let mut pbi: ProcessBasicInformation = zeroed();
            let mut ret_len: u32 = 0;
            let status = nt_query(
                GetCurrentProcess(),
                0, // ProcessBasicInformation
                &mut pbi as *mut _ as *mut c_void,
                size_of::<ProcessBasicInformation>() as u32,
                &mut ret_len,
            );
            if status >= 0 && pbi.inherited_from_unique_process_id > 0 {
                return pbi.inherited_from_unique_process_id as u32;
            }
        }
    }

    // Respaldo mediante ToolHelp si NtQueryInformationProcess no devolvió el PPID
    pid_padre_por_snapshot(unsafe { GetCurrentProcessId() })
}

fn pid_padre_por_snapshot(child_pid: u32) -> u32 {
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE || snap.is_null() {
            return 0;
        }

        let mut entry: PROCESSENTRY32W = zeroed();
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        let mut parent_pid = 0u32;

        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                if entry.th32ProcessID == child_pid {
                    parent_pid = entry.th32ParentProcessID;
                    break;
                }
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }

        CloseHandle(snap);
        parent_pid
    }
}

fn nombre_proceso_por_pid(target_pid: u32) -> String {
    if target_pid == 0 {
        return String::from("sin_padre_o_finalizado");
    }

    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE || snap.is_null() {
            return String::from("snapshot_no_disponible");
        }

        let mut entry: PROCESSENTRY32W = zeroed();
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;

        let mut encontrado = String::from("padre_finalizado_o_no_disponible");
        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                if entry.th32ProcessID == target_pid {
                    let end = entry
                        .szExeFile
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(entry.szExeFile.len());
                    encontrado = OsString::from_wide(&entry.szExeFile[..end])
                        .to_string_lossy()
                        .into_owned();
                    break;
                }
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }

        CloseHandle(snap);
        encontrado
    }
}

/// Debe invocarse únicamente desde `DLL_PROCESS_ATTACH` (nunca desde `DLL_THREAD_ATTACH`).
pub fn registrar_carga_en_log(estado: &str) {
    if !puente_encendido() {
        return;
    }

    let hijo_pid = unsafe { GetCurrentProcessId() };
    let hijo_nombre = obtener_nombre_exe_actual();
    let padre_pid = pid_padre_actual();
    let padre_nombre = nombre_proceso_por_pid(padre_pid);

    let log_file = ruta_log_bridge_candidata();
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(log_file) {
        let necesita_cabecera = file.metadata().map(|m| m.len() == 0).unwrap_or(false);
        if necesita_cabecera {
            let _ = writeln!(
                file,
                "=== Win7 Bridge v0.1.0 | María Mutante Estudio — Director: Rubén Correa ==="
            );
        }
        let _ = writeln!(
            file,
            "CARGA DLL | Hijo: {} (PID {}) <- Padre: {} (PID {}) | Estado: {}",
            hijo_nombre, hijo_pid, padre_nombre, padre_pid, estado
        );
    }
}

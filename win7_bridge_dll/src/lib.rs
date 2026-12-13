// ============================================================================
// Win7 Bridge v0.1.0 (win7_bridge.dll)
// Estudio / Empresa: María Mutante Estudio — Director: Rubén Correa
// Capa de compatibilidad en modo usuario para Windows 7 SP1 (x64 / x86)
// ============================================================================
#![allow(non_snake_case)]

pub mod api_shims;
pub mod caja_aislamiento;
pub mod guardia_estabilidad;
pub mod log_procesos;
pub mod version_bridge;

pub use api_shims::{
    DiscardVirtualMemory, GetDpiForSystem, GetDpiForWindow, GetSystemTimePreciseAsFileTime,
    GetThreadDescription, PathCchCombine, SetThreadDescription, WaitOnAddress, WakeByAddressAll,
    WakeByAddressSingle,
};
pub use caja_aislamiento::{
    CreateDirectoryW, CreateFileW, CreateProcessAsUserW, CreateProcessW, GetFileAttributesW,
    Win7BridgeEstadoCaja, Win7BridgeInyectarProcesoHijo, Win7BridgeResolverRutaCajaW,
};
pub use guardia_estabilidad::{
    debe_activar_compatibilidad, es_objetivo_seguro_para_puente, evaluar_motivo_exclusion,
    puente_encendido, Win7BridgeEstadoActivo,
};
pub use log_procesos::registrar_carga_en_log;
pub use version_bridge::{GetVersionExW, RtlGetVersion, Win7BridgeLeerPebVersion};

use windows_sys::Win32::Foundation::{BOOL, HMODULE, TRUE};
use windows_sys::Win32::System::LibraryLoader::DisableThreadLibraryCalls;

const DLL_PROCESS_ATTACH: u32 = 1;

#[no_mangle]
pub unsafe extern "system" fn DllMain(
    hinst_dll: HMODULE,
    fdw_reason: u32,
    _lpv_reserved: *mut core::ffi::c_void,
) -> BOOL {
    if fdw_reason == DLL_PROCESS_ATTACH {
        guardia_estabilidad::registrar_hmodule_actual(hinst_dll);
        DisableThreadLibraryCalls(hinst_dll);

        // 1. Verifica primero disable.flag: si existe, no activar hooks ni aislamiento.
        if !guardia_estabilidad::puente_encendido() {
            return TRUE;
        }

        // 2. Excluye procesos críticos y antitrampas kernel registrando el rechazo en bridge.log.
        if let Some(motivo) = guardia_estabilidad::evaluar_motivo_exclusion() {
            log_procesos::registrar_carga_en_log(&format!("EXCLUIDO ({motivo})"));
            return TRUE;
        }

        // 3. Activa conectores y caja de aislamiento en modo usuario y registra el estado.
        api_shims::inicializar_api_shims();
        version_bridge::inicializar_conector_version();
        caja_aislamiento::inicializar_caja_aislamiento();
        let estado = caja_aislamiento::resumen_estado_caja_proceso();
        log_procesos::registrar_carga_en_log(&estado);
    }
    TRUE
}

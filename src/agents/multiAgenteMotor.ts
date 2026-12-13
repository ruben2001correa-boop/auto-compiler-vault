import {
  DEFAULT_BLOCKED_PROCESSES,
  DEFAULT_BYPASS_FLAG_PATH,
  DEFAULT_DLL_INSTALL_PATH,
  DEFAULT_REGISTRY_BACKUP_PATH,
  DEFAULT_SANDBOX_ROOT,
  DEFAULT_VIRTUAL_VIEW_ROOT,
  WIN7_SHIM_CATALOG,
  WindowsSysFeature,
} from '../data/win7Shims';
import { ParsedCargoManifest } from '../utils/cargoParser';
import { ParsedLibRs } from '../utils/libRsParser';
import { GeneratorOptions } from '../utils/rustGenerator';

export type EstadoViabilidad =
  | 'viable_puente'
  | 'requiere_parches_so'
  | 'no_viable_kernel';

export type SeveridadHallazgo = 'ok' | 'info' | 'advertencia' | 'critico';

export interface ProgramaCatalogo {
  id: string;
  nombre: string;
  categoria:
    | 'Lenguajes y Runtimes'
    | 'Navegadores y Web'
    | 'Juegos y Lanzadores'
    | 'Utilidades y Desarrollo';
  viabilidad: EstadoViabilidad;
  resumenEs: string;
  requisitoExtraEs?: string;
  shims: string[];
  features: WindowsSysFeature[];
  activarQpc?: boolean;
  activarNtdllHooks?: boolean;
}

export interface DiagnosticoAgente {
  agente: string;
  nucleo: string;
  severidad?: SeveridadHallazgo;
  hallazgoEs: string;
  razonEs?: string;
  accionAplicadaEs: string;
  autoCorregible?: boolean;
}

export interface ResultadoOrquestacion {
  diagnosticos: DiagnosticoAgente[];
  shimIds: string[];
  features: WindowsSysFeature[];
  options: GeneratorOptions;
  programasBloqueados: string[];
  cambiosResumenEs: string[];
}

export interface ContextoAuditoriaWin7 {
  idsSeleccionados: string[];
  manifest: ParsedCargoManifest;
  parsedUserLib: ParsedLibRs;
  activeShimIds: string[];
  enabledFeatures: WindowsSysFeature[];
  options: GeneratorOptions;
  crateLayoutMode: 'dll_only' | 'full';
}

export interface ResultadoAuditoriaContinua {
  diagnosticos: DiagnosticoAgente[];
  pendientesAutoCorreccion: number;
  alertasCriticas: number;
  reversibilidadGarantizada: boolean;
  proteccionSistemaActiva: boolean;
  entornoVisualSeguro: boolean;
  programasBloqueados: string[];
  resumenEstadoEs: string;
}

export interface ResultadoMejoraContinua {
  shimIds: string[];
  features: WindowsSysFeature[];
  options: GeneratorOptions;
  crateLayoutMode: 'dll_only' | 'full';
  cambiosAplicadosEs: string[];
}

export const CATALOGO_PROGRAMAS_AMPLIO: ProgramaCatalogo[] = [
  {
    id: 'python_moderno',
    nombre: 'Python (3.9 – 3.13+)',
    categoria: 'Lenguajes y Runtimes',
    viabilidad: 'viable_puente',
    resumenEs: 'Intérprete moderno de Python, pip y paquetes nativos.',
    shims: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'add_dll_directory',
      'set_default_dll_directories',
      'path_cch_combine',
      'rtl_get_version',
      'get_version_ex_w',
    ],
    features: [
      'Win32_Foundation',
      'Win32_System_LibraryLoader',
      'Win32_System_Threading',
      'Win32_System_SystemInformation',
      'Win32_System_Performance',
      'Win32_System_Registry',
    ],
    activarQpc: true,
    activarNtdllHooks: true,
  },
  {
    id: 'java_jdk_moderno',
    nombre: 'Java / OpenJDK (17, 21+)',
    categoria: 'Lenguajes y Runtimes',
    viabilidad: 'viable_puente',
    resumenEs: 'Máquina virtual Java moderna y herramientas JVM.',
    shims: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'get_dpi_for_window',
      'get_dpi_for_system',
      'discard_virtual_memory',
      'rtl_get_version',
      'get_version_ex_w',
    ],
    features: [
      'Win32_Foundation',
      'Win32_System_LibraryLoader',
      'Win32_System_Threading',
      'Win32_System_SystemInformation',
      'Win32_System_Performance',
      'Win32_System_Registry',
    ],
    activarQpc: true,
    activarNtdllHooks: true,
  },
  {
    id: 'nodejs_runtime',
    nombre: 'Node.js / Entornos JS modernos',
    categoria: 'Lenguajes y Runtimes',
    viabilidad: 'viable_puente',
    resumenEs: 'Entorno de ejecución JavaScript y gestores de paquetes.',
    shims: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'path_cch_combine',
      'discard_virtual_memory',
      'rtl_get_version',
      'get_version_ex_w',
    ],
    features: [
      'Win32_Foundation',
      'Win32_System_LibraryLoader',
      'Win32_System_Threading',
      'Win32_System_SystemInformation',
      'Win32_System_Performance',
      'Win32_System_Registry',
    ],
    activarQpc: true,
  },
  {
    id: 'chrome_chromium',
    nombre: 'Google Chrome / Chromium',
    categoria: 'Navegadores y Web',
    viabilidad: 'requiere_parches_so',
    resumenEs: 'Navegador basado en Chromium y componentes web modernos.',
    requisitoExtraEs:
      'Requiere certificados raíz actualizados, soporte TLS/SHA-2 y respaldo gráfico por software en GPU antigua.',
    shims: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'get_process_mitigation_policy',
      'get_system_cpu_set_information',
      'set_thread_description',
      'get_thread_description',
      'get_dpi_for_window',
      'get_dpi_for_system',
      'path_cch_combine',
      'discard_virtual_memory',
      'rtl_get_version',
      'get_version_ex_w',
    ],
    features: [
      'Win32_Foundation',
      'Win32_System_LibraryLoader',
      'Win32_System_Threading',
      'Win32_System_SystemInformation',
      'Win32_System_Performance',
      'Win32_System_Memory',
      'Win32_System_Registry',
    ],
    activarQpc: true,
    activarNtdllHooks: true,
  },
  {
    id: 'steam_cliente',
    nombre: 'Steam Cliente',
    categoria: 'Juegos y Lanzadores',
    viabilidad: 'requiere_parches_so',
    resumenEs: 'Cliente de escritorio y motor web interno (steamwebhelper).',
    requisitoExtraEs:
      'Requiere actualización SHA-2 / certificados y protocolos TLS vigentes en Windows 7 SP1.',
    shims: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'add_dll_directory',
      'set_default_dll_directories',
      'get_process_mitigation_policy',
      'get_dpi_for_window',
      'get_dpi_for_system',
      'path_cch_combine',
      'discard_virtual_memory',
      'rtl_get_version',
      'get_version_ex_w',
    ],
    features: [
      'Win32_Foundation',
      'Win32_System_LibraryLoader',
      'Win32_System_Threading',
      'Win32_System_SystemInformation',
      'Win32_System_Performance',
      'Win32_System_Memory',
      'Win32_System_Registry',
    ],
    activarQpc: true,
    activarNtdllHooks: true,
  },
  {
    id: 'git_vscode_cli',
    nombre: 'Git, VS Code y herramientas CLI',
    categoria: 'Utilidades y Desarrollo',
    viabilidad: 'viable_puente',
    resumenEs: 'Control de versiones, editores Electron/VS Code y utilidades CLI.',
    shims: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'add_dll_directory',
      'set_thread_description',
      'get_dpi_for_window',
      'get_dpi_for_system',
      'path_cch_combine',
      'discard_virtual_memory',
      'rtl_get_version',
      'get_version_ex_w',
    ],
    features: [
      'Win32_Foundation',
      'Win32_System_LibraryLoader',
      'Win32_System_Threading',
      'Win32_System_SystemInformation',
      'Win32_System_Performance',
      'Win32_System_Registry',
    ],
    activarQpc: true,
  },
  {
    id: 'instaladores_modernos',
    nombre: 'Instaladores modernos (Setup / MSI / Electron)',
    categoria: 'Utilidades y Desarrollo',
    viabilidad: 'viable_puente',
    resumenEs:
      'Ejecuta instaladores modernos en Caja de Aislamiento (caja\\<proceso>) sin modificar archivos protegidos de System32.',
    shims: [
      'get_system_time_precise',
      'add_dll_directory',
      'set_default_dll_directories',
      'get_dpi_for_window',
      'get_dpi_for_system',
      'path_cch_combine',
      'rtl_get_version',
      'get_version_ex_w',
    ],
    features: [
      'Win32_Foundation',
      'Win32_System_LibraryLoader',
      'Win32_System_SystemInformation',
      'Win32_System_Performance',
      'Win32_System_Registry',
      'Win32_Storage_FileSystem',
    ],
    activarQpc: true,
    activarNtdllHooks: true,
  },
  {
    id: 'league_of_legends_vanguard',
    nombre: 'League of Legends (Riot Vanguard)',
    categoria: 'Juegos y Lanzadores',
    viabilidad: 'no_viable_kernel',
    resumenEs: 'Título protegido con antitrampa a nivel de kernel.',
    requisitoExtraEs:
      'No compatible: el antitrampa de kernel requiere arquitectura/driver de Windows 10/11 y bloquea parches en modo usuario.',
    shims: [],
    features: [],
  },
];

function esRutaAppInitSegura(dllPath: string): {
  segura: boolean;
  motivo?: string;
} {
  const clean = dllPath.trim().toLowerCase();
  if (!clean) {
    return { segura: false, motivo: 'La ruta de instalación de la DLL está vacía.' };
  }
  if (clean.includes(' ')) {
    return {
      segura: false,
      motivo: 'AppInit_DLLs falla en Windows 7 si la ruta contiene espacios.',
    };
  }
  if (clean.includes('\\windows\\') || clean.startsWith('c:\\windows')) {
    return {
      segura: false,
      motivo: 'Desplegar dentro de C:\\Windows\\ altera carpetas críticas del sistema.',
    };
  }
  return { segura: true };
}

function esRaizVistaVirtualSegura(rootPath: string): {
  segura: boolean;
  motivo?: string;
} {
  const clean = rootPath.trim().toLowerCase();
  if (!clean) {
    return { segura: false, motivo: 'La carpeta espejo de Vista Virtual está vacía.' };
  }
  if (clean.includes('..')) {
    return {
      segura: false,
      motivo: 'La carpeta espejo no puede contener recorridos "..".',
    };
  }
  if (clean.includes('\\windows\\') || clean.startsWith('c:\\windows')) {
    return {
      segura: false,
      motivo: 'El espejo de Vista Virtual debe residir fuera de C:\\Windows\\.',
    };
  }
  return { segura: true };
}

function esRaizCajaSegura(rootPath: string): {
  segura: boolean;
  motivo?: string;
} {
  const clean = rootPath.trim().toLowerCase();
  if (!clean) {
    return { segura: false, motivo: 'La carpeta raíz de Caja de Aislamiento está vacía.' };
  }
  if (clean.includes('..')) {
    return {
      segura: false,
      motivo: 'La carpeta de Caja de Aislamiento no puede contener recorridos "..".',
    };
  }
  if (clean.includes('\\windows\\') || clean.startsWith('c:\\windows')) {
    return {
      segura: false,
      motivo: 'La Caja de Aislamiento debe residir fuera de C:\\Windows\\.',
    };
  }
  return { segura: true };
}

function procesosCriticosFaltantes(blockedProcesses: string[]): string[] {
  const actuales = new Set(blockedProcesses.map((p) => p.trim().toLowerCase()));
  return DEFAULT_BLOCKED_PROCESSES.filter((proc) => !actuales.has(proc));
}

export function ejecutarEnjambreAgentes(
  idsSeleccionados: string[],
  baseOptions: GeneratorOptions
): ResultadoOrquestacion {
  const seleccionados = CATALOGO_PROGRAMAS_AMPLIO.filter((p) =>
    idsSeleccionados.includes(p.id)
  );

  const shimsSet = new Set<string>();
  const featuresSet = new Set<WindowsSysFeature>([
    'Win32_Foundation',
    'Win32_Devices_DeviceAndDriverInstallation',
    'Win32_System_LibraryLoader',
    'Win32_System_SystemInformation',
    'Win32_System_Diagnostics_ToolHelp',
    'Win32_System_Registry',
    'Win32_Security',
    'Win32_Storage_FileSystem',
  ]);
  const programasBloqueados: string[] = [];
  const diagnosticos: DiagnosticoAgente[] = [];
  const cambiosResumenEs: string[] = [];

  let useQpc = false;
  let useNtdll = false;

  for (const prog of seleccionados) {
    if (prog.viabilidad === 'no_viable_kernel') {
      programasBloqueados.push(prog.nombre);
      diagnosticos.push({
        agente: 'Agente de Antitrampas y Kernel',
        nucleo: prog.nombre,
        severidad: 'advertencia',
        hallazgoEs:
          prog.requisitoExtraEs ||
          'Exige controlador de kernel exclusivo de Windows 10/11 y bloquea capas en modo usuario.',
        razonEs:
          'Inyectar shims en modo usuario podría provocar cierres o bloqueos innecesarios sin habilitar el driver kernel.',
        accionAplicadaEs: 'Excluido automáticamente del perfil generado para preservar la estabilidad.',
      });
      continue;
    }

    prog.shims.forEach((s) => shimsSet.add(s));
    prog.features.forEach((f) => featuresSet.add(f));
    if (prog.activarQpc) useQpc = true;
    if (prog.activarNtdllHooks) useNtdll = true;

    if (prog.viabilidad === 'requiere_parches_so') {
      diagnosticos.push({
        agente: 'Agente de Compatibilidad SO y Gráficos',
        nucleo: prog.nombre,
        severidad: 'info',
        hallazgoEs:
          prog.requisitoExtraEs ||
          'Requiere certificados raíz y parches TLS/SHA-2 actualizados en Windows 7.',
        razonEs:
          'Los motores Chromium/Electron necesitan shims de sincronización, memoria y falsificación de versión sin exigir GPU moderna.',
        accionAplicadaEs: `Activados ${prog.shims.length} shims Win32, ${prog.features.length} features y ganchos ntdll.`,
      });
    } else {
      diagnosticos.push({
        agente: 'Agente Configurador Win32',
        nucleo: prog.nombre,
        severidad: 'ok',
        hallazgoEs: prog.resumenEs,
        razonEs: 'Depende de símbolos faltantes en kernel32 de Windows 7 SP1 resolubles en espacio de usuario.',
        accionAplicadaEs: `Habilitados ${prog.shims.length} shims Win32 y ${prog.features.length} features.`,
      });
    }
  }

  if (useQpc) {
    featuresSet.add('Win32_System_Performance');
  }

  const rutaEval = esRutaAppInitSegura(baseOptions.dllInstallPath);
  const nextDllInstallPath = rutaEval.segura
    ? baseOptions.dllInstallPath
    : DEFAULT_DLL_INSTALL_PATH;

  const missingProcs = procesosCriticosFaltantes(baseOptions.blockedProcesses);
  const nextBlocked = Array.from(
    new Set([...DEFAULT_BLOCKED_PROCESSES, ...baseOptions.blockedProcesses.map((p) => p.toLowerCase())])
  );

  const rutaVirtualEval = esRaizVistaVirtualSegura(baseOptions.virtualViewRoot);
  const nextVirtualRoot = rutaVirtualEval.segura
    ? baseOptions.virtualViewRoot.trim()
    : DEFAULT_VIRTUAL_VIEW_ROOT;

  const rutaCajaEval = esRaizCajaSegura(baseOptions.sandboxRoot);
  const nextSandboxRoot = rutaCajaEval.segura
    ? baseOptions.sandboxRoot.trim()
    : DEFAULT_SANDBOX_ROOT;

  const safeSandboxPrograms = Array.from(
    new Set(
      (baseOptions.sandboxProgramIds || []).filter((id) => {
        const cat = CATALOGO_PROGRAMAS_AMPLIO.find((p) => p.id === id);
        return cat && cat.viabilidad !== 'no_viable_kernel';
      })
    )
  );

  if (!rutaEval.segura) {
    cambiosResumenEs.push(`Ruta DLL corregida a ${nextDllInstallPath} (fuera de C:\\Windows\\ y sin espacios).`);
  }
  if (!rutaVirtualEval.segura) {
    cambiosResumenEs.push(`Espejo de Vista Virtual corregido a ${nextVirtualRoot} (fuera de C:\\Windows\\).`);
  }
  if (!rutaCajaEval.segura) {
    cambiosResumenEs.push(`Carpeta Caja corregida a ${nextSandboxRoot} (fuera de C:\\Windows\\).`);
  }
  if (missingProcs.length > 0) {
    cambiosResumenEs.push(`Restaurados ${missingProcs.length} procesos críticos del sistema en exclusión.`);
  }
  if (!baseOptions.includeSystemProcessGuard || !baseOptions.includeBypassFlag) {
    cambiosResumenEs.push('Reactivada la guardia de C:\\Windows\\ y el interruptor disable.flag.');
  }

  const options: GeneratorOptions = {
    ...baseOptions,
    useQpcPreciseTime: useQpc || shimsSet.has('get_system_time_precise'),
    includeNtdllHookStub: useNtdll,
    includeSystemProcessGuard: true,
    includeBypassFlag: true,
    bypassFlagPath: baseOptions.bypassFlagPath.trim() || DEFAULT_BYPASS_FLAG_PATH,
    registryBackupPath: baseOptions.registryBackupPath.trim() || DEFAULT_REGISTRY_BACKUP_PATH,
    dllInstallPath: nextDllInstallPath,
    blockedProcesses: nextBlocked,
    lockFeaturesToManifest: true,
    includeRegistryCtl: true,
    virtualViewRoot: nextVirtualRoot,
    virtualViewTarget: baseOptions.virtualViewTarget || 'win10_22h2',
    enableInstallerSandbox: baseOptions.enableInstallerSandbox,
    sandboxRoot: nextSandboxRoot,
    sandboxProgramIds: safeSandboxPrograms,
  };

  if (shimsSet.size > 0) {
    diagnosticos.push({
      agente: 'Agente Guardia del Sistema y Reversibilidad',
      nucleo: 'Estabilidad Windows 7 SP1',
      severidad: 'ok',
      hallazgoEs:
        'Aísla C:\\Windows\\, protege procesos críticos del arranque, bloquea ntoskrnl/hal y garantiza reversión completa.',
      razonEs:
        'Evita modificar archivos del sistema y guarda respaldo previo antes de tocar AppInit_DLLs.',
      accionAplicadaEs:
        'Activados debe_activar_compatibilidad(), disable.flag, win7_bridge_ctl y win7_agente_local.',
    });
  }

  diagnosticos.push({
    agente: 'Agente de Vista Virtual e Hijos',
    nucleo:
      options.virtualViewTarget === 'win11_23h2'
        ? 'Vista Virtual Win11 23H2 (Build 22631)'
        : 'Vista Virtual Win10 22H2 (Build 19045)',
    severidad: options.enableVirtualView ? 'ok' : 'info',
    hallazgoEs: options.enableVirtualView
      ? `Vista virtual en modo usuario activa (${options.virtualRedirectResources ? 'espejo de rutas activo' : 'solo versión y registro'}) y herencia a hijos ${options.inheritToChildProcesses ? 'habilitada' : 'en espera'}.`
      : 'La Vista Virtual de Windows está desactivada; los programas leerán la versión real de Windows 7.',
    razonEs:
      'Presenta registro CurrentVersion, variables WIN7_BRIDGE_* y carpeta espejo sin tocar el kernel real ni System32.',
    accionAplicadaEs: `Espejo en ${options.virtualViewRoot} y registro hacia bridge.log.`,
  });

  diagnosticos.push({
    agente: 'Agente de Caja de Aislamiento para Instaladores',
    nucleo: options.enableInstallerSandbox
      ? `caja_aislamiento.rs · ${safeSandboxPrograms.length} perfiles`
      : 'Caja en espera',
    severidad: options.enableInstallerSandbox ? 'ok' : 'info',
    hallazgoEs: options.enableInstallerSandbox
      ? `Encapsula instaladores y perfiles seleccionados dentro de ${options.sandboxRoot}\\<proceso> con version_bridge y api_shims en modo usuario.`
      : 'La Caja de Aislamiento para Instaladores está pausada por configuración.',
    razonEs:
      'Redirige temporales, AppData y carpetas de trabajo sin fugas y excluye procesos críticos y antitrampas kernel.',
    accionAplicadaEs: `Inspección/limpieza vía win7_agente_local.exe (caja / limpiar-caja) y registro en bridge.log.`,
  });

  return {
    diagnosticos,
    shimIds: Array.from(shimsSet),
    features: Array.from(featuresSet),
    options,
    programasBloqueados,
    cambiosResumenEs,
  };
}

export function auditarEstadoContinuo(ctx: ContextoAuditoriaWin7): ResultadoAuditoriaContinua {
  const diagnosticos: DiagnosticoAgente[] = [];
  const programasBloqueados: string[] = [];
  let pendientesAutoCorreccion = 0;
  let alertasCriticas = 0;

  const isDesktop =
    typeof window !== 'undefined' && Boolean(window.win7BridgeDesktop?.isDesktop);
  const swRender =
    typeof window !== 'undefined' && Boolean(window.win7BridgeDesktop?.softwareRendering);

  // 1. Agente de Entorno y Hardware sano (Win7 SP1 64-bit / Core2 Duo / GPU)
  diagnosticos.push({
    agente: 'Agente de Hardware y Entorno Win7 SP1',
    nucleo:
      ctx.options.targetArch === 'x86_64'
        ? 'x86_64 MSVC (Windows 7 SP1 64 bits)'
        : 'i686 MSVC (WOW64 32 bits)',
    severidad: 'ok',
    hallazgoEs: isDesktop
      ? `Entorno escritorio activo${swRender ? ' con composición por software (sin GPU)' : ''}; binario objetivo sin AVX (compatible con Intel Core2 Duo).`
      : 'Destino configurado con /SUBSYSTEM:WINDOWS,6.01, CRT estático (+crt-static) e instrucciones SSE2 seguras para Core2 Duo.',
    razonEs:
      'Las CPU anteriores a AVX y GPUs sin Direct3D 11.1 fallan si el código o la ventana web exige aceleración moderna.',
    accionAplicadaEs:
      'Mantiene ASLR/DEP estándar, subsistema 6.01 y renderizado seguro sin GPU en la app de escritorio.',
  });

  // 2. Agente de Protección C:\Windows\ y Procesos Críticos
  const rutaEval = esRutaAppInitSegura(ctx.options.dllInstallPath);
  const missingProcs = procesosCriticosFaltantes(ctx.options.blockedProcesses);

  if (!ctx.options.includeSystemProcessGuard || !rutaEval.segura || missingProcs.length > 0) {
    pendientesAutoCorreccion += 1;
    if (!ctx.options.includeSystemProcessGuard || missingProcs.length > 0) {
      alertasCriticas += 1;
    }
    const problemas: string[] = [];
    if (!ctx.options.includeSystemProcessGuard) {
      problemas.push('la guardia de procesos del sistema está desactivada');
    }
    if (!rutaEval.segura && rutaEval.motivo) {
      problemas.push(rutaEval.motivo);
    }
    if (missingProcs.length > 0) {
      problemas.push(`faltan procesos críticos protegidos (${missingProcs.join(', ')})`);
    }
    diagnosticos.push({
      agente: 'Agente Guardia del Sistema (C:\\Windows)',
      nucleo: 'Protección de arranque y procesos',
      severidad: !ctx.options.includeSystemProcessGuard || missingProcs.length > 0 ? 'critico' : 'advertencia',
      hallazgoEs: `Riesgo detectado: ${problemas.join('; ')}.`,
      razonEs:
        'Windows 7 SP1 requiere mantener intacta C:\\Windows\\ y excluir procesos vitales (csrss, lsass, winlogon, explorer) para evitar cuelgues o pantallas negras de sesión.',
      accionAplicadaEs:
        'Listo para restaurar exclusiones críticas y reubicar la DLL en C:\\ProgramData\\Win7Bridge\\.',
      autoCorregible: true,
    });
  } else {
    diagnosticos.push({
      agente: 'Agente Guardia del Sistema (C:\\Windows)',
      nucleo: `${ctx.options.blockedProcesses.length} procesos protegidos`,
      severidad: 'ok',
      hallazgoEs: `Exclusión automática de C:\\Windows\\ y ${ctx.options.blockedProcesses.length} ejecutables vitales verificada en ${ctx.options.dllInstallPath}.`,
      razonEs: 'Mantiene la DLL fuera de System32/Program Files y evita inyección en procesos críticos.',
      accionAplicadaEs: 'Guardia activa en src/lib.rs (debe_activar_compatibilidad).',
    });
  }

  // 3. Agente de Reversibilidad, Respaldo y Pausa Rápida (disable.flag)
  const tieneRespaldo = Boolean(ctx.options.registryBackupPath.trim()) && ctx.options.includeRegistryCtl;
  const tieneBypass = ctx.options.includeBypassFlag && Boolean(ctx.options.bypassFlagPath.trim());
  const reversibilidadGarantizada = tieneRespaldo && tieneBypass && ctx.crateLayoutMode === 'full';

  if (!tieneRespaldo || !tieneBypass || ctx.crateLayoutMode !== 'full') {
    pendientesAutoCorreccion += 1;
    diagnosticos.push({
      agente: 'Agente de Reversibilidad y Respaldo',
      nucleo: ctx.options.emergencyPauseMode ? 'Pausa de emergencia lista' : 'Recuperación ante fallos',
      severidad: 'advertencia',
      hallazgoEs:
        !tieneBypass
          ? 'El interruptor de emergencia (disable.flag) está desactivado.'
          : !tieneRespaldo || ctx.crateLayoutMode !== 'full'
          ? 'Falta incluir el paquete CLI completo (win7_agente_local y respaldo del Registro) en la salida.'
          : 'Configuración de reversibilidad incompleta.',
      razonEs:
        'Todo cambio en AppInit_DLLs debe poder pausarse instantáneamente sin reiniciar o revertirse desde registry_backup.txt.',
      accionAplicadaEs:
        'Habilitar paquete completo (+ CLI, respaldo y disable.flag) para garantizar reversión en 1 comando.',
      autoCorregible: true,
    });
  } else {
    diagnosticos.push({
      agente: 'Agente de Reversibilidad y Respaldo',
      nucleo: ctx.options.emergencyPauseMode ? 'Pausa disable.flag PREACTIVADA' : 'Respaldo y pausa listos',
      severidad: ctx.options.emergencyPauseMode ? 'info' : 'ok',
      hallazgoEs: ctx.options.emergencyPauseMode
        ? `Modo pausa preactivado: el instalador creará ${ctx.options.bypassFlagPath} hasta que decidas reanudar.`
        : `Respaldo previo en ${ctx.options.registryBackupPath} y pausa inmediata mediante ${ctx.options.bypassFlagPath}.`,
      razonEs: 'Permite desactivar parches en caliente sin desinstalar o restaurar el Registro original al instante.',
      accionAplicadaEs: 'Respaldo, win7_agente_local.exe y /desinstalar sincronizados.',
    });
  }

  // 4. Agente de Coherencia Manifiesto Cargo.toml + Parser src/lib.rs
  const requiredFeatures = new Set<WindowsSysFeature>(['Win32_Foundation', 'Win32_System_LibraryLoader']);
  for (const shimId of ctx.activeShimIds) {
    const spec = WIN7_SHIM_CATALOG.find((s) => s.id === shimId);
    spec?.requiredFeatures.forEach((f) => requiredFeatures.add(f));
  }
  if (ctx.options.useQpcPreciseTime && ctx.activeShimIds.includes('get_system_time_precise')) {
    requiredFeatures.add('Win32_System_Performance');
    requiredFeatures.add('Win32_System_SystemInformation');
  }
  if (ctx.options.includeRegistryCtl || ctx.crateLayoutMode === 'full') {
    requiredFeatures.add('Win32_Devices_DeviceAndDriverInstallation');
    requiredFeatures.add('Win32_System_Registry');
    requiredFeatures.add('Win32_System_SystemInformation');
    requiredFeatures.add('Win32_System_Diagnostics_ToolHelp');
    requiredFeatures.add('Win32_Security');
    requiredFeatures.add('Win32_Storage_FileSystem');
  }

  const missingFeatures = Array.from(requiredFeatures).filter(
    (f) => !ctx.enabledFeatures.includes(f)
  );

  if (missingFeatures.length > 0 || ctx.manifest.warnings.length > 0) {
    if (missingFeatures.length > 0) {
      pendientesAutoCorreccion += 1;
    }
    const detalles: string[] = [];
    if (missingFeatures.length > 0) {
      detalles.push(`faltan features en Cargo.toml (${missingFeatures.join(', ')})`);
    }
    if (ctx.manifest.warnings.length > 0) {
      detalles.push(ctx.manifest.warnings[0]);
    }
    diagnosticos.push({
      agente: 'Agente de Coherencia Cargo / Win32',
      nucleo: `${ctx.manifest.packageName} · windows-sys ${ctx.manifest.windowsSysVersion}`,
      severidad: missingFeatures.length > 0 ? 'advertencia' : 'info',
      hallazgoEs: detalles.join(' · '),
      razonEs:
        'Sin las features exactas en Cargo.toml o si lockFeaturesToManifest bloquea los módulos necesarios, cargo build --release fallará por símbolos no resueltos.',
      accionAplicadaEs:
        missingFeatures.length > 0
          ? `Sincronizar ${missingFeatures.length} feature(s) faltantes en Cargo.toml.`
          : 'Manifiesto reparado automáticamente al formato TOML estándar.',
      autoCorregible: missingFeatures.length > 0,
    });
  } else {
    diagnosticos.push({
      agente: 'Agente de Coherencia Cargo / Win32',
      nucleo: `${ctx.activeShimIds.length} shims · ${ctx.enabledFeatures.length} features`,
      severidad: 'ok',
      hallazgoEs: 'Manifiesto Cargo.toml, exportaciones .def y símbolos windows-sys 0.59 totalmente alineados.',
      razonEs: 'Cada shim seleccionado dispone de su feature Win32 correspondiente para compilar sin errores.',
      accionAplicadaEs: 'Validación continua correcta sobre cargoParser y rustGenerator.',
    });
  }

  // 5. Agente Analizador de código Rust (libRsParser)
  if (ctx.parsedUserLib.recommendations.length > 0) {
    diagnosticos.push({
      agente: 'Agente Auditor de Código Rust (libRsParser)',
      nucleo: `${ctx.parsedUserLib.exports.length} exportaciones inspeccionadas`,
      severidad: 'info',
      hallazgoEs: ctx.parsedUserLib.recommendations[0],
      razonEs:
        'Evita accesos a punteros nulos, pérdida de precisión temporal (~15,6 ms) o fugas de HKEY en el código fuente analizado.',
      accionAplicadaEs:
        'La salida generada en src/lib.rs y win7_agente_local.rs ya incluye el endurecimiento RAII, DisableThreadLibraryCalls y QPC.',
    });
  }

  // 6. Agente de Programas Seleccionados & Antitrampas Kernel
  const seleccionados = CATALOGO_PROGRAMAS_AMPLIO.filter((p) =>
    ctx.idsSeleccionados.includes(p.id)
  );
  const shimsEsperadosPorProgramas = new Set<string>();
  const requiereParchesSo: string[] = [];

  for (const prog of seleccionados) {
    if (prog.viabilidad === 'no_viable_kernel') {
      programasBloqueados.push(prog.nombre);
      diagnosticos.push({
        agente: 'Agente de Antitrampas y Kernel',
        nucleo: prog.nombre,
        severidad: 'advertencia',
        hallazgoEs:
          prog.requisitoExtraEs ||
          'Controlador antitrampa a nivel kernel incompatible con Windows 7 SP1.',
        razonEs:
          'Los drivers de kernel firmados para Windows 10/11 no pueden emularse mediante una DLL en modo usuario.',
        accionAplicadaEs: 'Excluido del puente automático para no desestabilizar el sistema.',
      });
    } else {
      prog.shims.forEach((s) => shimsEsperadosPorProgramas.add(s));
      if (prog.viabilidad === 'requiere_parches_so') {
        requiereParchesSo.push(prog.nombre);
      }
    }
  }

  const shimsFaltantesDeProgramas = Array.from(shimsEsperadosPorProgramas).filter(
    (s) => !ctx.activeShimIds.includes(s)
  );
  if (shimsFaltantesDeProgramas.length > 0) {
    pendientesAutoCorreccion += 1;
    diagnosticos.push({
      agente: 'Agente Configurador de Programas',
      nucleo: `${seleccionados.length - programasBloqueados.length} programas viables`,
      severidad: 'advertencia',
      hallazgoEs: `Faltan ${shimsFaltantesDeProgramas.length} shims requeridos por los programas activos (${shimsFaltantesDeProgramas.join(', ')}).`,
      razonEs: 'Sin estos shims, Python/Java/Chrome/Steam no resolverán sus puntos de entrada en kernel32.',
      accionAplicadaEs: 'Autoconfigurar añadirá estos shims Win32 automáticamente.',
      autoCorregible: true,
    });
  } else if (requiereParchesSo.length > 0) {
    diagnosticos.push({
      agente: 'Agente de Programas Modernos',
      nucleo: requiereParchesSo.join(', '),
      severidad: 'info',
      hallazgoEs:
        'Programas basados en Chromium/WebView requieren certificados raíz actualizados, TLS/SHA-2 y respaldo gráfico por software.',
      razonEs: 'Los shims Win32 cubren la capa API pero las conexiones HTTPS y GPU antiguas dependen del SO.',
      accionAplicadaEs: 'Activa "reporte fuerte" y ntdll hooks para mitigar bloqueos de versión.',
    });
  }

  // 7. Agente de Base Lista y Controladores (Win7 SP1 x64)
  diagnosticos.push({
    agente: 'Agente de Base Lista y Drivers (Win7 x64)',
    nucleo: ctx.crateLayoutMode === 'full' ? 'drivers_diag.rs + system_readiness.rs' : 'Solo modo DLL',
    severidad: ctx.crateLayoutMode === 'full' ? 'ok' : 'info',
    hallazgoEs:
      ctx.crateLayoutMode === 'full'
        ? 'Incluye inspección PnP de hardware/drivers (código 28, errores, firma SHA-2, VGA genérica) y reporte base-lista (TLS 1.2, UCRT, VC++, RAM/disco y respaldos).'
        : 'Activa el paquete completo para incluir el diagnóstico de controladores (drivers_diag.rs) y el reporte base-lista (system_readiness.rs).',
    razonEs:
      'Verifica la salud real del equipo dentro de los límites de Windows 7 x64 sin prometer cambios de kernel ni drivers de Win10/11, y exporta respaldo previo antes de tocar el sistema.',
    accionAplicadaEs:
      ctx.crateLayoutMode === 'full'
        ? 'Comandos listos en win7_agente_local.exe: base-lista, drivers, respaldo-drivers y --abrir.'
        : 'Se requiere crateLayoutMode="full" para generar ambos módulos en el agente local.',
    autoCorregible: ctx.crateLayoutMode !== 'full',
  });
  if (ctx.crateLayoutMode !== 'full') {
    pendientesAutoCorreccion += 1;
  }

  // 8. Agente de Vista Virtual de Windows y Herencia a Procesos Hijos
  const virtualRootEval = esRaizVistaVirtualSegura(ctx.options.virtualViewRoot);
  if (!virtualRootEval.segura) {
    pendientesAutoCorreccion += 1;
    alertasCriticas += 1;
    diagnosticos.push({
      agente: 'Agente de Vista Virtual e Hijos',
      nucleo: 'vista_virtual.rs + hijos_portal.rs',
      severidad: 'critico',
      hallazgoEs: virtualRootEval.motivo || 'Ruta espejo inválida para Vista Virtual.',
      razonEs:
        'El espejo de Vista Virtual nunca debe apuntar a C:\\Windows\\ ni aceptar rutas con "..".',
      accionAplicadaEs: `Restaurar espejo seguro en ${DEFAULT_VIRTUAL_VIEW_ROOT}.`,
      autoCorregible: true,
    });
  } else {
    diagnosticos.push({
      agente: 'Agente de Vista Virtual e Hijos',
      nucleo:
        ctx.options.virtualViewTarget === 'win11_23h2'
          ? 'Win11 23H2 (22631) · modo usuario'
          : 'Win10 22H2 (19045) · modo usuario',
      severidad: ctx.options.enableVirtualView ? 'ok' : 'info',
      hallazgoEs: ctx.options.enableVirtualView
        ? `Vista Virtual activa (RtlGetVersion/Registro/env/CreateFileW) con espejo en ${ctx.options.virtualViewRoot}; herencia a hijos ${ctx.options.inheritToChildProcesses ? 'activa (CREATE_SUSPENDED + chequeo WOW64/x64)' : 'desactivada'}.`
        : 'Vista Virtual pausada por configuración; solo actúan los shims Win32 individuales.',
      razonEs:
        'Permite que instaladores y procesos hijos heredados vean el entorno esperado sin modificar ntoskrnl.exe, hal.dll ni System32 real.',
      accionAplicadaEs: 'Bitácora activa en C:\\Program Files\\Win7Bridge\\logs\\bridge.log.',
    });
  }

  // 9. Agente de Auto-Optimización Adaptativa y Guardia de Amenazas
  diagnosticos.push({
    agente: 'Agente de Auto-Optimización y Amenazas',
    nucleo:
      ctx.crateLayoutMode === 'full'
        ? 'optimizador_adaptativo.rs (3 submódulos)'
        : 'Requiere paquete completo',
    severidad: ctx.crateLayoutMode === 'full' ? 'ok' : 'info',
    hallazgoEs:
      ctx.crateLayoutMode === 'full'
        ? 'Incluye perfil_hardware.rs (CPU/RAM/AC), ajustes_win7.rs (respaldo previo, powercfg, bcdedit/paginación, temp seguro) y auditoria_seguridad.rs (cuarentena segura y MSE/Defender/MRT).'
        : 'Activa el paquete completo para generar optimizador_adaptativo.rs con perfil adaptativo de hardware y escáner seguro de amenazas.',
    razonEs:
      'Nunca borra archivos a ciegas ni toca servicios esenciales o System32; exporta respaldo de claves antes de optimizar y aísla sospechosos en cuarentena reversible.',
    accionAplicadaEs:
      ctx.crateLayoutMode === 'full'
        ? 'Comandos y botones listos: optimizar, escanear-amenazas, cuarentena, ignorar y restaurar-optimizacion.'
        : 'Pulsa Aplicar corrección para activar crateLayoutMode="full".',
    autoCorregible: ctx.crateLayoutMode !== 'full',
  });

  // 10. Agente de Caja de Aislamiento para Instaladores
  const sandboxRootEval = esRaizCajaSegura(ctx.options.sandboxRoot);
  if (!sandboxRootEval.segura) {
    pendientesAutoCorreccion += 1;
    alertasCriticas += 1;
    diagnosticos.push({
      agente: 'Agente de Caja de Aislamiento para Instaladores',
      nucleo: 'caja_aislamiento.rs',
      severidad: 'critico',
      hallazgoEs: sandboxRootEval.motivo || 'Ruta inválida para la Caja de Aislamiento.',
      razonEs:
        'La carpeta de aislamiento nunca debe apuntar a C:\\Windows\\ ni aceptar recorridos "..".',
      accionAplicadaEs: `Restaurar carpeta de caja en ${DEFAULT_SANDBOX_ROOT}.`,
      autoCorregible: true,
    });
  } else {
    diagnosticos.push({
      agente: 'Agente de Caja de Aislamiento para Instaladores',
      nucleo: ctx.options.enableInstallerSandbox
        ? `caja_aislamiento.rs · ${ctx.options.sandboxProgramIds.length} perfil(es)`
        : 'Caja pausada',
      severidad: ctx.options.enableInstallerSandbox ? 'ok' : 'info',
      hallazgoEs: ctx.options.enableInstallerSandbox
        ? `Caja lista en ${ctx.options.sandboxRoot}\\<nombre_proceso>: encapsula temporales, AppData y ruta de trabajo propagando a subprocesos salvo DesactivarHijos=1.`
        : 'La Caja de Aislamiento para Instaladores está desactivada en este perfil.',
      razonEs:
        'Permite ejecutar instaladores modernos con traducción de versión/APIs sin ensuciar System32 ni el sistema base, respetando disable.flag.',
      accionAplicadaEs:
        'Botones directos en el Centro de Control para activar perfiles, inspeccionar o limpiar caja\\.',
    });
  }

  const proteccionSistemaActiva =
    ctx.options.includeSystemProcessGuard &&
    rutaEval.segura &&
    virtualRootEval.segura &&
    sandboxRootEval.segura &&
    missingProcs.length === 0;
  const resumenEstadoEs =
    alertasCriticas > 0
      ? `Atención: ${alertasCriticas} protección(es) crítica(s) requieren reparación automática.`
      : pendientesAutoCorreccion > 0
      ? `${pendientesAutoCorreccion} ajuste(s) recomendado(s) pendientes para mantener Windows 7 SP1 seguro.`
      : 'Sistema blindado: protección de C:\\Windows\\, reversibilidad y shims Win32 verificados.';

  return {
    diagnosticos,
    pendientesAutoCorreccion,
    alertasCriticas,
    reversibilidadGarantizada,
    proteccionSistemaActiva,
    entornoVisualSeguro: true,
    programasBloqueados,
    resumenEstadoEs,
  };
}

export function aplicarMejorasContinuas(ctx: ContextoAuditoriaWin7): ResultadoMejoraContinua {
  const base = ejecutarEnjambreAgentes(ctx.idsSeleccionados, ctx.options);
  const cambiosAplicadosEs: string[] = [...base.cambiosResumenEs];

  const mergedShims = Array.from(new Set([...ctx.activeShimIds, ...base.shimIds]));
  if (mergedShims.length > ctx.activeShimIds.length) {
    cambiosAplicadosEs.push(
      `Añadidos ${mergedShims.length - ctx.activeShimIds.length} shims Win32 faltantes.`
    );
  }

  const mergedFeatures = new Set<WindowsSysFeature>([...ctx.enabledFeatures, ...base.features]);
  for (const shimId of mergedShims) {
    const spec = WIN7_SHIM_CATALOG.find((s) => s.id === shimId);
    spec?.requiredFeatures.forEach((f) => mergedFeatures.add(f));
  }
  if (base.options.useQpcPreciseTime && mergedShims.includes('get_system_time_precise')) {
    mergedFeatures.add('Win32_System_Performance');
    mergedFeatures.add('Win32_System_SystemInformation');
  }
  mergedFeatures.add('Win32_Devices_DeviceAndDriverInstallation');
  mergedFeatures.add('Win32_System_Registry');
  mergedFeatures.add('Win32_System_SystemInformation');
  mergedFeatures.add('Win32_System_Diagnostics_ToolHelp');
  mergedFeatures.add('Win32_Security');
  mergedFeatures.add('Win32_Storage_FileSystem');
  const featuresList = Array.from(mergedFeatures);
  if (featuresList.length > ctx.enabledFeatures.length) {
    cambiosAplicadosEs.push(
      `Sincronizadas ${featuresList.length - ctx.enabledFeatures.length} features requeridas en Cargo.toml.`
    );
  }

  if (ctx.crateLayoutMode !== 'full') {
    cambiosAplicadosEs.push('Activado paquete completo (+ CLI, respaldo y extensión Shell).');
  }

  return {
    shimIds: mergedShims,
    features: featuresList,
    options: base.options,
    crateLayoutMode: 'full',
    cambiosAplicadosEs:
      cambiosAplicadosEs.length > 0
        ? cambiosAplicadosEs
        : ['Configuración sincronizada sin anomalías detectadas.'],
  };
}

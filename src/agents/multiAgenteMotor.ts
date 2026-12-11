import { WindowsSysFeature } from '../data/win7Shims';
import { GeneratorOptions } from '../utils/rustGenerator';

export type EstadoViabilidad =
  | 'viable_puente'
  | 'requiere_parches_so'
  | 'no_viable_kernel';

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
  hallazgoEs: string;
  accionAplicadaEs: string;
}

export interface ResultadoOrquestacion {
  diagnosticos: DiagnosticoAgente[];
  shimIds: string[];
  features: WindowsSysFeature[];
  options: GeneratorOptions;
  programasBloqueados: string[];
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
      'Requiere certificados raíz actualizados, soporte TLS/SHA-2 y en ciertos builds revisar flags de sandbox.',
    shims: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'get_process_mitigation_policy',
      'get_system_cpu_set_information',
      'set_thread_description',
      'get_thread_description',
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
    requisitoExtraEs: 'Requiere actualización SHA-2 / certificados y protocolos TLS vigentes.',
    shims: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'add_dll_directory',
      'set_default_dll_directories',
      'get_process_mitigation_policy',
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
    resumenEs: 'Control de versiones, editores y utilidades de línea de comandos.',
    shims: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'add_dll_directory',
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
    'Win32_System_LibraryLoader',
    'Win32_System_Registry',
  ]);
  const programasBloqueados: string[] = [];
  const diagnosticos: DiagnosticoAgente[] = [];

  let useQpc = false;
  let useNtdll = false;

  for (const prog of seleccionados) {
    if (prog.viabilidad === 'no_viable_kernel') {
      programasBloqueados.push(prog.nombre);
      diagnosticos.push({
        agente: 'Control de antitrampas y kernel',
        nucleo: prog.nombre,
        hallazgoEs:
          prog.requisitoExtraEs ||
          'Exige controlador de kernel exclusivo de Windows 10/11 y bloquea capas en modo usuario.',
        accionAplicadaEs: 'Excluido de la configuración automática para evitar bloqueos.',
      });
      continue;
    }

    prog.shims.forEach((s) => shimsSet.add(s));
    prog.features.forEach((f) => featuresSet.add(f));
    if (prog.activarQpc) useQpc = true;
    if (prog.activarNtdllHooks) useNtdll = true;

    if (prog.viabilidad === 'requiere_parches_so') {
      diagnosticos.push({
        agente: 'Revisión de requisitos del SO',
        nucleo: prog.nombre,
        hallazgoEs:
          prog.requisitoExtraEs ||
          'Requiere certificados raíz y parches TLS/SHA-2 actualizados en Windows 7.',
        accionAplicadaEs: `Activados ${prog.shims.length} shims Win32 y ${prog.features.length} features de windows-sys.`,
      });
    } else {
      diagnosticos.push({
        agente: 'Configurador Win32',
        nucleo: prog.nombre,
        hallazgoEs: prog.resumenEs,
        accionAplicadaEs: `Habilitados ${prog.shims.length} shims Win32 y ${prog.features.length} features.`,
      });
    }
  }

  if (shimsSet.size > 0) {
    diagnosticos.push({
      agente: 'Guardia del sistema y Registro',
      nucleo: 'Estabilidad global',
      hallazgoEs:
        'Protege C:\\Windows\\, la lista de procesos críticos y el interruptor disable.flag.',
      accionAplicadaEs:
        'Activados debe_activar_compatibilidad(), perfil de tamaño, win7_bridge_ctl y win7_agente_local.',
    });
  }

  const options: GeneratorOptions = {
    ...baseOptions,
    useQpcPreciseTime: useQpc,
    includeNtdllHookStub: useNtdll,
    includeSystemProcessGuard: true,
    includeBypassFlag: true,
    includeSizeProfile: true,
    lockFeaturesToManifest: true,
    includeRegistryCtl: true,
  };

  return {
    diagnosticos,
    shimIds: Array.from(shimsSet),
    features: Array.from(featuresSet),
    options,
    programasBloqueados,
  };
}

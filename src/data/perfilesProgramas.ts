import { GeneratorOptions } from '../utils/rustGenerator';
import { WindowsSysFeature } from './win7Shims';

export interface PerfilPrograma {
  id: 'python_java' | 'chrome' | 'steam' | 'lol_aviso';
  nombre: string;
  descripcion: string;
  compatibleConPuente: boolean;
  avisoCompatibilidad?: string;
  shimsRequeridos: string[];
  featuresRequeridas: WindowsSysFeature[];
  requiereQpc: boolean;
  requiereNtdllHooks: boolean;
}

export const PERFILES_PROGRAMAS: PerfilPrograma[] = [
  {
    id: 'python_java',
    nombre: 'Python (3.9–3.13+) y Java (JDK 17/21+)',
    descripcion:
      'Habilita sincronización moderna (WaitOnAddress), tiempo preciso, rutas de DLL y spoofing de Windows 10.',
    compatibleConPuente: true,
    shimsRequeridos: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'add_dll_directory',
      'set_default_dll_directories',
    ],
    featuresRequeridas: [
      'Win32_Foundation',
      'Win32_System_LibraryLoader',
      'Win32_System_Threading',
      'Win32_System_SystemInformation',
      'Win32_System_Performance',
      'Win32_System_Memory',
      'Win32_System_Registry',
    ],
    requiereQpc: true,
    requiereNtdllHooks: true,
  },
  {
    id: 'chrome',
    nombre: 'Google Chrome / Navegadores Chromium',
    descripcion:
      'Configura reloj de alta precisión, políticas de mitigación y ganchos en ntdll para ejecutables modernos.',
    compatibleConPuente: true,
    avisoCompatibilidad:
      'Requiere también actualizar certificados raíz y desactivar el sandbox (--no-sandbox) en algunas versiones.',
    shimsRequeridos: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'get_process_mitigation_policy',
      'get_system_cpu_set_information',
      'set_thread_description',
      'get_thread_description',
    ],
    featuresRequeridas: [
      'Win32_Foundation',
      'Win32_System_LibraryLoader',
      'Win32_System_Threading',
      'Win32_System_SystemInformation',
      'Win32_System_Performance',
      'Win32_System_Memory',
      'Win32_System_Registry',
    ],
    requiereQpc: true,
    requiereNtdllHooks: true,
  },
  {
    id: 'steam',
    nombre: 'Cliente de Steam',
    descripcion:
      'Activa soporte para el navegador interno (steamwebhelper), sincronización y registro global.',
    compatibleConPuente: true,
    avisoCompatibilidad:
      'Asegúrate de tener instalados los parches KB4474419 (SHA-2) y TLS 1.2/1.3 en Windows 7.',
    shimsRequeridos: [
      'get_system_time_precise',
      'wait_on_address',
      'wake_by_address_single',
      'wake_by_address_all',
      'add_dll_directory',
      'set_default_dll_directories',
      'get_process_mitigation_policy',
    ],
    featuresRequeridas: [
      'Win32_Foundation',
      'Win32_System_LibraryLoader',
      'Win32_System_Threading',
      'Win32_System_SystemInformation',
      'Win32_System_Performance',
      'Win32_System_Memory',
      'Win32_System_Registry',
    ],
    requiereQpc: true,
    requiereNtdllHooks: true,
  },
  {
    id: 'lol_aviso',
    nombre: 'League of Legends (Riot Vanguard)',
    descripcion: 'Detección de compatibilidad para juegos con antitrampa a nivel de kernel.',
    compatibleConPuente: false,
    avisoCompatibilidad:
      'No compatible: Riot Vanguard exige un driver de kernel exclusivo de Windows 10/11 y bloquea capas en modo usuario.',
    shimsRequeridos: [],
    featuresRequeridas: [],
    requiereQpc: false,
    requiereNtdllHooks: false,
  },
];

export function calcularAutoconfiguracion(
  perfilesSeleccionados: string[],
  baseOptions: GeneratorOptions
) {
  const activos = PERFILES_PROGRAMAS.filter(
    (p) => perfilesSeleccionados.includes(p.id) && p.compatibleConPuente
  );

  const shimIds = new Set<string>();
  const features = new Set<WindowsSysFeature>([
    'Win32_Foundation',
    'Win32_System_LibraryLoader',
    'Win32_System_Registry',
  ]);

  let useQpc = false;
  let useNtdll = false;

  for (const perfil of activos) {
    perfil.shimsRequeridos.forEach((s) => shimIds.add(s));
    perfil.featuresRequeridas.forEach((f) => features.add(f));
    if (perfil.requiereQpc) useQpc = true;
    if (perfil.requiereNtdllHooks) useNtdll = true;
  }

  const nuevasOpciones: GeneratorOptions = {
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
    shimIds: Array.from(shimIds),
    features: Array.from(features),
    options: nuevasOpciones,
  };
}

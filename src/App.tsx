import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  FileCode,
  FileInput,
  FileText,
  Folder,
  Layers,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  aplicarMejorasContinuas,
  auditarEstadoContinuo,
  ejecutarEnjambreAgentes,
} from './agents/multiAgenteMotor';
import {
  AccionDirectaFeedback,
  CentroControlWin7,
  HallazgoAmenazaItem,
  PerfilHardwareSimulado,
} from './components/CentroControlWin7';
import { CodeViewer } from './components/CodeViewer';
import { CompatibilidadPanel } from './components/CompatibilidadPanel';
import {
  OPCIONES_COMPATIBILIDAD,
  OpcionCompatibilidadConBinding,
} from './data/compatibilidadEs';
import {
  DEFAULT_BLOCKED_PROCESSES,
  DEFAULT_BYPASS_FLAG_PATH,
  DEFAULT_DLL_INSTALL_PATH,
  DEFAULT_REGISTRY_BACKUP_PATH,
  DEFAULT_SANDBOX_ROOT,
  DEFAULT_VIRTUAL_VIEW_ROOT,
  DLL_5_FEATURE_CARGO_TOML,
  FEATURE_CATALOG,
  INITIAL_RAW_CARGO_TOML,
  INITIAL_USER_LIB_RS,
  MINIMAL_2_FEATURE_CARGO_TOML,
  ShimCategory,
  THREE_FEATURE_CARGO_TOML,
  WIN7_SHIM_CATALOG,
  WindowsSysFeature,
} from './data/win7Shims';
import { formatCargoToml, parseCargoToml } from './utils/cargoParser';
import { copyTextSafe } from './utils/clipboard';
import { parseLibRs } from './utils/libRsParser';
import {
  crearDocumentoPerfilesVacio,
  DEFAULT_PERFILES_JSON_PATH,
  escribirPerfilesEnHandle,
  esRutaExcluidaWin7,
  guardarPerfilesEnLocalStorage,
  hayPuenteElectronPerfiles,
  leerPerfilesDesdeHandle,
  leerPerfilesDesdeLocalStorage,
  normalizarDocumentoPerfilesJson,
  normalizarRutaExe,
  parsearPerfilesJsonSeguro,
  PerfilesJsonDoc,
  PerfilProgramaJson,
  serializarPerfilesJson,
  soportaFileSystemAccessApi,
  suscribirBroadcastPerfiles,
} from './utils/perfilesSync';
import {
  generateAgenteLocalRs,
  generateAjustesWin7Rs,
  generateApiShimsRs,
  generateAppSettingsRs,
  generateAuditoriaSeguridadRs,
  generateAutoConfigRs,
  generateBuildRs,
  generateCajaAislamientoRs,
  generateCargoConfig,
  generateDriversDiagRs,
  generateGuardiaEstabilidadRs,
  generateHijosPortalRs,
  generateInstallEnvRs,
  generateInstaladorFuentesRs,
  generateInstalarBat,
  generateLibRs,
  generateModuleDef,
  generateOptimizadorAdaptativoRs,
  generatePerfilHardwareRs,
  generatePropShellBuildRs,
  generatePropShellCargoToml,
  generatePropShellDef,
  generatePropShellLibRs,
  generateRegistryCtlRs,
  generateReparadorVisualRs,
  generateSystemReadinessRs,
  generateVersionBridgeRs,
  generateVistaVirtualRs,
  GeneratorOptions,
} from './utils/rustGenerator';

type WorkspaceTab = 'compatibilidad' | 'manifest' | 'import_lib' | 'shims' | 'artifacts';
type ArtifactFileKey =
  | 'cargo'
  | 'lib'
  | 'guardia_estabilidad'
  | 'version_bridge'
  | 'vista_virtual'
  | 'hijos_portal'
  | 'caja_aislamiento'
  | 'api_shims'
  | 'app_settings'
  | 'install_env'
  | 'auto_config'
  | 'drivers_diag'
  | 'system_readiness'
  | 'optimizador_adaptativo'
  | 'perfil_hardware'
  | 'ajustes_win7'
  | 'auditoria_seguridad'
  | 'reparador_visual'
  | 'instalador_fuentes'
  | 'ctl'
  | 'agente'
  | 'def'
  | 'build'
  | 'config'
  | 'prop_cargo'
  | 'prop_def'
  | 'prop_build'
  | 'prop_lib'
  | 'instalar_bat';
type CrateLayoutMode = 'dll_only' | 'full';

const CATEGORIES: Array<'Todas' | ShimCategory> = [
  'Todas',
  'Sincronización',
  'Tiempo',
  'Hilos',
  'Cargador DLL',
  'Sistema',
  'Seguridad',
];

function triggerTextDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

const INITIAL_PROGRAM_IDS = [
  'python_moderno',
  'java_jdk_moderno',
  'chrome_chromium',
  'steam_cliente',
  'git_vscode_cli',
  'instaladores_modernos',
];

const INITIAL_BASE_OPTIONS: GeneratorOptions = {
  targetArch: 'x86_64',
  includeSizeProfile: true,
  noStd: false,
  includeForwarders: false,
  useQpcPreciseTime: true,
  includeNtdllHookStub: true,
  includeSystemProcessGuard: true,
  includeBypassFlag: true,
  bypassFlagPath: DEFAULT_BYPASS_FLAG_PATH,
  blockedProcesses: DEFAULT_BLOCKED_PROCESSES,
  lockFeaturesToManifest: true,
  includeRegistryCtl: true,
  registryBackupPath: DEFAULT_REGISTRY_BACKUP_PATH,
  dllInstallPath: DEFAULT_DLL_INSTALL_PATH,
  emergencyPauseMode: false,
  enableVirtualView: true,
  virtualViewTarget: 'win10_22h2',
  virtualViewRoot: DEFAULT_VIRTUAL_VIEW_ROOT,
  virtualRedirectResources: true,
  inheritToChildProcesses: true,
  enableInstallerSandbox: true,
  sandboxRoot: DEFAULT_SANDBOX_ROOT,
  sandboxProgramIds: ['instaladores_modernos', 'steam_cliente'],
};

const INITIAL_ORCHESTRATION = ejecutarEnjambreAgentes(INITIAL_PROGRAM_IDS, INITIAL_BASE_OPTIONS);

export default function App() {
  const [rawManifest, setRawManifest] = useState<string>(DLL_5_FEATURE_CARGO_TOML);
  const [userLibRs, setUserLibRs] = useState<string>(INITIAL_USER_LIB_RS);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('compatibilidad');
  const [selectedArtifact, setSelectedArtifact] = useState<ArtifactFileKey>('cargo');

  const parsedManifest = useMemo(() => parseCargoToml(rawManifest), [rawManifest]);
  const parsedUserLib = useMemo(() => parseLibRs(userLibRs), [userLibRs]);

  const [enabledFeatures, setEnabledFeatures] = useState<WindowsSysFeature[]>(
    () => INITIAL_ORCHESTRATION.features
  );

  const [selectedShimIds, setSelectedShimIds] = useState<string[]>(
    () => INITIAL_ORCHESTRATION.shimIds
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | ShimCategory>('Todas');
  const [focusedShimId, setFocusedShimId] = useState<string>('get_system_time_precise');

  const [selectedProgramIds, setSelectedProgramIds] = useState<string[]>(INITIAL_PROGRAM_IDS);
  const [autoPilotoContinuo, setAutoPilotoContinuo] = useState(true);
  const [ultimosCambiosAgentes, setUltimosCambiosAgentes] = useState<string[]>([
    `Agentes activos: ${INITIAL_ORCHESTRATION.shimIds.length} shims Win32, guardia C:\\Windows\\, respaldo previo y pausa disable.flag sincronizados.`,
  ]);

  const [options, setOptions] = useState<GeneratorOptions>(() => INITIAL_ORCHESTRATION.options);

  const [newBlockedProc, setNewBlockedProc] = useState('');
  const [headerCopied, setHeaderCopied] = useState(false);

  // Secciones plegables para mantener una interfaz compacta
  const [showBuildSettings, setShowBuildSettings] = useState(false);
  const [showSecuritySettings, setShowSecuritySettings] = useState(false);
  const [showSafetyPolicy, setShowSafetyPolicy] = useState(false);
  const [crateLayoutMode, setCrateLayoutMode] = useState<CrateLayoutMode>('full');
  const [ultimoFeedback, setUltimoFeedback] = useState<AccionDirectaFeedback | null>(null);
  const [perfilHwPreset, setPerfilHwPreset] = useState<'core2' | 'moderno'>('core2');
  const [optimizacionActiva, setOptimizacionActiva] = useState(false);
  const [reparacionVisualActiva, setReparacionVisualActiva] = useState(false);
  const [chromeGpuDesactivada, setChromeGpuDesactivada] = useState(false);
  const [cerrarChromeControlado, setCerrarChromeControlado] = useState(false);
  const [usarPoliticaHkcuChrome, setUsarPoliticaHkcuChrome] = useState(false);
  const [navegadoresChromiumDetectados, setNavegadoresChromiumDetectados] = useState<
    Array<{ id: string; nombre: string; ruta: string }>
  >([]);
  const [avOficialDetectado, setAvOficialDetectado] = useState(
    'Listo para sondeo (MSE / Defender / MRT.exe)'
  );
  const [hallazgosAmenazas, setHallazgosAmenazas] = useState<HallazgoAmenazaItem[]>([]);

  const esDesktopElectron = hayPuenteElectronPerfiles();
  const soportaVincularArchivo = soportaFileSystemAccessApi();
  const fileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const lastFileMtimeRef = useRef<number>(0);

  const [perfilesJsonDoc, setPerfilesJsonDoc] = useState<PerfilesJsonDoc>(() =>
    esDesktopElectron ? crearDocumentoPerfilesVacio() : leerPerfilesDesdeLocalStorage()
  );
  const [perfilesJsonRuta, setPerfilesJsonRuta] = useState<string>(DEFAULT_PERFILES_JSON_PATH);
  const [perfilesJsonOrigen, setPerfilesJsonOrigen] = useState<string>(
    esDesktopElectron ? 'Electron IPC + fs.watch' : 'LocalStorage / Navegador'
  );
  const [perfilesJsonError, setPerfilesJsonError] = useState<string | null>(null);
  const [perfilesUltimaSyncMs, setPerfilesUltimaSyncMs] = useState<number>(() => Date.now());
  const [archivoVinculadoNombre, setArchivoVinculadoNombre] = useState<string | null>(null);

  const activeShims = useMemo(
    () =>
      selectedShimIds
        .map((id) => WIN7_SHIM_CATALOG.find((s) => s.id === id))
        .filter((s): s is (typeof WIN7_SHIM_CATALOG)[number] => Boolean(s)),
    [selectedShimIds]
  );

  const requiredByActiveShims = useMemo(() => {
    const req = new Set<WindowsSysFeature>();
    for (const shim of activeShims) {
      for (const feat of shim.requiredFeatures) {
        req.add(feat);
      }
    }
    if (
      options.useQpcPreciseTime &&
      selectedShimIds.includes('get_system_time_precise')
    ) {
      req.add('Win32_System_Performance');
    }
    if (options.includeNtdllHookStub || options.includeSystemProcessGuard) {
      req.add('Win32_System_LibraryLoader');
    }
    return req;
  }, [
    activeShims,
    options.useQpcPreciseTime,
    options.includeNtdllHookStub,
    options.includeSystemProcessGuard,
    selectedShimIds,
  ]);

  const effectiveFeatures = useMemo(() => {
    if (options.lockFeaturesToManifest) {
      return enabledFeatures;
    }
    const combined = new Set<WindowsSysFeature>(enabledFeatures);
    requiredByActiveShims.forEach((f) => combined.add(f));
    return Array.from(combined);
  }, [enabledFeatures, requiredByActiveShims, options.lockFeaturesToManifest]);

  const compilableActiveShims = useMemo(
    () =>
      activeShims.filter(
        (s) =>
          effectiveFeatures.includes('Win32_System_Threading') ||
          !s.requiredFeatures.includes('Win32_System_Threading')
      ),
    [activeShims, effectiveFeatures]
  );

  const auditoriaContinua = useMemo(
    () =>
      auditarEstadoContinuo({
        idsSeleccionados: selectedProgramIds,
        manifest: parsedManifest,
        parsedUserLib,
        activeShimIds: selectedShimIds,
        enabledFeatures: effectiveFeatures,
        options,
        crateLayoutMode,
      }),
    [
      selectedProgramIds,
      parsedManifest,
      parsedUserLib,
      selectedShimIds,
      effectiveFeatures,
      options,
      crateLayoutMode,
    ]
  );

  // Supervisión continua: si el piloto automático está activo y se detecta
  // una desprotección crítica (procesos vitales o C:\Windows\), la repara proactivamente.
  useEffect(() => {
    if (!autoPilotoContinuo || auditoriaContinua.alertasCriticas === 0) {
      return;
    }
    const mejora = aplicarMejorasContinuas({
      idsSeleccionados: selectedProgramIds,
      manifest: parsedManifest,
      parsedUserLib,
      activeShimIds: selectedShimIds,
      enabledFeatures: effectiveFeatures,
      options,
      crateLayoutMode,
    });
    setSelectedShimIds(mejora.shimIds);
    setEnabledFeatures(mejora.features);
    setOptions(mejora.options);
    setCrateLayoutMode(mejora.crateLayoutMode);
    setUltimosCambiosAgentes(mejora.cambiosAplicadosEs);
  }, [
    autoPilotoContinuo,
    auditoriaContinua.alertasCriticas,
    selectedProgramIds,
    parsedManifest,
    parsedUserLib,
    selectedShimIds,
    effectiveFeatures,
    options,
    crateLayoutMode,
  ]);

  const includeCtlInOutput = crateLayoutMode === 'full' && options.includeRegistryCtl;

  const formattedCargoToml = useMemo(() => {
    const manifestFeatures = new Set<WindowsSysFeature>(effectiveFeatures);
    if (
      !options.noStd &&
      (options.enableVirtualView ||
        options.inheritToChildProcesses ||
        options.enableInstallerSandbox)
    ) {
      manifestFeatures.add('Win32_System_Registry');
      manifestFeatures.add('Win32_Storage_FileSystem');
      manifestFeatures.add('Win32_System_SystemInformation');
    }
    if (includeCtlInOutput) {
      manifestFeatures.add('Win32_Devices_DeviceAndDriverInstallation');
      manifestFeatures.add('Win32_System_Registry');
      manifestFeatures.add('Win32_System_SystemInformation');
      manifestFeatures.add('Win32_System_Diagnostics_ToolHelp');
      manifestFeatures.add('Win32_Security');
      manifestFeatures.add('Win32_Storage_FileSystem');
      manifestFeatures.add('Win32_Graphics_Gdi');
      manifestFeatures.add('Win32_UI_WindowsAndMessaging');
    }

    return formatCargoToml(
      parsedManifest,
      Array.from(manifestFeatures),
      options.includeSizeProfile,
      includeCtlInOutput
    );
  }, [
    parsedManifest,
    effectiveFeatures,
    options.includeSizeProfile,
    options.noStd,
    options.enableVirtualView,
    options.inheritToChildProcesses,
    options.enableInstallerSandbox,
    includeCtlInOutput,
  ]);

  const generatedFiles = useMemo(() => {
    const base: Partial<
      Record<ArtifactFileKey, { filename: string; subtitle: string; content: string }>
    > = {
      cargo: {
        filename: 'Cargo.toml',
        subtitle: `Manifiesto del crate · windows-sys ${parsedManifest.windowsSysVersion}`,
        content: formattedCargoToml,
      },
      def: {
        filename: `${parsedManifest.packageName}.def`,
        subtitle: options.includeForwarders
          ? 'Tabla de exportación DLL con forwarders hacia kernel32'
          : 'Tabla de definición de exportaciones DLL (incluye conectores)',
        content: generateModuleDef(
          parsedManifest,
          compilableActiveShims,
          options.includeForwarders,
          options.noStd
        ),
      },
      lib: {
        filename: 'src/lib.rs',
        subtitle: options.noStd
          ? `${compilableActiveShims.length} exportaciones Win32 cdylib · no_std`
          : `Entrada cdylib modular (guardia + version_bridge + vista_virtual + caja_aislamiento + hijos_portal + api_shims)`,
        content: generateLibRs(compilableActiveShims, effectiveFeatures, options),
      },
    };

    if (!options.noStd) {
      base.guardia_estabilidad = {
        filename: 'src/guardia_estabilidad.rs',
        subtitle:
          'Exclusión C:\\Windows\\, procesos críticos, antitrampas kernel, disable.flag y bridge.log',
        content: generateGuardiaEstabilidadRs(options),
      };
      base.version_bridge = {
        filename: 'src/version_bridge.rs',
        subtitle:
          'Conector Identidad/Versión (HKCU Apps, Vista Virtual Win10/11 y lectura PEB)',
        content: generateVersionBridgeRs(options),
      };
      base.vista_virtual = {
        filename: 'src/vista_virtual.rs',
        subtitle:
          'Vista Virtual en modo usuario: RtlGetVersion, GetVersionExW, Registro CurrentVersion y espejo seguro',
        content: generateVistaVirtualRs(options),
      };
      base.hijos_portal = {
        filename: 'src/hijos_portal.rs',
        subtitle:
          'Herencia a procesos hijos (CreateProcessW / CreateProcessAsUserW) con chequeo WOW64 y exclusiones',
        content: generateHijosPortalRs(options),
      };
      base.caja_aislamiento = {
        filename: 'src/caja_aislamiento.rs',
        subtitle:
          'Caja de Aislamiento para instaladores (caja\\<proceso>, Temp/AppData/Work y CreateDirectoryW)',
        content: generateCajaAislamientoRs(options),
      };
      base.api_shims = {
        filename: 'src/api_shims.rs',
        subtitle: `${compilableActiveShims.filter((s) => s.id !== 'rtl_get_version' && s.id !== 'get_version_ex_w').length} APIs modernas Win7 (QPC, Thread, DPI, PathCch, Futex, VirtualMemory)`,
        content: generateApiShimsRs(compilableActiveShims, effectiveFeatures, options),
      };
    }

    if (includeCtlInOutput) {
      base.ctl = {
        filename: `src/bin/${parsedManifest.packageName}_ctl.rs`,
        subtitle: `Instalador global AppInit_DLLs y restauración (${
          options.targetArch === 'i686' ? 'vista WOW64 32 bits' : 'vista 64 bits'
        })`,
        content: generateRegistryCtlRs(parsedManifest, options),
      };
      base.agente = {
        filename: 'src/bin/win7_agente_local.rs',
        subtitle:
          'Agente CLI local: diagnostico, base-lista, drivers, respaldo-drivers, autoconfig, activar y restaurar',
        content: generateAgenteLocalRs(parsedManifest, options),
      };
    }

    if (crateLayoutMode === 'full') {
      base.app_settings = {
        filename: 'src/app_settings.rs',
        subtitle: 'Almacén en HKCU\\Software\\Win7Bridge\\Apps para ajustes por ejecutable',
        content: generateAppSettingsRs(),
      };
      base.install_env = {
        filename: 'src/install_env.rs',
        subtitle:
          'Privilegios Admin, rutas Program Files/Archivos de programa y control seguro de carpetas ocultas',
        content: generateInstallEnvRs(parsedManifest, options),
      };
      base.auto_config = {
        filename: 'src/auto_config.rs',
        subtitle:
          'Escáner automático (Python, Java, Node.js, Chrome/Edge, Steam, Git/VS Code y exclusión Vanguard)',
        content: generateAutoConfigRs(),
      };
      base.drivers_diag = {
        filename: 'src/drivers_diag.rs',
        subtitle:
          'Diagnóstico PnP de hardware/drivers (código 28/52, VGA genérico, rutas oficiales y respaldo)',
        content: generateDriversDiagRs(),
      };
      base.system_readiness = {
        filename: 'src/system_readiness.rs',
        subtitle:
          'Reporte Base Lista (Win7 SP1 x64, RAM/disco, TLS 1.2, UCRT, VC++, capa y respaldos)',
        content: generateSystemReadinessRs(parsedManifest, options),
      };
      base.optimizador_adaptativo = {
        filename: 'src/optimizador_adaptativo.rs',
        subtitle:
          'Módulo Auto-Optimización y Guardia del Sistema (orquestador de hardware, ajustes y amenazas)',
        content: generateOptimizadorAdaptativoRs(),
      };
      base.perfil_hardware = {
        filename: 'src/perfil_hardware.rs',
        subtitle:
          'Detección dinámica CPU/RAM/AC/arquitectura (Core2 Duo ligero vs 4+ núcleos equilibrado)',
        content: generatePerfilHardwareRs(options),
      };
      base.ajustes_win7 = {
        filename: 'src/ajustes_win7.rs',
        subtitle:
          'Respaldo previo en backups\\, powercfg, bcdedit/paginación, efectos visuales y limpieza Temp segura',
        content: generateAjustesWin7Rs(),
      };
      base.auditoria_seguridad = {
        filename: 'src/auditoria_seguridad.rs',
        subtitle:
          'Escáner de integridad (Run/Startup/Tareas/Procesos + WinVerifyTrust), cuarentena y MSE/Defender/MRT',
        content: generateAuditoriaSeguridadRs(),
      };
      base.reparador_visual = {
        filename: 'src/reparador_visual.rs',
        subtitle:
          'Reparador de Fuentes, Símbolos (□) y GPU Chromium/Electron con respaldo FontLink\\SystemLink',
        content: generateReparadorVisualRs(),
      };
      base.instalador_fuentes = {
        filename: 'src/instalador_fuentes.rs',
        subtitle:
          'Auto-instalación y enlace NotoColorEmoji / NotoSansSymbols2 con respaldo fontlink_backup.reg',
        content: generateInstaladorFuentesRs(),
      };
      base.build = {
        filename: 'build.rs',
        subtitle: 'Script del enlazador MSVC (/DEF) y subsistema Windows 7 (6.01)',
        content: generateBuildRs(parsedManifest),
      };
      base.config = {
        filename: '.cargo/config.toml',
        subtitle: `CRT estático y banderas ASLR/DEP para ${options.targetArch}-pc-windows-msvc`,
        content: generateCargoConfig(options),
      };
      base.prop_cargo = {
        filename: 'win7_prop_shell/Cargo.toml',
        subtitle: 'Manifiesto de la extensión COM para pestaña en Propiedades de .exe',
        content: generatePropShellCargoToml(options),
      };
      base.prop_def = {
        filename: 'win7_prop_shell/win7_prop_shell.def',
        subtitle: 'Exportaciones COM estándar (DllGetClassObject, DllRegisterServer)',
        content: generatePropShellDef(),
      };
      base.prop_build = {
        filename: 'win7_prop_shell/build.rs',
        subtitle: 'Enlazador /DEF y subsistema Windows 7 para win7_prop_shell.dll',
        content: generatePropShellBuildRs(),
      };
      base.prop_lib = {
        filename: 'win7_prop_shell/src/lib.rs',
        subtitle: 'Extensión Shell COM (IShellExtInit + IShellPropSheetExt) en Propiedades de .exe',
        content: generatePropShellLibRs(parsedManifest, options),
      };
      base.instalar_bat = {
        filename: 'instalar_win7_bridge.bat',
        subtitle:
          'Instalador seguro en Program Files / Archivos de programa con ACLs no destructivas y registro COM',
        content: generateInstalarBat(parsedManifest, options),
      };
    }

    return base as Record<
      ArtifactFileKey,
      { filename: string; subtitle: string; content: string }
    >;
  }, [
    parsedManifest,
    formattedCargoToml,
    compilableActiveShims,
    effectiveFeatures,
    options,
    includeCtlInOutput,
    crateLayoutMode,
  ]);

  const filteredShims = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return WIN7_SHIM_CATALOG.filter((shim) => {
      const matchesCategory = categoryFilter === 'Todas' || shim.category === categoryFilter;
      const matchesQuery =
        !q ||
        shim.exportName.toLowerCase().includes(q) ||
        shim.apiSet.toLowerCase().includes(q) ||
        shim.sourceDll.toLowerCase().includes(q) ||
        shim.description.toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [searchQuery, categoryFilter]);

  const focusedShim = useMemo(
    () => WIN7_SHIM_CATALOG.find((s) => s.id === focusedShimId) ?? WIN7_SHIM_CATALOG[0],
    [focusedShimId]
  );

  const handleRawManifestChange = (value: string) => {
    setRawManifest(value);
    const reparsed = parseCargoToml(value);
    setEnabledFeatures(reparsed.features);
    setOptions((prev) => ({
      ...prev,
      includeRegistryCtl: reparsed.features.includes('Win32_System_Registry'),
    }));
  };

  const handleResetManifest = () => {
    handleRawManifestChange(INITIAL_RAW_CARGO_TOML);
  };

  const handleApplyFormattedToInput = () => {
    setRawManifest(formattedCargoToml);
  };

  const handleSyncFromUserLib = (onlyImportedExports: boolean) => {
    const matchedIds = WIN7_SHIM_CATALOG.filter((s) =>
      parsedUserLib.exports.includes(s.exportName)
    ).map((s) => s.id);

    if (onlyImportedExports && matchedIds.length > 0) {
      setSelectedShimIds(matchedIds);
    } else if (matchedIds.length > 0) {
      setSelectedShimIds((prev) => Array.from(new Set([...prev, ...matchedIds])));
    }

    setOptions((prev) => ({
      ...prev,
      useQpcPreciseTime: true,
      includeNtdllHookStub: parsedUserLib.hasNtdllHookIntent || prev.includeNtdllHookStub,
      includeSystemProcessGuard:
        parsedUserLib.hasSystemProcessGuard || prev.includeSystemProcessGuard,
      includeBypassFlag: parsedUserLib.hasBypassFlag || prev.includeBypassFlag,
      bypassFlagPath: parsedUserLib.bypassFlagPath || prev.bypassFlagPath,
      blockedProcesses:
        parsedUserLib.blockedProcesses.length > 0
          ? parsedUserLib.blockedProcesses
          : prev.blockedProcesses,
    }));

    setEnabledFeatures((prev) => {
      if (options.lockFeaturesToManifest) {
        return prev;
      }
      return Array.from(
        new Set<WindowsSysFeature>([
          ...prev,
          ...parsedUserLib.detectedFeatures,
          'Win32_System_Performance',
          'Win32_System_Memory',
        ])
      );
    });

    setSelectedArtifact('lib');
    setActiveTab('artifacts');
  };

  const handleAddBlockedProcess = () => {
    const clean = newBlockedProc.trim().toLowerCase();
    if (!clean) return;
    setOptions((prev) => ({
      ...prev,
      blockedProcesses: prev.blockedProcesses.includes(clean)
        ? prev.blockedProcesses
        : [...prev.blockedProcesses, clean],
    }));
    setNewBlockedProc('');
  };

  const handleRemoveBlockedProcess = (proc: string) => {
    setOptions((prev) => ({
      ...prev,
      blockedProcesses: prev.blockedProcesses.filter((p) => p !== proc),
    }));
  };

  const toggleFeature = (feat: WindowsSysFeature) => {
    setEnabledFeatures((prev) =>
      prev.includes(feat) ? prev.filter((item) => item !== feat) : [...prev, feat]
    );
  };

  const toggleShim = (id: string) => {
    setSelectedShimIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const isCompatOptionActive = useCallback(
    (opt: OpcionCompatibilidadConBinding) => {
      const shimOk = opt.shimId
        ? selectedShimIds.includes(opt.shimId) &&
          (opt.shimId !== 'wait_on_address' ||
            effectiveFeatures.includes('Win32_System_Threading'))
        : true;
      const flagOk = opt.generatorFlag ? Boolean(options[opt.generatorFlag]) : true;
      return shimOk && flagOk;
    },
    [selectedShimIds, effectiveFeatures, options]
  );

  const handleToggleCompatOption = useCallback(
    (opt: OpcionCompatibilidadConBinding) => {
      const currentlyActive = isCompatOptionActive(opt);
      const nextActive = !currentlyActive;

      if (opt.shimId) {
        if (opt.shimId === 'wait_on_address') {
          const futexIds = ['wait_on_address', 'wake_by_address_single', 'wake_by_address_all'];
          setSelectedShimIds((prev) =>
            nextActive
              ? Array.from(new Set([...prev, ...futexIds]))
              : prev.filter((id) => !futexIds.includes(id))
          );
          if (nextActive) {
            setEnabledFeatures((prev) =>
              prev.includes('Win32_System_Threading') ? prev : [...prev, 'Win32_System_Threading']
            );
          }
        } else {
          setSelectedShimIds((prev) =>
            nextActive
              ? prev.includes(opt.shimId!)
                ? prev
                : [...prev, opt.shimId!]
              : prev.filter((id) => id !== opt.shimId)
          );
        }
      }

      if (opt.generatorFlag) {
        const flag = opt.generatorFlag;
        setOptions((prev) => ({
          ...prev,
          [flag]: nextActive,
        }));
        if (flag === 'includeRegistryCtl') {
          setEnabledFeatures((prev) =>
            nextActive
              ? prev.includes('Win32_System_Registry')
                ? prev
                : [...prev, 'Win32_System_Registry']
              : prev.filter((f) => f !== 'Win32_System_Registry')
          );
        }
      }
    },
    [isCompatOptionActive]
  );

  const handleResetCompatDefaults = useCallback(() => {
    const defaultShims = OPCIONES_COMPATIBILIDAD.filter(
      (o) => o.activadaPorDefecto && o.shimId
    ).map((o) => o.shimId!);
    setSelectedShimIds(defaultShims);
    setOptions((prev) => ({
      ...prev,
      includeNtdllHookStub: true,
      useQpcPreciseTime: true,
      includeSystemProcessGuard: true,
      includeBypassFlag: true,
      includeRegistryCtl: true,
      enableVirtualView: true,
      virtualRedirectResources: true,
      inheritToChildProcesses: true,
      virtualViewRoot: prev.virtualViewRoot.trim() || DEFAULT_VIRTUAL_VIEW_ROOT,
    }));
    setEnabledFeatures((prev) =>
      Array.from(
        new Set<WindowsSysFeature>([
          ...prev.filter((f) => f !== 'Win32_System_Threading'),
          'Win32_Foundation',
          'Win32_System_LibraryLoader',
          'Win32_System_Registry',
        ])
      )
    );
  }, []);

  const handleApplyRecommendedCompat = useCallback(() => {
    const recommendedShims = OPCIONES_COMPATIBILIDAD.filter(
      (o) => o.recomendada && o.shimId
    ).map((o) => o.shimId!);
    setSelectedShimIds(recommendedShims);
    setOptions((prev) => ({
      ...prev,
      includeNtdllHookStub: true,
      useQpcPreciseTime: true,
      includeSystemProcessGuard: true,
      includeBypassFlag: true,
      includeRegistryCtl: true,
      enableVirtualView: true,
      virtualRedirectResources: true,
      inheritToChildProcesses: true,
      virtualViewRoot: prev.virtualViewRoot.trim() || DEFAULT_VIRTUAL_VIEW_ROOT,
    }));
    setEnabledFeatures((prev) =>
      Array.from(
        new Set<WindowsSysFeature>([
          ...prev.filter((f) => f !== 'Win32_System_Threading'),
          'Win32_Foundation',
          'Win32_System_LibraryLoader',
          'Win32_System_Registry',
        ])
      )
    );
  }, []);

  const handleActivateAllCompat = useCallback(() => {
    const allShims = new Set<string>(
      OPCIONES_COMPATIBILIDAD.filter((o) => o.shimId).map((o) => o.shimId!)
    );
    allShims.add('wake_by_address_single');
    allShims.add('wake_by_address_all');
    setSelectedShimIds(Array.from(allShims));
    setOptions((prev) => ({
      ...prev,
      includeNtdllHookStub: true,
      useQpcPreciseTime: true,
      includeSystemProcessGuard: true,
      includeBypassFlag: true,
      includeRegistryCtl: true,
      enableVirtualView: true,
      virtualRedirectResources: true,
      inheritToChildProcesses: true,
      virtualViewRoot: prev.virtualViewRoot.trim() || DEFAULT_VIRTUAL_VIEW_ROOT,
    }));
    setEnabledFeatures((prev) =>
      Array.from(
        new Set<WindowsSysFeature>([
          ...prev,
          'Win32_Foundation',
          'Win32_System_LibraryLoader',
          'Win32_System_Threading',
          'Win32_System_Registry',
        ])
      )
    );
  }, []);

  const handleToggleProgram = useCallback(
    (progId: string) => {
      const nextIds = selectedProgramIds.includes(progId)
        ? selectedProgramIds.filter((id) => id !== progId)
        : [...selectedProgramIds, progId];

      setSelectedProgramIds(nextIds);

      if (autoPilotoContinuo) {
        const res = ejecutarEnjambreAgentes(nextIds, options);
        setSelectedShimIds(res.shimIds);
        setEnabledFeatures(res.features);
        setOptions(res.options);
        setCrateLayoutMode('full');
        setUltimosCambiosAgentes(
          res.cambiosResumenEs.length > 0
            ? res.cambiosResumenEs
            : [
                `Agentes sincronizados tras actualizar programas (${res.shimIds.length} shims y ${res.features.length} features).`,
              ]
        );
      }
    },
    [selectedProgramIds, autoPilotoContinuo, options]
  );

  const handleRepararAhora = useCallback(() => {
    const mejora = aplicarMejorasContinuas({
      idsSeleccionados: selectedProgramIds,
      manifest: parsedManifest,
      parsedUserLib,
      activeShimIds: selectedShimIds,
      enabledFeatures: effectiveFeatures,
      options,
      crateLayoutMode,
    });
    setSelectedShimIds(mejora.shimIds);
    setEnabledFeatures(mejora.features);
    setOptions(mejora.options);
    setCrateLayoutMode(mejora.crateLayoutMode);
    setUltimosCambiosAgentes(mejora.cambiosAplicadosEs);
  }, [
    selectedProgramIds,
    parsedManifest,
    parsedUserLib,
    selectedShimIds,
    effectiveFeatures,
    options,
    crateLayoutMode,
  ]);

  const handleToggleAutoPiloto = useCallback(() => {
    const next = !autoPilotoContinuo;
    setAutoPilotoContinuo(next);

    if (next) {
      const mejora = aplicarMejorasContinuas({
        idsSeleccionados: selectedProgramIds,
        manifest: parsedManifest,
        parsedUserLib,
        activeShimIds: selectedShimIds,
        enabledFeatures: effectiveFeatures,
        options,
        crateLayoutMode,
      });
      setSelectedShimIds(mejora.shimIds);
      setEnabledFeatures(mejora.features);
      setOptions(mejora.options);
      setCrateLayoutMode(mejora.crateLayoutMode);
      setUltimosCambiosAgentes(mejora.cambiosAplicadosEs);
    }
  }, [
    autoPilotoContinuo,
    selectedProgramIds,
    parsedManifest,
    parsedUserLib,
    selectedShimIds,
    effectiveFeatures,
    options,
    crateLayoutMode,
  ]);

  const handleToggleEmergencyPause = useCallback(() => {
    const nextPaused = !options.emergencyPauseMode;
    setOptions((prev) => ({
      ...prev,
      includeBypassFlag: true,
      includeSystemProcessGuard: true,
      emergencyPauseMode: nextPaused,
    }));
    setUltimosCambiosAgentes([
      nextPaused
        ? `Interruptor en APAGADO: el paquete creará ${options.bypassFlagPath} para iniciar sin parches.`
        : 'Interruptor en ENCENDIDO: la capa Win32 queda lista para actuar al instalar.',
    ]);
    setUltimoFeedback({
      tipo: 'interruptor',
      titulo: nextPaused
        ? 'Interruptor maestro cambiado a APAGADO (disable.flag)'
        : 'Interruptor maestro cambiado a ENCENDIDO',
      detalle: nextPaused
        ? `Los conectores detectan ${options.bypassFlagPath} al instante y devuelven comportamiento nativo de Windows 7 sin desinstalar.`
        : 'Los conectores version_bridge, api_shims y guardia_estabilidad quedan habilitados para las aplicaciones configuradas.',
      batNombre: nextPaused ? 'pausar_win7_bridge.bat' : 'reanudar_win7_bridge.bat',
      batContenido: nextPaused
        ? `@echo off\nnet session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process '%~f0' -Verb RunAs" & exit /b)\nif not exist "C:\\ProgramData\\Win7Bridge" mkdir "C:\\ProgramData\\Win7Bridge"\necho 1 > "${options.bypassFlagPath}"\nif exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" pausar\necho [OK] Win7 Bridge en PAUSA (APAGADO).\npause\n`
        : `@echo off\nnet session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process '%~f0' -Verb RunAs" & exit /b)\nif exist "${options.bypassFlagPath}" del /F /Q "${options.bypassFlagPath}"\nif exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" reanudar\necho [OK] Win7 Bridge REANUDADO (ENCENDIDO).\npause\n`,
    });
  }, [options.emergencyPauseMode, options.bypassFlagPath]);

  const handleAceptarActivar = useCallback(() => {
    const mejora = aplicarMejorasContinuas({
      idsSeleccionados: selectedProgramIds,
      manifest: parsedManifest,
      parsedUserLib,
      activeShimIds: selectedShimIds,
      enabledFeatures: effectiveFeatures,
      options: {
        ...options,
        emergencyPauseMode: false,
        includeRegistryCtl: true,
        includeBypassFlag: true,
        includeSystemProcessGuard: true,
      },
      crateLayoutMode: 'full',
    });
    const nextOptions: GeneratorOptions = {
      ...mejora.options,
      emergencyPauseMode: false,
    };
    setSelectedShimIds(mejora.shimIds);
    setEnabledFeatures(mejora.features);
    setOptions(nextOptions);
    setCrateLayoutMode('full');
    setUltimosCambiosAgentes([
      `Paquete activado: ${mejora.shimIds.length} shims Win32, conectores modulares y guardia de C:\\Windows\\ listos.`,
      ...mejora.cambiosAplicadosEs,
    ]);
    setUltimoFeedback({
      tipo: 'activar',
      titulo: 'Configuración aceptada y activada en el paquete Rust',
      detalle: `Se generaron ${mejora.shimIds.length} shims y los 3 conectores modulares con el interruptor maestro en ENCENDIDO. Descarga activar_win7_bridge.bat para aplicarlo en tu equipo.`,
      batNombre: 'activar_win7_bridge.bat',
      batContenido: `@echo off
setlocal EnableExtensions
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)
if exist "${nextOptions.bypassFlagPath}" del /F /Q "${nextOptions.bypassFlagPath}" >nul 2>&1
if exist "%~dp0instalar_win7_bridge.bat" (
    call "%~dp0instalar_win7_bridge.bat" /silencioso
)
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" reanudar
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" activar "${nextOptions.dllInstallPath}"
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" reanudar
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" activar "${nextOptions.dllInstallPath}"
) else (
    echo [Aviso] Ejecuta primero instalar_win7_bridge.bat en la carpeta del paquete compilado.
)
pause
`,
    });
  }, [
    selectedProgramIds,
    parsedManifest,
    parsedUserLib,
    selectedShimIds,
    effectiveFeatures,
    options,
  ]);

  const handleDenegarRevertir = useCallback(() => {
    setOptions((prev) => ({
      ...prev,
      emergencyPauseMode: true,
      includeBypassFlag: true,
      includeSystemProcessGuard: true,
      blockedProcesses: Array.from(
        new Set([...DEFAULT_BLOCKED_PROCESSES, ...prev.blockedProcesses])
      ),
    }));
    setUltimosCambiosAgentes([
      `Reversión segura activada: pausa ${options.bypassFlagPath} habilitada y procesos del sistema blindados.`,
    ]);
    setUltimoFeedback({
      tipo: 'revertir',
      titulo: 'Modo APAGADO y plan de reversión inmediata activados',
      detalle: `Se estableció disable.flag en la configuración y se preparó revertir_win7_bridge.bat para pausar el puente y restaurar AppInit_DLLs desde ${options.registryBackupPath}.`,
      batNombre: 'revertir_win7_bridge.bat',
      batContenido: `@echo off
setlocal EnableExtensions
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)
if not exist "C:\\ProgramData\\Win7Bridge" mkdir "C:\\ProgramData\\Win7Bridge" >nul 2>&1
echo 1 > "${options.bypassFlagPath}"
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" pausar
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" restaurar
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" pausar
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" restaurar
) else (
    echo [OK] Bandera de pausa escrita en "${options.bypassFlagPath}".
)
pause
`,
    });
  }, [options.bypassFlagPath, options.registryBackupPath]);

  const handleEscanearPc = useCallback(() => {
    const res = ejecutarEnjambreAgentes(selectedProgramIds, options);
    setSelectedShimIds(res.shimIds);
    setEnabledFeatures(res.features);
    setOptions(res.options);
    setCrateLayoutMode('full');
    const bloqueadosTexto =
      res.programasBloqueados.length > 0
        ? ` Excluidos por antitrampa kernel: ${res.programasBloqueados.join(', ')}.`
        : '';
    setUltimosCambiosAgentes([
      `Escaneo de entorno completado: ${res.shimIds.length} shims Win32 sincronizados.${bloqueadosTexto}`,
      ...res.cambiosResumenEs,
    ]);
    setUltimoFeedback({
      tipo: 'escanear',
      titulo: `Escaneo de compatibilidad completado (${res.shimIds.length} shims)`,
      detalle: `Se analizaron ${selectedProgramIds.length} categorías de programas en modo usuario.${bloqueadosTexto} Descarga escanear_pc_win7.bat para detectar ejecutables reales en tu PC y guardar sus perfiles.`,
      batNombre: 'escanear_pc_win7.bat',
      batContenido: `@echo off
setlocal EnableExtensions
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" auto
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" listar
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" auto
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" listar
) else (
    echo [Aviso] Instala primero Win7 Bridge con instalar_win7_bridge.bat.
)
pause
`,
    });
  }, [selectedProgramIds, options]);

  const handleDiagnosticoRespaldo = useCallback(() => {
    const mejora = aplicarMejorasContinuas({
      idsSeleccionados: selectedProgramIds,
      manifest: parsedManifest,
      parsedUserLib,
      activeShimIds: selectedShimIds,
      enabledFeatures: effectiveFeatures,
      options,
      crateLayoutMode,
    });
    setSelectedShimIds(mejora.shimIds);
    setEnabledFeatures(mejora.features);
    setOptions(mejora.options);
    setCrateLayoutMode('full');
    setUltimosCambiosAgentes([
      'Módulos drivers_diag.rs y system_readiness.rs verificados con respaldo previo de drivers y Registro.',
      ...mejora.cambiosAplicadosEs,
    ]);
    setUltimoFeedback({
      tipo: 'diagnostico',
      titulo: 'Diagnóstico Base Lista + respaldo de drivers y Registro listos',
      detalle: `Verificación completa de Windows 7 SP1 x64, TLS 1.2, UCRT, VC++, estado PnP de controladores y respaldo en ${mejora.options.registryBackupPath}. Descarga diagnostico_respaldo_win7.bat para ejecutarlo directo.`,
      batNombre: 'diagnostico_respaldo_win7.bat',
      batContenido: `@echo off
setlocal EnableExtensions
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" respaldo-drivers
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" base-lista
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" drivers
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" vista-virtual
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" respaldo-drivers
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" base-lista
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" drivers
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" vista-virtual
) else (
    echo [Aviso] Instala primero Win7 Bridge con instalar_win7_bridge.bat.
)
pause
`,
    });
  }, [
    selectedProgramIds,
    parsedManifest,
    parsedUserLib,
    selectedShimIds,
    effectiveFeatures,
    options,
    crateLayoutMode,
  ]);

  const perfilHardwareActual = useMemo<PerfilHardwareSimulado>(() => {
    const hwCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
    if (perfilHwPreset === 'core2') {
      return {
        etiqueta: 'Core2 Duo / Legado',
        nucleosFisicos: 2,
        nucleosLogicos: Math.min(2, hwCores || 2),
        ramGb: 4,
        arquitectura: options.targetArch === 'i686' ? 'x86 (32-bit)' : 'x64 (64-bit)',
        enCorrienteAc: true,
        modoCalculado: 'RendimientoMaximoLigero',
        resumenEs:
          'Prioriza ciclos de CPU, reduce animaciones pesadas de escritorio y activa Alto rendimiento en corriente AC.',
      };
    }
    return {
      etiqueta: 'Multinúcleo / >8 GB',
      nucleosFisicos: 4,
      nucleosLogicos: Math.max(4, hwCores || 4),
      ramGb: 16,
      arquitectura: options.targetArch === 'i686' ? 'x86 (32-bit)' : 'x64 (64-bit)',
      enCorrienteAc: true,
      modoCalculado: 'EquilibradoMultitarea',
      resumenEs:
        'Conserva la fluidez visual y multitarea sin recortes agresivos manteniendo energía en Alto rendimiento en AC.',
    };
  }, [perfilHwPreset, options.targetArch]);

  const handleOptimizarMaxAuto = useCallback(() => {
    const mejora = aplicarMejorasContinuas({
      idsSeleccionados: selectedProgramIds,
      manifest: parsedManifest,
      parsedUserLib,
      activeShimIds: selectedShimIds,
      enabledFeatures: effectiveFeatures,
      options,
      crateLayoutMode,
    });
    setSelectedShimIds(mejora.shimIds);
    setEnabledFeatures(mejora.features);
    setOptions(mejora.options);
    setCrateLayoutMode('full');
    setOptimizacionActiva(true);
    setUltimosCambiosAgentes([
      `Auto-Optimización preparada (${perfilHardwareActual.modoCalculado}): respaldo en C:\\Program Files\\Win7Bridge\\backups\\ y registro en optimizacion.log.`,
    ]);
    setUltimoFeedback({
      tipo: 'optimizar',
      titulo: 'Auto-Optimización Adaptativa lista para Windows 7',
      detalle: `Se generaron perfil_hardware.rs y ajustes_win7.rs (${perfilHardwareActual.etiqueta}). Exporta respaldo de Registro y plan de energía antes de aplicar cambios y limpia solo temporales seguros sin tocar servicios esenciales ni System32.`,
      batNombre: 'optimizar_win7_auto.bat',
      batContenido: `@echo off
setlocal EnableExtensions
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" perfil-hw
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" optimizar
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" perfil-hw
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" optimizar
) else (
    echo [Aviso] Instala primero Win7 Bridge con instalar_win7_bridge.bat.
)
pause
`,
    });
  }, [
    selectedProgramIds,
    parsedManifest,
    parsedUserLib,
    selectedShimIds,
    effectiveFeatures,
    options,
    crateLayoutMode,
    perfilHardwareActual,
  ]);

  const handleEscanearAmenazas = useCallback(() => {
    setCrateLayoutMode('full');
    setAvOficialDetectado('Microsoft Security Essentials / Defender / MRT.exe (listo en agente)');
    setHallazgosAmenazas([
      {
        id: 'sample_run_temp',
        origen: 'Ejemplo auditoría %TEMP%',
        nombre: 'updater_tmp.exe',
        ruta: 'C:\\Users\\Usuario\\AppData\\Local\\Temp\\updater_tmp.exe',
        firmado: false,
        motivoEs:
          'Ejemplo de detección: binario sin firma digital en carpeta temporal. En tu PC win7_agente_local.exe inspecciona Run, Startup, Tareas y procesos reales.',
        estado: 'pendiente',
      },
      {
        id: 'sample_appdata_task',
        origen: 'Ejemplo Tarea Programada',
        nombre: 'helper_roaming.exe',
        ruta: 'C:\\Users\\Usuario\\AppData\\Roaming\\Helper\\helper_roaming.exe',
        firmado: false,
        motivoEs:
          'Ejemplo de detección: tarea programada sin firma en AppData\\Roaming. Puedes aislarlo en cuarentena o marcarlo como Ignorar.',
        estado: 'pendiente',
      },
    ]);
    setUltimosCambiosAgentes([
      'Escáner de Integridad y Amenazas activado (auditoria_seguridad.rs): inspección de Run/Startup/Tareas/Procesos + WinVerifyTrust + MSE/Defender/MRT.',
    ]);
    setUltimoFeedback({
      tipo: 'amenazas',
      titulo: 'Escáner de Integridad y Amenazas listo (cero borrado a ciegas)',
      detalle:
        'Descarga escanear_amenazas_win7.bat para inspeccionar claves Run, carpetas Startup, tareas programadas, procesos activos y ejecutar MSE/Defender/MRT oficial. Ningún archivo se elimina automáticamente.',
      batNombre: 'escanear_amenazas_win7.bat',
      batContenido: `@echo off
setlocal EnableExtensions
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" escanear-amenazas
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" escanear-amenazas
) else (
    echo [Aviso] Instala primero Win7 Bridge con instalar_win7_bridge.bat.
)
pause
`,
    });
  }, []);

  const handleRestaurarOptimizacion = useCallback(() => {
    setOptimizacionActiva(false);
    setUltimosCambiosAgentes([
      'Reversión de Auto-Optimización solicitada: restaurará plan de energía y claves visuales desde C:\\Program Files\\Win7Bridge\\backups\\optimizacion_backup.txt.',
    ]);
    setUltimoFeedback({
      tipo: 'restaurar_opt',
      titulo: 'Restauración de ajustes originales preparada',
      detalle:
        'Descarga restaurar_optimizacion_win7.bat para devolver el esquema de energía y los efectos visuales guardados antes de optimizar.',
      batNombre: 'restaurar_optimizacion_win7.bat',
      batContenido: `@echo off
setlocal EnableExtensions
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" restaurar-optimizacion
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" restaurar-optimizacion
) else (
    echo [Aviso] Instala primero Win7 Bridge con instalar_win7_bridge.bat.
)
pause
`,
    });
  }, []);

  const handleCuarentenaHallazgo = useCallback(
    (id: string) => {
      const target = hallazgosAmenazas.find((h) => h.id === id);
      setHallazgosAmenazas((prev) =>
        prev.map((h) => (h.id === id ? { ...h, estado: 'cuarentena' } : h))
      );
      if (target) {
        setUltimoFeedback({
          tipo: 'cuarentena',
          titulo: `Cuarentena preparada para ${target.nombre}`,
          detalle: `Mueve "${target.ruta}" a C:\\Program Files\\Win7Bridge\\cuarentena\\ con extensión .cuarentena y archivo .meta.txt para recuperación sin borrado definitivo.`,
          batNombre: `cuarentena_${target.nombre.replace(/[^a-zA-Z0-9_.-]/g, '_')}.bat`,
          batContenido: `@echo off
setlocal EnableExtensions
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" cuarentena "${target.ruta}"
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" cuarentena "${target.ruta}"
) else (
    echo [Aviso] Instala primero Win7 Bridge con instalar_win7_bridge.bat.
)
pause
`,
        });
      }
    },
    [hallazgosAmenazas]
  );

  const handleIgnorarHallazgo = useCallback(
    (id: string) => {
      const target = hallazgosAmenazas.find((h) => h.id === id);
      setHallazgosAmenazas((prev) =>
        prev.map((h) => (h.id === id ? { ...h, estado: 'ignorado' } : h))
      );
      if (target) {
        setUltimosCambiosAgentes([
          `Hallazgo marcado como Ignorar: ${target.ruta} se añadirá a amenazas_ignoradas.txt.`,
        ]);
      }
    },
    [hallazgosAmenazas]
  );

  const handleRepararFuentesVisual = useCallback(() => {
    setCrateLayoutMode('full');
    setReparacionVisualActiva(true);
    setUltimosCambiosAgentes([
      'Instalador de fuentes activado (instalador_fuentes.rs): respaldo en C:\\Program Files\\Win7Bridge\\backups\\fontlink_backup.reg, copia a C:\\Windows\\Fonts, AddFontResourceW + WM_FONTCHANGE y enlace FontLink\\SystemLink.',
    ]);

    const batContenido = `@echo off
setlocal EnableExtensions
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" instalar-fuentes
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" instalar-fuentes
) else (
    echo [Aviso] Instala primero Win7 Bridge con instalar_win7_bridge.bat.
)
pause
`;

    const visualBridge = window.win7BridgeDesktop?.visual;
    if (visualBridge?.instalarFuentes) {
      void visualBridge.instalarFuentes().then((res) => {
        if (res.ok) {
          setUltimoFeedback({
            tipo: 'visual_reparar',
            titulo: 'Soporte de emojis y símbolos instalado automáticamente',
            detalle:
              res.stdout ||
              'Respaldo guardado en fontlink_backup.reg, fuentes copiadas a C:\\Windows\\Fonts y FontLink\\SystemLink actualizado con WM_FONTCHANGE.',
            batNombre: 'instalar_soporte_emojis_win7.bat',
            batContenido,
          });
          return;
        }
        setUltimoFeedback({
          tipo: 'visual_reparar',
          titulo: 'Instalador de emojis y símbolos listo (requiere elevación o .bat)',
          detalle:
            res.error ||
            'Ejecuta instalar_soporte_emojis_win7.bat como Administrador para copiar las fuentes a C:\\Windows\\Fonts y registrar FontLink\\SystemLink.',
          batNombre: 'instalar_soporte_emojis_win7.bat',
          batContenido,
        });
      });
      return;
    }

    setUltimoFeedback({
      tipo: 'visual_reparar',
      titulo: 'Instalador automático de Emojis y Símbolos listo',
      detalle:
        'Respalda HKLM\\...\\FontLink\\SystemLink en C:\\Program Files\\Win7Bridge\\backups\\fontlink_backup.reg, instala NotoColorEmoji.ttf y NotoSansSymbols2-Regular.ttf en C:\\Windows\\Fonts, difunde WM_FONTCHANGE y enlaza Segoe UI / Tahoma / Microsoft Sans Serif.',
      batNombre: 'instalar_soporte_emojis_win7.bat',
      batContenido,
    });
  }, []);

  const handleRevertirFuentesVisual = useCallback(() => {
    setReparacionVisualActiva(false);
    setUltimosCambiosAgentes([
      'Restauración de FontLink\\SystemLink solicitada desde C:\\Program Files\\Win7Bridge\\backups\\fontlink_backup.reg.',
    ]);

    const batContenido = `@echo off
setlocal EnableExtensions
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" restaurar-fuentes
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" restaurar-fuentes
) else if exist "%ProgramW6432%\\Win7Bridge\\backups\\fontlink_backup.reg" (
    reg import "%ProgramW6432%\\Win7Bridge\\backups\\fontlink_backup.reg" /reg:64
) else (
    echo [Aviso] No se encontro fontlink_backup.reg ni win7_agente_local.exe.
)
pause
`;

    const visualBridge = window.win7BridgeDesktop?.visual;
    if (visualBridge?.restaurarFuentes) {
      void visualBridge.restaurarFuentes().then((res) => {
        setUltimoFeedback({
          tipo: 'visual_revertir',
          titulo: res.ok
            ? 'Respaldo fontlink_backup.reg restaurado'
            : 'Restauración de fontlink_backup.reg preparada',
          detalle:
            (res.ok ? res.stdout : res.error) ||
            'Ejecuta restaurar_fontlink_win7.bat como Administrador para importar C:\\Program Files\\Win7Bridge\\backups\\fontlink_backup.reg.',
          batNombre: 'restaurar_fontlink_win7.bat',
          batContenido,
        });
      });
      return;
    }

    setUltimoFeedback({
      tipo: 'visual_revertir',
      titulo: 'Restauración de FontLink\\SystemLink (.reg) preparada',
      detalle:
        'Descarga restaurar_fontlink_win7.bat para restaurar C:\\Program Files\\Win7Bridge\\backups\\fontlink_backup.reg con un clic y notificar WM_FONTCHANGE.',
      batNombre: 'restaurar_fontlink_win7.bat',
      batContenido,
    });
  }, []);

  const handleLanzarChromiumSinGpu = useCallback(() => {
    const visualBridge = window.win7BridgeDesktop?.visual;
    if (visualBridge) {
      void visualBridge.lanzarChromiumSinGpu().then((res) => {
        if (res.ok && res.navegador) {
          setUltimoFeedback({
            tipo: 'visual_chromium',
            titulo: `${res.navegador.nombre} lanzado con --disable-gpu`,
            detalle: `Iniciado desde ${res.navegador.ruta} sin aceleración de hardware (${res.batGenerado ? `lanzador guardado en ${res.batGenerado}` : 'listo para Windows 7'}).`,
          });
          return;
        }
        setUltimoFeedback({
          tipo: 'visual_chromium',
          titulo: 'Lanzador Chromium --disable-gpu listo',
          detalle:
            res.error ||
            'No se detectó navegador instalado en ruta estándar; usa el lanzador .bat seguro para iniciar Chrome/Edge/Brave sin GPU.',
          batNombre: 'lanzar_chromium_sin_gpu.bat',
          batContenido: `@echo off
setlocal EnableExtensions
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" chromium-sin-gpu
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" chromium-sin-gpu
) else if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (
    start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --disable-gpu --disable-gpu-compositing --disable-direct-composition
) else if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" (
    start "" "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" --disable-gpu --disable-gpu-compositing --disable-direct-composition
) else (
    echo [Aviso] Instala Win7 Bridge o ajusta la ruta de chrome.exe / msedge.exe.
    pause
)
`,
        });
      });
      return;
    }

    setUltimoFeedback({
      tipo: 'visual_chromium',
      titulo: 'Lanzador Chromium sin GPU (--disable-gpu) listo',
      detalle:
        'Evita botones, menús y pantallas en blanco en Chrome, Edge, Brave, Opera o Vivaldi sobre Windows 7 iniciándolos con --disable-gpu y --disable-gpu-compositing.',
      batNombre: 'lanzar_chromium_sin_gpu.bat',
      batContenido: `@echo off
setlocal EnableExtensions
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" chromium-sin-gpu
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" chromium-sin-gpu
) else if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (
    start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --disable-gpu --disable-gpu-compositing --disable-direct-composition
) else if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" (
    start "" "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" --disable-gpu --disable-gpu-compositing --disable-direct-composition
) else if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (
    start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --disable-gpu --disable-gpu-compositing --disable-direct-composition
) else (
    echo [Aviso] No se encontro Chrome/Edge en ruta estandar.
    pause
)
`,
    });
  }, []);

  const handleRepararChromeGpu = useCallback(
    (forzarCierre = false) => {
      const cerrarEfectivo = forzarCierre || cerrarChromeControlado;
      const flagsCmd = `${cerrarEfectivo ? ' --cerrar-chrome' : ''}${usarPoliticaHkcuChrome ? ' --via-politica' : ''}`;
      const batContenido = `@echo off
setlocal EnableExtensions
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" reparar-chrome-gpu${flagsCmd}
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" reparar-chrome-gpu${flagsCmd}
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "if (Get-Process chrome -ErrorAction SilentlyContinue) { ${cerrarEfectivo ? 'taskkill /IM chrome.exe /T | Out-Null; Start-Sleep -Seconds 2' : 'Write-Error \\"Cierra Google Chrome antes de modificar Local State.\\"; exit 1'} }; $ls = Join-Path $env:LOCALAPPDATA 'Google\\Chrome\\User Data\\Local State'; $bakDir = 'C:\\ProgramData\\Win7Bridge\\backups'; New-Item -ItemType Directory -Force -Path $bakDir | Out-Null; if (Test-Path $ls) { Copy-Item $ls (Join-Path $bakDir 'chrome_Local_State.bak') -Force; $j = Get-Content $ls -Raw | ConvertFrom-Json } else { New-Item -ItemType Directory -Force -Path (Split-Path $ls) | Out-Null; $j = [pscustomobject]@{} }; if ($null -eq $j.hardware_acceleration_mode) { $j | Add-Member -NotePropertyName hardware_acceleration_mode -NotePropertyValue ([pscustomobject]@{ enabled = $false }) } else { $j.hardware_acceleration_mode.enabled = $false }; ($j | ConvertTo-Json -Depth 100 -Compress) | Set-Content -Path $ls -Encoding UTF8${usarPoliticaHkcuChrome ? '; reg add \\"HKCU\\Software\\Policies\\Google\\Chrome\\" /v HardwareAccelerationModeEnabled /t REG_DWORD /d 0 /f' : ''}"
)
pause
`;

      const visualBridge = window.win7BridgeDesktop?.visual;
      if (visualBridge?.repararChromeGpu) {
        void visualBridge
          .repararChromeGpu({
            cerrarChrome: cerrarEfectivo,
            usarPoliticaHkcu: usarPoliticaHkcuChrome,
          })
          .then((res) => {
            if (res.ok) {
              setChromeGpuDesactivada(true);
              setReparacionVisualActiva(true);
              setUltimosCambiosAgentes([
                `Chrome Local State actualizado (hardware_acceleration_mode.enabled = false) y respaldo guardado en chrome_Local_State.bak${usarPoliticaHkcuChrome ? ' + política HKCU aplicada' : ''}.`,
              ]);
              setUltimoFeedback({
                tipo: 'visual_chrome_gpu',
                titulo: 'GPU de Google Chrome desactivada (botones en blanco reparados)',
                detalle:
                  res.stdout ||
                  'Se respaldó Local State en chrome_Local_State.bak, se fijó hardware_acceleration_mode.enabled = false y se registró en optimizacion.log.',
                batNombre: 'reparar_chrome_gpu_win7.bat',
                batContenido,
              });
              return;
            }

            if (res.chromeAbierto) {
              setUltimoFeedback({
                tipo: 'visual_chrome_gpu',
                titulo: 'Cierra Google Chrome antes de editar Local State',
                detalle:
                  res.error ||
                  'chrome.exe sigue en ejecución y podría sobrescribir Local State al cerrarse. Ciérralo o usa el cierre controlado.',
                accionSecundariaLabel: 'Cerrar chrome.exe y reparar',
                onAccionSecundaria: () => handleRepararChromeGpu(true),
                batNombre: 'reparar_chrome_gpu_win7.bat',
                batContenido,
              });
              return;
            }

            setUltimoFeedback({
              tipo: 'visual_chrome_gpu',
              titulo: 'Script de reparación GPU de Chrome listo',
              detalle:
                res.error ||
                'Descarga reparar_chrome_gpu_win7.bat para respaldar Local State y desactivar la aceleración de hardware de Chrome.',
              batNombre: 'reparar_chrome_gpu_win7.bat',
              batContenido,
            });
          });
        return;
      }

      setChromeGpuDesactivada(true);
      setReparacionVisualActiva(true);
      setUltimosCambiosAgentes([
        'Script reparar_chrome_gpu_win7.bat generado: comprueba chrome.exe, respalda chrome_Local_State.bak y fija hardware_acceleration_mode.enabled = false.',
      ]);
      setUltimoFeedback({
        tipo: 'visual_chrome_gpu',
        titulo: 'Reparación de botones en blanco de Chrome lista',
        detalle:
          'Verifica si chrome.exe está abierto, crea chrome_Local_State.bak, ajusta hardware_acceleration_mode.enabled = false en Local State y registra la acción en optimizacion.log.',
        batNombre: 'reparar_chrome_gpu_win7.bat',
        batContenido,
      });
    },
    [cerrarChromeControlado, usarPoliticaHkcuChrome]
  );

  const handleRevertirChromeGpu = useCallback(
    (forzarCierre = false) => {
      const cerrarEfectivo = forzarCierre || cerrarChromeControlado;
      const flagsCmd = cerrarEfectivo ? ' --cerrar-chrome' : '';
      const batContenido = `@echo off
setlocal EnableExtensions
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" revertir-chrome-gpu${flagsCmd}
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" revertir-chrome-gpu${flagsCmd}
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "if (Get-Process chrome -ErrorAction SilentlyContinue) { ${cerrarEfectivo ? 'taskkill /IM chrome.exe /T | Out-Null; Start-Sleep -Seconds 2' : 'Write-Error \\"Cierra Google Chrome antes de revertir Local State.\\"; exit 1'} }; $ls = Join-Path $env:LOCALAPPDATA 'Google\\Chrome\\User Data\\Local State'; $bak1 = 'C:\\Program Files\\Win7Bridge\\backups\\chrome_Local_State.bak'; $bak2 = 'C:\\ProgramData\\Win7Bridge\\backups\\chrome_Local_State.bak'; if (Test-Path $bak1) { Copy-Item $bak1 $ls -Force } elseif (Test-Path $bak2) { Copy-Item $bak2 $ls -Force } elseif (Test-Path $ls) { $j = Get-Content $ls -Raw | ConvertFrom-Json; if ($j.hardware_acceleration_mode) { $j.hardware_acceleration_mode.enabled = $true; ($j | ConvertTo-Json -Depth 100 -Compress) | Set-Content -Path $ls -Encoding UTF8 } }; reg delete \\"HKCU\\Software\\Policies\\Google\\Chrome\\" /v HardwareAccelerationModeEnabled /f >$null 2>&1"
)
pause
`;

      const visualBridge = window.win7BridgeDesktop?.visual;
      if (visualBridge?.revertirChromeGpu) {
        void visualBridge
          .revertirChromeGpu({ cerrarChrome: cerrarEfectivo })
          .then((res) => {
            if (res.ok) {
              setChromeGpuDesactivada(false);
              setUltimosCambiosAgentes([
                'Configuración GPU de Chrome restaurada desde chrome_Local_State.bak y política HKCU eliminada.',
              ]);
              setUltimoFeedback({
                tipo: 'visual_chrome_gpu',
                titulo: 'GPU de Google Chrome revertida correctamente',
                detalle:
                  res.stdout ||
                  'Se restauró Local State desde chrome_Local_State.bak y se limpió la política HKCU.',
                batNombre: 'revertir_chrome_gpu_win7.bat',
                batContenido,
              });
              return;
            }

            if (res.chromeAbierto) {
              setUltimoFeedback({
                tipo: 'visual_chrome_gpu',
                titulo: 'Cierra Google Chrome antes de revertir Local State',
                detalle:
                  res.error ||
                  'chrome.exe sigue abierto. Ciérralo antes de restaurar chrome_Local_State.bak.',
                accionSecundariaLabel: 'Cerrar chrome.exe y revertir',
                onAccionSecundaria: () => handleRevertirChromeGpu(true),
                batNombre: 'revertir_chrome_gpu_win7.bat',
                batContenido,
              });
              return;
            }

            setUltimoFeedback({
              tipo: 'visual_chrome_gpu',
              titulo: 'Script para revertir GPU de Chrome listo',
              detalle:
                res.error ||
                'Descarga revertir_chrome_gpu_win7.bat para restaurar chrome_Local_State.bak y limpiar la política HKCU.',
              batNombre: 'revertir_chrome_gpu_win7.bat',
              batContenido,
            });
          });
        return;
      }

      setChromeGpuDesactivada(false);
      setUltimosCambiosAgentes([
        'Reversión de Chrome GPU preparada: restaura chrome_Local_State.bak y elimina HKCU\\Software\\Policies\\Google\\Chrome\\HardwareAccelerationModeEnabled.',
      ]);
      setUltimoFeedback({
        tipo: 'visual_chrome_gpu',
        titulo: 'Reversión de GPU de Google Chrome lista',
        detalle:
          'Restaura Local State desde C:\\Program Files\\Win7Bridge\\backups\\chrome_Local_State.bak y borra la política opcional HKCU si existe.',
        batNombre: 'revertir_chrome_gpu_win7.bat',
        batContenido,
      });
    },
    [cerrarChromeControlado]
  );

  const handleToggleSandboxMaster = useCallback(() => {
    const next = !options.enableInstallerSandbox;
    setOptions((prev) => ({
      ...prev,
      enableInstallerSandbox: next,
    }));
    setUltimosCambiosAgentes([
      next
        ? `Caja de Aislamiento activada en ${options.sandboxRoot}\\<nombre_proceso>.`
        : 'Caja de Aislamiento para instaladores pausada en el perfil generado.',
    ]);
  }, [options.enableInstallerSandbox, options.sandboxRoot]);

  const handleToggleSandboxProgram = useCallback(
    (progId: string) => {
      if (progId === 'league_of_legends_vanguard') return;
      const yaActivo = options.sandboxProgramIds.includes(progId);
      const nextList = yaActivo
        ? options.sandboxProgramIds.filter((id) => id !== progId)
        : [...options.sandboxProgramIds, progId];
      setOptions((prev) => ({
        ...prev,
        enableInstallerSandbox: nextList.length > 0 ? true : prev.enableInstallerSandbox,
        sandboxProgramIds: nextList,
      }));
      setUltimosCambiosAgentes([
        yaActivo
          ? `Perfil '${progId}' retirado de la Caja de Aislamiento.`
          : `Perfil '${progId}' añadido a la Caja de Aislamiento (${options.sandboxRoot}\\<proceso>).`,
      ]);
    },
    [options.sandboxProgramIds, options.sandboxRoot]
  );

  const handleInspeccionarCaja = useCallback(() => {
    setCrateLayoutMode('full');
    setUltimosCambiosAgentes([
      `Inspección de Caja preparada en ${options.sandboxRoot} (modo usuario y registro bridge.log).`,
    ]);
    setUltimoFeedback({
      tipo: 'caja_inspeccionar',
      titulo: 'Inspección de Caja de Aislamiento lista',
      detalle: `Lista cada subcarpeta encapsulada dentro de ${options.sandboxRoot}, archivos creados, tamaño en KB y perfiles HKCU con ModoCaja=1.`,
      batNombre: 'inspeccionar_caja_win7.bat',
      batContenido: `@echo off
setlocal EnableExtensions
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" caja
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" caja
) else (
    echo [Aviso] Instala primero Win7 Bridge con instalar_win7_bridge.bat.
)
pause
`,
    });
  }, [options.sandboxRoot]);

  const handleAbrirCarpetaCaja = useCallback(() => {
    setCrateLayoutMode('full');
    setUltimosCambiosAgentes([
      `Acceso directo preparado para abrir ${options.sandboxRoot} en el Explorador de Windows 7.`,
    ]);
    setUltimoFeedback({
      tipo: 'caja_abrir',
      titulo: 'Apertura de carpeta de Caja lista',
      detalle: `Abre ${options.sandboxRoot} directamente en el Explorador de Windows 7 sin escribir rutas ni comandos manuales.`,
      batNombre: 'abrir_carpeta_caja_win7.bat',
      batContenido: `@echo off
setlocal EnableExtensions
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" abrir-caja
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" abrir-caja
) else if exist "${options.sandboxRoot}" (
    explorer.exe "${options.sandboxRoot}"
) else (
    mkdir "${options.sandboxRoot}" >nul 2>&1
    explorer.exe "${options.sandboxRoot}"
)
`,
    });
  }, [options.sandboxRoot]);

  const handleLimpiarCaja = useCallback(() => {
    setCrateLayoutMode('full');
    setUltimosCambiosAgentes([
      `Limpieza segura de ${options.sandboxRoot} lista sin tocar System32 ni respaldos.`,
    ]);
    setUltimoFeedback({
      tipo: 'caja_limpiar',
      titulo: 'Limpieza segura de Caja de Aislamiento lista',
      detalle: `Elimina únicamente los artefactos encapsulados dentro de ${options.sandboxRoot} sin afectar Windows 7 ni los respaldos en backups\\.`,
      batNombre: 'limpiar_caja_win7.bat',
      batContenido: `@echo off
setlocal EnableExtensions
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)
if exist "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramW6432%\\Win7Bridge\\win7_agente_local.exe" limpiar-caja
) else if exist "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" (
    "%ProgramFiles%\\Win7Bridge\\win7_agente_local.exe" limpiar-caja
) else (
    echo [Aviso] Instala primero Win7 Bridge con instalar_win7_bridge.bat.
)
pause
`,
    });
  }, [options.sandboxRoot]);

  const recargarPerfilesJson = useCallback(async (origenForzado?: string) => {
    const bridge = window.win7BridgeDesktop?.perfiles;
    if (bridge) {
      const res = await bridge.leer();
      if (res.ok && res.data) {
        setPerfilesJsonDoc(normalizarDocumentoPerfilesJson(res.data));
        setPerfilesJsonRuta(res.ruta || DEFAULT_PERFILES_JSON_PATH);
        setPerfilesJsonOrigen(origenForzado || 'Electron IPC + disco');
        setPerfilesJsonError(null);
        setPerfilesUltimaSyncMs(Date.now());
      } else if (!res.ok && res.error) {
        setPerfilesJsonError(res.error);
      }
      return;
    }

    if (fileHandleRef.current) {
      try {
        const res = await leerPerfilesDesdeHandle(fileHandleRef.current);
        if (res.doc) {
          lastFileMtimeRef.current = res.mtimeMs;
          setPerfilesJsonDoc(res.doc);
          guardarPerfilesEnLocalStorage(res.doc);
          setPerfilesJsonOrigen(origenForzado || `Archivo vinculado (${res.name})`);
          setPerfilesJsonError(null);
          setPerfilesUltimaSyncMs(Date.now());
        }
      } catch (err) {
        setPerfilesJsonError(
          err instanceof Error ? err.message : 'No se pudo recargar el archivo vinculado.'
        );
      }
      return;
    }

    const localDoc = leerPerfilesDesdeLocalStorage();
    setPerfilesJsonDoc(localDoc);
    setPerfilesJsonOrigen(origenForzado || 'LocalStorage / Navegador');
    setPerfilesJsonError(null);
    setPerfilesUltimaSyncMs(Date.now());
  }, []);

  const persistirDocumentoPerfilesJson = useCallback(
    async (nextDoc: PerfilesJsonDoc, origenLabel: string) => {
      const limpio = normalizarDocumentoPerfilesJson({
        ...nextDoc,
        actualizado_en_unix: Math.floor(Date.now() / 1000),
      });
      setPerfilesJsonDoc(limpio);

      const bridge = window.win7BridgeDesktop?.perfiles;
      if (bridge) {
        const res = await bridge.guardar(limpio);
        if (res.ok && res.data) {
          setPerfilesJsonDoc(normalizarDocumentoPerfilesJson(res.data));
          setPerfilesJsonRuta(res.ruta || DEFAULT_PERFILES_JSON_PATH);
          setPerfilesJsonOrigen(origenLabel);
          setPerfilesJsonError(null);
          setPerfilesUltimaSyncMs(Date.now());
        } else {
          setPerfilesJsonError(res.error || 'Error guardando perfiles.json en disco.');
        }
        return;
      }

      guardarPerfilesEnLocalStorage(limpio);
      if (fileHandleRef.current) {
        try {
          lastFileMtimeRef.current = await escribirPerfilesEnHandle(fileHandleRef.current, limpio);
          setPerfilesJsonOrigen('Archivo vinculado (escritura atómica)');
          setPerfilesJsonError(null);
        } catch (err) {
          setPerfilesJsonError(
            err instanceof Error
              ? err.message
              : 'No se pudo escribir en el archivo perfiles.json vinculado.'
          );
        }
      } else {
        setPerfilesJsonOrigen(origenLabel);
        setPerfilesJsonError(null);
      }
      setPerfilesUltimaSyncMs(Date.now());
    },
    []
  );

  useEffect(() => {
    void recargarPerfilesJson(
      esDesktopElectron ? 'Carga inicial (disco)' : 'Carga inicial (navegador)'
    );

    if (window.win7BridgeDesktop?.visual) {
      void window.win7BridgeDesktop.visual
        .obtenerEstado()
        .then((estado) => {
          if (Array.isArray(estado?.navegadoresChromium)) {
            setNavegadoresChromiumDetectados(estado.navegadoresChromium);
          }
          if (typeof estado?.chromeGpuDesactivada === 'boolean') {
            setChromeGpuDesactivada(estado.chromeGpuDesactivada);
          }
        })
        .catch(() => {});
    }

    const unsubscribeIpc = window.win7BridgeDesktop?.perfiles?.suscribirCambios((payload) => {
      if (payload.ok && payload.data) {
        setPerfilesJsonDoc(normalizarDocumentoPerfilesJson(payload.data));
        setPerfilesJsonRuta(payload.ruta || DEFAULT_PERFILES_JSON_PATH);
        setPerfilesJsonOrigen(
          payload.origen === 'focus' ? 'Foco de ventana (disco)' : 'Cambio detectado (fs.watch)'
        );
        setPerfilesJsonError(null);
        setPerfilesUltimaSyncMs(Date.now());
      }
    });

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      void recargarPerfilesJson('Recarga al enfocar ventana');
    };

    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    const unsubscribeBroadcast = esDesktopElectron
      ? undefined
      : suscribirBroadcastPerfiles((doc) => {
          setPerfilesJsonDoc(doc);
          setPerfilesJsonOrigen('Sincronización entre pestañas');
          setPerfilesUltimaSyncMs(Date.now());
        });

    // Solo si el usuario vinculó un FileSystemFileHandle en navegador web, revisa mtime cuando la pestaña está visible.
    const handleCheckTimer =
      !esDesktopElectron && soportaVincularArchivo
        ? window.setInterval(() => {
            if (!fileHandleRef.current || document.visibilityState !== 'visible') return;
            fileHandleRef.current
              .getFile()
              .then((file) => {
                if (file.lastModified > lastFileMtimeRef.current) {
                  void recargarPerfilesJson('Cambio en archivo vinculado');
                }
              })
              .catch(() => {});
          }, 2500)
        : null;

    return () => {
      if (unsubscribeIpc) unsubscribeIpc();
      if (unsubscribeBroadcast) unsubscribeBroadcast();
      if (handleCheckTimer !== null) window.clearInterval(handleCheckTimer);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [esDesktopElectron, soportaVincularArchivo, recargarPerfilesJson]);

  const handleVincularArchivoPerfiles = useCallback(async () => {
    if (!window.showOpenFilePicker) return;
    try {
      const [handle] = await window.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: 'Configuración Win7 Bridge (perfiles.json)',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      if (!handle) return;
      fileHandleRef.current = handle;
      const res = await leerPerfilesDesdeHandle(handle);
      lastFileMtimeRef.current = res.mtimeMs;
      setArchivoVinculadoNombre(res.name);
      setPerfilesJsonRuta(`Archivo local vinculado: ${res.name}`);
      if (res.doc) {
        setPerfilesJsonDoc(res.doc);
        guardarPerfilesEnLocalStorage(res.doc);
        setPerfilesJsonOrigen(`Vinculado (${res.name})`);
        setPerfilesJsonError(null);
      } else {
        setPerfilesJsonError('El archivo seleccionado está vacío o no contiene JSON válido.');
      }
      setPerfilesUltimaSyncMs(Date.now());
    } catch {
      // Cancelado por el usuario
    }
  }, []);

  const handleImportarPerfilesJson = useCallback(
    (textoJson: string) => {
      const parsed = parsearPerfilesJsonSeguro(textoJson);
      if (!parsed) {
        setPerfilesJsonError('No se pudo importar: el archivo JSON no tiene un formato válido.');
        return;
      }
      void persistirDocumentoPerfilesJson(parsed, 'Importado desde JSON');
    },
    [persistirDocumentoPerfilesJson]
  );

  const handleExportarPerfilesJson = useCallback(() => {
    triggerTextDownload('perfiles.json', serializarPerfilesJson(perfilesJsonDoc));
  }, [perfilesJsonDoc]);

  const handleAgregarProgramaJson = useCallback(
    (rutaExe: string) => {
      if (esRutaExcluidaWin7(rutaExe)) {
        setPerfilesJsonError(
          'Ruta rechazada: Windows 7 protegido, .sys o antitrampa kernel excluido.'
        );
        return;
      }
      const clave = normalizarRutaExe(rutaExe);
      const ahora = Math.floor(Date.now() / 1000);
      const previo = perfilesJsonDoc.programas[clave];
      const nextDoc: PerfilesJsonDoc = {
        ...perfilesJsonDoc,
        actualizado_en_unix: ahora,
        programas: {
          ...perfilesJsonDoc.programas,
          [clave]: {
            ruta_original: rutaExe.trim().replace(/^"+|"+$/g, ''),
            activo: previo ? previo.activo : true,
            simular_version: previo ? previo.simular_version : options.enableVirtualView,
            modo_caja: previo ? previo.modo_caja : options.enableInstallerSandbox,
            heredar_hijos: previo ? previo.heredar_hijos : options.inheritToChildProcesses,
            reporte_fuerte: previo
              ? previo.reporte_fuerte
              : options.virtualViewTarget === 'win11_23h2',
            actualizado_en_unix: ahora,
          },
        },
      };
      void persistirDocumentoPerfilesJson(nextDoc, 'Guardado desde Studio');
    },
    [perfilesJsonDoc, options, persistirDocumentoPerfilesJson]
  );

  const handleActualizarSwitchProgramaJson = useCallback(
    (
      claveNormalizada: string,
      campo: keyof Pick<
        PerfilProgramaJson,
        'activo' | 'simular_version' | 'modo_caja' | 'heredar_hijos' | 'reporte_fuerte'
      >
    ) => {
      const actual = perfilesJsonDoc.programas[claveNormalizada];
      if (!actual) return;
      const ahora = Math.floor(Date.now() / 1000);
      const nextDoc: PerfilesJsonDoc = {
        ...perfilesJsonDoc,
        actualizado_en_unix: ahora,
        programas: {
          ...perfilesJsonDoc.programas,
          [claveNormalizada]: {
            ...actual,
            [campo]: !actual[campo],
            actualizado_en_unix: ahora,
          },
        },
      };
      void persistirDocumentoPerfilesJson(nextDoc, 'Interruptor actualizado');
    },
    [perfilesJsonDoc, persistirDocumentoPerfilesJson]
  );

  const handleEliminarProgramaJson = useCallback(
    async (claveNormalizada: string) => {
      const bridge = window.win7BridgeDesktop?.perfiles;
      if (bridge) {
        const res = await bridge.eliminarPrograma(claveNormalizada);
        if (res.ok && res.data) {
          setPerfilesJsonDoc(normalizarDocumentoPerfilesJson(res.data));
          setPerfilesJsonRuta(res.ruta || DEFAULT_PERFILES_JSON_PATH);
          setPerfilesJsonOrigen('Perfil eliminado en disco');
          setPerfilesJsonError(null);
          setPerfilesUltimaSyncMs(Date.now());
        } else {
          setPerfilesJsonError(res.error || 'No se pudo eliminar el perfil de perfiles.json.');
        }
        return;
      }

      const restantes = { ...perfilesJsonDoc.programas };
      delete restantes[claveNormalizada];
      await persistirDocumentoPerfilesJson(
        {
          ...perfilesJsonDoc,
          actualizado_en_unix: Math.floor(Date.now() / 1000),
          programas: restantes,
        },
        'Perfil eliminado'
      );
    },
    [perfilesJsonDoc, persistirDocumentoPerfilesJson]
  );

  const artifactKeys = useMemo(
    () => Object.keys(generatedFiles) as ArtifactFileKey[],
    [generatedFiles]
  );

  const safeSelectedArtifact: ArtifactFileKey = generatedFiles[selectedArtifact]
    ? selectedArtifact
    : 'cargo';

  const handleCopyCurrentArtifact = async () => {
    const file = generatedFiles[safeSelectedArtifact];
    const ok = await copyTextSafe(file.content);
    setHeaderCopied(ok);
    if (ok) {
      window.setTimeout(() => setHeaderCopied(false), 1800);
    }
  };

  const handleDownloadBundle = () => {
    const rootFolder = `${parsedManifest.packageName}_dll`;
    const bundle = artifactKeys
      .map((key) => {
        const f = generatedFiles[key];
        return `================================================================================\nARCHIVO: ${rootFolder}/${f.filename}\n================================================================================\n${f.content}`;
      })
      .join('\n');

    triggerTextDownload(`${rootFolder}-paquete.txt`, bundle);
  };

  const activeBreadcrumb =
    activeTab === 'compatibilidad'
      ? 'Perfiles y compatibilidad'
      : activeTab === 'manifest'
      ? 'Manifiesto y features'
      : activeTab === 'import_lib'
      ? 'Inspeccionar lib.rs'
      : activeTab === 'shims'
      ? 'Catálogo Win32'
      : `Archivos generados / ${generatedFiles[safeSelectedArtifact].filename}`;

  const buildActiveCount = [
    options.useQpcPreciseTime,
    options.includeNtdllHookStub,
    options.noStd,
    options.includeSizeProfile,
    options.includeForwarders,
  ].filter(Boolean).length;

  const securityActiveCount = [
    options.includeSystemProcessGuard,
    options.includeBypassFlag,
    options.lockFeaturesToManifest,
    options.includeRegistryCtl,
  ].filter(Boolean).length;

  return (
    <div className="min-h-screen cyber-grid-bg text-slate-100 flex flex-col">
      {/* Barra superior */}
      <header className="sticky top-0 z-20 bg-[#090e1a]/95 backdrop-blur border-b border-cyan-500/25 px-6 h-14 flex items-center justify-between gap-6">
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            <Terminal className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>Win7 Bridge Studio</span>
          </span>
          <span className="text-slate-600 select-none hidden sm:inline" aria-hidden="true">
            /
          </span>
          <span className="text-sm font-mono text-cyan-300 truncate hidden sm:inline">
            {parsedManifest.packageName}
          </span>
          <span className="text-slate-600 select-none hidden md:inline" aria-hidden="true">
            /
          </span>
          <span className="text-sm text-slate-400 truncate hidden md:inline">
            {activeBreadcrumb}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyCurrentArtifact}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-sm hover:border-cyan-400/50 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {headerCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>
              {headerCopied ? 'Copiado' : `Copiar ${generatedFiles[safeSelectedArtifact].filename}`}
            </span>
          </button>
          <button
            type="button"
            onClick={handleDownloadBundle}
            className="cyber-cut-sm inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar paquete</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row max-w-[1440px] w-full mx-auto">
        {/* Barra lateral izquierda */}
        <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#0a101d] px-4 py-5 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            <div>
              <div className="px-2.5 text-xs font-mono font-semibold text-cyan-400/90 mb-2">
                Espacio de trabajo
              </div>
              <nav className="space-y-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('compatibilidad')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-sm font-medium rounded-sm border transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'compatibilidad'
                      ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40'
                      : 'border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 shrink-0" />
                    <span>Perfiles y opciones</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {OPCIONES_COMPATIBILIDAD.filter((o) => isCompatOptionActive(o)).length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('import_lib')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-sm font-medium rounded-sm border transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'import_lib'
                      ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40'
                      : 'border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <FileInput className="w-4 h-4 shrink-0" />
                    <span>Inspeccionar lib.rs</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {parsedUserLib.exports.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('manifest')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-sm font-medium rounded-sm border transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'manifest'
                      ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40'
                      : 'border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>Manifiesto y features</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {effectiveFeatures.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('shims')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-sm font-medium rounded-sm border transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'shims'
                      ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40'
                      : 'border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Layers className="w-4 h-4 shrink-0" />
                    <span>Catálogo Win32</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {activeShims.length}/{WIN7_SHIM_CATALOG.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('artifacts')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-sm font-medium rounded-sm border transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'artifacts'
                      ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40'
                      : 'border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Code2 className="w-4 h-4 shrink-0" />
                    <span>Archivos generados</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {artifactKeys.length}
                  </span>
                </button>
              </nav>
            </div>

            {/* Arquitectura + Secciones plegables compactas */}
            <div className="border-t border-slate-800 pt-4 space-y-3">
              <div className="px-2.5">
                <div className="text-xs font-medium text-slate-300 mb-1.5">Arquitectura</div>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#070a12] border border-slate-800 rounded-sm">
                  <button
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, targetArch: 'x86_64' }))}
                    className={`py-1.5 text-xs font-mono font-medium rounded-xs border transition-colors cursor-pointer ${
                      options.targetArch === 'x86_64'
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'
                        : 'border-transparent text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    64 bits
                  </button>
                  <button
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, targetArch: 'i686' }))}
                    className={`py-1.5 text-xs font-mono font-medium rounded-xs border transition-colors cursor-pointer ${
                      options.targetArch === 'i686'
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'
                        : 'border-transparent text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    32 bits
                  </button>
                </div>
              </div>

              {/* Grupo plegable 1: Compilación y enlace */}
              <div className="border border-slate-800 rounded-sm overflow-hidden bg-[#0d1322]">
                <button
                  type="button"
                  onClick={() => setShowBuildSettings((v) => !v)}
                  aria-expanded={showBuildSettings}
                  className="w-full px-2.5 py-2 bg-[#090f1d] hover:bg-[#11192d] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                >
                  <span className="text-xs font-semibold text-slate-200 truncate">
                    Compilación y enlace
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-cyan-300 shrink-0">
                    <span>{buildActiveCount}/5</span>
                    {showBuildSettings ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>
                {showBuildSettings && (
                  <div className="p-2.5 space-y-2.5 border-t border-slate-800 bg-[#0d1322]">
                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.useQpcPreciseTime}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, useQpcPreciseTime: e.target.checked }))
                        }
                        className="mt-0.5 rounded-xs border-slate-600 bg-slate-900"
                      />
                      <span className="text-xs text-slate-300 leading-snug">
                        Interpolación QPC en{' '}
                        <span className="font-mono text-cyan-300">
                          GetSystemTimePreciseAsFileTime
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.includeNtdllHookStub}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, includeNtdllHookStub: e.target.checked }))
                        }
                        className="mt-0.5 rounded-xs border-slate-600 bg-slate-900"
                      />
                      <span className="text-xs text-slate-300 leading-snug">
                        Ganchos <span className="font-mono text-cyan-300">ntdll</span> en{' '}
                        <span className="font-mono text-cyan-300">DllMain</span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.noStd}
                        onChange={(e) => setOptions((o) => ({ ...o, noStd: e.target.checked }))}
                        className="mt-0.5 rounded-xs border-slate-600 bg-slate-900"
                      />
                      <span className="text-xs text-slate-300 leading-snug">
                        Generar DLL con <span className="font-mono text-cyan-300">#![no_std]</span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.includeSizeProfile}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, includeSizeProfile: e.target.checked }))
                        }
                        className="mt-0.5 rounded-xs border-slate-600 bg-slate-900"
                      />
                      <span className="text-xs text-slate-300 leading-snug">
                        Perfil reducido <span className="font-mono text-cyan-300">opt-level = "z"</span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.includeForwarders}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, includeForwarders: e.target.checked }))
                        }
                        className="mt-0.5 rounded-xs border-slate-600 bg-slate-900"
                      />
                      <span className="text-xs text-slate-300 leading-snug">
                        Forwarders <span className="font-mono text-cyan-300">kernel32</span> en{' '}
                        <span className="font-mono text-cyan-300">.def</span>
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {/* Grupo plegable 2: Seguridad y despliegue */}
              <div className="border border-slate-800 rounded-sm overflow-hidden bg-[#0d1322]">
                <button
                  type="button"
                  onClick={() => setShowSecuritySettings((v) => !v)}
                  aria-expanded={showSecuritySettings}
                  className="w-full px-2.5 py-2 bg-[#090f1d] hover:bg-[#11192d] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                >
                  <span className="text-xs font-semibold text-slate-200 truncate">
                    Seguridad y despliegue
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-emerald-300 shrink-0">
                    <span>{securityActiveCount}/4</span>
                    {showSecuritySettings ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>
                {showSecuritySettings && (
                  <div className="p-2.5 space-y-2.5 border-t border-slate-800 bg-[#0d1322]">
                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.includeSystemProcessGuard}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, includeSystemProcessGuard: e.target.checked }))
                        }
                        className="mt-0.5 rounded-xs border-slate-600 bg-slate-900"
                      />
                      <span className="text-xs text-slate-300 leading-snug">
                        Omitir <span className="font-mono text-cyan-300">C:\Windows\</span> y
                        procesos críticos
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.includeBypassFlag}
                        disabled={!options.includeSystemProcessGuard}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, includeBypassFlag: e.target.checked }))
                        }
                        className="mt-0.5 rounded-xs border-slate-600 bg-slate-900 disabled:opacity-50"
                      />
                      <span className="text-xs text-slate-300 leading-snug">
                        Interruptor en disco{' '}
                        <span className="font-mono text-cyan-300">disable.flag</span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.lockFeaturesToManifest}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, lockFeaturesToManifest: e.target.checked }))
                        }
                        className="mt-0.5 rounded-xs border-slate-600 bg-slate-900"
                      />
                      <span className="text-xs text-slate-300 leading-snug">
                        Fijar features a <span className="font-mono text-cyan-300">Cargo.toml</span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.includeRegistryCtl}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setOptions((o) => ({ ...o, includeRegistryCtl: next }));
                          if (next) {
                            setEnabledFeatures((prev) =>
                              prev.includes('Win32_System_Registry')
                                ? prev
                                : [...prev, 'Win32_System_Registry']
                            );
                          } else {
                            setEnabledFeatures((prev) =>
                              prev.filter((f) => f !== 'Win32_System_Registry')
                            );
                          }
                        }}
                        className="mt-0.5 rounded-xs border-slate-600 bg-slate-900"
                      />
                      <span className="text-xs text-slate-300 leading-snug">
                        Generar CLI <span className="font-mono text-cyan-300">AppInit_DLLs</span> (
                        <span className="font-mono text-cyan-300">win7_bridge_ctl</span>)
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-4 px-2.5 text-xs text-slate-400 space-y-1">
            <div className="font-medium text-slate-200">Resumen del crate</div>
            <div className="font-mono text-cyan-300 tabular-nums">
              {parsedManifest.packageName} v{parsedManifest.version}
            </div>
            <div>
              {parsedManifest.crateTypes.join(', ')} · Edición {parsedManifest.edition}
            </div>
          </div>
        </aside>

        {/* Área principal */}
        <main className="flex-1 min-w-0 p-6 lg:p-8 space-y-6">
          {/* Cabecera resumen */}
          <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-800">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-100">
                Puente de compatibilidad{' '}
                <span className="text-cyan-300 font-mono">{parsedManifest.packageName}</span>
              </h1>
              <p className="text-sm text-slate-300 mt-1">
                Configura{' '}
                <span className="font-mono text-cyan-300">GetSystemTimePreciseAsFileTime</span>,
                conector <span className="font-mono text-cyan-300">version_bridge</span> y módulos
                de{' '}
                <span className="font-mono text-emerald-300">
                  windows-sys {parsedManifest.windowsSysVersion}
                </span>{' '}
                en espacio de usuario.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 tabular-nums shrink-0">
              <span>
                Destino <strong className="font-mono text-cyan-300">{options.targetArch}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Features <strong className="font-mono text-slate-100">{effectiveFeatures.length}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Shims <strong className="font-mono text-emerald-300">{activeShims.length}</strong>
              </span>
            </div>
          </section>

          {/* Centro de control visual directo */}
          <CentroControlWin7
            packageName={parsedManifest.packageName}
            options={options}
            crateLayoutMode={crateLayoutMode}
            activeShimsCount={activeShims.length}
            effectiveFeaturesCount={effectiveFeatures.length}
            selectedProgramsCount={selectedProgramIds.length}
            auditoria={auditoriaContinua}
            ultimoFeedback={ultimoFeedback}
            perfilHardware={perfilHardwareActual}
            onSelectPerfilHardware={setPerfilHwPreset}
            hallazgosAmenazas={hallazgosAmenazas}
            optimizacionActiva={optimizacionActiva}
            avOficialDetectado={avOficialDetectado}
            onOptimizarMaxAuto={handleOptimizarMaxAuto}
            onEscanearAmenazas={handleEscanearAmenazas}
            onRestaurarOptimizacion={handleRestaurarOptimizacion}
            onCuarentenaHallazgo={handleCuarentenaHallazgo}
            onIgnorarHallazgo={handleIgnorarHallazgo}
            reparacionVisualActiva={reparacionVisualActiva}
            chromeGpuDesactivada={chromeGpuDesactivada}
            cerrarChromeControlado={cerrarChromeControlado}
            usarPoliticaHkcuChrome={usarPoliticaHkcuChrome}
            navegadoresChromiumDetectados={navegadoresChromiumDetectados}
            onRepararFuentesVisual={handleRepararFuentesVisual}
            onRevertirFuentesVisual={handleRevertirFuentesVisual}
            onLanzarChromiumSinGpu={handleLanzarChromiumSinGpu}
            onToggleCerrarChromeControlado={() => setCerrarChromeControlado((v) => !v)}
            onTogglePoliticaHkcuChrome={() => setUsarPoliticaHkcuChrome((v) => !v)}
            onRepararChromeGpu={handleRepararChromeGpu}
            onRevertirChromeGpu={handleRevertirChromeGpu}
            onToggleMasterSwitch={handleToggleEmergencyPause}
            onAceptarActivar={handleAceptarActivar}
            onDenegarRevertir={handleDenegarRevertir}
            onEscanearPc={handleEscanearPc}
            onDiagnosticoRespaldo={handleDiagnosticoRespaldo}
            onDownloadBat={triggerTextDownload}
            onInspectArtifacts={() => setActiveTab('artifacts')}
            onUpdateVirtualOptions={(patch) =>
              setOptions((prev) => ({
                ...prev,
                ...patch,
              }))
            }
            onToggleSandboxMaster={handleToggleSandboxMaster}
            onToggleSandboxProgram={handleToggleSandboxProgram}
            onInspeccionarCaja={handleInspeccionarCaja}
            onAbrirCarpetaCaja={handleAbrirCarpetaCaja}
            onLimpiarCaja={handleLimpiarCaja}
            perfilesJsonDoc={perfilesJsonDoc}
            perfilesJsonRuta={perfilesJsonRuta}
            perfilesJsonOrigen={perfilesJsonOrigen}
            perfilesJsonError={perfilesJsonError}
            perfilesUltimaSyncMs={perfilesUltimaSyncMs}
            esDesktopElectron={esDesktopElectron}
            soportaVincularArchivo={soportaVincularArchivo}
            archivoVinculadoNombre={archivoVinculadoNombre}
            onRecargarPerfilesJson={() => void recargarPerfilesJson('Recarga manual')}
            onVincularArchivoPerfiles={() => void handleVincularArchivoPerfiles()}
            onImportarPerfilesJson={handleImportarPerfilesJson}
            onExportarPerfilesJson={handleExportarPerfilesJson}
            onAgregarProgramaJson={handleAgregarProgramaJson}
            onActualizarSwitchProgramaJson={handleActualizarSwitchProgramaJson}
            onEliminarProgramaJson={(clave) => void handleEliminarProgramaJson(clave)}
          />

          {/* Franja proactiva de supervisión continua visible desde cualquier pestaña */}
          {(auditoriaContinua.pendientesAutoCorreccion > 0 || options.emergencyPauseMode) && (
            <div
              className={`win7-angled-wrap ${
                options.emergencyPauseMode ? 'win7-tone-fuchsia' : 'win7-tone-cyan'
              }`}
            >
              <div
                className={`win7-angled-card px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                  options.emergencyPauseMode ? 'text-fuchsia-100' : 'text-cyan-100'
                }`}
              >
                <div className="flex items-center gap-2">
                  {options.emergencyPauseMode ? (
                    <AlertTriangle className="w-4 h-4 text-fuchsia-300 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0" />
                  )}
                  <span>
                    {options.emergencyPauseMode
                      ? `Interruptor en APAGADO: instalar_win7_bridge.bat generará ${options.bypassFlagPath} para iniciar sin parches.`
                      : auditoriaContinua.resumenEstadoEs}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {auditoriaContinua.pendientesAutoCorreccion > 0 && (
                    <button
                      type="button"
                      onClick={handleRepararAhora}
                      className="cyber-cut-sm px-2.5 py-1 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 transition-colors cursor-pointer"
                    >
                      Aplicar corrección ({auditoriaContinua.pendientesAutoCorreccion})
                    </button>
                  )}
                  {options.emergencyPauseMode && (
                    <button
                      type="button"
                      onClick={handleToggleEmergencyPause}
                      className="px-2.5 py-1 text-xs font-semibold text-fuchsia-100 bg-fuchsia-950/75 border border-fuchsia-300/65 rounded-sm hover:bg-fuchsia-900/70 transition-colors cursor-pointer"
                    >
                      Encender puente
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PESTAÑA: PERFILES Y OPCIONES */}
          {activeTab === 'compatibilidad' && (
            <CompatibilidadPanel
              isOptionActive={isCompatOptionActive}
              onToggleOption={handleToggleCompatOption}
              onApplyRecommended={handleApplyRecommendedCompat}
              onActivateAll={handleActivateAllCompat}
              onResetDefaults={handleResetCompatDefaults}
              currentOptions={options}
              selectedProgramIds={selectedProgramIds}
              onToggleProgram={handleToggleProgram}
              autoPilotoContinuo={autoPilotoContinuo}
              onToggleAutoPiloto={handleToggleAutoPiloto}
              onToggleEmergencyPause={handleToggleEmergencyPause}
              auditoria={auditoriaContinua}
              ultimosCambios={ultimosCambiosAgentes}
              onRepararAhora={handleRepararAhora}
              onInspectArtifacts={() => setActiveTab('artifacts')}
            />
          )}

          {/* PESTAÑA: INSPECCIONAR LIB.RS */}
          {activeTab === 'import_lib' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <div className="xl:col-span-7 cyber-panel overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-[#0a101d]">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-100">
                        Código fuente src/lib.rs
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Edita o pega código Rust cdylib para analizar exportaciones, precisión QPC y
                        ganchos en DllMain
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUserLibRs(INITIAL_USER_LIB_RS)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-cyan-200 bg-slate-900 border border-slate-700 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restablecer</span>
                    </button>
                  </div>
                  <div className="p-4">
                    <textarea
                      value={userLibRs}
                      onChange={(e) => setUserLibRs(e.target.value)}
                      spellCheck={false}
                      rows={16}
                      aria-label="Entrada de código Rust src/lib.rs"
                      className="w-full font-mono text-[13px] leading-6 bg-[#060911] text-slate-100 p-4 rounded-sm border border-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-400 resize-y"
                    />
                  </div>
                </div>

                <div className="xl:col-span-5 cyber-panel overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-slate-800 bg-[#0a101d]">
                    <h2 className="text-sm font-semibold text-slate-100">
                      Análisis estático y refinamiento
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Exportaciones detectadas, módulos importados y mejoras para Windows 7
                    </p>
                  </div>

                  <div className="p-4 space-y-5">
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Símbolos exportados</span>
                        <span className="font-mono text-cyan-300 text-right">
                          {parsedUserLib.exports.length > 0
                            ? parsedUserLib.exports.join(', ')
                            : 'Ninguno detectado'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Entrada DllMain</span>
                        <span className="font-medium text-slate-100 text-right">
                          {parsedUserLib.hasDllMain ? 'Presente (fdw_reason == 1)' : 'No encontrada'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Precisión delta QPC</span>
                        <span className="font-medium text-slate-100 text-right">
                          {parsedUserLib.hasQpcRefinement
                            ? 'Implementada'
                            : 'Redirección base (~15,6 ms)'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Gancho ntdll</span>
                        <span className="font-medium text-slate-100 text-right">
                          {parsedUserLib.hasNtdllHookIntent
                            ? 'Previsto en DLL_PROCESS_ATTACH'
                            : 'No detectado'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Guardia de procesos</span>
                        <span className="font-medium text-slate-100 text-right">
                          {parsedUserLib.hasSystemProcessGuard
                            ? parsedUserLib.hasLongPathExpansion
                              ? 'Activa (MAX_PATH + 32 768)'
                              : 'Activa (omite C:\\Windows\\)'
                            : 'No detectada'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Interruptor en disco</span>
                        <span className="font-mono text-slate-100 text-right truncate max-w-[220px]">
                          {parsedUserLib.bypassFlagPath || 'No configurado'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Ejecutables bloqueados</span>
                        <span className="font-mono text-slate-100 text-right tabular-nums">
                          {parsedUserLib.blockedProcesses.length} procesos
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Asignación de memoria</span>
                        <span className="font-medium text-slate-100 text-right">
                          {parsedUserLib.usesStdOsString
                            ? 'std (OsStringExt / Path)'
                            : 'Compatible con no_std'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Features importadas</span>
                        <span className="font-mono text-cyan-300 text-right">
                          {parsedUserLib.detectedFeatures.length > 0
                            ? parsedUserLib.detectedFeatures.join(', ')
                            : 'Ninguna'}
                        </span>
                      </div>
                    </div>

                    {parsedUserLib.recommendations.length > 0 && (
                      <div className="border-t border-slate-800 pt-4 space-y-2">
                        <div className="text-xs font-semibold text-slate-200">
                          Recomendaciones técnicas
                        </div>
                        <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
                          {parsedUserLib.recommendations.map((rec, idx) => (
                            <li
                              key={idx}
                              className="p-2.5 rounded-sm bg-[#090f1d] border border-slate-800"
                            >
                              {rec}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="border-t border-slate-800 pt-4 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => handleSyncFromUserLib(true)}
                        className="cyber-cut-sm w-full px-3.5 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 transition-colors cursor-pointer"
                      >
                        Generar lib.rs refinado (exportaciones + guardia)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSyncFromUserLib(false)}
                        className="w-full px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700 rounded-sm hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        Combinar con el catálogo activo y ver archivos
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Política de seguridad y rutas (sección plegable) */}
              <div className="cyber-panel overflow-hidden">
                <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#0a101d]">
                  <button
                    type="button"
                    onClick={() => setShowSafetyPolicy((v) => !v)}
                    aria-expanded={showSafetyPolicy}
                    className="flex-1 flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div>
                      <h2 className="text-sm font-semibold text-slate-100">
                        Política de seguridad y rutas (debe_activar_compatibilidad)
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Configura rutas de respaldo, interruptor en disco y procesos excluidos (
                        {options.blockedProcesses.length} bloqueados)
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 whitespace-nowrap shrink-0">
                      <span>{showSafetyPolicy ? 'Ocultar' : 'Editar rutas'}</span>
                      {showSafetyPolicy ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </button>
                </div>

                {showSafetyPolicy && (
                  <div className="p-4 border-t border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-5 space-y-4">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-300">
                          Interruptor de emergencia (BYPASS_FLAG_PATH)
                        </label>
                        <input
                          type="text"
                          value={options.bypassFlagPath}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, bypassFlagPath: e.target.value }))
                          }
                          disabled={!options.includeBypassFlag || !options.includeSystemProcessGuard}
                          className="w-full px-3 py-2 text-xs font-mono bg-[#060911] text-slate-100 border border-slate-700 rounded-sm focus:outline-none focus:ring-2 focus:ring-cyan-400 disabled:bg-slate-900 disabled:text-slate-500"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-300">
                          Ruta de despliegue AppInit_DLLs (sin espacios)
                        </label>
                        <input
                          type="text"
                          value={options.dllInstallPath}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, dllInstallPath: e.target.value }))
                          }
                          disabled={!options.includeRegistryCtl}
                          className="w-full px-3 py-2 text-xs font-mono bg-[#060911] text-slate-100 border border-slate-700 rounded-sm focus:outline-none focus:ring-2 focus:ring-cyan-400 disabled:bg-slate-900 disabled:text-slate-500"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-300">
                          Archivo de respaldo del Registro (REG_BACKUP_PATH)
                        </label>
                        <input
                          type="text"
                          value={options.registryBackupPath}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, registryBackupPath: e.target.value }))
                          }
                          disabled={!options.includeRegistryCtl}
                          className="w-full px-3 py-2 text-xs font-mono bg-[#060911] text-slate-100 border border-slate-700 rounded-sm focus:outline-none focus:ring-2 focus:ring-cyan-400 disabled:bg-slate-900 disabled:text-slate-500"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setOptions((prev) => ({
                            ...prev,
                            bypassFlagPath: DEFAULT_BYPASS_FLAG_PATH,
                            blockedProcesses: DEFAULT_BLOCKED_PROCESSES,
                            registryBackupPath: DEFAULT_REGISTRY_BACKUP_PATH,
                            dllInstallPath: DEFAULT_DLL_INSTALL_PATH,
                          }))
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-cyan-200 bg-slate-900 border border-slate-700 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restablecer política</span>
                      </button>
                    </div>

                    <div className="lg:col-span-7 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-300">
                          Procesos críticos excluidos (PROCESOS_BLOQUEADOS)
                        </span>
                        <span className="text-xs text-slate-400 tabular-nums font-mono">
                          {options.blockedProcesses.length} activos
                        </span>
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newBlockedProc}
                          onChange={(e) => setNewBlockedProc(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddBlockedProcess();
                            }
                          }}
                          placeholder="Añadir ejecutable (ej. wininit.exe)"
                          className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#060911] text-slate-100 placeholder:text-slate-500 border border-slate-700 rounded-sm focus:outline-none focus:ring-2 focus:ring-cyan-400"
                        />
                        <button
                          type="button"
                          onClick={handleAddBlockedProcess}
                          className="cyber-cut-sm inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Añadir</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {options.blockedProcesses.map((proc) => (
                          <button
                            key={proc}
                            type="button"
                            onClick={() => handleRemoveBlockedProcess(proc)}
                            title={`Quitar ${proc}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-mono text-slate-200 bg-[#090f1d] border border-slate-800 rounded-sm hover:bg-rose-950/50 hover:border-rose-500/50 hover:text-rose-200 transition-colors cursor-pointer"
                          >
                            <span className="truncate">{proc}</span>
                            <X className="w-3 h-3 shrink-0 opacity-70" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PESTAÑA: MANIFIESTO Y FEATURES */}
          {activeTab === 'manifest' && (
            <div className="space-y-6">
              {parsedManifest.warnings.length > 0 && (
                <div className="border border-amber-400/45 bg-amber-950/30 rounded-sm px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-sm text-amber-100">
                    <Wrench className="w-4 h-4 mt-0.5 text-amber-400 shrink-0" />
                    <div className="space-y-1">
                      {parsedManifest.warnings.map((warn, i) => (
                        <div key={i}>{warn}</div>
                      ))}
                    </div>
                  </div>
                  {parsedManifest.wasSingleLine && (
                    <button
                      type="button"
                      onClick={handleApplyFormattedToInput}
                      className="px-3 py-1.5 text-xs font-medium text-amber-100 bg-amber-950/80 border border-amber-400/50 rounded-sm hover:bg-amber-900/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Reemplazar entrada por TOML formateado
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                {/* Entrada Cargo.toml */}
                <div className="cyber-panel overflow-hidden">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-[#0a101d]">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-100">
                        Entrada Cargo.toml
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Pega un TOML completo o en una sola línea para analizarlo
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          handleRawManifestChange(DLL_5_FEATURE_CARGO_TOML);
                          setCrateLayoutMode('dll_only');
                          setOptions((prev) => ({
                            ...prev,
                            lockFeaturesToManifest: true,
                            includeSizeProfile: true,
                          }));
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-900/60 bg-cyan-950/60 border border-cyan-400/50 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        5 features (DLL)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleRawManifestChange(THREE_FEATURE_CARGO_TOML);
                          setCrateLayoutMode('full');
                          setOptions((prev) => ({
                            ...prev,
                            lockFeaturesToManifest: true,
                            includeRegistryCtl: true,
                          }));
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 bg-slate-900 border border-slate-700 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        3 features (CLI)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleRawManifestChange(MINIMAL_2_FEATURE_CARGO_TOML);
                          setOptions((prev) => ({
                            ...prev,
                            lockFeaturesToManifest: true,
                            includeRegistryCtl: false,
                          }));
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 bg-slate-900 border border-slate-700 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Mínimo (2)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleResetManifest();
                          setOptions((prev) => ({
                            ...prev,
                            lockFeaturesToManifest: false,
                          }));
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-cyan-200 bg-slate-900 border border-slate-700 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Base 4</span>
                      </button>
                    </div>
                  </div>
                  <div className="p-4">
                    <textarea
                      value={rawManifest}
                      onChange={(e) => handleRawManifestChange(e.target.value)}
                      spellCheck={false}
                      rows={11}
                      aria-label="Entrada Cargo.toml"
                      className="w-full font-mono text-[13px] leading-6 bg-[#060911] text-slate-100 p-3.5 rounded-sm border border-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-400 resize-y"
                    />
                  </div>
                </div>

                {/* Vista previa Cargo.toml reparado */}
                <CodeViewer
                  filename="Cargo.toml"
                  subtitle={`Manifiesto formateado · ${parsedManifest.crateTypes.join(', ')}`}
                  code={formattedCargoToml}
                  onDownload={() => triggerTextDownload('Cargo.toml', formattedCargoToml)}
                />
              </div>

              {/* Matriz de features windows-sys */}
              <div className="cyber-panel overflow-hidden">
                <div className="px-4 py-3.5 border-b border-slate-800 bg-[#0a101d] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-100">
                      Matriz de features windows-sys {parsedManifest.windowsSysVersion}
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Activa o desactiva módulos Win32 o sincronízalos según los shims y QPC
                    </p>
                  </div>
                  <div className="text-xs font-mono text-cyan-300 tabular-nums">
                    {effectiveFeatures.length} de {FEATURE_CATALOG.length} activas
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#090f1d] text-xs font-semibold text-slate-300">
                        <th className="py-2.5 pl-4 pr-3 w-12">Usar</th>
                        <th className="py-2.5 px-3">Feature</th>
                        <th className="py-2.5 px-3">Módulo Rust</th>
                        <th className="py-2.5 px-3">Propósito en Win7 Bridge</th>
                        <th className="py-2.5 pl-3 pr-4 text-right">Origen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 text-sm">
                      {FEATURE_CATALOG.map((feat) => {
                        const isRequired =
                          !options.lockFeaturesToManifest && requiredByActiveShims.has(feat.id);
                        const isChecked = effectiveFeatures.includes(feat.id);
                        return (
                          <tr key={feat.id} className="hover:bg-[#11192d] transition-colors">
                            <td className="py-3 pl-4 pr-3">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={isRequired}
                                onChange={() => toggleFeature(feat.id)}
                                aria-label={`Activar o desactivar ${feat.id}`}
                                className="rounded-xs border-slate-600 bg-slate-900 disabled:opacity-60"
                              />
                            </td>
                            <td className="py-3 px-3 font-mono text-xs font-medium text-cyan-300 whitespace-nowrap">
                              {feat.id}
                            </td>
                            <td className="py-3 px-3 font-mono text-xs text-slate-300 whitespace-nowrap">
                              {feat.modulePath}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-300 max-w-md">
                              {feat.purpose}
                            </td>
                            <td className="py-3 pl-3 pr-4 text-right text-xs text-slate-400 whitespace-nowrap">
                              {isRequired
                                ? 'Requerida por shim activo'
                                : feat.inInitialManifest
                                ? 'Desde Cargo.toml'
                                : isChecked
                                ? 'Añadida manualmente'
                                : 'Opcional'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* PESTAÑA: CATÁLOGO DE SHIMS WIN32 */}
          {activeTab === 'shims' && (
            <div className="space-y-6">
              {/* Barra de filtros y búsqueda */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0a0f1d] border border-slate-800 rounded-sm">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        categoryFilter === cat
                          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'
                          : 'border-transparent text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="relative w-full lg:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filtrar exportaciones, DLL o API..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#090f1d] text-slate-100 placeholder:text-slate-500 border border-slate-700 rounded-sm focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* Tabla de selección de shims */}
                <div className="xl:col-span-7 cyber-panel overflow-hidden">
                  {filteredShims.length === 0 ? (
                    <div className="py-12 px-6 text-center">
                      <p className="text-sm font-medium text-slate-100">
                        Ningún shim Win32 coincide con el filtro actual
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Limpia la búsqueda o vuelve a mostrar todas las categorías.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setCategoryFilter('Todas');
                        }}
                        className="cyber-cut-sm mt-4 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 transition-colors cursor-pointer"
                      >
                        Limpiar filtros
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 bg-[#090f1d] text-xs font-semibold text-slate-300">
                            <th className="py-2.5 pl-4 pr-2 w-10">Exportar</th>
                            <th className="py-2.5 px-3">Símbolo Win32</th>
                            <th className="py-2.5 px-3">Categoría</th>
                            <th className="py-2.5 pl-3 pr-4">Versión mínima</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800 text-sm">
                          {filteredShims.map((shim) => {
                            const checked = selectedShimIds.includes(shim.id);
                            const needsThreading =
                              shim.requiredFeatures.includes('Win32_System_Threading') &&
                              !effectiveFeatures.includes('Win32_System_Threading');
                            const isFocused = focusedShim.id === shim.id;
                            return (
                              <tr
                                key={shim.id}
                                onClick={() => setFocusedShimId(shim.id)}
                                className={`cursor-pointer transition-colors ${
                                  isFocused ? 'bg-cyan-950/35' : 'hover:bg-[#11192d]'
                                }`}
                              >
                                <td
                                  className="py-3 pl-4 pr-2"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked && !needsThreading}
                                    disabled={needsThreading}
                                    onChange={() => toggleShim(shim.id)}
                                    aria-label={`Exportar ${shim.exportName}`}
                                    className="rounded-xs border-slate-600 bg-slate-900 disabled:opacity-40"
                                  />
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-mono text-xs font-semibold text-cyan-300">
                                    {shim.exportName}
                                  </div>
                                  <div className="text-xs text-slate-400 font-mono mt-0.5">
                                    {needsThreading
                                      ? 'Requiere Win32_System_Threading en Cargo.toml'
                                      : shim.sourceDll}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-xs text-slate-300 whitespace-nowrap">
                                  {shim.category}
                                </td>
                                <td className="py-3 pl-3 pr-4 text-xs text-slate-400 whitespace-nowrap">
                                  {shim.introducedIn}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Inspector del shim seleccionado */}
                <div className="xl:col-span-5 cyber-panel overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-slate-800 bg-[#0a101d] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold font-mono text-cyan-300 truncate">
                        {focusedShim.exportName}
                      </h2>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {focusedShim.category} · {focusedShim.introducedIn}
                      </div>
                    </div>
                    {selectedShimIds.includes(focusedShim.id) ? (
                      <div className="win7-angled-wrap win7-interactive win7-tone-emerald shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleShim(focusedShim.id)}
                          className="win7-angled-card-sm px-3 py-1.5 text-xs font-semibold text-emerald-100 whitespace-nowrap cursor-pointer"
                        >
                          Incluido en DLL
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleShim(focusedShim.id)}
                        className="cyber-cut-sm px-3 py-1.5 text-xs font-semibold bg-cyan-400 text-slate-950 hover:bg-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Añadir a DLL
                      </button>
                    )}
                  </div>

                  <div className="p-4 space-y-4">
                    <div>
                      <div className="text-xs font-semibold text-slate-400 mb-1">
                        Firma de exportación en C
                      </div>
                      <pre className="text-xs font-mono bg-[#060911] border border-slate-800 text-slate-100 p-3 rounded-sm overflow-x-auto whitespace-pre-wrap">
                        {focusedShim.signature}
                      </pre>
                    </div>

                    <div className="text-xs text-slate-300 leading-relaxed">
                      {focusedShim.description}
                    </div>

                    <div className="border-t border-slate-800 pt-3 space-y-2 text-xs">
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">DLL / API Set de origen</span>
                        <span className="font-mono text-cyan-300 text-right">
                          {focusedShim.apiSet}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Estrategia de respaldo</span>
                        <span className="text-slate-200 text-right">{focusedShim.strategy}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-400">Features requeridas</span>
                        <span className="font-mono text-slate-200 text-right">
                          {focusedShim.requiredFeatures.join(', ')}
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-slate-400 mb-1">
                        Vista previa de implementación en Rust
                      </div>
                      <pre className="text-xs font-mono bg-[#060911] border border-slate-800 text-slate-100 p-3 rounded-sm overflow-x-auto max-h-60 overflow-y-auto">
                        {focusedShim.rustImpl}
                      </pre>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PESTAÑA: ARCHIVOS GENERADOS */}
          {activeTab === 'artifacts' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0a0f1d] border border-slate-800 rounded-sm w-fit">
                  <button
                    type="button"
                    onClick={() => setCrateLayoutMode('dll_only')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      crateLayoutMode === 'dll_only'
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'
                        : 'border-transparent text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Estructura DLL ({parsedManifest.packageName}_dll/)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCrateLayoutMode('full')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      crateLayoutMode === 'full'
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'
                        : 'border-transparent text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Paquete completo (+ CLI y enlazador)
                  </button>
                </div>

                <div className="text-xs text-slate-400 tabular-nums">
                  {artifactKeys.length} archivos en{' '}
                  <span className="font-mono text-cyan-300">{parsedManifest.packageName}_dll/</span>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Árbol interactivo de carpetas del crate */}
                <div className="xl:col-span-4 cyber-panel overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-800 bg-[#0a101d] flex items-center gap-2">
                    <Folder className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="text-xs font-semibold font-mono text-slate-100">
                      {parsedManifest.packageName}_dll/
                    </span>
                  </div>
                  <div className="p-2.5 space-y-1 font-mono text-xs">
                    {(['cargo', 'def', 'build', 'instalar_bat'] as ArtifactFileKey[])
                      .filter((k) => Boolean(generatedFiles[k]))
                      .map((key) => {
                        const file = generatedFiles[key];
                        const active = safeSelectedArtifact === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setSelectedArtifact(key)}
                            className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                                : 'text-slate-300 hover:bg-slate-800/70'
                            }`}
                          >
                            <FileCode className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{file.filename}</span>
                          </button>
                        );
                      })}

                    {generatedFiles.config && (
                      <div className="pt-1 space-y-1">
                        <div className="flex items-center gap-2 px-2.5 py-1 text-slate-400">
                          <Folder className="w-3.5 h-3.5 shrink-0 text-cyan-500/80" />
                          <span>.cargo/</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('config')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'config'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">config.toml</span>
                        </button>
                      </div>
                    )}

                    <div className="pt-1 space-y-1">
                      <div className="flex items-center gap-2 px-2.5 py-1 text-slate-400">
                        <Folder className="w-3.5 h-3.5 shrink-0 text-cyan-500/80" />
                        <span>src/</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedArtifact('lib')}
                        className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                          safeSelectedArtifact === 'lib'
                            ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                            : 'text-slate-300 hover:bg-slate-800/70'
                        }`}
                      >
                        <FileCode className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">lib.rs</span>
                      </button>

                      {generatedFiles.guardia_estabilidad && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('guardia_estabilidad')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'guardia_estabilidad'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                          <span className="truncate">guardia_estabilidad.rs</span>
                        </button>
                      )}

                      {generatedFiles.version_bridge && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('version_bridge')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'version_bridge'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
                          <span className="truncate">version_bridge.rs</span>
                        </button>
                      )}

                      {generatedFiles.vista_virtual && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('vista_virtual')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'vista_virtual'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                          <span className="truncate">vista_virtual.rs</span>
                        </button>
                      )}

                      {generatedFiles.hijos_portal && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('hijos_portal')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'hijos_portal'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                          <span className="truncate">hijos_portal.rs</span>
                        </button>
                      )}

                      {generatedFiles.caja_aislamiento && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('caja_aislamiento')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'caja_aislamiento'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-cyan-300" />
                          <span className="truncate">caja_aislamiento.rs</span>
                        </button>
                      )}

                      {generatedFiles.api_shims && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('api_shims')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'api_shims'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-fuchsia-400" />
                          <span className="truncate">api_shims.rs</span>
                        </button>
                      )}

                      {generatedFiles.app_settings && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('app_settings')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'app_settings'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">app_settings.rs</span>
                        </button>
                      )}

                      {generatedFiles.install_env && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('install_env')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'install_env'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">install_env.rs</span>
                        </button>
                      )}

                      {generatedFiles.auto_config && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('auto_config')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'auto_config'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">auto_config.rs</span>
                        </button>
                      )}

                      {generatedFiles.drivers_diag && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('drivers_diag')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'drivers_diag'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">drivers_diag.rs</span>
                        </button>
                      )}

                      {generatedFiles.system_readiness && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('system_readiness')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'system_readiness'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">system_readiness.rs</span>
                        </button>
                      )}

                      {generatedFiles.optimizador_adaptativo && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('optimizador_adaptativo')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'optimizador_adaptativo'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                          <span className="truncate">optimizador_adaptativo.rs</span>
                        </button>
                      )}

                      {generatedFiles.perfil_hardware && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('perfil_hardware')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'perfil_hardware'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                          <span className="truncate">perfil_hardware.rs</span>
                        </button>
                      )}

                      {generatedFiles.ajustes_win7 && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('ajustes_win7')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'ajustes_win7'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-cyan-300" />
                          <span className="truncate">ajustes_win7.rs</span>
                        </button>
                      )}

                      {generatedFiles.auditoria_seguridad && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('auditoria_seguridad')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'auditoria_seguridad'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                          <span className="truncate">auditoria_seguridad.rs</span>
                        </button>
                      )}

                      {generatedFiles.reparador_visual && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('reparador_visual')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'reparador_visual'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-cyan-300" />
                          <span className="truncate">reparador_visual.rs</span>
                        </button>
                      )}

                      {generatedFiles.instalador_fuentes && (
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('instalador_fuentes')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'instalador_fuentes'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                          <span className="truncate">instalador_fuentes.rs</span>
                        </button>
                      )}

                      {(generatedFiles.ctl || generatedFiles.agente) && (
                        <>
                          <div className="flex items-center gap-2 pl-7 pr-2.5 py-1 text-slate-400">
                            <Folder className="w-3.5 h-3.5 shrink-0 text-cyan-500/80" />
                            <span>bin/</span>
                          </div>
                          {generatedFiles.ctl && (
                            <button
                              type="button"
                              onClick={() => setSelectedArtifact('ctl')}
                              className={`w-full flex items-center gap-2 pl-12 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                                safeSelectedArtifact === 'ctl'
                                  ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                                  : 'text-slate-300 hover:bg-slate-800/70'
                              }`}
                            >
                              <FileCode className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{parsedManifest.packageName}_ctl.rs</span>
                            </button>
                          )}
                          {generatedFiles.agente && (
                            <button
                              type="button"
                              onClick={() => setSelectedArtifact('agente')}
                              className={`w-full flex items-center gap-2 pl-12 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                                safeSelectedArtifact === 'agente'
                                  ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                                  : 'text-slate-300 hover:bg-slate-800/70'
                              }`}
                            >
                              <FileCode className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">win7_agente_local.rs</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    {generatedFiles.prop_cargo && (
                      <div className="pt-1 space-y-1">
                        <div className="flex items-center gap-2 px-2.5 py-1 text-slate-400">
                          <Folder className="w-3.5 h-3.5 shrink-0 text-cyan-500/80" />
                          <span>win7_prop_shell/</span>
                        </div>
                        {(
                          [
                            ['prop_cargo', 'Cargo.toml'],
                            ['prop_def', 'win7_prop_shell.def'],
                            ['prop_build', 'build.rs'],
                          ] as Array<[ArtifactFileKey, string]>
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setSelectedArtifact(key)}
                            className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                              safeSelectedArtifact === key
                                ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                                : 'text-slate-300 hover:bg-slate-800/70'
                            }`}
                          >
                            <FileCode className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{label}</span>
                          </button>
                        ))}
                        <div className="flex items-center gap-2 pl-7 pr-2.5 py-1 text-slate-400">
                          <Folder className="w-3.5 h-3.5 shrink-0 text-cyan-500/80" />
                          <span>src/</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('prop_lib')}
                          className={`w-full flex items-center gap-2 pl-12 pr-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'prop_lib'
                              ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/35'
                              : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">lib.rs</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Visor de archivo seleccionado */}
                <div className="xl:col-span-8">
                  <CodeViewer
                    filename={`${parsedManifest.packageName}_dll/${generatedFiles[safeSelectedArtifact].filename}`}
                    subtitle={generatedFiles[safeSelectedArtifact].subtitle}
                    code={generatedFiles[safeSelectedArtifact].content}
                    onDownload={() =>
                      triggerTextDownload(
                        generatedFiles[safeSelectedArtifact].filename.split('/').pop() ||
                          'archivo.txt',
                        generatedFiles[safeSelectedArtifact].content
                      )
                    }
                  />
                </div>
              </div>

              <div className="cyber-panel px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-300 leading-relaxed">
                  Compila localmente dentro de{' '}
                  <code className="font-mono text-cyan-300 bg-[#060911] border border-slate-800 px-1.5 py-0.5 rounded-xs">
                    {parsedManifest.packageName}_dll/
                  </code>{' '}
                  con{' '}
                  <code className="font-mono text-cyan-300 bg-[#060911] border border-slate-800 px-1.5 py-0.5 rounded-xs">
                    cargo build --release --target{' '}
                    {options.targetArch === 'x86_64'
                      ? 'x86_64-pc-windows-msvc'
                      : 'i686-pc-windows-msvc'}
                  </code>
                  {crateLayoutMode === 'full' && (
                    <>
                      {' '}
                      y luego{' '}
                      <code className="font-mono text-cyan-300 bg-[#060911] border border-slate-800 px-1.5 py-0.5 rounded-xs">
                        cargo build --release --target{' '}
                        {options.targetArch === 'x86_64'
                          ? 'x86_64-pc-windows-msvc'
                          : 'i686-pc-windows-msvc'}{' '}
                        --manifest-path win7_prop_shell\Cargo.toml
                      </code>
                    </>
                  )}{' '}
                  para generar{' '}
                  <code className="font-mono text-emerald-300 bg-[#060911] border border-slate-800 px-1.5 py-0.5 rounded-xs">
                    {parsedManifest.packageName}.dll
                  </code>
                  {includeCtlInOutput && (
                    <>
                      {', '}
                      <code className="font-mono text-emerald-300 bg-[#060911] border border-slate-800 px-1.5 py-0.5 rounded-xs">
                        win7_agente_local.exe
                      </code>
                    </>
                  )}
                  {crateLayoutMode === 'full' && (
                    <>
                      {' '}
                      y{' '}
                      <code className="font-mono text-emerald-300 bg-[#060911] border border-slate-800 px-1.5 py-0.5 rounded-xs">
                        win7_prop_shell.dll
                      </code>{' '}
                      (despliega en{' '}
                      <code className="font-mono text-cyan-300 bg-[#060911] border border-slate-800 px-1.5 py-0.5 rounded-xs">
                        C:\Program Files\Win7Bridge\
                      </code>{' '}
                      con{' '}
                      <code className="font-mono text-cyan-300 bg-[#060911] border border-slate-800 px-1.5 py-0.5 rounded-xs">
                        instalar_win7_bridge.bat
                      </code>
                      )
                    </>
                  )}
                  .
                </div>
                <button
                  type="button"
                  onClick={handleDownloadBundle}
                  className="cyber-cut-sm px-3 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Descargar los {artifactKeys.length} archivos
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

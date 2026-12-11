import {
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
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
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
import { parseLibRs } from './utils/libRsParser';
import {
  generateAgenteLocalRs,
  generateBuildRs,
  generateCargoConfig,
  generateInstalarBat,
  generateLibRs,
  generateModuleDef,
  generatePropShellBuildRs,
  generatePropShellCargoToml,
  generatePropShellDef,
  generatePropShellLibRs,
  generateRegistryCtlRs,
  GeneratorOptions,
} from './utils/rustGenerator';

type WorkspaceTab = 'compatibilidad' | 'manifest' | 'import_lib' | 'shims' | 'artifacts';
type ArtifactFileKey =
  | 'cargo'
  | 'lib'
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

export default function App() {
  const [rawManifest, setRawManifest] = useState<string>(DLL_5_FEATURE_CARGO_TOML);
  const [userLibRs, setUserLibRs] = useState<string>(INITIAL_USER_LIB_RS);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('compatibilidad');
  const [selectedArtifact, setSelectedArtifact] = useState<ArtifactFileKey>('cargo');

  const parsedManifest = useMemo(() => parseCargoToml(rawManifest), [rawManifest]);
  const parsedUserLib = useMemo(() => parseLibRs(userLibRs), [userLibRs]);

  const [enabledFeatures, setEnabledFeatures] = useState<WindowsSysFeature[]>(() =>
    parseCargoToml(DLL_5_FEATURE_CARGO_TOML).features
  );

  const [selectedShimIds, setSelectedShimIds] = useState<string[]>([
    'get_system_time_precise',
    'wait_on_address',
    'wake_by_address_single',
    'wake_by_address_all',
  ]);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | ShimCategory>('Todas');
  const [focusedShimId, setFocusedShimId] = useState<string>('get_system_time_precise');

  const [options, setOptions] = useState<GeneratorOptions>({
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
  });

  const [newBlockedProc, setNewBlockedProc] = useState('');
  const [headerCopied, setHeaderCopied] = useState(false);

  // Secciones plegables para mantener una interfaz compacta
  const [showBuildSettings, setShowBuildSettings] = useState(false);
  const [showSecuritySettings, setShowSecuritySettings] = useState(false);
  const [showSafetyPolicy, setShowSafetyPolicy] = useState(false);
  const [crateLayoutMode, setCrateLayoutMode] = useState<CrateLayoutMode>('dll_only');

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

  const includeCtlInOutput = crateLayoutMode === 'full' && options.includeRegistryCtl;

  const formattedCargoToml = useMemo(() => {
    const manifestFeatures = new Set<WindowsSysFeature>(effectiveFeatures);
    if (includeCtlInOutput) {
      manifestFeatures.add('Win32_System_Registry');
      manifestFeatures.add('Win32_System_SystemInformation');
    }

    return formatCargoToml(
      parsedManifest,
      Array.from(manifestFeatures),
      options.includeSizeProfile,
      includeCtlInOutput
    );
  }, [parsedManifest, effectiveFeatures, options.includeSizeProfile, includeCtlInOutput]);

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
          : 'Tabla de definición de exportaciones DLL',
        content: generateModuleDef(
          parsedManifest,
          compilableActiveShims,
          options.includeForwarders
        ),
      },
      lib: {
        filename: 'src/lib.rs',
        subtitle: `${compilableActiveShims.length} exportaciones Win32 cdylib · ${
          options.noStd ? 'no_std' : 'std'
        }`,
        content: generateLibRs(compilableActiveShims, effectiveFeatures, options),
      },
    };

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
          'Agente CLI local: diagnostico, activar, pausar (disable.flag) y restaurar en Windows 7',
        content: generateAgenteLocalRs(parsedManifest, options),
      };
    }

    if (crateLayoutMode === 'full') {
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
        subtitle: 'Instalador en C:\\Program Files\\Win7Bridge\\ y registro COM (Administrador)',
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

  const handleAplicarAutoconfiguracion = useCallback(
    (payload: {
      shimIds: string[];
      features: WindowsSysFeature[];
      options: GeneratorOptions;
    }) => {
      setSelectedShimIds(payload.shimIds);
      setEnabledFeatures(payload.features);
      setOptions(payload.options);
      setCrateLayoutMode('full');
    },
    []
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
    try {
      await navigator.clipboard.writeText(file.content);
      setHeaderCopied(true);
      window.setTimeout(() => setHeaderCopied(false), 1800);
    } catch {
      setHeaderCopied(false);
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
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Barra superior */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 h-14 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Win7 Bridge Studio
          </span>
          <span className="text-slate-300 select-none hidden sm:inline" aria-hidden="true">
            /
          </span>
          <span className="text-sm font-mono text-slate-600 truncate hidden sm:inline">
            {parsedManifest.packageName}
          </span>
          <span className="text-slate-300 select-none hidden md:inline" aria-hidden="true">
            /
          </span>
          <span className="text-sm text-slate-500 truncate hidden md:inline">{activeBreadcrumb}</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleCopyCurrentArtifact}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {headerCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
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
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar paquete</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row max-w-[1440px] w-full mx-auto">
        {/* Barra lateral izquierda */}
        <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white px-4 py-5 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            <div>
              <div className="px-2.5 text-xs font-semibold text-slate-500 mb-2">
                Espacio de trabajo
              </div>
              <nav className="space-y-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('compatibilidad')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'compatibilidad'
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 shrink-0" />
                    <span>Perfiles y opciones</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {OPCIONES_COMPATIBILIDAD.filter((o) => isCompatOptionActive(o)).length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('import_lib')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'import_lib'
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <FileInput className="w-4 h-4 shrink-0" />
                    <span>Inspeccionar lib.rs</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {parsedUserLib.exports.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('manifest')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'manifest'
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>Manifiesto y features</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {effectiveFeatures.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('shims')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'shims'
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Layers className="w-4 h-4 shrink-0" />
                    <span>Catálogo Win32</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {activeShims.length}/{WIN7_SHIM_CATALOG.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('artifacts')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === 'artifacts'
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Code2 className="w-4 h-4 shrink-0" />
                    <span>Archivos generados</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {artifactKeys.length}
                  </span>
                </button>
              </nav>
            </div>

            {/* Arquitectura + Secciones plegables compactas */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="px-2.5">
                <div className="text-xs font-medium text-slate-700 mb-1.5">Arquitectura</div>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, targetArch: 'x86_64' }))}
                    className={`py-1.5 text-xs font-mono font-medium rounded transition-colors cursor-pointer ${
                      options.targetArch === 'x86_64'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    64 bits
                  </button>
                  <button
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, targetArch: 'i686' }))}
                    className={`py-1.5 text-xs font-mono font-medium rounded transition-colors cursor-pointer ${
                      options.targetArch === 'i686'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    32 bits
                  </button>
                </div>
              </div>

              {/* Grupo plegable 1: Compilación y enlace */}
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowBuildSettings((v) => !v)}
                  aria-expanded={showBuildSettings}
                  className="w-full px-2.5 py-2 bg-slate-50/80 hover:bg-slate-100 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                >
                  <span className="text-xs font-semibold text-slate-700 truncate">
                    Compilación y enlace
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    <span>{buildActiveCount}/5</span>
                    {showBuildSettings ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>
                {showBuildSettings && (
                  <div className="p-2.5 space-y-2.5 border-t border-slate-200 bg-white">
                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.useQpcPreciseTime}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, useQpcPreciseTime: e.target.checked }))
                        }
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="text-xs text-slate-700 leading-snug">
                        Interpolación QPC en{' '}
                        <span className="font-mono text-slate-900">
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
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="text-xs text-slate-700 leading-snug">
                        Ganchos <span className="font-mono text-slate-900">ntdll</span> en{' '}
                        <span className="font-mono text-slate-900">DllMain</span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.noStd}
                        onChange={(e) => setOptions((o) => ({ ...o, noStd: e.target.checked }))}
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="text-xs text-slate-700 leading-snug">
                        Generar DLL con <span className="font-mono text-slate-900">#![no_std]</span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.includeSizeProfile}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, includeSizeProfile: e.target.checked }))
                        }
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="text-xs text-slate-700 leading-snug">
                        Perfil reducido <span className="font-mono text-slate-900">opt-level = "z"</span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.includeForwarders}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, includeForwarders: e.target.checked }))
                        }
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="text-xs text-slate-700 leading-snug">
                        Forwarders <span className="font-mono text-slate-900">kernel32</span> en{' '}
                        <span className="font-mono text-slate-900">.def</span>
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {/* Grupo plegable 2: Seguridad y despliegue */}
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowSecuritySettings((v) => !v)}
                  aria-expanded={showSecuritySettings}
                  className="w-full px-2.5 py-2 bg-slate-50/80 hover:bg-slate-100 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                >
                  <span className="text-xs font-semibold text-slate-700 truncate">
                    Seguridad y despliegue
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    <span>{securityActiveCount}/4</span>
                    {showSecuritySettings ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>
                {showSecuritySettings && (
                  <div className="p-2.5 space-y-2.5 border-t border-slate-200 bg-white">
                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.includeSystemProcessGuard}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, includeSystemProcessGuard: e.target.checked }))
                        }
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="text-xs text-slate-700 leading-snug">
                        Omitir <span className="font-mono text-slate-900">C:\Windows\</span> y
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
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:opacity-50"
                      />
                      <span className="text-xs text-slate-700 leading-snug">
                        Interruptor en disco{' '}
                        <span className="font-mono text-slate-900">disable.flag</span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={options.lockFeaturesToManifest}
                        onChange={(e) =>
                          setOptions((o) => ({ ...o, lockFeaturesToManifest: e.target.checked }))
                        }
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="text-xs text-slate-700 leading-snug">
                        Fijar features a <span className="font-mono text-slate-900">Cargo.toml</span>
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
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span className="text-xs text-slate-700 leading-snug">
                        Generar CLI <span className="font-mono text-slate-900">AppInit_DLLs</span> (
                        <span className="font-mono text-slate-900">win7_bridge_ctl</span>)
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 px-2.5 text-xs text-slate-500 space-y-1">
            <div className="font-medium text-slate-700">Resumen del crate</div>
            <div className="font-mono tabular-nums">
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
          <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Puente de compatibilidad {parsedManifest.packageName}
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Configura{' '}
                <span className="font-mono text-slate-800">GetSystemTimePreciseAsFileTime</span>{' '}
                con calibración QPC, ganchos en <span className="font-mono text-slate-800">ntdll</span>{' '}
                y features de{' '}
                <span className="font-mono text-slate-800">
                  windows-sys {parsedManifest.windowsSysVersion}
                </span>
                .
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums shrink-0">
              <span>
                Destino <strong className="font-mono text-slate-900">{options.targetArch}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Features <strong className="font-mono text-slate-900">{effectiveFeatures.length}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Shims <strong className="font-mono text-slate-900">{activeShims.length}</strong>
              </span>
            </div>
          </section>

          {/* PESTAÑA: PERFILES Y OPCIONES */}
          {activeTab === 'compatibilidad' && (
            <CompatibilidadPanel
              isOptionActive={isCompatOptionActive}
              onToggleOption={handleToggleCompatOption}
              onApplyRecommended={handleApplyRecommendedCompat}
              onActivateAll={handleActivateAllCompat}
              onResetDefaults={handleResetCompatDefaults}
              currentOptions={options}
              onAplicarAutoconfiguracion={handleAplicarAutoconfiguracion}
              onInspectArtifacts={() => setActiveTab('artifacts')}
            />
          )}

          {/* PESTAÑA: INSPECCIONAR LIB.RS */}
          {activeTab === 'import_lib' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <div className="xl:col-span-7 border border-slate-200 rounded-lg bg-white overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50/70">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Código fuente src/lib.rs
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Edita o pega código Rust cdylib para analizar exportaciones, precisión QPC y
                        ganchos en DllMain
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUserLibRs(INITIAL_USER_LIB_RS)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                      className="w-full font-mono text-[13px] leading-6 bg-slate-950 text-slate-100 p-4 rounded-md border border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
                    />
                  </div>
                </div>

                <div className="xl:col-span-5 border border-slate-200 rounded-lg bg-white overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Análisis estático y refinamiento
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Exportaciones detectadas, módulos importados y mejoras para Windows 7
                    </p>
                  </div>

                  <div className="p-4 space-y-5">
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Símbolos exportados</span>
                        <span className="font-mono text-slate-900 text-right">
                          {parsedUserLib.exports.length > 0
                            ? parsedUserLib.exports.join(', ')
                            : 'Ninguno detectado'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Entrada DllMain</span>
                        <span className="font-medium text-slate-900 text-right">
                          {parsedUserLib.hasDllMain ? 'Presente (fdw_reason == 1)' : 'No encontrada'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Precisión delta QPC</span>
                        <span className="font-medium text-slate-900 text-right">
                          {parsedUserLib.hasQpcRefinement
                            ? 'Implementada'
                            : 'Redirección base (~15,6 ms)'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Gancho ntdll</span>
                        <span className="font-medium text-slate-900 text-right">
                          {parsedUserLib.hasNtdllHookIntent
                            ? 'Previsto en DLL_PROCESS_ATTACH'
                            : 'No detectado'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Guardia de procesos</span>
                        <span className="font-medium text-slate-900 text-right">
                          {parsedUserLib.hasSystemProcessGuard
                            ? parsedUserLib.hasLongPathExpansion
                              ? 'Activa (MAX_PATH + 32 768)'
                              : 'Activa (omite C:\\Windows\\)'
                            : 'No detectada'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Interruptor en disco</span>
                        <span className="font-mono text-slate-900 text-right truncate max-w-[220px]">
                          {parsedUserLib.bypassFlagPath || 'No configurado'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Ejecutables bloqueados</span>
                        <span className="font-mono text-slate-900 text-right tabular-nums">
                          {parsedUserLib.blockedProcesses.length} procesos
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Asignación de memoria</span>
                        <span className="font-medium text-slate-900 text-right">
                          {parsedUserLib.usesStdOsString
                            ? 'std (OsStringExt / Path)'
                            : 'Compatible con no_std'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Features importadas</span>
                        <span className="font-mono text-slate-900 text-right">
                          {parsedUserLib.detectedFeatures.length > 0
                            ? parsedUserLib.detectedFeatures.join(', ')
                            : 'Ninguna'}
                        </span>
                      </div>
                    </div>

                    {parsedUserLib.recommendations.length > 0 && (
                      <div className="border-t border-slate-200 pt-4 space-y-2">
                        <div className="text-xs font-semibold text-slate-700">
                          Recomendaciones técnicas
                        </div>
                        <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
                          {parsedUserLib.recommendations.map((rec, idx) => (
                            <li
                              key={idx}
                              className="p-2.5 rounded-md bg-slate-50 border border-slate-200"
                            >
                              {rec}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="border-t border-slate-200 pt-4 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => handleSyncFromUserLib(true)}
                        className="w-full px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors cursor-pointer"
                      >
                        Generar lib.rs refinado (exportaciones + guardia)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSyncFromUserLib(false)}
                        className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
                      >
                        Combinar con el catálogo activo y ver archivos
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Política de seguridad y rutas (sección plegable) */}
              <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => setShowSafetyPolicy((v) => !v)}
                    aria-expanded={showSafetyPolicy}
                    className="flex-1 flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Política de seguridad y rutas (debe_activar_compatibilidad)
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Configura rutas de respaldo, interruptor en disco y procesos excluidos (
                        {options.blockedProcesses.length} bloqueados)
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0">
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
                  <div className="p-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-5 space-y-4">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          Interruptor de emergencia (BYPASS_FLAG_PATH)
                        </label>
                        <input
                          type="text"
                          value={options.bypassFlagPath}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, bypassFlagPath: e.target.value }))
                          }
                          disabled={!options.includeBypassFlag || !options.includeSystemProcessGuard}
                          className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-400"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          Ruta de despliegue AppInit_DLLs (sin espacios)
                        </label>
                        <input
                          type="text"
                          value={options.dllInstallPath}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, dllInstallPath: e.target.value }))
                          }
                          disabled={!options.includeRegistryCtl}
                          className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-400"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          Archivo de respaldo del Registro (REG_BACKUP_PATH)
                        </label>
                        <input
                          type="text"
                          value={options.registryBackupPath}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, registryBackupPath: e.target.value }))
                          }
                          disabled={!options.includeRegistryCtl}
                          className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-400"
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
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restablecer política</span>
                      </button>
                    </div>

                    <div className="lg:col-span-7 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">
                          Procesos críticos excluidos (PROCESOS_BLOQUEADOS)
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums">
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
                          className="flex-1 px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          onClick={handleAddBlockedProcess}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 hover:text-red-800 transition-colors cursor-pointer"
                          >
                            <span className="truncate">{proc}</span>
                            <X className="w-3 h-3 shrink-0 opacity-60" />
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
                <div className="border border-amber-200 bg-amber-50/70 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-sm text-amber-900">
                    <Wrench className="w-4 h-4 mt-0.5 text-amber-700 shrink-0" />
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
                      className="px-3 py-1.5 text-xs font-medium text-amber-950 bg-white border border-amber-300 rounded-md hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Reemplazar entrada por TOML formateado
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                {/* Entrada Cargo.toml */}
                <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Entrada Cargo.toml
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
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
                        className="px-2.5 py-1 text-xs font-medium text-blue-800 hover:text-blue-900 bg-blue-50 border border-blue-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                      className="w-full font-mono text-[13px] leading-6 bg-slate-950 text-slate-100 p-3.5 rounded-md border border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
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
              <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                <div className="px-4 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Matriz de features windows-sys {parsedManifest.windowsSysVersion}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Activa o desactiva módulos Win32 o sincronízalos según los shims y QPC
                    </p>
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {effectiveFeatures.length} de {FEATURE_CATALOG.length} activas
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="py-2.5 pl-4 pr-3 w-12">Usar</th>
                        <th className="py-2.5 px-3">Feature</th>
                        <th className="py-2.5 px-3">Módulo Rust</th>
                        <th className="py-2.5 px-3">Propósito en Win7 Bridge</th>
                        <th className="py-2.5 pl-3 pr-4 text-right">Origen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {FEATURE_CATALOG.map((feat) => {
                        const isRequired =
                          !options.lockFeaturesToManifest && requiredByActiveShims.has(feat.id);
                        const isChecked = effectiveFeatures.includes(feat.id);
                        return (
                          <tr key={feat.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3 pl-4 pr-3">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={isRequired}
                                onChange={() => toggleFeature(feat.id)}
                                aria-label={`Activar o desactivar ${feat.id}`}
                                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:opacity-60"
                              />
                            </td>
                            <td className="py-3 px-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                              {feat.id}
                            </td>
                            <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                              {feat.modulePath}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600 max-w-md">
                              {feat.purpose}
                            </td>
                            <td className="py-3 pl-3 pr-4 text-right text-xs text-slate-500 whitespace-nowrap">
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
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        categoryFilter === cat
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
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
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* Tabla de selección de shims */}
                <div className="xl:col-span-7 border border-slate-200 rounded-lg bg-white overflow-hidden">
                  {filteredShims.length === 0 ? (
                    <div className="py-12 px-6 text-center">
                      <p className="text-sm font-medium text-slate-900">
                        Ningún shim Win32 coincide con el filtro actual
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Limpia la búsqueda o vuelve a mostrar todas las categorías.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setCategoryFilter('Todas');
                        }}
                        className="mt-4 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors cursor-pointer"
                      >
                        Limpiar filtros
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                            <th className="py-2.5 pl-4 pr-2 w-10">Exportar</th>
                            <th className="py-2.5 px-3">Símbolo Win32</th>
                            <th className="py-2.5 px-3">Categoría</th>
                            <th className="py-2.5 pl-3 pr-4">Versión mínima</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-sm">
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
                                  isFocused ? 'bg-blue-50/60' : 'hover:bg-slate-50'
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
                                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:opacity-40"
                                  />
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-mono text-xs font-semibold text-slate-900">
                                    {shim.exportName}
                                  </div>
                                  <div className="text-xs text-slate-500 font-mono mt-0.5">
                                    {needsThreading
                                      ? 'Requiere Win32_System_Threading en Cargo.toml'
                                      : shim.sourceDll}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                                  {shim.category}
                                </td>
                                <td className="py-3 pl-3 pr-4 text-xs text-slate-600 whitespace-nowrap">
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
                <div className="xl:col-span-5 border border-slate-200 rounded-lg bg-white overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold font-mono text-slate-900 truncate">
                        {focusedShim.exportName}
                      </h2>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {focusedShim.category} · {focusedShim.introducedIn}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleShim(focusedShim.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedShimIds.includes(focusedShim.id)
                          ? 'bg-slate-900 text-white hover:bg-slate-800'
                          : 'bg-blue-700 text-white hover:bg-blue-800'
                      }`}
                    >
                      {selectedShimIds.includes(focusedShim.id) ? 'Incluido en DLL' : 'Añadir a DLL'}
                    </button>
                  </div>

                  <div className="p-4 space-y-4">
                    <div>
                      <div className="text-xs font-semibold text-slate-500 mb-1">
                        Firma de exportación en C
                      </div>
                      <pre className="text-xs font-mono bg-slate-950 text-slate-100 p-3 rounded-md overflow-x-auto whitespace-pre-wrap">
                        {focusedShim.signature}
                      </pre>
                    </div>

                    <div className="text-xs text-slate-700 leading-relaxed">
                      {focusedShim.description}
                    </div>

                    <div className="border-t border-slate-200 pt-3 space-y-2 text-xs">
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">DLL / API Set de origen</span>
                        <span className="font-mono text-slate-900 text-right">
                          {focusedShim.apiSet}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Estrategia de respaldo</span>
                        <span className="text-slate-900 text-right">{focusedShim.strategy}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Features requeridas</span>
                        <span className="font-mono text-slate-900 text-right">
                          {focusedShim.requiredFeatures.join(', ')}
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-slate-500 mb-1">
                        Vista previa de implementación en Rust
                      </div>
                      <pre className="text-xs font-mono bg-slate-950 text-slate-100 p-3 rounded-md overflow-x-auto max-h-60 overflow-y-auto">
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
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
                  <button
                    type="button"
                    onClick={() => setCrateLayoutMode('dll_only')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      crateLayoutMode === 'dll_only'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Estructura DLL ({parsedManifest.packageName}_dll/)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCrateLayoutMode('full')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      crateLayoutMode === 'full'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Paquete completo (+ CLI y enlazador)
                  </button>
                </div>

                <div className="text-xs text-slate-500 tabular-nums">
                  {artifactKeys.length} archivos en{' '}
                  <span className="font-mono text-slate-800">{parsedManifest.packageName}_dll/</span>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Árbol interactivo de carpetas del crate */}
                <div className="xl:col-span-4 border border-slate-200 rounded-lg bg-white overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center gap-2">
                    <Folder className="w-4 h-4 text-slate-600 shrink-0" />
                    <span className="text-xs font-semibold font-mono text-slate-900">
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
                            className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-blue-50 text-blue-800 font-semibold'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <FileCode className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{file.filename}</span>
                          </button>
                        );
                      })}

                    {generatedFiles.config && (
                      <div className="pt-1 space-y-1">
                        <div className="flex items-center gap-2 px-2.5 py-1 text-slate-500">
                          <Folder className="w-3.5 h-3.5 shrink-0" />
                          <span>.cargo/</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('config')}
                          className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'config'
                              ? 'bg-blue-50 text-blue-800 font-semibold'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">config.toml</span>
                        </button>
                      </div>
                    )}

                    <div className="pt-1 space-y-1">
                      <div className="flex items-center gap-2 px-2.5 py-1 text-slate-500">
                        <Folder className="w-3.5 h-3.5 shrink-0" />
                        <span>src/</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedArtifact('lib')}
                        className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded text-left transition-colors cursor-pointer ${
                          safeSelectedArtifact === 'lib'
                            ? 'bg-blue-50 text-blue-800 font-semibold'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <FileCode className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">lib.rs</span>
                      </button>

                      {(generatedFiles.ctl || generatedFiles.agente) && (
                        <>
                          <div className="flex items-center gap-2 pl-7 pr-2.5 py-1 text-slate-500">
                            <Folder className="w-3.5 h-3.5 shrink-0" />
                            <span>bin/</span>
                          </div>
                          {generatedFiles.ctl && (
                            <button
                              type="button"
                              onClick={() => setSelectedArtifact('ctl')}
                              className={`w-full flex items-center gap-2 pl-12 pr-2.5 py-1.5 rounded text-left transition-colors cursor-pointer ${
                                safeSelectedArtifact === 'ctl'
                                  ? 'bg-blue-50 text-blue-800 font-semibold'
                                  : 'text-slate-700 hover:bg-slate-100'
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
                              className={`w-full flex items-center gap-2 pl-12 pr-2.5 py-1.5 rounded text-left transition-colors cursor-pointer ${
                                safeSelectedArtifact === 'agente'
                                  ? 'bg-blue-50 text-blue-800 font-semibold'
                                  : 'text-slate-700 hover:bg-slate-100'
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
                        <div className="flex items-center gap-2 px-2.5 py-1 text-slate-500">
                          <Folder className="w-3.5 h-3.5 shrink-0" />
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
                            className={`w-full flex items-center gap-2 pl-7 pr-2.5 py-1.5 rounded text-left transition-colors cursor-pointer ${
                              safeSelectedArtifact === key
                                ? 'bg-blue-50 text-blue-800 font-semibold'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <FileCode className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{label}</span>
                          </button>
                        ))}
                        <div className="flex items-center gap-2 pl-7 pr-2.5 py-1 text-slate-500">
                          <Folder className="w-3.5 h-3.5 shrink-0" />
                          <span>src/</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedArtifact('prop_lib')}
                          className={`w-full flex items-center gap-2 pl-12 pr-2.5 py-1.5 rounded text-left transition-colors cursor-pointer ${
                            safeSelectedArtifact === 'prop_lib'
                              ? 'bg-blue-50 text-blue-800 font-semibold'
                              : 'text-slate-700 hover:bg-slate-100'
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

              <div className="border border-slate-200 rounded-lg bg-white px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600 leading-relaxed">
                  Compila localmente dentro de{' '}
                  <code className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                    {parsedManifest.packageName}_dll/
                  </code>{' '}
                  con{' '}
                  <code className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                    cargo build --release --target{' '}
                    {options.targetArch === 'x86_64'
                      ? 'x86_64-pc-windows-msvc'
                      : 'i686-pc-windows-msvc'}
                  </code>
                  {crateLayoutMode === 'full' && (
                    <>
                      {' '}
                      y luego{' '}
                      <code className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                        cargo build --release --target{' '}
                        {options.targetArch === 'x86_64'
                          ? 'x86_64-pc-windows-msvc'
                          : 'i686-pc-windows-msvc'}{' '}
                        --manifest-path win7_prop_shell\Cargo.toml
                      </code>
                    </>
                  )}{' '}
                  para generar{' '}
                  <code className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                    {parsedManifest.packageName}.dll
                  </code>
                  {includeCtlInOutput && (
                    <>
                      {', '}
                      <code className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                        win7_agente_local.exe
                      </code>
                    </>
                  )}
                  {crateLayoutMode === 'full' && (
                    <>
                      {' '}
                      y{' '}
                      <code className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                        win7_prop_shell.dll
                      </code>{' '}
                      (despliega en{' '}
                      <code className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                        C:\Program Files\Win7Bridge\
                      </code>{' '}
                      con{' '}
                      <code className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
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
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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

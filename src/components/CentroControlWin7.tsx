import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  EyeOff,
  FileJson,
  FolderArchive,
  FolderOpen,
  HardDrive,
  Link2,
  Monitor,
  Package,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  Zap,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  CATALOGO_PROGRAMAS_AMPLIO,
  ResultadoAuditoriaContinua,
} from '../agents/multiAgenteMotor';
import {
  esRutaExcluidaWin7,
  obtenerNombreExe,
  PerfilesJsonDoc,
  PerfilProgramaJson,
} from '../utils/perfilesSync';
import { GeneratorOptions } from '../utils/rustGenerator';

export interface AccionDirectaFeedback {
  tipo:
    | 'activar'
    | 'revertir'
    | 'escanear'
    | 'diagnostico'
    | 'interruptor'
    | 'optimizar'
    | 'amenazas'
    | 'restaurar_opt'
    | 'cuarentena'
    | 'caja_inspeccionar'
    | 'caja_abrir'
    | 'caja_limpiar'
    | 'caja_perfil'
    | 'visual_reparar'
    | 'visual_revertir'
    | 'visual_chromium'
    | 'visual_chrome_gpu';
  titulo: string;
  detalle: string;
  batNombre?: string;
  batContenido?: string;
  accionSecundariaLabel?: string;
  onAccionSecundaria?: () => void;
}

export interface PerfilHardwareSimulado {
  etiqueta: string;
  nucleosFisicos: number;
  nucleosLogicos: number;
  ramGb: number;
  arquitectura: string;
  enCorrienteAc: boolean;
  modoCalculado: 'RendimientoMaximoLigero' | 'EquilibradoMultitarea';
  resumenEs: string;
}

export interface HallazgoAmenazaItem {
  id: string;
  origen: string;
  nombre: string;
  ruta: string;
  firmado: boolean;
  motivoEs: string;
  estado: 'pendiente' | 'cuarentena' | 'ignorado';
}

interface CentroControlWin7Props {
  packageName: string;
  options: GeneratorOptions;
  crateLayoutMode: 'dll_only' | 'full';
  activeShimsCount: number;
  effectiveFeaturesCount: number;
  selectedProgramsCount: number;
  auditoria: ResultadoAuditoriaContinua;
  ultimoFeedback: AccionDirectaFeedback | null;
  perfilHardware: PerfilHardwareSimulado;
  onSelectPerfilHardware: (preset: 'core2' | 'moderno') => void;
  hallazgosAmenazas: HallazgoAmenazaItem[];
  optimizacionActiva: boolean;
  avOficialDetectado: string;
  onOptimizarMaxAuto: () => void;
  onEscanearAmenazas: () => void;
  onRestaurarOptimizacion: () => void;
  onCuarentenaHallazgo: (id: string) => void;
  onIgnorarHallazgo: (id: string) => void;
  reparacionVisualActiva: boolean;
  chromeGpuDesactivada: boolean;
  cerrarChromeControlado: boolean;
  usarPoliticaHkcuChrome: boolean;
  navegadoresChromiumDetectados: Array<{ id: string; nombre: string; ruta: string }>;
  onRepararFuentesVisual: () => void;
  onRevertirFuentesVisual: () => void;
  onLanzarChromiumSinGpu: () => void;
  onToggleCerrarChromeControlado: () => void;
  onTogglePoliticaHkcuChrome: () => void;
  onRepararChromeGpu: (forzarCierre?: boolean) => void;
  onRevertirChromeGpu: (forzarCierre?: boolean) => void;
  onToggleMasterSwitch: () => void;
  onAceptarActivar: () => void;
  onDenegarRevertir: () => void;
  onEscanearPc: () => void;
  onDiagnosticoRespaldo: () => void;
  onDownloadBat: (filename: string, content: string) => void;
  onInspectArtifacts: () => void;
  onUpdateVirtualOptions: (
    patch: Partial<
      Pick<
        GeneratorOptions,
        | 'enableVirtualView'
        | 'virtualViewTarget'
        | 'virtualRedirectResources'
        | 'inheritToChildProcesses'
      >
    >
  ) => void;
  onToggleSandboxMaster: () => void;
  onToggleSandboxProgram: (progId: string) => void;
  onInspeccionarCaja: () => void;
  onAbrirCarpetaCaja: () => void;
  onLimpiarCaja: () => void;
  perfilesJsonDoc: PerfilesJsonDoc;
  perfilesJsonRuta: string;
  perfilesJsonOrigen: string;
  perfilesJsonError: string | null;
  perfilesUltimaSyncMs: number;
  esDesktopElectron: boolean;
  soportaVincularArchivo: boolean;
  archivoVinculadoNombre: string | null;
  onRecargarPerfilesJson: () => void;
  onVincularArchivoPerfiles: () => void;
  onImportarPerfilesJson: (textoJson: string) => void;
  onExportarPerfilesJson: () => void;
  onAgregarProgramaJson: (rutaExe: string) => void;
  onActualizarSwitchProgramaJson: (
    claveNormalizada: string,
    campo: keyof Pick<
      PerfilProgramaJson,
      'activo' | 'simular_version' | 'modo_caja' | 'heredar_hijos' | 'reporte_fuerte'
    >
  ) => void;
  onEliminarProgramaJson: (claveNormalizada: string) => void;
}

export function CentroControlWin7({
  packageName,
  options,
  crateLayoutMode,
  activeShimsCount,
  effectiveFeaturesCount,
  selectedProgramsCount,
  auditoria,
  ultimoFeedback,
  perfilHardware,
  onSelectPerfilHardware,
  hallazgosAmenazas,
  optimizacionActiva,
  avOficialDetectado,
  onOptimizarMaxAuto,
  onEscanearAmenazas,
  onRestaurarOptimizacion,
  onCuarentenaHallazgo,
  onIgnorarHallazgo,
  reparacionVisualActiva,
  chromeGpuDesactivada,
  cerrarChromeControlado,
  usarPoliticaHkcuChrome,
  navegadoresChromiumDetectados,
  onRepararFuentesVisual,
  onRevertirFuentesVisual,
  onLanzarChromiumSinGpu,
  onToggleCerrarChromeControlado,
  onTogglePoliticaHkcuChrome,
  onRepararChromeGpu,
  onRevertirChromeGpu,
  onToggleMasterSwitch,
  onAceptarActivar,
  onDenegarRevertir,
  onEscanearPc,
  onDiagnosticoRespaldo,
  onDownloadBat,
  onInspectArtifacts,
  onUpdateVirtualOptions,
  onToggleSandboxMaster,
  onToggleSandboxProgram,
  onInspeccionarCaja,
  onAbrirCarpetaCaja,
  onLimpiarCaja,
  perfilesJsonDoc,
  perfilesJsonRuta,
  perfilesJsonOrigen,
  perfilesJsonError,
  perfilesUltimaSyncMs,
  esDesktopElectron,
  soportaVincularArchivo,
  archivoVinculadoNombre,
  onRecargarPerfilesJson,
  onVincularArchivoPerfiles,
  onImportarPerfilesJson,
  onExportarPerfilesJson,
  onAgregarProgramaJson,
  onActualizarSwitchProgramaJson,
  onEliminarProgramaJson,
}: CentroControlWin7Props) {
  const [nuevaRutaExe, setNuevaRutaExe] = useState('');
  const [errorRutaInput, setErrorRutaInput] = useState<string | null>(null);
  const fileInputJsonRef = useRef<HTMLInputElement | null>(null);

  const programasJsonEntries = Object.entries(perfilesJsonDoc.programas);
  const horaUltimaSync =
    perfilesUltimaSyncMs > 0
      ? new Date(perfilesUltimaSyncMs).toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      : 'Inicial';

  const handleSubmitNuevaRutaExe = (e: React.FormEvent) => {
    e.preventDefault();
    const limpia = nuevaRutaExe.trim();
    if (!limpia) {
      setErrorRutaInput('Escribe la ruta completa del ejecutable (.exe).');
      return;
    }
    if (esRutaExcluidaWin7(limpia)) {
      setErrorRutaInput(
        'Ruta bloqueada por seguridad: no se permiten ejecutables de C:\\Windows\\, .sys ni procesos críticos o antitrampa de kernel.'
      );
      return;
    }
    setErrorRutaInput(null);
    onAgregarProgramaJson(limpia);
    setNuevaRutaExe('');
  };

  const encendido = !options.emergencyPauseMode;
  const esFull = crateLayoutMode === 'full';
  const bloqueosActivos = options.blockedProcesses.length;
  const pendientesAmenazas = hallazgosAmenazas.filter((h) => h.estado === 'pendiente').length;
  const enCuarentenaCount = hallazgosAmenazas.filter((h) => h.estado === 'cuarentena').length;

  return (
    <section
      aria-label="Centro de control visual para Windows 7 x64"
      className="cyber-panel-cyan overflow-hidden"
    >
      {/* Franja superior: Interruptor maestro ENCENDIDO / APAGADO */}
      <div className="px-5 py-4 border-b border-cyan-400/35 bg-gradient-to-r from-[#0f192e] via-[#0c1426] to-[#0a101e] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-mono font-bold text-cyan-200 tracking-wide">
              CONTROL MAESTRO WIN7 BRIDGE
            </span>
            <span className="text-slate-500" aria-hidden="true">
              ·
            </span>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold ${
                encendido ? 'text-emerald-200' : 'text-fuchsia-200'
              }`}
            >
              <Power className="w-3.5 h-3.5 shrink-0" />
              <span>
                {encendido
                  ? 'ENCENDIDO (capa activa al instalar)'
                  : 'APAGADO (disable.flag en pausa segura)'}
              </span>
            </span>
          </div>
          <p className="text-xs text-slate-200 leading-relaxed max-w-3xl">
            Controla directamente el puente de compatibilidad en Windows 7 SP1 (32 y 64-bit) sin
            escribir comandos manuales. El interruptor maestro gestiona{' '}
            <span className="font-mono text-cyan-200">{options.bypassFlagPath}</span>.
          </p>
        </div>

        {/* Interruptor visual ENCENDIDO / APAGADO */}
        <div className="flex items-center gap-3 shrink-0">
          <div
            className={`win7-angled-wrap win7-interactive ${
              encendido ? 'win7-tone-emerald' : 'win7-tone-fuchsia'
            }`}
          >
            <button
              type="button"
              role="switch"
              aria-checked={encendido}
              onClick={onToggleMasterSwitch}
              className={`group win7-angled-card-sm inline-flex items-center gap-3 px-4 py-2.5 text-xs font-mono font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                encendido ? 'text-emerald-100' : 'text-fuchsia-100'
              }`}
            >
              <span
                className={`relative inline-flex h-5 w-10 items-center rounded-sm border transition-colors ${
                  encendido
                    ? 'bg-emerald-500/35 border-emerald-300'
                    : 'bg-slate-900 border-fuchsia-300'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-xs transition-transform ${
                    encendido
                      ? 'translate-x-5 bg-emerald-200'
                      : 'translate-x-1 bg-fuchsia-300'
                  }`}
                />
              </span>
              <span>{encendido ? 'ENCENDIDO' : 'APAGADO'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Botones de acción directa */}
      <div className="p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <div className="win7-angled-wrap win7-interactive win7-tone-emerald h-full">
            <button
              type="button"
              onClick={onAceptarActivar}
              className="win7-angled-card w-full h-full flex items-start gap-3 p-3.5 text-left cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-emerald-200 tracking-wide">
                  ACEPTAR / ACTIVAR
                </div>
                <p className="text-xs text-slate-200 mt-1 leading-snug">
                  Sincroniza shims, activa paquete completo y prepara el activador seguro para Windows 7.
                </p>
              </div>
            </button>
          </div>

          <div className="win7-angled-wrap win7-interactive win7-tone-fuchsia h-full">
            <button
              type="button"
              onClick={onDenegarRevertir}
              className="win7-angled-card w-full h-full flex items-start gap-3 p-3.5 text-left cursor-pointer"
            >
              <RotateCcw className="w-5 h-5 text-fuchsia-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-fuchsia-200 tracking-wide">
                  DENEGAR / REVERTIR
                </div>
                <p className="text-xs text-slate-200 mt-1 leading-snug">
                  Activa la pausa <span className="font-mono text-fuchsia-100">disable.flag</span>,
                  blinda rutas del sistema y prepara la restauración del Registro.
                </p>
              </div>
            </button>
          </div>

          <div className="win7-angled-wrap win7-interactive win7-tone-cyan h-full">
            <button
              type="button"
              onClick={onEscanearPc}
              className="win7-angled-card w-full h-full flex items-start gap-3 p-3.5 text-left cursor-pointer"
            >
              <ScanSearch className="w-5 h-5 text-cyan-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-cyan-200 tracking-wide">
                  ESCANEAR PC
                </div>
                <p className="text-xs text-slate-200 mt-1 leading-snug">
                  Analiza compatibilidad de {selectedProgramsCount} programas, excluye drivers kernel y
                  prepara escaneo automático.
                </p>
              </div>
            </button>
          </div>

          <div className="win7-angled-wrap win7-interactive win7-tone-amber h-full">
            <button
              type="button"
              onClick={onDiagnosticoRespaldo}
              className="win7-angled-card w-full h-full flex items-start gap-3 p-3.5 text-left cursor-pointer"
            >
              <Wrench className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-amber-200 tracking-wide">
                  DIAGNÓSTICO Y RESPALDO
                </div>
                <p className="text-xs text-slate-200 mt-1 leading-snug">
                  Verifica &ldquo;Base Lista&rdquo;, salud PnP de controladores y genera respaldo de
                  drivers + Registro.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Confirmación en tiempo real + lanzador directo .bat */}
        {ultimoFeedback && (
          <div className="win7-angled-wrap win7-tone-cyan">
            <div className="win7-angled-card px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs min-w-0">
                <div className="font-semibold text-cyan-200 font-mono">{ultimoFeedback.titulo}</div>
                <p className="text-slate-200 leading-relaxed">{ultimoFeedback.detalle}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {ultimoFeedback.accionSecundariaLabel && ultimoFeedback.onAccionSecundaria && (
                  <button
                    type="button"
                    onClick={ultimoFeedback.onAccionSecundaria}
                    className="cyber-cut-sm inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>{ultimoFeedback.accionSecundariaLabel}</span>
                  </button>
                )}
                {ultimoFeedback.batNombre && ultimoFeedback.batContenido && (
                  <button
                    type="button"
                    onClick={() =>
                      onDownloadBat(ultimoFeedback.batNombre!, ultimoFeedback.batContenido!)
                    }
                    className="cyber-cut-sm inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-cyan-400 text-slate-950 hover:bg-cyan-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar {ultimoFeedback.batNombre}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onInspectArtifacts}
                  className="px-3 py-1.5 text-xs font-medium text-slate-100 border border-slate-600 bg-slate-900 hover:bg-slate-800 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Ver archivos generados
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Módulo Auto-Optimización y Guardia del Sistema (optimizador_adaptativo.rs) */}
        <div className="cyber-panel p-4 space-y-4 border-emerald-400/45 border-t-emerald-300/70">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Cpu className="w-4 h-4 text-emerald-300 shrink-0" />
                <span className="font-mono font-bold text-emerald-200">
                  AUTO-OPTIMIZACIÓN Y GUARDIA DEL SISTEMA (optimizador_adaptativo.rs)
                </span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`font-mono font-semibold ${
                    optimizacionActiva ? 'text-emerald-200' : 'text-slate-300'
                  }`}
                >
                  {optimizacionActiva ? 'Perfil optimizado con respaldo previo' : 'Sin cambios aplicados aún'}
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                Detecta núcleos, RAM y arquitectura en vivo; exporta respaldo en{' '}
                <span className="font-mono text-cyan-200">C:\Program Files\Win7Bridge\backups\</span>,
                registra en{' '}
                <span className="font-mono text-cyan-200">optimizacion.log</span> y nunca borra archivos a
                ciegas ni toca servicios esenciales de Windows.
              </p>
            </div>

            {/* Selector visual de escenario hardware para previsualización/ajuste */}
            <div className="inline-flex items-center p-0.5 bg-[#060912] border border-slate-700 rounded-sm shrink-0">
              <button
                type="button"
                onClick={() => onSelectPerfilHardware('core2')}
                className={`px-2.5 py-1 text-xs font-mono rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  perfilHardware.modoCalculado === 'RendimientoMaximoLigero'
                    ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-300/70'
                    : 'text-slate-300 hover:text-slate-100 border border-transparent'
                }`}
              >
                Core2 Duo / ≤8 GB RAM
              </button>
              <button
                type="button"
                onClick={() => onSelectPerfilHardware('moderno')}
                className={`px-2.5 py-1 text-xs font-mono rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  perfilHardware.modoCalculado === 'EquilibradoMultitarea'
                    ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-300/70'
                    : 'text-slate-300 hover:text-slate-100 border border-transparent'
                }`}
              >
                4+ Núcleos / &gt;8 GB RAM
              </button>
            </div>
          </div>

          {/* 3 botones visuales principales sin consola manual */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="win7-angled-wrap win7-interactive win7-tone-emerald">
              <button
                type="button"
                onClick={onOptimizarMaxAuto}
                className="win7-angled-card-sm w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold text-emerald-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Zap className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>OPTIMIZAR PC AL MÁXIMO (AUTO)</span>
              </button>
            </div>

            <div className="win7-angled-wrap win7-interactive win7-tone-cyan">
              <button
                type="button"
                onClick={onEscanearAmenazas}
                className="win7-angled-card-sm w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold text-cyan-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ShieldAlert className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>ESCANEAR Y LIMPIAR AMENAZAS</span>
              </button>
            </div>

            <div className="win7-angled-wrap win7-interactive win7-tone-fuchsia">
              <button
                type="button"
                onClick={onRestaurarOptimizacion}
                className="win7-angled-card-sm w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold text-fuchsia-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4 text-fuchsia-300 shrink-0" />
                <span>RESTAURAR AJUSTES ORIGINALES</span>
              </button>
            </div>
          </div>

          {/* Lectura de hardware detectado + estado del escáner de amenazas */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 pt-1">
            <div className="xl:col-span-5 win7-angled-wrap win7-tone-emerald h-full">
              <div className="win7-angled-card h-full p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-emerald-400/20">
                  <span className="font-mono font-bold text-emerald-200">
                    PERFIL HARDWARE DETECTADO ({perfilHardware.etiqueta})
                  </span>
                  <span className="font-mono font-semibold text-slate-100 tabular-nums shrink-0">
                    {perfilHardware.nucleosFisicos}C/{perfilHardware.nucleosLogicos}T ·{' '}
                    {perfilHardware.ramGb} GB
                  </span>
                </div>
                <p className="text-slate-200 leading-snug">{perfilHardware.resumenEs}</p>
                <dl className="space-y-1.5 pt-1.5 border-t border-slate-700/60">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-300">Arquitectura y energía</dt>
                    <dd className="font-mono text-slate-100 tabular-nums">
                      {perfilHardware.arquitectura} ·{' '}
                      {perfilHardware.enCorrienteAc ? 'Corriente AC' : 'Batería'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-300">BCD RAM y paginación</dt>
                    <dd className="font-mono text-emerald-200">
                      Sin truncatememory · System Managed
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-300">Antivirus oficial MS</dt>
                    <dd className="font-mono text-cyan-200 truncate max-w-[210px]">
                      {avOficialDetectado}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Escáner de Integridad y Amenazas (cuarentena o ignorar) */}
            <div
              className={`xl:col-span-7 win7-angled-wrap h-full ${
                pendientesAmenazas > 0 ? 'win7-tone-amber' : 'win7-tone-cyan'
              }`}
            >
              <div className="win7-angled-card h-full p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-cyan-400/20">
                  <span
                    className={`font-mono font-bold ${
                      pendientesAmenazas > 0 ? 'text-amber-200' : 'text-cyan-200'
                    }`}
                  >
                    ESCÁNER DE INTEGRIDAD Y AMENAZAS (Inicio · Procesos · WinVerifyTrust)
                  </span>
                  <span className="font-mono font-semibold text-slate-100 tabular-nums">
                    {pendientesAmenazas} pendiente(s) · {enCuarentenaCount} en cuarentena
                  </span>
                </div>

                {hallazgosAmenazas.length === 0 ? (
                  <p className="text-slate-200 leading-relaxed">
                    Sin entradas sospechosas activas en Run/Startup/Tareas ni procesos sin firma en
                    %TEMP%/%APPDATA%.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {hallazgosAmenazas.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-sm border border-slate-700/80 bg-[#080e1c] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5 font-mono">
                            <span className="text-amber-200 font-semibold">{item.nombre}</span>
                            <span className="text-slate-500" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-slate-300">{item.origen}</span>
                            <span className="text-slate-500" aria-hidden="true">
                              ·
                            </span>
                            <span
                              className={
                                item.estado === 'cuarentena'
                                  ? 'text-emerald-200 font-semibold'
                                  : item.estado === 'ignorado'
                                  ? 'text-slate-300'
                                  : 'text-fuchsia-200 font-semibold'
                              }
                            >
                              {item.estado === 'cuarentena'
                                ? 'Aislado (.cuarentena)'
                                : item.estado === 'ignorado'
                                ? 'Ignorado (permitido)'
                                : item.firmado
                                ? 'Firmado'
                                : 'Sin firma digital'}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-300 truncate">
                            {item.ruta}
                          </div>
                          <div className="text-slate-200">{item.motivoEs}</div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={item.estado === 'cuarentena'}
                            onClick={() => onCuarentenaHallazgo(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-semibold border border-amber-300/65 bg-amber-950/55 text-amber-100 hover:bg-amber-900/65 disabled:opacity-45 rounded-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <ShieldOff className="w-3.5 h-3.5" />
                            <span>Aislar en Cuarentena</span>
                          </button>
                          <button
                            type="button"
                            disabled={item.estado === 'ignorado'}
                            onClick={() => onIgnorarHallazgo(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono border border-slate-600 bg-slate-900 text-slate-200 hover:text-slate-50 hover:bg-slate-800 disabled:opacity-45 rounded-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Ignorar</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Instalador Automático de Emojis/Símbolos y Renderizado Visual (instalador_fuentes.rs + reparador_visual.rs) */}
        <div className="cyber-panel p-4 space-y-3.5 border-cyan-400/45 border-t-cyan-300/70">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Sparkles className="w-4 h-4 text-cyan-300 shrink-0" />
                <span className="font-mono font-bold text-cyan-200">
                  SOPORTE AUTOMÁTICO DE EMOJIS, SÍMBOLOS Y GPU (instalador_fuentes.rs)
                </span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`font-mono font-semibold ${
                    reparacionVisualActiva ? 'text-emerald-200' : 'text-slate-300'
                  }`}
                >
                  {reparacionVisualActiva
                    ? 'FontLink + GPU software preparados'
                    : 'Auto-instalación en primer inicio'}
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                Respalda <span className="font-mono text-cyan-200">FontLink\SystemLink</span> en{' '}
                <span className="font-mono text-slate-100">C:\Program Files\Win7Bridge\backups\fontlink_backup.reg</span>
                , instala <span className="font-mono text-emerald-200">NotoColorEmoji.ttf</span> y{' '}
                <span className="font-mono text-emerald-200">NotoSansSymbols2-Regular.ttf</span> sin
                tocar fuentes del núcleo, enlaza{' '}
                <span className="font-mono text-cyan-200">Segoe UI / Tahoma / Microsoft Sans Serif</span>{' '}
                y ejecuta <span className="font-mono text-emerald-200">app.disableHardwareAcceleration()</span> en Win7.
              </p>
            </div>

            <div className="text-xs font-mono text-slate-200 shrink-0">
              {esDesktopElectron ? (
                <span className="text-emerald-200 font-semibold">
                  Electron GPU: Software (Win7 seguro)
                </span>
              ) : (
                <span className="text-cyan-200 font-semibold">
                  Modo web · .bat + agente Rust listo
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="win7-angled-wrap win7-interactive win7-tone-cyan">
              <button
                type="button"
                onClick={onRepararFuentesVisual}
                className="win7-angled-card-sm w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold text-cyan-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>INSTALAR SOPORTE DE EMOJIS Y SÍMBOLOS</span>
              </button>
            </div>

            <div className="win7-angled-wrap win7-interactive win7-tone-emerald">
              <button
                type="button"
                onClick={onLanzarChromiumSinGpu}
                className="win7-angled-card-sm w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold text-emerald-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Monitor className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>CHROMIUM SIN GPU (--disable-gpu)</span>
              </button>
            </div>

            <div className="win7-angled-wrap win7-interactive win7-tone-fuchsia">
              <button
                type="button"
                onClick={onRevertirFuentesVisual}
                className="win7-angled-card-sm w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold text-fuchsia-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4 text-fuchsia-300 shrink-0" />
                <span>RESTAURAR FONT_LINK (.REG)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5 text-xs pt-0.5">
            <div className="rounded-sm border border-slate-700/80 bg-[#080e1c] px-3 py-2 space-y-0.5">
              <div className="font-mono font-semibold text-cyan-200">Fuentes incluidas (assets\fonts)</div>
              <div className="text-slate-200 font-mono text-[11px] truncate">
                NotoColorEmoji.ttf · NotoSansSymbols2-Regular.ttf
              </div>
            </div>
            <div className="rounded-sm border border-slate-700/80 bg-[#080e1c] px-3 py-2 space-y-0.5">
              <div className="font-mono font-semibold text-emerald-200">
                Navegadores Chromium (--disable-gpu)
              </div>
              <div className="text-slate-200 font-mono text-[11px] truncate">
                {navegadoresChromiumDetectados.length > 0
                  ? navegadoresChromiumDetectados.map((n) => n.nombre).join(', ')
                  : 'Chrome / Edge / Brave / Opera / Vivaldi'}
              </div>
            </div>
            <div className="rounded-sm border border-slate-700/80 bg-[#080e1c] px-3 py-2 space-y-0.5">
              <div className="font-mono font-semibold text-fuchsia-200">Respaldo y Bitácora</div>
              <div className="text-slate-200 font-mono text-[11px] truncate">
                backups\fontlink_backup.reg · chrome_Local_State.bak · optimizacion.log
              </div>
            </div>
          </div>

          {/* Subpanel dedicado para reparar botones/cuadros en blanco de Google Chrome en Windows 7 */}
          <div className="rounded-sm border border-amber-400/40 bg-[#070c18] p-3.5 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Monitor className="w-4 h-4 text-amber-300 shrink-0" />
                  <span className="font-mono font-bold text-amber-200">
                    REPARACIÓN DE BOTONES EN BLANCO DE GOOGLE CHROME (Local State)
                  </span>
                  <span className="text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={`font-mono font-semibold ${
                      chromeGpuDesactivada ? 'text-emerald-200' : 'text-slate-300'
                    }`}
                  >
                    {chromeGpuDesactivada
                      ? 'hardware_acceleration_mode.enabled = false'
                      : 'GPU Chrome sin desactivar'}
                  </span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Verifica si <span className="font-mono text-amber-200">chrome.exe</span> está abierto,
                  respalda <span className="font-mono text-cyan-200">%LOCALAPPDATA%\Google\Chrome\User Data\Local State</span>{' '}
                  en <span className="font-mono text-slate-100">chrome_Local_State.bak</span> y fija{' '}
                  <span className="font-mono text-emerald-200">hardware_acceleration_mode.enabled = false</span>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cerrarChromeControlado}
                  onChange={onToggleCerrarChromeControlado}
                  className="accent-amber-400 rounded-xs"
                />
                <span>Cerrar chrome.exe de forma controlada si está abierto</span>
              </label>

              <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={usarPoliticaHkcuChrome}
                  onChange={onTogglePoliticaHkcuChrome}
                  className="accent-cyan-400 rounded-xs"
                />
                <span>
                  Aplicar también política{' '}
                  <span className="font-mono text-cyan-200">HKCU\Software\Policies\Google\Chrome</span>
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="win7-angled-wrap win7-interactive win7-tone-amber">
                <button
                  type="button"
                  onClick={() => onRepararChromeGpu()}
                  className="win7-angled-card-sm w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold text-amber-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Wrench className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>REPARAR BOTONES EN BLANCO DE CHROME / DESACTIVAR GPU</span>
                </button>
              </div>

              <div className="win7-angled-wrap win7-interactive win7-tone-fuchsia">
                <button
                  type="button"
                  onClick={() => onRevertirChromeGpu()}
                  className="win7-angled-card-sm w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold text-fuchsia-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-4 h-4 text-fuchsia-300 shrink-0" />
                  <span>REVERTIR GPU DE CHROME</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Controles directos de Vista Virtual de Windows (modo usuario) y procesos hijos */}
        <div className="cyber-panel px-4 py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-cyan-400/35 border-t-cyan-300/60">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-bold text-cyan-200">
                VISTA VIRTUAL DE WINDOWS (MODO USUARIO)
              </span>
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-300">
                Sin alterar ntoskrnl.exe, hal.dll ni System32 real
              </span>
            </div>
            <p className="text-xs text-slate-200 font-mono truncate">
              Espejo: {options.virtualViewRoot} · Bitácora: C:\Program Files\Win7Bridge\logs\bridge.log
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className={`win7-angled-wrap win7-interactive ${
                options.enableVirtualView ? 'win7-tone-emerald' : 'win7-tone-slate'
              }`}
            >
              <button
                type="button"
                onClick={() =>
                  onUpdateVirtualOptions({ enableVirtualView: !options.enableVirtualView })
                }
                className={`win7-angled-card-sm px-3 py-1.5 text-xs font-mono font-semibold cursor-pointer whitespace-nowrap ${
                  options.enableVirtualView ? 'text-emerald-100' : 'text-slate-200'
                }`}
              >
                Vista Virtual: {options.enableVirtualView ? 'ACTIVA' : 'INACTIVA'}
              </button>
            </div>

            <div className="inline-flex items-center p-0.5 bg-[#060912] border border-slate-700 rounded-sm">
              <button
                type="button"
                onClick={() => onUpdateVirtualOptions({ virtualViewTarget: 'win10_22h2' })}
                className={`px-2.5 py-1 text-xs font-mono rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  options.virtualViewTarget === 'win10_22h2'
                    ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-300/70'
                    : 'text-slate-300 hover:text-slate-100 border border-transparent'
                }`}
              >
                Win10 22H2 (19045)
              </button>
              <button
                type="button"
                onClick={() => onUpdateVirtualOptions({ virtualViewTarget: 'win11_23h2' })}
                className={`px-2.5 py-1 text-xs font-mono rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  options.virtualViewTarget === 'win11_23h2'
                    ? 'bg-fuchsia-500/25 text-fuchsia-100 border border-fuchsia-300/70'
                    : 'text-slate-300 hover:text-slate-100 border border-transparent'
                }`}
              >
                Win11 23H2 (22631)
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                onUpdateVirtualOptions({
                  virtualRedirectResources: !options.virtualRedirectResources,
                })
              }
              className={`px-2.5 py-1.5 text-xs font-mono font-semibold border rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                options.virtualRedirectResources
                  ? 'bg-cyan-950/75 border-cyan-300/70 text-cyan-100 hover:bg-cyan-900/70'
                  : 'bg-slate-900 border-slate-600 text-slate-200 hover:text-slate-50'
              }`}
            >
              Espejo rutas: {options.virtualRedirectResources ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateVirtualOptions({
                  inheritToChildProcesses: !options.inheritToChildProcesses,
                })
              }
              className={`px-2.5 py-1.5 text-xs font-mono font-semibold border rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                options.inheritToChildProcesses
                  ? 'bg-emerald-950/70 border-emerald-300/70 text-emerald-100 hover:bg-emerald-900/60'
                  : 'bg-slate-900 border-slate-600 text-slate-200 hover:text-slate-50'
              }`}
            >
              Herencia hijos: {options.inheritToChildProcesses ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* Caja de Aislamiento para Instaladores (caja_aislamiento.rs) */}
        <div className="cyber-panel p-4 space-y-3.5 border-cyan-400/45 border-t-cyan-300/65">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Package className="w-4 h-4 text-cyan-300 shrink-0" />
                <span className="font-mono font-bold text-cyan-200">
                  CAJA DE AISLAMIENTO PARA INSTALADORES (caja_aislamiento.rs)
                </span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    options.enableInstallerSandbox ? 'text-emerald-200' : 'text-slate-300'
                  }`}
                >
                  {options.enableInstallerSandbox
                    ? `${options.sandboxProgramIds.length} perfil(es) encapsulados`
                    : 'Pausada'}
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                Encapsula instaladores y subprocesos compatibles dentro de{' '}
                <span className="font-mono text-cyan-200">
                  {options.sandboxRoot}\&lt;nombre_proceso&gt;
                </span>{' '}
                respetando <span className="font-mono text-fuchsia-200">disable.flag</span>,{' '}
                <span className="font-mono text-slate-100">DesactivarHijos</span> y exclusiones de
                kernel.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div
                className={`win7-angled-wrap win7-interactive ${
                  options.enableInstallerSandbox ? 'win7-tone-emerald' : 'win7-tone-slate'
                }`}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={options.enableInstallerSandbox}
                  onClick={onToggleSandboxMaster}
                  className={`win7-angled-card-sm px-3 py-1.5 text-xs font-mono font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                    options.enableInstallerSandbox ? 'text-emerald-100' : 'text-slate-200'
                  }`}
                >
                  Caja Instaladores: {options.enableInstallerSandbox ? 'ACTIVA' : 'INACTIVA'}
                </button>
              </div>

              <button
                type="button"
                onClick={onInspeccionarCaja}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold border border-cyan-300/65 bg-cyan-950/60 text-cyan-100 hover:bg-cyan-900/65 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                <span>INSPECCIONAR CAJA</span>
              </button>

              <button
                type="button"
                onClick={onAbrirCarpetaCaja}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold border border-emerald-300/65 bg-emerald-950/60 text-emerald-100 hover:bg-emerald-900/65 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>ABRIR CARPETA CAJA</span>
              </button>

              <button
                type="button"
                onClick={onLimpiarCaja}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold border border-fuchsia-300/65 bg-fuchsia-950/55 text-fuchsia-100 hover:bg-fuchsia-900/65 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>LIMPIAR CAJA</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {CATALOGO_PROGRAMAS_AMPLIO.map((prog) => {
              const excluidoKernel = prog.viabilidad === 'no_viable_kernel';
              const activoEnCaja = !excluidoKernel && options.sandboxProgramIds.includes(prog.id);
              return (
                <button
                  key={prog.id}
                  type="button"
                  disabled={excluidoKernel}
                  onClick={() => onToggleSandboxProgram(prog.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 text-xs font-mono border rounded-sm text-left transition-colors ${
                    excluidoKernel
                      ? 'bg-[#080d1a] border-rose-400/45 text-slate-300 cursor-not-allowed'
                      : activoEnCaja
                      ? 'bg-emerald-950/65 border-emerald-300/70 text-emerald-100 hover:bg-emerald-900/60 cursor-pointer'
                      : 'bg-[#080e1c] border-slate-700 text-slate-200 hover:border-cyan-300/60 cursor-pointer'
                  }`}
                >
                  <span className="truncate">{prog.nombre}</span>
                  <span
                    className={`shrink-0 text-[11px] font-bold whitespace-nowrap ${
                      excluidoKernel
                        ? 'text-rose-300'
                        : activoEnCaja
                        ? 'text-emerald-200'
                        : 'text-slate-300'
                    }`}
                  >
                    {excluidoKernel ? 'Excluido' : activoEnCaja ? 'CAJA ON' : 'OFF'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Perfiles por programa sincronizados en tiempo real (perfiles.json <-> Propiedades) */}
        <div className="cyber-panel p-4 space-y-3.5 border-cyan-400/45 border-t-cyan-300/65">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <FileJson className="w-4 h-4 text-cyan-300 shrink-0" />
                <span className="font-mono font-bold text-cyan-200">
                  PERFILES SINCRONIZADOS CON PROPIEDADES (perfiles.json)
                </span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono font-semibold text-emerald-200 tabular-nums">
                  {programasJsonEntries.length} programa(s)
                </span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-slate-300">
                  Sync: {perfilesJsonOrigen} ({horaUltimaSync})
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                Fuente única compartida con <span className="font-mono text-cyan-200">win7_prop_shell.dll</span> en{' '}
                <span className="font-mono text-slate-100">{perfilesJsonRuta}</span>. Se recarga
                automáticamente al enfocar la ventana o detectar cambios en disco (sin bucles pesados).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onRecargarPerfilesJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold border border-cyan-300/65 bg-cyan-950/60 text-cyan-100 hover:bg-cyan-900/65 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Recargar ahora</span>
              </button>

              {!esDesktopElectron && soportaVincularArchivo && (
                <button
                  type="button"
                  onClick={onVincularArchivoPerfiles}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold border border-emerald-300/65 bg-emerald-950/60 text-emerald-100 hover:bg-emerald-900/65 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>
                    {archivoVinculadoNombre
                      ? `Vinculado: ${archivoVinculadoNombre}`
                      : 'Vincular perfiles.json'}
                  </span>
                </button>
              )}

              <input
                ref={fileInputJsonRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(ev) => {
                  const file = ev.target.files?.[0];
                  if (!file) return;
                  file.text().then((txt) => onImportarPerfilesJson(txt));
                  ev.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => fileInputJsonRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono border border-slate-600 bg-slate-900 text-slate-100 hover:border-cyan-300/65 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Importar JSON</span>
              </button>

              <button
                type="button"
                onClick={onExportarPerfilesJson}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono border border-slate-600 bg-slate-900 text-slate-100 hover:border-cyan-300/65 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar perfiles.json</span>
              </button>
            </div>
          </div>

          {/* Alta rápida de ejecutable por ruta */}
          <form onSubmit={handleSubmitNuevaRutaExe} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={nuevaRutaExe}
              onChange={(e) => {
                setNuevaRutaExe(e.target.value);
                if (errorRutaInput) setErrorRutaInput(null);
              }}
              placeholder="Ej: C:\Program Files\MiPrograma\programa.exe"
              aria-label="Ruta del ejecutable para sincronizar en perfiles.json"
              className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono bg-[#060912] text-slate-50 placeholder:text-slate-400 border border-slate-600 rounded-sm focus:outline-none focus:ring-2 focus:ring-cyan-300"
            />
            <button
              type="submit"
              className="cyber-cut-sm inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-mono font-bold bg-cyan-400 text-slate-950 hover:bg-cyan-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Añadir / Sincronizar .exe</span>
            </button>
          </form>

          {(errorRutaInput || perfilesJsonError) && (
            <div className="rounded-sm border border-rose-400/65 bg-rose-950/50 px-3 py-2 text-xs text-rose-100">
              {errorRutaInput || perfilesJsonError}
            </div>
          )}

          {programasJsonEntries.length === 0 ? (
            <div className="rounded-sm border border-slate-700/80 bg-[#070c18] px-3.5 py-3 text-xs text-slate-200 leading-relaxed">
              Aún no hay ejecutables guardados en <span className="font-mono text-cyan-200">perfiles.json</span>.
              Cambia cualquier interruptor desde la pestaña <strong className="text-slate-50">Win7 Bridge</strong> en{' '}
              <em>Propiedades</em> del Explorador de Windows o agrega una ruta <span className="font-mono">.exe</span> arriba.
            </div>
          ) : (
            <div className="space-y-2">
              {programasJsonEntries.map(([clave, perfil]) => (
                <div
                  key={clave}
                  className="rounded-sm border border-slate-700/80 bg-[#080e1d] px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="font-bold text-cyan-200">
                        {obtenerNombreExe(clave)}
                      </span>
                      <span className="text-slate-500" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={
                          perfil.activo ? 'text-emerald-200 font-semibold' : 'text-amber-200 font-semibold'
                        }
                      >
                        {perfil.activo ? 'Puente activo' : 'Puente desactivado'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-300 truncate" title={clave}>
                      {clave}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {(
                      [
                        ['activo', 'Activo'],
                        ['simular_version', 'Simular Win10/11'],
                        ['modo_caja', 'Modo Caja'],
                        ['heredar_hijos', 'Heredar hijos'],
                        ['reporte_fuerte', 'Win11 PEB'],
                      ] as const
                    ).map(([campo, etiqueta]) => {
                      const encendidoCampo = perfil[campo];
                      return (
                        <button
                          key={campo}
                          type="button"
                          role="switch"
                          aria-checked={encendidoCampo}
                          onClick={() => onActualizarSwitchProgramaJson(clave, campo)}
                          className={`px-2.5 py-1 text-[11px] font-mono font-semibold border rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                            encendidoCampo
                              ? campo === 'modo_caja'
                                ? 'bg-cyan-950/75 border-cyan-300/70 text-cyan-100 hover:bg-cyan-900/70'
                                : 'bg-emerald-950/75 border-emerald-300/70 text-emerald-100 hover:bg-emerald-900/70'
                              : 'bg-slate-900 border-slate-600 text-slate-200 hover:text-white'
                          }`}
                        >
                          {etiqueta}: {encendidoCampo ? 'ON' : 'OFF'}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => onEliminarProgramaJson(clave)}
                      title="Quitar perfil guardado"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono border border-rose-400/60 bg-rose-950/45 text-rose-100 hover:bg-rose-900/60 rounded-xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Quitar</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Tarjetas de estado del sistema y hardware con bordes angulados iluminados para Windows 7 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
          {/* Columna 1: Estado de módulos */}
          <div className="win7-angled-wrap win7-tone-cyan h-full">
            <div className="win7-angled-card h-full p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-cyan-400/25">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-200 tracking-wide">
                  <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span>Módulos del puente</span>
                </span>
                <span className="text-xs font-mono font-semibold text-slate-100 tabular-nums">
                  {esFull ? 'Paquete completo' : 'Solo DLL'}
                </span>
              </div>

              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Biblioteca DLL</dt>
                  <dd className="font-mono text-slate-50 truncate">
                    {packageName}.dll ({activeShimsCount} shims)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Agente local + CLI</dt>
                  <dd
                    className={`font-mono font-medium ${
                      esFull && options.includeRegistryCtl ? 'text-emerald-200' : 'text-amber-200'
                    }`}
                  >
                    {esFull && options.includeRegistryCtl
                      ? 'Listo (win7_agente_local.exe)'
                      : 'Pendiente activar'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Auto-Optimización</dt>
                  <dd className={`font-mono font-medium ${esFull ? 'text-emerald-200' : 'text-slate-200'}`}>
                    {esFull ? 'optimizador_adaptativo.rs' : 'Desactivada'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Fuentes y visual</dt>
                  <dd className={`font-mono font-medium ${esFull ? 'text-cyan-200' : 'text-slate-200'}`}>
                    {esFull ? 'instalador_fuentes.rs' : 'Desactivado'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Vista Virtual</dt>
                  <dd
                    className={`font-mono font-medium ${
                      options.enableVirtualView ? 'text-cyan-200' : 'text-slate-200'
                    }`}
                  >
                    {options.enableVirtualView
                      ? options.virtualViewTarget === 'win11_23h2'
                        ? 'vista_virtual.rs (Win11)'
                        : 'vista_virtual.rs (Win10)'
                      : 'Desactivada'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Portal hijos</dt>
                  <dd
                    className={`font-mono font-medium ${
                      options.inheritToChildProcesses ? 'text-emerald-200' : 'text-slate-200'
                    }`}
                  >
                    {options.inheritToChildProcesses ? 'hijos_portal.rs activo' : 'Omitido'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Caja instaladores</dt>
                  <dd
                    className={`font-mono font-medium ${
                      options.enableInstallerSandbox ? 'text-emerald-200' : 'text-slate-200'
                    }`}
                  >
                    {options.enableInstallerSandbox
                      ? `caja_aislamiento.rs (${options.sandboxProgramIds.length})`
                      : 'Pausada'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Features windows-sys</dt>
                  <dd className="font-mono text-slate-50 tabular-nums">
                    {effectiveFeaturesCount} módulos Win32
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Columna 2: Hardware y requisitos Win7 SP1 x64 */}
          <div className="win7-angled-wrap win7-tone-emerald h-full">
            <div className="win7-angled-card h-full p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-emerald-400/25">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-200 tracking-wide">
                  <HardDrive className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>Sistema y hardware Win7 x64</span>
                </span>
                <span className="text-xs font-mono font-semibold text-slate-100 tabular-nums">
                  {options.targetArch}
                </span>
              </div>

              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Base verificada</dt>
                  <dd className="font-mono text-slate-50">Win7 SP1 (Build 7601+)</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Chequeos Base Lista</dt>
                  <dd className="font-mono font-medium text-emerald-200">
                    TLS 1.2 · UCRT · VC++ · D3D11
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Diagnóstico PnP drivers</dt>
                  <dd className="font-mono font-medium text-cyan-200">
                    Cód. 28/52 · VGA · Catálogo oficial
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Límite de seguridad</dt>
                  <dd className="text-slate-100 text-right">Modo usuario (sin parches kernel)</dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Columna 3: Respaldos y advertencias activas */}
          <div
            className={`win7-angled-wrap h-full ${
              auditoria.alertasCriticas > 0 || !encendido || auditoria.pendientesAutoCorreccion > 0
                ? 'win7-tone-amber'
                : 'win7-tone-fuchsia'
            }`}
          >
            <div className="win7-angled-card h-full p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-fuchsia-400/25">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold tracking-wide ${
                    auditoria.alertasCriticas > 0 || !encendido
                      ? 'text-amber-200'
                      : 'text-fuchsia-200'
                  }`}
                >
                  {auditoria.alertasCriticas > 0 || !encendido ? (
                    <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
                  ) : (
                    <FolderArchive className="w-4 h-4 text-fuchsia-300 shrink-0" />
                  )}
                  <span>Respaldos y advertencias</span>
                </span>
                <span className="text-xs font-mono font-semibold text-slate-100 tabular-nums">
                  {bloqueosActivos} excluidos
                </span>
              </div>

              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Respaldo Registro</dt>
                  <dd className="font-mono text-slate-50 truncate max-w-[185px]">
                    {options.registryBackupPath}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Cuarentena / Log Opt.</dt>
                  <dd className="font-mono font-medium text-cyan-200 truncate max-w-[185px]">
                    Win7Bridge\cuarentena
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Protección C:\Windows\</dt>
                  <dd
                    className={`font-mono font-semibold ${
                      auditoria.proteccionSistemaActiva ? 'text-emerald-200' : 'text-rose-200'
                    }`}
                  >
                    {auditoria.proteccionSistemaActiva ? 'Blindada' : 'Requiere revisión'}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-2 pt-0.5">
                  <dt className="text-slate-300 shrink-0">Estado / aviso</dt>
                  <dd className="text-right text-slate-100 leading-snug">
                    {!encendido ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-200">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Modo pausa activo</span>
                      </span>
                    ) : auditoria.pendientesAutoCorreccion > 0 ? (
                      <span className="font-semibold text-amber-200">
                        {auditoria.pendientesAutoCorreccion} ajuste(s) pendientes
                      </span>
                    ) : (
                      <span className="font-semibold text-emerald-200">
                        Listo con reversión inmediata
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

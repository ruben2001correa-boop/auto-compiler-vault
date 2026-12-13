import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  EyeOff,
  FolderArchive,
  FolderOpen,
  HardDrive,
  Package,
  Power,
  RotateCcw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  CATALOGO_PROGRAMAS_AMPLIO,
  ResultadoAuditoriaContinua,
} from '../agents/multiAgenteMotor';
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
    | 'caja_perfil';
  titulo: string;
  detalle: string;
  batNombre?: string;
  batContenido?: string;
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
}: CentroControlWin7Props) {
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
      <div className="px-5 py-4 border-b border-cyan-500/20 bg-[#0a101d] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-mono font-semibold text-cyan-400 tracking-wide">
              CONTROL MAESTRO WIN7 BRIDGE
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold ${
                encendido ? 'text-emerald-400' : 'text-fuchsia-300'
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
          <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
            Controla directamente el puente de compatibilidad en Windows 7 SP1 (32 y 64-bit) sin
            escribir comandos manuales. El interruptor maestro gestiona{' '}
            <span className="font-mono text-cyan-300">{options.bypassFlagPath}</span>.
          </p>
        </div>

        {/* Interruptor visual ENCENDIDO / APAGADO */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={encendido}
            onClick={onToggleMasterSwitch}
            className={`group cyber-cut-sm inline-flex items-center gap-3 px-4 py-2.5 border text-xs font-mono font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              encendido
                ? 'bg-emerald-950/70 border-emerald-400/70 text-emerald-200 hover:bg-emerald-900/70'
                : 'bg-fuchsia-950/60 border-fuchsia-400/60 text-fuchsia-200 hover:bg-fuchsia-900/60'
            }`}
          >
            <span
              className={`relative inline-flex h-5 w-10 items-center rounded-sm border transition-colors ${
                encendido
                  ? 'bg-emerald-500/30 border-emerald-400'
                  : 'bg-slate-900 border-fuchsia-400/70'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-xs transition-transform ${
                  encendido
                    ? 'translate-x-5 bg-emerald-300'
                    : 'translate-x-1 bg-fuchsia-400'
                }`}
              />
            </span>
            <span>{encendido ? 'ENCENDIDO' : 'APAGADO'}</span>
          </button>
        </div>
      </div>

      {/* Botones de acción directa */}
      <div className="p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={onAceptarActivar}
            className="cyber-cut flex items-start gap-3 p-3.5 text-left border border-emerald-400/50 bg-emerald-950/40 hover:bg-emerald-900/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-mono font-bold text-emerald-200 tracking-wide">
                ACEPTAR / ACTIVAR
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-snug">
                Sincroniza shims, activa paquete completo y prepara el activador seguro para Windows 7.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onDenegarRevertir}
            className="cyber-cut flex items-start gap-3 p-3.5 text-left border border-fuchsia-400/50 bg-fuchsia-950/35 hover:bg-fuchsia-900/45 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400"
          >
            <RotateCcw className="w-5 h-5 text-fuchsia-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-mono font-bold text-fuchsia-200 tracking-wide">
                DENEGAR / REVERTIR
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-snug">
                Activa la pausa <span className="font-mono">disable.flag</span>, blinda rutas del
                sistema y prepara la restauración del Registro.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onEscanearPc}
            className="cyber-cut flex items-start gap-3 p-3.5 text-left border border-cyan-400/50 bg-cyan-950/40 hover:bg-cyan-900/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <ScanSearch className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-mono font-bold text-cyan-200 tracking-wide">
                ESCANEAR PC
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-snug">
                Analiza compatibilidad de {selectedProgramsCount} programas, excluye drivers kernel y
                prepara escaneo automático.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onDiagnosticoRespaldo}
            className="cyber-cut flex items-start gap-3 p-3.5 text-left border border-amber-400/50 bg-amber-950/35 hover:bg-amber-900/45 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <Wrench className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-mono font-bold text-amber-200 tracking-wide">
                DIAGNÓSTICO Y RESPALDO
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-snug">
                Verifica &ldquo;Base Lista&rdquo;, salud PnP de controladores y genera respaldo de
                drivers + Registro.
              </p>
            </div>
          </button>
        </div>

        {/* Confirmación en tiempo real + lanzador directo .bat */}
        {ultimoFeedback && (
          <div className="rounded-sm border border-cyan-500/35 bg-[#090f1d] px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-0.5 text-xs min-w-0">
              <div className="font-semibold text-cyan-300 font-mono">{ultimoFeedback.titulo}</div>
              <p className="text-slate-300 leading-relaxed">{ultimoFeedback.detalle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {ultimoFeedback.batNombre && ultimoFeedback.batContenido && (
                <button
                  type="button"
                  onClick={() =>
                    onDownloadBat(ultimoFeedback.batNombre!, ultimoFeedback.batContenido!)
                  }
                  className="cyber-cut-sm inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar {ultimoFeedback.batNombre}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onInspectArtifacts}
                className="px-3 py-1.5 text-xs font-medium text-slate-200 border border-slate-700 bg-slate-900 hover:bg-slate-800 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Ver archivos generados
              </button>
            </div>
          </div>
        )}

        {/* Módulo Auto-Optimización y Guardia del Sistema (optimizador_adaptativo.rs) */}
        <div className="cyber-panel p-4 space-y-4 border border-emerald-500/30 bg-[#080d19]">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Cpu className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-mono font-semibold text-emerald-300">
                  AUTO-OPTIMIZACIÓN Y GUARDIA DEL SISTEMA (optimizador_adaptativo.rs)
                </span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`font-mono ${
                    optimizacionActiva ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  {optimizacionActiva ? 'Perfil optimizado con respaldo previo' : 'Sin cambios aplicados aún'}
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Detecta núcleos, RAM y arquitectura en vivo; exporta respaldo en{' '}
                <span className="font-mono text-cyan-300">C:\Program Files\Win7Bridge\backups\</span>,
                registra en{' '}
                <span className="font-mono text-cyan-300">optimizacion.log</span> y nunca borra archivos a
                ciegas ni toca servicios esenciales de Windows.
              </p>
            </div>

            {/* Selector visual de escenario hardware para previsualización/ajuste */}
            <div className="inline-flex items-center p-0.5 bg-[#060911] border border-slate-800 rounded-sm shrink-0">
              <button
                type="button"
                onClick={() => onSelectPerfilHardware('core2')}
                className={`px-2.5 py-1 text-xs font-mono rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  perfilHardware.modoCalculado === 'RendimientoMaximoLigero'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
              >
                Core2 Duo / ≤8 GB RAM
              </button>
              <button
                type="button"
                onClick={() => onSelectPerfilHardware('moderno')}
                className={`px-2.5 py-1 text-xs font-mono rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  perfilHardware.modoCalculado === 'EquilibradoMultitarea'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
              >
                4+ Núcleos / &gt;8 GB RAM
              </button>
            </div>
          </div>

          {/* 3 botones visuales principales sin consola manual */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={onOptimizarMaxAuto}
              className="cyber-cut-sm flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold border border-emerald-400/60 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Zap className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>OPTIMIZAR PC AL MÁXIMO (AUTO)</span>
            </button>

            <button
              type="button"
              onClick={onEscanearAmenazas}
              className="cyber-cut-sm flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold border border-cyan-400/60 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <ShieldAlert className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>ESCANEAR Y LIMPIAR AMENAZAS</span>
            </button>

            <button
              type="button"
              onClick={onRestaurarOptimizacion}
              className="cyber-cut-sm flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-mono font-bold border border-fuchsia-400/50 bg-fuchsia-950/35 text-fuchsia-200 hover:bg-fuchsia-900/45 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400"
            >
              <RotateCcw className="w-4 h-4 text-fuchsia-300 shrink-0" />
              <span>RESTAURAR AJUSTES ORIGINALES</span>
            </button>
          </div>

          {/* Lectura de hardware detectado + estado del escáner de amenazas */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 pt-1">
            <div className="xl:col-span-5 rounded-sm border border-slate-800 bg-[#060911] p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-emerald-300">
                  PERFIL HARDWARE DETECTADO ({perfilHardware.etiqueta})
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  {perfilHardware.nucleosFisicos}C/{perfilHardware.nucleosLogicos}T ·{' '}
                  {perfilHardware.ramGb} GB
                </span>
              </div>
              <p className="text-slate-300 leading-snug">{perfilHardware.resumenEs}</p>
              <dl className="space-y-1 pt-1 border-t border-slate-800/80">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Arquitectura y energía</dt>
                  <dd className="font-mono text-slate-200 tabular-nums">
                    {perfilHardware.arquitectura} ·{' '}
                    {perfilHardware.enCorrienteAc ? 'Corriente AC' : 'Batería'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">BCD RAM y paginación</dt>
                  <dd className="font-mono text-emerald-300">
                    Sin truncatememory · System Managed
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Antivirus oficial MS</dt>
                  <dd className="font-mono text-cyan-300 truncate max-w-[210px]">
                    {avOficialDetectado}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Escáner de Integridad y Amenazas (cuarentena o ignorar) */}
            <div className="xl:col-span-7 rounded-sm border border-slate-800 bg-[#060911] p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold text-cyan-300">
                  ESCÁNER DE INTEGRIDAD Y AMENAZAS (Inicio · Procesos · WinVerifyTrust)
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  {pendientesAmenazas} pendiente(s) · {enCuarentenaCount} en cuarentena
                </span>
              </div>

              {hallazgosAmenazas.length === 0 ? (
                <p className="text-slate-400">
                  Sin entradas sospechosas activas en Run/Startup/Tareas ni procesos sin firma en
                  %TEMP%/%APPDATA%.
                </p>
              ) : (
                <div className="space-y-2">
                  {hallazgosAmenazas.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-sm border border-slate-800 bg-[#0a101d] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 font-mono">
                          <span className="text-amber-300 font-semibold">{item.nombre}</span>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-400">{item.origen}</span>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={
                              item.estado === 'cuarentena'
                                ? 'text-emerald-300'
                                : item.estado === 'ignorado'
                                ? 'text-slate-400'
                                : 'text-fuchsia-300'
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
                        <div className="font-mono text-[11px] text-slate-400 truncate">
                          {item.ruta}
                        </div>
                        <div className="text-slate-300">{item.motivoEs}</div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={item.estado === 'cuarentena'}
                          onClick={() => onCuarentenaHallazgo(item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-semibold border border-amber-400/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 disabled:opacity-45 rounded-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <ShieldOff className="w-3.5 h-3.5" />
                          <span>Aislar en Cuarentena</span>
                        </button>
                        <button
                          type="button"
                          disabled={item.estado === 'ignorado'}
                          onClick={() => onIgnorarHallazgo(item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono border border-slate-700 bg-slate-900 text-slate-300 hover:text-slate-100 hover:bg-slate-800 disabled:opacity-45 rounded-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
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

        {/* Controles directos de Vista Virtual de Windows (modo usuario) y procesos hijos */}
        <div className="cyber-panel px-4 py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-semibold text-cyan-300">
                VISTA VIRTUAL DE WINDOWS (MODO USUARIO)
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-400">
                Sin alterar ntoskrnl.exe, hal.dll ni System32 real
              </span>
            </div>
            <p className="text-xs text-slate-300 font-mono truncate">
              Espejo: {options.virtualViewRoot} · Bitácora: C:\Program Files\Win7Bridge\logs\bridge.log
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onUpdateVirtualOptions({ enableVirtualView: !options.enableVirtualView })
              }
              className={`cyber-cut-sm px-3 py-1.5 text-xs font-mono font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                options.enableVirtualView
                  ? 'bg-emerald-950/70 border-emerald-400/60 text-emerald-200 hover:bg-emerald-900/60'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-slate-100'
              }`}
            >
              Vista Virtual: {options.enableVirtualView ? 'ACTIVA' : 'INACTIVA'}
            </button>

            <div className="inline-flex items-center p-0.5 bg-[#060911] border border-slate-800 rounded-sm">
              <button
                type="button"
                onClick={() => onUpdateVirtualOptions({ virtualViewTarget: 'win10_22h2' })}
                className={`px-2.5 py-1 text-xs font-mono rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  options.virtualViewTarget === 'win10_22h2'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
              >
                Win10 22H2 (19045)
              </button>
              <button
                type="button"
                onClick={() => onUpdateVirtualOptions({ virtualViewTarget: 'win11_23h2' })}
                className={`px-2.5 py-1 text-xs font-mono rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                  options.virtualViewTarget === 'win11_23h2'
                    ? 'bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/40'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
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
              className={`px-2.5 py-1.5 text-xs font-mono border rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                options.virtualRedirectResources
                  ? 'bg-cyan-950/60 border-cyan-400/50 text-cyan-200 hover:bg-cyan-900/60'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-100'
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
              className={`px-2.5 py-1.5 text-xs font-mono border rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                options.inheritToChildProcesses
                  ? 'bg-emerald-950/50 border-emerald-400/50 text-emerald-200 hover:bg-emerald-900/50'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-100'
              }`}
            >
              Herencia hijos: {options.inheritToChildProcesses ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* Caja de Aislamiento para Instaladores (caja_aislamiento.rs) */}
        <div className="cyber-panel p-4 space-y-3.5 border border-cyan-500/30 bg-[#080d19]">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Package className="w-4 h-4 text-cyan-400 shrink-0" />
                <span className="font-mono font-semibold text-cyan-300">
                  CAJA DE AISLAMIENTO PARA INSTALADORES (caja_aislamiento.rs)
                </span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`font-mono tabular-nums ${
                    options.enableInstallerSandbox ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  {options.enableInstallerSandbox
                    ? `${options.sandboxProgramIds.length} perfil(es) encapsulados`
                    : 'Pausada'}
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Encapsula instaladores y subprocesos compatibles dentro de{' '}
                <span className="font-mono text-cyan-300">
                  {options.sandboxRoot}\&lt;nombre_proceso&gt;
                </span>{' '}
                respetando <span className="font-mono text-fuchsia-300">disable.flag</span>,{' '}
                <span className="font-mono text-slate-200">DesactivarHijos</span> y exclusiones de
                kernel.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                role="switch"
                aria-checked={options.enableInstallerSandbox}
                onClick={onToggleSandboxMaster}
                className={`cyber-cut-sm px-3 py-1.5 text-xs font-mono font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  options.enableInstallerSandbox
                    ? 'bg-emerald-950/70 border-emerald-400/60 text-emerald-200 hover:bg-emerald-900/60'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-slate-100'
                }`}
              >
                Caja Instaladores: {options.enableInstallerSandbox ? 'ACTIVA' : 'INACTIVA'}
              </button>

              <button
                type="button"
                onClick={onInspeccionarCaja}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold border border-cyan-400/50 bg-cyan-950/40 text-cyan-200 hover:bg-cyan-900/50 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                <span>INSPECCIONAR CAJA</span>
              </button>

              <button
                type="button"
                onClick={onAbrirCarpetaCaja}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold border border-emerald-400/50 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>ABRIR CARPETA CAJA</span>
              </button>

              <button
                type="button"
                onClick={onLimpiarCaja}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold border border-fuchsia-400/50 bg-fuchsia-950/35 text-fuchsia-200 hover:bg-fuchsia-900/45 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
                      ? 'bg-[#060911] border-rose-500/30 text-slate-500 cursor-not-allowed'
                      : activoEnCaja
                      ? 'bg-emerald-950/45 border-emerald-400/55 text-emerald-100 hover:bg-emerald-900/45 cursor-pointer'
                      : 'bg-[#060911] border-slate-800 text-slate-300 hover:border-cyan-400/40 cursor-pointer'
                  }`}
                >
                  <span className="truncate">{prog.nombre}</span>
                  <span
                    className={`shrink-0 text-[11px] font-semibold whitespace-nowrap ${
                      excluidoKernel
                        ? 'text-rose-400'
                        : activoEnCaja
                        ? 'text-emerald-300'
                        : 'text-slate-500'
                    }`}
                  >
                    {excluidoKernel ? 'Excluido' : activoEnCaja ? 'CAJA ON' : 'OFF'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Panel de estado del sistema y hardware adaptado a Windows 7 x64 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
          {/* Columna 1: Estado de módulos */}
          <div className="cyber-panel p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Módulos del puente</span>
              </span>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {esFull ? 'Paquete completo' : 'Solo DLL'}
              </span>
            </div>

            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Biblioteca DLL</dt>
                <dd className="font-mono text-slate-100 truncate">
                  {packageName}.dll ({activeShimsCount} shims)
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Agente local + CLI</dt>
                <dd
                  className={`font-mono ${
                    esFull && options.includeRegistryCtl ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {esFull && options.includeRegistryCtl
                    ? 'Listo (win7_agente_local.exe)'
                    : 'Pendiente activar'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Auto-Optimización</dt>
                <dd className={`font-mono ${esFull ? 'text-emerald-300' : 'text-slate-400'}`}>
                  {esFull ? 'optimizador_adaptativo.rs' : 'Desactivada'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Vista Virtual</dt>
                <dd
                  className={`font-mono ${
                    options.enableVirtualView ? 'text-cyan-300' : 'text-slate-400'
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
                <dt className="text-slate-400">Portal hijos</dt>
                <dd
                  className={`font-mono ${
                    options.inheritToChildProcesses ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  {options.inheritToChildProcesses ? 'hijos_portal.rs activo' : 'Omitido'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Caja instaladores</dt>
                <dd
                  className={`font-mono ${
                    options.enableInstallerSandbox ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  {options.enableInstallerSandbox
                    ? `caja_aislamiento.rs (${options.sandboxProgramIds.length})`
                    : 'Pausada'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Features windows-sys</dt>
                <dd className="font-mono text-slate-100 tabular-nums">
                  {effectiveFeaturesCount} módulos Win32
                </dd>
              </div>
            </dl>
          </div>

          {/* Columna 2: Hardware y requisitos Win7 SP1 x64 */}
          <div className="cyber-panel p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <HardDrive className="w-4 h-4 shrink-0" />
                <span>Sistema y hardware Win7 x64</span>
              </span>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {options.targetArch}
              </span>
            </div>

            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Base verificada</dt>
                <dd className="font-mono text-slate-100">Win7 SP1 (Build 7601+)</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Chequeos Base Lista</dt>
                <dd className="font-mono text-emerald-300">TLS 1.2 · UCRT · VC++ · D3D11</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Diagnóstico PnP drivers</dt>
                <dd className="font-mono text-cyan-300">Cód. 28/52 · VGA · Catálogo oficial</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Límite de seguridad</dt>
                <dd className="text-slate-200 text-right">Modo usuario (sin parches kernel)</dd>
              </div>
            </dl>
          </div>

          {/* Columna 3: Respaldos y advertencias activas */}
          <div className="cyber-panel p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  auditoria.alertasCriticas > 0 || !encendido
                    ? 'text-amber-300'
                    : 'text-fuchsia-300'
                }`}
              >
                {auditoria.alertasCriticas > 0 || !encendido ? (
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                ) : (
                  <FolderArchive className="w-4 h-4 shrink-0" />
                )}
                <span>Respaldos y advertencias</span>
              </span>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {bloqueosActivos} excluidos
              </span>
            </div>

            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Respaldo Registro</dt>
                <dd className="font-mono text-slate-200 truncate max-w-[185px]">
                  {options.registryBackupPath}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Cuarentena / Log Opt.</dt>
                <dd className="font-mono text-cyan-300 truncate max-w-[185px]">
                  Win7Bridge\cuarentena
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-400">Protección C:\Windows\</dt>
                <dd
                  className={`font-mono ${
                    auditoria.proteccionSistemaActiva ? 'text-emerald-300' : 'text-red-300'
                  }`}
                >
                  {auditoria.proteccionSistemaActiva ? 'Blindada' : 'Requiere revisión'}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-2 pt-0.5">
                <dt className="text-slate-400 shrink-0">Estado / aviso</dt>
                <dd className="text-right text-slate-200 leading-snug">
                  {!encendido ? (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Modo pausa activo</span>
                    </span>
                  ) : auditoria.pendientesAutoCorreccion > 0 ? (
                    <span className="text-amber-300">
                      {auditoria.pendientesAutoCorreccion} ajuste(s) pendientes
                    </span>
                  ) : (
                    <span className="text-emerald-300">Listo con reversión inmediata</span>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

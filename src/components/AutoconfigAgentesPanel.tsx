import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  HardDrive,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CATALOGO_PROGRAMAS_AMPLIO,
  DiagnosticoAgente,
  ProgramaCatalogo,
  ResultadoAuditoriaContinua,
} from '../agents/multiAgenteMotor';
import { GeneratorOptions } from '../utils/rustGenerator';

interface AutoconfigAgentesPanelProps {
  selectedProgramIds: string[];
  onToggleProgram: (progId: string) => void;
  autoPilotoContinuo: boolean;
  onToggleAutoPiloto: () => void;
  options: GeneratorOptions;
  onToggleEmergencyPause: () => void;
  auditoria: ResultadoAuditoriaContinua;
  ultimosCambios: string[];
  onRepararAhora: () => void;
  onInspectArtifacts?: () => void;
}

const CATEGORIAS_PROGRAMAS: Array<'Todos' | ProgramaCatalogo['categoria']> = [
  'Todos',
  'Lenguajes y Runtimes',
  'Navegadores y Web',
  'Juegos y Lanzadores',
  'Utilidades y Desarrollo',
];

function estiloSeveridad(sev: DiagnosticoAgente['severidad']) {
  switch (sev) {
    case 'critico':
      return 'border-rose-500/45 bg-rose-950/35 text-rose-100';
    case 'advertencia':
      return 'border-amber-400/45 bg-amber-950/30 text-amber-100';
    case 'info':
      return 'border-cyan-500/35 bg-cyan-950/25 text-slate-100';
    default:
      return 'border-slate-700/80 bg-[#0b1120] text-slate-100';
  }
}

function etiquetaSeveridad(sev: DiagnosticoAgente['severidad']) {
  switch (sev) {
    case 'critico':
      return 'Riesgo crítico';
    case 'advertencia':
      return 'Atención';
    case 'info':
      return 'Recomendación';
    default:
      return 'Verificado';
  }
}

export function AutoconfigAgentesPanel({
  selectedProgramIds,
  onToggleProgram,
  autoPilotoContinuo,
  onToggleAutoPiloto,
  options,
  auditoria,
  ultimosCambios,
  onRepararAhora,
  onInspectArtifacts,
}: AutoconfigAgentesPanelProps) {
  const [categoriaPrograma, setCategoriaPrograma] = useState<
    'Todos' | ProgramaCatalogo['categoria']
  >('Todos');

  const programasFiltrados = useMemo(
    () =>
      CATALOGO_PROGRAMAS_AMPLIO.filter(
        (prog) => categoriaPrograma === 'Todos' || prog.categoria === categoriaPrograma
      ),
    [categoriaPrograma]
  );

  const pausado = Boolean(options.emergencyPauseMode);

  return (
    <div className="space-y-4">
      {/* Supervisión multiagente y selector de programas */}
      <div className="cyber-panel p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-100">
                Supervisión continua multiagente (Windows 7 SP1 · 64 bits)
              </h2>
              {auditoria.alertasCriticas > 0 ? (
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
            </div>
            <p className="text-xs text-slate-300 mt-0.5">{auditoria.resumenEstadoEs}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleAutoPiloto}
              className={`cyber-cut-sm inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                autoPilotoContinuo
                  ? 'bg-emerald-950/60 text-emerald-200 border-emerald-400/60 hover:bg-emerald-900/60'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Piloto continuo: {autoPilotoContinuo ? 'Activo' : 'Manual'}</span>
            </button>

            <button
              type="button"
              onClick={onRepararAhora}
              className="cyber-cut-sm inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {auditoria.pendientesAutoCorreccion > 0
                  ? `Corregir y sincronizar (${auditoria.pendientesAutoCorreccion})`
                  : 'Sincronizar paquete'}
              </span>
            </button>
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="text-slate-300">
            <span className="font-semibold text-cyan-300">Última acción de agentes:</span>{' '}
            {ultimosCambios[0] ||
              'Protección de C:\\Windows\\, respaldo previo y shims sincronizados.'}
            {pausado && (
              <span className="text-fuchsia-300 font-mono ml-2">
                · Interruptor maestro en APAGADO
              </span>
            )}
          </div>
          {onInspectArtifacts && (
            <button
              type="button"
              onClick={onInspectArtifacts}
              className="font-semibold text-cyan-300 hover:text-cyan-200 hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              Ver archivos y script de respaldo →
            </button>
          )}
        </div>
      </div>

      {/* Filtro de programas */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0a0f1d] border border-slate-800 rounded-sm">
          {CATEGORIAS_PROGRAMAS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoriaPrograma(cat)}
              className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoriaPrograma === cat
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-400 tabular-nums font-mono">
          {selectedProgramIds.length} de {CATALOGO_PROGRAMAS_AMPLIO.length} programas seleccionados
        </span>
      </div>

      {/* Catálogo de programas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {programasFiltrados.map((prog) => {
          const marcada = selectedProgramIds.includes(prog.id);
          const esKernelBloqueado = prog.viabilidad === 'no_viable_kernel';

          return (
            <label
              key={prog.id}
              className={`flex items-start gap-3 p-3.5 rounded-sm border transition-colors cursor-pointer ${
                esKernelBloqueado
                  ? 'border-amber-500/45 bg-amber-950/20'
                  : marcada
                  ? 'border-cyan-400/50 bg-cyan-950/25'
                  : 'border-slate-800 bg-[#0d1322] hover:border-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={marcada}
                onChange={() => onToggleProgram(prog.id)}
                className="mt-0.5 rounded-xs border-slate-600 bg-slate-900"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    {prog.nombre}
                  </span>
                  <span className="text-xs text-slate-400 shrink-0">{prog.categoria}</span>
                </div>
                <p className="text-xs text-slate-300 leading-snug">{prog.resumenEs}</p>
                {prog.requisitoExtraEs && (
                  <p
                    className={`text-xs leading-snug flex items-start gap-1.5 pt-0.5 ${
                      esKernelBloqueado ? 'text-amber-300 font-medium' : 'text-slate-400'
                    }`}
                  >
                    {esKernelBloqueado && (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <span>{prog.requisitoExtraEs}</span>
                  </p>
                )}
              </div>
            </label>
          );
        })}
      </div>

      {/* Reporte continuo por agente */}
      <div className="cyber-panel p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
            <Bot className="w-4 h-4 text-cyan-400" />
            <span>Diagnóstico continuo de agentes (detección, motivo y cambios)</span>
          </div>
          <span className="text-xs text-slate-400 tabular-nums font-mono">
            {auditoria.diagnosticos.length} análisis activos
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          {auditoria.diagnosticos.map((d, idx) => (
            <div
              key={`${d.agente}-${idx}`}
              className={`rounded-sm border p-3 text-xs space-y-1 ${estiloSeveridad(d.severidad)}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-100">
                  {d.agente}{' '}
                  <span className="font-normal text-slate-400">({d.nucleo})</span>
                </span>
                <span className="font-mono text-[11px] font-medium text-cyan-300">
                  {etiquetaSeveridad(d.severidad)}
                </span>
              </div>
              <div className="text-slate-200">
                <strong className="font-semibold text-slate-100">Detectado:</strong> {d.hallazgoEs}
              </div>
              {d.razonEs && (
                <div className="text-slate-300">
                  <strong className="font-semibold text-slate-100">Por qué:</strong> {d.razonEs}
                </div>
              )}
              <div className="text-emerald-300">
                <strong className="font-semibold">Acción / cambio:</strong> {d.accionAplicadaEs}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Cobertura técnica de Base Lista y Drivers */}
      <div className="cyber-panel p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-cyan-400 shrink-0" />
            <h3 className="text-xs font-semibold text-slate-100">
              Cobertura automática de estabilidad y controladores (Win7 SP1 x64)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            drivers_diag.rs · system_readiness.rs
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-sm border border-slate-800 bg-[#090f1d] p-3 space-y-1.5">
            <div className="font-semibold text-cyan-300">
              Diagnóstico PnP de hardware y drivers
            </div>
            <p className="text-slate-300 leading-relaxed">
              Consulta dispositivos con SetupAPI y ConfigManager: detecta código 28 (sin
              controlador), errores de dispositivo (incluido código 52 de firma SHA-2) y adaptadores
              VGA genéricos o antiguos, abriendo rutas oficiales (
              <span className="font-mono text-slate-100">devmgmt.msc</span>,{' '}
              <span className="font-mono text-slate-100">msinfo32</span>,{' '}
              <span className="font-mono text-slate-100">dxdiag</span>, Catálogo Microsoft Update e
              Intel/AMD/NVIDIA/Realtek) sin forzar drivers de Windows 10/11.
            </p>
          </div>

          <div className="rounded-sm border border-slate-800 bg-[#090f1d] p-3 space-y-1.5">
            <div className="font-semibold text-emerald-300">
              Verificación &ldquo;Base Lista&rdquo; y respaldo previo
            </div>
            <p className="text-slate-300 leading-relaxed">
              Comprueba Windows 7 SP1 x64 (Build 7601+), RAM, espacio libre, Universal C Runtime
              (KB2999226), Visual C++ 2015–2022 x64, TLS 1.2 (KB3140245), Direct3D 11, respaldos en{' '}
              <span className="font-mono text-slate-100">%ProgramData%\Win7Bridge\backups</span> y
              Punto de Restauración (<span className="font-mono text-slate-100">rstrui.exe</span>).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

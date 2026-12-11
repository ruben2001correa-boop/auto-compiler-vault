import { AlertTriangle, Bot, CheckCircle2, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CATALOGO_PROGRAMAS_AMPLIO,
  ejecutarEnjambreAgentes,
  ProgramaCatalogo,
} from '../agents/multiAgenteMotor';
import { WindowsSysFeature } from '../data/win7Shims';
import { GeneratorOptions } from '../utils/rustGenerator';

interface AutoconfigAgentesPanelProps {
  currentOptions: GeneratorOptions;
  onAplicarAutoconfiguracion: (payload: {
    shimIds: string[];
    features: WindowsSysFeature[];
    options: GeneratorOptions;
  }) => void;
  onInspectArtifacts?: () => void;
}

const CATEGORIAS_PROGRAMAS: Array<'Todos' | ProgramaCatalogo['categoria']> = [
  'Todos',
  'Lenguajes y Runtimes',
  'Navegadores y Web',
  'Juegos y Lanzadores',
  'Utilidades y Desarrollo',
];

export function AutoconfigAgentesPanel({
  currentOptions,
  onAplicarAutoconfiguracion,
  onInspectArtifacts,
}: AutoconfigAgentesPanelProps) {
  const [categoriaPrograma, setCategoriaPrograma] = useState<
    'Todos' | ProgramaCatalogo['categoria']
  >('Todos');
  const [seleccionados, setSeleccionados] = useState<string[]>([
    'python_moderno',
    'java_jdk_moderno',
    'chrome_chromium',
    'steam_cliente',
    'git_vscode_cli',
  ]);
  const [aplicadoOk, setAplicadoOk] = useState(false);

  const programasFiltrados = useMemo(
    () =>
      CATALOGO_PROGRAMAS_AMPLIO.filter(
        (prog) => categoriaPrograma === 'Todos' || prog.categoria === categoriaPrograma
      ),
    [categoriaPrograma]
  );

  const togglePrograma = (prog: ProgramaCatalogo) => {
    setAplicadoOk(false);
    setSeleccionados((prev) =>
      prev.includes(prog.id) ? prev.filter((id) => id !== prog.id) : [...prev, prog.id]
    );
  };

  const resultado = useMemo(
    () => ejecutarEnjambreAgentes(seleccionados, currentOptions),
    [seleccionados, currentOptions]
  );

  const handleEjecutarAgentes = () => {
    onAplicarAutoconfiguracion({
      shimIds: resultado.shimIds,
      features: resultado.features,
      options: resultado.options,
    });
    setAplicadoOk(true);
  };

  return (
    <div className="space-y-4">
      <div className="border border-slate-200 rounded-lg bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Autoconfiguración por Agentes (Windows 7)
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Selecciona qué programas quieres usar y el sistema calculará los shims, features de{' '}
            <span className="font-mono text-slate-800">windows-sys</span>, guardia de procesos y
            utilidades CLI.
          </p>
        </div>
        <button
          type="button"
          onClick={handleEjecutarAgentes}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors shrink-0 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Autoconfigurar ahora</span>
        </button>
      </div>

      {aplicadoOk && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Autoconfiguración aplicada ({resultado.shimIds.length} shims,{' '}
              {resultado.features.length} features, guardia de procesos, win7_bridge_ctl y
              win7_agente_local activos).
            </span>
          </div>
          {onInspectArtifacts && (
            <button
              type="button"
              onClick={onInspectArtifacts}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              Ver archivos generados
            </button>
          )}
        </div>
      )}

      {/* Filtro por categoría */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {CATEGORIAS_PROGRAMAS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoriaPrograma(cat)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoriaPrograma === cat
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500 tabular-nums">
          {seleccionados.length} de {CATALOGO_PROGRAMAS_AMPLIO.length} seleccionados
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {programasFiltrados.map((prog) => {
          const marcada = seleccionados.includes(prog.id);
          const esKernelBloqueado = prog.viabilidad === 'no_viable_kernel';

          return (
            <label
              key={prog.id}
              className={`flex items-start gap-3 p-3.5 rounded-lg border transition-colors cursor-pointer ${
                esKernelBloqueado
                  ? 'border-amber-200 bg-amber-50/40'
                  : marcada
                  ? 'border-blue-300 bg-blue-50/30'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <input
                type="checkbox"
                checked={marcada}
                onChange={() => togglePrograma(prog)}
                className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {prog.nombre}
                  </span>
                  <span className="text-xs text-slate-500 shrink-0">{prog.categoria}</span>
                </div>
                <p className="text-xs text-slate-600 leading-snug">{prog.resumenEs}</p>
                {prog.requisitoExtraEs && (
                  <p
                    className={`text-xs leading-snug flex items-start gap-1.5 pt-0.5 ${
                      esKernelBloqueado ? 'text-amber-800 font-medium' : 'text-slate-500'
                    }`}
                  >
                    {esKernelBloqueado && (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <span>{prog.requisitoExtraEs}</span>
                  </p>
                )}
              </div>
            </label>
          );
        })}
      </div>

      <div className="border border-slate-200 rounded-lg bg-white p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Bot className="w-4 h-4 text-blue-700" />
            <span>Reporte de núcleos y agentes</span>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {resultado.diagnosticos.length} análisis activos
          </span>
        </div>
        {resultado.diagnosticos.length === 0 ? (
          <p className="text-xs text-slate-500">
            Selecciona al menos un programa para previsualizar los shims Win32 y comprobaciones de
            estabilidad.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {resultado.diagnosticos.map((d, idx) => (
              <div key={`${d.nucleo}-${idx}`} className="py-2 first:pt-0 last:pb-0 text-xs space-y-0.5">
                <div className="font-medium text-slate-800">
                  {d.agente} <span className="text-slate-400 font-normal">({d.nucleo})</span>
                </div>
                <p className="text-slate-600">{d.hallazgoEs}</p>
                <p className="text-blue-700">{d.accionAplicadaEs}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

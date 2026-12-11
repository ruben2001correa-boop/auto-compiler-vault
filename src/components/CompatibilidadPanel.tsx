import {
  CheckCheck,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  OPCIONES_COMPATIBILIDAD,
  OpcionCompatibilidadConBinding,
} from '../data/compatibilidadEs';
import { WindowsSysFeature } from '../data/win7Shims';
import { CategoriaCompatibilidad } from '../types/compatibilidad';
import { GeneratorOptions } from '../utils/rustGenerator';
import { AutoconfigAgentesPanel } from './AutoconfigAgentesPanel';

interface CompatibilidadPanelProps {
  isOptionActive: (opt: OpcionCompatibilidadConBinding) => boolean;
  onToggleOption: (opt: OpcionCompatibilidadConBinding) => void;
  onApplyRecommended: () => void;
  onActivateAll: () => void;
  onResetDefaults: () => void;
  currentOptions: GeneratorOptions;
  onAplicarAutoconfiguracion: (payload: {
    shimIds: string[];
    features: WindowsSysFeature[];
    options: GeneratorOptions;
  }) => void;
  onInspectArtifacts: () => void;
}

const CATEGORIAS_ES: Array<'Todas' | CategoriaCompatibilidad> = [
  'Todas',
  'Programas modernos',
  'Tiempo y sincronización',
  'Seguridad y estabilidad',
];

export function CompatibilidadPanel({
  isOptionActive,
  onToggleOption,
  onApplyRecommended,
  onActivateAll,
  onResetDefaults,
  currentOptions,
  onAplicarAutoconfiguracion,
  onInspectArtifacts,
}: CompatibilidadPanelProps) {
  const [categoriaActiva, setCategoriaActiva] = useState<'Todas' | CategoriaCompatibilidad>(
    'Todas'
  );
  const [busqueda, setBusqueda] = useState('');
  const [mostrarDetalles, setMostrarDetalles] = useState(false);

  const opcionesFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return OPCIONES_COMPATIBILIDAD.filter((op) => {
      const coincideCat = categoriaActiva === 'Todas' || op.categoria === categoriaActiva;
      const coincideTexto =
        !q ||
        op.tituloEs.toLowerCase().includes(q) ||
        op.descripcionEs.toLowerCase().includes(q) ||
        op.simboloWinApi.toLowerCase().includes(q);
      return coincideCat && coincideTexto;
    });
  }, [categoriaActiva, busqueda]);

  const totalActivas = useMemo(
    () => OPCIONES_COMPATIBILIDAD.filter((op) => isOptionActive(op)).length,
    [isOptionActive]
  );

  return (
    <div className="space-y-5">
      <AutoconfigAgentesPanel
        currentOptions={currentOptions}
        onAplicarAutoconfiguracion={onAplicarAutoconfiguracion}
        onInspectArtifacts={onInspectArtifacts}
      />

      {/* Ajustes avanzados por función (sección plegable y compacta) */}
      <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setMostrarDetalles((prev) => !prev)}
          aria-expanded={mostrarDetalles}
          className="w-full px-4 py-3 flex items-center justify-between gap-4 bg-slate-50/70 hover:bg-slate-100/70 transition-colors text-left cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">
              Ajustes avanzados por función Win32
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Personaliza individualmente las opciones de{' '}
              <span className="font-mono text-slate-700">src/lib.rs</span>, la tabla{' '}
              <span className="font-mono text-slate-700">.def</span> y{' '}
              <span className="font-mono text-slate-700">win7_bridge_ctl</span>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
              <strong className="font-mono text-slate-900">{totalActivas}</strong> de{' '}
              <strong className="font-mono text-slate-900">{OPCIONES_COMPATIBILIDAD.length}</strong>{' '}
              activas
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 whitespace-nowrap">
              <span>{mostrarDetalles ? 'Ocultar' : 'Personalizar'}</span>
              {mostrarDetalles ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </span>
          </div>
        </button>

        {mostrarDetalles && (
          <div className="border-t border-slate-200">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-white">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
                {CATEGORIAS_ES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoriaActiva(cat)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      categoriaActiva === cat
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-52">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Buscar función o símbolo..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="button"
                  onClick={onApplyRecommended}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Recomendadas</span>
                </button>

                <button
                  type="button"
                  onClick={onActivateAll}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Todas</span>
                </button>

                <button
                  type="button"
                  onClick={onResetDefaults}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restablecer</span>
                </button>
              </div>
            </div>

            {opcionesFiltradas.length === 0 ? (
              <div className="py-10 px-6 text-center">
                <p className="text-sm font-medium text-slate-900">
                  Ninguna opción coincide con el filtro actual
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Limpia la búsqueda o cambia a todas las categorías.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setBusqueda('');
                    setCategoriaActiva('Todas');
                  }}
                  className="mt-3 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors cursor-pointer"
                >
                  Limpiar filtros
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {opcionesFiltradas.map((opcion) => {
                  const activa = isOptionActive(opcion);
                  return (
                    <label
                      key={opcion.id}
                      className={`flex items-start gap-3.5 px-4 py-3.5 transition-colors cursor-pointer ${
                        activa ? 'bg-blue-50/30 hover:bg-blue-50/50' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={activa}
                        onChange={() => onToggleOption(opcion)}
                        className="mt-1 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <span className="text-sm font-semibold text-slate-900">
                            {opcion.tituloEs}
                          </span>
                          <span className="text-xs font-mono text-slate-600 shrink-0">
                            {opcion.simboloWinApi}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {opcion.descripcionEs}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 pt-0.5">
                          <span>{opcion.categoria}</span>
                          <span aria-hidden="true">·</span>
                          <span className={activa ? 'text-emerald-700 font-medium' : ''}>
                            {activa ? 'Activa en el crate' : 'Desactivada'}
                          </span>
                          {opcion.recomendada && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-blue-700">Recomendada</span>
                            </>
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

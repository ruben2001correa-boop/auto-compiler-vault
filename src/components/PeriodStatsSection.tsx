/**
 * Ruta Cobro — Selector de Periodo (Día / Semana / Mes / Año) y Tabla de Estadísticas
 * © Marea Mutante Studio — Dirigido por Ruben Dario Correa Cuellar
 */
import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Share2,
} from 'lucide-react';
import { RutaCobroDb } from '../types/models';
import { formatMoney, roundCop, shareOrCopyText, todayString } from '../utils/formatters';
import {
  StatsGranularity,
  computeComparativeSeries,
  computePeriodMetrics,
  getPeriodBounds,
  shiftAnchorDate,
} from '../utils/statistics';

interface Props {
  db: RutaCobroDb;
  allowedClientIds?: Set<number> | null;
  allowedRoutes?: Set<string> | null;
  onToast?: (msg: string) => void;
  compactHeader?: boolean;
}

const GRANULARITY_LABELS: Array<{ id: StatsGranularity; label: string }> = [
  { id: 'DAY', label: 'Día' },
  { id: 'WEEK', label: 'Semana' },
  { id: 'MONTH', label: 'Mes' },
  { id: 'YEAR', label: 'Año' },
];

export const PeriodStatsSection: React.FC<Props> = ({
  db,
  allowedClientIds = null,
  allowedRoutes = null,
  onToast,
  compactHeader = false,
}) => {
  const [granularity, setGranularity] = useState<StatsGranularity>('DAY');
  const [anchorDate, setAnchorDate] = useState<string>(() => todayString());

  const bounds = useMemo(
    () => getPeriodBounds(granularity, anchorDate),
    [granularity, anchorDate]
  );

  const currentMetrics = useMemo(
    () => computePeriodMetrics(db, bounds, allowedClientIds, allowedRoutes),
    [db, bounds, allowedClientIds, allowedRoutes]
  );

  const seriesRows = useMemo(
    () =>
      computeComparativeSeries(
        db,
        granularity,
        anchorDate,
        allowedClientIds
      ),
    [db, granularity, anchorDate, allowedClientIds]
  );

  const seriesTotals = useMemo(() => {
    return {
      collectedTotal: roundCop(seriesRows.reduce((s, r) => s + r.collectedTotal, 0)),
      collectedCount: seriesRows.reduce((s, r) => s + r.collectedCount, 0),
      lentCapital: roundCop(seriesRows.reduce((s, r) => s + r.lentCapital, 0)),
      expensesTotal: roundCop(seriesRows.reduce((s, r) => s + r.expensesTotal, 0)),
      netFlow: roundCop(seriesRows.reduce((s, r) => s + r.netFlow, 0)),
    };
  }, [seriesRows]);

  const handleShareStats = async () => {
    const lines = [
      `ESTADÍSTICAS RUTA COBRO (${bounds.label})`,
      `Cobrado: ${formatMoney(currentMetrics.collectedTotal)} (${currentMetrics.collectedCount} abonos)`,
      `Capital recuperado: ${formatMoney(currentMetrics.capitalRecovered)} | Interés+Mora: ${formatMoney(currentMetrics.interestAndMora)}`,
      `Prestado: ${formatMoney(currentMetrics.lentCapital)} (${currentMetrics.loansCount} créditos)`,
      `Ventas contado: ${formatMoney(currentMetrics.cashSales)} | Ventas crédito: ${formatMoney(currentMetrics.creditSales)}`,
      `Gastos: ${formatMoney(currentMetrics.expensesTotal)} | Flujo Neto: ${formatMoney(currentMetrics.netFlow)}`,
      '--- Comparativo ---',
      ...seriesRows.map(
        (r) =>
          `${r.label}: Cobrado ${formatMoney(r.collectedTotal)} | Prestado ${formatMoney(r.lentCapital)} | Gastos ${formatMoney(r.expensesTotal)} | Neto ${formatMoney(r.netFlow)}`
      ),
    ].join('\n');
    const res = await shareOrCopyText(`Estadísticas ${bounds.label}`, lines);
    onToast?.(
      res === 'shared'
        ? 'Estadísticas compartidas'
        : 'Estadísticas copiadas al portapapeles'
    );
  };

  return (
    <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-3 shadow-sm">
      {/* Header & Share */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <BarChart3 className="h-4 w-4 text-[#C62828]" />
          <span className="text-xs font-extrabold uppercase tracking-wide text-neutral-900">
            {compactHeader ? 'Estadísticas por Periodo' : 'Control por Día, Semana, Mes y Año'}
          </span>
        </div>
        <button
          type="button"
          onClick={handleShareStats}
          className="flex items-center gap-1 rounded-lg bg-neutral-100 px-2.5 py-1 text-[11px] font-bold text-neutral-700 hover:bg-neutral-200"
        >
          <Share2 className="h-3 w-3" />
          Compartir
        </button>
      </div>

      {/* Period Granularity Tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-neutral-100 p-1">
        {GRANULARITY_LABELS.map((item) => {
          const active = granularity === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setGranularity(item.id)}
              className={`h-8 rounded-lg text-xs font-extrabold transition ${
                active
                  ? 'bg-[#C62828] text-white shadow-sm'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Date Navigation & Anchor */}
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() =>
            setAnchorDate((d) => shiftAnchorDate(granularity, d, -1))
          }
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-700"
          aria-label="Periodo anterior"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <input
          type="date"
          value={anchorDate}
          onChange={(e) => {
            if (e.target.value) setAnchorDate(e.target.value);
          }}
          className="h-9 min-w-0 flex-1 rounded-xl border border-neutral-300 bg-white px-2.5 text-center text-xs font-extrabold text-neutral-900"
        />

        <button
          type="button"
          onClick={() => setAnchorDate(todayString())}
          className="h-9 shrink-0 rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 text-[11px] font-extrabold text-[#1565C0]"
        >
          Hoy
        </button>

        <button
          type="button"
          onClick={() =>
            setAnchorDate((d) => shiftAnchorDate(granularity, d, 1))
          }
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-700"
          aria-label="Periodo siguiente"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Active Period Badge + KPI Summary */}
      <div className="rounded-xl border border-red-100 bg-red-50/60 p-2.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-extrabold text-[#C62828]">
            {bounds.label}
          </span>
          <span className="text-[10px] font-semibold text-neutral-500">
            {bounds.start === bounds.end
              ? bounds.start
              : `${bounds.start} → ${bounds.end}`}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-white p-2 shadow-xs">
            <div className="text-[10px] font-bold text-neutral-500">
              Cobrado ({currentMetrics.collectedCount} abonos)
            </div>
            <div className="text-sm font-black text-[#2E7D32]">
              {formatMoney(currentMetrics.collectedTotal)}
            </div>
            <div className="text-[10px] text-neutral-500">
              Cap: {formatMoney(currentMetrics.capitalRecovered)} · Int+Mora:{' '}
              {formatMoney(currentMetrics.interestAndMora)}
            </div>
          </div>

          <div className="rounded-lg bg-white p-2 shadow-xs">
            <div className="text-[10px] font-bold text-neutral-500">
              Prestado ({currentMetrics.loansCount} créd.)
            </div>
            <div className="text-sm font-black text-[#1565C0]">
              {formatMoney(currentMetrics.lentCapital)}
            </div>
            <div className="text-[10px] text-neutral-500">
              Ventas Créd: {formatMoney(currentMetrics.creditSales)}
            </div>
          </div>

          <div className="rounded-lg bg-white p-2 shadow-xs">
            <div className="text-[10px] font-bold text-neutral-500">
              Gastos · Contado
            </div>
            <div className="text-sm font-black text-[#C62828]">
              -{formatMoney(currentMetrics.expensesTotal)}
            </div>
            <div className="text-[10px] text-emerald-700">
              Ventas Contado: {formatMoney(currentMetrics.cashSales)}
            </div>
          </div>

          <div className="rounded-lg bg-neutral-900 p-2 text-white">
            <div className="text-[10px] font-bold text-neutral-300">
              Flujo Neto Periodo
            </div>
            <div className="text-sm font-black text-emerald-300">
              {formatMoney(currentMetrics.netFlow)}
            </div>
            <div className="text-[10px] text-neutral-300">
              Utilidad est.: {formatMoney(currentMetrics.netProfit)}
            </div>
          </div>
        </div>
      </div>

      {/* Tabla de Estadísticas Comparativa */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="font-extrabold text-neutral-800">
            Tabla de Estadísticas (
            {granularity === 'DAY'
              ? 'Últimos 7 días'
              : granularity === 'WEEK'
              ? 'Últimas 4 semanas'
              : granularity === 'MONTH'
              ? 'Últimos 6 meses'
              : 'Últimos 4 años'}
            )
          </span>
          <span className="text-[10px] font-semibold text-neutral-400">
            Desliza →
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-neutral-200">
          <table className="w-full min-w-[440px] border-collapse text-left text-[11px]">
            <thead>
              <tr className="bg-neutral-900 text-white">
                <th className="px-2.5 py-2 font-extrabold">Periodo</th>
                <th className="px-2 py-2 text-right font-extrabold">Cobrado</th>
                <th className="px-1.5 py-2 text-center font-extrabold">#</th>
                <th className="px-2 py-2 text-right font-extrabold">Prestado</th>
                <th className="px-2 py-2 text-right font-extrabold">Gastos</th>
                <th className="px-2.5 py-2 text-right font-extrabold">Neto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {seriesRows.map((row, idx) => {
                const isSelected = idx === 0;
                return (
                  <tr
                    key={row.key}
                    className={
                      isSelected
                        ? 'bg-red-50/80 font-bold text-neutral-900'
                        : idx % 2 === 0
                        ? 'bg-white text-neutral-700'
                        : 'bg-neutral-50/70 text-neutral-700'
                    }
                  >
                    <td className="whitespace-nowrap px-2.5 py-2 font-bold text-neutral-900">
                      {row.label}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-extrabold text-[#2E7D32]">
                      {formatMoney(row.collectedTotal)}
                    </td>
                    <td className="px-1.5 py-2 text-center font-semibold text-neutral-600">
                      {row.collectedCount}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-bold text-[#1565C0]">
                      {formatMoney(row.lentCapital)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-bold text-[#C62828]">
                      {formatMoney(row.expensesTotal)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-2.5 py-2 text-right font-extrabold ${
                        row.netFlow >= 0 ? 'text-emerald-800' : 'text-red-700'
                      }`}
                    >
                      {formatMoney(row.netFlow)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-neutral-200 bg-neutral-100 font-black text-neutral-900">
                <td className="px-2.5 py-2">TOTAL TABLA</td>
                <td className="whitespace-nowrap px-2 py-2 text-right text-[#2E7D32]">
                  {formatMoney(seriesTotals.collectedTotal)}
                </td>
                <td className="px-1.5 py-2 text-center">
                  {seriesTotals.collectedCount}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right text-[#1565C0]">
                  {formatMoney(seriesTotals.lentCapital)}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right text-[#C62828]">
                  {formatMoney(seriesTotals.expensesTotal)}
                </td>
                <td className="whitespace-nowrap px-2.5 py-2 text-right text-neutral-900">
                  {formatMoney(seriesTotals.netFlow)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};

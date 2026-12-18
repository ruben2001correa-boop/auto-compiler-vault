/**
 * Ruta Cobro — Resúmenes Claros por Día, Semana, Mes y Año + Tabla de Estadísticas
 * © Marea Mutante Studio — Dirigido por Rubén Correa
 */
import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Share2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { PaymentEntity, RutaCobroDb } from '../types/models';
import {
  formatMoney,
  roundCop,
  shareOrCopyText,
  todayString,
} from '../utils/formatters';
import {
  StatsGranularity,
  computeComparativeSeries,
  computePeriodMetrics,
  computePortfolioSnapshotStats,
  getPeriodBounds,
  shiftAnchorDate,
} from '../utils/statistics';

interface Props {
  db: RutaCobroDb;
  allowedClientIds?: Set<number> | null;
  allowedRoutes?: Set<string> | null;
  paymentFilter?: ((p: PaymentEntity) => boolean) | null;
  canViewCash?: boolean;
  onToast?: (msg: string) => void;
  compactHeader?: boolean;
  isSeasonal?: boolean;
  seasonBadgeLabel?: string;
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
  paymentFilter = null,
  canViewCash = true,
  onToast,
  compactHeader = false,
  isSeasonal = false,
  seasonBadgeLabel,
}) => {
  const [granularity, setGranularity] = useState<StatsGranularity>('DAY');
  const [anchorDate, setAnchorDate] = useState<string>(() => todayString());

  const bounds = useMemo(
    () => getPeriodBounds(granularity, anchorDate),
    [granularity, anchorDate]
  );

  const snapshot = useMemo(
    () =>
      computePortfolioSnapshotStats(
        db,
        allowedClientIds,
        allowedRoutes,
        paymentFilter
      ),
    [db, allowedClientIds, allowedRoutes, paymentFilter]
  );

  const currentMetrics = useMemo(
    () =>
      computePeriodMetrics(
        db,
        bounds,
        allowedClientIds,
        allowedRoutes,
        paymentFilter
      ),
    [db, bounds, allowedClientIds, allowedRoutes, paymentFilter]
  );

  const seriesRows = useMemo(
    () =>
      computeComparativeSeries(
        db,
        granularity,
        anchorDate,
        allowedClientIds,
        allowedRoutes,
        paymentFilter
      ),
    [db, granularity, anchorDate, allowedClientIds, allowedRoutes, paymentFilter]
  );

  const maxSeriesCollected = useMemo(
    () => Math.max(1, ...seriesRows.map((r) => r.collectedTotal)),
    [seriesRows]
  );

  const seriesTotals = useMemo(() => {
    return {
      collectedTotal: roundCop(
        seriesRows.reduce((s, r) => s + r.collectedTotal, 0)
      ),
      collectedCount: seriesRows.reduce((s, r) => s + r.collectedCount, 0),
      totalPlaced: roundCop(seriesRows.reduce((s, r) => s + r.totalPlaced, 0)),
      expensesTotal: roundCop(
        seriesRows.reduce((s, r) => s + r.expensesTotal, 0)
      ),
      netFlow: roundCop(seriesRows.reduce((s, r) => s + r.netFlow, 0)),
    };
  }, [seriesRows]);

  const handleShareStats = async () => {
    const lines = [
      `RESUMEN RUTA COBRO — ${bounds.label}`,
      `Dinero cobrado: ${formatMoney(currentMetrics.collectedTotal)} (${currentMetrics.collectedCount} abonos)`,
      `Prestado y ventas a crédito: ${formatMoney(currentMetrics.totalPlaced)} (${currentMetrics.loansCount} créditos, ${currentMetrics.salesCount} ventas)`,
      ...(canViewCash
        ? [
            `Ventas de contado: ${formatMoney(currentMetrics.cashSales)}`,
            `Gastos: ${formatMoney(currentMetrics.expensesTotal)}`,
            `Balance del periodo: ${formatMoney(currentMetrics.netFlow)}`,
          ]
        : []),
      `Saldo en la calle: ${formatMoney(snapshot.totalPortfolioBalance)}`,
      `Clientes al día: ${snapshot.upToDateClients} | En atraso: ${snapshot.overdueClients} (${snapshot.upToDatePercent}% al día)`,
      `Avance cobrado total: ${snapshot.recoveryPercent}%`,
      '--- Comparativo ---',
      ...seriesRows.map(
        (r) =>
          `${r.shortLabel}: Cobrado ${formatMoney(r.collectedTotal)} (${r.collectedCount}) | Colocado ${formatMoney(r.totalPlaced)} | Gasto ${formatMoney(r.expensesTotal)}`
      ),
    ].join('\n');
    const res = await shareOrCopyText(`Resumen ${bounds.label}`, lines);
    onToast?.(
      res === 'shared'
        ? 'Resumen compartido'
        : 'Resumen copiado al portapapeles'
    );
  };

  const today = todayString();

  return (
    <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-3 shadow-sm">
      {/* Header & Share */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-50 text-[#C62828]">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-xs font-extrabold uppercase tracking-wide text-neutral-900">
                {compactHeader ? 'Resumen y Estadísticas' : 'Cómo va tu Cartera'}
              </span>
              {isSeasonal && seasonBadgeLabel && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-extrabold text-amber-900">
                  {seasonBadgeLabel}
                </span>
              )}
            </div>
            <p className="truncate text-[10px] font-medium text-neutral-500">
              Cuentas claras por Día, Semana, Mes y Año
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleShareStats}
          className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-bold text-neutral-800 hover:bg-neutral-100"
        >
          <Share2 className="h-3.5 w-3.5 text-[#C62828]" />
          Compartir
        </button>
      </div>

      {/* Live Portfolio Health Snapshot (Street Balance + Up-to-date vs Overdue + Recovery) */}
      <div className="space-y-2.5 rounded-2xl border border-neutral-200 bg-neutral-50/90 p-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-neutral-200 bg-white p-2.5">
            <div className="flex items-center gap-1 text-[10px] font-bold text-neutral-500">
              <Wallet className="h-3 w-3 text-[#1565C0]" />
              Por cobrar en la calle
            </div>
            <div className="mt-0.5 truncate text-sm font-black tabular-nums text-[#1565C0]">
              {formatMoney(snapshot.totalPortfolioBalance)}
            </div>
            <div className="mt-0.5 text-[10px] text-neutral-500">
              {snapshot.clientsWithBalance} cliente(s) con saldo
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-2.5">
            <div className="flex items-center gap-1 text-[10px] font-bold text-neutral-500">
              <TrendingUp className="h-3 w-3 text-[#2E7D32]" />
              {canViewCash ? 'Avance de cobro' : 'Clientes activos'}
            </div>
            <div className="mt-0.5 truncate text-sm font-black tabular-nums text-[#2E7D32]">
              {canViewCash
                ? `${snapshot.recoveryPercent}% cobrado`
                : `${snapshot.activeClients} clientes`}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-neutral-500">
              {canViewCash
                ? `Ya entró: ${formatMoney(snapshot.totalCollectedAllTime)}`
                : `${snapshot.clientsWithBalance} con crédito`}
            </div>
          </div>
        </div>

        {/* Visual Progress Bars */}
        <div className="space-y-2 rounded-xl border border-neutral-200 bg-white p-2.5">
          {/* Bar 1: Al día vs Atrasados */}
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1 font-bold text-neutral-800">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#2E7D32]" />
                Clientes al día vs. atrasados
              </span>
              <span className="font-extrabold tabular-nums text-neutral-900">
                {snapshot.upToDatePercent}% al día
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-red-100">
              <div
                className="h-full rounded-full bg-[#2E7D32] transition-all"
                style={{ width: `${snapshot.upToDatePercent}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px] font-semibold">
              <span className="text-[#2E7D32]">
                Al día: {snapshot.upToDateClients}
              </span>
              <span
                className={
                  snapshot.overdueClients > 0
                    ? 'font-bold text-[#C62828]'
                    : 'text-neutral-500'
                }
              >
                En atraso: {snapshot.overdueClients}
              </span>
            </div>
          </div>

          {/* Bar 2: Avance de recuperación */}
          <div className="border-t border-neutral-100 pt-2">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="font-bold text-neutral-800">
                Recuperación total de cartera
              </span>
              <span className="font-extrabold tabular-nums text-[#1565C0]">
                {snapshot.recoveryPercent}%
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-blue-100">
              <div
                className="h-full rounded-full bg-[#1565C0] transition-all"
                style={{ width: `${snapshot.recoveryPercent}%` }}
              />
            </div>
            <div className="mt-1 text-[10px] text-neutral-500">
              Muestra cuánto dinero ya recogiste frente a lo que falta en la calle.
            </div>
          </div>
        </div>

        {snapshot.tempPaymentsCount > 0 && (
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span>
              Tienes {snapshot.tempPaymentsCount} abono(s) guardado(s) sin
              confirmar ({formatMoney(snapshot.tempPaymentsTotal)}).
            </span>
          </div>
        )}
      </div>

      {/* Period Granularity Tabs */}
      <div
        role="tablist"
        aria-label="Seleccionar periodo"
        className="grid grid-cols-4 gap-1 rounded-xl bg-neutral-100 p-1"
      >
        {GRANULARITY_LABELS.map((item) => {
          const active = granularity === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setGranularity(item.id)}
              className={`min-h-[36px] rounded-lg text-xs font-extrabold transition ${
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
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100"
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
          onClick={() => setAnchorDate(today)}
          className={`h-9 shrink-0 rounded-xl border px-2.5 text-[11px] font-extrabold ${
            anchorDate === today
              ? 'border-[#1565C0] bg-blue-50 text-[#1565C0]'
              : 'border-neutral-200 bg-neutral-50 text-neutral-700'
          }`}
        >
          Hoy
        </button>

        <button
          type="button"
          onClick={() =>
            setAnchorDate((d) => shiftAnchorDate(granularity, d, 1))
          }
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100"
          aria-label="Periodo siguiente"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Active Period Badge + Plain-Language KPI Cards */}
      <div className="rounded-2xl border border-red-100 bg-red-50/50 p-2.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="truncate text-xs font-extrabold text-[#C62828]">
            {bounds.label}
          </span>
          <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-neutral-600 shadow-2xs">
            {currentMetrics.movementsCount} mov.
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl border border-emerald-100 bg-white p-2.5">
            <div className="text-[10px] font-bold text-neutral-500">
              Dinero cobrado
            </div>
            <div className="mt-0.5 truncate text-sm font-black tabular-nums text-[#2E7D32]">
              {formatMoney(currentMetrics.collectedTotal)}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-neutral-500">
              {currentMetrics.collectedCount} abono(s) · Int:{' '}
              {formatMoney(currentMetrics.interestAndMora)}
            </div>
          </div>

          <div className="rounded-xl border border-blue-100 bg-white p-2.5">
            <div className="text-[10px] font-bold text-neutral-500">
              Prestado o vendido
            </div>
            <div className="mt-0.5 truncate text-sm font-black tabular-nums text-[#1565C0]">
              {formatMoney(currentMetrics.totalPlaced)}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-neutral-500">
              {currentMetrics.loansCount} créd. · {currentMetrics.salesCount}{' '}
              venta(s)
            </div>
          </div>

          {canViewCash ? (
            <>
              <div className="rounded-xl border border-red-100 bg-white p-2.5">
                <div className="text-[10px] font-bold text-neutral-500">
                  Gastos del periodo
                </div>
                <div className="mt-0.5 truncate text-sm font-black tabular-nums text-[#C62828]">
                  -{formatMoney(currentMetrics.expensesTotal)}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-emerald-700">
                  Contado: +{formatMoney(currentMetrics.cashSales)}
                </div>
              </div>

              <div className="rounded-xl bg-neutral-900 p-2.5 text-white">
                <div className="text-[10px] font-bold text-neutral-300">
                  Balance (Entró − Salió)
                </div>
                <div
                  className={`mt-0.5 truncate text-sm font-black tabular-nums ${
                    currentMetrics.netFlow >= 0
                      ? 'text-emerald-300'
                      : 'text-rose-300'
                  }`}
                >
                  {formatMoney(currentMetrics.netFlow)}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-neutral-300">
                  Ganancia est.: {formatMoney(currentMetrics.netProfit)}
                </div>
              </div>
            </>
          ) : (
            <div className="col-span-2 rounded-xl bg-neutral-900 px-3 py-2 text-white">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-neutral-300">
                  Capital recuperado en abonos:
                </span>
                <strong className="font-black text-emerald-300">
                  {formatMoney(currentMetrics.capitalRecovered)}
                </strong>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile-First Compact Statistics Table (Fits 100% cleanly without horizontal cutoff) */}
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
          <span className="font-extrabold text-neutral-900">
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
          <span className="text-[10px] font-medium text-neutral-500">
            Toca una fila
          </span>
        </div>

        <div className="overflow-hidden rounded-xl border border-neutral-200">
          <table className="w-full table-fixed border-collapse text-left text-[11px]">
            <thead>
              <tr className="bg-neutral-900 text-[10px] text-white">
                <th className="w-[29%] px-2 py-2 font-extrabold">Periodo</th>
                <th className="w-[24%] px-1.5 py-2 text-right font-extrabold">
                  Cobrado
                </th>
                <th className="w-[24%] px-1.5 py-2 text-right font-extrabold">
                  Prest. / Gasto
                </th>
                <th className="w-[23%] px-2 py-2 text-right font-extrabold">
                  {canViewCash ? 'Balance' : 'Movs.'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {seriesRows.map((row, idx) => {
                const isSelected = idx === 0;
                const barWidth = Math.max(
                  row.collectedTotal > 0 ? 8 : 0,
                  Math.round((row.collectedTotal / maxSeriesCollected) * 100)
                );
                return (
                  <tr
                    key={row.key}
                    onClick={() => setAnchorDate(row.anchorDate)}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? 'bg-red-50/90 text-neutral-900'
                        : idx % 2 === 0
                        ? 'bg-white text-neutral-700 hover:bg-neutral-50'
                        : 'bg-neutral-50/70 text-neutral-700 hover:bg-neutral-100/70'
                    }`}
                  >
                    <td className="px-2 py-2 align-middle">
                      <div className="truncate font-extrabold text-neutral-900">
                        {row.shortLabel}
                      </div>
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-neutral-200">
                        <div
                          className="h-full rounded-full bg-[#2E7D32]"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-1.5 py-2 text-right align-middle">
                      <div className="truncate font-extrabold tabular-nums text-[#2E7D32]">
                        {formatMoney(row.collectedTotal)}
                      </div>
                      <div className="text-[9px] font-semibold text-neutral-500">
                        {row.collectedCount} abono(s)
                      </div>
                    </td>
                    <td className="px-1.5 py-2 text-right align-middle">
                      <div className="truncate font-bold tabular-nums text-[#1565C0]">
                        {formatMoney(row.totalPlaced)}
                      </div>
                      <div className="truncate text-[9px] font-bold tabular-nums text-[#C62828]">
                        {canViewCash
                          ? `-${formatMoney(row.expensesTotal)}`
                          : `${row.loansCount + row.salesCount} op.`}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right align-middle">
                      {canViewCash ? (
                        <div
                          className={`truncate font-black tabular-nums ${
                            row.netFlow >= 0
                              ? 'text-emerald-800'
                              : 'text-[#C62828]'
                          }`}
                        >
                          {formatMoney(row.netFlow)}
                        </div>
                      ) : (
                        <div className="truncate font-extrabold text-neutral-800">
                          {row.movementsCount}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-neutral-200 bg-neutral-100 text-[10px] font-black text-neutral-900">
                <td className="px-2 py-2">TOTAL</td>
                <td className="px-1.5 py-2 text-right tabular-nums text-[#2E7D32]">
                  <div className="truncate">
                    {formatMoney(seriesTotals.collectedTotal)}
                  </div>
                  <div className="text-[9px] font-bold text-neutral-600">
                    {seriesTotals.collectedCount} ab.
                  </div>
                </td>
                <td className="px-1.5 py-2 text-right tabular-nums">
                  <div className="truncate text-[#1565C0]">
                    {formatMoney(seriesTotals.totalPlaced)}
                  </div>
                  {canViewCash && (
                    <div className="truncate text-[9px] font-bold text-[#C62828]">
                      -{formatMoney(seriesTotals.expensesTotal)}
                    </div>
                  )}
                </td>
                <td className="px-2 py-2 text-right tabular-nums">
                  {canViewCash ? (
                    <span
                      className={
                        seriesTotals.netFlow >= 0
                          ? 'text-emerald-800'
                          : 'text-[#C62828]'
                      }
                    >
                      {formatMoney(seriesTotals.netFlow)}
                    </span>
                  ) : (
                    <span>
                      {seriesRows.reduce((s, r) => s + r.movementsCount, 0)}
                    </span>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};

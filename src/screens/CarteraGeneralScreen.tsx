import React, { useMemo, useState } from 'react';
import { ArrowLeft, BarChart3, ChevronDown, ChevronUp, Search, Share2 } from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { formatMoney, shareOrCopyText } from '../utils/formatters';
import { PeriodStatsSection } from '../components/PeriodStatsSection';

interface Props {
  onBack: () => void;
  onSelectClient: (clientId: number) => void;
}

export const CarteraGeneralScreen: React.FC<Props> = ({
  onBack,
  onSelectClient,
}) => {
  const {
    db,
    session,
    activeAccount,
    isOwner,
    scopedClientIds,
    allClientsWithLoans,
    availableGroups,
    hasPermission,
    activeSeason,
    showToast,
  } = usePortfolio();
  const [selectedGroup, setSelectedGroup] = useState('TODOS');
  const [searchApplied, setSearchApplied] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [omitZeroBalance, setOmitZeroBalance] = useState(true);
  const [compactList, setCompactList] = useState(false);
  const [showPeriodStats, setShowPeriodStats] = useState(true);

  const allowedRoutesSet = useMemo<Set<string> | null>(() => {
    if (isOwner) return null;
    const routes =
      activeAccount?.assignedRoutes && activeAccount.assignedRoutes.length > 0
        ? activeAccount.assignedRoutes
        : [session.routeCode];
    return new Set(routes.map((r) => r.trim().toUpperCase()).filter(Boolean));
  }, [activeAccount?.assignedRoutes, isOwner, session.routeCode]);

  const items = useMemo(() => {
    const q = (searchApplied || nameInput).trim().toLowerCase();
    return allClientsWithLoans.filter((item) => {
      if (item.client.isHidden) return false;
      if (omitZeroBalance && item.totalBalance <= 0) return false;
      const matchesGroup =
        selectedGroup === 'TODOS' ||
        item.client.groupName.toLowerCase() === selectedGroup.toLowerCase();
      const matchesName =
        !q ||
        item.client.name.toLowerCase().includes(q) ||
        item.client.identification.includes(q);
      return matchesGroup && matchesName;
    });
  }, [
    allClientsWithLoans,
    omitZeroBalance,
    selectedGroup,
    searchApplied,
    nameInput,
  ]);

  const totals = useMemo(() => {
    return {
      clients: items.length,
      overdue: items.reduce((s, c) => s + c.totalOverdueCount, 0),
      total: items.reduce((s, c) => s + c.totalBalance, 0),
      capital: items.reduce((s, c) => s + c.totalCapital, 0),
    };
  }, [items]);

  const handleShare = async () => {
    const lines = [
      `CARTERA GENERAL (${selectedGroup})`,
      `Clientes: ${totals.clients} | Vencidas: ${totals.overdue}`,
      `Total: ${formatMoney(totals.total)} | Capital: ${formatMoney(totals.capital)}`,
      '---',
      ...items.map(
        (c) =>
          `${c.client.name}: Saldo ${formatMoney(c.totalBalance)} (Cap ${formatMoney(c.totalCapital)}, Venc ${c.totalOverdueCount})`
      ),
    ].join('\n');
    const res = await shareOrCopyText('Cartera General RutaCobro', lines);
    showToast(
      res === 'shared'
        ? 'Cartera compartida'
        : 'Resumen de cartera copiado al portapapeles'
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-[#C62828] px-3 py-3 text-white shadow">
        <div className="flex items-center gap-2">
          <button
            onClick={onBack}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"
            aria-label="Volver"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-base font-extrabold">Cartera General</h1>
        </div>
        <button
          onClick={handleShare}
          className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-[#C62828]"
        >
          <Share2 className="h-3.5 w-3.5" />
          COMPARTIR
        </button>
      </header>

      <div className="space-y-3 p-3">
        {/* Group & Buscar */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-3 shadow-sm">
          <div className="flex items-center gap-2">
            <select
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="h-10 flex-1 rounded-xl border border-neutral-300 bg-neutral-50 px-3 text-xs font-bold text-neutral-800 outline-none"
            >
              {availableGroups.map((g) => (
                <option key={g} value={g}>
                  Grupo: {g}
                </option>
              ))}
            </select>
            <button
              onClick={() => setSearchApplied(nameInput)}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-[#C62828] px-4 text-xs font-extrabold text-white"
            >
              <Search className="h-3.5 w-3.5" />
              BUSCAR
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs font-semibold text-neutral-700">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={omitZeroBalance}
                onChange={(e) => setOmitZeroBalance(e.target.checked)}
                className="h-4 w-4 accent-[#C62828]"
              />
              Omitir Sin Saldos
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={compactList}
                onChange={(e) => setCompactList(e.target.checked)}
                className="h-4 w-4 accent-[#C62828]"
              />
              Lista Compacta
            </label>
          </div>

          <div className="mt-2.5">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                setSearchApplied(e.target.value);
              }}
              placeholder="Nombre..."
              className="h-10 w-full rounded-xl border border-neutral-300 bg-neutral-50 px-3 text-sm outline-none focus:border-[#C62828] focus:bg-white"
            />
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-4 gap-2">
          <StatCard label="CLIENTES" value={String(totals.clients)} />
          <StatCard
            label="EN ATRASO"
            value={String(totals.overdue)}
            color="text-[#C62828]"
          />
          <StatCard
            label="POR COBRAR"
            value={formatMoney(totals.total)}
            color="text-[#1565C0]"
          />
          <StatCard
            label="CAPITAL"
            value={formatMoney(totals.capital)}
            color="text-[#2E7D32]"
          />
        </div>

        {/* Toggle + Period Stats (Día / Semana / Mes / Año) */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowPeriodStats((prev) => !prev)}
            className="flex h-10 w-full items-center justify-between rounded-2xl border border-neutral-200 bg-white px-3.5 text-xs font-extrabold text-neutral-800 shadow-sm"
          >
            <span className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#C62828]" />
              Resúmenes por Día, Semana, Mes y Año
            </span>
            {showPeriodStats ? (
              <ChevronUp className="h-4 w-4 text-neutral-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-neutral-500" />
            )}
          </button>

          {showPeriodStats && (
            <PeriodStatsSection
              db={db}
              allowedClientIds={scopedClientIds}
              allowedRoutes={allowedRoutesSet}
              canViewCash={isOwner || hasPermission('canViewCash')}
              onToast={showToast}
              isSeasonal={activeSeason.isSeasonal}
              seasonBadgeLabel={activeSeason.badgeLabel}
            />
          )}
        </div>

        {/* Client Portfolio Cards */}
        <div className="space-y-2">
          {items.map((item) => {
            const quota = item.primaryLoan?.installmentAmount ?? 0;
            return (
              <div
                key={item.client.id}
                onClick={() => onSelectClient(item.client.id)}
                className="cursor-pointer rounded-2xl border border-neutral-200 bg-white p-3 shadow-sm hover:border-red-200"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate font-extrabold text-neutral-900">
                    #{item.client.position} {item.client.name}
                  </span>
                  <span className="shrink-0 rounded bg-neutral-100 px-2 py-0.5 text-[10px] font-bold text-neutral-600">
                    {item.client.groupName}
                  </span>
                </div>
                <div
                  className={`mt-2 grid ${
                    compactList ? 'grid-cols-3' : 'grid-cols-3'
                  } gap-2 text-xs`}
                >
                  <MiniField
                    label="Valor Cuota"
                    value={formatMoney(quota)}
                  />
                  <MiniField
                    label="Vencidas"
                    value={String(item.totalOverdueCount)}
                    highlight={item.totalOverdueCount > 0}
                  />
                  <MiniField
                    label="Saldo Capital"
                    value={formatMoney(item.totalCapital)}
                  />
                  {!compactList && (
                    <>
                      <MiniField
                        label="Saldo Interes"
                        value={formatMoney(item.totalInterest)}
                      />
                      <MiniField
                        label="Saldo Mora"
                        value={formatMoney(item.totalMora)}
                        highlight={item.totalMora > 0}
                      />
                      <MiniField
                        label="Saldo"
                        value={formatMoney(item.totalBalance)}
                        bold
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const StatCard: React.FC<{
  label: string;
  value: string;
  color?: string;
}> = ({ label, value, color = 'text-neutral-900' }) => (
  <div className="min-w-0 rounded-xl border border-neutral-200 bg-white p-2 text-center shadow-sm">
    <div className="truncate text-[9px] font-extrabold text-neutral-500">
      {label}
    </div>
    <div className={`mt-0.5 truncate text-xs font-extrabold ${color}`}>
      {value}
    </div>
  </div>
);

const MiniField: React.FC<{
  label: string;
  value: string;
  highlight?: boolean;
  bold?: boolean;
}> = ({ label, value, highlight, bold }) => (
  <div className="min-w-0 rounded-lg bg-neutral-50 px-2 py-1">
    <div className="truncate text-[10px] text-neutral-500">{label}</div>
    <div
      className={`truncate text-xs ${
        highlight
          ? 'font-extrabold text-[#C62828]'
          : bold
          ? 'font-extrabold text-[#1565C0]'
          : 'font-bold text-neutral-800'
      }`}
    >
      {value}
    </div>
  </div>
);

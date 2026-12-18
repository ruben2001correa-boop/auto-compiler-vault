import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bolt,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Coins,
  Gift,
  MapPin,
  Menu,
  MessageCircle,
  Mic,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { PositionSort } from '../types/models';
import {
  formatMoney,
  openGoogleMaps,
  todayString,
} from '../utils/formatters';
import { evaluateClientBehavior } from '../utils/seasonality';

interface Props {
  onOpenDrawer: () => void;
  onSelectClient: (clientId: number) => void;
  onAddClient: () => void;
  onOpenVoiceModal: () => void;
  onOpenQuickShortcuts: () => void;
  onOpenSettingsModal: (kind: string) => void;
  onOpenAdminModal: (kind: string) => void;
  onQuickPay?: (clientId: number) => void;
  onQuickSchedule?: (clientId: number) => void;
  onQuickAction?: (clientId: number, kind: 'whatsapp' | 'call') => void;
  onOpenSeasonalGreetings?: () => void;
  subscriptionBar?: React.ReactNode;
}

const FILTER_LABELS: Record<string, string> = {
  ALL: 'Principal',
  FAVORITES: 'TM Favoritos',
  VISIT_BY_DAY: 'Visita x Día',
  NO_PAY_DAYS: 'Hace x Días No Pagan',
  ABOUT_TO_FINISH: 'Por Terminar',
  OVERDUE: 'Cuotas Atrasadas',
  SCHEDULED: 'Agendados',
  NEW_CLIENTS: 'Clientes Nuevos',
  RENEWED_CLIENTS: 'Clientes Renovados',
};

type ScheduledBucket = 'ALL' | 'TODAY' | 'PAST' | 'UPCOMING';

export const RouteScreen: React.FC<Props> = ({
  onOpenDrawer,
  onSelectClient,
  onAddClient,
  onOpenVoiceModal,
  onOpenQuickShortcuts,
  onOpenSettingsModal,
  onOpenAdminModal,
  onQuickPay,
  onQuickSchedule,
  onQuickAction,
  onOpenSeasonalGreetings,
  subscriptionBar,
}) => {
  const {
    db,
    session,
    isOwner,
    hasPermission,
    settings,
    activeSeason,
    isClientGreetedThisSeason,
    searchQuery,
    setSearchQuery,
    showAllClients,
    setShowAllClients,
    selectedGroup,
    setSelectedGroup,
    positionSort,
    setPositionSort,
    drawerFilterMode,
    setDrawerFilterMode,
    allClientsWithLoans,
    filteredRouteClients,
    availableGroups,
    totalPortfolioBalance,
    tempPaymentsCount,
    syncStatus,
    lastSyncAt,
    lastAutoSyncCheckAt,
    dailyRcbakMeta,
    toggleFavorite,
    showToast,
  } = usePortfolio();

  const canViewCash = isOwner || hasPermission('canViewCash');
  const canCreateClients = isOwner || hasPermission('canCreateClients');
  const canRegisterPayments = isOwner || hasPermission('canRegisterPayments');
  const canModifyClients = isOwner || hasPermission('canModifyClients');

  const [scheduledBucket, setScheduledBucket] =
    useState<ScheduledBucket>('ALL');

  const fontScale = settings.fontScale || 1.0;
  const today = todayString();
  const isScheduledMode = drawerFilterMode === 'SCHEDULED';

  useEffect(() => {
    if (!isScheduledMode && scheduledBucket !== 'ALL') {
      setScheduledBucket('ALL');
    }
  }, [isScheduledMode, scheduledBucket]);

  const scheduledStats = useMemo(() => {
    if (!isScheduledMode) {
      return { todayCount: 0, pastCount: 0, upcomingCount: 0 };
    }
    let todayCount = 0;
    let pastCount = 0;
    let upcomingCount = 0;
    for (const item of filteredRouteClients) {
      const d = item.client.scheduledDate || '';
      if (!d) continue;
      if (d < today) pastCount += 1;
      else if (d === today) todayCount += 1;
      else upcomingCount += 1;
    }
    return { todayCount, pastCount, upcomingCount };
  }, [filteredRouteClients, isScheduledMode, today]);

  const paymentCountByClient = useMemo(() => {
    const map = new Map<number, number>();
    for (const p of db.payments) {
      if (p.isTemporary) continue;
      map.set(p.clientId, (map.get(p.clientId) || 0) + 1);
    }
    return map;
  }, [db.payments]);

  const pendingGoodSeasonalCount = useMemo(() => {
    if (!activeSeason.isSeasonal) return 0;
    let count = 0;
    for (const item of allClientsWithLoans) {
      if (item.client.isHidden) continue;
      if (isClientGreetedThisSeason(item.client.id)) continue;
      const behavior = evaluateClientBehavior(
        item,
        paymentCountByClient.get(item.client.id) || 0
      );
      if (behavior.isGoodClient) count += 1;
    }
    return count;
  }, [
    activeSeason.isSeasonal,
    allClientsWithLoans,
    isClientGreetedThisSeason,
    paymentCountByClient,
  ]);

  const displayedClients = useMemo(() => {
    if (!isScheduledMode || scheduledBucket === 'ALL') {
      return filteredRouteClients;
    }
    return filteredRouteClients.filter((item) => {
      const d = item.client.scheduledDate || '';
      if (!d) return false;
      if (scheduledBucket === 'TODAY') return d === today;
      if (scheduledBucket === 'PAST') return d < today;
      return d > today;
    });
  }, [filteredRouteClients, isScheduledMode, scheduledBucket, today]);

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100 pb-20">
      {/* Header (adapts subtly to season with high contrast) */}
      <header
        className={`sticky top-0 z-20 ${activeSeason.theme.headerBgClass} ${activeSeason.theme.headerAccentBorderClass} px-3 pb-3 pt-3 text-white shadow-md`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              onClick={onOpenDrawer}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25"
              aria-label="Abrir menú lateral"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-extrabold tracking-tight">
                <span className="truncate">
                  {settings.appName || 'Ruta Cobro'}
                </span>
                <span className="shrink-0 rounded bg-black/25 px-1.5 py-0.5 text-[11px]">
                  {session.routeCode}
                </span>
                <span className="shrink-0 rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase">
                  {isOwner ? 'Titular' : 'Cobrador'}
                </span>
                {activeSeason.isSeasonal && (
                  <span
                    className={`hidden shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold sm:inline-flex ${activeSeason.theme.headerBadgeClass}`}
                  >
                    {activeSeason.id === 'NAVIDAD' ? (
                      <Gift className="h-3 w-3" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    {activeSeason.label}
                  </span>
                )}
              </div>
              <div
                className={`truncate text-[11px] ${activeSeason.theme.headerSubtextClass}`}
              >
                {session.loggedInUser || 'Cobrador'} · {displayedClients.length}{' '}
                clientes ·{' '}
                <span className="font-bold text-white">
                  {formatMoney(totalPortfolioBalance)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {canRegisterPayments && tempPaymentsCount > 0 && (
              <button
                onClick={() => onOpenAdminModal('temp_payments')}
                className="rounded-lg bg-amber-400 px-2 py-1 text-[11px] font-extrabold text-black shadow"
                title="Pagos temporales"
              >
                TEMP {tempPaymentsCount}
              </button>
            )}
            <button
              onClick={onOpenQuickShortcuts}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25"
              aria-label="Atajos rápidos"
            >
              <Bolt className="h-4 w-4" />
            </button>
            <button
              onClick={() => onOpenAdminModal('resumen')}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25"
              aria-label="Resumen y estadísticas"
            >
              <BarChart3 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Compact Auto-sync 3m & daily encrypted backup status bar */}
        {(() => {
          const refTime = lastSyncAt || lastAutoSyncCheckAt;
          const timeLabel = refTime
            ? (() => {
                const d = new Date(refTime);
                return Number.isNaN(d.getTime())
                  ? ''
                  : d.toLocaleTimeString('es-CO', {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
              })()
            : '';
          const syncText =
            syncStatus === 'syncing'
              ? 'Auto-sync 3m · Sincronizando...'
              : syncStatus === 'pending'
              ? 'Auto-sync 3m · Pendiente'
              : syncStatus === 'error'
              ? 'Auto-sync 3m · Sin señal / Reintentando'
              : `Auto-sync 3m · Al día${timeLabel ? ` · ${timeLabel}` : ''}`;
          return (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-black/20 px-2.5 py-1 text-[10px] font-semibold text-white/90">
              <span className="truncate">{syncText}</span>
              {dailyRcbakMeta?.lastDate === today && (
                <span className="shrink-0 rounded bg-emerald-500/25 px-1.5 py-0.5 font-bold text-emerald-100">
                  .rcbak {today} ✓
                </span>
              )}
            </div>
          );
        })()}

        {/* Active drawer filter chip */}
        {drawerFilterMode !== 'ALL' && (
          <div className="mt-2 flex items-center justify-between rounded-lg bg-black/20 px-3 py-1.5 text-xs">
            <span>
              Filtro activo:{' '}
              <strong>{FILTER_LABELS[drawerFilterMode]}</strong>
            </span>
            <button
              onClick={() => {
                setScheduledBucket('ALL');
                setDrawerFilterMode('ALL');
              }}
              className="flex items-center gap-1 rounded bg-white/20 px-2 py-0.5 text-[11px] font-bold"
            >
              <X className="h-3 w-3" /> Quitar
            </button>
          </div>
        )}
      </header>

      {/* Search & Filters Card */}
      <div className="border-b border-neutral-200 bg-white px-3 py-2.5 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="flex h-10 flex-1 items-center rounded-xl border border-neutral-300 bg-neutral-50 px-3 focus-within:border-[#C62828] focus-within:bg-white">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar nombre, cédula o teléfono..."
              className="w-full bg-transparent text-sm text-neutral-900 outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            onClick={() =>
              showToast(`Mostrando ${displayedClients.length} clientes`)
            }
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C62828] text-white shadow-sm"
            aria-label="Buscar"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        {/* Second row: Todos, Posición, Grupos, Actualizar, Mapa */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
          <label className="flex cursor-pointer items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 font-semibold text-neutral-700">
            <input
              type="checkbox"
              checked={showAllClients}
              onChange={(e) => setShowAllClients(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#C62828]"
            />
            Todos
          </label>

          <select
            value={positionSort}
            onChange={(e) => setPositionSort(e.target.value as PositionSort)}
            className="h-8 rounded-lg border border-neutral-200 bg-neutral-50 px-2 text-xs font-semibold text-neutral-700 outline-none"
          >
            <option value="POSITION_ASC">
              {isScheduledMode ? 'Fecha Agenda' : 'Posición'}
            </option>
            <option value="BALANCE_DESC">Mayor Saldo</option>
            <option value="OVERDUE_DESC">Más Vencidas</option>
            <option value="NAME_ASC">Nombre A-Z</option>
          </select>

          <select
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            className="h-8 rounded-lg border border-neutral-200 bg-neutral-50 px-2 text-xs font-semibold text-neutral-700 outline-none"
          >
            {availableGroups.map((g) => (
              <option key={g} value={g}>
                {g === 'TODOS' ? 'Grupos: Todos' : g}
              </option>
            ))}
          </select>

          <button
            onClick={() =>
              showToast(
                `Ruta actualizada (${displayedClients.length} clientes)`
              )
            }
            className="flex h-8 items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50 px-2 font-semibold text-neutral-700 hover:bg-neutral-100"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#C62828]" />
            Actualizar
          </button>

          <button
            onClick={() => {
              const firstWithCoords = displayedClients.find(
                (c) => c.client.latitude !== null
              );
              openGoogleMaps(
                firstWithCoords?.client.latitude ?? 4.60971,
                firstWithCoords?.client.longitude ?? -74.08175,
                firstWithCoords?.client.address || 'Bogotá'
              );
            }}
            className="flex h-8 items-center gap-1 rounded-lg bg-blue-50 px-2 font-semibold text-[#1565C0] hover:bg-blue-100"
          >
            <MapPin className="h-3.5 w-3.5" />
            Mapa
          </button>
        </div>
      </div>

      {subscriptionBar}

      {/* Lightweight Seasonal Strip (only during active seasonal dates, high contrast) */}
      {activeSeason.isSeasonal && onOpenSeasonalGreetings && (
        <div
          className={`mx-3 mt-2.5 flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 shadow-sm ${activeSeason.theme.bannerBgClass} ${activeSeason.theme.bannerBorderClass} ${activeSeason.theme.bannerTextClass}`}
        >
          <div className="flex min-w-0 items-center gap-2">
            {activeSeason.id === 'NAVIDAD' ? (
              <Gift className="h-4 w-4 shrink-0" />
            ) : (
              <Sparkles className="h-4 w-4 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="truncate text-xs font-extrabold">
                Temporada: {activeSeason.badgeLabel}
              </div>
              <div className="truncate text-[11px] opacity-85">
                {pendingGoodSeasonalCount > 0
                  ? `${pendingGoodSeasonalCount} buen(os) cliente(s) por saludar`
                  : 'Saludos de temporada al día'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSeasonalGreetings}
            className={`shrink-0 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold ${activeSeason.theme.bannerButtonClass}`}
          >
            Saludos
          </button>
        </div>
      )}

      {/* Agendados Operational Panel */}
      {isScheduledMode && (
        <div className="mx-3 mt-2.5 rounded-2xl border border-indigo-200 bg-white p-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
              <CalendarClock className="h-4 w-4 text-indigo-600" />
              Agenda de Cobros
            </div>
            <span className="text-[11px] font-bold text-indigo-700">
              {filteredRouteClients.length} agendado(s)
            </span>
          </div>

          <div className="mt-2 grid grid-cols-4 gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setScheduledBucket('ALL')}
              className={`rounded-lg py-1.5 font-extrabold ${
                scheduledBucket === 'ALL'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-indigo-50 text-indigo-900'
              }`}
            >
              Todos ({filteredRouteClients.length})
            </button>
            <button
              type="button"
              onClick={() => setScheduledBucket('TODAY')}
              className={`rounded-lg py-1.5 font-extrabold ${
                scheduledBucket === 'TODAY'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-900'
              }`}
            >
              Hoy ({scheduledStats.todayCount})
            </button>
            <button
              type="button"
              onClick={() => setScheduledBucket('PAST')}
              className={`rounded-lg py-1.5 font-extrabold ${
                scheduledBucket === 'PAST'
                  ? 'bg-[#C62828] text-white'
                  : 'bg-red-50 text-[#C62828]'
              }`}
            >
              Vencidos ({scheduledStats.pastCount})
            </button>
            <button
              type="button"
              onClick={() => setScheduledBucket('UPCOMING')}
              className={`rounded-lg py-1.5 font-extrabold ${
                scheduledBucket === 'UPCOMING'
                  ? 'bg-[#2E7D32] text-white'
                  : 'bg-green-50 text-[#2E7D32]'
              }`}
            >
              Próx. ({scheduledStats.upcomingCount})
            </button>
          </div>
        </div>
      )}

      {/* Client Cards List */}
      <div className="flex-1 space-y-2.5 p-3">
        {displayedClients.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-300 bg-white p-8 text-center">
            <p className="text-sm font-bold text-neutral-700">
              {isScheduledMode
                ? 'No hay clientes agendados en este filtro'
                : 'No hay clientes con los filtros actuales'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              {isScheduledMode
                ? 'Puedes agendar una fecha desde cualquier ficha de cliente o quitar el filtro para ver toda la ruta.'
                : 'Prueba desactivar filtros o agrega un nuevo cliente con +'}
            </p>
          </div>
        ) : (
          displayedClients.map((item) => {
            const { client, primaryLoan, totalBalance, totalOverdueCount } =
              item;
            const compact = settings.compactList;
            const schedDate = client.scheduledDate?.trim() || '';
            const isPastSchedule = Boolean(schedDate && schedDate < today);
            const isTodaySchedule = Boolean(schedDate && schedDate === today);
            const clientBehavior = evaluateClientBehavior(
              item,
              paymentCountByClient.get(client.id) || 0
            );
            const greetedThisSeason =
              activeSeason.isSeasonal && isClientGreetedThisSeason(client.id);

            return (
              <div
                key={client.id}
                onClick={() => onSelectClient(client.id)}
                style={{
                  fontSize: `${fontScale}rem`,
                  paddingTop: compact
                    ? '0.5rem'
                    : `${0.75 * (settings.rowHeightScale || 1)}rem`,
                  paddingBottom: compact
                    ? '0.5rem'
                    : `${0.75 * (settings.rowHeightScale || 1)}rem`,
                }}
                className="cursor-pointer rounded-2xl border border-neutral-200 bg-white px-3.5 shadow-sm transition hover:border-red-200 active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-neutral-900 px-1.5 py-0.5 text-[11px] font-extrabold text-white">
                        #{client.position}
                      </span>
                      <span className="truncate font-extrabold text-neutral-900">
                        {client.name}
                      </span>
                    </div>
                    {!compact && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                        <span>{client.phone}</span>
                        <span>·</span>
                        <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-bold text-neutral-700">
                          {client.groupName}
                        </span>
                        <span className="text-[10px] font-semibold text-neutral-400">
                          {client.routeCode}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 text-right">
                    <div>
                      <div className="text-base font-extrabold text-[#C62828]">
                        {formatMoney(totalBalance)}
                      </div>
                      {primaryLoan && (
                        <div className="text-[11px] font-semibold text-neutral-500">
                          Cuota {formatMoney(primaryLoan.installmentAmount)}
                        </div>
                      )}
                    </div>
                    {settings.showIcons && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(client.id);
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-amber-50"
                        aria-label="Favorito"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            client.isFavorite
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-neutral-300'
                          }`}
                        />
                      </button>
                    )}
                  </div>
                </div>

                {/* Scheduled date & reminder strip (prominent in Agendados or when reminder note exists) */}
                {(isScheduledMode || client.scheduledNote) && schedDate && (
                  <div
                    className={`mt-2 flex flex-wrap items-center justify-between gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] ${
                      isPastSchedule
                        ? 'border border-red-200 bg-red-50 text-[#C62828]'
                        : isTodaySchedule
                        ? 'border border-amber-200 bg-amber-50 text-amber-900'
                        : 'border border-indigo-200 bg-indigo-50 text-indigo-900'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5 font-extrabold">
                      <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {isPastSchedule
                          ? `Atrasado (${schedDate})`
                          : isTodaySchedule
                          ? `Cobrar Hoy (${schedDate})`
                          : `Agendado: ${schedDate}`}
                      </span>
                    </div>
                    {client.scheduledNote && (
                      <span className="truncate text-[11px] font-semibold">
                        {client.scheduledNote}
                      </span>
                    )}
                  </div>
                )}

                {/* Modality + Paid/Total + Badges */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-[11px]">
                  <div className="flex items-center gap-2 font-bold text-neutral-600">
                    {primaryLoan ? (
                      <>
                        <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[#1565C0]">
                          {primaryLoan.modality}{' '}
                          {primaryLoan.interestRatePercent}%
                        </span>
                        <span>
                          {primaryLoan.paidInstallments}/
                          {primaryLoan.totalInstallments}
                        </span>
                      </>
                    ) : (
                      <span className="text-neutral-400">Sin préstamo</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-800">
                      {client.statusLabel}
                    </span>
                    {activeSeason.isSeasonal &&
                      (greetedThisSeason ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 font-extrabold text-emerald-900">
                          <CheckCircle2 className="h-3 w-3" />
                          Saludado
                        </span>
                      ) : clientBehavior.tier === 'EXCELENTE' ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-extrabold text-amber-950">
                          Buen cliente
                        </span>
                      ) : null)}
                    {totalOverdueCount > 0 ? (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 font-extrabold text-[#C62828]">
                        Vencidas {totalOverdueCount}
                      </span>
                    ) : (
                      <span className="rounded-full bg-green-100 px-2 py-0.5 font-bold text-[#2E7D32]">
                        Al día
                      </span>
                    )}
                  </div>
                </div>

                {/* Quick operational actions for Agendados */}
                {isScheduledMode && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-2 grid grid-cols-4 gap-1.5 border-t border-neutral-100 pt-2 text-[11px]"
                  >
                    {onQuickPay && primaryLoan && totalBalance > 0 && canRegisterPayments && (
                      <button
                        type="button"
                        onClick={() => onQuickPay(client.id)}
                        className="flex h-8 items-center justify-center gap-1 rounded-lg bg-[#2E7D32] font-extrabold text-white"
                      >
                        <Coins className="h-3.5 w-3.5" />
                        Cobrar
                      </button>
                    )}
                    {onQuickSchedule && canModifyClients && (
                      <button
                        type="button"
                        onClick={() => onQuickSchedule(client.id)}
                        className="flex h-8 items-center justify-center gap-1 rounded-lg bg-amber-100 font-extrabold text-amber-900"
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        Reagendar
                      </button>
                    )}
                    {onQuickAction && (
                      <>
                        <button
                          type="button"
                          onClick={() => onQuickAction(client.id, 'whatsapp')}
                          className="flex h-8 items-center justify-center gap-1 rounded-lg bg-green-50 font-bold text-[#2E7D32]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Chat
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickAction(client.id, 'call')}
                          className="flex h-8 items-center justify-center gap-1 rounded-lg bg-blue-50 font-bold text-[#1565C0]"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          Llamar
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Fixed Bottom Action Bar (5 buttons) */}
      <nav className="fixed bottom-0 left-1/2 z-30 flex w-full max-w-md -translate-x-1/2 items-center justify-around border-t border-neutral-200 bg-white px-3 py-2 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        <BottomBarBtn
          icon={<Settings className="h-5 w-5" />}
          label="Ajuste"
          onClick={() => onOpenSettingsModal('main_adjust')}
        />
        <BottomBarBtn
          icon={
            <Wallet
              className={`h-5 w-5 ${
                canViewCash ? 'text-[#2E7D32]' : 'text-neutral-300'
              }`}
            />
          }
          label="Caja"
          onClick={() => {
            if (!canViewCash) {
              showToast('Permiso de Caja restringido para este cobrador.');
              return;
            }
            onOpenAdminModal('caja');
          }}
        />
        <BottomBarBtn
          icon={<Calendar className="h-5 w-5 text-[#1565C0]" />}
          label="Diario"
          onClick={() => onOpenAdminModal('daily_query')}
        />
        <BottomBarBtn
          icon={
            <Mic
              className={`h-5 w-5 ${
                canCreateClients ? 'text-[#C62828]' : 'text-neutral-300'
              }`}
            />
          }
          label="Voz"
          onClick={() => {
            if (!canCreateClients) {
              showToast('No tienes permiso para crear clientes nuevos.');
              return;
            }
            onOpenVoiceModal();
          }}
        />
        <button
          onClick={() => {
            if (!canCreateClients) {
              showToast('No tienes permiso para crear clientes nuevos.');
              return;
            }
            onAddClient();
          }}
          className={`flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-lg active:scale-95 ${
            canCreateClients
              ? 'bg-[#C62828] hover:bg-[#B71C1C]'
              : 'bg-neutral-300'
          }`}
          aria-label="Crear nuevo cliente"
        >
          <Plus className="h-6 w-6" />
        </button>
      </nav>
    </div>
  );
};

const BottomBarBtn: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}> = ({ icon, label, onClick }) => (
  <button
    onClick={onClick}
    className="flex min-w-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-neutral-700 hover:bg-neutral-100"
  >
    {icon}
    <span className="text-[10px] font-bold">{label}</span>
  </button>
);

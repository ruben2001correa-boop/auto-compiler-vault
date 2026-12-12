import React from 'react';
import {
  BarChart3,
  Bolt,
  Calendar,
  MapPin,
  Menu,
  Mic,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { PositionSort } from '../types/models';
import { formatMoney, openGoogleMaps } from '../utils/formatters';

interface Props {
  onOpenDrawer: () => void;
  onSelectClient: (clientId: number) => void;
  onAddClient: () => void;
  onOpenVoiceModal: () => void;
  onOpenQuickShortcuts: () => void;
  onOpenSettingsModal: (kind: string) => void;
  onOpenAdminModal: (kind: string) => void;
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

export const RouteScreen: React.FC<Props> = ({
  onOpenDrawer,
  onSelectClient,
  onAddClient,
  onOpenVoiceModal,
  onOpenQuickShortcuts,
  onOpenSettingsModal,
  onOpenAdminModal,
  subscriptionBar,
}) => {
  const {
    session,
    settings,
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
    filteredRouteClients,
    availableGroups,
    totalPortfolioBalance,
    tempPaymentsCount,
    toggleFavorite,
    showToast,
  } = usePortfolio();

  const fontScale = settings.fontScale || 1.0;

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100 pb-20">
      {/* Red Header */}
      <header className="sticky top-0 z-20 bg-[#C62828] px-3 pb-3 pt-3 text-white shadow-md">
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
                <span className="shrink-0 rounded bg-black/20 px-1.5 py-0.5 text-[11px]">
                  {session.routeCode}
                </span>
              </div>
              <div className="truncate text-[11px] text-red-100">
                {session.loggedInUser || 'Cobrador'} ·{' '}
                {filteredRouteClients.length} clientes ·{' '}
                <span className="font-bold text-white">
                  {formatMoney(totalPortfolioBalance)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {tempPaymentsCount > 0 && (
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

        {/* Active drawer filter chip */}
        {drawerFilterMode !== 'ALL' && (
          <div className="mt-2 flex items-center justify-between rounded-lg bg-black/20 px-3 py-1.5 text-xs">
            <span>
              Filtro activo:{' '}
              <strong>{FILTER_LABELS[drawerFilterMode]}</strong>
            </span>
            <button
              onClick={() => setDrawerFilterMode('ALL')}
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
              showToast(`Mostrando ${filteredRouteClients.length} clientes`)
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
            <option value="POSITION_ASC">Posición</option>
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
                `Ruta actualizada (${filteredRouteClients.length} clientes)`
              )
            }
            className="flex h-8 items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50 px-2 font-semibold text-neutral-700 hover:bg-neutral-100"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#C62828]" />
            Actualizar
          </button>

          <button
            onClick={() => {
              const firstWithCoords = filteredRouteClients.find(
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

      {/* Client Cards List */}
      <div className="flex-1 space-y-2.5 p-3">
        {filteredRouteClients.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-300 bg-white p-8 text-center">
            <p className="text-sm font-bold text-neutral-700">
              No hay clientes con los filtros actuales
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Prueba desactivar filtros o agrega un nuevo cliente con +
            </p>
          </div>
        ) : (
          filteredRouteClients.map((item) => {
            const { client, primaryLoan, totalBalance, totalOverdueCount } =
              item;
            const compact = settings.compactList;

            return (
              <div
                key={client.id}
                onClick={() => onSelectClient(client.id)}
                style={{
                  fontSize: `${fontScale}rem`,
                  paddingTop: compact ? '0.5rem' : `${0.75 * (settings.rowHeightScale || 1)}rem`,
                  paddingBottom: compact ? '0.5rem' : `${0.75 * (settings.rowHeightScale || 1)}rem`,
                }}
                className="cursor-pointer rounded-2xl border border-neutral-200 bg-white px-3.5 shadow-sm transition active:scale-[0.99] hover:border-red-200"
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
          icon={<Wallet className="h-5 w-5 text-[#2E7D32]" />}
          label="Caja"
          onClick={() => onOpenAdminModal('caja')}
        />
        <BottomBarBtn
          icon={<Calendar className="h-5 w-5 text-[#1565C0]" />}
          label="Diario"
          onClick={() => onOpenAdminModal('daily_query')}
        />
        <BottomBarBtn
          icon={<Mic className="h-5 w-5 text-[#C62828]" />}
          label="Voz"
          onClick={onOpenVoiceModal}
        />
        <button
          onClick={onAddClient}
          className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#C62828] text-white shadow-lg hover:bg-[#B71C1C] active:scale-95"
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

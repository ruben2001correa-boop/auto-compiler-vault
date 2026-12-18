import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Camera,
  CheckCircle2,
  Copy,
  CreditCard,
  DollarSign,
  Edit3,
  EyeOff,
  FileText,
  LocateFixed,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  Send,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { LoanEntity } from '../types/models';
import {
  copyToClipboard,
  formatMoney,
  loanTotalBalance,
} from '../utils/formatters';
import { evaluateClientBehavior } from '../utils/seasonality';

interface Props {
  clientId: number;
  onBack: () => void;
  onEditClient: () => void;
  onPayLoan: (loanId?: number | null) => void;
  onOpenSale: () => void;
  onOpenReport: (loanId: number) => void;
  onOpenActionModal: (
    kind:
      | 'whatsapp'
      | 'call'
      | 'schedule'
      | 'transfer'
      | 'photos'
      | 'references'
      | 'map'
      | 'geolocate'
      | 'notes'
      | 'new_note'
      | 'new_loan'
      | 'additional',
    loan?: LoanEntity | null
  ) => void;
}

export const ClientDetailScreen: React.FC<Props> = ({
  clientId,
  onBack,
  onEditClient,
  onPayLoan,
  onOpenSale,
  onOpenReport,
  onOpenActionModal,
}) => {
  const {
    db,
    isOwner,
    hasPermission,
    settings,
    activeSeason,
    isClientGreetedThisSeason,
    allClientsWithLoans,
    cycleFontScale,
    toggleFavorite,
    recoverClient,
    setClientHidden,
    addNote,
    deleteNote,
    deleteLoan,
    showToast,
  } = usePortfolio();

  const canModifyClients = isOwner || hasPermission('canModifyClients');
  const canRegisterPayments = isOwner || hasPermission('canRegisterPayments');
  const canRegisterLoans = isOwner || hasPermission('canRegisterLoans');
  const canDeleteLoans = isOwner || hasPermission('canDeleteLoans');

  const [activeTab, setActiveTab] = useState<
    'Prestamos' | 'Notas' | 'Productos' | 'Ventas'
  >('Prestamos');
  const [quickNote, setQuickNote] = useState('');

  const item = useMemo(
    () => allClientsWithLoans.find((c) => c.client.id === clientId),
    [allClientsWithLoans, clientId]
  );

  const photos = useMemo(
    () => db.clientPhotos.filter((p) => p.clientId === clientId),
    [db.clientPhotos, clientId]
  );
  const references = useMemo(
    () => db.clientReferences.filter((r) => r.clientId === clientId),
    [db.clientReferences, clientId]
  );
  const notes = useMemo(
    () => db.clientNotes.filter((n) => n.clientId === clientId),
    [db.clientNotes, clientId]
  );
  const sales = useMemo(
    () => db.sales.filter((s) => s.clientId === clientId),
    [db.sales, clientId]
  );
  const confirmedPayCount = useMemo(
    () =>
      db.payments.filter((p) => !p.isTemporary && p.clientId === clientId)
        .length,
    [db.payments, clientId]
  );

  if (!item) {
    return (
      <div className="p-6 text-center">
        <p className="text-sm font-bold text-neutral-600">
          Cliente no encontrado
        </p>
        <button
          onClick={onBack}
          className="mt-3 rounded-xl bg-[#C62828] px-4 py-2 text-xs font-bold text-white"
        >
          Volver a Ruta
        </button>
      </div>
    );
  }

  const { client, loans } = item;
  const clientBehavior = evaluateClientBehavior(item, confirmedPayCount);
  const greetedThisSeason =
    activeSeason.isSeasonal && isClientGreetedThisSeason(client.id);
  const fs = settings.fontScale || 1.0;
  const fontScaleLabel =
    fs >= 1.45 ? '1.5X' : fs >= 1.2 ? '1.25X' : '1.0X';

  const handleCopyPhone = async () => {
    await copyToClipboard(client.phone);
    showToast('Numero De Telefono Copiado');
  };

  return (
    <div
      className="flex min-h-screen flex-col bg-neutral-100 pb-10"
      style={{ fontSize: `${fs}rem` }}
    >
      {/* Header */}
      <header
        className={`sticky top-0 z-20 flex items-center justify-between ${activeSeason.theme.headerBgClass} ${activeSeason.theme.headerAccentBorderClass} px-3 py-3 text-white shadow`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            onClick={onBack}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15"
            aria-label="Volver"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-extrabold">{client.name}</h1>
            <p className={`text-[11px] ${activeSeason.theme.headerSubtextClass}`}>
              {client.idType}: {client.identification} · {client.routeCode}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            onClick={cycleFontScale}
            className="rounded-lg bg-white/20 px-2 py-1.5 text-[11px] font-extrabold text-white"
          >
            Tamaño Letra {fontScaleLabel === '1.0X' ? '1.5X' : fontScaleLabel}
          </button>
          <button
            onClick={() => toggleFavorite(client.id)}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15"
            aria-label="Favorito"
          >
            <Star
              className={`h-4 w-4 ${
                client.isFavorite
                  ? 'fill-amber-300 text-amber-300'
                  : 'text-white'
              }`}
            />
          </button>
        </div>
      </header>

      <div className="space-y-3 p-3">
        {/* Main Client Card */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-extrabold text-[#C62828]">
                {client.groupName}
              </span>
              <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-bold text-neutral-700">
                Pos #{client.position}
              </span>
            </div>
            {canModifyClients && (
              <button
                onClick={() => onOpenActionModal('schedule')}
                className="flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                Agendar
              </button>
            )}
          </div>

          <div className="mt-2.5 space-y-1 text-xs text-neutral-700">
            <div className="flex items-center justify-between">
              <button
                onClick={handleCopyPhone}
                className="flex items-center gap-1.5 font-bold text-[#1565C0] hover:underline"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>{client.phone}</span>
                <Copy className="h-3 w-3 text-neutral-400" />
              </button>
              <span className="text-[11px] font-semibold text-neutral-500">
                {client.city || 'Sin ciudad'}
              </span>
            </div>
            <div className="flex items-start gap-1.5 text-neutral-600">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C62828]" />
              <span>{client.address || 'Sin dirección registrada'}</span>
            </div>
            {(client.scheduledDate || client.scheduledNote) && (
              <div className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                Agenda: {client.scheduledDate || 'Pendiente'}{' '}
                {client.scheduledNote ? `· ${client.scheduledNote}` : ''}
              </div>
            )}
            {activeSeason.isSeasonal && (
              <div
                className={`mt-1 flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                  greetedThisSeason
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : `${activeSeason.theme.bannerBgClass} ${activeSeason.theme.bannerBorderClass} ${activeSeason.theme.bannerTextClass}`
                }`}
              >
                <span>
                  {greetedThisSeason
                    ? `Saludo de ${activeSeason.label} ya enviado`
                    : `${activeSeason.label} · ${clientBehavior.badgeLabel}`}
                </span>
                {!greetedThisSeason && (
                  <button
                    type="button"
                    onClick={() => onOpenActionModal('whatsapp')}
                    className="underline"
                  >
                    Enviar saludo
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Direct WHATSAPP & LLAMAR Buttons */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              onClick={() => onOpenActionModal('whatsapp')}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#2E7D32] text-xs font-extrabold text-white shadow-sm hover:bg-green-800"
            >
              <MessageCircle className="h-4 w-4" />
              WHATSAPP
            </button>
            <button
              onClick={() => onOpenActionModal('call')}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#1565C0] text-xs font-extrabold text-white shadow-sm hover:bg-blue-800"
            >
              <Phone className="h-4 w-4" />
              LLAMAR
            </button>
          </div>

          {/* Action Row: Actualizar, Modificar, Referencias, Recuperar */}
          <div className="mt-2.5 grid grid-cols-4 gap-1.5">
            <SmallActionBtn
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              label="Actualizar"
              onClick={() => showToast('Ficha actualizada')}
            />
            {canModifyClients && (
              <SmallActionBtn
                icon={<Edit3 className="h-3.5 w-3.5" />}
                label="Modificar"
                onClick={onEditClient}
              />
            )}
            <SmallActionBtn
              icon={<Users className="h-3.5 w-3.5" />}
              label="Referencias"
              onClick={() => onOpenActionModal('references')}
            />
            {canModifyClients && (
              <SmallActionBtn
                icon={<CheckCircle2 className="h-3.5 w-3.5 text-[#2E7D32]" />}
                label="Recuperar"
                onClick={() => recoverClient(client.id)}
              />
            )}
          </div>

          {/* Circular Shortcuts E, C, +P, A, R */}
          <div className="mt-3 flex items-center justify-around border-t border-neutral-100 pt-3">
            {canModifyClients && (
              <CircleShortcut
                code="E"
                label="Editar"
                color="bg-neutral-800"
                onClick={onEditClient}
              />
            )}
            {canRegisterPayments && (
              <CircleShortcut
                code="C"
                label="Cobrar"
                color="bg-[#2E7D32]"
                onClick={() => onPayLoan(loans[0]?.id ?? null)}
              />
            )}
            {canRegisterLoans && (
              <CircleShortcut
                code="+P"
                label="Préstamo"
                color="bg-[#C62828]"
                onClick={() => onOpenActionModal('new_loan')}
              />
            )}
            {canModifyClients && (
              <CircleShortcut
                code="A"
                label="Agendar"
                color="bg-[#EF6C00]"
                onClick={() => onOpenActionModal('schedule')}
              />
            )}
            <CircleShortcut
              code="R"
              label="Reporte"
              color="bg-[#1565C0]"
              onClick={() => {
                if (loans[0]) onOpenReport(loans[0].id);
                else showToast('Sin préstamo activo para tarjeta');
              }}
            />
          </div>

          {/* Quick Actions Menu (Fotos, Trasladar, Map, Geo, Notas, WhatsApp, +Nota, Ocultar) */}
          <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-neutral-100 pt-3 text-[11px]">
            <MenuChip
              icon={<Camera className="h-3.5 w-3.5 text-[#C62828]" />}
              label={`Fotos (${photos.length})`}
              onClick={() => onOpenActionModal('photos')}
            />
            {isOwner && (
              <MenuChip
                icon={<Truck className="h-3.5 w-3.5 text-purple-700" />}
                label="Trasladar"
                onClick={() => onOpenActionModal('transfer')}
              />
            )}
            <MenuChip
              icon={<Navigation className="h-3.5 w-3.5 text-[#1565C0]" />}
              label="VER EN MAPA"
              onClick={() => onOpenActionModal('map')}
            />
            {canModifyClients && (
              <MenuChip
                icon={<LocateFixed className="h-3.5 w-3.5 text-[#2E7D32]" />}
                label="GEOLOCALIZAR"
                onClick={() => onOpenActionModal('geolocate')}
              />
            )}
            <MenuChip
              icon={<FileText className="h-3.5 w-3.5 text-amber-700" />}
              label={`VER NOTAS (${notes.length})`}
              onClick={() => onOpenActionModal('notes')}
            />
            <MenuChip
              icon={<MessageCircle className="h-3.5 w-3.5 text-[#2E7D32]" />}
              label="WHATSAPP"
              onClick={() => onOpenActionModal('whatsapp')}
            />
            {canModifyClients && (
              <MenuChip
                icon={<Plus className="h-3.5 w-3.5 text-[#C62828]" />}
                label="AGREGAR NOTA"
                onClick={() => onOpenActionModal('new_note')}
              />
            )}
            {canModifyClients && (
              <MenuChip
                icon={<EyeOff className="h-3.5 w-3.5 text-neutral-600" />}
                label={client.isHidden ? 'Mostrar' : 'Ocultar'}
                onClick={() => setClientHidden(client.id, !client.isHidden)}
              />
            )}
          </div>
        </div>

        {/* 5-column Summary Table */}
        <div className="grid grid-cols-5 gap-1 rounded-2xl border border-neutral-200 bg-white p-2.5 text-center shadow-sm">
          <SummaryCol
            label="Saldo Total"
            value={formatMoney(item.totalBalance)}
            color="text-[#C62828]"
          />
          <SummaryCol
            label="Capital"
            value={formatMoney(item.totalCapital)}
          />
          <SummaryCol
            label="Interés"
            value={formatMoney(item.totalInterest)}
            color="text-[#1565C0]"
          />
          <SummaryCol
            label="Mora"
            value={formatMoney(item.totalMora)}
            color="text-[#EF6C00]"
          />
          <SummaryCol
            label="Vencidas"
            value={String(item.totalOverdueCount)}
            color={
              item.totalOverdueCount > 0 ? 'text-[#C62828]' : 'text-[#2E7D32]'
            }
          />
        </div>

        {/* 4 Tabs */}
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-white p-1 shadow-sm">
          {(['Prestamos', 'Notas', 'Productos', 'Ventas'] as const).map(
            (t) => (
              <button
                key={t}
                onClick={() => setActiveTab(t)}
                className={`h-9 rounded-lg text-xs font-extrabold ${
                  activeTab === t
                    ? 'bg-[#C62828] text-white'
                    : 'text-neutral-600 hover:bg-neutral-50'
                }`}
              >
                {t}
              </button>
            )
          )}
        </div>

        {/* Tab Content */}
        {activeTab === 'Prestamos' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase text-neutral-600">
                Créditos Activos ({loans.length})
              </span>
              {canRegisterLoans && (
                <button
                  onClick={() => onOpenActionModal('new_loan')}
                  className="flex items-center gap-1 rounded-lg bg-[#C62828] px-3 py-1.5 text-xs font-bold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Nuevo Préstamo
                </button>
              )}
            </div>

            {loans.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-neutral-300 bg-white p-6 text-center text-xs text-neutral-500">
                Este cliente no tiene créditos registrados.
              </div>
            ) : (
              loans.map((loan) => {
                const bal = loanTotalBalance(loan);
                return (
                  <div
                    key={loan.id}
                    className="rounded-2xl border border-neutral-200 bg-white p-3.5 shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-neutral-900 px-2 py-0.5 text-[11px] font-extrabold text-white">
                            {loan.code}
                          </span>
                          <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#1565C0]">
                            {loan.modality} · {loan.interestRatePercent}%
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-neutral-500">
                          {loan.paidInstallments}/{loan.totalInstallments}{' '}
                          pagadas · Inicio: {loan.startDate}
                          {loan.daysOverdue > 0 && (
                            <span className="ml-1.5 font-extrabold text-[#C62828]">
                              · Días atraso: {loan.daysOverdue}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-lg font-black text-[#C62828]">
                          {formatMoney(bal)}
                        </div>
                        <div className="text-xs font-bold text-neutral-600">
                          Cuota {formatMoney(loan.installmentAmount)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl bg-neutral-50 p-2 text-center text-xs">
                      <div>
                        <span className="text-[10px] text-neutral-500">
                          Capital
                        </span>
                        <div className="font-bold">
                          {formatMoney(loan.capitalRemaining)}
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] text-neutral-500">
                          Interés
                        </span>
                        <div className="font-bold text-[#1565C0]">
                          {formatMoney(loan.interestRemaining)}
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] text-neutral-500">
                          Mora ({loan.overdueInstallments} venc.)
                        </span>
                        <div className="font-bold text-[#EF6C00]">
                          {formatMoney(loan.moraRemaining)}
                        </div>
                      </div>
                    </div>

                    {loan.note && (
                      <p className="mt-2 text-xs italic text-neutral-500">
                        {loan.note}
                      </p>
                    )}

                    {/* + ADICIONAL, ELIMINAR, PAGAR */}
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {canRegisterLoans && (
                        <button
                          onClick={() => onOpenActionModal('additional', loan)}
                          className="h-10 rounded-xl bg-[#EF6C00] text-xs font-extrabold text-white"
                        >
                          + ADICIONAL
                        </button>
                      )}
                      {canDeleteLoans && (
                        <button
                          onClick={() => {
                            if (
                              window.confirm(
                                `¿Eliminar crédito ${loan.code}?`
                              )
                            ) {
                              deleteLoan(loan.id);
                            }
                          }}
                          className="flex h-10 items-center justify-center gap-1 rounded-xl border border-red-200 bg-red-50 text-xs font-extrabold text-[#C62828]"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> ELIMINAR
                        </button>
                      )}
                      {canRegisterPayments && (
                        <button
                          onClick={() => onPayLoan(loan.id)}
                          className="flex h-10 items-center justify-center gap-1 rounded-xl bg-[#2E7D32] text-xs font-extrabold text-white"
                        >
                          <DollarSign className="h-3.5 w-3.5" /> PAGAR
                        </button>
                      )}
                    </div>

                    <button
                      onClick={() => onOpenReport(loan.id)}
                      className="mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-blue-50 text-xs font-extrabold text-[#1565C0] hover:bg-blue-100"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Ver Tarjeta de Cobro / Reporte
                    </button>
                  </div>
                );
              })
            )}

            {/* Quick Note input */}
            {canModifyClients && (
              <div className="flex items-center gap-2 rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-sm">
                <input
                  type="text"
                  value={quickNote}
                  onChange={(e) => setQuickNote(e.target.value)}
                  placeholder="Escribir nota rápida del cliente..."
                  className="h-9 flex-1 bg-transparent px-2 text-xs outline-none"
                />
                <button
                  onClick={() => {
                    if (!quickNote.trim()) return;
                    addNote(client.id, quickNote);
                    setQuickNote('');
                  }}
                  className="flex h-9 items-center gap-1 rounded-xl bg-[#C62828] px-3 text-xs font-bold text-white"
                >
                  <Send className="h-3.5 w-3.5" /> Enviar
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'Notas' && (
          <div className="space-y-2">
            {canModifyClients && (
              <button
                onClick={() => onOpenActionModal('new_note')}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#C62828] text-xs font-extrabold text-white"
              >
                <Plus className="h-4 w-4" /> AGREGAR NOTA
              </button>
            )}
            {notes.map((n) => (
              <div
                key={n.id}
                className="flex items-start justify-between rounded-xl border border-neutral-200 bg-white p-3"
              >
                <div>
                  <div className="text-[11px] font-bold text-neutral-400">
                    {n.date}
                  </div>
                  <div className="mt-0.5 text-xs text-neutral-800">
                    {n.content}
                  </div>
                </div>
                {canModifyClients && (
                  <button
                    onClick={() => deleteNote(n.id)}
                    className="text-neutral-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
            {notes.length === 0 && (
              <div className="rounded-xl bg-white p-5 text-center text-xs text-neutral-500">
                No hay notas registradas.
              </div>
            )}
          </div>
        )}

        {activeTab === 'Productos' && (
          <div className="space-y-2">
            {canRegisterLoans && (
              <button
                onClick={onOpenSale}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1565C0] text-xs font-extrabold text-white"
              >
                <ShoppingBag className="h-4 w-4" /> Nueva Venta de Artículos
              </button>
            )}
            <div className="rounded-2xl border border-neutral-200 bg-white p-3">
              <h3 className="mb-2 text-xs font-extrabold text-neutral-700">
                Catálogo Disponible ({db.products.length})
              </h3>
              <div className="space-y-2">
                {db.products.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-neutral-900">{p.name}</div>
                      <div className="text-[11px] text-neutral-500">
                        {p.code} · Stock: {p.stock}
                      </div>
                    </div>
                    <div className="font-extrabold text-[#2E7D32]">
                      {formatMoney(p.price)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'Ventas' && (
          <div className="space-y-2">
            {canRegisterLoans && (
              <button
                onClick={onOpenSale}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2E7D32] text-xs font-extrabold text-white"
              >
                <ShoppingBag className="h-4 w-4" /> Registrar Venta
              </button>
            )}
            {sales.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl border border-neutral-200 bg-white p-3 text-xs shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-neutral-900">
                    {s.saleType} · {s.date}
                  </span>
                  <span className="font-extrabold text-[#C62828]">
                    {formatMoney(s.total)}
                  </span>
                </div>
                <div className="mt-1 text-neutral-600">{s.itemsSummary}</div>
                <div className="mt-1 text-[11px] text-neutral-400">
                  {s.periodicity} · {s.installments} cuotas
                </div>
              </div>
            ))}
            {sales.length === 0 && (
              <div className="rounded-xl bg-white p-5 text-center text-xs text-neutral-500">
                Sin ventas registradas para este cliente.
              </div>
            )}
          </div>
        )}

        {/* References Summary Footer */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-3 text-xs">
          <div className="mb-1 flex items-center justify-between">
            <span className="font-extrabold text-neutral-700">
              Referencias ({references.length})
            </span>
            {canModifyClients && (
              <button
                onClick={() => onOpenActionModal('references')}
                className="font-bold text-[#1565C0]"
              >
                + Gestionar
              </button>
            )}
          </div>
          {references.slice(0, 2).map((r) => (
            <div key={r.id} className="text-neutral-600">
              • {r.name} — {r.phone}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const SmallActionBtn: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}> = ({ icon, label, onClick }) => (
  <button
    onClick={onClick}
    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-neutral-200 bg-neutral-50 py-2 text-[10px] font-bold text-neutral-700 hover:bg-neutral-100"
  >
    {icon}
    <span>{label}</span>
  </button>
);

const CircleShortcut: React.FC<{
  code: string;
  label: string;
  color: string;
  onClick: () => void;
}> = ({ code, label, color, onClick }) => (
  <button onClick={onClick} className="flex flex-col items-center gap-1">
    <span
      className={`flex h-10 w-10 items-center justify-center rounded-full text-xs font-black text-white shadow-sm ${color}`}
    >
      {code}
    </span>
    <span className="text-[10px] font-bold text-neutral-600">{label}</span>
  </button>
);

const MenuChip: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}> = ({ icon, label, onClick }) => (
  <button
    onClick={onClick}
    className="flex items-center justify-center gap-1 rounded-xl border border-neutral-200 bg-neutral-50 px-2 py-2 font-bold text-neutral-700 hover:bg-neutral-100"
  >
    {icon}
    <span className="truncate">{label}</span>
  </button>
);

const SummaryCol: React.FC<{
  label: string;
  value: string;
  color?: string;
}> = ({ label, value, color = 'text-neutral-900' }) => (
  <div className="min-w-0">
    <div className="truncate text-[9px] font-bold uppercase text-neutral-500">
      {label}
    </div>
    <div className={`mt-0.5 truncate text-xs font-extrabold ${color}`}>
      {value}
    </div>
  </div>
);

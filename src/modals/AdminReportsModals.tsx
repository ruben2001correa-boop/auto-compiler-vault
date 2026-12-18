import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  Ticket,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  doesPaymentBelongToCollector,
  usePortfolio,
} from '../store/PortfolioContext';
import { AccountEntity, PaymentEntity } from '../types/models';
import {
  downloadTextFile,
  fileToDataUrl,
  formatMoney,
  loanTotalBalance,
  parseCopAmount,
  roundCop,
  shareOrCopyText,
  todayString,
} from '../utils/formatters';
import {
  STUDIO_AUTHORSHIP_SIGNATURE,
  cleanColombianPhone,
  isValidColombianMobile,
  sanitizePlainText,
} from '../services/workerApi';
import {
  getOwnerAccount,
  isValidPin,
  normalizePinInput,
  resolveAccountRole,
} from '../utils/authSecurity';
import { PeriodStatsSection } from '../components/PeriodStatsSection';

interface Props {
  kind: string | null;
  onClose: () => void;
  onSelectClient: (clientId: number) => void;
  onPayClient: (clientId: number) => void;
  onSetKind: (k: string) => void;
}

export const AdminReportsModals: React.FC<Props> = ({
  kind,
  onClose,
  onSelectClient,
  onPayClient,
  onSetKind,
}) => {
  const {
    db,
    session,
    activeAccount,
    isOwner,
    scopedClientIds,
    hasPermission,
    allClientsWithLoans,
    createAccount,
    updateAccountPin,
    updateAccount,
    deleteAccount,
    switchUserAccount,
    confirmTemporaryPayment,
    updateTemporaryPayment,
    syncAllTemporaryPayments,
    deleteTemporaryPayment,
    addCapitalBase,
    deleteCapitalBase,
    addExpense,
    deleteExpense,
    addRaffle,
    sellRaffleTicket,
    deleteRaffle,
    recoverClient,
    setClientHidden,
    deleteClient,
    setSelectedGroup,
    setDrawerFilterMode,
    activeSeason,
    showToast,
  } = usePortfolio();

  const [queryDate, setQueryDate] = useState(todayString());
  const [editingTempId, setEditingTempId] = useState<number | null>(null);
  const [editTempAmount, setEditTempAmount] = useState('');
  const [editTempMethod, setEditTempMethod] = useState('Efectivo');
  const [editTempDate, setEditTempDate] = useState(todayString());
  const [editTempNote, setEditTempNote] = useState('');

  // Add Collector User
  const [uFullName, setUFullName] = useState('');
  const [uUser, setUUser] = useState('');
  const [uPhone, setUPhone] = useState('');
  const [uPin, setUPin] = useState('');
  const [uRoute, setURoute] = useState('RUTA-01');
  const [creatingUser, setCreatingUser] = useState(false);
  const [editingPinId, setEditingPinId] = useState<number | null>(null);
  const [editingPinVal, setEditingPinVal] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [perms, setPerms] = useState({
    canRegisterPayments: true,
    canChangePaymentDate: true,
    canRegisterLoans: true,
    canDeleteLoans: false,
    canModifyClients: true,
    canViewCash: false,
    canCreateClients: true,
    canDeleteClients: false,
  });

  // Bases
  const [baseAmount, setBaseAmount] = useState('');
  const [baseDesc, setBaseDesc] = useState('');
  const [baseDate, setBaseDate] = useState(todayString());

  // Expenses
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCat, setExpCat] = useState('Combustible');
  const [expPhoto, setExpPhoto] = useState('');

  // Raffles (COP)
  const [rafTitle, setRafTitle] = useState('');
  const [rafPrice, setRafPrice] = useState('10000');
  const [rafTotal, setRafTotal] = useState('100');
  const [rafPrize, setRafPrize] = useState('');
  const [rafDate, setRafDate] = useState('2026-12-31');

  const canViewCash = isOwner || hasPermission('canViewCash');
  const canRegisterPayments = isOwner || hasPermission('canRegisterPayments');
  const canChangePaymentDate = isOwner || hasPermission('canChangePaymentDate');
  const canRegisterLoans = isOwner || hasPermission('canRegisterLoans');
  const canModifyClients = isOwner || hasPermission('canModifyClients');
  const canDeleteClients = isOwner || hasPermission('canDeleteClients');

  const primaryOwnerId = useMemo(() => getOwnerAccount(db)?.id ?? null, [db]);
  const collectorPaymentFilter = useMemo<
    ((p: PaymentEntity) => boolean) | null
  >(() => {
    if (isOwner) return null;
    return (p: PaymentEntity) =>
      doesPaymentBelongToCollector(p, activeAccount, primaryOwnerId);
  }, [activeAccount, isOwner, primaryOwnerId]);

  const allowedRoutesSet = useMemo<Set<string> | null>(() => {
    if (isOwner) return null;
    const routes =
      activeAccount?.assignedRoutes && activeAccount.assignedRoutes.length > 0
        ? activeAccount.assignedRoutes
        : [session.routeCode];
    return new Set(routes.map((r) => r.trim().toUpperCase()).filter(Boolean));
  }, [activeAccount?.assignedRoutes, isOwner, session.routeCode]);

  const scopedClients = useMemo(
    () =>
      scopedClientIds
        ? db.clients.filter((c) => scopedClientIds.has(c.id))
        : db.clients,
    [db.clients, scopedClientIds]
  );

  const scopedLoans = useMemo(
    () =>
      scopedClientIds
        ? db.loans.filter((l) => scopedClientIds.has(l.clientId))
        : db.loans,
    [db.loans, scopedClientIds]
  );

  const scopedSales = useMemo(
    () =>
      scopedClientIds
        ? db.sales.filter((s) => scopedClientIds.has(s.clientId))
        : db.sales,
    [db.sales, scopedClientIds]
  );

  const scopedNotes = useMemo(
    () =>
      scopedClientIds
        ? db.clientNotes.filter((n) => scopedClientIds.has(n.clientId))
        : db.clientNotes,
    [db.clientNotes, scopedClientIds]
  );

  const scopedBases = useMemo(
    () =>
      allowedRoutesSet
        ? db.capitalBases.filter((b) =>
            allowedRoutesSet.has((b.routeCode || '').trim().toUpperCase())
          )
        : db.capitalBases,
    [allowedRoutesSet, db.capitalBases]
  );

  const scopedExpenses = useMemo(
    () =>
      allowedRoutesSet
        ? db.expenses.filter((e) =>
            allowedRoutesSet.has((e.routeCode || '').trim().toUpperCase())
          )
        : db.expenses,
    [allowedRoutesSet, db.expenses]
  );

  const confirmedPayments = useMemo(
    () =>
      db.payments.filter(
        (p) =>
          !p.isTemporary &&
          (!scopedClientIds || scopedClientIds.has(p.clientId)) &&
          (!collectorPaymentFilter || collectorPaymentFilter(p))
      ),
    [collectorPaymentFilter, db.payments, scopedClientIds]
  );
  const tempPayments = useMemo(
    () =>
      db.payments.filter(
        (p) =>
          p.isTemporary &&
          (!scopedClientIds || scopedClientIds.has(p.clientId)) &&
          (!collectorPaymentFilter || collectorPaymentFilter(p))
      ),
    [collectorPaymentFilter, db.payments, scopedClientIds]
  );

  const totalBases = roundCop(scopedBases.reduce((s, b) => s + b.amount, 0));
  const totalCollected = roundCop(
    confirmedPayments.reduce((s, p) => s + p.amount, 0)
  );
  const totalCashSales = roundCop(
    scopedSales
      .filter((s) => s.saleType === 'CONTADO')
      .reduce((sum, s) => sum + s.total, 0)
  );
  const totalExpenses = roundCop(scopedExpenses.reduce((s, e) => s + e.amount, 0));
  const totalLent = roundCop(scopedLoans.reduce((s, l) => s + l.capitalInitial, 0));
  const cashAvailable = roundCop(
    totalBases + totalCollected + totalCashSales - totalExpenses
  );

  if (!kind) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
      <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-neutral-100 pb-2">
          <h3 className="text-sm font-extrabold uppercase text-neutral-900">
            {kind === 'resumen' && 'Resumen General'}
            {kind === 'caja' && 'Caja y Flujo de Efectivo'}
            {kind === 'daily_query' && 'Consulta Diaria por Fecha'}
            {kind === 'temp_payments' && 'Pagos Temporales'}
            {kind === 'payment_reports' && 'Reporte Pagos Totales'}
            {kind === 'cancellations_by_day' && 'Cancelaciones x Día'}
            {kind === 'payment_methods_report' && 'Pagos por Medio de Pago'}
            {kind === 'collector_recaudo' && 'Recaudo Cobrador'}
            {kind === 'additional_charges' && 'Cobros Adicionales'}
            {kind === 'quick_payment_picker' && 'Abono Rápido a Cliente'}
            {kind === 'loans_overview' && 'Listado de Préstamos'}
            {kind === 'groups' && 'Cartera por Grupos'}
            {kind === 'users' && 'Mis Usuarios'}
            {kind === 'add_user' && 'Agregar Usuario y Permisos'}
            {kind === 'bases' && 'Bases de Capital'}
            {kind === 'expenses' && 'Mis Gastos'}
            {kind === 'raffles' && 'Administrar Rifas'}
            {kind === 'downloads' && 'Centro de Descargas'}
            {kind === 'recover' && 'Recuperar Cliente'}
            {kind === 'profits' && 'Ganancias Netas'}
            {kind === 'all_notes' && 'Todas las Notas'}
            {kind === 'hidden_clients' && 'Clientes Ocultos'}
            {kind === 'quick_shortcuts' && 'Atajos Rápidos'}
          </h3>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* RESUMEN / CAJA */}
        {(kind === 'resumen' || kind === 'caja') && (
          <div className="space-y-3 text-xs">
            {kind === 'caja' && !canViewCash ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <div className="font-extrabold">Acceso restringido a Caja</div>
                  <p className="mt-0.5 text-[11px]">
                    El titular no habilitó el permiso de ver caja en efectivo para tu perfil.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {canViewCash && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <BoxMetric
                        label="Dinero base inicial"
                        value={formatMoney(totalBases)}
                        color="text-[#1565C0]"
                      />
                      <BoxMetric
                        label="Dinero cobrado"
                        value={formatMoney(totalCollected)}
                        color="text-[#2E7D32]"
                      />
                      <BoxMetric
                        label="Ventas de contado"
                        value={formatMoney(totalCashSales)}
                        color="text-[#2E7D32]"
                      />
                      <BoxMetric
                        label="Gastos registrados"
                        value={formatMoney(totalExpenses)}
                        color="text-[#C62828]"
                      />
                    </div>
                    <div className="rounded-xl border border-neutral-200 bg-neutral-900 p-3 text-center text-white">
                      <div className="text-[10px] font-bold uppercase text-neutral-300">
                        Efectivo disponible en caja
                      </div>
                      <div className="mt-0.5 text-lg font-black tabular-nums text-emerald-300">
                        {formatMoney(cashAvailable)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-neutral-400">
                        Bases + abonos + contado − gastos
                      </div>
                    </div>
                  </>
                )}

                <div className="space-y-1.5 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
                  <div className="flex justify-between">
                    <span className="text-neutral-600">
                      Clientes activos{isOwner ? '' : ' en tu ruta'}:
                    </span>
                    <strong className="text-neutral-900">
                      {scopedClients.filter((c) => !c.isHidden).length}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-600">Total prestado en créditos:</span>
                    <strong className="text-neutral-900">
                      {formatMoney(totalLent)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-600">Abonos pendientes por aplicar:</span>
                    <strong className="text-[#EF6C00]">{tempPayments.length}</strong>
                  </div>
                  <div className="flex justify-between border-t border-neutral-200 pt-1.5">
                    <span className="font-bold text-neutral-800">
                      Saldo por cobrar en la calle:
                    </span>
                    <strong className="text-[#C62828]">
                      {formatMoney(
                        roundCop(scopedLoans.reduce((s, l) => s + loanTotalBalance(l), 0))
                      )}
                    </strong>
                  </div>
                </div>

                {/* Period Statistics (Día, Semana, Mes, Año) + Tabla */}
                <PeriodStatsSection
                  db={db}
                  allowedClientIds={scopedClientIds}
                  allowedRoutes={allowedRoutesSet}
                  paymentFilter={collectorPaymentFilter}
                  canViewCash={canViewCash}
                  onToast={showToast}
                  compactHeader
                  isSeasonal={activeSeason.isSeasonal}
                  seasonBadgeLabel={activeSeason.badgeLabel}
                />
              </>
            )}
          </div>
        )}

        {/* DAILY QUERY */}
        {kind === 'daily_query' && (
          <div className="space-y-3 text-xs">
            <input
              type="date"
              value={queryDate}
              onChange={(e) => setQueryDate(e.target.value)}
              className="h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold"
            />
            {(() => {
              const dayPays = confirmedPayments.filter(
                (p) => p.date === queryDate
              );
              const daySum = roundCop(dayPays.reduce((s, p) => s + p.amount, 0));
              return (
                <>
                  <div className="rounded-xl bg-green-50 p-3 text-center">
                    <div className="text-[11px] font-bold text-[#2E7D32]">
                      Recaudado el {queryDate}
                    </div>
                    <div className="text-xl font-black text-[#2E7D32]">
                      {formatMoney(daySum)}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {dayPays.map((p) => {
                      const c = scopedClients.find((x) => x.id === p.clientId);
                      return (
                        <div
                          key={p.id}
                          className="flex justify-between rounded-xl bg-neutral-50 p-2.5"
                        >
                          <span>
                            <strong>{c?.name || 'Cliente'}</strong> (
                            {p.paymentMethod})
                          </span>
                          <strong className="text-[#2E7D32]">
                            {formatMoney(p.amount)}
                          </strong>
                        </div>
                      );
                    })}
                    {dayPays.length === 0 && (
                      <p className="py-3 text-center text-neutral-400">
                        Sin cobros registrados en esta fecha.
                      </p>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {/* TEMP PAYMENTS */}
        {kind === 'temp_payments' && (
          <div className="space-y-3 text-xs">
            {!canRegisterPayments && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-950">
                No tienes permiso para aplicar, editar o eliminar pagos temporales.
              </div>
            )}
            {canRegisterPayments && tempPayments.length > 0 && (
              <button
                onClick={syncAllTemporaryPayments}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#2E7D32] font-extrabold text-white"
              >
                <CheckCircle2 className="h-4 w-4" />
                Sincronizar Todos ({tempPayments.length})
              </button>
            )}
            <div className="space-y-2">
              {tempPayments.map((p) => {
                const c = scopedClients.find((x) => x.id === p.clientId);
                const isEditing = editingTempId === p.id;
                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-amber-200 bg-amber-50 p-2.5"
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="font-bold text-neutral-800">
                          {c?.name || 'Cliente'}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={editTempAmount}
                            onChange={(e) => setEditTempAmount(e.target.value)}
                            placeholder="Monto COP"
                            className="h-9 rounded-lg border border-neutral-300 bg-white px-2 font-bold"
                          />
                          <input
                            type="date"
                            disabled={!canChangePaymentDate}
                            value={canChangePaymentDate ? editTempDate : p.date}
                            onChange={(e) => setEditTempDate(e.target.value)}
                            className="h-9 rounded-lg border border-neutral-300 bg-white px-2 disabled:bg-neutral-100"
                          />
                        </div>
                        <select
                          value={editTempMethod}
                          onChange={(e) => setEditTempMethod(e.target.value)}
                          className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2"
                        >
                          {[
                            'Efectivo',
                            'Nequi',
                            'Daviplata',
                            'Bancolombia',
                            'Transferencia',
                            'Dlocal',
                            'Bcp',
                            'Banco Azteca',
                            'Banreservas',
                            'Banco Atlas',
                            'Banco Familiar',
                            'UENO bank',
                            'IZIPAY',
                            'SUPERVISOR',
                            'Nu México',
                            'Yape/Plin',
                          ].map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={editTempNote}
                          onChange={(e) => setEditTempNote(e.target.value)}
                          placeholder="Nota"
                          className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setEditingTempId(null)}
                            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 font-bold text-neutral-700"
                          >
                            Cancelar
                          </button>
                          <button
                            onClick={() => {
                              const res = updateTemporaryPayment(p.id, {
                                amount: parseCopAmount(editTempAmount),
                                paymentMethod: editTempMethod,
                                date: canChangePaymentDate ? editTempDate : p.date,
                                note: editTempNote,
                              });
                              if (res.ok) setEditingTempId(null);
                            }}
                            className="rounded-lg bg-[#1565C0] px-2.5 py-1 font-bold text-white"
                          >
                            Guardar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between font-bold">
                          <span className="min-w-0 truncate">
                            {c?.name || 'Cliente'}
                          </span>
                          <span className="shrink-0 text-[#C62828]">
                            {formatMoney(p.amount)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-neutral-600">
                          {p.date} · {p.paymentMethod}
                          {p.note ? ` · ${p.note}` : ''}
                        </div>
                        {canRegisterPayments && (
                          <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setEditingTempId(p.id);
                                setEditTempAmount(String(p.amount));
                                setEditTempMethod(p.paymentMethod);
                                setEditTempDate(p.date);
                                setEditTempNote(p.note || '');
                              }}
                              className="flex items-center gap-1 rounded-lg bg-blue-100 px-2.5 py-1 font-bold text-[#1565C0]"
                            >
                              <Edit3 className="h-3 w-3" /> Editar
                            </button>
                            <button
                              onClick={() => deleteTemporaryPayment(p.id)}
                              className="rounded-lg bg-red-100 px-2.5 py-1 font-bold text-red-700"
                            >
                              Eliminar
                            </button>
                            <button
                              onClick={() => confirmTemporaryPayment(p.id)}
                              className="rounded-lg bg-[#2E7D32] px-2.5 py-1 font-bold text-white"
                            >
                              Aplicar
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
              {tempPayments.length === 0 && (
                <p className="py-4 text-center text-neutral-400">
                  No hay pagos temporales pendientes.
                </p>
              )}
            </div>
          </div>
        )}

        {/* PAYMENT REPORTS */}
        {kind === 'payment_reports' && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl bg-green-50 p-3 text-center font-extrabold text-[#2E7D32]">
              Total Histórico Recaudado: {formatMoney(totalCollected)} (
              {confirmedPayments.length} pagos)
            </div>
            <PeriodStatsSection
              db={db}
              allowedClientIds={scopedClientIds}
              allowedRoutes={allowedRoutesSet}
              paymentFilter={collectorPaymentFilter}
              canViewCash={canViewCash}
              onToast={showToast}
              compactHeader
              isSeasonal={activeSeason.isSeasonal}
              seasonBadgeLabel={activeSeason.badgeLabel}
            />
            {confirmedPayments.map((p) => {
              const c = scopedClients.find((x) => x.id === p.clientId);
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-neutral-200 p-2.5"
                >
                  <div>
                    <div className="font-bold">{c?.name || 'Cliente'}</div>
                    <div className="text-[11px] text-neutral-500">
                      {p.date} · {p.paymentMethod}
                    </div>
                  </div>
                  <div className="font-extrabold text-[#2E7D32]">
                    {formatMoney(p.amount)}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* CANCELLATIONS BY DAY */}
        {kind === 'cancellations_by_day' && (
          <div className="space-y-3 text-xs">
            <input
              type="date"
              value={queryDate}
              onChange={(e) => setQueryDate(e.target.value)}
              className="h-10 w-full rounded-xl border border-neutral-300 px-3 font-bold"
            />
            {(() => {
              const cancels = confirmedPayments.filter(
                (p) =>
                  p.date === queryDate &&
                  (p.paymentType === 'Cancelación Total' || roundCop(p.balanceAfter) <= 0)
              );
              return (
                <div className="space-y-2">
                  <div className="rounded-xl bg-green-50 p-3 text-center font-extrabold text-[#2E7D32]">
                    Cancelaciones ({queryDate}): {cancels.length} ·{' '}
                    {formatMoney(roundCop(cancels.reduce((s, p) => s + p.amount, 0)))}
                  </div>
                  {cancels.map((p) => {
                    const c = scopedClients.find((x) => x.id === p.clientId);
                    return (
                      <div
                        key={p.id}
                        className="flex justify-between rounded-xl border border-neutral-200 p-2.5"
                      >
                        <span>
                          <strong>{c?.name || 'Cliente'}</strong> · {p.paymentMethod}
                        </span>
                        <strong className="text-[#2E7D32]">
                          {formatMoney(p.amount)}
                        </strong>
                      </div>
                    );
                  })}
                  {cancels.length === 0 && (
                    <p className="py-3 text-center text-neutral-400">
                      Sin cancelaciones totales en esta fecha.
                    </p>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* PAYMENT METHODS REPORT */}
        {kind === 'payment_methods_report' && (
          <div className="space-y-2 text-xs">
            {Array.from(
              confirmedPayments.reduce((map, p) => {
                const cur = map.get(p.paymentMethod) || { count: 0, total: 0 };
                map.set(p.paymentMethod, {
                  count: cur.count + 1,
                  total: roundCop(cur.total + p.amount),
                });
                return map;
              }, new Map<string, { count: number; total: number }>())
            ).map(([method, stats]) => (
              <div
                key={method}
                className="flex items-center justify-between rounded-xl border border-neutral-200 p-3"
              >
                <div>
                  <div className="font-extrabold">{method}</div>
                  <div className="text-[11px] text-neutral-500">
                    {stats.count} pago(s)
                  </div>
                </div>
                <strong className="text-sm text-[#2E7D32]">
                  {formatMoney(stats.total)}
                </strong>
              </div>
            ))}
            {confirmedPayments.length === 0 && (
              <p className="py-4 text-center text-neutral-400">
                Aún no hay abonos confirmados registrados.
              </p>
            )}
          </div>
        )}

        {/* COLLECTOR RECAUDO */}
        {kind === 'collector_recaudo' && (
          <div className="space-y-2 text-xs">
            {(isOwner
              ? db.accounts
              : activeAccount
              ? [activeAccount]
              : []
            ).map((acc) => {
              const accRoutes =
                acc.assignedRoutes && acc.assignedRoutes.length > 0
                  ? acc.assignedRoutes
                  : [acc.routeCode];
              const collectorPays = db.payments.filter(
                (p) =>
                  !p.isTemporary &&
                  doesPaymentBelongToCollector(p, acc, primaryOwnerId)
              );
              const sum = roundCop(
                collectorPays.reduce((s, p) => s + p.amount, 0)
              );
              return (
                <div
                  key={acc.id}
                  className="flex items-center justify-between rounded-xl border border-neutral-200 p-3"
                >
                  <div>
                    <div className="flex items-center gap-1.5 font-extrabold">
                      <span>{acc.fullName}</span>
                      <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[9px] text-neutral-600">
                        {resolveAccountRole(acc)}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      {accRoutes.filter(Boolean).join(', ')} ·{' '}
                      {collectorPays.length} pagos propios
                    </div>
                  </div>
                  <strong className="text-sm text-[#1565C0]">
                    {formatMoney(sum)}
                  </strong>
                </div>
              );
            })}
            {!isOwner && !activeAccount && (
              <p className="py-4 text-center text-neutral-400">
                No se encontró el perfil activo del cobrador.
              </p>
            )}
          </div>
        )}

        {/* ADDITIONAL CHARGES */}
        {kind === 'additional_charges' && (
          <div className="space-y-2 text-xs">
            {scopedNotes
              .filter(
                (n) =>
                  n.content.toLowerCase().includes('adicional') ||
                  n.content.toLowerCase().includes('mora')
              )
              .map((n) => {
                const c = scopedClients.find((x) => x.id === n.clientId);
                return (
                  <div
                    key={n.id}
                    className="rounded-xl border border-orange-200 bg-orange-50 p-2.5"
                  >
                    <div className="flex justify-between font-bold">
                      <span>{c?.name || 'Cliente'}</span>
                      <span className="text-neutral-500">{n.date}</span>
                    </div>
                    <div className="mt-0.5 text-neutral-800">{n.content}</div>
                  </div>
                );
              })}
            {scopedLoans
              .filter((l) => l.moraRemaining > 0)
              .map((l) => {
                const c = scopedClients.find((x) => x.id === l.clientId);
                return (
                  <div
                    key={`m-${l.id}`}
                    className="flex justify-between rounded-xl border border-red-200 bg-red-50 p-2.5"
                  >
                    <span>
                      <strong>{c?.name}</strong> ({l.code}) · Mora pendiente
                    </span>
                    <strong className="text-[#C62828]">
                      {formatMoney(l.moraRemaining)}
                    </strong>
                  </div>
                );
              })}
            {scopedNotes.filter(
              (n) =>
                n.content.toLowerCase().includes('adicional') ||
                n.content.toLowerCase().includes('mora')
            ).length === 0 &&
              scopedLoans.filter((l) => l.moraRemaining > 0).length === 0 && (
                <p className="py-4 text-center text-neutral-400">
                  Sin cobros adicionales o moras pendientes.
                </p>
              )}
          </div>
        )}

        {/* QUICK PAYMENT PICKER */}
        {kind === 'quick_payment_picker' && (
          <div className="space-y-2 text-xs">
            {allClientsWithLoans
              .filter((c) => c.totalBalance > 0)
              .map((c) => (
                <button
                  key={c.client.id}
                  onClick={() => {
                    onClose();
                    onPayClient(c.client.id);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-neutral-200 p-3 text-left hover:bg-green-50"
                >
                  <div>
                    <div className="font-extrabold">{c.client.name}</div>
                    <div className="text-[11px] text-neutral-500">
                      Cuota: {formatMoney(c.primaryLoan?.installmentAmount ?? 0)}
                    </div>
                  </div>
                  <span className="font-extrabold text-[#C62828]">
                    {formatMoney(c.totalBalance)}
                  </span>
                </button>
              ))}
            {allClientsWithLoans.filter((c) => c.totalBalance > 0).length === 0 && (
              <p className="py-4 text-center text-neutral-400">
                No hay clientes con saldo pendiente para abonar.
              </p>
            )}
          </div>
        )}

        {/* LOANS OVERVIEW */}
        {kind === 'loans_overview' && (
          <div className="space-y-2 text-xs">
            {scopedLoans.map((l) => {
              const c = scopedClients.find((x) => x.id === l.clientId);
              return (
                <button
                  key={l.id}
                  onClick={() => {
                    onClose();
                    if (c) onSelectClient(c.id);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-neutral-200 p-2.5 text-left hover:bg-neutral-50"
                >
                  <div>
                    <div className="font-extrabold">
                      {l.code} · {c?.name}
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      {l.modality} · {l.paidInstallments}/{l.totalInstallments}{' '}
                      cuotas
                    </div>
                  </div>
                  <div className="font-extrabold text-[#C62828]">
                    {formatMoney(loanTotalBalance(l))}
                  </div>
                </button>
              );
            })}
            {scopedLoans.length === 0 && (
              <p className="py-4 text-center text-neutral-400">
                No hay préstamos registrados en tu ruta.
              </p>
            )}
          </div>
        )}

        {/* GROUPS */}
        {kind === 'groups' && (
          <div className="space-y-2 text-xs">
            {Array.from(new Set(scopedClients.map((c) => c.groupName))).map(
              (grp) => {
                const list = allClientsWithLoans.filter(
                  (c) => c.client.groupName === grp
                );
                const sum = roundCop(list.reduce((s, c) => s + c.totalBalance, 0));
                return (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => {
                      setSelectedGroup(grp);
                      setDrawerFilterMode('ALL');
                      showToast(`Filtrando grupo: ${grp}`);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-neutral-200 p-3 text-left hover:bg-red-50"
                  >
                    <div>
                      <div className="font-extrabold">{grp}</div>
                      <div className="text-[11px] text-neutral-500">
                        {list.length} clientes · Tocar para ver en ruta
                      </div>
                    </div>
                    <div className="font-extrabold text-[#C62828]">
                      {formatMoney(sum)}
                    </div>
                  </button>
                );
              }
            )}
            {scopedClients.length === 0 && (
              <p className="py-4 text-center text-neutral-400">
                No hay grupos registrados todavía.
              </p>
            )}
          </div>
        )}

        {/* USERS (OWNER ONLY) */}
        {kind === 'users' && (
          <div className="space-y-3 text-xs">
            {!isOwner ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <div className="font-extrabold">Solo el Titular administra cobradores</div>
                  <p className="mt-0.5 text-[11px]">
                    Por seguridad de la cartera, únicamente el dueño ({session.ownerPhone}) puede crear, suspender o asignar rutas y permisos a cobradores.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-950">
                  <strong>Cartera aislada del Titular ({session.ownerPhone}):</strong> los cobradores creados aquí solo ven las rutas y funciones que autorices.
                </div>
                <button
                  onClick={() => onSetKind('add_user')}
                  className="flex h-10 w-full items-center justify-center gap-1 rounded-xl bg-[#C62828] font-extrabold text-white"
                >
                  <Plus className="h-4 w-4" /> Agregar Cobrador Contratado
                </button>
                {db.accounts.map((acc) => {
                  const role = resolveAccountRole(acc);
                  const isAccOwner = role === 'TITULAR';
                  const active = acc.isActive !== false;
                  const routesText =
                    acc.assignedRoutes && acc.assignedRoutes.length > 0
                      ? acc.assignedRoutes.join(', ')
                      : acc.routeCode;
                  const isEditingThisPin = editingPinId === acc.id;

                  return (
                    <div
                      key={acc.id}
                      className={`rounded-xl border p-3 ${
                        active
                          ? 'border-neutral-200 bg-white'
                          : 'border-red-200 bg-red-50/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-extrabold text-neutral-900">
                              {acc.fullName}
                            </span>
                            <span
                              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[9px] font-extrabold ${
                                isAccOwner
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-blue-100 text-[#1565C0]'
                              }`}
                            >
                              {isAccOwner && <ShieldCheck className="h-2.5 w-2.5" />}
                              {role}
                            </span>
                            {!isAccOwner && (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold ${
                                  active
                                    ? 'bg-green-100 text-[#2E7D32]'
                                    : 'bg-red-100 text-[#C62828]'
                                }`}
                              >
                                {active ? 'Activo' : 'Suspendido'}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-neutral-500">
                            @{acc.username}
                            {acc.collectorPhone ? ` · Cel: ${acc.collectorPhone}` : ''} ·{' '}
                            {isAccOwner ? 'Todas las rutas' : `Ruta(s): ${routesText}`}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          {active && (
                            <button
                              onClick={() => switchUserAccount(acc)}
                              className="rounded-lg bg-blue-50 px-2.5 py-1 font-bold text-[#1565C0]"
                            >
                              Usar
                            </button>
                          )}
                          {!isAccOwner && (
                            <button
                              onClick={() => deleteAccount(acc.id)}
                              className="rounded-lg bg-red-50 px-2 py-1 text-red-600"
                              title="Eliminar cobrador"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {!isAccOwner && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateAccount({ ...acc, isActive: !active })
                            }
                            className={`rounded-lg px-2 py-1 text-[10px] font-extrabold ${
                              active
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {active ? 'Suspender acceso' : 'Reactivar acceso'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPinId(isEditingThisPin ? null : acc.id);
                              setEditingPinVal('');
                            }}
                            className="flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-1 text-[10px] font-bold text-neutral-700"
                          >
                            <KeyRound className="h-3 w-3" />
                            {isEditingThisPin ? 'Cancelar PIN' : 'Cambiar PIN'}
                          </button>
                        </div>
                      )}

                      {isEditingThisPin && (
                        <div className="mt-2 flex gap-1.5 rounded-lg bg-neutral-50 p-2">
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={5}
                            value={editingPinVal}
                            onChange={(e) =>
                              setEditingPinVal(normalizePinInput(e.target.value))
                            }
                            placeholder="Nuevo PIN (4-5 dígitos)"
                            className="h-8 flex-1 rounded-lg border border-neutral-300 bg-white px-2 text-xs font-bold tracking-widest"
                          />
                          <button
                            type="button"
                            disabled={savingPin}
                            onClick={async () => {
                              setSavingPin(true);
                              const res = await updateAccountPin(acc.id, editingPinVal);
                              setSavingPin(false);
                              if (res.ok) {
                                setEditingPinId(null);
                                setEditingPinVal('');
                              } else if (res.error) {
                                showToast(res.error);
                              }
                            }}
                            className="rounded-lg bg-[#C62828] px-3 text-[11px] font-extrabold text-white disabled:opacity-60"
                          >
                            Guardar
                          </button>
                        </div>
                      )}

                      {!isAccOwner && (
                        <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
                          {(
                            [
                              ['canRegisterPayments', 'Pagos'],
                              ['canChangePaymentDate', 'Fecha Pago'],
                              ['canRegisterLoans', 'Créditos'],
                              ['canDeleteLoans', 'Elim. Créd'],
                              ['canModifyClients', 'Modif. Cli'],
                              ['canViewCash', 'Ver Caja'],
                              ['canCreateClients', 'Crear Cli'],
                              ['canDeleteClients', 'Elim. Cli'],
                            ] as Array<[keyof AccountEntity, string]>
                          ).map(([field, label]) => {
                            const checked = Boolean(acc[field]);
                            return (
                              <button
                                key={String(field)}
                                onClick={() =>
                                  updateAccount({ ...acc, [field]: !checked })
                                }
                                className={`rounded px-2 py-0.5 font-bold ${
                                  checked
                                    ? 'bg-green-100 text-[#2E7D32]'
                                    : 'bg-neutral-100 text-neutral-400'
                                }`}
                              >
                                {checked ? '✓ ' : ''}
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}

        {/* ADD USER (OWNER ONLY) */}
        {kind === 'add_user' && (
          <div className="space-y-2.5 text-xs">
            {!isOwner ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                Solo el titular puede crear cobradores asignados.
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={uFullName}
                  onChange={(e) => setUFullName(e.target.value)}
                  placeholder="Nombre completo del cobrador"
                  className="h-10 w-full rounded-xl border border-neutral-300 px-3"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={uUser}
                    onChange={(e) => setUUser(e.target.value)}
                    placeholder="Usuario (ej: juan)"
                    className="h-10 rounded-xl border border-neutral-300 px-3"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={5}
                    value={uPin}
                    onChange={(e) => setUPin(normalizePinInput(e.target.value))}
                    placeholder="PIN (4-5 dígitos)"
                    className="h-10 rounded-xl border border-neutral-300 px-3 font-bold tracking-widest"
                  />
                </div>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={12}
                  value={uPhone}
                  onChange={(e) => setUPhone(e.target.value)}
                  placeholder="Celular del cobrador (10 dígitos, opcional)"
                  className="h-10 w-full rounded-xl border border-neutral-300 px-3"
                />
                <input
                  type="text"
                  value={uRoute}
                  onChange={(e) => setURoute(e.target.value)}
                  placeholder="Ruta(s) asignada(s) (ej: RUTA-01 o RUTA-01, RUTA-02)"
                  className="h-10 w-full rounded-xl border border-neutral-300 px-3 uppercase"
                />
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-50 p-2.5">
                  {(
                    [
                      ['canRegisterPayments', 'Registra Pagos'],
                      ['canChangePaymentDate', 'Cambiar Fecha Pagos'],
                      ['canRegisterLoans', 'Registra Creditos'],
                      ['canDeleteLoans', 'Elimina Creditos'],
                      ['canModifyClients', 'Modifica Clientes'],
                      ['canViewCash', 'Ver Caja Efectivo'],
                      ['canCreateClients', 'Crea Clientes Nuevos'],
                      ['canDeleteClients', 'Elimina Cliente'],
                    ] as Array<[keyof typeof perms, string]>
                  ).map(([k, label]) => (
                    <label
                      key={k}
                      className="flex cursor-pointer items-center gap-1.5 font-semibold"
                    >
                      <input
                        type="checkbox"
                        checked={perms[k]}
                        onChange={(e) =>
                          setPerms((prev) => ({ ...prev, [k]: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 accent-[#C62828]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                <button
                  disabled={creatingUser}
                  onClick={async () => {
                    const cleanUser = sanitizePlainText(uUser, 40).replace(/^@/, '');
                    const cleanFullName = sanitizePlainText(uFullName || cleanUser, 60);
                    const cleanPhone = cleanColombianPhone(uPhone);
                    if (uPhone.trim() && !isValidColombianMobile(cleanPhone)) {
                      showToast('El celular del cobrador debe tener 10 dígitos válidos.');
                      return;
                    }
                    if (!isValidPin(uPin)) {
                      showToast('El PIN del cobrador debe ser numérico de 4 o 5 dígitos.');
                      return;
                    }
                    const parsedRoutes = uRoute
                      .split(',')
                      .map((r) => sanitizePlainText(r, 24).toUpperCase())
                      .filter(Boolean);
                    const primaryRoute = parsedRoutes[0] || 'RUTA-01';

                    setCreatingUser(true);
                    const res = await createAccount({
                      username: cleanUser,
                      pin: uPin,
                      collectorPhone: cleanPhone || undefined,
                      role: 'COBRADOR',
                      isActive: true,
                      fullName: cleanFullName,
                      routeCode: primaryRoute,
                      assignedRoutes: parsedRoutes.length > 0 ? parsedRoutes : [primaryRoute],
                      ...perms,
                    });
                    setCreatingUser(false);
                    if (res.ok) {
                      setUFullName('');
                      setUUser('');
                      setUPhone('');
                      setUPin('');
                      onSetKind('users');
                    } else if (res.error) {
                      showToast(res.error);
                    }
                  }}
                  className="h-11 w-full rounded-xl bg-[#C62828] font-extrabold text-white disabled:opacity-60"
                >
                  {creatingUser ? 'Guardando...' : 'Guardar Cobrador Asignado'}
                </button>
              </>
            )}
          </div>
        )}

        {/* BASES */}
        {kind === 'bases' && (
          <div className="space-y-3 text-xs">
            {!canViewCash ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                No tienes permiso para ver o gestionar bases de efectivo.
              </div>
            ) : (
              <>
                <div className="space-y-2 rounded-xl bg-neutral-50 p-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={baseAmount}
                    onChange={(e) => setBaseAmount(e.target.value)}
                    placeholder="Monto Base (ej: 500.000)"
                    className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5 font-bold"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={baseDesc}
                      onChange={(e) => setBaseDesc(e.target.value)}
                      placeholder="Descripción"
                      className="h-9 rounded-lg border border-neutral-300 bg-white px-2.5"
                    />
                    <input
                      type="date"
                      value={baseDate}
                      onChange={(e) => setBaseDate(e.target.value)}
                      className="h-9 rounded-lg border border-neutral-300 bg-white px-2.5"
                    />
                  </div>
                  <button
                    onClick={() => {
                      const amount = parseCopAmount(baseAmount);
                      if (amount <= 0) {
                        showToast('Ingresa un monto de base válido mayor a cero');
                        return;
                      }
                      addCapitalBase(
                        amount,
                        sanitizePlainText(baseDesc, 100),
                        baseDate
                      );
                      setBaseAmount('');
                      setBaseDesc('');
                    }}
                    className="h-9 w-full rounded-lg bg-[#1565C0] font-extrabold text-white"
                  >
                    + Registrar Nueva Base
                  </button>
                </div>
                {scopedBases.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-xl border border-neutral-200 p-2.5"
                  >
                    <div>
                      <div className="font-bold">{b.description}</div>
                      <div className="text-[11px] text-neutral-500">
                        {b.date} · {b.routeCode}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <strong className="text-[#1565C0]">
                        {formatMoney(b.amount)}
                      </strong>
                      {isOwner && (
                        <button
                          onClick={() => deleteCapitalBase(b.id)}
                          className="text-red-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* EXPENSES */}
        {kind === 'expenses' && (
          <div className="space-y-3 text-xs">
            {!canViewCash ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                No tienes permiso para ver o registrar gastos operativos.
              </div>
            ) : (
              <>
            <div className="space-y-2 rounded-xl bg-neutral-50 p-3">
              <input
                type="text"
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                placeholder="Descripción del gasto"
                className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="Valor COP (ej: 25.000)"
                  className="h-9 rounded-lg border border-neutral-300 bg-white px-2.5 font-bold"
                />
                <select
                  value={expCat}
                  onChange={(e) => setExpCat(e.target.value)}
                  className="h-9 rounded-lg border border-neutral-300 bg-white px-2 font-bold"
                >
                  <option value="Combustible">Combustible</option>
                  <option value="Alimentación">Alimentación</option>
                  <option value="Mantenimiento">Mantenimiento</option>
                  <option value="Operativo">Operativo</option>
                </select>
              </div>
              <label className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-400 bg-white font-bold text-neutral-700">
                <Camera className="h-4 w-4" />
                {expPhoto ? 'Comprobante adjuntado ✓' : 'Adjuntar Foto Comprobante'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setExpPhoto(await fileToDataUrl(f));
                  }}
                />
              </label>
              <button
                onClick={() => {
                  const cleanDesc = sanitizePlainText(expDesc, 120);
                  const amount = parseCopAmount(expAmount);
                  if (!cleanDesc || amount <= 0) {
                    showToast('Ingresa descripción y valor mayor a cero');
                    return;
                  }
                  addExpense(
                    cleanDesc,
                    amount,
                    expCat,
                    expPhoto
                  );
                  setExpDesc('');
                  setExpAmount('');
                  setExpPhoto('');
                }}
                className="h-9 w-full rounded-lg bg-[#C62828] font-extrabold text-white"
              >
                Registrar Gasto
              </button>
            </div>
            {scopedExpenses.map((e) => (
              <div
                key={e.id}
                className="flex items-center justify-between rounded-xl border border-neutral-200 p-2.5"
              >
                <div className="flex items-center gap-2">
                  {e.photoUri && (
                    <img
                      src={e.photoUri}
                      alt={e.description}
                      className="h-9 w-9 rounded object-cover"
                    />
                  )}
                  <div>
                    <div className="font-bold">{e.description}</div>
                    <div className="text-[11px] text-neutral-500">
                      {e.date} · {e.category}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <strong className="text-[#C62828]">
                    {formatMoney(e.amount)}
                  </strong>
                  {isOwner && (
                    <button
                      onClick={() => deleteExpense(e.id)}
                      className="text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
              </>
            )}
          </div>
        )}

        {/* RAFFLES */}
        {kind === 'raffles' && (
          <div className="space-y-3 text-xs">
            {isOwner && (
              <div className="space-y-2 rounded-xl bg-purple-50 p-3">
                <input
                  type="text"
                  value={rafTitle}
                  onChange={(e) => setRafTitle(e.target.value)}
                  placeholder="Título de la rifa"
                  className="h-9 w-full rounded-lg border border-purple-200 bg-white px-2.5"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={rafPrice}
                    onChange={(e) => setRafPrice(e.target.value)}
                    placeholder="Valor Boleta (ej: 10.000)"
                    className="h-9 rounded-lg border border-purple-200 bg-white px-2.5"
                  />
                  <input
                    type="number"
                    value={rafTotal}
                    onChange={(e) => setRafTotal(e.target.value)}
                    placeholder="Total Boletas"
                    className="h-9 rounded-lg border border-purple-200 bg-white px-2.5"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={rafPrize}
                    onChange={(e) => setRafPrize(e.target.value)}
                    placeholder="Premio"
                    className="h-9 rounded-lg border border-purple-200 bg-white px-2.5"
                  />
                  <input
                    type="date"
                    value={rafDate}
                    onChange={(e) => setRafDate(e.target.value)}
                    className="h-9 rounded-lg border border-purple-200 bg-white px-2.5"
                  />
                </div>
                <button
                  onClick={() => {
                    const cleanTitle = sanitizePlainText(rafTitle, 80);
                    if (!cleanTitle) {
                      showToast('Ingresa un título para la rifa');
                      return;
                    }
                    addRaffle({
                      title: cleanTitle,
                      ticketPrice: Math.max(1000, parseCopAmount(rafPrice) || 10000),
                      totalTickets: Math.max(1, parseInt(rafTotal, 10) || 100),
                      prize: sanitizePlainText(rafPrize, 80) || 'Premio especial',
                      drawDate: rafDate,
                    });
                    setRafTitle('');
                    setRafPrize('');
                  }}
                  className="h-9 w-full rounded-lg bg-purple-700 font-extrabold text-white"
                >
                  + Crear Nueva Rifa
                </button>
              </div>
            )}
            {db.raffles.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-neutral-200 p-3"
              >
                <div className="flex items-center justify-between font-extrabold">
                  <span className="flex items-center gap-1.5">
                    <Ticket className="h-4 w-4 text-purple-600" /> {r.title}
                  </span>
                  {isOwner && (
                    <button
                      onClick={() => deleteRaffle(r.id)}
                      className="text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="mt-1 text-neutral-600">
                  Premio: {r.prize} · Boleta: {formatMoney(r.ticketPrice)} ·
                  Sorteo: {r.drawDate}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="font-bold text-purple-700">
                    Vendidas: {r.soldTickets}/{r.totalTickets}
                  </span>
                  {(isOwner || canRegisterLoans) && (
                    <button
                      onClick={() => sellRaffleTicket(r.id)}
                      className="rounded-lg bg-[#2E7D32] px-3 py-1 font-bold text-white"
                    >
                      Vender Boleta
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* DOWNLOADS */}
        {kind === 'downloads' && (
          <div className="space-y-2.5 text-xs">
            {isOwner ? (
              <button
                onClick={() => {
                  const safeCell = (v: unknown) => {
                    const raw = String(v ?? '');
                    const neutralized = /^[=+\-@\t\r]/.test(raw)
                      ? `'${raw}`
                      : raw;
                    return `"${neutralized.replace(/"/g, '""')}"`;
                  };
                  const csv = [
                    'Posicion,Nombre,Identificacion,Telefono,Grupo,Ruta,Saldo',
                    ...allClientsWithLoans.map((c) => {
                      return `${c.client.position},${safeCell(c.client.name)},${safeCell(c.client.identification)},${safeCell(c.client.phone)},${safeCell(c.client.groupName)},${safeCell(c.client.routeCode)},${roundCop(c.totalBalance)}`;
                    }),
                  ].join('\n');
                  downloadTextFile('cartera_rutacobro.csv', csv, 'text/csv');
                  showToast('CSV de Cartera descargado');
                }}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1565C0] font-extrabold text-white"
              >
                <Download className="h-4 w-4" /> Exportar Cartera CSV
              </button>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                La exportación masiva de cartera CSV está reservada al titular.
              </div>
            )}
            <button
              onClick={async () => {
                const contract = `CONTRATO DE CRÉDITO / PAGARÉ\n\nNombre Deudor: _________________________\nDocumento: ____________________________\nDirección: ____________________________\nValor Capital: $_______________________\nCuotas y Modalidad: ___________________\n\nFirma Deudor: _________________________\nHuella / Fecha: _______________________`;
                await shareOrCopyText('Contrato en Blanco', contract);
                downloadTextFile('contrato_blanco.txt', contract);
                showToast('Contrato en blanco descargado');
              }}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-neutral-900 font-extrabold text-white"
            >
              <Download className="h-4 w-4" /> Descargar Contrato en Blanco
            </button>
          </div>
        )}

        {/* RECOVER */}
        {kind === 'recover' && (
          <div className="space-y-2 text-xs">
            {!canModifyClients ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-950">
                No tienes permiso para recuperar o modificar clientes.
              </div>
            ) : (
              <>
                {allClientsWithLoans
                  .filter((c) => c.totalOverdueCount > 0 || c.client.isHidden)
                  .map((c) => (
                    <div
                      key={c.client.id}
                      className="flex items-center justify-between rounded-xl border border-neutral-200 p-2.5"
                    >
                      <div>
                        <div className="font-bold">{c.client.name}</div>
                        <div className="text-[11px] text-[#C62828]">
                          Vencidas: {c.totalOverdueCount} ·{' '}
                          {formatMoney(c.totalBalance)}
                        </div>
                      </div>
                      <button
                        onClick={() => recoverClient(c.client.id)}
                        className="flex items-center gap-1 rounded-lg bg-[#2E7D32] px-2.5 py-1.5 font-bold text-white"
                      >
                        <UserCheck className="h-3.5 w-3.5" /> Recuperar
                      </button>
                    </div>
                  ))}
                {allClientsWithLoans.filter((c) => c.totalOverdueCount > 0 || c.client.isHidden).length === 0 && (
                  <p className="py-4 text-center text-neutral-400">
                    No hay clientes atrasados u ocultos para recuperar.
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* PROFITS */}
        {kind === 'profits' && (
          <div className="space-y-3 text-xs">
            {!canViewCash ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                No tienes permiso para consultar utilidades netas.
              </div>
            ) : (
              <>
                {(() => {
                  const interestCollected = roundCop(
                    confirmedPayments.reduce(
                      (s, p) => s + p.appliedInterest + p.appliedMora,
                      0
                    )
                  );
                  const salesTotal = roundCop(
                    scopedSales.reduce((s, x) => s + x.total, 0)
                  );
                  const netProfit = roundCop(
                    interestCollected + salesTotal - totalExpenses
                  );
                  return (
                    <div className="space-y-2 rounded-xl bg-neutral-50 p-3">
                      <div className="flex justify-between">
                        <span>Interés + Mora Cobrada:</span>
                        <strong className="text-[#2E7D32]">
                          {formatMoney(interestCollected)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Total Ventas Artículos:</span>
                        <strong className="text-[#1565C0]">
                          {formatMoney(salesTotal)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Gastos Operativos:</span>
                        <strong className="text-[#C62828]">
                          -{formatMoney(totalExpenses)}
                        </strong>
                      </div>
                      <div className="flex justify-between border-t border-neutral-200 pt-2 text-sm font-black">
                        <span>Utilidad Neta:</span>
                        <span className="text-[#2E7D32]">
                          {formatMoney(netProfit)}
                        </span>
                      </div>
                    </div>
                  );
                })()}
                <PeriodStatsSection
                  db={db}
                  allowedClientIds={scopedClientIds}
                  allowedRoutes={allowedRoutesSet}
                  paymentFilter={collectorPaymentFilter}
                  canViewCash={canViewCash}
                  onToast={showToast}
                  compactHeader
                  isSeasonal={activeSeason.isSeasonal}
                  seasonBadgeLabel={activeSeason.badgeLabel}
                />
              </>
            )}
          </div>
        )}

        {/* ALL NOTES */}
        {kind === 'all_notes' && (
          <div className="space-y-2 text-xs">
            {scopedNotes.map((n) => {
              const c = scopedClients.find((x) => x.id === n.clientId);
              return (
                <div
                  key={n.id}
                  className="rounded-xl border border-neutral-200 p-2.5"
                >
                  <div className="flex justify-between font-bold">
                    <span>{c?.name || 'Cliente'}</span>
                    <span className="text-neutral-400">{n.date}</span>
                  </div>
                  <div className="mt-1 text-neutral-700">{n.content}</div>
                </div>
              );
            })}
            {scopedNotes.length === 0 && (
              <p className="py-4 text-center text-neutral-400">
                No hay notas registradas todavía.
              </p>
            )}
          </div>
        )}

        {/* HIDDEN CLIENTS */}
        {kind === 'hidden_clients' && (
          <div className="space-y-2 text-xs">
            {scopedClients
              .filter((c) => c.isHidden)
              .map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl border border-neutral-200 p-2.5"
                >
                  <span className="font-bold">{c.name}</span>
                  <div className="flex items-center gap-1.5">
                    {canModifyClients && (
                      <button
                        onClick={() => setClientHidden(c.id, false)}
                        className="rounded-lg bg-[#2E7D32] px-3 py-1 font-bold text-white"
                      >
                        Restaurar
                      </button>
                    )}
                    {canDeleteClients && (
                      <button
                        onClick={() => deleteClient(c.id)}
                        className="rounded-lg bg-red-100 px-2.5 py-1 font-bold text-red-700"
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
              ))}
            {scopedClients.filter((c) => c.isHidden).length === 0 && (
              <p className="py-4 text-center text-neutral-400">
                No hay clientes ocultos.
              </p>
            )}
          </div>
        )}

        {/* QUICK SHORTCUTS */}
        {kind === 'quick_shortcuts' && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            {canViewCash && (
              <button
                onClick={() => onSetKind('caja')}
                className="rounded-xl bg-green-50 p-3 font-extrabold text-[#2E7D32]"
              >
                Caja Efectivo
              </button>
            )}
            <button
              onClick={() => onSetKind('daily_query')}
              className="rounded-xl bg-blue-50 p-3 font-extrabold text-[#1565C0]"
            >
              Consulta x Fecha
            </button>
            {canViewCash && (
              <button
                onClick={() => onSetKind('expenses')}
                className="rounded-xl bg-red-50 p-3 font-extrabold text-[#C62828]"
              >
                Registrar Gasto
              </button>
            )}
            {canRegisterPayments && (
              <button
                onClick={() => onSetKind('temp_payments')}
                className="rounded-xl bg-amber-50 p-3 font-extrabold text-amber-800"
              >
                Pagos Temporales ({tempPayments.length})
              </button>
            )}
          </div>
        )}

        <div className="mt-4 border-t border-neutral-100 pt-2 text-center text-[10px] font-semibold text-neutral-400">
          {STUDIO_AUTHORSHIP_SIGNATURE}
        </div>
      </div>
    </div>
  );
};

const BoxMetric: React.FC<{
  label: string;
  value: string;
  color: string;
}> = ({ label, value, color }) => (
  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-2.5 text-center">
    <div className="text-[10px] font-bold text-neutral-500">{label}</div>
    <div className={`mt-0.5 text-sm font-black ${color}`}>{value}</div>
  </div>
);

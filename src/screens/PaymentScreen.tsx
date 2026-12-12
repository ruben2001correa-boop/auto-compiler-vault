import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  History,
  Trash2,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import {
  formatMoney,
  loanTotalBalance,
  parseCopAmount,
  roundCop,
  todayString,
} from '../utils/formatters';
import {
  openWompiCheckout,
  resolveWompiPublicKey,
} from '../utils/wompi';
import { puedeOperarRutaCobro } from '../components/SubscriptionComponents';

interface Props {
  clientId: number;
  initialLoanId?: number | null;
  onBack: () => void;
}

const COLOMBIA_QUICK_METHODS = [
  'Efectivo',
  'Nequi',
  'Daviplata',
  'Bancolombia',
];

const METHODS = [
  'Efectivo',
  'Nequi',
  'Daviplata',
  'Bancolombia',
  'Wompi',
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
];

const PAYMENT_TYPES = [
  'Abono Normal',
  'Cancelación Total',
  'Solo Interés',
  'Solo Capital',
];

const CRITERIA_OPTIONS = [
  'Mora >Interes >Capital',
  'Interes >Capital',
  'Pagar Capital',
  'Pagar Intereses',
  'Pagar Mora',
];

export const PaymentScreen: React.FC<Props> = ({
  clientId,
  initialLoanId,
  onBack,
}) => {
  const {
    db,
    allClientsWithLoans,
    registerPayment,
    confirmTemporaryPayment,
    updateTemporaryPayment,
    deleteTemporaryPayment,
    showToast,
  } = usePortfolio();

  const item = useMemo(
    () => allClientsWithLoans.find((c) => c.client.id === clientId),
    [allClientsWithLoans, clientId]
  );

  const loans = item?.loans || [];
  const [selectedLoanId, setSelectedLoanId] = useState<number>(
    initialLoanId || loans[0]?.id || 0
  );
  const selectedLoan =
    loans.find((l) => l.id === selectedLoanId) || loans[0] || null;

  const [amount, setAmount] = useState(
    selectedLoan ? String(roundCop(selectedLoan.installmentAmount)) : ''
  );
  const [paymentMethod, setPaymentMethod] = useState('Efectivo');
  const [paymentType, setPaymentType] = useState('Abono Normal');
  const [criteria, setCriteria] = useState('Mora >Interes >Capital');
  const [includeArrears, setIncludeArrears] = useState(false);
  const [date, setDate] = useState(todayString());
  const [note, setNote] = useState('');

  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showTempModal, setShowTempModal] = useState(false);
  const [editingTempId, setEditingTempId] = useState<number | null>(null);
  const [editTempAmount, setEditTempAmount] = useState('');
  const [editTempMethod, setEditTempMethod] = useState('Efectivo');
  const [editTempDate, setEditTempDate] = useState(todayString());
  const [editTempNote, setEditTempNote] = useState('');

  const [wompiLoading, setWompiLoading] = useState(false);

  const loanHistory = useMemo(
    () =>
      db.payments.filter(
        (p) => !p.isTemporary && p.loanId === (selectedLoan?.id ?? -1)
      ),
    [db.payments, selectedLoan]
  );

  const tempPayments = useMemo(
    () => db.payments.filter((p) => p.isTemporary && p.clientId === clientId),
    [db.payments, clientId]
  );

  if (!item || !selectedLoan) {
    return (
      <div className="p-6 text-center">
        <p className="text-sm font-bold text-neutral-600">
          El cliente no tiene préstamos activos para cobrar.
        </p>
        <button
          onClick={onBack}
          className="mt-3 rounded-xl bg-[#C62828] px-4 py-2 text-xs font-bold text-white"
        >
          Volver
        </button>
      </div>
    );
  }

  const totalBalance = loanTotalBalance(selectedLoan);

  const submitPayment = (isTemporary: boolean) => {
    if (!puedeOperarRutaCobro()) return;
    const val = parseCopAmount(amount);
    const res = registerPayment({
      clientId,
      loanId: selectedLoan.id,
      amount: val,
      paymentMethod,
      paymentType,
      criteria,
      includeArrears,
      date,
      note,
      isTemporary,
    });
    if (res.ok) {
      onBack();
    }
  };

  const launchWompiCheckout = async () => {
    if (!puedeOperarRutaCobro()) return;
    const val = parseCopAmount(amount);
    if (val < 1500) {
      showToast('El monto mínimo para pagar con Wompi es $1.500 COP.');
      return;
    }

    const activePublicKey = resolveWompiPublicKey();
    if (!activePublicKey) {
      showToast(
        'Pasarela Wompi aún sin llave pública interna configurada en la app.'
      );
      return;
    }

    setWompiLoading(true);
    const result = await openWompiCheckout({
      publicKey: activePublicKey,
      amountCop: val,
      client: item.client,
      loanId: selectedLoan.id,
    });
    setWompiLoading(false);

    if (!result.ok) {
      showToast(result.error);
      return;
    }

    const tx = result.transaction;
    const methodLabel = tx.paymentMethodType
      ? `Wompi (${tx.paymentMethodType})`
      : 'Wompi';
    const txNote = [
      note.trim(),
      `Wompi ID: ${tx.id}`,
      `Ref: ${tx.reference}`,
      `Estado: ${tx.status}`,
    ]
      .filter(Boolean)
      .join(' · ');

    if (tx.status === 'APPROVED') {
      const reg = registerPayment({
        clientId,
        loanId: selectedLoan.id,
        amount: val,
        paymentMethod: methodLabel,
        paymentType,
        criteria,
        includeArrears,
        date,
        note: txNote,
        isTemporary: false,
      });
      if (reg.ok) {
        showToast(`Pago Wompi aprobado (${formatMoney(val)})`);
        onBack();
      }
      return;
    }

    if (tx.status === 'PENDING') {
      const reg = registerPayment({
        clientId,
        loanId: selectedLoan.id,
        amount: val,
        paymentMethod: methodLabel,
        paymentType,
        criteria,
        includeArrears,
        date,
        note: txNote,
        isTemporary: true,
      });
      if (reg.ok) {
        showToast(
          'Pago Wompi en estado PENDIENTE: guardado temporalmente para confirmar.'
        );
        onBack();
      }
      return;
    }

    showToast(
      `Transacción Wompi ${tx.status || 'no aprobada'}${
        tx.statusMessage ? `: ${tx.statusMessage}` : ''
      }`
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100 pb-8">
      <header className="sticky top-0 z-20 flex items-center gap-2 bg-[#C62828] px-3 py-3 text-white shadow">
        <button
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-base font-extrabold">Registrar Abono</h1>
          <p className="text-[11px] text-red-100">{item.client.name}</p>
        </div>
      </header>

      <div className="space-y-3 p-3">
        {/* Loan selector + Summary */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 shadow-sm">
          {loans.length > 1 && (
            <div className="mb-2.5">
              <label className="text-[11px] font-bold text-neutral-600">
                Seleccionar Préstamo
              </label>
              <select
                value={selectedLoan.id}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setSelectedLoanId(id);
                  const found = loans.find((l) => l.id === id);
                  if (found) setAmount(String(found.installmentAmount));
                }}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs font-bold"
              >
                {loans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} · Saldo {formatMoney(loanTotalBalance(l))} (Cuota{' '}
                    {formatMoney(l.installmentAmount)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-neutral-500">
                Crédito {selectedLoan.code} ({selectedLoan.modality})
              </div>
              <div className="text-lg font-black text-[#C62828]">
                Saldo: {formatMoney(totalBalance)}
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="font-bold text-neutral-700">
                Cuota: {formatMoney(selectedLoan.installmentAmount)}
              </div>
              <div className="text-neutral-500">
                Mora: {formatMoney(selectedLoan.moraRemaining)}
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={() =>
                setAmount(String(roundCop(selectedLoan.installmentAmount)))
              }
              className="flex-1 rounded-xl bg-green-50 py-2 text-xs font-extrabold text-[#2E7D32]"
            >
              Llenar Cuota ({formatMoney(selectedLoan.installmentAmount)})
            </button>
            <button
              type="button"
              onClick={() => setAmount(String(roundCop(totalBalance)))}
              className="flex-1 rounded-xl bg-blue-50 py-2 text-xs font-extrabold text-[#1565C0]"
            >
              Llenar Saldo ({formatMoney(totalBalance)})
            </button>
          </div>
        </div>

        {/* Form Fields */}
        <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-neutral-700">
                Valor a Pagar (COP $)
              </label>
              <span className="text-[11px] font-extrabold text-[#2E7D32]">
                {formatMoney(parseCopAmount(amount))}
              </span>
            </div>
            <input
              type="text"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Ej: 12.000"
              className="mt-1 h-12 w-full rounded-xl border border-neutral-300 px-3 text-lg font-black text-[#2E7D32] outline-none focus:border-[#C62828]"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-neutral-700">
              Medios Rápidos Colombia
            </label>
            <div className="mt-1 grid grid-cols-4 gap-1.5">
              {COLOMBIA_QUICK_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`h-8 rounded-lg border text-[11px] font-extrabold ${
                    paymentMethod === m
                      ? 'border-[#C62828] bg-red-50 text-[#C62828]'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-700'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-bold text-neutral-700">
                Forma de Pago
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 bg-white px-2 text-xs font-bold"
              >
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold text-neutral-700">
                Tipo de Pago
              </label>
              <select
                value={paymentType}
                onChange={(e) => setPaymentType(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 bg-white px-2 text-xs font-bold"
              >
                {PAYMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-neutral-700">
              Criterio de Aplicación
            </label>
            <select
              value={criteria}
              onChange={(e) => setCriteria(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-bold"
            >
              {CRITERIA_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-neutral-50 px-3 py-2 text-xs font-extrabold text-neutral-800">
            <input
              type="checkbox"
              checked={includeArrears}
              onChange={(e) => setIncludeArrears(e.target.checked)}
              className="h-4 w-4 accent-[#C62828]"
            />
            INCLUIR ATRASOS
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-bold text-neutral-700">
                Fecha
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-2.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-neutral-700">
                Nota
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Observación..."
                className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-2.5 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <button
          onClick={() => submitPayment(false)}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#2E7D32] text-sm font-extrabold text-white shadow-md hover:bg-green-800"
        >
          <CheckCircle2 className="h-5 w-5" />
          Registrar Pago
        </button>

        <button
          type="button"
          disabled={wompiLoading}
          onClick={() => void launchWompiCheckout()}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1A1363] px-3 text-xs font-extrabold text-white shadow-sm hover:bg-[#120d4a] disabled:opacity-60"
        >
          <CreditCard className="h-4 w-4" />
          {wompiLoading
            ? 'Abriendo Wompi...'
            : 'Cobrar en línea con Wompi (Nequi / PSE / Tarjeta)'}
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => setShowHistoryModal(true)}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-extrabold text-[#1565C0]"
          >
            <History className="h-4 w-4" />
            Historial Pagos Crédito
          </button>
          <button
            onClick={() => submitPayment(true)}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#EF6C00] text-xs font-extrabold text-white"
          >
            <Clock className="h-4 w-4" />
            Guardar Pago Temporalmente
          </button>
        </div>

        <button
          onClick={() => setShowTempModal(true)}
          className="flex h-10 w-full items-center justify-center rounded-xl border border-amber-300 bg-amber-50 text-xs font-extrabold text-amber-900"
        >
          Revisar Guardados Temporariamente ({tempPayments.length})
        </button>
      </div>

      {/* Historial Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[80vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
            <h3 className="text-sm font-extrabold text-neutral-900">
              Historial Pagos · {selectedLoan.code}
            </h3>
            <div className="mt-3 space-y-2">
              {loanHistory.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-neutral-200 bg-neutral-50 p-2.5 text-xs"
                >
                  <div className="flex justify-between font-bold">
                    <span>{p.date}</span>
                    <span className="text-[#2E7D32]">
                      {formatMoney(p.amount)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-neutral-500">
                    {p.paymentMethod} · Saldo restante:{' '}
                    {formatMoney(p.balanceAfter)}
                  </div>
                </div>
              ))}
              {loanHistory.length === 0 && (
                <p className="py-4 text-center text-xs text-neutral-500">
                  No hay pagos confirmados en este crédito.
                </p>
              )}
            </div>
            <button
              onClick={() => setShowHistoryModal(false)}
              className="mt-4 h-10 w-full rounded-xl bg-neutral-900 text-xs font-bold text-white"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Temp Payments Modal */}
      {showTempModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[80vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
            <h3 className="text-sm font-extrabold text-neutral-900">
              Pagos Guardados Temporalmente
            </h3>
            <div className="mt-3 space-y-2">
              {tempPayments.map((p) => {
                const isEditing = editingTempId === p.id;
                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs"
                  >
                    {isEditing ? (
                      <div className="space-y-2">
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
                            value={editTempDate}
                            onChange={(e) => setEditTempDate(e.target.value)}
                            className="h-9 rounded-lg border border-neutral-300 bg-white px-2"
                          />
                        </div>
                        <select
                          value={editTempMethod}
                          onChange={(e) => setEditTempMethod(e.target.value)}
                          className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2"
                        >
                          {METHODS.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={editTempNote}
                          onChange={(e) => setEditTempNote(e.target.value)}
                          placeholder="Observación"
                          className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setEditingTempId(null)}
                            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-bold text-neutral-700"
                          >
                            Cancelar
                          </button>
                          <button
                            onClick={() => {
                              const res = updateTemporaryPayment(p.id, {
                                amount: parseCopAmount(editTempAmount),
                                paymentMethod: editTempMethod,
                                date: editTempDate,
                                note: editTempNote,
                              });
                              if (res.ok) setEditingTempId(null);
                            }}
                            className="rounded-lg bg-[#1565C0] px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            Guardar Cambios
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between font-bold">
                          <span>
                            {p.date} · {p.paymentMethod}
                          </span>
                          <span className="text-[#C62828]">
                            {formatMoney(p.amount)}
                          </span>
                        </div>
                        {p.note && (
                          <div className="mt-0.5 text-[11px] text-neutral-600">
                            {p.note}
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setEditingTempId(p.id);
                              setEditTempAmount(String(p.amount));
                              setEditTempMethod(p.paymentMethod);
                              setEditTempDate(p.date);
                              setEditTempNote(p.note || '');
                            }}
                            className="flex items-center gap-1 rounded-lg bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-[#1565C0]"
                          >
                            <Edit3 className="h-3 w-3" /> Editar
                          </button>
                          <button
                            onClick={() => deleteTemporaryPayment(p.id)}
                            className="flex items-center gap-1 rounded-lg bg-red-100 px-2.5 py-1 text-[11px] font-bold text-red-700"
                          >
                            <Trash2 className="h-3 w-3" /> Borrar
                          </button>
                          <button
                            onClick={() => confirmTemporaryPayment(p.id)}
                            className="rounded-lg bg-[#2E7D32] px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            Confirmar Pago
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
              {tempPayments.length === 0 && (
                <p className="py-4 text-center text-xs text-neutral-500">
                  No hay pagos temporales para este cliente.
                </p>
              )}
            </div>
            <button
              onClick={() => setShowTempModal(false)}
              className="mt-4 h-10 w-full rounded-xl bg-neutral-900 text-xs font-bold text-white"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

    </div>
  );
};

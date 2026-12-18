import React, { useMemo, useState } from 'react';
import { ArrowLeft, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { SaleCartItem } from '../types/models';
import {
  formatMoney,
  parseCopAmount,
  roundCop,
  todayString,
} from '../utils/formatters';
import { puedeOperarRutaCobro } from '../components/SubscriptionComponents';

interface Props {
  clientId: number;
  onBack: () => void;
}

const PERIODICITIES = [
  'DIARIO',
  'CADA 5 DÍAS',
  'SEMANAL',
  'QUINCENAL',
  'MENSUAL',
  '2 MESES',
  '3 MESES',
  '6 MESES',
  '12 MESES',
];

export const SaleScreen: React.FC<Props> = ({ clientId, onBack }) => {
  const { db, isOwner, hasPermission, allClientsWithLoans, registerSale, showToast } =
    usePortfolio();
  const canRegisterLoans = isOwner || hasPermission('canRegisterLoans');
  const client = useMemo(
    () => allClientsWithLoans.find((c) => c.client.id === clientId)?.client,
    [allClientsWithLoans, clientId]
  );

  const [saleType, setSaleType] = useState<'CREDITO' | 'CONTADO'>('CREDITO');
  const [periodicity, setPeriodicity] = useState('DIARIO');
  const [installments, setInstallments] = useState('20');
  const [date, setDate] = useState(todayString());
  const [phone, setPhone] = useState(client?.phone || '');
  const [internalCode, setInternalCode] = useState('');
  const [note, setNote] = useState('');

  const [selectedProdId, setSelectedProdId] = useState<number>(
    db.products[0]?.id || 0
  );
  const [qty, setQty] = useState('1');
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [cart, setCart] = useState<SaleCartItem[]>([]);

  const [additional, setAdditional] = useState('0');
  const [discount, setDiscount] = useState('0');
  const [tax, setTax] = useState('0');

  const subtotal = roundCop(cart.reduce((s, i) => s + i.subtotal, 0));
  const addVal = parseCopAmount(additional);
  const discVal = parseCopAmount(discount);
  const taxVal = parseCopAmount(tax);
  const total = Math.max(0, roundCop(subtotal + addVal - discVal + taxVal));

  const addCatalogItem = () => {
    const prod = db.products.find((p) => p.id === selectedProdId);
    if (!prod) return;
    const q = Math.max(1, parseInt(qty, 10) || 1);
    const unit = roundCop(prod.price);
    setCart((prev) => [
      ...prev,
      {
        productName: prod.name,
        quantity: q,
        unitPrice: unit,
        subtotal: roundCop(q * unit),
      },
    ]);
  };

  const addCustomItem = () => {
    const price = parseCopAmount(customPrice);
    if (!customName.trim() || price <= 0) return;
    const q = Math.max(1, parseInt(qty, 10) || 1);
    setCart((prev) => [
      ...prev,
      {
        productName: customName.trim(),
        quantity: q,
        unitPrice: price,
        subtotal: roundCop(q * price),
      },
    ]);
    setCustomName('');
    setCustomPrice('');
  };

  const handleSave = () => {
    if (!canRegisterLoans) {
      showToast('No tienes permiso para registrar ventas o créditos.');
      return;
    }
    if (!puedeOperarRutaCobro()) return;
    if (cart.length === 0) {
      showToast('Agrega al menos un artículo al carrito');
      return;
    }
    registerSale({
      clientId,
      date,
      saleType,
      periodicity,
      installments: Math.max(1, parseInt(installments, 10) || 1),
      phone,
      internalCode,
      note,
      items: cart,
      additional: addVal,
      discount: discVal,
      tax: taxVal,
    });
    onBack();
  };

  if (!canRegisterLoans) {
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
            <h1 className="text-base font-extrabold">Venta de Artículos</h1>
            <p className="text-[11px] text-red-100">
              {client?.name || 'Cliente'}
            </p>
          </div>
        </header>
        <div className="p-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center text-xs font-semibold text-amber-950">
            No tienes permiso para registrar ventas o créditos en esta cuenta.
            <div className="mt-3">
              <button
                onClick={onBack}
                className="rounded-xl bg-[#C62828] px-4 py-2 text-xs font-extrabold text-white"
              >
                Volver
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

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
          <h1 className="text-base font-extrabold">Venta de Artículos</h1>
          <p className="text-[11px] text-red-100">
            {client?.name || 'Cliente'}
          </p>
        </div>
      </header>

      <div className="space-y-3 p-3">
        <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
          <div className="grid grid-cols-2 gap-2">
            {(['CREDITO', 'CONTADO'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSaleType(t)}
                className={`h-10 rounded-xl text-xs font-extrabold ${
                  saleType === t
                    ? 'bg-[#C62828] text-white'
                    : 'bg-neutral-100 text-neutral-700'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {saleType === 'CREDITO' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-neutral-600">
                  Periodicidad
                </label>
                <select
                  value={periodicity}
                  onChange={(e) => setPeriodicity(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-neutral-300 bg-white px-2 text-xs font-bold"
                >
                  {PERIODICITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-neutral-600">
                  Cuotas (20% interés)
                </label>
                <input
                  type="number"
                  value={installments}
                  onChange={(e) => setInstallments(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-neutral-300 px-2.5 text-xs font-bold"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-9 rounded-lg border border-neutral-300 px-2.5 text-xs"
            />
            <input
              type="text"
              value={internalCode}
              onChange={(e) => setInternalCode(e.target.value)}
              placeholder="Cód. Interno (opcional)"
              className="h-9 rounded-lg border border-neutral-300 px-2.5 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Teléfono"
              className="h-9 rounded-lg border border-neutral-300 px-2.5 text-xs"
            />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nota de venta"
              className="h-9 rounded-lg border border-neutral-300 px-2.5 text-xs"
            />
          </div>
        </div>

        {/* Add Product */}
        <div className="space-y-2.5 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-extrabold text-neutral-800">
            Agregar Artículos al Carrito
          </div>
          <div className="flex gap-2">
            <select
              value={selectedProdId}
              onChange={(e) => setSelectedProdId(Number(e.target.value))}
              className="h-10 flex-1 rounded-xl border border-neutral-300 bg-white px-2 text-xs font-bold"
            >
              {db.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatMoney(p.price)} (Stock: {p.stock})
                </option>
              ))}
            </select>
            <input
              type="number"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="h-10 w-16 rounded-xl border border-neutral-300 px-2 text-center text-xs font-bold"
            />
            <button
              type="button"
              onClick={addCatalogItem}
              className="flex h-10 items-center justify-center rounded-xl bg-[#1565C0] px-3 text-xs font-bold text-white"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5 pt-1">
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Otro artículo..."
              className="col-span-2 h-9 rounded-lg border border-neutral-300 px-2 text-xs"
            />
            <input
              type="text"
              inputMode="numeric"
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              placeholder="Precio COP"
              className="col-span-2 h-9 rounded-lg border border-neutral-300 px-2 text-xs"
            />
            <button
              type="button"
              onClick={addCustomItem}
              className="h-9 rounded-lg bg-neutral-900 text-xs font-bold text-white"
            >
              + Otro
            </button>
          </div>

          {/* Cart Items */}
          <div className="space-y-1.5 pt-2">
            {cart.map((c, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-bold">
                    {c.quantity}x {c.productName}
                  </span>
                  <div className="text-[11px] text-neutral-500">
                    {formatMoney(c.unitPrice)} c/u
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-[#2E7D32]">
                    {formatMoney(c.subtotal)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCart((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Totals */}
        <div className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] font-bold text-neutral-500">
                Adicional ($)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={additional}
                onChange={(e) => setAdditional(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-neutral-300 px-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-neutral-500">
                Descuento ($)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-neutral-300 px-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-neutral-500">
                Impuesto ($)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={tax}
                onChange={(e) => setTax(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-neutral-300 px-2 text-xs font-bold"
              />
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-neutral-200 pt-3">
            <span className="text-sm font-extrabold text-neutral-800">
              TOTAL VENTA
            </span>
            <span className="text-xl font-black text-[#C62828]">
              {formatMoney(total)}
            </span>
          </div>
        </div>

        <button
          onClick={handleSave}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#2E7D32] text-sm font-extrabold text-white shadow-md"
        >
          <ShoppingCart className="h-5 w-5" />
          Confirmar Venta ({saleType})
        </button>
      </div>
    </div>
  );
};

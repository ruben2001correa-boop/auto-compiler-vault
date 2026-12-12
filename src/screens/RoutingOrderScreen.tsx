import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  Save,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { formatMoney } from '../utils/formatters';

interface Props {
  mode: 1 | 2;
  onBack: () => void;
}

export const RoutingOrderScreen: React.FC<Props> = ({ mode, onBack }) => {
  const { allClientsWithLoans, saveRoutingOrder } = usePortfolio();
  const [leftList, setLeftList] = useState(() =>
    allClientsWithLoans.filter((c) => !c.client.isHidden)
  );
  const [rightList, setRightList] = useState<typeof allClientsWithLoans>([]);

  const moveToRight = (id: number) => {
    const item = leftList.find((c) => c.client.id === id);
    if (!item) return;
    setLeftList((prev) => prev.filter((c) => c.client.id !== id));
    setRightList((prev) => [...prev, item]);
  };

  const moveToLeft = (id: number) => {
    const item = rightList.find((c) => c.client.id === id);
    if (!item) return;
    setRightList((prev) => prev.filter((c) => c.client.id !== id));
    setLeftList((prev) => [...prev, item]);
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= leftList.length) return;
    const copy = leftList.slice();
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    setLeftList(copy);
  };

  const handleSave = () => {
    const orderedIds =
      mode === 1
        ? [...rightList, ...leftList].map((c) => c.client.id)
        : leftList.map((c) => c.client.id);
    saveRoutingOrder(orderedIds);
    onBack();
  };

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-[#C62828] px-3 py-3 text-white shadow">
        <div className="flex items-center gap-2">
          <button
            onClick={onBack}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-base font-extrabold">
            Enrutar / Ordenar #{mode}
          </h1>
        </div>
        <button
          onClick={handleSave}
          className="flex items-center gap-1 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-[#C62828]"
        >
          <Save className="h-3.5 w-3.5" />
          Guardar
        </button>
      </header>

      {mode === 1 ? (
        <div className="grid flex-1 grid-cols-2 gap-2 p-2.5">
          <div className="rounded-xl border border-neutral-200 bg-white p-2">
            <div className="mb-2 flex items-center gap-1 text-xs font-extrabold text-neutral-700">
              <ArrowLeftRight className="h-3.5 w-3.5 text-[#C62828]" />
              Disponibles ({leftList.length})
            </div>
            <div className="space-y-1.5">
              {leftList.map((item) => (
                <button
                  key={item.client.id}
                  onClick={() => moveToRight(item.client.id)}
                  className="w-full rounded-lg border border-neutral-200 bg-neutral-50 p-2 text-left text-xs hover:bg-red-50"
                >
                  <div className="font-bold text-neutral-900">
                    #{item.client.position} {item.client.name}
                  </div>
                  <div className="text-[10px] text-[#C62828]">
                    {formatMoney(item.totalBalance)} · Tocar →
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-green-200 bg-white p-2">
            <div className="mb-2 text-xs font-extrabold text-[#2E7D32]">
              Nuevo Orden ({rightList.length})
            </div>
            <div className="space-y-1.5">
              {rightList.map((item, idx) => (
                <button
                  key={item.client.id}
                  onClick={() => moveToLeft(item.client.id)}
                  className="w-full rounded-lg border border-green-200 bg-green-50 p-2 text-left text-xs"
                >
                  <div className="font-bold text-neutral-900">
                    {idx + 1}. {item.client.name}
                  </div>
                  <div className="text-[10px] text-[#2E7D32]">
                    ← Devolver
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2 p-3">
          {leftList.map((item, idx) => (
            <div
              key={item.client.id}
              className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white p-3 shadow-sm"
            >
              <div>
                <div className="text-sm font-extrabold text-neutral-900">
                  {idx + 1}. {item.client.name}
                </div>
                <div className="text-xs text-neutral-500">
                  Posición actual #{item.client.position} ·{' '}
                  {formatMoney(item.totalBalance)}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => moveItem(idx, -1)}
                  disabled={idx === 0}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 disabled:opacity-30"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  onClick={() => moveItem(idx, 1)}
                  disabled={idx === leftList.length - 1}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 disabled:opacity-30"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

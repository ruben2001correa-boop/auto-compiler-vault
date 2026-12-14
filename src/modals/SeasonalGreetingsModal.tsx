import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Gift,
  MessageCircle,
  RotateCcw,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { formatMoney } from '../utils/formatters';
import { evaluateClientBehavior } from '../utils/seasonality';

interface Props {
  open: boolean;
  onClose: () => void;
  onOpenWhatsAppForClient: (clientId: number) => void;
}

type GreetingTab = 'PENDING_GOOD' | 'ALL_PENDING' | 'GREETED';

export const SeasonalGreetingsModal: React.FC<Props> = ({
  open,
  onClose,
  onOpenWhatsAppForClient,
}) => {
  const {
    db,
    activeSeason,
    allClientsWithLoans,
    isClientGreetedThisSeason,
    markSeasonalGreetingSent,
    clearSeasonalGreetingSent,
    showToast,
  } = usePortfolio();

  const [tab, setTab] = useState<GreetingTab>('PENDING_GOOD');

  const paymentCountByClient = useMemo(() => {
    const map = new Map<number, number>();
    for (const p of db.payments) {
      if (p.isTemporary) continue;
      map.set(p.clientId, (map.get(p.clientId) || 0) + 1);
    }
    return map;
  }, [db.payments]);

  const enrichedClients = useMemo(() => {
    return allClientsWithLoans
      .filter((c) => !c.client.isHidden)
      .map((item) => {
        const count = paymentCountByClient.get(item.client.id) || 0;
        const behavior = evaluateClientBehavior(item, count);
        const greeted = isClientGreetedThisSeason(item.client.id);
        return { item, behavior, greeted };
      })
      .sort((a, b) => {
        if (a.behavior.tier === 'EXCELENTE' && b.behavior.tier !== 'EXCELENTE')
          return -1;
        if (b.behavior.tier === 'EXCELENTE' && a.behavior.tier !== 'EXCELENTE')
          return 1;
        if (a.behavior.isGoodClient && !b.behavior.isGoodClient) return -1;
        if (b.behavior.isGoodClient && !a.behavior.isGoodClient) return 1;
        return a.item.client.position - b.item.client.position;
      });
  }, [allClientsWithLoans, paymentCountByClient, isClientGreetedThisSeason]);

  const counts = useMemo(() => {
    let pendingGood = 0;
    let allPending = 0;
    let greeted = 0;
    for (const row of enrichedClients) {
      if (row.greeted) {
        greeted += 1;
      } else {
        allPending += 1;
        if (row.behavior.isGoodClient) pendingGood += 1;
      }
    }
    return { pendingGood, allPending, greeted };
  }, [enrichedClients]);

  const visibleRows = useMemo(() => {
    if (tab === 'PENDING_GOOD') {
      return enrichedClients.filter(
        (r) => !r.greeted && r.behavior.isGoodClient
      );
    }
    if (tab === 'ALL_PENDING') {
      return enrichedClients.filter((r) => !r.greeted);
    }
    return enrichedClients.filter((r) => r.greeted);
  }, [enrichedClients, tab]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
      <div className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div
          className={`${activeSeason.theme.headerBgClass} ${activeSeason.theme.headerAccentBorderClass} px-4 py-3 text-white`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {activeSeason.id === 'NAVIDAD' ? (
                <Gift className="h-5 w-5 text-amber-300" />
              ) : (
                <Sparkles className="h-5 w-5 text-amber-300" />
              )}
              <div>
                <h3 className="text-sm font-extrabold">
                  {activeSeason.isSeasonal
                    ? `Saludos · ${activeSeason.label}`
                    : 'Mensajes a Buenos Clientes'}
                </h3>
                <p
                  className={`text-[11px] ${activeSeason.theme.headerSubtextClass}`}
                >
                  Revisa, edita y envía uno a uno sin repetir saludos
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white"
              aria-label="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-neutral-200 bg-neutral-50 p-2.5 text-[11px]">
          <button
            type="button"
            onClick={() => setTab('PENDING_GOOD')}
            className={`rounded-xl py-2 font-extrabold ${
              tab === 'PENDING_GOOD'
                ? 'bg-neutral-900 text-white'
                : 'border border-neutral-200 bg-white text-neutral-700'
            }`}
          >
            Buenos ({counts.pendingGood})
          </button>
          <button
            type="button"
            onClick={() => setTab('ALL_PENDING')}
            className={`rounded-xl py-2 font-extrabold ${
              tab === 'ALL_PENDING'
                ? 'bg-neutral-900 text-white'
                : 'border border-neutral-200 bg-white text-neutral-700'
            }`}
          >
            Pendientes ({counts.allPending})
          </button>
          <button
            type="button"
            onClick={() => setTab('GREETED')}
            className={`rounded-xl py-2 font-extrabold ${
              tab === 'GREETED'
                ? 'bg-[#2E7D32] text-white'
                : 'border border-neutral-200 bg-white text-neutral-700'
            }`}
          >
            Saludados ({counts.greeted})
          </button>
        </div>

        {/* Client List */}
        <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
          {visibleRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center text-neutral-500">
              {tab === 'GREETED'
                ? 'Todavía no has marcado saludos enviados en esta temporada.'
                : 'Todos los clientes de este grupo ya recibieron su saludo.'}
            </div>
          ) : (
            visibleRows.map(({ item, behavior, greeted }) => (
              <div
                key={item.client.id}
                className="rounded-xl border border-neutral-200 bg-white p-3 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-extrabold text-neutral-900">
                        {item.client.name}
                      </span>
                      {behavior.tier === 'EXCELENTE' && (
                        <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-600">
                      <span>{item.client.phone}</span>
                      <span>·</span>
                      <span>Saldo {formatMoney(item.totalBalance)}</span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      behavior.tier === 'EXCELENTE'
                        ? 'bg-emerald-100 text-emerald-900'
                        : behavior.isGoodClient
                        ? 'bg-blue-50 text-[#1565C0]'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {behavior.badgeLabel}
                  </span>
                </div>

                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenWhatsAppForClient(item.client.id);
                    }}
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2E7D32] px-3 text-[11px] font-extrabold text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    {greeted ? 'Escribir Otro Mensaje' : 'Revisar y Enviar'}
                  </button>

                  {greeted ? (
                    <button
                      type="button"
                      onClick={() => {
                        clearSeasonalGreetingSent(item.client.id);
                        showToast('Saludo desmarcado');
                      }}
                      className="flex h-9 items-center justify-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 text-[11px] font-bold text-neutral-700"
                      title="Quitar marca de saludo enviado"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Desmarcar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        markSeasonalGreetingSent(item.client.id, 'Manual');
                        showToast(`Saludo marcado para ${item.client.name}`);
                      }}
                      className="flex h-9 items-center justify-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-900"
                      title="Marcar si ya lo saludaste en persona o por llamada"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Ya saludado
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

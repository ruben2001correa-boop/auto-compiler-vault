import { Anchor, Coins, Handshake, MessageCircle, ShieldCheck, Swords, X } from 'lucide-react';
import type { BotPersonality, WorldBotShipEntity } from '../game/types';

interface BotInteractionModalProps {
  ship: WorldBotShipEntity | null;
  dialogueText: string;
  playerGold: number;
  playerWood: number;
  clanFounded: boolean;
  onClose: () => void;
  onTalk: (shipId: string) => void;
  onTrade: (shipId: string, mode: 'buy_iron' | 'sell_wood') => void;
  onProposeAlliance: (shipId: string) => void;
  onBreakAlliance?: (shipId: string) => void;
  onAttack: (shipId: string) => void;
}

const PERSONALITY_LABELS: Record<BotPersonality, { label: string; color: string }> = {
  temerario: { label: 'Temerario', color: 'text-rose-300 border-rose-400/50 bg-rose-500/15' },
  calculador: { label: 'Calculador', color: 'text-cyan-300 border-cyan-400/50 bg-cyan-500/15' },
  mercader: { label: 'Mercader', color: 'text-amber-300 border-amber-400/50 bg-amber-500/15' },
  territorial: { label: 'Territorial', color: 'text-orange-300 border-orange-400/50 bg-orange-500/15' },
  ambicioso: { label: 'Ambicioso', color: 'text-purple-300 border-purple-400/50 bg-purple-500/15' },
};

export function BotInteractionModal({
  ship,
  dialogueText,
  playerGold,
  playerWood,
  clanFounded,
  onClose,
  onTalk,
  onTrade,
  onProposeAlliance,
  onBreakAlliance,
  onAttack,
}: BotInteractionModalProps) {
  if (!ship) return null;

  const isFriendly = Boolean(ship.isSabo || ship.alliedWithPlayer || ship.clanTag);
  const personality = ship.personality || 'ambicioso';
  const pBadge = PERSONALITY_LABELS[personality];
  const statusLabel = ship.garrisoned
    ? '🛡️ Encuartelado en refugio'
    : ship.onLand
      ? '🏝️ Desembarcado en tierra'
      : ship.evadingStrongThreat
        ? '💨 Evadiendo amenaza'
        : '⛵ Navegando en ruta';

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-[#030b14]/82 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 safe-p-all"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#071625] border border-[#2a547a] shadow-2xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 bg-[#0a1f33] border-b border-[#1c3d5b] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-[10px] font-extrabold text-cyan-200">
                BOT
              </span>
              <h3 className="font-display text-base font-extrabold text-slate-50 truncate">
                {ship.name}
              </h3>
              <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${pBadge.color}`}>
                {pBadge.label}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5 truncate">
              {ship.titleName} · {ship.shipClass} · {(ship.bounty / 1_000_000).toFixed(1)}M B
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-[#112c44] hover:bg-[#1a4163] text-slate-200 cursor-pointer shrink-0"
            aria-label="Cerrar diálogo naval"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-sky-300 font-semibold">{statusLabel}</span>
            <span className="font-mono-num text-emerald-300 font-bold">
              Casco: {Math.round(ship.hp)}/{Math.round(ship.maxHp)} HP
            </span>
          </div>

          <div className="rounded-xl bg-[#0b1f31] border border-[#1f4263] p-3 text-xs text-slate-100 leading-relaxed">
            «{dialogueText}»
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onTalk(ship.id)}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Hablar / Noticias del Mar</span>
            </button>

            <button
              type="button"
              disabled={isFriendly}
              onClick={() => onProposeAlliance(ship.id)}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Handshake className="w-4 h-4" />
              <span>
                {ship.isSabo
                  ? 'Hermano Jurado'
                  : ship.clanTag
                    ? `En tu clan [${ship.clanTag}]`
                    : ship.alliedWithPlayer
                      ? 'Aliado Activo'
                      : clanFounded
                        ? 'Proponer Pacto / Clan'
                        : 'Proponer Alianza'}
              </span>
            </button>

            <button
              type="button"
              disabled={playerGold < 4}
              onClick={() => onTrade(ship.id, 'buy_iron')}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0d2438] hover:bg-[#14334f] border border-amber-400/45 disabled:opacity-40 text-amber-200 text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5 text-amber-300" />
              <span>Trueque: 4 Oro → +5 Hierro</span>
            </button>

            <button
              type="button"
              disabled={playerWood < 5}
              onClick={() => onTrade(ship.id, 'sell_wood')}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0d2438] hover:bg-[#14334f] border border-cyan-400/45 disabled:opacity-40 text-cyan-200 text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Anchor className="w-3.5 h-3.5 text-cyan-300" />
              <span>Vender: 5 Mad → +4 Oro</span>
            </button>
          </div>

          <div className="pt-2 border-t border-[#193852] flex items-center justify-between gap-2 flex-wrap">
            {isFriendly ? (
              <>
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-300 font-semibold">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Fuego amigo desactivado: protegido por pacto o hermandad.</span>
                </div>
                {!ship.isSabo && onBreakAlliance && (
                  <button
                    type="button"
                    onClick={() => onBreakAlliance(ship.id)}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-700/85 hover:bg-rose-600 text-white text-[11px] font-bold cursor-pointer shrink-0"
                  >
                    Romper Alianza
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => onAttack(ship.id)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-rose-600/85 hover:bg-rose-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                <span>Desafiar y Abrir Fuego</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

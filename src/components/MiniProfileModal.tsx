import { Anchor, Award, Crown, Flame, MapPin, Shield, Swords, Trophy, User, X } from 'lucide-react';
import { computeSurvivalScore } from '../game/constants';
import { ACHIEVEMENTS_CATALOG } from '../game/destinyTree';
import {
  TITLES_CATALOG,
  TITLE_MAP,
  getMarineWantedLevel,
  getSeaRankInfo,
  getShipClassName,
} from '../game/socialAndKingdoms';
import type { PersistentState } from '../game/types';

interface MiniProfileModalProps {
  open: boolean;
  state: PersistentState;
  myRank: number | null;
  onClose: () => void;
  onOpenFullLeaderboard: () => void;
}

export function MiniProfileModal({
  open,
  state,
  myRank,
  onClose,
  onOpenFullLeaderboard,
}: MiniProfileModalProps) {
  if (!open) return null;

  const seaRank = getSeaRankInfo(myRank);
  const shipClass = getShipClassName(state.raft.level, state.warshipNuclearShield);
  const activeTitle = TITLE_MAP[state.activeTitleId]?.name || 'Sin título aún';
  const score = computeSurvivalScore(state);
  const maxScore = Math.max(score, state.playerProfile.maxScore || 0);
  const wanted = getMarineWantedLevel(state);

  const unlockedTitleNames = (state.unlockedTitles || [])
    .map((id) => TITLE_MAP[id]?.name)
    .filter((v): v is string => Boolean(v));
  const unlockedAchievementTitles = (state.achievementsUnlocked || [])
    .map((id) => ACHIEVEMENTS_CATALOG.find((a) => a.id === id)?.title)
    .filter((v): v is string => Boolean(v));

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-[#030b14]/82 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 safe-p-all"
    >
      <div className="w-full max-w-md rounded-2xl bg-gradient-to-b from-[#0b2136] to-[#061320] border border-amber-400/55 shadow-2xl overflow-hidden">
        {/* Top Banner */}
        <div className="relative px-4 pt-4 pb-3 bg-gradient-to-r from-[#0e2a45] via-[#133554] to-[#0c2338] border-b border-[#234a6d]">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 right-3 min-w-[36px] min-h-[36px] rounded-xl bg-[#0b1f33]/80 hover:bg-[#163a5c] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
            aria-label="Cerrar mini perfil"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3 pr-10">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400/25 to-sky-500/20 border-2 border-amber-400/70 flex items-center justify-center shrink-0 shadow-lg">
              {myRank === 1 ? (
                <Crown className="w-7 h-7 text-amber-300" />
              ) : (
                <User className="w-7 h-7 text-sky-300" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {state.clan.founded && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/45 text-[10px] font-extrabold text-amber-300">
                    [{state.clan.tag}]
                  </span>
                )}
                <h2 className="font-display text-base font-extrabold text-slate-50 truncate">
                  {state.playerProfile.name || 'Lufro D. Marea'}
                </h2>
                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[#071625] border border-[#244c6e] text-sky-300 font-bold">
                  {state.playerProfile.country}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-extrabold ${seaRank.bgClass} ${seaRank.borderClass} ${seaRank.textClass}`}
                >
                  {seaRank.icon} {seaRank.label}
                  {myRank ? ` #${myRank}` : ''}
                </span>
                <span className="font-mono-num text-[11px] font-bold text-amber-300">
                  Nv.{state.level}
                </span>
              </div>
              <div className="text-[11px] text-amber-200/90 mt-0.5 truncate">
                🎖️ {activeTitle}
              </div>
            </div>
          </div>
        </div>

        {/* Core Combat & Maritime Stats Grid */}
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-[#081928] border border-[#1d3e5e] p-2">
              <div className="text-[9.5px] text-slate-400">Récord Pts</div>
              <div className="font-mono-num text-xs font-extrabold text-amber-300 mt-0.5 flex items-center justify-center gap-1">
                <Flame className="w-3 h-3 text-amber-400" />
                {maxScore.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl bg-[#081928] border border-[#1d3e5e] p-2">
              <div className="text-[9.5px] text-slate-400">Recompensa</div>
              <div className="font-mono-num text-xs font-extrabold text-rose-300 mt-0.5">
                {state.bounty > 0 ? `${(state.bounty / 1000000).toFixed(1)}M B` : '0 B · Sin cartel'}
              </div>
            </div>
            <div className="rounded-xl bg-[#081928] border border-[#1d3e5e] p-2">
              <div className="text-[9.5px] text-slate-400">Día</div>
              <div className="font-mono-num text-xs font-extrabold text-sky-300 mt-0.5">
                Día {state.dayCount}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl bg-[#081928] border border-[#1d3e5e] px-2.5 py-2 flex items-center gap-2">
              <Anchor className="w-4 h-4 text-emerald-300 shrink-0" />
              <div className="min-w-0">
                <div className="text-[9.5px] text-slate-400">Navío</div>
                <div className="font-bold text-emerald-200 truncate">{shipClass}</div>
              </div>
            </div>
            <div className="rounded-xl bg-[#081928] border border-[#1d3e5e] px-2.5 py-2 flex items-center gap-2">
              <Shield className="w-4 h-4 text-sky-300 shrink-0" />
              <div className="min-w-0">
                <div className="text-[9.5px] text-slate-400">Marina</div>
                <div className="font-bold text-sky-200 truncate">
                  {wanted.stars > 0 ? '★'.repeat(wanted.stars) : '0★'} {wanted.rankLabel}
                </div>
              </div>
            </div>
            <div className="rounded-xl bg-[#081928] border border-[#1d3e5e] px-2.5 py-2 flex items-center gap-2">
              <Swords className="w-4 h-4 text-rose-300 shrink-0" />
              <div>
                <div className="text-[9.5px] text-slate-400">Enemigos Abatidos</div>
                <div className="font-mono-num font-bold text-rose-200">
                  {state.stats.kills.toLocaleString()}
                </div>
              </div>
            </div>
            <div className="rounded-xl bg-[#081928] border border-[#1d3e5e] px-2.5 py-2 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-cyan-300 shrink-0" />
              <div>
                <div className="text-[9.5px] text-slate-400">Islas Cartografiadas</div>
                <div className="font-mono-num font-bold text-cyan-200">
                  {state.stats.islandsVisited}
                </div>
              </div>
            </div>
          </div>

          {/* Unlocked Titles & Achievements Showcase */}
          <div className="rounded-xl bg-[#081826] border border-[#1a3a57] p-2.5 space-y-2">
            <div>
              <div className="flex items-center justify-between text-[10px] font-bold text-amber-300 mb-1">
                <span className="inline-flex items-center gap-1">
                  <Award className="w-3.5 h-3.5" /> Títulos Desbloqueados
                </span>
                <span className="font-mono-num">{unlockedTitleNames.length}/{TITLES_CATALOG.length}</span>
              </div>
              {unlockedTitleNames.length === 0 ? (
                <p className="text-[10px] text-slate-400">
                  Sin títulos todavía. Abre Ranking Mundial para ver cómo desbloquear cada título.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {unlockedTitleNames.slice(0, 6).map((t) => (
                    <span
                      key={t}
                      className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${
                        t === activeTitle
                          ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                          : 'bg-[#0c2135] border-[#214566] text-slate-300'
                      }`}
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-1.5 border-t border-[#163149]">
              <div className="flex items-center justify-between text-[10px] font-bold text-emerald-300 mb-1">
                <span className="inline-flex items-center gap-1">
                  <Trophy className="w-3.5 h-3.5" /> Logros Obtenidos
                </span>
                <span className="font-mono-num">
                  {unlockedAchievementTitles.length}/{ACHIEVEMENTS_CATALOG.length}
                </span>
              </div>
              {unlockedAchievementTitles.length === 0 ? (
                <p className="text-[10px] text-slate-400">
                  Aún no has completado logros de alto rango. ¡Explora, combate y mejora tu navío!
                </p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {unlockedAchievementTitles.slice(0, 6).map((ach) => (
                    <span
                      key={ach}
                      className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/45 text-[9.5px] font-semibold text-emerald-200"
                    >
                      🏆 {ach}
                    </span>
                  ))}
                  {unlockedAchievementTitles.length > 6 && (
                    <span className="px-1.5 py-0.5 rounded bg-[#0c2135] border border-[#214566] text-[9.5px] text-slate-300">
                      +{unlockedAchievementTitles.length - 6} más
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullLeaderboard();
              }}
              className="flex-1 min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trophy className="w-4 h-4" />
              <span>Abrir Ranking Mundial</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-xl bg-[#102940] hover:bg-[#173a5a] border border-[#244d73] text-xs font-bold text-slate-200 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

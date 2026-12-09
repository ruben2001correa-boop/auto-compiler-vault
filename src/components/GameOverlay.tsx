import {
  Award,
  BookmarkCheck,
  Globe,
  Heart,
  Play,
  ShieldAlert,
  Sliders,
  UserCheck,
} from 'lucide-react';
import { memo } from 'react';
import {
  MAX_FREE_DEATHS,
  getRemainingLives,
} from '../game/constants';
import { t } from '../game/i18n';
import type { RoomUiSnapshot } from '../game/multiplayer';
import type { DifficultyLevel, GameMode, PersistentState } from '../game/types';
import { InstallAppButton } from './InstallAppModal';
import { TitleMenuView } from './TitleMenuView';

interface GameOverlayProps {
  mode: GameMode;
  state: PersistentState;
  hasSave: boolean;
  onStartNew: () => void;
  onContinue: () => void;
  onResume: () => void;
  onRestart: () => void;
  onSaveGame?: () => void;
  onOpenSettings?: () => void;
  onOpenAccount?: () => void;
  onChangeDifficulty?: (diff: DifficultyLevel) => void;
  onToggleSound?: () => void;
  onChangeLanguage?: (lang: 'es' | 'en') => void;
  onRespawnCheckpoint: () => void;
  onBuyExtraLife: () => void;
  onOpenDonations?: () => void;
  onOpenCredits?: () => void;
  onOpenInstall?: () => void;
  onOpenMultiplayer?: () => void;
  roomSnapshot?: RoomUiSnapshot;
  isFullscreen?: boolean;
  fullscreenSupported?: boolean;
  onToggleFullscreen?: () => void;
}

export const GameOverlay = memo(function GameOverlay({
  mode,
  state,
  hasSave,
  onStartNew,
  onContinue,
  onResume,
  onRestart,
  onSaveGame,
  onOpenSettings,
  onOpenAccount,
  onChangeDifficulty,
  onToggleSound,
  onChangeLanguage,
  onRespawnCheckpoint,
  onBuyExtraLife,
  onOpenDonations,
  onOpenCredits,
  onOpenInstall,
  onOpenMultiplayer,
  roomSnapshot,
  isFullscreen = false,
  fullscreenSupported = false,
  onToggleFullscreen,
}: GameOverlayProps) {
  if (mode === 'PLAYING') return null;

  const lang = state.language || 'es';
  const hasWarehouse = state.islandStructures.some((s) => s.kind === 'warehouse');
  const livesLeft = getRemainingLives(state);
  const totalLives = MAX_FREE_DEATHS + (state.extraLivesPurchased || 0);

  if (mode === 'TITLE_MENU') {
    return (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed inset-0 z-40 overflow-hidden"
      >
        <TitleMenuView
          state={state}
          hasSave={hasSave}
          onStartNew={onStartNew}
          onContinue={onContinue}
          onOpenSettings={onOpenSettings}
          onOpenAccount={onOpenAccount}
          onChangeDifficulty={onChangeDifficulty}
          onToggleSound={onToggleSound}
          onChangeLanguage={onChangeLanguage}
          onOpenDonations={onOpenDonations}
          onOpenCredits={onOpenCredits}
          onOpenInstall={onOpenInstall}
          onOpenMultiplayer={onOpenMultiplayer}
          roomSnapshot={roomSnapshot}
          isFullscreen={isFullscreen}
          fullscreenSupported={fullscreenSupported}
          onToggleFullscreen={onToggleFullscreen}
        />
      </div>
    );
  }

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#030b14]/88 backdrop-blur-sm p-3 sm:p-5 safe-p-all overflow-y-auto"
    >

      {mode === 'PAUSED' && (
        <div className="w-full max-w-md rounded-2xl bg-[#081726] border border-[#264d72] p-5 sm:p-6 shadow-2xl text-center space-y-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-1">
              {t(lang, 'underworldMenu')} · Pausa
            </div>
            <h2 className="font-display text-2xl font-bold text-slate-50">Juego en Pausa</h2>
            <p className="text-xs text-slate-300 mt-1">
              Nivel {state.level} · Día {state.dayCount} · Islas: {state.stats.islandsVisited}
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>{t(lang, 'resumeGame')}</span>
            </button>

            {onSaveGame && (
              <button
                type="button"
                onClick={onSaveGame}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <BookmarkCheck className="w-4 h-4" />
                <span>{t(lang, 'saveGame')}</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-[#102940] hover:bg-[#173b5c] border border-[#244c70] text-slate-100 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sliders className="w-4 h-4 text-amber-300" />
                  <span>{t(lang, 'settings')}</span>
                </button>
              )}
              {onOpenAccount && (
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-[#102940] hover:bg-[#173b5c] border border-[#244c70] text-sky-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserCheck className="w-4 h-4 text-sky-300" />
                  <span>{t(lang, 'account')}</span>
                </button>
              )}
              {onOpenMultiplayer && (
                <button
                  type="button"
                  onClick={onOpenMultiplayer}
                  className="col-span-2 min-h-[44px] px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Globe className="w-4 h-4 text-cyan-300" />
                  <span>
                    {roomSnapshot?.status === 'connected' && roomSnapshot.roomName
                      ? `Sala Multijugador: ${roomSnapshot.roomName} (${roomSnapshot.players.length + 1}/6)`
                      : 'Modo: Un Jugador / Salas Multijugador'}
                  </span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onRestart}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#133047] hover:bg-[#1a405e] border border-[#2c5a80] text-slate-200 font-semibold text-xs cursor-pointer"
            >
              {t(lang, 'newGame')}
            </button>
          </div>

          <div className="pt-3 border-t border-[#183750] flex flex-wrap items-center justify-center gap-2 text-xs text-slate-300">
            <InstallAppButton onOpenGuide={onOpenInstall} />
            {onOpenCredits && (
              <button
                type="button"
                onClick={onOpenCredits}
                className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-400/45 text-amber-200 font-semibold cursor-pointer"
              >
                <Award className="w-3.5 h-3.5 text-amber-300" />
                <span>Créditos</span>
              </button>
            )}
            {onOpenDonations && (
              <button
                type="button"
                onClick={onOpenDonations}
                className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-400/40 text-rose-200 font-semibold cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5 text-rose-400" />
                <span>Apoyo Bre-B</span>
              </button>
            )}
          </div>
        </div>
      )}

      {mode === 'GAME_OVER' && (
        <div className="w-full max-w-md rounded-2xl bg-[#0a1d2e] border border-rose-500/50 p-5 sm:p-6 shadow-2xl text-center my-auto">
          <div className="text-xs font-semibold text-rose-400 mb-1">
            Has caído · Muertes: {state.deathsUsed}/{totalLives}
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-50">
            {livesLeft > 0 ? 'Rescate en Punto de Control' : 'Límite de 5 Vidas Alcanzado'}
          </h2>

          {state.lastDeathCause && (
            <div className="mt-3 rounded-xl bg-rose-950/35 border border-rose-500/45 p-3 text-left space-y-2 max-h-56 overflow-y-auto deck-scroll">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-rose-300">
                  {state.lastDeathCause.headline}
                </div>
                {state.lastDeathCause.aiLoading && !state.lastDeathCause.aiRoast && (
                  <span className="text-[10px] font-bold text-amber-300 animate-pulse shrink-0">
                    Analizando manquedad...
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-200 leading-snug">
                {state.lastDeathCause.causeDetail}
              </p>
              <div className="pt-1.5 border-t border-rose-500/25 text-[11px] italic text-amber-200 leading-snug">
                💬 {state.lastDeathCause.sarcasm}
              </div>
              {state.lastDeathCause.facts && state.lastDeathCause.facts.length > 0 && (
                <div className="pt-1.5 border-t border-rose-500/25 space-y-0.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
                    Factos de tu caída:
                  </div>
                  {state.lastDeathCause.facts.map((fact, idx) => (
                    <div key={idx} className="text-[10.5px] text-slate-200 leading-snug">
                      • {fact}
                    </div>
                  ))}
                </div>
              )}
              {state.lastDeathCause.retryTaunt && (
                <div className="text-[10.5px] font-bold text-emerald-300 pt-1">
                  👉 {state.lastDeathCause.retryTaunt}
                </div>
              )}
            </div>
          )}

          <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#071522] border border-[#1d3e5c] text-xs font-bold">
            <Heart className={`w-3.5 h-3.5 ${livesLeft > 0 ? 'text-emerald-400' : 'text-rose-500'}`} />
            <span className={livesLeft > 0 ? 'text-emerald-300' : 'text-rose-300'}>
              {livesLeft > 0
                ? `Vidas restantes: ${livesLeft} de ${totalLives}`
                : '0 vidas restantes — Requiere pago verificado de Vida Extra'}
            </span>
          </div>

          {livesLeft > 0 ? (
            <div className="mt-3 rounded-lg bg-[#071522] border border-[#1d3e5c] p-3 text-left text-xs space-y-1">
              <div className="text-emerald-300 font-bold">
                Destino: {state.checkpoint?.label || 'Fondeadero Inicial'} (Día {state.checkpoint?.savedDay || 1})
              </div>
              <div className="text-rose-300">
                Penalización al reaparecer: <b>-1 Nivel</b> (mín. 1), <b>XP → 0</b> y{' '}
                <b>-{hasWarehouse ? '20%' : '35%'} recursos</b>.
              </div>
            </div>
          ) : (
            <div className="mt-3 rounded-lg bg-rose-950/45 border border-rose-500/45 p-3 text-left text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 text-rose-300 font-bold">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Ya consumiste tus {totalLives} vidas en esta partida</span>
              </div>
              <p className="text-slate-200 leading-relaxed">
                Para revivir con tu barco, imperios y armas actuales, solicita una{' '}
                <b className="text-amber-300">Vida Extra vía Bre-B (@3155552964)</b> (queda{' '}
                <b>En revisión</b> hasta que el desarrollador la apruebe) o inicia una nueva partida.
              </p>
            </div>
          )}

          <div className="mt-4 py-3 border-y border-[#183750] grid grid-cols-3 gap-2 text-xs">
            <div>
              <div className="text-slate-400">Nivel</div>
              <div className="font-mono-num font-bold text-slate-100 mt-0.5">{state.level}</div>
            </div>
            <div>
              <div className="text-slate-400">Enemigos</div>
              <div className="font-mono-num font-bold text-amber-300 mt-0.5">{state.stats.kills}</div>
            </div>
            <div>
              <div className="text-slate-400">Islas</div>
              <div className="font-mono-num font-bold text-sky-300 mt-0.5">{state.stats.islandsVisited}</div>
            </div>
          </div>

          <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
            {livesLeft > 0 ? (
              <button
                type="button"
                onClick={onRespawnCheckpoint}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm cursor-pointer"
              >
                Reaparecer en Punto de Control
              </button>
            ) : (
              <button
                type="button"
                onClick={onBuyExtraLife}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Heart className="w-4 h-4" />
                <span>Solicitar Vida Extra (Bre-B)</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRestart}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#133047] hover:bg-[#1a405e] border border-[#2c5a80] text-slate-100 font-semibold text-sm cursor-pointer"
            >
              Nueva partida
            </button>
          </div>
          <div className="mt-4 pt-2.5 border-t border-[#183750] text-[11px] text-slate-400">
            Créditos: <span className="text-amber-300 font-semibold">Ruben Correa</span>
          </div>
        </div>
      )}
    </div>
  );
});

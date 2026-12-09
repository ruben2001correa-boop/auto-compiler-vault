import {
  Award,
  Flame,
  Globe,
  Heart,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Sliders,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import pirateOceanHorizonImg from '../assets/images/pirate_ocean_horizon_1796218954616.jpg';
import {
  DIFFICULTY_CATALOG,
  MAX_FREE_DEATHS,
  getDifficultyModifiers,
  getRemainingLives,
} from '../game/constants';
import { t } from '../game/i18n';
import type { RoomUiSnapshot } from '../game/multiplayer';
import type { DifficultyLevel, PersistentState } from '../game/types';
import { InstallAppButton } from './InstallAppModal';
import { StrawHatIndicator, computeStrawHatOffset } from './StrawHatIndicator';

type MenuHatTargetKey =
  | 'continue'
  | 'new'
  | 'multiplayer'
  | 'settings'
  | 'install'
  | 'credits'
  | 'donations';

interface TitleMenuViewProps {
  state: PersistentState;
  hasSave: boolean;
  onStartNew: () => void;
  onContinue: () => void;
  onOpenSettings?: () => void;
  onOpenAccount?: () => void;
  onChangeDifficulty?: (diff: DifficultyLevel) => void;
  onToggleSound?: () => void;
  onChangeLanguage?: (lang: 'es' | 'en') => void;
  onOpenDonations?: () => void;
  onOpenCredits?: () => void;
  onOpenInstall?: () => void;
  onOpenMultiplayer?: () => void;
  roomSnapshot?: RoomUiSnapshot;
  isFullscreen?: boolean;
  fullscreenSupported?: boolean;
  onToggleFullscreen?: () => void;
}

const SPLASH_TEXT_ES = [
  '¡El mar no perdona!',
  '¡Izad las velas!',
  'Rumbo al Gran Tesoro',
  '¡Cuidado con los Reyes del Mar!',
];

const SPLASH_TEXT_EN = [
  'The sea forgives no one!',
  'Hoist the sails!',
  'Bound for the Grand Treasure',
  'Beware the Sea Kings!',
];

function checkCompactLandscape(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth > window.innerHeight && window.innerHeight <= 520;
}

export function TitleMenuView({
  state,
  hasSave,
  onStartNew,
  onContinue,
  onOpenSettings,
  onOpenAccount,
  onChangeDifficulty,
  onToggleSound,
  onChangeLanguage,
  onOpenDonations,
  onOpenCredits,
  onOpenInstall,
  onOpenMultiplayer,
  roomSnapshot,
  isFullscreen = false,
  fullscreenSupported = false,
  onToggleFullscreen,
}: TitleMenuViewProps) {
  const lang = state.language || 'es';
  const livesLeft = getRemainingLives(state);
  const totalLives = MAX_FREE_DEATHS + (state.extraLivesPurchased || 0);
  const currentDiff = getDifficultyModifiers(state.difficulty);
  const roomConnected = roomSnapshot?.status === 'connected' && Boolean(roomSnapshot.roomName);
  const splashPool = lang === 'en' ? SPLASH_TEXT_EN : SPLASH_TEXT_ES;
  const splashIndex = Math.abs((state.dayCount || 1) + (state.level || 1)) % splashPool.length;
  const splashPhrase = splashPool[splashIndex];

  const [isCompactLandscape, setIsCompactLandscape] = useState<boolean>(() =>
    checkCompactLandscape()
  );
  const defaultHatKey: MenuHatTargetKey = hasSave ? 'continue' : 'new';
  const [activeHatKey, setActiveHatKey] = useState<MenuHatTargetKey>(defaultHatKey);
  const menuStackRef = useRef<HTMLDivElement | null>(null);
  const targetRefs = useRef<Partial<Record<MenuHatTargetKey, HTMLButtonElement | null>>>({});
  const [hatPos, setHatPos] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });

  useEffect(() => {
    if (!hasSave && activeHatKey === 'continue') {
      setActiveHatKey('new');
    }
  }, [hasSave, activeHatKey]);

  const updateHatPosition = useCallback(() => {
    const stackEl = menuStackRef.current;
    if (!stackEl) return;
    const rawTarget = targetRefs.current[activeHatKey];
    const fallbackTarget = targetRefs.current[defaultHatKey];
    const targetEl =
      rawTarget && rawTarget.getBoundingClientRect().width > 0 ? rawTarget : fallbackTarget;
    if (!targetEl) return;

    const nextPos = computeStrawHatOffset(
      stackEl.getBoundingClientRect(),
      targetEl.getBoundingClientRect()
    );
    setHatPos((prev) =>
      prev.x === nextPos.x && prev.y === nextPos.y && prev.visible === nextPos.visible
        ? prev
        : nextPos
    );
  }, [activeHatKey, defaultHatKey]);

  useLayoutEffect(() => {
    updateHatPosition();
  }, [updateHatPosition, hasSave, lang, roomConnected, isCompactLandscape]);

  useEffect(() => {
    const onResize = () => {
      setIsCompactLandscape(checkCompactLandscape());
      updateHatPosition();
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) updateHatPosition();
      });
    }
    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [updateHatPosition]);

  const registerTargetRef = (key: MenuHatTargetKey) => (el: HTMLButtonElement | null) => {
    targetRefs.current[key] = el;
  };

  const hatHandlers = (key: MenuHatTargetKey) => ({
    onMouseEnter: () => setActiveHatKey(key),
    onFocus: () => setActiveHatKey(key),
    onPointerDown: () => setActiveHatKey(key),
    onTouchStart: () => setActiveHatKey(key),
  });

  const renderDifficultySelector = (compact: boolean) => (
    <div className={compact ? 'space-y-1' : 'pt-1.5 space-y-2'}>
      <div
        className={`flex items-center justify-between gap-3 px-0.5 drop-shadow ${
          compact ? 'text-[11px]' : 'text-xs px-1 gap-4'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-100 shrink-0">
          <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{lang === 'en' ? 'Difficulty' : 'Dificultad'}</span>
        </span>
        <span className="font-mono-num text-slate-200 text-right truncate">
          <span style={{ color: currentDiff.badgeColor }} className="font-bold">
            {currentDiff.label}
          </span>
          {' · '}
          {currentDiff.graceDays}d {lang === 'en' ? 'truce' : 'tregua'}
        </span>
      </div>

      <div
        className={`flex flex-wrap gap-1 rounded-xl bg-[#061321]/90 border border-[#1f4568] ${
          compact ? 'p-1' : 'sm:grid sm:grid-cols-5 gap-1.5 p-1.5'
        }`}
        role="radiogroup"
        aria-label="Dificultad de Expedición"
      >
        {DIFFICULTY_CATALOG.map((d) => {
          const active = (state.difficulty || 'superviviente') === d.id;
          return (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChangeDifficulty?.(d.id)}
              title={`${d.label}: ${d.description}`}
              className={`flex-1 min-w-0 rounded-lg border text-center transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-300 ${
                compact
                  ? 'basis-[calc(33.33%-4px)] min-h-[32px] px-1.5 py-1'
                  : 'basis-[calc(33.33%-4px)] sm:basis-auto min-h-[40px] px-2 py-1.5'
              } ${
                active
                  ? 'bg-[#12314e] shadow-sm'
                  : 'bg-transparent border-transparent hover:bg-[#0d253b] opacity-80 hover:opacity-100'
              }`}
              style={{
                borderColor: active ? d.badgeColor : 'transparent',
              }}
            >
              <div
                className="text-[11px] font-extrabold leading-tight whitespace-nowrap"
                style={{ color: d.badgeColor }}
              >
                {d.label}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderActionButtons = (compact: boolean) => (
    <div
      ref={menuStackRef}
      className={
        compact
          ? 'relative w-full max-w-[350px] ml-auto space-y-1.5'
          : 'relative w-full max-w-[490px] space-y-3'
      }
    >
      <StrawHatIndicator x={hatPos.x} y={hatPos.y} visible={hatPos.visible} />

      <div className={compact ? 'w-full space-y-1.5' : 'w-full max-w-[396px] mx-auto space-y-2.5'}>
        {hasSave ? (
          <>
            <button
              ref={registerTargetRef('continue')}
              type="button"
              {...hatHandlers('continue')}
              onClick={onContinue}
              className={`w-full rounded-xl bg-amber-400 hover:bg-amber-300 active:translate-y-[1px] text-slate-950 font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-xl border-b-4 border-amber-600 active:border-b-2 transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-200 ${
                compact ? 'min-h-[38px] px-4 py-1.5 text-xs sm:text-sm' : 'min-h-[50px] px-5 py-2.5 text-sm sm:text-base'
              }`}
            >
              <Play className="w-4 h-4 shrink-0" />
              <span>{lang === 'en' ? 'Continue Expedition' : 'Continuar Expedición'}</span>
            </button>

            <button
              ref={registerTargetRef('new')}
              type="button"
              {...hatHandlers('new')}
              onClick={onStartNew}
              className={`w-full rounded-xl bg-[#0b2034]/92 hover:bg-[#13324f] active:translate-y-[1px] border border-[#2d587f] border-b-4 border-b-[#06121e] active:border-b-2 text-slate-100 font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-300 ${
                compact ? 'min-h-[34px] px-3 py-1 text-xs' : 'min-h-[46px] px-4 py-2 text-sm'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0 text-amber-300" />
              <span>{lang === 'en' ? 'New Expedition' : 'Nueva Expedición'}</span>
            </button>
          </>
        ) : (
          <button
            ref={registerTargetRef('new')}
            type="button"
            {...hatHandlers('new')}
            onClick={onStartNew}
            className={`w-full rounded-xl bg-amber-400 hover:bg-amber-300 active:translate-y-[1px] text-slate-950 font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-xl border-b-4 border-amber-600 active:border-b-2 transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-200 ${
              compact ? 'min-h-[40px] px-4 py-1.5 text-xs sm:text-sm' : 'min-h-[52px] px-5 py-2.5 text-sm sm:text-base'
            }`}
          >
            <Play className="w-4 h-4 shrink-0" />
            <span>{lang === 'en' ? 'Play Expedition' : 'Jugar Expedición'}</span>
          </button>
        )}

        {onOpenMultiplayer && (
          <button
            ref={registerTargetRef('multiplayer')}
            type="button"
            {...hatHandlers('multiplayer')}
            onClick={onOpenMultiplayer}
            className={`w-full rounded-xl border border-b-4 active:border-b-2 active:translate-y-[1px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300 ${
              compact ? 'min-h-[34px] px-3 py-1 text-xs' : 'min-h-[46px] px-4 py-2 text-sm'
            } ${
              roomConnected
                ? 'bg-emerald-950/85 hover:bg-emerald-900/85 border-emerald-400/55 border-b-emerald-800 text-emerald-100'
                : 'bg-[#0b2034]/92 hover:bg-[#13324f] border-[#2d587f] border-b-[#06121e] text-cyan-100'
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span className="truncate">
              {roomConnected
                ? `Sala: ${roomSnapshot?.roomName} (${(roomSnapshot?.players.length || 0) + 1}/6)`
                : lang === 'en'
                  ? 'Multiplayer / Rooms'
                  : 'Multijugador / Salas'}
            </span>
          </button>
        )}

        {onOpenSettings && (
          <button
            ref={registerTargetRef('settings')}
            type="button"
            {...hatHandlers('settings')}
            onClick={onOpenSettings}
            className={`w-full rounded-xl bg-[#0b2034]/92 hover:bg-[#13324f] active:translate-y-[1px] border border-[#2d587f] border-b-4 border-b-[#06121e] active:border-b-2 text-slate-100 font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-300 ${
              compact ? 'min-h-[34px] px-3 py-1 text-xs' : 'min-h-[46px] px-4 py-2 text-sm'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>{lang === 'en' ? 'Settings & Controls' : 'Ajustes y Controles'}</span>
          </button>
        )}
      </div>

      {!compact && renderDifficultySelector(false)}

      {/* Secondary Utility Actions (Install / Credits / Bre-B Support) */}
      <div
        className={`flex flex-wrap items-center justify-center ${
          compact ? 'gap-1.5 pt-0.5' : 'gap-2 pt-1'
        }`}
      >
        <InstallAppButton
          onOpenGuide={onOpenInstall}
          buttonRef={registerTargetRef('install')}
          {...hatHandlers('install')}
        />

        {onOpenCredits && (
          <button
            ref={registerTargetRef('credits')}
            type="button"
            {...hatHandlers('credits')}
            onClick={onOpenCredits}
            className={`inline-flex items-center gap-1.5 rounded-lg bg-[#081928]/85 hover:bg-[#112e47] border border-[#254d70] text-amber-200 font-semibold text-xs cursor-pointer transition-colors whitespace-nowrap ${
              compact ? 'min-h-[34px] px-2.5 py-1' : 'min-h-[40px] px-3 py-1.5'
            }`}
          >
            <Award className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>{t(lang, 'credits')}</span>
          </button>
        )}

        {onOpenDonations && (
          <button
            ref={registerTargetRef('donations')}
            type="button"
            {...hatHandlers('donations')}
            onClick={onOpenDonations}
            className={`inline-flex items-center gap-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-400/40 text-rose-100 font-semibold text-xs cursor-pointer transition-colors whitespace-nowrap ${
              compact ? 'min-h-[34px] px-2.5 py-1' : 'min-h-[40px] px-3 py-1.5'
            }`}
          >
            <Heart className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>Apoyo Bre-B</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <section
      aria-label={t(lang, 'gameTitle')}
      className="relative w-full h-[100dvh] min-h-[100dvh] bg-[#04101c] text-slate-100 overflow-y-auto overflow-x-hidden flex flex-col justify-between safe-p-all"
    >
      {/* Full-screen oceanic pirate backdrop + layered contrast scrims (GPU-light, zero main-thread loop) */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-gradient-to-b from-[#07192a] via-[#061421] to-[#030a12]">
        <svg
          aria-hidden="true"
          viewBox="0 0 200 200"
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(85vw,560px)] h-[min(85vw,560px)] text-sky-300/[0.06]"
        >
          <circle cx="100" cy="100" r="82" fill="none" stroke="currentColor" strokeWidth="1" />
          <path
            d="M100 12 L112 88 L188 100 L112 112 L100 188 L88 112 L12 100 L88 88 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
          />
        </svg>
        <img
          src={pirateOceanHorizonImg}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className="w-full h-full object-cover object-center opacity-90"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(4, 14, 24, 0.56) 0%, rgba(4, 12, 22, 0.42) 52%, rgba(3, 9, 16, 0.86) 100%)',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#030a12]/72 via-transparent to-[#030a12]/90" />
      </div>

      {/* Top Corner Bar: Unboxed expedition state (left) + Quick Room & Account (right) */}
      <header
        className={`relative z-10 w-full flex flex-wrap items-center justify-between gap-2 ${
          isCompactLandscape ? 'px-4 pt-1.5' : 'px-4 pt-3 sm:px-7 sm:pt-5'
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-200/90 drop-shadow">
          <span>Marea Mutante Studio</span>
          {hasSave && (
            <>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="font-mono-num text-amber-200 font-semibold">
                {lang === 'en' ? `Day ${state.dayCount}` : `Día ${state.dayCount}`} · Nv.{state.level}
              </span>
            </>
          )}
          <span aria-hidden="true" className="text-slate-400 hidden sm:inline">·</span>
          <span style={{ color: currentDiff.badgeColor }} className="font-semibold hidden sm:inline">
            {currentDiff.label}
          </span>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {onOpenMultiplayer && (
            <button
              type="button"
              onClick={onOpenMultiplayer}
              className={`px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 backdrop-blur-[2px] focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                isCompactLandscape ? 'min-h-[34px] py-1' : 'min-h-[40px] py-1.5'
              } ${
                roomConnected
                  ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/55 text-emerald-100'
                  : 'bg-[#081928]/80 hover:bg-[#102c44] border-[#254d70] text-cyan-100'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span className="max-w-[160px] truncate">
                {roomConnected
                  ? `${roomSnapshot?.roomName} (${(roomSnapshot?.players.length || 0) + 1}/6)`
                  : lang === 'en'
                    ? 'Multiplayer'
                    : 'Salas / Online'}
              </span>
            </button>
          )}

          {onOpenAccount && (
            <button
              type="button"
              onClick={onOpenAccount}
              className={`px-3 rounded-lg bg-[#081928]/80 hover:bg-[#102c44] border border-[#254d70] text-sky-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 backdrop-blur-[2px] focus-visible:outline-2 focus-visible:outline-sky-300 ${
                isCompactLandscape ? 'min-h-[34px] py-1' : 'min-h-[40px] py-1.5'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span>{t(lang, 'account')}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content: 2-Column Compact Grid on Mobile Landscape (no scroll), Centered Stack on Portrait / Wide Desktop */}
      {isCompactLandscape ? (
        <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center px-4 py-1">
          <div className="w-full max-w-[780px] grid grid-cols-12 items-center gap-4">
            {/* Left Column: Compact Title, Splash & Difficulty */}
            <div className="col-span-6 space-y-2.5 text-left min-w-0">
              <div>
                <div className="text-[10px] font-semibold tracking-wide text-sky-200/95 mb-0.5 drop-shadow">
                  {t(lang, 'underworldMenu')}
                </div>
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-amber-50 uppercase leading-none drop-shadow-[0_4px_14px_rgba(2,8,16,0.92)] select-none">
                    {t(lang, 'gameTitle')}
                  </h1>
                  <span className="-rotate-3 text-[11px] font-extrabold text-amber-300 tracking-wide whitespace-nowrap drop-shadow-[0_2px_6px_rgba(0,0,0,0.96)] pointer-events-none">
                    {splashPhrase}
                  </span>
                </div>
                <div className="mt-1 h-0.5 w-16 rounded-full bg-amber-400/90 shadow-sm" />
                <p className="mt-1 text-[11px] text-sky-100/90 leading-snug line-clamp-2 drop-shadow">
                  {t(lang, 'subtitle')}
                </p>
              </div>

              {renderDifficultySelector(true)}
            </div>

            {/* Right Column: Compact Action Stack with Straw Hat Indicator */}
            <div className="col-span-6 min-w-0">{renderActionButtons(true)}</div>
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-4 sm:py-6">
          {/* Protagonist Title + Pirate Splash Text */}
          <div className="text-center mb-5 sm:mb-6 max-w-2xl w-full">
            <div className="text-[11px] sm:text-xs font-semibold tracking-wide text-sky-200/95 mb-1.5 drop-shadow">
              {t(lang, 'underworldMenu')}
            </div>

            <div className="relative inline-flex flex-col items-center">
              <h1 className="font-display text-5xl sm:text-7xl font-extrabold tracking-tight text-amber-50 uppercase leading-none drop-shadow-[0_6px_22px_rgba(2,8,16,0.92)] select-none">
                {t(lang, 'gameTitle')}
              </h1>

              <div className="mt-2 h-1 w-24 rounded-full bg-amber-400/90 shadow-md" />

              <span className="mt-3 md:mt-0 md:absolute md:left-[calc(100%+14px)] md:-top-1 -rotate-2 md:-rotate-6 text-xs sm:text-sm font-extrabold text-amber-300 tracking-wide whitespace-nowrap drop-shadow-[0_2px_6px_rgba(0,0,0,0.96)] pointer-events-none">
                {splashPhrase}
              </span>
            </div>

            <p className="mt-3.5 text-xs sm:text-sm text-sky-100/90 max-w-md mx-auto drop-shadow">
              {t(lang, 'subtitle')}
            </p>
          </div>

          {renderActionButtons(false)}
        </div>
      )}

      {/* Bottom Corner Row: Studio Signature + Lives (left) & Quick Audio/Language/Fullscreen (right) */}
      <footer
        className={`relative z-10 w-full flex flex-wrap items-end justify-between gap-2 text-xs ${
          isCompactLandscape ? 'px-4 pb-1.5' : 'px-4 pb-3 sm:px-7 sm:pb-5 gap-3'
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-300 drop-shadow">
          <span className="font-semibold text-slate-200">Marea Mutante Studio</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <button
            type="button"
            onClick={onOpenAccount}
            className={`font-mono-num font-semibold underline-offset-2 hover:underline cursor-pointer whitespace-nowrap ${
              isCompactLandscape ? 'min-h-[28px]' : 'min-h-[32px]'
            } ${livesLeft > 0 ? 'text-emerald-300' : 'text-rose-300'}`}
          >
            {lang === 'en' ? `Lives ${livesLeft}/${totalLives}` : `Vidas ${livesLeft}/${totalLives}`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              className={`px-3 rounded-lg bg-[#081928]/85 hover:bg-[#102c44] border border-[#254d70] text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                isCompactLandscape ? 'min-h-[34px] py-1' : 'min-h-[40px] py-1.5'
              }`}
            >
              {state.sound ? (
                <Volume2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span>{state.sound ? 'Audio ON' : lang === 'en' ? 'Muted' : 'Silencio'}</span>
            </button>
          )}

          {onChangeLanguage && (
            <button
              type="button"
              onClick={() => onChangeLanguage(lang === 'es' ? 'en' : 'es')}
              className={`px-3 rounded-lg bg-[#081928]/85 hover:bg-[#102c44] border border-[#254d70] text-xs font-semibold text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                isCompactLandscape ? 'min-h-[34px] py-1' : 'min-h-[40px] py-1.5'
              }`}
            >
              <span>{lang === 'es' ? 'ES' : 'EN'}</span>
            </button>
          )}

          {fullscreenSupported && onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className={`px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                isCompactLandscape ? 'min-h-[34px] py-1' : 'min-h-[40px] py-1.5'
              } ${
                isFullscreen
                  ? 'bg-emerald-950/75 border-emerald-400/50 text-emerald-200'
                  : 'bg-[#081928]/85 hover:bg-[#102c44] border-[#254d70] text-slate-100'
              }`}
              aria-label={isFullscreen ? t(lang, 'exitFullscreen') : t(lang, 'fullscreen')}
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {isFullscreen ? t(lang, 'exitFullscreen') : t(lang, 'fullscreen')}
              </span>
            </button>
          )}
        </div>
      </footer>
    </section>
  );
}

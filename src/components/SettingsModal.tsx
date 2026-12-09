import { Check, Gamepad2, Globe, Lock, Maximize2, Minimize2, MonitorSmartphone, RotateCcw, Sliders, Volume2, VolumeX, X } from 'lucide-react';
import { DEFAULT_GAME_SETTINGS } from '../game/constants';
import { UPCOMING_LANGUAGES, t, type SupportedLanguage } from '../game/i18n';
import { computeProgressiveMonsterGate } from '../game/islandEcology';
import { pickCreatorSupportPrompt } from '../game/supportPrompts';
import type { GameSettings, PersistentState } from '../game/types';
import { CustomSelect } from './CustomSelect';
import { SaveRecoverySection } from './SaveRecoverySection';

interface SettingsModalProps {
  open: boolean;
  sound: boolean;
  language: SupportedLanguage;
  settings: GameSettings;
  state?: PersistentState;
  gamepadConnected?: boolean;
  isFullscreen?: boolean;
  fullscreenSupported?: boolean;
  onToggleFullscreen?: () => void;
  onClose: () => void;
  onToggleSound: () => void;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  onChangeSettings: (next: Partial<GameSettings>) => void;
  onResetSettings: () => void;
  onImportSave?: (saveObj: Record<string, unknown>, sourceLabel: string) => void;
  onNotify?: (msg: string) => void;
}

export function SettingsModal({
  open,
  sound,
  language,
  settings,
  state,
  gamepadConnected = false,
  isFullscreen = false,
  fullscreenSupported = false,
  onToggleFullscreen,
  onClose,
  onToggleSound,
  onChangeLanguage,
  onChangeSettings,
  onResetSettings,
  onImportSave,
  onNotify,
}: SettingsModalProps) {
  if (!open) return null;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-[#030b14]/88 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 safe-p-all"
    >
      <div className="w-full max-w-2xl max-h-[90dvh] rounded-2xl bg-[#071625] border border-[#285075] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#0a1e31] border-b border-[#1c3d5b]">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/45 flex items-center justify-center">
              <Sliders className="w-5 h-5 text-sky-300" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-50">
                {t(language, 'settings')}
              </h2>
              <p className="text-xs text-slate-300">
                Ajusta controles, tamaño visual, orientación e idioma a tu gusto
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuraciones"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#112c44] hover:bg-[#1a4163] text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto deck-scroll p-4 space-y-4">
          {/* Audio & Gamepad Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onToggleSound}
              className="min-h-[48px] rounded-xl bg-[#0b1f31] border border-[#1f4263] hover:border-amber-400/60 px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                {sound ? (
                  <Volume2 className="w-5 h-5 text-amber-300" />
                ) : (
                  <VolumeX className="w-5 h-5 text-slate-400" />
                )}
                <div className="text-left">
                  <div className="text-sm font-bold text-slate-100">Audio y Efectos</div>
                  <div className="text-xs text-slate-400">
                    {sound ? 'Sonido activado' : 'Silenciado'}
                  </div>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                  sound ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700/60 text-slate-300'
                }`}
              >
                {sound ? 'ON' : 'OFF'}
              </span>
            </button>

            <div className="min-h-[48px] rounded-xl bg-[#0b1f31] border border-[#1f4263] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Gamepad2
                  className={`w-5 h-5 ${gamepadConnected ? 'text-emerald-300' : 'text-slate-400'}`}
                />
                <div>
                  <div className="text-sm font-bold text-slate-100">Control Bluetooth / USB</div>
                  <div className="text-xs text-slate-400">
                    {gamepadConnected
                      ? 'Mando detectado y activo'
                      : 'Conecta un control para jugar al instante'}
                  </div>
                </div>
              </div>
              <span
                className={`px-2 py-1 rounded-lg text-xs font-bold ${
                  gamepadConnected
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-[#071522] text-slate-400'
                }`}
              >
                {gamepadConnected ? 'ACTIVO' : 'LISTO'}
              </span>
            </div>
          </div>

          {/* Languages */}
          <div className="rounded-xl bg-[#0b1f31] border border-[#1f4263] p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <Globe className="w-4 h-4" />
              <span>{t(language, 'languages')}</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onChangeLanguage('es')}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-bold flex items-center justify-between cursor-pointer ${
                  language === 'es'
                    ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                    : 'bg-[#071522] border-[#1f4263] text-slate-200 hover:border-sky-400/50'
                }`}
              >
                <span>🇪🇸 Español</span>
                {language === 'es' && <Check className="w-4 h-4 text-amber-300" />}
              </button>
              <button
                type="button"
                onClick={() => onChangeLanguage('en')}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-bold flex items-center justify-between cursor-pointer ${
                  language === 'en'
                    ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                    : 'bg-[#071522] border-[#1f4263] text-slate-200 hover:border-sky-400/50'
                }`}
              >
                <span>🇺🇸 English</span>
                {language === 'en' && <Check className="w-4 h-4 text-amber-300" />}
              </button>
            </div>

            <div className="pt-1">
              <div className="text-xs font-semibold text-slate-400 mb-1.5">
                Idiomas adicionales en desarrollo:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {UPCOMING_LANGUAGES.map((ul) => (
                  <span
                    key={ul.code}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#071522] border border-[#183550] text-xs text-slate-300"
                  >
                    <span>{ul.label}</span>
                    <span className="text-[10px] font-bold text-amber-300">
                      · {ul.statusLabel[language]}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Sliders & Mobile Orientation / Twin Stick */}
          <div className="rounded-xl bg-[#0b1f31] border border-[#1f4263] p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-sky-300">
                <MonitorSmartphone className="w-4 h-4" />
                <span>Tamaño de Controles y Pantalla</span>
              </div>
              <button
                type="button"
                onClick={onResetSettings}
                className="min-h-[38px] px-2.5 py-1 rounded-lg bg-[#081726] hover:bg-[#112c45] border border-[#244c70] text-xs font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restablecer</span>
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-200 font-semibold">{t(language, 'hudScale')}</span>
                  <span className="font-mono-num text-amber-300 font-bold">
                    {Math.round(settings.hudScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.85}
                  max={1.25}
                  step={0.05}
                  value={settings.hudScale}
                  onChange={(e) => onChangeSettings({ hudScale: Number(e.target.value) })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-200 font-semibold">{t(language, 'joystickScale')}</span>
                  <span className="font-mono-num text-amber-300 font-bold">
                    {Math.round(settings.joystickScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.45}
                  step={0.05}
                  value={settings.joystickScale}
                  onChange={(e) => onChangeSettings({ joystickScale: Number(e.target.value) })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-200 font-semibold">{t(language, 'actionScale')}</span>
                  <span className="font-mono-num text-amber-300 font-bold">
                    {Math.round(settings.actionBtnScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.85}
                  max={1.45}
                  step={0.05}
                  value={settings.actionBtnScale}
                  onChange={(e) => onChangeSettings({ actionBtnScale: Number(e.target.value) })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-200 font-semibold">{t(language, 'joystickOpacity')}</span>
                  <span className="font-mono-num text-amber-300 font-bold">
                    {Math.round(settings.joystickOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.35}
                  max={1}
                  step={0.05}
                  value={settings.joystickOpacity}
                  onChange={(e) => onChangeSettings({ joystickOpacity: Number(e.target.value) })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="block text-xs font-semibold text-slate-200">
                {t(language, 'orientation')}
              </label>
              <CustomSelect
                value={settings.orientationPref}
                ariaLabel={t(language, 'orientation')}
                onChange={(val) =>
                  onChangeSettings({
                    orientationPref:
                      val === 'landscape' || val === 'portrait' ? val : 'auto',
                  })
                }
                options={[
                  { value: 'auto', label: t(language, 'orientationAuto') },
                  { value: 'landscape', label: t(language, 'orientationLandscape') },
                  { value: 'portrait', label: t(language, 'orientationPortrait') },
                ]}
              />
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-200">
                  Calidad Gráfica (PC sin GPU dedicada / Móvil)
                </label>
                <span className="font-mono-num text-emerald-300 font-bold uppercase">
                  {settings.graphicsQuality || 'medio'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['bajo', 'medio', 'alto'] as const).map((q) => {
                  const active = (settings.graphicsQuality || 'medio') === q;
                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onChangeSettings({ graphicsQuality: q })}
                      className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-bold capitalize cursor-pointer ${
                        active
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-[#071522] border-[#1f4263] text-slate-300 hover:border-sky-400/50'
                      }`}
                    >
                      {q === 'bajo' ? 'Bajo (Fluido)' : q === 'medio' ? 'Medio' : 'Alto'}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10.5px] text-slate-400">
                En <b>Bajo</b> o <b>Medio</b> se optimizan sombras/DPR para sostener FPS estables sin GPU dedicada.
              </p>
            </div>

            {(() => {
              const chunkR = Math.max(1, Math.min(4, Math.round(settings.chunkRenderRadius ?? 2)));
              const gridSide = chunkR * 2 + 1;
              const chunkPresets = [
                { val: 1, title: '1 · 3×3', sub: 'Ultra Fluido' },
                { val: 2, title: '2 · 5×5', sub: 'Estándar' },
                { val: 3, title: '3 · 7×7', sub: 'Amplio' },
                { val: 4, title: '4 · 9×9', sub: 'Horizonte' },
              ] as const;
              return (
                <div className="space-y-2 pt-1 rounded-xl bg-[#071522]/80 border border-[#1f4263] p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label htmlFor="chunk-render-radius-slider" className="font-semibold text-slate-200">
                      Radio de Chunks Renderizados (Distancia / Niebla)
                    </label>
                    <span className="font-mono-num text-cyan-300 font-bold">
                      {chunkR} ({gridSide}×{gridSide} chunks)
                    </span>
                  </div>
                  <input
                    id="chunk-render-radius-slider"
                    type="range"
                    min={1}
                    max={4}
                    step={1}
                    value={chunkR}
                    onChange={(e) => onChangeSettings({ chunkRenderRadius: Number(e.target.value) })}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    {chunkPresets.map((p) => {
                      const active = chunkR === p.val;
                      return (
                        <button
                          key={p.val}
                          type="button"
                          onClick={() => onChangeSettings({ chunkRenderRadius: p.val })}
                          className={`min-h-[38px] px-1.5 py-1 rounded-lg border text-[11px] font-bold flex flex-col items-center justify-center leading-tight cursor-pointer ${
                            active
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                              : 'bg-[#081726] border-[#1f4263] text-slate-300 hover:border-sky-400/50'
                          }`}
                        >
                          <span>{p.title}</span>
                          <span className="text-[9.5px] font-normal opacity-80">{p.sub}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10.5px] text-slate-400">
                    Reduce el radio a <b>1 (3×3)</b> para ganar más FPS en móvil/TV; amplíalo a <b>3–4</b> para alejar la niebla de borde de chunks.
                  </p>
                </div>
              );
            })()}

            <button
              type="button"
              onClick={() => onChangeSettings({ twinStickMobile: !settings.twinStickMobile })}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#071522] border border-[#22476a] hover:border-cyan-400/60 flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="text-left">
                <div className="text-xs font-bold text-slate-100">{t(language, 'twinStick')}</div>
                <div className="text-[11px] text-slate-400">
                  Muestra un segundo joystick derecho para apuntar libremente mientras caminas en móvil
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 ${
                  settings.twinStickMobile
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {settings.twinStickMobile ? 'ACTIVO' : 'OFF'}
              </span>
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {fullscreenSupported && onToggleFullscreen && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className={`min-h-[46px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                    isFullscreen
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                      : 'bg-[#071522] border-[#22476a] hover:border-sky-400/60 text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2 text-left">
                    {isFullscreen ? (
                      <Minimize2 className="w-4 h-4 text-emerald-300 shrink-0" />
                    ) : (
                      <Maximize2 className="w-4 h-4 text-sky-300 shrink-0" />
                    )}
                    <div>
                      <div className="text-xs font-bold">
                        {isFullscreen ? t(language, 'exitFullscreen') : t(language, 'fullscreen')}
                      </div>
                      <div className="text-[10px] text-slate-400">Oculta barra de navegación</div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-black/30 text-[10px] font-bold">
                    {isFullscreen ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onChangeSettings({ autoFullscreen: !settings.autoFullscreen })}
                className="min-h-[46px] px-3 py-2 rounded-xl bg-[#071522] border border-[#22476a] hover:border-emerald-400/60 flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="text-left">
                  <div className="text-xs font-bold text-slate-100">{t(language, 'autoFullscreen')}</div>
                  <div className="text-[10px] text-slate-400">Activar automáticamente al jugar</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                    settings.autoFullscreen
                      ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {settings.autoFullscreen ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => onChangeSettings({ showPerfHud: !settings.showPerfHud })}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#071522] border border-[#22476a] hover:border-emerald-400/60 flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="text-left">
                <div className="text-xs font-bold text-slate-100">Diagnóstico Ligero (FPS y ms)</div>
                <div className="text-[11px] text-slate-400">
                  Muestra un indicador compacto de FPS, tiempo por frame y entidades activas sin afectar el rendimiento
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 ${
                  settings.showPerfHud
                    ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {settings.showPerfHud ? 'ON' : 'OFF'}
              </span>
            </button>

            {(() => {
              const monsterGate = computeProgressiveMonsterGate({
                playerLevel: state?.level || 1,
                dayCount: state?.dayCount || 1,
                raftLevel: state?.raft?.level || 1,
              });
              return (
                <div className="w-full rounded-xl bg-[#071522] border border-[#22476a] px-3 py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-start gap-2 text-left min-w-0">
                    <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-100">
                        Control Progresivo de Monstruos (Automático)
                      </div>
                      <div className="text-[11px] text-slate-400 leading-snug">
                        Escala según tu nivel ({state?.level || 1}), barco y días de travesía. Bloqueado para proteger el equilibrio del mundo.
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-amber-500/20 border border-amber-400/45 text-amber-200 shrink-0 whitespace-nowrap">
                    N{monsterGate.tier} · {monsterGate.label}
                  </span>
                </div>
              );
            })()}
          </div>

          <SaveRecoverySection
            state={state}
            onImportSave={onImportSave}
            onNotify={onNotify}
          />

          {(() => {
            const prompt = pickCreatorSupportPrompt(state?.dayCount || 1, 'settings');
            return (
              <div className="rounded-xl bg-[#091a2a] border border-amber-400/30 p-3 text-[11px] text-slate-300 leading-snug">
                <span className="font-bold text-amber-300">{prompt.title}: </span>
                {prompt.body}
              </div>
            );
          })()}
        </div>

        <div className="px-4 py-3 bg-[#0a1e31] border-t border-[#1c3d5b] flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400">
            Predeterminado: {Math.round(DEFAULT_GAME_SETTINGS.joystickScale * 100)}%
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm cursor-pointer"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}

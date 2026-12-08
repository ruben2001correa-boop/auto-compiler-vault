import { useEffect, useRef, useState } from 'react';
import { hasSavedProgress, loadStateWithRecovery } from '../game/constants';

export const STUDIO_INTRO_VIDEO_SRC =
  '/assets/aistudio/1032392429_1796130075327695_9845c43e.mp4';
export const LOADING_SCENE_VIDEO_SRC =
  '/assets/aistudio/127293113_1796077930884251_6734214f.mp4';

const STUDIO_SAFETY_TIMEOUT_MS = 13500;
const STUDIO_ERROR_HOLD_MS = 2200;
const LOADING_SAFETY_TIMEOUT_MS = 13500;
const LOADING_ERROR_HOLD_MS = 2200;
const FONTS_WAIT_CAP_MS = 1500;

export type BootStage = 'studio' | 'loading' | 'done';

interface BootSequenceOverlayProps {
  active: boolean;
  soundEnabled: boolean;
  onComplete: () => void;
}

export function resolveInitialBootMute(soundEnabled: boolean): boolean {
  return !soundEnabled;
}

export function releaseBootVideoElement(el: HTMLVideoElement | null): void {
  if (!el) return;
  try {
    el.pause();
    el.onended = null;
    el.onerror = null;
    el.ontimeupdate = null;
    el.onloadedmetadata = null;
    el.removeAttribute('src');
    el.load();
  } catch {
    // ignore media cleanup errors on older WebViews
  }
}

export function computeBootProgressPct(
  initProgressPct: number,
  videoProgressPct: number
): number {
  const safeInit = Math.max(0, Math.min(100, initProgressPct));
  const safeVideo = Math.max(0, Math.min(100, videoProgressPct));
  return Math.max(0, Math.min(100, Math.round(safeInit * 0.45 + safeVideo * 0.55)));
}

/**
 * Starts a boot video with sound active by default whenever `soundEnabled` is true.
 * If the browser/WebView blocks unmuted autoplay due to missing prior interaction,
 * falls back cleanly to muted playback so the sequence never freezes or stalls.
 */
async function startBootVideoPlayback(
  videoEl: HTMLVideoElement,
  soundEnabled: boolean,
  onFallbackMuted: () => void,
  onHardFailure: () => void
): Promise<void> {
  const wantMuted = resolveInitialBootMute(soundEnabled);
  try {
    videoEl.defaultMuted = wantMuted;
    videoEl.muted = wantMuted;
    const res = videoEl.play();
    if (res && typeof res.then === 'function') {
      await res;
    }
  } catch {
    if (!wantMuted) {
      try {
        videoEl.defaultMuted = true;
        videoEl.muted = true;
        onFallbackMuted();
        const retryRes = videoEl.play();
        if (retryRes && typeof retryRes.then === 'function') {
          await retryRes;
        }
        return;
      } catch {
        onHardFailure();
        return;
      }
    }
    onHardFailure();
  }
}

export function BootSequenceOverlay({
  active,
  soundEnabled,
  onComplete,
}: BootSequenceOverlayProps) {
  const [stage, setStage] = useState<BootStage>('studio');
  const [autoplayMutedFallback, setAutoplayMutedFallback] = useState<boolean>(false);
  const [videoFailed, setVideoFailed] = useState<boolean>(false);
  const [initProgress, setInitProgress] = useState<number>(0);
  const [initLabel, setInitLabel] = useState<string>('Verificando diario de a bordo...');
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [initDone, setInitDone] = useState<boolean>(false);
  const [loadingVideoDone, setLoadingVideoDone] = useState<boolean>(false);

  const studioVideoRef = useRef<HTMLVideoElement | null>(null);
  const loadingVideoRef = useRef<HTMLVideoElement | null>(null);
  const completedRef = useRef<boolean>(false);
  const stageAdvancedRef = useRef<boolean>(false);
  const errorTimerRef = useRef<number | null>(null);

  const effectiveMuted = resolveInitialBootMute(soundEnabled) || autoplayMutedFallback;

  // Allow first passive user tap/key anywhere to unmute if browser blocked unmuted autoplay
  useEffect(() => {
    if (!active || !soundEnabled || !autoplayMutedFallback) return;
    const activeVideo = stage === 'studio' ? studioVideoRef.current : loadingVideoRef.current;
    if (!activeVideo) return;

    const unlockAudio = () => {
      try {
        activeVideo.defaultMuted = false;
        activeVideo.muted = false;
        setAutoplayMutedFallback(false);
        if (activeVideo.paused) {
          void activeVideo.play().catch(() => {
            activeVideo.muted = true;
            setAutoplayMutedFallback(true);
          });
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
    window.addEventListener('keydown', unlockAudio, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [active, stage, soundEnabled, autoplayMutedFallback]);

  // Stage 1: Studio Intro ("Marea Mutante Studio") — strictly non-skippable
  useEffect(() => {
    if (!active || stage !== 'studio') return;
    stageAdvancedRef.current = false;
    setVideoFailed(false);
    setAutoplayMutedFallback(false);

    const advanceToLoading = () => {
      if (stageAdvancedRef.current) return;
      stageAdvancedRef.current = true;
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
        errorTimerRef.current = null;
      }
      releaseBootVideoElement(studioVideoRef.current);
      setStage('loading');
    };

    const safetyTimer = window.setTimeout(advanceToLoading, STUDIO_SAFETY_TIMEOUT_MS);

    const videoEl = studioVideoRef.current;
    if (videoEl) {
      void startBootVideoPlayback(
        videoEl,
        soundEnabled,
        () => setAutoplayMutedFallback(true),
        () => {
          setVideoFailed(true);
          if (errorTimerRef.current === null) {
            errorTimerRef.current = window.setTimeout(advanceToLoading, STUDIO_ERROR_HOLD_MS);
          }
        }
      );
    }

    return () => {
      window.clearTimeout(safetyTimer);
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
        errorTimerRef.current = null;
      }
      releaseBootVideoElement(studioVideoRef.current);
    };
  }, [active, stage, soundEnabled]);

  // Stage 2: Loading Scene ("One Pice · Supervivencia Marina en 2D") + Real Init Checks
  useEffect(() => {
    if (!active || stage !== 'loading') return;

    let cancelled = false;
    setVideoFailed(false);
    setAutoplayMutedFallback(false);
    setVideoProgress(0);
    setInitProgress(10);
    setInitLabel('Comprobando diario de a bordo y respaldos...');
    setInitDone(false);
    setLoadingVideoDone(false);

    const runInitTasks = async () => {
      try {
        hasSavedProgress();
        loadStateWithRecovery();
      } catch {
        // ignore storage errors on restricted private browsers
      }
      if (cancelled) return;
      setInitProgress(35);
      setInitLabel('Cargando preferencias y controles...');

      await new Promise<void>((r) => window.setTimeout(r, 180));
      if (cancelled) return;
      setInitProgress(62);
      setInitLabel('Sincronizando tipografía e interfaz marítima...');

      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await Promise.race([
          document.fonts.ready.then(() => undefined).catch(() => undefined),
          new Promise<void>((r) => window.setTimeout(r, FONTS_WAIT_CAP_MS)),
        ]);
      }
      if (cancelled) return;
      setInitProgress(88);
      setInitLabel('Preparando océano, islas y navío...');

      await new Promise<void>((r) => window.setTimeout(r, 180));
      if (cancelled) return;
      setInitProgress(100);
      setInitLabel('Listo para zarpar');
      setInitDone(true);
    };

    void runInitTasks();

    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) {
        setVideoProgress(100);
        setLoadingVideoDone(true);
        setInitProgress(100);
        setInitDone(true);
      }
    }, LOADING_SAFETY_TIMEOUT_MS);

    const videoEl = loadingVideoRef.current;
    if (videoEl) {
      void startBootVideoPlayback(
        videoEl,
        soundEnabled,
        () => {
          if (!cancelled) setAutoplayMutedFallback(true);
        },
        () => {
          if (cancelled) return;
          setVideoFailed(true);
          if (errorTimerRef.current === null) {
            errorTimerRef.current = window.setTimeout(() => {
              if (!cancelled) {
                setVideoProgress(100);
                setLoadingVideoDone(true);
              }
            }, LOADING_ERROR_HOLD_MS);
          }
        }
      );
    }

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
        errorTimerRef.current = null;
      }
      releaseBootVideoElement(loadingVideoRef.current);
    };
  }, [active, stage, soundEnabled]);

  // Complete boot ONLY when both real initialization AND Stage 2 video cycle finish
  useEffect(() => {
    if (!active || stage !== 'loading') return;
    if (!initDone || !loadingVideoDone || completedRef.current) return;
    completedRef.current = true;
    const exitTimer = window.setTimeout(() => {
      releaseBootVideoElement(studioVideoRef.current);
      releaseBootVideoElement(loadingVideoRef.current);
      setStage('done');
      onComplete();
    }, 260);
    return () => {
      window.clearTimeout(exitTimer);
    };
  }, [active, stage, initDone, loadingVideoDone, onComplete]);

  // Final safeguard on unmount or deactivation
  useEffect(() => {
    if (!active) {
      releaseBootVideoElement(studioVideoRef.current);
      releaseBootVideoElement(loadingVideoRef.current);
    }
    return () => {
      releaseBootVideoElement(studioVideoRef.current);
      releaseBootVideoElement(loadingVideoRef.current);
    };
  }, [active]);

  if (!active || stage === 'done') return null;

  const combinedProgress = computeBootProgressPct(initProgress, videoProgress);

  return (
    <div
      role="presentation"
      aria-label={
        stage === 'studio'
          ? 'Presentación de Marea Mutante Studio'
          : 'Cargando One Pice · Supervivencia Marina en 2D'
      }
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-[90] bg-[#040910] flex flex-col items-center justify-center overflow-hidden select-none safe-p-all"
    >
      {stage === 'studio' && (
        <div className="relative w-full h-full flex items-center justify-center bg-[#04080e]">
          {!videoFailed ? (
            <video
              ref={studioVideoRef}
              src={STUDIO_INTRO_VIDEO_SRC}
              autoPlay
              muted={effectiveMuted}
              playsInline
              preload="auto"
              disablePictureInPicture
              controlsList="nodownload nofullscreen noremoteplayback"
              onEnded={() => {
                if (!stageAdvancedRef.current) {
                  stageAdvancedRef.current = true;
                  releaseBootVideoElement(studioVideoRef.current);
                  setStage('loading');
                }
              }}
              onError={() => {
                setVideoFailed(true);
                if (errorTimerRef.current === null) {
                  errorTimerRef.current = window.setTimeout(() => {
                    if (!stageAdvancedRef.current) {
                      stageAdvancedRef.current = true;
                      releaseBootVideoElement(studioVideoRef.current);
                      setStage('loading');
                    }
                  }, STUDIO_ERROR_HOLD_MS);
                }
              }}
              className="w-full h-full max-w-full max-h-full object-contain pointer-events-none"
            />
          ) : (
            <div className="text-center px-6 space-y-2">
              <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-amber-300">
                Marea Mutante Studio
              </div>
              <p className="text-xs sm:text-sm text-slate-300">Presenta</p>
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#040910]/90 via-[#040910]/45 to-transparent flex items-end justify-center pb-5 px-4">
            <span className="text-xs font-medium tracking-wide text-slate-300/90">
              Marea Mutante Studio
            </span>
          </div>
        </div>
      )}

      {stage === 'loading' && (
        <div className="relative w-full h-full flex items-center justify-center bg-[#040a12]">
          {!videoFailed ? (
            <video
              ref={loadingVideoRef}
              src={LOADING_SCENE_VIDEO_SRC}
              autoPlay
              muted={effectiveMuted}
              playsInline
              preload="auto"
              disablePictureInPicture
              controlsList="nodownload nofullscreen noremoteplayback"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (Number.isFinite(v.duration) && v.duration > 0) {
                  setVideoProgress((v.currentTime / v.duration) * 100);
                }
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (Number.isFinite(v.duration) && v.duration > 0) {
                  setVideoProgress((v.currentTime / v.duration) * 100);
                }
              }}
              onEnded={() => {
                setVideoProgress(100);
                setLoadingVideoDone(true);
              }}
              onError={() => {
                setVideoFailed(true);
                if (errorTimerRef.current === null) {
                  errorTimerRef.current = window.setTimeout(() => {
                    setVideoProgress(100);
                    setLoadingVideoDone(true);
                  }, LOADING_ERROR_HOLD_MS);
                }
              }}
              className="w-full h-full max-w-full max-h-full object-contain pointer-events-none"
            />
          ) : (
            <div className="text-center px-6 space-y-2">
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-50">
                One Pice
              </h1>
              <p className="text-sm text-sky-200">Supervivencia Marina en 2D</p>
            </div>
          )}

          {/* Measured contrast scrim + real progress footer */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#030911]/95 via-[#030911]/80 to-transparent pt-14 pb-6 px-4 sm:px-8 flex justify-center">
            <div className="w-full max-w-md space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-slate-100 truncate">{initLabel}</span>
                <span className="font-mono-num font-bold text-amber-300 shrink-0">
                  {combinedProgress}%
                </span>
              </div>
              <div
                className="w-full h-2 rounded-full bg-[#0d2236] border border-[#1f4466] overflow-hidden"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={combinedProgress}
              >
                <div
                  className="h-full bg-amber-400 transition-transform duration-150 ease-out origin-left"
                  style={{ transform: `scaleX(${combinedProgress / 100})` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-300/90">
                <span>One Pice · Supervivencia Marina en 2D</span>
                <span>Marea Mutante Studio</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

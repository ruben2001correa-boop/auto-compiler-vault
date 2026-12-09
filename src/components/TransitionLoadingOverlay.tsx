import { Compass, DoorOpen, Home, Users } from 'lucide-react';
import { getTransitionPhaseLabel, type LoadingTransitionState } from '../game/loadingTransition';

interface TransitionLoadingOverlayProps {
  transition: LoadingTransitionState;
}

export function TransitionLoadingOverlay({ transition }: TransitionLoadingOverlayProps) {
  if (!transition.active || transition.phase === 'idle') return null;

  const pct = Math.max(8, Math.min(100, Math.round(transition.progress)));
  const phaseLabel = getTransitionPhaseLabel(transition.phase, transition.kind);

  const Icon =
    transition.kind === 'multiplayer_join'
      ? Users
      : transition.kind === 'enter_interior'
        ? Home
        : transition.kind === 'exit_instance'
          ? DoorOpen
          : Compass;

  return (
    <div
      role="status"
      aria-live="polite"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="fixed inset-0 z-[85] bg-[#04101c]/95 backdrop-blur-md flex items-center justify-center p-5 safe-p-all select-none"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#07192a] border border-cyan-400/50 shadow-[0_24px_64px_rgba(0,0,0,0.72)] p-6 space-y-5">
        <div className="flex items-center gap-4">
          <div className="relative w-14 h-14 rounded-2xl bg-cyan-500/15 border border-cyan-400/45 flex items-center justify-center shrink-0">
            <Icon className="w-7 h-7 text-amber-300 animate-pulse" />
            <span className="absolute -inset-1 rounded-2xl border border-cyan-300/30 animate-ping" style={{ animationDuration: '2.2s' }} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              ONE PICE · Navegación de Escena
            </div>
            <h2 className="font-display text-lg font-extrabold text-slate-50 truncate mt-0.5">
              {transition.title || 'Cargando zona...'}
            </h2>
            {transition.subtitle && (
              <p className="text-xs text-slate-300 mt-0.5 leading-snug">
                {transition.subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold">
            <span className="text-amber-200">{phaseLabel}</span>
            <span className="font-mono-num text-cyan-300 font-bold">{pct}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#040d17] border border-[#193d5d] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-400 to-amber-400 transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1 border-t border-[#153552]">
          <span>Aislamiento de recursos activo</span>
          <span className="text-emerald-300 font-semibold">Ciclo protegido</span>
        </div>
      </div>
    </div>
  );
}

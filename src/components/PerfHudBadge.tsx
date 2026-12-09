import { memo } from 'react';
import type { PerfSnapshot } from '../game/perfDiagnostics';

export const PerfHudBadge = memo(function PerfHudBadge({
  visible,
  snapshot,
}: {
  visible: boolean;
  snapshot: PerfSnapshot | null;
}) {
  if (!visible || !snapshot) return null;

  const realFps = snapshot.realFps ?? snapshot.fps;
  const engineCapFps = Math.round(1000 / Math.max(0.5, snapshot.avgFrameMs));
  const fpsColor =
    realFps >= 50
      ? 'text-emerald-300'
      : realFps >= 30
        ? 'text-amber-300'
        : 'text-rose-300';

  return (
    <div
      className="fixed bottom-2 right-2 z-20 pointer-events-none rounded-lg bg-[#04111d]/85 border border-[#1f4263] px-2.5 py-1 text-[10px] font-mono-num text-slate-300 shadow-lg flex items-center gap-2"
      aria-hidden="true"
    >
      <span className={`font-extrabold ${fpsColor}`}>{realFps} FPS</span>
      <span className="text-slate-300">
        {snapshot.avgFrameMs.toFixed(1)}ms{' '}
        <span className="text-slate-400">(p.{snapshot.worstFrameMs.toFixed(0)})</span>
      </span>
      <span className="text-emerald-200/90">Cap. {engineCapFps}</span>
      <span className="text-cyan-300">
        {snapshot.islandsCount}I · {snapshot.enemiesCount}E · {snapshot.botShipsCount}B
      </span>
      <span className="uppercase text-amber-300 font-bold">{snapshot.tierLabel}</span>
      {snapshot.adaptiveLevel > 0 && (
        <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-bold">
          AA·N{snapshot.adaptiveLevel}
        </span>
      )}
    </div>
  );
});

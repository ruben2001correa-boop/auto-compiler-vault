import { Compass, Crosshair, LocateFixed, MapPin, Minus, Plus, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  EnemyEntity,
  IslandEntity,
  PersistentState,
  PlayerEntity,
  RaftEntity,
  WorldNpcEntity,
} from '../game/types';
import { getMarineWantedLevel } from '../game/socialAndKingdoms';
import { getIslandFactionControl, getPirateRankInfo } from '../game/worldGen';
import type { ClaimedRoomIsland, RemotePlayerState, SharedWorldEvent } from '../game/multiplayer';
import type { ProximityVoiceSnapshot } from '../game/proximityVoice';

interface WorldMapModalProps {
  open: boolean;
  state: PersistentState;
  player: PlayerEntity;
  raft: RaftEntity;
  islands: IslandEntity[];
  enemies: EnemyEntity[];
  worldNpcs: WorldNpcEntity[];
  remotePlayers?: RemotePlayerState[];
  sharedEvents?: SharedWorldEvent[];
  claimedIslands?: ClaimedRoomIsland[];
  voiceSnapshot?: ProximityVoiceSnapshot;
  onToggleMuteVoicePeer?: (playerId: string) => void;
  onSetWaypoint: (waypoint: { x: number; y: number; label: string } | null) => void;
  onClose: () => void;
}

export function WorldMapModal({
  open,
  state,
  player,
  raft,
  islands,
  enemies,
  worldNpcs,
  remotePlayers = [],
  sharedEvents = [],
  claimedIslands = [],
  voiceSnapshot,
  onToggleMuteVoicePeer,
  onSetWaypoint,
  onClose,
}: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [center, setCenter] = useState<{ x: number; y: number }>({ x: player.x, y: player.y });
  const [zoom, setZoom] = useState<number>(0.16);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number; dpr: number }>({
    w: 0,
    h: 0,
    dpr: 1,
  });
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startCenterX: number;
    startCenterY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setCenter({ x: player.x, y: player.y });
    } else {
      dragRef.current = null;
    }
  }, [open, player.x, player.y]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId: number | null = null;
    let timerId: number | null = null;

    const syncCanvasSize = () => {
      const target = canvasRef.current;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      setViewportSize((prev) =>
        prev.w === w && prev.h === h && prev.dpr === dpr ? prev : { w, h, dpr }
      );
    };

    const handleOrientation = () => {
      syncCanvasSize();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(syncCanvasSize);
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(syncCanvasSize, 120);
    };

    syncCanvasSize();
    rafId = window.requestAnimationFrame(syncCanvasSize);

    const observeTarget = canvas.parentElement || canvas;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCanvasSize) : null;
    ro?.observe(observeTarget);
    window.addEventListener('resize', syncCanvasSize);
    window.addEventListener('orientationchange', handleOrientation);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
      window.removeEventListener('orientationchange', handleOrientation);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width || viewportSize.w || 280));
    const h = Math.max(1, Math.round(rect.height || viewportSize.h || 220));
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(dpr, dpr);

    // Ocean backdrop
    ctx.fillStyle = '#041423';
    ctx.fillRect(0, 0, w, h);

    const worldToScreen = (wx: number, wy: number) => ({
      sx: w / 2 + (wx - center.x) * zoom,
      sy: h / 2 + (wy - center.y) * zoom,
    });

    // Tactical grid every 500 world units
    const gridStep = 500;
    const minWx = center.x - w / (2 * zoom);
    const maxWx = center.x + w / (2 * zoom);
    const minWy = center.y - h / (2 * zoom);
    const maxWy = center.y + h / (2 * zoom);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
    ctx.lineWidth = 1;
    const startGx = Math.floor(minWx / gridStep) * gridStep;
    const startGy = Math.floor(minWy / gridStep) * gridStep;
    for (let gx = startGx; gx <= maxWx; gx += gridStep) {
      const { sx } = worldToScreen(gx, 0);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }
    for (let gy = startGy; gy <= maxWy; gy += gridStep) {
      const { sy } = worldToScreen(0, gy);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }

    // Islands
    for (const isl of islands) {
      const { sx, sy } = worldToScreen(isl.x, isl.y);
      const rad = Math.max(7, isl.radius * zoom);
      if (sx + rad < -40 || sx - rad > w + 40 || sy + rad < -40 || sy - rad > h + 40) continue;

      const offlineClaim = claimedIslands.find(
        (c) => c.islandId === isl.id && !c.online && c.ownerId !== state.playerProfile.id
      );
      const hasMarineHq = isl.nodes.some((n) => n.kind === 'marine_hq' && !n.depleted);
      const hasMarineCheckpoint = isl.nodes.some(
        (n) => (n.kind === 'marine_checkpoint' || n.kind === 'marine_hq') && !n.depleted
      );
      const control = getIslandFactionControl(isl);
      ctx.fillStyle = offlineClaim
        ? 'rgba(148, 163, 184, 0.42)'
        : state.hqIslandId === isl.id
          ? 'rgba(52, 211, 153, 0.58)'
          : control === 'neutral_safe'
            ? 'rgba(16, 185, 129, 0.65)'
            : control === 'marina_gov' || hasMarineHq
              ? 'rgba(37, 99, 235, 0.52)'
              : control === 'pirate'
                ? 'rgba(225, 29, 72, 0.48)'
                : isl.dangerous
                  ? 'rgba(249, 115, 22, 0.4)'
                  : 'rgba(132, 204, 22, 0.34)';
      ctx.strokeStyle = offlineClaim
        ? '#cbd5e1'
        : control === 'neutral_safe'
          ? '#ffffff'
          : isl.pirateRank
            ? getPirateRankInfo(isl.pirateRank).color
            : control === 'marina_gov' || hasMarineHq
              ? '#93c5fd'
              : state.hqIslandId === isl.id
                ? '#6ee7b7'
                : '#38bdf8';
      ctx.lineWidth = offlineClaim || control === 'neutral_safe' || hasMarineHq ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
      if (offlineClaim) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.stroke();
      }

      if (control === 'neutral_safe') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx - 3.5, sy);
        ctx.lineTo(sx + 3.5, sy);
        ctx.moveTo(sx, sy - 3.5);
        ctx.lineTo(sx, sy + 3.5);
        ctx.stroke();
      }

      // Marine HQ / Checkpoint indicator on island
      if (hasMarineHq && !offlineClaim) {
        ctx.fillStyle = '#1d4ed8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.fillRect(sx - 5, sy - 5, 10, 10);
        ctx.strokeRect(sx - 5, sy - 5, 10, 10);
      } else if (hasMarineCheckpoint && !offlineClaim) {
        ctx.fillStyle = '#2563eb';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.2;
        ctx.fillRect(sx - rad * 0.65 - 3, sy - rad * 0.5 - 3, 6, 6);
        ctx.strokeRect(sx - rad * 0.65 - 3, sy - rad * 0.5 - 3, 6, 6);
      }

      // Mystery or Easter egg indicator on island (only if NOT already found globally!)
      const hasUndiscoveredMystery =
        !offlineClaim &&
        isl.nodes.some(
          (n) =>
            (n.kind === 'mystery_monolith' || n.kind === 'easter_egg') &&
            !n.depleted &&
            !(n.mysteryId && state.discoveredMysteries?.includes(n.mysteryId))
        );
      if (hasUndiscoveredMystery) {
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.arc(sx + rad * 0.45, sy - rad * 0.45, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (zoom >= 0.08) {
        ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = offlineClaim ? '#cbd5e1' : hasMarineHq ? '#93c5fd' : '#e2e8f0';
        const suffix = offlineClaim
          ? ` (🌫️ ${offlineClaim.ownerName})`
          : state.hqIslandId === isl.id
            ? ' (HQ)'
            : hasMarineHq
              ? ' [🏛️ Cuartel Marina]'
              : '';
        ctx.fillText(
          `${isl.cultureEmblem ? `${isl.cultureEmblem} ` : ''}${isl.name}${suffix}`,
          sx,
          sy + rad + 12
        );
      }
    }

    // World NPCs
    for (const npc of worldNpcs) {
      const { sx, sy } = worldToScreen(npc.x, npc.y);
      ctx.fillStyle = npc.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Active Boss Territory Circles & Enemies
    for (const e of enemies) {
      if (typeof e.homeX === 'number' && typeof e.homeY === 'number' && typeof e.territoryRadius === 'number') {
        const homePt = worldToScreen(e.homeX, e.homeY);
        ctx.save();
        ctx.strokeStyle = e.isBoss ? 'rgba(244, 63, 94, 0.55)' : 'rgba(251, 146, 60, 0.4)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(homePt.sx, homePt.sy, Math.max(8, e.territoryRadius * zoom), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const { sx, sy } = worldToScreen(e.x, e.y);
      if (e.kind === 'gov_agent') {
        ctx.save();
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 4.5);
        ctx.lineTo(sx + 4.5, sy);
        ctx.lineTo(sx, sy + 4.5);
        ctx.lineTo(sx - 4.5, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        continue;
      }
      const isRevUnit = e.kind === 'rev_raider' || e.kind === 'rev_commander';
      const isMarineUnit =
        e.kind === 'marine_patrol' ||
        e.kind === 'marine_captain' ||
        e.kind === 'marine_vice_admiral' ||
        e.kind === 'marine_admiral' ||
        e.kind === 'marine_fleet_admiral';
      ctx.fillStyle =
        isRevUnit
          ? '#10b981'
          : isMarineUnit
          ? '#60a5fa'
          : e.bountyId
            ? '#facc15'
            : e.isLeviathan
              ? '#22d3ee'
              : e.isBoss || e.isSemiBoss
                ? '#f43f5e'
                : '#fb923c';
      ctx.beginPath();
      ctx.arc(
        sx,
        sy,
        e.isLeviathan ||
          e.isBoss ||
          e.bountyId ||
          e.kind === 'marine_captain' ||
          e.kind === 'marine_vice_admiral' ||
          e.kind === 'marine_admiral' ||
          e.kind === 'marine_fleet_admiral'
          ? 5
          : 2.8,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Active Story Mission Marker (Cyan)
    const activeStory = state.storyMissions.find(
      (m) => m.status === 'active' && typeof m.markerX === 'number' && typeof m.markerY === 'number'
    );
    if (activeStory && typeof activeStory.markerX === 'number' && typeof activeStory.markerY === 'number') {
      const { sx, sy } = worldToScreen(activeStory.markerX, activeStory.markerY);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Checkpoint (Emerald)
    if (state.checkpoint) {
      const { sx, sy } = worldToScreen(state.checkpoint.x, state.checkpoint.y);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(sx - 4, sy - 4, 8, 8);
    }

    // Player Raft (Amber square)
    {
      const { sx, sy } = worldToScreen(raft.x, raft.y);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.fillRect(sx - 5, sy - 5, 10, 10);
      ctx.strokeRect(sx - 5, sy - 5, 10, 10);
    }

    // Remote Room Captains & Shared Room Events
    for (const ev of sharedEvents) {
      const { sx, sy } = worldToScreen(ev.x, ev.y);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const rp of remotePlayers) {
      const { sx, sy } = worldToScreen(rp.x, rp.y);
      const pVoice = voiceSnapshot?.peerStates[rp.id];
      const isMuted = Boolean(pVoice?.mutedByUser);
      const isSpeaking = !isMuted && Boolean(pVoice?.speaking);
      const isMicOn = !isMuted && Boolean(pVoice?.micOn);

      if (isMuted || isSpeaking || isMicOn) {
        ctx.strokeStyle = isMuted ? '#f43f5e' : isSpeaking ? '#34d399' : '#22d3ee';
        ctx.lineWidth = isSpeaking ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, isSpeaking ? 9.5 : 8, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = isMuted ? '#64748b' : isSpeaking ? '#34d399' : '#38bdf8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const voiceBadge = isMuted ? '🔇' : isSpeaking ? '🎙️' : isMicOn ? '🔊' : '';
      if (zoom >= 0.08 || voiceBadge) {
        ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = isMuted ? '#fda4af' : isSpeaking ? '#a7f3d0' : '#bae6fd';
        const label =
          zoom >= 0.08
            ? `${voiceBadge ? `${voiceBadge} ` : ''}${rp.name}`
            : voiceBadge;
        ctx.fillText(label, sx, sy - 11);
      }
    }

    // Player (White circle)
    {
      const { sx, sy } = worldToScreen(player.x, player.y);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Custom Waypoint Marker (Magenta star/pin + dashed line from player)
    if (state.customWaypoint) {
      const pPos = worldToScreen(player.x, player.y);
      const wpPos = worldToScreen(state.customWaypoint.x, state.customWaypoint.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.7)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pPos.sx, pPos.sy);
      ctx.lineTo(wpPos.sx, wpPos.sy);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#e879f9';
      ctx.strokeStyle = '#fdf4ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wpPos.sx, wpPos.sy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '800 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f5d0fe';
      ctx.fillText(
        `📍 ${state.customWaypoint.label}`,
        wpPos.sx,
        wpPos.sy - 12
      );
    }

    ctx.restore();
  }, [open, viewportSize, center, zoom, islands, enemies, worldNpcs, remotePlayers, sharedEvents, claimedIslands, voiceSnapshot, player.x, player.y, raft.x, raft.y, state.hqIslandId, state.checkpoint, state.storyMissions, state.customWaypoint, state.discoveredMysteries, state.playerProfile.id]);

  if (!open) return null;

  const marineWanted = getMarineWantedLevel(state);
  const wpDist = state.customWaypoint
    ? Math.round(Math.hypot(state.customWaypoint.x - player.x, state.customWaypoint.y - player.y))
    : 0;

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore environments without pointer capture
    }
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCenterX: center.x,
      startCenterY: center.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d || !d.active || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startClientX;
    const dy = e.clientY - d.startClientY;
    if (Math.hypot(dx, dy) > 6) d.moved = true;
    setCenter({
      x: d.startCenterX - dx / zoom,
      y: d.startCenterY - dy / zoom,
    });
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    } else {
      dragRef.current = null;
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    if (!d || d.pointerId !== e.pointerId || d.moved) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (onToggleMuteVoicePeer && remotePlayers.length > 0) {
      const hitPlayer = remotePlayers.find((rp) => {
        const rpSx = w / 2 + (rp.x - center.x) * zoom;
        const rpSy = h / 2 + (rp.y - center.y) * zoom;
        return Math.hypot(rpSx - sx, rpSy - sy) <= 22;
      });
      if (hitPlayer) {
        onToggleMuteVoicePeer(hitPlayer.id);
        return;
      }
    }

    const wx = center.x + (sx - w / 2) / zoom;
    const wy = center.y + (sy - h / 2) / zoom;

    const hitIsl = islands.find((isl) => Math.hypot(isl.x - wx, isl.y - wy) <= Math.max(isl.radius, 80));
    const label = hitIsl ? `Rumbo: ${hitIsl.name}` : `Ruta (${Math.round(wx)}, ${Math.round(wy)})`;
    onSetWaypoint({ x: Math.round(wx), y: Math.round(wy), label });
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-[#030b14]/88 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5 safe-p-all"
    >
      <div className="w-full max-w-5xl h-[90dvh] rounded-2xl bg-[#071625] border border-[#2b5276] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#0b1f33] border-b border-[#204464]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-fuchsia-500/20 border border-fuchsia-400/55 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-fuchsia-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-100 truncate">
                Carta Náutica Táctica — Arrastra para explorar · Toca para marcar ruta
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                {state.customWaypoint
                  ? `📍 ${state.customWaypoint.label} (${wpDist}m) · `
                  : ''}
                Marina: {marineWanted.stars > 0 ? `${'★'.repeat(marineWanted.stars)} ` : '0★ · '}{marineWanted.label}{state.worldGovDecree ? ` · 🏛️ ${state.worldGovDecree}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {state.customWaypoint && (
              <button
                type="button"
                onClick={() => onSetWaypoint(null)}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/50 text-[11px] font-bold text-rose-200 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Quitar Marca</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-[#112c44] hover:bg-[#1a4163] text-slate-200 flex items-center justify-center cursor-pointer"
              aria-label="Cerrar mapa"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Interactive Canvas */}
        <div className="relative flex-1 min-h-0 bg-[#041423]">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            className="w-full h-full block touch-none cursor-crosshair"
          />

          {/* Zoom & Center Controls */}
          <div className="absolute right-3 bottom-3 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(0.65, z * 1.35))}
              className="w-10 h-10 rounded-xl bg-[#0a2135]/95 hover:bg-[#133654] border border-[#2c5a84] text-slate-100 flex items-center justify-center shadow-lg cursor-pointer"
              title="Acercar"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.05, z * 0.74))}
              className="w-10 h-10 rounded-xl bg-[#0a2135]/95 hover:bg-[#133654] border border-[#2c5a84] text-slate-100 flex items-center justify-center shadow-lg cursor-pointer"
              title="Alejar"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCenter({ x: player.x, y: player.y })}
              className="w-10 h-10 rounded-xl bg-sky-600/90 hover:bg-sky-500 border border-sky-300/60 text-white flex items-center justify-center shadow-lg cursor-pointer"
              title="Centrar en mi posición"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>

          {/* Color Legend */}
          <div className="hidden sm:flex absolute left-3 bottom-3 px-2.5 py-1.5 rounded-lg bg-[#071828]/90 border border-[#1d4261] text-[10px] text-slate-200 items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-white inline-block" /> Tú</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" /> Zona Segura</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 bg-blue-600 border border-white inline-block" /> Cuartel Marina</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> Isla Pirata</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-slate-400 border border-dashed border-slate-200 inline-block" /> Niebla Offline</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rotate-45 bg-slate-100 border border-amber-400 inline-block" /> Gob. Mundial</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full border border-rose-400 inline-block" /> Territorio Jefe</span>
          </div>
        </div>

        {/* Quick Voice Mute Strip when players are in room */}
        {remotePlayers.length > 0 && onToggleMuteVoicePeer && (
          <div className="px-3 py-1.5 bg-[#081a2b] border-t border-[#1c3d59] flex items-center gap-1.5 overflow-x-auto deck-scroll text-[11px]">
            <span className="text-cyan-300 font-bold shrink-0 mr-1">
              🎙️ Voz en Sala (toca capitán en mapa o aquí para silenciar):
            </span>
            {remotePlayers.map((rp) => {
              const pVoice = voiceSnapshot?.peerStates[rp.id];
              const muted = Boolean(pVoice?.mutedByUser);
              const speaking = !muted && Boolean(pVoice?.speaking);
              const micOn = !muted && Boolean(pVoice?.micOn);
              return (
                <button
                  key={rp.id}
                  type="button"
                  onClick={() => onToggleMuteVoicePeer(rp.id)}
                  className={`px-2 py-1 rounded-lg border font-semibold whitespace-nowrap cursor-pointer inline-flex items-center gap-1 ${
                    muted
                      ? 'bg-rose-500/15 border-rose-400/50 text-rose-200'
                      : speaking
                        ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-200'
                        : micOn
                          ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                          : 'bg-[#0e263c] border-[#23486b] text-slate-300'
                  }`}
                  title={muted ? `Activar voz de ${rp.name}` : `Silenciar voz de ${rp.name}`}
                >
                  {muted ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                  ) : (
                    <Volume2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        speaking ? 'text-emerald-300' : micOn ? 'text-cyan-300' : 'text-slate-400'
                      }`}
                    />
                  )}
                  <span className="max-w-[110px] truncate">{rp.name}</span>
                  <span className="text-[9px] opacity-85">
                    {muted ? '🔇' : speaking ? '🎙️' : micOn ? '🔊' : 'OFF'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Focus & Waypoint Presets Bar */}
        <div className="px-3 py-2 bg-[#0a1e30] border-t border-[#1c3d59] flex items-center gap-1.5 overflow-x-auto deck-scroll text-[11px]">
          <span className="text-slate-400 font-bold shrink-0 mr-1 flex items-center gap-1">
            <Crosshair className="w-3.5 h-3.5 text-fuchsia-300" /> Ir / Marcar:
          </span>
          {islands.slice(0, 12).map((isl) => (
            <button
              key={isl.id}
              type="button"
              onClick={() => {
                setCenter({ x: isl.x, y: isl.y });
                onSetWaypoint({ x: Math.round(isl.x), y: Math.round(isl.y), label: isl.name });
              }}
              className="px-2.5 py-1 rounded-lg bg-[#102940] hover:bg-[#183d5e] border border-[#244e75] text-slate-200 font-semibold whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
            >
              <MapPin className="w-3 h-3 text-fuchsia-300 shrink-0" />
              <span>{isl.cultureEmblem ? `${isl.cultureEmblem} ` : ''}{isl.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

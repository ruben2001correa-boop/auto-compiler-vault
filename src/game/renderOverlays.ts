import { getRaftHalfSize } from './constants';
import { drawCachedRadialGlow, type GradientStop } from './renderGradients';
import {
  drawArticulatedTopDownAvatar,
  drawStyledWorldVessel,
  type ArticulatedAvatarOptions,
  type TorchLightKind,
} from './shipAndWorldTextures';
import { getIslandFactionControl, getPirateRankInfo } from './worldGen';
import type { RemotePlayerState } from './multiplayer';
import type {
  EnemyEntity,
  GraphicsQualityMode,
  IslandEntity,
  PersistentState,
  PlayerEntity,
  RaftEntity,
  RescueBoatEntity,
  WorldBotShipEntity,
} from './types';
import type { ClaimedRoomIsland } from './multiplayer';

const BARRIER_GLOW_STOPS: readonly GradientStop[] = [
  [0, 'rgba(52, 211, 153, 0.04)'],
  [0.68, 'rgba(16, 185, 129, 0.16)'],
  [1, 'rgba(103, 232, 249, 0.42)'],
];

const OVERLAY_TEXT_WIDTH_CACHE = new Map<string, number>();
const offlineClaimIdsScratch = new Set<string>();

function measureOverlayTextWidth(
  ctx: CanvasRenderingContext2D,
  fontKey: string,
  text: string
): number {
  const key = `${fontKey}|${text}`;
  const hit = OVERLAY_TEXT_WIDTH_CACHE.get(key);
  if (hit !== undefined) return hit;
  const w = ctx.measureText(text).width;
  if (OVERLAY_TEXT_WIDTH_CACHE.size >= 512) {
    const first = OVERLAY_TEXT_WIDTH_CACHE.keys().next().value;
    if (first !== undefined) OVERLAY_TEXT_WIDTH_CACHE.delete(first);
  }
  OVERLAY_TEXT_WIDTH_CACHE.set(key, w);
  return w;
}

const REMOTE_PLAYER_COAT_PALETTES: ReadonlyArray<{
  coat: string;
  lapel: string;
  hatColor: string;
  hatTrim: string;
  hatStyle: ArticulatedAvatarOptions['hatStyle'];
}> = [
  { coat: '#1e3a8a', lapel: '#1d4ed8', hatColor: '#0f172a', hatTrim: '#38bdf8', hatStyle: 'tricorn' },
  { coat: '#9f1239', lapel: '#be123c', hatColor: '#dc2626', hatTrim: '#fde047', hatStyle: 'bandana' },
  { coat: '#0f766e', lapel: '#115e59', hatColor: '#b45309', hatTrim: '#fde68a', hatStyle: 'straw' },
  { coat: '#581c87', lapel: '#7e22ce', hatColor: '#1e1b4b', hatTrim: '#e879f9', hatStyle: 'tricorn' },
  { coat: '#9a3412', lapel: '#c2410c', hatColor: '#7c2d12', hatTrim: '#fbbf24', hatStyle: 'bandana' },
  { coat: '#1e293b', lapel: '#334155', hatColor: '#0f172a', hatTrim: '#22d3ee', hatStyle: 'hood' },
  { coat: '#065f46', lapel: '#047857', hatColor: '#14532d', hatTrim: '#6ee7b7', hatStyle: 'bandana' },
  { coat: '#854d0e', lapel: '#a16207', hatColor: '#451a03', hatTrim: '#fde047', hatStyle: 'tricorn' },
];

function hashPlayerKey(raw: string): number {
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getRemotePlayerAvatarStyle(
  rp: RemotePlayerState,
  isSameClan: boolean
): Omit<ArticulatedAvatarOptions, 'x' | 'y' | 'angle' | 'time' | 'quality'> {
  const hash = hashPlayerKey(rp.id || rp.name || 'cap');
  const pal = REMOTE_PLAYER_COAT_PALETTES[hash % REMOTE_PLAYER_COAT_PALETTES.length];
  const weaponChoices: ReadonlyArray<ArticulatedAvatarOptions['weapon']> = ['sword', 'spear', 'rifle', 'pistol'];
  const weapon = rp.level >= 12 ? weaponChoices[hash % weaponChoices.length] : hash % 2 === 0 ? 'sword' : 'spear';
  const torchKind: TorchLightKind = isSameClan ? 'ally_amber' : 'pirate_ember';

  if (rp.donorSkin) {
    return {
      coatColor: rp.swimming ? '#0e7490' : '#1e1b4b',
      lapelColor: '#10b981',
      strokeColor: isSameClan ? '#34d399' : '#fde047',
      beltColor: '#fde047',
      epauletColor: '#fbbf24',
      hatStyle: 'tricorn',
      hatColor: '#0f172a',
      hatTrimColor: '#fbbf24',
      plumeColor: '#10b981',
      weapon,
      weaponColor: '#fde047',
      torchKind,
    };
  }

  return {
    coatColor: rp.swimming ? '#0284c7' : pal.coat,
    lapelColor: rp.swimming ? '#0369a1' : pal.lapel,
    strokeColor: isSameClan ? '#34d399' : '#fb7185',
    beltColor: '#fbbf24',
    epauletColor: rp.level >= 15 ? '#fbbf24' : undefined,
    hatStyle: pal.hatStyle,
    hatColor: pal.hatColor,
    hatTrimColor: pal.hatTrim,
    weapon,
    weaponColor: rp.level >= 15 ? '#fbbf24' : '#e2e8f0',
    torchKind,
  };
}

function getWorldBotAvatarStyle(
  ship: WorldBotShipEntity
): Omit<ArticulatedAvatarOptions, 'x' | 'y' | 'angle' | 'time' | 'quality'> {
  const isAllied = Boolean(ship.isSabo || ship.alliedWithPlayer || ship.clanTag || ship.isRevolutionary);
  const torchKind: TorchLightKind = isAllied ? 'ally_amber' : 'pirate_ember';

  if (ship.isSabo) {
    return {
      coatColor: '#1e293b',
      lapelColor: '#334155',
      strokeColor: '#fb923c',
      beltColor: '#fb923c',
      epauletColor: '#f97316',
      hatStyle: 'tricorn',
      hatColor: '#0f172a',
      hatTrimColor: '#fb923c',
      plumeColor: '#f97316',
      weapon: 'staff',
      weaponColor: '#fb923c',
      torchKind: 'ally_amber',
    };
  }
  if (ship.isRevolutionary) {
    return {
      coatColor: '#047857',
      lapelColor: '#065f46',
      strokeColor: '#6ee7b7',
      beltColor: '#fde047',
      hatStyle: 'hood',
      hatColor: '#064e3b',
      hatTrimColor: '#34d399',
      weapon: 'rifle',
      weaponColor: '#6ee7b7',
      torchKind: 'ally_amber',
    };
  }
  if (isAllied) {
    return {
      coatColor: '#065f46',
      lapelColor: '#0f766e',
      strokeColor: '#34d399',
      beltColor: '#fde047',
      epauletColor: ship.tier === 'emperador' || ship.tier === 'rey_pirata' ? '#fbbf24' : undefined,
      hatStyle: ship.tier === 'novato' ? 'bandana' : 'tricorn',
      hatColor: '#064e3b',
      hatTrimColor: '#34d399',
      weapon: 'sword',
      weaponColor: '#e2e8f0',
      torchKind: 'ally_amber',
    };
  }
  if (ship.tier === 'rey_pirata' || ship.tier === 'emperador') {
    return {
      coatColor: '#450a0a',
      lapelColor: '#7f1d1d',
      strokeColor: '#fbbf24',
      beltColor: '#fde047',
      epauletColor: '#fbbf24',
      capeColor: '#7f1d1d',
      hatStyle: 'tricorn',
      hatColor: '#1e293b',
      hatTrimColor: '#fbbf24',
      plumeColor: '#ef4444',
      weapon: 'sword',
      weaponColor: '#fde047',
      torchKind,
    };
  }
  if (ship.tier === 'guerrero_mar' || ship.tier === 'supernova') {
    return {
      coatColor: '#312e81',
      lapelColor: '#4338ca',
      strokeColor: '#fb7185',
      beltColor: '#fbbf24',
      epauletColor: '#f59e0b',
      hatStyle: 'tricorn',
      hatColor: '#1e1b4b',
      hatTrimColor: '#fb923c',
      weapon: ship.tier === 'guerrero_mar' ? 'spear' : 'sword',
      weaponColor: '#e2e8f0',
      torchKind,
    };
  }
  return {
    coatColor: '#7c2d12',
    lapelColor: '#9a3412',
    strokeColor: '#fb7185',
    beltColor: '#fbbf24',
    hatStyle: 'bandana',
    hatColor: '#dc2626',
    hatTrimColor: '#fb923c',
    weapon: (ship.raftLevel || 1) >= 2 ? 'pistol' : 'sword',
    weaponColor: '#cbd5e1',
    torchKind,
  };
}

export interface MinimapRenderInputs {
  state: PersistentState;
  player: PlayerEntity;
  raft: RaftEntity;
  islands: IslandEntity[];
  enemies: EnemyEntity[];
  rescueBoats?: RescueBoatEntity[];
  remotePlayers?: RemotePlayerState[];
  worldBotShips?: WorldBotShipEntity[];
  claimedIslands?: ClaimedRoomIsland[];
}

export function getMinimapMetrics(canvasWidth: number, canvasHeight?: number) {
  const isPortrait = typeof canvasHeight === 'number' ? canvasWidth < canvasHeight : false;
  const isCompactLandscape = !isPortrait && typeof canvasHeight === 'number' && canvasHeight < 520;
  const mapSize = isCompactLandscape ? 84 : 98;
  const pad = 10;
  const mx = isPortrait ? Math.max(pad, canvasWidth - mapSize - pad) : pad;
  const my = pad;
  const logPoseW = mapSize;
  const logPoseH = isCompactLandscape ? 36 : 42;
  const logPoseX = mx;
  const logPoseY = my + mapSize + 6;
  return {
    isPortrait,
    isCompactLandscape,
    mapSize,
    pad,
    mx,
    my,
    logPoseW,
    logPoseH,
    logPoseX,
    logPoseY,
  };
}

export function isPointInsideMinimap(
  sx: number,
  sy: number,
  canvasWidth: number,
  canvasHeight?: number,
  hitPadding = 6
): boolean {
  const { mx, my, mapSize } = getMinimapMetrics(canvasWidth, canvasHeight);
  return (
    sx >= mx - hitPadding &&
    sx <= mx + mapSize + hitPadding &&
    sy >= my - hitPadding &&
    sy <= my + mapSize + hitPadding
  );
}

let _minimapCacheCanvas: HTMLCanvasElement | null = null;
let _minimapCacheCtx: CanvasRenderingContext2D | null = null;
let _minimapFrameCount = 0;
let _minimapLastSize = 0;
let _minimapLastRadar = false;
let _minimapHasBitmap = false;

export function drawMinimap(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  rc: MinimapRenderInputs,
  canvasHeight?: number,
  minimapStride = 1
): void {
  const { mapSize, mx, my } = getMinimapMetrics(canvasWidth, canvasHeight);
  const hasRadar = rc.state.craftedTech.includes('tech_radar');
  const scale = hasRadar ? 0.015 : 0.022;
  const stride = Math.max(1, Math.round(minimapStride));

  _minimapFrameCount += 1;
  if (stride > 1 && typeof document !== 'undefined') {
    if (!_minimapCacheCanvas) {
      _minimapCacheCanvas = document.createElement('canvas');
      _minimapCacheCtx = _minimapCacheCanvas.getContext('2d');
    }
    const cache = _minimapCacheCanvas;
    const cctx = _minimapCacheCtx;
    if (cache && cctx) {
      const sizeChanged = _minimapLastSize !== mapSize || _minimapLastRadar !== hasRadar;
      if (sizeChanged || cache.width !== mapSize || cache.height !== mapSize) {
        cache.width = mapSize;
        cache.height = mapSize;
        _minimapLastSize = mapSize;
        _minimapLastRadar = hasRadar;
        _minimapHasBitmap = false;
      }
      if (!_minimapHasBitmap || _minimapFrameCount % stride === 0) {
        cctx.clearRect(0, 0, mapSize, mapSize);
        cctx.save();
        cctx.translate(-mx, -my);
        drawMinimapDirect(cctx, mx, my, mapSize, hasRadar, scale, rc);
        cctx.restore();
        _minimapHasBitmap = true;
      }
      ctx.drawImage(cache, mx, my, mapSize, mapSize);
      return;
    }
  }

  drawMinimapDirect(ctx, mx, my, mapSize, hasRadar, scale, rc);
}

function drawMinimapDirect(
  ctx: CanvasRenderingContext2D,
  mx: number,
  my: number,
  mapSize: number,
  hasRadar: boolean,
  scale: number,
  rc: MinimapRenderInputs
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(5, 17, 28, 0.82)';
  ctx.strokeStyle = hasRadar ? '#22d3ee' : '#284f70';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(mx, my, mapSize, mapSize, 8);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.rect(mx + 2, my + 2, mapSize - 4, mapSize - 4);
  ctx.clip();

  const cx = mx + mapSize / 2;
  const cy = my + mapSize / 2;
  const halfMapBound = mapSize * 0.5 + 2;

  offlineClaimIdsScratch.clear();
  if (rc.claimedIslands && rc.claimedIslands.length > 0) {
    const myId = rc.state.playerProfile.id;
    for (const c of rc.claimedIslands) {
      if (!c.online && c.ownerId !== myId) {
        offlineClaimIdsScratch.add(c.islandId);
      }
    }
  }

  for (const isl of rc.islands) {
    const dx = (isl.x - rc.player.x) * scale;
    const dy = (isl.y - rc.player.y) * scale;
    const rad = Math.max(3.5, isl.radius * scale);
    if (Math.abs(dx) > halfMapBound + rad || Math.abs(dy) > halfMapBound + rad) {
      continue;
    }
    const control = getIslandFactionControl(isl);
    const offlineMini = offlineClaimIdsScratch.size > 0 && offlineClaimIdsScratch.has(isl.id);
    ctx.fillStyle = offlineMini
      ? '#64748b'
      : rc.state.hqIslandId === isl.id
        ? '#34d399'
        : isl.isMythical
          ? '#fde047'
          : control === 'neutral_safe' || control === 'revolutionary'
            ? '#10b981'
            : control === 'marina_gov'
              ? '#2563eb'
              : control === 'cross_guild' || control === 'pirate' || isl.dangerous
                ? '#e11d48'
                : isl.discovered
                  ? '#84cc16'
                  : '#38bdf8';
    ctx.beginPath();
    ctx.arc(cx + dx, cy + dy, rad, 0, Math.PI * 2);
    ctx.fill();
    if (offlineMini) {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([2, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (control === 'neutral_safe') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + dx - 2.2, cy + dy);
      ctx.lineTo(cx + dx + 2.2, cy + dy);
      ctx.moveTo(cx + dx, cy + dy - 2.2);
      ctx.lineTo(cx + dx, cy + dy + 2.2);
      ctx.stroke();
    } else if (control === 'marina_gov') {
      const hasHq = isl.nodes.some((n) => n.kind === 'marine_hq' && !n.depleted);
      ctx.strokeStyle = hasHq ? '#ffffff' : '#93c5fd';
      ctx.lineWidth = hasHq ? 1.8 : 1.1;
      ctx.stroke();
      if (hasHq) {
        ctx.fillStyle = '#eff6ff';
        ctx.beginPath();
        ctx.moveTo(cx + dx, cy + dy - 3.6);
        ctx.lineTo(cx + dx + 3.6, cy + dy);
        ctx.lineTo(cx + dx, cy + dy + 3.6);
        ctx.lineTo(cx + dx - 3.6, cy + dy);
        ctx.closePath();
        ctx.fill();
      }
    } else if (isl.pirateRank) {
      ctx.strokeStyle = getPirateRankInfo(isl.pirateRank).color;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  const activeMissionMini = rc.state.storyMissions.find(
    (m) => m.status === 'active' && typeof m.markerX === 'number' && typeof m.markerY === 'number'
  );
  if (
    activeMissionMini &&
    typeof activeMissionMini.markerX === 'number' &&
    typeof activeMissionMini.markerY === 'number'
  ) {
    const mdx = (activeMissionMini.markerX - rc.player.x) * scale;
    const mdy = (activeMissionMini.markerY - rc.player.y) * scale;
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx + mdx, cy + mdy, 4.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const e of rc.enemies) {
    const dx = (e.x - rc.player.x) * scale;
    const dy = (e.y - rc.player.y) * scale;
    const markerMargin = e.isLeviathan ? Math.max(12, e.radius * scale + 4) : 8;
    if (Math.abs(dx) > halfMapBound + markerMargin || Math.abs(dy) > halfMapBound + markerMargin) continue;
    ctx.fillStyle =
      e.kind === 'rev_raider' || e.kind === 'rev_commander'
        ? '#10b981'
        : e.bountyId
          ? '#facc15'
          : e.isLeviathan
            ? '#22d3ee'
            : e.isBandit
              ? '#fb7185'
              : '#f97316';
    if (e.isLeviathan) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, Math.max(5, e.radius * scale), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const sz = e.bountyId ? 5 : 3;
      ctx.fillRect(cx + dx - sz / 2, cy + dy - sz / 2, sz, sz);
    }
  }

  for (const boat of rc.rescueBoats || []) {
    const bdx = (boat.x - rc.player.x) * scale;
    const bdy = (boat.y - rc.player.y) * scale;
    if (Math.abs(bdx) > halfMapBound + 10 || Math.abs(bdy) > halfMapBound + 10) continue;
    ctx.fillStyle = '#fb923c';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx + bdx, cy + bdy, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (rc.state.checkpoint) {
    const cpx = (rc.state.checkpoint.x - rc.player.x) * scale;
    const cpy = (rc.state.checkpoint.y - rc.player.y) * scale;
    ctx.fillStyle = '#34d399';
    ctx.fillRect(cx + cpx - 2, cy + cpy - 2, 4, 4);
  }

  const rdx = (rc.raft.x - rc.player.x) * scale;
  const rdy = (rc.raft.y - rc.player.y) * scale;
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(cx + rdx - 3, cy + rdy - 3, 6, 6);

  if (rc.state.customWaypoint) {
    const wdx = (rc.state.customWaypoint.x - rc.player.x) * scale;
    const wdy = (rc.state.customWaypoint.y - rc.player.y) * scale;
    const maxOffset = mapSize / 2 - 7;
    const mag = Math.hypot(wdx, wdy);
    const px = cx + (mag > maxOffset ? (wdx / mag) * maxOffset : wdx);
    const py = cy + (mag > maxOffset ? (wdy / mag) * maxOffset : wdy);
    ctx.fillStyle = '#e879f9';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px, py - 5);
    ctx.lineTo(px + 4, py);
    ctx.lineTo(px, py + 5);
    ctx.lineTo(px - 4, py);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  for (const bot of rc.worldBotShips || []) {
    const bdx = (bot.x - rc.player.x) * scale;
    const bdy = (bot.y - rc.player.y) * scale;
    if (Math.abs(bdx) > mapSize * 0.55 || Math.abs(bdy) > mapSize * 0.55) continue;
    ctx.fillStyle = bot.isSabo
      ? '#10b981'
      : bot.clanTag || bot.alliedWithPlayer
        ? '#34d399'
        : bot.tier === 'rey_pirata' || bot.tier === 'emperador'
          ? '#fbbf24'
          : '#fb923c';
    ctx.beginPath();
    ctx.arc(cx + bdx, cy + bdy, bot.isSabo || bot.tier === 'rey_pirata' ? 3.2 : 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const rp of rc.remotePlayers || []) {
    if (rp.instanceId) continue;
    const rpdx = (rp.x - rc.player.x) * scale;
    const rpdy = (rp.y - rc.player.y) * scale;
    if (Math.abs(rpdx) > halfMapBound + 12 || Math.abs(rpdy) > halfMapBound + 12) continue;
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx + rpdx, cy + rpdy, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawRemoteCaptainAndVessel(
  ctx: CanvasRenderingContext2D,
  rp: RemotePlayerState,
  time: number,
  isSameClan = false,
  quality: GraphicsQualityMode = 'medio',
  lowOverhead = false
): void {
  const shipScale = 1 + Math.min(6, Math.max(0, rp.raftLevel - 1)) * 0.14;
  const ringStroke = isSameClan ? '#34d399' : '#fb7185';
  const effQuality: GraphicsQualityMode = lowOverhead ? 'bajo' : quality;

  ctx.save();
  ctx.translate(rp.raftX, rp.raftY);
  ctx.rotate(rp.raftAngle ?? rp.angle ?? 0);
  const w = 24 * shipScale;
  const h = 15 * shipScale;
  drawStyledWorldVessel(ctx, {
    w,
    h,
    hullColor: rp.raftLevel >= 4 ? '#78350f' : '#92400e',
    deckColor: '#a46431',
    strokeColor: ringStroke,
    sailColor: isSameClan ? '#10b981' : '#fb7185',
    sailTexture: isSameClan ? 'sail_ally' : 'sail_pirate',
    quality: effQuality,
    isWarshipTier: rp.raftLevel >= 7,
    hasDoubleMast: rp.raftLevel >= 4 && rp.raftLevel < 7,
    lanternKind: isSameClan ? 'ally_amber' : 'pirate_ember',
    time,
    showLanterns: !lowOverhead,
  });
  ctx.restore();

  const rpStyle = getRemotePlayerAvatarStyle(rp, isSameClan);
  const rpMoving = !rp.onRaft || Boolean(rp.swimming);
  const rpGait = rpMoving ? time * 9.5 + hashPlayerKey(rp.id || rp.name) * 0.001 : 0;

  // Subtle affiliation ring under articulated captain
  ctx.save();
  ctx.translate(rp.x, rp.y);
  ctx.strokeStyle = isSameClan ? 'rgba(52, 211, 153, 0.52)' : 'rgba(251, 113, 133, 0.58)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  drawArticulatedTopDownAvatar(ctx, {
    ...rpStyle,
    x: rp.x,
    y: rp.y,
    angle: rp.angle || 0,
    time,
    scale: 0.75,
    gaitPhase: rpGait,
    moving: rpMoving,
    swimming: Boolean(rp.swimming),
    attacking: (rp.atkT || 0) > 0,
    quality: effQuality,
    showTorch: !lowOverhead,
    skipShadow: lowOverhead,
    lowFx: lowOverhead,
    phaseOffset: (rp.x + rp.y) * 0.01,
  });

  ctx.save();
  ctx.translate(rp.x, rp.y);
  const prefix = isSameClan ? '🤝 ' : '⚔️ ';
  const label = `${prefix}${rp.clanTag ? `[${rp.clanTag}] ` : ''}${rp.name} · Nv.${rp.level}`;
  ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  const tw = Math.min(200, measureOverlayTextWidth(ctx, 'rp10', label) + 10);
  ctx.fillStyle = 'rgba(4, 15, 25, 0.84)';
  ctx.fillRect(-tw / 2, -33, tw, 13);
  ctx.fillStyle = isSameClan ? '#6ee7b7' : '#fecdd3';
  ctx.fillText(label, 0, -23);

  const hpPct = Math.max(0, Math.min(1, (rp.hpPct ?? 100) / 100));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(-16, -18, 32, 4);
  ctx.fillStyle = isSameClan ? '#34d399' : hpPct > 0.45 ? '#fbbf24' : '#fb7185';
  ctx.fillRect(-16, -18, 32 * hpPct, 4);
  ctx.restore();

  if (rp.barrierActive) {
    const bx = rp.onRaft ? rp.raftX : rp.x;
    const by = rp.onRaft ? rp.raftY : rp.y;
    const br = rp.onRaft ? getRaftHalfSize(rp.raftLevel || 1) + 18 : 26;
    drawBartolomeBarrier(ctx, bx, by, br, time, '🤞 Barrera', quality);
  }
}

export function drawRemoteCaptainOnly(
  ctx: CanvasRenderingContext2D,
  rp: RemotePlayerState,
  time: number,
  isSameClan = false,
  quality: GraphicsQualityMode = 'medio',
  lowOverhead = false
): void {
  const effQuality: GraphicsQualityMode = lowOverhead ? 'bajo' : quality;
  const rpStyle = getRemotePlayerAvatarStyle(rp, isSameClan);
  const rpGait = time * 8.5 + hashPlayerKey(rp.id || rp.name) * 0.001;

  ctx.save();
  ctx.translate(rp.x, rp.y);
  ctx.strokeStyle = isSameClan ? 'rgba(52, 211, 153, 0.55)' : 'rgba(251, 113, 133, 0.58)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  drawArticulatedTopDownAvatar(ctx, {
    ...rpStyle,
    x: rp.x,
    y: rp.y,
    angle: rp.angle || 0,
    time,
    scale: 0.75,
    gaitPhase: rpGait,
    moving: true,
    swimming: false,
    attacking: (rp.atkT || 0) > 0,
    quality: effQuality,
    showTorch: false,
    skipShadow: lowOverhead,
    lowFx: lowOverhead,
    phaseOffset: (rp.x + rp.y) * 0.01,
  });

  ctx.save();
  ctx.translate(rp.x, rp.y);
  const prefix = isSameClan ? '🤝 ' : '👤 ';
  const label = `${prefix}${rp.clanTag ? `[${rp.clanTag}] ` : ''}${rp.name} · Nv.${rp.level}`;
  ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  const tw = Math.min(200, measureOverlayTextWidth(ctx, 'rp10', label) + 10);
  ctx.fillStyle = 'rgba(4, 15, 25, 0.84)';
  ctx.fillRect(-tw / 2, -33, tw, 13);
  ctx.fillStyle = isSameClan ? '#6ee7b7' : '#fecdd3';
  ctx.fillText(label, 0, -23);
  ctx.restore();
}

export function drawBartolomeBarrier(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  time: number,
  label?: string,
  quality: GraphicsQualityMode = 'medio'
): void {
  const pulse = Math.sin(time * 4.4) * 2.2;
  const r = Math.max(24, radius + pulse);
  ctx.save();
  ctx.translate(x, y);

  if (quality === 'alto') {
    drawCachedRadialGlow(ctx, 0, 0, r, 0.2, BARRIER_GLOW_STOPS);
  } else {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(110, 231, 183, 0.88)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  if (quality !== 'bajo') {
    const sides = 6;
    const rot = time * 0.55;
    ctx.strokeStyle = 'rgba(165, 243, 252, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      const px = Math.cos(a) * (r * 0.94);
      const py = Math.sin(a) * (r * 0.94);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(236, 253, 245, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      0,
      0,
      r * 0.86,
      -Math.PI * 0.78 + Math.sin(time * 1.4) * 0.25,
      -Math.PI * 0.22 + Math.sin(time * 1.4) * 0.25
    );
    ctx.stroke();
  }

  if (label) {
    ctx.font = '800 10px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    const tw = Math.min(180, measureOverlayTextWidth(ctx, 'bar10', label) + 12);
    ctx.fillStyle = 'rgba(4, 24, 28, 0.84)';
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
    ctx.lineWidth = 1.1;
    ctx.fillRect(-tw / 2, -r - 18, tw, 14);
    ctx.strokeRect(-tw / 2, -r - 18, tw, 14);
    ctx.fillStyle = '#6ee7b7';
    ctx.fillText(label, 0, -r - 8);
  }

  ctx.restore();
}

export function drawLogPoseWidget(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  player: PlayerEntity,
  target: { x: number; y: number; name: string },
  time: number,
  canvasHeight?: number
): void {
  const { logPoseW: w, logPoseH: h, logPoseX: x, logPoseY: y, isCompactLandscape } =
    getMinimapMetrics(canvasWidth, canvasHeight);

  const dx = target.x - player.x;
  const dy = target.y - player.y;
  const ang = Math.atan2(dy, dx);
  const distM = Math.round(Math.hypot(dx, dy) / 10);

  ctx.save();
  ctx.fillStyle = 'rgba(5, 17, 28, 0.84)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
  ctx.clip();

  const orbX = x + (isCompactLandscape ? 16 : 19);
  const orbY = y + h / 2;
  const orbR = isCompactLandscape ? 9.5 : 11;
  ctx.fillStyle = 'rgba(14, 116, 144, 0.35)';
  ctx.strokeStyle = `rgba(125, 211, 252, ${0.65 + Math.sin(time * 4) * 0.2})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.translate(orbX, orbY);
  ctx.rotate(ang);
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.moveTo(orbR - 2, 0);
  ctx.lineTo(-4, -3.2);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-4, 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const textX = x + (isCompactLandscape ? 30 : 35);
  ctx.textAlign = 'left';
  ctx.font = isCompactLandscape ? '800 7.5px "Outfit", sans-serif' : '800 8.5px "Outfit", sans-serif';
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText('LOG POSE', textX, y + (isCompactLandscape ? 12 : 14));

  ctx.font = isCompactLandscape ? '700 8px "Plus Jakarta Sans", sans-serif' : '700 8.5px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#f8fafc';
  const maxChars = isCompactLandscape ? 8 : 10;
  const shortName = target.name.length > maxChars ? `${target.name.slice(0, maxChars - 1)}…` : target.name;
  ctx.fillText(shortName, textX, y + (isCompactLandscape ? 22 : 25));

  ctx.font = '700 8px "JetBrains Mono", monospace';
  ctx.fillStyle = '#fde047';
  ctx.fillText(`${distM}m`, textX, y + (isCompactLandscape ? 32 : 36));
  ctx.restore();
}

export function drawWorldBotShip(
  ctx: CanvasRenderingContext2D,
  ship: WorldBotShipEntity,
  time: number,
  quality: GraphicsQualityMode = 'medio',
  lowOverhead = false
): void {
  const effQuality: GraphicsQualityMode = lowOverhead ? 'bajo' : quality;
  const shipScale = 0.95 + Math.min(6, Math.max(0, ship.raftLevel - 3)) * 0.13;
  const w = 22 * shipScale;
  const h = 13.5 * shipScale;
  const isAllied = Boolean(ship.isSabo || ship.alliedWithPlayer || ship.clanTag);

  const hullColor = ship.hitT > 0
    ? '#ffffff'
    : ship.isSabo
      ? '#0f2922'
      : isAllied
        ? '#14532d'
        : ship.tier === 'rey_pirata' || ship.tier === 'emperador'
          ? '#450a0a'
          : ship.tier === 'guerrero_mar'
            ? '#312e81'
            : '#7c2d12';
  const strokeColor = ship.isSabo
    ? '#fb923c'
    : isAllied
      ? '#34d399'
      : ship.tier === 'rey_pirata'
        ? '#fde047'
        : ship.tier === 'guerrero_mar'
          ? '#818cf8'
          : '#fb7185';

  ctx.save();
  ctx.translate(ship.x, ship.y);

  // Subtle wake lines on medium/high quality while moving at sea
  if (effQuality !== 'bajo' && !ship.onLand && !ship.garrisoned) {
    ctx.save();
    ctx.rotate(ship.angle || 0);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-w - 2, -h * 0.45);
    ctx.lineTo(-w - 14 - Math.sin(time * 5 + ship.x * 0.02) * 3, -h * 0.85);
    ctx.moveTo(-w - 2, h * 0.45);
    ctx.lineTo(-w - 14 - Math.sin(time * 5 + ship.x * 0.02) * 3, h * 0.85);
    ctx.stroke();
    ctx.restore();
  }

  const botAvatarStyle = getWorldBotAvatarStyle(ship);
  const botLanternKind: TorchLightKind = isAllied || ship.isRevolutionary ? 'ally_amber' : 'pirate_ember';

  // Vessel hull + planked deck + curved stitched sail + faction deck lanterns
  ctx.save();
  ctx.rotate(ship.angle || 0);
  drawStyledWorldVessel(ctx, {
    w,
    h,
    hullColor,
    deckColor: ship.raftLevel >= 7 ? '#1e293b' : '#8b5126',
    strokeColor,
    sailColor: ship.isSabo
      ? '#f97316'
      : isAllied
        ? '#10b981'
        : ship.tier === 'rey_pirata'
          ? '#facc15'
          : '#e11d48',
    sailTexture: ship.isSabo
      ? 'sail_sabo'
      : isAllied
        ? 'sail_ally'
        : ship.tier === 'rey_pirata'
          ? 'sail_gold'
          : 'sail_pirate',
    quality: effQuality,
    isWarshipTier: ship.raftLevel >= 7,
    hasDoubleMast: ship.raftLevel >= 5 && ship.raftLevel < 7,
    lanternKind: botLanternKind,
    time,
    showLanterns: !lowOverhead,
  });
  ctx.restore();

  // Articulated captain visibly piloting from the aft helm when aboard
  if (!ship.onLand && !ship.garrisoned && effQuality !== 'bajo') {
    const helmDist = -w * 0.34;
    const shipAng = ship.angle || 0;
    drawArticulatedTopDownAvatar(ctx, {
      ...botAvatarStyle,
      x: Math.cos(shipAng) * helmDist,
      y: Math.sin(shipAng) * helmDist,
      angle: shipAng,
      time,
      scale: 0.62,
      moving: false,
      swimming: false,
      attacking: ship.atkCd > 0.75,
      quality: effQuality,
      hitFlash: ship.hitT > 0,
      showTorch: !lowOverhead,
      skipShadow: lowOverhead,
      lowFx: lowOverhead,
      phaseOffset: ship.x * 0.01,
    });
  }

  // HP bar
  const hpPct = Math.max(0, Math.min(1, ship.hp / Math.max(1, ship.maxHp)));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(-20, -h - 14, 40, 4);
  ctx.fillStyle = ship.isSabo ? '#fb923c' : isAllied ? '#34d399' : '#fb7185';
  ctx.fillRect(-20, -h - 14, 40 * hpPct, 4);

  // Label with BOT badge + state
  const stateTag = ship.garrisoned
    ? '🛡️ '
    : ship.onLand
      ? '🏝️ '
      : ship.evadingStrongThreat
        ? '💨 '
        : '';
  const tagText = ship.isSabo
    ? `${stateTag}🔥 Sabo · Alba Libre`
    : ship.clanTag
      ? `${stateTag}🤝 [${ship.clanTag}] ${ship.name} [BOT]`
      : `${stateTag}🏴‍☠️ ${ship.name} [BOT]`;
  ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  const tw = Math.min(220, measureOverlayTextWidth(ctx, 'bot95', tagText) + 10);
  ctx.fillStyle = 'rgba(4, 15, 25, 0.84)';
  ctx.fillRect(-tw / 2, -h - 29, tw, 13);
  ctx.fillStyle = ship.isSabo ? '#fdba74' : isAllied ? '#6ee7b7' : '#fecdd3';
  ctx.fillText(tagText, 0, -h - 19, 210);

  if (ship.speech && (ship.speechT || 0) > 0 && effQuality !== 'bajo') {
    const sw = Math.min(190, measureOverlayTextWidth(ctx, 'bot95', ship.speech) + 12);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.1;
    ctx.fillRect(-sw / 2, -h - 46, sw, 14);
    ctx.strokeRect(-sw / 2, -h - 46, sw, 14);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(ship.speech, 0, -h - 36, 180);
  }

  ctx.restore();

  // If bot captain disembarked or garrisoned on island shore, draw articulated captain avatar on land
  if ((ship.onLand || ship.garrisoned) && typeof ship.landAnchorX === 'number' && typeof ship.landAnchorY === 'number') {
    const svx = ship.vx || 0;
    const svy = ship.vy || 0;
    const walking = !ship.garrisoned && svx * svx + svy * svy > 16;
    const landBob = walking && effQuality !== 'bajo' ? Math.sin(time * 10) * 1.3 : 0;
    const fAng = ship.landAngle ?? ship.angle ?? 0;

    if (isAllied || ship.garrisoned) {
      ctx.save();
      ctx.translate(ship.landAnchorX, ship.landAnchorY + landBob);
      ctx.strokeStyle = ship.garrisoned ? 'rgba(56, 189, 248, 0.82)' : 'rgba(52, 211, 153, 0.82)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawArticulatedTopDownAvatar(ctx, {
      ...botAvatarStyle,
      x: ship.landAnchorX,
      y: ship.landAnchorY + landBob,
      angle: fAng,
      time,
      scale: 0.72,
      gaitPhase: walking ? time * 10 : 0,
      moving: walking,
      swimming: false,
      attacking: ship.atkCd > 0.75,
      quality: effQuality,
      hitFlash: ship.hitT > 0,
      showTorch: !lowOverhead,
      skipShadow: lowOverhead,
      lowFx: lowOverhead,
      phaseOffset: ship.landAnchorX * 0.01,
    });

    ctx.save();
    ctx.translate(ship.landAnchorX, ship.landAnchorY + landBob);
    // Compact land HP bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(-14, -18, 28, 3);
    ctx.fillStyle = isAllied ? '#34d399' : '#fb7185';
    ctx.fillRect(-14, -18, 28 * hpPct, 3);

    ctx.font = '700 8.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isAllied ? '#a7f3d0' : '#f8fafc';
    ctx.fillText(
      ship.garrisoned
        ? `🛡️ ${ship.name}`
        : `${ship.clanTag ? `[${ship.clanTag}] ` : '🏝️ '}${ship.name}`,
      0,
      -21,
      150
    );
    ctx.restore();
  }
}

export function drawCampfireVisual(
  ctx: CanvasRenderingContext2D,
  time: number,
  quality: GraphicsQualityMode = 'medio',
  label = '🔥 FOGATA'
): void {
  const flicker = quality === 'bajo' ? 1 : 0.85 + Math.sin(time * 9.5) * 0.15;
  if (quality !== 'bajo') {
    ctx.fillStyle = `rgba(251, 146, 60, ${0.14 * flicker})`;
    ctx.beginPath();
    ctx.arc(0, 0, 26 * flicker, 0, Math.PI * 2);
    ctx.fill();
  }
  // Stone ring
  ctx.fillStyle = '#475569';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 10, Math.sin(a) * 9, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Crossed logs
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-9, -4);
  ctx.lineTo(9, 4);
  ctx.moveTo(-9, 4);
  ctx.lineTo(9, -4);
  ctx.stroke();
  // Outer flame
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.moveTo(0, -13 * flicker);
  ctx.quadraticCurveTo(8, -2, 5, 4);
  ctx.lineTo(-5, 4);
  ctx.quadraticCurveTo(-8, -2, 0, -13 * flicker);
  ctx.fill();
  // Inner flame
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(0, -1, 3.6 * flicker, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '700 8.5px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fed7aa';
  ctx.fillText(label, 0, -17);
}



import type { RemotePlayerState } from './multiplayer';
import { drawRemoteCaptainOnly } from './renderOverlays';
import { drawTopDownPlayer } from './renderer';
import { drawArticulatedTopDownAvatar } from './shipAndWorldTextures';
import type { GraphicsQualityMode, PersistentState, PlayerEntity } from './types';
import type {
  ActiveZoneInstance,
  InstanceInteractTarget,
  InstanceNpcEntity,
  InstanceProp,
} from './zoneInstances';

export interface InstanceRenderInputs {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  camX: number;
  camY: number;
  camZoom: number;
  time: number;
  dayClock: number;
  dayCycleSeconds: number;
  instance: ActiveZoneInstance;
  player: PlayerEntity;
  state: PersistentState;
  remotePlayers: RemotePlayerState[];
  localClanId?: string;
  localClanTag?: string;
  pops: Array<{ x: number; y: number; text: string; color: string; life: number }>;
  interactTarget: InstanceInteractTarget;
  lowOverhead?: boolean;
}

function drawInstanceProp(ctx: CanvasRenderingContext2D, p: InstanceProp, time: number): void {
  ctx.save();
  ctx.translate(p.x, p.y);
  switch (p.kind) {
    case 'rug': {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(0, 0, p.w, p.h, 8);
      ctx.fill();
      ctx.strokeStyle = p.accent || '#fbbf24';
      ctx.lineWidth = 2;
      ctx.strokeRect(5, 5, p.w - 10, p.h - 10);
      break;
    }
    case 'fountain':
    case 'monument': {
      const cx = p.w * 0.5;
      const cy = p.h * 0.5;
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(cx, cy, p.w * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = p.kind === 'fountain' ? '#0284c7' : p.color;
      ctx.beginPath();
      ctx.arc(cx, cy, p.w * 0.36, 0, Math.PI * 2);
      ctx.fill();
      if (p.kind === 'fountain') {
        const rip = 6 + ((time * 12) % 12);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, rip, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'stall': {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0, 8, p.w, p.h - 8);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(-4, 0, p.w + 8, 16, 4);
      ctx.fill();
      ctx.fillStyle = p.accent || '#fef3c7';
      for (let sx = 4; sx < p.w - 4; sx += 14) {
        ctx.fillRect(sx, 2, 6, 12);
      }
      break;
    }
    case 'bed': {
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.roundRect(0, 0, p.w, p.h, 5);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.fillRect(4, 4, 22, p.h - 8);
      ctx.fillStyle = p.accent || '#b91c1c';
      ctx.fillRect(26, 4, p.w - 30, p.h - 8);
      break;
    }
    case 'table':
    case 'counter': {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(0, 0, p.w, p.h, 5);
      ctx.fill();
      ctx.strokeStyle = p.accent || '#b45309';
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    }
    case 'strategy_table': {
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.roundRect(0, 0, p.w, p.h, 6);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.fillRect(6, 6, p.w - 12, p.h - 12);
      ctx.strokeStyle = p.accent || '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(14, 16);
      ctx.lineTo(p.w - 18, p.h - 14);
      ctx.stroke();
      break;
    }
    case 'hearth':
    case 'furnace': {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(0, 0, p.w, p.h, 6);
      ctx.fill();
      const glow = 0.65 + Math.sin(time * 7) * 0.25;
      ctx.fillStyle = `rgba(249, 115, 22, ${glow})`;
      ctx.beginPath();
      ctx.roundRect(p.w * 0.22, p.h * 0.35, p.w * 0.56, p.h * 0.52, 5);
      ctx.fill();
      break;
    }
    case 'anvil': {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(4, 4, p.w - 8, p.h - 8, 4);
      ctx.fill();
      ctx.fillStyle = p.accent || '#94a3b8';
      ctx.fillRect(0, 10, p.w, 12);
      break;
    }
    case 'weapon_rack': {
      ctx.fillStyle = p.color;
      ctx.fillRect(0, 4, p.w, p.h - 8);
      ctx.fillStyle = p.accent || '#e2e8f0';
      for (let rx = 10; rx < p.w - 8; rx += 14) {
        ctx.fillRect(rx, 0, 3, p.h);
      }
      break;
    }
    case 'dummy': {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(p.w * 0.44, 0, 4, p.h);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.w * 0.5, p.h * 0.5, 11, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'barrel':
    case 'pier_post': {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.w * 0.5, p.h * 0.5, p.w * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    }
    case 'planter': {
      ctx.fillStyle = '#57534e';
      ctx.beginPath();
      ctx.roundRect(0, 0, p.w, p.h, 6);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.w * 0.5, p.h * 0.5, p.w * 0.38, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'lantern': {
      const pulse = 16 + Math.sin(time * 4 + p.x) * 3;
      ctx.fillStyle = 'rgba(253, 224, 71, 0.16)';
      ctx.beginPath();
      ctx.arc(p.w * 0.5, p.h * 0.5, pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.w * 0.5, p.h * 0.5, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'banner': {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(p.w, 0);
      ctx.lineTo(p.w, p.h - 10);
      ctx.lineTo(p.w * 0.5, p.h);
      ctx.lineTo(0, p.h - 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      break;
    }
    default: {
      ctx.fillStyle = p.color;
      ctx.fillRect(0, 0, p.w, p.h);
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, p.w, p.h);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(p.w, p.h);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawInstanceNpc(
  ctx: CanvasRenderingContext2D,
  npc: InstanceNpcEntity,
  time: number,
  quality: GraphicsQualityMode,
  lowOverhead: boolean,
  isHighlighted: boolean
): void {
  const moving = npc.vx * npc.vx + npc.vy * npc.vy > 20;

  ctx.save();
  ctx.translate(npc.x, npc.y);
  ctx.strokeStyle = isHighlighted ? '#fde047' : npc.personality.auraColor;
  ctx.lineWidth = isHighlighted ? 2.4 : 1.3;
  ctx.globalAlpha = isHighlighted ? 0.95 : 0.6;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  drawArticulatedTopDownAvatar(ctx, {
    x: npc.x,
    y: npc.y,
    angle: npc.angle,
    time,
    scale: 0.72,
    gaitPhase: npc.gaitPhase,
    moving,
    quality: lowOverhead ? 'bajo' : quality,
    coatColor: npc.color,
    lapelColor: '#1e293b',
    strokeColor: npc.personality.auraColor,
    beltColor: '#fbbf24',
    hatStyle: npc.role === 'guardia' || npc.role === 'oficial' ? 'tricorn' : 'bandana',
    hatColor: npc.hatColor,
    hatTrimColor: '#fde68a',
    weapon: npc.role === 'guardia' || npc.role === 'oficial' ? 'spear' : 'none',
    showTorch: false,
    skipShadow: lowOverhead,
    lowFx: lowOverhead,
  });

  ctx.save();
  ctx.translate(npc.x, npc.y);
  ctx.textAlign = 'center';
  ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
  const nameTxt = npc.name.split(' ')[0];
  const subTxt = `${npc.roleLabel.split(' ')[0]} · ${npc.personality.traitLabel}`;
  const tw = Math.max(ctx.measureText(nameTxt).width, ctx.measureText(subTxt).width) + 12;

  ctx.fillStyle = 'rgba(4, 14, 24, 0.82)';
  ctx.beginPath();
  ctx.roundRect(-tw * 0.5, -39, tw, 22, 5);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.fillText(nameTxt, 0, -28);
  ctx.font = '600 8.5px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = npc.personality.auraColor;
  ctx.fillText(subTxt, 0, -19);

  if (npc.barkText) {
    ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
    const bw = Math.min(185, ctx.measureText(npc.barkText).width + 14);
    ctx.fillStyle = 'rgba(7, 25, 42, 0.94)';
    ctx.strokeStyle = npc.personality.auraColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-bw * 0.5, -62, bw, 18, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(npc.barkText, 0, -50, 175);
  }
  ctx.restore();
}

export function renderActiveInstance(rc: InstanceRenderInputs): void {
  const {
    ctx,
    width,
    height,
    camX,
    camY,
    camZoom,
    time,
    dayClock,
    dayCycleSeconds,
    instance,
    player,
    state,
    remotePlayers,
    localClanId,
    localClanTag,
    pops,
    interactTarget,
    lowOverhead = false,
  } = rc;

  const quality: GraphicsQualityMode = state.settings?.graphicsQuality || 'medio';
  const zoom = Math.max(0.75, camZoom);

  ctx.fillStyle = instance.floorPalette.bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  const pal = instance.floorPalette;

  // Water apron at top edge for ports
  if (pal.waterEdge) {
    ctx.fillStyle = '#074666';
    ctx.fillRect(0, -110, instance.width, 165);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
    ctx.lineWidth = 2;
    const waveOff = Math.sin(time * 2.2) * 8;
    ctx.beginPath();
    ctx.moveTo(20, 56 + waveOff * 0.3);
    ctx.lineTo(instance.width - 20, 56 - waveOff * 0.3);
    ctx.stroke();
  }

  // Outer perimeter walls & courtyard ground
  const wallPad = instance.layer === 'interior' ? 42 : 48;
  ctx.fillStyle = pal.wall;
  ctx.beginPath();
  ctx.roundRect(0, 0, instance.width, instance.height, 14);
  ctx.fill();

  ctx.fillStyle = pal.primary;
  ctx.beginPath();
  ctx.roundRect(wallPad, wallPad, instance.width - wallPad * 2, instance.height - wallPad * 2, 10);
  ctx.fill();

  // Floor plank or cobblestone tiling
  ctx.strokeStyle = pal.secondary;
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.42;
  if (instance.layer === 'interior' || instance.spaceKind === 'puerto') {
    for (let fy = wallPad + 24; fy < instance.height - wallPad; fy += 24) {
      ctx.beginPath();
      ctx.moveTo(wallPad, fy);
      ctx.lineTo(instance.width - wallPad, fy);
      ctx.stroke();
    }
  } else {
    for (let fx = wallPad + 48; fx < instance.width - wallPad; fx += 48) {
      ctx.beginPath();
      ctx.moveTo(fx, wallPad);
      ctx.lineTo(fx, instance.height - wallPad);
      ctx.stroke();
    }
    for (let fy = wallPad + 48; fy < instance.height - wallPad; fy += 48) {
      ctx.beginPath();
      ctx.moveTo(wallPad, fy);
      ctx.lineTo(instance.width - wallPad, fy);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // Center plaza stone inlay for outer zones
  if (instance.layer === 'zone') {
    const cx = instance.width * 0.5;
    const cy = instance.height * 0.5;
    ctx.strokeStyle = pal.accent;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Non-solid props (rugs, lanterns ground)
  for (let i = 0; i < instance.props.length; i++) {
    const p = instance.props[i];
    if (!p.solid) drawInstanceProp(ctx, p, time);
  }

  // Portals & interactive station rings
  for (let i = 0; i < instance.portals.length; i++) {
    const p = instance.portals[i];
    const isNear = interactTarget.kind === 'portal' && interactTarget.portal.id === p.id;
    const isExit = p.kind === 'exit_world' || p.kind === 'exit_to_zone';
    const pulse = 0.65 + Math.sin(time * 4.5 + i) * 0.25;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = isExit
      ? `rgba(16, 185, 129, ${isNear ? 0.35 : 0.2})`
      : `rgba(56, 189, 248, ${isNear ? 0.38 : 0.2})`;
    ctx.strokeStyle = isExit ? '#34d399' : '#38bdf8';
    ctx.lineWidth = isNear ? 3 : 1.8;
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.font = '800 10px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isExit ? '#a7f3d0' : '#bae6fd';
    ctx.fillText(isExit ? '🚪 SALIDA' : '🚪 ENTRAR', 0, 4);
    ctx.restore();
  }

  for (let i = 0; i < instance.stations.length; i++) {
    const st = instance.stations[i];
    const isNear = interactTarget.kind === 'station' && interactTarget.station.id === st.id;
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.strokeStyle = isNear ? '#fde047' : 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = isNear ? 2.6 : 1.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, st.radius * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Enterable buildings in outer zones
  for (let i = 0; i < instance.buildings.length; i++) {
    const b = instance.buildings[i];
    ctx.save();
    ctx.translate(b.x, b.y);
    // Wall base
    ctx.fillStyle = b.wallColor;
    ctx.beginPath();
    ctx.roundRect(0, 22, b.w, b.h - 22, 6);
    ctx.fill();
    // Pitched roof
    ctx.fillStyle = b.roofColor;
    ctx.beginPath();
    ctx.roundRect(-6, 0, b.w + 12, b.h - 32, 8);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Door
    const doorLocalX = b.doorX - b.x;
    ctx.fillStyle = '#451a03';
    ctx.fillRect(doorLocalX - 16, b.h - 30, 32, 30);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(doorLocalX + 9, b.h - 14, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Warm windows
    ctx.fillStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.fillRect(16, b.h - 28, 24, 16);
    ctx.fillRect(b.w - 40, b.h - 28, 24, 16);

    // Sign plaque
    ctx.font = '800 11px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    const labelW = Math.min(b.w + 10, ctx.measureText(b.label).width + 16);
    ctx.fillStyle = 'rgba(4, 14, 24, 0.88)';
    ctx.beginPath();
    ctx.roundRect(b.w * 0.5 - labelW * 0.5, 16, labelW, 20, 5);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillText(b.label, b.w * 0.5, 30, b.w);
    ctx.restore();
  }

  // Solid props
  for (let i = 0; i < instance.props.length; i++) {
    const p = instance.props[i];
    if (p.solid) drawInstanceProp(ctx, p, time);
  }

  // Instance NPCs (with Proyecto N personalities)
  for (let i = 0; i < instance.npcs.length; i++) {
    const npc = instance.npcs[i];
    const highlighted = interactTarget.kind === 'npc' && interactTarget.npc.id === npc.id;
    drawInstanceNpc(ctx, npc, time, quality, lowOverhead, highlighted);
  }

  // Co-located Multiplayer Peers (filtered strictly by instanceId)
  for (let i = 0; i < remotePlayers.length; i++) {
    const rp = remotePlayers[i];
    if ((rp.instanceId || '') !== instance.instanceId) continue;
    const sameClan =
      (Boolean(localClanId) && rp.clanId === localClanId) ||
      (Boolean(localClanTag) && Boolean(rp.clanTag) && rp.clanTag === localClanTag);
    drawRemoteCaptainOnly(ctx, rp, time, sameClan, quality, lowOverhead);
  }

  // Local Captain
  drawTopDownPlayer(ctx, player, state, time, quality);

  // Floating feedback pops
  for (let i = 0; i < pops.length; i++) {
    const pop = pops[i];
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, pop.life));
    ctx.font = '800 12px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }

  ctx.restore();

  // Gentle night warm tint inside zones/interiors
  const dayPhase = (dayClock % dayCycleSeconds) / dayCycleSeconds;
  if (dayPhase >= 0.56 && dayPhase <= 0.88) {
    const nAlpha = Math.sin(((dayPhase - 0.56) / 0.32) * Math.PI) * 0.24;
    ctx.fillStyle = `rgba(6, 15, 32, ${nAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }
}

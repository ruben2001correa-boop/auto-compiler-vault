import { getRaftHalfSize, getShipModuleBonusTotals } from './constants';
import { getRarityColor } from './weapons';
import { drawCachedLeftJetPlume, drawCachedRadialGlow } from './renderGradients';
import {
  drawVesselLanternSconce,
  getShipTexturePattern,
  type ShipTextureKind,
} from './shipAndWorldTextures';
import type {
  EnemyEntity,
  GraphicsQualityMode,
  PersistentState,
  RaftEntity,
} from './types';

import type { GradientStop } from './renderGradients';

const CORE_GLOW_STOPS_CACHE = new Map<string, readonly GradientStop[]>();
const CORE_SOLID_RGB_CACHE = new Map<string, string>();
const TURRET_HARDPOINT_FACTORS: ReadonlyArray<readonly [number, number]> = [
  [0.42, -0.44],
  [0.42, 0.44],
  [-0.15, -0.56],
  [-0.15, 0.56],
  [0.72, 0],
  [-0.55, -0.5],
  [-0.55, 0.5],
  [-0.75, 0],
];

export function getPlayerVesselTorchOffsets(
  level: number,
  halfSize: number
): ReadonlyArray<readonly [number, number]> {
  if (level >= 7) {
    const hullLenBonus = 54 + Math.min(24, (level - 7) * 8);
    const beam = halfSize + 10;
    return [
      [halfSize + hullLenBonus - 38, -beam * 0.54],
      [halfSize + hullLenBonus - 38, beam * 0.54],
      [-halfSize * 0.82, -beam * 0.56],
      [-halfSize * 0.82, beam * 0.56],
    ];
  }
  if (level >= 3) {
    const hullLenBonus = level >= 6 ? 40 : level >= 5 ? 35 : level >= 4 ? 31 : 27;
    return [
      [halfSize + hullLenBonus - 24, -halfSize * 0.44],
      [halfSize + hullLenBonus - 24, halfSize * 0.44],
      [-halfSize - 4, -halfSize * 0.54],
      [-halfSize - 4, halfSize * 0.54],
    ];
  }
  if (level === 2) {
    return [
      [halfSize + 4, -halfSize * 0.46],
      [halfSize + 4, halfSize * 0.46],
      [-halfSize * 0.72, 0],
    ];
  }
  // Level 1 Balsa: warm bow & stern corner torches
  return [
    [halfSize - 7, -halfSize + 7],
    [-halfSize + 7, halfSize - 7],
  ];
}

function drawVesselDeckTorch(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  time: number,
  effQuality: GraphicsQualityMode,
  phase: number
): void {
  drawVesselLanternSconce(ctx, tx, ty, time, effQuality, 'ally_amber', phase);
}

function getCoreGlowStops(glowRgb: string): readonly GradientStop[] {
  let stops = CORE_GLOW_STOPS_CACHE.get(glowRgb);
  if (!stops) {
    stops = [
      [0, `rgba(${glowRgb}, 0.58)`],
      [0.6, `rgba(${glowRgb}, 0.22)`],
      [1, `rgba(${glowRgb}, 0)`],
    ];
    CORE_GLOW_STOPS_CACHE.set(glowRgb, stops);
  }
  return stops;
}

function getCoreSolidRgb(glowRgb: string): string {
  let col = CORE_SOLID_RGB_CACHE.get(glowRgb);
  if (!col) {
    col = `rgb(${glowRgb})`;
    CORE_SOLID_RGB_CACHE.set(glowRgb, col);
  }
  return col;
}

function fillWithOptionalPattern(
  ctx: CanvasRenderingContext2D,
  baseColor: string,
  patternKind: ShipTextureKind | null,
  quality: GraphicsQualityMode,
  patternAlpha = 1
): void {
  ctx.fillStyle = baseColor;
  ctx.fill();
  if (!patternKind || quality === 'bajo') return;
  const pat = getShipTexturePattern(ctx, patternKind, quality);
  if (!pat) return;
  if (patternAlpha >= 0.99) {
    ctx.fillStyle = pat;
    ctx.fill();
  } else {
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * Math.max(0, patternAlpha);
    ctx.fillStyle = pat;
    ctx.fill();
    ctx.globalAlpha = prevAlpha;
  }
}

function drawCurvedSail(
  ctx: CanvasRenderingContext2D,
  x: number,
  halfSpan: number,
  belly: number,
  sailKind: ShipTextureKind,
  fallbackColor: string,
  trimColor: string,
  quality: GraphicsQualityMode
): void {
  // Spar / yardarm
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, -halfSpan - 4);
  ctx.lineTo(x, halfSpan + 4);
  ctx.stroke();

  if (quality !== 'bajo') {
    // Subtle sail cast shadow onto deck
    ctx.fillStyle = 'rgba(2, 10, 18, 0.24)';
    ctx.beginPath();
    ctx.moveTo(x + 2, -halfSpan + 3);
    ctx.quadraticCurveTo(x + belly + 4, 3, x + 2, halfSpan + 3);
    ctx.lineTo(x - 4, halfSpan + 3);
    ctx.quadraticCurveTo(x + belly * 0.45, 3, x - 4, -halfSpan + 3);
    ctx.closePath();
    ctx.fill();
  }

  // Main wind-filled sail body
  ctx.beginPath();
  ctx.moveTo(x + 3, -halfSpan);
  ctx.quadraticCurveTo(x + belly, 0, x + 3, halfSpan);
  ctx.lineTo(x - 3.5, halfSpan);
  ctx.quadraticCurveTo(x + belly * 0.45, 0, x - 3.5, -halfSpan);
  ctx.closePath();
  fillWithOptionalPattern(ctx, fallbackColor, sailKind, quality, 0.94);
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Shading fold along leeward edge & stitched reef line
  if (quality !== 'bajo') {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x + 1, -halfSpan * 0.55);
    ctx.lineTo(x + belly * 0.55, -halfSpan * 0.55);
    ctx.moveTo(x + 1, halfSpan * 0.55);
    ctx.lineTo(x + belly * 0.55, halfSpan * 0.55);
    ctx.stroke();
  }
}

function drawJungleVineAccent(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  quality: GraphicsQualityMode,
  leafScale = 1
): void {
  if (quality === 'bajo') return;
  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 1.6 * leafScale;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.stroke();

  const mx = (x1 + 2 * cx + x2) * 0.25;
  const my = (y1 + 2 * cy + y2) * 0.25;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.ellipse(mx, my - 2 * leafScale, 3.2 * leafScale, 1.5 * leafScale, angle - 0.5, 0, Math.PI * 2);
  ctx.ellipse(x2, y2 + 1.5 * leafScale, 2.8 * leafScale, 1.4 * leafScale, angle + 0.5, 0, Math.PI * 2);
  ctx.fill();

  if (quality === 'alto') {
    ctx.fillStyle = '#86efac';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 2.1 * leafScale, 1.05 * leafScale, angle + 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEnergyConduit(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  coreColor: string,
  quality: GraphicsQualityMode
): void {
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.strokeStyle = coreColor;
  ctx.lineWidth = quality === 'bajo' ? 1.1 : 1.4;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawCompactEnergyCore(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  time: number,
  quality: GraphicsQualityMode,
  rimColor = '#a3e635',
  glowRgb = '34, 211, 238',
  innerColor = '#bef264'
): void {
  const pulse = 0.76 + Math.sin(time * 5.2) * 0.24;
  if (quality === 'alto') {
    drawCachedRadialGlow(
      ctx,
      cx,
      cy,
      radius * 2.1,
      0.1,
      getCoreGlowStops(glowRgb),
      pulse,
    );
  } else if (quality === 'medio') {
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * (0.18 * pulse);
    ctx.fillStyle = getCoreSolidRgb(glowRgb);
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = prevAlpha;
  }

  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = Math.max(1.4, radius * 0.18);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = innerColor;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(2, radius * 0.48 * pulse + 0.8), 0, Math.PI * 2);
  ctx.fill();
}

export function drawStyledParkedPirateBoat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  isBoss: boolean,
  time: number,
  quality: GraphicsQualityMode = 'medio'
): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(time * 3) * 2);
  ctx.rotate(angle);

  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 24, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(26, 0);
  ctx.quadraticCurveTo(2, 18, -22, 13);
  ctx.lineTo(-24, 0);
  ctx.lineTo(-22, -13);
  ctx.quadraticCurveTo(2, -18, 26, 0);
  ctx.closePath();
  fillWithOptionalPattern(
    ctx,
    isBoss ? '#450a0a' : '#4a1d06',
    'wood_hull_dark',
    quality,
    0.78
  );
  ctx.strokeStyle = isBoss ? '#fbbf24' : '#dc2626';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Inner deck planks
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.quadraticCurveTo(0, 12, -17, 8.5);
  ctx.lineTo(-17, -8.5);
  ctx.quadraticCurveTo(0, -12, 18, 0);
  ctx.closePath();
  fillWithOptionalPattern(ctx, '#7c451e', 'wood_deck_warm', quality, 0.94);
  if (quality !== 'bajo') {
    ctx.strokeStyle = 'rgba(254, 240, 210, 0.24)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Thwart seats & dark red-orange pirate brazier
  ctx.fillStyle = '#451a03';
  ctx.fillRect(-6, -8, 4, 16);
  ctx.fillRect(5, -6, 3.5, 12);
  drawVesselLanternSconce(ctx, 12, -5.5, time, quality, 'pirate_ember', 0.9);
  ctx.restore();
}

export function drawRedesignedPlayerVessel(
  ctx: CanvasRenderingContext2D,
  raft: RaftEntity,
  state: PersistentState,
  enemies: EnemyEntity[],
  time: number,
  quality: GraphicsQualityMode = 'medio',
  lowOverhead = false
): void {
  const lv = raft.level;
  const halfSize = getRaftHalfSize(lv);
  const isSloop = lv === 2;
  const isShip = lv >= 3;
  const isBrig = lv >= 4;
  const isFrigate = lv >= 5;
  const isLiner = lv >= 6;
  const isWarship = lv >= 7;
  const effQuality: GraphicsQualityMode = lowOverhead ? 'bajo' : quality;
  const donorSkin = Boolean(state.donorUnlocked && state.donorSkinEnabled);
  const damagedMode = Boolean(state.raft.damagedMode);
  const warshipNuclearShield = Boolean(state.warshipNuclearShield);
  const hasDistiller = state.raft.distillerLevel >= 1;
  const hasSolar = state.raft.solarLevel >= 1;
  const hasEngine = state.raft.engineLevel >= 1 && !isWarship;
  const speedSq = raft.vx * raft.vx + raft.vy * raft.vy;
  const isMoving = speedSq > 144;
  const isThrusting = speedSq > 225;

  ctx.save();
  ctx.translate(raft.x, raft.y);

  // Moving ocean wake behind vessel
  if (isMoving) {
    ctx.save();
    ctx.rotate(raft.angle);
    const wakeFlicker = Math.sin(time * 12) * 5;
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.36)';
    ctx.lineWidth = isWarship ? 4.2 : 2.8;
    ctx.beginPath();
    ctx.moveTo(-halfSize - 8, -halfSize * 0.52);
    ctx.lineTo(-halfSize - 38 - wakeFlicker, -halfSize * 0.88);
    ctx.moveTo(-halfSize - 8, halfSize * 0.52);
    ctx.lineTo(-halfSize - 38 - wakeFlicker, halfSize * 0.88);
    ctx.stroke();

    if (effQuality !== 'bajo') {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.18)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-halfSize - 10, -halfSize * 0.25);
      ctx.lineTo(-halfSize - 46 - wakeFlicker, -halfSize * 0.55);
      ctx.moveTo(-halfSize - 10, halfSize * 0.25);
      ctx.lineTo(-halfSize - 46 - wakeFlicker, halfSize * 0.55);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.rotate(raft.angle);

  // Animated Warship Stern Hydro-Jet Ion Plumes (behind hull)
  if (isWarship) {
    const thrustPulse = 14 + Math.sin(time * 22) * 4 + (isThrusting ? 12 : 0);
    for (const jy of [-halfSize * 0.34, halfSize * 0.34]) {
      if (effQuality === 'bajo') {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.65)';
        ctx.beginPath();
        ctx.moveTo(-halfSize - 14, jy - 6);
        ctx.lineTo(-halfSize - 14 - thrustPulse, jy);
        ctx.lineTo(-halfSize - 14, jy + 6);
        ctx.closePath();
        ctx.fill();
      } else {
        drawCachedLeftJetPlume(
          ctx,
          -halfSize - 14,
          jy,
          thrustPulse,
          6,
          'rgba(34, 211, 238, 0.88)',
          'rgba(34, 211, 238, 0)',
        );
      }
    }
  }

  if (isWarship) {
    const hullLenBonus = 54 + Math.min(24, (lv - 7) * 8);
    const beam = halfSize + 10;

    ctx.fillStyle = 'rgba(2, 10, 18, 0.56)';
    ctx.beginPath();
    ctx.moveTo(halfSize + hullLenBonus + 6, 7);
    ctx.lineTo(halfSize * 0.45, beam + 6);
    ctx.lineTo(-halfSize * 0.65, beam + 2);
    ctx.lineTo(-halfSize - 18, halfSize * 0.72 + 6);
    ctx.lineTo(-halfSize - 18, -halfSize * 0.72 + 6);
    ctx.lineTo(-halfSize * 0.65, -beam + 2);
    ctx.lineTo(halfSize * 0.45, -beam + 2);
    ctx.closePath();
    ctx.fill();

    for (const jy of [-halfSize * 0.34, halfSize * 0.34]) {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-halfSize - 20, jy - 6, 8, 12);
      ctx.strokeRect(-halfSize - 20, jy - 6, 8, 12);
    }

    ctx.beginPath();
    ctx.moveTo(halfSize + hullLenBonus, 0);
    ctx.lineTo(halfSize * 0.45, beam);
    ctx.lineTo(-halfSize * 0.65, beam - 4);
    ctx.lineTo(-halfSize - 15, halfSize * 0.7);
    ctx.lineTo(-halfSize - 15, -halfSize * 0.7);
    ctx.lineTo(-halfSize * 0.65, -beam + 4);
    ctx.lineTo(halfSize * 0.45, -beam);
    ctx.closePath();
    fillWithOptionalPattern(ctx, '#1e293b', 'steel_stealth_deck', effQuality, 0.78);
    ctx.strokeStyle = damagedMode
      ? '#ef4444'
      : warshipNuclearShield
        ? '#a3e635'
        : '#38bdf8';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(halfSize + hullLenBonus - 16, 0);
    ctx.lineTo(halfSize * 0.38, beam - 11);
    ctx.lineTo(-halfSize * 0.6, beam - 14);
    ctx.lineTo(-halfSize - 6, halfSize * 0.56);
    ctx.lineTo(-halfSize - 6, -halfSize * 0.56);
    ctx.lineTo(-halfSize * 0.6, -beam + 14);
    ctx.lineTo(halfSize * 0.38, -beam + 11);
    ctx.closePath();
    fillWithOptionalPattern(ctx, '#0f172a', 'steel_stealth_deck', effQuality, 0.96);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(halfSize + hullLenBonus - 34, 0);
    ctx.lineTo(halfSize * 0.28, beam * 0.46);
    ctx.lineTo(-halfSize * 0.34, beam * 0.42);
    ctx.lineTo(-halfSize * 0.34, -beam * 0.42);
    ctx.lineTo(halfSize * 0.28, -beam * 0.46);
    ctx.closePath();
    fillWithOptionalPattern(ctx, '#7c451e', 'wood_deck_warm', effQuality, 0.9);
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const coreX = -halfSize * 0.48;
    const bowTipX = halfSize + hullLenBonus - 16;
    drawEnergyConduit(ctx, coreX + 10, -7, bowTipX - 4, -3, '#22d3ee', effQuality);
    drawEnergyConduit(ctx, coreX + 10, 7, bowTipX - 4, 3, '#22d3ee', effQuality);

    ctx.fillStyle = '#d97706';
    ctx.fillRect(bowTipX - 6, -6, 6, 12);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(bowTipX - 2, -4.5, 19, 3);
    ctx.fillRect(bowTipX - 2, 1.5, 19, 3);
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.arc(halfSize + hullLenBonus - 3, 0, 3.4, 0, Math.PI * 2);
    ctx.fill();

    for (const cx of [-halfSize * 0.12, halfSize * 0.22]) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 4, -beam + 2, 8, 6);
      ctx.fillRect(cx - 4, beam - 8, 8, 6);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(cx - 2.5, -beam, 5, 2.5);
      ctx.fillRect(cx - 2.5, beam - 2.5, 5, 2.5);
    }

    drawJungleVineAccent(ctx, -halfSize * 0.5, -beam + 8, -halfSize * 0.05, -beam + 5, halfSize * 0.3, -beam + 9, effQuality, 1.05);
    drawJungleVineAccent(ctx, -halfSize * 0.4, beam - 8, 0, beam - 5, halfSize * 0.35, beam - 9, effQuality, 1.0);

    drawCurvedSail(
      ctx,
      halfSize * 0.34,
      halfSize * 0.62,
      16,
      donorSkin ? 'sail_ally' : 'sail_pirate',
      donorSkin ? '#059669' : '#9f1239',
      '#38bdf8',
      effQuality
    );

    const bridgeX = -halfSize - 8;
    const bridgeH = halfSize * 0.8;
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(bridgeX, -bridgeH / 2, 30, bridgeH, 5);
    ctx.fill();
    ctx.stroke();

    if (effQuality !== 'bajo') {
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(bridgeX - 1, -bridgeH * 0.42, 3, 4);
      ctx.fillRect(bridgeX - 1, bridgeH * 0.42 - 4, 3, 4);
    }

    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(bridgeX + 19, -bridgeH * 0.34, 7, bridgeH * 0.68);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(bridgeX + 21, -bridgeH * 0.28, 3, bridgeH * 0.56);
  } else if (isSloop) {
    ctx.fillStyle = 'rgba(2, 10, 18, 0.45)';
    ctx.beginPath();
    ctx.moveTo(halfSize + 25, 5);
    ctx.quadraticCurveTo(halfSize * 0.32, halfSize + 7, -halfSize - 6, halfSize * 0.86 + 5);
    ctx.lineTo(-halfSize - 6, -halfSize * 0.86 + 5);
    ctx.quadraticCurveTo(halfSize * 0.32, -halfSize - 1, halfSize + 25, 5);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(halfSize + 23, 0);
    ctx.quadraticCurveTo(halfSize * 0.28, halfSize + 3, -halfSize - 7, halfSize * 0.84);
    ctx.lineTo(-halfSize - 9, 0);
    ctx.lineTo(-halfSize - 7, -halfSize * 0.84);
    ctx.quadraticCurveTo(halfSize * 0.28, -halfSize - 3, halfSize + 23, 0);
    ctx.closePath();
    fillWithOptionalPattern(ctx, '#73401c', 'wood_hull_dark', effQuality, 0.84);
    ctx.strokeStyle = damagedMode ? '#ef4444' : '#e2e8f0';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(halfSize + 11, 0);
    ctx.quadraticCurveTo(halfSize * 0.24, halfSize * 0.8, -halfSize + 2, halfSize * 0.68);
    ctx.lineTo(-halfSize + 2, -halfSize * 0.68);
    ctx.quadraticCurveTo(halfSize * 0.24, -halfSize * 0.8, halfSize + 11, 0);
    ctx.closePath();
    fillWithOptionalPattern(ctx, '#9c5e2f', 'wood_deck_warm', effQuality, 0.96);
    ctx.strokeStyle = 'rgba(253, 224, 171, 0.36)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    drawEnergyConduit(ctx, -halfSize * 0.16, 0, halfSize + 6, 0, '#38bdf8', effQuality);

    ctx.beginPath();
    ctx.roundRect(-halfSize * 0.62, -halfSize * 0.36, 28, halfSize * 0.72, 4);
    fillWithOptionalPattern(
      ctx,
      donorSkin ? '#065f46' : '#5c3317',
      donorSkin ? 'sail_ally' : 'sail_gold',
      effQuality,
      0.86
    );
    ctx.strokeStyle = donorSkin ? '#fde047' : '#fbbf24';
    ctx.lineWidth = donorSkin ? 2 : 1.6;
    ctx.stroke();

    drawJungleVineAccent(ctx, -halfSize * 0.45, -halfSize * 0.66, 0, -halfSize * 0.74, halfSize * 0.36, -halfSize * 0.56, effQuality, 0.85);

    ctx.fillStyle = '#d97706';
    ctx.fillRect(halfSize + 10, -4, 5, 8);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(halfSize + 13, 0);
    ctx.lineTo(halfSize + 37, 0);
    ctx.stroke();
    if (effQuality !== 'bajo') {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-halfSize * 0.62, 0, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.36)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(halfSize + 35, 0);
      ctx.stroke();
    }

    drawCurvedSail(
      ctx,
      10,
      halfSize * 0.56,
      19,
      donorSkin ? 'sail_ally' : 'sail_cream',
      '#f8fafc',
      '#38bdf8',
      effQuality
    );
  } else if (isShip) {
    const hullLenBonus = isLiner ? 40 : isFrigate ? 35 : isBrig ? 31 : 27;

    ctx.fillStyle = 'rgba(2, 10, 18, 0.5)';
    ctx.beginPath();
    ctx.moveTo(halfSize + hullLenBonus + 5, 6);
    ctx.quadraticCurveTo(halfSize * 0.25, halfSize + 11, -halfSize - 13, halfSize * 0.86 + 6);
    ctx.lineTo(-halfSize - 13, -halfSize * 0.86 + 6);
    ctx.quadraticCurveTo(halfSize * 0.25, -halfSize - 4, halfSize + hullLenBonus + 5, 6);
    ctx.closePath();
    ctx.fill();

    const baseHull = isLiner
      ? '#334155'
      : isFrigate
        ? '#683518'
        : isBrig
          ? '#7c451e'
          : '#8d5027';
    ctx.beginPath();
    ctx.moveTo(halfSize + hullLenBonus, 0);
    ctx.quadraticCurveTo(halfSize * 0.22, halfSize + 7, -halfSize - 13, halfSize * 0.84);
    ctx.lineTo(-halfSize - 16, 0);
    ctx.lineTo(-halfSize - 13, -halfSize * 0.84);
    ctx.quadraticCurveTo(halfSize * 0.22, -halfSize - 7, halfSize + hullLenBonus, 0);
    ctx.closePath();
    fillWithOptionalPattern(
      ctx,
      baseHull,
      isLiner ? 'steel_stealth_deck' : 'wood_hull_dark',
      effQuality,
      0.8
    );
    ctx.strokeStyle = damagedMode
      ? '#ef4444'
      : isLiner
        ? '#38bdf8'
        : isFrigate
          ? '#94a3b8'
          : isBrig
            ? '#f59e0b'
            : '#cbd5e1';
    ctx.lineWidth = isLiner ? 3.8 : isFrigate ? 3.4 : 2.9;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(halfSize + hullLenBonus - 15, 0);
    ctx.quadraticCurveTo(halfSize * 0.2, halfSize * 0.78, -halfSize - 2, halfSize * 0.72);
    ctx.lineTo(-halfSize - 2, -halfSize * 0.72);
    ctx.quadraticCurveTo(halfSize * 0.2, -halfSize * 0.78, halfSize + hullLenBonus - 15, 0);
    ctx.closePath();
    fillWithOptionalPattern(
      ctx,
      isLiner ? '#1e293b' : '#9c5e2f',
      isLiner ? 'steel_stealth_deck' : 'wood_deck_warm',
      effQuality,
      0.96
    );
    ctx.strokeStyle = isLiner ? 'rgba(148, 163, 184, 0.42)' : 'rgba(254, 240, 210, 0.34)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    if (isLiner) {
      ctx.beginPath();
      ctx.moveTo(halfSize + hullLenBonus - 28, 0);
      ctx.lineTo(halfSize * 0.2, halfSize * 0.36);
      ctx.lineTo(-halfSize * 0.25, halfSize * 0.34);
      ctx.lineTo(-halfSize * 0.25, -halfSize * 0.34);
      ctx.lineTo(halfSize * 0.2, -halfSize * 0.36);
      ctx.closePath();
      fillWithOptionalPattern(ctx, '#854d27', 'wood_deck_warm', effQuality, 0.88);
    }

    if (isFrigate) {
      ctx.strokeStyle = isLiner ? '#cbd5e1' : '#94a3b8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-halfSize + 10, -halfSize * 0.73);
      ctx.quadraticCurveTo(halfSize * 0.2, -halfSize * 0.85, halfSize + hullLenBonus - 16, -6);
      ctx.moveTo(-halfSize + 10, halfSize * 0.73);
      ctx.quadraticCurveTo(halfSize * 0.2, halfSize * 0.85, halfSize + hullLenBonus - 16, 6);
      ctx.stroke();
    }

    const shipCoreX = -halfSize * 0.28;
    const shipCoreR = isLiner ? 8.5 : isFrigate ? 7.2 : 6;
    drawEnergyConduit(ctx, shipCoreX + shipCoreR, -4, halfSize + hullLenBonus - 22, -2, isLiner ? '#22d3ee' : '#38bdf8', effQuality);
    drawEnergyConduit(ctx, shipCoreX + shipCoreR, 4, halfSize + hullLenBonus - 22, 2, isLiner ? '#22d3ee' : '#38bdf8', effQuality);

    drawJungleVineAccent(ctx, -halfSize * 0.55, -halfSize * 0.72, -halfSize * 0.08, -halfSize * 0.8, halfSize * 0.34, -halfSize * 0.64, effQuality, 0.95);
    if (isBrig) {
      drawJungleVineAccent(ctx, -halfSize * 0.45, halfSize * 0.72, 0, halfSize * 0.79, halfSize * 0.36, halfSize * 0.64, effQuality, 0.9);
    }

    ctx.fillStyle = isLiner ? '#64748b' : '#b45309';
    ctx.fillRect(halfSize + hullLenBonus - 13, -4.5, 6, 9);
    if (!isLiner) {
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = isBrig ? 4.2 : 3.4;
      ctx.beginPath();
      ctx.moveTo(halfSize + hullLenBonus - 10, 0);
      ctx.lineTo(halfSize + hullLenBonus + (isBrig ? 25 : 18), 0);
      ctx.stroke();

      if (effQuality !== 'bajo') {
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = isBrig ? '#fbbf24' : '#cbd5e1';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(halfSize + hullLenBonus + (isBrig ? 22 : 16), 0);
        ctx.lineTo(halfSize + hullLenBonus - 10, -10);
        ctx.quadraticCurveTo(halfSize + hullLenBonus - 2, 0, halfSize + hullLenBonus - 10, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(halfSize + hullLenBonus - 12, -3.5, 14, 7);
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(halfSize + hullLenBonus + 3, 0, 4.8, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isFrigate) {
      const cannonXs = isLiner
        ? [-halfSize * 0.3, 0, halfSize * 0.3]
        : [-halfSize * 0.15, halfSize * 0.25];
      for (const cx of cannonXs) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(cx - 4, -halfSize * 0.84 - 5, 8, 9);
        ctx.fillRect(cx - 4, halfSize * 0.84 - 4, 8, 9);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(cx - 2.5, -halfSize * 0.84 - 6, 5, 2.5);
        ctx.fillRect(cx - 2.5, halfSize * 0.84 + 3.5, 5, 2.5);
      }
    }

    const roofW = isFrigate ? 30 : 25;
    const roofH = halfSize * 0.78;
    ctx.beginPath();
    ctx.roundRect(-halfSize - 8, -roofH / 2, roofW, roofH, 4);
    fillWithOptionalPattern(
      ctx,
      isLiner ? '#1e293b' : '#451a03',
      isLiner ? 'steel_stealth_deck' : 'wood_hull_dark',
      effQuality,
      0.84
    );
    ctx.strokeStyle = isLiner ? '#38bdf8' : '#d97706';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = isLiner ? '#334155' : '#78350f';
    ctx.fillRect(-halfSize - 2, -roofH / 2 + 5, roofW - 12, roofH - 10);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-halfSize + 8, -7, 10, 14);
    if (effQuality !== 'bajo') {
      ctx.fillStyle = isLiner ? '#22d3ee' : '#fef08a';
      ctx.fillRect(-halfSize - 9, -roofH * 0.34, 2.5, 3.5);
      ctx.fillRect(-halfSize - 9, roofH * 0.34 - 3.5, 2.5, 3.5);
    }

    const sailXs = isLiner
      ? [halfSize * 0.24]
      : isBrig
        ? [-halfSize * 0.02, halfSize * 0.34]
        : [halfSize * 0.16];
    const sailKind: ShipTextureKind = donorSkin
      ? 'sail_ally'
      : isLiner
        ? 'sail_pirate'
        : isFrigate
          ? 'sail_gold'
          : 'sail_cream';
    for (const sx of sailXs) {
      const span = isLiner ? halfSize * 0.62 : halfSize * 0.66;
      if (effQuality !== 'bajo') {
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx - 16, -span * 0.72);
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx - 16, span * 0.72);
        ctx.stroke();
      }
      drawCurvedSail(
        ctx,
        sx,
        span,
        isLiner ? 16 : 17,
        sailKind,
        isLiner ? '#9f1239' : '#f8fafc',
        isLiner ? '#38bdf8' : isFrigate ? '#fbbf24' : '#cbd5e1',
        effQuality
      );
    }
  } else {
    ctx.fillStyle = 'rgba(2, 10, 18, 0.44)';
    ctx.beginPath();
    ctx.roundRect(-halfSize + 4, -halfSize + 4, halfSize * 2, halfSize * 2, 10);
    ctx.fill();

    const logCount = 7;
    const logW = (halfSize * 2 - 8) / logCount;
    for (let i = 0; i < logCount; i++) {
      const ly = -halfSize + 4 + i * logW;
      ctx.beginPath();
      ctx.roundRect(-halfSize, ly, halfSize * 2, logW - 1, 5);
      fillWithOptionalPattern(
        ctx,
        i % 2 === 0 ? '#8b4f24' : '#7c451e',
        'wood_raft_log',
        effQuality,
        0.92
      );
      ctx.strokeStyle = damagedMode ? '#ef4444' : '#451a03';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.strokeStyle = '#d6b37c';
    ctx.lineWidth = 2;
    for (const rx of [-halfSize + 8, halfSize - 8]) {
      ctx.beginPath();
      ctx.moveTo(rx, -halfSize + 6);
      ctx.lineTo(rx, halfSize - 6);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.rect(-halfSize + 10, -halfSize + 10, halfSize * 2 - 20, halfSize * 2 - 20);
    fillWithOptionalPattern(ctx, '#a1622e', 'wood_deck_warm', effQuality, 0.96);
    ctx.strokeStyle = '#5c3317';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 2.1;
    for (const cx of [-halfSize + 10, halfSize - 14]) {
      for (const cy of [-halfSize + 10, halfSize - 14]) {
        ctx.strokeRect(cx, cy, 5, 5);
      }
    }

    drawJungleVineAccent(ctx, -halfSize + 12, halfSize - 9, 0, halfSize - 6, halfSize - 12, halfSize - 10, effQuality, 0.85);
    drawEnergyConduit(ctx, -4, halfSize * 0.36, halfSize - 14, halfSize * 0.24, '#38bdf8', effQuality);

    const roofX = -halfSize + 10;
    const roofY = -halfSize + 10;
    const roofW = 28;
    const roofH = 22;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.fillRect(roofX + 3, roofY + 4, roofW, roofH);

    ctx.beginPath();
    ctx.roundRect(roofX, roofY, roofW, roofH, 3);
    fillWithOptionalPattern(
      ctx,
      donorSkin ? '#047857' : '#d97706',
      donorSkin ? 'sail_ally' : 'sail_gold',
      effQuality,
      0.88
    );
    ctx.strokeStyle = donorSkin ? '#fde047' : '#fef3c7';
    ctx.lineWidth = donorSkin ? 1.8 : 1.4;
    ctx.stroke();

    ctx.strokeStyle = donorSkin ? '#fef08a' : '#fde68a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(roofX, roofY + roofH / 2);
    ctx.lineTo(roofX + roofW, roofY + roofH / 2);
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(roofX + roofW + 2, roofY + roofH - 2, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  if (damagedMode) {
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-12, -halfSize * 0.4);
    ctx.lineTo(-4, -halfSize * 0.2);
    ctx.lineTo(-10, 2);
    ctx.moveTo(14, halfSize * 0.35);
    ctx.lineTo(6, halfSize * 0.14);
    ctx.stroke();
  }

  ctx.fillStyle = isWarship ? '#334155' : '#b45309';
  ctx.strokeStyle = isWarship ? '#38bdf8' : '#fbbf24';
  ctx.lineWidth = 1.5;
  ctx.fillRect(-halfSize * 0.25, -14, 15, 15);
  ctx.strokeRect(-halfSize * 0.25, -14, 15, 15);

  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = isWarship ? '#22d3ee' : '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(halfSize - 18, 0, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = isWarship ? '#22d3ee' : '#94a3b8';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(halfSize - 27, 0);
  ctx.lineTo(halfSize - 9, 0);
  ctx.moveTo(halfSize - 18, -9);
  ctx.lineTo(halfSize - 18, 9);
  ctx.stroke();

  if (hasDistiller) {
    ctx.fillStyle = '#0284c7';
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(-halfSize * 0.52, 10, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (hasSolar) {
    ctx.fillStyle = '#1d4ed8';
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-10, -halfSize * 0.68, 22, 10);
    ctx.strokeRect(-10, -halfSize * 0.68, 22, 10);
  }
  if (hasEngine) {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-halfSize - 10, -9, 10, 18);
    ctx.strokeRect(-halfSize - 10, -9, 10, 18);
  }

  // Animated Energy Cores & Rotating Radar
  if (isWarship) {
    const coreX = -halfSize * 0.48;
    drawCompactEnergyCore(ctx, coreX, 0, 11.5, time, effQuality, '#a3e635', '34, 211, 238', '#bef264');
    const bridgeX = -halfSize - 8;
    ctx.save();
    ctx.translate(bridgeX + 10, 0);
    ctx.rotate(time * 2.4);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-10, -2.2, 20, 4.4);
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (isSloop) {
    drawCompactEnergyCore(ctx, -halfSize * 0.16, 0, 5.5, time, effQuality, '#38bdf8', '56, 189, 248', '#bae6fd');
  } else if (isShip) {
    const shipCoreX = -halfSize * 0.28;
    const shipCoreR = isLiner ? 8.5 : isFrigate ? 7.2 : isBrig ? 6 : 6;
    drawCompactEnergyCore(
      ctx,
      shipCoreX,
      0,
      shipCoreR,
      time,
      effQuality,
      isLiner ? '#a3e635' : '#38bdf8',
      isLiner ? '34, 211, 238' : '56, 189, 248',
      isLiner ? '#bef264' : '#7dd3fc'
    );
  } else {
    drawCompactEnergyCore(ctx, -4, halfSize * 0.36, 4.5, time, effQuality, '#38bdf8', '56, 189, 248', '#bae6fd');
  }

  if (state.shipRadioBuilt) {
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-halfSize * 0.45, -halfSize * 0.65);
    ctx.lineTo(-halfSize * 0.45, -halfSize * 0.65 - 14);
    ctx.stroke();
    ctx.fillStyle = Math.sin(time * 8) > 0 ? '#22d3ee' : '#fde047';
    ctx.beginPath();
    ctx.arc(-halfSize * 0.45, -halfSize * 0.65 - 15, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
  if ((state.raft.shieldLevel || 0) > 0) {
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 + Math.sin(time * 5) * 0.18})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([10, 5]);
    ctx.beginPath();
    ctx.ellipse(0, 0, halfSize + (isWarship ? 34 : 18), halfSize + 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (state.warshipNuclearShield) {
    ctx.strokeStyle = `rgba(163, 230, 53, ${0.45 + Math.sin(time * 4) * 0.2})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, halfSize + (isWarship ? 42 : 24), halfSize + 16, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 6 Modular Ship Upgrades & Ancient Weapon ("Aegis Solis") visuals
  const shipMods = state.shipModules;
  if (shipMods) {
    const modTotals = getShipModuleBonusTotals(state);
    const timonColor = shipMods.timon ? getRarityColor(shipMods.timon) : null;
    const banderaColor = shipMods.bandera ? getRarityColor(shipMods.bandera) : null;
    const proaColor = shipMods.proa ? getRarityColor(shipMods.proa) : null;
    const quillaColor = shipMods.quilla ? getRarityColor(shipMods.quilla) : null;
    const mastilColor = shipMods.mastil ? getRarityColor(shipMods.mastil) : null;
    const cascoColor = shipMods.casco ? getRarityColor(shipMods.casco) : null;

    if (quillaColor && modTotals.quillaLv > 0) {
      ctx.strokeStyle = quillaColor;
      ctx.lineWidth = 1.6 + modTotals.quillaLv * 0.3;
      ctx.beginPath();
      ctx.moveTo(-halfSize * 0.72, -halfSize * 0.86);
      ctx.lineTo(halfSize * 0.68, -halfSize * 0.72);
      ctx.moveTo(-halfSize * 0.72, halfSize * 0.86);
      ctx.lineTo(halfSize * 0.68, halfSize * 0.72);
      ctx.stroke();
    }
    if (cascoColor && modTotals.cascoLv > 0) {
      ctx.fillStyle = cascoColor;
      ctx.fillRect(-halfSize * 0.35, -halfSize * 0.94, halfSize * 0.65, 3.2);
      ctx.fillRect(-halfSize * 0.35, halfSize * 0.94 - 3.2, halfSize * 0.65, 3.2);
    }
    if (timonColor && modTotals.timonLv > 0) {
      ctx.fillStyle = timonColor;
      ctx.fillRect(-halfSize - 10, -3.5, 9, 7);
    }
    if (proaColor && modTotals.proaLv > 0) {
      const bowX = halfSize + (isWarship ? 54 + Math.min(24, (lv - 7) * 8) : lv >= 6 ? 26 : 12);
      ctx.fillStyle = proaColor;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bowX + 12 + modTotals.proaLv * 2.5, 0);
      ctx.lineTo(bowX - 6, -7 - modTotals.proaLv);
      ctx.lineTo(bowX - 6, 7 + modTotals.proaLv);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (mastilColor && modTotals.mastilLv > 0) {
      ctx.strokeStyle = mastilColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(4, 0, 7 + modTotals.mastilLv * 0.8, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (banderaColor && modTotals.banderaLv > 0) {
      const waveY = Math.sin(time * 7) * 3;
      ctx.fillStyle = banderaColor;
      ctx.beginPath();
      ctx.moveTo(-halfSize * 0.52, -halfSize * 0.55);
      ctx.lineTo(-halfSize * 0.52 - 18, -halfSize * 0.55 - 5 + waveY);
      ctx.lineTo(-halfSize * 0.52 - 14, -halfSize * 0.55 + 4 + waveY);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (state.ancientWeaponAwakened) {
    const pulse = 0.65 + Math.sin(time * 5.5) * 0.25;
    ctx.strokeStyle = `rgba(253, 224, 71, ${pulse})`;
    ctx.fillStyle = `rgba(251, 191, 36, ${0.18 + Math.sin(time * 4) * 0.06})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(halfSize * 0.35, -halfSize * 0.88);
    ctx.lineTo(-halfSize * 0.38, -halfSize - 32);
    ctx.lineTo(-halfSize * 0.72, -halfSize * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(halfSize * 0.35, halfSize * 0.88);
    ctx.lineTo(-halfSize * 0.38, halfSize + 32);
    ctx.lineTo(-halfSize * 0.72, halfSize * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const cannonX = halfSize + (isWarship ? 52 : 18);
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(cannonX, 0, 5.5 + Math.sin(time * 8) * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mounted Warm Fire Torches on Bow & Stern (all vessel tiers)
  const vesselTorches = getPlayerVesselTorchOffsets(lv, halfSize);
  for (let ti = 0; ti < vesselTorches.length; ti++) {
    const [tx, ty] = vesselTorches[ti];
    drawVesselDeckTorch(ctx, tx, ty, time, effQuality, ti * 1.7);
  }

  ctx.restore();

  // Hull HP Bar when damaged or below max
  if (state.raft.hp < state.raft.maxHp || state.raft.damagedMode) {
    const bw = 82;
    ctx.fillStyle = 'rgba(4, 14, 23, 0.85)';
    ctx.fillRect(-bw / 2 - 1, halfSize + 12, bw + 2, 7);
    ctx.fillStyle = state.raft.damagedMode ? '#ef4444' : '#38bdf8';
    ctx.fillRect(-bw / 2, halfSize + 13, bw * Math.max(0, state.raft.hp / state.raft.maxHp), 5);
    if (state.raft.damagedMode) {
      ctx.font = '700 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fda4af';
      ctx.fillText('¡CASCO AVERIADO! REPARA', 0, halfSize + 32);
    }
  }

  ctx.restore();

  // Up to 8 Naval Turrets
  if (state.raft.turretLevel > 0) {
    let nearest: EnemyEntity | undefined = enemies[0];
    let bestD2 = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.isLeviathan) continue;
      const dx = e.x - raft.x;
      const dy = e.y - raft.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        nearest = e;
      }
    }
    const aimAngle = nearest ? Math.atan2(nearest.y - raft.y, nearest.x - raft.x) : raft.angle;
    const turCount = Math.min(8, state.raft.turretLevel);
    const cosR = Math.cos(raft.angle);
    const sinR = Math.sin(raft.angle);
    for (let i = 0; i < turCount; i++) {
      const factor = TURRET_HARDPOINT_FACTORS[i];
      const lx = halfSize * factor[0];
      const ly = halfSize * factor[1];
      const tx = raft.x + lx * cosR - ly * sinR;
      const ty = raft.y + lx * sinR + ly * cosR;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(aimAngle);
      ctx.fillStyle = isWarship ? '#1e293b' : '#334155';
      ctx.strokeStyle = isWarship ? '#22d3ee' : '#d97706';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, isWarship ? 8.2 : 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (isWarship) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(1, -3.4, 15, 2.2);
        ctx.fillRect(1, 1.2, 15, 2.2);
        ctx.fillStyle = '#a3e635';
        ctx.beginPath();
        ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(0, -2.5, 14, 5);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Orbiting Defense Drones
  const droneCount = Math.min(3, state.raft.droneLevel || 0);
  if (droneCount > 0) {
    const orbitR = halfSize + (isWarship ? 48 : 30);
    for (let d = 0; d < droneCount; d++) {
      const da = time * 2.1 + (d * Math.PI * 2) / droneCount;
      const dx = raft.x + Math.cos(da) * orbitR;
      const dy = raft.y + Math.sin(da) * orbitR;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(time * 4);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(6, 0);
      ctx.lineTo(0, 6);
      ctx.lineTo(-6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

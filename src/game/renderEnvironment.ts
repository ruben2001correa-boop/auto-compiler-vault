import { drawCachedRadialGlow } from './renderGradients';
import type { GraphicsQualityMode, WeatherType } from './types';

export function drawWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  weather: WeatherType,
  lightningAlpha: number,
  time: number,
  quality: GraphicsQualityMode = 'medio',
  adaptiveLowPerf = false,
  densityOverride?: number
): void {
  const effLow = adaptiveLowPerf || quality === 'bajo';
  const baseScale = adaptiveLowPerf ? 0.22 : quality === 'bajo' ? 0.32 : quality === 'medio' ? 0.65 : 1;
  const densityScale =
    typeof densityOverride === 'number'
      ? Math.max(0.15, Math.min(baseScale, baseScale * densityOverride))
      : baseScale;
  const skipSplashes = effLow || (typeof densityOverride === 'number' && densityOverride < 0.7);
  if (weather === 'lluvia' || weather === 'tormenta') {
    const baseCount = weather === 'tormenta' ? 105 : 60;
    const count = Math.max(8, Math.round(baseCount * densityScale));
    ctx.save();
    ctx.strokeStyle =
      weather === 'tormenta' ? 'rgba(186, 230, 253, 0.38)' : 'rgba(147, 197, 253, 0.26)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const rx = ((i * 193 + time * 420) % (width + 120)) - 60;
      const ry = ((i * 97 + time * 680) % (height + 120)) - 60;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 12, ry + 20);
    }
    ctx.stroke();

    if (!skipSplashes) {
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.16)';
      const splashN = quality === 'alto' ? 8 : 4;
      for (let i = 0; i < splashN; i++) {
        const phase = (time * 2 + i * 0.37) % 1;
        const px = (((i * 313 + 71) % 1000) / 1000) * width;
        const py = (((i * 541 + 29) % 1000) / 1000) * height;
        ctx.beginPath();
        ctx.arc(px, py, 2 + phase * 10, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  if (weather === 'brisa' || weather === 'oleaje') {
    const waveCount = Math.max(4, Math.round(14 * densityScale));
    ctx.save();
    ctx.strokeStyle =
      weather === 'oleaje' ? 'rgba(125, 211, 252, 0.22)' : 'rgba(224, 242, 254, 0.15)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < waveCount; i++) {
      const wx = ((i * 211 + time * (weather === 'oleaje' ? 210 : 140)) % (width + 180)) - 90;
      const wy = (i * 137 + 45) % height;
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 24, wy - 6, wx + 48, wy);
    }
    ctx.stroke();
    ctx.restore();
  }

  if (weather === 'niebla') {
    ctx.save();
    ctx.fillStyle = effLow ? 'rgba(203, 213, 225, 0.14)' : 'rgba(203, 213, 225, 0.16)';
    ctx.fillRect(0, 0, width, height);
    if (!effLow && quality === 'alto') {
      const fogStops = [
        [0, 'rgba(226, 232, 240, 0.22)'],
        [1, 'rgba(203, 213, 225, 0)'],
      ] as const;
      for (let i = 0; i < 6; i++) {
        const fx = ((i * 280 + time * 18) % (width + 320)) - 160;
        const fy = (i * 140 + 60) % height;
        drawCachedRadialGlow(ctx, fx, fy, 185, 0.14, fogStops);
      }
    } else if (!effLow && quality === 'medio') {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.10)';
      for (let i = 0; i < 4; i++) {
        const fx = ((i * 340 + time * 16) % (width + 320)) - 220;
        const fy = ((i * 175 + 40) % Math.max(120, height - 80));
        ctx.fillRect(fx, fy, 240, 52);
      }
    }
    ctx.restore();
  }

  if (weather === 'despejado' && quality === 'alto' && !adaptiveLowPerf) {
    ctx.save();
    drawCachedRadialGlow(ctx, width * 0.15, 0, 260, 0.05, [
      [0, 'rgba(253, 224, 71, 0.09)'],
      [1, 'rgba(253, 224, 71, 0)'],
    ]);
    ctx.restore();
  }

  if (lightningAlpha > 0.02) {
    ctx.fillStyle = `rgba(224, 242, 254, ${Math.min(0.45, lightningAlpha)})`;
    ctx.fillRect(0, 0, width, height);
  }
}

export function drawFishFrenzySchools(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  time: number
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(250, 204, 21, 0.55)';
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2 + time * 0.4;
    const dist = 110 + (i % 3) * 45;
    const fx = px + Math.cos(ang) * dist;
    const fy = py + Math.sin(ang) * dist;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(ang + Math.PI * 0.5);
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function drawOceanCurrents(
  ctx: CanvasRenderingContext2D,
  camX: number,
  camY: number,
  width: number,
  height: number,
  time: number,
  weather: WeatherType,
  dangerousWater: boolean,
  quality: GraphicsQualityMode = 'medio',
  adaptiveLowPerf = false
): void {
  const effLow = adaptiveLowPerf || quality === 'bajo';
  const baseCell = adaptiveLowPerf ? 290 : quality === 'bajo' ? 235 : 165;
  const cell = width * height > 2_050_000 ? Math.round(baseCell * 1.38) : baseCell;
  const startX = Math.floor((camX - width * 0.54) / cell) * cell;
  const endX = camX + width * 0.54 + cell;
  const startY = Math.floor((camY - height * 0.54) / cell) * cell;
  const endY = camY + height * 0.54 + cell;

  ctx.save();
  ctx.strokeStyle = dangerousWater
    ? 'rgba(52, 211, 153, 0.13)'
    : weather === 'oleaje' || weather === 'tormenta'
      ? 'rgba(224, 242, 254, 0.16)'
      : 'rgba(186, 230, 253, 0.09)';
  ctx.lineWidth = weather === 'oleaje' ? 2.2 : 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let x = startX; x <= endX; x += cell) {
    for (let y = startY; y <= endY; y += cell) {
      const shift = Math.sin(time * (weather === 'oleaje' ? 2.5 : 1.4) + x * 0.01 + y * 0.01) * 16;
      ctx.moveTo(x + shift, y);
      ctx.quadraticCurveTo(x + 24 + shift, y - 6, x + 48 + shift, y);
    }
  }
  ctx.stroke();

  if (!effLow) {
    const mGrid = 1450;
    const mStartX = Math.floor((camX - width * 0.6) / mGrid) * mGrid;
    const mEndX = camX + width * 0.6 + mGrid;
    const mStartY = Math.floor((camY - height * 0.6) / mGrid) * mGrid;
    const mEndY = camY + height * 0.6 + mGrid;
    for (let mx = mStartX; mx <= mEndX; mx += mGrid) {
      for (let my = mStartY; my <= mEndY; my += mGrid) {
        if (Math.hypot(mx, my) <= 950) continue;
        for (let ring = 0; ring < 3; ring++) {
          const rr = 34 + ring * 26;
          const rot = time * (1.2 - ring * 0.25) + mx * 0.01;
          ctx.strokeStyle =
            ring === 0 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(186, 230, 253, 0.14)';
          ctx.lineWidth = 2.2 - ring * 0.4;
          ctx.beginPath();
          ctx.arc(mx, my, rr, rot, rot + Math.PI * 1.35);
          ctx.stroke();
        }
      }
    }
  }
  ctx.restore();
}

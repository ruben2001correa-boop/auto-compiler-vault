export type GradientStop = readonly [number, string];

const radialSpriteCache = new Map<string, HTMLCanvasElement>();
const radialStopsFastCache = new WeakMap<readonly GradientStop[], Map<number, HTMLCanvasElement>>();
const coneSpriteCache = new Map<string, HTMLCanvasElement>();
const jetSpriteCache = new Map<string, HTMLCanvasElement>();
const contextScreenGradientCache = new WeakMap<
  CanvasRenderingContext2D,
  Map<string, CanvasGradient>
>();

const MAX_SPRITE_CACHE = 96;
const MAX_CONTEXT_GRADIENTS = 24;

function trimMapIfNeeded<K, V>(map: Map<K, V>, max: number): void {
  if (map.size < max) return;
  const firstKey = map.keys().next().value;
  if (firstKey !== undefined) {
    map.delete(firstKey);
  }
}

function getRadialGlowSprite(
  innerRatio: number,
  stops: readonly GradientStop[],
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const quantizedRatio = Math.max(0, Math.min(0.92, Math.round(innerRatio * 20) / 20));
  let byRatio = radialStopsFastCache.get(stops);
  if (byRatio) {
    const fastHit = byRatio.get(quantizedRatio);
    if (fastHit) return fastHit;
  }

  const key = `${quantizedRatio}|${stops.map(([o, c]) => `${o}:${c}`).join('|')}`;
  let cached = radialSpriteCache.get(key);
  if (!cached) {
    const size = 128;
    const half = size * 0.5;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const tctx = canvas.getContext('2d');
    if (!tctx) return null;

    const grad = tctx.createRadialGradient(half, half, half * quantizedRatio, half, half, half);
    for (const [offset, color] of stops) {
      grad.addColorStop(offset, color);
    }
    tctx.fillStyle = grad;
    tctx.beginPath();
    tctx.arc(half, half, half, 0, Math.PI * 2);
    tctx.fill();

    trimMapIfNeeded(radialSpriteCache, MAX_SPRITE_CACHE);
    radialSpriteCache.set(key, canvas);
    cached = canvas;
  }

  if (!byRatio) {
    byRatio = new Map<number, HTMLCanvasElement>();
    radialStopsFastCache.set(stops, byRatio);
  }
  byRatio.set(quantizedRatio, cached);
  return cached;
}

/**
 * Stamps a pre-rendered radial glow sprite instead of calling ctx.createRadialGradient every frame.
 */
export function drawCachedRadialGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadius: number,
  innerRatio: number,
  stops: readonly GradientStop[],
  alpha = 1,
): void {
  if (outerRadius <= 0.5) return;
  const sprite = getRadialGlowSprite(innerRatio, stops);
  if (!sprite) {
    ctx.fillStyle = stops[0]?.[1] ?? 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (alpha < 0.999) {
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * Math.max(0, Math.min(1, alpha));
    ctx.drawImage(sprite, cx - outerRadius, cy - outerRadius, outerRadius * 2, outerRadius * 2);
    ctx.globalAlpha = prevAlpha;
  } else {
    ctx.drawImage(sprite, cx - outerRadius, cy - outerRadius, outerRadius * 2, outerRadius * 2);
  }
}

/**
 * Draws a cached triangular beam cone pointing +X from (0, 0) to (length, +-halfSpread).
 */
export function drawCachedBeamCone(
  ctx: CanvasRenderingContext2D,
  length: number,
  halfSpread: number,
  startColor: string,
  endColor: string,
): void {
  if (typeof document === 'undefined') return;
  const key = `${length}x${halfSpread}|${startColor}|${endColor}`;
  let sprite = coneSpriteCache.get(key);
  if (!sprite) {
    const w = Math.max(8, Math.round(length));
    const h = Math.max(8, Math.round(halfSpread * 2));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const tctx = canvas.getContext('2d');
    if (tctx) {
      const grad = tctx.createLinearGradient(0, h * 0.5, w, h * 0.5);
      grad.addColorStop(0, startColor);
      grad.addColorStop(1, endColor);
      tctx.fillStyle = grad;
      tctx.beginPath();
      tctx.moveTo(0, h * 0.5);
      tctx.lineTo(w, 0);
      tctx.lineTo(w, h);
      tctx.closePath();
      tctx.fill();
    }
    trimMapIfNeeded(coneSpriteCache, MAX_SPRITE_CACHE);
    coneSpriteCache.set(key, canvas);
    sprite = canvas;
  }
  ctx.drawImage(sprite, 0, -halfSpread, length, halfSpread * 2);
}

/**
 * Draws a cached left-pointing stern hydro-jet plume from xTip to xTip + length around yCenter.
 */
export function drawCachedLeftJetPlume(
  ctx: CanvasRenderingContext2D,
  xBaseRight: number,
  yCenter: number,
  length: number,
  halfHeight: number,
  startColor: string,
  endColor: string,
): void {
  if (length <= 0.5 || typeof document === 'undefined') return;
  const key = `${startColor}|${endColor}`;
  let sprite = jetSpriteCache.get(key);
  if (!sprite) {
    const w = 64;
    const h = 24;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const tctx = canvas.getContext('2d');
    if (tctx) {
      const grad = tctx.createLinearGradient(w, h * 0.5, 0, h * 0.5);
      grad.addColorStop(0, startColor);
      grad.addColorStop(1, endColor);
      tctx.fillStyle = grad;
      tctx.beginPath();
      tctx.moveTo(w, 0);
      tctx.lineTo(0, h * 0.5);
      tctx.lineTo(w, h);
      tctx.closePath();
      tctx.fill();
    }
    trimMapIfNeeded(jetSpriteCache, MAX_SPRITE_CACHE);
    jetSpriteCache.set(key, canvas);
    sprite = canvas;
  }
  ctx.drawImage(sprite, xBaseRight - length, yCenter - halfHeight, length, halfHeight * 2);
}

/**
 * Caches full-screen CanvasGradient instances per CanvasRenderingContext2D and viewport size.
 */
export function getCachedScreenRadialGradient(
  ctx: CanvasRenderingContext2D,
  key: string,
  x0: number,
  y0: number,
  r0: number,
  x1: number,
  y1: number,
  r1: number,
  stops: readonly GradientStop[],
): CanvasGradient {
  let map = contextScreenGradientCache.get(ctx);
  if (!map) {
    map = new Map<string, CanvasGradient>();
    contextScreenGradientCache.set(ctx, map);
  }
  const cacheKey = `${key}:${Math.round(x0)}:${Math.round(y0)}:${Math.round(r0)}:${Math.round(r1)}`;
  const hit = map.get(cacheKey);
  if (hit) return hit;

  const grad = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  trimMapIfNeeded(map, MAX_CONTEXT_GRADIENTS);
  map.set(cacheKey, grad);
  return grad;
}

import type { GraphicsQualityMode, WeatherType } from './types';

export type ShipTextureKind =
  | 'wood_raft_log'
  | 'wood_deck_warm'
  | 'wood_hull_dark'
  | 'steel_stealth_deck'
  | 'sail_cream'
  | 'sail_pirate'
  | 'sail_ally'
  | 'sail_sabo'
  | 'sail_gold';

export type SeaTextureKind = 'sea_normal' | 'sea_storm' | 'sea_dangerous';

export type WorldTextureKind =
  | 'terrain_grass'
  | 'terrain_sand'
  | 'struct_wood'
  | 'struct_stone'
  | 'struct_tech'
  | 'struct_shingle_roof';

export type CachedPatternKind = ShipTextureKind | SeaTextureKind | WorldTextureKind;

interface ContextQualityPatterns {
  medio: Partial<Record<CachedPatternKind, CanvasPattern | null>>;
  alto: Partial<Record<CachedPatternKind, CanvasPattern | null>>;
}

const tileCanvasCache = new Map<string, HTMLCanvasElement>();
const contextPatternCache = new WeakMap<CanvasRenderingContext2D, ContextQualityPatterns>();

function makeOffscreenTile(
  w: number,
  h: number,
  paint: (tctx: CanvasRenderingContext2D, w: number, h: number) => void
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tctx = c.getContext('2d');
  if (!tctx) return null;
  paint(tctx, w, h);
  return c;
}

function getOrBuildShipTile(
  kind: ShipTextureKind,
  quality: GraphicsQualityMode
): HTMLCanvasElement | null {
  if (quality === 'bajo') return null;
  const key = `ship:${kind}:${quality}`;
  const cached = tileCanvasCache.get(key);
  if (cached) return cached;

  const isHigh = quality === 'alto';
  let tile: HTMLCanvasElement | null = null;

  if (kind === 'wood_raft_log') {
    tile = makeOffscreenTile(64, 64, (g, w, h) => {
      g.fillStyle = '#8b5126';
      g.fillRect(0, 0, w, h);
      for (let row = 0; row < 4; row++) {
        const y = row * 16;
        g.fillStyle = row % 2 === 0 ? 'rgba(204, 126, 66, 0.36)' : 'rgba(54, 20, 4, 0.24)';
        g.fillRect(0, y, w, 14);
        g.fillStyle = 'rgba(254, 230, 184, 0.26)';
        g.fillRect(0, y + 1.5, w, 1.6);
        g.fillStyle = 'rgba(24, 8, 2, 0.68)';
        g.fillRect(0, y + 14, w, 2);
      }
      if (isHigh) {
        g.strokeStyle = 'rgba(253, 224, 171, 0.24)';
        g.lineWidth = 1.1;
        g.beginPath();
        for (let row = 0; row < 4; row++) {
          const y = row * 16 + 7.5;
          g.moveTo(0, y);
          g.quadraticCurveTo(w * 0.5, y + (row % 2 === 0 ? 2.5 : -2.5), w, y);
        }
        g.stroke();
        g.fillStyle = 'rgba(34, 197, 94, 0.18)';
        g.fillRect(8, 12, 12, 3.5);
        g.fillRect(36, 44, 14, 3.5);
      }
    });
  } else if (kind === 'wood_deck_warm') {
    tile = makeOffscreenTile(64, 64, (g, w, h) => {
      g.fillStyle = '#a86733';
      g.fillRect(0, 0, w, h);
      const seamCols = [18, 46, 10, 36];
      for (let row = 0; row < 4; row++) {
        const y = row * 16;
        g.fillStyle = row % 2 === 0 ? 'rgba(232, 158, 92, 0.36)' : 'rgba(72, 34, 10, 0.26)';
        g.fillRect(0, y, w, 14.5);
        g.fillStyle = 'rgba(254, 240, 210, 0.28)';
        g.fillRect(0, y + 1, w, 1.4);
        g.fillStyle = 'rgba(32, 12, 2, 0.72)';
        g.fillRect(0, y + 14.5, w, 1.5);
        const sx = seamCols[row];
        g.fillRect(sx, y, 1.8, 16);
        g.fillRect((sx + 3.5) % w, y + 4, 1.6, 1.6);
        g.fillRect((sx + 3.5) % w, y + 10.5, 1.6, 1.6);
      }
      if (isHigh) {
        g.strokeStyle = 'rgba(48, 18, 4, 0.32)';
        g.lineWidth = 1.1;
        g.beginPath();
        for (let row = 0; row < 4; row++) {
          const y = row * 16 + 8;
          g.moveTo(0, y);
          g.bezierCurveTo(w * 0.33, y - 2.4, w * 0.66, y + 2.4, w, y);
        }
        g.stroke();
      }
    });
  } else if (kind === 'wood_hull_dark') {
    tile = makeOffscreenTile(64, 64, (g, w, h) => {
      g.fillStyle = '#683619';
      g.fillRect(0, 0, w, h);
      const joints = [14, 42, 26, 54];
      for (let row = 0; row < 4; row++) {
        const y = row * 16;
        g.fillStyle = row % 2 === 0 ? 'rgba(164, 92, 46, 0.36)' : 'rgba(28, 11, 3, 0.32)';
        g.fillRect(0, y, w, 14.5);
        g.fillStyle = 'rgba(253, 212, 158, 0.24)';
        g.fillRect(0, y + 1, w, 1.2);
        g.fillStyle = 'rgba(16, 6, 2, 0.76)';
        g.fillRect(0, y + 14.5, w, 1.5);
        g.fillRect(joints[row], y, 1.8, 16);
      }
      if (isHigh) {
        g.strokeStyle = 'rgba(245, 178, 107, 0.24)';
        g.lineWidth = 1.1;
        g.beginPath();
        for (let row = 0; row < 4; row++) {
          const y = row * 16 + 7.5;
          g.moveTo(0, y);
          g.quadraticCurveTo(w * 0.5, y + (row % 2 === 0 ? -2 : 2), w, y);
        }
        g.stroke();
      }
    });
  } else if (kind === 'steel_stealth_deck') {
    tile = makeOffscreenTile(64, 64, (g, w, h) => {
      g.fillStyle = '#152436';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(34, 58, 88, 0.44)';
      g.fillRect(1, 1, 30, 30);
      g.fillRect(17, 33, 30, 30);
      g.fillStyle = 'rgba(186, 200, 218, 0.22)';
      g.fillRect(1, 1, 30, 1.5);
      g.fillRect(33, 1, 30, 1.5);
      g.fillRect(17, 33, 30, 1.5);
      g.strokeStyle = 'rgba(2, 6, 23, 0.78)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(0, 31.5);
      g.lineTo(w, 31.5);
      g.moveTo(0, 63.5);
      g.lineTo(w, 63.5);
      g.moveTo(31.5, 0);
      g.lineTo(31.5, 32);
      g.moveTo(15.5, 32);
      g.lineTo(15.5, h);
      g.moveTo(47.5, 32);
      g.lineTo(47.5, h);
      g.stroke();

      if (isHigh) {
        g.fillStyle = 'rgba(226, 232, 240, 0.32)';
        for (const [rx, ry] of [
          [4, 4],
          [27, 4],
          [36, 4],
          [59, 4],
          [20, 36],
          [43, 36],
        ]) {
          g.fillRect(rx, ry, 1.8, 1.8);
        }
        // Subtle titanium-energy micro-seam accents
        g.fillStyle = 'rgba(34, 211, 238, 0.16)';
        g.fillRect(33, 30, 12, 1.2);
        g.fillStyle = 'rgba(163, 230, 53, 0.14)';
        g.fillRect(2, 62, 10, 1.2);
      }
    });
  } else {
    const baseBySail: Record<
      Exclude<
        ShipTextureKind,
        'wood_raft_log' | 'wood_deck_warm' | 'wood_hull_dark' | 'steel_stealth_deck'
      >,
      { bg: string; stripe: string; seamShadow: string; stitch: string }
    > = {
      sail_cream: {
        bg: '#f8fafc',
        stripe: 'rgba(148, 163, 184, 0.24)',
        seamShadow: 'rgba(71, 85, 105, 0.38)',
        stitch: 'rgba(100, 116, 139, 0.44)',
      },
      sail_pirate: {
        bg: '#be123c',
        stripe: 'rgba(136, 19, 55, 0.40)',
        seamShadow: 'rgba(76, 5, 25, 0.50)',
        stitch: 'rgba(254, 205, 211, 0.40)',
      },
      sail_ally: {
        bg: '#059669',
        stripe: 'rgba(6, 78, 59, 0.38)',
        seamShadow: 'rgba(2, 44, 34, 0.48)',
        stitch: 'rgba(167, 243, 208, 0.40)',
      },
      sail_sabo: {
        bg: '#ea580c',
        stripe: 'rgba(154, 52, 18, 0.38)',
        seamShadow: 'rgba(67, 20, 7, 0.46)',
        stitch: 'rgba(254, 215, 170, 0.42)',
      },
      sail_gold: {
        bg: '#eab308',
        stripe: 'rgba(161, 98, 7, 0.36)',
        seamShadow: 'rgba(113, 63, 18, 0.46)',
        stitch: 'rgba(254, 249, 195, 0.48)',
      },
    };
    const pal = baseBySail[kind];
    tile = makeOffscreenTile(64, 64, (g, w, h) => {
      g.fillStyle = pal.bg;
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        if ((y / 16) % 2 === 1) {
          g.fillStyle = pal.stripe;
          g.fillRect(0, y, w, 16);
        }
        g.fillStyle = pal.seamShadow;
        g.fillRect(0, y + 15, w, 1);
        g.fillStyle = pal.stitch;
        for (let sx = 2; sx < w; sx += 10) {
          g.fillRect(sx, y + 0.5, 5, 1.2);
        }
      }
      if (isHigh) {
        g.fillStyle = 'rgba(255, 255, 255, 0.12)';
        for (let x = 0; x < w; x += 8) {
          g.fillRect(x, 0, 1, h);
        }
      }
    });
  }

  if (tile) tileCanvasCache.set(key, tile);
  return tile;
}

function getOrBuildSeaTile(
  kind: SeaTextureKind,
  quality: GraphicsQualityMode
): HTMLCanvasElement | null {
  if (quality === 'bajo') return null;
  const key = `sea:${kind}:${quality}`;
  const cached = tileCanvasCache.get(key);
  if (cached) return cached;

  const isHigh = quality === 'alto';
  const tile = makeOffscreenTile(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const primary =
      kind === 'sea_dangerous'
        ? isHigh
          ? 'rgba(52, 211, 153, 0.22)'
          : 'rgba(52, 211, 153, 0.15)'
        : kind === 'sea_storm'
          ? isHigh
            ? 'rgba(186, 230, 253, 0.24)'
            : 'rgba(186, 230, 253, 0.17)'
          : isHigh
            ? 'rgba(125, 211, 252, 0.20)'
            : 'rgba(125, 211, 252, 0.14)';

    const crests: Array<[number, number, number]> = [
      [18, 28, 32],
      [78, 68, 30],
      [32, 102, 28],
      [98, 22, 24],
    ];
    g.lineCap = 'round';
    g.strokeStyle = primary;
    g.lineWidth = 1.7;
    g.beginPath();
    for (const [cx, cy, len] of crests) {
      for (const ox of [0, -w, w]) {
        g.moveTo(cx + ox, cy);
        g.quadraticCurveTo(cx + ox + len * 0.5, cy - 6, cx + ox + len, cy);
      }
    }
    g.stroke();

    if (isHigh) {
      g.strokeStyle = 'rgba(2, 12, 24, 0.16)';
      g.lineWidth = 1.8;
      g.beginPath();
      for (const [cx, cy, len] of crests) {
        for (const ox of [0, -w, w]) {
          g.moveTo(cx + ox, cy + 2.5);
          g.quadraticCurveTo(cx + ox + len * 0.5, cy - 3.5, cx + ox + len, cy + 2.5);
        }
      }
      g.stroke();

      g.fillStyle =
        kind === 'sea_dangerous'
          ? 'rgba(45, 212, 191, 0.09)'
          : 'rgba(224, 242, 254, 0.09)';
      g.beginPath();
      g.ellipse(28, 62, 16, 7, 0.2, 0, Math.PI * 2);
      g.ellipse(90, 100, 18, 8, 0.2, 0, Math.PI * 2);
      g.fill();
    }
  });

  if (tile) tileCanvasCache.set(key, tile);
  return tile;
}

function getOrBuildWorldTile(
  kind: WorldTextureKind,
  quality: GraphicsQualityMode
): HTMLCanvasElement | null {
  if (quality === 'bajo') return null;
  const key = `world:${kind}:${quality}`;
  const cached = tileCanvasCache.get(key);
  if (cached) return cached;

  const isHigh = quality === 'alto';
  let tile: HTMLCanvasElement | null = null;

  if (kind === 'terrain_grass') {
    // Lightweight organic soil mottles + batched grass strokes; extra veins/specks in alto
    tile = makeOffscreenTile(64, 64, (g) => {
      g.clearRect(0, 0, 64, 64);
      g.fillStyle = 'rgba(255, 255, 255, 0.09)';
      g.beginPath();
      g.ellipse(16, 16, 14, 10, 0.3, 0, Math.PI * 2);
      g.ellipse(50, 48, 12, 9, 0.3, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = 'rgba(6, 20, 10, 0.14)';
      g.beginPath();
      g.ellipse(46, 18, 12, 9, -0.2, 0, Math.PI * 2);
      g.ellipse(18, 48, 13, 9, -0.2, 0, Math.PI * 2);
      g.fill();

      // Single batched path for crisp grass blades
      g.strokeStyle = 'rgba(4, 24, 12, 0.34)';
      g.lineWidth = 1.6;
      g.lineCap = 'round';
      g.beginPath();
      for (const [tx, ty] of [
        [10, 14],
        [38, 12],
        [24, 34],
        [52, 36],
        [14, 54],
        [44, 56],
      ]) {
        g.moveTo(tx - 3, ty);
        g.lineTo(tx - 4.5, ty - 4.5);
        g.moveTo(tx + 1, ty);
        g.lineTo(tx + 2.5, ty - 5);
      }
      g.stroke();

      if (isHigh) {
        g.strokeStyle = 'rgba(236, 253, 245, 0.22)';
        g.lineWidth = 1.1;
        g.beginPath();
        for (const [tx, ty] of [
          [10, 14],
          [38, 12],
          [24, 34],
          [52, 36],
          [14, 54],
          [44, 56],
        ]) {
          g.moveTo(tx + 0.5, ty - 0.5);
          g.lineTo(tx + 2, ty - 4.5);
        }
        g.stroke();

        g.fillStyle = 'rgba(15, 23, 42, 0.22)';
        g.fillRect(28, 20, 2, 2);
        g.fillRect(56, 24, 2, 2);
        g.fillRect(8, 38, 2, 2);
      }
    });
  } else if (kind === 'terrain_sand') {
    // Lightweight coastal sand ripples + crisp mineral specks
    tile = makeOffscreenTile(64, 64, (g, w) => {
      g.clearRect(0, 0, w, 64);
      g.strokeStyle = 'rgba(110, 64, 12, 0.22)';
      g.lineWidth = 1.6;
      g.lineCap = 'round';
      g.beginPath();
      for (const [rx, ry, len] of [
        [6, 16, 22],
        [36, 34, 20],
        [10, 52, 24],
      ]) {
        g.moveTo(rx, ry);
        g.quadraticCurveTo(rx + len * 0.5, ry - 3.5, rx + len, ry);
      }
      g.stroke();

      g.fillStyle = 'rgba(102, 56, 10, 0.26)';
      for (const [gx, gy] of [
        [14, 10],
        [48, 14],
        [24, 28],
        [56, 44],
        [16, 44],
        [40, 56],
      ]) {
        g.fillRect(gx, gy, 2, 2);
      }

      if (isHigh) {
        g.strokeStyle = 'rgba(255, 251, 235, 0.28)';
        g.lineWidth = 1.2;
        g.beginPath();
        for (const [rx, ry, len] of [
          [6, 14.5, 22],
          [36, 32.5, 20],
          [10, 50.5, 24],
        ]) {
          g.moveTo(rx, ry);
          g.quadraticCurveTo(rx + len * 0.5, ry - 3.5, rx + len, ry);
        }
        g.stroke();

        g.fillStyle = 'rgba(255, 255, 255, 0.30)';
        g.fillRect(30, 18, 2, 2);
        g.fillRect(52, 26, 2, 2);
        g.fillRect(8, 56, 2, 2);
      }
    });
  } else if (kind === 'struct_wood') {
    // Power-of-two 64x64 timber planks + joints; fine nail details in alto
    tile = makeOffscreenTile(64, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(254, 243, 199, 0.12)';
      g.fillRect(0, 0, w, 15);
      g.fillRect(0, 32, w, 15);
      g.fillStyle = 'rgba(255, 247, 224, 0.24)';
      for (let y = 0; y < h; y += 16) g.fillRect(0, y + 1.2, w, 1.4);
      g.fillStyle = 'rgba(20, 8, 2, 0.58)';
      for (let y = 0; y < h; y += 16) g.fillRect(0, y + 14.5, w, 1.5);
      g.fillRect(18, 0, 1.8, 16);
      g.fillRect(46, 16, 1.8, 16);
      g.fillRect(10, 32, 1.8, 16);
      g.fillRect(38, 48, 1.8, 16);

      if (isHigh) {
        g.fillStyle = 'rgba(15, 23, 42, 0.55)';
        g.fillRect(22, 5, 1.8, 1.8);
        g.fillRect(50, 21, 1.8, 1.8);
        g.fillRect(14, 37, 1.8, 1.8);
        g.fillRect(42, 53, 1.8, 1.8);
      }
    });
  } else if (kind === 'struct_stone') {
    // Power-of-two 64x64 staggered masonry blocks with single batched mortar path
    tile = makeOffscreenTile(64, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(255, 255, 255, 0.10)';
      g.fillRect(0, 0, 32, 16);
      g.fillRect(16, 16, 32, 16);
      g.fillRect(0, 32, 32, 16);
      g.fillRect(16, 48, 32, 16);

      g.fillStyle = 'rgba(15, 23, 42, 0.16)';
      g.fillRect(32, 0, 32, 16);
      g.fillRect(32, 32, 32, 16);

      g.strokeStyle = 'rgba(15, 23, 42, 0.48)';
      g.lineWidth = 1.5;
      g.beginPath();
      for (let y = 0; y <= h; y += 16) {
        g.moveTo(0, y + 0.5);
        g.lineTo(w, y + 0.5);
      }
      g.moveTo(32, 0);
      g.lineTo(32, 16);
      g.moveTo(16, 16);
      g.lineTo(16, 32);
      g.moveTo(48, 16);
      g.lineTo(48, 32);
      g.moveTo(32, 32);
      g.lineTo(32, 48);
      g.moveTo(16, 48);
      g.lineTo(16, 64);
      g.moveTo(48, 48);
      g.lineTo(48, 64);
      g.stroke();

      if (isHigh) {
        g.fillStyle = 'rgba(255, 255, 255, 0.20)';
        for (let y = 0; y < h; y += 16) g.fillRect(1, y + 2, w - 2, 1.3);
      }
    });
  } else if (kind === 'struct_tech') {
    // Power-of-two 64x64 riveted steel panels with batched grid & corner rivets
    tile = makeOffscreenTile(64, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(255, 255, 255, 0.08)';
      g.fillRect(0, 0, 32, 32);
      g.fillRect(32, 32, 32, 32);

      g.fillStyle = 'rgba(226, 232, 240, 0.24)';
      g.fillRect(1, 1, w - 2, 1.5);
      g.fillRect(1, 33, w - 2, 1.5);

      g.strokeStyle = 'rgba(2, 6, 23, 0.54)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(0, 31.5);
      g.lineTo(w, 31.5);
      g.moveTo(0, 63.5);
      g.lineTo(w, 63.5);
      g.moveTo(31.5, 0);
      g.lineTo(31.5, h);
      g.moveTo(63.5, 0);
      g.lineTo(63.5, h);
      g.stroke();

      g.fillStyle = 'rgba(241, 245, 249, 0.34)';
      for (const [rx, ry] of [
        [4, 4],
        [26, 4],
        [36, 4],
        [58, 4],
        [4, 36],
        [26, 36],
        [36, 36],
        [58, 36],
      ]) {
        g.fillRect(rx, ry, 2, 2);
      }

      if (isHigh) {
        g.strokeStyle = 'rgba(15, 23, 42, 0.36)';
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(8, 16);
        g.lineTo(24, 16);
        g.moveTo(40, 48);
        g.lineTo(56, 48);
        g.stroke();
      }
    });
  } else if (kind === 'struct_shingle_roof') {
    tile = makeOffscreenTile(64, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(255, 255, 255, 0.09)';
      g.fillRect(0, 0, w, 16);
      g.fillRect(0, 32, w, 16);
      g.fillStyle = 'rgba(15, 23, 42, 0.44)';
      for (let y = 0; y < h; y += 16) g.fillRect(0, y + 14.5, w, 1.5);
      if (isHigh) {
        g.fillStyle = 'rgba(15, 23, 42, 0.34)';
        for (let row = 0; row < 4; row++) {
          const off = (row % 2) * 10;
          for (let sx = off; sx < w; sx += 20) g.fillRect(sx, row * 16, 1.4, 16);
        }
      }
    });
  }

  if (tile) tileCanvasCache.set(key, tile);
  return tile;
}

function getPatternFromCache(
  ctx: CanvasRenderingContext2D,
  kind: CachedPatternKind,
  quality: GraphicsQualityMode,
  builder: () => HTMLCanvasElement | null
): CanvasPattern | null {
  if (quality === 'bajo') return null;
  let perCtx = contextPatternCache.get(ctx);
  if (!perCtx) {
    perCtx = { medio: {}, alto: {} };
    contextPatternCache.set(ctx, perCtx);
  }
  const perQual = quality === 'alto' ? perCtx.alto : perCtx.medio;
  const hit = perQual[kind];
  if (hit !== undefined) {
    return hit;
  }
  const tile = builder();
  const pat = tile ? ctx.createPattern(tile, 'repeat') : null;
  perQual[kind] = pat;
  return pat;
}

function resolveTileByKind(
  kind: CachedPatternKind,
  quality: GraphicsQualityMode
): HTMLCanvasElement | null {
  switch (kind) {
    case 'terrain_grass':
    case 'terrain_sand':
    case 'struct_wood':
    case 'struct_stone':
    case 'struct_tech':
    case 'struct_shingle_roof':
      return getOrBuildWorldTile(kind, quality);
    case 'sea_normal':
    case 'sea_storm':
    case 'sea_dangerous':
      return getOrBuildSeaTile(kind, quality);
    default:
      return getOrBuildShipTile(kind, quality);
  }
}

export function getShipTexturePattern(
  ctx: CanvasRenderingContext2D,
  kind: ShipTextureKind,
  quality: GraphicsQualityMode = 'medio'
): CanvasPattern | null {
  return getPatternFromCache(ctx, kind, quality, () => getOrBuildShipTile(kind, quality));
}

export function getSeaSurfacePattern(
  ctx: CanvasRenderingContext2D,
  kind: SeaTextureKind,
  quality: GraphicsQualityMode = 'medio'
): CanvasPattern | null {
  return getPatternFromCache(ctx, kind, quality, () => getOrBuildSeaTile(kind, quality));
}

export function getWorldTexturePattern(
  ctx: CanvasRenderingContext2D,
  kind: WorldTextureKind,
  quality: GraphicsQualityMode = 'medio'
): CanvasPattern | null {
  return getPatternFromCache(ctx, kind, quality, () => getOrBuildWorldTile(kind, quality));
}

/**
 * Short reusable helper to fill the current Canvas2D path with a cached pattern.
 * Swaps globalAlpha directly without ctx.save()/ctx.restore() and returns false in 'bajo'.
 */
export function applyCachedPattern(
  ctx: CanvasRenderingContext2D,
  kind: CachedPatternKind,
  quality: GraphicsQualityMode = 'medio',
  alpha = 1,
  path?: Path2D | null
): boolean {
  if (quality === 'bajo') return false;
  const pat = getPatternFromCache(ctx, kind, quality, () => resolveTileByKind(kind, quality));
  if (!pat) return false;
  if (alpha >= 0.99) {
    ctx.fillStyle = pat;
    if (path) ctx.fill(path);
    else ctx.fill();
    return true;
  }
  const prevAlpha = ctx.globalAlpha;
  ctx.globalAlpha = prevAlpha * Math.max(0, alpha);
  ctx.fillStyle = pat;
  if (path) ctx.fill(path);
  else ctx.fill();
  ctx.globalAlpha = prevAlpha;
  return true;
}

/**
 * Compact helper to draw a textured architectural box (wood/stone/tech) with optional shadow
 * and crisp border while avoiding extra save/restore overhead.
 */
export function fillTexturedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  baseColor: string,
  kind: WorldTextureKind,
  quality: GraphicsQualityMode = 'medio',
  radius = 0,
  strokeColor?: string,
  lineWidth = 2,
  withShadow = true
): void {
  if (withShadow && quality === 'alto') {
    ctx.fillStyle = 'rgba(2, 8, 16, 0.24)';
    ctx.fillRect(x + 2.5, y + 3.5, w, h);
  }

  ctx.beginPath();
  if (radius > 0) ctx.roundRect(x, y, w, h, radius);
  else ctx.rect(x, y, w, h);
  ctx.fillStyle = baseColor;
  ctx.fill();
  applyCachedPattern(ctx, kind, quality, 1);

  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/**
 * Draws the cached world-locked sea-surface pattern inside the world camera transform.
 * Single fillRect call per frame (skipped cleanly in 'bajo' or Turbo mode).
 */
export function drawWorldSeaTextureLayer(
  ctx: CanvasRenderingContext2D,
  camX: number,
  camY: number,
  viewW: number,
  viewH: number,
  weather: WeatherType,
  dangerousWater: boolean,
  quality: GraphicsQualityMode = 'medio'
): void {
  if (quality === 'bajo') return;
  // In 'medio', skip full-screen pattern rasterization when zoomed far out so integrated/mobile GPUs sustain 45-60 FPS
  if (quality === 'medio' && viewW * viewH > 2_050_000) return;
  const seaKind: SeaTextureKind = dangerousWater
    ? 'sea_dangerous'
    : weather === 'tormenta' || weather === 'oleaje'
      ? 'sea_storm'
      : 'sea_normal';
  const pat = getSeaSurfacePattern(ctx, seaKind, quality);
  if (!pat) return;
  ctx.fillStyle = pat;
  ctx.fillRect(camX - viewW * 0.56, camY - viewH * 0.56, viewW * 1.12, viewH * 1.12);
}

export type TorchLightKind = 'ally_amber' | 'pirate_ember' | 'marine_cold' | 'spectral_teal';

export interface TorchLightPalette {
  outer: string;
  core: string;
  rim: string;
  handle: string;
  auraRgb: string;
  bloomCore: string;
  bloomMid: string;
  bloomEdge: string;
  isLanternHousing: boolean;
}

export const TORCH_LIGHT_PALETTES: Record<TorchLightKind, TorchLightPalette> = {
  ally_amber: {
    outer: '#f97316',
    core: '#fde68a',
    rim: '#d97706',
    handle: '#78350f',
    auraRgb: '249, 115, 22',
    bloomCore: 'rgba(253, 230, 138, 0.46)',
    bloomMid: 'rgba(249, 115, 22, 0.25)',
    bloomEdge: 'rgba(217, 119, 6, 0)',
    isLanternHousing: false,
  },
  pirate_ember: {
    outer: '#dc2626',
    core: '#fb923c',
    rim: '#991b1b',
    handle: '#451a03',
    auraRgb: '220, 38, 38',
    bloomCore: 'rgba(251, 146, 60, 0.42)',
    bloomMid: 'rgba(220, 38, 38, 0.26)',
    bloomEdge: 'rgba(153, 27, 27, 0)',
    isLanternHousing: false,
  },
  marine_cold: {
    outer: '#38bdf8',
    core: '#bae6fd',
    rim: '#1e3a8a',
    handle: '#334155',
    auraRgb: '56, 189, 248',
    bloomCore: 'rgba(186, 230, 253, 0.44)',
    bloomMid: 'rgba(56, 189, 248, 0.22)',
    bloomEdge: 'rgba(14, 116, 144, 0)',
    isLanternHousing: true,
  },
  spectral_teal: {
    outer: '#0d9488',
    core: '#2dd4bf',
    rim: '#115e59',
    handle: '#1e293b',
    auraRgb: '45, 212, 191',
    bloomCore: 'rgba(45, 212, 191, 0.34)',
    bloomMid: 'rgba(13, 148, 136, 0.18)',
    bloomEdge: 'rgba(15, 118, 110, 0)',
    isLanternHousing: true,
  },
};

const torchBloomSpriteCache = new Map<TorchLightKind, HTMLCanvasElement>();

export function getCachedTorchBloomSprite(kind: TorchLightKind): HTMLCanvasElement | null {
  const hit = torchBloomSpriteCache.get(kind);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const pal = TORCH_LIGHT_PALETTES[kind];
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, pal.bloomCore);
  grad.addColorStop(0.32, pal.bloomMid);
  grad.addColorStop(0.7, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, pal.bloomEdge);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  torchBloomSpriteCache.set(kind, c);
  return c;
}

/**
 * Draws a mounted brazier torch or naval/spectral deck lantern without per-frame gradient allocations.
 */
export function drawVesselLanternSconce(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  time: number,
  quality: GraphicsQualityMode,
  kind: TorchLightKind = 'ally_amber',
  phase = 0,
  lowFx = false
): void {
  const pal = TORCH_LIGHT_PALETTES[kind];
  const isLow = quality === 'bajo' || lowFx;
  const flicker = isLow ? 1 : pal.isLanternHousing ? 0.94 + Math.sin(time * 6 + phase) * 0.06 : 0.85 + Math.sin(time * 11 + phase) * 0.15;

  if (!isLow) {
    ctx.fillStyle = `rgba(${pal.auraRgb}, ${(kind === 'spectral_teal' ? 0.18 : 0.23) * flicker})`;
    ctx.beginPath();
    ctx.arc(tx, ty, 11 * flicker, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = pal.handle;
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(tx, ty, 3.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = pal.outer;
  ctx.beginPath();
  ctx.arc(tx + 0.3, ty - 0.3, 2.5 * flicker, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.core;
  ctx.beginPath();
  ctx.arc(tx + 0.5, ty - 0.5, 1.4 * flicker, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draws a held torch or faction lantern in the character's off-hand.
 */
export function drawHandTorchOrLantern(
  ctx: CanvasRenderingContext2D,
  handX: number,
  handY: number,
  time: number,
  quality: GraphicsQualityMode,
  kind: TorchLightKind = 'ally_amber',
  swimming = false,
  phase = 0,
  lowFx = false
): void {
  const pal = TORCH_LIGHT_PALETTES[kind];
  const isLow = quality === 'bajo' || lowFx;
  const flicker = isLow ? 1 : pal.isLanternHousing ? 0.95 + Math.sin(time * 7 + phase) * 0.05 : 0.86 + Math.sin(time * 13 + phase) * 0.14;

  ctx.strokeStyle = pal.handle;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(handX - 2, handY);
  ctx.lineTo(handX + 9.5, handY);
  ctx.stroke();

  ctx.fillStyle = swimming && kind === 'ally_amber' ? '#38bdf8' : pal.rim;
  ctx.fillRect(handX + 8, handY - 2, 2.4, 4);

  if (!isLow) {
    ctx.fillStyle = `rgba(${pal.auraRgb}, ${(kind === 'spectral_teal' ? 0.2 : 0.26) * flicker})`;
    ctx.beginPath();
    ctx.arc(handX + 12, handY, 8 * flicker, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = pal.outer;
  ctx.beginPath();
  ctx.arc(handX + 12, handY, 3.3 * flicker, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.core;
  ctx.beginPath();
  ctx.arc(handX + 12.6, handY, 1.7 * flicker, 0, Math.PI * 2);
  ctx.fill();
}

export interface ArticulatedAvatarOptions {
  x: number;
  y: number;
  angle: number;
  time: number;
  scale?: number;
  gaitPhase?: number;
  moving?: boolean;
  swimming?: boolean;
  attacking?: boolean;
  quality?: GraphicsQualityMode;
  coatColor: string;
  lapelColor?: string;
  strokeColor?: string;
  beltColor?: string;
  epauletColor?: string;
  capeColor?: string;
  skinColor?: string;
  hairColor?: string;
  hatStyle?: 'tricorn' | 'bandana' | 'marine_cap' | 'hood' | 'straw' | 'helmet' | 'none';
  hatColor?: string;
  hatTrimColor?: string;
  plumeColor?: string;
  weapon?: 'sword' | 'spear' | 'rifle' | 'pistol' | 'dagger' | 'staff' | 'none';
  weaponColor?: string;
  torchKind?: TorchLightKind;
  showTorch?: boolean;
  hitFlash?: boolean;
  phaseOffset?: number;
  skipShadow?: boolean;
  lowFx?: boolean;
}

/**
 * Shared top-down articulated captain/pirate avatar matching the main player character's
 * anatomy (boots/flippers, sleeves, hands, left-hand torch/lantern, right-hand weapon,
 * naval coat/lapels/belt/epaulets, head & headwear) while staying lightweight in 'bajo'.
 */
export function drawArticulatedTopDownAvatar(
  ctx: CanvasRenderingContext2D,
  opts: ArticulatedAvatarOptions
): void {
  const {
    x,
    y,
    angle,
    time,
    scale = 0.75,
    gaitPhase = 0,
    moving = false,
    swimming = false,
    attacking = false,
    quality = 'medio',
    coatColor,
    lapelColor,
    strokeColor = '#e2e8f0',
    beltColor = '#fbbf24',
    epauletColor,
    capeColor,
    skinColor = '#fde68a',
    hairColor = '#0f172a',
    hatStyle = 'bandana',
    hatColor = '#dc2626',
    hatTrimColor = '#fbbf24',
    plumeColor,
    weapon = 'sword',
    weaponColor = '#e2e8f0',
    torchKind = 'ally_amber',
    showTorch = true,
    hitFlash = false,
    phaseOffset = 0,
    skipShadow = false,
    lowFx = false,
  } = opts;

  const isLow = quality === 'bajo' || lowFx;
  const hideShadow = isLow || skipShadow;
  const stride = moving ? Math.sin(gaitPhase) : isLow ? 0 : Math.sin(time * 2.4 + phaseOffset) * 0.14;
  const effCoat = hitFlash ? '#ffffff' : coatColor;
  const effLapel = hitFlash ? '#ffffff' : lapelColor || coatColor;
  const effSkin = hitFlash ? '#ffffff' : skinColor;

  ctx.save();
  ctx.translate(x, y);
  if (scale !== 1) ctx.scale(scale, scale);

  if (swimming) {
    if (!hideShadow) {
      const ripple = 16 + Math.sin(time * 7 + phaseOffset) * 2.5;
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.52)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, ripple, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (!hideShadow) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.ellipse(3, 4, 11, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.rotate(angle);

  // Boots or swim flippers
  if (swimming) {
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.ellipse(-10 + stride * 4, -5, 8, 3.4, stride * 0.2, 0, Math.PI * 2);
    ctx.ellipse(-10 - stride * 4, 5, 8, 3.4, -stride * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(-3 + stride * 7, -6, 5.8, 3.1, 0, 0, Math.PI * 2);
    ctx.ellipse(-3 - stride * 7, 6, 5.8, 3.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const thrust = attacking ? 10 : 0;
  const armSwing = swimming ? Math.sin(gaitPhase * 1.4 + phaseOffset) * 7 : stride * 5;
  const torchHandX = 4 - armSwing;
  const weaponHandX = 5 + armSwing * 0.6 + thrust * 0.5;

  // Articulated sleeves connecting shoulders to hands
  if (!isLow) {
    ctx.strokeStyle = effCoat;
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(torchHandX, -11);
    ctx.moveTo(0, 8);
    ctx.lineTo(weaponHandX, 10);
    ctx.stroke();
  }

  // Hands
  ctx.fillStyle = effSkin;
  ctx.beginPath();
  ctx.arc(torchHandX, -11, 3.3, 0, Math.PI * 2);
  ctx.arc(weaponHandX, 10, 3.3, 0, Math.PI * 2);
  ctx.fill();

  // Left-hand torch or faction lantern
  if (showTorch) {
    drawHandTorchOrLantern(ctx, torchHandX, -11, time, quality, torchKind, swimming, phaseOffset, isLow);
  }

  // Right-hand weapon
  if (weapon === 'spear') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-4 + thrust, 9);
    ctx.lineTo(26 + thrust, 9);
    ctx.stroke();
    ctx.fillStyle = weaponColor;
    ctx.beginPath();
    ctx.moveTo(32 + thrust, 9);
    ctx.lineTo(24 + thrust, 5);
    ctx.lineTo(24 + thrust, 13);
    ctx.closePath();
    ctx.fill();
  } else if (weapon === 'sword') {
    if (attacking && !isLow) {
      ctx.save();
      ctx.rotate(-0.55);
      ctx.fillStyle = weaponColor;
      ctx.fillRect(6 + thrust * 0.6, 7, 20, 3.8);
      ctx.restore();
    } else {
      ctx.fillStyle = weaponColor;
      ctx.fillRect(6 + thrust * 0.6, 7.2, 20, 3.6);
      ctx.fillStyle = beltColor;
      ctx.fillRect(5 + thrust * 0.6, 5.5, 2.5, 7);
    }
  } else if (weapon === 'rifle') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(4 + thrust * 0.4, 7, 19, 3.6);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(2 + thrust * 0.4, 7.2, 7, 3.2);
  } else if (weapon === 'pistol') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(6 + thrust * 0.4, 7, 13, 4);
    ctx.fillStyle = weaponColor;
    ctx.fillRect(17 + thrust * 0.4, 7, 3, 4);
  } else if (weapon === 'dagger') {
    ctx.fillStyle = weaponColor;
    ctx.fillRect(6 + thrust * 0.5, 7.8, 12, 2.6);
  } else if (weapon === 'staff') {
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-5 + thrust * 0.4, 9);
    ctx.lineTo(24 + thrust * 0.4, 9);
    ctx.stroke();
    ctx.fillStyle = weaponColor;
    ctx.beginPath();
    ctx.arc(25 + thrust * 0.4, 9, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional Justice / Captain Cape Collar behind torso
  if (capeColor && !swimming) {
    ctx.fillStyle = hitFlash ? '#ffffff' : capeColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2, -11.5);
    ctx.lineTo(-14, -8.5);
    ctx.lineTo(-12, 8.5);
    ctx.lineTo(-2, 11.5);
    ctx.closePath();
    ctx.fill();
    if (!isLow) ctx.stroke();
  }

  // Shaded Naval Jacket & Shoulders + Lapels + Belt
  if (!isLow && Math.abs(stride) > 0.05) {
    ctx.save();
    ctx.rotate(stride * 0.14);
  }

  ctx.fillStyle = effCoat;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 8.8, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (!isLow) {
    ctx.fillStyle = effLapel;
    ctx.fillRect(-3, -10, 6, 20);
    ctx.fillStyle = beltColor;
    ctx.fillRect(-4, -3, 2.5, 6);
  }

  if (epauletColor) {
    ctx.fillStyle = hitFlash ? '#ffffff' : epauletColor;
    ctx.fillRect(-3.5, -13, 7, 3.4);
    ctx.fillRect(-3.5, 9.6, 7, 3.4);
  }

  if (!isLow && Math.abs(stride) > 0.05) {
    ctx.restore();
  }

  // Head + Hair/Visor + Headwear
  ctx.fillStyle = effSkin;
  ctx.beginPath();
  ctx.arc(2, 0, 6.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = hitFlash ? '#ffffff' : hairColor;
  ctx.fillRect(4.5, -3.5, 3.4, 7);

  if (!swimming && !hitFlash) {
    if (hatStyle === 'tricorn') {
      ctx.fillStyle = hatColor;
      ctx.strokeStyle = hatTrimColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(8.5, 0);
      ctx.lineTo(-7.5, -9.5);
      ctx.lineTo(-5.2, 0);
      ctx.lineTo(-7.5, 9.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (plumeColor) {
        ctx.fillStyle = plumeColor;
        ctx.fillRect(-9.5, -3.5, 5.5, 3);
      }
    } else if (hatStyle === 'marine_cap') {
      ctx.fillStyle = hatColor;
      ctx.strokeStyle = hatTrimColor;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0.5, 0, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Visor brim forward + crest
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(5.2, -4.5, 3.6, 9);
      ctx.fillStyle = hatTrimColor;
      ctx.fillRect(0.5, -2.2, 3, 4.4);
    } else if (hatStyle === 'straw') {
      ctx.fillStyle = hatColor;
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0.5, 0, 9.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hatTrimColor;
      ctx.beginPath();
      ctx.arc(0.5, 0, 5.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (hatStyle === 'hood') {
      ctx.fillStyle = hatColor;
      ctx.strokeStyle = hatTrimColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, 7.2, Math.PI * 0.35, Math.PI * 1.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (hatStyle === 'helmet') {
      ctx.fillStyle = hatColor;
      ctx.strokeStyle = hatTrimColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(1, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hatTrimColor;
      ctx.fillRect(2, -4.5, 4, 9);
    } else if (hatStyle === 'bandana') {
      ctx.fillStyle = hatColor;
      ctx.beginPath();
      ctx.arc(0, 0, 6.6, Math.PI * 0.52, Math.PI * 1.48);
      ctx.fill();
      ctx.fillStyle = hatTrimColor;
      ctx.fillRect(-5, -4, 3.8, 8);
      if (!isLow) {
        const wag = Math.sin(time * 7 + phaseOffset) * 1.6;
        ctx.strokeStyle = hatColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-6, -1.5);
        ctx.lineTo(-10, -3 + wag);
        ctx.moveTo(-6, 1.5);
        ctx.lineTo(-10, 3 + wag);
        ctx.stroke();
      }
    }
  } else if (swimming && !hitFlash) {
    ctx.strokeStyle = hatTrimColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(4, -7);
    ctx.lineTo(-4, -10);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Lightweight styled hull + deck + curved sail helper shared by world bot ships & remote players,
 * drawn directly in vector space with optional cached 64x64 tile patterns.
 */
export function drawStyledWorldVessel(
  ctx: CanvasRenderingContext2D,
  opts: {
    w: number;
    h: number;
    hullColor: string;
    deckColor: string;
    strokeColor: string;
    sailColor: string;
    sailTexture?: ShipTextureKind;
    quality?: GraphicsQualityMode;
    isWarshipTier?: boolean;
    hasDoubleMast?: boolean;
    lanternKind?: TorchLightKind;
    time?: number;
    showLanterns?: boolean;
  }
): void {
  const {
    w,
    h,
    hullColor,
    deckColor,
    strokeColor,
    sailColor,
    sailTexture = 'sail_cream',
    quality = 'medio',
    isWarshipTier = false,
    hasDoubleMast = false,
    lanternKind,
    time = 0,
    showLanterns = true,
  } = opts;

  if (quality !== 'bajo') {
    ctx.fillStyle = 'rgba(2, 10, 18, 0.36)';
    ctx.beginPath();
    ctx.moveTo(w + 10, 3.5);
    ctx.quadraticCurveTo(w * 0.28, h + 4.5, -w - 2, h * 0.86 + 3.5);
    ctx.lineTo(-w - 2, -h * 0.86 + 3.5);
    ctx.quadraticCurveTo(w * 0.28, -h + 1, w + 10, 3.5);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = hullColor;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w + 8, 0);
  ctx.quadraticCurveTo(w * 0.35, h + 1.5, -w, h * 0.86);
  ctx.lineTo(-w - 2, 0);
  ctx.lineTo(-w, -h * 0.86);
  ctx.quadraticCurveTo(w * 0.35, -h - 1.5, w + 8, 0);
  ctx.closePath();
  ctx.fill();
  applyCachedPattern(ctx, isWarshipTier ? 'steel_stealth_deck' : 'wood_hull_dark', quality, 0.68);
  ctx.stroke();

  ctx.fillStyle = deckColor;
  ctx.beginPath();
  ctx.moveTo(w + 1, 0);
  ctx.quadraticCurveTo(w * 0.28, h * 0.72, -w + 4, h * 0.62);
  ctx.lineTo(-w + 4, -h * 0.62);
  ctx.quadraticCurveTo(w * 0.28, -h * 0.72, w + 1, 0);
  ctx.closePath();
  ctx.fill();
  applyCachedPattern(ctx, isWarshipTier ? 'steel_stealth_deck' : 'wood_deck_warm', quality, 1);

  ctx.fillStyle = isWarshipTier ? '#1e293b' : '#451a03';
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-w + 3, -h * 0.42, Math.max(7, w * 0.3), h * 0.84, 2.5);
  ctx.fill();
  ctx.stroke();

  const masts = hasDoubleMast ? [-w * 0.14, w * 0.32] : [w * 0.08];
  for (const mx of masts) {
    const span = mx > w * 0.2 ? h * 0.56 : h * 0.74;
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(mx, -span - 2);
    ctx.lineTo(mx, span + 2);
    ctx.stroke();

    ctx.fillStyle = sailColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(mx + 2.5, -span);
    ctx.quadraticCurveTo(mx + 10.5, 0, mx + 2.5, span);
    ctx.lineTo(mx - 2, span);
    ctx.quadraticCurveTo(mx + 5, 0, mx - 2, -span);
    ctx.closePath();
    ctx.fill();
    applyCachedPattern(ctx, sailTexture, quality, 1);
    ctx.stroke();
  }

  if (showLanterns && lanternKind) {
    drawVesselLanternSconce(ctx, w * 0.64, -h * 0.42, time, quality, lanternKind, 0.4);
    drawVesselLanternSconce(ctx, -w * 0.72, h * 0.44, time, quality, lanternKind, 2.1);
  }
}

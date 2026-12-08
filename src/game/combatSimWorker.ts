// Dedicated Web Worker for off-main-thread spatial enemy tactics, crowd separation, and bot target hints.
// Pure math, zero DOM dependencies, 100% free local computation.

export interface WorkerEnemyInput {
  id: number;
  x: number;
  y: number;
  radius: number;
  factionCode: number; // 0=neutral, 1=pirate, 2=marina_gov, 3=revolutionary, 4=cross_guild, 5=bounty_hunter, 6=monster
  provoked: boolean;
  isLeviathan: boolean;
  isGroupAllyEligible: boolean;
  hasHome: boolean;
  homeX: number;
  homeY: number;
  territoryRadius: number;
}

export interface WorkerSafeZoneInput {
  x: number;
  y: number;
  radius: number;
}

export interface WorkerBotInput {
  id: string;
  x: number;
  y: number;
  maxRange: number;
  isRevolutionary: boolean;
  isFriendly: boolean;
  isMerchant: boolean;
}

export interface WorkerTacticsRequest {
  type: 'compute_tactics';
  seq: number;
  enemies: WorkerEnemyInput[];
  safeZones: WorkerSafeZoneInput[];
  bots: WorkerBotInput[];
  maxRangeMarina: number;
  maxRangeDefault: number;
}

export interface WorkerTacticsResponse {
  type: 'tactics_result';
  seq: number;
  rivalTargets: Record<number, number>;
  nearbyAllies: Record<number, number>;
  sepDeltas: Record<number, [number, number]>;
  botTargets: Record<string, number>;
  computeMs: number;
}

function areFactionCodesHostile(a: number, b: number): boolean {
  if (a === 0 || b === 0) return false;
  if (a === 3 && (b === 2 || b === 1 || b === 4)) return true;
  if (b === 3 && (a === 2 || a === 1 || a === 4)) return true;
  if (a === 3 || b === 3) return false;
  if (a === 1 && (b === 2 || b === 5)) return true;
  if (b === 1 && (a === 2 || a === 5)) return true;
  if (a === 4 && b === 2) return true;
  if (b === 4 && a === 2) return true;
  if (a === 6 && b !== 6) return true;
  if (b === 6 && a !== 6) return true;
  return false;
}

const CELL_SIZE = 280;

function cellKey(cx: number, cy: number): number {
  return ((cx + 4096) << 14) ^ (cy + 4096);
}

self.onmessage = (ev: MessageEvent<WorkerTacticsRequest>) => {
  const msg = ev.data;
  if (!msg || msg.type !== 'compute_tactics') return;

  const t0 = performance.now();
  const { enemies, safeZones, bots, maxRangeMarina, maxRangeDefault } = msg;
  const n = enemies.length;

  const grid = new Map<number, number[]>();
  const inSafe = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const e = enemies[i];
    const cx = Math.floor(e.x / CELL_SIZE);
    const cy = Math.floor(e.y / CELL_SIZE);
    const key = cellKey(cx, cy);
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(i);

    for (let s = 0; s < safeZones.length; s++) {
      const sz = safeZones[s];
      const dx = e.x - sz.x;
      const dy = e.y - sz.y;
      const r = sz.radius + 14;
      if (dx * dx + dy * dy <= r * r) {
        inSafe[i] = 1;
        break;
      }
    }
  }

  const rivalTargets: Record<number, number> = {};
  const nearbyAllies: Record<number, number> = {};
  const sepDeltas: Record<number, [number, number]> = {};

  for (let i = 0; i < n; i++) {
    const e = enemies[i];
    const cx = Math.floor(e.x / CELL_SIZE);
    const cy = Math.floor(e.y / CELL_SIZE);
    const scanCells = e.factionCode === 2 ? 2 : 2; // 2*280=560 >= maxRangeMarina(540)
    const maxR = e.factionCode === 2 ? maxRangeMarina : maxRangeDefault;
    let bestDistSq = maxR * maxR;
    let bestTargetId = -1;
    let allies = 0;
    let sepX = 0;
    let sepY = 0;

    const canHuntRivals =
      inSafe[i] === 0 && e.factionCode !== 0 && !(e.isLeviathan && !e.provoked);

    for (let ox = -scanCells; ox <= scanCells; ox++) {
      for (let oy = -scanCells; oy <= scanCells; oy++) {
        const bucket = grid.get(cellKey(cx + ox, cy + oy));
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          const j = bucket[bi];
          if (j === i) continue;
          const other = enemies[j];
          const dx = other.x - e.x;
          const dy = other.y - e.y;
          const d2 = dx * dx + dy * dy;

          // Crowd separation (within immediate 1-cell neighborhood)
          if (Math.abs(ox) <= 1 && Math.abs(oy) <= 1) {
            const minD = e.radius + other.radius + 6;
            if (d2 < minD * minD && d2 > 0.000001) {
              const d = Math.sqrt(d2);
              const push = ((minD - d) * 0.5) / d;
              sepX -= dx * push;
              sepY -= dy * push;
            }
            if (e.isGroupAllyEligible && other.isGroupAllyEligible && allies < 3 && d2 < 67600) {
              allies += 1;
            }
          }

          // Hostile rival target matching
          if (
            canHuntRivals &&
            d2 < bestDistSq &&
            inSafe[j] === 0 &&
            !(other.isLeviathan && !other.provoked) &&
            areFactionCodesHostile(e.factionCode, other.factionCode)
          ) {
            if (e.hasHome) {
              const tdx = other.x - e.homeX;
              const tdy = other.y - e.homeY;
              if (tdx * tdx + tdy * tdy > e.territoryRadius * e.territoryRadius) {
                continue;
              }
            }
            bestDistSq = d2;
            bestTargetId = other.id;
          }
        }
      }
    }

    if (bestTargetId >= 0) rivalTargets[e.id] = bestTargetId;
    if (allies > 0) nearbyAllies[e.id] = allies;
    if (sepX !== 0 || sepY !== 0) sepDeltas[e.id] = [sepX, sepY];
  }

  const botTargets: Record<string, number> = {};
  for (let b = 0; b < bots.length; b++) {
    const bot = bots[b];
    const cx = Math.floor(bot.x / CELL_SIZE);
    const cy = Math.floor(bot.y / CELL_SIZE);
    const cellRadius = Math.max(1, Math.min(3, Math.ceil(bot.maxRange / CELL_SIZE)));
    let bestBotDistSq = bot.maxRange * bot.maxRange;
    let bestBotTarget = -1;

    for (let ox = -cellRadius; ox <= cellRadius; ox++) {
      for (let oy = -cellRadius; oy <= cellRadius; oy++) {
        const bucket = grid.get(cellKey(cx + ox, cy + oy));
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          const other = enemies[bucket[bi]];
          if (other.isLeviathan) continue;
          if ((bot.isRevolutionary || bot.isFriendly) && other.factionCode === 3) continue;
          if (bot.isMerchant && other.factionCode === 2) continue;
          const dx = other.x - bot.x;
          const dy = other.y - bot.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestBotDistSq) {
            bestBotDistSq = d2;
            bestBotTarget = other.id;
          }
        }
      }
    }
    if (bestBotTarget >= 0) {
      botTargets[bot.id] = bestBotTarget;
    }
  }

  const res: WorkerTacticsResponse = {
    type: 'tactics_result',
    seq: msg.seq,
    rivalTargets,
    nearbyAllies,
    sepDeltas,
    botTargets,
    computeMs: performance.now() - t0,
  };
  self.postMessage(res);
};

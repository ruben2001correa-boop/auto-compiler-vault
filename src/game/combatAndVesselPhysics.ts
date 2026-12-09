import { getRaftHalfSize } from './constants';
import type { RemotePlayerState } from './multiplayer';
import { safeSubsystemRun } from './runtimeCache';
import type {
  EnemyEntity,
  ExplosionFx,
  FloatingDrop,
  IslandEntity,
  PersistentState,
  RaftEntity,
  ResourceKey,
  SlashFx,
} from './types';
import { pointInIsland } from './worldGen';

export interface VesselContactResult {
  collided: boolean;
  bumpedRemoteIds: string[];
  bumpedEnemyBoatIds: number[];
}

/**
 * Clean rigid-circle separation across player vessel, remote room players' vessels,
 * and floating/parked enemy boats so hulls slide past cleanly without stacking or sticking.
 */
export function separateIntersectingVessels(
  raft: RaftEntity,
  raftDamagedSunk: boolean,
  remotePlayers: RemotePlayerState[],
  enemies: EnemyEntity[]
): VesselContactResult {
  const result: VesselContactResult = {
    collided: false,
    bumpedRemoteIds: [],
    bumpedEnemyBoatIds: [],
  };

  if (raftDamagedSunk) return result;

  const myHalf = getRaftHalfSize(raft.level);
  const myRadius = myHalf * 0.92;

  safeSubsystemRun(undefined, () => {
    for (let i = 0; i < remotePlayers.length; i++) {
      const rp = remotePlayers[i];
      if (!Number.isFinite(rp.raftX) || !Number.isFinite(rp.raftY)) continue;
      const otherRadius = getRaftHalfSize(rp.raftLevel || 1) * 0.92;
      const minDist = myRadius + otherRadius + 6;
      const dx = raft.x - rp.raftX;
      const dy = raft.y - rp.raftY;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        const safeDist = Math.max(0.01, dist);
        const nx = dist > 0.01 ? dx / safeDist : Math.cos(i * 1.3 + 0.4);
        const ny = dist > 0.01 ? dy / safeDist : Math.sin(i * 1.3 + 0.4);
        const push = (minDist - dist) * 0.58 + 0.5;
        raft.x += nx * push;
        raft.y += ny * push;
        // Project velocity outward so hulls slide cleanly instead of sticking
        const vn = raft.vx * nx + raft.vy * ny;
        if (vn < 0) {
          raft.vx -= vn * nx * 1.15;
          raft.vy -= vn * ny * 1.15;
        }
        result.collided = true;
        result.bumpedRemoteIds.push(rp.id);
      }
    }

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.hp <= 0) continue;

      if (e.parkedBoat) {
        const pb = e.parkedBoat;
        const boatRad = e.isBoss ? 28 : 20;
        const minDist = myRadius + boatRad + 4;
        const dx = pb.x - raft.x;
        const dy = pb.y - raft.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          const safeDist = Math.max(0.01, dist);
          const nx = dist > 0.01 ? dx / safeDist : 1;
          const ny = dist > 0.01 ? dy / safeDist : 0;
          const overlap = minDist - dist;
          pb.x += nx * overlap * 0.72;
          pb.y += ny * overlap * 0.72;
          raft.x -= nx * overlap * 0.28;
          raft.y -= ny * overlap * 0.28;
          result.collided = true;
          result.bumpedEnemyBoatIds.push(e.id);
        }
      } else if (e.isBandit && !e.onLand && !e.boardedRaft) {
        const enemyHullRad = e.radius + 10;
        const minDist = myRadius + enemyHullRad + 4;
        const dx = e.x - raft.x;
        const dy = e.y - raft.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          const safeDist = Math.max(0.01, dist);
          const nx = dist > 0.01 ? dx / safeDist : 1;
          const ny = dist > 0.01 ? dy / safeDist : 0;
          const overlap = minDist - dist;
          e.x += nx * overlap * 0.78;
          e.y += ny * overlap * 0.78;
          raft.x -= nx * overlap * 0.22;
          raft.y -= ny * overlap * 0.22;
          result.collided = true;
          result.bumpedEnemyBoatIds.push(e.id);
        }
      }
    }
  });

  return result;
}

/**
 * Generates impactful combat FX bursts for PvP hits (ring shockwave, directional slash, shake).
 */
export function buildPvpHitBurst(
  x: number,
  y: number,
  angle: number,
  kind: 'melee' | 'projectile' | 'aoe' | 'haki'
): {
  slash: SlashFx;
  explosion: ExplosionFx;
  shake: number;
} {
  const isHeavy = kind === 'haki' || kind === 'aoe';
  const color =
    kind === 'haki'
      ? '#fde047'
      : kind === 'aoe'
        ? '#fb923c'
        : kind === 'projectile'
          ? '#38bdf8'
          : '#fb7185';
  return {
    slash: {
      x,
      y,
      angle,
      reach: isHeavy ? 96 : 62,
      life: 0.24,
      maxLife: 0.24,
      color,
    },
    explosion: {
      x,
      y,
      radius: isHeavy ? 68 : 38,
      life: isHeavy ? 0.34 : 0.22,
      maxLife: isHeavy ? 0.34 : 0.22,
      color: isHeavy ? 'rgba(251, 146, 60, 0.45)' : 'rgba(251, 113, 133, 0.42)',
    },
    shake: isHeavy ? 0.85 : 0.55,
  };
}

/**
 * Builds ONE single PvP death chest at the defeated player's coordinates.
 * Never drops legendaries/divines; grants moderate resources only and floats on a buoy if over ocean.
 */
export function createPvpChestDropPayload(
  id: number,
  ownerId: string,
  victimName: string,
  x: number,
  y: number,
  islands: IslandEntity[]
): FloatingDrop {
  const onLand = islands.some((isl) => pointInIsland(x, y, isl));
  const floatingOnWater = !onLand;
  const cleanFirst = victimName.split(' ')[0].slice(0, 14) || 'Rival';
  const syncId = `pvp_chest_${ownerId.slice(0, 8)}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;

  const chestLoot: Partial<Record<ResourceKey, number>> = {
    oro: 2 + Math.floor(Math.random() * 3), // 2..4 Oro
    mad: 2 + Math.floor(Math.random() * 3), // 2..4 Madera
    hie: 1 + Math.floor(Math.random() * 2), // 1..2 Hierro
    gui: 1,
  };

  return {
    id,
    syncId,
    ownerId,
    kind: 'pvp_chest',
    floatingOnWater,
    chestLoot,
    label: floatingOnWater ? `🧰 Cofre Flotante (${cleanFirst})` : `🧰 Cofre PvP (${cleanFirst})`,
    color: '#f59e0b',
    x,
    y,
    vx: 0,
    vy: 0,
    bob: Math.random() * 6,
    age: 0,
    maxAge: 95,
  };
}

export function applyPvpChestLoot(state: PersistentState, drop: FloatingDrop): string {
  const loot = drop.chestLoot || { oro: 3, mad: 2, hie: 1 };
  const parts: string[] = [];
  const labelMap: Partial<Record<ResourceKey, string>> = {
    oro: 'Oro',
    mad: 'Madera',
    hie: 'Hierro',
    gui: 'Guiso',
    cht: 'Chatarra',
    agu: 'Agua',
  };

  for (const rawKey of Object.keys(loot) as ResourceKey[]) {
    // Safety guarantee: never award legendary/divine fragments or weapons from PvP death chests
    if (
      rawKey === 'frag_legendario' ||
      rawKey === 'frag_divino' ||
      rawKey === 'cel_frag' ||
      rawKey === 'nuc_frag'
    ) {
      continue;
    }
    const qty = Math.max(0, Math.min(8, Math.round(loot[rawKey] || 0)));
    if (qty <= 0) continue;
    state.resources[rawKey] = (state.resources[rawKey] || 0) + qty;
    parts.push(`+${qty} ${labelMap[rawKey] || rawKey.toUpperCase()}`);
  }

  return parts.length > 0 ? parts.join(' · ') : '+2 Oro';
}

import { extractBotIdFromStructureId, isBotStructureFriendly } from './clanDiplomacy';
import { getMarineWantedLevel } from './socialAndKingdoms';
import { getPirateRankInfo } from './worldGen';
import type {
  CompoundWallSegment,
  IslandEntity,
  IslandStructure,
  PersistentState,
  ProjectileEntity,
} from './types';

export function isBotFortStructureKind(kind: IslandStructure['kind']): boolean {
  return (
    kind === 'shelter' ||
    kind === 'barracks' ||
    kind === 'hq' ||
    kind === 'settlement' ||
    kind === 'nuclear_bunker'
  );
}

export function findSafeStructureExit(
  st: IslandStructure,
  island?: IslandEntity
): { x: number; y: number } {
  let exitX = st.x;
  let exitY = st.y + (st.kind === 'hq' || st.kind === 'settlement' ? 46 : 40);
  if (island) {
    const dx = exitX - island.x;
    const dy = exitY - island.y;
    const dist = Math.hypot(dx, dy);
    const maxR = Math.max(24, island.radius * 0.78);
    if (dist > maxR && dist > 0.01) {
      exitX = island.x + (dx / dist) * maxR;
      exitY = island.y + (dy / dist) * maxR;
    }
  }
  return { x: Math.round(exitX), y: Math.round(exitY) };
}

export function resolveSolidStructureCollision(
  entityX: number,
  entityY: number,
  entityRadius: number,
  structures: IslandStructure[],
  ageTier: number,
  ignoreIdPrefix?: string
): { x: number; y: number; collided: boolean; hitStructure?: IslandStructure } {
  let x = entityX;
  let y = entityY;
  let collided = false;
  let hitStructure: IslandStructure | undefined;

  for (const st of structures) {
    if ((st.hp ?? 100) <= 0) continue;
    if (ignoreIdPrefix && st.id.startsWith(ignoreIdPrefix)) continue;
    let hw = 0;
    let hh = 0;
    let hasSouthDoor = false;

    if (st.kind === 'shelter') {
      hw = 32;
      hh = 24;
      hasSouthDoor = true;
    } else if (st.kind === 'hq') {
      hw = 38;
      hh = 28;
      hasSouthDoor = true;
    } else if (st.kind === 'nuclear_bunker') {
      hw = 44;
      hh = 32;
      hasSouthDoor = true;
    } else if (st.kind === 'settlement') {
      const lv = Math.max(1, st.level || 1);
      hw = lv >= 3 ? 42 : lv === 2 ? 32 : 24;
      hh = lv >= 3 ? 32 : lv === 2 ? 24 : 20;
      hasSouthDoor = true;
    } else if (st.kind === 'wall') {
      hw = 28;
      hh = 14;
    } else if (st.kind === 'house') {
      hw = 22;
      hh = 18;
    } else if (st.kind === 'barracks') {
      hw = 30;
      hh = 24;
    } else if (st.kind === 'blacksmith') {
      hw = 26;
      hh = 20;
    } else if (st.kind === 'watchtower') {
      hw = 18;
      hh = 18;
    } else if (st.kind === 'market') {
      hw = 28;
      hh = 22;
    } else if (st.kind === 'patrol_dock') {
      hw = 28;
      hh = 20;
    } else if (st.kind === 'nuclear_lab' || st.kind === 'nuclear_reactor') {
      hw = 32;
      hh = 24;
    } else if (st.kind === 'distillery') {
      hw = 20;
      hh = 18;
    } else if (st.kind === 'forge_gate') {
      hw = 38;
      hh = 24;
      hasSouthDoor = true;
    } else {
      continue;
    }

    if (ageTier >= 3 && st.kind === 'settlement' && (st.level || 1) >= 2) {
      hw += 2;
    }

    const inDoorCorridor =
      hasSouthDoor &&
      Math.abs(x - st.x) <= 15 &&
      y >= st.y - 6 &&
      y <= st.y + hh + entityRadius + 18;
    if (inDoorCorridor) continue;

    const minX = st.x - hw - entityRadius;
    const maxX = st.x + hw + entityRadius;
    const minY = st.y - hh - entityRadius;
    const maxY = st.y + hh + entityRadius;

    if (x > minX && x < maxX && y > minY && y < maxY) {
      const penLeft = x - minX;
      const penRight = maxX - x;
      const penTop = y - minY;
      const penBottom = maxY - y;
      const minPen = Math.min(penLeft, penRight, penTop, penBottom);
      if (minPen === penLeft) x = minX;
      else if (minPen === penRight) x = maxX;
      else if (minPen === penTop) y = minY;
      else y = maxY;
      collided = true;
      hitStructure = st;
    }
  }

  return { x, y, collided, hitStructure };
}

export function buildIslandCompoundWalls(isl: IslandEntity): CompoundWallSegment[] {
  const walls: CompoundWallSegment[] = [];
  for (const node of isl.nodes) {
    if (node.kind !== 'village' && node.kind !== 'pirate_camp' && node.kind !== 'marine_hq') continue;
    const isPirate = node.kind === 'pirate_camp';
    const isMarinaHq = node.kind === 'marine_hq';
    const boxR = isPirate ? 64 : isMarinaHq ? 56 : 58;
    const hp = isPirate
      ? 380 + getPirateRankInfo(node.pirateRank || isl.pirateRank || 'F').hp * 0.45
      : isMarinaHq
        ? 480
        : 320;
    const segLen = boxR * 2 - 12;

    walls.push(
      {
        id: `cw_${node.id}_n`,
        nodeId: node.id,
        islandId: isl.id,
        kind: node.kind,
        x: node.x,
        y: node.y - boxR,
        width: segLen,
        height: 14,
        angle: 0,
        isGate: false,
        hp: Math.round(hp),
        maxHp: Math.round(hp),
        destroyed: false,
      },
      {
        id: `cw_${node.id}_w`,
        nodeId: node.id,
        islandId: isl.id,
        kind: node.kind,
        x: node.x - boxR,
        y: node.y,
        width: segLen,
        height: 14,
        angle: Math.PI / 2,
        isGate: false,
        hp: Math.round(hp),
        maxHp: Math.round(hp),
        destroyed: false,
      },
      {
        id: `cw_${node.id}_e`,
        nodeId: node.id,
        islandId: isl.id,
        kind: node.kind,
        x: node.x + boxR,
        y: node.y,
        width: segLen,
        height: 14,
        angle: Math.PI / 2,
        isGate: false,
        hp: Math.round(hp),
        maxHp: Math.round(hp),
        destroyed: false,
      },
      {
        id: `cw_${node.id}_s`,
        nodeId: node.id,
        islandId: isl.id,
        kind: node.kind,
        x: node.x,
        y: node.y + boxR,
        width: segLen * 0.72,
        height: 16,
        angle: 0,
        isGate: true,
        hp: Math.round(hp * 0.8),
        maxHp: Math.round(hp * 0.8),
        destroyed: false,
      }
    );
  }
  return walls;
}

export function isCompoundGatePassable(
  wall: CompoundWallSegment,
  islands: IslandEntity[],
  state: PersistentState
): boolean {
  if (wall.destroyed) return true;
  if (!wall.isGate) return false;
  if (wall.kind === 'marine_hq') {
    const marinaK = state.kingdoms.find((kg) => kg.id === 'marina');
    return (
      !marinaK?.atWar &&
      (marinaK?.relation ?? 0) >= 15 &&
      getMarineWantedLevel(state).stars === 0
    );
  }
  if (wall.kind !== 'village') return false;
  const isl = islands.find((i) => i.id === wall.islandId);
  const k = isl?.kingdomId ? state.kingdoms.find((kg) => kg.id === isl.kingdomId) : undefined;
  return (
    isl?.villagerPersonality !== 'hostile' &&
    !k?.atWar &&
    (k?.relation ?? 0) > -25
  );
}

export function resolveCompoundWallCollision(
  entityX: number,
  entityY: number,
  entityRadius: number,
  walls: CompoundWallSegment[],
  islands: IslandEntity[],
  state: PersistentState
): { x: number; y: number; collided: boolean; hitWall?: CompoundWallSegment } {
  let x = entityX;
  let y = entityY;
  let collided = false;
  let hitWall: CompoundWallSegment | undefined;

  for (const wall of walls) {
    if (isCompoundGatePassable(wall, islands, state)) continue;
    const isVert = Math.abs(Math.sin(wall.angle)) > 0.7;
    const hw = (isVert ? wall.height : wall.width) * 0.5;
    const hh = (isVert ? wall.width : wall.height) * 0.5;
    const minX = wall.x - hw - entityRadius;
    const maxX = wall.x + hw + entityRadius;
    const minY = wall.y - hh - entityRadius;
    const maxY = wall.y + hh + entityRadius;

    if (x > minX && x < maxX && y > minY && y < maxY) {
      const penLeft = x - minX;
      const penRight = maxX - x;
      const penTop = y - minY;
      const penBottom = maxY - y;
      const minPen = Math.min(penLeft, penRight, penTop, penBottom);
      if (minPen === penLeft) x = minX;
      else if (minPen === penRight) x = maxX;
      else if (minPen === penTop) y = minY;
      else y = maxY;
      collided = true;
      hitWall = wall;
    }
  }

  return { x, y, collided, hitWall };
}

export interface HostileStructureDefenseResult {
  projectiles: ProjectileEntity[];
  pops: Array<{ x: number; y: number; text: string; color: string }>;
}

/**
 * Simulates periodic defensive fire from hostile `botst_*` structures
 * (turrets, watchtowers, and garrisoned or upgraded forts/barracks) with
 * strict AABB proximity culling and cooldowns for low-end CPU performance.
 */
export function stepHostileStructureDefenses(
  dt: number,
  state: PersistentState,
  playerX: number,
  playerY: number,
  raftX: number,
  raftY: number,
  raftRadius: number,
  activeGarrisonedBotIds: Set<string>,
  nextProjId: () => number
): HostileStructureDefenseResult {
  const projectiles: ProjectileEntity[] = [];
  const pops: Array<{ x: number; y: number; text: string; color: string }> = [];
  const list = state.islandStructures || [];
  if (list.length === 0) return { projectiles, pops };

  const MAX_CULL_DIST = 500;
  for (let i = 0; i < list.length; i++) {
    const st = list[i];
    if (!st.id.startsWith('botst_')) continue;
    if (st.hp !== undefined && st.hp <= 0) continue;

    // Fast AABB pre-filter before any friendly/distance math
    const nearPlayerBox =
      Math.abs(st.x - playerX) <= MAX_CULL_DIST && Math.abs(st.y - playerY) <= MAX_CULL_DIST;
    const nearRaftBox =
      Math.abs(st.x - raftX) <= MAX_CULL_DIST && Math.abs(st.y - raftY) <= MAX_CULL_DIST;
    if (!nearPlayerBox && !nearRaftBox) continue;

    if (isBotStructureFriendly(st, state)) continue;

    const ownerId = extractBotIdFromStructureId(st.id);
    const hasGarrison = Boolean(ownerId && activeGarrisonedBotIds.has(ownerId));
    const lvBonus = Math.max(0, Math.min(2, (st.level || 1) - 1));

    let range = 0;
    let cd = 0;
    let dmg = 0;
    let speed = 285;
    let color = '#fb7185';
    let popLabel = '🎯 Torreta Rival';

    if (st.kind === 'turret') {
      range = 390;
      cd = 1.75;
      dmg = 10 + lvBonus * 3;
      speed = 300;
      color = '#fb7185';
      popLabel = '🎯 Torreta Rival';
    } else if (st.kind === 'watchtower') {
      range = 430;
      cd = 2.05;
      dmg = 8 + lvBonus * 2;
      speed = 310;
      color = '#f97316';
      popLabel = '🏹 Atalaya Rival';
    } else if (
      (st.kind === 'shelter' || st.kind === 'barracks' || st.kind === 'hq') &&
      (hasGarrison || (st.level || 1) >= 2)
    ) {
      range = 300;
      cd = 2.35;
      dmg = 9 + lvBonus * 2;
      speed = 265;
      color = '#fbbf24';
      popLabel = '🛡️ Fuego de Fortín';
    } else {
      continue;
    }

    st.timer = (st.timer || 0) + dt;
    if (st.timer < cd) continue;

    const distPlayer = Math.hypot(playerX - st.x, playerY - st.y);
    const distRaft = Math.hypot(raftX - st.x, raftY - st.y);
    const playerInRange = distPlayer <= range;
    const raftInRange = distRaft <= range + raftRadius * 0.4;
    if (!playerInRange && !raftInRange) continue;

    st.timer = 0;
    const aimX = playerInRange ? playerX : raftX;
    const aimY = playerInRange ? playerY : raftY;
    const ang = Math.atan2(aimY - st.y, aimX - st.x);

    projectiles.push({
      id: nextProjId(),
      fromPlayer: false,
      faction: 'pirate',
      kind: 'enemy_shot',
      x: st.x + Math.cos(ang) * 14,
      y: st.y + Math.sin(ang) * 14,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      dmg,
      life: 1.55,
      color,
    });
    pops.push({
      x: st.x,
      y: st.y - 24,
      text: popLabel,
      color,
    });
  }

  return { projectiles, pops };
}

export function applyDailyStructureIncome(s: PersistentState): void {
  const warehouses = s.islandStructures.filter(
    (x) => x.kind === 'warehouse' && isBotStructureFriendly(x, s)
  ).length;
  if (warehouses > 0) s.resources.oro += warehouses;

  for (const st of s.islandStructures) {
    if (st.kind !== 'settlement' || !isBotStructureFriendly(st, s)) continue;
    if (st.level >= 3) {
      s.resources.oro += 6;
      s.resources.hie += 3;
      s.resources.tit += 1;
    } else if (st.level === 2) {
      s.resources.oro += 3;
      s.resources.mad += 2;
      s.resources.veg += 2;
    } else {
      s.resources.veg += 2;
      s.resources.oro += 1;
    }
  }
}

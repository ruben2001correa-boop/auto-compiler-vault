import { STORY_MISSION_MAP } from './storyMissions';
import type {
  PersistentState,
  Rarity,
  ResourceBag,
  ShipModuleSlot,
  StoryMissionId,
  WorldNpcEntity,
  WorldNpcRole,
} from './types';
import { WEAPON_MAP, getWeaponUnlockStatus, isNpcForgedRarity } from './weapons';

export interface GateCheckResult {
  allowed: boolean;
  reason?: string;
  requiredMissionId?: StoryMissionId;
  requiredMissionTitle?: string;
  requiresNpcLabel?: string;
}

export interface SpecialistAccessContext {
  hasArmero: boolean;
  hasForjador: boolean;
  hasCarpinteroCrew: boolean;
  hasForgeGateNearby: boolean;
  hasShipyardAccess: boolean;
  nearbyNpcLabel: string | null;
}

const HAKI_AWAKEN_MIN_LEVEL = 6;
const HAKI_AWAKEN_MIN_FAME = 850;
const HAKI_AWAKEN_MIN_XP = 300;
const CONQUEROR_MIN_LEVEL = 9;
const CONQUEROR_MIN_FAME = 1200;

export function hasCompletedStoryMission(
  state: PersistentState,
  missionId: StoryMissionId
): boolean {
  return state.storyMissions.some(
    (m) => m.id === missionId && m.status === 'completed'
  );
}

export function getMissionTitle(missionId: StoryMissionId): string {
  return STORY_MISSION_MAP[missionId]?.title || missionId;
}

export function getSpecialistAccessContext(
  state: PersistentState,
  worldNpcs: WorldNpcEntity[] = [],
  playerX = 0,
  playerY = 0,
  maxDist = 165
): SpecialistAccessContext {
  let hasArmero = false;
  let hasForjador = false;
  let nearbyNpcLabel: string | null = null;

  for (let i = 0; i < worldNpcs.length; i++) {
    const npc = worldNpcs[i];
    if (npc.role !== 'armero' && npc.role !== 'forjador') continue;
    if (Math.hypot(npc.x - playerX, npc.y - playerY) <= maxDist) {
      if (npc.role === 'armero') hasArmero = true;
      if (npc.role === 'forjador') hasForjador = true;
      if (!nearbyNpcLabel) nearbyNpcLabel = `${npc.name} (${npc.role})`;
    }
  }

  const hasForgeGateNearby = (state.islandStructures || []).some(
    (st) =>
      st.kind === 'forge_gate' &&
      Math.hypot(st.x - playerX, st.y - playerY) <= maxDist + 40
  );
  if (hasForgeGateNearby) {
    hasForjador = true;
    if (!nearbyNpcLabel) nearbyNpcLabel = 'Portón Forja del Alba';
  }

  const hasCarpinteroCrew = (state.survivors || []).some(
    (sv) => sv.id === 'kiko' && sv.unlocked
  );

  const hasShipyardAccess = hasCarpinteroCrew || hasArmero || hasForjador;

  return {
    hasArmero,
    hasForjador,
    hasCarpinteroCrew,
    hasForgeGateNearby,
    hasShipyardAccess,
    nearbyNpcLabel,
  };
}

export const STARTER_UNGATED_WEAPON_ID = 'lanza_madera';

export function getRequiredStoryForWeapon(
  weaponId: string,
  rarity: Rarity
): StoryMissionId | null {
  if (
    weaponId === STARTER_UNGATED_WEAPON_ID ||
    weaponId === 'hacha_tala' ||
    weaponId === 'pico_basico'
  ) {
    return null;
  }
  if (rarity === 'comun') {
    if (weaponId === 'machete_oxidado') return 'boya_nombres';
    return 'm0_desembarco';
  }
  if (rarity === 'raro') {
    if (weaponId === 'pico_minero' || weaponId === 'botiquin_marino' || weaponId === 'guanteletes_hierro') {
      return 'm0_desembarco';
    }
    return 'm1_agua_guiso';
  }
  if (rarity === 'epico') return 'm2_piratas';
  if (rarity === 'legendario') return 'm4_imperio';
  if (weaponId === 'misil_nuclear' || weaponId === 'cetro_estelar') {
    return 'm7_alianza_revolucionaria';
  }
  return 'm6_ruinas_marina';
}

export function getWeaponGateStatus(
  state: PersistentState,
  weaponId: string,
  activeNpcRole?: WorldNpcRole | null,
  worldNpcs: WorldNpcEntity[] = [],
  playerX = 0,
  playerY = 0
): GateCheckResult {
  const def = WEAPON_MAP[weaponId];
  if (!def) return { allowed: false, reason: 'Arma desconocida.' };

  const tierStatus = getWeaponUnlockStatus(weaponId, state.ownedWeapons);
  if (!tierStatus.unlocked) {
    return {
      allowed: false,
      reason: `Forja primero ${tierStatus.prereqName || 'el nivel anterior'}.`,
    };
  }

  if (def.isMagic && !state.magicUnlocked) {
    return {
      allowed: false,
      requiredMissionId: 'm2_piratas',
      requiredMissionTitle: getMissionTitle('m2_piratas'),
      reason: 'Despierta la magia en el Capítulo II de la historia.',
    };
  }

  const reqMission = getRequiredStoryForWeapon(weaponId, def.rarity);
  if (reqMission && !hasCompletedStoryMission(state, reqMission)) {
    const title = getMissionTitle(reqMission);
    return {
      allowed: false,
      requiredMissionId: reqMission,
      requiredMissionTitle: title,
      reason: `Requiere completar "${title}" en Historia del Mundo.`,
    };
  }

  if (isNpcForgedRarity(def.rarity)) {
    const ctx = getSpecialistAccessContext(state, worldNpcs, playerX, playerY);
    const hasForjador = activeNpcRole === 'forjador' || ctx.hasForjador;
    const hasArmero = activeNpcRole === 'armero' || ctx.hasArmero;

    if (def.craftedByNpc === 'forjador') {
      if (!hasForjador) {
        return {
          allowed: false,
          requiresNpcLabel: 'Forjador Maestro / Portón Forja',
          reason: 'Requiere acudir a un Forjador Maestro (o Portón Forja del Alba).',
        };
      }
    } else if (!hasForjador && !hasArmero) {
      return {
        allowed: false,
        requiresNpcLabel: 'Armero o Forjador',
        reason: 'Requiere acudir a un Armero o Forjador en isla.',
      };
    }
  }

  return { allowed: true };
}

export type RaftUpgradePart =
  | 'level'
  | 'engineLevel'
  | 'turretLevel'
  | 'distillerLevel'
  | 'solarLevel'
  | 'missileLevel'
  | 'shieldLevel'
  | 'droneLevel';

export function getRaftPartGateStatus(
  state: PersistentState,
  part: RaftUpgradePart,
  worldNpcs: WorldNpcEntity[] = [],
  playerX = 0,
  playerY = 0
): GateCheckResult {
  const r = state.raft;
  const curLv = r[part] || 0;

  let reqMission: StoryMissionId | null = null;
  let requiresSpecialist = false;

  if (part === 'level') {
    if (curLv >= 6) {
      reqMission = curLv >= 8 ? 'm6_ruinas_marina' : 'm4_imperio';
      requiresSpecialist = true;
    } else if (curLv >= 3) {
      reqMission = 'm2_piratas';
      requiresSpecialist = true;
    } else if (curLv >= 1) {
      reqMission = 'boya_nombres';
      requiresSpecialist = true;
    }
  } else if (part === 'engineLevel') {
    if (curLv >= 5) {
      reqMission = 'm4_imperio';
      requiresSpecialist = true;
    } else if (curLv >= 2) {
      reqMission = 'm2_piratas';
      requiresSpecialist = true;
    } else {
      reqMission = 'm0_desembarco';
      requiresSpecialist = true;
    }
  } else if (part === 'turretLevel') {
    if (curLv >= 4) {
      reqMission = 'm4_imperio';
      requiresSpecialist = true;
    } else if (curLv >= 1) {
      reqMission = 'm2_piratas';
      requiresSpecialist = true;
    } else {
      reqMission = 'm1_agua_guiso';
      requiresSpecialist = true;
    }
  } else if (part === 'missileLevel' || part === 'droneLevel') {
    reqMission = curLv >= 2 ? 'm6_ruinas_marina' : 'm4_imperio';
    requiresSpecialist = true;
  } else if (part === 'shieldLevel') {
    reqMission = curLv >= 2 ? 'm4_imperio' : 'm2_piratas';
    requiresSpecialist = true;
  } else if (part === 'distillerLevel' || part === 'solarLevel') {
    reqMission = curLv >= 2 ? 'm2_piratas' : 'boya_nombres';
    requiresSpecialist = true;
  }

  if (reqMission && !hasCompletedStoryMission(state, reqMission)) {
    const title = getMissionTitle(reqMission);
    return {
      allowed: false,
      requiredMissionId: reqMission,
      requiredMissionTitle: title,
      reason: `Completa "${title}" en Historia para esta mejora naval.`,
    };
  }

  if (requiresSpecialist) {
    const ctx = getSpecialistAccessContext(state, worldNpcs, playerX, playerY);
    if (!ctx.hasShipyardAccess) {
      return {
        allowed: false,
        requiresNpcLabel: 'Kiko Carpintero o Armero/Forjador',
        reason: 'Recluta a Kiko (Carpintero) o acércate a un Armero / Forjador en isla.',
      };
    }
  }

  return { allowed: true };
}

export function getShipModuleGateStatus(
  state: PersistentState,
  _slot: ShipModuleSlot,
  nextRarity: Rarity | null,
  worldNpcs: WorldNpcEntity[] = [],
  playerX = 0,
  playerY = 0
): GateCheckResult {
  if (!nextRarity) return { allowed: false, reason: 'Módulo ya al máximo.' };

  let reqMission: StoryMissionId = 'm1_agua_guiso';
  let needForjadorOnly = false;
  if (nextRarity === 'epico') {
    reqMission = 'm2_piratas';
  } else if (nextRarity === 'legendario') {
    reqMission = 'm4_imperio';
    needForjadorOnly = true;
  } else if (nextRarity === 'divino') {
    reqMission = 'm6_ruinas_marina';
    needForjadorOnly = true;
  }

  if (!hasCompletedStoryMission(state, reqMission)) {
    const title = getMissionTitle(reqMission);
    return {
      allowed: false,
      requiredMissionId: reqMission,
      requiredMissionTitle: title,
      reason: `Requiere completar "${title}" en Historia.`,
    };
  }

  const ctx = getSpecialistAccessContext(state, worldNpcs, playerX, playerY);
  if (needForjadorOnly) {
    if (!ctx.hasForjador && !ctx.hasCarpinteroCrew) {
      return {
        allowed: false,
        requiresNpcLabel: 'Kiko Carpintero o Forjador Maestro',
        reason: 'Requiere tener a Kiko Carpintero o estar junto a un Forjador Maestro.',
      };
    }
  } else if (!ctx.hasShipyardAccess) {
    return {
      allowed: false,
      requiresNpcLabel: 'Kiko Carpintero, Armero o Forjador',
      reason: 'Requiere tener a Kiko Carpintero o estar junto a un Armero/Forjador.',
    };
  }

  return { allowed: true };
}

export function canAwakenHakiWithGates(state: PersistentState): GateCheckResult {
  const storyReady = hasCompletedStoryMission(state, 'm2_piratas');
  if (!storyReady) {
    const title = getMissionTitle('m2_piratas');
    return {
      allowed: false,
      requiredMissionId: 'm2_piratas',
      requiredMissionTitle: title,
      reason: `Completa "${title}" en Historia para despertar el Haki.`,
    };
  }
  const hasMentor = (state.survivors || []).some(
    (sv) => (sv.id === 'beto' || sv.id === 'vega') && sv.unlocked
  );
  if (!hasMentor) {
    return {
      allowed: false,
      reason: 'Requiere un mentor en tu banda (Vega o Zoru) para despertar el Haki.',
    };
  }
  const xp = state.haki?.xp || 0;
  if (
    state.level < HAKI_AWAKEN_MIN_LEVEL &&
    state.fame < HAKI_AWAKEN_MIN_FAME &&
    xp < HAKI_AWAKEN_MIN_XP
  ) {
    return {
      allowed: false,
      reason: `Requiere Nv.${HAKI_AWAKEN_MIN_LEVEL} o ${HAKI_AWAKEN_MIN_FAME} Fama.`,
    };
  }
  return { allowed: true };
}

export function getHakiBranchGateStatus(
  state: PersistentState,
  branch: 'observation' | 'armament' | 'conqueror',
  currentLv: number
): GateCheckResult {
  if (!state.haki?.unlocked) {
    return canAwakenHakiWithGates(state);
  }
  if (currentLv >= 5) return { allowed: false, reason: 'Rama al nivel máximo.' };

  let reqMission: StoryMissionId = 'm2_piratas';
  if (branch === 'observation') {
    if (currentLv >= 3) reqMission = 'm6_ruinas_marina';
    else if (currentLv >= 2) reqMission = 'm3_leviatan';
  } else if (branch === 'armament') {
    if (currentLv >= 3) reqMission = 'm6_ruinas_marina';
    else if (currentLv >= 2) reqMission = 'm4_imperio';
  } else {
    if (currentLv === 0) {
      if (state.level < CONQUEROR_MIN_LEVEL && state.fame < CONQUEROR_MIN_FAME) {
        return {
          allowed: false,
          reason: `Requiere Nv.${CONQUEROR_MIN_LEVEL} o ${CONQUEROR_MIN_FAME} Fama.`,
        };
      }
      reqMission = 'm4_imperio';
    } else if (currentLv >= 3) {
      reqMission = 'm7_alianza_revolucionaria';
    } else {
      reqMission = 'm6_ruinas_marina';
    }
  }

  if (!hasCompletedStoryMission(state, reqMission)) {
    const title = getMissionTitle(reqMission);
    return {
      allowed: false,
      requiredMissionId: reqMission,
      requiredMissionTitle: title,
      reason: `Completa "${title}" para entrenar Nv.${currentLv + 1}.`,
    };
  }
  return { allowed: true };
}

// =========================================================================
// ENDGAME ORO & RESOURCE SINKS (Fleet Upkeep & Clan Bastion)
// =========================================================================

export interface ClanSinkInfo {
  upkeepCost: Partial<ResourceBag>;
  upkeepPaidToday: boolean;
  bastionTier: number;
  maxBastionTier: number;
  nextBastionCost: Partial<ResourceBag> | null;
}

export function getClanSinkInfo(state: PersistentState): ClanSinkInfo {
  const lvl = Math.max(1, state.clan.level || 1);
  const botCount = state.clan.botMemberIds?.length || 0;
  const upkeepCost: Partial<ResourceBag> = {
    oro: 8 + lvl * 4 + botCount * 3,
    mad: 6 + lvl * 2,
    hie: 4 + lvl * 2,
  };
  const upkeepPaidToday = (state.clan.fleetUpkeepDay || 0) >= state.dayCount;
  const bastionTier = state.clan.bastionTier || 0;
  const maxBastionTier = 5;
  const nextBastionCost: Partial<ResourceBag> | null =
    bastionTier >= maxBastionTier
      ? null
      : {
          oro: 28 + bastionTier * 22,
          tit: 4 + bastionTier * 3,
          hie: 12 + bastionTier * 6,
          cri: bastionTier >= 2 ? bastionTier : 0,
        };

  return {
    upkeepCost,
    upkeepPaidToday,
    bastionTier,
    maxBastionTier,
    nextBastionCost,
  };
}

export function applyClanFleetUpkeep(state: PersistentState): {
  ok: boolean;
  message: string;
} {
  if (!state.clan.founded) {
    return { ok: false, message: 'Funda o únete a un clan primero.' };
  }
  const info = getClanFleetUpkeepInfoSafe(state);
  if (info.upkeepPaidToday) {
    return { ok: false, message: 'La flota del clan ya recibió logística hoy.' };
  }
  const r = state.resources;
  for (const [k, amt] of Object.entries(info.upkeepCost)) {
    if ((amt || 0) > 0 && ((r[k as keyof ResourceBag] as number) || 0) < (amt || 0)) {
      return { ok: false, message: 'Recursos insuficientes para logística de flota.' };
    }
  }
  for (const [k, amt] of Object.entries(info.upkeepCost)) {
    if ((amt || 0) > 0) {
      r[k as keyof ResourceBag] -= amt || 0;
    }
  }
  state.clan.fleetUpkeepDay = state.dayCount;
  state.fame += 140 + state.clan.level * 25;
  state.bounty += 8_500_000;
  state.raft.hp = Math.min(state.raft.maxHp, state.raft.hp + 160);
  return {
    ok: true,
    message: `⚓ Logística de flota pagada: +140+ Fama, +8.5M Recompensa y casco reforzado (+160 HP).`,
  };
}

function getClanFleetUpkeepInfoSafe(state: PersistentState): ClanSinkInfo {
  return getClanSinkInfo(state);
}

export function applyClanBastionUpgrade(state: PersistentState): {
  ok: boolean;
  message: string;
} {
  if (!state.clan.founded) {
    return { ok: false, message: 'Funda o únete a un clan primero.' };
  }
  const info = getClanSinkInfo(state);
  if (!info.nextBastionCost) {
    return { ok: false, message: 'El Bastión Imperial del Clan ya alcanzó el Tier máximo (5).' };
  }
  const r = state.resources;
  for (const [k, amt] of Object.entries(info.nextBastionCost)) {
    if ((amt || 0) > 0 && ((r[k as keyof ResourceBag] as number) || 0) < (amt || 0)) {
      return { ok: false, message: 'Faltan Oro o materiales estratégicos para fortificar el Bastión.' };
    }
  }
  for (const [k, amt] of Object.entries(info.nextBastionCost)) {
    if ((amt || 0) > 0) {
      r[k as keyof ResourceBag] -= amt || 0;
    }
  }
  const nextTier = info.bastionTier + 1;
  state.clan.bastionTier = nextTier;
  state.fame += 260;
  state.bounty += 18_000_000;
  return {
    ok: true,
    message: `🏰 ¡Bastión del Clan elevado a Tier ${nextTier}! (+260 Fama · +18M Recompensa)`,
  };
}

export function getShipHoldGateStatus(
  state: PersistentState,
  currentHoldLevel: number,
  worldNpcs: WorldNpcEntity[] = [],
  playerX = 0,
  playerY = 0
): GateCheckResult {
  const reqMission: StoryMissionId =
    currentHoldLevel >= 3 ? 'm2_piratas' : currentHoldLevel >= 2 ? 'm0_desembarco' : 'boya_nombres';
  if (!hasCompletedStoryMission(state, reqMission)) {
    const title = getMissionTitle(reqMission);
    return {
      allowed: false,
      requiredMissionId: reqMission,
      requiredMissionTitle: title,
      reason: `Completa "${title}" en Historia del Mundo para ampliar la Bodega.`,
    };
  }
  if (currentHoldLevel >= 2) {
    const ctx = getSpecialistAccessContext(state, worldNpcs, playerX, playerY);
    if (!ctx.hasShipyardAccess) {
      return {
        allowed: false,
        requiresNpcLabel: 'Kiko Carpintero, Armero o Forjador',
        reason: 'Acude a un Armero/Forjador o recluta a Kiko Carpintero para ampliar la Bodega.',
      };
    }
  }
  return { allowed: true };
}

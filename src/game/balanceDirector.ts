/**
 * Balance & Scarcity AI Director (`src/game/balanceDirector.ts`)
 *
 * Central pacing, power evaluation, diminishing-returns soft-cap, and drop-scarcity governor.
 * Tuning parameters:
 * - Offense soft-cap begins at 1.55x base multiplier and tapers toward a 2.45x hard ceiling
 *   so high-tier weapons, relics, destiny nodes, and Haki remain rewarding without trivializing bosses.
 * - Defense mitigation (relics + armor + Haki + situational perks) tapers after 18% and caps at 42%
 *   to keep mid/late-game enemy hits genuinely threatening.
 * - Free passive HP regen tapers above 0.22 HP/s and caps at 0.60 HP/s so healing relies on stew,
 *   rest, medical skills, and active survival management.
 * - Drop scarcity strictly halves common mob/chest drop chances, gates high-rarity fragments behind
 *   dangerous enemies/zones, and enforces ZERO `mad_adan` drops from regular tree chopping.
 */

import type { EnemyKind, PersistentState, Rarity } from './types';

export interface PlayerPowerEvaluation {
  powerScore: number;
  weaponScore: number;
  relicScore: number;
  shipScore: number;
  hakiScore: number;
  destinyScore: number;
  zoneDangerMult: number;
  threatRatingLabel: 'Inicial' | 'En Ascenso' | 'Veterano' | 'Élite' | 'Emperador';
}

export interface EnemyDirectorScaling {
  hpMult: number;
  dmgMult: number;
  speedMult: number;
  aggressionMult: number;
  fireRateMult: number;
  directorTierLabel: string;
}

export type DropSourceKind =
  | 'tree_chop'
  | 'common_mob'
  | 'animal'
  | 'elite'
  | 'boss'
  | 'leviathan'
  | 'chest'
  | 'abyssal_chest'
  | 'special_island'
  | 'mission';

const RARITY_WEIGHT: Record<Rarity, number> = {
  comun: 1,
  raro: 1.8,
  epico: 2.9,
  legendario: 4.3,
  divino: 6.2,
};

/**
 * Smooth hyperbolic diminishing returns:
 * Values <= softCapStart pass through 1:1. Excess above softCapStart approaches hardCeiling asymptotically.
 */
export function applyDiminishingReturns(
  rawValue: number,
  softCapStart: number,
  hardCeiling: number,
  slope = 0.55
): number {
  if (!Number.isFinite(rawValue)) return softCapStart;
  if (rawValue <= softCapStart) return rawValue;
  const headroom = Math.max(0.001, hardCeiling - softCapStart);
  const excess = rawValue - softCapStart;
  const tapered = headroom * (1 - Math.exp((-excess * slope) / headroom));
  return softCapStart + tapered;
}

/**
 * Caps total damage multiplier so endgame offense cannot delete bosses in 1-2 hits.
 */
export function computeSoftCappedOffenseMultiplier(rawMult: number): number {
  return Number(applyDiminishingReturns(Math.max(0.5, rawMult), 1.55, 2.45, 0.68).toFixed(3));
}

/**
 * Caps combined damage reduction from relics, Haki, titles, and passives (max 42%).
 */
export function computeSoftCappedDefenseReduction(rawReduction: number): number {
  if (rawReduction <= 0) return 0;
  return Number(applyDiminishingReturns(rawReduction, 0.18, 0.42, 0.82).toFixed(3));
}

/**
 * Restricts passive free HP/s regeneration so players must actively cook, drink, rest, or heal.
 */
export function computeSoftCappedRegen(rawRegenPerSec: number): number {
  if (rawRegenPerSec <= 0) return 0;
  return Number(applyDiminishingReturns(rawRegenPerSec, 0.22, 0.6, 0.78).toFixed(3));
}

/**
 * Computes a normalized Player Power Evaluation from progression, gear, ship, Haki, relics, and zone.
 */
export function evaluatePlayerPower(
  state: PersistentState,
  posX = 0,
  posY = 0
): PlayerPowerEvaluation {
  const ownedCount = state.ownedWeapons?.length || 1;
  const equippedId = state.hotbar?.[state.equippedSlot] || state.ownedWeapons?.[0] || 'palo';
  let bestWeaponTier = 1;
  if (
    equippedId.includes('celest') ||
    equippedId.includes('divin') ||
    equippedId.includes('nuclear') ||
    equippedId.includes('solaris') ||
    equippedId.includes('plasma')
  ) {
    bestWeaponTier = 5.4;
  } else if (
    equippedId.includes('legend') ||
    equippedId.includes('katana_abismo') ||
    equippedId.includes('rifle_francotirador') ||
    equippedId.includes('cañon') ||
    equippedId.includes('canon')
  ) {
    bestWeaponTier = 4.0;
  } else if (
    equippedId.includes('epic') ||
    equippedId.includes('escopeta') ||
    equippedId.includes('katana') ||
    equippedId.includes('machete')
  ) {
    bestWeaponTier = 2.6;
  } else if (ownedCount >= 5) {
    bestWeaponTier = 2.1;
  }

  const weaponScore = bestWeaponTier + Math.min(2.2, ownedCount * 0.14);
  const relicCount = state.equippedRelics?.length || 0;
  const relicScore = relicCount * 0.75 + (state.relicsOwned?.length || 0) * 0.08;

  const raft = state.raft;
  const shipModulesFilled = Object.values(state.shipModules || {}).reduce((acc, rar) => {
    if (!rar) return acc;
    return acc + RARITY_WEIGHT[rar] * 0.35;
  }, 0);
  const shipScore =
    (raft.level - 1) * 0.42 +
    (raft.turretLevel || 0) * 0.25 +
    (raft.missileLevel || 0) * 0.35 +
    (raft.shieldLevel || 0) * 0.3 +
    (raft.droneLevel || 0) * 0.35 +
    (state.warshipNuclearShield ? 1.4 : 0) +
    (state.ancientWeaponAwakened ? 1.6 : 0) +
    shipModulesFilled;

  const haki = state.haki;
  const hakiScore = haki?.unlocked
    ? 0.6 + (haki.observationLv + haki.armamentLv + haki.conquerorLv) * 0.32
    : 0;

  const destinyScore = (state.destinyUnlocked?.length || 0) * 0.28;
  const crewScore = (state.survivors || [])
    .filter((s) => s.unlocked)
    .reduce((acc, s) => acc + 0.3 + (s.level - 1) * 0.14, 0);

  const dist = Math.hypot(posX, posY);
  const zoneDangerMult = 1 + Math.min(2.6, dist / 2800);

  const powerScore = Number(
    (
      1 +
      (state.level - 1) * 0.24 +
      weaponScore * 0.65 +
      relicScore * 0.45 +
      shipScore * 0.42 +
      hakiScore * 0.5 +
      destinyScore * 0.45 +
      crewScore * 0.35
    ).toFixed(2)
  );

  let threatRatingLabel: PlayerPowerEvaluation['threatRatingLabel'] = 'Inicial';
  if (powerScore >= 13) threatRatingLabel = 'Emperador';
  else if (powerScore >= 9.5) threatRatingLabel = 'Élite';
  else if (powerScore >= 6.5) threatRatingLabel = 'Veterano';
  else if (powerScore >= 3.6) threatRatingLabel = 'En Ascenso';

  return {
    powerScore,
    weaponScore,
    relicScore,
    shipScore,
    hakiScore,
    destinyScore,
    zoneDangerMult,
    threatRatingLabel,
  };
}

/**
 * Computes responsive difficulty scaling for newly spawned enemies so combat stays tense at all stages.
 */
export function getBalanceDirectorEnemyScaling(
  state: PersistentState,
  opts: {
    kind: EnemyKind;
    x: number;
    y: number;
    rankMult?: number;
    difficultyHpMult: number;
    difficultyDmgMult: number;
    difficultySpeedMult: number;
  }
): EnemyDirectorScaling {
  const evalPower = evaluatePlayerPower(state, opts.x, opts.y);
  const rankMult = opts.rankMult ?? 1;

  const isBossOrElite =
    opts.kind === 'bandit_boss' ||
    opts.kind === 'kraken' ||
    opts.kind === 'hacker_corsair' ||
    opts.kind === 'marine_admiral' ||
    opts.kind === 'marine_fleet_admiral' ||
    opts.kind === 'gov_agent' ||
    opts.kind === 'cross_guild_enforcer' ||
    opts.kind === 'bounty_hunter' ||
    opts.kind.startsWith('abysmal_') ||
    opts.kind.startsWith('leviathan');

  // Time & distance baseline pressure
  const timePressure = 1 + Math.min(2.5, Math.max(0, state.elapsedSeconds - 100) / 170);
  const distPressure = evalPower.zoneDangerMult;
  const powerCounterScale =
    1 + Math.max(0, evalPower.powerScore - 2.4) * (isBossOrElite ? 0.165 : 0.115);

  const combinedScale =
    Math.max(timePressure, distPressure) * 0.62 + powerCounterScale * 0.56;
  const clampedScale = Math.max(0.95, combinedScale * rankMult);

  const hpMult = clampedScale * opts.difficultyHpMult * (isBossOrElite ? 1.18 : 1.0);
  const dmgMult =
    (0.88 + (clampedScale - 1) * 0.72) *
    opts.difficultyDmgMult *
    (isBossOrElite ? 1.12 : 1.0);
  const speedMult =
    Math.min(1.45, 1 + Math.max(0, evalPower.powerScore - 3) * 0.025) *
    opts.difficultySpeedMult;
  const aggressionMult = Math.min(1.55, 1 + Math.max(0, evalPower.powerScore - 2) * 0.045);
  const fireRateMult = Math.min(1.5, 1 + Math.max(0, evalPower.powerScore - 2.5) * 0.04);

  return {
    hpMult: Number(hpMult.toFixed(3)),
    dmgMult: Number(dmgMult.toFixed(3)),
    speedMult: Number(speedMult.toFixed(3)),
    aggressionMult: Number(aggressionMult.toFixed(3)),
    fireRateMult: Number(fireRateMult.toFixed(3)),
    directorTierLabel: evalPower.threatRatingLabel,
  };
}

/**
 * Centralized scarcity governor for drops, fragments, relics, and Adam Tree (`mad_adan`).
 * - Completely prohibits `mad_adan` from normal tree chopping (`tree_chop` returns chance 0).
 * - Slashes excessive loot inflation on common enemies and chests while keeping bosses/special islands rewarding.
 */
export function resolveDropBudget(
  state: PersistentState,
  opts: {
    source: DropSourceKind;
    itemKey: string;
    rarity?: Rarity;
    baseChance: number;
    baseQty?: number;
    distanceMult?: number;
  }
): { chance: number; quantity: number } {
  const { source, itemKey, baseChance, baseQty = 1, distanceMult = 1 } = opts;

  // Hard rule: normal tree chopping NEVER drops Árbol de Adán (`mad_adan`).
  if (itemKey === 'mad_adan' && source === 'tree_chop') {
    return { chance: 0, quantity: 0 };
  }

  // `mad_adan` exclusivity: only epic/special missions, major bosses / Leviathans, or mythical/special islands
  if (itemKey === 'mad_adan') {
    if (
      source !== 'boss' &&
      source !== 'leviathan' &&
      source !== 'special_island' &&
      source !== 'mission'
    ) {
      return { chance: 0, quantity: 0 };
    }
  }

  let sourceScarcityMult = 1;
  switch (source) {
    case 'common_mob':
    case 'animal':
      sourceScarcityMult = 0.42;
      break;
    case 'chest':
      sourceScarcityMult = 0.48;
      break;
    case 'abyssal_chest':
      sourceScarcityMult = 0.65;
      break;
    case 'elite':
      sourceScarcityMult = 0.72;
      break;
    case 'boss':
      sourceScarcityMult = 0.85;
      break;
    case 'leviathan':
      sourceScarcityMult = 0.92;
      break;
    case 'special_island':
    case 'mission':
      sourceScarcityMult = 1.0;
      break;
    default:
      sourceScarcityMult = 0.4;
  }

  // Slight dampening once player already stockpiles abundant wealth
  const invTotal =
    (state.resources?.frag_epico || 0) +
    (state.resources?.frag_legendario || 0) +
    (state.resources?.frag_divino || 0);
  const hoardDampener = invTotal > 12 ? 0.78 : 1;

  const zoneBonus = Math.min(1.35, 0.88 + distanceMult * 0.14);
  const chance = Math.max(
    0,
    Math.min(0.95, baseChance * sourceScarcityMult * zoneBonus * hoardDampener)
  );

  // Scarcity enforces single-unit drops on rare fragments/Adam wood except Elder Sea Kings / missions
  const isScarceItem =
    itemKey === 'mad_adan' ||
    itemKey.startsWith('frag_') ||
    itemKey === 'nuc_frag' ||
    itemKey === 'cel_frag' ||
    itemKey === 'relic';
  const quantity = isScarceItem
    ? source === 'leviathan' || source === 'mission'
      ? Math.max(1, Math.min(2, baseQty))
      : 1
    : Math.max(1, Math.round(baseQty * (source === 'common_mob' ? 0.75 : 1)));

  return { chance, quantity };
}

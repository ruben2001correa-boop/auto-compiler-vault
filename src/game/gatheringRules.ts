import type { IslandNode, PersistentState, WeaponDef } from './types';
import { WEAPON_MAP } from './weapons';

export type ResourceNodeKind = IslandNode['kind'];
export type RequiredToolKind = 'axe' | 'pickaxe' | 'any';

export interface GatheringHitEvaluation {
  allowed: boolean;
  requiredTool: RequiredToolKind;
  toolBonus: number;
  dmgMultiplier: number;
  failureToast?: string;
  failurePop?: string;
}

export interface FoundGatheringTool {
  weaponId: string;
  weaponName: string;
  hotbarIndex: number; // -1 if owned in arsenal but not in hotbar
}

export function getRequiredToolKind(nodeKind: ResourceNodeKind | string): RequiredToolKind {
  if (nodeKind === 'tree') return 'axe';
  if (
    nodeKind === 'rock' ||
    nodeKind === 'coal' ||
    nodeKind === 'iron' ||
    nodeKind === 'gold_vein' ||
    nodeKind === 'titanium' ||
    nodeKind === 'crystal' ||
    nodeKind === 'tech_wreck'
  ) {
    return 'pickaxe';
  }
  return 'any';
}

export function isProperToolForNode(
  nodeKind: ResourceNodeKind | string,
  weapon: Pick<WeaponDef, 'harvestBonus' | 'mineBonus'> | undefined | null
): boolean {
  const req = getRequiredToolKind(nodeKind);
  if (req === 'any') return true;
  if (!weapon) return false;
  if (req === 'axe') return (weapon.harvestBonus || 0) > 0;
  return (weapon.mineBonus || 0) > 0;
}

export function evaluateGatheringHit(
  nodeKind: ResourceNodeKind | string,
  weapon: Pick<WeaponDef, 'harvestBonus' | 'mineBonus'> | undefined | null
): GatheringHitEvaluation {
  const requiredTool = getRequiredToolKind(nodeKind);
  if (requiredTool === 'any') {
    return {
      allowed: true,
      requiredTool,
      toolBonus: 0,
      dmgMultiplier: 1,
    };
  }

  if (requiredTool === 'axe') {
    const bonus = weapon?.harvestBonus || 0;
    if (bonus <= 0) {
      return {
        allowed: false,
        requiredTool,
        toolBonus: 0,
        dmgMultiplier: 0,
        failurePop: '🪓 Requiere Hacha',
        failureToast: '🪓 Equipa un Hacha de Tala para cortar árboles y obtener madera.',
      };
    }
    return {
      allowed: true,
      requiredTool,
      toolBonus: bonus * 10,
      dmgMultiplier: 1,
    };
  }

  const mineBonus = weapon?.mineBonus || 0;
  if (mineBonus <= 0) {
    return {
      allowed: false,
      requiredTool,
      toolBonus: 0,
      dmgMultiplier: 0,
      failurePop: '⛏️ Requiere Pico',
      failureToast: '⛏️ Equipa un Pico para minar rocas, metales, cristales o pecios.',
    };
  }
  return {
    allowed: true,
    requiredTool,
    toolBonus: mineBonus * 10,
    dmgMultiplier: 1,
  };
}

export function findBestGatheringTool(
  state: Pick<PersistentState, 'hotbar' | 'ownedWeapons'>,
  requiredTool: RequiredToolKind
): FoundGatheringTool | null {
  if (requiredTool === 'any') return null;
  const scoreOf = (w: WeaponDef | undefined): number => {
    if (!w) return 0;
    return requiredTool === 'axe' ? w.harvestBonus || 0 : w.mineBonus || 0;
  };

  let bestHotbarIdx = -1;
  let bestHotbarScore = 0;
  let bestHotbarWeapon: WeaponDef | null = null;
  for (let i = 0; i < state.hotbar.length; i++) {
    const wId = state.hotbar[i];
    if (!wId) continue;
    const w = WEAPON_MAP[wId];
    const sc = scoreOf(w);
    if (sc > bestHotbarScore && w) {
      bestHotbarScore = sc;
      bestHotbarIdx = i;
      bestHotbarWeapon = w;
    }
  }
  if (bestHotbarWeapon && bestHotbarIdx >= 0) {
    return {
      weaponId: bestHotbarWeapon.id,
      weaponName: bestHotbarWeapon.name,
      hotbarIndex: bestHotbarIdx,
    };
  }

  let bestOwnedScore = 0;
  let bestOwnedWeapon: WeaponDef | null = null;
  for (const wId of state.ownedWeapons) {
    const w = WEAPON_MAP[wId];
    const sc = scoreOf(w);
    if (sc > bestOwnedScore && w) {
      bestOwnedScore = sc;
      bestOwnedWeapon = w;
    }
  }
  if (bestOwnedWeapon) {
    return {
      weaponId: bestOwnedWeapon.id,
      weaponName: bestOwnedWeapon.name,
      hotbarIndex: -1,
    };
  }

  return null;
}

export function equipBestGatheringToolIfNeeded(
  state: PersistentState,
  nodeKind: ResourceNodeKind | string
): { ready: boolean; swapped: boolean; toolName?: string; craftHint?: string } {
  const req = getRequiredToolKind(nodeKind);
  if (req === 'any') return { ready: true, swapped: false };

  const currentId = state.hotbar[state.equippedSlot];
  const currentWeapon = currentId ? WEAPON_MAP[currentId] : undefined;
  if (isProperToolForNode(nodeKind, currentWeapon)) {
    return { ready: true, swapped: false, toolName: currentWeapon?.name };
  }

  const found = findBestGatheringTool(state, req);
  if (!found) {
    return {
      ready: false,
      swapped: false,
      craftHint:
        req === 'axe'
          ? '🪓 Necesitas fabricar un Hacha de Leñador en Arsenal (5 Mad · 4 Cht).'
          : '⛏️ Necesitas fabricar un Pico Rústico en Arsenal (4 Mad · 3 Cht).',
    };
  }

  if (found.hotbarIndex >= 0) {
    state.equippedSlot = found.hotbarIndex;
    return { ready: true, swapped: true, toolName: found.weaponName };
  }

  // Owned in arsenal but not yet placed on hotbar: place in an empty slot or last slot cleanly
  const emptyIdx = state.hotbar.findIndex((x) => !x);
  const targetSlot = emptyIdx >= 0 ? emptyIdx : Math.min(4, state.hotbar.length - 1);
  if (targetSlot >= 0) {
    state.hotbar[targetSlot] = found.weaponId;
    state.equippedSlot = targetSlot;
    return { ready: true, swapped: true, toolName: found.weaponName };
  }

  return { ready: false, swapped: false };
}

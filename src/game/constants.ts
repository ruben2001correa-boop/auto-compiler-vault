import {
  computeSoftCappedDefenseReduction,
  computeSoftCappedOffenseMultiplier,
  computeSoftCappedRegen,
} from './balanceDirector';
import { DESTINY_MAP, DESTINY_MODIFIERS, SURVIVORS_CATALOG } from './destinyTree';
import { createInitialVitals } from './needsAndPsychology';
import { createInitialNpcMoods } from './npcConversations';
import { RELIC_MAP } from './relics';
import { buildOfflinePressEdition } from './pressEngine';
import {
  INITIAL_ACQUAINTANCES,
  INITIAL_PIRATE_BOUNTIES,
  KINGDOMS_CATALOG,
  RIVAL_CLANS_CATALOG,
  TITLE_MAP,
} from './socialAndKingdoms';
import { createInitialStoryMissions } from './storyMissions';
import {
  clearBackupSnapshots,
  finiteInt,
  finiteNum,
  isPlainRecord,
  readSaveWithBackupFallback,
  stripUnsafeObjectKeys,
  writeRollingBackup,
} from './saveBackup';
import type {
  DeathCauseRecord,
  DifficultyLevel,
  GameSettings,
  HakiState,
  PersistentState,
  PlayerEntity,
  PlayerProfile,
  Rarity,
  ResourceBag,
  ResourceKey,
  ShipModuleSlot,
  ShipModulesState,
  SurvivorId,
  WarshipPassiveDef,
  WeaponDef,
  WorldEventLogItem,
} from './types';

export const SAVE_KEY = 'marea_mutante_v6_save';
export const PROFILE_KEY = 'marea_mutante_profile_v1';
export const DONOR_PERK_KEY = 'marea_mutante_donor_v1';
export const MAX_FREE_DEATHS = 5;
export const DAY_CYCLE_SECONDS = 300;
export const MIN_CHUNK_RENDER_RADIUS = 1;
export const MAX_CHUNK_RENDER_RADIUS = 4;
export const DEFAULT_CHUNK_RENDER_RADIUS = 2;

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  hudScale: 1,
  joystickScale: 1,
  joystickOpacity: 0.72,
  actionBtnScale: 1,
  orientationPref: 'auto',
  twinStickMobile: true,
  autoFullscreen: true,
  graphicsQuality: 'medio',
  showPerfHud: false,
  chunkRenderRadius: DEFAULT_CHUNK_RENDER_RADIUS,
  titanBridgeUrl: '',
};

export interface DifficultyDef {
  id: DifficultyLevel;
  label: string;
  badgeColor: string;
  enemyHpMult: number;
  enemyDmgMult: number;
  enemySpeedMult: number;
  spawnRateMult: number;
  maxConcurrentBonus: number;
  resourceMult: number;
  xpFameMult: number;
  fragLuckBonus: number;
  graceDays: number;
  description: string;
}

export const DIFFICULTY_CATALOG: DifficultyDef[] = [
  {
    id: 'calma',
    label: 'Calma',
    badgeColor: '#34d399',
    enemyHpMult: 0.78,
    enemyDmgMult: 0.72,
    enemySpeedMult: 0.92,
    spawnRateMult: 0.75,
    maxConcurrentBonus: -2,
    resourceMult: 1.2,
    xpFameMult: 0.85,
    fragLuckBonus: 0,
    graceDays: 3,
    description: 'Marea moderada, 3 días de tregua inicial y suministros algo más accesibles.',
  },
  {
    id: 'superviviente',
    label: 'Superviviente',
    badgeColor: '#38bdf8',
    enemyHpMult: 1.08,
    enemyDmgMult: 1.08,
    enemySpeedMult: 1.02,
    spawnRateMult: 1.05,
    maxConcurrentBonus: 0,
    resourceMult: 0.95,
    xpFameMult: 1.0,
    fragLuckBonus: 0,
    graceDays: 2,
    description: 'Balance exigente de One Pice: 2 días de tregua y escasez realista.',
  },
  {
    id: 'pesadilla',
    label: 'Pesadilla',
    badgeColor: '#f59e0b',
    enemyHpMult: 1.48,
    enemyDmgMult: 1.38,
    enemySpeedMult: 1.1,
    spawnRateMult: 1.3,
    maxConcurrentBonus: 2,
    resourceMult: 0.86,
    xpFameMult: 1.0,
    fragLuckBonus: 0,
    graceDays: 1,
    description: 'Reto táctico serio: solo 1 día de tregua, Semi-Bosses frecuentes y presión constante.',
  },
  {
    id: 'abismo',
    label: 'Abismo',
    badgeColor: '#a855f7',
    enemyHpMult: 1.92,
    enemyDmgMult: 1.68,
    enemySpeedMult: 1.16,
    spawnRateMult: 1.55,
    maxConcurrentBonus: 4,
    resourceMult: 0.78,
    xpFameMult: 1.0,
    fragLuckBonus: 0,
    graceDays: 1,
    description: 'Jefes Abismales constantes, golpes letales y escasez estricta en alta mar.',
  },
  {
    id: 'infernal',
    label: 'Infernal',
    badgeColor: '#f43f5e',
    enemyHpMult: 2.55,
    enemyDmgMult: 2.18,
    enemySpeedMult: 1.24,
    spawnRateMult: 1.82,
    maxConcurrentBonus: 6,
    resourceMult: 0.72,
    xpFameMult: 1.0,
    fragLuckBonus: 0,
    graceDays: 1,
    description: 'Supervivencia implacable: hordas letales, Reyes del Mar agresivos y botín mínimo.',
  },
];

export function getDifficultyModifiers(diff?: DifficultyLevel): DifficultyDef {
  return DIFFICULTY_CATALOG.find((d) => d.id === diff) || DIFFICULTY_CATALOG[1];
}

export const WARSHIP_PASSIVES_CATALOG: WarshipPassiveDef[] = [
  {
    id: 'wp_blindaje_titanio',
    name: 'Casco Reactivo de Titanio',
    description: 'Placas dobles que amortiguan embestidas de flotas y monstruos gigantes.',
    bonusText: '+180 HP máx del Buque · -20% daño al casco',
    minRaftLevel: 7,
    cost: { hie: 12, tit: 8, mad: 16, mad_adan: 2 },
  },
  {
    id: 'wp_torretas_dobles',
    name: 'Matriz Automática de Artillería',
    description: 'Sincroniza las torretas del Buque para disparar con mayor cadencia y daño.',
    bonusText: '+24% cadencia y daño de torretas navales',
    minRaftLevel: 7,
    cost: { tec: 5, hie: 10, oro: 12, mad_adan: 1 },
  },
  {
    id: 'wp_cubierta_tripulacion',
    name: 'Cubierta Táctica de Tripulación',
    description: 'Estaciones blindadas de fuego para que toda la tripulación ataque más rápido.',
    bonusText: '+12% daño y velocidad de ataque de la tripulación',
    minRaftLevel: 7,
    cost: { mad: 18, oro: 14, alc: 4, mad_adan: 1 },
  },
  {
    id: 'wp_turbina_hidro',
    name: 'Turbinas Hidrodinámicas',
    description: 'Hélice reforzada de buque pesado para surcar tormentas a máxima velocidad.',
    bonusText: '+20% velocidad del Buque de Guerra',
    minRaftLevel: 7,
    cost: { tec: 6, car: 12, tit: 5, mad_adan: 1 },
  },
  {
    id: 'wp_anti_radiacion',
    name: 'Purificador de Núcleo',
    description: 'Filtros internos que disipan radiación ambiental y reparan grietas lentamente.',
    bonusText: '-45% radiación recibida · +1.0 HP/s reparación de casco',
    minRaftLevel: 7,
    cost: { tec: 7, cri: 4, nuc_frag: 3, mad_adan: 2 },
  },
];

export function hasWarshipPassive(state: PersistentState, id: string): boolean {
  return state.raft.level >= 7 && Array.isArray(state.warshipPassives) && state.warshipPassives.includes(id);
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

export function getRaftPartUpgradeCost(
  part: RaftUpgradePart,
  raft: PersistentState['raft']
): Partial<ResourceBag> {
  const missLv = raft.missileLevel || 0;
  const shieldLv = raft.shieldLevel || 0;
  const droneLv = raft.droneLevel || 0;

  switch (part) {
    case 'level': {
      const lv = raft.level;
      if (lv <= 2) {
        return { mad: 16 + lv * 7, cht: 10 + lv * 5, hie: lv >= 2 ? 4 : 0, oro: lv >= 2 ? 3 : 0 };
      }
      if (lv <= 4) {
        return {
          mad: 24 + lv * 4,
          hie: 6 + lv * 3,
          tit: lv - 1,
          oro: 6 + lv * 3,
          mad_adan: lv - 2,
          frag_epico: lv >= 4 ? 4 : 0,
        };
      }
      if (lv <= 6) {
        return {
          hie: 12 + lv * 2,
          tit: 4 + (lv - 4) * 3,
          cri: 2 + (lv - 4) * 2,
          tec: 2 + (lv - 4) * 2,
          oro: 14 + (lv - 4) * 6,
          mad_adan: 2 + (lv - 4),
          frag_epico: 6 + (lv - 4) * 4,
          frag_legendario: lv >= 6 ? 2 : 0,
        };
      }
      // Niveles 7..9 -> salto real a Buque Moderno / Fortaleza Nuclear (metales raros, fragmentos, oro y Adán)
      const hi = lv - 6;
      return {
        tit: 10 + hi * 5,
        cri: 6 + hi * 3,
        tec: 6 + hi * 3,
        oro: 24 + hi * 10,
        mad_adan: 4 + hi * 2,
        nuc_frag: 2 + hi * 2,
        cel_frag: hi >= 2 ? hi : 0,
        frag_epico: 10 + hi * 4,
        frag_legendario: 3 + hi * 3,
        frag_divino: hi >= 3 ? 3 : hi >= 2 ? 1 : 0,
      };
    }
    case 'engineLevel': {
      const lv = raft.engineLevel;
      if (lv <= 2) {
        return { mad: 12 + lv * 5, cht: 10 + lv * 4, hie: 3 + lv * 2, oro: 3 + lv * 2 };
      }
      if (lv <= 4) {
        return {
          hie: 8 + lv * 2,
          tit: 2 + (lv - 2) * 2,
          tec: 2 + (lv - 2),
          oro: 8 + (lv - 2) * 4,
          mad_adan: lv - 2,
          frag_epico: 3 + (lv - 2) * 2,
        };
      }
      const hi = lv - 4;
      return {
        tit: 7 + hi * 3,
        tec: 5 + hi * 3,
        cri: 3 + hi * 2,
        oro: 16 + hi * 6,
        mad_adan: 2 + hi,
        nuc_frag: hi >= 2 ? hi : 0,
        frag_epico: 8 + hi * 3,
        frag_legendario: 2 + hi * 2,
        frag_divino: hi >= 3 ? hi - 1 : 0,
      };
    }
    case 'turretLevel': {
      const lv = raft.turretLevel;
      if (lv <= 1) {
        return { cht: 16 + lv * 6, mad: 10, hie: 4 + lv * 3, oro: 4 + lv * 3 };
      }
      if (lv <= 4) {
        return {
          hie: 8 + lv * 3,
          tit: 2 + lv * 2,
          tec: 2 + lv,
          oro: 8 + lv * 4,
          mad_adan: Math.max(1, lv - 1),
          frag_epico: lv >= 3 ? 4 + lv : 0,
        };
      }
      const hi = lv - 4;
      return {
        tit: 9 + hi * 3,
        tec: 6 + hi * 3,
        cri: 4 + hi * 2,
        oro: 20 + hi * 8,
        mad_adan: 3 + hi,
        nuc_frag: 2 + hi,
        cel_frag: hi >= 3 ? hi - 1 : 0,
        frag_epico: 10 + hi * 3,
        frag_legendario: 3 + hi * 2,
        frag_divino: hi >= 3 ? 2 : 0,
      };
    }
    case 'missileLevel': {
      const hi = missLv;
      return {
        hie: 12 + hi * 5,
        tit: 5 + hi * 3,
        tec: 4 + hi * 3,
        cri: 2 + hi * 2,
        oro: 14 + hi * 8,
        mad_adan: 2 + hi,
        nuc_frag: 2 + hi * 2,
        frag_epico: 6 + hi * 4,
        frag_legendario: 2 + hi * 2,
        frag_divino: hi >= 2 ? hi : 0,
      };
    }
    case 'shieldLevel': {
      const hi = shieldLv;
      return {
        tit: 6 + hi * 4,
        tec: 5 + hi * 3,
        cri: 4 + hi * 2,
        oro: 14 + hi * 8,
        mad_adan: 2 + hi,
        cel_frag: 2 + hi * 2,
        frag_epico: 6 + hi * 4,
        frag_legendario: 2 + hi * 2,
        frag_divino: hi >= 2 ? hi : 0,
      };
    }
    case 'droneLevel': {
      const hi = droneLv;
      return {
        tec: 7 + hi * 4,
        tit: 6 + hi * 3,
        cri: 4 + hi * 2,
        oro: 16 + hi * 9,
        mad_adan: 2 + hi,
        nuc_frag: 2 + hi * 2,
        cel_frag: 2 + hi,
        frag_epico: 8 + hi * 4,
        frag_legendario: 3 + hi * 2,
        frag_divino: hi >= 1 ? 1 + hi : 0,
      };
    }
    case 'distillerLevel': {
      const lv = raft.distillerLevel;
      if (lv <= 2) {
        return { mad: 10 + lv * 4, cht: 9 + lv * 4, hie: lv >= 2 ? 3 : 0 };
      }
      return {
        hie: 5 + lv * 2,
        tit: lv - 1,
        tec: Math.max(1, lv - 2),
        oro: 6 + lv * 3,
        mad_adan: lv >= 3 ? lv - 2 : 0,
        frag_epico: lv >= 4 ? lv : 0,
      };
    }
    case 'solarLevel': {
      const lv = raft.solarLevel;
      if (lv <= 2) {
        return { cht: 12 + lv * 5, hie: 4 + lv * 2, tit: lv >= 2 ? 2 : 0, oro: 4 + lv * 2 };
      }
      const hi = lv - 2;
      return {
        tit: 3 + hi * 2,
        cri: 2 + hi * 2,
        tec: 2 + hi * 2,
        oro: 10 + hi * 5,
        mad_adan: 1 + hi,
        cel_frag: hi >= 2 ? hi : 0,
        frag_epico: 4 + hi * 3,
        frag_legendario: hi >= 3 ? hi - 1 : 0,
      };
    }
  }
}

export const NUCLEAR_SHIELD_COST: Partial<ResourceBag> = {
  tit: 18,
  cri: 12,
  tec: 12,
  nuc_frag: 8,
  cel_frag: 3,
  frag_legendario: 4,
  mad_adan: 5,
  oro: 25,
};

export const SHIP_MODULE_RARITY_ORDER: Rarity[] = ['comun', 'raro', 'epico', 'legendario', 'divino'];

export interface ShipModuleDef {
  slot: ShipModuleSlot;
  name: string;
  subtitle: string;
  bonusPerTierText: string;
  costsByRarity: Record<Rarity, Partial<ResourceBag>>;
}

export const SHIP_MODULES_CATALOG: ShipModuleDef[] = [
  {
    slot: 'timon',
    name: 'Timón del Horizonte',
    subtitle: 'Precisión de giro y respuesta ante remolinos y corrientes.',
    bonusPerTierText: '+5% velocidad y estabilidad contra corrientes por rareza',
    costsByRarity: {
      comun: { mad: 12, hie: 4, oro: 4 },
      raro: { mad: 16, tit: 4, oro: 8, mad_adan: 1 },
      epico: { frag_epico: 16, tit: 10, tec: 5, mad_adan: 2, oro: 16 },
      legendario: { frag_epico: 28, frag_legendario: 7, tit: 14, tec: 8, mad_adan: 3, oro: 26 },
      divino: { frag_epico: 42, frag_legendario: 12, frag_divino: 6, cel_frag: 5, mad_adan: 5, tec: 11, oro: 40 },
    },
  },
  {
    slot: 'bandera',
    name: 'Bandera de la Banda',
    subtitle: 'Estandarte sagrado que inspira a la tripulación y potencia su Haki.',
    bonusPerTierText: '+4% daño tuyo y de tripulación por rareza',
    costsByRarity: {
      comun: { mad: 10, oro: 6 },
      raro: { mad: 14, cri: 3, oro: 10, mad_adan: 1 },
      epico: { frag_epico: 16, cri: 6, oro: 18, mad_adan: 2 },
      legendario: { frag_epico: 28, frag_legendario: 7, cri: 9, cel_frag: 3, mad_adan: 3, oro: 28 },
      divino: { frag_epico: 44, frag_legendario: 12, frag_divino: 6, cel_frag: 6, mad_adan: 5, oro: 42 },
    },
  },
  {
    slot: 'proa',
    name: 'Proa de Ariete Solar',
    subtitle: 'Mascarón reforzado que destroza monstruos al embestir y prepara el cañón ancestral.',
    bonusPerTierText: '+9% daño de torretas/embestida por rareza',
    costsByRarity: {
      comun: { mad: 14, hie: 6, cht: 8 },
      raro: { hie: 10, tit: 5, mad_adan: 1, oro: 8 },
      epico: { frag_epico: 18, hie: 16, tit: 10, mad_adan: 2, oro: 18 },
      legendario: { frag_epico: 30, frag_legendario: 8, tit: 16, cri: 7, mad_adan: 4, oro: 28 },
      divino: { frag_epico: 46, frag_legendario: 13, frag_divino: 7, nuc_frag: 7, mad_adan: 6, tit: 22, oro: 44 },
    },
  },
  {
    slot: 'quilla',
    name: 'Quilla de Árbol de Adán',
    subtitle: 'Columna vertebral irrompible que mantiene el navío a flote en tormentas abisales.',
    bonusPerTierText: '+75 HP de casco y -3% daño recibido al barco por rareza',
    costsByRarity: {
      comun: { mad: 16, cht: 10, hie: 4 },
      raro: { mad: 18, tit: 4, mad_adan: 2, oro: 8 },
      epico: { frag_epico: 16, mad: 24, tit: 9, mad_adan: 3, oro: 16 },
      legendario: { frag_epico: 28, frag_legendario: 7, tit: 15, mad_adan: 4, oro: 26 },
      divino: { frag_epico: 44, frag_legendario: 12, frag_divino: 6, cel_frag: 5, mad_adan: 6, tit: 20, oro: 40 },
    },
  },
  {
    slot: 'mastil',
    name: 'Mástil y Velamen Estelar',
    subtitle: 'Velas reforzadas con fibra abisal que atrapan el menor soplo del viento.',
    bonusPerTierText: '+6% velocidad de navegación por rareza',
    costsByRarity: {
      comun: { mad: 12, veg: 6, oro: 4 },
      raro: { mad: 16, tec: 3, mad_adan: 1, oro: 8 },
      epico: { frag_epico: 16, tec: 6, cri: 4, mad_adan: 2, oro: 16 },
      legendario: { frag_epico: 28, frag_legendario: 7, tec: 9, cri: 8, mad_adan: 3, oro: 26 },
      divino: { frag_epico: 42, frag_legendario: 12, frag_divino: 6, cel_frag: 5, mad_adan: 5, tec: 13, oro: 38 },
    },
  },
  {
    slot: 'casco',
    name: 'Casco Blindado del Abismo',
    subtitle: 'Planchas exteriores de titanio y madera legendaria contra ataques de Almirantes.',
    bonusPerTierText: '+95 HP de casco y +4% mitigación naval por rareza',
    costsByRarity: {
      comun: { mad: 14, cht: 10, hie: 6 },
      raro: { hie: 12, tit: 5, mad_adan: 1, oro: 9 },
      epico: { frag_epico: 18, hie: 18, tit: 11, mad_adan: 2, oro: 18 },
      legendario: { frag_epico: 32, frag_legendario: 8, hie: 22, tit: 16, mad_adan: 4, oro: 30 },
      divino: { frag_epico: 48, frag_legendario: 14, frag_divino: 7, nuc_frag: 7, mad_adan: 6, tit: 24, oro: 46 },
    },
  },
];

export function createInitialShipModules(): ShipModulesState {
  return {
    timon: null,
    bandera: null,
    proa: null,
    quilla: null,
    mastil: null,
    casco: null,
  };
}

export function createInitialHakiState(): HakiState {
  return {
    unlocked: false,
    observationLv: 0,
    armamentLv: 0,
    conquerorLv: 0,
    armamentActive: true,
    conquerorCd: 0,
    xp: 0,
  };
}

export function getShipModuleTierIndex(r: Rarity | null | undefined): number {
  if (!r) return 0;
  const idx = SHIP_MODULE_RARITY_ORDER.indexOf(r);
  return idx >= 0 ? idx + 1 : 0;
}

export function getNextShipModuleRarity(current: Rarity | null | undefined): Rarity | null {
  if (!current) return 'comun';
  const idx = SHIP_MODULE_RARITY_ORDER.indexOf(current);
  if (idx < 0 || idx >= SHIP_MODULE_RARITY_ORDER.length - 1) return null;
  return SHIP_MODULE_RARITY_ORDER[idx + 1];
}

export function getShipModuleBonusTotals(state: PersistentState) {
  const mods = state.shipModules || createInitialShipModules();
  const timonLv = getShipModuleTierIndex(mods.timon);
  const banderaLv = getShipModuleTierIndex(mods.bandera);
  const proaLv = getShipModuleTierIndex(mods.proa);
  const quillaLv = getShipModuleTierIndex(mods.quilla);
  const mastilLv = getShipModuleTierIndex(mods.mastil);
  const cascoLv = getShipModuleTierIndex(mods.casco);

  const tiers = [timonLv, banderaLv, proaLv, quillaLv, mastilLv, cascoLv];
  const epicOrHigherCount = tiers.filter((t) => t >= 3).length;
  const legendaryOrHigherCount = tiers.filter((t) => t >= 4).length;
  const divineCount = tiers.filter((t) => t >= 5).length;

  const awakenedMult = state.ancientWeaponAwakened ? 1.25 : 1;
  return {
    timonLv,
    banderaLv,
    proaLv,
    quillaLv,
    mastilLv,
    cascoLv,
    epicOrHigherCount,
    legendaryOrHigherCount,
    divineCount,
    totalTiers: tiers.reduce((a, b) => a + b, 0),
    hpBonus: Math.round((quillaLv * 75 + cascoLv * 95) * awakenedMult),
    speedBonusMult: (timonLv * 0.05 + mastilLv * 0.06) * awakenedMult,
    hullDamageReduction: Math.min(0.45, (quillaLv * 0.03 + cascoLv * 0.04) * awakenedMult),
    turretMultBonus: proaLv * 0.09 * awakenedMult,
    playerDmgBonus: banderaLv * 0.04 * awakenedMult,
    currentResistance: Math.min(0.85, timonLv * 0.15),
  };
}

export const ANCIENT_WEAPON_AWAKEN_COST: Partial<ResourceBag> = {
  mad_adan: 12,
  frag_epico: 52,
  frag_legendario: 12,
  frag_divino: 4,
  cel_frag: 7,
  tit: 24,
  tec: 14,
  oro: 55,
};

export const HAKI_UNLOCK_REQ = {
  minLevel: 6,
  minFame: 850,
  minXp: 320,
  conquerorLevel: 9,
  conquerorFame: 1800,
  conquerorXp: 750,
} as const;

export function getHakiUpgradeCost(
  branch: 'observation' | 'armament' | 'conqueror',
  curLv: number
): Partial<ResourceBag> {
  const nextLv = curLv + 1;
  if (branch === 'observation') {
    return {
      oro: 10 + curLv * 8,
      cri: 2 + curLv,
      frag_epico: 4 + curLv * 3,
    };
  }
  if (branch === 'armament') {
    return {
      oro: 12 + curLv * 8,
      hie: 10 + curLv * 6,
      tit: 2 + curLv,
      frag_epico: 5 + curLv * 3,
    };
  }
  return {
    oro: 20 + curLv * 12,
    cri: 4 + curLv * 2,
    cel_frag: nextLv >= 3 ? nextLv : 1,
    frag_epico: 8 + curLv * 4,
    frag_legendario: 3 + curLv * 2,
  };
}

export function getCrewUpgradeCost(level: number): Partial<ResourceBag> {
  return {
    mad: 12 + level * 6,
    oro: 5 + level * 3,
    tit: level >= 3 ? level - 1 : 0,
  };
}

export function canAwakenAncientWeapon(state: PersistentState): {
  ready: boolean;
  reasons: string[];
} {
  if (state.ancientWeaponAwakened) return { ready: false, reasons: ['Ya despertado'] };
  const reasons: string[] = [];
  if (state.raft.level < 7) reasons.push('Buque Nv.7 requerido');
  const mods = getShipModuleBonusTotals(state);
  if (mods.epicOrHigherCount < 6) {
    reasons.push(`6 módulos en Épico+ (${mods.epicOrHigherCount}/6)`);
  }
  const kikoUnlocked = state.survivors.some((s) => s.id === 'kiko' && s.unlocked);
  if (!kikoUnlocked) reasons.push('Recluta a Franko');
  const mysteries = state.discoveredMysteries?.length || 0;
  if (mysteries < 2) reasons.push(`2 Misterios Antiguos (${mysteries}/2)`);
  if (!canAfford(state.resources, ANCIENT_WEAPON_AWAKEN_COST)) {
    reasons.push('Materiales de Árbol de Adán/Fragmentos');
  }
  return { ready: reasons.length === 0, reasons };
}

export function getHakiBonuses(state: PersistentState) {
  const h = state.haki || createInitialHakiState();
  if (!h.unlocked) {
    return {
      unlocked: false,
      observationLv: 0,
      armamentLv: 0,
      conquerorLv: 0,
      armamentActive: false,
      dodgeChance: 0,
      critChance: 0,
      damageReduction: 0,
      armorPierce: 0,
      dmgBonus: 0,
      conquerorRadius: 0,
      conquerorDmg: 0,
      conquerorStunSec: 0,
    };
  }
  const obs = Math.max(0, h.observationLv);
  const arm = Math.max(0, h.armamentLv);
  const conq = Math.max(0, h.conquerorLv);
  const armActive = Boolean(h.armamentActive && arm > 0);
  return {
    unlocked: true,
    observationLv: obs,
    armamentLv: arm,
    conquerorLv: conq,
    armamentActive: armActive,
    dodgeChance: Math.min(0.18, obs * 0.032),
    critChance: Math.min(0.2, obs * 0.036),
    damageReduction: armActive ? Math.min(0.2, 0.03 + arm * 0.032) : 0,
    armorPierce: armActive ? Math.min(0.38, 0.06 + arm * 0.06) : 0,
    dmgBonus: armActive ? Math.min(0.2, arm * 0.036) : 0,
    conquerorRadius: conq > 0 ? 165 + conq * 30 : 0,
    conquerorDmg: conq > 0 ? 28 + conq * 22 : 0,
    conquerorStunSec: conq > 0 ? 2.0 + conq * 0.52 : 0,
  };
}

export interface AoeAgeDef {
  tier: 1 | 2 | 3 | 4;
  name: string;
  subtitle: string;
  cost: Partial<ResourceBag>;
  bonusText: string;
}

export const AOE_AGES_CATALOG: AoeAgeDef[] = [
  {
    tier: 1,
    name: 'Edad I · Madera y Refugio',
    subtitle: 'Asentamientos básicos, casas y recolección inicial.',
    cost: {},
    bonusText: 'Desbloquea Casas, Molinos y Empalizadas.',
  },
  {
    tier: 2,
    name: 'Edad II · Hierro y Pólvora',
    subtitle: 'Forjas militares, cuarteles y torres de vigilancia.',
    cost: { mad: 18, hie: 10, oro: 8 },
    bonusText: '+20% HP a muros/edificios · Desbloquea Cuartel y Herrería.',
  },
  {
    tier: 3,
    name: 'Edad III · Era Imperial',
    subtitle: 'Mercados navales, muelles de patrulla y tropas blindadas.',
    cost: { mad: 24, hie: 16, tit: 6, oro: 18 },
    bonusText: '+30% ataque de guardias · Desbloquea Muelle Patrulla y Mercado.',
  },
  {
    tier: 4,
    name: 'Edad IV · Era Nuclear',
    subtitle: 'Complejos atómicos, reactores y armamento supremo.',
    cost: { hie: 22, tit: 14, tec: 10, cri: 6, oro: 28 },
    bonusText: 'Habilita Laboratorio/Reactor Nuclear y máxima capacidad poblacional.',
  },
];

export interface AoeBuildingDef {
  kind: PersistentState['islandStructures'][number]['kind'];
  name: string;
  minAge: 1 | 2 | 3 | 4;
  maxHp: number;
  popBonus?: number;
  cost: Partial<ResourceBag>;
  description: string;
}

export const AOE_BUILDINGS_CATALOG: AoeBuildingDef[] = [
  {
    kind: 'house',
    name: 'Casa Isleña',
    minAge: 1,
    maxHp: 220,
    popBonus: 4,
    cost: { mad: 8, cht: 3 },
    description: '+4 Población máxima para entrenar aldeanos y guardias.',
  },
  {
    kind: 'mill',
    name: 'Molino de Víveres',
    minAge: 1,
    maxHp: 260,
    cost: { mad: 10, cht: 4, veg: 2 },
    description: 'Produce Cultivos y Agua automáticamente cada ciclo.',
  },
  {
    kind: 'wall',
    name: 'Muralla Fortificada',
    minAge: 1,
    maxHp: 560,
    cost: { mad: 8, hie: 6 },
    description: 'Bloquea y daña enemigos terrestres; alta resistencia.',
  },
  {
    kind: 'barracks',
    name: 'Cuartel Militar',
    minAge: 2,
    maxHp: 380,
    cost: { mad: 14, hie: 8, oro: 4 },
    description: 'Entrena Guardias armados que patrullan y defienden la isla.',
  },
  {
    kind: 'blacksmith',
    name: 'Herrería de Guerra',
    minAge: 2,
    maxHp: 340,
    cost: { mad: 10, hie: 10, car: 4 },
    description: 'Investiga tecnologías de acero, murallas y pólvora.',
  },
  {
    kind: 'watchtower',
    name: 'Atalaya de Artillería',
    minAge: 2,
    maxHp: 360,
    cost: { mad: 12, hie: 8, cht: 6 },
    description: 'Torre alta de largo alcance contra piratas y zombis.',
  },
  {
    kind: 'market',
    name: 'Mercado Real',
    minAge: 3,
    maxHp: 320,
    cost: { mad: 14, oro: 10, hie: 6 },
    description: 'Genera Oro pasivo y mejora los trueques mercantes.',
  },
  {
    kind: 'patrol_dock',
    name: 'Muelle de Patrulla',
    minAge: 3,
    maxHp: 400,
    cost: { mad: 16, hie: 10, tit: 4 },
    description: 'Despliega Barcos Patrulla aliados alrededor de tu isla.',
  },
  {
    kind: 'forge_gate',
    name: 'Portón Forja del Alba',
    minAge: 1,
    maxHp: 520,
    cost: { mad: 14, hie: 8, cht: 6, oro: 3 },
    description: 'Se alza sobre tu posición en la isla con yunque rúnico y Forjador residente para crear armas épicas, legendarias y divinas.',
  },
];

export interface AoeTechDef {
  id: string;
  name: string;
  minAge: 1 | 2 | 3 | 4;
  cost: Partial<ResourceBag>;
  bonusText: string;
}

export const AOE_TECHS_CATALOG: AoeTechDef[] = [
  {
    id: 'forja_hierro',
    name: 'Forja de Acero Templado',
    minAge: 2,
    cost: { hie: 8, car: 6, oro: 6 },
    bonusText: '+30% daño de Guardias y Aldeanos defensores.',
  },
  {
    id: 'ingenieria_muralla',
    name: 'Albañilería Reforzada',
    minAge: 2,
    cost: { mad: 14, hie: 10 },
    bonusText: '+45% resistencia máxima de Murallas, Refugios y Torres.',
  },
  {
    id: 'tactica_patrulla',
    name: 'Doctrina de Flota Isleña',
    minAge: 3,
    cost: { tit: 6, tec: 4, oro: 12 },
    bonusText: '+35% velocidad y cadencia de Barcos Patrulla y Torretas.',
  },
  {
    id: 'cosecha_imperial',
    name: 'Rotación Agrícola',
    minAge: 3,
    cost: { veg: 8, agu: 8, oro: 8 },
    bonusText: '+50% recolección de Aldeanos y Molinos.',
  },
];

export function getPopulationStats(state: PersistentState): {
  pop: number;
  popCap: number;
  villagers: number;
  farmers: number;
  guards: number;
  patrolShips: number;
} {
  const units = Array.isArray(state.islandUnits) ? state.islandUnits : [];
  const villagers = units.filter((u) => u.kind === 'villager').length;
  const farmers = units.filter((u) => u.kind === 'farmer').length;
  const guards = units.filter((u) => u.kind === 'guard').length;
  const patrolShips = units.filter((u) => u.kind === 'patrol_ship').length;
  const houses = state.islandStructures.filter((s) => s.kind === 'house').length;
  const hqs = state.islandStructures.filter((s) => s.kind === 'hq' || s.kind === 'settlement').length;
  const popCap = Math.min(36, 4 + houses * 4 + hqs * 3 + ((state.ageTier || 1) - 1) * 3);
  return {
    pop: units.length,
    popCap,
    villagers,
    farmers,
    guards,
    patrolShips,
  };
}

export function canFireNuclearWeapon(
  state: PersistentState,
  player: PlayerEntity,
  weapon: WeaponDef | null | undefined
): { allowed: boolean; reason?: string } {
  if (!weapon?.isNuclear) return { allowed: true };
  if (!player.onRaft) {
    return {
      allowed: false,
      reason: 'Las armas nucleares SOLO pueden dispararse a bordo del Buque de Guerra Nuclear.',
    };
  }
  if (state.raft.level < 7) {
    return {
      allowed: false,
      reason: 'Mejora tu balsa hasta Buque de Guerra Nuclear (Nv.7) para usar armamento nuclear.',
    };
  }
  if (!state.nuclearLabBuilt || !state.nuclearReactorBuilt || !state.radiationSuitCrafted || !state.warshipNuclearShield) {
    return {
      allowed: false,
      reason:
        'Requiere cadena nuclear completa: Laboratorio → Reactor Nuclear → Traje Antirradiación → Blindaje Nuclear del Buque.',
    };
  }
  return { allowed: true };
}

export function getRemainingLives(state: PersistentState): number {
  return Math.max(
    0,
    MAX_FREE_DEATHS + (state.extraLivesPurchased || 0) - (state.deathsUsed || 0)
  );
}

export function loadDonorUnlocked(): boolean {
  try {
    return localStorage.getItem(DONOR_PERK_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveDonorUnlocked(unlocked: boolean): void {
  try {
    localStorage.setItem(DONOR_PERK_KEY, unlocked ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function getRaftHalfSize(raftLevel: number): number {
  const lv = Math.max(1, raftLevel);
  if (lv === 1) return 48;
  return Math.min(205, 52 + (lv - 1) * 16);
}

export function getRaftCorralLimit(raftLevel: number): number {
  return Math.min(6, 1 + Math.max(1, raftLevel));
}

export function getIslandCorralLimit(state: PersistentState, islandId: string | null): number {
  if (!islandId) return 6;
  const bases = state.islandStructures.filter(
    (s) => s.islandId === islandId && (s.kind === 'hq' || s.kind === 'shelter' || s.kind === 'warehouse')
  ).length;
  return Math.min(12, 6 + bases * 2);
}

export function loadOrCreateProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p.id === 'string') {
        return {
          id: p.id,
          name: typeof p.name === 'string' && p.name.trim() ? p.name : 'Lufro D. Marea',
          country: typeof p.country === 'string' && p.country ? p.country : 'CO',
          maxScore: typeof p.maxScore === 'number' ? p.maxScore : 0,
        };
      }
    }
  } catch {
    // Ignore
  }
  const hex = Math.random().toString(16).slice(2, 8).toUpperCase();
  const created: PlayerProfile = {
    id: `MM-${hex}`,
    name: 'Lufro D. Marea',
    country: 'CO',
    maxScore: 0,
  };
  saveProfile(created);
  return created;
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore
  }
}

export function computeSurvivalScore(state: PersistentState): number {
  return Math.round(
    state.dayCount * 180 +
      state.level * 140 +
      state.fame +
      state.stats.kills * 25 +
      state.stats.islandsVisited * 90 +
      state.stats.warsWon * 320 +
      (state.stats.bountiesClaimed || 0) * 350 +
      (state.stats.ruinsExplored || 0) * 110 +
      (state.stats.elderLeviathansKilled || 0) * 1800 +
      state.raft.level * 160
  );
}

export function computePlayerBounty(state: PersistentState): number {
  if (state.dayCount <= 2) return 0;
  return (
    state.stats.villagesPillaged * 3_500_000 +
    (state.stats.marineKills || 0) * 1_800_000 +
    (state.stats.marineBasesCleared || 0) * 18_000_000 +
    state.stats.warsWon * 5_500_000 +
    (state.stats.bountiesClaimed || 0) * 4_500_000 +
    (state.stats.hostileBountyBonus || 0)
  );
}

export const RESOURCE_LABELS: Record<ResourceKey, string> = {
  mad: 'Madera',
  cht: 'Chatarra',
  agu: 'Agua',
  pez: 'Pez',
  veg: 'Cultivos',
  gui: 'Guiso',
  oro: 'Oro',
  car: 'Carbón',
  hie: 'Hierro',
  tit: 'Titanio',
  cri: 'Cristal',
  tec: 'Tecnología',
  nuc_frag: 'Frag. Nuclear',
  cel_frag: 'Frag. Celestial',
  alc: 'Alcohol',
  frag_epico: 'Frag. Épico',
  frag_legendario: 'Frag. Legendario',
  frag_divino: 'Frag. Divino',
  mad_adan: 'Árbol de Adán',
};

export function logWorldEvent(
  state: PersistentState,
  kind: WorldEventLogItem['kind'],
  text: string
): void {
  if (!Array.isArray(state.recentEventsLog)) {
    state.recentEventsLog = [];
  }
  const trimmed = text.trim();
  if (!trimmed) return;
  const last = state.recentEventsLog[0];
  if (last && last.text === trimmed && last.day === state.dayCount) return;
  state.recentEventsLog.unshift({
    id: `${state.dayCount}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: state.dayCount,
    kind,
    text: trimmed,
  });
  if (state.recentEventsLog.length > 26) {
    state.recentEventsLog = state.recentEventsLog.slice(0, 26);
  }
}

export function buildDeathCauseRecord(
  causeKey: 'radiation' | 'needs' | 'animal' | 'leviathan' | 'pirate' | 'enemy' | 'projectile' | 'unknown',
  attackerName?: string,
  day = 1,
  facts?: string[]
): DeathCauseRecord {
  const who = (attackerName || '').trim();
  const baseFacts = facts && facts.length > 0 ? facts : undefined;
  switch (causeKey) {
    case 'radiation':
      return {
        causeKey,
        headline: '☢️ Envenenamiento por Radiación Nuclear',
        causeDetail: 'Tu cuerpo absorbió dosis letales de radiación sin traje antirradiación.',
        sarcasm:
          '¡Brillante jugada abrazar un reactor nuclear en camiseta, manco! Mira el lado positivo: ahora brillas en la oscuridad como faro gratis para los cangrejos.',
        facts: baseFacts,
        aiLoading: true,
        day,
      };
    case 'needs':
      return {
        causeKey,
        headline: '🥀 Colapso Orgánico por Estados Críticos Acumulados',
        causeDetail:
          'Hambre, deshidratación, insomnio y agotamiento mental acumulados terminaron venciendo tu organismo.',
        sarcasm:
          'Tenías océano, destiladores y mochilas, manco... pero elegiste ayuno extremo en plena travesía pirata. Qué elegancia.',
        facts: baseFacts,
        aiLoading: true,
        day,
      };
    case 'animal':
      return {
        causeKey,
        headline: `🐾 Devorado por ${who || 'Fauna Salvaje'}`,
        causeDetail: `${who || 'Una bestia costeña'} te emboscó en tierra firme y te convirtió en su almuerzo.`,
        sarcasm: `Sobreviviste a tormentas eléctricas para terminar siendo botana gourmet de ${who || 'un bicho isleño'}. Puro nivel de manco legendario.`,
        facts: baseFacts,
        aiLoading: true,
        day,
      };
    case 'leviathan':
      return {
        causeKey,
        headline: `🐋 Triturado por ${who || 'Rey del Mar Colosal'}`,
        causeDetail: `Un coloso abisal (${who || 'Rey del Mar'}) aplastó tu posición con fuerza catastrófica.`,
        sarcasm:
          'Intentaste tanquear un Rey del Mar del tamaño de una isla con puro optimismo. Spoiler: los Reyes del Mar no perdonan mancos.',
        facts: baseFacts,
        aiLoading: true,
        day,
      };
    case 'projectile':
      return {
        causeKey,
        headline: `💥 Impactado por Fuego de ${who || 'Artillería Enemiga'}`,
        causeDetail: `Un disparo directo de ${who || 'un cañón pirata'} perforó tus últimas defensas.`,
        sarcasm:
          'Atrapaste ese proyectil con la cara como todo un profesional. Medalla de oro olímpica en reflejos de tortuga, manco.',
        facts: baseFacts,
        aiLoading: true,
        day,
      };
    case 'pirate':
    case 'enemy':
      return {
        causeKey,
        headline: `⚔️ Abatido en combate por ${who || 'Enemigo Abismal'}`,
        causeDetail: `${who || 'Un adversario marino'} superó tu guardia y acabó con tu racha de aventura.`,
        sarcasm: `${who || 'Tu verdugo'} acaba de colgar tu sombrero como trofeo. Ánimo manco: la próxima intenta esquivar con la pantalla encendida.`,
        facts: baseFacts,
        aiLoading: true,
        day,
      };
    default:
      return {
        causeKey: 'unknown',
        headline: '💀 Tragado por One Pice',
        causeDetail: 'El océano reclamó tu vida tras acumular heridas mortales.',
        sarcasm:
          'Bueno, al menos caíste haciendo lo que amabas: ignorar el peligro y pasearte como manco por el mar abierto.',
        facts: baseFacts,
        aiLoading: true,
        day,
      };
  }
}

export function initState(): PersistentState {
  const profile = loadOrCreateProfile();
  const state: PersistentState = {
    hp: 120,
    maxHp: 120,
    st: 100,
    maxSt: 100,
    level: 1,
    xp: 0,
    nextXp: 85,
    fame: 35,
    bounty: 0,
    dayCount: 1,
    elapsedSeconds: 0,
    stealthTimer: 0,
    sound: true,
    language: 'es',
    difficulty: 'superviviente',
    settings: { ...DEFAULT_GAME_SETTINGS },
    magicUnlocked: false,
    nuclearLabBuilt: false,
    nuclearReactorBuilt: false,
    radiationSuitCrafted: false,
    warshipNuclearShield: false,
    shipRadioBuilt: false,
    warshipPassives: [],
    radiationExposure: 0,
    hangoverTimer: 0,
    jammedTimer: 0,
    playerProfile: profile,
    checkpoint: {
      x: 0,
      y: 0,
      raftX: 0,
      raftY: 0,
      islandId: null,
      label: 'Fondeadero Inicial',
      savedDay: 1,
    },
    newspaper: {
      edition: 1,
      unread: true,
      lastDayPublished: 1,
      articles: [],
    },
    pirateBounties: INITIAL_PIRATE_BOUNTIES.map((b) => ({ ...b })),
    resources: {
      mad: 8,
      cht: 4,
      agu: 4,
      pez: 2,
      veg: 2,
      gui: 1,
      oro: 2,
      car: 1,
      hie: 1,
      tit: 0,
      cri: 0,
      tec: 0,
      nuc_frag: 0,
      cel_frag: 0,
      alc: 0,
      frag_epico: 0,
      frag_legendario: 0,
      frag_divino: 0,
      mad_adan: 0,
    },
    consumables: {
      repelente: 1,
      hamaca: 1,
    },
    ownedWeapons: ['lanza_madera'],
    hotbar: ['lanza_madera', '', '', '', ''],
    equippedSlot: 0,
    shipHoldLevel: 1,
    shipCargo: {},
    islandWarehouses: {},
    craftedTech: [],
    farmPlots: [],
    captiveAnimals: [],
    relicsOwned: [],
    equippedRelics: [],
    islandStructures: [],
    ageTier: 1,
    islandUnits: [],
    aoeUpgrades: [],
    hqIslandId: null,
    hqIslandName: null,
    activeTitleId: loadDonorUnlocked() ? 'title_mecenas_cenizas' : '',
    unlockedTitles: loadDonorUnlocked() ? ['title_mecenas_cenizas'] : [],
    titleUnlockLog: loadDonorUnlocked()
      ? { title_mecenas_cenizas: 'Obtenido mediante apoyo Mecenas.' }
      : {},
    donorUnlocked: loadDonorUnlocked(),
    donorSkinEnabled: loadDonorUnlocked(),
    storyMissions: createInitialStoryMissions(),
    activeStoryMissionId: null,
    kingdoms: KINGDOMS_CATALOG.map((k) => ({
      id: k.id,
      relation: k.id === 'escarlata' ? -60 : k.id === 'coralia' ? 25 : 10,
      atWar: false,
      conquered: false,
    })),
    clan: {
      founded: false,
      name: 'Clan Marea Libre',
      tag: 'MAREA',
      level: 1,
      members: 1,
      perks: [],
      botMemberIds: [],
      botMemberNames: [],
      fleetUpkeepDay: 0,
      bastionTier: 0,
      rivals: RIVAL_CLANS_CATALOG.map((c) => ({ ...c })),
    },
    acquaintances: INITIAL_ACQUAINTANCES.map((a) => ({ ...a })),
    family: {
      affection: {},
      partnerId: null,
      married: false,
      children: [],
    },
    pillagedVillages: [],
    raft: {
      level: 1,
      turretLevel: 0,
      distillerLevel: 1,
      solarLevel: 1,
      engineLevel: 1,
      missileLevel: 0,
      shieldLevel: 0,
      droneLevel: 0,
      hp: 200,
      maxHp: 200,
      damagedMode: false,
    },
    survivors: SURVIVORS_CATALOG.map((s) => ({
      id: s.id,
      unlocked: s.id === 'vega',
      discovered: s.id === 'vega',
      level: 1,
    })),
    destinyUnlocked: ['aprendiz_mar'],
    achievementsUnlocked: [],
    stats: {
      kills: 0,
      banditKills: 0,
      islandsVisited: 0,
      chestsOpened: 0,
      warsWon: 0,
      islandWarsWon: 0,
      villagesPillaged: 0,
      villagesTraded: 0,
      stolenRecovered: 0,
      bountiesClaimed: 0,
      ruinsExplored: 0,
      elderLeviathansKilled: 0,
      seaKingsKilled: 0,
      abyssalBossesKilled: 0,
      celestialForged: 0,
      radiosBuilt: 0,
      marineBasesCleared: 0,
      marineKills: 0,
      hostileBountyBonus: 0,
    },
    discoveredIslands: [],
    swallowedIslands: [],
    deathsUsed: 0,
    discoveredMysteries: [],
    customWaypoint: null,
    extraLivesPurchased: 0,
    tutorialStep: 0,
    tutorialDismissed: false,
    vitals: createInitialVitals(),
    npcMoods: createInitialNpcMoods(),
    npcChatHistory: {},
    discoveredWorldNpcs: [],
    lastDeathCause: null,
    recentEventsLog: [],
    vegaMarried: false,
    marineThreat: 10,
    worldGovDecree: 'Decreto I: Control Costero de la Marina',
    devilFruitCurseTimer: 0,
    lastDevilFruitKind: null,
    lastDevilFruitDropAt: -600,
    haki: createInitialHakiState(),
    shipModules: createInitialShipModules(),
    ancientWeaponStage: 0,
    ancientWeaponAwakened: false,
    ancientWeaponCd: 0,
    wantedRankTier: 0,
    unlockedSpecialIslands: [],
    revolutionaryOps: {
      liberatedIslands: 0,
      activeFrontName: 'Costa de la Alborada',
      momentum: 22,
      lastSimDay: 1,
      commanderTitle: 'Dragón D. Marea · Comandante Supremo del Alba Libre',
    },
    crossGuildBountyLevel: 1,
    codexEncountersDefeated: [],
    revealedNewsIds: [],
    onePieceWinner: null,
    pressMeta: {
      timeskipTriggered: false,
      timeskipDay: 0,
      postSaltoUnlocked: false,
      lastStageId: 'pre_salto',
    },
  };
  state.newspaper = buildOfflinePressEdition(state, 'despejado', 1, [], false);
  return state;
}

let activeSaveRoomId: string | null = null;

export function sanitizeRoomSaveId(roomId?: string | null): string | null {
  if (!roomId) return null;
  const cleaned = String(roomId)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  return cleaned || null;
}

export function getSaveStorageKey(roomId?: string | null): string {
  const effective = roomId === undefined ? activeSaveRoomId : sanitizeRoomSaveId(roomId);
  return effective ? `${SAVE_KEY}_room_${effective}` : SAVE_KEY;
}

export function setActiveSaveRoomId(roomId: string | null): string | null {
  activeSaveRoomId = sanitizeRoomSaveId(roomId);
  return activeSaveRoomId;
}

export function getActiveSaveRoomId(): string | null {
  return activeSaveRoomId;
}

export function initFreshRoomState(prev?: PersistentState): PersistentState {
  const fresh = initState();
  if (prev) {
    fresh.sound = prev.sound;
    fresh.difficulty = prev.difficulty || 'superviviente';
    fresh.language = prev.language || 'es';
    fresh.settings = { ...DEFAULT_GAME_SETTINGS, ...(prev.settings || {}) };
    fresh.playerProfile = {
      ...prev.playerProfile,
      id: prev.playerProfile?.id || fresh.playerProfile.id,
      name: prev.playerProfile?.name || fresh.playerProfile.name,
      country: prev.playerProfile?.country || fresh.playerProfile.country,
    };
    fresh.donorUnlocked = Boolean(prev.donorUnlocked || loadDonorUnlocked());
    fresh.donorSkinEnabled = Boolean(prev.donorSkinEnabled && fresh.donorUnlocked);
  }
  return fresh;
}

export function hasSavedProgress(roomId?: string | null): boolean {
  try {
    return Boolean(localStorage.getItem(getSaveStorageKey(roomId)));
  } catch {
    return false;
  }
}

export interface LoadedStateResolution {
  state: PersistentState;
  recoveredFromBackup: boolean;
  source: 'primary' | 'backup_1' | 'backup_2' | 'fresh';
}

export function loadStateWithRecovery(roomId?: string | null): LoadedStateResolution {
  const key = getSaveStorageKey(roomId);
  const res = readSaveWithBackupFallback(key);
  if (!res.rawObj) {
    return { state: initState(), recoveredFromBackup: false, source: 'fresh' };
  }
  const merged = mergeLoadedState(res.rawObj);
  if (res.recoveredFromCorruption) {
    try {
      localStorage.setItem(key, JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors
    }
  }
  return {
    state: merged,
    recoveredFromBackup: res.recoveredFromCorruption || res.source !== 'primary',
    source: res.source,
  };
}

export function loadState(roomId?: string | null): PersistentState {
  return loadStateWithRecovery(roomId).state;
}

export function mergeLoadedState(rawInput: Record<string, any>): PersistentState {
  const base = initState();
  const profile = loadOrCreateProfile();
  const d = (isPlainRecord(rawInput) ? stripUnsafeObjectKeys(rawInput) : {}) as Record<string, any>;

  const rawSettings = isPlainRecord(d.settings) ? d.settings : {};
  const mergedSettings: GameSettings = {
    ...DEFAULT_GAME_SETTINGS,
    ...rawSettings,
    hudScale: finiteNum(rawSettings.hudScale, DEFAULT_GAME_SETTINGS.hudScale, 0.75, 1.4),
    joystickScale: finiteNum(rawSettings.joystickScale, DEFAULT_GAME_SETTINGS.joystickScale, 0.75, 1.6),
    joystickOpacity: finiteNum(rawSettings.joystickOpacity, DEFAULT_GAME_SETTINGS.joystickOpacity, 0.25, 1),
    actionBtnScale: finiteNum(rawSettings.actionBtnScale, DEFAULT_GAME_SETTINGS.actionBtnScale, 0.75, 1.6),
    orientationPref:
      rawSettings.orientationPref === 'landscape' || rawSettings.orientationPref === 'portrait'
        ? rawSettings.orientationPref
        : 'auto',
    twinStickMobile:
      typeof rawSettings.twinStickMobile === 'boolean'
        ? rawSettings.twinStickMobile
        : DEFAULT_GAME_SETTINGS.twinStickMobile,
    autoFullscreen:
      typeof rawSettings.autoFullscreen === 'boolean'
        ? rawSettings.autoFullscreen
        : DEFAULT_GAME_SETTINGS.autoFullscreen,
    graphicsQuality:
      rawSettings.graphicsQuality === 'bajo' ||
      rawSettings.graphicsQuality === 'alto' ||
      rawSettings.graphicsQuality === 'medio'
        ? rawSettings.graphicsQuality
        : 'medio',
    showPerfHud: Boolean(rawSettings.showPerfHud),
    chunkRenderRadius: finiteInt(
      rawSettings.chunkRenderRadius,
      DEFAULT_CHUNK_RENDER_RADIUS,
      MIN_CHUNK_RENDER_RADIUS,
      MAX_CHUNK_RENDER_RADIUS
    ),
    titanBridgeUrl: (() => {
      if (typeof rawSettings.titanBridgeUrl !== 'string') return '';
      const raw = rawSettings.titanBridgeUrl.trim();
      if (!raw) return '';
      if (raw.startsWith('/') && !raw.startsWith('//')) return raw.slice(0, 240);
      try {
        const u = new URL(raw);
        return u.protocol === 'http:' || u.protocol === 'https:' ? raw.slice(0, 240) : '';
      } catch {
        return '';
      }
    })(),
  };

  const rawResources = isPlainRecord(d.resources) ? d.resources : {};
  const mergedResources = { ...base.resources } as ResourceBag;
  for (const key of Object.keys(base.resources) as ResourceKey[]) {
    mergedResources[key] = finiteInt(rawResources[key], base.resources[key], 0, 999_999);
  }

  const rawConsumables = isPlainRecord(d.consumables) ? d.consumables : {};
  const mergedConsumables = {
    repelente: finiteInt(rawConsumables.repelente, base.consumables.repelente, 0, 9999),
    hamaca: finiteInt(rawConsumables.hamaca, base.consumables.hamaca, 0, 9999),
  };

  const rawRaft = isPlainRecord(d.raft) ? d.raft : {};
  const raftMaxHp = finiteInt(rawRaft.maxHp, base.raft.maxHp, 50, 50_000);
  const mergedRaft = {
    ...base.raft,
    level: finiteInt(rawRaft.level, base.raft.level, 1, 20),
    turretLevel: finiteInt(rawRaft.turretLevel, base.raft.turretLevel, 0, 20),
    distillerLevel: finiteInt(rawRaft.distillerLevel, base.raft.distillerLevel, 1, 20),
    solarLevel: finiteInt(rawRaft.solarLevel, base.raft.solarLevel, 1, 20),
    engineLevel: finiteInt(rawRaft.engineLevel, base.raft.engineLevel, 1, 20),
    missileLevel: finiteInt(rawRaft.missileLevel, base.raft.missileLevel ?? 0, 0, 20),
    shieldLevel: finiteInt(rawRaft.shieldLevel, base.raft.shieldLevel ?? 0, 0, 20),
    droneLevel: finiteInt(rawRaft.droneLevel, base.raft.droneLevel ?? 0, 0, 20),
    maxHp: raftMaxHp,
    hp: finiteNum(rawRaft.hp, raftMaxHp, 0, raftMaxHp),
    damagedMode: Boolean(rawRaft.damagedMode),
  };

  const rawStats = isPlainRecord(d.stats) ? d.stats : {};
  const mergedStats = { ...base.stats };
  for (const key of Object.keys(base.stats) as Array<keyof typeof base.stats>) {
    mergedStats[key] = finiteInt(rawStats[key], base.stats[key] ?? 0, 0, 50_000_000);
  }

  const rawVitals = isPlainRecord(d.vitals) ? d.vitals : {};
  const mergedVitals: PersistentState['vitals'] = {
    ...base.vitals,
    ...(rawVitals as Partial<PersistentState['vitals']>),
    hunger: finiteNum(rawVitals.hunger, base.vitals.hunger, 0, 100),
    thirst: finiteNum(rawVitals.thirst, base.vitals.thirst, 0, 100),
    sleepiness: finiteNum(rawVitals.sleepiness, base.vitals.sleepiness, 0, 100),
    fatigue: finiteNum(rawVitals.fatigue, base.vitals.fatigue, 0, 100),
    mentalHealth: finiteNum(rawVitals.mentalHealth, base.vitals.mentalHealth, 0, 100),
    moodTimer: finiteNum(rawVitals.moodTimer, base.vitals.moodTimer, 0, 600),
    pridePoints: finiteInt(rawVitals.pridePoints, base.vitals.pridePoints, 0, 100_000),
  };

  const rawCp = isPlainRecord(d.checkpoint) ? d.checkpoint : null;
  const mergedCheckpoint: PersistentState['checkpoint'] = rawCp
    ? {
        x: finiteNum(rawCp.x, base.checkpoint!.x, -250_000, 250_000),
        y: finiteNum(rawCp.y, base.checkpoint!.y, -250_000, 250_000),
        raftX: finiteNum(rawCp.raftX, base.checkpoint!.raftX, -250_000, 250_000),
        raftY: finiteNum(rawCp.raftY, base.checkpoint!.raftY, -250_000, 250_000),
        islandId:
          typeof rawCp.islandId === 'string'
            ? rawCp.islandId.slice(0, 48)
            : base.checkpoint!.islandId ?? null,
        label:
          typeof rawCp.label === 'string' && rawCp.label.trim()
            ? rawCp.label.trim().slice(0, 48)
            : base.checkpoint!.label,
        savedDay: finiteInt(rawCp.savedDay, base.checkpoint!.savedDay, 1, 99_999),
      }
    : base.checkpoint;

  const baseHaki = createInitialHakiState();
  const rawHaki = isPlainRecord(d.haki) ? d.haki : {};
  const mergedHaki: HakiState = {
    unlocked: Boolean(rawHaki.unlocked),
    observationLv: finiteInt(rawHaki.observationLv, baseHaki.observationLv, 0, 10),
    armamentLv: finiteInt(rawHaki.armamentLv, baseHaki.armamentLv, 0, 10),
    conquerorLv: finiteInt(rawHaki.conquerorLv, baseHaki.conquerorLv, 0, 10),
    armamentActive: Boolean(rawHaki.armamentActive),
    conquerorCd: finiteNum(rawHaki.conquerorCd, 0, 0, 120),
    xp: finiteInt(rawHaki.xp, baseHaki.xp, 0, 10_000_000),
  };

  const safeMaxHp = finiteInt(d.maxHp, base.maxHp, 50, 50_000);
  const safeHp = finiteNum(d.hp, base.hp, 1, safeMaxHp);
  const safeMaxSt = finiteInt(d.maxSt, base.maxSt, 40, 10_000);
  const safeSt = finiteNum(d.st, base.st, 0, safeMaxSt);
  const safeLevel = finiteInt(d.level, base.level, 1, 999);
  const safeNextXp = finiteInt(d.nextXp, base.nextXp, 20, 50_000_000);
  const safeXp = finiteInt(d.xp, base.xp, 0, safeNextXp * 10);

  const rawProfile = isPlainRecord(d.playerProfile) ? d.playerProfile : {};
  const rawHotbar =
    Array.isArray(d.hotbar) && d.hotbar.length === 5
      ? d.hotbar.map((slot) => (typeof slot === 'string' ? slot.slice(0, 48) : ''))
      : base.hotbar;

  const merged: PersistentState = {
    ...base,
    ...d,
    sound: typeof d.sound === 'boolean' ? d.sound : base.sound,
    hp: safeHp,
    maxHp: safeMaxHp,
    st: safeSt,
    maxSt: safeMaxSt,
    level: safeLevel,
    xp: safeXp,
    nextXp: safeNextXp,
    fame: finiteInt(d.fame, base.fame, 0, 500_000_000),
    bounty: finiteInt(d.bounty, base.bounty, 0, 20_000_000_000),
    dayCount: finiteInt(d.dayCount, base.dayCount, 1, 99_999),
    elapsedSeconds: finiteNum(d.elapsedSeconds, base.elapsedSeconds, 0, 1_000_000_000),
    stealthTimer: finiteNum(d.stealthTimer, base.stealthTimer, 0, 600),
    equippedSlot: finiteInt(d.equippedSlot, base.equippedSlot, 0, 4),
    hotbar: rawHotbar,
    language: d.language === 'en' ? 'en' : 'es',
    difficulty:
      d.difficulty === 'calma' ||
      d.difficulty === 'superviviente' ||
      d.difficulty === 'pesadilla' ||
      d.difficulty === 'abismo' ||
      d.difficulty === 'infernal'
        ? d.difficulty
        : 'superviviente',
    settings: mergedSettings,
    magicUnlocked: Boolean(d.magicUnlocked),
    nuclearLabBuilt: Boolean(d.nuclearLabBuilt),
    nuclearReactorBuilt: Boolean(d.nuclearReactorBuilt),
    radiationSuitCrafted: Boolean(d.radiationSuitCrafted),
    warshipNuclearShield: Boolean(d.warshipNuclearShield),
    shipRadioBuilt: Boolean(d.shipRadioBuilt),
    warshipPassives: Array.isArray(d.warshipPassives) ? d.warshipPassives : [],
    radiationExposure: finiteNum(d.radiationExposure, 0, 0, 100),
    hangoverTimer: finiteNum(d.hangoverTimer, 0, 0, 600),
    jammedTimer: finiteNum(d.jammedTimer, 0, 0, 600),
    playerProfile: {
      ...profile,
      ...rawProfile,
      id:
        typeof rawProfile.id === 'string' && rawProfile.id.trim()
          ? rawProfile.id.trim().slice(0, 32)
          : profile.id,
      name:
        typeof rawProfile.name === 'string' && rawProfile.name.trim()
          ? rawProfile.name.trim().slice(0, 24)
          : profile.name,
      country:
        typeof rawProfile.country === 'string' && rawProfile.country.trim()
          ? rawProfile.country.trim().slice(0, 8).toUpperCase()
          : profile.country,
      maxScore: Math.max(profile.maxScore, finiteInt(rawProfile.maxScore, 0, 0, 50_000_000)),
    },
    checkpoint: mergedCheckpoint,
    newspaper:
      isPlainRecord(d.newspaper) && Array.isArray(d.newspaper.articles)
        ? {
            ...base.newspaper,
            ...(d.newspaper as unknown as Partial<PersistentState['newspaper']>),
          }
        : base.newspaper,
    pirateBounties: Array.isArray(d.pirateBounties)
      ? base.pirateBounties.map((pb) => {
          const found = d.pirateBounties.find((x: { id: string }) => x && x.id === pb.id);
          return found ? { ...pb, ...found } : pb;
        })
      : base.pirateBounties,
    resources: mergedResources,
    consumables: mergedConsumables,
    raft: mergedRaft,
    stats: mergedStats,
    craftedTech: Array.isArray(d.craftedTech) ? d.craftedTech : [],
    farmPlots: Array.isArray(d.farmPlots) ? d.farmPlots : [],
    captiveAnimals: Array.isArray(d.captiveAnimals) ? d.captiveAnimals : [],
    relicsOwned: Array.isArray(d.relicsOwned)
      ? Array.from(new Set(d.relicsOwned.filter((x): x is string => typeof x === 'string')))
      : [],
    relicSecondSlotUnlocked: Boolean(d.relicSecondSlotUnlocked),
    equippedRelics: (() => {
      const ownedSet = new Set(
        Array.isArray(d.relicsOwned)
          ? d.relicsOwned.filter((x): x is string => typeof x === 'string')
          : []
      );
      const maxCap = Boolean(d.relicSecondSlotUnlocked) ? 2 : 1;
      if (!Array.isArray(d.equippedRelics)) return [];
      const cleaned: string[] = [];
      for (const rId of d.equippedRelics) {
        if (typeof rId !== 'string' || !ownedSet.has(rId) || cleaned.includes(rId)) continue;
        cleaned.push(rId);
        if (cleaned.length >= maxCap) break;
      }
      return cleaned;
    })(),
    islandStructures: Array.isArray(d.islandStructures) ? d.islandStructures : [],
    ageTier:
      d.ageTier === 2 || d.ageTier === 3 || d.ageTier === 4 ? d.ageTier : 1,
    islandUnits: Array.isArray(d.islandUnits) ? d.islandUnits : [],
    aoeUpgrades: Array.isArray(d.aoeUpgrades) ? d.aoeUpgrades : [],
    hqIslandId: typeof d.hqIslandId === 'string' ? d.hqIslandId : null,
    hqIslandName: typeof d.hqIslandName === 'string' ? d.hqIslandName : null,
    donorUnlocked: Boolean(d.donorUnlocked) || loadDonorUnlocked(),
    donorSkinEnabled:
      typeof d.donorSkinEnabled === 'boolean'
        ? d.donorSkinEnabled
        : Boolean(d.donorUnlocked) || loadDonorUnlocked(),
    unlockedTitles: Array.from(
      new Set([
        ...(Array.isArray(d.unlockedTitles) ? d.unlockedTitles : []),
        ...(Boolean(d.donorUnlocked) || loadDonorUnlocked() ? ['title_mecenas_cenizas'] : []),
      ])
    ),
    activeTitleId:
      typeof d.activeTitleId === 'string' &&
      (Array.isArray(d.unlockedTitles) ? d.unlockedTitles.includes(d.activeTitleId) : false)
        ? d.activeTitleId
        : Boolean(d.donorUnlocked) || loadDonorUnlocked()
          ? 'title_mecenas_cenizas'
          : '',
    titleUnlockLog: isPlainRecord(d.titleUnlockLog)
      ? {
          ...base.titleUnlockLog,
          ...(Object.fromEntries(
            Object.entries(d.titleUnlockLog).filter(([, v]) => typeof v === 'string')
          ) as Record<string, string>),
        }
      : base.titleUnlockLog,
    storyMissions: Array.isArray(d.storyMissions)
      ? base.storyMissions.map((bm) => {
          const found = d.storyMissions.find((x: { id: string }) => x && x.id === bm.id);
          return found ? { ...bm, ...found } : bm;
        })
      : base.storyMissions,
    activeStoryMissionId:
      typeof d.activeStoryMissionId === 'string' ? d.activeStoryMissionId : null,
    kingdoms: Array.isArray(d.kingdoms)
      ? base.kingdoms.map((bk) => {
          const found = d.kingdoms.find((x: { id: string }) => x && x.id === bk.id);
          return found ? { ...bk, ...found } : bk;
        })
      : base.kingdoms,
    clan: isPlainRecord(d.clan)
      ? {
          ...base.clan,
          ...d.clan,
          level: finiteInt(d.clan.level, base.clan.level, 1, 99),
          members: finiteInt(d.clan.members, base.clan.members, 1, 500),
          perks: Array.isArray(d.clan.perks) ? d.clan.perks : [],
          botMemberIds: Array.isArray(d.clan.botMemberIds)
            ? d.clan.botMemberIds.filter((x: unknown): x is string => typeof x === 'string').slice(0, 8)
            : [],
          botMemberNames: Array.isArray(d.clan.botMemberNames)
            ? d.clan.botMemberNames.filter((x: unknown): x is string => typeof x === 'string').slice(0, 8)
            : [],
          fleetUpkeepDay: finiteInt(d.clan.fleetUpkeepDay, 0, 0, 99_999),
          bastionTier: finiteInt(d.clan.bastionTier, 0, 0, 5),
          rivals: Array.isArray(d.clan.rivals)
            ? base.clan.rivals.map((rc) => {
                const found = d.clan.rivals.find((x: { id: string }) => x && x.id === rc.id);
                return found ? { ...rc, ...found } : rc;
              })
            : base.clan.rivals,
        }
      : base.clan,
    acquaintances: Array.isArray(d.acquaintances)
      ? base.acquaintances.map((ba) => {
          const found = d.acquaintances.find((x: { id: string }) => x && x.id === ba.id);
          return found ? { ...ba, ...found } : ba;
        })
      : base.acquaintances,
    family: isPlainRecord(d.family)
      ? {
          affection: isPlainRecord(d.family.affection) ? (d.family.affection as Record<string, number>) : {},
          partnerId: typeof d.family.partnerId === 'string' ? d.family.partnerId : null,
          married: Boolean(d.family.married),
          children: Array.isArray(d.family.children) ? d.family.children : [],
        }
      : base.family,
    pillagedVillages: Array.isArray(d.pillagedVillages) ? d.pillagedVillages : [],
    survivors: Array.isArray(d.survivors)
      ? base.survivors.map((bs) => {
          const found = d.survivors.find((x: { id: string }) => x && x.id === bs.id);
          return found
            ? {
                ...bs,
                ...found,
                level: finiteInt(found.level, bs.level, 1, 99),
                discovered: Boolean(found.discovered || found.unlocked || bs.id === 'vega'),
              }
            : bs;
        })
      : base.survivors,
    ownedWeapons:
      Array.isArray(d.ownedWeapons) && d.ownedWeapons.length > 0
        ? d.ownedWeapons
        : base.ownedWeapons,
    destinyUnlocked: Array.isArray(d.destinyUnlocked)
      ? Array.from(new Set(['aprendiz_mar', ...d.destinyUnlocked]))
      : base.destinyUnlocked,
    achievementsUnlocked: Array.isArray(d.achievementsUnlocked) ? d.achievementsUnlocked : [],
    discoveredIslands: Array.isArray(d.discoveredIslands) ? d.discoveredIslands : [],
    swallowedIslands: Array.isArray(d.swallowedIslands) ? d.swallowedIslands : [],
    discoveredMysteries: Array.isArray(d.discoveredMysteries) ? d.discoveredMysteries : [],
    customWaypoint:
      isPlainRecord(d.customWaypoint) &&
      Number.isFinite(Number(d.customWaypoint.x)) &&
      Number.isFinite(Number(d.customWaypoint.y))
        ? {
            x: finiteNum(d.customWaypoint.x, 0, -250_000, 250_000),
            y: finiteNum(d.customWaypoint.y, 0, -250_000, 250_000),
            label: String(d.customWaypoint.label || 'Marca Personal').slice(0, 48),
          }
        : null,
    deathsUsed: finiteInt(d.deathsUsed, 0, 0, 9999),
    extraLivesPurchased: finiteInt(d.extraLivesPurchased, 0, 0, 9999),
    tutorialStep: finiteInt(d.tutorialStep, 0, 0, 99),
    tutorialDismissed: Boolean(d.tutorialDismissed),
    vitals: mergedVitals,
    npcMoods: isPlainRecord(d.npcMoods)
      ? {
          ...base.npcMoods,
          ...(d.npcMoods as unknown as PersistentState['npcMoods']),
        }
      : base.npcMoods,
    npcChatHistory:
      isPlainRecord(d.npcChatHistory) ? (d.npcChatHistory as PersistentState['npcChatHistory']) : {},
    discoveredWorldNpcs: Array.isArray(d.discoveredWorldNpcs) ? d.discoveredWorldNpcs : [],
    lastDeathCause: d.lastDeathCause || null,
    recentEventsLog: Array.isArray(d.recentEventsLog) ? d.recentEventsLog : [],
    vegaMarried: Boolean(d.vegaMarried),
    marineThreat: finiteNum(d.marineThreat, 10, 0, 100),
    worldGovDecree:
      typeof d.worldGovDecree === 'string' && d.worldGovDecree
        ? d.worldGovDecree
        : base.worldGovDecree,
    devilFruitCurseTimer: finiteNum(d.devilFruitCurseTimer, 0, 0, 600),
    lastDevilFruitKind: d.lastDevilFruitKind || null,
    lastDevilFruitDropAt: finiteNum(d.lastDevilFruitDropAt, -600, -10000, 1_000_000_000),
    haki: mergedHaki,
    shipModules: isPlainRecord(d.shipModules)
      ? { ...createInitialShipModules(), ...d.shipModules }
      : createInitialShipModules(),
    ancientWeaponStage: finiteInt(d.ancientWeaponStage, 0, 0, 10),
    ancientWeaponAwakened: Boolean(d.ancientWeaponAwakened),
    ancientWeaponCd: finiteNum(d.ancientWeaponCd, 0, 0, 600),
    wantedRankTier: finiteInt(d.wantedRankTier, 0, 0, 10),
    unlockedSpecialIslands: Array.isArray(d.unlockedSpecialIslands) ? d.unlockedSpecialIslands : [],
    revolutionaryOps:
      isPlainRecord(d.revolutionaryOps)
        ? {
            ...base.revolutionaryOps!,
            ...d.revolutionaryOps,
            liberatedIslands: finiteInt(d.revolutionaryOps.liberatedIslands, 0, 0, 50_000),
            momentum: finiteNum(d.revolutionaryOps.momentum, 22, 0, 100),
            lastSimDay: finiteInt(d.revolutionaryOps.lastSimDay, 1, 1, 99_999),
          }
        : base.revolutionaryOps,
    crossGuildBountyLevel: finiteInt(d.crossGuildBountyLevel, 1, 1, 99),
    codexEncountersDefeated: Array.isArray(d.codexEncountersDefeated)
      ? d.codexEncountersDefeated
      : [],
    factionDirector:
      isPlainRecord(d.factionDirector) && Array.isArray(d.factionDirector.pirateBots)
        ? {
            ...(d.factionDirector as unknown as NonNullable<PersistentState['factionDirector']>),
            pirateBots: (d.factionDirector.pirateBots as Array<{ id?: string }>).filter(
              (b) => b && b.id !== 'BOT-ROGER'
            ) as NonNullable<PersistentState['factionDirector']>['pirateBots'],
            activeContracts: Array.isArray(d.factionDirector.activeContracts)
              ? d.factionDirector.activeContracts
              : [],
          }
        : undefined,
    revealedNewsIds: Array.isArray(d.revealedNewsIds) ? d.revealedNewsIds : [],
    onePieceWinner:
      isPlainRecord(d.onePieceWinner) && typeof d.onePieceWinner.winnerName === 'string'
        ? (d.onePieceWinner as unknown as PersistentState['onePieceWinner'])
        : null,
    shipHoldLevel: finiteInt(d.shipHoldLevel, 1, 1, 5),
    shipCargo: isPlainRecord(d.shipCargo)
      ? (Object.fromEntries(
          Object.entries(d.shipCargo).filter(
            ([k, v]) => typeof k === 'string' && Number.isFinite(Number(v)) && Number(v) > 0
          )
        ) as Partial<ResourceBag>)
      : {},
    islandWarehouses: isPlainRecord(d.islandWarehouses)
      ? (Object.fromEntries(
          Object.entries(d.islandWarehouses)
            .filter(([, bag]) => isPlainRecord(bag))
            .map(([islId, bag]) => [
              islId,
              Object.fromEntries(
                Object.entries(bag as Record<string, unknown>).filter(
                  ([k, v]) => typeof k === 'string' && Number.isFinite(Number(v)) && Number(v) > 0
                )
              ),
            ])
        ) as Record<string, Partial<ResourceBag>>)
      : {},
    pressMeta: isPlainRecord(d.pressMeta)
      ? {
          timeskipTriggered: Boolean(d.pressMeta.timeskipTriggered),
          timeskipDay: finiteInt(d.pressMeta.timeskipDay, 0, 0, 99_999),
          postSaltoUnlocked: Boolean(d.pressMeta.postSaltoUnlocked),
          lastStageId:
            d.pressMeta.lastStageId === 'salto_2_anos' || d.pressMeta.lastStageId === 'post_salto'
              ? d.pressMeta.lastStageId
              : 'pre_salto',
        }
      : { ...base.pressMeta },
  };
  if (!merged.newspaper.corvusHeadline || !merged.newspaper.posterQuirk || !merged.newspaper.reputationSnapshot) {
    const hydrated = buildOfflinePressEdition(merged, 'despejado', merged.dayCount, [], false);
    merged.newspaper = {
      ...hydrated,
      ...merged.newspaper,
      articles:
        Array.isArray(merged.newspaper.articles) && merged.newspaper.articles.length > 0
          ? merged.newspaper.articles
          : hydrated.articles,
    };
  }
  return merged;
}

export function saveState(state: PersistentState, roomId?: string | null, forceBackup = false): void {
  try {
    const key = getSaveStorageKey(roomId);
    const serialized = JSON.stringify(state);
    if (!serialized || serialized.length > 2_000_000) return;
    localStorage.setItem(key, serialized);
    writeRollingBackup(key, serialized, forceBackup);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSavedState(roomId?: string | null): void {
  try {
    const key = getSaveStorageKey(roomId);
    localStorage.removeItem(key);
    clearBackupSnapshots(key);
  } catch {
    // Ignore
  }
}

export function canAfford(bag: ResourceBag, cost?: Partial<ResourceBag>): boolean {
  if (!cost) return true;
  return (Object.keys(cost) as ResourceKey[]).every((k) => (bag[k] || 0) >= (cost[k] || 0));
}

export function spendResources(bag: ResourceBag, cost?: Partial<ResourceBag>): void {
  if (!cost) return;
  for (const k of Object.keys(cost) as ResourceKey[]) {
    bag[k] = Math.max(0, (bag[k] || 0) - (cost[k] || 0));
  }
}

export function hasDestiny(state: PersistentState, id: string): boolean {
  return state.destinyUnlocked.includes(id);
}

export function getSurvivorLevel(state: PersistentState, id: SurvivorId): number {
  const found = state.survivors.find((s) => s.id === id);
  return found && found.unlocked ? found.level : 0;
}

export function getTitleTotals(state: PersistentState) {
  const t = TITLE_MAP[state.activeTitleId];
  return {
    hpBonus: t?.hpBonus || 0,
    meleeBonus: t?.meleeBonus || 0,
    rangedBonus: t?.rangedBonus || 0,
    raftSpeedBonus: t?.raftSpeedBonus || 0,
  };
}

export function getRelicTotals(state: PersistentState) {
  let hpBonus = 0;
  let staminaBonus = 0;
  let meleeBonus = 0;
  let rangedBonus = 0;
  let damageReduction = 0;
  let hpRegen = 0;
  let speedBonus = 0;
  let raftSpeedBonus = 0;
  let gatherBonus = 0;
  let turretBonus = 0;
  let healBonus = 0;
  let hasSZS = false;

  for (const id of state.equippedRelics) {
    const r = RELIC_MAP[id];
    if (!r) continue;
    if (r.rank === 'SZS') hasSZS = true;
    hpBonus += r.hpBonus || 0;
    staminaBonus += r.staminaBonus || 0;
    meleeBonus += r.meleeBonus || 0;
    rangedBonus += r.rangedBonus || 0;
    damageReduction += r.damageReduction || 0;
    hpRegen += r.hpRegen || 0;
    speedBonus += r.speedBonus || 0;
    raftSpeedBonus += r.raftSpeedBonus || 0;
    gatherBonus += r.gatherBonus || 0;
    turretBonus += r.turretBonus || 0;
    healBonus += r.healBonus || 0;
  }

  return {
    hpBonus,
    staminaBonus,
    meleeBonus,
    rangedBonus,
    damageReduction: computeSoftCappedDefenseReduction(damageReduction),
    hpRegen: computeSoftCappedRegen(hpRegen),
    speedBonus: Math.min(0.14, speedBonus),
    raftSpeedBonus: Math.min(0.2, raftSpeedBonus),
    gatherBonus: Math.min(2, gatherBonus),
    turretBonus: Math.min(0.18, turretBonus),
    healBonus: Math.min(0.18, healBonus),
    hasSZS,
  };
}

export function getMaxRelicSlots(state: Pick<PersistentState, 'relicSecondSlotUnlocked'>): number {
  return state.relicSecondSlotUnlocked ? 2 : 1;
}

export function computeRaftMaxHp(state: PersistentState): number {
  let maxHp = 200 + (state.raft.level - 1) * 115;
  if (state.raft.level >= 7) maxHp += 320; // Warship conversion bonus
  if ((state.raft.shieldLevel || 0) > 0) maxHp += (state.raft.shieldLevel || 0) * 95;
  if (hasDestiny(state, 'naval_t2')) maxHp += DESTINY_MODIFIERS.naval_t2_raftHp;
  if (hasDestiny(state, 'naval_master')) maxHp += DESTINY_MODIFIERS.naval_master_raftHp;
  if (state.clan.founded && state.clan.perks.includes('perk_casco')) maxHp += 80;
  if (state.clan.founded && (state.clan.bastionTier || 0) > 0) {
    maxHp += Math.min(5, state.clan.bastionTier || 0) * 35;
  }
  if (hasWarshipPassive(state, 'wp_blindaje_titanio')) maxHp += 180;
  if (state.warshipNuclearShield) maxHp += 260;
  maxHp += getShipModuleBonusTotals(state).hpBonus;
  if (state.ancientWeaponAwakened) maxHp += 520;
  return maxHp;
}

export function computeEffectiveMaxHp(state: PersistentState): number {
  let bonus = (state.level - 1) * 9;
  if (hasDestiny(state, 'abordaje_t2')) bonus += DESTINY_MODIFIERS.abordaje_t2_hp;
  if (hasDestiny(state, 'abordaje_t3')) bonus += DESTINY_MODIFIERS.abordaje_t3_hp;
  if (hasDestiny(state, 'abordaje_master')) bonus += DESTINY_MODIFIERS.abordaje_master_hp;
  bonus += getRelicTotals(state).hpBonus;
  bonus += getTitleTotals(state).hpBonus;
  bonus += (state.family?.children.length || 0) * 8;
  return 120 + bonus;
}

export function computeEffectiveMaxStamina(state: PersistentState): number {
  let bonus = (state.level - 1) * 4;
  if (hasDestiny(state, 'alquimia_t2')) bonus += DESTINY_MODIFIERS.alquimia_t2_stamina;
  bonus += getRelicTotals(state).staminaBonus;
  return 100 + bonus;
}

export function computeMeleeMultiplier(state: PersistentState): number {
  let mult = 1 + (state.level - 1) * 0.024;
  mult += getSurvivorLevel(state, 'vega') * 0.03;
  if (hasDestiny(state, 'abordaje_t2')) mult += DESTINY_MODIFIERS.abordaje_t2_melee;
  if (hasDestiny(state, 'abordaje_t4')) mult += DESTINY_MODIFIERS.abordaje_t4_melee;
  if (hasDestiny(state, 'abordaje_master')) mult += DESTINY_MODIFIERS.abordaje_master_melee;
  if (state.clan.founded && state.clan.perks.includes('perk_furia')) mult += 0.08;
  mult += getRelicTotals(state).meleeBonus;
  mult += getTitleTotals(state).meleeBonus;
  mult += getShipModuleBonusTotals(state).playerDmgBonus;
  mult += getHakiBonuses(state).dmgBonus;
  if (state.ancientWeaponAwakened) mult += 0.12;
  return computeSoftCappedOffenseMultiplier(mult);
}

export function computeRangedMultiplier(state: PersistentState): number {
  let mult = 1 + (state.level - 1) * 0.024;
  mult += getSurvivorLevel(state, 'vega') * 0.03;
  if (hasDestiny(state, 'balistica_t2')) mult += DESTINY_MODIFIERS.balistica_t2_ranged;
  if (hasDestiny(state, 'balistica_t4')) mult += DESTINY_MODIFIERS.balistica_t4_ranged;
  if (hasDestiny(state, 'balistica_master')) mult += DESTINY_MODIFIERS.balistica_master_ranged;
  if (state.clan.founded && state.clan.perks.includes('perk_furia')) mult += 0.08;
  mult += getRelicTotals(state).rangedBonus;
  mult += getTitleTotals(state).rangedBonus;
  mult += getShipModuleBonusTotals(state).playerDmgBonus;
  mult += getHakiBonuses(state).dmgBonus;
  if (state.ancientWeaponAwakened) mult += 0.12;
  return computeSoftCappedOffenseMultiplier(mult);
}

export function computeRaftSpeed(state: PersistentState): number {
  let spd = 145 + (state.raft.engineLevel - 1) * 28;
  if (state.raft.level >= 7) spd *= 1.2;
  spd *= 1 + getSurvivorLevel(state, 'vega') * 0.05 + getSurvivorLevel(state, 'jinbo') * 0.04;
  if (hasDestiny(state, 'naval_t2')) spd *= 1 + DESTINY_MODIFIERS.naval_t2_speed;
  if (state.craftedTech.includes('tech_ionico')) spd *= 1.25;
  if (hasWarshipPassive(state, 'wp_turbina_hidro')) spd *= 1.2;
  spd *= 1 + getRelicTotals(state).raftSpeedBonus + getTitleTotals(state).raftSpeedBonus;
  spd *= 1 + getShipModuleBonusTotals(state).speedBonusMult;
  if (state.ancientWeaponAwakened) spd *= 1.14;
  if (state.raft.damagedMode) spd *= 0.35;
  return spd;
}

export function canUnlockDestinyNode(state: PersistentState, nodeId: string): boolean {
  const node = DESTINY_MAP[nodeId];
  if (!node) return false;
  if (hasDestiny(state, nodeId)) return false;
  if (state.level < node.minLevel) return false;
  if (state.fame < node.fameCost) return false;
  if (!node.requires.every((req) => hasDestiny(state, req))) return false;
  return canAfford(state.resources, node.resourceCost);
}

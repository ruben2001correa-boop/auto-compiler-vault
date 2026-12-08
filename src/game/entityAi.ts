import type {
  AnimalEntity,
  CombatFaction,
  EnemyEntity,
  EnemyKind,
  IslandEntity,
  IslandFactionControl,
  NpcMoodState,
  PersistentState,
  PlayerEntity,
  RaftEntity,
  SurvivorDef,
  SurvivorState,
} from './types';
import { getShipModuleTierIndex, hasWarshipPassive } from './constants';
import { getCrewLevelScaling } from './destinyTree';
import { getIslandFactionControl, getIslandRadiusAtAngle, pointInIsland } from './worldGen';

export function getEnemyFaction(e: EnemyEntity): CombatFaction {
  if (e.kind === 'rev_raider' || e.kind === 'rev_commander') {
    return 'revolutionary';
  }
  if (
    e.kind === 'marine_patrol' ||
    e.kind === 'marine_captain' ||
    e.kind === 'marine_vice_admiral' ||
    e.kind === 'marine_admiral' ||
    e.kind === 'marine_fleet_admiral' ||
    e.kind === 'gov_agent'
  ) {
    return 'marina_gov';
  }
  if (e.kind === 'cross_guild_enforcer') {
    return 'cross_guild';
  }
  if (e.kind === 'bounty_hunter') {
    return 'bounty_hunter';
  }
  if (e.isBandit || e.isHacker) {
    return 'pirate';
  }
  return 'monster';
}

export function areFactionsHostile(
  a: CombatFaction,
  b: CombatFaction,
  _kindA?: EnemyKind,
  _kindB?: EnemyKind
): boolean {
  if (a === 'neutral' || b === 'neutral' || a === 'reporter' || b === 'reporter') return false;
  if (a === 'revolutionary' && (b === 'marina_gov' || b === 'pirate' || b === 'cross_guild')) return true;
  if (b === 'revolutionary' && (a === 'marina_gov' || a === 'pirate' || a === 'cross_guild')) return true;
  if (a === 'revolutionary' || b === 'revolutionary') return false;
  if (a === 'pirate' && (b === 'marina_gov' || b === 'bounty_hunter')) return true;
  if (b === 'pirate' && (a === 'marina_gov' || a === 'bounty_hunter')) return true;
  if (a === 'cross_guild' && b === 'marina_gov') return true;
  if (b === 'cross_guild' && a === 'marina_gov') return true;
  if (a === 'monster' && b !== 'monster') return true;
  if (b === 'monster' && a !== 'monster') return true;
  return false;
}

export function resolveIslandFactionAccessForEnemy(
  e: EnemyEntity,
  islands: IslandEntity[]
): { blocked: boolean; blockedByControl?: IslandFactionControl; island?: IslandEntity } {
  const faction = getEnemyFaction(e);
  if (e.isLeviathan && e.swallowTargetIslandId) {
    return { blocked: false };
  }
  for (const isl of islands) {
    const dx = e.x - isl.x;
    const dy = e.y - isl.y;
    const dist = Math.hypot(dx, dy);
    if (dist > isl.radius * 1.25 + e.radius + 14) continue;
    const control = getIslandFactionControl(isl);
    if (control === 'wild') continue;

    // Neutral safe zones & Revolutionary strongholds deter hostile pirates/Marina from fighting inside
    const shouldBlock =
      control === 'neutral_safe' ||
      (control === 'revolutionary' && (faction === 'marina_gov' || faction === 'pirate')) ||
      (control === 'marina_gov' && (faction === 'pirate' || faction === 'cross_guild')) ||
      (control === 'pirate' && faction === 'marina_gov') ||
      (control === 'cross_guild' && faction === 'marina_gov');

    if (!shouldBlock) continue;
    const edgeR = getIslandRadiusAtAngle(isl, dx, dy) + e.radius + 10;
    if (dist < edgeR) {
      const safeDist = Math.max(0.001, dist);
      e.x = isl.x + (dx / safeDist) * edgeR;
      e.y = isl.y + (dy / safeDist) * edgeR;
      return { blocked: true, blockedByControl: control, island: isl };
    }
  }
  return { blocked: false };
}

export function findHostileFactionEnemyTarget(
  e: EnemyEntity,
  allEnemies: EnemyEntity[],
  islands: IslandEntity[],
  maxRange = 420
): EnemyEntity | null {
  const myFaction = getEnemyFaction(e);
  if (myFaction === 'neutral') return null;
  if (e.isLeviathan && !e.provoked) return null;

  let best: EnemyEntity | null = null;
  let bestDistSq = maxRange * maxRange;

  for (let i = 0; i < allEnemies.length; i++) {
    const other = allEnemies[i];
    if (other.id === e.id || other.hp <= 0) continue;
    if (other.isLeviathan && !other.provoked) continue;

    // Fast distance-squared bound BEFORE faction/island checks
    const dx = other.x - e.x;
    const dy = other.y - e.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= bestDistSq) continue;

    const otherFaction = getEnemyFaction(other);
    if (!areFactionsHostile(myFaction, otherFaction, e.kind, other.kind)) continue;

    // Respect territorial tether if enemy has one
    if (
      typeof e.homeX === 'number' &&
      typeof e.homeY === 'number' &&
      typeof e.territoryRadius === 'number'
    ) {
      const tdx = other.x - e.homeX;
      const tdy = other.y - e.homeY;
      if (tdx * tdx + tdy * tdy > e.territoryRadius * e.territoryRadius) {
        continue;
      }
    }

    // Never target entities standing inside a neutral safe zone island
    let otherInSafe = false;
    for (let k = 0; k < islands.length; k++) {
      const isl = islands[k];
      if (getIslandFactionControl(isl) === 'neutral_safe' && pointInIsland(other.x, other.y, isl)) {
        otherInSafe = true;
        break;
      }
    }
    if (otherInSafe) continue;

    bestDistSq = d2;
    best = other;
  }
  return best;
}

export interface CrewHumanAiDecision {
  targetIndex: number;
  dmgMult: number;
  cdMult: number;
  tacticalCallout?: string;
}

export interface EnemySteeringOutput {
  targetX: number;
  targetY: number;
  speedMult: number;
  barkText?: string;
  barkColor?: string;
}

export function getEnemyObservationRadius(
  e: EnemyEntity,
  options: {
    weather: string;
    stealthActive: boolean;
    inShelter?: boolean;
  }
): number {
  let baseVision =
    e.visionRadius ??
    (e.isBoss ||
    e.isSemiBoss ||
    e.kind === 'gov_agent' ||
    e.kind === 'marine_captain' ||
    e.kind === 'marine_vice_admiral' ||
    e.kind === 'marine_admiral' ||
    e.kind === 'marine_fleet_admiral'
      ? 410
      : e.isBandit || e.isHacker || e.kind === 'marine_patrol'
        ? 340
        : 295);

  if (options.weather === 'niebla') baseVision *= 0.62;
  else if (options.weather === 'tormenta') baseVision *= 0.72;
  if (options.stealthActive) baseVision *= 0.45;
  if (options.inShelter) baseVision *= 0.4;
  return Math.max(95, Math.round(baseVision));
}

export function evaluateEnemyAwareness(
  e: EnemyEntity,
  pl: PlayerEntity,
  islands: IslandEntity[],
  dt: number,
  options: {
    weather: string;
    stealthActive: boolean;
    warActive: boolean;
    hasEnemyTarget: boolean;
    hasVisualSectorSpot?: boolean;
  }
): { detected: boolean; viaAntenna: boolean } {
  const faction = getEnemyFaction(e);
  // Ejército del Alba Libre never treats the player as a target
  if (faction === 'revolutionary') {
    e.provoked = false;
    e.alerted = false;
    e.alertTimer = 0;
    return { detected: false, viaAntenna: false };
  }

  // Always aware when engaged with another hostile faction, mission objective, war wave, or provoked
  if (options.hasEnemyTarget || e.storyMissionId || options.warActive || e.provoked) {
    e.alerted = true;
    e.alertTimer = 14;
    return { detected: true, viaAntenna: false };
  }

  // Decay existing alert memory when out of sight
  e.alertTimer = Math.max(0, (e.alertTimer || 0) - dt);

  const plDx = pl.x - e.x;
  const plDy = pl.y - e.y;
  const distToPlSq = plDx * plDx + plDy * plDy;
  const baseVision = getEnemyObservationRadius(e, {
    weather: options.weather,
    stealthActive: options.stealthActive,
    inShelter: pl.inShelter,
  });

  // 1. Direct line-of-sight vision detection inside enemy observation circle
  if (distToPlSq <= baseVision * baseVision) {
    e.alerted = true;
    e.alertTimer = 12;
    return { detected: true, viaAntenna: false };
  }

  // 2. Destructible Enemy Antenna Sector Broadcast:
  // ONLY relays coordinates if at least one hostile lookout on the island visually spotted the player first!
  let antennaDetect = false;
  if (!options.stealthActive && options.hasVisualSectorSpot) {
    const plAntMaxSq = 1050 * 1050;
    const enAntMaxSq = 1450 * 1450;
    for (let ii = 0; ii < islands.length; ii++) {
      const isl = islands[ii];
      const idx = isl.x - pl.x;
      const idy = isl.y - pl.y;
      const islMax = isl.radius + 1350;
      if (idx * idx + idy * idy > islMax * islMax) continue;
      for (let ni = 0; ni < isl.nodes.length; ni++) {
        const node = isl.nodes[ni];
        if (node.kind === 'radio_tower' && node.isEnemyAntenna && !node.depleted) {
          const pdx = pl.x - node.x;
          const pdy = pl.y - node.y;
          if (pdx * pdx + pdy * pdy <= plAntMaxSq) {
            const edx = e.x - node.x;
            const edy = e.y - node.y;
            if (edx * edx + edy * edy <= enAntMaxSq) {
              antennaDetect = true;
              break;
            }
          }
        }
      }
      if (antennaDetect) break;
    }
  }

  if (antennaDetect) {
    e.alerted = true;
    e.alertTimer = Math.max(e.alertTimer || 0, 7);
    return { detected: true, viaAntenna: true };
  }

  const alertVis = baseVision * 1.45;
  if ((e.alertTimer || 0) > 0 && distToPlSq < alertVis * alertVis) {
    e.alerted = true;
    return { detected: true, viaAntenna: false };
  }

  e.alerted = false;
  return { detected: false, viaAntenna: false };
}

export interface WildlifeSteeringOutput {
  vx: number;
  vy: number;
  gaitMult: number;
}

const PIRATE_BARKS = {
  engage: [
    '¡Abran fuego sobre esa balsa!',
    '¡Nada personal, capitán: necesitamos comida y madera!',
    '¡Rodeen el casco por ambos flancos!',
    '¡Si no te hundes hoy, nos darás tu chatarra!',
    '¡Cuidado, ese loco viene armado!',
  ],
  flank: [
    '¡Cúbreme mientras flanqueo la cubierta!',
    '¡No te quedes quieto, muévete en zigzag!',
    '¡Lo tengo en la mira desde estribor!',
  ],
  flee: [
    '¡Retirada! ¡Este capitán está completamente loco!',
    '¡Demasiado daño, retrocedan!',
    '¡No vale la pena morir por unas tablas!',
  ],
  thiefFlee: [
    '¡Ya tengo el botín, nos vemos en la bruma!',
    '¡Corre, corre antes de que dispare el cañón!',
  ],
  boss: [
    '¡Soy el azote de estas cenizas! ¡Nadie cruza mi sector sin pagar!',
    '¡Mis hombres tienen hambre y tu navío será nuestra cena!',
    '¡Fuego a discreción! ¡Partan ese timón en dos!',
  ],
  hacker: [
    '¡Inyectando virus en tus torretas y radio naval!',
    '¡Tu energía y oro ahora pasan a mi servidor pirata!',
    '¡Firewall roto! ¡Apagando sistemas del buque!',
  ],
  zombie: [
    'Grrrhh... ¡carne fresca!',
    '¡Braaaains... sal y sangre!',
    'Raaagh... ¡no huyas del muelle maldito!',
  ],
  abyssal: [
    '¡Las fosas profundas reclaman tu casco!',
    '¡Ningún mortal regresa de la penumbra abisal!',
    '¡Siente el peso de diez mil brazas!',
  ],
  marina: [
    '¡Alto en nombre de La Marina! ¡Muestra tu bandera y ríndete!',
    '¡Tu recompensa está confirmada! ¡Fuego de intercepción!',
    '¡Puesto de control activado! ¡No pasarás este estrecho!',
  ],
  gobierno: [
    '¡Orden directa del Gobierno Mundial: eliminar objetivo prioritario!',
    '¡Violaste los decretos del Consejo! ¡Nadie escapa de nuestra sombra!',
    '¡Agentes de élite desplegados! ¡Confisquen todo rastro antiguo!',
  ],
  crossGuild: [
    '¡El Consorcio Cruzado paga por tu cabeza! ¡No habrá piedad!',
    '¡Aquí los cazadores ponemos precio hasta a los Almirantes!',
    '¡Cobra el contrato antes de que huya en ese navío!',
  ],
  bountyHunter: [
    '¡Con esa recompensa que llevas, hoy me retiro rico!',
    '¡Un Supernova más para el tablón de cazarrecompensas!',
    '¡No te muevas, tu cartel vale millones!',
  ],
  revolutionary: [
    '¡Por el Ejército del Alba Libre! ¡Liberaremos este mar!',
    '¡Fuera corsarios y patrullas de La Marina de estas rutas!',
    '¡El viento del Alba barre a tiranos y saqueadores!',
  ],
};

const CREW_CALLOUTS = {
  thief: [
    '¡Ojo, un ladrón intenta llevarse nuestros suministros!',
    '¡Intercepten a ese saqueador antes de que salte al agua!',
  ],
  gunner: [
    '¡Tirador pirata flanqueando! ¡Lo tengo fijado!',
    '¡Cuidado con las balas desde estribor!',
  ],
  boarder: [
    '¡Piratas intentando abordar la cubierta!',
    '¡Defiendan el timón, vienen encima!',
  ],
  hacker: [
    '¡Alerta! ¡Un Hacker enemigo intenta sabotear nuestras torretas!',
    '¡Bajen a ese cibercorsario antes de que drene el oro!',
  ],
  zombie: [
    '¡Zombis de cubierta saliendo de la costa! ¡Disparen!',
    '¡No dejen que esos muertos vivientes suban a bordo!',
  ],
  monster: [
    '¡Bestia abisal en el agua! ¡Apuntando!',
    '¡Fuego sobre ese depredador antes de que golpee el casco!',
  ],
};

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * IA HUMANA (Tripulación): Evalúa prioridad táctica de blancos, moral emocional y avisos de combate.
 */
export function evaluateCrewHumanAi(
  sv: SurvivorState,
  def: SurvivorDef,
  npcMood: NpcMoodState | undefined,
  enemies: EnemyEntity[],
  raft: RaftEntity,
  halfRaft: number,
  state?: PersistentState
): CrewHumanAiDecision {
  const mood = npcMood?.mood || 'equilibrio';
  let dmgMult = 1;
  let cdMult = 1;

  if (mood === 'enojo') {
    dmgMult = 1.12;
    cdMult = 0.92;
  } else if (mood === 'orgullo') {
    dmgMult = 1.08;
    cdMult = 0.95;
  } else if (mood === 'felicidad') {
    dmgMult = 1.06;
    cdMult = 0.96;
  } else if (mood === 'soberbia') {
    dmgMult = 1.1;
    cdMult = 0.96;
  } else if (mood === 'tristeza') {
    dmgMult = 0.88;
    cdMult = 1.12;
  } else if (mood === 'cansancio') {
    dmgMult = 0.85;
    cdMult = 1.16;
  }

  // Progressive role-based crew scaling: weak/novice at Lv.1, scaling steadily by stars & level
  const scaling = getCrewLevelScaling(def, sv.level || 1);
  dmgMult *= scaling.effectiveDmg / Math.max(1, def.attackDmg);
  cdMult *= scaling.effectiveCd / Math.max(0.25, def.attackCd);

  const affinityBonus = Math.max(-0.06, Math.min(0.1, (npcMood?.affinity || 0) * 0.0015));
  dmgMult += affinityBonus;

  if (state?.haki?.unlocked) {
    dmgMult *= 1.06;
  }
  const flagLv = getShipModuleTierIndex(state?.shipModules?.bandera);
  if (flagLv > 0) {
    dmgMult *= 1 + flagLv * 0.04;
  }

  if (state && hasWarshipPassive(state, 'wp_cubierta_tripulacion')) {
    dmgMult *= 1.12;
    cdMult *= 0.88;
  }

  const reach = scaling.effectiveRange + halfRaft * 0.45;
  let bestIdx = -1;
  let bestScore = -Infinity;
  let calloutKind: keyof typeof CREW_CALLOUTS | null = null;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.isLeviathan && !e.provoked) continue;
    if (getEnemyFaction(e) === 'revolutionary' && !e.provoked) continue;
    const dist = Math.hypot(e.x - raft.x, e.y - raft.y);
    if (dist > reach) continue;

    let priority = 200 - dist * 0.45;
    if (e.isThief && (e.stolenBag || e.stealProgress > 0)) {
      priority += 280;
    } else if (e.isHacker) {
      priority += 245;
    } else if (e.boardedRaft) {
      priority += 210;
    } else if (e.kind === 'bandit_gunner') {
      priority += 140;
    } else if (e.isBoss) {
      priority += 175;
    } else if (e.isSemiBoss) {
      priority += 155;
    } else if (e.isZombie) {
      priority += 120;
    } else if (e.isLargeMonster) {
      priority += 110;
    }
    if (e.hp / Math.max(1, e.maxHp) < 0.35) {
      priority += 60;
    }

    if (priority > bestScore) {
      bestScore = priority;
      bestIdx = i;
      if (e.isThief) calloutKind = 'thief';
      else if (e.isHacker) calloutKind = 'hacker';
      else if (e.isZombie) calloutKind = 'zombie';
      else if (e.kind === 'bandit_gunner') calloutKind = 'gunner';
      else if (e.boardedRaft || e.isBandit) calloutKind = 'boarder';
      else calloutKind = 'monster';
    }
  }

  const tacticalCallout =
    bestIdx >= 0 && calloutKind && Math.random() < 0.14 ? pick(CREW_CALLOUTS[calloutKind]) : undefined;

  return {
    targetIndex: bestIdx,
    dmgMult,
    cdMult,
    tacticalCallout,
  };
}

/**
 * IA HUMANA (Piratas, Bandidos, Hackers & Zombis)
 */
export function computePirateHumanAi(
  e: EnemyEntity,
  dt: number,
  ctx: {
    pl: PlayerEntity;
    targetPos?: { x: number; y: number } | null;
    raft: RaftEntity;
    halfRaft: number;
    protectedNow: boolean;
    allEnemies: EnemyEntity[];
    state: PersistentState;
    worldTime: number;
    nearbyAlliesHint?: number;
  }
): EnemySteeringOutput {
  e.aiTimer = Math.max(0, (e.aiTimer || 0) - dt);
  e.aiBarkCd = Math.max(0, (e.aiBarkCd || 0) - dt);
  if (!e.strafeDir) {
    e.strafeDir = e.id % 2 === 0 ? 1 : -1;
  }
  if (e.aiTimer <= 0) {
    e.aiTimer = 1.6 + Math.random() * 1.8;
    if (Math.random() < 0.55) e.strafeDir *= -1;
  }

  const { pl, targetPos, raft, halfRaft, protectedNow, allEnemies, state } = ctx;
  const focusX = targetPos ? targetPos.x : pl.x;
  const focusY = targetPos ? targetPos.y : pl.y;
  const fdx = focusX - e.x;
  const fdy = focusY - e.y;
  const distToPlSq = fdx * fdx + fdy * fdy;
  const distToPl = Math.sqrt(distToPlSq) || 1;
  const hpRatio = e.hp / Math.max(1, e.maxHp);
  let nearbyAllies = 0;
  if (typeof ctx.nearbyAlliesHint === 'number') {
    nearbyAllies = ctx.nearbyAlliesHint;
  } else {
    for (let i = 0; i < allEnemies.length; i++) {
      const other = allEnemies[i];
      if (other.id === e.id || !(other.isBandit || other.isZombie || other.isHacker)) continue;
      const adx = other.x - e.x;
      const ady = other.y - e.y;
      if (adx * adx + ady * ady < 67600) {
        nearbyAllies += 1;
        if (nearbyAllies >= 3) break;
      }
    }
  }

  let barkText: string | undefined;
  let barkColor = '#fca5a5';

  // Territorial boundary check for bosses/semi-bosses: never pursue outside home territory
  if (
    typeof e.homeX === 'number' &&
    typeof e.homeY === 'number' &&
    typeof e.territoryRadius === 'number' &&
    !e.bountyId &&
    !e.storyMissionId
  ) {
    const hdx = focusX - e.homeX;
    const hdy = focusY - e.homeY;
    if (hdx * hdx + hdy * hdy > e.territoryRadius * e.territoryRadius) {
      e.aiState = 'patrol';
      const patAng = ctx.worldTime * 0.55 + e.id * 1.1;
      const patR = e.territoryRadius * 0.42;
      return {
        targetX: e.homeX + Math.cos(patAng) * patR,
        targetY: e.homeY + Math.sin(patAng) * patR,
        speedMult: 0.62,
      };
    }
  }

  // 1. Stealth/Shelter/SafeZone deterrence (applies when pursuing hidden player, not enemy faction targets)
  if (!targetPos && protectedNow && !e.isBoss) {
    e.aiState = 'flee';
    e.stealProgress = 0;
    return {
      targetX: e.x + (e.x - pl.x),
      targetY: e.y + (e.y - pl.y),
      speedMult: 0.95,
    };
  }

  // Marina & Gobierno Mundial AI: tactical intercept, flank, Soru dashes and Admiral spacing
  if (
    e.kind === 'marine_patrol' ||
    e.kind === 'marine_captain' ||
    e.kind === 'marine_vice_admiral' ||
    e.kind === 'marine_admiral' ||
    e.kind === 'marine_fleet_admiral' ||
    e.kind === 'gov_agent'
  ) {
    const isGov = e.kind === 'gov_agent';
    const isAdmiral =
      e.kind === 'marine_admiral' || e.kind === 'marine_fleet_admiral';
    const isHighRank =
      e.kind === 'marine_vice_admiral' || isAdmiral;
    if (e.aiBarkCd <= 0 && distToPl < 380 && Math.random() < 0.24) {
      e.aiBarkCd = 9.5;
      barkText = pick(isGov ? PIRATE_BARKS.gobierno : PIRATE_BARKS.marina);
      barkColor = isGov ? '#e2e8f0' : isAdmiral ? '#fde047' : '#60a5fa';
    }
    const ang = Math.atan2(focusY - e.y, focusX - e.x);
    const tangent = ang + (Math.PI / 2) * e.strafeDir;
    if (isGov) {
      // CP-style Soru zig-zag burst
      const soruBurst = Math.sin(ctx.worldTime * 5.2 + e.id) > 0.72 ? 1.48 : 1.18;
      const weave = distToPl > 95 ? Math.sin(ctx.worldTime * 4.6 + e.id) * 72 : 0;
      return {
        targetX: focusX + Math.cos(tangent) * weave,
        targetY: focusY + Math.sin(tangent) * weave,
        speedMult: soruBurst,
        barkText,
        barkColor,
      };
    }
    if (isAdmiral && distToPl < 210 && distToPl > 125) {
      // Admirals hold elemental firing orbit before closing in
      return {
        targetX: e.x + Math.cos(tangent) * 145,
        targetY: e.y + Math.sin(tangent) * 145,
        speedMult: 1.16,
        barkText,
        barkColor,
      };
    }
    if (distToPl < 220) {
      return {
        targetX: e.x + Math.cos(tangent) * 120 + Math.cos(ang) * 48,
        targetY: e.y + Math.sin(tangent) * 120 + Math.sin(ang) * 48,
        speedMult: isHighRank ? 1.22 : e.kind === 'marine_captain' ? 1.14 : 1.0,
        barkText,
        barkColor,
      };
    }
    return {
      targetX: focusX + Math.cos(tangent) * 60,
      targetY: focusY + Math.sin(tangent) * 60,
      speedMult: isHighRank ? 1.16 : 1.08,
      barkText,
      barkColor,
    };
  }

  // Ejército del Alba Libre AI: pursues pirates, Marina & Cross Guild; strictly neutral/friendly toward player
  if (e.kind === 'rev_raider' || e.kind === 'rev_commander') {
    e.provoked = false;
    if (targetPos) {
      if (e.aiBarkCd <= 0 && Math.random() < 0.28) {
        e.aiBarkCd = 8.5;
        barkText = pick(PIRATE_BARKS.revolutionary);
        barkColor = '#34d399';
      }
      const ang = Math.atan2(targetPos.y - e.y, targetPos.x - e.x);
      const tangent = ang + (Math.PI / 2) * e.strafeDir;
      const weave = distToPl > 90 ? Math.sin(ctx.worldTime * 4.1 + e.id) * 48 : 0;
      return {
        targetX: targetPos.x + Math.cos(tangent) * weave,
        targetY: targetPos.y + Math.sin(tangent) * weave,
        speedMult: e.kind === 'rev_commander' ? 1.26 : 1.18,
        barkText,
        barkColor,
      };
    }
    e.aiState = 'patrol';
    const sweepAng = ctx.worldTime * 0.52 + e.id * 1.1;
    return {
      targetX: raft.x + Math.cos(sweepAng) * 280,
      targetY: raft.y + Math.sin(sweepAng) * 280,
      speedMult: 0.78,
    };
  }

  // Cross Guild Enforcers & Bounty Hunters: disciplined flank + ruthless pursuit on high bounty
  if (e.kind === 'cross_guild_enforcer' || e.kind === 'bounty_hunter') {
    const isCG = e.kind === 'cross_guild_enforcer';
    if (e.aiBarkCd <= 0 && distToPl < 380 && Math.random() < 0.24) {
      e.aiBarkCd = 9.5;
      barkText = pick(isCG ? PIRATE_BARKS.crossGuild : PIRATE_BARKS.bountyHunter);
      barkColor = isCG ? '#f43f5e' : '#fbbf24';
    }
    const ang = Math.atan2(focusY - e.y, focusX - e.x);
    const tangent = ang + (Math.PI / 2) * e.strafeDir;
    const weave = distToPl > 95 ? Math.sin(ctx.worldTime * 3.8 + e.id) * 64 : 0;
    return {
      targetX: focusX + Math.cos(tangent) * weave,
      targetY: focusY + Math.sin(tangent) * weave,
      speedMult: isCG ? 1.18 : 1.12,
      barkText,
      barkColor,
    };
  }

  // Abyssal Knights, Wardens & Arch-Necromancers: relentless pressure + flanking + ranged magic/bones
  if (
    e.kind === 'abysmal_knight' ||
    e.kind === 'abysmal_warden' ||
    e.kind === 'abysmal_necromancer'
  ) {
    if (e.aiBarkCd <= 0 && distToPl < 360 && Math.random() < 0.25) {
      e.aiBarkCd = 10;
      barkText = pick(PIRATE_BARKS.abyssal);
      barkColor = e.kind === 'abysmal_necromancer' ? '#c084fc' : '#22d3ee';
    }
    const ang = Math.atan2(pl.y - e.y, pl.x - e.x);
    const tangent = ang + (Math.PI / 2) * e.strafeDir;
    if (e.kind === 'abysmal_necromancer' && distToPl < 250) {
      return {
        targetX: e.x + Math.cos(tangent) * 140 - Math.cos(ang) * 40,
        targetY: e.y + Math.sin(tangent) * 140 - Math.sin(ang) * 40,
        speedMult: 0.96,
        barkText,
        barkColor,
      };
    }
    const weave = distToPl > 85 ? Math.sin(ctx.worldTime * 3.4 + e.id) * 55 : 0;
    return {
      targetX: pl.x + Math.cos(ang + Math.PI / 2) * weave,
      targetY: pl.y + Math.sin(ang + Math.PI / 2) * weave,
      speedMult: e.kind === 'abysmal_knight' ? 1.16 : 1.04,
      barkText,
      barkColor,
    };
  }

  // Zombie AI: Relentless horde shambling or charging (spitters keep mid distance)
  if (e.isZombie) {
    if (e.aiBarkCd <= 0 && distToPl < 300 && Math.random() < 0.18) {
      e.aiBarkCd = 11;
      barkText = pick(PIRATE_BARKS.zombie);
      barkColor = '#84cc16';
    }
    if (e.kind === 'zombie_spitter' && distToPl > 130 && distToPl < 280) {
      const ang = Math.atan2(pl.y - e.y, pl.x - e.x);
      const tang = ang + (Math.PI / 2) * e.strafeDir;
      return {
        targetX: e.x + Math.cos(tang) * 100,
        targetY: e.y + Math.sin(tang) * 100,
        speedMult: 0.85,
        barkText,
        barkColor,
      };
    }
    return {
      targetX: pl.x,
      targetY: pl.y,
      speedMult: e.kind === 'zombie_brute' ? 0.92 : 1.08,
      barkText,
      barkColor,
    };
  }

  // Hacker AI: Jammer & Siphoner kite around the ship at mid-range to disrupt turrets/drain resources
  if (e.isHacker) {
    if (e.aiBarkCd <= 0 && distToPl < 360 && Math.random() < 0.25) {
      e.aiBarkCd = 10;
      barkText = pick(PIRATE_BARKS.hacker);
      barkColor = '#22d3ee';
    }
    const angToRaft = Math.atan2(raft.y - e.y, raft.x - e.x);
    const tang = angToRaft + (Math.PI / 2) * e.strafeDir;
    const distRaft = Math.hypot(raft.x - e.x, raft.y - e.y);
    if (e.kind === 'hacker_siphoner' && distRaft > 180) {
      return {
        targetX: raft.x + Math.cos(tang) * 70,
        targetY: raft.y + Math.sin(tang) * 70,
        speedMult: 1.15,
        barkText,
        barkColor,
      };
    }
    if (distToPl < 250) {
      return {
        targetX: e.x + Math.cos(tang) * 135 - Math.cos(angToRaft) * 50,
        targetY: e.y + Math.sin(tang) * 135 - Math.sin(angToRaft) * 50,
        speedMult: 1.05,
        barkText,
        barkColor,
      };
    }
    return {
      targetX: pl.x + Math.cos(tang) * 90,
      targetY: pl.y + Math.sin(tang) * 90,
      speedMult: 1.06,
      barkText,
      barkColor,
    };
  }

  // 2. Thief carrying stolen goods sprints away
  if (e.isThief && e.stolenBag) {
    e.aiState = 'flee';
    if (e.aiBarkCd <= 0 && distToPl < 380) {
      e.aiBarkCd = 8;
      barkText = pick(PIRATE_BARKS.thiefFlee);
      barkColor = '#fbbf24';
    }
    return {
      targetX: e.x + (e.x - pl.x),
      targetY: e.y + (e.y - pl.y),
      speedMult: 1.32,
      barkText,
      barkColor,
    };
  }

  // 3. Low-HP human self-preservation retreat
  const captainScary = state.vitals?.mood === 'lokito' || state.vitals?.mood === 'soberbia';
  if (!e.isBoss && hpRatio < (captainScary ? 0.3 : 0.2) && nearbyAllies === 0 && distToPl < 240) {
    e.aiState = 'flee';
    if (e.aiBarkCd <= 0) {
      e.aiBarkCd = 9;
      barkText = pick(PIRATE_BARKS.flee);
      barkColor = '#fb923c';
    }
    return {
      targetX: e.x + (e.x - pl.x),
      targetY: e.y + (e.y - pl.y),
      speedMult: 1.15,
      barkText,
      barkColor,
    };
  }

  // 4. Ranged Gunner Human AI
  if (e.kind === 'bandit_gunner') {
    const angToPl = Math.atan2(focusY - e.y, focusX - e.x);
    const tangentAng = angToPl + (Math.PI / 2) * e.strafeDir;
    e.aiState = 'flank';

    if (e.aiBarkCd <= 0 && distToPl < 360 && Math.random() < 0.28) {
      e.aiBarkCd = 11;
      barkText = pick(PIRATE_BARKS.flank);
    }

    if (distToPl < 145) {
      return {
        targetX: e.x - Math.cos(angToPl) * 140 + Math.cos(tangentAng) * 75,
        targetY: e.y - Math.sin(angToPl) * 140 + Math.sin(tangentAng) * 75,
        speedMult: 1.08,
        barkText,
        barkColor,
      };
    }
    if (distToPl <= 275) {
      return {
        targetX: e.x + Math.cos(tangentAng) * 120,
        targetY: e.y + Math.sin(tangentAng) * 120,
        speedMult: 0.92,
        barkText,
        barkColor,
      };
    }
    return {
      targetX: focusX + Math.cos(tangentAng) * 85,
      targetY: focusY + Math.sin(tangentAng) * 85,
      speedMult: 1.04,
      barkText,
      barkColor,
    };
  }

  // 5. Thief approaching raft cargo
  if (e.isThief && !targetPos) {
    e.aiState = 'board';
    return {
      targetX: raft.x,
      targetY: raft.y,
      speedMult: 1.12,
    };
  }

  // 6. Melee Grunt & Pirate Boss
  e.aiState = distToPl < halfRaft + 80 ? 'board' : 'flank';
  const ang = Math.atan2(focusY - e.y, focusX - e.x);
  const weave = distToPl > 90 ? Math.sin(ctx.worldTime * 3.1 + e.id) * 58 : 0;
  const perp = ang + Math.PI / 2;
  const packBoost = 1 + Math.min(0.22, nearbyAllies * 0.08);

  if (e.aiBarkCd <= 0 && distToPl < 320 && Math.random() < 0.25) {
    e.aiBarkCd = 10 + Math.random() * 5;
    barkText = e.isBoss ? pick(PIRATE_BARKS.boss) : pick(PIRATE_BARKS.engage);
    barkColor = e.isBoss ? '#fbbf24' : '#fca5a5';
  }

  return {
    targetX: focusX + Math.cos(perp) * weave,
    targetY: focusY + Math.sin(perp) * weave,
    speedMult: packBoost,
    barkText,
    barkColor,
  };
}

/**
 * IA DE MONSTRUOS (Depredadores Marinos)
 */
export function computeSeaMonsterAi(
  e: EnemyEntity,
  dt: number,
  ctx: {
    pl: PlayerEntity;
    targetPos?: { x: number; y: number } | null;
    raft: RaftEntity;
    protectedNow: boolean;
    state: PersistentState;
    worldTime: number;
  }
): EnemySteeringOutput {
  e.aiTimer = Math.max(0, (e.aiTimer || 0) - dt);
  if (!e.strafeDir) {
    e.strafeDir = e.id % 2 === 0 ? 1 : -1;
  }

  const { pl, targetPos, raft, protectedNow, state, worldTime } = ctx;
  const focusX = targetPos ? targetPos.x : pl.x;
  const focusY = targetPos ? targetPos.y : pl.y;
  const distToPl = Math.hypot(focusX - e.x, focusY - e.y) || 1;
  const ang = Math.atan2(focusY - e.y, focusX - e.x);
  const tangent = ang + (Math.PI / 2) * e.strafeDir;

  // Territorial boundary check for abyssal bosses & semi-bosses: stay home and only attack trespassers
  if (
    typeof e.homeX === 'number' &&
    typeof e.homeY === 'number' &&
    typeof e.territoryRadius === 'number' &&
    !e.bountyId &&
    !e.storyMissionId
  ) {
    const plDistHome = Math.hypot(focusX - e.homeX, focusY - e.homeY);
    if (plDistHome > e.territoryRadius) {
      e.aiState = 'patrol';
      const patAng = worldTime * 0.48 + e.id * 1.3;
      const patR = e.territoryRadius * 0.45;
      return {
        targetX: e.homeX + Math.cos(patAng) * patR,
        targetY: e.homeY + Math.sin(patAng) * patR,
        speedMult: 0.58,
      };
    }
  }

  if (!targetPos && protectedNow && !e.isLeviathan) {
    e.aiState = 'flee';
    return {
      targetX: e.x + (e.x - pl.x),
      targetY: e.y + (e.y - pl.y),
      speedMult: 0.95,
    };
  }

  if (e.kind === 'shark') {
    const bloodFrenzy = state.hp / Math.max(1, state.maxHp) < 0.55 || raft.hp / Math.max(1, raft.maxHp) < 0.5;
    if (e.aiTimer <= 0) {
      if (e.aiState === 'lunge') {
        e.aiState = 'stalk';
        e.aiTimer = bloodFrenzy ? 1.2 : 2.1;
        e.strafeDir *= -1;
      } else if (distToPl < 280) {
        e.aiState = 'lunge';
        e.aiTimer = bloodFrenzy ? 1.75 : 1.35;
      } else {
        e.aiState = 'stalk';
        e.aiTimer = 1.6;
      }
    }

    if (e.aiState === 'lunge') {
      return {
        targetX: focusX,
        targetY: focusY,
        speedMult: bloodFrenzy ? 1.65 : 1.48,
      };
    }

    const orbitDist = 175;
    return {
      targetX: focusX - Math.cos(ang) * orbitDist + Math.cos(tangent) * 140,
      targetY: focusY - Math.sin(ang) * orbitDist + Math.sin(tangent) * 140,
      speedMult: bloodFrenzy ? 1.15 : 0.96,
    };
  }

  if (e.kind === 'kraken') {
    if (e.aiTimer <= 0) {
      e.aiState = e.aiState === 'lunge' ? 'flank' : 'lunge';
      e.aiTimer = e.aiState === 'lunge' ? 2.0 : 2.4;
    }
    if (e.aiState === 'lunge') {
      return {
        targetX: focusX,
        targetY: focusY,
        speedMult: 1.28,
      };
    }
    return {
      targetX: (targetPos ? focusX : raft.x) + Math.cos(tangent) * 145,
      targetY: (targetPos ? focusY : raft.y) + Math.sin(tangent) * 145,
      speedMult: 0.92,
    };
  }

  // Abyssal Semi-Bosses & Bosses steering patterns
  if (e.kind.startsWith('abysmal_')) {
    if (e.aiTimer <= 0) {
      e.aiState = e.aiState === 'lunge' ? 'flank' : 'lunge';
      e.aiTimer = e.aiState === 'lunge' ? 1.9 : 2.1;
      if (Math.random() < 0.5) e.strafeDir *= -1;
    }
    if (e.kind === 'abysmal_siren' || e.kind === 'abysmal_empress') {
      const orbitDist = e.kind === 'abysmal_empress' ? 235 : 185;
      return {
        targetX: focusX - Math.cos(ang) * orbitDist + Math.cos(tangent) * 150,
        targetY: focusY - Math.sin(ang) * orbitDist + Math.sin(tangent) * 150,
        speedMult: 1.06,
      };
    }
    if (e.kind === 'abysmal_eel' || e.kind === 'abysmal_angler') {
      const lunge = e.aiState === 'lunge';
      return {
        targetX: lunge ? focusX : focusX + Math.cos(tangent) * 165,
        targetY: lunge ? focusY : focusY + Math.sin(tangent) * 165,
        speedMult: lunge ? 1.48 : 1.05,
      };
    }
    if (e.kind === 'abysmal_behemoth' || e.kind === 'abysmal_golem') {
      return {
        targetX: focusX,
        targetY: focusY,
        speedMult: e.aiState === 'lunge' ? 1.25 : 0.92,
      };
    }
    // Hydra & Sovereign: multi-angle encirclement + aggressive surge
    return {
      targetX: focusX + Math.cos(tangent) * (e.aiState === 'lunge' ? 35 : 155),
      targetY: focusY + Math.sin(tangent) * (e.aiState === 'lunge' ? 35 : 155),
      speedMult: e.aiState === 'lunge' ? 1.32 : 1.04,
    };
  }

  // Proyecto N Procedural Island Monsters steering (packs, titans, multi-headed hydras & apex chimeras)
  if (
    e.kind === 'island_raptor' ||
    e.kind === 'magma_golem' ||
    e.kind === 'frost_yeti' ||
    e.kind === 'jungle_hydra' ||
    e.kind === 'sand_basilisk' ||
    e.kind === 'dna_chimera'
  ) {
    if (e.aiTimer <= 0) {
      e.aiState = e.aiState === 'lunge' ? 'flank' : 'lunge';
      e.aiTimer = e.aiState === 'lunge' ? 1.55 : 1.75;
      if (Math.random() < 0.5) e.strafeDir *= -1;
    }
    const isAgile = e.kind === 'island_raptor' || e.kind === 'sand_basilisk' || e.kind === 'dna_chimera';
    if (e.aiState === 'lunge') {
      return {
        targetX: focusX + Math.cos(tangent) * (isAgile ? 26 : 10),
        targetY: focusY + Math.sin(tangent) * (isAgile ? 26 : 10),
        speedMult: e.kind === 'island_raptor' ? 1.44 : e.kind === 'dna_chimera' ? 1.35 : 1.24,
      };
    }
    const orbitR = isAgile ? 135 : 90;
    return {
      targetX: focusX + Math.cos(tangent) * orbitR,
      targetY: focusY + Math.sin(tangent) * orbitR,
      speedMult: isAgile ? 1.12 : 0.94,
    };
  }

  e.aiState = Math.sin(worldTime * 2.4 + e.id) > 0.35 ? 'lunge' : 'stalk';
  const pulseMult = e.aiState === 'lunge' ? 1.24 : 0.84;
  const sway = Math.sin(worldTime * 3.0 + e.id) * 44;
  return {
    targetX: focusX + Math.cos(tangent) * sway,
    targetY: focusY + Math.sin(tangent) * sway,
    speedMult: pulseMult,
  };
}

/**
 * IA DE MONSTRUOS / FAUNA DE ISLA
 */
export function computeWildlifeMonsterAi(
  a: AnimalEntity,
  _isl: IslandEntity,
  dt: number,
  ctx: {
    pl: PlayerEntity;
    allAnimals: AnimalEntity[];
    stealthActive: boolean;
  }
): WildlifeSteeringOutput {
  a.aiTimer = Math.max(0, (a.aiTimer || 0) - dt);
  const { pl, allAnimals, stealthActive } = ctx;
  const distPl = Math.hypot(pl.x - a.x, pl.y - a.y) || 1;
  const ang = Math.atan2(pl.y - a.y, pl.x - a.x);

  if (!a.isWild) {
    if (!stealthActive && distPl < 72 && Math.hypot(pl.vx, pl.vy) > 95) {
      a.aiState = 'flee';
      return {
        vx: -Math.cos(ang) * 42,
        vy: -Math.sin(ang) * 42,
        gaitMult: 1.3,
      };
    }
    a.aiState = 'graze';
    a.wanderT -= dt;
    if (a.wanderT <= 0) {
      a.wanderT = 2 + Math.random() * 3.2;
      const wAng = Math.random() * Math.PI * 2;
      const spd = Math.random() < 0.62 ? 24 : 0;
      return {
        vx: Math.cos(wAng) * spd,
        vy: Math.sin(wAng) * spd,
        gaitMult: 1,
      };
    }
    return { vx: a.vx, vy: a.vy, gaitMult: 1 };
  }

  if (distPl < 170 && !pl.inShelter && !stealthActive) {
    if (a.kind === 'boar' || a.kind === 'frost_bear') {
      if (a.aiTimer <= 0) {
        a.aiState = a.aiState === 'charge' ? 'stalk' : 'charge';
        a.aiTimer = a.aiState === 'charge' ? 1.25 : 0.95;
      }
      const spd = a.aiState === 'charge' ? (a.kind === 'frost_bear' ? 108 : 116) : 50;
      return {
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        gaitMult: a.aiState === 'charge' ? 1.65 : 0.9,
      };
    }

    if (a.kind === 'wolf' || a.kind === 'jaguar' || a.kind === 'abyss_stalker') {
      let packMate = false;
      for (let i = 0; i < allAnimals.length; i++) {
        const other = allAnimals[i];
        if (other.id === a.id || other.kind !== a.kind) continue;
        const odx = other.x - a.x;
        const ody = other.y - a.y;
        if (odx * odx + ody * ody < 28900) {
          packMate = true;
          break;
        }
      }
      const flankSign = a.id % 2 === 0 ? 1 : -1;
      const flankAng = distPl > 55 ? ang + flankSign * (a.kind === 'jaguar' ? 0.52 : 0.42) : ang;
      const baseSpd = a.kind === 'jaguar' ? 104 : a.kind === 'abyss_stalker' ? 96 : 82;
      const spd = packMate ? baseSpd + 16 : baseSpd;
      a.aiState = 'charge';
      return {
        vx: Math.cos(flankAng) * spd,
        vy: Math.sin(flankAng) * spd,
        gaitMult: 1.45,
      };
    }

    if (a.kind === 'salamander' || a.kind === 'sand_drake') {
      if (a.aiTimer <= 0) {
        a.aiState = a.aiState === 'charge' ? 'stalk' : 'charge';
        a.aiTimer = 1.2;
      }
      const orbitSide = a.id % 2 === 0 ? 1 : -1;
      const steerAng = a.aiState === 'charge' ? ang : ang + orbitSide * 0.72;
      const spd = a.aiState === 'charge' ? 112 : 76;
      return {
        vx: Math.cos(steerAng) * spd,
        vy: Math.sin(steerAng) * spd,
        gaitMult: 1.35,
      };
    }

    a.aiState = 'stalk';
    return {
      vx: Math.cos(ang) * 78,
      vy: Math.sin(ang) * 78,
      gaitMult: 1.2,
    };
  }

  a.aiState = 'graze';
  a.wanderT -= dt;
  if (a.wanderT <= 0) {
    a.wanderT = 2 + Math.random() * 3;
    const wAng = Math.random() * Math.PI * 2;
    const spd = Math.random() < 0.65 ? 28 : 0;
    return {
      vx: Math.cos(wAng) * spd,
      vy: Math.sin(wAng) * spd,
      gaitMult: 1,
    };
  }
  return { vx: a.vx, vy: a.vy, gaitMult: 1 };
}

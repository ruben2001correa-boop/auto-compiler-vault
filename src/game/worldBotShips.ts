import { TtlLruCache } from './runtimeCache';
import { getRaftHalfSize, RESOURCE_LABELS } from './constants';
import { applyBotMarinaBountyImpact, syncBotDirectorPresenceStatuses } from './factionDirector';
import { buildBotSyncRecords, type RoomWorldSyncCoordinator } from './roomWorldSync';
import {
  findSafeStructureExit,
  isBotFortStructureKind,
  resolveSolidStructureCollision,
} from './structureSimulation';
import { resolveIslandBoundary } from './worldGen';
import type {
  BotPersonality,
  EnemyEntity,
  IslandEntity,
  IslandNode,
  IslandStructure,
  NewsArticle,
  PersistentState,
  PirateBotCaptain,
  ProjectileEntity,
  ResourceKey,
  RoomBotHitPayload,
  RoomBotSyncRecord,
  WeatherType,
  WorldBotShipEntity,
} from './types';

export function getDynamicActiveBotCap(state: PersistentState): number {
  const day = Math.max(1, state.dayCount || 1);
  const lv = Math.max(1, state.level || 1);
  if (day <= 2 && lv < 4) return 3;
  if (day <= 6 && lv < 10) return 4;
  return 5;
}

const BOT_SHIP_CLASS_BY_TIER: Record<PirateBotCaptain['tier'], { shipClass: string; raftLevel: number; hp: number }> = {
  novato: { shipClass: 'Goleta Veloz', raftLevel: 4, hp: 190 },
  supernova: { shipClass: 'Bergantín Pirata', raftLevel: 6, hp: 300 },
  guerrero_mar: { shipClass: 'Fragata Real del Corso', raftLevel: 7, hp: 390 },
  emperador: { shipClass: 'Acorazado Imperial', raftLevel: 8, hp: 480 },
  rey_pirata: { shipClass: 'Galeón Soberano', raftLevel: 10, hp: 640 },
};

const PERSONALITY_CYCLE: BotPersonality[] = [
  'temerario',
  'calculador',
  'mercader',
  'territorial',
  'ambicioso',
];

const PERSONALITY_BY_BOT_ID: Record<string, BotPersonality> = {
  'BOT-SABO-ALBA': 'calculador',
  'BOT-NEWG': 'territorial',
  'BOT-KAIDOO': 'temerario',
  'BOT-LINLIN': 'territorial',
  'BOT-SHANKOR': 'calculador',
  'BOT-TEACHO': 'ambicioso',
  'BOT-BUGGO': 'mercader',
  'BOT-LAWFORD': 'calculador',
  'BOT-KIDDO': 'temerario',
  'BOT-BONEY': 'ambicioso',
};

const SABO_VESSEL_TEMPLATE = {
  id: 'BOT-SABO-ALBA',
  name: 'Sabo (Alba Libre)',
  titleName: 'Hermano Jurado · 2º al Mando',
  roleLabel: 'Alba Libre',
  tier: 'emperador' as const,
  shipClass: 'Dragón Negro',
  raftLevel: 8,
  bounty: 602_000_000,
};

export interface WorldBotBuiltStructureEvent {
  shipId: string;
  shipName: string;
  islandId: string;
  islandName: string;
  structure: IslandStructure;
  upgraded?: boolean;
}

export interface ClanBotRosterEntry {
  id: string;
  name: string;
  tier: PirateBotCaptain['tier'];
  shipClass: string;
  onLand: boolean;
  islandName?: string;
  hp: number;
  maxHp: number;
  inClan: boolean;
  alliedWithPlayer: boolean;
}

export interface WorldBotStepResult {
  botShips: WorldBotShipEntity[];
  clanJoinedEvents: Array<{ botId: string; botName: string; clanTag: string }>;
  clanLeftEvents: Array<{ botId: string; botName: string }>;
  combatKillEvents: Array<{ botName: string; victimName: string; x: number; y: number }>;
  onePieceProgressGained: Array<{ botId: string; botName: string; progress: number }>;
  builtStructures: WorldBotBuiltStructureEvent[];
  playerHitEvents: Array<{ botId: string; botName: string; rawDmg: number; x: number; y: number }>;
  projectiles: ProjectileEntity[];
  cannonAlerts: Array<{ botId: string; botName: string; x: number; y: number }>;
  structureDamageEvents: Array<{
    botId: string;
    botName: string;
    structureId: string;
    structureKind: IslandStructure['kind'];
    islandId: string;
    islandName: string;
    destroyed: boolean;
    x: number;
    y: number;
  }>;
  marinaIncidentEvents: Array<{
    botId: string;
    botName: string;
    bountyDelta: number;
    newBounty: number;
    text?: string;
    article?: NewsArticle;
  }>;
  marinaNodeRaidEvents: Array<{
    botId: string;
    botName: string;
    islandId: string;
    islandName: string;
    node: IslandNode;
    dmg: number;
    destroyed: boolean;
  }>;
}

function getBotPersonality(botId: string, idx: number): BotPersonality {
  return PERSONALITY_BY_BOT_ID[botId] || PERSONALITY_CYCLE[idx % PERSONALITY_CYCLE.length];
}

function computeBotPowerScore(ship: WorldBotShipEntity, botSeed?: PirateBotCaptain): number {
  const tierBase =
    ship.tier === 'rey_pirata'
      ? 140
      : ship.tier === 'emperador'
        ? 110
        : ship.tier === 'guerrero_mar'
          ? 84
          : ship.tier === 'supernova'
            ? 58
            : 22;
  const seedBonus = botSeed ? Math.min(70, botSeed.power * 0.05) : ship.raftLevel * 3;
  return Math.round(tierBase + seedBonus);
}

function computePlayerPowerScore(state: PersistentState): number {
  return (
    state.level * 2.8 +
    state.raft.level * 5.2 +
    (state.haki?.unlocked
      ? (state.haki.armamentLv + state.haki.observationLv + state.haki.conquerorLv) * 3.0
      : 0) +
    Math.min(45, (state.fame || 0) / 110)
  );
}

export function isBotFriendlyToPlayer(
  ship: WorldBotShipEntity,
  state: PersistentState
): boolean {
  if (ship.isSabo || ship.alliedWithPlayer) return true;
  if (ship.clanTag && state.clan.founded && ship.clanTag === state.clan.tag) return true;
  if (ship.clanId && state.clan.founded && ship.clanId === (state.clan.roomClanId || 'local_clan')) return true;
  if ((state.clan.botMemberIds || []).includes(ship.id)) return true;
  return false;
}

export function buildBotDialogueLine(
  ship: WorldBotShipEntity,
  state: PersistentState
): string {
  const latestHeadline = state.newspaper?.articles?.[0]?.headline;
  if (ship.isSabo) {
    return latestHeadline
      ? `Hermano Lufro, leí en El Correo del Horizonte: "${latestHeadline}". El Ejército del Alba Libre cubre tu espalda contra el Gobierno Mundial.`
      : 'Hermano Lufro, el Ejército del Alba Libre vigila las rutas costeras. Ningún disparo nuestro te rozará jamás.';
  }
  const personality = ship.personality || 'ambicioso';
  if (ship.garrisoned) {
    return 'Estamos encuartelados reparando el casco y escuchando rumores de comerciantes en el puerto. En cuanto amaine la mar volveremos a zarpar.';
  }
  if (ship.onLand) {
    return 'Desembarcamos en esta costa para hacer aguada y consultar noticias en la taberna de piratas local.';
  }
  if (personality === 'mercader') {
    return 'Los comerciantes del archipiélago pagan bien por madera seca y hierro. Si traes oro, podemos cerrar un trato justo aquí mismo.';
  }
  if (personality === 'calculador') {
    return latestHeadline
      ? `Analicé la edición de hoy de El Correo del Horizonte ("${latestHeadline}"). No conviene chocar sin ventaja numérica.`
      : 'En las tabernas de piratas dicen que La Marina endurece sus patrullas. Calculo cada rumbo antes de abrir fuego.';
  }
  if (personality === 'temerario') {
    return '¡Bah! Los periódicos y los puestos navales no asustan a mi tripulación. ¡Si buscas pelea o botín en islas de rango alto, aquí nos medimos!';
  }
  if (personality === 'territorial') {
    return 'Respetamos estas aguas mientras nadie invada nuestro fondeadero. ¿Vienes a pactar paso franco o a provocar conflicto?';
  }
  return 'Las tabernas de piratas no dejan de hablar del One Piece y de tu bandera. Pactemos alianza si conviene o dejemos que decidan los cañones.';
}

export class WorldBotShipsManager {
  private ships: WorldBotShipEntity[] = [];
  private lastIslandNames = new Map<string, string>();
  private decisionCache = new TtlLruCache<string, number>(64, 45_000);
  private simAccum = 0;

  // Reusable per-step scratch buffers (zero allocations per simulation step)
  private scratchBotMap = new Map<string, PirateBotCaptain>();
  private scratchIslandById = new Map<string, IslandEntity>();
  private scratchFortCache = new Map<string, IslandStructure>();
  private scratchGarrisonedIds = new Set<string>();
  private scratchStepResult: WorldBotStepResult = {
    botShips: [],
    clanJoinedEvents: [],
    clanLeftEvents: [],
    combatKillEvents: [],
    onePieceProgressGained: [],
    builtStructures: [],
    playerHitEvents: [],
    projectiles: [],
    cannonAlerts: [],
    structureDamageEvents: [],
    marinaIncidentEvents: [],
    marinaNodeRaidEvents: [],
  };

  reset(): void {
    this.ships = [];
    this.lastIslandNames.clear();
    this.decisionCache.clear();
    this.simAccum = 0;
  }

  getShips(): WorldBotShipEntity[] {
    return this.ships;
  }

  getActiveShipIds(): string[] {
    return this.ships.map((s) => s.id);
  }

  getActiveGarrisonedBotIds(): Set<string> {
    this.scratchGarrisonedIds.clear();
    for (let i = 0; i < this.ships.length; i++) {
      if (this.ships[i].garrisoned) this.scratchGarrisonedIds.add(this.ships[i].id);
    }
    return this.scratchGarrisonedIds;
  }

  getShipById(id: string): WorldBotShipEntity | undefined {
    for (let i = 0; i < this.ships.length; i++) {
      if (this.ships[i].id === id) return this.ships[i];
    }
    return undefined;
  }

  getSyncRecords(): RoomBotSyncRecord[] {
    return buildBotSyncRecords(this.ships);
  }

  applyRemoteBotSync(
    records: RoomBotSyncRecord[],
    isLeader: boolean,
    state: PersistentState,
    worldSync: RoomWorldSyncCoordinator,
    forceAdopt = false
  ): void {
    if (!Array.isArray(records) || records.length === 0) return;
    worldSync.syncRemoteBotBountiesToDirector(records, state);
    if (isLeader && !forceAdopt) return;

    worldSync.recordBotTargets(records);
    const byId = new Map(this.ships.map((s) => [s.id, s]));
    const nextShips: WorldBotShipEntity[] = [];
    const desiredIds = new Set<string>();

    for (const rec of records) {
      if (!rec || !rec.id) continue;
      desiredIds.add(rec.id);
      const existing = byId.get(rec.id);
      if (existing) {
        existing.name = rec.name;
        existing.titleName = rec.titleName;
        existing.roleLabel = rec.roleLabel;
        existing.tier = rec.tier;
        existing.personality = rec.personality;
        existing.powerScore = rec.powerScore;
        existing.clanId = rec.clanId;
        existing.clanTag = rec.clanTag;
        existing.shipClass = rec.shipClass;
        existing.raftLevel = rec.raftLevel;
        if (forceAdopt) {
          existing.x = rec.x;
          existing.y = rec.y;
          existing.angle = rec.angle;
          existing.landAnchorX = rec.landAnchorX;
          existing.landAnchorY = rec.landAnchorY;
        }
        existing.vx = rec.vx;
        existing.vy = rec.vy;
        existing.maxHp = Math.max(1, rec.maxHp);
        existing.hp = Math.max(0, Math.min(existing.maxHp, rec.hp));
        existing.bounty = rec.bounty;
        existing.isRevolutionary = rec.isRevolutionary;
        existing.isSabo = rec.isSabo;
        existing.alliedWithPlayer = rec.alliedWithPlayer;
        existing.alliedBotIds = rec.alliedBotIds;
        existing.onLand = Boolean(rec.onLand);
        existing.landIslandId = rec.landIslandId ?? null;
        if (!existing.onLand) {
          existing.landAnchorX = undefined;
          existing.landAnchorY = undefined;
          existing.landTargetX = undefined;
          existing.landTargetY = undefined;
        } else {
          if (typeof rec.landAnchorX === 'number' && existing.landAnchorX === undefined) {
            existing.landAnchorX = rec.landAnchorX;
          }
          if (typeof rec.landAnchorY === 'number' && existing.landAnchorY === undefined) {
            existing.landAnchorY = rec.landAnchorY;
          }
          existing.landTargetX = rec.landTargetX;
          existing.landTargetY = rec.landTargetY;
        }
        if (typeof rec.landAngle === 'number') existing.landAngle = rec.landAngle;
        existing.garrisoned = Boolean(rec.garrisoned);
        existing.evadingStrongThreat = Boolean(rec.evadingStrongThreat);
        existing.targetX = rec.targetX;
        existing.targetY = rec.targetY;
        if (rec.speech) {
          existing.speech = rec.speech;
          existing.speechT = rec.speechT ?? 2.6;
        } else if (forceAdopt) {
          existing.speech = undefined;
          existing.speechT = 0;
        }
        nextShips.push(existing);
      } else {
        nextShips.push({
          id: rec.id,
          name: rec.name,
          titleName: rec.titleName,
          roleLabel: rec.roleLabel,
          tier: rec.tier,
          personality: rec.personality,
          powerScore: rec.powerScore,
          clanId: rec.clanId,
          clanTag: rec.clanTag,
          shipClass: rec.shipClass,
          raftLevel: rec.raftLevel,
          x: rec.x,
          y: rec.y,
          vx: rec.vx,
          vy: rec.vy,
          angle: rec.angle,
          hp: rec.hp,
          maxHp: rec.maxHp,
          bounty: rec.bounty,
          isRevolutionary: rec.isRevolutionary,
          isSabo: rec.isSabo,
          alliedWithPlayer: rec.alliedWithPlayer,
          alliedBotIds: rec.alliedBotIds,
          onLand: Boolean(rec.onLand),
          landIslandId: rec.landIslandId ?? null,
          landAnchorX: rec.landAnchorX,
          landAnchorY: rec.landAnchorY,
          landTargetX: rec.landTargetX,
          landTargetY: rec.landTargetY,
          landAngle: rec.landAngle,
          garrisoned: Boolean(rec.garrisoned),
          evadingStrongThreat: Boolean(rec.evadingStrongThreat),
          targetX: rec.targetX,
          targetY: rec.targetY,
          atkCd: 0.6,
          hitT: 0,
          speech: rec.speech,
          speechT: rec.speechT,
        });
      }
    }

    if (nextShips.length > 0) {
      this.ships = nextShips;
      syncBotDirectorPresenceStatuses(state, desiredIds);
    }
  }

  applyRemoteBotHit(
    hit: RoomBotHitPayload,
    worldSync: RoomWorldSyncCoordinator
  ): WorldBotShipEntity | undefined {
    return worldSync.handleRemoteBotHitEffect(hit, this.ships);
  }

  private hasIntactFortOnIsland(
    shipId: string,
    islandId: string | null | undefined,
    state: PersistentState
  ): IslandStructure | undefined {
    if (!islandId) return undefined;
    if (this.scratchFortCache.size > 0) {
      return this.scratchFortCache.get(`${shipId}|${islandId}`);
    }
    const prefix = `botst_${shipId}_`;
    const list = state.islandStructures || [];
    for (let i = 0; i < list.length; i++) {
      const st = list[i];
      if (
        st.islandId === islandId &&
        st.id.startsWith(prefix) &&
        isBotFortStructureKind(st.kind) &&
        (st.hp === undefined || st.hp > 0)
      ) {
        return st;
      }
    }
    return undefined;
  }

  /**
   * Ensures a small, cautious set of physical bot ships (3 to 5 incl. Sabo) exists
   * around the player's frontier while marking remaining captains as exploring other seas.
   */
  syncFromDirector(
    state: PersistentState,
    playerX: number,
    playerY: number,
    islands: IslandEntity[] = []
  ): void {
    const bots = state.factionDirector?.pirateBots || [];
    const playerClanTag = state.clan.founded ? state.clan.tag : undefined;
    const playerClanId = state.clan.founded ? state.clan.roomClanId || 'local_clan' : undefined;
    const clanBotSet = new Set(state.clan.botMemberIds || []);

    const dynamicCap = getDynamicActiveBotCap(state);
    const nonSaboCap = Math.max(2, dynamicCap - 1);
    const day = Math.max(1, state.dayCount || 1);

    const pickedMap = new Map<string, PirateBotCaptain>();
    const botById = new Map(bots.map((b) => [b.id, b]));

    // 1) Preserve currently engaged/nearby ships so fights don't pop out suddenly
    for (const existing of this.ships) {
      if (existing.isSabo || pickedMap.size >= nonSaboCap) continue;
      const seed = botById.get(existing.id);
      if (!seed) continue;
      const d = Math.hypot(existing.x - playerX, existing.y - playerY);
      if (existing.onLand || existing.garrisoned || d <= 2400) {
        pickedMap.set(seed.id, seed);
      }
    }

    // 2) Prioritize allied or clan captains
    for (const b of bots) {
      if (pickedMap.size >= nonSaboCap) break;
      if (pickedMap.has(b.id)) continue;
      if (b.alliedWithPlayer || clanBotSet.has(b.id)) {
        pickedMap.set(b.id, b);
      }
    }

    // 3) Fill remaining slots from day-rotated progression-appropriate pool
    const earlyGame = day <= 4 && (state.level || 1) < 6;
    const candidatePool = earlyGame
      ? bots.filter((b) => b.tier === 'novato' || b.tier === 'supernova' || b.tier === 'guerrero_mar').reverse()
      : bots;
    const fallbackPool = candidatePool.length > 0 ? candidatePool : bots;
    const rotOffset = fallbackPool.length > 0 ? ((day - 1) * 2) % fallbackPool.length : 0;
    for (let k = 0; k < fallbackPool.length && pickedMap.size < nonSaboCap; k++) {
      const b = fallbackPool[(rotOffset + k) % fallbackPool.length];
      if (!pickedMap.has(b.id)) {
        pickedMap.set(b.id, b);
      }
    }

    const desiredIds = new Set<string>();
    const activeSelection = Array.from(pickedMap.values());

    const upsertShip = (
      id: string,
      opts: {
        name: string;
        titleName: string;
        roleLabel: string;
        tier: PirateBotCaptain['tier'];
        bounty: number;
        shipClass: string;
        raftLevel: number;
        maxHp: number;
        personality: BotPersonality;
        powerScore: number;
        isRevolutionary?: boolean;
        isSabo?: boolean;
        alliedWithPlayer?: boolean;
        clanId?: string;
        clanTag?: string;
      },
      spawnIdx: number
    ) => {
      desiredIds.add(id);
      const existing = this.ships.find((s) => s.id === id);
      if (existing) {
        existing.titleName = opts.titleName;
        existing.roleLabel = opts.roleLabel;
        existing.tier = opts.tier;
        existing.bounty = opts.bounty;
        existing.shipClass = opts.shipClass;
        existing.raftLevel = opts.raftLevel;
        existing.maxHp = opts.maxHp;
        existing.hp = Math.min(opts.maxHp, Math.max(30, existing.hp));
        existing.personality = opts.personality;
        existing.powerScore = opts.powerScore;
        existing.alliedWithPlayer = opts.alliedWithPlayer;
        existing.clanId = opts.clanId;
        existing.clanTag = opts.clanTag;
        return;
      }

      const ang = (spawnIdx * 2.39996 + day * 0.45) % (Math.PI * 2);
      const dist = opts.isSabo ? 540 : 1380 + (spawnIdx % 4) * 560;
      const rawX = playerX + Math.cos(ang) * dist;
      const rawY = playerY + Math.sin(ang) * dist;
      const cleared = islands.length > 0
        ? resolveIslandBoundary(rawX, rawY, 44, islands)
        : { x: rawX, y: rawY, collided: false };

      this.ships.push({
        id,
        name: opts.name,
        titleName: opts.titleName,
        roleLabel: opts.roleLabel,
        tier: opts.tier,
        personality: opts.personality,
        powerScore: opts.powerScore,
        clanId: opts.clanId,
        clanTag: opts.clanTag,
        shipClass: opts.shipClass,
        raftLevel: opts.raftLevel,
        x: cleared.x,
        y: cleared.y,
        vx: 0,
        vy: 0,
        angle: ang + Math.PI * 0.5,
        hp: opts.maxHp,
        maxHp: opts.maxHp,
        bounty: opts.bounty,
        isRevolutionary: opts.isRevolutionary,
        isSabo: opts.isSabo,
        alliedWithPlayer: opts.alliedWithPlayer,
        targetX: cleared.x + Math.cos(ang + 1.1) * 780,
        targetY: cleared.y + Math.sin(ang + 1.1) * 780,
        atkCd: 0.6,
        hitT: 0,
        // Staggered per-bot decision timers so bots never act in artificial lockstep
        decisionCooldown: 2.0 + (spawnIdx * 1.43) % 7.5,
        landBuildCd: 6 + (spawnIdx * 2.1) % 8,
        onLand: false,
        garrisoned: false,
        evadingStrongThreat: false,
      });
    };

    upsertShip(
      SABO_VESSEL_TEMPLATE.id,
      {
        name: SABO_VESSEL_TEMPLATE.name,
        titleName: SABO_VESSEL_TEMPLATE.titleName,
        roleLabel: SABO_VESSEL_TEMPLATE.roleLabel,
        tier: SABO_VESSEL_TEMPLATE.tier,
        bounty: SABO_VESSEL_TEMPLATE.bounty,
        shipClass: SABO_VESSEL_TEMPLATE.shipClass,
        raftLevel: SABO_VESSEL_TEMPLATE.raftLevel,
        maxHp: 520,
        personality: 'calculador',
        powerScore: 118,
        isRevolutionary: true,
        isSabo: true,
        alliedWithPlayer: true,
      },
      0
    );

    activeSelection.forEach((b, idx) => {
      const spec = BOT_SHIP_CLASS_BY_TIER[b.tier] || BOT_SHIP_CLASS_BY_TIER.supernova;
      const inPlayerClan = clanBotSet.has(b.id);
      const roleLabel =
        b.tier === 'rey_pirata'
          ? 'Rey Pirata'
          : b.tier === 'emperador'
            ? 'Emperador'
            : b.tier === 'guerrero_mar'
              ? 'Guerrero del Mar'
              : b.tier === 'supernova'
                ? 'Supernova'
                : 'Novato';
      const personality = getBotPersonality(b.id, idx);
      const pseudoShip: WorldBotShipEntity = {
        id: b.id,
        name: b.name,
        titleName: b.titleName,
        roleLabel,
        tier: b.tier,
        shipClass: spec.shipClass,
        raftLevel: spec.raftLevel,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        hp: spec.hp,
        maxHp: spec.hp,
        bounty: b.bounty,
        targetX: 0,
        targetY: 0,
        atkCd: 0,
        hitT: 0,
      };
      upsertShip(
        b.id,
        {
          name: b.name,
          titleName: b.titleName,
          roleLabel,
          tier: b.tier,
          bounty: b.bounty,
          shipClass: spec.shipClass,
          raftLevel: Math.min(10, spec.raftLevel + (b.power >= 85 ? 1 : 0)),
          maxHp: spec.hp + Math.round(b.power * 2),
          personality,
          powerScore: computeBotPowerScore(pseudoShip, b),
          alliedWithPlayer: Boolean(b.alliedWithPlayer || inPlayerClan),
          clanId: inPlayerClan ? playerClanId : undefined,
          clanTag: inPlayerClan ? playerClanTag : undefined,
        },
        idx + 1
      );
    });

    this.ships = this.ships.filter((s) => desiredIds.has(s.id));
    syncBotDirectorPresenceStatuses(state, desiredIds);
  }

  /**
   * Expels a garrisoned bot cleanly outside its island structure when the fort is
   * attacked or destroyed so it never remains invulnerable or trapped in solid walls.
   */
  onStructureAttackedOrDestroyed(
    structure: IslandStructure,
    destroyed: boolean,
    islands: IslandEntity[] = []
  ): void {
    if (!structure.id.startsWith('botst_')) return;
    const prefix = `botst_`;
    const isl = islands.find((i) => i.id === structure.islandId);
    for (const ship of this.ships) {
      if (!structure.id.startsWith(`${prefix}${ship.id}_`)) continue;
      ship.provokedTimer = 28;
      if (ship.garrisoned && (destroyed || (structure.hp ?? 1) <= (structure.maxHp ?? 240) * 0.65)) {
        const exitPos = findSafeStructureExit(structure, isl);
        ship.garrisoned = false;
        ship.garrisonTimer = 0;
        ship.onLand = true;
        ship.landIslandId = structure.islandId;
        ship.landAnchorX = exitPos.x;
        ship.landAnchorY = exitPos.y;
        ship.landTimer = Math.max(ship.landTimer || 0, 14);
        ship.speech = destroyed ? '💥 ¡Fortín destruido, al combate!' : '⚔️ ¡Defiendan el fortín!';
        ship.speechT = 3.0;
      }
    }
  }

  /**
   * Resolves player melee/cannon/explosion attacks against bot ships (on sea or onLand).
   * Enforces STRICT zero friendly fire on Sabo and clanmates/allies.
   * Only protects a bot when genuinely garrisoned inside an intact botst_* fort or safe zone.
   */
  applyPlayerDamageToShip(
    shipId: string,
    dmg: number,
    state: PersistentState,
    islands: IslandEntity[] = []
  ): {
    hit: boolean;
    blockedFriendlyFire: boolean;
    protectedInFort?: boolean;
    sunk: boolean;
    shipName: string;
    rewardOro: number;
    rewardFame: number;
    lootBundle: Array<{ key: ResourceKey; amount: number; label: string }>;
  } {
    const ship = this.ships.find((s) => s.id === shipId);
    if (!ship) {
      return {
        hit: false,
        blockedFriendlyFire: false,
        sunk: false,
        shipName: '',
        rewardOro: 0,
        rewardFame: 0,
        lootBundle: [],
      };
    }
    if (isBotFriendlyToPlayer(ship, state)) {
      return {
        hit: false,
        blockedFriendlyFire: true,
        sunk: false,
        shipName: ship.name,
        rewardOro: 0,
        rewardFame: 0,
        lootBundle: [],
      };
    }

    if (ship.garrisoned) {
      const landIsl = ship.landIslandId
        ? islands.find((i) => i.id === ship.landIslandId)
        : undefined;
      const ownFort = this.hasIntactFortOnIsland(ship.id, ship.landIslandId, state);
      const inSafe = Boolean(landIsl?.isSafeZone);
      if (inSafe || ownFort) {
        return {
          hit: false,
          blockedFriendlyFire: false,
          protectedInFort: true,
          sunk: false,
          shipName: ship.name,
          rewardOro: 0,
          rewardFame: 0,
          lootBundle: [],
        };
      }
      // Fort is gone — bot is exposed on land
      ship.garrisoned = false;
      ship.onLand = Boolean(ship.landIslandId);
    }

    ship.hp = Math.max(0, ship.hp - Math.max(1, dmg));
    ship.hitT = 0.16;
    ship.provokedTimer = 30;
    if (ship.hp <= 0) {
      const rewardOro =
        ship.tier === 'rey_pirata'
          ? 8
          : ship.tier === 'emperador'
            ? 6
            : ship.tier === 'guerrero_mar'
              ? 5
              : ship.tier === 'supernova'
                ? 4
                : 2;
      const rewardFame =
        ship.tier === 'rey_pirata'
          ? 105
          : ship.tier === 'emperador'
            ? 75
            : ship.tier === 'guerrero_mar'
              ? 60
              : ship.tier === 'supernova'
                ? 45
                : 25;

      const rawLoot: Array<{ key: ResourceKey; amount: number }> =
        ship.tier === 'rey_pirata'
          ? [
              { key: 'tit', amount: 1 },
              { key: 'hie', amount: 2 },
              ...(Math.random() < 0.05
                ? [{ key: 'frag_divino' as ResourceKey, amount: 1 }]
                : Math.random() < 0.18
                  ? [{ key: 'frag_legendario' as ResourceKey, amount: 1 }]
                  : []),
            ]
          : ship.tier === 'emperador'
            ? [
                { key: 'hie', amount: 2 },
                { key: 'mad', amount: 2 },
                ...(Math.random() < 0.12
                  ? [{ key: 'frag_legendario' as ResourceKey, amount: 1 }]
                  : Math.random() < 0.25
                    ? [{ key: 'frag_epico' as ResourceKey, amount: 1 }]
                    : []),
              ]
            : ship.tier === 'guerrero_mar'
              ? [
                  { key: 'hie', amount: 2 },
                  { key: 'oro', amount: 1 },
                  ...(Math.random() < 0.2 ? [{ key: 'frag_epico' as ResourceKey, amount: 1 }] : []),
                ]
              : ship.tier === 'supernova'
                ? [
                    { key: 'hie', amount: 1 },
                    { key: 'mad', amount: 2 },
                    ...(Math.random() < 0.12 ? [{ key: 'frag_epico' as ResourceKey, amount: 1 }] : []),
                  ]
                : [
                    { key: 'mad', amount: 2 },
                    { key: 'pez', amount: 1 },
                  ];

      const lootBundle = rawLoot.map((item) => ({
        key: item.key,
        amount: item.amount,
        label: RESOURCE_LABELS[item.key] || item.key,
      }));

      ship.hp = ship.maxHp;
      ship.garrisoned = true;
      ship.garrisonTimer = 35;
      ship.onLand = false;
      ship.landIslandId = undefined;
      ship.landAnchorX = undefined;
      ship.landAnchorY = undefined;
      ship.landTargetX = undefined;
      ship.landTargetY = undefined;
      ship.x += 2200;
      ship.y -= 1800;
      ship.speech = '¡Retirada táctica al astillero!';
      ship.speechT = 3.2;
      return {
        hit: true,
        blockedFriendlyFire: false,
        sunk: true,
        shipName: ship.name,
        rewardOro,
        rewardFame,
        lootBundle,
      };
    }
    return {
      hit: true,
      blockedFriendlyFire: false,
      sunk: false,
      shipName: ship.name,
      rewardOro: 0,
      rewardFame: 0,
      lootBundle: [],
    };
  }

  /**
   * Executes non-combat player interaction with a world bot ship.
   */
  interactWithShip(
    shipId: string,
    action: 'talk' | 'trade_buy_iron' | 'trade_sell_wood' | 'propose_alliance',
    state: PersistentState
  ): { ok: boolean; message: string; dialogue: string } {
    const ship = this.ships.find((s) => s.id === shipId);
    if (!ship) {
      return { ok: false, message: 'Ese navío ya zarpó fuera de alcance.', dialogue: '' };
    }

    if (action === 'talk') {
      const line = buildBotDialogueLine(ship, state);
      ship.speech = line.slice(0, 56) + (line.length > 56 ? '…' : '');
      ship.speechT = 3.4;
      return { ok: true, message: `Conversaste con ${ship.name}`, dialogue: line };
    }

    if (action === 'trade_buy_iron') {
      if ((state.resources.oro || 0) < 4) {
        return { ok: false, message: 'Necesitas 4 Oro para comerciar hierro.', dialogue: 'Vuelve cuando traigas 4 piezas de Oro.' };
      }
      state.resources.oro -= 4;
      const ironGain = ship.personality === 'mercader' ? 6 : 5;
      state.resources.hie = (state.resources.hie || 0) + ironGain;
      return {
        ok: true,
        message: `Trueque con ${ship.name}: -4 Oro → +${ironGain} Hierro`,
        dialogue: `¡Trato cerrado! Aquí tienes ${ironGain} lingotes de buen hierro.`,
      };
    }

    if (action === 'trade_sell_wood') {
      if ((state.resources.mad || 0) < 5) {
        return { ok: false, message: 'Necesitas 5 Madera para vender.', dialogue: 'Necesito al menos 5 tablones de madera seca.' };
      }
      state.resources.mad -= 5;
      const goldGain = ship.personality === 'mercader' ? 5 : 4;
      state.resources.oro = (state.resources.oro || 0) + goldGain;
      return {
        ok: true,
        message: `Vendiste madera a ${ship.name}: -5 Mad → +${goldGain} Oro`,
        dialogue: `Buena madera para reparar mástiles. Toma ${goldGain} monedas de Oro.`,
      };
    }

    // propose_alliance
    if (isBotFriendlyToPlayer(ship, state)) {
      return {
        ok: true,
        message: `${ship.name} ya respeta un pacto contigo.`,
        dialogue: 'Ya navegamos del mismo lado. Fuego amigo completamente desactivado.',
      };
    }
    const playerPower = computePlayerPowerScore(state);
    const botPower = ship.powerScore || computeBotPowerScore(ship);
    const personalityMod =
      ship.personality === 'mercader'
        ? 14
        : ship.personality === 'calculador'
          ? 8
          : ship.personality === 'temerario'
            ? -10
            : 0;
    if (playerPower + personalityMod >= botPower * 0.72) {
      ship.alliedWithPlayer = true;
      const botDirector = state.factionDirector?.pirateBots.find((b) => b.id === ship.id);
      if (botDirector) {
        botDirector.alliedWithPlayer = true;
        botDirector.statusLabel = `Aliado de ${state.playerProfile.name}`;
      }
      if (state.clan.founded) {
        if (!state.clan.botMemberIds) state.clan.botMemberIds = [];
        if (!state.clan.botMemberNames) state.clan.botMemberNames = [];
        if (!state.clan.botMemberIds.includes(ship.id) && state.clan.botMemberIds.length < 5) {
          state.clan.botMemberIds.push(ship.id);
          state.clan.botMemberNames.push(ship.name);
          state.clan.members = 1 + state.clan.botMemberIds.length;
          ship.clanId = state.clan.roomClanId || 'local_clan';
          ship.clanTag = state.clan.tag;
        }
      }
      ship.speech = '¡Pacto sellado, Capitán!';
      ship.speechT = 3.5;
      return {
        ok: true,
        message: `🤝 ${ship.name} aceptó tu pacto de alianza`,
        dialogue: 'Tu reputación en El Correo del Horizonte es sólida. Sellamos pacto sin fuego amigo.',
      };
    }

    return {
      ok: false,
      message: `${ship.name} aún no ve suficiente fuerza para aliarse.`,
      dialogue: 'Gana más fama o nivel en el mar y volveremos a hablar de pactos.',
    };
  }

  /**
   * Intelligent ocean + shoreline + active onLand AI simulation:
   * - Staggered decision cooldowns per ship
   * - Island shoreline collision avoidance (bots NEVER drive through islands)
   * - Active onLand exploration: moving across island terrain, fighting hostile mobs, and constructing structures
   * - Threat evaluation & evasion against stronger players or when wounded
   * - Strict zero friendly fire for Sabo & clanmates
   */
  step(
    dt: number,
    state: PersistentState,
    playerX: number,
    playerY: number,
    enemies: EnemyEntity[],
    islands: IslandEntity[] = [],
    raft?: { x: number; y: number; level: number; vx?: number; vy?: number },
    weather: WeatherType = 'despejado',
    nextProjId?: () => number,
    playerInSafeZone = false,
    workerBotTargets?: Record<string, number>,
    enemiesById?: Map<number, EnemyEntity>
  ): WorldBotStepResult {
    const result = this.scratchStepResult;
    result.botShips = this.ships;
    result.clanJoinedEvents.length = 0;
    result.clanLeftEvents.length = 0;
    result.combatKillEvents.length = 0;
    result.onePieceProgressGained.length = 0;
    result.builtStructures.length = 0;
    result.playerHitEvents.length = 0;
    result.projectiles.length = 0;
    result.cannonAlerts.length = 0;
    result.structureDamageEvents.length = 0;
    result.marinaIncidentEvents.length = 0;
    result.marinaNodeRaidEvents.length = 0;

    if (this.ships.length === 0) {
      this.syncFromDirector(state, playerX, playerY, islands);
    }

    this.simAccum += dt;
    if (this.simAccum >= 9.0) {
      this.simAccum = 0;
      this.syncFromDirector(state, playerX, playerY, islands);
      this.evaluateFreeWillClans(state, result);
    }

    const botMap = this.scratchBotMap;
    botMap.clear();
    const directorBots = state.factionDirector?.pirateBots || [];
    for (let i = 0; i < directorBots.length; i++) {
      const b = directorBots[i];
      botMap.set(b.id, b);
    }

    this.scratchFortCache.clear();
    const allStructs = state.islandStructures || [];
    for (let i = 0; i < allStructs.length; i++) {
      const st = allStructs[i];
      if (
        st.id.startsWith('botst_') &&
        isBotFortStructureKind(st.kind) &&
        (st.hp === undefined || st.hp > 0)
      ) {
        const rest = st.id.slice(6);
        const islSep = rest.lastIndexOf(`_${st.islandId}`);
        if (islSep > 0) {
          const shipId = rest.slice(0, islSep);
          const fKey = `${shipId}|${st.islandId}`;
          if (!this.scratchFortCache.has(fKey)) {
            this.scratchFortCache.set(fKey, st);
          }
        }
      }
    }

    const islandById = this.scratchIslandById;
    islandById.clear();
    let playerInHostileZone = false;
    let playerOnSafeIsland = false;
    for (let k = 0; k < islands.length; k++) {
      const isl = islands[k];
      islandById.set(isl.id, isl);
      this.lastIslandNames.set(isl.id, isl.name);
      const idx = isl.x - playerX;
      const idy = isl.y - playerY;
      const dPlIslSq = idx * idx + idy * idy;
      if (isl.isSafeZone) {
        const safeR = isl.radius + 90;
        if (dPlIslSq <= safeR * safeR) {
          playerOnSafeIsland = true;
        }
      } else if (
        isl.factionControl === 'pirate' ||
        isl.factionControl === 'marina_gov' ||
        isl.dangerous
      ) {
        const hostR = isl.radius + 360;
        if (dPlIslSq <= hostR * hostR) {
          playerInHostileZone = true;
        }
      }
    }

    const playerSafe = playerInSafeZone || playerOnSafeIsland;
    const playerPower = computePlayerPowerScore(state);
    const playerLowOrDamaged =
      (state.hp || 0) / Math.max(1, state.maxHp || 100) < 0.58 ||
      (state.raft?.hp ?? 100) / Math.max(1, state.raft?.maxHp || 100) < 0.55 ||
      Boolean(state.raft?.damagedMode);
    const raftPosX = raft?.x ?? playerX;
    const raftPosY = raft?.y ?? playerY;
    const raftRadius = getRaftHalfSize(raft?.level || state.raft.level || 1) + 34;
    const isStormy = weather === 'tormenta' || weather === 'oleaje';

    for (let i = 0; i < this.ships.length; i++) {
      const ship = this.ships[i];
      ship.hitT = Math.max(0, ship.hitT - dt);
      ship.atkCd = Math.max(0, ship.atkCd - dt);
      ship.provokedTimer = Math.max(0, (ship.provokedTimer ?? 0) - dt);
      ship.decisionCooldown = Math.max(0, (ship.decisionCooldown ?? 2) - dt);
      ship.landBuildCd = Math.max(0, (ship.landBuildCd ?? 6) - dt);
      if ((ship.speechT || 0) > 0) {
        ship.speechT = Math.max(0, (ship.speechT || 0) - dt);
      }

      const hpRatio = ship.hp / Math.max(1, ship.maxHp);
      const botPower = ship.powerScore || computeBotPowerScore(ship, botMap.get(ship.id));
      const isFriendly = isBotFriendlyToPlayer(ship, state);
      ship.combatTargetPlayer = false;

      // Recovery: faster when garrisoned on island shelter
      if (ship.hp < ship.maxHp) {
        ship.hp = Math.min(ship.maxHp, ship.hp + dt * (ship.garrisoned ? 12.5 : 3.2));
      }

      // Handle Garrisoning (encuartelarse) timer & fort validity check
      if (ship.garrisoned) {
        ship.garrisonTimer = Math.max(0, (ship.garrisonTimer || 0) - dt);
        ship.vx = 0;
        ship.vy = 0;

        const gIsl = ship.landIslandId ? islandById.get(ship.landIslandId) : undefined;
        const ownFort = this.hasIntactFortOnIsland(ship.id, ship.landIslandId, state);
        if (ship.landIslandId && gIsl && !gIsl.isSafeZone && !ownFort) {
          // Own fort was destroyed or vanished: force bot onto open land!
          ship.garrisoned = false;
          ship.onLand = true;
          ship.landTimer = Math.max(ship.landTimer || 0, 12);
          ship.speech = '💥 ¡Sin fortín, al descubierto!';
          ship.speechT = 2.6;
        } else if ((ship.garrisonTimer || 0) <= 0 && hpRatio >= 0.85 && !isStormy) {
          ship.garrisoned = false;
          if (ownFort && gIsl && !ship.evadingStrongThreat) {
            const exitPos = findSafeStructureExit(ownFort, gIsl);
            ship.onLand = true;
            ship.landTimer = 10;
            ship.landAnchorX = exitPos.x;
            ship.landAnchorY = exitPos.y;
            ship.speech = '⚔️ ¡Saliendo del fortín!';
          } else {
            ship.onLand = false;
            ship.landIslandId = undefined;
            ship.landAnchorX = undefined;
            ship.landAnchorY = undefined;
            ship.landTargetX = undefined;
            ship.landTargetY = undefined;
            if (islands.length > 0) {
              const cleared = resolveIslandBoundary(ship.x, ship.y, 44, islands);
              ship.x = cleared.x;
              ship.y = cleared.y;
            }
            ship.speech = '¡Zarpando renovados!';
          }
          ship.speechT = 2.6;
        }
        continue;
      }

      // Active Disembarked Land AI: Walk/Patrol around island, Fight hostiles, Retreat into fort or shore
      if (ship.onLand) {
        ship.landTimer = Math.max(0, (ship.landTimer || 0) - dt);
        const landIsl = ship.landIslandId ? islandById.get(ship.landIslandId) : undefined;
        if (!landIsl || (ship.landTimer || 0) <= 0) {
          ship.onLand = false;
          ship.landIslandId = undefined;
          ship.landAnchorX = undefined;
          ship.landAnchorY = undefined;
          ship.landTargetX = undefined;
          ship.landTargetY = undefined;
          ship.speech = '⛵ Regresando a cubierta';
          ship.speechT = 2.0;
          continue;
        }

        const ax = ship.landAnchorX ?? landIsl.x;
        const ay = ship.landAnchorY ?? landIsl.y;
        const distPlayerLand = Math.hypot(ax - playerX, ay - playerY);
        const ownFort = this.hasIntactFortOnIsland(ship.id, landIsl.id, state);
        const retreatingToFortOrShore =
          !isFriendly &&
          (hpRatio < 0.45 ||
            (distPlayerLand < 420 && playerPower > botPower * (ship.personality === 'temerario' ? 1.45 : 1.1)));

        if (retreatingToFortOrShore) {
          ship.evadingStrongThreat = true;
          if (ownFort) {
            const dFort = Math.hypot(ownFort.x - ax, ownFort.y - ay);
            if (dFort <= 30) {
              ship.garrisoned = true;
              ship.garrisonTimer = 11 + (i % 4) * 2;
              ship.landAnchorX = ownFort.x;
              ship.landAnchorY = ownFort.y;
              ship.vx = 0;
              ship.vy = 0;
              ship.speech = '🛡️ ¡Cubierto en mi fortín!';
              ship.speechT = 2.8;
              continue;
            }
            ship.landTargetX = ownFort.x;
            ship.landTargetY = ownFort.y;
          } else {
            // No fort on this island: flee toward shore to re-embark, staying vulnerable on land until reaching boat
            const shoreAng = Math.atan2(ship.y - landIsl.y, ship.x - landIsl.x);
            const shoreX = landIsl.x + Math.cos(shoreAng) * (landIsl.radius * 0.74);
            const shoreY = landIsl.y + Math.sin(shoreAng) * (landIsl.radius * 0.74);
            if (Math.hypot(shoreX - ax, shoreY - ay) <= 28) {
              ship.onLand = false;
              ship.landIslandId = undefined;
              ship.landAnchorX = undefined;
              ship.landAnchorY = undefined;
              ship.landTargetX = undefined;
              ship.landTargetY = undefined;
              ship.speech = '💨 ¡Reembarcando para escapar!';
              ship.speechT = 2.6;
              continue;
            }
            ship.landTargetX = shoreX;
            ship.landTargetY = shoreY;
          }
        } else {
          ship.evadingStrongThreat = false;
        }

        // 1) Look for hostile threats on or near the island (use worker spatial target when fresh)
        let landEnemy: EnemyEntity | null = null;
        let minLandEnemyDist = Math.max(260, landIsl.radius * 0.95);
        if (!retreatingToFortOrShore) {
          const wLandTargetId = workerBotTargets ? workerBotTargets[ship.id] : undefined;
          if (wLandTargetId !== undefined && enemiesById) {
            const candidate = enemiesById.get(wLandTargetId);
            if (candidate && candidate.hp > 0 && !candidate.isLeviathan) {
              const dSq = (candidate.x - ax) * (candidate.x - ax) + (candidate.y - ay) * (candidate.y - ay);
              if (dSq < minLandEnemyDist * minLandEnemyDist) {
                landEnemy = candidate;
                minLandEnemyDist = Math.sqrt(dSq);
              }
            }
          } else {
            let bestSq = minLandEnemyDist * minLandEnemyDist;
            for (let ei = 0; ei < enemies.length; ei++) {
              const en = enemies[ei];
              if (en.hp <= 0 || en.isLeviathan) continue;
              if (ship.isRevolutionary && en.kind.startsWith('rev_')) continue;
              if (isFriendly && en.kind.startsWith('rev_')) continue;
              if (ship.personality === 'mercader' && (en.kind.startsWith('marine_') || en.kind === 'gov_agent')) {
                continue;
              }
              const edx = en.x - ax;
              const edy = en.y - ay;
              const dSq = edx * edx + edy * edy;
              if (dSq < bestSq) {
                bestSq = dSq;
                landEnemy = en;
              }
            }
            if (landEnemy) minLandEnemyDist = Math.sqrt(bestSq);
          }
        }

        // 1b) If non-friendly and island is not a safe zone, consider attacking player or player structures on the same island
        const playerDistOnLand = Math.hypot(playerX - ax, playerY - ay);
        const playerOnSameIsland =
          !isFriendly &&
          !retreatingToFortOrShore &&
          !landIsl.isSafeZone &&
          Math.hypot(playerX - landIsl.x, playerY - landIsl.y) <= landIsl.radius + 26 &&
          playerDistOnLand < Math.max(260, landIsl.radius * 0.95);

        let targetPlayerStruct: IslandStructure | null = null;
        let minPlayerStructDist = Math.max(240, landIsl.radius * 0.85);
        if (!isFriendly && !retreatingToFortOrShore && !landIsl.isSafeZone && !landEnemy && !playerOnSameIsland) {
          const islandStructs = state.islandStructures || [];
          for (let si = 0; si < islandStructs.length; si++) {
            const st = islandStructs[si];
            if (st.islandId !== landIsl.id || st.id.startsWith('botst_')) continue;
            const dSt = Math.hypot(st.x - ax, st.y - ay);
            if (dSt < minPlayerStructDist) {
              minPlayerStructDist = dSt;
              targetPlayerStruct = st;
            }
          }
        }

        // 1c) Autonomous Marina Checkpoint/HQ raid by aggressive pirate bots (never mercader or Sabo)
        let targetMarinaNode: IslandNode | null = null;
        let minMarinaNodeDist = Math.max(260, landIsl.radius * 0.92);
        const canRaidMarina =
          !ship.isSabo &&
          ship.personality !== 'mercader' &&
          !retreatingToFortOrShore &&
          !landIsl.isSafeZone &&
          (ship.personality === 'temerario' ||
            ship.personality === 'ambicioso' ||
            botPower >= 52);
        if (canRaidMarina && !landEnemy && !playerOnSameIsland && !targetPlayerStruct) {
          for (const nd of landIsl.nodes) {
            if (nd.depleted || (nd.kind !== 'marine_checkpoint' && nd.kind !== 'marine_hq')) continue;
            const dNd = Math.hypot(nd.x - ax, nd.y - ay);
            if (dNd < minMarinaNodeDist) {
              minMarinaNodeDist = dNd;
              targetMarinaNode = nd;
            }
          }
        }

        // 2) Pick patrol or combat goal inside island (unless already retreating to fort/shore)
        if (!retreatingToFortOrShore) {
          if (landEnemy) {
            ship.landTargetX = landEnemy.x;
            ship.landTargetY = landEnemy.y;
          } else if (playerOnSameIsland) {
            ship.landTargetX = playerX;
            ship.landTargetY = playerY;
          } else if (targetPlayerStruct) {
            ship.landTargetX = targetPlayerStruct.x;
            ship.landTargetY = targetPlayerStruct.y;
          } else if (targetMarinaNode) {
            ship.landTargetX = targetMarinaNode.x;
            ship.landTargetY = targetMarinaNode.y;
          } else if (
            ship.landTargetX === undefined ||
            ship.landTargetY === undefined ||
            Math.hypot(ship.landTargetX - ax, ship.landTargetY - ay) < 16
          ) {
            const wpAng = Math.random() * Math.PI * 2;
            const wpDist = landIsl.radius * (0.18 + Math.random() * 0.54);
            ship.landTargetX = landIsl.x + Math.cos(wpAng) * wpDist;
            ship.landTargetY = landIsl.y + Math.sin(wpAng) * wpDist;
          }
        }

        const tx = ship.landTargetX ?? landIsl.x;
        const ty = ship.landTargetY ?? landIsl.y;
        const dxL = tx - ax;
        const dyL = ty - ay;
        const distL = Math.hypot(dxL, dyL);
        const engagingPlayer = !landEnemy && playerOnSameIsland;
        const landSpeed = retreatingToFortOrShore
          ? 84
          : landEnemy || engagingPlayer || targetPlayerStruct || targetMarinaNode
            ? 74
            : 52;

        let nextAx = ax;
        let nextAy = ay;
        const stopThreshold = retreatingToFortOrShore
          ? false
          : landEnemy
            ? minLandEnemyDist <= 34
            : engagingPlayer
              ? playerDistOnLand <= 38
              : targetPlayerStruct
                ? minPlayerStructDist <= 42
                : targetMarinaNode
                  ? minMarinaNodeDist <= 42
                  : false;
        if (distL > 8 && !stopThreshold) {
          ship.landAngle = Math.atan2(dyL, dxL);
          nextAx += (dxL / distL) * landSpeed * dt;
          nextAy += (dyL / distL) * landSpeed * dt;
          ship.vx = (dxL / distL) * landSpeed;
          ship.vy = (dyL / distL) * landSpeed;
        } else {
          ship.vx = 0;
          ship.vy = 0;
        }

        // Solid structure collision on land (skip own botst_* when entering own fort)
        if ((state.islandStructures || []).length > 0) {
          const stCol = resolveSolidStructureCollision(
            nextAx,
            nextAy,
            12,
            state.islandStructures,
            state.ageTier || 1,
            retreatingToFortOrShore && ownFort ? `botst_${ship.id}_` : undefined
          );
          if (stCol.collided) {
            nextAx = stCol.x;
            nextAy = stCol.y;
          }
        }

        // Keep explorer strictly inside island interior
        const fromCenter = Math.hypot(nextAx - landIsl.x, nextAy - landIsl.y);
        const maxLandR = Math.max(24, landIsl.radius * 0.78);
        if (fromCenter > maxLandR && fromCenter > 0.01) {
          nextAx = landIsl.x + ((nextAx - landIsl.x) / fromCenter) * maxLandR;
          nextAy = landIsl.y + ((nextAy - landIsl.y) / fromCenter) * maxLandR;
        }
        ship.landAnchorX = nextAx;
        ship.landAnchorY = nextAy;

        // 3) Fight nearby enemy, player, player structure, or Marina outpost on foot
        if (landEnemy && minLandEnemyDist <= 56 && ship.atkCd <= 0) {
          ship.atkCd = 1.2;
          const meleeDmg = Math.round(9 + ship.raftLevel * 1.6);
          landEnemy.hp -= meleeDmg;
          landEnemy.hitT = 0.16;
          const isMarinaTarget =
            landEnemy.kind.startsWith('marine_') || landEnemy.kind === 'gov_agent';
          if (!ship.speechT || ship.speechT <= 0) {
            ship.speech = isMarinaTarget ? '⚔️ ¡Abajo La Marina!' : '⚔️ ¡Despejando la isla!';
            ship.speechT = 2.4;
          }
          if (isMarinaTarget) {
            const impact = applyBotMarinaBountyImpact(state, {
              botId: ship.id,
              personality: ship.personality,
              action: landEnemy.hp <= 0 ? 'kill_marine' : 'hit_marine',
              enemyKind: landEnemy.kind,
              targetLabel: landIsl.name,
              day: state.dayCount,
            });
            if (impact.applied) {
              ship.bounty = impact.newBounty;
              if (landEnemy.hp <= 0) {
                result.marinaIncidentEvents.push({
                  botId: ship.id,
                  botName: ship.name,
                  bountyDelta: impact.bountyDelta,
                  newBounty: impact.newBounty,
                  text: impact.incidentText,
                  article: impact.article,
                });
              }
            }
          }
          if (landEnemy.hp <= 0) {
            result.combatKillEvents.push({
              botName: ship.name,
              victimName: landEnemy.name,
              x: landEnemy.x,
              y: landEnemy.y,
            });
            const botSeed = botMap.get(ship.id);
            if (botSeed) {
              botSeed.power = Math.min(120, botSeed.power + 0.45);
              botSeed.onePieceProgress = Math.min(100, botSeed.onePieceProgress + 0.3);
              ship.bounty = botSeed.bounty;
            }
          }
        } else if (engagingPlayer && playerDistOnLand <= 58 && ship.atkCd <= 0) {
          ship.atkCd = 1.45;
          const rawDmg = Math.round(5 + ship.raftLevel * 1.15);
          result.playerHitEvents.push({
            botId: ship.id,
            botName: ship.name,
            rawDmg,
            x: playerX,
            y: playerY,
          });
          if (!ship.speechT || ship.speechT <= 0) {
            ship.speech = '⚔️ ¡Esta isla tiene dueño!';
            ship.speechT = 2.5;
          }
        } else if (targetPlayerStruct && minPlayerStructDist <= 64 && ship.atkCd <= 0) {
          ship.atkCd = 1.45;
          const structDmg = Math.round(16 + ship.raftLevel * 2.5);
          const curHp = targetPlayerStruct.hp ?? targetPlayerStruct.maxHp ?? 220;
          const nextHp = Math.max(0, curHp - structDmg);
          targetPlayerStruct.hp = nextHp;
          const destroyed = nextHp <= 0;
          if (destroyed && state.islandStructures) {
            state.islandStructures = state.islandStructures.filter((s) => s.id !== targetPlayerStruct!.id);
          }
          result.structureDamageEvents.push({
            botId: ship.id,
            botName: ship.name,
            structureId: targetPlayerStruct.id,
            structureKind: targetPlayerStruct.kind,
            islandId: landIsl.id,
            islandName: landIsl.name,
            destroyed,
            x: targetPlayerStruct.x,
            y: targetPlayerStruct.y,
          });
          if (!ship.speechT || ship.speechT <= 0) {
            ship.speech = destroyed ? '💥 ¡Fortín derribado!' : '🔨 ¡Asediando estructura!';
            ship.speechT = 2.6;
          }
        } else if (targetMarinaNode && minMarinaNodeDist <= 64 && ship.atkCd <= 0) {
          ship.atkCd = 1.45;
          const nodeDmg = Math.round(15 + ship.raftLevel * 2.4);
          targetMarinaNode.hp = Math.max(0, targetMarinaNode.hp - nodeDmg);
          const destroyed = targetMarinaNode.hp <= 0;
          if (destroyed) targetMarinaNode.depleted = true;
          const impact = applyBotMarinaBountyImpact(state, {
            botId: ship.id,
            personality: ship.personality,
            action: targetMarinaNode.kind === 'marine_hq' ? 'raid_hq' : 'raid_checkpoint',
            destroyed,
            targetLabel: landIsl.name,
            day: state.dayCount,
          });
          if (impact.applied) {
            ship.bounty = impact.newBounty;
            if (destroyed || impact.incidentText || impact.article) {
              result.marinaIncidentEvents.push({
                botId: ship.id,
                botName: ship.name,
                bountyDelta: impact.bountyDelta,
                newBounty: impact.newBounty,
                text: impact.incidentText,
                article: impact.article,
              });
            }
          }
          result.marinaNodeRaidEvents.push({
            botId: ship.id,
            botName: ship.name,
            islandId: landIsl.id,
            islandName: landIsl.name,
            node: targetMarinaNode,
            dmg: nodeDmg,
            destroyed,
          });
          if (!ship.speechT || ship.speechT <= 0) {
            ship.speech = destroyed ? '🔥 ¡Base Marina arrasada!' : '⚓ ¡Atacando puesto Marina!';
            ship.speechT = 2.8;
          }
        } else if (!retreatingToFortOrShore && !landEnemy && !engagingPlayer && !targetPlayerStruct && (ship.landBuildCd || 0) <= 0 && !landIsl.isSafeZone) {
          // 4) Construct or reinforce an island structure (capped at 3 bot structures per island)
          ship.landBuildCd = 38 + (i % 3) * 10;
          const islandStructs = (state.islandStructures || []).filter(
            (st) => st.islandId === landIsl.id
          );
          const ownBotStruct = islandStructs.find((st) => st.id.startsWith(`botst_${ship.id}_`));
          if (ownBotStruct && (ownBotStruct.level || 1) < 3) {
            ownBotStruct.level = (ownBotStruct.level || 1) + 1;
            ownBotStruct.maxHp = (ownBotStruct.maxHp || 240) + 70;
            ownBotStruct.hp = ownBotStruct.maxHp;
            ship.speech = `🔨 ¡Fortificado Nv.${ownBotStruct.level}!`;
            ship.speechT = 2.8;
            result.builtStructures.push({
              shipId: ship.id,
              shipName: ship.name,
              islandId: landIsl.id,
              islandName: landIsl.name,
              structure: ownBotStruct,
              upgraded: true,
            });
          } else if (!ownBotStruct && islandStructs.length < 4 && (state.islandStructures || []).length < 160) {
            const buildPool: IslandStructure['kind'][] = isFriendly
              ? ['watchtower', 'warehouse', 'shelter', 'settlement']
              : ['watchtower', 'turret', 'shelter', 'barracks'];
            const chosenKind = buildPool[(i + Math.floor(ship.raftLevel)) % buildPool.length];
            const stHp = chosenKind === 'shelter' || chosenKind === 'barracks' ? 300 : chosenKind === 'settlement' ? 280 : 220;
            const newSt: IslandStructure = {
              id: `botst_${ship.id}_${landIsl.id}`,
              islandId: landIsl.id,
              kind: chosenKind,
              x: Math.round(nextAx),
              y: Math.round(nextAy),
              level: 1,
              timer: 0,
              hp: stHp,
              maxHp: stHp,
              customName: `${isFriendly ? '🤝' : '🏴‍☠️'} ${ship.name.split(' ')[0]}`,
            };
            if (!state.islandStructures) state.islandStructures = [];
            state.islandStructures.push(newSt);
            ship.speech =
              chosenKind === 'warehouse'
                ? '🔨 ¡Almacén en isla!'
                : chosenKind === 'shelter' || chosenKind === 'barracks'
                  ? '🔨 ¡Cuartel levantado!'
                  : chosenKind === 'turret'
                    ? '🔨 ¡Torreta de vigía!'
                    : '🔨 ¡Torre de avanzada!';
            ship.speechT = 3.0;
            result.builtStructures.push({
              shipId: ship.id,
              shipName: ship.name,
              islandId: landIsl.id,
              islandName: landIsl.name,
              structure: newSt,
              upgraded: false,
            });
          }
        }
        continue;
      }

      // Reposition gracefully if drifted too far (> 4800 units) without packing near player
      const distPlayer = Math.hypot(ship.x - playerX, ship.y - playerY);
      if (distPlayer > 4800) {
        const reAng = ((i * 2.1) + Math.random() * 0.9) % (Math.PI * 2);
        const reDist = 2150 + (i % 3) * 350;
        const rawX = playerX + Math.cos(reAng) * reDist;
        const rawY = playerY + Math.sin(reAng) * reDist;
        const cleared = islands.length > 0
          ? resolveIslandBoundary(rawX, rawY, 44, islands)
          : { x: rawX, y: rawY, collided: false };
        ship.x = cleared.x;
        ship.y = cleared.y;
        ship.targetX = playerX + Math.cos(reAng + 1.2) * 1450;
        ship.targetY = playerY + Math.sin(reAng + 1.2) * 1450;
      }

      // Cautious threat check against stronger player OR low HP (unless recently provoked and healthy enough)
      const isProvoked = (ship.provokedTimer || 0) > 0;
      const threatPowerRatio = ship.personality === 'temerario' ? 1.42 : 1.15;
      const playerMuchStronger = !isProvoked && playerPower > botPower * threatPowerRatio;
      const shouldFleePlayer =
        !isFriendly &&
        distPlayer < 820 &&
        (playerMuchStronger || hpRatio < 0.44);
      if (shouldFleePlayer && !ship.evadingStrongThreat) {
        ship.decisionCooldown = Math.min(ship.decisionCooldown ?? 0, 0.35);
      }

      // Smart Naval Combat Evaluation against Player/Raft (~340–480 units)
      const personality = ship.personality || 'ambicioso';
      let wantsNavalCombat = false;
      if (!isFriendly && !playerSafe && !shouldFleePlayer && distPlayer <= 480 && hpRatio >= 0.44) {
        if (isProvoked) {
          wantsNavalCombat = true;
        } else if (playerMuchStronger) {
          wantsNavalCombat = false;
        } else if (personality === 'mercader') {
          wantsNavalCombat = false;
        } else if (personality === 'temerario') {
          wantsNavalCombat = distPlayer <= 470;
        } else if (personality === 'territorial') {
          wantsNavalCombat = (playerInHostileZone && distPlayer <= 450) || distPlayer <= 355;
        } else if (personality === 'ambicioso') {
          wantsNavalCombat =
            (playerLowOrDamaged && distPlayer <= 465) ||
            (playerInHostileZone && distPlayer <= 435) ||
            distPlayer <= 350;
        } else {
          // calculador: strikes only with tactical advantage or vulnerable prey
          wantsNavalCombat =
            (playerLowOrDamaged && distPlayer <= 440) ||
            (botPower >= playerPower * 0.94 && (playerInHostileZone || distPlayer <= 385));
        }
      }

      // Staggered high-level decision tick (garrison only in own fort/safe zone, disembark cautiously, evade)
      if (ship.decisionCooldown <= 0) {
        ship.decisionCooldown = shouldFleePlayer ? 1.8 : 4.8 + ((i * 1.17) % 5.0);

        let nearestIsl: IslandEntity | null = null;
        let nearestIslDist = 9999;
        for (let k = 0; k < islands.length; k++) {
          const isl = islands[k];
          const edgeD = Math.hypot(isl.x - ship.x, isl.y - ship.y) - isl.radius;
          if (edgeD < nearestIslDist) {
            nearestIslDist = edgeD;
            nearestIsl = isl;
          }
        }

        const nearestOwnFort = nearestIsl
          ? this.hasIntactFortOnIsland(ship.id, nearestIsl.id, state)
          : undefined;
        const anotherHostileOnIsland = Boolean(
          nearestIsl &&
            !isFriendly &&
            this.ships.some(
              (other) =>
                other.id !== ship.id &&
                other.onLand &&
                other.landIslandId === nearestIsl!.id &&
                !isBotFriendlyToPlayer(other, state)
            )
        );

        // Garrison ONLY inside own fort on that island or a real safe zone
        if (
          nearestIsl &&
          nearestIslDist < 200 &&
          (nearestOwnFort || nearestIsl.isSafeZone) &&
          (hpRatio < 0.44 || (isStormy && ship.personality === 'calculador'))
        ) {
          ship.garrisoned = true;
          ship.garrisonTimer = 11 + (i % 5) * 2;
          ship.landIslandId = nearestIsl.id;
          if (nearestOwnFort) {
            ship.landAnchorX = nearestOwnFort.x;
            ship.landAnchorY = nearestOwnFort.y;
          } else {
            const shoreAng = Math.atan2(ship.y - nearestIsl.y, ship.x - nearestIsl.x);
            ship.landAnchorX = nearestIsl.x + Math.cos(shoreAng) * (nearestIsl.radius * 0.55);
            ship.landAnchorY = nearestIsl.y + Math.sin(shoreAng) * (nearestIsl.radius * 0.55);
          }
          ship.speech = nearestOwnFort ? '🛡️ Refugiándonos en fortín' : '🛡️ Refugiándonos en puerto seguro';
          ship.speechT = 3.2;
          continue;
        }

        ship.evadingStrongThreat = shouldFleePlayer;
        if (ship.evadingStrongThreat) {
          const awayAng = Math.atan2(ship.y - playerY, ship.x - playerX);
          ship.targetX = ship.x + Math.cos(awayAng) * 1250;
          ship.targetY = ship.y + Math.sin(awayAng) * 1250;
          ship.speech =
            hpRatio < 0.44
              ? '💨 ¡Casco dañado, virando con cautela!'
              : '💨 ¡Rival peligroso, manteniendo distancia!';
          ship.speechT = 2.8;
        } else if (
          !ship.isSabo &&
          !wantsNavalCombat &&
          nearestIsl &&
          nearestIslDist < 135 &&
          !anotherHostileOnIsland &&
          Math.random() < (nearestIsl.factionControl === 'marina_gov' && ship.personality !== 'mercader' ? 0.28 : 0.18)
        ) {
          // Disembark cautiously to explore, fight island threats, raid Marina outposts, and construct structures
          ship.onLand = true;
          ship.landTimer = 12 + (i % 4) * 3;
          ship.landIslandId = nearestIsl.id;
          const shoreAng = Math.atan2(ship.y - nearestIsl.y, ship.x - nearestIsl.x);
          ship.landAnchorX = nearestIsl.x + Math.cos(shoreAng) * (nearestIsl.radius * 0.68);
          ship.landAnchorY = nearestIsl.y + Math.sin(shoreAng) * (nearestIsl.radius * 0.68);
          ship.landTargetX = nearestIsl.x + Math.cos(shoreAng + 1.2) * (nearestIsl.radius * 0.38);
          ship.landTargetY = nearestIsl.y + Math.sin(shoreAng + 1.2) * (nearestIsl.radius * 0.38);
          ship.speech =
            nearestIsl.factionControl === 'marina_gov' && ship.personality !== 'mercader'
              ? '⚓ ¡Desembarcando en sector Marina!'
              : '🏝️ Desembarcando para patrullar y construir';
          ship.speechT = 2.8;
          continue;
        } else if (!isFriendly && !wantsNavalCombat && distPlayer < 520 && ship.personality !== 'temerario') {
          // Cautious standoff orbit rather than charging directly onto player raft
          const tangAng = Math.atan2(ship.y - playerY, ship.x - playerX) + 1.15;
          ship.targetX = playerX + Math.cos(tangAng) * 760;
          ship.targetY = playerY + Math.sin(tangAng) * 760;
        }
      }

      // Find nearest hostile entity (prefer worker spatial target when fresh; fallback to squared-dist scan)
      let targetEnemy: EnemyEntity | null = null;
      let minEnemyDist = 420;
      if (!ship.evadingStrongThreat) {
        const wSeaTargetId = workerBotTargets ? workerBotTargets[ship.id] : undefined;
        if (wSeaTargetId !== undefined && enemiesById) {
          const candidate = enemiesById.get(wSeaTargetId);
          if (candidate && candidate.hp > 0 && !candidate.isLeviathan) {
            const edx = candidate.x - ship.x;
            const edy = candidate.y - ship.y;
            const dSq = edx * edx + edy * edy;
            if (dSq < 420 * 420) {
              targetEnemy = candidate;
              minEnemyDist = Math.sqrt(dSq);
            }
          }
        } else {
          let bestSq = 420 * 420;
          for (let ei = 0; ei < enemies.length; ei++) {
            const en = enemies[ei];
            if (en.hp <= 0 || en.isLeviathan) continue;
            if (ship.isRevolutionary && en.kind.startsWith('rev_')) continue;
            if (isFriendly && en.kind.startsWith('rev_')) continue;
            if (ship.personality === 'mercader' && (en.kind.startsWith('marine_') || en.kind === 'gov_agent')) {
              continue;
            }
            const edx = en.x - ship.x;
            const edy = en.y - ship.y;
            const dSq = edx * edx + edy * edy;
            if (dSq < bestSq) {
              bestSq = dSq;
              targetEnemy = en;
            }
          }
          if (targetEnemy) minEnemyDist = Math.sqrt(bestSq);
        }
      }

      const engagingPlayerAtSea = wantsNavalCombat && (!targetEnemy || minEnemyDist > 235);
      ship.combatTargetPlayer = engagingPlayerAtSea;

      // Goal steering (tactical broadside combat orbit when engaging player)
      let goalX = targetEnemy ? targetEnemy.x : ship.targetX;
      let goalY = targetEnemy ? targetEnemy.y : ship.targetY;
      if (engagingPlayerAtSea) {
        const relAng = Math.atan2(ship.y - raftPosY, ship.x - raftPosX);
        const orbitSide = i % 2 === 0 ? 1 : -1;
        const idealDist = personality === 'temerario' ? 235 : 285;
        const leadAng = relAng + orbitSide * 0.55;
        goalX = raftPosX + Math.cos(leadAng) * idealDist;
        goalY = raftPosY + Math.sin(leadAng) * idealDist;
      }

      const dx = goalX - ship.x;
      const dy = goalY - ship.y;
      const distGoal = Math.hypot(dx, dy);

      if (!targetEnemy && !engagingPlayerAtSea && distGoal < 150) {
        const nextAng = ship.angle + (Math.random() - 0.5) * 1.9;
        const hopDist = 920 + Math.random() * 1050;
        ship.targetX = playerX + Math.cos(nextAng) * hopDist;
        ship.targetY = playerY + Math.sin(nextAng) * hopDist;
      }

      const cruiseSpeed = ship.isSabo
        ? 104
        : (ship.evadingStrongThreat ? 104 : 64) + ship.raftLevel * 3.2;
      if (distGoal > 24) {
        const desiredAngle = Math.atan2(dy, dx);
        let diff = desiredAngle - ship.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ship.angle += diff * Math.min(1, dt * (ship.evadingStrongThreat ? 5.2 : 2.4));
        ship.vx = Math.cos(ship.angle) * cruiseSpeed;
        ship.vy = Math.sin(ship.angle) * cruiseSpeed;
        ship.x += ship.vx * dt;
        ship.y += ship.vy * dt;
      }

      // Keep bot ships off island terrain (strict shoreline avoidance)
      if (islands.length > 0) {
        const bounded = resolveIslandBoundary(ship.x, ship.y, 40, islands);
        if (bounded.collided) {
          ship.x = bounded.x;
          ship.y = bounded.y;
          ship.angle += 0.45;
          ship.targetX = ship.x + Math.cos(ship.angle) * 650;
          ship.targetY = ship.y + Math.sin(ship.angle) * 650;
        }
      }

      // Anti-swarm spacing between bot ships so they patrol apart instead of packing
      if (!ship.isSabo) {
        for (let bi = 0; bi < this.ships.length; bi++) {
          if (bi === i) continue;
          const other = this.ships[bi];
          if (other.onLand || other.garrisoned || other.isSabo) continue;
          const bdx = ship.x - other.x;
          const bdy = ship.y - other.y;
          const bd = Math.hypot(bdx, bdy);
          if (bd > 0.01 && bd < 320) {
            const sep = Math.min(16, (320 - bd) * 0.08);
            ship.x += (bdx / bd) * sep;
            ship.y += (bdy / bd) * sep;
          }
        }
      }

      // Separation against player vessel so ships don't overlap each other
      const dxRaft = ship.x - raftPosX;
      const dyRaft = ship.y - raftPosY;
      const distRaft = Math.hypot(dxRaft, dyRaft);
      if (distRaft > 0.01 && distRaft < raftRadius) {
        const push = raftRadius - distRaft;
        ship.x += (dxRaft / distRaft) * push;
        ship.y += (dyRaft / distRaft) * push;
      }

      // Resolve naval cannon combat against player / player vessel when evaluated as hostile target
      if (engagingPlayerAtSea && ship.atkCd <= 0 && distPlayer <= 475) {
        ship.atkCd =
          ship.tier === 'rey_pirata'
            ? 1.4
            : ship.tier === 'emperador'
              ? 1.65
              : ship.tier === 'guerrero_mar'
                ? 1.85
                : 2.1;
        const cannonDmg = Math.round(7 + ship.raftLevel * 1.45);
        const projSpeed = 335 + ship.raftLevel * 9;
        const leadTime = Math.min(0.6, distPlayer / projSpeed);
        const aimX = playerX + (raft?.vx || 0) * leadTime * 0.55;
        const aimY = playerY + (raft?.vy || 0) * leadTime * 0.55;
        const aimAng = Math.atan2(aimY - ship.y, aimX - ship.x);

        if (nextProjId) {
          result.projectiles.push({
            id: nextProjId(),
            fromPlayer: false,
            faction: 'pirate',
            kind: 'enemy_shot',
            x: ship.x + Math.cos(aimAng) * 24,
            y: ship.y + Math.sin(aimAng) * 24,
            vx: Math.cos(aimAng) * projSpeed,
            vy: Math.sin(aimAng) * projSpeed,
            dmg: cannonDmg,
            life: 1.75,
            color:
              ship.tier === 'rey_pirata' || ship.tier === 'emperador'
                ? '#fb7185'
                : '#f97316',
          });
        } else if (distPlayer <= 340) {
          result.playerHitEvents.push({
            botId: ship.id,
            botName: ship.name,
            rawDmg: cannonDmg,
            x: playerX,
            y: playerY,
          });
        }
        result.cannonAlerts.push({
          botId: ship.id,
          botName: ship.name,
          x: ship.x,
          y: ship.y,
        });
        if (!ship.speechT || ship.speechT <= 0) {
          ship.speech = isProvoked
            ? '🔥 ¡Pagará esa afrenta! ¡Cañones listos!'
            : personality === 'temerario'
              ? '💣 ¡Fuego a babor! ¡El mar es nuestro!'
              : '⚔️ ¡Abran fuego contra ese navío!';
          ship.speechT = 2.8;
        }
      } else if (targetEnemy && distPlayer < 2000 && ship.atkCd <= 0 && minEnemyDist <= 280) {
        // Resolve combat against enemies (skip if distant to save CPU)
        ship.atkCd = ship.isSabo ? 1.3 : 1.75;
        const cannonDmg = Math.round(10 + ship.raftLevel * 1.9);
        targetEnemy.hp -= cannonDmg;
        targetEnemy.hitT = 0.14;
        const isMarinaNaval =
          targetEnemy.kind.startsWith('marine_') || targetEnemy.kind === 'gov_agent';
        if (isMarinaNaval) {
          const impact = applyBotMarinaBountyImpact(state, {
            botId: ship.id,
            personality: ship.personality,
            action: targetEnemy.hp <= 0 ? 'kill_marine' : 'hit_marine',
            enemyKind: targetEnemy.kind,
            targetLabel: 'Alta Mar',
            day: state.dayCount,
          });
          if (impact.applied) {
            ship.bounty = impact.newBounty;
            if (targetEnemy.hp <= 0) {
              result.marinaIncidentEvents.push({
                botId: ship.id,
                botName: ship.name,
                bountyDelta: impact.bountyDelta,
                newBounty: impact.newBounty,
                text: impact.incidentText,
                article: impact.article,
              });
            }
          }
        }
        if (!ship.speechT || ship.speechT <= 0) {
          ship.speech = ship.isSabo
            ? '¡Fuego del Alba Libre, hermano!'
            : isMarinaNaval
              ? '⚓ ¡Hundan ese buque de La Marina!'
              : ship.clanTag
                ? `[${ship.clanTag}] ¡Fuego de apoyo!`
                : '¡Despejen mi ruta al Horizonte!';
          ship.speechT = 3.0;
        }
        if (targetEnemy.hp <= 0) {
          result.combatKillEvents.push({
            botName: ship.name,
            victimName: targetEnemy.name,
            x: targetEnemy.x,
            y: targetEnemy.y,
          });
          const botSeed = botMap.get(ship.id);
          if (botSeed) {
            botSeed.power = Math.min(120, botSeed.power + 0.6);
            botSeed.onePieceProgress = Math.min(100, botSeed.onePieceProgress + 0.45);
            ship.bounty = botSeed.bounty;
            result.onePieceProgressGained.push({
              botId: botSeed.id,
              botName: botSeed.name,
              progress: botSeed.onePieceProgress,
            });
          }
        }
      }
    }

    return result;
  }

  private evaluateFreeWillClans(
    state: PersistentState,
    result: WorldBotStepResult
  ): void {
    if (!state.clan.founded || !state.factionDirector) return;
    if (!state.clan.botMemberIds) state.clan.botMemberIds = [];
    if (!state.clan.botMemberNames) state.clan.botMemberNames = [];

    const playerStrength = state.level * 2 + state.fame / 180 + state.clan.level * 4;
    const maxBotClanSlots = Math.min(5, 1 + state.clan.level);

    for (const bot of state.factionDirector.pirateBots) {
      if (this.decisionCache.get(bot.id)) continue;
      const isMember = state.clan.botMemberIds.includes(bot.id);

      if (isMember) {
        if (bot.tier === 'emperador' && playerStrength < 22 && Math.random() < 0.08) {
          state.clan.botMemberIds = state.clan.botMemberIds.filter((id) => id !== bot.id);
          state.clan.botMemberNames = state.clan.botMemberNames.filter((n) => n !== bot.name);
          this.decisionCache.set(bot.id, 1);
          result.clanLeftEvents.push({ botId: bot.id, botName: bot.name });
        }
      } else if (state.clan.botMemberIds.length < maxBotClanSlots) {
        const compatible =
          bot.alliedWithPlayer ||
          (playerStrength >=
            (bot.tier === 'emperador'
              ? 42
              : bot.tier === 'guerrero_mar'
                ? 32
                : bot.tier === 'supernova'
                  ? 24
                  : 10) &&
            Math.random() < 0.16);
        if (compatible) {
          state.clan.botMemberIds.push(bot.id);
          state.clan.botMemberNames.push(bot.name);
          this.decisionCache.set(bot.id, 1);
          result.clanJoinedEvents.push({
            botId: bot.id,
            botName: bot.name,
            clanTag: state.clan.tag,
          });
        }
      }
    }
    state.clan.members = 1 + state.clan.botMemberIds.length;
  }

  getClanBotRosterSummary(state: PersistentState): ClanBotRosterEntry[] {
    const clanBotSet = new Set(state.clan.botMemberIds || []);
    const activeById = new Map(this.ships.map((s) => [s.id, s]));
    const rows: ClanBotRosterEntry[] = [];
    const seen = new Set<string>();

    for (const s of this.ships) {
      seen.add(s.id);
      const inClan = clanBotSet.has(s.id);
      if (inClan || s.alliedWithPlayer || s.isSabo) {
        rows.push({
          id: s.id,
          name: s.name,
          tier: s.tier,
          shipClass: s.shipClass,
          onLand: Boolean(s.onLand),
          islandName: s.landIslandId ? this.lastIslandNames.get(s.landIslandId) || 'Isla' : undefined,
          hp: Math.round(s.hp),
          maxHp: Math.round(s.maxHp),
          inClan,
          alliedWithPlayer: Boolean(s.alliedWithPlayer || s.isSabo),
        });
      }
    }

    for (const bot of state.factionDirector?.pirateBots || []) {
      if (seen.has(bot.id)) continue;
      const inClan = clanBotSet.has(bot.id);
      if (!inClan && !bot.alliedWithPlayer) continue;
      const ship = activeById.get(bot.id);
      const spec = BOT_SHIP_CLASS_BY_TIER[bot.tier] || BOT_SHIP_CLASS_BY_TIER.supernova;
      rows.push({
        id: bot.id,
        name: bot.name,
        tier: bot.tier,
        shipClass: ship?.shipClass || spec.shipClass,
        onLand: Boolean(ship?.onLand),
        islandName: ship?.landIslandId ? this.lastIslandNames.get(ship.landIslandId) || 'Isla' : undefined,
        hp: ship ? Math.round(ship.hp) : spec.hp,
        maxHp: ship ? Math.round(ship.maxHp) : spec.hp,
        inClan,
        alliedWithPlayer: Boolean(bot.alliedWithPlayer),
      });
    }

    // Ensure any saved botMemberIds not found in director/ships still appear cleanly
    const ids = state.clan.botMemberIds || [];
    const names = state.clan.botMemberNames || [];
    for (let i = 0; i < ids.length; i++) {
      if (rows.some((r) => r.id === ids[i])) continue;
      rows.push({
        id: ids[i],
        name: names[i] || ids[i],
        tier: 'supernova',
        shipClass: 'Bergantín Pirata',
        onLand: false,
        hp: 340,
        maxHp: 340,
        inClan: true,
        alliedWithPlayer: true,
      });
    }

    return rows;
  }

  toggleBotClanMembership(
    botId: string,
    state: PersistentState
  ): { ok: boolean; joined: boolean; botName: string; reason?: string } {
    if (!state.clan.founded) {
      return { ok: false, joined: false, botName: botId, reason: 'Funda o únete a un clan primero.' };
    }
    if (!state.clan.botMemberIds) state.clan.botMemberIds = [];
    if (!state.clan.botMemberNames) state.clan.botMemberNames = [];

    const existingIdx = state.clan.botMemberIds.indexOf(botId);
    const ship = this.ships.find((s) => s.id === botId);
    const botSeed = state.factionDirector?.pirateBots.find((b) => b.id === botId);
    const botName =
      ship?.name ||
      botSeed?.name ||
      (existingIdx >= 0 ? state.clan.botMemberNames[existingIdx] : '') ||
      botId;

    if (existingIdx >= 0) {
      state.clan.botMemberIds.splice(existingIdx, 1);
      state.clan.botMemberNames.splice(existingIdx, 1);
      if (ship) {
        ship.clanId = undefined;
        ship.clanTag = undefined;
      }
      state.clan.members = 1 + state.clan.botMemberIds.length;
      return { ok: true, joined: false, botName };
    }

    const maxBotClanSlots = Math.min(5, 1 + state.clan.level);
    if (state.clan.botMemberIds.length >= maxBotClanSlots) {
      return {
        ok: false,
        joined: false,
        botName,
        reason: `Cupo de capitanes BOT lleno (${maxBotClanSlots} máx. en Nv.${state.clan.level}). Sube el nivel del clan.`,
      };
    }

    state.clan.botMemberIds.push(botId);
    state.clan.botMemberNames.push(botName);
    if (ship) {
      ship.clanId = state.clan.roomClanId || 'local_clan';
      ship.clanTag = state.clan.tag;
      ship.alliedWithPlayer = true;
    }
    if (botSeed) {
      botSeed.alliedWithPlayer = true;
    }
    state.clan.members = 1 + state.clan.botMemberIds.length;
    return { ok: true, joined: true, botName };
  }
}

import type { WebSocket } from 'ws';
import { clampFinite, clampInt, cleanText, isPlainObject, stripUnsafeKeys } from './pureUtils.ts';

export const MAX_PLAYERS_PER_ROOM = 6;
export const MAX_CUSTOM_ROOMS = 40;
export const MAX_CLANS_PER_ROOM = 16;
export const MAX_DROPS_PER_ROOM = 64;
export const MAX_ENTITY_DELTAS_PER_ROOM = 400;
export const MAX_CLAIMED_DROP_HISTORY = 320;
export const MAX_ENEMIES_PER_ROOM = 90;
export const MAX_ANIMALS_PER_ROOM = 110;
export const MAX_BOTS_PER_ROOM = 16;
export const MAX_AGENT_CACHE_ENTRIES_PER_ROOM = 160;
export const MAX_AGENT_CACHE_PAYLOAD_BYTES = 12 * 1024;

export type ServerRoomWeather = 'despejado' | 'brisa' | 'lluvia' | 'tormenta' | 'niebla' | 'oleaje';

export const DAY_CYCLE_SECONDS_SERVER = 300;
export const ROOM_WEATHER_INTERVAL_MS = 45_000;
export const ROOM_WEATHER_OPTIONS_SERVER: ServerRoomWeather[] = [
  'despejado',
  'brisa',
  'lluvia',
  'tormenta',
  'niebla',
  'oleaje',
];
export const WORLD_GOV_DECREES_SERVER: string[] = [
  'Decreto I: Aguas Libres — La Marina aún no emite orden de captura sobre ti',
  'Decreto II: Patrullas de La Marina autorizadas a interceptar piratas emergentes',
  'Decreto III: Alerta de Vicealmirante y Almirante sobre capitanes de alta recompensa',
  'Decreto IV: Estado de Almirantazgo Máximo — El Gobierno Mundial despliega Agentes Élite',
];

export function createInitialRoomClockFields(now = Date.now()): {
  roomWorldSeconds: number;
  roomDayCount: number;
  roomWeather: ServerRoomWeather;
  nextWeatherAt: number;
  worldGovDecree: string;
  lastWorldTickAt: number;
} {
  return {
    roomWorldSeconds: 0,
    roomDayCount: 1,
    roomWeather: 'despejado',
    nextWeatherAt: now + ROOM_WEATHER_INTERVAL_MS,
    worldGovDecree: WORLD_GOV_DECREES_SERVER[1 % WORLD_GOV_DECREES_SERVER.length],
    lastWorldTickAt: now,
  };
}

export interface ServerRoomPlayer {
  id: string;
  name: string;
  country: string;
  clanId: string;
  clanTag: string;
  titleName: string;
  shipClass: string;
  level: number;
  bounty: number;
  x: number;
  y: number;
  angle: number;
  raftX: number;
  raftY: number;
  raftLevel: number;
  raftAngle: number;
  onRaft: boolean;
  swimming: boolean;
  piloting: boolean;
  donorSkin: boolean;
  hpPct: number;
  barrierActive?: boolean;
  instanceId?: string;
  updatedAt: number;
}

export interface ServerRoomChatMsg {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: number;
  seq?: number;
  system?: boolean;
}

export interface ServerRoomSharedEvent {
  id: string;
  kind: 'boss' | 'war' | 'discovery' | 'combat_ping';
  label: string;
  x: number;
  y: number;
  authorName: string;
  createdAt?: number;
  expiresAt: number;
  seq?: number;
}

export interface ServerRoomNewsArticle {
  id: string;
  category: string;
  headline: string;
  body: string;
  day: number;
  authorName?: string;
  viaAi?: boolean;
  createdAt: number;
  seq?: number;
}

export interface ServerRoomNewspaper {
  edition: number;
  lastDayPublished: number;
  articles: ServerRoomNewsArticle[];
  aiSummary?: string;
}

export interface ServerRoomClan {
  id: string;
  name: string;
  tag: string;
  ownerId: string;
  ownerName: string;
  level: number;
  memberIds: string[];
  memberNames: string[];
  botMemberIds?: string[];
  botMemberNames?: string[];
  perks: string[];
  createdAt: number;
}

export interface ServerClaimedIsland {
  islandId: string;
  islandName: string;
  chunkKey: string;
  ownerId: string;
  ownerName: string;
  clanId: string;
  clanTag: string;
  x: number;
  y: number;
  radius: number;
  online: boolean;
  updatedAt: number;
}

export interface ServerRoomReputation {
  playerId: string;
  name: string;
  bounty: number;
  titleName: string;
  clanId: string;
  clanTag: string;
  pvpWins: number;
  updatedAt: number;
}

export interface ServerRoomDrop {
  syncId: string;
  ownerId: string;
  kind: 'resource' | 'weapon' | 'devil_fruit' | 'pvp_chest';
  devilFruitKind?: 'onda' | 'hielo' | 'gravedad';
  resourceKey?: string;
  amount?: number;
  weaponId?: string;
  floatingOnWater?: boolean;
  chestLoot?: Record<string, number>;
  label: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bob: number;
  age?: number;
  maxAge?: number;
  seq?: number;
  createdAt: number;
}

export interface ServerWorldEntityDelta {
  id: string;
  kind: 'antenna' | 'camp' | 'monolith' | 'structure' | 'resource_node';
  nodeKind?: string;
  islandId: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  depleted: boolean;
  respawnAt?: number;
  structureKind?: string;
  structureLevel?: number;
  customName?: string;
  clanId?: string;
  winnerId?: string;
  seq: number;
  updatedBy: string;
  updatedAt: number;
}

export interface ServerRoomEnemy {
  syncId: string;
  kind: string;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  radius: number;
  color: string;
  fameReward: number;
  homeX?: number;
  homeY?: number;
  territoryRadius?: number;
  isBoss?: boolean;
  isSemiBoss?: boolean;
  isLeviathan?: boolean;
  leviathanStage?: 'baby' | 'adult' | 'elder';
  rankMult?: number;
  provoked?: boolean;
  alerted?: boolean;
  targetPlayerId?: string;
  alive: boolean;
  respawnAt?: number;
  ownerId: string;
  updatedAt: number;
}

export interface ServerRoomEnemyPosUpdate {
  syncId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  provoked?: boolean;
  alerted?: boolean;
  targetPlayerId?: string;
  ownerId?: string;
}

export interface ServerRoomAnimal {
  syncId: string;
  kind:
    | 'chicken'
    | 'pig'
    | 'goat'
    | 'boar'
    | 'scorpion'
    | 'wolf'
    | 'jaguar'
    | 'salamander'
    | 'frost_bear'
    | 'sand_drake'
    | 'abyss_stalker'
    | 'celestial_stag';
  name: string;
  islandId: string;
  isWild: boolean;
  capturable: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  dmg: number;
  radius: number;
  alive: boolean;
  capturedBy?: string;
  respawnAt?: number;
  ownerId: string;
  seq: number;
  updatedAt: number;
}

export interface ServerRoomAnimalPosUpdate {
  syncId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerId?: string;
}

export interface ServerRoomBot {
  id: string;
  name: string;
  titleName: string;
  roleLabel: string;
  tier: 'novato' | 'supernova' | 'guerrero_mar' | 'emperador' | 'rey_pirata';
  personality?: 'temerario' | 'calculador' | 'mercader' | 'territorial' | 'ambicioso';
  powerScore?: number;
  clanId?: string;
  clanTag?: string;
  shipClass: string;
  raftLevel: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  bounty: number;
  isRevolutionary?: boolean;
  isSabo?: boolean;
  alliedWithPlayer?: boolean;
  alliedBotIds?: string[];
  onLand?: boolean;
  landIslandId?: string | null;
  landAnchorX?: number;
  landAnchorY?: number;
  landTargetX?: number;
  landTargetY?: number;
  landAngle?: number;
  garrisoned?: boolean;
  evadingStrongThreat?: boolean;
  targetX: number;
  targetY: number;
  speech?: string;
  speechT?: number;
  seq: number;
  updatedAt: number;
}

export type ServerAgentRoleDomain = 'sector_cache' | 'entity_ai_cache' | 'dna_gen_cache' | 'room_sync';
export type ServerAgentCachePriority = 'high' | 'normal' | 'low';

export interface ServerSpecializedAgentNode {
  id: string;
  parentDomain: ServerAgentRoleDomain;
  specialty: string;
  assignedNodeId: string;
  assignedNodeName: string;
  priority: ServerAgentCachePriority;
  status: 'active' | 'standby' | 'reassigned';
  tasksHandled: number;
  updatedAt: number;
}

export interface ServerSubAgentDescriptor {
  domain: ServerAgentRoleDomain;
  label: string;
  coordinatorNodeId: string;
  coordinatorNodeName: string;
  priority: ServerAgentCachePriority;
  activeFocus: string;
  specialists: ServerSpecializedAgentNode[];
}

export interface ServerAgentCompanyConnectedNode {
  nodeId: string;
  nodeName: string;
  role: 'mother' | 'sub_coordinator' | 'specialist';
  activeSpecialties: number;
}

export interface ServerRoomAgentCompanyState {
  roomId: string | null;
  motherAgentId: string | null;
  motherNodeName: string;
  prioritizedFocus: string;
  subAgents: ServerSubAgentDescriptor[];
  connectedNodes: ServerAgentCompanyConnectedNode[];
  reassignmentCount: number;
  seq: number;
  updatedAt: number;
}

export interface ServerRoomAgentCacheEntry {
  key: string;
  domain: ServerAgentRoleDomain;
  priority: ServerAgentCachePriority;
  seq: number;
  sectorKey?: string;
  ownerNodeId: string;
  ownerNodeName: string;
  checksum?: string;
  ttlMs?: number;
  updatedAt: number;
  payload: unknown;
}

export interface MultiplayerRoom<TSocket = WebSocket> {
  id: string;
  name: string;
  roomSeed: number;
  isPrivate: boolean;
  password: string;
  passwordSalt?: string;
  passwordHash?: string;
  isDefault: boolean;
  createdAt: number;
  lastActiveAt: number;
  entitySeq: number;
  eventSeq: number;
  roomWorldSeconds: number;
  roomDayCount: number;
  roomWeather: ServerRoomWeather;
  nextWeatherAt: number;
  worldGovDecree: string;
  lastWorldTickAt: number;
  clients: Map<TSocket, ServerRoomPlayer>;
  messages: ServerRoomChatMsg[];
  sharedEvents: ServerRoomSharedEvent[];
  newspaper: ServerRoomNewspaper;
  clans: Map<string, ServerRoomClan>;
  claimedIslands: Map<string, ServerClaimedIsland>;
  reputations: Map<string, ServerRoomReputation>;
  roomDrops: Map<string, ServerRoomDrop>;
  claimedDropIds: Map<string, number>;
  worldEntityDeltas: Map<string, ServerWorldEntityDelta>;
  roomEnemies: Map<string, ServerRoomEnemy>;
  defeatedEnemyIds: Map<string, number>;
  roomAnimals: Map<string, ServerRoomAnimal>;
  defeatedAnimalIds: Map<string, number>;
  roomBots: Map<string, ServerRoomBot>;
  agentCompany: ServerRoomAgentCompanyState;
  agentSharedCache: Map<string, ServerRoomAgentCacheEntry>;
}

const ALLOWED_CHEST_KEYS = new Set(['mad', 'pie', 'hie', 'car', 'oro', 'gui', 'hier', 'cht', 'agu', 'veg', 'pez', 'tit', 'cri', 'tec']);

export function sanitizePlayerId(raw: unknown, fallbackId: string): string {
  const candidate = cleanText(raw, 32, '').replace(/[^A-Za-z0-9_.-]/g, '');
  if (candidate.length >= 3 && !candidate.startsWith('BOT-') && candidate !== 'system') {
    return candidate;
  }
  return fallbackId;
}

export function sanitizeRoomPlayer(
  raw: Record<string, unknown>,
  fallbackId: string,
  prev?: ServerRoomPlayer
): ServerRoomPlayer {
  const prevX = prev?.x ?? 0;
  const prevY = prev?.y ?? 0;
  const prevRaftX = prev?.raftX ?? 0;
  const prevRaftY = prev?.raftY ?? 0;

  return {
    id: sanitizePlayerId(raw.id, prev?.id || fallbackId),
    name: cleanText(raw.name, 24, prev?.name || 'Capitán Libre'),
    country: cleanText(raw.country, 8, prev?.country || 'CO').toUpperCase(),
    clanId: cleanText(raw.clanId, 36, ''),
    clanTag: cleanText(raw.clanTag, 8, '').toUpperCase(),
    titleName: cleanText(raw.titleName, 36, prev?.titleName || 'Sin título aún'),
    shipClass: cleanText(raw.shipClass, 32, prev?.shipClass || 'Balsa'),
    level: clampInt(raw.level, 1, 999, prev?.level ?? 1),
    bounty: clampInt(raw.bounty, 0, 10_000_000_000, prev?.bounty ?? 0),
    x: Math.round(clampFinite(raw.x, -250_000, 250_000, prevX) * 10) / 10,
    y: Math.round(clampFinite(raw.y, -250_000, 250_000, prevY) * 10) / 10,
    angle: Math.round(clampFinite(raw.angle, -Math.PI * 2, Math.PI * 2, prev?.angle ?? 0) * 1000) / 1000,
    raftX: Math.round(clampFinite(raw.raftX, -250_000, 250_000, prevRaftX) * 10) / 10,
    raftY: Math.round(clampFinite(raw.raftY, -250_000, 250_000, prevRaftY) * 10) / 10,
    raftLevel: clampInt(raw.raftLevel, 1, 20, prev?.raftLevel ?? 1),
    raftAngle:
      Math.round(clampFinite(raw.raftAngle, -Math.PI * 2, Math.PI * 2, prev?.raftAngle ?? 0) * 1000) / 1000,
    onRaft: Boolean(raw.onRaft),
    swimming: Boolean(raw.swimming),
    piloting: Boolean(raw.piloting),
    donorSkin: Boolean(raw.donorSkin),
    hpPct: clampInt(raw.hpPct, 0, 100, prev?.hpPct ?? 100),
    barrierActive: Boolean(raw.barrierActive),
    instanceId: cleanText(raw.instanceId, 80, ''),
    updatedAt: Date.now(),
  };
}

export function createEmptyRoomNewspaper(): ServerRoomNewspaper {
  return {
    edition: 1,
    lastDayPublished: 1,
    articles: [],
  };
}

export function sanitizeNewsArticle(
  raw: unknown,
  authorName: string,
  seq?: number
): ServerRoomNewsArticle | null {
  if (!isPlainObject(raw)) return null;
  const headline = cleanText(raw.headline, 140, '');
  const body = cleanText(raw.body, 420, '');
  if (!headline || !body) return null;
  const existingSeq =
    typeof raw.seq === 'number' && Number.isFinite(raw.seq)
      ? clampInt(raw.seq, 1, Number.MAX_SAFE_INTEGER, 1)
      : undefined;
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
      ? clampInt(raw.createdAt, 1, Number.MAX_SAFE_INTEGER, Date.now())
      : Date.now();
  return {
    id: cleanText(raw.id, 64, `rnews_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
    category: cleanText(raw.category, 24, 'SALA'),
    headline,
    body,
    day: clampInt(raw.day, 1, 99999, 1),
    authorName: cleanText(raw.authorName, 24, authorName),
    viaAi: Boolean(raw.viaAi),
    createdAt,
    ...(seq !== undefined
      ? { seq: clampInt(seq, 1, Number.MAX_SAFE_INTEGER, 1) }
      : existingSeq !== undefined
        ? { seq: existingSeq }
        : {}),
  };
}

export function sanitizeRoomChatMsg(raw: unknown): ServerRoomChatMsg | null {
  if (!isPlainObject(raw)) return null;
  const id = cleanText(raw.id, 64, '');
  const text = cleanText(raw.text, 220, '');
  if (!id || !text) return null;
  const seq =
    typeof raw.seq === 'number' && Number.isFinite(raw.seq)
      ? clampInt(raw.seq, 1, Number.MAX_SAFE_INTEGER, 1)
      : undefined;
  return {
    id,
    senderId: cleanText(raw.senderId, 36, 'system'),
    senderName: cleanText(raw.senderName, 24, 'Capitán'),
    text,
    createdAt: clampInt(raw.createdAt, 1, Number.MAX_SAFE_INTEGER, Date.now()),
    ...(seq !== undefined ? { seq } : {}),
    ...(raw.system ? { system: true } : {}),
  };
}

export function sanitizeRoomSharedEvent(raw: unknown): ServerRoomSharedEvent | null {
  if (!isPlainObject(raw)) return null;
  const id = cleanText(raw.id, 64, '');
  const label = cleanText(raw.label, 64, '');
  if (!id || !label) return null;
  const kind: ServerRoomSharedEvent['kind'] =
    raw.kind === 'boss' || raw.kind === 'war' || raw.kind === 'discovery'
      ? raw.kind
      : 'combat_ping';
  const seq =
    typeof raw.seq === 'number' && Number.isFinite(raw.seq)
      ? clampInt(raw.seq, 1, Number.MAX_SAFE_INTEGER, 1)
      : undefined;
  return {
    id,
    kind,
    label,
    x: clampInt(raw.x, -250_000, 250_000, 0),
    y: clampInt(raw.y, -250_000, 250_000, 0),
    authorName: cleanText(raw.authorName, 24, 'Capitán'),
    createdAt: clampInt(raw.createdAt, 1, Number.MAX_SAFE_INTEGER, Date.now()),
    expiresAt: clampInt(raw.expiresAt, 1, Number.MAX_SAFE_INTEGER, Date.now() + 90_000),
    ...(seq !== undefined ? { seq } : {}),
  };
}

export function sanitizeRoomClan(raw: unknown): ServerRoomClan | null {
  if (!isPlainObject(raw)) return null;
  const id = cleanText(raw.id, 36, '');
  const name = cleanText(raw.name, 26, '');
  const tag = cleanText(raw.tag, 5, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const ownerId = sanitizePlayerId(raw.ownerId, '');
  if (!id || !name || !tag || !ownerId) return null;
  const rawMemberIds = Array.isArray(raw.memberIds) ? raw.memberIds : [];
  const rawMemberNames = Array.isArray(raw.memberNames) ? raw.memberNames : [];
  const memberIds: string[] = [];
  const memberNames: string[] = [];
  for (let i = 0; i < rawMemberIds.length && memberIds.length < MAX_PLAYERS_PER_ROOM; i++) {
    const mid = sanitizePlayerId(rawMemberIds[i], '');
    if (!mid || memberIds.includes(mid)) continue;
    memberIds.push(mid);
    memberNames.push(cleanText(rawMemberNames[i], 24, 'Capitán'));
  }
  if (memberIds.length === 0) return null;
  const rawBotIds = Array.isArray(raw.botMemberIds) ? raw.botMemberIds : [];
  const rawBotNames = Array.isArray(raw.botMemberNames) ? raw.botMemberNames : [];
  const botMemberIds: string[] = [];
  const botMemberNames: string[] = [];
  for (let i = 0; i < rawBotIds.length && botMemberIds.length < 5; i++) {
    const bid = cleanText(rawBotIds[i], 28, '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!bid.startsWith('BOT-') || bid === 'BOT-ROGER' || botMemberIds.includes(bid)) continue;
    botMemberIds.push(bid);
    botMemberNames.push(cleanText(rawBotNames[i], 28, bid));
  }
  return {
    id,
    name,
    tag,
    ownerId: memberIds.includes(ownerId) ? ownerId : memberIds[0],
    ownerName: cleanText(raw.ownerName, 24, memberNames[0] || 'Capitán'),
    level: clampInt(raw.level, 1, 20, 1),
    memberIds,
    memberNames,
    botMemberIds,
    botMemberNames,
    perks: Array.isArray(raw.perks)
      ? raw.perks.slice(0, 12).map((p) => cleanText(p, 24, '')).filter(Boolean)
      : [],
    createdAt: clampInt(raw.createdAt, 1, Number.MAX_SAFE_INTEGER, Date.now()),
  };
}

export function sanitizeClaimedIsland(
  raw: unknown,
  forceOffline = false
): ServerClaimedIsland | null {
  if (!isPlainObject(raw)) return null;
  const islandId = cleanText(raw.islandId, 48, '');
  const ownerId = sanitizePlayerId(raw.ownerId, '');
  if (!islandId || !ownerId) return null;
  return {
    islandId,
    islandName: cleanText(raw.islandName, 40, 'Isla Reclamada'),
    chunkKey: cleanText(raw.chunkKey, 24, ''),
    ownerId,
    ownerName: cleanText(raw.ownerName, 24, 'Capitán'),
    clanId: cleanText(raw.clanId, 36, ''),
    clanTag: cleanText(raw.clanTag, 8, '').toUpperCase(),
    x: clampInt(raw.x, -250_000, 250_000, 0),
    y: clampInt(raw.y, -250_000, 250_000, 0),
    radius: clampInt(raw.radius, 220, 900, 500),
    online: forceOffline ? false : Boolean(raw.online),
    updatedAt: clampInt(raw.updatedAt, 1, Number.MAX_SAFE_INTEGER, Date.now()),
  };
}

export function sanitizeRoomReputation(raw: unknown): ServerRoomReputation | null {
  if (!isPlainObject(raw)) return null;
  const playerId = sanitizePlayerId(raw.playerId, '');
  if (!playerId) return null;
  return {
    playerId,
    name: cleanText(raw.name, 24, 'Capitán Libre'),
    bounty: clampInt(raw.bounty, 0, 10_000_000_000, 0),
    titleName: cleanText(raw.titleName, 36, 'Sin título aún'),
    clanId: cleanText(raw.clanId, 36, ''),
    clanTag: cleanText(raw.clanTag, 8, '').toUpperCase(),
    pvpWins: clampInt(raw.pvpWins, 0, 100_000, 0),
    updatedAt: clampInt(raw.updatedAt, 1, Number.MAX_SAFE_INTEGER, Date.now()),
  };
}

export function sanitizeRoomDrop(raw: unknown, fallbackOwnerId: string): ServerRoomDrop | null {
  if (!isPlainObject(raw)) return null;
  const syncId = cleanText(raw.syncId, 64, '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!syncId || syncId.length < 4) return null;
  const ownerId = sanitizePlayerId(raw.ownerId, fallbackOwnerId);
  const kind: ServerRoomDrop['kind'] =
    raw.kind === 'devil_fruit' || raw.kind === 'weapon' || raw.kind === 'pvp_chest'
      ? raw.kind
      : 'resource';
  const dfKind =
    raw.devilFruitKind === 'onda' || raw.devilFruitKind === 'hielo' || raw.devilFruitKind === 'gravedad'
      ? raw.devilFruitKind
      : undefined;
  let chestLoot: Record<string, number> | undefined;
  if (kind === 'pvp_chest' && isPlainObject(raw.chestLoot)) {
    chestLoot = {};
    for (const [k, val] of Object.entries(raw.chestLoot)) {
      if (!ALLOWED_CHEST_KEYS.has(k)) continue;
      const n = clampInt(val, 0, 25, 0);
      if (n > 0) chestLoot[k] = n;
    }
  }
  const defaultMaxAge = kind === 'pvp_chest' ? 95 : 52;
  const maxAge =
    kind === 'devil_fruit'
      ? undefined
      : typeof raw.maxAge === 'number' && Number.isFinite(raw.maxAge)
        ? Math.round(clampFinite(raw.maxAge, 10, 180, defaultMaxAge) * 10) / 10
        : defaultMaxAge;
  const age =
    kind === 'devil_fruit'
      ? undefined
      : typeof raw.age === 'number' && Number.isFinite(raw.age)
        ? Math.round(clampFinite(raw.age, 0, 175, 0) * 100) / 100
        : 0;
  return {
    syncId,
    ownerId,
    kind,
    devilFruitKind: dfKind,
    resourceKey: typeof raw.resourceKey === 'string' ? cleanText(raw.resourceKey, 24, 'mad') : undefined,
    amount: typeof raw.amount === 'number' ? clampInt(raw.amount, 1, 200, 1) : undefined,
    weaponId: typeof raw.weaponId === 'string' ? cleanText(raw.weaponId, 36, '') : undefined,
    floatingOnWater: Boolean(raw.floatingOnWater),
    chestLoot,
    label: cleanText(raw.label, 48, kind === 'pvp_chest' ? 'Cofre PvP' : 'Botín de Sala'),
    color: cleanText(raw.color, 24, '#fb923c'),
    x: Math.round(clampFinite(raw.x, -250_000, 250_000, 0) * 10) / 10,
    y: Math.round(clampFinite(raw.y, -250_000, 250_000, 0) * 10) / 10,
    vx: Math.round(clampFinite(raw.vx, -120, 120, 0) * 10) / 10,
    vy: Math.round(clampFinite(raw.vy, -120, 120, 0) * 10) / 10,
    bob: Math.round(clampFinite(raw.bob, 0, 12, 0) * 100) / 100,
    ...(age !== undefined ? { age } : {}),
    ...(maxAge !== undefined ? { maxAge } : {}),
    createdAt: Date.now(),
  };
}

const ALLOWED_STRUCTURE_KINDS = new Set([
  'shelter',
  'turret',
  'extractor',
  'hq',
  'warehouse',
  'nuclear_bunker',
  'settlement',
  'wall',
  'radio_antenna',
  'nuclear_lab',
  'nuclear_reactor',
  'distillery',
  'patrol_dock',
  'house',
  'barracks',
  'mill',
  'blacksmith',
  'market',
  'watchtower',
  'forge_gate',
]);

const ALLOWED_NODE_KINDS = new Set([
  'tree',
  'rock',
  'coal',
  'iron',
  'gold_vein',
  'titanium',
  'crystal',
  'tech_wreck',
  'chest',
  'pirate_camp',
  'village',
  'fishing_post',
  'abandoned_ruin',
  'abandoned_lighthouse',
  'shipwreck',
  'abandoned_bunker',
  'radio_tower',
  'zombie_grave',
  'mystery_monolith',
  'easter_egg',
  'marine_checkpoint',
  'marine_hq',
  'campfire',
]);

export function sanitizeWorldEntityDelta(
  raw: unknown,
  updatedBy: string,
  seq = 1
): ServerWorldEntityDelta | null {
  if (!isPlainObject(raw)) return null;
  const id = cleanText(raw.id, 64, '');
  const islandId = cleanText(raw.islandId, 48, '');
  if (!id || !islandId) return null;
  const kind: ServerWorldEntityDelta['kind'] =
    raw.kind === 'camp' ||
    raw.kind === 'monolith' ||
    raw.kind === 'structure' ||
    raw.kind === 'resource_node'
      ? raw.kind
      : 'antenna';
  const maxHp = clampInt(raw.maxHp, 1, 100_000, 100);
  const depleted = Boolean(raw.depleted);
  const rawStructKind = typeof raw.structureKind === 'string' ? cleanText(raw.structureKind, 32, '') : '';
  const structureKind = kind === 'structure' && ALLOWED_STRUCTURE_KINDS.has(rawStructKind)
    ? rawStructKind
    : kind === 'structure'
      ? 'watchtower'
      : undefined;
  const rawNodeKind = typeof raw.nodeKind === 'string' ? cleanText(raw.nodeKind, 32, '') : '';
  const nodeKind = rawNodeKind && ALLOWED_NODE_KINDS.has(rawNodeKind) ? rawNodeKind : undefined;
  return {
    id,
    kind,
    nodeKind,
    islandId,
    x: clampInt(raw.x, -250_000, 250_000, 0),
    y: clampInt(raw.y, -250_000, 250_000, 0),
    hp: depleted ? 0 : clampInt(raw.hp, 0, maxHp, 0),
    maxHp,
    depleted,
    respawnAt:
      typeof raw.respawnAt === 'number' && Number.isFinite(raw.respawnAt)
        ? Math.max(0, Math.floor(raw.respawnAt))
        : undefined,
    structureKind,
    structureLevel: kind === 'structure' ? clampInt(raw.structureLevel, 1, 10, 1) : undefined,
    customName: typeof raw.customName === 'string' && raw.customName.trim() ? cleanText(raw.customName, 48, '') : undefined,
    clanId: typeof raw.clanId === 'string' && raw.clanId.trim() ? cleanText(raw.clanId, 36, '') : undefined,
    winnerId: typeof raw.winnerId === 'string' && raw.winnerId.trim() ? cleanText(raw.winnerId, 32, '') : undefined,
    seq: clampInt(seq, 1, Number.MAX_SAFE_INTEGER, 1),
    updatedBy: cleanText(updatedBy, 24, 'Capitán'),
    updatedAt: Date.now(),
  };
}

export function pruneRoomDropsAndClaims<TSocket = WebSocket>(room: MultiplayerRoom<TSocket>, now = Date.now()): void {
  for (const [did, drop] of room.roomDrops.entries()) {
    const ttlMs =
      drop.kind === 'devil_fruit'
        ? 180_000
        : Math.min(
            180_000,
            Math.max(15_000, ((drop.maxAge ?? (drop.kind === 'pvp_chest' ? 95 : 52)) - (drop.age ?? 0)) * 1000)
          );
    if (now - drop.createdAt > ttlMs) room.roomDrops.delete(did);
  }
  for (const [did, claimedAt] of room.claimedDropIds.entries()) {
    if (now - claimedAt > 240_000) room.claimedDropIds.delete(did);
  }
  while (room.claimedDropIds.size > MAX_CLAIMED_DROP_HISTORY) {
    const oldest = room.claimedDropIds.keys().next().value;
    if (!oldest) break;
    room.claimedDropIds.delete(oldest);
  }
}

export function deriveRoomSeed(roomId: string, randomize = false): number {
  let h = 2166136261;
  for (let i = 0; i < roomId.length; i++) {
    h ^= roomId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const base = (h >>> 0) % 1_000_000;
  if (!randomize) return Math.max(1, base);
  const randOffset = Math.floor(Math.random() * 900_000) + 100_000;
  return (base ^ randOffset) >>> 0 || 1;
}

const ALLOWED_ENEMY_KINDS = new Set([
  'bandit_grunt',
  'bandit_thief',
  'bandit_gunner',
  'bandit_boss',
  'crab',
  'jelly',
  'shark',
  'kraken',
  'leviathan',
  'leviathan_baby',
  'leviathan_adult',
  'leviathan_elder',
  'zombie_walker',
  'zombie_brute',
  'zombie_spitter',
  'hacker_jammer',
  'hacker_siphoner',
  'hacker_corsair',
  'abysmal_eel',
  'abysmal_knight',
  'abysmal_siren',
  'abysmal_warden',
  'abysmal_angler',
  'abysmal_golem',
  'abysmal_empress',
  'abysmal_behemoth',
  'abysmal_necromancer',
  'abysmal_hydra',
  'abysmal_sovereign',
  'marine_patrol',
  'marine_captain',
  'marine_vice_admiral',
  'marine_admiral',
  'marine_fleet_admiral',
  'gov_agent',
  'cross_guild_enforcer',
  'bounty_hunter',
  'rev_raider',
  'rev_commander',
  'island_raptor',
  'magma_golem',
  'frost_yeti',
  'jungle_hydra',
  'sand_basilisk',
  'dna_chimera',
]);

export function sanitizeRoomEnemy(raw: unknown, fallbackOwnerId: string): ServerRoomEnemy | null {
  if (!isPlainObject(raw)) return null;
  const syncId = cleanText(raw.syncId, 64, '').replace(/[^A-Za-z0-9_.:-]/g, '');
  if (!syncId || syncId.length < 4) return null;
  const rawKind = cleanText(raw.kind, 32, 'bandit_grunt');
  if (!ALLOWED_ENEMY_KINDS.has(rawKind)) return null;
  const maxHp = clampInt(raw.maxHp, 5, 250_000, 60);
  const hp = clampInt(raw.hp, 0, maxHp, maxHp);
  const stage =
    raw.leviathanStage === 'baby' || raw.leviathanStage === 'adult' || raw.leviathanStage === 'elder'
      ? raw.leviathanStage
      : undefined;
  return {
    syncId,
    kind: rawKind,
    name: cleanText(raw.name, 42, 'Enemigo'),
    x: Math.round(clampFinite(raw.x, -250_000, 250_000, 0) * 10) / 10,
    y: Math.round(clampFinite(raw.y, -250_000, 250_000, 0) * 10) / 10,
    vx: Math.round(clampFinite(raw.vx, -600, 600, 0) * 10) / 10,
    vy: Math.round(clampFinite(raw.vy, -600, 600, 0) * 10) / 10,
    hp,
    maxHp,
    dmg: clampInt(raw.dmg, 0, 4000, 12),
    speed: Math.round(clampFinite(raw.speed, 10, 450, 90)),
    radius: Math.round(clampFinite(raw.radius, 8, 260, 15)),
    color: cleanText(raw.color, 24, '#fb7185'),
    fameReward: clampInt(raw.fameReward, 0, 5000, 20),
    homeX:
      typeof raw.homeX === 'number' && Number.isFinite(raw.homeX)
        ? Math.round(clampFinite(raw.homeX, -250_000, 250_000, 0))
        : undefined,
    homeY:
      typeof raw.homeY === 'number' && Number.isFinite(raw.homeY)
        ? Math.round(clampFinite(raw.homeY, -250_000, 250_000, 0))
        : undefined,
    territoryRadius:
      typeof raw.territoryRadius === 'number' && Number.isFinite(raw.territoryRadius)
        ? clampInt(raw.territoryRadius, 80, 1500, 350)
        : undefined,
    isBoss: Boolean(raw.isBoss),
    isSemiBoss: Boolean(raw.isSemiBoss),
    isLeviathan: Boolean(raw.isLeviathan),
    leviathanStage: stage,
    rankMult:
      typeof raw.rankMult === 'number' && Number.isFinite(raw.rankMult)
        ? Math.round(clampFinite(raw.rankMult, 0.4, 8, 1) * 100) / 100
        : undefined,
    provoked: Boolean(raw.provoked),
    alerted: Boolean(raw.alerted),
    targetPlayerId:
      typeof raw.targetPlayerId === 'string' && raw.targetPlayerId.trim()
        ? cleanText(raw.targetPlayerId, 32, '').replace(/[^A-Za-z0-9_.-]/g, '') || undefined
        : undefined,
    alive: hp > 0 && raw.alive !== false,
    ownerId: sanitizePlayerId(raw.ownerId, fallbackOwnerId),
    updatedAt: Date.now(),
  };
}

export function sanitizeRoomEnemyPosUpdate(raw: unknown): ServerRoomEnemyPosUpdate | null {
  if (!isPlainObject(raw)) return null;
  const syncId = cleanText(raw.syncId, 64, '').replace(/[^A-Za-z0-9_.:-]/g, '');
  if (!syncId) return null;
  const targetPlayerId =
    typeof raw.targetPlayerId === 'string' && raw.targetPlayerId.trim()
      ? cleanText(raw.targetPlayerId, 32, '').replace(/[^A-Za-z0-9_.-]/g, '') || undefined
      : undefined;
  return {
    syncId,
    x: Math.round(clampFinite(raw.x, -250_000, 250_000, 0) * 10) / 10,
    y: Math.round(clampFinite(raw.y, -250_000, 250_000, 0) * 10) / 10,
    vx: Math.round(clampFinite(raw.vx, -600, 600, 0) * 10) / 10,
    vy: Math.round(clampFinite(raw.vy, -600, 600, 0) * 10) / 10,
    provoked: typeof raw.provoked === 'boolean' ? raw.provoked : undefined,
    alerted: typeof raw.alerted === 'boolean' ? raw.alerted : undefined,
    ...(targetPlayerId ? { targetPlayerId } : {}),
  };
}

export function pruneRoomEnemies<TSocket = WebSocket>(room: MultiplayerRoom<TSocket>, now = Date.now()): ServerRoomEnemy[] {
  const respawned: ServerRoomEnemy[] = [];
  for (const [sid, en] of room.roomEnemies.entries()) {
    if (!en.alive && en.respawnAt && now >= en.respawnAt) {
      room.roomEnemies.delete(sid);
      room.defeatedEnemyIds.delete(sid);
      respawned.push(en);
      continue;
    }
    if (en.alive && now - en.updatedAt > 180_000) {
      room.roomEnemies.delete(sid);
    }
  }
  for (const [sid, defAt] of room.defeatedEnemyIds.entries()) {
    if (now - defAt > 75_000) {
      room.defeatedEnemyIds.delete(sid);
    }
  }
  while (room.roomEnemies.size > MAX_ENEMIES_PER_ROOM) {
    const oldest = room.roomEnemies.keys().next().value;
    if (!oldest) break;
    room.roomEnemies.delete(oldest);
  }
  return respawned;
}

const ALLOWED_ANIMAL_KINDS = new Set([
  'chicken',
  'pig',
  'goat',
  'boar',
  'scorpion',
  'wolf',
  'jaguar',
  'salamander',
  'frost_bear',
  'sand_drake',
  'abyss_stalker',
  'celestial_stag',
]);

export function sanitizeRoomAnimal(
  raw: unknown,
  fallbackOwnerId: string,
  seq = 1
): ServerRoomAnimal | null {
  if (!isPlainObject(raw)) return null;
  const syncId = cleanText(raw.syncId, 64, '').replace(/[^A-Za-z0-9_.:-]/g, '');
  if (!syncId || syncId.length < 4) return null;
  const rawKind = cleanText(raw.kind, 24, 'chicken');
  if (!ALLOWED_ANIMAL_KINDS.has(rawKind)) return null;
  const islandId = cleanText(raw.islandId, 48, '');
  if (!islandId) return null;
  const maxHp = clampInt(raw.maxHp, 5, 1000, 30);
  const hp = clampInt(raw.hp, 0, maxHp, maxHp);
  return {
    syncId,
    kind: rawKind as ServerRoomAnimal['kind'],
    name: cleanText(raw.name, 36, 'Animal'),
    islandId,
    isWild: Boolean(raw.isWild),
    capturable: Boolean(raw.capturable),
    x: Math.round(clampFinite(raw.x, -250_000, 250_000, 0) * 10) / 10,
    y: Math.round(clampFinite(raw.y, -250_000, 250_000, 0) * 10) / 10,
    vx: Math.round(clampFinite(raw.vx, -300, 300, 0) * 10) / 10,
    vy: Math.round(clampFinite(raw.vy, -300, 300, 0) * 10) / 10,
    hp,
    maxHp,
    dmg: clampInt(raw.dmg, 0, 120, 0),
    radius: clampInt(raw.radius, 6, 32, 11),
    alive: hp > 0 && raw.alive !== false && !raw.capturedBy,
    capturedBy:
      typeof raw.capturedBy === 'string' && raw.capturedBy.trim()
        ? cleanText(raw.capturedBy, 32, '')
        : undefined,
    ownerId: sanitizePlayerId(raw.ownerId, fallbackOwnerId),
    seq: clampInt(seq, 1, Number.MAX_SAFE_INTEGER, 1),
    updatedAt: Date.now(),
  };
}

export function sanitizeRoomAnimalPosUpdate(raw: unknown): ServerRoomAnimalPosUpdate | null {
  if (!isPlainObject(raw)) return null;
  const syncId = cleanText(raw.syncId, 64, '').replace(/[^A-Za-z0-9_.:-]/g, '');
  if (!syncId) return null;
  return {
    syncId,
    x: Math.round(clampFinite(raw.x, -250_000, 250_000, 0) * 10) / 10,
    y: Math.round(clampFinite(raw.y, -250_000, 250_000, 0) * 10) / 10,
    vx: Math.round(clampFinite(raw.vx, -300, 300, 0) * 10) / 10,
    vy: Math.round(clampFinite(raw.vy, -300, 300, 0) * 10) / 10,
  };
}

export function pruneRoomAnimals<TSocket = WebSocket>(room: MultiplayerRoom<TSocket>, now = Date.now()): ServerRoomAnimal[] {
  const respawned: ServerRoomAnimal[] = [];
  for (const [sid, an] of room.roomAnimals.entries()) {
    if (!an.alive && an.respawnAt && now >= an.respawnAt) {
      room.roomAnimals.delete(sid);
      room.defeatedAnimalIds.delete(sid);
      respawned.push(an);
      continue;
    }
    if (an.alive && now - an.updatedAt > 240_000) {
      room.roomAnimals.delete(sid);
    }
  }
  for (const [sid, defAt] of room.defeatedAnimalIds.entries()) {
    if (now - defAt > 120_000) {
      room.defeatedAnimalIds.delete(sid);
    }
  }
  while (room.roomAnimals.size > MAX_ANIMALS_PER_ROOM) {
    const oldest = room.roomAnimals.keys().next().value;
    if (!oldest) break;
    room.roomAnimals.delete(oldest);
  }
  return respawned;
}

const ALLOWED_BOT_TIERS = new Set(['novato', 'supernova', 'guerrero_mar', 'emperador', 'rey_pirata']);
const ALLOWED_BOT_PERSONALITIES = new Set(['temerario', 'calculador', 'mercader', 'territorial', 'ambicioso']);

export function sanitizeRoomBot(raw: unknown, seq = 1): ServerRoomBot | null {
  if (!isPlainObject(raw)) return null;
  const id = cleanText(raw.id, 32, '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!id || !id.startsWith('BOT-')) return null;
  const rawTier = cleanText(raw.tier, 20, 'supernova');
  const tier = (ALLOWED_BOT_TIERS.has(rawTier) ? rawTier : 'supernova') as ServerRoomBot['tier'];
  const rawPers = typeof raw.personality === 'string' ? cleanText(raw.personality, 20, '') : '';
  const personality = ALLOWED_BOT_PERSONALITIES.has(rawPers)
    ? (rawPers as ServerRoomBot['personality'])
    : undefined;
  const maxHp = clampInt(raw.maxHp, 80, 25_000, 360);
  const hp = clampInt(raw.hp, 0, maxHp, maxHp);

  return {
    id,
    name: cleanText(raw.name, 36, 'Capitán Rival'),
    titleName: cleanText(raw.titleName, 36, 'Navegante'),
    roleLabel: cleanText(raw.roleLabel, 36, 'Corsario'),
    tier,
    personality,
    powerScore:
      typeof raw.powerScore === 'number' && Number.isFinite(raw.powerScore)
        ? Math.round(clampFinite(raw.powerScore, 0, 500, 20) * 10) / 10
        : undefined,
    clanId: typeof raw.clanId === 'string' && raw.clanId.trim() ? cleanText(raw.clanId, 36, '') : undefined,
    clanTag: typeof raw.clanTag === 'string' && raw.clanTag.trim() ? cleanText(raw.clanTag, 8, '').toUpperCase() : undefined,
    shipClass: cleanText(raw.shipClass, 32, 'Bergantín'),
    raftLevel: clampInt(raw.raftLevel, 1, 20, 2),
    x: Math.round(clampFinite(raw.x, -250_000, 250_000, 0) * 10) / 10,
    y: Math.round(clampFinite(raw.y, -250_000, 250_000, 0) * 10) / 10,
    vx: Math.round(clampFinite(raw.vx, -400, 400, 0) * 10) / 10,
    vy: Math.round(clampFinite(raw.vy, -400, 400, 0) * 10) / 10,
    angle: Math.round(clampFinite(raw.angle, -Math.PI * 2, Math.PI * 2, 0) * 1000) / 1000,
    hp,
    maxHp,
    bounty: clampInt(raw.bounty, 0, 10_000_000_000, 0),
    isRevolutionary: Boolean(raw.isRevolutionary),
    isSabo: Boolean(raw.isSabo),
    alliedWithPlayer: Boolean(raw.alliedWithPlayer),
    alliedBotIds: Array.isArray(raw.alliedBotIds)
      ? raw.alliedBotIds.slice(0, 8).map((v) => cleanText(v, 32, '')).filter(Boolean)
      : undefined,
    onLand: Boolean(raw.onLand),
    landIslandId: typeof raw.landIslandId === 'string' ? cleanText(raw.landIslandId, 48, '') : null,
    landAnchorX:
      typeof raw.landAnchorX === 'number' && Number.isFinite(raw.landAnchorX)
        ? Math.round(clampFinite(raw.landAnchorX, -250_000, 250_000, 0) * 10) / 10
        : undefined,
    landAnchorY:
      typeof raw.landAnchorY === 'number' && Number.isFinite(raw.landAnchorY)
        ? Math.round(clampFinite(raw.landAnchorY, -250_000, 250_000, 0) * 10) / 10
        : undefined,
    landTargetX:
      typeof raw.landTargetX === 'number' && Number.isFinite(raw.landTargetX)
        ? Math.round(clampFinite(raw.landTargetX, -250_000, 250_000, 0) * 10) / 10
        : undefined,
    landTargetY:
      typeof raw.landTargetY === 'number' && Number.isFinite(raw.landTargetY)
        ? Math.round(clampFinite(raw.landTargetY, -250_000, 250_000, 0) * 10) / 10
        : undefined,
    landAngle:
      typeof raw.landAngle === 'number' && Number.isFinite(raw.landAngle)
        ? Math.round(clampFinite(raw.landAngle, -Math.PI * 2, Math.PI * 2, 0) * 1000) / 1000
        : undefined,
    garrisoned: Boolean(raw.garrisoned),
    evadingStrongThreat: Boolean(raw.evadingStrongThreat),
    targetX: Math.round(clampFinite(raw.targetX, -250_000, 250_000, 0) * 10) / 10,
    targetY: Math.round(clampFinite(raw.targetY, -250_000, 250_000, 0) * 10) / 10,
    speech: typeof raw.speech === 'string' && raw.speech.trim() ? cleanText(raw.speech, 64, '') : undefined,
    speechT:
      typeof raw.speechT === 'number' && Number.isFinite(raw.speechT)
        ? Math.round(clampFinite(raw.speechT, 0, 8, 0) * 10) / 10
        : undefined,
    seq: clampInt(seq, 1, Number.MAX_SAFE_INTEGER, 1),
    updatedAt: Date.now(),
  };
}

const AGENT_SUB_TEMPLATES: Array<{
  domain: ServerAgentRoleDomain;
  label: string;
  defaultPriority: ServerAgentCachePriority;
  defaultFocus: string;
  specialties: Array<{ suffix: string; specialty: string; priority: ServerAgentCachePriority }>;
}> = [
  {
    domain: 'sector_cache',
    label: 'Sub-Agente Sectores & Entidades',
    defaultPriority: 'high',
    defaultFocus: 'Chunks cercanos al capitán/cámara',
    specialties: [
      { suffix: 'chunk_layout', specialty: 'Geometría y nodos de chunk', priority: 'high' },
      { suffix: 'entity_summary', specialty: 'Resumen de entidades activas', priority: 'high' },
    ],
  },
  {
    domain: 'entity_ai_cache',
    label: 'Sub-Agente IA Táctica',
    defaultPriority: 'high',
    defaultFocus: 'Consultas activas de IA',
    specialties: [
      { suffix: 'ai_step', specialty: 'Consultas stepEntityAiHybrid', priority: 'high' },
      { suffix: 'threat_eval', specialty: 'Evaluación táctica cercana', priority: 'normal' },
    ],
  },
  {
    domain: 'dna_gen_cache',
    label: 'Sub-Agente ADN & Fenotipos',
    defaultPriority: 'normal',
    defaultFocus: 'Fenotipos de fauna y criaturas',
    specialties: [
      { suffix: 'fauna_dna', specialty: 'ADN y fenotipo de criaturas', priority: 'normal' },
      { suffix: 'biome_traits', specialty: 'Rasgos adaptativos por bioma', priority: 'low' },
    ],
  },
  {
    domain: 'room_sync',
    label: 'Sub-Agente Sincronía de Sala',
    defaultPriority: 'high',
    defaultFocus: 'Replicación priorizada P2P/Sala',
    specialties: [
      { suffix: 'cache_relay', specialty: 'Difusión room_agent_cache_share', priority: 'high' },
      { suffix: 'failover_guard', specialty: 'Reasignación por salida de nodo', priority: 'high' },
    ],
  },
];

export function createInitialRoomAgentCompany(roomId: string | null, now = Date.now()): ServerRoomAgentCompanyState {
  const subAgents: ServerSubAgentDescriptor[] = AGENT_SUB_TEMPLATES.map((tpl) => ({
    domain: tpl.domain,
    label: tpl.label,
    coordinatorNodeId: 'standby',
    coordinatorNodeName: 'En espera',
    priority: tpl.defaultPriority,
    activeFocus: tpl.defaultFocus,
    specialists: tpl.specialties.map((sp) => ({
      id: `spec:${tpl.domain}:${sp.suffix}`,
      parentDomain: tpl.domain,
      specialty: sp.specialty,
      assignedNodeId: 'standby',
      assignedNodeName: 'En espera',
      priority: sp.priority,
      status: 'standby',
      tasksHandled: 0,
      updatedAt: now,
    })),
  }));

  return {
    roomId,
    motherAgentId: null,
    motherNodeName: 'Sin nodo activo',
    prioritizedFocus: 'Cercano al jugador/cámara + consultas activas',
    subAgents,
    connectedNodes: [],
    reassignmentCount: 0,
    seq: 1,
    updatedAt: now,
  };
}

export function recomputeRoomAgentCompany<TSocket = WebSocket>(room: MultiplayerRoom<TSocket>, now = Date.now()): boolean {
  if (!room.agentCompany) {
    room.agentCompany = createInitialRoomAgentCompany(room.id, now);
  }
  const players = Array.from(room.clients.values());
  const prev = room.agentCompany;

  if (players.length === 0) {
    const hadMother = prev.motherAgentId !== null || prev.connectedNodes.length > 0;
    prev.motherAgentId = null;
    prev.motherNodeName = 'Sin nodo activo';
    prev.connectedNodes = [];
    for (const sub of prev.subAgents) {
      sub.coordinatorNodeId = 'standby';
      sub.coordinatorNodeName = 'En espera';
      for (const sp of sub.specialists) {
        sp.assignedNodeId = 'standby';
        sp.assignedNodeName = 'En espera';
        sp.status = 'standby';
        sp.updatedAt = now;
      }
    }
    if (hadMother) {
      prev.seq += 1;
      prev.updatedAt = now;
    }
    return hadMother;
  }

  const prevMotherId = prev.motherAgentId;
  const stillConnectedMother = prevMotherId ? players.find((p) => p.id === prevMotherId) : undefined;
  const motherPlayer = stillConnectedMother || players[0];
  let reassignmentsThisPass = 0;
  if (prevMotherId && prevMotherId !== motherPlayer.id) {
    reassignmentsThisPass += 1;
  }

  const nodeSpecialtyCounts = new Map<string, number>();
  for (const p of players) nodeSpecialtyCounts.set(p.id, 0);

  prev.motherAgentId = motherPlayer.id;
  prev.motherNodeName = motherPlayer.name;
  prev.roomId = room.id;

  const connectedIds = new Set(players.map((p) => p.id));

  prev.subAgents.forEach((sub, subIdx) => {
    const preferredIdx = (subIdx + (players.length > 1 ? 1 : 0)) % players.length;
    const prevCoord = players.find((p) => p.id === sub.coordinatorNodeId);
    const nextCoord = prevCoord || players[preferredIdx];
    if (sub.coordinatorNodeId && sub.coordinatorNodeId !== 'standby' && !connectedIds.has(sub.coordinatorNodeId) && nextCoord.id !== sub.coordinatorNodeId) {
      reassignmentsThisPass += 1;
    }
    sub.coordinatorNodeId = nextCoord.id;
    sub.coordinatorNodeName = nextCoord.name;

    sub.specialists.forEach((sp, spIdx) => {
      const targetPlayer = players[(subIdx + spIdx) % players.length];
      const prevOwnerLeft =
        sp.assignedNodeId !== 'standby' &&
        !connectedIds.has(sp.assignedNodeId) &&
        sp.assignedNodeId !== targetPlayer.id;
      const keepExisting =
        sp.assignedNodeId !== 'standby' &&
        connectedIds.has(sp.assignedNodeId) &&
        players.length === 1;
      const chosen = keepExisting
        ? players.find((p) => p.id === sp.assignedNodeId) || targetPlayer
        : targetPlayer;

      if (prevOwnerLeft) {
        reassignmentsThisPass += 1;
        sp.status = 'reassigned';
      } else {
        sp.status = 'active';
      }
      sp.assignedNodeId = chosen.id;
      sp.assignedNodeName = chosen.name;
      sp.updatedAt = now;
      nodeSpecialtyCounts.set(chosen.id, (nodeSpecialtyCounts.get(chosen.id) || 0) + 1);
    });
  });

  const subCoordinatorIds = new Set(prev.subAgents.map((s) => s.coordinatorNodeId));
  prev.connectedNodes = players.map((p) => ({
    nodeId: p.id,
    nodeName: p.name,
    role: p.id === motherPlayer.id ? 'mother' : subCoordinatorIds.has(p.id) ? 'sub_coordinator' : 'specialist',
    activeSpecialties: nodeSpecialtyCounts.get(p.id) || 0,
  }));

  if (reassignmentsThisPass > 0) {
    prev.reassignmentCount += 1;
  }
  prev.seq += 1;
  prev.updatedAt = now;
  return true;
}

const ALLOWED_AGENT_DOMAINS = new Set<ServerAgentRoleDomain>([
  'sector_cache',
  'entity_ai_cache',
  'dna_gen_cache',
  'room_sync',
]);
const ALLOWED_AGENT_PRIORITIES = new Set<ServerAgentCachePriority>(['high', 'normal', 'low']);
const PRIORITY_WEIGHT_SERVER: Record<ServerAgentCachePriority, number> = {
  high: 3,
  normal: 2,
  low: 1,
};

export function sanitizeAgentCacheEntry(
  raw: unknown,
  fallbackOwnerId: string,
  fallbackOwnerName: string,
  now = Date.now()
): ServerRoomAgentCacheEntry | null {
  if (!isPlainObject(raw)) return null;
  const key = cleanText(raw.key, 96, '').replace(/[^A-Za-z0-9_.,:-]/g, '');
  if (key.length < 3) return null;

  const rawDomain = cleanText(raw.domain, 24, 'sector_cache') as ServerAgentRoleDomain;
  const domain: ServerAgentRoleDomain = ALLOWED_AGENT_DOMAINS.has(rawDomain) ? rawDomain : 'sector_cache';

  const rawPriority = cleanText(raw.priority, 12, 'normal') as ServerAgentCachePriority;
  const priority: ServerAgentCachePriority = ALLOWED_AGENT_PRIORITIES.has(rawPriority) ? rawPriority : 'normal';

  const cleanPayload = stripUnsafeKeys(raw.payload);
  if (cleanPayload === undefined) return null;

  try {
    const serialized = JSON.stringify(cleanPayload);
    if (!serialized || new TextEncoder().encode(serialized).length > MAX_AGENT_CACHE_PAYLOAD_BYTES) {
      return null;
    }
  } catch {
    return null;
  }

  const sectorKey =
    typeof raw.sectorKey === 'string' && raw.sectorKey.trim()
      ? cleanText(raw.sectorKey, 48, '').replace(/[^A-Za-z0-9_.,:-]/g, '')
      : undefined;

  return {
    key,
    domain,
    priority,
    seq: clampInt(raw.seq, 1, Number.MAX_SAFE_INTEGER, 1),
    ...(sectorKey ? { sectorKey } : {}),
    ownerNodeId: cleanText(raw.ownerNodeId, 36, fallbackOwnerId) || fallbackOwnerId,
    ownerNodeName: cleanText(raw.ownerNodeName, 36, fallbackOwnerName) || fallbackOwnerName,
    ...(typeof raw.checksum === 'string' && raw.checksum.trim()
      ? { checksum: cleanText(raw.checksum, 40, '') }
      : {}),
    ...(typeof raw.ttlMs === 'number' && Number.isFinite(raw.ttlMs)
      ? { ttlMs: clampInt(raw.ttlMs, 5_000, 3_600_000, 120_000) }
      : {}),
    updatedAt: now,
    payload: cleanPayload,
  };
}

export function pruneRoomAgentCache<TSocket = WebSocket>(room: MultiplayerRoom<TSocket>, now = Date.now()): void {
  if (!room.agentSharedCache) return;
  for (const [k, entry] of room.agentSharedCache.entries()) {
    if (entry.ttlMs && now - entry.updatedAt > entry.ttlMs) {
      room.agentSharedCache.delete(k);
    }
  }
  if (room.agentSharedCache.size <= MAX_AGENT_CACHE_ENTRIES_PER_ROOM) return;

  const sorted = Array.from(room.agentSharedCache.values()).sort((a, b) => {
    const pw = PRIORITY_WEIGHT_SERVER[a.priority] - PRIORITY_WEIGHT_SERVER[b.priority];
    if (pw !== 0) return pw; // low evicted before normal before high
    return a.updatedAt - b.updatedAt; // oldest first within priority
  });
  let toRemove = room.agentSharedCache.size - MAX_AGENT_CACHE_ENTRIES_PER_ROOM;
  for (const candidate of sorted) {
    if (toRemove <= 0) break;
    room.agentSharedCache.delete(candidate.key);
    toRemove -= 1;
  }
}


import { scryptSync, timingSafeEqual } from 'node:crypto';
import {
  SlidingWindowRateLimiter,
  WsActionLimiter,
  clampFinite,
  clampInt,
  cleanText,
  isPlainObject,
  isValidId,
  safeJsonParse,
  sanitizeAiAmbientInput,
  sanitizeAiDeathRoastInput,
  sanitizeAiNewspaperInput,
  sanitizeAiNpcChatInput,
  sanitizeLeaderboardSyncInput,
  sanitizePressEditionInput,
  sanitizeVoiceAudioPayload,
  sanitizeVoiceSignalPayload,
  stripUnsafeKeys,
  validateCloudSavePayload,
} from '../server/pureUtils.ts';
import {
  DAY_CYCLE_SECONDS_SERVER,
  MAX_ANIMALS_PER_ROOM,
  MAX_BOTS_PER_ROOM,
  MAX_CLANS_PER_ROOM,
  MAX_CUSTOM_ROOMS,
  MAX_DROPS_PER_ROOM,
  MAX_ENEMIES_PER_ROOM,
  MAX_ENTITY_DELTAS_PER_ROOM,
  MAX_PLAYERS_PER_ROOM,
  ROOM_WEATHER_INTERVAL_MS,
  ROOM_WEATHER_OPTIONS_SERVER,
  WORLD_GOV_DECREES_SERVER,
  type MultiplayerRoom,
  type ServerClaimedIsland,
  type ServerRoomAnimal,
  type ServerRoomAnimalPosUpdate,
  type ServerRoomAgentCacheEntry,
  type ServerRoomBot,
  type ServerRoomChatMsg,
  type ServerRoomClan,
  type ServerRoomDrop,
  type ServerRoomEnemy,
  type ServerRoomEnemyPosUpdate,
  type ServerRoomNewsArticle,
  type ServerRoomNewspaper,
  type ServerRoomPlayer,
  type ServerRoomReputation,
  type ServerRoomSharedEvent,
  createEmptyRoomNewspaper,
  createInitialRoomAgentCompany,
  createInitialRoomClockFields,
  deriveRoomSeed,
  pruneRoomAgentCache,
  pruneRoomAnimals,
  pruneRoomDropsAndClaims,
  pruneRoomEnemies,
  recomputeRoomAgentCompany,
  sanitizeAgentCacheEntry,
  sanitizeNewsArticle,
  sanitizeRoomAnimal,
  sanitizeRoomAnimalPosUpdate,
  sanitizeRoomBot,
  sanitizeRoomChatMsg,
  sanitizeRoomClan,
  sanitizeRoomDrop,
  sanitizeRoomEnemy,
  sanitizeRoomEnemyPosUpdate,
  sanitizeRoomPlayer,
  sanitizeRoomReputation,
  sanitizeRoomSharedEvent,
  sanitizeClaimedIsland,
  sanitizeWorldEntityDelta,
} from '../server/roomSanitizers.ts';

// ---------------------------------------------------------------------------
// Minimal Cloudflare Workers Runtime Types (avoids DOM vs @cloudflare/workers-types conflicts)
// ---------------------------------------------------------------------------

interface CfWebSocket extends WebSocket {
  accept?: () => void;
  serializeAttachment?: (attachment: unknown) => void;
  deserializeAttachment?: () => unknown;
}

declare const WebSocketPair: {
  new (): { 0: CfWebSocket; 1: CfWebSocket };
};

interface CfSqlCursor {
  toArray(): Record<string, unknown>[];
}

interface CfSqlStorage {
  exec(query: string, ...bindings: unknown[]): CfSqlCursor;
}

interface CfDurableObjectStorage {
  sql: CfSqlStorage;
  setAlarm(scheduledTime: number): Promise<void>;
  deleteAlarm(): Promise<void>;
  getAlarm(): Promise<number | null>;
}

interface CfDurableObjectState {
  id: { toString(): string };
  storage: CfDurableObjectStorage;
  acceptWebSocket(ws: CfWebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): CfWebSocket[];
}

interface CfDurableObjectStub {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface CfDurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): CfDurableObjectStub;
}

interface CfAssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS?: CfAssetsFetcher;
  MAREA_DO: CfDurableObjectNamespace;
  GEMINI_API_KEY?: string;
  DEV_VERIFY_PASSKEY?: string;
  VITE_TITAN_BRIDGE_URL?: string;
  VITE_TITAN_BRIDGE_TOKEN?: string;
}

// ---------------------------------------------------------------------------
// Constants & Shared Interfaces
// ---------------------------------------------------------------------------

const CREATOR_NAME = 'Rubén Darío Correa Cuellar';
const BREB_KEY = '@3155552964';
const ACTIVE_WINDOW_MS = 5 * 60 * 1000;
const MAX_REPUTATIONS_PER_ROOM = 60;
const MAX_PERSISTED_ROOMS = 64;
const MAX_TOTAL_WS_CLIENTS = 120;
const MAX_WS_CLIENTS_PER_IP = 12;
const MAX_WS_BUFFERED_BYTES = 512 * 1024;
const WS_TRAFFIC_WINDOW_MS = 5000;
const WS_TRAFFIC_SOFT_LIMIT = 900;
const WS_TRAFFIC_HARD_LIMIT = 1800;
const WS_CONTROL_MESSAGE_TYPES = new Set(['ping', 'leave_room', 'join_room']);
const WS_STREAM_COALESCE_TYPES = new Set([
  'player_state',
  'combat_fx',
  'room_enemies_pos',
  'room_animals_pos',
  'sync_room_bots',
  'voice_audio',
  'room_agent_cache_share',
]);
const DEV_SCRYPT_SALT = 'one_pice_breb_dev_salt_v1';
const DEV_SCRYPT_DIGEST_HEX = 'd73e867dae14ccd1207c1d5b3745354d4189742690ee4224ae80a89cd6dca8b8';

const DEFAULT_ROOMS: Array<{ id: string; name: string }> = [
  { id: 'mar-este-1', name: 'Mar del Este · Sala 1' },
  { id: 'grand-line-2', name: 'Ruta Grand Line · Sala 2' },
  { id: 'nuevo-mundo-3', name: 'Nuevo Mundo · Sala 3' },
];

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, PUT, DELETE',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Max-Age': '86400',
};

export interface BrebRewardPayload {
  oro?: number;
  extraLives?: number;
  donorUnlock?: boolean;
  gui?: number;
  mad?: number;
  hie?: number;
  tit?: number;
  cri?: number;
  tec?: number;
  frag_epico?: number;
  frag_legendario?: number;
  frag_divino?: number;
}

interface DonationRecord {
  id: string;
  donorName: string;
  amountCop: number;
  channel: string;
  reference: string;
  message: string;
  purpose: 'donation' | 'extra_life';
  grantedExtraLife?: boolean;
  grantedDonationRewards?: boolean;
  verificationStatus: 'approved_dev';
  createdAt: number;
}

interface StoredPlayerRecord {
  id: string;
  name: string;
  country: string;
  maxScore: number;
  currentScore: number;
  dayCount: number;
  level: number;
  bounty: number;
  clanTag: string;
  titleName?: string;
  shipClass?: string;
  kills?: number;
  islandsVisited?: number;
  donorUnlocked?: boolean;
  achievementsCount?: number;
  titlesCount?: number;
  unlockedAchievementsPreview?: string[];
  unlockedTitlesPreview?: string[];
  flameTier?: number;
  lastSeen: number;
}

interface AccountRecord {
  id: string;
  username: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  playerProfileId: string;
  captainName: string;
  country: string;
  avatarColor: string;
  motto: string;
  bio: string;
  cloudSave: Record<string, unknown> | null;
  cloudSavedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

interface BrebPaymentRequestRecord {
  id: string;
  code: string;
  playerProfileId: string;
  donorName: string;
  purpose: 'donation' | 'extra_life';
  amountCop: number;
  reference: string;
  message: string;
  status: 'pending' | 'approved' | 'rejected';
  grantExtraLife: boolean;
  grantDonationRewards: boolean;
  rewards: BrebRewardPayload | null;
  claimedByClient: boolean;
  decisionNote?: string;
  createdAt: number;
  reviewedAt?: number;
}

interface PersistedRoomRoleplayRecord {
  id: string;
  name: string;
  roomSeed: number;
  isPrivate: boolean;
  passwordSalt?: string;
  passwordHash?: string;
  isDefault: boolean;
  createdAt: number;
  lastActiveAt: number;
  eventSeq: number;
  messages: ServerRoomChatMsg[];
  sharedEvents: ServerRoomSharedEvent[];
  newspaper: ServerRoomNewspaper;
  clans: ServerRoomClan[];
  claimedIslands: ServerClaimedIsland[];
  reputations: ServerRoomReputation[];
}

interface WsAttachment {
  ip: string;
  playerId: string;
  roomId: string | null;
  voiceMicOn: boolean;
  player: ServerRoomPlayer | null;
}

interface SocketMeta {
  ip: string;
  cleanedUp: boolean;
  roomId: string | null;
  playerId: string;
  msgWinStart: number;
  msgCount: number;
  msgBurstStrikes: number;
  msgHardStrikeWindowStart: number;
  pingWinStart: number;
  pingCount: number;
  stateWinStart: number;
  stateCount: number;
  lastChatAt: number;
  eventWinStart: number;
  eventCount: number;
  clanWinStart: number;
  clanCount: number;
  dropWinStart: number;
  dropCount: number;
  deltaWinStart: number;
  deltaCount: number;
  enemyWinStart: number;
  enemyCount: number;
  enemyPosWinStart: number;
  enemyPosCount: number;
  animalWinStart: number;
  animalCount: number;
  animalPosWinStart: number;
  animalPosCount: number;
  botWinStart: number;
  botCount: number;
  agentCacheWinStart: number;
  agentCacheCount: number;
  lastClaimIslandAt: number;
  lastPvpDefeatedAt: number;
  lastPvpByTarget: Map<string, number>;
  voiceWinStart: number;
  voiceCount: number;
  voiceSignalWinStart: number;
  voiceSignalCount: number;
  voiceMicOn: boolean;
  lastAttachmentSyncAt: number;
}

type WorkerRoom = MultiplayerRoom<CfWebSocket>;

// ---------------------------------------------------------------------------
// Generic HTTP / Crypto / AI Helpers
// ---------------------------------------------------------------------------

function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...(extraHeaders || {}),
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function withCors(response: Response): Response {
  // Preserve WebSocket 101 upgrade responses untouched
  if (response.status === 101 || (response as Response & { webSocket?: unknown }).webSocket) {
    return response;
  }
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  const isNullBodyStatus =
    response.status === 204 || response.status === 205 || response.status === 304;
  return new Response(isNullBodyStatus ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function getRequestIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp && cfIp.trim()) return cfIp.trim().slice(0, 64);
  const xff = request.headers.get('x-forwarded-for');
  if (xff && xff.trim()) return xff.split(',')[0].trim().slice(0, 64);
  return 'unknown';
}

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('authorization');
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const tok = auth.slice(7).trim();
  return tok || null;
}

function randomHex(byteLength: number): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    out += buf[i].toString(16).padStart(2, '0');
  }
  return out;
}

function constantTimeHexEqual(aHex: string, bHex: string): boolean {
  if (aHex.length !== bHex.length) return false;
  let diff = 0;
  for (let i = 0; i < aHex.length; i++) {
    diff |= aHex.charCodeAt(i) ^ bHex.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const view = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < view.length; i++) {
    out += view[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function pbkdf2Hex(secret: string, salt: string, iterations = 100_000, bits = 256): Promise<string> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    bits
  );
  const view = new Uint8Array(derived);
  let out = '';
  for (let i = 0; i < view.length; i++) {
    out += view[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function hashSecretPbkdf2(password: string, maxLen = 256): Promise<{ salt: string; hash: string }> {
  const salt = randomHex(16);
  const derivedHex = await pbkdf2Hex(password.slice(0, maxLen), salt, 100_000, 256);
  return { salt, hash: `pbkdf2:${derivedHex}` };
}

async function verifyHashedSecret(
  password: string,
  salt: string | undefined,
  expectedHash: string | undefined,
  maxLen = 256
): Promise<boolean> {
  if (!expectedHash) return true;
  if (!password || !salt || password.length > maxLen) return false;
  if (expectedHash.startsWith('pbkdf2:')) {
    const targetHex = expectedHash.slice('pbkdf2:'.length);
    const derivedHex = await pbkdf2Hex(password, salt, 100_000, 256);
    return constantTimeHexEqual(derivedHex, targetHex);
  }
  // Legacy Node scrypt format compatibility
  try {
    const keyLen = Math.max(32, Math.floor(expectedHash.length / 2));
    const derived = scryptSync(password, salt, keyLen);
    const expected = new Uint8Array(keyLen);
    for (let i = 0; i < keyLen; i++) {
      expected[i] = parseInt(expectedHash.slice(i * 2, i * 2 + 2), 16) || 0;
    }
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

async function verifyDeveloperPasskey(rawPasskey: string, env: Env): Promise<boolean> {
  const normalized = rawPasskey.trim().replace(/\s+/g, ' ').toUpperCase();
  if (!normalized) return false;
  const envOverride = (env.DEV_VERIFY_PASSKEY || '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (envOverride) {
    const a = await sha256Hex(normalized);
    const b = await sha256Hex(envOverride);
    return constantTimeHexEqual(a, b);
  }
  try {
    const derived = scryptSync(normalized, DEV_SCRYPT_SALT, 32);
    const expected = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      expected[i] = parseInt(DEV_SCRYPT_DIGEST_HEX.slice(i * 2, i * 2 + 2), 16) || 0;
    }
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

async function readJsonBodySafe(request: Request, maxBytes = 2_000_000): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (!text || text.length > maxBytes) return null;
    const parsed: unknown = JSON.parse(text);
    if (!isPlainObject(parsed)) return null;
    return stripUnsafeKeys(parsed);
  } catch {
    return null;
  }
}

function sanitizeAccount(acc: AccountRecord) {
  return {
    id: acc.id,
    username: acc.username,
    playerProfileId: acc.playerProfileId,
    captainName: acc.captainName,
    country: acc.country,
    avatarColor: acc.avatarColor,
    motto: acc.motto,
    bio: acc.bio,
    hasCloudSave: Boolean(acc.cloudSave),
    cloudSavedAt: acc.cloudSavedAt,
    createdAt: acc.createdAt,
  };
}

function computeFlameTier(entry: {
  achievementsCount?: number;
  maxScore?: number;
  donorUnlocked?: boolean;
}): number {
  const ach = Number(entry.achievementsCount || 0);
  const score = Number(entry.maxScore || 0);
  const bonus = entry.donorUnlocked ? 1 : 0;
  let tier = 0;
  if (ach >= 9 || score >= 100000) tier = 3;
  else if (ach >= 6 || score >= 45000) tier = 2;
  else if (ach >= 3 || score >= 15000) tier = 1;
  return Math.min(3, tier + (tier < 3 && bonus > 0 && ach >= 2 ? 1 : 0));
}

function getDynamicSeaRoleLabel(indexZeroBased: number): string {
  if (indexZeroBased === 0) return 'Rey Pirata';
  if (indexZeroBased >= 1 && indexZeroBased <= 4) return 'Emperador del Mar';
  if (indexZeroBased >= 5 && indexZeroBased <= 11) return 'Guerrero del Mar';
  if (indexZeroBased >= 12 && indexZeroBased <= 21) return 'Supernova';
  return 'Pirata Novato';
}

function buildBotLeaderboardEntries(now: number) {
  const botSeeds = [
    { id: 'BOT-NEWG', name: 'Barbablanca Newg', country: 'NO', clanTag: 'MARE', titleName: 'Hombre Más Fuerte del Mar', shipClass: 'Moby Dick', role: 'Rey Pirata', score: 25400, bounty: 5046000000, level: 68, ach: 20, tCount: 11, flame: 3 },
    { id: 'BOT-KAIDOO', name: 'Kaidoo Bestia', country: 'JP', clanTag: 'BEST', titleName: 'Rey de las Bestias', shipClass: 'Acorazado Oniga', role: 'Emperador del Mar', score: 23800, bounty: 4611100000, level: 65, ach: 16, tCount: 8, flame: 2 },
    { id: 'BOT-LINLIN', name: 'Linlin Mamá', country: 'FR', clanTag: 'TOTT', titleName: 'Emperatriz de Totto', shipClass: 'Reina Mama Chant', role: 'Emperador del Mar', score: 22100, bounty: 4388000000, level: 63, ach: 15, tCount: 8, flame: 2 },
    { id: 'BOT-SHANKOR', name: 'Shankor Pelirrojo', country: 'IE', clanTag: 'ROJO', titleName: 'Pelirrojo del Haki', shipClass: 'Fuerza Roja', role: 'Emperador del Mar', score: 21500, bounty: 4048900000, level: 62, ach: 17, tCount: 9, flame: 2 },
    { id: 'BOT-TEACHO', name: 'Teacho Barbanegra', country: 'BR', clanTag: 'OSCU', titleName: 'Almirante del Vórtice', shipClass: 'Sable de Xebec', role: 'Emperador del Mar', score: 19900, bounty: 3996000000, level: 60, ach: 15, tCount: 7, flame: 2 },
    { id: 'BOT-HALCON', name: 'Drakol Ojo de Halcón', country: 'ES', clanTag: 'FILO', titleName: 'Espadachín del Trono Negro', shipClass: 'Ataúd Escarlata', role: 'Guerrero del Mar', score: 18600, bounty: 3590000000, level: 57, ach: 14, tCount: 7, flame: 2 },
    { id: 'BOT-ARENA', name: 'Kroko Dunas', country: 'EG', clanTag: 'BARO', titleName: 'Señor de las Dunas', shipClass: 'Baroque Arena', role: 'Guerrero del Mar', score: 17900, bounty: 1965000000, level: 55, ach: 14, tCount: 7, flame: 1 },
    { id: 'BOT-HILO', name: 'Flamingor Rosa', country: 'ES', clanTag: 'DONQ', titleName: 'Soberano de los Hilos', shipClass: 'Numancia Flamingo', role: 'Guerrero del Mar', score: 17300, bounty: 1840000000, level: 54, ach: 13, tCount: 6, flame: 1 },
    { id: 'BOT-SERPI', name: 'Kujara Amazona', country: 'GR', clanTag: 'KUJA', titleName: 'Emperatriz Serpiente', shipClass: 'Perfume Yuda', role: 'Guerrero del Mar', score: 16800, bounty: 1659000000, level: 53, ach: 13, tCount: 6, flame: 1 },
    { id: 'BOT-OSO', name: 'Kumaro Garra', country: 'CH', clanTag: 'PAW', titleName: 'Coloso Silencioso', shipClass: 'Bastión Zarpa', role: 'Guerrero del Mar', score: 16200, bounty: 1396000000, level: 51, ach: 12, tCount: 6, flame: 1 },
    { id: 'BOT-SOMBRA', name: 'Morián Espectro', country: 'RO', clanTag: 'BRUM', titleName: 'Amo de la Niebla', shipClass: 'Corteza Sombría', role: 'Guerrero del Mar', score: 15700, bounty: 1120000000, level: 50, ach: 12, tCount: 6, flame: 1 },
    { id: 'BOT-WEEVLO', name: 'Weevlo Bisento', country: 'PL', clanTag: 'ALAB', titleName: 'Lanza Errante', shipClass: 'Filo Blanco', role: 'Guerrero del Mar', score: 15100, bounty: 980000000, level: 49, ach: 12, tCount: 6, flame: 1 },
    { id: 'BOT-BUGGO', name: 'Buggo Payaso', country: 'IT', clanTag: 'CRUZ', titleName: 'Líder del Consorcio', shipClass: 'Big Top Naval', role: 'Supernova', score: 14800, bounty: 3189000000, level: 48, ach: 12, tCount: 6, flame: 1 },
    { id: 'BOT-LAWFORD', name: 'Lawford D. Cirujano', country: 'DE', clanTag: 'CORA', titleName: 'Cirujano de la Muerte', shipClass: 'Submarino Polar', role: 'Supernova', score: 13200, bounty: 3000000000, level: 44, ach: 11, tCount: 6, flame: 1 },
    { id: 'BOT-KIDDO', name: 'Kiddo Eust Chatarra', country: 'GB', clanTag: 'CHAT', titleName: 'Capitán Magnético', shipClass: 'Victoria Punk', role: 'Supernova', score: 12900, bounty: 3000000000, level: 43, ach: 11, tCount: 5, flame: 1 },
    { id: 'BOT-BONEY', name: 'Boney Jewel', country: 'CO', clanTag: 'JOYA', titleName: 'Glotona del Tiempo', shipClass: 'Pizza Marina', role: 'Supernova', score: 8600, bounty: 320000000, level: 31, ach: 9, tCount: 5, flame: 1 },
    { id: 'BOT-BEGE', name: 'Bege Capon Torre', country: 'MX', clanTag: 'TANK', titleName: 'Padrino de Fortaleza', shipClass: 'Nostra Castello', role: 'Supernova', score: 8100, bounty: 350000000, level: 30, ach: 8, tCount: 5, flame: 1 },
    { id: 'BOT-HAWKINZ', name: 'Hawkinz B. Cartas', country: 'CL', clanTag: 'MAGO', titleName: 'Mago de las Probabilidades', shipClass: 'Grudge Dolph', role: 'Supernova', score: 7900, bounty: 320000000, level: 29, ach: 8, tCount: 4, flame: 1 },
    { id: 'BOT-DRAKO', name: 'Drako X. Saurio', country: 'AR', clanTag: 'SWOR', titleName: 'Bandera Roja Prehistórica', shipClass: 'Galeón Saurio', role: 'Supernova', score: 7600, bounty: 222000000, level: 28, ach: 8, tCount: 4, flame: 1 },
    { id: 'BOT-KILLER', name: 'Killer Máscara', country: 'ES', clanTag: 'CHAT', titleName: 'Guadaña Giratoria', shipClass: 'Mañana Oscura', role: 'Supernova', score: 7400, bounty: 200000000, level: 28, ach: 8, tCount: 4, flame: 1 },
    { id: 'BOT-APOO', name: 'Apoo Scratch', country: 'PE', clanTag: 'SONI', titleName: 'Rugido del Mar', shipClass: 'Stay Tune', role: 'Supernova', score: 7100, bounty: 350000000, level: 27, ach: 7, tCount: 4, flame: 1 },
    { id: 'BOT-UROGE', name: 'Uroge Monje Ala', country: 'UY', clanTag: 'ALAS', titleName: 'Monje Caído del Cielo', shipClass: 'Hanjomaru', role: 'Supernova', score: 6850, bounty: 108000000, level: 26, ach: 7, tCount: 4, flame: 1 },
    { id: 'BOT-CAVENO', name: 'Caveno Corcel', country: 'FR', clanTag: 'ROSA', titleName: 'Príncipe de la Espada Blanca', shipClass: 'Caballo Blanco', role: 'Pirata Novato', score: 5400, bounty: 93000000, level: 22, ach: 6, tCount: 3, flame: 0 },
  ];
  return botSeeds.map((b, i) => ({
    id: b.id,
    name: b.name,
    country: b.country,
    maxScore: b.score,
    currentScore: Math.max(100, b.score - (i % 3) * 120),
    dayCount: 12 + (i % 7),
    level: b.level,
    bounty: b.bounty,
    clanTag: b.clanTag,
    titleName: b.titleName,
    shipClass: b.shipClass,
    kills: 28 + i * 7,
    islandsVisited: 14 + i * 2,
    donorUnlocked: false,
    achievementsCount: b.ach,
    titlesCount: b.tCount,
    unlockedAchievementsPreview: [],
    unlockedTitlesPreview: [],
    flameTier: b.flame,
    lastSeen: now - i * 15_000,
    activeNow: true,
    isBot: true,
    botRoleLabel: b.role,
  }));
}

// ---------------------------------------------------------------------------
// Gemini REST Helpers (Stateless, Edge-compatible, zero SDK overhead)
// ---------------------------------------------------------------------------

function extractJsonFromModelText(raw: string | undefined, fallback: string): string {
  let txt = (raw || fallback).trim();
  if (txt.startsWith('```')) {
    txt = txt.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  const firstObj = txt.indexOf('{');
  const firstArr = txt.indexOf('[');
  let start = -1;
  let end = -1;
  if (firstArr !== -1 && (firstObj === -1 || firstArr < firstObj)) {
    start = firstArr;
    end = txt.lastIndexOf(']');
  } else if (firstObj !== -1) {
    start = firstObj;
    end = txt.lastIndexOf('}');
  }
  if (start !== -1 && end > start) {
    return txt.slice(start, end + 1);
  }
  return txt || fallback;
}

async function callGeminiRest(
  apiKey: string,
  model: string,
  contents: string,
  config: {
    systemInstruction: string;
    responseMimeType: string;
    responseSchema: unknown;
    thinkingLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  }
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const generationConfig: Record<string, unknown> = {
    responseMimeType: config.responseMimeType,
    responseSchema: config.responseSchema,
  };
  if (config.thinkingLevel) {
    generationConfig.thinkingConfig = { thinkingLevel: config.thinkingLevel };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
      'User-Agent': 'one-pice-cloudflare-worker',
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: config.systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: contents }] }],
      generationConfig,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const payload = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const parts = payload?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('');
}

async function generateGeminiJsonWithFallback(
  apiKey: string,
  contents: string,
  config: {
    systemInstruction: string;
    responseMimeType: string;
    responseSchema: unknown;
    thinkingLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  }
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await callGeminiRest(apiKey, 'gemini-4-hydrogen', contents, config);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : '';
      if (/API_KEY_INVALID|PERMISSION_DENIED|HTTP 401|HTTP 403/i.test(msg)) {
        throw err;
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  }
  try {
    return await callGeminiRest(apiKey, 'gemini-3.1-flash-lite', contents, {
      systemInstruction: config.systemInstruction,
      responseMimeType: config.responseMimeType,
      responseSchema: config.responseSchema,
    });
  } catch {
    throw lastError instanceof Error ? lastError : new Error('Error al contactar con Gemini AI');
  }
}

// ---------------------------------------------------------------------------
// TITAN Proxy Helpers (SSRF-hardened)
// ---------------------------------------------------------------------------

interface SafeTitanTarget {
  origin: string;
  basePath: string;
}

function parseSafeTitanTarget(rawUrl?: string): SafeTitanTarget | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host === '[::]' ||
      host === '169.254.169.254' ||
      host.startsWith('169.254.') ||
      host.startsWith('127.') ||
      host === 'metadata.google.internal' ||
      host === 'metadata'
    ) {
      return null;
    }
    parsed.username = '';
    parsed.password = '';
    parsed.hash = '';
    const basePath = parsed.pathname.replace(/\/+$/, '');
    return {
      origin: parsed.origin,
      basePath: basePath === '/' ? '' : basePath,
    };
  } catch {
    return null;
  }
}

function resolveSafeTitanRpcUrl(target: SafeTitanTarget, endpointCandidate?: string): string {
  const fallbackUrl = new URL(`${target.basePath}/api/titan/bridge/rpc`, target.origin).toString();
  if (typeof endpointCandidate !== 'string') return fallbackUrl;
  const clean = endpointCandidate.trim();
  if (!clean) return fallbackUrl;
  try {
    if (clean.startsWith('/') && !clean.startsWith('//')) {
      const resolved = new URL(clean, target.origin);
      return resolved.origin === target.origin ? resolved.toString() : fallbackUrl;
    }
    if (clean.startsWith('http://') || clean.startsWith('https://')) {
      const resolved = new URL(clean);
      return resolved.origin === target.origin ? resolved.toString() : fallbackUrl;
    }
    return fallbackUrl;
  } catch {
    return fallbackUrl;
  }
}

function sanitizeTitanHeaderValue(raw: string | null, fallback: string, maxLen = 48): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[^A-Za-z0-9._-]/g, '').slice(0, maxLen);
  return cleaned || fallback;
}

// ---------------------------------------------------------------------------
// Edge AI Route Handler (runs statelessly on the Worker before DO)
// ---------------------------------------------------------------------------

const edgeRateLimiter = new SlidingWindowRateLimiter(2048);

async function handleStatelessRoutes(request: Request, env: Env, url: URL): Promise<Response | null> {
  const path = url.pathname;
  const ip = getRequestIp(request);

  if (path === '/api/health' && (request.method === 'GET' || request.method === 'HEAD')) {
    if (request.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          ...CORS_HEADERS,
        },
      });
    }
    return jsonResponse({
      ok: true,
      status: 'healthy',
      serverTime: Date.now(),
      runtime: 'cloudflare-workers',
    });
  }

  if ((path === '/api' || path === '/api/') && (request.method === 'GET' || request.method === 'HEAD')) {
    if (request.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          ...CORS_HEADERS,
        },
      });
    }
    return jsonResponse({
      ok: true,
      service: 'marea-mutante-api',
      health: '/api/health',
      serverTime: Date.now(),
    });
  }

  // TITAN Proxy
  if (path === '/api/titan-proxy/discovery' && request.method === 'GET') {
    if (!edgeRateLimiter.allow(`titan_proxy:${ip}`, 120, 60_000)) {
      return jsonResponse({ ok: false, error: 'Demasiadas peticiones al puente TITAN.', code: 'RATE_LIMITED' }, 429);
    }
    const target = parseSafeTitanTarget(env.VITE_TITAN_BRIDGE_URL);
    if (!target) {
      return jsonResponse(
        { ok: false, configured: false, reason: 'VITE_TITAN_BRIDGE_URL no configurada en el servidor.' },
        404
      );
    }
    const discoveryUrl = new URL(`${target.basePath}/.well-known/titan-bridge`, target.origin).toString();
    const headers: Record<string, string> = {
      Accept: 'application/json, application/titan+json',
      'X-Titan-Client': sanitizeTitanHeaderValue(request.headers.get('x-titan-client'), 'one-pice-game'),
      'X-Titan-Channel': sanitizeTitanHeaderValue(request.headers.get('x-titan-channel'), 'auto', 16),
    };
    const token = (env.VITE_TITAN_BRIDGE_TOKEN || '').trim() || extractBearerToken(request) || '';
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2400);
    try {
      const upstream = await fetch(discoveryUrl, {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
      if (upstream.status >= 300 && upstream.status < 400) {
        return jsonResponse({ ok: false, reason: 'Redirección no permitida desde /.well-known/titan-bridge.' }, 502);
      }
      const ctype = (upstream.headers.get('content-type') || '').toLowerCase();
      const text = await upstream.text();
      if (!ctype.includes('json')) {
        return jsonResponse(
          { ok: false, reason: `Respuesta no-JSON en /.well-known/titan-bridge (HTTP ${upstream.status}).` },
          502
        );
      }
      const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      return jsonResponse(parsed, upstream.status);
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      return jsonResponse(
        {
          ok: false,
          reason: aborted ? 'Timeout consultando TITAN discovery (2400 ms).' : 'TITAN no alcanzable desde proxy.',
        },
        aborted ? 504 : 502
      );
    } finally {
      clearTimeout(timer);
    }
  }

  if (path === '/api/titan-proxy/rpc' && request.method === 'POST') {
    if (!edgeRateLimiter.allow(`titan_proxy:${ip}`, 120, 60_000)) {
      return jsonResponse({ ok: false, error: 'Demasiadas peticiones al puente TITAN.', code: 'RATE_LIMITED' }, 429);
    }
    const body = await readJsonBodySafe(request);
    if (!body) {
      return jsonResponse({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Cuerpo JSON-RPC inválido.' } }, 400);
    }
    const method = typeof body.method === 'string' ? body.method.trim() : '';
    if (!method || method.length > 80 || !/^[A-Za-z0-9._-]+$/.test(method)) {
      return jsonResponse(
        { jsonrpc: '2.0', id: body.id ?? null, error: { code: -32601, message: 'Método JSON-RPC inválido.' } },
        400
      );
    }
    const target = parseSafeTitanTarget(env.VITE_TITAN_BRIDGE_URL);
    if (!target) {
      return jsonResponse(
        {
          jsonrpc: '2.0',
          id: body.id ?? null,
          error: { code: -32002, message: 'VITE_TITAN_BRIDGE_URL no configurada en el servidor.' },
        },
        404
      );
    }
    const rpcUrl = resolveSafeTitanRpcUrl(target);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Titan-Client': sanitizeTitanHeaderValue(request.headers.get('x-titan-client'), 'one-pice-game'),
      'X-Titan-Channel': sanitizeTitanHeaderValue(request.headers.get('x-titan-channel'), 'auto', 16),
    };
    const token = (env.VITE_TITAN_BRIDGE_TOKEN || '').trim() || extractBearerToken(request) || '';
    if (token) headers.Authorization = `Bearer ${token}`;
    const rpcPayload = {
      jsonrpc: '2.0',
      id: typeof body.id === 'string' || typeof body.id === 'number' ? body.id : `titan-proxy-${Date.now()}`,
      method,
      params: isPlainObject(body.params) ? body.params : {},
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2400);
    try {
      const upstream = await fetch(rpcUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(rpcPayload),
        redirect: 'manual',
        signal: controller.signal,
      });
      if (upstream.status >= 300 && upstream.status < 400) {
        return jsonResponse(
          { jsonrpc: '2.0', id: rpcPayload.id, error: { code: -32005, message: 'Redirección no permitida.' } },
          502
        );
      }
      const ctype = (upstream.headers.get('content-type') || '').toLowerCase();
      const text = await upstream.text();
      if (!ctype.includes('json')) {
        return jsonResponse(
          { jsonrpc: '2.0', id: rpcPayload.id, error: { code: -32700, message: `HTTP ${upstream.status}` } },
          502
        );
      }
      const parsed = text ? JSON.parse(text) : {};
      return jsonResponse(parsed, upstream.status);
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      return jsonResponse(
        {
          jsonrpc: '2.0',
          id: rpcPayload.id,
          error: {
            code: aborted ? -32004 : -32005,
            message: aborted ? 'Timeout en llamada RPC TITAN (2400 ms).' : 'Error conectando al puente TITAN.',
          },
        },
        aborted ? 504 : 502
      );
    } finally {
      clearTimeout(timer);
    }
  }

  // Gemini AI endpoints (graceful fallback if GEMINI_API_KEY is unset)
  if (
    request.method === 'POST' &&
    (path === '/api/ai/npc-chat' ||
      path === '/api/ai/ambient-banter' ||
      path === '/api/ai/newspaper' ||
      path === '/api/press/edition' ||
      path === '/api/ai/death-roast')
  ) {
    if (!edgeRateLimiter.allow(`ai_req:${ip}`, 25, 60_000)) {
      return jsonResponse(
        { ok: false, error: 'Límite temporal de peticiones IA alcanzado. Espera unos segundos.', code: 'RATE_LIMITED' },
        429
      );
    }

    const apiKey = (env.GEMINI_API_KEY || '').trim();
    const hasKey = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
    const body = (await readJsonBodySafe(request)) || {};

    if (path === '/api/press/edition') {
      const input = sanitizePressEditionInput(body);
      if (!hasKey) {
        return jsonResponse({ ok: true, usedAi: false });
      }
      const stageInstruction =
        input.timelineStage === 'pre_salto'
          ? 'ETAPA ESTRICTA: Pre-Salto. PROHIBIDO mencionar eventos Post-Salto, Nuevo Horizonte, abolición de Guerreros del Mar o Consorcio Cruzado.'
          : input.timelineStage === 'salto_2_anos'
            ? 'ETAPA: El Salto Temporal (2 Años Después). Destaca la señal cifrada 3D2A, el salto de 2 años y la reorganización mundial.'
            : 'ETAPA: Post-Salto (Nuevo Horizonte / Mares Profundos). Incluye flotas aliadas, Consorcio Cruzado, abolición de pactos o secretos del Siglo Vacío según el arco.';
      const eventsLine =
        input.recentEvents.length > 0
          ? `Hechos recientes:\n- ${input.recentEvents.join('\n- ')}`
          : `Bitácora: ${input.kills} combates, ${input.islandsVisited} islas exploradas.`;
      const prompt = [
        `Redacta una edición compacta y vibrante de "El Correo del Horizonte" (Día ${input.day}) firmada por el cronista "Pluma Negra" Corvus en el universo One Pice (SIN marcas ni nombres con copyright: usa Lufro D. Marea, La Marina, Gobierno Mundial, Guerreros del Mar, Emperadores del Mar, Reyes del Mar, Alba Libre, Consorcio Cruzado, Monolitos Antiguos).`,
        stageInstruction,
        `Arco actual: ${input.timelineArcLabel}.`,
        `Capitán: ${input.playerName} ("${input.posterEpithet}"), navío "${input.shipClass}", recompensa ${input.bounty.toLocaleString()} B.`,
        `Reputación Marina: ${input.marinaTier} | Reputación Submundo/Civiles: ${input.submundoTier}.`,
        input.posterPhotoQuirk ? `Detalle del cartel: ${input.posterPhotoQuirk}` : '',
        input.roomName ? `Sala compartida: ${input.roomName}.` : '',
        `Clima: ${input.weather}. ${input.cultures ? `Culturas: ${input.cultures}.` : ''} ${input.activeBountyName ? `Buscado: ${input.activeBountyName}.` : ''}`,
        eventsLine,
        'Devuelve JSON exacto con: corvusHeadline, corvusLead (2 frases), officialCensoredHeadline, officialCensoredBody, truthFilteredHeadline, truthFilteredBody, rumorNote, aiSummary, y articles (4 artículos breves entre PORTADA, MUNDO, RECOMPENSA, CLIMA).',
      ]
        .filter(Boolean)
        .join('\n');

      try {
        const text = await generateGeminiJsonWithFallback(apiKey, prompt, {
          thinkingLevel: 'LOW',
          systemInstruction:
            'Eres "Pluma Negra" Corvus, editor sensacionalista de "El Correo del Horizonte" en One Pice. Respeta estrictamente la etapa temporal recibida y nunca uses nombres con copyright. JSON válido exacto.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              corvusHeadline: { type: 'STRING' },
              corvusLead: { type: 'STRING' },
              officialCensoredHeadline: { type: 'STRING' },
              officialCensoredBody: { type: 'STRING' },
              truthFilteredHeadline: { type: 'STRING' },
              truthFilteredBody: { type: 'STRING' },
              rumorNote: { type: 'STRING' },
              aiSummary: { type: 'STRING' },
              articles: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    category: { type: 'STRING' },
                    headline: { type: 'STRING' },
                    body: { type: 'STRING' },
                  },
                  required: ['category', 'headline', 'body'],
                },
              },
            },
            required: [
              'corvusHeadline',
              'corvusLead',
              'officialCensoredHeadline',
              'officialCensoredBody',
              'truthFilteredHeadline',
              'truthFilteredBody',
              'rumorNote',
              'aiSummary',
              'articles',
            ],
          },
        });
        const parsed = JSON.parse(extractJsonFromModelText(text, '{}')) as Record<string, unknown>;
        return jsonResponse({
          ok: true,
          usedAi: true,
          data: {
            corvusHeadline: typeof parsed?.corvusHeadline === 'string' ? parsed.corvusHeadline : '',
            corvusLead: typeof parsed?.corvusLead === 'string' ? parsed.corvusLead : '',
            officialCensoredHeadline:
              typeof parsed?.officialCensoredHeadline === 'string' ? parsed.officialCensoredHeadline : '',
            officialCensoredBody:
              typeof parsed?.officialCensoredBody === 'string' ? parsed.officialCensoredBody : '',
            truthFilteredHeadline:
              typeof parsed?.truthFilteredHeadline === 'string' ? parsed.truthFilteredHeadline : '',
            truthFilteredBody:
              typeof parsed?.truthFilteredBody === 'string' ? parsed.truthFilteredBody : '',
            rumorNote: typeof parsed?.rumorNote === 'string' ? parsed.rumorNote : '',
            aiSummary: typeof parsed?.aiSummary === 'string' ? parsed.aiSummary : '',
            articles: Array.isArray(parsed?.articles) ? parsed.articles : [],
          },
        });
      } catch {
        return jsonResponse({ ok: true, usedAi: false });
      }
    }

    if (!hasKey) {
      return jsonResponse({ error: 'GEMINI_API_KEY no configurada en el servidor.', code: 'NO_API_KEY' }, 503);
    }

    if (path === '/api/ai/npc-chat') {
      const inp = sanitizeAiNpcChatInput(body);
      const CREW_STYLE_HINTS: Record<string, string> = {
        vega: 'Género: Mujer (usa femenino: lista, segura, cansada, esposa). Personalidad: sarcástica pero muy leal y disciplinada como navegante de cubierta.',
        pipo: 'Género: Hombre (usa masculino: listo, nervioso, ingenioso). Personalidad: Usopo ("Nariz de Pólvora"), dramático, fanfarrón, nervioso ante monstruos pero ingenioso.',
        beto: 'Género: Hombre (usa masculino). Personalidad: Sanjo ("Pierna Negra"), cocinero caballeroso apasionado por los guisos calientes.',
        kiko: 'Género: Hombre (usa masculino). Personalidad: Franko ("Casco de Hierro"), carpintero cibernético entusiasta ("¡SÚPER!").',
        nerea: 'Género: Mujer (usa femenino: lista, atenta, segura). Personalidad: Nani ("Ladera del Clima"), cartógrafa astuta amante del oro.',
        morgana: 'Género: Hombre (usa masculino: serio, terco, dormido). Personalidad: Zoru ("Cazador de Reyes del Mar"), espadachín de tres sables.',
        choppo: 'Género: Hombre (usa masculino: tierno, listo). Personalidad: Choppo ("Médico del Alba"), médico tierno y entusiasta.',
        robina: 'Género: Mujer (usa femenino: serena, culta, lista). Personalidad: Robina ("Cronista Abisal"), arqueóloga serena e irónica.',
        broko: 'Género: Hombre (usa masculino). Personalidad: Broko ("Alma de Huesos"), esqueleto músico caballeroso ("¡Yohohoho!").',
        jinbo: 'Género: Hombre (usa masculino). Personalidad: Jinbo ("Timón de Marea"), timonel honorable y sabio.',
        aldeano: 'Género: Hombre (usa masculino). Personalidad: habitante costeño práctico y agradecido.',
      };
      const personaHint = CREW_STYLE_HINTS[inp.npcId] || 'Personalidad: compañero naval expresivo y fiel a su rol.';
      const transcriptText = inp.transcript.slice(-4).map((t) => `${t.name}: ${t.text}`).join('\n');
      const cultureNote = inp.islandCulture
        ? `Isla actual: ${inp.islandName || 'Isla'} (Cultura: ${inp.islandCulture}).`
        : 'Navegando en mar abierto.';
      const vegaSecretInstruction = inp.vegaMarried
        ? `IMPORTANTE: Eres esposa del capitán y SIEMPRE lo llamas con cariño "Amorcito Hermoso".`
        : inp.vegaAffinity100
          ? `SECRETO DE 100% AFINIDAD: Si te declara su amor o propone matrimonio, acéptalo llamándolo "Amorcito Hermoso" y devuelve triggersVegaMarriage: true.`
          : `No insinúes romance ni matrimonio.`;
      const askedAboutSupplies =
        /(inventar|bodega|almac|recurso|suministr|provision|material|madera|chatarra|hierro|titanio|cristal|tecnolog|fragment|oro|comida|guiso|agua|hambre|sed|pez|peces|vegetal|verdura|racion|ración|adán|adan)/i.test(
          inp.playerMessage || ''
        );
      const prompt = [
        `NPC: ${inp.npcName} (${inp.npcRole}), ánimo ${inp.npcMood}, afinidad ${inp.npcAffinity}/100. ${personaHint} ${vegaSecretInstruction}`,
        `Jugador ${inp.playerName}: Sed ${inp.thirst}%, Hambre ${inp.hunger}%, Mente ${inp.mentalHealth}% (${inp.mood}).`,
        inp.inventorySummary
          ? askedAboutSupplies
            ? `INVENTARIO REAL DEL BARCO: ${inp.inventorySummary}.`
            : `DATO INTERNO (NO lo recites): ${inp.inventorySummary}.`
          : '',
        inp.newspaperHeadline ? `Último titular marítimo: "${inp.newspaperHeadline}".` : '',
        `Mundo: Día ${inp.dayCount}, clima ${inp.weather}, aguas peligrosas ${inp.dangerousWater ? 'sí' : 'no'}, Rey del Mar ${inp.nearLeviathan ? 'cerca' : 'lejos'}. ${cultureNote}`,
        transcriptText ? `Últimos turnos:\n${transcriptText}` : 'Inicio de charla.',
        inp.playerMessage
          ? `ÚLTIMO MENSAJE DEL JUGADOR: "${inp.playerMessage}". Responde directo y propón 4 nextChoices (empatica, pragmatica, humor, soberbia).`
          : `Abre o continúa el tema (1-2 frases) y propón 4 nextChoices (empatica, pragmatica, humor, soberbia).`,
      ]
        .filter(Boolean)
        .join('\n');

      try {
        const text = await generateGeminiJsonWithFallback(apiKey, prompt, {
          thinkingLevel: 'LOW',
          systemInstruction:
            'Eres un personaje vivo en el mundo pirata marítimo "One Pice". Responde siempre en español natural (1-2 frases), respeta género y devuelve JSON válido exacto.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              npcReply: { type: 'STRING' },
              npcNextMood: { type: 'STRING' },
              npcReason: { type: 'STRING' },
              affinityDelta: { type: 'INTEGER' },
              mentalDelta: { type: 'INTEGER' },
              outcomeNote: { type: 'STRING' },
              triggersVegaMarriage: { type: 'BOOLEAN' },
              nextChoices: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    toneKind: { type: 'STRING' },
                    toneLabel: { type: 'STRING' },
                    playerText: { type: 'STRING' },
                    affinityDelta: { type: 'INTEGER' },
                    mentalDelta: { type: 'INTEGER' },
                    outcomeNote: { type: 'STRING' },
                  },
                  required: ['toneKind', 'toneLabel', 'playerText', 'affinityDelta', 'mentalDelta', 'outcomeNote'],
                },
              },
            },
            required: ['npcReply', 'npcNextMood', 'npcReason', 'affinityDelta', 'mentalDelta', 'outcomeNote', 'nextChoices'],
          },
        });
        const parsed = JSON.parse(extractJsonFromModelText(text, '{}'));
        return jsonResponse({ ok: true, data: parsed });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Error al contactar con Gemini AI';
        return jsonResponse({ error: message, code: 'AI_UPSTREAM_ERROR' }, 502);
      }
    }

    if (path === '/api/ai/ambient-banter') {
      const { crewNames, dayCount, weather, dangerousWater, mood } = sanitizeAiAmbientInput(body);
      const prompt = `4 líneas breves (máx 15 palabras c/u) para (${crewNames}) en Día ${dayCount}, clima ${weather}, peligro: ${dangerousWater ? 'sí' : 'no'}, mente capitán: ${mood}.`;
      try {
        const text = await generateGeminiJsonWithFallback(apiKey, prompt, {
          thinkingLevel: 'LOW',
          systemInstruction: 'Escribe 4 intervenciones cortas y humanas de la tripulación de One Pice en español.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                speaker: { type: 'STRING' },
                text: { type: 'STRING' },
              },
              required: ['speaker', 'text'],
            },
          },
        });
        const lines = JSON.parse(extractJsonFromModelText(text, '[]'));
        return jsonResponse({ ok: true, lines });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Error generando ambiente IA';
        return jsonResponse({ error: message, code: 'AI_UPSTREAM_ERROR' }, 502);
      }
    }

    if (path === '/api/ai/newspaper') {
      const inp = sanitizeAiNewspaperInput(body);
      const eventsBlock =
        inp.recentEvents.length > 0
          ? `EVENTOS REALES DEL MUNDO:\n- ${inp.recentEvents.join('\n- ')}`
          : `BITÁCORA REAL: ${inp.kills} bajas totales, ${inp.islandsVisited} islas exploradas, ${inp.ownedWeaponsCount} armas, ${inp.completedMissionsCount} misiones, ${inp.discoveredMysteriesCount} misterios.`;
      const prompt = [
        `Redacta la edición del Día ${inp.day} de "El Correo del Horizonte" en One Pice.`,
        `Protagonista: ${inp.playerName}, navío "${inp.shipClass}", dificultad ${inp.difficulty}, recompensa ${inp.bounty.toLocaleString()} B.`,
        `Facciones: La Marina (${inp.marineThreat}% · "${inp.marineLabel}") y Gobierno Mundial (${inp.worldGovDecree || 'Decreto de Patrulla Costera'}).`,
        `Clima: ${inp.weather}. Guerra: ${inp.warActive ? 'SÍ' : 'NO'}. Islas devoradas: ${inp.swallowedCount}.`,
        inp.cultures ? `Culturas: ${inp.cultures}.` : '',
        inp.activeBountyName ? `Buscado activo: ${inp.activeBountyName}.` : '',
        eventsBlock,
        `Genera exactamente 6 artículos (PORTADA, MUNDO, GUERRA, RECOMPENSA, PELIGRO, CRÓNICA, CLIMA).`,
      ]
        .filter(Boolean)
        .join('\n');
      try {
        const text = await generateGeminiJsonWithFallback(apiKey, prompt, {
          thinkingLevel: 'LOW',
          systemInstruction:
            'Eres el editor jefe de "El Correo del Horizonte" en One Pice en español vívido. Devuelve JSON válido exacto.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              aiSummary: { type: 'STRING' },
              articles: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    category: { type: 'STRING' },
                    headline: { type: 'STRING' },
                    body: { type: 'STRING' },
                  },
                  required: ['category', 'headline', 'body'],
                },
              },
            },
            required: ['aiSummary', 'articles'],
          },
        });
        const parsed = JSON.parse(extractJsonFromModelText(text, '{}')) as {
          aiSummary?: unknown;
          articles?: Array<{ headline?: unknown; body?: unknown }>;
        };
        const validArticles = Array.isArray(parsed?.articles)
          ? parsed.articles.filter(
              (a) => typeof a?.headline === 'string' && a.headline.trim().length > 0 && typeof a?.body === 'string' && a.body.trim().length > 0
            )
          : [];
        if (validArticles.length === 0) {
          return jsonResponse({ error: 'La IA devolvió un periódico vacío.', code: 'AI_EMPTY_RESPONSE' }, 502);
        }
        return jsonResponse({
          ok: true,
          data: {
            aiSummary: typeof parsed?.aiSummary === 'string' ? parsed.aiSummary.trim() : '',
            articles: validArticles,
          },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Error generando edición IA del periódico';
        return jsonResponse({ error: message, code: 'AI_UPSTREAM_ERROR' }, 502);
      }
    }

    if (path === '/api/ai/death-roast') {
      const d = sanitizeAiDeathRoastInput(body);
      const prompt = [
        `Analiza esta muerte real en "One Pice" y genera un roast troll gracioso llamándolo "manco":`,
        `- Jugador: ${d.playerName} | Día ${d.day} | Dificultad: ${d.difficulty} | En navío: ${d.onRaft ? 'sí' : 'no'}`,
        `- Causa: ${d.causeKey} | Verdugo: ${d.attackerName}`,
        `- Arma: ${d.equippedWeapon} | Enemigos cerca: ${d.nearbyEnemiesCount}`,
        `- Mochila SIN USAR: ${d.unusedGui} Guisos, ${d.unusedVeg} Cultivos, ${d.unusedPez} Peces, ${d.unusedAgu} Agua`,
        `- Vitales finales: Hambre ${d.hunger}%, Sed ${d.thirst}%, Estamina ${d.stamina}`,
        `Devuelve JSON con: headline, roast, facts (3 factos), retryTaunt.`,
      ].join('\n');
      try {
        const text = await generateGeminiJsonWithFallback(apiKey, prompt, {
          thinkingLevel: 'LOW',
          systemInstruction:
            'Eres la IA Cronista Troll de One Pice. Español latino natural. JSON válido exacto.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              headline: { type: 'STRING' },
              roast: { type: 'STRING' },
              facts: { type: 'ARRAY', items: { type: 'STRING' } },
              retryTaunt: { type: 'STRING' },
            },
            required: ['headline', 'roast', 'facts', 'retryTaunt'],
          },
        });
        const parsed = JSON.parse(extractJsonFromModelText(text, '{}')) as {
          headline?: unknown;
          roast?: unknown;
          facts?: unknown;
          retryTaunt?: unknown;
        };
        const safeFacts = Array.isArray(parsed?.facts)
          ? parsed.facts.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 3)
          : [];
        return jsonResponse({
          ok: true,
          data: {
            headline: typeof parsed?.headline === 'string' && parsed.headline.trim() ? parsed.headline.trim() : '¡Manco Abatido en Altamar!',
            roast: typeof parsed?.roast === 'string' && parsed.roast.trim() ? parsed.roast.trim() : `Caíste frente a ${d.attackerName}, manco legendario.`,
            facts:
              safeFacts.length > 0
                ? safeFacts
                : [
                    `Verdugo: ${d.attackerName} (${d.causeKey}).`,
                    `Tenías sin usar ${d.unusedGui} guisos, ${d.unusedVeg} cultivos, ${d.unusedPez} peces y ${d.unusedAgu} de agua.`,
                    `Vitales al caer: Hambre ${d.hunger}%, Sed ${d.thirst}%, Estamina ${d.stamina}.`,
                  ],
            retryTaunt:
              typeof parsed?.retryTaunt === 'string' && parsed.retryTaunt.trim()
                ? parsed.retryTaunt.trim()
                : 'Pulsa Reintentar y demuestra que no la mancas otra vez.',
          },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Error generando roast de muerte IA';
        return jsonResponse({ error: message, code: 'AI_UPSTREAM_ERROR' }, 502);
      }
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Edge Worker Entrypoint
// ---------------------------------------------------------------------------

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    try {
      const url = new URL(request.url);
      const path = url.pathname;

      // 1. WebSocket routes (/ws or /ws/rooms)
      if (path === '/ws' || path === '/ws/rooms' || path.startsWith('/ws/')) {
        const upgrade = (request.headers.get('upgrade') || '').toLowerCase();
        if (upgrade !== 'websocket') {
          return jsonResponse({ ok: false, error: 'Se requiere conexión WebSocket' }, 426);
        }
        const id = env.MAREA_DO.idFromName('global');
        const stub = env.MAREA_DO.get(id);
        return withCors(await stub.fetch(request));
      }

      // 2. Stateless API routes (health, Gemini AI, TITAN proxy)
      if (path === '/api' || path.startsWith('/api/')) {
        const statelessRes = await handleStatelessRoutes(request, env, url);
        if (statelessRes) return withCors(statelessRes);

        // 3. Stateful API routes (rooms, accounts, cloud save, leaderboard, bre-b) -> Durable Object
        const statefulPrefixes = [
          '/api/rooms',
          '/api/auth/',
          '/api/leaderboard',
          '/api/breb/',
          '/api/donations',
          '/api/dev/breb/',
        ];
        if (statefulPrefixes.some((p) => path === p || path.startsWith(p))) {
          const id = env.MAREA_DO.idFromName('global');
          const stub = env.MAREA_DO.get(id);
          return withCors(await stub.fetch(request));
        }

        return jsonResponse({ ok: false, error: 'Ruta API no encontrada' }, 404);
      }

      // 4. Static Assets + SPA Fallback
      if (env.ASSETS) {
        const assetRes = await env.ASSETS.fetch(request);
        return withCors(assetRes);
      }
      return jsonResponse({ ok: false, error: 'Asset binding not configured' }, 404);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error interno del Worker';
      return jsonResponse({ ok: false, error: message }, 500);
    }
  },
};

// ---------------------------------------------------------------------------
// Durable Object (SQLite-backed Free Plan Compatible Multiplayer & Persistence)
// ---------------------------------------------------------------------------

export class MareaServerDO {
  private readonly ctx: CfDurableObjectState;
  private readonly env: Env;
  private hydrated = false;
  private rooms = new Map<string, WorkerRoom>();
  private leaderboardRecords: StoredPlayerRecord[] = [];
  private donationRecords: DonationRecord[] = [];
  private brebRequestRecords: BrebPaymentRequestRecord[] = [];
  private devVerifyTokens = new Map<string, number>();
  private roomLastClockSentAt = new Map<string, number>();
  private socketMetaMap = new WeakMap<CfWebSocket, SocketMeta>();
  private httpLimiter = new SlidingWindowRateLimiter(2048);
  private wsActionLimiter = new WsActionLimiter(4096);

  constructor(ctx: CfDurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  private ensureHydrated(): void {
    if (this.hydrated) return;
    this.hydrated = true;

    const sql = this.ctx.storage.sql;
    sql.exec(`
      CREATE TABLE IF NOT EXISTS rooms_state (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        username_lower TEXT UNIQUE NOT NULL,
        player_profile_id TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS kv_store (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    const now = Date.now();
    const roomRows = sql.exec('SELECT id, data FROM rooms_state LIMIT ?', MAX_PERSISTED_ROOMS).toArray();
    for (const row of roomRows) {
      try {
        const parsed = JSON.parse(String(row.data || 'null'));
        const hydrated = this.hydrateRoomFromPersisted(parsed, now);
        if (hydrated) this.rooms.set(hydrated.id, hydrated);
      } catch {
        // ignore corrupted row
      }
    }

    for (const dr of DEFAULT_ROOMS) {
      const existing = this.rooms.get(dr.id);
      if (existing) {
        existing.isDefault = true;
        existing.name = dr.name;
        existing.isPrivate = false;
        if (typeof existing.roomWorldSeconds !== 'number') {
          Object.assign(existing, createInitialRoomClockFields(now));
        }
        if (!existing.agentCompany) {
          existing.agentCompany = createInitialRoomAgentCompany(existing.id, now);
        }
        if (!existing.agentSharedCache) {
          existing.agentSharedCache = new Map();
        }
        continue;
      }
      const created: WorkerRoom = {
        id: dr.id,
        name: dr.name,
        roomSeed: deriveRoomSeed(dr.id, false),
        isPrivate: false,
        password: '',
        isDefault: true,
        createdAt: now,
        lastActiveAt: now,
        entitySeq: 0,
        eventSeq: 0,
        ...createInitialRoomClockFields(now),
        clients: new Map(),
        messages: [],
        sharedEvents: [],
        newspaper: createEmptyRoomNewspaper(),
        clans: new Map(),
        claimedIslands: new Map(),
        reputations: new Map(),
        roomDrops: new Map(),
        claimedDropIds: new Map(),
        worldEntityDeltas: new Map(),
        roomEnemies: new Map(),
        defeatedEnemyIds: new Map(),
        roomAnimals: new Map(),
        defeatedAnimalIds: new Map(),
        roomBots: new Map(),
        agentCompany: createInitialRoomAgentCompany(dr.id, now),
        agentSharedCache: new Map(),
      };
      this.rooms.set(dr.id, created);
      this.saveRoomToSql(created, now);
    }

    this.leaderboardRecords = this.loadKvArray<StoredPlayerRecord>('leaderboard');
    this.donationRecords = this.loadKvArray<DonationRecord>('donations');
    this.brebRequestRecords = this.loadKvArray<BrebPaymentRequestRecord>('breb_requests');

    // Re-attach surviving Hibernation WebSockets if woken from hibernation
    const activeSockets = this.ctx.getWebSockets();
    for (const ws of activeSockets) {
      const att = this.readAttachment(ws);
      const meta = this.createSocketMeta(att?.ip || 'unknown', att?.playerId || `ANON-${randomHex(3).toUpperCase()}`, now);
      meta.roomId = att?.roomId || null;
      meta.voiceMicOn = Boolean(att?.voiceMicOn);
      this.socketMetaMap.set(ws, meta);
      if (att?.roomId && att.player) {
        const rm = this.rooms.get(att.roomId);
        if (rm) {
          rm.clients.set(ws, att.player);
        } else {
          meta.roomId = null;
        }
      }
    }
  }

  private loadKvArray<T>(key: string): T[] {
    try {
      const rows = this.ctx.storage.sql.exec('SELECT value FROM kv_store WHERE key = ? LIMIT 1', key).toArray();
      if (rows.length === 0) return [];
      const parsed: unknown = JSON.parse(String(rows[0].value || '[]'));
      if (!Array.isArray(parsed)) return [];
      return parsed.map((item) => stripUnsafeKeys(item)) as T[];
    } catch {
      return [];
    }
  }

  private saveKvArray<T>(key: string, arr: T[]): void {
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)',
      key,
      JSON.stringify(arr)
    );
  }

  private serializeRoomRoleplayState(room: WorkerRoom, now = Date.now()): PersistedRoomRoleplayRecord {
    return {
      id: room.id,
      name: room.name,
      roomSeed: room.roomSeed,
      isPrivate: Boolean(room.isPrivate || room.passwordHash),
      ...(room.passwordSalt && room.passwordHash
        ? { passwordSalt: room.passwordSalt, passwordHash: room.passwordHash }
        : {}),
      isDefault: Boolean(room.isDefault),
      createdAt: room.createdAt,
      lastActiveAt: room.lastActiveAt,
      eventSeq: Math.max(0, Math.floor(room.eventSeq || 0)),
      messages: room.messages.slice(-40),
      sharedEvents: room.sharedEvents.filter((ev) => ev.expiresAt > now).slice(-12),
      newspaper: {
        edition: Math.max(1, room.newspaper.edition || 1),
        lastDayPublished: Math.max(1, room.newspaper.lastDayPublished || 1),
        articles: room.newspaper.articles.slice(0, 8),
        ...(room.newspaper.aiSummary ? { aiSummary: room.newspaper.aiSummary } : {}),
      },
      clans: Array.from(room.clans.values()).slice(0, MAX_CLANS_PER_ROOM),
      claimedIslands: Array.from(room.claimedIslands.values()).slice(0, 24),
      reputations: Array.from(room.reputations.values())
        .sort((a, b) => b.bounty - a.bounty || b.updatedAt - a.updatedAt)
        .slice(0, MAX_REPUTATIONS_PER_ROOM),
    };
  }

  private hydrateRoomFromPersisted(raw: unknown, now = Date.now()): WorkerRoom | null {
    if (!isPlainObject(raw)) return null;
    const rawId = cleanText(raw.id, 32, '').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    if (!rawId) return null;

    const isDefault = Boolean(raw.isDefault);
    const name = cleanText(raw.name, 40, `Sala ${rawId}`);
    const roomSeed = clampInt(raw.roomSeed, 1, 2_147_483_647, deriveRoomSeed(rawId, !isDefault));
    const passwordSalt =
      typeof raw.passwordSalt === 'string' && /^[a-f0-9]{16,64}$/i.test(raw.passwordSalt)
        ? raw.passwordSalt
        : undefined;
    const passwordHash =
      typeof raw.passwordHash === 'string' && /^(?:pbkdf2:)?[a-f0-9]{64,128}$/i.test(raw.passwordHash)
        ? raw.passwordHash
        : undefined;
    const isPrivate = Boolean(raw.isPrivate || (passwordSalt && passwordHash));
    const createdAt = clampInt(raw.createdAt, 1, Number.MAX_SAFE_INTEGER, now);
    const lastActiveAt = clampInt(raw.lastActiveAt, createdAt, Number.MAX_SAFE_INTEGER, now);

    const clans = new Map<string, ServerRoomClan>();
    if (Array.isArray(raw.clans)) {
      for (const rawClan of raw.clans.slice(0, MAX_CLANS_PER_ROOM)) {
        const cleanClan = sanitizeRoomClan(rawClan);
        if (cleanClan) clans.set(cleanClan.id, cleanClan);
      }
    }

    const claimedIslands = new Map<string, ServerClaimedIsland>();
    if (Array.isArray(raw.claimedIslands)) {
      for (const rawIsland of raw.claimedIslands.slice(0, 24)) {
        const cleanIsland = sanitizeClaimedIsland(rawIsland, true);
        if (cleanIsland) claimedIslands.set(cleanIsland.islandId, cleanIsland);
      }
    }

    if (
      !isDefault &&
      now - lastActiveAt > 72 * 60 * 60 * 1000 &&
      clans.size === 0 &&
      claimedIslands.size === 0
    ) {
      return null;
    }

    const messages: ServerRoomChatMsg[] = Array.isArray(raw.messages)
      ? raw.messages
          .map((m) => sanitizeRoomChatMsg(m))
          .filter((m): m is ServerRoomChatMsg => Boolean(m))
          .slice(-40)
      : [];

    const sharedEvents: ServerRoomSharedEvent[] = Array.isArray(raw.sharedEvents)
      ? raw.sharedEvents
          .map((ev) => sanitizeRoomSharedEvent(ev))
          .filter((ev): ev is ServerRoomSharedEvent => ev !== null)
          .filter((ev) => ev.expiresAt > now)
          .slice(-12)
      : [];

    let newspaper: ServerRoomNewspaper = createEmptyRoomNewspaper();
    if (isPlainObject(raw.newspaper)) {
      const rawArticles = Array.isArray(raw.newspaper.articles) ? raw.newspaper.articles : [];
      const cleanArticles: ServerRoomNewsArticle[] = rawArticles
        .slice(0, 8)
        .map((a) => sanitizeNewsArticle(a, 'Redacción'))
        .filter((a): a is ServerRoomNewsArticle => Boolean(a));
      newspaper = {
        edition: clampInt(raw.newspaper.edition, 1, 99999, 1),
        lastDayPublished: clampInt(raw.newspaper.lastDayPublished, 1, 99999, 1),
        articles: cleanArticles,
        aiSummary:
          typeof raw.newspaper.aiSummary === 'string' && raw.newspaper.aiSummary.trim()
            ? cleanText(raw.newspaper.aiSummary, 240, '')
            : undefined,
      };
    }

    const reputations = new Map<string, ServerRoomReputation>();
    if (Array.isArray(raw.reputations)) {
      for (const rawRep of raw.reputations.slice(0, MAX_REPUTATIONS_PER_ROOM)) {
        const cleanRep = sanitizeRoomReputation(rawRep);
        if (cleanRep) reputations.set(cleanRep.playerId, cleanRep);
      }
    }

    let maxSeq = clampInt(raw.eventSeq, 0, Number.MAX_SAFE_INTEGER, 0);
    for (const m of messages) if (typeof m.seq === 'number' && m.seq > maxSeq) maxSeq = m.seq;
    for (const ev of sharedEvents) if (typeof ev.seq === 'number' && ev.seq > maxSeq) maxSeq = ev.seq;
    for (const art of newspaper.articles) if (typeof art.seq === 'number' && art.seq > maxSeq) maxSeq = art.seq;

    return {
      id: rawId,
      name,
      roomSeed,
      isPrivate,
      password: '',
      passwordSalt,
      passwordHash,
      isDefault,
      createdAt,
      lastActiveAt,
      entitySeq: maxSeq,
      eventSeq: maxSeq,
      ...createInitialRoomClockFields(now),
      clients: new Map(),
      messages,
      sharedEvents,
      newspaper,
      clans,
      claimedIslands,
      roomDrops: new Map(),
      claimedDropIds: new Map(),
      worldEntityDeltas: new Map(),
      roomEnemies: new Map(),
      defeatedEnemyIds: new Map(),
      roomAnimals: new Map(),
      defeatedAnimalIds: new Map(),
      roomBots: new Map(),
      agentCompany: createInitialRoomAgentCompany(rawId, now),
      agentSharedCache: new Map(),
      reputations,
    };
  }

  private saveRoomToSql(room: WorkerRoom, now = Date.now()): void {
    const serialized = JSON.stringify(this.serializeRoomRoleplayState(room, now));
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO rooms_state (id, data, updated_at) VALUES (?, ?, ?)',
      room.id,
      serialized,
      now
    );
  }

  private deleteRoomFromSql(roomId: string): void {
    this.ctx.storage.sql.exec('DELETE FROM rooms_state WHERE id = ?', roomId);
  }

  private createSocketMeta(ip: string, playerId: string, nowInit: number): SocketMeta {
    return {
      ip,
      cleanedUp: false,
      roomId: null,
      playerId,
      msgWinStart: nowInit,
      msgCount: 0,
      msgBurstStrikes: 0,
      msgHardStrikeWindowStart: 0,
      pingWinStart: nowInit,
      pingCount: 0,
      stateWinStart: nowInit,
      stateCount: 0,
      lastChatAt: 0,
      eventWinStart: nowInit,
      eventCount: 0,
      clanWinStart: nowInit,
      clanCount: 0,
      dropWinStart: nowInit,
      dropCount: 0,
      deltaWinStart: nowInit,
      deltaCount: 0,
      enemyWinStart: nowInit,
      enemyCount: 0,
      enemyPosWinStart: nowInit,
      enemyPosCount: 0,
      animalWinStart: nowInit,
      animalCount: 0,
      animalPosWinStart: nowInit,
      animalPosCount: 0,
      botWinStart: nowInit,
      botCount: 0,
      agentCacheWinStart: nowInit,
      agentCacheCount: 0,
      lastClaimIslandAt: 0,
      lastPvpDefeatedAt: 0,
      lastPvpByTarget: new Map(),
      voiceWinStart: nowInit,
      voiceCount: 0,
      voiceSignalWinStart: nowInit,
      voiceSignalCount: 0,
      voiceMicOn: false,
      lastAttachmentSyncAt: 0,
    };
  }

  private readAttachment(ws: CfWebSocket): WsAttachment | null {
    try {
      const att = ws.deserializeAttachment?.();
      if (isPlainObject(att)) {
        return {
          ip: typeof att.ip === 'string' ? att.ip : 'unknown',
          playerId: typeof att.playerId === 'string' ? att.playerId : `ANON-${randomHex(3).toUpperCase()}`,
          roomId: typeof att.roomId === 'string' ? att.roomId : null,
          voiceMicOn: Boolean(att.voiceMicOn),
          player: isPlainObject(att.player) ? (att.player as unknown as ServerRoomPlayer) : null,
        };
      }
    } catch {
      // ignore deserialization errors
    }
    return null;
  }

  private writeAttachment(ws: CfWebSocket, meta: SocketMeta, player: ServerRoomPlayer | null): void {
    try {
      ws.serializeAttachment?.({
        ip: meta.ip,
        playerId: meta.playerId,
        roomId: meta.roomId,
        voiceMicOn: meta.voiceMicOn,
        player,
      } satisfies WsAttachment);
    } catch {
      // ignore if attachment exceeds limit or socket closing
    }
  }

  private getOrInitMeta(ws: CfWebSocket): SocketMeta {
    let meta = this.socketMetaMap.get(ws);
    if (!meta) {
      const att = this.readAttachment(ws);
      const now = Date.now();
      meta = this.createSocketMeta(
        att?.ip || 'unknown',
        att?.playerId || `ANON-${randomHex(3).toUpperCase()}`,
        now
      );
      meta.roomId = att?.roomId || null;
      meta.voiceMicOn = Boolean(att?.voiceMicOn);
      this.socketMetaMap.set(ws, meta);
    }
    return meta;
  }

  private safeSendWs(sock: CfWebSocket, serialized: string): boolean {
    if (sock.readyState !== 1) return false;
    if (typeof sock.bufferedAmount === 'number' && sock.bufferedAmount > MAX_WS_BUFFERED_BYTES) return false;
    try {
      sock.send(serialized);
      return true;
    } catch {
      return false;
    }
  }

  private broadcastToRoom(room: WorkerRoom, payload: Record<string, unknown>, exclude?: CfWebSocket): void {
    let hasRecipient = false;
    for (const [sock] of room.clients.entries()) {
      if (exclude && sock === exclude) continue;
      if (sock.readyState === 1 && (typeof sock.bufferedAmount !== 'number' || sock.bufferedAmount <= MAX_WS_BUFFERED_BYTES)) {
        hasRecipient = true;
        break;
      }
    }
    if (!hasRecipient) return;
    const serialized = JSON.stringify(payload);
    for (const [sock] of room.clients.entries()) {
      if (exclude && sock === exclude) continue;
      this.safeSendWs(sock, serialized);
    }
  }

  private getRoomBotLeaderId(room: WorkerRoom): string | null {
    if (room.clients.size === 0) return null;
    const sorted = Array.from(room.clients.values())
      .map((p) => p.id)
      .sort();
    return sorted[0] || null;
  }

  private findOnlinePlayerById(room: WorkerRoom, playerId: string): ServerRoomPlayer | null {
    if (!playerId) return null;
    for (const p of room.clients.values()) {
      if (p.id === playerId) return p;
    }
    return null;
  }

  private findNearestOnlineOwnerId(
    room: WorkerRoom,
    x: number,
    y: number,
    excludePlayerId?: string
  ): string {
    let bestId = '';
    let bestD2 = Infinity;
    for (const p of room.clients.values()) {
      if (excludePlayerId && p.id === excludePlayerId) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestId = p.id;
      }
    }
    return bestId;
  }

  private buildRoomWorldClockPayload(room: WorkerRoom, now = Date.now()): Record<string, unknown> {
    return {
      roomWorldSeconds: Math.round(room.roomWorldSeconds * 100) / 100,
      dayClock: Math.round((room.roomWorldSeconds % DAY_CYCLE_SECONDS_SERVER) * 100) / 100,
      roomDayCount: room.roomDayCount,
      roomWeather: room.roomWeather,
      nextWeatherAt: room.nextWeatherAt,
      worldGovDecree: room.worldGovDecree,
      serverNow: now,
    };
  }

  private advanceRoomWorldClock(
    room: WorkerRoom,
    now = Date.now()
  ): { weatherChanged: boolean; dayChanged: boolean } {
    if (room.clients.size === 0) {
      room.lastWorldTickAt = now;
      return { weatherChanged: false, dayChanged: false };
    }
    const dtSec = Math.min(5, Math.max(0, (now - (room.lastWorldTickAt || now)) / 1000));
    room.lastWorldTickAt = now;
    room.roomWorldSeconds += dtSec;

    const prevDay = room.roomDayCount || 1;
    const nextDay = Math.max(1, Math.floor(room.roomWorldSeconds / DAY_CYCLE_SECONDS_SERVER) + 1);
    const dayChanged = nextDay !== prevDay;
    room.roomDayCount = nextDay;
    room.worldGovDecree = WORLD_GOV_DECREES_SERVER[nextDay % WORLD_GOV_DECREES_SERVER.length];

    let weatherChanged = false;
    if (!room.nextWeatherAt || now >= room.nextWeatherAt) {
      const prevWeather = room.roomWeather;
      const stepsPassed = room.nextWeatherAt
        ? Math.max(1, Math.floor((now - room.nextWeatherAt) / ROOM_WEATHER_INTERVAL_MS) + 1)
        : 1;
      const curIdx = Math.max(0, ROOM_WEATHER_OPTIONS_SERVER.indexOf(room.roomWeather));
      const hashOffset = 1 + ((room.roomSeed + nextDay + Math.floor(room.roomWorldSeconds / 45)) % 3);
      const nextIdx = (curIdx + hashOffset * stepsPassed) % ROOM_WEATHER_OPTIONS_SERVER.length;
      room.roomWeather = ROOM_WEATHER_OPTIONS_SERVER[nextIdx];
      room.nextWeatherAt =
        room.nextWeatherAt && now - room.nextWeatherAt < ROOM_WEATHER_INTERVAL_MS * 4
          ? room.nextWeatherAt + stepsPassed * ROOM_WEATHER_INTERVAL_MS
          : now + ROOM_WEATHER_INTERVAL_MS;
      weatherChanged = room.roomWeather !== prevWeather;
    }

    return { weatherChanged, dayChanged };
  }

  private upsertRoomReputation(
    room: WorkerRoom,
    player: ServerRoomPlayer,
    opts?: { addPvpWin?: boolean; now?: number }
  ): boolean {
    const now = opts?.now ?? Date.now();
    const prev = room.reputations.get(player.id);
    const nextBounty = Math.max(prev?.bounty ?? 0, player.bounty);
    const nextWins = (prev?.pvpWins ?? 0) + (opts?.addPvpWin ? 1 : 0);
    const changed =
      !prev ||
      prev.name !== player.name ||
      prev.bounty !== nextBounty ||
      prev.titleName !== player.titleName ||
      prev.clanId !== player.clanId ||
      prev.clanTag !== player.clanTag ||
      prev.pvpWins !== nextWins;
    if (!changed) return false;

    if (!prev && room.reputations.size >= MAX_REPUTATIONS_PER_ROOM) {
      let lowestId: string | null = null;
      let lowestScore = Infinity;
      for (const [rid, rep] of room.reputations.entries()) {
        const score = rep.bounty + rep.pvpWins * 1000;
        if (score < lowestScore) {
          lowestScore = score;
          lowestId = rid;
        }
      }
      if (lowestId) room.reputations.delete(lowestId);
    }

    room.reputations.set(player.id, {
      playerId: player.id,
      name: player.name,
      bounty: nextBounty,
      titleName: player.titleName,
      clanId: player.clanId,
      clanTag: player.clanTag,
      pvpWins: nextWins,
      updatedAt: now,
    });
    return true;
  }

  private appendRoomNewsArticle(room: WorkerRoom, article: ServerRoomNewsArticle): void {
    const dedup = room.newspaper.articles.filter(
      (a) => a.id !== article.id && a.headline !== article.headline
    );
    room.newspaper = {
      ...room.newspaper,
      edition: Math.max(1, room.newspaper.edition || 1),
      lastDayPublished: Math.max(room.newspaper.lastDayPublished || 1, article.day || 1),
      articles: [article, ...dedup].slice(0, 8),
    };
  }

  private pruneInactiveRooms(now = Date.now()): boolean {
    let changed = false;
    for (const [id, rm] of this.rooms.entries()) {
      const prevEvLen = rm.sharedEvents.length;
      rm.sharedEvents = rm.sharedEvents.filter((ev) => ev.expiresAt > now);
      if (rm.sharedEvents.length !== prevEvLen) changed = true;
      pruneRoomDropsAndClaims(rm, now);
      pruneRoomEnemies(rm, now);
      pruneRoomAnimals(rm, now);
      const hasPersistentHoldings = rm.clans.size > 0 || rm.claimedIslands.size > 0;
      const customTtlMs = hasPersistentHoldings ? 24 * 60 * 60 * 1000 : 20 * 60 * 1000;
      if (!rm.isDefault && rm.clients.size === 0 && now - rm.lastActiveAt > customTtlMs) {
        this.rooms.delete(id);
        this.deleteRoomFromSql(id);
        changed = true;
      } else if (rm.sharedEvents.length !== prevEvLen) {
        this.saveRoomToSql(rm, now);
      }
    }
    return changed;
  }

  private async ensureClockAlarmScheduled(): Promise<void> {
    let anyClients = false;
    let hasCustomIdle = false;
    for (const rm of this.rooms.values()) {
      if (rm.clients.size > 0) {
        anyClients = true;
        break;
      }
      if (!rm.isDefault) hasCustomIdle = true;
    }
    if (anyClients) {
      const cur = await this.ctx.storage.getAlarm();
      if (!cur || cur > Date.now() + 2500) {
        await this.ctx.storage.setAlarm(Date.now() + 2000);
      }
    } else if (hasCustomIdle) {
      const cur = await this.ctx.storage.getAlarm();
      if (!cur) {
        await this.ctx.storage.setAlarm(Date.now() + 60_000);
      }
    }
  }

  private detachSocketFromRoom(ws: CfWebSocket): void {
    const meta = this.getOrInitMeta(ws);
    if (!meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    if (room) {
      const prevLeaderId = this.getRoomBotLeaderId(room);
      const leaving = room.clients.get(ws);
      room.clients.delete(ws);
      const now = Date.now();
      room.lastActiveAt = now;
      if (leaving) {
        let shroudedIslandName = '';
        for (const [islId, claim] of room.claimedIslands.entries()) {
          if (claim.ownerId === leaving.id) {
            room.claimedIslands.set(islId, {
              ...claim,
              online: false,
              updatedAt: now,
            });
            shroudedIslandName = claim.islandName || islId;
          }
        }
        const reassignedEnemies: ServerRoomEnemy[] = [];
        for (const en of room.roomEnemies.values()) {
          if (en.alive && en.ownerId === leaving.id) {
            en.ownerId = this.findNearestOnlineOwnerId(room, en.x, en.y);
            en.updatedAt = now;
            reassignedEnemies.push(en);
          }
        }
        const reassignedAnimals: ServerRoomAnimal[] = [];
        for (const an of room.roomAnimals.values()) {
          if (an.alive && an.ownerId === leaving.id) {
            an.ownerId = this.findNearestOnlineOwnerId(room, an.x, an.y);
            an.updatedAt = now;
            reassignedAnimals.push(an);
          }
        }
        const nextLeaderId = this.getRoomBotLeaderId(room);
        const companyChanged = recomputeRoomAgentCompany(room, now);
        this.broadcastToRoom(room, { type: 'player_left', playerId: leaving.id });
        if (reassignedEnemies.length > 0 && room.clients.size > 0) {
          this.broadcastToRoom(room, { type: 'room_enemies_sync', enemies: reassignedEnemies });
        }
        if (reassignedAnimals.length > 0 && room.clients.size > 0) {
          this.broadcastToRoom(room, { type: 'room_animals_sync', animals: reassignedAnimals });
        }
        if (room.clients.size > 0 && prevLeaderId !== nextLeaderId) {
          this.broadcastToRoom(room, {
            type: 'room_bot_leader',
            leaderId: nextLeaderId,
            bots: Array.from(room.roomBots.values()),
          });
        }
        if (room.clients.size > 0 && companyChanged) {
          this.broadcastToRoom(room, {
            type: 'room_agent_network',
            agentCompany: room.agentCompany,
          });
        }
        if (shroudedIslandName) {
          this.broadcastToRoom(room, {
            type: 'claimed_islands',
            claimedIslands: Array.from(room.claimedIslands.values()),
          });
        }
        const sysMsg: ServerRoomChatMsg = {
          id: `sys_${now}_${Math.random().toString(36).slice(2, 6)}`,
          senderId: 'system',
          senderName: 'Sistema',
          text: shroudedIslandName
            ? `${leaving.name} salió de la sala. 🌫️ ${shroudedIslandName} se elevó bajo Escudo de Niebla.`
            : `${leaving.name} salió de la sala.`,
          createdAt: now,
          seq: ++room.eventSeq,
          system: true,
        };
        room.messages = [...room.messages, sysMsg].slice(-40);
        this.broadcastToRoom(room, { type: 'chat', message: sysMsg });
        this.saveRoomToSql(room, now);
      }
    }
    meta.voiceMicOn = false;
    meta.roomId = null;
    this.writeAttachment(ws, meta, null);
  }

  // -------------------------------------------------------------------------
  // Durable Object Fetch (WebSocket Upgrade + Stateful HTTP REST)
  // -------------------------------------------------------------------------

  async fetch(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    try {
      return await this.handleHttpOrWsFetch(request);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error interno del servidor de salas';
      return jsonResponse({ ok: false, error: message }, 500);
    }
  }

  private async handleHttpOrWsFetch(request: Request): Promise<Response> {
    this.ensureHydrated();

    const url = new URL(request.url);
    const path = url.pathname;
    const ip = getRequestIp(request);

    // WebSocket Upgrade (/ws or /ws/rooms)
    if (path === '/ws' || path === '/ws/rooms' || path.startsWith('/ws/')) {
      const upgrade = (request.headers.get('upgrade') || '').toLowerCase();
      if (upgrade !== 'websocket') {
        return jsonResponse({ ok: false, error: 'Se requiere conexión WebSocket' }, 426);
      }

      const activeSockets = this.ctx.getWebSockets();
      if (activeSockets.length >= MAX_TOTAL_WS_CLIENTS) {
        return jsonResponse({ ok: false, error: 'Capacidad de salas temporalmente llena' }, 503);
      }
      let sameIp = 0;
      for (const s of activeSockets) {
        const m = this.socketMetaMap.get(s) || this.readAttachment(s);
        if (m && m.ip === ip) sameIp++;
      }
      if (sameIp >= MAX_WS_CLIENTS_PER_IP) {
        return jsonResponse({ ok: false, error: 'Demasiadas conexiones WebSocket desde esta IP' }, 429);
      }

      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      const playerId = `ANON-${randomHex(3).toUpperCase()}`;
      const meta = this.createSocketMeta(ip, playerId, Date.now());
      this.socketMetaMap.set(server, meta);
      this.ctx.acceptWebSocket(server);
      this.writeAttachment(server, meta, null);

      return new Response(null, {
        status: 101,
        webSocket: client,
        headers: CORS_HEADERS,
      } as unknown as ResponseInit);
    }

    // GET /api/rooms
    if (path === '/api/rooms' && request.method === 'GET') {
      if (!this.httpLimiter.allow(`rooms_list:${ip}`, 35, 30_000)) {
        return jsonResponse({ ok: false, error: 'Demasiadas consultas de salas. Espera unos segundos.', code: 'RATE_LIMITED' }, 429);
      }
      this.pruneInactiveRooms();
      const list = Array.from(this.rooms.values())
        .filter((r) => !r.isPrivate || r.isDefault)
        .map((r) => ({
          id: r.id,
          name: r.name,
          playerCount: r.clients.size,
          maxPlayers: MAX_PLAYERS_PER_ROOM,
          isPrivate: Boolean(r.isPrivate || r.passwordHash),
          createdAt: r.createdAt,
        }))
        .sort((a, b) => b.playerCount - a.playerCount || a.createdAt - b.createdAt);
      return jsonResponse({ ok: true, rooms: list });
    }

    // Accounts & Cloud Save
    if (path === '/api/auth/register' && request.method === 'POST') {
      if (!this.httpLimiter.allow(`auth_reg:${ip}`, 10, 60_000)) {
        return jsonResponse({ ok: false, error: 'Demasiados registros seguidos. Intenta en un minuto.', code: 'RATE_LIMITED' }, 429);
      }
      const body = (await readJsonBodySafe(request)) || {};
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const captainName = cleanText(body.captainName, 24, username.slice(0, 24) || 'Lufro D. Marea');
      const country = cleanText(body.country, 8, 'CO').toUpperCase();
      const requestedProfileId = isValidId(body.playerProfileId, 3, 24) ? body.playerProfileId : '';

      if (username.length < 3 || username.length > 24 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
        return jsonResponse({ error: 'El usuario debe tener entre 3 y 24 caracteres (letras, números, _ . -).' }, 400);
      }
      if (password.length < 6 || password.length > 128) {
        return jsonResponse({ error: 'La contraseña debe tener entre 6 y 128 caracteres.' }, 400);
      }

      const lower = username.toLowerCase();
      const existing = this.ctx.storage.sql
        .exec('SELECT id FROM accounts WHERE username_lower = ? LIMIT 1', lower)
        .toArray();
      if (existing.length > 0) {
        return jsonResponse({ error: 'Ese nombre de usuario ya está registrado.' }, 409);
      }

      let initialCloudSave: Record<string, unknown> | null = null;
      if (body.initialSave !== undefined && body.initialSave !== null) {
        const validated = validateCloudSavePayload(body.initialSave);
        if (validated.ok) initialCloudSave = validated.data;
      }

      const { salt, hash } = await hashSecretPbkdf2(password, 128);
      const now = Date.now();
      const account: AccountRecord = {
        id: `acc_${randomHex(6)}`,
        username,
        usernameLower: lower,
        passwordSalt: salt,
        passwordHash: hash,
        playerProfileId: requestedProfileId || `MM-${randomHex(3).toUpperCase()}`,
        captainName,
        country,
        avatarColor: '#38bdf8',
        motto: 'Rumbo al tesoro de One Pice',
        bio: '',
        cloudSave: initialCloudSave,
        cloudSavedAt: initialCloudSave ? now : null,
        createdAt: now,
        updatedAt: now,
      };
      this.ctx.storage.sql.exec(
        'INSERT INTO accounts (id, username_lower, player_profile_id, data) VALUES (?, ?, ?, ?)',
        account.id,
        lower,
        account.playerProfileId,
        JSON.stringify(account)
      );

      this.ctx.storage.sql.exec('DELETE FROM sessions WHERE expires_at <= ?', now);
      const token = randomHex(24);
      this.ctx.storage.sql.exec(
        'INSERT INTO sessions (token, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
        token,
        account.id,
        now,
        now + 30 * 24 * 60 * 60 * 1000
      );

      return jsonResponse({ token, account: sanitizeAccount(account), cloudSave: account.cloudSave }, 201);
    }

    if (path === '/api/auth/login' && request.method === 'POST') {
      if (!this.httpLimiter.allow(`auth_login:${ip}`, 15, 60_000)) {
        return jsonResponse({ ok: false, error: 'Demasiados intentos de sesión. Espera unos segundos.', code: 'RATE_LIMITED' }, 429);
      }
      const body = (await readJsonBodySafe(request)) || {};
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const rows = this.ctx.storage.sql
        .exec('SELECT data FROM accounts WHERE username_lower = ? LIMIT 1', username)
        .toArray();
      const account = rows.length > 0 ? (JSON.parse(String(rows[0].data)) as AccountRecord) : null;
      if (!account || !(await verifyHashedSecret(password, account.passwordSalt, account.passwordHash, 256))) {
        return jsonResponse({ error: 'Usuario o contraseña incorrectos.' }, 401);
      }

      const now = Date.now();
      this.ctx.storage.sql.exec('DELETE FROM sessions WHERE expires_at <= ?', now);
      const token = randomHex(24);
      this.ctx.storage.sql.exec(
        'INSERT INTO sessions (token, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
        token,
        account.id,
        now,
        now + 30 * 24 * 60 * 60 * 1000
      );
      return jsonResponse({ token, account: sanitizeAccount(account), cloudSave: account.cloudSave });
    }

    if (path === '/api/auth/logout' && request.method === 'POST') {
      const token = extractBearerToken(request);
      if (token) {
        this.ctx.storage.sql.exec('DELETE FROM sessions WHERE token = ?', token);
      }
      return jsonResponse({ ok: true });
    }

    if (path === '/api/auth/me' && request.method === 'GET') {
      const account = this.getAuthenticatedAccount(request);
      if (!account) {
        return jsonResponse({ error: 'Sesión no válida o expirada.' }, 401);
      }
      const includeSave = url.searchParams.get('includeSave') === '1';
      return jsonResponse({
        account: sanitizeAccount(account),
        cloudSave: includeSave ? account.cloudSave : undefined,
      });
    }

    if (path === '/api/auth/profile' && request.method === 'PUT') {
      const account = this.getAuthenticatedAccount(request);
      if (!account) {
        return jsonResponse({ error: 'Inicia sesión primero.' }, 401);
      }
      const body = (await readJsonBodySafe(request)) || {};
      if (typeof body.captainName === 'string' && body.captainName.trim()) {
        account.captainName = cleanText(body.captainName, 24, account.captainName);
      }
      if (typeof body.country === 'string' && body.country.trim()) {
        account.country = cleanText(body.country, 8, account.country).toUpperCase();
      }
      if (typeof body.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.avatarColor)) {
        account.avatarColor = body.avatarColor;
      }
      if (typeof body.motto === 'string') {
        account.motto = cleanText(body.motto, 80, '');
      }
      if (typeof body.bio === 'string') {
        account.bio = cleanText(body.bio, 200, '');
      }
      account.updatedAt = Date.now();
      this.ctx.storage.sql.exec('UPDATE accounts SET data = ? WHERE id = ?', JSON.stringify(account), account.id);
      return jsonResponse({ account: sanitizeAccount(account) });
    }

    if (path === '/api/auth/save-cloud' && request.method === 'POST') {
      if (!this.httpLimiter.allow(`cloud_save:${ip}`, 30, 60_000)) {
        return jsonResponse({ ok: false, error: 'Demasiados guardados seguidos.', code: 'RATE_LIMITED' }, 429);
      }
      const account = this.getAuthenticatedAccount(request);
      if (!account) {
        return jsonResponse({ error: 'Inicia sesión para guardar en la nube.' }, 401);
      }
      const body = (await readJsonBodySafe(request, 2_000_000)) || {};
      const validated = validateCloudSavePayload(body.saveData);
      if (validated.ok === false) {
        return jsonResponse({ error: validated.error }, 400);
      }
      account.cloudSave = validated.data;
      account.cloudSavedAt = Date.now();
      account.updatedAt = account.cloudSavedAt;
      this.ctx.storage.sql.exec('UPDATE accounts SET data = ? WHERE id = ?', JSON.stringify(account), account.id);
      return jsonResponse({ ok: true, cloudSavedAt: account.cloudSavedAt, account: sanitizeAccount(account) });
    }

    if (path === '/api/auth/load-cloud' && request.method === 'GET') {
      const account = this.getAuthenticatedAccount(request);
      if (!account) {
        return jsonResponse({ error: 'Inicia sesión para cargar tu partida en la nube.' }, 401);
      }
      if (!account.cloudSave) {
        return jsonResponse({ error: 'Aún no tienes una partida guardada en la nube.' }, 404);
      }
      return jsonResponse({ ok: true, cloudSavedAt: account.cloudSavedAt, saveData: account.cloudSave });
    }

    if (path === '/api/auth/account' && request.method === 'DELETE') {
      const account = this.getAuthenticatedAccount(request);
      if (!account) {
        return jsonResponse({ error: 'Inicia sesión para eliminar tu cuenta.' }, 401);
      }
      this.ctx.storage.sql.exec('DELETE FROM accounts WHERE id = ?', account.id);
      this.ctx.storage.sql.exec('DELETE FROM sessions WHERE account_id = ?', account.id);
      this.leaderboardRecords = this.leaderboardRecords.filter((r) => r.id !== account.playerProfileId);
      this.saveKvArray('leaderboard', this.leaderboardRecords);
      return jsonResponse({ ok: true, deletedAccountId: account.id });
    }

    // World Leaderboard
    if (path === '/api/leaderboard' && request.method === 'GET') {
      const now = Date.now();
      return jsonResponse({ players: this.buildLeaderboardResponse(now), serverTime: now });
    }

    if (path === '/api/leaderboard/sync' && request.method === 'POST') {
      if (!this.httpLimiter.allow(`lb_sync:${ip}`, 30, 60_000)) {
        return jsonResponse({ ok: false, error: 'Demasiadas sincronizaciones.', code: 'RATE_LIMITED' }, 429);
      }
      const body = (await readJsonBodySafe(request)) || {};
      const clean = sanitizeLeaderboardSyncInput(body);
      if (!clean) {
        return jsonResponse({ error: 'ID de jugador inválido o reservado.' }, 400);
      }
      const now = Date.now();
      const idx = this.leaderboardRecords.findIndex((r) => r.id === clean.id);
      if (idx >= 0) {
        const prev = this.leaderboardRecords[idx];
        const maxScore = Math.max(prev.maxScore, clean.incomingMax, clean.currentScore);
        const maxAch = Math.max(prev.achievementsCount || 0, clean.achievementsCount);
        const maxDonor = Boolean(prev.donorUnlocked || clean.donorUnlocked);
        this.leaderboardRecords[idx] = {
          id: clean.id,
          name: clean.name,
          country: clean.country,
          maxScore,
          currentScore: clean.currentScore,
          dayCount: clean.dayCount,
          level: clean.level,
          bounty: clean.bounty,
          clanTag: clean.clanTag,
          titleName: clean.titleName,
          shipClass: clean.shipClass,
          kills: Math.max(prev.kills || 0, clean.kills),
          islandsVisited: Math.max(prev.islandsVisited || 0, clean.islandsVisited),
          donorUnlocked: maxDonor,
          achievementsCount: maxAch,
          titlesCount: Math.max(prev.titlesCount || 1, clean.titlesCount),
          unlockedAchievementsPreview:
            clean.unlockedAchievementsPreview.length > 0
              ? clean.unlockedAchievementsPreview
              : prev.unlockedAchievementsPreview || [],
          unlockedTitlesPreview:
            clean.unlockedTitlesPreview.length > 0
              ? clean.unlockedTitlesPreview
              : prev.unlockedTitlesPreview || [],
          flameTier: computeFlameTier({ achievementsCount: maxAch, maxScore, donorUnlocked: maxDonor }),
          lastSeen: now,
        };
      } else {
        const maxScore = Math.max(clean.incomingMax, clean.currentScore);
        this.leaderboardRecords.push({
          id: clean.id,
          name: clean.name,
          country: clean.country,
          maxScore,
          currentScore: clean.currentScore,
          dayCount: clean.dayCount,
          level: clean.level,
          bounty: clean.bounty,
          clanTag: clean.clanTag,
          titleName: clean.titleName,
          shipClass: clean.shipClass,
          kills: clean.kills,
          islandsVisited: clean.islandsVisited,
          donorUnlocked: clean.donorUnlocked,
          achievementsCount: clean.achievementsCount,
          titlesCount: clean.titlesCount,
          unlockedAchievementsPreview: clean.unlockedAchievementsPreview,
          unlockedTitlesPreview: clean.unlockedTitlesPreview,
          flameTier: computeFlameTier({
            achievementsCount: clean.achievementsCount,
            maxScore,
            donorUnlocked: clean.donorUnlocked,
          }),
          lastSeen: now,
        });
      }
      this.saveKvArray('leaderboard', this.leaderboardRecords);
      return jsonResponse({ players: this.buildLeaderboardResponse(now), serverTime: now });
    }

    // Bre-B & Donations
    if ((path === '/api/breb/config' || path === '/api/donations') && request.method === 'GET') {
      const rawId = url.searchParams.get('playerProfileId') || '';
      const playerProfileId = isValidId(rawId, 2, 32) ? rawId : '';
      return jsonResponse(this.buildDonationsPayload(playerProfileId || undefined));
    }

    if (path === '/api/breb/submit' && request.method === 'POST') {
      if (!this.httpLimiter.allow(`breb_sub:${ip}`, 8, 60_000)) {
        return jsonResponse({ ok: false, error: 'Demasiados envíos seguidos.', code: 'RATE_LIMITED' }, 429);
      }
      const body = (await readJsonBodySafe(request)) || {};
      const donorName = cleanText(body.donorName, 36, 'Capitán Solidario');
      const playerProfileId = isValidId(body.playerProfileId, 2, 32) ? body.playerProfileId : 'anon_player';
      const purpose: 'donation' | 'extra_life' = body.purpose === 'extra_life' ? 'extra_life' : 'donation';
      const reference = cleanText(body.reference, 64, '');
      const message = cleanText(body.message, 140, '');
      const defaultAmount = purpose === 'extra_life' ? 1000 : 20000;
      const amountCop = clampInt(body.amountCop, 1000, 50_000_000, defaultAmount);

      if (reference.length < 4) {
        return jsonResponse(
          { error: 'Ingresa la referencia o comprobante del pago realizado por Bre-B (mínimo 4 caracteres).' },
          400
        );
      }
      const refLower = reference.toLowerCase();
      const duplicate = this.brebRequestRecords.find(
        (r) => r.reference.trim().toLowerCase() === refLower && r.status !== 'rejected'
      );
      if (duplicate) {
        return jsonResponse({ error: 'Esa referencia Bre-B ya fue registrada y está en revisión o aprobada.' }, 409);
      }
      const now = Date.now();
      const code = `BREB-${randomHex(3).toUpperCase()}`;
      const record: BrebPaymentRequestRecord = {
        id: `breb_${now}_${randomHex(3)}`,
        code,
        playerProfileId,
        donorName,
        purpose,
        amountCop,
        reference,
        message,
        status: 'pending',
        grantExtraLife: false,
        grantDonationRewards: false,
        rewards: null,
        claimedByClient: false,
        createdAt: now,
      };
      this.brebRequestRecords.unshift(record);
      this.brebRequestRecords = this.brebRequestRecords.slice(0, 400);
      this.saveKvArray('breb_requests', this.brebRequestRecords);
      return jsonResponse({ ok: true, request: record, ...this.buildDonationsPayload(playerProfileId) }, 201);
    }

    if (path === '/api/breb/claim-approved' && request.method === 'POST') {
      const body = (await readJsonBodySafe(request)) || {};
      const playerProfileId = cleanText(body.playerProfileId, 32, '');
      const requestId = cleanText(body.requestId, 48, '');
      if (!playerProfileId) {
        return jsonResponse({ error: 'playerProfileId requerido.' }, 400);
      }
      const claimable = this.brebRequestRecords.filter(
        (r) =>
          r.playerProfileId === playerProfileId &&
          r.status === 'approved' &&
          !r.claimedByClient &&
          (!requestId || r.id === requestId)
      );
      if (claimable.length === 0) {
        return jsonResponse({
          ok: true,
          claimedCount: 0,
          mergedRewards: null,
          extraLivesGranted: 0,
          donationRewardGranted: false,
          ...this.buildDonationsPayload(playerProfileId),
        });
      }
      const merged: BrebRewardPayload = {};
      let extraLivesGranted = 0;
      let donationRewardGranted = false;
      for (const r of claimable) {
        r.claimedByClient = true;
        if (r.grantExtraLife) {
          extraLivesGranted += 1;
          merged.extraLives = (merged.extraLives || 0) + 1;
        }
        if (r.grantDonationRewards && r.rewards) {
          donationRewardGranted = true;
          if (r.rewards.donorUnlock) merged.donorUnlock = true;
          if (r.rewards.oro) merged.oro = (merged.oro || 0) + r.rewards.oro;
          if (r.rewards.mad) merged.mad = (merged.mad || 0) + r.rewards.mad;
          if (r.rewards.hie) merged.hie = (merged.hie || 0) + r.rewards.hie;
          if (r.rewards.tit) merged.tit = (merged.tit || 0) + r.rewards.tit;
          if (r.rewards.cri) merged.cri = (merged.cri || 0) + r.rewards.cri;
          if (r.rewards.frag_epico) merged.frag_epico = (merged.frag_epico || 0) + r.rewards.frag_epico;
          if (r.rewards.frag_legendario) merged.frag_legendario = (merged.frag_legendario || 0) + r.rewards.frag_legendario;
        }
      }
      this.saveKvArray('breb_requests', this.brebRequestRecords);
      return jsonResponse({
        ok: true,
        claimedCount: claimable.length,
        mergedRewards: merged,
        extraLivesGranted,
        donationRewardGranted,
        lastDonorName: claimable[0].donorName,
        lastAmountCop: claimable[0].amountCop,
        ...this.buildDonationsPayload(playerProfileId),
      });
    }

    if (path === '/api/dev/breb/auth' && request.method === 'POST') {
      if (!this.httpLimiter.allow(`dev_auth:${ip}`, 8, 60_000)) {
        return jsonResponse({ ok: false, error: 'Demasiados intentos de verificación.', code: 'RATE_LIMITED' }, 429);
      }
      const body = (await readJsonBodySafe(request)) || {};
      const passkey = typeof body.passkey === 'string' ? body.passkey : '';
      if (!(await verifyDeveloperPasskey(passkey, this.env))) {
        return jsonResponse({ error: 'Clave de desarrollador incorrecta.' }, 401);
      }
      const now = Date.now();
      for (const [tok, exp] of this.devVerifyTokens.entries()) {
        if (exp < now) this.devVerifyTokens.delete(tok);
      }
      const token = randomHex(24);
      const expiresAt = now + 4 * 60 * 60 * 1000;
      this.devVerifyTokens.set(token, expiresAt);
      return jsonResponse({ ok: true, devToken: token, expiresAt });
    }

    if (path === '/api/dev/breb/requests' && request.method === 'GET') {
      if (!this.getAuthenticatedDevToken(request)) {
        return jsonResponse({ error: 'Sesión de desarrollador no autorizada.' }, 401);
      }
      const sorted = [...this.brebRequestRecords].sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return b.createdAt - a.createdAt;
      });
      return jsonResponse({ ok: true, requests: sorted.slice(0, 120) });
    }

    if (path === '/api/dev/breb/decide' && request.method === 'POST') {
      if (!this.getAuthenticatedDevToken(request)) {
        return jsonResponse({ error: 'Sesión de desarrollador no autorizada.' }, 401);
      }
      const body = (await readJsonBodySafe(request)) || {};
      const requestId = cleanText(body.requestId, 48, '');
      const decision: 'approve' | 'reject' = body.decision === 'reject' ? 'reject' : 'approve';
      const grantExtraLife = decision === 'approve' && Boolean(body.grantExtraLife);
      const grantDonationRewards = decision === 'approve' && Boolean(body.grantDonationRewards);
      const decisionNote = cleanText(body.note, 120, '');

      const rec = this.brebRequestRecords.find((r) => r.id === requestId);
      if (!rec) {
        return jsonResponse({ error: 'Solicitud Bre-B no encontrada.' }, 404);
      }
      const now = Date.now();
      rec.reviewedAt = now;
      rec.decisionNote = decisionNote || undefined;

      if (decision === 'reject') {
        rec.status = 'rejected';
        rec.grantExtraLife = false;
        rec.grantDonationRewards = false;
        rec.rewards = null;
        this.saveKvArray('breb_requests', this.brebRequestRecords);
        return jsonResponse({ ok: true, request: rec });
      }

      rec.status = 'approved';
      rec.grantExtraLife = grantExtraLife;
      rec.grantDonationRewards = grantDonationRewards;
      const rewardPayload: BrebRewardPayload = {};
      if (grantExtraLife) rewardPayload.extraLives = 1;
      if (grantDonationRewards) {
        rewardPayload.donorUnlock = true;
        rewardPayload.oro = 45;
        rewardPayload.tit = 12;
        rewardPayload.frag_epico = 2;
        rewardPayload.frag_legendario = 1;
      }
      rec.rewards = rewardPayload;
      this.saveKvArray('breb_requests', this.brebRequestRecords);

      const existingDonation = this.donationRecords.find(
        (d) => d.reference.trim().toLowerCase() === rec.reference.trim().toLowerCase()
      );
      if (!existingDonation && (grantExtraLife || grantDonationRewards)) {
        this.donationRecords.unshift({
          id: `don_${now}_${randomHex(2)}`,
          donorName: rec.donorName,
          amountCop: rec.amountCop,
          channel: `Bre-B (${BREB_KEY})`,
          reference: rec.reference,
          message: rec.message,
          purpose: rec.purpose,
          grantedExtraLife: grantExtraLife,
          grantedDonationRewards: grantDonationRewards,
          verificationStatus: 'approved_dev',
          createdAt: now,
        });
        this.donationRecords = this.donationRecords.slice(0, 200);
        this.saveKvArray('donations', this.donationRecords);
      }
      return jsonResponse({ ok: true, request: rec });
    }

    return jsonResponse({ ok: false, error: 'Ruta API no encontrada' }, 404);
  }

  private getAuthenticatedAccount(request: Request): AccountRecord | null {
    const token = extractBearerToken(request);
    if (!token) return null;
    const now = Date.now();
    const sessRows = this.ctx.storage.sql
      .exec('SELECT account_id, expires_at FROM sessions WHERE token = ? LIMIT 1', token)
      .toArray();
    if (sessRows.length === 0) return null;
    const expiresAt = Number(sessRows[0].expires_at || 0);
    if (expiresAt <= now) {
      this.ctx.storage.sql.exec('DELETE FROM sessions WHERE token = ?', token);
      return null;
    }
    const accountId = String(sessRows[0].account_id || '');
    const accRows = this.ctx.storage.sql.exec('SELECT data FROM accounts WHERE id = ? LIMIT 1', accountId).toArray();
    if (accRows.length === 0) return null;
    try {
      return JSON.parse(String(accRows[0].data)) as AccountRecord;
    } catch {
      return null;
    }
  }

  private getAuthenticatedDevToken(request: Request): string | null {
    const token = extractBearerToken(request);
    if (!token) return null;
    const exp = this.devVerifyTokens.get(token);
    if (!exp || exp < Date.now()) {
      if (exp) this.devVerifyTokens.delete(token);
      return null;
    }
    return token;
  }

  private buildLeaderboardResponse(now: number) {
    const realIds = new Set(this.leaderboardRecords.map((r) => r.id));
    const bots = buildBotLeaderboardEntries(now).filter((b) => !realIds.has(b.id));
    return [
      ...this.leaderboardRecords.map((entry) => ({
        ...entry,
        achievementsCount: entry.achievementsCount ?? 0,
        titlesCount: entry.titlesCount ?? 1,
        unlockedAchievementsPreview: Array.isArray(entry.unlockedAchievementsPreview)
          ? entry.unlockedAchievementsPreview.slice(0, 6)
          : [],
        unlockedTitlesPreview: Array.isArray(entry.unlockedTitlesPreview)
          ? entry.unlockedTitlesPreview.slice(0, 5)
          : [],
        flameTier: computeFlameTier(entry),
        activeNow: now - entry.lastSeen <= ACTIVE_WINDOW_MS,
      })),
      ...bots,
    ]
      .sort((a, b) => {
        if (b.maxScore !== a.maxScore) return b.maxScore - a.maxScore;
        if (b.currentScore !== a.currentScore) return b.currentScore - a.currentScore;
        return b.lastSeen - a.lastSeen;
      })
      .slice(0, 100)
      .map((row, idx) => ({
        ...row,
        botRoleLabel: 'isBot' in row && row.isBot ? getDynamicSeaRoleLabel(idx) : undefined,
      }));
  }

  private buildDonationsPayload(playerProfileId?: string) {
    const sorted = [...this.donationRecords].sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
    const totalCop = this.donationRecords.reduce((acc, d) => {
      if (typeof d.amountCop === 'number' && Number.isFinite(d.amountCop)) return acc + d.amountCop;
      return acc;
    }, 0);
    const myRequests = playerProfileId
      ? this.brebRequestRecords
          .filter((r) => r.playerProfileId === playerProfileId)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, 15)
          .map((r) => ({
            id: r.id,
            code: r.code,
            donorName: r.donorName,
            purpose: r.purpose,
            amountCop: r.amountCop,
            reference: r.reference,
            status: r.status,
            grantExtraLife: r.grantExtraLife,
            grantDonationRewards: r.grantDonationRewards,
            claimedByClient: r.claimedByClient,
            decisionNote: r.decisionNote,
            createdAt: r.createdAt,
            reviewedAt: r.reviewedAt,
          }))
      : [];
    return {
      brebKey: BREB_KEY,
      creatorName: CREATOR_NAME,
      currency: 'COP',
      donations: sorted,
      myRequests,
      totalCop,
      supporterCount: this.donationRecords.length,
    };
  }

  // -------------------------------------------------------------------------
  // Durable Object WebSocket Hibernation Handlers
  // -------------------------------------------------------------------------

  async webSocketMessage(ws: CfWebSocket, message: string | ArrayBuffer): Promise<void> {
    this.ensureHydrated();
    const rawStr = typeof message === 'string' ? message : new TextDecoder().decode(message);
    if (rawStr.length > 32 * 1024) {
      try {
        ws.close(4009, 'Mensaje demasiado grande.');
      } catch {
        // ignore
      }
      return;
    }

    const meta = this.getOrInitMeta(ws);
    const now = Date.now();
    const msg = safeJsonParse(rawStr);
    if (!msg) return;
    const type = cleanText(msg.type, 36, '');
    if (!type) return;

    if (now - meta.msgWinStart > WS_TRAFFIC_WINDOW_MS) {
      if (meta.msgCount <= WS_TRAFFIC_HARD_LIMIT) {
        meta.msgBurstStrikes = 0;
      }
      meta.msgWinStart = now;
      meta.msgCount = 0;
    }

    // Control messages (ping/leave_room/join_room) do not count as gameplay traffic bursts
    if (!WS_CONTROL_MESSAGE_TYPES.has(type)) {
      meta.msgCount += 1;
      if (meta.msgCount > WS_TRAFFIC_HARD_LIMIT) {
        if (meta.msgHardStrikeWindowStart !== meta.msgWinStart) {
          meta.msgHardStrikeWindowStart = meta.msgWinStart;
          meta.msgBurstStrikes += 1;
        }
        if (meta.msgBurstStrikes >= 2 || meta.msgCount > WS_TRAFFIC_HARD_LIMIT * 2) {
          try {
            ws.close(4008, 'Límite de tráfico WebSocket excedido.');
          } catch {
            // ignore
          }
          return;
        }
        return;
      }
      if (meta.msgCount > WS_TRAFFIC_SOFT_LIMIT && WS_STREAM_COALESCE_TYPES.has(type)) {
        // Soft-throttle high-frequency stream updates during temporary bursts instead of closing the socket
        return;
      }
    }

    if (type === 'ping') {
      if (now - meta.pingWinStart > 2000) {
        meta.pingWinStart = now;
        meta.pingCount = 0;
      }
      meta.pingCount += 1;
      if (meta.pingCount > 12) return;
      this.safeSendWs(ws, JSON.stringify({ type: 'pong', ts: clampInt(msg.ts, 0, Number.MAX_SAFE_INTEGER, now) }));
      return;
    }

    if (type === 'leave_room') {
      this.detachSocketFromRoom(ws);
      return;
    }

    if (type === 'join_room') {
      if (!this.wsActionLimiter.allowAction(`join:${meta.ip}`, { limit: 12, windowMs: 20_000 }, now)) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Demasiados cambios de sala. Espera unos segundos.' }));
        return;
      }
      this.detachSocketFromRoom(ws);
      this.pruneInactiveRooms(now);
      const rawRoomId = cleanText(msg.roomId, 32, 'mar-este-1').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
      const roomId = rawRoomId || 'mar-este-1';
      const password = cleanText(msg.password, 48, '');
      let room = this.rooms.get(roomId);

      if (!room) {
        if (!this.wsActionLimiter.allowAction(`create_room:${meta.ip}`, { limit: 5, windowMs: 60_000 }, now)) {
          this.safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Límite temporal de creación de salas alcanzado.' }));
          try {
            ws.close(4008, 'Límite de creación de salas.');
          } catch {
            // ignore
          }
          return;
        }
        if (this.rooms.size >= MAX_CUSTOM_ROOMS + DEFAULT_ROOMS.length) {
          try {
            ws.close(4001, 'Límite temporal de salas alcanzado.');
          } catch {
            // ignore
          }
          return;
        }
        const createName = cleanText(msg.createName, 32, `Sala ${roomId}`);
        const hashedPass = password ? await hashSecretPbkdf2(password, 48) : null;
        room = {
          id: roomId,
          name: createName,
          roomSeed: deriveRoomSeed(roomId, true),
          isPrivate: Boolean(msg.isPrivate || password),
          password: '',
          ...(hashedPass ? { passwordSalt: hashedPass.salt, passwordHash: hashedPass.hash } : {}),
          isDefault: false,
          createdAt: now,
          lastActiveAt: now,
          entitySeq: 0,
          eventSeq: 0,
          ...createInitialRoomClockFields(now),
          clients: new Map(),
          messages: [],
          sharedEvents: [],
          newspaper: createEmptyRoomNewspaper(),
          clans: new Map(),
          claimedIslands: new Map(),
          reputations: new Map(),
          roomDrops: new Map(),
          claimedDropIds: new Map(),
          worldEntityDeltas: new Map(),
          roomEnemies: new Map(),
          defeatedEnemyIds: new Map(),
          roomAnimals: new Map(),
          defeatedAnimalIds: new Map(),
          roomBots: new Map(),
          agentCompany: createInitialRoomAgentCompany(roomId, now),
          agentSharedCache: new Map(),
        };
        this.rooms.set(roomId, room);
      } else if (room.passwordHash) {
        const authFailKey = `room_auth_fail:${meta.ip}:${roomId}`;
        if (this.wsActionLimiter.isBurstLimited(authFailKey, 5, now)) {
          this.safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Demasiados intentos de clave incorrecta. Espera un minuto.' }));
          try {
            ws.close(4003, 'Clave bloqueada temporalmente.');
          } catch {
            // ignore
          }
          return;
        }
        if (!(await verifyHashedSecret(password, room.passwordSalt, room.passwordHash, 128))) {
          this.wsActionLimiter.allowBurst(authFailKey, 5, 60_000, now);
          this.safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Clave incorrecta para esta sala privada.' }));
          try {
            ws.close(4003, 'Clave de sala incorrecta.');
          } catch {
            // ignore
          }
          return;
        }
      }

      if (room.clients.size >= MAX_PLAYERS_PER_ROOM) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'La sala está llena (máx. 6 jugadores).' }));
        try {
          ws.close(4004, 'Sala llena (máx. 6).');
        } catch {
          // ignore
        }
        return;
      }

      const pRaw = isPlainObject(msg.player) ? msg.player : {};
      const sanitized = sanitizeRoomPlayer(pRaw, meta.playerId);

      // Prevent duplicate player ID in the same room
      for (const [otherSock, otherPlayer] of Array.from(room.clients.entries())) {
        if (otherPlayer.id === sanitized.id && otherSock !== ws) {
          this.detachSocketFromRoom(otherSock);
          try {
            otherSock.close(4001, 'Sesión reemplazada en esta sala.');
          } catch {
            // ignore
          }
        }
      }

      const prevLeaderId = this.getRoomBotLeaderId(room);
      if (room.clients.size === 0) {
        room.lastWorldTickAt = now;
        if (!room.nextWeatherAt || room.nextWeatherAt < now) {
          room.nextWeatherAt = now + ROOM_WEATHER_INTERVAL_MS;
        }
      }

      meta.roomId = room.id;
      meta.playerId = sanitized.id;
      meta.voiceMicOn = false;
      room.clients.set(ws, sanitized);
      room.lastActiveAt = now;

      let liftedClaim = false;
      for (const [islId, claim] of room.claimedIslands.entries()) {
        if (claim.ownerId === sanitized.id && !claim.online) {
          room.claimedIslands.set(islId, {
            ...claim,
            ownerName: sanitized.name,
            clanId: sanitized.clanId || claim.clanId,
            clanTag: sanitized.clanTag || claim.clanTag,
            online: true,
            updatedAt: now,
          });
          liftedClaim = true;
        }
      }

      if (sanitized.clanId && room.clans.has(sanitized.clanId)) {
        const clan = room.clans.get(sanitized.clanId)!;
        const existingMemberIdx = clan.memberIds.indexOf(sanitized.id);
        if (existingMemberIdx >= 0) {
          clan.memberNames[existingMemberIdx] = sanitized.name;
        } else if (clan.memberIds.length < MAX_PLAYERS_PER_ROOM) {
          clan.memberIds.push(sanitized.id);
          clan.memberNames.push(sanitized.name);
        } else {
          sanitized.clanId = '';
          sanitized.clanTag = '';
        }
        if (sanitized.clanId) sanitized.clanTag = clan.tag;
      } else if (sanitized.clanId && !room.clans.has(sanitized.clanId)) {
        sanitized.clanId = '';
        sanitized.clanTag = '';
      }

      this.writeAttachment(ws, meta, sanitized);
      this.upsertRoomReputation(room, sanitized, { now });

      room.sharedEvents = room.sharedEvents.filter((ev) => ev.expiresAt > now);
      pruneRoomDropsAndClaims(room, now);
      pruneRoomEnemies(room, now);
      pruneRoomAnimals(room, now);
      pruneRoomAgentCache(room, now);
      recomputeRoomAgentCompany(room, now);
      this.advanceRoomWorldClock(room, now);
      const botLeaderId = this.getRoomBotLeaderId(room);
      const voicePeers = Array.from(room.clients.entries())
        .filter(([, pl]) => pl.id !== sanitized.id)
        .map(([sock, pl]) => ({
          playerId: pl.id,
          micOn: Boolean(this.socketMetaMap.get(sock)?.voiceMicOn),
        }));

      this.safeSendWs(
        ws,
        JSON.stringify({
          type: 'room_snapshot',
          selfId: sanitized.id,
          roomId: room.id,
          roomName: room.name,
          roomSeed: room.roomSeed,
          botLeaderId,
          worldClock: this.buildRoomWorldClockPayload(room, now),
          players: Array.from(room.clients.values()),
          voicePeers,
          messages: room.messages.slice(-40),
          sharedEvents: room.sharedEvents,
          newspaper: room.newspaper,
          clans: Array.from(room.clans.values()),
          claimedIslands: Array.from(room.claimedIslands.values()),
          reputations: Array.from(room.reputations.values())
            .sort((a, b) => b.bounty - a.bounty || b.updatedAt - a.updatedAt)
            .slice(0, 30),
          entitySeq: room.entitySeq,
          roomDrops: Array.from(room.roomDrops.values()),
          claimedDropIds: Array.from(room.claimedDropIds.keys()),
          worldEntityDeltas: Array.from(room.worldEntityDeltas.values()),
          roomEnemies: Array.from(room.roomEnemies.values()),
          roomAnimals: Array.from(room.roomAnimals.values()),
          roomBots: Array.from(room.roomBots.values()),
          agentCompany: room.agentCompany,
          agentSharedCache: Array.from(room.agentSharedCache.values()).slice(-120),
        })
      );

      this.broadcastToRoom(room, { type: 'player_joined', player: sanitized }, ws);
      if (room.clients.size > 1) {
        this.broadcastToRoom(room, { type: 'room_agent_network', agentCompany: room.agentCompany }, ws);
      }
      if (botLeaderId && botLeaderId !== prevLeaderId && room.clients.size > 1) {
        this.broadcastToRoom(
          room,
          { type: 'room_bot_leader', leaderId: botLeaderId, bots: Array.from(room.roomBots.values()) },
          ws
        );
      }
      if (liftedClaim) {
        this.broadcastToRoom(room, {
          type: 'claimed_islands',
          claimedIslands: Array.from(room.claimedIslands.values()),
        });
      }
      const sysMsg: ServerRoomChatMsg = {
        id: `sys_${now}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: 'system',
        senderName: 'Sistema',
        text: liftedClaim
          ? `${sanitized.name} volvió a la sala. ☀️ Su isla descendió y el Escudo de Niebla se disipó.`
          : `${sanitized.name} se unió a la sala.`,
        createdAt: now,
        seq: ++room.eventSeq,
        system: true,
      };
      room.messages = [...room.messages, sysMsg].slice(-40);
      this.broadcastToRoom(room, { type: 'chat', message: sysMsg });
      this.saveRoomToSql(room, now);
      await this.ensureClockAlarmScheduled();
      return;
    }

    if (!meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room) return;
    const currentPlayer = room.clients.get(ws);
    if (!currentPlayer) return;

    if (type === 'player_state') {
      if (now - meta.stateWinStart > 2000) {
        meta.stateWinStart = now;
        meta.stateCount = 0;
      }
      meta.stateCount += 1;
      if (meta.stateCount > 160) return;
      const pRaw = isPlainObject(msg.player) ? msg.player : {};
      const nextP = sanitizeRoomPlayer(pRaw, currentPlayer.id, currentPlayer);
      nextP.id = meta.playerId;
      let authClan: ServerRoomClan | undefined;
      for (const c of room.clans.values()) {
        if (c.memberIds.includes(currentPlayer.id)) {
          authClan = c;
          break;
        }
      }
      if (authClan) {
        nextP.clanId = authClan.id;
        nextP.clanTag = authClan.tag;
      } else if (nextP.clanId.startsWith('rclan_') && !room.clans.has(nextP.clanId)) {
        nextP.clanId = '';
        nextP.clanTag = '';
      }
      room.clients.set(ws, nextP);
      room.lastActiveAt = now;
      if (
        nextP.instanceId !== currentPlayer.instanceId ||
        nextP.clanId !== currentPlayer.clanId ||
        now - meta.lastAttachmentSyncAt >= 1500
      ) {
        meta.lastAttachmentSyncAt = now;
        this.writeAttachment(ws, meta, nextP);
      }
      if (this.upsertRoomReputation(room, nextP, { now })) {
        this.saveRoomToSql(room, now);
      }
      this.broadcastToRoom(room, { type: 'player_state', player: nextP }, ws);
      return;
    }

    if (type === 'combat_fx') {
      if (now - meta.stateWinStart > 2000) {
        meta.stateWinStart = now;
        meta.stateCount = 0;
      }
      meta.stateCount += 1;
      if (meta.stateCount > 160) return;
      const kind = msg.kind === 'shot' || msg.kind === 'haki' ? msg.kind : 'slash';
      const angle = clampFinite(msg.angle, -Math.PI * 2, Math.PI * 2, 0);
      const x = clampFinite(msg.x, -250_000, 250_000, currentPlayer.x);
      const y = clampFinite(msg.y, -250_000, 250_000, currentPlayer.y);
      this.broadcastToRoom(
        room,
        { type: 'combat_fx', playerId: currentPlayer.id, playerName: currentPlayer.name, kind, angle, x, y },
        ws
      );
      return;
    }

    if (type === 'voice_state') {
      if (!this.wsActionLimiter.allowAction(`voice_state:${meta.playerId}`, { limit: 60, windowMs: 2000 }, now)) {
        return;
      }
      const micOn = Boolean(msg.micOn);
      const speaking = micOn && Boolean(msg.speaking);
      meta.voiceMicOn = micOn;
      this.writeAttachment(ws, meta, currentPlayer);
      this.broadcastToRoom(room, { type: 'voice_state', playerId: currentPlayer.id, micOn, speaking }, ws);
      return;
    }

    if (type === 'voice_signal') {
      if (!this.wsActionLimiter.allowAction(`voice_sig:${meta.playerId}`, { limit: 180, windowMs: 2000 }, now)) {
        return;
      }
      const targetId = cleanText(msg.targetId, 36, '');
      if (!targetId || targetId === currentPlayer.id) return;
      const signalType =
        msg.signalType === 'offer' || msg.signalType === 'answer' || msg.signalType === 'ice'
          ? msg.signalType
          : null;
      if (!signalType) return;
      const sanitizedPayload = sanitizeVoiceSignalPayload(signalType, msg.payload);
      if (!sanitizedPayload) return;
      for (const [sock, pl] of room.clients.entries()) {
        if (pl.id === targetId && sock !== ws) {
          this.safeSendWs(
            sock,
            JSON.stringify({
              type: 'voice_signal',
              fromId: currentPlayer.id,
              signalType,
              payload: sanitizedPayload,
            })
          );
          break;
        }
      }
      return;
    }

    if (type === 'voice_audio') {
      if (
        !this.wsActionLimiter.allowAction(
          `voice_audio:${meta.playerId}`,
          { limit: 40, windowMs: 1000, cooldownMs: 20 },
          now
        )
      ) {
        return;
      }
      const roomPlayerIds = new Set<string>();
      for (const pl of room.clients.values()) {
        if (pl.id !== currentPlayer.id) roomPlayerIds.add(pl.id);
      }
      const cleanAudio = sanitizeVoiceAudioPayload(msg, currentPlayer.id, roomPlayerIds);
      if (!cleanAudio) return;
      const targetSet = new Set(cleanAudio.targetIds);
      const serialized = JSON.stringify({
        type: 'voice_audio',
        fromId: currentPlayer.id,
        data: cleanAudio.data,
        sampleRate: cleanAudio.sampleRate,
        seq: cleanAudio.seq,
        rms: cleanAudio.rms,
      });
      for (const [sock, pl] of room.clients.entries()) {
        if (sock !== ws && targetSet.has(pl.id)) {
          this.safeSendWs(sock, serialized);
        }
      }
      return;
    }

    if (type === 'pvp_hit') {
      const targetId = cleanText(msg.targetId, 32, '');
      if (!targetId || targetId === currentPlayer.id) return;
      const lastHitAt = meta.lastPvpByTarget.get(targetId) || 0;
      if (now - lastHitAt < 85) return;
      if (meta.lastPvpByTarget.size > 16) {
        for (const [tid, ts] of meta.lastPvpByTarget.entries()) {
          if (now - ts > 15_000) meta.lastPvpByTarget.delete(tid);
        }
      }

      let targetSock: CfWebSocket | null = null;
      let targetPlayer: ServerRoomPlayer | null = null;
      for (const [sock, pl] of room.clients.entries()) {
        if (pl.id === targetId) {
          targetSock = sock;
          targetPlayer = pl;
          break;
        }
      }
      if (!targetSock || !targetPlayer) return;
      if ((currentPlayer.instanceId || '') !== (targetPlayer.instanceId || '')) return;

      const sameClan =
        (Boolean(currentPlayer.clanId) && currentPlayer.clanId === targetPlayer.clanId) ||
        (Boolean(currentPlayer.clanTag) && Boolean(targetPlayer.clanTag) && currentPlayer.clanTag === targetPlayer.clanTag);
      if (sameClan) return;

      if (targetPlayer.barrierActive) {
        this.safeSendWs(
          ws,
          JSON.stringify({
            type: 'pvp_blocked',
            targetId: targetPlayer.id,
            targetName: targetPlayer.name,
            x: targetPlayer.x,
            y: targetPlayer.y,
            reason: 'barrier',
          })
        );
        return;
      }

      meta.lastPvpByTarget.set(targetId, now);
      const dmg = clampInt(msg.dmg, 1, 220, 10);
      const kind = msg.kind === 'projectile' || msg.kind === 'aoe' || msg.kind === 'haki' ? msg.kind : 'melee';
      const angle = clampFinite(msg.angle, -Math.PI * 2, Math.PI * 2, 0);
      const knockback = clampFinite(msg.knockback, 0, 48, 16);

      this.safeSendWs(
        targetSock,
        JSON.stringify({
          type: 'pvp_hit',
          attackerId: currentPlayer.id,
          attackerName: currentPlayer.name,
          attackerClanTag: currentPlayer.clanTag,
          dmg,
          kind,
          angle,
          knockback,
        })
      );
      this.broadcastToRoom(room, {
        type: 'pvp_fx',
        attackerId: currentPlayer.id,
        targetId: targetPlayer.id,
        dmg,
        x: targetPlayer.x,
        y: targetPlayer.y,
        kind,
      });
      room.lastActiveAt = now;
      return;
    }

    if (type === 'pvp_defeated') {
      if (now - meta.lastPvpDefeatedAt < 1500) return;
      const killerId = cleanText(msg.killerId, 32, '');
      if (!killerId || killerId === currentPlayer.id) return;
      const killerPlayer = this.findOnlinePlayerById(room, killerId);
      if (!killerPlayer) return;
      meta.lastPvpDefeatedAt = now;
      const killerName = killerPlayer.name;
      this.appendRoomNewsArticle(room, {
        id: `pvp_ko_${now}_${Math.random().toString(36).slice(2, 6)}`,
        category: 'DUELO PVP',
        headline: `⚔️ ¡${killerName} tumbó a ${currentPlayer.name} en duelo PvP!`,
        body: `${killerName} superó a ${currentPlayer.name} en combate directo dentro de ${room.name}. Las aguas de la sala hierven por la supremacía.`,
        day: clampInt(msg.day, 1, 99999, room.newspaper.lastDayPublished || 1),
        authorName: killerName,
        createdAt: now,
        seq: ++room.eventSeq,
      });
      this.upsertRoomReputation(room, killerPlayer, { addPvpWin: true, now });
      this.broadcastToRoom(room, {
        type: 'pvp_defeated',
        victimId: currentPlayer.id,
        victimName: currentPlayer.name,
        killerId: killerPlayer.id,
        killerName,
      });
      this.broadcastToRoom(room, { type: 'room_news', newspaper: room.newspaper });
      room.lastActiveAt = now;
      this.saveRoomToSql(room, now);
      return;
    }

    if (type === 'publish_room_news') {
      if (!this.wsActionLimiter.allowAction(`news:${meta.playerId}`, { limit: 8, windowMs: 10_000 }, now)) {
        return;
      }
      let changed = false;
      if (msg.article) {
        const sanitized = sanitizeNewsArticle(msg.article, currentPlayer.name, ++room.eventSeq);
        if (sanitized) {
          this.appendRoomNewsArticle(room, sanitized);
          changed = true;
        }
      }
      if (Array.isArray(msg.articles)) {
        const validList = msg.articles
          .slice(0, 6)
          .map((a) => sanitizeNewsArticle(a, currentPlayer.name, ++room.eventSeq))
          .filter((a): a is ServerRoomNewsArticle => Boolean(a));
        if (validList.length > 0) {
          for (let i = validList.length - 1; i >= 0; i--) {
            this.appendRoomNewsArticle(room, validList[i]);
          }
          changed = true;
        }
      }
      if (typeof msg.aiSummary === 'string' && msg.aiSummary.trim()) {
        room.newspaper.aiSummary = cleanText(msg.aiSummary, 240, room.newspaper.aiSummary || '');
        changed = true;
      }
      if (typeof msg.edition === 'number' && Number.isFinite(msg.edition)) {
        room.newspaper.edition = Math.max(room.newspaper.edition, clampInt(msg.edition, 1, 99999, room.newspaper.edition));
        changed = true;
      }
      if (changed) {
        room.lastActiveAt = now;
        this.broadcastToRoom(room, { type: 'room_news', newspaper: room.newspaper });
        this.saveRoomToSql(room, now);
      }
      return;
    }

    if (type === 'create_room_clan') {
      if (!this.wsActionLimiter.allowAction(`clan:${meta.playerId}`, { limit: 6, windowMs: 10_000 }, now)) return;
      if (room.clans.size >= MAX_CLANS_PER_ROOM && (!currentPlayer.clanId || !room.clans.has(currentPlayer.clanId))) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Límite de clanes en esta sala alcanzado.' }));
        return;
      }
      const clanName = cleanText(msg.name, 26, '');
      const clanTag = cleanText(msg.tag, 5, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!clanName || !clanTag) return;

      if (currentPlayer.clanId && room.clans.has(currentPlayer.clanId)) {
        const prevClan = room.clans.get(currentPlayer.clanId)!;
        const prevIdx = prevClan.memberIds.indexOf(currentPlayer.id);
        if (prevIdx >= 0) {
          prevClan.memberIds.splice(prevIdx, 1);
          prevClan.memberNames.splice(prevIdx, 1);
        }
        if (prevClan.memberIds.length === 0) room.clans.delete(prevClan.id);
        else if (prevClan.ownerId === currentPlayer.id) {
          prevClan.ownerId = prevClan.memberIds[0];
          prevClan.ownerName = prevClan.memberNames[0] || prevClan.ownerName;
        }
      }

      const clanId = `rclan_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const newClan: ServerRoomClan = {
        id: clanId,
        name: clanName,
        tag: clanTag,
        ownerId: currentPlayer.id,
        ownerName: currentPlayer.name,
        level: clampInt(msg.level, 1, 20, 1),
        memberIds: [currentPlayer.id],
        memberNames: [currentPlayer.name],
        botMemberIds: [],
        botMemberNames: [],
        perks: Array.isArray(msg.perks) ? msg.perks.slice(0, 8).map((p) => cleanText(p, 24, '')).filter(Boolean) : [],
        createdAt: now,
      };
      room.clans.set(clanId, newClan);
      currentPlayer.clanId = clanId;
      currentPlayer.clanTag = clanTag;
      room.clients.set(ws, currentPlayer);
      this.writeAttachment(ws, meta, currentPlayer);

      this.appendRoomNewsArticle(room, {
        id: `rclan_news_${clanId}`,
        category: 'CLANES',
        headline: `🏴‍☠️ ¡Nace el clan [${clanTag}] ${clanName}!`,
        body: `${currentPlayer.name} izó la bandera de [${clanTag}] ${clanName} en ${room.name}. Capitanes aliados ya pueden unirse a sus filas.`,
        day: clampInt(msg.day, 1, 99999, room.newspaper.lastDayPublished || 1),
        authorName: currentPlayer.name,
        createdAt: now,
        seq: ++room.eventSeq,
      });
      this.upsertRoomReputation(room, currentPlayer, { now });
      this.broadcastToRoom(room, { type: 'room_clans', clans: Array.from(room.clans.values()) });
      this.broadcastToRoom(room, { type: 'player_state', player: currentPlayer });
      this.broadcastToRoom(room, { type: 'room_news', newspaper: room.newspaper });
      room.lastActiveAt = now;
      this.saveRoomToSql(room, now);
      return;
    }

    if (type === 'join_room_clan') {
      if (!this.wsActionLimiter.allowAction(`clan:${meta.playerId}`, { limit: 6, windowMs: 10_000 }, now)) return;
      const targetClanId = cleanText(msg.clanId, 36, '');
      const clan = room.clans.get(targetClanId);
      if (!clan) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Ese clan ya no existe en la sala.' }));
        return;
      }
      if (!clan.memberIds.includes(currentPlayer.id) && clan.memberIds.length >= MAX_PLAYERS_PER_ROOM) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Ese clan alcanzó el máximo de capitanes en la sala.' }));
        return;
      }
      if (currentPlayer.clanId && currentPlayer.clanId !== targetClanId && room.clans.has(currentPlayer.clanId)) {
        const prev = room.clans.get(currentPlayer.clanId)!;
        const prevIdx = prev.memberIds.indexOf(currentPlayer.id);
        if (prevIdx >= 0) {
          prev.memberIds.splice(prevIdx, 1);
          prev.memberNames.splice(prevIdx, 1);
        }
        if (prev.memberIds.length === 0) room.clans.delete(prev.id);
        else if (prev.ownerId === currentPlayer.id) {
          prev.ownerId = prev.memberIds[0];
          prev.ownerName = prev.memberNames[0] || prev.ownerName;
        }
      }
      const existingIdx = clan.memberIds.indexOf(currentPlayer.id);
      if (existingIdx >= 0) clan.memberNames[existingIdx] = currentPlayer.name;
      else {
        clan.memberIds.push(currentPlayer.id);
        clan.memberNames.push(currentPlayer.name);
      }
      currentPlayer.clanId = clan.id;
      currentPlayer.clanTag = clan.tag;
      room.clients.set(ws, currentPlayer);
      this.writeAttachment(ws, meta, currentPlayer);
      this.upsertRoomReputation(room, currentPlayer, { now });
      this.broadcastToRoom(room, { type: 'room_clans', clans: Array.from(room.clans.values()) });
      this.broadcastToRoom(room, { type: 'player_state', player: currentPlayer });
      room.lastActiveAt = now;
      this.saveRoomToSql(room, now);
      return;
    }

    if (type === 'leave_room_clan') {
      if (!this.wsActionLimiter.allowAction(`clan:${meta.playerId}`, { limit: 6, windowMs: 10_000 }, now)) return;
      if (currentPlayer.clanId && room.clans.has(currentPlayer.clanId)) {
        const prev = room.clans.get(currentPlayer.clanId)!;
        const prevIdx = prev.memberIds.indexOf(currentPlayer.id);
        if (prevIdx >= 0) {
          prev.memberIds.splice(prevIdx, 1);
          prev.memberNames.splice(prevIdx, 1);
        }
        if (prev.memberIds.length === 0) room.clans.delete(prev.id);
        else if (prev.ownerId === currentPlayer.id) {
          prev.ownerId = prev.memberIds[0];
          prev.ownerName = prev.memberNames[0] || prev.ownerName;
        }
      }
      currentPlayer.clanId = '';
      currentPlayer.clanTag = '';
      room.clients.set(ws, currentPlayer);
      this.writeAttachment(ws, meta, currentPlayer);
      this.upsertRoomReputation(room, currentPlayer, { now });
      this.broadcastToRoom(room, { type: 'room_clans', clans: Array.from(room.clans.values()) });
      this.broadcastToRoom(room, { type: 'player_state', player: currentPlayer });
      room.lastActiveAt = now;
      this.saveRoomToSql(room, now);
      return;
    }

    if (type === 'upgrade_room_clan') {
      if (!this.wsActionLimiter.allowAction(`clan:${meta.playerId}`, { limit: 6, windowMs: 10_000 }, now)) return;
      const clanId = cleanText(msg.clanId || currentPlayer.clanId, 36, '');
      const clan = room.clans.get(clanId);
      if (!clan || !clan.memberIds.includes(currentPlayer.id)) return;
      if (typeof msg.level === 'number' && Number.isFinite(msg.level)) {
        const targetLvl = clampInt(msg.level, 1, 20, clan.level);
        clan.level = Math.max(clan.level, Math.min(clan.level + 3, targetLvl));
      }
      if (Array.isArray(msg.perks)) {
        const mergedPerks = new Set([
          ...clan.perks,
          ...msg.perks.slice(0, 8).map((p) => cleanText(p, 24, '')).filter(Boolean),
        ]);
        clan.perks = Array.from(mergedPerks).slice(0, 12);
      }
      this.broadcastToRoom(room, { type: 'room_clans', clans: Array.from(room.clans.values()) });
      room.lastActiveAt = now;
      this.saveRoomToSql(room, now);
      return;
    }

    if (type === 'sync_room_clan_bots') {
      if (!this.wsActionLimiter.allowAction(`clan_bots:${meta.playerId}`, { limit: 6, windowMs: 10_000 }, now)) return;
      const clanId = cleanText(msg.clanId || currentPlayer.clanId, 36, '');
      const clan = room.clans.get(clanId);
      if (!clan || !clan.memberIds.includes(currentPlayer.id)) return;
      const rawBotIds = Array.isArray(msg.botMemberIds) ? msg.botMemberIds : [];
      const rawBotNames = Array.isArray(msg.botMemberNames) ? msg.botMemberNames : [];
      const sanitizedIds: string[] = [];
      const sanitizedNames: string[] = [];
      for (let i = 0; i < rawBotIds.length && sanitizedIds.length < 5; i++) {
        const bid = cleanText(rawBotIds[i], 28, '').replace(/[^A-Za-z0-9_-]/g, '');
        if (!bid.startsWith('BOT-') || bid === 'BOT-ROGER' || sanitizedIds.includes(bid)) continue;
        sanitizedIds.push(bid);
        sanitizedNames.push(cleanText(rawBotNames[i], 28, bid));
      }
      clan.botMemberIds = sanitizedIds;
      clan.botMemberNames = sanitizedNames;
      this.broadcastToRoom(room, { type: 'room_clans', clans: Array.from(room.clans.values()) });
      room.lastActiveAt = now;
      this.saveRoomToSql(room, now);
      return;
    }

    if (type === 'claim_room_island') {
      if (!this.wsActionLimiter.allowAction(`claim_island:${meta.playerId}`, { limit: 4, windowMs: 10_000, cooldownMs: 1500 }, now)) {
        return;
      }
      const islandId = cleanText(msg.islandId, 48, '');
      if (!islandId) return;
      for (const [existingId, claim] of room.claimedIslands.entries()) {
        if (claim.ownerId === currentPlayer.id && existingId !== islandId) {
          room.claimedIslands.delete(existingId);
        }
      }
      const existingClaim = room.claimedIslands.get(islandId);
      if (existingClaim && existingClaim.ownerId !== currentPlayer.id && !existingClaim.online) {
        this.safeSendWs(
          ws,
          JSON.stringify({ type: 'room_error', error: 'Esa isla está protegida por el Escudo de Niebla de otro capitán.' })
        );
        return;
      }
      room.claimedIslands.set(islandId, {
        islandId,
        islandName: cleanText(msg.islandName, 40, 'Isla Reclamada'),
        chunkKey: cleanText(msg.chunkKey, 24, ''),
        ownerId: currentPlayer.id,
        ownerName: currentPlayer.name,
        clanId: currentPlayer.clanId,
        clanTag: currentPlayer.clanTag,
        x: clampInt(msg.x, -250_000, 250_000, currentPlayer.x),
        y: clampInt(msg.y, -250_000, 250_000, currentPlayer.y),
        radius: clampInt(msg.radius, 220, 900, 500),
        online: true,
        updatedAt: now,
      });
      room.lastActiveAt = now;
      this.broadcastToRoom(room, { type: 'claimed_islands', claimedIslands: Array.from(room.claimedIslands.values()) });
      this.saveRoomToSql(room, now);
      return;
    }

    if (type === 'world_event') {
      if (!this.wsActionLimiter.allowAction(`world_event:${meta.playerId}`, { limit: 6, windowMs: 10_000, cooldownMs: 800 }, now)) {
        return;
      }
      const kind =
        msg.kind === 'boss' || msg.kind === 'war' || msg.kind === 'discovery' ? msg.kind : 'combat_ping';
      const ev: ServerRoomSharedEvent = {
        id: `ev_${now}_${Math.random().toString(36).slice(2, 6)}`,
        kind,
        label: cleanText(msg.label, 64, 'Evento en el mar'),
        x: clampInt(msg.x, -250_000, 250_000, currentPlayer.x),
        y: clampInt(msg.y, -250_000, 250_000, currentPlayer.y),
        authorName: currentPlayer.name,
        createdAt: now,
        expiresAt: now + 90_000,
        seq: ++room.eventSeq,
      };
      room.sharedEvents = [...room.sharedEvents.filter((xEv) => xEv.expiresAt > now), ev].slice(-12);
      room.lastActiveAt = now;
      this.broadcastToRoom(room, { type: 'world_event', event: ev });
      this.saveRoomToSql(room, now);
      return;
    }

    if (type === 'sync_room_drops' && Array.isArray(msg.drops)) {
      if (now - meta.dropWinStart > 2000) {
        meta.dropWinStart = now;
        meta.dropCount = 0;
      }
      meta.dropCount += 1;
      if (meta.dropCount > 60) return;

      pruneRoomDropsAndClaims(room, now);
      const added: ServerRoomDrop[] = [];
      const alreadyClaimedIds: string[] = [];
      for (const rawDrop of msg.drops.slice(0, MAX_DROPS_PER_ROOM)) {
        const cleanDrop = sanitizeRoomDrop(rawDrop, currentPlayer.id);
        if (!cleanDrop) continue;
        if (room.claimedDropIds.has(cleanDrop.syncId)) {
          alreadyClaimedIds.push(cleanDrop.syncId);
          continue;
        }
        if (room.roomDrops.has(cleanDrop.syncId)) continue;
        if (room.roomDrops.size >= MAX_DROPS_PER_ROOM) {
          const firstKey = room.roomDrops.keys().next().value;
          if (firstKey) room.roomDrops.delete(firstKey);
        }
        cleanDrop.seq = ++room.entitySeq;
        room.roomDrops.set(cleanDrop.syncId, cleanDrop);
        added.push(cleanDrop);
      }
      if (alreadyClaimedIds.length > 0) {
        this.safeSendWs(
          ws,
          JSON.stringify({
            type: 'room_drops_sync',
            authoritative: true,
            drops: Array.from(room.roomDrops.values()),
            claimedDropIds: Array.from(room.claimedDropIds.keys()),
          })
        );
      }
      if (added.length > 0) {
        room.lastActiveAt = now;
        this.broadcastToRoom(
          room,
          { type: 'room_drops_sync', drops: added, claimedDropIds: Array.from(room.claimedDropIds.keys()) },
          ws
        );
      }
      return;
    }

    if (type === 'spawn_room_drop' && msg.drop) {
      if (now - meta.dropWinStart > 2000) {
        meta.dropWinStart = now;
        meta.dropCount = 0;
      }
      meta.dropCount += 1;
      if (meta.dropCount > 80) return;

      pruneRoomDropsAndClaims(room, now);
      const cleanDrop = sanitizeRoomDrop(msg.drop, currentPlayer.id);
      if (!cleanDrop) return;
      if (room.claimedDropIds.has(cleanDrop.syncId)) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_drop_claim_rejected', syncId: cleanDrop.syncId, reason: 'already_claimed' }));
        return;
      }
      if (room.roomDrops.has(cleanDrop.syncId)) return;
      if (room.roomDrops.size >= MAX_DROPS_PER_ROOM) {
        const firstKey = room.roomDrops.keys().next().value;
        if (firstKey) room.roomDrops.delete(firstKey);
      }
      cleanDrop.seq = ++room.entitySeq;
      room.roomDrops.set(cleanDrop.syncId, cleanDrop);
      room.lastActiveAt = now;
      this.broadcastToRoom(room, { type: 'room_drop_spawned', drop: cleanDrop }, ws);
      return;
    }

    if (type === 'collect_room_drop') {
      const syncId = cleanText(msg.syncId, 64, '').replace(/[^A-Za-z0-9_-]/g, '');
      if (!syncId) return;
      pruneRoomDropsAndClaims(room, now);
      if (room.claimedDropIds.has(syncId)) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_drop_claim_rejected', syncId, reason: 'already_claimed' }));
        return;
      }
      const existingDrop = room.roomDrops.get(syncId);
      if (!existingDrop) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_drop_claim_rejected', syncId, reason: 'expired_or_missing' }));
        return;
      }
      room.claimedDropIds.set(syncId, now);
      room.roomDrops.delete(syncId);
      pruneRoomDropsAndClaims(room, now);
      room.lastActiveAt = now;
      const seq = ++room.entitySeq;
      this.broadcastToRoom(room, {
        type: 'room_drop_claimed',
        syncId,
        claimedById: currentPlayer.id,
        claimedByName: currentPlayer.name,
        kind: existingDrop.kind,
        resourceKey: existingDrop.resourceKey,
        amount: existingDrop.amount,
        seq,
      });
      return;
    }

    if (type === 'world_entity_delta' && msg.delta) {
      if (now - meta.deltaWinStart > 2000) {
        meta.deltaWinStart = now;
        meta.deltaCount = 0;
      }
      meta.deltaCount += 1;
      if (meta.deltaCount > 90) return;

      const rawDelta = isPlainObject(msg.delta) ? msg.delta : {};
      const reqDmg =
        typeof rawDelta.dmg === 'number' && Number.isFinite(rawDelta.dmg) && rawDelta.dmg > 0
          ? clampInt(rawDelta.dmg, 1, 50_000, 1)
          : 0;
      const cleanDelta = sanitizeWorldEntityDelta(rawDelta, currentPlayer.name, room.entitySeq + 1);
      if (!cleanDelta) return;

      const existing = room.worldEntityDeltas.get(cleanDelta.id);
      if (existing) {
        const isExplicitRegrowOrRepair =
          !cleanDelta.depleted && reqDmg === 0 && (cleanDelta.kind === 'structure' || cleanDelta.hp > 0);
        if (existing.depleted && !isExplicitRegrowOrRepair) {
          this.safeSendWs(ws, JSON.stringify({ type: 'world_entity_delta', delta: existing }));
          return;
        }
      }

      cleanDelta.seq = ++room.entitySeq;
      if (reqDmg > 0) {
        const baseHp = existing && !existing.depleted ? existing.hp : cleanDelta.maxHp;
        const nextHp = Math.max(0, baseHp - reqDmg);
        cleanDelta.hp = nextHp;
        cleanDelta.depleted = nextHp <= 0;
        if (cleanDelta.depleted) cleanDelta.winnerId = currentPlayer.id;
      } else if (cleanDelta.depleted) {
        cleanDelta.winnerId = existing?.winnerId || currentPlayer.id;
      } else if (cleanDelta.kind === 'structure' && existing) {
        cleanDelta.clanId = cleanDelta.clanId || existing.clanId;
        cleanDelta.customName = cleanDelta.customName || existing.customName;
      }

      if (!room.worldEntityDeltas.has(cleanDelta.id) && room.worldEntityDeltas.size >= MAX_ENTITY_DELTAS_PER_ROOM) {
        const firstKey = room.worldEntityDeltas.keys().next().value;
        if (firstKey) room.worldEntityDeltas.delete(firstKey);
      }
      room.worldEntityDeltas.set(cleanDelta.id, cleanDelta);
      room.lastActiveAt = now;
      this.broadcastToRoom(room, { type: 'world_entity_delta', delta: cleanDelta });
      return;
    }

    if (type === 'sync_room_enemies' && Array.isArray(msg.enemies)) {
      if (now - meta.enemyWinStart > 2000) {
        meta.enemyWinStart = now;
        meta.enemyCount = 0;
      }
      meta.enemyCount += 1;
      if (meta.enemyCount > 120) return;

      pruneRoomEnemies(room, now);
      const newlyAdded: ServerRoomEnemy[] = [];
      const existingFeedback: ServerRoomEnemy[] = [];
      for (const rawEnemy of msg.enemies.slice(0, 24)) {
        const cleanEn = sanitizeRoomEnemy(rawEnemy, currentPlayer.id);
        if (!cleanEn) continue;
        if (room.defeatedEnemyIds.has(cleanEn.syncId)) {
          const deadRec = room.roomEnemies.get(cleanEn.syncId);
          existingFeedback.push(deadRec || { ...cleanEn, hp: 0, alive: false });
          continue;
        }
        const existing = room.roomEnemies.get(cleanEn.syncId);
        if (existing) {
          if (existing.alive && !this.findOnlinePlayerById(room, existing.ownerId)) {
            existing.ownerId = currentPlayer.id;
            existing.updatedAt = now;
            newlyAdded.push(existing);
          }
          existingFeedback.push(existing);
          continue;
        }
        if (!cleanEn.alive) continue;
        if (room.roomEnemies.size >= MAX_ENEMIES_PER_ROOM) {
          const oldestKey = room.roomEnemies.keys().next().value;
          if (oldestKey) room.roomEnemies.delete(oldestKey);
        }
        room.roomEnemies.set(cleanEn.syncId, cleanEn);
        newlyAdded.push(cleanEn);
      }
      if (existingFeedback.length > 0) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_enemies_sync', enemies: existingFeedback }));
      }
      if (newlyAdded.length > 0) {
        room.lastActiveAt = now;
        this.broadcastToRoom(room, { type: 'room_enemies_sync', enemies: newlyAdded }, ws);
      }
      return;
    }

    if (type === 'room_enemy_hit') {
      if (now - meta.enemyWinStart > 2000) {
        meta.enemyWinStart = now;
        meta.enemyCount = 0;
      }
      meta.enemyCount += 1;
      if (meta.enemyCount > 120) return;

      const syncId = cleanText(msg.syncId, 64, '').replace(/[^A-Za-z0-9_.:-]/g, '');
      if (!syncId) return;
      const dmg = clampInt(msg.dmg, 1, 50_000, 10);
      let en = room.roomEnemies.get(syncId);
      if (!en && isPlainObject(msg.seed) && !room.defeatedEnemyIds.has(syncId)) {
        const seeded = sanitizeRoomEnemy(msg.seed, currentPlayer.id);
        if (seeded && seeded.alive) {
          room.roomEnemies.set(syncId, seeded);
          en = seeded;
          this.broadcastToRoom(room, { type: 'room_enemies_sync', enemies: [seeded] }, ws);
        }
      }
      if (!en || !en.alive) {
        this.safeSendWs(
          ws,
          JSON.stringify({
            type: 'room_enemy_delta',
            syncId,
            hp: 0,
            maxHp: en?.maxHp || 100,
            alive: false,
            respawnAt: en?.respawnAt,
            x: en?.x || 0,
            y: en?.y || 0,
          })
        );
        return;
      }
      if (typeof msg.x === 'number' && Number.isFinite(msg.x)) {
        en.x = Math.round(clampFinite(msg.x, -250_000, 250_000, en.x) * 10) / 10;
      }
      if (typeof msg.y === 'number' && Number.isFinite(msg.y)) {
        en.y = Math.round(clampFinite(msg.y, -250_000, 250_000, en.y) * 10) / 10;
      }
      en.hp = Math.max(0, en.hp - dmg);
      en.provoked = true;
      en.alerted = true;
      en.targetPlayerId = currentPlayer.id;
      en.updatedAt = now;
      room.lastActiveAt = now;

      if (en.hp <= 0) {
        en.hp = 0;
        en.alive = false;
        en.respawnAt = now + (en.homeX !== undefined ? 50_000 : 18_000);
        room.defeatedEnemyIds.set(syncId, now);
        this.broadcastToRoom(room, {
          type: 'room_enemy_delta',
          syncId,
          hp: 0,
          maxHp: en.maxHp,
          alive: false,
          respawnAt: en.respawnAt,
          provoked: true,
          alerted: true,
          targetPlayerId: currentPlayer.id,
          attackerId: currentPlayer.id,
          killerId: currentPlayer.id,
          killerName: currentPlayer.name,
          x: en.x,
          y: en.y,
        });
      } else {
        this.broadcastToRoom(
          room,
          {
            type: 'room_enemy_delta',
            syncId,
            hp: en.hp,
            maxHp: en.maxHp,
            alive: true,
            provoked: true,
            alerted: true,
            targetPlayerId: currentPlayer.id,
            attackerId: currentPlayer.id,
            x: en.x,
            y: en.y,
          },
          ws
        );
      }
      return;
    }

    if (type === 'room_enemies_pos' && Array.isArray(msg.enemies)) {
      if (now - meta.enemyPosWinStart > 2000) {
        meta.enemyPosWinStart = now;
        meta.enemyPosCount = 0;
      }
      meta.enemyPosCount += 1;
      if (meta.enemyPosCount > 90) return;

      const validUpdates: ServerRoomEnemyPosUpdate[] = [];
      for (const rawUpd of msg.enemies.slice(0, 24)) {
        const upd = sanitizeRoomEnemyPosUpdate(rawUpd);
        if (!upd) continue;
        const en = room.roomEnemies.get(upd.syncId);
        if (!en || !en.alive) continue;
        const curOwner = this.findOnlinePlayerById(room, en.ownerId);
        if (curOwner && curOwner.id !== currentPlayer.id) {
          const ownerD2 = (curOwner.x - en.x) ** 2 + (curOwner.y - en.y) ** 2;
          const senderD2 = (currentPlayer.x - en.x) ** 2 + (currentPlayer.y - en.y) ** 2;
          const staleOwner = now - en.updatedAt > 1200;
          if (!staleOwner && ownerD2 <= 1800 * 1800 && senderD2 + 120 * 120 >= ownerD2) continue;
        }
        en.x = upd.x;
        en.y = upd.y;
        en.vx = upd.vx;
        en.vy = upd.vy;
        if (typeof upd.provoked === 'boolean') en.provoked = upd.provoked;
        if (typeof upd.alerted === 'boolean') en.alerted = upd.alerted;
        if (upd.targetPlayerId) en.targetPlayerId = upd.targetPlayerId;
        en.ownerId = currentPlayer.id;
        en.updatedAt = now;
        validUpdates.push({
          ...upd,
          provoked: en.provoked,
          alerted: en.alerted,
          targetPlayerId: en.targetPlayerId,
          ownerId: currentPlayer.id,
        });
      }
      if (validUpdates.length > 0) {
        room.lastActiveAt = now;
        this.broadcastToRoom(room, { type: 'room_enemies_pos', enemies: validUpdates }, ws);
      }
      return;
    }

    if (type === 'sync_room_animals' && Array.isArray(msg.animals)) {
      if (now - meta.animalWinStart > 2000) {
        meta.animalWinStart = now;
        meta.animalCount = 0;
      }
      meta.animalCount += 1;
      if (meta.animalCount > 100) return;

      pruneRoomAnimals(room, now);
      const newlyAdded: ServerRoomAnimal[] = [];
      const existingFeedback: ServerRoomAnimal[] = [];
      for (const rawAn of msg.animals.slice(0, 28)) {
        const cleanAn = sanitizeRoomAnimal(rawAn, currentPlayer.id, room.entitySeq + 1);
        if (!cleanAn) continue;
        if (room.defeatedAnimalIds.has(cleanAn.syncId)) {
          const deadRec = room.roomAnimals.get(cleanAn.syncId);
          existingFeedback.push(deadRec || { ...cleanAn, hp: 0, alive: false });
          continue;
        }
        const existing = room.roomAnimals.get(cleanAn.syncId);
        if (existing) {
          if (existing.alive && !this.findOnlinePlayerById(room, existing.ownerId)) {
            existing.ownerId = currentPlayer.id;
            existing.updatedAt = now;
            newlyAdded.push(existing);
          }
          existingFeedback.push(existing);
          continue;
        }
        if (!cleanAn.alive) continue;
        if (room.roomAnimals.size >= MAX_ANIMALS_PER_ROOM) {
          const oldestKey = room.roomAnimals.keys().next().value;
          if (oldestKey) room.roomAnimals.delete(oldestKey);
        }
        cleanAn.seq = ++room.entitySeq;
        room.roomAnimals.set(cleanAn.syncId, cleanAn);
        newlyAdded.push(cleanAn);
      }
      if (existingFeedback.length > 0) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_animals_sync', animals: existingFeedback }));
      }
      if (newlyAdded.length > 0) {
        room.lastActiveAt = now;
        this.broadcastToRoom(room, { type: 'room_animals_sync', animals: newlyAdded }, ws);
      }
      return;
    }

    if (type === 'room_animal_hit') {
      if (now - meta.animalWinStart > 2000) {
        meta.animalWinStart = now;
        meta.animalCount = 0;
      }
      meta.animalCount += 1;
      if (meta.animalCount > 100) return;

      const syncId = cleanText(msg.syncId, 64, '').replace(/[^A-Za-z0-9_.:-]/g, '');
      if (!syncId) return;
      const dmg = clampInt(msg.dmg, 1, 2000, 8);
      let an = room.roomAnimals.get(syncId);
      if (!an && isPlainObject(msg.seed)) {
        const seeded = sanitizeRoomAnimal(msg.seed, currentPlayer.id, ++room.entitySeq);
        if (seeded && !room.defeatedAnimalIds.has(syncId)) {
          room.roomAnimals.set(syncId, seeded);
          an = seeded;
          this.broadcastToRoom(room, { type: 'room_animals_sync', animals: [seeded] }, ws);
        }
      }
      if (!an || !an.alive) {
        this.safeSendWs(
          ws,
          JSON.stringify({
            type: 'room_animal_delta',
            syncId,
            islandId: an?.islandId || cleanText(msg.islandId, 48, ''),
            hp: 0,
            maxHp: an?.maxHp || 30,
            alive: false,
            capturedBy: an?.capturedBy,
            winnerId: an?.capturedBy,
            respawnAt: an?.respawnAt,
            x: an?.x || 0,
            y: an?.y || 0,
            seq: an?.seq || ++room.entitySeq,
          })
        );
        return;
      }
      if (typeof msg.x === 'number' && Number.isFinite(msg.x)) {
        an.x = Math.round(clampFinite(msg.x, -250_000, 250_000, an.x) * 10) / 10;
      }
      if (typeof msg.y === 'number' && Number.isFinite(msg.y)) {
        an.y = Math.round(clampFinite(msg.y, -250_000, 250_000, an.y) * 10) / 10;
      }
      an.hp = Math.max(0, an.hp - dmg);
      an.seq = ++room.entitySeq;
      an.updatedAt = now;
      room.lastActiveAt = now;

      if (an.hp <= 0) {
        an.hp = 0;
        an.alive = false;
        an.respawnAt = now + 95_000;
        room.defeatedAnimalIds.set(syncId, now);
        this.broadcastToRoom(room, {
          type: 'room_animal_delta',
          syncId,
          islandId: an.islandId,
          hp: 0,
          maxHp: an.maxHp,
          alive: false,
          respawnAt: an.respawnAt,
          winnerId: currentPlayer.id,
          killerId: currentPlayer.id,
          killerName: currentPlayer.name,
          x: an.x,
          y: an.y,
          seq: an.seq,
        });
      } else {
        this.broadcastToRoom(
          room,
          {
            type: 'room_animal_delta',
            syncId,
            islandId: an.islandId,
            hp: an.hp,
            maxHp: an.maxHp,
            alive: true,
            x: an.x,
            y: an.y,
            seq: an.seq,
          },
          ws
        );
      }
      return;
    }

    if (type === 'room_animal_capture') {
      const syncId = cleanText(msg.syncId, 64, '').replace(/[^A-Za-z0-9_.:-]/g, '');
      if (!syncId) return;
      let an = room.roomAnimals.get(syncId);
      if (!an && isPlainObject(msg.seed)) {
        const seeded = sanitizeRoomAnimal(msg.seed, currentPlayer.id, ++room.entitySeq);
        if (seeded && !room.defeatedAnimalIds.has(syncId)) {
          room.roomAnimals.set(syncId, seeded);
          an = seeded;
        }
      }
      if (!an || !an.alive || an.capturedBy || room.defeatedAnimalIds.has(syncId)) {
        this.safeSendWs(
          ws,
          JSON.stringify({
            type: 'room_animal_delta',
            syncId,
            islandId: an?.islandId || cleanText(msg.islandId, 48, ''),
            hp: 0,
            maxHp: an?.maxHp || 30,
            alive: false,
            capturedBy: an?.capturedBy || 'claimed',
            winnerId: an?.capturedBy || 'claimed',
            respawnAt: an?.respawnAt,
            x: an?.x || 0,
            y: an?.y || 0,
            seq: an?.seq || ++room.entitySeq,
          })
        );
        return;
      }
      an.alive = false;
      an.hp = 0;
      an.capturedBy = currentPlayer.id;
      an.respawnAt = now + 95_000;
      an.seq = ++room.entitySeq;
      an.updatedAt = now;
      room.defeatedAnimalIds.set(syncId, now);
      room.lastActiveAt = now;
      this.broadcastToRoom(room, {
        type: 'room_animal_delta',
        syncId,
        islandId: an.islandId,
        hp: 0,
        maxHp: an.maxHp,
        alive: false,
        capturedBy: currentPlayer.id,
        winnerId: currentPlayer.id,
        killerName: currentPlayer.name,
        respawnAt: an.respawnAt,
        x: an.x,
        y: an.y,
        seq: an.seq,
      });
      return;
    }

    if (type === 'room_animals_pos' && Array.isArray(msg.animals)) {
      if (now - meta.animalPosWinStart > 2000) {
        meta.animalPosWinStart = now;
        meta.animalPosCount = 0;
      }
      meta.animalPosCount += 1;
      if (meta.animalPosCount > 90) return;

      const validUpdates: ServerRoomAnimalPosUpdate[] = [];
      for (const rawUpd of msg.animals.slice(0, 24)) {
        const upd = sanitizeRoomAnimalPosUpdate(rawUpd);
        if (!upd) continue;
        const an = room.roomAnimals.get(upd.syncId);
        if (!an || !an.alive) continue;
        const curOwner = this.findOnlinePlayerById(room, an.ownerId);
        if (curOwner && curOwner.id !== currentPlayer.id) {
          const ownerD2 = (curOwner.x - an.x) ** 2 + (curOwner.y - an.y) ** 2;
          const senderD2 = (currentPlayer.x - an.x) ** 2 + (currentPlayer.y - an.y) ** 2;
          const staleOwner = now - an.updatedAt > 1200;
          if (!staleOwner && ownerD2 <= 1650 * 1650 && senderD2 + 100 * 100 >= ownerD2) continue;
        }
        an.x = upd.x;
        an.y = upd.y;
        an.vx = upd.vx;
        an.vy = upd.vy;
        an.ownerId = currentPlayer.id;
        an.updatedAt = now;
        validUpdates.push({ ...upd, ownerId: currentPlayer.id });
      }
      if (validUpdates.length > 0) {
        room.lastActiveAt = now;
        this.broadcastToRoom(room, { type: 'room_animals_pos', animals: validUpdates }, ws);
      }
      return;
    }

    if (type === 'sync_room_bots' && Array.isArray(msg.bots)) {
      if (now - meta.botWinStart > 2000) {
        meta.botWinStart = now;
        meta.botCount = 0;
      }
      meta.botCount += 1;
      if (meta.botCount > 80) return;

      const leaderId = this.getRoomBotLeaderId(room) || currentPlayer.id;
      if (room.roomBots.size > 0 && currentPlayer.id !== leaderId) return;

      const nextList: ServerRoomBot[] = [];
      const seenIds = new Set<string>();
      for (const rawBot of msg.bots.slice(0, MAX_BOTS_PER_ROOM)) {
        const cleanBot = sanitizeRoomBot(rawBot, ++room.entitySeq);
        if (!cleanBot) continue;
        seenIds.add(cleanBot.id);
        room.roomBots.set(cleanBot.id, cleanBot);
        nextList.push(cleanBot);
      }
      if (msg.authoritative === true && seenIds.size > 0) {
        for (const existingId of Array.from(room.roomBots.keys())) {
          if (!seenIds.has(existingId)) room.roomBots.delete(existingId);
        }
      }
      while (room.roomBots.size > MAX_BOTS_PER_ROOM) {
        const oldest = room.roomBots.keys().next().value;
        if (!oldest) break;
        room.roomBots.delete(oldest);
      }
      if (nextList.length > 0) {
        room.lastActiveAt = now;
        this.broadcastToRoom(room, { type: 'room_bots_sync', bots: nextList, leaderId }, ws);
      }
      return;
    }

    if (type === 'room_bot_hit') {
      if (now - meta.botWinStart > 2000) {
        meta.botWinStart = now;
        meta.botCount = 0;
      }
      meta.botCount += 1;
      if (meta.botCount > 80) return;

      const botId = cleanText(msg.botId, 32, '').replace(/[^A-Za-z0-9_-]/g, '');
      if (!botId || !botId.startsWith('BOT-')) return;
      const dmg = clampInt(msg.dmg, 1, 50_000, 10);
      const bot = room.roomBots.get(botId);
      let nextHp = clampInt(msg.hp, 0, 25_000, 0);
      let maxHp = clampInt(msg.maxHp, 80, 25_000, 360);
      let sunk = Boolean(msg.sunk);
      if (bot) {
        bot.hp = Math.max(0, bot.hp - dmg);
        bot.garrisoned = false;
        bot.seq = ++room.entitySeq;
        bot.updatedAt = now;
        nextHp = bot.hp;
        maxHp = bot.maxHp;
        sunk = bot.hp <= 0;
      }
      const seq = bot?.seq || ++room.entitySeq;
      room.lastActiveAt = now;
      this.broadcastToRoom(
        room,
        {
          type: 'room_bot_hit',
          botId,
          dmg,
          hp: nextHp,
          maxHp,
          sunk,
          attackerId: currentPlayer.id,
          attackerName: currentPlayer.name,
          x:
            typeof msg.x === 'number' && Number.isFinite(msg.x)
              ? Math.round(clampFinite(msg.x, -250_000, 250_000, bot?.x ?? 0) * 10) / 10
              : bot?.x,
          y:
            typeof msg.y === 'number' && Number.isFinite(msg.y)
              ? Math.round(clampFinite(msg.y, -250_000, 250_000, bot?.y ?? 0) * 10) / 10
              : bot?.y,
          seq,
        },
        ws
      );
      return;
    }

    if (type === 'room_agent_cache_share' && Array.isArray(msg.entries)) {
      if (now - meta.agentCacheWinStart > 2000) {
        meta.agentCacheWinStart = now;
        meta.agentCacheCount = 0;
      }
      meta.agentCacheCount += 1;
      if (meta.agentCacheCount > 50) return;

      if (!room.agentSharedCache) room.agentSharedCache = new Map();
      if (!room.agentCompany) room.agentCompany = createInitialRoomAgentCompany(room.id, now);

      const accepted: ServerRoomAgentCacheEntry[] = [];
      for (const rawEntry of msg.entries.slice(0, 8)) {
        const cleanEntry = sanitizeAgentCacheEntry(rawEntry, currentPlayer.id, currentPlayer.name, now);
        if (!cleanEntry) continue;
        const prevEntry = room.agentSharedCache.get(cleanEntry.key);
        if (prevEntry && cleanEntry.seq < prevEntry.seq) continue;
        if (prevEntry && prevEntry.priority === 'high' && cleanEntry.priority !== 'high') {
          cleanEntry.priority = 'high';
        }
        room.agentSharedCache.set(cleanEntry.key, cleanEntry);
        accepted.push(cleanEntry);

        const sub = room.agentCompany.subAgents.find((s) => s.domain === cleanEntry.domain);
        if (sub) {
          if (cleanEntry.sectorKey && cleanEntry.priority === 'high') {
            sub.activeFocus = `Sector ${cleanEntry.sectorKey} (${cleanEntry.priority})`;
          }
          const primarySpec = sub.specialists[0];
          if (primarySpec) {
            primarySpec.tasksHandled += 1;
            primarySpec.updatedAt = now;
          }
        }
      }

      if (accepted.length > 0) {
        pruneRoomAgentCache(room, now);
        room.agentCompany.seq += 1;
        room.agentCompany.updatedAt = now;
        room.lastActiveAt = now;
        this.broadcastToRoom(
          room,
          {
            type: 'room_agent_cache_share',
            entries: accepted,
            senderId: currentPlayer.id,
            agentCompany: room.agentCompany,
            seq: ++room.entitySeq,
          },
          ws
        );
      }
      return;
    }

    if (type === 'chat') {
      if (!this.wsActionLimiter.allowAction(`chat:${meta.playerId}`, { limit: 6, windowMs: 10_000, cooldownMs: 900 }, now)) {
        this.safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Espera un momento entre mensajes.' }));
        return;
      }
      const text = cleanText(msg.text, 200, '');
      if (!text) return;
      meta.lastChatAt = now;
      const chatMsg: ServerRoomChatMsg = {
        id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: currentPlayer.id,
        senderName: currentPlayer.name,
        text,
        createdAt: now,
        seq: ++room.eventSeq,
      };
      room.messages = [...room.messages, chatMsg].slice(-40);
      room.lastActiveAt = now;
      this.broadcastToRoom(room, { type: 'chat', message: chatMsg });
      this.saveRoomToSql(room, now);
    }
  }

  async webSocketClose(ws: CfWebSocket): Promise<void> {
    this.ensureHydrated();
    this.detachSocketFromRoom(ws);
    const meta = this.socketMetaMap.get(ws);
    if (meta) meta.cleanedUp = true;
  }

  async webSocketError(ws: CfWebSocket): Promise<void> {
    this.ensureHydrated();
    this.detachSocketFromRoom(ws);
    const meta = this.socketMetaMap.get(ws);
    if (meta) meta.cleanedUp = true;
  }

  async alarm(): Promise<void> {
    this.ensureHydrated();
    const now = Date.now();
    this.wsActionLimiter.prune(now);
    this.httpLimiter.prune(now);
    this.pruneInactiveRooms(now);

    let anyClients = false;
    let hasCustomIdle = false;

    for (const [roomId, rm] of this.rooms.entries()) {
      if (rm.clients.size === 0) {
        if (!rm.isDefault) hasCustomIdle = true;
        continue;
      }
      anyClients = true;
      const { weatherChanged, dayChanged } = this.advanceRoomWorldClock(rm, now);
      const respawnedEnemies = pruneRoomEnemies(rm, now);
      for (const en of respawnedEnemies) {
        this.broadcastToRoom(rm, {
          type: 'room_enemy_delta',
          syncId: en.syncId,
          hp: en.maxHp,
          maxHp: en.maxHp,
          alive: true,
          respawned: true,
          x: en.homeX ?? en.x,
          y: en.homeY ?? en.y,
        });
      }
      const respawnedAnimals = pruneRoomAnimals(rm, now);
      for (const an of respawnedAnimals) {
        this.broadcastToRoom(rm, {
          type: 'room_animal_delta',
          syncId: an.syncId,
          islandId: an.islandId,
          hp: an.maxHp,
          maxHp: an.maxHp,
          alive: true,
          respawned: true,
          x: an.x,
          y: an.y,
          seq: ++rm.entitySeq,
        });
      }
      const lastSent = this.roomLastClockSentAt.get(roomId) || 0;
      if (weatherChanged || dayChanged || now - lastSent >= 3500) {
        this.roomLastClockSentAt.set(roomId, now);
        this.broadcastToRoom(rm, {
          type: 'room_world_clock',
          ...this.buildRoomWorldClockPayload(rm, now),
        });
      }
    }

    if (anyClients) {
      await this.ctx.storage.setAlarm(now + 2000);
    } else if (hasCustomIdle) {
      await this.ctx.storage.setAlarm(now + 60_000);
    }
  }
}

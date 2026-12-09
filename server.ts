import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  SlidingWindowRateLimiter,
  WsActionLimiter,
  clampFinite,
  clampInt,
  cleanText,
  createIpRateLimitMiddleware,
  getClientIp,
  hashRoomPassword,
  isPlainObject,
  isValidId,
  readJsonArraySafe,
  safeJsonParse,
  sanitizeAiAmbientInput,
  sanitizeAiDeathRoastInput,
  sanitizeAiNewspaperInput,
  sanitizeAiNpcChatInput,
  sanitizeBodyMiddleware,
  sanitizeLeaderboardSyncInput,
  sanitizePressEditionInput,
  sanitizeVoiceAudioPayload,
  sanitizeVoiceSignalPayload,
  validateCloudSavePayload,
  verifyRoomPassword,
  scheduleJsonArrayAtomic,
  flushScheduledJsonWritesSync,
} from './server/security.ts';
import {
  MAX_REPUTATIONS_PER_ROOM,
  RoleplayPersistenceController,
  loadPersistedRoleplayRooms,
  serializeRoomRoleplayState,
} from './server/roleplayStore.ts';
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
  type ServerRoomPlayer,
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
  sanitizeRoomDrop,
  sanitizeRoomEnemy,
  sanitizeRoomEnemyPosUpdate,
  sanitizeRoomPlayer,
  sanitizeWorldEntityDelta,
} from './server/roomSanitizers.ts';

dotenv.config();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const DATA_DIR = path.resolve(__dirname, '.data');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');
const DONATIONS_FILE = path.join(DATA_DIR, 'donations.json');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const BREB_REQUESTS_FILE = path.join(DATA_DIR, 'breb_requests.json');

const CREATOR_NAME = 'Rubén Darío Correa Cuellar';
const BREB_KEY = '@3155552964';
const ACTIVE_WINDOW_MS = 5 * 60 * 1000;
const DEV_SCRYPT_SALT = 'one_pice_breb_dev_salt_v1';
const DEV_SCRYPT_DIGEST_HEX = 'd73e867dae14ccd1207c1d5b3745354d4189742690ee4224ae80a89cd6dca8b8';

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

interface SessionRecord {
  token: string;
  accountId: string;
  createdAt: number;
  expiresAt: number;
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

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password.slice(0, 256), actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!password || password.length > 256) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  const a = Buffer.from(derived, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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

let leaderboardRecords: StoredPlayerRecord[] = readJsonArraySafe<StoredPlayerRecord>(LEADERBOARD_FILE);
let donationRecords: DonationRecord[] = readJsonArraySafe<DonationRecord>(DONATIONS_FILE);
let accountRecords: AccountRecord[] = readJsonArraySafe<AccountRecord>(ACCOUNTS_FILE);
let sessionRecords: SessionRecord[] = readJsonArraySafe<SessionRecord>(SESSIONS_FILE)
  .filter((s) => s && typeof s.expiresAt === 'number' && s.expiresAt > Date.now())
  .slice(-1000);
let brebRequestRecords: BrebPaymentRequestRecord[] =
  readJsonArraySafe<BrebPaymentRequestRecord>(BREB_REQUESTS_FILE);
const devVerifyTokens = new Map<string, number>();

function pruneSessions(now = Date.now()): void {
  sessionRecords = sessionRecords.filter((s) => s.expiresAt > now).slice(-1000);
}

function pruneDevTokens(now = Date.now()): void {
  for (const [tok, exp] of devVerifyTokens.entries()) {
    if (exp < now) devVerifyTokens.delete(tok);
  }
  while (devVerifyTokens.size > 200) {
    const oldest = devVerifyTokens.keys().next().value;
    if (!oldest) break;
    devVerifyTokens.delete(oldest);
  }
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const tok = auth.slice(7).trim();
  return tok || null;
}

function getAuthenticatedAccount(req: Request): AccountRecord | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const now = Date.now();
  const sess = sessionRecords.find((s) => s.token === token && s.expiresAt > now);
  if (!sess) return null;
  return accountRecords.find((a) => a.id === sess.accountId) || null;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', sanitizeBodyMiddleware);

  const httpLimiter = new SlidingWindowRateLimiter(2048);
  const roomsListLimiter = createIpRateLimitMiddleware(
    httpLimiter,
    'rooms_list',
    35,
    30_000,
    'Demasiadas consultas de salas. Espera unos segundos.'
  );
  const authRegisterLimiter = createIpRateLimitMiddleware(
    httpLimiter,
    'auth_reg',
    10,
    60_000,
    'Demasiados registros seguidos. Intenta en un minuto.'
  );
  const authLoginLimiter = createIpRateLimitMiddleware(
    httpLimiter,
    'auth_login',
    15,
    60_000,
    'Demasiados intentos de sesión. Espera unos segundos.'
  );
  const cloudSaveLimiter = createIpRateLimitMiddleware(httpLimiter, 'cloud_save', 30, 60_000);
  const leaderboardSyncLimiter = createIpRateLimitMiddleware(httpLimiter, 'lb_sync', 30, 60_000);
  const brebSubmitLimiter = createIpRateLimitMiddleware(httpLimiter, 'breb_sub', 8, 60_000);
  const devAuthLimiter = createIpRateLimitMiddleware(
    httpLimiter,
    'dev_auth',
    8,
    60_000,
    'Demasiados intentos de verificación.'
  );
  const aiLimiter = createIpRateLimitMiddleware(
    httpLimiter,
    'ai_req',
    25,
    60_000,
    'Límite temporal de peticiones IA alcanzado. Espera unos segundos.'
  );
  const titanProxyLimiter = createIpRateLimitMiddleware(
    httpLimiter,
    'titan_proxy',
    120,
    60_000,
    'Demasiadas peticiones al puente TITAN. Espera unos segundos.'
  );

  interface SafeTitanTarget {
    origin: string;
    basePath: string;
  }

  let cachedTitanRpcTarget: { origin: string; url: string } | null = null;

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
        host === '0.0.0.0' ||
        host === '[::]' ||
        host === '169.254.169.254' ||
        host.startsWith('169.254.') ||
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

  function resolveServerTitanAuthToken(req: Request): string {
    const envToken = (process.env.VITE_TITAN_BRIDGE_TOKEN || '').trim();
    if (envToken) return envToken;
    return extractBearerToken(req) || '';
  }

  function sanitizeTitanHeaderValue(raw: unknown, fallback: string, maxLen = 48): string {
    if (typeof raw !== 'string') return fallback;
    const cleaned = raw.replace(/[^A-Za-z0-9._-]/g, '').slice(0, maxLen);
    return cleaned || fallback;
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, serverTime: Date.now() });
  });

  app.get('/api/titan-proxy/discovery', titanProxyLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const target = parseSafeTitanTarget(process.env.VITE_TITAN_BRIDGE_URL);
    if (!target) {
      res.status(404).json({
        ok: false,
        configured: false,
        reason: 'VITE_TITAN_BRIDGE_URL no configurada en el servidor.',
      });
      return;
    }

    const discoveryUrl = new URL(`${target.basePath}/.well-known/titan-bridge`, target.origin).toString();
    const headers: Record<string, string> = {
      Accept: 'application/json, application/titan+json',
      'X-Titan-Client': sanitizeTitanHeaderValue(req.get('x-titan-client'), 'one-pice-game'),
      'X-Titan-Channel': sanitizeTitanHeaderValue(req.get('x-titan-channel'), 'auto', 16),
    };
    const token = resolveServerTitanAuthToken(req);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2400);
    try {
      const upstream = await fetch(discoveryUrl, {
        method: 'GET',
        headers,
        cache: 'no-store',
        redirect: 'manual',
        signal: controller.signal,
      });
      if (upstream.status >= 300 && upstream.status < 400) {
        res.status(502).json({
          ok: false,
          reason: 'Redirección no permitida desde /.well-known/titan-bridge.',
        });
        return;
      }
      const ctype = (upstream.headers.get('content-type') || '').toLowerCase();
      const text = await upstream.text();
      if (!ctype.includes('json')) {
        res.status(502).json({
          ok: false,
          reason: `Respuesta no-JSON en /.well-known/titan-bridge (HTTP ${upstream.status}).`,
        });
        return;
      }
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
      } catch {
        res.status(502).json({ ok: false, reason: 'JSON malformado desde TITAN discovery.' });
        return;
      }
      if (parsed && typeof parsed.rpcEndpoint === 'string') {
        cachedTitanRpcTarget = {
          origin: target.origin,
          url: resolveSafeTitanRpcUrl(target, parsed.rpcEndpoint),
        };
      }
      res.status(upstream.status).json(parsed ?? {});
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      res.status(aborted ? 504 : 502).json({
        ok: false,
        reason: aborted ? 'Timeout consultando TITAN discovery (2400 ms).' : 'TITAN no alcanzable desde proxy.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/titan-proxy/rpc', titanProxyLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isPlainObject(req.body)) {
      res.status(400).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Cuerpo JSON-RPC inválido.' },
      });
      return;
    }

    const method = typeof req.body.method === 'string' ? req.body.method.trim() : '';
    if (!method || method.length > 80 || !/^[A-Za-z0-9._-]+$/.test(method)) {
      res.status(400).json({
        jsonrpc: '2.0',
        id: req.body.id ?? null,
        error: { code: -32601, message: 'Método JSON-RPC inválido.' },
      });
      return;
    }

    const target = parseSafeTitanTarget(process.env.VITE_TITAN_BRIDGE_URL);
    if (!target) {
      res.status(404).json({
        jsonrpc: '2.0',
        id: req.body.id ?? null,
        error: { code: -32002, message: 'VITE_TITAN_BRIDGE_URL no configurada en el servidor.' },
      });
      return;
    }

    const rpcUrl =
      cachedTitanRpcTarget && cachedTitanRpcTarget.origin === target.origin
        ? cachedTitanRpcTarget.url
        : resolveSafeTitanRpcUrl(target);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Titan-Client': sanitizeTitanHeaderValue(req.get('x-titan-client'), 'one-pice-game'),
      'X-Titan-Channel': sanitizeTitanHeaderValue(req.get('x-titan-channel'), 'auto', 16),
    };
    const token = resolveServerTitanAuthToken(req);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const rpcPayload = {
      jsonrpc: '2.0',
      id:
        typeof req.body.id === 'string' || typeof req.body.id === 'number'
          ? req.body.id
          : `titan-proxy-${Date.now()}`,
      method,
      params: isPlainObject(req.body.params) ? req.body.params : {},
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
        res.status(502).json({
          jsonrpc: '2.0',
          id: rpcPayload.id,
          error: { code: -32005, message: 'Redirección no permitida desde endpoint RPC TITAN.' },
        });
        return;
      }
      const ctype = (upstream.headers.get('content-type') || '').toLowerCase();
      const text = await upstream.text();
      if (!ctype.includes('json')) {
        res.status(502).json({
          jsonrpc: '2.0',
          id: rpcPayload.id,
          error: { code: -32700, message: `Respuesta RPC no-JSON (HTTP ${upstream.status}).` },
        });
        return;
      }
      let parsed: unknown;
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        res.status(502).json({
          jsonrpc: '2.0',
          id: rpcPayload.id,
          error: { code: -32700, message: 'JSON-RPC malformado desde nodo TITAN.' },
        });
        return;
      }
      res.status(upstream.status).json(parsed);
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      res.status(aborted ? 504 : 502).json({
        jsonrpc: '2.0',
        id: rpcPayload.id,
        error: {
          code: aborted ? -32004 : -32005,
          message: aborted ? 'Timeout en llamada RPC TITAN (2400 ms).' : 'Error conectando al puente TITAN.',
        },
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // =========================================================================
  // BOUNDED SMALL-ROOM MULTIPLAYER (/api/rooms + /ws/rooms)
  // =========================================================================

  const rooms = new Map<string, MultiplayerRoom>();
  for (const persistedRoom of loadPersistedRoleplayRooms(DATA_DIR)) {
    rooms.set(persistedRoom.id, persistedRoom);
  }
  const defaultRooms: Array<{ id: string; name: string }> = [
    { id: 'mar-este-1', name: 'Mar del Este · Sala 1' },
    { id: 'grand-line-2', name: 'Ruta Grand Line · Sala 2' },
    { id: 'nuevo-mundo-3', name: 'Nuevo Mundo · Sala 3' },
  ];
  const initNow = Date.now();
  for (const dr of defaultRooms) {
    const existing = rooms.get(dr.id);
    if (existing) {
      existing.isDefault = true;
      existing.name = dr.name;
      existing.isPrivate = false;
      if (typeof existing.roomWorldSeconds !== 'number') {
        Object.assign(existing, createInitialRoomClockFields(initNow));
      }
      if (!existing.agentCompany) {
        existing.agentCompany = createInitialRoomAgentCompany(existing.id, initNow);
      }
      if (!existing.agentSharedCache) {
        existing.agentSharedCache = new Map();
      }
      continue;
    }
    rooms.set(dr.id, {
      id: dr.id,
      name: dr.name,
      roomSeed: deriveRoomSeed(dr.id, false),
      isPrivate: false,
      password: '',
      isDefault: true,
      createdAt: initNow,
      lastActiveAt: initNow,
      entitySeq: 0,
      eventSeq: 0,
      ...createInitialRoomClockFields(initNow),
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
      agentCompany: createInitialRoomAgentCompany(dr.id, initNow),
      agentSharedCache: new Map(),
    });
  }

  const roleplayStore = new RoleplayPersistenceController(
    DATA_DIR,
    () => Array.from(rooms.values()).map((r) => serializeRoomRoleplayState(r)),
    2500
  );
  const wsActionLimiter = new WsActionLimiter(4096);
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

  function safeSendWs(sock: WebSocket, serialized: string): boolean {
    if (sock.readyState !== WebSocket.OPEN) return false;
    if (sock.bufferedAmount > MAX_WS_BUFFERED_BYTES) return false;
    try {
      sock.send(serialized);
      return true;
    } catch {
      return false;
    }
  }


  function broadcastToRoom(room: MultiplayerRoom, payload: Record<string, unknown>, exclude?: WebSocket): void {
    let hasRecipient = false;
    for (const [sock] of room.clients.entries()) {
      if (exclude && sock === exclude) continue;
      if (sock.readyState === WebSocket.OPEN && sock.bufferedAmount <= MAX_WS_BUFFERED_BYTES) {
        hasRecipient = true;
        break;
      }
    }
    if (!hasRecipient) return;
    const serialized = JSON.stringify(payload);
    for (const [sock] of room.clients.entries()) {
      if (exclude && sock === exclude) continue;
      safeSendWs(sock, serialized);
    }
  }

  const roomLastClockSentAt = new Map<string, number>();

  function getRoomBotLeaderId(room: MultiplayerRoom): string | null {
    if (room.clients.size === 0) return null;
    const sorted = Array.from(room.clients.values())
      .map((p) => p.id)
      .sort();
    return sorted[0] || null;
  }

  function findOnlinePlayerById(room: MultiplayerRoom, playerId: string): ServerRoomPlayer | null {
    if (!playerId) return null;
    for (const p of room.clients.values()) {
      if (p.id === playerId) return p;
    }
    return null;
  }

  function findNearestOnlineOwnerId(
    room: MultiplayerRoom,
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

  function buildRoomWorldClockPayload(room: MultiplayerRoom, now = Date.now()): Record<string, unknown> {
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

  function advanceRoomWorldClock(
    room: MultiplayerRoom,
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

  function upsertRoomReputation(
    room: MultiplayerRoom,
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

  function pruneInactiveRooms(): boolean {
    const now = Date.now();
    let changed = false;
    for (const [id, rm] of rooms.entries()) {
      const prevEvLen = rm.sharedEvents.length;
      rm.sharedEvents = rm.sharedEvents.filter((ev) => ev.expiresAt > now);
      if (rm.sharedEvents.length !== prevEvLen) changed = true;
      pruneRoomDropsAndClaims(rm, now);
      pruneRoomEnemies(rm, now);
      pruneRoomAnimals(rm, now);
      const hasPersistentHoldings = rm.clans.size > 0 || rm.claimedIslands.size > 0;
      const customTtlMs = hasPersistentHoldings ? 24 * 60 * 60 * 1000 : 20 * 60 * 1000;
      if (!rm.isDefault && rm.clients.size === 0 && now - rm.lastActiveAt > customTtlMs) {
        rooms.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  app.get('/api/rooms', roomsListLimiter, (_req: Request, res: Response) => {
    if (pruneInactiveRooms()) roleplayStore.markDirty();
    res.setHeader('Cache-Control', 'no-store');
    const list = Array.from(rooms.values())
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
    res.json({ ok: true, rooms: list });
  });

  const MAX_TOTAL_WS_CLIENTS = 120;
  const MAX_WS_CLIENTS_PER_IP = 12;
  const wsIpCounts = new Map<string, number>();

  const roomWss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });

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
    alive: boolean;
  }

  const socketMetaMap = new WeakMap<WebSocket, SocketMeta>();

  function getRoomClansArray(room: MultiplayerRoom): ServerRoomClan[] {
    return Array.from(room.clans.values());
  }

  function getClaimedIslandsArray(room: MultiplayerRoom): ServerClaimedIsland[] {
    return Array.from(room.claimedIslands.values());
  }

  function appendRoomNewsArticle(room: MultiplayerRoom, article: ServerRoomNewsArticle): void {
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

  function detachSocketFromRoom(ws: WebSocket): void {
    const meta = socketMetaMap.get(ws);
    if (!meta || !meta.roomId) return;
    const room = rooms.get(meta.roomId);
    if (room) {
      const prevLeaderId = getRoomBotLeaderId(room);
      const leaving = room.clients.get(ws);
      room.clients.delete(ws);
      room.lastActiveAt = Date.now();
      if (leaving) {
        let shroudedIslandName = '';
        for (const [islId, claim] of room.claimedIslands.entries()) {
          if (claim.ownerId === leaving.id) {
            room.claimedIslands.set(islId, {
              ...claim,
              online: false,
              updatedAt: Date.now(),
            });
            shroudedIslandName = claim.islandName || islId;
          }
        }
        const reassignedEnemies: ServerRoomEnemy[] = [];
        for (const en of room.roomEnemies.values()) {
          if (en.alive && en.ownerId === leaving.id) {
            en.ownerId = findNearestOnlineOwnerId(room, en.x, en.y);
            en.updatedAt = Date.now();
            reassignedEnemies.push(en);
          }
        }
        const reassignedAnimals: ServerRoomAnimal[] = [];
        for (const an of room.roomAnimals.values()) {
          if (an.alive && an.ownerId === leaving.id) {
            an.ownerId = findNearestOnlineOwnerId(room, an.x, an.y);
            an.updatedAt = Date.now();
            reassignedAnimals.push(an);
          }
        }
        const nextLeaderId = getRoomBotLeaderId(room);
        const companyChanged = recomputeRoomAgentCompany(room, Date.now());
        broadcastToRoom(room, { type: 'player_left', playerId: leaving.id });
        if (reassignedEnemies.length > 0 && room.clients.size > 0) {
          broadcastToRoom(room, { type: 'room_enemies_sync', enemies: reassignedEnemies });
        }
        if (reassignedAnimals.length > 0 && room.clients.size > 0) {
          broadcastToRoom(room, { type: 'room_animals_sync', animals: reassignedAnimals });
        }
        if (room.clients.size > 0 && prevLeaderId !== nextLeaderId) {
          broadcastToRoom(room, {
            type: 'room_bot_leader',
            leaderId: nextLeaderId,
            bots: Array.from(room.roomBots.values()),
          });
        }
        if (room.clients.size > 0 && companyChanged) {
          broadcastToRoom(room, {
            type: 'room_agent_network',
            agentCompany: room.agentCompany,
          });
        }
        if (shroudedIslandName) {
          broadcastToRoom(room, {
            type: 'claimed_islands',
            claimedIslands: getClaimedIslandsArray(room),
          });
        }
        const leftAt = Date.now();
        const sysMsg: ServerRoomChatMsg = {
          id: `sys_${leftAt}_${Math.random().toString(36).slice(2, 6)}`,
          senderId: 'system',
          senderName: 'Sistema',
          text: shroudedIslandName
            ? `${leaving.name} salió de la sala. 🌫️ ${shroudedIslandName} se elevó bajo Escudo de Niebla.`
            : `${leaving.name} salió de la sala.`,
          createdAt: leftAt,
          seq: ++room.eventSeq,
          system: true,
        };
        room.messages = [...room.messages, sysMsg].slice(-40);
        broadcastToRoom(room, { type: 'chat', message: sysMsg });
        roleplayStore.markDirty();
      }
    }
    meta.voiceMicOn = false;
    meta.roomId = null;
  }

  function cleanupWsClient(ws: WebSocket): void {
    detachSocketFromRoom(ws);
    const meta = socketMetaMap.get(ws);
    if (meta && !meta.cleanedUp) {
      meta.cleanedUp = true;
      const curCount = wsIpCounts.get(meta.ip) || 0;
      if (curCount <= 1) wsIpCounts.delete(meta.ip);
      else wsIpCounts.set(meta.ip, curCount - 1);
    }
  }

  roomWss.on('connection', (ws: WebSocket, req?: http.IncomingMessage) => {
    const ip = req ? getClientIp(req as unknown as Request) : 'unknown';
    wsIpCounts.set(ip, (wsIpCounts.get(ip) || 0) + 1);
    const nowInit = Date.now();
    const meta: SocketMeta = {
      ip,
      cleanedUp: false,
      roomId: null,
      playerId: `ANON-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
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
      alive: true,
    };
    socketMetaMap.set(ws, meta);

    ws.on('pong', () => {
      meta.alive = true;
    });

    ws.on('message', (rawBuf) => {
      const now = Date.now();
      const msg = safeJsonParse(String(rawBuf || ''));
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

      if (!WS_CONTROL_MESSAGE_TYPES.has(type)) {
        meta.msgCount += 1;
        if (meta.msgCount > WS_TRAFFIC_HARD_LIMIT) {
          if (meta.msgHardStrikeWindowStart !== meta.msgWinStart) {
            meta.msgHardStrikeWindowStart = meta.msgWinStart;
            meta.msgBurstStrikes += 1;
          }
          if (meta.msgBurstStrikes >= 2 || meta.msgCount > WS_TRAFFIC_HARD_LIMIT * 2) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.close(4008, 'Límite de tráfico WebSocket excedido.');
            }
            return;
          }
          return;
        }
        if (meta.msgCount > WS_TRAFFIC_SOFT_LIMIT && WS_STREAM_COALESCE_TYPES.has(type)) {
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
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', ts: clampInt(msg.ts, 0, Number.MAX_SAFE_INTEGER, now) }));
        }
        return;
      }

      if (type === 'leave_room') {
        detachSocketFromRoom(ws);
        return;
      }

      if (type === 'join_room') {
        if (!wsActionLimiter.allowAction(`join:${meta.ip}`, { limit: 12, windowMs: 20_000 }, now)) {
          safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Demasiados cambios de sala. Espera unos segundos.' }));
          return;
        }
        detachSocketFromRoom(ws);
        pruneInactiveRooms();
        const rawRoomId = cleanText(msg.roomId, 32, 'mar-este-1').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
        const roomId = rawRoomId || 'mar-este-1';
        const password = cleanText(msg.password, 48, '');
        let room = rooms.get(roomId);

        if (!room) {
          if (!wsActionLimiter.allowAction(`create_room:${meta.ip}`, { limit: 5, windowMs: 60_000 }, now)) {
            safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Límite temporal de creación de salas alcanzado.' }));
            ws.close(4008, 'Límite de creación de salas.');
            return;
          }
          if (rooms.size >= MAX_CUSTOM_ROOMS + defaultRooms.length) {
            ws.close(4001, 'Límite temporal de salas alcanzado.');
            return;
          }
          const createName = cleanText(msg.createName, 32, `Sala ${roomId}`);
          const hashedPass = password ? hashRoomPassword(password) : null;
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
          rooms.set(roomId, room);
        } else if (room.passwordHash) {
          const authFailKey = `room_auth_fail:${meta.ip}:${roomId}`;
          if (wsActionLimiter.isBurstLimited(authFailKey, 5, now)) {
            safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Demasiados intentos de clave incorrecta. Espera un minuto.' }));
            ws.close(4003, 'Clave bloqueada temporalmente.');
            return;
          }
          if (!verifyRoomPassword(password, room.passwordSalt, room.passwordHash)) {
            wsActionLimiter.allowBurst(authFailKey, 5, 60_000, now);
            safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Clave incorrecta para esta sala privada.' }));
            ws.close(4003, 'Clave de sala incorrecta.');
            return;
          }
        }

        if (room.clients.size >= MAX_PLAYERS_PER_ROOM) {
          safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'La sala está llena (máx. 6 jugadores).' }));
          ws.close(4004, 'Sala llena (máx. 6).');
          return;
        }

        const pRaw = isPlainObject(msg.player) ? msg.player : {};
        const sanitized = sanitizeRoomPlayer(pRaw, meta.playerId);
        // Prevent duplicate ID collision in the same room
        for (const [otherSock, otherPlayer] of room.clients.entries()) {
          if (otherPlayer.id === sanitized.id) {
            detachSocketFromRoom(otherSock);
            try {
              otherSock.close(4001, 'Sesión reemplazada en esta sala.');
            } catch {
              // ignore
            }
          }
        }

        const prevLeaderId = getRoomBotLeaderId(room);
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

        // Sync clan membership if player arrives with a valid room clan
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
          if (sanitized.clanId) {
            sanitized.clanTag = clan.tag;
          }
        } else if (sanitized.clanId && !room.clans.has(sanitized.clanId)) {
          sanitized.clanId = '';
          sanitized.clanTag = '';
        }

        upsertRoomReputation(room, sanitized, { now });

        room.sharedEvents = room.sharedEvents.filter((ev) => ev.expiresAt > now);
        pruneRoomDropsAndClaims(room, now);
        pruneRoomEnemies(room, now);
        pruneRoomAnimals(room, now);
        pruneRoomAgentCache(room, now);
        recomputeRoomAgentCompany(room, now);
        advanceRoomWorldClock(room, now);
        const botLeaderId = getRoomBotLeaderId(room);
        const voicePeers = Array.from(room.clients.entries())
          .filter(([, pl]) => pl.id !== sanitized.id)
          .map(([sock, pl]) => ({
            playerId: pl.id,
            micOn: Boolean(socketMetaMap.get(sock)?.voiceMicOn),
          }));
        safeSendWs(
          ws,
          JSON.stringify({
            type: 'room_snapshot',
            selfId: sanitized.id,
            roomId: room.id,
            roomName: room.name,
            roomSeed: room.roomSeed,
            botLeaderId,
            worldClock: buildRoomWorldClockPayload(room, now),
            players: Array.from(room.clients.values()),
            voicePeers,
            messages: room.messages.slice(-40),
            sharedEvents: room.sharedEvents,
            newspaper: room.newspaper,
            clans: getRoomClansArray(room),
            claimedIslands: getClaimedIslandsArray(room),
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

        broadcastToRoom(room, { type: 'player_joined', player: sanitized }, ws);
        if (room.clients.size > 1) {
          broadcastToRoom(
            room,
            {
              type: 'room_agent_network',
              agentCompany: room.agentCompany,
            },
            ws
          );
        }
        if (botLeaderId && botLeaderId !== prevLeaderId && room.clients.size > 1) {
          broadcastToRoom(
            room,
            {
              type: 'room_bot_leader',
              leaderId: botLeaderId,
              bots: Array.from(room.roomBots.values()),
            },
            ws
          );
        }
        if (liftedClaim) {
          broadcastToRoom(room, {
            type: 'claimed_islands',
            claimedIslands: getClaimedIslandsArray(room),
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
        broadcastToRoom(room, { type: 'chat', message: sysMsg });
        roleplayStore.markDirty();
        return;
      }

      if (!meta.roomId) return;
      const room = rooms.get(meta.roomId);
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
        if (upsertRoomReputation(room, nextP, { now })) {
          roleplayStore.markDirty();
        }
        broadcastToRoom(room, { type: 'player_state', player: nextP }, ws);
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
        broadcastToRoom(
          room,
          { type: 'combat_fx', playerId: currentPlayer.id, playerName: currentPlayer.name, kind, angle, x, y },
          ws
        );
        return;
      }

      if (type === 'voice_state') {
        if (!wsActionLimiter.allowAction(`voice_state:${meta.playerId}`, { limit: 60, windowMs: 2000 }, now)) {
          return;
        }
        const micOn = Boolean(msg.micOn);
        const speaking = micOn && Boolean(msg.speaking);
        meta.voiceMicOn = micOn;
        broadcastToRoom(
          room,
          { type: 'voice_state', playerId: currentPlayer.id, micOn, speaking },
          ws
        );
        return;
      }

      if (type === 'voice_signal') {
        if (!wsActionLimiter.allowAction(`voice_sig:${meta.playerId}`, { limit: 180, windowMs: 2000 }, now)) {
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
            safeSendWs(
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
          !wsActionLimiter.allowAction(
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
            safeSendWs(sock, serialized);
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

        let targetSock: WebSocket | null = null;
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

        // Friendly fire guard (same room clan ID or matching non-empty clan tag)
        const sameClan =
          (Boolean(currentPlayer.clanId) && currentPlayer.clanId === targetPlayer.clanId) ||
          (Boolean(currentPlayer.clanTag) &&
            Boolean(targetPlayer.clanTag) &&
            currentPlayer.clanTag === targetPlayer.clanTag);
        if (sameClan) return;

        if (targetPlayer.barrierActive) {
          safeSendWs(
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
        const kind =
          msg.kind === 'projectile' || msg.kind === 'aoe' || msg.kind === 'haki'
            ? msg.kind
            : 'melee';
        const angle = clampFinite(msg.angle, -Math.PI * 2, Math.PI * 2, 0);
        const knockback = clampFinite(msg.knockback, 0, 48, 16);

        safeSendWs(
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
        broadcastToRoom(room, {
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
        let killerPlayer: ServerRoomPlayer | null = null;
        for (const pl of room.clients.values()) {
          if (pl.id === killerId) {
            killerPlayer = pl;
            break;
          }
        }
        if (!killerPlayer) return;
        meta.lastPvpDefeatedAt = now;
        const killerName = killerPlayer.name;
        const headline = `⚔️ ¡${killerName} tumbó a ${currentPlayer.name} en duelo PvP!`;
        appendRoomNewsArticle(room, {
          id: `pvp_ko_${now}_${Math.random().toString(36).slice(2, 6)}`,
          category: 'DUELO PVP',
          headline,
          body: `${killerName} superó a ${currentPlayer.name} en combate directo dentro de ${room.name}. Las aguas de la sala hierven por la supremacía.`,
          day: clampInt(msg.day, 1, 99999, room.newspaper.lastDayPublished || 1),
          authorName: killerName,
          createdAt: now,
          seq: ++room.eventSeq,
        });
        upsertRoomReputation(room, killerPlayer, { addPvpWin: true, now });
        broadcastToRoom(room, {
          type: 'pvp_defeated',
          victimId: currentPlayer.id,
          victimName: currentPlayer.name,
          killerId: killerPlayer.id,
          killerName,
        });
        broadcastToRoom(room, { type: 'room_news', newspaper: room.newspaper });
        room.lastActiveAt = now;
        roleplayStore.markDirty();
        return;
      }

      if (type === 'publish_room_news') {
        if (!wsActionLimiter.allowAction(`news:${meta.playerId}`, { limit: 8, windowMs: 10_000 }, now)) {
          return;
        }

        let changed = false;
        if (msg.article) {
          const sanitized = sanitizeNewsArticle(msg.article, currentPlayer.name, ++room.eventSeq);
          if (sanitized) {
            appendRoomNewsArticle(room, sanitized);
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
              appendRoomNewsArticle(room, validList[i]);
            }
            changed = true;
          }
        }
        if (typeof msg.aiSummary === 'string' && msg.aiSummary.trim()) {
          room.newspaper.aiSummary = cleanText(msg.aiSummary, 240, room.newspaper.aiSummary || '');
          changed = true;
        }
        if (typeof msg.edition === 'number' && Number.isFinite(msg.edition)) {
          room.newspaper.edition = Math.max(
            room.newspaper.edition,
            clampInt(msg.edition, 1, 99999, room.newspaper.edition)
          );
          changed = true;
        }
        if (changed) {
          room.lastActiveAt = now;
          broadcastToRoom(room, { type: 'room_news', newspaper: room.newspaper });
          roleplayStore.markDirty();
        }
        return;
      }

      if (type === 'create_room_clan') {
        if (!wsActionLimiter.allowAction(`clan:${meta.playerId}`, { limit: 6, windowMs: 10_000 }, now)) {
          return;
        }

        if (room.clans.size >= MAX_CLANS_PER_ROOM && (!currentPlayer.clanId || !room.clans.has(currentPlayer.clanId))) {
          ws.send(JSON.stringify({ type: 'room_error', error: 'Límite de clanes en esta sala alcanzado.' }));
          return;
        }

        const clanName = cleanText(msg.name, 26, '');
        const clanTag = cleanText(msg.tag, 5, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!clanName || !clanTag) return;

        // Remove from previous room clan if any (keeping memberIds/memberNames strictly parallel)
        if (currentPlayer.clanId && room.clans.has(currentPlayer.clanId)) {
          const prevClan = room.clans.get(currentPlayer.clanId)!;
          const prevIdx = prevClan.memberIds.indexOf(currentPlayer.id);
          if (prevIdx >= 0) {
            prevClan.memberIds.splice(prevIdx, 1);
            prevClan.memberNames.splice(prevIdx, 1);
          }
          if (prevClan.memberIds.length === 0) {
            room.clans.delete(prevClan.id);
          } else if (prevClan.ownerId === currentPlayer.id) {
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
          perks: Array.isArray(msg.perks)
            ? msg.perks.slice(0, 8).map((p) => cleanText(p, 24, '')).filter(Boolean)
            : [],
          createdAt: now,
        };
        room.clans.set(clanId, newClan);
        currentPlayer.clanId = clanId;
        currentPlayer.clanTag = clanTag;
        room.clients.set(ws, currentPlayer);

        appendRoomNewsArticle(room, {
          id: `rclan_news_${clanId}`,
          category: 'CLANES',
          headline: `🏴‍☠️ ¡Nace el clan [${clanTag}] ${clanName}!`,
          body: `${currentPlayer.name} izó la bandera de [${clanTag}] ${clanName} en ${room.name}. Capitanes aliados ya pueden unirse a sus filas.`,
          day: clampInt(msg.day, 1, 99999, room.newspaper.lastDayPublished || 1),
          authorName: currentPlayer.name,
          createdAt: now,
          seq: ++room.eventSeq,
        });
        upsertRoomReputation(room, currentPlayer, { now });
        broadcastToRoom(room, { type: 'room_clans', clans: getRoomClansArray(room) });
        broadcastToRoom(room, { type: 'player_state', player: currentPlayer });
        broadcastToRoom(room, { type: 'room_news', newspaper: room.newspaper });
        room.lastActiveAt = now;
        roleplayStore.markDirty();
        return;
      }

      if (type === 'join_room_clan') {
        if (!wsActionLimiter.allowAction(`clan:${meta.playerId}`, { limit: 6, windowMs: 10_000 }, now)) {
          return;
        }

        const targetClanId = cleanText(msg.clanId, 36, '');
        const clan = room.clans.get(targetClanId);
        if (!clan) {
          safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Ese clan ya no existe en la sala.' }));
          return;
        }
        if (!clan.memberIds.includes(currentPlayer.id) && clan.memberIds.length >= MAX_PLAYERS_PER_ROOM) {
          safeSendWs(ws, JSON.stringify({ type: 'room_error', error: 'Ese clan alcanzó el máximo de capitanes en la sala.' }));
          return;
        }

        if (currentPlayer.clanId && currentPlayer.clanId !== targetClanId && room.clans.has(currentPlayer.clanId)) {
          const prev = room.clans.get(currentPlayer.clanId)!;
          const prevIdx = prev.memberIds.indexOf(currentPlayer.id);
          if (prevIdx >= 0) {
            prev.memberIds.splice(prevIdx, 1);
            prev.memberNames.splice(prevIdx, 1);
          }
          if (prev.memberIds.length === 0) {
            room.clans.delete(prev.id);
          } else if (prev.ownerId === currentPlayer.id) {
            prev.ownerId = prev.memberIds[0];
            prev.ownerName = prev.memberNames[0] || prev.ownerName;
          }
        }

        const existingIdx = clan.memberIds.indexOf(currentPlayer.id);
        if (existingIdx >= 0) {
          clan.memberNames[existingIdx] = currentPlayer.name;
        } else {
          clan.memberIds.push(currentPlayer.id);
          clan.memberNames.push(currentPlayer.name);
        }
        currentPlayer.clanId = clan.id;
        currentPlayer.clanTag = clan.tag;
        room.clients.set(ws, currentPlayer);
        upsertRoomReputation(room, currentPlayer, { now });

        broadcastToRoom(room, { type: 'room_clans', clans: getRoomClansArray(room) });
        broadcastToRoom(room, { type: 'player_state', player: currentPlayer });
        room.lastActiveAt = now;
        roleplayStore.markDirty();
        return;
      }

      if (type === 'leave_room_clan') {
        if (!wsActionLimiter.allowAction(`clan:${meta.playerId}`, { limit: 6, windowMs: 10_000 }, now)) {
          return;
        }

        if (currentPlayer.clanId && room.clans.has(currentPlayer.clanId)) {
          const prev = room.clans.get(currentPlayer.clanId)!;
          const prevIdx = prev.memberIds.indexOf(currentPlayer.id);
          if (prevIdx >= 0) {
            prev.memberIds.splice(prevIdx, 1);
            prev.memberNames.splice(prevIdx, 1);
          }
          if (prev.memberIds.length === 0) {
            room.clans.delete(prev.id);
          } else if (prev.ownerId === currentPlayer.id) {
            prev.ownerId = prev.memberIds[0];
            prev.ownerName = prev.memberNames[0] || prev.ownerName;
          }
        }
        currentPlayer.clanId = '';
        currentPlayer.clanTag = '';
        room.clients.set(ws, currentPlayer);
        upsertRoomReputation(room, currentPlayer, { now });

        broadcastToRoom(room, { type: 'room_clans', clans: getRoomClansArray(room) });
        broadcastToRoom(room, { type: 'player_state', player: currentPlayer });
        room.lastActiveAt = now;
        roleplayStore.markDirty();
        return;
      }

      if (type === 'upgrade_room_clan') {
        if (!wsActionLimiter.allowAction(`clan:${meta.playerId}`, { limit: 6, windowMs: 10_000 }, now)) {
          return;
        }

        const clanId = cleanText(msg.clanId || currentPlayer.clanId, 36, '');
        const clan = room.clans.get(clanId);
        if (!clan || !clan.memberIds.includes(currentPlayer.id)) return;
        if (typeof msg.level === 'number' && Number.isFinite(msg.level)) {
          const targetLvl = clampInt(msg.level, 1, 20, clan.level);
          const boundedLvl = Math.min(clan.level + 3, targetLvl);
          clan.level = Math.max(clan.level, boundedLvl);
        }
        if (Array.isArray(msg.perks)) {
          const mergedPerks = new Set([
            ...clan.perks,
            ...msg.perks.slice(0, 8).map((p) => cleanText(p, 24, '')).filter(Boolean),
          ]);
          clan.perks = Array.from(mergedPerks).slice(0, 12);
        }
        broadcastToRoom(room, { type: 'room_clans', clans: getRoomClansArray(room) });
        room.lastActiveAt = now;
        roleplayStore.markDirty();
        return;
      }

      if (type === 'sync_room_clan_bots') {
        if (!wsActionLimiter.allowAction(`clan_bots:${meta.playerId}`, { limit: 6, windowMs: 10_000 }, now)) {
          return;
        }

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
          const bName = cleanText(rawBotNames[i], 28, bid);
          sanitizedIds.push(bid);
          sanitizedNames.push(bName);
        }

        clan.botMemberIds = sanitizedIds;
        clan.botMemberNames = sanitizedNames;
        broadcastToRoom(room, { type: 'room_clans', clans: getRoomClansArray(room) });
        room.lastActiveAt = now;
        roleplayStore.markDirty();
        return;
      }

      if (type === 'claim_room_island') {
        if (!wsActionLimiter.allowAction(`claim_island:${meta.playerId}`, { limit: 4, windowMs: 10_000, cooldownMs: 1500 }, now)) {
          return;
        }
        const islandId = cleanText(msg.islandId, 48, '');
        if (!islandId) return;
        // Release previous island claimed by this owner in this room if moving HQ
        for (const [existingId, claim] of room.claimedIslands.entries()) {
          if (claim.ownerId === currentPlayer.id && existingId !== islandId) {
            room.claimedIslands.delete(existingId);
          }
        }
        const existingClaim = room.claimedIslands.get(islandId);
        if (existingClaim && existingClaim.ownerId !== currentPlayer.id && !existingClaim.online) {
          safeSendWs(
            ws,
            JSON.stringify({
              type: 'room_error',
              error: 'Esa isla está protegida por el Escudo de Niebla de otro capitán.',
            })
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
        broadcastToRoom(room, {
          type: 'claimed_islands',
          claimedIslands: getClaimedIslandsArray(room),
        });
        roleplayStore.markDirty();
        return;
      }

      if (type === 'world_event') {
        if (!wsActionLimiter.allowAction(`world_event:${meta.playerId}`, { limit: 6, windowMs: 10_000, cooldownMs: 800 }, now)) {
          return;
        }
        const kind =
          msg.kind === 'boss' || msg.kind === 'war' || msg.kind === 'discovery'
            ? msg.kind
            : 'combat_ping';
        const label = cleanText(msg.label, 64, 'Evento en el mar');
        const x = clampInt(msg.x, -250_000, 250_000, currentPlayer.x);
        const y = clampInt(msg.y, -250_000, 250_000, currentPlayer.y);
        const ev: ServerRoomSharedEvent = {
          id: `ev_${now}_${Math.random().toString(36).slice(2, 6)}`,
          kind,
          label,
          x,
          y,
          authorName: currentPlayer.name,
          createdAt: now,
          expiresAt: now + 90_000,
          seq: ++room.eventSeq,
        };
        room.sharedEvents = [...room.sharedEvents.filter((xEv) => xEv.expiresAt > now), ev].slice(-12);
        room.lastActiveAt = now;
        broadcastToRoom(room, { type: 'world_event', event: ev });
        roleplayStore.markDirty();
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
          if (room.roomDrops.has(cleanDrop.syncId)) {
            continue;
          }
          if (room.roomDrops.size >= MAX_DROPS_PER_ROOM) {
            const firstKey = room.roomDrops.keys().next().value;
            if (firstKey) room.roomDrops.delete(firstKey);
          }
          cleanDrop.seq = ++room.entitySeq;
          room.roomDrops.set(cleanDrop.syncId, cleanDrop);
          added.push(cleanDrop);
        }
        if (alreadyClaimedIds.length > 0) {
          safeSendWs(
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
          broadcastToRoom(
            room,
            {
              type: 'room_drops_sync',
              drops: added,
              claimedDropIds: Array.from(room.claimedDropIds.keys()),
            },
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
          safeSendWs(
            ws,
            JSON.stringify({
              type: 'room_drop_claim_rejected',
              syncId: cleanDrop.syncId,
              reason: 'already_claimed',
            })
          );
          return;
        }
        if (room.roomDrops.has(cleanDrop.syncId)) {
          return;
        }
        if (room.roomDrops.size >= MAX_DROPS_PER_ROOM) {
          const firstKey = room.roomDrops.keys().next().value;
          if (firstKey) room.roomDrops.delete(firstKey);
        }
        cleanDrop.seq = ++room.entitySeq;
        room.roomDrops.set(cleanDrop.syncId, cleanDrop);
        room.lastActiveAt = now;
        broadcastToRoom(room, { type: 'room_drop_spawned', drop: cleanDrop }, ws);
        return;
      }

      if (type === 'collect_room_drop') {
        const syncId = cleanText(msg.syncId, 64, '').replace(/[^A-Za-z0-9_-]/g, '');
        if (!syncId) return;
        pruneRoomDropsAndClaims(room, now);
        if (room.claimedDropIds.has(syncId)) {
          safeSendWs(
            ws,
            JSON.stringify({
              type: 'room_drop_claim_rejected',
              syncId,
              reason: 'already_claimed',
            })
          );
          return;
        }
        const existingDrop = room.roomDrops.get(syncId);
        if (!existingDrop) {
          safeSendWs(
            ws,
            JSON.stringify({
              type: 'room_drop_claim_rejected',
              syncId,
              reason: 'expired_or_missing',
            })
          );
          return;
        }
        room.claimedDropIds.set(syncId, now);
        room.roomDrops.delete(syncId);
        pruneRoomDropsAndClaims(room, now);
        room.lastActiveAt = now;
        const seq = ++room.entitySeq;
        broadcastToRoom(room, {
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
          // Allow regrowth/repair reset ONLY when incoming explicitly sets depleted=false and dmg===0
          const isExplicitRegrowOrRepair =
            !cleanDelta.depleted && reqDmg === 0 && (cleanDelta.kind === 'structure' || cleanDelta.hp > 0);
          if (existing.depleted && !isExplicitRegrowOrRepair) {
            // Node already depleted by another captain: reflect canonical winner back to requester
            safeSendWs(ws, JSON.stringify({ type: 'world_entity_delta', delta: existing }));
            return;
          }
        }

        const seq = ++room.entitySeq;
        cleanDelta.seq = seq;

        if (reqDmg > 0) {
          const baseHp = existing && !existing.depleted ? existing.hp : cleanDelta.maxHp;
          const nextHp = Math.max(0, baseHp - reqDmg);
          cleanDelta.hp = nextHp;
          cleanDelta.depleted = nextHp <= 0;
          if (cleanDelta.depleted) {
            cleanDelta.winnerId = currentPlayer.id;
          }
        } else if (cleanDelta.depleted) {
          cleanDelta.winnerId = existing?.winnerId || currentPlayer.id;
        } else if (cleanDelta.kind === 'structure' && existing) {
          cleanDelta.clanId = cleanDelta.clanId || existing.clanId;
          cleanDelta.customName = cleanDelta.customName || existing.customName;
        }

        if (
          !room.worldEntityDeltas.has(cleanDelta.id) &&
          room.worldEntityDeltas.size >= MAX_ENTITY_DELTAS_PER_ROOM
        ) {
          const firstKey = room.worldEntityDeltas.keys().next().value;
          if (firstKey) room.worldEntityDeltas.delete(firstKey);
        }
        room.worldEntityDeltas.set(cleanDelta.id, cleanDelta);
        room.lastActiveAt = now;
        // Broadcast to ALL (including requester when dmg/winnerId arbitration applies) so client & peers converge on canonical seq/winnerId
        broadcastToRoom(room, { type: 'world_entity_delta', delta: cleanDelta });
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
            if (deadRec) existingFeedback.push(deadRec);
            else existingFeedback.push({ ...cleanEn, hp: 0, alive: false });
            continue;
          }
          const existing = room.roomEnemies.get(cleanEn.syncId);
          if (existing) {
            if (existing.alive && !findOnlinePlayerById(room, existing.ownerId)) {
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

        if (existingFeedback.length > 0 && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'room_enemies_sync', enemies: existingFeedback }));
        }
        if (newlyAdded.length > 0) {
          room.lastActiveAt = now;
          broadcastToRoom(room, { type: 'room_enemies_sync', enemies: newlyAdded }, ws);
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
            broadcastToRoom(room, { type: 'room_enemies_sync', enemies: [seeded] }, ws);
          }
        }
        if (!en || !en.alive) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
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
          }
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
          broadcastToRoom(room, {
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
          broadcastToRoom(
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
          const curOwner = findOnlinePlayerById(room, en.ownerId);
          if (curOwner && curOwner.id !== currentPlayer.id) {
            const ownerD2 = (curOwner.x - en.x) ** 2 + (curOwner.y - en.y) ** 2;
            const senderD2 = (currentPlayer.x - en.x) ** 2 + (currentPlayer.y - en.y) ** 2;
            const staleOwner = now - en.updatedAt > 1200;
            if (!staleOwner && ownerD2 <= 1800 * 1800 && senderD2 + 120 * 120 >= ownerD2) {
              continue;
            }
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
          broadcastToRoom(room, { type: 'room_enemies_pos', enemies: validUpdates }, ws);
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
            if (deadRec) existingFeedback.push(deadRec);
            else existingFeedback.push({ ...cleanAn, hp: 0, alive: false });
            continue;
          }
          const existing = room.roomAnimals.get(cleanAn.syncId);
          if (existing) {
            if (existing.alive && !findOnlinePlayerById(room, existing.ownerId)) {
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

        if (existingFeedback.length > 0 && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'room_animals_sync', animals: existingFeedback }));
        }
        if (newlyAdded.length > 0) {
          room.lastActiveAt = now;
          broadcastToRoom(room, { type: 'room_animals_sync', animals: newlyAdded }, ws);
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
            broadcastToRoom(room, { type: 'room_animals_sync', animals: [seeded] }, ws);
          }
        }
        if (!an || !an.alive) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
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
          }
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
          broadcastToRoom(room, {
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
          broadcastToRoom(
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
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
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
          }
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
        broadcastToRoom(room, {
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
          const curOwner = findOnlinePlayerById(room, an.ownerId);
          if (curOwner && curOwner.id !== currentPlayer.id) {
            const ownerD2 = (curOwner.x - an.x) ** 2 + (curOwner.y - an.y) ** 2;
            const senderD2 = (currentPlayer.x - an.x) ** 2 + (currentPlayer.y - an.y) ** 2;
            const staleOwner = now - an.updatedAt > 1200;
            if (!staleOwner && ownerD2 <= 1650 * 1650 && senderD2 + 100 * 100 >= ownerD2) {
              continue;
            }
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
          broadcastToRoom(room, { type: 'room_animals_pos', animals: validUpdates }, ws);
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

        const leaderId = getRoomBotLeaderId(room) || currentPlayer.id;
        if (room.roomBots.size > 0 && currentPlayer.id !== leaderId) {
          return;
        }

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
          broadcastToRoom(room, { type: 'room_bots_sync', bots: nextList, leaderId }, ws);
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
        broadcastToRoom(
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
          if (prevEntry && cleanEntry.seq < prevEntry.seq) {
            continue;
          }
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
          broadcastToRoom(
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
        if (
          !wsActionLimiter.allowAction(
            `chat:${meta.playerId}`,
            { limit: 6, windowMs: 10_000, cooldownMs: 900 },
            now
          )
        ) {
          safeSendWs(
            ws,
            JSON.stringify({ type: 'room_error', error: 'Espera un momento entre mensajes.' })
          );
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
        broadcastToRoom(room, { type: 'chat', message: chatMsg });
        roleplayStore.markDirty();
      }
    });

    ws.on('close', () => {
      cleanupWsClient(ws);
    });

    ws.on('error', () => {
      cleanupWsClient(ws);
    });
  });

  const wsHeartbeatTimer = setInterval(() => {
    for (const client of roomWss.clients) {
      const meta = socketMetaMap.get(client);
      if (meta && !meta.alive) {
        cleanupWsClient(client);
        client.terminate();
        continue;
      }
      if (meta) meta.alive = false;
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    }
  }, 25_000);
  const roomWorldClockTimer = setInterval(() => {
    const now = Date.now();
    for (const [roomId, rm] of rooms.entries()) {
      if (rm.clients.size === 0) continue;
      const { weatherChanged, dayChanged } = advanceRoomWorldClock(rm, now);
      const respawnedEnemies = pruneRoomEnemies(rm, now);
      for (const en of respawnedEnemies) {
        broadcastToRoom(rm, {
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
        broadcastToRoom(rm, {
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
      const lastSent = roomLastClockSentAt.get(roomId) || 0;
      if (weatherChanged || dayChanged || now - lastSent >= 3500) {
        roomLastClockSentAt.set(roomId, now);
        broadcastToRoom(rm, {
          type: 'room_world_clock',
          ...buildRoomWorldClockPayload(rm, now),
        });
      }
    }
  }, 2000);
  const roomMaintenanceTimer = setInterval(() => {
    const now = Date.now();
    wsActionLimiter.prune(now);
    httpLimiter.prune(now);
    if (pruneInactiveRooms()) {
      roleplayStore.markDirty();
    }
  }, 45_000);
  roomWss.on('close', () => {
    clearInterval(wsHeartbeatTimer);
    clearInterval(roomWorldClockTimer);
    clearInterval(roomMaintenanceTimer);
  });

  const handleGracefulShutdown = () => {
    roleplayStore.flushSync();
    flushScheduledJsonWritesSync();
    process.exit(0);
  };
  process.once('SIGINT', handleGracefulShutdown);
  process.once('SIGTERM', handleGracefulShutdown);

  // Route only /ws/rooms WebSocket upgrades here; leave Vite HMR upgrades untouched
  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const host = request.headers.host || 'localhost';
      const reqUrl = new URL(request.url || '/', `http://${host}`);
      if (reqUrl.pathname === '/ws/rooms' || reqUrl.pathname === '/ws') {
        if (roomWss.clients.size >= MAX_TOTAL_WS_CLIENTS) {
          socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
          socket.destroy();
          return;
        }
        const ip = getClientIp(request as unknown as Request);
        if ((wsIpCounts.get(ip) || 0) >= MAX_WS_CLIENTS_PER_IP) {
          socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
          socket.destroy();
          return;
        }
        roomWss.handleUpgrade(request, socket, head, (ws) => {
          roomWss.emit('connection', ws, request);
        });
      }
    } catch {
      // ignore malformed upgrade URLs
    }
  });

  // =========================================================================
  // USER ACCOUNTS & CLOUD SAVE SYNC (with mandatory Account Deletion)
  // =========================================================================

  app.post('/api/auth/register', authRegisterLimiter, (req: Request, res: Response) => {
    const body = isPlainObject(req.body) ? req.body : {};
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const captainName = cleanText(body.captainName, 24, username.slice(0, 24) || 'Lufro D. Marea');
    const country = cleanText(body.country, 8, 'CO').toUpperCase();
    const requestedProfileId = isValidId(body.playerProfileId, 3, 24) ? body.playerProfileId : '';

    if (username.length < 3 || username.length > 24 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
      res.status(400).json({
        error: 'El usuario debe tener entre 3 y 24 caracteres (letras, números, _ . -).',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'La contraseña debe tener entre 6 y 128 caracteres.' });
      return;
    }

    const lower = username.toLowerCase();
    if (accountRecords.some((a) => a.usernameLower === lower)) {
      res.status(409).json({ error: 'Ese nombre de usuario ya está registrado.' });
      return;
    }

    let initialCloudSave: Record<string, unknown> | null = null;
    if (body.initialSave !== undefined && body.initialSave !== null) {
      const validated = validateCloudSavePayload(body.initialSave);
      if (validated.ok) {
        initialCloudSave = validated.data;
      }
    }

    const { salt, hash } = hashPassword(password);
    const now = Date.now();
    const account: AccountRecord = {
      id: `acc_${crypto.randomBytes(6).toString('hex')}`,
      username,
      usernameLower: lower,
      passwordSalt: salt,
      passwordHash: hash,
      playerProfileId:
        requestedProfileId || `MM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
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

    accountRecords.push(account);
    scheduleJsonArrayAtomic(ACCOUNTS_FILE, () => accountRecords);

    pruneSessions(now);
    const token = crypto.randomBytes(24).toString('hex');
    sessionRecords.push({
      token,
      accountId: account.id,
      createdAt: now,
      expiresAt: now + 30 * 24 * 60 * 60 * 1000,
    });
    scheduleJsonArrayAtomic(SESSIONS_FILE, () => sessionRecords);

    res.status(201).json({
      token,
      account: sanitizeAccount(account),
      cloudSave: account.cloudSave,
    });
  });

  app.post('/api/auth/login', authLoginLimiter, (req: Request, res: Response) => {
    const body = isPlainObject(req.body) ? req.body : {};
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    const account = accountRecords.find((a) => a.usernameLower === username);
    if (!account || !verifyPassword(password, account.passwordSalt, account.passwordHash)) {
      res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
      return;
    }

    const now = Date.now();
    pruneSessions(now);
    const token = crypto.randomBytes(24).toString('hex');
    sessionRecords.push({
      token,
      accountId: account.id,
      createdAt: now,
      expiresAt: now + 30 * 24 * 60 * 60 * 1000,
    });
    scheduleJsonArrayAtomic(SESSIONS_FILE, () => sessionRecords);

    res.json({
      token,
      account: sanitizeAccount(account),
      cloudSave: account.cloudSave,
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      sessionRecords = sessionRecords.filter((s) => s.token !== token);
      scheduleJsonArrayAtomic(SESSIONS_FILE, () => sessionRecords);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const account = getAuthenticatedAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Sesión no válida o expirada.' });
      return;
    }
    const includeSave = req.query.includeSave === '1';
    res.json({
      account: sanitizeAccount(account),
      cloudSave: includeSave ? account.cloudSave : undefined,
    });
  });

  app.put('/api/auth/profile', (req: Request, res: Response) => {
    const account = getAuthenticatedAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Inicia sesión primero.' });
      return;
    }
    const body = isPlainObject(req.body) ? req.body : {};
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
    scheduleJsonArrayAtomic(ACCOUNTS_FILE, () => accountRecords);
    res.json({ account: sanitizeAccount(account) });
  });

  app.post('/api/auth/save-cloud', cloudSaveLimiter, (req: Request, res: Response) => {
    const account = getAuthenticatedAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Inicia sesión para guardar en la nube.' });
      return;
    }
    const validated = validateCloudSavePayload(req.body?.saveData);
    if (validated.ok === false) {
      res.status(400).json({ error: validated.error });
      return;
    }
    account.cloudSave = validated.data;
    account.cloudSavedAt = Date.now();
    account.updatedAt = account.cloudSavedAt;
    scheduleJsonArrayAtomic(ACCOUNTS_FILE, () => accountRecords);
    res.json({ ok: true, cloudSavedAt: account.cloudSavedAt, account: sanitizeAccount(account) });
  });

  app.get('/api/auth/load-cloud', (req: Request, res: Response) => {
    const account = getAuthenticatedAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Inicia sesión para cargar tu partida en la nube.' });
      return;
    }
    if (!account.cloudSave) {
      res.status(404).json({ error: 'Aún no tienes una partida guardada en la nube.' });
      return;
    }
    res.json({
      ok: true,
      cloudSavedAt: account.cloudSavedAt,
      saveData: account.cloudSave,
    });
  });

  app.delete('/api/auth/account', (req: Request, res: Response) => {
    const account = getAuthenticatedAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Inicia sesión para eliminar tu cuenta.' });
      return;
    }

    const accId = account.id;
    const profId = account.playerProfileId;
    accountRecords = accountRecords.filter((a) => a.id !== accId);
    sessionRecords = sessionRecords.filter((s) => s.accountId !== accId);
    leaderboardRecords = leaderboardRecords.filter((r) => r.id !== profId);

    scheduleJsonArrayAtomic(ACCOUNTS_FILE, () => accountRecords);
    scheduleJsonArrayAtomic(SESSIONS_FILE, () => sessionRecords);
    scheduleJsonArrayAtomic(LEADERBOARD_FILE, () => leaderboardRecords);

    res.json({ ok: true, deletedAccountId: accId });
  });

  // =========================================================================
  // WORLD LEADERBOARD (with Achievements, Titles & Animated Flame Tiers)
  // =========================================================================

  function getDynamicSeaRoleLabel(indexZeroBased: number): string {
    if (indexZeroBased === 0) return 'Rey Pirata';
    if (indexZeroBased >= 1 && indexZeroBased <= 4) return 'Emperador del Mar';
    if (indexZeroBased >= 5 && indexZeroBased <= 11) return 'Guerrero del Mar';
    if (indexZeroBased >= 12 && indexZeroBased <= 21) return 'Supernova';
    return 'Pirata Novato';
  }

  function buildBotLeaderboardEntries(now: number) {
    const botSeeds = [
      // #1 Rey Pirata + #2-#5 Emperadores del Mar (máximo 4)
      { id: 'BOT-NEWG', name: 'Barbablanca Newg', country: 'NO', clanTag: 'MARE', titleName: 'Hombre Más Fuerte del Mar', shipClass: 'Moby Dick', role: 'Rey Pirata', score: 25400, bounty: 5046000000, level: 68, ach: 20, tCount: 11, flame: 3 },
      { id: 'BOT-KAIDOO', name: 'Kaidoo Bestia', country: 'JP', clanTag: 'BEST', titleName: 'Rey de las Bestias', shipClass: 'Acorazado Oniga', role: 'Emperador del Mar', score: 23800, bounty: 4611100000, level: 65, ach: 16, tCount: 8, flame: 2 },
      { id: 'BOT-LINLIN', name: 'Linlin Mamá', country: 'FR', clanTag: 'TOTT', titleName: 'Emperatriz de Totto', shipClass: 'Reina Mama Chant', role: 'Emperador del Mar', score: 22100, bounty: 4388000000, level: 63, ach: 15, tCount: 8, flame: 2 },
      { id: 'BOT-SHANKOR', name: 'Shankor Pelirrojo', country: 'IE', clanTag: 'ROJO', titleName: 'Pelirrojo del Haki', shipClass: 'Fuerza Roja', role: 'Emperador del Mar', score: 21500, bounty: 4048900000, level: 62, ach: 17, tCount: 9, flame: 2 },
      { id: 'BOT-TEACHO', name: 'Teacho Barbanegra', country: 'BR', clanTag: 'OSCU', titleName: 'Almirante del Vórtice', shipClass: 'Sable de Xebec', role: 'Emperador del Mar', score: 19900, bounty: 3996000000, level: 60, ach: 15, tCount: 7, flame: 2 },
      // #6-#12 Guerreros del Mar (7)
      { id: 'BOT-HALCON', name: 'Drakol Ojo de Halcón', country: 'ES', clanTag: 'FILO', titleName: 'Espadachín del Trono Negro', shipClass: 'Ataúd Escarlata', role: 'Guerrero del Mar', score: 18600, bounty: 3590000000, level: 57, ach: 14, tCount: 7, flame: 2 },
      { id: 'BOT-ARENA', name: 'Kroko Dunas', country: 'EG', clanTag: 'BARO', titleName: 'Señor de las Dunas', shipClass: 'Baroque Arena', role: 'Guerrero del Mar', score: 17900, bounty: 1965000000, level: 55, ach: 14, tCount: 7, flame: 1 },
      { id: 'BOT-HILO', name: 'Flamingor Rosa', country: 'ES', clanTag: 'DONQ', titleName: 'Soberano de los Hilos', shipClass: 'Numancia Flamingo', role: 'Guerrero del Mar', score: 17300, bounty: 1840000000, level: 54, ach: 13, tCount: 6, flame: 1 },
      { id: 'BOT-SERPI', name: 'Kujara Amazona', country: 'GR', clanTag: 'KUJA', titleName: 'Emperatriz Serpiente', shipClass: 'Perfume Yuda', role: 'Guerrero del Mar', score: 16800, bounty: 1659000000, level: 53, ach: 13, tCount: 6, flame: 1 },
      { id: 'BOT-OSO', name: 'Kumaro Garra', country: 'CH', clanTag: 'PAW', titleName: 'Coloso Silencioso', shipClass: 'Bastión Zarpa', role: 'Guerrero del Mar', score: 16200, bounty: 1396000000, level: 51, ach: 12, tCount: 6, flame: 1 },
      { id: 'BOT-SOMBRA', name: 'Morián Espectro', country: 'RO', clanTag: 'BRUM', titleName: 'Amo de la Niebla', shipClass: 'Corteza Sombría', role: 'Guerrero del Mar', score: 15700, bounty: 1120000000, level: 50, ach: 12, tCount: 6, flame: 1 },
      { id: 'BOT-WEEVLO', name: 'Weevlo Bisento', country: 'PL', clanTag: 'ALAB', titleName: 'Lanza Errante', shipClass: 'Filo Blanco', role: 'Guerrero del Mar', score: 15100, bounty: 980000000, level: 49, ach: 12, tCount: 6, flame: 1 },
      // #13-#22 Supernovas (máximo 10)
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
      // #23+ Pirata Novato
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

  app.get('/api/leaderboard', (_req, res) => {
    const now = Date.now();
    const realIds = new Set(leaderboardRecords.map((r) => r.id));
    const bots = buildBotLeaderboardEntries(now).filter((b) => !realIds.has(b.id));
    const enriched = [...leaderboardRecords
      .map((entry) => ({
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
      })), ...bots]
      .sort((a, b) => {
        if (b.maxScore !== a.maxScore) return b.maxScore - a.maxScore;
        return b.lastSeen - a.lastSeen;
      })
      .slice(0, 100)
      .map((row, idx) => ({
        ...row,
        botRoleLabel: 'isBot' in row && row.isBot ? getDynamicSeaRoleLabel(idx) : undefined,
      }));

    res.json({ players: enriched, serverTime: now });
  });

  app.post('/api/leaderboard/sync', leaderboardSyncLimiter, (req, res) => {
    const clean = sanitizeLeaderboardSyncInput(req.body);
    if (!clean) {
      res.status(400).json({ error: 'ID de jugador inválido o reservado.' });
      return;
    }

    const now = Date.now();
    const {
      id,
      name,
      country,
      incomingMax,
      currentScore,
      dayCount,
      level,
      bounty,
      clanTag,
      titleName,
      shipClass,
      kills,
      islandsVisited,
      donorUnlocked,
      achievementsCount,
      titlesCount,
      unlockedAchievementsPreview,
      unlockedTitlesPreview,
    } = clean;

    const idx = leaderboardRecords.findIndex((r) => r.id === id);
    if (idx >= 0) {
      const prev = leaderboardRecords[idx];
      const maxScore = Math.max(prev.maxScore, incomingMax, currentScore);
      const maxAch = Math.max(prev.achievementsCount || 0, achievementsCount);
      const maxDonor = Boolean(prev.donorUnlocked || donorUnlocked);
      leaderboardRecords[idx] = {
        id,
        name,
        country,
        maxScore,
        currentScore,
        dayCount,
        level,
        bounty,
        clanTag,
        titleName,
        shipClass,
        kills: Math.max(prev.kills || 0, kills),
        islandsVisited: Math.max(prev.islandsVisited || 0, islandsVisited),
        donorUnlocked: maxDonor,
        achievementsCount: maxAch,
        titlesCount: Math.max(prev.titlesCount || 1, titlesCount),
        unlockedAchievementsPreview:
          unlockedAchievementsPreview.length > 0
            ? unlockedAchievementsPreview
            : prev.unlockedAchievementsPreview || [],
        unlockedTitlesPreview:
          unlockedTitlesPreview.length > 0
            ? unlockedTitlesPreview
            : prev.unlockedTitlesPreview || [],
        flameTier: computeFlameTier({
          achievementsCount: maxAch,
          maxScore,
          donorUnlocked: maxDonor,
        }),
        lastSeen: now,
      };
    } else {
      const maxScore = Math.max(incomingMax, currentScore);
      leaderboardRecords.push({
        id,
        name,
        country,
        maxScore,
        currentScore,
        dayCount,
        level,
        bounty,
        clanTag,
        titleName,
        shipClass,
        kills,
        islandsVisited,
        donorUnlocked,
        achievementsCount,
        titlesCount,
        unlockedAchievementsPreview,
        unlockedTitlesPreview,
        flameTier: computeFlameTier({
          achievementsCount,
          maxScore,
          donorUnlocked,
        }),
        lastSeen: now,
      });
    }

    scheduleJsonArrayAtomic(LEADERBOARD_FILE, () => leaderboardRecords);

    const realIds = new Set(leaderboardRecords.map((r) => r.id));
    const bots = buildBotLeaderboardEntries(now).filter((b) => !realIds.has(b.id));
    const enriched = [...leaderboardRecords
      .map((entry) => ({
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
      })), ...bots]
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

    res.json({ players: enriched, serverTime: now });
  });

  // =========================================================================
  // BRE-B (@3155552964) PAYMENTS, REVIEW QUEUE & DEVELOPER VERIFICATION
  // =========================================================================

  function verifyDeveloperPasskey(rawPasskey: string): boolean {
    const normalized = rawPasskey.trim().replace(/\s+/g, ' ').toUpperCase();
    if (!normalized) return false;
    const envOverride = (process.env.DEV_VERIFY_PASSKEY || '').trim().replace(/\s+/g, ' ').toUpperCase();
    if (envOverride) {
      const a = crypto.createHash('sha256').update(normalized).digest();
      const b = crypto.createHash('sha256').update(envOverride).digest();
      return crypto.timingSafeEqual(a, b);
    }
    const derived = crypto.scryptSync(normalized, DEV_SCRYPT_SALT, 32);
    const expected = Buffer.from(DEV_SCRYPT_DIGEST_HEX, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  function getAuthenticatedDevToken(req: Request): string | null {
    const token = extractBearerToken(req);
    if (!token) return null;
    const exp = devVerifyTokens.get(token);
    if (!exp || exp < Date.now()) {
      if (exp) devVerifyTokens.delete(token);
      return null;
    }
    return token;
  }

  function computeTotalCop(): number {
    return donationRecords.reduce((acc, d) => {
      if (typeof d.amountCop === 'number' && Number.isFinite(d.amountCop)) {
        return acc + d.amountCop;
      }
      return acc;
    }, 0);
  }

  function buildDonationsPayload(playerProfileId?: string) {
    const sorted = [...donationRecords].sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
    const myRequests = playerProfileId
      ? brebRequestRecords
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
      totalCop: computeTotalCop(),
      supporterCount: donationRecords.length,
    };
  }

  app.get('/api/breb/config', (req, res) => {
    const rawId = typeof req.query.playerProfileId === 'string' ? req.query.playerProfileId : '';
    const playerProfileId = isValidId(rawId, 2, 32) ? rawId : '';
    res.json(buildDonationsPayload(playerProfileId || undefined));
  });

  app.get('/api/donations', (req, res) => {
    const rawId = typeof req.query.playerProfileId === 'string' ? req.query.playerProfileId : '';
    const playerProfileId = isValidId(rawId, 2, 32) ? rawId : '';
    res.json(buildDonationsPayload(playerProfileId || undefined));
  });

  app.post('/api/breb/submit', brebSubmitLimiter, (req, res) => {
    const body = isPlainObject(req.body) ? req.body : {};
    const donorName = cleanText(body.donorName, 36, 'Capitán Solidario');
    const playerProfileId = isValidId(body.playerProfileId, 2, 32) ? body.playerProfileId : 'anon_player';
    const purpose: 'donation' | 'extra_life' =
      body.purpose === 'extra_life' ? 'extra_life' : 'donation';
    const reference = cleanText(body.reference, 64, '');
    const message = cleanText(body.message, 140, '');
    const defaultAmount = purpose === 'extra_life' ? 1000 : 20000;
    const amountCop = clampInt(body.amountCop, 1000, 50_000_000, defaultAmount);

    if (reference.length < 4) {
      res.status(400).json({
        error: 'Ingresa la referencia o comprobante del pago realizado por Bre-B (mínimo 4 caracteres).',
      });
      return;
    }

    const refLower = reference.toLowerCase();
    const duplicate = brebRequestRecords.find(
      (r) => r.reference.trim().toLowerCase() === refLower && r.status !== 'rejected'
    );
    if (duplicate) {
      res.status(409).json({
        error: 'Esa referencia Bre-B ya fue registrada y está en revisión o aprobada.',
      });
      return;
    }

    const now = Date.now();
    const code = `BREB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const record: BrebPaymentRequestRecord = {
      id: `breb_${now}_${crypto.randomBytes(3).toString('hex')}`,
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

    brebRequestRecords.unshift(record);
    brebRequestRecords = brebRequestRecords.slice(0, 400);
    scheduleJsonArrayAtomic(BREB_REQUESTS_FILE, () => brebRequestRecords);

    res.status(201).json({
      ok: true,
      request: record,
      ...buildDonationsPayload(playerProfileId),
    });
  });

  app.post('/api/breb/claim-approved', (req, res) => {
    const body = isPlainObject(req.body) ? req.body : {};
    const playerProfileId = cleanText(body.playerProfileId, 32, '');
    const requestId = cleanText(body.requestId, 48, '');

    if (!playerProfileId) {
      res.status(400).json({ error: 'playerProfileId requerido.' });
      return;
    }

    const claimable = brebRequestRecords.filter(
      (r) =>
        r.playerProfileId === playerProfileId &&
        r.status === 'approved' &&
        !r.claimedByClient &&
        (!requestId || r.id === requestId)
    );

    if (claimable.length === 0) {
      res.json({
        ok: true,
        claimedCount: 0,
        mergedRewards: null,
        extraLivesGranted: 0,
        donationRewardGranted: false,
        ...buildDonationsPayload(playerProfileId),
      });
      return;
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

    scheduleJsonArrayAtomic(BREB_REQUESTS_FILE, () => brebRequestRecords);
    res.json({
      ok: true,
      claimedCount: claimable.length,
      mergedRewards: merged,
      extraLivesGranted,
      donationRewardGranted,
      lastDonorName: claimable[0].donorName,
      lastAmountCop: claimable[0].amountCop,
      ...buildDonationsPayload(playerProfileId),
    });
  });

  app.post('/api/dev/breb/auth', devAuthLimiter, (req, res) => {
    const passkey = typeof req.body?.passkey === 'string' ? req.body.passkey : '';
    if (!verifyDeveloperPasskey(passkey)) {
      res.status(401).json({ error: 'Clave de desarrollador incorrecta.' });
      return;
    }
    const now = Date.now();
    pruneDevTokens(now);
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = now + 4 * 60 * 60 * 1000;
    devVerifyTokens.set(token, expiresAt);
    res.json({ ok: true, devToken: token, expiresAt });
  });

  app.get('/api/dev/breb/requests', (req, res) => {
    if (!getAuthenticatedDevToken(req)) {
      res.status(401).json({ error: 'Sesión de desarrollador no autorizada.' });
      return;
    }
    const sorted = [...brebRequestRecords].sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return b.createdAt - a.createdAt;
    });
    res.json({ ok: true, requests: sorted.slice(0, 120) });
  });

  app.post('/api/dev/breb/decide', (req, res) => {
    if (!getAuthenticatedDevToken(req)) {
      res.status(401).json({ error: 'Sesión de desarrollador no autorizada.' });
      return;
    }
    const body = isPlainObject(req.body) ? req.body : {};
    const requestId = cleanText(body.requestId, 48, '');
    const decision: 'approve' | 'reject' = body.decision === 'reject' ? 'reject' : 'approve';
    const grantExtraLife = decision === 'approve' && Boolean(body.grantExtraLife);
    const grantDonationRewards = decision === 'approve' && Boolean(body.grantDonationRewards);
    const decisionNote = cleanText(body.note, 120, '');

    const rec = brebRequestRecords.find((r) => r.id === requestId);
    if (!rec) {
      res.status(404).json({ error: 'Solicitud Bre-B no encontrada.' });
      return;
    }

    const now = Date.now();
    rec.reviewedAt = now;
    rec.decisionNote = decisionNote || undefined;

    if (decision === 'reject') {
      rec.status = 'rejected';
      rec.grantExtraLife = false;
      rec.grantDonationRewards = false;
      rec.rewards = null;
      scheduleJsonArrayAtomic(BREB_REQUESTS_FILE, () => brebRequestRecords);
      res.json({ ok: true, request: rec });
      return;
    }

    rec.status = 'approved';
    rec.grantExtraLife = grantExtraLife;
    rec.grantDonationRewards = grantDonationRewards;
    const rewardPayload: BrebRewardPayload = {};
    if (grantExtraLife) {
      rewardPayload.extraLives = 1;
    }
    if (grantDonationRewards) {
      rewardPayload.donorUnlock = true;
      rewardPayload.oro = 45;
      rewardPayload.tit = 12;
      rewardPayload.frag_epico = 2;
      rewardPayload.frag_legendario = 1;
    }
    rec.rewards = rewardPayload;
    scheduleJsonArrayAtomic(BREB_REQUESTS_FILE, () => brebRequestRecords);

    const existingDonation = donationRecords.find(
      (d) => d.reference.trim().toLowerCase() === rec.reference.trim().toLowerCase()
    );
    if (!existingDonation && (grantExtraLife || grantDonationRewards)) {
      donationRecords.unshift({
        id: `don_${now}_${crypto.randomBytes(2).toString('hex')}`,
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
      donationRecords = donationRecords.slice(0, 200);
      scheduleJsonArrayAtomic(DONATIONS_FILE, () => donationRecords);
    }

    res.json({ ok: true, request: rec });
  });

  // =========================================================================
  // FAST & COMPLETE AI CONVERSATIONS & AI NEWSPAPER
  // =========================================================================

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

  async function generateJsonWithFallback(
    ai: InstanceType<typeof GoogleGenAI>,
    contents: string,
    config: {
      maxOutputTokens?: number;
      systemInstruction: string;
      responseMimeType: string;
      responseSchema: unknown;
      thinkingConfig?: { thinkingLevel: ThinkingLevel };
    }
  ) {
    const { maxOutputTokens: _ignoredMax, ...primaryConfig } = config;
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: primaryConfig as never,
        });
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : '';
        if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
          throw err;
        }
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 450));
        }
      }
    }

    const { thinkingConfig: _tc, ...liteConfig } = primaryConfig;
    try {
      return await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents,
        config: liteConfig as never,
      });
    } catch {
      throw lastError instanceof Error ? lastError : new Error('Error al contactar con Gemini AI');
    }
  }

  app.post('/api/ai/npc-chat', aiLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY no configurada en Settings > Secrets.',
        code: 'NO_API_KEY',
      });
      return;
    }

    const {
      npcId,
      npcName,
      npcRole,
      npcMood,
      npcAffinity,
      playerName,
      thirst,
      hunger,
      mentalHealth,
      mood,
      inventorySummary,
      newspaperHeadline,
      dayCount,
      weather,
      dangerousWater,
      nearLeviathan,
      islandCulture,
      islandName,
      transcript,
      playerMessage,
      vegaAffinity100,
      vegaMarried,
    } = sanitizeAiNpcChatInput(req.body);

    const CREW_STYLE_HINTS: Record<string, string> = {
      vega: 'Género: Mujer (usa femenino: lista, segura, cansada, esposa). Personalidad: sarcástica pero muy leal y disciplinada como navegante de cubierta.',
      pipo: 'Género: Hombre (usa masculino: listo, nervioso, ingenioso). Personalidad: Usopo ("Nariz de Pólvora"), dramático, fanfarrón ("¡mis 8.000 seguidores!"), nervioso ante monstruos pero ingenioso con tirachinas y pólvora.',
      beto: 'Género: Hombre (usa masculino). Personalidad: Sanjo ("Pierna Negra"), cocinero caballeroso apasionado por los guisos calientes, ingredientes frescos y sus patadas de fuego.',
      kiko: 'Género: Hombre (usa masculino). Personalidad: Franko ("Casco de Hierro"), carpintero cibernético entusiasta y ruidoso ("¡SÚPER!"), obsesionado con remaches, cañones y Árbol de Adán.',
      nerea: 'Género: Mujer (usa femenino: lista, atenta, segura). Personalidad: Nani ("Ladera del Clima"), cartógrafa astuta, pragmática y amante del oro, rutas seguras y lectura climática.',
      morgana: 'Género: Hombre (usa masculino: serio, terco, dormido). Personalidad: Zoru ("Cazador de Reyes del Mar"), espadachín serio de tres sables, tenaz, ama las siestas y jura que "la isla giró" si se desorienta.',
      choppo: 'Género: Hombre (usa masculino: tierno, listo). Personalidad: Choppo ("Médico del Alba"), médico tierno y entusiasta ("¡no me halagues, idiota!"), experto en hierbas y usuario de Fruta.',
      robina: 'Género: Mujer (usa femenino: serena, culta, lista). Personalidad: Robina ("Cronista Abisal"), arqueóloga serena, culta e irónica que descifra monolitos del Siglo Vacío y vigila al Gobierno Mundial.',
      broko: 'Género: Hombre (usa masculino). Personalidad: Broko ("Alma de Huesos"), esqueleto músico caballeroso ("¡Yohohoho!"), bromea con que no tiene piel ni corazón y toca el violín.',
      jinbo: 'Género: Hombre (usa masculino). Personalidad: Jinbo ("Timón de Marea"), timonel honorable, sabio y protector frente a tormentas y caídas al mar.',
      aldeano: 'Género: Hombre (usa masculino). Personalidad: habitante costeño práctico y agradecido por el comercio y defensa de la isla.',
    };
    const personaHint = CREW_STYLE_HINTS[npcId] || 'Personalidad: compañero naval expresivo y fiel a su rol.';

    const recentTurns = transcript.slice(-4);
    const transcriptText = recentTurns.map((t) => `${t.name}: ${t.text}`).join('\n');

    const cultureNote = islandCulture
      ? `Isla actual: ${islandName || 'Isla'} (Cultura: ${islandCulture}).`
      : 'Navegando en mar abierto.';

    const vegaSecretInstruction = vegaMarried
      ? `IMPORTANTE: Eres esposa del capitán y SIEMPRE lo llamas con cariño "Amorcito Hermoso". Estás orgullosa de protegerlo en altamar.`
      : vegaAffinity100
        ? `SECRETO DE 100% AFINIDAD: Sientes amor profundo y reservado por el capitán. Si te declara su amor, coquetea en serio o propone matrimonio, acéptalo emocionada llamándolo "Amorcito Hermoso" y devuelve triggersVegaMarriage: true.`
        : `No insinúes romance ni matrimonio.`;

    const askedAboutSupplies =
      /(inventar|bodega|almac|recurso|suministr|provision|material|madera|chatarra|hierro|titanio|cristal|tecnolog|fragment|oro|comida|guiso|agua|hambre|sed|pez|peces|vegetal|verdura|racion|ración|adán|adan)/i.test(
        playerMessage || ''
      );

    const prompt = [
      `NPC: ${npcName} (${npcRole}), ánimo ${npcMood}, afinidad ${npcAffinity}/100. ${personaHint} ${vegaSecretInstruction}`,
      `Jugador ${playerName}: Sed ${thirst}%, Hambre ${hunger}%, Mente ${mentalHealth}% (${mood}).`,
      inventorySummary
        ? askedAboutSupplies
          ? `INVENTARIO REAL DEL BARCO Y BODEGAS (el jugador preguntó por esto): ${inventorySummary}. Cita cifras reales exactas y nunca inventes escasez.`
          : `DATO INTERNO DE REFERENCIA (NO lo recites): ${inventorySummary}. PROHIBIDO enumerar o recitar recursos/bodega/oro/guisos si el jugador no preguntó por ellos.`
        : '',
      newspaperHeadline ? `Último titular marítimo: "${newspaperHeadline}" (menciónalo solo si viene al tema).` : '',
      `Mundo: Día ${dayCount}, clima ${weather}, aguas peligrosas ${dangerousWater ? 'sí' : 'no'}, Rey del Mar ${nearLeviathan ? 'cerca' : 'lejos'}. ${cultureNote}`,
      transcriptText ? `Últimos turnos del hilo (mantén continuidad):\n${transcriptText}` : 'Inicio de charla.',
      playerMessage
        ? `ÚLTIMO MENSAJE DEL JUGADOR: "${playerMessage}". REGLA OBLIGATORIA: Tu PRIMERA oración debe responder directa y específicamente a esa pregunta o comentario siguiendo el hilo de los últimos turnos. NO recites inventario ni metas frases repetidas de relleno. Respeta estrictamente el género gramatical y relación/afinidad del personaje. Propón exactamente 4 nextChoices (toneKind: empatica, pragmatica, humor, soberbia) coherentes con ESTE MISMO tema.`
        : `Abre o continúa el tema de charla con carácter (1-2 frases), respetando el género del personaje y sin recitar inventario, y propón exactamente 4 nextChoices (toneKind: empatica, pragmatica, humor, soberbia) sobre el mismo tema.`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const response = await generateJsonWithFallback(ai, prompt, {
        maxOutputTokens: 2048,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Eres un personaje vivo en el mundo pirata marítimo "One Pice" (nombres propios originales). Responde siempre en español natural, directo y humano (1-2 frases por réplica). PRIORIDAD MÁXIMA: responde primero y directamente al último mensaje del jugador manteniendo el hilo de los últimos turnos, sin desviarte a temas no pedidos, sin frases genéricas repetidas y SIN recitar inventario/bodega salvo que el jugador pregunte específicamente por suministros o recursos. Respeta estrictamente el género gramatical (Mujer/Hombre), rol, afinidad y actitud, y devuelve 4 nextChoices ligadas al tema actual en JSON válido exacto.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            npcReply: { type: Type.STRING },
            npcNextMood: { type: Type.STRING },
            npcReason: { type: Type.STRING },
            affinityDelta: { type: Type.INTEGER },
            mentalDelta: { type: Type.INTEGER },
            outcomeNote: { type: Type.STRING },
            triggersVegaMarriage: { type: Type.BOOLEAN },
            nextChoices: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  toneKind: { type: Type.STRING },
                  toneLabel: { type: Type.STRING },
                  playerText: { type: Type.STRING },
                  affinityDelta: { type: Type.INTEGER },
                  mentalDelta: { type: Type.INTEGER },
                  outcomeNote: { type: Type.STRING },
                },
                required: [
                  'toneKind',
                  'toneLabel',
                  'playerText',
                  'affinityDelta',
                  'mentalDelta',
                  'outcomeNote',
                ],
              },
            },
          },
          required: [
            'npcReply',
            'npcNextMood',
            'npcReason',
            'affinityDelta',
            'mentalDelta',
            'outcomeNote',
            'nextChoices',
          ],
        },
      });

      const parsed = JSON.parse(extractJsonFromModelText(response.text, '{}'));
      res.json({ ok: true, data: parsed });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al contactar con Gemini AI';
      res.status(502).json({ error: message, code: 'AI_UPSTREAM_ERROR' });
    }
  });

  app.post('/api/ai/ambient-banter', aiLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY no configurada en Settings > Secrets.',
        code: 'NO_API_KEY',
      });
      return;
    }

    const { crewNames, dayCount, weather, dangerousWater, mood } = sanitizeAiAmbientInput(req.body);

    const prompt = `4 líneas breves (máx 15 palabras c/u) para (${crewNames}) en Día ${dayCount}, clima ${weather}, peligro: ${dangerousWater ? 'sí' : 'no'}, mente capitán: ${mood}.`;

    try {
      const response = await generateJsonWithFallback(ai, prompt, {
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Escribe 4 intervenciones cortas y humanas de la tripulación de One Pice en español.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              speaker: { type: Type.STRING },
              text: { type: Type.STRING },
            },
            required: ['speaker', 'text'],
          },
        },
      });

      const lines = JSON.parse(extractJsonFromModelText(response.text, '[]'));
      res.json({ ok: true, lines });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error generando ambiente IA';
      res.status(502).json({ error: message, code: 'AI_UPSTREAM_ERROR' });
    }
  });

  app.post('/api/ai/newspaper', aiLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY no configurada en Settings > Secrets.',
        code: 'NO_API_KEY',
      });
      return;
    }

    const {
      day,
      playerName,
      difficulty,
      shipClass,
      bounty,
      kills,
      islandsVisited,
      weather,
      warActive,
      swallowedCount,
      cultures,
      activeBountyName,
      recentEvents,
      marineThreat,
      marineLabel,
      worldGovDecree,
      ownedWeaponsCount,
      completedMissionsCount,
      discoveredMysteriesCount,
    } = sanitizeAiNewspaperInput(req.body);

    const eventsBlock =
      recentEvents.length > 0
        ? `EVENTOS REALES DEL MUNDO (worldEvents — ÚSALOS COMO BASE CONCRETA):\n- ${recentEvents.join('\n- ')}`
        : `BITÁCORA REAL: ${kills} bajas totales, ${islandsVisited} islas exploradas, ${ownedWeaponsCount} armas forjadas, ${completedMissionsCount} misiones completadas, ${discoveredMysteriesCount} monolitos/misterios hallados.`;

    const prompt = [
      `Redacta la edición del Día ${day} del Diario Económico y Marítimo "El Correo del Horizonte" al estilo épico de One Pice conectado estrictamente a los hechos reales de la partida.`,
      `Protagonista: ${playerName}, navío "${shipClass}", dificultad ${difficulty}, recompensa ${bounty.toLocaleString()} B, ${kills} bajas, ${islandsVisited} islas, ${ownedWeaponsCount} armas, ${discoveredMysteriesCount}/8 misterios.`,
      `Facciones mundiales activas: La Marina (Nivel de amenaza ${marineThreat}% · "${marineLabel}") y El Gobierno Mundial (${worldGovDecree || 'Decreto de Patrulla Costera'}).`,
      `Clima: ${weather}. Guerra activa: ${warActive ? 'SÍ' : 'NO'}. Islas devoradas: ${swallowedCount}.`,
      cultures ? `Culturas avistadas: ${cultures}.` : '',
      activeBountyName ? `Buscado activo: ${activeBountyName}.` : '',
      eventsBlock,
      `Genera exactamente 6 artículos variados y coherentes (categorías entre PORTADA, MUNDO, GUERRA, RECOMPENSA, PELIGRO, CRÓNICA, CLIMA): conecta la portada y crónicas con los hechos reales de la bitácora, cubre choques entre Piratas, La Marina / Gobierno Mundial y Monstruos, oleadas e incidentes de islas. Evita repetir frases cliché.`,
    ].join('\n');

    try {
      const response = await generateJsonWithFallback(ai, prompt, {
        maxOutputTokens: 3072,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Eres el editor jefe de "El Correo del Horizonte" en One Pice. Redactas noticias intensas y épicas coherentes con los eventos reales recibidos de La Marina, el Gobierno Mundial, piratas, Reyes del Mar y el capitán Lufro D. Marea, en español vívido. Devuelve JSON válido exacto.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            aiSummary: { type: Type.STRING },
            articles: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING },
                  headline: { type: Type.STRING },
                  body: { type: Type.STRING },
                },
                required: ['category', 'headline', 'body'],
              },
            },
          },
          required: ['aiSummary', 'articles'],
        },
      });

      const rawText = extractJsonFromModelText(response.text, '{}');
      const parsed = JSON.parse(rawText);
      const validArticles = Array.isArray(parsed?.articles)
        ? parsed.articles.filter(
            (a: { headline?: unknown; body?: unknown }) =>
              typeof a?.headline === 'string' &&
              a.headline.trim().length > 0 &&
              typeof a?.body === 'string' &&
              a.body.trim().length > 0
          )
        : [];
      if (validArticles.length === 0) {
        res.status(502).json({ error: 'La IA devolvió un periódico vacío.', code: 'AI_EMPTY_RESPONSE' });
        return;
      }
      res.json({
        ok: true,
        data: {
          aiSummary: typeof parsed?.aiSummary === 'string' ? parsed.aiSummary.trim() : '',
          articles: validArticles,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error generando edición IA del periódico';
      res.status(502).json({ error: message, code: 'AI_UPSTREAM_ERROR' });
    }
  });

  app.post('/api/press/edition', aiLimiter, async (req, res) => {
    const input = sanitizePressEditionInput(req.body);
    const ai = getGeminiClient();
    if (!ai) {
      // Hybrid design: gracefully report usedAi=false with HTTP 200 so client keeps its offline edition without errors
      res.json({ ok: true, usedAi: false });
      return;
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
      'Devuelve JSON exacto con: corvusHeadline, corvusLead (2 frases), officialCensoredHeadline, officialCensoredBody (versión censurada por La Marina), truthFilteredHeadline, truthFilteredBody (lo que realmente pasó), rumorNote (1 frase discreta), aiSummary (1 frase), y articles (4 artículos breves entre PORTADA, MUNDO, RECOMPENSA, CLIMA).',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const response = await generateJsonWithFallback(ai, prompt, {
        maxOutputTokens: 2048,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Eres "Pluma Negra" Corvus, editor sensacionalista de "El Correo del Horizonte" en One Pice. Contrasta tu entusiasmo periodístico con los comunicados censurados de La Marina y la Verdad Filtrada. Respeta estrictamente la etapa temporal recibida y nunca uses nombres con copyright. JSON válido exacto.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            corvusHeadline: { type: Type.STRING },
            corvusLead: { type: Type.STRING },
            officialCensoredHeadline: { type: Type.STRING },
            officialCensoredBody: { type: Type.STRING },
            truthFilteredHeadline: { type: Type.STRING },
            truthFilteredBody: { type: Type.STRING },
            rumorNote: { type: Type.STRING },
            aiSummary: { type: Type.STRING },
            articles: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING },
                  headline: { type: Type.STRING },
                  body: { type: Type.STRING },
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

      const rawText = extractJsonFromModelText(response.text, '{}');
      const parsed = JSON.parse(rawText);
      res.json({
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
      // Hybrid resilience: never break client flow if upstream AI fails
      res.json({ ok: true, usedAi: false });
    }
  });

  app.post('/api/ai/death-roast', aiLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY no configurada en Settings > Secrets.',
        code: 'NO_API_KEY',
      });
      return;
    }

    const {
      playerName,
      causeKey,
      attackerName,
      day,
      difficulty,
      equippedWeapon,
      unusedGui,
      unusedVeg,
      unusedPez,
      unusedAgu,
      nearbyEnemiesCount,
      hunger,
      thirst,
      stamina,
      onRaft,
    } = sanitizeAiDeathRoastInput(req.body);

    const prompt = [
      `Analiza esta muerte real en "One Pice" y genera un roast troll gracioso, sarcástico y lleno de "factos" reales burlando juguetonamente al jugador por "manco", e invitándolo al final a reintentar:`,
      `- Jugador: ${playerName} | Día ${day} | Dificultad: ${difficulty} | En navío: ${onRaft ? 'sí' : 'no (en tierra/agua)'}`,
      `- Causa exacta: ${causeKey} | Verdugo: ${attackerName}`,
      `- Arma equipada al morir: ${equippedWeapon} | Enemigos rodeándolo: ${nearbyEnemiesCount}`,
      `- Mochila SIN USAR al morir: ${unusedGui} Guisos, ${unusedVeg} Cultivos, ${unusedPez} Peces, ${unusedAgu} Agua`,
      `- Vitales finales: Hambre ${hunger}%, Sed ${thirst}%, Estamina ${stamina}`,
      `Devuelve JSON con: headline (titular burlón corto), roast (2-3 frases muy irónicas diciendo "manco" y usando los datos reales), facts (array de exactamente 3 factos cortos y mordaces sobre cómo murió o qué tenía sin usar), retryTaunt (1 frase retándolo a volver a intentar sin mancarla).`,
    ].join('\n');

    try {
      const response = await generateJsonWithFallback(ai, prompt, {
        maxOutputTokens: 1200,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Eres la IA Cronista Troll de One Pice. Tu trabajo es analizar con precisión forense los datos de la muerte del jugador y soltar un roast hilarante, sarcástico y lleno de factos llamándolo "manco" con cariño gamer, siempre invitando a reintentar. Español latino natural. JSON válido exacto.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            roast: { type: Type.STRING },
            facts: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            retryTaunt: { type: Type.STRING },
          },
          required: ['headline', 'roast', 'facts', 'retryTaunt'],
        },
      });

      const parsed = JSON.parse(extractJsonFromModelText(response.text, '{}'));
      const safeFacts = Array.isArray(parsed?.facts)
        ? parsed.facts.map((f: unknown) => String(f || '').trim()).filter(Boolean).slice(0, 3)
        : [];
      res.json({
        ok: true,
        data: {
          headline: typeof parsed?.headline === 'string' && parsed.headline.trim() ? parsed.headline.trim() : '¡Manco Abatido en Altamar!',
          roast: typeof parsed?.roast === 'string' && parsed.roast.trim() ? parsed.roast.trim() : `Caíste frente a ${attackerName}, manco legendario.`,
          facts: safeFacts.length > 0 ? safeFacts : [
            `Verdugo: ${attackerName} (${causeKey}).`,
            `Tenías sin usar ${unusedGui} guisos, ${unusedVeg} cultivos, ${unusedPez} peces y ${unusedAgu} de agua.`,
            `Vitales al caer: Hambre ${hunger}%, Sed ${thirst}%, Estamina ${stamina}.`,
          ],
          retryTaunt: typeof parsed?.retryTaunt === 'string' && parsed.retryTaunt.trim() ? parsed.retryTaunt.trim() : 'Pulsa Reintentar y demuestra que no la mancas otra vez.',
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error generando roast de muerte IA';
      res.status(502).json({ error: message, code: 'AI_UPSTREAM_ERROR' });
    }
  });

  // Never allow /api/* or /ws/* HTTP requests to fall through to Vite SPA HTML fallback
  app.use('/api', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ ok: false, error: 'Ruta API no encontrada' });
  });
  app.use('/ws', (_req, res) => {
    res.status(426).json({ ok: false, error: 'Se requiere conexión WebSocket' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        res.status(404).json({ ok: false, error: 'Ruta API/WS no encontrada' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`One Pice server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

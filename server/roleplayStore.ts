import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  clampInt,
  cleanText,
  isPlainObject,
  stripUnsafeKeys,
} from './security.ts';
import {
  MAX_CLANS_PER_ROOM,
  type MultiplayerRoom,
  type ServerClaimedIsland,
  type ServerRoomChatMsg,
  type ServerRoomClan,
  type ServerRoomNewsArticle,
  type ServerRoomNewspaper,
  type ServerRoomReputation,
  type ServerRoomSharedEvent,
  createEmptyRoomNewspaper,
  createInitialRoomAgentCompany,
  createInitialRoomClockFields,
  deriveRoomSeed,
  sanitizeClaimedIsland,
  sanitizeNewsArticle,
  sanitizeRoomChatMsg,
  sanitizeRoomClan,
  sanitizeRoomReputation,
  sanitizeRoomSharedEvent,
} from './roomSanitizers.ts';

export const MAX_PERSISTED_ROOMS = 64;
export const MAX_REPUTATIONS_PER_ROOM = 60;
const ROLEPLAY_STORE_FILENAME = 'roleplay_rooms.json';
const DEFAULT_DEBOUNCE_MS = 2500;

export interface PersistedRoomRoleplayRecord {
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

interface PersistedRoleplayEnvelope {
  version: 1;
  savedAt: number;
  rooms: PersistedRoomRoleplayRecord[];
}

export function resolveSafeStorePath(dataDir: string, filename = ROLEPLAY_STORE_FILENAME): string {
  const base = path.resolve(dataDir);
  const target = path.resolve(base, filename);
  if (target !== base && !target.startsWith(`${base}${path.sep}`)) {
    throw new Error('Ruta de persistencia fuera de DATA_DIR.');
  }
  return target;
}

export function serializeRoomRoleplayState(
  room: MultiplayerRoom,
  now = Date.now()
): PersistedRoomRoleplayRecord {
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

export function hydrateRoomFromPersisted(
  raw: unknown,
  now = Date.now()
): MultiplayerRoom | null {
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
    typeof raw.passwordHash === 'string' && /^[a-f0-9]{64,128}$/i.test(raw.passwordHash)
      ? raw.passwordHash
      : undefined;
  const isPrivate = Boolean(raw.isPrivate || (passwordSalt && passwordHash));
  const createdAt = clampInt(raw.createdAt, 1, Number.MAX_SAFE_INTEGER, now);
  const lastActiveAt = clampInt(raw.lastActiveAt, createdAt, Number.MAX_SAFE_INTEGER, now);

  // Drop expired custom rooms on boot (> 72h idle) unless they still hold claimed islands or clans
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
      // Force online: false on server restart so Fog Shield protects offline realms until owners rejoin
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
  for (const m of messages) {
    if (typeof m.seq === 'number' && m.seq > maxSeq) maxSeq = m.seq;
  }
  for (const ev of sharedEvents) {
    if (typeof ev.seq === 'number' && ev.seq > maxSeq) maxSeq = ev.seq;
  }
  for (const art of newspaper.articles) {
    if (typeof art.seq === 'number' && art.seq > maxSeq) maxSeq = art.seq;
  }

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
    // Volatile state always starts empty on server restart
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

function readPersistedEnvelopeSafe(filePath: string): unknown | null {
  const candidates = [filePath, `${filePath}.bak`];
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const raw = fs.readFileSync(candidate, 'utf-8');
      const parsed: unknown = JSON.parse(raw);
      return stripUnsafeKeys(parsed);
    } catch {
      // try backup file
    }
  }
  return null;
}

export function loadPersistedRoleplayRooms(
  dataDir: string,
  now = Date.now()
): MultiplayerRoom[] {
  const storePath = resolveSafeStorePath(dataDir);
  const parsed = readPersistedEnvelopeSafe(storePath);
  if (!parsed) return [];

  const rawRooms = Array.isArray(parsed)
    ? parsed
    : isPlainObject(parsed) && Array.isArray(parsed.rooms)
      ? parsed.rooms
      : [];

  const hydrated: MultiplayerRoom[] = [];
  const seenIds = new Set<string>();
  for (const rawRoom of rawRooms.slice(0, MAX_PERSISTED_ROOMS)) {
    const room = hydrateRoomFromPersisted(rawRoom, now);
    if (!room || seenIds.has(room.id)) continue;
    seenIds.add(room.id);
    hydrated.push(room);
  }
  return hydrated;
}

export class RoleplayPersistenceController {
  private readonly storePath: string;
  private readonly debounceMs: number;
  private readonly getRoomsSnapshot: () => PersistedRoomRoleplayRecord[];
  private dirty = false;
  private timer: NodeJS.Timeout | null = null;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    dataDir: string,
    getRoomsSnapshot: () => PersistedRoomRoleplayRecord[],
    debounceMs = DEFAULT_DEBOUNCE_MS
  ) {
    this.storePath = resolveSafeStorePath(dataDir);
    this.getRoomsSnapshot = getRoomsSnapshot;
    this.debounceMs = Math.max(200, debounceMs);
  }

  markDirty(): void {
    this.dirty = true;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flushAsync();
    }, this.debounceMs);
  }

  async flushAsync(): Promise<void> {
    if (!this.dirty) return this.writeChain;
    this.dirty = false;
    const payload = this.buildEnvelopeJson();

    this.writeChain = this.writeChain
      .then(async () => {
        const dir = path.dirname(this.storePath);
        await fs.promises.mkdir(dir, { recursive: true });
        const tmpPath = `${this.storePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
        await fs.promises.writeFile(tmpPath, payload, 'utf-8');
        try {
          await fs.promises.copyFile(this.storePath, `${this.storePath}.bak`);
        } catch {
          // ignore if initial file does not exist yet
        }
        await fs.promises.rename(tmpPath, this.storePath);
      })
      .catch((err) => {
        this.dirty = true;
        console.error('Error guardando estado de roleplay:', err);
      });

    return this.writeChain;
  }

  flushSync(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.dirty) return;
    this.dirty = false;
    try {
      const dir = path.dirname(this.storePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const payload = this.buildEnvelopeJson();
      const tmpPath = `${this.storePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmpPath, payload, 'utf-8');
      if (fs.existsSync(this.storePath)) {
        try {
          fs.copyFileSync(this.storePath, `${this.storePath}.bak`);
        } catch {
          // best effort
        }
      }
      fs.renameSync(tmpPath, this.storePath);
    } catch (err) {
      this.dirty = true;
      console.error('Error en volcado síncrono de roleplay:', err);
    }
  }

  private buildEnvelopeJson(): string {
    const rooms = this.getRoomsSnapshot().slice(0, MAX_PERSISTED_ROOMS);
    const envelope: PersistedRoleplayEnvelope = {
      version: 1,
      savedAt: Date.now(),
      rooms,
    };
    return JSON.stringify(envelope, null, 2);
  }
}

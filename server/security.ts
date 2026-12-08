import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

export function stripUnsafeKeys<T>(input: T, depth = 0): T {
  if (depth > 14 || input === null || typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => stripUnsafeKeys(item, depth + 1)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(input as Record<string, unknown>)) {
    if (UNSAFE_KEYS.has(key)) continue;
    out[key] = stripUnsafeKeys((input as Record<string, unknown>)[key], depth + 1);
  }
  return out as T;
}

export function cleanText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string' && typeof raw !== 'number' && typeof raw !== 'boolean') {
    return fallback;
  }
  const s = String(raw)
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .trim();
  return s ? s.slice(0, maxLen) : fallback;
}

export function clampFinite(raw: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function clampInt(raw: unknown, min: number, max: number, fallback = 0): number {
  return Math.round(clampFinite(raw, min, max, fallback));
}

export function isValidId(raw: unknown, minLen = 2, maxLen = 36): raw is string {
  return typeof raw === 'string' && /^[A-Za-z0-9_.-]+$/.test(raw) && raw.length >= minLen && raw.length <= maxLen;
}

export function safeJsonParse(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return null;
    return stripUnsafeKeys(parsed);
  } catch {
    return null;
  }
}

export class SlidingWindowRateLimiter {
  private maxEntries: number;
  private hits = new Map<string, { count: number; resetAt: number }>();

  constructor(maxEntries = 1024) {
    this.maxEntries = Math.max(32, maxEntries);
  }

  allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
    const existing = this.hits.get(key);
    if (!existing || now >= existing.resetAt) {
      if (this.hits.size >= this.maxEntries) {
        this.prune(now);
        if (this.hits.size >= this.maxEntries) {
          const oldest = this.hits.keys().next().value;
          if (oldest !== undefined) this.hits.delete(oldest);
        }
      }
      this.hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (existing.count >= limit) {
      return false;
    }
    existing.count += 1;
    return true;
  }

  isLimited(key: string, limit: number, now = Date.now()): boolean {
    const existing = this.hits.get(key);
    if (!existing || now >= existing.resetAt) return false;
    return existing.count >= limit;
  }

  prune(now = Date.now()): void {
    for (const [k, v] of this.hits.entries()) {
      if (now >= v.resetAt) this.hits.delete(k);
    }
  }
}

export class WsActionLimiter {
  private readonly windows: SlidingWindowRateLimiter;
  private readonly cooldowns = new Map<string, number>();
  private readonly maxCooldownEntries: number;

  constructor(maxEntries = 4096) {
    this.windows = new SlidingWindowRateLimiter(maxEntries);
    this.maxCooldownEntries = Math.max(128, maxEntries);
  }

  isBurstLimited(key: string, limit: number, now = Date.now()): boolean {
    return this.windows.isLimited(key, limit, now);
  }

  allowBurst(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
    return this.windows.allow(key, limit, windowMs, now);
  }

  allowCooldown(key: string, cooldownMs: number, now = Date.now()): boolean {
    const last = this.cooldowns.get(key) || 0;
    if (now - last < cooldownMs) return false;
    if (!this.cooldowns.has(key) && this.cooldowns.size >= this.maxCooldownEntries) {
      this.prune(now);
      if (this.cooldowns.size >= this.maxCooldownEntries) {
        const oldest = this.cooldowns.keys().next().value;
        if (oldest !== undefined) this.cooldowns.delete(oldest);
      }
    }
    this.cooldowns.set(key, now);
    return true;
  }

  allowAction(
    key: string,
    opts: { limit: number; windowMs: number; cooldownMs?: number },
    now = Date.now()
  ): boolean {
    if (opts.cooldownMs && opts.cooldownMs > 0 && !this.allowCooldown(key, opts.cooldownMs, now)) {
      return false;
    }
    return this.windows.allow(key, opts.limit, opts.windowMs, now);
  }

  prune(now = Date.now(), maxCooldownAgeMs = 120_000): void {
    this.windows.prune(now);
    for (const [k, ts] of this.cooldowns.entries()) {
      if (now - ts > maxCooldownAgeMs) this.cooldowns.delete(k);
    }
  }
}

export function hashRoomPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password.slice(0, 128), actualSalt, 32).toString('hex');
  return { salt: actualSalt, hash: derived };
}

export function verifyRoomPassword(
  password: string,
  salt: string | undefined,
  expectedHash: string | undefined
): boolean {
  if (!expectedHash) return true;
  if (!password || !salt || password.length > 128) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 32).toString('hex');
    const a = Buffer.from(derived, 'hex');
    const b = Buffer.from(expectedHash, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || req.ip || 'unknown').slice(0, 64);
}

export function createIpRateLimitMiddleware(
  limiter: SlidingWindowRateLimiter,
  bucket: string,
  limit: number,
  windowMs: number,
  errorMsg = 'Demasiadas solicitudes en poco tiempo. Espera unos segundos.'
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    if (!limiter.allow(`${bucket}:${ip}`, limit, windowMs)) {
      res.status(429).json({ ok: false, error: errorMsg, code: 'RATE_LIMITED' });
      return;
    }
    next();
  };
}

export function sanitizeBodyMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = stripUnsafeKeys(req.body);
  }
  next();
}

export function readJsonArraySafe<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => stripUnsafeKeys(item)) as T[];
  } catch {
    const bakPath = `${filePath}.bak`;
    try {
      if (fs.existsSync(bakPath)) {
        const rawBak = fs.readFileSync(bakPath, 'utf-8');
        const parsedBak: unknown = JSON.parse(rawBak);
        if (Array.isArray(parsedBak)) {
          return parsedBak.map((item) => stripUnsafeKeys(item)) as T[];
        }
      }
    } catch {
      // ignore backup read failure
    }
    return [];
  }
}

export function writeJsonArrayAtomic<T>(filePath: string, data: T[]): void {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const serialized = JSON.stringify(data, null, 2);
    const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, serialized, 'utf-8');
    if (fs.existsSync(filePath)) {
      try {
        fs.copyFileSync(filePath, `${filePath}.bak`);
      } catch {
        // best-effort backup copy
      }
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error(`Error guardando ${path.basename(filePath)}:`, err);
  }
}

interface PendingJsonWrite {
  timer: ReturnType<typeof setTimeout> | null;
  getData: () => unknown[];
  writing: boolean;
  dirtyAgain: boolean;
  delayMs: number;
}

const pendingJsonWrites = new Map<string, PendingJsonWrite>();

async function executeAsyncAtomicJsonWrite(filePath: string, entry: PendingJsonWrite): Promise<void> {
  if (entry.writing) {
    entry.dirtyAgain = true;
    return;
  }
  entry.writing = true;
  entry.dirtyAgain = false;
  try {
    const dir = path.dirname(filePath);
    await fs.promises.mkdir(dir, { recursive: true });
    const serialized = JSON.stringify(entry.getData(), null, 2);
    const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.promises.writeFile(tmpPath, serialized, 'utf-8');
    try {
      await fs.promises.access(filePath);
      await fs.promises.copyFile(filePath, `${filePath}.bak`);
    } catch {
      // Ignore missing original or best-effort backup copy failure
    }
    await fs.promises.rename(tmpPath, filePath);
  } catch (err) {
    console.error(`Error guardando (async) ${path.basename(filePath)}:`, err);
  } finally {
    entry.writing = false;
    if (entry.dirtyAgain) {
      entry.dirtyAgain = false;
      entry.timer = setTimeout(() => {
        entry.timer = null;
        void executeAsyncAtomicJsonWrite(filePath, entry);
      }, entry.delayMs);
      if (typeof entry.timer.unref === 'function') entry.timer.unref();
    } else if (!entry.timer) {
      pendingJsonWrites.delete(filePath);
    }
  }
}

export function scheduleJsonArrayAtomic<T>(filePath: string, getData: () => T[], delayMs = 900): void {
  let entry = pendingJsonWrites.get(filePath);
  if (!entry) {
    entry = {
      timer: null,
      getData,
      writing: false,
      dirtyAgain: false,
      delayMs,
    };
    pendingJsonWrites.set(filePath, entry);
  } else {
    entry.getData = getData;
    entry.delayMs = delayMs;
  }
  if (entry.writing) {
    entry.dirtyAgain = true;
    return;
  }
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    if (entry) {
      entry.timer = null;
      void executeAsyncAtomicJsonWrite(filePath, entry);
    }
  }, delayMs);
  if (typeof entry.timer.unref === 'function') entry.timer.unref();
}

export function flushScheduledJsonWritesSync(): void {
  for (const [filePath, entry] of pendingJsonWrites.entries()) {
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    writeJsonArrayAtomic(filePath, entry.getData());
  }
  pendingJsonWrites.clear();
}

export function validateCloudSavePayload(raw: unknown): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Datos de partida inválidos.' };
  }
  const cleaned = stripUnsafeKeys(raw);
  const serialized = JSON.stringify(cleaned);
  if (serialized.length > 1_500_000) {
    return { ok: false, error: 'La partida excede el tamaño máximo permitido en la nube.' };
  }
  const hasCoreField =
    typeof cleaned.level === 'number' ||
    typeof cleaned.dayCount === 'number' ||
    isPlainObject(cleaned.resources) ||
    isPlainObject(cleaned.raft);
  if (!hasCoreField) {
    return { ok: false, error: 'Estructura de partida incompleta o corrupta.' };
  }
  return { ok: true, data: cleaned };
}

export function sanitizeLeaderboardSyncInput(rawBody: unknown) {
  const body = isPlainObject(rawBody) ? stripUnsafeKeys(rawBody) : {};
  const id = cleanText(body.id, 24, '');
  if (!id || id.startsWith('BOT-') || !/^[A-Za-z0-9_.-]+$/.test(id)) {
    return null;
  }
  const incomingMax = clampInt(body.maxScore, 0, 50_000_000, 0);
  const currentScore = clampInt(body.currentScore, 0, 50_000_000, 0);
  return {
    id,
    name: cleanText(body.name, 24, 'Lufro D. Marea'),
    country: cleanText(body.country, 8, 'CO').toUpperCase(),
    incomingMax,
    currentScore,
    dayCount: clampInt(body.dayCount, 1, 99999, 1),
    level: clampInt(body.level, 1, 999, 1),
    bounty: clampInt(body.bounty, 0, 20_000_000_000, 0),
    clanTag: cleanText(body.clanTag, 6, '').toUpperCase().replace(/[^A-Z0-9]/g, ''),
    titleName: cleanText(body.titleName, 42, 'Náufrago'),
    shipClass: cleanText(body.shipClass, 32, 'Balsa'),
    kills: clampInt(body.kills, 0, 5_000_000, 0),
    islandsVisited: clampInt(body.islandsVisited, 0, 50_000, 0),
    donorUnlocked: Boolean(body.donorUnlocked),
    achievementsCount: clampInt(body.achievementsCount, 0, 200, 0),
    titlesCount: clampInt(body.titlesCount, 1, 200, 1),
    unlockedAchievementsPreview: Array.isArray(body.unlockedAchievementsPreview)
      ? body.unlockedAchievementsPreview
          .filter((x): x is string => typeof x === 'string')
          .map((x) => cleanText(x, 40, ''))
          .filter(Boolean)
          .slice(0, 6)
      : [],
    unlockedTitlesPreview: Array.isArray(body.unlockedTitlesPreview)
      ? body.unlockedTitlesPreview
          .filter((x): x is string => typeof x === 'string')
          .map((x) => cleanText(x, 40, ''))
          .filter(Boolean)
          .slice(0, 5)
      : [],
  };
}

export function sanitizeAiNpcChatInput(rawBody: unknown) {
  const body = isPlainObject(rawBody) ? stripUnsafeKeys(rawBody) : {};
  const playerVitals = isPlainObject(body.playerVitals) ? body.playerVitals : {};
  const worldContext = isPlainObject(body.worldContext) ? body.worldContext : {};
  const transcriptRaw = Array.isArray(body.transcript) ? body.transcript.slice(-6) : [];
  const transcript = transcriptRaw
    .filter((t) => isPlainObject(t))
    .map((t) => ({
      name: cleanText(t.name, 32, 'Alguien'),
      text: cleanText(t.text, 220, ''),
    }))
    .filter((t) => t.text.length > 0);

  return {
    npcId: cleanText(body.npcId, 24, 'vega').toLowerCase(),
    npcName: cleanText(body.npcName, 60, 'Vega'),
    npcRole: cleanText(body.npcRole, 60, 'Superviviente'),
    npcMood: cleanText(body.npcMood, 30, 'equilibrio'),
    npcAffinity: clampInt(body.npcAffinity, -100, 100, 0),
    playerName: cleanText(body.playerName, 40, 'Capitán'),
    thirst: clampInt(playerVitals.thirst, 0, 100, 80),
    hunger: clampInt(playerVitals.hunger, 0, 100, 80),
    mentalHealth: clampInt(playerVitals.mentalHealth, 0, 100, 80),
    mood: cleanText(playerVitals.mood, 24, 'equilibrio'),
    inventorySummary: cleanText(body.inventorySummary, 360, ''),
    newspaperHeadline: cleanText(body.newspaperHeadline, 140, ''),
    dayCount: clampInt(worldContext.dayCount, 1, 99999, 1),
    weather: cleanText(worldContext.weather, 24, 'despejado'),
    dangerousWater: Boolean(worldContext.dangerousWater),
    nearLeviathan: Boolean(worldContext.nearLeviathan),
    islandCulture: cleanText(worldContext.islandCulture, 48, ''),
    islandName: cleanText(worldContext.islandName, 48, 'Isla'),
    transcript,
    playerMessage: cleanText(body.playerMessage, 280, ''),
    vegaAffinity100: Boolean(body.vegaAffinity100),
    vegaMarried: Boolean(body.vegaMarried),
  };
}

export function sanitizeAiAmbientInput(rawBody: unknown) {
  const body = isPlainObject(rawBody) ? stripUnsafeKeys(rawBody) : {};
  const worldContext = isPlainObject(body.worldContext) ? body.worldContext : {};
  const playerVitals = isPlainObject(body.playerVitals) ? body.playerVitals : {};
  const crewNames = Array.isArray(body.crewNames)
    ? body.crewNames.slice(0, 6).map((c) => cleanText(c, 28, '')).filter(Boolean).join(', ') || 'Vega'
    : 'Vega';
  return {
    crewNames,
    dayCount: clampInt(worldContext.dayCount, 1, 99999, 1),
    weather: cleanText(worldContext.weather, 24, 'despejado'),
    dangerousWater: Boolean(worldContext.dangerousWater),
    mood: cleanText(playerVitals.mood, 24, 'equilibrio'),
  };
}

export function sanitizeAiNewspaperInput(rawBody: unknown) {
  const body = isPlainObject(rawBody) ? stripUnsafeKeys(rawBody) : {};
  const day = clampInt(body.day, 1, 99999, 1);
  const rawWorldEvents = Array.isArray(body.worldEvents)
    ? body.worldEvents
        .slice(0, 12)
        .filter((ev) => isPlainObject(ev))
        .map((ev) => {
          const evDay = clampInt(ev.day, 1, 99999, day);
          const evKind = cleanText(ev.kind, 18, 'mundo').toUpperCase();
          const evText = cleanText(ev.text, 120, '');
          return `Día ${evDay} [${evKind}]: ${evText}`;
        })
        .filter((s) => s.trim().length > 10)
    : [];

  const recentEvents =
    rawWorldEvents.length > 0
      ? rawWorldEvents
      : Array.isArray(body.recentEvents)
        ? body.recentEvents.slice(0, 12).map((s) => cleanText(s, 120, '')).filter(Boolean)
        : [];

  return {
    day,
    playerName: cleanText(body.playerName, 40, 'Capitán'),
    difficulty: cleanText(body.difficulty, 24, 'superviviente'),
    shipClass: cleanText(body.shipClass, 50, 'Balsa'),
    bounty: clampInt(body.bounty, 0, 20_000_000_000, 0),
    kills: clampInt(body.kills, 0, 5_000_000, 0),
    islandsVisited: clampInt(body.islandsVisited, 0, 50_000, 0),
    weather: cleanText(body.weather, 24, 'despejado'),
    warActive: Boolean(body.warActive),
    swallowedCount: clampInt(body.swallowedCount, 0, 5_000, 0),
    cultures: Array.isArray(body.cultures)
      ? body.cultures.slice(0, 6).map((c) => cleanText(c, 32, '')).filter(Boolean).join(', ')
      : '',
    activeBountyName: cleanText(body.activeBountyName, 60, ''),
    recentEvents,
    marineThreat: clampInt(body.marineThreat, 0, 100, 10),
    marineLabel: cleanText(body.marineLabel, 40, 'Bajo Vigilancia'),
    worldGovDecree: cleanText(body.worldGovDecree, 120, ''),
    ownedWeaponsCount: clampInt(body.ownedWeaponsCount, 0, 200, 2),
    completedMissionsCount: clampInt(body.completedMissionsCount, 0, 200, 0),
    discoveredMysteriesCount: clampInt(body.discoveredMysteriesCount, 0, 50, 0),
  };
}

export function sanitizeAiDeathRoastInput(rawBody: unknown) {
  const body = isPlainObject(rawBody) ? stripUnsafeKeys(rawBody) : {};
  return {
    playerName: cleanText(body.playerName, 40, 'Capitán'),
    causeKey: cleanText(body.causeKey, 24, 'enemy'),
    attackerName: cleanText(body.attackerName, 60, 'Enemigo Abismal'),
    day: clampInt(body.day, 1, 99999, 1),
    difficulty: cleanText(body.difficulty, 24, 'superviviente'),
    equippedWeapon: cleanText(body.equippedWeapon, 50, 'Lanza básica'),
    unusedGui: clampInt(body.unusedGui, 0, 9999, 0),
    unusedVeg: clampInt(body.unusedVeg, 0, 9999, 0),
    unusedPez: clampInt(body.unusedPez, 0, 9999, 0),
    unusedAgu: clampInt(body.unusedAgu, 0, 9999, 0),
    nearbyEnemiesCount: clampInt(body.nearbyEnemiesCount, 0, 500, 0),
    hunger: clampInt(body.hunger, 0, 100, 50),
    thirst: clampInt(body.thirst, 0, 100, 50),
    stamina: clampInt(body.stamina, 0, 1000, 0),
    onRaft: Boolean(body.onRaft),
  };
}

export function sanitizePressEditionInput(rawBody: unknown) {
  const body = isPlainObject(rawBody) ? stripUnsafeKeys(rawBody) : {};
  const day = clampInt(body.day, 1, 99999, 1);
  const rawStage = cleanText(body.timelineStage, 24, 'pre_salto');
  const timelineStage =
    rawStage === 'salto_2_anos' || rawStage === 'post_salto' ? rawStage : 'pre_salto';

  const recentEvents = Array.isArray(body.recentEvents)
    ? body.recentEvents
        .slice(0, 8)
        .filter((ev) => isPlainObject(ev))
        .map((ev) => {
          const evDay = clampInt(ev.day, 1, 99999, day);
          const evKind = cleanText(ev.kind, 18, 'mundo').toUpperCase();
          const evText = cleanText(ev.text, 120, '');
          return `Día ${evDay} [${evKind}]: ${evText}`;
        })
        .filter((s) => s.trim().length > 10)
    : [];

  return {
    day,
    timelineStage,
    timelineArcLabel: cleanText(body.timelineArcLabel, 80, 'Mares Iniciales y Ruta del Paraíso'),
    playerName: cleanText(body.playerName, 40, 'Lufro D. Marea'),
    shipClass: cleanText(body.shipClass, 50, 'Balsa de Náufrago'),
    bounty: clampInt(body.bounty, 0, 20_000_000_000, 0),
    kills: clampInt(body.kills, 0, 5_000_000, 0),
    islandsVisited: clampInt(body.islandsVisited, 0, 50_000, 0),
    weather: cleanText(body.weather, 24, 'despejado'),
    cultures: Array.isArray(body.cultures)
      ? body.cultures.slice(0, 5).map((c) => cleanText(c, 36, '')).filter(Boolean).join(', ')
      : '',
    activeBountyName: cleanText(body.activeBountyName, 64, ''),
    marinaTier: cleanText(body.marinaTier, 36, 'Novato Molesto'),
    submundoTier: cleanText(body.submundoTier, 36, 'Desconocido'),
    posterEpithet: cleanText(body.posterEpithet, 64, 'el Timón Indomable'),
    posterPhotoQuirk: cleanText(body.posterPhotoQuirk, 140, ''),
    roomName: cleanText(body.roomName, 48, ''),
    recentEvents,
  };
}

export function sanitizeVoiceSignalPayload(
  signalType: 'offer' | 'answer' | 'ice',
  rawPayload: unknown
): Record<string, unknown> | null {
  if (!isPlainObject(rawPayload)) return null;
  if (signalType === 'offer' || signalType === 'answer') {
    const rawSdp = typeof rawPayload.sdp === 'string' ? rawPayload.sdp.slice(0, 14_000) : '';
    if (!rawSdp || !rawSdp.includes('v=0')) return null;
    return {
      type: signalType,
      sdp: rawSdp,
    };
  }
  const candidate =
    typeof rawPayload.candidate === 'string'
      ? rawPayload.candidate.replace(/[\x00-\x1f\x7f]/g, '').slice(0, 1024)
      : '';
  const sdpMid =
    typeof rawPayload.sdpMid === 'string'
      ? cleanText(rawPayload.sdpMid, 32, '')
      : rawPayload.sdpMid === null
        ? null
        : undefined;
  const sdpMLineIndex =
    typeof rawPayload.sdpMLineIndex === 'number' && Number.isFinite(rawPayload.sdpMLineIndex)
      ? clampInt(rawPayload.sdpMLineIndex, 0, 16, 0)
      : rawPayload.sdpMLineIndex === null
        ? null
        : undefined;
  return {
    candidate,
    ...(sdpMid !== undefined ? { sdpMid } : {}),
    ...(sdpMLineIndex !== undefined ? { sdpMLineIndex } : {}),
  };
}

export interface SanitizedVoiceAudioPayload {
  targetIds: string[];
  data: string;
  sampleRate: number;
  seq: number;
  rms: number;
}

export function sanitizeVoiceAudioPayload(
  rawMsg: Record<string, unknown>,
  senderId: string,
  roomPlayerIds?: Set<string>
): SanitizedVoiceAudioPayload | null {
  const rawTargets = Array.isArray(rawMsg.targetIds)
    ? rawMsg.targetIds
    : typeof rawMsg.targetId === 'string'
      ? [rawMsg.targetId]
      : [];
  const targetIds: string[] = [];
  for (const t of rawTargets.slice(0, 6)) {
    if (!isValidId(t, 3, 36)) continue;
    if (t === senderId || targetIds.includes(t)) continue;
    if (roomPlayerIds && !roomPlayerIds.has(t)) continue;
    targetIds.push(t);
    if (targetIds.length >= 5) break;
  }
  if (targetIds.length === 0) return null;

  const rawData = typeof rawMsg.data === 'string' ? rawMsg.data.trim() : '';
  if (rawData.length < 32 || rawData.length > 2400) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(rawData)) return null;

  return {
    targetIds,
    data: rawData,
    sampleRate: clampInt(rawMsg.sampleRate, 8000, 16000, 10000),
    seq: clampInt(rawMsg.seq, 0, Number.MAX_SAFE_INTEGER, 0),
    rms: Math.round(clampFinite(rawMsg.rms, 0, 1, 0) * 1000) / 1000,
  };
}


import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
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
  type SanitizedVoiceAudioPayload,
} from './pureUtils.ts';

export {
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
  type SanitizedVoiceAudioPayload,
};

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




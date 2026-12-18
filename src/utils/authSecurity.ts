/**
 * Ruta Cobro — Seguridad de Acceso, Hashing de PIN (4–5 dígitos) y Aislamiento de Carteras
 * © Marea Mutante Studio — Dirigido por Ruben Dario Correa Cuellar
 */
import { AccountEntity, AccountRole, RutaCobroDb } from '../types/models';
import { cleanColombianPhone, isValidColombianMobile, sanitizePlainText } from '../services/workerApi';

export const PIN_REGEX = /^\d{4,5}$/;
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MS = 30_000;
const PBKDF2_ITERATIONS = 12_000;

const STORAGE_COLLECTOR_INDEX_KEY = 'rutacobro_collector_index_v1';
const STORAGE_PIN_ATTEMPTS_KEY = 'rutacobro_pin_attempts_v1';
const STORAGE_MIGRATED_V2_KEY = 'rutacobro_migrated_v2';

export interface CollectorIndexEntry {
  ownerPhone: string;
  accountId: number;
  username: string;
  fullName: string;
  collectorPhone: string;
  routeCode: string;
  isActive: boolean;
}

export function normalizePinInput(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 5);
}

export function isValidPin(pin: string): boolean {
  return PIN_REGEX.test(String(pin || '').trim());
}

export function generateSaltHex(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// Pure JS SHA-256 fallback for environments where crypto.subtle is unavailable
function sha256FallbackHex(message: string): string {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000) >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H, (x) => x.toString(16).padStart(8, '0')).join('');
}

export async function hashPin(
  pin: string,
  salt?: string
): Promise<{ pinHash: string; pinSalt: string }> {
  const cleanPin = normalizePinInput(pin);
  const finalSalt = salt || generateSaltHex(16);

  if (
    typeof crypto !== 'undefined' &&
    crypto.subtle &&
    typeof crypto.subtle.importKey === 'function'
  ) {
    try {
      const enc = new TextEncoder();
      const keyMaterial = await crypto.subtle.importKey(
        'raw',
        enc.encode(cleanPin),
        'PBKDF2',
        false,
        ['deriveBits']
      );
      const bits = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: enc.encode(`rc-pin-v2:${finalSalt}`),
          iterations: PBKDF2_ITERATIONS,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      );
      const hex = Array.from(new Uint8Array(bits), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');
      return { pinHash: `pbkdf2$${hex}`, pinSalt: finalSalt };
    } catch {
      // Fallback below
    }
  }

  let acc = `rc-pin-v2:${finalSalt}:${cleanPin}`;
  for (let i = 0; i < 64; i++) {
    acc = sha256FallbackHex(`${acc}:${i}`);
  }
  return { pinHash: `sha256x64$${acc}`, pinSalt: finalSalt };
}

export async function verifyPin(
  pin: string,
  storedHash?: string,
  storedSalt?: string
): Promise<boolean> {
  if (!storedHash || !storedSalt) return false;
  const cleanPin = normalizePinInput(pin);
  if (!cleanPin) return false;

  if (storedHash.startsWith('sha256x64$')) {
    let acc = `rc-pin-v2:${storedSalt}:${cleanPin}`;
    for (let i = 0; i < 64; i++) {
      acc = sha256FallbackHex(`${acc}:${i}`);
    }
    return constantTimeEqual(`sha256x64$${acc}`, storedHash);
  }

  const computed = await hashPin(cleanPin, storedSalt);
  return constantTimeEqual(computed.pinHash, storedHash);
}

// Brute-force protection per phone / account key
interface AttemptRecord {
  failures: number;
  lockedUntil: number;
}

function readAttemptMap(): Record<string, AttemptRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_PIN_ATTEMPTS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, AttemptRecord>;
  } catch {
    return {};
  }
}

function writeAttemptMap(map: Record<string, AttemptRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_PIN_ATTEMPTS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function checkPinRateLimit(key: string): {
  allowed: boolean;
  waitSeconds: number;
} {
  const map = readAttemptMap();
  const rec = map[key];
  if (!rec) return { allowed: true, waitSeconds: 0 };
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return {
      allowed: false,
      waitSeconds: Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000)),
    };
  }
  return { allowed: true, waitSeconds: 0 };
}

export function recordPinFailure(key: string): {
  locked: boolean;
  waitSeconds: number;
  remainingAttempts: number;
} {
  const map = readAttemptMap();
  const prev = map[key] || { failures: 0, lockedUntil: 0 };
  const now = Date.now();
  const failures = (prev.lockedUntil > 0 && prev.lockedUntil <= now ? 0 : prev.failures) + 1;
  if (failures >= MAX_PIN_ATTEMPTS) {
    const lockedUntil = now + PIN_LOCK_MS;
    map[key] = { failures, lockedUntil };
    writeAttemptMap(map);
    return {
      locked: true,
      waitSeconds: Math.ceil(PIN_LOCK_MS / 1000),
      remainingAttempts: 0,
    };
  }
  map[key] = { failures, lockedUntil: 0 };
  writeAttemptMap(map);
  return {
    locked: false,
    waitSeconds: 0,
    remainingAttempts: MAX_PIN_ATTEMPTS - failures,
  };
}

export function clearPinFailures(key: string): void {
  const map = readAttemptMap();
  if (key in map) {
    delete map[key];
    writeAttemptMap(map);
  }
}

// Strict per-owner-phone namespace isolation
export function portfolioDbKey(ownerPhone: string): string {
  const clean = cleanColombianPhone(ownerPhone);
  return `rutacobro_db_p_${clean || 'anon'}_v2`;
}

export function portfolioSettingsKey(ownerPhone: string): string {
  const clean = cleanColombianPhone(ownerPhone);
  return `rutacobro_settings_p_${clean || 'anon'}_v2`;
}

export function portfolioPendingSyncKey(ownerPhone: string): string {
  const clean = cleanColombianPhone(ownerPhone);
  return `rutacobro_pending_sync_p_${clean || 'anon'}_v2`;
}

export function portfolioPreRestoreKey(ownerPhone: string): string {
  const clean = cleanColombianPhone(ownerPhone);
  return `rutacobro_pre_restore_p_${clean || 'anon'}_v2`;
}

export function portfolioSeasonalKey(ownerPhone: string): string {
  const clean = cleanColombianPhone(ownerPhone);
  return `rutacobro_seasonal_p_${clean || 'anon'}_v2`;
}

export function portfolioLastSyncAtKey(ownerPhone: string): string {
  const clean = cleanColombianPhone(ownerPhone);
  return `rutacobro_last_sync_at_p_${clean || 'anon'}_v2`;
}

export function portfolioDailyRcbakMetaKey(ownerPhone: string): string {
  const clean = cleanColombianPhone(ownerPhone);
  return `rutacobro_daily_rcbak_meta_p_${clean || 'anon'}_v2`;
}

export function portfolioLegalAcceptanceKey(
  phone: string,
  role: AccountRole = 'TITULAR'
): string {
  const clean = cleanColombianPhone(phone);
  const roleTag = role === 'COBRADOR' ? 'cobrador' : 'titular';
  return `rutacobro_legal_accept_p_${clean || 'anon'}_${roleTag}_v1`;
}

export interface LegalAcceptanceRecord {
  version: string;
  acceptedAt: string;
  role: AccountRole;
  accountPhone: string;
  ownerPhone: string;
}

export function readLegalAcceptanceForPhone(
  phone: string,
  role: AccountRole = 'TITULAR'
): LegalAcceptanceRecord | null {
  if (typeof window === 'undefined') return null;
  const clean = cleanColombianPhone(phone);
  if (!isValidColombianMobile(clean)) return null;
  try {
    const raw = localStorage.getItem(portfolioLegalAcceptanceKey(clean, role));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LegalAcceptanceRecord>;
    if (!parsed?.version || !parsed?.acceptedAt) return null;
    return {
      version: String(parsed.version),
      acceptedAt: String(parsed.acceptedAt),
      role: parsed.role === 'COBRADOR' ? 'COBRADOR' : 'TITULAR',
      accountPhone: cleanColombianPhone(parsed.accountPhone || clean) || clean,
      ownerPhone: cleanColombianPhone(parsed.ownerPhone || clean) || clean,
    };
  } catch {
    return null;
  }
}

export function writeLegalAcceptanceForPhone(
  phone: string,
  record: LegalAcceptanceRecord
): void {
  if (typeof window === 'undefined') return;
  const clean = cleanColombianPhone(phone);
  if (!isValidColombianMobile(clean) || !record.version || !record.acceptedAt) {
    return;
  }
  try {
    localStorage.setItem(
      portfolioLegalAcceptanceKey(clean, record.role),
      JSON.stringify(record)
    );
  } catch {
    // ignore storage errors
  }
}

export function hasAcceptedLegalVersion(
  phone: string,
  requiredVersion: string,
  role: AccountRole = 'TITULAR'
): boolean {
  const rec = readLegalAcceptanceForPhone(phone, role);
  return Boolean(rec && rec.version === requiredVersion && rec.acceptedAt);
}

export function clearLocalStorageForOwner(ownerPhone: string): number {
  if (typeof window === 'undefined') return 0;
  const clean = cleanColombianPhone(ownerPhone);
  if (!isValidColombianMobile(clean)) return 0;
  let removed = 0;
  const keys = [
    portfolioDbKey(clean),
    portfolioSettingsKey(clean),
    portfolioPendingSyncKey(clean),
    portfolioPreRestoreKey(clean),
    portfolioSeasonalKey(clean),
    portfolioLastSyncAtKey(clean),
    portfolioDailyRcbakMetaKey(clean),
    portfolioLegalAcceptanceKey(clean, 'TITULAR'),
    portfolioLegalAcceptanceKey(clean, 'COBRADOR'),
  ];
  for (const key of keys) {
    try {
      if (localStorage.getItem(key) !== null) {
        localStorage.removeItem(key);
        removed += 1;
      }
    } catch {
      // ignore
    }
  }

  // Remove collector index entries belonging to this ownerPhone
  try {
    const remaining = loadCollectorIndex().filter(
      (entry) => entry.ownerPhone !== clean
    );
    localStorage.setItem(STORAGE_COLLECTOR_INDEX_KEY, JSON.stringify(remaining));
  } catch {
    // ignore
  }

  // Remove owner-scoped subscription/payment cache only if it matches this ownerPhone
  try {
    const subRaw = localStorage.getItem('rutacobro_subscription_cache_v1');
    if (subRaw) {
      const parsed = JSON.parse(subRaw) as { telefono?: string };
      if (cleanColombianPhone(parsed?.telefono || '') === clean) {
        localStorage.removeItem('rutacobro_subscription_cache_v1');
        removed += 1;
      }
    }
    const refRaw = localStorage.getItem('rutacobro_ultima_referencia_pago_v1');
    if (refRaw) {
      const parsed = JSON.parse(refRaw) as { telefono?: string };
      if (cleanColombianPhone(parsed?.telefono || '') === clean) {
        localStorage.removeItem('rutacobro_ultima_referencia_pago_v1');
        removed += 1;
      }
    }
    const promoRaw = localStorage.getItem('rutacobro_promo_por_tel_v1');
    if (promoRaw) {
      const map = JSON.parse(promoRaw) as Record<string, unknown>;
      if (map && clean in map) {
        delete map[clean];
        localStorage.setItem('rutacobro_promo_por_tel_v1', JSON.stringify(map));
        removed += 1;
      }
    }
    if (cleanColombianPhone(localStorage.getItem('rutacobro_telefono_activo') || '') === clean) {
      localStorage.removeItem('rutacobro_telefono_activo');
      localStorage.removeItem('rutacobro_nombre_activo');
      removed += 1;
    }
  } catch {
    // ignore
  }

  return removed;
}

export function clearAllLocalAppStorage(): number {
  if (typeof window === 'undefined') return 0;
  let removed = 0;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('rutacobro_')) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
      removed += 1;
    }
  } catch {
    // ignore
  }
  return removed;
}

// Collector registry for direct collector login across isolated portfolios on device
export function loadCollectorIndex(): CollectorIndexEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_COLLECTOR_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CollectorIndexEntry[]) : [];
  } catch {
    return [];
  }
}

export function syncPortfolioCollectorsInIndex(
  ownerPhone: string,
  accounts: AccountEntity[]
): void {
  if (typeof window === 'undefined') return;
  const cleanOwner = cleanColombianPhone(ownerPhone);
  if (!isValidColombianMobile(cleanOwner)) return;
  try {
    const existing = loadCollectorIndex().filter(
      (entry) => entry.ownerPhone !== cleanOwner
    );
    const collectors: CollectorIndexEntry[] = accounts
      .filter((a) => (a.role || 'COBRADOR') === 'COBRADOR')
      .map((a) => ({
        ownerPhone: cleanOwner,
        accountId: a.id,
        username: sanitizePlainText(a.username, 40),
        fullName: sanitizePlainText(a.fullName, 60),
        collectorPhone: cleanColombianPhone(a.collectorPhone || ''),
        routeCode: sanitizePlainText(a.routeCode, 24).toUpperCase() || 'RUTA-01',
        isActive: a.isActive !== false,
      }));
    localStorage.setItem(
      STORAGE_COLLECTOR_INDEX_KEY,
      JSON.stringify([...existing, ...collectors])
    );
  } catch {
    // ignore storage errors
  }
}

export function lookupCollectorOwnerByPhone(
  collectorPhone: string
): CollectorIndexEntry | null {
  const clean = cleanColombianPhone(collectorPhone);
  if (!isValidColombianMobile(clean)) return null;
  const matches = loadCollectorIndex().filter(
    (entry) => entry.collectorPhone === clean && entry.isActive
  );
  return matches[0] || null;
}

export function sanitizeImportedObject<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeImportedObject(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      out[key] = sanitizeImportedObject(val);
    }
    return out as T;
  }
  return value;
}

export function stripSecretsFromAccounts(accounts: AccountEntity[]): AccountEntity[] {
  return accounts.map((acc) => {
    const copy = { ...acc };
    delete copy.password;
    return copy;
  });
}

export function redactCredentialsForExport(accounts: AccountEntity[]): AccountEntity[] {
  return accounts.map((acc) => {
    const copy = { ...acc };
    delete copy.password;
    delete copy.pinHash;
    delete copy.pinSalt;
    return copy;
  });
}

export function hasPortfolioPinConfigured(db: RutaCobroDb, ownerPhone: string): boolean {
  const cleanOwner = cleanColombianPhone(ownerPhone);
  return db.accounts.some(
    (acc) =>
      (acc.role === 'TITULAR' || acc.id === 1) &&
      (!acc.ownerPhone || cleanColombianPhone(acc.ownerPhone) === cleanOwner) &&
      Boolean(acc.pinHash && acc.pinSalt)
  );
}

export function getOwnerAccount(db: RutaCobroDb): AccountEntity | undefined {
  return (
    db.accounts.find((a) => a.role === 'TITULAR') ||
    db.accounts[0]
  );
}

export function resolveAccountRole(acc?: AccountEntity | null): AccountRole {
  if (!acc) return 'TITULAR';
  if (acc.role === 'TITULAR' || acc.role === 'COBRADOR') return acc.role;
  return acc.id === 1 ? 'TITULAR' : 'COBRADOR';
}

export function accountCanAccessRoute(
  acc: AccountEntity | null | undefined,
  routeCode: string
): boolean {
  if (!acc) return true;
  if (resolveAccountRole(acc) === 'TITULAR') return true;
  const target = (routeCode || '').trim().toUpperCase();
  const routes =
    acc.assignedRoutes && acc.assignedRoutes.length > 0
      ? acc.assignedRoutes.map((r) => r.trim().toUpperCase())
      : [acc.routeCode.trim().toUpperCase()];
  if (!target) return true;
  return routes.includes(target);
}

export function markV2Migrated(): void {
  try {
    localStorage.setItem(STORAGE_MIGRATED_V2_KEY, '1');
  } catch {
    // ignore
  }
}

export function isV2Migrated(): boolean {
  try {
    return localStorage.getItem(STORAGE_MIGRATED_V2_KEY) === '1';
  } catch {
    return false;
  }
}

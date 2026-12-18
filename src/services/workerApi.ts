/**
 * Ruta Cobro — Cliente API Cloudflare Workers + D1
 * © Marea Mutante Studio — Dirigido por Rubén Correa
 * Seguridad: sin secretos privados en cliente; validación y sanitización estricta de entradas.
 */
import {
  AccountEntity,
  CapitalBaseEntity,
  ClientEntity,
  ClientNoteEntity,
  ClientPhotoEntity,
  ClientReferenceEntity,
  ExpenseEntity,
  LoanEntity,
  PaymentEntity,
  RutaCobroDb,
  SaleEntity,
} from '../types/models';

export const STUDIO_AUTHORSHIP_SIGNATURE =
  '© Marea Mutante Studio — Dirigido por Rubén Correa | Ruta Cobro';

export const WORKER_BASE_URL =
  'https://rutacobro-pagos.ruben2001correa.workers.dev';

export const DEFAULT_SUBSCRIPTION_AMOUNT_COP = 15000;
export const PROMO_SUBSCRIPTION_AMOUNT_COP = 5000;

export const STORAGE_KEY_TEL = 'rutacobro_telefono_activo';
export const STORAGE_KEY_NOMBRE = 'rutacobro_nombre_activo';
export const STORAGE_KEY_DEVICE = 'rutacobro_device_id_v1';
export const STORAGE_KEY_PENDING_SYNC = 'rutacobro_pending_sync_v1';
export const STORAGE_KEY_PRE_RESTORE = 'rutacobro_pre_restore_backup_v1';
export const STORAGE_KEY_SUBSCRIPTION_CACHE = 'rutacobro_subscription_cache_v1';
export const STORAGE_KEY_LAST_PAYMENT_REF = 'rutacobro_ultima_referencia_pago_v1';
export const STORAGE_KEY_PROMO_CODE = 'rutacobro_promo_aplicada_v1';
export const STORAGE_KEY_PROMO_BY_PHONE = 'rutacobro_promo_por_tel_v1';

export interface StoredPaymentReference {
  telefono: string;
  referencia: string;
  ultimaReferenciaPago: string;
  referenciaPendiente: string;
  transactionId?: string;
  createdAt: number;
  confirmada?: boolean;
}

export interface WorkerSubscriptionState {
  activa: boolean;
  esDemo: boolean;
  diasRestantes: number;
  fechaVencimiento: string | null;
  telefono: string;
  nombre: string;
  dispositivo: string;
  tipoPlan?: string;
  referencia?: string;
  ultimaReferenciaPago?: string;
  referenciaPendiente?: string;
  ultimoPagoEstado?: string;
  ultimoPagoMensaje?: string;
  mensaje?: string;
}

export interface CrearPagoOrder {
  ok: boolean;
  telefono: string;
  monto?: number;
  currency: 'COP' | string;
  moneda?: string;
  amountInCents: number;
  amount_in_cents?: number;
  reference: string;
  signature: string;
  signatureIntegrity?: string;
  integritySignature?: string;
  integrity_signature?: string;
  publicKey?: string;
  public_key?: string;
  checkoutUrl?: string;
  paymentUrl?: string;
  checkout_url?: string;
  url?: string;
  error?: string;
}

export interface SubscriptionPromoInfo {
  code: string;
  amountCop: number;
  label: string;
}

export interface SyncMovimientoRecord extends Record<string, unknown> {
  _tipo:
    | 'abono'
    | 'credito'
    | 'venta'
    | 'caja_base'
    | 'caja_gasto'
    | 'nota'
    | 'foto'
    | 'referencia'
    | 'usuario';
}

export interface CloudBackupLog {
  fecha?: string;
  createdAt?: string;
  accion?: string;
  detalle?: string;
  mensaje?: string;
}

export interface CloudBackupResult {
  ok: boolean;
  status?: number;
  telefono: string;
  actualizadoEn: string | null;
  updatedAt?: string | null;
  clientes: ClientEntity[];
  movimientos: Array<Record<string, unknown>>;
  users?: AccountEntity[];
  capitalBases?: CapitalBaseEntity[];
  expenses?: ExpenseEntity[];
  clientNotes?: ClientNoteEntity[];
  clientPhotos?: ClientPhotoEntity[];
  clientReferences?: ClientReferenceEntity[];
  logs: Array<string | CloudBackupLog>;
  error?: string;
}

export function sanitizePlainText(input: string, maxLen = 80): string {
  return String(input || '')
    .replace(/[<>"'`\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function cleanColombianPhone(tel: string): string {
  const digitos = String(tel || '').replace(/\D/g, '');
  return digitos.length > 10 ? digitos.slice(-10) : digitos;
}

export function isValidColombianMobile(tel: string): boolean {
  const clean = cleanColombianPhone(tel);
  return /^3\d{9}$/.test(clean);
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'rc-server-device';
  try {
    const existing = localStorage.getItem(STORAGE_KEY_DEVICE);
    if (existing && /^[A-Za-z0-9_-]{6,64}$/.test(existing.trim())) {
      return existing.trim();
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `rc-${crypto.randomUUID()}`
        : `rc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(STORAGE_KEY_DEVICE, generated);
    return generated;
  } catch {
    return `rc-mem-${Date.now().toString(36)}`;
  }
}

export function getStoredPhone(): string {
  try {
    return cleanColombianPhone(localStorage.getItem(STORAGE_KEY_TEL) || '');
  } catch {
    return '';
  }
}

export function setStoredPhone(tel: string): void {
  try {
    const clean = cleanColombianPhone(tel);
    if (clean) localStorage.setItem(STORAGE_KEY_TEL, clean);
  } catch {
    // ignore
  }
}

export function getStoredCollectorName(): string {
  try {
    return sanitizePlainText(localStorage.getItem(STORAGE_KEY_NOMBRE) || '', 60);
  } catch {
    return '';
  }
}

export function setStoredCollectorName(name: string): void {
  try {
    const clean = sanitizePlainText(name, 60);
    if (clean) localStorage.setItem(STORAGE_KEY_NOMBRE, clean);
  } catch {
    // ignore
  }
}

const KNOWN_PROMO_CODES_5000 = new Set([
  'RUTA5000',
  'PROMO5000',
  'REGALO5000',
  'MAREA5000',
  'COBRO5000',
]);

export function normalizePromoCode(rawCode: string): string {
  return String(rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);
}

export function validateSubscriptionPromoCode(
  rawCode: string
):
  | { ok: true; promo: SubscriptionPromoInfo }
  | { ok: false; error: string } {
  const code = normalizePromoCode(rawCode);
  if (!code) {
    return {
      ok: false,
      error: 'Ingresa un código promocional o tarjeta de regalo.',
    };
  }

  if (KNOWN_PROMO_CODES_5000.has(code)) {
    return {
      ok: true,
      promo: {
        code,
        amountCop: PROMO_SUBSCRIPTION_AMOUNT_COP,
        label: `Código promocional ${code} ($5.000 COP / 30 días)`,
      },
    };
  }

  const isGiftCardPattern =
    /^(?:RC5K|RC-?5000|GIFT-?5000|REGALO)-[A-Z0-9]{4,12}(?:-[A-Z0-9]{2,8})?$/.test(
      code
    );
  if (isGiftCardPattern) {
    return {
      ok: true,
      promo: {
        code,
        amountCop: PROMO_SUBSCRIPTION_AMOUNT_COP,
        label: `Tarjeta de regalo ${code} ($5.000 COP / 30 días)`,
      },
    };
  }

  return {
    ok: false,
    error:
      'Código no válido. Verifica el código que te fue entregado e intenta nuevamente.',
  };
}

function readPromoByPhoneMap(): Record<string, SubscriptionPromoInfo> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROMO_BY_PHONE);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<SubscriptionPromoInfo>>;
    if (!parsed || typeof parsed !== 'object') return {};
    const cleanMap: Record<string, SubscriptionPromoInfo> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const tel = cleanColombianPhone(k);
      const check = validateSubscriptionPromoCode(v?.code || '');
      if (isValidColombianMobile(tel) && check.ok) {
        cleanMap[tel] = check.promo;
      }
    }
    return cleanMap;
  } catch {
    return {};
  }
}

export function getStoredPromoCode(telefono?: string): SubscriptionPromoInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const targetTel = cleanColombianPhone(telefono || getStoredPhone() || '');
    if (isValidColombianMobile(targetTel)) {
      const map = readPromoByPhoneMap();
      if (map[targetTel]) {
        return map[targetTel];
      }
    }
    const raw = localStorage.getItem(STORAGE_KEY_PROMO_CODE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SubscriptionPromoInfo>;
    const check = validateSubscriptionPromoCode(parsed.code || '');
    if (!check.ok) {
      localStorage.removeItem(STORAGE_KEY_PROMO_CODE);
      return null;
    }
    if (isValidColombianMobile(targetTel)) {
      const map = readPromoByPhoneMap();
      map[targetTel] = check.promo;
      localStorage.setItem(STORAGE_KEY_PROMO_BY_PHONE, JSON.stringify(map));
      localStorage.removeItem(STORAGE_KEY_PROMO_CODE);
    }
    return check.promo;
  } catch {
    return null;
  }
}

export function setStoredPromoCode(
  promo: SubscriptionPromoInfo | null,
  telefono?: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const targetTel = cleanColombianPhone(telefono || getStoredPhone() || '');
    if (isValidColombianMobile(targetTel)) {
      const map = readPromoByPhoneMap();
      if (!promo) {
        delete map[targetTel];
        localStorage.removeItem(STORAGE_KEY_PROMO_CODE);
      } else {
        map[targetTel] = promo;
        localStorage.removeItem(STORAGE_KEY_PROMO_CODE);
      }
      localStorage.setItem(STORAGE_KEY_PROMO_BY_PHONE, JSON.stringify(map));
      return;
    }
    if (!promo) {
      localStorage.removeItem(STORAGE_KEY_PROMO_CODE);
    } else {
      localStorage.setItem(STORAGE_KEY_PROMO_CODE, JSON.stringify(promo));
    }
  } catch {
    // ignore
  }
}

export function normalizeWompiPaymentStatus(raw?: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase();
}

export function isRejectedPaymentStatus(raw?: string): boolean {
  const s = normalizeWompiPaymentStatus(raw);
  return (
    s === 'DECLINED' ||
    s === 'VOIDED' ||
    s === 'ERROR' ||
    s === 'CANCELLED' ||
    s === 'CANCELED' ||
    s === 'REJECTED' ||
    s === 'FAILED'
  );
}

const DEFAULT_LAST_PAYMENT_REF_TTL_MS = 24 * 60 * 60 * 1000;
let inMemoryLastPaymentRef: StoredPaymentReference | null = null;

export function saveLastPaymentReference(params: {
  telefono: string;
  referencia: string;
  transactionId?: string;
  confirmada?: boolean;
}): StoredPaymentReference | null {
  const tel = cleanColombianPhone(params.telefono);
  const ref = sanitizePlainText(params.referencia, 120);
  if (!isValidColombianMobile(tel) || !ref) return null;

  const existing = getLastPaymentReferenceRaw();
  const txId = sanitizePlainText(
    params.transactionId ||
      (existing && existing.referencia === ref ? existing.transactionId || '' : ''),
    80
  );

  const record: StoredPaymentReference = {
    telefono: tel,
    referencia: ref,
    ultimaReferenciaPago: ref,
    referenciaPendiente: params.confirmada ? '' : ref,
    ...(txId ? { transactionId: txId } : {}),
    createdAt:
      existing && existing.referencia === ref && existing.createdAt
        ? existing.createdAt
        : Date.now(),
    confirmada: Boolean(params.confirmada),
  };

  inMemoryLastPaymentRef = record;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_LAST_PAYMENT_REF, JSON.stringify(record));
    } catch {
      // ignore storage quota errors
    }
  }
  return record;
}

function getLastPaymentReferenceRaw(): StoredPaymentReference | null {
  if (inMemoryLastPaymentRef) {
    return inMemoryLastPaymentRef;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LAST_PAYMENT_REF);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPaymentReference>;
    const tel = cleanColombianPhone(parsed.telefono || '');
    const ref = sanitizePlainText(
      parsed.referencia ||
        parsed.referenciaPendiente ||
        parsed.ultimaReferenciaPago ||
        '',
      120
    );
    if (!isValidColombianMobile(tel) || !ref || !parsed.createdAt) {
      localStorage.removeItem(STORAGE_KEY_LAST_PAYMENT_REF);
      return null;
    }
    const normalized: StoredPaymentReference = {
      telefono: tel,
      referencia: ref,
      ultimaReferenciaPago: sanitizePlainText(
        parsed.ultimaReferenciaPago || ref,
        120
      ),
      referenciaPendiente: parsed.confirmada
        ? ''
        : sanitizePlainText(parsed.referenciaPendiente || ref, 120),
      ...(parsed.transactionId
        ? { transactionId: sanitizePlainText(parsed.transactionId, 80) }
        : {}),
      createdAt: Number(parsed.createdAt) || Date.now(),
      confirmada: Boolean(parsed.confirmada),
    };
    inMemoryLastPaymentRef = normalized;
    return normalized;
  } catch {
    return null;
  }
}

export function getLastPaymentReference(
  expectedPhone?: string,
  maxAgeMs = DEFAULT_LAST_PAYMENT_REF_TTL_MS
): StoredPaymentReference | null {
  const record = getLastPaymentReferenceRaw();
  if (!record) return null;
  if (record.confirmada || !record.referenciaPendiente) return null;
  if (Date.now() - record.createdAt > maxAgeMs) {
    clearLastPaymentReference();
    return null;
  }
  const cleanExpected = expectedPhone ? cleanColombianPhone(expectedPhone) : '';
  if (cleanExpected && isValidColombianMobile(cleanExpected)) {
    if (record.telefono !== cleanExpected) return null;
  }
  return record;
}

export function markLastPaymentReferenceConfirmed(referencia?: string): void {
  const existing = getLastPaymentReferenceRaw();
  if (!existing) return;
  if (referencia && existing.referencia !== sanitizePlainText(referencia, 120)) {
    return;
  }
  const updated: StoredPaymentReference = {
    ...existing,
    referenciaPendiente: '',
    confirmada: true,
  };
  inMemoryLastPaymentRef = updated;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_LAST_PAYMENT_REF, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }
}

export function clearLastPaymentReference(referencia?: string): void {
  const existing = getLastPaymentReferenceRaw();
  if (
    referencia &&
    existing &&
    existing.referencia !== sanitizePlainText(referencia, 120)
  ) {
    return;
  }
  inMemoryLastPaymentRef = null;
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(STORAGE_KEY_LAST_PAYMENT_REF);
    } catch {
      // ignore
    }
  }
}

export function getStoredSubscriptionCache(): WorkerSubscriptionState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SUBSCRIPTION_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkerSubscriptionState>;
    const tel = cleanColombianPhone(parsed.telefono || '');
    if (!isValidColombianMobile(tel)) return null;
    if (parsed.fechaVencimiento) {
      const exp = new Date(parsed.fechaVencimiento);
      if (!Number.isNaN(exp.getTime()) && exp.getTime() < Date.now()) {
        return {
          activa: false,
          esDemo: Boolean(parsed.esDemo),
          diasRestantes: 0,
          fechaVencimiento: parsed.fechaVencimiento,
          telefono: tel,
          nombre: sanitizePlainText(parsed.nombre || 'Cobrador', 60),
          dispositivo: sanitizePlainText(parsed.dispositivo || '', 64),
          tipoPlan: parsed.tipoPlan,
          referencia: parsed.referencia,
        };
      }
    }
    return {
      activa: Boolean(parsed.activa),
      esDemo: Boolean(parsed.esDemo),
      diasRestantes: Math.max(0, Number(parsed.diasRestantes ?? 0) || 0),
      fechaVencimiento: parsed.fechaVencimiento ?? null,
      telefono: tel,
      nombre: sanitizePlainText(parsed.nombre || 'Cobrador', 60),
      dispositivo: sanitizePlainText(parsed.dispositivo || '', 64),
      tipoPlan: parsed.tipoPlan,
      referencia: parsed.referencia,
      ...(parsed.ultimaReferenciaPago
        ? { ultimaReferenciaPago: parsed.ultimaReferenciaPago }
        : {}),
      ...(parsed.referenciaPendiente
        ? { referenciaPendiente: parsed.referenciaPendiente }
        : {}),
    };
  } catch {
    return null;
  }
}

export function setStoredSubscriptionCache(
  state: WorkerSubscriptionState
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_SUBSCRIPTION_CACHE, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export type WorkerErrorKind =
  | 'timeout'
  | 'network'
  | 'http'
  | 'parse'
  | 'validation'
  | 'order_invalid';

export interface WorkerFetchResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
  errorKind?: WorkerErrorKind;
  diagnostic?: string;
}

export function isAppOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 25000
): Promise<WorkerFetchResult<T>> {
  const endpointPath = (() => {
    try {
      return new URL(url).pathname;
    } catch {
      return url.split('?')[0];
    }
  })();

  if (!isAppOnline()) {
    const diagnostic = `Sin conexión a internet (offline) al consultar ${endpointPath}`;
    return {
      ok: false,
      status: 0,
      data: null,
      errorKind: 'network',
      diagnostic,
      error: 'Sin conexión a internet (modo offline).',
    };
  }

  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? window.setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const res = await fetch(url, {
      ...init,
      signal: controller?.signal,
    });
    const text = await res.text();
    let parsed: T | null = null;
    try {
      parsed = text ? (JSON.parse(text) as T) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const serverMsg =
        (parsed as { error?: string; message?: string } | null)?.error ||
        (parsed as { error?: string; message?: string } | null)?.message;
      const diagnostic = `Error HTTP ${res.status} en ${endpointPath}${
        serverMsg ? ` (${serverMsg})` : ''
      }`;
      console.warn('[RutaCobro][API]', diagnostic);
      return {
        ok: false,
        status: res.status,
        data: parsed,
        errorKind: 'http',
        diagnostic,
        error:
          serverMsg ||
          `Error HTTP ${res.status} al conectar con el servidor de pagos.`,
      };
    }

    if (!parsed) {
      const diagnostic = `Respuesta no JSON o vacía (HTTP ${res.status}) en ${endpointPath}`;
      console.warn('[RutaCobro][API]', diagnostic);
      return {
        ok: false,
        status: res.status,
        data: null,
        errorKind: 'parse',
        diagnostic,
        error: 'Respuesta inválida del servidor.',
      };
    }

    return { ok: true, status: res.status, data: parsed };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      const diagnostic = `Timeout tras ${timeoutMs}ms en ${endpointPath}`;
      console.warn('[RutaCobro][API]', diagnostic);
      return {
        ok: false,
        status: 0,
        data: null,
        errorKind: 'timeout',
        diagnostic,
        error: 'Tiempo de espera agotado (timeout) al conectar con el servidor.',
      };
    }
    const rawDetail =
      err instanceof Error && err.message ? err.message : 'Network request failed';
    const diagnostic = `Rechazo de red en ${endpointPath}: ${rawDetail}`;
    console.error('[RutaCobro][API]', diagnostic, err);
    return {
      ok: false,
      status: 0,
      data: null,
      errorKind: 'network',
      diagnostic,
      error: `Rechazo de red o sin conexión (${rawDetail}).`,
    };
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

async function fetchJsonWithVpnRetry<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 25000,
  retries = 1
): Promise<WorkerFetchResult<T>> {
  let attempt = 0;
  while (true) {
    const res = await fetchJsonWithTimeout<T>(url, init, timeoutMs);
    const isTransient = res.status === 0 || res.status >= 500;
    if (res.ok || !isTransient || attempt >= retries) {
      return res;
    }
    attempt += 1;
    console.info(
      `[RutaCobro][API] Reintento #${attempt} tras fallo transitorio: ${
        res.diagnostic || res.error || 'desconocido'
      }`
    );
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 650);
    });
  }
}

export function computeFallbackExpiration(diasRestantes: number): string | null {
  if (!Number.isFinite(diasRestantes) || diasRestantes <= 0) return null;
  const d = new Date();
  d.setDate(d.getDate() + Math.round(diasRestantes));
  return d.toISOString().slice(0, 10);
}

export function formatDisplayDate(rawDate: string | null | undefined): string {
  if (!rawDate) return 'No disponible';
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return rawDate;
  return parsed.toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

export function formatDisplayDateTime(rawDate: string | null | undefined): string {
  if (!rawDate) return 'Sin fecha';
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return rawDate;
  return parsed.toLocaleString('es-CO', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface RawEstadoResponse {
  ok?: boolean;
  activa?: boolean;
  esDemo?: boolean;
  demo?: boolean;
  tipoPlan?: string;
  plan?: string;
  diasRestantes?: number;
  fechaVencimiento?: string;
  venceEl?: string;
  expiraEn?: string;
  fechaFin?: string;
  vencimiento?: string;
  telefono?: string;
  nombre?: string;
  referencia?: string;
  reference?: string;
  ultimaReferencia?: string;
  ultimoPagoEstado?: string;
  ultimoEstadoPago?: string;
  estadoPago?: string;
  transactionStatus?: string;
  paymentStatus?: string;
  ultimoPagoMensaje?: string;
  mensaje?: string;
  error?: string;
}

export async function fetchSubscriptionStatus(params: {
  telefono: string;
  nombre?: string;
  dispositivo?: string;
  referencia?: string;
  transactionId?: string;
}): Promise<{
  ok: boolean;
  state: WorkerSubscriptionState;
  error?: string;
  errorKind?: WorkerErrorKind;
  diagnostic?: string;
}> {
  const tel = cleanColombianPhone(params.telefono);
  const dispositivo = sanitizePlainText(
    params.dispositivo || getOrCreateDeviceId(),
    64
  );
  const nombre = sanitizePlainText(
    params.nombre || getStoredCollectorName() || 'Cobrador',
    60
  );
  const cleanRef = sanitizePlainText(params.referencia || '', 80);
  const cleanTxId = sanitizePlainText(params.transactionId || '', 80);

  if (!isValidColombianMobile(tel)) {
    return {
      ok: false,
      state: {
        activa: false,
        esDemo: false,
        diasRestantes: 0,
        fechaVencimiento: null,
        telefono: tel,
        nombre,
        dispositivo,
      },
      errorKind: 'validation',
      error: 'Ingresa un celular colombiano válido de 10 dígitos (debe iniciar en 3).',
      diagnostic: `Celular inválido (${tel || 'vacío'})`,
    };
  }

  setStoredPhone(tel);
  if (nombre) setStoredCollectorName(nombre);

  const query = new URLSearchParams({
    telefono: tel,
    nombre,
    dispositivo,
  });
  if (cleanRef) {
    query.set('referencia', cleanRef);
  }
  if (cleanTxId) {
    query.set('txId', cleanTxId);
  }

  const res = await fetchJsonWithVpnRetry<RawEstadoResponse>(
    `${WORKER_BASE_URL}/estado?${query.toString()}`,
    { method: 'GET', cache: 'no-store' },
    25000,
    1
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      state: {
        activa: false,
        esDemo: false,
        diasRestantes: 0,
        fechaVencimiento: null,
        telefono: tel,
        nombre,
        dispositivo,
      },
      errorKind: res.errorKind,
      error: res.error || 'No se pudo verificar el estado de suscripción.',
      diagnostic: res.diagnostic,
    };
  }

  const d = res.data;
  const activa = Boolean(d.activa);
  const rawPlan = String(d.tipoPlan || d.plan || '').trim().toLowerCase();
  const isPaidPlan =
    rawPlan === 'mensual' ||
    rawPlan === 'pagado' ||
    rawPlan === 'pagada' ||
    rawPlan === 'paid' ||
    rawPlan === 'pro' ||
    rawPlan === 'suscripcion';
  const esDemo = isPaidPlan ? false : Boolean(d.esDemo ?? d.demo);
  const diasRestantes = activa
    ? Math.max(0, Number(d.diasRestantes ?? (!esDemo ? 30 : 0)) || 0)
    : 0;
  const rawExp =
    d.fechaVencimiento ||
    d.venceEl ||
    d.expiraEn ||
    d.fechaFin ||
    d.vencimiento ||
    (activa ? computeFallbackExpiration(diasRestantes) : null);
  const ultimoPagoEstado = normalizeWompiPaymentStatus(
    d.ultimoPagoEstado ||
      d.ultimoEstadoPago ||
      d.estadoPago ||
      d.transactionStatus ||
      d.paymentStatus
  );
  const storedRef = getLastPaymentReference(cleanColombianPhone(d.telefono || tel));

  const nextState: WorkerSubscriptionState = {
    activa,
    esDemo,
    diasRestantes,
    fechaVencimiento: rawExp,
    telefono: cleanColombianPhone(d.telefono || tel),
    nombre: (d.nombre || nombre).trim(),
    dispositivo,
    ...(rawPlan ? { tipoPlan: rawPlan } : {}),
    ...(d.referencia || d.reference || d.ultimaReferencia
      ? { referencia: d.referencia || d.reference || d.ultimaReferencia }
      : {}),
    ...(storedRef?.ultimaReferenciaPago
      ? { ultimaReferenciaPago: storedRef.ultimaReferenciaPago }
      : {}),
    ...(storedRef?.referenciaPendiente
      ? { referenciaPendiente: storedRef.referenciaPendiente }
      : {}),
    ...(ultimoPagoEstado ? { ultimoPagoEstado } : {}),
    ...(d.ultimoPagoMensaje ? { ultimoPagoMensaje: d.ultimoPagoMensaje } : {}),
    mensaje: d.mensaje,
  };
  setStoredSubscriptionCache(nextState);

  return {
    ok: true,
    state: nextState,
  };
}

interface RawVerificarPagoResponse {
  ok?: boolean;
  aprobada?: boolean;
  approved?: boolean;
  activa?: boolean;
  esDemo?: boolean;
  demo?: boolean;
  diasRestantes?: number;
  tipoPlan?: string;
  plan?: string;
  fechaVencimiento?: string;
  venceEl?: string;
  expiraEn?: string;
  fechaFin?: string;
  vencimiento?: string;
  telefono?: string;
  nombre?: string;
  referencia?: string;
  reference?: string;
  estado?: string;
  status?: string;
  transactionStatus?: string;
  ultimoPagoEstado?: string;
  statusMessage?: string;
  ultimoPagoMensaje?: string;
  mensaje?: string;
  error?: string;
}

export interface VerifyPaymentWorkerResult {
  ok: boolean;
  confirmed: boolean;
  rejected: boolean;
  aprobada: boolean;
  activa: boolean;
  paymentStatus?: string;
  message?: string;
  state: WorkerSubscriptionState | null;
  error?: string;
  diagnostic?: string;
}

export async function verifyPaymentWithWorker(params: {
  telefono: string;
  referencia: string;
  nombre?: string;
  dispositivo?: string;
  hadActivePaid?: boolean;
  previousDays?: number;
  retries?: number;
}): Promise<VerifyPaymentWorkerResult> {
  const tel = cleanColombianPhone(params.telefono);
  const ref = sanitizePlainText(params.referencia, 120);
  const dispositivo = sanitizePlainText(
    params.dispositivo || getOrCreateDeviceId(),
    64
  );
  const nombre = sanitizePlainText(
    params.nombre || getStoredCollectorName() || 'Cobrador',
    60
  );

  if (!ref || (!isValidColombianMobile(tel) && !ref)) {
    return {
      ok: false,
      confirmed: false,
      rejected: false,
      aprobada: false,
      activa: false,
      state: null,
      error: 'Falta teléfono válido o referencia de pago para verificar.',
      diagnostic: `verifyPaymentWithWorker parámetros inválidos (tel=${tel || 'vacío'}, ref=${ref || 'vacía'})`,
    };
  }

  const query = new URLSearchParams({
    reference: ref,
    referencia: ref,
    ...(isValidColombianMobile(tel) ? { telefono: tel } : {}),
  });

  const url = `${WORKER_BASE_URL}/verificar-pago?${query.toString()}`;
  const res =
    (params.retries ?? 0) > 0
      ? await fetchJsonWithVpnRetry<RawVerificarPagoResponse>(
          url,
          { method: 'GET', cache: 'no-store' },
          20000,
          params.retries ?? 1
        )
      : await fetchJsonWithTimeout<RawVerificarPagoResponse>(
          url,
          { method: 'GET', cache: 'no-store' },
          15000
        );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      confirmed: false,
      rejected: false,
      aprobada: false,
      activa: false,
      state: null,
      error: res.error || 'No se pudo consultar /verificar-pago.',
      diagnostic: res.diagnostic,
    };
  }

  const d = res.data;
  const rawPlan = String(d.tipoPlan || d.plan || '').trim().toLowerCase();
  const isExplicitDemo =
    rawPlan === 'demo' ||
    rawPlan === 'trial' ||
    rawPlan === 'prueba' ||
    Boolean(d.esDemo ?? d.demo);
  const rawTxStatus = normalizeWompiPaymentStatus(
    d.ultimoPagoEstado || d.transactionStatus || d.estado || d.status
  );
  const aprobada = Boolean(
    d.aprobada ?? d.approved ?? (rawTxStatus === 'APPROVED')
  );
  const rawActiva = Boolean(d.activa);
  const rejected = !aprobada && isRejectedPaymentStatus(rawTxStatus);

  // Confirmar si /verificar-pago responde ok: true y aprobada: true (o activa: true en plan pagado)
  const isRenewalNotYetApplied =
    !aprobada &&
    Boolean(params.hadActivePaid) &&
    Number(d.diasRestantes ?? 0) <= Number(params.previousDays ?? 0);

  const confirmed = Boolean(
    d.ok !== false &&
      !rejected &&
      (aprobada || (rawActiva && !isExplicitDemo && !isRenewalNotYetApplied))
  );

  if (!confirmed) {
    return {
      ok: Boolean(d.ok ?? true),
      confirmed: false,
      rejected,
      aprobada,
      activa: rawActiva,
      ...(rawTxStatus ? { paymentStatus: rawTxStatus } : {}),
      ...(d.ultimoPagoMensaje || d.statusMessage || d.mensaje || d.error
        ? {
            message:
              d.ultimoPagoMensaje || d.statusMessage || d.mensaje || d.error,
          }
        : {}),
      state: null,
      ...(d.error ? { error: d.error } : {}),
    };
  }

  const diasRestantes = Math.max(1, Number(d.diasRestantes ?? 30) || 30);
  const fechaVencimiento =
    d.fechaVencimiento ||
    d.venceEl ||
    d.expiraEn ||
    d.fechaFin ||
    d.vencimiento ||
    computeFallbackExpiration(diasRestantes);
  const resolvedPhone = cleanColombianPhone(d.telefono || tel);
  const resolvedRef = d.referencia || d.reference || ref;
  const resolvedPlan =
    rawPlan && !isExplicitDemo ? rawPlan : 'pagada';

  const nextState: WorkerSubscriptionState = {
    activa: true,
    esDemo: false,
    diasRestantes,
    fechaVencimiento,
    telefono: resolvedPhone,
    nombre: (d.nombre || nombre).trim(),
    dispositivo,
    tipoPlan: resolvedPlan,
    referencia: resolvedRef,
    ultimaReferenciaPago: resolvedRef,
    ultimoPagoEstado: aprobada ? 'APPROVED' : rawTxStatus || 'APPROVED',
    ...(d.ultimoPagoMensaje || d.statusMessage
      ? { ultimoPagoMensaje: d.ultimoPagoMensaje || d.statusMessage }
      : {}),
    ...(d.mensaje ? { mensaje: d.mensaje } : {}),
  };

  setStoredPhone(resolvedPhone);
  if (nombre) setStoredCollectorName(nombre);
  markLastPaymentReferenceConfirmed(resolvedRef);
  setStoredSubscriptionCache(nextState);

  return {
    ok: true,
    confirmed: true,
    rejected: false,
    aprobada: true,
    activa: true,
    paymentStatus: nextState.ultimoPagoEstado,
    ...(d.mensaje ? { message: d.mensaje } : {}),
    state: nextState,
  };
}

export async function createSubscriptionOrder(
  telefono: string,
  montoCop: number = DEFAULT_SUBSCRIPTION_AMOUNT_COP,
  promoCode?: string
): Promise<
  | { ok: true; order: CrearPagoOrder; rawOrderJson?: unknown }
  | {
      ok: false;
      error: string;
      errorKind: WorkerErrorKind;
      status: number;
      diagnostic: string;
      rawOrderJson?: unknown;
    }
> {
  const tel = cleanColombianPhone(telefono);
  if (!isValidColombianMobile(tel)) {
    const diagnostic = `Teléfono inválido para orden (${tel || 'vacío'})`;
    console.warn('[RutaCobro][Pago]', diagnostic);
    return {
      ok: false,
      errorKind: 'validation',
      status: 0,
      diagnostic,
      error: 'Ingresa un celular colombiano válido de 10 dígitos (inicia en 3).',
    };
  }

  const hasValidPromo = Boolean(
    promoCode && validateSubscriptionPromoCode(promoCode).ok
  );
  const resolvedMontoCop =
    hasValidPromo && Math.round(montoCop) === PROMO_SUBSCRIPTION_AMOUNT_COP
      ? PROMO_SUBSCRIPTION_AMOUNT_COP
      : DEFAULT_SUBSCRIPTION_AMOUNT_COP;

  setStoredPhone(tel);
  const requestUrl = `${WORKER_BASE_URL}/crear-pago?telefono=${encodeURIComponent(
    tel
  )}&monto=${encodeURIComponent(String(resolvedMontoCop))}`;
  const res = await fetchJsonWithVpnRetry<CrearPagoOrder>(
    requestUrl,
    { method: 'GET', cache: 'no-store' },
    25000,
    1
  );

  if (!res.ok || !res.data) {
    const diagnostic =
      res.diagnostic ||
      `Fallo al consultar /crear-pago (status=${res.status}, error=${
        res.error || 'sin detalle'
      })`;
    console.error('[RutaCobro][Pago] createSubscriptionOrder falló:', diagnostic);
    return {
      ok: false,
      errorKind: res.errorKind || 'network',
      status: res.status,
      diagnostic,
      error: res.error || 'No se pudo generar la orden de pago en el servidor.',
    };
  }

  const cleanOrderString = (value: unknown): string => {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    const trimmed = String(value).trim();
    if (!trimmed) return '';
    const lower = trimmed.toLowerCase();
    if (lower === 'undefined' || lower === 'null' || lower === 'nan') {
      return '';
    }
    return trimmed;
  };

  const order = res.data;
  const rawRecord = order as unknown as Record<string, unknown>;
  const nestedWompi =
    rawRecord.wompi && typeof rawRecord.wompi === 'object'
      ? (rawRecord.wompi as Record<string, unknown>)
      : null;

  // Tomar exactamente data.checkoutUrl (o data.paymentUrl como respaldo) sin recortar ni alterar signature:integrity
  const rawCheckoutCandidate =
    cleanOrderString(rawRecord.checkoutUrl) ||
    cleanOrderString(rawRecord.paymentUrl) ||
    cleanOrderString(rawRecord.checkout_url) ||
    cleanOrderString(nestedWompi?.checkoutUrl) ||
    cleanOrderString(nestedWompi?.paymentUrl) ||
    cleanOrderString(nestedWompi?.checkout_url);

  let parsedCheckoutUrl: URL | null = null;
  let validDirectCheckoutUrl: string | undefined;
  let checkoutUrlInvalidReason = '';

  if (!rawCheckoutCandidate) {
    checkoutUrlInvalidReason =
      'El servidor no devolvió data.checkoutUrl ni data.paymentUrl.';
  } else {
    const lowerUrl = rawCheckoutCandidate.toLowerCase();
    const hasForbiddenPath =
      lowerUrl.includes('/estado') ||
      lowerUrl.includes('/crear-pago') ||
      lowerUrl.includes('/verificar-pago') ||
      lowerUrl.includes('/sync-cartera') ||
      lowerUrl.includes('/respaldo');

    if (lowerUrl.includes('undefined') || hasForbiddenPath) {
      checkoutUrlInvalidReason =
        'La URL de checkout devuelta por el servidor contiene valores inválidos o apunta a un endpoint interno.';
    } else {
      try {
        const candidate = new URL(rawCheckoutCandidate);
        const normalizedPath = candidate.pathname.replace(/\/+$/, '');
        const isBareHostedBase =
          candidate.hostname.toLowerCase().endsWith('wompi.co') &&
          (normalizedPath === '' || normalizedPath === '/p') &&
          candidate.searchParams.toString().length === 0;
        let hasNullOrUndefinedParam = false;
        for (const [k, v] of candidate.searchParams.entries()) {
          const valLower = v.trim().toLowerCase();
          if (
            !k.trim() ||
            valLower === 'undefined' ||
            valLower === 'null' ||
            valLower === 'nan'
          ) {
            hasNullOrUndefinedParam = true;
            break;
          }
        }
        if (candidate.protocol !== 'https:') {
          checkoutUrlInvalidReason = 'La URL de checkout debe usar HTTPS.';
        } else if (isBareHostedBase) {
          checkoutUrlInvalidReason =
            'El servidor devolvió una URL base sin parámetros de pago.';
        } else if (hasNullOrUndefinedParam) {
          checkoutUrlInvalidReason =
            'La URL de checkout contiene parámetros undefined o null.';
        } else if (candidate.hostname.toLowerCase().endsWith('wompi.co')) {
          const urlSig =
            candidate.searchParams.get('signature:integrity')?.trim() || '';
          const urlAmt = Number(
            candidate.searchParams.get('amount-in-cents') || '0'
          );
          const urlRef = candidate.searchParams.get('reference')?.trim() || '';
          const urlPub = candidate.searchParams.get('public-key')?.trim() || '';
          if (!urlSig) {
            checkoutUrlInvalidReason =
              'La URL de Wompi recibida no contiene signature:integrity requerida.';
          } else if (!urlPub.startsWith('pub_') || !urlRef) {
            checkoutUrlInvalidReason =
              'La URL de Wompi recibida está incompleta (falta public-key o reference).';
          } else if (
            !Number.isFinite(urlAmt) ||
            Math.round(urlAmt) !== resolvedMontoCop * 100
          ) {
            checkoutUrlInvalidReason = `El monto de la URL de Wompi (${Math.round(
              urlAmt / 100
            )} COP) no coincide con $${resolvedMontoCop.toLocaleString(
              'es-CO'
            )} COP.`;
          } else {
            parsedCheckoutUrl = candidate;
            validDirectCheckoutUrl = rawCheckoutCandidate;
          }
        } else {
          parsedCheckoutUrl = candidate;
          validDirectCheckoutUrl = rawCheckoutCandidate;
        }
      } catch {
        checkoutUrlInvalidReason = 'La URL de checkout tiene formato inválido.';
      }
    }
  }

  const fromCheckoutParam = (key: string): string =>
    parsedCheckoutUrl
      ? cleanOrderString(parsedCheckoutUrl.searchParams.get(key))
      : '';

  const resolvedReference =
    cleanOrderString(rawRecord.reference) ||
    cleanOrderString(rawRecord.referencia) ||
    cleanOrderString(nestedWompi?.reference) ||
    cleanOrderString(nestedWompi?.referencia) ||
    fromCheckoutParam('reference');

  const resolvedSignature =
    cleanOrderString(rawRecord.signature) ||
    cleanOrderString(rawRecord.signatureIntegrity) ||
    cleanOrderString(rawRecord.integritySignature) ||
    cleanOrderString(rawRecord.integrity_signature) ||
    cleanOrderString(rawRecord.integridad) ||
    cleanOrderString(nestedWompi?.signature) ||
    cleanOrderString(nestedWompi?.signatureIntegrity) ||
    cleanOrderString(nestedWompi?.integritySignature) ||
    cleanOrderString(nestedWompi?.integrity_signature) ||
    fromCheckoutParam('signature:integrity');

  const rawAmountCandidate =
    rawRecord.amountInCents ??
    rawRecord.amount_in_cents ??
    nestedWompi?.amountInCents ??
    nestedWompi?.amount_in_cents ??
    (fromCheckoutParam('amount-in-cents') || undefined);
  const cleanedAmountStr = cleanOrderString(rawAmountCandidate);
  const resolvedAmountInCents = cleanedAmountStr
    ? Number(cleanedAmountStr)
    : resolvedMontoCop * 100;

  const rawCurrencyCandidate =
    rawRecord.currency ??
    rawRecord.moneda ??
    nestedWompi?.currency ??
    nestedWompi?.moneda ??
    (fromCheckoutParam('currency') || undefined);
  const resolvedCurrency =
    cleanOrderString(rawCurrencyCandidate).toUpperCase() || 'COP';

  const resolvedPublicKey =
    cleanOrderString(rawRecord.publicKey) ||
    cleanOrderString(rawRecord.public_key) ||
    cleanOrderString(rawRecord.wompiPublicKey) ||
    cleanOrderString(rawRecord.llavePublica) ||
    cleanOrderString(nestedWompi?.publicKey) ||
    cleanOrderString(nestedWompi?.public_key) ||
    fromCheckoutParam('public-key') ||
    undefined;

  if (order.ok === false || !validDirectCheckoutUrl) {
    const diagnostic = `Orden inválida de /crear-pago (ok=${String(
      order.ok
    )}, monto=${resolvedMontoCop}, urlErr=${
      checkoutUrlInvalidReason || 'sin_url'
    }${order.error ? `, msg=${order.error}` : ''})`;
    console.error('[RutaCobro][Pago]', diagnostic);
    return {
      ok: false,
      errorKind: 'order_invalid',
      status: res.status,
      diagnostic,
      rawOrderJson: res.data,
      error:
        order.error ||
        checkoutUrlInvalidReason ||
        'El servidor no devolvió una URL válida de pago (checkoutUrl / paymentUrl).',
    };
  }

  const resolvedPhone = cleanColombianPhone(
    cleanOrderString(rawRecord.telefono) || tel
  );
  if (resolvedReference) {
    saveLastPaymentReference({
      telefono: resolvedPhone,
      referencia: resolvedReference,
    });
  }

  return {
    ok: true,
    rawOrderJson: res.data,
    order: {
      ...order,
      ok: true,
      telefono: resolvedPhone,
      monto: resolvedMontoCop,
      currency: resolvedCurrency,
      amountInCents:
        Number.isFinite(resolvedAmountInCents) && resolvedAmountInCents > 0
          ? Math.round(resolvedAmountInCents)
          : resolvedMontoCop * 100,
      reference: resolvedReference,
      signature: resolvedSignature,
      ...(resolvedPublicKey ? { publicKey: resolvedPublicKey } : {}),
      checkoutUrl: validDirectCheckoutUrl,
    },
  };
}

export function sanitizeUsersForSync(
  accounts: AccountEntity[] = []
): AccountEntity[] {
  const seenIds = new Set<number>();
  const out: AccountEntity[] = [];
  for (let i = 0; i < accounts.length; i++) {
    const raw = accounts[i];
    if (!raw || typeof raw !== 'object') continue;
    const id = Number(raw.id) || i + 1;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    const role = raw.role === 'TITULAR' || raw.role === 'COBRADOR'
      ? raw.role
      : id === 1
      ? 'TITULAR'
      : 'COBRADOR';
    const cleanRoute =
      sanitizePlainText(String(raw.routeCode || 'RUTA-01'), 24).toUpperCase() ||
      'RUTA-01';
    const assignedRoutes = Array.isArray(raw.assignedRoutes)
      ? raw.assignedRoutes
          .map((r) => sanitizePlainText(String(r || ''), 24).toUpperCase())
          .filter(Boolean)
      : role === 'COBRADOR'
      ? [cleanRoute]
      : [];
    const cleanOwner = cleanColombianPhone(String(raw.ownerPhone || ''));
    const cleanCollectorPhone = cleanColombianPhone(
      String(raw.collectorPhone || '')
    );
    const sanitized: AccountEntity = {
      id,
      username: sanitizePlainText(String(raw.username || `user_${id}`), 40),
      ...(typeof raw.pinHash === 'string' && raw.pinHash
        ? { pinHash: raw.pinHash }
        : {}),
      ...(typeof raw.pinSalt === 'string' && raw.pinSalt
        ? { pinSalt: raw.pinSalt }
        : {}),
      role,
      ...(cleanOwner ? { ownerPhone: cleanOwner } : {}),
      ...(cleanCollectorPhone ? { collectorPhone: cleanCollectorPhone } : {}),
      assignedRoutes,
      isActive: raw.isActive !== false,
      fullName: sanitizePlainText(String(raw.fullName || raw.username || ''), 60),
      routeCode: cleanRoute,
      canRegisterPayments: Boolean(raw.canRegisterPayments),
      canChangePaymentDate: Boolean(raw.canChangePaymentDate),
      canRegisterLoans: Boolean(raw.canRegisterLoans),
      canDeleteLoans: Boolean(raw.canDeleteLoans),
      canModifyClients: Boolean(raw.canModifyClients),
      canViewCash: Boolean(raw.canViewCash),
      canCreateClients: Boolean(raw.canCreateClients),
      canDeleteClients: Boolean(raw.canDeleteClients),
    };
    out.push(sanitized);
  }
  return out;
}

export function buildMovimientosPayload(db: RutaCobroDb): SyncMovimientoRecord[] {
  const loans: SyncMovimientoRecord[] = (db.loans || []).map((l: LoanEntity) => ({
    ...l,
    _tipo: 'credito',
  }));
  const payments: SyncMovimientoRecord[] = (db.payments || []).map((p: PaymentEntity) => ({
    ...p,
    _tipo: 'abono',
  }));
  const sales: SyncMovimientoRecord[] = (db.sales || []).map((s: SaleEntity) => ({
    ...s,
    _tipo: 'venta',
  }));
  const capitalBases: SyncMovimientoRecord[] = (db.capitalBases || []).map(
    (b: CapitalBaseEntity) => ({
      ...b,
      _tipo: 'caja_base',
    })
  );
  const expenses: SyncMovimientoRecord[] = (db.expenses || []).map(
    (e: ExpenseEntity) => ({
      ...e,
      _tipo: 'caja_gasto',
    })
  );
  const clientNotes: SyncMovimientoRecord[] = (db.clientNotes || []).map(
    (n: ClientNoteEntity) => ({
      ...n,
      _tipo: 'nota',
    })
  );
  const clientPhotos: SyncMovimientoRecord[] = (db.clientPhotos || []).map(
    (ph: ClientPhotoEntity) => ({
      ...ph,
      _tipo: 'foto',
    })
  );
  const clientReferences: SyncMovimientoRecord[] = (db.clientReferences || []).map(
    (r: ClientReferenceEntity) => ({
      ...r,
      _tipo: 'referencia',
    })
  );
  const users: SyncMovimientoRecord[] = sanitizeUsersForSync(db.accounts || []).map(
    (u: AccountEntity) => ({
      ...u,
      _tipo: 'usuario',
    })
  );
  return [
    ...loans,
    ...payments,
    ...sales,
    ...capitalBases,
    ...expenses,
    ...clientNotes,
    ...clientPhotos,
    ...clientReferences,
    ...users,
  ];
}

export async function syncCarteraToD1(params: {
  telefono: string;
  clientes: ClientEntity[];
  movimientos: SyncMovimientoRecord[];
  users?: AccountEntity[];
  caja?: { capitalBases: CapitalBaseEntity[]; expenses: ExpenseEntity[] };
  notas?: ClientNoteEntity[];
  fotos?: ClientPhotoEntity[];
  referencias?: ClientReferenceEntity[];
  keepalive?: boolean;
}): Promise<{ ok: boolean; status?: number; actualizadoEn?: string; error?: string }> {
  const tel = cleanColombianPhone(params.telefono);
  if (!isValidColombianMobile(tel)) {
    return {
      ok: false,
      status: 400,
      error: 'Configura un celular colombiano válido de 10 dígitos para sincronizar en la nube.',
    };
  }

  const sanitizedUsers =
    Array.isArray(params.users) && params.users.length > 0
      ? sanitizeUsersForSync(params.users)
      : undefined;

  const bodyJson = JSON.stringify({
    telefono: tel,
    clientes: params.clientes,
    movimientos: params.movimientos,
    ...(sanitizedUsers ? { users: sanitizedUsers } : {}),
    ...(params.caja ? { caja: params.caja } : {}),
    ...(params.notas ? { notas: params.notas } : {}),
    ...(params.fotos ? { fotos: params.fotos } : {}),
    ...(params.referencias ? { referencias: params.referencias } : {}),
  });

  // Browsers/WebViews enforce a ~64KB limit on fetch keepalive payloads
  const useKeepalive = Boolean(params.keepalive && bodyJson.length < 60000);

  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    actualizadoEn?: string;
    error?: string;
    message?: string;
  }>(
    `${WORKER_BASE_URL}/sync-cartera`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bodyJson,
      ...(useKeepalive ? { keepalive: true } : {}),
    },
    15000
  );

  if (!res.ok || !res.data || res.data.ok === false) {
    return {
      ok: false,
      status: res.status,
      error:
        res.error ||
        res.data?.error ||
        res.data?.message ||
        'Error al sincronizar cartera en la nube.',
    };
  }

  return {
    ok: true,
    status: res.status,
    actualizadoEn: res.data?.actualizadoEn || new Date().toISOString(),
  };
}

interface RawBackupContainer extends Record<string, unknown> {
  ok?: boolean;
  actualizadoEn?: string;
  updatedAt?: string;
  logs?: Array<string | CloudBackupLog>;
  ultimosLogs?: Array<string | CloudBackupLog>;
  clientes?: ClientEntity[];
  clients?: ClientEntity[];
  users?: AccountEntity[];
  usuarios?: AccountEntity[];
  accounts?: AccountEntity[];
  cobradores?: AccountEntity[];
  movimientos?: Array<Record<string, unknown>>;
  movements?: Array<Record<string, unknown>>;
  loans?: Array<Record<string, unknown>>;
  prestamos?: Array<Record<string, unknown>>;
  payments?: Array<Record<string, unknown>>;
  abonos?: Array<Record<string, unknown>>;
  sales?: Array<Record<string, unknown>>;
  ventas?: Array<Record<string, unknown>>;
  capitalBases?: CapitalBaseEntity[];
  bases?: CapitalBaseEntity[];
  expenses?: ExpenseEntity[];
  gastos?: ExpenseEntity[];
  caja?: {
    capitalBases?: CapitalBaseEntity[];
    bases?: CapitalBaseEntity[];
    expenses?: ExpenseEntity[];
    gastos?: ExpenseEntity[];
  };
  clientNotes?: ClientNoteEntity[];
  notas?: ClientNoteEntity[];
  notes?: ClientNoteEntity[];
  clientPhotos?: ClientPhotoEntity[];
  fotos?: ClientPhotoEntity[];
  photos?: ClientPhotoEntity[];
  clientReferences?: ClientReferenceEntity[];
  referencias?: ClientReferenceEntity[];
  references?: ClientReferenceEntity[];
}

interface RawBackupResponse extends RawBackupContainer {
  data?: RawBackupContainer | null;
  respaldo?: (RawBackupContainer & { data?: RawBackupContainer | null }) | null;
  error?: string;
  message?: string;
}

function pickFirstArrayFromContainers<T>(
  containers: Array<RawBackupContainer | null | undefined>,
  keys: string[]
): T[] {
  for (const c of containers) {
    if (!c || typeof c !== 'object') continue;
    for (const k of keys) {
      const val = c[k];
      if (Array.isArray(val)) {
        return val as T[];
      }
    }
  }
  return [];
}

export async function fetchCloudBackup(
  telefono: string
): Promise<CloudBackupResult> {
  const tel = cleanColombianPhone(telefono);
  if (!isValidColombianMobile(tel)) {
    return {
      ok: false,
      status: 400,
      telefono: tel,
      actualizadoEn: null,
      clientes: [],
      movimientos: [],
      users: [],
      logs: [],
      error: 'Ingresa un celular colombiano válido de 10 dígitos (inicia en 3).',
    };
  }

  const res = await fetchJsonWithTimeout<RawBackupResponse>(
    `${WORKER_BASE_URL}/respaldo?telefono=${encodeURIComponent(tel)}`,
    { method: 'GET' },
    15000
  );

  if (!res.ok || !res.data) {
    const notFound = res.status === 404;
    return {
      ok: false,
      status: res.status,
      telefono: tel,
      actualizadoEn: null,
      clientes: [],
      movimientos: [],
      users: [],
      logs: [],
      error: notFound
        ? res.error || 'No existe respaldo guardado en la nube (404).'
        : res.error || 'No se pudo consultar el respaldo en la nube.',
    };
  }

  const d = res.data;
  if (d.ok === false) {
    return {
      ok: false,
      status: res.status,
      telefono: tel,
      actualizadoEn: null,
      clientes: [],
      movimientos: [],
      users: [],
      logs: [],
      error: d.error || d.message || 'No existe respaldo guardado para este teléfono.',
    };
  }

  // Soportar tanto res.respaldo.data como res.respaldo, res.data o nivel raíz
  const respaldoNested =
    d.respaldo && typeof d.respaldo === 'object' ? d.respaldo : undefined;
  const respaldoData =
    respaldoNested?.data && typeof respaldoNested.data === 'object'
      ? respaldoNested.data
      : undefined;
  const topData = d.data && typeof d.data === 'object' ? d.data : undefined;

  const containers: Array<RawBackupContainer | undefined> = [
    respaldoData,
    respaldoNested,
    topData,
    d,
  ];

  const clientes = pickFirstArrayFromContainers<ClientEntity>(containers, [
    'clientes',
    'clients',
  ]);
  const rawMovimientos = pickFirstArrayFromContainers<Record<string, unknown>>(
    containers,
    ['movimientos', 'movements']
  );

  const extraLoans = pickFirstArrayFromContainers<Record<string, unknown>>(
    containers,
    ['loans', 'prestamos']
  ).map((l) => ({ ...l, _tipo: 'credito' }));
  const extraPayments = pickFirstArrayFromContainers<Record<string, unknown>>(
    containers,
    ['payments', 'abonos']
  ).map((p) => ({ ...p, _tipo: 'abono' }));
  const extraSales = pickFirstArrayFromContainers<Record<string, unknown>>(
    containers,
    ['sales', 'ventas']
  ).map((s) => ({ ...s, _tipo: 'venta' }));

  const combinedMovimientos: Array<Record<string, unknown>> =
    rawMovimientos.length > 0
      ? rawMovimientos
      : [...extraLoans, ...extraPayments, ...extraSales];

  const topLevelUsers = pickFirstArrayFromContainers<AccountEntity>(
    containers,
    ['users', 'usuarios', 'accounts', 'cobradores']
  );
  const embeddedUsers: AccountEntity[] = [];
  const movimientos: Array<Record<string, unknown>> = [];
  for (const item of combinedMovimientos) {
    if (!item || typeof item !== 'object') continue;
    if (item._tipo === 'usuario') {
      embeddedUsers.push(item as unknown as AccountEntity);
    } else {
      movimientos.push(item);
    }
  }
  const users = sanitizeUsersForSync(
    topLevelUsers.length > 0 ? topLevelUsers : embeddedUsers
  );

  let capitalBases = pickFirstArrayFromContainers<CapitalBaseEntity>(
    containers,
    ['capitalBases', 'bases']
  );
  let expenses = pickFirstArrayFromContainers<ExpenseEntity>(containers, [
    'expenses',
    'gastos',
  ]);
  for (const c of containers) {
    if (c?.caja && typeof c.caja === 'object') {
      if (capitalBases.length === 0) {
        const b = c.caja.capitalBases || c.caja.bases;
        if (Array.isArray(b)) capitalBases = b;
      }
      if (expenses.length === 0) {
        const g = c.caja.expenses || c.caja.gastos;
        if (Array.isArray(g)) expenses = g;
      }
    }
  }

  const clientNotes = pickFirstArrayFromContainers<ClientNoteEntity>(
    containers,
    ['clientNotes', 'notas', 'notes']
  );
  const clientPhotos = pickFirstArrayFromContainers<ClientPhotoEntity>(
    containers,
    ['clientPhotos', 'fotos', 'photos']
  );
  const clientReferences = pickFirstArrayFromContainers<ClientReferenceEntity>(
    containers,
    ['clientReferences', 'referencias', 'references']
  );

  const logs = pickFirstArrayFromContainers<string | CloudBackupLog>(
    [d, respaldoNested, respaldoData, topData],
    ['logs', 'ultimosLogs']
  );

  const actualizadoEn =
    d.actualizadoEn ||
    respaldoNested?.actualizadoEn ||
    respaldoData?.actualizadoEn ||
    topData?.actualizadoEn ||
    d.updatedAt ||
    respaldoNested?.updatedAt ||
    respaldoData?.updatedAt ||
    topData?.updatedAt ||
    null;

  return {
    ok: true,
    status: res.status,
    telefono: tel,
    actualizadoEn,
    updatedAt: actualizadoEn,
    clientes,
    movimientos,
    users,
    capitalBases,
    expenses,
    clientNotes,
    clientPhotos,
    clientReferences,
    logs,
  };
}

export interface RemoteAuthPayload {
  telefono: string;
  pin: string;
  rol: 'TITULAR' | 'COBRADOR';
  nombre?: string;
  titularTelefono?: string;
}

export interface RemoteAccountInfo {
  telefono: string;
  rol: 'TITULAR' | 'COBRADOR';
  nombre: string;
  titularTelefono: string;
  routeCode?: string;
}

export interface RemoteAuthResult {
  ok: boolean;
  status: number;
  offlineOrNetwork: boolean;
  errorKind?: WorkerErrorKind;
  account?: RemoteAccountInfo;
  error?: string;
}

interface RawRemoteAuthResponse {
  ok?: boolean;
  error?: string;
  message?: string;
  mensaje?: string;
  telefono?: string;
  pin?: string;
  rol?: string;
  role?: string;
  nombre?: string;
  fullName?: string;
  titularTelefono?: string;
  ownerPhone?: string;
  routeCode?: string;
  ruta?: string;
  cuenta?: Record<string, unknown>;
  account?: Record<string, unknown>;
  usuario?: Record<string, unknown>;
  data?: Record<string, unknown>;
}

function parseRemoteAuthResponse(
  res: WorkerFetchResult<RawRemoteAuthResponse>,
  fallback: {
    telefono: string;
    rol: 'TITULAR' | 'COBRADOR';
    nombre: string;
    titularTelefono: string;
  },
  mode: 'login' | 'register'
): RemoteAuthResult {
  const isNetworkFailure =
    res.errorKind === 'network' ||
    res.errorKind === 'timeout' ||
    res.status === 0;

  const d = res.data;
  const serverMessage =
    sanitizePlainText(
      String(d?.error || d?.message || d?.mensaje || ''),
      200
    ) || undefined;

  if (!res.ok || !d || d.ok === false) {
    let errorMsg = serverMessage || res.error;
    if (!errorMsg) {
      if (mode === 'register' && res.status === 409) {
        errorMsg =
          'Esta cuenta ya existe en el servidor. Usa "Iniciar Sesión" con tu celular y PIN.';
      } else if (mode === 'login' && res.status === 404) {
        errorMsg =
          'Esta cuenta no existe en el servidor ni en este equipo. Verifica el celular o crea una cuenta.';
      } else if (mode === 'login' && res.status === 401) {
        errorMsg = 'El PIN ingresado es incorrecto para esta cuenta.';
      } else if (isNetworkFailure) {
        errorMsg =
          'Sin conexión con el servidor para validar tu cuenta en este momento.';
      } else {
        errorMsg =
          mode === 'register'
            ? 'No fue posible registrar la cuenta en el servidor.'
            : 'No fue posible iniciar sesión en el servidor.';
      }
    }

    return {
      ok: false,
      status: res.status,
      offlineOrNetwork: isNetworkFailure,
      errorKind: res.errorKind,
      error: errorMsg,
    };
  }

  const nested = (d.cuenta ||
    d.account ||
    d.usuario ||
    d.data ||
    d) as Record<string, unknown>;

  const rawRol = String(
    nested.rol ?? nested.role ?? d.rol ?? d.role ?? fallback.rol
  )
    .trim()
    .toUpperCase();
  const resolvedRol: 'TITULAR' | 'COBRADOR' =
    rawRol === 'COBRADOR' ? 'COBRADOR' : 'TITULAR';

  const resolvedTelefono =
    cleanColombianPhone(
      String(nested.telefono ?? d.telefono ?? fallback.telefono)
    ) || fallback.telefono;

  const rawTitularTel = cleanColombianPhone(
    String(
      nested.titularTelefono ??
        nested.ownerPhone ??
        d.titularTelefono ??
        d.ownerPhone ??
        fallback.titularTelefono
    )
  );
  const resolvedTitularTelefono =
    resolvedRol === 'TITULAR'
      ? resolvedTelefono
      : isValidColombianMobile(rawTitularTel)
      ? rawTitularTel
      : resolvedTelefono;

  const resolvedNombre =
    sanitizePlainText(
      String(
        nested.nombre ??
          nested.fullName ??
          d.nombre ??
          d.fullName ??
          fallback.nombre ??
          ''
      ),
      60
    ) ||
    (resolvedRol === 'COBRADOR'
      ? `Cobrador ${resolvedTelefono.slice(-4)}`
      : `Titular ${resolvedTelefono.slice(-4)}`);

  const resolvedRoute =
    sanitizePlainText(
      String(nested.routeCode ?? nested.ruta ?? d.routeCode ?? d.ruta ?? ''),
      24
    ).toUpperCase() || undefined;

  return {
    ok: true,
    status: res.status,
    offlineOrNetwork: false,
    account: {
      telefono: resolvedTelefono,
      rol: resolvedRol,
      nombre: resolvedNombre,
      titularTelefono: resolvedTitularTelefono,
      ...(resolvedRoute ? { routeCode: resolvedRoute } : {}),
    },
  };
}

export async function registerAccountRemote(
  params: RemoteAuthPayload
): Promise<RemoteAuthResult> {
  const cleanTel = cleanColombianPhone(params.telefono);
  const cleanPin = String(params.pin || '').replace(/\D/g, '').slice(0, 5);
  const rol: 'TITULAR' | 'COBRADOR' =
    params.rol === 'COBRADOR' ? 'COBRADOR' : 'TITULAR';
  const cleanNombre = sanitizePlainText(params.nombre || '', 60);
  const cleanTitular = cleanColombianPhone(
    params.titularTelefono || cleanTel
  );

  if (!isValidColombianMobile(cleanTel)) {
    return {
      ok: false,
      status: 400,
      offlineOrNetwork: false,
      error:
        'Ingresa un celular colombiano válido de 10 dígitos (debe iniciar en 3).',
    };
  }
  if (!/^\d{4,5}$/.test(cleanPin)) {
    return {
      ok: false,
      status: 400,
      offlineOrNetwork: false,
      error: 'El PIN debe tener 4 o 5 dígitos numéricos.',
    };
  }

  const res = await fetchJsonWithTimeout<RawRemoteAuthResponse>(
    `${WORKER_BASE_URL}/cuenta/registrar`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        telefono: cleanTel,
        pin: cleanPin,
        rol,
        nombre: cleanNombre,
        titularTelefono:
          rol === 'TITULAR'
            ? cleanTel
            : isValidColombianMobile(cleanTitular)
            ? cleanTitular
            : cleanTel,
      }),
    },
    15000
  );

  return parseRemoteAuthResponse(
    res,
    {
      telefono: cleanTel,
      rol,
      nombre: cleanNombre,
      titularTelefono:
        rol === 'TITULAR'
          ? cleanTel
          : isValidColombianMobile(cleanTitular)
          ? cleanTitular
          : cleanTel,
    },
    'register'
  );
}

export async function loginAccountRemote(
  params: RemoteAuthPayload
): Promise<RemoteAuthResult> {
  const cleanTel = cleanColombianPhone(params.telefono);
  const cleanPin = String(params.pin || '').replace(/\D/g, '').slice(0, 5);
  const rol: 'TITULAR' | 'COBRADOR' =
    params.rol === 'COBRADOR' ? 'COBRADOR' : 'TITULAR';
  const cleanNombre = sanitizePlainText(params.nombre || '', 60);
  const cleanTitular = cleanColombianPhone(params.titularTelefono || '');

  if (!isValidColombianMobile(cleanTel)) {
    return {
      ok: false,
      status: 400,
      offlineOrNetwork: false,
      error:
        'Ingresa un celular colombiano válido de 10 dígitos (debe iniciar en 3).',
    };
  }
  if (!/^\d{4,5}$/.test(cleanPin)) {
    return {
      ok: false,
      status: 400,
      offlineOrNetwork: false,
      error: 'El PIN debe tener 4 o 5 dígitos numéricos.',
    };
  }

  const res = await fetchJsonWithTimeout<RawRemoteAuthResponse>(
    `${WORKER_BASE_URL}/cuenta/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        telefono: cleanTel,
        pin: cleanPin,
        rol,
        nombre: cleanNombre,
        titularTelefono: isValidColombianMobile(cleanTitular)
          ? cleanTitular
          : rol === 'TITULAR'
          ? cleanTel
          : '',
      }),
    },
    15000
  );

  return parseRemoteAuthResponse(
    res,
    {
      telefono: cleanTel,
      rol,
      nombre: cleanNombre,
      titularTelefono: isValidColombianMobile(cleanTitular)
        ? cleanTitular
        : cleanTel,
    },
    'login'
  );
}


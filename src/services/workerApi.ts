/**
 * Ruta Cobro — Cliente API Cloudflare Workers + D1
 * © Marea Mutante Studio — Dirigido por Rubén Correa
 * Seguridad: sin secretos privados en cliente; validación y sanitización estricta de entradas.
 */
import {
  ClientEntity,
  LoanEntity,
  PaymentEntity,
  RutaCobroDb,
  SaleEntity,
} from '../types/models';

export const STUDIO_AUTHORSHIP_SIGNATURE =
  '© Marea Mutante Studio — Dirigido por Rubén Correa | Ruta Cobro';

export const WORKER_BASE_URL =
  'https://rutacobro-pagos.ruben2001correa.workers.dev';

export const STORAGE_KEY_TEL = 'rutacobro_telefono_activo';
export const STORAGE_KEY_NOMBRE = 'rutacobro_nombre_activo';
export const STORAGE_KEY_DEVICE = 'rutacobro_device_id_v1';
export const STORAGE_KEY_PENDING_SYNC = 'rutacobro_pending_sync_v1';
export const STORAGE_KEY_PRE_RESTORE = 'rutacobro_pre_restore_backup_v1';
export const STORAGE_KEY_SUBSCRIPTION_CACHE = 'rutacobro_subscription_cache_v1';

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
  ultimoPagoEstado?: string;
  ultimoPagoMensaje?: string;
  mensaje?: string;
}

export interface CrearPagoOrder {
  ok: boolean;
  telefono: string;
  currency: 'COP';
  amountInCents: number;
  reference: string;
  signature: string;
  publicKey?: string;
  checkoutUrl?: string;
  url?: string;
  error?: string;
}

export interface SyncMovimientoRecord extends Record<string, unknown> {
  _tipo: 'abono' | 'credito' | 'venta';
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
  telefono: string;
  actualizadoEn: string | null;
  clientes: ClientEntity[];
  movimientos: Array<Record<string, unknown>>;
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

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 25000
): Promise<WorkerFetchResult<T>> {
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? window.setTimeout(() => controller.abort(), timeoutMs)
    : null;
  const endpointPath = (() => {
    try {
      return new URL(url).pathname;
    } catch {
      return url.split('?')[0];
    }
  })();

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

export async function createSubscriptionOrder(
  telefono: string
): Promise<
  | { ok: true; order: CrearPagoOrder }
  | {
      ok: false;
      error: string;
      errorKind: WorkerErrorKind;
      status: number;
      diagnostic: string;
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

  setStoredPhone(tel);
  const res = await fetchJsonWithVpnRetry<CrearPagoOrder>(
    `${WORKER_BASE_URL}/crear-pago?telefono=${encodeURIComponent(tel)}`,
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

  const order = res.data;
  const rawRecord = order as unknown as Record<string, unknown>;
  const nestedWompi =
    rawRecord.wompi && typeof rawRecord.wompi === 'object'
      ? (rawRecord.wompi as Record<string, unknown>)
      : null;

  const resolvedReference =
    order.reference ||
    (typeof rawRecord.referencia === 'string' ? rawRecord.referencia : '');
  const resolvedSignature =
    order.signature ||
    (typeof rawRecord.integritySignature === 'string'
      ? rawRecord.integritySignature
      : '') ||
    (typeof rawRecord.integridad === 'string' ? rawRecord.integridad : '');
  const resolvedAmountInCents =
    Number(
      order.amountInCents ??
        (typeof rawRecord.amount_in_cents === 'number' ||
        typeof rawRecord.amount_in_cents === 'string'
          ? rawRecord.amount_in_cents
          : 500000)
    ) || 500000;

  if (order.ok === false || !resolvedReference || !resolvedSignature) {
    const diagnostic = `Orden incompleta de /crear-pago (ok=${String(
      order.ok
    )}, ref=${Boolean(resolvedReference)}, sig=${Boolean(resolvedSignature)}${
      order.error ? `, msg=${order.error}` : ''
    })`;
    console.error('[RutaCobro][Pago]', diagnostic);
    return {
      ok: false,
      errorKind: 'order_invalid',
      status: res.status,
      diagnostic,
      error: order.error || 'El servidor devolvió una orden de pago incompleta.',
    };
  }

  const resolvedPublicKey =
    order.publicKey ||
    (typeof rawRecord.public_key === 'string' ? rawRecord.public_key : undefined) ||
    (typeof rawRecord.wompiPublicKey === 'string' ? rawRecord.wompiPublicKey : undefined) ||
    (typeof rawRecord.llavePublica === 'string' ? rawRecord.llavePublica : undefined) ||
    (nestedWompi && typeof nestedWompi.publicKey === 'string'
      ? nestedWompi.publicKey
      : undefined) ||
    (nestedWompi && typeof nestedWompi.public_key === 'string'
      ? nestedWompi.public_key
      : undefined);
  const resolvedCheckoutUrl =
    order.checkoutUrl ||
    order.url ||
    (typeof rawRecord.checkout_url === 'string' ? rawRecord.checkout_url : undefined) ||
    (typeof rawRecord.paymentUrl === 'string' ? rawRecord.paymentUrl : undefined) ||
    (typeof rawRecord.wompiUrl === 'string' ? rawRecord.wompiUrl : undefined) ||
    (typeof rawRecord.paymentLink === 'string' ? rawRecord.paymentLink : undefined) ||
    (typeof rawRecord.payment_link === 'string' ? rawRecord.payment_link : undefined) ||
    (typeof rawRecord.linkPago === 'string' ? rawRecord.linkPago : undefined) ||
    (nestedWompi && typeof nestedWompi.checkoutUrl === 'string'
      ? nestedWompi.checkoutUrl
      : undefined) ||
    (nestedWompi && typeof nestedWompi.url === 'string'
      ? nestedWompi.url
      : undefined);

  return {
    ok: true,
    order: {
      ...order,
      ok: true,
      telefono: cleanColombianPhone(order.telefono || tel),
      currency: (order.currency || 'COP') as 'COP',
      amountInCents: resolvedAmountInCents,
      reference: resolvedReference,
      signature: resolvedSignature,
      ...(resolvedPublicKey ? { publicKey: resolvedPublicKey } : {}),
      ...(resolvedCheckoutUrl ? { checkoutUrl: resolvedCheckoutUrl } : {}),
    },
  };
}

export function buildMovimientosPayload(db: RutaCobroDb): SyncMovimientoRecord[] {
  const loans: SyncMovimientoRecord[] = db.loans.map((l: LoanEntity) => ({
    ...l,
    _tipo: 'credito',
  }));
  const payments: SyncMovimientoRecord[] = db.payments.map((p: PaymentEntity) => ({
    ...p,
    _tipo: 'abono',
  }));
  const sales: SyncMovimientoRecord[] = db.sales.map((s: SaleEntity) => ({
    ...s,
    _tipo: 'venta',
  }));
  return [...loans, ...payments, ...sales];
}

export async function syncCarteraToD1(params: {
  telefono: string;
  clientes: ClientEntity[];
  movimientos: SyncMovimientoRecord[];
}): Promise<{ ok: boolean; actualizadoEn?: string; error?: string }> {
  const tel = cleanColombianPhone(params.telefono);
  if (!isValidColombianMobile(tel)) {
    return {
      ok: false,
      error: 'Configura un celular colombiano válido de 10 dígitos para sincronizar en la nube.',
    };
  }

  const res = await fetchJsonWithTimeout<{
    ok?: boolean;
    actualizadoEn?: string;
    error?: string;
  }>(
    `${WORKER_BASE_URL}/sync-cartera`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        telefono: tel,
        clientes: params.clientes,
        movimientos: params.movimientos,
      }),
    },
    15000
  );

  if (!res.ok || (res.data && res.data.ok === false)) {
    return {
      ok: false,
      error: res.error || res.data?.error || 'Error al sincronizar cartera en la nube.',
    };
  }

  return {
    ok: true,
    actualizadoEn: res.data?.actualizadoEn || new Date().toISOString(),
  };
}

interface RawBackupResponse {
  ok?: boolean;
  actualizadoEn?: string;
  updatedAt?: string;
  logs?: Array<string | CloudBackupLog>;
  ultimosLogs?: Array<string | CloudBackupLog>;
  clientes?: ClientEntity[];
  movimientos?: Array<Record<string, unknown>>;
  respaldo?: {
    actualizadoEn?: string;
    clientes?: ClientEntity[];
    movimientos?: Array<Record<string, unknown>>;
    logs?: Array<string | CloudBackupLog>;
  };
  error?: string;
}

export async function fetchCloudBackup(
  telefono: string
): Promise<CloudBackupResult> {
  const tel = cleanColombianPhone(telefono);
  if (!isValidColombianMobile(tel)) {
    return {
      ok: false,
      telefono: tel,
      actualizadoEn: null,
      clientes: [],
      movimientos: [],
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
    return {
      ok: false,
      telefono: tel,
      actualizadoEn: null,
      clientes: [],
      movimientos: [],
      logs: [],
      error: res.error || 'No se pudo consultar el respaldo en la nube.',
    };
  }

  const d = res.data;
  if (d.ok === false) {
    return {
      ok: false,
      telefono: tel,
      actualizadoEn: null,
      clientes: [],
      movimientos: [],
      logs: [],
      error: d.error || 'No existe respaldo guardado para este teléfono.',
    };
  }

  const respaldoObj = d.respaldo || d;
  const clientes = Array.isArray(respaldoObj.clientes)
    ? respaldoObj.clientes
    : Array.isArray(d.clientes)
    ? d.clientes
    : [];
  const movimientos = Array.isArray(respaldoObj.movimientos)
    ? respaldoObj.movimientos
    : Array.isArray(d.movimientos)
    ? d.movimientos
    : [];
  const logs = Array.isArray(d.logs)
    ? d.logs
    : Array.isArray(d.ultimosLogs)
    ? d.ultimosLogs
    : Array.isArray(respaldoObj.logs)
    ? respaldoObj.logs
    : [];
  const actualizadoEn =
    d.actualizadoEn || respaldoObj.actualizadoEn || d.updatedAt || null;

  return {
    ok: true,
    telefono: tel,
    actualizadoEn,
    clientes,
    movimientos,
    logs,
  };
}

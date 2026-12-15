/**
 * Ruta Cobro — Integración Wompi Checkout (Frontend)
 * © Marea Mutante Studio — Dirigido por Rubén Correa
 * Seguridad: el frontend solo utiliza la llave pública (pub_*).
 */
import { ClientEntity } from '../types/models';
import {
  WorkerSubscriptionState,
  isRejectedPaymentStatus,
  normalizeWompiPaymentStatus,
  saveLastPaymentReference,
} from '../services/workerApi';
import { roundCop } from './formatters';

export interface WompiTransactionResult {
  id: string;
  reference: string;
  status: 'APPROVED' | 'DECLINED' | 'PENDING' | 'VOIDED' | 'ERROR' | string;
  paymentMethodType?: string;
  amountInCents?: number;
  currency?: string;
  statusMessage?: string;
}

interface WidgetCheckoutConfig {
  currency: 'COP';
  amountInCents: number;
  reference: string;
  publicKey: string;
  signature?: {
    integrity: string;
  };
  customerData?: {
    email?: string;
    fullName?: string;
    phoneNumber?: string;
    phoneNumberPrefix?: string;
    legalId?: string;
    legalIdType?: string;
  };
}

interface WidgetCheckoutInstance {
  open: (callback: (result: { transaction?: WompiTransactionResult }) => void) => void;
}

declare global {
  interface Window {
    WidgetCheckout?: new (config: WidgetCheckoutConfig) => WidgetCheckoutInstance;
    __RUTACOBRO_CONFIG__?: {
      wompiPublicKey?: string;
      wompiPaymentLink?: string;
    };
    AndroidExternalBridge?: {
      openInAppCheckout?: (url: string) => boolean;
      openExternalUrl?: (url: string) => boolean;
      getWompiConfigJson?: () => string;
    };
    AndroidDeviceBridge?: {
      hasContactsPermission?: () => boolean;
      hasCalendarPermission?: () => boolean;
      pickContact?: () => boolean;
      addCalendarReminder?: (
        dateIso: string,
        title: string,
        description: string
      ) => boolean;
    };
    __onAndroidContactPicked?: (data: { name?: string; phone?: string }) => void;
    __onAndroidCalendarSaved?: (saved: boolean, title?: string) => void;
    __onAndroidPermissionDenied?: (kind: string) => void;
  }
}

const WOMPI_SCRIPT_URL = 'https://checkout.wompi.co/widget.js';
const WOMPI_HOSTED_CHECKOUT_BASE = 'https://checkout.wompi.co/p/';

/**
 * Configuración interna de respaldo de Wompi Colombia.
 * Prioridad de lectura interna:
 * 1) order.publicKey / order.checkoutUrl devueltos por /crear-pago
 * 2) import.meta.env.VITE_WOMPI_PUBLIC_KEY / VITE_WOMPI_PAYMENT_LINK
 * 3) window.__RUTACOBRO_CONFIG__ o <meta name="wompi-public-key">
 * 4) INTERNAL_WOMPI_PUBLIC_KEY / INTERNAL_WOMPI_PAYMENT_LINK
 * Nunca incluir llaves privadas ni solicitar llaves por input al cobrador.
 */
export const INTERNAL_WOMPI_PUBLIC_KEY =
  'pub_prod_b7bHH7zlwvKLEdKKuLueXYmluDMf1DLi';
export const INTERNAL_WOMPI_PAYMENT_LINK = '';

export function sanitizeWompiPublicKey(rawKey?: string): string {
  const trimmed = String(rawKey || '')
    .replace(/[<>"'`\s]/g, '')
    .trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('tu_llave') ||
    lower.includes('pega_aqui') ||
    lower.includes('placeholder') ||
    lower.includes('example') ||
    lower.includes('changeme')
  ) {
    return '';
  }
  if (!/^pub_[A-Za-z0-9_.-]{8,}$/.test(trimmed)) {
    return '';
  }
  return trimmed;
}

function readAndroidBridgeConfig(): {
  wompiPublicKey?: string;
  wompiPaymentLink?: string;
} {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.AndroidExternalBridge?.getWompiConfigJson?.();
    if (!raw) return {};
    return JSON.parse(raw) as {
      wompiPublicKey?: string;
      wompiPaymentLink?: string;
    };
  } catch {
    return {};
  }
}

export function getWompiPublicKeyResolution(orderPublicKey?: string): {
  publicKey: string;
  source: 'worker' | 'env' | 'runtime' | 'internal' | 'none';
} {
  const workerKey = sanitizeWompiPublicKey(orderPublicKey);
  if (workerKey) return { publicKey: workerKey, source: 'worker' };

  const envKey = sanitizeWompiPublicKey(import.meta.env.VITE_WOMPI_PUBLIC_KEY);
  if (envKey) return { publicKey: envKey, source: 'env' };

  if (typeof window !== 'undefined') {
    const bridgeCfg = readAndroidBridgeConfig();
    const bridgeKey = sanitizeWompiPublicKey(
      bridgeCfg.wompiPublicKey || bridgeCfg.wompiPaymentLink
    );
    if (bridgeKey) return { publicKey: bridgeKey, source: 'runtime' };

    const windowCfgKey = sanitizeWompiPublicKey(
      window.__RUTACOBRO_CONFIG__?.wompiPublicKey ||
        window.__RUTACOBRO_CONFIG__?.wompiPaymentLink
    );
    if (windowCfgKey) return { publicKey: windowCfgKey, source: 'runtime' };

    const metaKey = sanitizeWompiPublicKey(
      document
        .querySelector<HTMLMetaElement>('meta[name="wompi-public-key"]')
        ?.getAttribute('content') || ''
    );
    if (metaKey) return { publicKey: metaKey, source: 'runtime' };
  }

  const internalKey = sanitizeWompiPublicKey(INTERNAL_WOMPI_PUBLIC_KEY);
  if (internalKey) return { publicKey: internalKey, source: 'internal' };

  return { publicKey: '', source: 'none' };
}

export function resolveWompiPublicKey(orderPublicKey?: string): string {
  return getWompiPublicKeyResolution(orderPublicKey).publicKey;
}

export function sanitizeWompiPaymentLink(rawUrl?: string): string {
  const trimmed = String(rawUrl || '')
    .replace(/[<>"'`\s]/g, '')
    .trim();
  if (!trimmed || trimmed.includes('...') || trimmed.includes('](')) return '';
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('tu_url') ||
    lower.includes('pega_aqui') ||
    lower.includes('placeholder') ||
    lower.includes('/estado') ||
    lower.includes('/crear-pago') ||
    lower.includes('/sync-cartera') ||
    lower.includes('/respaldo')
  ) {
    return '';
  }
  if (!/^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\/[^\s]*)?$/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

export function resolveWompiPaymentLink(orderCheckoutUrl?: string): string {
  const fromOrder = sanitizeWompiPaymentLink(orderCheckoutUrl);
  if (fromOrder) return fromOrder;

  const fromEnv = sanitizeWompiPaymentLink(import.meta.env.VITE_WOMPI_PAYMENT_LINK);
  if (fromEnv) return fromEnv;

  if (typeof window !== 'undefined') {
    const fromBridge = sanitizeWompiPaymentLink(
      readAndroidBridgeConfig().wompiPaymentLink
    );
    if (fromBridge) return fromBridge;

    const fromCfg = sanitizeWompiPaymentLink(
      window.__RUTACOBRO_CONFIG__?.wompiPaymentLink
    );
    if (fromCfg) return fromCfg;

    const fromMeta = sanitizeWompiPaymentLink(
      document
        .querySelector<HTMLMetaElement>('meta[name="wompi-payment-link"]')
        ?.getAttribute('content') || ''
    );
    if (fromMeta) return fromMeta;
  }

  return sanitizeWompiPaymentLink(INTERNAL_WOMPI_PAYMENT_LINK);
}

export function buildWompiHostedCheckoutUrl(params: {
  publicKey?: string;
  reference: string;
  amountInCents: number;
  currency?: 'COP';
  signature: string;
  telefono: string;
  checkoutUrl?: string;
  redirectUrl?: string;
}): string {
  const explicitLink = resolveWompiPaymentLink(params.checkoutUrl);
  const normalizedExplicit = explicitLink.replace(/\/+$/, '');
  const isBareHostedBase =
    normalizedExplicit === 'https://checkout.wompi.co/p' ||
    normalizedExplicit === 'https://checkout.wompi.co';
  if (explicitLink && !isBareHostedBase) {
    return explicitLink;
  }

  const publicKey = sanitizeWompiPublicKey(params.publicKey);
  if (!publicKey) return '';

  const cleanPhone = String(params.telefono || '')
    .replace(/\D/g, '')
    .slice(-10);

  const query = new URLSearchParams({
    'public-key': publicKey,
    currency: params.currency || 'COP',
    'amount-in-cents': String(Number(params.amountInCents) || 500000),
    reference: params.reference,
  });

  if (params.signature) {
    query.set('signature:integrity', params.signature);
  }
  if (cleanPhone.length >= 7) {
    query.set('customer-data:phone-number', cleanPhone);
    query.set('customer-data:phone-number-prefix', '+57');
  }
  const webRedirect =
    params.redirectUrl ||
    (typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    window.location.hostname !== 'localhost'
      ? window.location.href.split('#')[0]
      : '');
  if (webRedirect && /^https?:\/\//i.test(webRedirect)) {
    query.set('redirect-url', webRedirect);
  }

  return `${WOMPI_HOSTED_CHECKOUT_BASE}?${query.toString()}`;
}

export interface WompiOpenAttemptResult {
  opened: boolean;
  method: 'in_app_webview' | 'window_open' | 'external_bridge' | 'location_assign' | 'none';
  diagnostic: string;
}

export function openWompiFallbackUrlDetailed(url: string): WompiOpenAttemptResult {
  if (typeof window === 'undefined') {
    return {
      opened: false,
      method: 'none',
      diagnostic: 'Entorno sin window disponible.',
    };
  }
  if (!url || !/^https:\/\//i.test(url)) {
    const diagnostic = `URL de checkout inválida o faltante (${url ? 'esquema no HTTPS' : 'vacía'}).`;
    console.error('[RutaCobro][Wompi]', diagnostic);
    return {
      opened: false,
      method: 'none',
      diagnostic,
    };
  }

  try {
    new URL(url);
  } catch {
    const diagnostic = 'URL de checkout mal formada al validar formato.';
    console.error('[RutaCobro][Wompi]', diagnostic);
    return {
      opened: false,
      method: 'none',
      diagnostic,
    };
  }

  const errors: string[] = [];

  try {
    if (typeof window.AndroidExternalBridge?.openInAppCheckout === 'function') {
      if (window.AndroidExternalBridge.openInAppCheckout(url)) {
        console.info('[RutaCobro][Wompi] Checkout abierto vía AndroidExternalBridge.openInAppCheckout');
        return {
          opened: true,
          method: 'in_app_webview',
          diagnostic: 'Abierto en ventana emergente WebView dentro de la app.',
        };
      }
      errors.push('openInAppCheckout devolvió false');
    }
  } catch (err) {
    errors.push(
      `openInAppCheckout error: ${err instanceof Error ? err.message : 'desconocido'}`
    );
  }

  try {
    const win = window.open(url, '_blank');
    if (win) {
      try {
        win.opener = null;
      } catch {
        // Ignore cross-origin opener assignment restrictions
      }
      console.info('[RutaCobro][Wompi] Checkout abierto vía window.open');
      return {
        opened: true,
        method: 'window_open',
        diagnostic: 'Abierto en ventana emergente / pestaña nueva.',
      };
    }
    errors.push('window.open bloqueado o devolvió null');
  } catch (err) {
    errors.push(
      `window.open error: ${err instanceof Error ? err.message : 'desconocido'}`
    );
  }

  try {
    if (typeof window.AndroidExternalBridge?.openExternalUrl === 'function') {
      if (window.AndroidExternalBridge.openExternalUrl(url)) {
        console.info('[RutaCobro][Wompi] Checkout abierto vía AndroidExternalBridge.openExternalUrl');
        return {
          opened: true,
          method: 'external_bridge',
          diagnostic: 'Abierto en navegador externo del dispositivo.',
        };
      }
      errors.push('openExternalUrl devolvió false');
    }
  } catch (err) {
    errors.push(
      `openExternalUrl error: ${err instanceof Error ? err.message : 'desconocido'}`
    );
  }

  try {
    window.location.assign(url);
    console.info('[RutaCobro][Wompi] Checkout abierto vía navegación directa (location.assign)');
    return {
      opened: true,
      method: 'location_assign',
      diagnostic: 'Abierto por navegación directa.',
    };
  } catch (err) {
    errors.push(
      `location.assign error: ${err instanceof Error ? err.message : 'desconocido'}`
    );
  }

  const diagnostic = `No se pudo abrir la pasarela (${errors.join(' | ') || 'sin métodos disponibles'})`;
  console.error('[RutaCobro][Wompi]', diagnostic);
  return {
    opened: false,
    method: 'none',
    diagnostic,
  };
}

export function openWompiFallbackUrl(url: string): boolean {
  return openWompiFallbackUrlDetailed(url).opened;
}

export function ensureWompiScriptLoaded(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (typeof window.WidgetCheckout === 'function') return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${WOMPI_SCRIPT_URL}"]`
    );
    if (existing) {
      const checkTimer = window.setInterval(() => {
        if (typeof window.WidgetCheckout === 'function') {
          window.clearInterval(checkTimer);
          resolve(true);
        }
      }, 120);
      window.setTimeout(() => {
        window.clearInterval(checkTimer);
        resolve(typeof window.WidgetCheckout === 'function');
      }, 5000);
      return;
    }

    const script = document.createElement('script');
    script.src = WOMPI_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(typeof window.WidgetCheckout === 'function');
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export function buildWompiReference(clientId: number, loanId: number): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `RC-${clientId}-${loanId}-${Date.now()}-${rand}`;
}

function mapWompiLegalIdType(idType: string): string {
  const upper = (idType || '').trim().toUpperCase();
  if (upper === 'NIT') return 'NIT';
  if (upper === 'CE') return 'CE';
  if (upper === 'PASAPORTE' || upper === 'PP') return 'PP';
  return 'CC';
}

export async function openWompiCheckout(params: {
  publicKey: string;
  serverIntegritySignature?: string;
  serverReference?: string;
  amountCop: number;
  client: ClientEntity;
  loanId: number;
}): Promise<
  | { ok: true; transaction: WompiTransactionResult }
  | { ok: false; error: string }
> {
  const publicKey = sanitizeWompiPublicKey(params.publicKey);
  if (!publicKey) {
    return {
      ok: false,
      error: 'La pasarela de pago no está disponible en este momento.',
    };
  }

  const amountCop = roundCop(params.amountCop);
  if (amountCop < 1500) {
    return {
      ok: false,
      error: 'El monto mínimo para cobrar por Wompi es $1.500 COP.',
    };
  }

  const loaded = await ensureWompiScriptLoaded();
  if (!loaded || typeof window.WidgetCheckout !== 'function') {
    return {
      ok: false,
      error:
        'No se pudo abrir Wompi. Verifica tu conexión a internet.',
    };
  }

  const amountInCents = amountCop * 100;
  const reference =
    params.serverReference ||
    buildWompiReference(params.client.id, params.loanId);

  const cleanPhone = (params.client.phone || '')
    .replace(/\D/g, '')
    .replace(/^57/, '')
    .slice(-10);

  const safeName = (params.client.name || 'Cliente RutaCobro')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 80);

  const config: WidgetCheckoutConfig = {
    currency: 'COP',
    amountInCents,
    reference,
    publicKey,
    ...(params.serverIntegritySignature
      ? { signature: { integrity: params.serverIntegritySignature } }
      : {}),
    customerData: {
      fullName: safeName,
      email: params.client.email?.trim() || 'cliente@rutacobro.app',
      ...(cleanPhone.length >= 7
        ? { phoneNumber: cleanPhone, phoneNumberPrefix: '+57' }
        : {}),
      ...(params.client.identification
        ? {
            legalId: params.client.identification.replace(/\D/g, ''),
            legalIdType: mapWompiLegalIdType(params.client.idType),
          }
        : {}),
    },
  };

  return new Promise((resolve) => {
    try {
      const WidgetCtor = window.WidgetCheckout!;
      const checkout = new WidgetCtor(config);
      checkout.open((result) => {
        const tx = result?.transaction;
        if (!tx) {
          resolve({
            ok: false,
            error: 'Pago cancelado o cerrado antes de completarse.',
          });
          return;
        }
        resolve({ ok: true, transaction: tx });
      });
    } catch {
      resolve({
        ok: false,
        error: 'No se pudo abrir Wompi. Verifica tu conexión e intenta de nuevo.',
      });
    }
  });
}

/**
 * Abre Wompi Checkout para compra o renovación de suscripción (30 días / $5.000 COP).
 * Funciona de inmediato incluso si el usuario tiene una demo gratuita de 3 días activa (esDemo === true),
 * sin ningún bloqueo previo al checkout.
 */
export async function openSubscriptionWompiCheckout(params: {
  publicKey: string;
  reference: string;
  amountInCents: number;
  currency?: 'COP';
  signature: string;
  telefono: string;
  checkoutUrl?: string;
  onOpened?: () => void;
}): Promise<
  | { ok: true; openedExternal?: boolean; transaction?: WompiTransactionResult }
  | { ok: false; cancelled?: boolean; scriptError?: boolean; error: string }
> {
  const publicKey = sanitizeWompiPublicKey(params.publicKey);
  const fallbackUrl = buildWompiHostedCheckoutUrl({
    publicKey,
    reference: params.reference,
    amountInCents: params.amountInCents,
    currency: params.currency,
    signature: params.signature,
    telefono: params.telefono,
    checkoutUrl: params.checkoutUrl,
  });

  const openFallback = (): {
    ok: true;
    openedExternal: true;
  } | null => {
    if (!fallbackUrl) return null;
    if (openWompiFallbackUrl(fallbackUrl)) {
      params.onOpened?.();
      return { ok: true, openedExternal: true };
    }
    return null;
  };

  // En APK Android, priorizar siempre la ventana emergente nativa dentro de la app
  // para abrir la URL de checkout sin salir de la aplicación ni bloquear el widget.
  if (
    typeof window !== 'undefined' &&
    typeof window.AndroidExternalBridge?.openInAppCheckout === 'function' &&
    fallbackUrl
  ) {
    if (window.AndroidExternalBridge.openInAppCheckout(fallbackUrl)) {
      params.onOpened?.();
      return { ok: true, openedExternal: true };
    }
  }

  if (!publicKey) {
    const fb = openFallback();
    if (fb) return fb;
    return {
      ok: false,
      error: 'Pulsa "Abrir pasarela de pago" o intenta de nuevo en unos segundos.',
    };
  }

  const loaded = await ensureWompiScriptLoaded();
  if (!loaded || typeof window.WidgetCheckout !== 'function') {
    const fb = openFallback();
    if (fb) return fb;
    return {
      ok: false,
      scriptError: true,
      error: 'Pulsa "Abrir pasarela de pago" o verifica tu conexión a internet.',
    };
  }

  const cleanPhone = String(params.telefono || '')
    .replace(/\D/g, '')
    .slice(-10);

  return new Promise((resolve) => {
    let settled = false;
    let mountWatchdog: number | null = null;
    const finish = (
      res:
        | { ok: true; openedExternal?: boolean; transaction?: WompiTransactionResult }
        | { ok: false; cancelled?: boolean; scriptError?: boolean; error: string }
    ) => {
      if (settled) return;
      settled = true;
      if (mountWatchdog !== null) {
        window.clearTimeout(mountWatchdog);
        mountWatchdog = null;
      }
      resolve(res);
    };

    try {
      const WidgetCtor = window.WidgetCheckout!;
      const checkout = new WidgetCtor({
        currency: params.currency || 'COP',
        amountInCents: Number(params.amountInCents) || 500000,
        reference: params.reference,
        publicKey,
        signature: { integrity: params.signature },
        customerData: {
          phoneNumber: cleanPhone,
          phoneNumberPrefix: '+57',
        },
      });

      checkout.open((result) => {
        const transaccion = result && result.transaction;
        if (!transaccion) {
          finish({
            ok: false,
            cancelled: true,
            error:
              'Se cerró el pago antes de finalizar. Si ya pagaste, toca "Verificar estado de suscripción".',
          });
          return;
        }
        finish({ ok: true, transaction: transaccion });
      });
      params.onOpened?.();

      // Si el contenedor de Wompi fue bloqueado silenciosamente en WebView/móvil, abrir vista dentro de la app
      if (fallbackUrl) {
        mountWatchdog = window.setTimeout(() => {
          if (settled || typeof document === 'undefined') return;
          const wompiMounted = Boolean(
            document.querySelector(
              'iframe[src*="wompi.co"], .waybox-backdrop, .waybox-wrapper, [id*="waybox"]'
            )
          );
          if (!wompiMounted) {
            const fb = openFallback();
            if (fb) finish(fb);
          }
        }, 2200);
      }
    } catch {
      const fb = openFallback();
      if (fb) {
        finish(fb);
        return;
      }
      finish({
        ok: false,
        error: 'Pulsa "Abrir pasarela de pago" o intenta de nuevo en unos segundos.',
      });
    }
  });
}

export interface PendingWompiCheckoutState {
  telefono: string;
  reference: string;
  transactionId?: string;
  startedAt: number;
  previousDays: number;
  previousExpiration?: string | null;
  wasDemo: boolean;
  hadActivePaid: boolean;
}

const STORAGE_KEY_PENDING_CHECKOUT = 'rutacobro_pending_wompi_checkout_v1';
const DEFAULT_PENDING_CHECKOUT_TTL_MS = 30 * 60 * 1000;

export function savePendingWompiCheckout(state: PendingWompiCheckoutState): void {
  if (state.telefono && state.reference) {
    saveLastPaymentReference({
      telefono: state.telefono,
      referencia: state.reference,
      transactionId: state.transactionId,
    });
  }
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_PENDING_CHECKOUT, JSON.stringify(state));
  } catch {
    // ignore storage limits
  }
}

export function getPendingWompiCheckout(
  maxAgeMs = DEFAULT_PENDING_CHECKOUT_TTL_MS
): PendingWompiCheckoutState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PENDING_CHECKOUT);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingWompiCheckoutState>;
    if (!parsed?.telefono || !parsed.startedAt) {
      localStorage.removeItem(STORAGE_KEY_PENDING_CHECKOUT);
      return null;
    }
    if (Date.now() - Number(parsed.startedAt) > maxAgeMs) {
      localStorage.removeItem(STORAGE_KEY_PENDING_CHECKOUT);
      return null;
    }
    return {
      telefono: String(parsed.telefono),
      reference: String(parsed.reference || ''),
      ...(parsed.transactionId
        ? { transactionId: String(parsed.transactionId) }
        : {}),
      startedAt: Number(parsed.startedAt),
      previousDays: Math.max(0, Number(parsed.previousDays) || 0),
      previousExpiration: parsed.previousExpiration ?? null,
      wasDemo: Boolean(parsed.wasDemo),
      hadActivePaid: Boolean(parsed.hadActivePaid),
    };
  } catch {
    return null;
  }
}

export function updatePendingWompiCheckoutDetails(details: {
  transactionId?: string;
  reference?: string;
}): PendingWompiCheckoutState | null {
  const existing = getPendingWompiCheckout();
  if (!existing) return null;
  const txId = String(details.transactionId || '').trim();
  const ref = String(details.reference || '').trim();
  if (!txId && !ref) return existing;
  const updated: PendingWompiCheckoutState = {
    ...existing,
    ...(txId ? { transactionId: txId } : {}),
    ...(ref && !existing.reference ? { reference: ref } : {}),
  };
  savePendingWompiCheckout(updated);
  return updated;
}

export function clearPendingWompiCheckout(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY_PENDING_CHECKOUT);
  } catch {
    // ignore
  }
}

export async function fetchWompiPublicTransactionStatus(
  transactionId: string
): Promise<{
  status: string;
  reference?: string;
  statusMessage?: string;
} | null> {
  const cleanId = String(transactionId || '')
    .replace(/[^A-Za-z0-9_-]/g, '')
    .trim();
  if (!cleanId) return null;

  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), 5000)
      : null;

  try {
    const res = await fetch(
      `https://production.wompi.co/v1/transactions/${encodeURIComponent(cleanId)}`,
      { method: 'GET', cache: 'no-store', signal: controller?.signal }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: {
        status?: string;
        reference?: string;
        status_message?: string;
      };
    };
    const txStatus = normalizeWompiPaymentStatus(json?.data?.status);
    if (!txStatus) return null;
    return {
      status: txStatus,
      ...(json?.data?.reference ? { reference: String(json.data.reference) } : {}),
      ...(json?.data?.status_message
        ? { statusMessage: String(json.data.status_message) }
        : {}),
    };
  } catch {
    return null;
  } finally {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(timer);
    }
  }
}

export function isSubscriptionActivatedAfterCheckout(
  pending: PendingWompiCheckoutState,
  next: WorkerSubscriptionState
): boolean {
  // Regla estricta: nunca activar si el Worker no confirma estado activo
  if (!next.activa) return false;

  const txStatus = normalizeWompiPaymentStatus(next.ultimoPagoEstado);
  const sameReference = Boolean(
    next.referencia && pending.reference && next.referencia === pending.reference
  );

  // Nunca activar si la última transacción reportada fue rechazada, anulada, cancelada o con error
  if (isRejectedPaymentStatus(txStatus)) {
    return false;
  }

  // Si la referencia pendiente aún figura explícitamente en PENDING, esperar aprobación real
  if (txStatus === 'PENDING' && (sameReference || !next.referencia)) {
    return false;
  }

  if (txStatus === 'APPROVED') {
    if (sameReference || !next.esDemo) {
      return true;
    }
  }

  if (!next.esDemo) {
    if (sameReference) return true;
    if (!pending.hadActivePaid) return true;
    if (next.diasRestantes > pending.previousDays) return true;
    if (
      pending.previousExpiration &&
      next.fechaVencimiento &&
      next.fechaVencimiento !== pending.previousExpiration
    ) {
      return true;
    }
  }

  return next.diasRestantes >= pending.previousDays + 15;
}


/**
 * Ruta Cobro — Integración Wompi Checkout (Frontend)
 * © Marea Mutante Studio — Dirigido por Ruben Dario Correa Cuellar
 * Seguridad: el frontend solo utiliza la llave pública (pub_*).
 * Toda firma criptográfica (WOMPI_INTEGRITY_SECRET) y validación de webhooks
 * permanece exclusivamente en el backend de Cloudflare Workers.
 */
import { ClientEntity } from '../types/models';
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
    };
  }
}

const WOMPI_SCRIPT_URL = 'https://checkout.wompi.co/widget.js';

/**
 * Llave pública interna de respaldo de Wompi Colombia.
 * Prioridad de lectura interna:
 * 1) order.publicKey devuelta por Cloudflare Worker (/crear-pago)
 * 2) import.meta.env.VITE_WOMPI_PUBLIC_KEY (.env / entorno de compilación)
 * 3) window.__RUTACOBRO_CONFIG__?.wompiPublicKey o <meta name="wompi-public-key">
 * 4) INTERNAL_WOMPI_PUBLIC_KEY (respaldo interno opcional, solo pub_test_ / pub_prod_)
 * Nunca incluir llaves privadas ni solicitar esta llave por input al cobrador.
 */
export const INTERNAL_WOMPI_PUBLIC_KEY = '';

export function sanitizeWompiPublicKey(rawKey?: string): string {
  const trimmed = String(rawKey || '')
    .replace(/[<>"'`\s]/g, '')
    .trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('tu_llave') ||
    lower.includes('placeholder') ||
    lower.includes('example') ||
    lower.includes('changeme')
  ) {
    return '';
  }
  if (!/^pub_(test|prod)_[A-Za-z0-9_-]{8,}$/.test(trimmed)) {
    return '';
  }
  return trimmed;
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
    const windowCfgKey = sanitizeWompiPublicKey(
      window.__RUTACOBRO_CONFIG__?.wompiPublicKey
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
    } catch (err) {
      resolve({
        ok: false,
        error:
          err instanceof Error
            ? `Error abriendo Wompi: ${err.message}`
            : 'No se pudo iniciar Wompi Checkout.',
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
  onOpened?: () => void;
}): Promise<
  | { ok: true; transaction: WompiTransactionResult }
  | { ok: false; cancelled?: boolean; scriptError?: boolean; error: string }
> {
  const publicKey = sanitizeWompiPublicKey(params.publicKey);
  if (!publicKey) {
    return {
      ok: false,
      error: 'La pasarela de pago no está disponible en este momento.',
    };
  }

  const loaded = await ensureWompiScriptLoaded();
  if (!loaded || typeof window.WidgetCheckout !== 'function') {
    return {
      ok: false,
      scriptError: true,
      error: 'No se pudo abrir Wompi. Verifica tu conexión a internet.',
    };
  }

  const cleanPhone = String(params.telefono || '')
    .replace(/\D/g, '')
    .slice(-10);

  return new Promise((resolve) => {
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
          resolve({
            ok: false,
            cancelled: true,
            error:
              'Se cerró el pago antes de finalizar. Si ya pagaste, toca "Verificar estado de suscripción".',
          });
          return;
        }
        resolve({ ok: true, transaction: transaccion });
      });
      params.onOpened?.();
    } catch {
      resolve({
        ok: false,
        error: 'No se pudo abrir Wompi. Intenta de nuevo en unos segundos.',
      });
    }
  });
}

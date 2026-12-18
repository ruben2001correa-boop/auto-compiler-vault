/**
 * Ruta Cobro — Integración Wompi Checkout (Frontend)
 * © Marea Mutante Studio — Dirigido por Rubén Correa
 * Regla estricta: nunca construir URLs de Wompi manualmente ni usar enlaces de respaldo.
 * Toda URL de pago debe provenir directamente de data.checkoutUrl / data.paymentUrl del Worker.
 */
import {
  WorkerSubscriptionState,
  isRejectedPaymentStatus,
  normalizeWompiPaymentStatus,
  saveLastPaymentReference,
} from '../services/workerApi';

export interface WompiTransactionResult {
  id: string;
  reference: string;
  status: 'APPROVED' | 'DECLINED' | 'PENDING' | 'VOIDED' | 'ERROR' | string;
  paymentMethodType?: string;
  amountInCents?: number;
  currency?: string;
  statusMessage?: string;
}

declare global {
  interface Window {
    __RUTACOBRO_CONFIG__?: {
      wompiPublicKey?: string;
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

export function hasForbiddenUndefinedOrNull(url: string): boolean {
  const trimmed = String(url || '').trim();
  const lower = trimmed.toLowerCase();
  if (!lower || lower.includes('undefined')) return true;
  if (/\/(null|nan)(\/|\?|$)/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    for (const [, val] of parsed.searchParams.entries()) {
      const valLower = val.trim().toLowerCase();
      if (valLower === 'undefined' || valLower === 'null' || valLower === 'nan') {
        return true;
      }
    }
  } catch {
    return true;
  }
  return false;
}

export function validateWompiCheckoutUrlStrict(
  url: string,
  expectedAmountInCents?: number
): { ok: true } | { ok: false; error: string } {
  const trimmed = String(url || '').trim();
  if (!trimmed || !/^https:\/\//i.test(trimmed) || hasForbiddenUndefinedOrNull(trimmed)) {
    return {
      ok: false,
      error: 'URL de checkout inválida, vacía o contiene undefined/null.',
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: 'URL de checkout mal formada al validar formato.',
    };
  }

  if (parsedUrl.protocol !== 'https:') {
    return { ok: false, error: 'La URL de checkout debe usar protocolo HTTPS.' };
  }

  for (const [k, val] of parsedUrl.searchParams.entries()) {
    const valLower = val.trim().toLowerCase();
    if (
      !k.trim() ||
      !val.trim() ||
      valLower === 'undefined' ||
      valLower === 'null' ||
      valLower === 'nan'
    ) {
      return {
        ok: false,
        error: `La URL de checkout contiene parámetro vacío o inválido (${k || 'sin_nombre'}).`,
      };
    }
  }

  if (parsedUrl.hostname.toLowerCase().endsWith('wompi.co')) {
    const signatureIntegrity =
      parsedUrl.searchParams.get('signature:integrity')?.trim() || '';
    const publicKey = parsedUrl.searchParams.get('public-key')?.trim() || '';
    const reference = parsedUrl.searchParams.get('reference')?.trim() || '';
    const currency = parsedUrl.searchParams.get('currency')?.trim() || '';
    const amountRaw =
      parsedUrl.searchParams.get('amount-in-cents')?.trim() || '';
    const amountInCents = Number(amountRaw);

    if (!signatureIntegrity) {
      return {
        ok: false,
        error:
          'Bloqueado: la URL de Wompi recibida no incluye signature:integrity requerida.',
      };
    }
    if (!publicKey.startsWith('pub_')) {
      return {
        ok: false,
        error: 'Bloqueado: la URL de Wompi no incluye public-key válida.',
      };
    }
    if (!reference) {
      return {
        ok: false,
        error: 'Bloqueado: la URL de Wompi no incluye reference.',
      };
    }
    if (!currency) {
      return {
        ok: false,
        error: 'Bloqueado: la URL de Wompi no incluye currency.',
      };
    }
    if (!Number.isFinite(amountInCents) || amountInCents <= 0) {
      return {
        ok: false,
        error: 'Bloqueado: la URL de Wompi no incluye amount-in-cents válido.',
      };
    }
    if (
      typeof expectedAmountInCents === 'number' &&
      expectedAmountInCents > 0 &&
      Math.round(amountInCents) !== Math.round(expectedAmountInCents)
    ) {
      return {
        ok: false,
        error: `Bloqueado: el monto en Wompi (${Math.round(
          amountInCents / 100
        )} COP) no coincide con el monto esperado (${Math.round(
          expectedAmountInCents / 100
        )} COP).`,
      };
    }
  }

  return { ok: true };
}

export interface WompiOpenAttemptResult {
  opened: boolean;
  method:
    | 'in_app_webview'
    | 'window_open'
    | 'external_bridge'
    | 'location_assign'
    | 'none';
  diagnostic: string;
}

export function openWompiFallbackUrlDetailed(
  url: string,
  options?: { expectedAmountInCents?: number }
): WompiOpenAttemptResult {
  if (typeof window === 'undefined') {
    return {
      opened: false,
      method: 'none',
      diagnostic: 'Entorno sin window disponible.',
    };
  }

  const check = validateWompiCheckoutUrlStrict(
    url,
    options?.expectedAmountInCents
  );
  if (!check.ok) {
    console.error('[RutaCobro][Wompi]', check.error);
    return {
      opened: false,
      method: 'none',
      diagnostic: check.error,
    };
  }

  const errors: string[] = [];

  try {
    if (typeof window.AndroidExternalBridge?.openInAppCheckout === 'function') {
      if (window.AndroidExternalBridge.openInAppCheckout(url)) {
        console.info(
          '[RutaCobro][Wompi] Checkout abierto vía AndroidExternalBridge.openInAppCheckout'
        );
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
        console.info(
          '[RutaCobro][Wompi] Checkout abierto vía AndroidExternalBridge.openExternalUrl'
        );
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
    console.info(
      '[RutaCobro][Wompi] Checkout abierto vía navegación directa (location.assign)'
    );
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

  const diagnostic = `No se pudo abrir la pasarela (${
    errors.join(' | ') || 'sin métodos disponibles'
  })`;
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

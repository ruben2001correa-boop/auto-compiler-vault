/**
 * Ruta Cobro — Barra y Modal de Suscripción ($5.000 COP / 30 días + Demo 3 días)
 * © Marea Mutante Studio — Dirigido por Ruben Dario Correa Cuellar
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import {
  buildWompiHostedCheckoutUrl,
  openSubscriptionWompiCheckout,
  openWompiFallbackUrl,
  resolveWompiPublicKey,
} from '../utils/wompi';
import {
  STUDIO_AUTHORSHIP_SIGNATURE,
  WorkerSubscriptionState,
  cleanColombianPhone,
  createSubscriptionOrder,
  fetchSubscriptionStatus,
  formatDisplayDate,
  formatDisplayDateTime,
  getOrCreateDeviceId,
  getStoredCollectorName,
  getStoredPhone,
  isValidColombianMobile,
  sanitizePlainText,
  setStoredCollectorName,
  setStoredPhone,
} from '../services/workerApi';

export type SubscriptionStatus = WorkerSubscriptionState;

export { cleanColombianPhone };

export function puedeOperarRutaCobro(): boolean {
  if (typeof document === 'undefined') return true;
  if (document.body.dataset.suscripcionActiva !== 'true') {
    const modal = document.getElementById('rc-modal-pago');
    if (modal) {
      modal.style.display = 'flex';
    }
    window.dispatchEvent(new CustomEvent('rc-open-subscription-modal'));
    return false;
  }
  return true;
}

if (typeof window !== 'undefined') {
  (
    window as unknown as { puedeOperarRutaCobro?: () => boolean }
  ).puedeOperarRutaCobro = puedeOperarRutaCobro;
}

export function useSubscriptionManager() {
  const { session, showToast, syncNow } = usePortfolio();
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [savedPhone, setSavedPhoneState] = useState<string>(() =>
    getStoredPhone()
  );
  const [savedName, setSavedNameState] = useState<string>(
    () => getStoredCollectorName() || session.loggedInUser || ''
  );

  const [status, setStatus] = useState<WorkerSubscriptionState>(() => ({
    activa: false,
    esDemo: false,
    diasRestantes: 0,
    fechaVencimiento: null,
    telefono: getStoredPhone(),
    nombre: getStoredCollectorName() || session.loggedInUser || 'Cobrador',
    dispositivo: deviceId,
  }));
  const [checking, setChecking] = useState<boolean>(false);
  const [paying, setPaying] = useState<boolean>(false);
  const [checkoutStarted, setCheckoutStarted] = useState<boolean>(false);
  const [lastCheckoutUrl, setLastCheckoutUrl] = useState<string>('');
  const [overrideDetail, setOverrideDetail] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const applyStatus = useCallback((next: WorkerSubscriptionState) => {
    setStatus(next);
    if (typeof document !== 'undefined') {
      document.body.dataset.suscripcionActiva = next.activa ? 'true' : 'false';
    }
  }, []);

  const checkSubscription = useCallback(
    async (
      rawPhone: string,
      rawName?: string,
      silent = false
    ): Promise<WorkerSubscriptionState> => {
      const tel = cleanColombianPhone(rawPhone);
      const nombre = sanitizePlainText(
        rawName ?? (savedName || session.loggedInUser || 'Cobrador'),
        60
      );

      if (!isValidColombianMobile(tel)) {
        const empty: WorkerSubscriptionState = {
          activa: false,
          esDemo: false,
          diasRestantes: 0,
          fechaVencimiento: null,
          telefono: tel,
          nombre,
          dispositivo: deviceId,
        };
        applyStatus(empty);
        if (!silent) {
          const msg =
            'Ingresa un celular colombiano válido de 10 dígitos (debe iniciar en 3).';
          setLastError(msg);
          showToast(msg);
        }
        return empty;
      }

      setChecking(true);
      setOverrideDetail(null);
      setLastError(null);
      setStoredPhone(tel);
      if (nombre) setStoredCollectorName(nombre);
      setSavedPhoneState(tel);
      setSavedNameState(nombre);

      const res = await fetchSubscriptionStatus({
        telefono: tel,
        nombre,
        dispositivo: deviceId,
      });

      setChecking(false);

      if (!res.ok) {
        applyStatus(res.state);
        setLastError(res.error || 'No se pudo consultar la suscripción.');
        if (!silent) {
          showToast(res.error || 'Error consultando el estado de suscripción.');
        }
        return res.state;
      }

      const wasCheckoutStarted = checkoutStarted;
      applyStatus(res.state);
      if (res.state.activa) {
        if (wasCheckoutStarted && res.state.esDemo) {
          // Si estaba en demo y acaba de abrir checkout, mantener visible la opción de verificar cuando Wompi confirme el webhook
          setOverrideDetail(
            `Demo activa (${res.state.diasRestantes} día(s)). Si acabas de completar el pago en Wompi, vuelve a pulsar "Verificar estado de suscripción" en unos segundos para ver los 30 días sumados.`
          );
          if (!silent) {
            showToast(
              `Demo de 3 días activa (${res.state.diasRestantes} día(s)). Si ya pagaste, verifica de nuevo en unos segundos.`
            );
          }
        } else {
          setCheckoutStarted(false);
          if (!silent) {
            showToast(
              res.state.esDemo
                ? `Demo de 3 días activa (${res.state.diasRestantes} día(s) restantes). Puedes comprar 30 días cuando quieras.`
                : `Suscripción activa: ${res.state.diasRestantes} día(s) disponibles.`
            );
          }
        }
      } else if (!silent) {
        showToast('Suscripción vencida o inactiva. Activa 30 días por $5.000 COP.');
      }
      return res.state;
    },
    [applyStatus, checkoutStarted, deviceId, savedName, session.loggedInUser, showToast]
  );

  useEffect(() => {
    if (savedPhone.length === 10) {
      void checkSubscription(savedPhone, savedName, true);
    } else {
      applyStatus({
        activa: false,
        esDemo: false,
        diasRestantes: 0,
        fechaVencimiento: null,
        telefono: '',
        nombre: savedName || 'Cobrador',
        dispositivo: deviceId,
      });
    }
    // Check once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startPayment = useCallback(
    async (
      rawPhone: string,
      rawName?: string,
      onCloseModal?: () => void
    ): Promise<boolean> => {
      const tel = cleanColombianPhone(rawPhone);
      if (!isValidColombianMobile(tel)) {
        const msg =
          'Ingresa un celular colombiano válido de 10 dígitos (debe iniciar en 3).';
        setLastError(msg);
        showToast(msg);
        return false;
      }

      const cleanName = sanitizePlainText(rawName || '', 60);
      if (cleanName) {
        setStoredCollectorName(cleanName);
        setSavedNameState(cleanName);
      }

      setPaying(true);
      setLastError(null);
      setOverrideDetail(null);
      try {
        const orderRes = await createSubscriptionOrder(tel);
        if (!orderRes.ok) {
          setLastError(orderRes.error);
          showToast(orderRes.error);
          return false;
        }

        const orden = orderRes.order;
        setStoredPhone(orden.telefono);
        setSavedPhoneState(orden.telefono);

        const publicKey = resolveWompiPublicKey(orden.publicKey);
        const fallbackUrl = buildWompiHostedCheckoutUrl({
          publicKey,
          reference: orden.reference,
          amountInCents: orden.amountInCents,
          currency: orden.currency,
          signature: orden.signature,
          telefono: orden.telefono,
          checkoutUrl: orden.checkoutUrl || orden.url,
        });
        setLastCheckoutUrl(fallbackUrl);

        if (!publicKey) {
          if (fallbackUrl && openWompiFallbackUrl(fallbackUrl)) {
            setCheckoutStarted(true);
            setOverrideDetail(
              'Pasarela de pago abierta. Al terminar, pulsa "Verificar estado de suscripción".'
            );
            showToast('Abriendo pasarela de pago...');
            return true;
          }

          const msg =
            'No fue posible abrir Wompi automáticamente. Verifica tu conexión e intenta de nuevo en unos segundos.';
          setLastError(msg);
          showToast(msg);
          return false;
        }

        setCheckoutStarted(true);
        const wompiRes = await openSubscriptionWompiCheckout({
          publicKey,
          currency: orden.currency,
          amountInCents: orden.amountInCents,
          reference: orden.reference,
          signature: orden.signature,
          telefono: orden.telefono,
          checkoutUrl: fallbackUrl,
          onOpened: () => setPaying(false),
        });

        if (!wompiRes.ok) {
          if (wompiRes.cancelled) {
            setOverrideDetail(wompiRes.error);
            showToast(wompiRes.error);
          } else {
            setLastError(wompiRes.error);
            showToast(wompiRes.error);
          }
          return false;
        }

        if (wompiRes.openedExternal || !wompiRes.transaction) {
          setOverrideDetail(
            'Pasarela de pago abierta en el navegador. Cuando finalices, pulsa "Verificar estado de suscripción".'
          );
          showToast(
            'Pasarela abierta. Al terminar, toca "Verificar estado de suscripción".'
          );
          return true;
        }

        const transaccion = wompiRes.transaction;
        if (transaccion.status === 'APPROVED') {
          onCloseModal?.();
          setOverrideDetail(
            'Pago aprobado. Confirmando tus 30 días de acceso...'
          );
          window.setTimeout(async () => {
            const estado = await checkSubscription(
              orden.telefono,
              cleanName || savedName
            );
            if (estado.activa && !estado.esDemo) {
              showToast(
                `¡Listo! Tu suscripción quedó activa con ${estado.diasRestantes} días acumulados.`
              );
              void syncNow(orden.telefono);
            } else if (estado.activa) {
              showToast(
                'Pago aprobado. Toca "Verificar estado de suscripción" en unos segundos para ver los días sumados.'
              );
            } else {
              showToast(
                'Pago aprobado. Toca "Verificar estado de suscripción" en unos segundos.'
              );
            }
          }, 2200);
        } else if (transaccion.status === 'PENDING') {
          setOverrideDetail(
            'Pago pendiente de confirmación bancaria. Usa "Verificar estado de suscripción" en unos momentos para ver los 30 días sumados.'
          );
          showToast(
            'Pago pendiente. Usa "Verificar estado de suscripción" cuando finalice.'
          );
        } else {
          const detail = transaccion.statusMessage
            ? ` (${transaccion.statusMessage})`
            : '';
          const msg = `Pago ${transaccion.status}${detail}. No se activó la renovación.`;
          setLastError(msg);
          showToast(msg);
        }
        return true;
      } catch {
        const msg = 'Error de conexión con el servidor de pagos.';
        setLastError(msg);
        showToast(msg);
        return false;
      } finally {
        setPaying(false);
      }
    },
    [checkSubscription, savedName, showToast, syncNow]
  );

  return {
    deviceId,
    savedPhone,
    savedName,
    status,
    checking,
    paying,
    checkoutStarted,
    lastCheckoutUrl,
    overrideDetail,
    lastError,
    checkSubscription,
    startPayment,
  };
}

export const SubscriptionBar: React.FC<{
  status: WorkerSubscriptionState;
  checking: boolean;
  overrideDetail: string | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'pending' | 'error';
  lastSyncAt: string | null;
  onSyncNow: () => void;
  onOpenModal: () => void;
}> = ({
  status,
  checking,
  overrideDetail,
  syncStatus,
  lastSyncAt,
  onSyncNow,
  onOpenModal,
}) => {
  const titulo = checking
    ? 'Suscripción: Verificando...'
    : status.activa && status.esDemo
    ? `Demo gratuita 3 días (${status.telefono})`
    : status.activa
    ? `Suscripción activa (${status.telefono})`
    : `Suscripción vencida (${status.telefono || 'Sin activar'})`;

  const vencimientoStr = status.fechaVencimiento
    ? `Vence: ${formatDisplayDate(status.fechaVencimiento)}`
    : '';

  const detalle = overrideDetail
    ? overrideDetail
    : status.activa && status.esDemo
    ? `Demo gratuita de 3 días · Quedan ${status.diasRestantes} día(s)${
        vencimientoStr ? ` · ${vencimientoStr}` : ''
      } antes de requerir renovación.`
    : status.activa
    ? `Te quedan ${status.diasRestantes} día(s) disponibles${
        vencimientoStr ? ` · ${vencimientoStr}` : ''
      }.`
    : status.telefono
    ? 'Tu acceso está bloqueado. Activa o renueva 30 días por $5.000 COP.'
    : 'Ingresa tu celular para activar tu demo de 3 días o plan mensual.';

  const syncLabel =
    syncStatus === 'syncing'
      ? 'Respaldo: Sincronizando...'
      : syncStatus === 'synced'
      ? `Respaldo: Sincronizado${
          lastSyncAt ? ` (${formatDisplayDateTime(lastSyncAt)})` : ''
        }`
      : syncStatus === 'pending'
      ? 'Respaldo: Pendiente (sin señal, guardado local)'
      : syncStatus === 'error'
      ? 'Respaldo: Error de red (reintento automático)'
      : 'Respaldo en la nube listo';

  return (
    <div
      id="rc-barra-suscripcion"
      className="mx-3 mt-2.5 rounded-xl bg-[#141821] p-3 text-slate-50 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {status.activa && status.esDemo ? (
              <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
            ) : status.activa ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
            )}
            <strong
              id="rc-estado-titulo"
              className="truncate text-xs font-extrabold"
            >
              {titulo}
            </strong>
          </div>
          <div
            id="rc-estado-detalle"
            className="mt-0.5 text-[11px] leading-snug text-slate-300"
          >
            {detalle}
          </div>
        </div>
        <button
          id="rc-btn-abrir-pago"
          type="button"
          onClick={onOpenModal}
          className={`shrink-0 rounded-lg px-3 py-2 text-[11px] font-extrabold text-white shadow active:scale-[0.98] ${
            status.activa && !status.esDemo
              ? 'bg-[#16a34a] hover:bg-green-700'
              : status.activa && status.esDemo
              ? 'bg-amber-600 hover:bg-amber-700'
              : 'bg-[#C62828] hover:bg-red-700'
          }`}
        >
          {status.activa && !status.esDemo
            ? 'Renovar (+30d)'
            : status.activa && status.esDemo
            ? 'Comprar 30d ($5.000)'
            : 'Pagar $5.000'}
        </button>
      </div>

      {/* Lightweight Cloud D1 Sync indicator */}
      <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-1.5 text-[10px] text-slate-400">
        <span className="flex items-center gap-1 truncate">
          {syncStatus === 'pending' || syncStatus === 'error' ? (
            <CloudOff className="h-3 w-3 shrink-0 text-amber-400" />
          ) : (
            <Cloud
              className={`h-3 w-3 shrink-0 ${
                syncStatus === 'syncing'
                  ? 'animate-pulse text-sky-400'
                  : 'text-emerald-400'
              }`}
            />
          )}
          <span className="truncate">{syncLabel}</span>
        </span>
        <button
          type="button"
          onClick={onSyncNow}
          className="ml-2 flex shrink-0 items-center gap-1 rounded bg-slate-800 px-2 py-0.5 font-bold text-slate-200 hover:bg-slate-700"
        >
          <RefreshCw
            className={`h-2.5 w-2.5 ${
              syncStatus === 'syncing' ? 'animate-spin' : ''
            }`}
          />
          Sincronizar
        </button>
      </div>
    </div>
  );
};

export const SubscriptionModal: React.FC<{
  open: boolean;
  deviceId: string;
  savedPhone: string;
  savedName: string;
  status: WorkerSubscriptionState;
  checking: boolean;
  paying: boolean;
  checkoutStarted: boolean;
  lastCheckoutUrl?: string;
  overrideDetail?: string | null;
  lastError: string | null;
  onClose: () => void;
  onCheck: (
    phone: string,
    name?: string,
    silent?: boolean
  ) => Promise<WorkerSubscriptionState>;
  onPay: (
    phone: string,
    name?: string,
    onCloseModal?: () => void
  ) => Promise<boolean>;
  onOpenCloudBackup: () => void;
  onOpenLegal?: () => void;
}> = ({
  open,
  deviceId,
  savedPhone,
  savedName,
  status,
  checking,
  paying,
  checkoutStarted,
  lastCheckoutUrl,
  overrideDetail,
  lastError,
  onClose,
  onCheck,
  onPay,
  onOpenCloudBackup,
  onOpenLegal,
}) => {
  const [phoneInput, setPhoneInput] = useState(savedPhone || '');
  const [nameInput, setNameInput] = useState(savedName || '');

  useEffect(() => {
    if (open) {
      setPhoneInput(savedPhone || status.telefono || '');
      setNameInput(savedName || status.nombre || '');
    }
  }, [open, savedPhone, savedName, status.telefono, status.nombre]);

  return (
    <div
      id="rc-modal-pago"
      style={{ display: open ? 'flex' : 'none' }}
      className="fixed inset-0 z-50 items-center justify-center bg-black/75 p-4"
    >
      <div className="max-h-[92vh] w-full max-w-[390px] overflow-y-auto rounded-2xl bg-[#1e293b] p-5 text-slate-50 shadow-2xl">
        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-white">
              Suscripción Mensual — $5.000 COP
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Vincula tu demo de 3 días o 30 días de acceso completo a tu
              celular en Colombia.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de suscripción"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-700/70 text-slate-300 hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Status banner */}
        {status.activa && status.esDemo ? (
          <div className="mb-3 rounded-xl border border-amber-400/40 bg-amber-500/15 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-extrabold text-amber-300">
              <Sparkles className="h-4 w-4 shrink-0" />
              Demo gratuita de 3 días activa
            </div>
            <p className="mt-1 text-amber-100">
              Te quedan <strong>{status.diasRestantes} día(s)</strong>{' '}
              {status.fechaVencimiento
                ? `(vence el ${formatDisplayDate(status.fechaVencimiento)})`
                : ''}
              . Puedes comprar tus 30 días ahora mismo ($5.000 COP) sin esperar a
              que venza: los días se sumarán a tu acceso.
            </p>
          </div>
        ) : status.activa ? (
          <div className="mb-3 rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-extrabold text-emerald-300">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Suscripción activa ({status.telefono})
            </div>
            <p className="mt-1 text-emerald-100">
              Días restantes: <strong>{status.diasRestantes}</strong>
              {status.fechaVencimiento
                ? ` · Vence: ${formatDisplayDate(status.fechaVencimiento)}`
                : ''}
            </p>
          </div>
        ) : (
          <div className="mb-3 rounded-xl border border-rose-400/40 bg-rose-500/15 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-extrabold text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Suscripción vencida o sin activar
            </div>
            <p className="mt-1 text-rose-100">
              Consulta tu número para activar la demo de 3 días o paga{' '}
              <strong>$5.000 COP</strong> para habilitar 30 días de operación.
            </p>
          </div>
        )}

        {overrideDetail && (
          <div className="mb-3 rounded-lg border border-sky-400/40 bg-sky-950/50 px-3 py-2 text-[11px] font-semibold text-sky-200">
            {overrideDetail}
          </div>
        )}

        {lastError && (
          <div className="mb-3 rounded-lg border border-red-400/40 bg-red-950/60 px-3 py-2 text-[11px] font-semibold text-red-200">
            {lastError}
          </div>
        )}

        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="rc-input-telefono"
              className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-200"
            >
              <Smartphone className="h-3.5 w-3.5 text-emerald-400" />
              Número de teléfono (10 dígitos)
            </label>
            <input
              id="rc-input-telefono"
              type="tel"
              inputMode="numeric"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="Ej: 3001234567"
              maxLength={15}
              className="h-11 w-full rounded-xl border border-slate-600 bg-[#0f172a] px-3 text-base font-bold text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="rc-input-nombre"
              className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-200"
            >
              <User className="h-3.5 w-3.5 text-sky-400" />
              Nombre del cobrador / ruta (opcional)
            </label>
            <input
              id="rc-input-nombre"
              type="text"
              value={nameInput}
              onChange={(e) =>
                setNameInput(sanitizePlainText(e.target.value, 60))
              }
              placeholder="Ej: Carlos Cobrador"
              className="h-10 w-full rounded-xl border border-slate-600 bg-[#0f172a] px-3 text-xs font-semibold text-white outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="mt-2 mb-3 text-[10px] text-slate-400">
          ID Dispositivo soporte: <span className="font-mono">{deviceId}</span>
        </div>

        {savedPhone &&
          isValidColombianMobile(phoneInput) &&
          cleanColombianPhone(phoneInput) !== savedPhone && (
            <div className="mb-3 rounded-xl border border-amber-400/50 bg-amber-500/15 p-2.5 text-[11px] font-semibold text-amber-200">
              Atención: estás consultando o pagando para un número distinto al
              activo (<strong>{savedPhone}</strong>). Al validar o pagar se
              vinculará este nuevo celular a tu sesión y respaldo en la nube.
            </div>
          )}

        <div className="space-y-2">
          <button
            id="rc-btn-pagar"
            type="button"
            disabled={paying}
            onClick={() => void onPay(phoneInput, nameInput, onClose)}
            className="h-11 w-full rounded-xl bg-[#22c55e] text-xs font-extrabold text-[#052e16] shadow hover:bg-green-400 disabled:opacity-60"
          >
            {paying
              ? 'Abriendo Wompi...'
              : 'Pagar / Renovar 30 días ($5.000 COP)'}
          </button>

          {checkoutStarted && lastCheckoutUrl && (
            <a
              href={lastCheckoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (
                  typeof window !== 'undefined' &&
                  window.AndroidExternalBridge?.openExternalUrl?.(lastCheckoutUrl)
                ) {
                  e.preventDefault();
                }
              }}
              className="flex h-9 w-full items-center justify-center rounded-xl border border-emerald-400/50 bg-emerald-500/15 text-xs font-extrabold text-emerald-200 hover:bg-emerald-500/25"
            >
              Abrir enlace de pago Wompi directamente
            </a>
          )}

          <div className="flex gap-2">
            <button
              id="rc-btn-consultar"
              type="button"
              disabled={checking}
              onClick={() => void onCheck(phoneInput, nameInput, false)}
              className="h-10 flex-1 rounded-xl border border-slate-500 bg-transparent text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {checking ? 'Consultando...' : 'Consultar / Demo 3d'}
            </button>
            <button
              id="rc-btn-verificar-estado"
              type="button"
              disabled={checking}
              onClick={() => void onCheck(phoneInput, nameInput, false)}
              className={`h-10 flex-1 rounded-xl text-xs font-extrabold ${
                checkoutStarted
                  ? 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                  : 'border border-sky-500/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
              } disabled:opacity-60`}
            >
              Verificar estado de suscripción
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCloudBackup();
            }}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800/80 text-[11px] font-bold text-slate-200 hover:bg-slate-800"
          >
            <Cloud className="h-3.5 w-3.5 text-sky-400" />
            Restaurar respaldo desde la nube
          </button>
        </div>

        <button
          id="rc-btn-cerrar"
          type="button"
          onClick={onClose}
          className="mt-2 w-full py-1.5 text-xs font-semibold text-slate-400 hover:text-slate-200"
        >
          Cerrar
        </button>

        <div className="mt-2 border-t border-slate-700/70 pt-2 text-center text-[10px] text-slate-400">
          <div>{STUDIO_AUTHORSHIP_SIGNATURE}</div>
          {onOpenLegal && (
            <button
              type="button"
              onClick={onOpenLegal}
              className="mt-1 font-bold text-sky-300 underline underline-offset-2"
            >
              Ver Términos y Política de Privacidad
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

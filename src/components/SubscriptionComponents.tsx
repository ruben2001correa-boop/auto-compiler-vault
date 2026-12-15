/**
 * Ruta Cobro — Barra y Modal de Suscripción ($5.000 COP / 30 días + Demo 3 días)
 * © Marea Mutante Studio — Dirigido por Rubén Correa
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  PendingWompiCheckoutState,
  buildWompiHostedCheckoutUrl,
  clearPendingWompiCheckout,
  getPendingWompiCheckout,
  getWompiPublicKeyResolution,
  isSubscriptionActivatedAfterCheckout,
  openSubscriptionWompiCheckout,
  openWompiFallbackUrlDetailed,
  resolveWompiPaymentLink,
  savePendingWompiCheckout,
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
  const { session, showToast, notifySubscriptionActivated } = usePortfolio();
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
  const [checkoutStarted, setCheckoutStarted] = useState<boolean>(() =>
    Boolean(getPendingWompiCheckout())
  );
  const [lastCheckoutUrl, setLastCheckoutUrl] = useState<string>('');
  const [overrideDetail, setOverrideDetail] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastDiagnostic, setLastDiagnostic] = useState<string | null>(null);

  const autoPollingActiveRef = useRef<boolean>(false);
  const autoPollTimerRef = useRef<number | null>(null);
  const autoPollRunIdRef = useRef<number>(0);
  const lastAutoTriggerAtRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const statusRef = useRef<WorkerSubscriptionState>(status);
  statusRef.current = status;

  const stopAutoVerification = useCallback(() => {
    autoPollRunIdRef.current += 1;
    autoPollingActiveRef.current = false;
    if (autoPollTimerRef.current !== null) {
      window.clearTimeout(autoPollTimerRef.current);
      autoPollTimerRef.current = null;
    }
  }, []);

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
      setLastDiagnostic(null);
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
        if (res.diagnostic) {
          setLastDiagnostic(
            `Consulta de estado | Tel: ${tel} | Soporte: ${deviceId} | ${res.diagnostic}`
          );
        }
        if (!silent) {
          showToast(res.error || 'Error consultando el estado de suscripción.');
        }
        return res.state;
      }

      const pendingCheckout = getPendingWompiCheckout();
      const matchesPending =
        Boolean(pendingCheckout) && pendingCheckout!.telefono === res.state.telefono;
      const confirmedFromPending =
        matchesPending &&
        isSubscriptionActivatedAfterCheckout(pendingCheckout!, res.state);

      applyStatus(res.state);
      if (res.state.activa) {
        if (confirmedFromPending) {
          stopAutoVerification();
          clearPendingWompiCheckout();
          setCheckoutStarted(false);
          setOverrideDetail(
            `¡Pago confirmado! Tus ${res.state.diasRestantes} día(s) de acceso ya están activos.`
          );
          notifySubscriptionActivated(res.state.diasRestantes, res.state.telefono);
        } else if ((checkoutStarted || matchesPending) && res.state.esDemo) {
          setOverrideDetail(
            `Demo activa (${res.state.diasRestantes} día(s)). Si ya pagaste en Wompi, espera unos segundos y toca "Verificar estado de suscripción".`
          );
          if (!silent) {
            showToast(
              `Demo de 3 días activa (${res.state.diasRestantes} día(s)). Si ya pagaste, verifica de nuevo en unos segundos.`
            );
          }
        } else {
          if (matchesPending && !res.state.esDemo) {
            stopAutoVerification();
            clearPendingWompiCheckout();
          }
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
    [
      applyStatus,
      checkoutStarted,
      deviceId,
      notifySubscriptionActivated,
      savedName,
      session.loggedInUser,
      showToast,
      stopAutoVerification,
    ]
  );

  const scheduleBoundedAutoVerification = useCallback(
    (explicitPending?: PendingWompiCheckoutState | null, onConfirmed?: () => void) => {
      const pending = explicitPending ?? getPendingWompiCheckout();
      if (!pending || !isValidColombianMobile(pending.telefono)) return;

      const now = Date.now();
      if (autoPollingActiveRef.current) return;
      if (now - lastAutoTriggerAtRef.current < 1500) return;

      lastAutoTriggerAtRef.current = now;
      autoPollingActiveRef.current = true;
      const runId = ++autoPollRunIdRef.current;
      const retryDelaysMs = [900, 3000, 5000, 7000];

      const runAttempt = async (attemptIdx: number) => {
        if (!isMountedRef.current || autoPollRunIdRef.current !== runId) {
          autoPollingActiveRef.current = false;
          return;
        }
        if (
          typeof document !== 'undefined' &&
          document.visibilityState === 'hidden'
        ) {
          autoPollingActiveRef.current = false;
          return;
        }
        const activePending = getPendingWompiCheckout();
        if (!activePending || activePending.telefono !== pending.telefono) {
          autoPollingActiveRef.current = false;
          return;
        }

        if (attemptIdx === 0) {
          setOverrideDetail('Verificando confirmación del pago...');
        }

        const res = await fetchSubscriptionStatus({
          telefono: activePending.telefono,
          nombre: savedName || session.loggedInUser || 'Cobrador',
          dispositivo: deviceId,
        });

        if (!isMountedRef.current || autoPollRunIdRef.current !== runId) {
          autoPollingActiveRef.current = false;
          return;
        }

        if (res.ok) {
          applyStatus(res.state);
          if (isSubscriptionActivatedAfterCheckout(activePending, res.state)) {
            autoPollingActiveRef.current = false;
            clearPendingWompiCheckout();
            setCheckoutStarted(false);
            setLastError(null);
            setOverrideDetail(
              `¡Pago confirmado! Tu acceso quedó activo con ${res.state.diasRestantes} día(s).`
            );
            notifySubscriptionActivated(
              res.state.diasRestantes,
              res.state.telefono
            );
            onConfirmed?.();
            return;
          }
        }

        const nextIdx = attemptIdx + 1;
        if (nextIdx >= retryDelaysMs.length) {
          autoPollingActiveRef.current = false;
          setOverrideDetail(
            'Si ya realizaste el pago, espera unos segundos y pulsa "Verificar estado de suscripción".'
          );
          return;
        }

        autoPollTimerRef.current = window.setTimeout(() => {
          void runAttempt(nextIdx);
        }, retryDelaysMs[nextIdx]);
      };

      autoPollTimerRef.current = window.setTimeout(() => {
        void runAttempt(0);
      }, retryDelaysMs[0]);
    },
    [
      applyStatus,
      deviceId,
      notifySubscriptionActivated,
      savedName,
      session.loggedInUser,
    ]
  );

  useEffect(() => {
    isMountedRef.current = true;
    const initialPending = getPendingWompiCheckout();
    if (savedPhone.length === 10) {
      void checkSubscription(savedPhone, savedName, true);
    } else if (initialPending && isValidColombianMobile(initialPending.telefono)) {
      void checkSubscription(initialPending.telefono, savedName, true);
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

    if (initialPending) {
      scheduleBoundedAutoVerification(initialPending);
    }

    return () => {
      isMountedRef.current = false;
      stopAutoVerification();
    };
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handleReturnToApp = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      const pending = getPendingWompiCheckout();
      if (!pending) return;
      scheduleBoundedAutoVerification(pending);
    };

    document.addEventListener('visibilitychange', handleReturnToApp);
    window.addEventListener('focus', handleReturnToApp);
    window.addEventListener('pageshow', handleReturnToApp);
    window.addEventListener('rc-checkout-closed', handleReturnToApp);
    return () => {
      document.removeEventListener('visibilitychange', handleReturnToApp);
      window.removeEventListener('focus', handleReturnToApp);
      window.removeEventListener('pageshow', handleReturnToApp);
      window.removeEventListener('rc-checkout-closed', handleReturnToApp);
    };
  }, [scheduleBoundedAutoVerification]);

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
        const diag = `Validación de teléfono fallida (valor="${tel || 'vacío'}") | Soporte=${deviceId}`;
        console.warn('[RutaCobro][Pago]', diag);
        setLastError(msg);
        setLastDiagnostic(diag);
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
      setLastDiagnostic(null);
      setOverrideDetail(null);
      try {
        const orderRes = await createSubscriptionOrder(tel);
        const orden = orderRes.ok ? orderRes.order : null;
        const resolvedPhone = orden?.telefono || tel;

        setStoredPhone(resolvedPhone);
        setSavedPhoneState(resolvedPhone);

        const keyResolution = getWompiPublicKeyResolution(orden?.publicKey);
        const publicKey = keyResolution.publicKey;
        const explicitPaymentLink = resolveWompiPaymentLink(
          orden?.checkoutUrl || orden?.url
        );
        const fallbackReference =
          orden?.reference || `RC-${resolvedPhone}-${Date.now()}`;
        const fallbackAmountInCents = orden?.amountInCents || 500000;
        const fallbackCurrency = orden?.currency || 'COP';
        const fallbackSignature = orden?.signature || '';

        const fallbackUrl = buildWompiHostedCheckoutUrl({
          publicKey,
          reference: fallbackReference,
          amountInCents: fallbackAmountInCents,
          currency: fallbackCurrency,
          signature: fallbackSignature,
          telefono: resolvedPhone,
          checkoutUrl: orden?.checkoutUrl || orden?.url,
        });
        if (fallbackUrl) {
          setLastCheckoutUrl(fallbackUrl);
        }

        const hasInAppBridge =
          typeof window !== 'undefined' &&
          typeof window.AndroidExternalBridge?.openInAppCheckout === 'function';
        const checkoutHost = (() => {
          if (!fallbackUrl) return 'sin-url';
          try {
            return new URL(fallbackUrl).host;
          } catch {
            return 'url-invalida';
          }
        })();

        const buildDiagLine = (motivo: string, extra?: string) =>
          [
            `Motivo: ${motivo}`,
            `Tel: ${resolvedPhone}`,
            `Soporte: ${deviceId}`,
            `Orden: ${orderRes.ok ? 'OK' : `${orderRes.errorKind}(http=${orderRes.status})`}`,
            `Llave: ${keyResolution.source}`,
            `LinkDirecto: ${explicitPaymentLink ? 'sí' : 'no'}`,
            `CheckoutURL: ${fallbackUrl ? checkoutHost : 'faltante'}`,
            `Entorno: ${hasInAppBridge ? 'APK-WebView' : 'Web/Navegador'}`,
            ...(extra ? [extra] : []),
          ].join(' | ');

        const pendingState: PendingWompiCheckoutState = {
          telefono: resolvedPhone,
          reference: fallbackReference,
          startedAt: Date.now(),
          previousDays:
            statusRef.current.telefono === resolvedPhone
              ? statusRef.current.diasRestantes
              : 0,
          wasDemo:
            statusRef.current.telefono === resolvedPhone
              ? statusRef.current.esDemo
              : false,
          hadActivePaid:
            statusRef.current.telefono === resolvedPhone
              ? statusRef.current.activa && !statusRef.current.esDemo
              : false,
        };

        if (!orderRes.ok) {
          if (fallbackUrl) {
            stopAutoVerification();
            savePendingWompiCheckout(pendingState);
            setCheckoutStarted(true);
            const openAttempt = openWompiFallbackUrlDetailed(fallbackUrl);
            setPaying(false);
            const diag = buildDiagLine(
              `Orden previa falló (${orderRes.diagnostic}), usando respaldo`,
              `Apertura: ${openAttempt.diagnostic}`
            );
            console.warn('[RutaCobro][Pago]', diag);
            setLastDiagnostic(diag);
            if (openAttempt.opened) {
              setOverrideDetail(
                'Pasarela de pago abierta dentro de la app. Al completar el pago o volver, verificaremos tu acceso automáticamente.'
              );
              showToast('Abriendo pasarela de pago...');
              scheduleBoundedAutoVerification(pendingState, onCloseModal);
            } else {
              setOverrideDetail(
                'Toca "Abrir pasarela de pago" abajo para completar tu pago en Wompi.'
              );
              showToast('Toca "Abrir pasarela de pago" para continuar.');
            }
            return true;
          }

          const exactMsg =
            orderRes.errorKind === 'timeout'
              ? 'Tiempo de espera agotado al conectar con el servidor de pagos para generar tu orden.'
              : orderRes.errorKind === 'network'
              ? `${orderRes.error} No se pudo generar la orden de pago.`
              : orderRes.errorKind === 'http'
              ? `Error del servidor (HTTP ${orderRes.status}) al preparar la orden de pago.`
              : publicKey
              ? `${orderRes.error} No se recibió firma/referencia válida del servidor.`
              : `${orderRes.error} (Falta URL de checkout o llave pública).`;
          const diag = buildDiagLine(orderRes.diagnostic);
          console.error('[RutaCobro][Pago] Abortado sin fallbackUrl:', diag);
          setLastError(exactMsg);
          setLastDiagnostic(diag);
          setOverrideDetail(exactMsg);
          showToast(exactMsg);
          return false;
        }

        if (!publicKey || (hasInAppBridge && fallbackUrl)) {
          if (fallbackUrl) {
            stopAutoVerification();
            savePendingWompiCheckout(pendingState);
            setCheckoutStarted(true);
            const openAttempt = openWompiFallbackUrlDetailed(fallbackUrl);
            setPaying(false);
            if (openAttempt.opened) {
              setLastDiagnostic(
                buildDiagLine('Checkout abierto', `Método: ${openAttempt.method}`)
              );
              setOverrideDetail(
                'Pasarela de pago abierta dentro de la app. Al completar el pago o volver, verificaremos tu acceso automáticamente.'
              );
              showToast('Abriendo pasarela de pago...');
              scheduleBoundedAutoVerification(pendingState, onCloseModal);
            } else {
              const diag = buildDiagLine(
                'Apertura automática bloqueada',
                openAttempt.diagnostic
              );
              console.error('[RutaCobro][Pago]', diag);
              setLastDiagnostic(diag);
              setOverrideDetail(
                'La apertura automática fue bloqueada. Toca "Abrir pasarela de pago" abajo para completar tu pago.'
              );
              showToast('Toca "Abrir pasarela de pago" para continuar.');
            }
            return true;
          }

          const msg =
            'Falta la URL de checkout o llave pública de la pasarela en esta compilación.';
          const diag = buildDiagLine(
            'URL faltante: neither publicKey nor checkoutUrl resolved'
          );
          console.error('[RutaCobro][Pago]', diag);
          setLastError(msg);
          setLastDiagnostic(diag);
          setOverrideDetail(msg);
          showToast(msg);
          return false;
        }

        stopAutoVerification();
        savePendingWompiCheckout(pendingState);
        setCheckoutStarted(true);
        const wompiRes = await openSubscriptionWompiCheckout({
          publicKey,
          currency: fallbackCurrency,
          amountInCents: fallbackAmountInCents,
          reference: fallbackReference,
          signature: fallbackSignature,
          telefono: resolvedPhone,
          checkoutUrl: fallbackUrl,
          onOpened: () => setPaying(false),
        });

        setPaying(false);

        if (!wompiRes.ok) {
          if (wompiRes.cancelled) {
            setLastDiagnostic(buildDiagLine('Widget cerrado antes de confirmar'));
            setOverrideDetail(
              'Verificando si tu pago quedó registrado... También puedes tocar "Verificar estado de suscripción".'
            );
            showToast('Revisando estado de tu pago...');
            scheduleBoundedAutoVerification(pendingState, onCloseModal);
          } else if (fallbackUrl) {
            const openAttempt = openWompiFallbackUrlDetailed(fallbackUrl);
            if (openAttempt.opened) {
              setLastDiagnostic(
                buildDiagLine(
                  `Widget no disponible (${wompiRes.error}); abierto por respaldo`,
                  `Método: ${openAttempt.method}`
                )
              );
              setOverrideDetail(
                'Pasarela de pago abierta dentro de la app. Al finalizar verificaremos tu acceso automáticamente.'
              );
              showToast('Abriendo pasarela de pago...');
              scheduleBoundedAutoVerification(pendingState, onCloseModal);
              return true;
            }
            const diag = buildDiagLine(
              `Widget y apertura automática fallaron (${wompiRes.error})`,
              openAttempt.diagnostic
            );
            console.error('[RutaCobro][Pago]', diag);
            setLastDiagnostic(diag);
            setOverrideDetail(
              'Toca "Abrir pasarela de pago" abajo para completar tu pago.'
            );
            showToast('Toca "Abrir pasarela de pago" para continuar.');
          } else {
            clearPendingWompiCheckout();
            const diag = buildDiagLine(`Widget falló sin fallbackUrl: ${wompiRes.error}`);
            console.error('[RutaCobro][Pago]', diag);
            setLastError(wompiRes.error);
            setLastDiagnostic(diag);
            showToast(wompiRes.error);
          }
          return false;
        }

        if (wompiRes.openedExternal || !wompiRes.transaction) {
          setLastDiagnostic(buildDiagLine('Checkout externo/WebView iniciado'));
          setOverrideDetail(
            'Pasarela de pago abierta dentro de la app. Al terminar o regresar verificaremos tu acceso automáticamente.'
          );
          showToast(
            'Pasarela abierta. Confirmaremos tu suscripción al finalizar.'
          );
          scheduleBoundedAutoVerification(pendingState, onCloseModal);
          return true;
        }

        const transaccion = wompiRes.transaction;
        if (transaccion.status === 'APPROVED') {
          onCloseModal?.();
          setOverrideDetail(
            'Pago aprobado. Confirmando tus 30 días de acceso...'
          );
          showToast('Pago aprobado. Confirmando tus 30 días...');
          scheduleBoundedAutoVerification(pendingState, onCloseModal);
        } else if (transaccion.status === 'PENDING') {
          setOverrideDetail(
            'Pago pendiente de confirmación. Verificaremos tu acceso automáticamente o pulsa "Verificar estado de suscripción".'
          );
          showToast(
            'Pago pendiente. Verificaremos tu acceso en unos segundos.'
          );
          scheduleBoundedAutoVerification(pendingState, onCloseModal);
        } else {
          clearPendingWompiCheckout();
          const msg = `El pago terminó con estado ${transaccion.status || 'rechazado'}. No se activó la renovación.`;
          const diag = buildDiagLine(
            `Transacción ${transaccion.status || 'ERROR'}`,
            transaccion.statusMessage
          );
          console.warn('[RutaCobro][Pago]', diag);
          setLastError(msg);
          setLastDiagnostic(diag);
          showToast(msg);
        }
        return true;
      } catch (err) {
        const rawErr =
          err instanceof Error && err.message ? err.message : 'Error inesperado';
        const msg = `Error de conexión o ejecución al preparar el pago (${rawErr}).`;
        const diag = `Excepción en startPayment | Tel: ${tel} | Soporte: ${deviceId} | Detalle: ${rawErr}`;
        console.error('[RutaCobro][Pago]', diag, err);
        setLastError(msg);
        setLastDiagnostic(diag);
        showToast(msg);
        return false;
      } finally {
        setPaying(false);
      }
    },
    [
      deviceId,
      scheduleBoundedAutoVerification,
      showToast,
      stopAutoVerification,
    ]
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
    lastDiagnostic,
    checkSubscription,
    startPayment,
    onManualExternalOpen: useCallback(() => {
      const existing = getPendingWompiCheckout();
      const tel = existing?.telefono || cleanColombianPhone(savedPhone);
      if (isValidColombianMobile(tel)) {
        const refreshed: PendingWompiCheckoutState = {
          telefono: tel,
          reference: existing?.reference || '',
          startedAt: Date.now(),
          previousDays:
            existing?.previousDays ??
            (statusRef.current.telefono === tel
              ? statusRef.current.diasRestantes
              : 0),
          wasDemo:
            existing?.wasDemo ??
            (statusRef.current.telefono === tel
              ? statusRef.current.esDemo
              : false),
          hadActivePaid:
            existing?.hadActivePaid ??
            (statusRef.current.telefono === tel
              ? statusRef.current.activa && !statusRef.current.esDemo
              : false),
        };
        savePendingWompiCheckout(refreshed);
        setCheckoutStarted(true);
        scheduleBoundedAutoVerification(refreshed);
      }
    }, [savedPhone, scheduleBoundedAutoVerification]),
  };
}

export const SubscriptionBar: React.FC<{
  status: WorkerSubscriptionState;
  checking: boolean;
  overrideDetail: string | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'pending' | 'error';
  lastSyncAt: string | null;
  isOwner?: boolean;
  onSyncNow: () => void;
  onOpenModal: () => void;
}> = ({
  status,
  checking,
  overrideDetail,
  syncStatus,
  lastSyncAt,
  isOwner = true,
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
  isOwner?: boolean;
  ownerPhone?: string;
  status: WorkerSubscriptionState;
  checking: boolean;
  paying: boolean;
  checkoutStarted: boolean;
  lastCheckoutUrl?: string;
  overrideDetail?: string | null;
  lastError: string | null;
  lastDiagnostic?: string | null;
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
  onManualExternalOpen?: () => void;
}> = ({
  open,
  deviceId,
  savedPhone,
  savedName,
  isOwner = true,
  ownerPhone,
  status,
  checking,
  paying,
  checkoutStarted,
  lastCheckoutUrl,
  overrideDetail,
  lastError,
  lastDiagnostic,
  onClose,
  onCheck,
  onPay,
  onOpenCloudBackup,
  onOpenLegal,
  onManualExternalOpen,
}) => {
  const [phoneInput, setPhoneInput] = useState(savedPhone || '');
  const [nameInput, setNameInput] = useState(savedName || '');
  const [showDiagnostic, setShowDiagnostic] = useState(false);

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
          <div className="flex items-center justify-between gap-2">
            <span>
              Código de soporte: <span className="font-mono">{deviceId}</span>
            </span>
            {lastDiagnostic && (
              <button
                type="button"
                onClick={() => setShowDiagnostic((prev) => !prev)}
                className="font-bold text-amber-300 underline underline-offset-2 hover:text-amber-200"
              >
                {showDiagnostic ? 'Ocultar diagnóstico' : 'Modo diagnóstico'}
              </button>
            )}
          </div>
          {showDiagnostic && lastDiagnostic && (
            <div className="mt-1.5 rounded-lg border border-amber-400/30 bg-slate-900/90 p-2 font-mono text-[10px] leading-relaxed text-amber-100 break-words">
              {lastDiagnostic}
            </div>
          )}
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

          {lastCheckoutUrl && (
            <a
              id="rc-btn-abrir-pasarela"
              href={lastCheckoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                onManualExternalOpen?.();
                if (
                  typeof window !== 'undefined' &&
                  (window.AndroidExternalBridge?.openInAppCheckout?.(
                    lastCheckoutUrl
                  ) ||
                    window.AndroidExternalBridge?.openExternalUrl?.(
                      lastCheckoutUrl
                    ))
                ) {
                  e.preventDefault();
                }
              }}
              className="flex h-10 w-full items-center justify-center rounded-xl border border-emerald-400/60 bg-emerald-500/20 text-xs font-extrabold text-emerald-100 hover:bg-emerald-500/30"
            >
              Abrir pasarela de pago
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

          {!isOwner && (
            <div className="rounded-xl border border-sky-400/40 bg-sky-500/15 p-2.5 text-[11px] font-semibold text-sky-200">
              Suscripción de la cartera administrada por el Titular (
              {ownerPhone || status.telefono || 'Principal'}).
            </div>
          )}

          {isOwner && (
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
          )}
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

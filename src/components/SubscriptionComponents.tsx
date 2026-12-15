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
  fetchWompiPublicTransactionStatus,
  getPendingWompiCheckout,
  getWompiPublicKeyResolution,
  isSubscriptionActivatedAfterCheckout,
  openSubscriptionWompiCheckout,
  openWompiFallbackUrlDetailed,
  resolveWompiPaymentLink,
  savePendingWompiCheckout,
  updatePendingWompiCheckoutDetails,
} from '../utils/wompi';
import {
  STUDIO_AUTHORSHIP_SIGNATURE,
  WorkerSubscriptionState,
  cleanColombianPhone,
  createSubscriptionOrder,
  fetchSubscriptionStatus,
  formatDisplayDate,
  formatDisplayDateTime,
  getLastPaymentReference,
  getOrCreateDeviceId,
  getStoredCollectorName,
  getStoredPhone,
  isRejectedPaymentStatus,
  isValidColombianMobile,
  markLastPaymentReferenceConfirmed,
  normalizeWompiPaymentStatus,
  sanitizePlainText,
  saveLastPaymentReference,
  setStoredCollectorName,
  setStoredPhone,
  setStoredSubscriptionCache,
  verifyPaymentWithWorker,
} from '../services/workerApi';

function formatRejectedPaymentMessage(
  statusCode?: string,
  detail?: string
): string {
  const code = normalizeWompiPaymentStatus(statusCode) || 'NO_APROBADO';
  const base =
    code === 'DECLINED'
      ? 'El pago fue rechazado (DECLINED). No se activó la suscripción ni se sumaron días.'
      : code === 'VOIDED'
      ? 'El pago fue anulado (VOIDED). No se activó la suscripción ni se sumaron días.'
      : code === 'CANCELLED' || code === 'CANCELED'
      ? 'El pago fue cancelado y no se aprobó. No se activó la suscripción ni se sumaron días.'
      : code === 'ERROR'
      ? 'Ocurrió un error al procesar el pago (ERROR). No se activó la suscripción ni se sumaron días.'
      : `El pago no fue aprobado (${code}). Tu suscripción sigue sin activar y no se sumaron días.`;
  return detail ? `${base} (${detail})` : base;
}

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

  // Regla estricta: nunca activar desde caché local antes de confirmar con el servidor /estado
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
  const [verifyingPayment, setVerifyingPayment] = useState<boolean>(false);
  const [checkoutStarted, setCheckoutStarted] = useState<boolean>(() =>
    Boolean(
      getPendingWompiCheckout() || getLastPaymentReference(getStoredPhone())
    )
  );
  const [ultimaReferenciaPago, setUltimaReferenciaPago] = useState<string>(
    () =>
      getPendingWompiCheckout()?.reference ||
      getLastPaymentReference(getStoredPhone())?.referenciaPendiente ||
      ''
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
  const ultimaReferenciaRef = useRef<string>(ultimaReferenciaPago);
  ultimaReferenciaRef.current = ultimaReferenciaPago;

  const rememberPaymentReference = useCallback(
    (tel: string, ref: string, txId?: string) => {
      const cleanTel = cleanColombianPhone(tel);
      const cleanRef = sanitizePlainText(ref, 120);
      if (!isValidColombianMobile(cleanTel) || !cleanRef) return;
      saveLastPaymentReference({
        telefono: cleanTel,
        referencia: cleanRef,
        transactionId: txId,
      });
      ultimaReferenciaRef.current = cleanRef;
      setUltimaReferenciaPago(cleanRef);
    },
    []
  );

  const confirmAndClearPaymentReference = useCallback((ref?: string) => {
    markLastPaymentReferenceConfirmed(ref);
    clearPendingWompiCheckout();
    ultimaReferenciaRef.current = '';
    setUltimaReferenciaPago('');
  }, []);

  const resolveActiveReference = useCallback(
    (tel: string, pending?: PendingWompiCheckoutState | null): string => {
      const cleanTel = cleanColombianPhone(tel);
      if (!isValidColombianMobile(cleanTel)) return '';
      if (pending && pending.telefono === cleanTel && pending.reference) {
        return pending.reference;
      }
      const stored = getLastPaymentReference(cleanTel);
      if (stored?.referenciaPendiente) {
        return stored.referenciaPendiente;
      }
      if (
        statusRef.current.telefono === cleanTel &&
        statusRef.current.referenciaPendiente
      ) {
        return statusRef.current.referenciaPendiente;
      }
      if (
        (savedPhone === cleanTel || statusRef.current.telefono === cleanTel) &&
        ultimaReferenciaRef.current
      ) {
        return ultimaReferenciaRef.current;
      }
      return '';
    },
    [savedPhone]
  );

  const stopAutoVerification = useCallback(() => {
    autoPollRunIdRef.current += 1;
    autoPollingActiveRef.current = false;
    setVerifyingPayment(false);
    if (autoPollTimerRef.current !== null) {
      window.clearTimeout(autoPollTimerRef.current);
      autoPollTimerRef.current = null;
    }
  }, []);

  const applyStatus = useCallback((next: WorkerSubscriptionState) => {
    setStatus(next);
    setStoredSubscriptionCache(next);
    if (typeof document !== 'undefined') {
      document.body.dataset.suscripcionActiva = next.activa ? 'true' : 'false';
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.body.dataset.suscripcionActiva = status.activa
        ? 'true'
        : 'false';
    }
  }, [status.activa]);

  const scheduleBoundedAutoVerification = useCallback(
    (
      explicitPending?: PendingWompiCheckoutState | null,
      onConfirmed?: () => void,
      options?: {
        immediate?: boolean;
        forceRestart?: boolean;
        initialDelayMs?: number;
        intervalMs?: number;
        maxAttempts?: number;
      }
    ) => {
      const pending = explicitPending ?? getPendingWompiCheckout();
      if (!pending || !isValidColombianMobile(pending.telefono)) return;

      const forceRestart = Boolean(options?.forceRestart);
      const immediate = options?.immediate ?? true;
      const intervalMs = options?.intervalMs ?? 3000;
      const maxAttempts = options?.maxAttempts ?? 15;
      const firstDelayMs = immediate ? 0 : options?.initialDelayMs ?? intervalMs;

      const now = Date.now();
      if (!forceRestart && autoPollingActiveRef.current) return;
      if (!forceRestart && now - lastAutoTriggerAtRef.current < 1000) return;

      if (autoPollTimerRef.current !== null) {
        window.clearTimeout(autoPollTimerRef.current);
        autoPollTimerRef.current = null;
      }

      lastAutoTriggerAtRef.current = now;
      autoPollingActiveRef.current = true;
      setVerifyingPayment(true);
      const runId = ++autoPollRunIdRef.current;

      const runAttempt = async (attemptIdx: number) => {
        if (!isMountedRef.current || autoPollRunIdRef.current !== runId) {
          return;
        }
        if (
          typeof document !== 'undefined' &&
          document.visibilityState === 'hidden'
        ) {
          autoPollingActiveRef.current = false;
          setVerifyingPayment(false);
          return;
        }
        const activePending = getPendingWompiCheckout() || pending;
        if (!activePending || activePending.telefono !== pending.telefono) {
          autoPollingActiveRef.current = false;
          setVerifyingPayment(false);
          return;
        }

        const collectorName = savedName || session.loggedInUser || 'Cobrador';
        const activeReference = resolveActiveReference(
          activePending.telefono,
          activePending
        );
        const refLabel = activeReference || activePending.telefono;
        setOverrideDetail(
          `Verificando confirmación del pago (Ref: ${refLabel})... intento ${
            attemptIdx + 1
          } de ${maxAttempts}.`
        );

        // 1) Consultar primero /verificar-pago si existe una referencia activa/reciente
        if (activeReference) {
          const verifyRes = await verifyPaymentWithWorker({
            telefono: activePending.telefono,
            referencia: activeReference,
            nombre: collectorName,
            dispositivo: deviceId,
            hadActivePaid: activePending.hadActivePaid,
            previousDays: activePending.previousDays,
            retries: 0,
          });

          if (!isMountedRef.current || autoPollRunIdRef.current !== runId) {
            return;
          }

          if (verifyRes.confirmed && verifyRes.state) {
            autoPollingActiveRef.current = false;
            setVerifyingPayment(false);
            confirmAndClearPaymentReference(activeReference);
            setCheckoutStarted(false);
            setLastError(null);
            applyStatus(verifyRes.state);
            const okMsg = `¡Pago aprobado y confirmado! Tu acceso quedó activo con ${verifyRes.state.diasRestantes} día(s).`;
            setOverrideDetail(okMsg);
            notifySubscriptionActivated(
              verifyRes.state.diasRestantes,
              verifyRes.state.telefono
            );
            onConfirmed?.();
            return;
          }

          if (verifyRes.rejected) {
            autoPollingActiveRef.current = false;
            setVerifyingPayment(false);
            confirmAndClearPaymentReference(activeReference);
            setCheckoutStarted(false);
            setOverrideDetail(null);
            const rejectMsg = formatRejectedPaymentMessage(
              verifyRes.paymentStatus,
              verifyRes.message
            );
            setLastError(rejectMsg);
            showToast(rejectMsg);
            return;
          }
        }

        // 2) Si /verificar-pago aún no confirma aprobación, continuar consultando /estado
        const res = await fetchSubscriptionStatus({
          telefono: activePending.telefono,
          nombre: collectorName,
          dispositivo: deviceId,
          referencia: activeReference || activePending.reference,
          transactionId: activePending.transactionId,
        });

        if (!isMountedRef.current || autoPollRunIdRef.current !== runId) {
          return;
        }

        if (res.ok) {
          applyStatus(res.state);

          const sameRef = Boolean(
            res.state.referencia &&
              activeReference &&
              res.state.referencia === activeReference
          );
          if (
            isRejectedPaymentStatus(res.state.ultimoPagoEstado) &&
            (sameRef || !res.state.activa)
          ) {
            autoPollingActiveRef.current = false;
            setVerifyingPayment(false);
            confirmAndClearPaymentReference(activeReference);
            setCheckoutStarted(false);
            setOverrideDetail(null);
            const rejectMsg = formatRejectedPaymentMessage(
              res.state.ultimoPagoEstado,
              res.state.ultimoPagoMensaje
            );
            setLastError(rejectMsg);
            showToast(rejectMsg);
            return;
          }

          const activatedPaid = isSubscriptionActivatedAfterCheckout(
            activePending,
            res.state
          );

          if (activatedPaid) {
            autoPollingActiveRef.current = false;
            setVerifyingPayment(false);
            confirmAndClearPaymentReference(activeReference);
            setCheckoutStarted(false);
            setLastError(null);
            const okMsg = `¡Pago aprobado y confirmado! Tu acceso quedó activo con ${res.state.diasRestantes} día(s).`;
            setOverrideDetail(okMsg);
            notifySubscriptionActivated(
              res.state.diasRestantes,
              res.state.telefono
            );
            onConfirmed?.();
            return;
          }
        }

        if (activePending.transactionId) {
          const wompiTx = await fetchWompiPublicTransactionStatus(
            activePending.transactionId
          );
          if (!isMountedRef.current || autoPollRunIdRef.current !== runId) {
            return;
          }
          if (wompiTx && isRejectedPaymentStatus(wompiTx.status)) {
            autoPollingActiveRef.current = false;
            setVerifyingPayment(false);
            confirmAndClearPaymentReference(activeReference);
            setCheckoutStarted(false);
            setOverrideDetail(null);
            const rejectMsg = formatRejectedPaymentMessage(
              wompiTx.status,
              wompiTx.statusMessage
            );
            setLastError(rejectMsg);
            showToast(rejectMsg);
            return;
          }
          if (wompiTx?.status === 'APPROVED') {
            setOverrideDetail(
              `Pago aprobado en Wompi (Ref: ${refLabel}). Confirmando activación en el servidor... intento ${
                attemptIdx + 1
              } de ${maxAttempts}.`
            );
          }
        }

        const nextIdx = attemptIdx + 1;
        if (nextIdx >= maxAttempts) {
          autoPollingActiveRef.current = false;
          setVerifyingPayment(false);
          const totalSecs = Math.max(
            30,
            Math.round(((maxAttempts - 1) * intervalMs + firstDelayMs) / 1000)
          );
          setOverrideDetail(
            `No se confirmó un pago aprobado tras ${totalSecs}s (Ref: ${refLabel}). Si ya pagaste, toca "Verificar estado de suscripción" para reintentar con esta referencia.`
          );
          return;
        }

        autoPollTimerRef.current = window.setTimeout(() => {
          void runAttempt(nextIdx);
        }, intervalMs);
      };

      if (firstDelayMs <= 0) {
        void runAttempt(0);
      } else {
        autoPollTimerRef.current = window.setTimeout(() => {
          void runAttempt(0);
        }, firstDelayMs);
      }
    },
    [
      applyStatus,
      confirmAndClearPaymentReference,
      deviceId,
      notifySubscriptionActivated,
      resolveActiveReference,
      savedName,
      session.loggedInUser,
      showToast,
    ]
  );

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

      if (!silent) {
        stopAutoVerification();
      }
      setChecking(true);
      setOverrideDetail(null);
      setLastError(null);
      setLastDiagnostic(null);
      setStoredPhone(tel);
      if (nombre) setStoredCollectorName(nombre);
      setSavedPhoneState(tel);
      setSavedNameState(nombre);

      const pendingCheckout = getPendingWompiCheckout();
      const matchesPending =
        Boolean(pendingCheckout) && pendingCheckout!.telefono === tel;
      const activeReference = resolveActiveReference(
        tel,
        matchesPending ? pendingCheckout : null
      );

      let verifyRejectedMsg: string | null = null;
      let verifyHadTransientError = false;

      // 1) Si existe referencia reciente/pendiente, consultar primero /verificar-pago
      if (activeReference) {
        const hadActivePaid = matchesPending
          ? pendingCheckout?.hadActivePaid
          : statusRef.current.telefono === tel &&
            statusRef.current.activa &&
            !statusRef.current.esDemo;
        const previousDays = matchesPending
          ? pendingCheckout?.previousDays
          : statusRef.current.telefono === tel
          ? statusRef.current.diasRestantes
          : 0;

        const verifyRes = await verifyPaymentWithWorker({
          telefono: tel,
          referencia: activeReference,
          nombre,
          dispositivo: deviceId,
          hadActivePaid,
          previousDays,
          retries: silent ? 0 : 1,
        });

        if (verifyRes.confirmed && verifyRes.state) {
          stopAutoVerification();
          confirmAndClearPaymentReference(activeReference);
          setCheckoutStarted(false);
          setLastError(null);
          applyStatus(verifyRes.state);
          setChecking(false);
          setOverrideDetail(
            `¡Pago aprobado y confirmado! Tu acceso quedó activo con ${verifyRes.state.diasRestantes} día(s).`
          );
          notifySubscriptionActivated(
            verifyRes.state.diasRestantes,
            verifyRes.state.telefono
          );
          return verifyRes.state;
        }

        if (verifyRes.rejected) {
          stopAutoVerification();
          confirmAndClearPaymentReference(activeReference);
          setCheckoutStarted(false);
          verifyRejectedMsg = formatRejectedPaymentMessage(
            verifyRes.paymentStatus,
            verifyRes.message
          );
          setLastError(verifyRejectedMsg);
          if (!silent) {
            showToast(verifyRejectedMsg);
          }
        } else if (!verifyRes.ok) {
          verifyHadTransientError = true;
        }
      }

      // 2) Consultar /estado?telefono=... normalmente
      const res = await fetchSubscriptionStatus({
        telefono: tel,
        nombre,
        dispositivo: deviceId,
        referencia: activeReference || undefined,
        transactionId: matchesPending ? pendingCheckout?.transactionId : undefined,
      });

      if (!res.ok) {
        setChecking(false);
        applyStatus(res.state);
        setLastError(
          verifyRejectedMsg || res.error || 'No se pudo consultar la suscripción.'
        );
        if (res.diagnostic) {
          setLastDiagnostic(
            `Consulta de estado | Tel: ${tel} | Soporte: ${deviceId} | ${res.diagnostic}`
          );
        }
        if (!silent && matchesPending && pendingCheckout && !verifyRejectedMsg) {
          scheduleBoundedAutoVerification(pendingCheckout, undefined, {
            immediate: false,
            forceRestart: true,
            initialDelayMs: 3000,
            intervalMs: 3000,
            maxAttempts: 14,
          });
        } else if (!silent && !verifyRejectedMsg) {
          showToast(res.error || 'Error consultando el estado de suscripción.');
        }
        return res.state;
      }

      const confirmedFromPending =
        matchesPending &&
        isSubscriptionActivatedAfterCheckout(pendingCheckout!, res.state);

      applyStatus(res.state);

      const sameRef = Boolean(
        activeReference &&
          res.state.referencia &&
          res.state.referencia === activeReference
      );
      if (
        isRejectedPaymentStatus(res.state.ultimoPagoEstado) &&
        (sameRef || !res.state.activa)
      ) {
        setChecking(false);
        stopAutoVerification();
        confirmAndClearPaymentReference(activeReference);
        setCheckoutStarted(false);
        setOverrideDetail(null);
        const rejectMsg = formatRejectedPaymentMessage(
          res.state.ultimoPagoEstado,
          res.state.ultimoPagoMensaje
        );
        setLastError(rejectMsg);
        if (!silent) {
          showToast(rejectMsg);
        }
        return res.state;
      }

      if (res.state.activa) {
        if (confirmedFromPending) {
          setChecking(false);
          stopAutoVerification();
          confirmAndClearPaymentReference(activeReference);
          setCheckoutStarted(false);
          setLastError(null);
          setOverrideDetail(
            `¡Pago aprobado y confirmado! Tu acceso quedó activo con ${res.state.diasRestantes} día(s).`
          );
          notifySubscriptionActivated(res.state.diasRestantes, res.state.telefono);
          return res.state;
        }
        if (!res.state.esDemo) {
          setChecking(false);
          stopAutoVerification();
          if (activeReference) {
            confirmAndClearPaymentReference(activeReference);
          }
          setCheckoutStarted(false);
          setLastError(null);
          setOverrideDetail(
            `Suscripción activa (${res.state.diasRestantes} día(s) disponibles).`
          );
          if (!silent) {
            showToast(
              `Suscripción activa: ${res.state.diasRestantes} día(s) disponibles.`
            );
          }
          return res.state;
        }
      }

      // 3) Si el usuario consultó manualmente y aún hay referencia sin confirmar,
      // reintentar /verificar-pago antes de darlo por no confirmado o iniciar sondeo.
      if (!silent && activeReference && !verifyRejectedMsg) {
        if (verifyHadTransientError || !matchesPending) {
          const retryVerify = await verifyPaymentWithWorker({
            telefono: tel,
            referencia: activeReference,
            nombre,
            dispositivo: deviceId,
            hadActivePaid:
              statusRef.current.telefono === tel &&
              statusRef.current.activa &&
              !statusRef.current.esDemo,
            previousDays:
              statusRef.current.telefono === tel
                ? statusRef.current.diasRestantes
                : 0,
            retries: 1,
          });
          if (retryVerify.confirmed && retryVerify.state) {
            setChecking(false);
            stopAutoVerification();
            confirmAndClearPaymentReference(activeReference);
            setCheckoutStarted(false);
            setLastError(null);
            applyStatus(retryVerify.state);
            setOverrideDetail(
              `¡Pago aprobado y confirmado! Tu acceso quedó activo con ${retryVerify.state.diasRestantes} día(s).`
            );
            notifySubscriptionActivated(
              retryVerify.state.diasRestantes,
              retryVerify.state.telefono
            );
            return retryVerify.state;
          }
          if (retryVerify.rejected) {
            setChecking(false);
            stopAutoVerification();
            confirmAndClearPaymentReference(activeReference);
            setCheckoutStarted(false);
            setOverrideDetail(null);
            const rejectMsg = formatRejectedPaymentMessage(
              retryVerify.paymentStatus,
              retryVerify.message
            );
            setLastError(rejectMsg);
            showToast(rejectMsg);
            return res.state;
          }
        }
      }

      setChecking(false);

      if (verifyRejectedMsg) {
        setLastError(verifyRejectedMsg);
        return res.state;
      }

      if (res.state.activa && res.state.esDemo) {
        if (checkoutStarted || matchesPending || Boolean(activeReference)) {
          if (!silent && matchesPending && pendingCheckout) {
            scheduleBoundedAutoVerification(pendingCheckout, undefined, {
              immediate: false,
              forceRestart: true,
              initialDelayMs: 3000,
              intervalMs: 3000,
              maxAttempts: 14,
            });
            showToast(
              `Demo activa (${res.state.diasRestantes} día(s)). Verificando si el pago fue aprobado...`
            );
          } else {
            setOverrideDetail(
              `Demo activa (${res.state.diasRestantes} día(s)). Si tu pago fue aprobado en Wompi, toca "Verificar estado de suscripción".`
            );
          }
        } else if (!silent) {
          setOverrideDetail(null);
          showToast(
            `Demo de 3 días activa (${res.state.diasRestantes} día(s) restantes). Puedes comprar 30 días cuando quieras.`
          );
        }
      } else if (matchesPending && pendingCheckout && !silent) {
        scheduleBoundedAutoVerification(pendingCheckout, undefined, {
          immediate: false,
          forceRestart: true,
          initialDelayMs: 3000,
          intervalMs: 3000,
          maxAttempts: 14,
        });
        showToast('Pago aún sin aprobar en el servidor. Reintentando cada 3 segundos...');
      } else if (activeReference && !silent) {
        setOverrideDetail(
          `El pago con referencia ${activeReference} aún no aparece aprobado en Wompi.`
        );
        showToast('Pago aún sin confirmar en Wompi. Si ya pagaste, intenta nuevamente.');
      } else {
        setOverrideDetail(null);
        if (!silent) {
          showToast(
            'Suscripción vencida o inactiva. Activa 30 días por $5.000 COP.'
          );
        }
      }
      return res.state;
    },
    [
      applyStatus,
      checkoutStarted,
      confirmAndClearPaymentReference,
      deviceId,
      notifySubscriptionActivated,
      resolveActiveReference,
      savedName,
      scheduleBoundedAutoVerification,
      session.loggedInUser,
      showToast,
      stopAutoVerification,
    ]
  );

  useEffect(() => {
    isMountedRef.current = true;
    let initialPending = getPendingWompiCheckout();

    if (typeof window !== 'undefined') {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const urlTxId = searchParams.get('id')?.trim() || '';
        const urlRef = searchParams.get('reference')?.trim() || '';
        if ((urlTxId || urlRef) && initialPending) {
          initialPending =
            updatePendingWompiCheckoutDetails({
              transactionId: urlTxId,
              reference: urlRef,
            }) || initialPending;
          if (initialPending.reference) {
            rememberPaymentReference(
              initialPending.telefono,
              initialPending.reference,
              initialPending.transactionId
            );
          }
        }
      } catch {
        // Ignore URL parsing errors
      }
    }

    if (initialPending && isValidColombianMobile(initialPending.telefono)) {
      scheduleBoundedAutoVerification(initialPending, undefined, {
        immediate: true,
        forceRestart: true,
        intervalMs: 3000,
        maxAttempts: 15,
      });
    } else if (savedPhone.length === 10) {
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

    return () => {
      isMountedRef.current = false;
      stopAutoVerification();
    };
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handleReturnToApp = (ev?: Event) => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      let pending = getPendingWompiCheckout();
      if (!pending) return;

      const isCheckoutClosed = ev?.type === 'rc-checkout-closed';
      if (isCheckoutClosed && 'detail' in (ev as CustomEvent)) {
        const detail = (
          ev as CustomEvent<{ transactionId?: string; reference?: string }>
        ).detail;
        if (detail?.transactionId || detail?.reference) {
          pending =
            updatePendingWompiCheckoutDetails({
              transactionId: detail.transactionId,
              reference: detail.reference,
            }) || pending;
          if (pending.reference) {
            rememberPaymentReference(
              pending.telefono,
              pending.reference,
              pending.transactionId
            );
          }
        }
      }

      if (
        !isCheckoutClosed &&
        autoPollingActiveRef.current &&
        Date.now() - lastAutoTriggerAtRef.current < 2500
      ) {
        return;
      }

      scheduleBoundedAutoVerification(pending, undefined, {
        immediate: true,
        forceRestart: true,
        intervalMs: 3000,
        maxAttempts: 15,
      });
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
  }, [rememberPaymentReference, scheduleBoundedAutoVerification]);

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
        rememberPaymentReference(resolvedPhone, fallbackReference);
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
          previousExpiration:
            statusRef.current.telefono === resolvedPhone
              ? statusRef.current.fechaVencimiento
              : null,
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
                `Pasarela abierta (Ref: ${fallbackReference}). Al completar el pago o volver verificaremos tus 30 días automáticamente.`
              );
              showToast('Abriendo pasarela de pago...');
              scheduleBoundedAutoVerification(pendingState, onCloseModal, {
                immediate: false,
                forceRestart: true,
                initialDelayMs: 5000,
                intervalMs: 4000,
                maxAttempts: 15,
              });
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
                `Pasarela abierta (Ref: ${fallbackReference}). Al completar o regresar verificaremos en el servidor si el pago fue aprobado.`
              );
              showToast('Abriendo pasarela de pago...');
              scheduleBoundedAutoVerification(pendingState, onCloseModal, {
                immediate: false,
                forceRestart: true,
                initialDelayMs: 5000,
                intervalMs: 4000,
                maxAttempts: 15,
              });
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
            showToast('Revisando estado de tu pago...');
            scheduleBoundedAutoVerification(pendingState, onCloseModal, {
              immediate: true,
              forceRestart: true,
              intervalMs: 3000,
              maxAttempts: 15,
            });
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
                `Pasarela abierta (Ref: ${fallbackReference}). Al finalizar verificaremos tu acceso automáticamente.`
              );
              showToast('Abriendo pasarela de pago...');
              scheduleBoundedAutoVerification(pendingState, onCloseModal, {
                immediate: false,
                forceRestart: true,
                initialDelayMs: 5000,
                intervalMs: 4000,
                maxAttempts: 15,
              });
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
            `Pasarela abierta (Ref: ${fallbackReference}). Al regresar consultaremos en el servidor si el pago fue aprobado.`
          );
          showToast(
            'Pasarela abierta. Verificaremos el estado aprobado al finalizar.'
          );
          scheduleBoundedAutoVerification(pendingState, onCloseModal, {
            immediate: false,
            forceRestart: true,
            initialDelayMs: 5000,
            intervalMs: 4000,
            maxAttempts: 15,
          });
          return true;
        }

        const transaccion = wompiRes.transaction;
        const withTxPending =
          updatePendingWompiCheckoutDetails({
            transactionId: transaccion.id,
            reference: transaccion.reference || fallbackReference,
          }) || pendingState;

        if (transaccion.status === 'APPROVED') {
          setOverrideDetail(
            `Pago aprobado en Wompi (Ref: ${withTxPending.reference}). Confirmando activación con el servidor...`
          );
          showToast('Pago aprobado. Confirmando activación en el servidor...');
          scheduleBoundedAutoVerification(withTxPending, onCloseModal, {
            immediate: true,
            forceRestart: true,
            intervalMs: 3000,
            maxAttempts: 15,
          });
        } else if (transaccion.status === 'PENDING') {
          setOverrideDetail(
            `Pago pendiente de confirmación (Ref: ${withTxPending.reference}). Verificando cada 3 segundos...`
          );
          showToast(
            'Pago pendiente. Verificaremos si se aprueba en unos segundos.'
          );
          scheduleBoundedAutoVerification(withTxPending, onCloseModal, {
            immediate: true,
            forceRestart: true,
            intervalMs: 3000,
            maxAttempts: 15,
          });
        } else {
          stopAutoVerification();
          clearPendingWompiCheckout();
          setCheckoutStarted(false);
          setOverrideDetail(null);
          const msg = formatRejectedPaymentMessage(
            transaccion.status,
            transaccion.statusMessage
          );
          const diag = buildDiagLine(
            `Transacción ${transaccion.status || 'NO_APROBADO'}`,
            transaccion.statusMessage
          );
          console.warn('[RutaCobro][Pago]', diag);
          setLastError(msg);
          setLastDiagnostic(diag);
          showToast(msg);
          void checkSubscription(resolvedPhone, cleanName, true);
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
      rememberPaymentReference,
      scheduleBoundedAutoVerification,
      showToast,
      stopAutoVerification,
    ]
  );

  const onModalOpened = useCallback(
    (rawPhone?: string) => {
      const tel = cleanColombianPhone(
        rawPhone || savedPhone || statusRef.current.telefono || getStoredPhone()
      );
      if (!isValidColombianMobile(tel)) return;
      const pending = getPendingWompiCheckout();
      const activeRef = resolveActiveReference(tel, pending);
      if (!activeRef) return;
      void checkSubscription(
        tel,
        savedName || statusRef.current.nombre || session.loggedInUser || 'Cobrador',
        true
      );
    },
    [
      checkSubscription,
      resolveActiveReference,
      savedName,
      savedPhone,
      session.loggedInUser,
    ]
  );

  return {
    deviceId,
    savedPhone,
    savedName,
    status,
    checking,
    paying,
    verifyingPayment,
    checkoutStarted,
    ultimaReferenciaPago,
    lastCheckoutUrl,
    overrideDetail,
    lastError,
    lastDiagnostic,
    checkSubscription,
    startPayment,
    onModalOpened,
    onManualExternalOpen: useCallback(() => {
      const existing = getPendingWompiCheckout();
      const tel = existing?.telefono || cleanColombianPhone(savedPhone);
      if (isValidColombianMobile(tel)) {
        const resolvedRef =
          existing?.reference || resolveActiveReference(tel, existing);
        if (resolvedRef) {
          rememberPaymentReference(tel, resolvedRef, existing?.transactionId);
        }
        const refreshed: PendingWompiCheckoutState = {
          telefono: tel,
          reference: resolvedRef,
          transactionId: existing?.transactionId,
          startedAt: Date.now(),
          previousDays:
            existing?.previousDays ??
            (statusRef.current.telefono === tel
              ? statusRef.current.diasRestantes
              : 0),
          previousExpiration:
            existing?.previousExpiration ??
            (statusRef.current.telefono === tel
              ? statusRef.current.fechaVencimiento
              : null),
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
        scheduleBoundedAutoVerification(refreshed, undefined, {
          immediate: false,
          forceRestart: true,
          initialDelayMs: 5000,
          intervalMs: 4000,
          maxAttempts: 15,
        });
      }
    }, [
      rememberPaymentReference,
      resolveActiveReference,
      savedPhone,
      scheduleBoundedAutoVerification,
    ]),
  };
}

export const SubscriptionBar: React.FC<{
  status: WorkerSubscriptionState;
  checking: boolean;
  verifyingPayment?: boolean;
  overrideDetail: string | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'pending' | 'error';
  lastSyncAt: string | null;
  isOwner?: boolean;
  onSyncNow: () => void;
  onOpenModal: () => void;
}> = ({
  status,
  checking,
  verifyingPayment = false,
  overrideDetail,
  syncStatus,
  lastSyncAt,
  isOwner = true,
  onSyncNow,
  onOpenModal,
}) => {
  const titulo = verifyingPayment
    ? 'Suscripción: Confirmando pago...'
    : checking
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
  verifyingPayment?: boolean;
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
  onModalOpened?: (phone?: string) => void;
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
  verifyingPayment = false,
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
  onModalOpened,
}) => {
  const [phoneInput, setPhoneInput] = useState(savedPhone || '');
  const [nameInput, setNameInput] = useState(savedName || '');
  const [showDiagnostic, setShowDiagnostic] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      const targetPhone = savedPhone || status.telefono || '';
      setPhoneInput(targetPhone);
      setNameInput(savedName || status.nombre || '');
      if (!wasOpenRef.current) {
        onModalOpened?.(targetPhone);
      }
    }
    wasOpenRef.current = open;
  }, [
    open,
    savedPhone,
    savedName,
    status.telefono,
    status.nombre,
    onModalOpened,
  ]);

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
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-sky-400/40 bg-sky-950/50 px-3 py-2 text-[11px] font-semibold text-sky-200">
            {verifyingPayment && (
              <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-sky-300" />
            )}
            <span>{overrideDetail}</span>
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

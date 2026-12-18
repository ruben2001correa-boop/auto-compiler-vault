/**
 * Ruta Cobro — Acceso Seguro con Celular (10 dígitos) + PIN (4–5 dígitos)
 * © Marea Mutante Studio — Dirigido por Ruben Dario Correa Cuellar
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  MapPin,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
  UserPlus,
  Users,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import {
  CloudBackupResult,
  STUDIO_AUTHORSHIP_SIGNATURE,
  cleanColombianPhone,
  fetchCloudBackup,
  getStoredCollectorName,
  getStoredPhone,
  isAppOnline,
  isValidColombianMobile,
  loginAccountRemote,
  registerAccountRemote,
  sanitizePlainText,
} from '../services/workerApi';
import {
  hasAcceptedLegalVersion,
  isValidPin,
  normalizePinInput,
  readLegalAcceptanceForPhone,
  resolveAccountRole,
  verifyPin,
} from '../utils/authSecurity';
import { LEGAL_VERSION } from '../legal/legalDocuments';
import type { LegalModalTab } from '../components/LegalPrivacyModal';

interface Props {
  onLoggedIn: (phone: string, fullName?: string) => void;
  onOpenLegal?: (tab?: LegalModalTab) => void;
}

type AuthAction = 'LOGIN' | 'REGISTER';
type LoginRole = 'TITULAR' | 'COBRADOR';

export const LoginScreen: React.FC<Props> = ({ onLoggedIn, onOpenLegal }) => {
  const {
    inspectOwnerPhoneStatus,
    loginAsOwner,
    loginAsCollector,
    hydrateRemoteAccountSession,
    restoreCloudBackup,
    reportSyncError,
    showToast,
    session,
    settings,
    activeSeason,
  } = usePortfolio();

  const [authAction, setAuthAction] = useState<AuthAction>('LOGIN');
  const [role, setRole] = useState<LoginRole>('TITULAR');
  const [phone, setPhone] = useState(() => getStoredPhone());
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [legacyConfirmRequired, setLegacyConfirmRequired] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [collectorIdentifier, setCollectorIdentifier] = useState('');
  const [collectorName, setCollectorName] = useState(
    () => getStoredCollectorName() || ''
  );
  const [routeCode, setRouteCode] = useState(
    () => session.routeCode || 'RUTA-01'
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() => isAppOnline());
  const [legalAccepted, setLegalAccepted] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncOnline = () => setIsOnline(isAppOnline());
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  const normalizedPreview = cleanColombianPhone(phone);
  const ownerStatus = useMemo(
    () => inspectOwnerPhoneStatus(phone),
    [inspectOwnerPhoneStatus, phone]
  );

  const existingLegalAcceptance = useMemo(() => {
    if (authAction === 'REGISTER') return null;
    if (isValidColombianMobile(normalizedPreview)) {
      const rec = readLegalAcceptanceForPhone(normalizedPreview, role);
      if (rec && rec.version === LEGAL_VERSION) return rec;
    }
    if (role === 'COBRADOR') {
      const identPhone = cleanColombianPhone(collectorIdentifier);
      if (isValidColombianMobile(identPhone)) {
        const rec = readLegalAcceptanceForPhone(identPhone, 'COBRADOR');
        if (rec && rec.version === LEGAL_VERSION) return rec;
      }
    }
    return null;
  }, [authAction, collectorIdentifier, normalizedPreview, role]);

  const requiresLegalAcceptance =
    authAction === 'REGISTER' ||
    !existingLegalAcceptance ||
    !hasAcceptedLegalVersion(
      existingLegalAcceptance.accountPhone,
      LEGAL_VERSION,
      role
    );

  const pinClean = normalizePinInput(pin);
  const confirmClean = normalizePinInput(confirmPin);

  const switchAuthAction = (next: AuthAction) => {
    setAuthAction(next);
    setError(null);
    setConfirmPin('');
    setLegacyConfirmRequired(false);
    setLegalAccepted(false);
    if (next === 'REGISTER') {
      setRole('TITULAR');
    }
  };

  const hasBackupPayload = (backup: CloudBackupResult): boolean =>
    backup.clientes.length > 0 ||
    backup.movimientos.length > 0 ||
    (backup.users?.length || 0) > 0 ||
    (backup.capitalBases?.length || 0) > 0 ||
    (backup.expenses?.length || 0) > 0 ||
    (backup.clientNotes?.length || 0) > 0 ||
    (backup.clientPhotos?.length || 0) > 0 ||
    (backup.clientReferences?.length || 0) > 0;

  const pullAndRestoreCloudBackup = async (ownerTel: string) => {
    const backup = await fetchCloudBackup(ownerTel);
    if (!backup.ok) {
      const errMsg =
        backup.error ||
        (backup.status === 404
          ? 'No existe respaldo en la nube (404) para este teléfono.'
          : 'No se pudo consultar el respaldo en la nube.');
      reportSyncError(errMsg);
      showToast(errMsg);
      return;
    }
    if (hasBackupPayload(backup)) {
      restoreCloudBackup(backup.clientes, backup.movimientos, {
        fromRemoteLogin: true,
        extra: backup,
      });
    } else {
      reportSyncError('El respaldo en la nube no tiene clientes guardados aún.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const cleanTel = cleanColombianPhone(phone);
    const cleanPin = normalizePinInput(pin);
    const cleanConfirm = normalizePinInput(confirmPin);

    if (!isValidColombianMobile(cleanTel)) {
      setError(
        'Ingresa un celular colombiano válido de 10 dígitos (debe iniciar en 3).'
      );
      return;
    }
    if (!isValidPin(cleanPin)) {
      setError('Ingresa un PIN numérico de 4 o 5 dígitos.');
      return;
    }
    if (requiresLegalAcceptance && !legalAccepted) {
      setError(
        'Debes marcar y aceptar los Términos y Condiciones, la Política de Privacidad y el Aviso de No Intermediación Financiera para continuar.'
      );
      return;
    }

    const legalAcceptancePayload = requiresLegalAcceptance
      ? { version: LEGAL_VERSION, acceptedAt: new Date().toISOString() }
      : {
          version: existingLegalAcceptance?.version || LEGAL_VERSION,
          acceptedAt:
            existingLegalAcceptance?.acceptedAt || new Date().toISOString(),
        };

    setSubmitting(true);
    try {
      if (authAction === 'REGISTER') {
        if (!cleanConfirm) {
          setError('Confirma tu nuevo PIN de 4 o 5 dígitos para crear tu cuenta.');
          return;
        }
        if (cleanPin !== cleanConfirm) {
          setError('El PIN y su confirmación no coinciden.');
          return;
        }
        const localCheck = inspectOwnerPhoneStatus(cleanTel);
        if (localCheck.existsLocally && localCheck.hasPinSetup) {
          setError(
            'Ya existe una cuenta registrada con este celular en este equipo. Usa la pestaña "Iniciar Sesión".'
          );
          return;
        }

        const cleanName = sanitizePlainText(collectorName, 60);
        const remoteReg = await registerAccountRemote({
          telefono: cleanTel,
          pin: cleanPin,
          rol: 'TITULAR',
          nombre: cleanName,
          titularTelefono: cleanTel,
        });

        if (!remoteReg.ok) {
          if (remoteReg.status === 409) {
            setError(
              remoteReg.error ||
                'Esta cuenta ya existe en el servidor. Cambia a "Iniciar Sesión" para ingresar con tu PIN.'
            );
            return;
          }
          if (!remoteReg.offlineOrNetwork) {
            setError(
              remoteReg.error ||
                'No fue posible crear la cuenta en el servidor. Verifica tus datos.'
            );
            return;
          }
        }

        const res = await loginAsOwner({
          phone: cleanTel,
          pin: cleanPin,
          confirmPin: cleanConfirm,
          collectorName: remoteReg.account?.nombre || cleanName,
          routeCode: remoteReg.account?.routeCode || routeCode,
          intent: 'CREATE',
          legalAcceptance: legalAcceptancePayload,
        });
        if (!res.ok) {
          setError(
            res.error ||
              'Verifica tu número de 10 dígitos, tu PIN y la confirmación para crear tu cuenta.'
          );
          return;
        }
        if (remoteReg.offlineOrNetwork) {
          showToast(
            'Cuenta creada en este equipo (sin conexión). Se sincronizará al reconectar.'
          );
        }
        onLoggedIn(res.phone, res.name);
        return;
      }

      // authAction === 'LOGIN'
      if (role === 'TITULAR') {
        const localStatus = inspectOwnerPhoneStatus(cleanTel);
        if (localStatus.existsLocally) {
          const res = await loginAsOwner({
            phone: cleanTel,
            pin: cleanPin,
            confirmPin: legacyConfirmRequired ? confirmPin : undefined,
            intent: 'LOGIN',
            legalAcceptance: legalAcceptancePayload,
          });
          if (!res.ok) {
            if (res.needsPinConfirmation) {
              setLegacyConfirmRequired(true);
            }
            setError(
              res.error ||
                'Verifica tu número de 10 dígitos y tu PIN de 4 o 5 dígitos.'
            );
            return;
          }
          if (res.isLocalEmpty && isAppOnline()) {
            await pullAndRestoreCloudBackup(res.phone);
          }
          onLoggedIn(res.phone, res.name);
          return;
        }

        // No existe localmente: validar contra el Worker remoto (POST /cuenta/login)
        if (!isAppOnline()) {
          setError(
            `Sin conexión a internet y no hay una cuenta local guardada para ${cleanTel} en este equipo. Conéctate para iniciar sesión o crea una cuenta.`
          );
          return;
        }

        const remoteLogin = await loginAccountRemote({
          telefono: cleanTel,
          pin: cleanPin,
          rol: 'TITULAR',
          nombre: '',
          titularTelefono: cleanTel,
        });

        if (!remoteLogin.ok || !remoteLogin.account) {
          if (remoteLogin.status === 401) {
            setError(
              remoteLogin.error || 'El PIN ingresado es incorrecto para esta cuenta.'
            );
          } else if (remoteLogin.status === 404) {
            setError(
              remoteLogin.error ||
                'Esta cuenta no existe en el servidor ni en este equipo. Usa "Crear Cuenta" si eres nuevo.'
            );
          } else if (remoteLogin.offlineOrNetwork) {
            setError(
              'Sin conexión con el servidor y no existe cuenta local para este número. Verifica tu internet e intenta nuevamente.'
            );
          } else {
            setError(
              remoteLogin.error ||
                'No fue posible validar la cuenta en el servidor.'
            );
          }
          return;
        }

        const remoteAcc = remoteLogin.account;
        const resolvedOwnerPhone = cleanColombianPhone(
          remoteAcc.titularTelefono || remoteAcc.telefono || cleanTel
        );

        const hydrated = await hydrateRemoteAccountSession({
          telefono: remoteAcc.telefono || cleanTel,
          pin: cleanPin,
          rol: remoteAcc.rol || 'TITULAR',
          nombre: remoteAcc.nombre,
          titularTelefono: resolvedOwnerPhone,
          routeCode: remoteAcc.routeCode || 'RUTA-01',
          legalAcceptance: legalAcceptancePayload,
        });

        if (!hydrated.ok) {
          setError(
            hydrated.error || 'No se pudo preparar la sesión local para esta cuenta.'
          );
          return;
        }

        await pullAndRestoreCloudBackup(hydrated.ownerPhone);

        onLoggedIn(hydrated.ownerPhone, hydrated.name);
        return;
      }

      // role === 'COBRADOR'
      const localColRes = await loginAsCollector({
        phone: cleanTel,
        collectorIdentifier,
        pin: cleanPin,
        legalAcceptance: legalAcceptancePayload,
      });
      if (localColRes.ok) {
        if (localColRes.isLocalEmpty && isAppOnline()) {
          await pullAndRestoreCloudBackup(localColRes.phone);
        }
        onLoggedIn(localColRes.phone, localColRes.name);
        return;
      }

      if (!localColRes.notFoundLocally) {
        setError(
          localColRes.error ||
            'No fue posible validar el acceso de cobrador. Verifica los datos.'
        );
        return;
      }

      // No existe localmente como cobrador: intentar login remoto en Worker (POST /cuenta/login)
      if (!isAppOnline()) {
        setError(
          `Sin conexión a internet y no hay una cartera local guardada para ${cleanTel} en este equipo. Conéctate para iniciar sesión.`
        );
        return;
      }

      const cleanIdentPhone = cleanColombianPhone(collectorIdentifier);
      const remoteColLogin = await loginAccountRemote({
        telefono: cleanTel,
        pin: cleanPin,
        rol: 'COBRADOR',
        nombre: sanitizePlainText(collectorIdentifier, 60),
        titularTelefono: isValidColombianMobile(cleanIdentPhone)
          ? cleanIdentPhone
          : '',
      });

      if (!remoteColLogin.ok || !remoteColLogin.account) {
        if (!remoteColLogin.offlineOrNetwork) {
          const candidateOwnerPhone = isValidColombianMobile(cleanIdentPhone)
            ? cleanIdentPhone
            : cleanTel;
          const cloudBackup = await fetchCloudBackup(candidateOwnerPhone);
          const cloudUsers = Array.isArray(cloudBackup.users)
            ? cloudBackup.users
            : [];
          const cloudCollectors = cloudUsers.filter(
            (u) => resolveAccountRole(u) === 'COBRADOR'
          );
          if (cloudBackup.ok && cloudCollectors.length > 0) {
            const cleanIdText = sanitizePlainText(collectorIdentifier, 40)
              .toLowerCase()
              .replace(/^@/, '');
            const matchedCloudCol = cleanIdText
              ? cloudCollectors.find(
                  (c) =>
                    c.username.toLowerCase() === cleanIdText ||
                    (cleanIdentPhone &&
                      cleanColombianPhone(c.collectorPhone || '') === cleanIdentPhone)
                )
              : cloudCollectors.find(
                  (c) => cleanColombianPhone(c.collectorPhone || '') === cleanTel
                ) || (cloudCollectors.length === 1 ? cloudCollectors[0] : undefined);

            if (matchedCloudCol) {
              if (matchedCloudCol.isActive === false) {
                setError(
                  'Tu acceso de cobrador está suspendido temporalmente por el titular.'
                );
                return;
              }
              const validCloudPin = await verifyPin(
                cleanPin,
                matchedCloudCol.pinHash,
                matchedCloudCol.pinSalt
              );
              if (validCloudPin) {
                const hydratedFromBackup = await hydrateRemoteAccountSession({
                  telefono: matchedCloudCol.collectorPhone || cleanTel,
                  pin: cleanPin,
                  rol: 'COBRADOR',
                  nombre: matchedCloudCol.fullName,
                  titularTelefono: candidateOwnerPhone,
                  routeCode: matchedCloudCol.routeCode || 'RUTA-01',
                  legalAcceptance: legalAcceptancePayload,
                });
                if (!hydratedFromBackup.ok) {
                  setError(
                    hydratedFromBackup.error ||
                      'No se pudo hidratar la sesión de cobrador en este equipo.'
                  );
                  return;
                }
                restoreCloudBackup(cloudBackup.clientes, cloudBackup.movimientos, {
                  fromRemoteLogin: true,
                  extra: cloudBackup,
                });
                onLoggedIn(hydratedFromBackup.ownerPhone, hydratedFromBackup.name);
                return;
              }
              setError('El PIN de cobrador ingresado es incorrecto.');
              return;
            }
            if (cloudCollectors.length > 1 && !cleanIdText) {
              setError(
                'Hay varios cobradores en esta cartera. Escribe tu @usuario o tu celular asignado.'
              );
              return;
            }
          }
        }

        if (remoteColLogin.status === 401) {
          setError(
            remoteColLogin.error || 'El PIN de cobrador ingresado es incorrecto.'
          );
        } else if (remoteColLogin.status === 404) {
          setError(
            remoteColLogin.error ||
              'Esta cuenta de cobrador no existe en el servidor ni en este equipo.'
          );
        } else if (remoteColLogin.offlineOrNetwork) {
          setError(
            'Sin conexión con el servidor y no hay una cartera local guardada para este cobrador.'
          );
        } else {
          setError(
            remoteColLogin.error ||
              'No fue posible validar el acceso de cobrador en el servidor.'
          );
        }
        return;
      }

      const remoteColAcc = remoteColLogin.account;
      const resolvedColOwnerPhone = cleanColombianPhone(
        remoteColAcc.titularTelefono || cleanTel
      );
      const hydratedCol = await hydrateRemoteAccountSession({
        telefono: remoteColAcc.telefono || cleanTel,
        pin: cleanPin,
        rol: remoteColAcc.rol || 'COBRADOR',
        nombre: remoteColAcc.nombre,
        titularTelefono: resolvedColOwnerPhone,
        routeCode: remoteColAcc.routeCode || 'RUTA-01',
        legalAcceptance: legalAcceptancePayload,
      });

      if (!hydratedCol.ok) {
        setError(
          hydratedCol.error ||
            'No se pudo hidratar la sesión de cobrador en este equipo.'
        );
        return;
      }

      await pullAndRestoreCloudBackup(hydratedCol.ownerPhone);

      onLoggedIn(hydratedCol.ownerPhone, hydratedCol.name);
    } finally {
      setSubmitting(false);
    }
  };

  const scrollFieldIntoView = (el: HTMLElement | null) => {
    if (!el) return;
    window.setTimeout(() => {
      try {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } catch {
        // Ignore in older webviews
      }
    }, 180);
  };

  const isRegister = authAction === 'REGISTER';
  const showConfirmPinField = isRegister || legacyConfirmRequired;
  const registerAlreadyHasLocalAccount =
    isRegister && ownerStatus.valid && ownerStatus.hasPinSetup;

  return (
    <div className="flex min-h-[100dvh] w-full flex-col overflow-y-auto overscroll-y-contain bg-neutral-100 pb-28">
      {/* Hero Banner (normal flow, high contrast, zero negative margins) */}
      <header
        className={`shrink-0 rounded-b-[24px] ${activeSeason.theme.heroGradientClass} ${activeSeason.theme.headerAccentBorderClass} px-5 pb-6 pt-7 text-white shadow-md`}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
            <Wallet className="h-7 w-7 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold tracking-tight">
                {settings.appName || 'Ruta Cobro'}
              </h1>
              {activeSeason.isSeasonal && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${activeSeason.theme.headerBadgeClass}`}
                >
                  {activeSeason.badgeLabel}
                </span>
              )}
            </div>
            <p
              className={`text-xs font-medium ${activeSeason.theme.headerSubtextClass}`}
            >
              Gestión de cartera en pesos colombianos (COP)
            </p>
          </div>
        </div>

        <div className="mt-3.5 flex items-start gap-2.5 rounded-xl bg-black/20 px-3.5 py-2.5 text-xs leading-snug text-red-50">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Acceso protegido por{' '}
            <strong>celular de 10 dígitos + PIN de 4 o 5 dígitos</strong>. Cada
            cartera se guarda aislada por titular y cobradores asignados.
          </span>
        </div>
      </header>

      {/* Main Content Container (clean vertical flow, zero overlap) */}
      <main className="flex flex-1 flex-col gap-4 px-4 pt-4">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5"
        >
          {/* Primary Auth Mode Tabs: Iniciar Sesión vs Crear Cuenta */}
          <div
            role="tablist"
            aria-label="Modo de autenticación"
            className="grid grid-cols-2 gap-2 rounded-2xl bg-neutral-100 p-1.5"
          >
            <button
              id="rc-tab-login"
              type="button"
              role="tab"
              aria-selected={authAction === 'LOGIN'}
              onClick={() => switchAuthAction('LOGIN')}
              className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-extrabold transition ${
                authAction === 'LOGIN'
                  ? 'bg-neutral-900 text-white shadow-sm'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <LogIn className="h-4 w-4 shrink-0" />
              <span>Iniciar Sesión</span>
            </button>
            <button
              id="rc-tab-register"
              type="button"
              role="tab"
              aria-selected={authAction === 'REGISTER'}
              onClick={() => switchAuthAction('REGISTER')}
              className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-extrabold transition ${
                authAction === 'REGISTER'
                  ? 'bg-[#2E7D32] text-white shadow-sm'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              <span>Crear Cuenta</span>
            </button>
          </div>

          {/* Section Heading */}
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-extrabold text-neutral-900">
              {isRegister
                ? 'Crear Cuenta Nueva (Titular)'
                : role === 'TITULAR'
                ? 'Iniciar Sesión'
                : 'Iniciar Sesión como Cobrador'}
            </h2>
            <p className="text-xs leading-relaxed text-neutral-500">
              {isRegister
                ? 'Registra tu celular, define tu PIN de 4 o 5 dígitos y configura el nombre de tu ruta.'
                : role === 'TITULAR'
                ? 'Ingresa con tu celular de 10 dígitos y tu PIN. Si aún no está guardado en este equipo, validaremos tu cuenta en el servidor y recuperaremos tu respaldo.'
                : 'Ingresa con el celular de la cartera (o tu celular asignado) y tu PIN de 4–5 dígitos.'}
            </p>
          </div>

          {!isOnline && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-snug text-amber-950"
            >
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <div className="font-extrabold">
                  Sin conexión a internet (Modo Offline)
                </div>
                <p className="mt-0.5 text-[11px] text-amber-900">
                  Puedes iniciar sesión con cuentas ya guardadas en este equipo y
                  trabajar localmente. La sincronización en la nube, respaldo y
                  pagos Wompi se activarán al reconectar.
                </p>
              </div>
            </div>
          )}

          {/* Single Role Selector (shown ONLY inside Iniciar Sesión) */}
          {!isRegister && (
            <div
              role="tablist"
              aria-label="Tipo de usuario"
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={role === 'TITULAR'}
                onClick={() => {
                  setRole('TITULAR');
                  setError(null);
                  setLegacyConfirmRequired(false);
                }}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-extrabold transition ${
                  role === 'TITULAR'
                    ? 'bg-[#C62828] text-white shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span className="truncate">Titular (Dueño)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={role === 'COBRADOR'}
                onClick={() => {
                  setRole('COBRADOR');
                  setError(null);
                  setConfirmPin('');
                  setLegacyConfirmRequired(false);
                }}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-extrabold transition ${
                  role === 'COBRADOR'
                    ? 'bg-[#1565C0] text-white shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <Users className="h-4 w-4 shrink-0" />
                <span className="truncate">Cobrador Asignado</span>
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-700"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {registerAlreadyHasLocalAccount && (
            <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
              <span className="font-semibold">
                Este celular ({ownerStatus.ownerName || normalizedPreview}) ya
                tiene una cuenta guardada en este equipo.
              </span>
              <button
                type="button"
                onClick={() => {
                  switchAuthAction('LOGIN');
                  setRole('TITULAR');
                }}
                className="self-start rounded-lg bg-neutral-900 px-3 py-1.5 text-[11px] font-extrabold text-white"
              >
                Ir a Iniciar Sesión
              </button>
            </div>
          )}

          {/* Block 1: 10-digit Mobile Phone */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="rc-login-phone"
              className="block text-xs font-bold text-neutral-700"
            >
              {!isRegister && role === 'COBRADOR'
                ? 'Celular del Titular o del Cobrador (10 dígitos) *'
                : 'Celular en Colombia (10 dígitos) *'}
            </label>
            <div className="flex h-12 items-center rounded-xl border border-neutral-300 bg-neutral-50 px-3 focus-within:border-[#C62828] focus-within:bg-white">
              <Smartphone className="mr-2 h-4 w-4 shrink-0 text-[#C62828]" />
              <span className="mr-1.5 shrink-0 text-xs font-bold text-neutral-500">
                +57
              </span>
              <input
                id="rc-login-phone"
                type="tel"
                inputMode="numeric"
                required
                value={phone}
                onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setLegacyConfirmRequired(false);
                  setLegalAccepted(false);
                  if (error) setError(null);
                }}
                placeholder="Ej: 3001234567"
                maxLength={15}
                className="h-full w-full min-w-0 bg-transparent text-base font-extrabold tracking-wide text-neutral-900 outline-none"
              />
            </div>
            <div className="text-[11px] leading-snug">
              {isValidColombianMobile(phone) ? (
                isRegister ? (
                  ownerStatus.hasPinSetup ? (
                    <span className="font-semibold text-amber-700">
                      Ya registrado en este dispositivo — usa Iniciar Sesión.
                    </span>
                  ) : (
                    <span className="font-semibold text-[#2E7D32]">
                      ✓ Celular válido ({normalizedPreview}) — disponible para crear cuenta
                    </span>
                  )
                ) : role === 'TITULAR' ? (
                  ownerStatus.hasPinSetup ? (
                    <span className="font-semibold text-emerald-700">
                      ✓ Cuenta encontrada ({ownerStatus.ownerName || normalizedPreview}) — ingresa tu PIN
                    </span>
                  ) : ownerStatus.existsLocally ? (
                    <span className="font-semibold text-[#1565C0]">
                      ✓ Cartera local encontrada ({ownerStatus.ownerName || normalizedPreview}) — ingresa y confirma tu PIN
                    </span>
                  ) : isOnline ? (
                    <span className="font-semibold text-[#1565C0]">
                      No hay copia local para {normalizedPreview}; al pulsar Iniciar Sesión validaremos tu cuenta en el servidor.
                    </span>
                  ) : (
                    <span className="font-semibold text-amber-700">
                      No existe cuenta guardada para {normalizedPreview} en este equipo y estás sin conexión.
                    </span>
                  )
                ) : ownerStatus.existsLocally ? (
                  <span className="font-semibold text-emerald-700">
                    ✓ Cartera encontrada ({ownerStatus.ownerName || normalizedPreview}) — valida tu usuario y PIN
                  </span>
                ) : isOnline ? (
                  <span className="font-semibold text-neutral-600">
                    Celular ingresado: {normalizedPreview}. Se validará en este equipo o en el servidor.
                  </span>
                ) : (
                  <span className="font-semibold text-amber-700">
                    No hay cartera local para {normalizedPreview} y estás sin conexión.
                  </span>
                )
              ) : (
                <span className="text-neutral-500">
                  Escribe los 10 dígitos de tu celular en Colombia (inicia en 3).
                </span>
              )}
            </div>
          </div>

          {/* Block 2 (LOGIN + COBRADOR only): Collector Identifier / Quick Pick */}
          {!isRegister && role === 'COBRADOR' && (
            <div className="flex flex-col gap-2">
              {ownerStatus.collectors.length > 0 && (
                <div className="flex flex-col gap-1.5 rounded-xl border border-blue-100 bg-blue-50/60 p-2.5">
                  <span className="text-[11px] font-bold text-neutral-700">
                    Cobradores registrados en esta cartera:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {ownerStatus.collectors.map((c) => {
                      const active =
                        collectorIdentifier.toLowerCase().replace(/^@/, '') ===
                        c.username.toLowerCase();
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setCollectorIdentifier(c.username);
                            setError(null);
                          }}
                          className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                            active
                              ? 'border-[#1565C0] bg-[#1565C0] text-white'
                              : 'border-neutral-200 bg-white text-neutral-700'
                          }`}
                        >
                          @{c.username} · {c.routeCode}
                          {!c.isActive ? ' (Susp.)' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="rc-login-collector-id"
                  className="block text-xs font-bold text-neutral-700"
                >
                  Usuario del cobrador o celular asignado
                </label>
                <div className="flex h-11 items-center rounded-xl border border-neutral-300 bg-neutral-50 px-3 focus-within:border-[#1565C0] focus-within:bg-white">
                  <User className="mr-2 h-4 w-4 shrink-0 text-neutral-400" />
                  <input
                    id="rc-login-collector-id"
                    type="text"
                    value={collectorIdentifier}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    onChange={(e) => {
                      setCollectorIdentifier(
                        sanitizePlainText(e.target.value, 40)
                      );
                      if (error) setError(null);
                    }}
                    placeholder="Ej: cobrador1 (opcional si usas tu celular)"
                    className="h-full w-full min-w-0 bg-transparent text-sm text-neutral-900 outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Block 3: Numeric PIN (4 or 5 digits) with Show/Hide toggle */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="rc-login-pin"
              className="block text-xs font-bold text-neutral-700"
            >
              {isRegister
                ? 'Crea tu PIN de acceso (4 o 5 dígitos) *'
                : 'PIN de acceso (4 o 5 dígitos) *'}
            </label>
            <div className="flex h-12 items-center gap-1 rounded-xl border border-neutral-300 bg-neutral-50 px-3 focus-within:border-[#C62828] focus-within:bg-white">
              <KeyRound className="mr-1.5 h-4 w-4 shrink-0 text-[#C62828]" />
              <input
                id="rc-login-pin"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                required
                value={pinClean}
                onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                onChange={(e) => {
                  setPin(normalizePinInput(e.target.value));
                  if (error) setError(null);
                }}
                placeholder="••••"
                maxLength={5}
                className="h-full w-full min-w-0 bg-transparent text-lg font-extrabold tracking-[0.3em] text-neutral-900 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPin((s) => !s)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-200/70"
                aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
              >
                {showPin ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            <div className="text-[11px] leading-snug text-neutral-500">
              {pinClean.length > 0 && !isValidPin(pinClean) ? (
                <span className="font-semibold text-[#C62828]">
                  Ingresa 4 o 5 números ({pinClean.length}/5).
                </span>
              ) : (
                <span>
                  Solo números de 4 a 5 dígitos. Tu clave se protege cifrada.
                </span>
              )}
            </div>
          </div>

          {/* Block 4: Confirm PIN (Crear Cuenta or legacy un-PINned DB fallback) */}
          {showConfirmPinField && (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="rc-login-pin-confirm"
                className="block text-xs font-bold text-neutral-700"
              >
                Confirma tu PIN (4 o 5 dígitos) *
              </label>
              <div className="flex h-12 items-center rounded-xl border border-neutral-300 bg-neutral-50 px-3 focus-within:border-[#2E7D32] focus-within:bg-white">
                <KeyRound className="mr-2 h-4 w-4 shrink-0 text-[#2E7D32]" />
                <input
                  id="rc-login-pin-confirm"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="new-password"
                  required
                  value={confirmClean}
                  onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                  onChange={(e) => {
                    setConfirmPin(normalizePinInput(e.target.value));
                    if (error) setError(null);
                  }}
                  placeholder="Repite tu PIN"
                  maxLength={5}
                  className="h-full w-full min-w-0 bg-transparent text-lg font-extrabold tracking-[0.3em] text-neutral-900 outline-none"
                />
              </div>
              {confirmClean.length > 0 && confirmClean !== pinClean && (
                <p className="text-[11px] font-semibold text-[#C62828]">
                  Los PIN aún no coinciden.
                </p>
              )}
            </div>
          )}

          {/* Block 5 (Crear Cuenta only): Optional Name & Route Code */}
          {isRegister && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex min-w-0 flex-col gap-1.5">
                <label
                  htmlFor="rc-login-name"
                  className="block truncate text-[11px] font-bold text-neutral-700"
                >
                  Nombre (opcional)
                </label>
                <div className="flex h-11 items-center rounded-xl border border-neutral-300 bg-neutral-50 px-2.5 focus-within:border-[#2E7D32] focus-within:bg-white">
                  <User className="mr-1.5 h-3.5 w-3.5 shrink-0 text-neutral-400" />
                  <input
                    id="rc-login-name"
                    type="text"
                    value={collectorName}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    onChange={(e) =>
                      setCollectorName(sanitizePlainText(e.target.value, 60))
                    }
                    placeholder="Ej: Carlos Gómez"
                    className="h-full w-full min-w-0 bg-transparent text-xs text-neutral-900 outline-none"
                  />
                </div>
              </div>

              <div className="flex min-w-0 flex-col gap-1.5">
                <label
                  htmlFor="rc-login-route"
                  className="block truncate text-[11px] font-bold text-neutral-700"
                >
                  Código Ruta
                </label>
                <div className="flex h-11 items-center rounded-xl border border-neutral-300 bg-neutral-50 px-2.5 focus-within:border-[#2E7D32] focus-within:bg-white">
                  <MapPin className="mr-1.5 h-3.5 w-3.5 shrink-0 text-neutral-400" />
                  <input
                    id="rc-login-route"
                    type="text"
                    value={routeCode}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    onChange={(e) =>
                      setRouteCode(
                        sanitizePlainText(e.target.value, 24).toUpperCase()
                      )
                    }
                    placeholder="RUTA-01"
                    maxLength={24}
                    className="h-full w-full min-w-0 bg-transparent text-xs font-bold uppercase text-neutral-900 outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Block 5B: Explicit Legal Acceptance on Registration / First Login (Unchecked by default) */}
          {requiresLegalAcceptance && (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
              <label className="flex cursor-pointer items-start gap-2.5 text-[11px] leading-relaxed text-neutral-700">
                <input
                  id="rc-legal-accept-checkbox"
                  type="checkbox"
                  checked={legalAccepted}
                  onChange={(e) => {
                    setLegalAccepted(e.target.checked);
                    if (error) setError(null);
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#C62828]"
                />
                <span>
                  Acepto los{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegal?.('terms')}
                    className="font-extrabold text-[#C62828] underline underline-offset-2"
                  >
                    Términos y Condiciones
                  </button>
                  , la{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegal?.('privacy')}
                    className="font-extrabold text-[#C62828] underline underline-offset-2"
                  >
                    Política de Privacidad
                  </button>{' '}
                  y el{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegal?.('notice')}
                    className="font-extrabold text-[#C62828] underline underline-offset-2"
                  >
                    Aviso de No Intermediación Financiera
                  </button>{' '}
                  (v{LEGAL_VERSION}).
                </span>
              </label>
            </div>
          )}

          {/* Block 6: Primary Action Button */}
          <button
            id="rc-btn-ingresar"
            type="submit"
            disabled={submitting}
            className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-extrabold tracking-wide text-white shadow-sm active:scale-[0.99] disabled:opacity-60 ${
              isRegister
                ? 'bg-[#2E7D32] hover:bg-emerald-800'
                : role === 'TITULAR'
                ? 'bg-[#C62828] hover:bg-[#B71C1C]'
                : 'bg-[#1565C0] hover:bg-blue-800'
            }`}
          >
            {isRegister ? (
              <UserPlus className="h-4 w-4 shrink-0" />
            ) : (
              <ShieldCheck className="h-4 w-4 shrink-0" />
            )}
            {submitting
              ? 'VALIDANDO...'
              : isRegister
              ? 'CREAR CUENTA E INGRESAR'
              : 'INICIAR SESIÓN'}
          </button>

          {/* Quick Mode Switch Footer Inside Card */}
          <div className="flex items-center justify-center pt-1">
            {isRegister ? (
              <button
                type="button"
                onClick={() => switchAuthAction('LOGIN')}
                className="min-h-[40px] px-2 text-xs font-bold text-neutral-700 underline decoration-neutral-400 underline-offset-4 hover:text-neutral-900"
              >
                ¿Ya tienes cuenta? Iniciar Sesión
              </button>
            ) : (
              <button
                type="button"
                onClick={() => switchAuthAction('REGISTER')}
                className="min-h-[40px] px-2 text-xs font-bold text-[#2E7D32] underline decoration-emerald-400 underline-offset-4 hover:text-emerald-800"
              >
                ¿Eres nuevo en Ruta Cobro? Crear Cuenta
              </button>
            )}
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-neutral-50 p-3 text-[11px] leading-relaxed text-neutral-600">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span>
              {isRegister
                ? 'Tu nueva cuenta inicia con 3 días de demo y opción de suscripción mensual de $15.000 COP sin mezclar carteras.'
                : role === 'TITULAR'
                ? 'Tu sesión permanece iniciada hasta que cierres sesión manualmente. Puedes renovar los 30 días ($15.000 COP) en cualquier momento.'
                : 'Cada cobrador solo visualiza los clientes y movimientos de las rutas asignadas por su titular.'}
            </span>
          </div>
        </form>

        {/* Discreet Studio Authorship & Legal Footer */}
        <footer className="flex flex-col items-center gap-1.5 pb-4 pt-1 text-center">
          <p className="text-[11px] font-semibold text-neutral-500">
            {STUDIO_AUTHORSHIP_SIGNATURE} · Legal v{LEGAL_VERSION}
          </p>
          {onOpenLegal && (
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
              <button
                type="button"
                onClick={() => onOpenLegal('terms')}
                className="min-h-[36px] px-1.5 text-[11px] font-bold text-[#C62828] underline underline-offset-2"
              >
                Términos
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('privacy')}
                className="min-h-[36px] px-1.5 text-[11px] font-bold text-[#C62828] underline underline-offset-2"
              >
                Privacidad
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('notice')}
                className="min-h-[36px] px-1.5 text-[11px] font-bold text-neutral-700 underline underline-offset-2"
              >
                No Intermediación
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('data_removal')}
                className="min-h-[36px] px-1.5 text-[11px] font-bold text-neutral-600 underline underline-offset-2"
              >
                Borrar datos / Baja respaldo
              </button>
            </div>
          )}
        </footer>
      </main>
    </div>
  );
};

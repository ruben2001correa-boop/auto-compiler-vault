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
  STUDIO_AUTHORSHIP_SIGNATURE,
  cleanColombianPhone,
  getStoredCollectorName,
  getStoredPhone,
  isAppOnline,
  isValidColombianMobile,
  sanitizePlainText,
} from '../services/workerApi';
import { isValidPin, normalizePinInput } from '../utils/authSecurity';

interface Props {
  onLoggedIn: (phone: string, fullName?: string) => void;
  onOpenLegal?: () => void;
}

type AuthAction = 'LOGIN' | 'REGISTER';
type LoginRole = 'TITULAR' | 'COBRADOR';

export const LoginScreen: React.FC<Props> = ({ onLoggedIn, onOpenLegal }) => {
  const {
    inspectOwnerPhoneStatus,
    loginAsOwner,
    loginAsCollector,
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

  const pinClean = normalizePinInput(pin);
  const confirmClean = normalizePinInput(confirmPin);

  const switchAuthAction = (next: AuthAction) => {
    setAuthAction(next);
    setError(null);
    setConfirmPin('');
    setLegacyConfirmRequired(false);
    if (next === 'REGISTER') {
      setRole('TITULAR');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      if (authAction === 'REGISTER') {
        const res = await loginAsOwner({
          phone,
          pin,
          confirmPin,
          collectorName,
          routeCode,
          intent: 'CREATE',
        });
        if (!res.ok) {
          setError(
            res.error ||
              'Verifica tu número de 10 dígitos, tu PIN y la confirmación para crear tu cuenta.'
          );
          return;
        }
        onLoggedIn(res.phone, res.name);
        return;
      }

      // authAction === 'LOGIN'
      if (role === 'TITULAR') {
        const res = await loginAsOwner({
          phone,
          pin,
          confirmPin: legacyConfirmRequired ? confirmPin : undefined,
          intent: 'LOGIN',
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
        onLoggedIn(res.phone, res.name);
      } else {
        const res = await loginAsCollector({
          phone,
          collectorIdentifier,
          pin,
        });
        if (!res.ok) {
          setError(
            res.error ||
              'No fue posible validar el acceso de cobrador. Verifica los datos.'
          );
          return;
        }
        onLoggedIn(res.phone, res.name);
      }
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
                ? 'Ingresa con una cuenta ya registrada en este equipo (celular de 10 dígitos y tu PIN). Si eres nuevo o reinstalaste la app, crea primero tu cuenta en "Crear Cuenta".'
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
                  ) : (
                    <span className="font-semibold text-amber-700">
                      No existe cuenta registrada para {normalizedPreview} en este equipo. Usa "Crear Cuenta" si eres nuevo.
                    </span>
                  )
                ) : ownerStatus.existsLocally ? (
                  <span className="font-semibold text-emerald-700">
                    ✓ Cartera encontrada ({ownerStatus.ownerName || normalizedPreview}) — valida tu usuario y PIN
                  </span>
                ) : (
                  <span className="font-semibold text-neutral-600">
                    Celular ingresado: {normalizedPreview}. Se verificará contra una cartera existente en este equipo.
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
        <footer className="flex flex-col items-center gap-1 pb-4 pt-1 text-center">
          <p className="text-[11px] font-semibold text-neutral-500">
            {STUDIO_AUTHORSHIP_SIGNATURE}
          </p>
          {onOpenLegal && (
            <button
              type="button"
              onClick={onOpenLegal}
              className="min-h-[36px] px-2 text-[11px] font-bold text-[#C62828] underline underline-offset-2"
            >
              Acerca de · Términos y Política de Privacidad
            </button>
          )}
        </footer>
      </main>
    </div>
  );
};

/**
 * Ruta Cobro — Acceso Simple por Teléfono (10 dígitos)
 * © Marea Mutante Studio — Dirigido por Ruben Dario Correa Cuellar
 */
import React, { useState } from 'react';
import {
  MapPin,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
  Wallet,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import {
  STUDIO_AUTHORSHIP_SIGNATURE,
  cleanColombianPhone,
  getStoredCollectorName,
  getStoredPhone,
  isValidColombianMobile,
  sanitizePlainText,
} from '../services/workerApi';

interface Props {
  onLoggedIn: (phone: string, fullName?: string) => void;
  onOpenLegal?: () => void;
}

export const LoginScreen: React.FC<Props> = ({ onLoggedIn, onOpenLegal }) => {
  const { loginByPhone, session, settings } = usePortfolio();
  const [phone, setPhone] = useState(() => getStoredPhone());
  const [collectorName, setCollectorName] = useState(
    () => getStoredCollectorName() || ''
  );
  const [routeCode, setRouteCode] = useState(
    () => session.routeCode || 'RUTA-01'
  );
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = loginByPhone(phone, collectorName, routeCode);
    if (!res.ok) {
      setError(
        res.error ||
          'Ingresa un número celular colombiano válido de 10 dígitos.'
      );
      return;
    }
    setError(null);
    onLoggedIn(res.phone, res.name);
  };

  const normalizedPreview = cleanColombianPhone(phone);

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100">
      {/* Red Hero Banner */}
      <div className="rounded-b-[28px] bg-gradient-to-b from-[#C62828] to-[#D32F2F] px-6 pb-10 pt-10 text-white shadow-lg">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
            <Wallet className="h-7 w-7 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {settings.appName || 'Ruta Cobro'}
            </h1>
            <p className="text-xs font-medium text-red-100">
              Gestión de cartera en pesos colombianos (COP)
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-black/15 px-3.5 py-2.5 text-xs text-red-50">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Acceso directo sin claves ni PINs: usa tu{' '}
            <strong>celular de 10 dígitos</strong> para activar tu demo de 3
            días, gestionar tu suscripción y respaldar tu cartera en la nube.
          </span>
        </div>
      </div>

      {/* Form Card */}
      <div className="-mt-5 flex-1 px-5 pb-8">
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-md"
        >
          <h2 className="text-base font-bold text-neutral-900">
            Ingresa con tu Celular
          </h2>
          <p className="mb-4 text-xs text-neutral-500">
            Tu número de teléfono identifica tu acceso, suscripción y respaldo.
          </p>

          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <label
            htmlFor="rc-login-phone"
            className="mb-1 block text-xs font-bold text-neutral-700"
          >
            Número de teléfono Colombia (10 dígitos) *
          </label>
          <div className="mb-1.5 flex items-center rounded-xl border border-neutral-300 bg-neutral-50 px-3 focus-within:border-[#C62828] focus-within:bg-white">
            <Smartphone className="mr-2 h-4 w-4 text-[#C62828]" />
            <span className="mr-1.5 text-xs font-bold text-neutral-500">
              +57
            </span>
            <input
              id="rc-login-phone"
              type="tel"
              inputMode="numeric"
              required
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ej: 3001234567"
              maxLength={15}
              className="h-12 w-full bg-transparent text-base font-extrabold tracking-wide text-neutral-900 outline-none"
            />
          </div>
          <div className="mb-3.5 text-[11px] text-neutral-500">
            {isValidColombianMobile(phone) ? (
              <span className="font-semibold text-emerald-700">
                ✓ Celular válido: {normalizedPreview}
              </span>
            ) : (
              <span>
                Escribe los 10 dígitos de tu celular en Colombia (inicia en 3).
              </span>
            )}
          </div>

          <label
            htmlFor="rc-login-name"
            className="mb-1 block text-xs font-bold text-neutral-700"
          >
            Nombre del cobrador (opcional)
          </label>
          <div className="mb-3.5 flex items-center rounded-xl border border-neutral-300 bg-neutral-50 px-3 focus-within:border-[#C62828] focus-within:bg-white">
            <User className="mr-2 h-4 w-4 text-neutral-400" />
            <input
              id="rc-login-name"
              type="text"
              value={collectorName}
              onChange={(e) =>
                setCollectorName(sanitizePlainText(e.target.value, 60))
              }
              placeholder="Ej: Carlos Gómez"
              className="h-11 w-full bg-transparent text-sm text-neutral-900 outline-none"
            />
          </div>

          <label
            htmlFor="rc-login-route"
            className="mb-1 block text-xs font-bold text-neutral-700"
          >
            Nombre o Código de Ruta (opcional)
          </label>
          <div className="mb-5 flex items-center rounded-xl border border-neutral-300 bg-neutral-50 px-3 focus-within:border-[#C62828] focus-within:bg-white">
            <MapPin className="mr-2 h-4 w-4 text-neutral-400" />
            <input
              id="rc-login-route"
              type="text"
              value={routeCode}
              onChange={(e) =>
                setRouteCode(sanitizePlainText(e.target.value, 24).toUpperCase())
              }
              placeholder="RUTA-01"
              maxLength={24}
              className="h-11 w-full bg-transparent text-sm font-bold uppercase text-neutral-900 outline-none"
            />
          </div>

          <button
            id="rc-btn-ingresar"
            type="submit"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#C62828] text-sm font-extrabold tracking-wide text-white shadow-sm hover:bg-[#B71C1C] active:scale-[0.99]"
          >
            <ShieldCheck className="h-4 w-4" />
            INGRESAR Y VALIDAR ACCESO
          </button>

          <p className="mt-3 text-center text-[11px] leading-relaxed text-neutral-500">
            Tus clientes y cobros son tuyos: se guardan localmente primero y se
            respaldan en D1 para recuperación. Protege tu equipo con bloqueo de
            pantalla.
          </p>
        </form>

        {/* Discreet Studio Authorship & Legal Footer */}
        <div className="mt-5 text-center">
          <p className="text-[11px] font-semibold text-neutral-500">
            {STUDIO_AUTHORSHIP_SIGNATURE}
          </p>
          {onOpenLegal && (
            <button
              type="button"
              onClick={onOpenLegal}
              className="mt-1 text-[11px] font-bold text-[#C62828] underline underline-offset-2"
            >
              Acerca de · Términos y Política de Privacidad
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Eye, EyeOff, Lock, User, UserPlus, Wallet } from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';

interface Props {
  onLoggedIn: () => void;
}

export const LoginScreen: React.FC<Props> = ({ onLoggedIn }) => {
  const { login, quickSocialLogin, createAccount, session, settings } = usePortfolio();
  const [username, setUsername] = useState('cobrador');
  const [password, setPassword] = useState('1234');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newUser, setNewUser] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newRoute, setNewRoute] = useState(session.routeCode || 'RUTA-01');
  const [createError, setCreateError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = login(username, password);
    if (res.ok) {
      setError(null);
      onLoggedIn();
    } else {
      setError(res.error || 'Error al ingresar');
    }
  };

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createAccount(
      {
        username: newUser,
        password: newPass,
        fullName: newFullName || newUser,
        routeCode: newRoute.trim().toUpperCase() || 'RUTA-01',
        canRegisterPayments: true,
        canChangePaymentDate: true,
        canRegisterLoans: true,
        canDeleteLoans: true,
        canModifyClients: true,
        canViewCash: true,
        canCreateClients: true,
        canDeleteClients: true,
      },
      true
    );
    if (res.ok) {
      setShowCreateModal(false);
      onLoggedIn();
    } else {
      setCreateError(res.error || 'No se pudo crear la cuenta');
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100">
      {/* Red Hero Banner */}
      <div className="rounded-b-[28px] bg-gradient-to-b from-[#C62828] to-[#D32F2F] px-6 pb-10 pt-10 text-white shadow-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
              <Wallet className="h-7 w-7 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight">
                {settings.appName || 'Ruta Cobro'}
              </h1>
              <p className="text-xs font-medium text-red-100">
                Tu cartera, en tus manos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setShowCreateModal(true);
            }}
            className="flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-bold text-[#C62828] shadow hover:bg-red-50"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Crear mi cuenta
          </button>
        </div>

        <div className="mt-6 rounded-xl bg-black/15 px-3.5 py-2.5 text-xs text-red-50">
          Acceso rápido demo: usuario <span className="font-bold">cobrador</span>{' '}
          · clave <span className="font-bold">1234</span> (100% offline)
        </div>
      </div>

      {/* Form Card */}
      <div className="-mt-5 flex-1 px-5 pb-8">
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-md"
        >
          <h2 className="text-base font-bold text-neutral-900">
            Iniciar Sesión
          </h2>
          <p className="mb-4 text-xs text-neutral-500">
            Ingresa tus credenciales para gestionar tu ruta de cobro
          </p>

          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <label className="mb-1 block text-xs font-bold text-neutral-700">
            Usuario
          </label>
          <div className="mb-3 flex items-center rounded-xl border border-neutral-300 bg-neutral-50 px-3 focus-within:border-[#C62828] focus-within:bg-white">
            <User className="mr-2 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ej: cobrador"
              className="h-11 w-full bg-transparent text-sm text-neutral-900 outline-none"
            />
          </div>

          <label className="mb-1 block text-xs font-bold text-neutral-700">
            Clave / PIN
          </label>
          <div className="mb-5 flex items-center rounded-xl border border-neutral-300 bg-neutral-50 px-3 focus-within:border-[#C62828] focus-within:bg-white">
            <Lock className="mr-2 h-4 w-4 text-neutral-400" />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••"
              className="h-11 w-full bg-transparent text-sm text-neutral-900 outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="p-1 text-neutral-500"
              aria-label="Mostrar clave"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>

          <button
            type="submit"
            className="h-12 w-full rounded-xl bg-[#C62828] text-sm font-extrabold tracking-wide text-white shadow-sm hover:bg-[#B71C1C] active:scale-[0.99]"
          >
            INGRESAR
          </button>

          <div className="my-4 flex items-center gap-2 text-[11px] font-semibold uppercase text-neutral-400">
            <div className="h-px flex-1 bg-neutral-200" />
            <span>o ingresa rápido con</span>
            <div className="h-px flex-1 bg-neutral-200" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                quickSocialLogin('Google');
                onLoggedIn();
              }}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white text-xs font-bold text-neutral-800 hover:bg-neutral-50"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-100 text-[11px] font-extrabold text-[#C62828]">
                G
              </span>
              Acceder
            </button>
            <button
              type="button"
              onClick={() => {
                quickSocialLogin('Facebook');
                onLoggedIn();
              }}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#1565C0] text-xs font-bold text-white hover:bg-[#0D47A1]"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[11px] font-extrabold">
                f
              </span>
              Facebook
            </button>
          </div>
        </form>
      </div>

      {/* Crear mi cuenta modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateAccount}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
          >
            <h3 className="text-base font-extrabold text-neutral-900">
              Crear mi cuenta
            </h3>
            <p className="mb-3 text-xs text-neutral-500">
              Registra una cuenta local para tu ruta
            </p>
            {createError && (
              <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {createError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-neutral-700">
                  Nombre completo
                </label>
                <input
                  type="text"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="Ej: Juan Pérez"
                  className="mt-1 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm outline-none focus:border-[#C62828]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-neutral-700">
                  Usuario
                </label>
                <input
                  type="text"
                  required
                  value={newUser}
                  onChange={(e) => setNewUser(e.target.value)}
                  placeholder="Usuario de acceso"
                  className="mt-1 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm outline-none focus:border-[#C62828]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-neutral-700">
                  Clave
                </label>
                <input
                  type="password"
                  required
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="••••"
                  className="mt-1 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm outline-none focus:border-[#C62828]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-neutral-700">
                  Código de Ruta
                </label>
                <input
                  type="text"
                  value={newRoute}
                  onChange={(e) => setNewRoute(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm uppercase outline-none focus:border-[#C62828]"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg border border-neutral-300 px-4 py-2 text-xs font-bold text-neutral-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#C62828] px-4 py-2 text-xs font-bold text-white"
              >
                Crear e Ingresar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

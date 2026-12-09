import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, X, Trash2, CheckCircle2 } from 'lucide-react';
import type { GitHubEngineConfig } from '../types/builder';
import { verifyGitHubRepository } from '../utils/githubCompiler';

interface GitHubConfigModalProps {
  isOpen: boolean;
  initialConfig: GitHubEngineConfig | null;
  onClose: () => void;
  onSave: (config: GitHubEngineConfig) => void;
  onDisconnect: () => void;
}

export function GitHubConfigModal({
  isOpen,
  initialConfig,
  onClose,
  onSave,
  onDisconnect,
}: GitHubConfigModalProps) {
  const [owner, setOwner] = useState(initialConfig?.owner ?? '');
  const [repo, setRepo] = useState(initialConfig?.repo ?? 'auto-compiler-vault');
  const [token, setToken] = useState(initialConfig?.token ?? '');
  const [showToken, setShowToken] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [verifiedInfo, setVerifiedInfo] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorText(null);
    setVerifiedInfo(null);

    const trimmed: GitHubEngineConfig = {
      owner: owner.trim(),
      repo: repo.trim(),
      token: token.trim(),
    };

    if (!trimmed.owner || !trimmed.repo || !trimmed.token) {
      setErrorText('Completa usuario, repositorio compilador y GitHub Token (PAT).');
      return;
    }

    setIsVerifying(true);
    try {
      const repoInfo = await verifyGitHubRepository(trimmed);
      setVerifiedInfo(
        `Conectado a ${repoInfo.fullName} (rama base: ${repoInfo.defaultBranch}).`
      );
      onSave(trimmed);
      onClose();
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : 'No se pudo verificar el repositorio o el token en GitHub.'
      );
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="github-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700/80 bg-[#0F1623] p-6 sm:p-7 space-y-6 neon-glow-cyan">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#00E5FF]">
              <KeyRound className="h-4 w-4" />
              <h2
                id="github-modal-title"
                className="font-display text-lg font-semibold text-slate-50"
              >
                Conectar Motor de Compilación
              </h2>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Guarda tus credenciales localmente en <span className="font-mono text-slate-200">localStorage</span> para subir proyectos y compilar APK/EXE automáticamente mediante la API de GitHub.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="gh-owner"
                className="block text-xs font-medium text-slate-300"
              >
                Usuario de GitHub
              </label>
              <input
                id="gh-owner"
                type="text"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="tu-usuario"
                autoComplete="username"
                className="w-full rounded-lg border border-slate-700 bg-[#080C14] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#00E5FF] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gh-repo"
                className="block text-xs font-medium text-slate-300"
              >
                Repositorio compilador
              </label>
              <input
                id="gh-repo"
                type="text"
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                placeholder="auto-compiler-vault"
                className="w-full rounded-lg border border-slate-700 bg-[#080C14] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#00E5FF] focus:outline-none font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="gh-token"
              className="block text-xs font-medium text-slate-300"
            >
              GitHub Personal Access Token (PAT)
            </label>
            <div className="relative">
              <input
                id="gh-token"
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_..."
                autoComplete="off"
                className="w-full rounded-lg border border-slate-700 bg-[#080C14] py-2.5 pl-3.5 pr-10 text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:border-[#00E5FF] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                aria-label={showToken ? 'Ocultar token' : 'Mostrar token'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                {showToken ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Requiere permisos <span className="font-mono text-slate-400">repo</span> y{' '}
              <span className="font-mono text-slate-400">workflow</span> sobre el repositorio compilador.
            </p>
          </div>

          {errorText && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-300"
            >
              {errorText}
            </div>
          )}

          {verifiedInfo && (
            <div className="flex items-center gap-2 rounded-lg border border-[#A3E635]/40 bg-[#A3E635]/10 px-3.5 py-2.5 text-xs text-[#A3E635]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{verifiedInfo}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            {initialConfig ? (
              <button
                type="button"
                onClick={() => {
                  onDisconnect();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-rose-500/50 hover:text-rose-300 transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Desconectar</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isVerifying}
                className="rounded-lg bg-[#00E5FF] px-5 py-2 text-xs font-semibold text-[#041019] hover:bg-[#4FF0FF] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {isVerifying ? 'Verificando...' : 'Verificar y guardar'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

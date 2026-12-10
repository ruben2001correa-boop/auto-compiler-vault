import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  HardDriveDownload,
  KeyRound,
  RefreshCw,
  Server,
  ShieldAlert,
  Trash2,
  Upload,
  UserCheck,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  DesktopWin7BrowserInfo,
  GitHubEngineConfig,
} from '../types/builder';
import {
  authenticateAndVerifyGitHub,
  GitHubNetworkError,
  isCapacitorNativeEnvironment,
  loadGitHubSessionProfile,
  sanitizeGitHubEngineConfig,
  saveGitHubConfig,
  type GitHubAuthVerificationResult,
  type GitHubSessionProfile,
  type GitHubTransportKind,
} from '../utils/githubCompiler';
import { saveCompiledFile } from '../utils/universalFileSaver';
import {
  detectClientWin7Environment,
  detectInstalledWin7Browsers,
  downloadWin7BrowserBatchLauncher,
  launchInWin7ModernBrowser,
  loadSavedWin7BrowserPath,
  resolveSafeLaunchUrl,
  saveWin7BrowserPath,
} from '../utils/win7BrowserLauncher';

interface GitHubConfigModalProps {
  isOpen: boolean;
  initialConfig: GitHubEngineConfig | null;
  onClose: () => void;
  onSave: (config: GitHubEngineConfig) => void;
  onDisconnect: () => void;
}

type ModalErrorKind = 'network_tls' | 'credentials' | 'validation' | null;

const TRANSPORT_LABELS: Record<
  GitHubTransportKind | 'offline_saved',
  string
> = {
  browser_fetch: 'Navegador directo',
  electron_node_https: 'Puente Node HTTPS (.exe)',
  local_node_proxy: 'Puente Node Local (/api/github-proxy)',
  offline_saved: 'Guardado local (sin verificar en línea)',
};

const GITHUB_PAT_CREATE_URL =
  'https://github.com/settings/tokens/new?scopes=repo,workflow&description=AutoBuilder%20Studio';

function parseImportedCredentialsText(rawText: string): Partial<GitHubEngineConfig> | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  try {
    const parsed = JSON.parse(trimmed) as
      | Partial<GitHubEngineConfig>
      | { config?: Partial<GitHubEngineConfig>; githubConfig?: Partial<GitHubEngineConfig> };
    if (parsed && typeof parsed === 'object') {
      const target =
        ('config' in parsed && parsed.config) ||
        ('githubConfig' in parsed && parsed.githubConfig) ||
        (parsed as Partial<GitHubEngineConfig>);
      const cleaned = sanitizeGitHubEngineConfig(target ?? {});
      if (cleaned.token || cleaned.owner || cleaned.repo) {
        return cleaned;
      }
    }
  } catch {
    // Fallback to plain-text parsing below
  }

  let owner = '';
  let repo = '';
  let token = '';

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const kvMatch = /^(owner|usuario|user|repo|repositorio|repository|token|pat)\s*[:=]\s*(.+)$/i.exec(
      line
    );
    if (kvMatch) {
      const key = kvMatch[1].toLowerCase();
      const val = kvMatch[2].trim();
      if (key === 'owner' || key === 'usuario' || key === 'user') owner = val;
      else if (key.startsWith('repo')) repo = val;
      else token = val;
      continue;
    }

    if (/^(?:bearer\s+|token\s+)?(?:gh[pousr]_[A-Za-z0-9_]{10,}|github_pat_[A-Za-z0-9_]{15,})/i.test(line)) {
      token = line;
    } else if (/github\.com\/[^/\s]+\/[^/\s]+/i.test(line) || /^[^/\s]+\/[^/\s]+$/.test(line)) {
      repo = line;
    }
  }

  const cleaned = sanitizeGitHubEngineConfig({ owner, repo, token });
  if (!cleaned.token && !cleaned.owner && !cleaned.repo) {
    return null;
  }
  return cleaned;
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
  const [verifyingStage, setVerifyingStage] = useState<string>('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<ModalErrorKind>(null);
  const [verifiedInfo, setVerifiedInfo] = useState<string | null>(null);
  const [partialAuthResult, setPartialAuthResult] =
    useState<GitHubAuthVerificationResult | null>(null);
  const [sessionProfile, setSessionProfile] =
    useState<GitHubSessionProfile | null>(() => loadGitHubSessionProfile());

  const [envInfo] = useState(() => detectClientWin7Environment());
  const [showWin7Panel, setShowWin7Panel] = useState(() => {
    const info = detectClientWin7Environment();
    return info.isWindows7 || info.hasLegacyTlsRisk;
  });
  const [detectedBrowsers, setDetectedBrowsers] = useState<
    DesktopWin7BrowserInfo[]
  >([]);
  const [customBrowserPath, setCustomBrowserPath] = useState(() =>
    loadSavedWin7BrowserPath()
  );
  const [browserActionStatus, setBrowserActionStatus] = useState<string | null>(
    null
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Respaldo rápido Exportar / Importar credenciales
  const [showBackupPanel, setShowBackupPanel] = useState(false);
  const [importPasteText, setImportPasteText] = useState('');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);

  const activeAbortRef = useRef<AbortController | null>(null);
  const isCapacitorNative = isCapacitorNativeEnvironment();
  const canTryLocalProxy =
    !isCapacitorNative &&
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' ||
      window.location.protocol === 'https:');

  useEffect(() => {
    if (!isOpen) {
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
      return;
    }

    setOwner(initialConfig?.owner ?? '');
    setRepo(initialConfig?.repo || 'auto-compiler-vault');
    setToken(initialConfig?.token ?? '');
    setSessionProfile(loadGitHubSessionProfile());
    setErrorText(null);
    setErrorKind(null);
    setVerifiedInfo(null);
    setPartialAuthResult(null);
    setBackupStatus(null);
    setIsVerifying(false);
    setVerifyingStage('');

    let cancelled = false;
    void detectInstalledWin7Browsers().then((res) => {
      if (!cancelled) {
        setDetectedBrowsers(res.browsers);
      }
    });
    return () => {
      cancelled = true;
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
    };
  }, [isOpen, initialConfig]);

  if (!isOpen) return null;

  const applyTrimmedFields = (fallbackDefaultRepo = false): GitHubEngineConfig => {
    const cleaned = sanitizeGitHubEngineConfig({ owner, repo, token });
    const nextRepo =
      cleaned.repo || (fallbackDefaultRepo ? 'auto-compiler-vault' : '');
    setOwner(cleaned.owner);
    setRepo(nextRepo);
    setToken(cleaned.token);
    return {
      owner: cleaned.owner,
      repo: nextRepo,
      token: cleaned.token,
    };
  };

  const handleCancelVerification = () => {
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
    setIsVerifying(false);
    setVerifyingStage('');
    setErrorKind('network_tls');
    setErrorText(
      'Verificación cancelada manualmente. Puedes reintentar, probar el respaldo o guardar credenciales sin verificar en línea.'
    );
  };

  const executeAuthVerification = async (
    preferredTransport: 'auto' | 'local_node_proxy' | 'electron_node_https' = 'auto'
  ) => {
    setErrorText(null);
    setErrorKind(null);
    setVerifiedInfo(null);
    setPartialAuthResult(null);

    const trimmed = applyTrimmedFields(true);
    if (!trimmed.token) {
      setErrorKind('validation');
      setErrorText(
        'Ingresa tu GitHub Personal Access Token (PAT) para iniciar sesión. Si dejas el usuario vacío, lo detectaremos automáticamente desde tu token.'
      );
      return;
    }

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    // Watchdog anti-bloqueo: garantiza que el botón jamás quede congelado
    const watchdogTimer = window.setTimeout(() => {
      controller.abort();
    }, 28_000);

    setIsVerifying(true);
    setVerifyingStage(
      preferredTransport === 'local_node_proxy'
        ? 'Conectando mediante puente Node Local (/api/github-proxy)...'
        : envInfo.hasDesktopGitHubBridge && envInfo.isWindows7
        ? 'Conectando mediante puente Node HTTPS (.exe)...'
        : 'Autenticando cuenta y verificando repositorio en GitHub API...'
    );

    try {
      const result = await authenticateAndVerifyGitHub(trimmed, {
        preferredTransport,
        signal: controller.signal,
      });

      setOwner(result.config.owner);
      setRepo(result.config.repo);
      setToken(result.config.token);
      setSessionProfile(result.profile);

      const transportNote =
        TRANSPORT_LABELS[result.profile.transportUsed] ||
        result.profile.transportUsed;

      if (result.repoStatus === 'verified') {
        saveGitHubConfig(result.config, result.profile);
        setVerifiedInfo(
          `Sesión iniciada como @${result.profile.login} · Repo ${result.repoFullName} (${result.defaultBranch}) · Vía ${transportNote}.`
        );
        onSave(result.config);
        onClose();
        return;
      }

      // PAT válido (usuario autenticado), pero el repo aún no existe o falta permiso push
      setPartialAuthResult(result);
      setErrorKind('credentials');
      setErrorText(
        result.warningMessage ??
          `Sesión iniciada como @${result.profile.login}, revisa el nombre o permisos del repositorio "${result.config.owner}/${result.config.repo}".`
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorKind('network_tls');
        setErrorText(
          'La conexión tardó demasiado o fue cancelada antes de completar la respuesta. En Windows 7 / .exe prueba el respaldo, Supermium/r3dfox o guarda las credenciales localmente sin verificar.'
        );
        setShowWin7Panel(true);
        return;
      }

      const rawMessage =
        err instanceof Error
          ? err.message
          : 'No se pudo verificar el token o el repositorio en GitHub.';
      const isNetworkOrTls =
        err instanceof GitHubNetworkError ||
        /failed to fetch|load failed|networkerror|err_cert|err_ssl|tls|certificado|tiempo de espera/i.test(
          rawMessage
        );

      if (isNetworkOrTls) {
        setErrorKind('network_tls');
        setShowWin7Panel(true);
      } else {
        setErrorKind('credentials');
      }
      setErrorText(rawMessage);
    } finally {
      window.clearTimeout(watchdogTimer);
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      setIsVerifying(false);
      setVerifyingStage('');
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await executeAuthVerification('auto');
  };

  const handleSavePartialAuth = () => {
    if (!partialAuthResult) return;
    saveGitHubConfig(partialAuthResult.config, partialAuthResult.profile);
    setSessionProfile(partialAuthResult.profile);
    onSave(partialAuthResult.config);
    onClose();
  };

  const handleSaveOfflineWithoutCheck = () => {
    const cleaned = applyTrimmedFields(true);
    if (!cleaned.token) {
      setErrorKind('validation');
      setErrorText(
        'Ingresa al menos tu GitHub Token (PAT) antes de guardar credenciales localmente.'
      );
      return;
    }
    const fallbackOwner = cleaned.owner || 'pendiente-usuario';
    const finalConfig: GitHubEngineConfig = {
      owner: fallbackOwner,
      repo: cleaned.repo || 'auto-compiler-vault',
      token: cleaned.token,
    };
    const offlineProfile: GitHubSessionProfile = {
      login: fallbackOwner,
      name: null,
      avatarUrl: null,
      scopes: [],
      hasRepoScope: true,
      hasWorkflowScope: true,
      transportUsed: 'offline_saved',
      verifiedAt: new Date().toISOString(),
      offlineSaved: true,
    };
    saveGitHubConfig(finalConfig, offlineProfile);
    setSessionProfile(offlineProfile);
    onSave(finalConfig);
    onClose();
  };

  const handleLaunchBrowser = async (
    browserId: 'supermium' | 'r3dfox' | 'custom',
    customTargetUrl?: string
  ) => {
    setBrowserActionStatus(null);
    if (customBrowserPath.trim()) {
      saveWin7BrowserPath(customBrowserPath);
    }
    const result = await launchInWin7ModernBrowser({
      browserId,
      customPath: browserId === 'custom' ? customBrowserPath : undefined,
      targetUrl: customTargetUrl,
    });
    setBrowserActionStatus(result.message);
  };

  const handleDownloadBatchLauncher = () => {
    if (customBrowserPath.trim()) {
      saveWin7BrowserPath(customBrowserPath);
    }
    const fileName = downloadWin7BrowserBatchLauncher({
      customPath: customBrowserPath,
    });
    setBrowserActionStatus(
      `Se descargó "${fileName}". Ejecútalo en tu Windows 7 para abrir AutoBuilder Studio directamente en Supermium o r3dfox.`
    );
  };

  const handleCopyCurrentUrl = async () => {
    const targetUrl = resolveSafeLaunchUrl();
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedUrl(true);
      setBrowserActionStatus(
        `URL copiada (${targetUrl}). Pégala en Supermium o r3dfox.`
      );
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setBrowserActionStatus(
        `Copia manualmente esta URL en Supermium o r3dfox: ${targetUrl}`
      );
    }
  };

  const buildBackupJsonString = (): string | null => {
    const cleaned = applyTrimmedFields(true);
    if (!cleaned.owner && !cleaned.token) {
      setBackupStatus(
        'Completa al menos el usuario o el token PAT antes de exportar el respaldo.'
      );
      return null;
    }
    return JSON.stringify(
      {
        app: 'AutoBuilder Studio - Marea Mutante Estudio',
        exportedAt: new Date().toISOString(),
        owner: cleaned.owner,
        repo: cleaned.repo || 'auto-compiler-vault',
        token: cleaned.token,
      },
      null,
      2
    );
  };

  const handleExportCredentialsJson = async () => {
    const jsonPayload = buildBackupJsonString();
    if (!jsonPayload) return;
    try {
      const fileName = 'autobuilder-motor-github.json';
      const blob = new Blob([jsonPayload], { type: 'application/json' });
      const record = await saveCompiledFile({
        blob,
        fileName,
        mimeType: 'application/json',
        dialogTitle: 'Exportar credenciales del Motor GitHub (.json)',
      });
      setBackupStatus(
        record.status === 'saved'
          ? `Respaldo exportado en ${record.savedPathLabel} (${record.fileName}).`
          : 'Se generó el respaldo; confirma o descarga si tu navegador lo solicita.'
      );
    } catch (err) {
      setBackupStatus(
        err instanceof Error
          ? `No se pudo exportar el archivo: ${err.message}`
          : 'No se pudo exportar el archivo .json.'
      );
    }
  };

  const handleCopyBackupJson = async () => {
    const jsonPayload = buildBackupJsonString();
    if (!jsonPayload) return;
    try {
      await navigator.clipboard.writeText(jsonPayload);
      setBackupStatus(
        'Configuración JSON copiada al portapapeles. Pégala en tu APK, navegador o .exe Win7.'
      );
    } catch {
      setImportPasteText(jsonPayload);
      setBackupStatus(
        'El portapapeles no está disponible; dejamos el JSON abajo para copiarlo manualmente.'
      );
    }
  };

  const applyImportedText = (rawText: string, sourceLabel: string) => {
    const imported = parseImportedCredentialsText(rawText);
    if (!imported) {
      setBackupStatus(
        `No se detectaron credenciales válidas en ${sourceLabel}. Usa un JSON con {"owner","repo","token"} o pega líneas con usuario, repo y token ghp_...`
      );
      return;
    }
    if (imported.owner) setOwner(imported.owner);
    if (imported.repo) setRepo(imported.repo);
    if (imported.token) setToken(imported.token);
    setErrorText(null);
    setErrorKind(null);
    setBackupStatus(
      `Credenciales cargadas desde ${sourceLabel}${
        imported.owner ? ` (@${imported.owner})` : ''
      }. Pulsa "Iniciar sesión y guardar" para conectar.`
    );
  };

  const handleImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      applyImportedText(text, `archivo "${file.name}"`);
    } catch {
      setBackupStatus(`No se pudo leer el archivo "${file.name}".`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="github-modal-title"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-slate-700/80 bg-[#0F1623] p-5 sm:p-7 space-y-5 neon-glow-cyan">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-[#00E5FF]">
              <KeyRound className="h-4 w-4 shrink-0" />
              <h2
                id="github-modal-title"
                className="font-display text-base sm:text-lg font-semibold text-slate-50 leading-snug"
              >
                Iniciar sesión / Conectar Motor GitHub
              </h2>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Sin dominio propio: conecta directamente con{' '}
              <span className="font-mono text-slate-200">api.github.com</span> y
              tu repositorio compilador (ej.{' '}
              <span className="font-mono text-slate-200">auto-compiler-vault</span>)
              en Web, <span className="font-mono text-slate-200">.exe</span> Win7 y
              APK Android.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {sessionProfile && initialConfig && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A3E635]/35 bg-[#A3E635]/10 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-[#D9F99D]">
              <UserCheck className="h-4 w-4 text-[#A3E635] shrink-0" />
              <span className="truncate">
                Sesión activa: <strong className="font-mono">@{sessionProfile.login}</strong>
                {sessionProfile.offlineSaved ? ' (guardado offline)' : ''}
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#A3E635]/90">
              {TRANSPORT_LABELS[sessionProfile.transportUsed] || 'Conectado'}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="gh-owner"
                className="block text-xs font-medium text-slate-300"
              >
                Usuario de GitHub (opcional si usas PAT)
              </label>
              <input
                id="gh-owner"
                type="text"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                onBlur={() => applyTrimmedFields(false)}
                placeholder="tu-usuario (auto desde PAT)"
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
                onBlur={() => applyTrimmedFields(true)}
                placeholder="auto-compiler-vault"
                className="w-full rounded-lg border border-slate-700 bg-[#080C14] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#00E5FF] focus:outline-none font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="gh-token"
                className="block text-xs font-medium text-slate-300"
              >
                GitHub Personal Access Token (PAT)
              </label>
              <a
                href={GITHUB_PAT_CREATE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#00E5FF] hover:underline"
              >
                <span>Crear token en GitHub</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            </div>
            <div className="relative">
              <input
                id="gh-token"
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                onBlur={() => applyTrimmedFields(false)}
                placeholder="ghp_... o github_pat_..."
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
            <p className="text-xs text-slate-500 leading-relaxed">
              Requiere scopes{' '}
              <span className="font-mono text-slate-400">repo</span> y{' '}
              <span className="font-mono text-slate-400">workflow</span>. Se
              limpian espacios y prefijos (<span className="font-mono">Bearer</span>)
              automáticamente.
            </p>
          </div>

          {isVerifying && verifyingStage && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#00E5FF]/40 bg-[#00E5FF]/10 px-3.5 py-2.5 text-xs text-[#7CF2FF]">
              <span>{verifyingStage}</span>
              <button
                type="button"
                onClick={handleCancelVerification}
                className="font-semibold underline hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}

          {errorText && (
            <div
              role="alert"
              className={`rounded-lg border px-3.5 py-3 text-xs space-y-2 ${
                errorKind === 'network_tls'
                  ? 'border-amber-500/45 bg-amber-950/25 text-amber-200'
                  : 'border-rose-500/40 bg-rose-950/30 text-rose-300'
              }`}
            >
              <div className="flex items-start gap-2 font-semibold">
                {errorKind === 'network_tls' ? (
                  <>
                    <WifiOff className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      Diagnóstico: Fallo de entorno de red / TLS / certificados (no es falta de dominio)
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>
                      {partialAuthResult
                        ? `Token válido (@${partialAuthResult.profile.login}) · Revisar repositorio`
                        : errorKind === 'credentials'
                        ? 'Diagnóstico: Error de credenciales, permisos (repo / workflow) o repositorio'
                        : 'Faltan datos requeridos'}
                    </span>
                  </>
                )}
              </div>

              <p className="leading-relaxed opacity-95 break-words">{errorText}</p>

              {partialAuthResult && (
                <div className="pt-1.5 flex flex-wrap items-center gap-2 border-t border-rose-500/25">
                  <button
                    type="button"
                    onClick={handleSavePartialAuth}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#00E5FF] px-3 py-1.5 text-[11px] font-semibold text-[#041019] hover:bg-[#52F0FF] transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Guardar sesión de @{partialAuthResult.profile.login}</span>
                  </button>
                  <a
                    href={`https://github.com/new?name=${encodeURIComponent(
                      partialAuthResult.config.repo
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-600 bg-[#080C14] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#00E5FF]/60"
                  >
                    <span>Crear repo en GitHub</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>
              )}

              {errorKind === 'network_tls' && (
                <div className="pt-2 space-y-2 border-t border-amber-500/25">
                  <p className="text-[11px] text-amber-200/90">
                    La app opera sin dominio propio; puedes reintentar, forzar el puente Node local o guardar tu sesión offline sin bloquear el flujo:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isVerifying}
                      onClick={() => void executeAuthVerification('auto')}
                      className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/50 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                      <span>Reintentar</span>
                    </button>

                    {canTryLocalProxy && (
                      <button
                        type="button"
                        disabled={isVerifying}
                        onClick={() =>
                          void executeAuthVerification('local_node_proxy')
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#00E5FF]/50 bg-[#00E5FF]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#7CF2FF] hover:bg-[#00E5FF]/25 disabled:opacity-50 cursor-pointer"
                      >
                        <Server className="h-3.5 w-3.5 shrink-0" />
                        <span>Probar vía Proxy Local</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleSaveOfflineWithoutCheck}
                      className="inline-flex items-center gap-1.5 rounded-md border border-lime-400/50 bg-lime-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-lime-200 hover:bg-lime-500/25 cursor-pointer"
                    >
                      <HardDriveDownload className="h-3.5 w-3.5 shrink-0" />
                      <span>Guardar sin verificar</span>
                    </button>

                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-600 bg-[#080C14] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-slate-400 cursor-pointer"
                    >
                      <span>Seguir offline (.zip)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {verifiedInfo && (
            <div className="flex items-start gap-2 rounded-lg border border-[#A3E635]/40 bg-[#A3E635]/10 px-3.5 py-2.5 text-xs text-[#A3E635]">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="break-words">{verifiedInfo}</span>
            </div>
          )}

          {/* Respaldo rápido Exportar / Importar credenciales entre Web, APK y .exe */}
          <div className="rounded-lg border border-slate-800 bg-[#080C14]/80 px-3.5 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] text-slate-300 min-w-0">
                <FileJson className="h-3.5 w-3.5 text-[#00E5FF] shrink-0" />
                <span className="font-medium">
                  Respaldo rápido de credenciales (Web / APK / .exe)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowBackupPanel((prev) => !prev)}
                className="text-[11px] font-medium text-[#00E5FF] hover:underline cursor-pointer"
              >
                {showBackupPanel ? 'Ocultar respaldo' : 'Exportar / Importar'}
              </button>
            </div>

            {showBackupPanel && (
              <div className="space-y-3 pt-2 border-t border-slate-800/80 text-xs">
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Transfiere tu usuario, repositorio compilador y PAT sin volver a escribirlos entre el navegador, la APK y el ejecutable <span className="font-mono text-slate-200">.exe</span>.
                </p>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportCredentialsJson()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-[11px] font-medium text-slate-100 hover:border-[#00E5FF]/60 hover:text-[#00E5FF] transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    <span>Exportar .json</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyBackupJson()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-[11px] font-medium text-slate-100 hover:border-[#00E5FF]/60 hover:text-[#00E5FF] transition-colors cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0" />
                    <span>Copiar JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => importFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-[11px] font-medium text-slate-100 hover:border-[#A3E635]/60 hover:text-[#A3E635] transition-colors cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                    <span>Importar .json</span>
                  </button>
                  <input
                    ref={importFileInputRef}
                    type="file"
                    accept=".json,application/json,.txt"
                    onChange={(e) => void handleImportFileChange(e)}
                    className="hidden"
                  />
                </div>

                <div className="space-y-1.5">
                  <textarea
                    rows={3}
                    value={importPasteText}
                    onChange={(e) => setImportPasteText(e.target.value)}
                    placeholder='Pega aquí el respaldo JSON {"owner":"...","repo":"auto-compiler-vault","token":"ghp_..."} o texto con tu token...'
                    aria-label="Pegar respaldo de credenciales del motor"
                    className="w-full rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-2 text-[11px] font-mono text-slate-200 placeholder:text-slate-600 focus:border-[#00E5FF] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={!importPasteText.trim()}
                      onClick={() =>
                        applyImportedText(importPasteText, 'texto pegado')
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#A3E635]/60 hover:text-[#A3E635] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5 shrink-0" />
                      <span>Aplicar texto pegado</span>
                    </button>
                    {importPasteText && (
                      <button
                        type="button"
                        onClick={() => setImportPasteText('')}
                        className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Limpiar
                      </button>
                    )}
                  </div>
                </div>

                {backupStatus && (
                  <p className="text-[11px] text-[#A3E635] leading-relaxed">
                    {backupStatus}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Soporte Windows 7 y Navegadores Modernos Portados */}
          <div className="rounded-lg border border-slate-800 bg-[#080C14]/80 px-3.5 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-slate-400 min-w-0">
                Entorno:{' '}
                <span className="font-mono text-slate-200 break-words">
                  {envInfo.summaryLabel}
                </span>
                {envInfo.hasDesktopGitHubBridge && (
                  <span className="ml-1.5 font-mono text-[#A3E635]">
                    · Respaldo Node HTTPS activo
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowWin7Panel((prev) => !prev)}
                className="text-[11px] font-medium text-[#00E5FF] hover:underline text-left cursor-pointer"
              >
                {showWin7Panel
                  ? 'Ocultar opciones Win7'
                  : '¿Windows 7 o TLS? Abrir Supermium / r3dfox'}
              </button>
            </div>

            {showWin7Panel && (
              <div className="space-y-2.5 pt-2 border-t border-slate-800/80 text-xs">
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  No necesitas dominio propio para iniciar sesión ni compilar. Si el entorno o runtime de Windows 7 bloquea{' '}
                  <span className="font-mono text-slate-200">api.github.com</span>{' '}
                  por TLS o certificados antiguos del equipo, el{' '}
                  <span className="font-mono text-slate-200">.exe</span> prioriza el puente Node HTTPS o puedes abrir AutoBuilder Studio / GitHub en{' '}
                  <strong className="text-slate-200">Supermium</strong> o{' '}
                  <strong className="text-slate-200">r3dfox</strong>:
                </p>

                {detectedBrowsers.length > 0 && (
                  <p className="text-[11px] font-mono text-[#A3E635]">
                    Detectados en este equipo:{' '}
                    {detectedBrowsers.map((b) => b.label).join(', ')}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleLaunchBrowser('supermium')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-[11px] font-medium text-slate-100 hover:border-[#00E5FF]/60 hover:text-[#00E5FF] transition-colors cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>Abrir en Supermium</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleLaunchBrowser('r3dfox')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-[11px] font-medium text-slate-100 hover:border-amber-400/60 hover:text-amber-300 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>Abrir en r3dfox</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadBatchLauncher}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-[11px] font-medium text-slate-200 hover:border-slate-500 transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    <span>Descargar .bat</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyCurrentUrl()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-[11px] font-medium text-slate-200 hover:border-slate-500 transition-colors cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0" />
                    <span>{copiedUrl ? 'URL copiada' : 'Copiar URL'}</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={customBrowserPath}
                    onChange={(e) => setCustomBrowserPath(e.target.value)}
                    onBlur={() => saveWin7BrowserPath(customBrowserPath)}
                    placeholder="Ruta opcional .exe (ej. C:\Supermium\chrome.exe)"
                    aria-label="Ruta personalizada de Supermium o r3dfox"
                    className="flex-1 rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-[11px] font-mono text-slate-200 placeholder:text-slate-600 focus:border-[#00E5FF] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!customBrowserPath.trim()}
                    onClick={() => void handleLaunchBrowser('custom')}
                    className="rounded-lg border border-slate-700 bg-[#0F1623] px-3 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#00E5FF]/60 hover:text-[#00E5FF] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Lanzar ruta
                  </button>
                </div>

                {browserActionStatus && (
                  <p className="text-[11px] text-slate-300 leading-relaxed break-words">
                    {browserActionStatus}
                  </p>
                )}
              </div>
            )}
          </div>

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
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>Cerrar sesión</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex flex-wrap items-center gap-2.5">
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
                className="rounded-lg bg-[#00E5FF] px-4 sm:px-5 py-2 text-xs font-semibold text-[#041019] hover:bg-[#4FF0FF] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isVerifying ? 'Conectando...' : 'Iniciar sesión y guardar'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

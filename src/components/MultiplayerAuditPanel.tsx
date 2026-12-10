import { useState } from 'react';
import {
  Globe,
  Radio,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  SearchCheck,
  WifiOff,
  LockKeyhole,
  Wrench,
} from 'lucide-react';
import type {
  MultiplayerAuditConfig,
  MultiplayerTransportMode,
  ProjectAnalysis,
  SignalingCandidateProposal,
} from '../types/builder';
import {
  auditPublicGameUrl,
  buildDefaultSignalingProposals,
  computeMultiplayerPatchPlan,
  verifySignalingOrP2pUrl,
} from '../utils/networkAuditor';

interface MultiplayerAuditPanelProps {
  analysis: ProjectAnalysis | null;
  config: MultiplayerAuditConfig;
  hasAndroidTarget: boolean;
  isDisabled: boolean;
  onChange: (
    updater: (prev: MultiplayerAuditConfig) => MultiplayerAuditConfig
  ) => void;
  onOpenApprovalModal: () => void;
}

const MODE_LABELS: Record<MultiplayerTransportMode, string> = {
  'webrtc-peerjs': 'WebRTC / PeerJS (P2P)',
  'json-websocket': 'JSON / WebSocket ligero',
  'single-player-local': 'Un Jugador (Local)',
};

export function MultiplayerAuditPanel({
  analysis,
  config,
  hasAndroidTarget,
  isDisabled,
  onChange,
  onOpenApprovalModal,
}: MultiplayerAuditPanelProps) {
  const [isAuditingUrl, setIsAuditingUrl] = useState(false);
  const [isVerifyingEndpoint, setIsVerifyingEndpoint] = useState(false);

  const handleToggleEnabled = () => {
    onChange((prev) => ({
      ...prev,
      enabled: !prev.enabled,
      approvedForBuild: false,
      approvedAt: null,
    }));
  };

  const handleAuditPublicUrl = async () => {
    const raw = config.publicUrlInput.trim();
    if (!raw) return;

    setIsAuditingUrl(true);
    try {
      const auditResult = await auditPublicGameUrl(raw);
      const refreshedProposals = buildDefaultSignalingProposals(auditResult);

      onChange((prev) => {
        const currentProposalStillExists = refreshedProposals.find(
          (p) => p.mode === prev.selectedMode
        );
        const nextUrl =
          prev.selectedMode === 'single-player-local'
            ? ''
            : prev.selectedMode === 'json-websocket' &&
              auditResult.subpathChecks.some((s) => s.kind === 'json-api')
            ? refreshedProposals.find((p) => p.mode === 'json-websocket')?.url ||
              prev.proposedSignalingUrl
            : prev.proposedSignalingUrl || currentProposalStillExists?.url || '';

        return {
          ...prev,
          publicUrlAudit: auditResult,
          proposals: refreshedProposals,
          proposedSignalingUrl: nextUrl,
          approvedForBuild: false,
          approvedAt: null,
        };
      });
    } finally {
      setIsAuditingUrl(false);
    }
  };

  const handleSelectMode = (proposal: SignalingCandidateProposal) => {
    onChange((prev) => ({
      ...prev,
      selectedMode: proposal.mode,
      proposedSignalingUrl:
        proposal.mode === 'single-player-local' ? '' : proposal.url,
      selectedProposalVerification: proposal,
      approvedForBuild: false,
      approvedAt: null,
    }));
  };

  const handleVerifySignaling = async () => {
    setIsVerifyingEndpoint(true);
    try {
      const check = await verifySignalingOrP2pUrl(
        config.proposedSignalingUrl,
        config.selectedMode
      );

      onChange((prev) => {
        const updatedProposals = prev.proposals.map((p) =>
          p.mode === prev.selectedMode
            ? {
                ...p,
                url:
                  prev.selectedMode === 'single-player-local'
                    ? ''
                    : prev.proposedSignalingUrl.trim(),
                verificationStatus: check.verified
                  ? ('verified' as const)
                  : ('failed' as const),
                verificationDetail: check.detail,
                verifiedFormat: check.format,
              }
            : p
        );
        const activeProposal =
          updatedProposals.find((p) => p.mode === prev.selectedMode) ?? null;

        return {
          ...prev,
          proposals: updatedProposals,
          selectedProposalVerification: activeProposal,
          approvedForBuild: false,
          approvedAt: null,
        };
      });
    } finally {
      setIsVerifyingEndpoint(false);
    }
  };

  const activeProposal =
    config.proposals.find((p) => p.mode === config.selectedMode) ??
    config.selectedProposalVerification;

  const strictPlan = computeMultiplayerPatchPlan(analysis, config);

  return (
    <section
      id="auditoria-red"
      aria-label="Reglas de Conexión Multijugador y URL"
      className="rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Globe className="h-4 w-4 text-[#00E5FF] shrink-0" />
            <h2 className="font-display text-lg font-semibold text-slate-50">
              Conexión Multijugador y Auditoría de URL
            </h2>
            <span className="rounded border border-[#A3E635]/40 bg-[#A3E635]/10 px-2 py-0.5 text-[11px] font-mono text-[#A3E635]">
              Sin TITÁN · Sin servidor pesado
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Audita la URL pública para evitar <span className="font-mono text-slate-300">JSON.parse()</span> sobre HTML, propone señalización ligera o WebRTC P2P y exige aprobación explícita antes del APK.
          </p>
        </div>

        <button
          type="button"
          disabled={isDisabled}
          onClick={handleToggleEnabled}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${
            config.enabled
              ? 'border-[#00E5FF]/60 bg-[#00E5FF]/15 text-[#00E5FF]'
              : 'border-slate-700 bg-[#090D16] text-slate-300 hover:border-[#00E5FF]/50 hover:text-[#00E5FF]'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>
            {config.enabled ? 'Auditoría de red activa' : 'Activar auditoría de red'}
          </span>
        </button>
      </div>

      {!config.enabled ? (
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-xs text-slate-400 leading-relaxed">
            No se detectaron señales obligatorias de multijugador en el paquete, pero puedes activar esta auditoría en cualquier momento si tu juego consulta URLs públicas, salas WebRTC o JSON.
          </p>
          <button
            type="button"
            disabled={isDisabled}
            onClick={handleToggleEnabled}
            className="rounded-lg border border-[#00E5FF]/50 bg-[#00E5FF]/10 px-3 py-1.5 text-xs font-semibold text-[#00E5FF] hover:bg-[#00E5FF]/20 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Configurar URL / P2P
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* ZIP Scan Summary */}
          {(config.detectedUrlsInZip.length > 0 ||
            config.detectedTitanRefs.length > 0 ||
            config.hasMultiplayerSignalsInZip ||
            config.hasUnsafeJsonParseInZip) && (
            <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-2.5">
              <p className="text-xs font-semibold text-slate-200">
                Detección automática en archivos del .zip
              </p>

              {config.detectedTitanRefs.length > 0 && (
                <div className="rounded border border-amber-500/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Se detectaron referencias a TITÁN en: <span className="font-mono">{config.detectedTitanRefs.join(', ')}</span>. Al aprobar, AutoBuilder limpia dependencias TITÁN de <span className="font-mono">package.json</span> y aplica red ligera P2P/Local.
                  </span>
                </div>
              )}

              {config.hasUnsafeJsonParseInZip && (
                <div className="rounded border border-amber-500/35 bg-amber-950/15 px-3 py-2 text-xs text-amber-200/90 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    El código usa <span className="font-mono">JSON.parse()</span> o <span className="font-mono">res.json()</span>. El guardia cliente validará <span className="font-mono">Content-Type</span> antes de parsear para evitar errores si una URL responde HTML.
                  </span>
                </div>
              )}

              {config.detectedUrlsInZip.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-slate-400">
                    URLs encontradas en el ZIP (pulsa una para auditarla):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {config.detectedUrlsInZip.map((url) => (
                      <button
                        key={url}
                        type="button"
                        disabled={isDisabled}
                        onClick={() =>
                          onChange((prev) => ({
                            ...prev,
                            publicUrlInput: url,
                            publicUrlAudit: null,
                            approvedForBuild: false,
                            approvedAt: null,
                          }))
                        }
                        className="rounded border border-slate-700 bg-[#0F1623] px-2.5 py-1 text-[11px] font-mono text-[#00E5FF] hover:border-[#00E5FF]/60 transition-colors cursor-pointer break-all text-left"
                      >
                        {url}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Rule 1: Audit Public Game URL */}
          <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="public-game-url-input"
                className="text-xs font-semibold text-slate-200"
              >
                1. Auditoría automática de la URL pública del juego
              </label>
              <span className="text-[11px] font-mono text-slate-400">
                Verifica HTTP + Content-Type + cuerpo
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="public-game-url-input"
                type="url"
                value={config.publicUrlInput}
                disabled={isDisabled || isAuditingUrl}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    publicUrlInput: e.target.value,
                    publicUrlAudit: null,
                    approvedForBuild: false,
                    approvedAt: null,
                  }))
                }
                placeholder="https://tu-juego-publico.ejemplo.com"
                className="flex-1 rounded-lg border border-slate-700 bg-[#080C14] px-3.5 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:border-[#00E5FF] focus:outline-none disabled:opacity-60"
              />

              <button
                type="button"
                disabled={
                  isDisabled || isAuditingUrl || !config.publicUrlInput.trim()
                }
                onClick={() => void handleAuditPublicUrl()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#00E5FF]/60 bg-[#00E5FF]/15 px-4 py-2 text-xs font-semibold text-[#00E5FF] hover:bg-[#00E5FF]/25 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
              >
                {isAuditingUrl ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <SearchCheck className="h-3.5 w-3.5" />
                )}
                <span>
                  {isAuditingUrl ? 'Auditando URL...' : 'Auditar URL pública'}
                </span>
              </button>
            </div>

            {config.publicUrlAudit && (
              <div
                className={`rounded-lg border p-3.5 space-y-2 ${
                  config.publicUrlAudit.isValidMultiplayerEndpoint
                    ? 'border-[#A3E635]/45 bg-[#A3E635]/10'
                    : 'border-amber-500/45 bg-amber-950/20'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {config.publicUrlAudit.isValidMultiplayerEndpoint ? (
                      <CheckCircle2 className="h-4 w-4 text-[#A3E635] shrink-0" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                    )}
                    <span
                      className={
                        config.publicUrlAudit.isValidMultiplayerEndpoint
                          ? 'text-[#A3E635]'
                          : 'text-amber-200'
                      }
                    >
                      {config.publicUrlAudit.diagnosisLabel}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">
                    HTTP {config.publicUrlAudit.httpStatus ?? 'N/A'} ·{' '}
                    {config.publicUrlAudit.contentType || 'sin Content-Type'}
                  </span>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">
                  {config.publicUrlAudit.detail}
                </p>

                {config.publicUrlAudit.subpathChecks.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    {config.publicUrlAudit.subpathChecks.map((sub) => (
                      <div
                        key={sub.path}
                        className="rounded border border-slate-700/80 bg-[#080C14] px-2.5 py-1.5 text-[11px] font-mono flex items-center justify-between gap-2"
                      >
                        <span className="text-slate-300">{sub.path}</span>
                        <span
                          className={
                            sub.kind === 'json-api'
                              ? 'text-[#A3E635]'
                              : sub.kind === 'html-ui'
                              ? 'text-amber-300'
                              : 'text-slate-500'
                          }
                        >
                          {sub.kind === 'json-api'
                            ? 'JSON OK'
                            : sub.kind === 'html-ui'
                            ? 'HTML'
                            : sub.status ?? 'N/D'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Rule 2: Signaling or P2P URL Investigation & Verification */}
          <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#00E5FF] shrink-0" />
                <span className="text-xs font-semibold text-slate-200">
                  2. Canal de señalización ligera, WebRTC/PeerJS o modo local (0 TITÁN)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {config.proposals.map((proposal) => {
                const isSelected = config.selectedMode === proposal.mode;
                return (
                  <button
                    key={proposal.id}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleSelectMode(proposal)}
                    className={`rounded-lg border p-3.5 text-left space-y-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                      isSelected
                        ? 'border-[#00E5FF] bg-[#00E5FF]/10'
                        : 'border-slate-800 bg-[#080C14] hover:border-slate-700'
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold ${
                        isSelected ? 'text-[#00E5FF]' : 'text-slate-100'
                      }`}
                    >
                      {MODE_LABELS[proposal.mode]}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {proposal.description}
                    </p>
                    {proposal.url && (
                      <p className="text-[10px] font-mono text-slate-500 truncate">
                        {proposal.url}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            {config.selectedMode !== 'single-player-local' ? (
              <div className="space-y-2.5 pt-1">
                <label
                  htmlFor="signaling-url-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  URL específica de señalización / P2P (WebRTC / JSON / WSS)
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="signaling-url-input"
                    type="url"
                    value={config.proposedSignalingUrl}
                    disabled={isDisabled || isVerifyingEndpoint}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        proposedSignalingUrl: e.target.value,
                        approvedForBuild: false,
                        approvedAt: null,
                      }))
                    }
                    placeholder={
                      config.selectedMode === 'webrtc-peerjs'
                        ? 'https://0.peerjs.com'
                        : 'https://ntfy.sh/autobuilder-salas/json o wss://...'
                    }
                    className="flex-1 rounded-lg border border-slate-700 bg-[#080C14] px-3.5 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:border-[#00E5FF] focus:outline-none disabled:opacity-60"
                  />

                  <button
                    type="button"
                    disabled={
                      isDisabled ||
                      isVerifyingEndpoint ||
                      !config.proposedSignalingUrl.trim()
                    }
                    onClick={() => void handleVerifySignaling()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#A3E635]/60 bg-[#A3E635]/15 px-4 py-2 text-xs font-semibold text-[#A3E635] hover:bg-[#A3E635]/25 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isVerifyingEndpoint ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {isVerifyingEndpoint
                        ? 'Verificando en vivo...'
                        : 'Verificar endpoint en vivo'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded border border-[#A3E635]/40 bg-[#A3E635]/10 px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#A3E635]">
                <WifiOff className="h-4 w-4 shrink-0" />
                <span>
                  Modo <strong>Un Jugador (Local)</strong> seleccionado: no depende de servidores remotos y nunca fallará por red o HTML.
                </span>
              </div>
            )}

            {activeProposal && (
              <div
                className={`rounded border px-3 py-2 text-xs flex items-start gap-2 ${
                  activeProposal.verificationStatus === 'verified'
                    ? 'border-[#A3E635]/40 bg-[#A3E635]/10 text-[#A3E635]'
                    : activeProposal.verificationStatus === 'failed'
                    ? 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                    : 'border-slate-700 bg-[#080C14] text-slate-300'
                }`}
              >
                {activeProposal.verificationStatus === 'verified' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                ) : activeProposal.verificationStatus === 'failed' ? (
                  <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  {activeProposal.verifiedFormat && (
                    <p className="font-mono text-[11px] font-semibold">
                      Formato verificado: {activeProposal.verifiedFormat}
                    </p>
                  )}
                  <p className="leading-snug">{activeProposal.verificationDetail}</p>
                </div>
              </div>
            )}
          </div>

          {/* Strict-Necessity Inspection: Intact vs Needed */}
          <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-[#00E5FF] shrink-0" />
                <span className="text-xs font-semibold text-slate-200">
                  3. Regla de necesidad estricta (no toca lo que ya funciona)
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                {strictPlan.keptIntact.length} intacto(s) · {strictPlan.toCreateOrModify.length} ajuste(s)
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-800 bg-[#080C14] p-3 space-y-2">
                <p className="text-[11px] font-semibold text-[#A3E635]">
                  Lo que se deja intacto por ya estar listo
                </p>
                {strictPlan.keptIntact.length > 0 ? (
                  <ul className="space-y-1.5">
                    {strictPlan.keptIntact.map((item) => (
                      <li
                        key={item.id}
                        className="rounded border border-[#A3E635]/25 bg-[#A3E635]/5 px-2.5 py-1.5 text-[11px]"
                      >
                        <p className="font-mono text-slate-100 break-all">
                          <span className="text-[#A3E635] font-semibold">INTACTO: </span>
                          {item.target}
                        </p>
                        <p className="text-slate-400 mt-0.5 leading-snug">
                          {item.reason}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    No se detectaron módulos multijugador previos completos en el .zip.
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#080C14] p-3 space-y-2">
                <p className="text-[11px] font-semibold text-[#00E5FF]">
                  Solo lo necesario a crear o modificar al aprobar
                </p>
                {strictPlan.toCreateOrModify.length > 0 ? (
                  <ul className="space-y-1.5">
                    {strictPlan.toCreateOrModify.map((item) => (
                      <li
                        key={item.id}
                        className="rounded border border-[#00E5FF]/25 bg-[#00E5FF]/5 px-2.5 py-1.5 text-[11px]"
                      >
                        <p className="font-mono text-slate-100 break-all">
                          <span className="text-[#00E5FF] font-semibold">
                            {item.action === 'create' ? 'CREAR: ' : 'ACTUALIZAR: '}
                          </span>
                          {item.target}
                        </p>
                        <p className="text-slate-400 mt-0.5 leading-snug">
                          {item.reason}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-[#A3E635]">
                    No se crearán ni modificarán archivos adicionales; tu paquete ya cubre todo.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Rule 3 & 4: Mandatory Fallback & Explicit Approval Gate */}
          <div
            className={`rounded-lg border p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4 ${
              config.approvedForBuild
                ? 'border-[#A3E635]/50 bg-[#A3E635]/10'
                : 'border-amber-500/45 bg-amber-950/20'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <LockKeyhole
                  className={`h-4 w-4 shrink-0 ${
                    config.approvedForBuild ? 'text-[#A3E635]' : 'text-amber-400'
                  }`}
                />
                <span
                  className={
                    config.approvedForBuild ? 'text-[#A3E635]' : 'text-amber-200'
                  }
                >
                  {config.approvedForBuild
                    ? `Aprobación explícita confirmada (${config.approvedAt || 'lista'})`
                    : hasAndroidTarget
                    ? 'Aprobación explícita requerida antes de inyectar cambios y compilar APK'
                    : 'Pendiente de aprobación explícita para inyectar guardia de red'}
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {config.fallbackBehavior}
              </p>
            </div>

            <button
              type="button"
              disabled={isDisabled}
              onClick={onOpenApprovalModal}
              className={`rounded-lg px-4 py-2.5 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${
                config.approvedForBuild
                  ? 'border border-[#A3E635]/60 bg-[#090D16] text-[#A3E635] hover:bg-[#A3E635]/15'
                  : 'bg-[#00E5FF] text-[#041019] hover:bg-[#4FF0FF]'
              }`}
            >
              {config.approvedForBuild
                ? 'Revisar resumen aprobado'
                : 'Revisar resumen y aprobar'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

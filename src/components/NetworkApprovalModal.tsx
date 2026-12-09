import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  X,
  Rocket,
  WifiOff,
  Radio,
  Globe,
  Wrench,
} from 'lucide-react';
import type {
  MultiplayerAuditConfig,
  MultiplayerTransportMode,
  ProjectAnalysis,
} from '../types/builder';
import { computeMultiplayerPatchPlan } from '../utils/networkAuditor';

interface NetworkApprovalModalProps {
  isOpen: boolean;
  analysis: ProjectAnalysis | null;
  config: MultiplayerAuditConfig;
  pendingApkCompilation: boolean;
  onClose: () => void;
  onApprove: (launchApkBuild: boolean) => void;
}

const MODE_LABELS: Record<MultiplayerTransportMode, string> = {
  'webrtc-peerjs': 'WebRTC / PeerJS (P2P sin servidor pesado)',
  'json-websocket': 'JSON / WebSocket ligero',
  'single-player-local': 'Un Jugador (Local) — Sin red externa',
};

export function NetworkApprovalModal({
  isOpen,
  analysis,
  config,
  pendingApkCompilation,
  onClose,
  onApprove,
}: NetworkApprovalModalProps) {
  if (!isOpen) return null;

  const strictPlan = computeMultiplayerPatchPlan(analysis, config);

  const publicUrlText = config.publicUrlInput.trim() || 'Ninguna URL pública configurada';
  const publicDiagnosis = config.publicUrlAudit
    ? `${config.publicUrlAudit.diagnosisLabel} (HTTP ${config.publicUrlAudit.httpStatus ?? 'N/A'}, ${config.publicUrlAudit.contentType || 'sin Content-Type'})`
    : config.publicUrlInput.trim()
    ? 'URL aún no auditada en vivo — el guardia cliente bloqueará cualquier respuesta HTML antes de JSON.parse().'
    : 'Sin URL pública; el cliente operará únicamente con el canal elegido o modo local.';

  const signalingSummary =
    config.selectedMode === 'single-player-local'
      ? 'Sin endpoint remoto (100% Un Jugador Local)'
      : config.proposedSignalingUrl.trim() || 'Sin URL definida (caerá a Un Jugador Local)';

  const endpointVerified =
    config.selectedMode === 'single-player-local' ||
    config.selectedProposalVerification?.verificationStatus === 'verified';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="network-approval-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700/90 bg-[#0F1623] p-6 sm:p-7 space-y-5 neon-glow-cyan">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#00E5FF]">
              <ShieldCheck className="h-5 w-5 shrink-0" />
              <h2
                id="network-approval-title"
                className="font-display text-lg font-semibold text-slate-50"
              >
                Aprobación Previa de Red y Multijugador (Sin TITÁN)
              </h2>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Confirma explícitamente estos ajustes antes de aplicar solo los cambios necesarios ({strictPlan.toCreateOrModify.length} archivo(s) a crear/actualizar, {strictPlan.keptIntact.length} elemento(s) intacto(s)){pendingApkCompilation ? ' y lanzar la compilación del APK' : ''}.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar resumen de aprobación"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          {/* 1. Public URL & Diagnosis */}
          <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Globe className="h-4 w-4 text-[#00E5FF] shrink-0" />
              <span>1. URL pública auditada y diagnóstico</span>
            </div>
            <p className="text-xs font-mono text-[#00E5FF] break-all">
              {publicUrlText}
            </p>
            <p className="text-xs text-slate-300 leading-relaxed">
              {publicDiagnosis}
            </p>
          </div>

          {/* 2. Signaling / P2P mode */}
          <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Radio className="h-4 w-4 text-[#A3E635] shrink-0" />
                <span>2. Canal propuesto para señalización o P2P</span>
              </div>
              <span
                className={`rounded border px-2 py-0.5 text-[11px] font-mono ${
                  endpointVerified
                    ? 'border-[#A3E635]/50 bg-[#A3E635]/10 text-[#A3E635]'
                    : 'border-amber-500/50 bg-amber-950/30 text-amber-200'
                }`}
              >
                {endpointVerified
                  ? 'Verificado en vivo / Local'
                  : 'Sin verificación en vivo (usará fallback si falla)'}
              </span>
            </div>
            <p className="text-xs text-slate-200 font-semibold">
              Modo: {MODE_LABELS[config.selectedMode]}
            </p>
            <p className="text-xs font-mono text-slate-300 break-all">
              Endpoint: {signalingSummary}
            </p>
            <p className="text-[11px] text-[#A3E635]">
              100% libre de TITÁN y de servidores dedicados de pago (STUN público + limpieza automática de deps TITÁN en package.json).
            </p>
          </div>

          {/* 3. Mandatory Un Jugador (Local) Fallback */}
          <div className="rounded-lg border border-[#A3E635]/40 bg-[#A3E635]/10 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#A3E635]">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>3. Respaldo obligatorio a Un Jugador (Local)</span>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              {config.fallbackBehavior}
            </p>
            <ul className="text-[11px] text-slate-300 list-disc pl-5 space-y-0.5">
              <li>Valida Content-Type y descarta cualquier cuerpo HTML antes de ejecutar JSON.parse().</li>
              <li>Timeout máximo de 4.5 segundos por solicitud para no congelar la pantalla del APK.</li>
              <li>Cero alertas invasivas repetidas ni bloqueo del inicio en modo Un Jugador.</li>
            </ul>
          </div>

          {/* 4. Strict-Necessity Package Diff Plan */}
          <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Wrench className="h-4 w-4 text-[#00E5FF] shrink-0" />
              <span>4. Plan estricto en el paquete (respetando lo ya existente)</span>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-[#00E5FF]">
                Archivos o módulos que se crearán o modificarán
              </p>
              {strictPlan.toCreateOrModify.length > 0 ? (
                <ul className="space-y-1.5">
                  {strictPlan.toCreateOrModify.map((item) => (
                    <li
                      key={item.id}
                      className="rounded border border-[#00E5FF]/25 bg-[#080C14] px-3 py-2 text-[11px]"
                    >
                      <p className="font-mono text-slate-100 break-all">
                        <span className="text-[#00E5FF] font-semibold">
                          {item.action === 'create' ? 'CREAR ' : 'ACTUALIZAR '}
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
                <div className="rounded border border-[#A3E635]/40 bg-[#A3E635]/10 px-3 py-2 text-xs text-[#A3E635]">
                  No se requiere crear ni modificar archivos: el paquete ya cumple todo el flujo multijugador.
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-semibold text-[#A3E635]">
                Lo que se deja intacto por ya estar listo en el paquete
              </p>
              {strictPlan.keptIntact.length > 0 ? (
                <ul className="space-y-1.5">
                  {strictPlan.keptIntact.map((item) => (
                    <li
                      key={item.id}
                      className="rounded border border-slate-800 bg-[#080C14] px-3 py-2 text-[11px]"
                    >
                      <p className="font-mono text-slate-200 break-all">
                        <span className="text-[#A3E635] font-semibold">INTACTO </span>
                        {item.target}
                      </p>
                      <p className="text-slate-400 mt-0.5 leading-snug">
                        {item.reason}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Tus archivos fuente de juego permanecen intactos sin sobrescritura manual.
                </p>
              )}
            </div>
          </div>

          {!endpointVerified && config.selectedMode !== 'single-player-local' && (
            <div className="rounded-lg border border-amber-500/45 bg-amber-950/25 p-3 flex items-start gap-2 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                El endpoint de señalización aún no fue verificado en vivo en el panel anterior. Si decides aprobar ahora, el APK incluirá la protección de fallback automático a Un Jugador (Local) ante cualquier fallo.
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3 border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-[#090D16] px-4 py-2.5 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-slate-100 transition-colors cursor-pointer"
          >
            Cancelar y volver a editar
          </button>

          <button
            type="button"
            onClick={() => onApprove(pendingApkCompilation)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#00E5FF] px-5 py-2.5 text-xs font-bold text-[#041019] hover:bg-[#4FF0FF] transition-colors cursor-pointer"
          >
            {pendingApkCompilation ? (
              <Rocket className="h-4 w-4" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <span>
              {pendingApkCompilation
                ? strictPlan.toCreateOrModify.length === 0
                  ? 'Confirmar paquete intacto e iniciar APK'
                  : 'Aprobar cambios e iniciar compilación APK'
                : strictPlan.toCreateOrModify.length === 0
                ? 'Confirmar estado sin cambios'
                : 'Aprobar cambios para el paquete'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

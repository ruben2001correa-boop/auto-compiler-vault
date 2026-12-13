import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Cpu,
  Download,
  HardDrive,
  History,
  KeyRound,
  Package,
  Pencil,
  Play,
  Plug,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { createTitanCore } from '../titan/titanCore';
import type {
  TitanNeuronMode,
  TitanNeuronUsageSummary,
} from '../titan/titanNeuronModerator';
import type { TitanSkillManagerSummary } from '../titan/titanSkillPackageManager';
import type { McpHubSnapshot } from '../titan/localMcpHub';
import {
  TITAN_PERSONALITY_PRESETS,
  resolveTitanPersonality,
  type TitanPersonalityId,
} from '../titan/titanPersonalities';
import type {
  TitanCycleStageName,
  TitanCycleStageRecord,
  TitanDecisionHistorySnapshot,
  TitanDetailedVerificationReport,
  TitanFunctionId,
  TitanLabFollowUpResult,
  TitanLabReport,
  TitanPerformanceMetricsReport,
} from '../titan/titanTypes';

const ORDERED_STAGES: TitanCycleStageName[] = [
  'Comprender',
  'Planificar',
  'Ejecutar',
  'Verificar',
  'Entregar',
];

const FUNCTION_DISPLAY_ES: Record<TitanFunctionId, string> = {
  one_pice: 'One Pice',
  crear_imagenes: 'Crea imágenes',
  crear_musica: 'Crear música',
  canvas: 'Canvas',
};

function formatEvolutionStatusEs(status: string): string {
  switch (status) {
    case 'initial':
      return 'Guardada';
    case 'modified':
      return 'Actualizada';
    case 'contradicted':
      return 'Contradicción';
    default:
      return status;
  }
}

function formatSeverityEs(severity: string): string {
  switch (severity) {
    case 'high':
      return 'Alta';
    case 'medium':
      return 'Media';
    case 'low':
      return 'Baja';
    default:
      return severity;
  }
}

function formatPatternTitleEs(patternKey: string, functionId?: TitanFunctionId): string {
  if (functionId && FUNCTION_DISPLAY_ES[functionId]) {
    const suffix = patternKey.includes(':') ? patternKey.split(':').slice(1).join(' · ') : '';
    return suffix
      ? `${FUNCTION_DISPLAY_ES[functionId]} · ${suffix.replace(/[-_]/g, ' ')}`
      : FUNCTION_DISPLAY_ES[functionId];
  }
  return patternKey.replace(/[:_-]+/g, ' ');
}

export const TitanVerifiableCycleCard: React.FC<{
  title: string;
  cycleStages?: TitanCycleStageRecord[];
  verificationReport?: TitanDetailedVerificationReport;
}> = ({ title, cycleStages, verificationReport }) => {
  if ((!cycleStages || cycleStages.length === 0) && !verificationReport) {
    return null;
  }

  return (
    <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <ShieldCheck className="w-4 h-4 text-blue-600" aria-hidden="true" />
          <span>{title} · Resumen de proceso</span>
        </div>
        {verificationReport && (
          <span
            className={`px-2.5 py-0.5 text-[11px] font-medium rounded-full border ${
              verificationReport.overallPassed
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {verificationReport.overallPassed ? 'Verificado' : 'Con observaciones'}
          </span>
        )}
      </div>

      {cycleStages && cycleStages.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {cycleStages.map((stage) => {
            const statusStyle =
              stage.status === 'completed'
                ? 'border-slate-200 bg-slate-50/70'
                : stage.status === 'warning'
                  ? 'border-amber-200 bg-amber-50/60'
                  : 'border-red-200 bg-red-50/60';
            return (
              <div
                key={`${stage.order}-${stage.stage}`}
                className={`border rounded-lg p-2.5 space-y-1 ${statusStyle}`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="font-semibold text-slate-900">
                    {stage.order}. {stage.stage}
                  </span>
                </div>
                <p className="text-[11px] text-slate-700 leading-snug">{stage.summary}</p>
              </div>
            );
          })}
        </div>
      )}

      {verificationReport && (
        <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="font-medium text-slate-800">Revisiones previas</div>
              <ul className="space-y-1">
                {verificationReport.preValidations.map((chk) => (
                  <li key={chk.id} className="flex items-start gap-1.5 text-[11px] text-slate-700">
                    {chk.passed ? (
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      <strong className="font-medium text-slate-900">{chk.name}:</strong>{' '}
                      {chk.detail}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-1">
              <div className="font-medium text-slate-800">Comprobación final</div>
              <ul className="space-y-1">
                {verificationReport.postChecks.map((chk) => (
                  <li key={chk.id} className="flex items-start gap-1.5 text-[11px] text-slate-700">
                    {chk.passed ? (
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      <strong className="font-medium text-slate-900">{chk.name}:</strong>{' '}
                      {chk.detail}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600">
            <span>{verificationReport.deliverySummary}</span>
            <span>
              Ajustes resueltos: {verificationReport.incompatibilities.resolvedCount} de{' '}
              {verificationReport.incompatibilities.detectedCount}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export const TitanTransversalObservabilitySection: React.FC<{
  metrics: TitanPerformanceMetricsReport;
  onePiceUnlocked?: boolean;
}> = ({ metrics, onePiceUnlocked = false }) => {
  const stageRows = metrics.byStage
    ? ORDERED_STAGES.map((stage) => metrics.byStage![stage]).filter(Boolean)
    : [];
  const bridge = metrics.onePiceBridgeStatus;

  return (
    <div className="space-y-4 pt-3 border-t border-slate-200">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">Memoria de sesión</span>
            <span className="text-[11px] font-medium text-slate-600">
              {metrics.decisionsSummary?.totalDecisions ?? 0} registros
            </span>
          </div>
          <p className="text-[11px] text-slate-600">
            {metrics.decisionsSummary && metrics.decisionsSummary.contradictionsDetected > 0
              ? `Se detectaron ${metrics.decisionsSummary.contradictionsDetected} aviso(s) de cambio.`
              : 'Sin contradicciones registradas en la sesión actual.'}
          </p>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">Acceso a One Pice</span>
            <span
              className={`px-2 py-0.5 text-[11px] font-medium rounded-full border ${
                onePiceUnlocked
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {onePiceUnlocked ? 'Desbloqueado' : 'Protegido con clave'}
            </span>
          </div>
          <p className="text-[11px] text-slate-600">
            {onePiceUnlocked
              ? bridge?.enabled && bridge.status === 'active'
                ? 'Modo separado activo cuando eliges cambiar de vista.'
                : 'Disponible desde el menú lateral o el menú +.'
              : 'Permanece aislado y requiere la clave de acceso para abrirse.'}
          </p>
        </div>
      </div>

      {stageRows.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-700">Flujo de respuesta de TITÁN</div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {stageRows.map((st, idx) => (
              <div
                key={st.stage}
                className="p-2.5 rounded-xl border border-slate-200 bg-white space-y-0.5"
              >
                <div className="text-xs font-semibold text-slate-900">
                  {idx + 1}. {st.stage}
                </div>
                <div className="text-[11px] text-slate-500">
                  {st.runsCount > 0
                    ? `${st.runsCount} ${st.runsCount === 1 ? 'vez usada' : 'veces usada'}`
                    : 'Lista'}
                </div>
                {st.warningOrFailCount > 0 && (
                  <div className="text-[11px] text-amber-700">
                    {st.warningOrFailCount} observación(es)
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const TitanPersonalitySelectorSection: React.FC<{
  personalityId: TitanPersonalityId;
  customPersonality: string;
  onSelectPersonality: (id: TitanPersonalityId) => void;
  onCustomPersonalityChange: (value: string) => void;
}> = ({
  personalityId,
  customPersonality,
  onSelectPersonality,
  onCustomPersonalityChange,
}) => {
  const resolved = resolveTitanPersonality(personalityId, customPersonality);

  return (
    <div
      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
      data-testid="titan-personality-selector"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-blue-600" aria-hidden="true" />
            <span>Personalidad de TITÁN</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Elige el tono y estilo que aplicará TITÁN de inmediato en sus respuestas generales.
          </p>
        </div>
        <span className="px-2.5 py-1 text-[11px] font-medium rounded-full bg-blue-50 text-blue-800 border border-blue-200">
          Activa ahora: {resolved.label}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {TITAN_PERSONALITY_PRESETS.map((preset) => {
          const isActive = personalityId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPersonality(preset.id)}
              aria-pressed={isActive}
              className={`text-left rounded-xl border p-3 transition-colors cursor-pointer space-y-1 ${
                isActive
                  ? 'border-blue-500 bg-blue-50/90 shadow-xs'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">{preset.label}</span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                    isActive
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {isActive && <Check className="w-2.5 h-2.5" aria-hidden="true" />}
                  <span>{isActive ? 'Activa' : preset.badge}</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">{preset.shortDescription}</p>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onSelectPersonality('personalizada')}
          aria-pressed={personalityId === 'personalizada'}
          className={`text-left rounded-xl border p-3 transition-colors cursor-pointer space-y-1 ${
            personalityId === 'personalizada'
              ? 'border-blue-500 bg-blue-50/90 shadow-xs'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">Personalizada (libre)</span>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                personalityId === 'personalizada'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {personalityId === 'personalizada' && (
                <Check className="w-2.5 h-2.5" aria-hidden="true" />
              )}
              <span>{personalityId === 'personalizada' ? 'Activa' : 'Libre'}</span>
            </span>
          </div>
          <p className="text-[11px] text-slate-600 leading-snug">
            Define con tus propias palabras cómo quieres que te hable y responda TITÁN.
          </p>
        </button>
      </div>

      {personalityId === 'personalizada' && (
        <div className="space-y-1.5 pt-1">
          <label
            htmlFor="titan-custom-personality"
            className="block text-[11px] font-medium text-slate-700"
          >
            Instrucción de personalidad personalizada (máx. 180 caracteres)
          </label>
          <textarea
            id="titan-custom-personality"
            rows={2}
            maxLength={180}
            value={customPersonality}
            onChange={(e) => onCustomPersonalityChange(e.target.value)}
            placeholder="Ej. Responde como un mentor sereno, usando ejemplos cotidianos y listas breves."
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      )}
    </div>
  );
};

export const TitanLabControlledRegistryView: React.FC<{
  labReport: TitanLabReport;
  onClearFindings?: () => void;
  isClearing?: boolean;
  onVerifyFollowUp?: (target: {
    findingId?: string;
    caseId?: string;
    functionId?: TitanFunctionId;
  }) => void;
  runningFollowUpTarget?: string | null;
  lastFollowUp?: TitanLabFollowUpResult | null;
}> = ({
  labReport,
  onClearFindings,
  isClearing = false,
  onVerifyFollowUp,
  runningFollowUpTarget = null,
  lastFollowUp = null,
}) => {
  const findings = labReport.findings ?? [];
  const patterns = labReport.patterns ?? [];
  const followUps = labReport.followUps ?? [];
  const reg = labReport.controlledRegistry;

  if (findings.length === 0 && patterns.length === 0 && followUps.length === 0 && !reg) {
    return null;
  }

  return (
    <div className="mt-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="font-semibold text-slate-900">Registro del entorno aislado</div>
          <div className="text-[11px] text-slate-600">
            Todas las comprobaciones se ejecutan aparte sin modificar tu conversación.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {reg && (
            <span className="text-[11px] text-slate-600">
              Pruebas realizadas: {reg.totalRunsRecorded} · Observaciones: {reg.findingsCount}
            </span>
          )}
          {onClearFindings && (
            <button
              type="button"
              disabled={isClearing}
              onClick={onClearFindings}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              <span>Limpiar historial</span>
            </button>
          )}
        </div>
      </div>

      {lastFollowUp && (
        <div
          data-testid="titan-lab-followup-banner"
          className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
            lastFollowUp.status === 'covered'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="space-y-0.5">
            <div className="font-semibold">
              Resultado: {lastFollowUp.status === 'covered' ? 'Verificado sin fallos' : 'Requiere revisión'}
            </div>
            <div className="text-[11px]">{lastFollowUp.summary}</div>
          </div>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/80 border border-current/20">
            Prueba aislada
          </span>
        </div>
      )}

      {findings.length > 0 && (
        <ul className="divide-y divide-slate-200/70 bg-white border border-slate-200 rounded-lg px-3">
          {findings.map((finding) => {
            const latestForFinding = [...followUps]
              .reverse()
              .find(
                (fu) =>
                  fu.targetFindingId === finding.id ||
                  (fu.caseId === finding.caseId && fu.functionId === finding.functionId)
              );
            const isRunningThis = runningFollowUpTarget === finding.id;
            return (
              <li
                key={finding.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">{finding.title}</span>
                    {latestForFinding && (
                      <span
                        className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${
                          latestForFinding.status === 'covered'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {latestForFinding.status === 'covered' ? 'Resuelto' : 'Pendiente'}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">{finding.detail}</div>
                </div>
                {onVerifyFollowUp && (
                  <button
                    type="button"
                    disabled={Boolean(runningFollowUpTarget)}
                    onClick={() =>
                      onVerifyFollowUp({
                        findingId: finding.id,
                        caseId: finding.caseId,
                        functionId: finding.functionId,
                      })
                    }
                    className="px-2.5 py-1 text-[11px] font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isRunningThis ? 'Comprobando...' : 'Comprobar'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {patterns.length > 0 && (
        <div className="space-y-1.5">
          <div className="font-medium text-slate-800">Notas recurrentes</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {patterns.slice(0, 4).map((pat) => {
              const isRunningPattern = runningFollowUpTarget === pat.patternKey;
              return (
                <div
                  key={pat.patternKey}
                  className="p-2.5 bg-white border border-slate-200 rounded-lg space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-900">
                    <span className="font-medium">
                      {formatPatternTitleEs(pat.patternKey, pat.functionId)}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {pat.occurrences} {pat.occurrences === 1 ? 'vez' : 'veces'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700">{pat.summary}</div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="text-[11px] text-slate-500">{pat.recommendation}</div>
                    {onVerifyFollowUp && (
                      <button
                        type="button"
                        disabled={Boolean(runningFollowUpTarget)}
                        onClick={() =>
                          onVerifyFollowUp({
                            findingId: pat.patternKey,
                            functionId: pat.functionId,
                          })
                        }
                        className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {isRunningPattern ? 'Probando...' : 'Comprobar'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const TitanDecisionMemorySection: React.FC<{
  apiBaseUrl: string;
  localOnly: boolean;
  sessionId: string;
  onSessionIdChange: (sessionId: string) => void;
  localCore: ReturnType<typeof createTitanCore>;
  onAfterMutation?: () => void;
}> = ({ apiBaseUrl, localOnly, sessionId, localCore, onAfterMutation }) => {
  const [topic, setTopic] = useState<string>('Estilo de respuesta');
  const [decision, setDecision] = useState<string>('Explicaciones claras y directas en español');
  const [reason, setReason] = useState<string>('');
  const [history, setHistory] = useState<TitanDecisionHistorySnapshot | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const loadHistory = useCallback(async () => {
    const cleanSession = sessionId.trim() || 'titan-panel:sesion-1';
    if (localOnly) {
      setHistory(localCore.getDecisionHistory(cleanSession) ?? null);
      return;
    }
    try {
      const resp = await fetch(
        `${apiBaseUrl}/api/titan/decisions/${encodeURIComponent(cleanSession)}`
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as TitanDecisionHistorySnapshot;
      setHistory(data);
    } catch {
      setHistory(localCore.getDecisionHistory(cleanSession) ?? null);
    }
  }, [apiBaseUrl, localCore, localOnly, sessionId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const recordOne = async (payload: {
    topic: string;
    decision: string;
    reason: string;
    stage: TitanCycleStageName;
  }) => {
    const cleanSession = sessionId.trim() || 'titan-panel:sesion-1';
    if (!localOnly) {
      const resp = await fetch(`${apiBaseUrl}/api/titan/decisions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: cleanSession,
          ...payload,
          source: 'titan-panel-decisions',
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return (await resp.json()) as {
        entry: { evolutionStatus: string; version: number };
        evolutionStatus: string;
        newAlerts: Array<{ kind: string; description: string }>;
      };
    }
    return localCore.recordDecision(cleanSession, {
      ...payload,
      source: 'titan-panel-decisions-local',
    });
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting || !topic.trim() || !decision.trim()) return;
    setIsSubmitting(true);
    setStatusBanner(null);

    try {
      const outcome = await recordOne({
        topic: topic.trim(),
        decision: decision.trim(),
        reason: reason.trim() || 'Preferencia guardada por el usuario.',
        stage: 'Planificar',
      });
      const contradiction = outcome?.newAlerts.find((a) => a.kind === 'contradiction');
      const shift = outcome?.newAlerts[0];
      if (contradiction) {
        setStatusBanner(`Aviso de contradicción: ${contradiction.description}`);
      } else if (shift) {
        setStatusBanner(`Preferencia actualizada: ${shift.description}`);
      } else {
        setStatusBanner('Preferencia guardada en la memoria de esta sesión.');
      }
      setReason('');
      await loadHistory();
      onAfterMutation?.();
    } catch {
      const localOut = localCore.recordDecision(sessionId, {
        topic: topic.trim(),
        decision: decision.trim(),
        reason: reason.trim() || 'Preferencia guardada localmente.',
        stage: 'Planificar',
      });
      if (localOut && localOut.newAlerts.length > 0) {
        setStatusBanner(localOut.newAlerts[0].description);
      } else {
        setStatusBanner('Preferencia guardada localmente.');
      }
      await loadHistory();
      onAfterMutation?.();
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <History className="w-4 h-4 text-slate-600" aria-hidden="true" />
            <span>Memoria de preferencias y criterios</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Guarda indicaciones para mantener coherencia durante tu conversación y detectar si un
            criterio nuevo contradice uno anterior.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadHistory()}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          Actualizar
        </button>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <div className="md:col-span-4">
          <label
            htmlFor="titan-dec-topic"
            className="block text-[11px] font-medium text-slate-700 mb-1"
          >
            Tema o preferencia
          </label>
          <input
            id="titan-dec-topic"
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Ej. Estilo de respuesta"
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <div className="md:col-span-5">
          <label
            htmlFor="titan-dec-value"
            className="block text-[11px] font-medium text-slate-700 mb-1"
          >
            Indicación que debe recordar
          </label>
          <input
            id="titan-dec-value"
            type="text"
            value={decision}
            onChange={(e) => setDecision(e.target.value)}
            placeholder="Ej. Responder sin tecnicismos"
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <div className="md:col-span-3">
          <label
            htmlFor="titan-dec-reason"
            className="block text-[11px] font-medium text-slate-700 mb-1"
          >
            Nota (opcional)
          </label>
          <input
            id="titan-dec-reason"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Motivo breve"
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          />
        </div>

        <div className="md:col-span-12 flex justify-end">
          <button
            type="submit"
            disabled={isSubmitting || !topic.trim() || !decision.trim()}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? 'Guardando...' : 'Guardar en memoria'}
          </button>
        </div>
      </form>

      {statusBanner && (
        <div
          className={`p-2.5 rounded-lg border text-xs ${
            statusBanner.toLowerCase().includes('contradicción') ||
            statusBanner.toLowerCase().includes('aviso')
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-slate-50 border-slate-200 text-slate-800'
          }`}
        >
          {statusBanner}
        </div>
      )}

      {history && (history.decisions.length > 0 || history.alerts.length > 0) ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/40 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-900">
              <span>Criterios guardados ({history.totalDecisions})</span>
              <span className="text-slate-500 font-normal">
                Cambios: {history.modificationsCount} · Avisos: {history.contradictionsCount}
              </span>
            </div>
            <ul className="divide-y divide-slate-200/70 max-h-52 overflow-y-auto">
              {[...history.decisions]
                .reverse()
                .slice(0, 8)
                .map((rec) => (
                  <li key={rec.id} className="py-2 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">{rec.topic}</span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${
                          rec.evolutionStatus === 'contradicted'
                            ? 'bg-red-50 text-red-800 border-red-200'
                            : rec.evolutionStatus === 'modified'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {formatEvolutionStatusEs(rec.evolutionStatus)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-800">{rec.decision}</div>
                    {rec.reason && <div className="text-[11px] text-slate-500">{rec.reason}</div>}
                  </li>
                ))}
            </ul>
          </div>

          <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/40 space-y-2">
            <div className="text-[11px] font-semibold text-slate-900">
              Avisos de cambio o contradicción ({history.alerts.length})
            </div>
            {history.alerts.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                No hay cambios conflictivos registrados en esta sesión.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200/70 max-h-52 overflow-y-auto">
                {[...history.alerts]
                  .reverse()
                  .slice(0, 6)
                  .map((al) => (
                    <li key={al.id} className="py-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">
                          {al.kind === 'contradiction' ? 'Contradicción' : 'Cambio'} · {al.topic}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Importancia {formatSeverityEs(al.severity)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-700">{al.description}</div>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Todavía no has guardado criterios en esta sesión. Usa el formulario superior para añadir
          uno.
        </p>
      )}
    </div>
  );
};

interface RuntimeConfigPayload {
  ok?: boolean;
  error?: string;
  config?: {
    runtimeMode: 'web' | 'apk' | 'exe';
    neuronMode: TitanNeuronMode;
    customStoragePath: string;
    resolvedStorageDir: string;
    trainingQuotaMb: number;
    dailyNeuronLimit: number;
    updatedAt: string;
  };
  storage?: {
    requestedPath: string;
    resolvedPath: string;
    writable: boolean;
    exists: boolean;
    usedByTitanBytes: number;
    usedSessionsBytes: number;
    usedCacheBytes: number;
    usedTrainingBytes: number;
    usedStateBytes: number;
    freeDeviceBytes: number | null;
    totalDeviceBytes: number | null;
    validationError?: string;
  };
  cloudflare?: {
    configured: boolean;
    mode: 'binding' | 'http-worker' | 'unconfigured';
    model: string;
    hasToken: boolean;
    workerHostPreview?: string;
  };
  freeLlmProvider?: {
    configured: boolean;
    providerKind: string;
    model: string;
    endpointHostPreview?: string;
    supportsToolCalling: boolean;
    hasKey: boolean;
  };
  mcp?: McpHubSnapshot;
  neuronUsage?: TitanNeuronUsageSummary;
  skillsSummary?: TitanSkillManagerSummary;
  training?: {
    status: 'idle' | 'running' | 'paused' | 'completed' | 'quota-reached' | 'error';
    progressPercent: number;
    processedItems: number;
    totalItems: number;
    indexedEntriesCount: number;
    vocabularySize: number;
    quotaMb: number;
    quotaBytes: number;
    effectiveCapBytes: number;
    usedTrainingBytes: number;
    usedTotalStorageBytes: number;
    freeDeviceBytes: number | null;
    storageDir: string;
    currentStage: string;
    lastError?: string;
    updatedAt: string;
  };
}

const LOCAL_SKILLS_STORAGE_KEY = 'titan:local-skills-packages:v1';

function bytesToBase64Chunked(bytes: Uint8Array): string {
  const chunkSize = 0x2000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function triggerBlobDownload(bytes: Uint8Array, fileName: string, mimeType = 'application/zip') {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function getBrowserLocalSkillManager() {
  const { createTitanSkillPackageManager } = await import('../titan/titanSkillPackageManager');
  return createTitanSkillPackageManager({
    loadState: () => {
      try {
        const raw = window.localStorage.getItem(LOCAL_SKILLS_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    saveState: (state) => {
      try {
        window.localStorage.setItem(LOCAL_SKILLS_STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignora límite de cuota de localStorage
      }
    },
  });
}

function formatStorageSize(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return 'No disponible';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatTrainingStatusEs(status: string | undefined): string {
  switch (status) {
    case 'running':
      return 'Entrenando en segundo plano';
    case 'completed':
      return 'Completado';
    case 'paused':
      return 'Pausado';
    case 'quota-reached':
      return 'Límite de cuota alcanzado';
    case 'error':
      return 'Error de escritura';
    default:
      return 'En espera';
  }
}

function formatFreeProviderLabel(providerKind: string | undefined): string {
  switch (providerKind) {
    case 'openrouter':
      return 'OpenRouter :free';
    case 'groq':
      return 'Groq Free Tier';
    case 'cloudflare-openai':
      return 'Cloudflare OpenAI';
    case 'custom-openai':
      return 'Endpoint gratuito OpenAI';
    default:
      return 'Sin conector externo';
  }
}

export const TitanCloudAndTrainingSection: React.FC<{
  apiBaseUrl: string;
  localOnly: boolean;
  sessionId: string;
}> = ({ apiBaseUrl, localOnly, sessionId }) => {
  const [runtimeData, setRuntimeData] = useState<RuntimeConfigPayload | null>(null);
  const [storagePathInput, setStoragePathInput] = useState<string>('');
  const [quotaMbInput, setQuotaMbInput] = useState<string>('256');
  const [statusFeedback, setStatusFeedback] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [isSavingConfig, setIsSavingConfig] = useState<boolean>(false);
  const [isTriggeringTraining, setIsTriggeringTraining] = useState<boolean>(false);
  const [catalogOpen, setCatalogOpen] = useState<boolean>(false);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(false);
  const [catalogQuery, setCatalogQuery] = useState<string>('');
  const [catalogProvider, setCatalogProvider] = useState<string>('');
  const [catalogTaskFilter, setCatalogTaskFilter] = useState<string>('');
  const [skillsSummary, setSkillsSummary] = useState<TitanSkillManagerSummary | null>(null);
  const [isImportingSkill, setIsImportingSkill] = useState<boolean>(false);
  const [isExportingSkills, setIsExportingSkills] = useState<boolean>(false);
  const [pasteJsonOpen, setPasteJsonOpen] = useState<boolean>(false);
  const [pastedJsonText, setPastedJsonText] = useState<string>('');
  const [skillBusyId, setSkillBusyId] = useState<string | null>(null);
  const [skillFeedback, setSkillFeedback] = useState<{
    kind: 'ok' | 'error';
    text: string;
    skippedAssets?: string[];
  } | null>(null);
  const skillFileInputRef = useRef<HTMLInputElement | null>(null);

  // Gestor de APIs / Proveedores integrado en Skills y Plugins
  const [apiFormOpen, setApiFormOpen] = useState<boolean>(false);
  const [apiEditingId, setApiEditingId] = useState<string | null>(null);
  const [apiFormKind, setApiFormKind] = useState<'provider' | 'api'>('provider');
  const [apiProviderKind, setApiProviderKind] = useState<
    'groq' | 'openrouter' | 'cloudflare' | 'openai-compatible'
  >('groq');
  const [apiName, setApiName] = useState<string>('');
  const [apiEndpointUrl, setApiEndpointUrl] = useState<string>('');
  const [apiDefaultModel, setApiDefaultModel] = useState<string>('llama-3.1-8b-instant');
  const [apiMethod, setApiMethod] = useState<'GET' | 'POST'>('GET');
  const [apiQueryParam, setApiQueryParam] = useState<string>('q');
  const [apiResponsePath, setApiResponsePath] = useState<string>('');
  const [apiCredentialMode, setApiCredentialMode] = useState<'key' | 'env'>('key');
  const [apiKeyInput, setApiKeyInput] = useState<string>('');
  const [apiEnvVarInput, setApiEnvVarInput] = useState<string>('');
  const [apiClearAuth, setApiClearAuth] = useState<boolean>(false);
  const [isSavingApi, setIsSavingApi] = useState<boolean>(false);
  const [apiBusyId, setApiBusyId] = useState<string | null>(null);
  const [apiFeedback, setApiFeedback] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);

  const [catalogData, setCatalogData] = useState<{
    meta?: { totalModels: number; totalProviders: number };
    priority1Summary?: {
      maxAllowedBand: string;
      keptCount: number;
      excludedHeavyCount: number;
    };
    priority2TaskGroups?: Array<{
      taskId: string;
      taskLabel: string;
      taskDescription: string;
      topPick?: { id: string; name: string } | null;
      models: Array<{
        id: string;
        name: string;
        provider: string;
        providerName: string;
        loadLabel?: string;
        speedLabel?: string;
        shortLiveHint?: string;
        connectionState: 'active-now' | 'requires-free-config' | 'catalog-only';
        setupRequirement?: string;
      }>;
    }>;
    recommendation?: {
      honestSummary: string;
      bestActiveModel?: { id: string; name: string };
      recommendedCloudflareModel?: { id: string; name: string } | null;
    };
  } | null>(null);

  const loadFreeCatalogOnDemand = useCallback(
    async (opts?: { q?: string; provider?: string }) => {
      if (localOnly || catalogLoading) return;
      setCatalogOpen(true);
      setCatalogLoading(true);
      try {
        const params = new URLSearchParams();
        const qVal = opts?.q ?? catalogQuery;
        const pVal = opts?.provider ?? catalogProvider;
        if (qVal.trim()) params.set('q', qVal.trim());
        if (pVal.trim()) params.set('provider', pVal.trim());
        params.set('sessionId', sessionId);
        params.set('limit', '10');
        const res = await fetch(`${apiBaseUrl}/api/titan/free-models?${params.toString()}`);
        if (!res.ok) return;
        const json = await res.json();
        if (json && json.ok) {
          setCatalogData(json);
        }
      } catch {
        // Sin conexión con servidor
      } finally {
        setCatalogLoading(false);
      }
    },
    [apiBaseUrl, catalogLoading, catalogProvider, catalogQuery, localOnly, sessionId]
  );

  const loadSkillsState = useCallback(async () => {
    if (localOnly) {
      try {
        const manager = await getBrowserLocalSkillManager();
        const sum = await manager.getSummary();
        setSkillsSummary(sum);
      } catch {
        // Sin soporte de almacenamiento en este entorno
      }
      return;
    }
    try {
      const res = await fetch(`${apiBaseUrl}/api/titan/skills`);
      if (!res.ok) return;
      const json = (await res.json()) as { ok?: boolean; summary?: TitanSkillManagerSummary };
      if (json.ok && json.summary) {
        setSkillsSummary(json.summary);
      }
    } catch {
      // Mantiene vista limpia si no hay servidor
    }
  }, [apiBaseUrl, localOnly]);

  const loadRuntimeState = useCallback(async () => {
    if (localOnly) {
      await loadSkillsState();
      return;
    }
    try {
      const url = `${apiBaseUrl}/api/titan/runtime-config?sessionId=${encodeURIComponent(sessionId)}`;
      const res = await fetch(url);
      if (!res.ok) return;
      const data = (await res.json()) as RuntimeConfigPayload;
      if (data && data.config) {
        setRuntimeData(data);
        setStoragePathInput(data.config.customStoragePath || data.config.resolvedStorageDir);
        setQuotaMbInput(String(data.config.trainingQuotaMb));
        if (data.skillsSummary) {
          setSkillsSummary(data.skillsSummary);
        }
      }
    } catch {
      // Mantiene vista limpia si el navegador corre aislado sin servidor HTTP
    }
  }, [apiBaseUrl, loadSkillsState, localOnly, sessionId]);

  useEffect(() => {
    void loadRuntimeState();
  }, [loadRuntimeState]);

  const trainingStatus = runtimeData?.training?.status;
  useEffect(() => {
    if (localOnly || trainingStatus !== 'running') return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`${apiBaseUrl}/api/titan/training/status`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          training?: RuntimeConfigPayload['training'];
          storage?: RuntimeConfigPayload['storage'];
        };
        setRuntimeData((prev) =>
          prev
            ? {
                ...prev,
                ...(data.training ? { training: data.training } : {}),
                ...(data.storage ? { storage: data.storage } : {}),
              }
            : prev
        );
      } catch {
        // Reintenta en el siguiente intervalo
      }
    }, 900);
    return () => window.clearInterval(timer);
  }, [apiBaseUrl, localOnly, trainingStatus]);

  async function applyRuntimePatch(patch: {
    runtimeMode?: 'web' | 'apk' | 'exe';
    neuronMode?: TitanNeuronMode;
    customStoragePath?: string;
    trainingQuotaMb?: number;
  }, successNote: string) {
    if (localOnly || isSavingConfig) return;
    setIsSavingConfig(true);
    setStatusFeedback(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/titan/runtime-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...patch, sessionId }),
      });
      const data = (await res.json().catch(() => ({}))) as RuntimeConfigPayload;
      if (!res.ok || !data.ok) {
        setStatusFeedback({
          kind: 'error',
          text: data.error || 'No fue posible guardar la configuración.',
        });
        return;
      }
      setRuntimeData(data);
      if (data.config) {
        setStoragePathInput(data.config.customStoragePath || data.config.resolvedStorageDir);
        setQuotaMbInput(String(data.config.trainingQuotaMb));
      }
      setStatusFeedback({ kind: 'ok', text: successNote });
    } catch {
      setStatusFeedback({
        kind: 'error',
        text: 'Sin conexión con el servidor local de TITÁN.',
      });
    } finally {
      setIsSavingConfig(false);
    }
  }

  async function handleStartTraining() {
    if (localOnly || isTriggeringTraining) return;
    const parsedQuota = Number(quotaMbInput);
    setIsTriggeringTraining(true);
    setStatusFeedback(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/titan/training/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          Number.isFinite(parsedQuota) && parsedQuota > 0 ? { quotaMb: parsedQuota } : {}
        ),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: RuntimeConfigPayload['training'];
        storage?: RuntimeConfigPayload['storage'];
      };
      if (res.ok && data.ok && data.status) {
        setRuntimeData((prev) =>
          prev
            ? {
                ...prev,
                training: data.status,
                ...(data.storage ? { storage: data.storage } : {}),
              }
            : prev
        );
      }
    } finally {
      setIsTriggeringTraining(false);
    }
  }

  async function handleStopTraining() {
    if (localOnly) return;
    try {
      const res = await fetch(`${apiBaseUrl}/api/titan/training/stop`, { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        training?: RuntimeConfigPayload['training'];
        storage?: RuntimeConfigPayload['storage'];
      };
      if (res.ok && data.training) {
        setRuntimeData((prev) =>
          prev
            ? {
                ...prev,
                training: data.training,
                ...(data.storage ? { storage: data.storage } : {}),
              }
            : prev
        );
      }
    } catch {
      // Ignora error transitorio
    }
  }

  async function handleSkillFileImport(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isImportingSkill) return;

    setIsImportingSkill(true);
    setSkillFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);

      if (localOnly) {
        const manager = await getBrowserLocalSkillManager();
        const outcome = await manager.importFromBytes({ fileName: file.name, bytes });
        const summary = await manager.getSummary();
        setSkillsSummary(summary);
        setSkillFeedback({
          kind: 'ok',
          text: outcome.summary,
          skippedAssets: outcome.skippedAssets,
        });
        return;
      }

      const contentBase64 = bytesToBase64Chunked(bytes);
      const res = await fetch(`${apiBaseUrl}/api/titan/skills/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, contentBase64 }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        summary?: string | TitanSkillManagerSummary;
        skippedAssets?: string[];
        error?: string;
        catalogUpdated?: boolean;
        mcp?: McpHubSnapshot;
      };
      if (!res.ok || !json.ok) {
        setSkillFeedback({
          kind: 'error',
          text: json.error || 'No se pudo importar el archivo .zip o .json en TITÁN.',
        });
        return;
      }

      if (json.mcp) {
        setRuntimeData((prev) => (prev ? { ...prev, mcp: json.mcp } : prev));
      }
      const nextSummary =
        typeof json.summary === 'object' && json.summary !== null
          ? json.summary
          : null;
      if (nextSummary) {
        setSkillsSummary(nextSummary);
      } else {
        await loadSkillsState();
      }
      if (json.catalogUpdated && catalogOpen) {
        void loadFreeCatalogOnDemand();
      }
      setSkillFeedback({
        kind: 'ok',
        text:
          typeof json.summary === 'string'
            ? json.summary
            : 'Paquete .zip/.json importado en TITÁN.',
        skippedAssets: Array.isArray(json.skippedAssets) ? json.skippedAssets : [],
      });
    } catch (error) {
      setSkillFeedback({
        kind: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Error leyendo o validando el archivo seleccionado.',
      });
    } finally {
      setIsImportingSkill(false);
    }
  }

  async function handleExportSkillsZip() {
    if (isExportingSkills) return;
    setIsExportingSkills(true);
    setSkillFeedback(null);
    try {
      if (localOnly) {
        const manager = await getBrowserLocalSkillManager();
        const bundle = await manager.exportBundleZip({
          runtimeMode: 'web',
          neuronMode: 'moderado',
        });
        triggerBlobDownload(bundle.bytes, bundle.fileName, 'application/zip');
        setSkillFeedback({
          kind: 'ok',
          text: `Respaldo local exportado en ${bundle.fileName} (${bundle.entriesCount} archivos, sin claves).`,
        });
        return;
      }

      const res = await fetch(`${apiBaseUrl}/api/titan/skills/export`);
      if (!res.ok) {
        setSkillFeedback({
          kind: 'error',
          text: 'No se pudo generar el respaldo .zip desde el servidor.',
        });
        return;
      }
      const arrBuf = await res.arrayBuffer();
      const disposition = res.headers.get('Content-Disposition') || '';
      const nameMatch = disposition.match(/filename="([^"]+)"/i);
      const fileName =
        nameMatch?.[1] || `titan-skills-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      triggerBlobDownload(new Uint8Array(arrBuf), fileName, 'application/zip');
      setSkillFeedback({
        kind: 'ok',
        text: `Respaldo ${fileName} descargado (skills, catálogo activo y ajustes sin secretos).`,
      });
    } catch {
      setSkillFeedback({
        kind: 'error',
        text: 'Fallo al exportar el paquete .zip.',
      });
    } finally {
      setIsExportingSkills(false);
    }
  }

  async function handleToggleInstalledSkill(skillId: string, nextEnabled: boolean) {
    if (skillBusyId) return;
    setSkillBusyId(skillId);
    try {
      if (localOnly) {
        const manager = await getBrowserLocalSkillManager();
        manager.toggleSkillEnabled(skillId, nextEnabled);
        setSkillsSummary(await manager.getSummary());
        return;
      }
      const res = await fetch(
        `${apiBaseUrl}/api/titan/skills/${encodeURIComponent(skillId)}/toggle`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: nextEnabled }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        summary?: TitanSkillManagerSummary;
        mcp?: McpHubSnapshot;
      };
      if (res.ok && json.ok && json.summary) {
        setSkillsSummary(json.summary);
        if (json.mcp) {
          setRuntimeData((prev) => (prev ? { ...prev, mcp: json.mcp } : prev));
        }
      }
    } finally {
      setSkillBusyId(null);
    }
  }

  async function handleRemoveInstalledSkill(skillId: string) {
    if (skillBusyId) return;
    setSkillBusyId(skillId);
    try {
      if (localOnly) {
        const manager = await getBrowserLocalSkillManager();
        manager.removeSkill(skillId);
        setSkillsSummary(await manager.getSummary());
        return;
      }
      const res = await fetch(`${apiBaseUrl}/api/titan/skills/${encodeURIComponent(skillId)}`, {
        method: 'DELETE',
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        summary?: TitanSkillManagerSummary;
        mcp?: McpHubSnapshot;
      };
      if (res.ok && json.ok && json.summary) {
        setSkillsSummary(json.summary);
        if (json.mcp) {
          setRuntimeData((prev) => (prev ? { ...prev, mcp: json.mcp } : prev));
        }
      }
    } finally {
      setSkillBusyId(null);
    }
  }

  async function handleResetCustomCatalog() {
    if (skillBusyId) return;
    setSkillBusyId('__catalog_reset__');
    setSkillFeedback(null);
    try {
      if (localOnly) {
        const manager = await getBrowserLocalSkillManager();
        await manager.resetCatalogToBuiltIn();
        setSkillsSummary(await manager.getSummary());
        setSkillFeedback({
          kind: 'ok',
          text: 'Catálogo free-llm-models restablecido a la versión de fábrica.',
        });
        return;
      }
      const res = await fetch(`${apiBaseUrl}/api/titan/skills/catalog/reset`, {
        method: 'POST',
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        summary?: TitanSkillManagerSummary;
      };
      if (res.ok && json.ok && json.summary) {
        setSkillsSummary(json.summary);
        if (catalogOpen) void loadFreeCatalogOnDemand();
        setSkillFeedback({
          kind: 'ok',
          text: 'Catálogo free-llm-models restablecido a la versión de fábrica.',
        });
      }
    } finally {
      setSkillBusyId(null);
    }
  }

  async function handlePasteJsonImport(event: React.FormEvent) {
    event.preventDefault();
    const raw = pastedJsonText.trim();
    if (!raw || isImportingSkill) return;

    setIsImportingSkill(true);
    setSkillFeedback(null);
    try {
      if (localOnly) {
        const manager = await getBrowserLocalSkillManager();
        const outcome = await manager.importFromBytes({
          fileName: 'pegado-manual.json',
          bytes: new TextEncoder().encode(raw),
        });
        setSkillsSummary(await manager.getSummary());
        setPastedJsonText('');
        setPasteJsonOpen(false);
        setSkillFeedback({
          kind: 'ok',
          text: outcome.summary,
          skippedAssets: outcome.skippedAssets,
        });
        return;
      }

      const res = await fetch(`${apiBaseUrl}/api/titan/skills/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: 'pegado-manual.json', contentText: raw }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        summary?: string | TitanSkillManagerSummary;
        error?: string;
        catalogUpdated?: boolean;
        mcp?: McpHubSnapshot;
      };
      if (!res.ok || !json.ok) {
        setSkillFeedback({
          kind: 'error',
          text: json.error || 'El texto pegado no es un JSON válido de modelos o skill.',
        });
        return;
      }

      if (json.mcp) {
        setRuntimeData((prev) => (prev ? { ...prev, mcp: json.mcp } : prev));
      }
      if (typeof json.summary === 'object' && json.summary !== null) {
        setSkillsSummary(json.summary);
      } else {
        await loadSkillsState();
      }
      if (json.catalogUpdated && catalogOpen) {
        void loadFreeCatalogOnDemand();
      }
      setPastedJsonText('');
      setPasteJsonOpen(false);
      setSkillFeedback({
        kind: 'ok',
        text:
          typeof json.summary === 'string'
            ? json.summary
            : 'JSON importado y aplicado correctamente.',
      });
    } catch (error) {
      setSkillFeedback({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Error validando el JSON pegado.',
      });
    } finally {
      setIsImportingSkill(false);
    }
  }

  function applyProviderPreset(
    preset: 'groq' | 'openrouter' | 'custom'
  ) {
    setApiFormKind('provider');
    setApiClearAuth(false);
    if (preset === 'groq') {
      setApiProviderKind('groq');
      setApiName('Groq Free Tier');
      setApiEndpointUrl('https://api.groq.com/openai/v1/chat/completions');
      setApiDefaultModel('llama-3.1-8b-instant');
    } else if (preset === 'openrouter') {
      setApiProviderKind('openrouter');
      setApiName('OpenRouter (:free)');
      setApiEndpointUrl('https://openrouter.ai/api/v1/chat/completions');
      setApiDefaultModel('openrouter/free');
    } else {
      setApiProviderKind('openai-compatible');
      setApiName('');
      setApiEndpointUrl('');
      setApiDefaultModel('openrouter/free');
    }
  }

  function openNewApiForm(kind: 'provider' | 'api' = 'provider') {
    setApiEditingId(null);
    setApiFormKind(kind);
    setApiFeedback(null);
    setApiCredentialMode('key');
    setApiKeyInput('');
    setApiEnvVarInput('');
    setApiClearAuth(false);
    if (kind === 'provider') {
      applyProviderPreset('groq');
    } else {
      setApiName('');
      setApiEndpointUrl('');
      setApiMethod('GET');
      setApiQueryParam('q');
      setApiResponsePath('');
    }
    setApiFormOpen(true);
  }

  function openEditProviderForm(prov: McpHubSnapshot['providers'][number]) {
    setApiEditingId(prov.id);
    setApiFormKind('provider');
    setApiProviderKind(prov.kind);
    setApiName(prov.name);
    setApiEndpointUrl(
      prov.endpointUrl ||
        (prov.kind === 'groq'
          ? 'https://api.groq.com/openai/v1/chat/completions'
          : prov.kind === 'openrouter'
            ? 'https://openrouter.ai/api/v1/chat/completions'
            : '')
    );
    setApiDefaultModel(prov.defaultModel);
    setApiCredentialMode(prov.apiKeyEnvVar ? 'env' : 'key');
    setApiEnvVarInput(prov.apiKeyEnvVar ?? '');
    setApiKeyInput('');
    setApiClearAuth(false);
    setApiFeedback(null);
    setApiFormOpen(true);
  }

  function openEditDeclarativeApiForm(api: McpHubSnapshot['declarativeApis'][number]) {
    setApiEditingId(api.id);
    setApiFormKind('api');
    setApiName(api.name);
    setApiEndpointUrl(api.endpointUrl);
    setApiMethod(api.method === 'POST' ? 'POST' : 'GET');
    setApiQueryParam(api.queryParam ?? 'q');
    setApiResponsePath(api.responsePath ?? '');
    setApiCredentialMode(api.authEnvVar ? 'env' : 'key');
    setApiEnvVarInput(api.authEnvVar ?? '');
    setApiKeyInput('');
    setApiClearAuth(false);
    setApiFeedback(null);
    setApiFormOpen(true);
  }

  async function handleSaveApiConnector(event: React.FormEvent) {
    event.preventDefault();
    if (localOnly || isSavingApi) return;

    const cleanName = apiName.trim();
    const cleanUrl = apiEndpointUrl.trim();
    if (!cleanName || !cleanUrl) {
      setApiFeedback({
        kind: 'error',
        text: 'Ingresa el nombre y el endpoint/URL base antes de guardar.',
      });
      return;
    }

    setIsSavingApi(true);
    setApiFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        ...(apiEditingId ? { id: apiEditingId } : {}),
        kind: apiFormKind,
        name: cleanName,
        endpointUrl: cleanUrl,
        clearAuth: apiClearAuth,
      };

      if (apiFormKind === 'provider') {
        payload.providerKind = apiProviderKind;
        payload.defaultModel = apiDefaultModel.trim();
        if (!apiClearAuth) {
          if (apiCredentialMode === 'key' && apiKeyInput.trim()) {
            payload.apiKey = apiKeyInput.trim();
          } else if (apiCredentialMode === 'env' && apiEnvVarInput.trim()) {
            payload.apiKeyEnvVar = apiEnvVarInput.trim().toUpperCase();
          }
        }
      } else {
        payload.method = apiMethod;
        if (apiMethod === 'GET' && apiQueryParam.trim()) {
          payload.queryParam = apiQueryParam.trim();
        }
        if (apiResponsePath.trim()) {
          payload.responsePath = apiResponsePath.trim();
        }
        if (!apiClearAuth) {
          if (apiCredentialMode === 'key' && apiKeyInput.trim()) {
            payload.apiKey = apiKeyInput.trim();
          } else if (apiCredentialMode === 'env' && apiEnvVarInput.trim()) {
            payload.authEnvVar = apiEnvVarInput.trim().toUpperCase();
          }
        }
      }

      const res = await fetch(`${apiBaseUrl}/api/titan/mcp/providers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        mcp?: McpHubSnapshot;
      };

      if (!res.ok || !json.ok) {
        setApiFeedback({
          kind: 'error',
          text: json.error || 'No se pudo guardar el conector en el MCP Local.',
        });
        return;
      }

      if (json.mcp) {
        setRuntimeData((prev) => (prev ? { ...prev, mcp: json.mcp } : prev));
      } else {
        await loadRuntimeState();
      }

      setApiKeyInput('');
      setApiClearAuth(false);
      setApiFormOpen(false);
      setApiEditingId(null);
      setApiFeedback({
        kind: 'ok',
        text: `Conector "${cleanName}" guardado y conectado al MCP Local de TITÁN.`,
      });
      if (catalogOpen) {
        void loadFreeCatalogOnDemand();
      }
    } catch {
      setApiFeedback({
        kind: 'error',
        text: 'No fue posible comunicar con el servidor interno para guardar la API.',
      });
    } finally {
      setIsSavingApi(false);
    }
  }

  async function handleToggleApiConnector(
    id: string,
    kind: 'provider' | 'api',
    nextEnabled: boolean
  ) {
    if (localOnly || apiBusyId) return;
    setApiBusyId(`${kind}:${id}`);
    setApiFeedback(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/titan/mcp/providers/${encodeURIComponent(id)}/toggle`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind, enabled: nextEnabled }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        mcp?: McpHubSnapshot;
      };
      if (!res.ok || !json.ok) {
        setApiFeedback({
          kind: 'error',
          text: json.error || 'No se pudo cambiar el estado de la API.',
        });
        return;
      }
      if (json.mcp) {
        setRuntimeData((prev) => (prev ? { ...prev, mcp: json.mcp } : prev));
      }
    } finally {
      setApiBusyId(null);
    }
  }

  async function handleDeleteApiConnector(id: string, kind: 'provider' | 'api', label: string) {
    if (localOnly || apiBusyId) return;
    setApiBusyId(`${kind}:${id}`);
    setApiFeedback(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/titan/mcp/providers/${encodeURIComponent(id)}?kind=${kind}`,
        { method: 'DELETE' }
      );
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        mcp?: McpHubSnapshot;
      };
      if (!res.ok || !json.ok) {
        setApiFeedback({
          kind: 'error',
          text: json.error || 'No se pudo eliminar este conector.',
        });
        return;
      }
      if (json.mcp) {
        setRuntimeData((prev) => (prev ? { ...prev, mcp: json.mcp } : prev));
      }
      if (apiEditingId === id) {
        setApiFormOpen(false);
        setApiEditingId(null);
        setApiKeyInput('');
      }
      setApiFeedback({
        kind: 'ok',
        text: `Conector "${label}" eliminado del MCP Local.`,
      });
    } finally {
      setApiBusyId(null);
    }
  }

  const renderSkillsZipManagerSection = () => {
    const usedBytes = skillsSummary?.usedStorageBytes ?? 0;
    const maxBytes = skillsSummary?.maxStorageBytes ?? 1536 * 1024;
    const skillCapPercent =
      maxBytes > 0 ? Math.min(100, Math.round((usedBytes / maxBytes) * 100)) : 0;

    return (
      <section className="border border-slate-200 rounded-xl p-4 bg-white space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Package className="w-4 h-4 text-slate-700" aria-hidden="true" />
              <span>Gestor de Skills y Plugins (.zip / .json)</span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Importa actualizaciones de <span className="font-mono">free-llm-models</span> o
              paquetes declarativos (<span className="font-mono">skill.json</span>) sin scripts
              peligrosos, o exporta tus skills a un <span className="font-mono">.zip</span> portable.
            </p>
          </div>
          <div className="text-right font-mono tabular-nums text-[11px] text-slate-600">
            <div>
              Espacio skills:{' '}
              <strong className="text-slate-900">{formatStorageSize(usedBytes)}</strong> /{' '}
              {formatStorageSize(maxBytes)}
            </div>
            <div>
              Instaladas: {skillsSummary?.installedSkills.length ?? 0} /{' '}
              {skillsSummary?.maxSkillsCount ?? 24}
            </div>
          </div>
        </div>

        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all duration-200"
            style={{ width: `${skillCapPercent}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={skillFileInputRef}
            type="file"
            accept=".zip,.json"
            className="hidden"
            onChange={(e) => void handleSkillFileImport(e)}
          />
          <button
            type="button"
            disabled={isImportingSkill}
            onClick={() => skillFileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isImportingSkill ? 'Importando...' : 'Importar .zip / .json'}</span>
          </button>

          <button
            type="button"
            disabled={isExportingSkills}
            onClick={() => void handleExportSkillsZip()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isExportingSkills ? 'Empaquetando...' : 'Exportar respaldo .zip'}</span>
          </button>

          <button
            type="button"
            disabled={isImportingSkill}
            onClick={() => setPasteJsonOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <span>{pasteJsonOpen ? 'Ocultar editor JSON' : 'Pegar JSON'}</span>
          </button>

          {skillsSummary?.isCustomCatalogActive && (
            <button
              type="button"
              disabled={skillBusyId === '__catalog_reset__'}
              onClick={() => void handleResetCustomCatalog()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restablecer catálogo de fábrica</span>
            </button>
          )}
        </div>

        {pasteJsonOpen && (
          <form onSubmit={(e) => void handlePasteJsonImport(e)} className="space-y-2 border border-slate-200 rounded-lg p-3 bg-slate-50/60">
            <label
              htmlFor="titan-paste-skill-json"
              className="block text-[11px] font-medium text-slate-700"
            >
              Pega aquí el contenido de <span className="font-mono">data/models.json</span> o un manifiesto <span className="font-mono">skill.json</span>
            </label>
            <textarea
              id="titan-paste-skill-json"
              rows={5}
              value={pastedJsonText}
              onChange={(e) => setPastedJsonText(e.target.value)}
              placeholder='{"providers": { ... }} o {"id": "mi-skill", "name": "...", "description": "..."}'
              className="w-full px-3 py-2 text-[11px] font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isImportingSkill || !pastedJsonText.trim()}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {isImportingSkill ? 'Aplicando...' : 'Aplicar JSON'}
              </button>
            </div>
          </form>
        )}

        {skillFeedback && (
          <div
            className={`px-3 py-2 rounded-lg border text-[11px] space-y-1 ${
              skillFeedback.kind === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
            role="status"
          >
            <div>{skillFeedback.text}</div>
            {skillFeedback.skippedAssets && skillFeedback.skippedAssets.length > 0 && (
              <div className="text-[10px] opacity-85">
                Omitidos por ligereza/seguridad:{' '}
                <span className="font-mono">
                  {skillFeedback.skippedAssets.slice(0, 5).join(', ')}
                  {skillFeedback.skippedAssets.length > 5
                    ? ` (+${skillFeedback.skippedAssets.length - 5} más)`
                    : ''}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
          <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/60 space-y-1">
            <div className="font-semibold text-slate-900">Catálogo activo ($0)</div>
            <div className="text-slate-700">
              Versión{' '}
              <span className="font-mono">{skillsSummary?.catalogMeta?.version ?? 'integrada'}</span>{' '}
              · {skillsSummary?.catalogMeta?.totalModels ?? 0} modelos en{' '}
              {skillsSummary?.catalogMeta?.totalProviders ?? 0} proveedores
            </div>
            <div className="text-slate-500">
              Origen:{' '}
              {skillsSummary?.isCustomCatalogActive
                ? 'Actualizado por archivo importado'
                : 'Integrado de fábrica'}
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/60 space-y-1">
            <div className="font-semibold text-slate-900">Skills de núcleo integradas</div>
            <ul className="space-y-0.5 text-slate-700">
              {(skillsSummary?.builtInSkills ?? []).map((bs) => (
                <li key={bs.id} className="truncate">
                  <span className="font-medium text-slate-900">{bs.name}</span>{' '}
                  <span className="font-mono text-[10px] text-slate-500">v{bs.version}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-700">
            Skills declarativas instaladas
          </div>
          {skillsSummary?.installedSkills && skillsSummary.installedSkills.length > 0 ? (
            <ul className="space-y-1.5">
              {skillsSummary.installedSkills.map((sk) => (
                <li
                  key={sk.id}
                  className="border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/40 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 truncate">
                      {sk.name}{' '}
                      <span className="font-mono text-[10px] text-slate-500">
                        ({sk.id} · v{sk.version})
                      </span>
                    </div>
                    <div className="text-slate-600 truncate">{sk.description}</div>
                    <div className="text-[10px] text-slate-500">
                      Núcleo: {sk.coreTarget} · {sk.knowledgeItems.length} dato(s) ·{' '}
                      {formatStorageSize(sk.sizeBytes)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={skillBusyId === sk.id}
                      onClick={() => void handleToggleInstalledSkill(sk.id, !sk.enabled)}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                        sk.enabled
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-slate-100 border-slate-300 text-slate-600'
                      }`}
                    >
                      {sk.enabled ? 'Activa' : 'Pausada'}
                    </button>
                    <button
                      type="button"
                      disabled={skillBusyId === sk.id}
                      aria-label={`Eliminar skill ${sk.name}`}
                      onClick={() => void handleRemoveInstalledSkill(sk.id)}
                      className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-slate-500">
              Aún no hay skills externas instaladas. Puedes importar{' '}
              <span className="font-mono">free-llm-models-main.zip</span> para actualizar el
              catálogo o subir un paquete <span className="font-mono">.zip</span> con{' '}
              <span className="font-mono">skill.json</span>.
            </p>
          )}
        </div>

        {/* Subsección integrada: Gestión directa de APIs y Proveedores ($0) */}
        <div className="pt-3 border-t border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Plug className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>APIs y Proveedores externos ($0)</span>
              </div>
              <p className="text-[11px] text-slate-600">
                Agrega, edita, activa o quita conectores LLM (Groq, OpenRouter :free, Ollama/custom) o
                APIs HTTP JSON directo en el MCP Local sin tocar <span className="font-mono">.env</span>.
              </p>
            </div>
            {!localOnly && (
              <button
                type="button"
                onClick={() =>
                  apiFormOpen && !apiEditingId
                    ? setApiFormOpen(false)
                    : openNewApiForm('provider')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{apiFormOpen && !apiEditingId ? 'Cerrar formulario' : 'Agregar API'}</span>
              </button>
            )}
          </div>

          {localOnly && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              Activa <strong>Modo automático</strong> arriba para registrar y probar APIs vivas
              desde el servidor interno de TITÁN.
            </div>
          )}

          {apiFeedback && (
            <div
              className={`px-3 py-2 rounded-lg border text-[11px] ${
                apiFeedback.kind === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
              role="status"
            >
              {apiFeedback.text}
            </div>
          )}

          {apiFormOpen && !localOnly && (
            <form
              onSubmit={(e) => void handleSaveApiConnector(e)}
              className="border border-slate-200 rounded-lg p-3 bg-slate-50/70 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900">
                  {apiEditingId ? 'Configurar conector' : 'Nuevo conector / API ($0)'}
                </div>
                {!apiEditingId && (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openNewApiForm('provider')}
                      className={`px-2 py-1 text-[11px] rounded border cursor-pointer ${
                        apiFormKind === 'provider'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Proveedor LLM
                    </button>
                    <button
                      type="button"
                      onClick={() => openNewApiForm('api')}
                      className={`px-2 py-1 text-[11px] rounded border cursor-pointer ${
                        apiFormKind === 'api'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      API JSON (Tool)
                    </button>
                  </div>
                )}
              </div>

              {apiFormKind === 'provider' && !apiEditingId && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-600">Plantillas rápidas:</span>
                  <button
                    type="button"
                    onClick={() => applyProviderPreset('groq')}
                    className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    Groq Free
                  </button>
                  <button
                    type="button"
                    onClick={() => applyProviderPreset('openrouter')}
                    className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    OpenRouter :free
                  </button>
                  <button
                    type="button"
                    onClick={() => applyProviderPreset('custom')}
                    className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    Personalizado
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                <div>
                  <label htmlFor="titan-api-name" className="block font-medium text-slate-700 mb-1">
                    Nombre
                  </label>
                  <input
                    id="titan-api-name"
                    type="text"
                    required
                    value={apiName}
                    onChange={(e) => setApiName(e.target.value)}
                    placeholder={
                      apiFormKind === 'provider' ? 'Ej. Groq Free Tier' : 'Ej. Clima / Docs API'
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="titan-api-url" className="block font-medium text-slate-700 mb-1">
                    Endpoint / URL base
                  </label>
                  <input
                    id="titan-api-url"
                    type="url"
                    required
                    value={apiEndpointUrl}
                    onChange={(e) => setApiEndpointUrl(e.target.value)}
                    placeholder={
                      apiFormKind === 'provider'
                        ? 'https://api.groq.com/openai/v1/chat/completions'
                        : 'https://api.ejemplo.com/v1/search'
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                {apiFormKind === 'provider' ? (
                  <>
                    <div>
                      <label
                        htmlFor="titan-api-kind"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        Tipo de protocolo
                      </label>
                      <select
                        id="titan-api-kind"
                        value={apiProviderKind}
                        onChange={(e) =>
                          setApiProviderKind(
                            e.target.value as 'groq' | 'openrouter' | 'cloudflare' | 'openai-compatible'
                          )
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="groq">Groq Free Tier</option>
                        <option value="openrouter">OpenRouter (:free)</option>
                        <option value="openai-compatible">OpenAI-compatible / Local</option>
                        <option value="cloudflare">Cloudflare Worker AI</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="titan-api-model"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        Modelo ID (no pongas la clave aquí)
                      </label>
                      <input
                        id="titan-api-model"
                        type="text"
                        value={apiDefaultModel}
                        onChange={(e) => setApiDefaultModel(e.target.value)}
                        placeholder="llama-3.1-8b-instant o openrouter/free"
                        className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="titan-api-method"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        Método HTTP y parámetro
                      </label>
                      <div className="flex gap-1.5">
                        <select
                          id="titan-api-method"
                          value={apiMethod}
                          onChange={(e) => setApiMethod(e.target.value === 'POST' ? 'POST' : 'GET')}
                          className="px-2 py-1.5 bg-white border border-slate-300 rounded-md"
                        >
                          <option value="GET">GET</option>
                          <option value="POST">POST</option>
                        </select>
                        <input
                          type="text"
                          aria-label="Parámetro query para GET"
                          disabled={apiMethod !== 'GET'}
                          value={apiQueryParam}
                          onChange={(e) => setApiQueryParam(e.target.value)}
                          placeholder="q"
                          className="flex-1 px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md disabled:bg-slate-100"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="titan-api-respath"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        Ruta JSON de respuesta (opcional)
                      </label>
                      <input
                        id="titan-api-respath"
                        type="text"
                        value={apiResponsePath}
                        onChange={(e) => setApiResponsePath(e.target.value)}
                        placeholder="data.summary"
                        className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </>
                )}

                <div className="sm:col-span-2 space-y-1.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-700 flex items-center gap-1">
                      <KeyRound className="w-3 h-3 text-slate-600" aria-hidden="true" />
                      <span>Credencial (solo en RAM del servidor; nunca en navegador)</span>
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setApiCredentialMode('key')}
                        className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                          apiCredentialMode === 'key'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        Clave directa
                      </button>
                      <button
                        type="button"
                        onClick={() => setApiCredentialMode('env')}
                        className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                          apiCredentialMode === 'env'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        Variable de entorno opcional
                      </button>
                    </div>
                  </div>

                  {apiCredentialMode === 'key' ? (
                    <input
                      type="password"
                      autoComplete="off"
                      aria-label="Clave API del conector"
                      value={apiKeyInput}
                      disabled={apiClearAuth}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      placeholder={
                        apiEditingId
                          ? 'Deja vacío para conservar la clave actual o escribe una nueva'
                          : 'Pega aquí tu clave gratuita (gsk_..., sk-or-v1-...) o deja vacío si no requiere'
                      }
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100"
                    />
                  ) : (
                    <input
                      type="text"
                      aria-label="Nombre de variable de entorno opcional"
                      value={apiEnvVarInput}
                      disabled={apiClearAuth}
                      onChange={(e) => setApiEnvVarInput(e.target.value)}
                      placeholder="Ej. GROQ_API_KEY o OPENROUTER_API_KEY"
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100"
                    />
                  )}

                  {apiEditingId && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        checked={apiClearAuth}
                        onChange={(e) => setApiClearAuth(e.target.checked)}
                      />
                      <span>Quitar credencial guardada en este conector</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setApiFormOpen(false);
                    setApiEditingId(null);
                    setApiKeyInput('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingApi}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {isSavingApi
                    ? 'Guardando...'
                    : apiEditingId
                      ? 'Actualizar conector'
                      : 'Guardar conector'}
                </button>
              </div>
            </form>
          )}

          {!localOnly && (
            <div className="space-y-1.5">
              {(runtimeData?.mcp?.providers.length ?? 0) === 0 &&
              (runtimeData?.mcp?.declarativeApis.length ?? 0) === 0 ? (
                <p className="text-[11px] text-slate-500">
                  No hay APIs externas conectadas todavía; TITÁN responde al 100% en local ($0). Usa{' '}
                  <strong>Agregar API</strong> para enlazar Groq, OpenRouter :free o una API JSON.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {(runtimeData?.mcp?.providers ?? []).map((prov) => {
                    const busy = apiBusyId === `provider:${prov.id}`;
                    const statusLabel = !prov.enabled
                      ? 'Pausada'
                      : !prov.configured
                        ? 'Sin clave'
                        : prov.inCooldown
                          ? 'Enfriando'
                          : 'Activa';
                    const statusClass = !prov.enabled
                      ? 'bg-slate-100 border-slate-300 text-slate-600'
                      : !prov.configured
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800';

                    return (
                      <li
                        key={`prov-${prov.id}`}
                        className="border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/40 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 truncate">
                            {prov.name}{' '}
                            <span className="font-mono text-[10px] text-slate-500">
                              ({prov.endpointHostPreview} · LLM)
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-600 font-mono truncate">
                            Modelo: {prov.defaultModel} ·{' '}
                            {prov.source === 'skill-package'
                              ? 'Skill .zip/.json'
                              : prov.source === 'env-auto'
                                ? 'Entorno detectado'
                                : 'Agregada en panel'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleToggleApiConnector(prov.id, 'provider', !prov.enabled)
                            }
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${statusClass}`}
                          >
                            {statusLabel}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Configurar ${prov.name}`}
                            onClick={() => openEditProviderForm(prov)}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          {!prov.ownerSkillId && (
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Eliminar ${prov.name}`}
                              onClick={() =>
                                void handleDeleteApiConnector(prov.id, 'provider', prov.name)
                              }
                              className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-200 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}

                  {(runtimeData?.mcp?.declarativeApis ?? []).map((api) => {
                    const busy = apiBusyId === `api:${api.id}`;
                    const enabled = api.enabled !== false;
                    return (
                      <li
                        key={`api-${api.id}`}
                        className="border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/40 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 truncate">
                            {api.name}{' '}
                            <span className="font-mono text-[10px] text-slate-500">
                              ({api.hostPreview} · {api.method ?? 'GET'})
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-600 font-mono truncate">
                            Tool: {api.toolName ?? api.id} ·{' '}
                            {api.hasAuth ? 'Con credencial' : 'Pública'} ·{' '}
                            {api.ownerSkillId ? 'Skill .zip/.json' : 'Agregada en panel'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleApiConnector(api.id, 'api', !enabled)}
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                              enabled
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-slate-100 border-slate-300 text-slate-600'
                            }`}
                          >
                            {enabled ? 'Activa' : 'Pausada'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Configurar ${api.name}`}
                            onClick={() => openEditDeclarativeApiForm(api)}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          {!api.ownerSkillId && (
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Eliminar ${api.name}`}
                              onClick={() =>
                                void handleDeleteApiConnector(api.id, 'api', api.name)
                              }
                              className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-700 hover:border-red-200 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>
    );
  };

  if (localOnly) {
    return (
      <div className="space-y-4 text-xs">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-700 space-y-1">
          <div className="font-semibold text-slate-900">Modo local aislado activo</div>
          <p>
            Cambia a <strong>Modo automático</strong> arriba para conectar con el servidor interno,
            Cloudflare Workers AI gratuito, conectores OpenRouter/Groq :free y entrenamiento en
            disco. Mientras tanto puedes importar o exportar paquetes{' '}
            <span className="font-mono">.zip</span> localmente aquí debajo.
          </p>
        </div>
        {renderSkillsZipManagerSection()}
      </div>
    );
  }

  const cf = runtimeData?.cloudflare;
  const freeProv = runtimeData?.freeLlmProvider;
  const usage = runtimeData?.neuronUsage;
  const cfg = runtimeData?.config;
  const storage = runtimeData?.storage;
  const training = runtimeData?.training;
  const dailyPercent =
    usage && usage.dailyLimit > 0
      ? Math.min(100, Math.round((usage.todayNeurons / usage.dailyLimit) * 100))
      : 0;
  const trainingQuotaPercent =
    training && training.effectiveCapBytes > 0
      ? Math.min(100, Math.round((training.usedTrainingBytes / training.effectiveCapBytes) * 100))
      : 0;

  return (
    <div className="space-y-5 text-xs">
      {statusFeedback && (
        <div
          className={`px-3.5 py-2.5 rounded-lg border text-xs ${
            statusFeedback.kind === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-slate-50 border-slate-200 text-slate-800'
          }`}
          role="status"
        >
          {statusFeedback.text}
        </div>
      )}

      {/* 1. Cloudflare Free Tier, Conector :free y Moderador de Neuronas */}
      <section className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Cloud className="w-4 h-4 text-blue-600" aria-hidden="true" />
              <span>Conectores gratuitos y moderador de neuronas</span>
            </h3>
            <p className="text-xs text-slate-600">
              {cf?.configured
                ? `${cf.mode === 'binding' ? 'Cloudflare binding env.AI activo' : `Cloudflare Worker conectado (${cf.workerHostPreview ?? 'Cloudflare'})`} · Modelo ${cf.model}`
                : freeProv?.configured
                  ? `${formatFreeProviderLabel(freeProv.providerKind)} conectado (${freeProv.model}) con tool calling.`
                  : 'Operando en respaldo natural local a costo cero ($0). Agrega o activa tus APIs gratuitas desde el Gestor de Skills y Plugins.'}
            </p>
          </div>
          <div className="text-right font-mono tabular-nums text-[11px] text-slate-600">
            <div>
              Hoy: <strong className="text-slate-900">{usage?.todayNeurons ?? 0}</strong> /{' '}
              {usage?.dailyLimit ?? 10000} neuronas
            </div>
            <div>
              Cuota gratis:{' '}
              <strong className="text-slate-900">{usage?.todayFreeRequests ?? 0}</strong>/
              {usage?.dailyRequestLimit ?? 45} pet. ·{' '}
              <strong className="text-slate-900">{usage?.todayFreeTokens ?? 0}</strong>/
              {usage?.dailyTokenLimit ?? 60000} tok.
            </div>
          </div>
        </div>

        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-600 transition-all duration-200"
            style={{ width: `${dailyPercent}%` }}
          />
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-700">
            Modo de consumo moderado
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'suave' as const,
                  title: 'Suave',
                  detail: 'Hasta 6 turnos de contexto y 320 tokens',
                },
                {
                  id: 'moderado' as const,
                  title: 'Moderado',
                  detail: '4 turnos de contexto y saludos en local',
                },
                {
                  id: 'ahorro' as const,
                  title: 'Ahorro',
                  detail: '2 turnos de contexto y prioridad local',
                },
              ] as const
            ).map((opt) => {
              const active = (cfg?.neuronMode ?? usage?.mode ?? 'moderado') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isSavingConfig}
                  onClick={() =>
                    void applyRuntimePatch(
                      { neuronMode: opt.id },
                      `Moderador ajustado a modo ${opt.title}.`
                    )
                  }
                  className={`text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50/60 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <div className="font-semibold text-xs">{opt.title}</div>
                  <div
                    className={`text-[11px] mt-0.5 ${active ? 'text-slate-200' : 'text-slate-600'}`}
                  >
                    {opt.detail}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-[11px]">
          <div>
            <div className="text-slate-500">Último turno</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {usage?.lastTurnNeurons ?? 0} neuronas
            </div>
          </div>
          <div>
            <div className="text-slate-500">Sesión actual</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {usage?.sessionNeurons ?? 0} ({usage?.sessionTurns ?? 0} turnos)
            </div>
          </div>
          <div>
            <div className="text-slate-500">Llamadas en nube hoy</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {usage?.todayExternalCalls ?? 0}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Ahorradas en local</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {usage?.todayLocalBypassedCalls ?? 0}
            </div>
          </div>
        </div>

        {runtimeData?.mcp && (
          <div className="pt-3 border-t border-slate-100 space-y-2 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-900">
                MCP Local Hub · Enrutamiento 1-salto y bucle acotado ({runtimeData.mcp.maxToolLoopSteps} pasos máx.)
              </div>
              <div className="font-mono tabular-nums text-slate-600">
                {runtimeData.mcp.configuredProvidersCount}/{runtimeData.mcp.providersCount} proveedores ·{' '}
                {runtimeData.mcp.toolsCount} tools · {runtimeData.mcp.declarativeApisCount} APIs
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {runtimeData.mcp.providers.map((prov) => (
                <div
                  key={prov.id}
                  className="border border-slate-200 rounded-lg px-2.5 py-2 bg-slate-50/50 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">{prov.name}</span>
                    <span
                      className={`text-[10px] font-medium whitespace-nowrap ${
                        !prov.enabled
                          ? 'text-slate-500'
                          : !prov.configured
                            ? 'text-amber-700'
                            : prov.inCooldown
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                      }`}
                    >
                      {!prov.enabled
                        ? 'Pausado'
                        : !prov.configured
                          ? 'Sin clave'
                          : prov.inCooldown
                            ? 'En pausa breve'
                            : 'Activo'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-600 font-mono truncate">
                    {prov.defaultModel} · {prov.latencyProfile}
                  </div>
                </div>
              ))}
            </div>
            <div className="text-[10px] text-slate-500 font-mono tabular-nums">
              Turnos MCP: {runtimeData.mcp.routingMetrics.totalRoutedTurns} · Failovers 1-salto:{' '}
              {runtimeData.mcp.routingMetrics.failoverHopsUsed} · Llamadas tools:{' '}
              {runtimeData.mcp.routingMetrics.toolCallsSucceeded}/
              {runtimeData.mcp.routingMetrics.toolCallsTotal}
            </div>
          </div>
        )}
      </section>

      {/* 2. Modo de servidor interno (Web / APK / .exe) y ruta de almacenamiento */}
      <section className="border border-slate-200 rounded-xl p-4 bg-white space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-slate-700" aria-hidden="true" />
              <span>Servidor local (APK / .exe) y almacenamiento externo</span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Define dónde guarda TITÁN sesiones, caché e índices entrenados en carpeta local o
              unidad externa conectada.
            </p>
          </div>
          <span className="text-[11px] font-medium text-slate-700 whitespace-nowrap">
            {storage?.writable ? 'Ruta escribible' : 'Sin permisos de escritura'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'web' as const, label: 'Servidor Web' },
              { id: 'apk' as const, label: 'Interno APK (Android)' },
              { id: 'exe' as const, label: 'Interno .exe (Escritorio)' },
            ] as const
          ).map((modeOpt) => {
            const active = (cfg?.runtimeMode ?? 'web') === modeOpt.id;
            return (
              <button
                key={modeOpt.id}
                type="button"
                disabled={isSavingConfig}
                onClick={() =>
                  void applyRuntimePatch(
                    { runtimeMode: modeOpt.id },
                    `Perfil de servidor ajustado a ${modeOpt.label}.`
                  )
                }
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {modeOpt.label}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void applyRuntimePatch(
              { customStoragePath: storagePathInput },
              'Ruta de almacenamiento local/externo verificada y aplicada.'
            );
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            aria-label="Ruta local o de almacenamiento externo"
            value={storagePathInput}
            onChange={(e) => setStoragePathInput(e.target.value)}
            placeholder="/storage/emulated/0/TitanIA o D:\\TitanData"
            className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={isSavingConfig}
            className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            Aplicar ruta
          </button>
        </form>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-[11px]">
          <div>
            <div className="text-slate-500">Uso total TITÁN</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {formatStorageSize(storage?.usedByTitanBytes)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Sesiones y caché</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {formatStorageSize(
                (storage?.usedSessionsBytes ?? 0) + (storage?.usedCacheBytes ?? 0)
              )}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Índice entrenado</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {formatStorageSize(storage?.usedTrainingBytes)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Libre en unidad</div>
            <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {formatStorageSize(storage?.freeDeviceBytes)}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Entrenamiento local incremental con cuota máxima */}
      <section className="border border-slate-200 rounded-xl p-4 bg-white space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-slate-700" aria-hidden="true" />
              <span>Entrenamiento local incremental controlado</span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Indexa en segundo plano charlas guardadas, caché verificada y decisiones sin bloquear
              la conversación ni superar la cuota asignada.
            </p>
          </div>
          <span className="text-[11px] font-medium text-slate-700 whitespace-nowrap">
            {formatTrainingStatusEs(training?.status)}
          </span>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label
              htmlFor="titan-training-quota-mb"
              className="block text-[11px] font-medium text-slate-700 mb-1"
            >
              Cuota máxima asignada (MB)
            </label>
            <input
              id="titan-training-quota-mb"
              type="number"
              min={1}
              max={102400}
              value={quotaMbInput}
              onChange={(e) => setQuotaMbInput(e.target.value)}
              className="w-32 px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <button
            type="button"
            disabled={isSavingConfig}
            onClick={() =>
              void applyRuntimePatch(
                { trainingQuotaMb: Number(quotaMbInput) || 256 },
                `Cuota máxima de entrenamiento actualizada a ${Number(quotaMbInput) || 256} MB.`
              )
            }
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            Guardar cuota
          </button>

          <div className="flex items-center gap-1.5">
            {(
              [
                { label: '128 MB', mb: 128 },
                { label: '512 MB', mb: 512 },
                { label: '2 GB', mb: 2048 },
              ] as const
            ).map((preset) => (
              <button
                key={preset.mb}
                type="button"
                onClick={() => setQuotaMbInput(String(preset.mb))}
                className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="sm:ml-auto flex items-center gap-2">
            {training?.status === 'running' ? (
              <button
                type="button"
                onClick={() => void handleStopTraining()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-900 bg-amber-100 border border-amber-300 rounded-lg hover:bg-amber-200 cursor-pointer whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Detener</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isTriggeringTraining}
                onClick={() => void handleStartTraining()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Iniciar entrenamiento</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[11px] text-slate-600">
            <span>{training?.currentStage || 'Listo para iniciar ciclo incremental'}</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {training?.progressPercent ?? 0}%
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-slate-900 transition-all duration-200"
              style={{ width: `${training?.progressPercent ?? 0}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 font-mono tabular-nums">
            <span>
              Registros: {training?.indexedEntriesCount ?? 0} · Vocabulario:{' '}
              {training?.vocabularySize ?? 0}
            </span>
            <span>
              Espacio: {formatStorageSize(training?.usedTrainingBytes)} /{' '}
              {formatStorageSize(training?.effectiveCapBytes)} ({trainingQuotaPercent}%)
            </span>
          </div>
        </div>
      </section>

      {/* 4. Catálogo bajo demanda free-llm-models */}
      <section className="border border-slate-200 rounded-xl p-4 bg-white space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" aria-hidden="true" />
              <span>Catálogo de modelos gratuitos (free-llm-models)</span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Carga bajo demanda sin inflar el arranque. Prioriza opciones a costo cero según tu
              modo de neuronas y distingue conexiones activas de referencias de catálogo.
            </p>
          </div>
          <button
            type="button"
            disabled={catalogLoading}
            onClick={() => void loadFreeCatalogOnDemand()}
            className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {catalogLoading
              ? 'Consultando...'
              : catalogOpen
                ? 'Actualizar catálogo'
                : 'Consultar catálogo gratuito'}
          </button>
        </div>

        {catalogOpen && (
          <div className="space-y-3 pt-1 border-t border-slate-100">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadFreeCatalogOnDemand({ q: catalogQuery, provider: catalogProvider });
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                aria-label="Buscar modelo o capacidad gratuita"
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                placeholder="Buscar por modelo o capacidad (ej. code, llama, fast)..."
                className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <select
                aria-label="Filtrar por proveedor gratuito"
                value={catalogProvider}
                onChange={(e) => {
                  const nextProv = e.target.value;
                  setCatalogProvider(nextProv);
                  void loadFreeCatalogOnDemand({ q: catalogQuery, provider: nextProv });
                }}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">Todos los proveedores</option>
                <option value="titan-local">TITÁN Local</option>
                <option value="cloudflare">Cloudflare Workers AI</option>
                <option value="groq">Groq (referencia)</option>
                <option value="openrouter">OpenRouter :free (referencia)</option>
                <option value="cerebras">Cerebras (referencia)</option>
                <option value="nvidia-nim">NVIDIA NIM (referencia)</option>
                <option value="github-models">GitHub Models (referencia)</option>
                <option value="google-ai-studio">Google AI Studio (referencia)</option>
              </select>
              <button
                type="submit"
                disabled={catalogLoading}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                Filtrar
              </button>
            </form>

            {catalogData?.priority1Summary && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 space-y-1">
                <div className="font-semibold text-slate-900">
                  Prioridad 1 · Filtro por gratuidad ($0), ligereza, velocidad y consumo ({catalogData.priority1Summary.keptCount} ligeros seleccionados, {catalogData.priority1Summary.excludedHeavyCount} de carga alta omitidos · tope {catalogData.priority1Summary.maxAllowedBand})
                </div>
                {catalogData.recommendation?.honestSummary && (
                  <div className="text-[11px] text-slate-700 leading-relaxed">
                    {catalogData.recommendation.honestSummary}
                  </div>
                )}
              </div>
            )}

            {catalogData?.priority2TaskGroups && catalogData.priority2TaskGroups.length > 0 ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold text-slate-900">
                    Prioridad 2 · Top 2–3 mejores opciones por categoría
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCatalogTaskFilter('')}
                      className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                        catalogTaskFilter === ''
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Todas las tareas
                    </button>
                    {catalogData.priority2TaskGroups.map((g) => (
                      <button
                        key={g.taskId}
                        type="button"
                        onClick={() => setCatalogTaskFilter(g.taskId)}
                        className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                          catalogTaskFilter === g.taskId
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {g.taskLabel} ({g.models.slice(0, 3).length})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {catalogData.priority2TaskGroups
                    .filter((g) => !catalogTaskFilter || g.taskId === catalogTaskFilter)
                    .map((group) => (
                      <div
                        key={group.taskId}
                        className="border border-slate-200 rounded-lg p-3 bg-slate-50/40 space-y-2"
                      >
                        <div>
                          <div className="font-semibold text-slate-900 text-xs">
                            {group.taskLabel}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {group.taskDescription}
                          </div>
                        </div>
                        <ul className="space-y-1.5">
                          {group.models.slice(0, 3).map((m, idx) => (
                            <li
                              key={`${group.taskId}-${m.provider}-${m.id}`}
                              className="bg-white border border-slate-200/80 rounded-md p-2 text-[11px] space-y-0.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-slate-900 truncate">
                                  #{idx + 1} {m.name} ({m.id})
                                </span>
                                <span
                                  className={`font-medium whitespace-nowrap ${
                                    m.connectionState === 'active-now'
                                      ? 'text-emerald-700'
                                      : m.connectionState === 'requires-free-config'
                                        ? 'text-blue-700'
                                        : 'text-slate-500'
                                  }`}
                                >
                                  {m.connectionState === 'active-now'
                                    ? 'En vivo ahora'
                                    : m.connectionState === 'requires-free-config'
                                      ? 'Requiere Worker Cloudflare'
                                      : 'Solo catálogo'}
                                </span>
                              </div>
                              <div className="text-slate-600">
                                {m.providerName}
                                {m.loadLabel ? ` · ${m.loadLabel}` : ''}
                                {m.speedLabel ? ` · ${m.speedLabel}` : ''}
                              </div>
                              {(m.shortLiveHint || m.setupRequirement) && (
                                <div className="text-slate-500">
                                  {m.shortLiveHint ?? m.setupRequirement}
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                </div>
              </div>
            ) : (
              !catalogLoading && (
                <p className="text-xs text-slate-500">
                  No se encontraron modelos gratuitos con ese filtro.
                </p>
              )
            )}
          </div>
        )}
      </section>

      {/* 5. Gestor de Importar / Exportar Skills y Plugins en .zip / .json */}
      {renderSkillsZipManagerSection()}
    </div>
  );
};


import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Cpu,
  HardDrive,
  History,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { createTitanCore } from '../titan/titanCore';
import type {
  TitanNeuronMode,
  TitanNeuronUsageSummary,
} from '../titan/titanNeuronModerator';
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
  neuronUsage?: TitanNeuronUsageSummary;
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
  const [catalogData, setCatalogData] = useState<{
    meta?: { totalModels: number; totalProviders: number };
    recommendation?: {
      honestSummary: string;
      bestActiveModel?: { id: string; name: string };
      recommendedCloudflareModel?: { id: string; name: string } | null;
    };
    models?: Array<{
      id: string;
      name: string;
      provider: string;
      providerName: string;
      contextWindow: string;
      freeTierLimit: string;
      neuronCostBand: string;
      connectionState: 'active-now' | 'requires-free-config' | 'catalog-only';
      connectionNote: string;
    }>;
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

  const loadRuntimeState = useCallback(async () => {
    if (localOnly) return;
    try {
      const url = `${apiBaseUrl}/api/titan/runtime-config?sessionId=${encodeURIComponent(sessionId)}`;
      const res = await fetch(url);
      if (!res.ok) return;
      const data = (await res.json()) as RuntimeConfigPayload;
      if (data && data.config) {
        setRuntimeData(data);
        setStoragePathInput(data.config.customStoragePath || data.config.resolvedStorageDir);
        setQuotaMbInput(String(data.config.trainingQuotaMb));
      }
    } catch {
      // Mantiene vista limpia si el navegador corre aislado sin servidor HTTP
    }
  }, [apiBaseUrl, localOnly, sessionId]);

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

  if (localOnly) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-700 space-y-1">
        <div className="font-semibold text-slate-900">Modo local aislado activo</div>
        <p>
          Cambia a <strong>Modo automático</strong> arriba para conectar con el servidor interno,
          Cloudflare Workers AI gratuito, rutas APK/.exe y entrenamiento incremental en disco.
        </p>
      </div>
    );
  }

  const cf = runtimeData?.cloudflare;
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

      {/* 1. Cloudflare Free Tier y Moderador de Neuronas */}
      <section className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Cloud className="w-4 h-4 text-blue-600" aria-hidden="true" />
              <span>Cloudflare gratuito y moderador de neuronas</span>
            </h3>
            <p className="text-xs text-slate-600">
              {cf?.configured
                ? `${cf.mode === 'binding' ? 'Binding env.AI activo' : `Worker HTTP conectado (${cf.workerHostPreview ?? 'Cloudflare'})`} · Modelo ${cf.model}`
                : 'Sin Worker configurado en servidor: operando en respaldo natural local a costo cero.'}
            </p>
          </div>
          <div className="text-right font-mono tabular-nums text-[11px] text-slate-600">
            <div>
              Hoy: <strong className="text-slate-900">{usage?.todayNeurons ?? 0}</strong> /{' '}
              {usage?.dailyLimit ?? 10000} neuronas
            </div>
            <div>Restantes: {usage?.remainingTodayNeurons ?? 10000}</div>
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

            {catalogData?.recommendation?.honestSummary && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800">
                {catalogData.recommendation.honestSummary}
              </div>
            )}

            {catalogData?.models && catalogData.models.length > 0 ? (
              <ul className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white max-h-64 overflow-y-auto">
                {catalogData.models.map((m) => (
                  <li
                    key={`${m.provider}-${m.id}`}
                    className="p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">
                        {m.name}{' '}
                        <span className="font-mono text-[11px] text-slate-500">({m.id})</span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {m.providerName} · Ventana {m.contextWindow} · Consumo {m.neuronCostBand} ·{' '}
                        {m.freeTierLimit}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap ${
                        m.connectionState === 'active-now'
                          ? 'text-emerald-700'
                          : m.connectionState === 'requires-free-config'
                            ? 'text-blue-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {m.connectionState === 'active-now'
                        ? 'Activo ahora'
                        : m.connectionState === 'requires-free-config'
                          ? 'Requiere Worker Cloudflare'
                          : 'Solo catálogo'}
                    </span>
                  </li>
                ))}
              </ul>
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
    </div>
  );
};


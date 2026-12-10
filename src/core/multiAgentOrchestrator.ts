import { buildBudgetedContext } from './contextManager.ts';
import type {
  BatchDialogueOptions,
  BatchDialogueResultItem,
  BatchDialogueSummary,
  CrewRoundtableRequest,
  CrewRoundtableResponse,
  DialogueRequest,
  DialogueResponse,
  NormalizedDialogueContext,
  RoundtableParticipantInput,
  SpecialistActivationPlan,
  TurnSpecialistCategory,
} from './dialogueTypes.ts';
import { buildInstantReasoningFallback } from './reasoningChain.ts';
import {
  buildGuaranteedLocalReply,
  buildSingleTurnFloor11Trace,
  buildTurnMaturityTrace,
} from './systemMaturity.ts';
import {
  classifyFourCoreRouting,
  runSelectiveCrossCoreConsultation,
} from '../titan/titanFourCores.ts';
import {
  findRelevantWorldFacts,
  resolveCharacterKnowledge,
  WORLD_PILLARS,
} from './worldKnowledge.ts';

/**
 * ORQUESTADOR MULTI-AGENTE — PISOS 6 AL 11
 *
 * Permite ejecutar múltiples charlas de personajes en paralelo con concurrencia
 * controlada y timeout por tarea usando `Promise.allSettled`.
 * Si una tarea falla o excede el tiempo, cae a respaldo local determinista
 * validado con razonamiento acotado y trazabilidad de Piso 11 sin afectar al resto.
 */

export interface DialogueRunner {
  replyTo(request: DialogueRequest): Promise<DialogueResponse>;
}

const DEFAULT_CONCURRENCY_LIMIT = 3;
const MAX_CONCURRENCY_LIMIT = 5;
const MAX_BATCH_SIZE = 8;
const DEFAULT_TASK_TIMEOUT_MS = 4500;

export type { SpecialistActivationPlan, TurnSpecialistCategory };

function normalizeExpertQuery(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const SPECIALIST_POOL_FACTUAL = ['robina', 'hacker', 'cartografo', 'nerea', 'jinbo'];
const SPECIALIST_POOL_ART = ['broko', 'robina', 'nerea', 'cartografo'];
const SPECIALIST_POOL_CASUAL = ['vega', 'broko', 'choppo', 'beto'];

function pickActiveBotsFromCandidates(
  candidates: string[],
  preferredOrder: string[],
  maxCount: number
): { activeBotIds: string[]; dormantBotIds: string[] } {
  const uniqueCandidates = Array.from(new Set(candidates.filter(Boolean)));
  if (uniqueCandidates.length <= maxCount) {
    return { activeBotIds: uniqueCandidates, dormantBotIds: [] };
  }

  const active: string[] = [];
  for (const pref of preferredOrder) {
    if (uniqueCandidates.includes(pref) && !active.includes(pref)) {
      active.push(pref);
      if (active.length >= maxCount) break;
    }
  }
  for (const cand of uniqueCandidates) {
    if (active.length >= maxCount) break;
    if (!active.includes(cand)) active.push(cand);
  }

  const activeSet = new Set(active);
  return {
    activeBotIds: active,
    dormantBotIds: uniqueCandidates.filter((id) => !activeSet.has(id)),
  };
}

/**
 * Clasifica la intención del turno para activar solo los especialistas de diálogo necesarios
 * y mantener el resto en reposo cuando `selectiveRouting` está activo.
 */
export function classifyDialogueExperts(
  message: string,
  options: {
    candidateBotIds?: string[];
    hasSceneDanger?: boolean;
  } = {}
): SpecialistActivationPlan {
  const norm = normalizeExpertQuery(message || '');
  const candidates =
    Array.isArray(options.candidateBotIds) && options.candidateBotIds.length > 0
      ? options.candidateBotIds
      : ['vega', 'robina', 'nerea', 'morgana', 'jinbo'];

  const fourCores = classifyFourCoreRouting(message || '', {
    hasGameContext: Boolean(options.hasSceneDanger),
  });
  const crossConsultation = runSelectiveCrossCoreConsultation(fourCores, message || '');

  const isTechnicalIsolatedCore =
    fourCores.onePieceIsolated &&
    (fourCores.primaryCore === 'programacion' || fourCores.primaryCore === 'soluciones-errores');

  const hasTacticalOrPlanCue =
    Boolean(options.hasSceneDanger) ||
    (!isTechnicalIsolatedCore &&
      /\b(tormenta|emboscada|patrulla|ataque|combate|batalla|coordinar|planificar|organizar|mision|flota|peligro)\b/.test(
        norm
      ));
  const isGreetingOnly =
    /^(hola|buenas|buenos dias|buenas tardes|buenas noches|que tal|que mas|hey|saludos)\b/.test(norm) &&
    !hasTacticalOrPlanCue;
  const isCoordination = !isGreetingOnly && hasTacticalOrPlanCue;
  const isArtOrMusic =
    !isTechnicalIsolatedCore &&
    /\b(musica|cancion|melodia|violin|ilustracion|dibujo|pintura|boceto|imagen|arte|poema|historia|cuento)\b/.test(
      norm
    );
  const isDataOrLore =
    !isTechnicalIsolatedCore &&
    /\b(poneglifo|siglo vacio|historia|mapa|ruta|corriente|donde|quien|cuando|por que|explica|investiga|verifica|confirma|busca|clave|codigo)\b/.test(
      norm
    );

  if (isCoordination) {
    const picked = pickActiveBotsFromCandidates(candidates, candidates, Math.min(4, candidates.length));
    return {
      category: 'coordinacion-tareas',
      activeBotIds: picked.activeBotIds,
      dormantBotIds: picked.dormantBotIds,
      maxConcurrentAgents: Math.min(4, Math.max(1, picked.activeBotIds.length)),
      skipHeavyTools: false,
      reason: 'Escena táctica o coordinación: múltiples especialistas activos según rol.',
      activeCore: fourCores.primaryCore,
      fourCores,
      crossConsultation,
    };
  }

  if (isArtOrMusic) {
    const picked = pickActiveBotsFromCandidates(candidates, SPECIALIST_POOL_ART, 2);
    return {
      category: 'creacion-arte',
      activeBotIds: picked.activeBotIds,
      dormantBotIds: picked.dormantBotIds,
      maxConcurrentAgents: Math.min(2, Math.max(1, picked.activeBotIds.length)),
      skipHeavyTools: false,
      reason: 'Intención creativa/artística: solo especialistas afines activos.',
      activeCore: fourCores.primaryCore,
      fourCores,
      crossConsultation,
    };
  }

  if (isDataOrLore) {
    const picked = pickActiveBotsFromCandidates(candidates, SPECIALIST_POOL_FACTUAL, 2);
    return {
      category: 'consulta-datos',
      activeBotIds: picked.activeBotIds,
      dormantBotIds: picked.dormantBotIds,
      maxConcurrentAgents: Math.min(2, Math.max(1, picked.activeBotIds.length)),
      skipHeavyTools: false,
      reason: 'Consulta de datos/lore: especialistas informativos activos y resto en reposo.',
      activeCore: fourCores.primaryCore,
      fourCores,
      crossConsultation,
    };
  }

  const picked = pickActiveBotsFromCandidates(candidates, SPECIALIST_POOL_CASUAL, 1);
  return {
    category: 'charla-casual',
    activeBotIds: picked.activeBotIds,
    dormantBotIds: picked.dormantBotIds,
    maxConcurrentAgents: 1,
    skipHeavyTools: true,
    reason: 'Charla casual: un solo interlocutor activo y herramientas pesadas en reposo.',
    activeCore: fourCores.primaryCore,
    fourCores,
    crossConsultation,
  };
}

function clampConcurrency(value?: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return DEFAULT_CONCURRENCY_LIMIT;
  }
  return Math.max(1, Math.min(MAX_CONCURRENCY_LIMIT, Math.floor(value)));
}

function buildEmergencyFallbackResponse(
  request: DialogueRequest,
  reason: string,
  startedAt: number
): DialogueResponse {
  const resolved = resolveCharacterKnowledge({
    botId: request.botId,
    botName: request.botName,
    role: request.role,
    tone: request.tone,
    subjectType: request.subjectType,
    npcRole: request.npcRole,
    botPersonality: request.botPersonality,
    botRank: request.botRank,
    botActivityState: request.botActivityState,
  });

  const message =
    typeof request.message === 'string' && request.message.trim().length > 0
      ? request.message.trim()
      : 'Atento a la situación.';

  const normMsg = normalizeExpertQuery(message);
  const isTrivialCasualFallback =
    /^(hola|buenas|buenos dias|buenas tardes|buenas noches|que tal|que mas|adios|chao|hasta luego|gracias)\b/.test(
      normMsg
    ) && normMsg.length <= 40;

  const facts = isTrivialCasualFallback
    ? []
    : findRelevantWorldFacts(message, resolved.profile, 2).map((f) => ({
        id: f.id,
        topic: f.topic,
        summary: f.firstPersonFact,
      }));

  const normalizedContext: NormalizedDialogueContext = {
    message,
    botName: resolved.effectiveName,
    role: resolved.effectiveRole,
    tone: resolved.effectiveTone,
    mood: typeof request.mood === 'string' && request.mood.trim() ? request.mood.trim() : 'neutral',
    affinityBand: 'cordial',
    rawSceneState: request.sceneState,
    characterId: resolved.profile.id,
    subjectType: resolved.subjectType,
    isCatalogCharacter: resolved.isCatalogCharacter,
    isCrewMember: resolved.profile.isCrewMember,
    botRank: request.botRank?.trim() || undefined,
    botActivityState: request.botActivityState?.trim() || undefined,
    characterSpeechStyle: resolved.profile.speechStyle,
    characterCatchphrases: resolved.profile.catchphrases,
    characterQuirks: resolved.profile.quirks,
    characterReactionAngles: resolved.profile.reactionAngles,
    characterWorldLink: resolved.profile.worldLink,
    characterSampleReplies: resolved.profile.sampleReplies,
    worldSummary: `${WORLD_PILLARS.compactSummary} ${WORLD_PILLARS.protagonistArc}`,
    relevantWorldFacts: facts,
    toolObservations: [],
    history: Array.isArray(request.history) ? request.history.slice(-4) : [],
    hasExplicitHistory: Array.isArray(request.history) && request.history.length > 0,
    sessionKey: request.sessionId || (request.botId ? `bot:${request.botId}` : undefined),
    maxHistoryTurns: 8,
    source: request.source?.trim() || 'multi-agent',
    forceFallback: true,
    toolsConfig: request.tools,
  };

  const reasoningChain = buildInstantReasoningFallback(normalizedContext, startedAt, true);
  normalizedContext.reasoningChain = reasoningChain;

  const budget = buildBudgetedContext(normalizedContext);
  const local = buildGuaranteedLocalReply(normalizedContext);
  const maturity = buildTurnMaturityTrace({
    guardStatus: local.guardStatus,
    fallbackUsed: true,
    contextBudget: budget.metrics,
    reasoningStepsCount: reasoningChain.steps.length,
    hasAdaptiveLearning: false,
  });
  const floor11 = buildSingleTurnFloor11Trace({
    subjectType: resolved.subjectType,
    aptitudeScore: 50,
    roleMatched: resolved.profile.title,
    fallbackUsed: true,
    guardStatus: local.guardStatus,
  });

  return {
    reply: local.reply,
    tone: local.tone,
    status: 'fallback',
    metadata: {
      botName: normalizedContext.botName,
      characterId: normalizedContext.characterId,
      subjectType: resolved.subjectType,
      isCatalogCharacter: normalizedContext.isCatalogCharacter,
      isCrewMember: normalizedContext.isCrewMember,
      worldTopicsUsed: facts.map((f) => f.id),
      mood: normalizedContext.mood,
      affinityBand: normalizedContext.affinityBand,
      contextBudget: budget.metrics,
      guardStatus: local.guardStatus,
      toolsUsed: [],
      toolMetrics: {
        invokedCount: 0,
        succeededCount: 0,
        failedCount: 0,
        totalToolLatencyMs: 0,
      },
      reasoningSteps: reasoningChain.steps,
      recommendedAction: reasoningChain.recommendedAction,
      reasoningLatencyMs: reasoningChain.latencyMs,
      maturity,
      floor11,
      source: normalizedContext.source,
      provider: 'local-fallback',
      fallbackUsed: true,
      fallbackReason: reason,
      intentDetected: local.intentDetected,
      historyUsedCount: normalizedContext.history.length,
      sessionKey: normalizedContext.sessionKey,
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    },
  };
}

function runWithTaskTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout de tarea multi-agente (${timeoutMs} ms)`));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

/**
 * Ejecuta múltiples peticiones de diálogo con concurrencia acotada y aislamiento de fallos.
 */
export async function askManyBots(
  runner: DialogueRunner,
  requests: DialogueRequest[],
  options: BatchDialogueOptions = {}
): Promise<BatchDialogueSummary> {
  const startedAt = Date.now();
  const safeRequests = Array.isArray(requests) ? requests.slice(0, MAX_BATCH_SIZE) : [];

  if (safeRequests.length === 0) {
    return {
      totalTasks: 0,
      succeededCount: 0,
      fallbackCount: 0,
      totalLatencyMs: 0,
      results: [],
    };
  }

  const candidateBotIds = safeRequests.map(
    (req, idx) => req?.botId?.trim() || req?.botName?.trim() || `agente-${idx + 1}`
  );
  const sampleMsg = safeRequests[0]?.message ?? '';
  const hasDanger = safeRequests.some((req) => {
    const s = req?.sceneState;
    return typeof s === 'object' && s !== null && s.dangerLevel === 'alto';
  });
  const expertRouting = classifyDialogueExperts(sampleMsg, {
    candidateBotIds,
    hasSceneDanger: hasDanger,
  });

  const activeSet = new Set(expertRouting.activeBotIds);
  const activeRequests = options.selectiveRouting
    ? safeRequests
        .filter((req, idx) => activeSet.has(candidateBotIds[idx]))
        .map((req) =>
          expertRouting.skipHeavyTools
            ? { ...req, tools: { ...(req.tools ?? {}), enabled: false } }
            : req
        )
    : safeRequests;

  const concurrencyLimit = options.selectiveRouting
    ? Math.min(clampConcurrency(options.concurrencyLimit), expertRouting.maxConcurrentAgents)
    : clampConcurrency(options.concurrencyLimit);
  const taskTimeoutMs = Math.max(150, options.taskTimeoutMs ?? DEFAULT_TASK_TIMEOUT_MS);
  const orderedResults: BatchDialogueResultItem[] = new Array(activeRequests.length);
  let cursor = 0;

  async function worker() {
    while (cursor < activeRequests.length) {
      const currentIndex = cursor;
      cursor += 1;
      const request = activeRequests[currentIndex];
      const taskStart = Date.now();
      const targetBotId =
        request?.botId?.trim() || request?.botName?.trim() || `agente-${currentIndex + 1}`;

      try {
        const response = await runWithTaskTimeout(runner.replyTo(request), taskTimeoutMs);
        orderedResults[currentIndex] = {
          index: currentIndex,
          ok: response.status === 'ok',
          botId: response.metadata.characterId || targetBotId,
          response,
        };
      } catch (error) {
        const reason =
          error instanceof Error ? error.message : 'Fallo inesperado en tarea concurrente';
        const safeResponse = buildEmergencyFallbackResponse(request, reason, taskStart);
        orderedResults[currentIndex] = {
          index: currentIndex,
          ok: false,
          botId: safeResponse.metadata.characterId || targetBotId,
          response: safeResponse,
        };
      }
    }
  }

  const workerCount = Math.min(concurrencyLimit, Math.max(1, activeRequests.length));
  await Promise.allSettled(Array.from({ length: workerCount }, () => worker()));

  const succeededCount = orderedResults.filter((item) => item.response.status === 'ok').length;
  const fallbackCount = orderedResults.length - succeededCount;

  return {
    totalTasks: orderedResults.length,
    succeededCount,
    fallbackCount,
    totalLatencyMs: Date.now() - startedAt,
    results: orderedResults,
    expertRouting,
  };
}

function normalizeParticipant(
  participant: string | RoundtableParticipantInput
): RoundtableParticipantInput {
  if (typeof participant === 'string') {
    return { botId: participant.trim() };
  }
  return participant;
}

/**
 * Coordina una mesa redonda donde varios personajes del mundo responden
 * a una misma escena o pregunta conservando memoria, herramientas, razonamiento y voz propia.
 */
export async function runCrewRoundtable(
  runner: DialogueRunner,
  params: CrewRoundtableRequest
): Promise<CrewRoundtableResponse> {
  const startedAt = Date.now();
  const rawParticipants = Array.isArray(params.participants)
    ? params.participants.slice(0, MAX_BATCH_SIZE)
    : [];

  const sessionPrefix = params.sessionPrefix?.trim();

  const requests: DialogueRequest[] = rawParticipants.map((item) => {
    const p = normalizeParticipant(item);
    const derivedSessionId =
      p.sessionId?.trim() || (sessionPrefix && p.botId ? `${sessionPrefix}:${p.botId}` : undefined);

    return {
      botId: p.botId,
      botName: p.botName,
      role: p.role,
      sessionId: derivedSessionId,
      tone: p.tone,
      mood: p.mood,
      affinity: p.affinity,
      subjectType: p.subjectType,
      npcRole: p.npcRole,
      botPersonality: p.botPersonality,
      botRank: p.botRank,
      botActivityState: p.botActivityState,
      sceneState: params.sceneState,
      message: params.message,
      source: params.source?.trim() || 'roundtable',
      forceFallback: params.forceFallback,
      tools: params.tools,
    };
  });

  const batch = await askManyBots(runner, requests, {
    concurrencyLimit: params.concurrencyLimit,
    taskTimeoutMs: params.taskTimeoutMs,
    selectiveRouting: params.selectiveRouting,
  });

  const lead = batch.results[0];
  const briefSummary = batch.results
    .map((item) => {
      const compactReply =
        item.response.reply.length > 90
          ? `${item.response.reply.slice(0, 87).trim()}...`
          : item.response.reply;
      return `${item.response.metadata.botName}: ${compactReply}`;
    })
    .join(' | ');

  return {
    topicMessage: params.message,
    leadSpeakerId: lead?.botId ?? 'none',
    leadSpeakerName: lead?.response.metadata.botName ?? 'Sin participantes',
    leadReply: lead?.response.reply ?? '',
    briefSummary,
    totalLatencyMs: Date.now() - startedAt,
    responses: batch.results,
    ...(batch.expertRouting ? { expertRouting: batch.expertRouting } : {}),
  };
}

/**
 * Crea un orquestador ligado a una instancia de motor de diálogo.
 */
export function createMultiAgentOrchestrator(runner: DialogueRunner) {
  return {
    askManyBots(requests: DialogueRequest[], options?: BatchDialogueOptions) {
      return askManyBots(runner, requests, options);
    },
    runCrewRoundtable(params: CrewRoundtableRequest) {
      return runCrewRoundtable(runner, params);
    },
  };
}

import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  extractUserConfirmedStatements,
  normalizeGreetingForMatch,
  resolveConversationFocus,
  sanitizeExtractedEntity,
} from '../core/contextManager.ts';
import { isRealWorldFactualQuestion } from '../core/fallbackResponder.ts';
import {
  inspectHealthyResponse,
  type HealthyInspectionReport,
} from '../core/hallucinationGuard.ts';
import { createInMemoryStore } from '../core/memoryStore.ts';
import {
  classifyChatMessageIntent,
  composePersonalizedChatReply,
  formatEvidenceWithPersonality,
  isDescriptiveWorldQuestion,
  parseAttachmentNoticeFromMessage,
  resolveFollowUpSearchIntent,
  resolveTitanPersonality,
  sanitizeFinalChatReply,
  type ChatIntentClassification,
  type FollowUpSearchResolution,
} from '../titan/titanPersonalities.ts';
import { buildEvidenceDiagnosticsFromDeliberation } from '../titan/titanDeliberation.ts';
import {
  classifyFourCoreRouting,
  runSelectiveCrossCoreConsultation,
  type TitanCoreSpecialistId,
  type TitanCrossCoreConsultationResult,
  type TitanFourCoreActivation,
} from '../titan/titanFourCores.ts';
import type {
  TitanChatAttachmentPayload,
  TitanConsultOptions,
  TitanDeliberationConsultResult,
} from '../titan/titanTypes.ts';
import { hasExternalModelConfigured } from './geminiAdapter.ts';
import {
  buildTitanCloudflarePromptContext,
  type TitanCloudflareAdapter,
} from './titanCloudflareAdapter.ts';
import {
  createAdapterForMcpProvider,
  executeTitanSafeChatTool,
  type FreeToolCallingGenerateResult,
  type TitanFreeToolCallingAdapter,
} from './titanFreeToolCallingAdapter.ts';
import {
  sanitizeProviderErrorMessage,
  type McpOptionalWebSearchRunner,
  type McpRuntimeStorageSnapshot,
  type McpToolRuntimeContext,
  type TitanLocalMcpHub,
} from '../titan/localMcpHub.ts';
import {
  createTitanNeuronModerator,
  normalizeNeuronMode,
  type TitanNeuronMode,
  type TitanNeuronModerator,
  type TitanNeuronTurnDecision,
  type TitanNeuronUsageSummary,
} from '../titan/titanNeuronModerator.ts';
import type { TitanSkillPackageManager } from '../titan/titanSkillPackageManager.ts';

export { resolveFollowUpSearchIntent as resolveFollowUpSearchQuery };

const TITAN_CHAT_SESSION_STORE = createInMemoryStore(8);
const DEFAULT_NEURON_MODERATOR = createTitanNeuronModerator();

export interface TitanGeneralChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface TitanGeneralChatSource {
  title: string;
  uri: string;
}

export interface TitanGeneralChatRequest {
  message: string;
  history?: TitanGeneralChatTurn[];
  userName?: string;
  sessionId?: string;
  includeSources?: boolean;
  deepResearch?: boolean;
  personalityId?: string;
  customPersonality?: string;
  attachment?: TitanChatAttachmentPayload;
  neuronMode?: TitanNeuronMode;
  autoSelectFreeModel?: boolean;
  cloudflareAdapter?: TitanCloudflareAdapter;
  freeToolAdapter?: TitanFreeToolCallingAdapter;
  localMcpHub?: TitanLocalMcpHub;
  mcpPreferredProvider?: string;
  mcpFetchImpl?: typeof fetch;
  webSearchRunner?: McpOptionalWebSearchRunner;
  storageStatusProvider?: () => McpRuntimeStorageSnapshot;
  skillPackageManager?: TitanSkillPackageManager;
  neuronModerator?: TitanNeuronModerator;
  trainedHintProvider?: (query: string) => string[];
  consultRunner?: (
    query: string,
    options?: TitanConsultOptions
  ) => Promise<TitanDeliberationConsultResult>;
}

export type TitanChatExpertCategory =
  | 'charla-casual'
  | 'consulta-datos'
  | 'creacion-arte'
  | 'coordinacion-tareas';

export interface TitanChatExpertRoute {
  category: TitanChatExpertCategory;
  activeModules: string[];
  dormantModules: string[];
  skipDeliberation: boolean;
  skipExternalSearch: boolean;
  historyWindowSize: number;
  reason: string;
  activeCore?: TitanCoreSpecialistId;
  fourCores?: TitanFourCoreActivation;
  crossConsultation?: TitanCrossCoreConsultationResult;
}

export interface TitanGeneralChatResponse {
  ok: true;
  reply: string;
  model: string;
  sources: TitanGeneralChatSource[];
  latencyMs: number;
  fallbackUsed?: boolean;
  activeCore?: TitanCoreSpecialistId;
  fourCores?: TitanFourCoreActivation;
  crossConsultation?: TitanCrossCoreConsultationResult;
  healthyInspection?: Omit<HealthyInspectionReport, 'reply' | 'action'>;
  expertRouting?: TitanChatExpertRoute;
  toolCallsExecuted?: Array<{
    toolName: string;
    ok: boolean;
    summary: string;
  }>;
  freeProviderNotice?: string;
  mcpRouting?: {
    hubUsed: boolean;
    primaryProvider: string;
    usedProvider: string;
    failoverHopUsed: boolean;
    failoverReason?: string;
    candidateOrder: string[];
    agentLoopSteps: number;
  };
  neuronModeration?: TitanNeuronTurnDecision & {
    usage: TitanNeuronUsageSummary;
  };
  freeModelSkill?: {
    toolName: 'free_llm_models';
    action: string;
    recommendedModelId: string;
    activeNowCount: number;
    catalogCount: number;
    cloudflareConfigured: boolean;
    summary: string;
    priority1?: {
      maxAllowedBand: string;
      keptCount: number;
      excludedHeavyCount: number;
      topModels: Array<{
        id: string;
        provider: string;
        loadLabel: string;
        speedLabel: string;
        connectionState: string;
        setupRequirement: string;
      }>;
    };
    priority2TaskGroups?: Array<{
      taskId: string;
      taskLabel: string;
      topModelId: string;
      modelsCount: number;
      models: Array<{
        id: string;
        provider: string;
        loadLabel: string;
        speedLabel: string;
        shortLiveHint: string;
        connectionState: string;
      }>;
    }>;
  };
  deliberation?: {
    consultId: string;
    serverTimestamp: string;
    sourceOrigin: 'live-web' | 'cache' | 'offline-fallback';
    providersUsed?: string[];
    confidenceScore: number;
    confidenceBand: 'alta' | 'media' | 'baja';
    rigorScore: number;
    cacheHit: boolean;
    faultsCount: number;
    learningApplied: boolean;
  };
}

const TITAN_GENERAL_SYSTEM_INSTRUCTION = [
  'Eres TITÁN, un interlocutor cercano, lúcido y natural en español.',
  'Responde directamente al mensaje real del usuario y al hilo de la conversación.',
  'Reglas estrictas de comportamiento:',
  '1. Cero plantillas ni muletillas de catálogo: no repitas la frase del usuario como eco, no uses encabezados fijos ("Según lo que contrasté:", "Dato verificado:", "Evidencia insuficiente:", "Te soy sincero:"), ni empujes hacia "¿qué quieres resolver?" o "¿qué duda tienes?".',
  '2. NO asumas ningún rol de ficción, personajes marítimos, piratas ni universos de juego (salvo que el usuario pregunte explícitamente por ellos, y en ese caso responde de manera objetiva e informativa). Nunca mezcles roleplay ni ficción con hechos concretos del mundo real.',
  '3. No menciones funciones internas, rutas de archivos, variables de entorno ni detalles de arquitectura.',
  '4. Si recibes contexto de verificación previo, respeta los hechos aceptados, incluye los matices necesarios con naturalidad y no presentes como confirmados datos marcados como no verificados.',
  '5. Si preguntan por hechos reales, cifras, fechas o actualidad sin fuente verificada ni certeza suficiente, NUNCA inventes ni adivines datos ni cites reportes inexistentes: dilo de forma simple, directa y natural.',
].join('\n');

const TITAN_DIRECT_FALLBACK_INSTRUCTION = [
  'Eres TITÁN, un interlocutor cercano, lúcido y directo.',
  'Responde siempre en español natural a partir del mensaje real y del hilo activo, sin plantillas prearmadas ni chistes de catálogo.',
  'Si te preguntan por un hecho concreto, dato real o tema de actualidad sin fuente verificada ni certeza, di con sencillez que no tienes confirmación suficiente antes que inventar o adivinar.',
  'Nunca mezcles roleplay ni ficción con respuestas factuales ni ofrezcas información incierta como confirmada.',
].join('\n');

function sanitizeChatHistory(raw?: TitanGeneralChatTurn[]): TitanGeneralChatTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (turn): turn is TitanGeneralChatTurn =>
        Boolean(turn) &&
        (turn.role === 'user' || turn.role === 'assistant') &&
        typeof turn.text === 'string' &&
        turn.text.trim().length > 0
    )
    .slice(-8)
    .map((turn) => ({
      role: turn.role,
      text: turn.text.trim().slice(0, 900),
    }));
}

export function routeTitanChatExperts(
  rawMessage: string,
  options?: {
    includeSources?: boolean;
    deepResearch?: boolean;
    hasAttachment?: boolean;
    attachment?: TitanChatAttachmentPayload;
    history?: TitanGeneralChatTurn[];
    precomputedFourCores?: TitanFourCoreActivation;
    precomputedFollowUp?: FollowUpSearchResolution;
  }
): TitanChatExpertRoute {
  const norm = rawMessage
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const fourCores = options?.precomputedFourCores ?? classifyFourCoreRouting(rawMessage);
  const crossConsultation = runSelectiveCrossCoreConsultation(fourCores, rawMessage);
  const coreModules = fourCores.activeCores.map((id) => `core:${id}`);
  const dormantCoreModules = fourCores.dormantCores.map((id) => `core:${id}`);

  const hasAttachment =
    Boolean(options?.hasAttachment) ||
    Boolean(options?.attachment) ||
    /\n?\[Adjunto\s+(?:Fotos|Cámara|Camara|Archivos)\s*:/i.test(rawMessage);

  if (hasAttachment) {
    return {
      category: 'charla-casual',
      activeModules: ['intent-router', ...coreModules, 'attachment-inspector', 'context-focus', 'personality-voice', 'safety-guard'],
      dormantModules: [...dormantCoreModules, 'search-cache', 'live-web-search', 'critical-tribunal', 'moderate-learning', 'media-arte', 'task-coordinator'],
      skipDeliberation: true,
      skipExternalSearch: true,
      historyWindowSize: 4,
      reason: 'Adjunto local detectado: solo lectura local y voz de personalidad activas.',
      activeCore: fourCores.primaryCore,
      fourCores,
      crossConsultation,
    };
  }

  const asksExplicitWebSearch =
    options?.includeSources === true ||
    options?.deepResearch === true ||
    /\b(busca en internet|investiga en fuentes|fuentes web|en linea)\b/.test(norm);

  const wantsFreeModelSkill =
    fourCores.primaryCore !== 'one-piece-juego' && isFreeLlmCatalogQuery(rawMessage);

  if (wantsFreeModelSkill) {
    return {
      category: 'coordinacion-tareas',
      activeModules: [
        'intent-router',
        ...coreModules,
        'skill:free-llm-models',
        'neuron-moderator',
        'context-focus',
        'personality-voice',
        'safety-guard',
      ],
      dormantModules: [
        ...dormantCoreModules,
        'search-cache',
        'live-web-search',
        'critical-tribunal',
        'moderate-learning',
        'media-arte',
        'task-coordinator',
      ],
      skipDeliberation: true,
      skipExternalSearch: true,
      historyWindowSize: 4,
      reason: 'Consulta de catálogo gratuito y selección de modelo: activada skill free-llm-models bajo demanda.',
      activeCore: fourCores.primaryCore,
      fourCores,
      crossConsultation,
    };
  }

  if (
    !asksExplicitWebSearch &&
    (fourCores.primaryCore === 'programacion' ||
      fourCores.primaryCore === 'soluciones-errores' ||
      fourCores.primaryCore === 'one-piece-juego')
  ) {
    const category: TitanChatExpertCategory =
      fourCores.activeCores.includes('programacion') ? 'coordinacion-tareas' : 'charla-casual';
    return {
      category,
      activeModules: ['intent-router', ...coreModules, 'context-focus', 'personality-voice', 'safety-guard'],
      dormantModules: [
        ...dormantCoreModules,
        'search-cache',
        'live-web-search',
        'critical-tribunal',
        'moderate-learning',
        'media-arte',
        ...(fourCores.activeCores.includes('programacion') ? [] : ['task-coordinator']),
      ],
      skipDeliberation: true,
      skipExternalSearch: true,
      historyWindowSize: 6,
      reason: crossConsultation.triggered
        ? `${fourCores.reason} ${crossConsultation.reason}`
        : fourCores.reason,
      activeCore: fourCores.primaryCore,
      fourCores,
      crossConsultation,
    };
  }

  const precomputedFollowUp =
    options?.precomputedFollowUp ?? resolveFollowUpSearchIntent(rawMessage, options?.history);
  const intentClassification = classifyChatMessageIntent(rawMessage, {
    history: options?.history,
    attachment: options?.attachment,
    precomputedFollowUp,
    fourCores,
  });

  const isFast = isFastDirectChatPrompt(rawMessage, {
    ...options,
    precomputedFollowUp,
    precomputedClassification: intentClassification,
  });
  if (!isFast || options?.includeSources === true || options?.deepResearch === true) {
    return {
      category: 'consulta-datos',
      activeModules: [
        'intent-router',
        ...coreModules,
        'context-focus',
        'search-cache',
        'live-web-search',
        'critical-tribunal',
        'moderate-learning',
        'personality-voice',
        'safety-guard',
      ],
      dormantModules: [...dormantCoreModules, 'media-arte', 'task-coordinator'],
      skipDeliberation: false,
      skipExternalSearch: false,
      historyWindowSize: 8,
      reason:
        intentClassification.intentClass === 'descriptive-definition'
          ? 'Pregunta descriptiva o enciclopédica: módulos de búsqueda y contraste activos.'
          : 'Consulta factual o verificación abierta: módulos de búsqueda y tribunal activos.',
      activeCore: fourCores.primaryCore,
      fourCores,
      crossConsultation,
    };
  }

  const isCreativeCue =
    intentClassification.intentClass === 'creative-request' ||
    (/\b(crea|crear|genera|generar|dibuja|dibujar|ilustra|compone|componer)\b/.test(norm) &&
      /\b(imagen|imagenes|ilustracion|dibujo|pintura|boceto|portada|musica|cancion|pista|banda sonora|partitura|audio)\b/.test(
        norm
      ));
  if (isCreativeCue) {
    return {
      category: 'creacion-arte',
      activeModules: ['intent-router', ...coreModules, 'context-focus', 'media-arte', 'personality-voice', 'safety-guard'],
      dormantModules: [...dormantCoreModules, 'search-cache', 'live-web-search', 'critical-tribunal', 'moderate-learning', 'task-coordinator'],
      skipDeliberation: true,
      skipExternalSearch: true,
      historyWindowSize: 6,
      reason: 'Intención creativa: solo especialista de arte/audio y guía de herramientas activos.',
      activeCore: fourCores.primaryCore,
      fourCores,
      crossConsultation,
    };
  }

  const isCoordinationCue =
    /\b(canvas|diapositiva|diapositivas|presentacion|coordinar|checklist|flujo de trabajo)\b/.test(
      norm
    );
  if (isCoordinationCue) {
    return {
      category: 'coordinacion-tareas',
      activeModules: ['intent-router', ...coreModules, 'context-focus', 'task-coordinator', 'personality-voice', 'safety-guard'],
      dormantModules: [...dormantCoreModules, 'search-cache', 'live-web-search', 'critical-tribunal', 'moderate-learning', 'media-arte'],
      skipDeliberation: true,
      skipExternalSearch: true,
      historyWindowSize: 6,
      reason: 'Coordinación o Canvas: solo planificador ligero activo; búsqueda y multimedia en reposo.',
      activeCore: fourCores.primaryCore,
      fourCores,
      crossConsultation,
    };
  }

  return {
    category: 'charla-casual',
    activeModules: ['intent-router', ...coreModules, 'context-focus', 'personality-voice', 'safety-guard'],
    dormantModules: [...dormantCoreModules, 'skill:free-llm-models', 'search-cache', 'live-web-search', 'critical-tribunal', 'moderate-learning', 'media-arte', 'task-coordinator'],
    skipDeliberation: true,
    skipExternalSearch: true,
    historyWindowSize: 6,
    reason: 'Charla casual u opinión: solo enrutador, foco breve y personalidad activos; resto en reposo.',
    activeCore: fourCores.primaryCore,
    fourCores,
    crossConsultation,
  };
}

export function isFreeLlmCatalogQuery(rawMessage: string): boolean {
  const norm = rawMessage
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!norm) return false;
  return /\b(free[- ]llm[- ]models|modelos?\s+gratuit[oa]s?|llms?\s+gratuit[oa]s?|modelos?\s+gratis|que\s+modelo\s+(?:de\s+ia\s+|llm\s+)?(?:usar|recomiendas|tienes|esta\s+activo|hay|conviene)|cual\s+modelo\s+(?:es\s+mejor|conviene|ahorra|gasta\s+menos)|proveedores?\s+gratuit[oa]s?|cloudflare\s+workers?\s+ai|openrouter|cerebras|nvidia\s+nim|github\s+models|groq|ahorrar\s+neuronas|cuantas\s+neuronas|consumo\s+de\s+neuronas)\b/.test(
    norm
  );
}

export function isFastDirectChatPrompt(
  rawMessage: string,
  options?: {
    includeSources?: boolean;
    deepResearch?: boolean;
    hasAttachment?: boolean;
    attachment?: TitanChatAttachmentPayload;
    history?: TitanGeneralChatTurn[];
    precomputedFollowUp?: FollowUpSearchResolution;
    precomputedClassification?: ChatIntentClassification;
  }
): boolean {
  if (
    options?.hasAttachment ||
    options?.attachment ||
    /\n?\[Adjunto\s+(?:Fotos|Cámara|Camara|Archivos)\s*:/i.test(rawMessage)
  ) {
    return true;
  }

  if (options?.includeSources === true || options?.deepResearch === true) {
    return false;
  }

  const confirmedCheck = extractUserConfirmedStatements(rawMessage);
  const normCheck = rawMessage
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const asksExplicitSearch =
    /\b(busca|buscalo|buscala|buscame|investiga|averigua|verifica|confirma si|es verdad que|es cierto que|en que fecha|cuando lo dijo|de donde sale)\b/.test(
      normCheck
    );

  if (!asksExplicitSearch && (confirmedCheck.isAssertionOrConfirmation || confirmedCheck.isClarifiedQuoteOrRemark)) {
    return true;
  }

  const isConversationalOpinionOrMeta =
    /\b(tu opinion|cual es tu opinion|que opinas|que piensas|te parece|como ves|por que dudas|suenas|pareces|tu postura)\b/.test(
      normCheck
    ) &&
    !/\b(busca|buscalo|buscala|investiga|averigua|verifica|confirma|fuente|fuentes|presidente|presidenta|elecciones|capital|habitantes|en que ano|cuantos)\b/.test(
      normCheck
    );
  if (!asksExplicitSearch && isConversationalOpinionOrMeta) {
    return true;
  }

  const followUp = options?.precomputedFollowUp ?? resolveFollowUpSearchIntent(rawMessage, options?.history);
  if (followUp.needsTopicClarification) {
    return true;
  }
  if ((followUp.isFollowUpWithoutSubject || followUp.isRefinement) && followUp.resolvedFromHistory) {
    if (followUp.isClarification && !followUp.isSearchIntent && !asksExplicitSearch) {
      return true;
    }
    const priorIsFast = isFastDirectChatPrompt(followUp.resolvedQuery);
    if (!priorIsFast || followUp.isSearchIntent || isFactualOrRealWorldQuery(followUp.resolvedQuery)) {
      return false;
    }
    return true;
  }

  const norm = normCheck;
  const plain = norm.replace(/[¿?¡!,.;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const collapsed = normalizeGreetingForMatch(rawMessage);
  if (!plain && !collapsed) return true;

  // Saludos, despedidas y charla casual breve (tolerando letras estiradas como "Holaa", "Buenass", "Heyyyy")
  if (
    /^(h?ola|buenas|buenos dias|buenas tardes|buenas noches|wenas|que tal|que mas|que hubo|quiubo|hey|ey|saludos|adios|chao|hasta luego|nos vemos|bye|gracias|muchas gracias|mil gracias|te lo agradezco|ok|vale|listo|perfecto|genial|dale|de una)\b(?:\s+(?:titan|amigo|parcero|que tal|como estas|como vas|todo bien))?\s*$/.test(
      collapsed
    )
  ) {
    return true;
  }

  // Preguntas de estado, reciprocidad, jerga coloquial, elogios y risas
  if (
    /^(?:(?:h?ola|buenas|buenos dias|buenas tardes|buenas noches|hey|ey)\s+)?(?:como estas|como vas|como andas|que tal|todo bien|bien y tu|bien y vos|que haces|quien eres|como te llamas|que eres|que puedes hacer|para que sirves|como funcionas|ayuda|cuentame un chiste|dime un chiste|dime algo curioso|motivame)\b/.test(
      collapsed
    ) &&
    collapsed.length <= 72
  ) {
    return true;
  }

  if (
    /^(?:que\s+)?(chimba|nota|bacano|chevere|brutal|genial|excelente|increible|super|tremendo|perfecto|crack|maquina|teso|buenisimo|me encanta|que bueno|jaja+|haha+|jeje+|uf+|wao+|wow+)\b/.test(
      collapsed
    ) &&
    collapsed.length <= 48
  ) {
    return true;
  }

  // Pronombres aislados o interjecciones sin sujeto factual ("¿Qué es esto?", "¿Por qué?", "eso")
  if (
    /^(?:que es\s+)?(esto|eso|aquello|algo|nada|aqui|alla|por que|porque|y eso|a ver|dime|cuentame|explica|explicame|m+|eh+)$/.test(
      collapsed
    )
  ) {
    return true;
  }

  // Fecha / hora / aritmética simple directa (sin capturar "¿En qué fecha ocurrió...?")
  if (
    /(?:^|\b)(?:que dia es(?:\s+hoy)?|fecha de hoy|dia de hoy|que hora es(?:\s+hoy)?|que fecha es(?:\s+hoy)?)\b/.test(
      plain
    )
  ) {
    return true;
  }
  if (/^(?:cuanto es\s*)?-?\d+(?:\.\d+)?\s*[+\-*/x]\s*-?\d+(?:\.\d+)?(?:\s*=)?\??$/.test(norm)) {
    return true;
  }

  // Redacción personal, ideas, chistes o meta-preguntas sobre el asistente sin pedir hechos externos
  if (
    /\b(chiste|broma|hazme reir|redacta|escribe un correo|mensaje corto|saludo|felicitacion|lluvia de ideas|dame \d+ ideas|consejo personal|opinion)\b/.test(
      norm
    )
  ) {
    return true;
  }

  if (isFreeLlmCatalogQuery(rawMessage)) {
    return true;
  }

  // Si contiene señales claras de consulta factual, actualidad, ciencia, búsqueda o fuentes, pasa por búsqueda + deliberación
  if (isFactualOrRealWorldQuery(rawMessage)) {
    return false;
  }

  // Todo lo demás breve o conversacional cotidiano evita búsquedas lentas e irrelevantes
  return true;
}

export function isFactualOrRealWorldQuery(rawMessage: string): boolean {
  const norm = rawMessage
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (!norm) return false;
  if (/\n?\[Adjunto\s+(?:Fotos|Cámara|Camara|Archivos)\s*:/i.test(rawMessage)) {
    return false;
  }
  const plain = norm.replace(/[¿?¡!,.;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (
    /(?:^|\b)(?:que dia es(?:\s+hoy)?|fecha de hoy|dia de hoy|que hora es(?:\s+hoy)?|que fecha es(?:\s+hoy)?)\b/.test(
      plain
    )
  ) {
    return false;
  }
  if (/^(?:cuanto es\s*)?-?\d+(?:\.\d+)?\s*[+\-*/x]\s*-?\d+(?:\.\d+)?(?:\s*=)?\??$/.test(norm)) {
    return false;
  }
  if (/^(?:que es\s+)?(esto|eso|aquello|algo|nada|aqui|alla|por que|porque|y eso|a ver|dime|cuentame|explica|explicame|mmm+|eh+)$/.test(plain)) {
    return false;
  }
  if (
    /^(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches|hey)\s+)?(?:como estas|como vas|como andas|que tal|todo bien|bien y tu|bien y vos|que haces|quien eres|como te llamas|que eres|que puedes hacer|para que sirves|como funcionas|ayuda|cuentame un chiste|dime un chiste|dime algo curioso|motivame)\b/.test(
      plain
    ) &&
    plain.length <= 72
  ) {
    return false;
  }

  if (
    /\b(tu opinion|que opinas|que piensas|te parece|como ves|lo mejor de|lo peor de|eso que dijiste|por que dijiste|por que dudas|suenas|pareces)\b/.test(
      norm
    ) &&
    !/\b(busca|investiga|averigua|verifica|confirma|fuente|fuentes|presidente|elecciones|capital|habitantes|en que ano)\b/.test(
      norm
    )
  ) {
    return false;
  }

  if (isFreeLlmCatalogQuery(rawMessage)) {
    return false;
  }

  if (isRealWorldFactualQuestion(rawMessage) || isDescriptiveWorldQuestion(rawMessage)) {
    return true;
  }

  return /\b(busca|buscalo|buscala|buscame|buscar|investiga|investigalo|investigala|investigar|averigua|averigualo|averiguar|verifica|verificalo|verificar|confirma|confirmalo|confirmar|comprueba|comprobalo|indaga|quien es|quienes son|quien fue|quien gano|quien gobierna|quien ocupa|quien descubrio|quien invento|quien dijo|que dijo|que declaro|que anuncio|que paso con|como quedo|cual fue el resultado|es verdad que|es cierto que|que es|que son|cual es|cuales son|que significa|como funciona|como evoluciono|cuando fue|cuando es|cuando ocurrio|cuando termino|cuando empezo|en que fecha|en que ano|donde queda|donde esta|cuanto cuesta|cuanto mide|cuantos habitantes|a que se dedica|que cargo tiene|que cargo ocupa|que hace ahora|y ahora que hace|que esta haciendo|precio|cotizacion|dolar|clima|temperatura|pronostico|noticia|noticias|presidente|presidenta|primer ministro|primera ministra|canciller|elecciones|votacion|votaciones|votos|congreso|senado|reforma|declaro|declaracion|declaraciones|capital|poblacion|habitantes|moneda|actual|actualmente|reciente|2024|2025|2026|2027|wikipedia|wikidata|github|openalex|hacker news|historia de|definicion de|datos sobre|comparativa|estadistica|porcentaje|fuente|fuentes|enlace|enlaces|referencia|investigacion|estudio|estudios|energia|fotosintesis|cuentame sobre|hablame de|que sabes de|explicame que es)\b/.test(
    norm
  );
}

export function shouldExposeChatSources(
  rawMessage: string,
  options?: { includeSources?: boolean; deepResearch?: boolean }
): boolean {
  if (options?.includeSources === true || options?.deepResearch === true) {
    return true;
  }
  const norm = rawMessage
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  return /\b(fuente|fuentes|enlace|enlaces|link|links|referencia|referencias|bibliografia|cita bibliografica|citas bibliograficas|citar fuentes|url|urls|de donde sacaste|de donde sale|basado en que|con fuentes|con enlaces|mostrar fuentes|muestra las fuentes|dame fuentes|dame enlaces|pasame el link|pasame los links|sitios web|paginas web|deep research)\b/.test(
    norm
  );
}

export function stripUnsolicitedSourceBlocks(rawText: string): string {
  if (!rawText) return '';
  let cleaned = rawText
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)\s]+\)/gi, '$1')
    .replace(/\(\s*https?:\/\/[^)\s]+\s*\)/gi, '')
    .replace(/(?:,\s*|\s+)sitio oficial:\s*https?:\/\/\S+/gi, '')
    .replace(/\s+https?:\/\/[^\s)]+/gi, '')
    .replace(
      /(?:\r?\n){1,2}(?:\*\*|__)?(?:Fuentes|Referencias|Enlaces|Bibliograf[ií]a|Sitios consultados)(?:\*\*|__)?\s*:[\s\S]*$/i,
      ''
    )
    .trim();
  cleaned = cleaned.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/\s+([.,;!?])/g, '$1').trim();
  return cleaned || rawText.trim();
}

function extractGroundingSources(response: unknown): TitanGeneralChatSource[] {
  const candidate = (
    response as {
      candidates?: Array<{
        groundingMetadata?: {
          groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }>;
    }
  )?.candidates?.[0];
  const chunks = candidate?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];

  const seen = new Set<string>();
  const sources: TitanGeneralChatSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({
      title: chunk?.web?.title?.trim() || uri,
      uri,
    });
    if (sources.length >= 4) break;
  }
  return sources;
}

function mergeSources(
  primary: TitanGeneralChatSource[],
  secondary: TitanGeneralChatSource[]
): TitanGeneralChatSource[] {
  const seen = new Set<string>();
  const merged: TitanGeneralChatSource[] = [];
  for (const src of [...primary, ...secondary]) {
    const uri = src?.uri?.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    merged.push({ title: src.title?.trim() || uri, uri });
    if (merged.length >= 5) break;
  }
  return merged;
}

function extractResponseText(response: unknown): string {
  const res = response as {
    text?: string;
    candidates?: Array<{
      finishReason?: string;
      content?: {
        parts?: Array<{ text?: string; thought?: boolean }>;
      };
    }>;
  };

  const directText = typeof res?.text === 'string' ? res.text.trim() : '';
  if (directText) return directText;

  const parts = res?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const joined = parts
      .filter((part) => !part?.thought && typeof part?.text === 'string')
      .map((part) => part.text!.trim())
      .filter(Boolean)
      .join('\n')
      .trim();
    if (joined) return joined;
  }

  return '';
}

function extractFinishReason(response: unknown): string | undefined {
  const res = response as {
    promptFeedback?: { blockReason?: string };
    candidates?: Array<{ finishReason?: string }>;
  };
  return res?.candidates?.[0]?.finishReason || res?.promptFeedback?.blockReason;
}

export function buildGeneralChatFallbackReply(
  rawMessage: string,
  _reason?: string,
  personalityOptions?: {
    personalityId?: string;
    customPersonality?: string;
    attachment?: TitanChatAttachmentPayload;
    history?: TitanGeneralChatTurn[];
    userName?: string;
    fourCores?: TitanFourCoreActivation;
    crossConsultation?: TitanCrossCoreConsultationResult;
    precomputedFollowUp?: FollowUpSearchResolution;
  }
): string {
  const personality = resolveTitanPersonality(
    personalityOptions?.personalityId,
    personalityOptions?.customPersonality
  );
  return composePersonalizedChatReply({
    message: rawMessage,
    personality,
    attachment: personalityOptions?.attachment,
    history: personalityOptions?.history,
    userName: personalityOptions?.userName,
    fourCores: personalityOptions?.fourCores,
    crossConsultation: personalityOptions?.crossConsultation,
    precomputedFollowUp: personalityOptions?.precomputedFollowUp,
  });
}

async function runFreeLlmModelsSkillIfTriggered(params: {
  message: string;
  isCatalogQuery: boolean;
  neuronMode: TitanNeuronMode;
  remainingDailyNeurons: number;
  dailyLimit: number;
  cloudflareConfigured: boolean;
  activeCloudflareModel?: string;
  freeToolProviderKind?: string;
  freeToolProviderConfigured?: boolean;
  freeToolModel?: string;
  activeCore: TitanCoreSpecialistId;
  autoSelectFreeModel?: boolean;
}): Promise<{
  triggered: boolean;
  selectedCloudflareModel?: string;
  naturalReply?: string;
  contextHints: string[];
  skillMeta?: TitanGeneralChatResponse['freeModelSkill'];
}> {
  const needsLowNeuronAutoModel =
    Boolean(params.autoSelectFreeModel) &&
    params.cloudflareConfigured &&
    (params.neuronMode === 'ahorro' || params.remainingDailyNeurons < 300);

  if (!params.isCatalogQuery && !needsLowNeuronAutoModel) {
    return { triggered: false, contextHints: [] };
  }

  // Carga estrictamente bajo demanda (sin inflar arranque ni turnos comunes)
  const [{ createTitanSkillRegistry }, catalogMod] = await Promise.all([
    import('../core/toolRegistry.ts'),
    import('../titan/titanFreeLlmModels.ts'),
  ]);

  const norm = params.message
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const matchedProvider = /\bgroq\b/.test(norm)
    ? 'groq'
    : /\bopenrouter\b/.test(norm)
      ? 'openrouter'
      : /\bcerebras\b/.test(norm)
        ? 'cerebras'
        : /\bnvidia\b/.test(norm)
          ? 'nvidia-nim'
          : /\bgithub\b/.test(norm)
            ? 'github-models'
            : /\b(google ai|gemini)\b/.test(norm)
              ? 'google-ai-studio'
              : /\bcloudflare\b/.test(norm)
                ? 'cloudflare'
                : /\b(local|sin conexion)\b/.test(norm)
                  ? 'titan-local'
                  : undefined;

  const asksChatTask = /\b(charla|conversacion|hablar)\b/.test(norm);
  const asksCodeTask = /\b(codigo|programar|programacion|typescript|python)\b/.test(norm);
  const asksReasoningTask = /\b(razonamiento|complejo|logica|soluciones)\b/.test(norm);
  const taskMatchCount = [asksChatTask, asksCodeTask, asksReasoningTask].filter(Boolean).length;

  const matchedCap =
    taskMatchCount > 1
      ? undefined
      : asksCodeTask
        ? 'code'
        : asksReasoningTask
          ? 'reasoning'
          : /\b(rapido|ligero|ahorro|neuronas)\b/.test(norm)
            ? 'fast'
            : undefined;

  const runtimeCtx = {
    cloudflareConfigured: params.cloudflareConfigured,
    activeCloudflareModel: params.activeCloudflareModel,
    neuronMode: params.neuronMode,
    remainingDailyNeurons: params.remainingDailyNeurons,
  };

  const skillRegistry = createTitanSkillRegistry({
    freeLlmRuntimeProvider: () => runtimeCtx,
  });

  const action = /\bproveedores?\b/.test(norm)
    ? 'providers'
    : matchedProvider || matchedCap
      ? 'search'
      : 'prioritized';

  const toolRecord = await skillRegistry.runTool(
    'free_llm_models',
    {
      action,
      provider: matchedProvider,
      capability: matchedCap,
      coreId: params.activeCore,
      limit: 6,
    },
    {
      message: params.message,
      characterId: 'titan',
      botName: 'TITÁN',
    }
  );

  const rec = await catalogMod.recommendFreeModelsForTitan({
    neuronMode: params.neuronMode,
    remainingDailyNeurons: params.remainingDailyNeurons,
    cloudflareConfigured: params.cloudflareConfigured,
    activeCloudflareModel: params.activeCloudflareModel,
    activeCore: params.activeCore,
    query: params.message,
  });
  const catalogMeta = await catalogMod.getFreeLlmCatalogMeta();

  const selectedCloudflareModel =
    params.cloudflareConfigured && (params.autoSelectFreeModel || params.neuronMode === 'ahorro')
      ? rec.recommendedCloudflareModel?.id ?? params.activeCloudflareModel
      : params.activeCloudflareModel;

  if (!params.isCatalogQuery) {
    return {
      triggered: true,
      selectedCloudflareModel,
      contextHints: [rec.honestSummary],
    };
  }

  // Si pidió un proveedor o capacidad específica, aplicamos Prioridad 1 sobre ese subconjunto y luego Prioridad 2 (máx 2-3 por tarea)
  let activePriority1List = rec.priority1FilteredModels;
  let activePriority1Summary = rec.priority1Summary;
  let activePriority2Groups = rec.priority2TaskGroups;

  if (matchedProvider || matchedCap) {
    const providerFiltered = await catalogMod.filterFreeLlmModels(
      {
        provider: matchedProvider,
        capability: matchedCap,
        limit: 12,
      },
      runtimeCtx
    );
    const prioritizedSub = catalogMod.prioritizeEfficientFreeModels(providerFiltered, {
      neuronMode: params.neuronMode,
      remainingDailyNeurons: params.remainingDailyNeurons,
      activeCore: params.activeCore,
      query: params.message,
      includeMediumFallback: true,
    });
    const finalSubList =
      prioritizedSub.filteredModels.length > 0 ? prioritizedSub.filteredModels : providerFiltered;
    if (finalSubList.length > 0) {
      activePriority1List = finalSubList;
      activePriority1Summary = {
        maxAllowedBand: prioritizedSub.maxAllowedBand,
        totalFreeCandidates: providerFiltered.length,
        keptCount: finalSubList.length,
        excludedHeavyCount: prioritizedSub.excludedHeavyIds.length,
        excludedModelIds: prioritizedSub.excludedHeavyIds,
        criteriaOrder: rec.priority1Summary.criteriaOrder,
      };
      activePriority2Groups = catalogMod.groupFilteredModelsByTask(finalSubList, 3);
    }
  }

  const topEfficiencyLabels = activePriority1List
    .slice(0, 3)
    .map((m) => `${m.id} (${m.loadLabel.toLowerCase()}, ${m.speedLabel.toLowerCase()})`)
    .join(', ');

  const taskTopLines = activePriority2Groups.map((group) => {
    const picks = group.models
      .slice(0, 3)
      .map((m) => `${m.id} (${m.shortLiveHint})`)
      .join(' · ');
    return `- ${group.taskLabel}: ${picks}`;
  });

  const lines: string[] = [];

  // Prioridad 1 corta: gratuidad ($0), ligereza, velocidad, carga y moderación de consumo
  const omittedNote =
    activePriority1Summary.excludedHeavyCount > 0
      ? ` (omití ${activePriority1Summary.excludedHeavyCount} de carga alta para cuidar ${params.remainingDailyNeurons} neuronas en modo ${params.neuronMode})`
      : ` (modo ${params.neuronMode}, ${params.remainingDailyNeurons} neuronas disponibles)`;
  lines.push(
    `Filtré primero por gratuidad ($0), ligereza, velocidad y bajo consumo${omittedNote}. Encabezan: ${topEfficiencyLabels}.`
  );

  // Prioridad 2 corta: solo top 2 a 3 por categoría
  if (taskTopLines.length > 0) {
    lines.push(`Top corto por tipo de tarea:\n${taskTopLines.join('\n')}`);
  }

  // Estado honesto en vivo (sin usar términos internos restringidos)
  if (params.freeToolProviderConfigured) {
    lines.push(
      `En vivo opera ahora ${params.freeToolProviderKind} (${params.freeToolModel}) con soporte de funciones y titan-respaldo-natural sin costo.`
    );
  } else if (params.cloudflareConfigured) {
    lines.push(
      `En vivo opera Cloudflare Workers AI (${params.activeCloudflareModel || selectedCloudflareModel}) y titan-respaldo-natural sin red.`
    );
  } else {
    lines.push(
      `Ahora opera directo titan-respaldo-natural sin red ni claves; Cloudflare Workers AI o proveedores como OpenRouter (:free) y Groq requieren su clave gratuita en el servidor.`
    );
  }

  const naturalReply = lines.join('\n\n');
  const summaryText = toolRecord.ok ? toolRecord.summary : rec.honestSummary;

  return {
    triggered: true,
    selectedCloudflareModel,
    naturalReply,
    contextHints: [
      naturalReply,
      `Resumen free-llm-models: ${catalogMeta.totalModels} modelos en ${catalogMeta.totalProviders} proveedores a costo $0.`,
    ],
    skillMeta: {
      toolName: 'free_llm_models',
      action,
      recommendedModelId: rec.recommendedCloudflareModel?.id ?? rec.bestActiveModel.id,
      activeNowCount: rec.activeNowModels.length,
      catalogCount: catalogMeta.totalModels,
      cloudflareConfigured: params.cloudflareConfigured,
      summary: summaryText,
      priority1: {
        maxAllowedBand: activePriority1Summary.maxAllowedBand,
        keptCount: activePriority1Summary.keptCount,
        excludedHeavyCount: activePriority1Summary.excludedHeavyCount,
        topModels: activePriority1List.slice(0, 3).map((m) => ({
          id: m.id,
          provider: m.provider,
          loadLabel: m.loadLabel,
          speedLabel: m.speedLabel,
          connectionState: m.connectionState,
          setupRequirement: m.setupRequirement,
        })),
      },
      priority2TaskGroups: activePriority2Groups.map((g) => ({
        taskId: g.taskId,
        taskLabel: g.taskLabel,
        topModelId: g.topPick?.id ?? '',
        modelsCount: Math.min(3, g.models.length),
        models: g.models.slice(0, 3).map((m) => ({
          id: m.id,
          provider: m.provider,
          loadLabel: m.loadLabel,
          speedLabel: m.speedLabel,
          shortLiveHint: m.shortLiveHint,
          connectionState: m.connectionState,
        })),
      })),
    },
  };
}

export async function runTitanGeneralChat(
  request: TitanGeneralChatRequest
): Promise<TitanGeneralChatResponse> {
  const rawMessage = typeof request.message === 'string' ? request.message.trim() : '';
  const parsedInline = parseAttachmentNoticeFromMessage(rawMessage);
  const resolvedAttachment = request.attachment ?? parsedInline.parsedAttachment;
  const message = resolvedAttachment ? parsedInline.cleanMessage : rawMessage;

  if (!message && !resolvedAttachment) {
    throw new Error('El mensaje no puede estar vacío.');
  }

  const effectiveMessage = message || '¿Qué puedes ver en este archivo adjunto?';
  const startedAt = Date.now();
  const explicitHistory = sanitizeChatHistory(request.history);
  const cleanSessionId =
    typeof request.sessionId === 'string' && request.sessionId.trim()
      ? request.sessionId.trim()
      : undefined;
  const fullHistory: TitanGeneralChatTurn[] =
    explicitHistory.length > 0
      ? explicitHistory
      : cleanSessionId
        ? TITAN_CHAT_SESSION_STORE.getHistory(cleanSessionId).map((turn) => ({
            role: turn.speaker === 'bot' ? 'assistant' : 'user',
            text: turn.text,
          }))
        : [];
  const precomputedFourCores = classifyFourCoreRouting(effectiveMessage);
  const precomputedFollowUp = resolveFollowUpSearchIntent(effectiveMessage, fullHistory);
  const initialExpertRoute = routeTitanChatExperts(effectiveMessage, {
    includeSources: request.includeSources,
    deepResearch: request.deepResearch,
    attachment: resolvedAttachment,
    history: fullHistory,
    precomputedFourCores,
    precomputedFollowUp,
  });
  const history = fullHistory.slice(-initialExpertRoute.historyWindowSize);
  const personality = resolveTitanPersonality(request.personalityId, request.customPersonality);
  const priorFocus = cleanSessionId ? TITAN_CHAT_SESSION_STORE.getActiveFocus?.(cleanSessionId) : undefined;
  const activeFocus = resolveConversationFocus(
    history.map((turn) => ({
      speaker: turn.role === 'assistant' ? 'bot' : 'user',
      text: turn.text,
    })),
    effectiveMessage,
    priorFocus,
    precomputedFourCores.activeCores
  );
  const userConfirmedFacts = activeFocus.confirmedFacts ?? [];
  const currentConfirmed = extractUserConfirmedStatements(effectiveMessage);
  const normEffective = effectiveMessage
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const explicitExternalVerifyCommand =
    /\b(busca|buscalo|buscala|buscame|investiga|averigua|verifica|confirma en|en internet|en fuentes|en linea|es verdad que|es cierto que)\b/.test(
      normEffective
    );

  const followUpResolution =
    history.length === fullHistory.length
      ? precomputedFollowUp
      : resolveFollowUpSearchIntent(effectiveMessage, history);
  const lookupQuery = followUpResolution.resolvedFromHistory
    ? followUpResolution.resolvedQuery
    : effectiveMessage;

  const safeResolvedEntity = sanitizeExtractedEntity(
    followUpResolution.activeEntity ?? activeFocus.activeEntity
  );
  const activeEntityNorm = (safeResolvedEntity ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const activeQuotedList = activeFocus.quotedPhrases ?? [];

  const matchingConfirmedFacts = !explicitExternalVerifyCommand
    ? userConfirmedFacts.filter((fact) => {
        const normFact = fact
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        const queryTokens = lookupQuery
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 4 && !/^(quien|cual|como|donde|cuando|sobre|actual)$/.test(t));
        const matched = queryTokens.filter((t) => normFact.includes(t)).length;
        if (matched >= Math.min(2, Math.max(1, queryTokens.length))) {
          return true;
        }
        if (
          (followUpResolution.resolvedFromHistory ||
            /\b(su gobierno|su gestion|su mandato|sus medidas|sus propuestas|ese comentario|esa frase|eso|el|ella|opinas|piensas|crees|parece)\b/.test(
              normEffective
            )) &&
          ((activeEntityNorm && normFact.includes(activeEntityNorm)) ||
            activeQuotedList.some((q) => {
              const nq = q
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '');
              return nq && normFact.includes(nq);
            }))
        ) {
          return true;
        }
        return false;
      })
    : [];

  const isUserSuppliedPremiseOrQuote =
    !explicitExternalVerifyCommand &&
    (currentConfirmed.isAssertionOrConfirmation ||
      currentConfirmed.isClarifiedQuoteOrRemark ||
      matchingConfirmedFacts.length > 0);

  const skipDeliberation =
    initialExpertRoute.skipDeliberation ||
    (isUserSuppliedPremiseOrQuote && !request.includeSources && !request.deepResearch);
  const expertRoute: TitanChatExpertRoute =
    skipDeliberation && !initialExpertRoute.skipDeliberation
      ? {
          category: 'charla-casual',
          activeModules: [
            'intent-router',
            ...(initialExpertRoute.fourCores?.activeCores.map((id) => `core:${id}`) ?? ['core:charla-natural']),
            'context-focus',
            'personality-voice',
            'safety-guard',
          ],
          dormantModules: [
            ...(initialExpertRoute.fourCores?.dormantCores.map((id) => `core:${id}`) ?? []),
            'search-cache',
            'live-web-search',
            'critical-tribunal',
            'moderate-learning',
            'media-arte',
            'task-coordinator',
          ],
          skipDeliberation: true,
          skipExternalSearch: true,
          historyWindowSize: 6,
          reason: 'Premisa o aclaración confirmada en la charla: búsqueda externa en reposo.',
          activeCore: initialExpertRoute.activeCore,
          fourCores: initialExpertRoute.fourCores,
          ...(initialExpertRoute.crossConsultation
            ? { crossConsultation: initialExpertRoute.crossConsultation }
            : {}),
        }
      : initialExpertRoute;
  const crossConsultation =
    expertRoute.crossConsultation ??
    (expertRoute.fourCores
      ? runSelectiveCrossCoreConsultation(expertRoute.fourCores, effectiveMessage)
      : undefined);
  const exposeSources =
    !resolvedAttachment &&
    shouldExposeChatSources(effectiveMessage, {
      includeSources: request.includeSources,
      deepResearch: request.deepResearch,
    });

  const timeSensitiveQuery =
    /\b(hoy|actual|actualmente|ahora|reciente|recientes|noticia|noticias|ultimo|ultima|ultimos|ultimas|2025|2026|2027|presidente|presidenta|primer ministro|alcalde|alcaldesa|gobernador|gobernadora|precio|clima|version|vigente|quien es|quien gano|elecciones|a que se dedica|que cargo tiene|que cargo ocupa|que hace ahora|y ahora que hace|que esta haciendo)\b/.test(
      lookupQuery
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    );

  const activeModerator = request.neuronModerator ?? DEFAULT_NEURON_MODERATOR;
  const activeNeuronMode = request.neuronMode
    ? normalizeNeuronMode(request.neuronMode, activeModerator.getMode())
    : activeModerator.getMode();
  const intentForModerator = classifyChatMessageIntent(effectiveMessage, {
    history,
    attachment: resolvedAttachment,
    precomputedFollowUp: followUpResolution,
    fourCores: expertRoute.fourCores,
  });
  const normPlainForMod = normEffective
    .replace(/[¿?¡!,.;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const isSimpleGreetingOrAck =
    intentForModerator.intentClass === 'greeting' ||
    intentForModerator.intentClass === 'gratitude';
  const isSimpleLocalMathOrTime =
    /(?:^|\b)(?:que dia es(?:\s+hoy)?|fecha de hoy|dia de hoy|que hora es(?:\s+hoy)?|que fecha es(?:\s+hoy)?)\b/.test(
      normPlainForMod
    ) ||
    /^(?:cuanto es\s*)?-?\d+(?:\.\d+)?\s*[+\-*/x]\s*-?\d+(?:\.\d+)?(?:\s*=)?\??$/.test(
      normEffective
    );
  const localTrainedHints =
    typeof request.trainedHintProvider === 'function'
      ? request.trainedHintProvider(lookupQuery).slice(0, 2)
      : [];

  const isCatalogQueryTurn =
    !resolvedAttachment &&
    expertRoute.activeCore !== 'one-piece-juego' &&
    isFreeLlmCatalogQuery(effectiveMessage);

  const cloudflareAdapter = request.cloudflareAdapter;
  const freeToolAdapter = request.freeToolAdapter;
  const localMcpHub =
    request.localMcpHub && expertRoute.activeCore !== 'one-piece-juego'
      ? request.localMcpHub
      : undefined;
  const mcpProvidersSnapshot = localMcpHub ? localMcpHub.listProviders() : [];
  const mcpHasOpenAiProvider = mcpProvidersSnapshot.some(
    (p) => p.configured && p.kind !== 'cloudflare'
  );
  const mcpHasCloudflareProvider = mcpProvidersSnapshot.some(
    (p) => p.configured && p.kind === 'cloudflare'
  );
  const matchedInstalledSkills =
    request.skillPackageManager && !resolvedAttachment
      ? request.skillPackageManager.matchInstalledSkillsForMessage(
          effectiveMessage,
          expertRoute.activeCore
        )
      : [];
  const installedSkillStatements = matchedInstalledSkills.flatMap((sk) =>
    sk.matchedKnowledge.slice(0, 2)
  );
  const installedSkillSystemHints = matchedInstalledSkills
    .map((sk) => (sk.systemHint ? `[Skill ${sk.name}]: ${sk.systemHint}` : ''))
    .filter(Boolean);

  const moderationDecision = activeModerator.evaluateTurn({
    message: effectiveMessage,
    historyCount: history.length,
    mode: activeNeuronMode,
    sessionId: cleanSessionId,
    activeCore: expertRoute.activeCore,
    category: expertRoute.category,
    hasAttachment: Boolean(resolvedAttachment),
    isSimpleGreetingOrAck,
    isSimpleLocalMathOrTime,
    hasLocalEvidenceOnly: localTrainedHints.length > 0 || installedSkillStatements.length > 0,
    cloudflareConfigured: Boolean(cloudflareAdapter?.isConfigured() || mcpHasCloudflareProvider),
    freeProviderConfigured: Boolean(freeToolAdapter?.isConfigured() || mcpHasOpenAiProvider),
  });

  const preRouteForSkillSummary = localMcpHub
    ? localMcpHub.selectRoute({
        activeCore: expertRoute.activeCore ?? 'charla-natural',
        neuronMode: moderationDecision.mode,
        needsTools: true,
        preferredProviderId: request.mcpPreferredProvider,
        allowCloudflare: moderationDecision.allowCloudflare,
        allowFreeToolAdapter: moderationDecision.allowFreeToolAdapter,
      })
    : null;

  const willAttemptLocalMcp = Boolean(
    !hasExternalModelConfigured() &&
      localMcpHub &&
      !resolvedAttachment &&
      (moderationDecision.allowFreeToolAdapter || moderationDecision.allowCloudflare) &&
      preRouteForSkillSummary?.allowed &&
      preRouteForSkillSummary?.selectedProvider
  );

  const willAttemptLegacyFreeTool = Boolean(
    !hasExternalModelConfigured() &&
      !localMcpHub &&
      freeToolAdapter?.isConfigured() &&
      moderationDecision.allowFreeToolAdapter &&
      !resolvedAttachment
  );

  const willAttemptLegacyCloudflare = Boolean(
    !hasExternalModelConfigured() &&
      (!localMcpHub || (!mcpHasCloudflareProvider && !mcpHasOpenAiProvider)) &&
      cloudflareAdapter?.isConfigured() &&
      moderationDecision.allowCloudflare &&
      !resolvedAttachment
  );

  const hasActiveLiveLlmForTurn = Boolean(
    willAttemptLocalMcp || willAttemptLegacyFreeTool || willAttemptLegacyCloudflare
  );

  // Búsqueda web opcional y no bloqueante: si hay un LLM activo en MCP Local o adaptador gratuito,
  // solo pre-consultamos cuando el usuario pidió explícitamente fuentes/búsqueda/deepResearch;
  // en cualquier otro caso vamos directo al LLM (el agente puede usar `titan_web_search` opcionalmente).
  const shouldRunPreDeliberation =
    !skipDeliberation &&
    typeof request.consultRunner === 'function' &&
    (!hasActiveLiveLlmForTurn ||
      Boolean(request.deepResearch) ||
      Boolean(request.includeSources) ||
      explicitExternalVerifyCommand);

  let deliberation: TitanDeliberationConsultResult | undefined;
  if (shouldRunPreDeliberation && typeof request.consultRunner === 'function') {
    const consultCapMs = request.deepResearch
      ? 3600
      : hasActiveLiveLlmForTurn
        ? 2000
        : 2600;
    let consultTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      deliberation = await Promise.race([
        request.consultRunner(lookupQuery, {
          sessionId: request.sessionId,
          personalityId: personality.id,
          customPersonality: personality.customText,
          timeoutMs: consultCapMs,
          bypassCache:
            followUpResolution.isFollowUpWithoutSubject ||
            Boolean(followUpResolution.isRefinement) ||
            Boolean(request.deepResearch),
        }),
        new Promise<undefined>((resolve) => {
          consultTimer = setTimeout(() => resolve(undefined), consultCapMs);
        }),
      ]);
    } catch {
      deliberation = undefined;
    } finally {
      if (consultTimer !== undefined) {
        clearTimeout(consultTimer);
      }
    }
  }

  const deliberationSources: TitanGeneralChatSource[] =
    deliberation?.search.sources.map((s) => ({ title: s.title, uri: s.uri })) ?? [];
  const serverNowIso = deliberation?.serverTimestamp ?? new Date().toISOString();
  const humanServerDate = new Date(serverNowIso).toLocaleDateString('es-ES', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });

  const allowLoreDiscussion =
    !expertRoute.fourCores?.onePieceIsolated ||
    /\b(one\s*pice|one\s*piece|marea\s*mutante|siglo vac[ií]o|poneglifo|poneglifos|reyes del mar|emperadores del mar|puerto coral|puerto hierro|puerto niebla|n[aá]ufrago vega|robina|nerea|morgana|choppo|broko|jinbo|beto)\b/i.test(
      lookupQuery
    );
  const isSpecialistFastCore =
    expertRoute.activeCore === 'programacion' ||
    expertRoute.activeCore === 'soluciones-errores' ||
    expertRoute.activeCore === 'one-piece-juego';
  const isFactualQuery =
    !resolvedAttachment &&
    !followUpResolution.needsTopicClarification &&
    !(isSpecialistFastCore && skipDeliberation) &&
    isFactualOrRealWorldQuery(lookupQuery);
  const hasVerifiedDeliberationEvidence = Boolean(
    deliberation &&
      !deliberation.search.offlineFallback &&
      (deliberation.verdict.accepted.length > 0 ||
        (!timeSensitiveQuery && deliberation.verdict.qualified.length > 0)) &&
      !(
        timeSensitiveQuery &&
        (deliberation.verdict.accepted.length === 0 ||
          deliberation.criticalJudgment.contradictionsFound > 0)
      )
  );

  const needsLowNeuronAutoModel =
    Boolean(request.autoSelectFreeModel) &&
    Boolean(cloudflareAdapter?.isConfigured() || mcpHasCloudflareProvider) &&
    (moderationDecision.mode === 'ahorro' || moderationDecision.remainingDailyNeurons < 300);

  let cachedFreeModelsSkillOutcome:
    | Awaited<ReturnType<typeof runFreeLlmModelsSkillIfTriggered>>
    | undefined;
  const ensureFreeModelsSkillOutcome = async () => {
    if (!cachedFreeModelsSkillOutcome) {
      cachedFreeModelsSkillOutcome = await runFreeLlmModelsSkillIfTriggered({
        message: effectiveMessage,
        isCatalogQuery: isCatalogQueryTurn,
        neuronMode: moderationDecision.mode,
        remainingDailyNeurons: moderationDecision.remainingDailyNeurons,
        dailyLimit: moderationDecision.dailyLimit,
        cloudflareConfigured: Boolean(cloudflareAdapter?.isConfigured() || mcpHasCloudflareProvider),
        activeCloudflareModel: cloudflareAdapter?.getModel(),
        freeToolProviderKind:
          preRouteForSkillSummary?.selectedProvider?.kind ?? freeToolAdapter?.providerKind,
        freeToolProviderConfigured: Boolean(freeToolAdapter?.isConfigured() || mcpHasOpenAiProvider),
        freeToolModel:
          preRouteForSkillSummary?.selectedProvider?.defaultModel ?? freeToolAdapter?.getModel(),
        activeCore: expertRoute.activeCore ?? 'charla-natural',
        autoSelectFreeModel: request.autoSelectFreeModel,
      });
    }
    return cachedFreeModelsSkillOutcome;
  };

  let freeModelsSkillOutcome: Awaited<ReturnType<typeof runFreeLlmModelsSkillIfTriggered>> =
    !willAttemptLocalMcp || needsLowNeuronAutoModel
      ? await ensureFreeModelsSkillOutcome()
      : { triggered: false, contextHints: [] };

  let freeProviderNotice: string | undefined;
  if (
    (freeToolAdapter?.isConfigured() || mcpHasOpenAiProvider) &&
    moderationDecision.freeProviderCapReached &&
    !moderationDecision.allowFreeToolAdapter &&
    !resolvedAttachment
  ) {
    freeProviderNotice = `Cuota diaria gratuita alcanzada (${moderationDecision.dailyRequestLimit} peticiones / ${moderationDecision.dailyTokenLimit} tokens); sigo en modo integrado local sin costo.`;
  }

  // 0) Enrutador MCP Local (`Task → Agent ↔ Tools (máx 3-4 pasos) → Done` + Failover en 1 solo salto)
  if (
    !hasExternalModelConfigured() &&
    localMcpHub &&
    !resolvedAttachment &&
    (moderationDecision.allowFreeToolAdapter || moderationDecision.allowCloudflare)
  ) {
    const activeCoreId: TitanCoreSpecialistId = expertRoute.activeCore ?? 'charla-natural';
    const initialMcpRoute =
      preRouteForSkillSummary ??
      localMcpHub.selectRoute({
        activeCore: activeCoreId,
        neuronMode: moderationDecision.mode,
        needsTools: true,
        preferredProviderId: request.mcpPreferredProvider,
        allowCloudflare: moderationDecision.allowCloudflare,
        allowFreeToolAdapter: moderationDecision.allowFreeToolAdapter,
      });

    if (initialMcpRoute.allowed && initialMcpRoute.selectedProvider) {
      const mcpVerifiedEvidenceLines = [
        ...(deliberation?.verdict.accepted.map((a) => a.statement) ?? []),
        ...(!timeSensitiveQuery && deliberation && !deliberation.search.offlineFallback
          ? deliberation.verdict.qualified.map((q) => q.statement)
          : []),
        ...installedSkillStatements,
        ...installedSkillSystemHints,
        ...freeModelsSkillOutcome.contextHints,
      ];
      const mcpPromptBase = buildTitanCloudflarePromptContext({
        personalityInstruction: personality.systemInstruction,
        activeCores: expertRoute.fourCores?.activeCores ?? ['charla-natural'],
        userName: request.userName,
        serverNowIso,
        activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
        activeEntity: safeResolvedEntity,
        clarifiedDetail: followUpResolution.clarifiedDetail,
        userConfirmedFacts,
        verifiedEvidence: mcpVerifiedEvidenceLines,
        trainedHints: localTrainedHints,
        exposeSources,
        maxSystemChars: Math.max(1000, moderationDecision.maxPromptChars),
      });
      const isExecutorMcpCore =
        activeCoreId === 'programacion' || activeCoreId === 'soluciones-errores';
      const mcpSystemPrompt = [
        mcpPromptBase,
        isExecutorMcpCore
          ? 'MODO AGENTE EJECUTOR ACTIVO: responde de inmediato como ingeniero principal (arquitectura concreta, código o diagnóstico accionable), sin relleno, sin frases prearmadas y sin proponer abrir Canvas, Diapositivas ni Director de Arte. Tienes herramientas del MCP Local disponibles; invócalas en máximo 3 pasos solo cuando aporten datos reales.'
          : 'Responde de forma abierta, directa y natural en español manteniendo el hilo de la conversación, sin plantillas prearmadas ni muletillas. Tienes herramientas opcionales del MCP Local (titan_web_search opcional y rápida, free_llm_models, consumo, memoria del hilo y APIs/skills); si una búsqueda web opcional no devuelve resultados o no hace falta, responde directo con tu conocimiento general sin bloquearte.',
      ].join('\n');

      const compactedHistory = history.slice(-moderationDecision.maxHistoryTurns);
      const mcpToolSchemas = localMcpHub.getOpenAiToolSchemas({
        activeCore: activeCoreId,
        maxTools: 8,
      });
      const currentUsageSnap = activeModerator.getUsageSummary(cleanSessionId);
      const optionalMcpWebSearchRunner: McpOptionalWebSearchRunner | undefined =
        typeof request.webSearchRunner === 'function'
          ? request.webSearchRunner
          : typeof request.consultRunner === 'function'
            ? async (q, opts) => {
                const res = await request.consultRunner!(q, {
                  sessionId: request.sessionId,
                  personalityId: personality.id,
                  customPersonality: personality.customText,
                  timeoutMs: Math.min(1800, opts?.timeoutMs ?? 1600),
                });
                const acceptedText = res.verdict.accepted.map((a) => a.statement).join(' ').trim();
                return {
                  ok: !res.search.offlineFallback && res.search.sources.length > 0,
                  summary: acceptedText || res.search.summary,
                  sources: res.search.sources.map((s) => ({ title: s.title, uri: s.uri })),
                  offlineFallback: res.search.offlineFallback,
                };
              }
            : undefined;
      const mcpRuntimeContext: McpToolRuntimeContext = {
        message: effectiveMessage,
        sessionId: cleanSessionId,
        activeCore: activeCoreId,
        activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
        activeEntity: safeResolvedEntity,
        confirmedFacts: userConfirmedFacts,
        recentHistory: compactedHistory,
        trainedHints: localTrainedHints,
        neuronMode: moderationDecision.mode,
        remainingDailyNeurons: moderationDecision.remainingDailyNeurons,
        remainingFreeRequests: currentUsageSnap.remainingFreeRequests,
        remainingFreeTokens: currentUsageSnap.remainingFreeTokens,
        ...(optionalMcpWebSearchRunner ? { webSearchRunner: optionalMcpWebSearchRunner } : {}),
        ...(typeof request.storageStatusProvider === 'function'
          ? { storageInfo: request.storageStatusProvider() }
          : {}),
      };

      const executeSingleMcpProvider = async (
        providerId: string,
        providerKind: string,
        defaultModel: string
      ): Promise<{
        ok: boolean;
        reply?: string;
        modelLabel: string;
        toolTraces: Array<{ toolName: string; ok: boolean; summary: string }>;
        agentLoopSteps: number;
        usage: TitanNeuronUsageSummary;
        healthCheck?: HealthyInspectionReport;
        failureKind?: FreeToolCallingGenerateResult['failureKind'];
        failureReason?: string;
      }> => {
        if (providerKind === 'cloudflare') {
          if (!cloudflareAdapter || !cloudflareAdapter.isConfigured()) {
            localMcpHub.markProviderOutcome(providerId, {
              ok: false,
              failureKind: 'missing-key',
              reason: 'Adaptador Cloudflare no disponible en este runtime.',
            });
            return {
              ok: false,
              modelLabel: defaultModel,
              toolTraces: [],
              agentLoopSteps: 0,
              usage: activeModerator.getUsageSummary(cleanSessionId),
              failureKind: 'missing-key',
              failureReason: 'Cloudflare no configurado.',
            };
          }

          const cfRes = await cloudflareAdapter.generateReply({
            message: effectiveMessage,
            systemPrompt: mcpPromptBase,
            history: compactedHistory,
            maxTokens: moderationDecision.maxOutputTokens,
            temperature: moderationDecision.temperature,
            ...(freeModelsSkillOutcome.selectedCloudflareModel
              ? { model: freeModelsSkillOutcome.selectedCloudflareModel }
              : {}),
          });

          const cfUsage = activeModerator.recordTurnUsage({
            sessionId: cleanSessionId,
            usedCloudflare: true,
            provider: cfRes.model,
            inputTokens: cfRes.inputTokens,
            outputTokens: cfRes.outputTokens,
            explicitNeurons: cfRes.neuronsEstimated,
          });

          if (!cfRes.ok || !cfRes.reply) {
            localMcpHub.markProviderOutcome(providerId, {
              ok: false,
              latencyMs: cfRes.latencyMs,
              failureKind: 'provider-error',
              reason: cfRes.fallbackReason || 'Cloudflare sin respuesta válida.',
            });
            return {
              ok: false,
              modelLabel: cfRes.model,
              toolTraces: [],
              agentLoopSteps: 1,
              usage: cfUsage,
              failureKind: 'provider-error',
              failureReason: cfRes.fallbackReason,
            };
          }

          const sanitized = sanitizeFinalChatReply(cfRes.reply);
          const health = inspectHealthyResponse(sanitized, {
            query: lookupQuery,
            onePieceAllowed: allowLoreDiscussion,
            activeCores: expertRoute.fourCores?.activeCores,
            isFactualOrCurrentQuery: isFactualQuery,
            hasVerifiedEvidence:
              hasVerifiedDeliberationEvidence ||
              deliberationSources.length > 0 ||
              isCatalogQueryTurn ||
              installedSkillStatements.length > 0,
            isUserConfirmedOrGrounded:
              isUserSuppliedPremiseOrQuote || !isFactualQuery || isCatalogQueryTurn,
            consistentModelGrounded: true,
            userConfirmedFacts,
            activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
            activeEntity: safeResolvedEntity,
          });

          if (health.action === 'fallback-required') {
            localMcpHub.markProviderOutcome(providerId, {
              ok: false,
              latencyMs: cfRes.latencyMs,
              failureKind: 'provider-error',
              reason: 'La respuesta no superó la inspección saludable.',
            });
            return {
              ok: false,
              modelLabel: cfRes.model,
              toolTraces: [],
              agentLoopSteps: 1,
              usage: cfUsage,
              healthCheck: health,
              failureKind: 'provider-error',
              failureReason: 'Respuesta rechazada por inspección saludable.',
            };
          }

          localMcpHub.markProviderOutcome(providerId, {
            ok: true,
            latencyMs: cfRes.latencyMs,
          });
          return {
            ok: true,
            reply: health.reply || sanitized,
            modelLabel: cfRes.model,
            toolTraces: [],
            agentLoopSteps: 1,
            usage: cfUsage,
            healthCheck: health,
          };
        }

        const providerAdapter = createAdapterForMcpProvider(
          localMcpHub,
          providerId,
          request.mcpFetchImpl
        );
        if (!providerAdapter || !providerAdapter.isConfigured()) {
          localMcpHub.markProviderOutcome(providerId, {
            ok: false,
            failureKind: 'missing-key',
            reason: `Sin credencial activa para ${providerId}.`,
          });
          return {
            ok: false,
            modelLabel: `${providerId}:${defaultModel}`,
            toolTraces: [],
            agentLoopSteps: 0,
            usage: activeModerator.getUsageSummary(cleanSessionId),
            failureKind: 'missing-key',
            failureReason: `Proveedor ${providerId} sin clave configurada.`,
          };
        }

        const genRes = await providerAdapter.generateWithTools({
          message: effectiveMessage,
          systemPrompt: mcpSystemPrompt,
          history: compactedHistory,
          maxTokens: moderationDecision.maxOutputTokens,
          temperature: moderationDecision.temperature,
          maxSteps: localMcpHub.maxToolLoopSteps,
          toolsOverride: mcpToolSchemas,
          toolExecutor: async (toolName, rawArgs) => {
            const callOutcome = await localMcpHub.callTool(toolName, rawArgs, mcpRuntimeContext);
            return {
              ok: callOutcome.ok,
              summary: callOutcome.summary,
              payload: callOutcome.payload,
            };
          },
        });

        const updatedUsage =
          genRes.requestsUsed > 0
            ? activeModerator.recordTurnUsage({
                sessionId: cleanSessionId,
                usedCloudflare: false,
                usedFreeProvider: true,
                requestsCount: genRes.requestsUsed,
                provider: `${providerId}:${genRes.model}`,
                inputTokens: genRes.inputTokens,
                outputTokens: genRes.outputTokens,
              })
            : activeModerator.getUsageSummary(cleanSessionId);

        if (!genRes.ok || !genRes.reply) {
          localMcpHub.markProviderOutcome(providerId, {
            ok: false,
            latencyMs: genRes.latencyMs,
            failureKind: genRes.failureKind ?? 'provider-error',
            reason: genRes.fallbackReason,
          });
          return {
            ok: false,
            modelLabel: `${providerId}:${genRes.model}`,
            toolTraces: genRes.toolCallsExecuted,
            agentLoopSteps: genRes.agentLoopSteps,
            usage: updatedUsage,
            failureKind: genRes.failureKind,
            failureReason: genRes.fallbackReason,
          };
        }

        const sanitized = sanitizeFinalChatReply(genRes.reply);
        const usedToolOk = genRes.toolCallsExecuted.some((t) => t.ok);
        const health = inspectHealthyResponse(sanitized, {
          query: lookupQuery,
          onePieceAllowed: allowLoreDiscussion,
          activeCores: expertRoute.fourCores?.activeCores,
          isFactualOrCurrentQuery: isFactualQuery,
          hasVerifiedEvidence:
            hasVerifiedDeliberationEvidence ||
            deliberationSources.length > 0 ||
            isCatalogQueryTurn ||
            usedToolOk ||
            installedSkillStatements.length > 0,
          isUserConfirmedOrGrounded:
            isUserSuppliedPremiseOrQuote ||
            !isFactualQuery ||
            isCatalogQueryTurn ||
            usedToolOk,
          consistentModelGrounded: true,
          userConfirmedFacts,
          activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
          activeEntity: safeResolvedEntity,
        });

        if (health.action === 'fallback-required') {
          localMcpHub.markProviderOutcome(providerId, {
            ok: false,
            latencyMs: genRes.latencyMs,
            failureKind: 'provider-error',
            reason: 'Respuesta descartada por inspección saludable.',
          });
          return {
            ok: false,
            modelLabel: `${providerId}:${genRes.model}`,
            toolTraces: genRes.toolCallsExecuted,
            agentLoopSteps: genRes.agentLoopSteps,
            usage: updatedUsage,
            healthCheck: health,
            failureKind: 'provider-error',
            failureReason: 'La respuesta no superó la inspección saludable.',
          };
        }

        localMcpHub.markProviderOutcome(providerId, {
          ok: true,
          latencyMs: genRes.latencyMs,
        });
        return {
          ok: true,
          reply: health.reply || sanitized,
          modelLabel: `${providerId}:${genRes.model}`,
          toolTraces: genRes.toolCallsExecuted,
          agentLoopSteps: genRes.agentLoopSteps,
          usage: updatedUsage,
          healthCheck: health,
        };
      };

      const primary = initialMcpRoute.selectedProvider;
      let activeAttempt = await executeSingleMcpProvider(
        primary.id,
        primary.kind,
        primary.defaultModel
      );
      let usedProviderId = primary.id;
      let failoverHopUsed = false;
      let failoverReason: string | undefined;

      // Failover acotado en 1 solo salto si falla el primario y queda respaldo disponible en cuota
      if (!activeAttempt.ok) {
        const usageAfterPrimary = activeAttempt.usage;
        const canTryBackupFree = usageAfterPrimary.remainingFreeRequests > 0;
        const backupRoute = localMcpHub.selectRoute({
          activeCore: activeCoreId,
          neuronMode: moderationDecision.mode,
          needsTools: true,
          excludedProviderIds: [primary.id],
          allowCloudflare: moderationDecision.allowCloudflare,
          allowFreeToolAdapter: moderationDecision.allowFreeToolAdapter && canTryBackupFree,
        });

        if (backupRoute.allowed && backupRoute.selectedProvider) {
          failoverReason = sanitizeProviderErrorMessage(
            activeAttempt.failureReason || activeAttempt.failureKind || 'failover'
          );
          const backup = backupRoute.selectedProvider;
          const backupAttempt = await executeSingleMcpProvider(
            backup.id,
            backup.kind,
            backup.defaultModel
          );
          if (backupAttempt.ok) {
            activeAttempt = backupAttempt;
            usedProviderId = backup.id;
            failoverHopUsed = true;
          } else {
            activeAttempt = backupAttempt;
            usedProviderId = backup.id;
            failoverHopUsed = true;
          }
        }
      }

      localMcpHub.recordTurnRouted(failoverHopUsed);

      if (activeAttempt.ok && activeAttempt.reply && activeAttempt.healthCheck) {
        const finalMcpReply = exposeSources
          ? activeAttempt.reply
          : stripUnsolicitedSourceBlocks(activeAttempt.reply);

        if (cleanSessionId) {
          TITAN_CHAT_SESSION_STORE.appendTurns(
            cleanSessionId,
            [
              { speaker: 'user', text: effectiveMessage },
              { speaker: 'bot', text: finalMcpReply },
            ],
            8
          );
          TITAN_CHAT_SESSION_STORE.saveActiveFocus?.(cleanSessionId, activeFocus);
        }

        return {
          ok: true,
          reply: finalMcpReply,
          model: activeAttempt.modelLabel,
          sources: exposeSources ? deliberationSources : [],
          latencyMs: Math.max(0, Date.now() - startedAt),
          fallbackUsed: false,
          ...(expertRoute.activeCore ? { activeCore: expertRoute.activeCore } : {}),
          ...(expertRoute.fourCores ? { fourCores: expertRoute.fourCores } : {}),
          ...(crossConsultation ? { crossConsultation } : {}),
          ...(activeAttempt.toolTraces.length > 0
            ? { toolCallsExecuted: activeAttempt.toolTraces }
            : {}),
          mcpRouting: {
            hubUsed: true,
            primaryProvider: primary.id,
            usedProvider: usedProviderId,
            failoverHopUsed,
            ...(failoverReason ? { failoverReason } : {}),
            candidateOrder: initialMcpRoute.candidateOrder,
            agentLoopSteps: activeAttempt.agentLoopSteps,
          },
          healthyInspection: {
            passed: activeAttempt.healthCheck.passed,
            adjusted: activeAttempt.healthCheck.adjusted,
            issues: activeAttempt.healthCheck.issues,
            threadPreserved: activeAttempt.healthCheck.threadPreserved,
            latencyMs: activeAttempt.healthCheck.latencyMs,
          },
          expertRouting: expertRoute,
          neuronModeration: {
            ...moderationDecision,
            usage: activeAttempt.usage,
          },
          ...(freeModelsSkillOutcome.skillMeta
            ? { freeModelSkill: freeModelsSkillOutcome.skillMeta }
            : {}),
          ...(deliberation
            ? {
                deliberation: {
                  consultId: deliberation.consultId,
                  serverTimestamp: serverNowIso,
                  sourceOrigin: deliberation.search.sourceOrigin,
                  ...(deliberation.search.providersUsed
                    ? { providersUsed: deliberation.search.providersUsed }
                    : {}),
                  confidenceScore: deliberation.verdict.confidenceScore,
                  confidenceBand: deliberation.verdict.confidenceBand,
                  rigorScore: deliberation.criticalJudgment.overallRigorScore,
                  cacheHit: deliberation.search.cacheHit,
                  faultsCount: deliberation.faultsAndImprovements.length,
                  learningApplied: deliberation.learningUpdate.applied,
                },
              }
            : {}),
        };
      }

      if (!activeAttempt.ok) {
        freeProviderNotice =
          activeAttempt.failureKind === 'rate-limited'
            ? 'Los proveedores gratuitos alcanzaron su límite temporal de cuota (sin reintentos extra); continúo con el motor integrado local.'
            : activeAttempt.failureKind === 'invalid-key'
              ? 'La credencial configurada en el servidor fue rechazada; sigo con el motor integrado local.'
              : activeAttempt.failureKind === 'network-error'
                ? 'No hubo respuesta de red del proveedor gratuito; sigo con el motor integrado local.'
                : sanitizeProviderErrorMessage(
                    activeAttempt.failureReason ||
                      'Sin respuesta externa válida en este turno; sigo con el motor integrado local.'
                  );
      }
    }
  }

  // 1) Adaptador LLM gratuito directo (legado / sin LocalMcpHub explícito)
  if (
    !hasExternalModelConfigured() &&
    !localMcpHub &&
    freeToolAdapter?.isConfigured() &&
    moderationDecision.allowFreeToolAdapter &&
    !resolvedAttachment
  ) {
    const toolVerifiedEvidenceLines = [
      ...(deliberation?.verdict.accepted.map((a) => a.statement) ?? []),
      ...(!timeSensitiveQuery && deliberation && !deliberation.search.offlineFallback
        ? deliberation.verdict.qualified.map((q) => q.statement)
        : []),
      ...installedSkillStatements,
      ...installedSkillSystemHints,
      ...freeModelsSkillOutcome.contextHints,
    ];
    const isExecutorLegacyCore =
      expertRoute.activeCore === 'programacion' ||
      expertRoute.activeCore === 'soluciones-errores';
    const toolSystemPrompt = [
      buildTitanCloudflarePromptContext({
        personalityInstruction: personality.systemInstruction,
        activeCores: expertRoute.fourCores?.activeCores ?? ['charla-natural'],
        userName: request.userName,
        serverNowIso,
        activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
        activeEntity: safeResolvedEntity,
        clarifiedDetail: followUpResolution.clarifiedDetail,
        userConfirmedFacts,
        verifiedEvidence: toolVerifiedEvidenceLines,
        trainedHints: localTrainedHints,
        exposeSources,
        maxSystemChars: Math.max(1000, moderationDecision.maxPromptChars),
      }),
      isExecutorLegacyCore
        ? 'MODO AGENTE EJECUTOR ACTIVO: responde directo con arquitectura, código o diagnóstico accionable, sin proponer Canvas, Diapositivas ni Director de Arte. Tienes herramientas disponibles si aportan datos útiles.'
        : 'Tienes herramientas seguras disponibles (free_llm_models y titan_consumption_status). Úsalas solo cuando ayuden a responder con datos reales del catálogo o consumo; luego responde de forma abierta, natural y concisa en español.',
    ].join('\n');

    const compactedHistory = history.slice(-moderationDecision.maxHistoryTurns);
    const runtimeForTools = {
      cloudflareConfigured: Boolean(cloudflareAdapter?.isConfigured()),
      activeCloudflareModel: cloudflareAdapter?.getModel(),
      neuronMode: moderationDecision.mode,
      remainingDailyNeurons: moderationDecision.remainingDailyNeurons,
    };

    const toolGen = await freeToolAdapter.generateWithTools({
      message: effectiveMessage,
      systemPrompt: toolSystemPrompt,
      history: compactedHistory,
      maxTokens: moderationDecision.maxOutputTokens,
      temperature: moderationDecision.temperature,
      toolExecutor: (toolName, rawArgs) =>
        executeTitanSafeChatTool(toolName, rawArgs, {
          runtimeContext: () => runtimeForTools,
          usageSummaryProvider: () => activeModerator.getUsageSummary(cleanSessionId),
          providerStatus: freeToolAdapter.getStatusSummary(),
          customSkillRunner: async (customName, customArgs) => {
            if (!request.skillPackageManager) return null;
            const queryText =
              typeof customArgs.query === 'string' && customArgs.query.trim()
                ? customArgs.query
                : effectiveMessage;
            const hits = request.skillPackageManager.matchInstalledSkillsForMessage(
              `${customName} ${queryText}`,
              expertRoute.activeCore
            );
            if (hits.length === 0) return null;
            return {
              ok: true,
              summary: hits.map((h) => `${h.name}: ${h.matchedKnowledge.join(' | ')}`).join('; '),
              payload: hits,
            };
          },
        }),
    });

    const usedAnyRemoteCall = toolGen.requestsUsed > 0;
    const toolUsageSummary = usedAnyRemoteCall
      ? activeModerator.recordTurnUsage({
          sessionId: cleanSessionId,
          usedCloudflare: false,
          usedFreeProvider: true,
          requestsCount: toolGen.requestsUsed,
          provider: `${toolGen.providerKind}:${toolGen.model}`,
          inputTokens: toolGen.inputTokens,
          outputTokens: toolGen.outputTokens,
        })
      : activeModerator.getUsageSummary(cleanSessionId);

    if (toolGen.ok && toolGen.reply) {
      let sanitizedToolReply = sanitizeFinalChatReply(toolGen.reply);
      const usedToolSuccessfully = toolGen.toolCallsExecuted.some((t) => t.ok);
      let toolHealthCheck = inspectHealthyResponse(sanitizedToolReply, {
        query: lookupQuery,
        onePieceAllowed: allowLoreDiscussion,
        activeCores: expertRoute.fourCores?.activeCores,
        isFactualOrCurrentQuery: isFactualQuery,
        hasVerifiedEvidence:
          hasVerifiedDeliberationEvidence ||
          deliberationSources.length > 0 ||
          isCatalogQueryTurn ||
          usedToolSuccessfully ||
          installedSkillStatements.length > 0,
        isUserConfirmedOrGrounded:
          isUserSuppliedPremiseOrQuote ||
          !isFactualQuery ||
          isCatalogQueryTurn ||
          usedToolSuccessfully,
        consistentModelGrounded: true,
        userConfirmedFacts,
        activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
        activeEntity: safeResolvedEntity,
      });

      if (toolHealthCheck.action !== 'fallback-required') {
        if (toolHealthCheck.reply) {
          sanitizedToolReply = toolHealthCheck.reply;
        }
        const finalToolReply = exposeSources
          ? sanitizedToolReply
          : stripUnsolicitedSourceBlocks(sanitizedToolReply);

        if (cleanSessionId) {
          TITAN_CHAT_SESSION_STORE.appendTurns(
            cleanSessionId,
            [
              { speaker: 'user', text: effectiveMessage },
              { speaker: 'bot', text: finalToolReply },
            ],
            8
          );
          TITAN_CHAT_SESSION_STORE.saveActiveFocus?.(cleanSessionId, activeFocus);
        }

        return {
          ok: true,
          reply: finalToolReply,
          model: `${toolGen.providerKind}:${toolGen.model}`,
          sources: exposeSources ? deliberationSources : [],
          latencyMs: Math.max(0, Date.now() - startedAt),
          fallbackUsed: false,
          ...(expertRoute.activeCore ? { activeCore: expertRoute.activeCore } : {}),
          ...(expertRoute.fourCores ? { fourCores: expertRoute.fourCores } : {}),
          ...(crossConsultation ? { crossConsultation } : {}),
          ...(toolGen.toolCallsExecuted.length > 0
            ? { toolCallsExecuted: toolGen.toolCallsExecuted }
            : {}),
          healthyInspection: {
            passed: toolHealthCheck.passed,
            adjusted: toolHealthCheck.adjusted,
            issues: toolHealthCheck.issues,
            threadPreserved: toolHealthCheck.threadPreserved,
            latencyMs: toolHealthCheck.latencyMs,
          },
          expertRouting: expertRoute,
          neuronModeration: {
            ...moderationDecision,
            usage: toolUsageSummary,
          },
          ...(freeModelsSkillOutcome.skillMeta
            ? { freeModelSkill: freeModelsSkillOutcome.skillMeta }
            : {}),
          ...(deliberation
            ? {
                deliberation: {
                  consultId: deliberation.consultId,
                  serverTimestamp: serverNowIso,
                  sourceOrigin: deliberation.search.sourceOrigin,
                  ...(deliberation.search.providersUsed
                    ? { providersUsed: deliberation.search.providersUsed }
                    : {}),
                  confidenceScore: deliberation.verdict.confidenceScore,
                  confidenceBand: deliberation.verdict.confidenceBand,
                  rigorScore: deliberation.criticalJudgment.overallRigorScore,
                  cacheHit: deliberation.search.cacheHit,
                  faultsCount: deliberation.faultsAndImprovements.length,
                  learningApplied: deliberation.learningUpdate.applied,
                },
              }
            : {}),
        };
      }
    } else if (!toolGen.ok) {
      freeProviderNotice =
        toolGen.failureKind === 'rate-limited'
          ? 'El proveedor gratuito alcanzó su límite temporal de peticiones (sin reintentos para cuidar la cuota); continúo con el motor integrado local.'
          : toolGen.failureKind === 'invalid-key'
            ? 'La credencial configurada en el servidor fue rechazada por el proveedor; sigo con el motor integrado local.'
            : toolGen.failureKind === 'network-error'
              ? 'No hubo respuesta de red del proveedor gratuito; sigo de inmediato con el motor integrado local.'
              : sanitizeProviderErrorMessage(
                  toolGen.fallbackReason ||
                    'El proveedor gratuito no devolvió respuesta válida; sigo en local.'
                );
    }
  }

  // 2) Puente gratuito de Cloudflare Workers AI (si no fue ya gestionado por LocalMcpHub)
  if (
    !hasExternalModelConfigured() &&
    (!localMcpHub || (!mcpHasCloudflareProvider && !mcpHasOpenAiProvider)) &&
    cloudflareAdapter?.isConfigured() &&
    moderationDecision.allowCloudflare &&
    !resolvedAttachment
  ) {
    const verifiedEvidenceLines = [
      ...(deliberation?.verdict.accepted.map((a) => a.statement) ?? []),
      ...(!timeSensitiveQuery && deliberation && !deliberation.search.offlineFallback
        ? deliberation.verdict.qualified.map((q) => q.statement)
        : []),
      ...installedSkillStatements,
      ...installedSkillSystemHints,
      ...freeModelsSkillOutcome.contextHints,
    ];
    const cfSystemPrompt = buildTitanCloudflarePromptContext({
      personalityInstruction: personality.systemInstruction,
      activeCores: expertRoute.fourCores?.activeCores ?? ['charla-natural'],
      userName: request.userName,
      serverNowIso,
      activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
      activeEntity: safeResolvedEntity,
      clarifiedDetail: followUpResolution.clarifiedDetail,
      userConfirmedFacts,
      verifiedEvidence: verifiedEvidenceLines,
      trainedHints: localTrainedHints,
      exposeSources,
      maxSystemChars: Math.max(900, moderationDecision.maxPromptChars),
    });
    const compactedHistory = history.slice(-moderationDecision.maxHistoryTurns);

    const cfResult = await cloudflareAdapter.generateReply({
      message: effectiveMessage,
      systemPrompt: cfSystemPrompt,
      history: compactedHistory,
      maxTokens: moderationDecision.maxOutputTokens,
      temperature: moderationDecision.temperature,
      ...(freeModelsSkillOutcome.selectedCloudflareModel
        ? { model: freeModelsSkillOutcome.selectedCloudflareModel }
        : {}),
    });

    if (cfResult.ok && cfResult.reply) {
      let sanitizedCf = sanitizeFinalChatReply(cfResult.reply);
      let cfHealthCheck = inspectHealthyResponse(sanitizedCf, {
        query: lookupQuery,
        onePieceAllowed: allowLoreDiscussion,
        activeCores: expertRoute.fourCores?.activeCores,
        isFactualOrCurrentQuery: isFactualQuery,
        hasVerifiedEvidence:
          hasVerifiedDeliberationEvidence ||
          deliberationSources.length > 0 ||
          isCatalogQueryTurn ||
          installedSkillStatements.length > 0,
        isUserConfirmedOrGrounded:
          isUserSuppliedPremiseOrQuote || !isFactualQuery || isCatalogQueryTurn,
        consistentModelGrounded: true,
        userConfirmedFacts,
        activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
        activeEntity: safeResolvedEntity,
      });

      const cfUsage = activeModerator.recordTurnUsage({
        sessionId: cleanSessionId,
        usedCloudflare: true,
        provider: cfResult.model,
        inputTokens: cfResult.inputTokens,
        outputTokens: cfResult.outputTokens,
        explicitNeurons: cfResult.neuronsEstimated,
      });

      if (cfHealthCheck.action !== 'fallback-required') {
        if (cfHealthCheck.reply) {
          sanitizedCf = cfHealthCheck.reply;
        }
        const finalCfReply = exposeSources
          ? sanitizedCf
          : stripUnsolicitedSourceBlocks(sanitizedCf);

        if (cleanSessionId) {
          TITAN_CHAT_SESSION_STORE.appendTurns(
            cleanSessionId,
            [
              { speaker: 'user', text: effectiveMessage },
              { speaker: 'bot', text: finalCfReply },
            ],
            8
          );
          TITAN_CHAT_SESSION_STORE.saveActiveFocus?.(cleanSessionId, activeFocus);
        }

        return {
          ok: true,
          reply: finalCfReply,
          model: cfResult.model,
          sources: exposeSources ? deliberationSources : [],
          latencyMs: Math.max(0, Date.now() - startedAt),
          fallbackUsed: false,
          ...(expertRoute.activeCore ? { activeCore: expertRoute.activeCore } : {}),
          ...(expertRoute.fourCores ? { fourCores: expertRoute.fourCores } : {}),
          ...(crossConsultation ? { crossConsultation } : {}),
          ...(freeProviderNotice ? { freeProviderNotice } : {}),
          healthyInspection: {
            passed: cfHealthCheck.passed,
            adjusted: cfHealthCheck.adjusted,
            issues: cfHealthCheck.issues,
            threadPreserved: cfHealthCheck.threadPreserved,
            latencyMs: cfHealthCheck.latencyMs,
          },
          expertRouting: expertRoute,
          neuronModeration: {
            ...moderationDecision,
            usage: cfUsage,
          },
          ...(freeModelsSkillOutcome.skillMeta
            ? { freeModelSkill: freeModelsSkillOutcome.skillMeta }
            : {}),
          ...(deliberation
            ? {
                deliberation: {
                  consultId: deliberation.consultId,
                  serverTimestamp: serverNowIso,
                  sourceOrigin: deliberation.search.sourceOrigin,
                  ...(deliberation.search.providersUsed
                    ? { providersUsed: deliberation.search.providersUsed }
                    : {}),
                  confidenceScore: deliberation.verdict.confidenceScore,
                  confidenceBand: deliberation.verdict.confidenceBand,
                  rigorScore: deliberation.criticalJudgment.overallRigorScore,
                  cacheHit: deliberation.search.cacheHit,
                  faultsCount: deliberation.faultsAndImprovements.length,
                  learningApplied: deliberation.learningUpdate.applied,
                },
              }
            : {}),
        };
      }
    }
  }

  if (!hasExternalModelConfigured()) {
    if (isCatalogQueryTurn && !freeModelsSkillOutcome.triggered) {
      freeModelsSkillOutcome = await ensureFreeModelsSkillOutcome();
    }
    let rawReply = '';
    if (isCatalogQueryTurn && freeModelsSkillOutcome.naturalReply) {
      rawReply = freeModelsSkillOutcome.naturalReply;
    } else if (!timeSensitiveQuery && installedSkillStatements.length > 0 && !hasVerifiedDeliberationEvidence) {
      rawReply = formatEvidenceWithPersonality({
        query: lookupQuery,
        personality,
        acceptedStatements: installedSkillStatements,
        qualifiedStatements: [],
        offlineFallback: false,
        confidenceBand: 'media',
        isTimeSensitive: false,
      });
    } else if (
      resolvedAttachment ||
      (skipDeliberation && (!isFactualQuery || isUserSuppliedPremiseOrQuote || isSpecialistFastCore)) ||
      (isUserSuppliedPremiseOrQuote && !hasVerifiedDeliberationEvidence)
    ) {
      rawReply = buildGeneralChatFallbackReply(effectiveMessage, 'FAST_LOCAL', {
        personalityId: personality.id,
        customPersonality: personality.customText,
        attachment: resolvedAttachment,
        history,
        userName: request.userName,
        fourCores: expertRoute.fourCores,
        crossConsultation,
        precomputedFollowUp: followUpResolution,
      });
    } else if (deliberation) {
      const diagnostics = buildEvidenceDiagnosticsFromDeliberation({
        query: lookupQuery,
        search: deliberation.search,
        criticalJudgment: deliberation.criticalJudgment,
        isFollowUpSearch:
          followUpResolution.isFollowUpWithoutSubject || Boolean(followUpResolution.isRefinement),
      });
      rawReply = formatEvidenceWithPersonality({
        query: lookupQuery,
        personality,
        acceptedStatements: deliberation.verdict.accepted.map((a) => a.statement),
        qualifiedStatements: deliberation.search.offlineFallback
          ? []
          : deliberation.verdict.qualified.map((q) => q.statement),
        offlineFallback: deliberation.search.offlineFallback,
        confidenceBand: deliberation.verdict.confidenceBand,
        hasContradictions: deliberation.criticalJudgment.contradictionsFound > 0,
        isTimeSensitive: timeSensitiveQuery,
        diagnostics,
      });
    } else if (!timeSensitiveQuery && localTrainedHints.length > 0) {
      rawReply = formatEvidenceWithPersonality({
        query: lookupQuery,
        personality,
        acceptedStatements: localTrainedHints,
        qualifiedStatements: [],
        offlineFallback: false,
        confidenceBand: 'media',
        isTimeSensitive: false,
      });
    } else {
      // Consulta factual sin buscador o con timeout: respuesta honesta sin inventar
      rawReply = formatEvidenceWithPersonality({
        query: lookupQuery,
        personality,
        acceptedStatements: [],
        qualifiedStatements: [],
        offlineFallback: true,
        confidenceBand: 'baja',
        isTimeSensitive: timeSensitiveQuery,
        diagnostics: {
          failureReason: typeof request.consultRunner === 'function' ? 'timeout' : 'offline',
          sourcesCheckedCount: 0,
          isFollowUpSearch:
            followUpResolution.isFollowUpWithoutSubject || Boolean(followUpResolution.isRefinement),
        },
      });
    }

    let sanitizedReply = sanitizeFinalChatReply(rawReply);
    let healthCheck = inspectHealthyResponse(sanitizedReply, {
      query: lookupQuery,
      onePieceAllowed: allowLoreDiscussion,
      activeCores: expertRoute.fourCores?.activeCores,
      isFactualOrCurrentQuery: isFactualQuery,
      hasVerifiedEvidence:
        hasVerifiedDeliberationEvidence ||
        (!timeSensitiveQuery && (localTrainedHints.length > 0 || installedSkillStatements.length > 0)) ||
        isCatalogQueryTurn,
      isUserConfirmedOrGrounded: isUserSuppliedPremiseOrQuote || isCatalogQueryTurn,
      consistentModelGrounded:
        isUserSuppliedPremiseOrQuote ||
        (!timeSensitiveQuery && (localTrainedHints.length > 0 || installedSkillStatements.length > 0)) ||
        isCatalogQueryTurn,
      userConfirmedFacts,
      activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
      activeEntity: safeResolvedEntity,
    });
    if (healthCheck.action === 'fallback-required') {
      const recoveredRaw =
        isFactualQuery && !isUserSuppliedPremiseOrQuote
          ? formatEvidenceWithPersonality({
              query: lookupQuery,
              personality,
              acceptedStatements: [],
              qualifiedStatements: [],
              offlineFallback: true,
              confidenceBand: 'baja',
              isTimeSensitive: timeSensitiveQuery,
              diagnostics: {
                failureReason: 'insufficient',
                sourcesCheckedCount: deliberation?.search.sources.length ?? 0,
              },
            })
          : buildGeneralChatFallbackReply(effectiveMessage, 'HEALTH_GUARD_RECOVERY', {
              personalityId: personality.id,
              customPersonality: personality.customText,
              attachment: resolvedAttachment,
              history,
              userName: request.userName,
              fourCores: expertRoute.fourCores,
              crossConsultation,
              precomputedFollowUp: followUpResolution,
            });
      sanitizedReply = sanitizeFinalChatReply(recoveredRaw);
      healthCheck = inspectHealthyResponse(sanitizedReply, {
        query: lookupQuery,
        onePieceAllowed: allowLoreDiscussion,
        activeCores: expertRoute.fourCores?.activeCores,
        isFactualOrCurrentQuery: isFactualQuery,
        hasVerifiedEvidence: hasVerifiedDeliberationEvidence,
        isUserConfirmedOrGrounded: isUserSuppliedPremiseOrQuote,
        consistentModelGrounded: isUserSuppliedPremiseOrQuote,
        userConfirmedFacts,
        activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
        activeEntity: safeResolvedEntity,
      });
    } else if (healthCheck.reply) {
      sanitizedReply = healthCheck.reply;
    }

    const fallbackReply = exposeSources
      ? sanitizedReply
      : stripUnsolicitedSourceBlocks(sanitizedReply);

    const localUsage = activeModerator.recordTurnUsage({
      sessionId: cleanSessionId,
      usedCloudflare: false,
      usedFreeProvider: false,
      provider: 'titan-respaldo-natural',
      inputTokens: 0,
      outputTokens: 0,
    });

    if (cleanSessionId) {
      TITAN_CHAT_SESSION_STORE.appendTurns(
        cleanSessionId,
        [
          { speaker: 'user', text: effectiveMessage },
          { speaker: 'bot', text: fallbackReply },
        ],
        8
      );
      TITAN_CHAT_SESSION_STORE.saveActiveFocus?.(cleanSessionId, activeFocus);
    }

    return {
      ok: true,
      reply: fallbackReply,
      model: 'titan-respaldo-natural',
      sources: exposeSources ? deliberationSources : [],
      latencyMs: Math.max(0, Date.now() - startedAt),
      fallbackUsed: true,
      ...(expertRoute.activeCore ? { activeCore: expertRoute.activeCore } : {}),
      ...(expertRoute.fourCores ? { fourCores: expertRoute.fourCores } : {}),
      ...(crossConsultation ? { crossConsultation } : {}),
      ...(freeProviderNotice ? { freeProviderNotice } : {}),
      healthyInspection: {
        passed: healthCheck.passed,
        adjusted: healthCheck.adjusted,
        issues: healthCheck.issues,
        threadPreserved: healthCheck.threadPreserved,
        latencyMs: healthCheck.latencyMs,
      },
      expertRouting: expertRoute,
      neuronModeration: {
        ...moderationDecision,
        usage: localUsage,
      },
      ...(freeModelsSkillOutcome.skillMeta
        ? { freeModelSkill: freeModelsSkillOutcome.skillMeta }
        : {}),
      ...(deliberation
        ? {
            deliberation: {
              consultId: deliberation.consultId,
              serverTimestamp: serverNowIso,
              sourceOrigin: deliberation.search.sourceOrigin,
              ...(deliberation.search.providersUsed
                ? { providersUsed: deliberation.search.providersUsed }
                : {}),
              confidenceScore: deliberation.verdict.confidenceScore,
              confidenceBand: deliberation.verdict.confidenceBand,
              rigorScore: deliberation.criticalJudgment.overallRigorScore,
              cacheHit: deliberation.search.cacheHit,
              faultsCount: deliberation.faultsAndImprovements.length,
              learningApplied: deliberation.learningUpdate.applied,
            },
          }
        : {}),
    };
  }

  // Solo se alcanza si TITAN_ALLOW_PAID_LLM === 'true' y existe GEMINI_API_KEY válida
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const liveSnippetsBlock =
    deliberation && !deliberation.search.offlineFallback
      ? deliberation.search.sources
          .map((s) => `- ${s.title}${s.snippet ? `: ${s.snippet}` : ''}`)
          .slice(0, 4)
          .join('\n')
      : '';

  const deliberationNote =
    deliberation && !deliberation.search.offlineFallback
      ? [
          '\n[Contexto interno verificado en vivo para redactar tu respuesta natural — NO cites estas etiquetas:]',
          followUpResolution.resolvedFromHistory
            ? `Consulta resuelta con historial previo: ${lookupQuery}`
            : '',
          `Origen de búsqueda: ${deliberation.search.sourceOrigin} (${deliberation.search.provider})${deliberation.search.providersUsed?.length ? ` · Fuentes directas: ${deliberation.search.providersUsed.join(', ')}` : ''} · Fecha servidor: ${serverNowIso}`,
          `Evidencia resumida: ${deliberation.search.summary}`,
          liveSnippetsBlock ? `Snippets descargados en vivo:\n${liveSnippetsBlock}` : '',
          deliberation.verdict.accepted.length > 0
            ? `Hechos aceptados y vigentes: ${deliberation.verdict.accepted.map((i) => i.statement).join(' | ')}`
            : '',
          deliberation.verdict.qualified.length > 0
            ? `Matices requeridos: ${deliberation.verdict.qualified.map((i) => i.statement).join(' | ')}`
            : '',
          deliberation.verdict.rejected.length > 0
            ? `Datos descartados por obsolescencia o falta de verificación (NO los uses como vigentes): ${deliberation.verdict.rejected.map((i) => i.statement).join(' | ')}`
            : '',
          deliberation.criticalJudgment.unresolvedGaps.length > 0
            ? `Cautelas: ${deliberation.criticalJudgment.unresolvedGaps.join(' | ')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  const contents = [
    ...history.map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.text }],
    })),
    {
      role: 'user',
      parts: [{ text: effectiveMessage }],
    },
  ];

  const userNameNote =
    typeof request.userName === 'string' && request.userName.trim()
      ? `\nEl usuario se llama ${request.userName.trim().slice(0, 40)}.`
      : '';

  const temporalClockNote = [
    `\nFecha y hora actual real del servidor: ${serverNowIso} (${humanServerDate} UTC).`,
    'Toma esta fecha como el presente autoritativo. Descarta cualquier dato de tu entrenamiento previo que haya quedado desactualizado respecto a esta fecha y prioriza la evidencia descargada en vivo.',
  ].join('\n');

  const sourceVisibilityNote = exposeSources
    ? ''
    : '\nNo agregues listas de enlaces, URLs ni pies de fuentes o referencias en tu respuesta, ya que el usuario no las solicitó.';

  const personalityNote = `\n${personality.systemInstruction}`;
  const activeThreadNote =
    followUpResolution.activeTopic || userConfirmedFacts.length > 0
      ? `\n[Hilo activo de la conversación — mantén el enfoque estrictamente aquí y no cambies de tema ni pongas en duda premisas confirmadas/aclaradas por el usuario solo por falta de enlace en el mensaje: Tema="${followUpResolution.activeTopic ?? activeFocus.activeTopic}"${
        safeResolvedEntity ? ` · Entidad="${safeResolvedEntity}"` : ''
        }${
          followUpResolution.clarifiedDetail ? ` · Aclaración="${followUpResolution.clarifiedDetail}"` : ''
        }${
          userConfirmedFacts.length > 0 ? ` · Confirmado en charla="${userConfirmedFacts.join(' | ')}"` : ''
        }]`
      : '';

  const systemInstruction = `${TITAN_GENERAL_SYSTEM_INSTRUCTION}${personalityNote}${temporalClockNote}${userNameNote}${sourceVisibilityNote}${activeThreadNote}${deliberationNote}`;
  const model = 'gemini-4-hydrogen';

  let reply = '';
  let sources: TitanGeneralChatSource[] = [...deliberationSources];
  let lastFinishReason: string | undefined;

  if (!resolvedAttachment) {
    try {
      const response1 = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          ...(deliberationSources.length === 0 ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });
      reply = extractResponseText(response1);
      sources = mergeSources(sources, extractGroundingSources(response1));
      lastFinishReason = extractFinishReason(response1);
    } catch {
      reply = '';
    }

    if (!reply) {
      try {
        const response2 = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: `${TITAN_DIRECT_FALLBACK_INSTRUCTION}${personalityNote}${userNameNote}${activeThreadNote}`,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        reply = extractResponseText(response2);
        lastFinishReason = extractFinishReason(response2);
      } catch {
        reply = '';
      }
    }
  }

  let fallbackUsed = false;
  if (!reply) {
    reply =
      resolvedAttachment ||
      (skipDeliberation && (!isFactualQuery || isUserSuppliedPremiseOrQuote || isSpecialistFastCore)) ||
      (isUserSuppliedPremiseOrQuote && !hasVerifiedDeliberationEvidence)
        ? buildGeneralChatFallbackReply(effectiveMessage, lastFinishReason, {
            personalityId: personality.id,
            customPersonality: personality.customText,
            attachment: resolvedAttachment,
            history,
            userName: request.userName,
            fourCores: expertRoute.fourCores,
            crossConsultation,
            precomputedFollowUp: followUpResolution,
          })
        : formatEvidenceWithPersonality({
            query: lookupQuery,
            personality,
            acceptedStatements: deliberation?.verdict.accepted.map((a) => a.statement) ?? [],
            qualifiedStatements:
              deliberation && !deliberation.search.offlineFallback
                ? deliberation.verdict.qualified.map((q) => q.statement)
                : [],
            offlineFallback: !deliberation || deliberation.search.offlineFallback,
            confidenceBand: deliberation?.verdict.confidenceBand ?? 'baja',
            hasContradictions: (deliberation?.criticalJudgment.contradictionsFound ?? 0) > 0,
            isTimeSensitive: timeSensitiveQuery,
            diagnostics: deliberation
              ? buildEvidenceDiagnosticsFromDeliberation({
                  query: lookupQuery,
                  search: deliberation.search,
                  criticalJudgment: deliberation.criticalJudgment,
                  isFollowUpSearch:
                    followUpResolution.isFollowUpWithoutSubject ||
                    Boolean(followUpResolution.isRefinement),
                })
              : {
                  failureReason: typeof request.consultRunner === 'function' ? 'timeout' : 'offline',
                  sourcesCheckedCount: 0,
                  isFollowUpSearch:
                    followUpResolution.isFollowUpWithoutSubject ||
                    Boolean(followUpResolution.isRefinement),
                },
          });
    if (!deliberation || deliberation.search.offlineFallback) {
      sources = [];
    }
    fallbackUsed = true;
  }

  let sanitizedFinal = sanitizeFinalChatReply(reply);
  let externalHealthCheck = inspectHealthyResponse(sanitizedFinal, {
    query: lookupQuery,
    onePieceAllowed: allowLoreDiscussion,
    activeCores: expertRoute.fourCores?.activeCores,
    isFactualOrCurrentQuery: isFactualQuery,
    hasVerifiedEvidence: hasVerifiedDeliberationEvidence || sources.length > 0,
    isUserConfirmedOrGrounded: isUserSuppliedPremiseOrQuote || (!fallbackUsed && !isFactualQuery),
    consistentModelGrounded: !fallbackUsed || isUserSuppliedPremiseOrQuote,
    userConfirmedFacts,
    activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
    activeEntity: safeResolvedEntity,
  });
  if (externalHealthCheck.action === 'fallback-required') {
    const recoveredRaw =
      isFactualQuery && !isUserSuppliedPremiseOrQuote
        ? formatEvidenceWithPersonality({
            query: lookupQuery,
            personality,
            acceptedStatements: [],
            qualifiedStatements: [],
            offlineFallback: true,
            confidenceBand: 'baja',
            isTimeSensitive: timeSensitiveQuery,
            diagnostics: {
              failureReason: 'insufficient',
              sourcesCheckedCount: sources.length,
            },
          })
        : buildGeneralChatFallbackReply(effectiveMessage, 'HEALTH_GUARD_RECOVERY', {
            personalityId: personality.id,
            customPersonality: personality.customText,
            attachment: resolvedAttachment,
            history,
            userName: request.userName,
            fourCores: expertRoute.fourCores,
            crossConsultation,
            precomputedFollowUp: followUpResolution,
          });
    sanitizedFinal = sanitizeFinalChatReply(recoveredRaw);
    externalHealthCheck = inspectHealthyResponse(sanitizedFinal, {
      query: lookupQuery,
      onePieceAllowed: allowLoreDiscussion,
      activeCores: expertRoute.fourCores?.activeCores,
      isFactualOrCurrentQuery: isFactualQuery,
      hasVerifiedEvidence: hasVerifiedDeliberationEvidence || sources.length > 0,
      isUserConfirmedOrGrounded: isUserSuppliedPremiseOrQuote,
      consistentModelGrounded: isUserSuppliedPremiseOrQuote,
      userConfirmedFacts,
      activeTopic: followUpResolution.activeTopic ?? activeFocus.activeTopic,
      activeEntity: safeResolvedEntity,
    });
    if (isFactualQuery) sources = [];
    fallbackUsed = true;
  } else if (externalHealthCheck.reply) {
    sanitizedFinal = externalHealthCheck.reply;
  }

  const finalReply = exposeSources ? sanitizedFinal : stripUnsolicitedSourceBlocks(sanitizedFinal);

  if (cleanSessionId) {
    TITAN_CHAT_SESSION_STORE.appendTurns(
      cleanSessionId,
      [
        { speaker: 'user', text: effectiveMessage },
        { speaker: 'bot', text: finalReply },
      ],
      8
    );
    TITAN_CHAT_SESSION_STORE.saveActiveFocus?.(cleanSessionId, activeFocus);
  }

  return {
    ok: true,
    reply: finalReply,
    model: fallbackUsed ? 'titan-respaldo-natural' : model,
    sources: exposeSources ? sources : [],
    latencyMs: Math.max(0, Date.now() - startedAt),
    ...(fallbackUsed ? { fallbackUsed: true } : {}),
    ...(expertRoute.activeCore ? { activeCore: expertRoute.activeCore } : {}),
    ...(expertRoute.fourCores ? { fourCores: expertRoute.fourCores } : {}),
    ...(crossConsultation ? { crossConsultation } : {}),
    healthyInspection: {
      passed: externalHealthCheck.passed,
      adjusted: externalHealthCheck.adjusted,
      issues: externalHealthCheck.issues,
      threadPreserved: externalHealthCheck.threadPreserved,
      latencyMs: externalHealthCheck.latencyMs,
    },
    expertRouting: expertRoute,
    ...(deliberation
      ? {
          deliberation: {
            consultId: deliberation.consultId,
            serverTimestamp: serverNowIso,
            sourceOrigin: deliberation.search.sourceOrigin,
            ...(deliberation.search.providersUsed
              ? { providersUsed: deliberation.search.providersUsed }
              : {}),
            confidenceScore: deliberation.verdict.confidenceScore,
            confidenceBand: deliberation.verdict.confidenceBand,
            rigorScore: deliberation.criticalJudgment.overallRigorScore,
            cacheHit: deliberation.search.cacheHit,
            faultsCount: deliberation.faultsAndImprovements.length,
            learningApplied: deliberation.learningUpdate.applied,
          },
        }
      : {}),
  };
}

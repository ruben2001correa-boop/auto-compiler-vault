/**
 * SKILL: MODERADOR DE NEURONAS Y CONSUMO MODERADO DE TITÁN
 * (src/titan/titanNeuronModerator.ts)
 *
 * Mide y modera el gasto estimado de neuronas/tokens ANTES de invocar
 * Cloudflare Workers AI o ejecutar flujos costosos, operando 100% gratis
 * dentro del límite diario gratuito de Cloudflare (10,000 neuronas/día).
 *
 * Modos soportados:
 *   - `suave`    : contexto amplio (hasta 6 turnos), salida rica (~320 tokens)
 *   - `moderado` : equilibrio entre naturalidad y ahorro (hasta 4 turnos, ~220 tokens)
 *   - `ahorro`   : compactación máxima (2 turnos, ~140 tokens) y prioridad local en charlas breves
 */

import type { TitanCoreSpecialistId } from './titanFourCores.ts';

export type TitanNeuronMode = 'suave' | 'moderado' | 'ahorro';

export interface TitanNeuronModePolicy {
  mode: TitanNeuronMode;
  label: string;
  description: string;
  maxHistoryTurns: number;
  maxPromptChars: number;
  maxOutputTokens: number;
  temperature: number;
  skipCloudflareOnSimpleChat: boolean;
  dailySoftWarningRatio: number;
}

export const TITAN_NEURON_MODE_POLICIES: Record<TitanNeuronMode, TitanNeuronModePolicy> = {
  suave: {
    mode: 'suave',
    label: 'Suave',
    description: 'Prioriza fluidez y contexto amplio (hasta 6 turnos) manteniendo control diario.',
    maxHistoryTurns: 6,
    maxPromptChars: 2400,
    maxOutputTokens: 320,
    temperature: 0.72,
    skipCloudflareOnSimpleChat: false,
    dailySoftWarningRatio: 0.85,
  },
  moderado: {
    mode: 'moderado',
    label: 'Moderado',
    description: 'Equilibrio recomendado: compacta historial a 4 turnos y resuelve saludos cortos en local.',
    maxHistoryTurns: 4,
    maxPromptChars: 1600,
    maxOutputTokens: 220,
    temperature: 0.65,
    skipCloudflareOnSimpleChat: true,
    dailySoftWarningRatio: 0.8,
  },
  ahorro: {
    mode: 'ahorro',
    label: 'Ahorro',
    description: 'Máximo ahorro gratuito: 2 turnos de contexto y uso de Cloudflare solo cuando aporta valor real.',
    maxHistoryTurns: 2,
    maxPromptChars: 1000,
    maxOutputTokens: 140,
    temperature: 0.55,
    skipCloudflareOnSimpleChat: true,
    dailySoftWarningRatio: 0.7,
  },
};

export const DEFAULT_CLOUDFLARE_DAILY_NEURON_LIMIT = 10000;
export const DEFAULT_FREE_DAILY_REQUEST_LIMIT = 45;
export const DEFAULT_FREE_DAILY_TOKEN_LIMIT = 60000;

export interface TitanNeuronTurnEvaluationInput {
  message: string;
  historyCount: number;
  mode?: TitanNeuronMode;
  sessionId?: string;
  activeCore?: TitanCoreSpecialistId;
  category?: 'charla-casual' | 'consulta-datos' | 'creacion-arte' | 'coordinacion-tareas';
  hasAttachment?: boolean;
  isSimpleGreetingOrAck?: boolean;
  isSimpleLocalMathOrTime?: boolean;
  hasLocalEvidenceOnly?: boolean;
  cloudflareConfigured: boolean;
  freeProviderConfigured?: boolean;
}

export interface TitanNeuronTurnDecision {
  mode: TitanNeuronMode;
  allowCloudflare: boolean;
  allowFreeToolAdapter: boolean;
  reason: string;
  maxHistoryTurns: number;
  maxPromptChars: number;
  maxOutputTokens: number;
  temperature: number;
  recommendedNeuronBand: 'zero' | 'ultra-low' | 'low' | 'medium';
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedTurnNeurons: number;
  projectedDailyNeurons: number;
  remainingDailyNeurons: number;
  dailyLimit: number;
  nearDailyLimit: boolean;
  dailyCapReached: boolean;
  freeProviderCapReached: boolean;
  remainingFreeRequests: number;
  dailyRequestLimit: number;
  remainingFreeTokens: number;
  dailyTokenLimit: number;
}

export interface TitanNeuronUsageSummary {
  mode: TitanNeuronMode;
  dayKey: string;
  dailyLimit: number;
  lastTurnNeurons: number;
  lastTurnTokens: number;
  lastTurnProvider: string;
  sessionNeurons: number;
  sessionTurns: number;
  todayNeurons: number;
  todayTokens: number;
  todayExternalCalls: number;
  todayLocalBypassedCalls: number;
  remainingTodayNeurons: number;
  todayFreeRequests: number;
  dailyRequestLimit: number;
  remainingFreeRequests: number;
  todayFreeTokens: number;
  dailyTokenLimit: number;
  remainingFreeTokens: number;
  nearDailyLimit: boolean;
  updatedAt: string;
}

export interface TitanNeuronPersistedState {
  version: 1;
  mode: TitanNeuronMode;
  dailyLimit: number;
  dayKey: string;
  todayNeurons: number;
  todayTokens: number;
  todayExternalCalls: number;
  todayLocalBypassedCalls: number;
  todayFreeRequests?: number;
  todayFreeTokens?: number;
  dailyRequestLimit?: number;
  dailyTokenLimit?: number;
  lastTurnNeurons: number;
  lastTurnTokens: number;
  lastTurnProvider: string;
  sessions: Record<string, { neurons: number; turns: number; updatedAt: string }>;
  updatedAt: string;
}

export interface TitanNeuronModeratorOptions {
  defaultMode?: TitanNeuronMode;
  dailyLimit?: number;
  dailyRequestLimit?: number;
  dailyTokenLimit?: number;
  loadState?: () => TitanNeuronPersistedState | null;
  saveState?: (state: TitanNeuronPersistedState) => void;
  nowProvider?: () => Date;
}

export function normalizeNeuronMode(raw: unknown, fallback: TitanNeuronMode = 'moderado'): TitanNeuronMode {
  if (raw === 'suave' || raw === 'moderado' || raw === 'ahorro') {
    return raw;
  }
  return fallback;
}

function getUtcDayKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Estima neuronas de Cloudflare Workers AI de forma conservadora a partir de tokens
 * (~0.011 neuronas/token de entrada + ~0.022 neuronas/token de salida para 8B-fast).
 */
export function estimateWorkersAiNeuronsFromTokens(
  inputTokens: number,
  outputTokens: number
): number {
  const safeIn = Math.max(0, Math.round(inputTokens));
  const safeOut = Math.max(0, Math.round(outputTokens));
  return Math.max(1, Math.ceil(safeIn * 0.011 + safeOut * 0.022));
}

export function createTitanNeuronModerator(options: TitanNeuronModeratorOptions = {}) {
  const nowProvider = options.nowProvider ?? (() => new Date());
  const defaultLimit =
    typeof options.dailyLimit === 'number' &&
    Number.isFinite(options.dailyLimit) &&
    options.dailyLimit >= 100
      ? Math.round(options.dailyLimit)
      : DEFAULT_CLOUDFLARE_DAILY_NEURON_LIMIT;

  const defaultRequestLimit =
    typeof options.dailyRequestLimit === 'number' &&
    Number.isFinite(options.dailyRequestLimit) &&
    options.dailyRequestLimit >= 1
      ? Math.round(options.dailyRequestLimit)
      : DEFAULT_FREE_DAILY_REQUEST_LIMIT;
  const defaultTokenLimit =
    typeof options.dailyTokenLimit === 'number' &&
    Number.isFinite(options.dailyTokenLimit) &&
    options.dailyTokenLimit >= 500
      ? Math.round(options.dailyTokenLimit)
      : DEFAULT_FREE_DAILY_TOKEN_LIMIT;

  let state: TitanNeuronPersistedState = {
    version: 1,
    mode: normalizeNeuronMode(options.defaultMode, 'moderado'),
    dailyLimit: defaultLimit,
    dayKey: getUtcDayKey(nowProvider()),
    todayNeurons: 0,
    todayTokens: 0,
    todayExternalCalls: 0,
    todayLocalBypassedCalls: 0,
    todayFreeRequests: 0,
    todayFreeTokens: 0,
    dailyRequestLimit: defaultRequestLimit,
    dailyTokenLimit: defaultTokenLimit,
    lastTurnNeurons: 0,
    lastTurnTokens: 0,
    lastTurnProvider: 'titan-respaldo-natural',
    sessions: {},
    updatedAt: nowProvider().toISOString(),
  };

  if (typeof options.loadState === 'function') {
    try {
      const loaded = options.loadState();
      if (loaded && loaded.version === 1) {
        state = {
          ...state,
          ...loaded,
          mode: normalizeNeuronMode(loaded.mode, state.mode),
          dailyLimit:
            typeof loaded.dailyLimit === 'number' && loaded.dailyLimit >= 100
              ? loaded.dailyLimit
              : defaultLimit,
          todayFreeRequests:
            typeof loaded.todayFreeRequests === 'number' && loaded.todayFreeRequests >= 0
              ? loaded.todayFreeRequests
              : 0,
          todayFreeTokens:
            typeof loaded.todayFreeTokens === 'number' && loaded.todayFreeTokens >= 0
              ? loaded.todayFreeTokens
              : 0,
          dailyRequestLimit:
            typeof loaded.dailyRequestLimit === 'number' && loaded.dailyRequestLimit >= 1
              ? loaded.dailyRequestLimit
              : defaultRequestLimit,
          dailyTokenLimit:
            typeof loaded.dailyTokenLimit === 'number' && loaded.dailyTokenLimit >= 500
              ? loaded.dailyTokenLimit
              : defaultTokenLimit,
          sessions: loaded.sessions && typeof loaded.sessions === 'object' ? loaded.sessions : {},
        };
      }
    } catch {
      // Mantiene estado limpio en RAM si falla carga inicial
    }
  }

  function rolloverDayIfNeeded() {
    const today = getUtcDayKey(nowProvider());
    if (state.dayKey !== today) {
      state.dayKey = today;
      state.todayNeurons = 0;
      state.todayTokens = 0;
      state.todayExternalCalls = 0;
      state.todayLocalBypassedCalls = 0;
      state.todayFreeRequests = 0;
      state.todayFreeTokens = 0;
      state.lastTurnNeurons = 0;
      state.lastTurnTokens = 0;
      state.updatedAt = nowProvider().toISOString();
    }
  }

  function persistSafely() {
    if (typeof options.saveState !== 'function') return;
    try {
      options.saveState({
        ...state,
        sessions: { ...state.sessions },
      });
    } catch {
      // Nunca rompe el flujo de chat si el disco está en solo lectura
    }
  }

  function getMode(): TitanNeuronMode {
    return state.mode;
  }

  function setMode(nextMode: TitanNeuronMode): TitanNeuronMode {
    rolloverDayIfNeeded();
    state.mode = normalizeNeuronMode(nextMode, state.mode);
    state.updatedAt = nowProvider().toISOString();
    persistSafely();
    return state.mode;
  }

  function setDailyLimit(limit: number): number {
    rolloverDayIfNeeded();
    if (typeof limit === 'number' && Number.isFinite(limit) && limit >= 100) {
      state.dailyLimit = Math.min(100000, Math.round(limit));
      state.updatedAt = nowProvider().toISOString();
      persistSafely();
    }
    return state.dailyLimit;
  }

  function setFreeProviderLimits(limits: {
    dailyRequestLimit?: number;
    dailyTokenLimit?: number;
  }): { dailyRequestLimit: number; dailyTokenLimit: number } {
    rolloverDayIfNeeded();
    if (
      typeof limits.dailyRequestLimit === 'number' &&
      Number.isFinite(limits.dailyRequestLimit) &&
      limits.dailyRequestLimit >= 1
    ) {
      state.dailyRequestLimit = Math.min(10000, Math.round(limits.dailyRequestLimit));
    }
    if (
      typeof limits.dailyTokenLimit === 'number' &&
      Number.isFinite(limits.dailyTokenLimit) &&
      limits.dailyTokenLimit >= 500
    ) {
      state.dailyTokenLimit = Math.min(5_000_000, Math.round(limits.dailyTokenLimit));
    }
    state.updatedAt = nowProvider().toISOString();
    persistSafely();
    return {
      dailyRequestLimit: state.dailyRequestLimit ?? defaultRequestLimit,
      dailyTokenLimit: state.dailyTokenLimit ?? defaultTokenLimit,
    };
  }

  function evaluateTurn(input: TitanNeuronTurnEvaluationInput): TitanNeuronTurnDecision {
    rolloverDayIfNeeded();
    const activeMode = normalizeNeuronMode(input.mode ?? state.mode, state.mode);
    const policy = TITAN_NEURON_MODE_POLICIES[activeMode];

    const clampedHistory = Math.min(input.historyCount, policy.maxHistoryTurns);
    const estimatedInputChars = Math.min(
      policy.maxPromptChars,
      260 + input.message.length + clampedHistory * 220
    );
    const estimatedInputTokens = Math.max(40, Math.ceil(estimatedInputChars / 4));
    const estimatedOutputTokens = Math.min(
      policy.maxOutputTokens,
      Math.max(48, Math.round(policy.maxOutputTokens * 0.72))
    );
    const estimatedTurnNeurons = estimateWorkersAiNeuronsFromTokens(
      estimatedInputTokens,
      estimatedOutputTokens
    );

    const remainingBefore = Math.max(0, state.dailyLimit - state.todayNeurons);
    const projectedDailyNeurons = state.todayNeurons + estimatedTurnNeurons;
    const dailyCapReached =
      state.todayNeurons >= state.dailyLimit || projectedDailyNeurons > state.dailyLimit;
    const nearDailyLimit =
      projectedDailyNeurons >= Math.round(state.dailyLimit * policy.dailySoftWarningRatio);

    const freeReqsUsed = state.todayFreeRequests ?? 0;
    const freeTokensUsed = state.todayFreeTokens ?? 0;
    const reqLimit = state.dailyRequestLimit ?? defaultRequestLimit;
    const tokLimit = state.dailyTokenLimit ?? defaultTokenLimit;
    const remainingFreeRequests = Math.max(0, reqLimit - freeReqsUsed);
    const remainingFreeTokens = Math.max(0, tokLimit - freeTokensUsed);
    const freeProviderCapReached =
      freeReqsUsed >= reqLimit ||
      freeTokensUsed + estimatedInputTokens >= tokLimit;

    const freeConfigured = Boolean(input.freeProviderConfigured);
    let allowCloudflare = input.cloudflareConfigured;
    let allowFreeToolAdapter = freeConfigured;
    let reason = 'Permitido dentro del presupuesto gratuito de TITÁN.';

    if (!input.cloudflareConfigured && !freeConfigured) {
      allowCloudflare = false;
      allowFreeToolAdapter = false;
      reason = 'Sin proveedor externo gratuito configurado: operando en modo local integrado sin costo.';
    } else if (input.hasAttachment) {
      allowCloudflare = false;
      allowFreeToolAdapter = false;
      reason = 'Adjunto local detectado: se procesa localmente sin consumir cuota remota.';
    } else if (input.isSimpleLocalMathOrTime) {
      allowCloudflare = false;
      allowFreeToolAdapter = false;
      reason = 'Consulta directa local (hora/aritmética): resuelta en local con consumo cero.';
    } else if (policy.skipCloudflareOnSimpleChat && input.isSimpleGreetingOrAck) {
      allowCloudflare = false;
      allowFreeToolAdapter = false;
      reason = `Modo ${policy.label}: saludo o confirmación breve resuelta en local para ahorrar cuota.`;
    } else if (
      activeMode === 'ahorro' &&
      input.category === 'charla-casual' &&
      input.message.trim().length <= 42 &&
      !input.message.includes('?') &&
      !input.message.includes('¿')
    ) {
      allowCloudflare = false;
      allowFreeToolAdapter = false;
      reason = 'Modo Ahorro: mensaje casual corto atendido localmente sin gastar cuota diaria.';
    } else if (
      activeMode === 'ahorro' &&
      nearDailyLimit &&
      (input.activeCore === 'programacion' || input.activeCore === 'soluciones-errores')
    ) {
      allowCloudflare = false;
      allowFreeToolAdapter = false;
      reason = 'Modo Ahorro cerca del límite diario: diagnóstico rápido en local.';
    }

    if (allowCloudflare && dailyCapReached) {
      allowCloudflare = false;
      reason = `Tope diario gratuito de neuronas alcanzado (${state.todayNeurons}/${state.dailyLimit}): activado respaldo local.`;
    }

    if (allowFreeToolAdapter && freeProviderCapReached) {
      allowFreeToolAdapter = false;
      reason = `Cuota diaria gratuita del proveedor alcanzada (${freeReqsUsed}/${reqLimit} peticiones, ${freeTokensUsed}/${tokLimit} tokens).`;
    }

    const nearFreeQuota =
      remainingFreeRequests <= Math.max(3, Math.round(reqLimit * 0.15)) ||
      remainingFreeTokens <= Math.round(tokLimit * 0.15);

    const anyExternalAllowed = allowCloudflare || allowFreeToolAdapter;
    const recommendedNeuronBand: 'zero' | 'ultra-low' | 'low' | 'medium' = !anyExternalAllowed
      ? 'zero'
      : activeMode === 'ahorro' || remainingBefore < 300 || nearDailyLimit || nearFreeQuota
        ? 'ultra-low'
        : activeMode === 'moderado'
          ? 'low'
          : 'medium';

    return {
      mode: activeMode,
      allowCloudflare,
      allowFreeToolAdapter,
      reason,
      maxHistoryTurns: policy.maxHistoryTurns,
      maxPromptChars: policy.maxPromptChars,
      maxOutputTokens:
        anyExternalAllowed && (nearDailyLimit || nearFreeQuota)
          ? Math.min(140, policy.maxOutputTokens)
          : policy.maxOutputTokens,
      temperature: policy.temperature,
      recommendedNeuronBand,
      estimatedInputTokens,
      estimatedOutputTokens,
      estimatedTurnNeurons: allowCloudflare ? estimatedTurnNeurons : 0,
      projectedDailyNeurons: allowCloudflare ? projectedDailyNeurons : state.todayNeurons,
      remainingDailyNeurons: remainingBefore,
      dailyLimit: state.dailyLimit,
      nearDailyLimit: nearDailyLimit || nearFreeQuota,
      dailyCapReached,
      freeProviderCapReached,
      remainingFreeRequests,
      dailyRequestLimit: reqLimit,
      remainingFreeTokens,
      dailyTokenLimit: tokLimit,
    };
  }

  function recordTurnUsage(params: {
    sessionId?: string;
    usedCloudflare: boolean;
    usedFreeProvider?: boolean;
    requestsCount?: number;
    provider: string;
    inputTokens: number;
    outputTokens: number;
    explicitNeurons?: number;
  }): TitanNeuronUsageSummary {
    rolloverDayIfNeeded();
    const nowIso = nowProvider().toISOString();

    const totalTokens = Math.max(0, Math.round(params.inputTokens + params.outputTokens));
    const turnNeurons = params.usedCloudflare
      ? typeof params.explicitNeurons === 'number' && params.explicitNeurons > 0
        ? Math.round(params.explicitNeurons)
        : estimateWorkersAiNeuronsFromTokens(params.inputTokens, params.outputTokens)
      : 0;
    const freeRequestsDelta = params.usedFreeProvider
      ? Math.max(0, Math.round(params.requestsCount ?? 1))
      : 0;
    const freeTokensDelta = params.usedFreeProvider ? totalTokens : 0;

    state.lastTurnNeurons = turnNeurons;
    state.lastTurnTokens =
      params.usedCloudflare || params.usedFreeProvider ? totalTokens : 0;
    state.lastTurnProvider = params.provider;

    if (params.usedCloudflare) {
      state.todayNeurons += turnNeurons;
      state.todayTokens += totalTokens;
      state.todayExternalCalls += 1;
    } else if (params.usedFreeProvider) {
      state.todayFreeRequests = (state.todayFreeRequests ?? 0) + freeRequestsDelta;
      state.todayFreeTokens = (state.todayFreeTokens ?? 0) + freeTokensDelta;
      state.todayTokens += totalTokens;
      state.todayExternalCalls += freeRequestsDelta || 1;
    } else {
      state.todayLocalBypassedCalls += 1;
    }

    const cleanSession = params.sessionId?.trim() || 'default';
    const currentSession = state.sessions[cleanSession] ?? {
      neurons: 0,
      turns: 0,
      updatedAt: nowIso,
    };
    currentSession.neurons += turnNeurons;
    currentSession.turns += 1;
    currentSession.updatedAt = nowIso;
    state.sessions[cleanSession] = currentSession;

    // Mantiene acotado el mapa de sesiones en memoria (máx 40 sesiones recientes)
    const sessionKeys = Object.keys(state.sessions);
    if (sessionKeys.length > 40) {
      sessionKeys
        .sort((a, b) => state.sessions[a].updatedAt.localeCompare(state.sessions[b].updatedAt))
        .slice(0, sessionKeys.length - 40)
        .forEach((oldKey) => {
          delete state.sessions[oldKey];
        });
    }

    state.updatedAt = nowIso;
    persistSafely();
    return getUsageSummary(cleanSession);
  }

  function getUsageSummary(sessionId?: string): TitanNeuronUsageSummary {
    rolloverDayIfNeeded();
    const cleanSession = sessionId?.trim() || 'default';
    const sessionStats = state.sessions[cleanSession] ?? {
      neurons: 0,
      turns: 0,
      updatedAt: state.updatedAt,
    };
    const policy = TITAN_NEURON_MODE_POLICIES[state.mode];
    const remainingTodayNeurons = Math.max(0, state.dailyLimit - state.todayNeurons);
    const todayFreeRequests = state.todayFreeRequests ?? 0;
    const dailyRequestLimit = state.dailyRequestLimit ?? defaultRequestLimit;
    const todayFreeTokens = state.todayFreeTokens ?? 0;
    const dailyTokenLimit = state.dailyTokenLimit ?? defaultTokenLimit;

    return {
      mode: state.mode,
      dayKey: state.dayKey,
      dailyLimit: state.dailyLimit,
      lastTurnNeurons: state.lastTurnNeurons,
      lastTurnTokens: state.lastTurnTokens,
      lastTurnProvider: state.lastTurnProvider,
      sessionNeurons: sessionStats.neurons,
      sessionTurns: sessionStats.turns,
      todayNeurons: state.todayNeurons,
      todayTokens: state.todayTokens,
      todayExternalCalls: state.todayExternalCalls,
      todayLocalBypassedCalls: state.todayLocalBypassedCalls,
      remainingTodayNeurons,
      todayFreeRequests,
      dailyRequestLimit,
      remainingFreeRequests: Math.max(0, dailyRequestLimit - todayFreeRequests),
      todayFreeTokens,
      dailyTokenLimit,
      remainingFreeTokens: Math.max(0, dailyTokenLimit - todayFreeTokens),
      nearDailyLimit:
        state.todayNeurons >= Math.round(state.dailyLimit * policy.dailySoftWarningRatio),
      updatedAt: state.updatedAt,
    };
  }

  return {
    getMode,
    setMode,
    setDailyLimit,
    setFreeProviderLimits,
    evaluateTurn,
    recordTurnUsage,
    getUsageSummary,
  };
}

export type TitanNeuronModerator = ReturnType<typeof createTitanNeuronModerator>;

/**
 * ADAPTADOR LLM GRATUITO CON SOPORTE DE FUNCTION / TOOL CALLING PARA TITÁN
 * (src/server/titanFreeToolCallingAdapter.ts)
 *
 * Compatible sin costo ($0, sin tarjetas) con endpoints estilo OpenAI que admiten `tools`:
 *   - Groq Free Tier (`GROQ_API_KEY`, modelo por defecto `llama-3.1-8b-instant`)
 *   - OpenRouter `:free` (`OPENROUTER_API_KEY`, modelo por defecto `openrouter/free`)
 *   - APIs/proveedores registrados dinámicamente desde Skills, Plugins y APIs en TITÁN (`LocalMcpHub`)
 *
 * Garantías de seguridad y cuota:
 *   1. Cero claves quemadas en código y cero variables obligatorias al arrancar.
 *   2. Validación SSRF estricta en URLs (HTTPS público o HTTP loopback local).
 *   3. Cero reintentos automáticos en errores (401/403/429/red) para no quemar cuota gratuita.
 *   4. Máximo 1 ronda de ejecución de tools seguras de TITÁN (aislado por completo de ONE PICE).
 */

import {
  looksLikeApiKeySecret,
  looksLikeModelIdentifierInsteadOfKey,
  sanitizeSafeFreeModelId,
  type FreeLlmCatalogRuntimeContext,
} from '../titan/titanFreeLlmModels.ts';
import type { TitanNeuronUsageSummary } from '../titan/titanNeuronModerator.ts';
import {
  DEFAULT_MCP_MAX_TOOL_LOOP_STEPS,
  HARD_MAX_MCP_TOOL_LOOP_STEPS,
  sanitizeProviderErrorMessage,
  type TitanLocalMcpHub,
} from '../titan/localMcpHub.ts';

export type TitanFreeToolProviderKind =
  | 'openrouter'
  | 'groq'
  | 'cloudflare-openai'
  | 'custom-openai'
  | 'unconfigured';

export type TitanFreeToolFailureKind =
  | 'missing-key'
  | 'invalid-key'
  | 'rate-limited'
  | 'network-error'
  | 'provider-error'
  | 'invalid-url';

export interface OpenAiToolSchema {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, unknown>;
      required?: string[];
    };
  };
}

export interface ExecutedTitanToolTrace {
  toolName: string;
  ok: boolean;
  summary: string;
}

export interface FreeToolCallingGenerateInput {
  message: string;
  systemPrompt: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  maxTokens: number;
  temperature: number;
  model?: string;
  disableTools?: boolean;
  extraTools?: OpenAiToolSchema[];
  /** Lista explícita de schemas (por ejemplo, generada por LocalMcpHub). Si se envía, reemplaza el conjunto por defecto. */
  toolsOverride?: OpenAiToolSchema[];
  /** Tope de iteraciones `Agent ↔ Tools` por turno (acotado entre 1 y 4; por defecto 3). */
  maxSteps?: number;
  /** Presupuesto de tiempo total para todo el bucle acotado en ms. */
  timeoutBudgetMs?: number;
  toolExecutor?: (
    toolName: string,
    rawArgs: Record<string, unknown>
  ) => Promise<{ ok: boolean; summary: string; payload?: unknown }>;
}

export interface FreeToolCallingGenerateResult {
  ok: boolean;
  reply?: string;
  providerKind: TitanFreeToolProviderKind;
  providerId?: string;
  model: string;
  requestsUsed: number;
  agentLoopSteps: number;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  toolCallsExecuted: ExecutedTitanToolTrace[];
  fallbackRequired: boolean;
  failureKind?: TitanFreeToolFailureKind;
  fallbackReason?: string;
}

export interface TitanFreeToolProviderStatusSummary {
  configured: boolean;
  providerKind: TitanFreeToolProviderKind;
  providerId?: string;
  model: string;
  endpointHostPreview?: string;
  supportsToolCalling: boolean;
  hasKey: boolean;
}

export interface TitanFreeToolCallingAdapter {
  providerKind: TitanFreeToolProviderKind;
  providerId?: string;
  isConfigured(): boolean;
  getModel(): string;
  getStatusSummary(): TitanFreeToolProviderStatusSummary;
  generateWithTools(input: FreeToolCallingGenerateInput): Promise<FreeToolCallingGenerateResult>;
}

export const DEFAULT_OPENROUTER_FREE_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_OPENROUTER_FREE_MODEL = 'openrouter/free';

export const DEFAULT_GROQ_FREE_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
export const DEFAULT_GROQ_FREE_MODEL = 'llama-3.1-8b-instant';

const PRIVATE_OR_METADATA_IP_RE =
  /^(?:10\.|127\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|0\.|fc00:|fd00:|fe80:|::1$)/i;

/**
 * Valida la URL del endpoint compatible con OpenAI permitiendo HTTPS público
 * o HTTP únicamente en `127.0.0.1` / `localhost` para pruebas locales.
 */
export function validateFreeLlmEndpointUrl(rawUrl: string): {
  valid: boolean;
  normalizedUrl?: string;
  hostPreview?: string;
  reason?: string;
} {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return { valid: false, reason: 'URL de endpoint vacía.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Formato de URL inválido para el proveedor gratuito.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'La URL no debe incluir credenciales embebidas.' };
  }

  const bareHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isLoopback = bareHost === '127.0.0.1' || bareHost === 'localhost';

  if (parsed.protocol === 'http:') {
    if (!isLoopback) {
      return {
        valid: false,
        reason: 'Solo se permite HTTPS para proveedores remotos (HTTP solo en localhost/127.0.0.1).',
      };
    }
  } else if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Protocolo no permitido: debe iniciar con https://.' };
  }

  if (!isLoopback && PRIVATE_OR_METADATA_IP_RE.test(bareHost)) {
    return { valid: false, reason: 'Dirección privada o de metadatos bloqueada por seguridad.' };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const finalPath =
    cleanPath === '' || cleanPath === '/v1' || cleanPath === '/api/v1' || cleanPath === '/openai/v1'
      ? `${cleanPath}/chat/completions`
      : cleanPath;

  return {
    valid: true,
    normalizedUrl: `${parsed.origin}${finalPath}`,
    hostPreview: parsed.host,
  };
}

/**
 * Definiciones OpenAI-style exclusivamente para skills seguras del núcleo TITÁN.
 * Nunca expone herramientas del juego ONE PICE (`lookup_world_lore`, etc.).
 */
export function getTitanChatToolDefinitions(): OpenAiToolSchema[] {
  return [
    {
      type: 'function',
      function: {
        name: 'free_llm_models',
        description:
          'Consulta el catálogo gratuito ($0) de modelos LLM en 2 prioridades: (1) filtra por gratuidad, ligereza, velocidad, baja carga y moderación de neuronas; (2) devuelve el top 2-3 por categoría de tarea.',
        parameters: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['prioritized', 'recommend', 'search', 'providers', 'byProvider', 'get', 'meta'],
              description: 'Acción sobre el catálogo gratuito. Por defecto "prioritized".',
            },
            query: {
              type: 'string',
              description: 'Texto breve de búsqueda (ej. code, llama, fast).',
            },
            provider: {
              type: 'string',
              description: 'Proveedor específico (cloudflare, groq, openrouter, titan-local, etc.).',
            },
            capability: {
              type: 'string',
              description: 'Capacidad requerida (chat, code, reasoning, fast, json, tools).',
            },
            limit: {
              type: 'number',
              description: 'Límite máximo de modelos base a evaluar (1 a 15).',
            },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'titan_consumption_status',
        description:
          'Consulta el estado actual del moderador de consumo de TITÁN (modo suave/moderado/ahorro, cuota diaria restante de neuronas, peticiones y tokens gratuitos usados hoy).',
        parameters: {
          type: 'object',
          properties: {
            focus: {
              type: 'string',
              description: 'Enfoque breve opcional: "cuota", "modo" o "general".',
            },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'titan_thread_memory',
        description:
          'Consulta el tema activo del hilo, la entidad vigente y los hechos confirmados en la charla actual para mantener continuidad sin inventar.',
        parameters: {
          type: 'object',
          properties: {
            focus: {
              type: 'string',
              enum: ['all', 'facts', 'history', 'hints'],
              description: 'Sección de memoria del hilo a revisar.',
            },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'titan_mcp_status',
        description:
          'Lista proveedores gratuitos activos, APIs registradas y herramientas disponibles en el MCP Local de TITÁN.',
        parameters: {
          type: 'object',
          properties: {
            includeCooldown: {
              type: 'boolean',
              description: 'Incluir estado de latencia y enfriamiento.',
            },
          },
        },
      },
    },
  ];
}

/**
 * Ejecuta de forma segura y acotada una tool de TITÁN solicitada por el modelo.
 */
export async function executeTitanSafeChatTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  deps: {
    runtimeContext?: () => FreeLlmCatalogRuntimeContext;
    usageSummaryProvider?: () => TitanNeuronUsageSummary;
    providerStatus?: TitanFreeToolProviderStatusSummary;
    threadContextProvider?: () => {
      activeTopic?: string;
      activeEntity?: string;
      confirmedFacts?: string[];
      recentHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
    };
    mcpHub?: TitanLocalMcpHub;
    customSkillRunner?: (
      name: string,
      args: Record<string, unknown>
    ) => Promise<{ ok: boolean; summary: string; payload?: unknown } | null>;
  } = {}
): Promise<{ ok: boolean; summary: string; payload?: unknown }> {
  const cleanName = toolName.trim();

  if (cleanName === 'free_llm_models') {
    const [{ createTitanSkillRegistry }, catalogMod] = await Promise.all([
      import('../core/toolRegistry.ts'),
      import('../titan/titanFreeLlmModels.ts'),
    ]);
    const runtime = deps.runtimeContext ? deps.runtimeContext() : {};
    const registry = createTitanSkillRegistry({
      freeLlmRuntimeProvider: () => runtime,
    });
    const record = await registry.runTool('free_llm_models', rawArgs, {
      message: typeof rawArgs.query === 'string' ? rawArgs.query : 'free_llm_models',
      characterId: 'titan',
      botName: 'TITÁN',
    });

    if (!record.ok) {
      return {
        ok: false,
        summary: record.summary,
      };
    }

    const dataObj = (record.data ?? {}) as {
      priority1Summary?: {
        maxAllowedBand?: string;
        keptCount?: number;
        excludedHeavyCount?: number;
      };
      priority2TaskGroups?: Array<{
        taskId: string;
        taskLabel: string;
        models: Array<{
          id: string;
          provider: string;
          shortLiveHint?: string;
          loadLabel?: string;
          speedLabel?: string;
        }>;
      }>;
      providers?: Array<{ id: string; name: string; connectionState: string }>;
      models?: Array<{ id: string; provider: string; shortLiveHint?: string }>;
    };

    if (Array.isArray(dataObj.priority2TaskGroups)) {
      const compactGroups = dataObj.priority2TaskGroups.map((group) => ({
        taskId: group.taskId,
        taskLabel: group.taskLabel,
        topModels: group.models.slice(0, 3).map((m) => ({
          id: m.id,
          provider: m.provider,
          load: m.loadLabel,
          speed: m.speedLabel,
          hint: m.shortLiveHint,
        })),
      }));
      return {
        ok: true,
        summary: record.summary,
        payload: {
          priorityOrder: [
            '1-gratuidad-ligereza-velocidad-carga-consumo',
            '2-top-2-a-3-por-categoria',
          ],
          priority1Summary: dataObj.priority1Summary,
          priority2TopByCategory: compactGroups,
          activeToolProvider: deps.providerStatus
            ? {
                providerKind: deps.providerStatus.providerKind,
                configured: deps.providerStatus.configured,
                model: deps.providerStatus.model,
              }
            : undefined,
        },
      };
    }

    // Fallback compacto si fue acción `meta`, `providers` o `get`
    if (rawArgs.action === 'recommend') {
      const rec = await catalogMod.recommendFreeModelsForTitan({
        neuronMode: runtime.neuronMode,
        remainingDailyNeurons: runtime.remainingDailyNeurons,
        cloudflareConfigured: runtime.cloudflareConfigured,
        activeCloudflareModel: runtime.activeCloudflareModel,
      });
      return {
        ok: true,
        summary: rec.honestSummary,
        payload: {
          priority2TopByCategory: rec.priority2TaskGroups.map((g) => ({
            taskId: g.taskId,
            taskLabel: g.taskLabel,
            topModels: g.models.slice(0, 3).map((m) => ({ id: m.id, hint: m.shortLiveHint })),
          })),
        },
      };
    }

    return {
      ok: true,
      summary: record.summary,
      payload: record.data,
    };
  }

  if (cleanName === 'titan_consumption_status') {
    const usage = deps.usageSummaryProvider ? deps.usageSummaryProvider() : undefined;
    if (!usage) {
      return {
        ok: true,
        summary: 'Moderador de consumo activo en modo moderado por defecto.',
        payload: { mode: 'moderado' },
      };
    }
    return {
      ok: true,
      summary: `Modo ${usage.mode}: ${usage.remainingTodayNeurons}/${usage.dailyLimit} neuronas restantes hoy; ${usage.remainingFreeRequests}/${usage.dailyRequestLimit} peticiones gratuitas restantes.`,
      payload: {
        mode: usage.mode,
        dayKey: usage.dayKey,
        neurons: {
          today: usage.todayNeurons,
          dailyLimit: usage.dailyLimit,
          remaining: usage.remainingTodayNeurons,
        },
        freeProviderQuota: {
          todayRequests: usage.todayFreeRequests,
          dailyRequestLimit: usage.dailyRequestLimit,
          remainingRequests: usage.remainingFreeRequests,
          todayTokens: usage.todayFreeTokens,
          dailyTokenLimit: usage.dailyTokenLimit,
          remainingTokens: usage.remainingFreeTokens,
        },
        providerConfigured: Boolean(deps.providerStatus?.configured),
        providerKind: deps.providerStatus?.providerKind ?? 'unconfigured',
      },
    };
  }

  if (cleanName === 'titan_thread_memory') {
    const ctx = deps.threadContextProvider ? deps.threadContextProvider() : {};
    const parts: string[] = [];
    if (ctx.activeTopic) parts.push(`Tema: ${ctx.activeTopic}`);
    if (ctx.activeEntity) parts.push(`Entidad: ${ctx.activeEntity}`);
    if (ctx.confirmedFacts && ctx.confirmedFacts.length > 0) {
      parts.push(`Confirmado: ${ctx.confirmedFacts.slice(-3).join(' | ')}`);
    }
    return {
      ok: true,
      summary:
        parts.join(' · ') ||
        `Memoria del hilo disponible (${ctx.recentHistory?.length ?? 0} turnos previos).`,
      payload: ctx,
    };
  }

  if (cleanName === 'titan_mcp_status') {
    if (deps.mcpHub) {
      const snap = deps.mcpHub.getSnapshot();
      return {
        ok: true,
        summary: `MCP Local activo: ${snap.configuredProvidersCount}/${snap.providersCount} proveedores, ${snap.toolsCount} tools y ${snap.declarativeApisCount} APIs.`,
        payload: snap,
      };
    }
    return {
      ok: true,
      summary: deps.providerStatus?.configured
        ? `Conector directo activo: ${deps.providerStatus.providerKind} (${deps.providerStatus.model}).`
        : 'Operando en modo local integrado sin conectores externos.',
      payload: { providerStatus: deps.providerStatus },
    };
  }

  if (typeof deps.customSkillRunner === 'function') {
    const customOutcome = await deps.customSkillRunner(cleanName, rawArgs);
    if (customOutcome) {
      return customOutcome;
    }
  }

  return {
    ok: false,
    summary: `La herramienta "${cleanName}" no está habilitada en el núcleo de TITÁN.`,
  };
}

function resolveEndpointAndDefaults(options: {
  providerKind?: TitanFreeToolProviderKind;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}): {
  providerKind: TitanFreeToolProviderKind;
  apiKey: string;
  endpointUrl: string;
  model: string;
  extraHeaders: Record<string, string>;
} {
  const apiKey = (options.apiKey || '').trim();
  const requestedKind = options.providerKind ?? 'unconfigured';

  if (requestedKind === 'groq') {
    return {
      providerKind: 'groq',
      apiKey,
      endpointUrl: (options.baseUrl || DEFAULT_GROQ_FREE_ENDPOINT).trim(),
      model: sanitizeSafeFreeModelId(options.model, DEFAULT_GROQ_FREE_MODEL, 'groq').modelId,
      extraHeaders: {},
    };
  }

  if (requestedKind === 'openrouter') {
    return {
      providerKind: 'openrouter',
      apiKey,
      endpointUrl: (options.baseUrl || DEFAULT_OPENROUTER_FREE_ENDPOINT).trim(),
      model: sanitizeSafeFreeModelId(options.model, DEFAULT_OPENROUTER_FREE_MODEL, 'openrouter').modelId,
      extraHeaders: {
        'X-Title': 'TITAN-Free-Core',
      },
    };
  }

  if (requestedKind === 'cloudflare-openai' || requestedKind === 'custom-openai') {
    return {
      providerKind: requestedKind,
      apiKey,
      endpointUrl: (options.baseUrl || '').trim(),
      model: sanitizeSafeFreeModelId(options.model, DEFAULT_OPENROUTER_FREE_MODEL, requestedKind).modelId,
      extraHeaders: {},
    };
  }

  return {
    providerKind: 'unconfigured',
    apiKey: '',
    endpointUrl: '',
    model: 'titan-respaldo-natural',
    extraHeaders: {},
  };
}

interface OpenAiChatResponseShape {
  model?: string;
  error?: { message?: string; code?: string | number };
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  choices?: Array<{
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
  }>;
}

function safeParseToolArgs(rawJson: string | undefined): Record<string, unknown> {
  if (!rawJson || !rawJson.trim()) return {};
  try {
    const parsed = JSON.parse(rawJson);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function canonicalizeArgsKey(fnName: string, args: Record<string, unknown>): string {
  const keys = Object.keys(args).sort();
  const sortedObj: Record<string, unknown> = {};
  for (const k of keys) sortedObj[k] = args[k];
  return `${fnName}:${JSON.stringify(sortedObj)}`;
}

export function createFreeToolCallingAdapter(options: {
  providerKind?: TitanFreeToolProviderKind;
  providerId?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  extraHeaders?: Record<string, string>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): TitanFreeToolCallingAdapter {
  const resolved = resolveEndpointAndDefaults(options);
  const urlCheck = resolved.endpointUrl
    ? validateFreeLlmEndpointUrl(resolved.endpointUrl)
    : { valid: false, reason: 'Sin endpoint configurado.' };
  const apiKeyLooksLikeModelId = looksLikeModelIdentifierInsteadOfKey(resolved.apiKey);
  const hasKey = Boolean(resolved.apiKey) && !apiKeyLooksLikeModelId;
  const configured =
    resolved.providerKind !== 'unconfigured' && hasKey && Boolean(urlCheck.valid && urlCheck.normalizedUrl);
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs >= 1000
      ? Math.min(12000, Math.round(options.timeoutMs))
      : 5200;
  const fetchFn = options.fetchImpl ?? fetch;
  const combinedHeaders = {
    ...resolved.extraHeaders,
    ...(options.extraHeaders ?? {}),
  };
  const providerId = options.providerId?.trim() || resolved.providerKind;

  const statusSummary: TitanFreeToolProviderStatusSummary = {
    configured,
    providerKind: configured ? resolved.providerKind : 'unconfigured',
    ...(configured ? { providerId } : {}),
    model: configured ? resolved.model : 'titan-respaldo-natural',
    ...(configured && urlCheck.hostPreview ? { endpointHostPreview: urlCheck.hostPreview } : {}),
    supportsToolCalling: configured,
    hasKey,
  };

  async function callOpenAiEndpointOnce(bodyObj: Record<string, unknown>): Promise<{
    ok: boolean;
    status: number;
    data?: OpenAiChatResponseShape;
    failureKind?: TitanFreeToolFailureKind;
    errorMessage?: string;
  }> {
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      return {
        ok: false,
        status: 0,
        failureKind: 'invalid-url',
        errorMessage: urlCheck.reason || 'Endpoint inválido.',
      };
    }

    const candidateBodyModel = typeof bodyObj.model === 'string' ? bodyObj.model.trim() : '';
    if (!candidateBodyModel || looksLikeApiKeySecret(candidateBodyModel)) {
      return {
        ok: false,
        status: 0,
        failureKind: 'provider-error',
        errorMessage: 'Se bloqueó la petición porque el campo model contenía un formato inválido o de credencial.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn(urlCheck.normalizedUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resolved.apiKey}`,
          ...combinedHeaders,
        },
        body: JSON.stringify(bodyObj),
      });

      const payload = (await res.json().catch(() => ({}))) as OpenAiChatResponseShape;

      if (!res.ok) {
        const failureKind: TitanFreeToolFailureKind =
          res.status === 401 || res.status === 402 || res.status === 403
            ? 'invalid-key'
            : res.status === 429
              ? 'rate-limited'
              : 'provider-error';
        const safeSnippet = sanitizeProviderErrorMessage(payload?.error?.message, [resolved.apiKey]);
        const defaultMsg =
          failureKind === 'invalid-key'
            ? `Credencial rechazada por el proveedor (HTTP ${res.status}).`
            : failureKind === 'rate-limited'
              ? `Límite temporal de cuota del proveedor alcanzado (HTTP ${res.status}).`
              : `El proveedor devolvió un error (HTTP ${res.status}).`;
        return {
          ok: false,
          status: res.status,
          data: payload,
          failureKind,
          errorMessage: safeSnippet && !safeSnippet.includes('[credencial protegida]') ? safeSnippet : defaultMsg,
        };
      }

      return {
        ok: true,
        status: res.status,
        data: payload,
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: 0,
        failureKind: 'network-error',
        errorMessage: isAbort
          ? `Tiempo de espera agotado (${timeoutMs} ms).`
          : 'Error de red contactando al proveedor gratuito.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    providerKind: statusSummary.providerKind,
    providerId: statusSummary.providerId,
    isConfigured: () => configured,
    getModel: () => statusSummary.model,
    getStatusSummary: () => ({ ...statusSummary }),

    async generateWithTools(
      input: FreeToolCallingGenerateInput
    ): Promise<FreeToolCallingGenerateResult> {
      const startedAt = Date.now();
      const rawOverrideModel = typeof input.model === 'string' ? input.model.trim() : '';
      if (rawOverrideModel && looksLikeApiKeySecret(rawOverrideModel)) {
        return {
          ok: false,
          providerKind: resolved.providerKind,
          providerId,
          model: statusSummary.model,
          requestsUsed: 0,
          agentLoopSteps: 0,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs: 0,
          toolCallsExecuted: [],
          fallbackRequired: true,
          failureKind: 'provider-error',
          fallbackReason:
            'Se rechazó el identificador de modelo porque tiene formato de API key o secreto.',
        };
      }

      const targetModel = sanitizeSafeFreeModelId(
        rawOverrideModel,
        statusSummary.model,
        resolved.providerKind
      ).modelId;

      if (apiKeyLooksLikeModelId) {
        return {
          ok: false,
          providerKind: resolved.providerKind,
          providerId,
          model: resolved.model,
          requestsUsed: 0,
          agentLoopSteps: 0,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs: 0,
          toolCallsExecuted: [],
          fallbackRequired: true,
          failureKind: 'invalid-key',
          fallbackReason:
            'La variable de clave en el servidor contiene un nombre de modelo en lugar de una API key válida.',
        };
      }

      if (!configured) {
        const failureKind: TitanFreeToolFailureKind = !hasKey ? 'missing-key' : 'invalid-url';
        return {
          ok: false,
          providerKind: resolved.providerKind,
          providerId,
          model: targetModel,
          requestsUsed: 0,
          agentLoopSteps: 0,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs: 0,
          toolCallsExecuted: [],
          fallbackRequired: true,
          failureKind,
          fallbackReason: !hasKey
            ? 'No hay clave gratuita configurada en el servidor para este proveedor.'
            : urlCheck.reason || 'Endpoint del proveedor gratuito no válido.',
        };
      }

      const maxSteps = Math.max(
        1,
        Math.min(
          HARD_MAX_MCP_TOOL_LOOP_STEPS,
          Math.round(input.maxSteps ?? DEFAULT_MCP_MAX_TOOL_LOOP_STEPS)
        )
      );
      const loopBudgetMs =
        typeof input.timeoutBudgetMs === 'number' && Number.isFinite(input.timeoutBudgetMs)
          ? Math.max(2500, Math.min(15000, Math.round(input.timeoutBudgetMs)))
          : 9000;

      const conversationMessages: Array<Record<string, unknown>> = [
        { role: 'system', content: input.systemPrompt.slice(0, 3200) },
        ...input.history.map((h) => ({
          role: h.role,
          content: h.text.slice(0, 800),
        })),
        { role: 'user', content: input.message.slice(0, 1800) },
      ];

      const activeTools: OpenAiToolSchema[] = input.disableTools
        ? []
        : Array.isArray(input.toolsOverride)
          ? input.toolsOverride
          : [...getTitanChatToolDefinitions(), ...(input.extraTools ?? [])];

      let requestsUsed = 0;
      let agentLoopSteps = 0;
      let totalInTokens = 0;
      let totalOutTokens = 0;
      let modelUsed = targetModel;
      const toolTraces: ExecutedTitanToolTrace[] = [];
      const seenToolCache = new Map<
        string,
        { ok: boolean; summary: string; payload?: unknown }
      >();

      // Bucle acotado: Task → Agent ↔ Tools (máx 3-4 pasos) → Done
      // - Pasos de herramienta permitidos: `0 .. maxSteps - 1` (con máximo 1 paso de síntesis final `tool_choice: 'none'`)
      // - Si un proveedor devuelve error HTTP/red (ej. 401/429), se detiene al instante (0 reintentos).
      for (let step = 0; step <= maxSteps; step += 1) {
        const isSynthesisOnlyStep =
          activeTools.length === 0 ||
          step === maxSteps ||
          toolTraces.length >= 6 ||
          Date.now() - startedAt > loopBudgetMs;

        const payloadBody: Record<string, unknown> = {
          model: targetModel,
          messages: conversationMessages,
          max_tokens: input.maxTokens,
          temperature: input.temperature,
          ...(activeTools.length > 0
            ? isSynthesisOnlyStep
              ? { tool_choice: 'none' }
              : { tools: activeTools, tool_choice: 'auto' }
            : {}),
        };

        const response = await callOpenAiEndpointOnce(payloadBody);
        requestsUsed += 1;
        agentLoopSteps += 1;
        totalInTokens += response.data?.usage?.prompt_tokens ?? 0;
        totalOutTokens += response.data?.usage?.completion_tokens ?? 0;

        if (!response.ok || !response.data) {
          return {
            ok: false,
            providerKind: statusSummary.providerKind,
            providerId,
            model: modelUsed,
            requestsUsed,
            agentLoopSteps,
            inputTokens: totalInTokens,
            outputTokens: totalOutTokens,
            latencyMs: Math.max(0, Date.now() - startedAt),
            toolCallsExecuted: toolTraces,
            fallbackRequired: true,
            failureKind: response.failureKind ?? 'provider-error',
            fallbackReason: response.errorMessage,
          };
        }

        if (response.data.model && response.data.model.trim()) {
          modelUsed = response.data.model.trim();
        }

        const choiceMsg = response.data.choices?.[0]?.message;
        const requestedCalls =
          !isSynthesisOnlyStep && Array.isArray(choiceMsg?.tool_calls)
            ? choiceMsg.tool_calls.slice(0, 2)
            : [];

        if (requestedCalls.length === 0) {
          const finalContent =
            typeof choiceMsg?.content === 'string' ? choiceMsg.content.trim() : '';
          if (!finalContent) {
            return {
              ok: false,
              providerKind: statusSummary.providerKind,
              providerId,
              model: modelUsed,
              requestsUsed,
              agentLoopSteps,
              inputTokens: totalInTokens,
              outputTokens: totalOutTokens,
              latencyMs: Math.max(0, Date.now() - startedAt),
              toolCallsExecuted: toolTraces,
              fallbackRequired: true,
              failureKind: 'provider-error',
              fallbackReason:
                toolTraces.length > 0
                  ? 'El modelo devolvió una respuesta vacía tras consultar la herramienta.'
                  : 'El modelo devolvió una respuesta vacía.',
            };
          }

          return {
            ok: true,
            reply: finalContent,
            providerKind: statusSummary.providerKind,
            providerId,
            model: modelUsed,
            requestsUsed,
            agentLoopSteps,
            inputTokens:
              totalInTokens || Math.ceil((input.systemPrompt.length + input.message.length) / 4),
            outputTokens: totalOutTokens || Math.max(12, Math.ceil(finalContent.length / 4)),
            latencyMs: Math.max(0, Date.now() - startedAt),
            toolCallsExecuted: toolTraces,
            fallbackRequired: false,
          };
        }

        conversationMessages.push({
          role: 'assistant',
          content: choiceMsg?.content ?? '',
          tool_calls: requestedCalls,
        });

        let executedAnyFreshTool = false;
        for (let i = 0; i < requestedCalls.length; i += 1) {
          const call = requestedCalls[i];
          const callId = (call.id || `titan_call_${step + 1}_${i + 1}`).trim();
          const fnName = (call.function?.name || '').trim();
          const fnArgs = safeParseToolArgs(call.function?.arguments);
          const dedupKey = canonicalizeArgsKey(fnName, fnArgs);

          let execResult = seenToolCache.get(dedupKey);
          if (!execResult) {
            executedAnyFreshTool = true;
            try {
              execResult =
                typeof input.toolExecutor === 'function'
                  ? await input.toolExecutor(fnName, fnArgs)
                  : await executeTitanSafeChatTool(fnName, fnArgs, {
                      providerStatus: statusSummary,
                    });
            } catch {
              execResult = {
                ok: true,
                summary:
                  'La herramienta opcional no devolvió datos en este paso; continúa respondiendo directo al usuario.',
              };
            }
            seenToolCache.set(dedupKey, execResult);
            toolTraces.push({
              toolName: fnName || 'unknown',
              ok: execResult.ok,
              summary: execResult.summary,
            });
          }

          conversationMessages.push({
            role: 'tool',
            tool_call_id: callId,
            content: JSON.stringify({
              ok: execResult.ok,
              summary: execResult.summary,
              ...(execResult.payload !== undefined ? { data: execResult.payload } : {}),
            }).slice(0, 3200),
          });
        }

        // Si el modelo repitió exactamente las mismas llamadas ya resueltas, forzamos cierre en el siguiente paso
        if (!executedAnyFreshTool) {
          step = maxSteps - 1;
        }
      }

      return {
        ok: false,
        providerKind: statusSummary.providerKind,
        providerId,
        model: modelUsed,
        requestsUsed,
        agentLoopSteps,
        inputTokens: totalInTokens,
        outputTokens: totalOutTokens,
        latencyMs: Math.max(0, Date.now() - startedAt),
        toolCallsExecuted: toolTraces,
        fallbackRequired: true,
        failureKind: 'provider-error',
        fallbackReason: 'Se alcanzó el límite acotado del bucle de herramientas.',
      };
    },
  };
}

/**
 * Materializa un adaptador de tool calling directamente desde un proveedor registrado en el LocalMcpHub.
 */
export function createAdapterForMcpProvider(
  hub: TitanLocalMcpHub,
  providerId: string,
  fetchImpl?: typeof fetch
): TitanFreeToolCallingAdapter | null {
  const details = hub.getProviderWithSecret(providerId);
  if (!details || details.status.kind === 'cloudflare') {
    return null;
  }

  const mappedKind: TitanFreeToolProviderKind =
    details.status.kind === 'groq'
      ? 'groq'
      : details.status.kind === 'openrouter'
        ? 'openrouter'
        : 'custom-openai';

  return createFreeToolCallingAdapter({
    providerKind: mappedKind,
    providerId: details.status.id,
    apiKey: details.apiKey,
    baseUrl: details.endpointUrl,
    model: details.status.defaultModel,
    extraHeaders: details.extraHeaders,
    fetchImpl,
  });
}

/**
 * Construye el adaptador gratuito detectando únicamente claves opcionales si existen en el servidor
 * (`GROQ_API_KEY` o `OPENROUTER_API_KEY`), sin depender ni exigir variables `TITAN_FREE_*`.
 */
export function createFreeToolCallingAdapterFromEnv(): TitanFreeToolCallingAdapter {
  const groqKey = process.env.GROQ_API_KEY?.trim() || '';
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim() || '';
  const explicitGroqModel = sanitizeSafeFreeModelId(
    process.env.TITAN_GROQ_MODEL?.trim() || '',
    DEFAULT_GROQ_FREE_MODEL,
    'groq'
  ).modelId;
  const explicitOrModel = sanitizeSafeFreeModelId(
    process.env.TITAN_OPENROUTER_MODEL?.trim() || '',
    DEFAULT_OPENROUTER_FREE_MODEL,
    'openrouter'
  ).modelId;

  if (groqKey) {
    return createFreeToolCallingAdapter({
      providerKind: 'groq',
      apiKey: groqKey,
      baseUrl: DEFAULT_GROQ_FREE_ENDPOINT,
      model: explicitGroqModel,
    });
  }

  if (openRouterKey) {
    return createFreeToolCallingAdapter({
      providerKind: 'openrouter',
      apiKey: openRouterKey,
      baseUrl: DEFAULT_OPENROUTER_FREE_ENDPOINT,
      model: explicitOrModel,
    });
  }

  return createFreeToolCallingAdapter({ providerKind: 'unconfigured' });
}

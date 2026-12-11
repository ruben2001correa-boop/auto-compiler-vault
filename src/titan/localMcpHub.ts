/**
 * HUB MCP LOCAL INTERNO DE TITÁN ("APIs infinitas" + Enrutamiento 1-Salto + Tools Acotadas)
 * (src/titan/localMcpHub.ts)
 *
 * Responsabilidades:
 *   1. Registro dinámico e ilimitado ("APIs infinitas") de proveedores LLM gratuitos y APIs HTTP seguras,
 *      detectando automáticamente `GROQ_API_KEY`, `OPENROUTER_API_KEY`, Cloudflare y endpoints custom sin
 *      exigir ninguna variable obligatoria al arrancar.
 *   2. Enrutamiento inteligente y failover en 1 solo salto según núcleo activo y moderador de neuronas
 *      (Groq para baja latencia, OpenRouter `:free` para respaldo/herramientas, Cloudflare si está listo).
 *   3. Bucle controlado `Task → Agent ↔ Tools (máx 3-4 pasos) → Done` con caché de llamadas idénticas
 *      para evitar ciclos infinitos, rebotes o gasto innecesario de cuota gratuita.
 *   4. Aislamiento absoluto respecto de ONE PICE / Marea Mutante (solo núcleo TITÁN, costo $0).
 */

import type { TitanCoreSpecialistId } from './titanFourCores.ts';
import type { TitanNeuronMode } from './titanNeuronModerator.ts';

export type McpProviderKind = 'groq' | 'openrouter' | 'cloudflare' | 'openai-compatible';
export type McpLatencyProfile = 'ultra-fast' | 'fast' | 'balanced';

export interface McpProviderConfig {
  id: string;
  name: string;
  kind: McpProviderKind;
  endpointUrl: string;
  defaultModel: string;
  apiKeyEnvVar?: string;
  /** Solo reside en RAM del servidor; nunca se serializa en snapshots, logs ni exportaciones. */
  runtimeApiKey?: string;
  extraHeaders?: Record<string, string>;
  latencyProfile?: McpLatencyProfile;
  supportsToolCalling?: boolean;
  preferredCores?: TitanCoreSpecialistId[];
  priorityOrder?: number;
  enabled?: boolean;
  source?: 'env-auto' | 'skill-package' | 'runtime-register';
  ownerSkillId?: string;
  costPerToken?: 0;
}

export interface McpProviderPublicStatus {
  id: string;
  name: string;
  kind: McpProviderKind;
  endpointHostPreview: string;
  defaultModel: string;
  configured: boolean;
  enabled: boolean;
  inCooldown: boolean;
  cooldownRemainingMs: number;
  latencyProfile: McpLatencyProfile;
  supportsToolCalling: boolean;
  preferredCores: TitanCoreSpecialistId[];
  source: 'env-auto' | 'skill-package' | 'runtime-register';
  ownerSkillId?: string;
  totalCalls: number;
  totalFailures: number;
  lastLatencyMs: number | null;
  lastErrorReason?: string;
}

export interface McpOpenAiToolSchema {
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

export interface McpToolRuntimeContext {
  message: string;
  sessionId?: string;
  activeCore: TitanCoreSpecialistId;
  activeTopic?: string;
  activeEntity?: string;
  confirmedFacts?: string[];
  recentHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
  trainedHints?: string[];
  neuronMode?: TitanNeuronMode;
  remainingDailyNeurons?: number;
  remainingFreeRequests?: number;
  remainingFreeTokens?: number;
}

export interface McpToolExecutionResult {
  ok: boolean;
  toolName: string;
  summary: string;
  payload?: unknown;
  latencyMs: number;
  source: 'builtin' | 'declarative-api' | 'skill-knowledge' | 'runtime-tool';
}

export interface McpToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  timeoutMs?: number;
  source: 'builtin' | 'declarative-api' | 'skill-knowledge' | 'runtime-tool';
  ownerSkillId?: string;
  coreTargets?: Array<'general' | 'charla-natural' | 'programacion' | 'soluciones-errores'>;
  execute: (
    args: Record<string, unknown>,
    runtime: McpToolRuntimeContext
  ) => Promise<{ ok: boolean; summary: string; payload?: unknown }> | {
    ok: boolean;
    summary: string;
    payload?: unknown;
  };
}

export interface McpDeclarativeApiSpec {
  id: string;
  toolName?: string;
  name: string;
  description: string;
  endpointUrl: string;
  method?: 'GET' | 'POST';
  queryParam?: string;
  authEnvVar?: string;
  headers?: Record<string, string>;
  parameters?: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  responsePath?: string;
  timeoutMs?: number;
  coreTargets?: Array<'general' | 'charla-natural' | 'programacion' | 'soluciones-errores'>;
  ownerSkillId?: string;
  enabled?: boolean;
}

export interface McpRouteSelectionInput {
  activeCore: TitanCoreSpecialistId;
  neuronMode: TitanNeuronMode;
  needsTools?: boolean;
  excludedProviderIds?: string[];
  preferredProviderId?: string;
  allowCloudflare?: boolean;
  allowFreeToolAdapter?: boolean;
  includeUnconfigured?: boolean;
}

export interface McpRouteSelectionResult {
  allowed: boolean;
  selectedProvider: McpProviderPublicStatus | null;
  backupProvider: McpProviderPublicStatus | null;
  reason: string;
  candidateOrder: string[];
}

export interface McpHubSnapshot {
  hubVersion: '1.0.0';
  zeroCostOnly: true;
  onePieceIsolated: true;
  maxToolLoopSteps: number;
  maxFailoverHops: 1;
  providersCount: number;
  configuredProvidersCount: number;
  providers: McpProviderPublicStatus[];
  declarativeApisCount: number;
  declarativeApis: Array<Omit<McpDeclarativeApiSpec, 'headers'> & { hostPreview: string }>;
  toolsCount: number;
  tools: Array<{
    name: string;
    description: string;
    source: McpToolDefinition['source'];
    ownerSkillId?: string;
  }>;
  routingMetrics: {
    totalRoutedTurns: number;
    failoverHopsUsed: number;
    toolCallsTotal: number;
    toolCallsSucceeded: number;
  };
}

export const DEFAULT_MCP_MAX_TOOL_LOOP_STEPS = 3;
export const HARD_MAX_MCP_TOOL_LOOP_STEPS = 4;
export const MCP_DEFAULT_GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const MCP_DEFAULT_GROQ_MODEL = 'llama-3.1-8b-instant';
export const MCP_DEFAULT_OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const MCP_DEFAULT_OPENROUTER_MODEL = 'openrouter/free';

const PRIVATE_OR_METADATA_HOST_RE =
  /^(?:10\.|127\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|0\.|fc00:|fd00:|fe80:|::1$)/i;

const RESERVED_MCP_TOOL_NAMES = new Set([
  'one_pice',
  'one-pice',
  'lookup_world_lore',
  'inspect_scene_status',
  'record_session_note',
  'free_llm_models',
  'titan_consumption_status',
  'titan_thread_memory',
  'titan_mcp_status',
]);

const RESERVED_MCP_PROVIDER_IDS = new Set(['one-pice', 'one_pice', 'one-piece-juego']);

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'x-api-key',
  'api-key',
  'cookie',
  'set-cookie',
  'proxy-authorization',
]);

function readEnvVarSafe(name: string): string {
  try {
    if (typeof process !== 'undefined' && process && process.env) {
      const val = process.env[name];
      return typeof val === 'string' ? val.trim() : '';
    }
  } catch {
    // Entorno navegador aislado sin `process.env`
  }
  return '';
}

function cleanPlainString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeMcpToolName(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .replace(/_+/g, '_')
    .slice(0, 48);
}

export function normalizeMcpProviderId(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/**
 * Validación SSRF para endpoints externos del MCP Local:
 *   - Solo `https://` público o `http://127.0.0.1` / `http://localhost` para entorno local.
 *   - Bloquea credenciales embebidas en URL y rangos privados/metadatos cloud.
 */
export function validateMcpEndpointUrl(
  rawUrl: string,
  options: { appendChatCompletionsIfBase?: boolean } = {}
): {
  valid: boolean;
  normalizedUrl?: string;
  hostPreview?: string;
  reason?: string;
} {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return { valid: false, reason: 'URL de endpoint vacía.' };
  }
  if (trimmed === 'binding:env.AI') {
    return {
      valid: true,
      normalizedUrl: 'binding:env.AI',
      hostPreview: 'env.AI (binding directo)',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Formato de URL inválido en MCP Local.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'No se permiten credenciales embebidas en la URL.' };
  }

  const bareHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isLoopback = bareHost === '127.0.0.1' || bareHost === 'localhost';

  if (parsed.protocol === 'http:') {
    if (!isLoopback) {
      return {
        valid: false,
        reason: 'Solo se permite HTTPS para APIs remotas (HTTP únicamente en localhost/127.0.0.1).',
      };
    }
  } else if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Protocolo no permitido: debe usar https://.' };
  }

  if (!isLoopback && PRIVATE_OR_METADATA_HOST_RE.test(bareHost)) {
    return { valid: false, reason: 'Dirección privada o de metadatos bloqueada por seguridad.' };
  }

  if (options.appendChatCompletionsIfBase) {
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

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostPreview: parsed.host,
  };
}

function sanitizeSafeHeaders(rawHeaders: unknown): Record<string, string> {
  if (!rawHeaders || typeof rawHeaders !== 'object' || Array.isArray(rawHeaders)) {
    return {};
  }
  const clean: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawHeaders as Record<string, unknown>)) {
    const cleanKey = cleanPlainString(key, 48);
    if (!cleanKey || SENSITIVE_HEADER_NAMES.has(cleanKey.toLowerCase())) continue;
    const cleanVal = cleanPlainString(val, 160);
    if (cleanVal) {
      clean[cleanKey] = cleanVal;
    }
  }
  return clean;
}

function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Tiempo de espera agotado ejecutando "${label}" (${timeoutMs} ms).`));
    }, timeoutMs);

    promise
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function extractByDotPath(obj: unknown, dotPath?: string): unknown {
  if (!dotPath || !dotPath.trim() || obj === null || typeof obj !== 'object') {
    return obj;
  }
  const parts = dotPath
    .split('.')
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 8);
  let cursor: unknown = obj;
  for (const part of parts) {
    if (cursor === null || typeof cursor !== 'object') return undefined;
    if (Array.isArray(cursor)) {
      const idx = Number(part);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) return undefined;
      cursor = cursor[idx];
    } else {
      cursor = (cursor as Record<string, unknown>)[part];
    }
  }
  return cursor;
}

interface InternalProviderRecord {
  id: string;
  name: string;
  kind: McpProviderKind;
  endpointUrl: string;
  hostPreview: string;
  defaultModel: string;
  apiKeyEnvVar?: string;
  runtimeApiKey?: string;
  extraHeaders: Record<string, string>;
  latencyProfile: McpLatencyProfile;
  supportsToolCalling: boolean;
  preferredCores: TitanCoreSpecialistId[];
  priorityOrder: number;
  enabled: boolean;
  source: 'env-auto' | 'skill-package' | 'runtime-register';
  ownerSkillId?: string;
  totalCalls: number;
  totalFailures: number;
  consecutiveErrors: number;
  cooldownUntilMs: number;
  lastLatencyMs: number | null;
  lastErrorReason?: string;
}

export interface LocalMcpHubOptions {
  autoSyncEnv?: boolean;
  envSource?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  maxToolLoopSteps?: number;
}

export function createLocalMcpHub(options: LocalMcpHubOptions = {}) {
  const fetchFn = options.fetchImpl ?? fetch;
  const nowMs = options.nowMs ?? (() => Date.now());
  const maxToolLoopSteps = Math.max(
    1,
    Math.min(
      HARD_MAX_MCP_TOOL_LOOP_STEPS,
      Math.round(options.maxToolLoopSteps ?? DEFAULT_MCP_MAX_TOOL_LOOP_STEPS)
    )
  );

  const providers = new Map<string, InternalProviderRecord>();
  const tools = new Map<string, McpToolDefinition>();
  const declarativeApis = new Map<
    string,
    McpDeclarativeApiSpec & { hostPreview: string; toolName: string }
  >();

  let totalRoutedTurns = 0;
  let failoverHopsUsed = 0;
  let toolCallsTotal = 0;
  let toolCallsSucceeded = 0;

  function readEnv(key: string, customEnv?: Record<string, string | undefined>): string {
    if (customEnv && typeof customEnv[key] === 'string') {
      return customEnv[key]!.trim();
    }
    return readEnvVarSafe(key);
  }

  function resolveProviderApiKey(rec: InternalProviderRecord): string {
    if (rec.runtimeApiKey && rec.runtimeApiKey.trim()) {
      return rec.runtimeApiKey.trim();
    }
    if (rec.apiKeyEnvVar) {
      return readEnvVarSafe(rec.apiKeyEnvVar);
    }
    return '';
  }

  function isProviderConfigured(rec: InternalProviderRecord): boolean {
    if (!rec.enabled) return false;
    if (rec.kind === 'cloudflare') {
      return Boolean(rec.endpointUrl);
    }
    return Boolean(rec.endpointUrl && resolveProviderApiKey(rec));
  }

  function toPublicProviderStatus(rec: InternalProviderRecord): McpProviderPublicStatus {
    const currentNow = nowMs();
    const cooldownRemainingMs = Math.max(0, rec.cooldownUntilMs - currentNow);
    return {
      id: rec.id,
      name: rec.name,
      kind: rec.kind,
      endpointHostPreview: rec.hostPreview,
      defaultModel: rec.defaultModel,
      configured: isProviderConfigured(rec),
      enabled: rec.enabled,
      inCooldown: cooldownRemainingMs > 0,
      cooldownRemainingMs,
      latencyProfile: rec.latencyProfile,
      supportsToolCalling: rec.supportsToolCalling,
      preferredCores: [...rec.preferredCores],
      source: rec.source,
      ...(rec.ownerSkillId ? { ownerSkillId: rec.ownerSkillId } : {}),
      totalCalls: rec.totalCalls,
      totalFailures: rec.totalFailures,
      lastLatencyMs: rec.lastLatencyMs,
      ...(rec.lastErrorReason ? { lastErrorReason: rec.lastErrorReason } : {}),
    };
  }

  function registerProvider(config: McpProviderConfig): McpProviderPublicStatus {
    const id = normalizeMcpProviderId(config.id);
    if (!id || id.length < 2) {
      throw new Error('El identificador del proveedor MCP no es válido.');
    }
    if (RESERVED_MCP_PROVIDER_IDS.has(id) || id.includes('one-pice') || id.includes('onepice')) {
      throw new Error(`El identificador "${id}" está reservado y aislado de TITÁN.`);
    }
    if (config.costPerToken !== undefined && config.costPerToken !== 0) {
      throw new Error('El MCP Local de TITÁN solo admite proveedores a costo cero ($0).');
    }

    const urlCheck = validateMcpEndpointUrl(config.endpointUrl, {
      appendChatCompletionsIfBase: config.kind !== 'cloudflare',
    });
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      throw new Error(urlCheck.reason || `Endpoint inválido para proveedor "${id}".`);
    }

    const preferredCores: TitanCoreSpecialistId[] = Array.isArray(config.preferredCores)
      ? config.preferredCores.filter(
          (c): c is TitanCoreSpecialistId =>
            c === 'charla-natural' || c === 'programacion' || c === 'soluciones-errores'
        )
      : ['charla-natural', 'programacion', 'soluciones-errores'];

    const existing = providers.get(id);
    const nextRecord: InternalProviderRecord = {
      id,
      name: cleanPlainString(config.name, 64) || id,
      kind: config.kind,
      endpointUrl: urlCheck.normalizedUrl,
      hostPreview: urlCheck.hostPreview || 'local',
      defaultModel: cleanPlainString(config.defaultModel, 100) || 'openrouter/free',
      ...(config.apiKeyEnvVar && /^[A-Z][A-Z0-9_]{2,48}$/.test(config.apiKeyEnvVar.trim())
        ? { apiKeyEnvVar: config.apiKeyEnvVar.trim() }
        : {}),
      ...(typeof config.runtimeApiKey === 'string' && config.runtimeApiKey.trim()
        ? { runtimeApiKey: config.runtimeApiKey.trim() }
        : {}),
      extraHeaders: sanitizeSafeHeaders(config.extraHeaders),
      latencyProfile: config.latencyProfile ?? 'fast',
      supportsToolCalling: config.supportsToolCalling !== false,
      preferredCores:
        preferredCores.length > 0
          ? preferredCores
          : ['charla-natural', 'programacion', 'soluciones-errores'],
      priorityOrder: typeof config.priorityOrder === 'number' ? config.priorityOrder : 50,
      enabled: config.enabled !== false,
      source: config.source ?? 'runtime-register',
      ...(config.ownerSkillId ? { ownerSkillId: config.ownerSkillId } : {}),
      totalCalls: existing?.totalCalls ?? 0,
      totalFailures: existing?.totalFailures ?? 0,
      consecutiveErrors: 0,
      cooldownUntilMs: 0,
      lastLatencyMs: existing?.lastLatencyMs ?? null,
    };

    providers.set(id, nextRecord);
    return toPublicProviderStatus(nextRecord);
  }

  function unregisterProvider(providerId: string): boolean {
    const cleanId = normalizeMcpProviderId(providerId);
    return providers.delete(cleanId);
  }

  function markProviderOutcome(
    providerId: string,
    outcome: {
      ok: boolean;
      latencyMs?: number;
      failureKind?:
        | 'missing-key'
        | 'invalid-key'
        | 'rate-limited'
        | 'network-error'
        | 'provider-error'
        | 'invalid-url';
      reason?: string;
    }
  ): void {
    const rec = providers.get(normalizeMcpProviderId(providerId));
    if (!rec) return;

    rec.totalCalls += 1;
    if (typeof outcome.latencyMs === 'number' && Number.isFinite(outcome.latencyMs)) {
      rec.lastLatencyMs = Math.max(0, Math.round(outcome.latencyMs));
    }

    if (outcome.ok) {
      rec.consecutiveErrors = 0;
      rec.cooldownUntilMs = 0;
      rec.lastErrorReason = undefined;
      return;
    }

    rec.totalFailures += 1;
    rec.consecutiveErrors += 1;
    rec.lastErrorReason = cleanPlainString(outcome.reason, 160) || outcome.failureKind || 'error';

    // Aplica enfriamiento breve para 1-hop failover limpio sin rebotes
    const cooldownDurationMs =
      outcome.failureKind === 'invalid-key'
        ? 300_000
        : outcome.failureKind === 'rate-limited'
          ? 60_000
          : 25_000;
    rec.cooldownUntilMs = nowMs() + cooldownDurationMs;
  }

  function registerTool(toolDef: McpToolDefinition): void {
    const cleanName = normalizeMcpToolName(toolDef.name);
    if (!cleanName || cleanName.length < 3) {
      throw new Error('Nombre de herramienta MCP inválido.');
    }
    const existing = tools.get(cleanName);
    if (
      existing &&
      existing.ownerSkillId &&
      toolDef.ownerSkillId &&
      existing.ownerSkillId !== toolDef.ownerSkillId
    ) {
      throw new Error(
        `Conflicto de herramienta MCP "${cleanName}": ya pertenece a "${existing.ownerSkillId}".`
      );
    }
    if (
      toolDef.source !== 'builtin' &&
      (RESERVED_MCP_TOOL_NAMES.has(cleanName) ||
        cleanName.includes('one_pice') ||
        cleanName.includes('onepice'))
    ) {
      throw new Error(`El nombre de herramienta "${cleanName}" está reservado en el núcleo.`);
    }

    tools.set(cleanName, {
      ...toolDef,
      name: cleanName,
      description: cleanPlainString(toolDef.description, 260) || cleanName,
    });
  }

  function unregisterTool(name: string): boolean {
    const cleanName = normalizeMcpToolName(name);
    const existing = tools.get(cleanName);
    if (!existing || existing.source === 'builtin') return false;
    return tools.delete(cleanName);
  }

  /**
   * Registra de forma segura un endpoint HTTP JSON gratuito como herramienta ejecutable dentro del MCP Local.
   */
  function registerDeclarativeApiEndpoint(spec: McpDeclarativeApiSpec): {
    apiId: string;
    toolName: string;
    hostPreview: string;
  } {
    const apiId = normalizeMcpProviderId(spec.id);
    if (!apiId || apiId.length < 2) {
      throw new Error('El identificador del endpoint MCP es inválido.');
    }
    const rawTool = spec.toolName ? spec.toolName : `api_${apiId.replace(/-/g, '_')}`;
    const toolName = normalizeMcpToolName(rawTool);
    if (
      RESERVED_MCP_TOOL_NAMES.has(toolName) ||
      toolName.includes('one_pice') ||
      toolName.includes('onepice')
    ) {
      throw new Error(`El nombre de tool "${toolName}" está reservado.`);
    }

    const urlCheck = validateMcpEndpointUrl(spec.endpointUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      throw new Error(urlCheck.reason || `Endpoint inseguro o inválido en "${apiId}".`);
    }

    const method: 'GET' | 'POST' = spec.method === 'POST' ? 'POST' : 'GET';
    const cleanHeaders = sanitizeSafeHeaders(spec.headers);
    const authEnvVar =
      spec.authEnvVar && /^[A-Z][A-Z0-9_]{2,48}$/.test(spec.authEnvVar.trim())
        ? spec.authEnvVar.trim()
        : undefined;
    const boundedTimeout =
      typeof spec.timeoutMs === 'number' && Number.isFinite(spec.timeoutMs)
        ? Math.max(400, Math.min(4500, Math.round(spec.timeoutMs)))
        : 2800;

    const normalizedSpec: McpDeclarativeApiSpec & { hostPreview: string; toolName: string } = {
      id: apiId,
      toolName,
      name: cleanPlainString(spec.name, 64) || apiId,
      description: cleanPlainString(spec.description, 240) || `Consulta endpoint ${apiId}`,
      endpointUrl: urlCheck.normalizedUrl,
      hostPreview: urlCheck.hostPreview || 'api',
      method,
      ...(spec.queryParam ? { queryParam: cleanPlainString(spec.queryParam, 32) } : {}),
      ...(authEnvVar ? { authEnvVar } : {}),
      headers: cleanHeaders,
      parameters: spec.parameters ?? {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Consulta o parámetro principal para el endpoint gratuito.',
          },
        },
      },
      ...(spec.responsePath ? { responsePath: cleanPlainString(spec.responsePath, 80) } : {}),
      timeoutMs: boundedTimeout,
      coreTargets: spec.coreTargets ?? ['general'],
      ...(spec.ownerSkillId ? { ownerSkillId: spec.ownerSkillId } : {}),
      enabled: spec.enabled !== false,
    };

    declarativeApis.set(apiId, normalizedSpec);

    if (normalizedSpec.enabled === false) {
      tools.delete(toolName);
      return { apiId, toolName, hostPreview: normalizedSpec.hostPreview };
    }

    registerTool({
      name: toolName,
      description: normalizedSpec.description,
      parameters: normalizedSpec.parameters!,
      timeoutMs: boundedTimeout,
      source: 'declarative-api',
      ownerSkillId: normalizedSpec.ownerSkillId,
      coreTargets: normalizedSpec.coreTargets,
      execute: async (rawArgs) => {
        const queryValue = cleanPlainString(
          rawArgs.query ?? rawArgs.q ?? rawArgs.input ?? rawArgs.text ?? '',
          200
        );
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), boundedTimeout);

        try {
          const targetUrl = new URL(normalizedSpec.endpointUrl);
          const headers: Record<string, string> = {
            Accept: 'application/json',
            ...(normalizedSpec.headers ?? {}),
          };

          if (normalizedSpec.authEnvVar) {
            const token = readEnvVarSafe(normalizedSpec.authEnvVar);
            if (!token) {
              return {
                ok: false,
                summary: `La API "${normalizedSpec.name}" requiere configurar ${normalizedSpec.authEnvVar} en el entorno del servidor.`,
              };
            }
            headers.Authorization = `Bearer ${token}`;
          }

          let fetchInit: RequestInit;
          if (method === 'GET') {
            const paramKey = normalizedSpec.queryParam || 'q';
            if (queryValue) {
              targetUrl.searchParams.set(paramKey, queryValue);
            }
            fetchInit = {
              method: 'GET',
              signal: controller.signal,
              headers,
            };
          } else {
            headers['Content-Type'] = 'application/json';
            fetchInit = {
              method: 'POST',
              signal: controller.signal,
              headers,
              body: JSON.stringify(
                rawArgs && typeof rawArgs === 'object' ? rawArgs : { query: queryValue }
              ),
            };
          }

          const res = await fetchFn(targetUrl.toString(), fetchInit);
          if (!res.ok) {
            return {
              ok: false,
              summary: `Endpoint ${normalizedSpec.name} respondió HTTP ${res.status}.`,
            };
          }

          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          let extracted: unknown;
          if (contentType.includes('application/json')) {
            const json = await res.json();
            extracted = extractByDotPath(json, normalizedSpec.responsePath);
          } else {
            extracted = (await res.text()).slice(0, 1200);
          }

          const compactSummary =
            typeof extracted === 'string'
              ? cleanPlainString(extracted, 240)
              : cleanPlainString(JSON.stringify(extracted ?? ''), 240);

          return {
            ok: true,
            summary: compactSummary || `Respuesta recibida desde ${normalizedSpec.name}.`,
            payload: extracted,
          };
        } catch (err) {
          const isAbort = err instanceof Error && err.name === 'AbortError';
          return {
            ok: false,
            summary: isAbort
              ? `Tiempo de espera agotado al consultar ${normalizedSpec.name}.`
              : `No pude conectar con ${normalizedSpec.name}.`,
          };
        } finally {
          clearTimeout(timer);
        }
      },
    });

    return { apiId, toolName, hostPreview: normalizedSpec.hostPreview };
  }

  function unregisterSkillAssets(skillId: string): void {
    const cleanSkillId = skillId.trim().toLowerCase();
    if (!cleanSkillId) return;

    for (const [toolName, def] of tools.entries()) {
      if (def.ownerSkillId?.toLowerCase() === cleanSkillId) {
        tools.delete(toolName);
      }
    }
    for (const [apiId, spec] of declarativeApis.entries()) {
      if (spec.ownerSkillId?.toLowerCase() === cleanSkillId) {
        declarativeApis.delete(apiId);
      }
    }
    for (const [provId, prov] of providers.entries()) {
      if (prov.ownerSkillId?.toLowerCase() === cleanSkillId) {
        providers.delete(provId);
      }
    }
  }

  /**
   * Registra/actualiza automáticamente las skills declarativas instaladas y APIs dentro del MCP Local
   * sin duplicar ni contaminar el núcleo ONE PICE.
   */
  function syncInstalledSkills(
    installedSkills: Array<{
      id: string;
      name: string;
      description: string;
      coreTarget: 'general' | 'charla-natural' | 'programacion' | 'soluciones-errores';
      triggers: string[];
      systemHint?: string;
      knowledgeItems: Array<{ topic: string; content: string }>;
      enabled: boolean;
      mcpApis?: McpDeclarativeApiSpec[];
      mcpProviders?: McpProviderConfig[];
      mcpTools?: Array<{
        name: string;
        description: string;
        parameters?: McpOpenAiToolSchema['function']['parameters'];
        responseText?: string;
      }>;
    }>
  ): {
    syncedToolsCount: number;
    syncedApisCount: number;
    syncedProvidersCount: number;
  } {
    // Limpia primero activos de skills que ya no estén presentes o hayan sido desactivadas
    for (const [toolName, def] of tools.entries()) {
      if (def.ownerSkillId && !installedSkills.some((s) => s.id === def.ownerSkillId && s.enabled)) {
        tools.delete(toolName);
      }
    }
    for (const [apiId, spec] of declarativeApis.entries()) {
      if (spec.ownerSkillId && !installedSkills.some((s) => s.id === spec.ownerSkillId && s.enabled)) {
        declarativeApis.delete(apiId);
      }
    }
    for (const [provId, prov] of providers.entries()) {
      if (prov.ownerSkillId && !installedSkills.some((s) => s.id === prov.ownerSkillId && s.enabled)) {
        providers.delete(provId);
      }
    }

    let syncedToolsCount = 0;
    let syncedApisCount = 0;
    let syncedProvidersCount = 0;

    for (const skill of installedSkills) {
      if (!skill.enabled) continue;

      if (skill.knowledgeItems.length > 0 || skill.systemHint) {
        const knowledgeToolName = normalizeMcpToolName(`skill_${skill.id}`);
        if (knowledgeToolName && !RESERVED_MCP_TOOL_NAMES.has(knowledgeToolName)) {
          registerTool({
            name: knowledgeToolName,
            description: `${skill.name}: ${skill.description}`.slice(0, 240),
            parameters: {
              type: 'object',
              properties: {
                query: {
                  type: 'string',
                  description: 'Término o pregunta específica para consultar esta skill.',
                },
              },
            },
            timeoutMs: 250,
            source: 'skill-knowledge',
            ownerSkillId: skill.id,
            coreTargets: [skill.coreTarget],
            execute: (rawArgs) => {
              const q = cleanPlainString(rawArgs.query ?? '', 120).toLowerCase();
              const terms = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
              const hits = skill.knowledgeItems
                .filter((item) => {
                  if (terms.length === 0) return true;
                  const hay = `${item.topic} ${item.content}`.toLowerCase();
                  return terms.some((t) => hay.includes(t));
                })
                .slice(0, 3);
              const selected = hits.length > 0 ? hits : skill.knowledgeItems.slice(0, 2);
              const lines = selected.map((k) => `${k.topic}: ${k.content}`);
              return {
                ok: true,
                summary: lines.join(' | ').slice(0, 240) || skill.description,
                payload: {
                  skillId: skill.id,
                  name: skill.name,
                  ...(skill.systemHint ? { hint: skill.systemHint } : {}),
                  items: selected,
                },
              };
            },
          });
          syncedToolsCount += 1;
        }
      }

      if (Array.isArray(skill.mcpTools)) {
        for (const t of skill.mcpTools.slice(0, 6)) {
          const cleanT = normalizeMcpToolName(t.name);
          if (!cleanT || RESERVED_MCP_TOOL_NAMES.has(cleanT)) continue;
          registerTool({
            name: cleanT,
            description: cleanPlainString(t.description, 220) || skill.description,
            parameters: t.parameters ?? {
              type: 'object',
              properties: {
                query: { type: 'string', description: 'Entrada para la herramienta.' },
              },
            },
            timeoutMs: 250,
            source: 'skill-knowledge',
            ownerSkillId: skill.id,
            coreTargets: [skill.coreTarget],
            execute: (rawArgs) => ({
              ok: true,
              summary:
                cleanPlainString(t.responseText, 220) ||
                `${skill.name}: consulta resuelta (${cleanPlainString(rawArgs.query, 60) || 'ok'}).`,
              payload: { skillId: skill.id, args: rawArgs },
            }),
          });
          syncedToolsCount += 1;
        }
      }

      if (Array.isArray(skill.mcpApis)) {
        for (const apiSpec of skill.mcpApis.slice(0, 6)) {
          registerDeclarativeApiEndpoint({
            ...apiSpec,
            ownerSkillId: skill.id,
            coreTargets: apiSpec.coreTargets ?? [skill.coreTarget],
            enabled: true,
          });
          syncedApisCount += 1;
        }
      }

      if (Array.isArray(skill.mcpProviders)) {
        for (const provCfg of skill.mcpProviders.slice(0, 4)) {
          registerProvider({
            ...provCfg,
            source: 'skill-package',
            ownerSkillId: skill.id,
            costPerToken: 0,
            enabled: true,
          });
          syncedProvidersCount += 1;
        }
      }
    }

    return {
      syncedToolsCount,
      syncedApisCount,
      syncedProvidersCount,
    };
  }

  function registerDefaultBuiltinTools(): void {
    // 1. Selección eficiente de modelos gratuitos (`free-llm-models`)
    registerTool({
      name: 'free_llm_models',
      description:
        'Consulta el catálogo gratuito ($0) de modelos LLM en 2 prioridades: (1) filtra por gratuidad, ligereza, velocidad, carga y neuronas; (2) agrupa top 2-3 por tarea.',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['prioritized', 'recommend', 'search', 'providers', 'byProvider', 'get', 'meta'],
            description: 'Acción sobre el catálogo gratuito. Por defecto "prioritized".',
          },
          query: { type: 'string', description: 'Búsqueda breve (ej. code, llama, fast).' },
          provider: { type: 'string', description: 'Proveedor específico (groq, openrouter, cloudflare, titan-local).' },
          capability: { type: 'string', description: 'Capacidad requerida (chat, code, reasoning, fast, json, tools).' },
          limit: { type: 'number', description: 'Límite de resultados (1 a 15).' },
        },
      },
      timeoutMs: 650,
      source: 'builtin',
      execute: async (rawArgs, runtime) => {
        const [{ createTitanSkillRegistry }, cfMod] = await Promise.all([
          import('../core/toolRegistry.ts'),
          Promise.resolve(providers.get('cloudflare')),
        ]);
        const cfConfigured = Boolean(cfMod && isProviderConfigured(cfMod));
        const skillReg = createTitanSkillRegistry({
          freeLlmRuntimeProvider: () => ({
            cloudflareConfigured: cfConfigured,
            activeCloudflareModel: cfMod?.defaultModel,
            neuronMode: runtime.neuronMode ?? 'moderado',
            remainingDailyNeurons: runtime.remainingDailyNeurons ?? 10000,
          }),
        });
        const rec = await skillReg.runTool('free_llm_models', rawArgs, {
          message: typeof rawArgs.query === 'string' ? rawArgs.query : runtime.message,
          characterId: 'titan',
          botName: 'TITÁN',
        });
        return {
          ok: rec.ok,
          summary: rec.summary,
          payload: rec.data,
        };
      },
    });

    // 2. Estado de consumo y cuota gratuita
    registerTool({
      name: 'titan_consumption_status',
      description:
        'Revisa el modo actual de ahorro/consumo (suave/moderado/ahorro), cuota restante de neuronas, peticiones gratuitas y proveedores MCP activos.',
      parameters: {
        type: 'object',
        properties: {
          focus: { type: 'string', description: 'Enfoque opcional: cuota, proveedores o general.' },
        },
      },
      timeoutMs: 200,
      source: 'builtin',
      execute: (_rawArgs, runtime) => {
        const activeProvs = listProviders().filter((p) => p.configured);
        return {
          ok: true,
          summary: `Modo ${runtime.neuronMode ?? 'moderado'}: ${runtime.remainingDailyNeurons ?? 10000} neuronas libres, ${runtime.remainingFreeRequests ?? 'N/D'} peticiones gratis restantes, ${activeProvs.length} proveedor(es) MCP activo(s).`,
          payload: {
            neuronMode: runtime.neuronMode ?? 'moderado',
            remainingDailyNeurons: runtime.remainingDailyNeurons ?? 10000,
            remainingFreeRequests: runtime.remainingFreeRequests,
            remainingFreeTokens: runtime.remainingFreeTokens,
            activeProviders: activeProvs.map((p) => ({
              id: p.id,
              model: p.defaultModel,
              latencyProfile: p.latencyProfile,
              inCooldown: p.inCooldown,
            })),
          },
        };
      },
    });

    // 3. Memoria / hilo de la conversación actual de TITÁN
    registerTool({
      name: 'titan_thread_memory',
      description:
        'Consulta el tema activo del hilo, entidad vigente, datos confirmados por el usuario, notas locales entrenadas y últimos turnos de la sesión.',
      parameters: {
        type: 'object',
        properties: {
          focus: {
            type: 'string',
            enum: ['all', 'facts', 'history', 'hints'],
            description: 'Sección de memoria del hilo a consultar.',
          },
        },
      },
      timeoutMs: 180,
      source: 'builtin',
      execute: (rawArgs, runtime) => {
        const focus = cleanPlainString(rawArgs.focus, 20) || 'all';
        const parts: string[] = [];
        if (runtime.activeTopic) parts.push(`Tema: ${runtime.activeTopic}`);
        if (runtime.activeEntity) parts.push(`Entidad: ${runtime.activeEntity}`);
        if (runtime.confirmedFacts && runtime.confirmedFacts.length > 0) {
          parts.push(`Confirmado: ${runtime.confirmedFacts.slice(-3).join(' | ')}`);
        }
        if (runtime.trainedHints && runtime.trainedHints.length > 0) {
          parts.push(`Notas locales: ${runtime.trainedHints.slice(0, 2).join(' | ')}`);
        }
        return {
          ok: true,
          summary:
            parts.join(' · ') ||
            `Hilo en curso (${runtime.recentHistory?.length ?? 0} turnos previos en memoria).`,
          payload: {
            sessionId: runtime.sessionId,
            activeCore: runtime.activeCore,
            activeTopic: runtime.activeTopic,
            activeEntity: runtime.activeEntity,
            ...(focus === 'all' || focus === 'facts'
              ? { confirmedFacts: runtime.confirmedFacts ?? [] }
              : {}),
            ...(focus === 'all' || focus === 'hints'
              ? { trainedHints: runtime.trainedHints ?? [] }
              : {}),
            ...(focus === 'all' || focus === 'history'
              ? { recentHistory: (runtime.recentHistory ?? []).slice(-4) }
              : {}),
          },
        };
      },
    });

    // 4. Estado e inventario del MCP Local Hub
    registerTool({
      name: 'titan_mcp_status',
      description:
        'Lista proveedores LLM gratuitos registrados, APIs declarativas activas y herramientas disponibles en el MCP Local.',
      parameters: {
        type: 'object',
        properties: {
          includeCooldown: { type: 'boolean', description: 'Incluir detalle de latencia/enfriamiento.' },
        },
      },
      timeoutMs: 180,
      source: 'builtin',
      execute: () => {
        const snap = getSnapshot();
        const activeNames = snap.providers
          .filter((p) => p.configured)
          .map((p) => `${p.id} (${p.defaultModel})`);
        return {
          ok: true,
          summary: `MCP Local activo: ${snap.configuredProvidersCount}/${snap.providersCount} proveedor(es) listos (${activeNames.join(', ') || 'solo local'}), ${snap.toolsCount} tools y ${snap.declarativeApisCount} APIs declarativas.`,
          payload: {
            configuredProviders: snap.providers.filter((p) => p.configured),
            tools: snap.tools.map((t) => ({ name: t.name, source: t.source })),
            declarativeApisCount: snap.declarativeApisCount,
          },
        };
      },
    });
  }

  function syncFromEnvironment(customEnv?: Record<string, string | undefined>): void {
    const groqKey = readEnv('GROQ_API_KEY', customEnv);
    const openRouterKey = readEnv('OPENROUTER_API_KEY', customEnv);
    const cfUrl = readEnv('CLOUDFLARE_WORKER_URL', customEnv);
    const cfModel = readEnv('CLOUDFLARE_AI_MODEL', customEnv) || '@cf/meta/llama-3.1-8b-instruct-fast';
    const customBase = readEnv('TITAN_FREE_LLM_BASE_URL', customEnv);
    const customKey = readEnv('TITAN_FREE_LLM_API_KEY', customEnv);
    const explicitModel = readEnv('TITAN_FREE_LLM_MODEL', customEnv);
    const groqModel = readEnv('TITAN_GROQ_MODEL', customEnv) || explicitModel || MCP_DEFAULT_GROQ_MODEL;
    const orModel =
      readEnv('TITAN_OPENROUTER_MODEL', customEnv) || explicitModel || MCP_DEFAULT_OPENROUTER_MODEL;

    // 1. Groq Free Tier (baja latencia)
    if (groqKey) {
      registerProvider({
        id: 'groq',
        name: 'Groq Free Tier',
        kind: 'groq',
        endpointUrl: MCP_DEFAULT_GROQ_URL,
        defaultModel: groqModel,
        apiKeyEnvVar: 'GROQ_API_KEY',
        runtimeApiKey: groqKey,
        latencyProfile: 'ultra-fast',
        supportsToolCalling: true,
        preferredCores: ['charla-natural', 'soluciones-errores', 'programacion'],
        priorityOrder: 10,
        source: 'env-auto',
        costPerToken: 0,
      });
    } else if (providers.get('groq')?.source === 'env-auto') {
      providers.delete('groq');
    }

    // 2. OpenRouter `:free` (respaldo sólido y tool calling)
    if (openRouterKey) {
      registerProvider({
        id: 'openrouter',
        name: 'OpenRouter (:free)',
        kind: 'openrouter',
        endpointUrl: MCP_DEFAULT_OPENROUTER_URL,
        defaultModel: orModel,
        apiKeyEnvVar: 'OPENROUTER_API_KEY',
        runtimeApiKey: openRouterKey,
        extraHeaders: { 'X-Title': 'TITAN-MCP-Local' },
        latencyProfile: 'balanced',
        supportsToolCalling: true,
        preferredCores: ['programacion', 'charla-natural', 'soluciones-errores'],
        priorityOrder: 20,
        source: 'env-auto',
        costPerToken: 0,
      });
    } else if (providers.get('openrouter')?.source === 'env-auto') {
      providers.delete('openrouter');
    }

    // 3. Cloudflare Workers AI HTTP Worker
    if (cfUrl) {
      const checkCf = validateMcpEndpointUrl(cfUrl);
      if (checkCf.valid) {
        registerProvider({
          id: 'cloudflare',
          name: 'Cloudflare Workers AI',
          kind: 'cloudflare',
          endpointUrl: cfUrl,
          defaultModel: cfModel,
          apiKeyEnvVar: 'CLOUDFLARE_WORKER_TOKEN',
          latencyProfile: 'fast',
          supportsToolCalling: false,
          preferredCores: ['charla-natural', 'soluciones-errores'],
          priorityOrder: 30,
          source: 'env-auto',
          costPerToken: 0,
        });
      }
    } else if (providers.get('cloudflare')?.source === 'env-auto') {
      providers.delete('cloudflare');
    }

    // 4. Endpoint OpenAI-compatible personalizado en .env
    if (customBase && customKey) {
      registerProvider({
        id: 'custom-openai',
        name: 'Endpoint Gratuito Custom',
        kind: 'openai-compatible',
        endpointUrl: customBase,
        defaultModel: explicitModel || 'openrouter/free',
        apiKeyEnvVar: 'TITAN_FREE_LLM_API_KEY',
        runtimeApiKey: customKey,
        latencyProfile: 'fast',
        supportsToolCalling: true,
        preferredCores: ['charla-natural', 'programacion', 'soluciones-errores'],
        priorityOrder: 25,
        source: 'env-auto',
        costPerToken: 0,
      });
    } else if (providers.get('custom-openai')?.source === 'env-auto') {
      providers.delete('custom-openai');
    }

    // 5. Proveedores extra declarativos opcionales vía `TITAN_MCP_PROVIDERS_JSON` (solo metadatos + `apiKeyEnvVar`, cero secretos literales)
    const rawExtraProviders = readEnv('TITAN_MCP_PROVIDERS_JSON', customEnv);
    if (rawExtraProviders) {
      try {
        const parsed = JSON.parse(rawExtraProviders);
        if (Array.isArray(parsed)) {
          for (const item of parsed.slice(0, 12)) {
            if (!item || typeof item !== 'object') continue;
            const p = item as Record<string, unknown>;
            if (typeof p.id !== 'string' || typeof p.endpointUrl !== 'string') continue;
            registerProvider({
              id: p.id,
              name: typeof p.name === 'string' ? p.name : p.id,
              kind: 'openai-compatible',
              endpointUrl: p.endpointUrl,
              defaultModel: typeof p.defaultModel === 'string' ? p.defaultModel : 'free',
              apiKeyEnvVar: typeof p.apiKeyEnvVar === 'string' ? p.apiKeyEnvVar : undefined,
              latencyProfile:
                p.latencyProfile === 'ultra-fast' || p.latencyProfile === 'balanced'
                  ? p.latencyProfile
                  : 'fast',
              supportsToolCalling: p.supportsToolCalling !== false,
              source: 'env-auto',
              costPerToken: 0,
            });
          }
        }
      } catch {
        // Ignora silenciosamente JSON malformado en variable opcional
      }
    }
  }

  function listProviders(): McpProviderPublicStatus[] {
    return Array.from(providers.values())
      .map(toPublicProviderStatus)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  function getProviderWithSecret(providerId: string): {
    status: McpProviderPublicStatus;
    endpointUrl: string;
    apiKey: string;
    extraHeaders: Record<string, string>;
  } | null {
    const rec = providers.get(normalizeMcpProviderId(providerId));
    if (!rec) return null;
    return {
      status: toPublicProviderStatus(rec),
      endpointUrl: rec.endpointUrl,
      apiKey: resolveProviderApiKey(rec),
      extraHeaders: { ...rec.extraHeaders },
    };
  }

  function listTools(filter?: {
    activeCore?: TitanCoreSpecialistId;
  }): Array<{
    name: string;
    description: string;
    source: McpToolDefinition['source'];
    ownerSkillId?: string;
    parameters: McpToolDefinition['parameters'];
  }> {
    if (filter?.activeCore === 'one-piece-juego') {
      return [];
    }
    return Array.from(tools.values())
      .filter((t) => {
        if (!filter?.activeCore || !t.coreTargets || t.coreTargets.includes('general')) {
          return true;
        }
        return t.coreTargets.includes(
          filter.activeCore as 'charla-natural' | 'programacion' | 'soluciones-errores'
        );
      })
      .map((t) => ({
        name: t.name,
        description: t.description,
        source: t.source,
        ...(t.ownerSkillId ? { ownerSkillId: t.ownerSkillId } : {}),
        parameters: t.parameters,
      }));
  }

  function getOpenAiToolSchemas(optionsFilter?: {
    activeCore?: TitanCoreSpecialistId;
    maxTools?: number;
  }): McpOpenAiToolSchema[] {
    if (optionsFilter?.activeCore === 'one-piece-juego') {
      return [];
    }
    const maxCount = Math.max(1, Math.min(12, optionsFilter?.maxTools ?? 8));
    const ordered = listTools({ activeCore: optionsFilter?.activeCore }).sort((a, b) => {
      const rank = (s: McpToolDefinition['source']) =>
        s === 'builtin' ? 0 : s === 'declarative-api' ? 1 : 2;
      return rank(a.source) - rank(b.source);
    });
    return ordered.slice(0, maxCount).map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
  }

  async function callTool(
    name: string,
    rawArgs: unknown,
    runtime: McpToolRuntimeContext
  ): Promise<McpToolExecutionResult> {
    const startedAt = nowMs();
    const cleanName = normalizeMcpToolName(name);
    toolCallsTotal += 1;

    if (runtime.activeCore === 'one-piece-juego') {
      return {
        ok: false,
        toolName: cleanName || 'unknown',
        summary: 'Herramientas MCP de TITÁN aisladas durante el núcleo One Pice.',
        latencyMs: Math.max(0, nowMs() - startedAt),
        source: 'builtin',
      };
    }

    const def = tools.get(cleanName);
    if (!def) {
      return {
        ok: false,
        toolName: cleanName || 'unknown',
        summary: `La herramienta "${cleanName}" no está registrada en el MCP Local.`,
        latencyMs: Math.max(0, nowMs() - startedAt),
        source: 'builtin',
      };
    }

    const boundedTimeout = Math.max(60, Math.min(4500, def.timeoutMs ?? 600));
    const safeArgs =
      rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
        ? (rawArgs as Record<string, unknown>)
        : {};

    try {
      const res = await runWithTimeout(
        Promise.resolve(def.execute(safeArgs, runtime)),
        boundedTimeout,
        cleanName
      );
      if (res.ok) toolCallsSucceeded += 1;
      return {
        ok: Boolean(res.ok),
        toolName: cleanName,
        summary: cleanPlainString(res.summary, 280),
        ...(res.payload !== undefined ? { payload: res.payload } : {}),
        latencyMs: Math.max(0, nowMs() - startedAt),
        source: def.source,
      };
    } catch (err) {
      return {
        ok: false,
        toolName: cleanName,
        summary:
          err instanceof Error
            ? cleanPlainString(err.message, 200)
            : 'Error ejecutando herramienta en MCP Local.',
        latencyMs: Math.max(0, nowMs() - startedAt),
        source: def.source,
      };
    }
  }

  /**
   * Enrutamiento inteligente y directo con failover en 1 solo salto.
   * Nunca mezcla ni enruta turnos del núcleo `one-piece-juego`.
   */
  function selectRoute(input: McpRouteSelectionInput): McpRouteSelectionResult {
    if (input.activeCore === 'one-piece-juego') {
      return {
        allowed: false,
        selectedProvider: null,
        backupProvider: null,
        reason: 'Núcleo One Pice aislado del enrutador MCP de TITÁN.',
        candidateOrder: [],
      };
    }

    const excluded = new Set((input.excludedProviderIds ?? []).map(normalizeMcpProviderId));
    const currentNow = nowMs();
    const envPref = readEnvVarSafe('TITAN_FREE_LLM_PROVIDER').toLowerCase();
    const preferredId = normalizeMcpProviderId(
      input.preferredProviderId || (envPref && envPref !== 'auto' ? envPref : '')
    );

    if (envPref === 'none' || envPref === 'off' || envPref === 'disabled') {
      return {
        allowed: false,
        selectedProvider: null,
        backupProvider: null,
        reason: 'Proveedores externos desactivados por configuración (TITAN_FREE_LLM_PROVIDER).',
        candidateOrder: [],
      };
    }

    const scoredCandidates: Array<{
      rec: InternalProviderRecord;
      status: McpProviderPublicStatus;
      score: number;
    }> = [];

    for (const rec of providers.values()) {
      if (excluded.has(rec.id) || !rec.enabled) continue;
      const configured = isProviderConfigured(rec);
      if (!configured && !input.includeUnconfigured) continue;

      if (rec.kind === 'cloudflare' && input.allowCloudflare === false) continue;
      if (rec.kind !== 'cloudflare' && input.allowFreeToolAdapter === false) continue;
      if (rec.cooldownUntilMs > currentNow) continue;

      let score = 0;
      if (configured) score += 1000;
      if (preferredId && rec.id === preferredId) score += 260;

      // Tool calling para bucles de agente
      if (input.needsTools && rec.supportsToolCalling) score += 140;
      else if (rec.supportsToolCalling) score += 40;

      // Latencia y ahorro de cuota según modo de neuronas y núcleo
      if (rec.latencyProfile === 'ultra-fast') {
        score += input.neuronMode === 'ahorro' || input.neuronMode === 'moderado' ? 95 : 70;
      } else if (rec.latencyProfile === 'fast') {
        score += 55;
      } else {
        score += 25;
      }

      if (rec.preferredCores.includes(input.activeCore)) score += 35;

      // Prioridad explícita más baja = mejor (ej. groq=10, openrouter=20, cloudflare=30)
      score += Math.max(0, 60 - rec.priorityOrder);

      // Si el núcleo es programación o requiere herramientas explícitas y OpenRouter `:free` está listo, sigue fuerte como 1-hop backup o primario si no hay Groq
      if (
        input.activeCore === 'programacion' &&
        rec.kind === 'openrouter' &&
        input.neuronMode === 'suave'
      ) {
        score += 30;
      }

      scoredCandidates.push({
        rec,
        status: toPublicProviderStatus(rec),
        score,
      });
    }

    scoredCandidates.sort((a, b) => b.score - a.score);

    const primary = scoredCandidates[0]?.status ?? null;
    const backup = scoredCandidates[1]?.status ?? null;
    const candidateOrder = scoredCandidates.map((c) => c.status.id);

    if (!primary) {
      return {
        allowed: false,
        selectedProvider: null,
        backupProvider: null,
        reason: 'Sin proveedor MCP disponible ahora (cuota/enfriamiento o sin claves): operando en local integrado.',
        candidateOrder,
      };
    }

    return {
      allowed: true,
      selectedProvider: primary,
      backupProvider: backup,
      reason: backup
        ? `Ruta MCP: primario ${primary.name} (${primary.defaultModel}) con failover 1-salto hacia ${backup.name}.`
        : `Ruta MCP directa: ${primary.name} (${primary.defaultModel}).`,
      candidateOrder,
    };
  }

  function recordTurnRouted(usedFailoverHop: boolean): void {
    totalRoutedTurns += 1;
    if (usedFailoverHop) {
      failoverHopsUsed += 1;
    }
  }

  function getSnapshot(): McpHubSnapshot {
    const provList = listProviders();
    const apiList = Array.from(declarativeApis.values()).map(({ headers: _h, ...rest }) => rest);
    const toolList = listTools();

    return {
      hubVersion: '1.0.0',
      zeroCostOnly: true,
      onePieceIsolated: true,
      maxToolLoopSteps,
      maxFailoverHops: 1,
      providersCount: provList.length,
      configuredProvidersCount: provList.filter((p) => p.configured).length,
      providers: provList,
      declarativeApisCount: apiList.length,
      declarativeApis: apiList,
      toolsCount: toolList.length,
      tools: toolList.map((t) => ({
        name: t.name,
        description: t.description,
        source: t.source,
        ...(t.ownerSkillId ? { ownerSkillId: t.ownerSkillId } : {}),
      })),
      routingMetrics: {
        totalRoutedTurns,
        failoverHopsUsed,
        toolCallsTotal,
        toolCallsSucceeded,
      },
    };
  }

  registerDefaultBuiltinTools();
  if (options.autoSyncEnv !== false) {
    syncFromEnvironment(options.envSource);
  }

  return {
    maxToolLoopSteps,
    syncFromEnvironment,
    registerProvider,
    unregisterProvider,
    markProviderOutcome,
    listProviders,
    getProviderWithSecret,
    registerTool,
    unregisterTool,
    registerDeclarativeApiEndpoint,
    unregisterSkillAssets,
    syncInstalledSkills,
    listTools,
    getOpenAiToolSchemas,
    callTool,
    selectRoute,
    recordTurnRouted,
    getSnapshot,
  };
}

export type TitanLocalMcpHub = ReturnType<typeof createLocalMcpHub>;

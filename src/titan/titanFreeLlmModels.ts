/**
 * SKILL / MÓDULO INTERNO: CATÁLOGO Y SELECTOR DE MODELOS GRATUITOS (`free-llm-models`)
 * (src/titan/titanFreeLlmModels.ts)
 *
 * Adapta la lógica central de `free-llm-models` (`lib/index.js` + `data/models.json`)
 * para que TITÁN pueda consultar, filtrar y recomendar modelos 100% gratuitos:
 *   - Carga estrictamente bajo demanda (`import('./data/freeModels.json')`) y cacheado en RAM,
 *     evitando inflar el arranque o el bundle principal con `og-image.jpg` o CLI.
 *   - Integración directa con el Moderador de Neuronas (`suave` | `moderado` | `ahorro`) y los 4 núcleos.
 *   - Transparencia total sobre qué modelos tienen conexión activa aquí vs. cuáles requieren
 *     configuración gratuita de Cloudflare o figuran solo como referencia de catálogo.
 */

import type { TitanCoreSpecialistId } from './titanFourCores.ts';
import type { TitanNeuronMode } from './titanNeuronModerator.ts';

export type FreeModelCapability =
  | 'chat'
  | 'code'
  | 'reasoning'
  | 'fast'
  | 'json'
  | 'tools'
  | 'local'
  | 'lightweight'
  | 'multilingual'
  | 'privacy';

export type FreeModelNeuronBand = 'zero' | 'ultra-low' | 'low' | 'medium' | 'high';
export type FreeModelSpeedTier = 'instant' | 'fast' | 'balanced';
export type FreeModelRuntimeSupport = 'local-built-in' | 'cloudflare-adapter' | 'catalog-external';

export type FreeModelConnectionState =
  | 'active-now'
  | 'requires-free-config'
  | 'catalog-only';

export interface FreeLlmProviderInfo {
  id: string;
  name: string;
  requiresCard: boolean;
  freeTierSummary: string;
  runtimeKind: FreeModelRuntimeSupport;
}

export interface FreeLlmModelEntry {
  id: string;
  name: string;
  provider: string;
  contextWindow: string;
  contextTokens: number;
  capabilities: string[];
  freeTierLimit: string;
  cost: { input: number; output: number };
  requiresCard: boolean;
  neuronCostBand: FreeModelNeuronBand;
  speedTier: FreeModelSpeedTier;
  recommendedCores: TitanCoreSpecialistId[];
  runtimeSupport: FreeModelRuntimeSupport;
  notes?: string;
}

export interface FreeLlmCatalogMeta {
  name: string;
  sourceProject: string;
  version: string;
  updatedAt: string;
  zeroCostOnly: boolean;
  totalModels: number;
  totalProviders: number;
}

export interface FreeLlmCatalogRuntimeContext {
  cloudflareConfigured?: boolean;
  activeCloudflareModel?: string;
  neuronMode?: TitanNeuronMode;
  remainingDailyNeurons?: number;
}

export type FreeModelTaskCategoryId =
  | 'charla-natural'
  | 'programacion'
  | 'soluciones-razonamiento'
  | 'uso-local-privado';

export interface FreeLlmModelWithStatus extends FreeLlmModelEntry {
  providerName: string;
  connectionState: FreeModelConnectionState;
  connectionNote: string;
  setupRequirement: string;
  shortLiveHint: string;
  loadLabel: string;
  speedLabel: string;
  lightweightRank?: number;
  efficiencyScore?: number;
  isDefaultActive: boolean;
}

export interface FreeModelTaskGroup {
  taskId: FreeModelTaskCategoryId;
  taskLabel: string;
  taskDescription: string;
  totalMatchingInTask: number;
  topPick: FreeLlmModelWithStatus | null;
  models: FreeLlmModelWithStatus[];
}

export interface FreeLlmFilterOptions {
  query?: string;
  provider?: string;
  capability?: string;
  maxNeuronBand?: FreeModelNeuronBand;
  minContextTokens?: number;
  coreId?: TitanCoreSpecialistId;
  activeOnly?: boolean;
  limit?: number;
}

export interface FreeLlmPriority1Summary {
  maxAllowedBand: FreeModelNeuronBand;
  totalFreeCandidates: number;
  keptCount: number;
  excludedHeavyCount: number;
  excludedModelIds: string[];
  criteriaOrder: readonly [
    'gratuidad-cero-costo',
    'ligereza-y-menor-carga',
    'velocidad-de-respuesta',
    'consumo-moderado-neuronas'
  ];
}

export interface FreeLlmRecommendationResult {
  priorityOrder: readonly [
    '1-gratuidad-ligereza-velocidad-carga-consumo',
    '2-agrupado-por-tipo-de-tarea'
  ];
  neuronMode: TitanNeuronMode;
  remainingDailyNeurons: number;
  cloudflareConfigured: boolean;
  activeCloudflareModel?: string;
  activeCore: TitanCoreSpecialistId;
  priority1Summary: FreeLlmPriority1Summary;
  priority1FilteredModels: FreeLlmModelWithStatus[];
  priority2TaskGroups: FreeModelTaskGroup[];
  bestActiveModel: FreeLlmModelWithStatus;
  recommendedCloudflareModel: FreeLlmModelWithStatus | null;
  activeNowModels: FreeLlmModelWithStatus[];
  catalogReferenceModels: FreeLlmModelWithStatus[];
  honestSummary: string;
}

interface RawCatalogShape {
  meta?: Partial<FreeLlmCatalogMeta>;
  providers?: Record<
    string,
    Partial<FreeLlmProviderInfo> & {
      models?: Array<Record<string, unknown>>;
    }
  >;
  models?: Array<Record<string, unknown>>;
}

interface ParsedCatalog {
  meta: FreeLlmCatalogMeta;
  providersMap: Map<string, FreeLlmProviderInfo>;
  models: FreeLlmModelEntry[];
}

const NEURON_BAND_RANK: Record<FreeModelNeuronBand, number> = {
  zero: 0,
  'ultra-low': 1,
  low: 2,
  medium: 3,
  high: 4,
};

const SPEED_RANK: Record<FreeModelSpeedTier, number> = {
  instant: 0,
  fast: 1,
  balanced: 2,
};

let cachedDefaultCatalogPromise: Promise<ParsedCatalog> | null = null;
let activeCustomCatalogRaw: unknown | null = null;

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const API_KEY_SECRET_RE =
  /(?:^|[\s"'=:])(?:sk-or-v1-[A-Za-z0-9_-]{6,}|sk-or-[A-Za-z0-9_-]{6,}|sk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{12,}|gsk_[A-Za-z0-9_-]{10,}|nvapi-[A-Za-z0-9_-]{10,}|AIza[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9_-]{10,}|github_pat_[A-Za-z0-9_-]{10,}|hf_[A-Za-z0-9_-]{10,}|csk-[A-Za-z0-9_-]{10,}|xai-[A-Za-z0-9_-]{10,})/i;

/**
 * Detecta si un valor tiene formato de credencial/API key o cabecera Bearer
 * para impedir que termine enviado como `model` o expuesto en respuestas.
 */
export function looksLikeApiKeySecret(rawValue: unknown): boolean {
  if (typeof rawValue !== 'string') return false;
  const trimmed = rawValue.trim();
  if (!trimmed) return false;
  if (/^bearer\s+\S{6,}/i.test(trimmed)) return true;
  if (/^(?:sk-or-|sk-ant-|sk-proj-|gsk_|nvapi-|ghp_|github_pat_|hf_|csk-|AIza)/i.test(trimmed)) {
    return true;
  }
  return API_KEY_SECRET_RE.test(trimmed);
}

/**
 * Detecta si una cadena pegada en un campo de clave parece en realidad un ID de modelo LLM.
 */
export function looksLikeModelIdentifierInsteadOfKey(rawValue: unknown): boolean {
  if (typeof rawValue !== 'string') return false;
  const trimmed = rawValue.trim().toLowerCase();
  if (!trimmed || looksLikeApiKeySecret(trimmed)) return false;
  if (trimmed === 'openrouter/free' || trimmed === 'titan-respaldo-natural') return true;
  if (trimmed.startsWith('@cf/')) return true;
  if (trimmed.endsWith(':free')) return true;
  if (/^(?:meta-llama|qwen|deepseek|google|mistralai|nvidia)\/[a-z0-9._:-]+$/i.test(trimmed)) {
    return true;
  }
  return /^(?:llama-\d|qwen\d|gemma\d|mistral-|deepseek-)/i.test(trimmed);
}

/**
 * Normaliza y valida un identificador de modelo LLM gratuito.
 * Si el valor parece una API key (`sk-or-v1-...`, `gsk_...`, etc.), una URL o contiene espacios,
 * lo rechaza y retorna el modelo gratuito seguro por defecto (`fallbackModel`).
 */
export function sanitizeSafeFreeModelId(
  candidate: unknown,
  fallbackModel: string,
  _providerKind?: string
): { modelId: string; rejectedAsSecret: boolean; rejectedInvalidFormat: boolean } {
  const safeFallback =
    typeof fallbackModel === 'string' && fallbackModel.trim() && !looksLikeApiKeySecret(fallbackModel)
      ? fallbackModel.trim()
      : 'openrouter/free';

  if (typeof candidate !== 'string') {
    return { modelId: safeFallback, rejectedAsSecret: false, rejectedInvalidFormat: false };
  }

  const cleaned = candidate.replace(/[\u0000-\u001f]/g, '').trim();
  if (!cleaned) {
    return { modelId: safeFallback, rejectedAsSecret: false, rejectedInvalidFormat: false };
  }

  if (looksLikeApiKeySecret(cleaned)) {
    return { modelId: safeFallback, rejectedAsSecret: true, rejectedInvalidFormat: true };
  }

  if (
    cleaned.length > 120 ||
    /\s/.test(cleaned) ||
    /^https?:\/\//i.test(cleaned) ||
    !/^[a-zA-Z0-9@_./:-]+$/.test(cleaned)
  ) {
    return { modelId: safeFallback, rejectedAsSecret: false, rejectedInvalidFormat: true };
  }

  return { modelId: cleaned, rejectedAsSecret: false, rejectedInvalidFormat: false };
}

function inferNeuronBand(rawId: string, rawBand: unknown): FreeModelNeuronBand {
  if (
    rawBand === 'zero' ||
    rawBand === 'ultra-low' ||
    rawBand === 'low' ||
    rawBand === 'medium' ||
    rawBand === 'high'
  ) {
    return rawBand;
  }
  const lower = rawId.toLowerCase();
  if (lower.includes('titan-respaldo')) return 'zero';
  if (lower.includes('3b') || lower.includes('1b') || lower.includes('8b-instruct-fast') || lower.includes('8b-instant')) {
    return 'ultra-low';
  }
  if (lower.includes('7b') || lower.includes('8b') || lower.includes('20b') || lower.includes('flash') || lower.includes('mini')) {
    return 'low';
  }
  if (lower.includes('120b') || lower.includes('r1')) return 'high';
  return 'medium';
}

function inferRuntimeSupport(providerId: string, rawSupport: unknown): FreeModelRuntimeSupport {
  if (
    rawSupport === 'local-built-in' ||
    rawSupport === 'cloudflare-adapter' ||
    rawSupport === 'catalog-external'
  ) {
    return rawSupport;
  }
  if (providerId === 'titan-local') return 'local-built-in';
  if (providerId === 'cloudflare') return 'cloudflare-adapter';
  return 'catalog-external';
}

function parseContextTokens(rawTokens: unknown, contextWindow: string): number {
  if (typeof rawTokens === 'number' && Number.isFinite(rawTokens) && rawTokens > 0) {
    return Math.round(rawTokens);
  }
  const mMatch = contextWindow.match(/(\d+(?:\.\d+)?)\s*m\b/i);
  if (mMatch) return Math.round(Number(mMatch[1]) * 1_000_000);
  const kMatch = contextWindow.match(/(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) return Math.round(Number(kMatch[1]) * 1024);
  return 32768;
}

const BUILTIN_SAFE_MINIMAL_CATALOG: RawCatalogShape = {
  meta: {
    name: 'free-llm-models-titan-minimal',
    sourceProject: 'free-llm-models (data/models.json)',
    version: '1.0.0',
    zeroCostOnly: true,
  },
  providers: {
    'titan-local': {
      id: 'titan-local',
      name: 'TITÁN Respaldo Natural Local',
      requiresCard: false,
      freeTierSummary: 'Motor local integrado de TITÁN a costo $0 y sin red.',
      runtimeKind: 'local-built-in',
    },
  },
  models: [
    {
      id: 'titan-respaldo-natural',
      name: 'TITÁN Respaldo Natural (Local)',
      provider: 'titan-local',
      contextWindow: '8K',
      contextTokens: 8192,
      capabilities: ['chat', 'fast', 'local', 'privacy'],
      freeTierLimit: 'Ilimitado en local (0 neuronas remotas)',
      cost: { input: 0, output: 0 },
      requiresCard: false,
      neuronCostBand: 'zero',
      speedTier: 'instant',
      recommendedCores: ['charla-natural', 'soluciones-errores', 'programacion', 'one-piece-juego'],
      runtimeSupport: 'local-built-in',
    },
  ],
};

/**
 * Normaliza tanto nuestro JSON compacto como archivos `data/models.json` externos
 * del proyecto `free-llm-models` (con `models[]` plano, arreglo raíz o agrupado bajo `providers{}`).
 */
export function parseFreeLlmModelsDataset(raw: unknown): ParsedCatalog {
  const obj: RawCatalogShape = Array.isArray(raw)
    ? { models: raw as Array<Record<string, unknown>> }
    : ((raw && typeof raw === 'object' ? raw : {}) as RawCatalogShape);
  const providersMap = new Map<string, FreeLlmProviderInfo>();
  const normalizedModels: FreeLlmModelEntry[] = [];
  const seenIds = new Set<string>();

  const pushRawModel = (item: Record<string, unknown>, fallbackProviderId?: string) => {
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id || looksLikeApiKeySecret(id)) return;
    const provider =
      typeof item.provider === 'string' && item.provider.trim()
        ? item.provider.trim().toLowerCase()
        : (fallbackProviderId || 'unknown').toLowerCase();
    const dedupeKey = `${provider}::${id}`;
    if (seenIds.has(dedupeKey)) return;
    seenIds.add(dedupeKey);

    const rawCtxCandidate =
      item.contextWindow ?? item.context_window ?? item.context ?? item.contextLength ?? item.context_length;
    const contextWindow =
      typeof rawCtxCandidate === 'string' && rawCtxCandidate.trim()
        ? rawCtxCandidate.trim()
        : typeof rawCtxCandidate === 'number' && Number.isFinite(rawCtxCandidate) && rawCtxCandidate > 0
          ? rawCtxCandidate >= 1024
            ? `${Math.round(rawCtxCandidate / 1024)}K`
            : `${Math.round(rawCtxCandidate)}`
          : '32K';

    const rawCaps = Array.isArray(item.capabilities)
      ? item.capabilities
      : Array.isArray(item.tags)
        ? item.tags
        : [];
    const capabilities = rawCaps.filter(
      (c): c is string => typeof c === 'string' && c.trim().length > 0
    );
    if (capabilities.length === 0) {
      capabilities.push('chat');
    }

    const recommendedCores: TitanCoreSpecialistId[] = Array.isArray(item.recommendedCores)
      ? item.recommendedCores.filter(
          (c): c is TitanCoreSpecialistId =>
            c === 'one-piece-juego' ||
            c === 'charla-natural' ||
            c === 'programacion' ||
            c === 'soluciones-errores'
        )
      : ['charla-natural'];

    const rawCostObj =
      item.cost && typeof item.cost === 'object'
        ? (item.cost as { input?: unknown; output?: unknown })
        : item.pricing && typeof item.pricing === 'object'
          ? (item.pricing as { input?: unknown; output?: unknown })
          : undefined;
    const costIn =
      typeof rawCostObj?.input === 'number' && Number.isFinite(rawCostObj.input)
        ? rawCostObj.input
        : 0;
    const costOut =
      typeof rawCostObj?.output === 'number' && Number.isFinite(rawCostObj.output)
        ? rawCostObj.output
        : 0;

    // Aplica filtro estricto de cero costo
    if (costIn > 0 || costOut > 0) return;

    const rawSpeed = item.speedTier ?? item.speed;
    const speedTier: FreeModelSpeedTier =
      rawSpeed === 'instant' || rawSpeed === 'fast' || rawSpeed === 'balanced'
        ? rawSpeed
        : 'fast';

    normalizedModels.push({
      id,
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : id,
      provider,
      contextWindow,
      contextTokens: parseContextTokens(
        item.contextTokens ?? item.context_length ?? item.contextLength ?? rawCtxCandidate,
        contextWindow
      ),
      capabilities,
      freeTierLimit:
        typeof item.freeTierLimit === 'string' && item.freeTierLimit.trim()
          ? item.freeTierLimit.trim()
          : typeof item.freeTier === 'string' && item.freeTier.trim()
            ? item.freeTier.trim()
            : 'Capa gratuita sujeta a cuota del proveedor',
      cost: { input: 0, output: 0 },
      requiresCard: Boolean(item.requiresCard),
      neuronCostBand: inferNeuronBand(id, item.neuronCostBand),
      speedTier,
      recommendedCores: recommendedCores.length > 0 ? recommendedCores : ['charla-natural'],
      runtimeSupport: inferRuntimeSupport(provider, item.runtimeSupport),
      ...(typeof item.notes === 'string' && item.notes.trim() ? { notes: item.notes.trim() } : {}),
    });
  };

  if (obj.providers && typeof obj.providers === 'object') {
    for (const [provKey, provVal] of Object.entries(obj.providers)) {
      if (!provVal || typeof provVal !== 'object') continue;
      const provId = (typeof provVal.id === 'string' ? provVal.id : provKey).trim().toLowerCase();
      providersMap.set(provId, {
        id: provId,
        name:
          typeof provVal.name === 'string' && provVal.name.trim() ? provVal.name.trim() : provId,
        requiresCard: Boolean(provVal.requiresCard),
        freeTierSummary:
          typeof provVal.freeTierSummary === 'string' && provVal.freeTierSummary.trim()
            ? provVal.freeTierSummary.trim()
            : 'Proveedor con capa gratuita sin tarjeta.',
        runtimeKind: inferRuntimeSupport(provId, provVal.runtimeKind),
      });

      if (Array.isArray(provVal.models)) {
        for (const nestedModel of provVal.models) {
          if (nestedModel && typeof nestedModel === 'object') {
            pushRawModel(nestedModel, provId);
          }
        }
      }
    }
  }

  if (Array.isArray(obj.models)) {
    for (const modelItem of obj.models) {
      if (modelItem && typeof modelItem === 'object') {
        pushRawModel(modelItem);
      }
    }
  }

  for (const m of normalizedModels) {
    if (!providersMap.has(m.provider)) {
      providersMap.set(m.provider, {
        id: m.provider,
        name: m.provider,
        requiresCard: m.requiresCard,
        freeTierSummary: m.freeTierLimit,
        runtimeKind: m.runtimeSupport,
      });
    }
  }

  const meta: FreeLlmCatalogMeta = {
    name: obj.meta?.name || 'free-llm-models-titan-subset',
    sourceProject: obj.meta?.sourceProject || 'free-llm-models (data/models.json)',
    version: obj.meta?.version || '1.0.0',
    updatedAt: obj.meta?.updatedAt || '2026-12-10',
    zeroCostOnly: true,
    totalModels: normalizedModels.length,
    totalProviders: providersMap.size,
  };

  return { meta, providersMap, models: normalizedModels };
}

/**
 * Carga bajo demanda (lazy + cacheada) el JSON de `free-llm-models` sin inflar el arranque.
 * Si aún no se ha pegado/importado un catálogo completo o el archivo estuviera vacío, cae limpio al motor local mínimo.
 */
export async function loadFreeModelsCatalogLazy(
  customDataset?: unknown
): Promise<ParsedCatalog> {
  if (customDataset !== undefined) {
    const parsedCustom = parseFreeLlmModelsDataset(customDataset);
    return parsedCustom.models.length > 0
      ? parsedCustom
      : parseFreeLlmModelsDataset(BUILTIN_SAFE_MINIMAL_CATALOG);
  }
  if (activeCustomCatalogRaw !== null) {
    const parsedOverride = parseFreeLlmModelsDataset(activeCustomCatalogRaw);
    if (parsedOverride.models.length > 0) {
      return parsedOverride;
    }
  }
  if (!cachedDefaultCatalogPromise) {
    cachedDefaultCatalogPromise = import('./data/freeModels.json')
      .then((mod) => {
        const parsed = parseFreeLlmModelsDataset((mod as { default?: unknown }).default ?? mod);
        return parsed.models.length > 0
          ? parsed
          : parseFreeLlmModelsDataset(BUILTIN_SAFE_MINIMAL_CATALOG);
      })
      .catch(() => parseFreeLlmModelsDataset(BUILTIN_SAFE_MINIMAL_CATALOG));
  }
  return cachedDefaultCatalogPromise;
}

/**
 * Instala o restablece una actualización en caliente del catálogo `free-llm-models`
 * (por ejemplo tras importar un `.zip` o `.json`), conservando solo modelos a $0.
 */
export async function setActiveFreeModelsCatalogOverride(
  rawDataset: unknown | null
): Promise<{
  applied: boolean;
  isCustomOverride: boolean;
  meta: FreeLlmCatalogMeta;
}> {
  if (rawDataset === null) {
    activeCustomCatalogRaw = null;
    cachedDefaultCatalogPromise = null;
    const defaultCat = await loadFreeModelsCatalogLazy();
    return {
      applied: true,
      isCustomOverride: false,
      meta: defaultCat.meta,
    };
  }

  const parsed = parseFreeLlmModelsDataset(rawDataset);
  if (parsed.models.length === 0) {
    throw new Error(
      'El catálogo proporcionado no contiene modelos válidos a costo cero ($0).'
    );
  }

  // Asegura que siempre exista el motor local de TITÁN como base garantizada
  const hasLocalEngine = parsed.models.some((m) => m.id === 'titan-respaldo-natural');
  if (!hasLocalEngine) {
    const defaultCatalog = await import('./data/freeModels.json')
      .then((mod) => parseFreeLlmModelsDataset((mod as { default?: unknown }).default ?? mod))
      .catch(() => parseFreeLlmModelsDataset(BUILTIN_SAFE_MINIMAL_CATALOG));
    const localBuiltIn =
      defaultCatalog.models.find((m) => m.id === 'titan-respaldo-natural') ??
      parseFreeLlmModelsDataset(BUILTIN_SAFE_MINIMAL_CATALOG).models[0];
    const localProv =
      defaultCatalog.providersMap.get('titan-local') ??
      parseFreeLlmModelsDataset(BUILTIN_SAFE_MINIMAL_CATALOG).providersMap.get('titan-local');

    const baseDatasetObj: Record<string, unknown> = Array.isArray(rawDataset)
      ? { models: rawDataset }
      : typeof rawDataset === 'object' && rawDataset !== null
        ? { ...(rawDataset as Record<string, unknown>) }
        : {};

    const providersObj =
      baseDatasetObj.providers && typeof baseDatasetObj.providers === 'object' && !Array.isArray(baseDatasetObj.providers)
        ? { ...(baseDatasetObj.providers as Record<string, unknown>) }
        : {};
    if (localProv && !providersObj['titan-local']) {
      providersObj['titan-local'] = {
        ...localProv,
        models: localBuiltIn ? [localBuiltIn as unknown as Record<string, unknown>] : [],
      };
    }
    const enrichedDataset = {
      ...baseDatasetObj,
      providers: providersObj,
    };
    activeCustomCatalogRaw = enrichedDataset;
    const mergedParsed = parseFreeLlmModelsDataset(enrichedDataset);
    return {
      applied: true,
      isCustomOverride: true,
      meta: mergedParsed.meta,
    };
  }

  activeCustomCatalogRaw = rawDataset;
  return {
    applied: true,
    isCustomOverride: true,
    meta: parsed.meta,
  };
}

export async function getRawActiveFreeModelsCatalogDataset(): Promise<{
  isCustomOverride: boolean;
  dataset: unknown;
  meta: FreeLlmCatalogMeta;
}> {
  if (activeCustomCatalogRaw !== null) {
    const parsed = parseFreeLlmModelsDataset(activeCustomCatalogRaw);
    return {
      isCustomOverride: true,
      dataset: activeCustomCatalogRaw,
      meta: parsed.meta,
    };
  }
  const mod = await import('./data/freeModels.json');
  const raw = (mod as { default?: unknown }).default ?? mod;
  const parsed = parseFreeLlmModelsDataset(raw);
  return {
    isCustomOverride: false,
    dataset: raw,
    meta: parsed.meta,
  };
}

function resolveSetupRequirement(
  model: FreeLlmModelEntry,
  cfConfigured: boolean
): string {
  if (model.runtimeSupport === 'local-built-in') {
    return 'Operativo de inmediato sin internet ni claves externas (motor local integrado a costo $0).';
  }
  if (model.runtimeSupport === 'cloudflare-adapter') {
    return cfConfigured
      ? 'Conectado en vivo vía Worker gratuito de Cloudflare Workers AI (CLOUDFLARE_WORKER_URL o binding env.AI).'
      : 'Configuración gratuita requerida: desplegar el Worker (tier gratis de 10,000 neuronas/día) y definir CLOUDFLARE_WORKER_URL.';
  }
  switch (model.provider) {
    case 'groq':
      return 'Solo referencia de catálogo: para usarlo en vivo requiere conector hacia https://api.groq.com/openai/v1/chat/completions con token gratuito de Groq.';
    case 'openrouter':
      return 'Solo referencia de catálogo: requiere conector hacia https://openrouter.ai/api/v1/chat/completions con rutas :free y token gratuito sin saldo.';
    case 'cerebras':
      return 'Solo referencia de catálogo: requiere conector hacia https://api.cerebras.ai/v1/chat/completions con clave gratuita de sandbox.';
    case 'nvidia-nim':
      return 'Solo referencia de catálogo: requiere conector hacia el endpoint compatible OpenAI de NVIDIA NIM con cuenta gratuita de desarrollo.';
    case 'github-models':
      return 'Solo referencia de catálogo: requiere conector hacia https://models.inference.ai.azure.com con token personal gratuito de GitHub.';
    case 'google-ai-studio':
      return 'Solo referencia de catálogo: desactivado por defecto para conservar 0 llamadas externas pagas salvo conector explícito.';
    default:
      return 'Listado en catálogo gratuito de referencia; sin adaptador activo en este servidor.';
  }
}

function formatLoadLabel(band: FreeModelNeuronBand): string {
  switch (band) {
    case 'zero':
      return 'Carga nula (local)';
    case 'ultra-low':
      return 'Carga ultraligera';
    case 'low':
      return 'Carga baja';
    case 'medium':
      return 'Carga media';
    case 'high':
      return 'Carga pesada';
  }
}

function formatSpeedLabel(tier: FreeModelSpeedTier): string {
  switch (tier) {
    case 'instant':
      return 'Instantánea';
    case 'fast':
      return 'Rápida';
    case 'balanced':
      return 'Equilibrada';
  }
}

function resolveShortLiveHint(
  model: FreeLlmModelEntry,
  cfConfigured: boolean
): string {
  if (model.runtimeSupport === 'local-built-in') {
    return 'activo en local (0 neuronas)';
  }
  if (model.runtimeSupport === 'cloudflare-adapter') {
    return cfConfigured
      ? 'activo vía Worker Cloudflare'
      : 'Worker gratis + CLOUDFLARE_WORKER_URL';
  }
  switch (model.provider) {
    case 'groq':
      return 'catálogo Groq (endpoint api.groq.com + clave gratis)';
    case 'openrouter':
      return 'catálogo OpenRouter (openrouter.ai :free + clave gratis)';
    case 'cerebras':
      return 'catálogo Cerebras (api.cerebras.ai + clave gratis)';
    case 'nvidia-nim':
      return 'catálogo NVIDIA NIM (endpoint NIM + cuenta gratis)';
    case 'github-models':
      return 'catálogo GitHub Models (models.inference.ai.azure.com + token gratis)';
    case 'google-ai-studio':
      return 'catálogo Google AI Studio (desactivado por defecto en TITÁN)';
    default:
      return 'solo referencia en catálogo (sin adaptador activo)';
  }
}

function enrichModelWithConnectionStatus(
  model: FreeLlmModelEntry,
  providersMap: Map<string, FreeLlmProviderInfo>,
  runtime: FreeLlmCatalogRuntimeContext
): FreeLlmModelWithStatus {
  const prov = providersMap.get(model.provider);
  const providerName = prov?.name ?? model.provider;
  const cfConfigured = Boolean(runtime.cloudflareConfigured);
  const activeCfModel = runtime.activeCloudflareModel?.trim();
  const setupRequirement = resolveSetupRequirement(model, cfConfigured);
  const shortLiveHint = resolveShortLiveHint(model, cfConfigured);
  const loadLabel = formatLoadLabel(model.neuronCostBand);
  const speedLabel = formatSpeedLabel(model.speedTier);

  if (model.runtimeSupport === 'local-built-in') {
    return {
      ...model,
      providerName,
      connectionState: 'active-now',
      connectionNote: 'Conectado y listo en local (0 neuronas remotas).',
      setupRequirement,
      shortLiveHint,
      loadLabel,
      speedLabel,
      isDefaultActive: !cfConfigured || model.id === 'titan-respaldo-natural',
    };
  }

  if (model.runtimeSupport === 'cloudflare-adapter') {
    if (cfConfigured) {
      const isSelectedDefault = activeCfModel === model.id;
      return {
        ...model,
        providerName,
        connectionState: 'active-now',
        connectionNote: isSelectedDefault
          ? 'Conectado actualmente vía Cloudflare Workers AI.'
          : 'Disponible vía Cloudflare Workers AI (puedes indicarlo por turno o usar el configurado por defecto).',
        setupRequirement,
        shortLiveHint,
        loadLabel,
        speedLabel,
        isDefaultActive: isSelectedDefault,
      };
    }
    return {
      ...model,
      providerName,
      connectionState: 'requires-free-config',
      connectionNote:
        'Compatible con el adaptador gratuito de Cloudflare: requiere Worker gratuito y CLOUDFLARE_WORKER_URL.',
      setupRequirement,
      shortLiveHint,
      loadLabel,
      speedLabel,
      isDefaultActive: false,
    };
  }

  return {
    ...model,
    providerName,
    connectionState: 'catalog-only',
    connectionNote:
      'Listado en free-llm-models como referencia gratuita externa; sin conector directo encendido aquí.',
    setupRequirement,
    shortLiveHint,
    loadLabel,
    speedLabel,
    isDefaultActive: false,
  };
}

/**
 * Equivalente TS ligero a `lib/index.js` -> `providers()` de `free-llm-models`.
 */
export async function listFreeLlmProviders(
  runtime: FreeLlmCatalogRuntimeContext = {},
  customDataset?: unknown
): Promise<
  Array<
    FreeLlmProviderInfo & {
      modelsCount: number;
      connectionState: FreeModelConnectionState;
    }
  >
> {
  const catalog = await loadFreeModelsCatalogLazy(customDataset);
  const counts = new Map<string, number>();
  for (const m of catalog.models) {
    counts.set(m.provider, (counts.get(m.provider) ?? 0) + 1);
  }

  return Array.from(catalog.providersMap.values()).map((p) => {
    const connectionState: FreeModelConnectionState =
      p.runtimeKind === 'local-built-in'
        ? 'active-now'
        : p.runtimeKind === 'cloudflare-adapter'
          ? runtime.cloudflareConfigured
            ? 'active-now'
            : 'requires-free-config'
          : 'catalog-only';
    return {
      ...p,
      modelsCount: counts.get(p.id) ?? 0,
      connectionState,
    };
  });
}

/**
 * Equivalente TS a `meta()` de `free-llm-models`.
 */
export async function getFreeLlmCatalogMeta(
  customDataset?: unknown
): Promise<FreeLlmCatalogMeta> {
  const catalog = await loadFreeModelsCatalogLazy(customDataset);
  return { ...catalog.meta };
}

/**
 * Equivalente TS a `get(id)` de `free-llm-models`.
 */
export async function getFreeLlmModelById(
  modelId: string,
  runtime: FreeLlmCatalogRuntimeContext = {},
  customDataset?: unknown
): Promise<FreeLlmModelWithStatus | null> {
  const cleanId = modelId.trim().toLowerCase();
  if (!cleanId) return null;
  const catalog = await loadFreeModelsCatalogLazy(customDataset);
  const found = catalog.models.find((m) => m.id.toLowerCase() === cleanId);
  if (!found) return null;
  return enrichModelWithConnectionStatus(found, catalog.providersMap, runtime);
}

/**
 * Equivalente TS a `byProvider(providerId)` de `free-llm-models`.
 */
export async function listFreeLlmModelsByProvider(
  providerId: string,
  runtime: FreeLlmCatalogRuntimeContext = {},
  customDataset?: unknown
): Promise<FreeLlmModelWithStatus[]> {
  return filterFreeLlmModels({ provider: providerId }, runtime, customDataset);
}

/**
 * Equivalente TS a `search(query)` + filtros estructurados de `free-llm-models`.
 */
export async function filterFreeLlmModels(
  options: FreeLlmFilterOptions = {},
  runtime: FreeLlmCatalogRuntimeContext = {},
  customDataset?: unknown
): Promise<FreeLlmModelWithStatus[]> {
  const catalog = await loadFreeModelsCatalogLazy(customDataset);
  const normQuery = normalizeText(options.query || '');
  const normProvider = normalizeText(options.provider || '');
  const normCap = normalizeText(options.capability || '');
  const maxBandRank = options.maxNeuronBand ? NEURON_BAND_RANK[options.maxNeuronBand] : 4;
  const minCtx = options.minContextTokens ?? 0;

  const queryTerms = normQuery
    .split(/[^a-z0-9@./-]+/)
    .filter((t) => t.length >= 2);

  let results = catalog.models
    .map((m) => enrichModelWithConnectionStatus(m, catalog.providersMap, runtime))
    .filter((m) => {
      if (normProvider && m.provider !== normProvider && !normalizeText(m.providerName).includes(normProvider)) {
        return false;
      }
      if (normCap && !m.capabilities.some((c) => normalizeText(c).includes(normCap))) {
        return false;
      }
      if (NEURON_BAND_RANK[m.neuronCostBand] > maxBandRank) {
        return false;
      }
      if (m.contextTokens < minCtx) {
        return false;
      }
      if (options.coreId && !m.recommendedCores.includes(options.coreId)) {
        return false;
      }
      if (options.activeOnly && m.connectionState !== 'active-now') {
        return false;
      }
      if (queryTerms.length > 0) {
        const haystack = normalizeText(
          `${m.id} ${m.name} ${m.provider} ${m.providerName} ${m.capabilities.join(' ')} ${m.notes ?? ''}`
        );
        return queryTerms.every((term) => haystack.includes(term));
      }
      return true;
    });

  // Ordena priorizando modelos activos hoy, luego menor gasto de neuronas y mayor velocidad
  results.sort((a, b) => {
    const connScore = (s: FreeModelConnectionState) =>
      s === 'active-now' ? 0 : s === 'requires-free-config' ? 1 : 2;
    const diffConn = connScore(a.connectionState) - connScore(b.connectionState);
    if (diffConn !== 0) return diffConn;
    const diffBand = NEURON_BAND_RANK[a.neuronCostBand] - NEURON_BAND_RANK[b.neuronCostBand];
    if (diffBand !== 0) return diffBand;
    return SPEED_RANK[a.speedTier] - SPEED_RANK[b.speedTier];
  });

  if (typeof options.limit === 'number' && options.limit > 0) {
    results = results.slice(0, Math.round(options.limit));
  }
  return results;
}

export async function searchFreeLlmModels(
  query: string,
  runtime: FreeLlmCatalogRuntimeContext = {},
  limit = 8,
  customDataset?: unknown
): Promise<FreeLlmModelWithStatus[]> {
  return filterFreeLlmModels({ query, limit }, runtime, customDataset);
}

function resolveMaxAllowedNeuronBand(
  neuronMode: TitanNeuronMode,
  remainingDailyNeurons: number
): FreeModelNeuronBand {
  if (remainingDailyNeurons < 300 || neuronMode === 'ahorro') return 'ultra-low';
  if (neuronMode === 'moderado') return 'low';
  return 'medium';
}

function computePriority1EfficiencyScore(
  model: FreeLlmModelWithStatus,
  params: {
    neuronMode: TitanNeuronMode;
    maxAllowedBand: FreeModelNeuronBand;
    activeCore: TitanCoreSpecialistId;
  }
): number {
  let score = 0;
  // 1. Gratuidad garantizada (ya filtrada a $0, sin tarjeta suma prioridad)
  if (!model.requiresCard) score += 20;

  // 2. Ligereza, menor carga y consumo moderado de neuronas
  const bandRank = NEURON_BAND_RANK[model.neuronCostBand];
  const capRank = NEURON_BAND_RANK[params.maxAllowedBand];
  score += Math.max(0, 120 - bandRank * 26);
  if (bandRank <= capRank) {
    score += 35;
  }

  // 3. Velocidad de respuesta
  if (model.speedTier === 'instant') score += 45;
  else if (model.speedTier === 'fast') score += 28;
  else score += 8;

  // 4. Disponibilidad directa vs configuración gratuita vs catálogo externo
  if (model.connectionState === 'active-now') score += 50;
  else if (model.connectionState === 'requires-free-config') score += 25;
  else score += 5;

  if (params.neuronMode === 'ahorro' && model.runtimeSupport === 'local-built-in') {
    score += 24;
  }
  if (model.isDefaultActive) score += 12;
  if (model.recommendedCores.includes(params.activeCore)) score += 8;
  return score;
}

/**
 * PRIORIDAD 1:
 * Filtra por gratuidad ($0), ligereza, velocidad, baja carga y tope del moderador de neuronas.
 */
export function prioritizeEfficientFreeModels(
  enrichedModels: FreeLlmModelWithStatus[],
  params: {
    neuronMode: TitanNeuronMode;
    remainingDailyNeurons: number;
    activeCore: TitanCoreSpecialistId;
    query?: string;
    includeMediumFallback?: boolean;
  }
): {
  maxAllowedBand: FreeModelNeuronBand;
  filteredModels: FreeLlmModelWithStatus[];
  excludedHeavyIds: string[];
} {
  const maxAllowedBand = resolveMaxAllowedNeuronBand(
    params.neuronMode,
    params.remainingDailyNeurons
  );
  const maxCapRank = NEURON_BAND_RANK[maxAllowedBand];

  const normQuery = normalizeText(params.query || '');
  const queryTerms = normQuery
    .split(/[^a-z0-9@./-]+/)
    .filter((t) => t.length >= 2);
  const effectiveCapRank =
    params.includeMediumFallback && params.neuronMode !== 'ahorro'
      ? Math.max(maxCapRank, NEURON_BAND_RANK.low)
      : maxCapRank;

  const kept: FreeLlmModelWithStatus[] = [];
  const excludedHeavyIds: string[] = [];

  for (const m of enrichedModels) {
    if (m.cost.input > 0 || m.cost.output > 0) {
      excludedHeavyIds.push(m.id);
      continue;
    }

    if (queryTerms.length > 0 && params.query && params.query.trim().length >= 3) {
      const haystack = normalizeText(
        `${m.id} ${m.name} ${m.provider} ${m.providerName} ${m.capabilities.join(' ')} ${m.notes ?? ''}`
      );
      // En consultas de recomendación abierta con muchas palabras, solo filtra si la consulta apunta a proveedor/término concreto
      const singleEntityMatch = queryTerms.some((t) =>
        ['groq', 'openrouter', 'cerebras', 'nvidia', 'github', 'cloudflare', 'llama', 'qwen', 'deepseek', 'gemini'].includes(t)
      );
      if (singleEntityMatch && !queryTerms.some((t) => haystack.includes(t))) {
        continue;
      }
    }

    const bandRank = NEURON_BAND_RANK[m.neuronCostBand];
    if (bandRank > effectiveCapRank) {
      excludedHeavyIds.push(m.id);
      continue;
    }
    kept.push(m);
  }

  const scored = kept
    .map((m) => ({
      model: m,
      score: computePriority1EfficiencyScore(m, {
        neuronMode: params.neuronMode,
        maxAllowedBand,
        activeCore: params.activeCore,
      }),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const bandDiff =
        NEURON_BAND_RANK[a.model.neuronCostBand] - NEURON_BAND_RANK[b.model.neuronCostBand];
      if (bandDiff !== 0) return bandDiff;
      return SPEED_RANK[a.model.speedTier] - SPEED_RANK[b.model.speedTier];
    });

  const filteredModels = scored.map((entry, idx) => ({
    ...entry.model,
    lightweightRank: idx + 1,
    efficiencyScore: entry.score,
  }));

  return {
    maxAllowedBand,
    filteredModels,
    excludedHeavyIds,
  };
}

/**
 * PRIORIDAD 2:
 * Toma únicamente los modelos ya filtrados por eficiencia en Prioridad 1,
 * los agrupa por tipo de tarea y devuelve ÚNICAMENTE las 2 o 3 mejores opciones por categoría.
 */
export function groupFilteredModelsByTask(
  priority1Models: FreeLlmModelWithStatus[],
  maxPerCategory = 3
): FreeModelTaskGroup[] {
  const cappedPerCategory = Math.max(2, Math.min(3, Math.round(maxPerCategory)));
  const buckets: Array<{
    taskId: FreeModelTaskCategoryId;
    taskLabel: string;
    taskDescription: string;
    matches: (m: FreeLlmModelWithStatus) => boolean;
  }> = [
    {
      taskId: 'charla-natural',
      taskLabel: 'Charla natural y respuestas rápidas',
      taskDescription: 'Conversación cotidiana, seguimiento de hilo y latencia mínima.',
      matches: (m) =>
        m.capabilities.includes('chat') ||
        m.capabilities.includes('fast') ||
        m.capabilities.includes('lightweight'),
    },
    {
      taskId: 'programacion',
      taskLabel: 'Programación, código y JSON',
      taskDescription: 'Generación/revisión de código y salidas estructuradas con carga moderada.',
      matches: (m) =>
        m.capabilities.includes('code') ||
        m.capabilities.includes('json'),
    },
    {
      taskId: 'soluciones-razonamiento',
      taskLabel: 'Soluciones, diagnóstico y razonamiento',
      taskDescription: 'Análisis de fallos y resolución guiada dentro del límite de neuronas.',
      matches: (m) =>
        m.capabilities.includes('reasoning') ||
        m.recommendedCores.includes('soluciones-errores'),
    },
    {
      taskId: 'uso-local-privado',
      taskLabel: 'Ejecución local y privacidad',
      taskDescription: 'Opciones sin red externa o compatibles con herramientas.',
      matches: (m) =>
        m.capabilities.includes('local') ||
        m.capabilities.includes('privacy') ||
        m.capabilities.includes('tools'),
    },
  ];

  return buckets
    .map((bucket) => {
      const grouped = priority1Models.filter(bucket.matches);
      const topLimited = grouped.slice(0, cappedPerCategory);
      return {
        taskId: bucket.taskId,
        taskLabel: bucket.taskLabel,
        taskDescription: bucket.taskDescription,
        totalMatchingInTask: grouped.length,
        topPick: topLimited[0] ?? null,
        models: topLimited,
      };
    })
    .filter((group) => group.models.length > 0);
}

/**
 * Recomendador conectado al Moderador de Neuronas (`suave` | `moderado` | `ahorro`)
 * siguiendo estrictamente el orden:
 *   Prioridad 1 -> Filtrado por gratuidad, ligereza, velocidad, carga y consumo.
 *   Prioridad 2 -> Agrupación por tipo de tarea sobre los modelos ya filtrados.
 */
export async function recommendFreeModelsForTitan(
  params: {
    neuronMode?: TitanNeuronMode;
    remainingDailyNeurons?: number;
    cloudflareConfigured?: boolean;
    activeCloudflareModel?: string;
    activeCore?: TitanCoreSpecialistId;
    query?: string;
  } = {},
  customDataset?: unknown
): Promise<FreeLlmRecommendationResult> {
  const neuronMode: TitanNeuronMode = params.neuronMode ?? 'moderado';
  const remainingDailyNeurons =
    typeof params.remainingDailyNeurons === 'number' && Number.isFinite(params.remainingDailyNeurons)
      ? Math.max(0, Math.round(params.remainingDailyNeurons))
      : 10000;
  const cloudflareConfigured = Boolean(params.cloudflareConfigured);
  const activeCore: TitanCoreSpecialistId = params.activeCore ?? 'charla-natural';

  const runtimeCtx: FreeLlmCatalogRuntimeContext = {
    cloudflareConfigured,
    activeCloudflareModel: params.activeCloudflareModel,
    neuronMode,
    remainingDailyNeurons,
  };

  const catalog = await loadFreeModelsCatalogLazy(customDataset);
  const allEnriched = catalog.models.map((m) =>
    enrichModelWithConnectionStatus(m, catalog.providersMap, runtimeCtx)
  );

  // PASO 1 (Prioridad 1): filtrar y ordenar por gratuidad, ligereza, velocidad, carga y consumo
  const priority1 = prioritizeEfficientFreeModels(allEnriched, {
    neuronMode,
    remainingDailyNeurons,
    activeCore,
    query: params.query,
  });
  const priority1FilteredModels =
    priority1.filteredModels.length > 0
      ? priority1.filteredModels
      : allEnriched.filter((m) => m.runtimeSupport === 'local-built-in');

  // PASO 2 (Prioridad 2): organizar por tipo de tarea los modelos YA filtrados en Prioridad 1
  const priority2TaskGroups = groupFilteredModelsByTask(priority1FilteredModels);

  const activeNowModels = priority1FilteredModels.filter((m) => m.connectionState === 'active-now');
  const normQuery = normalizeText(params.query || '');
  const wantsCode =
    activeCore === 'programacion' ||
    /\b(codigo|programacion|typescript|javascript|python|sql|refactor|algoritmo)\b/.test(normQuery);
  const wantsReasoning =
    activeCore === 'soluciones-errores' ||
    /\b(razonamiento|analisis|complejo|logica|depurar|diagnostico|error|solucion)\b/.test(normQuery);

  const preferredTaskId: FreeModelTaskCategoryId = wantsCode
    ? 'programacion'
    : wantsReasoning
      ? 'soluciones-razonamiento'
      : 'charla-natural';

  const targetTaskGroup = priority2TaskGroups.find((g) => g.taskId === preferredTaskId);
  const cfInTaskGroup = targetTaskGroup?.models.find((m) => m.provider === 'cloudflare');
  const recommendedCloudflareModel =
    cfInTaskGroup ??
    priority1FilteredModels.find((m) => m.provider === 'cloudflare') ??
    allEnriched.find((m) => m.provider === 'cloudflare') ??
    null;

  const bestActiveModel =
    activeNowModels[0] ??
    priority1FilteredModels.find((m) => m.runtimeSupport === 'local-built-in') ??
    priority1FilteredModels[0];

  const catalogReferenceModels = priority1FilteredModels
    .filter((m) => m.connectionState !== 'active-now')
    .slice(0, 6);

  const cfStateText = cloudflareConfigured
    ? `Conexión activa con Cloudflare Workers AI (${params.activeCloudflareModel || recommendedCloudflareModel?.id || '@cf/meta/llama-3.1-8b-instruct-fast'}) y ${remainingDailyNeurons} neuronas gratuitas restantes hoy.`
    : `Motor local activo (${bestActiveModel.id}, 0 neuronas y sin dependencias). Para usar Cloudflare Workers AI en vivo basta desplegar el Worker gratuito y definir CLOUDFLARE_WORKER_URL.`;

  const taskWinnersSummary = priority2TaskGroups
    .slice(0, 3)
    .map((g) => `${g.taskLabel}: ${g.topPick?.id ?? 'N/A'}`)
    .join(' | ');

  const honestSummary = `Prioridad 1 (eficiencia y consumo ${neuronMode}, tope ${priority1.maxAllowedBand}, ${priority1.excludedHeavyIds.length} modelos pesados descartados): ${priority1FilteredModels.length} opciones ligeras seleccionadas. Prioridad 2 por tarea -> ${taskWinnersSummary}. ${cfStateText} Proveedores externos como Groq, OpenRouter (:free), Cerebras, NVIDIA NIM o GitHub Models figuran solo en catálogo y requieren configurar su conector gratuito correspondiente.`;

  return {
    priorityOrder: [
      '1-gratuidad-ligereza-velocidad-carga-consumo',
      '2-agrupado-por-tipo-de-tarea',
    ],
    neuronMode,
    remainingDailyNeurons,
    cloudflareConfigured,
    activeCloudflareModel: params.activeCloudflareModel,
    activeCore,
    priority1Summary: {
      maxAllowedBand: priority1.maxAllowedBand,
      totalFreeCandidates: allEnriched.length,
      keptCount: priority1FilteredModels.length,
      excludedHeavyCount: priority1.excludedHeavyIds.length,
      excludedModelIds: priority1.excludedHeavyIds,
      criteriaOrder: [
        'gratuidad-cero-costo',
        'ligereza-y-menor-carga',
        'velocidad-de-respuesta',
        'consumo-moderado-neuronas',
      ],
    },
    priority1FilteredModels,
    priority2TaskGroups,
    bestActiveModel,
    recommendedCloudflareModel,
    activeNowModels,
    catalogReferenceModels,
    honestSummary,
  };
}

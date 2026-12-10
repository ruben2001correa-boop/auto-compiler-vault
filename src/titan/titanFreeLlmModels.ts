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

export interface FreeLlmModelWithStatus extends FreeLlmModelEntry {
  providerName: string;
  connectionState: FreeModelConnectionState;
  connectionNote: string;
  isDefaultActive: boolean;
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

export interface FreeLlmRecommendationResult {
  neuronMode: TitanNeuronMode;
  remainingDailyNeurons: number;
  cloudflareConfigured: boolean;
  activeCloudflareModel?: string;
  activeCore: TitanCoreSpecialistId;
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

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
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

/**
 * Normaliza tanto nuestro JSON compacto como archivos `data/models.json` externos
 * del proyecto `free-llm-models` (con `models[]` plano o agrupado bajo `providers{}`).
 */
export function parseFreeLlmModelsDataset(raw: unknown): ParsedCatalog {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as RawCatalogShape;
  const providersMap = new Map<string, FreeLlmProviderInfo>();
  const normalizedModels: FreeLlmModelEntry[] = [];
  const seenIds = new Set<string>();

  const pushRawModel = (item: Record<string, unknown>, fallbackProviderId?: string) => {
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id) return;
    const provider =
      typeof item.provider === 'string' && item.provider.trim()
        ? item.provider.trim().toLowerCase()
        : (fallbackProviderId || 'unknown').toLowerCase();
    const dedupeKey = `${provider}::${id}`;
    if (seenIds.has(dedupeKey)) return;
    seenIds.add(dedupeKey);

    const contextWindow =
      typeof item.contextWindow === 'string' && item.contextWindow.trim()
        ? item.contextWindow.trim()
        : typeof item.context_window === 'string' && item.context_window.trim()
          ? item.context_window.trim()
          : '32K';

    const capabilities = Array.isArray(item.capabilities)
      ? item.capabilities.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
      : ['chat'];

    const recommendedCores: TitanCoreSpecialistId[] = Array.isArray(item.recommendedCores)
      ? item.recommendedCores.filter(
          (c): c is TitanCoreSpecialistId =>
            c === 'one-piece-juego' ||
            c === 'charla-natural' ||
            c === 'programacion' ||
            c === 'soluciones-errores'
        )
      : ['charla-natural'];

    const rawCost =
      item.cost && typeof item.cost === 'object'
        ? (item.cost as { input?: unknown; output?: unknown })
        : undefined;
    const costIn = typeof rawCost?.input === 'number' && Number.isFinite(rawCost.input) ? rawCost.input : 0;
    const costOut =
      typeof rawCost?.output === 'number' && Number.isFinite(rawCost.output) ? rawCost.output : 0;

    // Aplica filtro estricto de cero costo
    if (costIn > 0 || costOut > 0) return;

    const speedTier: FreeModelSpeedTier =
      item.speedTier === 'instant' || item.speedTier === 'fast' || item.speedTier === 'balanced'
        ? item.speedTier
        : 'fast';

    normalizedModels.push({
      id,
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : id,
      provider,
      contextWindow,
      contextTokens: parseContextTokens(item.contextTokens, contextWindow),
      capabilities,
      freeTierLimit:
        typeof item.freeTierLimit === 'string' && item.freeTierLimit.trim()
          ? item.freeTierLimit.trim()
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
 */
export async function loadFreeModelsCatalogLazy(
  customDataset?: unknown
): Promise<ParsedCatalog> {
  if (customDataset !== undefined) {
    return parseFreeLlmModelsDataset(customDataset);
  }
  if (!cachedDefaultCatalogPromise) {
    cachedDefaultCatalogPromise = import('./data/freeModels.json').then((mod) =>
      parseFreeLlmModelsDataset((mod as { default?: unknown }).default ?? mod)
    );
  }
  return cachedDefaultCatalogPromise;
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

  if (model.runtimeSupport === 'local-built-in') {
    return {
      ...model,
      providerName,
      connectionState: 'active-now',
      connectionNote: 'Conectado y listo en local (0 neuronas remotas).',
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
          : 'Disponible vía Cloudflare Workers AI (tu Worker conectado usa otro modelo por defecto, o puedes indicarlo).',
        isDefaultActive: isSelectedDefault,
      };
    }
    return {
      ...model,
      providerName,
      connectionState: 'requires-free-config',
      connectionNote:
        'Compatible con el adaptador gratuito de Cloudflare: requiere desplegar el Worker gratuito y configurar CLOUDFLARE_WORKER_URL.',
      isDefaultActive: false,
    };
  }

  return {
    ...model,
    providerName,
    connectionState: 'catalog-only',
    connectionNote:
      'Listado en el catálogo free-llm-models como referencia gratuita externa; sin conector directo activo en esta instancia.',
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

/**
 * Recomendador inteligente conectado al Moderador de Neuronas (`suave` | `moderado` | `ahorro`)
 * y a los 4 núcleos especializados de TITÁN.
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

  // Política de banda máxima de neuronas según el modo del moderador y cuota restante
  const maxAllowedBand: FreeModelNeuronBand =
    remainingDailyNeurons < 300 || neuronMode === 'ahorro'
      ? 'ultra-low'
      : neuronMode === 'moderado'
        ? 'low'
        : 'medium';

  const normQuery = normalizeText(params.query || '');
  const wantsCode =
    activeCore === 'programacion' ||
    /\b(codigo|programacion|typescript|javascript|python|sql|refactor|algoritmo)\b/.test(normQuery);
  const wantsReasoning =
    /\b(razonamiento|analisis|complejo|logica|depurar|diagnostico)\b/.test(normQuery);

  const scoreModel = (m: FreeLlmModelWithStatus): number => {
    let score = 0;
    if (m.connectionState === 'active-now') score += 100;
    else if (m.connectionState === 'requires-free-config') score += 45;
    else score += 10;

    if (m.isDefaultActive) score += 25;
    if (m.recommendedCores.includes(activeCore)) score += 20;
    if (wantsCode && m.capabilities.includes('code')) score += 22;
    if (wantsReasoning && m.capabilities.includes('reasoning')) score += 18;

    const bandRank = NEURON_BAND_RANK[m.neuronCostBand];
    const capRank = NEURON_BAND_RANK[maxAllowedBand];
    if (bandRank <= capRank) {
      score += 30 - bandRank * 5;
    } else {
      score -= (bandRank - capRank) * 35;
    }

    if (neuronMode === 'ahorro' && m.runtimeSupport === 'local-built-in') {
      score += 18;
    }
    if (m.speedTier === 'instant') score += 8;
    return score;
  };

  const sorted = [...allEnriched].sort((a, b) => scoreModel(b) - scoreModel(a));
  const activeNowModels = sorted.filter((m) => m.connectionState === 'active-now');
  const recommendedCloudflareModel =
    sorted.find((m) => m.provider === 'cloudflare' && NEURON_BAND_RANK[m.neuronCostBand] <= NEURON_BAND_RANK[maxAllowedBand]) ??
    sorted.find((m) => m.provider === 'cloudflare') ??
    null;

  const bestActiveModel =
    activeNowModels[0] ??
    sorted.find((m) => m.runtimeSupport === 'local-built-in') ??
    sorted[0];

  const catalogReferenceModels = sorted
    .filter((m) => m.connectionState !== 'active-now')
    .slice(0, 6);

  const cfStateText = cloudflareConfigured
    ? `Tienes Cloudflare Workers AI conectado (modelo activo: ${params.activeCloudflareModel || recommendedCloudflareModel?.id || '@cf/meta/llama-3.1-8b-instruct-fast'}) y quedan ${remainingDailyNeurons} neuronas gratuitas hoy.`
    : `En este momento el modelo activo en ejecución es el motor local (${bestActiveModel.id}, 0 neuronas). Cloudflare Workers AI figura listo para activar gratis desplegando el Worker y definiendo CLOUDFLARE_WORKER_URL.`;

  const honestSummary = `${cfStateText} En modo ${neuronMode}, conviene priorizar ${recommendedCloudflareModel?.id ?? bestActiveModel.id} para el núcleo activo; proveedores externos como Groq, OpenRouter (:free), Cerebras, NVIDIA NIM o GitHub Models aparecen en el catálogo de referencia free-llm-models, pero no tienen conector directo encendido en esta instancia.`;

  return {
    neuronMode,
    remainingDailyNeurons,
    cloudflareConfigured,
    activeCloudflareModel: params.activeCloudflareModel,
    activeCore,
    bestActiveModel,
    recommendedCloudflareModel,
    activeNowModels,
    catalogReferenceModels,
    honestSummary,
  };
}

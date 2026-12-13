/**
 * GESTOR DE IMPORTAR / EXPORTAR SKILLS, CATÁLOGOS Y PLUGINS EN `.zip` / `.json` PARA TITÁN
 * (src/titan/titanSkillPackageManager.ts)
 *
 * Características:
 *   - Declarativo y 100% seguro: valida manifiestos `skill.json` + datos JSON sin `eval` ni scripts ejecutables.
 *   - Soporta actualización en caliente del catálogo `free-llm-models` desde archivos `.zip` (ej. `free-llm-models-main.zip`)
 *     o `.json`, extrayendo solo `data/models.json` / `models.json` y descartando `og-image.jpg` o CLI `.js`.
 *   - Control estricto de cuota de almacenamiento para APK Android / .exe de escritorio.
 *   - Exportación portable en `.zip` de skills activas, catálogo vigente y preferencias locales (sin claves ni secretos).
 *   - Aislamiento completo respecto de ONE PICE / Marea Mutante.
 */

import type { TitanCoreSpecialistId } from './titanFourCores.ts';
import type { TitanNeuronMode } from './titanNeuronModerator.ts';
import {
  getRawActiveFreeModelsCatalogDataset,
  parseFreeLlmModelsDataset,
  setActiveFreeModelsCatalogOverride,
  type FreeLlmCatalogMeta,
} from './titanFreeLlmModels.ts';
import {
  buildTitanZipArchive,
  parseTitanZipArchive,
  DEFAULT_ZIP_MAX_ARCHIVE_BYTES,
} from './titanZipCodec.ts';

import {
  normalizeMcpProviderId,
  normalizeMcpToolName,
  validateMcpEndpointUrl,
  type McpDeclarativeApiSpec,
  type McpOpenAiToolSchema,
  type McpProviderConfig,
  type TitanLocalMcpHub,
} from './localMcpHub.ts';

export type TitanDeclarativeSkillCoreTarget =
  | 'general'
  | 'charla-natural'
  | 'programacion'
  | 'soluciones-errores';

export interface TitanDeclarativeSkillKnowledgeItem {
  topic: string;
  content: string;
}

export interface TitanDeclarativeSkillMcpTool {
  name: string;
  description: string;
  parameters?: McpOpenAiToolSchema['function']['parameters'];
  responseText?: string;
}

export interface TitanInstalledSkillPackage {
  id: string;
  name: string;
  version: string;
  description: string;
  coreTarget: TitanDeclarativeSkillCoreTarget;
  triggers: string[];
  systemHint?: string;
  knowledgeItems: TitanDeclarativeSkillKnowledgeItem[];
  mcpApis?: McpDeclarativeApiSpec[];
  mcpProviders?: McpProviderConfig[];
  mcpTools?: TitanDeclarativeSkillMcpTool[];
  enabled: boolean;
  sourceKind: 'zip-skill' | 'json-skill';
  installedAt: string;
  sizeBytes: number;
}

export interface TitanPortableSafeSettings {
  runtimeMode?: 'web' | 'apk' | 'exe';
  neuronMode?: TitanNeuronMode;
  trainingQuotaMb?: number;
  dailyNeuronLimit?: number;
  dailyRequestLimit?: number;
  dailyTokenLimit?: number;
}

export interface TitanSkillPackagePersistedState {
  version: 1;
  installedSkills: TitanInstalledSkillPackage[];
  customFreeModelsCatalog?: unknown | null;
  updatedAt: string;
}

export interface TitanSkillImportResult {
  ok: boolean;
  kind: 'catalog-update' | 'declarative-skill' | 'bundle-restore';
  summary: string;
  installedSkill?: TitanInstalledSkillPackage;
  installedSkillsCount: number;
  catalogUpdated: boolean;
  catalogMeta?: FreeLlmCatalogMeta;
  mcpSynced?: {
    toolsCount: number;
    apisCount: number;
    providersCount: number;
  };
  restoredSettings?: TitanPortableSafeSettings;
  skippedAssets: string[];
  usedStorageBytes: number;
  maxStorageBytes: number;
}

export interface TitanSkillManagerSummary {
  maxStorageBytes: number;
  maxSkillsCount: number;
  usedStorageBytes: number;
  builtInSkills: Array<{
    id: string;
    name: string;
    version: string;
    description: string;
    builtIn: true;
  }>;
  installedSkills: TitanInstalledSkillPackage[];
  catalogMeta: FreeLlmCatalogMeta;
  isCustomCatalogActive: boolean;
}

export const DEFAULT_SKILL_STORAGE_CAP_BYTES = 1536 * 1024; // 1.5 MB seguro para APK / .exe
export const DEFAULT_MAX_INSTALLED_SKILLS = 24;

const PROTECTED_CORE_SKILL_IDS = new Set([
  'one_pice',
  'one-pice',
  'one-piece',
  'one-piece-juego',
  'crear_imagenes',
  'crear_musica',
  'canvas',
  'free_llm_models',
  'free-llm-models',
  'titan_consumption_status',
]);

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function cleanPlainString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Quita una carpeta raíz única de empaquetados tipo GitHub (ej: `free-llm-models-main/data/models.json` -> `data/models.json`).
 */
function stripSingleArchiveRootPrefix(paths: string[]): Map<string, string> {
  const map = new Map<string, string>();
  if (paths.length === 0) return map;

  const firstSegments = paths.map((p) => p.split('/')[0]);
  const sharedRoot = firstSegments[0];
  const allShareSingleFolder =
    Boolean(sharedRoot) &&
    paths.every((p) => p.includes('/') && p.startsWith(`${sharedRoot}/`));

  for (const p of paths) {
    map.set(p, allShareSingleFolder ? p.slice(sharedRoot.length + 1) : p);
  }
  return map;
}

function parseJsonStrict(bytes: Uint8Array, label: string): unknown {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`JSON inválido en "${label}". Verifica el formato antes de importar.`);
  }
}

function sanitizeMcpAssetsForSkill(
  rawManifest: Record<string, unknown>,
  extraDataJson: unknown,
  skillId: string,
  coreTarget: TitanDeclarativeSkillCoreTarget
): {
  mcpApis: McpDeclarativeApiSpec[];
  mcpProviders: McpProviderConfig[];
  mcpTools: TitanDeclarativeSkillMcpTool[];
} {
  const ed =
    extraDataJson && typeof extraDataJson === 'object' && !Array.isArray(extraDataJson)
      ? (extraDataJson as Record<string, unknown>)
      : {};

  const SENSITIVE_HEADER_KEYS = new Set([
    'authorization',
    'x-api-key',
    'api-key',
    'cookie',
    'set-cookie',
    'proxy-authorization',
  ]);

  const sanitizeHeadersMap = (raw: unknown): Record<string, string> => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const ck = cleanPlainString(k, 48);
      if (!ck || SENSITIVE_HEADER_KEYS.has(ck.toLowerCase())) continue;
      const cv = cleanPlainString(v, 140);
      if (cv) out[ck] = cv;
    }
    return out;
  };

  // 1. Declarative HTTP APIs (`mcpApis` / `apis` / `endpoints`)
  const rawApis: unknown[] = [];
  for (const candidate of [
    rawManifest.mcpApis,
    rawManifest.apis,
    rawManifest.endpoints,
    ed.mcpApis,
    ed.apis,
    ed.endpoints,
  ]) {
    if (Array.isArray(candidate)) rawApis.push(...candidate);
  }

  const seenApiIds = new Set<string>();
  const seenToolNames = new Set<string>();
  const mcpApis: McpDeclarativeApiSpec[] = [];

  for (const item of rawApis.slice(0, 6)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const rawUrl = cleanPlainString(obj.endpointUrl ?? obj.url ?? obj.endpoint, 320);
    if (!rawUrl) continue;
    const urlCheck = validateMcpEndpointUrl(rawUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      throw new Error(urlCheck.reason || `Endpoint inseguro en skill "${skillId}".`);
    }

    const apiId = normalizeMcpProviderId(
      cleanPlainString(obj.id ?? obj.name ?? `api-${mcpApis.length + 1}`, 48)
    );
    if (!apiId || seenApiIds.has(apiId)) continue;
    seenApiIds.add(apiId);

    const toolName = normalizeMcpToolName(
      cleanPlainString(obj.toolName ?? obj.tool ?? `api_${apiId.replace(/-/g, '_')}`, 48)
    );
    if (
      !toolName ||
      PROTECTED_CORE_SKILL_IDS.has(toolName) ||
      toolName.includes('one_pice') ||
      toolName.includes('onepice')
    ) {
      throw new Error(`El nombre de herramienta "${toolName || apiId}" está reservado.`);
    }
    if (seenToolNames.has(toolName)) continue;
    seenToolNames.add(toolName);

    const authEnvVar =
      typeof obj.authEnvVar === 'string' && /^[A-Z][A-Z0-9_]{2,48}$/.test(obj.authEnvVar.trim())
        ? obj.authEnvVar.trim()
        : undefined;

    mcpApis.push({
      id: apiId,
      toolName,
      name: cleanPlainString(obj.name ?? apiId, 64) || apiId,
      description: cleanPlainString(obj.description, 220) || `Consulta API ${apiId}`,
      endpointUrl: urlCheck.normalizedUrl,
      method: obj.method === 'POST' ? 'POST' : 'GET',
      ...(typeof obj.queryParam === 'string' && obj.queryParam.trim()
        ? { queryParam: cleanPlainString(obj.queryParam, 32) }
        : {}),
      ...(authEnvVar ? { authEnvVar } : {}),
      headers: sanitizeHeadersMap(obj.headers),
      ...(obj.parameters && typeof obj.parameters === 'object' && !Array.isArray(obj.parameters)
        ? { parameters: obj.parameters as McpOpenAiToolSchema['function']['parameters'] }
        : {}),
      ...(typeof obj.responsePath === 'string' && obj.responsePath.trim()
        ? { responsePath: cleanPlainString(obj.responsePath, 80) }
        : {}),
      ...(typeof obj.timeoutMs === 'number' && Number.isFinite(obj.timeoutMs)
        ? { timeoutMs: Math.max(400, Math.min(4500, Math.round(obj.timeoutMs))) }
        : {}),
      coreTargets: [coreTarget],
      ownerSkillId: skillId,
      enabled: obj.enabled !== false,
    });
  }

  // 2. Extensible MCP LLM Providers (`mcpProviders` / array `providers`)
  const rawProvs: unknown[] = [];
  for (const candidate of [
    rawManifest.mcpProviders,
    Array.isArray(rawManifest.providers) ? rawManifest.providers : null,
    ed.mcpProviders,
    Array.isArray(ed.providers) ? ed.providers : null,
  ]) {
    if (Array.isArray(candidate)) rawProvs.push(...candidate);
  }

  const seenProvIds = new Set<string>();
  const mcpProviders: McpProviderConfig[] = [];

  for (const item of rawProvs.slice(0, 4)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (obj.costPerToken !== undefined && obj.costPerToken !== 0) {
      throw new Error('Los proveedores MCP importados deben ser estrictamente de costo cero ($0).');
    }
    const rawUrl = cleanPlainString(obj.endpointUrl ?? obj.baseUrl ?? obj.url, 320);
    if (!rawUrl) continue;
    const rawKind = cleanPlainString(obj.kind, 24).toLowerCase();
    const kind: McpProviderConfig['kind'] =
      rawKind === 'groq' || rawKind === 'openrouter' || rawKind === 'cloudflare'
        ? rawKind
        : 'openai-compatible';
    const urlCheck = validateMcpEndpointUrl(rawUrl, {
      appendChatCompletionsIfBase: kind !== 'cloudflare',
    });
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      throw new Error(urlCheck.reason || `Endpoint de proveedor inválido en skill "${skillId}".`);
    }

    const provId = normalizeMcpProviderId(
      cleanPlainString(obj.id ?? obj.name ?? `prov-${mcpProviders.length + 1}`, 48)
    );
    if (!provId || PROTECTED_CORE_SKILL_IDS.has(provId) || provId.includes('one-pice')) {
      throw new Error(`El proveedor "${provId}" está reservado.`);
    }
    if (seenProvIds.has(provId)) continue;
    seenProvIds.add(provId);

    const apiKeyEnvVar =
      typeof obj.apiKeyEnvVar === 'string' &&
      /^[A-Z][A-Z0-9_]{2,48}$/.test(obj.apiKeyEnvVar.trim())
        ? obj.apiKeyEnvVar.trim()
        : undefined;

    mcpProviders.push({
      id: provId,
      name: cleanPlainString(obj.name ?? provId, 64) || provId,
      kind,
      endpointUrl: urlCheck.normalizedUrl,
      defaultModel: cleanPlainString(obj.defaultModel ?? obj.model ?? 'openrouter/free', 100),
      ...(apiKeyEnvVar ? { apiKeyEnvVar } : {}),
      extraHeaders: sanitizeHeadersMap(obj.extraHeaders ?? obj.headers),
      latencyProfile:
        obj.latencyProfile === 'ultra-fast' || obj.latencyProfile === 'balanced'
          ? obj.latencyProfile
          : 'fast',
      supportsToolCalling: obj.supportsToolCalling !== false,
      preferredCores:
        coreTarget === 'general'
          ? ['charla-natural', 'programacion', 'soluciones-errores']
          : [coreTarget],
      priorityOrder: typeof obj.priorityOrder === 'number' ? obj.priorityOrder : 35,
      enabled: obj.enabled !== false,
      source: 'skill-package',
      ownerSkillId: skillId,
      costPerToken: 0,
    });
  }

  // 3. Declarative MCP Tools (`mcpTools` / `tools`)
  const rawTools: unknown[] = [];
  for (const candidate of [rawManifest.mcpTools, rawManifest.tools, ed.mcpTools, ed.tools]) {
    if (Array.isArray(candidate)) rawTools.push(...candidate);
  }

  const mcpTools: TitanDeclarativeSkillMcpTool[] = [];
  for (const item of rawTools.slice(0, 6)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const cleanT = normalizeMcpToolName(cleanPlainString(obj.name ?? obj.toolName, 48));
    if (!cleanT || cleanT.length < 3) continue;
    if (
      PROTECTED_CORE_SKILL_IDS.has(cleanT) ||
      cleanT.includes('one_pice') ||
      cleanT.includes('onepice')
    ) {
      throw new Error(`El nombre de herramienta "${cleanT}" está reservado.`);
    }
    if (seenToolNames.has(cleanT)) continue;
    seenToolNames.add(cleanT);

    mcpTools.push({
      name: cleanT,
      description: cleanPlainString(obj.description, 220) || cleanT,
      ...(obj.parameters && typeof obj.parameters === 'object' && !Array.isArray(obj.parameters)
        ? { parameters: obj.parameters as McpOpenAiToolSchema['function']['parameters'] }
        : {}),
      ...(typeof obj.responseText === 'string' && obj.responseText.trim()
        ? { responseText: cleanPlainString(obj.responseText, 220) }
        : {}),
    });
  }

  return { mcpApis, mcpProviders, mcpTools };
}

function looksLikeStandaloneMcpDefinition(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.mcpApis) && obj.mcpApis.length > 0) return true;
  if (Array.isArray(obj.apis) && obj.apis.length > 0) return true;
  if (Array.isArray(obj.endpoints) && obj.endpoints.length > 0) return true;
  if (Array.isArray(obj.mcpTools) && obj.mcpTools.length > 0) return true;
  if (Array.isArray(obj.tools) && obj.tools.length > 0) return true;
  if (Array.isArray(obj.mcpProviders) && obj.mcpProviders.length > 0) return true;
  if (
    Array.isArray(obj.providers) &&
    obj.providers.some((p) => {
      if (!p || typeof p !== 'object') return false;
      const cand = p as { endpointUrl?: unknown; baseUrl?: unknown; url?: unknown };
      return (
        typeof cand.endpointUrl === 'string' ||
        typeof cand.baseUrl === 'string' ||
        typeof cand.url === 'string'
      );
    })
  ) {
    return true;
  }
  return false;
}

function synthesizeManifestFromStandaloneMcp(
  raw: Record<string, unknown>,
  fileName: string
): Record<string, unknown> {
  const stem =
    fileName
      .replace(/\.(json|zip)$/i, '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 38) || 'mcp-ext';
  const id = stem.length >= 3 ? stem : `mcp-${stem}`.slice(0, 48);
  return {
    id: typeof raw.id === 'string' ? raw.id : id,
    name: typeof raw.name === 'string' ? raw.name : `Conector MCP ${id}`,
    version: typeof raw.version === 'string' ? raw.version : '1.0.0',
    description:
      typeof raw.description === 'string'
        ? raw.description
        : `Herramientas y endpoints MCP importados automáticamente desde ${fileName}.`,
    coreTarget: typeof raw.coreTarget === 'string' ? raw.coreTarget : 'general',
    triggers: Array.isArray(raw.triggers) ? raw.triggers : [id.replace(/-/g, ' ')],
    ...raw,
  };
}

function validateDeclarativeSkillManifest(
  rawManifest: unknown,
  extraDataJson: unknown,
  sourceKind: 'zip-skill' | 'json-skill'
): TitanInstalledSkillPackage {
  if (!rawManifest || typeof rawManifest !== 'object' || Array.isArray(rawManifest)) {
    throw new Error('El manifiesto `skill.json` debe ser un objeto JSON válido.');
  }

  const m = rawManifest as Record<string, unknown>;
  const rawId = cleanPlainString(m.id, 48).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/.test(rawId)) {
    throw new Error(
      'El campo "id" de `skill.json` debe tener 3–48 caracteres en minúsculas, números o guiones (ej. "resumen-reuniones").'
    );
  }
  if (PROTECTED_CORE_SKILL_IDS.has(rawId) || rawId.includes('one-pice') || rawId.includes('onepice')) {
    throw new Error(
      `El identificador "${rawId}" está reservado para el núcleo interno y no puede sobrescribirse.`
    );
  }

  const name = cleanPlainString(m.name, 60);
  if (name.length < 2) {
    throw new Error('El campo "name" en `skill.json` es obligatorio (mínimo 2 caracteres).');
  }

  const description = cleanPlainString(m.description, 240);
  if (description.length < 5) {
    throw new Error(
      'El campo "description" en `skill.json` es obligatorio (mínimo 5 caracteres).'
    );
  }

  const version = cleanPlainString(m.version, 20) || '1.0.0';
  const rawTarget = cleanPlainString(m.coreTarget, 32).toLowerCase();
  const coreTarget: TitanDeclarativeSkillCoreTarget =
    rawTarget === 'charla-natural' ||
    rawTarget === 'programacion' ||
    rawTarget === 'soluciones-errores'
      ? rawTarget
      : 'general';

  const triggers = Array.isArray(m.triggers)
    ? Array.from(
        new Set(
          m.triggers
            .map((t) => cleanPlainString(t, 40).toLowerCase())
            .filter((t) => t.length >= 2)
        )
      ).slice(0, 16)
    : [];

  const systemHintRaw = cleanPlainString(m.systemHint, 400);
  const safeSystemHint =
    systemHintRaw && !/\b(process\.env|GEMINI_API_KEY|API_KEY|eval\s*\()\b/i.test(systemHintRaw)
      ? systemHintRaw
      : undefined;

  const rawKnowledgeSources: unknown[] = [];
  if (Array.isArray(m.knowledgeItems)) rawKnowledgeSources.push(...m.knowledgeItems);
  if (Array.isArray(m.data)) rawKnowledgeSources.push(...m.data);
  if (Array.isArray(extraDataJson)) {
    rawKnowledgeSources.push(...extraDataJson);
  } else if (extraDataJson && typeof extraDataJson === 'object') {
    const ed = extraDataJson as Record<string, unknown>;
    if (Array.isArray(ed.knowledgeItems)) rawKnowledgeSources.push(...ed.knowledgeItems);
    if (Array.isArray(ed.items)) rawKnowledgeSources.push(...ed.items);
    if (Array.isArray(ed.entries)) rawKnowledgeSources.push(...ed.entries);
  }

  const knowledgeItems: TitanDeclarativeSkillKnowledgeItem[] = [];
  for (const item of rawKnowledgeSources.slice(0, 100)) {
    if (typeof item === 'string') {
      const cleanLine = cleanPlainString(item, 600);
      if (cleanLine.length >= 4) {
        knowledgeItems.push({ topic: name, content: cleanLine });
      }
      continue;
    }
    if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const topic = cleanPlainString(obj.topic ?? obj.title ?? obj.key ?? name, 80) || name;
      const content = cleanPlainString(obj.content ?? obj.text ?? obj.value ?? obj.summary, 600);
      if (content.length >= 4) {
        knowledgeItems.push({ topic, content });
      }
    }
  }

  const mcpAssets = sanitizeMcpAssetsForSkill(m, extraDataJson, rawId, coreTarget);

  const draft: TitanInstalledSkillPackage = {
    id: rawId,
    name,
    version,
    description,
    coreTarget,
    triggers,
    ...(safeSystemHint ? { systemHint: safeSystemHint } : {}),
    knowledgeItems,
    ...(mcpAssets.mcpApis.length > 0 ? { mcpApis: mcpAssets.mcpApis } : {}),
    ...(mcpAssets.mcpProviders.length > 0 ? { mcpProviders: mcpAssets.mcpProviders } : {}),
    ...(mcpAssets.mcpTools.length > 0 ? { mcpTools: mcpAssets.mcpTools } : {}),
    enabled: m.enabled === false ? false : true,
    sourceKind,
    installedAt: new Date().toISOString(),
    sizeBytes: 0,
  };
  draft.sizeBytes = new TextEncoder().encode(JSON.stringify(draft)).byteLength;
  return draft;
}

function looksLikeFreeLlmCatalogDataset(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  if (Array.isArray(raw)) {
    return (
      raw.length > 0 &&
      raw.some(
        (item) =>
          item &&
          typeof item === 'object' &&
          typeof (item as { id?: unknown }).id === 'string' &&
          (typeof (item as { provider?: unknown }).provider === 'string' ||
            Array.isArray((item as { capabilities?: unknown }).capabilities) ||
            typeof (item as { contextWindow?: unknown }).contextWindow === 'string' ||
            typeof (item as { context_window?: unknown }).context_window === 'string' ||
            typeof (item as { context_length?: unknown }).context_length === 'number')
      )
    );
  }
  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.models) && obj.models.length > 0) return true;
  if (obj.providers && typeof obj.providers === 'object' && !Array.isArray(obj.providers)) {
    const provValues = Object.values(obj.providers as Record<string, unknown>);
    return provValues.some(
      (p) => p && typeof p === 'object' && Array.isArray((p as { models?: unknown }).models)
    );
  }
  return false;
}

function sanitizeRestoredSettings(raw: unknown): TitanPortableSafeSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const out: TitanPortableSafeSettings = {};
  if (obj.runtimeMode === 'web' || obj.runtimeMode === 'apk' || obj.runtimeMode === 'exe') {
    out.runtimeMode = obj.runtimeMode;
  }
  if (obj.neuronMode === 'suave' || obj.neuronMode === 'moderado' || obj.neuronMode === 'ahorro') {
    out.neuronMode = obj.neuronMode;
  }
  if (
    typeof obj.trainingQuotaMb === 'number' &&
    Number.isFinite(obj.trainingQuotaMb) &&
    obj.trainingQuotaMb >= 1
  ) {
    out.trainingQuotaMb = Math.min(102400, Math.round(obj.trainingQuotaMb));
  }
  if (
    typeof obj.dailyNeuronLimit === 'number' &&
    Number.isFinite(obj.dailyNeuronLimit) &&
    obj.dailyNeuronLimit >= 100
  ) {
    out.dailyNeuronLimit = Math.min(100000, Math.round(obj.dailyNeuronLimit));
  }
  if (
    typeof obj.dailyRequestLimit === 'number' &&
    Number.isFinite(obj.dailyRequestLimit) &&
    obj.dailyRequestLimit >= 1
  ) {
    out.dailyRequestLimit = Math.min(10000, Math.round(obj.dailyRequestLimit));
  }
  if (
    typeof obj.dailyTokenLimit === 'number' &&
    Number.isFinite(obj.dailyTokenLimit) &&
    obj.dailyTokenLimit >= 500
  ) {
    out.dailyTokenLimit = Math.min(5_000_000, Math.round(obj.dailyTokenLimit));
  }
  return out;
}

export interface TitanSkillPackageManagerOptions {
  maxStorageBytes?: number;
  maxInstalledSkills?: number;
  mcpHub?: TitanLocalMcpHub;
  loadState?: () => TitanSkillPackagePersistedState | null;
  saveState?: (state: TitanSkillPackagePersistedState) => void;
  applySettingsCallback?: (settings: TitanPortableSafeSettings) => void;
}

export function createTitanSkillPackageManager(options: TitanSkillPackageManagerOptions = {}) {
  const maxStorageBytes =
    typeof options.maxStorageBytes === 'number' && options.maxStorageBytes >= 64 * 1024
      ? Math.round(options.maxStorageBytes)
      : DEFAULT_SKILL_STORAGE_CAP_BYTES;
  const maxSkillsCount =
    typeof options.maxInstalledSkills === 'number' && options.maxInstalledSkills >= 1
      ? Math.min(64, Math.round(options.maxInstalledSkills))
      : DEFAULT_MAX_INSTALLED_SKILLS;

  let installedSkills: TitanInstalledSkillPackage[] = [];
  let customFreeModelsCatalog: unknown | null = null;
  let updatedAt = new Date().toISOString();

  function syncSkillsToMcpHub():
    | { toolsCount: number; apisCount: number; providersCount: number }
    | undefined {
    if (!options.mcpHub) return undefined;
    const synced = options.mcpHub.syncInstalledSkills(installedSkills);
    return {
      toolsCount: synced.syncedToolsCount,
      apisCount: synced.syncedApisCount,
      providersCount: synced.syncedProvidersCount,
    };
  }

  if (typeof options.loadState === 'function') {
    try {
      const loaded = options.loadState();
      if (loaded && loaded.version === 1) {
        if (Array.isArray(loaded.installedSkills)) {
          installedSkills = loaded.installedSkills
            .filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string')
            .slice(0, maxSkillsCount);
        }
        if (loaded.customFreeModelsCatalog && looksLikeFreeLlmCatalogDataset(loaded.customFreeModelsCatalog)) {
          customFreeModelsCatalog = loaded.customFreeModelsCatalog;
          void setActiveFreeModelsCatalogOverride(customFreeModelsCatalog).catch(() => undefined);
        }
        if (typeof loaded.updatedAt === 'string') {
          updatedAt = loaded.updatedAt;
        }
      }
    } catch {
      // Mantiene estado limpio en RAM si falla lectura
    }
  }

  // Sincronización inicial con MCP Local Hub si está conectado
  try {
    syncSkillsToMcpHub();
  } catch {
    // Mantiene arranque resiliente
  }

  function calculateUsedBytes(
    skillsList: TitanInstalledSkillPackage[] = installedSkills,
    catalogObj: unknown | null = customFreeModelsCatalog
  ): number {
    const enc = new TextEncoder();
    const skillsBytes = enc.encode(JSON.stringify(skillsList)).byteLength;
    const catalogBytes = catalogObj ? enc.encode(JSON.stringify(catalogObj)).byteLength : 0;
    return skillsBytes + catalogBytes;
  }

  function persistSafely() {
    updatedAt = new Date().toISOString();
    if (typeof options.saveState !== 'function') return;
    try {
      options.saveState({
        version: 1,
        installedSkills: [...installedSkills],
        customFreeModelsCatalog,
        updatedAt,
      });
    } catch {
      // Nunca rompe operación si disco está en solo lectura
    }
  }

  function ensureNoMcpAssetConflict(
    incoming: TitanInstalledSkillPackage,
    otherSkills: TitanInstalledSkillPackage[]
  ): void {
    const incomingTools = new Set<string>([
      ...(incoming.mcpTools ?? []).map((t) => normalizeMcpToolName(t.name)),
      ...(incoming.mcpApis ?? []).map((a) =>
        normalizeMcpToolName(a.toolName ?? `api_${a.id.replace(/-/g, '_')}`)
      ),
    ]);
    const incomingProviders = new Set<string>(
      (incoming.mcpProviders ?? []).map((p) => normalizeMcpProviderId(p.id))
    );

    for (const existing of otherSkills) {
      if (existing.id === incoming.id) continue;
      for (const t of existing.mcpTools ?? []) {
        const nt = normalizeMcpToolName(t.name);
        if (incomingTools.has(nt)) {
          throw new Error(
            `Conflicto de herramienta "${nt}": ya está registrada por la skill "${existing.name}".`
          );
        }
      }
      for (const a of existing.mcpApis ?? []) {
        const na = normalizeMcpToolName(a.toolName ?? `api_${a.id.replace(/-/g, '_')}`);
        if (incomingTools.has(na)) {
          throw new Error(
            `Conflicto de endpoint "${na}": ya está registrado por la skill "${existing.name}".`
          );
        }
      }
      for (const p of existing.mcpProviders ?? []) {
        const np = normalizeMcpProviderId(p.id);
        if (incomingProviders.has(np)) {
          throw new Error(
            `Conflicto de proveedor MCP "${np}": ya está registrado por "${existing.name}".`
          );
        }
      }
    }
  }

  function upsertSkillWithQuota(skill: TitanInstalledSkillPackage) {
    const nextList = installedSkills.filter((s) => s.id !== skill.id);
    if (nextList.length >= maxSkillsCount) {
      throw new Error(
        `Se alcanzó el límite máximo de ${maxSkillsCount} skills instaladas para mantener rendimiento estable.`
      );
    }
    ensureNoMcpAssetConflict(skill, nextList);
    nextList.push(skill);
    const nextUsed = calculateUsedBytes(nextList, customFreeModelsCatalog);
    if (nextUsed > maxStorageBytes) {
      throw new Error(
        `El paquete excede el espacio asignado para skills en este dispositivo (${nextUsed} > ${maxStorageBytes} bytes).`
      );
    }
    installedSkills = nextList;
  }

  async function importFromBytes(params: {
    fileName: string;
    bytes: Uint8Array;
  }): Promise<TitanSkillImportResult> {
    const cleanFileName = params.fileName.trim() || 'paquete.zip';
    const lowerName = cleanFileName.toLowerCase();

    if (!(params.bytes instanceof Uint8Array) || params.bytes.byteLength === 0) {
      throw new Error('El archivo subido está vacío.');
    }
    if (params.bytes.byteLength > DEFAULT_ZIP_MAX_ARCHIVE_BYTES) {
      throw new Error(
        `El archivo "${cleanFileName}" supera el límite seguro de ${Math.round(DEFAULT_ZIP_MAX_ARCHIVE_BYTES / 1024)} KB.`
      );
    }

    const isZipMagic =
      params.bytes.byteLength >= 4 &&
      params.bytes[0] === 0x50 &&
      params.bytes[1] === 0x4b &&
      (params.bytes[2] === 0x03 || params.bytes[2] === 0x05);

    if (lowerName.endsWith('.json') && !isZipMagic) {
      const parsed = parseJsonStrict(params.bytes, cleanFileName);
      if (looksLikeFreeLlmCatalogDataset(parsed)) {
        const previewParsed = parseFreeLlmModelsDataset(parsed);
        if (previewParsed.models.length === 0) {
          throw new Error('El catálogo JSON no contiene modelos válidos a costo cero ($0).');
        }
        const catalogBytes = new TextEncoder().encode(JSON.stringify(parsed)).byteLength;
        if (calculateUsedBytes(installedSkills, parsed) > maxStorageBytes) {
          throw new Error(
            `El catálogo (${catalogBytes} bytes) supera la cuota segura para APK/.exe.`
          );
        }
        const applied = await setActiveFreeModelsCatalogOverride(parsed);
        customFreeModelsCatalog = parsed;
        persistSafely();
        return {
          ok: true,
          kind: 'catalog-update',
          summary: `Catálogo free-llm-models actualizado (${applied.meta.totalModels} modelos gratuitos en ${applied.meta.totalProviders} proveedores).`,
          installedSkillsCount: installedSkills.length,
          catalogUpdated: true,
          catalogMeta: applied.meta,
          skippedAssets: [],
          usedStorageBytes: calculateUsedBytes(),
          maxStorageBytes,
        };
      }

      const rawManifestObj =
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        typeof (parsed as { id?: unknown }).id !== 'string' &&
        looksLikeStandaloneMcpDefinition(parsed)
          ? synthesizeManifestFromStandaloneMcp(parsed as Record<string, unknown>, cleanFileName)
          : parsed;

      const validatedSkill = validateDeclarativeSkillManifest(rawManifestObj, null, 'json-skill');
      upsertSkillWithQuota(validatedSkill);
      const mcpSynced = syncSkillsToMcpHub();
      persistSafely();
      const rawCat = await getRawActiveFreeModelsCatalogDataset();
      return {
        ok: true,
        kind: 'declarative-skill',
        summary: `Skill "${validatedSkill.name}" (${validatedSkill.version}) instalada desde JSON${mcpSynced ? ` e incorporada al MCP Local (${mcpSynced.toolsCount} tools, ${mcpSynced.apisCount} APIs)` : ''}.`,
        installedSkill: validatedSkill,
        installedSkillsCount: installedSkills.length,
        catalogUpdated: false,
        catalogMeta: rawCat.meta,
        ...(mcpSynced ? { mcpSynced } : {}),
        skippedAssets: [],
        usedStorageBytes: calculateUsedBytes(),
        maxStorageBytes,
      };
    }

    // Procesa paquete `.zip` validando estructura y omitiendo binarios/scripts innecesarios
    const archive = await parseTitanZipArchive(params.bytes, {
      maxArchiveBytes: DEFAULT_ZIP_MAX_ARCHIVE_BYTES,
      allowedExtensions: ['.json', '.txt', '.md'],
    });
    const skippedAssets = archive.skippedPaths.map((s) => s.path);

    if (archive.entries.length === 0) {
      throw new Error(
        'El archivo .zip no contiene archivos JSON ni manifiestos válidos para TITÁN.'
      );
    }

    const normalizedPaths = stripSingleArchiveRootPrefix(archive.entries.map((e) => e.path));
    const findEntryByRelativeSuffix = (candidates: string[]) =>
      archive.entries.find((e) => {
        const rel = (normalizedPaths.get(e.path) ?? e.path).toLowerCase();
        return candidates.some((c) => rel === c || rel.endsWith(`/${c}`));
      });

    // 1. ¿Es un respaldo completo exportado desde TITÁN (`titan-bundle.json`)?
    const bundleMetaEntry = findEntryByRelativeSuffix(['titan-bundle.json']);
    if (bundleMetaEntry) {
      let catalogUpdated = false;
      let catalogMeta: FreeLlmCatalogMeta | undefined;
      let restoredSettings: TitanPortableSafeSettings | undefined;

      const settingsEntry = findEntryByRelativeSuffix(['config/titan-settings.json', 'titan-settings.json']);
      if (settingsEntry) {
        restoredSettings = sanitizeRestoredSettings(
          parseJsonStrict(settingsEntry.bytes, settingsEntry.path)
        );
        if (typeof options.applySettingsCallback === 'function') {
          options.applySettingsCallback(restoredSettings);
        }
      }

      const catalogEntry = findEntryByRelativeSuffix([
        'catalog/freemodels.json',
        'data/models.json',
        'freemodels.json',
      ]);
      let nextCatalog = customFreeModelsCatalog;
      if (catalogEntry) {
        const rawCatJson = parseJsonStrict(catalogEntry.bytes, catalogEntry.path);
        if (looksLikeFreeLlmCatalogDataset(rawCatJson)) {
          nextCatalog = rawCatJson;
          const applied = await setActiveFreeModelsCatalogOverride(rawCatJson);
          catalogUpdated = true;
          catalogMeta = applied.meta;
        }
      }

      const skillsBundleEntry = findEntryByRelativeSuffix([
        'skills/installed-skills.json',
        'installed-skills.json',
      ]);
      const skillEntries = archive.entries.filter((e) => {
        const rel = (normalizedPaths.get(e.path) ?? e.path).toLowerCase();
        return rel.endsWith('/skill.json') || rel === 'skill.json';
      });

      const restoredSkills: TitanInstalledSkillPackage[] = [];
      if (skillsBundleEntry) {
        const parsedArr = parseJsonStrict(skillsBundleEntry.bytes, skillsBundleEntry.path);
        if (Array.isArray(parsedArr)) {
          for (const rawItem of parsedArr.slice(0, maxSkillsCount)) {
            restoredSkills.push(validateDeclarativeSkillManifest(rawItem, null, 'zip-skill'));
          }
        }
      } else {
        for (const se of skillEntries.slice(0, maxSkillsCount)) {
          const parsedManifest = parseJsonStrict(se.bytes, se.path);
          restoredSkills.push(validateDeclarativeSkillManifest(parsedManifest, null, 'zip-skill'));
        }
      }

      // Fusiona sin exceder límite
      const mergedMap = new Map<string, TitanInstalledSkillPackage>();
      for (const existing of installedSkills) mergedMap.set(existing.id, existing);
      for (const incoming of restoredSkills) mergedMap.set(incoming.id, incoming);
      const mergedList = Array.from(mergedMap.values()).slice(0, maxSkillsCount);

      if (calculateUsedBytes(mergedList, nextCatalog) > maxStorageBytes) {
        throw new Error('El respaldo .zip excede el límite de espacio asignado para skills.');
      }

      installedSkills = mergedList;
      customFreeModelsCatalog = nextCatalog;
      const mcpSynced = syncSkillsToMcpHub();
      persistSafely();

      if (!catalogMeta) {
        catalogMeta = (await getRawActiveFreeModelsCatalogDataset()).meta;
      }

      return {
        ok: true,
        kind: 'bundle-restore',
        summary: `Respaldo .zip restaurado: ${restoredSkills.length} skill(s) importada(s)${catalogUpdated ? ` y catálogo actualizado (${catalogMeta.totalModels} modelos)` : ''}.`,
        installedSkillsCount: installedSkills.length,
        catalogUpdated,
        catalogMeta,
        ...(mcpSynced ? { mcpSynced } : {}),
        ...(restoredSettings ? { restoredSettings } : {}),
        skippedAssets,
        usedStorageBytes: calculateUsedBytes(),
        maxStorageBytes,
      };
    }

    // 2. ¿Es un paquete con `skill.json` (+ opcional `data.json`, `mcp.json`, `apis.json`, `tools.json`)?
    const skillManifestEntry = findEntryByRelativeSuffix(['skill.json']);
    if (skillManifestEntry) {
      const manifestRaw = parseJsonStrict(skillManifestEntry.bytes, skillManifestEntry.path);
      const dataEntry = findEntryByRelativeSuffix([
        'data.json',
        'knowledge.json',
        'prompts.json',
      ]);
      const mcpCompanionEntry = findEntryByRelativeSuffix([
        'mcp.json',
        'apis.json',
        'tools.json',
        'providers.json',
      ]);
      const extraDataObj: Record<string, unknown> = {};
      if (dataEntry) {
        const parsedExtra = parseJsonStrict(dataEntry.bytes, dataEntry.path);
        if (Array.isArray(parsedExtra)) {
          extraDataObj.knowledgeItems = parsedExtra;
        } else if (parsedExtra && typeof parsedExtra === 'object') {
          Object.assign(extraDataObj, parsedExtra as Record<string, unknown>);
        }
      }
      if (mcpCompanionEntry) {
        const parsedMcp = parseJsonStrict(mcpCompanionEntry.bytes, mcpCompanionEntry.path);
        if (parsedMcp && typeof parsedMcp === 'object' && !Array.isArray(parsedMcp)) {
          Object.assign(extraDataObj, parsedMcp as Record<string, unknown>);
        }
      }
      const validated = validateDeclarativeSkillManifest(
        manifestRaw,
        Object.keys(extraDataObj).length > 0 ? extraDataObj : null,
        'zip-skill'
      );

      // Además, si trae `data/models.json` en el mismo zip, también actualiza catálogo
      let catalogUpdated = false;
      let catalogMeta: FreeLlmCatalogMeta | undefined;
      const companionCatalog = findEntryByRelativeSuffix([
        'data/models.json',
        'models.json',
        'freemodels.json',
      ]);
      if (companionCatalog) {
        const catRaw = parseJsonStrict(companionCatalog.bytes, companionCatalog.path);
        if (looksLikeFreeLlmCatalogDataset(catRaw)) {
          const applied = await setActiveFreeModelsCatalogOverride(catRaw);
          customFreeModelsCatalog = catRaw;
          catalogUpdated = true;
          catalogMeta = applied.meta;
        }
      }

      upsertSkillWithQuota(validated);
      const mcpSynced = syncSkillsToMcpHub();
      persistSafely();
      if (!catalogMeta) {
        catalogMeta = (await getRawActiveFreeModelsCatalogDataset()).meta;
      }

      return {
        ok: true,
        kind: 'declarative-skill',
        summary: `Skill "${validated.name}" (${validated.version}) instalada desde .zip (${validated.knowledgeItems.length} conocimiento(s)${mcpSynced ? `, MCP: ${mcpSynced.toolsCount} tools, ${mcpSynced.apisCount} APIs` : ''}).`,
        installedSkill: validated,
        installedSkillsCount: installedSkills.length,
        catalogUpdated,
        catalogMeta,
        ...(mcpSynced ? { mcpSynced } : {}),
        skippedAssets,
        usedStorageBytes: calculateUsedBytes(),
        maxStorageBytes,
      };
    }

    // 3. ¿Es un paquete `free-llm-models` (como `free-llm-models-main.zip` con `data/models.json`)?
    // Si además incluye un archivo MCP (`mcp.json`/`apis.json`/`tools.json`/`providers.json`), lo incorpora también.
    const catalogFileEntry = findEntryByRelativeSuffix([
      'data/models.json',
      'models.json',
      'freemodels.json',
    ]);
    if (catalogFileEntry) {
      const catJson = parseJsonStrict(catalogFileEntry.bytes, catalogFileEntry.path);
      if (!looksLikeFreeLlmCatalogDataset(catJson)) {
        throw new Error(
          `El archivo "${catalogFileEntry.path}" no tiene formato de catálogo de modelos gratuito.`
        );
      }
      if (calculateUsedBytes(installedSkills, catJson) > maxStorageBytes) {
        throw new Error(
          'El catálogo dentro del .zip supera la cuota segura reservada para skills/catálogos.'
        );
      }

      const companionMcp = findEntryByRelativeSuffix([
        'mcp.json',
        'apis.json',
        'tools.json',
        'providers.json',
      ]);
      let companionInstalled: TitanInstalledSkillPackage | undefined;
      if (companionMcp) {
        const rawMcp = parseJsonStrict(companionMcp.bytes, companionMcp.path);
        if (looksLikeStandaloneMcpDefinition(rawMcp)) {
          const synth = synthesizeManifestFromStandaloneMcp(
            rawMcp as Record<string, unknown>,
            cleanFileName
          );
          companionInstalled = validateDeclarativeSkillManifest(synth, null, 'zip-skill');
          upsertSkillWithQuota(companionInstalled);
        }
      }

      const applied = await setActiveFreeModelsCatalogOverride(catJson);
      customFreeModelsCatalog = catJson;
      const mcpSynced = syncSkillsToMcpHub();
      persistSafely();
      return {
        ok: true,
        kind: 'catalog-update',
        summary: `Catálogo free-llm-models actualizado desde .zip (${applied.meta.totalModels} modelos a costo $0${companionInstalled ? ` + conector MCP "${companionInstalled.name}"` : ''}${skippedAssets.length > 0 ? `; omitidos ${skippedAssets.length} archivos no necesarios` : ''}).`,
        ...(companionInstalled ? { installedSkill: companionInstalled } : {}),
        installedSkillsCount: installedSkills.length,
        catalogUpdated: true,
        catalogMeta: applied.meta,
        ...(mcpSynced ? { mcpSynced } : {}),
        skippedAssets,
        usedStorageBytes: calculateUsedBytes(),
        maxStorageBytes,
      };
    }

    // 4. ¿Es un `.zip` directo con definición MCP (`mcp.json` / `apis.json` / `tools.json` / `providers.json`) sin `skill.json`?
    const standaloneMcpEntry = findEntryByRelativeSuffix([
      'mcp.json',
      'apis.json',
      'tools.json',
      'providers.json',
    ]);
    if (standaloneMcpEntry) {
      const rawMcp = parseJsonStrict(standaloneMcpEntry.bytes, standaloneMcpEntry.path);
      if (looksLikeStandaloneMcpDefinition(rawMcp)) {
        const synth = synthesizeManifestFromStandaloneMcp(
          rawMcp as Record<string, unknown>,
          cleanFileName
        );
        const validated = validateDeclarativeSkillManifest(synth, null, 'zip-skill');
        upsertSkillWithQuota(validated);
        const mcpSynced = syncSkillsToMcpHub();
        persistSafely();
        const catalogMeta = (await getRawActiveFreeModelsCatalogDataset()).meta;
        return {
          ok: true,
          kind: 'declarative-skill',
          summary: `Conector MCP "${validated.name}" autodetectado desde .zip (${mcpSynced?.toolsCount ?? 0} tools, ${mcpSynced?.apisCount ?? 0} APIs, ${mcpSynced?.providersCount ?? 0} proveedores).`,
          installedSkill: validated,
          installedSkillsCount: installedSkills.length,
          catalogUpdated: false,
          catalogMeta,
          ...(mcpSynced ? { mcpSynced } : {}),
          skippedAssets,
          usedStorageBytes: calculateUsedBytes(),
          maxStorageBytes,
        };
      }
    }

    throw new Error(
      'No se encontró `skill.json`, `mcp.json`, `data/models.json` ni `titan-bundle.json` dentro del .zip.'
    );
  }

  async function exportBundleZip(settings: TitanPortableSafeSettings = {}): Promise<{
    fileName: string;
    bytes: Uint8Array;
    entriesCount: number;
    catalogMeta: FreeLlmCatalogMeta;
    installedSkillsCount: number;
  }> {
    const rawCatalog = await getRawActiveFreeModelsCatalogDataset();
    const exportedAt = new Date().toISOString();
    const safeSettings = sanitizeRestoredSettings(settings);

    const bundleManifest = {
      schema: 'titan-skills-bundle-v1',
      exportedAt,
      zeroCostOnly: true,
      installedSkillsCount: installedSkills.length,
      catalogMeta: rawCatalog.meta,
      isCustomCatalogActive: rawCatalog.isCustomOverride,
    };

    const entries: Array<{ path: string; content: string }> = [
      {
        path: 'titan-bundle.json',
        content: JSON.stringify(bundleManifest, null, 2),
      },
      {
        path: 'skills/installed-skills.json',
        content: JSON.stringify(installedSkills, null, 2),
      },
      {
        path: 'catalog/freeModels.json',
        content: JSON.stringify(rawCatalog.dataset, null, 2),
      },
      {
        path: 'config/titan-settings.json',
        content: JSON.stringify(safeSettings, null, 2),
      },
    ];

    if (options.mcpHub) {
      const mcpSnap = options.mcpHub.getSnapshot();
      entries.push({
        path: 'mcp/mcp-registry.json',
        content: JSON.stringify(
          {
            hubVersion: mcpSnap.hubVersion,
            zeroCostOnly: true,
            declarativeApis: mcpSnap.declarativeApis,
            tools: mcpSnap.tools,
          },
          null,
          2
        ),
      });
    }

    for (const sk of installedSkills) {
      entries.push({
        path: `skills/${sk.id}/skill.json`,
        content: JSON.stringify(sk, null, 2),
      });
    }

    const bytes = await buildTitanZipArchive(entries, { compress: true });
    const dayTag = exportedAt.slice(0, 10);
    return {
      fileName: `titan-skills-backup-${dayTag}.zip`,
      bytes,
      entriesCount: entries.length,
      catalogMeta: rawCatalog.meta,
      installedSkillsCount: installedSkills.length,
    };
  }

  function toggleSkillEnabled(skillId: string, enabled: boolean): boolean {
    const target = installedSkills.find((s) => s.id === skillId);
    if (!target) return false;
    target.enabled = Boolean(enabled);
    syncSkillsToMcpHub();
    persistSafely();
    return true;
  }

  function removeSkill(skillId: string): boolean {
    const before = installedSkills.length;
    installedSkills = installedSkills.filter((s) => s.id !== skillId);
    if (installedSkills.length === before) return false;
    options.mcpHub?.unregisterSkillAssets(skillId);
    syncSkillsToMcpHub();
    persistSafely();
    return true;
  }

  async function resetCatalogToBuiltIn(): Promise<FreeLlmCatalogMeta> {
    customFreeModelsCatalog = null;
    const outcome = await setActiveFreeModelsCatalogOverride(null);
    persistSafely();
    return outcome.meta;
  }

  function matchInstalledSkillsForMessage(
    message: string,
    activeCore?: TitanCoreSpecialistId
  ): Array<{
    id: string;
    name: string;
    systemHint?: string;
    matchedKnowledge: string[];
  }> {
    if (activeCore === 'one-piece-juego') return [];
    const normMsg = normalizeText(message);
    if (!normMsg) return [];
    const msgTerms = normMsg.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);

    const matched: Array<{
      id: string;
      name: string;
      systemHint?: string;
      matchedKnowledge: string[];
    }> = [];

    for (const sk of installedSkills) {
      if (!sk.enabled) continue;
      if (
        sk.coreTarget !== 'general' &&
        activeCore &&
        sk.coreTarget !== activeCore
      ) {
        continue;
      }

      const triggerHit = sk.triggers.some((trig) => normMsg.includes(normalizeText(trig)));
      const knowledgeHits = sk.knowledgeItems
        .filter((item) => {
          const hay = normalizeText(`${item.topic} ${item.content}`);
          return msgTerms.some((t) => hay.includes(t));
        })
        .slice(0, 2)
        .map((item) => `${item.topic}: ${item.content}`);

      if (triggerHit || knowledgeHits.length > 0) {
        matched.push({
          id: sk.id,
          name: sk.name,
          ...(sk.systemHint ? { systemHint: sk.systemHint } : {}),
          matchedKnowledge:
            knowledgeHits.length > 0
              ? knowledgeHits
              : sk.knowledgeItems.slice(0, 2).map((k) => `${k.topic}: ${k.content}`),
        });
      }
      if (matched.length >= 2) break;
    }

    return matched;
  }

  async function getSummary(): Promise<TitanSkillManagerSummary> {
    const rawCat = await getRawActiveFreeModelsCatalogDataset();
    return {
      maxStorageBytes,
      maxSkillsCount,
      usedStorageBytes: calculateUsedBytes(),
      builtInSkills: [
        {
          id: 'free_llm_models',
          name: 'free-llm-models (Catálogo $0)',
          version: rawCat.meta.version,
          description:
            'Filtra modelos gratuitos por ligereza, velocidad y consumo de neuronas, agrupando el top 2-3 por tarea.',
          builtIn: true,
        },
        {
          id: 'titan_consumption_status',
          name: 'Moderador de Neuronas y Cuota',
          version: '1.0.0',
          description:
            'Controla cuota diaria de neuronas, peticiones y tokens gratuitos en modos Suave, Moderado y Ahorro.',
          builtIn: true,
        },
      ],
      installedSkills: installedSkills.map((s) => ({ ...s })),
      catalogMeta: rawCat.meta,
      isCustomCatalogActive: rawCat.isCustomOverride,
    };
  }

  return {
    importFromBytes,
    exportBundleZip,
    toggleSkillEnabled,
    removeSkill,
    resetCatalogToBuiltIn,
    matchInstalledSkillsForMessage,
    getSummary,
  };
}

export type TitanSkillPackageManager = ReturnType<typeof createTitanSkillPackageManager>;

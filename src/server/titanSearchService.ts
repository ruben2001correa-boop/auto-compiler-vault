import fs from 'node:fs';
import path from 'node:path';
import type {
  TitanCachedSearchOptions,
  TitanSearchCacheStats,
  TitanSearchEvidenceItem,
  TitanSearchProvider,
  TitanSearchResult,
  TitanSearchSource,
} from '../titan/titanTypes.ts';
import { extractEntityFromTopic } from '../core/contextManager.ts';
import {
  isDescriptiveWorldQuestion,
  isOffTopicSearchSnippet,
  stripEncyclopedicBreadcrumbs,
} from '../titan/titanPersonalities.ts';

/**
 * SERVICIO DE BÚSQUEDA EN SERVIDOR CON CACHÉ ACOTADA Y FUENTES ABIERTAS DIRECTAS
 * (src/server/titanSearchService.ts)
 *
 * Consulta únicamente fuentes abiertas directas por HTTP desde el servidor
 * (100% gratuitas, sin API keys ni servicios de pago):
 *   1) Wikipedia API abierta (`es.wikipedia.org` / `en.wikipedia.org` + REST summary).
 *   2) Wikidata API abierta (`www.wikidata.org/w/api.php`) para entidades y hechos estructurados.
 *   3) Google News RSS (`news.google.com/rss/search`) y Bing News RSS (`bing.com/news/search`).
 *   4) DBpedia Lookup (`lookup.dbpedia.org/api/search`) como grafo de conocimiento abierto.
 *   5) DuckDuckGo Instant Answer (`api.duckduckgo.com`) y consulta directa HTML/Lite.
 *   6) Lector web abierto `https://r.jina.ai/<url>` sobre URLs públicas legibles.
 *   7) Fuentes abiertas temáticas públicas cuando aplique
 *      (OpenAlex, Crossref, GitHub, Hacker News, RestCountries y Open-Meteo).
 *
 * Persiste resultados combinados en caché local acotada (`.titan-lab/search-cache.json`)
 * con TTL corto y marca explícita de origen (`live-web`, `cache` u `offline-fallback`).
 */

export interface TitanProviderDiagnostic {
  providerId: string;
  status: 'ok' | 'empty' | 'blocked' | 'timeout' | 'error';
  latencyMs: number;
  detail?: string;
}

export interface TitanExternalSearchPayload {
  summary: string;
  sources: TitanSearchSource[];
  evidence?: TitanSearchEvidenceItem[];
  provider?: 'live-web' | 'custom' | 'external-grounded';
  providersUsed?: string[];
  providerDiagnostics?: TitanProviderDiagnostic[];
}

export interface TitanSearchServiceOptions {
  maxEntries?: number;
  defaultTtlMs?: number;
  currentAffairsTtlMs?: number;
  defaultTimeoutMs?: number;
  storageFilePath?: string | null;
  enablePersistence?: boolean;
  externalSearcher?: (
    query: string,
    options: { timeoutMs: number }
  ) => Promise<TitanExternalSearchPayload>;
}

interface CacheEntryRecord {
  normalizedKey: string;
  query: string;
  summary: string;
  sources: TitanSearchSource[];
  evidence: TitanSearchEvidenceItem[];
  provider: 'live-web' | 'custom' | 'external-grounded';
  providersUsed?: string[];
  fetchedAtMs: number;
  expiresAtMs: number;
  ttlMs: number;
}

interface PersistedSearchCacheFile {
  version: 1;
  updatedAt?: string;
  entries: CacheEntryRecord[];
}

interface SourceContribution {
  providerId: string;
  summary: string;
  sources: TitanSearchSource[];
}

const DEFAULT_MAX_CACHE_ENTRIES = 64;
const DEFAULT_SEARCH_TTL_MS = 20 * 60 * 1000; // 20 minutos
const DEFAULT_CURRENT_AFFAIRS_TTL_MS = 10 * 60 * 1000; // 10 minutos para actualidad
const DEFAULT_SEARCH_TIMEOUT_MS = 1400; // 1.4s timeout ágil por fuente abierta
const HARD_GLOBAL_SEARCH_CAP_MS = 3200; // Tope estricto global para evitar bloqueos de espera
const SERVER_USER_AGENT =
  'TitanAssistant/1.0 (OpenHttpLiveSearch/1.0; +https://example.org/titan; mailto:titan-search@example.org)';

function sanitizeSearchText(raw: string, maxLen = 400): string {
  return raw
    .replace(/\b(?:src|examples)\/[a-zA-Z0-9_./-]+\b/gi, '[recurso]')
    .replace(/\b(?:\.titan-memory|\.titan-lab|\.titan-bridge|\.chat-memory|titan-lab)\b/gi, '[almacen]')
    .replace(/(?:\/(?:app|tmp|var|etc|home|Users|usr|opt)\/[^\s"'`]+|[A-Za-z]:\\[^\s"'`]+)/g, '[ruta]')
    .replace(/\b(?:GEMINI_API_KEY|TITAN_BRIDGE_TOKEN|process\.env|\.env)\b/gi, '[reservado]')
    .replace(/\)(?=[A-Za-zÁÉÍÓÚÜÑáéíóúüñ])/g, ') ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeSummaryText(raw: string, maxLen = 400): string {
  const cleaned = sanitizeSearchText(stripEncyclopedicBreadcrumbs(raw), maxLen + 40);
  if (cleaned.length <= maxLen) return cleaned;
  const trimmed = cleaned.slice(0, maxLen).replace(/\s+\S*$/, '').trim();
  return trimmed || cleaned.slice(0, maxLen).trim();
}

function ensureSentenceEnd(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSafeExternalHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    if (
      host === '0.0.0.0' ||
      host === '127.0.0.1' ||
      host.startsWith('127.') ||
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function normalizeSearchQueryKey(query: string): string {
  return query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

export function isCurrentAffairsQuery(query: string): boolean {
  const norm = normalizeSearchQueryKey(query);
  return /\b(hoy|actual|actualmente|ahora|reciente|recientes|noticia|noticias|ultimo|ultima|ultimos|ultimas|2025|2026|2027|presidente|presidenta|primer ministro|precio|cotizacion|dolar|clima|tiempo|temperatura|version|vigente|quien es|quien gano|elecciones|a que se dedica|que cargo tiene|que cargo ocupa|que hace ahora|y ahora que hace|que esta haciendo)\b/.test(
    norm
  );
}

function isCurrentActivityQuery(query: string): boolean {
  const norm = normalizeSearchQueryKey(query);
  return /\b(y ahora que hace|ahora que hace|que hace ahora|que esta haciendo|a que se dedica|que cargo tiene|que cargo ocupa|que hace actualmente)\b/.test(
    norm
  );
}

function asksEntertainmentOrMediaQuery(rawQuery: string): boolean {
  const norm = normalizeSearchQueryKey(rawQuery);
  return /\b(banda|grupo musical|musica|album|disco|cancion|pelicula|cine|film|serie|telenovela|novela|libro|videojuego|actor|actriz|cantante)\b/.test(
    norm
  );
}

function deriveSingularSpanishNoun(term: string): string {
  const clean = term.trim();
  if (!clean || clean.includes(' ')) return clean;
  const lower = clean.toLowerCase();
  if (lower.endsWith('ces') && clean.length >= 5) {
    return `${clean.slice(0, -3)}z`;
  }
  if (lower.endsWith('es') && clean.length >= 5 && !/(?:es|is|os|us)$/i.test(clean.slice(0, -2))) {
    return clean.slice(0, -2);
  }
  if (lower.endsWith('s') && !lower.endsWith('ss') && clean.length >= 4) {
    return clean.slice(0, -1);
  }
  return clean;
}

function inferTemporalTag(
  text: string,
  currentYear = new Date().getUTCFullYear()
): TitanSearchEvidenceItem['temporalTag'] {
  const norm = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const recentYearsRe = new RegExp(`\\b(${currentYear}|${currentYear - 1})\\b`);
  if (
    recentYearsRe.test(norm) ||
    /\b(actual|actualmente|hoy|reciente|vigente|ultimo|ultima|en curso|en el cargo desde|toma de posesion|asumio el cargo|pronostico|temperatura actual)\b/.test(
      norm
    )
  ) {
    return 'reciente';
  }
  if (
    /\b(?:hasta|entre\s+20\d\d\s+y|periodo)\s+(?:19\d\d|20[0-1]\d|202[0-4])\b/.test(norm) ||
    /\b(?:fue\s+(?:senador|senadora|alcalde|alcaldesa|ministro|ministra|candidato|candidata|presidente|presidenta))\b/.test(
      norm
    )
  ) {
    return 'historico';
  }
  if (/\b(202[0-9]|vigencia|oficial|constitucion|norma|mandato|wikidata|capital|poblacion)\b/.test(norm)) {
    return 'vigente';
  }
  if (/\b(1[0-9]{3}|200[0-9]|201[0-9]|siglo|historia|historico)\b/.test(norm)) {
    return 'historico';
  }
  return 'sin-fecha';
}

export function buildEvidenceItems(
  summary: string,
  sources: TitanSearchSource[],
  verifiedByExternal: boolean
): TitanSearchEvidenceItem[] {
  const currentYear = new Date().getUTCFullYear();
  const sentences = summary
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => sanitizeSummaryText(s, 260))
    .filter((s) => s.length >= 12)
    .slice(0, 6);

  if (sentences.length === 0) {
    return [
      {
        id: 'ev-1',
        statement: sanitizeSummaryText(summary || 'Sin evidencia externa confirmada.', 260),
        sourceUri: sources[0]?.uri,
        sourceTitle: sources[0]?.title,
        temporalTag: inferTemporalTag(summary, currentYear),
        verified: verifiedByExternal && sources.length > 0,
      },
    ];
  }

  return sentences.map((sentence, idx) => {
    const matchedSource = sources[idx % Math.max(1, sources.length)];
    return {
      id: `ev-${idx + 1}`,
      statement: sentence,
      ...(matchedSource ? { sourceUri: matchedSource.uri, sourceTitle: matchedSource.title } : {}),
      temporalTag: inferTemporalTag(sentence, currentYear),
      verified: verifiedByExternal && Boolean(matchedSource?.uri),
    };
  });
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': SERVER_USER_AGENT,
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) return null;
    const rawBody = await res.text();
    if (!rawBody || !rawBody.trim()) return null;
    try {
      return JSON.parse(rawBody) as T;
    } catch {
      return null;
    }
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithStatusTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ status: number; ok: boolean; text: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': SERVER_USER_AGENT,
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    return { status: res.status, ok: res.ok, text };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<string | null> {
  const res = await fetchTextWithStatusTimeout(url, init, timeoutMs);
  if (!res || !res.ok || res.status === 202) return null;
  return res.text;
}

const SEARCH_STOPWORDS = new Set([
  'que', 'quien', 'quienes', 'cual', 'cuales', 'como', 'cuando', 'donde', 'cuanto', 'cuanta',
  'esto', 'eso', 'aquello', 'este', 'esta', 'estos', 'estas', 'ese', 'esa', 'esos', 'esas',
  'algo', 'nada', 'todo', 'todos', 'todas', 'aqui', 'alla', 'por', 'para', 'con', 'sin',
  'sobre', 'entre', 'hacia', 'desde', 'hasta', 'del', 'los', 'las', 'una', 'uno', 'unos',
  'unas', 'pero', 'porque', 'favor', 'hola', 'gracias', 'dime', 'explica', 'actualmente',
  'hoy', 'ahora', 'ser', 'son', 'fue', 'era', 'eran', 'eres', 'somos', 'sea', 'sean', 'sido',
  'estar', 'estan', 'estuvo', 'tiene', 'tienen', 'puede', 'pueden', 'muy', 'mas',
  'hace', 'hacen', 'haciendo', 'hacer', 'dedica', 'ocupa', 'cargo', 'viven', 'comen', 'habitan',
  'funciona', 'funcionan', 'sirve', 'sirven', 'man', 'tipo', 'tipa', 'senor', 'senora',
  'busca', 'buscalo', 'buscala', 'buscame', 'buscar', 'investiga', 'investigalo', 'investigar',
  'averigua', 'averigualo', 'averiguar', 'verifica', 'verificalo', 'verificar', 'confirma',
  'confirmalo', 'confirmar', 'comprueba', 'comprobalo', 'revisa', 'indaga', 'seguro', 'segura',
  'cierto', 'verdad', 'serio', 'actual', 'vigente', 'puedes', 'podrias', 'quiero', 'necesito',
  'deep', 'research', 'deepsearch', 'internet', 'web', 'fuentes',
]);

function extractQueryKeywords(rawQuery: string): string[] {
  return normalizeSearchQueryKey(rawQuery)
    .split(' ')
    .filter((token) => token.length >= 3 && !SEARCH_STOPWORDS.has(token));
}

function hasMeaningfulSearchSubject(rawQuery: string): boolean {
  const keywords = extractQueryKeywords(rawQuery);
  return keywords.length > 0;
}

const NON_DESCRIPTIVE_MEDIA_RE =
  /\b(banda de|grupo musical|grupo de rock|album de|album discografico|trabajo discografico|disco de|videoclip|videoclips|cancion de|sencillo de|pelicula|film|serie de television|telenovela|cortometraje|videojuego de|club deportivo|club de futbol|cantautor|rapero)\b/;

function isDisambiguationOrDictionaryStub(text: string): boolean {
  const norm = normalizeSearchQueryKey(text);
  return (
    /\b(puede referirse a|pagina de desambiguacion|may refer to|pronombre demostrativo|es un pronombre|es una interjeccion|es un adverbio|es una preposicion|es una conjuncion|articulos en wikipedia|articulo de wikinoticias|wikinews article|articulo de wikipedia|elemento de wikimedia)\b/.test(
      norm
    )
  );
}

const MULTI_WORD_ENTITY_ALIASES: Array<[RegExp, string[]]> = [
  [/\b(?:estados unidos|ee\.?\s*uu\.?|usa)\b/, ['estados unidos', 'united states', 'estadounidense', 'ee uu', 'eeuu', 'u s ']],
  [/\breino unido\b/, ['reino unido', 'united kingdom', 'britanico', 'britanica']],
  [/\bcosta rica\b/, ['costa rica', 'costarricense']],
  [/\bcorea del sur\b/, ['corea del sur', 'south korea', 'surcorea']],
  [/\bcorea del norte\b/, ['corea del norte', 'north korea', 'norcorea']],
  [/\bpaises bajos\b/, ['paises bajos', 'netherlands', 'holanda']],
  [/\bnueva zelanda\b/, ['nueva zelanda', 'new zealand']],
  [/\bel salvador\b/, ['el salvador', 'salvadoreno']],
];

const KEYWORD_SYNONYM_MAP: Record<string, string[]> = {
  brasil: ['brasil', 'brazil', 'brasileno', 'brasilena'],
  brazil: ['brasil', 'brazil'],
  espana: ['espana', 'spain', 'espanol', 'espanola'],
  francia: ['francia', 'france', 'frances', 'francesa'],
  alemania: ['alemania', 'germany', 'aleman', 'alemana'],
  italia: ['italia', 'italy', 'italiano', 'italiana'],
  japon: ['japon', 'japan', 'japones', 'japonesa'],
  mexico: ['mexico', 'mexicano', 'mexicana'],
  colombia: ['colombia', 'colombiano', 'colombiana'],
  argentina: ['argentina', 'argentino'],
  presidente: ['presidente', 'presidenta', 'president', 'mandatario', 'mandataria', 'jefe de estado', 'jefe de gobierno', 'presidencia'],
  presidenta: ['presidente', 'presidenta', 'president', 'mandatario', 'mandataria', 'jefe de estado', 'jefe de gobierno', 'presidencia'],
  energia: ['energia', 'energy'],
  geotermica: ['geotermica', 'geothermal'],
  fotosintesis: ['fotosintesis', 'photosynthesis'],
  inteligencia: ['inteligencia', 'intelligence'],
  cuantica: ['cuantica', 'quantum'],
  climatico: ['climatico', 'climatica', 'climate'],
};

function matchesKeywordOrSynonym(normCandidate: string, kw: string): boolean {
  if (normCandidate.includes(kw)) return true;
  const syns = KEYWORD_SYNONYM_MAP[kw];
  if (syns && syns.some((s) => normCandidate.includes(s))) {
    return true;
  }
  if (kw.length >= 4 && kw.endsWith('s') && !kw.endsWith('ss')) {
    const stems: string[] = [];
    if (kw.endsWith('ces') && kw.length >= 5) {
      stems.push(`${kw.slice(0, -3)}z`);
    }
    if (kw.endsWith('es') && kw.length >= 5) {
      stems.push(kw.slice(0, -2));
    }
    stems.push(kw.slice(0, -1));
    if (stems.some((st) => st.length >= 3 && normCandidate.includes(st))) {
      return true;
    }
  }
  return false;
}

function isRelevantSearchCandidate(
  rawQuery: string,
  keywords: string[],
  candidateText: string
): boolean {
  if (keywords.length === 0) return false;
  if (isOffTopicSearchSnippet(rawQuery, candidateText)) return false;

  const normQuery = normalizeSearchQueryKey(rawQuery);
  const normCandidate = normalizeSearchQueryKey(candidateText);
  if (!normCandidate) return false;

  for (const [entityPattern, aliases] of MULTI_WORD_ENTITY_ALIASES) {
    if (entityPattern.test(normQuery)) {
      if (!aliases.some((alias) => normCandidate.includes(alias))) {
        return false;
      }
    }
  }

  // Para consultas de 2 o más términos clave, exigir al menos 2 coincidencias (evita drift por una sola palabra),
  // salvo cuando la consulta pregunta por un nombre propio de 2 palabras (p. ej. "Gustavo Petro") y un titular periodístico cita el apellido ("Petro...").
  const effectiveKeywords = keywords.filter((kw) => kw !== 'estados' && kw !== 'unidos');
  const targetList = effectiveKeywords.length > 0 ? effectiveKeywords : keywords;
  const matchedCount = targetList.filter((kw) => matchesKeywordOrSynonym(normCandidate, kw)).length;
  const minRequired = targetList.length >= 2 ? 2 : 1;
  if (matchedCount >= minRequired) {
    return true;
  }

  const rawEntity = extractEntityFromTopic(rawQuery);
  if (rawEntity) {
    const entityWords = rawEntity.split(/\s+/).filter(Boolean);
    if (
      entityWords.length === 2 &&
      /^[A-ZÁÉÍÓÚÜÑ]/.test(entityWords[0]) &&
      /^[A-ZÁÉÍÓÚÜÑ]/.test(entityWords[1])
    ) {
      const firstNorm = normalizeSearchQueryKey(entityWords[0]);
      const lastNorm = normalizeSearchQueryKey(entityWords[1]);
      if (lastNorm.length >= 4 && normCandidate.includes(lastNorm)) {
        const differentFirstNameBeforeLast = new RegExp(
          `\\b(?!${firstNorm}\\b|de\\b|del\\b|don\\b|san\\b|presidente\\b|expresidente\\b|senador\\b|ministro\\b|candidato\\b)[a-z]{3,}\\s+${lastNorm}\\b`
        );
        if (!differentFirstNameBeforeLast.test(normCandidate)) {
          return true;
        }
      }
    }
  }
  return false;
}

function buildSearchCoreTerms(rawQuery: string): string {
  const cleaned = rawQuery
    .replace(/[¿?¡!"'()]+/g, ' ')
    .replace(
      /\b(a ver|por favor|porfa|en internet|en la web|en deep research|deep research|deepsearch|busca|búscalo|buscalo|búscala|buscala|búscame|buscame|buscar|investiga|investígalo|investigalo|investigar|averigua|averígualo|averigualo|averiguar|verifica|verifícalo|verificalo|verificar|confirma|confírmalo|confirmalo|confirmar|comprueba|compruébalo|comprobalo|revisa|indaga|dime|cuéntame|cuentame|explícame|explicame|quién es el|quien es el|quién es la|quien es la|quién es|quien es|quién fue el|quien fue el|quién fue|quien fue|cuál es el|cual es el|cuál es la|cual es la|cuál es|cual es|qué son|que son|qué es|que es|cómo está|como esta|cómo son|como son|cómo es|como es|cómo funcionan|como funcionan|cómo funciona|como funciona|cómo viven|como viven|y ahora qué hace|ahora qué hace|qué hace ahora|qué está haciendo|que esta haciendo|qué hace|que hace|a qué se dedica|a que se dedica|qué cargo tiene|que cargo tiene|qué cargo ocupa|que cargo ocupa|el man|la man|ese man|este man|el tipo|la tipa|actualmente|hoy en día|hoy en dia|actual|vigente|hoy|ahora|reciente|recientes)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:y\s+)?(?:sobre|de|del|el|la|los|las|un|una)\s+/i, '')
    .trim();
  if (!hasMeaningfulSearchSubject(cleaned || rawQuery)) {
    return '';
  }
  return cleaned.length >= 3 ? cleaned : rawQuery.replace(/[¿?¡!]+/g, ' ').trim();
}

/* ========================================================================== */
/* 1. WIKIPEDIA API ABIERTA (ES + EN)                                         */
/* ========================================================================== */

interface WikipediaSearchApiResponse {
  query?: {
    search?: Array<{
      pageid?: number;
      title?: string;
      snippet?: string;
      timestamp?: string;
    }>;
  };
}

interface WikipediaPagesApiResponse {
  query?: {
    pages?: Record<
      string,
      {
        pageid?: number;
        title?: string;
        extract?: string;
        fullurl?: string;
        touched?: string;
      }
    >;
  };
}

function isOfficeHolderQuestion(rawQuery: string): boolean {
  const norm = normalizeSearchQueryKey(rawQuery);
  return /\b(quien es|quien gobierna|quien ocupa)\b/.test(norm) &&
    /\b(presidente|presidenta|primer ministro|primera ministra|alcalde|alcaldesa|gobernador|gobernadora|mandatario|mandataria|jefe de estado|canciller|rey|reina|papa)\b/.test(
      norm
    );
}

function isPureOfficeDefinitionExtract(extract: string): boolean {
  const norm = normalizeSearchQueryKey(extract);
  const looksLikeInstitutionalDef =
    /\b(es el jefe de estado|es el o la jefe de estado|es el maximo representante|cargo de presidente|es el titular del poder ejecutivo|se elige cada|sufragio directo|articulo \d+ de la constitucion)\b/.test(
      norm
    );
  const namesActualHolder =
    /\b(actualmente es|en el cargo desde|asumio el cargo|tomo posesion|el titular actual es|gobernante actual es)\b/.test(
      norm
    );
  return looksLikeInstitutionalDef && !namesActualHolder;
}

function scoreWikipediaHitRelevance(
  hitTitle: string,
  hitSnippet: string,
  srTerm: string,
  asksOfficeHolder: boolean,
  asksMedia = true
): number {
  const normTitle = normalizeSearchQueryKey(hitTitle);
  const normSnippet = normalizeSearchQueryKey(hitSnippet);
  const normTerm = normalizeSearchQueryKey(srTerm);
  let score = 0;

  if (normTitle === normTerm) score += 25;
  if (normTitle.includes(normTerm)) score += 12;

  if (!asksMedia && NON_DESCRIPTIVE_MEDIA_RE.test(`${normTitle} ${normSnippet}`)) {
    score -= 35;
  }

  if (asksOfficeHolder) {
    if (/^(presidente|presidenta|primer ministro|primera ministra|president|prime minister)\b/.test(normTitle)) {
      score += 18;
    }
    if (
      /\b(estados unidos del brasil|imperio del|reino de|dinastia|siglo xviii|siglo xix|partido|progresistas|elecciones de 201|elecciones de 200|anexo:)\b/.test(
        `${normTitle} ${normSnippet}`
      )
    ) {
      score -= 30;
    }
    if (/\b(presidente del partido|en 201\d|fue una republica|1889|1968|1930)\b/.test(normSnippet)) {
      score -= 22;
    }
  }

  return score;
}

export async function fetchWikipediaTitleSummary(
  lang: 'es' | 'en',
  title: string,
  timeoutMs = 1000
): Promise<SourceContribution | null> {
  const cleanTitle = title.trim();
  if (!cleanTitle) return null;
  const slug = encodeURIComponent(cleanTitle.replace(/\s+/g, '_'));
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${slug}`;
  const data = await fetchJsonWithTimeout<{
    type?: string;
    title?: string;
    extract?: string;
    timestamp?: string;
    content_urls?: { desktop?: { page?: string } };
  }>(url, { headers: { Accept: 'application/json' } }, Math.min(Math.max(timeoutMs, 1100), 1750));

  if (!data || data.type === 'disambiguation' || !data.extract) return null;
  const cleanExtract = sanitizeSummaryText(data.extract, 340);
  if (!cleanExtract || isDisambiguationOrDictionaryStub(`${data.title ?? ''} ${cleanExtract}`)) {
    return null;
  }
  const pageUrl =
    data.content_urls?.desktop?.page && isSafeExternalHttpUrl(data.content_urls.desktop.page)
      ? data.content_urls.desktop.page
      : `https://${lang}.wikipedia.org/wiki/${slug}`;

  return {
    providerId: `wikipedia-${lang}`,
    summary: ensureSentenceEnd(cleanExtract),
    sources: [
      {
        title: sanitizeSearchText(`Wikipedia (${lang.toUpperCase()}): ${data.title || cleanTitle}`, 120),
        uri: pageUrl,
        snippet: cleanExtract,
        publishedAt: typeof data.timestamp === 'string' ? data.timestamp : undefined,
        reliability: 'alta',
      },
    ],
  };
}

export async function fetchWikipediaLangLive(
  lang: 'es' | 'en',
  query: string,
  timeoutMs = DEFAULT_SEARCH_TIMEOUT_MS
): Promise<SourceContribution | null> {
  const srTerm = buildSearchCoreTerms(query);
  if (!srTerm) return null;
  const keywords = extractQueryKeywords(srTerm);
  if (keywords.length === 0) return null;
  const asksOfficeHolder = isOfficeHolderQuestion(query);
  const isDescriptive = isDescriptiveWorldQuestion(query);
  const asksMedia = asksEntertainmentOrMediaQuery(query);
  const hopTimeout = Math.min(timeoutMs, 1200);

  if (isDescriptive && !asksMedia && srTerm.split(/\s+/).length <= 2) {
    const singularTerm = deriveSingularSpanishNoun(srTerm);
    const capitalizedSingular =
      singularTerm.charAt(0).toUpperCase() + singularTerm.slice(1);
    const exactSummary = await fetchWikipediaTitleSummary(
      lang,
      capitalizedSingular,
      Math.min(Math.max(timeoutMs, 1450), 1700)
    );
    if (
      exactSummary &&
      !NON_DESCRIPTIVE_MEDIA_RE.test(normalizeSearchQueryKey(exactSummary.summary))
    ) {
      return exactSummary;
    }
  }

  const baseApi = `https://${lang}.wikipedia.org/w/api.php`;
  const searchUrl =
    `${baseApi}?action=query&list=search` +
    `&srsearch=${encodeURIComponent(srTerm)}&srlimit=${asksOfficeHolder ? 6 : 4}&format=json&utf8=1`;

  const searchJson = await fetchJsonWithTimeout<WikipediaSearchApiResponse>(
    searchUrl,
    { headers: { Accept: 'application/json' } },
    hopTimeout
  );
  if (!searchJson) return null;

  const searchHits = (searchJson?.query?.search ?? [])
    .filter((hit) => {
      const titleAndSnippet = `${hit.title ?? ''} ${decodeHtmlEntities(hit.snippet ?? '')}`;
      if (isDescriptive && !asksMedia && NON_DESCRIPTIVE_MEDIA_RE.test(normalizeSearchQueryKey(titleAndSnippet))) {
        return false;
      }
      return (
        !isDisambiguationOrDictionaryStub(titleAndSnippet) &&
        isRelevantSearchCandidate(query, keywords, titleAndSnippet)
      );
    })
    .map((hit) => ({
      hit,
      score: scoreWikipediaHitRelevance(
        hit.title ?? '',
        decodeHtmlEntities(hit.snippet ?? ''),
        srTerm,
        asksOfficeHolder,
        asksMedia
      ),
    }))
    .filter((entry) => (!asksOfficeHolder && !(isDescriptive && !asksMedia)) || entry.score > -18)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.hit);

  if (!Array.isArray(searchHits) || searchHits.length === 0) return null;

  const pageIds = searchHits
    .map((item) => item.pageid)
    .filter((id): id is number => typeof id === 'number' && id > 0)
    .slice(0, asksOfficeHolder ? 3 : 2);

  const sources: TitanSearchSource[] = [];
  const snippets: string[] = [];

  if (pageIds.length > 0) {
    const extractUrl =
      `${baseApi}?action=query&prop=extracts|info` +
      `&exintro=1&explaintext=1&exsentences=4&inprop=url&pageids=${pageIds.join('|')}&format=json&utf8=1`;
    const pagesJson = await fetchJsonWithTimeout<WikipediaPagesApiResponse>(
      extractUrl,
      { headers: { Accept: 'application/json' } },
      hopTimeout
    );
    if (pagesJson) {
      const pagesMap = pagesJson?.query?.pages ?? {};
      for (const pageId of pageIds) {
        const page = pagesMap[String(pageId)];
        if (!page || typeof page.title !== 'string') continue;
        const candidateUrl =
          typeof page.fullurl === 'string' && isSafeExternalHttpUrl(page.fullurl)
            ? page.fullurl
            : `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/\s+/g, '_'))}`;
        const cleanExtract = sanitizeSummaryText(page.extract ?? '', 360);
        if (!cleanExtract) continue;
        if (
          isDisambiguationOrDictionaryStub(`${page.title} ${cleanExtract}`) ||
          !isRelevantSearchCandidate(query, keywords, `${page.title} ${cleanExtract}`)
        ) {
          continue;
        }
        if (
          isDescriptive &&
          !asksMedia &&
          NON_DESCRIPTIVE_MEDIA_RE.test(normalizeSearchQueryKey(`${page.title} ${cleanExtract}`))
        ) {
          continue;
        }
        if (asksOfficeHolder && isPureOfficeDefinitionExtract(cleanExtract)) {
          continue;
        }
        if (
          asksOfficeHolder &&
          scoreWikipediaHitRelevance(page.title, cleanExtract, srTerm, true, asksMedia) <= -15
        ) {
          continue;
        }
        sources.push({
          title: sanitizeSearchText(`Wikipedia (${lang.toUpperCase()}): ${page.title}`, 120),
          uri: candidateUrl,
          snippet: cleanExtract,
          publishedAt: typeof page.touched === 'string' ? page.touched : undefined,
          reliability: 'alta',
        });
        snippets.push(ensureSentenceEnd(cleanExtract));
      }
    }
  }

  if (snippets.length === 0) {
    for (const hit of searchHits.slice(0, 2)) {
      if (!hit.title) continue;
      const uri = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/\s+/g, '_'))}`;
      const cleanSnippet = sanitizeSummaryText(decodeHtmlEntities(hit.snippet ?? ''), 240);
      if (!cleanSnippet || isDisambiguationOrDictionaryStub(`${hit.title} ${cleanSnippet}`)) continue;
      if (!isRelevantSearchCandidate(query, keywords, `${hit.title} ${cleanSnippet}`)) continue;
      if (asksOfficeHolder && isPureOfficeDefinitionExtract(cleanSnippet)) continue;
      sources.push({
        title: sanitizeSearchText(`Wikipedia (${lang.toUpperCase()}): ${hit.title}`, 120),
        uri,
        snippet: cleanSnippet,
        publishedAt: typeof hit.timestamp === 'string' ? hit.timestamp : undefined,
        reliability: 'alta',
      });
      snippets.push(ensureSentenceEnd(cleanSnippet));
    }
  }

  if (sources.length === 0 || snippets.length === 0) return null;
  return {
    providerId: `wikipedia-${lang}`,
    summary: sanitizeSummaryText(snippets.join(' '), 700),
    sources,
  };
}

/* ========================================================================== */
/* 2. WIKIDATA API ABIERTA (ENTIDADES Y DATOS ESTRUCTURADOS)                  */
/* ========================================================================== */

interface WikidataSearchResponse {
  search?: Array<{
    id?: string;
    label?: string;
    description?: string;
    concepturi?: string;
  }>;
}

interface WikidataClaimSnak {
  rank?: 'preferred' | 'normal' | 'deprecated';
  mainsnak?: {
    datavalue?: {
      type?: string;
      value?: unknown;
    };
  };
  qualifiers?: Record<string, unknown[]>;
}

interface WikidataEntitiesResponse {
  entities?: Record<
    string,
    {
      id?: string;
      labels?: Record<string, { value?: string }>;
      descriptions?: Record<string, { value?: string }>;
      claims?: Record<string, WikidataClaimSnak[]>;
    }
  >;
}

function extractWikidataClaimValue(snak?: WikidataClaimSnak): string | null {
  const dv = snak?.mainsnak?.datavalue;
  if (!dv) return null;
  if (dv.type === 'string' && typeof dv.value === 'string') {
    return dv.value;
  }
  if (dv.type === 'time' && dv.value && typeof dv.value === 'object') {
    const t = (dv.value as { time?: string }).time;
    if (typeof t === 'string') {
      const m = t.match(/^[+-]?(\d{4})-(\d{2})-(\d{2})/);
      if (m) return m[2] === '00' ? m[1] : `${m[1]}-${m[2]}-${m[3]}`;
    }
  }
  if (dv.type === 'quantity' && dv.value && typeof dv.value === 'object') {
    const amount = (dv.value as { amount?: string }).amount;
    if (typeof amount === 'string') {
      const num = Number(amount.replace(/^\+/, ''));
      if (Number.isFinite(num)) return num.toLocaleString('es-ES');
    }
  }
  if (dv.type === 'wikibase-entityid' && dv.value && typeof dv.value === 'object') {
    const id = (dv.value as { id?: string }).id;
    return typeof id === 'string' ? id : null;
  }
  return null;
}

function extractWikidataTimeQualifier(
  snak?: WikidataClaimSnak,
  propId = 'P580'
): string | null {
  const quals = snak?.qualifiers?.[propId] as
    | Array<{ datavalue?: { type?: string; value?: { time?: string } } }>
    | undefined;
  if (!Array.isArray(quals) || quals.length === 0) return null;
  const rawTime = quals[0]?.datavalue?.value?.time;
  if (typeof rawTime !== 'string') return null;
  const m = rawTime.match(/^[+-]?(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return m[2] === '00' ? m[1] : `${m[1]}-${m[2]}-${m[3] === '00' ? '01' : m[3]}`;
}

function pickCurrentWikidataClaim(
  claimsList?: WikidataClaimSnak[],
  isMutableOfficeProp = false
): WikidataClaimSnak | undefined {
  if (!Array.isArray(claimsList) || claimsList.length === 0) return undefined;
  const active = claimsList.filter(
    (c) =>
      c.rank !== 'deprecated' &&
      !(Array.isArray(c.qualifiers?.P582) && c.qualifiers.P582.length > 0)
  );
  if (active.length === 0) return undefined;
  const preferred = active.find((c) => c.rank === 'preferred');
  if (preferred) return preferred;
  if (isMutableOfficeProp && active.length > 1) {
    // Si todos los candidatos activos tienen fecha de inicio P580, elegir el único inicio más reciente dentro de los últimos 12 años
    const withStartDates = active.map((c) => ({
      claim: c,
      start: extractWikidataTimeQualifier(c, 'P580'),
    }));
    if (withStartDates.every((item) => typeof item.start === 'string')) {
      const sorted = [...withStartDates].sort((a, b) => b.start!.localeCompare(a.start!));
      const latestYear = Number.parseInt(sorted[0].start!.slice(0, 4), 10);
      const minAcceptableYear = new Date().getUTCFullYear() - 12;
      if (
        Number.isFinite(latestYear) &&
        latestYear >= minAcceptableYear &&
        sorted[0].start !== sorted[1].start
      ) {
        return sorted[0].claim;
      }
    }
    // Múltiples titulares históricos ambiguos sin rango 'preferred' -> evitar devolver un mandatario vencido
    return undefined;
  }
  return active[0];
}

export async function fetchWikidataLive(
  query: string,
  timeoutMs = DEFAULT_SEARCH_TIMEOUT_MS
): Promise<SourceContribution | null> {
  const srTerm = buildSearchCoreTerms(query);
  if (!srTerm) return null;
  const keywords = extractQueryKeywords(srTerm);
  if (keywords.length === 0) return null;
  const hopTimeout = Math.min(timeoutMs, 1100);

  async function searchEntities(term: string) {
    const searchUrl =
      `https://www.wikidata.org/w/api.php?action=wbsearchentities` +
      `&search=${encodeURIComponent(term)}&language=es&uselang=es&limit=3&format=json`;
    const searchJson = await fetchJsonWithTimeout<WikidataSearchResponse>(
      searchUrl,
      { headers: { Accept: 'application/json' } },
      hopTimeout
    );
    if (!searchJson) return [];
    return (searchJson?.search ?? []).filter(
      (h) =>
        typeof h?.id === 'string' &&
        h.id.startsWith('Q') &&
        !isDisambiguationOrDictionaryStub(`${h.label ?? ''} ${h.description ?? ''}`) &&
        !isOffTopicSearchSnippet(query, `${h.label ?? ''} ${h.description ?? ''}`) &&
        keywords.some((kw) => matchesKeywordOrSynonym(normalizeSearchQueryKey(`${h.label ?? ''} ${h.description ?? ''}`), kw))
    );
  }

  // Si pregunta por un cargo de una entidad/país ("presidente actual de Colombia"), prioriza buscar la entidad ("Colombia") directamente
  const entityTokens = srTerm
    .replace(
      /\b(de|la|el|los|las|y|o|del|en|para|sobre|con|su|sus|capital|poblacion|presidente|presidenta|primer|primera|ministro|ministra|alcalde|alcaldesa|gobernador|gobernadora|mandatario|mandataria|jefe|estado|gobierno|canciller|actual|actualmente|vigente|hoy|ahora|nuevo|nueva|clima|historia)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length >= 4);
  const directEntityCandidate = entityTokens.slice(-2).join(' ') || entityTokens[0] || '';
  const searchTarget =
    isOfficeHolderQuestion(query) && directEntityCandidate ? directEntityCandidate : srTerm;

  const isDescriptive = isDescriptiveWorldQuestion(query);
  const asksMedia = asksEntertainmentOrMediaQuery(query);
  const singularCandidate = deriveSingularSpanishNoun(searchTarget);

  let hits = await searchEntities(searchTarget);
  if (isDescriptive && !asksMedia) {
    hits = hits.filter(
      (h) => !NON_DESCRIPTIVE_MEDIA_RE.test(normalizeSearchQueryKey(`${h.label ?? ''} ${h.description ?? ''}`))
    );
    if (hits.length === 0 && singularCandidate !== searchTarget) {
      hits = (await searchEntities(singularCandidate)).filter(
        (h) => !NON_DESCRIPTIVE_MEDIA_RE.test(normalizeSearchQueryKey(`${h.label ?? ''} ${h.description ?? ''}`))
      );
    }
  }
  if (hits.length === 0 && searchTarget !== srTerm) {
    hits = await searchEntities(srTerm);
  } else if (hits.length === 0 && directEntityCandidate && directEntityCandidate !== searchTarget) {
    hits = await searchEntities(directEntityCandidate);
  }
  if (hits.length === 0) return null;

  const asksOfficeHolder = isOfficeHolderQuestion(query);
  const candidateHits = asksOfficeHolder
    ? hits.filter(
        (h) =>
          !/\b(estacion|metro|municipio|departamento|provincia|club|equipo|album|pelicula|capital de la republica|distrito)\b/.test(
            normalizeSearchQueryKey(`${h.label ?? ''} ${h.description ?? ''}`)
          )
      )
    : hits;
  const effectiveHits = (candidateHits.length > 0 ? candidateHits : hits).slice(
    0,
    asksOfficeHolder ? 1 : 2
  );
  const topIds = effectiveHits.map((h) => h.id!);
  const entitiesUrl =
    `https://www.wikidata.org/w/api.php?action=wbgetentities` +
    `&ids=${topIds.join('|')}&props=labels|descriptions|claims&languages=es|en&format=json`;

  const entJson = await fetchJsonWithTimeout<WikidataEntitiesResponse>(
    entitiesUrl,
    { headers: { Accept: 'application/json' } },
    hopTimeout
  );
  const entitiesMap = entJson?.entities ?? {};

  const asksOfficialWebsite = /\b(sitio oficial|pagina oficial|web oficial|url|enlace|website)\b/.test(
    normalizeSearchQueryKey(query)
  );
  const watchedProps: Array<[string, string, boolean]> = asksOfficeHolder
    ? [
        ['P35', 'jefe de Estado', true],
        ['P6', 'jefe de Gobierno', true],
        ['P39', 'cargo', true],
      ]
    : [
        ['P35', 'jefe de Estado', true],
        ['P6', 'jefe de Gobierno', true],
        ['P36', 'capital', false],
        ['P39', 'cargo', true],
        ['P1082', 'población', false],
        ['P571', 'fundación', false],
        ...(asksOfficialWebsite ? ([['P856', 'sitio oficial', false]] as Array<[string, string, boolean]>) : []),
      ];

  const referencedQids = new Set<string>();
  for (const qid of topIds) {
    const claims = entitiesMap[qid]?.claims ?? {};
    for (const [prop, _label, isOfficeProp] of watchedProps) {
      const val = extractWikidataClaimValue(pickCurrentWikidataClaim(claims[prop], isOfficeProp));
      if (val && /^Q\d+$/.test(val)) referencedQids.add(val);
    }
  }

  const labelLookup: Record<string, string> = {};
  if (referencedQids.size > 0) {
    try {
      const refIds = Array.from(referencedQids).slice(0, 6).join('|');
      const refJson = await fetchJsonWithTimeout<WikidataEntitiesResponse>(
        `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${refIds}&props=labels&languages=es|en&format=json`,
        { headers: { Accept: 'application/json' } },
        Math.min(timeoutMs, 950)
      );
      for (const [id, ent] of Object.entries(refJson?.entities ?? {})) {
        const lbl = ent?.labels?.es?.value ?? ent?.labels?.en?.value;
        if (lbl) labelLookup[id] = lbl;
      }
    } catch {
      // Mantiene fallback limpio sin bloquear entidad principal
    }
  }

  const sources: TitanSearchSource[] = [];
  const summaryParts: string[] = [];

  for (const hit of effectiveHits) {
    const qid = hit.id!;
    const ent = entitiesMap[qid];
    const label = ent?.labels?.es?.value ?? ent?.labels?.en?.value ?? hit.label ?? qid;
    const desc = ent?.descriptions?.es?.value ?? ent?.descriptions?.en?.value ?? hit.description ?? '';

    const factSegments: string[] = [];
    let resolvedClaimCount = 0;
    if (desc) factSegments.push(desc);

    const claims = ent?.claims ?? {};
    for (const [prop, propLabel, isOfficeProp] of watchedProps) {
      const pickedClaim = pickCurrentWikidataClaim(claims[prop], isOfficeProp);
      const rawVal = extractWikidataClaimValue(pickedClaim);
      if (!rawVal) continue;
      const resolvedVal = /^Q\d+$/.test(rawVal) ? labelLookup[rawVal] : rawVal;
      if (resolvedVal) {
        resolvedClaimCount += 1;
        const startTime = isOfficeProp ? extractWikidataTimeQualifier(pickedClaim, 'P580') : null;
        factSegments.push(
          `${propLabel}: ${resolvedVal}${startTime ? ` (desde ${startTime})` : ''}`
        );
      }
    }

    // En preguntas sobre quien ocupa un cargo actual, no emitir un stub vacio de pais si Wikidata no tiene titular vigente
    if (asksOfficeHolder && resolvedClaimCount === 0) {
      continue;
    }

    const factText = sanitizeSummaryText(
      factSegments.length > 0 ? `${label}: ${factSegments.join(', ')}` : label,
      260
    );
    const uri = `https://www.wikidata.org/wiki/${encodeURIComponent(qid)}`;
    sources.push({
      title: sanitizeSearchText(`Wikidata: ${label} (${qid})`, 120),
      uri,
      snippet: factText,
      reliability: 'alta',
    });
    summaryParts.push(ensureSentenceEnd(factText));
  }

  if (sources.length === 0) return null;
  return {
    providerId: 'wikidata',
    summary: sanitizeSummaryText(summaryParts.join(' '), 550),
    sources,
  };
}

/* ========================================================================== */
/* 3. DUCKDUCKGO INSTANT ANSWER + HTML/LITE                                   */
/* ========================================================================== */

interface DuckDuckGoInstantTopic {
  Text?: string;
  FirstURL?: string;
  Topics?: DuckDuckGoInstantTopic[];
}

interface DuckDuckGoInstantResponse {
  Heading?: string;
  AbstractText?: string;
  AbstractURL?: string;
  AbstractSource?: string;
  Answer?: string;
  Definition?: string;
  DefinitionURL?: string;
  RelatedTopics?: DuckDuckGoInstantTopic[];
}

function buildDuckDuckGoEntityCandidates(query: string): string[] {
  const candidates: string[] = [];
  const core = buildSearchCoreTerms(query);
  const norm = normalizeSearchQueryKey(query);

  if (isOfficeHolderQuestion(query)) {
    for (const [esName, enName] of Object.entries(COUNTRY_NAME_MAP)) {
      const cleanEs = normalizeSearchQueryKey(esName);
      if (cleanEs && norm.includes(cleanEs)) {
        candidates.push(`President of ${enName}`);
        candidates.push(enName);
        break;
      }
    }
  } else {
    for (const [esName, enName] of Object.entries(COUNTRY_NAME_MAP)) {
      const cleanEs = normalizeSearchQueryKey(esName);
      if (cleanEs && norm.includes(cleanEs) && enName !== cleanEs) {
        candidates.push(enName);
        break;
      }
    }
  }

  if (core && !candidates.includes(core)) {
    candidates.push(core);
  }
  if (!candidates.includes(query)) {
    candidates.push(query);
  }
  return candidates.slice(0, 2);
}

export async function fetchDuckDuckGoInstantAnswer(
  query: string,
  timeoutMs = DEFAULT_SEARCH_TIMEOUT_MS
): Promise<SourceContribution | null> {
  if (!hasMeaningfulSearchSubject(query)) return null;
  const keywords = extractQueryKeywords(query);
  const candidateTerms = buildDuckDuckGoEntityCandidates(query);
  const hopTimeout = Math.min(timeoutMs, 1100);

  for (const term of candidateTerms) {
    const apiUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(term)}&format=json&no_html=1&skip_disambig=1`;
    const data = await fetchJsonWithTimeout<DuckDuckGoInstantResponse>(
      apiUrl,
      { headers: { Accept: 'application/json' } },
      hopTimeout
    );
    if (!data) continue;

    const sources: TitanSearchSource[] = [];
    const summaryParts: string[] = [];

    const abstractText = sanitizeSummaryText(data.AbstractText ?? '', 360);
    const abstractUrl =
      typeof data.AbstractURL === 'string' && isSafeExternalHttpUrl(data.AbstractURL)
        ? data.AbstractURL
        : '';
    if (
      abstractText &&
      abstractUrl &&
      !isDisambiguationOrDictionaryStub(`${data.Heading ?? ''} ${abstractText}`) &&
      isRelevantSearchCandidate(query, keywords, `${data.Heading ?? ''} ${abstractText}`)
    ) {
      const title = sanitizeSearchText(
        data.Heading ? `${data.Heading} (${data.AbstractSource || 'DuckDuckGo IA'})` : 'DuckDuckGo Instant Answer',
        120
      );
      sources.push({
        title,
        uri: abstractUrl,
        snippet: abstractText,
        reliability: 'alta',
      });
      summaryParts.push(ensureSentenceEnd(abstractText));
    }

    const directAnswer = sanitizeSearchText(data.Answer || '', 260);
    if (directAnswer && !isDisambiguationOrDictionaryStub(directAnswer)) {
      summaryParts.push(ensureSentenceEnd(directAnswer));
    }

    const flatTopics: DuckDuckGoInstantTopic[] = [];
    for (const item of data.RelatedTopics ?? []) {
      if (Array.isArray(item?.Topics)) {
        flatTopics.push(...item.Topics);
      } else if (item) {
        flatTopics.push(item);
      }
    }

    for (const topic of flatTopics) {
      if (sources.length >= 3) break;
      const url = typeof topic.FirstURL === 'string' && isSafeExternalHttpUrl(topic.FirstURL)
        ? topic.FirstURL
        : '';
      const txt = sanitizeSearchText(topic.Text ?? '', 220);
      if (!url || !txt || sources.some((s) => s.uri === url)) continue;
      if (!isRelevantSearchCandidate(query, keywords, txt)) continue;
      sources.push({
        title: sanitizeSearchText(txt.split(' - ')[0] || 'Tema relacionado', 110),
        uri: url,
        snippet: txt,
        reliability: 'media',
      });
      if (summaryParts.length < 2) {
        summaryParts.push(ensureSentenceEnd(txt));
      }
    }

    if (sources.length > 0 && summaryParts.length > 0) {
      return {
        providerId: 'duckduckgo-instant',
        summary: sanitizeSummaryText(summaryParts.join(' '), 650),
        sources,
      };
    }
  }

  return null;
}

function unwrapDuckDuckGoHref(rawHref: string): string | null {
  const decoded = decodeHtmlEntities(rawHref);
  try {
    const resolved = decoded.startsWith('//')
      ? new URL(`https:${decoded}`)
      : new URL(decoded, 'https://duckduckgo.com');
    const uddg = resolved.searchParams.get('uddg');
    const target = uddg ? decodeURIComponent(uddg) : resolved.toString();
    return isSafeExternalHttpUrl(target) ? target : null;
  } catch {
    return null;
  }
}

export function parseDuckDuckGoHtml(html: string): TitanSearchSource[] {
  const sources: TitanSearchSource[] = [];
  const seen = new Set<string>();

  // Formato html.duckduckgo.com/html/
  const resultLinkRegex =
    /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex =
    /<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/gi;

  const links: Array<{ uri: string; title: string; index: number }> = [];
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = resultLinkRegex.exec(html)) !== null && links.length < 8) {
    const uri = unwrapDuckDuckGoHref(linkMatch[1]);
    const title = sanitizeSearchText(decodeHtmlEntities(linkMatch[2]), 120);
    if (uri && title && !seen.has(uri)) {
      seen.add(uri);
      links.push({ uri, title, index: linkMatch.index });
    }
  }

  const snippets: Array<{ text: string; index: number }> = [];
  let snipMatch: RegExpExecArray | null;
  while ((snipMatch = snippetRegex.exec(html)) !== null && snippets.length < 10) {
    const text = sanitizeSearchText(decodeHtmlEntities(snipMatch[1]), 280);
    if (text) {
      snippets.push({ text, index: snipMatch.index });
    }
  }

  for (let i = 0; i < links.length && sources.length < 4; i += 1) {
    const item = links[i];
    const nextIndex = links[i + 1]?.index ?? Number.POSITIVE_INFINITY;
    const matchedSnippet = snippets.find((s) => s.index > item.index && s.index < nextIndex);
    sources.push({
      title: item.title,
      uri: item.uri,
      ...(matchedSnippet ? { snippet: matchedSnippet.text } : {}),
      reliability: item.uri.startsWith('https://') ? 'alta' : 'media',
    });
  }

  if (sources.length > 0) return sources;

  // Formato lite.duckduckgo.com/lite/
  const liteLinkRegex =
    /<a[^>]*rel="nofollow"[^>]*href="([^"]+)"[^>]*class=['"]result-link['"][^>]*>([\s\S]*?)<\/a>/gi;
  const liteSnippetRegex =
    /<td[^>]*class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi;

  const liteLinks: Array<{ uri: string; title: string }> = [];
  while ((linkMatch = liteLinkRegex.exec(html)) !== null && liteLinks.length < 6) {
    const uri = unwrapDuckDuckGoHref(linkMatch[1]);
    const title = sanitizeSearchText(decodeHtmlEntities(linkMatch[2]), 120);
    if (uri && title && !seen.has(uri)) {
      seen.add(uri);
      liteLinks.push({ uri, title });
    }
  }

  const liteSnips: string[] = [];
  while ((snipMatch = liteSnippetRegex.exec(html)) !== null && liteSnips.length < 6) {
    const text = sanitizeSearchText(decodeHtmlEntities(snipMatch[1]), 280);
    if (text) liteSnips.push(text);
  }

  for (let i = 0; i < liteLinks.length && sources.length < 4; i += 1) {
    sources.push({
      title: liteLinks[i].title,
      uri: liteLinks[i].uri,
      ...(liteSnips[i] ? { snippet: liteSnips[i] } : {}),
      reliability: liteLinks[i].uri.startsWith('https://') ? 'alta' : 'media',
    });
  }

  return sources;
}

export function isDuckDuckGoBotChallenge(status: number, html: string): boolean {
  if (status === 202 || status === 403 || status === 429) return true;
  return /\b(anomaly-modal|challenge-form|bots use duckduckgo|please complete the following challenge|if this error persists)\b/i.test(
    html
  );
}

export async function fetchDuckDuckGoLive(
  query: string,
  timeoutMs = DEFAULT_SEARCH_TIMEOUT_MS
): Promise<SourceContribution | null> {
  const cleanSearch = buildSearchCoreTerms(query) || query;
  if (!hasMeaningfulSearchSubject(cleanSearch)) return null;
  const keywords = extractQueryKeywords(cleanSearch);
  const endpoints = [
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanSearch)}&kl=wt-wt`,
    `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(cleanSearch)}`,
  ];

  const perEndpointTimeout = Math.min(timeoutMs, 1400);
  const settled = await Promise.allSettled(
    endpoints.map(async (url) => {
      const res = await fetchTextWithStatusTimeout(
        url,
        {
          headers: {
            Accept: 'text/html,application/xhtml+xml',
          },
        },
        perEndpointTimeout
      );
      if (!res) {
        throw new Error('Sin respuesta HTTP de DuckDuckGo');
      }
      if (isDuckDuckGoBotChallenge(res.status, res.text)) {
        throw new Error(`DuckDuckGo blocked-${res.status}`);
      }
      if (!res.ok || res.text.length < 200) {
        throw new Error(`Respuesta HTTP ${res.status} no útil en DuckDuckGo`);
      }

      const parsedSources = parseDuckDuckGoHtml(res.text)
        .filter(
          (s) =>
            !isDisambiguationOrDictionaryStub(`${s.title} ${s.snippet ?? ''}`) &&
            isRelevantSearchCandidate(query, keywords, `${s.title} ${s.snippet ?? ''}`)
        )
        .map((s) => ({
          ...s,
          ...(s.snippet ? { snippet: sanitizeSummaryText(s.snippet, 280) } : {}),
        }));
      if (parsedSources.length === 0) {
        throw new Error('Sin coincidencias útiles en DuckDuckGo');
      }

      const summaryParts = parsedSources
        .map((s) =>
          ensureSentenceEnd(
            s.snippet ? sanitizeSummaryText(s.snippet, 260) : sanitizeSummaryText(s.title, 120)
          )
        )
        .filter(Boolean);
      const summary = sanitizeSummaryText(summaryParts.slice(0, 3).join(' '), 900);
      if (!summary) {
        throw new Error('Resumen vacío en DuckDuckGo');
      }

      return {
        providerId: 'duckduckgo-html',
        summary,
        sources: parsedSources,
      } satisfies SourceContribution;
    })
  );

  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      return outcome.value;
    }
  }

  const reasons = settled
    .filter((o): o is PromiseRejectedResult => o.status === 'rejected')
    .map((o) => (o.reason instanceof Error ? o.reason.message : String(o.reason ?? 'error')));
  const blockedReason = reasons.find((r) => /blocked-\d+/i.test(r));
  throw new Error(blockedReason ?? reasons[0] ?? 'Sin respuesta útil en DuckDuckGo');
}

/* ========================================================================== */
/* 4. LECTOR WEB ABIERTO r.jina.ai                                            */
/* ========================================================================== */

export function buildJinaReaderUrl(targetUrl: string): string | null {
  if (!isSafeExternalHttpUrl(targetUrl)) return null;
  try {
    const parsed = new URL(targetUrl);
    if (parsed.hostname.toLowerCase() === 'r.jina.ai') return null;
    const cleaned = `${parsed.origin}${parsed.pathname}${parsed.search}`;
    return `https://r.jina.ai/${cleaned}`;
  } catch {
    return null;
  }
}

export function parseJinaReaderText(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      if (line.length < 30) return false;
      if (/^(Title:|URL Source:|Published Time:|Markdown Content:|Warning:|!\[)/i.test(line)) {
        return false;
      }
      if (/^[\-*#=|>[\]`]+$/.test(line)) return false;
      return true;
    })
    .map((line) =>
      line
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_`>#]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((line) => line.length >= 30);

  return sanitizeSearchText(lines.slice(0, 3).join(' '), 380);
}

async function fetchJinaReaderExcerpts(
  candidateSources: TitanSearchSource[],
  timeoutMs: number
): Promise<{
  providerUsed: boolean;
  enrichedSnippets: Map<string, string>;
  summaryAddon: string;
}> {
  const targets = candidateSources
    .filter((src) => {
      if (!isSafeExternalHttpUrl(src.uri)) return false;
      try {
        const host = new URL(src.uri).hostname.toLowerCase();
        // Evitar duplicar Wikipedia/Wikidata que ya trajeron extractos oficiales por API
        return (
          !host.endsWith('wikipedia.org') &&
          !host.endsWith('wikidata.org') &&
          !host.includes('r.jina.ai') &&
          !host.includes('api.open-meteo.com') &&
          !host.includes('news.google.com') &&
          !host.includes('bing.com') &&
          !host.includes('api.crossref.org')
        );
      } catch {
        return false;
      }
    })
    .slice(0, 2);

  const enrichedSnippets = new Map<string, string>();
  if (targets.length === 0) {
    return { providerUsed: false, enrichedSnippets, summaryAddon: '' };
  }

  const settled = await Promise.allSettled(
    targets.map(async (src) => {
      const jinaUrl = buildJinaReaderUrl(src.uri);
      if (!jinaUrl) return null;
      const body = await fetchTextWithTimeout(
        jinaUrl,
        {
          headers: {
            Accept: 'text/plain',
            'X-Return-Format': 'text',
          },
        },
        Math.min(timeoutMs, 1100)
      );
      if (!body) return null;
      const excerpt = parseJinaReaderText(body);
      if (!excerpt || excerpt.length < 40) return null;
      return { uri: src.uri, title: src.title, excerpt };
    })
  );

  const summaryParts: string[] = [];
  for (const outcome of settled) {
    if (outcome.status === 'fulfilled' && outcome.value) {
      const cleanExcerpt = sanitizeSummaryText(outcome.value.excerpt, 360);
      if (cleanExcerpt) {
        enrichedSnippets.set(outcome.value.uri, cleanExcerpt);
        summaryParts.push(ensureSentenceEnd(cleanExcerpt));
      }
    }
  }

  return {
    providerUsed: enrichedSnippets.size > 0,
    enrichedSnippets,
    summaryAddon: sanitizeSummaryText(summaryParts.join(' '), 450),
  };
}

/* ========================================================================== */
/* 5. FUENTES ABIERTAS TEMÁTICAS (OpenAlex, GitHub, HN, RestCountries, Meteo) */
/* ========================================================================== */

const COUNTRY_NAME_MAP: Record<string, string> = {
  colombia: 'colombia',
  mexico: 'mexico',
  méxico: 'mexico',
  espana: 'spain',
  españa: 'spain',
  argentina: 'argentina',
  chile: 'chile',
  peru: 'peru',
  perú: 'peru',
  brasil: 'brazil',
  brazil: 'brazil',
  ecuador: 'ecuador',
  venezuela: 'venezuela',
  uruguay: 'uruguay',
  bolivia: 'bolivia',
  paraguay: 'paraguay',
  panama: 'panama',
  panamá: 'panama',
  'costa rica': 'costa rica',
  'estados unidos': 'united states',
  eeuu: 'united states',
  francia: 'france',
  alemania: 'germany',
  italia: 'italy',
  japon: 'japan',
  japón: 'japan',
  china: 'china',
  canada: 'canada',
  canadá: 'canada',
  'reino unido': 'united kingdom',
};

function detectCountryCandidate(query: string): string | null {
  const norm = normalizeSearchQueryKey(query);
  const asksCountryInfo =
    /\b(pais|capital|poblacion|habitantes|moneda|idioma|idiomas|region|bandera|fronteras)\b/.test(
      norm
    );
  if (!asksCountryInfo) return null;

  for (const [spanishName, apiName] of Object.entries(COUNTRY_NAME_MAP)) {
    const cleanKey = normalizeSearchQueryKey(spanishName);
    if (cleanKey && norm.includes(cleanKey)) {
      return apiName;
    }
  }
  return null;
}

async function fetchRestCountriesLive(
  query: string,
  timeoutMs: number
): Promise<SourceContribution | null> {
  const country = detectCountryCandidate(query);
  if (!country) return null;

  const url = `https://restcountries.com/v3.1/name/${encodeURIComponent(country)}?fields=name,capital,population,region,subregion,currencies,languages`;
  const data = await fetchJsonWithTimeout<
    Array<{
      name?: { common?: string; official?: string };
      capital?: string[];
      population?: number;
      region?: string;
      subregion?: string;
      currencies?: Record<string, { name?: string; symbol?: string }>;
      languages?: Record<string, string>;
    }>
  >(url, { headers: { Accept: 'application/json' } }, timeoutMs);
  if (!data) return null;

  const first = Array.isArray(data) ? data[0] : undefined;
  if (!first?.name?.common) return null;

  const capital = first.capital?.[0] ?? 'no especificada';
  const pop = typeof first.population === 'number' ? first.population.toLocaleString('es-ES') : 's/d';
  const currencies = Object.values(first.currencies ?? {})
    .map((c) => (c.symbol ? `${c.name} (${c.symbol})` : c.name))
    .filter(Boolean)
    .slice(0, 2)
    .join(', ');
  const languages = Object.values(first.languages ?? {}).slice(0, 3).join(', ');
  const text = sanitizeSearchText(
    `${first.name.common}: capital ${capital}, población aprox. ${pop}, región ${first.subregion || first.region || 's/d'}${currencies ? `, moneda ${currencies}` : ''}${languages ? `, idiomas ${languages}` : ''}`,
    280
  );

  return {
    providerId: 'restcountries',
    summary: ensureSentenceEnd(text),
    sources: [
      {
        title: `RestCountries: ${first.name.common}`,
        uri: `https://restcountries.com/v3.1/name/${encodeURIComponent(country)}`,
        snippet: text,
        reliability: 'alta',
      },
    ],
  };
}

function detectWeatherPlace(query: string): string | null {
  const norm = normalizeSearchQueryKey(query);
  if (!/\b(clima|tiempo|temperatura|pronostico|lluvia|grados|humedad)\b/.test(norm)) {
    return null;
  }
  const match = query.match(/(?:clima|tiempo|temperatura|pronostico|lluvia)\s+(?:actual\s+)?(?:en|de|para)\s+([A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s-]{2,40})/i);
  if (match?.[1]) {
    return match[1].replace(/[¿?¡!.,]+$/g, '').trim();
  }
  return null;
}

async function fetchOpenMeteoLive(
  query: string,
  timeoutMs: number
): Promise<SourceContribution | null> {
  const place = detectWeatherPlace(query);
  if (!place) return null;

  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=es&format=json`;
  const geoJson = await fetchJsonWithTimeout<{
    results?: Array<{ name?: string; country?: string; latitude?: number; longitude?: number }>;
  }>(geoUrl, { headers: { Accept: 'application/json' } }, timeoutMs);
  if (!geoJson) return null;

  const loc = geoJson?.results?.[0];
  if (typeof loc?.latitude !== 'number' || typeof loc?.longitude !== 'number') return null;

  const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m&timezone=auto`;
  const wxJson = await fetchJsonWithTimeout<{
    current?: {
      time?: string;
      temperature_2m?: number;
      relative_humidity_2m?: number;
      wind_speed_10m?: number;
    };
  }>(forecastUrl, { headers: { Accept: 'application/json' } }, timeoutMs);
  const cur = wxJson?.current;
  if (!cur || typeof cur.temperature_2m !== 'number') return null;

  const label = [loc.name, loc.country].filter(Boolean).join(', ');
  const text = sanitizeSearchText(
    `Clima actual en ${label} (${cur.time ?? 'ahora'}): temperatura ${cur.temperature_2m} °C, humedad ${cur.relative_humidity_2m ?? 's/d'}%, viento ${cur.wind_speed_10m ?? 's/d'} km/h`,
    260
  );

  return {
    providerId: 'open-meteo',
    summary: ensureSentenceEnd(text),
    sources: [
      {
        title: `Open-Meteo: ${label}`,
        uri: forecastUrl,
        snippet: text,
        publishedAt: cur.time,
        reliability: 'alta',
      },
    ],
  };
}

async function fetchOpenAlexLive(
  query: string,
  timeoutMs: number
): Promise<SourceContribution | null> {
  const norm = normalizeSearchQueryKey(query);
  if (
    !/\b(estudio|estudios|paper|papers|cientifico|cientifica|investigacion|articulo|openalex|universidad|neurociencia|genetica|fisica|medicina|biologia|quimica|ia|machine learning|modelo)\b/.test(
      norm
    )
  ) {
    return null;
  }

  const term = buildSearchCoreTerms(query);
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(term)}&per-page=3&select=id,title,publication_year,doi,primary_location`;
  const data = await fetchJsonWithTimeout<{
    results?: Array<{
      id?: string;
      title?: string;
      publication_year?: number;
      doi?: string;
      primary_location?: { landing_page_url?: string };
    }>;
  }>(url, { headers: { Accept: 'application/json' } }, timeoutMs);
  if (!data) return null;

  const works = (data.results ?? []).slice(0, 3);
  if (works.length === 0) return null;

  const sources: TitanSearchSource[] = [];
  const parts: string[] = [];
  for (const work of works) {
    const uriCandidate = work.primary_location?.landing_page_url || work.doi || work.id || '';
    if (!work.title || !isSafeExternalHttpUrl(uriCandidate)) continue;
    const yr = work.publication_year ? ` (${work.publication_year})` : '';
    const line = sanitizeSearchText(`Publicación${yr}: ${work.title}`, 220);
    sources.push({
      title: sanitizeSearchText(`OpenAlex${yr}: ${work.title}`, 120),
      uri: uriCandidate,
      snippet: line,
      reliability: 'alta',
    });
    parts.push(ensureSentenceEnd(line));
  }

  if (sources.length === 0) return null;
  return {
    providerId: 'openalex',
    summary: sanitizeSearchText(parts.join(' '), 600),
    sources,
  };
}

async function fetchGitHubReposLive(
  query: string,
  timeoutMs: number
): Promise<SourceContribution | null> {
  const norm = normalizeSearchQueryKey(query);
  if (
    !/\b(github|repositorio|repo|libreria|framework|sdk|typescript|javascript|python|react|node|rust|golang|docker|kubernetes|vite|npm|codigo abierto|open source)\b/.test(
      norm
    )
  ) {
    return null;
  }

  const cleanedTerm = buildSearchCoreTerms(query)
    .replace(/\b(github|repositorio|repositorios|repo|libreria|framework|en|de|sobre|para|mejor|mejores)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const term = cleanedTerm || buildSearchCoreTerms(query);
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(term)}&sort=stars&per_page=3`;
  const data = await fetchJsonWithTimeout<{
    items?: Array<{
      full_name?: string;
      html_url?: string;
      description?: string;
      stargazers_count?: number;
      updated_at?: string;
    }>;
  }>(
    url,
    { headers: { Accept: 'application/vnd.github+json' } },
    timeoutMs
  );
  if (!data) return null;

  const items = (data.items ?? []).slice(0, 3);
  if (items.length === 0) return null;

  const sources: TitanSearchSource[] = [];
  const parts: string[] = [];
  for (const repo of items) {
    if (!repo.full_name || !repo.html_url || !isSafeExternalHttpUrl(repo.html_url)) continue;
    const stars = typeof repo.stargazers_count === 'number' ? `${repo.stargazers_count}★` : '';
    const desc = sanitizeSearchText(repo.description ?? 'Repositorio público', 160);
    const line = `${repo.full_name} (${stars}): ${desc}`;
    sources.push({
      title: sanitizeSearchText(`GitHub: ${repo.full_name}`, 120),
      uri: repo.html_url,
      snippet: line,
      publishedAt: repo.updated_at,
      reliability: 'alta',
    });
    parts.push(ensureSentenceEnd(line));
  }

  if (sources.length === 0) return null;
  return {
    providerId: 'github',
    summary: sanitizeSearchText(parts.join(' '), 600),
    sources,
  };
}

async function fetchHackerNewsLive(
  query: string,
  timeoutMs: number
): Promise<SourceContribution | null> {
  const norm = normalizeSearchQueryKey(query);
  if (
    !/\b(tecnologia|software|startup|inteligencia artificial|openai|anthropic|google|linux|programacion|lanzamiento|hacker news|ciberseguridad|ia)\b/.test(
      norm
    )
  ) {
    return null;
  }

  const cleanedTerm = buildSearchCoreTerms(query)
    .replace(/\b(hacker news|noticias|novedades|recientes|sobre|de|en|para)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const term = cleanedTerm || buildSearchCoreTerms(query);
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(term)}&tags=story&hitsPerPage=3`;
  const data = await fetchJsonWithTimeout<{
    hits?: Array<{
      objectID?: string;
      title?: string;
      url?: string;
      created_at?: string;
      points?: number;
    }>;
  }>(url, { headers: { Accept: 'application/json' } }, timeoutMs);
  if (!data) return null;

  const hits = (data.hits ?? []).slice(0, 3);
  if (hits.length === 0) return null;

  const sources: TitanSearchSource[] = [];
  const parts: string[] = [];
  for (const hit of hits) {
    if (!hit.title) continue;
    const targetUrl =
      hit.url && isSafeExternalHttpUrl(hit.url)
        ? hit.url
        : hit.objectID
          ? `https://news.ycombinator.com/item?id=${encodeURIComponent(hit.objectID)}`
          : '';
    if (!targetUrl) continue;
    const yr = hit.created_at ? hit.created_at.slice(0, 10) : '';
    const line = sanitizeSearchText(`${hit.title}${yr ? ` (${yr})` : ''}`, 200);
    sources.push({
      title: sanitizeSearchText(`Hacker News: ${hit.title}`, 120),
      uri: targetUrl,
      snippet: line,
      publishedAt: hit.created_at,
      reliability: 'media',
    });
    parts.push(ensureSentenceEnd(line));
  }

  if (sources.length === 0) return null;
  return {
    providerId: 'hacker-news',
    summary: sanitizeSearchText(parts.join(' '), 550),
    sources,
  };
}

/* ========================================================================== */
/* 6. NOTICIAS RSS ABIERTAS (GOOGLE NEWS RSS + BING NEWS RSS), DBPEDIA &      */
/*    CROSSREF OPEN SCHOLARLY                                                 */
/* ========================================================================== */

export interface ParsedRssItem {
  title: string;
  link: string;
  description: string;
  pubDate?: string;
  sourceName?: string;
}

function unwrapCdataAndEntities(raw: string): string {
  const withoutCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1');
  // Doble pase para RSS donde Google/Bing codifican `&lt;a ...&gt;` dentro del XML
  const decodedOnce = withoutCdata
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
  return decodeHtmlEntities(decodedOnce);
}

function cleanNewsTextNoise(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/(?:^|\s)[#@][a-zA-Z0-9_áéíóúüñÁÉÍÓÚÜÑ-]+/g, ' ')
    .replace(/\b(?:AFPTV|Video|WATCH|EN VIVO)\b\s*[:|•-]?\s*/gi, ' ')
    .replace(
      /\s*[-–—|]\s*(?:BBC News Mundo|BBC Mundo|BBC|El País|El Pais|CNN en Español|CNN|France 24|DW Español|DW|Infobae|Reuters|AFP|EFE|Swissinfo|Euronews|El Tiempo|La Nación|Clarín|Folha|G1|O Globo|Facebook|YouTube|X|Instagram|TikTok)\s*$/i,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseRssItems(xml: string): ParsedRssItem[] {
  if (!xml || !/<item\b/i.test(xml)) return [];
  const items: ParsedRssItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null && items.length < 10) {
    const block = match[1];
    const extractTag = (tagPattern: string): string => {
      const m = block.match(new RegExp(`<${tagPattern}[^>]*>([\\s\\S]*?)<\\/${tagPattern}>`, 'i'));
      return m ? m[1].trim() : '';
    };
    const rawSource = cleanNewsTextNoise(
      unwrapCdataAndEntities(extractTag('source') || extractTag('news:Source'))
    );
    let rawTitle = cleanNewsTextNoise(unwrapCdataAndEntities(extractTag('title')));
    if (rawSource) {
      const escapedSource = rawSource.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      rawTitle = rawTitle
        .replace(new RegExp(`\\s*[-–—|]\\s*${escapedSource}\\s*$`, 'i'), '')
        .trim();
    }
    const rawLink = unwrapCdataAndEntities(extractTag('link')).trim();
    const rawDesc = cleanNewsTextNoise(unwrapCdataAndEntities(extractTag('description')));
    const rawPubDate = unwrapCdataAndEntities(extractTag('pubDate')).trim();

    if (!rawTitle || !rawLink || !isSafeExternalHttpUrl(rawLink)) continue;

    if (
      /^(facebook|tiktok|instagram|youtube|x|twitter)$/i.test(rawSource) ||
      /(?:^|\.)(?:facebook|tiktok|instagram)\.com$/i.test(new URL(rawLink).hostname)
    ) {
      continue;
    }

    // Evitar descripción duplicada idéntica al título + nombre de medio
    const cleanDesc =
      rawDesc &&
      normalizeSearchQueryKey(rawDesc) !== normalizeSearchQueryKey(rawTitle) &&
      !normalizeSearchQueryKey(rawDesc).startsWith(normalizeSearchQueryKey(rawTitle).slice(0, 32))
        ? rawDesc
        : '';

    items.push({
      title: sanitizeSummaryText(rawTitle, 160),
      link: rawLink,
      description: sanitizeSummaryText(cleanDesc || rawTitle, 240),
      ...(rawPubDate ? { pubDate: rawPubDate } : {}),
      ...(rawSource ? { sourceName: sanitizeSearchText(rawSource, 48) } : {}),
    });
  }
  return items;
}

function isRecentRssDate(pubDate?: string): boolean {
  if (!pubDate) return true;
  const ms = Date.parse(pubDate);
  if (!Number.isFinite(ms)) return true;
  const currentYear = new Date().getUTCFullYear();
  const itemYear = new Date(ms).getUTCFullYear();
  return itemYear >= currentYear - 1;
}

function buildNewsSearchQuery(query: string): string {
  const core = buildSearchCoreTerms(query) || query;
  if (isOfficeHolderQuestion(query) || isCurrentActivityQuery(query)) {
    const currentYear = new Date().getUTCFullYear();
    return `${core} ${currentYear}`.trim();
  }
  return core;
}

export async function fetchGoogleNewsRssLive(
  query: string,
  timeoutMs = DEFAULT_SEARCH_TIMEOUT_MS
): Promise<SourceContribution | null> {
  if (!hasMeaningfulSearchSubject(query)) return null;
  const keywords = extractQueryKeywords(query);
  const newsQuery = buildNewsSearchQuery(query);
  if (!newsQuery) return null;

  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(newsQuery)}&hl=es-419&gl=CO&ceid=CO:es-419`;
  const xml = await fetchTextWithTimeout(
    url,
    { headers: { Accept: 'application/rss+xml, application/xml, text/xml' } },
    Math.min(timeoutMs, 1500)
  );
  if (!xml) return null;

  const parsed = parseRssItems(xml).filter(
    (item) =>
      isRecentRssDate(item.pubDate) &&
      !isDisambiguationOrDictionaryStub(`${item.title} ${item.description}`) &&
      isRelevantSearchCandidate(query, keywords, `${item.title} ${item.description}`)
  );
  if (parsed.length === 0) return null;

  const sources: TitanSearchSource[] = [];
  const summaryParts: string[] = [];
  for (const item of parsed.slice(0, 3)) {
    const snippetText = sanitizeSummaryText(
      item.description && item.description !== item.title
        ? `${item.title}. ${item.description}`
        : item.title,
      240
    );
    sources.push({
      title: sanitizeSearchText(
        item.sourceName ? `${item.sourceName}: ${item.title}` : item.title,
        120
      ),
      uri: item.link,
      snippet: snippetText,
      ...(item.pubDate ? { publishedAt: item.pubDate } : {}),
      reliability: 'media',
    });
    summaryParts.push(ensureSentenceEnd(snippetText));
  }

  if (sources.length === 0) return null;
  return {
    providerId: 'google-news-rss',
    summary: sanitizeSummaryText(summaryParts.join(' '), 700),
    sources,
  };
}

export async function fetchBingNewsRssLive(
  query: string,
  timeoutMs = DEFAULT_SEARCH_TIMEOUT_MS
): Promise<SourceContribution | null> {
  if (!hasMeaningfulSearchSubject(query)) return null;
  const keywords = extractQueryKeywords(query);
  const newsQuery = buildNewsSearchQuery(query);
  if (!newsQuery) return null;

  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(newsQuery)}&format=rss&mkt=es-ES`;
  const xml = await fetchTextWithTimeout(
    url,
    { headers: { Accept: 'application/rss+xml, application/xml, text/xml' } },
    Math.min(timeoutMs, 1500)
  );
  if (!xml) return null;

  const parsed = parseRssItems(xml).filter(
    (item) =>
      isRecentRssDate(item.pubDate) &&
      !isDisambiguationOrDictionaryStub(`${item.title} ${item.description}`) &&
      isRelevantSearchCandidate(query, keywords, `${item.title} ${item.description}`)
  );
  if (parsed.length === 0) return null;

  const sources: TitanSearchSource[] = [];
  const summaryParts: string[] = [];
  for (const item of parsed.slice(0, 3)) {
    const snippetText = sanitizeSummaryText(
      item.description && item.description !== item.title
        ? `${item.title}. ${item.description}`
        : item.title,
      240
    );
    sources.push({
      title: sanitizeSearchText(
        item.sourceName ? `${item.sourceName}: ${item.title}` : `Noticias: ${item.title}`,
        120
      ),
      uri: item.link,
      snippet: snippetText,
      ...(item.pubDate ? { publishedAt: item.pubDate } : {}),
      reliability: 'media',
    });
    summaryParts.push(ensureSentenceEnd(snippetText));
  }

  if (sources.length === 0) return null;
  return {
    providerId: 'bing-news-rss',
    summary: sanitizeSummaryText(summaryParts.join(' '), 650),
    sources,
  };
}

export interface DbpediaLookupResponse {
  docs?: Array<{
    label?: string[];
    comment?: string[];
    resource?: string[];
  }>;
}

export function parseDbpediaLookupDocs(
  data: DbpediaLookupResponse | null,
  query: string,
  keywords: string[]
): SourceContribution | null {
  const docs = data?.docs;
  if (!Array.isArray(docs) || docs.length === 0) return null;

  const sources: TitanSearchSource[] = [];
  const summaryParts: string[] = [];

  for (const doc of docs.slice(0, 4)) {
    const label = sanitizeSummaryText(decodeHtmlEntities(doc.label?.[0] ?? ''), 120);
    const comment = sanitizeSummaryText(decodeHtmlEntities(doc.comment?.[0] ?? ''), 260);
    const uri = doc.resource?.[0] ?? '';
    if (!label || !comment || !isSafeExternalHttpUrl(uri)) continue;
    const combined = `${label} ${comment}`;
    if (
      isDisambiguationOrDictionaryStub(combined) ||
      (isDescriptiveWorldQuestion(query) &&
        !asksEntertainmentOrMediaQuery(query) &&
        NON_DESCRIPTIVE_MEDIA_RE.test(normalizeSearchQueryKey(combined))) ||
      !isRelevantSearchCandidate(query, keywords, combined)
    ) {
      continue;
    }
    sources.push({
      title: sanitizeSearchText(`DBpedia: ${label}`, 120),
      uri,
      snippet: comment,
      reliability: 'alta',
    });
    summaryParts.push(ensureSentenceEnd(comment));
    if (sources.length >= 2) break;
  }

  if (sources.length === 0) return null;
  return {
    providerId: 'dbpedia',
    summary: sanitizeSummaryText(summaryParts.join(' '), 550),
    sources,
  };
}

export async function fetchDbpediaLookupLive(
  query: string,
  timeoutMs = DEFAULT_SEARCH_TIMEOUT_MS
): Promise<SourceContribution | null> {
  const core = buildSearchCoreTerms(query);
  if (!core) return null;
  const keywords = extractQueryKeywords(core);
  if (keywords.length === 0) return null;

  // Para consultas sobre países/entidades en español, incluir también alias en inglés si existe en mapa
  const norm = normalizeSearchQueryKey(query);
  let lookupTerm = core;
  for (const [esName, enName] of Object.entries(COUNTRY_NAME_MAP)) {
    const cleanEs = normalizeSearchQueryKey(esName);
    if (cleanEs && norm.includes(cleanEs) && isOfficeHolderQuestion(query)) {
      lookupTerm = `President of ${enName}`;
      break;
    }
  }

  const url = `https://lookup.dbpedia.org/api/search?query=${encodeURIComponent(lookupTerm)}&maxResults=3&format=json`;
  const data = await fetchJsonWithTimeout<DbpediaLookupResponse>(
    url,
    { headers: { Accept: 'application/json' } },
    Math.min(timeoutMs, 1750)
  );
  return parseDbpediaLookupDocs(data, query, keywords);
}

async function fetchCrossrefLive(
  query: string,
  timeoutMs: number
): Promise<SourceContribution | null> {
  const norm = normalizeSearchQueryKey(query);
  if (
    !/\b(estudio|estudios|paper|papers|cientific|investigacion|articulo|energia|solar|fotosintesis|fisica|quimica|biologia|medicina|neurociencia|genetica|ia|inteligencia artificial|cambio climatico|algoritmo|tecnologia)\b/.test(
      norm
    )
  ) {
    return null;
  }

  const term = buildSearchCoreTerms(query);
  if (!term) return null;
  const keywords = extractQueryKeywords(term);
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(term)}&rows=3&select=DOI,title,published-print,published-online,URL`;
  const data = await fetchJsonWithTimeout<{
    message?: {
      items?: Array<{
        DOI?: string;
        URL?: string;
        title?: string[];
        'published-print'?: { 'date-parts'?: number[][] };
        'published-online'?: { 'date-parts'?: number[][] };
      }>;
    };
  }>(url, { headers: { Accept: 'application/json' } }, Math.min(timeoutMs, 1400));

  const items = data?.message?.items ?? [];
  if (items.length === 0) return null;

  const sources: TitanSearchSource[] = [];
  const parts: string[] = [];
  for (const item of items) {
    const title = sanitizeSearchText(decodeHtmlEntities(item.title?.[0] ?? ''), 160);
    const uri =
      item.URL && isSafeExternalHttpUrl(item.URL)
        ? item.URL
        : item.DOI
          ? `https://doi.org/${encodeURIComponent(item.DOI)}`
          : '';
    if (!title || !uri || !isRelevantSearchCandidate(query, keywords, title)) continue;
    const yr =
      item['published-online']?.['date-parts']?.[0]?.[0] ??
      item['published-print']?.['date-parts']?.[0]?.[0];
    const line = sanitizeSearchText(`Artículo${yr ? ` (${yr})` : ''}: ${title}`, 200);
    sources.push({
      title: sanitizeSearchText(`Crossref${yr ? ` (${yr})` : ''}: ${title}`, 120),
      uri,
      snippet: line,
      reliability: 'alta',
    });
    parts.push(ensureSentenceEnd(line));
    if (sources.length >= 2) break;
  }

  if (sources.length === 0) return null;
  return {
    providerId: 'crossref',
    summary: sanitizeSummaryText(parts.join(' '), 500),
    sources,
  };
}

/* ========================================================================== */
/* ORQUESTACIÓN PARALELA DE FUENTES ABIERTAS DIRECTAS                         */
/* ========================================================================== */

function extractWikidataHolderName(wikidataContrib?: SourceContribution): string | null {
  if (!wikidataContrib) return null;
  const text = `${wikidataContrib.summary} ${wikidataContrib.sources[0]?.snippet ?? ''}`;
  const m = text.match(
    /(?:jefe de Estado|jefe de Gobierno)\s*:\s*([A-ZÁÉÍÓÚÜÑ][^(,.;\n]{3,60})/i
  );
  return m?.[1]?.trim() || null;
}

async function runOpenLiveWebSearch(
  query: string,
  timeoutMs: number
): Promise<TitanExternalSearchPayload> {
  if (!hasMeaningfulSearchSubject(query)) {
    throw new Error('La consulta no contiene términos concretos para buscar en fuentes externas.');
  }

  const startedAt = Date.now();
  const totalBudgetMs = Math.min(2600, Math.max(850, timeoutMs + 700));
  const perSourceTimeout = Math.max(500, Math.min(1300, timeoutMs));
  const phase1BudgetMs = Math.min(1650, Math.max(650, perSourceTimeout + 350));
  const currentAffairs = isCurrentAffairsQuery(query);
  const byId = new Map<string, SourceContribution>();
  const diagnosticsMap = new Map<string, TitanProviderDiagnostic>();

  const runTracked = async (
    providerId: string,
    fn: () => Promise<SourceContribution | null>
  ): Promise<void> => {
    const t0 = Date.now();
    try {
      const val = await fn();
      const latencyMs = Math.max(1, Date.now() - t0);
      if (val) {
        byId.set(val.providerId, val);
        diagnosticsMap.set(providerId, {
          providerId: val.providerId,
          status: 'ok',
          latencyMs,
        });
      } else {
        diagnosticsMap.set(providerId, {
          providerId,
          status: 'empty',
          latencyMs,
        });
      }
    } catch (err) {
      const latencyMs = Math.max(1, Date.now() - t0);
      const msg = err instanceof Error ? err.message : 'error';
      const isBlocked = /blocked-\d+/i.test(msg);
      const isAbort = /abort|timeout/i.test(msg);
      diagnosticsMap.set(providerId, {
        providerId,
        status: isBlocked ? 'blocked' : isAbort ? 'timeout' : 'error',
        latencyMs,
        detail: sanitizeSearchText(msg, 80),
      });
    }
  };

  // Fase 1: Todas las fuentes abiertas gratuitas en paralelo con tope global acotado
  const batchPromise = Promise.allSettled([
    runTracked('wikidata', () => fetchWikidataLive(query, perSourceTimeout)),
    runTracked('google-news-rss', () => fetchGoogleNewsRssLive(query, perSourceTimeout)),
    runTracked('bing-news-rss', () => fetchBingNewsRssLive(query, perSourceTimeout)),
    runTracked('wikipedia-es', () => fetchWikipediaLangLive('es', query, perSourceTimeout)),
    runTracked('wikipedia-en', () => fetchWikipediaLangLive('en', query, perSourceTimeout)),
    runTracked('dbpedia', () => fetchDbpediaLookupLive(query, perSourceTimeout)),
    runTracked('duckduckgo-instant', () => fetchDuckDuckGoInstantAnswer(query, perSourceTimeout)),
    runTracked('duckduckgo-html', () => fetchDuckDuckGoLive(query, perSourceTimeout)),
    runTracked('restcountries', () => fetchRestCountriesLive(query, perSourceTimeout)),
    runTracked('open-meteo', () => fetchOpenMeteoLive(query, perSourceTimeout)),
    runTracked('openalex', () => fetchOpenAlexLive(query, perSourceTimeout)),
    runTracked('crossref', () => fetchCrossrefLive(query, perSourceTimeout)),
    runTracked('github', () => fetchGitHubReposLive(query, perSourceTimeout)),
    runTracked('hacker-news', () => fetchHackerNewsLive(query, perSourceTimeout)),
  ]);

  let batchTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      batchPromise,
      new Promise<void>((resolve) => {
        batchTimer = setTimeout(resolve, phase1BudgetMs);
      }),
    ]);
  } finally {
    if (batchTimer !== undefined) {
      clearTimeout(batchTimer);
    }
  }

  // Fase 2 rápida: si Wikidata identificó un titular vigente y aún no hay ficha biográfica de Wikipedia ES,
  // validar su resumen limpio por REST API y enriquecer URLs no-RSS con r.jina.ai si faltan extractos ricos.
  const elapsedAfterPhase1 = Date.now() - startedAt;
  const remainingBudgetMs = totalBudgetMs - elapsedAfterPhase1;
  const wikidataHolder = isOfficeHolderQuestion(query)
    ? extractWikidataHolderName(byId.get('wikidata'))
    : null;

  const existingWikiEsText = normalizeSearchQueryKey(byId.get('wikipedia-es')?.summary ?? '');
  const holderFirstToken = normalizeSearchQueryKey(wikidataHolder ?? '')
    .split(' ')
    .find((t) => t.length >= 4);
  const wikiEsAlreadyMentionsHolder = Boolean(
    holderFirstToken && existingWikiEsText.includes(holderFirstToken)
  );

  const phase2Tasks: Array<Promise<unknown>> = [];
  if (wikidataHolder && !wikiEsAlreadyMentionsHolder && remainingBudgetMs > 800) {
    phase2Tasks.push(
      runTracked('wikipedia-es', async () => {
        const holderSummary = await fetchWikipediaTitleSummary(
          'es',
          wikidataHolder,
          Math.min(950, remainingBudgetMs - 150)
        );
        if (!holderSummary) return byId.get('wikipedia-es') ?? null;
        return holderSummary;
      })
    );
  } else if (!byId.has('wikipedia-es') && remainingBudgetMs > 650) {
    const entityTitle = extractEntityFromTopic(query) || buildSearchCoreTerms(query);
    if (entityTitle && entityTitle.length >= 3 && entityTitle.split(/\s+/).length <= 4) {
      phase2Tasks.push(
        runTracked('wikipedia-es', async () => {
          const singularTitle =
            entityTitle.endsWith('s') && entityTitle.split(/\s+/).length === 1 && entityTitle.length >= 5
              ? entityTitle.slice(0, -1)
              : entityTitle;
          const exactSummary =
            (await fetchWikipediaTitleSummary(
              'es',
              entityTitle,
              Math.min(900, remainingBudgetMs - 150)
            )) ??
            (singularTitle !== entityTitle
              ? await fetchWikipediaTitleSummary(
                  'es',
                  singularTitle,
                  Math.min(750, remainingBudgetMs - 150)
                )
              : null);
          return exactSummary ?? null;
        })
      );
    }
  }

  const asksOffice = isOfficeHolderQuestion(query);
  const asksCurrentActivity = isCurrentActivityQuery(query);
  const orderedPriority = asksOffice
    ? [
        'open-meteo',
        'wikidata',
        'google-news-rss',
        'bing-news-rss',
        'wikipedia-es',
        'dbpedia',
        'duckduckgo-instant',
        'duckduckgo-html',
        'hacker-news',
        'github',
        'crossref',
        'openalex',
        'restcountries',
        'wikipedia-en',
      ]
    : asksCurrentActivity
      ? [
          'open-meteo',
          'google-news-rss',
          'bing-news-rss',
          'wikipedia-es',
          'wikidata',
          'dbpedia',
          'duckduckgo-instant',
          'duckduckgo-html',
          'hacker-news',
          'github',
          'crossref',
          'openalex',
          'restcountries',
          'wikipedia-en',
        ]
      : currentAffairs
        ? [
            'open-meteo',
            'wikipedia-es',
            'google-news-rss',
            'bing-news-rss',
            'wikidata',
            'dbpedia',
            'duckduckgo-instant',
            'duckduckgo-html',
            'hacker-news',
            'github',
            'crossref',
            'openalex',
            'restcountries',
            'wikipedia-en',
          ]
        : [
            'open-meteo',
            'restcountries',
            'wikipedia-es',
            'wikidata',
            'dbpedia',
            'duckduckgo-instant',
            'crossref',
            'openalex',
            'google-news-rss',
            'bing-news-rss',
            'duckduckgo-html',
            'github',
            'hacker-news',
            'wikipedia-en',
          ];

  if (phase2Tasks.length > 0) {
    await Promise.allSettled(phase2Tasks);
  }

  const hasFresherCurrentProvider =
    currentAffairs &&
    (byId.has('wikidata') ||
      byId.has('google-news-rss') ||
      byId.has('bing-news-rss') ||
      byId.has('wikipedia-es'));

  const orderedContributions: SourceContribution[] = [];
  for (const id of orderedPriority) {
    if (id === 'dbpedia' && hasFresherCurrentProvider) continue;
    const contrib = byId.get(id);
    if (contrib) orderedContributions.push(contrib);
  }

  const combinedSources: TitanSearchSource[] = [];
  const seenUris = new Set<string>();
  const providersUsed: string[] = [];

  for (const contrib of orderedContributions) {
    let addedForProvider = false;
    for (const src of contrib.sources) {
      if (!src?.uri || seenUris.has(src.uri) || !isSafeExternalHttpUrl(src.uri)) continue;
      seenUris.add(src.uri);
      combinedSources.push({ ...src });
      addedForProvider = true;
      if (combinedSources.length >= 8) break;
    }
    if (addedForProvider) providersUsed.push(contrib.providerId);
    if (combinedSources.length >= 8) break;
  }

  // Enriquecimiento opcional con r.jina.ai solo sobre URLs legibles si hay pocos extractos ricos y queda presupuesto
  const remainingForJina = totalBudgetMs - (Date.now() - startedAt);
  const richSnippetsCount = combinedSources.filter(
    (s) => typeof s.snippet === 'string' && s.snippet.trim().length >= 45
  ).length;
  const shouldEnrichWithJina =
    combinedSources.length > 0 && richSnippetsCount === 0 && remainingForJina > 1100;

  const jinaAddon = shouldEnrichWithJina
    ? await fetchJinaReaderExcerpts(combinedSources, Math.min(1100, remainingForJina - 150))
    : { providerUsed: false, enrichedSnippets: new Map<string, string>(), summaryAddon: '' };

  if (jinaAddon.providerUsed) {
    providersUsed.push('jina-reader');
    diagnosticsMap.set('jina-reader', {
      providerId: 'jina-reader',
      status: 'ok',
      latencyMs: Math.max(1, Date.now() - startedAt - elapsedAfterPhase1),
    });
    for (const src of combinedSources) {
      const enriched = jinaAddon.enrichedSnippets.get(src.uri);
      if (enriched) {
        src.snippet = sanitizeSearchText(
          src.snippet ? `${src.snippet} | ${enriched}` : enriched,
          320
        );
      }
    }
  }

  const summarySegments = [
    ...orderedContributions.map((c) => ensureSentenceEnd(c.summary)),
    ...(jinaAddon.summaryAddon ? [ensureSentenceEnd(jinaAddon.summaryAddon)] : []),
  ].filter(Boolean);

  if (combinedSources.length > 0 && summarySegments.length > 0) {
    const mergedSummary = sanitizeSummaryText(summarySegments.join(' '), 1500);
    return {
      summary: mergedSummary,
      sources: combinedSources,
      evidence: buildEvidenceItems(mergedSummary, combinedSources, true),
      provider: 'live-web',
      providersUsed,
      providerDiagnostics: Array.from(diagnosticsMap.values()),
    };
  }

  throw new Error('No se pudieron obtener resultados de las fuentes abiertas directas.');
}

/* ========================================================================== */
/* SERVICIO DE CACHÉ Y BÚSQUEDA PARA TITÁN                                    */
/* ========================================================================== */

export function createTitanSearchService(options: TitanSearchServiceOptions = {}) {
  const maxEntries = Math.max(4, Math.min(250, options.maxEntries ?? DEFAULT_MAX_CACHE_ENTRIES));
  const hasExplicitDefaultTtl = typeof options.defaultTtlMs === 'number';
  const defaultTtlMs = Math.max(100, options.defaultTtlMs ?? DEFAULT_SEARCH_TTL_MS);
  const currentAffairsTtlMs = Math.max(
    100,
    options.currentAffairsTtlMs ??
      (hasExplicitDefaultTtl ? defaultTtlMs : DEFAULT_CURRENT_AFFAIRS_TTL_MS)
  );
  const defaultTimeoutMs = Math.max(150, options.defaultTimeoutMs ?? DEFAULT_SEARCH_TIMEOUT_MS);

  const cache = new Map<string, CacheEntryRecord>();
  let hits = 0;
  let misses = 0;
  let staleFallbacks = 0;
  let offlineFallbacks = 0;
  let evictions = 0;
  let lastUpdatedAt: string | undefined;

  const persistenceEnabled = options.enablePersistence !== false && options.storageFilePath !== null;
  let targetFilePath: string | null = null;
  if (persistenceEnabled) {
    try {
      const explicit =
        typeof options.storageFilePath === 'string' && options.storageFilePath.trim().length > 0
          ? options.storageFilePath.trim()
          : '';
      targetFilePath = explicit
        ? path.resolve(explicit)
        : path.join(path.resolve(process.cwd(), '.titan-lab'), 'search-cache.json');
    } catch {
      targetFilePath = null;
    }
  }

  let persistent = false;

  function loadFromDisk(): void {
    if (!targetFilePath) {
      persistent = false;
      return;
    }
    try {
      if (!fs.existsSync(targetFilePath)) {
        persistent = true;
        return;
      }
      const raw = fs.readFileSync(targetFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedSearchCacheFile>;
      if (parsed && Array.isArray(parsed.entries)) {
        for (const item of parsed.entries.slice(-maxEntries)) {
          if (
            !item ||
            typeof item.normalizedKey !== 'string' ||
            typeof item.query !== 'string' ||
            typeof item.summary !== 'string'
          ) {
            continue;
          }
          const loadedProvider: CacheEntryRecord['provider'] =
            item.provider === 'custom' ||
            item.provider === 'live-web' ||
            item.provider === 'external-grounded'
              ? item.provider
              : 'live-web';
          cache.set(item.normalizedKey, {
            normalizedKey: item.normalizedKey,
            query: sanitizeSearchText(item.query, 240),
            summary: sanitizeSearchText(item.summary, 1400),
            sources: Array.isArray(item.sources) ? item.sources.slice(0, 8) : [],
            evidence: Array.isArray(item.evidence) ? item.evidence.slice(0, 6) : [],
            provider: loadedProvider,
            ...(Array.isArray(item.providersUsed)
              ? { providersUsed: item.providersUsed.filter((p): p is string => typeof p === 'string').slice(0, 12) }
              : {}),
            fetchedAtMs: Number(item.fetchedAtMs) || Date.now(),
            expiresAtMs: Number(item.expiresAtMs) || Date.now() + defaultTtlMs,
            ttlMs: Number(item.ttlMs) || defaultTtlMs,
          });
        }
        if (typeof parsed.updatedAt === 'string') {
          lastUpdatedAt = parsed.updatedAt;
        }
      }
      persistent = true;
    } catch {
      persistent = false;
    }
  }

  function persistToDisk(): void {
    if (!targetFilePath) {
      persistent = false;
      return;
    }
    try {
      fs.mkdirSync(path.dirname(targetFilePath), { recursive: true });
      const payload: PersistedSearchCacheFile = {
        version: 1,
        updatedAt: lastUpdatedAt,
        entries: Array.from(cache.values()).slice(-maxEntries),
      };
      const tmpPath = `${targetFilePath}.tmp-${Date.now().toString(36)}`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmpPath, targetFilePath);
      persistent = true;
    } catch {
      persistent = false;
    }
  }

  loadFromDisk();

  function setEntry(entry: CacheEntryRecord): void {
    if (!cache.has(entry.normalizedKey) && cache.size >= maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) {
        cache.delete(oldestKey);
        evictions += 1;
      }
    }
    cache.delete(entry.normalizedKey);
    cache.set(entry.normalizedKey, entry);
    lastUpdatedAt = new Date().toISOString();
    persistToDisk();
  }

  async function search(
    rawQuery: string,
    searchOptions: TitanCachedSearchOptions = {}
  ): Promise<TitanSearchResult> {
    const startedAt = Date.now();
    const serverTimestamp = new Date().toISOString();
    const cleanQuery = sanitizeSearchText(rawQuery, 260);
    if (!cleanQuery) {
      throw new Error('La consulta de búsqueda no puede estar vacía.');
    }

    const normalizedKey = normalizeSearchQueryKey(cleanQuery) || 'consulta-general';
    const baseTtl = isCurrentAffairsQuery(cleanQuery) ? currentAffairsTtlMs : defaultTtlMs;
    const ttlMs = Math.max(50, searchOptions.ttlMs ?? baseTtl);
    const timeoutMs = Math.max(80, searchOptions.timeoutMs ?? defaultTimeoutMs);
    const allowStaleOnFailure = searchOptions.allowStaleOnFailure !== false;
    const now = Date.now();

    const cached = cache.get(normalizedKey);
    const isFresh = Boolean(cached && cached.expiresAtMs > now);

    if (cached && isFresh && !searchOptions.bypassCache) {
      hits += 1;
      cache.delete(normalizedKey);
      cache.set(normalizedKey, cached);
      return {
        query: cleanQuery,
        normalizedKey,
        summary: cached.summary,
        sources: cached.sources.map((s) => ({ ...s })),
        evidence: cached.evidence.map((e) => ({ ...e })),
        cacheHit: true,
        staleFallback: false,
        offlineFallback: false,
        provider: 'cache',
        sourceOrigin: 'cache',
        ...(cached.providersUsed ? { providersUsed: [...cached.providersUsed] } : {}),
        serverTimestamp,
        fetchedAt: new Date(cached.fetchedAtMs).toISOString(),
        expiresAt: new Date(cached.expiresAtMs).toISOString(),
        ttlMs: cached.ttlMs,
        latencyMs: Math.max(0, Date.now() - startedAt),
      };
    }

    misses += 1;

    try {
      if (searchOptions.forceOffline) {
        throw new Error('Modo sin conexión solicitado para búsqueda.');
      }

      const hardCapMs = Math.min(
        HARD_GLOBAL_SEARCH_CAP_MS,
        timeoutMs < 1000 ? Math.max(250, timeoutMs + 300) : Math.max(500, timeoutMs + 1100)
      );
      let searchCapTimer: ReturnType<typeof setTimeout> | undefined;
      let payload: TitanExternalSearchPayload;
      try {
        const searchPromise = options.externalSearcher
          ? options.externalSearcher(cleanQuery, { timeoutMs })
          : runOpenLiveWebSearch(cleanQuery, timeoutMs);
        payload = await Promise.race([
          searchPromise,
          new Promise<never>((_resolve, reject) => {
            searchCapTimer = setTimeout(
              () => reject(new Error(`Timeout global de búsqueda (${hardCapMs} ms)`)),
              hardCapMs
            );
          }),
        ]);
      } finally {
        if (searchCapTimer !== undefined) {
          clearTimeout(searchCapTimer);
        }
      }

      const cleanSummary = sanitizeSearchText(payload.summary, 1400);
      const cleanSources = Array.isArray(payload.sources)
        ? payload.sources.slice(0, 8).map((s) => ({
            ...s,
            title: sanitizeSearchText(s.title, 120),
            ...(s.snippet ? { snippet: sanitizeSearchText(s.snippet, 320) } : {}),
          }))
        : [];
      const cleanEvidence =
        Array.isArray(payload.evidence) && payload.evidence.length > 0
          ? payload.evidence.slice(0, 6)
          : buildEvidenceItems(cleanSummary, cleanSources, cleanSources.length > 0);

      const resolvedProvider: CacheEntryRecord['provider'] =
        payload.provider ?? (options.externalSearcher ? 'custom' : 'live-web');

      const fetchedAtMs = Date.now();
      const expiresAtMs = fetchedAtMs + ttlMs;
      const entry: CacheEntryRecord = {
        normalizedKey,
        query: cleanQuery,
        summary: cleanSummary,
        sources: cleanSources,
        evidence: cleanEvidence,
        provider: resolvedProvider,
        ...(Array.isArray(payload.providersUsed) ? { providersUsed: [...payload.providersUsed] } : {}),
        fetchedAtMs,
        expiresAtMs,
        ttlMs,
      };
      setEntry(entry);

      return {
        query: cleanQuery,
        normalizedKey,
        summary: entry.summary,
        sources: entry.sources.map((s) => ({ ...s })),
        evidence: entry.evidence.map((e) => ({ ...e })),
        cacheHit: false,
        staleFallback: false,
        offlineFallback: false,
        provider: entry.provider,
        sourceOrigin: 'live-web',
        ...(entry.providersUsed ? { providersUsed: [...entry.providersUsed] } : {}),
        ...(Array.isArray(payload.providerDiagnostics)
          ? { providerDiagnostics: payload.providerDiagnostics }
          : {}),
        serverTimestamp,
        fetchedAt: new Date(fetchedAtMs).toISOString(),
        expiresAt: new Date(expiresAtMs).toISOString(),
        ttlMs,
        latencyMs: Math.max(0, Date.now() - startedAt),
      };
    } catch (error) {
      const safeError = sanitizeSearchText(
        error instanceof Error ? error.message : 'Error de fuente de búsqueda.',
        180
      );

      if (cached && allowStaleOnFailure) {
        staleFallbacks += 1;
        return {
          query: cleanQuery,
          normalizedKey,
          summary: cached.summary,
          sources: cached.sources.map((s) => ({ ...s })),
          evidence: cached.evidence.map((e) => ({ ...e })),
          cacheHit: true,
          staleFallback: true,
          offlineFallback: false,
          provider: 'cache',
          sourceOrigin: 'cache',
          ...(cached.providersUsed ? { providersUsed: [...cached.providersUsed] } : {}),
          serverTimestamp,
          fetchedAt: new Date(cached.fetchedAtMs).toISOString(),
          expiresAt: new Date(cached.expiresAtMs).toISOString(),
          ttlMs: cached.ttlMs,
          latencyMs: Math.max(0, Date.now() - startedAt),
          errorDetail: safeError,
        };
      }

      offlineFallbacks += 1;
      const nowIso = new Date().toISOString();
      const fallbackSummary = `Consulta local acotada sobre "${cleanQuery.slice(0, 120)}": no hubo confirmación externa en vivo, por lo que la respuesta requiere validación o matiz explícito.`;
      return {
        query: cleanQuery,
        normalizedKey,
        summary: fallbackSummary,
        sources: [],
        evidence: [
          {
            id: 'ev-offline-1',
            statement: fallbackSummary,
            temporalTag: 'sin-fecha',
            verified: false,
          },
        ],
        cacheHit: false,
        staleFallback: false,
        offlineFallback: true,
        provider: 'offline-fallback',
        sourceOrigin: 'offline-fallback',
        serverTimestamp,
        fetchedAt: nowIso,
        expiresAt: nowIso,
        ttlMs: 0,
        latencyMs: Math.max(0, Date.now() - startedAt),
        errorDetail: safeError,
      };
    }
  }

  function getStats(): TitanSearchCacheStats {
    const totalLookups = hits + misses;
    return {
      enabled: true,
      entriesCount: cache.size,
      maxEntries,
      defaultTtlMs,
      hits,
      misses,
      staleFallbacks,
      offlineFallbacks,
      evictions,
      hitRate: totalLookups > 0 ? Number((hits / totalLookups).toFixed(3)) : 0,
      persistenceMode: persistent ? 'disk' : 'ram-fallback',
      ...(lastUpdatedAt ? { lastUpdatedAt } : {}),
    };
  }

  function listEntries() {
    const now = Date.now();
    return Array.from(cache.values())
      .slice(-20)
      .reverse()
      .map((entry) => ({
        normalizedKey: entry.normalizedKey,
        query: entry.query,
        sourcesCount: entry.sources.length,
        provider: entry.provider,
        ...(entry.providersUsed ? { providersUsed: [...entry.providersUsed] } : {}),
        fresh: entry.expiresAtMs > now,
        fetchedAt: new Date(entry.fetchedAtMs).toISOString(),
        expiresAt: new Date(entry.expiresAtMs).toISOString(),
      }));
  }

  function clearCache(): void {
    cache.clear();
    hits = 0;
    misses = 0;
    staleFallbacks = 0;
    offlineFallbacks = 0;
    evictions = 0;
    lastUpdatedAt = new Date().toISOString();
    persistToDisk();
  }

  const asProvider: TitanSearchProvider = (q, opts) => search(q, opts);

  return {
    search,
    asProvider,
    getStats,
    listEntries,
    clearCache,
  };
}

export type TitanSearchService = ReturnType<typeof createTitanSearchService>;

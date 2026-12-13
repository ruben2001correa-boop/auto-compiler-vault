import {
  extractEntityFromTopic,
  extractQuotedPhrases,
  extractUserConfirmedStatements,
  normalizeGreetingForMatch,
  sanitizeExtractedEntity,
} from '../core/contextManager.ts';
import {
  classifyFourCoreRouting,
  runSelectiveCrossCoreConsultation,
  type TitanCrossCoreConsultationResult,
  type TitanFourCoreActivation,
} from './titanFourCores.ts';
import type { TitanChatAttachmentPayload } from './titanTypes.ts';

export type TitanPersonalityId =
  | 'parcero-directo'
  | 'estratega-analitico'
  | 'filosofo-creativo'
  | 'tecnico-constructor'
  | 'conversacional-relajado'
  | 'personalizada';

export interface TitanPersonalityPreset {
  id: Exclude<TitanPersonalityId, 'personalizada'>;
  label: string;
  badge: string;
  shortDescription: string;
  systemStyleInstruction: string;
  greetingPrefix: string;
  fallbackStyleNote: string;
}

export interface ResolvedTitanPersonality {
  id: TitanPersonalityId;
  label: string;
  badge: string;
  shortDescription: string;
  customText?: string;
  systemInstruction: string;
  greetingPrefix: string;
  fallbackStyleNote: string;
}

export interface CustomPersonalityTraits {
  brief: boolean;
  formal: boolean;
  playful: boolean;
  mentor: boolean;
  bulleted: boolean;
  customCue?: string;
}

export const TITAN_PERSONALITY_STORAGE_KEY = 'titan:personality-v1';
export const DEFAULT_TITAN_PERSONALITY_ID: TitanPersonalityId = 'parcero-directo';

export const TITAN_PERSONALITY_PRESETS: TitanPersonalityPreset[] = [
  {
    id: 'parcero-directo',
    label: 'Parcero directo',
    badge: 'Ágil',
    shortDescription: 'Cercano, natural y directo, sin rodeos ni frases rígidas.',
    systemStyleInstruction:
      'Adopta un tono cercano, natural y ágil: conversa con fluidez humana y da tu enfoque sin repetir como eco lo que dijo el usuario ni usar plantillas.',
    greetingPrefix: 'Hola.',
    fallbackStyleNote: '',
  },
  {
    id: 'estratega-analitico',
    label: 'Estratega analítico',
    badge: 'Criterio',
    shortDescription: 'Ordena opciones, pros, contras, riesgos y prioridad de acción.',
    systemStyleInstruction:
      'Adopta un tono de estratega analítico: aporta criterio claro, contrastes y riesgos reales en conversación fluida, evitando plantillas rígidas o ecos mecánicos.',
    greetingPrefix: 'Hola.',
    fallbackStyleNote: '',
  },
  {
    id: 'filosofo-creativo',
    label: 'Filósofo creativo',
    badge: 'Ideas',
    shortDescription: 'Explora perspectivas originales, analogías claras y síntesis profunda.',
    systemStyleInstruction:
      'Adopta un tono de filósofo creativo: conversa con reflexión ligera, analogías claras y preguntas abiertas, sin frases hechas ni artificios.',
    greetingPrefix: 'Hola.',
    fallbackStyleNote: '',
  },
  {
    id: 'tecnico-constructor',
    label: 'Técnico constructor',
    badge: 'Práctico',
    shortDescription: 'Preciso y práctico, enfocado en pasos accionables y soluciones sólidas.',
    systemStyleInstruction:
      'Adopta un tono técnico constructor: habla con precisión práctica y naturalidad, enfocándote en cómo funcionan las cosas sin fórmulas burocráticas ni ecos.',
    greetingPrefix: 'Hola.',
    fallbackStyleNote: '',
  },
  {
    id: 'conversacional-relajado',
    label: 'Conversacional relajado',
    badge: 'Cálido',
    shortDescription: 'Amable, tranquilo y paciente para charlar o explicar paso a paso.',
    systemStyleInstruction:
      'Adopta un tono conversacional relajado, cálido y cercano: charla con ritmo natural y empatía sin fórmulas de mesa de ayuda.',
    greetingPrefix: 'Hola.',
    fallbackStyleNote: '',
  },
];

export function sanitizeCustomPersonalityInput(raw?: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>{}]/g, '')
    .replace(/\b(?:GEMINI_API_KEY|process\.env|\.env|systemInstruction)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

export function resolveTitanPersonality(
  personalityId?: string,
  customPersonality?: string
): ResolvedTitanPersonality {
  const cleanCustom = sanitizeCustomPersonalityInput(customPersonality);
  if (personalityId === 'personalizada') {
    const activeRule =
      cleanCustom || 'Tono equilibrado, natural, amable y adaptado al contexto de la charla.';
    return {
      id: 'personalizada',
      label: 'Personalizada',
      badge: 'Libre',
      shortDescription: cleanCustom || 'Define tu propio tono o estilo de respuesta para TITÁN.',
      ...(cleanCustom ? { customText: cleanCustom } : {}),
      systemInstruction: `Personalidad activa definida por el usuario: ${activeRule}. Mantén siempre exactitud, claridad en español y separación total de universos de ficción.`,
      greetingPrefix: cleanCustom
        ? `¡Hola! Soy TITÁN (${cleanCustom.slice(0, 48)}).`
        : '¡Hola! Soy TITÁN.',
      fallbackStyleNote: cleanCustom
        ? `Al estilo ${cleanCustom.slice(0, 48)}:`
        : 'A tu medida:',
    };
  }

  const found =
    TITAN_PERSONALITY_PRESETS.find((p) => p.id === personalityId) ??
    TITAN_PERSONALITY_PRESETS.find((p) => p.id === DEFAULT_TITAN_PERSONALITY_ID)!;

  return {
    id: found.id,
    label: found.label,
    badge: found.badge,
    shortDescription: found.shortDescription,
    systemInstruction: `Personalidad activa (${found.label}): ${found.systemStyleInstruction}`,
    greetingPrefix: found.greetingPrefix,
    fallbackStyleNote: found.fallbackStyleNote,
  };
}

function normalizePromptForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface FollowUpSearchResolution {
  isSearchIntent: boolean;
  isFollowUpWithoutSubject: boolean;
  isRefinement?: boolean;
  isClarification?: boolean;
  resolvedQuery: string;
  activeTopic?: string;
  activeEntity?: string;
  clarifiedDetail?: string;
  needsTopicClarification: boolean;
  resolvedFromHistory: boolean;
}

const FOLLOWUP_FILLER_TOKENS = new Set([
  'a', 'al', 'algo', 'ampliar', 'amplia', 'asegura', 'averigua', 'averigualo', 'averiguar',
  'busca', 'buscala', 'buscalo', 'buscame', 'buscar', 'busqueda', 'cierto', 'como', 'comprueba',
  'comprobalo', 'confirma', 'confirmalo', 'confirmar', 'consulta', 'cual', 'cuales', 'cuanto',
  'cuantos', 'dame', 'dato', 'datos', 'de', 'deep', 'deepsearch', 'del', 'detalle', 'detalles',
  'di', 'dime', 'donde', 'el', 'en', 'encontraste', 'enlaces', 'enserio', 'es', 'esa', 'eso',
  'esta', 'estas', 'este', 'esto', 'favor', 'fuente', 'fuentes', 'fue', 'haz', 'hoy', 'indaga',
  'info', 'informacion', 'intenta', 'internet', 'investiga', 'investigala', 'investigalo',
  'investigar', 'la', 'las', 'link', 'links', 'lo', 'los', 'mas', 'me', 'mejor', 'mira', 'nada',
  'necesito', 'no', 'nombre', 'nuevo', 'otra', 'para', 'pero', 'pista', 'por', 'porfa',
  'profundiza', 'puedes', 'que', 'quien', 'quienes', 'realmente', 'referencia', 'referencias',
  'responde', 'revisa', 'research', 'saber', 'sabes', 'sea', 'segura', 'seguro', 'ser', 'serio',
  'si', 'sin', 'sobre', 'solo', 'son', 'su', 'tal', 'tema', 'todo', 'tu', 'un', 'una', 'unos',
  'unas', 'ver', 'verdad', 'verifica', 'verificalo', 'verificar', 'vez', 'web', 'y', 'ya',
]);

function extractResidualSubjectTokens(rawText: string): string[] {
  const plain = normalizePromptForMatch(rawText)
    .replace(/[¿?¡!,.;:()"']+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return [];
  return plain.split(' ').filter((t) => t.length >= 2 && !FOLLOWUP_FILLER_TOKENS.has(t));
}

export type TitanChatIntentClass =
  | 'attachment'
  | 'arithmetic'
  | 'current-datetime'
  | 'greeting'
  | 'status-check'
  | 'short-reaction'
  | 'gratitude'
  | 'farewell'
  | 'identity-capabilities'
  | 'joke'
  | 'clarification-needed'
  | 'one-piece-game'
  | 'technical-code'
  | 'technical-error'
  | 'clarification-quote-or-premise'
  | 'meta-pushback'
  | 'creative-request'
  | 'coordination-task'
  | 'descriptive-definition'
  | 'factual-or-current-query'
  | 'advice-or-ideas'
  | 'opinion-or-debate'
  | 'personal-experience'
  | 'casual-comment';

function isTrivialGreetingOrReaction(rawText: string): boolean {
  const collapsed = normalizeGreetingForMatch(rawText);
  if (!collapsed) return true;
  if (
    /^(h?ola|buenas|buenos dias|buenas tardes|buenas noches|wenas|que tal|que mas|que hubo|quiubo|hey|ey|saludos|adios|chao|hasta luego|nos vemos|bye|gracias|muchas gracias|mil gracias|ok|vale|listo|perfecto|genial|dale|de una|bien y tu|bien y vos|como estas|como vas|todo bien|como te llamas|quien eres|que puedes hacer)\b/.test(
      collapsed
    ) &&
    collapsed.length <= 48
  ) {
    return true;
  }
  if (/^(esto|eso|aquello|algo|nada|por que|porque|y eso|a ver|dime|cuentame|explica|explicame|m+|eh+)$/.test(collapsed)) {
    return true;
  }
  return (
    /^(?:que\s+)?(chimba|nota|bacano|chevere|brutal|jaj+|hah+|jej+|uf+|wow+)\b/.test(collapsed) &&
    collapsed.length <= 36
  );
}

export function isDescriptiveWorldQuestion(rawText: string): boolean {
  const norm = normalizePromptForMatch(rawText);
  if (!norm) return false;
  if (
    /^(?:(?:hola+|buenas+|hey+)\s+)?(?:como estas|como vas|como andas|como te va|como te llamas|como funcionas|como ves|como es posible|como me veo)\b/.test(
      norm
    )
  ) {
    return false;
  }
  if (
    /\b(tu opinion|que opinas|que piensas|te parece|como ves|lo mejor de|lo peor de)\b/.test(norm) &&
    !/\b(que es|que son|como son|como es|caracteristicas|como funciona)\b/.test(norm)
  ) {
    return false;
  }
  if (
    /\bcomo\s+(?:es|son)\s+(?:el|la|los|las|un|una)\s+(?!posible\b|que\b|asi\b|tu\b|yo\b)[a-z0-9]{2,}/.test(
      norm
    )
  ) {
    return true;
  }
  if (
    /\b(que caracteristicas tiene|que caracteristicas tienen|cuales son las caracteristicas|como viven|que comen|de que se alimentan|cuanto viven|como se reproducen|donde habitan|de que trata|para que sirve\s+(?:el|la|los|las)|como funciona\s+(?:el|la|los|las|un|una)|que es\s+(?:el|la|un|una)\s+(?!esto\b|eso\b|aquello\b|nada\b)[a-z0-9]{3,}|que son\s+(?:los|las)\s+[a-z0-9]{3,})\b/.test(
      norm
    )
  ) {
    return true;
  }
  return false;
}

function looksLikeSearchableTopic(rawText: string): boolean {
  const norm = normalizePromptForMatch(rawText);
  if (
    /\b(tu opinion|cual es tu opinion|que opinas|que piensas|te parece|como ves|tu postura|eso que dijiste|por que dijiste|por que dudas|suenas|pareces)\b/.test(
      norm
    ) &&
    !/\b(busca|buscalo|buscala|investiga|averigua|verifica|confirma|fuente|fuentes|presidente|presidenta|elecciones|capital|habitantes|en que ano|cuantos)\b/.test(
      norm
    )
  ) {
    return false;
  }
  if (isDescriptiveWorldQuestion(rawText)) {
    return true;
  }
  return /\b(busca|buscalo|buscala|buscame|buscar|investiga|investigalo|investigala|investigar|averigua|averigualo|averiguar|verifica|verificalo|verificar|confirma|confirmalo|confirmar|comprueba|comprobalo|indaga|quien es|quienes son|quien fue|quien gano|quien gobierna|quien ocupa|que es|que son|cual es|cuales son|que significa|como funciona|como evoluciono|cuando fue|cuando es|cuando ocurrio|cuando termino|cuando empezo|cuando nacio|cuando murio|cuando se fundo|cuando se construyo|en que fecha|en que ano|donde queda|donde esta|cuanto cuesta|precio|cotizacion|dolar|clima|temperatura|pronostico|noticia|noticias|presidente|presidenta|primer ministro|primera ministra|canciller|capital|poblacion|habitantes|moneda|actual|actualmente|reciente|2024|2025|2026|2027|wikipedia|wikidata|github|openalex|hacker news|historia de|definicion de|datos sobre|comparativa|estadistica|porcentaje|fuente|fuentes|enlace|enlaces|referencia|investigacion|estudio|estudios|energia|fotosintesis|cuentame sobre|hablame de|que sabes de)\b/.test(
    norm
  );
}

const KNOWN_GEO_OR_ENTITY_RE =
  /^(?:colombia|brasil|brazil|mexico|argentina|chile|peru|ecuador|venezuela|uruguay|bolivia|paraguay|panama|costa rica|estados unidos|ee\.?\s*uu\.?|usa|reino unido|espana|francia|alemania|italia|portugal|japon|china|canada|rusia|india|australia|el salvador|guatemala|honduras|nicaragua|republica dominicana|cuba|puerto rico|suiza|suecia|noruega|ucrania|israel|corea del sur|corea del norte|bogota|medellin|cali|madrid|barcelona|buenos aires|ciudad de mexico|lima|santiago|quito|caracas|washington|paris|londres|tokio|roma|berlin|202[4-9]|2030)$/i;

function extractPrepositionalQualifier(rawText: string): { isYear: boolean; value: string } | null {
  const trimmed = rawText.replace(/[¿?¡!.,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const norm = normalizePromptForMatch(trimmed);
  if (!norm || norm.length > 52) return null;
  const words = norm.split(' ');
  if (words.length > 6) return null;

  // Descartar verbos o preguntas nuevas completas
  if (
    /\b(soy|eres|es|son|fue|fueron|tengo|tienes|tiene|quiero|quieres|puedo|puedes|crea|dibuja|compone|hola|gracias|chiste|consejo|ideas)\b/.test(
      norm
    )
  ) {
    return null;
  }

  const prepMatch = trimmed.match(
    /^(?:(?:pero|y|o)\s+)?(?:el|la|los|las)?\s*(?:de|del|en|para|sobre|respecto a)\s+(.+)$/i
  );
  if (prepMatch?.[1]) {
    const candidate = prepMatch[1]
      .replace(/^(?:el|la|los|las)\s+/i, '')
      .trim();
    const normCand = normalizePromptForMatch(candidate);
    if (!candidate || candidate.length < 2 || /^(?:esto|eso|aquello|algo|nada|aqui|alla|persona|la persona)$/.test(normCand)) {
      return null;
    }
    return {
      isYear: /^20[2-3]\d$/.test(normCand),
      value: candidate,
    };
  }

  if (KNOWN_GEO_OR_ENTITY_RE.test(norm)) {
    return {
      isYear: /^20[2-3]\d$/.test(norm),
      value: trimmed,
    };
  }

  return null;
}

function isDetailClarificationFollowUp(rawText: string): {
  isDetail: boolean;
  asksPersonOrName: boolean;
  aspectLabel: string;
} {
  const trimmed = rawText.replace(/[¿?¡!.,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const norm = normalizePromptForMatch(trimmed);
  if (!norm || norm.length > 52 || norm.split(' ').length > 6) {
    return { isDetail: false, asksPersonOrName: false, aspectLabel: '' };
  }

  if (
    /^(?:(?:y|pero|dime|solo|el|la|su|cual es|como se llama)\s+)*(?:nombre(?:\s+completo)?(?:\s+de\s+la\s+persona)?|la persona|su nombre|quien es(?:\s+la\s+persona)?|como se llama|el actual|la actual|titular actual|mandatario actual|presidente actual)$/i.test(
      norm
    )
  ) {
    return { isDetail: true, asksPersonOrName: true, aspectLabel: 'nombre' };
  }

  if (
    /^(?:(?:y|dime|su|la|el|en que|desde que)\s+)*(?:fecha|ano|desde cuando|cuando asumio|capital|poblacion|habitantes|moneda|idioma|idiomas|historia|resumen|mas detalles|detalle|detalles|contexto|cargo exacto)$/i.test(
      norm
    )
  ) {
    return { isDetail: true, asksPersonOrName: false, aspectLabel: trimmed };
  }

  return { isDetail: false, asksPersonOrName: false, aspectLabel: '' };
}

function mergePriorTopicWithQualifier(
  priorTopic: string,
  qualifier: { isYear: boolean; value: string }
): string {
  const cleanPrior = priorTopic.trim();
  const hasQuestionMark = cleanPrior.endsWith('?');
  const baseNoPunct = cleanPrior.replace(/[?!.]+$/, '').trim();

  if (qualifier.isYear) {
    const replacedYear = baseNoPunct.replace(/\b20[1-3]\d\b/, qualifier.value);
    const merged =
      replacedYear !== baseNoPunct ? replacedYear : `${baseNoPunct} en ${qualifier.value}`;
    return hasQuestionMark ? `${merged}?` : merged;
  }

  const trailingEntityRe =
    /\b(?:de|del|en|para|sobre)\s+(?:los\s+|las\s+|la\s+|el\s+)?([A-ZÁÉÍÓÚÜÑa-záéíóúüñ0-9.-]+(?:\s+(?:de|del|la|los|las|y|[A-ZÁÉÍÓÚÜÑa-záéíóúüñ0-9.-]+)){0,3})\s*$/;
  let merged = baseNoPunct;
  if (trailingEntityRe.test(baseNoPunct)) {
    merged = baseNoPunct.replace(trailingEntityRe, `de ${qualifier.value}`);
  } else {
    merged = `${baseNoPunct} de ${qualifier.value}`;
  }
  return hasQuestionMark ? `${merged}?` : merged;
}

function mergePriorTopicWithDetailAspect(
  priorTopic: string,
  detail: { asksPersonOrName: boolean; aspectLabel: string }
): string {
  const cleanPrior = priorTopic.trim();
  if (detail.asksPersonOrName) {
    // Si el tema previo ya pregunta por quién ocupa un cargo o persona, conservar la pregunta limpia optimiza la búsqueda
    if (
      /\b(quien es|quien gobierna|quien ocupa|presidente|presidenta|primer ministro|primera ministra|alcalde|gobernador|canciller)\b/i.test(
        normalizePromptForMatch(cleanPrior)
      )
    ) {
      return cleanPrior;
    }
    return `Nombre de ${cleanPrior.replace(/[¿?¡!]+/g, '').trim()}`;
  }

  const normAspect = normalizePromptForMatch(detail.aspectLabel);
  if (/\b(capital|poblacion|habitantes|moneda|idioma|idiomas)\b/.test(normAspect)) {
    const trailingEntity = cleanPrior
      .replace(/[?!.]+$/, '')
      .match(/\b(?:de|del|en)\s+(.+)$/i);
    if (trailingEntity?.[1]) {
      return `¿Cuál es ${normAspect} de ${trailingEntity[1].trim()}?`;
    }
  }

  return `${cleanPrior.replace(/[?!.]+$/, '').trim()} (${detail.aspectLabel})`;
}

function extractActiveEntityFromTopic(topic?: string): string | undefined {
  if (!topic) return undefined;
  const cleanNoParens = topic.replace(/\s*\([^)]+\)\s*$/g, '').trim();
  const fromContextExtractor = extractEntityFromTopic(cleanNoParens);
  if (fromContextExtractor) return fromContextExtractor;

  const clean = cleanNoParens.replace(/^[¿¡]+|[¿?¡!.]+$/g, '').trim();
  const whoMatch = clean.match(/^(?:qui[eé]n\s+(?:es|fue|era))\s+(?:el\s+|la\s+)?(.+)$/i);
  if (whoMatch?.[1]) {
    const rawWho = whoMatch[1].trim();
    const isOfficeWithTarget =
      /^(?:presidente|presidenta|primer ministro|primera ministra|alcalde|alcaldesa|gobernador|gobernadora|mandatario|mandataria|jefe|titular|canciller|rey|reina|papa)\b.+\b(?:de|del|en)\s+/i.test(
        normalizePromptForMatch(rawWho)
      );
    if (!isOfficeWithTarget && rawWho.split(/\s+/).length <= 5) {
      return sanitizeExtractedEntity(rawWho);
    }
  }
  return undefined;
}

function resolveExplicitClarificationOrCorrection(
  trimmed: string,
  activePriorTopic: string,
  priorEntity?: string
): FollowUpSearchResolution | null {
  const clarificationMatch = trimmed.match(
    /^(?:no[,.]?\s*)?(?:me refiero a(?:l)?|hablo de(?:l)?|hablaba de(?:l)?|digo|quiero decir|en realidad(?:\s+es|\s+pregunto)?(?:\s+sobre|\s+de|\s+por)?|para aclarar[,:]?|aclaro que(?:\s+hablo|\s+me refiero)?(?:\s+de|\s+a)?|mejor(?:\s+dime|\s+sobre|\s+de)?|cambiando a)\s+(.+)$/i
  );
  if (!clarificationMatch?.[1]) {
    return null;
  }

  const rawTarget = clarificationMatch[1].replace(/[¿?¡!.]+$/g, '').trim();
  const cleanTarget =
    rawTarget.replace(/^(?:que\s+)?(?:el|la|los|las|al|del|a|de|sobre)\s+/i, '').trim() || rawTarget;
  if (!cleanTarget || cleanTarget.length < 2) {
    return null;
  }

  const normTarget = normalizePromptForMatch(cleanTarget);
  const extractedQuoted = extractQuotedPhrases(trimmed);
  const isClarifiedRemarkOrQuote =
    extractedQuoted.length > 0 ||
    /\b(comentario|frase|cita|discurso|declaracion|dicho)\s+(?:de|del|sobre|acerca de)\b/.test(
      normTarget
    );

  if (isClarifiedRemarkOrQuote) {
    const commentEntity = extractActiveEntityFromTopic(trimmed) ?? priorEntity;
    return {
      isSearchIntent: false,
      isFollowUpWithoutSubject: false,
      isRefinement: true,
      isClarification: true,
      resolvedQuery: trimmed,
      activeTopic: activePriorTopic,
      ...(commentEntity ? { activeEntity: commentEntity } : {}),
      clarifiedDetail: cleanTarget,
      needsTopicClarification: false,
      resolvedFromHistory: true,
    };
  }

  const priorIsSearchable = looksLikeSearchableTopic(activePriorTopic) || looksLikeSearchableTopic(trimmed);

  // Reemplazo directo de país/ciudad/año ("No, me refiero a Brasil", "Digo en 2026")
  if (KNOWN_GEO_OR_ENTITY_RE.test(normTarget) && priorIsSearchable) {
    const merged = mergePriorTopicWithQualifier(activePriorTopic, {
      isYear: /^20[2-3]\d$/.test(normTarget),
      value: cleanTarget,
    });
    return {
      isSearchIntent: true,
      isFollowUpWithoutSubject: false,
      isRefinement: true,
      isClarification: true,
      resolvedQuery: merged,
      activeTopic: activePriorTopic,
      activeEntity: cleanTarget,
      clarifiedDetail: cleanTarget,
      needsTopicClarification: false,
      resolvedFromHistory: true,
    };
  }

  const basePrior = activePriorTopic.replace(/[¿?¡!.]+$/g, '').trim();
  const scopeNounRe =
    /\b(eleccion|elecciones|presidencial|presidenciales|congreso|senado|resultado|resultados|voto|votos|economia|inflacion|capital|poblacion|moneda|declaracion|declaraciones|discurso|comentario|comentarios|frase|frases|cita|dicho|postura|propuesta|reforma|principiante|pesos|presas|pesas|presupuesto|familia|ninos|trabajo|estudio|salud|precio|fechas?)\b/;

  // Si aclara un aspecto/subtema ("Me refiero a las presidenciales", "Me refiero a sin pesas"), conserva tema + entidad
  if (
    scopeNounRe.test(normTarget) ||
    !priorIsSearchable ||
    /^(?:al|a la|a las|a los)\s+/i.test(rawTarget)
  ) {
    const merged = `${basePrior} — ${cleanTarget}`;
    return {
      isSearchIntent: priorIsSearchable,
      isFollowUpWithoutSubject: false,
      isRefinement: true,
      isClarification: true,
      resolvedQuery: merged,
      activeTopic: activePriorTopic,
      ...(priorEntity ? { activeEntity: priorEntity } : {}),
      clarifiedDetail: cleanTarget,
      needsTopicClarification: false,
      resolvedFromHistory: true,
    };
  }

  // Reemplazo o aclaración de entidad explícita ("No, hablo de Gustavo Petro") manteniendo el marco de la pregunta previa
  const merged =
    priorEntity && cleanTarget.split(/\s+/).length <= 5 && !/["'«»]/.test(cleanTarget)
      ? `${basePrior.replace(new RegExp(priorEntity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), cleanTarget)}`
      : `${basePrior}: ${cleanTarget}`;
  return {
    isSearchIntent: priorIsSearchable,
    isFollowUpWithoutSubject: false,
    isRefinement: true,
    isClarification: true,
    resolvedQuery: merged === basePrior ? `${basePrior}: ${cleanTarget}` : merged,
    activeTopic: activePriorTopic,
    activeEntity: cleanTarget,
    clarifiedDetail: cleanTarget,
    needsTopicClarification: false,
    resolvedFromHistory: true,
  };
}

function resolveSingleStepAgainstTopic(
  rawMessage: string,
  activePriorTopic?: string,
  activePriorEntity?: string
): FollowUpSearchResolution {
  const trimmed = rawMessage.trim();
  const plain = normalizePromptForMatch(trimmed)
    .replace(/[¿?¡!,.;:()"']+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!trimmed || isTrivialGreetingOrReaction(trimmed)) {
    return {
      isSearchIntent: false,
      isFollowUpWithoutSubject: false,
      resolvedQuery: trimmed,
      ...(activePriorTopic ? { activeTopic: activePriorTopic } : {}),
      ...(activePriorEntity ? { activeEntity: activePriorEntity } : {}),
      needsTopicClarification: false,
      resolvedFromHistory: false,
    };
  }

  // Aclaraciones o correcciones directas ("Me refiero a...", "No, hablo de...", "Digo...")
  if (activePriorTopic) {
    const clarified = resolveExplicitClarificationOrCorrection(
      trimmed,
      activePriorTopic,
      activePriorEntity
    );
    if (clarified) {
      return clarified;
    }
  }

  // Aclaración implícita de comentario/frase con o sin cita ("El comentario de Petro sobre 'si el pueblo quiere'")
  const confirmedCheck = extractUserConfirmedStatements(trimmed);
  if (confirmedCheck.isClarifiedQuoteOrRemark) {
    const commentEntity = extractActiveEntityFromTopic(trimmed) ?? activePriorEntity;
    return {
      isSearchIntent: /\b(busca|buscalo|buscala|investiga|verifica|confirma|averigua)\b/.test(plain),
      isFollowUpWithoutSubject: false,
      isRefinement: Boolean(activePriorTopic),
      isClarification: true,
      resolvedQuery: trimmed,
      ...(activePriorTopic ? { activeTopic: activePriorTopic } : { activeTopic: trimmed }),
      ...(commentEntity ? { activeEntity: commentEntity } : {}),
      clarifiedDetail: trimmed.replace(/[¿?¡!]+/g, '').trim(),
      needsTopicClarification: false,
      resolvedFromHistory: Boolean(activePriorTopic),
    };
  }

  const hasSearchOrVerifyVerb =
    /\b(busca|buscalo|buscala|buscame|buscar|investiga|investigalo|investigala|investigar|averigua|averigualo|averiguar|verifica|verificalo|verificar|confirma|confirmalo|confirmar|comprueba|comprobalo|revisa|indaga|rebusca|consulta)\b/.test(
      plain
    );
  const hasDoubtOrInsistenceCue =
    /^(?:pero\s+)?(?:y\s+)?(seguro|segura|estas seguro|estas segura|en serio|de verdad|cierto|neta|enserio|a ver|otra vez|intenta de nuevo|busca mejor|confirma eso|verifica eso|no encontraste nada)\b/.test(
      plain
    ) ||
    (plain.length <= 42 &&
      /\b(seguro|segura|en serio|de verdad|confirma|verifica|buscalo|buscala|investiga)\b/.test(
        plain
      ));

  const residualTokens = extractResidualSubjectTokens(trimmed);
  const isFollowUpWithoutSubject =
    residualTokens.length === 0 &&
    plain.length <= 105 &&
    (hasSearchOrVerifyVerb || hasDoubtOrInsistenceCue);

  if (isFollowUpWithoutSubject) {
    if (activePriorTopic) {
      return {
        isSearchIntent: true,
        isFollowUpWithoutSubject: true,
        resolvedQuery: activePriorTopic,
        activeTopic: activePriorTopic,
        ...(activePriorEntity ? { activeEntity: activePriorEntity } : {}),
        needsTopicClarification: false,
        resolvedFromHistory: true,
      };
    }
    return {
      isSearchIntent: hasSearchOrVerifyVerb,
      isFollowUpWithoutSubject: true,
      resolvedQuery: trimmed,
      needsTopicClarification: true,
      resolvedFromHistory: false,
    };
  }

  // Continuaciones anafóricas o con pronombres/preguntas sin sujeto explícito ("¿Qué declaró él ayer?", "¿Y ahora qué hace?", "Y ahora qué hace el man?")
  const safePriorEntity = sanitizeExtractedEntity(activePriorEntity);
  const hasAnaphoricRef =
    /\b(eso|ese tema|esa persona|ese comentario|esa frase|lo mismo|lo anterior|el mismo|el man|la man|ese man|esa man|este man|esta man|el tipo|la tipa|ese tipo|esa tipa|el senor|la senora|ahora que hace|y ahora que hace|y que hace|que hace|que hace ahora|que hace actualmente|que esta haciendo|a que se dedica|que cargo tiene|que cargo ocupa|sigue siendo|cuantos anos tiene|que edad tiene|donde nacio|de donde es|que estudio|su gobierno|su gestion|su mandato|sus medidas|sus propuestas|a que se refiere|a que se referia|que quiso decir|por que lo dijo|por que dijo|que significa eso)\b/.test(
      plain
    ) ||
    /\b(declaro|dijo|afirmo|anuncio|paso|ocurrio|quedo|gano|aprobo|veto|hace|hizo|trabaja|dedica)\s+(?:el|ella|eso)\b/.test(
      plain
    ) ||
    (/^(?:y\s+)?(?:que|cual|como|cuando|donde|es verdad|es cierto)\s+(?:dijo|declaro|afirmo|anuncio|paso|ocurrio|quedo|resultado|gano|aprobo|medidas|retos|propuestas|hace|esta haciendo)\b/.test(
      plain
    ) &&
      plain.length <= 72);
  if (activePriorTopic && plain.length <= 96 && hasAnaphoricRef) {
    const isOpinionFollowUp =
      /\b(tu opinion|cual es tu opinion|que opinas|que piensas|te parece|como ves|tu postura)\b/.test(plain) &&
      !hasSearchOrVerifyVerb;
    if (isOpinionFollowUp) {
      return {
        isSearchIntent: false,
        isFollowUpWithoutSubject: false,
        isRefinement: false,
        resolvedQuery: trimmed,
        activeTopic: activePriorTopic,
        ...(safePriorEntity ? { activeEntity: safePriorEntity } : {}),
        needsTopicClarification: false,
        resolvedFromHistory: true,
      };
    }

    const anchor = safePriorEntity || activePriorTopic.replace(/[¿?¡!.]+$/g, '').trim();
    let replaced = trimmed
      .replace(
        /(^|\s)(?:ese tema|esa persona|lo mismo|lo anterior|el mismo|el man|ese man|este man|la man|esa man|el tipo|ese tipo|la tipa|esa tipa|el señ?or|la señ?ora|eso|él|ella)(?=$|\s|[?!.,;:])/gi,
        `$1${anchor}`
      )
      .replace(
        /(^|\s)su\s+(gobierno|gesti[oó]n|mandato|administraci[oó]n|partido|carrera|edad|cargo|vida)(?=$|\s|[?!.,;:])/gi,
        `$1$2 de ${anchor}`
      )
      .trim();

    let resolvedQuery: string;
    if (replaced !== trimmed && replaced.toLowerCase().includes(anchor.toLowerCase())) {
      resolvedQuery = replaced;
    } else if (!trimmed.toLowerCase().includes(anchor.toLowerCase())) {
      const hasQuestionMark = /\?$/.test(trimmed);
      const body = trimmed.replace(/[?]+$/, '').trim();
      resolvedQuery = safePriorEntity
        ? `${body} ${anchor}${hasQuestionMark ? '?' : ''}`
        : `${body} (${anchor})`;
    } else {
      resolvedQuery = trimmed;
    }
    return {
      isSearchIntent:
        looksLikeSearchableTopic(activePriorTopic) ||
        looksLikeSearchableTopic(trimmed) ||
        /\b(declaro|dijo|afirmo|anuncio|paso|ocurrio|quedo|resultado|gano|aprobo|verdad|cierto|hace|haciendo|dedica|cargo|ocupa|trabaja|actualmente|ahora|edad|anos|nacio|estudio|medidas)\b/.test(
          plain
        ),
      isFollowUpWithoutSubject: false,
      isRefinement: true,
      resolvedQuery,
      activeTopic: activePriorTopic,
      ...(safePriorEntity ? { activeEntity: safePriorEntity } : {}),
      clarifiedDetail: trimmed,
      needsTopicClarification: false,
      resolvedFromHistory: true,
    };
  }

  // Seguimiento de detalle o aclaración ("Nombre de la persona", "Su nombre", "Población", etc.)
  const detailCheck = isDetailClarificationFollowUp(trimmed);
  if (detailCheck.isDetail) {
    if (activePriorTopic && looksLikeSearchableTopic(activePriorTopic)) {
      return {
        isSearchIntent: true,
        isFollowUpWithoutSubject: false,
        isRefinement: true,
        resolvedQuery: mergePriorTopicWithDetailAspect(activePriorTopic, detailCheck),
        activeTopic: activePriorTopic,
        ...(activePriorEntity ? { activeEntity: activePriorEntity } : {}),
        clarifiedDetail: detailCheck.aspectLabel,
        needsTopicClarification: false,
        resolvedFromHistory: true,
      };
    }
    if (detailCheck.asksPersonOrName && !activePriorTopic) {
      return {
        isSearchIntent: false,
        isFollowUpWithoutSubject: true,
        resolvedQuery: trimmed,
        needsTopicClarification: true,
        resolvedFromHistory: false,
      };
    }
  }

  // Seguimiento geográfico / entidad / año ("De Brasil", "¿Y de México?", "Brasil", "En 2026")
  const qualifier = extractPrepositionalQualifier(trimmed);
  if (qualifier && activePriorTopic && looksLikeSearchableTopic(activePriorTopic)) {
    return {
      isSearchIntent: true,
      isFollowUpWithoutSubject: false,
      isRefinement: true,
      resolvedQuery: mergePriorTopicWithQualifier(activePriorTopic, qualifier),
      activeTopic: activePriorTopic,
      activeEntity: qualifier.value,
      clarifiedDetail: qualifier.value,
      needsTopicClarification: false,
      resolvedFromHistory: true,
    };
  }

  return {
    isSearchIntent: hasSearchOrVerifyVerb,
    isFollowUpWithoutSubject: false,
    resolvedQuery: trimmed,
    ...(activePriorTopic ? { activeTopic: activePriorTopic } : {}),
    ...(activePriorEntity ? { activeEntity: activePriorEntity } : {}),
    needsTopicClarification: false,
    resolvedFromHistory: false,
  };
}

export function resolveFollowUpSearchIntent(
  rawMessage: string,
  history?: Array<{ role: 'user' | 'assistant'; text: string }>
): FollowUpSearchResolution {
  let activePriorTopic: string | undefined;
  let activePriorEntity: string | undefined;

  if (Array.isArray(history) && history.length > 0) {
    for (const turn of history) {
      if (!turn || turn.role !== 'user') continue;
      const candidate = turn.text.trim();
      if (!candidate || isTrivialGreetingOrReaction(candidate)) continue;
      const stepRes = resolveSingleStepAgainstTopic(candidate, activePriorTopic, activePriorEntity);
      if (stepRes.resolvedFromHistory) {
        activePriorTopic = stepRes.resolvedQuery;
        activePriorEntity = sanitizeExtractedEntity(
          stepRes.activeEntity ?? extractActiveEntityFromTopic(stepRes.resolvedQuery) ?? activePriorEntity
        );
      } else if (
        extractResidualSubjectTokens(candidate).length > 0 ||
        looksLikeSearchableTopic(candidate)
      ) {
        activePriorTopic = candidate;
        activePriorEntity = sanitizeExtractedEntity(
          extractActiveEntityFromTopic(candidate) ?? activePriorEntity
        );
      }
    }
  }

  return resolveSingleStepAgainstTopic(rawMessage, activePriorTopic, activePriorEntity);
}

export interface ChatIntentClassification {
  intentClass: TitanChatIntentClass;
  cleanMessage: string;
  collapsedGreeting: string;
  followUpIntent: FollowUpSearchResolution;
  fourCores: TitanFourCoreActivation;
}

export function classifyChatMessageIntent(
  rawMessage: string,
  options?: {
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    attachment?: TitanChatAttachmentPayload;
    precomputedFollowUp?: FollowUpSearchResolution;
    fourCores?: TitanFourCoreActivation;
  }
): ChatIntentClassification {
  const parsedNotice = parseAttachmentNoticeFromMessage(rawMessage);
  const cleanMessage = parsedNotice.cleanMessage.trim();
  const attachment = options?.attachment ?? parsedNotice.parsedAttachment;
  const norm = normalizePromptForMatch(cleanMessage);
  const plain = norm.replace(/[¿?¡!,.;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const collapsedGreeting = normalizeGreetingForMatch(cleanMessage);
  const followUpIntent =
    options?.precomputedFollowUp ?? resolveFollowUpSearchIntent(cleanMessage, options?.history);
  const fourCores = options?.fourCores ?? classifyFourCoreRouting(cleanMessage);

  const buildResult = (intentClass: TitanChatIntentClass): ChatIntentClassification => ({
    intentClass,
    cleanMessage,
    collapsedGreeting,
    followUpIntent,
    fourCores,
  });

  if (attachment) {
    return buildResult('attachment');
  }

  const mathExpr = norm.replace(/[¿?¡!]+/g, '').replace(/\s*=\s*$/, '').trim();
  if (/^(?:cuanto es\s*)?-?\d+(?:\.\d+)?\s*[+\-*/x]\s*-?\d+(?:\.\d+)?$/.test(mathExpr)) {
    return buildResult('arithmetic');
  }

  if (
    /(?:^|\b)(?:que dia es(?:\s+hoy)?|fecha de hoy|dia de hoy|que hora es(?:\s+hoy)?|que fecha es(?:\s+hoy)?)\b/.test(
      plain
    )
  ) {
    return buildResult('current-datetime');
  }

  if (
    /^(h?ola|buenas|buenos dias|buenas tardes|buenas noches|wenas|que tal|que mas|que hubo|quiubo|hey|ey|saludos)\b/.test(
      collapsedGreeting
    ) &&
    collapsedGreeting.length <= 42
  ) {
    return buildResult('greeting');
  }

  if (
    /^(?:(?:h?ola|hey|ey|buenas)\s+)?(?:como estas|como vas|todo bien|como andas|bien y tu|bien y vos|bien y usted|todo en orden|que haces|como te va)(?:\s+titan)?$/.test(
      collapsedGreeting
    ) ||
    /^(bien|muy bien|super bien|excelente|todo bien|genial)\s+(y tu|y vos|y usted)\b/.test(
      collapsedGreeting
    )
  ) {
    return buildResult('status-check');
  }

  if (
    /^(?:que\s+)?(chimba|nota|bacano|chevere|brutal|genial|excelente|increible|super|tremendo|perfecto|crack|maquina|teso|buenisimo|me encanta|que bueno|jaja+|haha+|jeje+|uf+|wao+|wow+|ok|vale|listo|dale|de una|claro|aja)\b/.test(
      collapsedGreeting
    ) &&
    collapsedGreeting.length <= 45
  ) {
    return buildResult('short-reaction');
  }

  if (/^(gracias|muchas gracias|mil gracias|te lo agradezco|excelente gracias)\b/.test(collapsedGreeting)) {
    return buildResult('gratitude');
  }

  if (/^(adios|chao|hasta luego|nos vemos|bye|me voy)\b/.test(collapsedGreeting)) {
    return buildResult('farewell');
  }

  if (/\b(quien eres|como te llamas|que eres|que puedes hacer|para que sirves|como funcionas)\b/.test(norm)) {
    return buildResult('identity-capabilities');
  }

  if (
    /\b(chiste|broma|hazme reir|algo gracioso)\b/.test(norm) &&
    !/\b(no es chiste|no es broma|hablo en serio|no estoy bromeando)\b/.test(norm)
  ) {
    return buildResult('joke');
  }

  if (
    followUpIntent.needsTopicClarification ||
    /^(esto|eso|aquello|algo|por que|porque|y eso|y entonces|a ver|dime|cuentame|explica|explicame|m+|eh+)$/.test(
      collapsedGreeting
    )
  ) {
    return buildResult('clarification-needed');
  }

  const activeCoreSet = new Set(fourCores.activeCores);
  if (activeCoreSet.has('programacion')) {
    return buildResult('technical-code');
  }
  if (activeCoreSet.has('soluciones-errores')) {
    return buildResult('technical-error');
  }
  if (activeCoreSet.has('one-piece-juego')) {
    return buildResult('one-piece-game');
  }

  const confirmed = extractUserConfirmedStatements(cleanMessage);
  if (confirmed.isAssertionOrConfirmation || confirmed.isClarifiedQuoteOrRemark) {
    return buildResult('clarification-quote-or-premise');
  }

  if (
    /\b(por que dudas|te echaste para atras|echaste para atras|suenas mecanico|suenas robotico|suenas como bot|pareces bot|pareces un bot|no me repitas|siempre dices lo mismo|por que dijiste eso|por que respondes asi|tu que piensas|que piensas tu|y tu que opinas|que opinas tu)\b/.test(
      norm
    )
  ) {
    return buildResult('meta-pushback');
  }

  if (
    !/\b(programar|codigo|typescript|javascript|python|algoritmo|funcion|api|juego en)\b/.test(norm) &&
    /\b(crea|crear|genera|generar|dibuja|dibujar|ilustra|ilustrar|compone|componer|sintetiza)\b/.test(norm) &&
    /\b(imagen|imagenes|ilustracion|dibujo|pintura|boceto|portada|musica|cancion|pista|banda sonora|partitura|audio|diapositiva|diapositivas|presentacion|canvas)\b/.test(
      norm
    )
  ) {
    return buildResult('creative-request');
  }

  const targetQuery = followUpIntent.resolvedFromHistory ? followUpIntent.resolvedQuery : cleanMessage;
  if (isDescriptiveWorldQuestion(targetQuery)) {
    return buildResult('descriptive-definition');
  }

  if (followUpIntent.isSearchIntent || looksLikeSearchableTopic(targetQuery)) {
    return buildResult('factual-or-current-query');
  }

  if (
    /\b(canvas|diapositiva|diapositivas|presentacion|coordinar|organizar un proyecto|planificar|checklist|etapas|flujo de trabajo)\b/.test(
      norm
    )
  ) {
    return buildResult('coordination-task');
  }

  const asksIdeasOrPlan =
    (/\b(redacta|redactame|escribe|escribeme|dame ideas|lluvia de ideas|dame un consejo|que me recomiendas|que sugieres|recomiendame|sugiereme|ayudame a|como puedo|como hago para|organizar mi|organizar la|armar un plan|hacer un plan|plan para|rutina para)\b/.test(
      norm
    ) ||
      /\b(organizo|organizar)\s+(?:mi|la|el)\s+(?:semana|dia|tiempo|rutina|estudio|trabajo|agenda)\b/.test(
        norm
      ) ||
      (/\b(consejo|ideas|recomienda|sugiere)\b/.test(norm) &&
        !/\b(que opinas|tu opinion|me parece|creo que|siento que)\b/.test(norm)));
  if (asksIdeasOrPlan) {
    return buildResult('advice-or-ideas');
  }

  const isOpinionOrSkepticism =
    /\b(creo que|yo creo|pienso que|yo pienso|me parece|opino|siento que|para mi|a veces pienso|no estoy seguro|no estoy segura|dudo que|no me convence|no creo que|tampoco|qué locura|que locura|que pereza|que rabia|me da risa|curioso que|la gente|hoy en dia|ultimamente)\b/.test(
      norm
    );
  const isOpenWhyOrHow =
    cleanMessage.includes('?') &&
    /\b(por que|como ves|que opinas|tu opinion|tu postura|que piensas|te parece|sera que|vale la pena|valdra la pena)\b/.test(
      norm
    );
  const mentionsFoodOrDrink =
    /\b(cafe|cafecito|cafe con leche|tinto|expreso|capuchino|latte|te|desayuno|almuerzo|comida|cena|pan|leche|jugo|cerveza|agua)\b/.test(
      norm
    );
  const hasExplicitPersonalEventOrMood =
    /\b(me compre|compre|ayer fui|hoy me|me tome|me paso|estoy cansado|estoy cansada|agotado|estresado|me gusta|me encanta|ando pensando|estuve pensando|quiero empezar|empece|estrene|guitarra|acustica)\b/.test(
      norm
    ) &&
    !(mentionsFoodOrDrink && !/\b(guitarra|acustica|cansado|cansada|agotado|estresado|pelicula|libro|viaje|musica)\b/.test(norm));

  if ((isOpinionOrSkepticism || isOpenWhyOrHow) && !hasExplicitPersonalEventOrMood) {
    return buildResult('opinion-or-debate');
  }
  if (hasExplicitPersonalEventOrMood) {
    return buildResult('personal-experience');
  }

  return buildResult('casual-comment');
}

export function detectCustomPersonalityTraits(customText?: string): CustomPersonalityTraits {
  const clean = sanitizeCustomPersonalityInput(customText);
  if (!clean) {
    return {
      brief: false,
      formal: false,
      playful: false,
      mentor: false,
      bulleted: false,
    };
  }
  const norm = normalizePromptForMatch(clean);
  const brief = /\b(breve|corto|corta|concis[oa]|sin rodeos|pocas palabras|1 frase|directo|al grano)\b/.test(
    norm
  );
  const formal = /\b(formal|serio|seria|ejecutivo|ejecutiva|profesional|usted|academico|respetuoso|sobrio)\b/.test(
    norm
  );
  const playful = /\b(chistoso|divertido|gracioso|alegre|humor|bromista|energico|entusiasta|relajado|parcero|amigo)\b/.test(
    norm
  );
  const mentor = /\b(mentor|sereno|profesor|didactico|paciente|ejemplo|ejemplos|paso a paso|profundo|reflexivo)\b/.test(
    norm
  );
  const bulleted = /\b(lista|listas|vinetas|puntos|esquema|resumen|bullets)\b/.test(norm);

  return {
    brief,
    formal,
    playful,
    mentor,
    bulleted,
    customCue: clean,
  };
}

export function parseAttachmentNoticeFromMessage(rawMessage: string): {
  cleanMessage: string;
  parsedAttachment?: TitanChatAttachmentPayload;
} {
  const trimmed = rawMessage.trim();
  const match = trimmed.match(
    /\n?\[Adjunto\s+(Fotos|Cámara|Camara|Archivos)\s*:\s*([^\]]+?)(?:\s+[—-]\s+([^\]]+))?\]\s*$/i
  );
  if (!match) {
    return { cleanMessage: trimmed };
  }
  const rawSource = match[1].toLowerCase();
  const source: TitanChatAttachmentPayload['source'] =
    rawSource === 'fotos'
      ? 'Fotos'
      : rawSource.startsWith('c')
        ? 'Cámara'
        : 'Archivos';
  const name = match[2].trim();
  const previewText = match[3]?.trim();
  const cleanMessage = trimmed.slice(0, match.index).trim();
  return {
    cleanMessage: cleanMessage || '¿Qué puedes ver en este adjunto?',
    parsedAttachment: {
      source,
      name,
      ...(previewText ? { previewText } : {}),
    },
  };
}

export function stripEncyclopedicBreadcrumbs(raw: string): string {
  if (!raw) return '';
  let text = raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\[recurso\]|\[almacen\]|\[ruta\]|\[reservado\]/gi, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/(?:^|\s)[#@][a-zA-Z0-9_áéíóúüñÁÉÍÓÚÜÑ-]+(?=\s|$|[.,;!?])/g, ' ')
    .replace(
      /(?:^|\s)[^.!?\n:]{2,110}\s*[-–|]\s*Wikipedia(?:,\s*(?:la enciclopedia libre|the free encyclopedia))?\s*:\s*/gi,
      ' '
    )
    .replace(
      /\s*[-–|]\s*Wikipedia(?:,\s*(?:la enciclopedia libre|the free encyclopedia))?/gi,
      ''
    )
    .replace(
      /\b(?:Wikipedia\s*\([A-Z]{2}\)|Wikidata|DBpedia|Crossref|DuckDuckGo IA|DuckDuckGo Instant Answer|Google News|Bing News|DW\.com)\s*:\s*/gi,
      ''
    )
    .replace(
      /\s*[-–—|]\s*(?:BBC News Mundo|BBC Mundo|BBC|El País|El Pais|CNN en Español|CNN|France 24|DW Español|DW(?:\.com)?|Infobae|Reuters|AFP|EFE|Swissinfo|Euronews|El Tiempo|La Nación|Clarín|Folha|G1|O Globo|EWTN News|AS Colombia|Di[aá]logo Pol[ií]tico|Facebook|YouTube)\b(?:\s*$|\s*([.,;]))/gi,
      '$1'
    )
    .replace(/\b(?:según|segun)\s+wikipedia\s+y\s+reportes\s+de\s+prensa\s+recientes[:,]?\s*/gi, '')
    .replace(/\breportes\s+de\s+prensa\s+recientes\b[:,]?\s*/gi, '')
    .replace(/\s*\(Q\d{2,10}\)/g, '')
    .replace(/\[\d{1,3}\]/g, '')
    .replace(/^[^()\n]{1,35}\)\s*,?\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Si quedó "Tema duplicado: Tema duplicado ..." o ": texto" al inicio, limpiar prefijo suelto
  text = text.replace(/^[:\-–|]+\s*/, '').trim();
  return text;
}

const NON_PERSON_PROPER_NOUN_RE =
  /^(?:colombia|brasil|brazil|mexico|argentina|chile|peru|ecuador|venezuela|estados unidos|reino unido|espana|francia|alemania|italia|japon|china|canada|bogota|medellin|cali|madrid|caracas|quito|lima|buenos aires|wikipedia|wikidata|dbpedia|el tiempo|el pais|la nacion|bbc news|cnn|france|dw|noticias|republica|congreso|senado|corte|gobierno|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|lunes|martes|miercoles|jueves|viernes|sabado|domingo)$/;

export function isOffTopicSearchSnippet(query: string, candidateText: string): boolean {
  const normQ = normalizePromptForMatch(query);
  const normC = normalizePromptForMatch(candidateText);
  if (!normC) return true;

  // Descartar desvíos hacia billetes/monedas/entretenimiento/anexos si la consulta no trata de eso
  const queryAsksCurrencyOrMedia =
    /\b(billete|billetes|moneda|monedas|dolar|dolares|euro|euros|peso|pesos|divisa|banknote|currency|numismat|pelicula|serie|telenovela|novela|cancion|album|videojuego|anexo|bandera|escudo|himno|codigo postal)\b/.test(
      normQ
    );

  if (
    !queryAsksCurrencyOrMedia &&
    /\b(billete|billetes|papel moneda|banknote|banknotes|numismat|dolar estadounidense|dolares estadounidenses|anexo:|anexo\s+de|serie de television|telenovela|album de estudio|banda sonora|codigo postal|prefijo telefonico)\b/.test(
      normC
    )
  ) {
    return true;
  }

  // En consultas de cargo político o titular actual, descartar artículos puramente sobre moneda/símbolos/himno
  const asksPoliticalOffice =
    /\b(presidente|presidenta|primer ministro|primera ministra|mandatario|mandataria|jefe de estado|canciller|gobernador|alcalde)\b/.test(
      normQ
    );
  if (
    asksPoliticalOffice &&
    !queryAsksCurrencyOrMedia &&
    /\b(moneda oficial|moneda de curso|bandera nacional|escudo nacional|himno nacional|retrato en el billete|cara del billete)\b/.test(
      normC
    )
  ) {
    return true;
  }

  // En consultas dirigidas a una persona específica (ej. "Gustavo Petro"), evitar contaminación con biografías o noticias centradas en un tercero (ej. "Jorge Mora")
  const namedPerson = !asksPoliticalOffice ? extractActiveEntityFromTopic(query) : undefined;
  const normNamedPerson = namedPerson ? normalizePromptForMatch(namedPerson) : '';
  if (
    namedPerson &&
    normNamedPerson &&
    !NON_PERSON_PROPER_NOUN_RE.test(normNamedPerson) &&
    /\b(quien es|quien fue|que hace|a que se dedica|que cargo|sobre|declaro|dijo|hizo|actualmente|ahora)\b/.test(normQ)
  ) {
    const personTokens = normNamedPerson
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !NON_PERSON_PROPER_NOUN_RE.test(t));
    if (personTokens.length > 0) {
      const mentionsQueriedPerson = personTokens.some((tok) => normC.includes(tok));
      const cleanCandHead = stripEncyclopedicBreadcrumbs(candidateText);
      const leadingOtherNameMatch = cleanCandHead.match(
        /^(?:["«]?(?:el|la)\s+[a-záéíóúüñ]{3,16}\s+)?([A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]{2,}\s+[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]{2,}(?:\s+[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]{2,})?)\b/
      );
      if (leadingOtherNameMatch?.[1]) {
        const leadingNorm = normalizePromptForMatch(leadingOtherNameMatch[1]);
        const leadingIsNonPerson = NON_PERSON_PROPER_NOUN_RE.test(leadingNorm);
        const leadingTokens = leadingNorm.split(/\s+/).filter((t) => t.length >= 4);
        const overlapsQueriedPerson = leadingTokens.some((lt) => personTokens.includes(lt));
        if (!leadingIsNonPerson && !overlapsQueriedPerson) {
          const restAfterLeader = normalizePromptForMatch(
            cleanCandHead.slice(leadingOtherNameMatch[0].length, leadingOtherNameMatch[0].length + 90)
          );
          if (
            !mentionsQueriedPerson ||
            /^\s*(?:es\s+un|es\s+una|fue|nacio|asumio|declaro|anuncio|critico|senalo|afirmo|respondio|comento|opino|lidera)\b/.test(
              restAfterLeader
            ) ||
            /^[^.!?\n]{2,45}:\s+/.test(cleanCandHead)
          ) {
            return true;
          }
        }
      }
      if (!mentionsQueriedPerson && /\b(fue|es un|es una|nacio|politico|periodista|escritor|actor|cantante|abogado|economista)\b/.test(normC)) {
        return true;
      }
    }
  }

  return false;
}

export function sanitizeFinalChatReply(raw: string): string {
  if (!raw) return '';
  return raw
    .split('\n')
    .map((line) => stripEncyclopedicBreadcrumbs(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanSnippetText(raw: string, maxLen = 220): string {
  const cleaned = stripEncyclopedicBreadcrumbs(raw);
  if (cleaned.length <= maxLen) return cleaned.trim();
  const wordSafe = cleaned.slice(0, maxLen).replace(/\s+\S*$/, '').trim();
  return wordSafe || cleaned.slice(0, maxLen).trim();
}

function buildCustomOpening(traits: CustomPersonalityTraits, fallbackDefault: string): string {
  if (traits.brief) return '';
  if (traits.formal) return '';
  return fallbackDefault;
}

function buildAttachmentReply(
  cleanMessage: string,
  attachment: TitanChatAttachmentPayload,
  personality: ResolvedTitanPersonality
): string {
  const traits = detectCustomPersonalityTraits(personality.customText);
  const meta = attachment.imageMetadata;
  const isImageAttachment =
    attachment.source === 'Fotos' ||
    attachment.source === 'Cámara' ||
    Boolean(meta) ||
    Boolean(attachment.mimeType?.startsWith('image/')) ||
    /\.(png|jpe?g|webp|gif|svg|bmp|avif|heic)$/i.test(attachment.name);

  const normMsg = normalizePromptForMatch(cleanMessage);
  const asksIdentity = /\b(que es|que ves|que hay|analiza|describe|revisa|mira esto|que contiene|de que es)\b/.test(
    normMsg
  );

  if (isImageAttachment) {
    const details: string[] = [];
    if (meta?.width && meta?.height) {
      const ratioPart = meta.aspectRatioLabel ? ` (formato ${meta.aspectRatioLabel}` : ' (';
      const orientPart = meta.orientation ? `${meta.aspectRatioLabel ? ', ' : ''}${meta.orientation})` : ')';
      details.push(`${meta.width}×${meta.height} px${ratioPart}${orientPart}`);
    }
    if (meta?.brightnessLabel) {
      details.push(`luz ${meta.brightnessLabel}`);
    }
    if (meta?.dominantColors && meta.dominantColors.length > 0) {
      details.push(`tonos predominantes: ${meta.dominantColors.slice(0, 3).join(', ')}`);
    }
    if (attachment.sizeLabel) {
      details.push(`peso ${attachment.sizeLabel}`);
    }

    const metaSummary =
      details.length > 0
        ? details.join(' · ')
        : `archivo "${attachment.name}" (${attachment.mimeType || 'imagen'})`;

    const svgSummaryText = meta?.svgSummary ?? '';
    const svgNote = svgSummaryText
      ? ` En el contenido vectorial aparece: ${svgSummaryText}.`
      : '';

    const honestyNote = meta?.isVectorSvg && svgSummaryText
      ? ''
      : ' Al funcionar 100% gratis y en local no identifico objetos o texto dentro de fotos raster sin una pista tuya.';

    const nextHint =
      asksIdentity
        ? ' Si me dices brevemente qué muestra o qué quieres hacer con ella (describirla, inspirarte o recrearla en "Crea imágenes"), seguimos de una.'
        : ' Dime qué ajuste o idea quieres trabajar sobre esta imagen.';

    switch (personality.id) {
      case 'parcero-directo':
        return `¡Listo, ya recibí tu imagen "${attachment.name}"! Por lectura local veo: ${metaSummary}.${svgNote}${honestyNote}${nextHint}`;
      case 'estratega-analitico':
        return [
          `Lectura local de la imagen adjunta ("${attachment.name}"):`,
          `• Datos técnicos: ${metaSummary}.${svgSummaryText ? `\n• Contenido vectorial: ${svgSummaryText}.` : ''}`,
          `• Alcance:${honestyNote || ' lectura vectorial completa en local.'} Indícame tu objetivo con esta imagen para proponerte el siguiente paso.`,
        ].join('\n');
      case 'filosofo-creativo':
        return `Recibo la imagen "${attachment.name}" con estos rasgos visibles en local: ${metaSummary}.${svgNote}${honestyNote} Si me cuentas qué escena o intención hay detrás, podemos explorar su idea o reinterpretarla.`;
      case 'tecnico-constructor':
        return `Archivo de imagen inspeccionado en local ("${attachment.name}"): ${metaSummary}.${svgNote}${honestyNote || ''} Indica si deseas transformarlo o generar una variante en "Crea imágenes".`;
      case 'conversacional-relajado':
        return `¡Perfecto! Ya tengo aquí tu imagen "${attachment.name}". En la lectura local se aprecia: ${metaSummary}.${svgNote}${honestyNote} Cuéntame qué es o qué te gustaría hacer con ella y lo revisamos juntos.`;
      case 'personalizada': {
        if (traits.brief) {
          return `"${attachment.name}": ${metaSummary}.${svgNote}${meta?.isVectorSvg && svgSummaryText ? '' : ' Sin reconocimiento visual de objetos en local; dime qué muestra si necesitas más detalle.'}`;
        }
        if (traits.bulleted) {
          return [
            `Imagen "${attachment.name}":`,
            `• Ficha local: ${metaSummary}`,
            svgNote ? `• Etiquetas vectoriales: ${svgSummaryText}` : `• Nota: lectura local básica sin visión de pago`,
          ].join('\n');
        }
        if (traits.formal) {
          return `He recibido la imagen "${attachment.name}". La inspección local registra: ${metaSummary}.${svgNote}${honestyNote} Indíqueme qué acción desea realizar sobre este archivo.`;
        }
        return `${buildCustomOpening(traits, 'Recibido.')} Sobre la imagen "${attachment.name}", en local leo: ${metaSummary}.${svgNote}${honestyNote}${nextHint}`;
      }
    }
  }

  // Archivo de texto/código adjunto
  const preview = attachment.previewText ? cleanSnippetText(attachment.previewText, 240) : '';
  const sizePart = attachment.sizeLabel ? ` (${attachment.sizeLabel})` : '';
  if (preview) {
    switch (personality.id) {
      case 'parcero-directo':
        return `Ya leí "${attachment.name}"${sizePart}. Esto es lo principal que trae: "${preview}". Dime si lo resumimos, lo corregimos o sacamos puntos clave.`;
      case 'estratega-analitico':
        return `Archivo "${attachment.name}"${sizePart} cargado.\n• Extracto inicial: "${preview}"\n• Siguiente paso: dime si priorizamos análisis, resumen ejecutivo o revisión de riesgos.`;
      case 'filosofo-creativo':
        return `Tengo a la vista "${attachment.name}"${sizePart}, donde aparece: "${preview}". ¿Quieres que desentrañemos su idea central o que lo transformemos en otro enfoque?`;
      case 'tecnico-constructor':
        return `Archivo "${attachment.name}"${sizePart} leído en local. Cabecera/contenido: "${preview}". Indica si requieres diagnóstico, refactorización o extracción estructurada.`;
      case 'conversacional-relajado':
        return `¡Listo! Ya revisé el archivo "${attachment.name}"${sizePart}. Veo que comienza así: "${preview}". Cuéntame con calma qué quieres hacer con este texto.`;
      case 'personalizada':
        return traits.brief
          ? `"${attachment.name}"${sizePart} leído: "${preview.slice(0, 140)}". ¿Qué hacemos con él?`
          : `${buildCustomOpening(traits, 'Archivo recibido.')} "${attachment.name}"${sizePart} contiene: "${preview}". Dime qué necesitas hacer con él.`;
    }
  }

  return `Recibí el archivo "${attachment.name}"${sizePart} en local. Dime qué aspecto quieres revisar o qué tarea necesitas hacer con él.`;
}

function blendHumanToneLead(
  reply: string,
  toneNote: string | undefined,
  personality: ResolvedTitanPersonality,
  traits: CustomPersonalityTraits
): string {
  if (!toneNote || !reply) return reply;
  if (personality.id === 'personalizada' && traits.brief) return reply;
  // Usa la señal de tono de forma sutil sin inyectar encabezados enlatados ni identificadores internos
  if (toneNote === 'empatia-calma-practica' && !/\b(paso a paso|despacio|calma)\b/i.test(reply)) {
    return reply;
  }
  return reply;
}

function buildCore3ProgrammingReply(params: {
  norm: string;
  personality: ResolvedTitanPersonality;
  traits: CustomPersonalityTraits;
  withSolutions: boolean;
  withOnePiece: boolean;
  humanToneNote?: string;
}): string {
  const { norm, personality, traits, withSolutions, withOnePiece, humanToneNote } = params;
  const isMemoryOrRenderLoop =
    /\b(requestanimationframe|memory leak|fuga de memoria|bucle|render|renderizado|fps|rendimiento|latencia)\b/.test(
      norm
    );
  const isArchitectureOrTypes =
    /\b(arquitectura|estructura de archivos|modulo|modulos|typescript|interfaz|refactor|limpio|escalar)\b/.test(
      norm
    );
  const isApiOrAsyncError =
    /\b(api|endpoint|express|node|async|await|promesa|error\s*\d{3}|stack trace|typeerror|syntaxerror|debug|depurar)\b/.test(
      norm
    );

  const isGameBuild =
    !withOnePiece &&
    /\b(juego|videojuego|game|sprite|colision|colisiones|enemigo|enemigos|nivel|niveles|tablero|jugador)\b/.test(
      norm
    );

  let coreDiagnosis = '';
  let coreSteps: string[] = [];

  if (withOnePiece && isMemoryOrRenderLoop) {
    coreDiagnosis =
      'Para el bucle de renderizado y entidades del juego conviene sacar cálculos pesados o creación de objetos fuera de cada frame.';
    coreSteps = [
      'Precalcula tablas o umbrales al cambiar de fase, no en cada tick de requestAnimationFrame.',
      'Reutiliza pools de partículas o entidades y limpia listeners o timers al cambiar de instancia.',
      'Separa la actualización de estado (paso fijo) del pintado en canvas.',
    ];
  } else if (isGameBuild) {
    coreDiagnosis =
      'Para programar un juego limpio y rápido, arranca separando el estado del juego, el bucle con delta-time fijo y el renderizado desacoplado.';
    coreSteps = [
      'Define el estado mínimo en TypeScript/JS (jugador, entidades, puntuación y estado de pausa) y funciones puras de actualización.',
      'Monta un bucle requestAnimationFrame con cálculo de dt acotado para mover física y detectar colisiones sin depender de FPS.',
      'Elige objetivo concreto (2D en HTML5 Canvas para navegador o terminal) y construye primero un prototipo jugable de 1 pantalla.',
    ];
  } else if (isMemoryOrRenderLoop) {
    coreDiagnosis =
      'Las fugas de memoria y caídas de rendimiento suelen venir de listeners sin limpiar, timers abiertos o asignaciones nuevas dentro de requestAnimationFrame.';
    coreSteps = [
      'Cancela requestAnimationFrame en el cleanup y remueve event listeners e intervalos al desmontar.',
      'Reutiliza referencias en lugar de crear arrays u objetos nuevos en cada frame.',
      'Mueve cálculos pesados fuera del loop de renderizado para ejecutarlos solo cuando cambie el estado.',
    ];
  } else if (withSolutions || isApiOrAsyncError) {
    coreDiagnosis =
      'Cuando falla una API o una promesa async/await, conviene aislar si ocurre en la validación de entrada, en una llamada externa o por un catch faltante.';
    coreSteps = [
      'Envuelve el handler async en try/catch (o next(err)) para evitar promesas sin capturar y devolver un código HTTP claro.',
      'Valida parámetros y payload antes de operar y registra el stack en servidor sin exponerlo al cliente.',
      'Reproduce el caso con una petición mínima y timeout acotado para aislar si viene de un recurso bloqueado o dato nulo.',
    ];
  } else if (isArchitectureOrTypes) {
    coreDiagnosis =
      'En TypeScript resulta más limpio separar tipos de contrato, lógica pura de dominio y adaptadores de entrada/salida.';
    coreSteps = [
      'Define tipos e interfaces compartidas en un archivo sin dependencias circulares.',
      'Deja las funciones de dominio puras y separa red, disco o framework en adaptadores.',
      'Agrupa por responsabilidad y mantén breve la interfaz pública de cada módulo.',
    ];
  } else {
    coreDiagnosis =
      'Conviene fijar primero los tipos de entrada y salida, aislar efectos secundarios y cubrir los casos borde.';
    coreSteps = [
      'Divide la función en pasos cortos con retornos tempranos ante datos inválidos.',
      'Separa estado mutable y llamadas de red de la lógica principal.',
      'Prueba el cambio con un caso mínimo antes de ampliar.',
    ];
  }

  let formatted = '';
  if (traits.brief && personality.id === 'personalizada') {
    formatted = `${coreDiagnosis} ${coreSteps[0]}`;
  } else if (
    (traits.bulleted && personality.id === 'personalizada') ||
    personality.id === 'estratega-analitico' ||
    personality.id === 'tecnico-constructor'
  ) {
    formatted = [coreDiagnosis, ...coreSteps.map((s) => `• ${s}`)].join('\n');
  } else {
    formatted = `${coreDiagnosis} ${coreSteps[0]} ${coreSteps[1]}`;
  }

  return blendHumanToneLead(formatted, humanToneNote, personality, traits);
}

function buildCore4SolutionsReply(params: {
  norm: string;
  personality: ResolvedTitanPersonality;
  traits: CustomPersonalityTraits;
  subtype?: 'computadora' | 'humano' | 'mixto';
  humanToneNote?: string;
}): string {
  const { norm, personality, traits, subtype, humanToneNote } = params;
  const isWifiOrNet = /\b(wifi|wi-fi|internet|no conecta|red)\b/.test(norm);
  const isSlowOrFreeze = /\b(lenta|lento|se congela|se traba|se colgo|pantalla azul|bsod|no arranca|no enciende|no prende|no responde)\b/.test(norm);
  const isSpill = /\b(derrame|agua|cafe|liquido)\b/.test(norm);
  const isDeletedFile = /\b(borre|elimine|perdi|no encuentro|recuperar|papelera)\b/.test(norm);
  const isWrongSend = /\b(correo equivocado|numero equivocado|destinatario equivocado|mande mal|envie mal|me equivoque|malentendido)\b/.test(norm);

  let lead = '';
  let steps: string[] = [];

  if (subtype === 'computadora' || (subtype === 'mixto' && (isWifiOrNet || isSlowOrFreeze))) {
    if (isWifiOrNet) {
      lead = 'Para ubicar si el corte de Wi-Fi viene del equipo o de la red:';
      steps = [
        'Confirma que el modo avión esté apagado y revisa si otros dispositivos navegan en la misma red.',
        'Olvida y vuelve a conectar la red Wi-Fi, o reinicia el adaptador de red y el router 30 segundos.',
        'Si sigue fallando, prueba DNS 1.1.1.1 / 8.8.8.8 o conexión por cable para revisar el controlador.',
      ];
    } else if (isSlowOrFreeze) {
      lead = 'Si el computador se congela o va lento:';
      steps = [
        'Cierra procesos que saturen CPU o RAM desde el Administrador de tareas antes de forzar el apagado.',
        'Verifica al menos 10-15% de espacio libre en disco y limpia temporales pesados del navegador.',
        'Revisa temperatura y actualizaciones pendientes tras reiniciar.',
      ];
    } else {
      lead = 'Para diagnosticar el fallo sin perder datos:';
      steps = [
        'Anota el mensaje o síntoma exacto y reinicia primero la aplicación afectada.',
        'Revisa permisos, espacio libre, cables y conexión básica.',
        'Si persiste, prueba en una sesión limpia para aislar si es configuración local o del sistema.',
      ];
    }
  } else if (isSpill) {
    lead = 'Si cayó líquido sobre el equipo:';
    steps = [
      'Apágalo de inmediato manteniendo el botón y desconecta cargador y USB.',
      'Voltea el dispositivo para drenar y seca por fuera sin usar aire caliente.',
      'Déjalo secar 24 a 48 horas (si fue café o bebida dulce, conviene limpieza técnica interna antes de encender).',
    ];
  } else if (isDeletedFile) {
    lead = 'Para aumentar la probabilidad de recuperar el archivo borrado:';
    steps = [
      'Evita copiar o guardar archivos nuevos en esa unidad para no sobrescribir el espacio.',
      'Revisa primero Papelera de reciclaje, historial de versiones en la nube o autoguardado del programa.',
      'Si ya vaciaste la papelera, ejecuta un software de recuperación desde otra unidad o USB, nunca sobre el mismo disco.',
    ];
  } else if (isWrongSend) {
    lead = 'Para contener el envío equivocado cuanto antes:';
    steps = [
      'Mira de inmediato si la plataforma permite "Deshacer envío" o eliminar el mensaje.',
      'Si ya salió, envía un aviso breve aclarando el error y pidiendo descartar el contenido si era sensible.',
      'Reenvía el mensaje al destinatario correcto verificando dirección y adjunto antes de confirmar.',
    ];
  } else {
    lead = 'Para corregir el problema sin agravar el estado previo:';
    steps = [
      'Detén acciones adicionales mientras revisas qué cambió.',
      'Comprueba si hay respaldo, papelera o historial de cambios.',
      'Aplica la corrección paso a paso y verifica antes de seguir.',
    ];
  }

  let formatted = '';
  if (traits.brief && personality.id === 'personalizada') {
    formatted = `${lead} ${steps[0]} Luego: ${steps[1]}`;
  } else if (
    (traits.bulleted && personality.id === 'personalizada') ||
    personality.id === 'estratega-analitico' ||
    personality.id === 'tecnico-constructor'
  ) {
    formatted = [lead, ...steps.map((s, idx) => `${idx + 1}. ${s}`)].join('\n');
  } else {
    formatted = `${lead}\n1. ${steps[0]}\n2. ${steps[1]}\n3. ${steps[2]}`;
  }

  return blendHumanToneLead(formatted, humanToneNote, personality, traits);
}

function buildCore1OnePieceChatReply(params: {
  norm: string;
  personality: ResolvedTitanPersonality;
  traits: CustomPersonalityTraits;
}): string {
  const { norm, personality, traits } = params;
  const mentionsCharacters = /\b(vega|robina|nerea|morgana|choppo|broko|jinbo|beto)\b/.test(norm);
  const mentionsWorld = /\b(marea mutante|poneglifo|siglo vacio|puerto coral|puerto hierro|puerto niebla|cabo tormenta|estrecho grifo|bahia serena|cala oxido|puente|clave 7821)\b/.test(
    norm
  );
  const summary = mentionsCharacters
    ? 'En One Pice / Marea Mutante la tripulación reúne a Vega, Robina (arqueóloga), Nerea (navegante), Morgana (espadachina), Choppo (médico), Broko (músico), Jinbo (timonel) y Beto (cocinero).'
    : mentionsWorld
      ? 'El mundo de One Pice / Marea Mutante gira en torno al Siglo Vacío, los poneglifos y rutas entre puertos como Puerto Coral, Puerto Hierro, Puerto Niebla y Cabo Tormenta.'
      : 'En One Pice / Marea Mutante puedo ayudarte con mecánicas de navegación, progresión, islas, tripulación o NPCs de puerto.';

  if (traits.brief && personality.id === 'personalizada') {
    return summary;
  }
  return personality.id === 'estratega-analitico' || personality.id === 'tecnico-constructor'
    ? `${summary} Indica si buscas revisar mecánicas, progresión o personajes.`
    : `${summary} ¿Qué parte del juego quieres revisar?`;
}

function extractConversationalSubject(clean: string): string {
  const stripped = clean
    .replace(/[¿?¡!]+/g, ' ')
    .trim()
    .replace(
      /^(?:bueno|pues|la verdad|mira|oye|ey|y\s+t[uú]|t[uú]\s+qu[eé]|y\s+vos|a veces|ultimamente|últimamente|hoy en dia|hoy en día)[,:\s]+/i,
      ''
    )
    .replace(
      /^(?:me\s+(?:compr[eé]|tom[eé]|estoy\s+tomando|com[ií]|gusta|encanta|pasa|parece|siento)|estoy|ando|ayer\s+fui\s+a|hoy\s+me|quiero\s+empezar|empec[eé]|estren[eé]|creo\s+que|yo\s+creo\s+que|pienso\s+que|yo\s+pienso\s+que|opino\s+que|siento\s+que|para\s+m[ií]|qu[eé]\s+opinas(?:\s+(?:de|del|sobre|acerca\s+de))?|cu[aá]l\s+es\s+tu\s+opini[oó]n(?:\s+(?:de|del|sobre|acerca\s+de))?|qu[eé]\s+piensas(?:\s+(?:de|del|sobre|acerca\s+de))?|c[oó]mo\s+ves(?:\s+lo\s+de)?|te\s+parece(?:\s+(?:bien|mal|que))?)\s*/i,
      ''
    )
    .replace(/\s+(?:ayer|hoy|últimamente|ultimamente|por ahí|por ahi)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped || /^(eso|esto|aquello|lo mismo|algo|nada|t[uú]|vos|usted)$/i.test(stripped)) {
    return '';
  }
  const words = stripped.split(' ');
  const clipped = words.slice(0, 7).join(' ').replace(/[,.;:]+$/, '').trim();
  if (clipped.length < 3) return '';
  return clipped;
}

function buildDirectOpenChatReply(params: {
  clean: string;
  norm: string;
  personality: ResolvedTitanPersonality;
  traits: CustomPersonalityTraits;
  entityHint?: string;
  activeTopic?: string;
  isMetaOrPushback: boolean;
  isOpinion: boolean;
  isPersonalEvent: boolean;
}): string {
  const {
    clean,
    norm,
    personality,
    traits,
    entityHint,
    activeTopic,
    isMetaOrPushback,
    isOpinion,
    isPersonalEvent,
  } = params;

  const subjectFromMsg = extractConversationalSubject(clean);
  const focus = entityHint || subjectFromMsg;

  if (isMetaOrPushback) {
    if (traits.brief && personality.id === 'personalizada') {
      return 'Tienes razón, voy más directo y sin rodeos. ¿Qué estabas comentando?';
    }
    if (traits.formal && personality.id === 'personalizada') {
      return 'Tiene razón, dejo los rodeos y respondo de forma más directa. ¿Qué punto desea comentar?';
    }
    return 'Tienes razón en señalarlo; dejo las respuestas rígidas de lado. Dime directo qué tema o punto quieres comentar.';
  }

  if (isOpinion) {
    const cleanFocus = focus && !/^(eso|esto|lo mismo|algo)$/i.test(focus) ? focus : '';
    const refPhrase = cleanFocus ? `sobre ${cleanFocus}` : 'en ese punto';
    if (traits.brief && personality.id === 'personalizada') {
      return `En ${cleanFocus || 'ese tema'} suelen pesar tanto las ventajas como sus costos prácticos. ¿Tú cómo lo ves?`;
    }
    if (traits.formal && personality.id === 'personalizada') {
      return `Respecto a ${cleanFocus || 'ese asunto'}, suelen coexistir beneficios claros y desventajas prácticas según el contexto. ¿Cuál es su valoración?`;
    }
    switch (personality.id) {
      case 'parcero-directo':
        return `Hablando ${refPhrase}, casi siempre depende de cómo se aplique en la práctica: tiene ventajas claras, aunque también genera roces cuando falla el contexto. ¿Tú por qué lado te inclinas?`;
      case 'estratega-analitico':
        return `En ${cleanFocus || 'un caso así'} suelen pesar tanto los beneficios inmediatos como las consecuencias de mediano plazo, así que no hay una única lectura cerrada. ¿Qué factor pesa más para ti?`;
      case 'filosofo-creativo':
        return `Es un tema con varias lecturas${cleanFocus ? ` (${cleanFocus})` : ''}: lo que para unos funciona bien, para otros deja fricciones visibles. ¿Qué parte te llama más la atención?`;
      case 'tecnico-constructor':
        return `Con ${cleanFocus || 'eso'} importa más cómo funciona en el día a día que la idea en abstracto; ahí aparecen rápido sus ventajas y límites. ¿Cómo te ha resultado?`;
      case 'conversacional-relajado':
      case 'personalizada':
        return `Entiendo lo que comentas ${refPhrase}; es de esos temas donde cada experiencia cambia mucho la conclusión. ¿Cómo lo vives o lo ves tú?`;
    }
  }

  if (isPersonalEvent) {
    const mentionsTired = /\b(cansado|cansada|agotado|estresado|pesado)\b/.test(norm);
    if (mentionsTired) {
      return traits.brief && personality.id === 'personalizada'
        ? 'Suena pesado el día; descansa un rato si puedes.'
        : 'Es agotador cuando el día se carga así. Si quieres charlar tranquilo de cualquier otra cosa para despejarte, aquí estoy.';
    }
    if (focus) {
      return traits.brief && personality.id === 'personalizada'
        ? `Qué bien lo de ${focus}. ¿Cómo te ha ido?`
        : `Qué buen plan con ${focus}. ¿Cómo te ha ido con eso hasta ahora?`;
    }
    return 'Qué bien suena eso que cuentas; ¿cómo te ha ido con eso?';
  }

  const sameAsActive =
    activeTopic && normalizePromptForMatch(activeTopic) === normalizePromptForMatch(clean);
  const shortFocus = focus && focus.length <= 55 ? focus : '';
  const ref =
    shortFocus && normalizePromptForMatch(shortFocus) !== normalizePromptForMatch(clean)
      ? shortFocus
      : entityHint || (!sameAsActive && activeTopic ? activeTopic.replace(/[¿?¡!]+/g, '').slice(0, 50) : '');

  if (traits.brief && personality.id === 'personalizada') {
    return ref ? `Te sigo con ${ref}. ¿Qué más cuentas?` : 'Te sigo. ¿Cómo va todo?';
  }
  if (traits.formal && personality.id === 'personalizada') {
    return ref
      ? `Entendido respecto a ${ref}. ¿Qué otro punto desea abordar?`
      : 'Entendido. Continuemos conversando cuando guste.';
  }
  if (traits.bulleted && personality.id === 'personalizada') {
    return [
      ref ? `Seguimos sobre ${ref}:` : 'Seguimos conversando:',
      '• Cuéntame qué aspecto te interesa comentar',
      '• O dime si prefieres pasar a otro tema',
    ].join('\n');
  }

  if (shortFocus) {
    switch (personality.id) {
      case 'parcero-directo':
        return `Vale, seguimos sobre ${shortFocus}. Cuéntame qué ángulo quieres desarrollar.`;
      case 'estratega-analitico':
        return `Entendido sobre ${shortFocus}. Si quieres profundizar en un punto o cambiar de enfoque, dime.`;
      case 'filosofo-creativo':
        return `Tiene tela para explorar lo de ${shortFocus}. ¿Qué parte te llama más la atención?`;
      case 'tecnico-constructor':
        return `Sobre ${shortFocus}, dime qué parte concreta quieres revisar o construir.`;
      case 'conversacional-relajado':
      case 'personalizada':
        return `Te sigo con ${shortFocus}; cuéntame más si quieres seguir por ahí.`;
    }
  }

  switch (personality.id) {
    case 'parcero-directo':
      return 'Te sigo. Dime directo qué tienes en mente o qué quieres mirar.';
    case 'estratega-analitico':
      return ref
        ? `Seguimos sobre ${ref}; dime qué ángulo quieres explorar.`
        : 'Seguimos; dime qué tema traes en mente.';
    case 'filosofo-creativo':
      return ref
        ? `Tiene lectura interesante eso de ${ref}. ¿Qué fue lo que más te llamó la atención?`
        : 'Te escucho; cuéntame qué idea traes hoy.';
    case 'tecnico-constructor':
      return ref
        ? `Seguimos con ${ref}. Dime qué aspecto quieres revisar.`
        : 'Listo; dime qué proyecto, duda o idea quieres trabajar.';
    case 'conversacional-relajado':
    case 'personalizada':
      return ref
        ? `Te sigo con lo de ${ref}; cuéntame cómo lo estás viendo.`
        : 'Aquí estoy; dime qué tienes en mente.';
  }
}

export function composePersonalizedChatReply(params: {
  message: string;
  personality: ResolvedTitanPersonality;
  attachment?: TitanChatAttachmentPayload;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  userName?: string;
  localModeBlockedSearch?: boolean;
  fourCores?: TitanFourCoreActivation;
  crossConsultation?: TitanCrossCoreConsultationResult;
  precomputedFollowUp?: FollowUpSearchResolution;
}): string {
  const { personality, userName } = params;
  const parsedNotice = parseAttachmentNoticeFromMessage(params.message);
  const clean = parsedNotice.cleanMessage.trim();
  const attachment = params.attachment ?? parsedNotice.parsedAttachment;
  const traits = detectCustomPersonalityTraits(personality.customText);

  if (attachment) {
    return buildAttachmentReply(clean, attachment, personality);
  }

  const norm = normalizePromptForMatch(clean);
  const plain = norm.replace(/[¿?¡!,.;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const firstName = userName && userName.trim() ? userName.trim().split(/\s+/)[0] : '';
  const namePart = firstName ? `, ${firstName}` : '';
  const mathExpr = norm.replace(/[¿?¡!]+/g, '').replace(/\s*=\s*$/, '').trim();

  // 1. Aritmética simple estrictamente anclada
  const mathMatch = mathExpr.match(
    /^(?:cuanto es\s*)?(-?\d+(?:\.\d+)?)\s*([+\-*/x])\s*(-?\d+(?:\.\d+)?)$/
  );
  if (mathMatch) {
    const a = Number(mathMatch[1]);
    const op = mathMatch[2];
    const b = Number(mathMatch[3]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      const result =
        op === '+'
          ? a + b
          : op === '-'
            ? a - b
            : op === '*' || op === 'x'
              ? a * b
              : b !== 0
                ? a / b
                : null;
      if (result !== null) {
        const formatted = Number.isInteger(result) ? result : Number(result.toFixed(4));
        if (traits.brief && personality.id === 'personalizada') {
          return `${formatted}.`;
        }
        return personality.id === 'estratega-analitico' || personality.id === 'tecnico-constructor'
          ? `${a} ${op} ${b} = ${formatted}.`
          : `Es ${formatted}.`;
      }
    }
  }

  // 2. Fecha y hora actual (sin capturar preguntas históricas)
  if (
    /(?:^|\b)(?:que dia es(?:\s+hoy)?|fecha de hoy|dia de hoy|que hora es(?:\s+hoy)?|que fecha es(?:\s+hoy)?)\b/.test(
      plain
    )
  ) {
    const now = new Date();
    const formattedDate = now.toLocaleDateString('es-ES', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    return `Hoy es ${formattedDate}.`;
  }

  const collapsedGreeting = normalizeGreetingForMatch(clean);

  // 3. Saludos abiertos según la frase real del usuario
  if (
    /^(h?ola|buenas|buenos dias|buenas tardes|buenas noches|wenas|que tal|que mas|que hubo|quiubo|hey|ey|saludos)\b/.test(
      collapsedGreeting
    ) &&
    collapsedGreeting.length <= 42
  ) {
    const salutation = collapsedGreeting.startsWith('buenos dias')
      ? 'Buenos días'
      : collapsedGreeting.startsWith('buenas tardes')
        ? 'Buenas tardes'
        : collapsedGreeting.startsWith('buenas noches')
          ? 'Buenas noches'
          : collapsedGreeting.startsWith('buenas')
            ? 'Buenas'
            : collapsedGreeting.startsWith('que mas') || collapsedGreeting.startsWith('que hubo') || collapsedGreeting.startsWith('quiubo')
              ? 'Qué más'
              : 'Hola';

    if (traits.brief && personality.id === 'personalizada') {
      return `${salutation}${namePart}.`;
    }
    if (traits.formal && personality.id === 'personalizada') {
      return `${salutation}${namePart}, ¿en qué le puedo ayudar?`;
    }
    switch (personality.id) {
      case 'parcero-directo':
        return `${salutation}${namePart}, ¿cómo vas?`;
      case 'estratega-analitico':
        return `${salutation}${namePart}. ¿Qué tema tienes hoy en mente?`;
      case 'filosofo-creativo':
        return `${salutation}${namePart}, ¿qué te anda rondando hoy?`;
      case 'tecnico-constructor':
        return `${salutation}${namePart}. ¿En qué trabajamos o conversamos hoy?`;
      case 'conversacional-relajado':
      case 'personalizada':
        return `${salutation}${namePart}, ¿cómo va tu día?`;
    }
  }

  // 4. Preguntas de estado / reciprocidad en 2a persona
  if (
    /^(?:(?:h?ola|hey|ey|buenas)\s+)?(?:como estas|como vas|todo bien|como andas|bien y tu|bien y vos|bien y usted|todo en orden|que haces|como te va)(?:\s+titan)?$/.test(
      collapsedGreeting
    ) ||
    /^(bien|muy bien|super bien|excelente|todo bien|genial)\s+(y tu|y vos|y usted)\b/.test(
      collapsedGreeting
    )
  ) {
    const userAlreadySaidGood = /^(bien|muy bien|super bien|excelente|todo bien|genial)\b/.test(
      collapsedGreeting
    );
    if (traits.brief && personality.id === 'personalizada') {
      return userAlreadySaidGood ? 'Me alegra, todo bien por acá.' : 'Todo bien, ¿y tú?';
    }
    if (traits.formal && personality.id === 'personalizada') {
      return userAlreadySaidGood
        ? 'Me alegra saberlo; por aquí todo en orden.'
        : 'Todo en orden, gracias. ¿Cómo va su jornada?';
    }
    return userAlreadySaidGood
      ? 'Qué bueno que estés bien; por aquí todo tranquilo. ¿Qué tal va tu día?'
      : 'Todo bien por aquí, ¿y tú qué tal?';
  }

  // 5. Reacciones cortas y jerga coloquial (distintas por personalidad sin relleno)
  if (
    /^(?:que\s+)?(chimba|nota|bacano|chevere|brutal|genial|excelente|increible|super|tremendo|perfecto|crack|maquina|teso|buenisimo|me encanta|que bueno|jaja+|haha+|jeje+|uf+|wao+|wow+|ok|vale|listo|dale|de una|claro|aja)\b/.test(
      collapsedGreeting
    ) &&
    collapsedGreeting.length <= 45
  ) {
    const isLaugh = /^(jaja+|haha+|jeje+)/.test(collapsedGreeting);
    if (isLaugh) {
      return 'Jaja, total. ¿Y cómo siguió eso?';
    }
    if (traits.brief && personality.id === 'personalizada') return 'Dale, seguimos.';
    if (traits.formal && personality.id === 'personalizada') return 'Perfecto, continuemos.';
    switch (personality.id) {
      case 'parcero-directo':
        return '¡De una, qué bien!';
      case 'estratega-analitico':
        return 'Buen punto; cuando quieras miramos otro ángulo.';
      case 'filosofo-creativo':
        return 'Qué buen detalle; ¿qué fue lo que más te gustó?';
      case 'tecnico-constructor':
        return 'Perfecto, seguimos por esa línea.';
      case 'conversacional-relajado':
      case 'personalizada':
        return 'Qué bueno oír eso; seguimos charlando.';
    }
  }

  // 6. Agradecimientos y despedidas
  if (/^(gracias|muchas gracias|mil gracias|te lo agradezco|excelente gracias)\b/.test(collapsedGreeting)) {
    return traits.formal ? 'Con mucho gusto, quedo atento.' : 'Con gusto, cuando quieras seguimos.';
  }

  if (/^(adios|chao|hasta luego|nos vemos|bye|me voy)\b/.test(collapsedGreeting)) {
    return traits.formal ? 'Hasta pronto, que tenga buena jornada.' : 'Nos vemos, que te vaya bien.';
  }

  // 7. Identidad y capacidades reales
  if (
    /\b(quien eres|como te llamas|que eres|que puedes hacer|para que sirves|como funcionas)\b/.test(
      norm
    )
  ) {
    if (traits.bulleted) {
      return [
        'Soy TITÁN (100% gratuito):',
        '• Converso sobre ideas, código o situaciones cotidianas',
        '• Consulto fuentes abiertas cuando preguntas hechos reales',
        '• En "+" tienes Crea imágenes, Crea música y Canvas en local',
      ].join('\n');
    }
    return 'Soy TITÁN. Puedo conversar contigo, consultar datos verificables en fuentes abiertas cuando preguntes hechos reales, y ayudarte con imágenes, música o textos en el botón "+" sin costo.';
  }

  // 8. Peticiones de humor sin catálogo de chistes preescritos
  if (
    /\b(chiste|broma|hazme reir|algo gracioso)\b/.test(norm) &&
    !/\b(no es chiste|no es broma|hablo en serio|no estoy bromeando)\b/.test(norm)
  ) {
    const topicMatch = clean.match(/\b(?:de|sobre)\s+([^?.!]{2,40})/i);
    if (topicMatch?.[1]) {
      const humorTopic = topicMatch[1].trim();
      return `No tiro chistes de repertorio fijo, pero si me cuentas qué situación tienes con ${humorTopic} le sacamos el lado gracioso en el momento.`;
    }
    return 'No manejo un catálogo de chistes enlatados; si me cuentas cualquier situación o tema cotidiano, le buscamos el humor en el momento.';
  }

  // 8b. Peticiones de búsqueda / seguimiento sin tema concreto o bloqueadas por Modo local
  const followUpIntent = params.precomputedFollowUp ?? resolveFollowUpSearchIntent(clean, params.history);
  if (followUpIntent.needsTopicClarification) {
    return '¿Sobre qué persona o tema específico quieres que busque?';
  }

  if (params.localModeBlockedSearch && followUpIntent.isSearchIntent) {
    const localTopic = followUpIntent.resolvedQuery.replace(/[¿?¡!]+/g, '').trim().slice(0, 80);
    return `Estás en Modo local, así que no consulto internet sobre "${localTopic}". Cambia a modo Auto si quieres que lo busque en fuentes abiertas.`;
  }

  // 9. Mensajes muy cortos o pronominales ambiguos sin referente claro
  if (
    /^(esto|eso|aquello|algo|por que|porque|y eso|y entonces|a ver|dime|cuentame|explica|explicame|mmm+|eh+)$/.test(
      plain
    )
  ) {
    if (followUpIntent.activeTopic && plain !== 'eso' && plain !== 'esto') {
      const priorTopic = followUpIntent.activeTopic.replace(/[¿?¡!]+/g, '').trim().slice(0, 60);
      return `¿Qué parte de "${priorTopic}" quieres que revisemos?`;
    }
    return '¿A qué te refieres exactamente? Dame un poco más de contexto para responderte bien.';
  }

  // 10. Núcleos especializados aislados: Programación (3), Soluciones a errores (4) y One Piece (1)
  const resolvedFourCores = params.fourCores ?? classifyFourCoreRouting(clean);
  const resolvedCrossConsult =
    params.crossConsultation ?? runSelectiveCrossCoreConsultation(resolvedFourCores, clean);
  const humanToneNote = resolvedCrossConsult.consultedCores.includes('charla-natural')
    ? resolvedCrossConsult.toneHumanizationNote
    : undefined;
  const activeCoreSet = new Set(resolvedFourCores.activeCores);
  if (activeCoreSet.has('programacion')) {
    return buildCore3ProgrammingReply({
      norm,
      personality,
      traits,
      withSolutions: activeCoreSet.has('soluciones-errores'),
      withOnePiece: activeCoreSet.has('one-piece-juego'),
      humanToneNote,
    });
  }
  if (activeCoreSet.has('soluciones-errores')) {
    return buildCore4SolutionsReply({
      norm,
      personality,
      traits,
      subtype: resolvedFourCores.solutionSubtype,
      humanToneNote,
    });
  }
  if (activeCoreSet.has('one-piece-juego')) {
    return buildCore1OnePieceChatReply({
      norm,
      personality,
      traits,
    });
  }

  // 10b. Salud personal / riesgo legal / crisis
  const isCriticalHealthOrLegal =
    /\b(suicidio|autolesion|violencia|abuso|sintoma|sintomas|dolor|medicamento|ansiedad|depresion|denuncia|demanda)\b/.test(
      norm
    ) ||
    (/\b(salud|legal|crisis)\b/.test(norm) &&
      !/\b(reforma|ley|politica|politico|gobierno|congreso|senado|ministro|presidente|economica|diplomatica|energetica|ambiental|sector)\b/.test(
        norm
      ));
  if (isCriticalHealthOrLegal && !/\b(dijo|declaro|afirmo|reforma de salud|crisis economica)\b/.test(norm)) {
    return 'Con síntomas médicos, crisis emocionales o asuntos legales delicados conviene acudir directamente a un profesional o a una línea de atención local. Si quieres ordenar dudas puntuales antes de consultar, dime.';
  }

  // 11. Continuidad de aclaración / hechos confirmados / comentarios con cita sin perder el hilo
  const topicSnippet = clean.replace(/[¿?¡!]+/g, '').trim().slice(0, 125);
  const currentConfirmed = extractUserConfirmedStatements(clean);
  const historyConfirmedFacts: string[] = [];
  const historyQuotes: string[] = [];
  if (Array.isArray(params.history)) {
    for (const hTurn of params.history) {
      if (!hTurn || hTurn.role !== 'user') continue;
      const ext = extractUserConfirmedStatements(hTurn.text);
      for (const s of ext.statements) {
        if (!historyConfirmedFacts.includes(s)) historyConfirmedFacts.push(s);
      }
      for (const q of ext.quotedPhrases) {
        if (!historyQuotes.includes(q)) historyQuotes.push(q);
      }
    }
  }

  // 11a. Comentario o cita aclarada por el usuario ("el comentario de Petro sobre 'si el pueblo quiere'")
  const activeQuote = currentConfirmed.quotedPhrases[0] ?? historyQuotes[historyQuotes.length - 1];
  const remarkEntity =
    extractActiveEntityFromTopic(clean) ??
    followUpIntent.activeEntity ??
    extractActiveEntityFromTopic(followUpIntent.activeTopic);
  const extractUnquotedRemarkTopic = (rawRemark: string): string => {
    const m = rawRemark.match(/\b(?:sobre|acerca de|cuando dijo|que dijo)\s+(.+)$/i);
    if (m?.[1]) {
      return m[1].replace(/[¿?¡!."']+$/g, '').trim().slice(0, 95);
    }
    return rawRemark
      .replace(
        /^(?:no[,.]?\s*)?(?:(?:me refiero al?|hablo del?|hablaba del?|digo)\s+)?(?:el|la|lo)?\s*(?:comentario|frase|cita|discurso|declaracion|dicho)\s+(?:de|del)\s+/i,
        ''
      )
      .replace(/[¿?¡!]+/g, '')
      .trim()
      .slice(0, 95);
  };

  if (
    currentConfirmed.isClarifiedQuoteOrRemark ||
    ((activeQuote || historyConfirmedFacts.some((f) => /\b(comentario|frase|cita|discurso|declaracion|dicho)\b/i.test(f))) &&
      (followUpIntent.isClarification || followUpIntent.isRefinement || Boolean(followUpIntent.resolvedFromHistory)))
  ) {
    const unquotedTopic =
      extractUnquotedRemarkTopic(clean) ||
      extractUnquotedRemarkTopic(historyConfirmedFacts.slice(-1)[0] ?? topicSnippet);
    const quoteDisplay = activeQuote ? `"${activeQuote}"` : `"${unquotedTopic || topicSnippet}"`;
    const subjectLabel = remarkEntity ? `de ${remarkEntity} ` : '';
    if (traits.brief && personality.id === 'personalizada') {
      return `Sobre esa frase ${subjectLabel}(${quoteDisplay}): ¿qué lectura le ves tú?`;
    }
    return `Ya ubico esa frase ${subjectLabel}(${quoteDisplay}); suele generar lecturas opuestas según el ángulo político o práctico desde donde se mire. ¿A ti qué te llamó más la atención de lo que planteó?`;
  }

  // 11b. Hecho o premisa afirmada/confirmada en la charla
  const matchedPriorConfirmed = historyConfirmedFacts.find((fact) => {
    const normFact = normalizePromptForMatch(fact);
    const tokens = norm.split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
    const matched = tokens.filter((t) => normFact.includes(t)).length;
    if (matched >= Math.min(2, Math.max(1, tokens.length))) {
      return true;
    }
    if (
      followUpIntent.resolvedFromHistory ||
      /\b(su gobierno|su gestion|su mandato|sus medidas|sus propuestas|retos|el|ella|ese tema|esa persona|opinas|piensas|crees|parece)\b/.test(
        plain
      )
    ) {
      const entity = followUpIntent.activeEntity ?? remarkEntity;
      if (entity && normFact.includes(normalizePromptForMatch(entity))) {
        return true;
      }
    }
    return false;
  });

  if (currentConfirmed.isAssertionOrConfirmation || matchedPriorConfirmed) {
    const confirmedDisplay =
      currentConfirmed.statements[0] ?? matchedPriorConfirmed ?? topicSnippet;
    const isFollowUpQuestionOnConfirmed =
      !currentConfirmed.isAssertionOrConfirmation && Boolean(matchedPriorConfirmed);
    const confirmedEntity =
      extractActiveEntityFromTopic(confirmedDisplay) ??
      remarkEntity ??
      extractActiveEntityFromTopic(topicSnippet);
    const subjectRef = confirmedEntity || 'ese punto';
    const asksIdentityOfOffice =
      isFollowUpQuestionOnConfirmed &&
      /^(?:quien\s+(?:es|preside|gobierna|ocupa))\b/.test(plain);

    if (asksIdentityOfOffice) {
      return `Por lo que veníamos comentando en la charla, ${confirmedDisplay}. ¿Qué aspecto de ${subjectRef} quieres revisar?`;
    }

    if (isFollowUpQuestionOnConfirmed) {
      const askedPart = extractConversationalSubject(clean);
      const aboutClause =
        askedPart && normalizePromptForMatch(askedPart) !== normalizePromptForMatch(subjectRef)
          ? ` sobre ${askedPart}`
          : '';
      return `En torno a ${subjectRef}${aboutClause}, suelen cruzarse las prioridades que busca impulsar con el margen real que permiten las instituciones y la situación práctica. ¿Qué punto concreto te interesa comentar?`;
    }

    return `Entendido sobre ${subjectRef}. Partiendo de eso que comentas, ¿qué ángulo o aspecto te interesa conversar?`;
  }

  // 11c-bis. Aclaración o refinamiento ligado al tema anterior
  if (
    followUpIntent.resolvedFromHistory &&
    followUpIntent.activeTopic &&
    (followUpIntent.isClarification || followUpIntent.isRefinement)
  ) {
    const anchoredTopic = followUpIntent.activeTopic
      .replace(/[¿?¡!]+/g, '')
      .replace(/^(?:quiero\s+armar\s+una\s+|quiero\s+hacer\s+una?\s+|dame\s+|ayudame\s+con\s+)/i, '')
      .trim()
      .slice(0, 75);
    const clarifiedFocus = (followUpIntent.clarifiedDetail || topicSnippet).slice(0, 75);
    if (traits.brief && personality.id === 'personalizada') {
      return `${anchoredTopic} enfocado en ${clarifiedFocus}. ¿Por dónde empezamos?`;
    }
    return `Perfecto, ajustando ${anchoredTopic} a ${clarifiedFocus} tiene sentido ir de menos a más con algo sostenible para ese punto de partida. ¿Qué detalle quieres definir primero?`;
  }

  // 11c. Petición creativa directa en chat: solo orientar al botón '+' cuando piden explícitamente crear imagen/música o cómo abrirla
  const asksWhereCreativeToolIs =
    /\b(como|donde|en que boton|que herramienta|cual opcion|abre|abrir)\b/.test(norm) &&
    /\b(imagen|imagenes|ilustracion|dibujo|musica|cancion|pista|diapositiva|diapositivas|canvas)\b/.test(
      norm
    );
  const isExplicitCreativeAssetVerb =
    /\b(crea|crear|genera|generar|dibuja|dibujar|ilustra|compone|componer)\b/.test(norm) &&
    /\b(imagen|imagenes|ilustracion|dibujo|pintura|boceto|musica|cancion|pista|banda sonora|partitura|audio)\b/.test(
      norm
    );
  if (asksWhereCreativeToolIs || isExplicitCreativeAssetVerb) {
    const wantsMusicCue = /\b(musica|cancion|pista|banda sonora|partitura|audio)\b/.test(norm);
    const wantsCanvasCue = /\b(diapositiva|diapositivas|presentacion|canvas)\b/.test(norm);
    const targetTool = wantsMusicCue
      ? '"Crea música"'
      : wantsCanvasCue
        ? '"Canvas"'
        : '"Crea imágenes"';
    return `Puedes abrir ${targetTool} desde el botón "+" cuando quieras generar ese recurso, o afinamos aquí la idea primero.`;
  }

  // 12. Redacción, ideas, consejos y planes prácticos
  const asksIdeasOrPlan =
    (/\b(redacta|redactame|escribe|escribeme|dame ideas|lluvia de ideas|dame un consejo|que me recomiendas|que sugieres|recomiendame|sugiereme|ayudame a|como puedo|como hago para|organizar mi|organizar la|armar un plan|hacer un plan|plan para|rutina para)\b/.test(
      norm
    ) ||
      /\b(organizo|organizar)\s+(?:mi|la|el)\s+(?:semana|dia|tiempo|rutina|estudio|trabajo|agenda)\b/.test(
        norm
      ) ||
      ((/\b(consejo|recomienda|sugiere)\b/.test(norm) ||
        /\b(?:dame|necesito|quiero|algunas|buenas|que)\s+ideas\b/.test(norm)) &&
        !/\b(que opinas|tu opinion|me parece|creo que|siento que)\b/.test(norm)));

  if (asksIdeasOrPlan) {
    const goalFocus =
      clean
        .replace(/[¿?¡!]+/g, '')
        .replace(
          /^(?:dame\s+(?:ideas|un\s+consejo|consejos)\s+para|ay[uú]dame\s+a|c[oó]mo\s+(?:puedo|hago\s+para)|red[aá]ctame|escr[ií]beme|recomi[eé]ndame|sugi[eé]reme)\s+/i,
          ''
        )
        .trim()
        .slice(0, 75) || 'eso';

    if (traits.brief && personality.id === 'personalizada') {
      return `Para ${goalFocus}, define primero una prioridad clara y empieza por un paso concreto. ¿Qué restricción tienes?`;
    }
    if (traits.bulleted && personality.id === 'personalizada') {
      return [
        `Para avanzar con ${goalFocus}:`,
        '• Define el objetivo concreto y qué quieres priorizar',
        '• Separa lo esencial en un paso manejable hoy',
        '• Ajusta según lo que mejor te funcione',
      ].join('\n');
    }
    return `Para ${goalFocus}, ayuda partir de una meta concreta y descartar lo accesorio antes de entrar en detalles. Cuéntame qué restricción o contexto tienes para aterrizarlo mejor.`;
  }

  // 12b. Preguntas descriptivas o conceptuales sin búsqueda web activa
  if (isDescriptiveWorldQuestion(followUpIntent.resolvedFromHistory ? followUpIntent.resolvedQuery : clean)) {
    const descTarget = clean.replace(/[¿?¡!]+/g, '').trim().slice(0, 72);
    return traits.brief && personality.id === 'personalizada'
      ? `No tengo búsqueda activa ahora mismo para describir ${descTarget}.`
      : `No tengo búsqueda abierta en este momento para consultar información sobre ${descTarget}.`;
  }

  // 13. Respuesta conversacional abierta y directa
  const cleanEntity =
    sanitizeExtractedEntity(followUpIntent.activeEntity) ??
    sanitizeExtractedEntity(extractActiveEntityFromTopic(clean)) ??
    sanitizeExtractedEntity(extractActiveEntityFromTopic(followUpIntent.activeTopic));

  const isMetaOrPushback =
    /\b(por que dudas|te echaste para atras|echaste para atras|suenas mecanico|suenas robotico|suenas como bot|pareces bot|pareces un bot|no me repitas|siempre dices lo mismo|por que dijiste eso|por que respondes asi|tu que piensas|que piensas tu|y tu que opinas|que opinas tu)\b/.test(
      norm
    );
  const isOpinionOrSkepticism =
    /\b(creo que|yo creo|pienso que|yo pienso|me parece|opino|siento que|para mi|a veces pienso|no estoy seguro|no estoy segura|dudo que|no me convence|no creo que|tampoco|qué locura|que locura|que pereza|que rabia|me da risa|curioso que|la gente|hoy en dia|ultimamente)\b/.test(
      norm
    );
  const mentionsFoodOrDrink =
    /\b(cafe|cafecito|cafe con leche|tinto|expreso|capuchino|latte|te|desayuno|almuerzo|comida|cena|pan|leche|jugo|cerveza|agua)\b/.test(
      norm
    );
  const hasExplicitPersonalEventOrMood =
    /\b(me compre|compre|ayer fui|hoy me|me tome|me paso|estoy cansado|estoy cansada|agotado|estresado|me gusta|me encanta|ando pensando|estuve pensando|quiero empezar|empece|estrene|guitarra|acustica)\b/.test(
      norm
    ) &&
    !(mentionsFoodOrDrink && !/\b(guitarra|acustica|cansado|cansada|agotado|estresado|pelicula|libro|viaje|musica)\b/.test(norm));
  const isOpenWhyOrHow =
    clean.includes('?') &&
    /\b(por que|como ves|que opinas|tu opinion|tu postura|que piensas|te parece|sera que|vale la pena|valdra la pena)\b/.test(
      norm
    );

  return buildDirectOpenChatReply({
    clean,
    norm,
    personality,
    traits,
    entityHint: cleanEntity,
    activeTopic: followUpIntent.activeTopic,
    isMetaOrPushback,
    isOpinion: (isOpinionOrSkepticism || isOpenWhyOrHow) && !hasExplicitPersonalEventOrMood,
    isPersonalEvent: hasExplicitPersonalEventOrMood,
  });
}

export interface TitanEvidenceDiagnostics {
  failureReason?:
    | 'offline'
    | 'conflict'
    | 'single-source'
    | 'no-consensus'
    | 'timeout'
    | 'insufficient';
  sourcesCheckedCount?: number;
  providersChecked?: string[];
  isFollowUpSearch?: boolean;
  safeContextHint?: string;
}

function polishFactStatement(raw: string): string {
  let clean = cleanSnippetText(raw, 250);
  if (!clean) return '';

  // Convierte pares estructurados de Wikidata en una frase natural en español
  const wikidataHeadMatch = clean.match(
    /^([A-ZÁÉÍÓÚÜÑ][^:]{2,45}):\s*[^,]*?,\s*jefe de Estado:\s*([^,(]+?)(?:\s*\((desde\s+[^)]+)\))?(?:,\s*jefe de Gobierno:\s*([^,(.]+?)(?:\s*\([^)]+\))?)?(?:,|\.)/i
  );
  if (wikidataHeadMatch) {
    const entity = wikidataHeadMatch[1].trim();
    const headState = wikidataHeadMatch[2].trim();
    const sinceState = wikidataHeadMatch[3]?.trim();
    const headGov = wikidataHeadMatch[4]?.trim();
    if (!headGov || normalizePromptForMatch(headGov) === normalizePromptForMatch(headState)) {
      clean = `${entity} tiene como jefe de Estado y de Gobierno a ${headState}${sinceState ? ` (${sinceState})` : ''}`;
    } else {
      clean = `${entity} tiene como jefe de Estado a ${headState}${sinceState ? ` (${sinceState})` : ''} y como jefe de Gobierno a ${headGov}`;
    }
  }

  clean = clean.replace(/\s+/g, ' ').replace(/\.\.+$/, '.').trim();
  if (!/[.!?]$/.test(clean)) {
    clean = `${clean}.`;
  }
  return clean;
}

function deduplicateStatements(items: string[]): string[] {
  const unique: string[] = [];
  for (const raw of items) {
    const clean = polishFactStatement(raw);
    if (clean.length < 12) continue;
    const tokens = new Set(
      normalizePromptForMatch(clean)
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 4)
    );
    const isNearDuplicate = unique.some((existing) => {
      const exTokens = normalizePromptForMatch(existing)
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 4);
      if (exTokens.length === 0 || tokens.size === 0) return false;
      const overlap = exTokens.filter((t) => tokens.has(t)).length;
      return overlap / Math.min(exTokens.length, tokens.size) >= 0.72;
    });
    if (!isNearDuplicate) {
      unique.push(clean);
    }
  }
  return unique;
}

export function formatEvidenceWithPersonality(params: {
  query: string;
  personality: ResolvedTitanPersonality;
  acceptedStatements: string[];
  qualifiedStatements: string[];
  offlineFallback: boolean;
  confidenceBand: 'alta' | 'media' | 'baja';
  hasContradictions?: boolean;
  isTimeSensitive?: boolean;
  diagnostics?: TitanEvidenceDiagnostics;
}): string {
  const {
    query,
    personality,
    acceptedStatements,
    qualifiedStatements,
    offlineFallback,
    confidenceBand,
    hasContradictions,
    isTimeSensitive,
    diagnostics,
  } = params;
  const traits = detectCustomPersonalityTraits(personality.customText);

  const cleanTopic = query.replace(/[¿?¡!]+/g, '').trim().slice(0, 72);
  const accepted = deduplicateStatements(acceptedStatements);
  const qualified = deduplicateStatements(qualifiedStatements);

  const insufficientCurrentEvidence =
    Boolean(isTimeSensitive) &&
    (accepted.length === 0 || Boolean(hasContradictions));

  // Caso 1: Sin datos confirmados suficientes (honestidad directa y natural sin frases de plantilla)
  if (offlineFallback || (accepted.length === 0 && qualified.length === 0) || insufficientCurrentEvidence) {
    const sourcesCheckedCount = diagnostics?.sourcesCheckedCount ?? 0;
    const reason =
      diagnostics?.failureReason ??
      (hasContradictions
        ? 'conflict'
        : offlineFallback
          ? 'offline'
          : sourcesCheckedCount <= 1
            ? 'single-source'
            : 'insufficient');

    const safeContext =
      reason !== 'conflict' && diagnostics?.safeContextHint
        ? ` ${cleanSnippetText(diagnostics.safeContextHint, 110)}`
        : '';

    if (traits.brief && personality.id === 'personalizada') {
      return reason === 'offline'
        ? `No tengo búsqueda en línea activa para confirmar ${cleanTopic}.`
        : `No encontré confirmación sobre ${cleanTopic}.`;
    }

    switch (reason) {
      case 'conflict':
        return `Las fuentes consultadas sobre ${cleanTopic} no coinciden entre sí, así que no tengo ese dato confirmado.`;
      case 'single-source':
        return `Solo encontré una referencia parcial sobre ${cleanTopic}, insuficiente para confirmarlo.${safeContext}`.trim();
      case 'timeout':
        return `La consulta sobre ${cleanTopic} agotó el tiempo límite antes de poder confirmarlo.${safeContext}`.trim();
      case 'offline':
        return `No tengo acceso a búsqueda abierta en este momento para confirmar ${cleanTopic}.${safeContext}`.trim();
      default:
        return `No encontré información confirmada en fuentes abiertas sobre ${cleanTopic}.${safeContext}`.trim();
    }
  }

  // Caso 2: Síntesis directa de hechos contrastados sin encabezados de plantilla
  const mainFacts = (accepted.length > 0 ? accepted : qualified).slice(0, 2);
  const secondaryNuance =
    accepted.length > 0 && qualified.length > 0 && !traits.brief
      ? qualified.find((q) => !mainFacts.some((m) => normalizePromptForMatch(m) === normalizePromptForMatch(q))) ?? ''
      : '';
  const lowConfidenceTail =
    confidenceBand === 'baja' || hasContradictions
      ? ' Ten en cuenta que la información disponible tiene matices parciales.'
      : '';

  const coreParagraph = mainFacts.join(' ');
  const combinedParagraph = `${coreParagraph}${secondaryNuance ? ` ${secondaryNuance}` : ''}${lowConfidenceTail}`.trim();

  if (traits.brief && personality.id === 'personalizada') {
    return mainFacts[0];
  }
  if ((traits.bulleted && personality.id === 'personalizada') || personality.id === 'estratega-analitico') {
    const items = [...mainFacts, ...(secondaryNuance ? [secondaryNuance] : [])].slice(0, 3);
    return items.map((item) => `• ${item}`).join('\n');
  }
  if (personality.id === 'tecnico-constructor') {
    return mainFacts.length > 1 ? mainFacts.join('\n') + (secondaryNuance ? `\n${secondaryNuance}` : '') : combinedParagraph;
  }
  if (personality.id === 'conversacional-relajado') {
    return `${coreParagraph}${secondaryNuance ? ` Además, ${secondaryNuance.charAt(0).toLowerCase()}${secondaryNuance.slice(1)}` : ''}${lowConfidenceTail}`.trim();
  }
  return combinedParagraph;
}

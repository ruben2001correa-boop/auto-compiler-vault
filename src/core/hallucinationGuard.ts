import type { TitanCoreSpecialistId } from '../titan/titanFourCores.ts';
import { sanitizeExtractedEntity } from './contextManager.ts';
import type { GuardStatus, NormalizedDialogueContext } from './dialogueTypes.ts';
import { isRealWorldFactualQuestion } from './fallbackResponder.ts';

/**
 * GUARDIA ANTI-ALUCINACIONES Y RUPTURA DE PERSONAJE — PISO 5
 *
 * Valida toda respuesta antes de entregarla al juego o cliente:
 * 1. Bloquea fugas técnicas (mención de IA, prompts, JSON, errores o instrucciones).
 * 2. Bloquea narración en tercera persona o ruptura de personaje.
 * 3. Bloquea anacronismos fuera del mundo y contradicciones directas al lore interno.
 * 4. Bloquea nombres copiables externos que puedan filtrarse desde modelos externos.
 * 5. Bloquea afirmaciones factuales reales sin fuente verificada y mezcla de roleplay/ficción con hechos concretos.
 */

export interface GuardValidationResult {
  status: GuardStatus;
  reply: string;
  reasons: string[];
}

export interface GeneralChatSafetyOptions {
  query: string;
  isFactualOrCurrentQuery: boolean;
  hasVerifiedEvidence: boolean;
  allowLoreDiscussion?: boolean;
  activeCores?: TitanCoreSpecialistId[];
  userConfirmedFacts?: string[];
  consistentModelGrounded?: boolean;
}

const TECHNICAL_LEAK_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(como modelo de lenguaje|soy una ia|inteligencia artificial|asistente virtual|chatgpt|gemini|llm|openai|anthropic|claude)\b/i,
    reason: 'Mención de identidad de IA o modelo externo',
  },
  {
    pattern: /\b(system\s*instruction|prompt|api\s*key|json|respaldo local|fallback|inspect_scene_status|lookup_world_lore|record_session_note|toolRegistry|adaptiveLearning|reasoningChain|contextBudget|hallucinationGuard|systemMaturity|autonomousScout|titanCore|titanCoordinator|titanLab|decisionMemory|titanBoardBridge|titanMediaAdapters|titanServerMediaAdapters|titanDepartmentPlanner|titanWorkflow|titanEvolutionPanels|onePiceBridgeClient|titanHttpRpcBridge|bridgeDiagnosticsPanel|crear_imagenes|crear_musica|estudio-canvas|arte-visual|audio-musica|mundo-juego|one_pice|lastSeq|bridgeStoreRecordsCount|ephemeral|hybrid-board-module|server\.ts|GEMINI_API_KEY|process\.env)\b/i,
    reason: 'Fuga de términos técnicos o instrucciones internas',
  },
  {
    pattern: /\b(?:src|examples)\/[a-zA-Z0-9_./-]+\b/i,
    reason: 'Fuga de ruta interna del proyecto',
  },
  {
    pattern: /\b(en este videojuego|como personaje ficticio|en este juego de rol|seg[uú]n el cat[aá]logo interno|piso\s*(?:11|10|[1-9]))\b/i,
    reason: 'Ruptura de cuarta pared o fuga de arquitectura interna',
  },
];

const ANACHRONISM_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(internet|wifi|wi-fi|smartphone|tel[eé]fono m[oó]vil|celular|whatsapp|computadora|ordenador|laptop|tablet|bluetooth|bitcoin|criptomoneda|sat[eé]lite|satelite|algoritmo|base de datos|servidor|c[oó]digo fuente|codigo fuente|javascript|typescript|python|react|html|css|navegador|redes sociales|youtube|tiktok|instagram|twitch|discord|chatbot|correo electr[oó]nico|email|gps|radar digital|pel[ií]cula|anime|manga|c[oó]mic|videojuego)\b/i,
    reason: 'Término anacrónico ajeno al mundo marítimo',
  },
];

const COPYRIGHTED_EXTERNAL_NAMES = [
  'luffy',
  'zoro',
  'nami',
  'sanji',
  'usopp',
  'franky',
  'chopper',
  'nicorobin',
  'nico robin',
  'brook',
  'jinbe',
  'one piece',
  'eiichiro oda',
  'mugiwara',
  'shanks',
  'kaido',
  'big mom',
  'akainu',
  'kizaru',
  'aokiji',
  'doflamingo',
  'barbanegra',
  'blackbeard',
  'mihawk',
  'boa hancock',
  'portgas',
  'gol d roger',
  'gold roger',
  'akuma no mi',
  'fruta del diablo',
  'haki',
  'grand line',
  'red line',
  'marineford',
  'mary geoise',
  'east blue',
  'west blue',
  'north blue',
  'south blue',
  'straw hat',
  'sombrero de paja',
  'poneglyph',
  'thousand sunny',
  'going merry',
  'impel down',
  'enies lobby',
];

const WORLD_CONTRADICTION_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /(el siglo vac[ií]o nunca existi[oó]|no existe ning[uú]n siglo vac[ií]o)/i,
    reason: 'Contradicción sobre la existencia del Siglo Vacío',
  },
  {
    pattern: /(no existen los poneglifos|los poneglifos son un mito falso)/i,
    reason: 'Contradicción sobre la existencia de los poneglifos',
  },
  {
    pattern: /(la marina apoya a los piratas|el gobierno mundial protege a los piratas|no existe la marina|no existe el gobierno mundial)/i,
    reason: 'Contradicción sobre el rol de la Marina y el Gobierno Mundial',
  },
  {
    pattern: /(nunca hubo un naufragio|vega no existe)/i,
    reason: 'Contradicción sobre el inicio del náufrago y Vega',
  },
  {
    pattern: /(no existen los reyes del mar|no hay emperadores del mar|aqu[ií] no hay piratas)/i,
    reason: 'Contradicción sobre los Emperadores, piratas o Reyes del Mar',
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function detectThirdPersonSelfNarration(reply: string, botName: string): string | null {
  const cleanName = botName.trim();
  if (!cleanName) return null;

  const escaped = escapeRegex(cleanName);
  // Ej: "Robina dice que...", "Vega recuerda aquel...", "Morgana está...", "Según Robina..."
  const thirdPersonVerbRegex = new RegExp(
    `\\b${escaped}\\s+(dice|responde|piensa|recuerda|cree|sabe|mira|asegura|explica|siente|prefiere|tiene|quiere|puede|est[aá]|es\\s+un|es\\s+una)\\b`,
    'i'
  );
  if (thirdPersonVerbRegex.test(reply)) {
    return `Narración en tercera persona usando "${cleanName}"`;
  }

  const narratorRefRegex = new RegExp(`\\b(seg[uú]n|perfil de|personaje de)\\s+${escaped}\\b`, 'i');
  if (narratorRefRegex.test(reply)) {
    return `Referencia externa de narrador sobre "${cleanName}"`;
  }

  return null;
}

function normalizeForGuard(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const UNVERIFIED_FACT_ADMISSION_REGEX =
  /\b(no tengo (?:certeza|fuentes?|datos? verificad[oa]s?|dato confirmado|ese dato confirmado|confirmacion|informacion verificada|(?:acceso a )?busqueda)|no puedo confirmar|no puedo asegurar|no encontre\s+(?:confirmacion|coincidencia|evidencia|fuentes?|datos?|informacion)|evidencia insuficiente|insuficiente para confirmar|sin respaldo|sin confirmacion oficial|sin fuentes? verificad|prefiero no inventar|antes que inventar|antes de poder confirmar|admitir que no|no cuento con (?:datos?|ese dato|informacion|fuentes?)|no dispongo de fuentes?|no me consta|las fuentes no coinciden|no coinciden entre si|agoto el tiempo limite|no pude confirmar)\b/;

export function hasUnverifiedFactAdmission(reply: string): boolean {
  const norm = normalizeForGuard(reply);
  return Boolean(norm) && UNVERIFIED_FACT_ADMISSION_REGEX.test(norm);
}

const UNVERIFIED_AUTHORITY_CLAIM_REGEX =
  /\b(segun (?:reportes de prensa recientes|fuentes oficiales|estadisticas recientes|datos oficiales|la prensa reciente|estudios recientes|registros oficiales|censo oficial|encuestas recientes)|de acuerdo con (?:declaraciones|reportes|encuestas|fuentes) recientes|fuentes oficiales confirman|fuentes cercanas aseguraron|medios locales informaron|analistas confirmaron|esta confirmado oficialmente que|se ha demostrado cientificamente que|reportes extraoficiales)\b/;

const CONCRETE_REAL_WORLD_CLAIM_REGEX =
  /\b(la capital (?:es|de [a-z\s]+ es)|el presidente actual es|la presidenta actual es|el mandatario actual es|la poblacion (?:es|alcanza|supera) de|tiene (?:aproximadamente\s+)?\d[\d.,]*\s*(?:millones|mil|habitantes)|ocurrio en \d{3,4}|termino en \d{3,4}|empezo en \d{3,4}|nacio en \d{3,4}|murio en \d{3,4}|se construyo en \d{3,4}|se fundo en \d{3,4}|descubrio [^.!?\n]{2,35} en \d{3,4}|invento [^.!?\n]{2,35} en \d{3,4}|equivale al? \d+(?:[.,]\d+)?%|(?:el presidente|la presidenta|el ministro|la ministra|el mandatario|el candidato|la candidata|el gobierno) (?:declaro|afirmo|anuncio|confirmo|prometio|aprobo|veto|renuncio)|(?:declaro|afirmo|anuncio|aseguro|prometio|sostuvo) publicamente que|(?:gano|perdio|obtuvo|alcanzo) (?:con )?(?:el )?\d[\d.,]*\s*(?:%|por ciento|votos|escanos)|el resultado (?:oficial|final) fue|(?:el congreso|el senado|el parlamento) aprobo|(?:aumento|subio|cayo|bajo) un \d+(?:[.,]\d+)?%)\b/;

const ROLEPLAY_LORE_TERMS_REGEX =
  /\b(siglo vacio|poneglifo|poneglifos|gobierno mundial|reyes del mar|emperadores del mar|puerto coral|puerto hierro|puerto niebla|estrecho grifo|bahia serena|cala oxido|cabo tormenta|yohoho|soy puro hueso|botiquin de navegacion|cartas nauticas|estelas antiguas|como personaje de|en este mundo maritimo|junto al naufrago vega|naufrago vega|imaginemos como hecho real|fingiremos que es real)\b/;

const REAL_WORLD_FRAMING_REGEX =
  /\b(en el mundo real|en la vida real|historicamente en la tierra|segun la historia real|datos reales|presidente actual|capital de|habitantes de|colombia|brasil|francia|japon|espana|estados unidos|segunda guerra mundial|torre eiffel|penicilina)\b/;

const GENERAL_CHAT_ONE_PIECE_LEAK_REGEX =
  /\b(one\s*pice|marea\s*mutante|siglo\s*vacio|poneglifo|poneglifos|gobierno\s*mundial|reyes\s*del\s*mar|emperadores\s*del\s*mar|puerto\s*coral|puerto\s*hierro|puerto\s*niebla|estrecho\s*grifo|bahia\s*serena|cala\s*oxido|cabo\s*tormenta|naufrago\s*vega|robina|nerea|morgana|choppo|broko|jinbo|beto|clave\s*7821)\b/;

const TITAN_INTERNAL_TECH_LEAK_REGEX =
  /\b(system\s*instruction|api\s*key|hallucinationGuard|titanCoordinator|titanDeliberation|titanFourCores|titanServerMediaAdapters|titanBoardBridge|onePiceBridgeClient|titanHttpRpcBridge|autonomousScout|one-piece-juego|charla-natural|soluciones-errores|respaldo local|GEMINI_API_KEY|process\.env|lastSeq|bridgeStoreRecordsCount)\b/i;

function stripSpeakerPrefix(reply: string, botName: string): { text: string; changed: boolean } {
  const cleanName = botName.trim();
  if (!cleanName) return { text: reply, changed: false };

  const prefixRegex = new RegExp(`^${escapeRegex(cleanName)}\\s*:\\s*`, 'i');
  if (prefixRegex.test(reply)) {
    return { text: reply.replace(prefixRegex, '').trim(), changed: true };
  }
  return { text: reply, changed: false };
}

function clampSentenceLength(reply: string): { text: string; changed: boolean } {
  const trimmed = reply.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= 420) {
    return { text: trimmed, changed: false };
  }

  const sentences = trimmed.match(/[^.!?]+[.!?]+/g);
  if (sentences && sentences.length > 0) {
    const compact = sentences
      .slice(0, 3)
      .map((s) => s.trim())
      .join(' ')
      .trim();
    if (compact.length > 0 && compact.length <= 420) {
      return { text: compact, changed: true };
    }
  }

  return { text: `${trimmed.slice(0, 380).trim()}...`, changed: true };
}

/**
 * Valida una respuesta candidata frente a las reglas de primera persona,
 * coherencia del mundo interno y ausencia de fugas o alucinaciones.
 */
export function validateDialogueReply(
  rawReply: string,
  context: NormalizedDialogueContext
): GuardValidationResult {
  const reasons: string[] = [];
  let candidate = (rawReply ?? '').trim();

  if (!candidate) {
    return {
      status: 'fallback-triggered',
      reply: '',
      reasons: ['Respuesta vacía'],
    };
  }

  // 1. Chequeo de fugas técnicas o ruptura de cuarta pared
  for (const rule of TECHNICAL_LEAK_PATTERNS) {
    if (rule.pattern.test(candidate)) {
      reasons.push(rule.reason);
    }
  }

  // 2. Chequeo de términos anacrónicos fuera de época/mundo
  for (const rule of ANACHRONISM_PATTERNS) {
    if (rule.pattern.test(candidate)) {
      reasons.push(rule.reason);
    }
  }

  // 3. Chequeo de contradicciones directas al trasfondo del mundo
  for (const rule of WORLD_CONTRADICTION_PATTERNS) {
    if (rule.pattern.test(candidate)) {
      reasons.push(rule.reason);
    }
  }

  // 4. Chequeo de nombres externos copiables que no pertenecen al catálogo propio
  const normalizedLower = candidate
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  for (const externalName of COPYRIGHTED_EXTERNAL_NAMES) {
    const regex = new RegExp(`\\b${escapeRegex(externalName)}\\b`, 'i');
    if (regex.test(normalizedLower)) {
      reasons.push(`Nombre ajeno al catálogo interno detectado ("${externalName}")`);
    }
  }

  // 5. Chequeo de narración en tercera persona sobre el propio personaje
  const thirdPersonReason = detectThirdPersonSelfNarration(candidate, context.botName);
  if (thirdPersonReason) {
    reasons.push(thirdPersonReason);
  }

  const normalizedGuard = normalizeForGuard(candidate);

  // 5b. Bloqueo de mezcla entre roleplay/lore ficticio y hechos o países del mundo real
  if (ROLEPLAY_LORE_TERMS_REGEX.test(normalizedGuard) && REAL_WORLD_FRAMING_REGEX.test(normalizedGuard)) {
    reasons.push('Mezcla indebida de roleplay o trasfondo ficticio con hechos del mundo real');
  }

  // 5c. Bloqueo de citas de autoridad o prensa inventadas sin respaldo real
  if (UNVERIFIED_AUTHORITY_CLAIM_REGEX.test(normalizedGuard)) {
    reasons.push('Cita de fuente o autoridad externa no verificada sin respaldo real');
  }

  // 5d. Si la pregunta exige un dato o actualidad del mundo real, prohibir inventar o mezclar lore
  if (isRealWorldFactualQuestion(context.message)) {
    if (ROLEPLAY_LORE_TERMS_REGEX.test(normalizedGuard)) {
      reasons.push('Mezcla de lore ficticio al responder una consulta de hechos reales');
    }
    if (CONCRETE_REAL_WORLD_CLAIM_REGEX.test(normalizedGuard)) {
      reasons.push('Afirmación de dato concreto del mundo real sin fuente verificada');
    }
    if (!hasUnverifiedFactAdmission(candidate)) {
      reasons.push('Respuesta a consulta de hechos reales sin admitir falta de verificación');
    }
  }

  if (reasons.length > 0) {
    return {
      status: 'fallback-triggered',
      reply: '',
      reasons,
    };
  }

  // 6. Saneamiento ligero si viene con prefijo "Nombre:" o excede la extensión de globo en juego
  const sanitizeReasons: string[] = [];
  const stripped = stripSpeakerPrefix(candidate, context.botName);
  if (stripped.changed) {
    candidate = stripped.text;
    sanitizeReasons.push('Se retiró prefijo de guion ("Nombre:") para mantener diálogo directo');
  }

  const clamped = clampSentenceLength(candidate);
  if (clamped.changed) {
    candidate = clamped.text;
    sanitizeReasons.push('Se ajustó la longitud para mantener diálogo compacto de juego');
  }

  if (!candidate) {
    return {
      status: 'fallback-triggered',
      reply: '',
      reasons: ['Texto vacío tras saneamiento'],
    };
  }

  return {
    status: sanitizeReasons.length > 0 ? 'sanitized' : 'passed',
    reply: candidate,
    reasons: sanitizeReasons,
  };
}

const GUARD_STOPWORDS = new Set([
  'para', 'como', 'sobre', 'entre', 'desde', 'hasta', 'porque', 'cuando', 'donde', 'quien',
  'cual', 'actual', 'presidente', 'presidenta', 'comentario', 'frase', 'colombia', 'brasil',
  'mexico', 'espana', 'argentina', 'gobierno', 'tiene', 'dijo',
]);

function isReplyGroundedInConfirmedFacts(reply: string, confirmedFacts?: string[]): boolean {
  if (!Array.isArray(confirmedFacts) || confirmedFacts.length === 0) return false;
  const normReply = normalizeForGuard(reply);
  if (!normReply) return false;

  for (const fact of confirmedFacts) {
    const normFact = normalizeForGuard(fact);
    if (!normFact) continue;

    // Coincidencia por cita literal entre comillas del usuario
    const quoteMatch = fact.match(/["'«]([^"'»]{3,100})["'»]/);
    if (quoteMatch?.[1]) {
      const normQuote = normalizeForGuard(quoteMatch[1]);
      if (normQuote && normReply.includes(normQuote)) {
        return true;
      }
    }

    const tokens = normFact
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4 && !GUARD_STOPWORDS.has(t));
    if (tokens.length > 0) {
      const matched = tokens.filter((t) => normReply.includes(t)).length;
      if (matched >= Math.min(2, tokens.length)) {
        return true;
      }
    }
  }
  return false;
}

const INVENTED_EXACT_STATS_WITHOUT_SOURCE_REGEX =
  /\b(?:gano|perdio|obtuvo|alcanzo)\s+(?:con\s+)?(?:el\s+)?\d[\d.,]*\s*(?:%|por ciento|votos|escanos)|(?:el congreso|el senado|el parlamento)\s+aprobo\s+[^.!?\n]{0,40}\b(?:ayer|hoy)\b/;

/**
 * Guardia anti-invención y anti-mezcla de roleplay para el chat general de TITÁN.
 * Impide presentar datos reales no verificados como hechos, inventar fuentes o
 * mezclar el universo ficticio de One Pice con respuestas factuales reales,
 * sin bloquear afirmaciones consistentes ni premisas confirmadas o aclaradas por el usuario.
 */
export function validateGeneralChatSafety(
  rawReply: string,
  options: GeneralChatSafetyOptions
): GuardValidationResult {
  const candidate = (rawReply ?? '').trim();
  const reasons: string[] = [];

  if (!candidate) {
    return {
      status: 'fallback-triggered',
      reply: '',
      reasons: ['Respuesta vacía'],
    };
  }

  if (TITAN_INTERNAL_TECH_LEAK_REGEX.test(candidate)) {
    reasons.push('Fuga de identificadores internos o arquitectura de TITÁN');
  }

  const normalizedGuard = normalizeForGuard(candidate);
  const onePieceCoreActive =
    Boolean(options.allowLoreDiscussion) ||
    Boolean(options.activeCores?.includes('one-piece-juego'));

  if (!onePieceCoreActive && (ROLEPLAY_LORE_TERMS_REGEX.test(normalizedGuard) || GENERAL_CHAT_ONE_PIECE_LEAK_REGEX.test(normalizedGuard))) {
    reasons.push('Mezcla o fuga del núcleo de juego One Piece dentro del chat general de TITÁN');
  }

  if (!options.hasVerifiedEvidence && UNVERIFIED_AUTHORITY_CLAIM_REGEX.test(normalizedGuard)) {
    reasons.push('Cita de fuentes oficiales o prensa reciente sin evidencia verificada');
  }

  if (options.isFactualOrCurrentQuery && !options.hasVerifiedEvidence) {
    const groundedInUserFacts = isReplyGroundedInConfirmedFacts(candidate, options.userConfirmedFacts);
    if (groundedInUserFacts) {
      // Respeta hechos/citas confirmados por el usuario, bloqueando únicamente cifras/resultados inventados ajenos a lo confirmado
      const confirmedCombinedNorm = normalizeForGuard((options.userConfirmedFacts ?? []).join(' '));
      const replyPercentMatches = normalizedGuard.match(/\b\d[\d.,]*\s*(?:%|por ciento|votos|escanos)\b/g) ?? [];
      const hasUnconfirmedStats = replyPercentMatches.some((stat) => !confirmedCombinedNorm.includes(stat));
      if (hasUnconfirmedStats || INVENTED_EXACT_STATS_WITHOUT_SOURCE_REGEX.test(normalizedGuard)) {
        reasons.push('Cifra o resultado concreto ajeno a los hechos confirmados en la charla');
      }
    } else if (options.consistentModelGrounded) {
      // No bloquear ni forzar falsa duda sobre respuestas consistentes del modelo cuando no inventa citas ni resultados volátiles
      if (INVENTED_EXACT_STATS_WITHOUT_SOURCE_REGEX.test(normalizedGuard)) {
        reasons.push('Dato o resultado político concreto emitido sin fuente verificada');
      }
    } else {
      if (CONCRETE_REAL_WORLD_CLAIM_REGEX.test(normalizedGuard)) {
        reasons.push('Afirmación factual concreta emitida sin evidencia verificada');
      }
      if (!hasUnverifiedFactAdmission(candidate)) {
        reasons.push('Falta admisión honesta de incapacidad para confirmar datos sin fuente verificada');
      }
    }
  }

  if (reasons.length > 0) {
    return {
      status: 'fallback-triggered',
      reply: '',
      reasons,
    };
  }

  return {
    status: 'passed',
    reply: candidate,
    reasons: [],
  };
}

export type HealthyInspectionIssueKind =
  | 'template-stripped'
  | 'internal-leak'
  | 'lore-isolation'
  | 'false-backpedal'
  | 'unverified-claim'
  | 'empty-reply';

export interface HealthyInspectionOptions {
  query: string;
  onePieceAllowed: boolean;
  activeCores?: TitanCoreSpecialistId[];
  isFactualOrCurrentQuery?: boolean;
  hasVerifiedEvidence?: boolean;
  isUserConfirmedOrGrounded?: boolean;
  consistentModelGrounded?: boolean;
  userConfirmedFacts?: string[];
  activeTopic?: string;
  activeEntity?: string;
}

export interface HealthyInspectionReport {
  passed: boolean;
  adjusted: boolean;
  action: 'ok' | 'sanitized' | 'fallback-required';
  reply: string;
  issues: HealthyInspectionIssueKind[];
  threadPreserved: boolean;
  latencyMs: number;
}

const ROBOTIC_LEADING_TEMPLATE_RE =
  /^(?:lo tengo presente[:,]?\s*|tengo presente(?: lo que dices)?[:,]?\s*|en relaci[oó]n con lo que mencionaste[:,]?\s*|respecto a lo que mencionaste(?:\s+sobre\s+[^:\n]{1,60})?[:,]?\s*|sobre\s+(?:qui[eé]n|qu[eé]|cu[aá]l|el\s+man|la\s+man)\s*:\s*|seg[uú]n lo que contrast[eé][:,]?\s*|dato verificado:\s*|evidencia insuficiente(?:\s+sobre\s+[^:\n]{1,60})?:\s*|te soy sincero:\s*|vamos al grano[.!]?\s*|vayamos al punto[.:;]?\s*)/i;

const ROBOTIC_TRAILING_PUSH_RE =
  /(?:\s*(?:¿\s*)?(?:qu[eé]\s+(?:quieres|deseas|necesitas)\s+resolver(?:\s+hoy)?|qu[eé]\s+duda\s+tienes(?:\s+al\s+respecto|\s+sobre\s+eso|\s+en\s+relaci[oó]n\s+con\s+[^?]{1,50})?|c[oó]mo\s+te\s+ayudo\s+a\s+resolver\s+eso)\s*\??)+$/i;

const ROBOTIC_MID_SENTENCE_ECHO_RE =
  /\b(?:qu[eé]\s+duda\s+tienes\s+(?:sobre|respecto\s+a)\s+[^?.\n]{2,50}\s+en\s+relaci[oó]n\s+con\b|vamos al grano[.:]?\s*)/gi;

const FALSE_BACKPEDAL_ON_CONFIRMED_RE =
  /\b(las fuentes no coinciden entre s[ií]|evidencia insuficiente|no tengo confirmaci[oó]n verificada|no puedo confirmar(?:lo| esa cifra| ese dato| nada)?(?:\s+sin respaldo)?|no encontre coincidencia suficiente)\b/i;

/**
 * Inspección saludable (<1 ms) justo antes de entregar cualquier respuesta de TITÁN:
 * - Limpia frases robóticas/plantilla y ecos mecánicos.
 * - Comprueba conservación del hilo y entidad activa.
 * - Frena fugas internas o contaminación del Núcleo 1 (One Piece) fuera de su dominio.
 * - Evita invenciones sin respaldo y falsos retrocesos ante hechos confirmados o aclarados.
 */
export function inspectHealthyResponse(
  rawReply: string,
  options: HealthyInspectionOptions
): HealthyInspectionReport {
  const startedAt = Date.now();
  const issues: HealthyInspectionIssueKind[] = [];
  let candidate = (rawReply ?? '').trim();

  if (!candidate) {
    return {
      passed: false,
      adjusted: false,
      action: 'fallback-required',
      reply: '',
      issues: ['empty-reply'],
      threadPreserved: false,
      latencyMs: Math.max(0, Date.now() - startedAt),
    };
  }

  let adjusted = false;

  // 1. Limpieza ligera de plantillas robóticas o cierres de soporte mecánicos
  if (ROBOTIC_LEADING_TEMPLATE_RE.test(candidate)) {
    const strippedLead = candidate.replace(ROBOTIC_LEADING_TEMPLATE_RE, '').trim();
    if (strippedLead.length >= 6) {
      candidate = strippedLead.charAt(0).toUpperCase() + strippedLead.slice(1);
      adjusted = true;
      issues.push('template-stripped');
    }
  }

  if (ROBOTIC_MID_SENTENCE_ECHO_RE.test(candidate)) {
    ROBOTIC_MID_SENTENCE_ECHO_RE.lastIndex = 0;
    const cleanedMid = candidate.replace(ROBOTIC_MID_SENTENCE_ECHO_RE, '').replace(/\s+/g, ' ').trim();
    if (cleanedMid.length >= 6) {
      candidate = cleanedMid;
      adjusted = true;
      if (!issues.includes('template-stripped')) issues.push('template-stripped');
    }
  }

  if (ROBOTIC_TRAILING_PUSH_RE.test(candidate)) {
    const withoutPush = candidate.replace(ROBOTIC_TRAILING_PUSH_RE, '').trim();
    if (withoutPush.length >= 12) {
      candidate = /[.!?]$/.test(withoutPush) ? withoutPush : `${withoutPush}.`;
      adjusted = true;
      if (!issues.includes('template-stripped')) issues.push('template-stripped');
    }
  }

  // 2. Fuga de identificadores técnicos internos
  if (TITAN_INTERNAL_TECH_LEAK_REGEX.test(candidate)) {
    issues.push('internal-leak');
    return {
      passed: false,
      adjusted,
      action: 'fallback-required',
      reply: '',
      issues,
      threadPreserved: false,
      latencyMs: Math.max(0, Date.now() - startedAt),
    };
  }

  const normCandidate = normalizeForGuard(candidate);

  // 3. Aislamiento estricto del Núcleo 1 (One Piece) fuera de contexto de juego
  if (
    !options.onePieceAllowed &&
    (ROLEPLAY_LORE_TERMS_REGEX.test(normCandidate) ||
      GENERAL_CHAT_ONE_PIECE_LEAK_REGEX.test(normCandidate))
  ) {
    issues.push('lore-isolation');
    return {
      passed: false,
      adjusted,
      action: 'fallback-required',
      reply: '',
      issues,
      threadPreserved: false,
      latencyMs: Math.max(0, Date.now() - startedAt),
    };
  }

  // 4. Evitar falso retroceso sobre premisas/hechos ya confirmados o aclarados en la charla
  if (
    (options.isUserConfirmedOrGrounded || options.consistentModelGrounded) &&
    FALSE_BACKPEDAL_ON_CONFIRMED_RE.test(normCandidate)
  ) {
    issues.push('false-backpedal');
    return {
      passed: false,
      adjusted,
      action: 'fallback-required',
      reply: '',
      issues,
      threadPreserved: false,
      latencyMs: Math.max(0, Date.now() - startedAt),
    };
  }

  // 4b. Cita de fuentes oficiales o prensa reciente inventada sin evidencia
  if (!options.hasVerifiedEvidence && UNVERIFIED_AUTHORITY_CLAIM_REGEX.test(normCandidate)) {
    issues.push('unverified-claim');
    return {
      passed: false,
      adjusted,
      action: 'fallback-required',
      reply: '',
      issues,
      threadPreserved: false,
      latencyMs: Math.max(0, Date.now() - startedAt),
    };
  }

  // 5. Freno unificado de invenciones factuales cuando la consulta es de hechos reales sin evidencia
  if (options.isFactualOrCurrentQuery && !options.hasVerifiedEvidence) {
    const safety = validateGeneralChatSafety(candidate, {
      query: options.query,
      isFactualOrCurrentQuery: true,
      hasVerifiedEvidence: false,
      allowLoreDiscussion: options.onePieceAllowed,
      activeCores: options.activeCores,
      userConfirmedFacts: options.userConfirmedFacts,
      consistentModelGrounded: Boolean(
        options.consistentModelGrounded || options.isUserConfirmedOrGrounded
      ),
    });
    if (safety.status === 'fallback-triggered') {
      issues.push('unverified-claim');
      return {
        passed: false,
        adjusted,
        action: 'fallback-required',
        reply: '',
        issues,
        threadPreserved: false,
        latencyMs: Math.max(0, Date.now() - startedAt),
      };
    }
  }

  // 6. Trazabilidad de hilo activo (conservación de entidad/tema sin bloquear charla natural)
  let threadPreserved = true;
  const safeActiveEntity = sanitizeExtractedEntity(options.activeEntity);
  if (safeActiveEntity && safeActiveEntity.trim().length >= 3) {
    const normEntity = normalizeForGuard(safeActiveEntity);
    const entityTokens = normEntity.split(/\s+/).filter((t) => t.length >= 4);
    if (entityTokens.length > 0) {
      threadPreserved = entityTokens.some((tok) => normCandidate.includes(tok));
    }
  }

  return {
    passed: true,
    adjusted,
    action: adjusted ? 'sanitized' : 'ok',
    reply: candidate,
    issues,
    threadPreserved,
    latencyMs: Math.max(0, Date.now() - startedAt),
  };
}

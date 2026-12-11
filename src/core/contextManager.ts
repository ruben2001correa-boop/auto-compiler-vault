import {
  classifyFourCoreRouting,
  type TitanCoreSpecialistId,
} from '../titan/titanFourCores.ts';
import type {
  ActiveConversationFocus,
  BudgetedContext,
  DialogueTurn,
  NormalizedDialogueContext,
} from './dialogueTypes.ts';

/**
 * GESTOR DE PRESUPUESTO DE CONTEXTO — PISOS 5 AL 9
 *
 * Mantiene el contexto enviado al modelo/motor dentro de un presupuesto estricto
 * de caracteres y tokens estimados:
 * - Conserva íntegros los últimos 4 turnos de la conversación.
 * - Preserva el hilo temático activo (tema, entidad y última aclaración) incluso cuando compacta turnos antiguos.
 * - Compacta los turnos más antiguos en una sola línea breve de resumen.
 * - Incluye observaciones acotadas de herramientas (Piso 7), postura (Piso 8) y señal adaptativa (Piso 9).
 */

export interface ContextBudgetOptions {
  /** Máximo de caracteres permitidos en el bloque de contexto (por defecto: 1800). */
  maxContextChars?: number;
  /** Número de turnos recientes que se conservan sin compactar (por defecto: 4). */
  keepRecentTurns?: number;
}

const DEFAULT_MAX_CONTEXT_CHARS = 1800;
const DEFAULT_KEEP_RECENT_TURNS = 4;

function normalizeFocusText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateCleanly(text: string, maxChars: number): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxChars) return clean;
  if (maxChars <= 3) return clean.slice(0, maxChars);
  return `${clean.slice(0, maxChars - 3).trim()}...`;
}

export function normalizeGreetingForMatch(value: string): string {
  const plain = normalizeFocusText(value)
    .replace(/[¿?¡!,.;:()"']+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  return plain
    .split(' ')
    .map((word) => word.replace(/([a-z])\1+/g, '$1'))
    .join(' ');
}

const INVALID_ENTITY_EXACT_RE =
  /^(?:quien|quienes|que|cual|cuales|como|donde|cuando|cuanto|cuanta|cuantos|cuantas|por que|para que|de que|de quien|con quien|el|la|los|las|lo|un|una|unos|unas|este|esta|estos|estas|ese|esa|esos|esas|eso|esto|aquello|algo|nada|todo|alguien|nadie|uno|persona|gente|man|tipo|tipa|senor|senora|ayer|hoy|ahora|aqui|alla|actualmente|ultimamente|si|no|claro|exacto|correcto|ok|vale|hola|buenas)$/;

const INVALID_ENTITY_PHRASE_RE =
  /^(?:(?:el|la|los|las|este|esta|ese|esa|un|una)\s+(?:man|tipo|tipa|senor|senora|persona|tema|punto|asunto|comentario|frase|cita|discurso|dicho|dia|momento)|(?:quien|quienes|que|cual|cuales|como|donde|cuando|cuanto|cuanta|cuantos|cuantas)\b.*)$/;

export function sanitizeExtractedEntity(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const clean = raw
    .replace(/[¿?¡!.,;:()"'«»]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length < 2 || clean.length > 64) return undefined;
  const norm = normalizeFocusText(clean);
  if (!norm) return undefined;
  if (INVALID_ENTITY_EXACT_RE.test(norm) || INVALID_ENTITY_PHRASE_RE.test(norm)) {
    return undefined;
  }
  return clean;
}

const TRIVIAL_THREAD_TURN_RE =
  /^(?:h?ola|buenas|buenos dias|buenas tardes|buenas noches|wenas|que tal|que mas|que hubo|quiubo|hey|ey|saludos|gracias|muchas gracias|mil gracias|ok|vale|listo|perfecto|genial|dale|de una|adios|chao|hasta luego|nos vemos|bye|(?:ja)+j?|he+y+)(?:\s+titan)?$/;

const CLARIFICATION_LEAD_RE =
  /^(?:no[,.]?\s*)?(?:me refiero a|me refiero al|hablo de|hablo del|hablaba de|hablaba del|digo|quiero decir|en realidad(?:\s+es|\s+pregunto)?(?:\s+sobre|\s+de|\s+por)?|para aclarar|aclaro que(?:\s+hablo|\s+me refiero)?(?:\s+de|\s+a)?|mejor(?:\s+dime|\s+sobre|\s+de)?|sobre lo mismo|del punto anterior|de ese tema|(?:el|la|los|las|lo)\s+(?:comentario|frase|cita|discurso|declaracion|dicho|punto|tema)\s+(?:de|del|sobre|que))\b/i;

const ANAPHORIC_FOLLOWUP_RE =
  /\b(seguro|segura|en serio|de verdad|busca|investiga|averigua|confirma|verifica|mas detalle|profundiza|continua|sigue|eso|esa persona|ese tema|ese comentario|esa frase|lo mismo|lo anterior|el mismo|ella|el|el man|la man|ese man|esa man|este man|el tipo|la tipa|ese tipo|esa tipa|ahora que hace|y ahora que hace|y que hace|que hace|que hace ahora|que hace actualmente|que esta haciendo|a que se dedica|que cargo tiene|que cargo ocupa|sigue siendo|cuantos anos tiene|que edad tiene|donde nacio|de donde es|que paso con)\b/;

export function isClarificationOrFollowUpMessage(message: string): boolean {
  const clean = message.trim();
  const norm = normalizeFocusText(message).replace(/[¿?¡!,.;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!norm) return false;
  if (TRIVIAL_THREAD_TURN_RE.test(normalizeGreetingForMatch(clean))) return false;
  if (CLARIFICATION_LEAD_RE.test(norm)) return true;
  if (clean.length <= 100 && /^["'«][^"'»]{3,96}["'»]$/.test(clean)) return true;
  if (norm.length <= 72 && ANAPHORIC_FOLLOWUP_RE.test(norm)) return true;
  if (
    norm.length <= 96 &&
    /^(?:no[,.]?\s*)?(?:y\s+)?(?:el|la|los|las|lo)\s+(?:comentario|frase|cita|discurso|declaracion|dicho|de|del|sobre)\b/.test(
      norm
    ) &&
    (/['"«»]/.test(message) || /\b(?:sobre|acerca de|cuando dijo|que dijo|de|del)\b/.test(norm))
  ) {
    return true;
  }
  if (norm.length <= 44 && /^(?:y\s+)?(?:el|la|los|las|de|del|en|sobre|para|su)\b/.test(norm)) {
    return true;
  }
  return false;
}

export function extractQuotedPhrases(message: string): string[] {
  if (!message) return [];
  const quotes: string[] = [];
  const regex = /["«]([^"»\n]{3,100})["»]|'([^'\n]{3,100})'/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(message)) !== null) {
    const raw = (match[1] ?? match[2] ?? '').replace(/\s+/g, ' ').trim();
    if (raw.length >= 3 && !quotes.some((q) => normalizeFocusText(q) === normalizeFocusText(raw))) {
      quotes.push(raw);
    }
    if (quotes.length >= 4) break;
  }
  return quotes;
}

export interface ExtractedUserConfirmedStatements {
  isAssertionOrConfirmation: boolean;
  isClarifiedQuoteOrRemark: boolean;
  statements: string[];
  quotedPhrases: string[];
}

export function extractUserConfirmedStatements(message: string): ExtractedUserConfirmedStatements {
  const clean = message.trim().replace(/\s+/g, ' ');
  const norm = normalizeFocusText(clean);
  const quotedPhrases = extractQuotedPhrases(clean);

  if (!clean || TRIVIAL_THREAD_TURN_RE.test(normalizeGreetingForMatch(clean))) {
    return {
      isAssertionOrConfirmation: false,
      isClarifiedQuoteOrRemark: false,
      statements: [],
      quotedPhrases: [],
    };
  }

  const hasExplicitConfirmationLead =
    /^(?:si[,.]?\s+|en efecto[,.]?\s+|exacto[,.]?\s+|correcto[,.]?\s+|claro[,.]?\s+|ya\s+|confirmado[,:]?\s+|te confirmo que\s+|confirmo que\s+|recuerda que\s+|ten en cuenta que\s+|para que sepas[,.]?\s+|como sabes[,.]?\s+)/.test(
      norm
    );

  const isClarifiedQuoteOrRemark =
    (quotedPhrases.length > 0 &&
      (clean.length <= 100 && /^["'«][^"'»]{3,96}["'»]$/.test(clean) ||
        /\b(comentario|frase|cita|dicho|discurso|declaracion|dijo|comento|afirmo|expreso|sobre|me refiero|hablo|hablaba|cuando)\b/.test(
          norm
        ))) ||
    /^(?:no[,.]?\s*)?(?:(?:me refiero al?|hablo del?|hablaba del?|digo)\s+)?(?:el|la|lo)?\s*(?:comentario|frase|cita|discurso|declaracion|dicho)\s+(?:de|del|sobre|acerca de)\b/.test(
      norm
    );

  const asksOpenVerification =
    /[¿?]/.test(clean) ||
    /^(?:dime|cuentame|explicame|explica|busca|buscalo|buscala|buscame|investiga|averigua|verifica|confirma si|comprueba)\b/.test(
      norm
    ) ||
    /\b(quien es|quienes son|quien fue|quien gano|quien gobierna|quien ocupa|cual es|cuales son|cuando fue|cuando ocurrio|cuando termino|cuando nacio|cuantos habitantes|donde queda|es verdad que|es cierto que|por que|como funciona|que paso|como quedo)\b/.test(
      norm
    );

  const hasOpinionOrSubjectiveFraming =
    /\b(creo que|yo creo|pienso que|yo pienso|me parece|opino|siento que|para mi|a veces|ultimamente|hoy en dia|suena|parece|estoy cansad|muy tens[oa]|muy polarizad|muy pesad[oa]|muy lent[oa]|esta lent[oa]|esta rot[oa]|no conecta|no funciona|no arranca|no carga|se congela|se traba|me equivoque|por accidente|sin querer|que locura|que pereza|que rabia|que bueno|que malo|que nota)\b/.test(
      norm
    );

  const looksLikeDeclarativeCopulaOrAction =
    /\b(es|son|fue|fueron|asumio|ocupa|preside|gobierna|dijo|comento|afirmo|anuncio|tiene|vive|queda|esta)\b/.test(
      norm
    ) && norm.split(' ').length >= 3;

  const isPureDeclarativeAssertion =
    !asksOpenVerification &&
    (hasExplicitConfirmationLead ||
      (looksLikeDeclarativeCopulaOrAction &&
        !hasOpinionOrSubjectiveFraming &&
        !/\b(quiero|necesito|puedes|podrias|ayuda|dame|haz|crea|dibuja|compone)\b/.test(norm)));

  const statements: string[] = [];
  if (isClarifiedQuoteOrRemark || isPureDeclarativeAssertion) {
    const cleanedStatement = truncateCleanly(
      clean
        .replace(/^(?:sí[,.]?\s+|no[,.]?\s+|en efecto[,.]?\s+|confirmado[,:]?\s+|te confirmo que\s+|confirmo que\s+|recuerda que\s+|ten en cuenta que\s+|me refiero a(?:l)?\s+|habl(?:o|aba) de(?:l)?\s+)/i, '')
        .trim() || clean,
      140
    );
    if (cleanedStatement.length >= 4) {
      statements.push(cleanedStatement);
    }
  }

  return {
    isAssertionOrConfirmation: isPureDeclarativeAssertion,
    isClarifiedQuoteOrRemark,
    statements,
    quotedPhrases,
  };
}

function extractClarifiedClause(message: string): string {
  const clean = message.trim().replace(/\s+/g, ' ');
  const matched = clean.match(
    /^(?:no[,.]?\s*)?(?:me refiero a(?:l)?|hablo de(?:l)?|hablaba de(?:l)?|digo|quiero decir|en realidad(?:\s+es|\s+pregunto)?(?:\s+sobre|\s+de|\s+por)?|para aclarar[,:]?|aclaro que(?:\s+hablo|\s+me refiero)?(?:\s+de|\s+a)?|mejor(?:\s+dime|\s+sobre|\s+de)?)\s*(.+)$/i
  );
  if (matched?.[1]) {
    return matched[1].replace(/[¿?¡!]+/g, '').trim();
  }
  return clean.replace(/[¿?¡!]+/g, '').trim();
}

export function extractEntityFromTopic(topic: string): string | undefined {
  const clean = topic.replace(/^[¿¡]+|[¿?¡!.]+$/g, '').trim();
  if (!clean) return undefined;

  const commentEntity = clean.match(
    /\b(?:comentario|frase|cita|discurso|declaraci[oó]n|dicho)\s+(?:de|del)\s+(?:el|la)?\s*([A-ZÁÉÍÓÚÜÑa-záéíóúüñ0-9.-]+(?:\s+(?:de|del|la|y|[A-ZÁÉÍÓÚÜÑa-záéíóúüñ0-9.-]+)){0,3}?)(?:\s+(?:sobre|acerca|cuando|donde|ayer|hoy|en)\b|$)/i
  );
  if (commentEntity?.[1]) {
    const valid = sanitizeExtractedEntity(commentEntity[1]);
    if (valid) return valid;
  }

  const leadingNameConfirmation = clean.match(
    /^(?:es|era|fue|s[ií][,.]?|claro[,.]?|exacto[,.]?|correcto[,.]?)\s+([A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+(?:\s+(?:de|del|la|da|do|y|[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+)){0,4})$/
  );
  if (leadingNameConfirmation?.[1]) {
    const valid = sanitizeExtractedEntity(leadingNameConfirmation[1]);
    if (valid) return valid;
  }

  const subjectCopula = clean.match(
    /^([A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+(?:\s+(?:de|del|la|da|do|y|[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+)){0,4})\s+(?:es|fue|asumi[oó]|ocupa|gobierna|dijo|coment[oó]|afirm[oó])\b/
  );
  if (subjectCopula?.[1]) {
    const valid = sanitizeExtractedEntity(subjectCopula[1]);
    if (valid) return valid;
  }

  const whoMatch = clean.match(/^(?:qui[eé]n\s+(?:es|fue|era))\s+(?:el\s+|la\s+)?(.+)$/i);
  if (whoMatch?.[1]) {
    const rawWho = whoMatch[1].trim();
    const isOfficeWithTarget =
      /^(?:presidente|presidenta|primer ministro|primera ministra|alcalde|alcaldesa|gobernador|gobernadora|mandatario|mandataria|jefe|titular|canciller|rey|reina|papa)\b.+\b(?:de|del|en)\s+/i.test(
        normalizeFocusText(rawWho)
      );
    if (!isOfficeWithTarget && rawWho.split(/\s+/).length <= 5) {
      const valid = sanitizeExtractedEntity(rawWho);
      if (valid) return valid;
    }
  }

  const whatDoingMatch = clean.match(
    /^(?:y\s+)?(?:ahora\s+)?(?:qu[eé]\s+(?:hace|est[aá]\s+haciendo)|a\s+qu[eé]\s+se\s+dedica|qu[eé]\s+cargo\s+(?:tiene|ocupa))\s+(?:actualmente\s+)?(.+?)(?:\s+(?:ahora|hoy|actualmente))?$/i
  );
  if (whatDoingMatch?.[1]) {
    const valid = sanitizeExtractedEntity(whatDoingMatch[1]);
    if (valid) return valid;
  }

  const withoutQuotes = clean.replace(/["'«»][^"'«»]+["'«»]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/\b(?:comentario|frase|cita|discurso|declaraci[oó]n|dicho)\b/i.test(withoutQuotes)) {
    return undefined;
  }
  const prep = withoutQuotes.match(
    /\b(?:de|del|en|sobre|acerca de|para)\s+(?:el|la|los|las)?\s*([A-ZÁÉÍÓÚÜÑa-záéíóúüñ0-9.-]+(?:\s+(?:de|del|la|los|las|da|do|y|[A-ZÁÉÍÓÚÜÑa-záéíóúüñ0-9.-]+)){0,3})\s*$/
  );
  if (prep?.[1]) {
    const valid = sanitizeExtractedEntity(prep[1]);
    if (valid) return valid;
  }
  const afterSpeechVerb = clean.match(
    /(?:^|\s)(?:dijo|declar[oó]|afirm[oó]|coment[oó]|anunci[oó]|opina|opin[oó]|piensa|propone|hizo)\s+(?:el|la)?\s*([A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+(?:\s+(?:de|del|la|da|do|y|[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+)){0,3})\s*$/
  );
  if (afterSpeechVerb?.[1]) {
    const valid = sanitizeExtractedEntity(afterSpeechVerb[1]);
    if (valid) return valid;
  }
  return undefined;
}

function appendUniqueLimited(
  base: string[],
  additions: string[],
  maxItems = 3,
  maxChars = 120
): string[] {
  const next = base.slice(-maxItems);
  for (const item of additions) {
    const clean = truncateCleanly(item, maxChars);
    if (!clean) continue;
    const normClean = normalizeFocusText(clean);
    if (!next.some((existing) => normalizeFocusText(existing) === normClean)) {
      next.push(clean);
    }
  }
  return next.slice(-maxItems);
}

/**
 * Resuelve y conserva el tema activo, entidad, citas y hechos confirmados en el hilo de conversación.
 * Evita que las aclaraciones o correcciones pierdan el punto que se venía tratando.
 */
export function resolveConversationFocus(
  history: DialogueTurn[],
  currentMessage: string,
  priorFocus?: ActiveConversationFocus,
  precomputedCores?: TitanCoreSpecialistId[]
): ActiveConversationFocus {
  const nowIso = new Date().toISOString();
  let activeTopic = priorFocus?.activeTopic?.trim() || '';
  let activeEntity = sanitizeExtractedEntity(priorFocus?.activeEntity);
  let lastPoint = priorFocus?.lastPoint?.trim() || undefined;
  let lastClarification = priorFocus?.lastClarification?.trim() || undefined;
  let confirmedFacts = Array.isArray(priorFocus?.confirmedFacts)
    ? priorFocus.confirmedFacts.slice(-3)
    : [];
  let quotedPhrases = Array.isArray(priorFocus?.quotedPhrases)
    ? priorFocus.quotedPhrases.slice(-3)
    : [];
  let turnsAnchored = priorFocus?.turnsAnchored ?? 0;

  const userTurns = history
    .slice(-12)
    .filter((t) => t.speaker === 'user' && t.text.trim().length > 0)
    .slice(-6)
    .map((t) => t.text.trim());

  for (const turnText of userTurns) {
    const plain = normalizeFocusText(turnText).replace(/[¿?¡!,.;:]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!plain || TRIVIAL_THREAD_TURN_RE.test(normalizeGreetingForMatch(turnText))) continue;

    const extracted = extractUserConfirmedStatements(turnText);
    if (extracted.statements.length > 0) {
      confirmedFacts = appendUniqueLimited(confirmedFacts, extracted.statements, 3, 120);
    }
    if (extracted.quotedPhrases.length > 0) {
      quotedPhrases = appendUniqueLimited(quotedPhrases, extracted.quotedPhrases, 3, 90);
    }

    if (isClarificationOrFollowUpMessage(turnText) && activeTopic) {
      const clause = extractClarifiedClause(turnText);
      const turnEntity = extractEntityFromTopic(turnText);
      if (turnEntity) {
        activeEntity = turnEntity;
      }
      if (clause) {
        lastClarification = truncateCleanly(clause, 100);
        lastPoint = truncateCleanly(`${activeTopic} (${clause})`, 140);
      }
      turnsAnchored += 1;
    } else {
      activeTopic = truncateCleanly(turnText, 120);
      activeEntity = extractEntityFromTopic(turnText) ?? activeEntity;
      lastPoint = activeTopic;
      turnsAnchored += 1;
    }
  }

  const cleanCurrent = currentMessage.trim();
  const plainCurrent = normalizeFocusText(cleanCurrent)
    .replace(/[¿?¡!,.;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const isTrivialCurrent = !plainCurrent || TRIVIAL_THREAD_TURN_RE.test(normalizeGreetingForMatch(cleanCurrent));

  if (!isTrivialCurrent) {
    const extractedCurrent = extractUserConfirmedStatements(cleanCurrent);
    if (extractedCurrent.statements.length > 0) {
      confirmedFacts = appendUniqueLimited(confirmedFacts, extractedCurrent.statements, 3, 120);
    }
    if (extractedCurrent.quotedPhrases.length > 0) {
      quotedPhrases = appendUniqueLimited(quotedPhrases, extractedCurrent.quotedPhrases, 3, 90);
    }

    if (isClarificationOrFollowUpMessage(cleanCurrent) && activeTopic) {
      const clause = extractClarifiedClause(cleanCurrent);
      const curEntity = extractEntityFromTopic(cleanCurrent);
      if (curEntity) {
        activeEntity = curEntity;
      }
      if (clause) {
        lastClarification = truncateCleanly(clause, 100);
        lastPoint = truncateCleanly(`${activeTopic} (${clause})`, 140);
      }
      turnsAnchored += 1;
    } else {
      activeTopic = truncateCleanly(cleanCurrent, 120);
      activeEntity = extractEntityFromTopic(cleanCurrent) ?? activeEntity;
      lastPoint = activeTopic;
      lastClarification = undefined;
      turnsAnchored += 1;
    }
  }

  const activeCores: TitanCoreSpecialistId[] =
    precomputedCores && precomputedCores.length > 0
      ? precomputedCores
      : !isTrivialCurrent
        ? classifyFourCoreRouting(cleanCurrent, { activeTopicHint: activeTopic }).activeCores
        : priorFocus?.activeCores ?? ['charla-natural'];

  return {
    activeTopic: activeTopic || truncateCleanly(cleanCurrent, 120),
    ...(activeEntity ? { activeEntity } : {}),
    ...(lastPoint ? { lastPoint } : {}),
    ...(lastClarification ? { lastClarification } : {}),
    ...(confirmedFacts.length > 0 ? { confirmedFacts } : {}),
    ...(quotedPhrases.length > 0 ? { quotedPhrases } : {}),
    activeCores,
    turnsAnchored: Math.max(1, turnsAnchored),
    updatedAt: nowIso,
  };
}

export function formatNaturalThreadCue(focus?: ActiveConversationFocus): string {
  if (!focus) return '';
  const safeEntity = sanitizeExtractedEntity(focus.activeEntity);
  if (safeEntity) {
    return truncateCleanly(safeEntity, 60);
  }
  if (focus.quotedPhrases && focus.quotedPhrases.length > 0) {
    return truncateCleanly(focus.quotedPhrases[focus.quotedPhrases.length - 1], 70);
  }
  if (focus.lastClarification?.trim()) {
    return truncateCleanly(focus.lastClarification, 70);
  }
  return truncateCleanly(focus.activeTopic.replace(/[¿?¡!]+/g, ''), 70);
}

function formatActiveFocusLine(focus?: ActiveConversationFocus): string | undefined {
  if (!focus || !focus.activeTopic.trim()) return undefined;
  const parts = [`Tema activo: ${truncateCleanly(focus.activeTopic, 90)}`];
  if (focus.activeEntity) {
    parts.push(`Entidad: ${truncateCleanly(focus.activeEntity, 40)}`);
  }
  if (focus.lastClarification) {
    parts.push(`Aclaración: ${truncateCleanly(focus.lastClarification, 65)}`);
  }
  if (focus.confirmedFacts && focus.confirmedFacts.length > 0) {
    parts.push(`Confirmado: ${truncateCleanly(focus.confirmedFacts[focus.confirmedFacts.length - 1], 70)}`);
  }
  return truncateCleanly(parts.join(' · '), 220);
}

function compactOlderTurns(turns: DialogueTurn[], botName: string): string | undefined {
  if (turns.length === 0) return undefined;

  const snippets = turns.map((turn) => {
    const label = turn.speaker === 'user' ? 'Usuario' : botName;
    return `${label}: "${truncateCleanly(turn.text, 64)}"`;
  });

  const joined = `Resumen previo (${turns.length} turnos): ${snippets.join(' | ')}`;
  return truncateCleanly(joined, 280);
}

/**
 * Construye el contexto presupuestado listo para usar tanto por el adaptador externo
 * como por el motor local, calculando `contextChars`, `estimatedTokens` y `compactedTurnsCount`.
 */
export function buildBudgetedContext(
  context: NormalizedDialogueContext,
  options: ContextBudgetOptions = {}
): BudgetedContext {
  const maxContextChars = Math.max(600, options.maxContextChars ?? DEFAULT_MAX_CONTEXT_CHARS);
  const keepRecentTurns = Math.max(2, options.keepRecentTurns ?? DEFAULT_KEEP_RECENT_TURNS);

  const history = context.history;
  const splitIndex = Math.max(0, history.length - keepRecentTurns);
  const olderTurns = history.slice(0, splitIndex);
  const recentHistory = history.slice(splitIndex).map((turn) => ({
    speaker: turn.speaker,
    text: truncateCleanly(turn.text, 220),
  }));

  const isOnePieceCoreActive = context.fourCores
    ? context.fourCores.activeCores.includes('one-piece-juego')
    : true;
  const hasActiveEvidenceOrScene =
    isOnePieceCoreActive &&
    (context.relevantWorldFacts.length > 0 ||
      context.toolObservations.some((obs) => obs.ok) ||
      Boolean(context.sceneSummary));
  let roleText = truncateCleanly(context.role, 260);
  let worldLinkText = isOnePieceCoreActive ? truncateCleanly(context.characterWorldLink, 220) : '';
  let worldSummaryText = isOnePieceCoreActive
    ? truncateCleanly(context.worldSummary, hasActiveEvidenceOrScene ? 340 : 140)
    : '';
  let factsText = context.relevantWorldFacts
    .slice(0, 2)
    .map((fact) => `${fact.topic}: ${truncateCleanly(fact.summary, 200)}`);
  let toolNotesText = context.toolObservations
    .filter((obs) => obs.ok && obs.summary.trim().length > 0)
    .slice(0, 2)
    .map((obs) => `${obs.toolName}: ${truncateCleanly(obs.summary, 180)}`);
  const activeFocusText = formatActiveFocusLine(context.activeFocus);
  let recommendedActionText = context.reasoningChain?.recommendedAction
    ? truncateCleanly(context.reasoningChain.recommendedAction, 150)
    : undefined;
  let adaptiveSummaryText =
    context.adaptiveProfile && context.adaptiveProfile.interactionCount > 0
      ? truncateCleanly(context.adaptiveProfile.summaryNote, 120)
      : undefined;
  const sceneText = context.sceneSummary ? truncateCleanly(context.sceneSummary, 160) : undefined;
  let compactedHistorySummary = compactOlderTurns(olderTurns, context.botName);

  const measureChars = () => {
    const recentChars = recentHistory.reduce((acc, t) => acc + t.text.length + 10, 0);
    const factsChars = factsText.reduce((acc, f) => acc + f.length, 0);
    const toolsChars = toolNotesText.reduce((acc, n) => acc + n.length, 0);
    return (
      context.message.length +
      roleText.length +
      worldLinkText.length +
      worldSummaryText.length +
      factsChars +
      toolsChars +
      (activeFocusText?.length ?? 0) +
      (recommendedActionText?.length ?? 0) +
      (adaptiveSummaryText?.length ?? 0) +
      (sceneText?.length ?? 0) +
      (compactedHistorySummary?.length ?? 0) +
      recentChars
    );
  };

  // Ajuste progresivo solo cuando el contexto supera el presupuesto máximo (preservando siempre activeFocusText).
  let contextChars = measureChars();
  if (contextChars > maxContextChars) {
    worldSummaryText = truncateCleanly(worldSummaryText, 180);
    contextChars = measureChars();
    if (contextChars > maxContextChars && compactedHistorySummary) {
      compactedHistorySummary = truncateCleanly(compactedHistorySummary, 140);
      contextChars = measureChars();
    }
    if (contextChars > maxContextChars && factsText.length > 1) {
      factsText = factsText.slice(0, 1);
      contextChars = measureChars();
    }
    if (contextChars > maxContextChars && toolNotesText.length > 1) {
      toolNotesText = toolNotesText.slice(0, 1);
      contextChars = measureChars();
    }
    if (contextChars > maxContextChars) {
      roleText = truncateCleanly(roleText, 160);
      worldLinkText = truncateCleanly(worldLinkText, 140);
      if (recommendedActionText) {
        recommendedActionText = truncateCleanly(recommendedActionText, 100);
      }
      if (adaptiveSummaryText) {
        adaptiveSummaryText = truncateCleanly(adaptiveSummaryText, 85);
      }
      contextChars = measureChars();
    }
  }
  const estimatedTokens = Math.ceil(contextChars / 4);

  return {
    roleText,
    worldLinkText,
    worldSummaryText,
    factsText,
    toolNotesText,
    ...(activeFocusText ? { activeFocusText } : {}),
    recommendedActionText,
    adaptiveSummaryText,
    sceneText,
    compactedHistorySummary,
    recentHistory,
    metrics: {
      estimatedTokens,
      contextChars,
      compactedTurnsCount: olderTurns.length,
      recentTurnsKept: recentHistory.length,
    },
  };
}

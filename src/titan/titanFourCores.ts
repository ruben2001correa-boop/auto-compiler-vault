/**
 * ARQUITECTURA DE 4 NÚCLEOS ESPECIALIZADOS DE TITÁN (100% GRATUITA / LÓGICA EN CÓDIGO)
 *
 * Organiza la activación selectiva por turno para mantener respuestas rápidas,
 * ligeras y libres de contaminación entre dominios:
 *   1. `one-piece-juego`    — Juego de One Piece / Marea Mutante (aislado del resto).
 *   2. `charla-natural`     — Charla natural, comportamiento humano, hilo y hechos.
 *   3. `programacion`       — Ingeniería de software, arquitectura, código y rendimiento.
 *   4. `soluciones-errores` — Soluciones prácticas para fallos de computadora y errores humanos.
 */

export type TitanCoreSpecialistId =
  | 'one-piece-juego'
  | 'charla-natural'
  | 'programacion'
  | 'soluciones-errores';

export interface TitanCoreProfile {
  id: TitanCoreSpecialistId;
  coreNumber: 1 | 2 | 3 | 4;
  name: string;
  focus: string;
  isolationRule: string;
}

export type TitanSolutionErrorSubtype = 'computadora' | 'humano' | 'mixto';

export interface TitanFourCoreActivation {
  primaryCore: TitanCoreSpecialistId;
  activeCores: TitanCoreSpecialistId[];
  dormantCores: TitanCoreSpecialistId[];
  isCombined: boolean;
  solutionSubtype?: TitanSolutionErrorSubtype;
  onePieceIsolated: boolean;
  reason: string;
}

export const ALL_TITAN_CORE_IDS: TitanCoreSpecialistId[] = [
  'one-piece-juego',
  'charla-natural',
  'programacion',
  'soluciones-errores',
];

export const TITAN_FOUR_CORES: Record<TitanCoreSpecialistId, TitanCoreProfile> = {
  'one-piece-juego': {
    id: 'one-piece-juego',
    coreNumber: 1,
    name: 'Núcleo 1 — Juego de One Piece',
    focus:
      'Mecánicas, mundos e instancias, puentes de juego, tripulación, lore marino y consultas de One Pice / Marea Mutante.',
    isolationRule:
      'Estrictamente aislado: permanece dormido e invisible cuando la conversación no trata sobre el juego.',
  },
  'charla-natural': {
    id: 'charla-natural',
    coreNumber: 2,
    name: 'Núcleo 2 — Charla Natural y Comportamiento Humano',
    focus:
      'Conversación natural, coherente y cercana que sostiene el hilo y aclaraciones con matices humanos sin ecos ni plantillas de soporte.',
    isolationRule:
      'No inventa hechos sin respaldo ni duda falsamente ante datos confirmados o aclarados en la charla.',
  },
  programacion: {
    id: 'programacion',
    coreNumber: 3,
    name: 'Núcleo 3 — Programación',
    focus:
      'Desarrollo de software, arquitectura de módulos, código, depuración técnica, tipos y optimización de rendimiento.',
    isolationRule:
      'Solo despierta ante consultas de código, diseño técnico, APIs, algoritmos o rendimiento.',
  },
  'soluciones-errores': {
    id: 'soluciones-errores',
    coreNumber: 4,
    name: 'Núcleo 4 — Soluciones (Errores Humanos y de Computadora)',
    focus:
      'Diagnóstico práctico y recuperación paso a paso tanto para fallos de computadora/sistema como para equivocaciones humanas cotidianas.',
    isolationRule:
      'Entrega pasos claros y calmados según el origen del problema (equipo o error humano) sin mezclar lore ni código innecesario.',
  },
};

function normalizeCoreInput(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapseStretchedGreetingChars(norm: string): string {
  const plain = norm
    .replace(/[¿?¡!,.;:()"']+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  return plain
    .split(' ')
    .map((word) => word.replace(/([a-z])\1+/g, '$1'))
    .join(' ');
}

const CORE_1_ONE_PIECE_RE =
  /(?:(?<!\b(?:de|la|estrella)\s+)\bvega\b|\b(?:one\s*pice|one\s*piece|marea\s*mutante|siglo\s*vacio|poneglifo|poneglifos|puerto\s*coral|puerto\s*hierro|puerto\s*niebla|estrecho\s*grifo|bahia\s*serena|cala\s*oxido|cabo\s*tormenta|naufrago\s*vega|robina|nerea|morgana|choppo|broko|jinbo|beto|clave\s*7821|puente\s*one\s*pice|reyes\s*del\s*mar|emperadores\s*del\s*mar|gobierno\s*mundial|cima\s*pirata|bot\s+del\s+barco|npc\s+de\s+isla)\b)/;

const CORE_1_GAME_CONTEXT_SUBCUE_RE =
  /\b(isla|islas|barco|barcos|flota|timon|velas|cubierta|proa|popa|ancla|pirata|piratas|marina|patrulla|arrecife|brujula|tesoro|mision|monstruo|monstruos|instancia|mundo\s+del\s+juego|personaje|polvora|canon|muelle|temporal|tormenta|zarpar|zarpamos|navegar|navegacion|corriente|botiquin|fragua|espada|galeon|galeones|abordaje)\b/;

const CORE_3_PROGRAMMING_RE =
  /\b(programacion|programar|codigo|typescript|javascript|python|react|vite|node|nodejs|express|html|css|tailwind|sql|postgres|postgresql|api|endpoint|endpoints|rest|graphql|refactor|refactorizar|arquitectura\s+(?:de\s+)?(?:software|codigo|modulos|app|sistema)|estructura\s+de\s+archivos|algoritmo|algoritmos|compilar|compilacion|tsc|eslint|lint|npm|package\.json|git|docker|depurar|depuracion|debug|requestanimationframe|memory\s+leak|fuga\s+de\s+memoria|regex|async|await|promesa|promesas|json|backend|frontend|typeerror|syntaxerror|referenceerror|funcion\s+(?:en|de|async|flecha|recursiva|pura)|clase\s+(?:en|de|typescript|javascript|python)|modulo\s+(?:en|de)|modulos\s+(?:en|de)|bucle\s+(?:de\s+)?(?:render|renderizado|juego|enemigos)|optimiz(?:ar|o|a)\s+(?:el\s+|la\s+|mi\s+)?(?:codigo|bucle|render|funcion|consulta|latencia|rendimiento)|rendimiento\s+del\s+(?:codigo|juego|sistema|canvas|render))\b/;

const CORE_4_COMPUTER_ERROR_RE =
  /\b(pantalla\s+azul|bsod|no\s+enciende|no\s+prende|no\s+arranca|no\s+carga|se\s+traba|se\s+congela|se\s+colgo|congelad[oa]|computador[a]?\s+lenta|pc\s+lenta|laptop\s+lenta|ordenador\s+lento|wifi|wi-fi|sin\s+internet|no\s+conecta|usb\s+no|no\s+reconoce\s+(?:el\s+)?usb|bluetooth|impresora\s+no|disco\s+lleno|sin\s+espacio|permiso\s+denegado|access\s+denied|timeout|tiempo\s+agotado|puerto\s+ocupado|eaddrinuse|crash|crasheo|se\s+cerro\s+solo|cayo\s+el\s+sistema|no\s+abre|no\s+responde|cache\s+corrupta|microfono\s+no|camara\s+no|sonido\s+no|error\s+de\s+sistema|fallo\s+tecnico|falla\s+tecnica|stack\s+trace|error\s+404|error\s+500|error\s+502|error\s+503|error\s+\d{3}|no\s+me\s+funciona\s+(?:el|la)|no\s+funciona\s+(?:el|la)\s+(?:pc|computador|teclado|mouse|raton|internet|red|audio|pantalla|programa|app))\b/;

const CORE_4_HUMAN_ERROR_RE =
  /\b(error\s+humano|me\s+equivoque|meti\s+la\s+pata|borre\s+(?:por\s+accidente|sin\s+querer|una\s+carpeta|un\s+archivo)|elimine\s+(?:por\s+accidente|sin\s+querer|una\s+carpeta|un\s+archivo)|sin\s+querer|por\s+accidente|por\s+descuido|se\s+me\s+olvido|olvide\s+guardar|mande\s+mal|envie\s+(?:mal|al\s+correo\s+equivocado|a\s+quien\s+no\s+era)|correo\s+equivocado|numero\s+equivocado|destinatario\s+equivocado|me\s+confundi|malentendido|hice\s+mal|lo\s+arruine|lo\s+dane|estropee|derrame\s+(?:agua|cafe|liquido)|perdi\s+(?:mi|el|un)\s+(?:archivo|documento|trabajo|clave|acceso)|olvide\s+(?:mi|la)\s+(?:clave|contrasena)|como\s+recupero|recuperar\s+(?:archivo|carpeta|documento)|como\s+lo\s+arreglo|como\s+lo\s+soluciono)\b/;

export interface TitanCrossCoreConsultationResult {
  triggered: boolean;
  initiatorCore: TitanCoreSpecialistId;
  consultedCores: TitanCoreSpecialistId[];
  hopsUsed: number;
  maxHops: 1;
  noRedundantChains: true;
  toneHumanizationNote?: string;
  reason: string;
}

const CROSS_CONSULT_FRUSTRATION_OR_EMOTION_RE =
  /\b(que rabia|estresado|estresada|frustrad[oa]|desesperad[oa]|horrible|ayudame porfa|por favor ayuda|no entiendo nada|dios mio|me lleva|me estoy volviendo loc[oa]|que desespero|me equivoque feo|casi lloro|jaja+|haha+)\b/;

/**
 * Consulta cruzada selectiva entre los 4 núcleos de TITÁN.
 * Solo se activa cuando el turno cruza dominios reales o requiere apoyo breve de tono humano
 * desde el Núcleo 2 (Charla Natural) ante frustración en Núcleos 3/4, con tope estricto de 1 salto
 * y sin cadenas largas ni ciclos.
 */
export function runSelectiveCrossCoreConsultation(
  activation: TitanFourCoreActivation,
  message: string
): TitanCrossCoreConsultationResult {
  const MAX_HOPS = 1 as const;
  const MAX_CONSULTED = 2;
  const visited = new Set<TitanCoreSpecialistId>([activation.primaryCore]);
  const consultedCores: TitanCoreSpecialistId[] = [];
  const norm = normalizeCoreInput(message || '');

  if (activation.isCombined) {
    for (const coreId of activation.activeCores) {
      if (visited.has(coreId)) continue;
      visited.add(coreId);
      consultedCores.push(coreId);
      if (consultedCores.length >= MAX_CONSULTED) break;
    }
  }

  let toneHumanizationNote: string | undefined;
  const needsHumanToneSupport =
    (activation.primaryCore === 'programacion' ||
      activation.primaryCore === 'soluciones-errores') &&
    CROSS_CONSULT_FRUSTRATION_OR_EMOTION_RE.test(norm);

  if (needsHumanToneSupport && !visited.has('charla-natural') && consultedCores.length < MAX_CONSULTED) {
    visited.add('charla-natural');
    consultedCores.push('charla-natural');
    toneHumanizationNote =
      activation.primaryCore === 'soluciones-errores'
        ? 'empatia-calma-practica'
        : 'empatia-directa-sin-rodeos';
  }

  if (consultedCores.length === 0) {
    return {
      triggered: false,
      initiatorCore: activation.primaryCore,
      consultedCores: [],
      hopsUsed: 0,
      maxHops: MAX_HOPS,
      noRedundantChains: true,
      reason:
        'Sin consulta cruzada: el núcleo primario resuelve el turno directamente sin saltos adicionales.',
    };
  }

  return {
    triggered: true,
    initiatorCore: activation.primaryCore,
    consultedCores,
    hopsUsed: 1,
    maxHops: MAX_HOPS,
    noRedundantChains: true,
    ...(toneHumanizationNote ? { toneHumanizationNote } : {}),
    reason: toneHumanizationNote
      ? `Consulta cruzada acotada (1 salto): ${activation.primaryCore} -> ${consultedCores.join(', ')} para combinar precisión técnica con cercanía humana.`
      : `Consulta cruzada acotada (1 salto): ${activation.primaryCore} -> ${consultedCores.join(', ')} por cruce real de dominios.`,
  };
}

export interface ClassifyFourCoresOptions {
  hasGameContext?: boolean;
  activeTopicHint?: string;
}

/**
 * Clasifica el mensaje actual en los 4 núcleos especializados de TITÁN,
 * manteniendo dormidos los que no correspondan al turno y aislando el Núcleo 1 (One Piece)
 * para que nunca contamine conversaciones externas al juego.
 */
export function classifyFourCoreRouting(
  message: string,
  options: ClassifyFourCoresOptions = {}
): TitanFourCoreActivation {
  const norm = normalizeCoreInput(message || '');
  const topicNorm = normalizeCoreInput(options.activeTopicHint || '');

  const wantsCore3 = CORE_3_PROGRAMMING_RE.test(norm);
  const wantsComputerError = CORE_4_COMPUTER_ERROR_RE.test(norm);
  const wantsHumanError = CORE_4_HUMAN_ERROR_RE.test(norm);
  const wantsCore4 = wantsComputerError || wantsHumanError;

  const collapsedNorm = collapseStretchedGreetingChars(norm);
  const isBriefGameGreeting =
    collapsedNorm.length <= 42 &&
    /^(h?ola|buenas|buenos dias|buenas tardes|buenas noches|wenas|que tal|que mas|adios|chao|hasta luego|gracias|listo|adelante|vamos|buen dia)\b/.test(
      collapsedNorm
    );

  const explicitGameCue = CORE_1_ONE_PIECE_RE.test(norm);
  const contextualGameCue =
    Boolean(options.hasGameContext) &&
    !wantsCore3 &&
    !wantsCore4 &&
    (CORE_1_GAME_CONTEXT_SUBCUE_RE.test(norm) ||
      CORE_1_ONE_PIECE_RE.test(topicNorm) ||
      CORE_1_GAME_CONTEXT_SUBCUE_RE.test(topicNorm) ||
      isBriefGameGreeting);

  const wantsCore1 = explicitGameCue || contextualGameCue;

  const solutionSubtype: TitanSolutionErrorSubtype | undefined = wantsCore4
    ? wantsComputerError && wantsHumanError
      ? 'mixto'
      : wantsComputerError
        ? 'computadora'
        : 'humano'
    : undefined;

  const activeCores: TitanCoreSpecialistId[] = [];
  if (wantsCore1) activeCores.push('one-piece-juego');
  if (wantsCore3) activeCores.push('programacion');
  if (wantsCore4) activeCores.push('soluciones-errores');

  if (activeCores.length === 0) {
    activeCores.push('charla-natural');
  }

  const primaryCore = activeCores[0];
  const activeSet = new Set<TitanCoreSpecialistId>(activeCores);
  const dormantCores = ALL_TITAN_CORE_IDS.filter((id) => !activeSet.has(id));
  const onePieceIsolated = !activeSet.has('one-piece-juego');
  const isCombined = activeCores.length > 1;

  let reason = '';
  if (isCombined) {
    reason = `Combinación justificada de núcleos (${activeCores.join(' + ')}); dormidos: ${dormantCores.join(', ')}.`;
  } else if (primaryCore === 'one-piece-juego') {
    reason = 'Núcleo 1 (Juego de One Piece) activo de forma aislada; los demás núcleos quedan en reposo.';
  } else if (primaryCore === 'programacion') {
    reason = 'Núcleo 3 (Programación) activo; juego, charla general y soluciones ajenas permanecen en reposo.';
  } else if (primaryCore === 'soluciones-errores') {
    const kindLabel =
      solutionSubtype === 'humano'
        ? 'error humano'
        : solutionSubtype === 'computadora'
          ? 'fallo de computadora/sistema'
          : 'error técnico y humano';
    reason = `Núcleo 4 (Soluciones — ${kindLabel}) activo; juego y módulos pesados permanecen en reposo.`;
  } else {
    reason = 'Núcleo 2 (Charla Natural) activo; One Piece aislado y especialistas técnicos en reposo.';
  }

  return {
    primaryCore,
    activeCores,
    dormantCores,
    isCombined,
    ...(solutionSubtype ? { solutionSubtype } : {}),
    onePieceIsolated,
    reason,
  };
}

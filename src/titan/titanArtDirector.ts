import type {
  TitanImageArtDirection,
  TitanImageAspectRatio,
  TitanImageAttributeBinding,
  TitanImagePipelineStep,
  TitanImageSpatialPlacement,
  TitanPreviousImageContext,
} from './titanTypes.ts';

export interface TitanImageStylePreset {
  id: string;
  label: string;
  shortLabel: string;
  styleSummary: string;
  lightingHint: string;
  textures: string[];
  paletteHex?: string[];
}

export const TITAN_IMAGE_STYLE_PRESETS: TitanImageStylePreset[] = [
  {
    id: 'auto',
    label: 'Automático',
    shortLabel: 'Automático',
    styleSummary: 'Ilustración vectorial limpia adaptada al motivo',
    lightingHint: 'Iluminación atmosférica equilibrada con profundidad de planos',
    textures: ['gradientes suaves', 'siluetas nítidas', 'relieve de capas'],
  },
  {
    id: 'editorial',
    label: 'Ilustración editorial',
    shortLabel: 'Editorial',
    styleSummary: 'Lámina editorial moderna de alto contraste y trazo definido',
    lightingHint: 'Luz direccional cálida con sombras limpias',
    textures: ['tinta definida', 'papel satinado', 'bloques cromáticos'],
    paletteHex: ['#1e293b', '#334155', '#e2b887', '#f59e0b', '#0ea5e9'],
  },
  {
    id: 'cinematic',
    label: 'Cinematográfico',
    shortLabel: 'Cine',
    styleSummary: 'Encuadre cinematográfico dramático con atmósfera densa',
    lightingHint: 'Contraluz volumétrico con reflejos suaves y halo focal',
    textures: ['bruma en perspectiva', 'viñeteado sutil', 'alto contraste'],
    paletteHex: ['#090d16', '#1e293b', '#c2410c', '#fbbf24', '#38bdf8'],
  },
  {
    id: 'watercolor',
    label: 'Acuarela cálida',
    shortLabel: 'Acuarela',
    styleSummary: 'Acuarela orgánica con veladuras cálidas y bordes suaves',
    lightingHint: 'Luz natural difusa con reflejos translúcidos',
    textures: ['papel artesanal', 'veladuras acuosas', 'trazo orgánico'],
    paletteHex: ['#312e81', '#0f766e', '#fde68a', '#fb923c', '#38bdf8'],
  },
  {
    id: 'minimal',
    label: 'Minimalista',
    shortLabel: 'Minimal',
    styleSummary: 'Composición minimalista depurada con aire negativo',
    lightingHint: 'Luz uniforme y limpia sin ruido visual',
    textures: ['geometría pura', 'aire negativo', 'transiciones suaves'],
    paletteHex: ['#0f172a', '#475569', '#cbd5e1', '#f59e0b', '#0284c7'],
  },
  {
    id: 'neon',
    label: 'Neón nocturno',
    shortLabel: 'Neón',
    styleSummary: 'Estética nocturna de neón con acentos cian y magenta',
    lightingHint: 'Brillo nocturno cian y magenta con reflejos especulares',
    textures: ['reflejos de neón', 'atmósfera nocturna', 'halos luminosos'],
    paletteHex: ['#050816', '#1e1b4b', '#312e81', '#22d3ee', '#f43f5e'],
  },
];

const BASE_VISUAL_EXCLUSIONS = ['texto superpuesto', 'marcas de agua'];

const ATTRIBUTE_HINT_REGEX =
  /\b(rojo|roja|azul|verde|dorado|dorada|negro|negra|blanco|blanca|violeta|morado|morada|cian|magenta|amarillo|amarilla|naranja|grande|enorme|pequeno|pequena|luminoso|luminosa|brillante|oscuro|oscura|antiguo|antigua|moderno|moderna|nocturno|nocturna|dorado|metalico|metalica|veloz|gigante)\b/g;

const SUBJECT_FILLER_WORDS = new Set([
  'un',
  'una',
  'unos',
  'unas',
  'el',
  'la',
  'los',
  'las',
  'de',
  'del',
  'con',
  'en',
  'sobre',
  'bajo',
  'para',
  'por',
  'al',
  'y',
  'o',
  'a',
  'muy',
  'mas',
]);

function normalizePlain(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function findImageStylePreset(styleOrPresetId?: string): TitanImageStylePreset {
  const norm = normalizePlain(styleOrPresetId ?? '');
  if (!norm) return TITAN_IMAGE_STYLE_PRESETS[0];

  for (const preset of TITAN_IMAGE_STYLE_PRESETS) {
    if (
      norm === preset.id ||
      norm === normalizePlain(preset.label) ||
      norm === normalizePlain(preset.shortLabel)
    ) {
      return preset;
    }
  }

  if (/\b(editorial|revista|poster|cartel|comic)\b/.test(norm)) {
    return TITAN_IMAGE_STYLE_PRESETS.find((p) => p.id === 'editorial')!;
  }
  if (/\b(cine|cinematograf|epico|dramatico|pelicula)\b/.test(norm)) {
    return TITAN_IMAGE_STYLE_PRESETS.find((p) => p.id === 'cinematic')!;
  }
  if (/\b(acuarela|oleo|pintura|suave|calid)\b/.test(norm)) {
    return TITAN_IMAGE_STYLE_PRESETS.find((p) => p.id === 'watercolor')!;
  }
  if (/\b(minimal|simple|limpio|geometric)\b/.test(norm)) {
    return TITAN_IMAGE_STYLE_PRESETS.find((p) => p.id === 'minimal')!;
  }
  if (/\b(neon|cyberpunk|futurista|sintetico|nocturno)\b/.test(norm)) {
    return TITAN_IMAGE_STYLE_PRESETS.find((p) => p.id === 'neon')!;
  }

  return TITAN_IMAGE_STYLE_PRESETS[0];
}

function hasExplicitColorCue(normPrompt: string): boolean {
  return /\b(violeta|morado|purpura|lila|esmeralda|verde|dorado|oro|rosa|magenta|cian|turquesa|carmesi|rojo|azul|amarillo|naranja|negro|blanco)\b/.test(
    normPrompt
  );
}

/**
 * Etapa 1A: Extrae elementos explícitamente excluidos ("sin X", "no X", "evita X")
 * junto con exclusiones base de limpieza visual.
 */
export function extractExcludedVisualElements(prompt: string): string[] {
  const norm = normalizePlain(prompt);
  const found: string[] = [];

  const exclusionPattern =
    /(?:^|\b)(?:sin|evita|evitar|libre de|no incluir|no agregues|no pongas)\s+([^,.;]+?)(?=(?:\s+(?:y|e|ni)\s+(?:sin|evita|no\b)|[,.;]|$))/g;

  for (const match of norm.matchAll(exclusionPattern)) {
    const rawClause = (match[1] ?? '').trim();
    if (!rawClause) continue;
    // Separar sub-cláusulas tipo "lluvia ni tormenta"
    const subParts = rawClause.split(/\s+\b(?:ni|o)\b\s+/);
    for (const part of subParts) {
      const cleaned = part
        .replace(/^(?:el|la|los|las|un|una|unos|unas|nada de|ningun|ninguna)\s+/g, '')
        .trim();
      if (cleaned.length >= 2 && cleaned.length <= 42 && !found.includes(cleaned)) {
        found.push(cleaned);
      }
    }
  }

  for (const baseItem of BASE_VISUAL_EXCLUSIONS) {
    if (!found.includes(baseItem)) {
      found.push(baseItem);
    }
  }

  return found;
}

function extractClauseSubjectAndAttributes(clause: string): {
  subject: string;
  attributes: string[];
} {
  const stripped = normalizePlain(clause)
    .replace(
      /\b(?:a la izquierda|en la izquierda|por la izquierda|izquierda|a la derecha|en la derecha|por la derecha|derecha|al centro|en el centro|centrado|centrada|al fondo|en el fondo|de fondo)\b/g,
      ' '
    )
    .replace(/\b(?:sin|evita|libre de)\s+[^,.;]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped) {
    return { subject: '', attributes: [] };
  }

  const attributes = Array.from(new Set(stripped.match(ATTRIBUTE_HINT_REGEX) ?? []));
  const attrSet = new Set(attributes);

  const tokens = stripped
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !SUBJECT_FILLER_WORDS.has(token) && !attrSet.has(token));

  const subject = tokens.slice(0, 3).join(' ').trim() || stripped.split(/\s+/).slice(0, 2).join(' ');
  return { subject, attributes };
}

/**
 * Etapa 1B: Intérprete espacial + vinculación de atributos (Cross-Attention analog)
 * Evita mezclar atributos entre sujetos ubicados a la izquierda, centro, derecha o fondo.
 */
export function parseSpatialVisualLayout(
  prompt: string,
  fallbackSubject = 'sujeto principal'
): TitanImageSpatialPlacement {
  const left: string[] = [];
  const center: string[] = [];
  const right: string[] = [];
  const background: string[] = [];
  const attributeBindings: TitanImageAttributeBinding[] = [];

  const cleanWithoutNegatives = normalizePlain(prompt).replace(
    /\b(?:sin|evita|evitar|libre de)\s+[^,.;]+/g,
    ''
  );
  const clauses = cleanWithoutNegatives
    .split(/\s*(?:[,;.]|\s+\b(?:y|e|mientras|junto con)\b\s+)\s*/)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const clause of clauses) {
    let zone: TitanImageAttributeBinding['zone'] | null = null;
    if (/\b(izquierda)\b/.test(clause)) {
      zone = 'left';
    } else if (/\b(derecha)\b/.test(clause)) {
      zone = 'right';
    } else if (/\b(al centro|en el centro|centrado|centrada|centro)\b/.test(clause)) {
      zone = 'center';
    } else if (/\b(al fondo|en el fondo|de fondo|fondo)\b/.test(clause)) {
      zone = 'background';
    }

    if (!zone) continue;

    const { subject, attributes } = extractClauseSubjectAndAttributes(clause);
    if (!subject) continue;

    if (zone === 'left' && !left.includes(subject)) left.push(subject);
    if (zone === 'right' && !right.includes(subject)) right.push(subject);
    if (zone === 'center' && !center.includes(subject)) center.push(subject);
    if (zone === 'background' && !background.includes(subject)) background.push(subject);

    attributeBindings.push({
      subject,
      attributes,
      zone,
    });
  }

  // Si no se detectó colocación explícita, vinculamos el foco principal al centro
  if (left.length === 0 && right.length === 0 && center.length === 0 && background.length === 0) {
    const parsedFallback = extractClauseSubjectAndAttributes(fallbackSubject || prompt);
    const label = parsedFallback.subject || 'sujeto principal';
    center.push(label);
    attributeBindings.push({
      subject: label,
      attributes: parsedFallback.attributes,
      zone: 'center',
    });
  }

  return {
    left,
    center,
    right,
    background,
    attributeBindings,
  };
}

export function buildLatentRefinementStepsStage2(params: {
  aspectRatio: TitanImageAspectRatio;
  spatialLayout: TitanImageSpatialPlacement;
  lighting: string;
  paletteHex: string[];
  styleLabel: string;
  excludedElements: string[];
}): Array<{ step: 1 | 2 | 3; name: string; focus: string }> {
  const zonesSummary: string[] = [];
  if (params.spatialLayout.left.length > 0) {
    zonesSummary.push(`izquierda (${params.spatialLayout.left.join(', ')})`);
  }
  if (params.spatialLayout.center.length > 0) {
    zonesSummary.push(`centro (${params.spatialLayout.center.join(', ')})`);
  }
  if (params.spatialLayout.right.length > 0) {
    zonesSummary.push(`derecha (${params.spatialLayout.right.join(', ')})`);
  }
  if (params.spatialLayout.background.length > 0) {
    zonesSummary.push(`fondo (${params.spatialLayout.background.join(', ')})`);
  }

  const customExclusions = params.excludedElements.filter(
    (item) => !BASE_VISUAL_EXCLUSIONS.includes(item)
  );

  return [
    {
      step: 1,
      name: 'Estructura y composición',
      focus: `Distribución en formato ${params.aspectRatio}: ${zonesSummary.join(' · ') || 'plano focal equilibrado'} sin solapamiento.`,
    },
    {
      step: 2,
      name: 'Iluminación y color',
      focus: `${params.lighting}${params.paletteHex.length > 0 ? ` con paleta (${params.paletteHex.slice(0, 4).join(', ')})` : ''}.`,
    },
    {
      step: 3,
      name: 'Detalle y acabado',
      focus: `Acabado ${params.styleLabel} con siluetas nítidas${customExclusions.length > 0 ? ` y exclusión de ${customExclusions.join(', ')}` : ''}.`,
    },
  ];
}

export function buildVisualPipelineStages(params: {
  artDirection: TitanImageArtDirection;
  aspectRatio: TitanImageAspectRatio;
  width: number;
  height: number;
  action: 'create' | 'edit' | 'storyboard';
  sceneMotif: string;
  primitiveCount?: number;
}): TitanImagePipelineStep[] {
  const { artDirection } = params;
  const spatial = artDirection.spatialLayout;
  const zoneDetails: string[] = [];
  if (spatial) {
    if (spatial.left.length > 0) zoneDetails.push(`Izquierda: ${spatial.left.join(', ')}`);
    if (spatial.center.length > 0) zoneDetails.push(`Centro: ${spatial.center.join(', ')}`);
    if (spatial.right.length > 0) zoneDetails.push(`Derecha: ${spatial.right.join(', ')}`);
    if (spatial.background.length > 0) zoneDetails.push(`Fondo: ${spatial.background.join(', ')}`);
  }
  const exclusions = (artDirection.excludedElements ?? []).filter(
    (item) => !BASE_VISUAL_EXCLUSIONS.includes(item)
  );
  const refinement = artDirection.refinementSteps ?? [];

  return [
    {
      step: 1,
      stageKey: 'interpret',
      title: 'Intérprete y Director de Arte',
      analog: 'Text Encoder + Cross-Attention',
      summary: `Sujeto, relaciones espaciales y exclusiones en estilo ${artDirection.styleLabel}.`,
      details: [
        `Sujeto: ${artDirection.subject}`,
        ...(zoneDetails.length > 0 ? [`Ubicación espacial: ${zoneDetails.join(' | ')}`] : []),
        `Iluminación: ${artDirection.lighting}`,
        ...(exclusions.length > 0 ? [`Exclusiones: ${exclusions.join(', ')}`] : []),
      ],
    },
    {
      step: 2,
      stageKey: 'refine',
      title: 'Refinamiento en 3 pasos',
      analog: 'Refinamiento latente acotado',
      summary: 'Estructura y composición -> Iluminación y color -> Detalle y acabado.',
      details: refinement.map((r) => `${r.step}. ${r.name}: ${r.focus}`),
    },
    {
      step: 3,
      stageKey: 'decode',
      title: 'Ensamblaje y salida final',
      analog: 'VAE Decoder',
      summary: `SVG local 100% gratuito en ${params.aspectRatio} (${params.width}x${params.height} px, motivo ${params.sceneMotif}).`,
      details: [
        `Acción: ${params.action}${artDirection.isIterativeEdit ? ' (continuidad preservada)' : ''}`,
        `Resolución y aspecto: ${params.width}x${params.height} (${params.aspectRatio})`,
        ...(typeof params.primitiveCount === 'number'
          ? [`Primitivas vectoriales acotadas: ${params.primitiveCount}`]
          : []),
      ],
    },
  ];
}

export function isIterativeImageEditPrompt(
  prompt: string,
  action?: 'create' | 'edit' | 'storyboard',
  hasPreviousContext?: boolean
): boolean {
  if (action === 'edit') return true;
  if (!hasPreviousContext) return false;
  const norm = normalizePlain(prompt);
  return /\b(edita|editar|cambia|cambiar|ajusta|ajustar|quita|quitar|agrega|agregar|anade|anadir|ponle|ponerle|sobre la imagen|imagen anterior|misma escena|mismo estilo|hazla|hazlo|conviertelo|conviertela|mas oscur|mas luminos|ahora de noche|ahora al atardecer|sumale|agregale|cambiale)\b/.test(
    norm
  );
}

function resolveFramingByAspectRatio(
  aspectRatio: TitanImageAspectRatio,
  normPrompt: string
): string {
  if (/\b(primer plano|cerrado|detalle|macro)\b/.test(normPrompt)) {
    return 'Primer plano protagonista con fondo atmosférico suavizado';
  }
  if (aspectRatio === '9:16' || aspectRatio === '3:4') {
    return aspectRatio === '9:16'
      ? 'Encuadre vertical estilizado con aire superior y base sólida'
      : 'Encuadre vertical clásico 3:4 equilibrado en tercios';
  }
  if (aspectRatio === '16:9' || aspectRatio === '3:2') {
    return 'Encuadre panorámico amplio con profundidad de horizonte y tercios';
  }
  if (aspectRatio === '4:3') {
    return 'Encuadre clásico 4:3 con protagonista centrado-desplazado y plano medio';
  }
  return 'Encuadre cuadrado 1:1 simétrico con foco central limpio';
}

function stripEditImperatives(rawPrompt: string): string {
  return rawPrompt
    .replace(
      /^(?:por favor\s+)?(?:edita|editar|cambia|cambiar|ajusta|ajustar|agrega|agregar|añade|añadir|ponle|ponerle|quita|quitar|hazla|hazlo)\s+(?:a\s+|la\s+imagen\s+|esta\s+imagen\s+)?/i,
      ''
    )
    .trim();
}

export function optimizeVisualArtDirection(params: {
  prompt: string;
  action?: 'create' | 'edit' | 'storyboard';
  style?: string;
  stylePreset?: string;
  aspectRatio?: TitanImageAspectRatio;
  palette?: string[];
  referenceNotes?: string;
  previousImageContext?: TitanPreviousImageContext;
}): TitanImageArtDirection {
  const cleanPrompt = params.prompt.trim() || 'Escena creativa equilibrada';
  const normPrompt = normalizePlain(cleanPrompt);
  const aspectRatio: TitanImageAspectRatio = params.aspectRatio ?? '16:9';
  const prev = params.previousImageContext;

  const isIterativeEdit = isIterativeImageEditPrompt(
    cleanPrompt,
    params.action,
    Boolean(prev)
  );

  // Resolver estilo rápido considerando solicitud actual o continuidad previa
  const requestedStyle = params.stylePreset || params.style;
  let preset = findImageStylePreset(requestedStyle || cleanPrompt);
  if (preset.id === 'auto' && isIterativeEdit && prev?.styleId) {
    preset = findImageStylePreset(prev.styleId);
  }

  // En edición iterativa conservamos sujeto/escenario previo + aplicamos cambios pedidos
  const cleanedDelta = stripEditImperatives(cleanPrompt);
  const effectivePrompt =
    isIterativeEdit && prev
      ? `${prev.prompt}; ajuste solicitado: ${cleanedDelta || cleanPrompt}`
      : cleanPrompt;

  const normEffective = normalizePlain(effectivePrompt);
  const framing = resolveFramingByAspectRatio(aspectRatio, normEffective);

  const subjectFocus =
    isIterativeEdit && prev
      ? `${prev.prompt} (con ajuste: ${cleanedDelta || cleanPrompt})`
      : cleanPrompt;

  const excludedElements = extractExcludedVisualElements(effectivePrompt);
  const spatialLayout = parseSpatialVisualLayout(effectivePrompt, subjectFocus);

  const lightingFromPrompt = /\b(tormenta|rayo|relampago)\b/.test(normEffective)
    ? 'Iluminación dramática de tormenta con destellos fríos y contraluz'
    : /\b(atardecer|amanecer|ocaso|dorado|alba)\b/.test(normEffective)
      ? 'Luz dorada rasante de atardecer con horizonte cálido'
      : /\b(noche|nocturn|oscuro|luna|estrellas)\b/.test(normEffective)
        ? 'Iluminación nocturna contrastada con focos luminosos focales'
        : preset.lightingHint;

  const composition =
    aspectRatio === '9:16' || aspectRatio === '3:4'
      ? 'Lectura vertical en tres planos: cielo/atmósfera superior, sujeto principal y base en primer plano'
      : 'Regla de tercios en tres planos: fondo atmosférico, sujeto protagonista y textura en primer plano';

  const customHex = (params.palette ?? []).filter((c) => /^#[0-9a-f]{3,8}$/i.test(c.trim()));
  const paletteHex =
    customHex.length >= 4
      ? customHex.slice(0, 5)
      : !hasExplicitColorCue(normEffective) && preset.paletteHex
        ? preset.paletteHex
        : isIterativeEdit && prev && prev.paletteHex.length >= 4 && !hasExplicitColorCue(normPrompt)
          ? prev.paletteHex.slice(0, 5)
          : [];

  const continuityNote =
    isIterativeEdit && prev
      ? `Conserva la base visual de "${prev.prompt.slice(0, 70)}" (${prev.aspectRatio}) integrando: ${cleanedDelta || cleanPrompt}.`
      : undefined;

  const styleLabel =
    params.style?.trim() && preset.id === 'auto' ? params.style.trim() : preset.label;

  const refinementSteps = buildLatentRefinementStepsStage2({
    aspectRatio,
    spatialLayout,
    lighting: lightingFromPrompt,
    paletteHex,
    styleLabel,
    excludedElements,
  });

  const optimizedPrompt = [
    subjectFocus,
    `Estilo: ${preset.id === 'auto' && params.style?.trim() ? params.style.trim() : preset.styleSummary}`,
    `Encuadre: ${framing}`,
    `Composición: ${composition}`,
    `Iluminación: ${lightingFromPrompt}`,
    `Texturas: ${preset.textures.join(', ')}`,
    params.referenceNotes?.trim() ? `Notas: ${params.referenceNotes.trim()}` : '',
    continuityNote ? `Continuidad: ${continuityNote}` : '',
  ]
    .filter(Boolean)
    .join('. ');

  return {
    styleId: preset.id,
    styleLabel,
    subject: subjectFocus,
    framing,
    composition,
    lighting: lightingFromPrompt,
    paletteHex,
    textures: [...preset.textures],
    isIterativeEdit,
    ...(continuityNote ? { continuityNote } : {}),
    optimizedPrompt,
    spatialLayout,
    excludedElements,
    refinementSteps,
  };
}

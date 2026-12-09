import type {
  DnaAuraStyle,
  DnaBodyMorph,
  DnaCrestStyle,
  DnaEarOrFinStyle,
  DnaEyeStyle,
  DnaMutantTier,
  DnaPatternStyle,
  DnaTailStyle,
  ProyectoNDnaPhenotype,
} from './types';

const COAT_TONES_BY_BIOME: Record<string, string[]> = {
  pradera: ['dorado_solar', 'crema_marina', 'castaño_claro'],
  tropical: ['coral_vivo', 'esmeralda_costa', 'arena_calida'],
  desierto: ['ocre_duna', 'ámbar_seco', 'marfil_sol'],
  glaciar: ['blanco_escarcha', 'gris_plata', 'azul_glacial'],
  jungla: ['musgo_profundo', 'jaguar_tierra', 'jade_sombra'],
  volcanica: ['ceniza_obsidiana', 'brasa_oscura', 'basalto_rojo'],
  minera: ['grafito_vetas', 'cobre_viejo', 'pizarra_fuerte'],
  chatarra: ['oxido_cromo', 'acero_mate', 'titanio_humo'],
  celestial: ['marfil_nube', 'dorado_alba', 'celeste_suave'],
  abisal: ['turquesa_abismo', 'indigo_nocturno', 'perla_espectral'],
  niebla_maldita: ['verde_espectral', 'pizarra_bruma', 'ceniza_maldita'],
  zombie: ['gris_necrotico', 'musgo_oscuro', 'hueso_antiguo'],
  pirata: ['ebano_corsario', 'carmesí_tierra', 'bronce_viejo'],
  peligro: ['escarlata_oscuro', 'humo_marino', 'ambar_feroz'],
};

const ACCENT_TINTS_BY_BIOME: Record<string, string[]> = {
  pradera: ['#d97706', '#fde68a', '#92400e', '#65a30d'],
  tropical: ['#fb923c', '#2dd4bf', '#fde047', '#f43f5e'],
  desierto: ['#f59e0b', '#fef3c7', '#b45309', '#ea580c'],
  glaciar: ['#7dd3fc', '#e2e8f0', '#38bdf8', '#a5f3fc'],
  jungla: ['#34d399', '#fbbf24', '#15803d', '#a3e635'],
  volcanica: ['#f97316', '#fca5a5', '#b91c1c', '#fde047'],
  minera: ['#fbbf24', '#94a3b8', '#d97706', '#38bdf8'],
  chatarra: ['#38bdf8', '#fb923c', '#cbd5e1', '#facc15'],
  celestial: ['#fef08a', '#bae6fd', '#f9a8d4', '#a7f3d0'],
  abisal: ['#2dd4bf', '#38bdf8', '#c084fc', '#f472b6'],
  niebla_maldita: ['#5eead4', '#a7f3d0', '#94a3b8', '#67e8f9'],
  zombie: ['#a3e635', '#bef264', '#65a30d', '#f59e0b'],
  pirata: ['#fb7185', '#f59e0b', '#e2e8f0', '#f97316'],
  peligro: ['#f43f5e', '#fb923c', '#fde047', '#c084fc'],
};

const TRAIT_TAGS = [
  'branquia_salina',
  'cresta_viento',
  'pelaje_denso',
  'espina_coral',
  'vista_alba',
  'pezuña_firme',
  'aleta_corriente',
  'caparazon_recio',
  'colmillos_basalto',
  'pluma_solar',
];

const MUTATION_TAGS = [
  'esporas_nacre',
  'placa_quitina',
  'aleta_prismatica',
  'cola_latigo',
  'cuerno_espiral',
  'ojo_multiple',
  'vena_ignea',
  'escamas_escarcha',
  'velo_abisal',
  'crin_electrica',
];

const BODY_MORPHS: DnaBodyMorph[] = ['compact', 'muscular', 'lithe', 'armored', 'serpentine'];
const TAIL_STYLES: DnaTailStyle[] = ['stub', 'whip', 'plume', 'spiked', 'forked'];
const EAR_OR_FIN_STYLES: DnaEarOrFinStyle[] = ['rounded', 'tufted', 'swept', 'frilled', 'bladed'];
const EYE_STYLES: DnaEyeStyle[] = ['round', 'slit', 'glowing', 'multi', 'visored'];

function fnv1a32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mix32(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export interface ProyectoNDnaInput {
  speciesKey: string;
  biome?: string;
  seedKey: string;
  stage?: 'baby' | 'adult' | 'elder';
  worldSeed?: number;
}

export function computeProyectoNDna(params: ProyectoNDnaInput): ProyectoNDnaPhenotype {
  const speciesKey = params.speciesKey || 'creature';
  const biome = params.biome || 'pradera';
  const stage = params.stage;
  const worldSeed = typeof params.worldSeed === 'number' && Number.isFinite(params.worldSeed)
    ? Math.floor(params.worldSeed)
    : 0;

  const h0 = fnv1a32(`${worldSeed}|${speciesKey}|${biome}|${stage || ''}|${params.seedKey}`);
  const h1 = mix32(h0, 1);
  const h2 = mix32(h0, 2);
  const h3 = mix32(h0, 3);
  const h4 = mix32(h0, 4);
  const h5 = mix32(h0, 5);

  const isAbyssal =
    biome === 'abisal' ||
    biome === 'niebla_maldita' ||
    speciesKey.startsWith('abysmal_') ||
    speciesKey === 'abyss_stalker' ||
    speciesKey === 'jelly' ||
    speciesKey.startsWith('leviathan');

  const isProceduralIslandMonster =
    speciesKey === 'island_raptor' ||
    speciesKey === 'magma_golem' ||
    speciesKey === 'frost_yeti' ||
    speciesKey === 'jungle_hydra' ||
    speciesKey === 'sand_basilisk' ||
    speciesKey === 'dna_chimera';

  // Mutant tier weighted by stage, island monsters & abyssal lineage
  const tierRoll = h1 % 100;
  let dnaMutantTier: DnaMutantTier = 'comun';
  if (stage === 'elder') {
    dnaMutantTier = tierRoll < 48 ? 'primordial' : tierRoll < 82 ? 'aberrante' : 'alfa';
  } else if (stage === 'adult' || speciesKey === 'kraken' || speciesKey === 'abysmal_sovereign' || speciesKey === 'dna_chimera') {
    dnaMutantTier =
      tierRoll < 22 ? 'primordial' : tierRoll < 54 ? 'aberrante' : tierRoll < 86 ? 'alfa' : 'variante';
  } else if (stage === 'baby') {
    dnaMutantTier = tierRoll < 16 ? 'alfa' : tierRoll < 55 ? 'variante' : 'comun';
  } else if (isProceduralIslandMonster || speciesKey.startsWith('abysmal_')) {
    dnaMutantTier =
      tierRoll < 10 ? 'primordial' : tierRoll < 32 ? 'aberrante' : tierRoll < 70 ? 'alfa' : 'variante';
  } else {
    dnaMutantTier =
      tierRoll < 5
        ? 'primordial'
        : tierRoll < 14
          ? 'aberrante'
          : tierRoll < 34
            ? 'alfa'
            : tierRoll < 72
              ? 'variante'
              : 'comun';
  }

  // Dual hue shifts so every spawn gets unique coat & trim tones without losing readability
  const hueRange =
    dnaMutantTier === 'primordial' || dnaMutantTier === 'aberrante'
      ? 46
      : dnaMutantTier === 'alfa'
        ? 34
        : dnaMutantTier === 'variante'
          ? 24
          : 15;
  const primaryHueShift = (h1 % (hueRange * 2 + 1)) - hueRange;
  const secondaryHueShift = ((h4 >>> 2) % (hueRange * 2 + 1)) - hueRange;

  // Accent tint palette
  const tints = ACCENT_TINTS_BY_BIOME[biome] || ACCENT_TINTS_BY_BIOME.pradera;
  let accentTint = tints[h2 % tints.length];
  if (stage === 'elder') {
    accentTint = h2 % 2 === 0 ? '#fb7185' : '#f59e0b';
  } else if (stage === 'baby') {
    accentTint = h2 % 2 === 0 ? '#7dd3fc' : '#5eead4';
  } else if (dnaMutantTier === 'primordial') {
    accentTint = isAbyssal ? '#c084fc' : tints[(h2 + 1) % tints.length];
  }

  // Scale multiplier: wide individual variation per spawn
  let scaleMult = 1;
  if (stage === 'elder') {
    scaleMult = Number((0.94 + ((h2 >>> 4) % 15) * 0.01).toFixed(2));
  } else if (dnaMutantTier === 'alfa' || dnaMutantTier === 'primordial') {
    scaleMult = Number((1.04 + ((h2 >>> 4) % 17) * 0.01).toFixed(2));
  } else {
    scaleMult = Number((0.86 + ((h2 >>> 4) % 27) * 0.01).toFixed(2));
  }

  // Pattern style
  const patRoll = (h2 >>> 10) % 100;
  let patternStyle: DnaPatternStyle = 'solid';
  if (isAbyssal || isProceduralIslandMonster || dnaMutantTier === 'aberrante' || dnaMutantTier === 'primordial') {
    patternStyle =
      patRoll < 34
        ? 'abyssal_runes'
        : patRoll < 62
          ? 'striped'
          : patRoll < 86
            ? 'spotted'
            : 'brindle';
  } else if (speciesKey === 'boar' || speciesKey === 'wolf' || speciesKey === 'jaguar' || speciesKey === 'shark') {
    patternStyle =
      patRoll < 38 ? 'striped' : patRoll < 70 ? 'spotted' : patRoll < 90 ? 'brindle' : 'solid';
  } else {
    patternStyle =
      patRoll < 36 ? 'spotted' : patRoll < 64 ? 'brindle' : patRoll < 84 ? 'striped' : 'solid';
  }

  // Crest / spines / horns / fins
  const crestRoll = (h3 >>> 3) % 100;
  let crestOrSpines: DnaCrestStyle = 'none';
  if (stage === 'elder') {
    crestOrSpines = crestRoll < 55 ? 'spines' : 'horns';
  } else if (stage === 'adult' || speciesKey === 'shark' || speciesKey === 'abysmal_eel' || speciesKey === 'sand_drake') {
    crestOrSpines = crestRoll < 44 ? 'fins' : crestRoll < 80 ? 'spines' : 'ridge';
  } else if (stage === 'baby') {
    crestOrSpines = crestRoll < 65 ? 'fins' : 'ridge';
  } else if (
    speciesKey === 'goat' ||
    speciesKey === 'boar' ||
    speciesKey === 'celestial_stag' ||
    speciesKey === 'abysmal_behemoth' ||
    speciesKey === 'dna_chimera'
  ) {
    crestOrSpines =
      crestRoll < 48 ? 'horns' : crestRoll < 76 ? 'spines' : 'ridge';
  } else if (speciesKey === 'chicken') {
    crestOrSpines = crestRoll < 48 ? 'ridge' : crestRoll < 76 ? 'spines' : 'none';
  } else if (
    speciesKey === 'scorpion' ||
    speciesKey === 'crab' ||
    speciesKey === 'zombie_brute' ||
    speciesKey === 'magma_golem' ||
    speciesKey === 'sand_basilisk' ||
    speciesKey === 'island_raptor'
  ) {
    crestOrSpines = crestRoll < 56 ? 'spines' : crestRoll < 82 ? 'ridge' : 'horns';
  } else {
    crestOrSpines =
      dnaMutantTier === 'comun' && crestRoll < 32
        ? 'none'
        : crestRoll < 36
          ? 'ridge'
          : crestRoll < 68
            ? 'spines'
            : crestRoll < 86
              ? 'horns'
              : 'fins';
  }

  // Morphological silhouette parts so specimens never look identical
  const bodyMorph = BODY_MORPHS[(h4 >>> 7) % BODY_MORPHS.length];
  const tailStyle = TAIL_STYLES[(h4 >>> 12) % TAIL_STYLES.length];
  const earOrFinStyle = EAR_OR_FIN_STYLES[(h5 >>> 3) % EAR_OR_FIN_STYLES.length];
  const eyeStyle =
    dnaMutantTier === 'primordial' || dnaMutantTier === 'aberrante'
      ? EYE_STYLES[2 + ((h5 >>> 8) % 3)]
      : EYE_STYLES[(h5 >>> 8) % EYE_STYLES.length];

  let auraStyle: DnaAuraStyle = 'none';
  const auraRoll = (h5 >>> 13) % 100;
  if (biome === 'volcanica' || speciesKey === 'salamander' || speciesKey === 'magma_golem') {
    auraStyle = auraRoll < 72 ? 'embers' : 'none';
  } else if (biome === 'glaciar' || speciesKey === 'frost_bear' || speciesKey === 'frost_yeti') {
    auraStyle = auraRoll < 72 ? 'frost_mist' : 'none';
  } else if (biome === 'celestial' || speciesKey === 'celestial_stag') {
    auraStyle = auraRoll < 80 ? 'celestial_halo' : 'bio_spores';
  } else if (isAbyssal || dnaMutantTier === 'primordial' || dnaMutantTier === 'aberrante' || auraRoll < 28) {
    auraStyle = auraRoll % 2 === 0 ? 'bio_spores' : 'celestial_halo';
  }

  const mutationTag = MUTATION_TAGS[(h5 >>> 19) % MUTATION_TAGS.length];

  // Bioluminescence
  const bioRoll = (h3 >>> 11) % 100;
  const bioluminescent =
    stage === 'baby' ||
    speciesKey === 'jelly' ||
    speciesKey === 'abysmal_angler' ||
    speciesKey === 'abysmal_empress' ||
    speciesKey === 'abyss_stalker' ||
    speciesKey === 'celestial_stag' ||
    speciesKey === 'dna_chimera' ||
    ((isAbyssal || biome === 'celestial') && bioRoll < 68) ||
    dnaMutantTier === 'aberrante' ||
    (dnaMutantTier === 'primordial' && bioRoll < 86) ||
    bioRoll < 14;

  // Battle scars
  const scarRoll = (h3 >>> 18) % 100;
  const scarred =
    stage === 'baby'
      ? false
      : stage === 'elder'
        ? scarRoll < 72
        : speciesKey === 'boar' ||
            speciesKey === 'wolf' ||
            speciesKey === 'jaguar' ||
            speciesKey === 'frost_bear' ||
            speciesKey === 'shark' ||
            isProceduralIslandMonster ||
            dnaMutantTier === 'alfa'
          ? scarRoll < 42
          : dnaMutantTier === 'aberrante' || dnaMutantTier === 'primordial'
            ? scarRoll < 48
            : scarRoll < 14;

  const tones = COAT_TONES_BY_BIOME[biome] || COAT_TONES_BY_BIOME.pradera;
  const coatTone = tones[h0 % tones.length];
  const traitTag = TRAIT_TAGS[(h0 >>> 4) % TRAIT_TAGS.length];
  const vigorGene = Number(
    (
      0.88 +
      ((h0 >>> 8) % 28) * 0.01 +
      (dnaMutantTier === 'primordial' ? 0.14 : dnaMutantTier === 'alfa' ? 0.08 : 0)
    ).toFixed(2)
  );
  const tempRoll = (h0 >>> 14) % 3;
  const temperamentGene: ProyectoNDnaPhenotype['temperamentGene'] =
    stage === 'baby'
      ? 'docil'
      : stage === 'elder' || dnaMutantTier === 'aberrante' || dnaMutantTier === 'primordial'
        ? 'feroz'
        : tempRoll === 0
          ? 'docil'
          : tempRoll === 1
            ? 'alerta'
            : 'feroz';

  const genomeHash = h0.toString(16).padStart(8, '0');
  const spCode = speciesKey.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase().padEnd(3, 'X');
  const bmCode = biome.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase().padEnd(2, 'N');
  const stageTag = stage ? stage[0].toUpperCase() : dnaMutantTier[0].toUpperCase();
  const dnaCode = `PN-${spCode}${stageTag}-${bmCode}${genomeHash.slice(0, 4).toUpperCase()}`;

  return {
    genomeHash,
    speciesKey,
    biome,
    coatTone,
    traitTag,
    vigorGene,
    temperamentGene,
    scaleFactor: scaleMult,
    dnaCode,
    dnaMutantTier,
    primaryHueShift,
    secondaryHueShift,
    accentTint,
    scaleMult,
    patternStyle,
    crestOrSpines,
    bodyMorph,
    tailStyle,
    earOrFinStyle,
    eyeStyle,
    auraStyle,
    mutationTag,
    seedHashNum: h0,
    bioluminescent,
    scarred,
  };
}

// Bounded memoization cache for zero-allocation hue shifts inside 60 FPS Canvas 2D loop
const HUE_SHIFT_CACHE = new Map<string, string>();
const MAX_HUE_CACHE = 512;

export function shiftHexColor(
  hex: string,
  hueShiftDeg: number,
  satDelta = 0,
  lightDelta = 0
): string {
  const hRounded = Math.round(hueShiftDeg);
  if (hRounded === 0 && satDelta === 0 && lightDelta === 0) return hex;
  if (!hex || hex[0] !== '#' || (hex.length !== 7 && hex.length !== 4)) return hex;

  const cacheKey = `${hex}|${hRounded}|${satDelta}|${lightDelta}`;
  const cached = HUE_SHIFT_CACHE.get(cacheKey);
  if (cached) return cached;

  let rNorm = 0;
  let gNorm = 0;
  let bNorm = 0;
  if (hex.length === 7) {
    rNorm = parseInt(hex.slice(1, 3), 16) / 255;
    gNorm = parseInt(hex.slice(3, 5), 16) / 255;
    bNorm = parseInt(hex.slice(5, 7), 16) / 255;
  } else {
    rNorm = parseInt(hex[1] + hex[1], 16) / 255;
    gNorm = parseInt(hex[2] + hex[2], 16) / 255;
    bNorm = parseInt(hex[3] + hex[3], 16) / 255;
  }
  if (!Number.isFinite(rNorm) || !Number.isFinite(gNorm) || !Number.isFinite(bNorm)) return hex;

  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rNorm:
        h = (gNorm - bNorm) / d + (gNorm < bNorm ? 6 : 0);
        break;
      case gNorm:
        h = (bNorm - rNorm) / d + 2;
        break;
      default:
        h = (rNorm - gNorm) / d + 4;
        break;
    }
    h *= 60;
  }

  h = (((h + hRounded) % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s + satDelta));
  l = Math.max(0.06, Math.min(0.94, l + lightDelta));

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rr = 0;
  let gg = 0;
  let bb = 0;
  if (h < 60) {
    rr = c; gg = x; bb = 0;
  } else if (h < 120) {
    rr = x; gg = c; bb = 0;
  } else if (h < 180) {
    rr = 0; gg = c; bb = x;
  } else if (h < 240) {
    rr = 0; gg = x; bb = c;
  } else if (h < 300) {
    rr = x; gg = 0; bb = c;
  } else {
    rr = c; gg = 0; bb = x;
  }

  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round((v + m) * 255))).toString(16).padStart(2, '0');
  const out = `#${toHex(rr)}${toHex(gg)}${toHex(bb)}`;
  if (HUE_SHIFT_CACHE.size >= MAX_HUE_CACHE) {
    const oldest = HUE_SHIFT_CACHE.keys().next().value;
    if (oldest) HUE_SHIFT_CACHE.delete(oldest);
  }
  HUE_SHIFT_CACHE.set(cacheKey, out);
  return out;
}

export type NpcPersonalityTemperament =
  | 'valiente'
  | 'cauteloso'
  | 'jovial'
  | 'melancolico'
  | 'astuto'
  | 'disciplinado'
  | 'locuaz';

export type NpcPersonalityBehavior = 'patrol' | 'ponder' | 'social' | 'vigilant';

export interface NpcProyectoNPersonality {
  dnaCode: string;
  temperament: NpcPersonalityTemperament;
  traitLabel: string;
  auraColor: string;
  speechQuirk: string;
  behaviorStyle: NpcPersonalityBehavior;
  greetingPrefix: string;
  idleBarks: string[];
  speedFactor: number;
}

const TEMPERAMENT_META: Record<
  NpcPersonalityTemperament,
  {
    traitLabel: string;
    auraColor: string;
    speechQuirk: string;
    behaviorStyle: NpcPersonalityBehavior;
    greetingPrefix: string;
    speedFactor: number;
  }
> = {
  valiente: {
    traitLabel: 'Temple Intrépido',
    auraColor: '#fb7185',
    speechQuirk: 'habla con firmeza y espíritu de aventura',
    behaviorStyle: 'patrol',
    greetingPrefix: '¡Firme en la brecha!',
    speedFactor: 1.08,
  },
  cauteloso: {
    traitLabel: 'Ojo Prudente',
    auraColor: '#38bdf8',
    speechQuirk: 'calcula riesgos y vigila las esquinas',
    behaviorStyle: 'vigilant',
    greetingPrefix: 'Ojos abiertos, capitán.',
    speedFactor: 0.9,
  },
  jovial: {
    traitLabel: 'Brisa Alegre',
    auraColor: '#fbbf24',
    speechQuirk: 'suelta risas francas y bromas marineras',
    behaviorStyle: 'social',
    greetingPrefix: '¡Ja! ¡Qué buena marea nos trae!',
    speedFactor: 1.04,
  },
  melancolico: {
    traitLabel: 'Eco del Horizonte',
    auraColor: '#a78bfa',
    speechQuirk: 'recuerda viejas travesías con tono sereno',
    behaviorStyle: 'ponder',
    greetingPrefix: 'El viento de hoy trae recuerdos...',
    speedFactor: 0.84,
  },
  astuto: {
    traitLabel: 'Pulso Mercantil',
    auraColor: '#34d399',
    speechQuirk: 'mide precios, rutas y oportunidades al vuelo',
    behaviorStyle: 'social',
    greetingPrefix: 'Todo tiene valor si sabes mirar.',
    speedFactor: 1.0,
  },
  disciplinado: {
    traitLabel: 'Guardia Férrea',
    auraColor: '#60a5fa',
    speechQuirk: 'mantiene orden, postura y consigna clara',
    behaviorStyle: 'vigilant',
    greetingPrefix: 'Posición despejada y en orden.',
    speedFactor: 0.96,
  },
  locuaz: {
    traitLabel: 'Voz del Muelle',
    auraColor: '#fb923c',
    speechQuirk: 'encadena rumores y anécdotas de cada barco',
    behaviorStyle: 'patrol',
    greetingPrefix: '¡Oye, escucha lo último que contaron!',
    speedFactor: 1.1,
  },
};

function buildSpaceCoherentBarks(
  temperament: NpcPersonalityTemperament,
  role: string,
  spaceKind: string
): string[] {
  if (spaceKind === 'puerto') {
    return temperament === 'astuto'
      ? ['Flete limpio, tarifa justa.', 'Revisando manifiestos del muelle.', 'Llegan especias del sur.']
      : temperament === 'cauteloso'
        ? ['Vigilen las amarras con esta marea.', 'La niebla no me da buena espina.', 'Nada entra sin revisión.']
        : ['¡Amarras firmes en el espigón!', 'Buen olor a sal y madera fresca.', '¿Zarpa hoy tu navío, capitán?'];
  }
  if (spaceKind === 'reino') {
    return temperament === 'disciplinado'
      ? ['Saludo al estandarte real.', 'Patrulla del palacio en turno.', 'Orden absoluto en la plaza.']
      : ['El reino prospera con rutas seguras.', 'Las campanas anuncian relevo.', 'Un brindis por la corona libre.'];
  }
  if (spaceKind === 'imperio') {
    return temperament === 'valiente'
      ? ['Ningún pirata rompe estas murallas.', 'Listos para desplegar escuadra.', 'Honor y acero en la ciudadela.']
      : ['Sello imperial al día.', 'Los mensajeros no paran hoy.', 'Cada distrito rinde cuentas al bastión.'];
  }
  if (spaceKind === 'blacksmith') {
    return ['¡El yunque pide hierro fresco!', 'Templando filos al rojo vivo.', 'Buen acero resiste cualquier Leviatán.'];
  }
  if (spaceKind === 'barracks') {
    return ['Guardia firme, arma limpia.', 'Revisando mapas tácticos.', 'Entrenamiento antes del próximo zarpazo.'];
  }
  if (spaceKind === 'market') {
    return ['¡Oferta del día en provisiones!', 'Fruta fresca y pólvora seca.', 'Cuentas claras conservan la tripulación.'];
  }
  if (spaceKind === 'house') {
    return ['Hogar cálido tras cruzar tormentas.', 'El guiso huele mejor bajo techo.', 'Un respiro antes de volver al mar.'];
  }
  if (role === 'guardia') {
    return ['Todo tranquilo en el perímetro.', 'Mantengan la calma en las calles.', 'Ojos atentos en la puerta.'];
  }
  return ['Hoy hay movimiento en la plaza.', 'El mar manda, nosotros respondemos.', 'Buen día para comerciar y reparar.'];
}

export function computeNpcProyectoNPersonality(params: {
  npcId: string;
  role: string;
  spaceKind?: string;
  worldSeed?: number;
}): NpcProyectoNPersonality {
  const spaceKind = params.spaceKind || 'pueblo';
  const role = params.role || 'aldeano';
  const seedNum = typeof params.worldSeed === 'number' && Number.isFinite(params.worldSeed)
    ? Math.floor(params.worldSeed)
    : 77;
  const h0 = fnv1a32(`npc_dna|${seedNum}|${params.npcId}|${role}|${spaceKind}`);
  const h1 = mix32(h0, 7);

  let pool: NpcPersonalityTemperament[] = [
    'valiente',
    'cauteloso',
    'jovial',
    'melancolico',
    'astuto',
    'disciplinado',
    'locuaz',
  ];
  if (role === 'guardia' || role === 'oficial' || spaceKind === 'barracks') {
    pool = ['disciplinado', 'valiente', 'cauteloso', 'disciplinado'];
  } else if (role === 'mercader' || role === 'tabernero' || spaceKind === 'market') {
    pool = ['astuto', 'jovial', 'locuaz', 'astuto'];
  } else if (role === 'forjador' || role === 'armero' || spaceKind === 'blacksmith') {
    pool = ['valiente', 'disciplinado', 'jovial', 'cauteloso'];
  } else if (role === 'residente' || spaceKind === 'house') {
    pool = ['jovial', 'melancolico', 'cauteloso', 'locuaz'];
  }

  const temperament = pool[h1 % pool.length];
  const meta = TEMPERAMENT_META[temperament];
  const dnaCode = `PN-NPC-${temperament.slice(0, 3).toUpperCase()}-${h0.toString(16).slice(0, 4).toUpperCase()}`;

  return {
    dnaCode,
    temperament,
    traitLabel: meta.traitLabel,
    auraColor: meta.auraColor,
    speechQuirk: meta.speechQuirk,
    behaviorStyle: meta.behaviorStyle,
    greetingPrefix: meta.greetingPrefix,
    idleBarks: buildSpaceCoherentBarks(temperament, role, spaceKind),
    speedFactor: meta.speedFactor,
  };
}


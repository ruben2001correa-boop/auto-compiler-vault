import { safeSubsystemRun, TtlLruCache } from './runtimeCache';
import type {
  AllianceContract,
  FactionDirectorState,
  LeaderboardEntry,
  NewsArticle,
  PersistentState,
  PirateAllianceOffer,
  PirateBotCaptain,
  PirateBotTier,
} from './types';

export interface HistoricalLegendMemorial {
  id: string;
  name: string;
  country: string;
  clanTag: string;
  titleName: string;
  shipClass: string;
  bounty: number;
  epithet: string;
  statusText: string;
  legacyQuote: string;
}

export const ROGER_HISTORICAL_LEGEND: HistoricalLegendMemorial = {
  id: 'MEMORIAL-ROGER',
  name: 'Rogerio D. Oro',
  country: 'ES',
  clanTag: 'ORO',
  titleName: 'Primer Rey de los Piratas',
  shipClass: 'Oro Jackson',
  bounty: 5_564_800_000,
  epithet: 'Leyenda Histórica · Ejecutado en Logue',
  statusText: 'Fallecido hace años — Su memoria encendió la Gran Era Pirata',
  legacyQuote: '«¿Mi tesoro? Si lo quieren, ¡zarpen y búsquenlo! Lo dejé todo al final de la Gran Línea.»',
};

interface PirateBotSeed {
  id: string;
  name: string;
  country: string;
  clanTag: string;
  titleName: string;
  shipClass: string;
  tier: PirateBotTier;
  baseScore: number;
  baseBounty: number;
  baseLevel: number;
  growthRate: number;
  onePieceBase: number;
}

const PIRATE_BOT_SEEDS: PirateBotSeed[] = [
  // Emperadores del Mar activos (#1–#4 iniciales tras la muerte de Rogerio)
  {
    id: 'BOT-NEWG',
    name: 'Barbablanca Newg',
    country: 'NO',
    clanTag: 'MARE',
    titleName: 'Hombre Más Fuerte del Mar',
    shipClass: 'Moby Dick',
    tier: 'rey_pirata',
    baseScore: 25400,
    baseBounty: 5046000000,
    baseLevel: 68,
    growthRate: 110,
    onePieceBase: 81,
  },
  {
    id: 'BOT-KAIDOO',
    name: 'Kaidoo Bestia',
    country: 'JP',
    clanTag: 'BEST',
    titleName: 'Rey de las Bestias',
    shipClass: 'Acorazado Oniga',
    tier: 'emperador',
    baseScore: 23800,
    baseBounty: 4611100000,
    baseLevel: 65,
    growthRate: 115,
    onePieceBase: 76,
  },
  {
    id: 'BOT-LINLIN',
    name: 'Linlin Mamá',
    country: 'FR',
    clanTag: 'TOTT',
    titleName: 'Emperatriz de Totto',
    shipClass: 'Reina Mama Chant',
    tier: 'emperador',
    baseScore: 22100,
    baseBounty: 4388000000,
    baseLevel: 63,
    growthRate: 105,
    onePieceBase: 74,
  },
  {
    id: 'BOT-SHANKOR',
    name: 'Shankor Pelirrojo',
    country: 'IE',
    clanTag: 'ROJO',
    titleName: 'Pelirrojo del Haki',
    shipClass: 'Fuerza Roja',
    tier: 'emperador',
    baseScore: 21500,
    baseBounty: 4048900000,
    baseLevel: 62,
    growthRate: 135,
    onePieceBase: 84,
  },
  {
    id: 'BOT-TEACHO',
    name: 'Teacho Barbanegra',
    country: 'BR',
    clanTag: 'OSCU',
    titleName: 'Almirante del Vórtice',
    shipClass: 'Sable de Xebec',
    tier: 'emperador',
    baseScore: 19900,
    baseBounty: 3996000000,
    baseLevel: 60,
    growthRate: 145,
    onePieceBase: 82,
  },
  // Guerreros del Mar (#6–#12: 7 Corsarios pactados)
  {
    id: 'BOT-HALCON',
    name: 'Drakol Ojo de Halcón',
    country: 'ES',
    clanTag: 'FILO',
    titleName: 'Espadachín del Trono Negro',
    shipClass: 'Ataúd Escarlata',
    tier: 'guerrero_mar',
    baseScore: 18600,
    baseBounty: 3590000000,
    baseLevel: 57,
    growthRate: 102,
    onePieceBase: 63,
  },
  {
    id: 'BOT-ARENA',
    name: 'Kroko Dunas',
    country: 'EG',
    clanTag: 'BARO',
    titleName: 'Señor de las Dunas',
    shipClass: 'Baroque Arena',
    tier: 'guerrero_mar',
    baseScore: 17900,
    baseBounty: 1965000000,
    baseLevel: 55,
    growthRate: 98,
    onePieceBase: 61,
  },
  {
    id: 'BOT-HILO',
    name: 'Flamingor Rosa',
    country: 'ES',
    clanTag: 'DONQ',
    titleName: 'Soberano de los Hilos',
    shipClass: 'Numancia Flamingo',
    tier: 'guerrero_mar',
    baseScore: 17300,
    baseBounty: 1840000000,
    baseLevel: 54,
    growthRate: 96,
    onePieceBase: 59,
  },
  {
    id: 'BOT-SERPI',
    name: 'Kujara Amazona',
    country: 'GR',
    clanTag: 'KUJA',
    titleName: 'Emperatriz Serpiente',
    shipClass: 'Perfume Yuda',
    tier: 'guerrero_mar',
    baseScore: 16800,
    baseBounty: 1659000000,
    baseLevel: 53,
    growthRate: 94,
    onePieceBase: 57,
  },
  {
    id: 'BOT-OSO',
    name: 'Kumaro Garra',
    country: 'CH',
    clanTag: 'PAW',
    titleName: 'Coloso Silencioso',
    shipClass: 'Bastión Zarpa',
    tier: 'guerrero_mar',
    baseScore: 16200,
    baseBounty: 1396000000,
    baseLevel: 51,
    growthRate: 90,
    onePieceBase: 56,
  },
  {
    id: 'BOT-SOMBRA',
    name: 'Morián Espectro',
    country: 'RO',
    clanTag: 'BRUM',
    titleName: 'Amo de la Niebla',
    shipClass: 'Corteza Sombría',
    tier: 'guerrero_mar',
    baseScore: 15700,
    baseBounty: 1120000000,
    baseLevel: 50,
    growthRate: 86,
    onePieceBase: 54,
  },
  {
    id: 'BOT-WEEVLO',
    name: 'Weevlo Bisento',
    country: 'PL',
    clanTag: 'ALAB',
    titleName: 'Lanza Errante',
    shipClass: 'Filo Blanco',
    tier: 'guerrero_mar',
    baseScore: 15100,
    baseBounty: 980000000,
    baseLevel: 49,
    growthRate: 84,
    onePieceBase: 52,
  },
  // Supernovas (#13–#22: 10 Capitanes de la Nueva Era)
  {
    id: 'BOT-BUGGO',
    name: 'Buggo Payaso',
    country: 'IT',
    clanTag: 'CRUZ',
    titleName: 'Líder del Consorcio',
    shipClass: 'Big Top Naval',
    tier: 'supernova',
    baseScore: 14800,
    baseBounty: 3189000000,
    baseLevel: 48,
    growthRate: 95,
    onePieceBase: 55,
  },
  {
    id: 'BOT-LAWFORD',
    name: 'Lawford D. Cirujano',
    country: 'DE',
    clanTag: 'CORA',
    titleName: 'Cirujano de la Muerte',
    shipClass: 'Submarino Polar',
    tier: 'supernova',
    baseScore: 13200,
    baseBounty: 3000000000,
    baseLevel: 44,
    growthRate: 128,
    onePieceBase: 69,
  },
  {
    id: 'BOT-KIDDO',
    name: 'Kiddo Eust Chatarra',
    country: 'GB',
    clanTag: 'CHAT',
    titleName: 'Capitán Magnético',
    shipClass: 'Victoria Punk',
    tier: 'supernova',
    baseScore: 12900,
    baseBounty: 3000000000,
    baseLevel: 43,
    growthRate: 124,
    onePieceBase: 64,
  },
  {
    id: 'BOT-BONEY',
    name: 'Boney Jewel',
    country: 'CO',
    clanTag: 'JOYA',
    titleName: 'Glotona del Tiempo',
    shipClass: 'Pizza Marina',
    tier: 'supernova',
    baseScore: 8600,
    baseBounty: 320000000,
    baseLevel: 31,
    growthRate: 88,
    onePieceBase: 48,
  },
  {
    id: 'BOT-BEGE',
    name: 'Bege Capon Torre',
    country: 'MX',
    clanTag: 'TANK',
    titleName: 'Padrino de Fortaleza',
    shipClass: 'Nostra Castello',
    tier: 'supernova',
    baseScore: 8100,
    baseBounty: 350000000,
    baseLevel: 30,
    growthRate: 82,
    onePieceBase: 42,
  },
  {
    id: 'BOT-HAWKINZ',
    name: 'Hawkinz B. Cartas',
    country: 'CL',
    clanTag: 'MAGO',
    titleName: 'Mago de las Probabilidades',
    shipClass: 'Grudge Dolph',
    tier: 'supernova',
    baseScore: 7900,
    baseBounty: 320000000,
    baseLevel: 29,
    growthRate: 78,
    onePieceBase: 40,
  },
  {
    id: 'BOT-DRAKO',
    name: 'Drako X. Saurio',
    country: 'AR',
    clanTag: 'SWOR',
    titleName: 'Bandera Roja Prehistórica',
    shipClass: 'Galeón Saurio',
    tier: 'supernova',
    baseScore: 7600,
    baseBounty: 222000000,
    baseLevel: 28,
    growthRate: 74,
    onePieceBase: 44,
  },
  {
    id: 'BOT-KILLER',
    name: 'Killer Máscara',
    country: 'ES',
    clanTag: 'CHAT',
    titleName: 'Guadaña Giratoria',
    shipClass: 'Mañana Oscura',
    tier: 'supernova',
    baseScore: 7400,
    baseBounty: 200000000,
    baseLevel: 28,
    growthRate: 76,
    onePieceBase: 51,
  },
  {
    id: 'BOT-APOO',
    name: 'Apoo Scratch',
    country: 'PE',
    clanTag: 'SONI',
    titleName: 'Rugido del Mar',
    shipClass: 'Stay Tune',
    tier: 'supernova',
    baseScore: 7100,
    baseBounty: 350000000,
    baseLevel: 27,
    growthRate: 70,
    onePieceBase: 36,
  },
  // #22 Supernova + #23+ Pirata Novato
  {
    id: 'BOT-UROGE',
    name: 'Uroge Monje Ala',
    country: 'UY',
    clanTag: 'ALAS',
    titleName: 'Monje Caído del Cielo',
    shipClass: 'Hanjomaru',
    tier: 'supernova',
    baseScore: 6850,
    baseBounty: 108000000,
    baseLevel: 26,
    growthRate: 68,
    onePieceBase: 38,
  },
  {
    id: 'BOT-CAVENO',
    name: 'Caveno Corcel',
    country: 'FR',
    clanTag: 'ROSA',
    titleName: 'Príncipe de la Espada Blanca',
    shipClass: 'Caballo Blanco',
    tier: 'novato',
    baseScore: 5400,
    baseBounty: 93000000,
    baseLevel: 22,
    growthRate: 60,
    onePieceBase: 30,
  },
];

const botLeaderboardCache = new TtlLruCache<string, LeaderboardEntry[]>(8, 20_000);
const publicNewsIndexCache = new TtlLruCache<string, number>(32, 30_000);

export function getActiveRoleLabelByRank(indexZeroBased: number): string {
  if (indexZeroBased === 0) return 'Rey Pirata';
  if (indexZeroBased >= 1 && indexZeroBased <= 4) return 'Emperador del Mar';
  if (indexZeroBased >= 5 && indexZeroBased <= 11) return 'Guerrero del Mar';
  if (indexZeroBased >= 12 && indexZeroBased <= 21) return 'Supernova';
  return 'Pirata Novato';
}

export function createInitialFactionDirectorState(day = 1): FactionDirectorState {
  const bots: PirateBotCaptain[] = PIRATE_BOT_SEEDS.map((s) => ({
    id: s.id,
    name: s.name,
    titleName: s.titleName,
    tier: s.tier,
    bounty: s.baseBounty,
    power: Math.round(s.baseLevel * 18),
    onePieceProgress: s.onePieceBase,
    statusLabel:
      s.tier === 'guerrero_mar'
        ? 'Explorando otros mares / patrullando rutas del Grand Line'
        : 'Explorando otros mares / patrullando rutas',
    alliedWithPlayer: false,
    alliedWithIds: [],
    lastPublicNewsDay: day,
  }));

  return {
    lastSimDay: day,
    pirateBots: bots,
    pendingAllianceOffers: [],
    activeContracts: [],
    botAlliancesLog: ['Las flotas rivales patrullan rutas lejanas; solo unas pocas se acercan al sector actual.'],
    marinaCensoredCount: 0,
    leakedCount: 0,
    albaLibreFront: 'Costa de la Alborada',
    saboStatus: 'Sabo (Hermano Jurado de Lufro · 2.º al Mando) coordina la red del Alba Libre sin hostigar a sus aliados.',
    lastDisturbanceAt: 0,
  };
}

export function ensureFactionDirectorState(state: PersistentState): FactionDirectorState {
  if (!state.factionDirector || !Array.isArray(state.factionDirector.pirateBots)) {
    state.factionDirector = createInitialFactionDirectorState(state.dayCount || 1);
  }
  const fd = state.factionDirector;
  // Backward-compatible migration: Rogerio D. Oro is historical/deceased and never competes in active bots
  if (fd.pirateBots.some((b) => b.id === 'BOT-ROGER')) {
    fd.pirateBots = fd.pirateBots.filter((b) => b.id !== 'BOT-ROGER');
  }
  // Merge missing seeds (e.g., 7 Guerreros del Mar, BOT-CAVENO) and sync updated tiers on older saves
  const seedById = new Map(PIRATE_BOT_SEEDS.map((s) => [s.id, s]));
  const existingById = new Map(fd.pirateBots.map((b) => [b.id, b]));
  for (const bot of fd.pirateBots) {
    const seed = seedById.get(bot.id);
    if (seed) {
      bot.tier = seed.tier;
      bot.titleName = seed.titleName;
    }
  }
  const day = Math.max(1, state.dayCount || 1);
  for (const seed of PIRATE_BOT_SEEDS) {
    if (!existingById.has(seed.id)) {
      fd.pirateBots.push({
        id: seed.id,
        name: seed.name,
        titleName: seed.titleName,
        tier: seed.tier,
        bounty: seed.baseBounty,
        power: Math.round(seed.baseLevel * 18),
        onePieceProgress: seed.onePieceBase,
        statusLabel:
          seed.tier === 'guerrero_mar'
            ? 'Explorando otros mares / patrullando rutas del Grand Line'
            : 'Explorando otros mares / patrullando rutas',
        alliedWithPlayer: false,
        alliedWithIds: [],
        lastPublicNewsDay: day,
      });
    }
  }
  // Keep deterministic rank order matching PIRATE_BOT_SEEDS
  const orderIdx = new Map(PIRATE_BOT_SEEDS.map((s, idx) => [s.id, idx]));
  fd.pirateBots.sort((a, b) => (orderIdx.get(a.id) ?? 999) - (orderIdx.get(b.id) ?? 999));

  if (!Array.isArray(fd.activeContracts)) {
    fd.activeContracts = [];
  }
  if (!Array.isArray(fd.pendingAllianceOffers)) {
    fd.pendingAllianceOffers = [];
  }
  return fd;
}

/**
 * Synchronizes each bot captain's world status so captains outside the player's
 * active local sea radius are explicitly shown as exploring other seas/routes.
 */
export function syncBotDirectorPresenceStatuses(
  state: PersistentState,
  activeShipIds: Iterable<string>
): void {
  const fd = ensureFactionDirectorState(state);
  const activeSet = activeShipIds instanceof Set ? activeShipIds : new Set(activeShipIds);

  for (const bot of fd.pirateBots) {
    const isSabotaged = bot.statusLabel?.includes('Saboteado');
    if (isSabotaged) continue;

    if (activeSet.has(bot.id)) {
      const wasDistantOrInit =
        !bot.statusLabel ||
        bot.statusLabel.includes('Explorando otros mares') ||
        bot.statusLabel.includes('Rastreando ruta') ||
        bot.statusLabel.includes('Custodiando') ||
        bot.statusLabel.includes('Trono disputado');
      if (wasDistantOrInit) {
        bot.statusLabel = bot.alliedWithPlayer
          ? `Aliado de ${state.playerProfile.name} · En sector cercano`
          : 'Patrullando cautelosamente el sector cercano';
      }
    } else {
      if (bot.alliedWithPlayer) {
        bot.statusLabel = 'Aliado · Explorando otros mares / patrullando rutas';
      } else if (bot.tier === 'guerrero_mar') {
        bot.statusLabel = 'Explorando otros mares / patrullando rutas del Grand Line';
      } else {
        bot.statusLabel = 'Explorando otros mares / patrullando rutas';
      }
    }
  }
}

/**
 * Generates deterministic + evolving Pirate Bot leaderboard entries (excluding deceased Rogerio D. Oro)
 * strictly respecting 1 Rey Pirata (#1), 4 Emperadores (#2–#5), 7 Guerreros del Mar (#6–#12), 10 Supernovas (#13–#22), Pirata Novato (#23+).
 */
export function buildPirateBotLeaderboardEntries(dayCount = 1): LeaderboardEntry[] {
  const cacheKey = `bots_d_${Math.max(1, dayCount)}`;
  const cached = botLeaderboardCache.get(cacheKey);
  if (cached) return cached;

  const dayOffset = Math.max(0, dayCount - 1);
  const now = Date.now();
  const list: LeaderboardEntry[] = PIRATE_BOT_SEEDS.map((seed, idx) => {
    const score = Math.round(seed.baseScore + dayOffset * seed.growthRate);
    const level = Math.min(99, seed.baseLevel + Math.floor(dayOffset / 3));
    return {
      id: seed.id,
      name: seed.name,
      country: seed.country,
      maxScore: score,
      currentScore: Math.max(100, score - (idx % 3) * 140),
      dayCount: Math.max(1, dayCount + (seed.tier === 'supernova' ? 2 : 8)),
      level,
      bounty: seed.baseBounty + dayOffset * 1_500_000,
      clanTag: seed.clanTag,
      titleName: seed.titleName,
      shipClass: seed.shipClass,
      kills: 24 + idx * 9 + dayOffset * 2,
      islandsVisited: 12 + idx * 3 + Math.floor(dayOffset / 2),
      donorUnlocked: false,
      achievementsCount: seed.tier === 'rey_pirata' ? 20 : seed.tier === 'emperador' ? 16 : seed.tier === 'guerrero_mar' ? 13 : 9,
      titlesCount: seed.tier === 'rey_pirata' ? 11 : seed.tier === 'emperador' ? 8 : seed.tier === 'guerrero_mar' ? 7 : 5,
      flameTier: seed.tier === 'rey_pirata' ? 3 : seed.tier === 'emperador' || seed.tier === 'guerrero_mar' ? 2 : 1,
      lastSeen: now - (idx % 5) * 40_000,
      activeNow: true,
      isBot: true,
      botRoleLabel: getActiveRoleLabelByRank(idx),
    };
  });

  botLeaderboardCache.set(cacheKey, list);
  return list;
}

/**
 * Selective Marina Censorship + Black Market Leaks:
 * - Does NOT censor routine patrols or low-tier antenna alerts.
 * - Focuses on high-impact/mystical/political events: Reyes del Mar/Colosos, Cocorrail,
 *   Cuartel General de La Marina, Monolitos/Siglo Vacío/Robina, Armas Ancestrales/One Pice,
 *   Alba Libre/Sabo operations, and stolen credit where La Marina attributes player victories to itself.
 */
export function maybeCensorSensitiveArticle(
  article: NewsArticle,
  state: PersistentState
): NewsArticle {
  return safeSubsystemRun(article, () => {
    const fd = ensureFactionDirectorState(state);
    if (article.censoredByMarina || article.truthRevealed) return article;

    const text = `${article.headline} ${article.body}`.toLowerCase();
    const playerName = state.playerProfile.name || 'Lufro D. Marea';
    const playerNameLower = playerName.toLowerCase();

    // Explicitly skip mundane patrol / generic antenna / minor supply news
    const isRoutine =
      text.includes('patrulla menor') ||
      text.includes('clima') ||
      (text.includes('antena') && !text.includes('cuartel') && !text.includes('coloso'));
    if (isRoutine) {
      return { ...article, isPublic: true };
    }

    const isMysticOrAncient =
      text.includes('monolito') ||
      text.includes('poneglyph') ||
      text.includes('siglo vacío') ||
      text.includes('robina') ||
      text.includes('imu') ||
      text.includes('one pice') ||
      text.includes('aegis') ||
      text.includes('arma ancestral');

    const isMajorColossusOrHq =
      text.includes('rey del mar') ||
      text.includes('coloso') ||
      text.includes('leviathan') ||
      text.includes('kraken') ||
      text.includes('cocorrail') ||
      text.includes('cuartel general') ||
      text.includes('fortaleza marina');

    const isAlbaLibreMajor =
      article.category === 'ALBA LIBRE' ||
      text.includes('alba libre') ||
      text.includes('sabo') ||
      text.includes('dragón');

    if (!isMysticOrAncient && !isMajorColossusOrHq && !isAlbaLibreMajor) {
      return { ...article, isPublic: true };
    }

    const isCreditTheft =
      (isMajorColossusOrHq || text.includes('derrotó') || text.includes('abatió')) &&
      (text.includes(playerNameLower) || text.includes('lufro'));

    const secrecy = isMysticOrAncient ? 5 : isMajorColossusOrHq || isAlbaLibreMajor ? 4 : 3;
    const leakCostMap: Record<number, number> = { 3: 55, 4: 95, 5: 155 };
    const leakCostOro = leakCostMap[secrecy] || 85;

    let officialHeadline = '🏛️ [CENSURA MARINA] "Incidente resuelto por fuerza naval del Gobierno"';
    let officialBody =
      'La Oficina de Prensa de La Marina clasificó los archivos reales de esta operación. Adquiere la filtración en el Mercado Negro para conocer los hechos y responsables reales.';
    let censorshipReason = 'Clasificación estratégica del Gobierno Mundial';

    if (isCreditTheft) {
      officialHeadline =
        '⚓ [PROPAGANDA MARINA] "Almirante de La Marina reclama victoria absoluta en alta mar"';
      officialBody =
        'Un comunicado oficial atribuye la caída de la amenaza exclusivamente a la flota de La Marina, borrando por decreto la participación de capitanes libres en la batalla.';
      censorshipReason = 'Robo de crédito de La Marina sobre tu hazaña';
    } else if (isMysticOrAncient) {
      officialHeadline =
        '🏛️ [ARCHIVO SELLADO] "Anomalía sísmica sin restos arqueológicos en el sector"';
      officialBody =
        'El Gobierno Mundial prohibió difundir registros sobre escrituras antiguas, Monolitos o armas del Siglo Vacío. Solo informantes clandestinos conservan la copia íntegra.';
      censorshipReason = 'Silencio sobre Siglo Vacío / Monolitos';
    } else if (isAlbaLibreMajor) {
      officialHeadline =
        '🔥 [BOLETÍN OFICIAL] "Maniobras portuarias de rutina bajo control de guarnición"';
      officialBody =
        'La Marina ocultó el avance de Sabo y el Ejército del Alba Libre para evitar levantamientos en las islas cercanas.';
      censorshipReason = 'Ocultamiento de operaciones del Alba Libre';
    }

    fd.marinaCensoredCount += 1;

    return {
      ...article,
      headline: officialHeadline,
      body: officialBody,
      officialHeadline,
      officialBody,
      truthHeadline: article.headline,
      truthBody: article.body,
      censoredByMarina: true,
      truthRevealed: false,
      isPublic: false,
      secrecyLevel: secrecy,
      leakCostOro,
      stolenCreditFromPlayer: isCreditTheft,
      censorshipReason,
    };
  });
}

export function revealBlackMarketArticle(
  state: PersistentState,
  articleId: string
): {
  ok: boolean;
  costOro: number;
  fameReward: number;
  bountyRestored: number;
  message: string;
  revealedArticle?: NewsArticle;
} {
  return safeSubsystemRun(
    { ok: false, costOro: 0, fameReward: 0, bountyRestored: 0, message: 'No disponible.' },
    () => {
      const fd = ensureFactionDirectorState(state);
      const target = state.newspaper.articles.find((a) => a.id === articleId);
      if (!target || !target.censoredByMarina || target.truthRevealed) {
        return {
          ok: false,
          costOro: 0,
          fameReward: 0,
          bountyRestored: 0,
          message: 'Esta crónica ya es pública o no está censurada.',
        };
      }
      const costOro = Math.max(15, target.leakCostOro || 65);
      if (state.resources.oro < costOro) {
        return {
          ok: false,
          costOro,
          fameReward: 0,
          bountyRestored: 0,
          message: `Necesitas ${costOro} Oro para comprar esta filtración del Mercado Negro.`,
        };
      }

      state.resources.oro -= costOro;
      target.truthRevealed = true;
      target.isPublic = true;
      target.category = 'FILTRACIÓN';
      target.headline = target.truthHeadline || target.headline;
      target.body = target.truthBody || target.body;

      const fameReward = target.stolenCreditFromPlayer
        ? 180
        : (target.secrecyLevel || 3) >= 5
          ? 140
          : 90;
      const bountyRestored = target.stolenCreditFromPlayer ? 12_000_000 : 0;

      state.fame += fameReward;
      if (bountyRestored > 0) {
        state.bounty += bountyRestored;
      }

      if (!state.revealedNewsIds) state.revealedNewsIds = [];
      if (!state.revealedNewsIds.includes(articleId)) state.revealedNewsIds.push(articleId);
      fd.leakedCount += 1;

      const bonusText =
        bountyRestored > 0
          ? `Crédito recuperado: +${fameReward} Fama · +${(bountyRestored / 1_000_000).toFixed(0)}M Recompensa`
          : `+${fameReward} Fama pública`;

      return {
        ok: true,
        costOro,
        fameReward,
        bountyRestored,
        message: `🕵️ Filtración difundida (-${costOro} Oro): Verdad desbloqueada (${bonusText}).`,
        revealedArticle: target,
      };
    }
  );
}

/**
 * Non-omniscient Faction AI step (runs on day transitions):
 * - Pirate AIs, Marina, and Alba Libre ONLY read public news (`isPublic !== false && !censoredByMarina`).
 * - Updates active Supernova/Emperor Bot progress toward One Pice and Bot-to-Bot alliances.
 * - Expires overdue AllianceContracts.
 * - Generates Alliance Offers that create tactical objective contracts (destroy pirate camps or Marine HQ).
 */
export function stepNonOmniscientFactionDirector(
  state: PersistentState
): {
  headlineArticle?: NewsArticle;
  newAllianceOffer?: PirateAllianceOffer;
  toastText?: string;
} {
  return safeSubsystemRun({}, () => {
    const fd = ensureFactionDirectorState(state);
    const day = Math.max(1, state.dayCount || 1);
    if (day <= fd.lastSimDay && fd.pirateBots.length > 0) return {};
    fd.lastSimDay = day;

    // 1) Non-omniscient public intel reading ONLY (zero-allocation scan over recent articles)
    const articles = state.newspaper.articles || [];
    const playerNameLower = (state.playerProfile.name || 'Lufro').toLowerCase();
    let publicCount = 0;
    let playerInPublicNews = false;
    const scanLimit = Math.min(articles.length, 40);
    for (let i = 0; i < scanLimit; i++) {
      const a = articles[i];
      if (a.isPublic !== false && (!a.censoredByMarina || a.truthRevealed)) {
        publicCount += 1;
        if (
          !playerInPublicNews &&
          (a.headline.toLowerCase().includes(playerNameLower) ||
            a.body.toLowerCase().includes(playerNameLower))
        ) {
          playerInPublicNews = true;
        }
      }
    }
    const playerFameVisible =
      playerInPublicNews || (state.bounty || 0) >= 5_000_000 || state.level >= 5;

    publicNewsIndexCache.set(`public_count_d_${day}`, publicCount);

    // 2) Advance Supernova / Emperor Bot progression
    let exploringCount = 0;
    for (let bi = 0; bi < fd.pirateBots.length; bi++) {
      const bot = fd.pirateBots[bi];
      const gain = bot.tier === 'rey_pirata' || bot.tier === 'emperador' ? 1 : 2;
      bot.onePieceProgress = Math.min(99, bot.onePieceProgress + (day % 2 === 0 ? gain : 0));
      bot.power += bot.tier === 'emperador' || bot.tier === 'rey_pirata' ? 14 : 9;
      bot.bounty += bot.tier === 'emperador' || bot.tier === 'rey_pirata' ? 1_200_000 : 850_000;
      bot.lastPublicNewsDay = day;
      if (!bot.statusLabel) {
        bot.statusLabel = 'Explorando otros mares / patrullando rutas';
      }
      if (bot.statusLabel.includes('Explorando otros mares')) {
        exploringCount += 1;
      }
    }
    if (exploringCount > 0 && day % 2 === 1) {
      const patrolNote = `🧭 ${exploringCount} capitanes bot siguen explorando otros mares / patrullando rutas lejanas.`;
      if (!fd.botAlliancesLog.includes(patrolNote)) {
        fd.botAlliancesLog = [patrolNote, ...fd.botAlliancesLog].slice(0, 6);
      }
    }

    // Expire overdue alliance contracts cleanly
    if (fd.activeContracts && fd.activeContracts.length > 0) {
      fd.activeContracts = fd.activeContracts.filter(
        (c) => c.status === 'completed' || day <= c.expiresDay
      );
    }

    // Occasional visible Bot-to-Bot alliance (timeline-aware)
    let headlineArticle: NewsArticle | undefined;
    const isPostSalto = Boolean(state.pressMeta?.postSaltoUnlocked);
    if (day % 3 === 0) {
      const candidates = fd.pirateBots.filter((b) => b.tier === 'supernova');
      if (candidates.length >= 2) {
        const a = candidates[day % candidates.length];
        const b = candidates[(day + 2) % candidates.length];
        if (a.id !== b.id && !a.alliedWithIds.includes(b.id)) {
          a.alliedWithIds.push(b.id);
          b.alliedWithIds.push(a.id);
          const logMsg = isPostSalto
            ? `🤝 Gran Flota Post-Salto: ${a.name} y ${b.name} disputan el Nuevo Horizonte tras disolverse el pacto corsario.`
            : `🤝 Alianza Supernova: ${a.name} y ${b.name} unen flotas rumbo al One Pice.`;
          fd.botAlliancesLog = [logMsg, ...fd.botAlliancesLog].slice(0, 6);
          headlineArticle = {
            id: `news_bot_ally_${day}_${a.id}`,
            category: 'MUNDO',
            headline: isPostSalto
              ? `🏴‍☠️ ¡REORDENAMIENTO DEL NUEVO HORIZONTE! ${a.name} y ${b.name} unen flotas`
              : `🏴‍☠️ ¡PACTO ENTRE SUPERNOVAS! ${a.name} y ${b.name} forman flota conjunta`,
            body: isPostSalto
              ? `Con los pactos de Guerreros del Mar quebrados y el Consorcio Cruzado (Nv.${state.crossGuildBountyLevel || 1}) activo, ${a.name} y ${b.name} combinan fuerzas.`
              : `Tras leer los carteles públicos del mar, ${a.name} y ${b.name} sellaron una alianza temporal para disputar el One Pice (${Math.max(a.onePieceProgress, b.onePieceProgress)}% de ruta descifrada).`,
            day,
            isPublic: true,
          };
        }
      }
    }

    // 3) Sabo (hermano jurado de Lufro) & Dragón — Alba Libre public/covert report
    if (!headlineArticle && day % 2 === 0) {
      const fronts = [
        'Costa de la Alborada',
        'Puerto Rebelde Lulusia',
        'Estrecho del Viento Verde',
        'Isla Baluarte Gris',
      ];
      fd.albaLibreFront = fronts[day % fronts.length];
      fd.saboStatus = `Sabo (Hermano Jurado de Lufro · 2.º al Mando) mantiene pacto fraterno y despeja ${fd.albaLibreFront}.`;
      const rawAlbaArticle: NewsArticle = {
        id: `news_alba_${day}`,
        category: 'ALBA LIBRE',
        headline: `🔥 ¡SABO Y ALBA LIBRE LIBERAN RUTAS EN ${fd.albaLibreFront.toUpperCase()}!`,
        body: `Sabo —hermano jurado de Lufro D. Marea y 2.º al mando del Alba Libre— escolta rutas aliadas junto a Dragón D. Marea protegiendo a capitanes leales.`,
        day,
      };
      headlineArticle = maybeCensorSensitiveArticle(rawAlbaArticle, state);
    }

    // 4) Player Pirate Alliance Offer (creates tactical contract on acceptance, no instant gold)
    fd.pendingAllianceOffers = fd.pendingAllianceOffers.filter((o) => o.expiresDay >= day);
    let newAllianceOffer: PirateAllianceOffer | undefined;

    if (
      playerFameVisible &&
      fd.pendingAllianceOffers.length === 0 &&
      (fd.activeContracts || []).filter((c) => c.status !== 'completed').length < 2 &&
      (day === 2 || day % 3 === 1)
    ) {
      const unallied = fd.pirateBots.filter((b) => !b.alliedWithPlayer);
      if (unallied.length > 0) {
        const pickerIdx = (day + (state.level || 1)) % unallied.length;
        const cap = unallied[pickerIdx];
        const useMarineHq = cap.tier === 'emperador' || cap.tier === 'rey_pirata' || day % 2 === 0;
        const offer: PirateAllianceOffer = {
          id: `ally_offer_${cap.id}_d${day}`,
          captainId: cap.id,
          captainName: cap.name,
          titleName: cap.titleName,
          tier: cap.tier,
          bounty: cap.bounty,
          reason: useMarineHq
            ? `${cap.name} vio tus crónicas en El Correo y propone un contrato conjunto: derriba un Cuartel/Base de La Marina para repartir botín.`
            : `${cap.name} propone pacto táctico: limpia un Campamento Pirata rival para demostrar fuerza y cobrar la recompensa.`,
          perkSummary: useMarineHq
            ? 'Contrato: Destruye 1 Cuartel Marina (+28 Oro · +220 Fama)'
            : 'Contrato: Destruye 1 Campamento Pirata (+18 Oro · +150 Fama)',
          expiresDay: day + 3,
        };
        fd.pendingAllianceOffers.push(offer);
        newAllianceOffer = offer;
      }
    }

    return {
      headlineArticle,
      newAllianceOffer,
      toastText: newAllianceOffer
        ? `🏴‍☠️ ${newAllianceOffer.captainName} te propone un Contrato de Alianza`
        : headlineArticle?.censoredByMarina
          ? '📰 Crónica clasificada por La Marina (revisa el Mercado Negro en El Correo)'
          : undefined,
    };
  });
}

export function resolvePlayerAllianceOffer(
  state: PersistentState,
  offerId: string,
  accept: boolean
): {
  ok: boolean;
  message: string;
  newsArticle?: NewsArticle;
  contractCreated?: AllianceContract;
} {
  return safeSubsystemRun({ ok: false, message: 'Oferta expirada.' }, () => {
    const fd = ensureFactionDirectorState(state);
    const idx = fd.pendingAllianceOffers.findIndex((o) => o.id === offerId);
    if (idx < 0) return { ok: false, message: 'La propuesta de alianza ya no está vigente.' };
    const offer = fd.pendingAllianceOffers[idx];
    fd.pendingAllianceOffers.splice(idx, 1);

    const bot = fd.pirateBots.find((b) => b.id === offer.captainId);
    if (accept) {
      if (bot) {
        bot.alliedWithPlayer = true;
        bot.statusLabel = `Aliado de ${state.playerProfile.name}`;
      }
      const isMarineTarget = offer.perkSummary.toLowerCase().includes('marina');
      const contract: AllianceContract = {
        id: `contract_${offer.captainId}_${Date.now().toString(36)}`,
        captainId: offer.captainId,
        captainName: offer.captainName,
        tier: offer.tier,
        targetKind: isMarineTarget ? 'marine_hq' : 'pirate_camp',
        targetLabel: isMarineTarget
          ? 'Destruir 1 Cuartel / Base Naval de La Marina'
          : 'Destruir 1 Campamento Pirata rival',
        progress: 0,
        targetCount: 1,
        rewardOro: isMarineTarget ? 28 : 18,
        rewardFame: isMarineTarget ? 220 : 150,
        expiresDay: (state.dayCount || 1) + 4,
        status: 'active',
      };
      if (!fd.activeContracts) fd.activeContracts = [];
      fd.activeContracts.push(contract);

      const article: NewsArticle = {
        id: `news_ally_ok_${Date.now()}`,
        category: 'CRÓNICA',
        headline: `🤝 ¡CONTRATO DE ALIANZA! ${state.playerProfile.name} y ${offer.captainName} fijan objetivo`,
        body: `El pacto exige acciones reales en el mar: ${contract.targetLabel} en un plazo de 4 días para cobrar +${contract.rewardOro} Oro y +${contract.rewardFame} Fama.`,
        day: state.dayCount,
        isPublic: true,
      };
      return {
        ok: true,
        message: `🤝 Contrato aceptado con ${offer.captainName}: ${contract.targetLabel} (+${contract.rewardOro} Oro al cumplirlo).`,
        newsArticle: article,
        contractCreated: contract,
      };
    }

    if (bot) {
      bot.statusLabel = `Rival declarado de ${state.playerProfile.name}`;
    }
    const rejectArticle: NewsArticle = {
      id: `news_ally_no_${Date.now()}`,
      category: 'PELIGRO',
      headline: `⚔️ ${state.playerProfile.name} rechaza alianza con ${offer.captainName}`,
      body: `${state.playerProfile.name} declinó el pacto de ${offer.captainName}, reafirmando su rumbo independiente hacia el One Pice.`,
      day: state.dayCount,
      isPublic: true,
    };
    return {
      ok: true,
      message: `⚔️ Rechazaste la alianza con ${offer.captainName}. Tu banda navega sin ataduras.`,
      newsArticle: rejectArticle,
    };
  });
}

/**
 * Advances active alliance contracts when the player destroys a Pirate Camp or Marine HQ.
 */
export function advanceAllianceContracts(
  state: PersistentState,
  targetKind: 'pirate_camp' | 'marine_hq',
  locationLabel: string
): {
  completedContracts: AllianceContract[];
  totalOro: number;
  totalFame: number;
  articles: NewsArticle[];
} {
  return safeSubsystemRun(
    { completedContracts: [], totalOro: 0, totalFame: 0, articles: [] },
    () => {
      const fd = ensureFactionDirectorState(state);
      const contracts = fd.activeContracts || [];
      const completedContracts: AllianceContract[] = [];
      let totalOro = 0;
      let totalFame = 0;
      const articles: NewsArticle[] = [];

      for (const c of contracts) {
        if (c.status === 'completed' || c.targetKind !== targetKind) continue;
        c.progress = Math.min(c.targetCount, (c.progress || 0) + 1);
        if (c.progress >= c.targetCount) {
          c.status = 'completed';
          state.resources.oro += c.rewardOro;
          state.fame += c.rewardFame;
          totalOro += c.rewardOro;
          totalFame += c.rewardFame;
          completedContracts.push(c);
          articles.push({
            id: `news_contract_done_${c.id}_${Date.now().toString(36)}`,
            category: 'CRÓNICA',
            headline: `💰 ¡CONTRATO CUMPLIDO! ${state.playerProfile.name} arrasa ${locationLabel}`,
            body: `Junto a la flota aliada de ${c.captainName}, ${state.playerProfile.name} cumplió el objetivo (${c.targetLabel}) y cobró +${c.rewardOro} Oro y +${c.rewardFame} Fama.`,
            day: state.dayCount,
            isPublic: true,
          });
        }
      }

      // Keep at most 4 recent completed contracts for display, plus all active ones
      const active = contracts.filter((c) => c.status !== 'completed');
      const finished = contracts.filter((c) => c.status === 'completed').slice(-4);
      fd.activeContracts = [...active, ...finished];

      return { completedContracts, totalOro, totalFame, articles };
    }
  );
}

/**
 * Registers non-lethal public disturbance warnings when a player repeatedly fires or swings
 * weapons inside neutral safe zones without breaking safe-zone damage immunity.
 */
export function registerSafeZoneDisturbance(
  state: PersistentState,
  locationLabel: string
): {
  triggered: boolean;
  article?: NewsArticle;
  toast?: string;
} {
  return safeSubsystemRun({ triggered: false }, () => {
    const fd = ensureFactionDirectorState(state);
    const now = Date.now();
    if (now - (fd.lastDisturbanceAt || 0) < 18_000) {
      return { triggered: false };
    }
    fd.lastDisturbanceAt = now;
    state.marineThreat = Math.min(100, (state.marineThreat || 0) + 6);
    const article: NewsArticle = {
      id: `news_disturb_${now}`,
      category: 'DISTURBIO',
      headline: `🕊️ Alerta cívica en ${locationLabel}: La Marina reprende disparos en Zona Segura`,
      body: `Guardias portuarios mantuvieron la inmunidad pacífica de ${locationLabel} ante el alboroto de ${state.playerProfile.name}, elevando la vigilancia local.`,
      day: state.dayCount,
      isPublic: true,
    };
    return {
      triggered: true,
      article,
      toast: `⚖️ Disturbio en Zona Segura (${locationLabel}): daño bloqueado, La Marina tomó nota`,
    };
  });
}

export type BotMarinaActionKind =
  | 'hit_marine'
  | 'kill_marine'
  | 'raid_checkpoint'
  | 'raid_hq'
  | 'pillage_marina_island';

export interface BotMarinaBountyInput {
  botId: string;
  personality?: string;
  action: BotMarinaActionKind;
  enemyKind?: string;
  destroyed?: boolean;
  targetLabel?: string;
  day?: number;
}

export interface BotMarinaBountyResult {
  applied: boolean;
  bountyDelta: number;
  newBounty: number;
  incidentText?: string;
  article?: NewsArticle;
}

function getMarinaEnemyBountyBase(enemyKind?: string): number {
  if (!enemyKind) return 0;
  if (enemyKind === 'marine_fleet_admiral') return 26_000_000;
  if (enemyKind === 'marine_admiral') return 16_000_000;
  if (enemyKind === 'marine_vice_admiral') return 8_500_000;
  if (enemyKind === 'gov_agent') return 10_500_000;
  if (enemyKind === 'marine_captain') return 4_800_000;
  if (enemyKind === 'marine_patrol') return 2_100_000;
  return 0;
}

/**
 * Evolves a PirateBotCaptain's bounty dynamically and proportionally ONLY when the bot
 * voluntarily initiates/commits hostile actions against La Marina or Government forces/bases.
 * Peaceful merchant bots or non-Marina combat receive 0 Marina-harm bounty.
 */
export function applyBotMarinaBountyImpact(
  state: PersistentState,
  input: BotMarinaBountyInput
): BotMarinaBountyResult {
  return safeSubsystemRun({ applied: false, bountyDelta: 0, newBounty: 0 }, () => {
    const fd = ensureFactionDirectorState(state);
    const bot = fd.pirateBots.find((b) => b.id === input.botId);
    if (!bot) return { applied: false, bountyDelta: 0, newBounty: 0 };

    // Peaceful / merchant bots do not incur aggressive Marina-harm bounty penalties
    if (input.personality === 'mercader') {
      return { applied: false, bountyDelta: 0, newBounty: bot.bounty };
    }

    let delta = 0;
    let incidentText: string | undefined;
    let article: NewsArticle | undefined;
    const day = Math.max(1, input.day || state.dayCount || 1);
    const targetName = input.targetLabel || 'sector naval';

    if (input.action === 'hit_marine' || input.action === 'kill_marine') {
      const base = getMarinaEnemyBountyBase(input.enemyKind);
      if (base <= 0) {
        return { applied: false, bountyDelta: 0, newBounty: bot.bounty };
      }
      delta = input.action === 'kill_marine' ? base : Math.max(120_000, Math.round(base * 0.08));
      if (input.action === 'kill_marine') {
        bot.power = Math.min(120, bot.power + (base >= 8_000_000 ? 1.1 : 0.65));
        incidentText = `⚓ ${bot.name} abatió fuerzas de La Marina (${input.enemyKind}) [+${(delta / 1_000_000).toFixed(1)}M B]`;
      }
    } else if (input.action === 'raid_checkpoint') {
      delta = input.destroyed ? 4_500_000 : 350_000;
      if (input.destroyed) {
        bot.power = Math.min(120, bot.power + 0.8);
        incidentText = `🔥 ${bot.name} arrasó un Puesto de Control de La Marina en ${targetName}`;
      }
    } else if (input.action === 'raid_hq') {
      delta = input.destroyed ? 15_000_000 : 850_000;
      if (input.destroyed) {
        bot.power = Math.min(120, bot.power + 1.6);
        incidentText = `🏛️ ${bot.name} demolió un Cuartel General de La Marina en ${targetName}`;
        article = {
          id: `news_bot_mhq_${bot.id}_${day}_${Date.now().toString(36).slice(-4)}`,
          category: 'RECOMPENSA',
          headline: `⚓ ¡ALERTA! ${bot.name} ataca un Cuartel de La Marina en ${targetName}`,
          body: `Por decisión propia en alta mar, ${bot.name} asaltó instalaciones navales en ${targetName}. El Gobierno Mundial elevó su recompensa en +${(delta / 1_000_000).toFixed(0)}M Berries.`,
          day,
          isPublic: true,
        };
      }
    } else if (input.action === 'pillage_marina_island') {
      delta = 3_200_000;
      incidentText = `🏴‍☠️ ${bot.name} saqueó territorio bajo bandera de La Marina (${targetName})`;
    }

    if (delta <= 0) {
      return { applied: false, bountyDelta: 0, newBounty: bot.bounty };
    }

    bot.bounty = Math.min(10_000_000_000, Math.max(0, Math.round(bot.bounty + delta)));
    if (incidentText) {
      bot.statusLabel = `Buscado por La Marina · ${targetName}`;
      if (!fd.botAlliancesLog.includes(incidentText)) {
        fd.botAlliancesLog = [incidentText, ...fd.botAlliancesLog].slice(0, 6);
      }
    }

    return {
      applied: true,
      bountyDelta: delta,
      newBounty: bot.bounty,
      incidentText,
      article,
    };
  });
}



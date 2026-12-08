import { resolveApiUrl } from './netUtils';
import type {
  AcquaintanceState,
  AnimalKind,
  CropDef,
  KingdomDef,
  NewsArticle,
  PersistentState,
  PirateBounty,
  RivalClanState,
  RomanceCandidateDef,
  TechPieceDef,
  TitleDef,
  WeatherType,
} from './types';

export function getShipClassName(raftLevel: number, warshipNuclearShield = false): string {
  if (raftLevel >= 7 && warshipNuclearShield) return 'Buque de Guerra Nuclear Blindado';
  if (raftLevel >= 7) return 'Buque de Guerra Nuclear';
  if (raftLevel >= 6) return 'Navío de Línea';
  if (raftLevel >= 5) return 'Fragata Blindada';
  if (raftLevel >= 4) return 'Bergantín Explorador';
  if (raftLevel >= 3) return 'Goleta Corsaria';
  if (raftLevel >= 2) return 'Balandra Armada';
  return 'Balsa de Náufrago';
}

export interface SeaRankInfo {
  label: 'Rey Pirata' | 'Emperador del Mar' | 'Guerrero del Mar' | 'Supernova' | 'Pirata Novato';
  shortLabel: string;
  color: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  icon: string;
}

export function getSeaRankInfo(rank: number | null | undefined): SeaRankInfo {
  if (rank === 1) {
    return {
      label: 'Rey Pirata',
      shortLabel: 'Rey Pirata',
      color: '#fde047',
      bgClass: 'bg-amber-400/20',
      borderClass: 'border-amber-300/75',
      textClass: 'text-amber-200',
      icon: '👑',
    };
  }
  if (typeof rank === 'number' && rank >= 2 && rank <= 5) {
    return {
      label: 'Emperador del Mar',
      shortLabel: 'Emperador',
      color: '#f43f5e',
      bgClass: 'bg-rose-500/20',
      borderClass: 'border-rose-400/70',
      textClass: 'text-rose-200',
      icon: '🔱',
    };
  }
  if (typeof rank === 'number' && rank >= 6 && rank <= 12) {
    return {
      label: 'Guerrero del Mar',
      shortLabel: 'Guerrero del Mar',
      color: '#818cf8',
      bgClass: 'bg-indigo-500/20',
      borderClass: 'border-indigo-400/70',
      textClass: 'text-indigo-200',
      icon: '⚔️',
    };
  }
  if (typeof rank === 'number' && rank >= 13 && rank <= 22) {
    return {
      label: 'Supernova',
      shortLabel: 'Supernova',
      color: '#c084fc',
      bgClass: 'bg-purple-500/20',
      borderClass: 'border-purple-400/65',
      textClass: 'text-purple-200',
      icon: '🌟',
    };
  }
  return {
    label: 'Pirata Novato',
    shortLabel: 'Novato',
    color: '#38bdf8',
    bgClass: 'bg-sky-500/20',
    borderClass: 'border-sky-400/60',
    textClass: 'text-sky-200',
    icon: '🏴‍☠️',
  };
}

export const COUNTRY_OPTIONS: Array<{ code: string; name: string }> = [
  { code: 'CO', name: 'Colombia' },
  { code: 'MX', name: 'México' },
  { code: 'ES', name: 'España' },
  { code: 'AR', name: 'Argentina' },
  { code: 'CL', name: 'Chile' },
  { code: 'PE', name: 'Perú' },
  { code: 'VE', name: 'Venezuela' },
  { code: 'EC', name: 'Ecuador' },
  { code: 'US', name: 'Estados Unidos' },
  { code: 'BR', name: 'Brasil' },
  { code: 'JP', name: 'Japón' },
  { code: 'INT', name: 'Siete Mares' },
];

export const INITIAL_PIRATE_BOUNTIES: PirateBounty[] = [
  {
    id: 'bounty_vane',
    name: 'Vane "Diente de Tiburón"',
    epithet: 'Saqueador de Arrecifes',
    dangerLevel: 2,
    rewardOro: 12,
    rewardFame: 140,
    bountyValue: 22000000,
    description: 'Asalta barcos mercantes con su flotilla en los arrecifes del este.',
    claimed: false,
    active: false,
  },
  {
    id: 'bounty_calico',
    name: 'Calico "La Viuda"',
    epithet: 'Corsaria del Humo',
    dangerLevel: 3,
    rewardOro: 16,
    rewardFame: 190,
    bountyValue: 48000000,
    description: 'Navega con tripulación de abordaje oculta entre bancos de niebla.',
    claimed: false,
    active: false,
  },
  {
    id: 'bounty_barbarroja',
    name: 'Capitán Barbarroja',
    epithet: 'Martillo Escarlata',
    dangerLevel: 4,
    rewardOro: 22,
    rewardFame: 260,
    bountyValue: 95000000,
    description: 'Comandante de flotillas rojas escoltado por artilleros de élite.',
    claimed: false,
    active: false,
  },
  {
    id: 'bounty_malak',
    name: 'Malak "Barba de Hierro"',
    epithet: 'Señor de la Hermandad',
    dangerLevel: 5,
    rewardOro: 30,
    rewardFame: 380,
    bountyValue: 185000000,
    description: 'Temido jefe pirata blindado. Siempre viaja rodeado de 4 corsarios.',
    claimed: false,
    active: false,
  },
  {
    id: 'bounty_kuro',
    name: 'Kuro "Sombra Abisal"',
    epithet: 'Rey de Aguas Peligrosas',
    dangerLevel: 6,
    rewardOro: 44,
    rewardFame: 560,
    bountyValue: 360000000,
    description: 'Navega en aguas profundas junto a hackers corsarios y Reyes del Mar.',
    claimed: false,
    active: false,
  },
];

export const WORLD_GOV_DECREES: string[] = [
  'Decreto I: Aguas Libres — La Marina aún no emite orden de captura sobre ti',
  'Decreto II: Patrullas de La Marina autorizadas a interceptar piratas emergentes',
  'Decreto III: Alerta de Vicealmirante y Almirante sobre capitanes de alta recompensa',
  'Decreto IV: Estado de Almirantazgo Máximo — El Gobierno Mundial despliega Agentes Élite',
];

export function getMarineWantedLevel(state: PersistentState): {
  stars: 0 | 1 | 2 | 3 | 4 | 5;
  label: string;
  rankLabel: string;
  color: string;
  threat: number;
  pursuitActive: boolean;
  agentsActive: boolean;
  highestMarineKind:
    | 'marine_patrol'
    | 'marine_captain'
    | 'marine_vice_admiral'
    | 'marine_admiral'
    | 'marine_fleet_admiral';
} {
  const baseThreat = typeof state.marineThreat === 'number' ? state.marineThreat : 10;
  const bountyScore = Math.floor((state.bounty || 0) / 18000000);
  const pillageScore = (state.stats?.villagesPillaged || 0) * 14;
  const threat = Math.max(0, Math.min(100, Math.round(baseThreat + bountyScore * 6 + pillageScore * 0.4)));
  const bounty = state.bounty || 0;

  if (bounty >= 220000000 || threat >= 92) {
    return {
      stars: 5,
      label: 'Límite Almirantazgo · Gobierno Mundial',
      rankLabel: 'Gobierno Mundial',
      color: '#f43f5e',
      threat,
      pursuitActive: true,
      agentsActive: true,
      highestMarineKind: 'marine_fleet_admiral',
    };
  }
  if (bounty >= 155000000 || threat >= 80) {
    return {
      stars: 4,
      label: 'Almirante de Flota en Persecución',
      rankLabel: 'Almirante de Flota',
      color: '#fb7185',
      threat,
      pursuitActive: true,
      agentsActive: false,
      highestMarineKind: 'marine_fleet_admiral',
    };
  }
  if (bounty >= 85000000 || threat >= 64) {
    return {
      stars: 3,
      label: 'Persecución de Almirante',
      rankLabel: 'Almirante',
      color: '#fb923c',
      threat,
      pursuitActive: true,
      agentsActive: false,
      highestMarineKind: 'marine_admiral',
    };
  }
  if (bounty >= 38000000 || threat >= 42) {
    return {
      stars: 2,
      label: 'Cacería de Vicealmirante',
      rankLabel: 'Vicealmirante',
      color: '#facc15',
      threat,
      pursuitActive: true,
      agentsActive: false,
      highestMarineKind: 'marine_vice_admiral',
    };
  }
  if (bounty >= 12000000 || threat >= 22) {
    return {
      stars: 1,
      label: 'Patrulla de Capitán Naval',
      rankLabel: 'Capitán',
      color: '#38bdf8',
      threat,
      pursuitActive: true,
      agentsActive: false,
      highestMarineKind: 'marine_captain',
    };
  }
  return {
    stars: 0,
    label: 'Sin Persecución Naval',
    rankLabel: 'Fuera de Radar',
    color: '#94a3b8',
    threat,
    pursuitActive: false,
    agentsActive: false,
    highestMarineKind: 'marine_patrol',
  };
}

export function generateDailyNewsArticles(
  state: PersistentState,
  weather: WeatherType,
  day: number,
  activeCultures: string[] = []
): NewsArticle[] {
  const playerTag = state.clan.founded ? `[${state.clan.tag}] ` : '';
  const playerName = state.playerProfile.name || 'Lufro D. Marea';
  const warKingdom = state.kingdoms.find((k) => k.atWar);
  const conqueredKingdom = state.kingdoms.find((k) => k.conquered);
  const activeBounty = state.pirateBounties.find((b) => !b.claimed);
  const swallowedCount = state.swallowedIslands?.length || 0;
  const discoveredMyst = state.discoveredMysteries?.length || 0;
  const recentLogs = Array.isArray(state.recentEventsLog) ? state.recentEventsLog : [];
  const wanted = getMarineWantedLevel(state);
  const decree = state.worldGovDecree || WORLD_GOV_DECREES[day % WORLD_GOV_DECREES.length];
  const cultureFocus =
    activeCultures.length > 0
      ? activeCultures[day % activeCultures.length]
      : 'Polinesia Maorí, Nórdica Skjald y Mexica Tenochca';

  const latestCombatLog = recentLogs.find((e) => e.kind === 'combat' || e.kind === 'boss' || e.kind === 'marina');
  const latestExploreLog = recentLogs.find((e) => e.kind === 'explore' || e.kind === 'mystery' || e.kind === 'mission');
  const latestForgeLog = recentLogs.find((e) => e.kind === 'forge');

  const portadaHeadline = conqueredKingdom
    ? `🔥 ¡EXTRA! ¡CAÍDA DE UN REINO! ${playerTag}${playerName} conquista ${conqueredKingdom.id.toUpperCase()} frente a La Marina`
    : warKingdom
      ? `⚔️ ¡GUERRA TOTAL EN LOS MARES! ${playerName} desafía a ${warKingdom.id.toUpperCase()} y altera las rutas`
      : latestCombatLog
        ? `📰 ¡ÚLTIMA HORA! ${latestCombatLog.text}`
        : state.raft.level >= 7
          ? `☢️ ¡BUQUE NUCLEAR AVISTADO! El Gobierno Mundial vigila los movimientos de ${playerName}`
          : state.bounty > 0
            ? `📰 ¡BOLETÍN DEL DÍA ${day}! ${playerTag}${playerName} surca One Pice (${state.bounty.toLocaleString()} B)`
            : `📰 ¡BOLETÍN DEL DÍA ${day}! ${playerTag}${playerName} navega libremente por One Pice`;

  const recentSummaryText =
    recentLogs.length > 0
      ? `Bitácora verificada: ${recentLogs
          .slice(0, 2)
          .map((x) => x.text)
          .join(' · ')}.`
      : `Registro naval: ${state.stats.banditKills} enemigos batidos, ${state.stats.islandsVisited} islas cartografiadas y ${state.ownedWeapons.length} armas en armería.`;

  const portadaBody = conqueredKingdom
    ? `Con la caída de ${conqueredKingdom.id.toUpperCase()}, el navío "${getShipClassName(state.raft.level, state.warshipNuclearShield)}" obliga al Gobierno Mundial a reescribir sus cartas náuticas. ${recentSummaryText}`
    : `${recentSummaryText} Estado ante La Marina: ${wanted.label} (${wanted.stars}★).`;

  const govHeadline = wanted.agentsActive
    ? `🏛️ ¡GOBIERNO MUNDIAL ACTIVA AGENTES ÉLITE CONTRA ${playerName.toUpperCase()}!`
    : wanted.pursuitActive
      ? `⚓ ¡LA MARINA DESPLIEGA ${wanted.rankLabel.toUpperCase()}! ${decree.split(':')[0]}`
      : `🌊 ¡MARES EN MOVIMIENTO! Piratas y Reyes del Mar dominan el cuadrante`;

  const govBody = wanted.agentsActive
    ? `${decree}. Tras superar el techo del Almirantazgo, agentes del Gobierno Mundial rastrean tu ${getShipClassName(state.raft.level, state.warshipNuclearShield)} por todo el océano.`
    : wanted.pursuitActive
      ? `${decree}. Escuadrones liderados por rango ${wanted.rankLabel} vigilan las rutas buscando interceptar tu navío.`
      : `Al comienzo de tu travesía ni La Marina ni el Gobierno Mundial te persiguen; solo piratas y Reyes del Mar acechan las rutas abiertas.`;

  const weatherNews: Record<WeatherType, string> = {
    despejado:
      'Visibilidad despejada: patrullas de La Marina inspeccionan veleros en altamar.',
    brisa:
      'Vientos alisios favorecen el comercio entre colonias libres y el despliegue rápido de fragatas.',
    lluvia:
      'Lluvia constante nutre los cultivos isleños mientras reduce el alcance de bengalas corsarias.',
    tormenta:
      '⚡ ¡TORMENTA DEL NUEVO MUNDO! Rayos castigan cubiertas sin blindaje y agitan las aguas abisales.',
    niebla:
      '🌫️ ¡NIEBLA ESPESA! Contrabandistas y agentes del Gobierno maniobran fuera del radar.',
    oleaje:
      '🌊 ¡MAREJADA ALTA! Olas gigantes ponen a prueba cascos y fortificaciones costeras.',
  };

  const revOps = state.revolutionaryOps || {
    liberatedIslands: 0,
    activeFrontName: 'Costa de la Alborada',
    momentum: 22,
    lastSimDay: day,
    commanderTitle: 'Dragón D. Marea · Comandante Supremo del Alba Libre',
  };

  const articles: NewsArticle[] = [
    {
      id: `news_${day}_1`,
      category: 'PORTADA',
      headline: portadaHeadline,
      body: portadaBody,
      day,
    },
    {
      id: `news_${day}_2`,
      category: 'MUNDO',
      headline: govHeadline,
      body: govBody,
      day,
    },
    {
      id: `news_${day}_3`,
      category: 'CRÓNICA',
      headline:
        revOps.liberatedIslands > 0
          ? `✊ ¡ALBA LIBRE AVANZA! ${revOps.liberatedIslands} isla(s) liberada(s) bajo Dragón D. Marea`
          : latestExploreLog
            ? `🧭 ¡CRÓNICA DE EXPEDICIÓN! ${latestExploreLog.text}`
            : `🌍 Culturas de ${cultureFocus} fortalecen sus asentamientos`,
      body:
        revOps.liberatedIslands > 0
          ? `Reporteros de campo confirman que el Ejército del Alba Libre opera en ${revOps.activeFrontName} enfrentando guarniciones de La Marina sin hostigar a navegantes libres.`
          : latestForgeLog
            ? `En los talleres del archipiélago destacó un hito reciente: ${latestForgeLog.text}. Mientras tanto, ${discoveredMyst}/8 misterios antiguos han sido descifrados.`
            : `Exploradores registran ${state.stats.islandsVisited} islas visitadas y ${discoveredMyst}/8 misterios antiguos desvelados en One Pice.`,
      day,
    },
    {
      id: `news_${day}_4`,
      category: 'RECOMPENSA',
      headline: activeBounty
        ? `💰 ¡CARTEL DEL DÍA! ${activeBounty.name} — ${activeBounty.bountyValue.toLocaleString()} B`
        : '👑 ¡TODOS LOS CARTELES HISTÓRICOS CAÍDOS! Recompensas sobre Súper Novas',
      body: `${
        activeBounty
          ? `${activeBounty.description} La Marina ofrece +${activeBounty.rewardOro} Oro y +${activeBounty.rewardFame} Fama.`
          : state.bounty > 0
            ? `El Gobierno Mundial apunta directamente a ${playerName}: ${state.bounty.toLocaleString()} B.`
            : `${playerName} aún navega sin cartel criminal activo ante el Gobierno Mundial.`
      }${
        state.pressMeta?.postSaltoUnlocked || (state.bounty || 0) >= 220_000_000
          ? ` Además, el Consorcio Cruzado eleva su contracartel a Nv.${state.crossGuildBountyLevel || 1}.`
          : ' Las gaviotas mensajeras de El Correo del Horizonte actualizan los carteles cada amanecer.'
      }`,
      day,
    },
    {
      id: `news_${day}_5`,
      category: 'PELIGRO',
      headline:
        swallowedCount > 0
          ? `🐋 ¡ALERTA ABISMAL! ${swallowedCount} islas devoradas · Barcos de rescate activos`
          : '📸 Fotógrafos y Cazarrecompensas reportan actividad en Niebla Maldita',
      body:
        swallowedCount > 0
          ? `Operativos de rescate evacuan supervivientes hacia islas seguras mientras los Reyes del Mar Viejos patrullan las fosas profundas.`
          : `Reporteros navales cubren choques entre La Marina, el Consorcio Cruzado y monstruos en sectores de Niebla Maldita y Glaciares.`,
      day,
    },
    {
      id: `news_${day}_6`,
      category: 'CLIMA',
      headline: `⛈️ Parte de Navegación · Día ${day}: ${weather.toUpperCase()}`,
      body: weatherNews[weather],
      day,
    },
  ];

  return articles;
}

const REV_FRONTS = [
  'Costa de la Alborada',
  'Estrecho del Viento Verde',
  'Isla Baluarte Gris',
  'Archipiélago Libre del Sur',
  'Puerto Rebelde Lulusia',
];

/**
 * Off-camera world simulation: Ejército del Alba Libre (Dragón D. Marea), Consorcio Cruzado,
 * Marina clashes and Field Reporters generating world news even when the player is far away.
 */
export function simulateBackgroundWorldFactions(
  state: PersistentState,
  _weather: WeatherType
): { eventMessage?: string } {
  if (!state.revolutionaryOps) {
    state.revolutionaryOps = {
      liberatedIslands: 0,
      activeFrontName: REV_FRONTS[0],
      momentum: 22,
      lastSimDay: state.dayCount,
      commanderTitle: 'Dragón D. Marea · Comandante Supremo del Alba Libre',
    };
  }
  const rev = state.revolutionaryOps;
  if (state.dayCount <= rev.lastSimDay) return {};

  rev.lastSimDay = state.dayCount;
  rev.momentum = Math.min(100, rev.momentum + 14 + Math.floor(Math.random() * 14));
  state.crossGuildBountyLevel = Math.min(
    10,
    Math.max(state.crossGuildBountyLevel || 1, 1 + Math.floor((state.bounty || 0) / 45000000))
  );

  if (rev.momentum >= 58) {
    rev.momentum = 20;
    rev.liberatedIslands += 1;
    rev.activeFrontName = REV_FRONTS[rev.liberatedIslands % REV_FRONTS.length];
    return {
      eventMessage: `✊ El Ejército del Alba Libre (Dragón D. Marea) liberó una guarnición en ${rev.activeFrontName}!`,
    };
  }

  if (state.dayCount % 3 === 0) {
    return {
      eventMessage: `📸 Reportero de Campo: el Consorcio Cruzado subió contracarteles a Nv.${state.crossGuildBountyLevel} contra La Marina.`,
    };
  }
  return {};
}

const VALID_NEWS_CATEGORIES = new Set<NewsArticle['category']>([
  'PORTADA',
  'MUNDO',
  'RECOMPENSA',
  'CLIMA',
  'ECONOMÍA',
  'CRÓNICA',
  'PELIGRO',
  'GUERRA',
  'ALBA LIBRE',
  'FILTRACIÓN',
  'DISTURBIO',
]);

function parseNewspaperPayloadText(
  rawText: string
): { aiSummary?: string; articles?: Array<{ category?: string; headline?: string; body?: string }> } | null {
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.startsWith('<')) return null;
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const objStart = cleaned.indexOf('{');
    const objEnd = cleaned.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(cleaned.slice(objStart, objEnd + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function mapRawArticles(
  rawList: Array<{ category?: string; headline?: string; body?: string }> | undefined,
  day: number
): NewsArticle[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((a) => Boolean(a?.headline && a?.body))
    .slice(0, 8)
    .map((a, idx) => {
      const upper = String(a.category || 'MUNDO').toUpperCase() as NewsArticle['category'];
      const category = VALID_NEWS_CATEGORIES.has(upper) ? upper : 'MUNDO';
      return {
        id: `ai_news_${day}_${Date.now()}_${idx}`,
        category,
        headline: String(a.headline).trim(),
        body: String(a.body).trim(),
        day,
        viaAi: true,
      };
    });
}

export async function requestAiNewspaperArticles(
  state: PersistentState,
  weather: WeatherType,
  day: number,
  activeCultures: string[]
): Promise<{
  ok: boolean;
  articles?: NewsArticle[];
  aiSummary?: string;
  error?: string;
}> {
  const recentEvents = (state.recentEventsLog || []).slice(0, 12).map((ev) => ({
    day: ev.day,
    kind: ev.kind,
    text: ev.text,
  }));
  const activeBounty = state.pirateBounties.find((b) => !b.claimed);
  const wanted = getMarineWantedLevel(state);
  const completedMissionsCount = (state.storyMissions || []).filter((m) => m.status === 'completed').length;
  const shipClass = getShipClassName(state.raft.level, state.warshipNuclearShield);
  const warActive = state.kingdoms.some((k) => k.atWar);
  const swallowedCount = state.swallowedIslands?.length || 0;
  const discoveredMysteriesCount = state.discoveredMysteries?.length || 0;
  const decree = state.worldGovDecree || WORLD_GOV_DECREES[day % WORLD_GOV_DECREES.length];

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 24000);
  try {
    const res = await fetch(resolveApiUrl('/api/ai/newspaper'), {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        day,
        playerName: state.playerProfile.name,
        difficulty: state.difficulty,
        shipClass,
        bounty: state.bounty,
        kills: state.stats.kills,
        islandsVisited: state.stats.islandsVisited,
        weather,
        warActive,
        swallowedCount,
        cultures: activeCultures,
        activeBountyName: activeBounty ? `${activeBounty.name} (${activeBounty.bountyValue.toLocaleString()} B)` : '',
        worldEvents: recentEvents,
        recentEvents: recentEvents.map((ev) => `Día ${ev.day}: ${ev.text}`),
        marineThreat: wanted.threat,
        marineLabel: wanted.label,
        worldGovDecree: decree,
        ownedWeaponsCount: state.ownedWeapons?.length || 0,
        completedMissionsCount,
        discoveredMysteriesCount,
      }),
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const rawBody = await res.text();
    const trimmedBody = rawBody.trim();
    if (trimmedBody.startsWith('<') || (!contentType.includes('application/json') && !trimmedBody.startsWith('{'))) {
      return {
        ok: false,
        error: 'Edición dinámica local actualizada con los eventos recientes.',
      };
    }
    const parsedEnvelope = parseNewspaperPayloadText(trimmedBody) as {
      ok?: boolean;
      error?: string;
      data?: { aiSummary?: string; articles?: Array<{ category?: string; headline?: string; body?: string }> };
    } | null;
    if (!res.ok || !parsedEnvelope?.ok || !parsedEnvelope?.data) {
      return {
        ok: false,
        error: parsedEnvelope?.error || 'Edición dinámica local sincronizada.',
      };
    }
    const mapped = mapRawArticles(parsedEnvelope.data.articles, day);
    if (mapped.length === 0) {
      return { ok: false, error: 'La IA devolvió una edición vacía.' };
    }
    return {
      ok: true,
      articles: mapped,
      aiSummary:
        typeof parsedEnvelope.data.aiSummary === 'string'
          ? parsedEnvelope.data.aiSummary
          : undefined,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      error: isAbort
        ? 'La redacción IA tardó demasiado en responder.'
        : err instanceof Error
          ? err.message
          : 'No se pudo conectar con la redacción IA.',
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export const CROPS_CATALOG: CropDef[] = [
  {
    id: 'algas',
    name: 'Alga Nutritiva',
    growSeconds: 18,
    yieldVeg: 2,
    yieldBonusKey: 'agu',
    yieldBonusAmount: 1,
    seedCost: { mad: 1, agu: 1 },
    color: '#22c55e',
    description: 'Crece rápido en balsas o costas; aporta Cultivos y Agua dulce.',
  },
  {
    id: 'maiz_mar',
    name: 'Maíz de Marea',
    growSeconds: 26,
    yieldVeg: 3,
    seedCost: { mad: 2, agu: 1 },
    color: '#facc15',
    description: 'Cereal resistente a la salinidad; gran rendimiento pasivo de comida.',
  },
  {
    id: 'tomate_coral',
    name: 'Tomate Coralino',
    growSeconds: 32,
    yieldVeg: 3,
    yieldBonusKey: 'gui',
    yieldBonusAmount: 1,
    seedCost: { veg: 1, agu: 2 },
    color: '#ef4444',
    description: 'Fruto jugoso comestible que también produce Guiso listo.',
  },
  {
    id: 'calabaza_sal',
    name: 'Calabaza Abisal',
    growSeconds: 42,
    yieldVeg: 5,
    yieldBonusKey: 'oro',
    yieldBonusAmount: 1,
    seedCost: { veg: 2, agu: 2, car: 1 },
    color: '#f97316',
    description: 'Planta gigante muy nutritiva y cotizada por mercaderes.',
  },
];

export const ANIMAL_RANCH_INFO: Record<
  AnimalKind,
  { interval: number; yieldKey: 'pez' | 'veg' | 'gui'; yieldAmt: number; bonusOroChance: number; role: string }
> = {
  chicken: { interval: 18, yieldKey: 'veg', yieldAmt: 1, bonusOroChance: 0.1, role: 'Pone huevos nutritivos' },
  pig: { interval: 22, yieldKey: 'pez', yieldAmt: 2, bonusOroChance: 0.15, role: 'Produce carne constante' },
  goat: { interval: 20, yieldKey: 'gui', yieldAmt: 1, bonusOroChance: 0.12, role: 'Da leche y queso de granja' },
  boar: { interval: 24, yieldKey: 'pez', yieldAmt: 3, bonusOroChance: 0.25, role: 'Salvaje domesticado: carne y trufas' },
  scorpion: { interval: 26, yieldKey: 'gui', yieldAmt: 1, bonusOroChance: 0.45, role: 'Extracto medicinal y defensa' },
  wolf: { interval: 24, yieldKey: 'pez', yieldAmt: 3, bonusOroChance: 0.2, role: 'Cazador fiel que trae presas' },
  jaguar: { interval: 23, yieldKey: 'pez', yieldAmt: 3, bonusOroChance: 0.35, role: 'Depredador ágil que caza presas raras' },
  salamander: { interval: 25, yieldKey: 'gui', yieldAmt: 2, bonusOroChance: 0.4, role: 'Escamas térmicas y extracto ígneo' },
  frost_bear: { interval: 28, yieldKey: 'pez', yieldAmt: 4, bonusOroChance: 0.3, role: 'Guardián glacial de carne abundante' },
  sand_drake: { interval: 26, yieldKey: 'gui', yieldAmt: 2, bonusOroChance: 0.48, role: 'Reptil de duna que exhuma gemas y oro' },
  abyss_stalker: { interval: 27, yieldKey: 'gui', yieldAmt: 2, bonusOroChance: 0.52, role: 'Especie abisal bioluminiscente rara' },
  celestial_stag: { interval: 21, yieldKey: 'veg', yieldAmt: 3, bonusOroChance: 0.65, role: 'Ciervo sacro que bendice cosechas y oro' },
};

export const TECH_PIECES_CATALOG: TechPieceDef[] = [
  {
    id: 'tech_radar',
    name: 'Radar de Peligros y Botín',
    description: 'Módulo electrónico que amplía tu minimapa y detecta tesoros y Reyes del Mar.',
    bonusText: '+25% alcance de minimapa · +20% botín raro',
    cost: { tec: 3, hie: 4, car: 3 },
  },
  {
    id: 'tech_escudo',
    name: 'Escudo Deflector de Casco',
    description: 'Proyector de ondas que protege tu balsa o buque contra monstruos grandes y Reyes del Mar.',
    bonusText: '-40% daño al casco del navío',
    cost: { tec: 4, hie: 6, tit: 2 },
  },
  {
    id: 'tech_ionico',
    name: 'Propulsor Iónico Naval',
    description: 'Turbina tecnológica alimentada por cristales y carbón comprimido.',
    bonusText: '+30% velocidad de navegación',
    cost: { tec: 5, car: 6, cri: 1 },
  },
  {
    id: 'tech_nanorep',
    name: 'Módulo de Nano-Reparación',
    description: 'Drones diminutos que sueldan grietas de la cubierta automáticamente.',
    bonusText: 'Repara +2.5 HP/s del navío automáticamente',
    cost: { tec: 6, hie: 6, tit: 3, cri: 1 },
  },
];

export const RIVAL_CLANS_CATALOG: RivalClanState[] = [
  {
    id: 'clan_acero',
    name: 'Clan Marea de Acero',
    tag: 'MACE',
    color: '#94a3b8',
    power: 35,
    relation: 10,
    atWar: false,
    conquered: false,
    specialty: 'Blindaje naval e intercambio de hierro y carbón.',
  },
  {
    id: 'clan_trueno',
    name: 'Cofradía del Trueno',
    tag: 'TRN',
    color: '#38bdf8',
    power: 55,
    relation: -15,
    atWar: false,
    conquered: false,
    specialty: 'Torretas eléctricas, antenas de radio y piezas tecnológicas.',
  },
  {
    id: 'clan_ceniza',
    name: 'Hijos del Volcán',
    tag: 'VOLC',
    color: '#f97316',
    power: 75,
    relation: -35,
    atWar: false,
    conquered: false,
    specialty: 'Abordajes agresivos y pólvora pesada.',
  },
];

export const CLAN_PERKS_CATALOG = [
  {
    id: 'perk_oro',
    name: 'Tributo del Clan',
    desc: '+2 Oro extra al vencer flotas o guerras.',
    cost: { oro: 8, mad: 10 },
  },
  {
    id: 'perk_casco',
    name: 'Estandarte Blindado',
    desc: '+80 HP máximo para tu balsa o buque de guerra.',
    cost: { hie: 10, mad: 12 },
  },
  {
    id: 'perk_furia',
    name: 'Grito de Abordaje',
    desc: '+15% daño de tu tripulación y armas.',
    cost: { oro: 10, hie: 8, tec: 2 },
  },
];

export const TITLES_CATALOG: TitleDef[] = [
  {
    id: 'title_naufrago',
    name: 'Pirata Sin Barco',
    tier: 'raro',
    requirementText: 'Sobrevive 4 días, visita 4 islas y derrota 25 enemigos.',
    bonusText: '+6 HP máx.',
    hpBonus: 6,
  },
  {
    id: 'title_cartografo_alba',
    name: 'Cartógrafo de Mareas',
    tier: 'raro',
    requirementText: 'Descubre y pisa 10 islas distintas en tu Log Pose.',
    bonusText: '+2% vel. naval · +6 HP',
    raftSpeedBonus: 0.02,
    hpBonus: 6,
  },
  {
    id: 'title_cazador_carteles',
    name: 'Cazador de Carteles',
    tier: 'raro',
    requirementText: 'Cobra 3 recompensas de capitanes pirata buscados.',
    bonusText: '+2% daño a distancia · +8 HP',
    rangedBonus: 0.02,
    hpBonus: 8,
  },
  {
    id: 'title_forjador_armero',
    name: 'Aprendiz de la Forja Viva',
    tier: 'raro',
    requirementText: 'Reúne 12 armas distintas en tu arsenal.',
    bonusText: '+2% daño cuerpo a cuerpo · +8 HP',
    meleeBonus: 0.02,
    hpBonus: 8,
  },
  {
    id: 'title_sabio_monolitos',
    name: 'Lector de Piedras Antiguas',
    tier: 'raro',
    requirementText: 'Descifra al menos 6 Misterios o Monolitos del Siglo Vacío.',
    bonusText: '+10 HP · +2% daño total',
    hpBonus: 10,
    meleeBonus: 0.02,
    rangedBonus: 0.02,
  },
  {
    id: 'title_patriarca_mar',
    name: 'Patriarca de los Siete Mares',
    tier: 'raro',
    requirementText: 'Forma una familia de al menos 2 hijos tras sobrevivir 25 días y fundar Base Segura.',
    bonusText: '+10 HP · +3% velocidad naval',
    hpBonus: 10,
    raftSpeedBonus: 0.03,
  },
  {
    id: 'title_testigo_cenizas',
    name: 'Cronista de las Crónicas',
    tier: 'raro',
    requirementText: 'Completa al menos 10 misiones principales de Historia del Mundo.',
    bonusText: '+10 HP · +3% daño total',
    hpBonus: 10,
    meleeBonus: 0.03,
    rangedBonus: 0.03,
  },
  {
    id: 'title_capitan_guerra',
    name: 'Almirante del Buque Nuclear',
    tier: 'epico',
    requirementText: 'Evoluciona tu navío a Nivel 8+ con Escudo Nv.2.',
    bonusText: '+4% velocidad naval · +14 HP',
    raftSpeedBonus: 0.04,
    hpBonus: 14,
  },
  {
    id: 'title_azote_corsarios',
    name: 'Verdugo de la Hermandad Roja',
    tier: 'epico',
    requirementText: 'Derrota a 120 piratas, hackers y corsarios.',
    bonusText: '+4% daño cuerpo a cuerpo · +12 HP',
    meleeBonus: 0.04,
    hpBonus: 12,
  },
  {
    id: 'title_supernova_mar',
    name: 'Supernova de los Doscientos Millones',
    tier: 'epico',
    requirementText: 'Alcanza una recompensa de 200,000,000 B frente a La Marina.',
    bonusText: '+4% daño total · +14 HP',
    meleeBonus: 0.04,
    rangedBonus: 0.04,
    hpBonus: 14,
  },
  {
    id: 'title_coleccionista_reliquias',
    name: 'Custodio de Reliquias Antiguas',
    tier: 'epico',
    requirementText: 'Consigue 8 Reliquias del Mundo Antiguo.',
    bonusText: '+4% vel. naval · +14 HP',
    raftSpeedBonus: 0.04,
    hpBonus: 14,
  },
  {
    id: 'title_comandante_alba',
    name: 'Aliado del Ejército del Alba',
    tier: 'epico',
    requirementText: 'Recluta 8 tripulantes legendarios bajo tu bandera.',
    bonusText: '+4% daño total · +14 HP',
    meleeBonus: 0.04,
    rangedBonus: 0.04,
    hpBonus: 14,
  },
  {
    id: 'title_rompe_cuarteles',
    name: 'Azote de Cuarteles Navales',
    tier: 'epico',
    requirementText: 'Destruye 4 Cuarteles Generales de La Marina.',
    bonusText: '+5% daño total · +14 HP',
    meleeBonus: 0.05,
    rangedBonus: 0.05,
    hpBonus: 14,
  },
  {
    id: 'title_senor_clan',
    name: 'Patriarca de Gran Flota',
    tier: 'epico',
    requirementText: 'Funda un clan y mejóralo al Nivel 5.',
    bonusText: '+4% vel. naval · +4% daño melee · +12 HP',
    raftSpeedBonus: 0.04,
    meleeBonus: 0.04,
    hpBonus: 12,
  },
  {
    id: 'title_carpintero_water7',
    name: 'Artífice de Water Seven',
    tier: 'epico',
    requirementText: 'Completa la misión de Water Seven y recluta a Kiko Carpintero.',
    bonusText: '+4% daño melee · +14 HP · +4% vel. naval',
    meleeBonus: 0.04,
    hpBonus: 14,
    raftSpeedBonus: 0.04,
  },
  {
    id: 'title_musico_sombras',
    name: 'Alma de Canción Eterna',
    tier: 'epico',
    requirementText: 'Rescata a Broko en el Reino de Sombras y súmalo a tu tripulación.',
    bonusText: '+4% daño total · +12 HP',
    meleeBonus: 0.04,
    rangedBonus: 0.04,
    hpBonus: 12,
  },
  {
    id: 'title_mecenas_cenizas',
    name: 'Mecenas del Horizonte',
    tier: 'epico',
    requirementText: 'Exclusivo de Apoyo Bre-B (@3155552964) verificado.',
    bonusText: '+14 HP · +4% daño total · +4% vel. naval · Skins Doradas',
    hpBonus: 14,
    meleeBonus: 0.04,
    rangedBonus: 0.04,
    raftSpeedBonus: 0.04,
  },
  {
    id: 'title_aliado_revolucion',
    name: 'Viento del Alba Libre',
    tier: 'epico',
    requirementText: 'Completa la alianza con Sabo y alcanza 80%+ de impulso del Alba Libre.',
    bonusText: '+5% daño total · +16 HP · +4% vel. naval',
    meleeBonus: 0.05,
    rangedBonus: 0.05,
    hpBonus: 16,
    raftSpeedBonus: 0.04,
  },
  {
    id: 'title_conquistador_islas',
    name: 'Emperador Demencial de Reinos',
    tier: 'legendario',
    requirementText: 'Gana 6 Guerras de Flota y 3 Guerras de Islas.',
    bonusText: '+6% daño total · +20 HP',
    meleeBonus: 0.06,
    rangedBonus: 0.06,
    hpBonus: 20,
  },
  {
    id: 'title_matador_ancianos',
    name: 'Cazador de Reyes del Mar Viejos',
    tier: 'legendario',
    requirementText: 'Abate 2 Reyes del Mar Viejos colosales en aguas abisales.',
    bonusText: '+8% daño total · +26 HP · +5% vel.',
    meleeBonus: 0.08,
    rangedBonus: 0.08,
    hpBonus: 26,
    raftSpeedBonus: 0.05,
  },
  {
    id: 'title_forjador_celestial',
    name: 'Portador de la Forja Celestial',
    tier: 'legendario',
    requirementText: 'Forja 2 armas Celestiales/Divinas con Fragmentos Celestiales.',
    bonusText: '+7% daño total · +20 HP',
    meleeBonus: 0.07,
    rangedBonus: 0.07,
    hpBonus: 20,
  },
  {
    id: 'title_maestro_haki',
    name: 'Voluntad del Haki Supremo',
    tier: 'legendario',
    requirementText: 'Desbloquea el Haki y alcanza 15 niveles combinados entre sus ramas.',
    bonusText: '+7% daño total · +22 HP',
    meleeBonus: 0.07,
    rangedBonus: 0.07,
    hpBonus: 22,
  },
  {
    id: 'title_explorador_mitico',
    name: 'Descubridor de Islas Míticas',
    tier: 'legendario',
    requirementText: 'Desbloquea 6 Islas Míticas mediante misiones de historia.',
    bonusText: '+6% vel. naval · +6% daño total · +20 HP',
    raftSpeedBonus: 0.06,
    meleeBonus: 0.06,
    rangedBonus: 0.06,
    hpBonus: 20,
  },
  {
    id: 'title_centenario_mar',
    name: 'Inmortal del Centenario',
    tier: 'legendario',
    requirementText: 'Sobrevive hasta el Día 100 enfrentando los mares abisales.',
    bonusText: '+7% daño total · +26 HP · +6% vel. naval',
    meleeBonus: 0.07,
    rangedBonus: 0.07,
    hpBonus: 26,
    raftSpeedBonus: 0.06,
  },
  {
    id: 'title_leyenda_szs',
    name: 'Portador del Milagro SZS',
    tier: 'mitico',
    requirementText: 'Encuentra y posee una reliquia Rango SZS.',
    bonusText: '+9% daño total · +28 HP · +6% vel.',
    meleeBonus: 0.09,
    rangedBonus: 0.09,
    hpBonus: 28,
    raftSpeedBonus: 0.06,
  },
  {
    id: 'title_yonko_marea',
    name: 'Emperador del Horizonte Eterno',
    tier: 'mitico',
    requirementText: 'Supera 750,000,000 B de recompensa y alcanza el Nivel 25.',
    bonusText: '+10% daño total · +30 HP · +6% vel.',
    meleeBonus: 0.1,
    rangedBonus: 0.1,
    hpBonus: 30,
    raftSpeedBonus: 0.06,
  },
  {
    id: 'title_despertar_aegis',
    name: 'Heredero de Aegis Solis',
    tier: 'mitico',
    requirementText: 'Despierta el Arma Ancestral Aegis Solis y el Blindaje Nuclear.',
    bonusText: '+10% daño total · +34 HP · +7% vel. naval',
    meleeBonus: 0.1,
    rangedBonus: 0.1,
    hpBonus: 34,
    raftSpeedBonus: 0.07,
  },
  {
    id: 'title_rey_one_pice',
    name: 'Rey Pirata de One Pice',
    tier: 'mitico',
    requirementText: 'Completa todas las misiones principales de historia y alcanza el One Piece.',
    bonusText: '+12% daño total · +38 HP · +8% vel. naval',
    meleeBonus: 0.12,
    rangedBonus: 0.12,
    hpBonus: 38,
    raftSpeedBonus: 0.08,
  },
  {
    id: 'title_maestro_reliquias_15',
    name: 'Archivista del Siglo Vacío',
    tier: 'mitico',
    requirementText: 'Reúne 15 Reliquias del Mundo Antiguo en tu colección.',
    bonusText: '+9% daño total · +28 HP · +6% vel. naval',
    meleeBonus: 0.09,
    rangedBonus: 0.09,
    hpBonus: 28,
    raftSpeedBonus: 0.06,
  },
];

export const TITLE_MAP: Record<string, TitleDef> = Object.fromEntries(
  TITLES_CATALOG.map((t) => [t.id, t])
);

export const KINGDOMS_CATALOG: KingdomDef[] = [
  {
    id: 'coralia',
    name: 'Reino de Coralía',
    ruler: 'Reina Marisol III',
    specialty: 'Pescado, Granja y Comercio Pacífico',
    color: '#38bdf8',
    description: 'Reino vasallo que rinde tributo celestial al Gobierno Mundial, aunque sus puertos negocian con navegantes libres.',
  },
  {
    id: 'hierro',
    name: 'Liga de Hierro',
    ruler: 'Maestre Tuerca',
    specialty: 'Hierro, Carbón y Piezas Tech',
    color: '#94a3b8',
    description: 'Astilleros mineros subordinados al Gobierno Mundial bajo vigilancia naval; defienden sus reservas con rigor.',
  },
  {
    id: 'dorado',
    name: 'Principado del Sol Dorado',
    ruler: 'Príncipe Aurelio',
    specialty: 'Oro, Desiertos y Reliquias',
    color: '#fbbf24',
    description: 'Principado tributario del Gobierno Mundial cuyos mercaderes y tabernas mueven oro por todo el océano.',
  },
  {
    id: 'escarlata',
    name: 'Hermandad Escarlata',
    ruler: 'Gran Corsario Malak',
    specialty: 'Abordajes, Pólvora y Guerra de Islas',
    color: '#fb7185',
    description: 'Corsarios agresivos que abordan barcos desprevenidos.',
  },
  {
    id: 'marina',
    name: 'La Marina Naval',
    ruler: 'Almirante de Flota Vaelen',
    specialty: 'Patrullas, Puestos de Control y Caza de Piratas',
    color: '#60a5fa',
    description:
      'Brazo armado del orden marítimo. Vigila costas, levanta puestos de control y persigue capitanes con cartel activo.',
  },
  {
    id: 'gobierno_mundial',
    name: 'El Gobierno Mundial',
    ruler: 'Consejo de los Cinco Mares',
    specialty: 'Decretos Supremos, Zonas Restringidas y Agentes Élite',
    color: '#e2e8f0',
    description:
      'Máxima autoridad planetaria. Dicta leyes marítimas globales, censura el Siglo Vacío y envía agentes élite cuando subes de amenaza.',
  },
  {
    id: 'ejercito_alba',
    name: 'Ejército del Alba Libre',
    ruler: 'Dragón D. Marea y Sabo (Hermano Jurado)',
    specialty: 'Liberación de Islas y Lucha Contra La Marina',
    color: '#34d399',
    description:
      'Fuerza revolucionaria aliada contigo: Dragón D. Marea y Sabo (hermano jurado de Lufro) liberan islas de La Marina sin hostigar a navegantes libres.',
  },
  {
    id: 'consorcio_cruzado',
    name: 'El Consorcio Cruzado',
    ruler: 'Triunvirato del Espadachín y el Payaso',
    specialty: 'Contracarteles de Marina y Ejecutores Mercenarios',
    color: '#fb7185',
    description:
      'Sindicato que puso recompensas sobre oficiales de La Marina. Envía ejecutores implacables cuando disputas sus rutas.',
  },
];

export const INITIAL_ACQUAINTANCES: AcquaintanceState[] = [
  {
    id: 'acq_dragon',
    name: 'Dragón D. Marea',
    role: 'Comandante Supremo · Ejército del Alba Libre',
    status: 'amigo',
    affinity: 50,
    bio: 'Padre del protagonista y líder revolucionario. Observa desde los vientos del este cómo su hijo sacude los mares.',
  },
  {
    id: 'acq_sabo',
    name: 'Sabo',
    role: 'Jefe de Estado Mayor · Hermano Jurado de Lufro',
    status: 'amigo',
    affinity: 65,
    bio: 'Hermano jurado de Lufro D. Marea y 2.º al mando del Ejército del Alba Libre. Protege a Lufro y combate al Gobierno Mundial desde las sombras.',
  },
  {
    id: 'acq_valeria',
    name: 'Valeria la Mercader',
    role: 'Comerciante Libre',
    status: 'amigo',
    affinity: 35,
    bio: 'Te respeta por sobrevivir al colapso. Regala suministros si comercias en aldeas.',
  },
  {
    id: 'acq_drake',
    name: 'Capitán Drake "El Tuerto"',
    role: 'Corsario Independiente',
    status: 'neutral',
    affinity: 0,
    bio: 'Respeta la fuerza naval. Puede hacerse tu amigo de copas o tu enemigo.',
  },
  {
    id: 'acq_malak',
    name: 'Malak "Barba de Hierro"',
    role: 'Señor de Isla Pirata',
    status: 'enemigo',
    affinity: -60,
    bio: 'Odia tu navío y sueña con abordar tu Buque de Guerra.',
  },
  {
    id: 'acq_aurelio',
    name: 'Príncipe Aurelio',
    role: 'Noble del Sol Dorado',
    status: 'neutral',
    affinity: 10,
    bio: 'Si respetas sus aldeas te colma de oro; si las saqueas pone precio a tu cabeza.',
  },
];

export const ROMANCE_CANDIDATES: RomanceCandidateDef[] = [
  {
    id: 'lucia',
    name: 'Lucía la Cantinera',
    role: 'Anfitriona de Puerto Coral',
    location: 'Aldeas de Coralía',
    personality: 'Ocurrente, valiente y experta preparando ron de coco.',
    color: '#f472b6',
    giftCost: { oro: 3, pez: 2 },
    quotes: [
      '¿Volviste entero, Capitán? ¡Te guardé el mejor pescado!',
      'Dicen que en tu buque de guerra hay más acción que en la taberna.',
    ],
  },
  {
    id: 'carmen',
    name: 'Corsaria Carmen',
    role: 'Navegante Rebelde',
    location: 'Muelles de la Liga',
    personality: 'Orgullosa, brava con el sable y romántica en secreto.',
    color: '#fb7185',
    giftCost: { oro: 4, hie: 3 },
    quotes: [
      'Tu puntería con el timón me tiene impresionada, Capitán.',
      'Si me invitas a saquear otro fuerte, digo que sí.',
    ],
  },
  {
    id: 'beatriz',
    name: 'Lady Beatriz',
    role: 'Cronista del Antiguo Mundo',
    location: 'Principado Dorado',
    personality: 'Elegante, bromista y coleccionista de reliquias y tecnología.',
    color: '#c084fc',
    giftCost: { oro: 5, tec: 1 },
    quotes: [
      'Eres más interesante que todos los nobles aburridos del principado.',
      'En el antiguo mundo escribían poemas; nosotros hacemos historia en el mar.',
    ],
  },
  {
    id: 'julian',
    name: 'Julián "Brisa Fuerte"',
    role: 'Maestro Velero',
    location: 'Astilleros del Sur',
    personality: 'Caballero de altamar, alegre y experto en nudos marineros.',
    color: '#38bdf8',
    giftCost: { oro: 3, mad: 5 },
    quotes: [
      'Ninguna tormenta me asusta si navego a tu lado.',
      'Ya cosí un velamen nuevo solo para verte sonreír.',
    ],
  },
];

export const CHILD_NAMES: string[] = [
  'Mateo',
  'Sofía',
  'Leo',
  'Valeria',
  'Iker',
  'Coral',
  'Bruno',
  'Alma',
];

export const CHILD_TRAITS: string[] = [
  'Ojo de Águila',
  'Corazón Valiente',
  'Manos de Carpintero',
  'Risa Contagiosa',
  'Alma de Corsario',
];

export const CHILD_QUOTES: string[] = [
  '¡Papá/Mamá, pesqué una bota pirata del tamaño de mi cabeza!',
  '¡Cuando crezca quiero mandar el Buque de Guerra Nuclear!',
  '¡El tío Franko casi incendia la vela otra vez, jeje!',
  '¡Hoy aprendí a hacer nudos marineros sin enredarme los dedos!',
];

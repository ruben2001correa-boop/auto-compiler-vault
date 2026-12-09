import { ensureFactionDirectorState, maybeCensorSensitiveArticle } from './factionDirector';
import { fetchJsonWithTimeout, resolveApiUrl } from './netUtils';
import { TtlLruCache, safeSubsystemRun } from './runtimeCache';
import { getMarineWantedLevel, getShipClassName, TITLE_MAP, WORLD_GOV_DECREES } from './socialAndKingdoms';
import type {
  BountyPosterQuirk,
  NewsArticle,
  NewspaperState,
  PersistentState,
  PressReputationSnapshot,
  TimelineArcId,
  TimelineStageId,
  WeatherType,
} from './types';

export interface TimelineResolution {
  stage: TimelineStageId;
  stageBadge: string;
  arcId: TimelineArcId;
  arcLabel: string;
  progressPercent: number;
  isTimeskipMoment: boolean;
  timeskipYearsLabel: string;
  completedCoreIds: string[];
  allowCrossGuild: boolean;
  allowWarlordAbolition: boolean;
  allowVoidCenturyLeaks: boolean;
}

export interface MerchantTradeAdjustment {
  factor: number;
  percentDelta: number;
  label: string;
  badgeColorClass: string;
  reason: string;
}

const CORE_PRE_SALTO_IDS = [
  'm0_desembarco',
  'm1_agua_guiso',
  'm2_piratas',
  'm3_leviatan',
  'm4_imperio',
  'm5_zombis',
  'm5b_broko_huesos',
  'm6_ruinas_marina',
  'm7_alianza_revolucionaria',
  'planos_aegis_solis',
  'despertar_aegis_solis',
  'codex_celestial_bell',
];

const ARC_LABELS: Record<TimelineArcId, string> = {
  mares_iniciales: 'Mares Iniciales y Ruta del Paraíso',
  reino_dunas: 'Reino de las Dunas · Crisis del Desierto',
  bastion_judicial: 'Bastión Judicial · Fortaleza del Gobierno',
  archipielago_niebla: 'Archipiélago de la Niebla · Buque Fantasma',
  archipielago_burbujas: 'Archipiélago de las Burbujas · Choque con la Nobleza',
  prision_guerra_cumbre: 'Prisión Abisal y Guerra de la Cumbre (Señal 3D2A)',
  salto_temporal: 'El Salto Temporal · 2 Años Después',
  reaparicion_banda: 'Reaparición de la Banda en el Nuevo Horizonte',
  reino_marionetas: 'Reino de las Marionetas · Red Clandestina',
  archipielago_dulce: 'Archipiélago Dulce · Dominio de Emperador',
  cumbre_reinos: 'Cumbre de los Reinos · Fin del Pacto Corsario',
  forja_siglo_vacio: 'País de la Forja · Consorcio Cruzado y Siglo Vacío',
};

const pressEditionCache = new TtlLruCache<string, NewspaperState>(24, 150_000);

function hasCompletedMission(state: PersistentState, id: string): boolean {
  return Boolean(state.storyMissions?.some((m) => m.id === id && m.status === 'completed'));
}

function hasStartedOrCompletedMission(state: PersistentState, id: string): boolean {
  return Boolean(state.storyMissions?.some((m) => m.id === id && m.status !== 'available'));
}

function hasSpecialIsland(state: PersistentState, id: string): boolean {
  return Boolean(state.unlockedSpecialIslands?.includes(id));
}

export function resolveTimelineState(
  state: PersistentState,
  mutateMeta = false
): TimelineResolution {
  const completedCoreIds = CORE_PRE_SALTO_IDS.filter((id) => hasCompletedMission(state, id));
  const day = Math.max(1, state.dayCount || 1);
  const bounty = Math.max(0, state.bounty || 0);
  const mysteries = state.discoveredMysteries?.length || 0;
  const unlockedCrew = (state.survivors || []).filter((s) => s.unlocked).length;
  const basesCleared = state.stats?.marineBasesCleared || 0;

  const prevMeta = state.pressMeta || {};
  const timeskipAlreadyTriggered = Boolean(prevMeta.timeskipTriggered);
  const timeskipDay = prevMeta.timeskipDay || 0;

  const crossedClimaxThreshold =
    hasCompletedMission(state, 'm7_alianza_revolucionaria') ||
    hasCompletedMission(state, 'despertar_aegis_solis') ||
    hasCompletedMission(state, 'codex_wano_forja') ||
    Boolean(state.ancientWeaponAwakened) ||
    completedCoreIds.length >= 6 ||
    (day >= 18 && (state.level || 1) >= 12) ||
    bounty >= 220_000_000;

  let stage: TimelineStageId = 'pre_salto';
  let isTimeskipMoment = false;

  if (timeskipAlreadyTriggered) {
    if (timeskipDay === day && !prevMeta.postSaltoUnlocked) {
      stage = 'salto_2_anos';
      isTimeskipMoment = true;
    } else if (timeskipDay === day && day <= 1) {
      stage = 'salto_2_anos';
      isTimeskipMoment = true;
    } else if (timeskipDay === day && prevMeta.lastStageId === 'salto_2_anos') {
      stage = 'salto_2_anos';
      isTimeskipMoment = true;
    } else {
      stage = 'post_salto';
    }
  } else if (crossedClimaxThreshold) {
    stage = 'salto_2_anos';
    isTimeskipMoment = true;
    if (mutateMeta) {
      state.pressMeta = {
        ...prevMeta,
        timeskipTriggered: true,
        timeskipDay: day,
        postSaltoUnlocked: true,
        lastStageId: 'salto_2_anos',
      };
      state.marineThreat = Math.max(state.marineThreat || 10, 58);
      if (state.worldGovDecree && state.worldGovDecree.startsWith('Decreto I')) {
        state.worldGovDecree = WORLD_GOV_DECREES[2] || state.worldGovDecree;
      }
    }
  }

  let arcId: TimelineArcId = 'mares_iniciales';
  let progressPercent = 12;

  if (stage === 'salto_2_anos') {
    arcId = 'salto_temporal';
    progressPercent = 55;
  } else if (stage === 'post_salto') {
    if (
      hasCompletedMission(state, 'codex_wano_forja') ||
      mysteries >= 5 ||
      bounty >= 700_000_000 ||
      Boolean(state.onePieceWinner)
    ) {
      arcId = 'forja_siglo_vacio';
      progressPercent = 96;
    } else if (
      (state.revolutionaryOps?.liberatedIslands || 0) >= 2 ||
      Boolean(state.ancientWeaponAwakened) ||
      bounty >= 520_000_000
    ) {
      arcId = 'cumbre_reinos';
      progressPercent = 85;
    } else if (
      hasSpecialIsland(state, 'spec_archipielago_dulce') ||
      bounty >= 360_000_000 ||
      (state.stats?.elderLeviathansKilled || 0) >= 1
    ) {
      arcId = 'archipielago_dulce';
      progressPercent = 76;
    } else if (
      (state.crossGuildBountyLevel || 1) >= 3 ||
      bounty >= 240_000_000 ||
      (state.stats?.warsWon || 0) >= 2
    ) {
      arcId = 'reino_marionetas';
      progressPercent = 68;
    } else {
      arcId = 'reaparicion_banda';
      progressPercent = 60;
    }
    if (mutateMeta && state.pressMeta) {
      state.pressMeta.lastStageId = 'post_salto';
      state.pressMeta.postSaltoUnlocked = true;
    }
  } else {
    // Pre-Salto strict progressive filtering (never spoils Post-Salto!)
    if (
      hasStartedOrCompletedMission(state, 'm7_alianza_revolucionaria') ||
      hasCompletedMission(state, 'planos_aegis_solis') ||
      completedCoreIds.length >= 5 ||
      bounty >= 140_000_000
    ) {
      arcId = 'prision_guerra_cumbre';
      progressPercent = 48;
    } else if (
      hasCompletedMission(state, 'codex_celestial_bell') ||
      hasSpecialIsland(state, 'spec_archipielago_burbujas') ||
      bounty >= 85_000_000
    ) {
      arcId = 'archipielago_burbujas';
      progressPercent = 40;
    } else if (
      hasCompletedMission(state, 'm5_zombis') ||
      hasCompletedMission(state, 'm5b_broko_huesos') ||
      hasSpecialIsland(state, 'spec_reino_sombras')
    ) {
      arcId = 'archipielago_niebla';
      progressPercent = 33;
    } else if (
      hasCompletedMission(state, 'm6_ruinas_marina') ||
      hasSpecialIsland(state, 'spec_bastion_juicio') ||
      basesCleared >= 1
    ) {
      arcId = 'bastion_judicial';
      progressPercent = 27;
    } else if (
      hasCompletedMission(state, 'm4_imperio') ||
      hasStartedOrCompletedMission(state, 'm4_imperio') ||
      bounty >= 20_000_000 ||
      unlockedCrew >= 3
    ) {
      arcId = 'reino_dunas';
      progressPercent = 20;
    } else {
      arcId = 'mares_iniciales';
      progressPercent = Math.min(18, 6 + day * 2 + completedCoreIds.length * 3);
    }
    if (mutateMeta) {
      state.pressMeta = {
        ...prevMeta,
        lastStageId: 'pre_salto',
      };
    }
  }

  const stageBadge =
    stage === 'pre_salto'
      ? 'Pre-Salto'
      : stage === 'salto_2_anos'
        ? 'Salto 2 Años'
        : 'Post-Salto';

  return {
    stage,
    stageBadge,
    arcId,
    arcLabel: ARC_LABELS[arcId],
    progressPercent,
    isTimeskipMoment,
    timeskipYearsLabel: stage === 'pre_salto' ? 'Año 1 de Travesía' : 'Año +2 (Tras el Salto)',
    completedCoreIds,
    allowCrossGuild: stage === 'post_salto' && (arcId === 'cumbre_reinos' || arcId === 'forja_siglo_vacio' || bounty >= 350_000_000),
    allowWarlordAbolition: stage === 'post_salto' && (arcId === 'cumbre_reinos' || arcId === 'forja_siglo_vacio'),
    allowVoidCenturyLeaks: stage === 'post_salto' && (arcId === 'forja_siglo_vacio' || mysteries >= 3),
  };
}

export function computeFactionReputations(state: PersistentState): PressReputationSnapshot {
  const wanted = getMarineWantedLevel(state);
  const bounty = Math.max(0, state.bounty || 0);
  const pillages = state.stats?.villagesPillaged || 0;
  const traded = state.stats?.villagesTraded || 0;
  const bountiesClaimed = state.stats?.bountiesClaimed || 0;
  const liberated = state.revolutionaryOps?.liberatedIslands || 0;
  const leaked = state.factionDirector?.leakedCount || 0;
  const alliedBots = (state.factionDirector?.pirateBots || []).filter((b) => b.alliedWithPlayer).length;

  let marinaTier: PressReputationSnapshot['marinaTier'] = 'Novato Molesto';
  if (wanted.stars >= 4 || bounty >= 155_000_000) {
    marinaTier = 'Objetivo de Eliminación';
  } else if (wanted.stars >= 2 || bounty >= 38_000_000) {
    marinaTier = 'Amenaza Prioritaria';
  } else if (wanted.stars >= 1 || bounty >= 10_000_000 || (state.stats?.marineKills || 0) >= 4) {
    marinaTier = 'Pirata Emergente';
  }

  // Choices in story missions (A vs B) influence civilian vs ruthless reputation
  let nobleChoices = 0;
  let ruthlessChoices = 0;
  for (const m of state.storyMissions || []) {
    if (m.status !== 'completed') continue;
    if (m.choice === 'A') nobleChoices += 1;
    else if (m.choice === 'B') ruthlessChoices += 1;
  }

  let submundoTier: PressReputationSnapshot['submundoTier'] = 'Desconocido';
  let merchantPriceFactor = 1.0;
  let merchantModifierLabel = 'Tarifa Estándar (0%)';

  if (pillages >= 2 || (ruthlessChoices > nobleChoices + 2 && bounty >= 30_000_000)) {
    submundoTier = 'Capitán Temido';
    merchantPriceFactor = 1.1;
    merchantModifierLabel = '+10% Sobrecargo (Temor Portuario)';
  } else if (
    bounty >= 45_000_000 &&
    (state.stats?.banditKills || 0) < 12 &&
    bountiesClaimed === 0 &&
    liberated === 0
  ) {
    submundoTier = 'Farsante Mediático';
    merchantPriceFactor = 1.08;
    merchantModifierLabel = '+8% Recelo Mercante';
  } else if (leaked >= 1 || alliedBots >= 1 || liberated >= 2) {
    submundoTier = alliedBots >= 2 || liberated >= 3 ? 'Nombre Respetado' : 'Aliado Incómodo';
    merchantPriceFactor = alliedBots >= 2 || liberated >= 3 ? 0.9 : 0.95;
    merchantModifierLabel =
      merchantPriceFactor <= 0.9 ? '-10% Descuento de Flota Libre' : '-5% Trato Discreto';
  } else if (
    traded >= 2 ||
    bountiesClaimed >= 1 ||
    nobleChoices >= 2 ||
    (state.fame || 0) >= 180
  ) {
    submundoTier = 'Nombre Respetado';
    merchantPriceFactor = 0.92;
    merchantModifierLabel = '-8% Respeto en Puertos';
  }

  return {
    marinaTier,
    marinaStars: wanted.stars,
    submundoTier,
    merchantPriceFactor,
    merchantModifierLabel,
  };
}

export function getMerchantTradeAdjustment(state: PersistentState): MerchantTradeAdjustment {
  const rep = computeFactionReputations(state);
  const percentDelta = Math.round((rep.merchantPriceFactor - 1) * 100);
  if (percentDelta < 0) {
    return {
      factor: rep.merchantPriceFactor,
      percentDelta,
      label: rep.merchantModifierLabel,
      badgeColorClass: 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200',
      reason: `${rep.submundoTier}: los mercaderes confían en tu bandera y rebajan sus tarifas.`,
    };
  }
  if (percentDelta > 0) {
    return {
      factor: rep.merchantPriceFactor,
      percentDelta,
      label: rep.merchantModifierLabel,
      badgeColorClass: 'bg-rose-500/20 border-rose-400/55 text-rose-200',
      reason: `${rep.submundoTier}: los puertos suben precios por cautela o presión naval.`,
    };
  }
  return {
    factor: 1,
    percentDelta: 0,
    label: rep.merchantModifierLabel,
    badgeColorClass: 'bg-slate-700/40 border-slate-500/50 text-slate-200',
    reason: 'Reputación neutral en los muelles libres.',
  };
}

export function getAdjustedTradeGoldCost(baseGold: number, state: PersistentState): number {
  if (baseGold <= 0) return 0;
  const adj = getMerchantTradeAdjustment(state);
  return Math.max(1, Math.round(baseGold * adj.factor));
}

export function computeBountyPosterProfile(
  state: PersistentState,
  timeline?: TimelineResolution
): BountyPosterQuirk {
  const res = timeline || resolveTimelineState(state, false);
  const bounty = Math.max(0, state.bounty || 0);
  const playerName = state.playerProfile?.name || 'Lufro D. Marea';
  const titleName = TITLE_MAP[state.activeTitleId]?.name || '';
  const kills = state.stats?.kills || 0;
  const marineKills = state.stats?.marineKills || 0;
  const pillages = state.stats?.villagesPillaged || 0;
  const unlockedCrew = (state.survivors || []).filter((s) => s.unlocked).length;
  const day = Math.max(1, state.dayCount || 1);

  const epithetsPre = [
    'el Timón Indomable',
    'el Azote de las Olas',
    'el Fantasma del Arrecife',
    'el Capitán Sin Miedo',
    'el Saqueador de Cartas',
  ];
  const epithetsPost = [
    'el Quinto Rugido del Horizonte',
    'el Heredero de la Tormenta',
    'el Quebranta-Almirantes',
    'la Pesadilla del Gobierno',
    'el Monarca de la Marea Libre',
  ];

  let corvusEpithet =
    res.stage === 'post_salto'
      ? epithetsPost[(day + kills) % epithetsPost.length]
      : epithetsPre[(day + kills) % epithetsPre.length];

  if (titleName && bounty >= 150_000_000) {
    corvusEpithet = `${titleName} · ${corvusEpithet}`;
  } else if (pillages >= 2) {
    corvusEpithet = 'el Incendiario de Muelles';
  } else if (marineKills >= 8) {
    corvusEpithet = 'el Verdugo de Patrullas';
  }

  const quirks = [
    'Fotografía tomada de espaldas entre el humo de los cañones.',
    'Toma borrosa: la nuca de Usopo tapó medio rostro del capitán.',
    'La imprenta de Corvus manchó la esquina izquierda con tinta fresca.',
    'Retrato hecho a carboncillo por un gaviota-corresponsal nervioso.',
    'El cartel muestra al capitán devorando guiso caliente en mitad del abordaje.',
    unlockedCrew >= 4
      ? 'Sanjo protestó porque su propio cartel salió dibujado a mano alzada.'
      : 'La Marina recortó el fondo para ocultar el navío de la banda.',
  ];
  const photoQuirk = quirks[(day + (state.level || 1) + unlockedCrew) % quirks.length];

  const inflationRatio = res.stage === 'post_salto' ? 1.18 : 1.09;
  const corvusInflatedBounty =
    bounty > 0 ? Math.round((bounty * inflationRatio) / 1000) * 1000 : 1_500_000;
  const marinaSuppressedBounty =
    bounty > 0 ? Math.max(500_000, Math.round((bounty * 0.85) / 1000) * 1000) : 0;

  let reasonTag = 'Navegación sin permiso en aguas vigiladas';
  if (res.stage === 'salto_2_anos') {
    reasonTag = 'Regreso inminente tras desaparición de 2 años · Señal 3D2A';
  } else if (res.arcId === 'bastion_judicial') {
    reasonTag = 'Desafío directo al Bastión del Juicio';
  } else if (res.arcId === 'forja_siglo_vacio') {
    reasonTag = 'Lectura de Monolitos Antiguos y choque con flotas imperiales';
  } else if (marineKills >= 5) {
    reasonTag = `Enfrentamiento abierto contra La Marina (${marineKills} bajas navales)`;
  } else if (bounty > 0) {
    reasonTag = `Actividad pirata confirmada de ${playerName} (${kills} combates)`;
  }

  return {
    corvusEpithet,
    photoQuirk,
    corvusInflatedBounty,
    marinaSuppressedBounty,
    reasonTag,
  };
}

function buildStageSpecificEditorial(
  state: PersistentState,
  res: TimelineResolution,
  poster: BountyPosterQuirk,
  rep: PressReputationSnapshot,
  weather: WeatherType,
  day: number,
  activeCultures: string[]
): {
  corvusHeadline: string;
  corvusLead: string;
  officialCensoredHeadline: string;
  officialCensoredBody: string;
  truthFilteredHeadline: string;
  truthFilteredBody: string;
  rumorNote: string;
  aiSummary: string;
  articles: NewsArticle[];
} {
  const playerTag = state.clan?.founded ? `[${state.clan.tag}] ` : '';
  const playerName = state.playerProfile?.name || 'Lufro D. Marea';
  const shipClass = getShipClassName(state.raft.level, state.warshipNuclearShield);
  const recentLogs = Array.isArray(state.recentEventsLog) ? state.recentEventsLog : [];
  const latestLog = recentLogs[0]?.text || '';
  const activeBounty = state.pirateBounties.find((b) => !b.claimed);
  const swallowedCount = state.swallowedIslands?.length || 0;
  const discoveredMyst = state.discoveredMysteries?.length || 0;
  const cultureFocus =
    activeCultures.length > 0
      ? activeCultures[day % activeCultures.length]
      : 'Islas Libres y Puertos del Alba';
  const revOps = state.revolutionaryOps || {
    liberatedIslands: 0,
    activeFrontName: 'Costa de la Alborada',
    momentum: 22,
    lastSimDay: day,
    commanderTitle: 'Dragón D. Marea · Comandante Supremo del Alba Libre',
  };

  let corvusHeadline = `¡EXTRA! ${playerTag}${playerName} "${poster.corvusEpithet}" sacude el cuadrante`;
  let corvusLead = `Por "Pluma Negra" Corvus · ¡Nadie en la redacción de El Correo del Horizonte duerme hoy! Con su ${shipClass}, ${playerName} agita las rutas mientras ${rep.marinaTier.toLowerCase()} resuena en cada puerto.`;
  let officialCensoredHeadline = '🏛️ [COMUNICADO DE LA MARINA] Rutas bajo control rutinario';
  let officialCensoredBody =
    'La Oficina Naval informa que los incidentes menores en altamar fueron resueltos sin pérdida de autoridad ni intervención de bandas piratas relevantes.';
  let truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] La Marina oculta el alcance real de la marea';
  let truthFilteredBody =
    latestLog
      ? `Informantes portuarios confirman el hecho real: ${latestLog}. La Marina rebajó el parte oficial para evitar pánico en las rutas.`
      : `Mercaderes y gaviotas mensajeras confirman que la banda de ${playerName} avanza más rápido de lo que admiten los cuarteles.`;
  let rumorNote = `Rumor de muelle: ${cultureFocus} reporta movimiento discreto de provisiones; vigila el clima (${weather}) antes de soltar amarras.`;

  // Stage & sub-arc tailored narrative (strictly NO Post-Salto spoilers during Pre-Salto!)
  if (res.stage === 'salto_2_anos') {
    corvusHeadline = `⏳ ¡EDICIÓN HISTÓRICA! ¡SEÑAL OCULTA "3D2A" Y SALTO DE 2 AÑOS EN LOS MARES!`;
    corvusLead = `Por "Pluma Negra" Corvus · ¡El mundo entero aguanta el aliento! Tras el choque de la cumbre, ${playerName} desapareció de los radares con un mensaje cifrado en la prensa ("3D2A"). Dos años después, la nueva era estalla con alianzas renovadas y amenazas duplicadas.`;
    officialCensoredHeadline = '🏛️ [DECRETO DEL GOBIERNO MUNDIAL] "Banda desarticulada definitivamente"';
    officialCensoredBody =
      'El Almirantazgo declara cerrados los expedientes de la tripulación rebelde y promete dos años de calma absoluta bajo patrulla naval.';
    truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] ¡Entrenamiento de 2 años: la banda regresa más fuerte!';
    truthFilteredBody =
      'Vega, Zoru, Nani, Usopo, Sanjo, Choppo, Robina, Franko y Broko descifraron la señal secreta en El Correo: volverán en 2 años listos para el Nuevo Horizonte.';
    rumorNote =
      'Boletín de transición: tras 2 años, las recompensas y flotas rivales se reorganizan en los Mares Profundos.';
  } else if (res.stage === 'pre_salto') {
    switch (res.arcId) {
      case 'mares_iniciales':
        corvusHeadline =
          state.bounty > 0
            ? `📰 ¡NACE UNA OLA! ${playerTag}${playerName} irrumpe con ${state.bounty.toLocaleString()} B`
            : `📰 ¡ZARPA UN NOVATO AUDÁZ! ${playerTag}${playerName} desafía la Ruta del Paraíso`;
        corvusLead = `Por "Pluma Negra" Corvus · Desde una embarcación humilde hasta enfrentar corsarios y bestias costeras, ${playerName} empieza a sonar en las tabernas del mar inicial.`;
        officialCensoredHeadline = '⚓ [AVISO NAVAL] Sin incidentes piratas relevantes en costas cercanas';
        officialCensoredBody =
          'Capitanes de puerto atribuyen la calma local a las patrullas de La Marina en los mares iniciales.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] Los muelles murmuran el nombre de la nueva banda';
        truthFilteredBody = latestLog
          ? `Testigos vieron a ${playerName} resolver en persona: ${latestLog}.`
          : `Pescadores aseguran que ${playerName} y Vega ya inspiran respeto frente a los saqueadores.`;
        rumorNote = `Rumor de taberna: las rutas hacia ${cultureFocus} esconden planos de carpintería y antiguos diarios.`;
        break;

      case 'reino_dunas':
        corvusHeadline = `🏜️ ¡CAOS EN EL REINO DE LAS DUNAS! Guerra encubierta sacude el desierto`;
        corvusLead = `Por "Pluma Negra" Corvus · Mientras un señor corsario manipulaba suministros del desierto, ${playerName} y el filo de Zoru quebraron la farsa a plena luz del sol.`;
        officialCensoredHeadline = '🏛️ [PROPAGANDA MARINA] "Escuadrón naval captura sin ayuda a conspiradores de las dunas"';
        officialCensoredBody =
          'El Cuartel Regional reclama todo el mérito de la pacificación del Reino de las Dunas y silencia la participación de piratas independientes.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] ¡La Marina robó el crédito a Lufro D. Marea!';
        truthFilteredBody =
          'El submundo confirma que la banda pirata de Lufro D. Marea derribó al cabecilla del desierto mientras los patrulleros llegaron cuando el polvo ya había caído.';
        rumorNote =
          'Rumor del desierto: contrabandistas buscan tintas nuevas porque sus carteles salieron movidos en la primera tirada.';
        break;

      case 'bastion_judicial':
        corvusHeadline = `🔥 ¡LLAMAS EN EL BASTIÓN DEL JUICIO! ¡Desafío abierto al Gobierno Mundial!`;
        corvusLead = `Por "Pluma Negra" Corvus · ¡Inaudito! ${playerName} osó quemar la bandera judicial para liberar a la erudita Robina, dejando en ridículo a los guardias del Tribunal.`;
        officialCensoredHeadline = '🏛️ [ARCHIVO SELLADO] "Simulacro de incendio controlado en fortaleza judicial"';
        officialCensoredBody =
          'El Gobierno Mundial niega toda brecha de seguridad y prohíbe mencionar los nombres de la tripulación implicada.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] "¡Quiero vivir!" resonó sobre las torres del Tribunal';
        truthFilteredBody =
          'Los sobrevivientes confirman que toda la banda imprimió su propio mito en esa batalla; incluso los carteles nuevos salieron con fotos bizarras.';
        rumorNote =
          'Errata de imprenta: la fotografía del tirador Usopo apareció de espaldas en medio lote de carteles.';
        break;

      case 'archipielago_niebla':
        corvusHeadline = `🌫️ ¡ESPECTROS EN LA NIEBLA MALDITA! ¿Cayó uno de los Siete Guerreros del Mar?`;
        corvusLead = `Por "Pluma Negra" Corvus · Un barco-isla entero emergió de la bruma mientras el doctor Choppo y el músico esqueleto Broko rompían el cerco de sombras.`;
        officialCensoredHeadline = '⚓ [CENSURA MARINA] "Todos los Guerreros del Mar conservan intacto su prestigio"';
        officialCensoredBody =
          'La Marina oculta cualquier derrota de sus corsarios pactados para no mostrar grietas en el equilibrio de los Tres Poderes.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] Encubrimiento total: un Guerrero del Mar mordió el polvo';
        truthFilteredBody =
          'Informantes del Reino de Sombras revelan que el Gobierno ordenó callar la derrota frente a Lufro D. Marea para no disparar el caos pirata.';
        rumorNote =
          'Rumor nocturno: dicen que todavía se escucha un violín alegre navegando con la marea del norte.';
        break;

      case 'archipielago_burbujas':
        corvusHeadline = `🫧 ¡ESCÁNDALO EN EL ARCHIPIÉLAGO DE LAS BURBUJAS! ¡Un Almirante parte de inmediato!`;
        corvusLead = `Por "Pluma Negra" Corvus · La nobleza dorada sufrió un golpe público sin precedentes tras el eco de la Campana Celeste y el avance de los Supernovas.`;
        officialCensoredHeadline = '🏛️ [ORDEN DE ALMIRANTAZGO] "Despliegue preventivo en islas de resina"';
        officialCensoredBody =
          'La Marina despliega un Almirante para "escoltar rutas nobles", minimizando los enfrentamientos con los capitanes emergentes.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] ¡Choque con la nobleza desata cacería de Almirante!';
        truthFilteredBody =
          `Corresponsales clandestinos confirman que ${playerName} y los Supernovas forzaron la intervención directa del alto mando naval.`;
        rumorNote =
          'Rumor de puerto: los astilleros recubren los cascos con resina especial para surcar profundidades futuras.';
        break;

      case 'prision_guerra_cumbre':
        corvusHeadline = `⚔️ ¡GUERRA DE LA CUMBRE Y FUGA ABISAL! ¡La vieja era se quiebra ante el mundo!`;
        corvusLead = `Por "Pluma Negra" Corvus · Fugas imposibles, choque directo frente al Cuartel General y un misterioso mensaje "3D2A" escondido en nuestras propias fotografías.`;
        officialCensoredHeadline = '🏛️ [VICTORIA OFICIAL] "La Justicia Absoluta prevalece sin bajas sensibles"';
        officialCensoredBody =
          'El Gobierno Mundial prohíbe publicar listas reales de fugados de la Prisión Abisal y oculta el estado de sus fortalezas.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] ¡Caída de una leyenda y código 3D2A en clave!';
        truthFilteredBody =
          `Mientras la antigua generación cede su trono, ${playerName} envía un mensaje cifrado a sus compañeros para reencontrarse tras un salto de dos años.`;
        rumorNote =
          'Nota discreta: quienes observen el tatuaje tachado en la foto de portada entenderán la cita de los 2 años.';
        break;
    }
  } else {
    // Etapa B: Post-Salto (Nuevo Horizonte / Mares Profundos)
    switch (res.arcId) {
      case 'reaparicion_banda':
        corvusHeadline = `🔥 ¡HAN REGRESADO! ¡${playerTag}${playerName} Y SU BANDA REAPARECEN TRAS 2 AÑOS!`;
        corvusLead = `Por "Pluma Negra" Corvus · ¡Los falsos impostores fueron aplastados en un suspiro! La verdadera banda regresa con Haki templado y la vista puesta en el Nuevo Horizonte.`;
        officialCensoredHeadline = '⚓ [PARTE NAVAL] "Disturbio menor entre impostores en puerto de enlace"';
        officialCensoredBody =
          'La Marina intenta restar importancia al retorno de la tripulación, asegurando que sus patrullas contienen la entrada al Nuevo Horizonte.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] ¡Regreso fulminante tras el Salto de 2 Años!';
        truthFilteredBody =
          `Aduanas portuarias confirman que ${playerName} tumbó a los imitadores sin sudar y puso rumbo directo a los Mares Profundos.`;
        rumorNote =
          'Rumor de muelle: carpinteros de Water Seven sellaron mejoras secretas en la quilla antes de la partida.';
        break;

      case 'reino_marionetas':
        corvusHeadline = `🎭 ¡CAE LA RED CLANDESTINA! ¡Nace la Gran Flota aliada bajo ${playerName}!`;
        corvusLead = `Por "Pluma Negra" Corvus · ¡El traficante de armas del Reino de las Marionetas cayó! Capitanes libres alzan copas formando una flota que tiembla ante nadie.`;
        officialCensoredHeadline = '🏛️ [BOLETÍN OFICIAL] "Cambio administrativo en el Reino de las Marionetas"';
        officialCensoredBody =
          'El Gobierno Mundial atribuye la caída del mercado negro a inspecciones navales y niega la existencia de flotas piratas coordinadas.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] ¡Un Almirante pidió perdón público y nació una Gran Flota!';
        truthFilteredBody =
          `El Correo filtró desde el submundo cómo el tirano clandestino cayó derrotado y decenas de navíos juraron lealtad a ${playerName}.`;
        rumorNote =
          'Rumor del submundo: las tarifas en muelles libres bajan para quienes respetan a las flotas independientes.';
        break;

      case 'archipielago_dulce':
        corvusHeadline = `👑 ¡EL QUINTO EMPERADOR DEL MAR! ¡${playerTag}${playerName} sacude el Archipiélago Dulce!`;
        corvusLead = `Por "Pluma Negra" Corvus · ¡Con una recompensa inflada hasta las nubes (${poster.corvusInflatedBounty.toLocaleString()} B según nuestras fuentes), ${playerName} asaltó los dominios de un Emperador y escapó riendo!`;
        officialCensoredHeadline = '⚓ [RECTIFICACIÓN NAVAL] "Exageración periodística de El Correo del Horizonte"';
        officialCensoredBody =
          'La Marina tacha de sensacionalismo las cifras publicadas por Corvus e insiste en que ningún novato alcanza el rango de Emperador.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] ¡La prensa coronó a un nuevo contendiente al trono!';
        truthFilteredBody =
          `Pese a los desmentidos navales, las flotas del Nuevo Horizonte ya tratan a ${playerName} como amenaza de nivel Emperador.`;
        rumorNote =
          'Nota de imprenta: Corvus duplicó el tamaño de letra del cartel para irritar al Almirantazgo.';
        break;

      case 'cumbre_reinos':
        corvusHeadline = `⚖️ ¡ABOLIDO EL PACTO DE GUERREROS DEL MAR! ¡El Alba Libre irrumpe en la Cumbre!`;
        corvusLead = `Por "Pluma Negra" Corvus · ¡Terremoto político mundial! La Cumbre de los Reinos disuelve el pacto de los 7 Guerreros del Mar mientras Sabo y Dragón D. Marea incendian frentes de liberación.`;
        officialCensoredHeadline = '🏛️ [DECRETO IMPERIAL] "Reestructuración pacífica de la seguridad marítima"';
        officialCensoredBody =
          'El Gobierno Mundial oculta el choque con el Ejército del Alba Libre y las crisis en los reinos tributarios.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] ¡Sabo y el Alba Libre golpearon el corazón de la Cumbre!';
        truthFilteredBody =
          `Mientras ${revOps.liberatedIslands} isla(s) se suman al Alba Libre, los antiguos Guerreros del Mar pasan a ser perseguidos por sus viejos socios.`;
        rumorNote =
          'Rumor diplomático: varios reinos se niegan a pagar tributo celestial mientras los Reyes del Mar rondan las costas.';
        break;

      case 'forja_siglo_vacio':
      default:
        corvusHeadline = `🗡️ ¡CONTRACARTELES Y SIGLO VACÍO! ¡El País de la Forja abre sus puertas al amanecer!`;
        corvusLead = `Por "Pluma Negra" Corvus · ¡El Consorcio Cruzado pone precio a cabezas de La Marina mientras ${discoveredMyst} Monolitos Antiguos revelan secretos prohibidos del Siglo Vacío!`;
        officialCensoredHeadline = '🏛️ [MÁXIMA CENSURA] "Prohibida toda difusión sobre Monolitos y científicos"';
        officialCensoredBody =
          'El Gobierno Mundial decreta silencio absoluto sobre el Siglo Vacío, las Armas Ancestrales y los contracarteles emitidos contra sus propios oficiales.';
        truthFilteredHeadline = '🕵️ [VERDAD FILTRADA] ¡La verdad del Siglo Vacío y los contracarteles circula sin freno!';
        truthFilteredBody =
          `La caída de tiranos en el País de la Forja, las emisiones científicas prohibidas y el Consorcio Cruzado (Nv.${state.crossGuildBountyLevel || 1}) ponen contra las cuerdas al Gobierno Mundial.`;
        rumorNote =
          'Rumor final de imprenta: quien reúna los Monolitos Antiguos descifrará la ruta definitiva hacia el tesoro de One Pice.';
        break;
    }
  }

  // Build dynamic stage-filtered articles array
  const articles: NewsArticle[] = [];

  articles.push({
    id: `press_${day}_corvus`,
    category: 'PORTADA',
    headline: corvusHeadline,
    body: `${corvusLead} ${latestLog ? `Último reporte confirmado: ${latestLog}.` : ''}`,
    day,
    isPublic: true,
    timelineStage: res.stage,
  });

  const govDraft: NewsArticle = {
    id: `press_${day}_official`,
    category: res.stage === 'post_salto' && res.allowVoidCenturyLeaks ? 'FILTRACIÓN' : 'MUNDO',
    headline: truthFilteredHeadline,
    body: truthFilteredBody,
    day,
    censoredByMarina: true,
    officialHeadline: officialCensoredHeadline,
    officialBody: officialCensoredBody,
    truthHeadline: truthFilteredHeadline,
    truthBody: truthFilteredBody,
    secrecyLevel: res.stage === 'post_salto' ? 5 : 4,
    leakCostOro: res.stage === 'post_salto' ? 110 : 75,
    truthRevealed: false,
    isPublic: false,
    stolenCreditFromPlayer: res.arcId === 'reino_dunas',
    censorshipReason:
      res.stage === 'pre_salto'
        ? 'Censura preventiva de La Marina'
        : 'Clasificación de Alto Secreto del Gobierno Mundial',
    timelineStage: res.stage,
  };
  articles.push(govDraft);

  // Player Bounty & Reputation chronicle
  articles.push({
    id: `press_${day}_bounty`,
    category: 'RECOMPENSA',
    headline:
      state.bounty > 0
        ? `📜 ${playerName} "${poster.corvusEpithet}" · ${state.bounty.toLocaleString()} B (${rep.marinaTier})`
        : `📜 "${poster.corvusEpithet}" bajo observación (${rep.marinaTier})`,
    body: `Nota de imprenta: ${poster.photoQuirk} Reputación ante La Marina: ${rep.marinaTier} (${rep.marinaStars}★) · Reputación en puertos y submundo: ${rep.submundoTier} (${rep.merchantModifierLabel}).`,
    day,
    isPublic: true,
    timelineStage: res.stage,
  });

  // World event / Alba Libre / Consorcio Cruzado filtered STRICTLY by stage!
  if (res.allowCrossGuild) {
    articles.push(
      maybeCensorSensitiveArticle(
        {
          id: `press_${day}_crossguild`,
          category: 'ALBA LIBRE',
          headline: `🏴‍☠️ Consorcio Cruzado (Nv.${state.crossGuildBountyLevel || 1}) y Alba Libre cercan cuarteles navales`,
          body: `Tras la abolición del pacto de Guerreros del Mar, el Consorcio Cruzado emite contracarteles sobre oficiales de La Marina mientras Dragón D. Marea y Sabo consolidan ${revOps.liberatedIslands} islas libres.`,
          day,
          timelineStage: res.stage,
        },
        state
      )
    );
  } else {
    articles.push(
      maybeCensorSensitiveArticle(
        {
          id: `press_${day}_world`,
          category: revOps.liberatedIslands > 0 ? 'ALBA LIBRE' : 'CRÓNICA',
          headline: activeBounty
            ? `🎯 Se busca en el cuadrante: ${activeBounty.name} (${activeBounty.bountyValue.toLocaleString()} B)`
            : `🌍 ${cultureFocus}: rutas y movimientos de flotas libres`,
          body: activeBounty
            ? `${activeBounty.description} Cazarrecompensas y capitanes ambiciosos compiten por cobrar +${activeBounty.rewardOro} Oro.`
            : `Exploradores documentan ${state.stats.islandsVisited} islas cartografiadas y ${swallowedCount} fosas activas mientras la banda fortalece su ${shipClass}.`,
          day,
          timelineStage: res.stage,
        },
        state
      )
    );
  }

  // Secondary rumor / weather note
  articles.push({
    id: `press_${day}_rumor`,
    category: 'CLIMA',
    headline: `🧭 Rumor de Fondo y Parte Naval · Día ${day} (${weather.toUpperCase()})`,
    body: rumorNote,
    day,
    isPublic: true,
    timelineStage: res.stage,
  });

  return {
    corvusHeadline,
    corvusLead,
    officialCensoredHeadline,
    officialCensoredBody,
    truthFilteredHeadline,
    truthFilteredBody,
    rumorNote,
    aiSummary: `${res.stageBadge} · ${res.arcLabel} · "Pluma Negra" Corvus informa desde El Correo del Horizonte.`,
    articles,
  };
}

export function buildOfflinePressEdition(
  state: PersistentState,
  weather: WeatherType,
  day: number,
  activeCultures: string[] = [],
  mutateMeta = false
): NewspaperState {
  return safeSubsystemRun<NewspaperState>(
    {
      edition: state.newspaper?.edition || 1,
      unread: state.newspaper?.unread ?? true,
      lastDayPublished: day,
      articles: state.newspaper?.articles || [],
      timelineStage: 'pre_salto',
      timelineArcId: 'mares_iniciales',
      timelineArcLabel: ARC_LABELS.mares_iniciales,
      editionSource: 'offline',
    },
    () => {
      ensureFactionDirectorState(state);
      const timeline = resolveTimelineState(state, mutateMeta);
      const rep = computeFactionReputations(state);
      const poster = computeBountyPosterProfile(state, timeline);
      const editorial = buildStageSpecificEditorial(
        state,
        timeline,
        poster,
        rep,
        weather,
        day,
        activeCultures
      );

      const prevEd = state.newspaper?.edition || 1;
      const shouldIncrement = (state.newspaper?.lastDayPublished || 0) < day;

      return {
        edition: shouldIncrement ? prevEd + 1 : prevEd,
        unread: state.newspaper?.unread ?? shouldIncrement,
        lastDayPublished: day,
        articles: editorial.articles,
        aiSummary: editorial.aiSummary,
        timelineStage: timeline.stage,
        timelineArcId: timeline.arcId,
        timelineArcLabel: timeline.arcLabel,
        editionSource: 'offline',
        corvusHeadline: editorial.corvusHeadline,
        corvusLead: editorial.corvusLead,
        officialCensoredHeadline: editorial.officialCensoredHeadline,
        officialCensoredBody: editorial.officialCensoredBody,
        truthFilteredHeadline: editorial.truthFilteredHeadline,
        truthFilteredBody: editorial.truthFilteredBody,
        rumorNote: editorial.rumorNote,
        posterQuirk: poster,
        reputationSnapshot: rep,
        timeskipTriggeredDay: state.pressMeta?.timeskipDay ?? null,
        timeskipYearsLabel: timeline.timeskipYearsLabel,
      };
    }
  );
}

interface ServerPressEditionResponse {
  ok?: boolean;
  usedAi?: boolean;
  data?: {
    corvusHeadline?: string;
    corvusLead?: string;
    officialCensoredHeadline?: string;
    officialCensoredBody?: string;
    truthFilteredHeadline?: string;
    truthFilteredBody?: string;
    rumorNote?: string;
    aiSummary?: string;
    articles?: Array<{ category?: string; headline?: string; body?: string }>;
  };
}

const VALID_CATEGORIES = new Set<NewsArticle['category']>([
  'PORTADA',
  'MUNDO',
  'RECOMPENSA',
  'CLIMA',
  'ECONOMÍA',
  'CRÓNICA',
  'PELIGRO',
  'GUERRA',
  'DUELO PVP',
  'CLANES',
  'SALA',
  'ALBA LIBRE',
  'FILTRACIÓN',
  'DISTURBIO',
]);

export async function fetchHybridPressEdition(
  state: PersistentState,
  weather: WeatherType,
  day: number,
  activeCultures: string[] = [],
  roomName?: string | null
): Promise<{
  newspaper: NewspaperState;
  usedOnline: boolean;
  timeskipJustTriggered: boolean;
}> {
  const prevTriggered = Boolean(state.pressMeta?.timeskipTriggered);
  const offlineEdition = buildOfflinePressEdition(state, weather, day, activeCultures, true);
  const timeskipJustTriggered = !prevTriggered && Boolean(state.pressMeta?.timeskipTriggered);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { newspaper: offlineEdition, usedOnline: false, timeskipJustTriggered };
  }

  const eventSig = (state.recentEventsLog || [])
    .slice(0, 3)
    .map((e) => e.id)
    .join(',');
  const cacheKey = `${day}:${offlineEdition.timelineStage}:${offlineEdition.timelineArcId}:${state.bounty}:${eventSig}:${roomName || ''}`;
  const cached = pressEditionCache.get(cacheKey);
  if (cached) {
    return {
      newspaper: {
        ...cached,
        edition: offlineEdition.edition,
        unread: offlineEdition.unread,
      },
      usedOnline: cached.editionSource === 'online',
      timeskipJustTriggered,
    };
  }

  const recentEvents = (state.recentEventsLog || []).slice(0, 8).map((ev) => ({
    day: ev.day,
    kind: ev.kind,
    text: ev.text,
  }));
  const activeBounty = state.pirateBounties.find((b) => !b.claimed);
  const shipClass = getShipClassName(state.raft.level, state.warshipNuclearShield);
  const rep = offlineEdition.reputationSnapshot || computeFactionReputations(state);
  const poster = offlineEdition.posterQuirk || computeBountyPosterProfile(state);

  const res = await fetchJsonWithTimeout<ServerPressEditionResponse>(
    resolveApiUrl('/api/press/edition'),
    {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        day,
        timelineStage: offlineEdition.timelineStage,
        timelineArcLabel: offlineEdition.timelineArcLabel,
        playerName: state.playerProfile?.name || 'Lufro D. Marea',
        shipClass,
        bounty: state.bounty,
        kills: state.stats?.kills || 0,
        islandsVisited: state.stats?.islandsVisited || 0,
        weather,
        cultures: activeCultures.slice(0, 5),
        activeBountyName: activeBounty
          ? `${activeBounty.name} (${activeBounty.bountyValue.toLocaleString()} B)`
          : '',
        marinaTier: rep.marinaTier,
        submundoTier: rep.submundoTier,
        posterEpithet: poster.corvusEpithet,
        posterPhotoQuirk: poster.photoQuirk,
        roomName: roomName || '',
        recentEvents,
      }),
    },
    4800
  );

  const d = res.data?.data;
  if (!res.ok || !res.data?.ok || !res.data?.usedAi || !d) {
    return { newspaper: offlineEdition, usedOnline: false, timeskipJustTriggered };
  }

  const mergedArticles: NewsArticle[] = Array.isArray(d.articles) && d.articles.length > 0
    ? d.articles
        .filter((a) => Boolean(a?.headline && a?.body))
        .slice(0, 6)
        .map((a, idx) => {
          const upper = String(a.category || 'MUNDO').toUpperCase() as NewsArticle['category'];
          const category = VALID_CATEGORIES.has(upper) ? upper : 'MUNDO';
          const rawArt: NewsArticle = {
            id: `online_press_${day}_${idx}_${Date.now().toString(36)}`,
            category,
            headline: String(a.headline).trim(),
            body: String(a.body).trim(),
            day,
            viaAi: true,
            timelineStage: offlineEdition.timelineStage,
          };
          return maybeCensorSensitiveArticle(rawArt, state);
        })
    : offlineEdition.articles;

  const onlineEdition: NewspaperState = {
    ...offlineEdition,
    editionSource: 'online',
    corvusHeadline: d.corvusHeadline?.trim() || offlineEdition.corvusHeadline,
    corvusLead: d.corvusLead?.trim() || offlineEdition.corvusLead,
    officialCensoredHeadline:
      d.officialCensoredHeadline?.trim() || offlineEdition.officialCensoredHeadline,
    officialCensoredBody: d.officialCensoredBody?.trim() || offlineEdition.officialCensoredBody,
    truthFilteredHeadline:
      d.truthFilteredHeadline?.trim() || offlineEdition.truthFilteredHeadline,
    truthFilteredBody: d.truthFilteredBody?.trim() || offlineEdition.truthFilteredBody,
    rumorNote: d.rumorNote?.trim() || offlineEdition.rumorNote,
    aiSummary: d.aiSummary?.trim() || offlineEdition.aiSummary,
    articles: mergedArticles,
  };

  pressEditionCache.set(cacheKey, onlineEdition);
  return { newspaper: onlineEdition, usedOnline: true, timeskipJustTriggered };
}

export function getPressDialogueHooks(state: PersistentState): {
  stage: TimelineStageId;
  stageBadge: string;
  arcLabel: string;
  corvusHeadline: string;
  photoQuirk: string;
  marinaTier: string;
  submundoTier: string;
} {
  const timeline = resolveTimelineState(state, false);
  const rep = computeFactionReputations(state);
  const poster = state.newspaper?.posterQuirk || computeBountyPosterProfile(state, timeline);
  return {
    stage: timeline.stage,
    stageBadge: timeline.stageBadge,
    arcLabel: timeline.arcLabel,
    corvusHeadline:
      state.newspaper?.corvusHeadline ||
      state.newspaper?.articles?.[0]?.headline ||
      `Edición #${state.newspaper?.edition || 1} de El Correo del Horizonte`,
    photoQuirk: poster.photoQuirk,
    marinaTier: rep.marinaTier,
    submundoTier: rep.submundoTier,
  };
}

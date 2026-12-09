import type {
  EnemyKind,
  IslandBiome,
  IslandFactionControl,
  MissionCategory,
  MissionEventKind,
  MissionGoalType,
  ResourceBag,
  StoryMissionId,
  StoryMissionProgress,
} from './types';

export interface NarrativePillarDef {
  id: string;
  title: string;
  subtitle: string;
  text: string;
}

export interface StoryChoiceOutcome {
  id: 'A' | 'B';
  label: string;
  emotionalNote: string;
  cost?: Partial<ResourceBag>;
  hullDelta?: number;
  hpDelta?: number;
  staminaDelta?: number;
  reward?: Partial<ResourceBag>;
  xp: number;
  fame: number;
  bountyDelta?: number;
  coraliaRelationDelta?: number;
  crewSpeaker: string;
  crewLine: string;
  newsHeadline: string;
  newsBody: string;
}

export interface StoryMissionDef {
  id: StoryMissionId;
  chapter: string;
  category: string;
  categoryKey: MissionCategory;
  tier: 1 | 2 | 3 | 4 | 5;
  title: string;
  premise: string;
  emotionalHook: string;
  objectiveText: string;
  goalType: MissionGoalType;
  eventKind: MissionEventKind;
  targetCount: number;
  enemySpawns: EnemyKind[];
  supplyDrops?: Array<{ key: keyof ResourceBag; amount: number }>;
  startDialog: string;
  decisionPrompt: string;
  targetSpecialIslandId?: string;
  unlockSpecialIslandId?: string;
  targetBiomeHint?: IslandBiome;
  targetFactionHint?: IslandFactionControl;
  minTravelDist?: number;
  choices: [StoryChoiceOutcome, StoryChoiceOutcome];
}

export const MISSION_CATEGORY_META: Record<
  MissionCategory,
  { label: string; badge: string; color: string }
> = {
  historia: { label: 'Historia Principal', badge: 'Crónica', color: '#fbbf24' },
  imperio: { label: 'Imperio & Edificios', badge: 'Imperio', color: '#34d399' },
  caza: { label: 'Caza Abisal', badge: 'Caza', color: '#38bdf8' },
  piratas: { label: 'Flotas Piratas', badge: 'Piratas', color: '#fb7185' },
  zombis: { label: 'Plaga Zombi', badge: 'Zombis', color: '#a3e635' },
  hackers: { label: 'Guerra Electrónica', badge: 'Hackers', color: '#22d3ee' },
  rescate: { label: 'Rescate & Radio', badge: 'Rescate', color: '#f472b6' },
  comercio: { label: 'Rutas & Comercio', badge: 'Comercio', color: '#f59e0b' },
};

export const WORLD_STORY_LORE = {
  worldTitle: 'La Gran Era de One Pice',
  worldBody:
    'Tras los misterios ocultos del Siglo Vacío, los océanos quedaron divididos en mares indómitos patrullados por La Marina y vigilados en la sombra por el Gobierno Mundial. Mientras los Emperadores del Mar dominan las aguas profundas y los colosales Reyes del Mar protegen rutas secretas, miles de navegantes izan bandera propia buscando libertad absoluta y la corona de #1 Rey de los Piratas.',
  coreTitle: 'De Náufrago Sin Barco a Rey de los Piratas',
  coreBody:
    'Lufro D. Marea empieza sin nada —sin buque ni fama, a la deriva sobre corrientes libres— hasta encontrarse con Vega, hacerse a la mar y recorrer isla tras isla para reclutar compañeros con sueños propios, descifrar monolitos antiguos y conquistar el gran tesoro de One Pice.',
};

export const NARRATIVE_PILLARS: NarrativePillarDef[] = [
  {
    id: 'hull',
    title: 'La Balsa y la Bandera',
    subtitle: 'De cuatro tablas a buque legendario',
    text: 'Cada mejora de tu casco convierte una balsa frágil en una fortaleza flotante capaz de resistir tormentas, bloqueos de La Marina y embestidas de Reyes del Mar.',
  },
  {
    id: 'hunger',
    title: 'Banquetes, Suministros y Moral',
    subtitle: 'Una tripulación con estómago lleno no tiembla',
    text: 'Compartir guiso caliente, fruta y agua fresca en cubierta fortalece el ánimo de tu banda antes de desafiar a los Emperadores del Mar.',
  },
  {
    id: 'supplies',
    title: 'Rutas, Islas y Poneglifos',
    subtitle: 'Cada isla es una aventura distinta',
    text: 'Culturas ancestrales, puertos seguros, hackers aliados, antenas enemigas y monolitos del Siglo Vacío esconden la ruta hacia la cima del ranking pirata.',
  },
  {
    id: 'crew',
    title: 'Compañeros de Aventura',
    subtitle: 'Vega y los cinco camaradas por reclutar',
    text: 'Nadie conquista el océano solo. Descubrirás aliados como Usopo, Sanjo, Franko, Nani y Zoru explorando islas o completando misiones clave.',
  },
];

const CORE_STORY_MISSIONS: StoryMissionDef[] = [
  {
    id: 'm0_desembarco',
    chapter: 'Prólogo · El Tirador de la Aldea Brisa',
    category: 'Historia / Tripulación',
    categoryKey: 'historia',
    tier: 1,
    title: 'La Promesa del Bravo Tirador',
    premise:
      'En los islotes cercanos, un inventor parlanchín llamado Usopo intenta ahuyentar él solo a saqueadores que buscan el botín del muelle. Su honda y su valor merecen un barco de verdad.',
    emotionalHook:
      'Reclutar a tu primer compañero tras demostrar valor juntos frente al mar.',
    objectiveText: 'Acude a la baliza de auxilio y derrota a los 3 invasores costeros.',
    goalType: 'kill',
    eventKind: 'wreck_field',
    targetCount: 3,
    enemySpawns: ['bandit_grunt', 'crab', 'bandit_thief'],
    supplyDrops: [
      { key: 'mad', amount: 4 },
      { key: 'agu', amount: 2 },
    ],
    startDialog:
      '¡Eh, capitán! ¡Yo soy el gran Usopo y tengo ocho mil hombres detrás... bueno, detrás del barril! ¡Ayúdame con estos tipos!',
    decisionPrompt:
      'Los atacantes huyen hacia el horizonte. Usopo recoge su morral de proyectiles mirando tu barco con brillo en los ojos.',
    choices: [
      {
        id: 'A',
        label: 'Invitarle a cubrir la retaguardia y mejorar su honda',
        emotionalNote: 'Usopo queda listo para reclutarse en Equipo (+5 Mad, +3 Cht, +65 Fama).',
        reward: { mad: 5, cht: 3, oro: 3 },
        xp: 65,
        fame: 65,
        crewSpeaker: 'Usopo',
        crewLine: '¡Hecho! Con mi puntería desde la cofa nadie tocará tu timón.',
        newsHeadline: 'Nuevo tirador se une a la estela de Lufro D. Marea',
        newsBody: 'Habitantes de Aldea Brisa reportan que el joven Usopo repelió una incursión junto al capitán novato.',
      },
      {
        id: 'B',
        label: 'Asegurar el muelle y repartir víveres con la aldea',
        emotionalNote: 'Ganancia moral y provisiones (+4 Veg, +3 Agu, +60 Fama).',
        reward: { veg: 4, agu: 3, oro: 2 },
        xp: 60,
        fame: 60,
        crewSpeaker: 'Vega',
        crewLine: 'Un buen tirador y una aldea agradecida: así nace una verdadera tripulación.',
        newsHeadline: 'Defensa heroica en los arrecifes de Aldea Brisa',
        newsBody: 'Lufro D. Marea y Usopo aseguraron víveres vitales tras frenar un saqueo.',
      },
    ],
  },
  {
    id: 'm1_agua_guiso',
    chapter: 'Acto I · El Restaurante Flotante',
    category: 'Historia / Tripulación',
    categoryKey: 'historia',
    tier: 1,
    title: 'Fuego en la Cocina del Mar',
    premise:
      'Corsarios famélicos asedian un bergantín-cocina flotante donde el cocinero Sanjo defiende la despensa a base de patadas relámpago, negándose a negar comida a quien respeta el mar.',
    emotionalHook:
      'Entender que un navío necesita alma, alimento caliente y honor en la cocina.',
    objectiveText: 'Rompe el asedio eliminando a los 3 corsarios que atacan el buque-cocina.',
    goalType: 'kill',
    eventKind: 'convoy_buoy',
    targetCount: 3,
    enemySpawns: ['bandit_grunt', 'bandit_thief', 'bandit_gunner'],
    supplyDrops: [
      { key: 'pez', amount: 3 },
      { key: 'veg', amount: 2 },
    ],
    startDialog:
      '¡Nadie desperdicia comida en mi cubierta! ¡Capitán, cubre babor mientras les enseño mis patadas!',
    decisionPrompt:
      'La cocina queda a salvo entre vapores aromáticos de guiso marino. Sanjo limpia su traje mirando el horizonte.',
    choices: [
      {
        id: 'A',
        label: 'Compartir una olla caliente y ofrecerle la cocina del barco',
        emotionalNote: 'Sanjo queda disponible para reclutar (+3 Guiso, +3 Pez, +75 Fama).',
        reward: { gui: 3, pez: 3, oro: 4 },
        xp: 75,
        fame: 75,
        hpDelta: 20,
        crewSpeaker: 'Sanjo',
        crewLine: '¿Un capitán que respeta la cocina y busca los mares legendarios? Cuenta con mis piernas.',
        newsHeadline: 'El cocinero Sanjo frustra un abordaje en altamar',
        newsBody: 'Testigos aseguran que ningún plato cayó al suelo durante la refriega.',
      },
      {
        id: 'B',
        label: 'Confiscar las provisiones enemigas para largas travesías',
        emotionalNote: 'Aprovisionamiento férreo (+5 Madera, +3 Carbón, +65 Fama).',
        reward: { mad: 5, car: 3, oro: 4 },
        xp: 70,
        fame: 65,
        crewSpeaker: 'Sanjo',
        crewLine: 'La despensa queda llena. Cuando quieras zarpar, búscame en el panel de Equipo.',
        newsHeadline: 'Convoy culinario libre de saqueadores',
        newsBody: 'Los piratas atacantes terminaron huyendo tras subestimar la defensa del navío.',
      },
    ],
  },
  {
    id: 'm2_piratas',
    chapter: 'Acto II · Water Seven · Astilleros Marea Alta',
    category: 'Historia / Tripulación',
    categoryKey: 'historia',
    tier: 2,
    title: 'Water Seven: El Carpintero del Casco Eterno',
    premise:
      'En los canales de Water Seven · Astilleros Marea Alta, el excéntrico ingeniero Franko defiende los diagramas del Árbol de Adán contra una cuadrilla pirata y agentes infiltrados. Debes navegar hasta Water Seven para ayudarle.',
    emotionalHook:
      'Un barco leal no es madera muerta: es el hogar que lleva el sueño de toda la banda en Water Seven.',
    objectiveText: 'Navega hasta Water Seven · Astilleros Marea Alta y derrota allí a los 4 asaltantes.',
    goalType: 'kill',
    eventKind: 'pirate_blockade',
    targetCount: 4,
    enemySpawns: ['bandit_grunt', 'bandit_gunner', 'bandit_thief', 'bandit_boss'],
    targetSpecialIslandId: 'spec_water_astillero',
    unlockSpecialIslandId: 'spec_water_astillero',
    startDialog:
      '¡SÚPER! ¡Nos atacan en los canales de Water Seven! ¡Navega hasta el astillero y ayúdame a defender los planos del Árbol de Adán!',
    decisionPrompt:
      'Los canales de Water Seven resuenan entre chispas y maderas salvadas. Franko acaricia las cuadernas de tu embarcación.',
    choices: [
      {
        id: 'A',
        label: 'Adoptar el ideal del barco-compañero y reclutar a Franko en Water Seven',
        emotionalNote: 'Reclutamiento de Franko desbloqueado (+1 Árbol de Adán, +4 Hierro, +5 Oro).',
        reward: { mad_adan: 1, hie: 4, cht: 6, oro: 5 },
        xp: 95,
        fame: 95,
        crewSpeaker: 'Franko',
        crewLine: '¡SÚPER! Desde hoy Water Seven vive en tu quilla. ¡Construiremos un buque legendario!',
        newsHeadline: 'Astillero de Water Seven resiste incursión corsaria',
        newsBody: 'Reportes navales confirman a Lufro D. Marea y al carpintero Franko protegiendo los canales del Árbol de Adán.',
      },
      {
        id: 'B',
        label: 'Priorizar blindaje de choque para embestidas navales',
        emotionalNote: 'Refuerza tecnología naval (+3 Titanio, +2 Tec, +100 Fama).',
        reward: { tit: 3, tec: 2, oro: 5 },
        xp: 95,
        fame: 100,
        crewSpeaker: 'Franko',
        crewLine: '¡Blindaje súper resistente! Reclútame en Equipo para llevar el casco al máximo.',
        newsHeadline: 'Prototipo de quilla reforzada deslumbra en Water Seven',
        newsBody: 'Lufro D. Marea estrecha lazos con el carpintero cyborg Franko tras defender los muelles.',
      },
    ],
  },
  {
    id: 'm3_leviatan',
    chapter: 'Acto III · Cartas del Nuevo Mundo',
    category: 'Historia / Tripulación',
    categoryKey: 'historia',
    tier: 2,
    title: 'La Navegante Bajo la Sombra del Leviatán',
    premise:
      'La hábil cartógrafa Nani intenta recuperar sus cartas oceánicas arrebatadas en una zona infestada por bestias abisales y corsarios avariciosos.',
    emotionalHook:
      'Sin una navegante capaz de leer tormentas traicioneras, ningún capitán sobrevive al Gran Horizonte.',
    objectiveText: 'Enfréntate a la guarida marina y abate a los 3 guardianes de las cartas.',
    goalType: 'kill',
    eventKind: 'leviathan_lair',
    targetCount: 3,
    enemySpawns: ['shark', 'kraken', 'bandit_gunner'],
    unlockSpecialIslandId: 'spec_campana_celeste',
    startDialog:
      '¡Esas corrientes van a partir el timón! ¡Despeja la ruta o perderemos el mapa hacia la Isla Celeste!',
    decisionPrompt:
      'Nani extiende los pergaminos salvados sobre el barril del timón y apunta hacia nubes lejanas en lo alto del cielo.',
    choices: [
      {
        id: 'A',
        label: 'Confiarle el Log Pose del barco y trazar rumbo a las alturas',
        emotionalNote: 'Desbloquea Isla Campana Celeste y reclutamiento de Nani (+6 Oro, +2 Cristal).',
        reward: { oro: 6, cri: 2, agu: 3 },
        xp: 110,
        fame: 110,
        crewSpeaker: 'Nani',
        crewLine: '¡Por fin un capitán que entiende que la brújula vale más que cualquier cañón!',
        newsHeadline: 'Avistan ruta ascendente hacia una isla sobre las nubes',
        newsBody: 'La cartógrafa Nani habría descifrado corrientes verticales míticas junto a Lufro D. Marea.',
      },
      {
        id: 'B',
        label: 'Cobrar tributo a los corsarios vencidos y blindar las cartas',
        emotionalNote: 'Botín áureo (+10 Oro, +1 Frag. Épico, +105 Fama).',
        reward: { oro: 10, frag_epico: 1 },
        xp: 110,
        fame: 105,
        crewSpeaker: 'Nani',
        crewLine: '¡Oro bien ganado! Reclútame en Equipo para mejorar la navegación y el botín.',
        newsHeadline: 'Cartas de navegación robadas regresan a manos libres',
        newsBody: 'Una bestia marina fue repelida durante el rescate de mapas secretos.',
      },
    ],
  },
  {
    id: 'm4_imperio',
    chapter: 'Acto IV · El Juramento de los Tres Sables',
    category: 'Historia / Tripulación',
    categoryKey: 'historia',
    tier: 3,
    title: 'Duelo Contra la Tiranía de Arena',
    premise:
      'Una espadachina implacable, Zoru, desafía sola a una guarnición corrupta inspirada en los viejos señores piratas de las dunas. Quien luche espalda con espalda con ella ganará su hoja.',
    emotionalHook:
      'La lealtad absoluta de quien jura no volver a perder antes de alcanzar el título de mejor espadachín.',
    objectiveText: 'Asalta el bastión enemigo y derrota a los 4 combatientes del imperio corsario.',
    goalType: 'kill',
    eventKind: 'siege_village',
    targetCount: 4,
    enemySpawns: ['bandit_grunt', 'bandit_gunner', 'cross_guild_enforcer', 'bandit_boss'],
    startDialog:
      'No te metas en medio si vas a estorbar... o demuestra que tu filo pesa tanto como tus palabras.',
    decisionPrompt:
      'La arena se tiñe de pólvora y acero quieto. Zoru envaina sus katanas y te observa en silencio.',
    choices: [
      {
        id: 'A',
        label: 'Sellar un pacto de ambición: seremos el mejor espadachín y el Rey Pirata',
        emotionalNote: 'Zoru queda lista para reclutar (+4 Hierro, +2 Frag. Épico, +125 Fama).',
        reward: { hie: 4, frag_epico: 2, oro: 6 },
        xp: 130,
        fame: 125,
        crewSpeaker: 'Zoru',
        crewLine: 'Si te interpones en mi sueño me cobraré el corte... pero hoy te sigo como capitán.',
        newsHeadline: 'Guarnición corsaria cae ante dos espadachines indomables',
        newsBody: 'Zoru y Lufro D. Marea desmantelaron un punto fuerte de extorsión costeña.',
      },
      {
        id: 'B',
        label: 'Repartir acero y reservas de guerra a la milicia aliada',
        emotionalNote: 'Fortalece el arsenal (+3 Titanio, +1 Frag. Épico, +120 Fama).',
        reward: { tit: 3, frag_epico: 1, oro: 7 },
        xp: 125,
        fame: 120,
        crewSpeaker: 'Vega',
        crewLine: 'Con Zoru en nuestra banda, ningún abordaje volverá a asustarnos.',
        newsHeadline: 'Victoria decisiva rompe el cerco del desierto marino',
        newsBody: 'Testigos vieron una bandera pirata desafiando a los señores de las dunas.',
      },
    ],
  },
  {
    id: 'm5_zombis',
    chapter: 'Acto V · La Niebla de las Sombras',
    category: 'Historia / Tripulación',
    categoryKey: 'historia',
    tier: 3,
    title: 'Antídoto Entre Niebla Maldita',
    premise:
      'Entre aguas envueltas por bruma espectral, el pequeño médico Choppo intenta frenar un brote de zombis de cubierta creados por un señor oscuro de las sombras.',
    emotionalHook:
      'No existe herida incurable cuando un médico valiente lucha por proteger a sus nakamas.',
    objectiveText: 'Adéntrate en el nido zombi y purga a 4 infectados y su guardián.',
    goalType: 'kill',
    eventKind: 'zombie_nest',
    targetCount: 4,
    enemySpawns: ['zombie_walker', 'zombie_spitter', 'zombie_brute', 'abysmal_necromancer'],
    unlockSpecialIslandId: 'spec_reino_sombras',
    startDialog:
      '¡N-no me asustan esos muertos vivientes! ¡Soy el doctor Choppo y no dejaré que caigas enfermo!',
    decisionPrompt:
      'La niebla cede brevemente cuando el antídoto hierve en el caldero. Choppo respira aliviado abrazando su maletín.',
    choices: [
      {
        id: 'A',
        label: 'Llevar al doctor Choppo a bordo para curar a la tripulación',
        emotionalNote: 'Desbloquea Reino de Sombras y reclutamiento de Choppo (+3 Guiso, +2 Cristal, +1 Árbol de Adán).',
        reward: { gui: 3, cri: 2, mad_adan: 1, oro: 6 },
        xp: 145,
        fame: 140,
        hpDelta: 35,
        crewSpeaker: 'Choppo',
        crewLine: '¡No creas que me hace feliz que me llames buen médico, tonto! ...Bueno, ¡zarpo contigo!',
        newsHeadline: 'Frenan plaga espectral en el umbral de la Niebla Maldita',
        newsBody: 'El médico Choppo estabilizó a marinos afectados junto a la banda de Lufro D. Marea.',
      },
      {
        id: 'B',
        label: 'Extraer muestras abisales del brote para medicina de guerra',
        emotionalNote: 'Suministros raros (+2 Frag. Épico, +2 Cristal, +135 Fama).',
        reward: { frag_epico: 2, cri: 2, agu: 4 },
        xp: 140,
        fame: 135,
        crewSpeaker: 'Choppo',
        crewLine: '¡Con estas muestras salvaré muchas vidas desde tu barco!',
        newsHeadline: 'Cura improvisada frena avance zombi en aguas brumosas',
        newsBody: 'Navegantes agradecen el coraje médico en la frontera espectral.',
      },
    ],
  },
  {
    id: 'm5b_broko_huesos',
    chapter: 'Acto Vb · Barco-Isla Reino de Sombras',
    category: 'Historia / Tripulación',
    categoryKey: 'historia',
    tier: 3,
    title: 'La Última Melodía del Esqueleto',
    premise:
      'Entre la bruma del Barco-Isla Reino de Sombras resuena un violín solitario: es Broko, un esqueleto caballeroso que lucha por recuperar su sombra y unirse a una banda libre.',
    emotionalHook:
      'Incluso tras perderlo todo excepto los huesos, la música mantiene viva la promesa de volver a navegar.',
    objectiveText: 'Navega hasta el Barco-Isla Reino de Sombras y derrota a los 4 guardianes espectrales.',
    goalType: 'kill',
    eventKind: 'zombie_nest',
    targetCount: 4,
    enemySpawns: ['zombie_walker', 'zombie_spitter', 'zombie_brute', 'abysmal_necromancer'],
    targetSpecialIslandId: 'spec_reino_sombras',
    unlockSpecialIslandId: 'spec_reino_sombras',
    startDialog:
      '¡Yohohoho! ¡Un capitán de verdad en esta niebla! ¡Ayúdame a vencer a estos espectros en el Reino de Sombras y tocaré para tu banda!',
    decisionPrompt:
      'Con el nigromante abatido, las sombras regresan a su dueño. Broko ajusta su sombrero de copa e inclina su bastón-estoque.',
    choices: [
      {
        id: 'A',
        label: 'Invitar al músico esqueleto Broko a tocar en nuestra cubierta',
        emotionalNote: 'Reclutamiento de Broko desbloqueado (+2 Cristal, +1 Frag. Épico, +8 Oro).',
        reward: { cri: 2, frag_epico: 1, oro: 8 },
        xp: 165,
        fame: 155,
        staminaDelta: 35,
        crewSpeaker: 'Broko',
        crewLine: '¡Yohohoho! ¡Estoy tan feliz que se me salen las lágrimas... aunque no tengo ojos!',
        newsHeadline: 'Ecos de violín rompen la maldición del Reino de Sombras',
        newsBody: 'Un esqueleto músico llamado Broko se habría aliado con la tripulación de Lufro D. Marea.',
      },
      {
        id: 'B',
        label: 'Asegurar las arcas oscuras y partituras antiguas del barco-isla',
        emotionalNote: 'Botín espectral (+3 Frag. Épico, +6 Titanio, +150 Fama).',
        reward: { frag_epico: 3, tit: 3, oro: 7 },
        xp: 160,
        fame: 150,
        crewSpeaker: 'Broko',
        crewLine: '¡Un trato cabal! Búscame en el panel de Equipo cuando quieras buena música y acero veloz.',
        newsHeadline: 'Tesoros ocultos rescatados dentro de la Niebla Maldita',
        newsBody: 'Exploradores limpiaron el Barco-Isla Reino de Sombras tras intensa refriega.',
      },
    ],
  },
  {
    id: 'm6_ruinas_marina',
    chapter: 'Acto VI · El Tribunal del Juicio y el Siglo Vacío',
    category: 'Historia / Tripulación',
    categoryKey: 'historia',
    tier: 4,
    title: 'Llamas en el Bastión del Juicio',
    premise:
      'El Gobierno Mundial custodia a la arqueóloga Robina —única lectora de los Monolitos Antiguos— tras las puertas de una fortaleza naval. "¡Quiero vivir!" resuena sobre el mar.',
    emotionalHook:
      'Declarar la guerra abierta al orden injusto para salvar la libertad de un solo compañero.',
    objectiveText: 'Asalta el repetidor naval y vence a los 4 agentes del Tribunal y La Marina.',
    goalType: 'kill',
    eventKind: 'hacker_relay',
    targetCount: 4,
    enemySpawns: ['marine_captain', 'gov_agent', 'marine_vice_admiral', 'bounty_hunter'],
    unlockSpecialIslandId: 'spec_bastion_juicio',
    startDialog:
      '¡Robina! ¡Dinos de una vez que quieres vivir y navegar libre con nosotros por todo el océano!',
    decisionPrompt:
      'Con la bandera del Gobierno ardiendo a tus espaldas, Robina extiende su mano entre pétalos etéreos.',
    choices: [
      {
        id: 'A',
        label: 'Declarar libertad total y descifrar los Monolitos con Robina',
        emotionalNote: 'Desbloquea Bastión del Juicio y recluta a Robina (+2 Árbol de Adán, +1 Frag. Legendario, +180 Fama).',
        reward: { mad_adan: 2, frag_legendario: 1, tec: 3, oro: 12 },
        xp: 195,
        fame: 180,
        bountyDelta: 22000000,
        crewSpeaker: 'Robina',
        crewLine: '¡Quiero vivir! Llévame al mar contigo, capitán, y leeremos la verdad del Siglo Vacío.',
        newsHeadline: '¡ESCÁNDALO MUNDIAL! Queman el estandarte en el Bastión del Juicio',
        newsBody: 'El Gobierno Mundial eleva de inmediato la recompensa de Lufro D. Marea tras rescatar a Robina.',
      },
      {
        id: 'B',
        label: 'Copiar los archivos cifrados del Gobierno antes de retirarse',
        emotionalNote: 'Botín técnico y mítico (+2 Árbol de Adán, +4 Tec, +175 Fama).',
        reward: { mad_adan: 2, tec: 4, frag_epico: 3, oro: 10 },
        xp: 190,
        fame: 175,
        bountyDelta: 18000000,
        crewSpeaker: 'Robina',
        crewLine: 'Estos registros señalan el camino a la Isla de la Forja Cerrada.',
        newsHeadline: 'Fuga imposible desde la prisión judicial marina',
        newsBody: 'Agentes élite no lograron retener a la erudita de los glifos antiguos.',
      },
    ],
  },
  {
    id: 'm7_alianza_revolucionaria',
    chapter: 'Acto VII · La Bandera del Alba Libre',
    category: 'Historia / Revolución',
    categoryKey: 'historia',
    tier: 5,
    title: 'Timonel del Alba Revolucionaria',
    premise:
      'En una isla asediada por flotas imperiales y sicarios del Consorcio Cruzado, el caballero marino Jinbo combate junto a mensajeros del Ejército del Alba Libre —liderado por Dragón D. Marea— para abrir la ruta al Nuevo Mundo.',
    emotionalHook:
      'Unir la fuerza de un antiguo guerrero del mar con la llama libertadora que sacude los cimientos del mundo.',
    objectiveText: 'Rompe el cerco derrotando a los 4 comandantes enemigos y caza-recompensas.',
    goalType: 'kill',
    eventKind: 'pirate_blockade',
    targetCount: 4,
    enemySpawns: ['marine_vice_admiral', 'cross_guild_enforcer', 'gov_agent', 'marine_admiral'],
    unlockSpecialIslandId: 'spec_pais_forja',
    startDialog:
      '¡Soy Jinbo, timonel de los mares profundos! Dragón D. Marea confía en tu estela; ¡rompamos este bloqueo!',
    decisionPrompt:
      'Los navíos enemigos se retiran bajo el viento verde de la tormenta. Jinbo brinda con sake marino y los revolucionarios liberan el puerto.',
    choices: [
      {
        id: 'A',
        label: 'Sellar la copa de lealtad y reclutar a Jinbo al timón',
        emotionalNote: 'Desbloquea País de la Forja Cerrada y recluta a Jinbo (+3 Árbol de Adán, +2 Frag. Divino).',
        reward: { mad_adan: 3, frag_divino: 2, frag_legendario: 2, oro: 16 },
        xp: 250,
        fame: 240,
        bountyDelta: 35000000,
        crewSpeaker: 'Jinbo',
        crewLine: '¡Cuando quien sirve al futuro Rey de los Piratas lleva el timón, no teme ni a un Almirante!',
        newsHeadline: 'Alba Libre y Lufro D. Marea rompen bloqueo de alto rango',
        newsBody: 'Reporteros de campo captaron al caballero marino Jinbo luchando junto a la tripulación rebelde.',
      },
      {
        id: 'B',
        label: 'Entregar armas capturadas al Ejército del Alba Libre',
        emotionalNote: 'Impulsa la liberación de islas (+2 Árbol de Adán, +2 Frag. Nuclear, +250 Fama).',
        reward: { mad_adan: 2, nuc_frag: 2, frag_legendario: 2, oro: 18 },
        xp: 245,
        fame: 250,
        bountyDelta: 28000000,
        crewSpeaker: 'Vega',
        crewLine: 'Tu padre Dragón D. Marea sigue liberando islas desde las sombras... algún día nuestros rumbos se cruzarán.',
        newsHeadline: 'Ofensiva conjunta debilita las rutas del Gobierno Mundial',
        newsBody: 'Las operaciones del Ejército del Alba Libre toman impulso en todo el cuadrante.',
      },
    ],
  },
  {
    id: 'boya_nombres',
    chapter: 'Capítulo I · Rescate y Memoria',
    category: 'Historia / Rescate',
    categoryKey: 'historia',
    tier: 1,
    title: 'La Boya de los Nombres',
    premise:
      'Una señal de auxilio antigua sigue repitiéndose en aguas acechadas por bestias marinas. Al llegar encuentras los restos de un convoy mercante y las cartas de quienes intentaron cruzar las rutas prohibidas.',
    emotionalHook:
      'Decidir si arriesgar el casco y la tripulación por recuperar cartas y tesoros de navegantes perdidos, o asegurar primero a tu banda.',
    objectiveText: 'Navega hasta la Boya del Convoy y despeja las 3 bestias marinas que la rodean.',
    goalType: 'kill',
    eventKind: 'convoy_buoy',
    targetCount: 3,
    enemySpawns: ['crab', 'shark', 'crab'],
    supplyDrops: [
      { key: 'mad', amount: 4 },
      { key: 'agu', amount: 2 },
    ],
    startDialog:
      'La boya sigue emitiendo nombres de marinos libres... Los restos del convoy están rodeados de bestias.',
    decisionPrompt:
      'Las criaturas han sido repelidas, pero el oleaje golpea los restos del convoy. ¿Qué ordenas hacer con las bitácoras y recuerdos de los marinos?',
    choices: [
      {
        id: 'A',
        label: 'Arriesgar el casco y rescatar las bitácoras y reliquias',
        emotionalNote: 'Honras la voluntad de los navegantes aunque el casco cruja (-14 Casco).',
        hullDelta: -14,
        reward: { oro: 4, tec: 2, cht: 4 },
        xp: 75,
        fame: 85,
        crewSpeaker: 'Vega',
        crewLine:
          'Cada nombre rescatado pesa en la historia... pero nadie olvidará que zarparon libres.',
        newsHeadline: 'Rescatan bitácoras del Convoy Libre en La Boya de los Nombres',
        newsBody:
          'Entre arrecifes bravos y maderas partidas, una tripulación novata recuperó cartas perdidas del gran océano.',
      },
      {
        id: 'B',
        label: 'Priorizar a los vivos, sellar el casco y recoger solo víveres rápidos',
        emotionalNote: 'El barco sobrevive íntegro (+22 Casco, +15 ST), manteniendo el rumbo firme.',
        hullDelta: 22,
        staminaDelta: 15,
        reward: { veg: 3, agu: 3 },
        xp: 45,
        fame: 35,
        crewSpeaker: 'Vega',
        crewLine:
          'Dejamos sus nombres bajo la corriente para que nosotros sigamos navegando hacia el horizonte.',
        newsHeadline: 'Maniobra limpia en La Boya de los Nombres',
        newsBody:
          'Una embarcación logró escapar de la zona de auxilio poniendo a salvo a toda su tripulación.',
      },
    ],
  },
  {
    id: 'pan_tormenta',
    chapter: 'Capítulo II · Suministros y Moral',
    category: 'Historia / Moral',
    categoryKey: 'historia',
    tier: 2,
    title: 'Pan en Medio de la Tormenta',
    premise:
      'Una Corriente de Suministros arrastra víveres escasos, pero una banda de saqueadores desesperados —marineros arruinados por los impuestos portuarios— intenta tomarlos.',
    emotionalHook:
      'Enfrentarte a rivales empujados por el hambre de los puertos bloqueados.',
    objectiveText: 'Detén el asalto de los 3 saqueadores en los restos flotantes.',
    goalType: 'kill',
    eventKind: 'wreck_field',
    targetCount: 3,
    enemySpawns: ['bandit_grunt', 'bandit_thief', 'bandit_grunt'],
    supplyDrops: [
      { key: 'veg', amount: 2 },
      { key: 'pez', amount: 2 },
      { key: 'mad', amount: 3 },
    ],
    startDialog:
      'Esos corsarios llevan enseñas rotas de un puerto arruinado por tributos reales... ¡Están desesperados!',
    decisionPrompt:
      'Los asaltantes están vencidos y observan desde el agua las últimas frutas y víveres frescos. ¿Qué decides hacer con la carga?',
    choices: [
      {
        id: 'A',
        label: 'Compartir raciones para que puedan llegar a puerto',
        emotionalNote: 'Cedes -2 Veg y -2 Pez, pero ganas el respeto de las islas libres.',
        cost: { veg: 2, pez: 2 },
        reward: { oro: 3, cri: 1 },
        xp: 65,
        fame: 95,
        coraliaRelationDelta: 12,
        crewSpeaker: 'Nani',
        crewLine:
          'Nos cuesta comida y algo de ganancia hoy, pero con aliados en el mar vale el doble.',
        newsHeadline: 'Gesto noble en medio de la tormenta de suministros',
        newsBody:
          'En lugar de rematar a rivales hambrientos, un capitán compartió víveres en plena disputa.',
      },
      {
        id: 'B',
        label: 'Asegurar toda la carga para tu banda sin mirar atrás',
        emotionalNote: 'Llenas la despensa (+3 Guiso, +4 Mad, +3 Oro), ganando reputación temida.',
        reward: { gui: 3, mad: 4, oro: 3 },
        xp: 55,
        fame: 30,
        crewSpeaker: 'Zoru',
        crewLine:
          'En estos mares quien gana la batalla se queda el botín. Buen corte, capitán.',
        newsHeadline: 'Disputa feroz por cargamento de alimentos a la deriva',
        newsBody:
          'Corsarios perdieron un valioso botín flotante frente a una banda implacable.',
      },
    ],
  },
  {
    id: 'canto_casco',
    chapter: 'Capítulo III · Reyes del Mar y Tensión',
    category: 'Historia / Reyes del Mar',
    categoryKey: 'historia',
    tier: 3,
    title: 'El Canto Bajo el Casco',
    premise:
      'Un coloso abisal rodea la ruta. No ataca de inmediato; parece estudiar la quilla, agitar las corrientes y poner a prueba el temple de quienes van a bordo.',
    emotionalHook:
      'El respeto silencioso ante los señores gigantes del océano mientras la banda mantiene los nervios de acero.',
    objectiveText: 'Navega hasta la Guarida del Rey del Mar y derrota al coloso que acecha la ruta.',
    goalType: 'kill',
    eventKind: 'leviathan_lair',
    targetCount: 1,
    enemySpawns: ['kraken'],
    startDialog:
      '¡Escuchen ese rugido bajo las tablas! Un coloso de los mares profundos nos estudia desde abajo...',
    decisionPrompt:
      'La presión del gigante hace crujir cada viga de madera mientras todos aguantan la respiración. ¿Cómo cierras este encuentro?',
    choices: [
      {
        id: 'A',
        label: 'Apagar luces, templar los nervios y cuidar a la tripulación',
        emotionalNote: 'Gastas -18 ST manteniendo la calma, recuperas +30 HP y fortaleces al equipo.',
        staminaDelta: -18,
        hpDelta: 30,
        reward: { cri: 2, agu: 3 },
        xp: 85,
        fame: 80,
        crewSpeaker: 'Usopo',
        crewLine:
          '¡Uff! Cuando apagamos las linternas y escuchamos al monstruo pasar... casi me da algo, ¡pero vencimos!',
        newsHeadline: 'Sobreviven al encuentro con un señor de las profundidades',
        newsBody:
          'Una tripulación resistió el acecho abisal sin perder la calma ni hundir su navío.',
      },
      {
        id: 'B',
        label: 'Descargar toda la pólvora contra la sombra gigante',
        emotionalNote: 'Extraes valioso botín (+2 Titanio, +5 Oro, +1 Cristal) pero el golpe daña -22 Casco.',
        hullDelta: -22,
        reward: { tit: 2, oro: 5, cri: 1 },
        xp: 105,
        fame: 95,
        crewSpeaker: 'Franko',
        crewLine:
          '¡Súper disparo! Le arrancamos escamas duras como titanio, aunque medio casco casi cruje.',
        newsHeadline: 'Cañonazo brutal contra monstruo marino deja restos de titanio',
        newsBody:
          'El estruendo resonó leguas enteras cuando un navío desafió directamente al Canto Bajo el Casco.',
      },
    ],
  },
  {
    id: 'deuda_tierra',
    chapter: 'Capítulo IV · Conspiración y Libertad',
    category: 'Historia / Piratería',
    categoryKey: 'historia',
    tier: 4,
    title: 'Deuda de Puerto Libre',
    premise:
      'Aparece un contrabandista con cartas marinas valiosas sobre islas ocultas, pero vendió en secreto a una aldea entera a flotas corruptas.',
    emotionalHook:
      'Elegir entre cartas estratégicas para tu aventura o saldar la deuda con quienes sufrieron su traición.',
    objectiveText: 'Neutraliza a los 3 escoltas del traficante en el Bloqueo Pirata.',
    goalType: 'kill',
    eventKind: 'pirate_blockade',
    targetCount: 3,
    enemySpawns: ['bandit_gunner', 'bandit_thief', 'bandit_gunner'],
    startDialog:
      '¡Ese hombre vendió las cartas de un puerto libre por un puñado de oro! ¡Sus escoltas abren fuego!',
    decisionPrompt:
      'El informante yace acorralado ofreciendo mapas secretos del Siglo Vacío a cambio de su libertad, mientras Vega exige justicia por la aldea vendida.',
    choices: [
      {
        id: 'A',
        label: 'Aceptar sus mapas y piezas para acelerar la travesía',
        emotionalNote: 'Pragmatismo puro (+2 Tec, +5 Oro, +1 Cri), logrando ventaja táctica.',
        reward: { tec: 2, oro: 5, cri: 1 },
        xp: 70,
        fame: 40,
        crewSpeaker: 'Sanjo',
        crewLine:
          'Estas cartas abrirán rutas nuevas... aunque no me agrada hacer tratos con alguien así.',
        newsHeadline: 'Pacto discreto por rutas secretas de altamar',
        newsBody:
          'Rumores portuarios aseguran que un informante compró su libertad entregando cartas antiguas.',
      },
      {
        id: 'B',
        label: 'Negar el trato y saldar la deuda moral por la aldea libre',
        emotionalNote: 'Rechazas su soborno, recuperas hierro (+4 Hierro, +1 Frag. Épico, +110 Fama).',
        reward: { hie: 4, mad: 4, cel_frag: 1 },
        xp: 95,
        fame: 110,
        crewSpeaker: 'Vega',
        crewLine:
          'La verdadera libertad pirata no se compra traicionando amigos. Hoy el mar hace justicia.',
        newsHeadline: 'Ajuste de cuentas por la traición de Puerto Libre',
        newsBody:
          'El Correo confirma que un traficante corrupto fue derrotado en altamar por la banda de Lufro D. Marea.',
      },
    ],
  },
  {
    id: 'planos_aegis_solis',
    chapter: 'Capítulo V · Planos del Arma Ancestral',
    category: 'Historia / Arma Ancestral',
    categoryKey: 'historia',
    tier: 4,
    title: 'Los Planos Perdidos del Aegis Solis',
    premise:
      'Un repetidor hundido guarda los planos originales del "Aegis Solis", un buque-arma ancestral de los mares olvidados. Franko afirma que, combinándolo con madera de Árbol de Adán, nuestro barco superará a las flotas de la Marina.',
    emotionalHook:
      'La promesa de Franko de construir un navío capaz de proteger a toda la banda hasta el final de los mares.',
    objectiveText: 'Recupera los planos ancestrales derrotando a la escolta del Repetidor Hundido.',
    goalType: 'kill',
    eventKind: 'hacker_relay',
    targetCount: 4,
    enemySpawns: ['marine_captain', 'hacker_corsair', 'gov_agent', 'bandit_boss'],
    startDialog:
      '¡SÚPER! ¡Esos planos pertenecen al legendario navío Aegis Solis! No dejes que el Gobierno los queme.',
    decisionPrompt:
      'Los planos cifrados brillan en la cubierta mientras la Marina estrecha el cerco. ¿Cómo calibras el núcleo del diseño?',
    choices: [
      {
        id: 'A',
        label: 'Priorizar la armadura solar de Árbol de Adán con Franko',
        emotionalNote: 'Recibes +3 Árbol de Adán, +2 Titanio y avanzas el despertar del Navío Ancestral.',
        reward: { mad_adan: 3, tit: 2, frag_epico: 4 },
        xp: 140,
        fame: 130,
        crewSpeaker: 'Franko',
        crewLine:
          '¡SÚPER! Con estos esquemas y madera de Adán, nuestro barco será un auténtico Arma Ancestral.',
        newsHeadline: 'Rumores sobre planos de un navío ancestral perdido',
        newsBody:
          'Fuentes de inteligencia alertan que la banda de Lufro D. Marea rescató pergaminos navales prohibidos.',
      },
      {
        id: 'B',
        label: 'Calibrar primero el Cañón Solar del mascarón',
        emotionalNote: 'Recibes +2 Árbol de Adán, +2 Frag. Legendario y +3 Tecnología.',
        reward: { mad_adan: 2, frag_legendario: 2, tec: 3 },
        xp: 155,
        fame: 145,
        crewSpeaker: 'Vega',
        crewLine:
          'Si este barco llega a despertar ese cañón solar, ni diez Almirantes nos detendrán.',
        newsHeadline: 'Tensión naval por tecnología ofensiva del Siglo Perdido',
        newsBody:
          'El Correo reporta un enfrentamiento decisivo por el control de un prototipo de artillería solar.',
      },
    ],
  },
  {
    id: 'despertar_aegis_solis',
    chapter: 'Capítulo VI · Despertar Ancestral',
    category: 'Historia / Arma Ancestral',
    categoryKey: 'historia',
    tier: 5,
    title: 'La Prueba del Navío Ancestral',
    premise:
      'Con la tripulación lista y la energía del Árbol de Adán resonando en la quilla, una flota de élite intenta hundir el prototipo antes de su despertar definitivo.',
    emotionalHook:
      'Tu barco ya no es una simple balsa: es el hogar vivo y el escudo supremo de toda tu tripulación.',
    objectiveText: 'Supera la prueba del Bloqueo Ancestral derrotando a los comandantes enemigos.',
    goalType: 'kill',
    eventKind: 'pirate_blockade',
    targetCount: 4,
    enemySpawns: ['marine_vice_admiral', 'gov_agent', 'bandit_boss', 'hacker_corsair'],
    startDialog:
      '¡Todo el mundo a cubierta! ¡Si superamos este bloqueo, despertaremos la fuerza del Aegis Solis!',
    decisionPrompt:
      'La proa vibra con luz dorada mientras el enemigo retrocede. ¿Qué juramento sella el barco ante el mar?',
    choices: [
      {
        id: 'A',
        label: 'Consagrar el navío como Escudo Eterno de la Banda',
        emotionalNote: '+4 Árbol de Adán, +3 Frag. Divino, +250 Fama.',
        reward: { mad_adan: 4, frag_divino: 3, oro: 18 },
        xp: 220,
        fame: 250,
        crewSpeaker: 'Franko',
        crewLine:
          '¡ESTE BARCO ES INVENCIBLE! Ahora mejora los 6 módulos en la pestaña Navío para despertar el Aegis Solis.',
        newsHeadline: 'Nace un buque temido en todos los cuadrantes',
        newsBody:
          'Testigos afirman haber visto una estela solar surcando los mares bajo la bandera de Lufro D. Marea.',
      },
      {
        id: 'B',
        label: 'Liberar toda la potencia del Núcleo del Horizonte',
        emotionalNote: '+3 Árbol de Adán, +3 Frag. Nuclear, +3 Frag. Legendario, +260 Fama.',
        reward: { mad_adan: 3, nuc_frag: 3, frag_legendario: 3, cel_frag: 2 },
        xp: 240,
        fame: 260,
        crewSpeaker: 'Zoru',
        crewLine:
          'Un barco digno del Rey de los Piratas. Ahora vamos por la gloria de One Pice.',
        newsHeadline: 'Alarma roja: energía ancestral detectada en altamar',
        newsBody:
          'La Marina eleva su alerta tras confirmar el surgimiento de un buque capaz de igualar a un Arma Ancestral.',
      },
    ],
  },
  {
    id: 'codex_celestial_bell',
    chapter: 'Códice Celeste · La Campana de Oro',
    category: 'Historia / Isla Mítica',
    categoryKey: 'historia',
    tier: 4,
    title: 'Eco de la Campana Sobre las Nubes',
    premise:
      'En las alturas de la Isla Campana Celeste, un déspota eléctrico reclama la energía astral mientras los habitantes anhelan escuchar de nuevo la campana dorada.',
    emotionalHook:
      'Hacer sonar la promesa ancestral a través de las nubes para probar que la ciudad dorada existe.',
    objectiveText: 'Vence a los 4 guardianes celestes y libera la campana sagrada.',
    goalType: 'kill',
    eventKind: 'hacker_relay',
    targetCount: 4,
    enemySpawns: ['abysmal_knight', 'abysmal_siren', 'hacker_corsair', 'abysmal_empress'],
    unlockSpecialIslandId: 'spec_archipielago_burbujas',
    startDialog:
      '¡La campana lleva siglos muda sobre las nubes! ¡Vamos a hacer que su eco llegue hasta el mar azul!',
    decisionPrompt:
      'La vibración dorada despeja las nubes tormentosas y revela fragmentos sagrados del viejo mundo.',
    choices: [
      {
        id: 'A',
        label: 'Tañer la Campana de Oro y recoger fragmentos celestiales',
        emotionalNote: '+3 Frag. Celestial, +2 Árbol de Adán, +210 Fama.',
        reward: { cel_frag: 3, mad_adan: 2, oro: 14 },
        xp: 210,
        fame: 210,
        crewSpeaker: 'Nani',
        crewLine: '¡Escucha ese sonido! Ahora todo el océano sabe que la isla celestial es real.',
        newsHeadline: '¡CAMPANADA DESDE EL CIELO! Misterioso tañido dorado sobre el mar',
        newsBody: 'Fotógrafos de campo captaron un resplandor dorado descendiendo de nubes sólidas.',
      },
      {
        id: 'B',
        label: 'Extraer condensadores eléctricos del templo celestial',
        emotionalNote: '+3 Tec, +2 Frag. Divino, +2 Árbol de Adán.',
        reward: { tec: 3, frag_divino: 2, mad_adan: 2, oro: 12 },
        xp: 205,
        fame: 195,
        crewSpeaker: 'Franko',
        crewLine: '¡SÚPER energía! Con esto nuestras baterías del buque rugirán como truenos.',
        newsHeadline: 'Anomalía atmosférica tras combate en alturas celestes',
        newsBody: 'Navegantes reportan descargas eléctricas puras disipadas tras un choque épico.',
      },
    ],
  },
  {
    id: 'codex_wano_forja',
    chapter: 'Códice de la Forja · Liberación del País Cerrado',
    category: 'Historia / Isla Mítica',
    categoryKey: 'historia',
    tier: 5,
    title: 'Amanecer en el País de la Forja Cerrada',
    premise:
      'Tras muros volcánicos y glaciares, una alianza de tiranos y el Consorcio Cruzado someten a los últimos herreros capaces de trabajar el Árbol de Adán y metales divinos.',
    emotionalHook:
      'Abrir las fronteras cerradas al amanecer cumpliendo la promesa a un pueblo oprimido.',
    objectiveText: 'Derrota a los 5 campeones que custodian la fragua ancestral.',
    goalType: 'kill',
    eventKind: 'siege_village',
    targetCount: 5,
    enemySpawns: ['cross_guild_enforcer', 'abysmal_behemoth', 'bounty_hunter', 'abysmal_sovereign', 'bandit_boss'],
    unlockSpecialIslandId: 'spec_archipielago_dulce',
    startDialog:
      '¡Llevan veinte años ocultando el sol tras humo de forjas esclavas! ¡Hoy abrimos estas fronteras!',
    decisionPrompt:
      'Los yunques milenarios quedan libres y los herreros entregan la madera sagrada guardada durante generaciones.',
    choices: [
      {
        id: 'A',
        label: 'Forjar la Promesa del Nuevo Amanecer junto a los herreros',
        emotionalNote: '+4 Árbol de Adán, +3 Frag. Divino, +2 Frag. Nuclear, +300 Fama.',
        reward: { mad_adan: 4, frag_divino: 3, nuc_frag: 2, oro: 22 },
        xp: 290,
        fame: 300,
        bountyDelta: 45000000,
        crewSpeaker: 'Zoru',
        crewLine: 'Acero digno de leyendas. Nuestro capitán camina ya como un Emperador del Mar.',
        newsHeadline: '¡FRONTERAS ABIERTAS! Cae el régimen cerrado de la Forja Ancestral',
        newsBody: 'Reporteros de campo confirman la victoria de Lufro D. Marea sobre fuerzas combinadas.',
      },
      {
        id: 'B',
        label: 'Repartir los almacenes secretos de alimentos y acero a la población',
        emotionalNote: '+3 Árbol de Adán, +5 Guiso, +4 Titanio, +290 Fama.',
        reward: { mad_adan: 3, gui: 5, tit: 4, frag_legendario: 3, oro: 18 },
        xp: 280,
        fame: 290,
        bountyDelta: 40000000,
        crewSpeaker: 'Lufro D. Marea',
        crewLine: '¡Cuando ganemos esta guerra, haremos un banquete tan grande que todos coman hasta reventar!',
        newsHeadline: 'Banquete de libertad sacude las rutas del Nuevo Mundo',
        newsBody: 'Los puertos vecinos celebran la reapertura comercial tras caer la tiranía industrial.',
      },
    ],
  },
];

interface CategoryBlueprint {
  categoryKey: MissionCategory;
  count: number;
  eventKinds: MissionEventKind[];
  goalTypes: MissionGoalType[];
  adjectives: string[];
  nouns: string[];
  locations: string[];
  spawnsByTier: Record<1 | 2 | 3 | 4 | 5, EnemyKind[]>;
  speakers: string[];
}

const BLUEPRINTS: CategoryBlueprint[] = [
  {
    categoryKey: 'historia',
    count: 24,
    eventKinds: ['convoy_buoy', 'wreck_field', 'pirate_blockade', 'leviathan_lair'],
    goalTypes: ['kill', 'explore', 'visit'],
    adjectives: ['Silencioso', 'Último', 'Olvidado', 'Salado', 'Roto', 'Eterno', 'Oscuro', 'Valiente'],
    nouns: ['Faro', 'Testamento', 'Muelle', 'Pabellón', 'Juramento', 'Diario', 'Sendero', 'Eco'],
    locations: ['del Este', 'de la Ceniza', 'del Canal Viejo', 'del Horizonte', 'de Niebla Roja', 'del Estrecho'],
    spawnsByTier: {
      1: ['crab', 'bandit_grunt'],
      2: ['bandit_grunt', 'shark', 'bandit_thief'],
      3: ['bandit_gunner', 'zombie_walker', 'kraken'],
      4: ['bandit_boss', 'hacker_jammer', 'leviathan_baby'],
      5: ['leviathan_adult', 'bandit_boss', 'hacker_corsair'],
    },
    speakers: ['Vega', 'Nani', 'Sanjo', 'Zoru'],
  },
  {
    categoryKey: 'imperio',
    count: 30,
    eventKinds: ['siege_village', 'convoy_buoy', 'pirate_blockade'],
    goalTypes: ['build', 'age', 'visit'],
    adjectives: ['Férreo', 'Soberano', 'Imperial', 'Real', 'Dorado', 'Blindado', 'Próspero', 'Invicto'],
    nouns: ['Bastión', 'Ciudadela', 'Muro', 'Molino', 'Cuartel', 'Mercado', 'Astillero', 'Estandarte'],
    locations: ['de Costa Libre', 'del Principado', 'del Reino Norte', 'de Hierro', 'del Santuario', 'de Bruma'],
    spawnsByTier: {
      1: ['crab', 'bandit_grunt'],
      2: ['bandit_grunt', 'bandit_thief'],
      3: ['bandit_gunner', 'bandit_grunt', 'bandit_thief'],
      4: ['bandit_boss', 'bandit_gunner', 'hacker_siphoner'],
      5: ['bandit_boss', 'bandit_boss', 'hacker_corsair'],
    },
    speakers: ['Sanjo', 'Vega', 'Franko'],
  },
  {
    categoryKey: 'caza',
    count: 30,
    eventKinds: ['leviathan_lair', 'wreck_field'],
    goalTypes: ['kill', 'visit'],
    adjectives: ['Abisal', 'Colosal', 'Hambriento', 'Salino', 'Ancestral', 'Tóxico', 'Feroz', 'Titánico'],
    nouns: ['Depredador', 'Tentáculo', 'Rey del Mar', 'Escualo', 'Kraken', 'Sombra', 'Fauce', 'Colmillo'],
    locations: ['de la Fosa', 'del Arrecife Negro', 'de Aguas Rojas', 'del Abismo Sur', 'del Remolino', 'del Cráter'],
    spawnsByTier: {
      1: ['crab', 'jelly', 'crab'],
      2: ['shark', 'shark', 'crab'],
      3: ['kraken', 'shark', 'leviathan_baby'],
      4: ['leviathan_adult', 'kraken', 'shark'],
      5: ['leviathan_elder', 'leviathan_adult', 'kraken'],
    },
    speakers: ['Franko', 'Zoru', 'Usopo'],
  },
  {
    categoryKey: 'piratas',
    count: 32,
    eventKinds: ['pirate_blockade', 'siege_village'],
    goalTypes: ['kill', 'clear_camp'],
    adjectives: ['Escarlata', 'Maldito', 'Corsario', 'Implacable', 'Sanguinario', 'Negro', 'Traicionero', 'Astuto'],
    nouns: ['Blasón', 'Abordaje', 'Bloqueo', 'Garfio', 'Cañón', 'Motín', 'Escuadrón', 'Fuerte'],
    locations: ['de la Hermandad', 'de Cala Roja', 'del Ojo Negro', 'de Pólvora', 'del Paso Sur', 'de Barlovento'],
    spawnsByTier: {
      1: ['bandit_grunt', 'bandit_thief'],
      2: ['bandit_grunt', 'bandit_gunner', 'bandit_thief'],
      3: ['bandit_gunner', 'bandit_boss', 'bandit_thief'],
      4: ['bandit_boss', 'bandit_gunner', 'bandit_gunner', 'bandit_thief'],
      5: ['bandit_boss', 'bandit_boss', 'bandit_gunner', 'hacker_corsair'],
    },
    speakers: ['Zoru', 'Vega', 'Franko'],
  },
  {
    categoryKey: 'zombis',
    count: 28,
    eventKinds: ['zombie_nest', 'siege_village'],
    goalTypes: ['kill', 'visit'],
    adjectives: ['Putrefacto', 'Lázaro', 'Infectado', 'Cadavérico', 'Tóxico', 'Podrido', 'Sombrío', 'Cenizo'],
    nouns: ['Brote', 'Nido', 'Osario', 'Marea', 'Cementerio', 'Peste', 'Clamor', 'Enjambre'],
    locations: ['de Bahía Muerta', 'de Cayo Lázaro', 'de la Necrópolis', 'del Pantano', 'de la Fosa', 'de Salina'],
    spawnsByTier: {
      1: ['zombie_walker', 'zombie_walker'],
      2: ['zombie_walker', 'zombie_spitter', 'zombie_walker'],
      3: ['zombie_brute', 'zombie_walker', 'zombie_spitter'],
      4: ['zombie_brute', 'zombie_brute', 'zombie_spitter', 'zombie_walker'],
      5: ['zombie_brute', 'zombie_brute', 'zombie_spitter', 'leviathan_baby'],
    },
    speakers: ['Nani', 'Sanjo', 'Vega'],
  },
  {
    categoryKey: 'hackers',
    count: 26,
    eventKinds: ['hacker_relay', 'convoy_buoy'],
    goalTypes: ['kill', 'collect'],
    adjectives: ['Cifrado', 'Interferido', 'Eléctrico', 'Fantasma', 'Pirateado', 'Táctico', 'Binario', 'Oculto'],
    nouns: ['Satélite', 'Repetidor', 'Enlace', 'Radar', 'Protocolo', 'Jammer', 'Núcleo', 'Faro'],
    locations: ['del Antiguo Mundo', 'de Frecuencia Cero', 'de Torre Alta', 'del Sector Delta', 'de Onda Muerta', 'del Búnker'],
    spawnsByTier: {
      1: ['hacker_jammer', 'bandit_thief'],
      2: ['hacker_jammer', 'hacker_siphoner'],
      3: ['hacker_siphoner', 'hacker_corsair', 'hacker_jammer'],
      4: ['hacker_corsair', 'hacker_corsair', 'hacker_siphoner'],
      5: ['hacker_corsair', 'hacker_jammer', 'bandit_boss', 'hacker_siphoner'],
    },
    speakers: ['Usopo', 'Sanjo', 'Vega'],
  },
  {
    categoryKey: 'rescate',
    count: 26,
    eventKinds: ['convoy_buoy', 'wreck_field', 'siege_village'],
    goalTypes: ['visit', 'explore', 'kill'],
    adjectives: ['Urgente', 'Limpio', 'Perdido', 'Esperanzado', 'Brumoso', 'Frágil', 'Solidario', 'Vital'],
    nouns: ['Auxilio', 'Balsa', 'Convoy', 'Faro', 'Botiquín', 'Llamado', 'Refugio', 'Rescate'],
    locations: ['de Coralía', 'de Puerto Brisa', 'del Cabo Blanco', 'de Aguas Claras', 'de Costa Sur', 'del Islote'],
    spawnsByTier: {
      1: ['crab', 'jelly'],
      2: ['shark', 'bandit_thief'],
      3: ['bandit_gunner', 'zombie_spitter', 'shark'],
      4: ['zombie_brute', 'bandit_boss', 'hacker_jammer'],
      5: ['leviathan_adult', 'bandit_boss', 'zombie_brute'],
    },
    speakers: ['Nani', 'Vega', 'Usopo'],
  },
  {
    categoryKey: 'comercio',
    count: 24,
    eventKinds: ['wreck_field', 'convoy_buoy', 'pirate_blockade'],
    goalTypes: ['trade', 'collect', 'visit'],
    adjectives: ['Mercante', 'Dorado', 'Libre', 'Próspero', 'Especiero', 'Naval', 'Pactado', 'Escoltado'],
    nouns: ['Caravana', 'Trueque', 'Carga', 'Puerto', 'Contrato', 'Mercancía', 'Tesoro', 'Flete'],
    locations: ['del Sol Dorado', 'de Puerto Coral', 'de la Liga', 'del Muelle Real', 'de la Ruta Este', 'de Caleta'],
    spawnsByTier: {
      1: ['bandit_thief', 'crab'],
      2: ['bandit_grunt', 'bandit_thief'],
      3: ['bandit_gunner', 'hacker_siphoner'],
      4: ['bandit_boss', 'hacker_corsair'],
      5: ['bandit_boss', 'bandit_boss', 'kraken'],
    },
    speakers: ['Franko', 'Usopo', 'Nani'],
  },
];

function buildProceduralMissions(): StoryMissionDef[] {
  const list: StoryMissionDef[] = [];
  const tierRoman: Record<1 | 2 | 3 | 4 | 5, string> = {
    1: 'I',
    2: 'II',
    3: 'III',
    4: 'IV',
    5: 'V',
  };

  for (const bp of BLUEPRINTS) {
    const meta = MISSION_CATEGORY_META[bp.categoryKey];
    for (let i = 0; i < bp.count; i++) {
      const tier = (Math.min(5, Math.floor((i / bp.count) * 5) + 1) as 1 | 2 | 3 | 4 | 5);
      const adj = bp.adjectives[i % bp.adjectives.length];
      const noun = bp.nouns[(i * 3 + Math.floor(i / bp.adjectives.length)) % bp.nouns.length];
      const loc = bp.locations[(i * 5 + 1) % bp.locations.length];
      const eventKind = bp.eventKinds[i % bp.eventKinds.length];
      const goalType = bp.goalTypes[i % bp.goalTypes.length];
      const speaker = bp.speakers[i % bp.speakers.length];
      const enemySpawns = bp.spawnsByTier[tier];

      let targetCount = enemySpawns.length;
      let objectiveText = '';
      if (goalType === 'kill') {
        targetCount = Math.max(2, enemySpawns.length + (tier >= 4 ? 1 : 0));
        objectiveText = `Navega hasta la zona marcada y elimina ${targetCount} hostiles allí.`;
      } else if (goalType === 'visit') {
        targetCount = 1;
        objectiveText = 'Navega físicamente hasta la baliza o isla marcada en tu Log Pose.';
      } else if (goalType === 'build') {
        targetCount = Math.min(3, 1 + Math.floor(tier / 2));
        objectiveText = `Navega a la zona del contrato y construye o mejora ${targetCount} edificio(s) en esa isla.`;
      } else if (goalType === 'age') {
        targetCount = Math.min(4, 1 + Math.floor((tier + 1) / 2));
        objectiveText = `Navega al sector indicado y consolida la Edad ${targetCount} en tu Cuartel de Isla.`;
      } else if (goalType === 'collect') {
        targetCount = 3 + tier * 2;
        objectiveText = `Acude al sector marcado y recolecta ${targetCount} unidades de botín o recursos en la zona.`;
      } else if (goalType === 'explore') {
        targetCount = 1 + Math.floor(tier / 2);
        objectiveText = `Navega a la región señalada y explora ${targetCount} ruina(s), faro(s) o isla(s) en el área.`;
      } else if (goalType === 'trade') {
        targetCount = 1 + Math.floor(tier / 3);
        objectiveText = `Navega al puerto marcado y completa ${targetCount} intercambio(s) mercante en la zona.`;
      } else {
        targetCount = 1;
        objectiveText = 'Navega al sector hostil y despeja el campamento pirata o cuartel de La Marina marcado.';
      }

      const oroR = 2 + tier * 2;
      const madR = 3 + tier * 2;
      const hieR = tier >= 2 ? 2 + tier : 1;
      const xpBase = 45 + tier * 35;
      const fameBase = 40 + tier * 35;
      const rareDrop: Partial<ResourceBag> =
        tier >= 4
          ? {
              oro: oroR,
              tit: 2 + (tier - 3),
              tec: 2,
              nuc_frag: bp.categoryKey === 'caza' || bp.categoryKey === 'hackers' ? 1 : 0,
              cel_frag: bp.categoryKey === 'historia' || bp.categoryKey === 'rescate' ? 1 : 0,
            }
          : tier >= 2
            ? { oro: oroR, hie: hieR, cri: tier === 3 ? 1 : 0 }
            : { oro: oroR, mad: madR, agu: 2 };

      const id = `mis_${bp.categoryKey}_${String(i + 1).padStart(3, '0')}`;
      const numCode = `${bp.categoryKey.slice(0, 3).toUpperCase()}-${i + 1}`;
      const targetFactionHint: IslandFactionControl | undefined =
        bp.categoryKey === 'piratas'
          ? 'pirate'
          : bp.categoryKey === 'imperio' || bp.categoryKey === 'comercio'
            ? 'neutral_safe'
            : bp.categoryKey === 'rescate'
              ? 'marina_gov'
              : undefined;
      const targetBiomeHint: IslandBiome | undefined =
        bp.categoryKey === 'zombis'
          ? 'zombie'
          : bp.categoryKey === 'hackers'
            ? 'chatarra'
            : bp.categoryKey === 'caza'
              ? 'abisal'
              : undefined;

      list.push({
        id,
        chapter: `Contrato ${tierRoman[tier]} · ${meta.badge} (${numCode})`,
        category: meta.label,
        categoryKey: bp.categoryKey,
        tier,
        title: `${noun} ${adj} ${loc}`,
        premise: `Inteligencia naval detectó actividad crítica (${eventKind.replace('_', ' ')}) en el sector ${loc}. Deberás navegar hasta el punto marcado para ejecutar la operación.`,
        emotionalHook: `En aguas de nivel ${tier}, cada contrato resuelto define si eres protector de las costas o un señor implacable de la guerra.`,
        objectiveText,
        goalType,
        eventKind,
        targetCount,
        enemySpawns,
        targetFactionHint,
        targetBiomeHint,
        minTravelDist: 1200 + tier * 340,
        supplyDrops: [
          { key: 'mad', amount: 2 + tier },
          { key: 'oro', amount: 1 + tier },
        ],
        startDialog: `¡Rumbo fijado a "${noun} ${adj} ${loc}"! Mantengan la guardia en cubierta.`,
        decisionPrompt: `Objetivo cumplido en "${noun} ${adj} ${loc}". ¿Cómo cierras la operación ante la tripulación y los isleños?`,
        choices: [
          {
            id: 'A',
            label: 'Repartir parte del botín y reforzar la moral del buque',
            emotionalNote: `Ganas prestigio (+${fameBase + 25} Fama), +15 HP y suministros equilibrados.`,
            hpDelta: 15,
            reward: rareDrop,
            xp: xpBase,
            fame: fameBase + 25,
            crewSpeaker: speaker,
            crewLine: 'Bien ejecutado, Capitán. La tripulación confía más en tu timón.',
            newsHeadline: `Operación exitosa en ${noun} ${adj} ${loc}`,
            newsBody: `El navío completó el contrato ${numCode} fortaleciendo rutas libres en la región.`,
          },
          {
            id: 'B',
            label: 'Exprimir cada recurso valioso de la zona para tu armería',
            emotionalNote: `Mayor carga bélica (+${oroR + 3} Oro, +${madR} Mad, +${hieR} Hie) con enfoque implacable.`,
            reward: {
              oro: oroR + 3,
              mad: madR,
              hie: hieR,
              ...(tier >= 3 ? { tit: 1, tec: 1 } : {}),
            },
            xp: xpBase + 20,
            fame: fameBase,
            bountyDelta: tier >= 3 ? tier * 120000 : 0,
            crewSpeaker: speaker,
            crewLine: 'Bodegas llenas hasta el tope. Con este material forjaremos armas temibles.',
            newsHeadline: `Requisa total tras combate en ${noun} ${adj} ${loc}`,
            newsBody: `Un capitán reclamó todo el botín disponible en la operación ${numCode}.`,
          },
        ],
      });
    }
  }

  return list;
}

export const STORY_MISSIONS_CATALOG: StoryMissionDef[] = [
  ...CORE_STORY_MISSIONS,
  ...buildProceduralMissions(),
];

export const STORY_MISSION_MAP: Record<StoryMissionId, StoryMissionDef> = Object.fromEntries(
  STORY_MISSIONS_CATALOG.map((m) => [m.id, m])
);

export function createInitialStoryMissions(): StoryMissionProgress[] {
  return STORY_MISSIONS_CATALOG.map((m) => ({
    id: m.id,
    status: 'available',
    progress: 0,
    target: m.targetCount,
    eventKind: m.eventKind,
  }));
}

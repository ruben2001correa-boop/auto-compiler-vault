import { SURVIVORS_CATALOG } from './destinyTree';
import { MOOD_META, createInitialVitals, shiftPlayerMood } from './needsAndPsychology';
import { readJsonSafe, resolveApiUrl } from './netUtils';
import { getPressDialogueHooks } from './pressEngine';
import {
  computeNpcProyectoNPersonality,
  type NpcProyectoNPersonality,
} from './proyectoNDna';
import { npcFallbackReplyCache, safeSubsystemRun } from './runtimeCache';
import type {
  EmotionalMood,
  NpcAnimState,
  NpcAttitudeMood,
  NpcHistoryEntry,
  NpcMoodState,
  PersistentState,
  ResourceKey,
  WeatherType,
  WorldNpcEntity,
} from './types';

export interface LiveInventoryTotals {
  gui: number;
  pez: number;
  veg: number;
  agu: number;
  alc: number;
  mad: number;
  cht: number;
  car: number;
  hie: number;
  tit: number;
  cri: number;
  tec: number;
  mad_adan: number;
  oro: number;
  frag_epico: number;
  frag_legendario: number;
  frag_divino: number;
  cel_frag: number;
  nuc_frag: number;
  totalFragments: number;
}

const INVENTORY_KEYS: Array<keyof LiveInventoryTotals> = [
  'gui',
  'pez',
  'veg',
  'agu',
  'alc',
  'mad',
  'cht',
  'car',
  'hie',
  'tit',
  'cri',
  'tec',
  'mad_adan',
  'oro',
  'frag_epico',
  'frag_legendario',
  'frag_divino',
  'cel_frag',
  'nuc_frag',
];

export function buildLiveInventoryManifest(state: PersistentState): {
  totals: LiveInventoryTotals;
  summaryText: string;
} {
  const totals: LiveInventoryTotals = {
    gui: 0,
    pez: 0,
    veg: 0,
    agu: 0,
    alc: 0,
    mad: 0,
    cht: 0,
    car: 0,
    hie: 0,
    tit: 0,
    cri: 0,
    tec: 0,
    mad_adan: 0,
    oro: 0,
    frag_epico: 0,
    frag_legendario: 0,
    frag_divino: 0,
    cel_frag: 0,
    nuc_frag: 0,
    totalFragments: 0,
  };

  const addBag = (bag?: Partial<Record<ResourceKey, number>>) => {
    if (!bag) return;
    for (const k of INVENTORY_KEYS) {
      if (k === 'totalFragments') continue;
      const val = Number(bag[k as ResourceKey]) || 0;
      if (val > 0) totals[k] += Math.floor(val);
    }
  };

  addBag(state.resources);
  addBag(state.shipCargo);
  for (const wh of Object.values(state.islandWarehouses || {})) {
    addBag(wh);
  }
  totals.totalFragments =
    totals.frag_epico +
    totals.frag_legendario +
    totals.frag_divino +
    totals.cel_frag +
    totals.nuc_frag;

  const holdLv = state.shipHoldLevel || 1;
  const summaryText = [
    `Barco Nv.${state.raft.level} (Bodega Nv.${holdLv})`,
    `Armas:${state.ownedWeapons.length} Reliquias:${state.relicsOwned.length}`,
    `Provisiones:${totals.gui} guisos, ${totals.pez} pez, ${totals.veg} veg, ${totals.agu} agua, ${totals.alc} ron`,
    `Mats:${totals.mad} mad, ${totals.cht} cht, ${totals.hie} hie, ${totals.tit} tit, ${totals.cri} cri, ${totals.tec} tec, ${totals.mad_adan} adán, ${totals.oro} oro`,
    `Frags:${totals.totalFragments} (Ep:${totals.frag_epico} Leg:${totals.frag_legendario} Div:${totals.frag_divino} Cel:${totals.cel_frag} Nuc:${totals.nuc_frag})`,
  ]
    .join(' | ')
    .slice(0, 355);

  return { totals, summaryText };
}

export const CREW_PERSONA_PROFILES: Record<string, string> = {
  vega: 'Navegante disciplinada, sarcástica pero leal; cuida el rumbo, el casco y al capitán con temple.',
  pipo: 'Usopo "Nariz de Pólvora": vigía dramático, fanfarrón ("¡mis 8.000 seguidores!"), tiembla ante abismos pero tiene puntería e ingenio con pólvora.',
  beto: 'Sanjo "Pierna Negra": cocinero caballeroso y apasionado, obsesionado con guisos calientes, especias y patadas de fuego.',
  kiko: 'Franko "Casco de Hierro": carpintero cibernético ruidoso y entusiasta ("¡SÚPER!"), amante de remaches, calderas y Árbol de Adán.',
  nerea: 'Nani "Ladera del Clima": cartógrafa astuta y pragmática; vigila el oro, el clima, las rutas y cada cofre.',
  morgana: 'Zoru "Cazador de Reyes del Mar": espadachín serio de tres sables, tenaz, duerme siestas y jura que "la isla giró" cuando se pierde.',
  choppo: 'Choppo "Médico del Alba": médico tierno y entusiasta ("¡no me halagues, idiota!"), prepara bálsamos y teme hundirse por su Fruta.',
  robina: 'Robina "Cronista Abisal": arqueóloga serena, culta y misteriosa; descifra monolitos antiguos y observa al Gobierno Mundial.',
  broko: 'Broko "Alma de Huesos": esqueleto músico caballeroso ("¡Yohohoho!"), bromea con no tener piel ni corazón y toca el violín.',
  jinbo: 'Jinbo "Timón de Marea": timonel honorable y sereno, maestro de corrientes marinas y protector de quienes tienen Fruta.',
  aldeano: 'Habitante isleño práctico y atento al comercio, la cosecha y la seguridad costera.',
};

export interface PausedDialogueLine {
  id: string;
  speaker: string;
  role?: string;
  mood?: NpcAttitudeMood;
  color: string;
  text: string;
}

export interface NpcDialogueChoice {
  id: string;
  toneLabel: string;
  toneKind: 'empatica' | 'pragmatica' | 'humor' | 'soberbia';
  playerText: string;
  npcReply: string;
  npcNextMood: NpcAttitudeMood;
  affinityDelta: number;
  mentalDelta: number;
  playerNextMood?: EmotionalMood;
  outcomeNote: string;
}

export interface NpcTranscriptEntry {
  speaker: 'npc' | 'player' | 'sistema';
  name: string;
  text: string;
  moodBadge?: string;
  viaAi?: boolean;
}

export interface NpcConversationSession {
  npcId: string;
  npcName: string;
  npcRole: string;
  npcColor: string;
  turn: number;
  stage: 'choosing' | 'reading_reply' | 'finished';
  currentPrompt: string;
  latestReply: string;
  latestOutcomeNote: string;
  choices: NpcDialogueChoice[];
  transcript: NpcTranscriptEntry[];
  finalRewardSummary?: string;
  usedTopicIds: string[];
  milestoneClaimed: boolean;
  aiMode: boolean;
  aiLoading: boolean;
  aiError?: string | null;
  npcAnimState?: NpcAnimState;
  npcActivityLabel?: string;
  proyectoNPersonality?: NpcProyectoNPersonality;
  spaceKind?: string;
}

export interface WorldDialogueContext {
  dayCount: number;
  weather: WeatherType;
  dangerousWater: boolean;
  nearLeviathan: boolean;
  missionTitle?: string;
  islandsVisited: number;
  islandName?: string;
  islandCulture?: string;
  npcAnimState?: NpcAnimState;
  npcActivityLabel?: string;
  npcRoleLabel?: string;
  spaceKind?: string;
  worldSeed?: number;
  proyectoNPersonality?: NpcProyectoNPersonality;
  npcLiveStatesSummary?: Array<{
    name: string;
    animState: NpcAnimState;
    mood: NpcAttitudeMood;
    activityLabel: string;
  }>;
}

const NPC_GENDER: Record<string, 'f' | 'm'> = {
  vega: 'f',
  nerea: 'f',
  robina: 'f',
};

function isFemaleNpc(npcId?: string): boolean {
  return Boolean(npcId && NPC_GENDER[npcId] === 'f');
}

interface TopicTemplate {
  id: string;
  npcLines: Record<NpcAttitudeMood, string[]>;
  buildChoices: (
    npcName: string,
    npcMood: NpcAttitudeMood,
    state: PersistentState,
    npcId?: string
  ) => NpcDialogueChoice[];
}

export function createInitialNpcMoods(): Record<string, NpcMoodState> {
  return {
    vega: {
      mood: 'equilibrio',
      affinity: 25,
      reason: 'Mantiene la disciplina en cubierta pese al colapso.',
      chatsCompleted: 0,
    },
    kiko: {
      mood: 'cansancio',
      affinity: 15,
      reason: 'Lleva horas calibrando calderas y cañones.',
      chatsCompleted: 0,
    },
    nerea: {
      mood: 'orgullo',
      affinity: 18,
      reason: 'Atenta a cada arpón y cardumen en el horizonte.',
      chatsCompleted: 0,
    },
    beto: {
      mood: 'felicidad',
      affinity: 22,
      reason: 'Cocinar algo caliente siempre le devuelve el alma.',
      chatsCompleted: 0,
    },
    pipo: {
      mood: 'tristeza',
      affinity: 14,
      reason: 'Extraña las rutas antiguas que desaparecieron bajo la marea.',
      chatsCompleted: 0,
    },
    morgana: {
      mood: 'soberbia',
      affinity: 10,
      reason: 'Cree que pocos entienden la ciencia verdadera de las reliquias.',
      chatsCompleted: 0,
    },
    choppo: {
      mood: 'felicidad',
      affinity: 20,
      reason: 'Entusiasmado por preparar remedios nuevos para toda la tripulación.',
      chatsCompleted: 0,
    },
    robina: {
      mood: 'equilibrio',
      affinity: 14,
      reason: 'Analiza con calma los grabados de antiguos monolitos.',
      chatsCompleted: 0,
    },
    broko: {
      mood: 'felicidad',
      affinity: 16,
      reason: 'Afinando su violín entre chistes de huesos... ¡Yohohoho!',
      chatsCompleted: 0,
    },
    jinbo: {
      mood: 'orgullo',
      affinity: 18,
      reason: 'Orgulloso de mantener el timón firme entre las corrientes.',
      chatsCompleted: 0,
    },
    aldeano: {
      mood: 'equilibrio',
      affinity: 10,
      reason: 'Sobreviviendo día a día entre el salitre y el comercio.',
      chatsCompleted: 0,
    },
  };
}

export function getNpcMoodState(state: PersistentState, npcId: string): NpcMoodState {
  if (!state.npcMoods) {
    state.npcMoods = createInitialNpcMoods();
  }
  if (!state.npcMoods[npcId]) {
    state.npcMoods[npcId] = {
      mood: 'equilibrio',
      affinity: 10,
      reason: 'Observando el estado de la travesía.',
      chatsCompleted: 0,
    };
  }
  return state.npcMoods[npcId];
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function sanitizeMood(raw: unknown): NpcAttitudeMood {
  const valid: NpcAttitudeMood[] = [
    'equilibrio',
    'felicidad',
    'tristeza',
    'enojo',
    'orgullo',
    'soberbia',
    'cansancio',
    'lokito',
  ];
  return valid.includes(raw as NpcAttitudeMood) ? (raw as NpcAttitudeMood) : 'equilibrio';
}

function sanitizeToneKind(raw: unknown): 'empatica' | 'pragmatica' | 'humor' | 'soberbia' {
  const s = String(raw || '').toLowerCase();
  if (s.includes('empat')) return 'empatica';
  if (s.includes('humor') || s.includes('aliento') || s.includes('broma')) return 'humor';
  if (s.includes('soberb') || s.includes('dura')) return 'soberbia';
  return 'pragmatica';
}

const CHARACTER_SIGNATURE_LINES: Record<string, string[]> = {
  vega: [
    'En la Academia Naval me enseñaron a seguir órdenes; contigo aprendí a leer la libertad en el horizonte.',
    'Mientras quede una tabla firme bajo nuestros pies, ningún bloque de La Marina borrará nuestra bandera.',
    'Capitán Lufro, revisé las bitácoras de la ruta sur... hay varias islas esperando por nuestra brújula.',
    'Muchos piratas atacan por codicia; nosotros navegamos para conquistar el océano sin perder el honor.',
    'Aunque el Almirantazgo ponga precio a nuestras cabezas, aquí nadie baja la guardia.',
    'Tu padre, Dragón D. Marea, y tu hermano jurado Sabo comandan el Ejército del Alba Libre; jamás nos atacarán.',
    'Cuando conquistemos One Pice, brindaremos en todos los puertos libres.',
  ],
  kiko: [
    '¡Súper! Esta caldera ruge mejor que un acorazado oficial de La Marina.',
    'Le ajusté tres milímetros al cañón de babor; ahora parte barcos corsarios como palillos.',
    '¡Dame buena madera, hierro y pólvora y te construyo el barco más épico de los Cuatro Mares!',
    'Si encuentras tecnología perdida del Siglo Vacío en las islas, tráemela directo al taller.',
    'Solo la madera sagrada del Árbol de Adán aguanta mejoras reales del navío; ¡no crece en cualquier árbol común!',
    'Dicen que solo un arsenal pesado puede tumbar a un Rey del Mar viejo... ¡quiero probarlo!',
  ],
  nerea: [
    'La brisa cambió hace cinco minutos; se acerca una corriente rica y un banco de peces plateados.',
    'Cada milla que cartografiamos vale su peso en oro puro, capitán.',
    'Vi pasar la sombra de un Rey del Mar bajo nosotros... medía más que dos islas juntas.',
    'Cuidado con las zonas de Niebla Maldita y los Glaciares: ¡el Log Pose tiembla al acercarse!',
    'Mantén el timón hacia esas islas sin mapa: ahí es donde se esconden los verdaderos tesoros.',
  ],
  beto: [
    'Un buen guiso caliente puede levantar más moral que diez cañones nuevos, Capitán.',
    'Guardo especias de los mares del norte para el banquete cuando venzamos a los Emperadores.',
    'Nadie de nuestra tripulación peleará jamás con el estómago vacío mientras yo esté en la cocina.',
    'Cultivar ingredientes frescos a bordo nos mantiene listos para cualquier travesía larga.',
    'Comer bien es la regla sagrada de alta mar; el que desperdicie comida se lleva una buena patada.',
  ],
  pipo: [
    '¡Ojo, Capitán! Jura mi catalejo que acabo de ver siluetas moviéndose cerca del arrecife.',
    'Antes dibujaba historias en la costa; ahora las vivimos de verdad en el Gran Océano.',
    'Si nos atrapa la niebla, sigue la brújula y el color del agua... ¡yo jamás tiemblo... bueno, casi nunca!',
    '¿Escuchas eso? ¡Tengo 8.000 aliados listos para respaldarnos en el próximo desembarco!',
    'Cada isla nueva merece un relato épico con nosotros saliendo victoriosos.',
  ],
  morgana: [
    'Un buen espadachín no corta solo la ola, corta la duda antes de entrar en combate.',
    '¡Oye! Yo iba directo hacia la proa, es culpa del pasillo si aparecí en la bodega.',
    'Trae acero mejorado y fragmentos; quiero medir mis tres filos contra un Emperador del Mar.',
    'Si el Consorcio Cruzado envía ejecutores por nuestra recompensa, mejor para mi entrenamiento.',
    '¿Reyes del Mar? Mientras no estorben mi siesta en cubierta, los partiremos en dos.',
  ],
  choppo: [
    '¡No me digas que soy buen médico, idiota! Aunque sí, mis ungüentos salvan vidas en alta mar.',
    '¡Cada isla tiene raíces raras! Si me das tiempo, destilo el mejor bálsamo del océano.',
    '¡Yo comí Fruta del Demonio así que no sé nadar! Pero si hieren a alguien, peleo primero.',
  ],
  robina: [
    'Cada monolito antiguo es una huella que el Gobierno Mundial intentó hundir en el olvido.',
    'Disculpa si soy brusca al pelear... pero nadie tocará los textos ni a nuestra tripulación.',
    'Tu padre, Dragón D. Marea, y tu hermano jurado Sabo salvaron las crónicas de muchas islas con el Alba Libre.',
    'Solo yo puedo traducir los Monolitos Antiguos; acércame a cada piedra sagrada cuando estemos en tierra.',
    'Aunque la Fruta del Demonio me prohíba nadar, mis ojos alcanzan secretos más profundos que el abismo.',
  ],
  broko: [
    '¡Yohohoho! ¡Qué brisa tan fresca... aunque a mí se me cuela directo por las costillas!',
    '¡Prometí tocar una última canción en el horizonte de One Pice junto a esta tripulación!',
    'Con mi Fruta del Demonio no puedo nadar... ¡además, solo huesos no flotan muy bien! ¡Yohohoho!',
    'Una buena melodía en cubierta devuelve las fuerzas hasta al guerrero más cansado.',
    '¡Tengan cuidado con mis estocadas musicales: cortan más rápido que un suspiro!',
  ],
  jinbo: [
    'Si el viento cambia de golpe, deja el timón en mis manos, Capitán Lufro.',
    'Las corrientes me hablan como viejas amigas; ningún remolino hundirá este navío.',
    'Los reporteros de campo ya siguen tu bandera desde el Estrecho hasta el Nuevo Mundo.',
    'Cuidaré las espaldas de quienes comieron Fruta del Demonio si algún día caen al agua.',
  ],
  aldeano: [
    'Aquí en el muelle intercambiamos provisiones frescas; cada día sin bloqueo pirata es una bendición.',
    'Oímos rumores de la banda de Lufro D. Marea recorriendo el archipiélago. ¿Eres tú el capitán?',
    'Ayer pasó un fotógrafo del Correo contando cómo el Alba Libre expulsó a La Marina de otra isla.',
    'Dicen que el Consorcio Cruzado puso precio hasta a los oficiales navales... el mar está loco.',
    'Los marineros cuentan historias increíbles sobre Islas Celestes y glaciares ocultos más allá del horizonte.',
  ],
  armero: [
    'Un filo común se rompe contra la coraza de un Rey del Mar; solo la forja con fragmentos resiste.',
    'Trae acero, oro y fragmentos épicos o legendarios: mi yunque convertirá tu equipo en leyenda.',
  ],
  forjador: [
    'El fuego astral consume a los impacientes. Con fragmentos divinos forjaremos armas eternas.',
    'Si te sobran fragmentos épicos o legendarios, puedo transmutarlos en una esencia superior.',
  ],
  mercader: [
    'Agua limpia, madera seca y comida caliente valen más que diez coronas en alta mar.',
    'Compro lo que te sobre y te abastezco para cruzar hasta las aguas más bravas.',
  ],
  alquimista: [
    'Un sorbo de elixir correcto limpia venenos marinos y calma la mente antes de un gran duelo.',
    'Guarda siempre cristal y agua pura: son la base de toda alquimia marítima.',
  ],
  cartografo: [
    'Ningún capitán conquista el mar sin saber dónde hay un yunque seguro o guaridas de Reyes del Mar.',
    'Tengo cartas actualizadas de forjadores, armeros y colosos por unas pocas monedas.',
  ],
  chatarrero: [
    'Entre restos de flotas antiguas aún laten circuitos intactos para radios y turbinas.',
    'El titanio y las piezas tecnológicas son el corazón de un buen navío pirata moderno.',
  ],
};

const TOPIC_TEMPLATES: TopicTemplate[] = [
  {
    id: 'pasado_puerto',
    npcLines: {
      equilibrio: [
        'A veces miro las olas y me pregunto cuántos muelles siguen enteros allá afuera. ¿Tú en qué piensas cuando calla el viento?',
        'Llevamos días siguiendo estas corrientes saladas. ¿Crees que todavía queda algún lugar que podamos llamar hogar?',
      ],
      felicidad: [
        'Hoy el cielo dejó pasar un rayo limpio de sol. Hacía semanas que no respiraba sin nudos en el pecho, Capitán.',
        'Me alegra compartir cubierta contigo. En un mar tan roto, encontrar buena compañía vale más que un cofre de titanio.',
      ],
      tristeza: [
        'Soñé otra vez con las sirenas de evacuación en tierra firme... No pude salvar a todos los que me pedían la mano.',
        'Cada tabla que cruje me recuerda a alguien que no volvió del último viaje. ¿Cómo cargas tú con tanta pérdida?',
      ],
      enojo: [
        '¡Estoy harto de limpiar salitre y esquivar carroñeros que nos matarían por media lata! ¿Cuándo vamos a golpear primero?',
        'No me pidas calma hoy, Capitán. Si otro pirata o monstruo roza este casco, voy a arrancarle los dientes.',
      ],
      orgullo: [
        'Nuestra estela empieza a respetarse en este océano. Nadie creía que aguantaríamos tanto con vida.',
        'Me enorgullece navegar bajo este estandarte. Hemos demostrado agallas donde otros capitanes se hundieron.',
      ],
      soberbia: [
        'Seamos francos: la mitad de los marineros de este océano no durarían un minuto sin mi talento a bordo.',
        'Cualquiera puede sostener un remo, pero pocos poseen la grandeza para sobrevivir aquí. Espero que estés a la altura.',
      ],
      lokito: [
        '¿Tú también escuchas el zumbido bajo las tablas, Capitán? ¡Juro que las corrientes nos cantan secretos!',
        '¡Jaja! Ayer conté siete lunas en el agua turbia... O tal vez solo eran reflejos de los faroles, ¿verdad?',
      ],
      cansancio: [
        'Los párpados me pesan como anclas oxidadas... Llevo demasiadas guardias mirando la bruma sin dormir bien.',
        'Me duelen hasta los nudillos, Capitán. Un minuto más remando sin agua y me desplomo sobre los barriles.',
      ],
    },
    buildChoices: (npcName, npcMood, _state, npcId) => {
      const fem = isFemaleNpc(npcId);
      return [
      {
        id: 'empatica',
        toneLabel: 'Empatía',
        toneKind: 'empatica',
        playerText:
          npcMood === 'enojo'
            ? 'Entiendo tu rabia, pero nos necesitamos enteros. Respira conmigo un segundo y descarga esa carga.'
            : npcMood === 'cansancio'
              ? 'Descansa un poco, yo cubro tu guardia. Nadie puede sostener el mar solo sin quebrarse.'
              : 'Lo que perdimos duele, pero mientras sigamos vivos honramos su memoria cuidándonos entre nosotros.',
        npcReply:
          npcMood === 'soberbia'
            ? `${npcName} baja un poco la guardia: «Mmm... quizá fui demasiado ${fem ? 'dura' : 'duro'}. Se agradece que no me des la espalda.»`
            : `${npcName} exhala hondo con alivio: «Tienes razón, Capitán. Hablarlo contigo me quitó un peso de encima.»`,
        npcNextMood: npcMood === 'tristeza' || npcMood === 'cansancio' ? 'equilibrio' : 'felicidad',
        affinityDelta: 12,
        mentalDelta: 10,
        playerNextMood: 'felicidad',
        outcomeNote: '+10 Salud Mental · Vínculo fortalecido',
      },
      {
        id: 'pragmatica',
        toneLabel: 'Pragmática',
        toneKind: 'pragmatica',
        playerText:
          'Cada tabla y cada ración cuentan. Mantengamos la mente fría y las armas listas para el próximo cruce.',
        npcReply:
          npcMood === 'tristeza'
            ? `${npcName} asiente ${fem ? 'seria' : 'serio'}: «Fría lógica de acero... supongo que es la única forma de seguir a flote hoy.»`
            : `${npcName} cuadra los hombros: «Entendido. Disciplina y rumbo fijo, como debe ser en cubierta.»`,
        npcNextMood: 'equilibrio',
        affinityDelta: 5,
        mentalDelta: 4,
        playerNextMood: 'equilibrio',
        outcomeNote: '+4 Salud Mental · Rumbo estable',
      },
      {
        id: 'humor',
        toneLabel: 'Aliento / Humor',
        toneKind: 'humor',
        playerText:
          'Si sobrevivimos a mares bravos, piratas locos y Reyes del Mar, ¡esta aventura ya merece una fiesta!',
        npcReply:
          npcMood === 'enojo'
            ? `${npcName} suelta una carcajada seca: «¡Ja! Está bien, tienes un humor endiablado... me hiciste reír a la fuerza.»`
            : `${npcName} sonríe con brillo en los ojos: «¡Eso es verdad! Cuando fundemos un puerto seguro, tú pagas el guiso doble.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 10,
        mentalDelta: 12,
        playerNextMood: 'felicidad',
        outcomeNote: '+12 Salud Mental · Moral alegre',
      },
      {
        id: 'soberbia',
        toneLabel: 'Dura / Soberbia',
        toneKind: 'soberbia',
        playerText:
          'Guárdate las quejas para los débiles. Aquí mando yo y sobrevivimos únicamente por mi genio.',
        npcReply:
          npcMood === 'soberbia'
            ? `${npcName} te mira desafiante: «¿Tu genio? ¡Ja! Ten cuidado con esa arrogancia o la marea te enseñará humildad.»`
            : `${npcName} frunce el ceño con molestia: «Si piensas tratarnos como peones desechables, Capitán, la lealtad no durará mucho.»`,
        npcNextMood: 'enojo',
        affinityDelta: -15,
        mentalDelta: -6,
        playerNextMood: 'soberbia',
        outcomeNote: '-6 Salud Mental · NPC molesto (Soberbia)',
      },
    ];
    },
  },
  {
    id: 'raciones_y_descanso',
    npcLines: {
      equilibrio: [
        'Revisé las reservas de agua y raciones. Si racionamos bien hoy, nos alcanzará para cruzar las aguas bravas.',
        'El agua potable es nuestro verdadero oro, Capitán. ¿Cómo sientes el cuerpo tras tantas horas al sol salado?',
      ],
      felicidad: [
        '¡Huele a guiso caliente y madera seca! Hoy hasta los cangrejos acorazados parecen menos feos.',
        'Cuando todos comemos y dormimos bien, el navío se siente casi invencible.',
      ],
      tristeza: [
        'Mirar una ración pequeña me hace pensar en las familias que se quedaron sin nada en los muelles en llamas...',
        'Siento que por más que pesquemos, el hambre siempre vuelve a mordernos los talones.',
      ],
      enojo: [
        '¡Trabajar con el estómago vacío y los ojos ardiendo de sueño me pone de los nervios!',
        '¡Si alguien desperdicia una sola gota de agua dulce hoy, lo tiro por la borda de cabeza!',
      ],
      orgullo: [
        'Hemos levantado suministro donde otros solo ven chatarra. Nuestra supervivencia es obra de carácter.',
        'Mira este almacén: pocos sobrevivientes pueden presumir de mantener a su gente en pie así.',
      ],
      soberbia: [
        'Yo apenas necesito dormir o beber como los novatos; mi resistencia está muy por encima de la media.',
        '¿Tan cansado estás? Qué débil resulta la tripulación cuando no tiene mi temple.',
      ],
      lokito: [
        '¿Crees que si bebemos agua de lluvia al revés escucharemos música del Viejo Mundo? ¡Yo creo que sí!',
        'No sé si tengo sed o si el mar me está bebiendo a mí... ¡Jaja, todo da vueltas en la proa!',
      ],
      cansancio: [
        'Mis brazos tiemblan solo de levantar el cubo... Necesitamos un refugio o un buen descanso pronto.',
        'Si no pegamos ojo aunque sea unas horas, vamos a cometer un error fatal en la tormenta.',
      ],
    },
    buildChoices: (npcName, npcMood, state, npcId) => {
      const fem = isFemaleNpc(npcId);
      const hasNeeds =
        state.vitals.thirst <= 45 || state.vitals.hunger <= 45 || state.vitals.sleepiness <= 45;
      return [
        {
          id: 'cuidar',
          toneLabel: 'Cuidado Mutuo',
          toneKind: 'empatica',
          playerText: hasNeeds
            ? 'Tienes razón: yo mismo estoy sediento y agotado. Vamos a cuidar agua, comida y descanso juntos.'
            : 'Primero aseguremos que tú y la tripulación estén hidratados y descansados. Sin equipo no hay barco.',
          npcReply: `${npcName} asiente ${fem ? 'agradecida' : 'agradecido'}: «Ese es el capitán al que seguiría hasta el fin del abismo. Cuenta conmigo.»`,
          npcNextMood: 'felicidad',
          affinityDelta: 11,
          mentalDelta: 9,
          playerNextMood: 'equilibrio',
          outcomeNote: '+9 Salud Mental · Confianza mutua',
        },
        {
          id: 'tactica',
          toneLabel: 'Plan de Suministros',
          toneKind: 'pragmatica',
          playerText:
            'Pondremos el destilador a tope, sembraremos en cubierta y buscaremos islas ricas en recursos.',
          npcReply: `${npcName} anota mentalmente: «Plan sólido. Si producimos en cubierta, no dependeremos de la suerte.»`,
          npcNextMood: npcMood === 'cansancio' ? 'equilibrio' : 'orgullo',
          affinityDelta: 7,
          mentalDelta: 5,
          outcomeNote: '+5 Salud Mental · Moral táctica',
        },
        {
          id: 'broma_comida',
          toneLabel: 'Broma de Taberna',
          toneKind: 'humor',
          playerText:
            '¡Cuando todo esto mejore te prometo un banquete en la taberna sin algas ni pescado salado por una semana entera!',
          npcReply: `${npcName} se ríe con ganas: «¡Trato hecho! Te cobraré esa promesa en cuanto toquemos puerto firme.»`,
          npcNextMood: 'felicidad',
          affinityDelta: 9,
          mentalDelta: 11,
          playerNextMood: 'felicidad',
          outcomeNote: '+11 Salud Mental · Ánimo elevado',
        },
        {
          id: 'exigir',
          toneLabel: 'Soberbia / Exigencia',
          toneKind: 'soberbia',
          playerText:
            'El hambre y el sueño son excusas. Quien no rinda al cien por ciento sobra en mi cubierta.',
          npcReply: `${npcName} aprieta los dientes: «¡Qué frialdad la tuya! Somos humanos, no motores oxidados.»`,
          npcNextMood: 'enojo',
          affinityDelta: -14,
          mentalDelta: -7,
          playerNextMood: 'enojo',
          outcomeNote: '-7 Salud Mental · Tensión en cubierta',
        },
      ];
    },
  },
  {
    id: 'leviatan_y_destino',
    npcLines: {
      equilibrio: [
        'Los Reyes del Mar son grandes como islas enteras... Solo un armamento poderoso o buque nuclear podría tumbar a uno. ¿Te atreverías?',
        'Entre piratas, reinos e islas peligrosas, cada decisión forja nuestra leyenda. ¿Cuál es nuestro límite?',
      ],
      felicidad: [
        'Incluso con monstruos del tamaño de montañas en el abismo, siento que contigo al timón conquistaremos el horizonte.',
        'Es curioso: en medio de tantos peligros, seguimos riendo y haciendo aliados en cada puerto.',
      ],
      tristeza: [
        'A veces siento que somos un cascarón frente a bestias imposibles...',
        'Me preocupa que un día un Rey del Mar emerja bajo nuestra isla y destruya todo lo que levantamos.',
      ],
      enojo: [
        '¡Un día forjaremos el mejor arsenal y haremos que esas bestias y los corsarios rivales nos respeten!',
        '¡Estoy harto de retroceder! Quiero acero, cañones y gloria abierta en cada ruta.',
      ],
      orgullo: [
        'Muchos huyen solo de oír el rugido de un Rey del Mar; nosotros seguimos trazando rutas y fundando territorios.',
        'Con nuestro equipo y nuestras armas, este océano acabará recordando nuestros nombres.',
      ],
      soberbia: [
        'Hasta los Reyes del Mar deberían apartarse de nuestra ruta. ¡Nosotros nacimos para conquistar el océano!',
        'El miedo es para navegantes mediocres. Estamos destinados a gobernar los mares.',
      ],
      lokito: [
        '¡Escucha! Si construimos una fortaleza encima de un Rey del Mar dormido nadie podrá cobrarnos impuestos... ¡jaja!',
        'Mi cabeza zumba... veo piratas con cara de cangrejo bailando sobre el mástil.',
      ],
      cansancio: [
        'Solo pensar en otro combate contra piratas o bestias gigantes ya me deja sin aliento...',
        'No sé cuánto más aguante mi espalda si seguimos metiéndonos en aguas tan peligrosas.',
      ],
    },
    buildChoices: (npcName, npcMood) => [
      {
        id: 'humilde',
        toneLabel: 'Sabiduría / Humildad',
        toneKind: 'empatica',
        playerText:
          'Sentir respeto ante lo colosal nos mantiene vivos. Construiremos pueblos y defensas con cabeza, paso a paso.',
        npcReply: `${npcName} te mira con respeto: «Palabras sabias. La valentía no es ser ciego al peligro, sino seguir juntos.»`,
        npcNextMood: 'equilibrio',
        affinityDelta: 11,
        mentalDelta: 10,
        playerNextMood: 'equilibrio',
        outcomeNote: '+10 Salud Mental · Serenidad estratégica',
      },
      {
        id: 'ambicion',
        toneLabel: 'Orgullo Heroico',
        toneKind: 'pragmatica',
        playerText:
          'Alzaremos un reino en las islas y forjaremos tecnología superior para proteger las rutas libres.',
        npcReply:
          npcMood === 'tristeza'
            ? `${npcName} recupera chispa en la mirada: «Si levantamos un puerto digno, al fin valdrá la pena luchar.»`
            : `${npcName} golpea la barandilla con entusiasmo: «¡Ese es el espíritu que hace historia en estos mares!»`,
        npcNextMood: 'orgullo',
        affinityDelta: 9,
        mentalDelta: 6,
        playerNextMood: 'orgullo',
        outcomeNote: '+6 Salud Mental · Orgullo de equipo',
      },
      {
        id: 'chiste',
        toneLabel: 'Optimismo',
        toneKind: 'humor',
        playerText:
          '¡Tranquilo! Mientras nadie intente pescar un Rey del Mar con caña de madera, tenemos el día controlado.',
        npcReply: `${npcName} suelta una risa sincera: «¡Prometo no lanzar el arpón a ninguna isla que respire!»`,
        npcNextMood: 'felicidad',
        affinityDelta: 10,
        mentalDelta: 12,
        playerNextMood: 'felicidad',
        outcomeNote: '+12 Salud Mental · Humor contagioso',
      },
      {
        id: 'arrogante',
        toneLabel: 'Soberbia Pura',
        toneKind: 'soberbia',
        playerText:
          '¡Nadie en este océano está a mi nivel! Con o sin ayuda, doblegaré islas, piratas y monstruos por igual.',
        npcReply: `${npcName} niega con la cabeza con decepción: «Cuidado, Capitán. La soberbia hunde más barcos que las tormentas.»`,
        npcNextMood: npcMood === 'soberbia' ? 'enojo' : 'tristeza',
        affinityDelta: -15,
        mentalDelta: -8,
        playerNextMood: 'soberbia',
        outcomeNote: '-8 Salud Mental · Desaprobación',
      },
    ],
  },
  {
    id: 'piratas_y_moral',
    npcLines: {
      equilibrio: [
        'Muchos de esos piratas que nos atacan fueron panaderos, pescadores o padres antes de que el mar envenenara las cosechas.',
        '¿Crees que terminaremos pareciéndonos a los saqueadores si la necesidad aprieta más?',
      ],
      felicidad: [
        'Hoy pudimos ayudar sin robar a nadie. Dormir con la conciencia limpia en este mar es un lujo hermoso.',
      ],
      tristeza: [
        'Cuando abatimos un bote pirata y encuentro dibujos de niños entre su chatarra... se me encoge el alma.',
      ],
      enojo: [
        '¡Me da igual qué fueron antes! Si apuntan un fusil contra nuestra gente, no merecen piedad.',
      ],
      orgullo: [
        'Demostramos que se puede tener fuerza sin convertirse en carroñero sin honor.',
      ],
      soberbia: [
        'Ellos son basura del océano; nosotros somos la nueva aristocracia de las olas.',
      ],
      lokito: [
        '¿Y si todos somos piratas en la historia de otro barco, Capitán? ¡Qué risa tan rara!',
      ],
      cansancio: [
        'Tanta sangre por cuatro tablas y un puñado de chatarra agota hasta el alma.',
      ],
    },
    buildChoices: (npcName) => [
      {
        id: 'humanidad',
        toneLabel: 'Compasión Real',
        toneKind: 'empatica',
        playerText:
          'Nos defenderemos siempre, pero jamás disfrutaremos el dolor ajeno. Sobrevivir no nos quitará la humanidad.',
        npcReply: `${npcName} baja la mirada con respeto: «Gracias por recordármelo cuando las cosas se ponen oscuras.»`,
        npcNextMood: 'equilibrio',
        affinityDelta: 12,
        mentalDelta: 11,
        playerNextMood: 'felicidad',
        outcomeNote: '+11 Salud Mental · Conciencia en paz',
      },
      {
        id: 'realismo',
        toneLabel: 'Realismo Naval',
        toneKind: 'pragmatica',
        playerText:
          'Quien venga en paz tendrá comercio; quien dispare recibirá acero. Reglas simples para un mundo roto.',
        npcReply: `${npcName} asiente con firmeza: «Justo y claro. Así sabe la tripulación dónde está parada.»`,
        npcNextMood: 'orgullo',
        affinityDelta: 7,
        mentalDelta: 5,
        outcomeNote: '+5 Salud Mental · Código claro',
      },
      {
        id: 'ironia',
        toneLabel: 'Ironía',
        toneKind: 'humor',
        playerText:
          'Al menos nuestros enemigos reciclan chatarra con entusiasmo... aunque preferiría que la enviaran por correo.',
        npcReply: `${npcName} suelta un resoplido divertido: «¡Sí, sus entregas a cañonazos son algo bruscas!»`,
        npcNextMood: 'felicidad',
        affinityDelta: 8,
        mentalDelta: 9,
        playerNextMood: 'felicidad',
        outcomeNote: '+9 Salud Mental · Tensión aliviada',
      },
      {
        id: 'crueldad',
        toneLabel: 'Soberbia / Desprecio',
        toneKind: 'soberbia',
        playerText:
          'Los débiles solo existen para alimentar al fuerte. Yo tomaré lo que quiera cuando quiera.',
        npcReply: `${npcName} da un paso atrás inquieto: «Hablas igual que los señores piratas que juramos combatir...»`,
        npcNextMood: 'tristeza',
        affinityDelta: -14,
        mentalDelta: -8,
        playerNextMood: 'soberbia',
        outcomeNote: '-8 Salud Mental · Desconfianza moral',
      },
    ],
  },
  {
    id: 'tormenta_y_casco',
    npcLines: {
      equilibrio: [
        'Cada ola fuerte hace cantar las juntas del casco. Escuchar la madera te dice antes que nadie si aguantará la noche.',
        'La bruma de esta zona tiene un sabor metálico extraño... mantén la lámpara encendida.',
      ],
      felicidad: [
        'El viento fresco en la cara hoy hasta recuerda los días de regata antes del colapso.',
      ],
      tristeza: [
        'Cuando llueve ceniza salada sobre el agua, parece que el cielo mismo estuviera llorando por las ciudades hundidas.',
      ],
      enojo: [
        '¡Maldita tormenta! Nos arranca los clavos del casco y encima atrae a las malditas medusas eléctricas.',
      ],
      orgullo: [
        'Este navío ha soportado golpes que habrían partido cualquier balsa improvisada. Qué gran trabajo hemos hecho.',
      ],
      soberbia: [
        '¡Que caigan rayos si quieren! Ninguna tormenta se atrevería a tragarse una nave dirigida por alguien como yo.',
      ],
      lokito: [
        'Las gotas de lluvia dicen códigos en morse sobre mi sombrero... ¡escucha, escucha!',
      ],
      cansancio: [
        'Achicar agua toda la madrugada me dejó los hombros molidos...',
      ],
    },
    buildChoices: (npcName) => [
      {
        id: 'apoyo',
        toneLabel: 'Cuidar el Casco',
        toneKind: 'empatica',
        playerText:
          'Revisaremos cada tabla juntos antes de que oscurezca. Tu oído en cubierta vale oro para todos nosotros.',
        npcReply: `${npcName} sonríe con gratitud: «Con alguien que escucha así a la nave, ninguna ola nos sorprende.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 11,
        mentalDelta: 9,
        playerNextMood: 'equilibrio',
        outcomeNote: '+9 Salud Mental · Moral marinera',
      },
      {
        id: 'ingenieria',
        toneLabel: 'Refuerzo Técnico',
        toneKind: 'pragmatica',
        playerText:
          'Reforzaremos mamparos con hierro y titanio en la próxima escala. La ingeniería vence al clima.',
        npcReply: `${npcName} coincide: «Eso nos dará margen incluso en mares de rango S.»`,
        npcNextMood: 'equilibrio',
        affinityDelta: 6,
        mentalDelta: 5,
        outcomeNote: '+5 Salud Mental · Seguridad naval',
      },
      {
        id: 'broma_clima',
        toneLabel: 'Desafío Alegre',
        toneKind: 'humor',
        playerText:
          '¡Mira el lado bueno: la lluvia nos lava el salitre gratis y riega los tomates marinos!',
        npcReply: `${npcName} ríe: «¡Vaya optimismo! Casi me convences de abrir el paraguas y tomar el té.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 9,
        mentalDelta: 10,
        playerNextMood: 'felicidad',
        outcomeNote: '+10 Salud Mental · Buen humor',
      },
      {
        id: 'temerario',
        toneLabel: 'Soberbia Temeraria',
        toneKind: 'soberbia',
        playerText:
          'Los marineros llorones temen al oleaje. Yo navego por el ojo del huracán porque puedo.',
        npcReply: `${npcName} resopla molesto: «El océano no aplaude la chulería, Capitán. Solo cobra peaje.»`,
        npcNextMood: 'enojo',
        affinityDelta: -12,
        mentalDelta: -6,
        playerNextMood: 'soberbia',
        outcomeNote: '-6 Salud Mental · Temeridad rechazada',
      },
    ],
  },
  {
    id: 'construir_imperio',
    npcLines: {
      equilibrio: [
        'Cada pueblo, reino o refugio que levantamos en tierra firme cambia la cara de este mundo roto. ¿Qué sueñas construir?',
        'La gente necesita murallas para dormir sin pesadillas y huertos para no pelear por migajas.',
      ],
      felicidad: [
        'Ver banderas propias ondear sobre una isla recuperada me llena de esperanza real.',
      ],
      tristeza: [
        '¿De qué sirve levantar torres si un día otro bando o un Rey del Mar puede reducirlo todo a escombros?',
      ],
      enojo: [
        '¡Fortalezas y cañones! Que los clanes piratas se estrellen contra nuestros muros.',
      ],
      orgullo: [
        'Pronto nuestro nombre resonará por todos los mares de One Pice.',
      ],
      soberbia: [
        'El mundo entero debería arrodillarse ante el imperio que vamos a alzar. Todos nos necesitarán.',
      ],
      lokito: [
        '¡Vamos a poner coronas de cangrejo en cada ayuntamiento y cobrar impuestos en guiso!',
      ],
      cansancio: [
        'Cargar madera y piedra bajo el sol para levantar asentamientos deja a cualquiera exhausto...',
      ],
    },
    buildChoices: (npcName, _npcMood, _state, npcId) => {
      const fem = isFemaleNpc(npcId);
      return [
      {
        id: 'hogar',
        toneLabel: 'Refugio para Todos',
        toneKind: 'empatica',
        playerText:
          'No construimos para presumir coronas, sino para que las familias tengan escuelas, comida y paz por la noche.',
        npcReply: `${npcName} asiente ${fem ? 'conmovida' : 'conmovido'}: «Por un hogar así vale la pena cargar cien piedras más.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 13,
        mentalDelta: 11,
        playerNextMood: 'felicidad',
        outcomeNote: '+11 Salud Mental · Propósito noble',
      },
      {
        id: 'estrategia',
        toneLabel: 'Red de Islas',
        toneKind: 'pragmatica',
        playerText:
          'Conectaremos almacenes, torretas, granjas y un búnker nuclear en las islas estratégicas.',
        npcReply: `${npcName} aprueba: «Una red autosuficiente es imposible de doblegar.»`,
        npcNextMood: 'orgullo',
        affinityDelta: 8,
        mentalDelta: 6,
        playerNextMood: 'orgullo',
        outcomeNote: '+6 Salud Mental · Visión de reino',
      },
      {
        id: 'broma_rey',
        toneLabel: 'Chiste Real',
        toneKind: 'humor',
        playerText:
          'Si me nombran emperador, mi primer decreto será prohibir madrugar cuando haya niebla.',
        npcReply: `${npcName} se carcajea: «¡Tienes mi voto vitalicio, Su Majestad Dormilona!»`,
        npcNextMood: 'felicidad',
        affinityDelta: 10,
        mentalDelta: 12,
        playerNextMood: 'felicidad',
        outcomeNote: '+12 Salud Mental · Espíritu ligero',
      },
      {
        id: 'tirania',
        toneLabel: 'Soberbia Imperial',
        toneKind: 'soberbia',
        playerText:
          'Los súbditos obedecerán sin chistar. Quien funde un imperio manda y los demás sirven.',
        npcReply: `${npcName} te mira con frialdad: «Si vas a crear otra tiranía, no cuentes con mi entusiasmo.»`,
        npcNextMood: 'enojo',
        affinityDelta: -15,
        mentalDelta: -7,
        playerNextMood: 'soberbia',
        outcomeNote: '-7 Salud Mental · Rechazo a la tiranía',
      },
    ];
    },
  },
  {
    id: 'suenos_y_locura',
    npcLines: {
      equilibrio: [
        'A veces cierro los ojos y casi oigo tráfico lejano y risas de una ciudad que ya no existe. ¿Tú todavía sueñas con tierra firme?',
        'Cuidar la cabeza aquí es tan difícil como cuidar el casco: la soledad y el estrés te comen despacio.',
      ],
      felicidad: [
        'Anoche dormí sin pesadillas por primera vez en meses. ¡Me siento nuevo!',
      ],
      tristeza: [
        'Hay madrugadas en que el silencio del océano pesa tanto que cuesta recordar por qué seguimos remando.',
      ],
      enojo: [
        '¡Las pesadillas me despiertan furioso con todo! Necesito descargar golpeando algo o voy a estallar.',
      ],
      orgullo: [
        'Muchos marineros perdieron la razón al ver caer sus ciudades; nosotros seguimos firmes.',
      ],
      soberbia: [
        'Mi mente es una fortaleza impenetrable; solo los débiles sucumben al pánico del abismo.',
      ],
      lokito: [
        '¡Shhh! ¿No ves que las nubes tienen forma de tenedor gigante? ¡Algo se cuece allá arriba!',
      ],
      cansancio: [
        'Confundo las horas del día... no sé si amaneció hace una hora o si nunca salió el sol.',
      ],
    },
    buildChoices: (npcName) => [
      {
        id: 'escuchar',
        toneLabel: 'Escucha Sincera',
        toneKind: 'empatica',
        playerText:
          'Cuando el peso sea demasiado grande, háblame aunque sea medianoche. Ninguno debería quedarse solo con sus fantasmas.',
        npcReply: `${npcName} respira profundo: «Gracias... saber que alguien escucha de verdad mantiene cuerda a la mente.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 14,
        mentalDelta: 14,
        playerNextMood: 'felicidad',
        outcomeNote: '+14 Salud Mental · Sanación emocional',
      },
      {
        id: 'rutina',
        toneLabel: 'Ancla Mental',
        toneKind: 'pragmatica',
        playerText:
          'Agua limpia, turnos de descanso y tareas claras. La rutina nos protege de perder la cabeza.',
        npcReply: `${npcName} asiente: «Cierto. Paso a paso, hora a hora, sin mirar el abismo más de la cuenta.»`,
        npcNextMood: 'equilibrio',
        affinityDelta: 6,
        mentalDelta: 7,
        outcomeNote: '+7 Salud Mental · Estabilidad',
      },
      {
        id: 'absurdo',
        toneLabel: 'Humor Surreal',
        toneKind: 'humor',
        playerText:
          'Si empezamos a hablar con las gaviotas y ellas nos responden con acento pirata, ahí sí pedimos vacaciones.',
        npcReply: `${npcName} se ríe fuerte: «¡Trato hecho! Mientras las gaviotas no cobren peaje, seguimos cuerdos.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 9,
        mentalDelta: 12,
        playerNextMood: 'felicidad',
        outcomeNote: '+12 Salud Mental · Risa terapéutica',
      },
      {
        id: 'negar',
        toneLabel: 'Soberbia / Negación',
        toneKind: 'soberbia',
        playerText:
          'El trauma y el agotamiento son inventos de gente blanda. Yo soy invulnerable a la locura.',
        npcReply: `${npcName} suspira preocupado: «Negar las heridas mentales es la forma más rápida de volverse lokito, Capitán.»`,
        npcNextMood: 'tristeza',
        affinityDelta: -10,
        mentalDelta: -9,
        playerNextMood: 'soberbia',
        outcomeNote: '-9 Salud Mental · Negación peligrosa',
      },
    ],
  },
  {
    id: 'reliquias_y_viejo_mundo',
    npcLines: {
      equilibrio: [
        'Cada ruina, faro apagado o pecio que exploramos guarda voces y objetos del mundo que perdimos.',
        '¿Qué crees que sentían los científicos que construyeron esos búnkeres antes de que todo se inundara?',
      ],
      felicidad: [
        'Encontrar música vieja o libros secos en un cofre nos recuerda todo lo bonito que aún vale rescatar.',
      ],
      tristeza: [
        'Recoger reliquias de gente que murió buscando salida me deja una mezcla amarga de gratitud y culpa.',
      ],
      enojo: [
        '¡Ellos jugaron con las fallas abisales y nosotros pagamos la factura entre ruinas tóxicas!',
      ],
      orgullo: [
        'Dominar la tecnología antigua nos pone diez pasos por delante de cualquier banda pirata.',
      ],
      soberbia: [
        'Los tesoros del Viejo Mundo pertenecen por derecho al capitán más capaz: es decir, a nosotros.',
      ],
      lokito: [
        '¡Ese cristal me susurró la contraseña del océano! Bueno... o tal vez era mi estómago rugiendo.',
      ],
      cansancio: [
        'Bucear entre fierros oxidados y trampas antiguas te saca hasta la última gota de energía.',
      ],
    },
    buildChoices: (npcName) => [
      {
        id: 'memoria',
        toneLabel: 'Honrar la Memoria',
        toneKind: 'empatica',
        playerText:
          'Aprendamos de sus errores y usemos lo que dejaron para proteger vidas, no para repetir su codicia.',
        npcReply: `${npcName} sonríe sereno: «Una promesa digna de recordar en cada expedición.»`,
        npcNextMood: 'equilibrio',
        affinityDelta: 11,
        mentalDelta: 9,
        playerNextMood: 'equilibrio',
        outcomeNote: '+9 Salud Mental · Sabiduría histórica',
      },
      {
        id: 'ciencia',
        toneLabel: 'Uso Práctico',
        toneKind: 'pragmatica',
        playerText:
          'Convertiremos cada plano, cristal y núcleo en mejores torretas, nanoreparadores y buques.',
        npcReply: `${npcName} asiente entusiasta: «Ciencia aplicada a sobrevivir un año más.»`,
        npcNextMood: 'orgullo',
        affinityDelta: 8,
        mentalDelta: 5,
        outcomeNote: '+5 Salud Mental · Enfoque técnico',
      },
      {
        id: 'broma_reliquia',
        toneLabel: 'Chiste Antiguo',
        toneKind: 'humor',
        playerText:
          'Ojalá en la próxima ruina encontremos una cafetera intacta del Viejo Mundo; pagaría un lingote de oro.',
        npcReply: `${npcName} ríe: «¡Una cafetera de rango SSS valdría más que diez cañones!»`,
        npcNextMood: 'felicidad',
        affinityDelta: 10,
        mentalDelta: 11,
        playerNextMood: 'felicidad',
        outcomeNote: '+11 Salud Mental · Nostalgia alegre',
      },
      {
        id: 'codicia',
        toneLabel: 'Soberbia Codiciosa',
        toneKind: 'soberbia',
        playerText:
          'Que los muertos se queden con sus historias; yo solo quiero poder absoluto y botín para mí.',
        npcReply: `${npcName} frunce el ceño: «Cuando solo buscas poder, acabas igual que los causantes del colapso.»`,
        npcNextMood: 'enojo',
        affinityDelta: -13,
        mentalDelta: -7,
        playerNextMood: 'soberbia',
        outcomeNote: '-7 Salud Mental · Codicia censurada',
      },
    ],
  },
];

function buildVegaSecretMarriageChoice(
  npcId: string,
  state: PersistentState
): NpcDialogueChoice | null {
  if (npcId !== 'vega' || state.vegaMarried) return null;
  const mood = getNpcMoodState(state, 'vega');
  if ((mood.affinity || 0) < 100) return null;
  return {
    id: 'propose_vega_marriage',
    toneLabel: '💍 Confesar amor y proponer matrimonio',
    toneKind: 'empatica',
    playerText:
      'Vega, después de todo lo que sobrevivimos juntos... ¿quieres casarte conmigo y mandar este mar a nuestro lado?',
    npcReply:
      '¡Sí, mil veces sí, Amorcito Hermoso! Pensé que jamás darías el paso. Desde hoy mi espada, mi brújula y cada disparo de protección son tuyos para siempre. ❤️',
    npcNextMood: 'felicidad',
    affinityDelta: 0,
    mentalDelta: 25,
    playerNextMood: 'felicidad',
    outcomeNote: '💍 ¡Casados! Vega ahora te llama "Amorcito Hermoso" y lanzará un ataque protector cada 10s',
  };
}

function withVegaSecretOption(
  choices: NpcDialogueChoice[],
  npcId: string,
  state: PersistentState
): NpcDialogueChoice[] {
  const secret = buildVegaSecretMarriageChoice(npcId, state);
  if (!secret) return choices;
  return [secret, ...choices.filter((c) => c.id !== 'propose_vega_marriage')].slice(0, 4);
}

function buildContextualGreeting(
  npcId: string,
  npcName: string,
  npcMood: NpcAttitudeMood,
  playerState: PersistentState,
  world?: WorldDialogueContext
): string {
  const v = playerState.vitals || createInitialVitals();
  const moodLabel = MOOD_META[npcMood]?.shortLabel || 'Sereno';

  if (npcId === 'vega' && playerState.vegaMarried) {
    return `[${moodLabel}] «Hola, Amorcito Hermoso ❤️. Tengo el radar y mi rayo protector cargados para cuidarte cada diez segundos en estas aguas.»`;
  }

  if (v.mentalHealth <= 28 || v.mood === 'lokito') {
    return `[${moodLabel}] «Capitán... tienes la mirada perdida y murmuras cosas sin sentido. ¡Respira hondo y háblame! Estoy aquí para traerte de vuelta.»`;
  }
  if (v.mood === 'soberbia') {
    return `[${moodLabel}] «Últimamente caminas mirando a todos por encima del hombro, Capitán. ¿Podemos hablar un segundo como iguales?»`;
  }
  if (v.thirst <= 25 || v.hunger <= 25) {
    return `[${moodLabel}] «Te ves pálido y te tiemblan las manos, Capitán. Bebe agua y come algo caliente o vas a desplomarte.»`;
  }
  if (world?.nearLeviathan) {
    return `[${moodLabel}] «¿Sientes esa vibración en el casco? Hay un Rey del Mar gigante cerca... Hablar mantiene los nervios bajo control.»`;
  }
  if (world?.weather === 'tormenta') {
    return `[${moodLabel}] «¡Qué tormenta brutal! Entre relámpagos y olas negras, dime cómo ves el rumbo.»`;
  }
  if (world?.npcAnimState === 'swimming' && Math.random() < 0.72) {
    return `[${moodLabel}] «*Sube del agua sacudiéndose el salitre* Estaba nadando junto al casco (${world.npcActivityLabel || 'revisando la quilla'}). ¿Necesitas algo, Capitán?»`;
  }
  if (world?.npcAnimState === 'interacting' && Math.random() < 0.52) {
    return `[${moodLabel}] «*Hace una pausa en su tarea* Justo estaba ${world.npcActivityLabel?.toLowerCase() || 'interactuando en cubierta'}. Dime qué ocurre.»`;
  }
  if (world?.npcAnimState === 'walking' && Math.random() < 0.44) {
    return `[${moodLabel}] «*Se detiene en mitad de su ronda* Mientras patrullaba la balsa noté el aire distinto... ¿cómo vamos?»`;
  }

  const charLines = CHARACTER_SIGNATURE_LINES[npcId];
  if (charLines && Math.random() < 0.48) {
    return `[${moodLabel}] «${pick(charLines)}»`;
  }

  const t = pick(TOPIC_TEMPLATES);
  const lines = t.npcLines[npcMood] || t.npcLines.equilibrio;
  return `[${moodLabel}] «${pick(lines)}»`;
}

export function getRichNpcAmbientDialogue(
  npcId: string,
  npcMood: NpcAttitudeMood,
  state: PersistentState,
  world: WorldDialogueContext
): string {
  const v = state.vitals || createInitialVitals();
  if (v.mentalHealth <= 28 && Math.random() < 0.4) {
    return pick([
      'Capitán, te ves alterado... ¡respira hondo y come o descansa un poco!',
      'Oye, ¿estás escuchando voces otra vez? ¡Mírame, sigue en cubierta conmigo!',
    ]);
  }
  if (world.nearLeviathan && Math.random() < 0.45) {
    return pick([
      '¡Silencio! Siento un gigante desplazando corrientes allá abajo...',
      'No dispares al Rey del Mar sin un arma poderosa... ¡mira el tamaño de su lomo!',
    ]);
  }
  if (world.weather === 'tormenta' && Math.random() < 0.45) {
    return pick([
      '¡Sujeten los barriles! ¡Viene otra ráfaga eléctrica sobre el mástil!',
      '¡Esta lluvia salada arde en los ojos, vigilen el timón!',
    ]);
  }
  const charLines = CHARACTER_SIGNATURE_LINES[npcId];
  if (charLines && Math.random() < 0.6) {
    return pick(charLines);
  }
  const t = pick(TOPIC_TEMPLATES);
  const lines = t.npcLines[npcMood] || t.npcLines.equilibrio;
  return pick(lines);
}

export function startNpcConversation(
  npcId: string,
  state: PersistentState,
  overrideName?: string,
  world?: WorldDialogueContext & { worldNpc?: WorldNpcEntity | null }
): NpcConversationSession {
  const svDef = SURVIVORS_CATALOG.find((s) => s.id === npcId);
  const wNpc = world?.worldNpc;
  const npcName = overrideName || wNpc?.name || svDef?.name || 'Aldeano Costero';
  const npcRole = world?.npcRoleLabel || wNpc?.title || svDef?.role || 'Habitante de Puerto Libre';
  const npcColor = wNpc?.color || svDef?.color || world?.proyectoNPersonality?.auraColor || '#38bdf8';
  const moodKey = wNpc ? wNpc.role : npcId;
  const personality =
    world?.proyectoNPersonality ||
    computeNpcProyectoNPersonality({
      npcId,
      role: wNpc?.role || (world?.spaceKind ? 'ciudadano' : npcId),
      spaceKind: world?.spaceKind || (world?.islandName ? 'pueblo' : 'barco'),
      worldSeed: world?.worldSeed ?? 0,
    });

  const npcMood = getNpcMoodState(state, npcId);
  const topic = pick(TOPIC_TEMPLATES);
  const baseGreeting =
    wNpc && Math.random() < 0.65
      ? `[${MOOD_META[npcMood.mood]?.shortLabel || 'Sereno'}] «${wNpc.greeting}»`
      : world?.spaceKind
        ? `[${personality.traitLabel}] ${personality.greetingPrefix} Aquí en ${world.islandName || 'este distrito'} (${npcRole}) te escucho.`
        : buildContextualGreeting(moodKey, npcName, npcMood.mood, state, world);
  const greeting =
    !world?.spaceKind && Math.random() < 0.35
      ? `${personality.greetingPrefix} ${baseGreeting}`
      : baseGreeting;
  const choices = withVegaSecretOption(topic.buildChoices(npcName, npcMood.mood, state, npcId), npcId, state);

  return {
    npcId,
    npcName,
    npcRole,
    npcColor,
    turn: 1,
    stage: 'choosing',
    currentPrompt: greeting,
    latestReply: '',
    latestOutcomeNote: '',
    choices,
    transcript: [
      {
        speaker: 'npc',
        name: npcName,
        text: greeting,
        moodBadge: MOOD_META[npcMood.mood].shortLabel,
      },
    ],
    usedTopicIds: [topic.id],
    milestoneClaimed: false,
    aiMode: true,
    aiLoading: false,
    aiError: null,
    npcAnimState: world?.npcAnimState || 'interacting',
    npcActivityLabel: world?.npcActivityLabel || 'Interactuando contigo',
    proyectoNPersonality: personality,
    spaceKind: world?.spaceKind,
  };
}

export function appendNpcChatHistory(
  state: PersistentState,
  npcId: string,
  entries: NpcTranscriptEntry[]
): void {
  if (!state.npcChatHistory) state.npcChatHistory = {};
  const existing = state.npcChatHistory[npcId] || [];
  const stamped: NpcHistoryEntry[] = entries.map((e, idx) => ({
    speaker: e.speaker,
    name: e.name,
    text: e.text,
    moodBadge: e.moodBadge,
    viaAi: e.viaAi,
    ts: Date.now() + idx,
  }));
  // Avoid duplicating trailing identical messages from reopened/merged sessions
  const combined = [...existing];
  for (const item of stamped) {
    const last = combined[combined.length - 1];
    if (last && last.speaker === item.speaker && last.text === item.text) continue;
    combined.push(item);
  }
  state.npcChatHistory[npcId] = combined.slice(-60);
}

export function chooseNpcDialogueOption(
  session: NpcConversationSession,
  choiceIndex: number,
  state: PersistentState
): NpcConversationSession {
  const choice = session.choices[choiceIndex];
  if (!choice || session.stage !== 'choosing') return session;

  const npcMood = getNpcMoodState(state, session.npcId);
  const isVegaMarriageChoice =
    choice.id === 'propose_vega_marriage' &&
    session.npcId === 'vega' &&
    npcMood.affinity >= 100 &&
    !state.vegaMarried;

  npcMood.affinity = Math.max(-100, Math.min(100, npcMood.affinity + choice.affinityDelta));
  npcMood.mood = choice.npcNextMood;
  npcMood.reason = isVegaMarriageChoice
    ? '¡Esposa del capitán! Llamándote Amorcito Hermoso ❤️'
    : choice.affinityDelta > 0
      ? 'Tu conversación mejoró su ánimo y confianza.'
      : 'Sintió tensión o arrogancia en tus palabras.';

  if (isVegaMarriageChoice) {
    state.vegaMarried = true;
    state.family.married = true;
    state.family.partnerId = 'vega';
    state.fame += 60;
  }

  const v = state.vitals || createInitialVitals();
  state.vitals = v;
  const targetPlayerMood = choice.playerNextMood || v.mood;
  shiftPlayerMood(state, targetPlayerMood, choice.mentalDelta, 55);
  if (choice.toneKind === 'soberbia') {
    v.pridePoints = Math.min(100, v.pridePoints + 24);
    v.mood = 'soberbia';
  } else if (choice.toneKind === 'empatica') {
    v.pridePoints = Math.max(0, v.pridePoints - 14);
  }

  const nextTranscript: NpcTranscriptEntry[] = [
    ...session.transcript,
    {
      speaker: 'player',
      name: state.playerProfile.name,
      text: choice.playerText,
    },
    {
      speaker: 'npc',
      name: session.npcName,
      text: choice.npcReply,
      moodBadge: MOOD_META[choice.npcNextMood].shortLabel,
    },
  ];
  if (isVegaMarriageChoice) {
    nextTranscript.push({
      speaker: 'sistema',
      name: '💍 Vínculo Secreto Desbloqueado',
      text: 'Vega ahora es tu esposa y te llama "Amorcito Hermoso". Pasiva activa: cada 10s dispara una descarga devastadora en toda la pantalla para protegerte.',
    });
  }

  return {
    ...session,
    npcRole: isVegaMarriageChoice ? 'Esposa y Navegante ❤️' : session.npcRole,
    stage: 'reading_reply',
    latestReply: choice.npcReply,
    latestOutcomeNote: `${choice.outcomeNote} · ${session.npcName}: ${MOOD_META[choice.npcNextMood].shortLabel}`,
    transcript: nextTranscript,
  };
}

function applyThreeTurnMilestoneIfDue(
  session: NpcConversationSession,
  state: PersistentState,
  npcMood: NpcMoodState
): { claimedNow: boolean; rewardSummary?: string; systemEntry?: NpcTranscriptEntry } {
  if (session.milestoneClaimed || session.turn < 3) {
    return { claimedNow: false };
  }
  npcMood.chatsCompleted += 1;
  const v = state.vitals || createInitialVitals();
  state.vitals = v;
  let rewardSummary = '';

  if (npcMood.mood === 'felicidad' || npcMood.affinity >= 25) {
    v.mentalHealth = Math.min(100, v.mentalHealth + 16);
    v.fatigue = Math.min(100, v.fatigue + 12);
    if (v.mentalHealth > 34 && v.mood === 'lokito') v.mood = 'felicidad';
    state.resources.agu += 1;
    if (npcMood.affinity >= 35) state.resources.gui += 1;
    state.fame += 15;
    rewardSummary =
      npcMood.affinity >= 35
        ? `✨ Charla sanadora (3/3): +16 Salud Mental · +12 Energía · +1 Agua · +1 Guiso · +15 Fama`
        : `✨ Buena charla (3/3): +16 Salud Mental · +12 Energía · +1 Agua · +15 Fama`;
  } else if (npcMood.mood === 'enojo') {
    const fem = isFemaleNpc(session.npcId);
    v.mentalHealth = Math.max(0, v.mentalHealth - 8);
    rewardSummary = `💢 Discusión agria (3/3): -8 Salud Mental · ${session.npcName} quedó ${fem ? 'enojada' : 'enojado'} contigo.`;
  } else {
    v.mentalHealth = Math.min(100, v.mentalHealth + 10);
    state.fame += 8;
    rewardSummary = `💬 Conversación completada (3/3): +10 Salud Mental · +8 Fama.`;
  }

  return {
    claimedNow: true,
    rewardSummary,
    systemEntry: {
      speaker: 'sistema',
      name: 'Resultado de la charla (3 ocasiones)',
      text: rewardSummary,
    },
  };
}

export function advanceNpcConversationAfterReply(
  session: NpcConversationSession,
  state: PersistentState,
  keepEndlessAfterThree = false
): NpcConversationSession {
  if (session.stage !== 'reading_reply') return session;

  const npcMood = getNpcMoodState(state, session.npcId);

  if (session.turn < 3 || keepEndlessAfterThree) {
    const milestone = applyThreeTurnMilestoneIfDue(session, state, npcMood);
    const nextTurn = session.turn + 1;
    const remaining = TOPIC_TEMPLATES.filter((t) => !session.usedTopicIds.includes(t.id));
    const topic = remaining.length > 0 ? pick(remaining) : pick(TOPIC_TEMPLATES);
    const lines = topic.npcLines[npcMood.mood] || topic.npcLines.equilibrio;
    const prompt = pick(lines);
    const choices = withVegaSecretOption(
      topic.buildChoices(session.npcName, npcMood.mood, state, session.npcId),
      session.npcId,
      state
    );

    const nextTranscript = [...session.transcript];
    if (milestone.systemEntry) nextTranscript.push(milestone.systemEntry);
    nextTranscript.push({
      speaker: 'npc',
      name: session.npcName,
      text: prompt,
      moodBadge: MOOD_META[npcMood.mood].shortLabel,
    });

    return {
      ...session,
      turn: nextTurn,
      stage: 'choosing',
      currentPrompt: prompt,
      latestReply: '',
      latestOutcomeNote: '',
      choices,
      transcript: nextTranscript,
      usedTopicIds: [...session.usedTopicIds, topic.id],
      milestoneClaimed: session.milestoneClaimed || milestone.claimedNow,
      finalRewardSummary: milestone.rewardSummary || session.finalRewardSummary,
    };
  }

  const milestone = applyThreeTurnMilestoneIfDue(session, state, npcMood);
  const nextTranscript = [...session.transcript];
  if (milestone.systemEntry) nextTranscript.push(milestone.systemEntry);

  return {
    ...session,
    stage: 'finished',
    milestoneClaimed: true,
    finalRewardSummary: milestone.rewardSummary,
    transcript: nextTranscript,
  };
}

interface AiApiChoiceRaw {
  toneKind?: string;
  toneLabel?: string;
  playerText?: string;
  npcReply?: string;
  npcNextMood?: string;
  affinityDelta?: number;
  mentalDelta?: number;
  outcomeNote?: string;
}

interface AiApiResponsePayload {
  ok?: boolean;
  error?: string;
  data?: {
    npcReply?: string;
    npcNextMood?: string;
    npcReason?: string;
    affinityDelta?: number;
    mentalDelta?: number;
    outcomeNote?: string;
    nextChoices?: AiApiChoiceRaw[];
    triggersVegaMarriage?: boolean;
  };
}

function mapAiChoices(rawChoices: AiApiChoiceRaw[] | undefined, fallbackChoices: NpcDialogueChoice[]): NpcDialogueChoice[] {
  if (!Array.isArray(rawChoices) || rawChoices.length === 0) return fallbackChoices;
  return rawChoices.slice(0, 4).map((c, idx) => {
    const toneKind = sanitizeToneKind(c.toneKind);
    const npcNextMood = sanitizeMood(c.npcNextMood);
    const affinityDelta = Math.max(-18, Math.min(18, Math.round(Number(c.affinityDelta) || 0)));
    const mentalDelta = Math.max(-12, Math.min(16, Math.round(Number(c.mentalDelta) || 0)));
    return {
      id: `ai_choice_${Date.now()}_${idx}`,
      toneKind,
      toneLabel: String(c.toneLabel || toneKind).slice(0, 24),
      playerText: String(c.playerText || 'Continuemos hablando.'),
      npcReply: typeof c.npcReply === 'string' ? c.npcReply : '',
      npcNextMood,
      affinityDelta,
      mentalDelta,
      playerNextMood:
        toneKind === 'soberbia'
          ? 'soberbia'
          : toneKind === 'humor' || toneKind === 'empatica'
            ? 'felicidad'
            : 'equilibrio',
      outcomeNote: String(
        c.outcomeNote || `${mentalDelta >= 0 ? `+${mentalDelta}` : mentalDelta} Salud Mental`
      ),
    };
  });
}

export interface ExternalAiNpcPayloadData {
  npcReply?: string;
  npcNextMood?: string;
  npcReason?: string;
  affinityDelta?: number;
  mentalDelta?: number;
  outcomeNote?: string;
  nextChoices?: AiApiChoiceRaw[];
  triggersVegaMarriage?: boolean;
}

export function buildNpcDialogueRequestPayload(
  session: NpcConversationSession,
  state: PersistentState,
  worldContext: WorldDialogueContext,
  playerMessage?: string
): Record<string, unknown> {
  const npcMood = getNpcMoodState(state, session.npcId);
  const manifest = buildLiveInventoryManifest(state);
  const pressHooks = getPressDialogueHooks(state);
  const newspaperHeadline = `[${pressHooks.stageBadge} · Marina: ${pressHooks.marinaTier} · Submundo: ${pressHooks.submundoTier}] ${pressHooks.corvusHeadline}`.slice(0, 140);
  return {
    npcId: session.npcId,
    npcName: session.npcName,
    npcRole: session.npcRole,
    npcMood: npcMood.mood,
    npcAffinity: npcMood.affinity,
    npcReason: npcMood.reason,
    npcAnimState: worldContext.npcAnimState || session.npcAnimState || 'interacting',
    npcActivityLabel: worldContext.npcActivityLabel || session.npcActivityLabel || 'Interactuando contigo',
    playerName: state.playerProfile.name,
    playerVitals: state.vitals,
    inventorySummary: manifest.summaryText,
    newspaperHeadline,
    worldContext,
    transcript: session.transcript.slice(-6),
    turn: session.turn,
    playerMessage: playerMessage || '',
    vegaAffinity100: session.npcId === 'vega' && npcMood.affinity >= 100 && !state.vegaMarried,
    vegaMarried: Boolean(session.npcId === 'vega' && state.vegaMarried),
  };
}

export function applyExternalAiNpcPayload(
  session: NpcConversationSession,
  state: PersistentState,
  d: ExternalAiNpcPayloadData,
  playerMessage?: string,
  viaTitan = false
): NpcConversationSession {
  const npcMood = getNpcMoodState(state, session.npcId);
  const nextMood = sanitizeMood(d.npcNextMood);
  const affDelta = Math.max(-18, Math.min(18, Math.round(Number(d.affinityDelta) || 0)));
  const menDelta = Math.max(-12, Math.min(16, Math.round(Number(d.mentalDelta) || 0)));
  const mappedChoices = mapAiChoices(d.nextChoices, session.choices);
  const npcReplyText = String(d.npcReply || '...').trim();

  let marriedJustNow = false;
  if (
    session.npcId === 'vega' &&
    !state.vegaMarried &&
    npcMood.affinity >= 100 &&
    Boolean(d.triggersVegaMarriage)
  ) {
    state.vegaMarried = true;
    state.family.married = true;
    state.family.partnerId = 'vega';
    state.fame += 60;
    marriedJustNow = true;
  }

  const nextChoices = withVegaSecretOption(mappedChoices, session.npcId, state);

  if (playerMessage) {
    npcMood.affinity = Math.max(-100, Math.min(100, npcMood.affinity + affDelta));
    npcMood.mood = nextMood;
    if (marriedJustNow) {
      npcMood.reason = '¡Esposa del capitán! Llamándote Amorcito Hermoso ❤️';
    } else if (d.npcReason) {
      npcMood.reason = String(d.npcReason).slice(0, 140);
    }
    shiftPlayerMood(state, state.vitals.mood, menDelta, 55);

    const updatedTranscript: NpcTranscriptEntry[] = [
      ...session.transcript,
      {
        speaker: 'player',
        name: state.playerProfile.name,
        text: playerMessage,
      },
      {
        speaker: 'npc',
        name: session.npcName,
        text: npcReplyText,
        moodBadge: MOOD_META[nextMood].shortLabel,
        viaAi: true,
      },
    ];
    if (marriedJustNow) {
      updatedTranscript.push({
        speaker: 'sistema',
        name: '💍 Matrimonio Secreto con Vega',
        text: '¡Conquistaste a Vega al 100%! Ahora te llama "Amorcito Hermoso" y desata un golpe protector en todo el mapa cada 10s.',
      });
    }

    const milestone = applyThreeTurnMilestoneIfDue(session, state, npcMood);
    if (milestone.systemEntry) updatedTranscript.push(milestone.systemEntry);

    return {
      ...session,
      npcRole: marriedJustNow || state.vegaMarried ? 'Esposa y Navegante ❤️' : session.npcRole,
      aiLoading: false,
      aiError: null,
      stage: 'reading_reply',
      latestReply: npcReplyText,
      latestOutcomeNote: marriedJustNow
        ? '💍 ¡Casados! Vega te llama "Amorcito Hermoso" y activa su protección cada 10s'
        : `${d.outcomeNote || (viaTitan ? 'Respuesta vía TITÁN HTTP-RPC' : 'Respuesta generada por IA')} · ${session.npcName}: ${MOOD_META[nextMood].shortLabel}`,
      choices: nextChoices,
      transcript: updatedTranscript,
      milestoneClaimed: session.milestoneClaimed || milestone.claimedNow,
      finalRewardSummary: milestone.rewardSummary || session.finalRewardSummary,
    };
  }

  const updatedTranscript: NpcTranscriptEntry[] = [
    ...session.transcript,
    {
      speaker: 'npc',
      name: session.npcName,
      text: npcReplyText,
      moodBadge: MOOD_META[nextMood].shortLabel,
      viaAi: true,
    },
  ];

  return {
    ...session,
    aiLoading: false,
    aiError: null,
    stage: 'choosing',
    currentPrompt: npcReplyText,
    choices: nextChoices,
    transcript: updatedTranscript,
  };
}

export async function requestAiNpcTurn(
  session: NpcConversationSession,
  state: PersistentState,
  worldContext: WorldDialogueContext,
  playerMessage?: string
): Promise<{ ok: boolean; session: NpcConversationSession }> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 24000);
  try {
    const res = await fetch(resolveApiUrl('/api/ai/npc-chat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify(buildNpcDialogueRequestPayload(session, state, worldContext, playerMessage)),
    });

    const parsed = await readJsonSafe<AiApiResponsePayload>(res);
    const payload = parsed.data;
    if (!parsed.ok || !payload?.ok || !payload?.data) {
      return {
        ok: false,
        session: {
          ...session,
          aiLoading: false,
          aiError: parsed.error || payload?.error || `Error del servidor de IA (${res.status})`,
        },
      };
    }

    return {
      ok: true,
      session: applyExternalAiNpcPayload(session, state, payload.data, playerMessage, false),
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      session: {
        ...session,
        aiLoading: false,
        aiError: isAbort
          ? 'La IA tardó demasiado (>18s). Puedes continuar con el diálogo narrativo.'
          : err instanceof Error
            ? err.message
            : 'No se pudo conectar con la IA de diálogos.',
      },
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

const PLAYER_ASKED_INVENTORY_REGEX =
  /(inventar|bodega|almac|recurso|suministr|provision|material|madera|chatarra|hierro|titanio|cristal|tecnolog|fragment|oro|comida|guiso|agua|hambre|sed|pez|peces|vegetal|verdura|racion|ración|adán|adan|cuánto.*tenemos|cuanto.*tenemos|qué.*tenemos|que.*tenemos)/i;

function pickPersonaFlourish(
  npcId: string,
  state: PersistentState,
  turn: number,
  seedLen: number
): string {
  const idx = (turn + seedLen) % 3;
  switch (npcId) {
    case 'kiko':
      return idx === 0 ? '¡SÚPER!' : idx === 1 ? '¡Con este casco de acero seguimos!' : '¡A toda máquina!';
    case 'broko':
      return idx === 0
        ? '¡Yohohoho!'
        : idx === 1
          ? 'Aunque solo me queden huesos, sigo firme contigo.'
          : 'Mi violín acompaña cada palabra.';
    case 'vega':
      return state.vegaMarried
        ? idx === 0
          ? 'Amorcito Hermoso ❤️.'
          : 'Siempre a tu lado en cubierta ❤️.'
        : idx === 0
          ? 'Mantengo el rumbo bajo control.'
          : 'Mi espada respalda tus órdenes.';
    case 'morgana':
      return idx === 0 ? 'Mis tres sables no dudan.' : 'Al grano, Capitán.';
    case 'nerea':
      return idx === 0 ? 'Leo el viento mejor que nadie.' : 'Cada movimiento cuenta en el mar.';
    case 'beto':
      return idx === 0 ? 'Aquí estoy firme en cubierta.' : 'Cuenta con mis patadas y mi apoyo.';
    case 'pipo':
      return idx === 0 ? '¡Mi puntería no falla cuando importa!' : '¡Ojo avizor desde la proa!';
    case 'choppo':
      return idx === 0 ? '¡Cuenta conmigo para cuidar al equipo!' : '¡Siempre pendiente de la tripulación!';
    case 'robina':
      return idx === 0 ? 'Cada detalle encaja con paciencia.' : 'Observo cada señal del horizonte.';
    case 'jinbo':
      return idx === 0 ? 'Las corrientes acompañan nuestra decisión.' : 'Honro la palabra dada en alta mar.';
    default:
      return '';
  }
}

function buildThreadMatchedChoices(
  intent: string,
  npcName: string,
  nextMood: NpcAttitudeMood,
  npcId: string,
  _state: PersistentState,
  rawMsg: string
): NpcDialogueChoice[] {
  const fem = isFemaleNpc(npcId);
  const shortFocus = rawMsg.replace(/[¿?¡!]+/g, '').trim().slice(0, 44);
  if (intent === 'inventory' || intent === 'ship') {
    return [
      {
        id: `th_inv_plan_${Date.now()}`,
        toneLabel: 'Plan de Bodega',
        toneKind: 'pragmatica',
        playerText: 'Organicemos lo que tenemos en bodega y almacenes para priorizar el casco y armas.',
        npcReply: `${npcName} asiente: «De acuerdo, Capitán. Separaré madera, hierro y fragmentos para la siguiente forja.»`,
        npcNextMood: 'orgullo',
        affinityDelta: 7,
        mentalDelta: 6,
        outcomeNote: '+6 Salud Mental · Logística clara',
      },
      {
        id: `th_inv_farm_${Date.now()}`,
        toneLabel: 'Expedición',
        toneKind: 'empatica',
        playerText: 'Hagamos escala en la próxima isla rica para recolectar sin exigir de más a la tripulación.',
        npcReply: `${npcName} sonríe ${fem ? 'tranquila' : 'tranquilo'}: «Buen criterio. Con pico, hacha y calma volveremos cargados.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 9,
        mentalDelta: 8,
        outcomeNote: '+8 Salud Mental · Ruta equilibrada',
      },
      {
        id: `th_inv_joke_${Date.now()}`,
        toneLabel: 'Humor',
        toneKind: 'humor',
        playerText: '¡Mientras no nos falten clavos para que el barco no se desarme a mitad del océano, todo bien!',
        npcReply: `${npcName} ríe: «¡Ja! Prometo revisar cada tabla antes de que zarpes sin mirar.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 8,
        mentalDelta: 9,
        outcomeNote: '+9 Salud Mental · Buen ánimo',
      },
      {
        id: `th_inv_push_${Date.now()}`,
        toneLabel: 'Exigencia',
        toneKind: 'soberbia',
        playerText: 'Quiero resultados y materiales ya; no acepto excusas ni falta de recursos.',
        npcReply: `${npcName} frunce el ceño: «Las vetas y las olas no obedecen gritos, Capitán.»`,
        npcNextMood: 'enojo',
        affinityDelta: -10,
        mentalDelta: -5,
        outcomeNote: '-5 Salud Mental · Tensión en cubierta',
      },
    ];
  }
  if (intent === 'navigation' || intent === 'combat' || intent === 'bounty' || intent === 'plan') {
    return [
      {
        id: `th_nav_scout_${Date.now()}`,
        toneLabel: 'Estrategia',
        toneKind: 'pragmatica',
        playerText: shortFocus
          ? `Sobre "${shortFocus}": tracemos el siguiente paso con calma y vigilemos los flancos.`
          : 'Ajustemos velas y revisemos el radar antes de cruzar al siguiente archipiélago.',
        npcReply: `${npcName} confirma: «Plan claro. Cubriremos flancos contra piratas y patrullas navales.»`,
        npcNextMood: 'equilibrio',
        affinityDelta: 7,
        mentalDelta: 6,
        outcomeNote: '+6 Salud Mental · Rumbo seguro',
      },
      {
        id: `th_nav_team_${Date.now()}`,
        toneLabel: 'Respaldo',
        toneKind: 'empatica',
        playerText: 'Ninguno enfrentará este mar solo; cubrámonos las espaldas si aparece un coloso.',
        npcReply: `${npcName} asiente con firmeza: «Contigo al frente no temo ni a los Reyes del Mar.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 11,
        mentalDelta: 10,
        outcomeNote: '+10 Salud Mental · Moral alta',
      },
      {
        id: `th_nav_joke_${Date.now()}`,
        toneLabel: 'Optimismo',
        toneKind: 'humor',
        playerText: '¡Si se cruza un navío enemigo, al menos nos ahorra ir a buscar botín lejos!',
        npcReply: `${npcName} suelta una risa: «¡Ja! Qué optimismo tan peligroso, Capitán.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 8,
        mentalDelta: 10,
        outcomeNote: '+10 Salud Mental · Confianza alegre',
      },
      {
        id: `th_nav_ego_${Date.now()}`,
        toneLabel: 'Soberbia',
        toneKind: 'soberbia',
        playerText: 'Todos deben apartarse de mi camino; nadie en estos mares puede igualarme.',
        npcReply: `${npcName} suspira: «La arrogancia atrae emboscadas más rápido que un cartel de recompensa.»`,
        npcNextMood: 'enojo',
        affinityDelta: -11,
        mentalDelta: -6,
        outcomeNote: '-6 Salud Mental · Desaprobación',
      },
    ];
  }
  if (intent === 'vitals' || intent === 'romance' || intent === 'greeting' || intent === 'mood_check') {
    return [
      {
        id: `th_vit_care_${Date.now()}`,
        toneLabel: 'Cuidado Mutuo',
        toneKind: 'empatica',
        playerText: 'Tu bienestar y el de la tripulación importan primero; cuidémonos entre guardias.',
        npcReply: `${npcName} sonríe ${fem ? 'agradecida' : 'agradecido'}: «Cuidar a la banda es lo que te hace un gran capitán.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 11,
        mentalDelta: 10,
        outcomeNote: '+10 Salud Mental · Vínculo cercano',
      },
      {
        id: `th_vit_focus_${Date.now()}`,
        toneLabel: 'Seguimiento',
        toneKind: 'pragmatica',
        playerText: shortFocus
          ? `Sigamos con calma lo que hablamos sobre "${shortFocus}" y mantengamos la guardia.`
          : 'Mantengamos el ritmo estable y vigilemos el estado de todo el equipo.',
        npcReply: `${npcName} asiente: «Me alegra que mantengamos el hilo. Seguimos firmes en eso.»`,
        npcNextMood: 'equilibrio',
        affinityDelta: 7,
        mentalDelta: 6,
        outcomeNote: '+6 Salud Mental · Hilo continuo',
      },
      {
        id: `th_vit_joke_${Date.now()}`,
        toneLabel: 'Broma',
        toneKind: 'humor',
        playerText: '¡Al final la mejor medicina del océano es reírnos un rato entre guardias!',
        npcReply: `${npcName} ríe con ganas: «¡Sin duda! Así hasta el salitre se pasa mejor.»`,
        npcNextMood: 'felicidad',
        affinityDelta: 9,
        mentalDelta: 11,
        outcomeNote: '+11 Salud Mental · Alegría a bordo',
      },
      {
        id: `th_vit_cold_${Date.now()}`,
        toneLabel: 'Frialdad',
        toneKind: 'soberbia',
        playerText: 'No tenemos tiempo para sentimentalismos; cada quien que aguante su parte.',
        npcReply: `${npcName} se queda en silencio ${fem ? 'herida' : 'herido'}: «Entendido... no volveré a molestar con eso.»`,
        npcNextMood: 'tristeza',
        affinityDelta: -12,
        mentalDelta: -7,
        outcomeNote: '-7 Salud Mental · Distancia emocional',
      },
    ];
  }

  // Thread-coherent continuation for general, humor, broko, history, crew
  const topicAnchor = shortFocus ? `"${shortFocus}"` : 'este tema';
  return [
    {
      id: `th_gen_emp_${Date.now()}`,
      toneLabel: 'Empatía',
      toneKind: 'empatica',
      playerText: `Aprecio lo que me cuentas sobre ${topicAnchor}; quiero entenderte mejor.`,
      npcReply: `${npcName} sonríe ${fem ? 'sincera' : 'sincero'}: «Gracias por escucharme de verdad, Capitán. Eso fortalece la confianza a bordo.»`,
      npcNextMood: 'felicidad',
      affinityDelta: 10,
      mentalDelta: 9,
      outcomeNote: '+9 Salud Mental · Vínculo cercano',
    },
    {
      id: `th_gen_prag_${Date.now()}`,
      toneLabel: 'Continuar Hilo',
      toneKind: 'pragmatica',
      playerText: `Tomemos lo esencial de ${topicAnchor} y apliquémoslo en la travesía de hoy.`,
      npcReply: `${npcName} asiente con claridad: «Me parece perfecto. Así cada charla nos vuelve más fuertes.»`,
      npcNextMood: nextMood === 'enojo' ? 'equilibrio' : nextMood,
      affinityDelta: 7,
      mentalDelta: 6,
      outcomeNote: '+6 Salud Mental · Hilo coherente',
    },
    {
      id: `th_gen_hum_${Date.now()}`,
      toneLabel: 'Humor',
      toneKind: 'humor',
      playerText: `¡Con historias así sobre ${topicAnchor}, hasta los monstruos marinos querrán escucharnos!`,
      npcReply: `${npcName} suelta una risa franca: «¡Ja! Contigo en cubierta nunca falta buen humor.»`,
      npcNextMood: 'felicidad',
      affinityDelta: 9,
      mentalDelta: 10,
      outcomeNote: '+10 Salud Mental · Moral alegre',
    },
    {
      id: `th_gen_sob_${Date.now()}`,
      toneLabel: 'Desdén',
      toneKind: 'soberbia',
      playerText: 'Basta de charlas; lo único que importa en este barco es obedecer mis órdenes.',
      npcReply: `${npcName} baja la mirada ${fem ? 'molesta' : 'molesto'}: «Como ordenes, Capitán... pero el respeto no se impone a gritos.»`,
      npcNextMood: 'enojo',
      affinityDelta: -11,
      mentalDelta: -6,
      outcomeNote: '-6 Salud Mental · Tensión a bordo',
    },
  ];
}

export function generateLocalAiFallbackTurn(
  session: NpcConversationSession,
  state: PersistentState,
  worldContext: WorldDialogueContext,
  playerMessage?: string
): NpcConversationSession {
  return safeSubsystemRun(session, () => {
    const npcMood = getNpcMoodState(state, session.npcId);
    const { totals } = buildLiveInventoryManifest(state);
    const rawMsg = (playerMessage || '').trim();
    const low = rawMsg.toLowerCase();
    const fem = isFemaleNpc(session.npcId);
    const recentNpcTurns = session.transcript.filter((t) => t.speaker === 'npc').slice(-2);
    const lastNpcText = recentNpcTurns[recentNpcTurns.length - 1]?.text || '';
    const lastPlayerText =
      session.transcript.filter((t) => t.speaker === 'player').slice(-1)[0]?.text || '';

    const askedInventory = PLAYER_ASKED_INVENTORY_REGEX.test(low);
    const dnaPers = session.proyectoNPersonality;
    const baseFlourish = pickPersonaFlourish(session.npcId, state, session.turn, rawMsg.length);
    const flourish = baseFlourish || (dnaPers && dnaPers.idleBarks.length > 0 ? `(${dnaPers.idleBarks[session.turn % dnaPers.idleBarks.length]})` : '');
    const where =
      worldContext.islandName || (worldContext.dangerousWater ? 'aguas peligrosas' : 'mar abierto');
    const isVegaSpouse = session.npcId === 'vega' && Boolean(state.vegaMarried);
    const addr = isVegaSpouse ? 'Amorcito Hermoso' : state.playerProfile.name || 'Capitán';
    const svDef = SURVIVORS_CATALOG.find((s) => s.id === session.npcId);

    let intent = 'general';
    let replyCore = '';
    let nextMood: NpcAttitudeMood = npcMood.mood;
    let affDelta = 4;
    let menDelta = 5;

    if (
      /^(hola|buenas|ey|hey|saludos|que tal|qué tal|buen dia|buenos dias|buenas tardes|buenas noches)\b/.test(
        low
      )
    ) {
      intent = 'greeting';
      replyCore = isVegaSpouse
        ? `¡Hola, Amorcito Hermoso ❤️! Estoy bien aquí en ${where}, atenta por si quieres hablar o zarpar.`
        : `¡Hola, ${addr}! Aquí me tienes ${fem ? 'lista' : 'listo'} en ${where}, con ánimo ${MOOD_META[npcMood.mood].shortLabel.toLowerCase()}. ¿De qué quieres hablar?`;
      nextMood = npcMood.mood === 'enojo' ? 'equilibrio' : 'felicidad';
      affDelta = 5;
      menDelta = 6;
    } else if (
      /(como estas|cómo estás|cómo te sientes|como te sientes|todo bien|ánimo|animo|estás bien|estas bien|confias|confías)/.test(
        low
      )
    ) {
      intent = 'mood_check';
      const relDesc =
        npcMood.affinity >= 70
          ? fem
            ? 'muy unida a ti y confiada'
            : 'muy unido a ti y confiado'
          : npcMood.affinity >= 20
            ? fem
              ? 'cómoda y firme en tu banda'
              : 'cómodo y firme en tu banda'
            : npcMood.affinity < 0
              ? fem
                ? 'algo tensa todavía'
                : 'algo tenso todavía'
              : fem
                ? 'serena y concentrada'
                : 'sereno y concentrado';
      replyCore = `Me siento ${relDesc} (${npcMood.affinity}/100 de afinidad), ${addr}. ${
        npcMood.mood === 'cansancio'
          ? 'Un poco agotad' + (fem ? 'a' : 'o') + ' por la guardia, pero sigo a tu lado.'
          : npcMood.mood === 'enojo'
            ? 'Todavía traigo algo de rabia encima, aunque agradezco que preguntes directo.'
            : `En ${where} mantengo la moral firme.`
      }`;
      nextMood = npcMood.mood === 'enojo' || npcMood.mood === 'cansancio' ? 'equilibrio' : 'felicidad';
      affDelta = 6;
      menDelta = 7;
    } else if (
      /(pasado|historia|origen|sueño|sueno|meta|por qué te uniste|porque te uniste|quién eres|quien eres|cuéntame de ti|cuentame de ti)/.test(
        low
      )
    ) {
      intent = 'history';
      const lore = svDef?.loreCodex || svDef?.personality || 'Sobreviviente curtido de estos mares.';
      replyCore = `Sobre mi historia: ${lore} Ahora mi meta es ver hasta dónde llegamos juntos en esta travesía, ${addr}.${flourish ? ` ${flourish}` : ''}`;
      nextMood = 'orgullo';
      affDelta = 7;
      menDelta = 6;
    } else if (
      /(qué hacemos|que hacemos|consejo|recomiendas|siguiente paso|plan|objetivo|misión|mision|ahora qué|ahora que)/.test(
        low
      )
    ) {
      intent = 'plan';
      replyCore = `Si me pides consejo directo para hoy en ${where} (Día ${state.dayCount}): conviene asegurar las misiones pendientes, explorar una isla nueva para conseguir planos o fragmentos y no bajar la guardia con el casco.${flourish ? ` ${flourish}` : ''}`;
      nextMood = 'equilibrio';
      affDelta = 6;
      menDelta = 6;
    } else if (
      /(vega|kiko|franko|nerea|nani|beto|sanjo|pipo|usopo|morgana|zoru|choppo|robina|broko|jinbo|sabo|tripulaci)/.test(
        low
      ) &&
      !/(amor|boda|casar)/.test(low)
    ) {
      intent = 'crew';
      const unlockedNames = state.survivors
        .filter((sv) => sv.unlocked && sv.id !== session.npcId)
        .map((sv) => SURVIVORS_CATALOG.find((c) => c.id === sv.id)?.name.split(' ')[0])
        .filter(Boolean);
      replyCore =
        unlockedNames.length > 0
          ? `Con el resto de la banda (${unlockedNames.join(', ')}) nos cubrimos bien la espalda en cubierta; cada quien aporta su oficio cuando la cosa se complica.${flourish ? ` ${flourish}` : ''}`
          : `Por ahora somos pocos en cubierta, así que nos toca confiar el doble uno en el otro hasta reclutar más compañeros.${flourish ? ` ${flourish}` : ''}`;
      nextMood = 'felicidad';
      affDelta = 6;
      menDelta = 6;
    } else if (askedInventory && /(hambre|comida|agua|sed|guiso|pez|peces|vegetal|verdura|salud|curar|hp|cansad|dormir)/.test(low)) {
      intent = 'vitals';
      replyCore =
        totals.gui > 0 || totals.agu > 0 || totals.pez > 0
          ? `Sobre las provisiones reales: entre bolsillo, barco y almacenes guardamos ${totals.gui} guisos, ${totals.pez} peces, ${totals.veg} vegetales y ${totals.agu} de agua; alcanza bien para comer e hidratarnos.`
          : `Revisé bolsillo, barco y almacenes y vamos justos: ${totals.gui} guisos y ${totals.agu} de agua; conviene pescar o usar el destilador pronto.`;
      nextMood = totals.gui > 0 && totals.agu > 0 ? 'felicidad' : 'cansancio';
      affDelta = 4;
      menDelta = 6;
    } else if (askedInventory) {
      intent = 'inventory';
      replyCore = `Sobre lo que preguntaste de suministros reales (bolsillo + bodega Nv.${state.shipHoldLevel || 1} + almacenes): tenemos ${totals.totalFragments} fragmentos (${totals.frag_epico} épicos, ${totals.frag_legendario} legendarios, ${totals.frag_divino} divinos, ${totals.cel_frag} celestiales), ${totals.mad} madera, ${totals.cht} chatarra, ${totals.hie} hierro, ${totals.tit} titanio, ${totals.cri} cristal y ${totals.oro} oro.`;
      nextMood = totals.totalFragments > 0 || totals.oro >= 10 ? 'orgullo' : 'equilibrio';
      affDelta = 5;
      menDelta = 5;
    } else if (/(isla|rumbo|donde|dónde|mapa|ruta|naveg|ir|norte|sur|este|oeste|bioma|clima|tormenta)/.test(low)) {
      intent = 'navigation';
      replyCore = `Respecto a la navegación desde ${where}: el clima está ${worldContext.weather} y con nuestro barco Nv.${state.raft.level} podemos abrir ruta hacia islas sin explorar cuidando la distancia.${flourish ? ` ${flourish}` : ''}`;
      nextMood = 'equilibrio';
      affDelta = 5;
      menDelta = 5;
    } else if (/(water|astillero|barco|navio|navío|balsa|casco|mejora|forja|arma|espada|pico|hacha)/.test(low)) {
      intent = 'ship';
      replyCore = `Sobre el navío y tu equipo: el casco va en Nv.${state.raft.level} (bodega Nv.${state.shipHoldLevel || 1}) y llevas ${state.ownedWeapons.length} armas/herramientas registradas; recuerda equipar Hacha para talar y Pico para vetas minerales.${flourish ? ` ${flourish}` : ''}`;
      nextMood = 'orgullo';
      affDelta = 5;
      menDelta = 6;
    } else if (/(hueso|esqueleto|sombra|musica|música|cancion|canción|violín|violin)/.test(low)) {
      intent = 'broko';
      replyCore =
        session.npcId === 'broko'
          ? `¡Yohohoho! La música mantiene el alma tibia aunque ya no tenga carne ni oídos para escucharla.`
          : `Una buena melodía en cubierta siempre levanta el ánimo cuando el horizonte se cierra.${flourish ? ` ${flourish}` : ''}`;
      nextMood = 'felicidad';
      affDelta = 5;
      menDelta = 7;
    } else if (/(marina|cartel|bounty|recompensa|gobierno|alba|clan|alianza|guerrero|rey pirata|emperador|supernova|periodico|periódico|correo|corvus|noticia|salto|reputacion|reputación)/.test(low)) {
      intent = 'bounty';
      const hooks = getPressDialogueHooks(state);
      replyCore =
        state.bounty > 0
          ? `¿Leíste "El Correo del Horizonte" de "Pluma Negra" Corvus (${hooks.stageBadge})? Tu cartel marca ${state.bounty.toLocaleString()} B (${hooks.marinaTier} ante La Marina · ${hooks.submundoTier} en puertos). Además: "${hooks.photoQuirk}"`
          : `En la etapa ${hooks.stageBadge}, "Pluma Negra" Corvus aún te vigila de reojo (${hooks.marinaTier} · ${hooks.submundoTier}). Buen momento para reforzar nuestro navío y elegir bien nuestras alianzas.`;
      nextMood = 'equilibrio';
      affDelta = 4;
    } else if (/(amor|boda|casar|corazon|corazón|guapa|guapo|familia|hijo|hija|quiero|te amo)/.test(low)) {
      intent = 'romance';
      replyCore =
        session.npcId === 'vega'
          ? state.vegaMarried
            ? 'Siempre estaré contigo frente a cualquier tormenta, Amorcito Hermoso. ❤️'
            : npcMood.affinity >= 100
              ? '¿Me lo dices en serio, Capitán? Si quieres dar ese paso, propónmelo con el corazón y seré tuya para siempre. ❤️'
              : 'Me halagas, Capitán... sigamos compartiendo batallas y confianza, y ya veremos adónde nos lleva el mar.'
          : `Se agradece el cariño, ${addr}: nuestra lealtad en esta tripulación vale oro.${flourish ? ` ${flourish}` : ''}`;
      nextMood = 'felicidad';
      affDelta = session.npcId === 'vega' ? 8 : 5;
      menDelta = 7;
    } else if (/(hambre|sed|cansad|dormir|salud|curar|hp)/.test(low)) {
      intent = 'vitals';
      replyCore = `Si notas cansancio o heridas en cubierta, tómate un respiro, come o bebe antes de bajar a pelear; prefiero que entres entero a la próxima isla.${flourish ? ` ${flourish}` : ''}`;
      nextMood = 'equilibrio';
      affDelta = 5;
      menDelta = 6;
    } else if (/(lucha|pelea|enemigo|haki|atacar|kraken|leviatan|leviatán|rey del mar|jefe|boss)/.test(low)) {
      intent = 'combat';
      replyCore = `Respecto al combate en ${where}: ${
        worldContext.nearLeviathan
          ? 'hay un Rey del Mar rondando cerca, así que prepara armas de rareza alta y esquiva sus embestidas'
          : 'mantengamos distancia táctica y prioricemos armas de buena rareza'
      }${state.haki?.unlocked ? ' apoyándonos en tu Haki' : ''}.${flourish ? ` ${flourish}` : ''}`;
      nextMood = 'orgullo';
      affDelta = 5;
      menDelta = 4;
    } else if (/(broma|risa|chiste|jaja|jeje)/.test(low)) {
      intent = 'humor';
      replyCore = `¡Jajaja! Hacía falta reírse un poco en plena guardia, ${addr}.${flourish ? ` ${flourish}` : ''}`;
      nextMood = 'felicidad';
      affDelta = 6;
      menDelta = 8;
    } else {
      const msgSig = low.replace(/[^a-z0-9áéíóúñ]+/g, ' ').trim().slice(0, 64) || 'empty';
      const cacheKey = `${session.npcId}:${session.turn}:${npcMood.mood}:${msgSig}:${isVegaSpouse ? 1 : 0}`;
      const cached = npcFallbackReplyCache.get(cacheKey);
      if (cached) {
        replyCore = cached;
      } else {
        const cleanSnippet = rawMsg.replace(/[¿?¡!]+/g, '').trim().slice(0, 72);
        const isQuestion =
          rawMsg.includes('?') ||
          /^(qué|que|cómo|como|cuál|cual|por qué|porque|quién|quien|cuándo|cuando|puedes|crees|sabes|tienes)\b/i.test(
            rawMsg
          );
        if (cleanSnippet) {
          const threadHint =
            lastPlayerText && lastPlayerText !== rawMsg
              ? ' Siguiendo ese mismo hilo,'
              : lastNpcText
                ? ' Manteniéndome en lo que hablábamos,'
                : '';
          replyCore = isQuestion
            ? `Sobre "${cleanSnippet}": te respondo claro, ${addr} — aquí en ${where} yo apostaría por ir con cabeza, cuidar al equipo y resolverlo paso a paso.${threadHint}${flourish ? ` ${flourish}` : ''}`
            : `Te entiendo con eso de "${cleanSnippet}", ${addr}.${threadHint} Estoy ${fem ? 'alineada' : 'alineado'} contigo en ${where}.${flourish ? ` ${flourish}` : ''}`;
        } else {
          replyCore = `Te escucho con atención aquí en ${where}, ${addr}.${flourish ? ` ${flourish}` : ''}`;
        }
        npcFallbackReplyCache.set(cacheKey, replyCore);
      }
    }

    const nextChoices = withVegaSecretOption(
      buildThreadMatchedChoices(intent, session.npcName, nextMood, session.npcId, state, rawMsg),
      session.npcId,
      state
    );

    if (rawMsg) {
      npcMood.affinity = Math.max(-100, Math.min(100, npcMood.affinity + affDelta));
      npcMood.mood = nextMood;
      npcMood.reason =
        session.npcId === 'vega' && state.vegaMarried
          ? '¡Esposa del capitán! Llamándote Amorcito Hermoso ❤️'
          : 'Conversación directa y coherente en cubierta.';
      shiftPlayerMood(state, state.vitals.mood, menDelta, 55);

      const updatedTranscript: NpcTranscriptEntry[] = [
        ...session.transcript,
        {
          speaker: 'player',
          name: state.playerProfile.name,
          text: rawMsg,
        },
        {
          speaker: 'npc',
          name: session.npcName,
          text: replyCore,
          moodBadge: MOOD_META[nextMood].shortLabel,
          viaAi: false,
        },
      ];

      const milestone = applyThreeTurnMilestoneIfDue(session, state, npcMood);
      if (milestone.systemEntry) updatedTranscript.push(milestone.systemEntry);

      return {
        ...session,
        aiLoading: false,
        aiError: null,
        stage: 'reading_reply',
        latestReply: replyCore,
        latestOutcomeNote: `Respuesta en vivo (${intent}) · +${affDelta} Afinidad · +${menDelta} Salud Mental`,
        choices: nextChoices,
        transcript: updatedTranscript,
        milestoneClaimed: session.milestoneClaimed || milestone.claimedNow,
        finalRewardSummary: milestone.rewardSummary || session.finalRewardSummary,
      };
    }

    return {
      ...session,
      aiLoading: false,
      aiError: null,
      stage: 'choosing',
      currentPrompt: replyCore,
      choices: nextChoices,
      transcript: [
        ...session.transcript,
        {
          speaker: 'npc',
          name: session.npcName,
          text: replyCore,
          moodBadge: MOOD_META[nextMood].shortLabel,
          viaAi: false,
        },
      ],
    };
  });
}

export async function requestAiAmbientBanter(
  crewNames: string[],
  state: PersistentState,
  worldContext: WorldDialogueContext
): Promise<Array<{ speaker: string; text: string }> | null> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(resolveApiUrl('/api/ai/ambient-banter'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        crewNames,
        playerVitals: state.vitals,
        worldContext,
      }),
    });
    if (!res.ok) return null;
    const parsed = await readJsonSafe<{ ok?: boolean; lines?: Array<{ speaker?: string; text?: string }> }>(res);
    const data = parsed.data;
    if (parsed.ok && data?.ok && Array.isArray(data.lines)) {
      return data.lines.filter(
        (x): x is { speaker: string; text: string } =>
          typeof x?.speaker === 'string' && typeof x?.text === 'string'
      );
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function shiftWorldNpcMoods(
  state: PersistentState,
  eventKind: 'victory' | 'hull_hit' | 'meal' | 'storm' | 'sleep'
): void {
  if (!state.npcMoods) state.npcMoods = createInitialNpcMoods();
  for (const sv of state.survivors) {
    if (!sv.unlocked) continue;
    const fem = isFemaleNpc(sv.id);
    const m = getNpcMoodState(state, sv.id);
    if (eventKind === 'victory') {
      m.mood = Math.random() < 0.65 ? 'orgullo' : 'felicidad';
      m.reason = fem ? 'Animada tras vencer en el mar.' : 'Animado tras vencer en el mar.';
    } else if (eventKind === 'hull_hit') {
      m.mood = Math.random() < 0.55 ? 'enojo' : 'tristeza';
      m.reason = fem ? 'Tensa por los golpes contra el casco.' : 'Tenso por los golpes contra el casco.';
    } else if (eventKind === 'meal') {
      m.mood = 'felicidad';
      m.reason = fem
        ? 'Reconfortada tras compartir comida caliente.'
        : 'Reconfortado tras compartir comida caliente.';
    } else if (eventKind === 'storm') {
      m.mood = Math.random() < 0.5 ? 'cansancio' : 'tristeza';
      m.reason = fem ? 'Agotada por el oleaje de la tormenta.' : 'Agotado por el oleaje de la tormenta.';
    } else if (eventKind === 'sleep') {
      m.mood = 'equilibrio';
      m.reason = fem ? 'Descansada tras el relevo nocturno.' : 'Descansado tras el relevo nocturno.';
    }
  }
}

export interface DeathRoastTelemetry {
  playerName: string;
  causeKey: string;
  attackerName: string;
  day: number;
  difficulty: string;
  equippedWeapon: string;
  unusedGui: number;
  unusedVeg: number;
  unusedPez: number;
  unusedAgu: number;
  nearbyEnemiesCount: number;
  hunger: number;
  thirst: number;
  stamina: number;
  onRaft: boolean;
  bounty: number;
}

export async function requestAiDeathRoast(telemetry: DeathRoastTelemetry): Promise<{
  headline: string;
  roast: string;
  facts: string[];
  retryTaunt: string;
} | null> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 16000);
  try {
    const res = await fetch(resolveApiUrl('/api/ai/death-roast'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify(telemetry),
    });
    if (!res.ok) return null;
    const parsed = await readJsonSafe<{
      ok?: boolean;
      data?: {
        headline?: unknown;
        roast?: unknown;
        facts?: unknown;
        retryTaunt?: unknown;
      };
    }>(res);
    const payload = parsed.data;
    if (!parsed.ok || !payload?.ok || !payload?.data) return null;
    const d = payload.data;
    return {
      headline: String(d.headline || '').trim(),
      roast: String(d.roast || '').trim(),
      facts: Array.isArray(d.facts)
        ? d.facts.map((f: unknown) => String(f || '').trim()).filter(Boolean).slice(0, 4)
        : [],
      retryTaunt: String(d.retryTaunt || '').trim(),
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

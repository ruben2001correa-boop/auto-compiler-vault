import { SURVIVORS_CATALOG } from './destinyTree';
import { safeSubsystemRun, TtlLruCache } from './runtimeCache';
import type {
  IslandEntity,
  IslandStructure,
  NpcLiveVisualState,
  PersistentState,
  SurvivorId,
} from './types';

export const CREW_PAST_STORIES: Record<SurvivorId, string[]> = {
  vega: [
    'Antes de zarpar contigo, robé mapas de un galeón imperial bajo la lluvia para salvar a mi aldea de los tributos.',
    'Aprendí a leer las estrellas en un observatorio medio hundido; mi viejo maestro decía que el mar siempre cobra la verdad.',
    'De niña dibujaba rutas imposibles sobre arena mojada, soñando con escapar de las deudas de Puerto Ceniza.',
    'Aún conservo la primera brújula agrietada que reparé con mis manos antes de conocerte, Capitán.',
  ],
  pipo: [
    'En mi pueblo me llamaban mentiroso porque gritaba que venían piratas cada mañana... ¡hasta el día en que de verdad llegaron!',
    'Tallé mi primer tirachinas con madera de higuera mientras cuidaba a mi madre enferma mirando el horizonte.',
    'Mi padre partió al mar antes de que yo supiera atar un nudo; por eso entreno cada noche para no defraudarlo.',
    'Una vez espanté a tres saqueadores fingiendo que mandaba una flota entera desde un acantilado con tambores.',
  ],
  beto: [
    'Pasé semanas atrapado en una roca estéril con el viejo Zeff; desde aquel hambre juré jamás negar un plato caliente.',
    'En los barcos-restaurante aprendí a pelear con los pies para no lastimar jamás mis manos de cocinero.',
    'Un día vi a un náufrago llorar al probar mi caldo de pescado; ahí entendí que cocinar también salva vidas.',
    'Cuando las olas tapaban la cocina flotante, cocinábamos con brasas atadas con cadenas al suelo.',
  ],
  kiko: [
    'De aprendiz en Water Seven dormía entre virutas de Árbol de Adán escuchando martillos hasta el amanecer.',
    'Mi maestro Tom me enseñó que un barco no es culpable de las manos que lo gobiernan, sino orgullo de quien lo construye.',
    'Me reconstruí parte del cuerpo con chatarra naval tras intentar detener un tren marino con mis propios brazos.',
    '¡SÚPER! Guardé un clavo de oro de mi primer astillero por si algún día forjábamos un buque invencible.',
  ],
  nerea: [
    'Trabajé ocho años cartografiando arrecifes para unos corsarios solo para comprar la libertad de mi isla natal.',
    'De pequeña escondía monedas en un tarro bajo el naranjo mientras practicaba leer tormentas en el viento salado.',
    'Aprendí a robar llaves y cartas náuticas sin hacer ruido cuando los vigilantes se dormían junto a la hoguera.',
    'Todavía recuerdo el olor a mandarina fresca de mi casa cada vez que encienden una fogata al anochecer.',
  ],
  morgana: [
    'Entrenaba mil estocadas diarias en el dojo del norte hasta que los brazos me temblaban sosteniendo cañas de bambú.',
    'Una amiga de infancia me dejó su sable blanco tras una promesa: llevar el nombre de los dos hasta lo más alto.',
    'Antes de encontrarte pasé meses cazando piratas por unas monedas para pagarme el arroz y no perder el filo.',
    'Nunca me pierdo en tierra firme... solo que los senderos cambian de lugar cuando cae la niebla.',
  ],
  choppo: [
    'En mi isla nevada todos me temían como a un monstruo hasta que el viejo doctor me abrió la puerta bajo la nieve.',
    'Preparé mi primer ungüento llorando frente a un caldero oxidado bajo los cerezos en flor de la montaña.',
    'El doctor Hiru decía que nadie muere mientras alguien recuerde su sueño; por eso cargo siempre mi botiquín.',
    'Cuando comí la Fruta del Demonio perdí el calor del agua, pero el fuego del campamento me devuelve la vida.',
  ],
  broko: [
    '¡Yohohoho! Hace cincuenta años tocaba el violín en un cuarteto alegre antes de que la niebla nos arrebatara la luz.',
    'Vagué décadas solo en un barco fantasma hablando con mi propia sombra para no olvidar el sonido de una risa.',
    'Prometimos a una ballena bebé que cruzaríamos todo el océano y volveríamos cantando nuestra vieja canción.',
    'Aunque ya no tengo carne ni corazón, el calor de una fogata con amigos sigue haciéndome sentir vivo.',
  ],
  robina: [
    'Aprendí a leer monolitos prohibidos a escondidas en una biblioteca ardiente mientras los eruditos salvaban libros del fuego.',
    'Huí de isla en isla durante veinte años sin confiar en nadie, mirando siempre el humo de las fogatas desde lejos.',
    'Un gigante amable me enseñó a reír incluso cuando todo parecía perdido: «¡Dereshishi!», decía antes de caer.',
    'Por primera vez en mi vida siento que junto a este fuego no tengo que escapar al amanecer.',
  ],
  jinbo: [
    'Crecí en los arrecifes profundos viendo cómo la superficie y el fondo del mar se temían por pura ignorancia.',
    'Serví en la guardia real de Neptuno antes de cargar con el peso de proteger a los piratas del Sol.',
    'Un antiguo capitán me enseñó que el honor vale más que cualquier título de Guerrero del Mar o tratado imperial.',
    'El crepitar de la madera seca me recuerda las antorchas de la costa cuando sellamos nuestra primera tregua.',
  ],
};

export interface CampfireSource {
  x: number;
  y: number;
  islandId: string;
  label: string;
}

export interface CampfireStoryTrigger {
  survivorId: SurvivorId;
  speaker: string;
  text: string;
  x: number;
  y: number;
  color: string;
}

const storyHistoryCache = new TtlLruCache<string, number[]>(24, 180_000);
const lastCampfireStoryAtCache = new TtlLruCache<string, number>(8, 120_000);

export function getRandomCampfirePastStory(
  survivorId: SurvivorId,
  recentIndices: number[] = []
): { text: string; index: number } | null {
  const pool = CREW_PAST_STORIES[survivorId];
  if (!pool || pool.length === 0) return null;
  const candidates = pool
    .map((text, index) => ({ text, index }))
    .filter((entry) => !recentIndices.includes(entry.index));
  const pickPool = candidates.length > 0 ? candidates : pool.map((text, index) => ({ text, index }));
  return pickPool[Math.floor(Math.random() * pickPool.length)];
}

export function findNearestIslandCampfire(
  island: IslandEntity | null | undefined,
  structures: IslandStructure[],
  refX: number,
  refY: number,
  maxDist = 155
): CampfireSource | null {
  if (!island) return null;
  let best: CampfireSource | null = null;
  let bestDist = maxDist;

  for (let i = 0; i < structures.length; i++) {
    const st = structures[i];
    if (st.islandId !== island.id) continue;
    if (st.hp !== undefined && st.hp <= 0) continue;
    if (st.kind !== 'campfire' && st.kind !== 'shelter' && st.kind !== 'settlement') continue;
    const fx = st.x;
    const fy = st.kind === 'shelter' ? st.y + 24 : st.y;
    const d = Math.hypot(fx - refX, fy - refY);
    if (d <= bestDist) {
      bestDist = d;
      best = {
        x: fx,
        y: fy,
        islandId: island.id,
        label: st.kind === 'campfire' ? 'Fogata' : st.kind === 'shelter' ? 'Fogata del Refugio' : 'Hogar del Asentamiento',
      };
    }
  }

  for (let i = 0; i < island.nodes.length; i++) {
    const node = island.nodes[i];
    if (node.depleted) continue;
    if (node.kind !== 'campfire' && node.kind !== 'village') continue;
    const d = Math.hypot(node.x - refX, node.y - refY);
    if (d <= bestDist) {
      bestDist = d;
      best = {
        x: node.x,
        y: node.y,
        islandId: island.id,
        label: node.kind === 'campfire' ? 'Fogata Isleña' : 'Fogata de Aldea',
      };
    }
  }

  return best;
}

export function stepCrewCampfireStories(params: {
  state: PersistentState;
  island: IslandEntity | null | undefined;
  playerX: number;
  playerY: number;
  playerOnIsland: boolean;
  enemyNearTeam: boolean;
  worldTime: number;
  npcLiveStates: Partial<Record<SurvivorId, NpcLiveVisualState>>;
}): CampfireStoryTrigger | null {
  const { state, island, playerX, playerY, playerOnIsland, enemyNearTeam, worldTime, npcLiveStates } = params;
  return safeSubsystemRun<CampfireStoryTrigger | null>(null, () => {
    if (!island || !playerOnIsland || enemyNearTeam) return null;

    const unlocked = (state.survivors || []).filter((sv) => sv.unlocked);
    if (unlocked.length === 0) return null;

    const lastGlobal = lastCampfireStoryAtCache.get('global') ?? -999;
    if (worldTime - lastGlobal < 9.5) return null;

    const fireNearPlayer = findNearestIslandCampfire(
      island,
      state.islandStructures || [],
      playerX,
      playerY,
      165
    );

    const eligible: Array<{
      id: SurvivorId;
      name: string;
      color: string;
      x: number;
      y: number;
      fire: CampfireSource;
    }> = [];

    for (let i = 0; i < unlocked.length; i++) {
      const sv = unlocked[i];
      const def = SURVIVORS_CATALOG.find((c) => c.id === sv.id);
      if (!def) continue;
      const live = npcLiveStates[sv.id];
      if (!live || live.rescuingPlayer || live.speakingUntil > worldTime) continue;

      const fire =
        fireNearPlayer ||
        findNearestIslandCampfire(island, state.islandStructures || [], live.x, live.y, 150);
      if (!fire) continue;

      const distCrewFire = Math.hypot(live.x - fire.x, live.y - fire.y);
      const distPlayerFire = Math.hypot(playerX - fire.x, playerY - fire.y);
      if (distCrewFire <= 185 || (distPlayerFire <= 155 && live.onLand)) {
        eligible.push({
          id: sv.id,
          name: def.name,
          color: def.color,
          x: live.x,
          y: live.y,
          fire,
        });
      }
    }

    if (eligible.length === 0) return null;
    const chosen = eligible[Math.floor(Math.random() * eligible.length)];
    const recent = storyHistoryCache.get(chosen.id) || [];
    const story = getRandomCampfirePastStory(chosen.id, recent);
    if (!story) return null;

    storyHistoryCache.set(chosen.id, [...recent.slice(-2), story.index]);
    lastCampfireStoryAtCache.set('global', worldTime);

    const live = npcLiveStates[chosen.id];
    if (live) {
      live.speakingUntil = worldTime + 5.2;
      live.lastSpeech = story.text;
      live.activityLabel = 'Historia en la fogata';
    }

    return {
      survivorId: chosen.id,
      speaker: `${chosen.name.split(' ')[0]} 🔥`,
      text: story.text,
      x: chosen.x,
      y: chosen.y - 16,
      color: chosen.color,
    };
  });
}

import type { PersistentState, RelicDef, RelicRank, ResourceBag } from './types';

export const RELIC_RANKS: RelicRank[] = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SZS'];

export const RELICS_CATALOG: RelicDef[] = [
  // Rango F (4)
  {
    id: 'rel_brujula_rota',
    name: 'Brújula Grietada',
    rank: 'F',
    utility: '+3% velocidad al nadar y caminar',
    description: 'Vestigio oxidado del antiguo mundo. Apenas marca el norte, pero aligera el paso.',
    speedBonus: 0.03,
  },
  {
    id: 'rel_anzuelo_bronce',
    name: 'Anzuelo de Bronce Antiguo',
    rank: 'F',
    utility: '+6 Estamina máxima · +4 HP máximo',
    description: 'Amuleto marinero tallado antes del diluvio para resistir largas jornadas de remo.',
    staminaBonus: 6,
    hpBonus: 4,
  },
  {
    id: 'rel_botella_corcho',
    name: 'Cantimplora Sellada al Vacío',
    rank: 'F',
    utility: '+4% curación de comida · +2% velocidad a pie',
    description: 'Conserva caldos y especias marinas intactas pese a la salinidad del océano.',
    healBonus: 0.04,
    speedBonus: 0.02,
  },
  {
    id: 'rel_brujula_laton_vieja',
    name: 'Brújula de Latón Mellada',
    rank: 'F',
    utility: '+2% vel. navegación · +4 HP máximo',
    description: 'Aguja oxidada de un bote mercante. Apenas marca el norte pero da algo de temple.',
    hpBonus: 4,
    raftSpeedBonus: 0.02,
  },

  // Rango E (4)
  {
    id: 'rel_llave_lata',
    name: 'Llave Maestra Torcida',
    rank: 'E',
    utility: '+7 HP máximo · +1 botín extra al minar/talar',
    description: 'Herramienta industrial pre-diluvio que aún abre compartimentos oxidados.',
    hpBonus: 7,
    gatherBonus: 1,
  },
  {
    id: 'rel_brazalete_cobre',
    name: 'Brazalete de Vigía Corsario',
    rank: 'E',
    utility: '+3% daño cuerpo a cuerpo · +6 Estamina',
    description: 'Refuerza la muñeca del espadachín al ejecutar tajos continuos en cubierta.',
    meleeBonus: 0.03,
    staminaBonus: 6,
  },
  {
    id: 'rel_lente_oxidada',
    name: 'Mirilla de Hierro Salino',
    rank: 'E',
    utility: '+3% daño a distancia · +3% velocidad de navío',
    description: 'Tubo óptico de bronce rescatado de una fragata patrullera hundida.',
    rangedBonus: 0.03,
    raftSpeedBonus: 0.03,
  },
  {
    id: 'rel_botella_sal_bendita',
    name: 'Frasco de Sal de Puerto',
    rank: 'E',
    utility: '+6 Estamina · +4% curación de víveres',
    description: 'Cristales salinos que ayudan a reponer fuerzas en travesías largas.',
    staminaBonus: 6,
    healBonus: 0.04,
  },

  // Rango D (4)
  {
    id: 'rel_termo_antiguo',
    name: 'Termo Presurizado',
    rank: 'D',
    utility: '+9 Estamina máxima · +6% curación de guisos',
    description: 'Mantiene la temperatura del caldo intacta durante semanas en alta mar.',
    staminaBonus: 9,
    healBonus: 0.06,
  },
  {
    id: 'rel_coraza_coral',
    name: 'Hombrera de Coral Fosilizado',
    rank: 'D',
    utility: '+10 HP máximo · -3% daño recibido',
    description: 'Mineral marino endurecido por siglos de presión que desvía cuchilladas.',
    hpBonus: 10,
    damageReduction: 0.03,
  },
  {
    id: 'rel_engrane_marea',
    name: 'Engranaje de Timón Antiguo',
    rank: 'D',
    utility: '+5% velocidad de balsa · +4% cadencia de torretas',
    description: 'Mecanismo de precisión que reduce la fricción del eje propulsor.',
    raftSpeedBonus: 0.05,
    turretBonus: 0.04,
  },
  {
    id: 'rel_sextante_coral',
    name: 'Sextante de Coral Azul',
    rank: 'D',
    utility: '+8 HP · +3% velocidad navío · +3% daño distancia',
    description: 'Calibrado por cartógrafos isleños para leer mareas con precisión.',
    hpBonus: 8,
    raftSpeedBonus: 0.03,
    rangedBonus: 0.03,
  },

  // Rango C (4)
  {
    id: 'rel_lente_vigia',
    name: 'Monóculo de Francotirador',
    rank: 'C',
    utility: '+6% daño a distancia · +3% velocidad',
    description: 'Óptica militar de cristal tallado que corrige la bruma oceánica.',
    rangedBonus: 0.06,
    speedBonus: 0.03,
  },
  {
    id: 'rel_filo_acero_negro',
    name: 'Piedra de Afilar Volcánica',
    rank: 'C',
    utility: '+6% daño cuerpo a cuerpo · +10 HP máximo',
    description: 'Basalto imantado que vuelve letal cualquier sable o lanza de abordaje.',
    meleeBonus: 0.06,
    hpBonus: 10,
  },
  {
    id: 'rel_imanes_chatarra',
    name: 'Imán Recuperador Industrial',
    rank: 'C',
    utility: '+1 recurso extra · -4% daño recibido · +5% velocidad naval',
    description: 'Atrae restos metálicos y desvía proyectiles ligeros lejos del casco.',
    gatherBonus: 1,
    damageReduction: 0.04,
    raftSpeedBonus: 0.05,
  },
  {
    id: 'rel_escudo_tortuga_hierro',
    name: 'Caparazón Forjado del Estrecho',
    rank: 'C',
    utility: '-4% daño recibido · +11 HP · +4% daño CaC',
    description: 'Placa dorsal reforzada usada por defensores de muelles.',
    hpBonus: 11,
    damageReduction: 0.04,
    meleeBonus: 0.04,
  },

  // Rango B (4)
  {
    id: 'rel_escudo_titanio',
    name: 'Placa Reactora Compacta',
    rank: 'B',
    utility: '-4% daño recibido · +14 HP máximo',
    description: 'Blindaje aeroespacial que absorbe mordeduras abisales y descargas de La Marina.',
    damageReduction: 0.04,
    hpBonus: 14,
  },
  {
    id: 'rel_tambor_abordaje',
    name: 'Tambor de Guerra del Alba',
    rank: 'B',
    utility: '+6% daño melee · +10 Estamina · +3% velocidad',
    description: 'Resuena en el pecho del capitán duplicando el ímpetu en cada embestida.',
    meleeBonus: 0.06,
    staminaBonus: 10,
    speedBonus: 0.03,
  },
  {
    id: 'rel_celda_regen',
    name: 'Ampolla Bio-Regenerativa',
    rank: 'B',
    utility: '+0.12 HP/s pasivo · +6% curación · +11 HP',
    description: 'Suero celular sellado que cierra heridas leves entre olas y combates.',
    hpRegen: 0.12,
    healBonus: 0.06,
    hpBonus: 11,
  },
  {
    id: 'rel_lente_francotirador_alba',
    name: 'Monóculo de Vigía Celeste',
    rank: 'B',
    utility: '+6% daño distancia · +4% torretas · +9 Estamina',
    description: 'Cristal tallado que afina la puntería sobre cubiertas agitadas.',
    rangedBonus: 0.06,
    turretBonus: 0.04,
    staminaBonus: 9,
  },

  // Rango A (4)
  {
    id: 'rel_turbina_hidro',
    name: 'Turbina Hidrodinámica',
    rank: 'A',
    utility: '+7% velocidad de navío · +5% cadencia de torretas',
    description: 'Propulsor silencioso del mundo antiguo codiciado por todos los capitanes.',
    raftSpeedBonus: 0.07,
    turretBonus: 0.05,
  },
  {
    id: 'rel_espada_fotonica',
    name: 'Emisor de Filo Plasmático',
    rank: 'A',
    utility: '+8% daño cuerpo a cuerpo · +4% velocidad · -5% daño recibido',
    description: 'Proyecta un haz invisible alrededor de la hoja al chocar contra blindajes enemigos.',
    meleeBonus: 0.08,
    speedBonus: 0.04,
    damageReduction: 0.05,
  },
  {
    id: 'rel_visor_balistico',
    name: 'Visor Balístico de Almirante',
    rank: 'A',
    utility: '+8% daño a distancia · +5% cadencia torretas · +11 Estamina',
    description: 'Calcula viento, oleaje y trayectoria para disparos quirúrgicos a larga distancia.',
    rangedBonus: 0.08,
    turretBonus: 0.05,
    staminaBonus: 11,
  },
  {
    id: 'rel_corazon_astillero_w7',
    name: 'Remache Vivo de Water Seven',
    rank: 'A',
    utility: '+16 HP · +6% velocidad navío · -5% daño recibido · +5% torretas',
    description: 'Pieza maestra de carpintería naval que estabiliza cualquier casco bajo fuego.',
    hpBonus: 16,
    raftSpeedBonus: 0.06,
    damageReduction: 0.05,
    turretBonus: 0.05,
  },

  // Rango S (4)
  {
    id: 'rel_nucleo_solar',
    name: 'Núcleo Solar Eterno',
    rank: 'S',
    utility: '+9% daño total · +0.18 HP/s · +1 botín raro',
    description: 'Batería de fusión en miniatura que arde con luz dorada interminable.',
    meleeBonus: 0.09,
    rangedBonus: 0.09,
    hpRegen: 0.18,
    gatherBonus: 1,
  },
  {
    id: 'rel_corazon_tormenta',
    name: 'Dinamo del Ciclón Negro',
    rank: 'S',
    utility: '+9% velocidad naval · +8% torretas · +5% velocidad · +13 Estamina',
    description: 'Encierra el rayo de una tormenta abisal para impulsar cañones y turbinas.',
    raftSpeedBonus: 0.09,
    turretBonus: 0.08,
    speedBonus: 0.05,
    staminaBonus: 13,
  },
  {
    id: 'rel_egida_mariscal',
    name: 'Égida de Acero Real',
    rank: 'S',
    utility: '+22 HP · -6% daño recibido · +0.18 HP/s · +8% curación',
    description: 'Reliquia defensiva forjada para resistir bombardeos de flotas enteras.',
    hpBonus: 22,
    damageReduction: 0.06,
    hpRegen: 0.18,
    healBonus: 0.08,
  },
  {
    id: 'rel_partitura_sombras',
    name: 'Dial Armónico del Reino de Sombras',
    rank: 'S',
    utility: '+9% daño total · +0.16 HP/s · +4% velocidad a pie · +11 Est.',
    description: 'Concha musical antigua cuya melodía sostiene la moral y el pulso en batalla.',
    meleeBonus: 0.09,
    rangedBonus: 0.09,
    hpRegen: 0.16,
    speedBonus: 0.04,
    staminaBonus: 11,
  },

  // Rango SS (4)
  {
    id: 'rel_corazon_poseidon',
    name: 'Corazón de la Fosa',
    rank: 'SS',
    utility: '+26 HP · -7% daño recibido · +11% daño total · +15 Estamina',
    description: 'Artefacto biomecánico legendario rescatado de las fosas abisales.',
    hpBonus: 26,
    staminaBonus: 15,
    damageReduction: 0.07,
    meleeBonus: 0.11,
    rangedBonus: 0.11,
  },
  {
    id: 'rel_tridente_reyes',
    name: 'Sello de los Reyes del Mar',
    rank: 'SS',
    utility: '+12% daño total · +0.24 HP/s · +9% velocidad navío · +7% torretas',
    description: 'Emblema temido por los Leviatanes Ancianos; despierta un aura de depredador.',
    meleeBonus: 0.12,
    rangedBonus: 0.12,
    hpRegen: 0.24,
    raftSpeedBonus: 0.09,
    turretBonus: 0.07,
  },
  {
    id: 'rel_brujula_estrella_polar',
    name: 'Astrolabio del Siglo Vacío',
    rank: 'SS',
    utility: '+22 HP · +16 Estamina · +10% velocidad navío · +1 botín · +6% vel.',
    description: 'Cartografía los mares imposibles y multiplica la cosecha de cada incursión.',
    hpBonus: 22,
    staminaBonus: 16,
    raftSpeedBonus: 0.1,
    gatherBonus: 1,
    speedBonus: 0.06,
  },
  {
    id: 'rel_estandarte_alba_libre',
    name: 'Estandarte del Alba Libre',
    rank: 'SS',
    utility: '+12% daño total · +28 HP · -7% daño recibido · +9% vel. navío · +7% torretas',
    description: 'Emblema revolucionario forjado en acero negro que inspira resistencia contra flotas enteras.',
    hpBonus: 28,
    meleeBonus: 0.12,
    rangedBonus: 0.12,
    damageReduction: 0.07,
    raftSpeedBonus: 0.09,
    turretBonus: 0.07,
  },

  // Rango SZS (4)
  {
    id: 'rel_corona_antiguo_mundo',
    name: 'Códice Omega del Antiguo Mundo',
    rank: 'SZS',
    utility: 'MILAGRO: +15% daño · +34 HP · +0.32 HP/s · -9% daño · +2 recursos',
    description:
      'Reliquia imposible de rango SZS. Su mera existencia altera las leyes del océano abisal.',
    hpBonus: 34,
    staminaBonus: 18,
    meleeBonus: 0.15,
    rangedBonus: 0.15,
    damageReduction: 0.09,
    hpRegen: 0.32,
    speedBonus: 0.07,
    raftSpeedBonus: 0.11,
    gatherBonus: 2,
    turretBonus: 0.1,
  },
  {
    id: 'rel_semilla_sol_primordial',
    name: 'Corazón del Sol Primordial',
    rank: 'SZS',
    utility: 'MILAGRO: +16% daño total · +11% torretas · +20 Estamina · +0.30 HP/s',
    description:
      'Fragmento de estrella cautiva anterior a la Gran Inundación. Incinera flotas en segundos.',
    hpBonus: 32,
    staminaBonus: 20,
    meleeBonus: 0.16,
    rangedBonus: 0.16,
    damageReduction: 0.08,
    hpRegen: 0.3,
    speedBonus: 0.07,
    raftSpeedBonus: 0.1,
    turretBonus: 0.11,
  },
  {
    id: 'rel_ancla_inmortal_horizontes',
    name: 'Ancla Eterna de One Pice',
    rank: 'SZS',
    utility: 'MILAGRO: +38 HP · -9% daño recibido · +0.34 HP/s · +12% velocidad navío',
    description:
      'Reliquia mítica que vuelve casi insumergible tanto al capitán como a su buque insignia.',
    hpBonus: 38,
    staminaBonus: 18,
    meleeBonus: 0.14,
    rangedBonus: 0.14,
    damageReduction: 0.09,
    hpRegen: 0.34,
    speedBonus: 0.06,
    raftSpeedBonus: 0.12,
    gatherBonus: 2,
    turretBonus: 0.1,
    healBonus: 0.12,
  },
  {
    id: 'rel_corona_poneglyph',
    name: 'Estela del Siglo Vacío',
    rank: 'SZS',
    utility: 'MILAGRO: +14% daño total · +32 HP · +0.30 HP/s · -8% daño · +2 recursos',
    description: 'Fragmento tallado en piedra indestructible con la memoria secreta de los mares antiguos.',
    hpBonus: 32,
    staminaBonus: 18,
    meleeBonus: 0.14,
    rangedBonus: 0.14,
    damageReduction: 0.08,
    hpRegen: 0.3,
    speedBonus: 0.07,
    raftSpeedBonus: 0.1,
    gatherBonus: 2,
    turretBonus: 0.1,
  },
];

export const RELIC_MAP: Record<string, RelicDef> = Object.fromEntries(
  RELICS_CATALOG.map((r) => [r.id, r])
);

export function getRelicRankColor(rank: RelicRank): string {
  switch (rank) {
    case 'F':
      return '#94a3b8';
    case 'E':
      return '#a8a29e';
    case 'D':
      return '#86efac';
    case 'C':
      return '#38bdf8';
    case 'B':
      return '#818cf8';
    case 'A':
      return '#c084fc';
    case 'S':
      return '#f472b6';
    case 'SS':
      return '#fb923c';
    case 'SZS':
      return '#fde047';
  }
}

/**
 * Rolls an extremely scarce relic drop from chests or bosses.
 * High-rank relics (A-SZS) require real perseverance and dangerous encounters.
 */
export function rollOldWorldRelic(
  luckBonus = 0,
  isAbyssalOrBoss = false,
  ownedIds: string[] = []
): RelicDef | null {
  // Escasez estricta: máximo 5% incluso en cofres abisales/jefes con suerte máxima
  const baseOdds = isAbyssalOrBoss ? 0.036 : 0.014;
  const clampedLuck = Math.max(0, Math.min(0.014, luckBonus * 0.015));
  const dropChance = Math.min(0.05, baseOdds + clampedLuck);
  if (Math.random() > dropChance) return null;

  const r = Math.random();
  let targetRank: RelicRank = 'F';

  if (isAbyssalOrBoss && r < 0.008 + luckBonus * 0.004) targetRank = 'SZS';
  else if (!isAbyssalOrBoss && r < 0.002 + luckBonus * 0.001) targetRank = 'SZS';
  else if (r < (isAbyssalOrBoss ? 0.042 : 0.012) + luckBonus * 0.01) targetRank = 'SS';
  else if (r < (isAbyssalOrBoss ? 0.11 : 0.045) + luckBonus * 0.015) targetRank = 'S';
  else if (r < (isAbyssalOrBoss ? 0.24 : 0.12)) targetRank = 'A';
  else if (r < 0.42) targetRank = 'B';
  else if (r < 0.62) targetRank = 'C';
  else if (r < 0.78) targetRank = 'D';
  else if (r < 0.91) targetRank = 'E';
  else targetRank = 'F';

  const rankPool = RELICS_CATALOG.filter((x) => x.rank === targetRank);
  const unownedPool = rankPool.filter((x) => !ownedIds.includes(x.id));
  const pool = unownedPool.length > 0 ? unownedPool : rankPool;
  if (pool.length === 0) return RELICS_CATALOG[0];
  return pool[Math.floor(Math.random() * pool.length)];
}

export const RELIC_SECOND_SLOT_COST: Partial<ResourceBag> = {
  oro: 28,
  tit: 6,
  cri: 4,
  frag_legendario: 3,
};

export function getSecondRelicSlotRequirementStatus(state: PersistentState): {
  unlocked: boolean;
  ready: boolean;
  reasons: string[];
  cost: Partial<ResourceBag>;
} {
  if (state.relicSecondSlotUnlocked) {
    return { unlocked: true, ready: false, reasons: [], cost: RELIC_SECOND_SLOT_COST };
  }
  const reasons: string[] = [];
  const lv = state.level || 1;
  if (lv < 10) reasons.push(`Nivel 10 requerido (${lv}/10)`);
  const destinyCount = (state.destinyUnlocked || []).length;
  if (destinyCount < 6) reasons.push(`6 nodos del Destino (${destinyCount}/6)`);
  const seaKings = state.stats?.seaKingsKilled || 0;
  const elders = state.stats?.elderLeviathansKilled || 0;
  const abyssals = state.stats?.abyssalBossesKilled || 0;
  const combatTrial = seaKings >= 1 || elders >= 1 || abyssals >= 1;
  if (!combatTrial) {
    reasons.push('Desafío: derrota al menos 1 Rey del Mar o Jefe Abisal (0/1)');
  }
  return {
    unlocked: false,
    ready: reasons.length === 0,
    reasons,
    cost: RELIC_SECOND_SLOT_COST,
  };
}


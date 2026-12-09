import type { Rarity, WeaponDef } from './types';

export const WEAPONS: WeaponDef[] = [
  // LANZAS
  {
    id: 'lanza_madera',
    name: 'Lanza de Deriva',
    category: 'lanza',
    rarity: 'comun',
    tier: 1,
    damage: 11,
    range: 74,
    cooldown: 0.38,
    staminaCost: 4,
    description: 'Lanza básica de buen alcance para repeler tiburones y bandidos.',
  },
  {
    id: 'arpon_electrico',
    name: 'Arpón Eléctrico',
    category: 'lanza',
    rarity: 'raro',
    tier: 2,
    prereqWeaponId: 'lanza_madera',
    damage: 15,
    range: 90,
    cooldown: 0.33,
    staminaCost: 6,
    projSpeed: 430,
    description: 'Estocada larga y disparo de arpón cargado contra monstruos marinos.',
    craftCost: { mad: 14, cht: 16, hie: 6, tit: 3 },
  },
  {
    id: 'tridente_abisal',
    name: 'Tridente del Abismo',
    category: 'lanza',
    rarity: 'legendario',
    tier: 3,
    prereqWeaponId: 'arpon_electrico',
    damage: 21,
    range: 108,
    cooldown: 0.31,
    staminaCost: 7,
    projSpeed: 540,
    craftedByNpc: 'both',
    description: 'Reliquia legendaria abisal. Perforador oceánico forjable solo por Armero o Forjador.',
    craftCost: { frag_epico: 18, frag_legendario: 7, tit: 14, cri: 7, hie: 16, oro: 26 },
  },

  // ESPADAS Y HACHAS DE COMBATE
  {
    id: 'machete_oxidado',
    name: 'Machete Oxidado',
    category: 'espada',
    rarity: 'comun',
    tier: 1,
    damage: 12,
    range: 56,
    cooldown: 0.34,
    staminaCost: 4,
    description: 'Hoja vieja y oxidada de emergencia para el inicio; pronto se queda corta.',
    craftCost: { mad: 4, cht: 5 },
  },
  {
    id: 'sable_corsario',
    name: 'Sable Corsario',
    category: 'espada',
    rarity: 'raro',
    tier: 2,
    prereqWeaponId: 'machete_oxidado',
    damage: 15,
    range: 74,
    cooldown: 0.27,
    staminaCost: 5,
    description: 'Espada pirata de acero templado ideal para duelos contra bandidos.',
    craftCost: { cht: 14, hie: 8, oro: 8, tit: 3 },
  },
  {
    id: 'katana_titanio',
    name: 'Filo de Titanio',
    category: 'espada',
    rarity: 'epico',
    tier: 3,
    prereqWeaponId: 'sable_corsario',
    damage: 19,
    range: 84,
    cooldown: 0.22,
    staminaCost: 5,
    craftedByNpc: 'both',
    description: 'Hoja ultrarrápida forjada con fragmentos épicos y titanio por un Armero o Forjador.',
    craftCost: { frag_epico: 9, tit: 14, hie: 12, cht: 20, oro: 14 },
  },
  {
    id: 'espada_solar',
    name: 'Espada Plasma Solar',
    category: 'espada',
    rarity: 'legendario',
    tier: 4,
    prereqWeaponId: 'katana_titanio',
    damage: 22,
    range: 92,
    cooldown: 0.25,
    staminaCost: 6,
    craftedByNpc: 'both',
    description: 'Arma legendaria de plasma que barre oleadas enteras; requiere Armero o Forjador.',
    craftCost: { frag_epico: 22, frag_legendario: 8, tit: 18, cri: 7, tec: 7, oro: 30 },
  },
  {
    id: 'espada_celestial',
    name: 'Espada Celestial del Alba',
    category: 'espada',
    rarity: 'divino',
    tier: 5,
    prereqWeaponId: 'espada_solar',
    damage: 27,
    range: 108,
    cooldown: 0.23,
    staminaCost: 7,
    isCelestial: true,
    craftedByNpc: 'forjador',
    description: 'Hoja Divina forjada con Fragmentos Divinos, Celestiales y Árbol de Adán por un Maestro Forjador.',
    craftCost: { frag_epico: 38, frag_legendario: 12, frag_divino: 7, cel_frag: 11, mad_adan: 5, tit: 22, cri: 11, tec: 9, oro: 42 },
  },
  {
    id: 'guja_divina',
    name: 'Guja Solar Divina',
    category: 'lanza',
    rarity: 'divino',
    tier: 4,
    prereqWeaponId: 'tridente_abisal',
    damage: 28,
    range: 122,
    cooldown: 0.26,
    staminaCost: 7,
    projSpeed: 640,
    isCelestial: true,
    craftedByNpc: 'both',
    description: 'Lanza sagrada de los antiguos mares; emite ráfagas solares penetrantes.',
    craftCost: { frag_epico: 36, frag_legendario: 11, frag_divino: 7, cel_frag: 10, mad_adan: 5, tit: 20, cri: 10, tec: 9, oro: 40 },
  },

  // GUANTES DE COMBATE (Brawler / Cuerpo a cuerpo veloz)
  {
    id: 'guantes_cuero',
    name: 'Guantes de Marinero',
    category: 'guantes',
    rarity: 'comun',
    tier: 1,
    damage: 10,
    range: 48,
    cooldown: 0.25,
    staminaCost: 3,
    description: 'Vendajes y nudilleras de cuero curtido para soltar ráfagas rápidas de golpes.',
    craftCost: { mad: 4, cht: 4 },
  },
  {
    id: 'guanteletes_hierro',
    name: 'Guanteletes de Hierro',
    category: 'guantes',
    rarity: 'raro',
    tier: 2,
    prereqWeaponId: 'guantes_cuero',
    damage: 14,
    range: 54,
    cooldown: 0.23,
    staminaCost: 4,
    description: 'Puños reforzados con placas de hierro capaces de quebrar guardias costeras.',
    craftCost: { cht: 10, hie: 8, oro: 5 },
  },
  {
    id: 'guantes_impacto',
    name: 'Puños de Impacto',
    category: 'guantes',
    rarity: 'epico',
    tier: 3,
    prereqWeaponId: 'guanteletes_hierro',
    damage: 17,
    range: 62,
    cooldown: 0.21,
    staminaCost: 4,
    craftedByNpc: 'both',
    description: 'Guanteletes hidráulicos con núcleo de diales marinos (Forja Armero/Forjador).',
    craftCost: { frag_epico: 7, hie: 12, tit: 8, tec: 3, oro: 12 },
  },
  {
    id: 'guanteletes_titan',
    name: 'Guanteletes del Titán',
    category: 'guantes',
    rarity: 'legendario',
    tier: 4,
    prereqWeaponId: 'guantes_impacto',
    damage: 20,
    range: 68,
    cooldown: 0.21,
    staminaCost: 5,
    craftedByNpc: 'both',
    description: 'Impactos sísmicos de titanio y cristal abisal forjados por un Armero o Forjador.',
    craftCost: { frag_epico: 18, frag_legendario: 7, tit: 16, cri: 6, tec: 6, oro: 26 },
  },
  {
    id: 'punos_solares',
    name: 'Puños Solares del Alba',
    category: 'guantes',
    rarity: 'divino',
    tier: 5,
    prereqWeaponId: 'guanteletes_titan',
    damage: 24,
    range: 76,
    cooldown: 0.2,
    staminaCost: 6,
    isCelestial: true,
    craftedByNpc: 'forjador',
    description: 'Guanteletes Divinos imbuidos con energía solar y Árbol de Adán por un Maestro Forjador.',
    craftCost: { frag_epico: 34, frag_legendario: 10, frag_divino: 6, cel_frag: 10, mad_adan: 4, tit: 20, cri: 10, tec: 8, oro: 38 },
  },

  // ARCOS
  {
    id: 'arco_bambu',
    name: 'Arco de Caña',
    category: 'arco',
    rarity: 'comun',
    tier: 1,
    damage: 11,
    range: 340,
    cooldown: 0.42,
    staminaCost: 5,
    projSpeed: 460,
    description: 'Dispara flechas ligeras a distancia sin arriesgar tu pellejo.',
    craftCost: { mad: 10, cht: 4 },
  },
  {
    id: 'ballesta_repeticion',
    name: 'Ballesta Táctica',
    category: 'arco',
    rarity: 'epico',
    tier: 2,
    prereqWeaponId: 'arco_bambu',
    damage: 12,
    range: 430,
    cooldown: 0.3,
    staminaCost: 6,
    pellets: 2,
    spread: 0.12,
    projSpeed: 560,
    craftedByNpc: 'both',
    description: 'Dispara dos virotes simultáneos con alta penetración (Forja Armero/Forjador).',
    craftCost: { frag_epico: 9, mad: 20, cht: 20, hie: 12, tit: 7, tec: 3 },
  },
  {
    id: 'arco_astral',
    name: 'Arco Astral Celestial',
    category: 'arco',
    rarity: 'divino',
    tier: 3,
    prereqWeaponId: 'ballesta_repeticion',
    damage: 15,
    range: 530,
    cooldown: 0.3,
    staminaCost: 7,
    pellets: 3,
    spread: 0.14,
    projSpeed: 710,
    isCelestial: true,
    craftedByNpc: 'forjador',
    description: 'Arco Divino forjado con Fragmentos Divinos, Celestiales y Árbol de Adán; desata ráfagas triples.',
    craftCost: { frag_epico: 34, frag_legendario: 10, frag_divino: 6, cel_frag: 11, mad_adan: 4, cri: 11, tit: 16, tec: 8, oro: 36 },
  },

  // ARMAS DE FUEGO
  {
    id: 'pistola_chispas',
    name: 'Pistola Pirata',
    category: 'fuego',
    rarity: 'raro',
    tier: 1,
    damage: 17,
    range: 390,
    cooldown: 0.42,
    staminaCost: 6,
    projSpeed: 560,
    description: 'Arma clásica de saqueadores. Golpe seco de pólvora a distancia.',
    craftCost: { cht: 16, hie: 6, oro: 8 },
  },
  {
    id: 'escopeta_chatarra',
    name: 'Escopeta de Chatarra',
    category: 'fuego',
    rarity: 'epico',
    tier: 2,
    prereqWeaponId: 'pistola_chispas',
    damage: 8,
    range: 280,
    cooldown: 0.6,
    staminaCost: 10,
    pellets: 5,
    spread: 0.4,
    projSpeed: 530,
    craftedByNpc: 'armero',
    description: 'Desata 5 perdigones devastadores en abanico (hasta 50 de daño total de cerca).',
    craftCost: { frag_epico: 9, cht: 28, hie: 14, tit: 9, tec: 4, oro: 15 },
  },
  {
    id: 'canon_tesla',
    name: 'Rifle Tesla Abisal',
    category: 'fuego',
    rarity: 'legendario',
    tier: 3,
    prereqWeaponId: 'escopeta_chatarra',
    damage: 22,
    range: 460,
    cooldown: 0.38,
    staminaCost: 8,
    projSpeed: 650,
    craftedByNpc: 'both',
    description: 'Arma experimental que dispara descargas de cristal abisal (Forja Armero/Forjador).',
    craftCost: { frag_epico: 20, frag_legendario: 8, tec: 14, hie: 18, tit: 12, cri: 7, oro: 26 },
  },
  {
    id: 'canon_divino',
    name: 'Cañón Astral Divino',
    category: 'fuego',
    rarity: 'divino',
    tier: 5,
    prereqWeaponId: 'torpedo_termonuclear',
    damage: 21,
    range: 540,
    cooldown: 0.35,
    staminaCost: 9,
    pellets: 2,
    spread: 0.08,
    projSpeed: 750,
    isCelestial: true,
    craftedByNpc: 'both',
    description: 'Cañón portátil de rango Divino forjado con núcleos estelares y madera de Árbol de Adán.',
    craftCost: { frag_epico: 42, frag_legendario: 14, frag_divino: 8, cel_frag: 11, mad_adan: 6, tec: 16, tit: 24, cri: 12, oro: 48 },
  },

  // MAGIA (Se desbloquea a mitad de la trama en el Capítulo II)
  {
    id: 'baculo_marea',
    name: 'Báculo de la Marea Arcana',
    category: 'magia',
    rarity: 'epico',
    tier: 1,
    damage: 18,
    range: 420,
    cooldown: 0.36,
    staminaCost: 6,
    projSpeed: 530,
    isMagic: true,
    craftedByNpc: 'both',
    description: 'Magia antigua despertada a mitad de la trama (Forja Armero/Forjador).',
    craftCost: { frag_epico: 10, cri: 6, agu: 12, tec: 4, oro: 16 },
  },
  {
    id: 'orbe_tormenta',
    name: 'Orbe de Tormenta Salada',
    category: 'magia',
    rarity: 'legendario',
    tier: 2,
    prereqWeaponId: 'baculo_marea',
    damage: 13,
    range: 450,
    cooldown: 0.44,
    staminaCost: 8,
    pellets: 3,
    spread: 0.24,
    projSpeed: 570,
    isMagic: true,
    craftedByNpc: 'both',
    description: 'Hechizo triple de rayos oceánicos capaz de barrer hordas zombis y hackers.',
    craftCost: { frag_epico: 22, frag_legendario: 8, cri: 11, tec: 10, tit: 10, oro: 28 },
  },
  {
    id: 'cetro_estelar',
    name: 'Cetro Celestial del Abismo',
    category: 'magia',
    rarity: 'divino',
    tier: 3,
    prereqWeaponId: 'orbe_tormenta',
    damage: 26,
    range: 520,
    cooldown: 0.34,
    staminaCost: 9,
    aoeRadius: 100,
    projSpeed: 640,
    isMagic: true,
    isCelestial: true,
    craftedByNpc: 'forjador',
    description: 'Reliquia Divina de Fragmentos Celestiales, Árbol de Adán y Magia Antigua con detonación arcana.',
    craftCost: { frag_epico: 38, frag_legendario: 12, frag_divino: 8, cel_frag: 13, mad_adan: 5, cri: 14, tec: 11, tit: 14, oro: 44 },
  },

  // BOMBAS Y ARMAS NUCLEARES (Uso estricto desde Buque de Guerra Nuclear Blindado)
  {
    id: 'bomba_polvora',
    name: 'Bomba de Pólvora',
    category: 'bomba',
    rarity: 'raro',
    tier: 1,
    damage: 28,
    range: 285,
    cooldown: 0.85,
    staminaCost: 12,
    aoeRadius: 108,
    projSpeed: 300,
    description: 'Explosivo pesado de área que destroza grupos de enemigos, muros y flotas.',
    craftCost: { mad: 10, cht: 14, car: 6, oro: 4 },
  },
  {
    id: 'bomba_abisal',
    name: 'Mina de Cristal',
    category: 'bomba',
    rarity: 'legendario',
    tier: 2,
    prereqWeaponId: 'bomba_polvora',
    damage: 42,
    range: 315,
    cooldown: 1.05,
    staminaCost: 14,
    aoeRadius: 125,
    projSpeed: 320,
    craftedByNpc: 'both',
    description: 'Detonación masiva con energía de cristal abisal (Forja Armero/Forjador).',
    craftCost: { frag_epico: 18, frag_legendario: 7, cht: 24, hie: 14, tit: 11, cri: 7, tec: 6, oro: 18 },
  },
  {
    id: 'torpedo_termonuclear',
    name: 'Torpedo Termonuclear',
    category: 'fuego',
    rarity: 'legendario',
    tier: 4,
    prereqWeaponId: 'canon_tesla',
    damage: 42,
    range: 600,
    cooldown: 1.32,
    staminaCost: 16,
    aoeRadius: 155,
    projSpeed: 570,
    isNuclear: true,
    craftedByNpc: 'both',
    description:
      'Solo utilizable a bordo del Buque de Guerra Nuclear blindado. Potencia pesada anti-Leviatán moderada y equilibrada.',
    craftCost: { frag_epico: 38, frag_legendario: 12, nuc_frag: 16, mad_adan: 5, tit: 26, hie: 22, cri: 12, tec: 14, oro: 48 },
  },
  {
    id: 'misil_nuclear',
    name: 'Ojiva Termonuclear Naval',
    category: 'bomba',
    rarity: 'divino',
    tier: 3,
    prereqWeaponId: 'bomba_abisal',
    damage: 54,
    range: 590,
    cooldown: 1.6,
    staminaCost: 20,
    aoeRadius: 195,
    projSpeed: 440,
    isNuclear: true,
    craftedByNpc: 'both',
    description:
      'Armamento Divino exclusivo de Buque de Guerra Nuclear blindado. Daño estratégico sólido sin aniquilar jefes de un golpe.',
    craftCost: { frag_epico: 56, frag_legendario: 18, frag_divino: 8, nuc_frag: 24, mad_adan: 8, tit: 34, hie: 28, cri: 16, tec: 18, oro: 68 },
  },

  // HERRAMIENTAS DE SUPERVIVENCIA
  {
    id: 'hacha_tala',
    name: 'Hacha de Leñador',
    category: 'herramienta',
    rarity: 'comun',
    tier: 1,
    damage: 9,
    range: 56,
    cooldown: 0.38,
    staminaCost: 4,
    harvestBonus: 2,
    description: 'Herramienta indispensable para talar palmeras (+2 Madera extra); uso básico de defensa.',
    craftCost: { mad: 5, cht: 4 },
  },
  {
    id: 'pico_basico',
    name: 'Pico Rústico',
    category: 'herramienta',
    rarity: 'comun',
    tier: 1,
    damage: 8,
    range: 55,
    cooldown: 0.4,
    staminaCost: 4,
    mineBonus: 1,
    description: 'Herramienta indispensable para picar rocas, carbón, metales y pecios.',
    craftCost: { mad: 4, cht: 3 },
  },
  {
    id: 'pico_minero',
    name: 'Pico de Prospección',
    category: 'herramienta',
    rarity: 'raro',
    tier: 2,
    prereqWeaponId: 'pico_basico',
    damage: 11,
    range: 58,
    cooldown: 0.38,
    staminaCost: 4,
    mineBonus: 2,
    description: 'Pico avanzado obligatorio/experto para extraer Titanio, Chatarra y Cristal (+2).',
    craftCost: { mad: 6, cht: 8 },
  },
  {
    id: 'botiquin_marino',
    name: 'Botiquín Táctico',
    category: 'herramienta',
    rarity: 'raro',
    tier: 3,
    prereqWeaponId: 'pico_minero',
    damage: 0,
    range: 0,
    cooldown: 1.2,
    staminaCost: 10,
    healAmount: 45,
    description: 'Herramienta médica portátil: úsala para curarte +45 HP al instante.',
    craftCost: { agu: 4, pez: 2, cht: 4 },
  },
];

export const WEAPON_MAP: Record<string, WeaponDef> = Object.fromEntries(
  WEAPONS.map((w) => [w.id, w])
);

export function getWeaponUnlockStatus(
  weaponId: string,
  ownedWeapons: string[]
): { unlocked: boolean; tier: number; prereqId?: string; prereqName?: string } {
  const w = WEAPON_MAP[weaponId];
  if (!w) return { unlocked: false, tier: 1 };
  const tier = w.tier || 1;
  if (!w.prereqWeaponId) {
    return { unlocked: true, tier };
  }
  const prereq = WEAPON_MAP[w.prereqWeaponId];
  const hasPrereq = ownedWeapons.includes(w.prereqWeaponId);
  return {
    unlocked: hasPrereq,
    tier,
    prereqId: w.prereqWeaponId,
    prereqName: prereq?.name || w.prereqWeaponId,
  };
}

export const RARE_ISLAND_WEAPONS: string[] = [
  'arpon_electrico',
  'sable_corsario',
  'guanteletes_hierro',
  'katana_titanio',
  'guantes_impacto',
  'ballesta_repeticion',
  'escopeta_chatarra',
  'tridente_abisal',
  'espada_solar',
  'guanteletes_titan',
  'canon_tesla',
  'bomba_abisal',
  'guja_divina',
  'punos_solares',
  'canon_divino',
];

export function isNpcForgedRarity(rarity: Rarity): boolean {
  return rarity === 'epico' || rarity === 'legendario' || rarity === 'divino';
}

export type FragmentDropSource =
  | 'normal'
  | 'elite'
  | 'boss'
  | 'leviathan_adult'
  | 'leviathan_elder'
  | 'chest'
  | 'abyssal_chest';

export function rollWeaponFragmentDrop(
  sourceTier: FragmentDropSource,
  _distanceMult = 1
): Array<{ key: 'frag_epico' | 'frag_legendario' | 'frag_divino'; amount: number }> {
  // Rebalance estricto de escasez: máximo 1 fragmento por fuente, sin inflación por distancia.
  // Jefes/Leviatanes/Cofres Abisales: 35% Épico, 15% Legendario, 1% Divino.
  // Élites/Semi-Bosses: 15% Épico, 5% Legendario. Normales/Cofres: 5% Épico (y 1% Leg en cofres).
  const table: Record<
    FragmentDropSource,
    { epico: number; legendario: number; divino: number }
  > = {
    normal: { epico: 0.015, legendario: 0, divino: 0 },
    elite: { epico: 0.09, legendario: 0.025, divino: 0 },
    boss: { epico: 0.24, legendario: 0.1, divino: 0.008 },
    leviathan_adult: { epico: 0.28, legendario: 0.12, divino: 0.012 },
    leviathan_elder: { epico: 0.34, legendario: 0.16, divino: 0.022 },
    chest: { epico: 0.025, legendario: 0.005, divino: 0 },
    abyssal_chest: { epico: 0.22, legendario: 0.09, divino: 0.01 },
  };

  const odds = table[sourceTier];
  const roll = Math.random();
  if (odds.divino > 0 && roll < odds.divino) {
    return [{ key: 'frag_divino', amount: 1 }];
  }
  if (odds.legendario > 0 && roll < odds.divino + odds.legendario) {
    return [{ key: 'frag_legendario', amount: 1 }];
  }
  if (odds.epico > 0 && roll < odds.divino + odds.legendario + odds.epico) {
    return [{ key: 'frag_epico', amount: 1 }];
  }
  return [];
}

export function getRarityDamageMultiplier(rarity: Rarity): number {
  switch (rarity) {
    case 'comun':
      return 1.0;
    case 'raro':
      return 1.12;
    case 'epico':
      return 1.25;
    case 'legendario':
      return 1.4;
    case 'divino':
      return 1.58;
  }
}

export function getEffectiveWeaponBaseDamage(
  weapon: Pick<WeaponDef, 'damage' | 'rarity' | 'isNuclear'>
): number {
  if (weapon.damage <= 0) return 0;
  const rarMult = getRarityDamageMultiplier(weapon.rarity);
  const nucMult = weapon.isNuclear ? 1.12 : 1.0;
  return Math.round(weapon.damage * rarMult * nucMult);
}

export function computeWeaponArmorMitigation(
  weaponRarity: Rarity | undefined,
  enemy?: { isBoss?: boolean; isSemiBoss?: boolean; isLeviathan?: boolean; kind?: string }
): { mult: number; armoredLabel?: string } {
  if (!enemy || !weaponRarity) return { mult: 1 };
  const highTierEnemy =
    Boolean(enemy.isBoss) ||
    Boolean(enemy.isSemiBoss) ||
    Boolean(enemy.isLeviathan) ||
    Boolean(
      enemy.kind &&
        (enemy.kind.startsWith('abysmal_') ||
          enemy.kind === 'gov_agent' ||
          enemy.kind === 'marine_captain' ||
          enemy.kind === 'marine_vice_admiral' ||
          enemy.kind === 'marine_admiral' ||
          enemy.kind === 'marine_fleet_admiral')
    );
  if (!highTierEnemy) {
    if (weaponRarity === 'epico') return { mult: 1.08 };
    if (weaponRarity === 'legendario') return { mult: 1.16 };
    if (weaponRarity === 'divino') return { mult: 1.28 };
    return { mult: 1 };
  }
  if (weaponRarity === 'comun') {
    return { mult: 0.18, armoredLabel: '🛡️ Blindaje (Requiere Rara/Épica+)' };
  }
  if (weaponRarity === 'raro') {
    return { mult: 0.52, armoredLabel: '🛡️ Blindaje (Requiere Épica+)' };
  }
  if (weaponRarity === 'epico') return { mult: 1.1 };
  if (weaponRarity === 'legendario') return { mult: 1.22 };
  if (weaponRarity === 'divino') return { mult: 1.35 };
  return { mult: 1 };
}

export function getRarityColor(rarity: Rarity): string {
  switch (rarity) {
    case 'comun':
      return '#cbd5e1';
    case 'raro':
      return '#38bdf8';
    case 'epico':
      return '#c084fc';
    case 'legendario':
      return '#fbbf24';
    case 'divino':
      return '#38f8e2';
  }
}

export function getRarityLabel(rarity: Rarity): string {
  switch (rarity) {
    case 'comun':
      return 'Común';
    case 'raro':
      return 'Raro';
    case 'epico':
      return 'Épico';
    case 'legendario':
      return 'Legendario';
    case 'divino':
      return 'Divino';
  }
}

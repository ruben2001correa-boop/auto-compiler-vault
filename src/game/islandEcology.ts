import { computeProyectoNDna } from './proyectoNDna';
import type { OnePiceGameAdapter } from '../hybrid-board-module';
import type {
  AnimalEntity,
  AnimalKind,
  EnemyEntity,
  EnemyKind,
  IslandBiome,
  IslandEntity,
  ProyectoNDnaPhenotype,
} from './types';

export interface AnimalBaseStat {
  name: string;
  isWild: boolean;
  capturable: boolean;
  hp: number;
  dmg: number;
  r: number;
}

export const ANIMAL_BASE_STATS: Record<AnimalKind, AnimalBaseStat> = {
  chicken: { name: 'Gallina Isleña', isWild: false, capturable: true, hp: 18, dmg: 0, r: 8 },
  pig: { name: 'Cerdo de Granja', isWild: false, capturable: true, hp: 32, dmg: 0, r: 11 },
  goat: { name: 'Cabra Montesa', isWild: false, capturable: true, hp: 30, dmg: 4, r: 11 },
  boar: { name: 'Jabalí Salvaje', isWild: true, capturable: true, hp: 48, dmg: 9, r: 13 },
  scorpion: { name: 'Escorpión Gigante', isWild: true, capturable: false, hp: 42, dmg: 11, r: 12 },
  wolf: { name: 'Lobo de Costa', isWild: true, capturable: false, hp: 44, dmg: 10, r: 12 },
  jaguar: { name: 'Jaguar Esmeralda', isWild: true, capturable: true, hp: 64, dmg: 14, r: 13 },
  salamander: { name: 'Salamandra Ígnea', isWild: true, capturable: true, hp: 58, dmg: 13, r: 12 },
  frost_bear: { name: 'Oso Glacial', isWild: true, capturable: false, hp: 86, dmg: 16, r: 15 },
  sand_drake: { name: 'Draco de Duna', isWild: true, capturable: true, hp: 72, dmg: 15, r: 14 },
  abyss_stalker: { name: 'Acechador Abisal', isWild: true, capturable: false, hp: 78, dmg: 17, r: 14 },
  celestial_stag: { name: 'Ciervo Celestial', isWild: false, capturable: true, hp: 62, dmg: 8, r: 13 },
};

export const PROCEDURAL_ISLAND_MONSTERS: readonly EnemyKind[] = [
  'island_raptor',
  'magma_golem',
  'frost_yeti',
  'jungle_hydra',
  'sand_basilisk',
  'dna_chimera',
];

export function isProceduralIslandMonsterKind(kind: EnemyKind): boolean {
  return (
    kind === 'island_raptor' ||
    kind === 'magma_golem' ||
    kind === 'frost_yeti' ||
    kind === 'jungle_hydra' ||
    kind === 'sand_basilisk' ||
    kind === 'dna_chimera'
  );
}

function ecologyHash(cx: number, cy: number, salt: number, worldSeed: number): number {
  let h = (Math.imul(cx, 374761393) + Math.imul(cy, 668265263) + Math.imul(salt, 1442695041) + Math.imul(worldSeed, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const ARCHETYPES_BY_BIOME: Record<IslandBiome, string[]> = {
  pradera: ['Pradera Mansa', 'Pastizal Esmeralda', 'Vega Silvestre'],
  tropical: ['Atolón Exótico', 'Reserva Coralina', 'Palmar Brisa'],
  desierto: ['Cañón de Dunas', 'Guarida del Basilisco', 'Oasis Carmesí'],
  glaciar: ['Tundra Escarcha', 'Bastión Glacial', 'Fiordo de Hielo'],
  jungla: ['Espesura Depredadora', 'Selva Primordial', 'Nido de Hidras'],
  volcanica: ['Caldera Ígnea', 'Fosa de Basalto', 'Santuario Magmático'],
  minera: ['Riscos de Cobre', 'Veta Salvaje', 'Cantera Antigua'],
  chatarra: ['Arrecife Mecánico', 'Muelle Mutante', 'Astilleros Bruma'],
  celestial: ['Jardín Astral', 'Cumbre Radiante', 'Prado del Alba'],
  abisal: ['Fosa Bioluminiscente', 'Umbral Abismal', 'Risco Espectral'],
  niebla_maldita: ['Ciénaga Maldita', 'Bruma Errante', 'Velo Abismal'],
  zombie: ['Cayo Putrefacto', 'Brote Mutagénico', 'Costa Necrótica'],
  pirata: ['Cala Feroz', 'Bastión Corsario', 'Risco Pólvora'],
};

const FAUNA_POOLS_BY_BIOME: Record<IslandBiome, AnimalKind[]> = {
  pradera: ['chicken', 'pig', 'goat', 'celestial_stag'],
  tropical: ['chicken', 'pig', 'boar', 'jaguar'],
  desierto: ['scorpion', 'goat', 'sand_drake', 'boar'],
  glaciar: ['wolf', 'goat', 'frost_bear'],
  jungla: ['jaguar', 'boar', 'scorpion', 'salamander'],
  volcanica: ['salamander', 'boar', 'scorpion', 'sand_drake'],
  minera: ['goat', 'boar', 'wolf', 'salamander'],
  chatarra: ['wolf', 'boar', 'scorpion', 'abyss_stalker'],
  celestial: ['celestial_stag', 'goat', 'chicken', 'jaguar'],
  abisal: ['abyss_stalker', 'scorpion', 'wolf', 'salamander'],
  niebla_maldita: ['abyss_stalker', 'wolf', 'boar', 'scorpion'],
  zombie: ['boar', 'wolf', 'abyss_stalker', 'scorpion'],
  pirata: ['boar', 'wolf', 'jaguar', 'goat'],
};

const MONSTER_POOLS_BY_BIOME: Record<IslandBiome, EnemyKind[]> = {
  pradera: ['island_raptor', 'dna_chimera'],
  tropical: ['island_raptor', 'jungle_hydra', 'dna_chimera'],
  desierto: ['sand_basilisk', 'island_raptor', 'dna_chimera'],
  glaciar: ['frost_yeti', 'dna_chimera'],
  jungla: ['jungle_hydra', 'island_raptor', 'dna_chimera'],
  volcanica: ['magma_golem', 'sand_basilisk', 'dna_chimera'],
  minera: ['magma_golem', 'island_raptor', 'dna_chimera'],
  chatarra: ['dna_chimera', 'magma_golem', 'island_raptor'],
  celestial: ['dna_chimera', 'jungle_hydra', 'island_raptor'],
  abisal: ['dna_chimera', 'abysmal_knight', 'jungle_hydra'],
  niebla_maldita: ['dna_chimera', 'jungle_hydra', 'frost_yeti'],
  zombie: ['dna_chimera', 'island_raptor', 'magma_golem'],
  pirata: ['island_raptor', 'sand_basilisk', 'dna_chimera'],
};

export function deriveIslandFaunaIdentity(
  cx: number,
  cy: number,
  biome: IslandBiome,
  radius: number,
  dangerous: boolean,
  worldSeed: number,
  isSafeZone: boolean
): NonNullable<IslandEntity['faunaIdentity']> {
  const archPool = ARCHETYPES_BY_BIOME[biome] || ARCHETYPES_BY_BIOME.pradera;
  const archIdx = Math.floor(ecologyHash(cx, cy, 901, worldSeed) * archPool.length);
  const archetypeLabel = archPool[archIdx];

  const baseFauna = FAUNA_POOLS_BY_BIOME[biome] || FAUNA_POOLS_BY_BIOME.pradera;
  // Pick a distinct subset of 2-3 species + 1 rare exotic mutant per island so adjacent islands vary clearly
  const r1 = ecologyHash(cx, cy, 907, worldSeed);
  const r2 = ecologyHash(cx, cy, 911, worldSeed);
  const r3 = ecologyHash(cx, cy, 919, worldSeed);

  const faunaPool: AnimalKind[] = [];
  const startIdx = Math.floor(r1 * baseFauna.length);
  for (let i = 0; i < Math.min(3, baseFauna.length); i++) {
    const sp = baseFauna[(startIdx + i) % baseFauna.length];
    if (!faunaPool.includes(sp)) faunaPool.push(sp);
  }
  if (!isSafeZone && r2 > 0.62) {
    const rareList: AnimalKind[] = ['jaguar', 'salamander', 'frost_bear', 'sand_drake', 'abyss_stalker', 'celestial_stag'];
    const rarePick = rareList[Math.floor(r3 * rareList.length)];
    if (!faunaPool.includes(rarePick)) faunaPool.push(rarePick);
  }

  const baseMonsters = MONSTER_POOLS_BY_BIOME[biome] || MONSTER_POOLS_BY_BIOME.pradera;
  const monsterPool: EnemyKind[] = isSafeZone ? [] : [...baseMonsters];
  if (!isSafeZone && r2 > 0.45 && !monsterPool.includes('dna_chimera')) {
    monsterPool.push('dna_chimera');
  }

  const sizeFactor = radius >= 245 ? 1 : 0;
  const maxAnimals = isSafeZone ? 4 + sizeFactor : Math.min(6, 4 + sizeFactor + (r1 > 0.5 ? 1 : 0));
  const maxMonsters = isSafeZone
    ? 0
    : Math.min(3, (dangerous ? 2 : 1) + (r3 > 0.68 ? 1 : 0));
  const respawnCooldownSec = Math.round(45 + ecologyHash(cx, cy, 929, worldSeed) * 30);

  return {
    archetypeLabel,
    faunaPool,
    monsterPool,
    maxAnimals,
    maxMonsters,
    respawnCooldownSec,
  };
}

export function resolveIslandCreatureDna(params: {
  speciesKey: string;
  biome: string;
  seedKey: string;
  worldSeed: number;
  priority: 'high' | 'normal';
  sectorKey?: string;
  adapter?: OnePiceGameAdapter | null;
}): ProyectoNDnaPhenotype {
  if (params.adapter) {
    return params.adapter.getOrComputeCreatureDna({
      speciesKey: params.speciesKey,
      biome: params.biome,
      seedKey: params.seedKey,
      worldSeed: params.worldSeed,
      priority: params.priority,
      sectorKey: params.sectorKey,
    }).phenotype;
  }
  return computeProyectoNDna({
    speciesKey: params.speciesKey,
    biome: params.biome,
    seedKey: params.seedKey,
    worldSeed: params.worldSeed,
  });
}

export interface ProgressiveMonsterGate {
  tier: 1 | 2 | 3 | 4 | 5;
  label: string;
  allowIslandMonsters: boolean;
  allowShark: boolean;
  allowLeviathanBaby: boolean;
  allowLeviathanAdult: boolean;
  allowLeviathanElder: boolean;
  allowMidAbyss: boolean;
  allowDeepAbyss: boolean;
  allowElderAbyss: boolean;
  maxSeaMonsters: number;
  maxPerIslandMonsters: number;
}

export function computeProgressiveMonsterGate(params: {
  playerLevel: number;
  dayCount: number;
  raftLevel: number;
}): ProgressiveMonsterGate {
  const lv = Math.max(1, Math.floor(params.playerLevel || 1));
  const day = Math.max(1, Math.floor(params.dayCount || 1));
  const raftLv = Math.max(1, Math.floor(params.raftLevel || 1));
  const score = lv + (raftLv - 1) * 1.35 + (day - 1) * 0.45;

  if (lv <= 2 && day <= 2 && raftLv <= 2) {
    return {
      tier: 1,
      label: 'Marea Inicial',
      allowIslandMonsters: false,
      allowShark: false,
      allowLeviathanBaby: false,
      allowLeviathanAdult: false,
      allowLeviathanElder: false,
      allowMidAbyss: false,
      allowDeepAbyss: false,
      allowElderAbyss: false,
      maxSeaMonsters: 2,
      maxPerIslandMonsters: 0,
    };
  }
  if (score < 7.2) {
    return {
      tier: 2,
      label: 'Aguas Costeras',
      allowIslandMonsters: true,
      allowShark: true,
      allowLeviathanBaby: lv >= 3 || day >= 3,
      allowLeviathanAdult: false,
      allowLeviathanElder: false,
      allowMidAbyss: false,
      allowDeepAbyss: false,
      allowElderAbyss: false,
      maxSeaMonsters: 3,
      maxPerIslandMonsters: 1,
    };
  }
  if (score < 12.0) {
    return {
      tier: 3,
      label: 'Rutas Abiertas',
      allowIslandMonsters: true,
      allowShark: true,
      allowLeviathanBaby: true,
      allowLeviathanAdult: false,
      allowLeviathanElder: false,
      allowMidAbyss: true,
      allowDeepAbyss: false,
      allowElderAbyss: false,
      maxSeaMonsters: 4,
      maxPerIslandMonsters: 2,
    };
  }
  if (score < 18.0) {
    return {
      tier: 4,
      label: 'Mar de Bestias',
      allowIslandMonsters: true,
      allowShark: true,
      allowLeviathanBaby: true,
      allowLeviathanAdult: true,
      allowLeviathanElder: false,
      allowMidAbyss: true,
      allowDeepAbyss: true,
      allowElderAbyss: false,
      maxSeaMonsters: 5,
      maxPerIslandMonsters: 2,
    };
  }
  return {
    tier: 5,
    label: 'Dominio del Rey del Mar',
    allowIslandMonsters: true,
    allowShark: true,
    allowLeviathanBaby: true,
    allowLeviathanAdult: true,
    allowLeviathanElder: true,
    allowMidAbyss: true,
    allowDeepAbyss: true,
    allowElderAbyss: true,
    maxSeaMonsters: 6,
    maxPerIslandMonsters: 3,
  };
}

export function isMonsterAllowedByGate(kind: EnemyKind, gate: ProgressiveMonsterGate): boolean {
  if (!gate.allowIslandMonsters && isProceduralIslandMonsterKind(kind)) return false;
  if (kind === 'dna_chimera') return gate.tier >= 4;
  if (kind === 'abysmal_knight') return gate.allowDeepAbyss;
  if (kind === 'jungle_hydra' || kind === 'sand_basilisk') return gate.tier >= 3;
  if (kind === 'magma_golem' || kind === 'frost_yeti') return gate.tier >= 2;
  if (kind === 'island_raptor') return gate.allowIslandMonsters;
  if (kind === 'shark') return gate.allowShark;
  if (kind === 'leviathan_baby') return gate.allowLeviathanBaby;
  if (kind === 'leviathan_adult' || kind === 'leviathan') return gate.allowLeviathanAdult;
  if (kind === 'leviathan_elder') return gate.allowLeviathanElder;
  if (kind === 'kraken' || kind === 'abysmal_eel' || kind === 'abysmal_siren') return gate.allowMidAbyss;
  if (
    kind === 'abysmal_warden' ||
    kind === 'abysmal_golem' ||
    kind === 'abysmal_angler'
  ) {
    return gate.allowDeepAbyss;
  }
  if (
    kind === 'abysmal_sovereign' ||
    kind === 'abysmal_empress' ||
    kind === 'abysmal_behemoth' ||
    kind === 'abysmal_hydra' ||
    kind === 'abysmal_necromancer'
  ) {
    return gate.allowElderAbyss;
  }
  return true;
}

export class IslandEcologyDirector {
  private nextAnimalAt = new Map<string, number>();
  private nextMonsterAt = new Map<string, number>();
  private seqCounter = new Map<string, number>();
  private checkAccum = 0;

  // Reusable zero-allocation scratch counters
  private animalCounts = new Map<string, number>();
  private monsterCounts = new Map<string, number>();

  reset(): void {
    this.nextAnimalAt.clear();
    this.nextMonsterAt.clear();
    this.seqCounter.clear();
    this.checkAccum = 0;
    this.animalCounts.clear();
    this.monsterCounts.clear();
  }

  private bumpSeq(islandId: string): number {
    const next = (this.seqCounter.get(islandId) || 0) + 1;
    this.seqCounter.set(islandId, next);
    return next;
  }

  stepIslandRespawns(
    dt: number,
    ctx: {
      nowMs: number;
      playerX: number;
      playerY: number;
      worldSeed: number;
      elapsedSeconds: number;
      dayCount: number;
      playerLevel?: number;
      raftLevel?: number;
      islands: IslandEntity[];
      animals: AnimalEntity[];
      enemies: EnemyEntity[];
      swallowedIslands: string[];
      adapter: OnePiceGameAdapter | null;
      nextEntityId: () => number;
      isSpawnOwner: (x: number, y: number) => boolean;
      onSpawnAnimal: (animal: AnimalEntity) => void;
      onSpawnMonster: (params: {
        kind: EnemyKind;
        x: number;
        y: number;
        island: IslandEntity;
        syncId: string;
        rankMult: number;
      }) => void;
    }
  ): void {
    this.checkAccum += dt;
    if (this.checkAccum < 1.35) return;
    this.checkAccum = 0;

    // Global soft caps prevent FPS degradation from massive accumulation
    const globalAnimalsCap = 42;
    const globalMonstersCap = 22;
    if (ctx.animals.length >= globalAnimalsCap && ctx.enemies.length >= globalMonstersCap) {
      return;
    }

    this.animalCounts.clear();
    for (let i = 0; i < ctx.animals.length; i++) {
      const an = ctx.animals[i];
      this.animalCounts.set(an.islandId, (this.animalCounts.get(an.islandId) || 0) + 1);
    }

    this.monsterCounts.clear();
    for (let i = 0; i < ctx.enemies.length; i++) {
      const en = ctx.enemies[i];
      if (en.hp <= 0) continue;
      if (en.homeIslandId) {
        this.monsterCounts.set(en.homeIslandId, (this.monsterCounts.get(en.homeIslandId) || 0) + 1);
      }
    }

    const activeRangeSq = 1450 * 1450;
    const isDay1Grace = ctx.dayCount <= 1 && ctx.elapsedSeconds < 75;
    const monsterGate = computeProgressiveMonsterGate({
      playerLevel: ctx.playerLevel ?? 1,
      dayCount: ctx.dayCount,
      raftLevel: ctx.raftLevel ?? 1,
    });

    for (let i = 0; i < ctx.islands.length; i++) {
      const isl = ctx.islands[i];
      if (!isl.faunaIdentity) continue;
      if (ctx.swallowedIslands.includes(isl.id)) continue;

      const dx = isl.x - ctx.playerX;
      const dy = isl.y - ctx.playerY;
      if (dx * dx + dy * dy > activeRangeSq) continue;
      if (!ctx.isSpawnOwner(isl.x, isl.y)) continue;

      const eco = isl.faunaIdentity;
      const cooldownMs = eco.respawnCooldownSec * 1000;

      // 1) Animal Respawn Check (strict per-island cap + cooldown)
      const curAn = this.animalCounts.get(isl.id) || 0;
      if (curAn < eco.maxAnimals && ctx.animals.length < globalAnimalsCap && eco.faunaPool.length > 0) {
        const nextReady = this.nextAnimalAt.get(isl.id);
        if (nextReady === undefined) {
          // Arm initial cooldown when island drops below cap so it doesn't instant-flood
          this.nextAnimalAt.set(isl.id, ctx.nowMs + cooldownMs * 0.55);
        } else if (ctx.nowMs >= nextReady) {
          this.nextAnimalAt.set(isl.id, ctx.nowMs + cooldownMs);
          const seq = this.bumpSeq(isl.id);
          const salt = ((ctx.nowMs / 100) | 0) ^ (seq * 7919);
          const pickIdx = Math.abs(salt) % eco.faunaPool.length;
          const kind = eco.faunaPool[pickIdx];
          const st = ANIMAL_BASE_STATS[kind];
          const ang = ((salt * 0.6180339887) % 1) * Math.PI * 2;
          const dist = (0.2 + ((Math.abs(salt * 31) % 50) / 100)) * isl.radius;
          const syncId = `ranim_${isl.id}_r${seq}_${(Math.abs(salt) % 997).toString(36)}`;
          const dna = resolveIslandCreatureDna({
            speciesKey: kind,
            biome: isl.biome,
            seedKey: syncId,
            worldSeed: ctx.worldSeed,
            priority: 'normal',
            sectorKey: isl.chunkKey,
            adapter: ctx.adapter,
          });
          ctx.onSpawnAnimal({
            id: ctx.nextEntityId(),
            syncId,
            kind,
            name: st.name,
            islandId: isl.id,
            isWild: st.isWild,
            capturable: st.capturable,
            x: isl.x + Math.cos(ang) * dist,
            y: isl.y + Math.sin(ang) * dist,
            vx: 0,
            vy: 0,
            hp: Math.round(st.hp * dna.vigorGene),
            maxHp: Math.round(st.hp * dna.vigorGene),
            dmg: st.dmg,
            radius: st.r,
            hitT: 0,
            cd: 0,
            wanderT: 1.5 + (seq % 3),
            gaitPhase: (seq * 1.7) % 6.28,
            dnaPhenotype: dna,
          });
          this.animalCounts.set(isl.id, curAn + 1);
        }
      }

      // 2) Unique Island Monster Respawn Check (strict progressive level + per-island cap + cooldown)
      const curMon = this.monsterCounts.get(isl.id) || 0;
      const progressiveIslandCap = Math.min(eco.maxMonsters, monsterGate.maxPerIslandMonsters);
      if (
        !isDay1Grace &&
        !isl.isSafeZone &&
        monsterGate.allowIslandMonsters &&
        progressiveIslandCap > 0 &&
        eco.monsterPool.length > 0 &&
        curMon < progressiveIslandCap &&
        ctx.enemies.length < globalMonstersCap
      ) {
        const nextMonReady = this.nextMonsterAt.get(isl.id);
        if (nextMonReady === undefined) {
          this.nextMonsterAt.set(isl.id, ctx.nowMs + cooldownMs * 0.8);
        } else if (ctx.nowMs >= nextMonReady) {
          this.nextMonsterAt.set(isl.id, ctx.nowMs + cooldownMs * 1.15);
          const seq = this.bumpSeq(isl.id);
          const salt = ((ctx.nowMs / 130) | 0) ^ (seq * 104729);
          const rawKind = eco.monsterPool[Math.abs(salt) % eco.monsterPool.length];
          const kind: EnemyKind = isMonsterAllowedByGate(rawKind, monsterGate)
            ? rawKind
            : 'island_raptor';
          const ang = ((Math.abs(salt) * 0.381966) % 1) * Math.PI * 2;
          const dist = (0.28 + ((Math.abs(salt * 17) % 38) / 100)) * isl.radius;
          const syncId = `ren_${isl.id}_mon_${seq}_${(Math.abs(salt) % 997).toString(36)}`;
          const rankMult = isl.dangerous ? 1.12 : 1;
          ctx.onSpawnMonster({
            kind,
            x: isl.x + Math.cos(ang) * dist,
            y: isl.y + Math.sin(ang) * dist,
            island: isl,
            syncId,
            rankMult,
          });
          this.monsterCounts.set(isl.id, curMon + 1);
        }
      }
    }
  }
}

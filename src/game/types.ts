export type GameMode = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type DifficultyLevel =
  | 'calma'
  | 'superviviente'
  | 'pesadilla'
  | 'abismo'
  | 'infernal';

export type DrawerTab =
  | 'arsenal'
  | 'raft'
  | 'bodega'
  | 'islands'
  | 'kingdoms'
  | 'clans'
  | 'farm'
  | 'trade'
  | 'crew'
  | 'family'
  | 'relics'
  | 'achievements';

export type Rarity = 'comun' | 'raro' | 'epico' | 'legendario' | 'divino';

export type RelicRank = 'F' | 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SZS';

export type WeatherType = 'despejado' | 'brisa' | 'lluvia' | 'tormenta' | 'niebla' | 'oleaje';

export type DangerRank = 'F' | 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';

export type IntroCutscenePhase = 'adrift' | 'spot_raft' | 'swim_to_raft' | 'meet_vega';

export interface IntroCutsceneState {
  active: boolean;
  phase: IntroCutscenePhase;
  elapsed: number;
  phaseElapsed: number;
  captionTitle: string;
  captionText: string;
}

export type RandomEventKind = 'pirate_hunt' | 'fish_frenzy' | 'guerrilla_war' | 'salvage_surge';

export type StoryMissionId = string;

export type MissionCategory =
  | 'historia'
  | 'imperio'
  | 'caza'
  | 'piratas'
  | 'zombis'
  | 'hackers'
  | 'rescate'
  | 'comercio';

export type MissionEventKind =
  | 'convoy_buoy'
  | 'pirate_blockade'
  | 'zombie_nest'
  | 'hacker_relay'
  | 'siege_village'
  | 'leviathan_lair'
  | 'wreck_field';

export type MissionGoalType =
  | 'kill'
  | 'visit'
  | 'build'
  | 'collect'
  | 'explore'
  | 'trade'
  | 'clear_camp'
  | 'age';

export type StoryMissionStatus =
  | 'available'
  | 'active'
  | 'decision_pending'
  | 'completed';

export interface StoryMissionProgress {
  id: StoryMissionId;
  status: StoryMissionStatus;
  progress: number;
  target: number;
  choice?: 'A' | 'B';
  choiceLabel?: string;
  markerX?: number;
  markerY?: number;
  targetIslandId?: string;
  targetZoneName?: string;
  targetRadius?: number;
  arrivedAtTarget?: boolean;
  eventKind?: MissionEventKind;
}

export type WeaponCategory =
  | 'lanza'
  | 'espada'
  | 'guantes'
  | 'arco'
  | 'fuego'
  | 'bomba'
  | 'magia'
  | 'herramienta';

export interface ResourceBag {
  mad: number;
  cht: number;
  agu: number;
  pez: number;
  veg: number;
  gui: number;
  oro: number;
  car: number;
  hie: number;
  tit: number;
  cri: number;
  tec: number;
  nuc_frag: number;
  cel_frag: number;
  alc: number;
  frag_epico: number;
  frag_legendario: number;
  frag_divino: number;
  mad_adan: number;
}

export type ResourceKey = keyof ResourceBag;

export type ShipModuleSlot = 'timon' | 'bandera' | 'proa' | 'quilla' | 'mastil' | 'casco';

export type ShipModulesState = Record<ShipModuleSlot, Rarity | null>;

export interface HakiState {
  unlocked: boolean;
  observationLv: number;
  armamentLv: number;
  conquerorLv: number;
  armamentActive: boolean;
  conquerorCd: number;
  xp: number;
}

export interface WeaponDef {
  id: string;
  name: string;
  category: WeaponCategory;
  rarity: Rarity;
  damage: number;
  range: number;
  cooldown: number;
  staminaCost: number;
  pellets?: number;
  spread?: number;
  aoeRadius?: number;
  projSpeed?: number;
  harvestBonus?: number;
  mineBonus?: number;
  healAmount?: number;
  isNuclear?: boolean;
  isCelestial?: boolean;
  isMagic?: boolean;
  craftedByNpc?: 'armero' | 'forjador' | 'both';
  tier?: number;
  prereqWeaponId?: string;
  description: string;
  craftCost?: Partial<ResourceBag>;
}

export interface TechPieceDef {
  id: string;
  name: string;
  description: string;
  bonusText: string;
  cost: Partial<ResourceBag>;
}

export interface WarshipPassiveDef {
  id: string;
  name: string;
  description: string;
  bonusText: string;
  minRaftLevel: number;
  cost: Partial<ResourceBag>;
}

export interface RelicDef {
  id: string;
  name: string;
  rank: RelicRank;
  utility: string;
  description: string;
  hpBonus?: number;
  staminaBonus?: number;
  meleeBonus?: number;
  rangedBonus?: number;
  damageReduction?: number;
  hpRegen?: number;
  speedBonus?: number;
  raftSpeedBonus?: number;
  gatherBonus?: number;
  turretBonus?: number;
  healBonus?: number;
}

export type SurvivorId =
  | 'vega'
  | 'kiko'
  | 'nerea'
  | 'beto'
  | 'pipo'
  | 'morgana'
  | 'choppo'
  | 'robina'
  | 'broko'
  | 'jinbo';

export interface SurvivorDef {
  id: SurvivorId;
  name: string;
  role: string;
  personality: string;
  strengthRank: 1 | 2 | 3 | 4 | 5;
  strengthLabel: string;
  attackDmg: number;
  attackCd: number;
  attackRange: number;
  isRanged: boolean;
  roleScale?: 'vanguard' | 'balanced' | 'support';
  isSkeleton?: boolean;
  uniqueSkillName: string;
  uniqueSkillDesc: string;
  color: string;
  hatColor: string;
  recruitCost: Partial<ResourceBag>;
  quotes: string[];
  hasDevilFruit?: boolean;
  requiredMissionId?: StoryMissionId;
  requiredMissionTitle?: string;
  loreCodex?: string;
  islandActivityPool?: string[];
  islandQuips?: string[];
}

export interface SurvivorState {
  id: SurvivorId;
  unlocked: boolean;
  discovered?: boolean;
  level: number;
}

export interface DestinyNodeDef {
  id: string;
  name: string;
  branch: 'centro' | 'abordaje' | 'balistica' | 'naval' | 'alquimia';
  tier: 1 | 2 | 3 | 4 | 5;
  x: number;
  y: number;
  requires: string[];
  fameCost: number;
  minLevel: number;
  resourceCost: Partial<ResourceBag>;
  bonusLabel: string;
  description: string;
}

export type AchievementStatKey =
  | 'kills'
  | 'banditKills'
  | 'islandsVisited'
  | 'chestsOpened'
  | 'weaponsOwned'
  | 'warsWon'
  | 'destinyUnlocked'
  | 'level'
  | 'elderLeviathansKilled'
  | 'celestialForged'
  | 'nuclearShieldReady'
  | 'dayCount'
  | 'bountyMillions'
  | 'radiosBuilt'
  | 'relicsOwned'
  | 'specialIslandsUnlocked'
  | 'bountiesClaimed'
  | 'survivorsUnlocked'
  | 'marineBasesCleared'
  | 'mysteriesFound'
  | 'raftLevel'
  | 'storyMissionsCompleted'
  | 'hakiTotalLevel';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardText: string;
  target: number;
  statKey: AchievementStatKey;
}

export interface TitleDef {
  id: string;
  name: string;
  tier: 'raro' | 'epico' | 'legendario' | 'mitico';
  requirementText: string;
  bonusText: string;
  meleeBonus?: number;
  rangedBonus?: number;
  hpBonus?: number;
  raftSpeedBonus?: number;
}

export interface KingdomDef {
  id: string;
  name: string;
  ruler: string;
  specialty: string;
  color: string;
  description: string;
}

export interface KingdomState {
  id: string;
  relation: number;
  atWar: boolean;
  conquered: boolean;
  alliedWithPlayer?: boolean;
}

export interface RivalClanState {
  id: string;
  name: string;
  tag: string;
  color: string;
  power: number;
  relation: number;
  atWar: boolean;
  conquered: boolean;
  alliedWithPlayer?: boolean;
  specialty: string;
}

export interface ClanState {
  founded: boolean;
  name: string;
  tag: string;
  level: number;
  members: number;
  perks: string[];
  rivals: RivalClanState[];
  roomClanId?: string | null;
  joinedNpcClanId?: string | null;
  ownerId?: string | null;
  memberNames?: string[];
  botMemberIds?: string[];
  botMemberNames?: string[];
  fleetUpkeepDay?: number;
  bastionTier?: number;
}

export interface AcquaintanceState {
  id: string;
  name: string;
  role: string;
  status: 'amigo' | 'neutral' | 'enemigo';
  affinity: number;
  bio: string;
}

export interface RomanceCandidateDef {
  id: string;
  name: string;
  role: string;
  location: string;
  personality: string;
  color: string;
  giftCost: Partial<ResourceBag>;
  quotes: string[];
}

export interface ChildMissionState {
  targetIslandId?: string;
  targetX: number;
  targetY: number;
  targetName: string;
  kind: 'explore' | 'trade' | 'raid';
  remainingSec: number;
  totalSec: number;
}

export interface ChildState {
  id: string;
  name: string;
  stage: 'bebé' | 'grumete' | 'oficial';
  bornDay: number;
  trait: string;
  activeMission?: ChildMissionState | null;
}

export interface FamilyState {
  affection: Record<string, number>;
  partnerId: string | null;
  married: boolean;
  children: ChildState[];
}

export type IslandBiome =
  | 'tropical'
  | 'desierto'
  | 'volcanica'
  | 'minera'
  | 'chatarra'
  | 'pirata'
  | 'pradera'
  | 'abisal'
  | 'zombie'
  | 'glaciar'
  | 'jungla'
  | 'celestial'
  | 'niebla_maldita';

export interface IslandNode {
  id: string;
  kind:
    | 'tree'
    | 'rock'
    | 'coal'
    | 'iron'
    | 'gold_vein'
    | 'titanium'
    | 'crystal'
    | 'tech_wreck'
    | 'chest'
    | 'pirate_camp'
    | 'village'
    | 'fishing_post'
    | 'abandoned_ruin'
    | 'abandoned_lighthouse'
    | 'shipwreck'
    | 'abandoned_bunker'
    | 'radio_tower'
    | 'zombie_grave'
    | 'mystery_monolith'
    | 'easter_egg'
    | 'marine_checkpoint'
    | 'marine_hq'
    | 'campfire';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  depleted: boolean;
  villageName?: string;
  kingdomId?: string;
  pirateRank?: DangerRank;
  mysteryId?: string;
  isEnemyAntenna?: boolean;
}

export type AgeTier = 1 | 2 | 3 | 4;

export interface IslandUnit {
  id: string;
  islandId: string;
  kind: 'villager' | 'farmer' | 'guard' | 'patrol_ship';
  role: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  targetX: number;
  targetY: number;
  gatherKind?: ResourceKey;
  carry?: number;
  gaitPhase: number;
  cd: number;
}

export interface IslandStructure {
  id: string;
  islandId: string;
  kind:
    | 'shelter'
    | 'turret'
    | 'extractor'
    | 'hq'
    | 'warehouse'
    | 'nuclear_bunker'
    | 'settlement'
    | 'wall'
    | 'radio_antenna'
    | 'nuclear_lab'
    | 'nuclear_reactor'
    | 'distillery'
    | 'patrol_dock'
    | 'house'
    | 'barracks'
    | 'mill'
    | 'blacksmith'
    | 'market'
    | 'watchtower'
    | 'forge_gate'
    | 'campfire';
  x: number;
  y: number;
  level: number;
  timer: number;
  hp?: number;
  maxHp?: number;
  buildProgress?: number;
  customName?: string;
  styleBanner?: string;
}

export interface CompoundWallSegment {
  id: string;
  nodeId: string;
  islandId: string;
  kind: 'village' | 'pirate_camp' | 'marine_hq';
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  isGate: boolean;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export type IslandFactionControl =
  | 'marina_gov'
  | 'pirate'
  | 'neutral_safe'
  | 'revolutionary'
  | 'cross_guild'
  | 'bounty_hunter';

export type CombatFaction =
  | 'pirate'
  | 'marina_gov'
  | 'monster'
  | 'neutral'
  | 'revolutionary'
  | 'cross_guild'
  | 'bounty_hunter'
  | 'reporter';

export interface IslandEntity {
  id: string;
  chunkKey: string;
  name: string;
  biome: IslandBiome;
  specialStoryIslandId?: string;
  isMythical?: boolean;
  cultureId?: string;
  cultureName?: string;
  cultureColor?: string;
  cultureEmblem?: string;
  cultureTradition?: string;
  cultureGreeting?: string;
  regenTimer?: number;
  dangerous: boolean;
  isSafeZone?: boolean;
  factionControl?: IslandFactionControl;
  villagerPersonality?: 'hostile' | 'foolish' | 'friendly';
  pirateRank?: DangerRank;
  hasVolcano?: boolean;
  kingdomId?: string;
  x: number;
  y: number;
  radius: number;
  points: Array<{ angle: number; r: number }>;
  nodes: IslandNode[];
  discovered: boolean;
  faunaIdentity?: {
    archetypeLabel: string;
    faunaPool: AnimalKind[];
    monsterPool: EnemyKind[];
    maxAnimals: number;
    maxMonsters: number;
    respawnCooldownSec: number;
  };
}

export type AnimalKind =
  | 'chicken'
  | 'pig'
  | 'goat'
  | 'boar'
  | 'scorpion'
  | 'wolf'
  | 'jaguar'
  | 'salamander'
  | 'frost_bear'
  | 'sand_drake'
  | 'abyss_stalker'
  | 'celestial_stag';

export type DnaMutantTier = 'comun' | 'variante' | 'alfa' | 'aberrante' | 'primordial';
export type DnaPatternStyle = 'solid' | 'striped' | 'spotted' | 'brindle' | 'abyssal_runes';
export type DnaCrestStyle = 'none' | 'ridge' | 'horns' | 'fins' | 'spines';
export type DnaBodyMorph = 'compact' | 'muscular' | 'lithe' | 'armored' | 'serpentine';
export type DnaTailStyle = 'stub' | 'whip' | 'plume' | 'spiked' | 'forked';
export type DnaEarOrFinStyle = 'rounded' | 'tufted' | 'swept' | 'frilled' | 'bladed';
export type DnaEyeStyle = 'round' | 'slit' | 'glowing' | 'multi' | 'visored';
export type DnaAuraStyle = 'none' | 'embers' | 'frost_mist' | 'bio_spores' | 'celestial_halo';

export interface ProyectoNDnaPhenotype {
  genomeHash: string;
  speciesKey: string;
  biome: string;
  coatTone: string;
  traitTag: string;
  vigorGene: number;
  temperamentGene: 'docil' | 'alerta' | 'feroz';
  scaleFactor: number;
  dnaCode: string;
  dnaMutantTier: DnaMutantTier;
  primaryHueShift: number;
  secondaryHueShift: number;
  accentTint: string;
  scaleMult: number;
  patternStyle: DnaPatternStyle;
  crestOrSpines: DnaCrestStyle;
  bodyMorph: DnaBodyMorph;
  tailStyle: DnaTailStyle;
  earOrFinStyle: DnaEarOrFinStyle;
  eyeStyle: DnaEyeStyle;
  auraStyle: DnaAuraStyle;
  mutationTag: string;
  seedHashNum: number;
  bioluminescent: boolean;
  scarred: boolean;
}

export interface AnimalEntity {
  id: number;
  syncId?: string;
  roomOwnerId?: string;
  kind: AnimalKind;
  name: string;
  islandId: string;
  isWild: boolean;
  capturable: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  dmg: number;
  radius: number;
  hitT: number;
  cd: number;
  wanderT: number;
  gaitPhase: number;
  aiState?: 'graze' | 'stalk' | 'charge' | 'flee';
  aiTimer?: number;
  dnaPhenotype?: ProyectoNDnaPhenotype;
}

export type CropKind = 'algas' | 'maiz_mar' | 'tomate_coral' | 'calabaza_sal';

export interface CropDef {
  id: CropKind;
  name: string;
  growSeconds: number;
  yieldVeg: number;
  yieldBonusKey?: ResourceKey;
  yieldBonusAmount?: number;
  seedCost: Partial<ResourceBag>;
  color: string;
  description: string;
}

export interface FarmPlot {
  id: string;
  location: 'raft' | 'island';
  islandId: string | null;
  x: number;
  y: number;
  crop: CropKind | null;
  growth: number;
  watered: boolean;
}

export interface CaptiveAnimal {
  id: string;
  kind: AnimalKind;
  name: string;
  location: 'raft' | 'island';
  islandId: string | null;
  level: number;
  prodTimer: number;
  prodInterval: number;
}

export interface PlayerEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  onRaft: boolean;
  piloting: boolean;
  swimming: boolean;
  onIsland: boolean;
  inShelter: boolean;
  atkT: number;
  cd: number;
  dashT: number;
  invT: number;
  animT: number;
  gaitPhase: number;
}

export interface RaftEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  level: number;
  turretLevel: number;
  distillerLevel: number;
  solarLevel: number;
  engineLevel: number;
  missileLevel?: number;
  shieldLevel?: number;
  droneLevel?: number;
  hp: number;
  maxHp: number;
  damagedMode: boolean;
}

export type EnemyKind =
  | 'bandit_grunt'
  | 'bandit_thief'
  | 'bandit_gunner'
  | 'bandit_boss'
  | 'crab'
  | 'jelly'
  | 'shark'
  | 'kraken'
  | 'leviathan'
  | 'leviathan_baby'
  | 'leviathan_adult'
  | 'leviathan_elder'
  | 'zombie_walker'
  | 'zombie_brute'
  | 'zombie_spitter'
  | 'hacker_jammer'
  | 'hacker_siphoner'
  | 'hacker_corsair'
  | 'abysmal_eel'
  | 'abysmal_knight'
  | 'abysmal_siren'
  | 'abysmal_warden'
  | 'abysmal_angler'
  | 'abysmal_golem'
  | 'abysmal_empress'
  | 'abysmal_behemoth'
  | 'abysmal_necromancer'
  | 'abysmal_hydra'
  | 'abysmal_sovereign'
  | 'marine_patrol'
  | 'marine_captain'
  | 'marine_vice_admiral'
  | 'marine_admiral'
  | 'marine_fleet_admiral'
  | 'gov_agent'
  | 'cross_guild_enforcer'
  | 'bounty_hunter'
  | 'rev_raider'
  | 'rev_commander'
  | 'island_raptor'
  | 'magma_golem'
  | 'frost_yeti'
  | 'jungle_hydra'
  | 'sand_basilisk'
  | 'dna_chimera';

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  name: string;
  isBandit: boolean;
  isThief: boolean;
  isBoss: boolean;
  isSemiBoss?: boolean;
  rangedShotKind?: 'shock' | 'sonic' | 'bone' | 'necrotic' | 'void';
  isAquatic: boolean;
  isLargeMonster: boolean;
  isLeviathan: boolean;
  leviathanStage?: 'baby' | 'adult' | 'elder';
  isZombie?: boolean;
  isHacker?: boolean;
  provoked: boolean;
  onLand: boolean;
  boardedRaft: boolean;
  parkedBoat?: { x: number; y: number; angle: number } | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  radius: number;
  color: string;
  cd: number;
  hitT: number;
  gaitPhase: number;
  stealProgress: number;
  stolenBag?: { key: ResourceKey; amount: number } | null;
  fameReward: number;
  bountyId?: string | null;
  storyMissionId?: StoryMissionId | null;
  swallowTargetIslandId?: string | null;
  swallowTimer?: number;
  homeX?: number;
  homeY?: number;
  homeIslandId?: string;
  territoryRadius?: number;
  aiState?: 'patrol' | 'stalk' | 'flank' | 'lunge' | 'flee' | 'board' | 'swallow';
  aiTimer?: number;
  aiBarkCd?: number;
  strafeDir?: number;
  freezeTimer?: number;
  stunTimer?: number;
  slowTimer?: number;
  alerted?: boolean;
  alertTimer?: number;
  visionRadius?: number;
  patrolAngle?: number;
  syncId?: string;
  roomOwnerId?: string;
  targetPlayerId?: string;
  rankMult?: number;
  dnaPhenotype?: ProyectoNDnaPhenotype;
}

export interface ProjectileEntity {
  id: number;
  fromPlayer: boolean;
  faction?: CombatFaction;
  sourceEnemyId?: number;
  kind: 'arrow' | 'bullet' | 'harpoon' | 'plasma' | 'bomb' | 'nuke' | 'magic' | 'missile' | 'enemy_shot';
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  aoeRadius?: number;
  isNuclear?: boolean;
  isMagic?: boolean;
  weaponRarity?: Rarity;
  life: number;
  color: string;
}

export type DevilFruitKind = 'onda' | 'hielo' | 'gravedad';

export interface FloatingDrop {
  id: number;
  syncId?: string;
  ownerId?: string;
  kind: 'resource' | 'weapon' | 'devil_fruit' | 'pvp_chest';
  devilFruitKind?: DevilFruitKind;
  resourceKey?: ResourceKey;
  amount?: number;
  weaponId?: string;
  floatingOnWater?: boolean;
  chestLoot?: Partial<Record<ResourceKey, number>>;
  label: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bob: number;
  age?: number;
  maxAge?: number;
  claimingAt?: number;
}

export interface ExplosionFx {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface SplashFx {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  maxRadius: number;
}

export interface SlashFx {
  x: number;
  y: number;
  angle: number;
  reach: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

export interface ComicBubble {
  id: number;
  speaker: string;
  text: string;
  x: number;
  y: number;
  life: number;
  color: string;
}

export interface WarEventState {
  active: boolean;
  title: string;
  wave: number;
  remaining: number;
  total: number;
  cooldown: number;
  targetKingdomId?: string | null;
  targetClanId?: string | null;
  isIslandWar?: boolean;
}

export interface RandomEventState {
  active: boolean;
  kind: RandomEventKind | null;
  title: string;
  timer: number;
  targetCount: number;
  progress: number;
}

export interface CheckpointState {
  x: number;
  y: number;
  raftX: number;
  raftY: number;
  islandId: string | null;
  label: string;
  savedDay: number;
}

export type TimelineStageId = 'pre_salto' | 'salto_2_anos' | 'post_salto';

export type TimelineArcId =
  | 'mares_iniciales'
  | 'reino_dunas'
  | 'bastion_judicial'
  | 'archipielago_niebla'
  | 'archipielago_burbujas'
  | 'prision_guerra_cumbre'
  | 'salto_temporal'
  | 'reaparicion_banda'
  | 'reino_marionetas'
  | 'archipielago_dulce'
  | 'cumbre_reinos'
  | 'forja_siglo_vacio';

export interface BountyPosterQuirk {
  corvusEpithet: string;
  photoQuirk: string;
  corvusInflatedBounty: number;
  marinaSuppressedBounty: number;
  reasonTag: string;
}

export interface PressReputationSnapshot {
  marinaTier:
    | 'Novato Molesto'
    | 'Pirata Emergente'
    | 'Amenaza Prioritaria'
    | 'Objetivo de Eliminación';
  marinaStars: number;
  submundoTier:
    | 'Desconocido'
    | 'Nombre Respetado'
    | 'Capitán Temido'
    | 'Aliado Incómodo'
    | 'Farsante Mediático';
  merchantPriceFactor: number;
  merchantModifierLabel: string;
}

export interface PressMetaState {
  timeskipTriggered?: boolean;
  timeskipDay?: number;
  postSaltoUnlocked?: boolean;
  lastStageId?: TimelineStageId;
}

export interface NewsArticle {
  id: string;
  category:
    | 'PORTADA'
    | 'MUNDO'
    | 'RECOMPENSA'
    | 'CLIMA'
    | 'ECONOMÍA'
    | 'CRÓNICA'
    | 'PELIGRO'
    | 'GUERRA'
    | 'DUELO PVP'
    | 'CLANES'
    | 'SALA'
    | 'ALBA LIBRE'
    | 'FILTRACIÓN'
    | 'DISTURBIO';
  headline: string;
  body: string;
  day: number;
  viaAi?: boolean;
  censoredByMarina?: boolean;
  officialHeadline?: string;
  officialBody?: string;
  truthHeadline?: string;
  truthBody?: string;
  secrecyLevel?: number;
  leakCostOro?: number;
  truthRevealed?: boolean;
  isPublic?: boolean;
  stolenCreditFromPlayer?: boolean;
  censorshipReason?: string;
  timelineStage?: TimelineStageId;
}

export interface PirateBounty {
  id: string;
  name: string;
  epithet: string;
  dangerLevel: number;
  rewardOro: number;
  rewardFame: number;
  bountyValue: number;
  description: string;
  claimed: boolean;
  active: boolean;
  targetX?: number;
  targetY?: number;
}

export interface NewspaperState {
  edition: number;
  unread: boolean;
  lastDayPublished: number;
  articles: NewsArticle[];
  aiSummary?: string;
  timelineStage?: TimelineStageId;
  timelineArcId?: TimelineArcId;
  timelineArcLabel?: string;
  editionSource?: 'offline' | 'online';
  corvusHeadline?: string;
  corvusLead?: string;
  officialCensoredHeadline?: string;
  officialCensoredBody?: string;
  truthFilteredHeadline?: string;
  truthFilteredBody?: string;
  rumorNote?: string;
  posterQuirk?: BountyPosterQuirk;
  reputationSnapshot?: PressReputationSnapshot;
  timeskipTriggeredDay?: number | null;
  timeskipYearsLabel?: string;
}

export interface WorldEventLogItem {
  id: string;
  day: number;
  kind: 'explore' | 'combat' | 'marina' | 'forge' | 'mission' | 'mystery' | 'boss';
  text: string;
}

export interface DeathCauseRecord {
  causeKey: string;
  headline: string;
  causeDetail: string;
  sarcasm: string;
  retryTaunt?: string;
  facts?: string[];
  aiLoading?: boolean;
  aiRoast?: boolean;
  day: number;
}

export interface RescueBoatEntity {
  id: number;
  sourceIslandId: string;
  sourceIslandName: string;
  targetIslandId: string;
  targetIslandName: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  angle: number;
  passengers: Array<{
    id?: string;
    name: string;
    color: string;
    hatColor?: string;
    role?: WorldNpcRole;
    title?: string;
    specialty?: string;
    greeting?: string;
  }>;
  life: number;
}

export interface PlayerProfile {
  id: string;
  name: string;
  country: string;
  maxScore: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  country: string;
  maxScore: number;
  currentScore: number;
  dayCount: number;
  level: number;
  bounty: number;
  clanTag: string;
  titleName?: string;
  shipClass?: string;
  kills?: number;
  islandsVisited?: number;
  donorUnlocked?: boolean;
  achievementsCount?: number;
  titlesCount?: number;
  unlockedAchievementsPreview?: string[];
  unlockedTitlesPreview?: string[];
  flameTier?: number;
  lastSeen: number;
  activeNow: boolean;
  isBot?: boolean;
  botRoleLabel?: string;
}

export type PirateBotTier = 'novato' | 'supernova' | 'guerrero_mar' | 'emperador' | 'rey_pirata';

export interface PirateBotCaptain {
  id: string;
  name: string;
  titleName: string;
  tier: PirateBotTier;
  bounty: number;
  power: number;
  onePieceProgress: number;
  statusLabel: string;
  alliedWithPlayer?: boolean;
  alliedWithIds: string[];
  lastPublicNewsDay: number;
}

export interface PirateAllianceOffer {
  id: string;
  captainId: string;
  captainName: string;
  titleName: string;
  tier: PirateBotTier;
  bounty: number;
  reason: string;
  perkSummary: string;
  expiresDay: number;
}

export interface AllianceContract {
  id: string;
  captainId: string;
  captainName: string;
  tier: PirateBotTier;
  targetKind: 'pirate_camp' | 'marine_hq';
  targetLabel: string;
  targetCount: number;
  progress: number;
  rewardOro: number;
  rewardFame: number;
  expiresDay: number;
  status: 'active' | 'completed' | 'expired';
}

export interface OnePieceChampionRecord {
  winnerId: string;
  winnerName: string;
  isBot: boolean;
  day: number;
  bounty: number;
  score: number;
  shipClass: string;
}

export type BotPersonality = 'temerario' | 'calculador' | 'mercader' | 'territorial' | 'ambicioso';

export interface WorldBotShipEntity {
  id: string;
  name: string;
  titleName: string;
  roleLabel: string;
  tier: PirateBotTier;
  personality?: BotPersonality;
  powerScore?: number;
  clanId?: string;
  clanTag?: string;
  shipClass: string;
  raftLevel: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  bounty: number;
  isRevolutionary?: boolean;
  isSabo?: boolean;
  alliedWithPlayer?: boolean;
  alliedBotIds?: string[];
  onLand?: boolean;
  landIslandId?: string | null;
  landAnchorX?: number;
  landAnchorY?: number;
  landTargetX?: number;
  landTargetY?: number;
  landAngle?: number;
  landBuildCd?: number;
  landTimer?: number;
  garrisoned?: boolean;
  garrisonTimer?: number;
  evadingStrongThreat?: boolean;
  decisionCooldown?: number;
  targetX: number;
  targetY: number;
  atkCd: number;
  hitT: number;
  provokedTimer?: number;
  combatTargetPlayer?: boolean;
  speech?: string;
  speechT?: number;
}

export interface FactionDirectorState {
  lastSimDay: number;
  pirateBots: PirateBotCaptain[];
  pendingAllianceOffers: PirateAllianceOffer[];
  activeContracts?: AllianceContract[];
  botAlliancesLog: string[];
  marinaCensoredCount: number;
  leakedCount: number;
  albaLibreFront: string;
  saboStatus: string;
  lastDisturbanceAt: number;
}

export interface AntennaAlertSnapshot {
  active: boolean;
  islandId: string | null;
  islandName: string;
  antennaX: number;
  antennaY: number;
  countdownRemaining: number;
  countdownTotal: number;
  exposureScore: number;
  sourceLabel: string;
  triggeredByHacker: boolean;
}

export interface RoomWorldEntityDelta {
  id: string;
  kind: 'antenna' | 'camp' | 'monolith' | 'structure' | 'resource_node';
  nodeKind?: IslandNode['kind'];
  islandId: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  dmg?: number;
  depleted: boolean;
  respawnAt?: number;
  structureKind?: IslandStructure['kind'];
  structureLevel?: number;
  customName?: string;
  clanId?: string;
  winnerId?: string;
  seq?: number;
  updatedBy: string;
  updatedAt: number;
}

export interface RoomEnemySyncRecord {
  syncId: string;
  kind: EnemyKind;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  radius: number;
  color: string;
  fameReward: number;
  homeX?: number;
  homeY?: number;
  territoryRadius?: number;
  isBoss?: boolean;
  isSemiBoss?: boolean;
  isLeviathan?: boolean;
  leviathanStage?: 'baby' | 'adult' | 'elder';
  rankMult?: number;
  provoked?: boolean;
  alerted?: boolean;
  targetPlayerId?: string;
  alive: boolean;
  respawnAt?: number;
  ownerId: string;
  updatedAt: number;
}

export interface RoomEnemyDeltaPayload {
  syncId: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawned?: boolean;
  respawnAt?: number;
  provoked?: boolean;
  alerted?: boolean;
  targetPlayerId?: string;
  x: number;
  y: number;
  attackerId?: string;
  killerId?: string;
  killerName?: string;
}

export interface RoomEnemyPosUpdate {
  syncId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  provoked?: boolean;
  alerted?: boolean;
  targetPlayerId?: string;
  ownerId?: string;
}

export interface RoomAnimalSyncRecord {
  syncId: string;
  kind: AnimalKind;
  name: string;
  islandId: string;
  isWild: boolean;
  capturable: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  dmg: number;
  radius: number;
  alive: boolean;
  capturedBy?: string;
  respawnAt?: number;
  ownerId: string;
  seq?: number;
  updatedAt: number;
}

export interface RoomAnimalDeltaPayload {
  syncId: string;
  islandId: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawned?: boolean;
  respawnAt?: number;
  capturedBy?: string;
  winnerId?: string;
  killerId?: string;
  killerName?: string;
  x: number;
  y: number;
  seq?: number;
}

export interface RoomAnimalPosUpdate {
  syncId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerId?: string;
}

export interface RoomWorldClockPayload {
  roomWorldSeconds: number;
  dayClock: number;
  roomDayCount: number;
  roomWeather: WeatherType;
  nextWeatherAt?: number;
  worldGovDecree: string;
  serverNow?: number;
}

export interface RoomBotSyncRecord {
  id: string;
  name: string;
  titleName: string;
  roleLabel: string;
  tier: PirateBotTier;
  personality?: BotPersonality;
  powerScore?: number;
  clanId?: string;
  clanTag?: string;
  shipClass: string;
  raftLevel: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  bounty: number;
  isRevolutionary?: boolean;
  isSabo?: boolean;
  alliedWithPlayer?: boolean;
  alliedBotIds?: string[];
  onLand?: boolean;
  landIslandId?: string | null;
  landAnchorX?: number;
  landAnchorY?: number;
  landTargetX?: number;
  landTargetY?: number;
  landAngle?: number;
  garrisoned?: boolean;
  evadingStrongThreat?: boolean;
  targetX: number;
  targetY: number;
  speech?: string;
  speechT?: number;
  seq?: number;
  updatedAt?: number;
}

export interface RoomBotHitPayload {
  botId: string;
  dmg: number;
  hp?: number;
  maxHp?: number;
  sunk?: boolean;
  attackerId?: string;
  attackerName?: string;
  x?: number;
  y?: number;
  seq?: number;
}

export type EmotionalMood =
  | 'equilibrio'
  | 'felicidad'
  | 'tristeza'
  | 'enojo'
  | 'orgullo'
  | 'soberbia'
  | 'lokito';

export type SituationalState =
  | 'normal'
  | 'adrenalina'
  | 'berserker'
  | 'enfoque'
  | 'determinacion'
  | 'panico';

export type NpcAttitudeMood = EmotionalMood | 'cansancio';

export interface PlayerVitalsState {
  thirst: number;
  hunger: number;
  sleepiness: number;
  fatigue: number;
  mentalHealth: number;
  mood: EmotionalMood;
  moodTimer: number;
  pridePoints: number;
  situationalState?: SituationalState;
  combatIntensity?: number;
  situationalTimer?: number;
  satietyTimer?: number;
  hydrationTimer?: number;
}

export interface NpcMoodState {
  mood: NpcAttitudeMood;
  affinity: number;
  reason: string;
  chatsCompleted: number;
}

export type NpcAnimState = 'walking' | 'swimming' | 'interacting' | 'idle';

export interface NpcLiveVisualState {
  animState: NpcAnimState;
  mood: NpcAttitudeMood;
  activityLabel: string;
  speakingUntil: number;
  viaAi: boolean;
  lastSpeech?: string;
  x: number;
  y: number;
  foragingIsland?: boolean;
  rescuingPlayer?: boolean;
  onLand?: boolean;
}

export interface ActiveNpcChatRenderInfo {
  npcId: string;
  npcName: string;
  aiMode: boolean;
  aiLoading: boolean;
  stage: 'choosing' | 'reading_reply' | 'finished';
}

export type WorldNpcRole =
  | 'armero'
  | 'forjador'
  | 'mercader'
  | 'alquimista'
  | 'cartografo'
  | 'chatarrero'
  | 'hacker';

export interface WorldNpcEntity {
  id: string;
  role: WorldNpcRole;
  name: string;
  title: string;
  islandId: string;
  islandName: string;
  x: number;
  y: number;
  color: string;
  hatColor: string;
  specialty: string;
  greeting: string;
  discovered: boolean;
  lastQuote?: string;
}

export interface NpcHistoryEntry {
  speaker: 'player' | 'npc' | 'sistema';
  name: string;
  text: string;
  moodBadge?: string;
  viaAi?: boolean;
  ts: number;
}

export type GraphicsQualityMode = 'bajo' | 'medio' | 'alto';

export interface GameSettings {
  hudScale: number;
  joystickScale: number;
  joystickOpacity: number;
  actionBtnScale: number;
  orientationPref: 'auto' | 'landscape' | 'portrait';
  twinStickMobile: boolean;
  autoFullscreen: boolean;
  graphicsQuality?: GraphicsQualityMode;
  showPerfHud?: boolean;
  chunkRenderRadius?: number;
  titanBridgeUrl?: string;
}

export interface PersistentState {
  hp: number;
  maxHp: number;
  st: number;
  maxSt: number;
  level: number;
  xp: number;
  nextXp: number;
  fame: number;
  bounty: number;
  dayCount: number;
  elapsedSeconds: number;
  stealthTimer: number;
  sound: boolean;
  language: 'es' | 'en';
  difficulty: DifficultyLevel;
  settings: GameSettings;
  magicUnlocked: boolean;
  nuclearLabBuilt: boolean;
  nuclearReactorBuilt: boolean;
  radiationSuitCrafted: boolean;
  warshipNuclearShield: boolean;
  shipRadioBuilt: boolean;
  warshipPassives: string[];
  radiationExposure: number;
  hangoverTimer: number;
  jammedTimer: number;
  playerProfile: PlayerProfile;
  checkpoint: CheckpointState | null;
  newspaper: NewspaperState;
  pirateBounties: PirateBounty[];
  resources: ResourceBag;
  consumables: {
    repelente: number;
    hamaca: number;
  };
  ownedWeapons: string[];
  hotbar: string[];
  equippedSlot: number;
  craftedTech: string[];
  farmPlots: FarmPlot[];
  captiveAnimals: CaptiveAnimal[];
  relicsOwned: string[];
  equippedRelics: string[];
  relicSecondSlotUnlocked?: boolean;
  islandStructures: IslandStructure[];
  ageTier: AgeTier;
  islandUnits: IslandUnit[];
  aoeUpgrades: string[];
  hqIslandId: string | null;
  hqIslandName: string | null;
  activeTitleId: string;
  unlockedTitles: string[];
  titleUnlockLog?: Record<string, string>;
  donorUnlocked: boolean;
  donorSkinEnabled: boolean;
  storyMissions: StoryMissionProgress[];
  activeStoryMissionId: StoryMissionId | null;
  kingdoms: KingdomState[];
  clan: ClanState;
  acquaintances: AcquaintanceState[];
  family: FamilyState;
  pillagedVillages: string[];
  raft: {
    level: number;
    turretLevel: number;
    distillerLevel: number;
    solarLevel: number;
    engineLevel: number;
    missileLevel?: number;
    shieldLevel?: number;
    droneLevel?: number;
    hp: number;
    maxHp: number;
    damagedMode: boolean;
  };
  survivors: SurvivorState[];
  destinyUnlocked: string[];
  achievementsUnlocked: string[];
  stats: {
    kills: number;
    banditKills: number;
    islandsVisited: number;
    chestsOpened: number;
    warsWon: number;
    islandWarsWon: number;
    villagesPillaged: number;
    villagesTraded: number;
    stolenRecovered: number;
    bountiesClaimed: number;
    ruinsExplored: number;
    elderLeviathansKilled: number;
    seaKingsKilled?: number;
    abyssalBossesKilled?: number;
    celestialForged: number;
    radiosBuilt: number;
    marineBasesCleared: number;
    marineKills?: number;
    hostileBountyBonus?: number;
  };
  discoveredIslands: string[];
  swallowedIslands: string[];
  discoveredMysteries?: string[];
  customWaypoint?: { x: number; y: number; label: string } | null;
  deathsUsed: number;
  extraLivesPurchased: number;
  tutorialStep: number;
  tutorialDismissed: boolean;
  vitals: PlayerVitalsState;
  npcMoods: Record<string, NpcMoodState>;
  npcChatHistory: Record<string, NpcHistoryEntry[]>;
  discoveredWorldNpcs: Array<{
    id: string;
    role: WorldNpcRole;
    name: string;
    islandName: string;
    x: number;
    y: number;
  }>;
  lastDeathCause?: DeathCauseRecord | null;
  recentEventsLog?: WorldEventLogItem[];
  vegaMarried?: boolean;
  marineThreat?: number;
  worldGovDecree?: string;
  devilFruitCurseTimer?: number;
  lastDevilFruitKind?: DevilFruitKind | null;
  lastDevilFruitDropAt?: number;
  haki?: HakiState;
  shipModules?: ShipModulesState;
  ancientWeaponStage?: number;
  ancientWeaponAwakened?: boolean;
  ancientWeaponCd?: number;
  wantedRankTier?: number;
  unlockedSpecialIslands?: string[];
  revolutionaryOps?: {
    liberatedIslands: number;
    activeFrontName: string;
    momentum: number;
    lastSimDay: number;
    commanderTitle: string;
  };
  crossGuildBountyLevel?: number;
  codexEncountersDefeated?: string[];
  factionDirector?: FactionDirectorState;
  revealedNewsIds?: string[];
  hemoDirective?: {
    pressure: number;
    lastDirectiveDay: number;
    targetName: string;
  };
  onePieceWinner?: OnePieceChampionRecord | null;
  shipHoldLevel?: number;
  shipCargo?: Partial<ResourceBag>;
  islandWarehouses?: Record<string, Partial<ResourceBag>>;
  pressMeta?: PressMetaState;
}

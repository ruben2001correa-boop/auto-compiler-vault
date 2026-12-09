import {
  ArrowRight,
  Backpack,
  ChevronDown,
  ChevronUp,
  Compass,
  DoorOpen,
  Droplets,
  EyeOff,
  Flame,
  Hand,
  Leaf,
  LogOut,
  MessageCircle,
  Moon,
  Shield,
  Sprout,
  Store,
  Swords,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountModal } from './components/AccountModal';
import { BootSequenceOverlay } from './components/BootSequenceOverlay';
import { BotInteractionModal } from './components/BotInteractionModal';
import { CreditsModal } from './components/CreditsModal';
import { CrewHud, type CrewStatusTone } from './components/CrewHud';
import { DonationModal, type BrebRewardPayload } from './components/DonationModal';
import { GameOverlay } from './components/GameOverlay';
import { HudBar } from './components/HudBar';
import { InstallAppModal } from './components/InstallAppModal';
import { MiniProfileModal } from './components/MiniProfileModal';
import { MultiplayerModal } from './components/MultiplayerModal';
import { NpcChatModal } from './components/NpcChatModal';
import { NpcMerchantModal, type WorldNpcTradeAction } from './components/NpcMerchantModal';
import { PausedDialogueOverlay } from './components/PausedDialogueOverlay';
import { PerfHudBadge } from './components/PerfHudBadge';
import { SettingsModal } from './components/SettingsModal';
import { SlideDrawer, type TradeAction } from './components/SlideDrawer';
import { TransitionLoadingOverlay } from './components/TransitionLoadingOverlay';
import { TutorialGuideCard } from './components/TutorialGuideCard';
import { VirtualJoystick } from './components/VirtualJoystick';
import { WeaponIcon } from './components/WeaponIcon';

const WorldMapModal = lazy(() =>
  import('./components/WorldMapModal').then((m) => ({ default: m.WorldMapModal }))
);
const DestinyTreeModal = lazy(() =>
  import('./components/DestinyTreeModal').then((m) => ({ default: m.DestinyTreeModal }))
);
const ProfileLeaderboardModal = lazy(() =>
  import('./components/ProfileLeaderboardModal').then((m) => ({
    default: m.ProfileLeaderboardModal,
  }))
);
const HybridBoardModal = lazy(() =>
  import('./components/HybridBoardModal').then((m) => ({ default: m.HybridBoardModal }))
);
const NewspaperModal = lazy(() =>
  import('./components/NewspaperModal').then((m) => ({ default: m.NewspaperModal }))
);
const StoryMissionsModal = lazy(() =>
  import('./components/StoryMissionsModal').then((m) => ({ default: m.StoryMissionsModal }))
);
const StoryDilemmaPopup = lazy(() =>
  import('./components/StoryMissionsModal').then((m) => ({ default: m.StoryDilemmaPopup }))
);
import { useBackStack } from './hooks/useBackStack';
import { useFullscreen } from './hooks/useFullscreen';
import { sfx } from './game/audio';
import { computeHudLayoutPlan } from './game/hudLayout';
import {
  RoomMultiplayerClient,
  type ClaimedRoomIsland,
  type RemotePlayerState,
  type RoomNewsArticle,
  type RoomUiSnapshot,
} from './game/multiplayer';
import {
  HybridAgentCompanyCoordinator,
  createAutoPersistence,
  createHybridBoardRuntime,
  createOnePiceGameAdapter,
  createTitanBridgePortTransport,
  createTitanBridgeServerTransport,
  createTitanExternalPort,
  createTitanServerAdapter,
  detectOptimalDeviceConfig,
  type BoardSnapshot,
  type ExecutionMode,
  type LocalHostRuntimeState,
  type NodeEndpointsTelemetry,
  type OnePiceGameAdapter,
  type ProfileName,
  type RoomAgentCacheStats,
  type RoomAgentCompanyState,
  type RouteDecision,
  type UpsPowerState,
} from './hybrid-board-module';
import {
  createConfiguredTitanBridgeClient,
  getTitanLinkUiStatus,
  probeAndSyncTitanBridge,
  resolveTitanBridgeUrl,
  syncTitanBridgeClientProfile,
  tryDelegateNpcDialogueToTitan,
  type TitanLinkUiStatus,
} from './client/titanBridgeClient';
import {
  isKnownServerReachable,
  probeServerHealth,
  readJsonSafe,
  resolveApiUrl,
} from './game/netUtils';
import {
  ProximityVoiceManager,
  createEmptyProximityVoiceSnapshot,
  type ProximityVoiceSnapshot,
} from './game/proximityVoice';
import { getCachedDistanceTierInfo, safeSubsystemRun } from './game/runtimeCache';
import { computeProyectoNDna } from './game/proyectoNDna';
import {
  IslandEcologyDirector,
  computeProgressiveMonsterGate,
  isMonsterAllowedByGate,
  isProceduralIslandMonsterKind,
} from './game/islandEcology';
import {
  INITIAL_LOADING_TRANSITION,
  waitDoubleAnimationFrame,
  type LoadingTransitionKind,
  type LoadingTransitionState,
} from './game/loadingTransition';
import { renderActiveInstance } from './game/instanceRenderer';
import {
  buildInteriorInstance,
  buildZoneInstance,
  canStructureOpenInterior,
  classifyIslandZoneKind,
  findNearestInstanceInteractTarget,
  getZoneKindDisplayLabel,
  resolveInstanceCollisions,
  stepInstanceNpcs,
  type ActiveZoneInstance,
  type InstanceNpcEntity,
  type InstanceStation,
  type InteriorInstanceKind,
} from './game/zoneInstances';
import {
  AOE_AGES_CATALOG,
  AOE_BUILDINGS_CATALOG,
  AOE_TECHS_CATALOG,
  DAY_CYCLE_SECONDS,
  DEFAULT_CHUNK_RENDER_RADIUS,
  DEFAULT_GAME_SETTINGS,
  HAKI_UNLOCK_REQ,
  MAX_CHUNK_RENDER_RADIUS,
  MIN_CHUNK_RENDER_RADIUS,
  NUCLEAR_SHIELD_COST,
  WARSHIP_PASSIVES_CATALOG,
  ANCIENT_WEAPON_AWAKEN_COST,
  SHIP_MODULES_CATALOG,
  buildDeathCauseRecord,
  canAfford,
  canAwakenAncientWeapon,
  canFireNuclearWeapon,
  canUnlockDestinyNode,
  clearSavedState,
  computeEffectiveMaxHp,
  computeEffectiveMaxStamina,
  computeMeleeMultiplier,
  computePlayerBounty,
  computeRaftMaxHp,
  computeRaftSpeed,
  computeRangedMultiplier,
  computeSurvivalScore,
  createInitialHakiState,
  createInitialShipModules,
  getActiveSaveRoomId,
  getCrewUpgradeCost,
  getDifficultyModifiers,
  getHakiBonuses,
  getHakiUpgradeCost,
  getIslandCorralLimit,
  getMaxRelicSlots,
  getNextShipModuleRarity,
  getPopulationStats,
  getRaftCorralLimit,
  getRaftHalfSize,
  getRaftPartUpgradeCost,
  getRelicTotals,
  getRemainingLives,
  getShipModuleBonusTotals,
  getSurvivorLevel,
  hasDestiny,
  hasSavedProgress,
  hasWarshipPassive,
  initFreshRoomState,
  initState,
  loadState,
  loadStateWithRecovery,
  logWorldEvent,
  mergeLoadedState,
  sanitizeRoomSaveId,
  saveDonorUnlocked,
  saveProfile,
  saveState,
  setActiveSaveRoomId,
  spendResources,
} from './game/constants';
import {
  computeSoftCappedDefenseReduction,
  computeSoftCappedRegen,
  getBalanceDirectorEnemyScaling,
  resolveDropBudget,
} from './game/balanceDirector';
import { t } from './game/i18n';
import { useGamepad } from './game/useGamepad';
import {
  areFactionsHostile,
  computePirateHumanAi,
  computeSeaMonsterAi,
  computeWildlifeMonsterAi,
  evaluateCrewHumanAi,
  evaluateEnemyAwareness,
  findHostileFactionEnemyTarget,
  getEnemyFaction,
  getEnemyObservationRadius,
  resolveIslandFactionAccessForEnemy,
} from './game/entityAi';
import {
  MOOD_META,
  applyDrinkWater,
  applyEatStewToVitals,
  applyEatVegToVitals,
  applySleepToVitals,
  computeVitalPerformanceModifiers,
  registerCombatActionIntensity,
  registerCombatVictoryMood,
  registerPlayerDamageMood,
  tickPlayerNeeds,
  tryAutoConsumeVitals,
} from './game/needsAndPsychology';
import {
  advanceNpcConversationAfterReply,
  appendNpcChatHistory,
  applyExternalAiNpcPayload,
  buildNpcDialogueRequestPayload,
  chooseNpcDialogueOption,
  generateLocalAiFallbackTurn,
  getNpcMoodState,
  getRichNpcAmbientDialogue,
  requestAiAmbientBanter,
  requestAiDeathRoast,
  requestAiNpcTurn,
  shiftWorldNpcMoods,
  startNpcConversation,
  type NpcConversationSession,
  type PausedDialogueLine,
  type WorldDialogueContext,
} from './game/npcConversations';
import { getPlayerSituationalThought } from './game/playerMonologues';
import { STORY_MISSIONS_CATALOG, STORY_MISSION_MAP } from './game/storyMissions';
import {
  ACHIEVEMENTS_CATALOG,
  BANDIT_COMIC_LINES,
  COMIC_EVENT_LINES,
  DESTINY_MAP,
  DESTINY_MODIFIERS,
  OLD_WORLD_FACTS,
  SURVIVORS_CATALOG,
} from './game/destinyTree';
import {
  RELIC_MAP,
  getRelicRankColor,
  getSecondRelicSlotRequirementStatus,
  rollOldWorldRelic,
} from './game/relics';
import { isPointInsideMinimap } from './game/renderOverlays';
import { renderTopDownWorld } from './game/renderer';
import {
  ANIMAL_RANCH_INFO,
  CHILD_NAMES,
  CHILD_QUOTES,
  CHILD_TRAITS,
  CLAN_PERKS_CATALOG,
  CROPS_CATALOG,
  KINGDOMS_CATALOG,
  ROMANCE_CANDIDATES,
  TECH_PIECES_CATALOG,
  TITLE_MAP,
  WORLD_GOV_DECREES,
  getMarineWantedLevel,
  getShipClassName,
  simulateBackgroundWorldFactions,
} from './game/socialAndKingdoms';
import {
  buildOfflinePressEdition,
  computeFactionReputations,
  fetchHybridPressEdition,
  getAdjustedTradeGoldCost,
} from './game/pressEngine';
import { AntennaAlertDirector } from './game/antennaAlertSystem';
import {
  advanceAllianceContracts,
  buildPirateBotLeaderboardEntries,
  getActiveRoleLabelByRank,
  maybeCensorSensitiveArticle,
  registerSafeZoneDisturbance,
  resolvePlayerAllianceOffer,
  revealBlackMarketArticle,
  stepNonOmniscientFactionDirector,
} from './game/factionDirector';
import {
  applyClanBastionUpgrade,
  applyClanFleetUpkeep,
  canAwakenHakiWithGates,
  getHakiBranchGateStatus,
  getRaftPartGateStatus,
  getShipModuleGateStatus,
  getWeaponGateStatus,
} from './game/progressionGates';
import { WorldBotShipsManager, buildBotDialogueLine } from './game/worldBotShips';
import { stepCrewCampfireStories } from './game/crewCampfireStories';
import {
  applyRoomClanSnapshotToPlayerState,
  breakBotAlliance,
  breakKingdomAlliance,
  breakRivalClanAlliance,
  damageEnemyBotStructure,
  isBotStructureFriendly,
  joinRivalNpcClan,
  leaveAnyClan,
} from './game/clanDiplomacy';
import {
  equipBestGatheringToolIfNeeded,
  evaluateGatheringHit,
  isProperToolForNode,
} from './game/gatheringRules';
import { evaluateOnePieceEndgame } from './game/onePieceEndgame';
import {
  GATHER_POP_COOLDOWN_MS,
  GATHER_WARN_COOLDOWN_MS,
  createComicPaceState,
  createToastQueueController,
  enqueueComicWithPace,
  resetComicPaceState,
  stabilizeInteractTransition,
  stepComicPaceQueue,
  type ComicPaceState,
  type StabilizedInteractState,
  type ToastQueueController,
} from './game/hudPaceQueue';
import { pollContextualLazyHint, resetOnboardingHintsCache } from './game/onboardingGuide';
import {
  LightweightPerfTracker,
  getAdaptivePerfProfile,
  getCappedCanvasDpr,
  type AdaptivePerfProfile,
  type PerfSnapshot,
} from './game/perfDiagnostics';
import { CombatWorkerCoordinator } from './game/combatWorkerClient';
import {
  collectHarvestedResourceWithOverflow,
  depositSurplusToStorage,
  moveResourceToStorage,
  upgradeShipHoldState,
  withdrawResourceFromStorage,
} from './game/warehouseSystem';
import { RoomTeamAgent } from './game/roomTeamAgent';
import {
  RoomWorldSyncCoordinator,
  buildAnimalSyncSnapshot,
  isLocalAuthorityForAnimal,
} from './game/roomWorldSync';
import {
  RoomEnemiesCoordinator,
  buildEnemySyncSnapshot,
  isLocalAuthorityForEnemy,
  isLocalRandomSpawnOwner,
  makeDynamicEnemySyncId,
  makeIslandEnemySyncId,
} from './game/roomEnemiesSync';
import {
  applyPvpChestLoot,
  buildPvpHitBurst,
  createPvpChestDropPayload,
  separateIntersectingVessels,
} from './game/combatAndVesselPhysics';
import {
  applyDailyStructureIncome,
  buildIslandCompoundWalls,
  isCompoundGatePassable,
  resolveCompoundWallCollision,
  resolveSolidStructureCollision,
  stepHostileStructureDefenses,
} from './game/structureSimulation';
import { evaluateHemoNetwork } from './game/hemoNetwork';
import type {
  AnimalEntity,
  AntennaAlertSnapshot,
  ComicBubble,
  CompoundWallSegment,
  CropKind,
  DevilFruitKind,
  DifficultyLevel,
  DrawerTab,
  EnemyEntity,
  EnemyKind,
  ExplosionFx,
  FloatingDrop,
  FloatingPopup,
  GameMode,
  GameSettings,
  IntroCutsceneState,
  IslandEntity,
  IslandNode,
  IslandStructure,
  IslandUnit,
  LeaderboardEntry,
  MissionGoalType,
  NewsArticle,
  NpcLiveVisualState,
  PersistentState,
  PlayerEntity,
  ProjectileEntity,
  RaftEntity,
  RandomEventKind,
  RandomEventState,
  Rarity,
  RescueBoatEntity,
  ResourceBag,
  ResourceKey,
  RoomAnimalSyncRecord,
  RoomEnemySyncRecord,
  RoomWorldClockPayload,
  ShipModuleSlot,
  SlashFx,
  SplashFx,
  StoryMissionId,
  SurvivorId,
  WarEventState,
  WeaponDef,
  WeatherType,
  WorldNpcEntity,
} from './game/types';
import {
  RARE_ISLAND_WEAPONS,
  WEAPON_MAP,
  computeWeaponArmorMitigation,
  getEffectiveWeaponBaseDamage,
  getRarityColor,
  getWeaponUnlockStatus,
  isNpcForgedRarity,
  rollWeaponFragmentDrop,
} from './game/weapons';
import {
  CHUNK_SIZE,
  MYSTERY_MAP,
  WORLD_MYSTERIES_CATALOG,
  createSpecialStoryIsland,
  findClearOceanCoordinates,
  generateChunkIsland,
  generateIslandWorldNpcs,
  getChunkCoords,
  getDistanceTierInfo,
  getIslandFactionControl,
  getIslandRadiusAtAngle,
  getPirateRankInfo,
  getStarterBargeWorldNpc,
  getStarterDawnforgeGatePos,
  isCursedFogOceanAt,
  isDangerousOceanAt,
  isPointInSafeZoneIsland,
  pointInIsland,
  resolveIslandBoundary,
  resolveRaftBoatCollision,
} from './game/worldGen';

let eid = 1;
const EMPTY_REMOTE_PLAYERS: RemotePlayerState[] = [];
const EMPTY_CLAIMED_ISLANDS: ClaimedRoomIsland[] = [];
const EMPTY_SHARED_EVENTS: ReturnType<RoomMultiplayerClient['getSharedEventsForRender']> = [];
const EMPTY_FARM_PLOTS: PersistentState['farmPlots'] = [];
const ADMIRAL_SHOT_OFFSETS = [-0.17, 0, 0.17] as const;
const ADMIRAL_SHOT_COLORS = ['#38bdf8', '#f97316', '#fde047'] as const;
const FLEET_ADMIRAL_OFFSETS = [-0.22, -0.07, 0.07, 0.22] as const;
const VICE_ADMIRAL_OFFSETS = [-0.08, 0.08] as const;
const STEAL_RESOURCE_OPTIONS: ResourceKey[] = ['mad', 'cht', 'oro'];
const MINER_VILLAGER_POOL: ResourceKey[] = ['hie', 'car', 'cht'];
const FOREST_VILLAGER_POOL: ResourceKey[] = ['mad', 'cht', 'veg'];

const CROP_BY_ID = new Map(CROPS_CATALOG.map((c) => [c.id, c]));
const SURVIVOR_BY_ID = new Map(SURVIVORS_CATALOG.map((s) => [s.id, s]));

const selectClosestTargetsSq = (
  enemies: EnemyEntity[],
  originX: number,
  originY: number,
  maxDist: number,
  limit: number
): EnemyEntity[] => {
  const maxDistSq = maxDist * maxDist;
  const picked: EnemyEntity[] = [];
  const pickedDistSq: number[] = [];
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.isLeviathan || e.hp <= 0) continue;
    const dx = e.x - originX;
    const dy = e.y - originY;
    const d2 = dx * dx + dy * dy;
    if (d2 > maxDistSq) continue;
    let insertAt = picked.length;
    for (let k = 0; k < picked.length; k++) {
      if (d2 < pickedDistSq[k]) {
        insertAt = k;
        break;
      }
    }
    if (insertAt < limit) {
      picked.splice(insertAt, 0, e);
      pickedDistSq.splice(insertAt, 0, d2);
      if (picked.length > limit) {
        picked.pop();
        pickedDistSq.pop();
      }
    }
  }
  return picked;
};

const PIRATE_HUNT_DIALOGUES: string[] = [
  '¡Velas negras a estribor! ¡Caza de Piratas en marcha, a las armas!',
  '¡Corsarios a la vista! Quien hunda al último se queda con su oro.',
  '¡Estos piratas buscan pleito, Capitán! Vamos por sus recompensas.',
  '¡Cañones listos! Tres barcos corsarios acaban de cruzar nuestra estela.',
  '¡Atención cubierta! ¡Caza de Piratas: no dejen escapar ni a un grumete!',
];

const FISH_FRENZY_DIALOGUES: string[] = [
  '¡El mar está hirviendo de cardúmenes! ¡Pesca a Torrentes, saquen las redes!',
  '¡Miren esos saltos en el agua! ¡Hay pesca a torrentes por toda la proa!',
  '¡Lluvia de peces plateados! Atrapen todos los que puedan antes que se hundan.',
  '¡Cardumen gigante bajo la quilla! ¡Hoy cenamos banquete de mar!',
  '¡Aguas llenas de vida! ¡Rápido, Capitán, recojamos esta pesca a torrentes!',
];

const GUERRILLA_DIALOGUES: string[] = [
  '¡Emboscada mixta! ¡Piratas y bestias atacan juntos desde la bruma!',
  '¡Todos a sus puestos! ¡Guerra de guerrillas por babor y estribor!',
  '¡Cuidado con el agua y la cubierta, vienen corsarios y monstruos!',
];

const SALVAGE_DIALOGUES: string[] = [
  '¡Corriente de suministros! ¡Cajas y chatarra flotando directo hacia nosotros!',
  '¡Un naufragio antiguo soltó su carga! ¡A recoger madera, hierro y piezas!',
  '¡Marea generosa a la vista! ¡Atrapemos los cajones antes que deriven!',
];

export default function App() {
  const [hasSave, setHasSave] = useState<boolean>(() => hasSavedProgress());
  const [mode, setMode] = useState<GameMode>('TITLE_MENU');
  const [bootSequenceDone, setBootSequenceDone] = useState<boolean>(false);
  const bootSequenceDoneRef = useRef<boolean>(false);
  bootSequenceDoneRef.current = bootSequenceDone;
  const handleBootComplete = useCallback(() => {
    setBootSequenceDone(true);
  }, []);
  const [uiState, setUiState] = useState<PersistentState>(() => loadState());
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('arsenal');
  const [hudPanelOpen, setHudPanelOpen] = useState<boolean>(false);
  const [hotbarExpanded, setHotbarExpanded] = useState<boolean>(false);
  const [consumablesCollapsed, setConsumablesCollapsed] = useState<boolean>(false);
  const [viewport, setViewport] = useState<{
    width: number;
    height: number;
    orientation: 'portrait' | 'landscape';
  }>(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const h = typeof window !== 'undefined' ? window.innerHeight : 768;
    return {
      width: w,
      height: h,
      orientation: w >= h ? 'landscape' : 'portrait',
    };
  });
  const rightClusterRef = useRef<HTMLDivElement | null>(null);
  const [rightClusterSize, setRightClusterSize] = useState<{ width: number; height: number }>({
    width: 240,
    height: 82,
  });
  const [destinyModalOpen, setDestinyModalOpen] = useState<boolean>(false);
  const [newspaperOpen, setNewspaperOpen] = useState<boolean>(false);
  const [newsAiLoading, setNewsAiLoading] = useState<boolean>(false);
  const [newsAiError, setNewsAiError] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState<boolean>(false);
  const [miniProfileOpen, setMiniProfileOpen] = useState<boolean>(false);
  const [donationOpen, setDonationOpen] = useState<boolean>(false);
  const [donationPurpose, setDonationPurpose] = useState<'donation' | 'extra_life'>('donation');
  const [creditsOpen, setCreditsOpen] = useState<boolean>(false);
  const [installOpen, setInstallOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [accountOpen, setAccountOpen] = useState<boolean>(false);
  const [storyOpen, setStoryOpen] = useState<boolean>(false);
  const [worldMapOpen, setWorldMapOpen] = useState<boolean>(false);
  const [multiplayerOpen, setMultiplayerOpen] = useState<boolean>(false);
  const [hybridBoardOpen, setHybridBoardOpen] = useState<boolean>(false);
  const hybridBoardOpenRef = useRef<boolean>(false);
  hybridBoardOpenRef.current = hybridBoardOpen;
  const deviceRecommendation = useMemo(() => detectOptimalDeviceConfig(), []);
  const [hybridProfileName, setHybridProfileName] = useState<ProfileName>(
    () => deviceRecommendation.defaults.profileName
  );
  const hybridProfileNameRef = useRef<ProfileName>(hybridProfileName);
  hybridProfileNameRef.current = hybridProfileName;
  const [hybridTurboMode, setHybridTurboMode] = useState<boolean>(false);
  const hybridTurboModeRef = useRef<boolean>(false);
  hybridTurboModeRef.current = hybridTurboMode;
  const [hybridAutoAdaptEnabled, setHybridAutoAdaptEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('onepice_hybrid_autoadapt') !== 'false';
    } catch {
      return true;
    }
  });
  const hybridAutoAdaptRef = useRef<boolean>(hybridAutoAdaptEnabled);
  hybridAutoAdaptRef.current = hybridAutoAdaptEnabled;
  const simTickCounterRef = useRef<number>(0);
  const applyCanvasQualityDprRef = useRef<(useCachedRect?: boolean) => void>(() => {});
  const lastCanvasApplyRef = useRef<{
    backingW: number;
    backingH: number;
    dpr: number;
    w: number;
    h: number;
  }>({ backingW: 0, backingH: 0, dpr: 0, w: 0, h: 0 });
  const sectorCacheMirrorRef = useRef<{
    chunkKey: string;
    updatedTick: number;
    nearbyIslands: IslandEntity[];
  } | null>(null);
  const islandIndexRef = useRef<{
    arrRef: IslandEntity[];
    len: number;
    firstId: string;
    lastId: string;
    byId: Map<string, IslandEntity>;
    byChunk: Map<string, IslandEntity[]>;
  } | null>(null);
  const logPoseCacheRef = useRef<{
    target: { x: number; y: number; name: string } | null;
    targetId: string | null;
    updatedTick: number;
    x: number;
    y: number;
    islLen: number;
    discLen: number;
  } | null>(null);
  const treeRegenAccRef = useRef<number>(0);
  const titanAutosaveTickRef = useRef<number>(0);
  const [hybridLanOnline, setHybridLanOnline] = useState<boolean>(
    () => deviceRecommendation.defaults.lanOnline
  );
  const [hybridCloudOnline, setHybridCloudOnline] = useState<boolean>(
    () => deviceRecommendation.defaults.cloudOnline
  );
  const [hybridUpsState, setHybridUpsState] = useState<UpsPowerState>(
    () => deviceRecommendation.defaults.upsState
  );
  const [hybridCpuLoadPct, setHybridCpuLoadPct] = useState<number>(
    () => deviceRecommendation.defaults.cpuLoadPct
  );
  const [hybridCpuTempC, setHybridCpuTempC] = useState<number>(
    () => deviceRecommendation.defaults.cpuTempC
  );
  const [hybridLanUtilPct, setHybridLanUtilPct] = useState<number>(
    () => deviceRecommendation.defaults.lanUtilPct
  );
  const [hybridLastDecision, setHybridLastDecision] = useState<RouteDecision | null>(null);
  const [hybridLastOutput, setHybridLastOutput] = useState<string>(
    () =>
      `Configuración óptima detectada (${deviceRecommendation.deviceLabel}): ${deviceRecommendation.recommendedProfile}.`
  );
  const [hybridSnapshot, setHybridSnapshot] = useState<BoardSnapshot | null>(null);
  const [hybridPendingSync, setHybridPendingSync] = useState<number>(0);
  const titanLastSyncAtRef = useRef<number | null>(null);
  const [titanSyncing, setTitanSyncing] = useState<boolean>(false);
  const [titanLinkStatus, setTitanLinkStatus] = useState<TitanLinkUiStatus>(() => ({
    configured: Boolean(resolveTitanBridgeUrl()),
    connected: false,
    statusLabel: 'Local / Sin enlace',
    nodeId: null,
    latencyMs: null,
    route: 'offline',
    endpointHost: null,
    lastSyncAtMs: null,
    lastError: null,
  }));
  const [roomUi, setRoomUi] = useState<RoomUiSnapshot>({
    mode: 'single',
    status: 'offline',
    roomId: null,
    roomName: null,
    roomSeed: null,
    latencyMs: null,
    players: [],
    messages: [],
    sharedEvents: [],
    clans: [],
    claimedIslands: [],
    newspaper: null,
    lastError: null,
  });
  const [voiceUi, setVoiceUi] = useState<ProximityVoiceSnapshot>(() =>
    createEmptyProximityVoiceSnapshot()
  );
  const multiplayerClientRef = useRef<RoomMultiplayerClient | null>(null);
  const proximityVoiceRef = useRef<ProximityVoiceManager | null>(null);
  const antennaDirectorRef = useRef<AntennaAlertDirector>(new AntennaAlertDirector());
  const roomTeamAgentRef = useRef<RoomTeamAgent>(new RoomTeamAgent());
  const activeWorldSeedRef = useRef<number>(0);
  const roomEnemiesCoordRef = useRef<RoomEnemiesCoordinator>(new RoomEnemiesCoordinator());
  const lastRoomEnemySyncCheckAtRef = useRef<number>(0);
  const roomWorldSyncRef = useRef<RoomWorldSyncCoordinator>(new RoomWorldSyncCoordinator());
  const lastRoomAnimalSyncCheckAtRef = useRef<number>(0);
  const pendingAnimalCaptureIdsRef = useRef<Set<string>>(new Set());
  const islandEcologyRef = useRef<IslandEcologyDirector>(new IslandEcologyDirector());
  const wallNearbyIslandsScratchRef = useRef<IslandEntity[]>([]);
  const raftNearbyIslandsScratchRef = useRef<IslandEntity[]>([]);
  const enemyNearbyIslandsScratchRef = useRef<IslandEntity[]>([]);
  const projNearbyIslandsScratchRef = useRef<IslandEntity[]>([]);
  const friendlySafeDomesRef = useRef<IslandStructure[]>([]);
  const enemiesByIdScratchRef = useRef<Map<number, EnemyEntity>>(new Map());
  const visuallySpottedIslandsRef = useRef<Set<string>>(new Set());
  const ecologyDtAccRef = useRef<number>(0);
  const hostileDefDtAccRef = useRef<number>(0);
  const botShipsDtAccRef = useRef<number>(0);
  const adaptiveProfileRef = useRef<AdaptivePerfProfile>(getAdaptivePerfProfile(0, true));
  const lastPeriodicUiSigRef = useRef<{
    hp: number;
    maxHp: number;
    st: number;
    maxSt: number;
    raftHp: number;
    raftMaxHp: number;
    raftDamaged: boolean;
    dayCount: number;
    xp: number;
    level: number;
    fame: number;
    thirst: number;
    hunger: number;
    sleepiness: number;
    fatigue: number;
    mentalHealth: number;
    mood: string;
    situationalState: string;
    radiation: number;
    jammedSec: number;
    curseSec: number;
    stealthSec: number;
    mad: number;
    veg: number;
    agu: number;
    gui: number;
    pez: number;
    hie: number;
    oro: number;
    cht: number;
    tec: number;
    car: number;
    tit: number;
    repelente: number;
    hamaca: number;
    warActive: boolean;
    warRemaining: number;
    reActive: boolean;
    reSec: number;
    unreadNews: boolean;
    tutorialStep: number;
    tutorialDismissed: boolean;
    islandsVisited: number;
    structsLen: number;
    survivorsLen: number;
    equippedItemId: string;
    equippedSlot: number;
    distanceTier: number;
  } | null>(null);
  const farmPlotsByIslandRef = useRef<Map<string, PersistentState['farmPlots']>>(new Map());
  const farmersByIslandScratchRef = useRef<Map<string, number>>(new Map());
  const renewableNodesScratchRef = useRef<IslandNode[]>([]);
  const strandedNpcsScratchRef = useRef<WorldNpcEntity[]>([]);
  const lastGovAgentsCountRef = useRef<number>(0);
  const worldBotShipsRef = useRef<WorldBotShipsManager>(new WorldBotShipsManager());
  const syncedRoomClockIdRef = useRef<string | null>(null);
  const agentCompanyRef = useRef<HybridAgentCompanyCoordinator>(
    new HybridAgentCompanyCoordinator('local_captain', 'Capitán Local', 240)
  );
  const [agentCompanyUi, setAgentCompanyUi] = useState<RoomAgentCompanyState>(() =>
    agentCompanyRef.current.getCompanyState()
  );
  const [agentCacheStatsUi, setAgentCacheStatsUi] = useState<RoomAgentCacheStats>(() =>
    agentCompanyRef.current.getCacheStats()
  );
  const lastBgAiCacheAtRef = useRef<number>(0);
  const gameAdapterRef = useRef<OnePiceGameAdapter | null>(null);
  const combatWorkerRef = useRef<CombatWorkerCoordinator | null>(null);
  const perfTrackerRef = useRef<LightweightPerfTracker>(new LightweightPerfTracker());
  const [perfSnapshot, setPerfSnapshot] = useState<PerfSnapshot | null>(null);
  const lastAntennaActiveRef = useRef<boolean>(false);
  const [antennaAlert, setAntennaAlert] = useState<AntennaAlertSnapshot>({
    active: false,
    islandId: null,
    islandName: '',
    antennaX: 0,
    antennaY: 0,
    countdownRemaining: 0,
    countdownTotal: 4,
    exposureScore: 0,
    sourceLabel: '',
    triggeredByHacker: false,
  });
  const pendingRoomHqReclaimRef = useRef<boolean>(false);
  const lastPvpAttackerRef = useRef<{ id: string; name: string } | null>(null);
  const lastFogToastRef = useRef<number>(0);
  const lastGatherWarnAtRef = useRef<number>(0);
  const lastGatherPopAtRef = useRef<number>(0);
  const lastEmptyInteractToastAtRef = useRef<number>(0);
  const interactStableRef = useRef<StabilizedInteractState>({
    kind: 'none',
    label: 'Interactuar',
    active: false,
    lastChangedAt: 0,
  });
  const comicPaceRef = useRef<ComicPaceState>(createComicPaceState());
  const toastQueueRef = useRef<ToastQueueController | null>(null);
  const roomCallbacksRef = useRef<{
    switchActiveSaveContext: (roomId: string | null) => void;
    buildRoomPlayerSnapshot: () => ReturnType<typeof Object> | any;
    triggerPlayerDeath: (
      causeKey:
        | 'radiation'
        | 'needs'
        | 'animal'
        | 'leviathan'
        | 'pirate'
        | 'enemy'
        | 'projectile'
        | 'unknown',
      attackerName?: string
    ) => void;
    emitBarrierBlockFeedback: (x: number, y: number) => void;
    showToast: (msg: string) => void;
    pushPop: (x: number, y: number, text: string, color?: string) => void;
    syncUi: () => void;
    ensureChunksAround: (wx: number, wy: number) => void;
    spawnEnemyNear: (
      kind: EnemyKind,
      spawnX?: number,
      spawnY?: number,
      storyMissionId?: StoryMissionId,
      rankMult?: number,
      territoryOpts?: {
        homeX?: number;
        homeY?: number;
        homeIslandId?: string;
        dnaBiome?: string;
        territoryRadius?: number;
        noTerritory?: boolean;
        syncId?: string;
        forceLocal?: boolean;
        skipPush?: boolean;
      }
    ) => EnemyEntity | null;
    advanceMissionGoal: (
      goalTypes: MissionGoalType[],
      delta?: number,
      atX?: number,
      atY?: number,
      storyEnemyId?: StoryMissionId | null
    ) => boolean;
    grantXpAndFame: (xp: number, fame: number) => void;
    applyFloatingDropReward: (d: FloatingDrop) => void;
    awardDefeatedAnimalLoot: (a: AnimalEntity) => void;
    finalizeCapturedAnimal: (a: AnimalEntity) => boolean;
    applyRoomWorldClock?: (clock: RoomWorldClockPayload) => void;
    advanceLoadingTransition?: (
      seq: number,
      phase: LoadingTransitionState['phase'],
      progress: number,
      subtitle?: string
    ) => void;
    finishLoadingTransition?: (seq: number) => void;
  } | null>(null);
  const [pendingDilemmaId, setPendingDilemmaId] = useState<StoryMissionId | null>(null);
  const [npcChatSession, setNpcChatSession] = useState<NpcConversationSession | null>(null);
  const npcChatSessionRef = useRef<NpcConversationSession | null>(null);
  const updateNpcChatSession = useCallback(
    (
      updater:
        | NpcConversationSession
        | null
        | ((prev: NpcConversationSession | null) => NpcConversationSession | null)
    ): NpcConversationSession | null => {
      const next =
        typeof updater === 'function' ? updater(npcChatSessionRef.current) : updater;
      npcChatSessionRef.current = next;
      setNpcChatSession(next);
      return next;
    },
    []
  );
  const [activeMerchantNpc, setActiveMerchantNpc] = useState<WorldNpcEntity | null>(null);
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [botDialogueText, setBotDialogueText] = useState<string>('');
  const [nearbyWorldNpc, setNearbyWorldNpc] = useState<WorldNpcEntity | null>(null);
  const [dialogueQueue, setDialogueQueue] = useState<PausedDialogueLine[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const leaderboardRef = useRef<LeaderboardEntry[]>([]);
  leaderboardRef.current = leaderboard;
  const [leaderboardLoading, setLeaderboardLoading] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine || isKnownServerReachable() : true
  );
  const isOnlineRef = useRef<boolean>(isOnline);
  isOnlineRef.current = isOnline;
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [pendingSync, setPendingSync] = useState<boolean>(() => {
    try {
      return localStorage.getItem('marea_mutante_pending_sync') === '1';
    } catch {
      return false;
    }
  });
  const aiBanterQueueRef = useRef<Array<{ speaker: string; text: string }>>([]);
  const [locationLabel, setLocationLabel] = useState<string>('Sobre Navío');
  const [currentIslandId, setCurrentIslandId] = useState<string | null>(null);
  const [currentIslandName, setCurrentIslandName] = useState<string | null>(null);
  const [nearbyVillage, setNearbyVillage] = useState<IslandNode | null>(null);
  const [nearbyEnterableVillage, setNearbyEnterableVillage] = useState<IslandEntity | null>(null);
  const [nearbyAnimal, setNearbyAnimal] = useState<AnimalEntity | null>(null);
  const [capturePulse, setCapturePulse] = useState<boolean>(false);
  const captureAnimUntilRef = useRef<number>(0);
  const [dangerousWater, setDangerousWater] = useState<boolean>(false);
  const [inShelter, setInShelter] = useState<boolean>(false);
  const [interactHint, setInteractHint] = useState<{ label: string; active: boolean }>({
    label: 'Interactuar',
    active: false,
  });

  const [loadingTransition, setLoadingTransition] = useState<LoadingTransitionState>(
    INITIAL_LOADING_TRANSITION
  );
  const loadingTransitionRef = useRef<LoadingTransitionState>(INITIAL_LOADING_TRANSITION);
  loadingTransitionRef.current = loadingTransition;
  const transitionSeqRef = useRef<number>(0);
  const transitionTimeoutRef = useRef<number | null>(null);
  const pendingRoomJoinTransitionRef = useRef<{ seq: number; roomId: string } | null>(null);

  const activeInstanceRef = useRef<ActiveZoneInstance | null>(null);
  const [activeInstanceUi, setActiveInstanceUi] = useState<{
    instanceId: string;
    title: string;
    subtitle: string;
    layer: 'zone' | 'interior';
    spaceKind: string;
    isZoneReturn: boolean;
  } | null>(null);
  const stationCooldownsRef = useRef<Map<string, number>>(new Map());

  const gamepad = useGamepad();
  const gamepadPollRef = useRef(gamepad.pollSnapshot);
  gamepadPollRef.current = gamepad.pollSnapshot;
  const fullscreen = useFullscreen(uiState.settings?.orientationPref || 'auto');

  useBackStack([
    { id: 'paused', open: mode === 'PAUSED', onClose: () => setMode('PLAYING') },
    { id: 'drawer', open: drawerOpen, onClose: () => setDrawerOpen(false) },
    { id: 'destiny', open: destinyModalOpen, onClose: () => setDestinyModalOpen(false) },
    { id: 'newspaper', open: newspaperOpen, onClose: () => setNewspaperOpen(false) },
    { id: 'profile', open: profileOpen, onClose: () => setProfileOpen(false) },
    { id: 'mini_profile', open: miniProfileOpen, onClose: () => setMiniProfileOpen(false) },
    { id: 'donation', open: donationOpen, onClose: () => setDonationOpen(false) },
    { id: 'credits', open: creditsOpen, onClose: () => setCreditsOpen(false) },
    { id: 'install', open: installOpen, onClose: () => setInstallOpen(false) },
    { id: 'story', open: storyOpen, onClose: () => setStoryOpen(false) },
    { id: 'settings', open: settingsOpen, onClose: () => setSettingsOpen(false) },
    { id: 'account', open: accountOpen, onClose: () => setAccountOpen(false) },
    { id: 'worldmap', open: worldMapOpen, onClose: () => setWorldMapOpen(false) },
    { id: 'multiplayer', open: multiplayerOpen, onClose: () => setMultiplayerOpen(false) },
    { id: 'hybrid_board', open: hybridBoardOpen, onClose: () => setHybridBoardOpen(false) },
    { id: 'merchant', open: Boolean(activeMerchantNpc), onClose: () => setActiveMerchantNpc(null) },
    { id: 'bot_modal', open: Boolean(selectedBotId), onClose: () => setSelectedBotId(null) },
    { id: 'npc_chat', open: Boolean(npcChatSession), onClose: () => updateNpcChatSession(null) },
    { id: 'dilemma', open: Boolean(pendingDilemmaId), onClose: () => setPendingDilemmaId(null) },
    { id: 'hotbar', open: hotbarExpanded, onClose: () => setHotbarExpanded(false) },
  ]);
  const [crewStatuses, setCrewStatuses] = useState<
    Partial<Record<SurvivorId, { label: string; tone: CrewStatusTone }>>
  >({});
  const [weather, setWeather] = useState<WeatherType>('despejado');
  const [toast, setToast] = useState<string | null>(null);
  const [warState, setWarState] = useState<WarEventState>({
    active: false,
    title: '',
    wave: 0,
    remaining: 0,
    total: 0,
    cooldown: 110,
    targetKingdomId: null,
    targetClanId: null,
    isIslandWar: false,
  });
  const [randomEventState, setRandomEventState] = useState<RandomEventState>({
    active: false,
    kind: null,
    title: '',
    timer: 0,
    targetCount: 0,
    progress: 0,
  });

  const [introUi, setIntroUi] = useState<IntroCutsceneState>({
    active: false,
    phase: 'adrift',
    elapsed: 0,
    phaseElapsed: 0,
    captionTitle: '',
    captionText: '',
  });
  const introRef = useRef<IntroCutsceneState>({
    active: false,
    phase: 'adrift',
    elapsed: 0,
    phaseElapsed: 0,
    captionTitle: '',
    captionText: '',
  });
  const introCueRef = useRef<{
    spotBubble: boolean;
    swimSplashT: number;
    vegaLine1: boolean;
    vegaLine2: boolean;
  }>({
    spotBubble: false,
    swimSplashT: 0,
    vegaLine1: false,
    vegaLine2: false,
  });

  const uiOverlayOpen =
    mode === 'PLAYING' &&
    (drawerOpen ||
      hudPanelOpen ||
      hotbarExpanded ||
      destinyModalOpen ||
      newspaperOpen ||
      profileOpen ||
      miniProfileOpen ||
      donationOpen ||
      creditsOpen ||
      installOpen ||
      settingsOpen ||
      accountOpen ||
      storyOpen ||
      worldMapOpen ||
      multiplayerOpen ||
      hybridBoardOpen ||
      Boolean(pendingDilemmaId) ||
      Boolean(npcChatSession) ||
      Boolean(activeMerchantNpc) ||
      Boolean(selectedBotId) ||
      loadingTransition.active ||
      dialogueQueue.length > 0);
  const uiOverlayOpenRef = useRef<boolean>(uiOverlayOpen);
  uiOverlayOpenRef.current = uiOverlayOpen;

  const dialogueOverlayActive = mode === 'PLAYING' && dialogueQueue.length > 0;

  const inMultiplayerRoom = roomUi.mode === 'room' && roomUi.status === 'connected';
  const inMultiplayerRoomRef = useRef<boolean>(inMultiplayerRoom);
  inMultiplayerRoomRef.current = inMultiplayerRoom;

  // In connected multiplayer rooms the world keeps running live; in Solo, overlays pause comfortably.
  const uiPaused = mode === 'PLAYING' && !inMultiplayerRoom && uiOverlayOpen;
  const uiPausedRef = useRef<boolean>(uiPaused);
  uiPausedRef.current = uiPaused;

  const isGamePaused = mode !== 'PLAYING' || uiPaused;
  const isGamePausedRef = useRef<boolean>(isGamePaused);
  isGamePausedRef.current = isGamePaused;

  const [barrierActive, setBarrierActive] = useState<boolean>(false);
  const barrierActiveRef = useRef<boolean>(false);
  const lastCombatDamageAtRef = useRef<number>(0);
  const barrierCooldownUntilRef = useRef<number>(0);
  const lastBarrierPopAtRef = useRef<number>(0);
  const lastBarrierToastAtRef = useRef<number>(0);
  const prevUiOverlayOpenRef = useRef<boolean>(false);
  const prevDialogueOverlayActiveRef = useRef<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const modeRef = useRef<GameMode>(mode);
  modeRef.current = mode;

  const stateRef = useRef<PersistentState>(uiState);
  const warRef = useRef<WarEventState>(warState);
  const randomEventRef = useRef<RandomEventState>(randomEventState);
  const weatherRef = useRef<WeatherType>(weather);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 1080, height: 600 });
  const pointerWorldRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const raftRef = useRef<RaftEntity>({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    level: uiState.raft.level,
    turretLevel: uiState.raft.turretLevel,
    distillerLevel: uiState.raft.distillerLevel,
    solarLevel: uiState.raft.solarLevel,
    engineLevel: uiState.raft.engineLevel,
    missileLevel: uiState.raft.missileLevel || 0,
    shieldLevel: uiState.raft.shieldLevel || 0,
    droneLevel: uiState.raft.droneLevel || 0,
    hp: uiState.raft.hp,
    maxHp: uiState.raft.maxHp,
    damagedMode: uiState.raft.damagedMode,
  });

  const playerRef = useRef<PlayerEntity>({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    speed: 175,
    onRaft: true,
    piloting: false,
    swimming: false,
    onIsland: false,
    inShelter: false,
    atkT: 0,
    cd: 0,
    dashT: 0,
    invT: 0,
    animT: 0,
    gaitPhase: 0,
  });

  const camRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const camZoomRef = useRef<number>(1);
  const keyInputRef = useRef<{ up: boolean; down: boolean; left: boolean; right: boolean }>({
    up: false,
    down: false,
    left: false,
    right: false,
  });
  const joyInputRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const aimJoyInputRef = useRef<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });

  const loadedChunksRef = useRef<Set<string>>(new Set());
  const lastChunkEnsureKeyRef = useRef<string>('');
  const islandsRef = useRef<IslandEntity[]>([]);
  const worldNpcsRef = useRef<WorldNpcEntity[]>([]);
  const compoundWallsRef = useRef<CompoundWallSegment[]>([]);
  const rescueBoatsRef = useRef<RescueBoatEntity[]>([]);
  const animalsRef = useRef<AnimalEntity[]>([]);
  const enemiesRef = useRef<EnemyEntity[]>([]);
  const projectilesRef = useRef<ProjectileEntity[]>([]);
  const dropsRef = useRef<FloatingDrop[]>([]);
  const explosionsRef = useRef<ExplosionFx[]>([]);
  const splashesRef = useRef<SplashFx[]>([]);
  const slashesRef = useRef<SlashFx[]>([]);
  const popsRef = useRef<FloatingPopup[]>([]);
  const comicsRef = useRef<ComicBubble[]>([]);
  const crewCooldownsRef = useRef<Record<string, number>>({});
  const npcLiveStatesRef = useRef<Partial<Record<SurvivorId, NpcLiveVisualState>>>({});
  const lastDrownWarnRef = useRef<number>(0);
  const lastMaelstromWarnRef = useRef<number>(0);

  const timersRef = useRef({
    world: 0,
    dayClock: 0,
    drop: 0,
    enemy: 15,
    turret: 0,
    missileCd: 0,
    droneCd: 0,
    shieldRegenCd: 0,
    distiller: 0,
    beto: 0,
    comic: 10,
    playerThought: 18,
    weather: 38,
    lightning: 0,
    lightningCd: 8,
    randomEventCd: 26,
    fishBurst: 0,
    leviathanSwallowCd: 85,
    save: 0,
    leaderboardSync: 0,
    uiSync: 0,
    shake: 0,
    calmNotified: false,
    vegaProtectCd: 10,
    marinePatrolCd: 24,
    factionSkirmishLogCd: 0,
    islandDefenseCd: 0,
    baseGarrisonCd: 2.5,
    missionHintCd: 0,
    revPatrolCd: 28,
  });
  const govWaveRef = useRef({
    active: false,
    waveNumber: 0,
    waveCap: 2,
    spawnedInWave: 0,
    cooldown: 18,
  });
  const lastAiNewsSigRef = useRef<string>('');
  const prevSafeZoneIdRef = useRef<string | null>(null);
  const uiDirtyRef = useRef<boolean>(false);
  const lastPickupSfxAtRef = useRef<number>(0);
  const fishingSessionRef = useRef<{
    nodeId: string;
    islandId: string;
    x: number;
    y: number;
    phase: 'waiting' | 'bite';
    timer: number;
    biteAt: number;
    expireAt: number;
  } | null>(null);
  const fishingPostCastsRef = useRef<Map<string, { castsLeft: number; restockAt: number }>>(new Map());
  const structureInteractCooldownRef = useRef<Map<string, number>>(new Map());
  const blacksmithSharpUntilRef = useRef<number>(0);
  const lastBotCannonWarnAtRef = useRef<number>(0);
  const attackHoldTimerRef = useRef<number | null>(null);
  const attackPointerIdRef = useRef<number | null>(null);
  const lastAttackPointerDownAtRef = useRef<number>(0);
  const lastActionPointerDownAtRef = useRef<number>(0);
  const lastCursedFogWarnRef = useRef<number>(0);

  const showToast = useCallback((msg: string, immediate = false) => {
    if (!toastQueueRef.current) {
      toastQueueRef.current = createToastQueueController((nextMsg) => setToast(nextMsg));
    }
    toastQueueRef.current.enqueue(msg, immediate);
  }, []);

  const pushPop = useCallback((x: number, y: number, text: string, color = '#fbbf24') => {
    const cap = adaptiveProfileRef.current.maxPops;
    const trimmed = text.trim();
    const isCritical =
      trimmed.startsWith('-') ||
      trimmed.includes('☢') ||
      trimmed.includes('Oleada') ||
      trimmed.includes('☠') ||
      trimmed.includes('Observación');
    if (popsRef.current.length >= cap - 1 && !isCritical) {
      return;
    }

    const matchPlus = /^\+(\d+)\s+(.+)$/.exec(trimmed);
    if (matchPlus) {
      const addVal = Number(matchPlus[1]);
      const suffix = matchPlus[2];
      const suffixWithSpace = ` ${suffix}`;
      const list = popsRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        if (p.life <= 0.45) continue;
        const dx = p.x - x;
        const dy = p.y - y;
        if (dx * dx + dy * dy >= 6400) continue;
        if (!p.text.endsWith(suffixWithSpace)) continue;
        const prevMatch = /^\+(\d+)\s+/.exec(p.text);
        if (prevMatch) {
          p.text = `+${Number(prevMatch[1]) + addVal} ${suffix}`;
          p.life = 1.0;
          return;
        }
      }
    }
    while (popsRef.current.length >= cap) {
      popsRef.current.shift();
    }
    popsRef.current.push({ x, y, text, color, life: 1.0 });
  }, []);

  const pushComic = useCallback(
    (speaker: string, text: string, x: number, y: number, color = '#38bdf8') => {
      enqueueComicWithPace(
        comicPaceRef.current,
        comicsRef.current,
        { speaker, text, x, y, color },
        typeof performance !== 'undefined' ? performance.now() : Date.now(),
        () => eid++
      );
    },
    []
  );

  const emitBarrierBlockFeedback = useCallback(
    (x: number, y: number) => {
      const nowMs = Date.now();
      if (nowMs - lastBarrierPopAtRef.current < 700) return;
      lastBarrierPopAtRef.current = nowMs;
      pushPop(x, y - 26, '🛡️ ¡Barrera de Bartolomé!', '#34d399');
      sfx.pickup(stateRef.current.sound);
    },
    [pushPop]
  );

  const isSameRoomClan = useCallback((rp: RemotePlayerState, s: PersistentState): boolean => {
    if (!s.clan.founded || !s.clan.roomClanId) return false;
    return Boolean(rp.clanId && rp.clanId === s.clan.roomClanId);
  }, []);

  const isIslandShroudedOffline = useCallback(
    (isl: IslandEntity, localOwnerId: string): ClaimedRoomIsland | undefined => {
      const claimed = multiplayerClientRef.current?.getClaimedIslands() || [];
      return claimed.find(
        (c) => c.islandId === isl.id && !c.online && c.ownerId !== localOwnerId
      );
    },
    []
  );

  const buildRoomPlayerSnapshot = useCallback(() => {
    const sCurr = stateRef.current;
    const plCurr = playerRef.current;
    const rCurr = raftRef.current;
    const activeTitle = sCurr.activeTitleId ? TITLE_MAP[sCurr.activeTitleId]?.name || '' : '';
    return {
      id: sCurr.playerProfile.id,
      name: sCurr.playerProfile.name || 'Lufro D. Marea',
      country: sCurr.playerProfile.country || 'CO',
      clanId: sCurr.clan.founded ? sCurr.clan.roomClanId || '' : '',
      clanTag: sCurr.clan.founded ? sCurr.clan.tag : '',
      titleName: activeTitle,
      shipClass: getShipClassName(rCurr.level),
      level: sCurr.level,
      bounty: sCurr.bounty,
      x: plCurr.x,
      y: plCurr.y,
      angle: plCurr.angle,
      raftX: rCurr.x,
      raftY: rCurr.y,
      raftLevel: rCurr.level,
      raftAngle: rCurr.angle,
      onRaft: plCurr.onRaft,
      swimming: plCurr.swimming,
      piloting: plCurr.piloting,
      donorSkin: Boolean(sCurr.donorUnlocked && sCurr.donorSkinEnabled),
      hpPct: Math.round((sCurr.hp / Math.max(1, sCurr.maxHp)) * 100),
      barrierActive: barrierActiveRef.current,
      instanceId: activeInstanceRef.current?.instanceId || '',
    };
  }, []);

  const pushRoomNewsArticleIfConnected = useCallback((article: NewsArticle | RoomNewsArticle) => {
    if (!inMultiplayerRoomRef.current) return;
    const asNews = article as NewsArticle;
    if (asNews.censoredByMarina && !asNews.truthRevealed) return;
    multiplayerClientRef.current?.publishRoomNews({
      article: {
        id: article.id,
        category: article.category,
        headline: article.headline,
        body: article.body,
        day: article.day,
        viaAi: article.viaAi,
        authorName: stateRef.current.playerProfile.name || 'Capitán',
      },
      edition: stateRef.current.newspaper.edition,
    });
  }, []);

  const syncUi = useCallback(() => {
    const s = stateRef.current;
    s.maxHp = computeEffectiveMaxHp(s);
    s.maxSt = computeEffectiveMaxStamina(s);
    s.raft.maxHp = computeRaftMaxHp(s);
    if (s.hp > s.maxHp) s.hp = s.maxHp;
    if (s.raft.hp > s.raft.maxHp) s.raft.hp = s.raft.maxHp;

    s.bounty = computePlayerBounty(s);
    const liveScore = computeSurvivalScore(s);
    if (liveScore > s.playerProfile.maxScore) {
      s.playerProfile.maxScore = liveScore;
      saveProfile(s.playerProfile);
    }

    setUiState({
      ...s,
      playerProfile: { ...s.playerProfile },
      checkpoint: s.checkpoint ? { ...s.checkpoint } : null,
      newspaper: {
        ...s.newspaper,
        articles: s.newspaper.articles.map((a) => ({ ...a })),
      },
      pirateBounties: s.pirateBounties.map((b) => ({ ...b })),
      resources: { ...s.resources },
      consumables: { ...s.consumables },
      raft: { ...s.raft },
      stats: { ...s.stats },
      hotbar: [...s.hotbar],
      ownedWeapons: [...s.ownedWeapons],
      settings: { ...DEFAULT_GAME_SETTINGS, ...(s.settings || {}) },
      warshipPassives: [...(s.warshipPassives || [])],
      islandUnits: (s.islandUnits || []).map((u) => ({ ...u })),
      aoeUpgrades: [...(s.aoeUpgrades || [])],
      discoveredWorldNpcs: [...(s.discoveredWorldNpcs || [])],
      craftedTech: [...s.craftedTech],
      farmPlots: s.farmPlots.map((p) => ({ ...p })),
      captiveAnimals: s.captiveAnimals.map((a) => ({ ...a })),
      relicsOwned: [...s.relicsOwned],
      equippedRelics: [...s.equippedRelics],
      islandStructures: s.islandStructures.map((x) => ({ ...x })),
      unlockedTitles: [...s.unlockedTitles],
      storyMissions: s.storyMissions.map((m) => ({ ...m })),
      kingdoms: s.kingdoms.map((k) => ({ ...k })),
      clan: {
        ...s.clan,
        perks: [...s.clan.perks],
        rivals: s.clan.rivals.map((rc) => ({ ...rc })),
      },
      acquaintances: s.acquaintances.map((a) => ({ ...a })),
      family: {
        affection: { ...s.family.affection },
        partnerId: s.family.partnerId,
        married: s.family.married,
        children: s.family.children.map((c) => ({ ...c })),
      },
      pillagedVillages: [...s.pillagedVillages],
      survivors: s.survivors.map((sv) => ({ ...sv })),
      destinyUnlocked: [...s.destinyUnlocked],
      achievementsUnlocked: [...s.achievementsUnlocked],
      discoveredIslands: [...s.discoveredIslands],
      unlockedSpecialIslands: [...(s.unlockedSpecialIslands || [])],
      codexEncountersDefeated: [...(s.codexEncountersDefeated || [])],
      revolutionaryOps: s.revolutionaryOps ? { ...s.revolutionaryOps } : undefined,
      factionDirector: s.factionDirector
        ? {
            ...s.factionDirector,
            pirateBots: [...s.factionDirector.pirateBots],
            pendingAllianceOffers: [...s.factionDirector.pendingAllianceOffers],
            botAlliancesLog: [...s.factionDirector.botAlliancesLog],
          }
        : undefined,
      revealedNewsIds: [...(s.revealedNewsIds || [])],
      vitals: { ...s.vitals },
      npcMoods: Object.fromEntries(
        Object.entries(s.npcMoods || {}).map(([k, v]) => [k, { ...v }])
      ),
    });
    const nextWar = warRef.current;
    setWarState((prev) =>
      prev.active === nextWar.active &&
      (!nextWar.active ||
        (prev.wave === nextWar.wave &&
          prev.remaining === nextWar.remaining &&
          prev.total === nextWar.total &&
          prev.title === nextWar.title))
        ? prev
        : { ...nextWar }
    );
    const nextRe = randomEventRef.current;
    setRandomEventState((prev) =>
      prev.active === nextRe.active &&
      (!nextRe.active ||
        (prev.kind === nextRe.kind &&
          prev.title === nextRe.title &&
          Math.ceil(prev.timer) === Math.ceil(nextRe.timer)))
        ? prev
        : { ...nextRe }
    );
  }, []);

  const hybridHostStateRef = useRef<LocalHostRuntimeState>({
    cpuLoadPct: deviceRecommendation.defaults.cpuLoadPct,
    memoryAvailableMb: 24576,
    nvmeCacheHealthy: true,
    cpuTempC: deviceRecommendation.defaults.cpuTempC,
    nvmeTempC: Math.min(82, Math.max(38, Math.round(deviceRecommendation.defaults.cpuTempC * 0.72))),
    trimHealthy: true,
    ddr5Channels: 2,
    ddr5SpeedMtPerSec: 6000,
    umaVramUsedMb: 4200,
    umaVramTotalMb: 8192,
    psuDrawWatts: Math.round(140 + deviceRecommendation.defaults.cpuLoadPct * 2.1),
    psuCapacityWatts: 850,
    rail12vStabilityPct: deviceRecommendation.defaults.upsState === 'avr_trim_boost' ? 98.4 : 99.6,
    upsState: deviceRecommendation.defaults.upsState,
    lanUtilizationPct: deviceRecommendation.defaults.lanUtilPct,
  });

  hybridHostStateRef.current = {
    cpuLoadPct: hybridCpuLoadPct,
    memoryAvailableMb: 24576,
    nvmeCacheHealthy: true,
    cpuTempC: hybridCpuTempC,
    nvmeTempC: Math.min(82, Math.max(38, Math.round(hybridCpuTempC * 0.72))),
    trimHealthy: true,
    ddr5Channels: 2,
    ddr5SpeedMtPerSec: 6000,
    umaVramUsedMb: 4200,
    umaVramTotalMb: 8192,
    psuDrawWatts: Math.round(140 + hybridCpuLoadPct * 2.1),
    psuCapacityWatts: 850,
    rail12vStabilityPct: hybridUpsState === 'avr_trim_boost' ? 98.4 : 99.6,
    upsState: hybridUpsState,
    lanUtilizationPct: hybridLanUtilPct,
  };

  const hybridNetFlagsRef = useRef({ lanOnline: true, cloudOnline: true });
  hybridNetFlagsRef.current = { lanOnline: hybridLanOnline, cloudOnline: hybridCloudOnline };

  const hybridPersistence = useMemo(
    () => createAutoPersistence({ browserDbName: 'one_pice_hybrid_board' }),
    []
  );

  const hybridRuntime = useMemo(
    () =>
      createHybridBoardRuntime({
        profileName: hybridProfileName,
        cachePersistence: hybridPersistence.cachePersistence,
        outboxPersistence: hybridPersistence.outboxPersistence,
        getHostState: () => hybridHostStateRef.current,
      }),
    [hybridProfileName, hybridPersistence]
  );
  const hybridRuntimeRef = useRef(hybridRuntime);
  hybridRuntimeRef.current = hybridRuntime;

  const buildHybridTelemetry = useCallback((): NodeEndpointsTelemetry => {
    const { lanOnline, cloudOnline } = hybridNetFlagsRef.current;
    const roomRtt = typeof roomUi.latencyMs === 'number' && roomUi.latencyMs > 0 ? roomUi.latencyMs : 29;
    return {
      lan: {
        ok: lanOnline,
        rttMs: lanOnline ? 1.4 : 9999,
        jitterMs: lanOnline ? 0.3 : 45,
        packetLossPct: lanOnline ? 0 : 100,
        bandwidthMbps: lanOnline ? 9400 : 0,
      },
      cloud: {
        ok: cloudOnline,
        rttMs: cloudOnline ? roomRtt : 9999,
        jitterMs: cloudOnline ? 3.1 : 80,
        packetLossPct: cloudOnline ? 0 : 100,
        bandwidthMbps: cloudOnline ? 280 : 0,
      },
      probedAtMs: Date.now(),
    };
  }, [roomUi.latencyMs]);

  const titanBridgeClient = useMemo(
    () =>
      createConfiguredTitanBridgeClient({
        profileUrl: stateRef.current.settings?.titanBridgeUrl,
        channel: 'auto',
        timeoutMs: 2000,
        maxRetries: 1,
        discoveryTtlMs: 30000,
        offlineCooldownMs: 15000,
      }),
    [],
  );

  const titanExternalPort = useMemo(
    () =>
      createTitanExternalPort(
        {
          endpointUrl: resolveTitanBridgeUrl(stateRef.current.settings?.titanBridgeUrl) || '/.well-known/titan-bridge',
          channel: 'auto',
          protocol: 'http-rpc',
          authToken: '',
          timeoutMs: 2000,
        },
        createTitanBridgePortTransport(titanBridgeClient),
      ),
    [titanBridgeClient],
  );

  const titanAdapter = useMemo(
    () =>
      createTitanServerAdapter({
        routePolicy: hybridRuntime.routePolicy,
        cacheAndFallback: hybridRuntime.cacheAndFallback,
        syncState: hybridRuntime.syncState,
        getHostRuntimeState: () => hybridHostStateRef.current,
        externalPort: titanExternalPort,
        titanCore: {
          async getEngineStatus() {
            return { ready: true, loadPct: hybridHostStateRef.current.cpuLoadPct };
          },
          async executeLocalTask<TPayload, TResult>(fnName: string, payload: TPayload): Promise<TResult> {
            return {
              executedBy: 'LOCAL_RUNTIME',
              fnName,
              payload,
              cpuLoadPct: hybridHostStateRef.current.cpuLoadPct,
              dayCount: stateRef.current.dayCount,
              bounty: stateRef.current.bounty,
              timestampMs: Date.now(),
            } as unknown as TResult;
          },
        },
        serverTransport: createTitanBridgeServerTransport(titanBridgeClient),
      }),
    [hybridRuntime, titanBridgeClient, titanExternalPort]
  );

  const hybridGameCacheRef = useRef<Map<string, unknown>>(new Map());
  const gameAdapter = useMemo(
    () =>
      createOnePiceGameAdapter({
        routePolicy: hybridRuntime.routePolicy,
        cacheAndFallback: hybridRuntime.cacheAndFallback,
        syncState: hybridRuntime.syncState,
        getHostRuntimeState: () => hybridHostStateRef.current,
        getEndpointsTelemetry: buildHybridTelemetry,
        runtimeCache: {
          getSnapshot: <T,>(key: string) => (hybridGameCacheRef.current.get(key) as T | undefined) ?? null,
          setSnapshot: (key, value) => {
            hybridGameCacheRef.current.set(key, value);
          },
        },
        multiplayer: {
          isConnected: () =>
            inMultiplayerRoomRef.current ||
            hybridNetFlagsRef.current.lanOnline ||
            hybridNetFlagsRef.current.cloudOnline,
          getLinkMetrics: () => ({
            rttMs: hybridNetFlagsRef.current.lanOnline ? 1.4 : 29,
            jitterMs: 0.4,
            packetLossPct: 0,
          }),
          sendStateDelta: async (channel, delta) => {
            if (channel === 'lan' && !hybridNetFlagsRef.current.lanOnline) return false;
            if (channel === 'cloud' && !hybridNetFlagsRef.current.cloudOnline) return false;
            hybridGameCacheRef.current.set(`remote_delta:${delta.entityId}`, delta);
            return true;
          },
          fetchRemoteTick: async (channel, tickPayload) => ({
            tickFrom: channel,
            worldState: tickPayload,
            botShips: worldBotShipsRef.current.getShips().length,
            remotePlayers: roomUi.players.length,
            ts: Date.now(),
          }),
        },
        entityAi: {
          stepLocalAi: async (worldState, deltaMs) => ({
            steppedLocally: true,
            deltaMs,
            activeBots: worldBotShipsRef.current.getShips().length,
            worldState,
            ts: Date.now(),
          }),
        },
        agentCompany: agentCompanyRef.current,
        onShareCacheEntry: (entry) => {
          if (multiplayerClientRef.current?.isConnectedToRoom()) {
            multiplayerClientRef.current.shareAgentCacheEntries([entry]);
          }
        },
      }),
    [buildHybridTelemetry, hybridRuntime, roomUi.players.length]
  );
  gameAdapterRef.current = gameAdapter;

  const refreshHybridSnapshot = useCallback(async () => {
    await hybridRuntime.syncState.hydrate();
    const telemetry = buildHybridTelemetry();
    setHybridSnapshot(hybridRuntime.getBoardSnapshot(telemetry));
    setHybridPendingSync(hybridRuntime.syncState.getPendingCount());
    setTitanLinkStatus(getTitanLinkUiStatus(titanBridgeClient, titanLastSyncAtRef.current));
    setAgentCompanyUi({ ...agentCompanyRef.current.getCompanyState() });
    setAgentCacheStatsUi(agentCompanyRef.current.getCacheStats());
  }, [buildHybridTelemetry, hybridRuntime, titanBridgeClient]);

  useEffect(() => {
    let active = true;
    const tryBackgroundSync = async (forceDiscovery = false) => {
      if (!active) return;
      await hybridRuntime.syncState.hydrate();
      setHybridSnapshot(hybridRuntime.getBoardSnapshot(buildHybridTelemetry()));
      setHybridPendingSync(hybridRuntime.syncState.getPendingCount());
      setTitanLinkStatus(getTitanLinkUiStatus(titanBridgeClient, titanLastSyncAtRef.current));
      if (!titanBridgeClient.isConfigured()) return;
      const disc = await titanBridgeClient.discover(forceDiscovery);
      if (!active) return;
      setTitanLinkStatus(getTitanLinkUiStatus(titanBridgeClient, titanLastSyncAtRef.current));
      if (!disc.ok) return;
      await titanAdapter.probeEndpoints();
      if (hybridRuntime.syncState.getPendingCount() > 0) {
        const flushRes = await titanBridgeClient.flushPendingQueue(hybridRuntime.syncState, { maxBatchSize: 24 });
        if (flushRes.pushed > 0) titanLastSyncAtRef.current = Date.now();
      }
      await titanBridgeClient.pullAndReconcile(hybridRuntime.syncState, { limit: 16 });
      if (active) {
        setHybridPendingSync(hybridRuntime.syncState.getPendingCount());
        setTitanLinkStatus(getTitanLinkUiStatus(titanBridgeClient, titanLastSyncAtRef.current));
      }
    };

    void tryBackgroundSync(false);
    const onOnline = () => {
      titanBridgeClient.invalidateDiscovery();
      void tryBackgroundSync(true);
    };
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
    };
  }, [buildHybridTelemetry, hybridRuntime, titanAdapter, titanBridgeClient]);

  useEffect(() => {
    if (!hybridBoardOpen) return;
    void refreshHybridSnapshot();
    const timer = window.setInterval(() => {
      setHybridSnapshot(hybridRuntime.getBoardSnapshot(buildHybridTelemetry()));
      setHybridPendingSync(hybridRuntime.syncState.getPendingCount());
      setTitanLinkStatus(getTitanLinkUiStatus(titanBridgeClient, titanLastSyncAtRef.current));
      setAgentCompanyUi({ ...agentCompanyRef.current.getCompanyState() });
      setAgentCacheStatsUi(agentCompanyRef.current.getCacheStats());
    }, 600);
    return () => window.clearInterval(timer);
  }, [buildHybridTelemetry, hybridBoardOpen, hybridRuntime, refreshHybridSnapshot, titanBridgeClient]);

  const handleCommitHybridGameTick = useCallback(async () => {
    await refreshHybridSnapshot();
    await hybridRuntime.cacheAndFallback.getCached('game:ai:npc_sea_king_01');
    const plChunk = getChunkCoords(playerRef.current.x, playerRef.current.y);
    const aiStep = await gameAdapter.stepEntityAiHybrid(
      'npc_sea_king_01',
      {
        day: stateRef.current.dayCount,
        hp: stateRef.current.hp,
        raftHp: stateRef.current.raft.hp,
        x: Math.round(playerRef.current.x),
        y: Math.round(playerRef.current.y),
        weather: weatherRef.current,
      },
      16,
      { graphicsHeavy: true, priority: 'high', sectorKey: `${plChunk.cx},${plChunk.cy}` },
    );
    const activeMode: ExecutionMode = aiStep.executedIn;
    const committed = await gameAdapter.commitGameState(
      'player:captain',
      {
        level: stateRef.current.level,
        bounty: stateRef.current.bounty,
        gold: stateRef.current.resources.oro || 0,
        wood: stateRef.current.resources.mad || 0,
        x: Math.round(playerRef.current.x),
        y: Math.round(playerRef.current.y),
        updatedAt: Date.now(),
      },
      activeMode,
    );
    setHybridLastDecision(aiStep.decision);
    setHybridLastOutput(
      `Tick IA [${aiStep.executedIn}] | rev=${committed.envelope.revisionMonotonic} | synced=${committed.syncedImmediately}`,
    );
    await refreshHybridSnapshot();
  }, [gameAdapter, hybridRuntime, refreshHybridSnapshot]);

  const handleFlushHybridOutbox = useCallback(async () => {
    const flushRes = await titanBridgeClient.flushPendingQueue(hybridRuntime.syncState, {
      maxBatchSize: 24,
      forceDiscovery: false,
    });
    if (flushRes.pushed > 0) titanLastSyncAtRef.current = Date.now();
    const errNote = flushRes.errors.length > 0 ? ' (en espera local)' : '';
    setHybridLastOutput(
      `Outbox: pushed=${flushRes.pushed}, ack=${flushRes.acknowledgedIds.length}, pendientes=${flushRes.remaining}${errNote}`,
    );
    await refreshHybridSnapshot();
  }, [hybridRuntime, refreshHybridSnapshot, titanBridgeClient]);

  const handleProbeAndSyncTitan = useCallback(async () => {
    setTitanSyncing(true);
    try {
      const s = stateRef.current;
      const recentDialogues = Object.entries(s.npcChatHistory || {})
        .slice(-6)
        .map(([npcId, turns]) => ({
          npcId,
          turns: Array.isArray(turns) ? turns.slice(-4) : [],
        }));
      const res = await probeAndSyncTitanBridge(
        titanBridgeClient,
        hybridRuntime.syncState,
        {
          captainId: s.playerProfile.id,
          captainName: s.playerProfile.name,
          dayCount: s.dayCount,
          level: s.level,
          bounty: s.bounty,
          x: Math.round(playerRef.current.x),
          y: Math.round(playerRef.current.y),
          updatedAtMs: Date.now(),
        },
        recentDialogues,
      );
      if (res.ok) titanLastSyncAtRef.current = res.status.lastSyncAtMs;
      setTitanLinkStatus(res.status);
      setHybridLastOutput(res.message);
      await refreshHybridSnapshot();
    } finally {
      setTitanSyncing(false);
    }
  }, [hybridRuntime, refreshHybridSnapshot, titanBridgeClient]);

  const handleChangeHybridProfile = useCallback(
    (nextProfile: ProfileName) => {
      setHybridProfileName(nextProfile);
      if (nextProfile === deviceRecommendation.recommendedProfile) {
        setHybridLastOutput(
          `Configuración óptima aplicada: ${nextProfile} (${deviceRecommendation.reason})`,
        );
        showToast(
          `✨ Configuración óptima activa (${nextProfile} · ${deviceRecommendation.deviceLabel})`,
        );
      }
    },
    [deviceRecommendation, showToast],
  );

  const handleToggleHybridTurboMode = useCallback(() => {
    const next = !hybridTurboModeRef.current;
    hybridTurboModeRef.current = next;
    setHybridTurboMode(next);
    applyCanvasQualityDprRef.current();
    setHybridLastOutput(
      next
        ? 'Modo Turbo / Máximos FPS activado: DPR 0.85x, efectos simplificados y simulación escalonada.'
        : 'Modo Turbo desactivado: gráficos completos y nitidez restaurados al perfil actual.',
    );
    showToast(
      next
        ? '⚡ Modo Turbo activado (DPR 0.85x · Máximos FPS)'
        : '✨ Modo Turbo desactivado · gráficos restaurados',
    );
  }, [showToast]);

  const handleToggleHybridAutoAdapt = useCallback(() => {
    const next = !hybridAutoAdaptRef.current;
    hybridAutoAdaptRef.current = next;
    setHybridAutoAdaptEnabled(next);
    try {
      localStorage.setItem('onepice_hybrid_autoadapt', next ? 'true' : 'false');
    } catch {
      // Ignore storage quota errors
    }
    perfTrackerRef.current.setAutoAdaptEnabled(next);
    const nextProfile = perfTrackerRef.current.getEffectiveProfile(hybridTurboModeRef.current);
    adaptiveProfileRef.current = nextProfile;
    setPerfSnapshot({ ...perfTrackerRef.current.getLatest() });
    setHybridLastOutput(
      next
        ? 'Auto-ajuste progresivo activado: reducirá partículas, sombras e IA secundaria gradualmente durante oleadas o grabación.'
        : 'Auto-ajuste progresivo desactivado: efectos y cadencia completos en todo momento.',
    );
    showToast(
      next
        ? '🛡️ Auto-ajuste progresivo de combate activado'
        : '🎨 Auto-ajuste progresivo desactivado',
    );
  }, [showToast]);

  useEffect(() => {
    perfTrackerRef.current.setAutoAdaptEnabled(hybridAutoAdaptEnabled);
  }, [hybridAutoAdaptEnabled]);

  useEffect(() => {
    return () => {
      combatWorkerRef.current?.dispose();
      combatWorkerRef.current = null;
    };
  }, []);

  const handleResetHybridDefaults = useCallback(async () => {
    const d = deviceRecommendation.defaults;
    setHybridTurboMode(false);
    hybridTurboModeRef.current = false;
    setHybridAutoAdaptEnabled(true);
    hybridAutoAdaptRef.current = true;
    try {
      localStorage.setItem('onepice_hybrid_autoadapt', 'true');
    } catch {
      // Ignore storage quota errors
    }
    perfTrackerRef.current.setAutoAdaptEnabled(true);
    sectorCacheMirrorRef.current = null;
    setHybridProfileName(d.profileName);
    applyCanvasQualityDprRef.current();
    setHybridLanOnline(d.lanOnline);
    setHybridCloudOnline(d.cloudOnline);
    setHybridUpsState(d.upsState);
    setHybridCpuLoadPct(d.cpuLoadPct);
    setHybridCpuTempC(d.cpuTempC);
    setHybridLanUtilPct(d.lanUtilPct);
    setHybridLastDecision(null);

    hybridGameCacheRef.current.clear();

    perfTrackerRef.current.captureBaseline();
    setPerfSnapshot({ ...perfTrackerRef.current.getLatest() });

    setHybridLastOutput(
      `Ajustes predeterminados restablecidos (${d.profileName} · ${deviceRecommendation.deviceLabel}).`,
    );
    await refreshHybridSnapshot();
    showToast(`♻️ Ajustes predeterminados restablecidos (${d.profileName})`);
  }, [deviceRecommendation, refreshHybridSnapshot, showToast]);

  const getWorldDialogueCtx = useCallback((): WorldDialogueContext => {
    const s = stateRef.current;
    const pl = playerRef.current;
    const activeMission = s.activeStoryMissionId
      ? STORY_MISSION_MAP[s.activeStoryMissionId]?.title
      : undefined;
    const currIsl = islandsRef.current.find((x) => pointInIsland(pl.x, pl.y, x));
    return {
      dayCount: s.dayCount,
      weather: weatherRef.current,
      dangerousWater: isDangerousOceanAt(pl.x, pl.y),
      nearLeviathan: enemiesRef.current.some(
        (e) => e.isLeviathan && Math.hypot(e.x - pl.x, e.y - pl.y) < 900
      ),
      missionTitle: activeMission,
      islandsVisited: s.stats.islandsVisited,
      islandName: currIsl?.name,
      islandCulture: currIsl?.cultureName
        ? `${currIsl.cultureName}${currIsl.cultureTradition ? ` (${currIsl.cultureTradition})` : ''}`
        : undefined,
    };
  }, []);

  const enqueuePausedDialogues = useCallback((lines: PausedDialogueLine[]) => {
    if (lines.length === 0) return;
    setDialogueQueue((prev) => [...prev, ...lines]);
  }, []);

  const handleOpenNpcChat = useCallback(
    (npcId: string, overrideName?: string) => {
      const s = stateRef.current;
      const worldCtx = getWorldDialogueCtx();
      const nearWnpc = worldNpcsRef.current.find((n) => n.id === npcId || n.name === overrideName);
      const session = startNpcConversation(npcId, s, overrideName, {
        ...worldCtx,
        worldNpc: nearWnpc || null,
        worldSeed: activeWorldSeedRef.current,
      });
      setDrawerOpen(false);
      updateNpcChatSession(session);
    },
    [getWorldDialogueCtx, updateNpcChatSession]
  );

  const clearTransitionSafetyTimer = useCallback(() => {
    if (transitionTimeoutRef.current !== null) {
      window.clearTimeout(transitionTimeoutRef.current);
      transitionTimeoutRef.current = null;
    }
  }, []);

  const cancelActiveTransition = useCallback(() => {
    transitionSeqRef.current += 1;
    pendingRoomJoinTransitionRef.current = null;
    clearTransitionSafetyTimer();
    const next = { ...INITIAL_LOADING_TRANSITION };
    loadingTransitionRef.current = next;
    setLoadingTransition(next);
  }, [clearTransitionSafetyTimer]);

  const beginLoadingTransition = useCallback(
    (opts: {
      kind: LoadingTransitionKind;
      title: string;
      subtitle: string;
      maxTimeoutMs?: number;
    }): number => {
      const seq = transitionSeqRef.current + 1;
      transitionSeqRef.current = seq;
      clearTransitionSafetyTimer();

      setDrawerOpen(false);
      setWorldMapOpen(false);
      setMultiplayerOpen(false);
      setHotbarExpanded(false);
      setActiveMerchantNpc(null);
      setSelectedBotId(null);
      updateNpcChatSession(null);

      const next: LoadingTransitionState = {
        active: true,
        seq,
        phase: 'starting',
        kind: opts.kind,
        title: opts.title,
        subtitle: opts.subtitle,
        progress: 18,
        startedAt: performance.now(),
      };
      loadingTransitionRef.current = next;
      setLoadingTransition(next);

      const timeoutMs = opts.maxTimeoutMs ?? 5500;
      transitionTimeoutRef.current = window.setTimeout(() => {
        if (transitionSeqRef.current !== seq) return;
        pendingRoomJoinTransitionRef.current = null;
        transitionTimeoutRef.current = null;
        const cleared = { ...INITIAL_LOADING_TRANSITION };
        loadingTransitionRef.current = cleared;
        setLoadingTransition(cleared);
        showToast('⚠️ La transición tardó demasiado y fue restaurada automáticamente.');
      }, timeoutMs);

      return seq;
    },
    [clearTransitionSafetyTimer, showToast, updateNpcChatSession]
  );

  const advanceLoadingTransition = useCallback(
    (seq: number, phase: LoadingTransitionState['phase'], progress: number, subtitle?: string) => {
      if (transitionSeqRef.current !== seq) return;
      setLoadingTransition((prev) => {
        if (!prev.active || prev.seq !== seq) return prev;
        const next: LoadingTransitionState = {
          ...prev,
          phase,
          progress: Math.max(prev.progress, Math.min(99, progress)),
          subtitle: subtitle || prev.subtitle,
        };
        loadingTransitionRef.current = next;
        return next;
      });
    },
    []
  );

  const finishLoadingTransition = useCallback(
    (seq: number) => {
      if (transitionSeqRef.current !== seq) return;
      clearTransitionSafetyTimer();
      const cleared = { ...INITIAL_LOADING_TRANSITION };
      loadingTransitionRef.current = cleared;
      setLoadingTransition(cleared);
    },
    [clearTransitionSafetyTimer]
  );

  useEffect(() => {
    return () => {
      if (transitionTimeoutRef.current !== null) {
        window.clearTimeout(transitionTimeoutRef.current);
        transitionTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (mode === 'TITLE_MENU') {
      activeInstanceRef.current = null;
      setActiveInstanceUi(null);
      setNearbyEnterableVillage(null);
      if (loadingTransitionRef.current.active) {
        cancelActiveTransition();
      }
    } else if (
      mode !== 'PLAYING' &&
      loadingTransitionRef.current.active &&
      pendingRoomJoinTransitionRef.current === null
    ) {
      cancelActiveTransition();
    }
  }, [cancelActiveTransition, mode]);

  const handleToggleNpcAiMode = useCallback(() => {
    updateNpcChatSession((prev) =>
      prev ? { ...prev, aiMode: !prev.aiMode, aiError: null } : null
    );
  }, [updateNpcChatSession]);

  const syncDialogueTurnToTitan = useCallback(
    (npcId: string, transcript: NpcConversationSession['transcript']) => {
      if (!titanBridgeClient.isConfigured()) return;
      void titanBridgeClient.enqueueAndSync(
        hybridRuntime.syncState,
        `dialogue:${npcId}`,
        {
          npcId,
          turns: transcript.slice(-4),
          updatedAtMs: Date.now(),
        },
        { priority: 'bulk', tryFlushNow: titanBridgeClient.isAvailable() },
      );
    },
    [hybridRuntime.syncState, titanBridgeClient],
  );

  const handleSendFreeNpcMessage = useCallback(
    async (text: string) => {
      const s = stateRef.current;
      const prev = npcChatSessionRef.current;
      if (!prev || prev.stage !== 'choosing') return;
      const wasMarried = Boolean(s.vegaMarried);
      const snapshot: NpcConversationSession = { ...prev, aiLoading: true, aiError: null };
      updateNpcChatSession(snapshot);

      const worldCtx = getWorldDialogueCtx();
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      let nextSession: NpcConversationSession | null = null;
      if (online && prev.aiMode) {
        if (titanBridgeClient.isAvailable()) {
          const titanTurn = await tryDelegateNpcDialogueToTitan(
            titanBridgeClient,
            buildNpcDialogueRequestPayload(snapshot, s, worldCtx, text),
            2000,
          );
          if (titanTurn) {
            nextSession = applyExternalAiNpcPayload(snapshot, s, titanTurn, text, true);
          }
        }
        if (!nextSession) {
          const result = await requestAiNpcTurn(snapshot, s, worldCtx, text);
          nextSession = result.ok
            ? result.session
            : generateLocalAiFallbackTurn(snapshot, s, worldCtx, text);
        }
      } else {
        nextSession = generateLocalAiFallbackTurn(snapshot, s, worldCtx, text);
      }
      appendNpcChatHistory(s, nextSession.npcId, nextSession.transcript.slice(-2));
      syncDialogueTurnToTitan(nextSession.npcId, nextSession.transcript);
      if (!wasMarried && s.vegaMarried) {
        sfx.levelUp(s.sound);
        logWorldEvent(s, 'mission', 'Vega y tú se casaron en secreto');
        showToast('💍 ¡Vega aceptó! Ahora te llamará "Amorcito Hermoso" y te protegerá cada 10s');
      } else {
        sfx.pickup(s.sound);
      }
      saveState(s);
      syncUi();
      updateNpcChatSession((curr) => (curr ? nextSession : null));
    },
    [getWorldDialogueCtx, showToast, syncDialogueTurnToTitan, syncUi, titanBridgeClient, updateNpcChatSession]
  );

  const handleSelectNpcChoice = useCallback(
    async (choiceIndex: number) => {
      const s = stateRef.current;
      const prev = npcChatSessionRef.current;
      if (!prev || prev.stage !== 'choosing') return;
      const choice = prev.choices[choiceIndex];
      if (!choice) return;
      const wasMarried = Boolean(s.vegaMarried);
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      const worldCtx = getWorldDialogueCtx();

      if (prev.aiMode && online) {
        const snapshot: NpcConversationSession = { ...prev, aiLoading: true, aiError: null };
        updateNpcChatSession(snapshot);
        sfx.pickup(s.sound);
        saveState(s);
        syncUi();

        let resolvedSession: NpcConversationSession | null = null;
        if (titanBridgeClient.isAvailable()) {
          const titanTurn = await tryDelegateNpcDialogueToTitan(
            titanBridgeClient,
            buildNpcDialogueRequestPayload(snapshot, s, worldCtx, choice.playerText),
            2000,
          );
          if (titanTurn) {
            resolvedSession = applyExternalAiNpcPayload(snapshot, s, titanTurn, choice.playerText, true);
          }
        }
        if (!resolvedSession) {
          const result = await requestAiNpcTurn(snapshot, s, worldCtx, choice.playerText);
          resolvedSession = result.ok
            ? result.session
            : choice.npcReply
              ? (() => {
                  const f = chooseNpcDialogueOption(snapshot, choiceIndex, s);
                  f.aiLoading = false;
                  f.aiError = null;
                  return f;
                })()
              : generateLocalAiFallbackTurn(snapshot, s, worldCtx, choice.playerText);
        }

        appendNpcChatHistory(s, resolvedSession.npcId, resolvedSession.transcript.slice(-2));
        syncDialogueTurnToTitan(resolvedSession.npcId, resolvedSession.transcript);
        if (!wasMarried && s.vegaMarried) {
          sfx.levelUp(s.sound);
          logWorldEvent(s, 'mission', 'Vega y tú se casaron en secreto');
          showToast('💍 ¡Vega aceptó! Ahora te llamará "Amorcito Hermoso" y te protegerá cada 10s');
        }
        saveState(s);
        syncUi();
        updateNpcChatSession((curr) => (curr ? resolvedSession : null));
        return;
      }

      const nextLocal = choice.npcReply
        ? chooseNpcDialogueOption(prev, choiceIndex, s)
        : generateLocalAiFallbackTurn(prev, s, worldCtx, choice.playerText);
      appendNpcChatHistory(s, nextLocal.npcId, nextLocal.transcript.slice(-2));
      syncDialogueTurnToTitan(nextLocal.npcId, nextLocal.transcript);
      updateNpcChatSession(nextLocal);
      if (!wasMarried && s.vegaMarried) {
        sfx.levelUp(s.sound);
        logWorldEvent(s, 'mission', 'Vega y tú se casaron en secreto');
        showToast('💍 ¡Vega aceptó! Ahora te llamará "Amorcito Hermoso" y te protegerá cada 10s');
      } else {
        sfx.pickup(s.sound);
      }
      saveState(s);
      syncUi();
    },
    [getWorldDialogueCtx, showToast, syncDialogueTurnToTitan, syncUi, titanBridgeClient, updateNpcChatSession]
  );

  const handleNextNpcStep = useCallback(
    async (keepTalking = false) => {
      const s = stateRef.current;
      const prev = npcChatSessionRef.current;
      if (!prev) return;
      const wasMarried = Boolean(s.vegaMarried);

      const reopened: NpcConversationSession =
        prev.stage === 'finished' && keepTalking ? { ...prev, stage: 'reading_reply' } : prev;
      const advancedSession = advanceNpcConversationAfterReply(reopened, s, keepTalking);
      const shouldFetchAi =
        advancedSession.stage === 'choosing' &&
        advancedSession.aiMode &&
        (typeof navigator === 'undefined' ? true : navigator.onLine);

      updateNpcChatSession(
        shouldFetchAi ? { ...advancedSession, aiLoading: true, aiError: null } : advancedSession
      );
      if (!wasMarried && s.vegaMarried) {
        sfx.levelUp(s.sound);
        logWorldEvent(s, 'mission', 'Vega y tú se casaron en secreto');
        showToast('💍 ¡Vega aceptó! Ahora te llamará "Amorcito Hermoso" y te protegerá cada 10s');
      } else {
        sfx.pickup(s.sound);
      }
      saveState(s);
      syncUi();

      if (shouldFetchAi) {
        const withoutFallbackPrompt: NpcConversationSession = {
          ...advancedSession,
          transcript: advancedSession.transcript.slice(0, -1),
        };
        const worldCtx = getWorldDialogueCtx();
        let nextPromptSession: NpcConversationSession | null = null;
        if (titanBridgeClient.isAvailable()) {
          const titanTurn = await tryDelegateNpcDialogueToTitan(
            titanBridgeClient,
            buildNpcDialogueRequestPayload(withoutFallbackPrompt, s, worldCtx),
            2000,
          );
          if (titanTurn) {
            nextPromptSession = applyExternalAiNpcPayload(withoutFallbackPrompt, s, titanTurn, undefined, true);
          }
        }
        if (nextPromptSession) {
          syncDialogueTurnToTitan(nextPromptSession.npcId, nextPromptSession.transcript);
          updateNpcChatSession((curr) => (curr ? nextPromptSession : null));
        } else {
          const aiResult = await requestAiNpcTurn(
            withoutFallbackPrompt,
            s,
            worldCtx
          );
          if (aiResult.ok) {
            syncDialogueTurnToTitan(aiResult.session.npcId, aiResult.session.transcript);
            updateNpcChatSession((curr) => (curr ? aiResult.session : null));
          } else {
            updateNpcChatSession((curr) =>
              curr
                ? {
                    ...advancedSession,
                    aiLoading: false,
                    aiError: null,
                  }
                : null
            );
          }
        }
      }
    },
    [getWorldDialogueCtx, showToast, syncDialogueTurnToTitan, syncUi, titanBridgeClient, updateNpcChatSession]
  );

  const handleNextPausedDialogue = useCallback(() => {
    setDialogueQueue((prev) => prev.slice(1));
  }, []);

  const syncLeaderboard = useCallback(
    async (showFeedback = false) => {
      const s = stateRef.current;
      const currentScore = computeSurvivalScore(s);
      const maxScore = Math.max(s.playerProfile.maxScore, currentScore);
      if (maxScore !== s.playerProfile.maxScore) {
        s.playerProfile.maxScore = maxScore;
        saveProfile(s.playerProfile);
      }

      const titleName = TITLE_MAP[s.activeTitleId]?.name || 'Sin título aún';
      const shipClass = getShipClassName(s.raft.level, s.warshipNuclearShield);
      const unlockedAchievementsPreview = (s.achievementsUnlocked || [])
        .map((id) => ACHIEVEMENTS_CATALOG.find((a) => a.id === id)?.title)
        .filter((v): v is string => Boolean(v))
        .slice(0, 6);
      const unlockedTitlesPreview = (s.unlockedTitles || [])
        .map((id) => TITLE_MAP[id]?.name)
        .filter((v): v is string => Boolean(v))
        .slice(0, 5);

      setLeaderboardLoading(true);
      try {
        const res = await fetch(resolveApiUrl('/api/leaderboard/sync'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: s.playerProfile.id,
            name: s.playerProfile.name,
            country: s.playerProfile.country,
            maxScore,
            currentScore,
            dayCount: s.dayCount,
            level: s.level,
            bounty: computePlayerBounty(s),
            clanTag: s.clan.founded ? s.clan.tag : '',
            titleName,
            shipClass,
            kills: s.stats.kills,
            islandsVisited: s.stats.islandsVisited,
            donorUnlocked: s.donorUnlocked,
            achievementsCount: s.achievementsUnlocked.length,
            titlesCount: s.unlockedTitles.length,
            unlockedAchievementsPreview,
            unlockedTitlesPreview,
          }),
        });
        if (res.ok) {
          const parsed = await readJsonSafe<{ players?: LeaderboardEntry[] }>(res);
          if (parsed.ok && parsed.data && Array.isArray(parsed.data.players)) {
            setLeaderboard(parsed.data.players);
          }
          setIsOnline(true);
          setLastSyncedAt(Date.now());
          setPendingSync(false);
          try {
            localStorage.removeItem('marea_mutante_pending_sync');
          } catch {
            // ignore storage errors
          }
          if (showFeedback) {
            showToast('🌐 Clasificación mundial al día · Puntuación subida');
          }
        } else {
          throw new Error(`HTTP ${res.status}`);
        }
      } catch {
        const reachable = isKnownServerReachable(12_000) || (await probeServerHealth(2400));
        setIsOnline(reachable || (typeof navigator !== 'undefined' ? navigator.onLine : false));
        setPendingSync(true);
        try {
          localStorage.setItem('marea_mutante_pending_sync', '1');
        } catch {
          // ignore storage errors
        }
        setLeaderboard((prev) => {
          const selfEntry: LeaderboardEntry = {
            id: s.playerProfile.id,
            name: s.playerProfile.name,
            country: s.playerProfile.country,
            maxScore,
            currentScore,
            dayCount: s.dayCount,
            level: s.level,
            bounty: computePlayerBounty(s),
            clanTag: s.clan.founded ? s.clan.tag : '',
            titleName,
            shipClass,
            kills: s.stats.kills,
            islandsVisited: s.stats.islandsVisited,
            donorUnlocked: s.donorUnlocked,
            achievementsCount: s.achievementsUnlocked.length,
            titlesCount: s.unlockedTitles.length,
            unlockedAchievementsPreview,
            unlockedTitlesPreview,
            lastSeen: Date.now(),
            activeNow: true,
          };
          const bots = buildPirateBotLeaderboardEntries(s.dayCount);
          const others = prev.filter((p) => p.id !== selfEntry.id && !p.isBot);
          return [selfEntry, ...others, ...bots]
            .sort((a, b) => b.maxScore - a.maxScore)
            .map((entry, idx) =>
              entry.isBot ? { ...entry, botRoleLabel: getActiveRoleLabelByRank(idx) } : entry
            );
        });
        if (showFeedback) {
          showToast('Sin internet: progreso guardado y se subirá al reconectar');
        }
      } finally {
        setLeaderboardLoading(false);
      }
    },
    [showToast]
  );

  const getActiveCulturesList = useCallback((): string[] => {
    const pl = playerRef.current;
    return Array.from(
      new Set(
        islandsRef.current
          .filter((isl) => isl.discovered || Math.hypot(isl.x - pl.x, isl.y - pl.y) < 1800)
          .map((isl) => `${isl.cultureEmblem || ''} ${isl.cultureName || ''}`.trim())
          .filter(Boolean)
      )
    );
  }, []);

  const generateAiNewspaperForDay = useCallback(
    async (dayOverride?: number) => {
      const s = stateRef.current;
      const day = dayOverride ?? s.dayCount;
      const activeCultures = getActiveCulturesList();
      const eventSig = `${day}:${(s.recentEventsLog || []).slice(0, 3).map((e) => e.id).join(',')}`;
      const roomName =
        inMultiplayerRoomRef.current && roomUi.roomName ? roomUi.roomName : null;

      setNewsAiLoading(true);
      setNewsAiError(null);
      const result = await fetchHybridPressEdition(
        s,
        weatherRef.current,
        day,
        activeCultures,
        roomName
      );
      setNewsAiLoading(false);

      lastAiNewsSigRef.current = eventSig;
      s.newspaper = {
        ...result.newspaper,
        unread: s.newspaper?.unread ?? false,
      };
      if (result.timeskipJustTriggered) {
        showToast('⏳ ¡SALTO TEMPORAL (2 AÑOS DESPUÉS)! El Correo del Horizonte publica edición histórica');
      }
      saveState(s);
      syncUi();
      if (inMultiplayerRoomRef.current) {
        const publicOnly = (s.newspaper.articles || []).filter(
          (a) => !a.censoredByMarina || a.truthRevealed
        );
        if (publicOnly.length > 0) {
          multiplayerClientRef.current?.publishRoomNews({
            articles: publicOnly,
            aiSummary: s.newspaper.aiSummary,
            edition: s.newspaper.edition,
          });
        }
      }
    },
    [getActiveCulturesList, roomUi.roomName, showToast, syncUi]
  );

  const publishDailyNewspaper = useCallback(
    (day: number) => {
      const s = stateRef.current;
      if (s.newspaper.lastDayPublished >= day && s.newspaper.articles.length > 0) return;
      const prevTriggered = Boolean(s.pressMeta?.timeskipTriggered);
      const activeCultures = getActiveCulturesList();
      const offlineEdition = buildOfflinePressEdition(s, weatherRef.current, day, activeCultures, true);
      s.newspaper = {
        ...offlineEdition,
        edition: (s.newspaper.edition || 1) + 1,
        unread: true,
        lastDayPublished: day,
      };
      if (!prevTriggered && s.pressMeta?.timeskipTriggered) {
        showToast('⏳ ¡SALTO TEMPORAL (2 AÑOS DESPUÉS)! Revisa El Correo del Horizonte');
      }
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void generateAiNewspaperForDay(day);
      }
    },
    [generateAiNewspaperForDay, getActiveCulturesList, showToast]
  );

  const handleRevealBlackMarketNews = useCallback(
    (articleId: string) => {
      const s = stateRef.current;
      const res = revealBlackMarketArticle(s, articleId);
      showToast(res.message);
      if (res.ok) {
        sfx.chest(s.sound);
        if (res.revealedArticle) {
          pushRoomNewsArticleIfConnected(res.revealedArticle);
        }
        saveState(s);
        syncUi();
      }
    },
    [pushRoomNewsArticleIfConnected, showToast, syncUi]
  );

  const handleResolveAllianceOffer = useCallback(
    (offerId: string, accept: boolean) => {
      const s = stateRef.current;
      const res = resolvePlayerAllianceOffer(s, offerId, accept);
      showToast(res.message);
      if (res.ok) {
        if (res.newsArticle) {
          s.newspaper.articles = [res.newsArticle, ...s.newspaper.articles].slice(0, 8);
          s.newspaper.unread = true;
          pushRoomNewsArticleIfConnected(res.newsArticle);
        }
        if (accept) sfx.levelUp(s.sound);
        saveState(s);
        syncUi();
      }
    },
    [pushRoomNewsArticleIfConnected, showToast, syncUi]
  );

  const openNewspaperModal = useCallback(() => {
    const s = stateRef.current;
    const activeCultures = getActiveCulturesList();
    s.newspaper.unread = false;
    const eventSig = `${s.dayCount}:${(s.recentEventsLog || []).slice(0, 3).map((e) => e.id).join(',')}`;
    const hasOnlineForSig =
      s.newspaper.editionSource === 'online' && lastAiNewsSigRef.current === eventSig;
    if (!hasOnlineForSig || s.newspaper.articles.length === 0 || !s.newspaper.corvusHeadline) {
      const prevTriggered = Boolean(s.pressMeta?.timeskipTriggered);
      const offlineEdition = buildOfflinePressEdition(s, weatherRef.current, s.dayCount, activeCultures, true);
      s.newspaper = {
        ...offlineEdition,
        unread: false,
      };
      if (!prevTriggered && s.pressMeta?.timeskipTriggered) {
        showToast('⏳ ¡SALTO TEMPORAL (2 AÑOS DESPUÉS)! Edición especial desbloqueada');
      }
    }
    saveState(s);
    syncUi();
    setNewspaperOpen(true);
    if (!hasOnlineForSig && (typeof navigator === 'undefined' || navigator.onLine)) {
      void generateAiNewspaperForDay(s.dayCount);
    }
  }, [generateAiNewspaperForDay, getActiveCulturesList, showToast, syncUi]);

  const saveCheckpoint = useCallback(
    (labelOverride?: string) => {
      const s = stateRef.current;
      const pl = playerRef.current;
      const raft = raftRef.current;
      const isl = islandsRef.current.find((x) => pointInIsland(pl.x, pl.y, x));
      const label =
        labelOverride ||
        (isl ? isl.name : getShipClassName(raft.level));

      s.checkpoint = {
        x: pl.x,
        y: pl.y,
        raftX: raft.x,
        raftY: raft.y,
        islandId: isl?.id || null,
        label,
        savedDay: s.dayCount,
      };
      saveState(s);
      syncUi();
      showToast(`Punto de control guardado: ${label}`);
    },
    [showToast, syncUi]
  );

  const unlockTitle = useCallback(
    (titleId: string, customReason?: string) => {
      const s = stateRef.current;
      if (!s.titleUnlockLog) s.titleUnlockLog = {};
      const t = TITLE_MAP[titleId];
      if (!s.titleUnlockLog[titleId]) {
        s.titleUnlockLog[titleId] = `Día ${s.dayCount}: ${customReason || t?.requirementText || 'Desbloqueado'}`;
      }
      if (s.unlockedTitles.includes(titleId)) return;
      s.unlockedTitles.push(titleId);
      s.activeTitleId = titleId;
      if (t) {
        showToast(`¡Nuevo Título [${t.tier.toUpperCase()}]: ${t.name}!`);
        sfx.levelUp(s.sound);
      }
    },
    [showToast]
  );

  const checkTitlesAndAchievements = useCallback(() => {
    const s = stateRef.current;
    const completedMissionsCount = s.storyMissions.filter((m) => m.status === 'completed').length;
    const claimedBountiesCount = s.pirateBounties.filter((b) => b.claimed).length;
    const hakiCombined =
      (s.haki?.armamentLv || 0) + (s.haki?.observationLv || 0) + (s.haki?.conquerorLv || 0);
    const unlockedCrewCount = s.survivors.filter((sv) => sv.unlocked).length;
    const specialIslandsCount = (s.unlockedSpecialIslands || []).length;
    const mysteriesCount = (s.discoveredMysteries || []).length;
    const ownsSzsRelic =
      getRelicTotals(s).hasSZS || s.relicsOwned.some((rid) => RELIC_MAP[rid]?.rank === 'SZS');

    if (s.dayCount >= 4 && s.stats.islandsVisited >= 4 && s.stats.kills >= 25) {
      unlockTitle('title_naufrago');
    }
    if (s.stats.islandsVisited >= 10) unlockTitle('title_cartografo_alba');
    if (claimedBountiesCount >= 3 || s.stats.bountiesClaimed >= 3) unlockTitle('title_cazador_carteles');
    if (s.ownedWeapons.length >= 12) unlockTitle('title_forjador_armero');
    if (mysteriesCount >= 6) unlockTitle('title_sabio_monolitos');
    if (s.raft.level >= 8 && (s.raft.shieldLevel || 0) >= 2) unlockTitle('title_capitan_guerra');
    if (s.stats.banditKills >= 120) unlockTitle('title_azote_corsarios');
    if (s.bounty >= 200_000_000) unlockTitle('title_supernova_mar');
    if (s.relicsOwned.length >= 8) unlockTitle('title_coleccionista_reliquias');
    if (s.relicsOwned.length >= 15) unlockTitle('title_maestro_reliquias_15');
    if (unlockedCrewCount >= 8) unlockTitle('title_comandante_alba');
    if (
      s.survivors.some((sv) => sv.id === 'kiko' && sv.unlocked) &&
      s.storyMissions.some((m) => m.id === 'm2_piratas' && m.status === 'completed')
    ) {
      unlockTitle('title_carpintero_water7');
    }
    if (
      s.survivors.some((sv) => sv.id === 'broko' && sv.unlocked) ||
      s.storyMissions.some((m) => m.id === 'm5b_broko_huesos' && m.status === 'completed')
    ) {
      unlockTitle('title_musico_sombras');
    }
    if (
      (s.revolutionaryOps?.momentum || 0) >= 80 &&
      s.storyMissions.some((m) => m.id === 'm7_alianza_revolucionaria' && m.status === 'completed')
    ) {
      unlockTitle('title_aliado_revolucion');
    }
    if ((s.stats.marineBasesCleared || 0) >= 4) unlockTitle('title_rompe_cuarteles');
    if (s.clan.founded && s.clan.level >= 5) unlockTitle('title_senor_clan');
    if (s.stats.warsWon >= 6 && s.stats.islandWarsWon >= 3) unlockTitle('title_conquistador_islas');
    if ((s.stats.elderLeviathansKilled || 0) >= 2) unlockTitle('title_matador_ancianos');
    if ((s.stats.celestialForged || 0) >= 2) unlockTitle('title_forjador_celestial');
    if (
      s.family.children.length >= 2 &&
      s.dayCount >= 25 &&
      Boolean(s.hqIslandId || s.islandStructures.some((st) => st.kind === 'shelter' || st.kind === 'hq'))
    ) {
      unlockTitle('title_patriarca_mar');
    }
    if (s.donorUnlocked) unlockTitle('title_mecenas_cenizas');
    if (completedMissionsCount >= 10) unlockTitle('title_testigo_cenizas');
    if (s.dayCount >= 100) unlockTitle('title_centenario_mar');
    if (s.haki?.unlocked && hakiCombined >= 15) unlockTitle('title_maestro_haki');
    if (specialIslandsCount >= 6) unlockTitle('title_explorador_mitico');
    if (ownsSzsRelic) unlockTitle('title_leyenda_szs');
    if (s.bounty >= 750_000_000 && s.level >= 25) unlockTitle('title_yonko_marea');
    if (s.ancientWeaponAwakened && s.warshipNuclearShield) unlockTitle('title_despertar_aegis');
    if (completedMissionsCount >= STORY_MISSIONS_CATALOG.length || s.onePieceWinner?.winnerId === s.playerProfile.id) {
      unlockTitle('title_rey_one_pice');
    }

    for (const ach of ACHIEVEMENTS_CATALOG) {
      if (s.achievementsUnlocked.includes(ach.id)) continue;
      const val =
        ach.statKey === 'weaponsOwned'
          ? s.ownedWeapons.length
          : ach.statKey === 'destinyUnlocked'
            ? s.destinyUnlocked.length
            : ach.statKey === 'level'
              ? s.level
              : ach.statKey === 'dayCount'
                ? s.dayCount
                : ach.statKey === 'bountyMillions'
                  ? Math.floor(s.bounty / 1_000_000)
                  : ach.statKey === 'nuclearShieldReady'
                    ? s.warshipNuclearShield
                      ? 1
                      : 0
                    : ach.statKey === 'relicsOwned'
                      ? s.relicsOwned.length
                      : ach.statKey === 'specialIslandsUnlocked'
                        ? specialIslandsCount
                        : ach.statKey === 'bountiesClaimed'
                          ? Math.max(claimedBountiesCount, s.stats.bountiesClaimed || 0)
                          : ach.statKey === 'survivorsUnlocked'
                            ? unlockedCrewCount
                            : ach.statKey === 'marineBasesCleared'
                              ? s.stats.marineBasesCleared || 0
                              : ach.statKey === 'mysteriesFound'
                                ? mysteriesCount
                                : ach.statKey === 'raftLevel'
                                  ? s.raft.level
                                  : ach.statKey === 'storyMissionsCompleted'
                                    ? completedMissionsCount
                                    : ach.statKey === 'hakiTotalLevel'
                                      ? hakiCombined
                                      : s.stats[ach.statKey] || 0;
      if (val >= ach.target) {
        s.achievementsUnlocked.push(ach.id);
        s.fame += 90;
        s.resources.oro += 4;
        if (
          ach.statKey === 'warsWon' ||
          ach.statKey === 'destinyUnlocked' ||
          ach.statKey === 'marineBasesCleared' ||
          ach.statKey === 'relicsOwned'
        ) {
          s.resources.cri += 1;
        }
        showToast(`Logro desbloqueado: ${ach.title}`);
        sfx.chest(s.sound);
      }
    }
  }, [showToast, unlockTitle]);

  const grantXpAndFame = useCallback(
    (xpGain: number, fameGain: number) => {
      const s = stateRef.current;
      const robinaBonus = getSurvivorLevel(s, 'robina') * 0.05;
      const fameMult =
        1 +
        (hasDestiny(s, 'alquimia_t4') ? DESTINY_MODIFIERS.alquimia_t4_fame : 0) +
        (hasDestiny(s, 'alquimia_master') ? DESTINY_MODIFIERS.alquimia_master_fame : 0) +
        robinaBonus;
      s.xp += xpGain;
      s.fame += Math.round(fameGain * fameMult);
      while (s.xp >= s.nextXp) {
        s.xp -= s.nextXp;
        s.level += 1;
        s.nextXp = Math.round(s.nextXp * 1.35);
        s.maxHp = computeEffectiveMaxHp(s);
        s.hp = s.maxHp;
        s.fame += 45;
        showToast(`¡Subiste a Nivel ${s.level}! (+45 Fama)`);
        sfx.levelUp(s.sound);
      }
      checkTitlesAndAchievements();
    },
    [checkTitlesAndAchievements, showToast]
  );

  const tryAwardRelic = useCallback(
    (isAbyssalOrBoss: boolean, x: number, y: number) => {
      const s = stateRef.current;
      const luck =
        (hasDestiny(s, 'alquimia_t4') ? DESTINY_MODIFIERS.alquimia_t4_relicLuck : 0) +
        (s.craftedTech.includes('tech_radar') ? 0.2 : 0);
      const relic = rollOldWorldRelic(luck, isAbyssalOrBoss, s.relicsOwned);
      if (!relic) return;

      if (!s.relicsOwned.includes(relic.id)) {
        s.relicsOwned.push(relic.id);
        if (s.equippedRelics.length < getMaxRelicSlots(s)) {
          s.equippedRelics.push(relic.id);
        }
        const prefix = relic.rank === 'SZS' ? '¡MILAGRO SZS!' : `Reliquia [${relic.rank}]`;
        showToast(`${prefix}: ${relic.name}`);
        pushPop(x, y - 34, `[${relic.rank}] ${relic.name}`, getRelicRankColor(relic.rank));
        sfx.levelUp(s.sound);
        checkTitlesAndAchievements();
      } else {
        s.fame += 35;
        s.resources.oro += 2;
        pushPop(x, y - 28, 'Reliquia repetida → +2 Oro', '#fbbf24');
      }
    },
    [checkTitlesAndAchievements, pushPop, showToast]
  );

  const spawnFloatingDrop = useCallback((x: number, y: number, key: ResourceKey, amount: number) => {
    const meta: Record<ResourceKey, { label: string; color: string }> = {
      mad: { label: 'MAD', color: '#e09f3e' },
      cht: { label: 'CHT', color: '#90e0ef' },
      agu: { label: 'AGU', color: '#38bdf8' },
      pez: { label: 'PEZ', color: '#facc15' },
      veg: { label: 'VEG', color: '#4ade80' },
      gui: { label: 'GUI', color: '#34d399' },
      oro: { label: 'ORO', color: '#fbbf24' },
      car: { label: 'CAR', color: '#a8a29e' },
      hie: { label: 'HIE', color: '#e2e8f0' },
      tit: { label: 'TIT', color: '#60a5fa' },
      cri: { label: 'CRI', color: '#c084fc' },
      tec: { label: 'TEC', color: '#22d3ee' },
      nuc_frag: { label: 'F.NUC', color: '#a3e635' },
      cel_frag: { label: 'F.CEL', color: '#38f8e2' },
      alc: { label: 'ALC', color: '#f59e0b' },
      mad_adan: { label: 'ADÁN', color: '#f59e0b' },
      frag_epico: { label: 'F.EPICO', color: '#c084fc' },
      frag_legendario: { label: 'F.LEG', color: '#fbbf24' },
      frag_divino: { label: 'F.DIV', color: '#38f8e2' },
    };
    const m = meta[key];
    const connectedRoom = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
    const maxLocalDrops = connectedRoom ? 64 : 28;
    if (dropsRef.current.length >= maxLocalDrops) {
      const evictIdx = dropsRef.current.findIndex((d) => d.kind !== 'devil_fruit');
      if (evictIdx >= 0) dropsRef.current.splice(evictIdx, 1);
      else return;
    }
    const dropObj: FloatingDrop = {
      id: eid++,
      kind: 'resource',
      resourceKey: key,
      amount,
      label: `+${amount} ${m.label}`,
      color: m.color,
      x,
      y,
      vx: (Math.random() - 0.5) * 16,
      vy: (Math.random() - 0.5) * 16,
      bob: Math.random() * 6,
      age: 0,
      maxAge: 52,
    };
    if (connectedRoom || roomTeamAgentRef.current.isImportantDrop(dropObj)) {
      roomTeamAgentRef.current.ensureDropSyncId(
        dropObj,
        multiplayerClientRef.current?.getLocalPlayerId() || stateRef.current.playerProfile.id
      );
    }
    dropsRef.current.push(dropObj);
    if (connectedRoom) {
      multiplayerClientRef.current!.spawnRoomDrop(dropObj);
    }
  }, []);

  const getSyncedIslandIndex = useCallback(() => {
    const arr = islandsRef.current;
    const len = arr.length;
    const firstId = len > 0 ? arr[0].id : '';
    const lastId = len > 0 ? arr[len - 1].id : '';
    const cached = islandIndexRef.current;
    if (
      cached &&
      cached.arrRef === arr &&
      cached.len === len &&
      cached.firstId === firstId &&
      cached.lastId === lastId
    ) {
      return cached;
    }
    const byId = new Map<string, IslandEntity>();
    const byChunk = new Map<string, IslandEntity[]>();
    for (let i = 0; i < len; i++) {
      const isl = arr[i];
      byId.set(isl.id, isl);
      const ck = `${Math.floor(isl.x / CHUNK_SIZE)},${Math.floor(isl.y / CHUNK_SIZE)}`;
      let bucket = byChunk.get(ck);
      if (!bucket) {
        bucket = [];
        byChunk.set(ck, bucket);
      }
      bucket.push(isl);
    }
    const next = { arrRef: arr, len, firstId, lastId, byId, byChunk };
    islandIndexRef.current = next;
    return next;
  }, []);

  const getIslandByIdFast = useCallback(
    (id: string): IslandEntity | undefined => getSyncedIslandIndex().byId.get(id),
    [getSyncedIslandIndex]
  );

  const collectNearbyChunkIslands = useCallback(
    (wx: number, wy: number, chunkRadius = 1): IslandEntity[] => {
      const { byChunk } = getSyncedIslandIndex();
      const cx = Math.floor(wx / CHUNK_SIZE);
      const cy = Math.floor(wy / CHUNK_SIZE);
      const out: IslandEntity[] = [];
      for (let dcx = -chunkRadius; dcx <= chunkRadius; dcx++) {
        for (let dcy = -chunkRadius; dcy <= chunkRadius; dcy++) {
          const bucket = byChunk.get(`${cx + dcx},${cy + dcy}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            out.push(bucket[i]);
          }
        }
      }
      return out;
    },
    [getSyncedIslandIndex]
  );

  const collectNearbyChunkIslandsInto = useCallback(
    (wx: number, wy: number, chunkRadius: number, out: IslandEntity[]): IslandEntity[] => {
      out.length = 0;
      const { byChunk } = getSyncedIslandIndex();
      const cx = Math.floor(wx / CHUNK_SIZE);
      const cy = Math.floor(wy / CHUNK_SIZE);
      for (let dcx = -chunkRadius; dcx <= chunkRadius; dcx++) {
        for (let dcy = -chunkRadius; dcy <= chunkRadius; dcy++) {
          const bucket = byChunk.get(`${cx + dcx},${cy + dcy}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            out.push(bucket[i]);
          }
        }
      }
      return out;
    },
    [getSyncedIslandIndex]
  );

  const findIslandContainingPoint = useCallback(
    (wx: number, wy: number): IslandEntity | undefined => {
      const { byChunk } = getSyncedIslandIndex();
      const cx = Math.floor(wx / CHUNK_SIZE);
      const cy = Math.floor(wy / CHUNK_SIZE);
      for (let dcx = -1; dcx <= 1; dcx++) {
        for (let dcy = -1; dcy <= 1; dcy++) {
          const bucket = byChunk.get(`${cx + dcx},${cy + dcy}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const isl = bucket[i];
            if (pointInIsland(wx, wy, isl)) return isl;
          }
        }
      }
      return undefined;
    },
    [getSyncedIslandIndex]
  );

  const isPointInSafeZoneIslandFast = useCallback(
    (wx: number, wy: number): IslandEntity | null => {
      const { byChunk } = getSyncedIslandIndex();
      const cx = Math.floor(wx / CHUNK_SIZE);
      const cy = Math.floor(wy / CHUNK_SIZE);
      for (let dcx = -1; dcx <= 1; dcx++) {
        for (let dcy = -1; dcy <= 1; dcy++) {
          const bucket = byChunk.get(`${cx + dcx},${cy + dcy}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const isl = bucket[i];
            if (getIslandFactionControl(isl) === 'neutral_safe' && pointInIsland(wx, wy, isl)) {
              return isl;
            }
          }
        }
      }
      return null;
    },
    [getSyncedIslandIndex]
  );

  const resolveNearbyIslandBoundary = useCallback(
    (wx: number, wy: number, pad: number): { x: number; y: number; collided: boolean } => {
      const { byChunk } = getSyncedIslandIndex();
      const cx = Math.floor(wx / CHUNK_SIZE);
      const cy = Math.floor(wy / CHUNK_SIZE);
      let nx = wx;
      let ny = wy;
      let collided = false;
      for (let dcx = -1; dcx <= 1; dcx++) {
        for (let dcy = -1; dcy <= 1; dcy++) {
          const bucket = byChunk.get(`${cx + dcx},${cy + dcy}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const isl = bucket[i];
            const maxR = isl.radius * 1.3 + pad;
            const dx = nx - isl.x;
            const dy = ny - isl.y;
            const d2 = dx * dx + dy * dy;
            if (d2 > maxR * maxR) continue;
            const dist = Math.sqrt(d2);
            const edgeR = getIslandRadiusAtAngle(isl, dx, dy) + pad;
            if (dist < edgeR) {
              collided = true;
              const safeDist = Math.max(0.001, dist);
              nx = isl.x + (dx / safeDist) * edgeR;
              ny = isl.y + (dy / safeDist) * edgeR;
            }
          }
        }
      }
      return { x: nx, y: ny, collided };
    },
    [getSyncedIslandIndex]
  );

  const isPointInSanctuaryOrSafeZone = useCallback((x: number, y: number): boolean => {
    if (isPointInSafeZoneIslandFast(x, y)) return true;
    const s = stateRef.current;
    const structs = s.islandStructures;
    for (let i = 0; i < structs.length; i++) {
      const st = structs[i];
      if (st.hp !== undefined && st.hp <= 0) continue;
      if (st.kind !== 'shelter' && st.kind !== 'hq' && st.kind !== 'nuclear_bunker') continue;
      const dx = st.x - x;
      const dy = st.y - y;
      if (dx * dx + dy * dy <= 8464 && isBotStructureFriendly(st, s)) {
        return true;
      }
    }
    return false;
  }, [isPointInSafeZoneIslandFast]);

  const getOceanDriftAt = useCallback((x: number, y: number, worldTime: number) => {
    // Deterministic ocean currents + periodic maelstrom vortexes every 1450px
    const curVx = Math.sin(y * 0.0018 + worldTime * 0.14) * 14;
    const curVy = Math.cos(x * 0.0018 - worldTime * 0.11) * 12;
    const cellSize = 1450;
    const cx = Math.round(x / cellSize) * cellSize;
    const cy = Math.round(y / cellSize) * cellSize;
    let inMaelstrom = false;
    let swirlVx = 0;
    let swirlVy = 0;
    if (Math.hypot(cx, cy) > 950) {
      const mx = cx + Math.sin(cx * 0.013 + cy * 0.017) * 260;
      const my = cy + Math.cos(cx * 0.019 - cy * 0.011) * 260;
      const dx = mx - x;
      const dy = my - y;
      const d = Math.hypot(dx, dy);
      if (d < 250 && d > 18) {
        inMaelstrom = true;
        const factor = (250 - d) / 250;
        const ang = Math.atan2(dy, dx);
        const tangent = ang + Math.PI * 0.42;
        swirlVx = (Math.cos(tangent) * 65 + (dx / d) * 24) * factor;
        swirlVy = (Math.sin(tangent) * 65 + (dy / d) * 24) * factor;
      }
    }
    return {
      vx: curVx + swirlVx,
      vy: curVy + swirlVy,
      inMaelstrom,
    };
  }, []);

  const checkWantedPosterMilestone = useCallback(() => {
    const s = stateRef.current;
    const bVal = computePlayerBounty(s);
    const thresholds = [10_000_000, 50_000_000, 150_000_000, 500_000_000, 1_500_000_000];
    let newTier = 0;
    for (let i = 0; i < thresholds.length; i++) {
      if (bVal >= thresholds[i]) newTier = i + 1;
    }
    const prevTier = s.wantedRankTier || 0;
    if (newTier > prevTier) {
      s.wantedRankTier = newTier;
      const label =
        bVal >= 1_000_000_000
          ? `${(bVal / 1_000_000_000).toFixed(2)}B`
          : `${Math.round(bVal / 1_000_000)}M`;
      showToast(`📜 ¡NUEVO CARTEL DE SE BUSCA! Recompensa: ${label} Berries`);
      sfx.warHorn(s.sound);
      logWorldEvent(
        s,
        'marina',
        `El Correo del Horizonte elevó la recompensa de ${s.playerProfile.name} a ${label} Berries`
      );
      const wantedArticle: NewsArticle = {
        id: `wanted_${newTier}_${s.dayCount}`,
        category: 'PELIGRO',
        headline: `¡CARTEL ACTUALIZADO: ${s.playerProfile.name} alcanza ${label} B!`,
        body: `La Marina reimprimió el cartel oficial de Se Busca por todo One Pice. Capítulos locales y Almirantes vigilan la ruta del capitán.`,
        day: s.dayCount,
      };
      s.newspaper.articles.unshift(wantedArticle);
      s.newspaper.articles = s.newspaper.articles.slice(0, 6);
      s.newspaper.unread = true;
      pushRoomNewsArticleIfConnected(wantedArticle);
    }
  }, [pushRoomNewsArticleIfConnected, showToast]);

  const grantHakiXp = useCallback(
    (amount: number) => {
      const s = stateRef.current;
      if (!s.haki) s.haki = createInitialHakiState();
      s.haki.xp += amount;
      if (
        !s.haki.unlocked &&
        canAwakenHakiWithGates(s).allowed
      ) {
        s.haki.unlocked = true;
        s.haki.observationLv = Math.max(1, s.haki.observationLv);
        s.haki.armamentLv = Math.max(1, s.haki.armamentLv);
        if (
          getHakiBranchGateStatus(s, 'conqueror', 0).allowed
        ) {
          s.haki.conquerorLv = Math.max(1, s.haki.conquerorLv);
        }
        sfx.levelUp(s.sound);
        showToast('⚡ ¡Has despertado el Haki! Entrena Observación, Armadura y Conquistador en Tripulación');
        logWorldEvent(s, 'combat', `${s.playerProfile.name} despertó el dominio del Haki en alta mar`);
      } else if (
        s.haki.unlocked &&
        s.haki.conquerorLv === 0 &&
        getHakiBranchGateStatus(s, 'conqueror', 0).allowed
      ) {
        s.haki.conquerorLv = 1;
        sfx.levelUp(s.sound);
        showToast('👑 ¡Despertaste el Haki del Conquistador [Tecla H]!');
      }
    },
    [showToast]
  );

  const spawnEnemyNear = useCallback(
    (
      kind: EnemyKind,
      spawnX?: number,
      spawnY?: number,
      storyMissionId?: StoryMissionId,
      rankMult = 1,
      territoryOpts?: {
        homeX?: number;
        homeY?: number;
        homeIslandId?: string;
        dnaBiome?: string;
        territoryRadius?: number;
        noTerritory?: boolean;
        syncId?: string;
        forceLocal?: boolean;
        skipPush?: boolean;
      }
    ): EnemyEntity | null => {
      const s = stateRef.current;
      const inRoom = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
      if (!territoryOpts?.forceLocal && inRoom && territoryOpts?.syncId) {
        if (
          roomEnemiesCoordRef.current.isRecentlyDefeated(territoryOpts.syncId) ||
          enemiesRef.current.some((ex) => ex.syncId === territoryOpts.syncId)
        ) {
          return null;
        }
      }
      const diff = getDifficultyModifiers(s.difficulty);
      const angle = Math.random() * Math.PI * 2;
      const isLevi =
        kind === 'leviathan' ||
        kind === 'leviathan_baby' ||
        kind === 'leviathan_adult' ||
        kind === 'leviathan_elder';
      const isBigBossKind =
        kind === 'bandit_boss' ||
        kind === 'kraken' ||
        kind === 'hacker_corsair' ||
        kind === 'cross_guild_enforcer' ||
        kind.startsWith('abysmal_');
      const dist = isLevi ? 540 + Math.random() * 150 : isBigBossKind ? 480 + Math.random() * 130 : 390 + Math.random() * 140;
      const x = spawnX ?? playerRef.current.x + Math.cos(angle) * dist;
      const y = spawnY ?? playerRef.current.y + Math.sin(angle) * dist;

      const directorScaling = getBalanceDirectorEnemyScaling(s, {
        kind,
        x,
        y,
        rankMult,
        difficultyHpMult: diff.enemyHpMult,
        difficultyDmgMult: diff.enemyDmgMult,
        difficultySpeedMult: diff.enemySpeedMult,
      });
      const hpScale = directorScaling.hpMult;
      const dmgScale = directorScaling.dmgMult;
      const spdMult = directorScaling.speedMult;

      const templates: Record<
        EnemyKind,
        Omit<
          EnemyEntity,
          | 'id'
          | 'x'
          | 'y'
          | 'vx'
          | 'vy'
          | 'cd'
          | 'hitT'
          | 'gaitPhase'
          | 'onLand'
          | 'boardedRaft'
          | 'parkedBoat'
          | 'stealProgress'
          | 'stolenBag'
        >
      > = {
        bandit_grunt: {
          kind: 'bandit_grunt',
          name: 'Corsario Raso',
          isBandit: true,
          isThief: false,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(48 * hpScale),
          maxHp: Math.round(48 * hpScale),
          dmg: Math.round(10 * dmgScale),
          speed: 96 * spdMult,
          radius: 14,
          color: '#fb7185',
          fameReward: 22,
        },
        bandit_thief: {
          kind: 'bandit_thief',
          name: 'Bandido Ladrón',
          isBandit: true,
          isThief: true,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(42 * hpScale),
          maxHp: Math.round(42 * hpScale),
          dmg: Math.round(7 * dmgScale),
          speed: 112 * spdMult,
          radius: 13,
          color: '#f59e0b',
          fameReward: 28,
        },
        bandit_gunner: {
          kind: 'bandit_gunner',
          name: 'Mosquetero Pirata',
          isBandit: true,
          isThief: false,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(54 * hpScale),
          maxHp: Math.round(54 * hpScale),
          dmg: Math.round(13 * dmgScale),
          speed: 82 * spdMult,
          radius: 14,
          color: '#e11d48',
          fameReward: 30,
        },
        bandit_boss: {
          kind: 'bandit_boss',
          name: 'Capitán Barbarroja',
          isBandit: true,
          isThief: false,
          isBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(175 * hpScale),
          maxHp: Math.round(175 * hpScale),
          dmg: Math.round(18 * dmgScale),
          speed: 90 * spdMult,
          radius: 22,
          color: '#be123c',
          fameReward: 115,
        },
        crab: {
          kind: 'crab',
          name: 'Cangrejo Acorazado',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: true,
          isLargeMonster: false,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(44 * hpScale),
          maxHp: Math.round(44 * hpScale),
          dmg: Math.round(9 * dmgScale),
          speed: 84 * spdMult,
          radius: 14,
          color: '#ef4444',
          fameReward: 18,
        },
        jelly: {
          kind: 'jelly',
          name: 'Medusa Eléctrica',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: true,
          isLargeMonster: false,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(38 * hpScale),
          maxHp: Math.round(38 * hpScale),
          dmg: Math.round(11 * dmgScale),
          speed: 90 * spdMult,
          radius: 13,
          color: '#c084fc',
          fameReward: 20,
        },
        shark: {
          kind: 'shark',
          name: 'Tiburón Abisal',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(85 * hpScale),
          maxHp: Math.round(85 * hpScale),
          dmg: Math.round(16 * dmgScale),
          speed: 118 * spdMult,
          radius: 17,
          color: '#38bdf8',
          fameReward: 34,
        },
        kraken: {
          kind: 'kraken',
          name: 'Kraken de Guerra',
          isBandit: false,
          isThief: false,
          isBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(200 * hpScale),
          maxHp: Math.round(200 * hpScale),
          dmg: Math.round(20 * dmgScale),
          speed: 82 * spdMult,
          radius: 24,
          color: '#f97316',
          fameReward: 140,
        },
        leviathan: {
          kind: 'leviathan',
          name: 'Rey del Mar Abisal',
          isBandit: false,
          isThief: false,
          isBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: true,
          leviathanStage: 'adult',
          provoked: false,
          hp: Math.round(780 * hpScale),
          maxHp: Math.round(780 * hpScale),
          dmg: Math.round(36 * dmgScale),
          speed: 62 * spdMult,
          radius: 210,
          color: '#0e7490',
          fameReward: 600,
        },
        leviathan_baby: {
          kind: 'leviathan_baby',
          name: 'Cría de Rey del Mar',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: true,
          leviathanStage: 'baby',
          provoked: false,
          hp: Math.round(280 * hpScale),
          maxHp: Math.round(280 * hpScale),
          dmg: Math.round(15 * dmgScale),
          speed: 78 * spdMult,
          radius: 76,
          color: '#22d3ee',
          fameReward: 140,
        },
        leviathan_adult: {
          kind: 'leviathan_adult',
          name: 'Rey del Mar Adulto',
          isBandit: false,
          isThief: false,
          isBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: true,
          leviathanStage: 'adult',
          provoked: false,
          hp: Math.round(780 * hpScale),
          maxHp: Math.round(780 * hpScale),
          dmg: Math.round(36 * dmgScale),
          speed: 64 * spdMult,
          radius: 215,
          color: '#0e7490',
          fameReward: 620,
        },
        leviathan_elder: {
          kind: 'leviathan_elder',
          name: 'Rey del Mar Anciano Horror',
          isBandit: false,
          isThief: false,
          isBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: true,
          leviathanStage: 'elder',
          provoked: false,
          hp: Math.round(1550 * hpScale),
          maxHp: Math.round(1550 * hpScale),
          dmg: Math.round(54 * dmgScale),
          speed: 54 * spdMult,
          radius: 365,
          color: '#312e81',
          fameReward: 1600,
        },
        zombie_walker: {
          kind: 'zombie_walker',
          name: 'Ahogado Putrefacto',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          isZombie: true,
          provoked: true,
          hp: Math.round(52 * hpScale),
          maxHp: Math.round(52 * hpScale),
          dmg: Math.round(11 * dmgScale),
          speed: 74 * spdMult,
          radius: 14,
          color: '#65a30d',
          fameReward: 20,
        },
        zombie_brute: {
          kind: 'zombie_brute',
          name: 'Bruto Necrótico',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: true,
          isLeviathan: false,
          isZombie: true,
          provoked: true,
          hp: Math.round(115 * hpScale),
          maxHp: Math.round(115 * hpScale),
          dmg: Math.round(19 * dmgScale),
          speed: 66 * spdMult,
          radius: 19,
          color: '#4d7c0f',
          fameReward: 42,
        },
        zombie_spitter: {
          kind: 'zombie_spitter',
          name: 'Escupidor Tóxico',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          isZombie: true,
          provoked: true,
          hp: Math.round(46 * hpScale),
          maxHp: Math.round(46 * hpScale),
          dmg: Math.round(13 * dmgScale),
          speed: 80 * spdMult,
          radius: 13,
          color: '#a3e635',
          fameReward: 28,
        },
        hacker_jammer: {
          kind: 'hacker_jammer',
          name: 'Hacker Saboteador',
          isBandit: true,
          isThief: true,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          isHacker: true,
          rangedShotKind: 'shock',
          provoked: true,
          hp: Math.round(62 * hpScale),
          maxHp: Math.round(62 * hpScale),
          dmg: Math.round(14 * dmgScale),
          speed: 105 * spdMult,
          radius: 14,
          color: '#22d3ee',
          fameReward: 40,
        },
        hacker_siphoner: {
          kind: 'hacker_siphoner',
          name: 'Dron Sifón EMP',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          isHacker: true,
          rangedShotKind: 'shock',
          provoked: true,
          hp: Math.round(48 * hpScale),
          maxHp: Math.round(48 * hpScale),
          dmg: Math.round(12 * dmgScale),
          speed: 122 * spdMult,
          radius: 13,
          color: '#38bdf8',
          fameReward: 34,
        },
        hacker_corsair: {
          kind: 'hacker_corsair',
          name: 'Corsario Ciber-Pirata',
          isBandit: true,
          isThief: false,
          isBoss: true,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          isHacker: true,
          rangedShotKind: 'shock',
          provoked: true,
          hp: Math.round(280 * hpScale),
          maxHp: Math.round(280 * hpScale),
          dmg: Math.round(24 * dmgScale),
          speed: 96 * spdMult,
          radius: 22,
          color: '#06b6d4',
          fameReward: 185,
        },
        abysmal_eel: {
          kind: 'abysmal_eel',
          name: 'Anguila Voltáica Abisal',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: false,
          rangedShotKind: 'shock',
          provoked: true,
          hp: Math.round(240 * hpScale),
          maxHp: Math.round(240 * hpScale),
          dmg: Math.round(20 * dmgScale),
          speed: 112 * spdMult,
          radius: 21,
          color: '#22d3ee',
          fameReward: 120,
        },
        abysmal_knight: {
          kind: 'abysmal_knight',
          name: 'Caballero del Coral Negro',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: true,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(285 * hpScale),
          maxHp: Math.round(285 * hpScale),
          dmg: Math.round(22 * dmgScale),
          speed: 106 * spdMult,
          radius: 22,
          color: '#6d28d9',
          fameReward: 135,
        },
        abysmal_siren: {
          kind: 'abysmal_siren',
          name: 'Sirena Espectral',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: true,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'sonic',
          provoked: true,
          hp: Math.round(260 * hpScale),
          maxHp: Math.round(260 * hpScale),
          dmg: Math.round(21 * dmgScale),
          speed: 108 * spdMult,
          radius: 20,
          color: '#a855f7',
          fameReward: 130,
        },
        abysmal_warden: {
          kind: 'abysmal_warden',
          name: 'Guardián del Abismo',
          isBandit: false,
          isThief: false,
          isBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(620 * hpScale),
          maxHp: Math.round(620 * hpScale),
          dmg: Math.round(32 * dmgScale),
          speed: 78 * spdMult,
          radius: 32,
          color: '#4338ca',
          fameReward: 270,
        },
        abysmal_angler: {
          kind: 'abysmal_angler',
          name: 'Rape Abismal',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(310 * hpScale),
          maxHp: Math.round(310 * hpScale),
          dmg: Math.round(23 * dmgScale),
          speed: 94 * spdMult,
          radius: 24,
          color: '#7c3aed',
          fameReward: 145,
        },
        abysmal_golem: {
          kind: 'abysmal_golem',
          name: 'Gólem Basáltico Abisal',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(420 * hpScale),
          maxHp: Math.round(420 * hpScale),
          dmg: Math.round(27 * dmgScale),
          speed: 70 * spdMult,
          radius: 28,
          color: '#1e1b4b',
          fameReward: 175,
        },
        abysmal_empress: {
          kind: 'abysmal_empress',
          name: 'Emperatriz del Vacío',
          isBandit: false,
          isThief: false,
          isBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: false,
          rangedShotKind: 'sonic',
          provoked: true,
          hp: Math.round(980 * hpScale),
          maxHp: Math.round(980 * hpScale),
          dmg: Math.round(42 * dmgScale),
          speed: 90 * spdMult,
          radius: 34,
          color: '#c026d3',
          fameReward: 480,
        },
        abysmal_behemoth: {
          kind: 'abysmal_behemoth',
          name: 'Behemot Abisal',
          isBandit: false,
          isThief: false,
          isBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(840 * hpScale),
          maxHp: Math.round(840 * hpScale),
          dmg: Math.round(38 * dmgScale),
          speed: 72 * spdMult,
          radius: 36,
          color: '#be185d',
          fameReward: 380,
        },
        abysmal_necromancer: {
          kind: 'abysmal_necromancer',
          name: 'Nigromante de la Fosa',
          isBandit: false,
          isThief: false,
          isBoss: true,
          isAquatic: false,
          isLargeMonster: true,
          isLeviathan: false,
          rangedShotKind: 'necrotic',
          provoked: true,
          hp: Math.round(680 * hpScale),
          maxHp: Math.round(680 * hpScale),
          dmg: Math.round(33 * dmgScale),
          speed: 82 * spdMult,
          radius: 28,
          color: '#4c1d95',
          fameReward: 320,
        },
        abysmal_hydra: {
          kind: 'abysmal_hydra',
          name: 'Hidra de la Fosa',
          isBandit: false,
          isThief: false,
          isBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(720 * hpScale),
          maxHp: Math.round(720 * hpScale),
          dmg: Math.round(34 * dmgScale),
          speed: 84 * spdMult,
          radius: 32,
          color: '#9333ea',
          fameReward: 340,
        },
        abysmal_sovereign: {
          kind: 'abysmal_sovereign',
          name: 'Soberano del Abismo Eterno',
          isBandit: false,
          isThief: false,
          isBoss: true,
          isAquatic: true,
          isLargeMonster: true,
          isLeviathan: false,
          rangedShotKind: 'void',
          provoked: true,
          hp: Math.round(1250 * hpScale),
          maxHp: Math.round(1250 * hpScale),
          dmg: Math.round(48 * dmgScale),
          speed: 86 * spdMult,
          radius: 40,
          color: '#3b0764',
          fameReward: 650,
        },
        marine_patrol: {
          kind: 'marine_patrol',
          name: 'Patrullero de La Marina',
          isBandit: true,
          isThief: false,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'shock',
          provoked: true,
          hp: Math.round(92 * hpScale),
          maxHp: Math.round(92 * hpScale),
          dmg: Math.round(15 * dmgScale),
          speed: 98 * spdMult,
          radius: 15,
          color: '#3b82f6',
          fameReward: 55,
        },
        marine_captain: {
          kind: 'marine_captain',
          name: 'Capitán de La Marina',
          isBandit: true,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'shock',
          provoked: true,
          hp: Math.round(245 * hpScale),
          maxHp: Math.round(245 * hpScale),
          dmg: Math.round(24 * dmgScale),
          speed: 92 * spdMult,
          radius: 20,
          color: '#1d4ed8',
          fameReward: 165,
        },
        marine_vice_admiral: {
          kind: 'marine_vice_admiral',
          name: 'Vicealmirante de La Marina',
          isBandit: true,
          isThief: false,
          isBoss: true,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'shock',
          provoked: true,
          hp: Math.round(380 * hpScale),
          maxHp: Math.round(380 * hpScale),
          dmg: Math.round(29 * dmgScale),
          speed: 96 * spdMult,
          radius: 21,
          color: '#1e40af',
          fameReward: 240,
        },
        marine_admiral: {
          kind: 'marine_admiral',
          name: 'Almirante de La Marina',
          isBandit: true,
          isThief: false,
          isBoss: true,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'void',
          provoked: true,
          hp: Math.round(580 * hpScale),
          maxHp: Math.round(580 * hpScale),
          dmg: Math.round(36 * dmgScale),
          speed: 102 * spdMult,
          radius: 23,
          color: '#0284c7',
          fameReward: 420,
        },
        marine_fleet_admiral: {
          kind: 'marine_fleet_admiral',
          name: 'Almirante de Flota de La Marina',
          isBandit: true,
          isThief: false,
          isBoss: true,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'void',
          provoked: true,
          hp: Math.round(860 * hpScale),
          maxHp: Math.round(860 * hpScale),
          dmg: Math.round(44 * dmgScale),
          speed: 106 * spdMult,
          radius: 25,
          color: '#eab308',
          fameReward: 700,
        },
        gov_agent: {
          kind: 'gov_agent',
          name: 'Agente del Gobierno Mundial',
          isBandit: true,
          isThief: false,
          isBoss: true,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'void',
          provoked: true,
          hp: Math.round(390 * hpScale),
          maxHp: Math.round(390 * hpScale),
          dmg: Math.round(32 * dmgScale),
          speed: 112 * spdMult,
          radius: 21,
          color: '#f8fafc',
          fameReward: 310,
        },
        cross_guild_enforcer: {
          kind: 'cross_guild_enforcer',
          name: 'Ejecutor del Consorcio Cruzado',
          isBandit: true,
          isThief: false,
          isBoss: true,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'void',
          provoked: true,
          hp: Math.round(430 * hpScale),
          maxHp: Math.round(430 * hpScale),
          dmg: Math.round(33 * dmgScale),
          speed: 106 * spdMult,
          radius: 21,
          color: '#f59e0b',
          fameReward: 320,
        },
        bounty_hunter: {
          kind: 'bounty_hunter',
          name: 'Cazarrecompensas Élite',
          isBandit: true,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'shock',
          provoked: true,
          hp: Math.round(170 * hpScale),
          maxHp: Math.round(170 * hpScale),
          dmg: Math.round(21 * dmgScale),
          speed: 110 * spdMult,
          radius: 16,
          color: '#f97316',
          fameReward: 120,
        },
        rev_raider: {
          kind: 'rev_raider',
          name: 'Combatiente del Alba Libre',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'shock',
          provoked: false,
          hp: Math.round(135 * hpScale),
          maxHp: Math.round(135 * hpScale),
          dmg: Math.round(17 * dmgScale),
          speed: 104 * spdMult,
          radius: 15,
          color: '#10b981',
          fameReward: 40,
        },
        rev_commander: {
          kind: 'rev_commander',
          name: 'Comandante del Alba Libre',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          rangedShotKind: 'shock',
          provoked: false,
          hp: Math.round(280 * hpScale),
          maxHp: Math.round(280 * hpScale),
          dmg: Math.round(26 * dmgScale),
          speed: 108 * spdMult,
          radius: 19,
          color: '#059669',
          fameReward: 95,
        },
        island_raptor: {
          kind: 'island_raptor',
          name: 'Velociraptor Mutante',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: true,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(120 * hpScale),
          maxHp: Math.round(120 * hpScale),
          dmg: Math.round(16 * dmgScale),
          speed: 122 * spdMult,
          radius: 15,
          color: '#16a34a',
          fameReward: 44,
        },
        magma_golem: {
          kind: 'magma_golem',
          name: 'Gólem de Magma',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: true,
          isLeviathan: false,
          rangedShotKind: 'shock',
          provoked: true,
          hp: Math.round(290 * hpScale),
          maxHp: Math.round(290 * hpScale),
          dmg: Math.round(25 * dmgScale),
          speed: 74 * spdMult,
          radius: 22,
          color: '#ea580c',
          fameReward: 85,
        },
        frost_yeti: {
          kind: 'frost_yeti',
          name: 'Yeti del Glaciar',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: true,
          isLeviathan: false,
          provoked: true,
          hp: Math.round(265 * hpScale),
          maxHp: Math.round(265 * hpScale),
          dmg: Math.round(24 * dmgScale),
          speed: 92 * spdMult,
          radius: 21,
          color: '#7dd3fc',
          fameReward: 80,
        },
        jungle_hydra: {
          kind: 'jungle_hydra',
          name: 'Hidra de Espesura',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: true,
          isLeviathan: false,
          rangedShotKind: 'necrotic',
          provoked: true,
          hp: Math.round(310 * hpScale),
          maxHp: Math.round(310 * hpScale),
          dmg: Math.round(26 * dmgScale),
          speed: 86 * spdMult,
          radius: 23,
          color: '#15803d',
          fameReward: 95,
        },
        sand_basilisk: {
          kind: 'sand_basilisk',
          name: 'Basilisco de Duna',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isAquatic: false,
          isLargeMonster: true,
          isLeviathan: false,
          rangedShotKind: 'sonic',
          provoked: true,
          hp: Math.round(185 * hpScale),
          maxHp: Math.round(185 * hpScale),
          dmg: Math.round(21 * dmgScale),
          speed: 112 * spdMult,
          radius: 18,
          color: '#d97706',
          fameReward: 62,
        },
        dna_chimera: {
          kind: 'dna_chimera',
          name: 'Quimera Proyecto N',
          isBandit: false,
          isThief: false,
          isBoss: false,
          isSemiBoss: true,
          isAquatic: false,
          isLargeMonster: true,
          isLeviathan: false,
          rangedShotKind: 'void',
          provoked: true,
          hp: Math.round(340 * hpScale),
          maxHp: Math.round(340 * hpScale),
          dmg: Math.round(28 * dmgScale),
          speed: 102 * spdMult,
          radius: 23,
          color: '#c026d3',
          fameReward: 115,
        },
      };

      const t = templates[kind];
      const useTerritory =
        !territoryOpts?.noTerritory &&
        !storyMissionId &&
        !warRef.current.active &&
        (Boolean(territoryOpts?.homeX !== undefined) ||
          t.isBoss ||
          t.isSemiBoss ||
          kind.startsWith('abysmal_'));

      const resolvedSyncId =
        territoryOpts?.syncId ||
        (inRoom
          ? makeDynamicEnemySyncId(storyMissionId || kind, s.playerProfile.id || 'cap', eid)
          : undefined);

      const isDnaCreature =
        t.isAquatic ||
        t.isLargeMonster ||
        t.isLeviathan ||
        t.isZombie ||
        kind.startsWith('abysmal_') ||
        isProceduralIslandMonsterKind(kind);
      const dnaStage = t.leviathanStage || (t.isLeviathan ? 'adult' : undefined);
      const dnaBiome =
        territoryOpts?.dnaBiome ||
        (t.isAquatic || t.isLeviathan ? 'abisal' : t.isZombie ? 'zombie' : 'peligro');
      const dnaSeedKey =
        resolvedSyncId || `${kind}_${Math.round(x / 180)}_${Math.round(y / 180)}`;
      const creatureDna = isDnaCreature
        ? gameAdapterRef.current
          ? gameAdapterRef.current.getOrComputeCreatureDna({
              speciesKey: kind,
              biome: dnaBiome,
              seedKey: dnaSeedKey,
              stage: dnaStage,
              worldSeed: activeWorldSeedRef.current,
              priority: 'normal',
            }).phenotype
          : computeProyectoNDna({
              speciesKey: kind,
              biome: dnaBiome,
              seedKey: dnaSeedKey,
              stage: dnaStage,
              worldSeed: activeWorldSeedRef.current,
            })
        : undefined;

      const createdEnemy: EnemyEntity = {
        id: eid++,
        syncId: resolvedSyncId,
        roomOwnerId: inRoom ? s.playerProfile.id : undefined,
        rankMult: rankMult !== 1 ? rankMult : undefined,
        ...t,
        ...(creatureDna ? { dnaPhenotype: creatureDna } : {}),
        ...(territoryOpts?.homeIslandId ? { homeIslandId: territoryOpts.homeIslandId } : {}),
        provoked: t.isLeviathan ? false : Boolean(storyMissionId || warRef.current.active),
        alerted: t.isLeviathan ? false : Boolean(storyMissionId || warRef.current.active),
        alertTimer: 0,
        visionRadius:
          t.isBoss ||
          t.isSemiBoss ||
          t.kind === 'gov_agent' ||
          t.kind === 'marine_captain' ||
          t.kind === 'marine_vice_admiral' ||
          t.kind === 'marine_admiral' ||
          t.kind === 'marine_fleet_admiral'
            ? 430
            : t.isBandit || t.isHacker || t.kind === 'marine_patrol'
              ? 360
              : 310,
        patrolAngle: Math.random() * Math.PI * 2,
        x,
        y,
        vx: 0,
        vy: 0,
        cd: 0.7,
        hitT: 0,
        gaitPhase: Math.random() * 6,
        onLand: false,
        boardedRaft: false,
        parkedBoat: null,
        stealProgress: 0,
        stolenBag: null,
        storyMissionId: storyMissionId || null,
        targetPlayerId:
          inRoom && !territoryOpts?.forceLocal
            ? multiplayerClientRef.current?.getLocalPlayerId() || s.playerProfile.id
            : undefined,
        swallowTargetIslandId: null,
        swallowTimer: 0,
        ...(useTerritory
          ? {
              homeX: territoryOpts?.homeX ?? x,
              homeY: territoryOpts?.homeY ?? y,
              territoryRadius: territoryOpts?.territoryRadius ?? (t.isBoss ? 480 : 390),
            }
          : {}),
      };

      if (!territoryOpts?.skipPush) {
        enemiesRef.current.push(createdEnemy);
        if (inRoom && !territoryOpts?.forceLocal && resolvedSyncId) {
          const localId = multiplayerClientRef.current?.getLocalPlayerId() || s.playerProfile.id;
          multiplayerClientRef.current?.syncRoomEnemies([
            buildEnemySyncSnapshot(createdEnemy, localId),
          ]);
          roomEnemiesCoordRef.current.markRegistered([resolvedSyncId]);
          lastRoomEnemySyncCheckAtRef.current = 0;
        }
        if (t.isLeviathan) {
          showToast(
            t.leviathanStage === 'baby'
              ? '🐋 Cría de Rey del Mar avistada: pacífica si no la provocas'
              : t.leviathanStage === 'elder'
                ? '🌊 ¡HORROR ANCESTRAL! Un Rey del Mar Anciano más grande que dos islas emerge del abismo'
                : '🌊 ¡Un coloso Rey del Mar del tamaño de una isla emerge! Pacífico si no atacas (Solo Arma Nuclear)'
          );
        } else if (t.kind.startsWith('abysmal_')) {
          showToast(`👁️ ¡${t.name} emerge de las profundidades!`);
        } else if (t.isBandit && Math.random() < 0.35) {
          const line = BANDIT_COMIC_LINES[Math.floor(Math.random() * BANDIT_COMIC_LINES.length)];
          pushComic(t.name, line, x, y, '#fb7185');
        }
      }
      return createdEnemy;
    },
    [pushComic, showToast]
  );

  const ensureChunksAround = useCallback(
    (wx: number, wy: number) => {
      const { cx, cy } = getChunkCoords(wx, wy);
      const radius = Math.max(
        MIN_CHUNK_RENDER_RADIUS,
        Math.min(
          MAX_CHUNK_RENDER_RADIUS,
          Math.round(stateRef.current.settings?.chunkRenderRadius ?? DEFAULT_CHUNK_RENDER_RADIUS)
        )
      );
      const ensureSig = `${cx},${cy},${radius}`;
      if (lastChunkEnsureKeyRef.current === ensureSig && loadedChunksRef.current.size > 0) {
        return;
      }
      lastChunkEnsureKeyRef.current = ensureSig;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
          const key = `${cx + dx},${cy + dy}`;
          if (loadedChunksRef.current.has(key)) continue;
          loadedChunksRef.current.add(key);
          const sectorPriority = Math.max(Math.abs(dx), Math.abs(dy)) <= 1 ? 'high' : 'normal';
          const adapter = gameAdapterRef.current;
          const genRaw = adapter
            ? adapter.getOrComputeSectorCache({
                sectorKey: key,
                worldSeed: activeWorldSeedRef.current,
                priority: sectorPriority,
                compute: () =>
                  generateChunkIsland(
                    cx + dx,
                    cy + dy,
                    () => eid++,
                    activeWorldSeedRef.current
                  ),
              }).value
            : generateChunkIsland(cx + dx, cy + dy, () => eid++, activeWorldSeedRef.current);
          if (genRaw) {
            const isl: IslandEntity = {
              ...genRaw.island,
              points: genRaw.island.points.map((pt) => ({ ...pt })),
              nodes: genRaw.island.nodes.map((nd) => ({ ...nd })),
            };
            const animals: AnimalEntity[] = genRaw.animals.map((an) => {
              const dna =
                an.dnaPhenotype ||
                adapter?.getOrComputeCreatureDna({
                  speciesKey: an.kind,
                  biome: isl.biome,
                  seedKey: an.syncId || `${isl.id}_${an.kind}`,
                  worldSeed: activeWorldSeedRef.current,
                  priority: sectorPriority,
                  sectorKey: key,
                }).phenotype ||
                computeProyectoNDna({
                  speciesKey: an.kind,
                  biome: isl.biome,
                  seedKey: an.syncId || `${isl.id}_${an.kind}`,
                  worldSeed: activeWorldSeedRef.current,
                });
              return {
                ...an,
                id: eid++,
                dnaPhenotype: dna,
              };
            });
            if (stateRef.current.swallowedIslands.includes(isl.id)) {
              continue;
            }
            const overlapsExisting = islandsRef.current.some(
              (ex) => Math.hypot(isl.x - ex.x, isl.y - ex.y) < isl.radius + ex.radius + 260
            );
            if (overlapsExisting) {
              const clearCoords = findClearOceanCoordinates(
                isl.x,
                isl.y,
                isl.radius,
                islandsRef.current,
                260
              );
              const shiftX = clearCoords.x - isl.x;
              const shiftY = clearCoords.y - isl.y;
              isl.x = clearCoords.x;
              isl.y = clearCoords.y;
              for (const n of isl.nodes) {
                n.x += shiftX;
                n.y += shiftY;
              }
              for (const an of animals) {
                an.x += shiftX;
                an.y += shiftY;
              }
            }
            if (stateRef.current.discoveredIslands.includes(isl.id)) {
              isl.discovered = true;
            }
            const usedMysteryIds = new Set<string>(stateRef.current.discoveredMysteries || []);
            for (const existingIsl of islandsRef.current) {
              for (const existingNode of existingIsl.nodes) {
                if (
                  (existingNode.kind === 'mystery_monolith' || existingNode.kind === 'easter_egg') &&
                  !existingNode.depleted &&
                  existingNode.mysteryId
                ) {
                  usedMysteryIds.add(existingNode.mysteryId);
                }
              }
            }
            for (const n of isl.nodes) {
              if (n.kind === 'village' && stateRef.current.pillagedVillages.includes(n.id)) {
                n.depleted = true;
              }
              if (n.kind === 'mystery_monolith' || n.kind === 'easter_egg') {
                if (!n.mysteryId || usedMysteryIds.has(n.mysteryId)) {
                  const wantEgg = n.kind === 'easter_egg';
                  const replacement = WORLD_MYSTERIES_CATALOG.find((m) => {
                    const isEgg = m.id.startsWith('egg_');
                    return isEgg === wantEgg && !usedMysteryIds.has(m.id);
                  });
                  if (replacement) {
                    n.mysteryId = replacement.id;
                    usedMysteryIds.add(replacement.id);
                  } else {
                    n.depleted = true;
                  }
                } else {
                  usedMysteryIds.add(n.mysteryId);
                }
              }
            }
            islandsRef.current.push(isl);
            if (multiplayerClientRef.current?.isConnectedToRoom()) {
              roomTeamAgentRef.current.reconcileNewlyLoadedIsland(
                isl,
                stateRef.current,
                multiplayerClientRef.current.getWorldEntityDeltas()
              );
            }
            const inRoomAnimals = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
            const activeChunkAnimals = inRoomAnimals
              ? animals.filter((an) => !roomWorldSyncRef.current.isAnimalDefeated(an.syncId))
              : animals;
            animalsRef.current.push(...activeChunkAnimals);
            adapter?.publishEntitySummaryCache({
              sectorKey: key,
              priority: sectorPriority,
              summary: {
                islandId: isl.id,
                biome: isl.biome,
                nodesCount: isl.nodes.length,
                animalsCount: activeChunkAnimals.length,
                faction: isl.factionControl || 'wild',
                pirateRank: isl.pirateRank || null,
              },
            });
            if (inRoomAnimals && activeChunkAnimals.length > 0) {
              const localId =
                multiplayerClientRef.current?.getLocalPlayerId() ||
                stateRef.current.playerProfile.id;
              const regIds: string[] = [];
              const batch: RoomAnimalSyncRecord[] = [];
              for (const an of activeChunkAnimals) {
                batch.push(buildAnimalSyncSnapshot(an, localId));
                if (an.syncId) regIds.push(an.syncId);
              }
              for (let bi = 0; bi < batch.length; bi += 28) {
                multiplayerClientRef.current?.syncRoomAnimals(batch.slice(bi, bi + 28));
              }
              if (regIds.length > 0) {
                roomWorldSyncRef.current.markAnimalsConfirmed(regIds);
              }
              lastRoomAnimalSyncCheckAtRef.current = 0;
            }
            compoundWallsRef.current.push(...buildIslandCompoundWalls(isl));

            const islNpcs = generateIslandWorldNpcs(
              isl,
              cx + dx,
              cy + dy,
              activeWorldSeedRef.current
            );
            for (const wNpc of islNpcs) {
              if (!worldNpcsRef.current.some((x) => x.id === wNpc.id)) {
                worldNpcsRef.current.push(wNpc);
              }
            }
            if (isl.id === 'isl_1_0') {
              const starterNpc = getStarterBargeWorldNpc(isl, activeWorldSeedRef.current);
              const existingIdx = worldNpcsRef.current.findIndex((x) => x.id === starterNpc.id);
              if (existingIdx >= 0) worldNpcsRef.current[existingIdx] = starterNpc;
              else worldNpcsRef.current.push(starterNpc);
            }

            const isDay1StarterWindow =
              stateRef.current.dayCount <= 1 &&
              stateRef.current.elapsedSeconds < 90 &&
              Math.hypot(isl.x - playerRef.current.x, isl.y - playerRef.current.y) < 1100;

            if (isl.biome === 'zombie' || isl.biome === 'niebla_maldita') {
              spawnEnemyNear('zombie_walker', isl.x + 28, isl.y - 24, undefined, 1, {
                homeX: isl.x,
                homeY: isl.y,
                territoryRadius: Math.max(280, isl.radius * 0.8),
                syncId: makeIslandEnemySyncId(isl.id, 'zombie_0'),
              });
              spawnEnemyNear('zombie_spitter', isl.x - 32, isl.y + 20, undefined, 1, {
                homeX: isl.x,
                homeY: isl.y,
                territoryRadius: Math.max(280, isl.radius * 0.8),
                syncId: makeIslandEnemySyncId(isl.id, 'zombie_1'),
              });
              if ((isl.biome === 'zombie' || Math.random() < 0.55) && !isDay1StarterWindow) {
                spawnEnemyNear('zombie_brute', isl.x + 12, isl.y + 34, undefined, 1, {
                  homeX: isl.x,
                  homeY: isl.y,
                  territoryRadius: Math.max(280, isl.radius * 0.8),
                  syncId: makeIslandEnemySyncId(isl.id, 'zombie_2'),
                });
              }
            } else if (isl.biome === 'chatarra' && stateRef.current.elapsedSeconds > 60) {
              spawnEnemyNear('hacker_jammer', isl.x + 36, isl.y - 18, undefined, 1, {
                homeX: isl.x,
                homeY: isl.y,
                territoryRadius: Math.max(280, isl.radius * 0.78),
                syncId: makeIslandEnemySyncId(isl.id, 'hacker_0'),
              });
              spawnEnemyNear('hacker_siphoner', isl.x - 28, isl.y + 26, undefined, 1, {
                homeX: isl.x,
                homeY: isl.y,
                territoryRadius: Math.max(280, isl.radius * 0.78),
                syncId: makeIslandEnemySyncId(isl.id, 'hacker_1'),
              });
            } else if (isl.pirateRank && !isDay1StarterWindow) {
              const rm = getPirateRankInfo(isl.pirateRank);
              const hqNode = isl.nodes.find((n) => n.kind === 'pirate_camp');
              const hx = hqNode ? hqNode.x : isl.x;
              const hy = hqNode ? hqNode.y : isl.y;
              const pirateTerrR = Math.max(310, isl.radius * 0.72);
              for (let g = 0; g < rm.guards; g++) {
                const ga = (g / Math.max(1, rm.guards)) * Math.PI * 2;
                const gKind: EnemyKind =
                  g % 3 === 1 ? 'bandit_gunner' : g % 3 === 2 ? 'bandit_thief' : 'bandit_grunt';
                spawnEnemyNear(
                  gKind,
                  hx + Math.cos(ga) * 44,
                  hy + Math.sin(ga) * 44,
                  undefined,
                  rm.statMult,
                  {
                    homeX: hx,
                    homeY: hy,
                    territoryRadius: pirateTerrR,
                    syncId: makeIslandEnemySyncId(isl.id, `pirate_${g}`),
                  }
                );
              }
              if (rm.hasBoss) {
                spawnEnemyNear('bandit_boss', hx + 18, hy - 22, undefined, rm.statMult, {
                  homeX: hx,
                  homeY: hy,
                  territoryRadius: pirateTerrR,
                  syncId: makeIslandEnemySyncId(isl.id, 'pirate_boss'),
                });
              }
            } else if (isl.biome === 'pirata' && stateRef.current.elapsedSeconds > 45) {
              spawnEnemyNear('bandit_grunt', isl.x + 38, isl.y - 24, undefined, 1, {
                homeX: isl.x,
                homeY: isl.y,
                territoryRadius: Math.max(300, isl.radius * 0.8),
                syncId: makeIslandEnemySyncId(isl.id, 'pirate_isl_0'),
              });
              spawnEnemyNear('bandit_gunner', isl.x - 30, isl.y + 22, undefined, 1, {
                homeX: isl.x,
                homeY: isl.y,
                territoryRadius: Math.max(300, isl.radius * 0.8),
                syncId: makeIslandEnemySyncId(isl.id, 'pirate_isl_1'),
              });
            } else if ((isl.biome === 'abisal' || isl.biome === 'volcanica') && !isDay1StarterWindow) {
              spawnEnemyNear(
                isl.biome === 'abisal' ? 'abysmal_knight' : 'bandit_gunner',
                isl.x + 32,
                isl.y - 22,
                undefined,
                1.05,
                {
                  homeX: isl.x,
                  homeY: isl.y,
                  territoryRadius: Math.max(310, isl.radius * 0.82),
                  syncId: makeIslandEnemySyncId(isl.id, 'abisal_0'),
                }
              );
              spawnEnemyNear(
                isl.biome === 'abisal' ? 'abysmal_siren' : 'bandit_grunt',
                isl.x - 28,
                isl.y + 24,
                undefined,
                1.05,
                {
                  homeX: isl.x,
                  homeY: isl.y,
                  territoryRadius: Math.max(310, isl.radius * 0.82),
                  syncId: makeIslandEnemySyncId(isl.id, 'abisal_1'),
                }
              );
            }

            const marinaHqNode = isl.nodes.find((n) => n.kind === 'marine_hq' && !n.depleted);
            const marinaCpNode = isl.nodes.find((n) => n.kind === 'marine_checkpoint' && !n.depleted);
            if (marinaHqNode) {
              const terrR = Math.max(340, isl.radius * 0.9);
              spawnEnemyNear('marine_vice_admiral', marinaHqNode.x + 28, marinaHqNode.y - 22, undefined, 1, {
                homeX: marinaHqNode.x,
                homeY: marinaHqNode.y,
                territoryRadius: terrR,
                syncId: makeIslandEnemySyncId(isl.id, 'mhq_0'),
              });
              spawnEnemyNear('marine_captain', marinaHqNode.x - 32, marinaHqNode.y + 24, undefined, 1, {
                homeX: marinaHqNode.x,
                homeY: marinaHqNode.y,
                territoryRadius: terrR,
                syncId: makeIslandEnemySyncId(isl.id, 'mhq_1'),
              });
              spawnEnemyNear('marine_patrol', marinaHqNode.x + 18, marinaHqNode.y + 42, undefined, 1, {
                homeX: marinaHqNode.x,
                homeY: marinaHqNode.y,
                territoryRadius: terrR,
                syncId: makeIslandEnemySyncId(isl.id, 'mhq_2'),
              });
            } else if (marinaCpNode) {
              const terrR = Math.max(290, isl.radius * 0.82);
              spawnEnemyNear('marine_captain', marinaCpNode.x + 22, marinaCpNode.y - 18, undefined, 1, {
                homeX: marinaCpNode.x,
                homeY: marinaCpNode.y,
                territoryRadius: terrR,
                syncId: makeIslandEnemySyncId(isl.id, 'mcp_0'),
              });
              spawnEnemyNear('marine_patrol', marinaCpNode.x - 24, marinaCpNode.y + 18, undefined, 1, {
                homeX: marinaCpNode.x,
                homeY: marinaCpNode.y,
                territoryRadius: terrR,
                syncId: makeIslandEnemySyncId(isl.id, 'mcp_1'),
              });
            }

            // Procedural Proyecto N Island Monsters (capped strictly by island faunaIdentity & progressive gate)
            const monsterGate = computeProgressiveMonsterGate({
              playerLevel: stateRef.current.level,
              dayCount: stateRef.current.dayCount,
              raftLevel: raftRef.current.level,
            });
            const allowedIslandMonsters = isl.faunaIdentity
              ? isl.faunaIdentity.monsterPool.filter((mk) => isMonsterAllowedByGate(mk, monsterGate))
              : [];
            if (
              !isDay1StarterWindow &&
              !isl.isSafeZone &&
              monsterGate.allowIslandMonsters &&
              monsterGate.maxPerIslandMonsters > 0 &&
              isl.faunaIdentity &&
              isl.faunaIdentity.maxMonsters > 0 &&
              allowedIslandMonsters.length > 0 &&
              enemiesRef.current.length < 28
            ) {
              const cappedIslandMax = Math.min(
                isl.faunaIdentity.maxMonsters,
                monsterGate.maxPerIslandMonsters
              );
              const initMonCount = isl.dangerous ? Math.min(2, cappedIslandMax) : 1;
              for (let mi = 0; mi < initMonCount; mi++) {
                const mKind = allowedIslandMonsters[mi % allowedIslandMonsters.length];
                const mAng = (mi * 2.4 + (isl.points[mi]?.angle || 0.7)) % (Math.PI * 2);
                const mDist = isl.radius * (0.34 + mi * 0.16);
                spawnEnemyNear(
                  mKind,
                  isl.x + Math.cos(mAng) * mDist,
                  isl.y + Math.sin(mAng) * mDist,
                  undefined,
                  isl.dangerous ? 1.08 : 1,
                  {
                    homeX: isl.x,
                    homeY: isl.y,
                    homeIslandId: isl.id,
                    dnaBiome: isl.biome,
                    territoryRadius: Math.max(290, isl.radius * 0.84),
                    syncId: makeIslandEnemySyncId(isl.id, `imon_${mi}`),
                  }
                );
              }
            }
          }
        }
      }
    },
    [spawnEnemyNear]
  );

  const triggerRandomEvent = useCallback(() => {
    if (randomEventRef.current.active || warRef.current.active) return;
    if (stateRef.current.stealthTimer > 0 || playerRef.current.inShelter) return;

    const s = stateRef.current;
    const pl = playerRef.current;
    const raft = raftRef.current;
    const isCalm = s.elapsedSeconds < 150;
    const kinds: RandomEventKind[] = isCalm
      ? ['fish_frenzy', 'fish_frenzy', 'salvage_surge']
      : ['pirate_hunt', 'fish_frenzy', 'pirate_hunt', 'fish_frenzy', 'guerrilla_war', 'salvage_surge'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];

    const activeCrew = s.survivors.filter((sv) => sv.unlocked);
    const speaker =
      activeCrew.length > 0 ? activeCrew[Math.floor(Math.random() * activeCrew.length)] : null;
    const speakerDef = speaker ? SURVIVORS_CATALOG.find((c) => c.id === speaker.id) : null;
    const speakerName = speakerDef?.name || 'Vigía de Cubierta';
    const speakerColor = speakerDef?.color || '#38bdf8';

    if (kind === 'pirate_hunt') {
      randomEventRef.current = {
        active: true,
        kind,
        title: 'Caza de Piratas',
        timer: 45,
        targetCount: 3,
        progress: 0,
      };
      spawnEnemyNear('bandit_grunt');
      spawnEnemyNear('bandit_thief');
      spawnEnemyNear('bandit_gunner');
      showToast('¡Evento: Caza de Piratas! Elimina 3 corsarios');
      sfx.warHorn(s.sound);
      const crewLine =
        PIRATE_HUNT_DIALOGUES[Math.floor(Math.random() * PIRATE_HUNT_DIALOGUES.length)];
      const pirateTaunt =
        BANDIT_COMIC_LINES[Math.floor(Math.random() * BANDIT_COMIC_LINES.length)];
      const spMood = speaker ? getNpcMoodState(s, speaker.id).mood : 'enojo';
      enqueuePausedDialogues([
        {
          id: `ev_ph_crew_${Date.now()}`,
          speaker: speakerName,
          role: speakerDef?.role || 'Tripulación',
          mood: spMood,
          color: speakerColor,
          text: crewLine,
        },
        {
          id: `ev_ph_pir_${Date.now()}`,
          speaker: 'Capitán Corsario',
          role: 'Asaltante Pirata',
          mood: 'enojo',
          color: '#fb7185',
          text: pirateTaunt,
        },
      ]);
    } else if (kind === 'fish_frenzy') {
      randomEventRef.current = {
        active: true,
        kind,
        title: 'Pesca a Torrentes',
        timer: 28,
        targetCount: 6,
        progress: 0,
      };
      timersRef.current.fishBurst = 1.9;
      for (let k = 0; k < 3; k++) {
        const ang = (Math.PI * 2 * k) / 3 + Math.random() * 0.6;
        const dist = 68 + Math.random() * 88;
        const fx = pl.x + Math.cos(ang) * dist;
        const fy = pl.y + Math.sin(ang) * dist;
        spawnFloatingDrop(fx, fy, 'pez', 1);
        splashesRef.current.push({
          x: fx,
          y: fy,
          life: 0.55,
          maxLife: 0.55,
          maxRadius: 26,
        });
      }
      showToast('¡Evento: Pesca a Torrentes! Atrapa 6 peces en el mar');
      sfx.pickup(s.sound);
      const crewLine =
        FISH_FRENZY_DIALOGUES[Math.floor(Math.random() * FISH_FRENZY_DIALOGUES.length)];
      const spMood = speaker ? getNpcMoodState(s, speaker.id).mood : 'felicidad';
      enqueuePausedDialogues([
        {
          id: `ev_ff_${Date.now()}`,
          speaker: speakerName,
          role: speakerDef?.role || 'Tripulación',
          mood: spMood,
          color: '#22d3ee',
          text: crewLine,
        },
      ]);
    } else if (kind === 'guerrilla_war') {
      randomEventRef.current = {
        active: true,
        kind,
        title: 'Guerra de Guerrillas',
        timer: 44,
        targetCount: 4,
        progress: 0,
      };
      spawnEnemyNear('bandit_thief');
      spawnEnemyNear('bandit_gunner');
      spawnEnemyNear('crab');
      spawnEnemyNear('shark');
      showToast('¡Evento: Guerra de Guerrillas! Emboscada mixta');
      sfx.warHorn(s.sound);
      const crewLine =
        GUERRILLA_DIALOGUES[Math.floor(Math.random() * GUERRILLA_DIALOGUES.length)];
      pushComic(speakerName, crewLine, raft.x, raft.y, speakerColor);
    } else {
      randomEventRef.current = {
        active: true,
        kind,
        title: 'Corriente de Suministros',
        timer: 24,
        targetCount: 0,
        progress: 0,
      };
      showToast('¡Evento: Corriente de Suministros! Recoge cajas y piezas');
      sfx.chest(s.sound);
      const crewLine =
        SALVAGE_DIALOGUES[Math.floor(Math.random() * SALVAGE_DIALOGUES.length)];
      pushComic(speakerName, crewLine, raft.x, raft.y, '#fbbf24');
    }
    syncUi();
  }, [enqueuePausedDialogues, pushComic, showToast, spawnEnemyNear, spawnFloatingDrop, syncUi]);

  const startWarEvent = useCallback(
    (targetKingdomId?: string, targetClanId?: string) => {
      if (warRef.current.active) return;
      if (
        !targetKingdomId &&
        !targetClanId &&
        (stateRef.current.stealthTimer > 0 || playerRef.current.inShelter)
      ) {
        warRef.current.cooldown = 30;
        return;
      }

      const waveNum = stateRef.current.stats.warsWon + 1;
      const isIslandWar = Boolean(targetKingdomId || targetClanId);
      const kd = KINGDOMS_CATALOG.find((k) => k.id === targetKingdomId);
      const rc = stateRef.current.clan.rivals.find((c) => c.id === targetClanId);
      const isPirateWar = isIslandWar || waveNum % 2 === 1;
      const total = isIslandWar ? 6 : 5 + Math.min(7, waveNum * 2);

      warRef.current = {
        active: true,
        title: targetClanId
          ? `Guerra de Clanes: [${rc?.tag || 'CLAN'}] ${rc?.name || ''}`
          : targetKingdomId
            ? `Guerra de Islas: ${kd?.name || 'Reino Rival'}`
            : isPirateWar
              ? 'Guerra Naval: Flota Pirata'
              : 'Guerra Abisal: Marea Kraken',
        wave: waveNum,
        remaining: total,
        total,
        cooldown: 80,
        targetKingdomId: targetKingdomId || null,
        targetClanId: targetClanId || null,
        isIslandWar,
      };

      sfx.warHorn(stateRef.current.sound);
      showToast(`¡${warRef.current.title}!`);

      const activeCrew = stateRef.current.survivors.filter((sv) => sv.unlocked);
      const speaker = activeCrew[Math.floor(Math.random() * activeCrew.length)];
      const def = SURVIVORS_CATALOG.find((c) => c.id === speaker?.id);
      if (def) {
        pushComic(
          def.name,
          def.quotes[Math.floor(Math.random() * def.quotes.length)],
          raftRef.current.x,
          raftRef.current.y,
          def.color
        );
      }

      for (let i = 0; i < total; i++) {
        if (isPirateWar) {
          const kind: EnemyKind =
            i === total - 1
              ? 'bandit_boss'
              : i % 3 === 0
                ? 'bandit_thief'
                : i % 2 === 0
                  ? 'bandit_gunner'
                  : 'bandit_grunt';
          spawnEnemyNear(kind);
        } else {
          const kind: EnemyKind =
            i === total - 1 ? 'kraken' : i % 2 === 0 ? 'shark' : 'crab';
          spawnEnemyNear(kind);
        }
      }
      syncUi();
    },
    [pushComic, showToast, spawnEnemyNear, syncUi]
  );

  const awardDefeatedAnimalLoot = useCallback(
    (a: AnimalEntity) => {
      const s = stateRef.current;
      if (a.isWild) {
        spawnFloatingDrop(a.x, a.y, 'pez', 2);
        if (Math.random() < 0.5) spawnFloatingDrop(a.x + 8, a.y - 6, 'hie', 1);
        grantXpAndFame(20, 18);
      } else {
        spawnFloatingDrop(a.x, a.y, 'pez', 1);
        spawnFloatingDrop(a.x + 6, a.y + 6, 'veg', 1);
        grantXpAndFame(10, 8);
      }
      sfx.hit(s.sound);
      syncUi();
    },
    [grantXpAndFame, spawnFloatingDrop, syncUi]
  );

  const finalizeCapturedAnimal = useCallback(
    (animal: AnimalEntity): boolean => {
      const s = stateRef.current;
      const pl = playerRef.current;
      const onIsl = islandsRef.current.find((x) => pointInIsland(pl.x, pl.y, x));
      const targetIslandId = onIsl?.id || animal.islandId;

      const raftCount = s.captiveAnimals.filter((c) => c.location === 'raft').length;
      const raftLimit = getRaftCorralLimit(s.raft.level);
      const islandCount = s.captiveAnimals.filter(
        (c) => c.location === 'island' && c.islandId === targetIslandId
      ).length;
      const islandLimit = getIslandCorralLimit(s, targetIslandId);

      const canPutRaft = raftCount < raftLimit;
      const canPutIsland = Boolean(targetIslandId) && islandCount < islandLimit;
      if (!canPutRaft && !canPutIsland) {
        showToast(
          `Corrales llenos (Navío ${raftCount}/${raftLimit} · Isla ${islandCount}/${islandLimit}). Mejora el navío o construye base.`
        );
        return false;
      }
      if (s.resources.agu < 1 && s.resources.veg < 1) {
        showToast('Necesitas 1 Agua o 1 Cultivo para domar y capturar');
        return false;
      }
      if (s.resources.veg >= 1) s.resources.veg -= 1;
      else s.resources.agu -= 1;

      const info = ANIMAL_RANCH_INFO[animal.kind];
      const putOnRaft = canPutRaft;
      s.captiveAnimals.push({
        id: `cap_${eid++}`,
        kind: animal.kind,
        name: animal.name,
        location: putOnRaft ? 'raft' : 'island',
        islandId: putOnRaft ? null : targetIslandId,
        level: 1,
        prodTimer: 0,
        prodInterval: info.interval,
      });

      captureAnimUntilRef.current = performance.now() + 240;
      window.setTimeout(() => {
        setNearbyAnimal((cur) => (cur?.id === animal.id ? null : cur));
      }, 240);
      sfx.chest(s.sound);
      grantXpAndFame(25, 22);
      showToast(
        `¡Capturaste a ${animal.name}! Guardado en el corral ${putOnRaft ? 'del navío' : 'de la isla'}`
      );
      pushPop(animal.x, animal.y - 18, '¡Capturado!', '#4ade80');
      saveState(s);
      syncUi();
      return true;
    },
    [grantXpAndFame, pushPop, showToast, syncUi]
  );

  const handleAnimalDefeated = useCallback(
    (idx: number) => {
      const a = animalsRef.current[idx];
      if (!a) return;
      animalsRef.current.splice(idx, 1);
      if (a.syncId) roomWorldSyncRef.current.markAnimalDefeated(a.syncId);
      awardDefeatedAnimalLoot(a);
    },
    [awardDefeatedAnimalLoot]
  );

  const advanceMissionGoal = useCallback(
    (
      goalTypes: MissionGoalType[],
      delta = 1,
      atX?: number,
      atY?: number,
      storyEnemyId?: StoryMissionId | null
    ): boolean => {
      const s = stateRef.current;
      const mid = s.activeStoryMissionId;
      if (!mid) return false;
      const def = STORY_MISSION_MAP[mid];
      const sm = s.storyMissions.find((m) => m.id === mid);
      if (!def || !sm || sm.status !== 'active') return false;
      if (!goalTypes.includes(def.goalType)) return false;

      const pl = playerRef.current;
      const hasMarker = typeof sm.markerX === 'number' && typeof sm.markerY === 'number';
      const zoneR = sm.targetRadius || 240;
      const inTargetIsland = Boolean(
        sm.targetIslandId &&
          islandsRef.current.some((isl) => isl.id === sm.targetIslandId && pointInIsland(pl.x, pl.y, isl))
      );
      const playerInZone =
        !hasMarker ||
        inTargetIsland ||
        Math.hypot(pl.x - sm.markerX!, pl.y - sm.markerY!) <= zoneR + 120;

      if (!playerInZone) {
        if (timersRef.current.missionHintCd <= 0) {
          timersRef.current.missionHintCd = 7;
          showToast(`🧭 Navega hasta ${sm.targetZoneName || 'la zona marcada'} para avanzar la misión`);
        }
        return false;
      }

      if (
        hasMarker &&
        atX !== undefined &&
        atY !== undefined &&
        storyEnemyId !== mid &&
        def.goalType !== 'age' &&
        !inTargetIsland &&
        Math.hypot(atX - sm.markerX!, atY - sm.markerY!) > zoneR + 240
      ) {
        return false;
      }

      sm.arrivedAtTarget = true;
      sm.progress = Math.min(sm.target, sm.progress + Math.max(1, delta));
      if (sm.progress >= sm.target) {
        sm.status = 'decision_pending';
        sm.markerX = undefined;
        sm.markerY = undefined;
        sm.targetRadius = undefined;
        sm.targetIslandId = undefined;
        s.activeStoryMissionId = null;
        setPendingDilemmaId(sm.id);
        sfx.chest(s.sound);
        showToast(`¡${def.title}: decisión moral lista!`);
      }
      return true;
    },
    [showToast]
  );

  const handleEnemyDefeated = useCallback(
    (enemyIdx: number) => {
      const e = enemiesRef.current[enemyIdx];
      if (!e) return;
      enemiesRef.current.splice(enemyIdx, 1);
      if (e.syncId) {
        roomEnemiesCoordRef.current.markLocalDefeated(e.syncId);
      }

      const s = stateRef.current;
      s.stats.kills += 1;
      if (e.isBandit) s.stats.banditKills += 1;
      if (e.kind === 'leviathan_elder') {
        s.stats.elderLeviathansKilled = (s.stats.elderLeviathansKilled || 0) + 1;
      }
      if (e.isLeviathan) {
        s.stats.seaKingsKilled = (s.stats.seaKingsKilled || 0) + 1;
      }

      const distTier = getDistanceTierInfo(e.x, e.y);
      const isAbyssalEnemy = e.kind.startsWith('abysmal_');
      if (isAbyssalEnemy && (e.isBoss || e.isSemiBoss)) {
        s.stats.abyssalBossesKilled = (s.stats.abyssalBossesKilled || 0) + 1;
      }
      const dropSource = e.isLeviathan
        ? 'leviathan'
        : e.isBoss
          ? 'boss'
          : e.isSemiBoss || isAbyssalEnemy || isProceduralIslandMonsterKind(e.kind)
            ? 'elite'
            : 'common_mob';

      const nereaLv = getSurvivorLevel(s, 'nerea');
      const bonusLoot =
        (nereaLv > 0 && Math.random() < 0.1 + nereaLv * 0.03 ? 1 : 0) +
        (hasDestiny(s, 'naval_master') ? DESTINY_MODIFIERS.naval_master_loot : 0);

      if (e.isBandit) {
        const oroBudget = resolveDropBudget(s, {
          source: dropSource,
          itemKey: 'oro',
          baseChance: 0.55,
          baseQty: 1,
          distanceMult: distTier.mult,
        });
        if (Math.random() < oroBudget.chance) {
          spawnFloatingDrop(e.x, e.y, 'oro', 1 + (bonusLoot > 0 && Math.random() < 0.25 ? 1 : 0));
        }
        const chtBudget = resolveDropBudget(s, {
          source: dropSource,
          itemKey: 'cht',
          baseChance: 0.24,
          distanceMult: distTier.mult,
        });
        if (Math.random() < chtBudget.chance) spawnFloatingDrop(e.x + 10, e.y - 6, 'cht', 1);
      } else {
        const pezBudget = resolveDropBudget(s, {
          source: dropSource,
          itemKey: 'pez',
          baseChance: 0.45,
          distanceMult: distTier.mult,
        });
        if (Math.random() < pezBudget.chance || (bonusLoot > 0 && Math.random() < 0.35)) {
          spawnFloatingDrop(e.x, e.y, 'pez', 1);
        }
        const hieBudget = resolveDropBudget(s, {
          source: dropSource,
          itemKey: 'hie',
          baseChance: 0.25,
          distanceMult: distTier.mult,
        });
        if (e.isLargeMonster && Math.random() < hieBudget.chance) {
          spawnFloatingDrop(e.x - 10, e.y + 8, 'hie', 1);
        }
      }

      if (e.isBoss || e.isSemiBoss || e.isLeviathan || isAbyssalEnemy) {
        if (e.isLeviathan) {
          spawnFloatingDrop(e.x, e.y + 12, 'tit', e.leviathanStage === 'elder' ? 2 : 1);
          if (Math.random() < 0.65) spawnFloatingDrop(e.x + 12, e.y + 12, 'cri', 1);
          if (Math.random() < 0.55) spawnFloatingDrop(e.x - 12, e.y - 8, 'tec', 1);
          if (Math.random() < 0.5) spawnFloatingDrop(e.x + 18, e.y - 10, 'nuc_frag', 1);
          const adanLevBudget = resolveDropBudget(s, {
            source: 'leviathan',
            itemKey: 'mad_adan',
            baseChance: e.leviathanStage === 'elder' ? 0.92 : 0.45,
            baseQty: e.leviathanStage === 'elder' ? 2 : 1,
            distanceMult: distTier.mult,
          });
          if (Math.random() < adanLevBudget.chance) {
            spawnFloatingDrop(e.x - 16, e.y - 12, 'mad_adan', adanLevBudget.quantity);
          }
          if (e.leviathanStage === 'elder' || Math.random() < 0.16) {
            spawnFloatingDrop(e.x - 16, e.y + 14, 'cel_frag', 1);
          }
        } else if (e.isBoss) {
          if (Math.random() < 0.34) spawnFloatingDrop(e.x, e.y + 12, 'tit', 1);
          if (Math.random() < 0.22) spawnFloatingDrop(e.x + 12, e.y + 12, 'cri', 1);
          const adanBossBudget = resolveDropBudget(s, {
            source: 'boss',
            itemKey: 'mad_adan',
            baseChance: 0.24,
            baseQty: 1,
            distanceMult: distTier.mult,
          });
          if (Math.random() < adanBossBudget.chance) {
            spawnFloatingDrop(e.x - 10, e.y - 8, 'mad_adan', adanBossBudget.quantity);
          }
          if (isAbyssalEnemy && Math.random() < 0.06) {
            spawnFloatingDrop(e.x + 14, e.y - 8, 'cel_frag', 1);
          }
        } else if (Math.random() < 0.16) {
          spawnFloatingDrop(e.x, e.y + 10, 'tit', 1);
        }
        if (e.isBoss || e.isLeviathan) {
          tryAwardRelic(true, e.x, e.y);
        }
      }

      const fragDrops = rollWeaponFragmentDrop(
        e.isLeviathan
          ? e.leviathanStage === 'elder'
            ? 'leviathan_elder'
            : 'leviathan_adult'
          : isAbyssalEnemy || e.isBoss
            ? 'boss'
            : e.isSemiBoss
              ? 'elite'
              : 'normal',
        distTier.mult
      );
      fragDrops.forEach((fd, idx) => {
        const fragBudget = resolveDropBudget(s, {
          source: dropSource,
          itemKey: fd.key,
          baseChance: 0.72,
          baseQty: fd.amount,
          distanceMult: distTier.mult,
        });
        if (Math.random() < fragBudget.chance) {
          spawnFloatingDrop(e.x - 8 + idx * 10, e.y - 14, fd.key, fragBudget.quantity);
        }
      });

      const isMarinaUnit =
        e.kind === 'marine_patrol' ||
        e.kind === 'marine_captain' ||
        e.kind === 'marine_vice_admiral' ||
        e.kind === 'marine_admiral' ||
        e.kind === 'marine_fleet_admiral' ||
        e.kind === 'gov_agent';
      if (isMarinaUnit) {
        s.stats.marineKills = (s.stats.marineKills || 0) + 1;
        const threatGain =
          e.kind === 'marine_fleet_admiral'
            ? 20
            : e.kind === 'marine_admiral'
              ? 16
              : e.kind === 'gov_agent'
                ? 15
                : e.kind === 'marine_vice_admiral'
                  ? 12
                  : e.kind === 'marine_captain'
                    ? 9
                    : 5;
        s.marineThreat = Math.min(100, (s.marineThreat || 0) + threatGain);
        const marinaK = s.kingdoms.find((k) => k.id === 'marina');
        if (marinaK) marinaK.relation = Math.max(-100, marinaK.relation - 8);
        if (e.kind === 'gov_agent') {
          const govK = s.kingdoms.find((k) => k.id === 'gobierno_mundial');
          if (govK) govK.relation = Math.max(-100, govK.relation - 12);
        }
        logWorldEvent(
          s,
          'marina',
          `Derrotaste a ${e.name} (${e.kind === 'gov_agent' ? 'Gobierno Mundial' : 'La Marina'})`
        );
      } else if (e.isBoss || e.isLeviathan || isAbyssalEnemy) {
        logWorldEvent(s, 'combat', `Venciste a ${e.name} en combate`);
        multiplayerClientRef.current?.sendSharedWorldEvent(
          'boss',
          `🏆 ${s.playerProfile.name} venció a ${e.name}`,
          e.x,
          e.y
        );
      }

      const isStrongDfSource =
        e.isBoss ||
        e.isSemiBoss ||
        e.isLeviathan ||
        isAbyssalEnemy ||
        e.kind === 'marine_admiral' ||
        e.kind === 'marine_fleet_admiral' ||
        e.kind === 'gov_agent';
      const dfCooldownReady = s.elapsedSeconds - (s.lastDevilFruitDropAt ?? -600) >= 600;
      const dfChance =
        e.isLeviathan || e.isBoss || e.kind === 'marine_fleet_admiral' ? 0.52 : 0.32;
      if (isStrongDfSource && dfCooldownReady && Math.random() < dfChance) {
        s.lastDevilFruitDropAt = s.elapsedSeconds;
        const fruitRoll = Math.random();
        const dfKind: DevilFruitKind =
          fruitRoll < 0.34 ? 'onda' : fruitRoll < 0.67 ? 'hielo' : 'gravedad';
        const dfMeta =
          dfKind === 'hielo'
            ? { label: '❄️ Fruta Hielo (Congela)', color: '#38bdf8' }
            : dfKind === 'gravedad'
              ? { label: '🌀 Fruta Gravedad (Vórtice)', color: '#c084fc' }
              : { label: '🍊 Fruta Onda (Empuje)', color: '#fb923c' };
        const dfDrop: FloatingDrop = {
          id: eid++,
          kind: 'devil_fruit',
          devilFruitKind: dfKind,
          label: dfMeta.label,
          color: dfMeta.color,
          x: e.x + (Math.random() - 0.5) * 18,
          y: e.y + (Math.random() - 0.5) * 18,
          vx: (Math.random() - 0.5) * 28,
          vy: (Math.random() - 0.5) * 28,
          bob: Math.random() * 6,
        };
        roomTeamAgentRef.current.ensureDropSyncId(
          dfDrop,
          multiplayerClientRef.current?.getLocalPlayerId() || s.playerProfile.id
        );
        dropsRef.current.push(dfDrop);
        if (multiplayerClientRef.current?.isConnectedToRoom()) {
          multiplayerClientRef.current.spawnRoomDrop(dfDrop);
        }
      }

      if (e.stolenBag) {
        s.stats.stolenRecovered += 1;
        spawnFloatingDrop(e.x, e.y - 12, e.stolenBag.key, e.stolenBag.amount * 2);
        showToast('¡Botín recuperado al doble!');
      }

      if (e.bountyId) {
        const pb = s.pirateBounties.find((b) => b.id === e.bountyId);
        if (pb && !pb.claimed) {
          pb.claimed = true;
          pb.active = false;
          pb.targetX = undefined;
          pb.targetY = undefined;
          s.resources.oro += pb.rewardOro;
          s.stats.bountiesClaimed += 1;
          const bountyArticle: NewsArticle = {
            id: `news_bounty_${pb.id}_${s.dayCount}`,
            category: 'RECOMPENSA',
            headline: `¡${s.playerProfile.name} cobra la cabeza de ${pb.name}!`,
            body: `El Correo del Horizonte confirma la derrota de ${pb.name} (${pb.bountyValue.toLocaleString()} B). Recompensa pagada: +${pb.rewardOro} Oro y +${pb.rewardFame} Fama.`,
            day: s.dayCount,
          };
          s.newspaper.articles.unshift(bountyArticle);
          s.newspaper.articles = s.newspaper.articles.slice(0, 6);
          s.newspaper.unread = true;
          pushRoomNewsArticleIfConnected(bountyArticle);
          sfx.levelUp(s.sound);
          showToast(`¡Recompensa cobrada por ${pb.name}! +${pb.rewardOro} Oro`);
          syncLeaderboard(false);
        }
      }

      grantXpAndFame(e.isLeviathan ? 140 : e.isBoss ? 75 : 22, e.fameReward);
      grantHakiXp(
        e.isLeviathan || e.kind === 'marine_fleet_admiral' || e.kind === 'marine_admiral'
          ? 70
          : e.isBoss || e.isSemiBoss || isMarinaUnit
            ? 32
            : 12
      );
      checkWantedPosterMilestone();
      const vicMood = registerCombatVictoryMood(s, Boolean(e.isBoss || e.isLeviathan));
      if (vicMood.newMoodAlert) showToast(vicMood.newMoodAlert);
      const sitKill = registerCombatActionIntensity(s, {
        killedEnemy: true,
        isMajor: Boolean(e.isBoss || e.isSemiBoss || e.isLeviathan),
      });
      if (sitKill.alert) {
        showToast(sitKill.alert);
        pushPop(playerRef.current.x, playerRef.current.y - 30, sitKill.alert.split('!')[0] + '!', sitKill.color || '#f43f5e');
      }
      if (e.isBoss || e.isLeviathan) shiftWorldNpcMoods(s, 'victory');

      if (
        randomEventRef.current.active &&
        randomEventRef.current.targetCount > 0 &&
        (randomEventRef.current.kind === 'guerrilla_war' ||
          (randomEventRef.current.kind === 'pirate_hunt' && e.isBandit))
      ) {
        randomEventRef.current.progress += 1;
        if (randomEventRef.current.progress >= randomEventRef.current.targetCount) {
          const evTitle = randomEventRef.current.title;
          const wasPirateHunt = randomEventRef.current.kind === 'pirate_hunt';
          randomEventRef.current.active = false;
          s.resources.oro += wasPirateHunt ? 8 : 7;
          s.resources.tit += wasPirateHunt ? 2 : 1;
          grantXpAndFame(wasPirateHunt ? 75 : 65, wasPirateHunt ? 95 : 85);
          sfx.chest(s.sound);
          showToast(
            `¡${evTitle} completado! +${wasPirateHunt ? 8 : 7} Oro · +${wasPirateHunt ? 2 : 1} Titanio`
          );
          const crew = s.survivors.filter((sv) => sv.unlocked);
          const sp = crew.length > 0 ? crew[Math.floor(Math.random() * crew.length)] : null;
          const spDef = sp ? SURVIVORS_CATALOG.find((c) => c.id === sp.id) : null;
          pushComic(
            spDef?.name || 'Tripulación',
            wasPirateHunt
              ? '¡Corsarios vencidos! El horizonte vuelve a ser nuestro.'
              : '¡Emboscada despejada! Gran combate en cubierta.',
            raftRef.current.x,
            raftRef.current.y,
            spDef?.color || '#fbbf24'
          );
        }
      }

      if (s.activeStoryMissionId && (e.storyMissionId === s.activeStoryMissionId || !e.storyMissionId)) {
        advanceMissionGoal(['kill'], 1, e.x, e.y, e.storyMissionId);
      }

      if (warRef.current.active) {
        warRef.current.remaining = Math.max(0, warRef.current.remaining - 1);
        if (warRef.current.remaining === 0) {
          const wasIslandWar = warRef.current.isIslandWar;
          const targetKId = warRef.current.targetKingdomId;
          const targetCId = warRef.current.targetClanId;
          warRef.current.active = false;
          warRef.current.isIslandWar = false;
          warRef.current.targetKingdomId = null;
          warRef.current.targetClanId = null;

          const clanOro = s.clan.founded && s.clan.perks.includes('perk_oro') ? 2 : 0;
          s.stats.warsWon += 1;

          if (targetCId) {
            s.stats.islandWarsWon += 1;
            const rc = s.clan.rivals.find((c) => c.id === targetCId);
            if (rc) {
              rc.atWar = false;
              rc.conquered = true;
            }
            s.resources.oro += 10 + clanOro;
            s.resources.hie += 5;
            s.resources.tec += 2;
            grantXpAndFame(140, 175);
            showToast('¡Guerra de Clanes ganada! Clan rival sometido (+10 Oro · +5 Hie · +2 Tec)');
          } else if (wasIslandWar && targetKId) {
            s.stats.islandWarsWon += 1;
            const kState = s.kingdoms.find((k) => k.id === targetKId);
            if (kState) {
              kState.atWar = false;
              kState.conquered = true;
            }
            s.resources.oro += 12 + clanOro;
            s.resources.tit += 2;
            s.resources.cri += 1;
            grantXpAndFame(140, 180);
            showToast('¡Guerra de Islas ganada! Reino conquistado (+12 Oro · +2 Tit · +1 Cri)');
          } else {
            s.resources.oro += 5 + clanOro;
            s.resources.tit += 1;
            grantXpAndFame(90, 120);
            showToast('¡Victoria en Guerra Naval! +5 Oro · +1 Titanio');
          }
          sfx.chest(s.sound);
        }
      }

      checkTitlesAndAchievements();
      syncUi();
    },
    [advanceMissionGoal, checkTitlesAndAchievements, grantXpAndFame, pushComic, showToast, spawnFloatingDrop, syncLeaderboard, syncUi, tryAwardRelic]
  );

  const syncRoomEnemyDamage = useCallback((e: EnemyEntity, dmgApplied: number) => {
    if (!e.syncId || !multiplayerClientRef.current?.isConnectedToRoom()) return;
    roomEnemiesCoordRef.current.markLocalHit(e.syncId);
    const localId =
      multiplayerClientRef.current.getLocalPlayerId() || stateRef.current.playerProfile.id;
    multiplayerClientRef.current.sendRoomEnemyHit(
      e.syncId,
      Math.max(1, dmgApplied),
      e.x,
      e.y,
      buildEnemySyncSnapshot(e, localId)
    );
  }, []);

  const applyFloatingDropReward = useCallback(
    (d: FloatingDrop) => {
      const s = stateRef.current;
      const pl = playerRef.current;
      const raft = raftRef.current;

      if (d.kind === 'devil_fruit') {
        const dfKind = d.devilFruitKind || 'onda';
        const dfRadius = dfKind === 'gravedad' ? 355 : 330;
        s.devilFruitCurseTimer = 28;
        s.lastDevilFruitKind = dfKind;
        s.st = Math.min(s.maxSt, s.st + 24);
        s.hp = Math.min(s.maxHp, s.hp + 10);
        pushPop(pl.x, pl.y - 48, '🌊 ¡Maldición del Agua (28s)!', '#c084fc');

        if (dfKind === 'hielo') {
          explosionsRef.current.push(
            {
              x: pl.x,
              y: pl.y,
              radius: dfRadius,
              life: 0.65,
              maxLife: 0.65,
              color: 'rgba(56, 189, 248, 0.56)',
            },
            {
              x: pl.x,
              y: pl.y,
              radius: 190,
              life: 0.45,
              maxLife: 0.45,
              color: 'rgba(224, 242, 254, 0.6)',
            }
          );
          timersRef.current.shake = 0.7;
          sfx.hit(s.sound);
          pushPop(pl.x, pl.y - 32, '❄️ ¡FRUTA HIELO!', '#38bdf8');
          showToast('❄️ ¡Fruta del Demonio Hielo! Oleada congelada y ralentizada en masa');
        } else if (dfKind === 'gravedad') {
          explosionsRef.current.push(
            {
              x: pl.x,
              y: pl.y,
              radius: dfRadius,
              life: 0.6,
              maxLife: 0.6,
              color: 'rgba(168, 85, 247, 0.56)',
            },
            {
              x: pl.x,
              y: pl.y,
              radius: 165,
              life: 0.42,
              maxLife: 0.42,
              color: 'rgba(216, 180, 254, 0.55)',
            }
          );
          timersRef.current.shake = 0.85;
          sfx.explosion(s.sound);
          pushPop(pl.x, pl.y - 32, '🌀 ¡FRUTA GRAVEDAD!', '#c084fc');
          showToast('🌀 ¡Fruta del Demonio Gravedad! Enemigos agrupados al centro y ralentizados');
        } else {
          explosionsRef.current.push(
            {
              x: pl.x,
              y: pl.y,
              radius: dfRadius,
              life: 0.55,
              maxLife: 0.55,
              color: 'rgba(251, 146, 60, 0.6)',
            },
            {
              x: pl.x,
              y: pl.y,
              radius: 175,
              life: 0.4,
              maxLife: 0.4,
              color: 'rgba(250, 204, 21, 0.55)',
            }
          );
          for (let pi = projectilesRef.current.length - 1; pi >= 0; pi--) {
            const pr = projectilesRef.current[pi];
            if (!pr.fromPlayer && Math.hypot(pr.x - pl.x, pr.y - pl.y) <= dfRadius) {
              projectilesRef.current.splice(pi, 1);
            }
          }
          timersRef.current.shake = 0.9;
          sfx.explosion(s.sound);
          pushPop(pl.x, pl.y - 32, '🍊 ¡FRUTA ONDA!', '#fb923c');
          showToast('🍊 ¡Fruta del Demonio Onda! Mega empuje radial y aturdimiento masivo');
        }

        const vortexCenterX = pl.x + Math.cos(pl.angle) * 95;
        const vortexCenterY = pl.y + Math.sin(pl.angle) * 95;
        for (let ei = enemiesRef.current.length - 1; ei >= 0; ei--) {
          const en = enemiesRef.current[ei];
          const distEn = Math.hypot(en.x - pl.x, en.y - pl.y);
          if (distEn <= dfRadius + en.radius) {
            if (dfKind === 'hielo') {
              en.freezeTimer = Math.max(en.freezeTimer || 0, en.isBoss || en.isLeviathan ? 2.2 : 4.2);
              en.slowTimer = Math.max(en.slowTimer || 0, 6.0);
              en.hitT = 0.16;
              pushPop(en.x, en.y - 20, '❄️ Congelado', '#67e8f9');
            } else if (dfKind === 'gravedad') {
              if (!en.isLeviathan) {
                const pullAng = Math.atan2(vortexCenterY - en.y, vortexCenterX - en.x);
                const dVortex = Math.hypot(vortexCenterX - en.x, vortexCenterY - en.y);
                const pullStep = Math.max(0, dVortex - 34) * 0.72;
                en.x += Math.cos(pullAng) * pullStep;
                en.y += Math.sin(pullAng) * pullStep;
                en.stunTimer = Math.max(en.stunTimer || 0, en.isBoss ? 1.1 : 2.0);
                en.slowTimer = Math.max(en.slowTimer || 0, 6.5);
                en.hitT = 0.16;
                pushPop(en.x, en.y - 20, '🌀 Vórtice', '#d8b4fe');
              } else {
                en.slowTimer = Math.max(en.slowTimer || 0, 4.2);
                pushPop(en.x, en.y - en.radius * 0.4, '🌀 Gravedad', '#c084fc');
              }
            } else {
              const pushAng = Math.atan2(en.y - pl.y, en.x - pl.x);
              const pushDist = en.isLeviathan ? 55 : 185;
              en.x += Math.cos(pushAng) * pushDist;
              en.y += Math.sin(pushAng) * pushDist;
              en.stunTimer = Math.max(en.stunTimer || 0, en.isLeviathan || en.isBoss ? 1.3 : 2.6);
              en.hitT = 0.16;
              pushPop(
                en.x,
                en.y - (en.isLeviathan ? en.radius * 0.4 : 20),
                en.isLeviathan ? '💨 Repelido' : '🍊 Aturdido',
                '#fdba74'
              );
            }
          }
        }
      } else if (d.kind === 'resource' && d.resourceKey && d.amount) {
        s.resources[d.resourceKey] = (s.resources[d.resourceKey] || 0) + d.amount;
        pushPop(d.x, d.y - 12, d.label, d.color);
        const nowMs = performance.now();
        if (nowMs - lastPickupSfxAtRef.current >= 90) {
          lastPickupSfxAtRef.current = nowMs;
          sfx.pickup(s.sound);
        }
        if (
          d.resourceKey === 'pez' &&
          randomEventRef.current.active &&
          randomEventRef.current.kind === 'fish_frenzy' &&
          randomEventRef.current.targetCount > 0
        ) {
          randomEventRef.current.progress += d.amount;
          if (randomEventRef.current.progress >= randomEventRef.current.targetCount) {
            randomEventRef.current.active = false;
            s.resources.oro += 4;
            s.resources.veg += 2;
            grantXpAndFame(45, 55);
            sfx.chest(s.sound);
            showToast('¡Pesca a Torrentes completada! +4 Oro · +2 Veg');
            const crew = s.survivors.filter((sv) => sv.unlocked);
            const sp = crew.length > 0 ? crew[Math.floor(Math.random() * crew.length)] : null;
            const spDef = sp ? SURVIVORS_CATALOG.find((c) => c.id === sp.id) : null;
            pushComic(
              spDef?.name || 'Tripulación',
              '¡Bodega repleta de pescado fresco! ¡Excelente pesca, Capitán!',
              raft.x,
              raft.y,
              '#22d3ee'
            );
          }
        }
        advanceMissionGoal(['collect'], d.amount, pl.x, pl.y);
      } else if (d.kind === 'weapon' && d.weaponId) {
        const wDef = WEAPON_MAP[d.weaponId];
        if (wDef && !s.ownedWeapons.includes(d.weaponId)) {
          s.ownedWeapons.push(d.weaponId);
          const emptyIdx = s.hotbar.indexOf('');
          if (emptyIdx >= 0) s.hotbar[emptyIdx] = d.weaponId;
          sfx.chest(s.sound);
          pushPop(d.x, d.y - 16, wDef.name, getRarityColor(wDef.rarity));
          showToast(`⚔️ ¡Arma recogida: ${wDef.name}!`);
        } else {
          s.resources.oro += 2;
          sfx.pickup(s.sound);
          pushPop(d.x, d.y - 16, '+2 ORO', '#fbbf24');
        }
      } else if (d.kind === 'pvp_chest') {
        const lootSummary = applyPvpChestLoot(s, d);
        sfx.chest(s.sound);
        pushPop(d.x, d.y - 16, `🧰 ${lootSummary}`, '#f59e0b');
        showToast(`🧰 ¡Cofre PvP saqueado! ${lootSummary}`);
      }
      uiDirtyRef.current = true;
    },
    [advanceMissionGoal, grantXpAndFame, pushComic, pushPop, showToast]
  );

  const detonateExplosion = useCallback(
    (x: number, y: number, radius: number, dmg: number, isNuclear = false, weaponRarity?: Rarity) => {
      const s = stateRef.current;
      const kikoLv = getSurvivorLevel(s, 'kiko');
      const finalDmg = Math.round(dmg * (1 + kikoLv * 0.08));
      const finalRadius = hasDestiny(s, 'balistica_t3')
        ? radius * (1 + DESTINY_MODIFIERS.balistica_t3_bombRadius)
        : radius;

      explosionsRef.current.push({
        x,
        y,
        radius: finalRadius,
        life: isNuclear ? 0.52 : 0.35,
        maxLife: isNuclear ? 0.52 : 0.35,
        color: isNuclear ? 'rgba(163, 230, 53, 0.62)' : 'rgba(249, 115, 22, 0.55)',
      });
      timersRef.current.shake = 1.0;
      sfx.explosion(s.sound);

      let hitAnyEnemy = false;
      const originInSafe = isPointInSanctuaryOrSafeZone(x, y);
      for (let i = enemiesRef.current.length - 1; i >= 0; i--) {
        const e = enemiesRef.current[i];
        if (Math.hypot(e.x - x, e.y - y) <= finalRadius + e.radius) {
          if (originInSafe || isPointInSanctuaryOrSafeZone(e.x, e.y)) continue;
          if (e.isLeviathan && !isNuclear) {
            pushPop(e.x, e.y - e.radius * 0.4, '🛡️ Inmune (Solo Nuclear)', '#38bdf8');
            continue;
          }
          const mit = weaponRarity ? computeWeaponArmorMitigation(weaponRarity, e) : { mult: 1 };
          const leviSiegeMult = isNuclear && e.isLeviathan ? 1.65 : 1;
          const appliedDmg = Math.max(1, Math.round(finalDmg * mit.mult * leviSiegeMult));
          hitAnyEnemy = true;
          e.hp -= appliedDmg;
          syncRoomEnemyDamage(e, appliedDmg);
          e.hitT = 0.14;
          e.provoked = true;
          pushPop(
            e.x,
            e.y - (e.isLeviathan ? e.radius * 0.35 : 18),
            isNuclear ? `☢ -${appliedDmg}` : `-${appliedDmg}`,
            isNuclear ? '#a3e635' : '#f97316'
          );
          if (e.hp <= 0) handleEnemyDefeated(i);
        }
      }
      if (!originInSafe) {
        for (const bShip of worldBotShipsRef.current.getShips()) {
          if (bShip.garrisoned && !bShip.landIslandId) continue;
          const bx =
            (bShip.onLand || bShip.garrisoned) && bShip.landAnchorX !== undefined
              ? bShip.landAnchorX
              : bShip.x;
          const by =
            (bShip.onLand || bShip.garrisoned) && bShip.landAnchorY !== undefined
              ? bShip.landAnchorY
              : bShip.y;
          const bRadius =
            bShip.onLand || bShip.garrisoned ? 20 : getRaftHalfSize(bShip.raftLevel) * 0.68;
          if (Math.hypot(bx - x, by - y) <= finalRadius + bRadius) {
            if (isPointInSanctuaryOrSafeZone(bx, by)) continue;
            const botHit = worldBotShipsRef.current.applyPlayerDamageToShip(
              bShip.id,
              finalDmg,
              s,
              islandsRef.current
            );
            if (botHit.protectedInFort) {
              pushPop(bx, by - 26, '🛡️ Cubierto en Fortín', '#38bdf8');
            } else if (botHit.hit) {
              if (multiplayerClientRef.current?.isConnectedToRoom()) {
                multiplayerClientRef.current.sendRoomBotHit({
                  botId: bShip.id,
                  dmg: finalDmg,
                  hp: bShip.hp,
                  maxHp: bShip.maxHp,
                  sunk: botHit.sunk,
                  x: bx,
                  y: by,
                });
              }
              pushPop(bx, by - 22, `-${finalDmg} ${bShip.name.split(' ')[0]}`, '#fbbf24');
              if (botHit.sunk) {
                s.resources.oro += botHit.rewardOro;
                grantXpAndFame(Math.round(botHit.rewardFame * 0.6), botHit.rewardFame);
                for (const loot of botHit.lootBundle || []) {
                  const res = collectHarvestedResourceWithOverflow(s, loot.key, loot.amount, true, null);
                  const stored = res.addedActive + res.addedShip + res.addedWarehouse;
                  if (stored < loot.amount) {
                    spawnFloatingDrop(bx, by, loot.key, loot.amount - stored);
                  }
                }
                showToast(
                  `🏴‍☠️ ¡Navío rival ${botHit.shipName} derrotado! +${botHit.rewardOro} Oro · +${botHit.rewardFame} Fama`
                );
              }
            }
          }
        }
        const botStructHit = damageEnemyBotStructure(s, x, y, finalRadius, finalDmg);
        if (botStructHit.hit && botStructHit.structure) {
          worldBotShipsRef.current.onStructureAttackedOrDestroyed(
            botStructHit.structure,
            botStructHit.destroyed,
            islandsRef.current
          );
          pushPop(
            botStructHit.structure.x,
            botStructHit.structure.y - 20,
            botStructHit.destroyed ? '💥 Base Pirata Destruida' : `-${botStructHit.appliedDmg} Base`,
            botStructHit.destroyed ? '#fbbf24' : '#f97316'
          );
          if (botStructHit.destroyed) {
            for (const drop of botStructHit.loot) {
              const res = collectHarvestedResourceWithOverflow(s, drop.key, drop.amount, true, null);
              const stored = res.addedActive + res.addedShip + res.addedWarehouse;
              if (stored < drop.amount) {
                spawnFloatingDrop(botStructHit.structure.x, botStructHit.structure.y, drop.key, drop.amount - stored);
              }
            }
            showToast('💥 ¡Estructura pirata rival destruida por explosión! Botín recuperado');
          }
        }
      }
      if (hitAnyEnemy) {
        const sitHit = registerCombatActionIntensity(s, { hitEnemy: true });
        if (sitHit.alert) showToast(sitHit.alert);
      }

      const myInstIdAoe = activeInstanceRef.current?.instanceId || '';
      const remotePlayersAoe = multiplayerClientRef.current?.getRemotePlayersForRender(0) || [];
      for (const rp of remotePlayersAoe) {
        if ((rp.instanceId || '') !== myInstIdAoe) continue;
        if (Math.hypot(rp.x - x, rp.y - y) <= finalRadius + 18) {
          if (originInSafe || isPointInSanctuaryOrSafeZone(rp.x, rp.y)) {
            pushPop(rp.x, rp.y - 24, '🕊 Zona Segura', '#34d399');
            continue;
          }
          if (isSameRoomClan(rp, s)) {
            pushPop(rp.x, rp.y - 24, '🤝 Mismo Clan', '#34d399');
            continue;
          }
          if (rp.barrierActive) {
            pushPop(rp.x, rp.y - 26, '🤞 ¡Bloqueado!', '#34d399');
            continue;
          }
          const pvpAng = Math.atan2(rp.y - y, rp.x - x);
          const aoeBurst = buildPvpHitBurst(rp.x, rp.y, pvpAng, 'aoe');
          slashesRef.current.push(aoeBurst.slash);
          explosionsRef.current.push(aoeBurst.explosion);
          timersRef.current.shake = Math.max(timersRef.current.shake, aoeBurst.shake);
          multiplayerClientRef.current?.sendPvpHit({
            targetId: rp.id,
            dmg: Math.max(5, Math.round(finalDmg * 0.45)),
            kind: 'aoe',
            angle: pvpAng,
            knockback: 24,
          });
        }
      }
    },
    [handleEnemyDefeated, isPointInSanctuaryOrSafeZone, isSameRoomClan, pushPop, showToast, syncRoomEnemyDamage]
  );

  const openChestNode = useCallback(
    (isl: IslandEntity, nodeId: string) => {
      const node = isl.nodes.find((n) => n.id === nodeId);
      if (!node || node.depleted) return;
      const s = stateRef.current;

      const grantChestReward = () => {
        node.depleted = true;
        const chestDistMult = getDistanceTierInfo(node.x, node.y).mult;
        const chestSource = isl.isMythical
          ? 'special_island'
          : isl.biome === 'abisal'
            ? 'abyssal_chest'
            : 'chest';

        s.stats.chestsOpened += 1;
        s.resources.oro += 2 + (isl.isMythical ? 2 : 0);
        if (isl.biome === 'abisal' || isl.isMythical ? Math.random() < 0.45 : Math.random() < 0.16) {
          s.resources.tit += 1;
        }
        if ((isl.biome === 'chatarra' || isl.biome === 'abisal' || isl.isMythical) && Math.random() < 0.22) {
          s.resources.tec += 1;
        }
        if (isl.biome === 'abisal' || isl.isMythical ? Math.random() < 0.2 : Math.random() < 0.04) {
          s.resources.cri += 1;
        }

        const unownedRares = RARE_ISLAND_WEAPONS.filter((id) => !s.ownedWeapons.includes(id));
        const rareChance =
          0.07 + (hasDestiny(s, 'alquimia_t4') ? DESTINY_MODIFIERS.alquimia_t4_relicLuck * 0.45 : 0);
        if (unownedRares.length > 0 && Math.random() < rareChance) {
          const pickedId = unownedRares[Math.floor(Math.random() * unownedRares.length)];
          const wDef = WEAPON_MAP[pickedId];
          s.ownedWeapons.push(pickedId);
          const emptyIdx = s.hotbar.indexOf('');
          if (emptyIdx >= 0) s.hotbar[emptyIdx] = pickedId;
          showToast(`¡Arma rara hallada: ${wDef.name}!`);
          pushPop(node.x, node.y - 24, wDef.name, getRarityColor(wDef.rarity));
        } else {
          showToast('¡Cofre abierto! +Suministros');
          pushPop(node.x, node.y - 24, '+ORO', '#fbbf24');
        }

        tryAwardRelic(isl.biome === 'abisal' || Boolean(isl.isMythical), node.x, node.y);
        if (isl.isMythical || (isl.biome === 'abisal' && chestDistMult >= 2.0)) {
          const adanChest = resolveDropBudget(s, {
            source: chestSource,
            itemKey: 'mad_adan',
            baseChance: isl.isMythical ? 0.42 : 0.14,
            baseQty: 1,
            distanceMult: chestDistMult,
          });
          if (Math.random() < adanChest.chance) {
            s.resources.mad_adan = (s.resources.mad_adan || 0) + adanChest.quantity;
            pushPop(node.x - 10, node.y - 38, `+${adanChest.quantity} Árbol Adán`, '#f59e0b');
          }
        }

        const chestFrags = rollWeaponFragmentDrop(
          isl.biome === 'abisal' ? 'abyssal_chest' : 'chest',
          chestDistMult
        );
        chestFrags.forEach((cf, idx) => {
          const fragBudget = resolveDropBudget(s, {
            source: chestSource,
            itemKey: cf.key,
            baseChance: 0.72,
            baseQty: cf.amount,
            distanceMult: chestDistMult,
          });
          if (Math.random() < fragBudget.chance) {
            s.resources[cf.key] = (s.resources[cf.key] || 0) + fragBudget.quantity;
            pushPop(
              node.x + 10,
              node.y - 36 - idx * 12,
              `+${fragBudget.quantity} ${cf.key.replace('frag_', 'F.').toUpperCase()}`,
              '#c084fc'
            );
          }
        });
        if (Math.random() < 0.025) {
          s.resources.nuc_frag += 1;
        }
        if ((isl.biome === 'abisal' || isl.isMythical) && Math.random() < 0.04) {
          s.resources.cel_frag += 1;
        }

        sfx.chest(s.sound);
        grantXpAndFame(45, 55);
        advanceMissionGoal(['explore', 'collect'], 1, node.x, node.y);
        checkTitlesAndAchievements();
        saveState(s);
        syncUi();
      };

      roomWorldSyncRef.current.requestInstantNodeClaim(multiplayerClientRef.current, {
        id: node.id,
        kind: 'resource_node',
        nodeKind: 'chest',
        islandId: isl.id,
        x: node.x,
        y: node.y,
        maxHp: node.maxHp || 10,
        updatedBy: s.playerProfile.name || 'Capitán',
        onWin: grantChestReward,
      });
    },
    [advanceMissionGoal, checkTitlesAndAchievements, grantXpAndFame, pushPop, showToast, syncUi, tryAwardRelic]
  );

  const discoverMysteryNode = useCallback(
    (_isl: IslandEntity, node: IslandNode) => {
      if (node.depleted) return;
      const s = stateRef.current;
      if (node.kind === 'mystery_monolith') {
        const hasRobina = s.survivors.some((sv) => sv.id === 'robina' && sv.unlocked);
        if (!hasRobina) {
          pushPop(node.x, node.y - 26, '📜 Requiere a Robina', '#fbbf24');
          showToast(
            '📜 Solo la arqueóloga Robina sabe descifrar Monolitos Antiguos (Acto VI: Bastión del Juicio)'
          );
          const hint = pollContextualLazyHint(s, { nearMonolithWithoutRobina: true });
          if (hint) showToast(`${hint.title}: ${hint.text}`);
          return;
        }
      }
      if (node.mysteryId && s.discoveredMysteries?.includes(node.mysteryId)) {
        node.depleted = true;
        showToast('✨ Este monolito/huevo de pascua ya fue descubierto anteriormente');
        return;
      }

      const grantMysteryReward = () => {
        node.depleted = true;
        const mDef = node.mysteryId ? MYSTERY_MAP[node.mysteryId] : undefined;
        if (node.mysteryId) {
          if (!s.discoveredMysteries) s.discoveredMysteries = [];
          if (!s.discoveredMysteries.includes(node.mysteryId)) {
            s.discoveredMysteries.push(node.mysteryId);
          }
          for (const otherIsl of islandsRef.current) {
            for (const otherNode of otherIsl.nodes) {
              if (otherNode.mysteryId === node.mysteryId) {
                otherNode.depleted = true;
              }
            }
          }
        }
        logWorldEvent(s, 'mystery', `Descubriste ${mDef?.title || 'un misterio antiguo'}`);
        const rewardOro = mDef?.rewardOro ?? 3;
        const rewardFame = mDef?.rewardFame ?? 75;
        s.resources.oro += rewardOro;
        if (mDef?.bonusKey && mDef?.bonusAmount) {
          s.resources[mDef.bonusKey] = (s.resources[mDef.bonusKey] || 0) + mDef.bonusAmount;
        }
        grantXpAndFame(55, rewardFame);
        sfx.levelUp(s.sound);
        const count = s.discoveredMysteries?.length || 1;
        const totalMyst = WORLD_MYSTERIES_CATALOG.length;
        const title = mDef?.title || 'Misterio del Océano';
        const lore = mDef?.lore || 'Has descifrado un vestigio antiguo del mar.';
        pushPop(node.x, node.y - 26, `✨ ${title}`, mDef?.color || '#fde047');
        showToast(`✨ Descubierto (${count}/${totalMyst}): ${title} · +${rewardOro} Oro`);
        enqueuePausedDialogues([
          {
            id: `mystery_${node.id}_${Date.now()}`,
            speaker: node.kind === 'easter_egg' ? '🥚 Huevo de Pascua' : '🗿 Misterio Antiguo',
            role: `Registro ${count}/${totalMyst}`,
            mood: 'orgullo',
            color: mDef?.color || '#22d3ee',
            text: `${title}: ${lore}`,
          },
        ]);
        advanceMissionGoal(['explore'], 1, node.x, node.y);
        checkTitlesAndAchievements();
        saveState(s);
        syncUi();
      };

      roomWorldSyncRef.current.requestInstantNodeClaim(multiplayerClientRef.current, {
        id: node.id,
        kind: 'monolith',
        islandId: _isl.id,
        x: node.x,
        y: node.y,
        maxHp: node.maxHp || 100,
        updatedBy: s.playerProfile.name || 'Capitán',
        onWin: grantMysteryReward,
      });
    },
    [advanceMissionGoal, checkTitlesAndAchievements, enqueuePausedDialogues, grantXpAndFame, pushPop, showToast, syncUi]
  );

  const handleVillageAction = useCallback(
    (villageNode: IslandNode, action: 'trade' | 'pillage') => {
      if (villageNode.depleted) return;
      const s = stateRef.current;
      const kd = s.kingdoms.find((k) => k.id === (villageNode.kingdomId || 'coralia'));

      if (action === 'trade') {
        s.stats.villagesTraded += 1;
        s.resources.oro += 4;
        s.resources.agu += 2;
        s.resources.veg += 2;
        if (kd) kd.relation = Math.min(100, kd.relation + 15);
        const valeria = s.acquaintances.find((a) => a.id === 'acq_valeria');
        if (valeria) {
          valeria.affinity += 10;
          valeria.status = 'amigo';
        }
        grantXpAndFame(30, 35);
        sfx.pickup(s.sound);
        showToast(`Comercio amistoso en ${villageNode.villageName}: +4 Oro · +2 Veg`);
        advanceMissionGoal(['trade'], 1, villageNode.x, villageNode.y);
        pushComic(
          villageNode.villageName || 'Aldeano',
          '¡Gracias por comerciar en paz, Capitán!',
          villageNode.x,
          villageNode.y,
          '#34d399'
        );
        saveState(s);
        syncUi();
      } else {
        const islMatch = islandsRef.current.find((x) => x.nodes.some((n) => n.id === villageNode.id));
        const applyPillageReward = () => {
          villageNode.depleted = true;
          s.pillagedVillages.push(villageNode.id);
          s.stats.villagesPillaged += 1;
          s.resources.oro += 12;
          s.resources.mad += 10;
          s.resources.hie += 3;
          s.resources.tit += 1;
          if (kd) {
            kd.relation = Math.max(-100, kd.relation - 65);
            kd.atWar = true;
          }
          const aurelio = s.acquaintances.find((a) => a.id === 'acq_aurelio');
          if (aurelio) {
            aurelio.affinity -= 40;
            aurelio.status = 'enemigo';
          }
          const drake = s.acquaintances.find((a) => a.id === 'acq_drake');
          if (drake) {
            drake.affinity += 20;
            if (drake.affinity >= 20) drake.status = 'amigo';
          }
          spawnEnemyNear('bandit_grunt', villageNode.x + 34, villageNode.y + 20);
          spawnEnemyNear('bandit_gunner', villageNode.x - 34, villageNode.y - 20);
          tryAwardRelic(true, villageNode.x, villageNode.y);
          grantXpAndFame(75, 95);
          sfx.explosion(s.sound);
          showToast(`¡Saqueaste ${villageNode.villageName}! +12 Oro · El reino te declara enemigo`);
          saveState(s);
          syncUi();
        };

        roomWorldSyncRef.current.requestInstantNodeClaim(multiplayerClientRef.current, {
          id: villageNode.id,
          kind: 'resource_node',
          nodeKind: 'village',
          islandId: islMatch?.id || 'world',
          x: villageNode.x,
          y: villageNode.y,
          maxHp: villageNode.maxHp || 100,
          updatedBy: s.playerProfile.name || 'Capitán',
          onWin: applyPillageReward,
        });
      }
    },
    [advanceMissionGoal, grantXpAndFame, pushComic, showToast, spawnEnemyNear, syncUi, tryAwardRelic]
  );

  const doPrimaryAction = useCallback(
    (aimAngle?: number) => {
      if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current) return;
      const pl = playerRef.current;
      const s = stateRef.current;
      if (pl.cd > 0) return;

      const weapon = WEAPON_MAP[s.hotbar[s.equippedSlot]] || WEAPON_MAP.lanza_madera;
      if (aimAngle !== undefined) {
        pl.angle = aimAngle;
      } else if (aimJoyInputRef.current.active) {
        pl.angle = Math.atan2(aimJoyInputRef.current.y, aimJoyInputRef.current.x);
      } else if (pointerWorldRef.current.active) {
        pl.angle = Math.atan2(pointerWorldRef.current.y - pl.y, pointerWorldRef.current.x - pl.x);
      } else {
        const joyMag = Math.hypot(joyInputRef.current.x, joyInputRef.current.y);
        if (joyMag > 0.1) {
          // Moving with joystick: face joystick angle; only micro-assist onto targets in the forward cone
          const joyAngle = Math.atan2(joyInputRef.current.y, joyInputRef.current.x);
          pl.angle = joyAngle;
          const coneRange = Math.max(weapon.range + 75, 220);
          let forwardTarget: EnemyEntity | null = null;
          let bestDist = coneRange;
          for (const en of enemiesRef.current) {
            if (getEnemyFaction(en) === 'revolutionary' && !en.provoked) continue;
            const d = Math.hypot(en.x - pl.x, en.y - pl.y);
            if (d >= bestDist) continue;
            const angToEn = Math.atan2(en.y - pl.y, en.x - pl.x);
            let diff = Math.abs(angToEn - joyAngle);
            if (diff > Math.PI) diff = Math.PI * 2 - diff;
            if (diff <= 1.05 || d <= 62) {
              bestDist = d;
              forwardTarget = en;
            }
          }
          if (forwardTarget) {
            pl.angle = Math.atan2(forwardTarget.y - pl.y, forwardTarget.x - pl.x);
          }
        } else {
          // Standing idle: auto-face closest threat within strike radius
          const detectRange = Math.max(weapon.range + 95, 250);
          let nearestEnemy: EnemyEntity | null = null;
          let bestDist = detectRange;
          for (const en of enemiesRef.current) {
            if (getEnemyFaction(en) === 'revolutionary' && !en.provoked) continue;
            const d = Math.hypot(en.x - pl.x, en.y - pl.y);
            if (d < bestDist) {
              bestDist = d;
              nearestEnemy = en;
            }
          }
          if (nearestEnemy) {
            pl.angle = Math.atan2(nearestEnemy.y - pl.y, nearestEnemy.x - pl.x);
          }
        }
      }

      if (weapon.healAmount) {
        if (s.hp >= s.maxHp || s.st < weapon.staminaCost) return;
        pl.cd = weapon.cooldown;
        s.st -= weapon.staminaCost;
        const mult =
          (hasDestiny(s, 'alquimia_t3') ? 1 + DESTINY_MODIFIERS.alquimia_t3_heal : 1) +
          (getRelicTotals(s).healBonus || 0);
        const heal = Math.round(weapon.healAmount * mult);
        s.hp = Math.min(s.maxHp, s.hp + heal);
        sfx.eat(s.sound);
        pushPop(pl.x, pl.y - 20, `+${heal} HP`, '#34d399');
        syncUi();
        return;
      }

      const nucCheck = canFireNuclearWeapon(s, pl, weapon);
      if (weapon.isNuclear && !nucCheck.allowed) {
        pl.cd = 0.45;
        sfx.hurt(s.sound);
        showToast(`☢ ${nucCheck.reason || 'Requiere cadena nuclear completa en Buque Nv.7'}`);
        pushPop(pl.x, pl.y - 22, '☢ Cadena Nuclear Incompleta', '#fbbf24');
        return;
      }

      const fearLeviathan = enemiesRef.current.find((e) => {
        if (!e.isLeviathan) return false;
        const d = Math.hypot(e.x - pl.x, e.y - pl.y);
        if (d > Math.max(weapon.range + e.radius + 95, 440)) return false;
        const angToLev = Math.atan2(e.y - pl.y, e.x - pl.x);
        let diff = Math.abs(angToLev - pl.angle);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        const closerNormalEnemy = enemiesRef.current.some(
          (other) =>
            !other.isLeviathan &&
            Math.hypot(other.x - pl.x, other.y - pl.y) < d - e.radius * 0.5
        );
        return (diff <= 1.1 || d <= e.radius + 170) && !closerNormalEnemy;
      });
      const leviathanCheck = canFireNuclearWeapon(s, pl, { ...weapon, isNuclear: true });
      if (fearLeviathan && (!weapon.isNuclear || !leviathanCheck.allowed)) {
        pl.cd = 0.55;
        sfx.hurt(s.sound);
        pushPop(pl.x, pl.y - 24, '😨 ¡Miedo instintivo!', '#67e8f9');
        pushComic(
          s.playerProfile.name,
          'Mi instinto me paraliza ante ese coloso... ¡Solo un Buque Nuclear con cadena nuclear completa puede herirlo!',
          pl.x,
          pl.y,
          '#67e8f9'
        );
        return;
      }

      const perf = computeVitalPerformanceModifiers(s);
      pl.cd =
        weapon.category === 'espada' || weapon.category === 'lanza'
          ? weapon.cooldown * (hasDestiny(s, 'abordaje_t3') ? 1 - DESTINY_MODIFIERS.abordaje_t3_atkSpeed : 1)
          : weapon.cooldown * (hasDestiny(s, 'balistica_t3') ? 1 - DESTINY_MODIFIERS.balistica_t3_reloadSpeed : 1);
      pl.atkT = 0.16;
      const stCost = Math.round(weapon.staminaCost * perf.staminaCostMult);
      if (s.st >= stCost) s.st -= stCost;
      else s.st = 0;

      const scaledWeaponPower = getEffectiveWeaponBaseDamage(weapon);
      const hakiB = getHakiBonuses(s);
      const isCritHit = hakiB.unlocked && Math.random() < hakiB.critChance;
      const hakiDmgMult = isCritHit ? 1.4 : 1;
      const sharpMult = performance.now() < blacksmithSharpUntilRef.current ? 1.18 : 1;

      if (weapon.projSpeed) {
        const rangedMult = computeRangedMultiplier(s) * perf.rangedMult * hakiDmgMult * sharpMult;
        const dmg = Math.max(1, Math.round(scaledWeaponPower * rangedMult));
        const pellets = weapon.pellets || 1;
        const spread = weapon.spread || 0;

        if (weapon.category === 'fuego') sfx.gun(s.sound);
        else if (weapon.category === 'bomba') sfx.slash(s.sound);
        else sfx.bow(s.sound);

        for (let p = 0; p < pellets; p++) {
          const offset = pellets > 1 ? (p / (pellets - 1) - 0.5) * spread : 0;
          const ang = pl.angle + offset;
          projectilesRef.current.push({
            id: eid++,
            fromPlayer: true,
            kind: weapon.isNuclear
              ? 'nuke'
              : weapon.category === 'bomba'
                ? 'bomb'
                : weapon.isMagic
                  ? 'magic'
                  : weapon.category === 'fuego'
                    ? weapon.id === 'canon_tesla'
                      ? 'plasma'
                      : 'bullet'
                    : weapon.category === 'lanza'
                      ? 'harpoon'
                      : 'arrow',
            x: pl.x + Math.cos(ang) * 16,
            y: pl.y + Math.sin(ang) * 16,
            vx: Math.cos(ang) * weapon.projSpeed,
            vy: Math.sin(ang) * weapon.projSpeed,
            dmg,
            weaponRarity: weapon.rarity,
            aoeRadius: weapon.aoeRadius,
            isNuclear: Boolean(weapon.isNuclear),
            isMagic: Boolean(weapon.isMagic),
            life:
              (weapon.range *
                (hasDestiny(s, 'balistica_t4') ? 1 + DESTINY_MODIFIERS.balistica_t4_projRange : 1)) /
              weapon.projSpeed,
            color: weapon.isNuclear ? '#a3e635' : hakiB.armamentActive ? '#f43f5e' : getRarityColor(weapon.rarity),
          });
        }
        if (weapon.category !== 'lanza') {
          multiplayerClientRef.current?.sendCombatEvent('shot', pl.angle, pl.x, pl.y);
          syncUi();
          return;
        }
      }

      const meleeMult = computeMeleeMultiplier(s) * perf.meleeMult * hakiDmgMult * sharpMult;
      const dmg = Math.max(1, Math.round(scaledWeaponPower * meleeMult));
      const reach = weapon.range;
      const slashColor = hakiB.armamentActive ? '#f43f5e' : getRarityColor(weapon.rarity);
      slashesRef.current.push({
        x: pl.x,
        y: pl.y,
        angle: pl.angle,
        reach,
        life: 0.16,
        maxLife: 0.16,
        color: slashColor,
      });
      multiplayerClientRef.current?.sendCombatEvent('slash', pl.angle, pl.x, pl.y);
      sfx.slash(s.sound);

      const hitX = pl.x + Math.cos(pl.angle) * (reach * 0.55);
      const hitY = pl.y + Math.sin(pl.angle) * (reach * 0.55);

      const playerInSafeZone = isPointInSanctuaryOrSafeZone(pl.x, pl.y);
      if (playerInSafeZone) {
        const safeIsl = islandsRef.current.find((x) => pointInIsland(pl.x, pl.y, x));
        const distRes = registerSafeZoneDisturbance(s, safeIsl?.name || 'Zona Segura');
        if (distRes.triggered && distRes.article) {
          s.newspaper.articles = [distRes.article, ...s.newspaper.articles].slice(0, 8);
          s.newspaper.unread = true;
          pushRoomNewsArticleIfConnected(distRes.article);
          if (distRes.toast) showToast(distRes.toast);
        }
      }

      let meleeHitEnemy = false;
      for (let i = enemiesRef.current.length - 1; i >= 0; i--) {
        const e = enemiesRef.current[i];
        if (Math.hypot(e.x - hitX, e.y - hitY) <= reach * 0.65 + e.radius) {
          if (playerInSafeZone || isPointInSanctuaryOrSafeZone(e.x, e.y)) {
            pushPop(pl.x, pl.y - 24, '🕊 Santuario en Paz', '#34d399');
            continue;
          }
          if (e.isLeviathan && !weapon.isNuclear) {
            pushPop(e.x, e.y - e.radius * 0.4, '🛡️ Inmune (Solo Nuclear)', '#38bdf8');
            continue;
          }
          const mit = computeWeaponArmorMitigation(weapon.rarity, e);
          const effectiveMitMult = Math.min(1, mit.mult + (1 - mit.mult) * hakiB.armorPierce);
          const appliedDmg = Math.max(1, Math.round(dmg * effectiveMitMult));
          meleeHitEnemy = true;
          e.hp -= appliedDmg;
          syncRoomEnemyDamage(e, appliedDmg);
          e.hitT = 0.12;
          e.provoked = true;
          e.alerted = true;
          e.stealProgress = Math.max(0, e.stealProgress - 1.2);
          e.x += Math.cos(pl.angle) * 20;
          e.y += Math.sin(pl.angle) * 20;
          sfx.hit(s.sound);
          pushPop(
            e.x,
            e.y - 18,
            isCritHit
              ? `⚡ -${appliedDmg} CRÍTICO`
              : mit.armoredLabel && effectiveMitMult < 0.95 && Math.random() < 0.45
                ? `-${appliedDmg} (${mit.armoredLabel})`
                : `-${appliedDmg}`,
            isCritHit ? '#fde047' : effectiveMitMult < 1 ? '#94a3b8' : '#fbbf24'
          );
          if (e.hp <= 0) handleEnemyDefeated(i);
        }
      }
      if (meleeHitEnemy) {
        const sitMelee = registerCombatActionIntensity(s, { hitEnemy: true });
        if (sitMelee.alert) {
          showToast(sitMelee.alert);
          pushPop(pl.x, pl.y - 28, sitMelee.alert.split('!')[0] + '!', sitMelee.color || '#f43f5e');
        }
      }

      const myInstIdMelee = activeInstanceRef.current?.instanceId || '';
      const remotePlayersMelee = multiplayerClientRef.current?.getRemotePlayersForRender(0) || [];
      for (const rp of remotePlayersMelee) {
        if ((rp.instanceId || '') !== myInstIdMelee) continue;
        if (Math.hypot(rp.x - hitX, rp.y - hitY) <= reach * 0.72 + 18) {
          if (playerInSafeZone || isPointInSanctuaryOrSafeZone(rp.x, rp.y)) {
            pushPop(rp.x, rp.y - 24, '🕊 Zona Segura', '#34d399');
            continue;
          }
          if (isSameRoomClan(rp, s)) {
            pushPop(rp.x, rp.y - 24, '🤝 Mismo Clan', '#34d399');
            continue;
          }
          if (rp.barrierActive) {
            pushPop(rp.x, rp.y - 26, '🤞 ¡Bloqueado por Barrera!', '#34d399');
            continue;
          }
          sfx.hit(s.sound);
          const meleeBurst = buildPvpHitBurst(rp.x, rp.y, pl.angle, 'melee');
          slashesRef.current.push(meleeBurst.slash);
          explosionsRef.current.push(meleeBurst.explosion);
          timersRef.current.shake = Math.max(timersRef.current.shake, meleeBurst.shake);
          multiplayerClientRef.current?.sendPvpHit({
            targetId: rp.id,
            dmg: Math.max(4, Math.round(dmg * 0.55)),
            kind: 'melee',
            angle: pl.angle,
            knockback: 18,
          });
        }
      }

      for (const bShip of worldBotShipsRef.current.getShips()) {
        if (bShip.garrisoned && !bShip.landIslandId) continue;
        const bx =
          (bShip.onLand || bShip.garrisoned) && bShip.landAnchorX !== undefined
            ? bShip.landAnchorX
            : bShip.x;
        const by =
          (bShip.onLand || bShip.garrisoned) && bShip.landAnchorY !== undefined
            ? bShip.landAnchorY
            : bShip.y;
        const bRadius =
          bShip.onLand || bShip.garrisoned ? 20 : getRaftHalfSize(bShip.raftLevel) * 0.68;
        if (Math.hypot(bx - hitX, by - hitY) <= reach * 0.72 + bRadius) {
          if (playerInSafeZone || isPointInSanctuaryOrSafeZone(bx, by)) {
            pushPop(bx, by - 24, '🕊 Zona Segura', '#34d399');
            continue;
          }
          const botHit = worldBotShipsRef.current.applyPlayerDamageToShip(
            bShip.id,
            dmg,
            s,
            islandsRef.current
          );
          if (botHit.blockedFriendlyFire) {
            pushPop(bx, by - 26, '🤝 Fuego Amigo Desactivado', '#34d399');
          } else if (botHit.protectedInFort) {
            pushPop(bx, by - 26, '🛡️ Cubierto en Fortín', '#38bdf8');
          } else if (botHit.hit) {
            if (multiplayerClientRef.current?.isConnectedToRoom()) {
              multiplayerClientRef.current.sendRoomBotHit({
                botId: bShip.id,
                dmg,
                hp: bShip.hp,
                maxHp: bShip.maxHp,
                sunk: botHit.sunk,
                x: bx,
                y: by,
              });
            }
            sfx.hit(s.sound);
            pushPop(bx, by - 22, `-${dmg} ${bShip.name.split(' ')[0]}`, '#fbbf24');
            if (botHit.sunk) {
              s.resources.oro += botHit.rewardOro;
              grantXpAndFame(Math.round(botHit.rewardFame * 0.6), botHit.rewardFame);
              const lootSummaryParts: string[] = [];
              for (const loot of botHit.lootBundle || []) {
                const res = collectHarvestedResourceWithOverflow(s, loot.key, loot.amount, true, null);
                const stored = res.addedActive + res.addedShip + res.addedWarehouse;
                if (stored < loot.amount) {
                  spawnFloatingDrop(bx, by, loot.key, loot.amount - stored);
                }
                lootSummaryParts.push(`+${loot.amount} ${loot.label}`);
              }
              const lootNote = lootSummaryParts.length > 0 ? ` · Botín: ${lootSummaryParts.join(', ')}` : '';
              showToast(
                `🏴‍☠️ ¡Navío rival ${botHit.shipName} derrotado! +${botHit.rewardOro} Oro · +${botHit.rewardFame} Fama${lootNote}`
              );
            }
          }
        }
      }

      // Hit Wild / Farm Animals on islands
      for (let i = animalsRef.current.length - 1; i >= 0; i--) {
        const a = animalsRef.current[i];
        if (Math.hypot(a.x - hitX, a.y - hitY) <= reach * 0.65 + a.radius) {
          a.hitT = 0.15;
          sfx.hit(s.sound);
          pushPop(a.x, a.y - 14, `-${dmg}`, '#fca5a5');
          if (a.syncId && multiplayerClientRef.current?.isConnectedToRoom()) {
            const myId = multiplayerClientRef.current.getLocalPlayerId() || s.playerProfile.id;
            roomWorldSyncRef.current.markAnimalHit(a.syncId);
            a.hp = Math.max(1, a.hp - dmg);
            multiplayerClientRef.current.sendRoomAnimalHit(
              a.syncId,
              dmg,
              a.x,
              a.y,
              buildAnimalSyncSnapshot(a, myId)
            );
          } else {
            a.hp -= dmg;
            if (a.hp <= 0) handleAnimalDefeated(i);
          }
        }
      }

      // Hit solid fortified Compound Walls / Sealed Gates so player can breach & pillage
      for (const wall of compoundWallsRef.current) {
        if (wall.destroyed || isCompoundGatePassable(wall, islandsRef.current, s)) continue;
        if (Math.hypot(wall.x - hitX, wall.y - hitY) <= reach * 0.72 + Math.max(wall.width, wall.height) * 0.45) {
          wall.hp = Math.max(0, wall.hp - dmg);
          sfx.hit(s.sound);
          pushPop(wall.x, wall.y - 16, `-${dmg} Muro`, '#fca5a5');
          if (wall.hp <= 0) {
            wall.destroyed = true;
            explosionsRef.current.push({
              x: wall.x,
              y: wall.y,
              radius: 34,
              life: 0.3,
              maxLife: 0.3,
              color: 'rgba(251, 146, 60, 0.55)',
            });
            sfx.explosion(s.sound);
            showToast('⚔ ¡Muro fortificado derribado! Paso abierto para saquear');
          }
          break;
        }
      }

      if (!playerInSafeZone) {
        const botStructHit = damageEnemyBotStructure(s, hitX, hitY, reach * 0.72, dmg);
        if (botStructHit.blockedFriendly && botStructHit.structure) {
          pushPop(botStructHit.structure.x, botStructHit.structure.y - 22, '🤝 Estructura Aliada', '#34d399');
        } else if (botStructHit.hit && botStructHit.structure) {
          worldBotShipsRef.current.onStructureAttackedOrDestroyed(
            botStructHit.structure,
            botStructHit.destroyed,
            islandsRef.current
          );
          sfx.hit(s.sound);
          pushPop(
            botStructHit.structure.x,
            botStructHit.structure.y - 22,
            botStructHit.destroyed ? '💥 Base Destruida' : `-${botStructHit.appliedDmg} Base Rival`,
            botStructHit.destroyed ? '#fbbf24' : '#f97316'
          );
          if (botStructHit.destroyed) {
            for (const drop of botStructHit.loot) {
              const res = collectHarvestedResourceWithOverflow(s, drop.key, drop.amount, true, null);
              const stored = res.addedActive + res.addedShip + res.addedWarehouse;
              if (stored < drop.amount) {
                spawnFloatingDrop(botStructHit.structure.x, botStructHit.structure.y, drop.key, drop.amount - stored);
              }
            }
            sfx.explosion(s.sound);
            showToast('💥 ¡Base pirata rival destruida! +Botín recuperado');
          }
        }
      }

      const extraGather =
        (hasDestiny(s, 'naval_t3') ? DESTINY_MODIFIERS.naval_t3_gather : 0) +
        getRelicTotals(s).gatherBonus;

      for (const isl of islandsRef.current) {
        if (Math.hypot(isl.x - pl.x, isl.y - pl.y) > isl.radius + 95) continue;
        if (isIslandShroudedOffline(isl, s.playerProfile.id)) continue;
        for (const node of isl.nodes) {
          if (node.depleted) continue;
          if (Math.hypot(node.x - hitX, node.y - hitY) <= reach * 0.72 + 28) {
            if (node.kind === 'chest') {
              openChestNode(isl, node.id);
            } else if (node.kind === 'mystery_monolith' || node.kind === 'easter_egg') {
              discoverMysteryNode(isl, node);
            } else if (node.kind === 'village') {
              handleVillageAction(node, 'pillage');
            } else if (node.kind === 'fishing_post') {
              pushPop(node.x, node.y - 20, '🎣 Usa [E] para lanzar sedal', '#38bdf8');
            } else if (
              node.kind === 'abandoned_ruin' ||
              node.kind === 'abandoned_lighthouse' ||
              node.kind === 'shipwreck' ||
              node.kind === 'abandoned_bunker'
            ) {
              const ruinHitDmg = dmg + (weapon.mineBonus || 0) * 8;
              const inRoomNode = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
              const nextRuinHp = node.hp - ruinHitDmg;
              node.hp = inRoomNode ? Math.max(1, nextRuinHp) : nextRuinHp;
              sfx.mine(s.sound);
              pushPop(node.x, node.y - 18, `-${dmg} Explorando`, '#38bdf8');
              const awardRuinDepleted = () => {
                node.depleted = true;
                s.stats.ruinsExplored += 1;
                if (node.kind === 'abandoned_lighthouse') {
                  s.resources.cri += 2;
                  s.resources.oro += 3;
                  s.resources.tec += 1;
                  showToast('¡Faro Abandonado explorado! +2 Cristal · +3 Oro · +1 Tec');
                } else if (node.kind === 'shipwreck') {
                  s.resources.mad += 4;
                  s.resources.cht += 3;
                  s.resources.oro += 2;
                  s.resources.tec += 1;
                  if (isl.isMythical && Math.random() < 0.25) {
                    s.resources.mad_adan = (s.resources.mad_adan || 0) + 1;
                  }
                  showToast('¡Barco Encallado saqueado! +4 Mad · +3 Cht · +2 Oro · +1 Tec');
                } else if (node.kind === 'abandoned_bunker') {
                  s.resources.tec += 3;
                  s.resources.hie += 3;
                  s.resources.tit += 2;
                  showToast('¡Búnker Antiguo abierto! +3 Tec · +3 Hierro · +2 Titanio');
                } else {
                  s.resources.oro += 4;
                  s.resources.hie += 2;
                  s.resources.cri += 1;
                  s.resources.tec += 1;
                  showToast('¡Ruina Antigua explorada! +4 Oro · +2 Hierro · +1 Cri · +1 Tec');
                }
                tryAwardRelic(
                  node.kind === 'abandoned_bunker' || node.kind === 'abandoned_ruin',
                  node.x,
                  node.y
                );
                advanceMissionGoal(['explore'], 1, node.x, node.y);
                grantXpAndFame(45, 50);
                sfx.chest(s.sound);
                syncUi();
              };
              roomWorldSyncRef.current.publishNodeDamage(multiplayerClientRef.current, {
                id: node.id,
                kind: 'resource_node',
                nodeKind: node.kind,
                islandId: isl.id,
                x: node.x,
                y: node.y,
                hp: Math.max(0, nextRuinHp),
                maxHp: node.maxHp || 100,
                dmg: ruinHitDmg,
                updatedBy: s.playerProfile.name || 'Capitán',
                onDepletedWin: awardRuinDepleted,
              });
            } else if (node.kind === 'pirate_camp') {
              const inRoomNode = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
              const nextCampHp = node.hp - dmg;
              node.hp = inRoomNode ? Math.max(1, nextCampHp) : nextCampHp;
              sfx.hit(s.sound);
              const rankLabel = node.pirateRank || isl.pirateRank || 'F';
              pushPop(node.x, node.y - 20, `-${dmg} Cuartel ${rankLabel}`, '#fb7185');
              const awardCampDepleted = () => {
                node.depleted = true;
                const rm = getPirateRankInfo(rankLabel);
                s.resources.oro += rm.oro;
                s.resources.tit += rm.tit;
                s.resources.cri += rm.cri;
                s.resources.tec += rm.tec;
                grantXpAndFame(rm.xp, rm.fame);
                if (['C', 'B', 'A', 'S', 'SS', 'SSS'].includes(rankLabel)) {
                  tryAwardRelic(['A', 'S', 'SS', 'SSS'].includes(rankLabel), node.x, node.y);
                }
                if (['A', 'S', 'SS', 'SSS'].includes(rankLabel)) {
                  const hqArticle: NewsArticle = {
                    id: `hq_${Date.now()}`,
                    category: 'PORTADA',
                    headline: `¡${s.playerProfile.name} arrasa Cuartel Pirata Rango ${rankLabel}!`,
                    body: `El bastión pirata en ${isl.name} cayó bajo la ofensiva de ${s.playerProfile.name}, liberando ${rm.oro} Oro y reliquias del Viejo Mundo.`,
                    day: s.dayCount,
                  };
                  s.newspaper.articles.unshift(hqArticle);
                  s.newspaper.unread = true;
                  pushRoomNewsArticleIfConnected(hqArticle);
                }
                advanceMissionGoal(['clear_camp'], 1, node.x, node.y);
                const pirateContractRes = advanceAllianceContracts(s, 'pirate_camp', isl.name);
                if (pirateContractRes.completedContracts.length > 0) {
                  for (const art of pirateContractRes.articles) {
                    s.newspaper.articles = [art, ...s.newspaper.articles].slice(0, 8);
                    s.newspaper.unread = true;
                    pushRoomNewsArticleIfConnected(art);
                  }
                  showToast(`📜 ¡Contrato de alianza completado! +${pirateContractRes.totalOro} Oro · +${pirateContractRes.totalFame} Fama`);
                }
                showToast(
                  `🏴‍☠️ ¡Cuartel Pirata Rango ${rankLabel} destruido! +${rm.oro} Oro${
                    rm.tit > 0 ? ` · +${rm.tit} Tit` : ''
                  }${rm.cri > 0 ? ` · +${rm.cri} Cri` : ''}${rm.tec > 0 ? ` · +${rm.tec} Tec` : ''}`
                );
                sfx.explosion(s.sound);
                syncUi();
              };
              roomWorldSyncRef.current.publishNodeDamage(multiplayerClientRef.current, {
                id: node.id,
                kind: 'camp',
                nodeKind: 'pirate_camp',
                islandId: isl.id,
                x: node.x,
                y: node.y,
                hp: Math.max(0, nextCampHp),
                maxHp: node.maxHp || 150,
                dmg,
                updatedBy: s.playerProfile.name || 'Capitán',
                onDepletedWin: awardCampDepleted,
              });
            } else if (node.kind === 'marine_checkpoint') {
              const inRoomNode = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
              const nextCheckHp = node.hp - dmg;
              node.hp = inRoomNode ? Math.max(1, nextCheckHp) : nextCheckHp;
              sfx.hit(s.sound);
              pushPop(node.x, node.y - 20, `-${dmg} Puesto Marina`, '#60a5fa');
              const awardCheckpointDepleted = () => {
                node.depleted = true;
                s.resources.oro += 6;
                s.resources.hie += 4;
                s.resources.tit += 1;
                s.marineThreat = Math.min(100, (s.marineThreat || 0) + 16);
                const mk = s.kingdoms.find((k) => k.id === 'marina');
                if (mk) mk.relation = Math.max(-100, mk.relation - 18);
                logWorldEvent(s, 'marina', `Asaltaste el puesto de control de La Marina en ${isl.name}`);
                advanceMissionGoal(['clear_camp'], 1, node.x, node.y);
                grantXpAndFame(75, 95);
                showToast(`⚓ ¡Puesto de Control de La Marina en ${isl.name} derribado! +6 Oro · +4 Hie · +1 Tit`);
                sfx.explosion(s.sound);
                syncUi();
              };
              roomWorldSyncRef.current.publishNodeDamage(multiplayerClientRef.current, {
                id: node.id,
                kind: 'resource_node',
                nodeKind: 'marine_checkpoint',
                islandId: isl.id,
                x: node.x,
                y: node.y,
                hp: Math.max(0, nextCheckHp),
                maxHp: node.maxHp || 180,
                dmg,
                updatedBy: s.playerProfile.name || 'Capitán',
                onDepletedWin: awardCheckpointDepleted,
              });
            } else if (node.kind === 'marine_hq') {
              const inRoomNode = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
              const nextHqHp = node.hp - dmg;
              node.hp = inRoomNode ? Math.max(1, nextHqHp) : nextHqHp;
              sfx.hit(s.sound);
              pushPop(node.x, node.y - 22, `-${dmg} Cuartel Marina`, '#93c5fd');
              const awardMarineHqDepleted = () => {
                node.depleted = true;
                s.stats.marineBasesCleared = (s.stats.marineBasesCleared || 0) + 1;
                s.resources.oro += 16;
                s.resources.hie += 10;
                s.resources.tit += 4;
                s.resources.tec += 3;
                s.resources.frag_epico += 2;
                if (Math.random() < 0.35) s.resources.mad_adan = (s.resources.mad_adan || 0) + 1;
                s.marineThreat = Math.min(100, (s.marineThreat || 0) + 28);
                const mk = s.kingdoms.find((k) => k.id === 'marina');
                if (mk) mk.relation = Math.max(-100, mk.relation - 28);
                const mhqArticle: NewsArticle = {
                  id: `mhq_${Date.now()}`,
                  category: 'PORTADA',
                  headline: `¡${s.playerProfile.name} derrumba un Cuartel General de La Marina!`,
                  body: `La fortaleza naval en ${isl.name} fue reducida a escombros por ${s.playerProfile.name}. La Marina ha declarado alerta máxima en el sector.`,
                  day: s.dayCount,
                };
                s.newspaper.articles.unshift(mhqArticle);
                s.newspaper.articles = s.newspaper.articles.slice(0, 6);
                s.newspaper.unread = true;
                pushRoomNewsArticleIfConnected(mhqArticle);
                logWorldEvent(s, 'marina', `Destruiste el Cuartel General de La Marina en ${isl.name}`);
                tryAwardRelic(true, node.x, node.y);
                advanceMissionGoal(['clear_camp'], 1, node.x, node.y);
                const marineContractRes = advanceAllianceContracts(s, 'marine_hq', isl.name);
                if (marineContractRes.completedContracts.length > 0) {
                  for (const art of marineContractRes.articles) {
                    s.newspaper.articles = [art, ...s.newspaper.articles].slice(0, 8);
                    s.newspaper.unread = true;
                    pushRoomNewsArticleIfConnected(art);
                  }
                  showToast(`📜 ¡Contrato contra Marina completado! +${marineContractRes.totalOro} Oro · +${marineContractRes.totalFame} Fama`);
                }
                grantXpAndFame(150, 210);
                checkTitlesAndAchievements();
                showToast(`🏛️ ¡CUARTEL GENERAL DE LA MARINA DESTRUIDO! +16 Oro · +10 Hie · +4 Tit · +3 Tec · +2 F.Épico`);
                sfx.explosion(s.sound);
                syncUi();
              };
              roomWorldSyncRef.current.publishNodeDamage(multiplayerClientRef.current, {
                id: node.id,
                kind: 'resource_node',
                nodeKind: 'marine_hq',
                islandId: isl.id,
                x: node.x,
                y: node.y,
                hp: Math.max(0, nextHqHp),
                maxHp: node.maxHp || 300,
                dmg,
                updatedBy: s.playerProfile.name || 'Capitán',
                onDepletedWin: awardMarineHqDepleted,
              });
            } else if (node.kind === 'radio_tower' && node.isEnemyAntenna) {
              const inRoomNode = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
              const nextAntHp = node.hp - dmg;
              node.hp = inRoomNode ? Math.max(1, nextAntHp) : nextAntHp;
              sfx.hit(s.sound);
              pushPop(node.x, node.y - 22, `-${dmg} Antena Enemiga`, '#f43f5e');
              const awardAntennaDepleted = () => {
                node.depleted = true;
                const abortedCountdown = antennaDirectorRef.current.notifyAntennaDestroyed(
                  isl.id,
                  isl.name,
                  node.x,
                  node.y
                );
                s.resources.tec += 2;
                s.resources.oro += 3;
                grantXpAndFame(abortedCountdown ? 60 : 40, abortedCountdown ? 65 : 45);
                explosionsRef.current.push({
                  x: node.x,
                  y: node.y,
                  radius: 52,
                  life: 0.38,
                  maxLife: 0.38,
                  color: 'rgba(244, 63, 94, 0.58)',
                });
                for (const en of enemiesRef.current) {
                  if (!en.provoked && Math.hypot(en.x - node.x, en.y - node.y) <= 1450) {
                    en.alerted = false;
                    en.alertTimer = 0;
                  }
                }
                logWorldEvent(s, 'combat', `Destruiste la antena de rastreo enemigo en ${isl.name}`);
                showToast(
                  abortedCountdown
                    ? `📡 ¡Antena destruida antes de 4s en ${isl.name}! Refuerzos cancelados (+2 Tec · +3 Oro)`
                    : `📡 ¡Antena enemiga en ${isl.name} destruida! Ya no transmitirá tu posición (+2 Tec · +3 Oro)`
                );
                sfx.explosion(s.sound);
                syncUi();
              };
              roomWorldSyncRef.current.publishNodeDamage(multiplayerClientRef.current, {
                id: node.id,
                kind: 'antenna',
                islandId: isl.id,
                x: node.x,
                y: node.y,
                hp: Math.max(0, nextAntHp),
                maxHp: node.maxHp || 120,
                dmg,
                updatedBy: s.playerProfile.name || 'Capitán',
                onDepletedWin: awardAntennaDepleted,
              });
            } else {
              const gatherEval = evaluateGatheringHit(node.kind, weapon);
              if (!gatherEval.allowed) {
                const nowMs = performance.now();
                if (nowMs - lastGatherPopAtRef.current >= GATHER_POP_COOLDOWN_MS) {
                  lastGatherPopAtRef.current = nowMs;
                  sfx.hurt(s.sound);
                  pushPop(node.x, node.y - 16, gatherEval.failurePop || 'Requiere herramienta', '#f59e0b');
                }
                if (nowMs - lastGatherWarnAtRef.current >= GATHER_WARN_COOLDOWN_MS) {
                  lastGatherWarnAtRef.current = nowMs;
                  showToast(
                    gatherEval.failureToast || 'Equipa Hacha para talar o Pico para minar.'
                  );
                }
                continue;
              }

              const isTree = node.kind === 'tree';
              const gatherDmg = dmg + gatherEval.toolBonus;
              const inRoomNode = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
              const nextNodeHp = node.hp - gatherDmg;
              node.hp = inRoomNode ? Math.max(1, nextNodeHp) : nextNodeHp;
              sfx.mine(s.sound);
              pushPop(node.x, node.y - 14, isTree ? 'Tala' : 'Minando', '#93c5fd');
              const awardGatherDepleted = () => {
                node.depleted = true;
                const nearShipGather =
                  pl.onRaft ||
                  Math.hypot(pl.x - raftRef.current.x, pl.y - raftRef.current.y) <=
                    getRaftHalfSize(raftRef.current.level) + 125;
                const gatherOverflow = (
                  key: ResourceKey,
                  amt: number,
                  label: string,
                  color: string
                ) => {
                  const res = collectHarvestedResourceWithOverflow(
                    s,
                    key,
                    amt,
                    nearShipGather,
                    isl.id
                  );
                  const stored = res.addedActive + res.addedShip + res.addedWarehouse;
                  if (stored > 0) {
                    const suffix =
                      res.addedWarehouse > 0
                        ? ' (Almacén)'
                        : res.addedShip > 0
                          ? ' (Bodega)'
                          : '';
                    pushPop(node.x, node.y - 22, `+${stored} ${label}${suffix}`, color);
                  }
                  if (res.overflowBlocked > 0) {
                    pushPop(node.x, node.y - 36, '📦 Mochila/Bodega llena', '#fb7185');
                  }
                };
                if (node.kind === 'tree') {
                  gatherOverflow('mad', 2 + (weapon.harvestBonus || 0) + extraGather, 'Mad', '#e09f3e');
                } else if (node.kind === 'rock') {
                  gatherOverflow('cht', 2 + (weapon.mineBonus || 0) + extraGather, 'Cht', '#90e0ef');
                } else if (node.kind === 'coal') {
                  gatherOverflow('car', 2 + (weapon.mineBonus || 0) + extraGather, 'Car', '#a8a29e');
                } else if (node.kind === 'iron') {
                  gatherOverflow('hie', 2 + (weapon.mineBonus || 0) + extraGather, 'Hie', '#e2e8f0');
                } else if (node.kind === 'gold_vein') {
                  gatherOverflow('oro', 2 + (weapon.mineBonus ? 1 : 0), 'Oro', '#fbbf24');
                } else if (node.kind === 'tech_wreck') {
                  const tecAmt = 1 + (weapon.mineBonus ? 1 : 0);
                  gatherOverflow('tec', tecAmt, 'Tec', '#22d3ee');
                  gatherOverflow('cht', 2, 'Cht', '#90e0ef');
                } else if (node.kind === 'titanium') {
                  gatherOverflow('tit', 1 + (weapon.mineBonus ? 1 : 0) + extraGather, 'Tit', '#60a5fa');
                } else if (node.kind === 'crystal') {
                  gatherOverflow('cri', 1 + (weapon.mineBonus ? 1 : 0), 'Cri', '#c084fc');
                }
                advanceMissionGoal(['collect'], 1, node.x, node.y);
                grantXpAndFame(15, 14);
                syncUi();
              };
              roomWorldSyncRef.current.publishNodeDamage(multiplayerClientRef.current, {
                id: node.id,
                kind: 'resource_node',
                nodeKind: node.kind as 'tree' | 'rock' | 'coal' | 'iron' | 'gold_vein' | 'tech_wreck' | 'titanium' | 'crystal',
                islandId: isl.id,
                x: node.x,
                y: node.y,
                hp: Math.max(0, nextNodeHp),
                maxHp: node.maxHp || 30,
                dmg: gatherDmg,
                updatedBy: s.playerProfile.name || 'Capitán',
                onDepletedWin: awardGatherDepleted,
              });
            }
          }
        }
      }

      if (multiplayerClientRef.current?.isConnectedToRoom()) {
        multiplayerClientRef.current.sendPlayerState(buildRoomPlayerSnapshot(), true);
      }
      syncUi();
    },
    [
      advanceMissionGoal,
      buildRoomPlayerSnapshot,
      checkTitlesAndAchievements,
      discoverMysteryNode,
      grantXpAndFame,
      handleAnimalDefeated,
      handleEnemyDefeated,
      handleVillageAction,
      openChestNode,
      pushPop,
      showToast,
      syncRoomEnemyDamage,
      syncUi,
      tryAwardRelic,
    ]
  );

  const doDash = useCallback(() => {
    if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current) return;
    const s = stateRef.current;
    const pl = playerRef.current;
    const perf = computeVitalPerformanceModifiers(s);
    const dashCost = Math.round(18 * perf.staminaCostMult);
    if (s.st < dashCost || pl.dashT > 0 || pl.piloting) return;
    s.st -= dashCost;
    pl.dashT = 0.18;
    pl.invT = 0.38;
    pl.x += Math.cos(pl.angle) * (78 * Math.min(1.2, Math.max(0.65, perf.speedMult)));
    pl.y += Math.sin(pl.angle) * (78 * Math.min(1.2, Math.max(0.65, perf.speedMult)));
    sfx.dash(s.sound);
    pushPop(pl.x, pl.y - 18, 'Esquive', '#72efdd');
    if (multiplayerClientRef.current?.isConnectedToRoom()) {
      multiplayerClientRef.current.sendPlayerState(buildRoomPlayerSnapshot(), true);
    }
    syncUi();
  }, [buildRoomPlayerSnapshot, pushPop, syncUi]);

  const doEat = useCallback(() => {
    if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current) return;
    const s = stateRef.current;
    if (
      s.resources.gui <= 0 ||
      (s.hp >= s.maxHp && s.vitals.hunger >= 95 && s.vitals.mentalHealth >= 95)
    )
      return;
    s.resources.gui -= 1;
    const mult =
      (hasDestiny(s, 'alquimia_t3') ? 1 + DESTINY_MODIFIERS.alquimia_t3_heal : 1) +
      getRelicTotals(s).healBonus;
    const heal = Math.round(40 * mult);
    s.hp = Math.min(s.maxHp, s.hp + heal);
    applyEatStewToVitals(s);
    shiftWorldNpcMoods(s, 'meal');
    sfx.eat(s.sound);
    pushPop(playerRef.current.x, playerRef.current.y - 20, `+${heal} HP · +Hambre · +Mente`, '#34d399');
    saveState(s);
    syncUi();
  }, [pushPop, syncUi]);

  const handleEatVeg = useCallback(() => {
    const s = stateRef.current;
    if (s.resources.veg <= 0) return;
    if (s.hp >= s.maxHp && s.st >= s.maxSt && s.vitals.hunger >= 95) return;
    s.resources.veg -= 1;
    s.hp = Math.min(s.maxHp, s.hp + 22);
    s.st = Math.min(s.maxSt, s.st + 20);
    applyEatVegToVitals(s);
    sfx.eat(s.sound);
    pushPop(playerRef.current.x, playerRef.current.y - 20, '+22 HP · +34 Hambre', '#4ade80');
    saveState(s);
    syncUi();
  }, [pushPop, syncUi]);

  const handleDrinkWater = useCallback(() => {
    if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current) return;
    const s = stateRef.current;
    const res = applyDrinkWater(s);
    if (!res.ok) {
      showToast(res.message);
      return;
    }
    sfx.eat(s.sound);
    pushPop(playerRef.current.x, playerRef.current.y - 22, res.message, '#38bdf8');
    saveState(s);
    syncUi();
  }, [pushPop, showToast, syncUi]);

  const handleCookGreenStew = useCallback(() => {
    const s = stateRef.current;
    if (s.resources.veg < 2 || s.resources.pez < 1) return;
    s.resources.veg -= 2;
    s.resources.pez -= 1;
    s.resources.gui += 1;
    sfx.eat(s.sound);
    showToast('Guiso Verde cocinado (+1 Guiso)');
    saveState(s);
    syncUi();
  }, [showToast, syncUi]);

  const handleBuildFarmPlot = useCallback(
    (location: 'raft' | 'island') => {
      const s = stateRef.current;
      const pl = playerRef.current;
      if (s.resources.mad < 4 || s.resources.agu < 2) return;

      if (location === 'raft') {
        const count = s.farmPlots.filter((p) => p.location === 'raft').length;
        if (count >= 4) {
          showToast('Máximo 4 huertos en la cubierta del navío');
          return;
        }
        spendResources(s.resources, { mad: 4, agu: 2 });
        s.farmPlots.push({
          id: `plot_${eid++}`,
          location: 'raft',
          islandId: null,
          x: 0,
          y: 0,
          crop: null,
          growth: 0,
          watered: false,
        });
        showToast('¡Huerto construido en tu navío! Siembra plantas en Granja');
      } else {
        const isl = islandsRef.current.find((x) => pointInIsland(pl.x, pl.y, x));
        if (!isl) {
          showToast('Debes pisar una isla para construir un huerto isleño');
          return;
        }
        spendResources(s.resources, { mad: 4, agu: 2 });
        s.farmPlots.push({
          id: `plot_${eid++}`,
          location: 'island',
          islandId: isl.id,
          x: pl.x,
          y: pl.y,
          crop: null,
          growth: 0,
          watered: false,
        });
        showToast(`¡Huerto construido en ${isl.name}!`);
      }

      sfx.build(s.sound);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handlePlantCrop = useCallback(
    (plotId: string, crop: CropKind) => {
      const s = stateRef.current;
      const plot = s.farmPlots.find((p) => p.id === plotId);
      const def = CROPS_CATALOG.find((c) => c.id === crop);
      if (!plot || !def || plot.crop) return;
      if (!canAfford(s.resources, def.seedCost)) return;
      spendResources(s.resources, def.seedCost);
      plot.crop = crop;
      plot.growth = 0;
      plot.watered = false;
      sfx.pickup(s.sound);
      showToast(`Sembraste ${def.name} (cosechará comida pasivamente)`);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleWaterPlot = useCallback(
    (plotId: string) => {
      const s = stateRef.current;
      const plot = s.farmPlots.find((p) => p.id === plotId);
      if (!plot || !plot.crop || plot.watered || s.resources.agu < 1) return;
      s.resources.agu -= 1;
      plot.watered = true;
      sfx.pickup(s.sound);
      showToast('Parcela regada (crecimiento 2x)');
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleCaptureAnimal = useCallback(
    (animal: AnimalEntity) => {
      setCapturePulse(true);
      window.setTimeout(() => setCapturePulse(false), 260);
      if (!animal.capturable) {
        showToast(`${animal.name} es un animal salvaje indomable (no capturable)`);
        return;
      }
      const idx = animalsRef.current.findIndex((a) => a.id === animal.id);
      if (idx < 0) return;

      const s = stateRef.current;
      const pl = playerRef.current;
      const onIsl = islandsRef.current.find((x) => pointInIsland(pl.x, pl.y, x));
      const targetIslandId = onIsl?.id || animal.islandId;

      const raftCount = s.captiveAnimals.filter((c) => c.location === 'raft').length;
      const raftLimit = getRaftCorralLimit(s.raft.level);
      const islandCount = s.captiveAnimals.filter(
        (c) => c.location === 'island' && c.islandId === targetIslandId
      ).length;
      const islandLimit = getIslandCorralLimit(s, targetIslandId);

      const canPutRaft = raftCount < raftLimit;
      const canPutIsland = Boolean(targetIslandId) && islandCount < islandLimit;

      if (!canPutRaft && !canPutIsland) {
        showToast(
          `Corrales llenos (Navío ${raftCount}/${raftLimit} · Isla ${islandCount}/${islandLimit}). Mejora el navío o construye base.`
        );
        return;
      }
      if (s.resources.agu < 1 && s.resources.veg < 1) {
        showToast('Necesitas 1 Agua o 1 Cultivo para domar y capturar');
        return;
      }

      if (animal.syncId && multiplayerClientRef.current?.isConnectedToRoom()) {
        if (pendingAnimalCaptureIdsRef.current.has(animal.syncId)) return;
        pendingAnimalCaptureIdsRef.current.add(animal.syncId);
        const myId = multiplayerClientRef.current.getLocalPlayerId() || s.playerProfile.id;
        multiplayerClientRef.current.sendRoomAnimalCapture(
          animal.syncId,
          buildAnimalSyncSnapshot(animal, myId)
        );
        return;
      }

      if (finalizeCapturedAnimal(animal)) {
        animalsRef.current.splice(idx, 1);
      }
    },
    [finalizeCapturedAnimal, showToast]
  );

  const handleFeedCaptiveAnimal = useCallback(
    (animalId: string) => {
      const s = stateRef.current;
      const cap = s.captiveAnimals.find((a) => a.id === animalId);
      if (!cap || s.resources.veg < 1) return;
      s.resources.veg -= 1;
      cap.level += 1;
      cap.prodInterval = Math.max(10, cap.prodInterval - 1);
      sfx.eat(s.sound);
      showToast(`${cap.name} subió a Nv.${cap.level} (+producción)`);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleBreedCaptiveAnimal = useCallback(
    (animalId: string) => {
      const s = stateRef.current;
      const cap = s.captiveAnimals.find((a) => a.id === animalId);
      if (!cap) return;
      const locCount =
        cap.location === 'raft'
          ? s.captiveAnimals.filter((a) => a.location === 'raft').length
          : s.captiveAnimals.filter(
              (a) => a.location === 'island' && a.islandId === cap.islandId
            ).length;
      const locLimit =
        cap.location === 'raft'
          ? getRaftCorralLimit(s.raft.level)
          : getIslandCorralLimit(s, cap.islandId);

      if (locCount >= locLimit) {
        showToast(`Corral ${cap.location === 'raft' ? 'del navío' : 'de la isla'} lleno (${locCount}/${locLimit})`);
        return;
      }
      if (s.resources.veg < 2 || s.resources.agu < 2) return;
      s.resources.veg -= 2;
      s.resources.agu -= 2;

      const info = ANIMAL_RANCH_INFO[cap.kind];
      s.captiveAnimals.push({
        id: `cap_${eid++}`,
        kind: cap.kind,
        name: `${cap.name} (Cría)`,
        location: cap.location,
        islandId: cap.islandId,
        level: 1,
        prodTimer: 0,
        prodInterval: info.interval,
      });

      sfx.levelUp(s.sound);
      grantXpAndFame(20, 18);
      showToast(`¡Nació una cría de ${cap.name}! Mayor producción pasiva`);
      saveState(s);
      syncUi();
    },
    [grantXpAndFame, showToast, syncUi]
  );

  const doUseStealth = useCallback(() => {
    if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current) return;
    const s = stateRef.current;
    if (s.consumables.repelente <= 0) return;
    s.consumables.repelente -= 1;
    s.stealthTimer = 45;
    sfx.dash(s.sound);
    showToast('Incienso de Sigilo activo: 45s sin ataques');
    pushPop(playerRef.current.x, playerRef.current.y - 22, 'Sigilo 45s', '#c084fc');
    saveState(s);
    syncUi();
  }, [pushPop, showToast, syncUi]);

  const doSleep = useCallback(() => {
    if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current) return;
    const s = stateRef.current;
    if (warRef.current.active) {
      showToast('No puedes dormir durante una Guerra');
      return;
    }
    if (!playerRef.current.onRaft && !playerRef.current.inShelter) {
      showToast('Debes estar en tu Navío o en un Refugio para dormir');
      return;
    }
    if (s.consumables.hamaca <= 0 && !playerRef.current.inShelter) {
      showToast('Necesitas un Saco de Descanso o un Refugio');
      return;
    }
    if (!playerRef.current.inShelter) {
      s.consumables.hamaca -= 1;
    }
    s.dayCount += 1;
    s.worldGovDecree = WORLD_GOV_DECREES[s.dayCount % WORLD_GOV_DECREES.length];
    s.marineThreat = Math.max(0, (s.marineThreat || 0) - 3);
    s.hp = s.maxHp;
    s.st = s.maxSt;
    applySleepToVitals(s);
    shiftWorldNpcMoods(s, 'sleep');

    applyDailyStructureIncome(s);
    const sleepFactionSim = simulateBackgroundWorldFactions(s, weatherRef.current);
    if (sleepFactionSim.eventMessage) {
      logWorldEvent(s, 'explore', sleepFactionSim.eventMessage);
    }
    const dirStepSleep = stepNonOmniscientFactionDirector(s);
    if (dirStepSleep.headlineArticle) {
      s.newspaper.articles = [dirStepSleep.headlineArticle, ...s.newspaper.articles].slice(0, 8);
      s.newspaper.unread = true;
      pushRoomNewsArticleIfConnected(dirStepSleep.headlineArticle);
    }
    for (const child of s.family.children) {
      const age = s.dayCount - child.bornDay;
      if (age >= 4) child.stage = 'oficial';
      else if (age >= 2) child.stage = 'grumete';
    }

    enemiesRef.current = enemiesRef.current.filter((e) => e.isBoss || e.isLeviathan);
    timersRef.current.enemy = 12;
    warRef.current.cooldown = Math.max(40, warRef.current.cooldown);
    const opSleepRes = evaluateOnePieceEndgame(s, leaderboardRef.current);
    if (opSleepRes.headlineArticle) {
      s.newspaper.articles = [opSleepRes.headlineArticle, ...s.newspaper.articles].slice(0, 8);
      s.newspaper.unread = true;
      pushRoomNewsArticleIfConnected(opSleepRes.headlineArticle);
    }
    publishDailyNewspaper(s.dayCount);
    saveCheckpoint();
    sfx.chest(s.sound);
    showToast(opSleepRes.toastText || `Amanecer del Día ${s.dayCount} · Punto de control guardado`);
    saveState(s);
    syncUi();
    syncLeaderboard(false);
  }, [publishDailyNewspaper, pushRoomNewsArticleIfConnected, saveCheckpoint, showToast, syncLeaderboard, syncUi]);

  const togglePiloting = useCallback(() => {
    if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current) return;
    const pl = playerRef.current;
    const raft = raftRef.current;
    const s = stateRef.current;
    const halfRaft = getRaftHalfSize(raft.level);

    if (pl.piloting) {
      pl.piloting = false;
      showToast('Soltaste el timón');
      if (multiplayerClientRef.current?.isConnectedToRoom()) {
        multiplayerClientRef.current.sendPlayerState(buildRoomPlayerSnapshot(), true);
      }
      return;
    }

    if (s.raft.damagedMode && s.raft.level < 7) {
      showToast('¡Tu balsa está hundida/averiada! Repara el casco primero');
      return;
    }

    if (Math.hypot(pl.x - raft.x, pl.y - raft.y) <= halfRaft + 44) {
      pl.piloting = true;
      pl.x = raft.x + Math.cos(raft.angle) * (halfRaft - 20);
      pl.y = raft.y + Math.sin(raft.angle) * (halfRaft - 20);
      showToast(`Pilotando ${getShipClassName(raft.level)} · Usa el joystick`);
      if (multiplayerClientRef.current?.isConnectedToRoom()) {
        multiplayerClientRef.current.sendPlayerState(buildRoomPlayerSnapshot(), true);
      }
    } else {
      showToast('Acércate al navío para tomar el timón');
    }
  }, [buildRoomPlayerSnapshot, showToast]);

  const handleRepairRaft = useCallback(() => {
    const s = stateRef.current;
    if (s.raft.hp >= s.raft.maxHp && !s.raft.damagedMode) return;
    if (s.resources.mad < 4) {
      showToast('Necesitas 4 de Madera para reparar el casco');
      return;
    }
    if (!s.raft.damagedMode && s.resources.cht < 2) {
      showToast('Necesitas 4 Madera y 2 Chatarra');
      return;
    }
    s.resources.mad -= 4;
    if (!s.raft.damagedMode) s.resources.cht -= 2;

    s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp + 130);
    s.raft.damagedMode = false;
    raftRef.current.hp = s.raft.hp;
    raftRef.current.damagedMode = false;

    sfx.build(s.sound);
    showToast('¡Casco del navío reparado!');
    pushPop(raftRef.current.x, raftRef.current.y - 24, '+130 Casco', '#34d399');
    saveState(s);
    syncUi();
  }, [pushPop, showToast, syncUi]);

  const handleEquipWeapon = useCallback(
    (weaponId: string) => {
      const s = stateRef.current;
      let idx = s.hotbar.indexOf(weaponId);
      if (idx === -1) {
        const emptyIdx = s.hotbar.indexOf('');
        idx = emptyIdx >= 0 ? emptyIdx : s.equippedSlot;
        s.hotbar[idx] = weaponId;
      }
      s.equippedSlot = idx;
      saveState(s);
      syncUi();
    },
    [syncUi]
  );

  const handleCraftWeapon = useCallback(
    (weaponId: string) => {
      const def = WEAPON_MAP[weaponId];
      const s = stateRef.current;
      if (!def?.craftCost || s.ownedWeapons.includes(weaponId)) return;
      const gateCheck = getWeaponGateStatus(
        s,
        weaponId,
        null,
        worldNpcsRef.current,
        playerRef.current.x,
        playerRef.current.y
      );
      if (!gateCheck.allowed) {
        showToast(`🔒 ${gateCheck.reason || 'Arma bloqueada por progresión'}`);
        return;
      }
      const tierCheck = getWeaponUnlockStatus(weaponId, s.ownedWeapons);
      if (!canAfford(s.resources, def.craftCost)) return;

      spendResources(s.resources, def.craftCost);
      s.ownedWeapons.push(weaponId);
      handleEquipWeapon(weaponId);
      logWorldEvent(s, 'forge', `Forjaste el arma ${def.name} (Tier ${tierCheck.tier})`);
      sfx.build(s.sound);
      showToast(`Forjado: ${def.name}`);
      checkTitlesAndAchievements();
      saveState(s);
      syncUi();
    },
    [checkTitlesAndAchievements, handleEquipWeapon, showToast, syncUi]
  );

  const handleCraftTechPiece = useCallback(
    (techId: string) => {
      const s = stateRef.current;
      const def = TECH_PIECES_CATALOG.find((t) => t.id === techId);
      if (!def || s.craftedTech.includes(techId)) return;
      if (!canAfford(s.resources, def.cost)) return;
      spendResources(s.resources, def.cost);
      s.craftedTech.push(techId);
      sfx.levelUp(s.sound);
      showToast(`¡Tecnología ensamblada: ${def.name}!`);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleCookStew = useCallback(() => {
    const s = stateRef.current;
    if (s.resources.pez < 2 || s.resources.agu < 2) return;
    s.resources.pez -= 2;
    s.resources.agu -= 2;
    s.resources.gui += 1;
    sfx.eat(s.sound);
    showToast('Guiso cocinado (+1)');
    saveState(s);
    syncUi();
  }, [showToast, syncUi]);

  const handleCraftConsumable = useCallback(
    (kind: 'repelente' | 'hamaca') => {
      const s = stateRef.current;
      if (kind === 'repelente') {
        if (!canAfford(s.resources, { mad: 3, agu: 2, oro: 1 })) return;
        spendResources(s.resources, { mad: 3, agu: 2, oro: 1 });
        s.consumables.repelente += 1;
        showToast('Incienso de Sigilo fabricado (+1)');
      } else {
        if (!canAfford(s.resources, { mad: 5, cht: 2 })) return;
        spendResources(s.resources, { mad: 5, cht: 2 });
        s.consumables.hamaca += 1;
        showToast('Saco de Descanso fabricado (+1)');
      }
      sfx.build(s.sound);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleBuildOnIsland = useCallback(
    (kind: IslandStructure['kind']) => {
      const pl = playerRef.current;
      const s = stateRef.current;
      const isl = islandsRef.current.find((x) => pointInIsland(pl.x, pl.y, x));
      if (!isl) {
        showToast(
          kind === 'forge_gate'
            ? 'Los Portones Forja del Alba SOLO pueden construirse sobre una isla (no en mar abierto)'
            : 'Debes pisar una isla para construir'
        );
        return;
      }

      const aoeDef = AOE_BUILDINGS_CATALOG.find((b) => b.kind === kind);
      if (aoeDef && (s.ageTier || 1) < aoeDef.minAge) {
        showToast(`Requiere Edad ${aoeDef.minAge} para construir ${aoeDef.name}`);
        return;
      }

      if (kind === 'nuclear_reactor' && !s.nuclearLabBuilt) {
        showToast('Primero construye el Laboratorio Nuclear');
        return;
      }

      const extraCosts: Record<string, Partial<Record<ResourceKey, number>>> = {
        shelter: { mad: 12, cht: 6, hie: 4 },
        turret: { mad: 8, cht: 10, oro: 2 },
        extractor: { mad: 10, cht: 12, tit: 1 },
        hq: { mad: 16, cht: 12, oro: 4 },
        warehouse: { mad: 14, cht: 8 },
        nuclear_bunker: { mad: 20, hie: 10, tit: 6, tec: 3 },
        radio_antenna: { mad: 10, hie: 8, tec: 4 },
        distillery: { mad: 12, cht: 6, veg: 4 },
        nuclear_lab: { hie: 16, tit: 8, tec: 6, cri: 3 },
        nuclear_reactor: { hie: 20, tit: 12, tec: 8, cri: 5, nuc_frag: 3 },
        settlement: { mad: 14, cht: 8, veg: 3 },
        campfire: { mad: 4 },
      };

      const costs = aoeDef?.cost || extraCosts[kind] || { mad: 10, cht: 6 };
      if (!canAfford(s.resources, costs)) {
        showToast('Recursos insuficientes para construir');
        return;
      }
      spendResources(s.resources, costs);

      const wallMult = s.aoeUpgrades?.includes('ingenieria_muralla') ? 1.45 : 1;
      const baseHp =
        aoeDef?.maxHp ||
        (kind === 'campfire'
          ? 140
          : kind === 'nuclear_bunker'
          ? 650
          : kind === 'hq'
            ? 520
            : kind === 'shelter'
              ? 420
              : kind === 'nuclear_reactor' || kind === 'nuclear_lab'
                ? 440
                : 260);
      const finalHp = Math.round(baseHp * wallMult);

      // Keep placement safely inside the island surface at the player's chosen spot
      const dxI = pl.x - isl.x;
      const dyI = pl.y - isl.y;
      const dI = Math.hypot(dxI, dyI);
      const maxLandR = isl.radius * 0.82;
      const buildX = dI > maxLandR ? isl.x + (dxI / dI) * maxLandR : pl.x;
      const buildY = dI > maxLandR ? isl.y + (dyI / dI) * maxLandR : pl.y;

      const stId = `st_${(s.playerProfile.id || 'cap').slice(0, 8)}_${Date.now().toString(36)}_${eid++}`;
      const newStructure = {
        id: stId,
        islandId: isl.id,
        kind,
        x: buildX,
        y: buildY,
        level: 1,
        timer: 0,
        hp: finalHp,
        maxHp: finalHp,
        customName: kind === 'forge_gate' ? '⚒ PORTÓN FORJA DEL ALBA' : undefined,
      };
      s.islandStructures.push(newStructure);
      if (inMultiplayerRoomRef.current) {
        roomTeamAgentRef.current.publishStructureDelta(
          multiplayerClientRef.current,
          newStructure,
          s.playerProfile.name || 'Capitán',
          s.clan.founded ? s.clan.roomClanId || undefined : undefined
        );
      }

      if (kind === 'hq') {
        s.hqIslandId = isl.id;
        s.hqIslandName = isl.name;
        saveCheckpoint(`Cuartel: ${isl.name}`);
      } else if (kind === 'shelter' || kind === 'nuclear_bunker') {
        saveCheckpoint(
          kind === 'nuclear_bunker' ? `Búnker Nuclear: ${isl.name}` : `Refugio: ${isl.name}`
        );
      } else if (kind === 'nuclear_lab') {
        s.nuclearLabBuilt = true;
      } else if (kind === 'nuclear_reactor') {
        s.nuclearReactorBuilt = true;
      } else if (kind === 'radio_antenna') {
        s.stats.radiosBuilt = (s.stats.radiosBuilt || 0) + 1;
        s.shipRadioBuilt = true;
      } else if (kind === 'forge_gate') {
        // Station a dedicated Master Forjador at the player's newly built Portón Forja del Alba on this island
        const hasNearbyForger = worldNpcsRef.current.some(
          (w) =>
            (w.role === 'forjador' || w.role === 'armero') &&
            Math.hypot(w.x - buildX, w.y - buildY) <= 95
        );
        if (!hasNearbyForger) {
          const newForger: WorldNpcEntity = {
            id: `wnpc_custom_forjador_${stId}`,
            role: 'forjador',
            name: 'Forjador del Alba',
            title: 'Maestro del Portón Propio',
            islandId: isl.id,
            islandName: isl.name,
            x: buildX + 26,
            y: buildY + 10,
            color: '#38f8e2',
            hatColor: '#0f172a',
            specialty: 'Forja armas Épicas, Legendarias y Divinas en tu propio Portón Forja del Alba',
            greeting: '¡Has alzado tu propio Portón Forja del Alba en esta isla! El yunque astral es tuyo.',
            discovered: true,
          };
          worldNpcsRef.current.push(newForger);
          if (!s.discoveredWorldNpcs.some((d) => d.id === newForger.id)) {
            s.discoveredWorldNpcs.push({ ...newForger });
          }
        }
      }

      sfx.build(s.sound);
      showToast(
        kind === 'campfire'
          ? `🔥 ¡Fogata de Campamento encendida en ${isl.name}! Tus tripulantes compartirán historias aquí`
          : kind === 'forge_gate'
          ? `⚒ ¡Portón Forja del Alba construido en ${isl.name} con Forjador residente!`
          : aoeDef
            ? `🏛️ ¡${aoeDef.name} construido en ${isl.name}! (${finalHp} HP)`
            : kind === 'hq'
              ? `¡Cuartel General y Punto de Control establecidos en ${isl.name}!`
              : kind === 'nuclear_bunker'
                ? `☢ Búnker Nuclear construido en ${isl.name}!`
                : kind === 'nuclear_lab'
                  ? `⚛ ¡Laboratorio Nuclear construido en ${isl.name}! (Paso 1/4 completo)`
                  : kind === 'nuclear_reactor'
                    ? `☢ ¡Reactor Nuclear operativo en ${isl.name}! Usa Traje Antirradiación`
                    : kind === 'radio_antenna'
                      ? `📡 ¡Antena de Radio erigida en ${isl.name}! Reduce interferencias de Hackers`
                      : kind === 'distillery'
                        ? `🍺 ¡Destilería instalada en ${isl.name}! Producirá Ron/Alcohol`
                        : kind === 'warehouse'
                          ? 'Almacén Seguro construido (+1 Oro diario y protege botín)'
                          : kind === 'shelter'
                            ? `Refugio Seguro y Punto de Control creados en ${isl.name}`
                            : kind === 'turret'
                              ? 'Torreta instalada en isla'
                              : 'Extractor instalado en isla'
      );
      advanceMissionGoal(['build'], 1, buildX, buildY);
      checkTitlesAndAchievements();
      saveState(s);
      syncUi();
    },
    [advanceMissionGoal, checkTitlesAndAchievements, saveCheckpoint, showToast, syncUi]
  );

  const handleUpgradeAge = useCallback(() => {
    const s = stateRef.current;
    const nextAge = (s.ageTier || 1) + 1;
    const def = AOE_AGES_CATALOG.find((a) => a.tier === nextAge);
    if (!def) return;
    if (!canAfford(s.resources, def.cost)) {
      showToast('Recursos insuficientes para avanzar de Edad');
      return;
    }
    spendResources(s.resources, def.cost);
    s.ageTier = def.tier;
    for (const st of s.islandStructures) {
      if (st.maxHp) {
        st.maxHp = Math.round(st.maxHp * 1.15);
        st.hp = Math.min(st.maxHp, (st.hp || st.maxHp) + 60);
        if (inMultiplayerRoomRef.current) {
          roomTeamAgentRef.current.publishStructureDelta(
            multiplayerClientRef.current,
            st,
            s.playerProfile.name || 'Capitán',
            s.clan.founded ? s.clan.roomClanId || undefined : undefined
          );
        }
      }
    }
    advanceMissionGoal(['age'], 1, playerRef.current.x, playerRef.current.y);
    grantXpAndFame(120, 150);
    sfx.levelUp(s.sound);
    showToast(`🏛️ ¡Has avanzado a ${def.name}! Nuevos edificios y tecnologías desbloqueados`);
    saveState(s);
    syncUi();
  }, [advanceMissionGoal, grantXpAndFame, showToast, syncUi]);

  const handleTrainIslandUnit = useCallback(
    (kind: 'villager' | 'farmer' | 'guard' | 'patrol_ship') => {
      const pl = playerRef.current;
      const s = stateRef.current;
      const isl = islandsRef.current.find((x) => pointInIsland(pl.x, pl.y, x));
      if (!isl) {
        showToast('Debes estar sobre una isla para entrenar unidades');
        return;
      }
      const popStats = getPopulationStats(s);
      if (popStats.pop >= popStats.popCap) {
        showToast('Población al máximo: construye más Casas Isleñas');
        return;
      }
      const costs: Record<typeof kind, Partial<Record<ResourceKey, number>>> = {
        villager: { mad: 4, gui: 3 },
        farmer: { mad: 4, veg: 2, agu: 1 },
        guard: { hie: 6, oro: 4 },
        patrol_ship: { mad: 10, hie: 6, oro: 6 },
      };
      if (!canAfford(s.resources, costs[kind])) return;
      spendResources(s.resources, costs[kind]);

      const ux = kind === 'patrol_ship' ? isl.x + isl.radius + 45 : pl.x + (Math.random() - 0.5) * 32;
      const uy = kind === 'patrol_ship' ? isl.y : pl.y + (Math.random() - 0.5) * 32;
      const hp = kind === 'patrol_ship' ? 220 : kind === 'guard' ? 140 : kind === 'farmer' ? 90 : 85;
      const role =
        kind === 'villager'
          ? 'Recolector'
          : kind === 'farmer'
            ? 'Granjero Cultivador'
            : kind === 'guard'
              ? 'Centinela'
              : 'Patrulla Naval';
      const unit: IslandUnit = {
        id: `unit_${eid++}`,
        islandId: isl.id,
        kind,
        role,
        x: ux,
        y: uy,
        vx: 0,
        vy: 0,
        hp,
        maxHp: hp,
        targetX: ux,
        targetY: uy,
        gaitPhase: 0,
        cd: 0.4,
      };
      s.islandUnits.push(unit);
      sfx.build(s.sound);
      showToast(
        kind === 'villager'
          ? `🧑‍🌾 Aldeano entrenado en ${isl.name}`
          : kind === 'farmer'
            ? `🌾 Granjero reclutado en ${isl.name}: cuidará y acelerará tus cultivos`
            : kind === 'guard'
              ? `⚔️ Guardia armado desplegado en ${isl.name}`
              : `⛵ Barco Patrulla botado en ${isl.name}`
      );
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleResearchAoeTech = useCallback(
    (techId: string) => {
      const s = stateRef.current;
      if (s.aoeUpgrades?.includes(techId)) return;
      const tech = AOE_TECHS_CATALOG.find((x) => x.id === techId);
      if (!tech || (s.ageTier || 1) < tech.minAge) return;
      if (!canAfford(s.resources, tech.cost)) return;
      spendResources(s.resources, tech.cost);
      s.aoeUpgrades.push(techId);
      if (techId === 'ingenieria_muralla') {
        for (const st of s.islandStructures) {
          if (st.maxHp) {
            st.maxHp = Math.round(st.maxHp * 1.45);
            st.hp = st.maxHp;
            if (inMultiplayerRoomRef.current) {
              roomTeamAgentRef.current.publishStructureDelta(
                multiplayerClientRef.current,
                st,
                s.playerProfile.name || 'Capitán',
                s.clan.founded ? s.clan.roomClanId || undefined : undefined
              );
            }
          }
        }
      }
      sfx.levelUp(s.sound);
      showToast(`⚒️ Tecnología Imperial investigada: ${tech.name}`);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleRepairStructures = useCallback(() => {
    const s = stateRef.current;
    if (s.resources.mad < 4) return;
    const damaged = s.islandStructures.filter((st) => st.maxHp && (st.hp ?? st.maxHp) < st.maxHp);
    if (damaged.length === 0) return;
    s.resources.mad -= 4;
    for (const st of damaged) {
      st.hp = st.maxHp;
      if (inMultiplayerRoomRef.current) {
        roomTeamAgentRef.current.publishStructureDelta(
          multiplayerClientRef.current,
          st,
          s.playerProfile.name || 'Capitán',
          s.clan.founded ? s.clan.roomClanId || undefined : undefined
        );
      }
    }
    sfx.build(s.sound);
    showToast(`🔧 ${damaged.length} estructura(s) reparadas al 100%`);
    saveState(s);
    syncUi();
  }, [showToast, syncUi]);

  const handleUnlockWarshipPassive = useCallback(
    (passiveId: string) => {
      const s = stateRef.current;
      if (hasWarshipPassive(s, passiveId)) return;
      const wp = WARSHIP_PASSIVES_CATALOG.find((x) => x.id === passiveId);
      if (!wp || s.raft.level < wp.minRaftLevel || !canAfford(s.resources, wp.cost)) return;
      spendResources(s.resources, wp.cost);
      s.warshipPassives.push(passiveId);
      s.raft.maxHp = computeRaftMaxHp(s);
      sfx.levelUp(s.sound);
      showToast(`⚙️ Pasiva de Buque activada: ${wp.name}`);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleUnlockNuclearShield = useCallback(() => {
    const s = stateRef.current;
    const cost = NUCLEAR_SHIELD_COST;
    if (s.warshipNuclearShield || s.raft.level < 7 || !canAfford(s.resources, cost)) return;
    spendResources(s.resources, cost);
    s.warshipNuclearShield = true;
    s.raft.maxHp = computeRaftMaxHp(s);
    s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp + 220);
    sfx.levelUp(s.sound);
    showToast('☢️ ¡Blindaje Nuclear de Buque activado! Cadena nuclear lista para ojivas');
    checkTitlesAndAchievements();
    saveState(s);
    syncUi();
  }, [checkTitlesAndAchievements, showToast, syncUi]);

  const handleCraftRadiationSuit = useCallback(() => {
    const s = stateRef.current;
    const cost = { tit: 6, cri: 4, tec: 4, cht: 6 };
    if (s.radiationSuitCrafted || !s.nuclearLabBuilt || !canAfford(s.resources, cost)) return;
    spendResources(s.resources, cost);
    s.radiationSuitCrafted = true;
    s.radiationExposure = Math.max(0, (s.radiationExposure || 0) - 50);
    sfx.levelUp(s.sound);
    showToast('🦺 Traje Antirradiación equipado (bloquea 90% de radiación)');
    saveState(s);
    syncUi();
  }, [showToast, syncUi]);

  const handleBuildShipRadio = useCallback(() => {
    const s = stateRef.current;
    const cost = { tec: 4, hie: 6, cht: 6 };
    if (s.shipRadioBuilt || !canAfford(s.resources, cost)) return;
    spendResources(s.resources, cost);
    s.shipRadioBuilt = true;
    s.stats.radiosBuilt = (s.stats.radiosBuilt || 0) + 1;
    s.jammedTimer = 0;
    sfx.levelUp(s.sound);
    showToast('📻 ¡Radio Transmisor Naval instalado! Inmunidad contra interferencias de hackers');
    checkTitlesAndAchievements();
    saveState(s);
    syncUi();
  }, [checkTitlesAndAchievements, showToast, syncUi]);

  const handleBrewAlcohol = useCallback(() => {
    const s = stateRef.current;
    if (s.resources.veg < 3 || s.resources.agu < 2) return;
    s.resources.veg -= 3;
    s.resources.agu -= 2;
    s.resources.alc = (s.resources.alc || 0) + 1;
    sfx.eat(s.sound);
    showToast('🍺 Ron destilado (+1 Alcohol)');
    saveState(s);
    syncUi();
  }, [showToast, syncUi]);

  const handleDrinkAlcohol = useCallback(() => {
    const s = stateRef.current;
    if ((s.resources.alc || 0) <= 0) return;
    s.resources.alc -= 1;
    s.hp = Math.min(s.maxHp, s.hp + 20);
    s.vitals.mentalHealth = Math.min(100, s.vitals.mentalHealth + 25);
    s.hangoverTimer = Math.min(60, (s.hangoverTimer || 0) + 22);
    sfx.eat(s.sound);
    pushPop(playerRef.current.x, playerRef.current.y - 22, '+25 Mente · +20 HP (Resaca luego)', '#fbbf24');
    showToast('🍺 Bebiste Ron (+25 Mente, +20 HP · cuidado con la resaca)');
    saveState(s);
    syncUi();
  }, [pushPop, showToast, syncUi]);

  const handleSendChildMission = useCallback(
    (childId: string, kind: 'explore' | 'trade' | 'raid') => {
      const s = stateRef.current;
      const child = s.family.children.find((c) => c.id === childId);
      if (!child || child.activeMission) return;
      const raft = raftRef.current;
      const knownIsl = islandsRef.current.find((i) => i.discovered) || islandsRef.current[0];
      const ang = Math.random() * Math.PI * 2;
      const targetX = knownIsl ? knownIsl.x : raft.x + Math.cos(ang) * 900;
      const targetY = knownIsl ? knownIsl.y : raft.y + Math.sin(ang) * 900;
      const totalSec = kind === 'explore' ? 28 : kind === 'trade' ? 35 : 42;
      child.activeMission = {
        targetIslandId: knownIsl?.id,
        targetX,
        targetY,
        targetName: knownIsl ? knownIsl.name : 'Horizonte Norte',
        kind,
        remainingSec: totalSec,
        totalSec,
      };
      sfx.dash(s.sound);
      showToast(`⛵ ${child.name} zarpó en misión de ${kind} hacia ${child.activeMission.targetName}`);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleNpcForgeWeapon = useCallback(
    (weaponId: string) => {
      const s = stateRef.current;
      const def = WEAPON_MAP[weaponId];
      if (!def?.craftCost || s.ownedWeapons.includes(weaponId)) return;
      const gateCheck = getWeaponGateStatus(
        s,
        weaponId,
        activeMerchantNpc?.role || null,
        worldNpcsRef.current,
        playerRef.current.x,
        playerRef.current.y
      );
      if (!gateCheck.allowed) {
        showToast(`🔒 ${gateCheck.reason || 'Arma bloqueada por progresión'}`);
        return;
      }
      if (!canAfford(s.resources, def.craftCost)) return;
      spendResources(s.resources, def.craftCost);
      s.ownedWeapons.push(weaponId);
      if (isNpcForgedRarity(def.rarity)) {
        s.stats.celestialForged = (s.stats.celestialForged || 0) + 1;
      }
      logWorldEvent(s, 'forge', `Forjaste ${def.name} (${def.rarity}) en herrería`);
      const emptyIdx = s.hotbar.indexOf('');
      const slot = emptyIdx >= 0 ? emptyIdx : s.equippedSlot;
      s.hotbar[slot] = weaponId;
      s.equippedSlot = slot;
      sfx.levelUp(s.sound);
      showToast(`⚒️ ¡${def.name} (${def.rarity.toUpperCase()}) forjada y equipada!`);
      pushPop(playerRef.current.x, playerRef.current.y - 26, `⚒ ${def.name}`, getRarityColor(def.rarity));
      checkTitlesAndAchievements();
      saveState(s);
      syncUi();
    },
    [checkTitlesAndAchievements, pushPop, showToast, syncUi]
  );

  const handleNpcTradeAction = useCallback(
    (action: WorldNpcTradeAction) => {
      const s = stateRef.current;
      const r = s.resources;
      const g = (baseOro: number) => getAdjustedTradeGoldCost(baseOro, s);
      if (action === 'buy_mad' && r.oro >= g(2)) { r.oro -= g(2); r.mad += 6; }
      else if (action === 'buy_cht' && r.oro >= g(2)) { r.oro -= g(2); r.cht += 5; }
      else if (action === 'buy_agu' && r.oro >= g(2)) { r.oro -= g(2); r.agu += 5; }
      else if (action === 'buy_pez' && r.oro >= g(2)) { r.oro -= g(2); r.pez += 4; }
      else if (action === 'buy_gui' && r.oro >= g(3)) { r.oro -= g(3); r.gui += 2; }
      else if (action === 'buy_hie' && r.oro >= g(4)) { r.oro -= g(4); r.hie += 4; }
      else if (action === 'buy_tit' && r.oro >= g(15)) { r.oro -= g(15); r.tit += 2; }
      else if (action === 'buy_cri' && r.oro >= g(20)) { r.oro -= g(20); r.cri += 1; }
      else if (action === 'buy_tec' && r.oro >= g(16)) { r.oro -= g(16); r.tec += 1; }
      else if (action === 'buy_mad_adan' && r.oro >= g(95)) { r.oro -= g(95); r.mad_adan = (r.mad_adan || 0) + 1; }
      else if (action === 'buy_repelente' && r.oro >= g(4)) { r.oro -= g(4); s.consumables.repelente += 1; }
      else if (action === 'buy_hamaca' && r.oro >= g(4)) { r.oro -= g(4); s.consumables.hamaca += 1; }
      else if (action === 'buy_alc' && r.oro >= g(3)) { r.oro -= g(3); r.alc += 2; }
      else if (action === 'sell_mad' && r.mad >= 6) { r.mad -= 6; r.oro += 3; }
      else if (action === 'sell_pez' && r.pez >= 4) { r.pez -= 4; r.oro += 3; }
      else if (action === 'sell_cht' && r.cht >= 6) { r.cht -= 6; r.oro += 3; }
      else if (action === 'sell_car' && r.car >= 5) { r.car -= 5; r.oro += 4; }
      else if (action === 'repair_hull_npc' && r.oro >= g(4)) {
        r.oro -= g(4);
        s.raft.hp = s.raft.maxHp;
        s.raft.damagedMode = false;
        raftRef.current.hp = s.raft.hp;
        raftRef.current.damagedMode = false;
      } else if (action === 'cure_ailments_npc' && r.oro >= g(5)) {
        r.oro -= g(5);
        s.hp = s.maxHp;
        s.radiationExposure = 0;
        s.hangoverTimer = 0;
        s.vitals.mentalHealth = Math.min(100, s.vitals.mentalHealth + 35);
      } else if ((action === 'map_forjador' || action === 'map_armero') && r.oro >= g(action === 'map_forjador' ? 5 : 4)) {
        const role = action === 'map_forjador' ? 'forjador' : 'armero';
        r.oro -= g(action === 'map_forjador' ? 5 : 4);
        const found = worldNpcsRef.current.find((n) => n.role === role);
        if (found) {
          if (!s.discoveredWorldNpcs.some((d) => d.id === found.id)) {
            s.discoveredWorldNpcs.push({
              id: found.id,
              role: found.role,
              name: found.name,
              islandName: found.islandName,
              x: found.x,
              y: found.y,
            });
          }
          showToast(`🗺️ Coordenadas de ${found.name} (${found.islandName}): (${Math.round(found.x)}, ${Math.round(found.y)})`);
        } else {
          showToast('🗺️ Navega a las islas del cuadrante Noreste para hallar un Portón Forja del Alba');
        }
      } else if (action === 'map_leviathan' && r.oro >= g(6)) {
        r.oro -= g(6);
        const lev = enemiesRef.current.find((e) => e.isLeviathan);
        showToast(
          lev
            ? `🐋 Rey del Mar detectado en (${Math.round(lev.x)}, ${Math.round(lev.y)})`
            : '🐋 Aguas Calmas: los Reyes del Mar Ancianos rondan más allá de 2700m'
        );
      } else if (action === 'map_bounty' && r.oro >= g(4)) {
        r.oro -= g(4);
        const pb = s.pirateBounties.find((b) => !b.claimed);
        showToast(pb ? `☠️ Cartel marcado: ${pb.name} (Recompensa ${pb.rewardOro} Oro)` : 'Todos los carteles cobrados');
      } else if (action === 'transmute_epic_to_leg' && r.frag_epico >= 3 && r.oro >= g(6)) {
        r.frag_epico -= 3;
        r.oro -= g(6);
        r.frag_legendario += 1;
      } else if (action === 'transmute_leg_to_div' && r.frag_legendario >= 3 && r.oro >= g(12)) {
        r.frag_legendario -= 3;
        r.oro -= g(12);
        r.frag_divino += 1;
      } else if (action === 'hacker_antennas' && r.oro >= g(3)) {
        r.oro -= g(3);
        const plPos = playerRef.current;
        const antennas: Array<{ x: number; y: number; islandName: string; d: number }> = [];
        for (const isl of islandsRef.current) {
          for (const node of isl.nodes) {
            if (node.kind === 'radio_tower' && node.isEnemyAntenna && !node.depleted) {
              antennas.push({
                x: node.x,
                y: node.y,
                islandName: isl.name,
                d: Math.hypot(node.x - plPos.x, node.y - plPos.y),
              });
            }
          }
        }
        antennas.sort((a, b) => a.d - b.d);
        const nearest = antennas[0];
        if (nearest) {
          s.customWaypoint = { x: nearest.x, y: nearest.y, label: `📡 Antena (${nearest.islandName})` };
          showToast(`📡 Antena enemiga triangulada en ${nearest.islandName} (${Math.round(nearest.d)}m) — marcada en brújula`);
        } else {
          showToast('📡 No detecto antenas enemigas activas en los sectores explorados.');
        }
      } else if (action === 'hacker_pirate_camp' && r.oro >= g(4)) {
        r.oro -= g(4);
        const plPos = playerRef.current;
        const camps: Array<{ x: number; y: number; islandName: string; rank: string; d: number }> = [];
        for (const isl of islandsRef.current) {
          for (const node of isl.nodes) {
            if (node.kind === 'pirate_camp' && !node.depleted) {
              camps.push({
                x: node.x,
                y: node.y,
                islandName: isl.name,
                rank: node.pirateRank || isl.pirateRank || 'D',
                d: Math.hypot(node.x - plPos.x, node.y - plPos.y),
              });
            }
          }
        }
        camps.sort((a, b) => a.d - b.d);
        const nearest = camps[0];
        if (nearest) {
          s.customWaypoint = { x: nearest.x, y: nearest.y, label: `🏴‍☠️ Campamento ${nearest.rank}` };
          showToast(`🏴‍☠️ Campamento Pirata (${nearest.rank}) en ${nearest.islandName} (${Math.round(nearest.d)}m) marcado`);
        } else {
          showToast('🏴‍☠️ Sin campamentos pirata activos en el radar local.');
        }
      } else if (action === 'hacker_bounty' && r.oro >= g(4)) {
        r.oro -= g(4);
        const activeBoss = enemiesRef.current.find((en) => en.bountyId);
        const pb = s.pirateBounties.find((b) => !b.claimed);
        if (activeBoss) {
          s.customWaypoint = { x: activeBoss.x, y: activeBoss.y, label: `☠️ ${activeBoss.name}` };
          showToast(`☠️ Señal fijada sobre ${activeBoss.name} — marcado en brújula`);
        } else if (pb) {
          if (typeof pb.targetX === 'number' && typeof pb.targetY === 'number') {
            s.customWaypoint = { x: pb.targetX, y: pb.targetY, label: `☠️ ${pb.name}` };
          }
          showToast(`☠️ Cartel rastreado: ${pb.name} (Recompensa ${pb.rewardOro} Oro)`);
        } else {
          showToast('☠️ Todos los objetivos buscados ya fueron neutralizados.');
        }
      } else if (action === 'hacker_leviathan' && r.oro >= g(5)) {
        r.oro -= g(5);
        const plPos = playerRef.current;
        const bigTarget = [...enemiesRef.current]
          .filter((en) => en.isLeviathan || en.isBoss)
          .sort((a, b) => Math.hypot(a.x - plPos.x, a.y - plPos.y) - Math.hypot(b.x - plPos.x, b.y - plPos.y))[0];
        if (bigTarget) {
          s.customWaypoint = { x: bigTarget.x, y: bigTarget.y, label: `🐋 ${bigTarget.name}` };
          showToast(`🐋 ${bigTarget.name} localizado (${Math.round(Math.hypot(bigTarget.x - plPos.x, bigTarget.y - plPos.y))}m)`);
        } else {
          showToast('🐋 Aguas calmas aquí; los Reyes del Mar emergen más allá de 2400m del centro.');
        }
      } else if (action === 'hacker_safe_island' && r.oro >= g(2)) {
        r.oro -= g(2);
        const plPos = playerRef.current;
        const safeIsl = [...islandsRef.current]
          .filter((isl) => getIslandFactionControl(isl) === 'neutral_safe')
          .sort((a, b) => Math.hypot(a.x - plPos.x, a.y - plPos.y) - Math.hypot(b.x - plPos.x, b.y - plPos.y))[0];
        if (safeIsl) {
          s.customWaypoint = { x: safeIsl.x, y: safeIsl.y, label: `🕊 ${safeIsl.name}` };
          showToast(`🕊 Isla Segura "${safeIsl.name}" marcada en tu brújula (${Math.round(Math.hypot(safeIsl.x - plPos.x, safeIsl.y - plPos.y))}m)`);
        } else {
          showToast('🕊 El archipiélago cercano no registra puertos neutrales; sigue explorando.');
        }
      } else {
        return;
      }
      sfx.pickup(s.sound);
      if (!action.startsWith('hacker_') && !action.startsWith('map_')) {
        showToast('Operación completada');
      }
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const applyCanvasQualityDpr = useCallback((useCachedRect = false) => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    let w = sizeRef.current.width;
    let h = sizeRef.current.height;
    if (!useCachedRect || w <= 0 || h <= 0) {
      const rect = stage.getBoundingClientRect();
      w = Math.max(320, Math.floor(rect.width));
      h = Math.max(240, Math.floor(rect.height));
    }

    const q = stateRef.current.settings?.graphicsQuality || 'medio';
    const turbo = hybridTurboModeRef.current;
    const { dpr, backingW, backingH } = getCappedCanvasDpr(w, h, q, turbo);

    const prev = lastCanvasApplyRef.current;
    if (
      prev.backingW !== backingW ||
      prev.backingH !== backingH ||
      prev.w !== w ||
      prev.h !== h ||
      Math.abs(prev.dpr - dpr) > 0.001
    ) {
      if (canvas.width !== backingW) canvas.width = backingW;
      if (canvas.height !== backingH) canvas.height = backingH;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(backingW / w, 0, 0, backingH / h, 0, 0);
      lastCanvasApplyRef.current = { backingW, backingH, dpr, w, h };
    }

    if (sizeRef.current.width !== w || sizeRef.current.height !== h) {
      sizeRef.current = { width: w, height: h };
    }
  }, []);
  applyCanvasQualityDprRef.current = applyCanvasQualityDpr;

  useEffect(() => {
    applyCanvasQualityDpr();
  }, [applyCanvasQualityDpr, hybridTurboMode, hybridProfileName]);

  const handleChangeSettings = useCallback(
    (next: Partial<GameSettings>) => {
      const s = stateRef.current;
      s.settings = { ...DEFAULT_GAME_SETTINGS, ...(s.settings || {}), ...next };
      saveState(s);
      if (next.graphicsQuality) {
        applyCanvasQualityDpr();
      }
      if (typeof next.chunkRenderRadius === 'number') {
        lastChunkEnsureKeyRef.current = '';
        ensureChunksAround(playerRef.current.x, playerRef.current.y);
      }
      if (next.titanBridgeUrl !== undefined) {
        syncTitanBridgeClientProfile(titanBridgeClient, s.settings?.titanBridgeUrl);
        setTitanLinkStatus(getTitanLinkUiStatus(titanBridgeClient, titanLastSyncAtRef.current));
      }
      syncUi();
    },
    [applyCanvasQualityDpr, ensureChunksAround, syncUi, titanBridgeClient]
  );

  const handleResetSettings = useCallback(() => {
    const s = stateRef.current;
    s.settings = { ...DEFAULT_GAME_SETTINGS };
    saveState(s);
    lastChunkEnsureKeyRef.current = '';
    ensureChunksAround(playerRef.current.x, playerRef.current.y);
    syncTitanBridgeClientProfile(titanBridgeClient, s.settings?.titanBridgeUrl);
    setTitanLinkStatus(getTitanLinkUiStatus(titanBridgeClient, titanLastSyncAtRef.current));
    applyCanvasQualityDpr();
    syncUi();
    showToast('Configuración restaurada por defecto');
  }, [applyCanvasQualityDpr, ensureChunksAround, showToast, syncUi, titanBridgeClient]);

  const handleChangeLanguage = useCallback(
    (lang: 'es' | 'en') => {
      const s = stateRef.current;
      s.language = lang;
      saveState(s);
      syncUi();
    },
    [syncUi]
  );

  const handleChangeDifficulty = useCallback(
    (diff: DifficultyLevel) => {
      const s = stateRef.current;
      s.difficulty = diff;
      saveState(s);
      syncUi();
      showToast(`Dificultad ajustada: ${getDifficultyModifiers(diff).label}`);
    },
    [showToast, syncUi]
  );

  const handleSaveGame = useCallback(() => {
    saveState(stateRef.current);
    setHasSave(true);
    sfx.pickup(stateRef.current.sound);
    showToast('💾 Partida guardada correctamente');
    syncUi();
  }, [showToast, syncUi]);

  const handleFoundSettlement = useCallback(
    (name: string, banner: string) => {
      const pl = playerRef.current;
      const s = stateRef.current;
      const isl = islandsRef.current.find((x) => pointInIsland(pl.x, pl.y, x));
      if (!isl) {
        showToast('Debes pisar una isla para fundar un Pueblo');
        return;
      }
      const cost = { mad: 14, cht: 8, veg: 3 };
      if (!canAfford(s.resources, cost)) {
        showToast('Necesitas 14 Mad, 8 Cht y 3 Veg para fundar un Pueblo');
        return;
      }
      spendResources(s.resources, cost);
      const cleanName = name.trim().slice(0, 24) || 'Puerto Horizonte';
      const settlementSt = {
        id: `st_${(s.playerProfile.id || 'cap').slice(0, 8)}_${Date.now().toString(36)}_${eid++}`,
        islandId: isl.id,
        kind: 'settlement' as const,
        x: pl.x,
        y: pl.y,
        level: 1,
        timer: 0,
        hp: 260,
        maxHp: 260,
        customName: cleanName,
        styleBanner: banner || 'dorado',
      };
      s.islandStructures.push(settlementSt);
      if (inMultiplayerRoomRef.current) {
        roomTeamAgentRef.current.publishStructureDelta(
          multiplayerClientRef.current,
          settlementSt,
          s.playerProfile.name || 'Capitán',
          s.clan.founded ? s.clan.roomClanId || undefined : undefined
        );
      }
      grantXpAndFame(30, 40);
      saveCheckpoint(`Pueblo ${cleanName}`);
      sfx.build(s.sound);
      showToast(`🏘️ ¡Pueblo "${cleanName}" fundado en ${isl.name}! (+2 Veg · +1 Oro al día)`);
      saveState(s);
      syncUi();
    },
    [grantXpAndFame, saveCheckpoint, showToast, syncUi]
  );

  const handleUpgradeSettlement = useCallback(
    (structureId: string) => {
      const s = stateRef.current;
      const st = s.islandStructures.find(
        (item) => item.id === structureId && item.kind === 'settlement'
      );
      if (!st || st.level >= 3) return;

      const nextCost =
        st.level === 1
          ? { mad: 18, hie: 6, oro: 6 }
          : { hie: 12, tit: 4, cri: 2, oro: 12 };
      if (!canAfford(s.resources, nextCost)) {
        showToast('Recursos insuficientes para elevar el asentamiento');
        return;
      }
      spendResources(s.resources, nextCost);
      st.level += 1;
      if (inMultiplayerRoomRef.current) {
        roomTeamAgentRef.current.publishStructureDelta(
          multiplayerClientRef.current,
          st,
          s.playerProfile.name || 'Capitán',
          s.clan.founded ? s.clan.roomClanId || undefined : undefined
        );
      }
      const sName = st.customName || 'Sin Nombre';

      if (st.level === 2) {
        grantXpAndFame(80, 100);
        sfx.levelUp(s.sound);
        showToast(`👑 ¡"${sName}" ahora es un Reino (Nv.2)! Defiende la isla y suma +3 Oro/+2 Mad/+2 Veg diarios`);
      } else {
        grantXpAndFame(160, 220);
        sfx.levelUp(s.sound);
        showToast(`🏛️ ¡Imperio "${sName}" proclamado! (+6 Oro/+3 Hie/+1 Tit diarios y escudo anti-Rey del Mar)`);
        const empArticle: NewsArticle = {
          id: `emp_${Date.now()}`,
          category: 'PORTADA',
          headline: `¡Nace el Imperio de ${sName} en One Pice!`,
          body: `${s.playerProfile.name} alzó las murallas imperiales de ${sName}, consolidando un bastión soberano capaz de frenar a piratas y proteger su isla.`,
          day: s.dayCount,
        };
        s.newspaper.articles.unshift(empArticle);
        s.newspaper.unread = true;
        pushRoomNewsArticleIfConnected(empArticle);
      }
      saveState(s);
      syncUi();
    },
    [grantXpAndFame, pushRoomNewsArticleIfConnected, showToast, syncUi]
  );

  const handleDesignateHqIsland = useCallback(
    (islandId: string) => {
      const s = stateRef.current;
      const isl = islandsRef.current.find((x) => x.id === islandId);
      if (!isl) {
        showToast('Navega más cerca de esa isla para establecer tu Cuartel allí');
        return;
      }

      const existingHq = s.islandStructures.find((st) => st.kind === 'hq');
      const pl = playerRef.current;
      const plOnTarget = pointInIsland(pl.x, pl.y, isl);
      const targetX = plOnTarget ? pl.x : isl.x + 26;
      const targetY = plOnTarget ? pl.y : isl.y - 22;

      let syncedHqSt: PersistentState['islandStructures'][number] | null = null;
      if (!existingHq && !s.hqIslandId) {
        const hqCost = { mad: 16, cht: 12, oro: 4 };
        if (!canAfford(s.resources, hqCost)) {
          showToast('Necesitas 16 Mad, 12 Cht y 4 Oro para fundar tu primer Cuartel');
          return;
        }
        spendResources(s.resources, hqCost);
        syncedHqSt = {
          id: `st_${(s.playerProfile.id || 'cap').slice(0, 8)}_${Date.now().toString(36)}_${eid++}`,
          islandId: isl.id,
          kind: 'hq',
          x: targetX,
          y: targetY,
          level: 1,
          timer: 0,
          hp: 360,
          maxHp: 360,
        };
        s.islandStructures.push(syncedHqSt);
      } else if (existingHq) {
        existingHq.islandId = isl.id;
        existingHq.x = targetX;
        existingHq.y = targetY;
        syncedHqSt = existingHq;
      } else {
        syncedHqSt = {
          id: `st_${(s.playerProfile.id || 'cap').slice(0, 8)}_${Date.now().toString(36)}_${eid++}`,
          islandId: isl.id,
          kind: 'hq',
          x: targetX,
          y: targetY,
          level: 1,
          timer: 0,
          hp: 360,
          maxHp: 360,
        };
        s.islandStructures.push(syncedHqSt);
      }
      if (syncedHqSt && inMultiplayerRoomRef.current) {
        roomTeamAgentRef.current.publishStructureDelta(
          multiplayerClientRef.current,
          syncedHqSt,
          s.playerProfile.name || 'Capitán',
          s.clan.founded ? s.clan.roomClanId || undefined : undefined
        );
      }

      s.hqIslandId = isl.id;
      s.hqIslandName = isl.name;
      saveCheckpoint(`Cuartel: ${isl.name}`);
      sfx.build(s.sound);
      showToast(
        existingHq || s.hqIslandId === isl.id
          ? `¡Isla Cuartel establecida en ${isl.name}!`
          : `¡Cuartel General fundado en ${isl.name}!`
      );
      if (inMultiplayerRoomRef.current) {
        multiplayerClientRef.current?.claimRoomIsland({
          islandId: isl.id,
          islandName: isl.name,
          chunkKey: isl.chunkKey,
          x: isl.x,
          y: isl.y,
          radius: isl.radius,
        });
      }
      saveState(s);
      syncUi();
    },
    [saveCheckpoint, showToast, syncUi]
  );

  const syncActiveInstanceUi = useCallback((inst: ActiveZoneInstance | null) => {
    if (!inst) {
      setActiveInstanceUi(null);
      return;
    }
    setActiveInstanceUi({
      instanceId: inst.instanceId,
      title: inst.title,
      subtitle: inst.subtitle,
      layer: inst.layer,
      spaceKind: inst.spaceKind,
      isZoneReturn: inst.returnAnchor.mode === 'zone',
    });
  }, []);

  const enterZoneInstance = useCallback(
    async (opts: {
      island: IslandEntity;
      triggerSource?: 'village' | 'fishing_post' | 'settlement' | 'marine_hq' | 'kingdom';
    }) => {
      if (modeRef.current !== 'PLAYING') return;
      const s = stateRef.current;
      const pl = playerRef.current;
      const zoneKind = classifyIslandZoneKind(opts.island, s, opts.triggerSource);
      const seq = beginLoadingTransition({
        kind: 'enter_zone',
        title: `${getZoneKindDisplayLabel(zoneKind)} · ${opts.island.name}`,
        subtitle: 'Preparando distrito, comercios y habitantes...',
        maxTimeoutMs: 4200,
      });

      const signal = { cancelled: false };
      await waitDoubleAnimationFrame(signal);
      if (transitionSeqRef.current !== seq || modeRef.current !== 'PLAYING') return;

      advanceLoadingTransition(seq, 'loading', 60, 'Suspendiendo mundo exterior y montando zona...');
      const inst = buildZoneInstance({
        island: opts.island,
        zoneKind,
        worldSeed: activeWorldSeedRef.current,
        returnWorldX: pl.x,
        returnWorldY: pl.y,
      });
      activeInstanceRef.current = inst;
      syncActiveInstanceUi(inst);
      setNearbyVillage(null);
      setNearbyEnterableVillage(null);
      setNearbyAnimal(null);
      setNearbyWorldNpc(null);

      pl.x = inst.spawnX;
      pl.y = inst.spawnY;
      pl.vx = 0;
      pl.vy = 0;
      pl.piloting = false;
      pl.onRaft = false;
      pl.swimming = false;
      pl.onIsland = true;
      camRef.current = { x: pl.x, y: pl.y };
      setLocationLabel(`🚪 ${inst.title}`);

      if (multiplayerClientRef.current?.isConnectedToRoom()) {
        multiplayerClientRef.current.sendPlayerState(buildRoomPlayerSnapshot(), true);
      }

      advanceLoadingTransition(seq, 'finalizing', 92, 'Acomodando habitantes ADN Proyecto N...');
      await waitDoubleAnimationFrame(signal);
      if (transitionSeqRef.current !== seq) return;
      finishLoadingTransition(seq);
      sfx.pickup(s.sound);
      showToast(`🚪 Entraste a ${inst.title}`);
      syncUi();
    },
    [
      advanceLoadingTransition,
      beginLoadingTransition,
      buildRoomPlayerSnapshot,
      finishLoadingTransition,
      showToast,
      syncActiveInstanceUi,
      syncUi,
    ]
  );

  const enterInteriorInstance = useCallback(
    async (opts: {
      interiorKind: InteriorInstanceKind;
      buildingLabel: string;
      islandId: string;
      islandName: string;
      biome: string;
      slotKey: string;
    }) => {
      if (modeRef.current !== 'PLAYING') return;
      const s = stateRef.current;
      const pl = playerRef.current;
      const prevInst = activeInstanceRef.current;
      const seq = beginLoadingTransition({
        kind: 'enter_interior',
        title: opts.buildingLabel,
        subtitle: 'Cargando mobiliario, iluminación y NPCs del interior...',
        maxTimeoutMs: 4000,
      });

      const signal = { cancelled: false };
      await waitDoubleAnimationFrame(signal);
      if (transitionSeqRef.current !== seq || modeRef.current !== 'PLAYING') return;

      advanceLoadingTransition(seq, 'loading', 64, 'Aislando sala interior...');
      const returnAnchor =
        prevInst && prevInst.layer === 'zone'
          ? {
              mode: 'zone' as const,
              worldX: prevInst.returnAnchor.worldX,
              worldY: prevInst.returnAnchor.worldY,
              islandId: prevInst.islandId,
              islandName: prevInst.islandName,
              zoneSnapshot: {
                zoneKind: prevInst.spaceKind as 'puerto' | 'pueblo' | 'reino' | 'imperio',
                islandId: prevInst.islandId,
                islandName: prevInst.islandName,
                biome: prevInst.biome,
                returnX: pl.x,
                returnY: pl.y,
                worldX: prevInst.returnAnchor.worldX,
                worldY: prevInst.returnAnchor.worldY,
              },
            }
          : {
              mode: 'world' as const,
              worldX: pl.x,
              worldY: pl.y,
              islandId: opts.islandId,
              islandName: opts.islandName,
            };

      const inst = buildInteriorInstance({
        interiorKind: opts.interiorKind,
        buildingLabel: opts.buildingLabel,
        islandId: opts.islandId,
        islandName: opts.islandName,
        biome: opts.biome,
        worldSeed: activeWorldSeedRef.current,
        returnAnchor,
        slotKey: opts.slotKey,
      });
      activeInstanceRef.current = inst;
      syncActiveInstanceUi(inst);
      setNearbyVillage(null);
      setNearbyEnterableVillage(null);
      setNearbyAnimal(null);
      setNearbyWorldNpc(null);

      pl.x = inst.spawnX;
      pl.y = inst.spawnY;
      pl.vx = 0;
      pl.vy = 0;
      pl.piloting = false;
      pl.onRaft = false;
      pl.swimming = false;
      pl.onIsland = true;
      camRef.current = { x: pl.x, y: pl.y };
      setLocationLabel(`🚪 ${inst.title}`);

      if (multiplayerClientRef.current?.isConnectedToRoom()) {
        multiplayerClientRef.current.sendPlayerState(buildRoomPlayerSnapshot(), true);
      }

      advanceLoadingTransition(seq, 'finalizing', 92, 'Abriendo puerta interior...');
      await waitDoubleAnimationFrame(signal);
      if (transitionSeqRef.current !== seq) return;
      finishLoadingTransition(seq);
      sfx.pickup(s.sound);
      showToast(`🏠 Entraste a ${inst.title}`);
      syncUi();
    },
    [
      advanceLoadingTransition,
      beginLoadingTransition,
      buildRoomPlayerSnapshot,
      finishLoadingTransition,
      showToast,
      syncActiveInstanceUi,
      syncUi,
    ]
  );

  const exitCurrentInstance = useCallback(async () => {
    const current = activeInstanceRef.current;
    if (!current || modeRef.current !== 'PLAYING') return;
    const s = stateRef.current;
    const pl = playerRef.current;
    const anchor = current.returnAnchor;
    const returningToZone = anchor.mode === 'zone' && Boolean(anchor.zoneSnapshot);

    const seq = beginLoadingTransition({
      kind: returningToZone ? 'enter_zone' : 'exit_instance',
      title: returningToZone && anchor.zoneSnapshot
        ? `Regresando a ${anchor.zoneSnapshot.islandName}`
        : 'Regresando al Mundo Base',
      subtitle: returningToZone
        ? 'Restaurando calle y puestos del distrito...'
        : 'Rehidratando océano, islas, navío y sala...',
      maxTimeoutMs: 4500,
    });

    const signal = { cancelled: false };
    await waitDoubleAnimationFrame(signal);
    if (transitionSeqRef.current !== seq || modeRef.current !== 'PLAYING') return;

    if (returningToZone && anchor.zoneSnapshot) {
      advanceLoadingTransition(seq, 'loading', 66, 'Reconstruyendo distrito exterior...');
      const snap = anchor.zoneSnapshot;
      const foundIsl = islandsRef.current.find((x) => x.id === snap.islandId);
      const pseudoIsland: IslandEntity =
        foundIsl ||
        ({
          id: snap.islandId,
          name: snap.islandName,
          biome: snap.biome as IslandEntity['biome'],
          x: snap.worldX,
          y: snap.worldY,
          radius: 260,
          chunkKey: '0,0',
          points: [],
          nodes: [],
          discovered: true,
          isSafeZone: true,
          dangerous: false,
          hasRuins: false,
        } as IslandEntity);
      const zoneInst = buildZoneInstance({
        island: pseudoIsland,
        zoneKind: snap.zoneKind,
        worldSeed: activeWorldSeedRef.current,
        returnWorldX: snap.worldX,
        returnWorldY: snap.worldY,
      });
      activeInstanceRef.current = zoneInst;
      syncActiveInstanceUi(zoneInst);
      pl.x = snap.returnX;
      pl.y = snap.returnY;
      pl.vx = 0;
      pl.vy = 0;
      camRef.current = { x: pl.x, y: pl.y };
      setLocationLabel(`🚪 ${zoneInst.title}`);
    } else {
      advanceLoadingTransition(seq, 'loading', 66, 'Restaurando chunks y clima marino...');
      activeInstanceRef.current = null;
      syncActiveInstanceUi(null);
      ensureChunksAround(anchor.worldX, anchor.worldY);
      pl.x = anchor.worldX;
      pl.y = anchor.worldY;
      pl.vx = 0;
      pl.vy = 0;
      pl.piloting = false;
      pl.swimming = false;
      pl.onRaft = false;
      pl.onIsland = Boolean(findIslandContainingPoint(anchor.worldX, anchor.worldY));
      camRef.current = { x: pl.x, y: pl.y };
    }

    if (multiplayerClientRef.current?.isConnectedToRoom()) {
      multiplayerClientRef.current.sendPlayerState(buildRoomPlayerSnapshot(), true);
    }

    advanceLoadingTransition(seq, 'finalizing', 94, 'Sincronizando posición de capitán...');
    await waitDoubleAnimationFrame(signal);
    if (transitionSeqRef.current !== seq) return;
    finishLoadingTransition(seq);
    sfx.dash(s.sound);
    showToast(returningToZone ? '🚪 Saliste al distrito' : '🌊 Regresaste al océano principal');
    syncUi();
  }, [
    advanceLoadingTransition,
    beginLoadingTransition,
    buildRoomPlayerSnapshot,
    ensureChunksAround,
    findIslandContainingPoint,
    finishLoadingTransition,
    showToast,
    syncActiveInstanceUi,
    syncUi,
  ]);

  const openInstanceNpcChat = useCallback(
    (npc: InstanceNpcEntity, inst: ActiveZoneInstance) => {
      const s = stateRef.current;
      const worldCtx = getWorldDialogueCtx();
      const session = startNpcConversation(npc.id, s, npc.name, {
        ...worldCtx,
        islandName: inst.islandName || inst.title,
        npcRoleLabel: npc.roleLabel,
        spaceKind: inst.spaceKind,
        worldSeed: activeWorldSeedRef.current,
        proyectoNPersonality: npc.personality,
      });
      setDrawerOpen(false);
      updateNpcChatSession(session);
    },
    [getWorldDialogueCtx, updateNpcChatSession]
  );

  const handleInstanceStationInteract = useCallback(
    (station: InstanceStation) => {
      const s = stateRef.current;
      const nowMs = performance.now();
      const cdUntil = stationCooldownsRef.current.get(station.id) || 0;
      if (nowMs < cdUntil) {
        const secs = Math.max(1, Math.ceil((cdUntil - nowMs) / 1000));
        showToast(`⏳ ${station.label.split('(')[0].trim()} disponible en ${secs}s`);
        return;
      }

      if (station.kind === 'rest_bed') {
        stationCooldownsRef.current.set(station.id, nowMs + 20_000);
        s.hp = Math.min(s.maxHp, s.hp + 25);
        s.st = Math.min(s.maxSt, s.st + 45);
        s.vitals.sleepiness = Math.min(100, s.vitals.sleepiness + 35);
        s.vitals.fatigue = Math.min(100, s.vitals.fatigue + 30);
        s.vitals.mentalHealth = Math.min(100, s.vitals.mentalHealth + 18);
        sfx.chest(s.sound);
        pushPop(station.x, station.y - 24, '🛏️ +Energía y Moral', '#34d399');
        showToast('🛏️ Descansaste en la posada: +25 HP, +45 Energía y mente despejada');
      } else if (station.kind === 'forge_anvil') {
        stationCooldownsRef.current.set(station.id, nowMs + 25_000);
        blacksmithSharpUntilRef.current = Math.max(blacksmithSharpUntilRef.current, nowMs + 150_000);
        sfx.build(s.sound);
        pushPop(station.x, station.y - 24, '⚒️ +18% Filo (2.5m)', '#fb923c');
        showToast('⚒️ Yunque templado: arma afilada (+18% daño durante 2.5 min)');
      } else if (station.kind === 'market_ledger') {
        stationCooldownsRef.current.set(station.id, nowMs + 35_000);
        s.resources.oro += 2;
        s.resources.gui += 1;
        sfx.pickup(s.sound);
        pushPop(station.x, station.y - 24, '🪙 +2 Oro · +1 Guiso', '#fbbf24');
        showToast('🪙 Caja de gremio: +2 Oro y +1 ración caliente');
      } else if (station.kind === 'tactical_table') {
        stationCooldownsRef.current.set(station.id, nowMs + 40_000);
        grantXpAndFame(22, 24);
        sfx.levelUp(s.sound);
        pushPop(station.x, station.y - 24, '🗺️ +22 XP · +24 Fama', '#60a5fa');
        showToast('🗺️ Mesa táctica revisada: rutas analizadas (+22 XP · +24 Fama)');
      } else {
        stationCooldownsRef.current.set(station.id, nowMs + 30_000);
        s.fame += 12;
        sfx.warHorn(s.sound);
        pushPop(station.x, station.y - 24, '⚓ +12 Fama de Puerto', '#38bdf8');
        showToast('⚓ Campana de Muelle: tripulación avisada (+12 Fama)');
      }
      saveState(s);
      syncUi();
    },
    [grantXpAndFame, pushPop, showToast, syncUi]
  );

  const computeInteractTarget = useCallback(() => {
    const s = stateRef.current;
    const pl = playerRef.current;
    const raft = raftRef.current;

    const curInst = activeInstanceRef.current;
    if (curInst) {
      return findNearestInstanceInteractTarget(pl.x, pl.y, curInst);
    }

    if (pl.piloting) {
      return { kind: 'helm' as const, label: 'Soltar Timón', active: true };
    }

    const islRaw = islandsRef.current.find((x) => pointInIsland(pl.x, pl.y, x));
    const isl = islRaw && !isIslandShroudedOffline(islRaw, s.playerProfile.id) ? islRaw : undefined;
    if (isl) {
      const mysteryNode = isl.nodes.find(
        (n) =>
          (n.kind === 'mystery_monolith' || n.kind === 'easter_egg') &&
          !n.depleted &&
          Math.hypot(n.x - pl.x, n.y - pl.y) <= 78
      );
      if (mysteryNode) {
        const hasRobina = s.survivors.some((sv) => sv.id === 'robina' && sv.unlocked);
        return {
          kind: 'mystery' as const,
          isl,
          node: mysteryNode,
          label:
            mysteryNode.kind === 'easter_egg'
              ? 'Recoger Secreto'
              : hasRobina
                ? 'Descifrar Monolito'
                : 'Requiere a Robina',
          active: true,
        };
      }

      const chest = isl.nodes.find(
        (n) => n.kind === 'chest' && !n.depleted && Math.hypot(n.x - pl.x, n.y - pl.y) <= 72
      );
      if (chest) return { kind: 'chest' as const, isl, node: chest, label: 'Abrir Cofre', active: true };
    }

    const nearAnimal = animalsRef.current.find(
      (a) => a.capturable && Math.hypot(a.x - pl.x, a.y - pl.y) <= 72
    );
    if (nearAnimal) {
      return {
        kind: 'animal' as const,
        animal: nearAnimal,
        label: `Capturar ${nearAnimal.name.split(' ')[0]}`,
        active: true,
      };
    }

    if (isl) {
      const fishPost = isl.nodes.find(
        (n) => n.kind === 'fishing_post' && Math.hypot(n.x - pl.x, n.y - pl.y) <= 76
      );
      if (fishPost) {
        const nowMs = performance.now();
        const castEntry = fishingPostCastsRef.current.get(fishPost.id);
        if (castEntry && castEntry.restockAt > 0 && nowMs >= castEntry.restockAt) {
          fishPost.depleted = false;
          castEntry.castsLeft = 3;
          castEntry.restockAt = 0;
        }
        const activeSess = fishingSessionRef.current;
        if (fishPost.depleted) {
          const secsLeft = castEntry ? Math.max(1, Math.ceil((castEntry.restockAt - nowMs) / 1000)) : 30;
          return {
            kind: 'fishing_post' as const,
            isl,
            node: fishPost,
            label: `Pesca (${secsLeft}s)`,
            active: true,
          };
        }
        const lbl =
          activeSess && activeSess.nodeId === fishPost.id
            ? activeSess.phase === 'bite'
              ? '¡Recoger! (Picó)'
              : 'Esperando picada...'
            : 'Pescar (Lanzar)';
        return { kind: 'fishing_post' as const, isl, node: fishPost, label: lbl, active: true };
      }

      const village = isl.nodes.find(
        (n) => n.kind === 'village' && !n.depleted && Math.hypot(n.x - pl.x, n.y - pl.y) <= 105
      );
      if (village) {
        return { kind: 'village' as const, node: village, label: 'Comerciar', active: true };
      }

      const exploreNode = isl.nodes.find(
        (n) =>
          !n.depleted &&
          (n.kind === 'abandoned_ruin' ||
            n.kind === 'abandoned_lighthouse' ||
            n.kind === 'shipwreck' ||
            n.kind === 'abandoned_bunker') &&
          Math.hypot(n.x - pl.x, n.y - pl.y) <= 76
      );
      if (exploreNode) {
        return { kind: 'explore' as const, isl, node: exploreNode, label: 'Explorar', active: true };
      }

      const gatherNode = isl.nodes.find(
        (n) =>
          !n.depleted &&
          n.kind !== 'pirate_camp' &&
          n.kind !== 'marine_checkpoint' &&
          n.kind !== 'marine_hq' &&
          n.kind !== 'chest' &&
          n.kind !== 'village' &&
          n.kind !== 'fishing_post' &&
          n.kind !== 'mystery_monolith' &&
          n.kind !== 'easter_egg' &&
          Math.hypot(n.x - pl.x, n.y - pl.y) <= 68
      );
      if (gatherNode) {
        const currentWeapon = WEAPON_MAP[s.hotbar[s.equippedSlot]] || null;
        const toolOk = isProperToolForNode(gatherNode.kind, currentWeapon);
        const lbl =
          gatherNode.kind === 'tree'
            ? toolOk
              ? 'Talar'
              : 'Talar (Hacha)'
            : gatherNode.kind === 'tech_wreck'
              ? toolOk
                ? 'Reciclar'
                : 'Reciclar (Pico)'
              : toolOk
                ? 'Minar'
                : 'Minar (Pico)';
        return { kind: 'gather' as const, isl, node: gatherNode, label: lbl, active: true };
      }
    }

    // Check Farm Plots (Watering or Opening Farm Drawer)
    const raftCos = Math.cos(raft.angle);
    const raftSin = Math.sin(raft.angle);
    const halfSize = getRaftHalfSize(raft.level);
    let raftPlotIdx = 0;
    for (const plot of s.farmPlots) {
      let px = plot.x;
      let py = plot.y;
      if (plot.location === 'raft') {
        const lx = 4 + (raftPlotIdx % 2) * 28;
        const ly = -halfSize + 24 + Math.floor(raftPlotIdx / 2) * 22;
        px = raft.x + lx * raftCos - ly * raftSin;
        py = raft.y + lx * raftSin + ly * raftCos;
        raftPlotIdx += 1;
      }
      if (Math.hypot(px - pl.x, py - pl.y) <= 62) {
        if (plot.crop && !plot.watered) {
          return { kind: 'water_plot' as const, plot, label: 'Regar', active: true };
        }
        if (!plot.crop) {
          return { kind: 'plant_plot' as const, label: 'Plantar', active: true };
        }
      }
    }

    if (pl.inShelter) {
      return { kind: 'shelter' as const, isl, label: 'Guardar Punto', active: true };
    }

    const nearNpc = worldNpcsRef.current.find(
      (n) => Math.hypot(n.x - pl.x, n.y - pl.y) <= 74
    );
    if (nearNpc) {
      return {
        kind: 'world_npc' as const,
        npc: nearNpc,
        label: `Hablar: ${nearNpc.name.split(' ')[0]}`,
        active: true,
      };
    }

    const nearForgeGate = s.islandStructures.find(
      (st) => st.kind === 'forge_gate' && Math.hypot(st.x - pl.x, st.y - pl.y) <= 74
    );
    if (nearForgeGate) {
      const gateNpc =
        worldNpcsRef.current.find((n) => (n.role === 'forjador' || n.role === 'armero') && n.islandId === nearForgeGate.islandId) ||
        worldNpcsRef.current.find((n) => n.role === 'armero');
      if (gateNpc) {
        return { kind: 'world_npc' as const, npc: gateNpc, label: 'Usar Portón Forja', active: true };
      }
    }

    const nearFriendlyStruct = s.islandStructures.find(
      (st) =>
        isBotStructureFriendly(st, s) &&
        (st.hp === undefined || st.hp > 0) &&
        (st.kind === 'warehouse' ||
          st.kind === 'blacksmith' ||
          st.kind === 'market' ||
          st.kind === 'mill' ||
          st.kind === 'distillery' ||
          st.kind === 'nuclear_reactor') &&
        Math.hypot(st.x - pl.x, st.y - pl.y) <= 74
    );
    if (nearFriendlyStruct) {
      const structLabel =
        nearFriendlyStruct.kind === 'warehouse'
          ? 'Almacén (Guardar/Retirar)'
          : nearFriendlyStruct.kind === 'blacksmith'
            ? 'Herrería (Afilar/Reparar)'
            : nearFriendlyStruct.kind === 'market'
              ? 'Mercado (Recoger/Impulsar)'
              : nearFriendlyStruct.kind === 'mill'
                ? 'Molino (Recoger/Impulsar)'
                : nearFriendlyStruct.kind === 'distillery'
                  ? 'Destilería (Recoger/Impulsar)'
                  : 'Reactor (Estabilizar/Cargar)';
      return {
        kind: 'friendly_structure' as const,
        structure: nearFriendlyStruct,
        isl,
        label: structLabel,
        active: true,
      };
    }

    const nearEnterableStruct = s.islandStructures.find((st) => {
      if (!isBotStructureFriendly(st, s)) return false;
      if (st.hp !== undefined && st.hp <= 0) return false;
      if (st.kind !== 'settlement' && st.kind !== 'hq') return false;
      return Boolean(canStructureOpenInterior(st)) && Math.hypot(st.x - pl.x, st.y - pl.y) <= 74;
    });
    if (nearEnterableStruct) {
      const interiorKind = canStructureOpenInterior(nearEnterableStruct);
      if (interiorKind) {
        return {
          kind: 'friendly_enterable' as const,
          structure: nearEnterableStruct,
          interiorKind,
          isl,
          label: nearEnterableStruct.kind === 'hq' ? 'Entrar al Cuartel' : 'Entrar al Asentamiento',
          active: true,
        };
      }
    }

    if (pl.onRaft || Math.hypot(pl.x - raft.x, pl.y - raft.y) <= halfSize + 30) {
      return { kind: 'helm' as const, label: 'Tomar Timón', active: true };
    }

    return { kind: 'none' as const, label: 'Interactuar', active: false };
  }, []);

  const handleInteract = useCallback(() => {
    if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current) return;
    const s = stateRef.current;
    const pl = playerRef.current;
    const target = computeInteractTarget();

    if (activeInstanceRef.current) {
      const inst = activeInstanceRef.current;
      if (target.kind === 'portal') {
        if (target.portal.kind === 'exit_world' || target.portal.kind === 'exit_to_zone') {
          void exitCurrentInstance();
        } else if (target.portal.kind === 'enter_interior' && target.portal.targetInteriorKind) {
          void enterInteriorInstance({
            interiorKind: target.portal.targetInteriorKind,
            buildingLabel: target.portal.targetBuildingLabel || target.portal.label,
            islandId: inst.islandId,
            islandName: inst.islandName,
            biome: inst.biome,
            slotKey: target.portal.id,
          });
        }
        return;
      }
      if (target.kind === 'npc') {
        openInstanceNpcChat(target.npc, inst);
        return;
      }
      if (target.kind === 'station') {
        handleInstanceStationInteract(target.station);
        return;
      }
      return;
    }

    if (target.kind === 'friendly_enterable') {
      void enterInteriorInstance({
        interiorKind: target.interiorKind,
        buildingLabel: target.structure.kind === 'hq' ? 'Cuartel General' : 'Asentamiento Aliado',
        islandId: target.structure.islandId,
        islandName: target.isl?.name || 'Isla',
        biome: target.isl?.biome || 'pradera',
        slotKey: target.structure.id,
      });
      return;
    }

    if (target.kind === 'helm') {
      togglePiloting();
      return;
    }
    if (target.kind === 'world_npc') {
      const npc = target.npc;
      npc.discovered = true;
      if (!s.discoveredWorldNpcs.some((x) => x.id === npc.id)) {
        s.discoveredWorldNpcs.push({
          id: npc.id,
          role: npc.role,
          name: npc.name,
          islandName: npc.islandName,
          x: npc.x,
          y: npc.y,
        });
        saveState(s);
        syncUi();
      }
      setActiveMerchantNpc({ ...npc, discovered: true });
      return;
    }
    if (target.kind === 'mystery') {
      discoverMysteryNode(target.isl, target.node);
      return;
    }
    if (target.kind === 'chest') {
      openChestNode(target.isl, target.node.id);
      return;
    }
    if (target.kind === 'animal') {
      handleCaptureAnimal(target.animal);
      return;
    }
    if (target.kind === 'fishing_post') {
      const node = target.node;
      const nowMs = performance.now();
      let castInfo = fishingPostCastsRef.current.get(node.id);
      if (!castInfo) {
        castInfo = { castsLeft: 3, restockAt: 0 };
        fishingPostCastsRef.current.set(node.id, castInfo);
      }
      if (castInfo.restockAt > 0 && nowMs >= castInfo.restockAt) {
        node.depleted = false;
        castInfo.castsLeft = 3;
        castInfo.restockAt = 0;
      }
      if (node.depleted || castInfo.castsLeft <= 0) {
        const secs = Math.max(1, Math.ceil((castInfo.restockAt - nowMs) / 1000));
        showToast(`🎣 El banco de peces descansa (${secs}s para reponerse)`);
        return;
      }

      const activeSess = fishingSessionRef.current;
      if (!activeSess || activeSess.nodeId !== node.id) {
        fishingSessionRef.current = {
          nodeId: node.id,
          islandId: target.isl.id,
          x: node.x,
          y: node.y,
          phase: 'waiting',
          timer: 0,
          biteAt: 1.5 + Math.random() * 1.2,
          expireAt: 6.8,
        };
        sfx.dash(s.sound);
        splashesRef.current.push({
          x: node.x + 14,
          y: node.y + 8,
          maxRadius: 14,
          life: 0.45,
          maxLife: 0.45,
        });
        pushPop(node.x, node.y - 24, '🎣 Sedal al agua...', '#38bdf8');
        uiDirtyRef.current = true;
        return;
      }

      if (activeSess.phase === 'waiting') {
        showToast('🎣 Sedal en el agua... espera a que pique el pez');
        return;
      }

      // Reel in catch!
      fishingSessionRef.current = null;
      castInfo.castsLeft = Math.max(0, castInfo.castsLeft - 1);
      const roll = Math.random();
      let catchLabel = '🐟 Pargo Costero';
      let pezGain = 3;
      let aguGain = 1;
      let oroGain = 1;
      let criGain = 0;
      if (roll < 0.08) {
        catchLabel = '🌟 Dorado Real';
        pezGain = 5;
        aguGain = 2;
        oroGain = 4;
        criGain = 1;
      } else if (roll < 0.25) {
        catchLabel = '🦪 Almeja Perlada';
        pezGain = 2;
        aguGain = 2;
        oroGain = 3;
      } else if (roll < 0.55) {
        catchLabel = '🐡 Pez Espada';
        pezGain = 4;
        aguGain = 1;
        oroGain = 2;
      }

      s.resources.pez += pezGain;
      s.resources.agu += aguGain;
      s.resources.oro += oroGain;
      if (criGain > 0) s.resources.cri += criGain;

      if (castInfo.castsLeft <= 0) {
        node.depleted = true;
        castInfo.restockAt = nowMs + 38_000;
      }

      sfx.pickup(s.sound);
      splashesRef.current.push({
        x: node.x + 14,
        y: node.y + 8,
        maxRadius: 18,
        life: 0.42,
        maxLife: 0.42,
      });
      const bonusTxt = criGain > 0 ? ` · +${criGain} Cri` : '';
      pushPop(node.x, node.y - 24, `${catchLabel}: +${pezGain} Pez · +${oroGain} Oro${bonusTxt}`, '#38bdf8');
      showToast(
        `${catchLabel}: +${pezGain} Pez · +${aguGain} Agua · +${oroGain} Oro${bonusTxt}${
          castInfo.castsLeft > 0 ? ` (${castInfo.castsLeft} lances restantes)` : ' (banco descansando 38s)'
        }`
      );
      grantXpAndFame(18, 16);
      saveState(s);
      syncUi();
      return;
    }
    if (target.kind === 'village') {
      handleVillageAction(target.node, 'trade');
      return;
    }
    if (target.kind === 'explore' || target.kind === 'gather') {
      if (target.kind === 'gather') {
        const toolSwap = equipBestGatheringToolIfNeeded(s, target.node.kind);
        if (!toolSwap.ready) {
          const nowMs = performance.now();
          if (nowMs - lastGatherWarnAtRef.current >= GATHER_WARN_COOLDOWN_MS) {
            lastGatherWarnAtRef.current = nowMs;
            sfx.hurt(s.sound);
            showToast(toolSwap.craftHint || 'Requiere Hacha o Pico para recolectar.');
          }
          return;
        }
        if (toolSwap.swapped) {
          syncUi();
          showToast(`🛠️ ${toolSwap.toolName} equipada`);
        }
      }
      pl.angle = Math.atan2(target.node.y - pl.y, target.node.x - pl.x);
      doPrimaryAction(pl.angle);
      return;
    }
    if (target.kind === 'water_plot') {
      handleWaterPlot(target.plot.id);
      return;
    }
    if (target.kind === 'plant_plot') {
      setDrawerTab('farm');
      setDrawerOpen(true);
      return;
    }
    if (target.kind === 'shelter') {
      s.st = Math.min(s.maxSt, s.st + 16);
      saveCheckpoint(target.isl ? `Refugio: ${target.isl.name}` : undefined);
      sfx.chest(s.sound);
      syncUi();
      return;
    }

    if (target.kind === 'friendly_structure') {
      const st = target.structure;
      const nowMs = performance.now();
      const cdUntil = structureInteractCooldownRef.current.get(st.id) || 0;

      if (st.kind === 'warehouse') {
        if (s.st < s.maxSt * 0.7 && nowMs >= cdUntil) {
          structureInteractCooldownRef.current.set(st.id, nowMs + 15_000);
          s.st = Math.min(s.maxSt, s.st + 14);
        }
        sfx.pickup(s.sound);
        setDrawerTab('bodega');
        setDrawerOpen(true);
        showToast('📦 Almacén Costero: guarda, retira o reabastece tu carga');
        syncUi();
        return;
      }

      if (nowMs < cdUntil) {
        const secs = Math.max(1, Math.ceil((cdUntil - nowMs) / 1000));
        showToast(`⏳ Estructura enfriándose (${secs}s)`);
        return;
      }

      if (st.kind === 'blacksmith') {
        structureInteractCooldownRef.current.set(st.id, nowMs + 22_000);
        blacksmithSharpUntilRef.current = nowMs + 120_000;
        let hullMsg = '';
        if (s.raft.damagedMode || s.raft.hp < s.raft.maxHp) {
          const usedIron = s.resources.hie >= 1;
          if (usedIron) s.resources.hie -= 1;
          const repairAmt = usedIron ? 120 : 55;
          s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp + repairAmt);
          s.raft.damagedMode = false;
          raftRef.current.hp = s.raft.hp;
          raftRef.current.damagedMode = false;
          hullMsg = ` y casco +${repairAmt} HP${usedIron ? ' (-1 Hierro)' : ''}`;
        }
        sfx.build(s.sound);
        pushPop(st.x, st.y - 24, '⚒️ +18% Filo (2m)', '#fb923c');
        showToast(`⚒️ Herrería: arma afilada (+18% daño 2 min)${hullMsg}`);
        saveState(s);
        syncUi();
        return;
      }

      if (st.kind === 'market') {
        structureInteractCooldownRef.current.set(st.id, nowMs + 18_000);
        const bonusOro = st.timer >= 10 ? 2 : 1;
        st.timer = st.timer >= 10 ? 0 : st.timer + 8;
        s.resources.oro += bonusOro;
        sfx.pickup(s.sound);
        pushPop(st.x, st.y - 22, `+${bonusOro} Oro (Mercado)`, '#fbbf24');
        showToast(`🪙 Mercado impulsado: +${bonusOro} Oro recaudado`);
        saveState(s);
        syncUi();
        return;
      }

      if (st.kind === 'mill') {
        structureInteractCooldownRef.current.set(st.id, nowMs + 18_000);
        const harvestBonusMult = s.aoeUpgrades?.includes('cosecha_imperial') ? 1.5 : 1;
        const vegGain = Math.round(2 * harvestBonusMult);
        st.timer = st.timer >= 8 ? 0 : st.timer + 8;
        s.resources.veg += vegGain;
        s.resources.agu += 1;
        sfx.pickup(s.sound);
        pushPop(st.x, st.y - 22, `+${vegGain} Veg · +1 Agu`, '#4ade80');
        showToast(`🌾 Molino impulsado: +${vegGain} Vegetales · +1 Agua`);
        saveState(s);
        syncUi();
        return;
      }

      if (st.kind === 'distillery') {
        structureInteractCooldownRef.current.set(st.id, nowMs + 20_000);
        const usedVeg = s.resources.veg >= 1;
        if (usedVeg) s.resources.veg -= 1;
        const ronGain = usedVeg ? 2 : 1;
        st.timer = st.timer >= 12 ? 0 : st.timer + 10;
        s.resources.alc = (s.resources.alc || 0) + ronGain;
        sfx.pickup(s.sound);
        pushPop(st.x, st.y - 22, `+${ronGain} Ron`, '#f59e0b');
        showToast(`🍺 Destilería activada: +${ronGain} Ron${usedVeg ? ' (-1 Veg fermentado)' : ''}`);
        saveState(s);
        syncUi();
        return;
      }

      if (st.kind === 'nuclear_reactor') {
        structureInteractCooldownRef.current.set(st.id, nowMs + 20_000);
        s.radiationExposure = Math.max(0, s.radiationExposure - 40);
        s.st = Math.min(s.maxSt, s.st + 40);
        if (s.raft.hp < s.raft.maxHp || s.raft.damagedMode) {
          s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp + 70);
          s.raft.damagedMode = false;
          raftRef.current.hp = s.raft.hp;
          raftRef.current.damagedMode = false;
        }
        blacksmithSharpUntilRef.current = Math.max(blacksmithSharpUntilRef.current, nowMs + 90_000);
        sfx.chest(s.sound);
        pushPop(st.x, st.y - 24, '☢️ Reactor Estabilizado', '#bef264');
        showToast('☢️ Reactor estabilizado: radiación purgada, +40 Energía y +70 Casco');
        saveState(s);
        syncUi();
        return;
      }
    }

    const nearBot = worldBotShipsRef.current.getShips().find((ship) => {
      if (ship.garrisoned) return false;
      const bx = ship.onLand && ship.landAnchorX !== undefined ? ship.landAnchorX : ship.x;
      const by = ship.onLand && ship.landAnchorY !== undefined ? ship.landAnchorY : ship.y;
      return Math.hypot(bx - pl.x, by - pl.y) <= 135;
    });
    if (nearBot) {
      setBotDialogueText(buildBotDialogueLine(nearBot, s));
      setSelectedBotId(nearBot.id);
      return;
    }

    const nowMs = performance.now();
    if (nowMs - lastEmptyInteractToastAtRef.current >= 2200) {
      lastEmptyInteractToastAtRef.current = nowMs;
      showToast('Acércate a un cofre, misterio, NPC, navío rival, Portón de Forja, aldea o al timón');
    }
  }, [
    computeInteractTarget,
    discoverMysteryNode,
    doPrimaryAction,
    enterInteriorInstance,
    exitCurrentInstance,
    handleCaptureAnimal,
    handleInstanceStationInteract,
    handleVillageAction,
    handleWaterPlot,
    openChestNode,
    openInstanceNpcChat,
    pushPop,
    saveCheckpoint,
    showToast,
    syncUi,
    togglePiloting,
  ]);

  const handleDeclareIslandWar = useCallback(
    (kingdomId: string) => {
      const s = stateRef.current;
      if (!s.hqIslandId) {
        showToast('Construye un Cuartel General en una isla primero');
        return;
      }
      if (warRef.current.active) {
        showToast('Ya hay una guerra activa en curso');
        return;
      }
      const kState = s.kingdoms.find((k) => k.id === kingdomId);
      if (kState) {
        kState.atWar = true;
        kState.relation = Math.max(-100, kState.relation - 50);
      }
      setDrawerOpen(false);
      startWarEvent(kingdomId);
    },
    [showToast, startWarEvent]
  );

  const handleKingdomAction = useCallback(
    (kingdomId: string, action: 'gift' | 'peace') => {
      const s = stateRef.current;
      const kState = s.kingdoms.find((k) => k.id === kingdomId);
      if (!kState) return;
      if (action === 'gift' && s.resources.oro >= 3) {
        s.resources.oro -= 3;
        kState.relation = Math.min(100, kState.relation + 22);
        showToast('Regalo diplomático enviado (+22 Relación)');
      } else if (action === 'peace' && s.resources.oro >= 8) {
        s.resources.oro -= 8;
        kState.atWar = false;
        kState.relation = Math.max(0, kState.relation + 35);
        showToast('Tratado de paz firmado con el reino');
      } else {
        return;
      }
      sfx.pickup(s.sound);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleFoundOrUpgradeClan = useCallback(
    (name?: string, tag?: string) => {
      const s = stateRef.current;
      if (!s.clan.founded) {
        if (!canAfford(s.resources, { mad: 6, oro: 4, hie: 2 })) return;
        spendResources(s.resources, { mad: 6, oro: 4, hie: 2 });
        s.clan.founded = true;
        s.clan.joinedNpcClanId = null;
        s.clan.roomClanId = null;
        s.clan.name = (name || 'Marea Libre').trim() || 'Marea Libre';
        s.clan.tag = (tag || 'MAREA').trim().toUpperCase().slice(0, 5) || 'MAREA';
        s.clan.level = 1;
        s.clan.ownerId = s.playerProfile.id;
        s.clan.memberNames = [s.playerProfile.name || 'Capitán'];
        s.clan.members = 1 + (s.clan.botMemberIds?.length || 0);
        sfx.levelUp(s.sound);
        showToast(`¡Clan fundado: [${s.clan.tag}] ${s.clan.name}!`);
        if (inMultiplayerRoomRef.current) {
          multiplayerClientRef.current?.createRoomClan(
            s.clan.name,
            s.clan.tag,
            s.clan.level,
            s.clan.perks,
            s.dayCount
          );
        }
      } else {
        const oroCost = 6 + s.clan.level * 3;
        if (!canAfford(s.resources, { oro: oroCost, hie: 4 })) return;
        spendResources(s.resources, { oro: oroCost, hie: 4 });
        s.clan.level += 1;
        s.clan.members = 1 + (s.clan.botMemberIds?.length || 0);
        sfx.levelUp(s.sound);
        showToast(`Clan subió a Rango Nv.${s.clan.level}`);
        if (inMultiplayerRoomRef.current && s.clan.roomClanId) {
          multiplayerClientRef.current?.upgradeRoomClan(
            s.clan.roomClanId,
            s.clan.level,
            s.clan.perks
          );
        }
      }
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleUnlockClanPerk = useCallback(
    (perkId: string) => {
      const s = stateRef.current;
      if (!s.clan.founded || s.clan.perks.includes(perkId)) return;
      const pk = CLAN_PERKS_CATALOG.find((p) => p.id === perkId);
      if (!pk || !canAfford(s.resources, pk.cost)) return;
      spendResources(s.resources, pk.cost);
      s.clan.perks.push(perkId);
      s.raft.maxHp = computeRaftMaxHp(s);
      if (perkId === 'perk_casco') s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp + 80);
      sfx.levelUp(s.sound);
      showToast(`Ventaja de Clan activada: ${pk.name}`);
      if (inMultiplayerRoomRef.current && s.clan.roomClanId) {
        multiplayerClientRef.current?.upgradeRoomClan(
          s.clan.roomClanId,
          s.clan.level,
          s.clan.perks
        );
      }
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleJoinRoomClan = useCallback(
    (clanId: string) => {
      if (!inMultiplayerRoomRef.current) return;
      if (stateRef.current.clan.joinedNpcClanId) {
        stateRef.current.clan.joinedNpcClanId = null;
      }
      multiplayerClientRef.current?.joinRoomClan(clanId);
      sfx.pickup(stateRef.current.sound);
      showToast('🛡️ Solicitud de ingreso al clan enviada a la sala');
    },
    [showToast]
  );

  const handleLeaveRoomClan = useCallback(() => {
    const s = stateRef.current;
    if (inMultiplayerRoomRef.current) {
      multiplayerClientRef.current?.leaveRoomClan();
    }
    leaveAnyClan(s, worldBotShipsRef.current);
    s.raft.maxHp = computeRaftMaxHp(s);
    s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp);
    raftRef.current.maxHp = s.raft.maxHp;
    raftRef.current.hp = s.raft.hp;
    if (inMultiplayerRoomRef.current) {
      multiplayerClientRef.current?.sendPlayerState(buildRoomPlayerSnapshot(), true);
    }
    saveState(s);
    syncUi();
    showToast('Saliste del clan de la sala');
  }, [buildRoomPlayerSnapshot, showToast, syncUi]);

  const handleLeaveAnyClan = useCallback(() => {
    const s = stateRef.current;
    if (inMultiplayerRoomRef.current && s.clan.roomClanId) {
      multiplayerClientRef.current?.leaveRoomClan();
    }
    const res = leaveAnyClan(s, worldBotShipsRef.current);
    if (!res.ok) return;
    s.raft.maxHp = computeRaftMaxHp(s);
    s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp);
    raftRef.current.maxHp = s.raft.maxHp;
    raftRef.current.hp = s.raft.hp;
    if (inMultiplayerRoomRef.current) {
      multiplayerClientRef.current?.sendPlayerState(buildRoomPlayerSnapshot(), true);
    }
    sfx.pickup(s.sound);
    saveState(s);
    syncUi();
    showToast(`⛵ Saliste del clan "${res.previousName}". Ahora navegas por libre`);
  }, [buildRoomPlayerSnapshot, showToast, syncUi]);

  const handleJoinRivalClan = useCallback(
    (rivalClanId: string) => {
      const s = stateRef.current;
      const res = joinRivalNpcClan(s, rivalClanId);
      showToast(res.message);
      if (res.ok) {
        s.raft.maxHp = computeRaftMaxHp(s);
        raftRef.current.maxHp = s.raft.maxHp;
        sfx.levelUp(s.sound);
        saveState(s);
        syncUi();
      }
    },
    [showToast, syncUi]
  );

  const handleBreakBotAlliance = useCallback(
    (botId: string) => {
      const s = stateRef.current;
      const res = breakBotAlliance(s, botId, worldBotShipsRef.current);
      showToast(res.message);
      if (selectedBotId === botId) {
        setBotDialogueText(res.message);
      }
      if (res.ok) {
        if (inMultiplayerRoomRef.current && s.clan.roomClanId) {
          multiplayerClientRef.current?.syncRoomClanBots(
            s.clan.roomClanId,
            s.clan.botMemberIds || [],
            s.clan.botMemberNames || []
          );
        }
        if (
          multiplayerClientRef.current?.isConnectedToRoom() &&
          multiplayerClientRef.current.isRoomBotLeader()
        ) {
          multiplayerClientRef.current.syncRoomBots(
            worldBotShipsRef.current.getSyncRecords(),
            true
          );
        }
        sfx.hurt(s.sound);
        saveState(s);
        syncUi();
      }
    },
    [selectedBotId, showToast, syncUi]
  );

  const handleBreakRivalClanAlliance = useCallback(
    (rivalClanId: string) => {
      const s = stateRef.current;
      const res = breakRivalClanAlliance(s, rivalClanId, worldBotShipsRef.current);
      showToast(res.message);
      if (res.ok) {
        s.raft.maxHp = computeRaftMaxHp(s);
        s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp);
        raftRef.current.maxHp = s.raft.maxHp;
        raftRef.current.hp = s.raft.hp;
        sfx.hurt(s.sound);
        saveState(s);
        syncUi();
      }
    },
    [showToast, syncUi]
  );

  const handleBreakKingdomAlliance = useCallback(
    (kingdomId: string) => {
      const s = stateRef.current;
      const res = breakKingdomAlliance(s, kingdomId);
      showToast(res.message);
      if (res.ok) {
        sfx.hurt(s.sound);
        saveState(s);
        syncUi();
      }
    },
    [showToast, syncUi]
  );

  const handleToggleClanBot = useCallback(
    (botId: string) => {
      const s = stateRef.current;
      const res = worldBotShipsRef.current.toggleBotClanMembership(botId, s);
      if (!res.ok) {
        if (res.reason) showToast(res.reason);
        return;
      }
      sfx.pickup(s.sound);
      showToast(
        res.joined
          ? `🤝 [${s.clan.tag}] ${res.botName} se incorporó a tu clan`
          : `⛵ ${res.botName} salió de la lista de tu clan`
      );
      if (inMultiplayerRoomRef.current && s.clan.roomClanId) {
        multiplayerClientRef.current?.syncRoomClanBots(
          s.clan.roomClanId,
          s.clan.botMemberIds || [],
          s.clan.botMemberNames || []
        );
      }
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handlePayClanUpkeep = useCallback(() => {
    const s = stateRef.current;
    const res = applyClanFleetUpkeep(s);
    showToast(res.message);
    if (res.ok) {
      raftRef.current.hp = s.raft.hp;
      sfx.build(s.sound);
      saveState(s);
      syncUi();
    }
  }, [showToast, syncUi]);

  const handleUpgradeClanBastion = useCallback(() => {
    const s = stateRef.current;
    const res = applyClanBastionUpgrade(s);
    showToast(res.message);
    if (res.ok) {
      s.raft.maxHp = computeRaftMaxHp(s);
      s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp + 35);
      raftRef.current.maxHp = s.raft.maxHp;
      raftRef.current.hp = s.raft.hp;
      sfx.levelUp(s.sound);
      saveState(s);
      syncUi();
    }
  }, [showToast, syncUi]);

  const handleClanAction = useCallback(
    (clanId: string, action: 'gift' | 'peace' | 'war') => {
      const s = stateRef.current;
      const rc = s.clan.rivals.find((c) => c.id === clanId);
      if (!rc) return;

      if (action === 'gift' && s.resources.oro >= 3) {
        s.resources.oro -= 3;
        rc.relation = Math.min(100, rc.relation + 25);
        showToast(`Tributo enviado a [${rc.tag}] ${rc.name}`);
      } else if (action === 'peace' && s.resources.oro >= 7) {
        s.resources.oro -= 7;
        rc.atWar = false;
        rc.relation = Math.max(0, rc.relation + 30);
        showToast(`Tregua firmada con [${rc.tag}]`);
      } else if (action === 'war') {
        if (!s.clan.founded) {
          showToast('Funda tu propio Clan primero');
          return;
        }
        if (warRef.current.active) {
          showToast('Ya hay una guerra activa');
          return;
        }
        rc.atWar = true;
        rc.relation = Math.max(-100, rc.relation - 55);
        setDrawerOpen(false);
        startWarEvent(undefined, clanId);
        return;
      } else {
        return;
      }
      sfx.pickup(s.sound);
      saveState(s);
      syncUi();
    },
    [showToast, startWarEvent, syncUi]
  );

  const handleTrade = useCallback(
    (action: TradeAction) => {
      const s = stateRef.current;
      const r = s.resources;
      if (action === 'sell_mad' && r.mad >= 6) {
        r.mad -= 6;
        r.oro += 3;
      } else if (action === 'sell_pez' && r.pez >= 4) {
        r.pez -= 4;
        r.oro += 3;
      } else if (action === 'sell_car' && r.car >= 5) {
        r.car -= 5;
        r.oro += 4;
      } else if (action === 'buy_mad' && r.oro >= 3) {
        r.oro -= 3;
        r.mad += 5;
      } else if (action === 'buy_cht' && r.oro >= 3) {
        r.oro -= 3;
        r.cht += 4;
      } else if (action === 'buy_agu' && r.oro >= 2) {
        r.oro -= 2;
        r.agu += 4;
      } else if (action === 'buy_hie' && r.oro >= 4) {
        r.oro -= 4;
        r.hie += 4;
      } else if (action === 'buy_tit' && r.oro >= 15) {
        r.oro -= 15;
        r.tit += 2;
      } else if (action === 'buy_cri' && r.oro >= 20) {
        r.oro -= 20;
        r.cri += 1;
      } else if (action === 'buy_tec' && r.oro >= 16) {
        r.oro -= 16;
        r.tec += 1;
      } else if (action === 'buy_mad_adan' && r.oro >= 95) {
        r.oro -= 95;
        r.mad_adan = (r.mad_adan || 0) + 1;
      } else if (action === 'buy_repelente' && r.oro >= 4) {
        r.oro -= 4;
        s.consumables.repelente += 1;
      } else if (action === 'buy_hamaca' && r.oro >= 5) {
        r.oro -= 5;
        s.consumables.hamaca += 1;
      } else {
        return;
      }
      sfx.pickup(s.sound);
      showToast('Intercambio completado');
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleToggleRelic = useCallback(
    (relicId: string) => {
      const s = stateRef.current;
      if (!s.relicsOwned.includes(relicId)) return;
      const idx = s.equippedRelics.indexOf(relicId);
      if (idx >= 0) {
        s.equippedRelics.splice(idx, 1);
      } else {
        const maxSlots = getMaxRelicSlots(s);
        while (s.equippedRelics.length >= maxSlots) {
          s.equippedRelics.shift();
        }
        s.equippedRelics.push(relicId);
      }
      s.maxHp = computeEffectiveMaxHp(s);
      s.maxSt = computeEffectiveMaxStamina(s);
      if (s.hp > s.maxHp) s.hp = s.maxHp;
      sfx.pickup(s.sound);
      saveState(s);
      syncUi();
    },
    [syncUi]
  );

  const handleUnlockSecondRelicSlot = useCallback(() => {
    const s = stateRef.current;
    const status = getSecondRelicSlotRequirementStatus(s);
    if (status.unlocked) return;
    if (!status.ready) {
      showToast(status.reasons[0] || 'Aún no cumples los requisitos del 2.º espacio');
      return;
    }
    if (!canAfford(s.resources, status.cost)) {
      showToast('Recursos insuficientes para desbloquear el 2.º espacio de Reliquia');
      return;
    }
    spendResources(s.resources, status.cost);
    s.relicSecondSlotUnlocked = true;
    sfx.levelUp(s.sound);
    showToast('✨ ¡2.º Espacio de Reliquia desbloqueado! Ahora puedes equipar 2 Reliquias');
    saveState(s);
    syncUi();
  }, [showToast, syncUi]);

  const handleSelectTitle = useCallback(
    (titleId: string) => {
      const s = stateRef.current;
      if (!s.unlockedTitles.includes(titleId)) return;
      s.activeTitleId = titleId;
      s.maxHp = computeEffectiveMaxHp(s);
      sfx.pickup(s.sound);
      showToast(`Título equipado: ${TITLE_MAP[titleId]?.name || ''}`);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleToggleDonorSkin = useCallback(() => {
    const s = stateRef.current;
    if (!s.donorUnlocked) return;
    s.donorSkinEnabled = !s.donorSkinEnabled;
    sfx.pickup(s.sound);
    showToast(
      s.donorSkinEnabled
        ? 'Apariencia exclusiva de Mecenas activada en personaje y refugio'
        : 'Apariencia clásica restaurada'
    );
    saveState(s);
    syncUi();
  }, [showToast, syncUi]);

  const activateStoryMission = useCallback(
    (missionId: StoryMissionId, silentIntro = false) => {
      const s = stateRef.current;
      const def = STORY_MISSION_MAP[missionId];
      const prog = s.storyMissions.find((m) => m.id === missionId);
      if (!def || !prog || prog.status !== 'available' || s.activeStoryMissionId) return false;

      const pl = playerRef.current;
      const minTravel = silentIntro
        ? 1150
        : Math.max(def.minTravelDist ?? 1150 + def.tier * 280, 1150);

      const pickTargetIsland = () => {
        const candidates = islandsRef.current.filter((isl) => {
          if (s.swallowedIslands.includes(isl.id)) return false;
          const d = Math.hypot(isl.x - pl.x, isl.y - pl.y);
          if (d < minTravel * 0.78) return false;
          if (def.targetFactionHint && getIslandFactionControl(isl) === def.targetFactionHint) return true;
          if (def.targetBiomeHint && isl.biome === def.targetBiomeHint) return true;
          return !def.targetFactionHint && !def.targetBiomeHint && !isl.isSafeZone;
        });
        if (candidates.length > 0) {
          candidates.sort(
            (a, b) =>
              Math.hypot(a.x - pl.x, a.y - pl.y) - Math.hypot(b.x - pl.x, b.y - pl.y)
          );
          return candidates[0];
        }
        return islandsRef.current
          .filter(
            (isl) =>
              !s.swallowedIslands.includes(isl.id) &&
              !isl.isSafeZone &&
              Math.hypot(isl.x - pl.x, isl.y - pl.y) >= minTravel * 0.78
          )
          .sort(
            (a, b) =>
              Math.hypot(a.x - pl.x, a.y - pl.y) - Math.hypot(b.x - pl.x, b.y - pl.y)
          )[0];
      };

      let targetIsl: IslandEntity | undefined;
      if (def.targetSpecialIslandId) {
        targetIsl = islandsRef.current.find(
          (isl) => isl.specialStoryIslandId === def.targetSpecialIslandId
        );
        if (!targetIsl) {
          const createdSpec = createSpecialStoryIsland(
            def.targetSpecialIslandId,
            pl.x,
            pl.y,
            islandsRef.current
          );
          if (createdSpec) {
            islandsRef.current.push(createdSpec);
            compoundWallsRef.current.push(...buildIslandCompoundWalls(createdSpec));
            const specNpcs = generateIslandWorldNpcs(createdSpec, 0, 0, activeWorldSeedRef.current);
            for (const wn of specNpcs) {
              if (!worldNpcsRef.current.some((x) => x.id === wn.id)) {
                worldNpcsRef.current.push(wn);
              }
            }
            if (!s.unlockedSpecialIslands) s.unlockedSpecialIslands = [];
            if (!s.unlockedSpecialIslands.includes(def.targetSpecialIslandId)) {
              s.unlockedSpecialIslands.push(def.targetSpecialIslandId);
            }
            targetIsl = createdSpec;
          }
        }
      }

      if (!targetIsl) {
        targetIsl = pickTargetIsland();
      }
      const ang = silentIntro ? -0.45 : Math.random() * Math.PI * 2;
      const candX = targetIsl ? targetIsl.x : pl.x + Math.cos(ang) * minTravel;
      const candY = targetIsl ? targetIsl.y : pl.y + Math.sin(ang) * minTravel;
      if (!targetIsl) {
        ensureChunksAround(candX, candY);
        targetIsl = pickTargetIsland();
      }

      const mx = targetIsl ? targetIsl.x : candX;
      const my = targetIsl ? targetIsl.y : candY;
      const targetRadius = targetIsl ? Math.max(260, Math.round(targetIsl.radius * 0.78)) : 240;
      const targetZoneName = targetIsl ? targetIsl.name : `Sector ${def.title.slice(0, 20)}`;

      prog.status = 'active';
      prog.progress = 0;
      prog.target = def.targetCount;
      prog.markerX = mx;
      prog.markerY = my;
      prog.targetIslandId = targetIsl?.id;
      prog.targetZoneName = targetZoneName;
      prog.targetRadius = targetRadius;
      prog.arrivedAtTarget = false;
      s.activeStoryMissionId = missionId;

      def.enemySpawns.forEach((enemyKind, idx) => {
        const ea = (idx / Math.max(1, def.enemySpawns.length)) * Math.PI * 2 + 0.35;
        const spawnR = targetIsl ? Math.min(targetIsl.radius * 0.68, 125 + idx * 32) : 110 + idx * 36;
        spawnEnemyNear(
          enemyKind,
          mx + Math.cos(ea) * spawnR,
          my + Math.sin(ea) * spawnR,
          missionId,
          1,
          { homeX: mx, homeY: my, territoryRadius: Math.max(400, targetRadius + 140) }
        );
      });

      if (def.supplyDrops) {
        def.supplyDrops.forEach((drop, idx) => {
          spawnFloatingDrop(
            mx + (idx - 1) * 28,
            my + (idx % 2 === 0 ? -18 : 18),
            drop.key,
            drop.amount
          );
        });
      }

      if (!silentIntro) {
        setStoryOpen(false);
        setMode('PLAYING');
        sfx.warHorn(s.sound);
        showToast(`🧭 Misión iniciada: navega hacia ${targetZoneName} (${Math.round(Math.hypot(mx - pl.x, my - pl.y) / 10)}m)`);
        enqueuePausedDialogues([
          {
            id: `story_start_${missionId}_${Date.now()}`,
            speaker: 'Vega',
            role: 'Navegante',
            mood: getNpcMoodState(s, 'vega').mood,
            color: '#38bdf8',
            text: `${def.startDialog} (Rumbo fijado hacia ${targetZoneName}).`,
          },
        ]);
      }
      saveState(s);
      syncUi();
      return true;
    },
    [enqueuePausedDialogues, ensureChunksAround, showToast, spawnEnemyNear, spawnFloatingDrop, syncUi]
  );

  const handleStartStoryMission = useCallback(
    (missionId: StoryMissionId) => {
      const s = stateRef.current;
      if (s.activeStoryMissionId) {
        showToast('Ya tienes una misión de historia activa');
        return;
      }
      activateStoryMission(missionId, false);
    },
    [activateStoryMission, showToast]
  );

  const handleResolveStoryChoice = useCallback(
    (missionId: StoryMissionId, choiceId: 'A' | 'B') => {
      const s = stateRef.current;
      const def = STORY_MISSION_MAP[missionId];
      const prog = s.storyMissions.find((m) => m.id === missionId);
      if (!def || !prog) return;
      const choice = def.choices.find((c) => c.id === choiceId);
      if (!choice) return;

      if (choice.cost) {
        for (const [k, v] of Object.entries(choice.cost)) {
          const rk = k as ResourceKey;
          s.resources[rk] = Math.max(0, s.resources[rk] - (v || 0));
        }
      }
      if (choice.reward) {
        for (const [k, v] of Object.entries(choice.reward)) {
          const rk = k as ResourceKey;
          s.resources[rk] += v || 0;
        }
      }
      if (typeof choice.hullDelta === 'number') {
        s.raft.hp = Math.max(25, Math.min(s.raft.maxHp, s.raft.hp + choice.hullDelta));
      }
      if (typeof choice.hpDelta === 'number') {
        s.hp = Math.max(15, Math.min(s.maxHp, s.hp + choice.hpDelta));
      }
      if (typeof choice.staminaDelta === 'number') {
        s.st = Math.max(0, Math.min(s.maxSt, s.st + choice.staminaDelta));
      }
      if (typeof choice.bountyDelta === 'number' && choice.bountyDelta > 0 && s.dayCount >= 3 && def.tier >= 3) {
        s.stats.hostileBountyBonus = (s.stats.hostileBountyBonus || 0) + choice.bountyDelta;
      }
      if (typeof choice.coraliaRelationDelta === 'number') {
        const coralia = s.kingdoms.find((k) => k.id === 'coralia');
        if (coralia) coralia.relation = Math.min(100, coralia.relation + choice.coraliaRelationDelta);
      }

      grantXpAndFame(choice.xp, choice.fame);

      prog.status = 'completed';
      prog.choice = choice.id;
      prog.choiceLabel = choice.label;
      prog.markerX = undefined;
      prog.markerY = undefined;
      if (s.activeStoryMissionId === missionId) s.activeStoryMissionId = null;
      logWorldEvent(s, 'mission', `Completaste la misión "${def.title}"`);

      const storyArticle: NewsArticle = {
        id: `story_${missionId}_${s.dayCount}`,
        category: 'MUNDO',
        headline: choice.newsHeadline,
        body: choice.newsBody,
        day: s.dayCount,
      };
      s.newspaper.articles.unshift(storyArticle);
      s.newspaper.articles = s.newspaper.articles.slice(0, 6);
      s.newspaper.unread = true;
      pushRoomNewsArticleIfConnected(storyArticle);

      const allDone = STORY_MISSIONS_CATALOG.every((m) =>
        s.storyMissions.some((sm) => sm.id === m.id && sm.status === 'completed')
      );

      if (!s.unlockedSpecialIslands) s.unlockedSpecialIslands = [];
      let spawnedSpecialName: string | null = null;
      if (def.unlockSpecialIslandId) {
        if (!s.unlockedSpecialIslands.includes(def.unlockSpecialIslandId)) {
          s.unlockedSpecialIslands.push(def.unlockSpecialIslandId);
        }
        const specIsl = createSpecialStoryIsland(
          def.unlockSpecialIslandId,
          raftRef.current.x,
          raftRef.current.y,
          islandsRef.current
        );
        if (specIsl) {
          islandsRef.current.push(specIsl);
          compoundWallsRef.current.push(...buildIslandCompoundWalls(specIsl));
          const specNpcs = generateIslandWorldNpcs(specIsl, 0, 0, activeWorldSeedRef.current);
          for (const wn of specNpcs) {
            if (!worldNpcsRef.current.some((x) => x.id === wn.id)) {
              worldNpcsRef.current.push(wn);
            }
          }
          if (!s.discoveredIslands.includes(specIsl.id)) {
            s.discoveredIslands.push(specIsl.id);
          }
          if (specIsl.pirateRank) {
            const rm = getPirateRankInfo(specIsl.pirateRank);
            const hqNode = specIsl.nodes.find((n) => n.kind === 'pirate_camp');
            const hx = hqNode ? hqNode.x : specIsl.x;
            const hy = hqNode ? hqNode.y : specIsl.y;
            for (let g = 0; g < Math.min(3, rm.guards); g++) {
              const ga = (g / Math.max(1, Math.min(3, rm.guards))) * Math.PI * 2;
              spawnEnemyNear(
                g % 2 === 1 ? 'bandit_gunner' : 'bandit_grunt',
                hx + Math.cos(ga) * 48,
                hy + Math.sin(ga) * 48,
                undefined,
                rm.statMult,
                { homeX: hx, homeY: hy, territoryRadius: 420 }
              );
            }
            if (rm.hasBoss) {
              spawnEnemyNear('bandit_boss', hx + 20, hy - 20, undefined, rm.statMult, {
                homeX: hx,
                homeY: hy,
                territoryRadius: 420,
              });
            }
          }
          spawnedSpecialName = specIsl.name;
          logWorldEvent(s, 'explore', `¡La ruta hacia la isla mítica ${specIsl.name} quedó trazada en tu Log Pose!`);
        }
      }

      const matchingMissionCrewDef = SURVIVORS_CATALOG.find(
        (c) => c.requiredMissionId === missionId
      );
      const missionCrewSv = matchingMissionCrewDef
        ? s.survivors.find((sv) => sv.id === matchingMissionCrewDef.id && !sv.unlocked)
        : null;
      const fallbackCrew =
        missionCrewSv ||
        s.survivors.find((sv) => {
          if (sv.id === 'vega' || sv.discovered || sv.unlocked) return false;
          const cDef = SURVIVORS_CATALOG.find((c) => c.id === sv.id);
          return !cDef?.requiredMissionId;
        });
      if (fallbackCrew) {
        fallbackCrew.discovered = true;
      }
      const discoveredCrewDef = fallbackCrew
        ? SURVIVORS_CATALOG.find((c) => c.id === fallbackCrew.id)
        : null;

      if (allDone && !s.unlockedTitles.includes('title_rey_one_pice')) {
        unlockTitle('title_rey_one_pice', 'Completaste todas las misiones de la historia');
      } else if (spawnedSpecialName && discoveredCrewDef) {
        showToast(
          `¡Misión completada! 🏝️ ${spawnedSpecialName} revelada y 🧭 ${discoveredCrewDef.name} listo para reclutar`
        );
      } else if (spawnedSpecialName) {
        showToast(`¡Misión "${def.title}" completada! 🏝️ Nueva Isla Mítica revelada: ${spawnedSpecialName}`);
      } else if (discoveredCrewDef) {
        showToast(
          `Misión "${def.title}" completada · 🧭 ¡${discoveredCrewDef.name} localizado para reclutar!`
        );
      } else {
        showToast(`Misión "${def.title}" completada (+${choice.xp} XP · +${choice.fame} Fama)`);
      }

      const opMissionRes = evaluateOnePieceEndgame(s, leaderboardRef.current);
      if (opMissionRes.headlineArticle) {
        s.newspaper.articles = [opMissionRes.headlineArticle, ...s.newspaper.articles].slice(0, 8);
        s.newspaper.unread = true;
        pushRoomNewsArticleIfConnected(opMissionRes.headlineArticle);
      }
      if (opMissionRes.toastText) showToast(opMissionRes.toastText);
      checkTitlesAndAchievements();
      pushComic(choice.crewSpeaker, choice.crewLine, raftRef.current.x, raftRef.current.y, '#fde047');
      sfx.levelUp(s.sound);
      setPendingDilemmaId(null);
      saveState(s);
      syncUi();
    },
    [checkTitlesAndAchievements, grantXpAndFame, pushComic, pushRoomNewsArticleIfConnected, showToast, spawnEnemyNear, syncUi, unlockTitle]
  );

  const handleRomanceAction = useCallback(
    (candidateId: string, action: 'court' | 'marry') => {
      const s = stateRef.current;
      const cand = ROMANCE_CANDIDATES.find((c) => c.id === candidateId);
      if (!cand) return;

      if (action === 'court') {
        if (!canAfford(s.resources, cand.giftCost)) return;
        spendResources(s.resources, cand.giftCost);
        s.family.affection[candidateId] = Math.min(
          100,
          (s.family.affection[candidateId] || 0) + 25
        );
        sfx.pickup(s.sound);
        showToast(`${cand.name}: "${cand.quotes[Math.floor(Math.random() * cand.quotes.length)]}"`);
      } else {
        if ((s.family.affection[candidateId] || 0) < 60 || s.family.married) return;
        s.family.married = true;
        s.family.partnerId = candidateId;
        s.fame += 80;
        sfx.levelUp(s.sound);
        showToast(`¡Te casaste con ${cand.name}! (+80 Fama)`);
      }
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleHaveChild = useCallback(() => {
    const s = stateRef.current;
    if (!s.family.married || s.family.children.length >= 4) return;
    if (s.resources.gui < 1 || s.resources.oro < 4) return;
    s.resources.gui -= 1;
    s.resources.oro -= 4;

    const name = CHILD_NAMES[s.family.children.length % CHILD_NAMES.length];
    const trait = CHILD_TRAITS[Math.floor(Math.random() * CHILD_TRAITS.length)];
    s.family.children.push({
      id: `child_${eid++}`,
      name,
      stage: 'bebé',
      bornDay: s.dayCount,
      trait,
    });
    sfx.levelUp(s.sound);
    showToast(`¡Nació ${name} (${trait})! Toda la tripulación celebra`);
    checkTitlesAndAchievements();
    saveState(s);
    syncUi();
  }, [checkTitlesAndAchievements, showToast, syncUi]);

  const handleUpgradeRaft = useCallback(
    (
      part:
        | 'level'
        | 'engineLevel'
        | 'turretLevel'
        | 'distillerLevel'
        | 'solarLevel'
        | 'missileLevel'
        | 'shieldLevel'
        | 'droneLevel'
    ) => {
      const s = stateRef.current;
      const r = s.raft;
      const maxCaps: Partial<Record<typeof part, number>> = {
        level: 10,
        turretLevel: 8,
        missileLevel: 4,
        shieldLevel: 4,
        droneLevel: 3,
      };
      const curLv = r[part] || 0;
      const cap = maxCaps[part];
      if (cap && curLv >= cap) {
        showToast('Este sistema naval ya alcanzó su nivel máximo');
        return;
      }
      const partGate = getRaftPartGateStatus(
        s,
        part,
        worldNpcsRef.current,
        playerRef.current.x,
        playerRef.current.y
      );
      if (!partGate.allowed) {
        showToast(`🔒 ${partGate.reason || 'Mejora naval bloqueada'}`);
        return;
      }

      const costs = getRaftPartUpgradeCost(part, r);

      if (!canAfford(s.resources, costs)) return;
      spendResources(s.resources, costs);
      const nextLv = curLv + 1;
      r[part] = nextLv;
      raftRef.current[part] = nextLv;

      if (part === 'level' || part === 'shieldLevel') {
        r.maxHp = computeRaftMaxHp(s);
        r.hp = Math.min(r.maxHp, r.hp + (part === 'level' ? 90 : 75));
        r.damagedMode = false;
        raftRef.current.maxHp = r.maxHp;
        raftRef.current.hp = r.hp;
        raftRef.current.damagedMode = false;
      }

      sfx.build(s.sound);
      showToast(
        part === 'level'
          ? `¡Navío mejorado a ${getShipClassName(r.level)}!`
          : part === 'turretLevel'
            ? `¡Torreta naval #${nextLv} instalada!`
            : part === 'missileLevel'
              ? `🚀 ¡Batería de Misiles VLS Nv.${nextLv} equipada!`
              : part === 'shieldLevel'
                ? `🛡️ ¡Escudo Deflector Naval Nv.${nextLv} en línea!`
                : part === 'droneLevel'
                  ? `🛸 ¡Dron de Defensa Orbital #${nextLv} desplegado!`
                  : 'Mejora naval instalada'
      );
      checkTitlesAndAchievements();
      saveState(s);
      syncUi();
    },
    [checkTitlesAndAchievements, showToast, syncUi]
  );

  const handleRecruitOrUpgradeSurvivor = useCallback(
    (id: SurvivorId) => {
      const s = stateRef.current;
      const def = SURVIVORS_CATALOG.find((c) => c.id === id);
      const sv = s.survivors.find((x) => x.id === id);
      if (!def || !sv) return;

      if (!sv.unlocked && def.requiredMissionId) {
        const missionDone = s.storyMissions.some(
          (m) => m.id === def.requiredMissionId && m.status === 'completed'
        );
        if (!missionDone) {
          showToast(
            `🔒 Completa primero la misión "${def.requiredMissionTitle || def.requiredMissionId}" para reclutar a ${def.name}`
          );
          return;
        }
      }

      const cost = sv.unlocked ? getCrewUpgradeCost(sv.level) : def.recruitCost;
      if (!canAfford(s.resources, cost)) return;
      spendResources(s.resources, cost);

      if (!sv.unlocked) {
        sv.unlocked = true;
        showToast(`¡${def.name} se unió a defender tu navío!`);
        pushComic(def.name, def.quotes[0], raftRef.current.x, raftRef.current.y, def.color);
      } else {
        sv.level += 1;
        showToast(`${def.name} mejorado a Nv.${sv.level}`);
      }
      sfx.levelUp(s.sound);
      saveState(s);
      syncUi();
    },
    [pushComic, showToast, syncUi]
  );

  const handleUpgradeHaki = useCallback(
    (branch: 'observation' | 'armament' | 'conqueror') => {
      const s = stateRef.current;
      if (!s.haki) s.haki = createInitialHakiState();
      if (!s.haki.unlocked) {
        const awakenGate = canAwakenHakiWithGates(s);
        showToast(awakenGate.reason || `Alcanza Nivel ${HAKI_UNLOCK_REQ.minLevel} o ${HAKI_UNLOCK_REQ.minFame} Fama para despertar el Haki`);
        return;
      }
      const curLv =
        branch === 'observation'
          ? s.haki.observationLv
          : branch === 'armament'
            ? s.haki.armamentLv
            : s.haki.conquerorLv;
      if (curLv >= 5) return;
      const branchGate = getHakiBranchGateStatus(s, branch, curLv);
      if (!branchGate.allowed) {
        showToast(`🔒 ${branchGate.reason || 'Rama de Haki bloqueada'}`);
        return;
      }
      const nextLv = curLv + 1;
      const cost: Partial<ResourceBag> = getHakiUpgradeCost(branch, curLv);
      if (!canAfford(s.resources, cost)) {
        showToast('Recursos insuficientes para entrenar este Haki');
        return;
      }
      spendResources(s.resources, cost);
      if (branch === 'observation') s.haki.observationLv = nextLv;
      else if (branch === 'armament') {
        s.haki.armamentLv = nextLv;
        s.haki.armamentActive = true;
      } else s.haki.conquerorLv = nextLv;
      sfx.levelUp(s.sound);
      showToast(
        branch === 'observation'
          ? `👁️ Haki de Observación subió a Nv.${nextLv}`
          : branch === 'armament'
            ? `🖤 Haki de Armadura subió a Nv.${nextLv}`
            : `👑 Haki del Conquistador subió a Nv.${nextLv}`
      );
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleToggleArmamentHaki = useCallback(() => {
    const s = stateRef.current;
    if (!s.haki?.unlocked || s.haki.armamentLv <= 0) return;
    s.haki.armamentActive = !s.haki.armamentActive;
    sfx.pickup(s.sound);
    showToast(s.haki.armamentActive ? '🖤 Haki de Armadura activado' : 'Haki de Armadura en reposo');
    saveState(s);
    syncUi();
  }, [showToast, syncUi]);

  const handleActivateConquerorHaki = useCallback(() => {
    if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current) return;
    const s = stateRef.current;
    const pl = playerRef.current;
    if (!s.haki?.unlocked || s.haki.conquerorLv <= 0) {
      showToast('Desbloquea Haki del Conquistador en Nivel 7 o 1200 Fama');
      return;
    }
    if ((s.haki.conquerorCd || 0) > 0) {
      showToast(`Haki del Conquistador recargando (${Math.ceil(s.haki.conquerorCd)}s)`);
      return;
    }
    const hb = getHakiBonuses(s);
    if (isPointInSanctuaryOrSafeZone(pl.x, pl.y)) {
      pushPop(pl.x, pl.y - 24, '🕊 Santuario en Paz', '#34d399');
      return;
    }
    s.haki.conquerorCd = 16;
    explosionsRef.current.push({
      x: pl.x,
      y: pl.y,
      radius: hb.conquerorRadius,
      life: 0.55,
      maxLife: 0.55,
      color: 'rgba(250, 204, 21, 0.55)',
    });
    explosionsRef.current.push({
      x: pl.x,
      y: pl.y,
      radius: hb.conquerorRadius * 0.62,
      life: 0.42,
      maxLife: 0.42,
      color: 'rgba(244, 63, 94, 0.52)',
    });
    timersRef.current.shake = 0.85;
    sfx.warHorn(s.sound);
    multiplayerClientRef.current?.sendCombatEvent('haki', pl.angle, pl.x, pl.y);
    let affected = 0;
    for (let i = enemiesRef.current.length - 1; i >= 0; i--) {
      const e = enemiesRef.current[i];
      const d = Math.hypot(e.x - pl.x, e.y - pl.y);
      if (d > hb.conquerorRadius + e.radius) continue;
      if (isPointInSanctuaryOrSafeZone(e.x, e.y)) continue;
      affected += 1;
      if (!e.isBoss && !e.isLeviathan && e.hp <= e.maxHp * 0.35) {
        const koDmg = Math.max(1, e.hp);
        e.hp = 0;
        syncRoomEnemyDamage(e, koDmg);
        pushPop(e.x, e.y - 20, '👑 ¡Noqueado!', '#fde047');
        handleEnemyDefeated(i);
      } else {
        e.hp -= hb.conquerorDmg;
        syncRoomEnemyDamage(e, hb.conquerorDmg);
        e.hitT = 0.22;
        e.stunTimer = Math.max(e.stunTimer || 0, e.isBoss || e.isLeviathan ? 1.4 : hb.conquerorStunSec);
        pushPop(e.x, e.y - 20, `👑 -${hb.conquerorDmg}`, '#fb7185');
        if (e.hp <= 0) handleEnemyDefeated(i);
      }
    }
    const myInstIdHaki = activeInstanceRef.current?.instanceId || '';
    const remotePlayersHaki = multiplayerClientRef.current?.getRemotePlayersForRender(0) || [];
    for (const rp of remotePlayersHaki) {
      if ((rp.instanceId || '') !== myInstIdHaki) continue;
      if (Math.hypot(rp.x - pl.x, rp.y - pl.y) > hb.conquerorRadius + 16) continue;
      if (isPointInSanctuaryOrSafeZone(rp.x, rp.y)) continue;
      if (isSameRoomClan(rp, s)) continue;
      if (rp.barrierActive) {
        pushPop(rp.x, rp.y - 26, '🤞 ¡Bloqueado por Barrera!', '#34d399');
        continue;
      }
      affected += 1;
      const hakiAng = Math.atan2(rp.y - pl.y, rp.x - pl.x);
      const hakiBurst = buildPvpHitBurst(rp.x, rp.y, hakiAng, 'haki');
      slashesRef.current.push(hakiBurst.slash);
      explosionsRef.current.push(hakiBurst.explosion);
      timersRef.current.shake = Math.max(timersRef.current.shake, hakiBurst.shake);
      multiplayerClientRef.current?.sendPvpHit({
        targetId: rp.id,
        dmg: Math.max(6, Math.round(hb.conquerorDmg * 0.45)),
        kind: 'haki',
        angle: hakiAng,
        knockback: 26,
      });
    }
    pushComic(
      s.playerProfile.name,
      affected > 0 ? `¡Arrodíllense ante la ambición del Rey! (${affected})` : '¡Haki del Conquistador desatado!',
      pl.x,
      pl.y - 24,
      '#fde047'
    );
    syncUi();
  }, [handleEnemyDefeated, isPointInSanctuaryOrSafeZone, isSameRoomClan, pushComic, pushPop, showToast, syncRoomEnemyDamage, syncUi]);

  const handleUpgradeShipModule = useCallback(
    (slot: ShipModuleSlot) => {
      const s = stateRef.current;
      if (!s.shipModules) s.shipModules = createInitialShipModules();
      const modDef = SHIP_MODULES_CATALOG.find((m) => m.slot === slot);
      if (!modDef) return;
      const nextRarity = getNextShipModuleRarity(s.shipModules[slot]);
      if (!nextRarity) {
        showToast(`${modDef.name} ya está en rareza Divino`);
        return;
      }
      const modGate = getShipModuleGateStatus(
        s,
        slot,
        nextRarity,
        worldNpcsRef.current,
        playerRef.current.x,
        playerRef.current.y
      );
      if (!modGate.allowed) {
        showToast(`🔒 ${modGate.reason || 'Módulo naval bloqueado'}`);
        return;
      }
      const cost = modDef.costsByRarity[nextRarity];
      if (!canAfford(s.resources, cost)) {
        showToast(`Faltan materiales para mejorar ${modDef.name}`);
        return;
      }
      spendResources(s.resources, cost);
      s.shipModules[slot] = nextRarity;
      s.raft.maxHp = computeRaftMaxHp(s);
      s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp + 95);
      raftRef.current.maxHp = s.raft.maxHp;
      raftRef.current.hp = s.raft.hp;
      sfx.build(s.sound);
      showToast(`⚓ ${modDef.name} elevado a [${nextRarity.toUpperCase()}]`);
      logWorldEvent(s, 'forge', `Forjaste ${modDef.name} (${nextRarity.toUpperCase()}) para tu navío`);
      checkTitlesAndAchievements();
      saveState(s);
      syncUi();
    },
    [checkTitlesAndAchievements, showToast, syncUi]
  );

  const handleDepositResource = useCallback(
    (target: 'ship' | 'island', key: ResourceKey, amount: number) => {
      const s = stateRef.current;
      const isl = islandsRef.current.find((x) => pointInIsland(playerRef.current.x, playerRef.current.y, x));
      const res = moveResourceToStorage(s, target, isl?.id || null, key, amount);
      if (!res.ok) {
        showToast(res.reason || 'No se pudo depositar el recurso');
        return;
      }
      sfx.pickup(s.sound);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleWithdrawResource = useCallback(
    (source: 'ship' | 'island', key: ResourceKey, amount: number) => {
      const s = stateRef.current;
      const isl = islandsRef.current.find((x) => pointInIsland(playerRef.current.x, playerRef.current.y, x));
      const res = withdrawResourceFromStorage(s, source, isl?.id || null, key, amount);
      if (!res.ok) {
        showToast(res.reason || 'No se pudo retirar el recurso');
        return;
      }
      sfx.pickup(s.sound);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleDepositSurplus = useCallback(
    (target: 'ship' | 'island') => {
      const s = stateRef.current;
      const isl = islandsRef.current.find((x) => pointInIsland(playerRef.current.x, playerRef.current.y, x));
      const res = depositSurplusToStorage(s, target, isl?.id || null);
      showToast(res.message);
      if (res.movedTotal > 0) {
        sfx.pickup(s.sound);
        saveState(s);
        syncUi();
      }
    },
    [showToast, syncUi]
  );

  const handleUpgradeShipHold = useCallback(() => {
    const s = stateRef.current;
    const res = upgradeShipHoldState(s, worldNpcsRef.current, playerRef.current.x, playerRef.current.y);
    showToast(res.message);
    if (res.ok) {
      sfx.build(s.sound);
      saveState(s);
      syncUi();
    }
  }, [showToast, syncUi]);

  const handleAwakenAncientWeapon = useCallback(() => {
    const s = stateRef.current;
    const check = canAwakenAncientWeapon(s);
    if (!check.ready) {
      showToast(`Aegis Solis bloqueado: ${check.reasons[0] || 'Requisitos pendientes'}`);
      return;
    }
    spendResources(s.resources, ANCIENT_WEAPON_AWAKEN_COST);
    s.ancientWeaponAwakened = true;
    s.ancientWeaponStage = 2;
    s.ancientWeaponCd = 0;
    s.raft.maxHp = computeRaftMaxHp(s);
    s.raft.hp = s.raft.maxHp;
    raftRef.current.maxHp = s.raft.maxHp;
    raftRef.current.hp = s.raft.hp;
    sfx.levelUp(s.sound);
    showToast('☀️ ¡ARMA ANCESTRAL DESPERTADA: Aegis Solis · Navío Ancestral! [Pulsa X]');
    logWorldEvent(s, 'mystery', `${s.playerProfile.name} despertó el Arma Ancestral Aegis Solis`);
    const aegisArticle: NewsArticle = {
      id: `aegis_${Date.now()}`,
      category: 'PORTADA',
      headline: `¡DESPIERTA AEGIS SOLIS! El Navío Ancestral surca One Pice`,
      body: `Testigos vieron al buque de ${s.playerProfile.name} desplegar alas solares y un cañón ancestral capaz de vaporizar flotas enteras.`,
      day: s.dayCount,
    };
    s.newspaper.articles.unshift(aegisArticle);
    s.newspaper.articles = s.newspaper.articles.slice(0, 6);
    s.newspaper.unread = true;
    pushRoomNewsArticleIfConnected(aegisArticle);
    saveState(s);
    syncUi();
  }, [pushRoomNewsArticleIfConnected, showToast, syncUi]);

  const handleFireAncientWeapon = useCallback(() => {
    if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current) return;
    const s = stateRef.current;
    const pl = playerRef.current;
    const raft = raftRef.current;
    if (!s.ancientWeaponAwakened) {
      showToast('Despierta primero Aegis Solis en la pestaña Navío');
      return;
    }
    if ((s.ancientWeaponCd || 0) > 0) {
      showToast(`☀️ Aegis Solis recargando (${Math.ceil(s.ancientWeaponCd || 0)}s)`);
      return;
    }
    if (isPointInSanctuaryOrSafeZone(raft.x, raft.y)) {
      pushPop(pl.x, pl.y - 26, '🕊 Santuario en Paz', '#34d399');
      return;
    }
    s.ancientWeaponCd = 14;
    const aimAng = pl.angle || raft.angle;
    for (let k = -2; k <= 2; k++) {
      const ang = aimAng + k * 0.14;
      projectilesRef.current.push({
        id: eid++,
        fromPlayer: true,
        kind: 'nuke',
        x: raft.x + Math.cos(ang) * 42,
        y: raft.y + Math.sin(ang) * 42,
        vx: Math.cos(ang) * 580,
        vy: Math.sin(ang) * 580,
        dmg: 260 + s.level * 18,
        weaponRarity: 'divino',
        aoeRadius: 155,
        isNuclear: true,
        life: 1.45,
        color: '#fde047',
      });
    }
    explosionsRef.current.push({
      x: raft.x,
      y: raft.y,
      radius: 110,
      life: 0.45,
      maxLife: 0.45,
      color: 'rgba(253, 224, 71, 0.55)',
    });
    timersRef.current.shake = 0.95;
    sfx.explosion(s.sound);
    showToast('☀️ ¡CAÑÓN ANCESTRAL AEGIS SOLIS DISPARADO!');
    syncUi();
  }, [isPointInSanctuaryOrSafeZone, pushPop, showToast, syncUi]);

  const handleUnlockDestinyNode = useCallback(
    (nodeId: string) => {
      const s = stateRef.current;
      if (!canUnlockDestinyNode(s, nodeId)) return;
      const node = DESTINY_MAP[nodeId];
      s.fame -= node.fameCost;
      spendResources(s.resources, node.resourceCost);
      s.destinyUnlocked.push(nodeId);
      s.maxHp = computeEffectiveMaxHp(s);
      s.hp = Math.min(s.maxHp, s.hp + 20);
      sfx.levelUp(s.sound);
      showToast(`Nodo desbloqueado: ${node.name}`);
      checkTitlesAndAchievements();
      saveState(s);
      syncUi();
    },
    [checkTitlesAndAchievements, showToast, syncUi]
  );

  const resetWorldEntities = useCallback(() => {
    activeInstanceRef.current = null;
    setActiveInstanceUi(null);
    setNearbyEnterableVillage(null);
    stationCooldownsRef.current.clear();
    loadedChunksRef.current.clear();
    lastChunkEnsureKeyRef.current = '';
    timersRef.current.dayClock = stateRef.current.elapsedSeconds % DAY_CYCLE_SECONDS;
    islandsRef.current = [];
    worldNpcsRef.current = [];
    compoundWallsRef.current = [];
    rescueBoatsRef.current = [];
    animalsRef.current = [];
    enemiesRef.current = [];
    projectilesRef.current = [];
    dropsRef.current = [];
    explosionsRef.current = [];
    splashesRef.current = [];
    slashesRef.current = [];
    popsRef.current = [];
    comicsRef.current = [];
    resetComicPaceState(comicPaceRef.current);
    toastQueueRef.current?.clear();
    crewCooldownsRef.current = {};
    npcLiveStatesRef.current = {};
    worldBotShipsRef.current.reset();
    roomWorldSyncRef.current.reset();
    islandEcologyRef.current.reset();
    pendingAnimalCaptureIdsRef.current.clear();

    raftRef.current = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      level: stateRef.current.raft.level,
      turretLevel: stateRef.current.raft.turretLevel,
      distillerLevel: stateRef.current.raft.distillerLevel,
      solarLevel: stateRef.current.raft.solarLevel,
      engineLevel: stateRef.current.raft.engineLevel,
      missileLevel: stateRef.current.raft.missileLevel || 0,
      shieldLevel: stateRef.current.raft.shieldLevel || 0,
      droneLevel: stateRef.current.raft.droneLevel || 0,
      hp: stateRef.current.raft.hp,
      maxHp: computeRaftMaxHp(stateRef.current),
      damagedMode: stateRef.current.raft.damagedMode,
    };
    playerRef.current = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      speed: 175,
      onRaft: true,
      piloting: false,
      swimming: false,
      onIsland: false,
      inShelter: false,
      atkT: 0,
      cd: 0,
      dashT: 0,
      invT: 0,
      animT: 0,
      gaitPhase: 0,
    };
    camRef.current = { x: 0, y: 0 };
    ensureChunksAround(0, 0);

    // Ensure starter Dawnforge Gate + Maestro Torren is anchored ON starter island isl_1_0 (never in open ocean)
    const starterIsl = islandsRef.current.find((i) => i.id === 'isl_1_0');
    const starterNpc = getStarterBargeWorldNpc(starterIsl, activeWorldSeedRef.current);
    const starterIdx = worldNpcsRef.current.findIndex((x) => x.id === starterNpc.id);
    if (starterIdx >= 0) worldNpcsRef.current[starterIdx] = starterNpc;
    else worldNpcsRef.current.push(starterNpc);

    // Re-hydrate unlocked special story islands from saved progress
    for (const specId of stateRef.current.unlockedSpecialIslands || []) {
      const specIsl = createSpecialStoryIsland(specId, 0, 0, islandsRef.current);
      if (specIsl) {
        islandsRef.current.push(specIsl);
        compoundWallsRef.current.push(...buildIslandCompoundWalls(specIsl));
        const specNpcs = generateIslandWorldNpcs(specIsl, 0, 0, activeWorldSeedRef.current);
        for (const wn of specNpcs) {
          if (!worldNpcsRef.current.some((x) => x.id === wn.id)) {
            worldNpcsRef.current.push(wn);
          }
        }
      }
    }

    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 120 + Math.random() * 210;
      const pool: ResourceKey[] = ['mad', 'cht', 'agu', 'pez', 'veg'];
      spawnFloatingDrop(Math.cos(a) * d, Math.sin(a) * d, pool[i % pool.length], 1);
    }
  }, [ensureChunksAround, spawnFloatingDrop]);

  const finishIntroCutscene = useCallback(() => {
    const s = stateRef.current;
    const raft = raftRef.current;
    const pl = playerRef.current;

    introRef.current.active = false;
    setIntroUi({ ...introRef.current });

    pl.x = raft.x - 10;
    pl.y = raft.y + 6;
    pl.vx = 0;
    pl.vy = 0;
    pl.angle = 0;
    pl.swimming = false;
    pl.onRaft = true;
    pl.onIsland = false;
    pl.piloting = false;
    camRef.current = { x: raft.x, y: raft.y };

    if (!s.activeStoryMissionId) {
      activateStoryMission('boya_nombres', true);
    }

    pushComic(
      'Vega',
      '¡Toma el Timón [F] y sigue la flecha cian! Rumbo a La Boya de los Nombres y hacia la gran corona del mar.',
      raft.x,
      raft.y - 14,
      '#38bdf8'
    );
    showToast('📖 Historia · Misión 1: La Boya de los Nombres (Toma el Timón [F])');
    saveState(s);
    syncUi();
  }, [activateStoryMission, pushComic, showToast, syncUi]);

  const advanceIntroStep = useCallback(() => {
    const ic = introRef.current;
    if (!ic.active) return;
    const s = stateRef.current;
    const pl = playerRef.current;
    const raft = raftRef.current;

    if (ic.phase === 'adrift') {
      ic.phase = 'spot_raft';
      ic.phaseElapsed = 0;
      ic.captionTitle = 'Una Balsa en la Gran Travesía · Tu Salvación';
      ic.captionText =
        'Entre las olas de un mundo pirata fracturado distingues tablas amarradas y un farol encendido... ¡Tu sueño pirata apenas comienza!';
      setIntroUi({ ...ic });
      pushComic(
        s.playerProfile.name,
        '¡Una balsa! ¡Alguien sobrevivió! ¡Voy a nadar hacia ella!',
        pl.x,
        pl.y - 14,
        '#fde047'
      );
      sfx.pickup(s.sound);
    } else if (ic.phase === 'spot_raft') {
      ic.phase = 'swim_to_raft';
      ic.phaseElapsed = 0;
      ic.captionTitle = 'Nadando Hacia Tu Primer Barco';
      ic.captionText =
        'Cada brazada te acerca a la cubierta. Todos los reyes del mar empezaron con menos que unas tablas...';
      setIntroUi({ ...ic });
    } else if (ic.phase === 'swim_to_raft') {
      pl.x = raft.x - 16;
      pl.y = raft.y + 8;
      pl.vx = 0;
      pl.vy = 0;
      pl.swimming = false;
      pl.onRaft = true;
      pl.angle = 0;
      ic.phase = 'meet_vega';
      ic.phaseElapsed = 0;
      ic.captionTitle = 'Acontecimientos de la Historia · Vega';
      ic.captionText =
        '«¡Agarra mi mano, capitán! El Gran Archipiélago guarda el Tesoro del Horizonte, pero piratas y el Gobierno Mundial vigilan cada isla.»';
      setIntroUi({ ...ic });
      pushComic(
        'Vega',
        '¡Bienvenido a bordo! Soy Vega, tu navegante. Reclutaremos una tripulación fiel e iremos por la cima del mar.',
        raft.x,
        raft.y - 16,
        '#38bdf8'
      );
      sfx.dash(s.sound);
    } else if (ic.phase === 'meet_vega') {
      if (!introCueRef.current.vegaLine2) {
        introCueRef.current.vegaLine2 = true;
        ic.captionTitle = 'Misión 1 · La Boya de los Nombres';
        ic.captionText =
          '«Una vieja boya repite cartas perdidas y pistas del archipiélago. Toma el Timón [F] y pon proa hacia ella.»';
        setIntroUi({ ...ic });
        pushComic(
          'Vega',
          'Toma el Timón [F] y sigue la señal cian: ¡comencemos La Boya de los Nombres!',
          raft.x,
          raft.y - 16,
          '#fde047'
        );
        sfx.pickup(s.sound);
      } else {
        finishIntroCutscene();
      }
    }
  }, [finishIntroCutscene, pushComic]);

  const startNewGame = useCallback(() => {
    clearSavedState();
    const prev = stateRef.current;
    const fresh = initState();
    fresh.sound = prev.sound;
    fresh.difficulty = prev.difficulty || 'superviviente';
    fresh.language = prev.language || 'es';
    fresh.settings = { ...DEFAULT_GAME_SETTINGS, ...(prev.settings || {}) };
    stateRef.current = fresh;
    if (fresh.settings.autoFullscreen) {
      void fullscreen.enter();
    }
    setHasSave(false);
    weatherRef.current = 'despejado';
    setWeather('despejado');
    timersRef.current.calmNotified = false;
    timersRef.current.leviathanSwallowCd = 85;
    timersRef.current.playerThought = 6;
    timersRef.current.vegaProtectCd = 10;
    timersRef.current.marinePatrolCd = 24;
    timersRef.current.factionSkirmishLogCd = 0;
    timersRef.current.islandDefenseCd = 0;
    govWaveRef.current = { active: false, waveNumber: 0, waveCap: 2, spawnedInWave: 0, cooldown: 18 };
    lastAiNewsSigRef.current = '';
    prevSafeZoneIdRef.current = null;
    barrierActiveRef.current = false;
    setBarrierActive(false);
    barrierCooldownUntilRef.current = 0;
    lastCombatDamageAtRef.current = 0;
    lastPvpAttackerRef.current = null;
    warRef.current = {
      active: false,
      title: '',
      wave: 0,
      remaining: 0,
      total: 0,
      cooldown: 130,
      targetKingdomId: null,
      targetClanId: null,
      isIslandWar: false,
    };
    randomEventRef.current = {
      active: false,
      kind: null,
      title: '',
      timer: 0,
      targetCount: 0,
      progress: 0,
    };
    activeWorldSeedRef.current = 0;
    roomEnemiesCoordRef.current.reset();
    roomWorldSyncRef.current.reset();
    pendingAnimalCaptureIdsRef.current.clear();
    resetWorldEntities();
    antennaDirectorRef.current.reset();
    roomTeamAgentRef.current.reset();
    resetOnboardingHintsCache();
    setAntennaAlert({
      active: false,
      islandId: null,
      islandName: '',
      antennaX: 0,
      antennaY: 0,
      countdownRemaining: 0,
      countdownTotal: 4,
      exposureScore: 0,
      sourceLabel: '',
      triggeredByHacker: false,
    });
    activateStoryMission('boya_nombres', true);

    const starterIsl = islandsRef.current.find((i) => i.id === 'isl_1_0');
    const startX = starterIsl ? starterIsl.x - 45 : -24;
    const startY = starterIsl ? starterIsl.y + 35 : 28;
    const mooredX = starterIsl ? starterIsl.x - starterIsl.radius - 78 : -160;
    const mooredY = starterIsl ? starterIsl.y + 12 : 0;

    raftRef.current.x = mooredX;
    raftRef.current.y = mooredY;
    raftRef.current.vx = 0;
    raftRef.current.vy = 0;
    playerRef.current.x = startX;
    playerRef.current.y = startY;
    playerRef.current.vx = 0;
    playerRef.current.vy = 0;
    playerRef.current.angle = -0.25;
    playerRef.current.onRaft = false;
    playerRef.current.piloting = false;
    playerRef.current.swimming = false;
    playerRef.current.onIsland = Boolean(starterIsl);
    camRef.current = { x: startX, y: startY };

    fresh.checkpoint = {
      x: startX,
      y: startY,
      raftX: mooredX,
      raftY: mooredY,
      islandId: starterIsl?.id || null,
      label: starterIsl ? `Playa de ${starterIsl.name}` : 'Isla Inicial',
      savedDay: 1,
    };

    introRef.current = {
      active: false,
      phase: 'adrift',
      elapsed: 0,
      phaseElapsed: 0,
      captionTitle: '',
      captionText: '',
    };
    setIntroUi({ ...introRef.current });

    setMode('PLAYING');
    pushComic(
      'Vega',
      'Despertamos en tierra firme. Tu navío Nv.1 espera fondeado en la orilla; consigue recursos o habla con Torren antes de zarpar.',
      startX,
      startY - 18,
      '#38bdf8'
    );
    showToast('🏝️ Inicio tranquilo en Isla Inicial · Misión 1 activa');
    saveState(fresh);
    syncUi();
  }, [activateStoryMission, fullscreen, pushComic, resetWorldEntities, showToast, syncUi]);

  const handleHuntBounty = useCallback(
    (bountyId: string) => {
      const s = stateRef.current;
      const pb = s.pirateBounties.find((b) => b.id === bountyId);
      if (!pb || pb.claimed) return;

      pb.active = true;
      const existing = enemiesRef.current.find((e) => e.bountyId === bountyId);
      if (existing) {
        pb.targetX = existing.x;
        pb.targetY = existing.y;
      } else {
        const ang = Math.random() * Math.PI * 2;
        const dist = 540 + Math.random() * 140;
        let tx = playerRef.current.x + Math.cos(ang) * dist;
        let ty = playerRef.current.y + Math.sin(ang) * dist;
        const bounded = resolveIslandBoundary(tx, ty, 30, islandsRef.current);
        tx = bounded.x;
        ty = bounded.y;
        pb.targetX = tx;
        pb.targetY = ty;

        const maxHp = Math.round(180 + pb.dangerLevel * 95);
        enemiesRef.current.push({
          id: eid++,
          kind: 'bandit_boss',
          name: pb.name,
          isBandit: true,
          isThief: false,
          isBoss: true,
          isAquatic: false,
          isLargeMonster: false,
          isLeviathan: false,
          provoked: true,
          onLand: false,
          boardedRaft: false,
          parkedBoat: null,
          x: tx,
          y: ty,
          vx: 0,
          vy: 0,
          hp: maxHp,
          maxHp,
          dmg: Math.round(14 + pb.dangerLevel * 5),
          speed: 88 + pb.dangerLevel * 3,
          radius: 22,
          color: '#fbbf24',
          cd: 0.8,
          hitT: 0,
          gaitPhase: 0,
          stealProgress: 0,
          stolenBag: null,
          fameReward: pb.rewardFame,
          bountyId: pb.id,
        });
      }

      setNewspaperOpen(false);
      sfx.warHorn(s.sound);
      showToast(`¡Objetivo marcado en el minimapa: ${pb.name}!`);
      saveState(s);
      syncUi();
    },
    [showToast, syncUi]
  );

  const handleSaveProfile = useCallback(
    (name: string, country: string) => {
      const s = stateRef.current;
      s.playerProfile.name = name.trim().slice(0, 22) || 'Lufro D. Marea';
      s.playerProfile.country = country || 'MX';
      saveProfile(s.playerProfile);
      saveState(s);
      syncUi();
      syncLeaderboard(true);
    },
    [syncLeaderboard, syncUi]
  );

  const triggerPlayerDeath = useCallback(
    (
      causeKey:
        | 'radiation'
        | 'needs'
        | 'animal'
        | 'leviathan'
        | 'pirate'
        | 'enemy'
        | 'projectile'
        | 'unknown' = 'unknown',
      attackerName?: string
    ) => {
      const s = stateRef.current;
      const pl = playerRef.current;
      const weaponDef = WEAPON_MAP[s.hotbar[s.equippedSlot]] || WEAPON_MAP.lanza_madera;
      const unusedGui = s.resources.gui || 0;
      const unusedVeg = s.resources.veg || 0;
      const unusedPez = s.resources.pez || 0;
      const unusedAgu = s.resources.agu || 0;
      const nearbyCount = enemiesRef.current.filter(
        (e) => Math.hypot(e.x - pl.x, e.y - pl.y) < 380
      ).length;
      const hunger = Math.round(s.vitals?.hunger ?? 100);
      const thirst = Math.round(s.vitals?.thirst ?? 100);
      const killerLabel = attackerName || causeKey;

      const instantFacts: string[] = [
        `Te despachó: ${killerLabel} (con ${nearbyCount} enemigos cerca).`,
        `Tenías ${unusedGui} guiso(s), ${unusedVeg} veg y ${unusedAgu} agua guardados sin usar.`,
        `Tu arma equipada era "${weaponDef.name}" · Hambre ${hunger}% · Sed ${thirst}%.`,
      ];

      s.deathsUsed = (s.deathsUsed || 0) + 1;
      s.lastDeathCause = buildDeathCauseRecord(causeKey, attackerName, s.dayCount, instantFacts);
      lastPvpAttackerRef.current = null;
      barrierActiveRef.current = false;
      setBarrierActive(false);
      sfx.gameOver(s.sound);
      saveState(s);
      syncUi();
      setMode('GAME_OVER');

      if (typeof navigator === 'undefined' || navigator.onLine) {
        const deathDay = s.dayCount;
        void requestAiDeathRoast({
          playerName: s.playerProfile?.name || 'Capitán',
          causeKey,
          attackerName: killerLabel,
          day: deathDay,
          difficulty: s.difficulty,
          equippedWeapon: weaponDef.name,
          unusedGui,
          unusedVeg,
          unusedPez,
          unusedAgu,
          nearbyEnemiesCount: nearbyCount,
          hunger,
          thirst,
          stamina: Math.round(s.st),
          onRaft: pl.onRaft,
          bounty: s.bounty || 0,
        }).then((roast) => {
          const cur = stateRef.current.lastDeathCause;
          if (!cur) return;
          if (roast) {
            stateRef.current.lastDeathCause = {
              ...cur,
              headline: roast.headline,
              sarcasm: roast.roast,
              facts: roast.facts,
              retryTaunt: roast.retryTaunt,
              aiLoading: false,
              aiRoast: true,
            };
          } else {
            stateRef.current.lastDeathCause = {
              ...cur,
              aiLoading: false,
            };
          }
          saveState(stateRef.current);
          syncUi();
        });
      } else {
        s.lastDeathCause.aiLoading = false;
        saveState(s);
        syncUi();
      }
    },
    [syncUi]
  );

  const handleRespawnAtCheckpoint = useCallback(() => {
    const s = stateRef.current;
    if (getRemainingLives(s) <= 0) {
      showToast('💀 Límite de 5 muertes alcanzado. Solicita una Vida Extra vía Bre-B (@3155552964) o inicia Nueva Partida.');
      return;
    }
    const cp = s.checkpoint || {
      x: 0,
      y: 0,
      raftX: 0,
      raftY: 0,
      islandId: null,
      label: 'Fondeadero Inicial',
      savedDay: 1,
    };

    const hasWarehouse = s.islandStructures.some((st) => st.kind === 'warehouse');
    const lossRate = hasWarehouse ? 0.2 : 0.35;

    s.level = Math.max(1, s.level - 1);
    s.xp = 0;
    s.nextXp = Math.round(85 * Math.pow(1.35, s.level - 1));

    for (const k of Object.keys(s.resources) as ResourceKey[]) {
      const loss = Math.floor((s.resources[k] || 0) * lossRate);
      s.resources[k] = Math.max(0, (s.resources[k] || 0) - loss);
    }

    s.maxHp = computeEffectiveMaxHp(s);
    s.maxSt = computeEffectiveMaxStamina(s);
    s.hp = s.maxHp;
    s.st = s.maxSt;
    s.raft.maxHp = computeRaftMaxHp(s);
    s.raft.damagedMode = false;
    s.raft.hp = Math.max(Math.round(s.raft.maxHp * 0.65), s.raft.hp);

    raftRef.current.x = cp.raftX;
    raftRef.current.y = cp.raftY;
    raftRef.current.vx = 0;
    raftRef.current.vy = 0;
    raftRef.current.hp = s.raft.hp;
    raftRef.current.maxHp = s.raft.maxHp;
    raftRef.current.damagedMode = false;

    playerRef.current.x = cp.x;
    playerRef.current.y = cp.y;
    playerRef.current.vx = 0;
    playerRef.current.vy = 0;
    playerRef.current.piloting = false;
    playerRef.current.invT = 2.0;

    camRef.current = { x: cp.x, y: cp.y };
    enemiesRef.current = enemiesRef.current.filter(
      (e) => e.bountyId || Math.hypot(e.x - cp.x, e.y - cp.y) > 540
    );
    ensureChunksAround(cp.x, cp.y);

    setMode('PLAYING');
    sfx.chest(s.sound);
    showToast(
      `Reapareciste en ${cp.label} (-1 Nv, XP → 0, -${Math.round(lossRate * 100)}% mochila · Bodega/Almacén a salvo)`
    );
    saveState(s);
    syncUi();
  }, [ensureChunksAround, showToast, syncUi]);

  const continueGame = useCallback(() => {
    const recovery = loadStateWithRecovery();
    const loaded = recovery.state;
    stateRef.current = loaded;
    if (loaded.settings?.autoFullscreen) {
      void fullscreen.enter();
    }
    introRef.current.active = false;
    setIntroUi({ ...introRef.current });
    timersRef.current.calmNotified = loaded.elapsedSeconds >= 180;
    timersRef.current.playerThought = 7;
    timersRef.current.vegaProtectCd = 10;
    timersRef.current.marinePatrolCd = 24;
    timersRef.current.factionSkirmishLogCd = 0;
    timersRef.current.islandDefenseCd = 0;
    govWaveRef.current = { active: false, waveNumber: 0, waveCap: 2, spawnedInWave: 0, cooldown: 18 };
    lastAiNewsSigRef.current = '';
    prevSafeZoneIdRef.current = null;
    barrierActiveRef.current = false;
    setBarrierActive(false);
    barrierCooldownUntilRef.current = 0;
    lastCombatDamageAtRef.current = 0;
    resetWorldEntities();
    if (loaded.checkpoint) {
      raftRef.current.x = loaded.checkpoint.raftX;
      raftRef.current.y = loaded.checkpoint.raftY;
      playerRef.current.x = loaded.checkpoint.x;
      playerRef.current.y = loaded.checkpoint.y;
      camRef.current = { x: loaded.checkpoint.x, y: loaded.checkpoint.y };
      ensureChunksAround(loaded.checkpoint.x, loaded.checkpoint.y);
    }
    if (loaded.elapsedSeconds < 2 && !loaded.activeStoryMissionId) {
      activateStoryMission('boya_nombres', true);
    }
    setMode('PLAYING');
    showToast(
      recovery.recoveredFromBackup
        ? `🛡️ Partida recuperada desde respaldo automático · Día ${loaded.dayCount}`
        : `Día ${loaded.dayCount} reanudado · Vidas restantes: ${getRemainingLives(loaded)}`
    );
    syncTitanBridgeClientProfile(titanBridgeClient, loaded.settings?.titanBridgeUrl);
    setTitanLinkStatus(getTitanLinkUiStatus(titanBridgeClient, titanLastSyncAtRef.current));
    syncUi();
    syncLeaderboard(false);
  }, [activateStoryMission, ensureChunksAround, fullscreen, resetWorldEntities, showToast, syncLeaderboard, syncUi, titanBridgeClient]);

  const switchActiveSaveContext = useCallback(
    (targetRoomId: string | null) => {
      const normalizedTarget = sanitizeRoomSaveId(targetRoomId);
      if (normalizedTarget === getActiveSaveRoomId()) return;

      const cur = stateRef.current;
      const pl = playerRef.current;
      const r = raftRef.current;
      if (modeRef.current === 'PLAYING' && cur.checkpoint) {
        cur.checkpoint = {
          ...cur.checkpoint,
          x: pl.x,
          y: pl.y,
          raftX: r.x,
          raftY: r.y,
          savedDay: cur.dayCount,
        };
      }
      saveState(cur);

      setActiveSaveRoomId(targetRoomId);
      const hadSave = hasSavedProgress(targetRoomId);
      const recovery = hadSave ? loadStateWithRecovery(targetRoomId) : null;
      const nextState = recovery
        ? recovery.state
        : targetRoomId
          ? initFreshRoomState(cur)
          : initState();

      stateRef.current = nextState;
      if (!hadSave && targetRoomId) {
        saveState(nextState, targetRoomId);
      }

      introRef.current.active = false;
      setIntroUi({ ...introRef.current });
      syncedRoomClockIdRef.current = null;
      weatherRef.current = 'despejado';
      setWeather('despejado');
      timersRef.current.calmNotified = nextState.elapsedSeconds >= 180;
      timersRef.current.playerThought = 7;
      timersRef.current.vegaProtectCd = 10;
      timersRef.current.marinePatrolCd = 24;
      timersRef.current.factionSkirmishLogCd = 0;
      timersRef.current.islandDefenseCd = 0;
      govWaveRef.current = { active: false, waveNumber: 0, waveCap: 2, spawnedInWave: 0, cooldown: 18 };
      warRef.current = {
        active: false,
        title: '',
        wave: 0,
        remaining: 0,
        total: 0,
        cooldown: 130,
        targetKingdomId: null,
        targetClanId: null,
        isIslandWar: false,
      };
      randomEventRef.current = {
        active: false,
        kind: null,
        title: '',
        timer: 0,
        targetCount: 0,
        progress: 0,
      };
      lastAiNewsSigRef.current = '';
      prevSafeZoneIdRef.current = null;
      barrierActiveRef.current = false;
      setBarrierActive(false);
      barrierCooldownUntilRef.current = 0;
      lastCombatDamageAtRef.current = 0;
      lastPvpAttackerRef.current = null;

      if (!targetRoomId) {
        activeWorldSeedRef.current = 0;
      }
      roomEnemiesCoordRef.current.reset();
      roomWorldSyncRef.current.reset();
      pendingAnimalCaptureIdsRef.current.clear();
      resetWorldEntities();
      antennaDirectorRef.current.reset();
      roomTeamAgentRef.current.reset();
      agentCompanyRef.current.setLocalIdentity(
        nextState.playerProfile.id,
        nextState.playerProfile.name
      );
      agentCompanyRef.current.resetForRoom(targetRoomId);
      setAgentCompanyUi({ ...agentCompanyRef.current.getCompanyState() });
      setAgentCacheStatsUi(agentCompanyRef.current.getCacheStats());
      setAntennaAlert({
        active: false,
        islandId: null,
        islandName: '',
        antennaX: 0,
        antennaY: 0,
        countdownRemaining: 0,
        countdownTotal: 4,
        exposureScore: 0,
        sourceLabel: '',
        triggeredByHacker: false,
      });

      if (hadSave && nextState.checkpoint) {
        raftRef.current.x = nextState.checkpoint.raftX;
        raftRef.current.y = nextState.checkpoint.raftY;
        playerRef.current.x = nextState.checkpoint.x;
        playerRef.current.y = nextState.checkpoint.y;
        camRef.current = { x: nextState.checkpoint.x, y: nextState.checkpoint.y };
        ensureChunksAround(nextState.checkpoint.x, nextState.checkpoint.y);
      } else if (!hadSave && targetRoomId) {
        const starterIsl = islandsRef.current.find((i) => i.id === 'isl_1_0');
        const startX = starterIsl ? starterIsl.x - 45 : -24;
        const startY = starterIsl ? starterIsl.y + 35 : 28;
        const mooredX = starterIsl ? starterIsl.x - starterIsl.radius - 78 : -160;
        const mooredY = starterIsl ? starterIsl.y + 12 : 0;
        raftRef.current.x = mooredX;
        raftRef.current.y = mooredY;
        playerRef.current.x = startX;
        playerRef.current.y = startY;
        playerRef.current.onRaft = false;
        playerRef.current.onIsland = Boolean(starterIsl);
        playerRef.current.swimming = false;
        camRef.current = { x: startX, y: startY };
        nextState.checkpoint = {
          x: startX,
          y: startY,
          raftX: mooredX,
          raftY: mooredY,
          islandId: starterIsl?.id || null,
          label: starterIsl ? `Playa de ${starterIsl.name}` : 'Isla Inicial',
          savedDay: 1,
        };
      }
      if (!hadSave && targetRoomId && !nextState.activeStoryMissionId) {
        activateStoryMission('boya_nombres', true);
      }
      if (targetRoomId && modeRef.current === 'TITLE_MENU') {
        setMode('PLAYING');
      }
      syncTitanBridgeClientProfile(titanBridgeClient, nextState.settings?.titanBridgeUrl);
      setTitanLinkStatus(getTitanLinkUiStatus(titanBridgeClient, titanLastSyncAtRef.current));
      setHasSave(hasSavedProgress(targetRoomId));
      syncUi();

      if (targetRoomId) {
        showToast(
          hadSave
            ? `🏠 Sala ${targetRoomId}: progreso propio cargado (Nv.${nextState.level} · Día ${nextState.dayCount})`
            : `🆕 Sala ${targetRoomId}: progreso nuevo iniciado desde cero`
        );
      } else {
        showToast('🧭 Regresaste a Un Jugador · Progreso independiente restaurado');
      }
    },
    [activateStoryMission, ensureChunksAround, resetWorldEntities, showToast, syncUi, titanBridgeClient]
  );

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const updateSize = () => {
      applyCanvasQualityDpr();
      const w = sizeRef.current.width;
      const h = sizeRef.current.height;
      const vw = window.innerWidth || w;
      const vh = window.innerHeight || h;
      const nextOrientation: 'portrait' | 'landscape' = vw >= vh ? 'landscape' : 'portrait';
      setViewport((prev) =>
        prev.width === vw && prev.height === vh && prev.orientation === nextOrientation
          ? prev
          : { width: vw, height: vh, orientation: nextOrientation }
      );
    };

    let oriRafId: number | null = null;
    let oriTimerId: number | null = null;
    const handleOrientation = () => {
      updateSize();
      if (oriRafId !== null) window.cancelAnimationFrame(oriRafId);
      oriRafId = window.requestAnimationFrame(updateSize);
      if (oriTimerId !== null) window.clearTimeout(oriTimerId);
      oriTimerId = window.setTimeout(updateSize, 120);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(stage);
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', handleOrientation);

    if (islandsRef.current.length === 0) {
      resetWorldEntities();
    }

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', handleOrientation);
      if (oriRafId !== null) window.cancelAnimationFrame(oriRafId);
      if (oriTimerId !== null) window.clearTimeout(oriTimerId);
    };
  }, [applyCanvasQualityDpr, resetWorldEntities]);

  useEffect(() => {
    const el = rightClusterRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w <= 0 || h <= 0) return;
      setRightClusterSize((prev) =>
        Math.abs(prev.width - w) >= 2 || Math.abs(prev.height - h) >= 2 ? { width: w, height: h } : prev
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [
    uiState.haki?.unlocked,
    uiState.haki?.conquerorLv,
    uiState.ancientWeaponAwakened,
    viewport.width,
    viewport.height,
    viewport.orientation,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (!bootSequenceDoneRef.current) return;
      const k = e.key.toLowerCase();
      if (dialogueQueue.length > 0) {
        if (k === ' ' || k === 'enter') {
          e.preventDefault();
          handleNextPausedDialogue();
        } else if (k === 'escape') {
          setDialogueQueue([]);
        }
        return;
      }
      if (npcChatSessionRef.current) {
        if ((k === ' ' || k === 'enter') && npcChatSessionRef.current.stage === 'reading_reply') {
          e.preventDefault();
          handleNextNpcStep();
        } else if ((k === ' ' || k === 'enter') && npcChatSessionRef.current.stage === 'finished') {
          e.preventDefault();
          updateNpcChatSession(null);
        } else if (k === 'escape') {
          updateNpcChatSession(null);
        }
        return;
      }
      if (introRef.current.active && modeRef.current === 'PLAYING' && !uiOverlayOpenRef.current) {
        if (k === ' ' || k === 'enter') {
          e.preventDefault();
          advanceIntroStep();
        } else if (k === 'p' || k === 'escape') {
          if (creditsOpen) setCreditsOpen(false);
          else setMode('PAUSED');
        }
        return;
      }
      if (k === 'w' || k === 'arrowup') keyInputRef.current.up = true;
      else if (k === 's' || k === 'arrowdown') keyInputRef.current.down = true;
      else if (k === 'a' || k === 'arrowleft') keyInputRef.current.left = true;
      else if (k === 'd' || k === 'arrowright') keyInputRef.current.right = true;
      else if (k === ' ' || k === 'j') {
        if (modeRef.current === 'PLAYING' && !uiOverlayOpenRef.current) {
          e.preventDefault();
          doPrimaryAction();
        }
      } else if (k === 'f') {
        if (modeRef.current === 'PLAYING' && !uiOverlayOpenRef.current) {
          e.preventDefault();
          togglePiloting();
        }
      } else if (k === 'g') {
        if (modeRef.current === 'PLAYING' && !uiOverlayOpenRef.current) {
          e.preventDefault();
          handleInteract();
        }
      } else if (k === 'm') {
        if (modeRef.current === 'PLAYING' && !introRef.current.active) {
          e.preventDefault();
          setWorldMapOpen((p) => !p);
        }
      } else if (k === 'shift' || k === 'k') {
        if (modeRef.current === 'PLAYING' && !uiOverlayOpenRef.current) {
          e.preventDefault();
          doDash();
        }
      } else if (k === 'e') {
        if (modeRef.current === 'PLAYING' && !uiOverlayOpenRef.current) {
          e.preventDefault();
          doEat();
        }
      } else if (k === 'h') {
        if (modeRef.current === 'PLAYING' && !uiOverlayOpenRef.current) {
          e.preventDefault();
          handleActivateConquerorHaki();
        }
      } else if (k === 'x') {
        if (modeRef.current === 'PLAYING' && !uiOverlayOpenRef.current) {
          e.preventDefault();
          handleFireAncientWeapon();
        }
      } else if (k === 'tab') {
        e.preventDefault();
        setDrawerOpen((p) => !p);
      } else if (k === 'p' || k === 'escape') {
        if (selectedBotId) {
          setSelectedBotId(null);
        } else if (pendingDilemmaId) {
          setPendingDilemmaId(null);
        } else if (worldMapOpen) {
          setWorldMapOpen(false);
        } else if (activeMerchantNpc) {
          setActiveMerchantNpc(null);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (accountOpen) {
          setAccountOpen(false);
        } else if (storyOpen) {
          setStoryOpen(false);
        } else if (creditsOpen) {
          setCreditsOpen(false);
        } else if (donationOpen) {
          setDonationOpen(false);
        } else if (newspaperOpen) {
          setNewspaperOpen(false);
        } else if (profileOpen) {
          setProfileOpen(false);
        } else if (destinyModalOpen) {
          setDestinyModalOpen(false);
        } else if (drawerOpen) {
          setDrawerOpen(false);
        } else if (modeRef.current === 'PLAYING' || modeRef.current === 'PAUSED') {
          setMode((p) => (p === 'PLAYING' ? 'PAUSED' : 'PLAYING'));
        }
      } else if (['1', '2', '3', '4', '5'].includes(k)) {
        const slot = Number(k) - 1;
        if (stateRef.current.hotbar[slot]) {
          stateRef.current.equippedSlot = slot;
          syncUi();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') keyInputRef.current.up = false;
      else if (k === 's' || k === 'arrowdown') keyInputRef.current.down = false;
      else if (k === 'a' || k === 'arrowleft') keyInputRef.current.left = false;
      else if (k === 'd' || k === 'arrowright') keyInputRef.current.right = false;
    };

    const onBlur = () => {
      keyInputRef.current = { up: false, down: false, left: false, right: false };
      joyInputRef.current = { x: 0, y: 0 };
      aimJoyInputRef.current = { x: 0, y: 0, active: false };
      if (attackHoldTimerRef.current !== null) {
        window.clearInterval(attackHoldTimerRef.current);
        attackHoldTimerRef.current = null;
      }
      attackPointerIdRef.current = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      if (attackHoldTimerRef.current !== null) {
        window.clearInterval(attackHoldTimerRef.current);
        attackHoldTimerRef.current = null;
      }
    };
  }, [
    accountOpen,
    activeMerchantNpc,
    advanceIntroStep,
    creditsOpen,
    destinyModalOpen,
    dialogueQueue.length,
    donationOpen,
    drawerOpen,
    handleActivateConquerorHaki,
    handleFireAncientWeapon,
    handleNextNpcStep,
    handleNextPausedDialogue,
    newspaperOpen,
    npcChatSession,
    pendingDilemmaId,
    profileOpen,
    settingsOpen,
    storyOpen,
    doDash,
    doEat,
    doPrimaryAction,
    handleInteract,
    syncUi,
    togglePiloting,
  ]);

  useEffect(() => {
    syncLeaderboard(false);

    let mounted = true;
    const handleOnline = () => {
      setIsOnline(true);
      const hadPending = localStorage.getItem('marea_mutante_pending_sync') === '1';
      syncLeaderboard(hadPending);
      if (!hadPending) {
        showToast('🌐 Internet conectado · Clasificación mundial al día');
      }
    };
    const handleOffline = () => {
      void probeServerHealth(2800).then((reachable) => {
        if (!mounted) return;
        if (reachable) {
          setIsOnline(true);
        } else {
          setIsOnline(false);
          setPendingSync(true);
        }
      });
    };
    const handleConnectionState = (evt: Event) => {
      const custom = evt as CustomEvent<{ online?: boolean }>;
      if (custom.detail?.online) {
        setIsOnline(true);
      }
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      void probeServerHealth(2800).then((reachable) => {
        if (mounted && reachable) setIsOnline(true);
      });
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('marea:connection-state', handleConnectionState);

    const syncInterval = window.setInterval(() => {
      if (navigator.onLine || isOnlineRef.current) {
        syncLeaderboard(false);
      }
    }, 25000);

    const banterInterval = window.setInterval(async () => {
      if ((!navigator.onLine && !isOnlineRef.current) || isGamePausedRef.current) return;
      if (aiBanterQueueRef.current.length >= 3) return;
      const s = stateRef.current;
      const crewNames = s.survivors
        .filter((sv) => sv.unlocked)
        .map((sv) => SURVIVORS_CATALOG.find((c) => c.id === sv.id)?.name || sv.id);
      if (crewNames.length === 0) return;
      const lines = await requestAiAmbientBanter(crewNames, s, getWorldDialogueCtx());
      if (lines && lines.length > 0) {
        aiBanterQueueRef.current.push(...lines);
      }
    }, 48000);

    return () => {
      mounted = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('marea:connection-state', handleConnectionState);
      window.clearInterval(syncInterval);
      window.clearInterval(banterInterval);
    };
  }, [getWorldDialogueCtx, showToast, syncLeaderboard]);

  const advanceWorldDayEffects = useCallback(
    (targetDay: number, decreeOverride?: string | null, silent = false) => {
      const s = stateRef.current;
      const pl = playerRef.current;
      s.dayCount = Math.max(1, targetDay);
      s.worldGovDecree =
        decreeOverride || WORLD_GOV_DECREES[s.dayCount % WORLD_GOV_DECREES.length];
      s.marineThreat = Math.max(0, (s.marineThreat || 0) - 2);
      applyDailyStructureIncome(s);
      const bgFactionSim = simulateBackgroundWorldFactions(s, weatherRef.current);
      if (bgFactionSim.eventMessage) {
        logWorldEvent(s, 'explore', bgFactionSim.eventMessage);
      }
      const dirStep = stepNonOmniscientFactionDirector(s);
      if (dirStep.headlineArticle) {
        s.newspaper.articles = [dirStep.headlineArticle, ...s.newspaper.articles].slice(0, 8);
        s.newspaper.unread = true;
        pushRoomNewsArticleIfConnected(dirStep.headlineArticle);
      }
      const myRankIdx = leaderboardRef.current.findIndex((p) => p.id === s.playerProfile.id);
      const hemoRes = evaluateHemoNetwork(s, {
        playerRank: myRankIdx >= 0 ? myRankIdx + 1 : null,
        inSafeZone: isPointInSanctuaryOrSafeZone(pl.x, pl.y),
      });
      if (hemoRes.newsArticle) {
        s.newspaper.articles = [hemoRes.newsArticle, ...s.newspaper.articles].slice(0, 8);
        s.newspaper.unread = true;
        pushRoomNewsArticleIfConnected(hemoRes.newsArticle);
      }
      const opDayRes = evaluateOnePieceEndgame(s, leaderboardRef.current);
      if (opDayRes.headlineArticle) {
        s.newspaper.articles = [opDayRes.headlineArticle, ...s.newspaper.articles].slice(0, 8);
        s.newspaper.unread = true;
        pushRoomNewsArticleIfConnected(opDayRes.headlineArticle);
      }
      for (const child of s.family.children) {
        const age = s.dayCount - child.bornDay;
        if (age >= 4) child.stage = 'oficial';
        else if (age >= 2) child.stage = 'grumete';
      }
      publishDailyNewspaper(s.dayCount);
      if (!silent) {
        showToast(
          opDayRes.toastText ||
            hemoRes.toastText ||
            dirStep.toastText ||
            bgFactionSim.eventMessage ||
            `Día ${s.dayCount}: ¡Nueva edición de El Correo del Horizonte!`
        );
      }
      uiDirtyRef.current = true;
    },
    [publishDailyNewspaper, pushRoomNewsArticleIfConnected, showToast]
  );

  const applyRoomWorldClock = useCallback(
    (clock: RoomWorldClockPayload) => {
      const s = stateRef.current;
      const roomId = multiplayerClientRef.current?.getSnapshot().roomId || '__room__';
      const isInitialForRoom = syncedRoomClockIdRef.current !== roomId;
      syncedRoomClockIdRef.current = roomId;

      const serverDayClock =
        ((clock.roomWorldSeconds % DAY_CYCLE_SECONDS) + DAY_CYCLE_SECONDS) % DAY_CYCLE_SECONDS;
      if (isInitialForRoom) {
        timersRef.current.dayClock = serverDayClock;
      } else {
        const rawDiff = serverDayClock - timersRef.current.dayClock;
        const wrappedDiff =
          ((rawDiff + DAY_CYCLE_SECONDS * 1.5) % DAY_CYCLE_SECONDS) - DAY_CYCLE_SECONDS * 0.5;
        if (Math.abs(wrappedDiff) > 0.4) {
          timersRef.current.dayClock = serverDayClock;
        } else {
          timersRef.current.dayClock =
            (timersRef.current.dayClock + wrappedDiff * 0.5 + DAY_CYCLE_SECONDS) %
            DAY_CYCLE_SECONDS;
        }
      }

      if (clock.roomWeather && clock.roomWeather !== weatherRef.current) {
        weatherRef.current = clock.roomWeather;
        setWeather(clock.roomWeather);
        if (!isInitialForRoom) {
          showToast(`Clima de sala: ${clock.roomWeather.toUpperCase()}`);
        }
      }
      if (typeof clock.nextWeatherAt === 'number') {
        const refNow = typeof clock.serverNow === 'number' ? clock.serverNow : Date.now();
        timersRef.current.weather = Math.max(1, (clock.nextWeatherAt - refNow) / 1000);
      }

      if (typeof clock.roomDayCount === 'number' && clock.roomDayCount >= 1) {
        if (!isInitialForRoom && clock.roomDayCount > s.dayCount) {
          advanceWorldDayEffects(clock.roomDayCount, clock.worldGovDecree, false);
        } else {
          if (s.dayCount !== clock.roomDayCount) {
            s.dayCount = clock.roomDayCount;
            uiDirtyRef.current = true;
          }
          if (clock.worldGovDecree && s.worldGovDecree !== clock.worldGovDecree) {
            s.worldGovDecree = clock.worldGovDecree;
            uiDirtyRef.current = true;
          }
        }
      }
    },
    [advanceWorldDayEffects, showToast]
  );

  roomCallbacksRef.current = {
    switchActiveSaveContext,
    buildRoomPlayerSnapshot,
    triggerPlayerDeath,
    emitBarrierBlockFeedback,
    showToast,
    pushPop,
    syncUi,
    ensureChunksAround,
    spawnEnemyNear,
    advanceMissionGoal,
    grantXpAndFame,
    applyFloatingDropReward,
    awardDefeatedAnimalLoot,
    finalizeCapturedAnimal,
    applyRoomWorldClock,
    advanceLoadingTransition,
    finishLoadingTransition,
  };

  useEffect(() => {
    const voiceManager = new ProximityVoiceManager({
      getLocalPlayerId: () => multiplayerClientRef.current?.getLocalPlayerId() || null,
      isRoomConnected: () => Boolean(multiplayerClientRef.current?.isConnectedToRoom()),
      getRemotePlayerMeta: (id) => multiplayerClientRef.current?.getRemotePlayerById(id),
      sendVoiceState: (micOn, speaking) => {
        multiplayerClientRef.current?.sendVoiceState(micOn, speaking);
      },
      sendVoiceSignal: (targetId, signalType, payload) => {
        multiplayerClientRef.current?.sendVoiceSignal(targetId, signalType, payload);
      },
      sendVoiceAudio: (targetIds, payload) => {
        multiplayerClientRef.current?.sendVoiceAudio(targetIds, payload);
      },
      onSnapshot: (snap) => {
        setVoiceUi(snap);
      },
      onNotice: (msg) => {
        roomCallbacksRef.current?.showToast(msg);
      },
    });
    proximityVoiceRef.current = voiceManager;

    const client = new RoomMultiplayerClient({
      onStateChange: (snapshot) => {
        setRoomUi(snapshot);
        const pendingJoin = pendingRoomJoinTransitionRef.current;
        if (pendingJoin) {
          if (snapshot.mode === 'room' && snapshot.status === 'connected') {
            roomCallbacksRef.current?.advanceLoadingTransition?.(
              pendingJoin.seq,
              'loading',
              58,
              'Enlace establecido · sincronizando semilla y mundo...'
            );
            if (activeWorldSeedRef.current > 0) {
              pendingRoomJoinTransitionRef.current = null;
              roomCallbacksRef.current?.advanceLoadingTransition?.(
                pendingJoin.seq,
                'finalizing',
                92,
                'Mundo sincronizado · entrando a la sala...'
              );
              void waitDoubleAnimationFrame().then(() => {
                roomCallbacksRef.current?.finishLoadingTransition?.(pendingJoin.seq);
              });
            }
          } else if (
            snapshot.mode !== 'room' ||
            snapshot.status === 'fallback_solo' ||
            snapshot.status === 'offline'
          ) {
            pendingRoomJoinTransitionRef.current = null;
            roomCallbacksRef.current?.finishLoadingTransition?.(pendingJoin.seq);
          }
        }
        if (snapshot.mode !== 'room' || snapshot.status === 'offline' || snapshot.status === 'fallback_solo') {
          voiceManager.handleRoomDisconnected();
        }
        if (
          snapshot.mode === 'room' &&
          snapshot.status === 'connected' &&
          pendingRoomHqReclaimRef.current
        ) {
          pendingRoomHqReclaimRef.current = false;
          const sCurr = stateRef.current;
          if (sCurr.hqIslandId) {
            const isl = islandsRef.current.find((x) => x.id === sCurr.hqIslandId);
            if (isl) {
              client.claimRoomIsland({
                islandId: isl.id,
                islandName: isl.name,
                chunkKey: isl.chunkKey,
                x: isl.x,
                y: isl.y,
                radius: isl.radius,
              });
            }
          }
        }
      },
      onRemoteCombatFx: (ev) => {
        if (activeInstanceRef.current) return;
        slashesRef.current.push({
          x: ev.x,
          y: ev.y,
          angle: ev.angle,
          reach: ev.kind === 'haki' ? 120 : 58,
          life: 0.2,
          maxLife: 0.2,
          color: ev.kind === 'haki' ? '#fde047' : ev.kind === 'shot' ? '#fb923c' : '#38bdf8',
        });
        if (ev.kind === 'haki') {
          explosionsRef.current.push({
            x: ev.x,
            y: ev.y,
            radius: 95,
            life: 0.4,
            maxLife: 0.4,
            color: 'rgba(250, 204, 21, 0.35)',
          });
        }
      },
      onPvpHit: (hit) => {
        const cb = roomCallbacksRef.current;
        if (!cb || modeRef.current !== 'PLAYING') return;
        if (activeInstanceRef.current) return;
        const s = stateRef.current;
        const pl = playerRef.current;
        if (barrierActiveRef.current) {
          cb.emitBarrierBlockFeedback(pl.x, pl.y);
          return;
        }
        if (isPointInSafeZoneIsland(pl.x, pl.y, islandsRef.current)) {
          cb.pushPop(pl.x, pl.y - 24, '🕊 Santuario', '#34d399');
          return;
        }
        const hakiDef = getHakiBonuses(s);
        const relicStats = getRelicTotals(s);
        const perf = computeVitalPerformanceModifiers(s);
        const defRed = computeSoftCappedDefenseReduction(
          hakiDef.damageReduction + relicStats.damageReduction * 0.5
        );
        const appliedDmg = Math.max(2, Math.round(hit.dmg * (1 - defRed) * perf.defenseMult));

        lastCombatDamageAtRef.current = Date.now();
        lastPvpAttackerRef.current = { id: hit.attackerId, name: hit.attackerName };
        s.hp = Math.max(0, s.hp - appliedDmg);

        const kb = Math.min(34, Math.max(6, hit.knockback || 14));
        const nextX = pl.x + Math.cos(hit.angle) * kb;
        const nextY = pl.y + Math.sin(hit.angle) * kb;
        const wallSt = resolveSolidStructureCollision(
          nextX,
          nextY,
          13,
          s.islandStructures,
          s.ageTier || 1
        );
        pl.x = wallSt.collided ? wallSt.x : nextX;
        pl.y = wallSt.collided ? wallSt.y : nextY;

        sfx.hurt(s.sound);
        const hitBurst = buildPvpHitBurst(
          pl.x,
          pl.y,
          hit.angle,
          hit.kind === 'haki' || hit.kind === 'aoe' || hit.kind === 'projectile'
            ? hit.kind
            : 'melee'
        );
        slashesRef.current.push(hitBurst.slash);
        explosionsRef.current.push(hitBurst.explosion);
        timersRef.current.shake = Math.max(timersRef.current.shake, hitBurst.shake);
        cb.pushPop(
          pl.x,
          pl.y - 24,
          `⚔️ -${appliedDmg} (${hit.attackerName.split(' ')[0]})`,
          '#fb7185'
        );
        multiplayerClientRef.current?.sendPlayerState(cb.buildRoomPlayerSnapshot(), true);

        if (s.hp <= 0) {
          const pvpChest = createPvpChestDropPayload(
            eid++,
            s.playerProfile.id,
            s.playerProfile.name || 'Capitán',
            pl.x,
            pl.y,
            islandsRef.current
          );
          dropsRef.current.push(pvpChest);
          multiplayerClientRef.current?.spawnRoomDrop(pvpChest);
          multiplayerClientRef.current?.sendPvpDefeated(
            hit.attackerId,
            hit.attackerName,
            s.dayCount
          );
          cb.triggerPlayerDeath('pirate', `Capitán ${hit.attackerName} (PvP)`);
        } else {
          cb.syncUi();
        }
      },
      onPvpBlocked: (info) => {
        roomCallbacksRef.current?.pushPop(
          info.x,
          info.y - 26,
          `🤞 ¡${info.targetName.split(' ')[0]} bloqueó con Barrera!`,
          '#34d399'
        );
      },
      onPvpFx: (fx) => {
        const myId = stateRef.current.playerProfile.id;
        if (fx.targetId === myId || fx.attackerId === myId) return;
        roomCallbacksRef.current?.pushPop(fx.x, fx.y - 22, `⚔️ -${fx.dmg}`, '#fb7185');
        const fxBurst = buildPvpHitBurst(fx.x, fx.y, 0, 'melee');
        slashesRef.current.push(fxBurst.slash);
        explosionsRef.current.push(fxBurst.explosion);
        timersRef.current.shake = Math.max(timersRef.current.shake, fxBurst.shake * 0.65);
      },
      onPvpDefeated: (info) => {
        const cb = roomCallbacksRef.current;
        if (!cb) return;
        const s = stateRef.current;
        if (info.killerId === s.playerProfile.id) {
          s.stats.kills += 1;
          s.stats.hostileBountyBonus = (s.stats.hostileBountyBonus || 0) + 1500000;
          s.fame += 120;
          s.resources.oro += 5;
          sfx.levelUp(s.sound);
          cb.showToast(`⚔️ ¡Venciste a ${info.victimName} en duelo PvP! +5 Oro · +120 Fama`);
          cb.syncUi();
        } else if (info.victimId !== s.playerProfile.id) {
          cb.showToast(`🏴‍☠️ ${info.killerName} derrotó a ${info.victimName} en la sala`);
        }
      },
      onRoomNewspaper: (roomNews) => {
        const s = stateRef.current;
        const validCats = new Set<NewsArticle['category']>([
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
        ]);
        const normalizeRoomArticle = (a: RoomNewsArticle): NewsArticle => ({
          id: a.id,
          category: validCats.has(a.category as NewsArticle['category'])
            ? (a.category as NewsArticle['category'])
            : 'SALA',
          headline: a.headline,
          body: a.body,
          day: a.day,
          viaAi: a.viaAi,
        });
        const existingIds = new Set(s.newspaper.articles.map((a) => a.id));
        const incoming = (roomNews.articles || []).map(normalizeRoomArticle);
        const hasNew = incoming.some((a) => !existingIds.has(a.id));
        const mergedArticles: NewsArticle[] = [...incoming];
        for (const oldA of s.newspaper.articles) {
          if (!mergedArticles.some((x) => x.id === oldA.id)) {
            mergedArticles.push(oldA);
          }
        }
        s.newspaper = {
          ...s.newspaper,
          edition: Math.max(s.newspaper.edition || 1, roomNews.edition || 1),
          articles: mergedArticles.slice(0, 8),
          aiSummary: roomNews.aiSummary || s.newspaper.aiSummary,
          unread: s.newspaper.unread || hasNew,
        };
        saveState(s);
        uiDirtyRef.current = true;
      },
      onRoomClans: (clans) => {
        const cb = roomCallbacksRef.current;
        const s = stateRef.current;
        const syncRes = applyRoomClanSnapshotToPlayerState(s, clans, worldBotShipsRef.current);
        if (syncRes.changed) {
          s.raft.maxHp = computeRaftMaxHp(s);
          s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp);
          raftRef.current.maxHp = s.raft.maxHp;
          raftRef.current.hp = s.raft.hp;
          if (cb && inMultiplayerRoomRef.current && (syncRes.joinedClanName || syncRes.leftRoomClan)) {
            multiplayerClientRef.current?.sendPlayerState(cb.buildRoomPlayerSnapshot(), true);
          }
          saveState(s);
          uiDirtyRef.current = true;
          cb?.syncUi();
        }
      },
      onRoomDropsSync: (remoteDrops, meta) => {
        roomTeamAgentRef.current.reconcileRemoteDrops(
          dropsRef.current,
          remoteDrops,
          () => eid++,
          {
            authoritative: meta?.authoritative,
            claimedDropIds: meta?.claimedDropIds,
          }
        );
      },
      onRoomDropClaimed: (info) => {
        roomTeamAgentRef.current.markDropClaimed(dropsRef.current, info.syncId);
        const myId =
          multiplayerClientRef.current?.getLocalPlayerId() || stateRef.current.playerProfile.id;
        const wonDrop = roomWorldSyncRef.current.resolveDropClaimed(
          info.syncId,
          info.claimedById,
          myId
        );
        if (wonDrop) {
          roomCallbacksRef.current?.applyFloatingDropReward(wonDrop);
          roomCallbacksRef.current?.syncUi();
        }
      },
      onRoomDropClaimRejected: (info) => {
        roomTeamAgentRef.current.markDropClaimed(dropsRef.current, info.syncId);
        const lost = roomWorldSyncRef.current.resolveDropClaimRejected(info.syncId);
        if (lost && (lost.kind === 'devil_fruit' || lost.kind === 'pvp_chest' || lost.kind === 'weapon')) {
          roomCallbacksRef.current?.showToast('⚠️ Otro capitán recogió ese botín antes');
        }
      },
      onWorldEntityDelta: (delta) => {
        roomTeamAgentRef.current.applyWorldEntityDeltas(
          islandsRef.current,
          [delta],
          stateRef.current
        );
        const myId =
          multiplayerClientRef.current?.getLocalPlayerId() || stateRef.current.playerProfile.id;
        const outcome = roomWorldSyncRef.current.handleWorldEntityDeltaOutcome(
          delta,
          myId,
          islandsRef.current
        );
        if (outcome.rejectedPendingClaim) {
          roomCallbacksRef.current?.showToast('⚠️ Otro capitán reclamó ese nodo antes');
        }
      },
      onRoomWorldDeltasSnapshot: (deltas) => {
        if (deltas.length > 0) {
          roomTeamAgentRef.current.applyWorldEntityDeltas(
            islandsRef.current,
            deltas,
            stateRef.current,
            { forceReapply: true }
          );
        }
      },
      onRoomSeed: (seed) => {
        const cbEarly = roomCallbacksRef.current;
        if (activeWorldSeedRef.current === seed) {
          const pendingSame = pendingRoomJoinTransitionRef.current;
          if (pendingSame) {
            pendingRoomJoinTransitionRef.current = null;
            cbEarly?.advanceLoadingTransition?.(pendingSame.seq, 'finalizing', 92, 'Entrando a la sala...');
            void waitDoubleAnimationFrame().then(() => {
              roomCallbacksRef.current?.finishLoadingTransition?.(pendingSame.seq);
            });
          }
          return;
        }
        const pendingJoin = pendingRoomJoinTransitionRef.current;
        if (pendingJoin) {
          cbEarly?.advanceLoadingTransition?.(
            pendingJoin.seq,
            'loading',
            68,
            'Semilla recibida · generando islas y fauna...'
          );
        }
        activeWorldSeedRef.current = seed;
        roomEnemiesCoordRef.current.reset();
        roomWorldSyncRef.current.reset();
        roomTeamAgentRef.current.reset();
        pendingAnimalCaptureIdsRef.current.clear();
        const prevPx = playerRef.current.x;
        const prevPy = playerRef.current.y;
        const prevRx = raftRef.current.x;
        const prevRy = raftRef.current.y;
        const prevOnRaft = playerRef.current.onRaft;
        const prevOnIsland = playerRef.current.onIsland;
        const prevSwimming = playerRef.current.swimming;
        const prevPiloting = playerRef.current.piloting;

        loadedChunksRef.current.clear();
        islandsRef.current = [];
        worldNpcsRef.current = [];
        compoundWallsRef.current = [];
        animalsRef.current = [];
        enemiesRef.current = [];
        dropsRef.current = [];
        rescueBoatsRef.current = [];

        const cb = roomCallbacksRef.current;
        cb?.ensureChunksAround(0, 0);
        cb?.ensureChunksAround(prevPx, prevPy);

        const starterIsl = islandsRef.current.find((i) => i.id === 'isl_1_0');
        const starterNpc = getStarterBargeWorldNpc(starterIsl, seed);
        const starterIdx = worldNpcsRef.current.findIndex((x) => x.id === starterNpc.id);
        if (starterIdx >= 0) worldNpcsRef.current[starterIdx] = starterNpc;
        else worldNpcsRef.current.push(starterNpc);

        for (const specId of stateRef.current.unlockedSpecialIslands || []) {
          const specIsl = createSpecialStoryIsland(specId, 0, 0, islandsRef.current);
          if (specIsl) {
            islandsRef.current.push(specIsl);
            roomTeamAgentRef.current.reconcileNewlyLoadedIsland(
              specIsl,
              stateRef.current,
              client.getWorldEntityDeltas()
            );
            compoundWallsRef.current.push(...buildIslandCompoundWalls(specIsl));
            const specNpcs = generateIslandWorldNpcs(specIsl, 0, 0, seed);
            for (const wn of specNpcs) {
              if (!worldNpcsRef.current.some((x) => x.id === wn.id)) {
                worldNpcsRef.current.push(wn);
              }
            }
          }
        }

        const existingDeltas = client.getWorldEntityDeltas();
        if (existingDeltas.length > 0) {
          roomTeamAgentRef.current.applyWorldEntityDeltas(
            islandsRef.current,
            existingDeltas,
            stateRef.current,
            { forceReapply: true }
          );
        }

        playerRef.current.x = prevPx;
        playerRef.current.y = prevPy;
        playerRef.current.onRaft = prevOnRaft;
        playerRef.current.onIsland = prevOnIsland;
        playerRef.current.swimming = prevSwimming;
        playerRef.current.piloting = prevPiloting;
        raftRef.current.x = prevRx;
        raftRef.current.y = prevRy;
        lastRoomEnemySyncCheckAtRef.current = 0;

        if (pendingJoin) {
          pendingRoomJoinTransitionRef.current = null;
          cb?.advanceLoadingTransition?.(
            pendingJoin.seq,
            'finalizing',
            94,
            'Sincronizando posición y clima de sala...'
          );
          void waitDoubleAnimationFrame().then(() => {
            roomCallbacksRef.current?.finishLoadingTransition?.(pendingJoin.seq);
          });
        }
      },
      onRoomWorldClock: (clock) => {
        roomCallbacksRef.current?.applyRoomWorldClock?.(clock);
      },
      onRoomEnemiesSync: (records) => {
        const cb = roomCallbacksRef.current;
        if (!cb) return;
        const spawnFromRecord = (rec: RoomEnemySyncRecord): EnemyEntity | null => {
          let matchedIsl: IslandEntity | undefined;
          if (typeof rec.homeX === 'number' && typeof rec.homeY === 'number') {
            matchedIsl = islandsRef.current.find(
              (isl) =>
                Math.abs(isl.x - rec.homeX!) <= isl.radius + 80 &&
                Math.abs(isl.y - rec.homeY!) <= isl.radius + 80
            );
          }
          const created = cb.spawnEnemyNear(
            rec.kind,
            rec.x,
            rec.y,
            undefined,
            rec.rankMult || 1,
            {
              homeX: rec.homeX,
              homeY: rec.homeY,
              homeIslandId: matchedIsl?.id,
              dnaBiome: matchedIsl?.biome,
              territoryRadius: rec.territoryRadius,
              noTerritory: rec.homeX === undefined,
              syncId: rec.syncId,
              forceLocal: true,
              skipPush: true,
            }
          );
          if (created) {
            created.maxHp = Math.max(1, rec.maxHp);
            created.dmg = Math.max(0, rec.dmg);
            created.speed = Math.max(10, rec.speed);
            created.fameReward = Math.max(0, rec.fameReward);
          }
          return created;
        };
        roomEnemiesCoordRef.current.reconcileServerEnemies(
          enemiesRef.current,
          records,
          spawnFromRecord
        );
      },
      onRoomEnemyDelta: (delta) => {
        const res = roomEnemiesCoordRef.current.applyEnemyDelta(enemiesRef.current, delta);
        if (res.respawned && delta.syncId.startsWith('isl_') && delta.syncId.includes(':')) {
          const colonIdx = delta.syncId.indexOf(':');
          const islId = delta.syncId.slice(0, colonIdx);
          const slot = delta.syncId.slice(colonIdx + 1);
          const isl = islandsRef.current.find((x) => x.id === islId);
          if (isl && !enemiesRef.current.some((e) => e.syncId === delta.syncId)) {
            const myId =
              multiplayerClientRef.current?.getLocalPlayerId() || stateRef.current.playerProfile.id;
            const spawnX = typeof delta.x === 'number' ? delta.x : isl.x;
            const spawnY = typeof delta.y === 'number' ? delta.y : isl.y;
            if (isLocalRandomSpawnOwner(spawnX, spawnY, myId, client.getSnapshot().players)) {
              let kind: EnemyKind | null = null;
              let rankMult = 1;
              if (slot === 'zombie_0') kind = 'zombie_walker';
              else if (slot === 'zombie_1') kind = 'zombie_spitter';
              else if (slot === 'zombie_2') kind = 'zombie_brute';
              else if (slot === 'hacker_0') kind = 'hacker_jammer';
              else if (slot === 'hacker_1') kind = 'hacker_siphoner';
              else if (slot === 'pirate_boss') {
                kind = 'bandit_boss';
                rankMult = isl.pirateRank ? getPirateRankInfo(isl.pirateRank).statMult : 1;
              } else if (slot === 'pirate_isl_0') kind = 'bandit_grunt';
              else if (slot === 'pirate_isl_1') kind = 'bandit_gunner';
              else if (slot.startsWith('pirate_')) {
                const g = Number(slot.slice('pirate_'.length)) || 0;
                kind = g % 3 === 1 ? 'bandit_gunner' : g % 3 === 2 ? 'bandit_thief' : 'bandit_grunt';
                rankMult = isl.pirateRank ? getPirateRankInfo(isl.pirateRank).statMult : 1;
              } else if (slot === 'abisal_0') {
                kind = isl.biome === 'abisal' ? 'abysmal_knight' : 'bandit_gunner';
                rankMult = 1.05;
              } else if (slot === 'abisal_1') {
                kind = isl.biome === 'abisal' ? 'abysmal_siren' : 'bandit_grunt';
                rankMult = 1.05;
              } else if (slot === 'mhq_0') kind = 'marine_vice_admiral';
              else if (slot === 'mhq_1' || slot === 'mcp_0') kind = 'marine_captain';
              else if (slot === 'mhq_2' || slot === 'mcp_1') kind = 'marine_patrol';
              else if (slot.startsWith('imon_') && isl.faunaIdentity && isl.faunaIdentity.monsterPool.length > 0) {
                const mIdx = Number(slot.slice('imon_'.length)) || 0;
                kind = isl.faunaIdentity.monsterPool[mIdx % isl.faunaIdentity.monsterPool.length];
                rankMult = isl.dangerous ? 1.08 : 1;
              }

              if (kind) {
                roomCallbacksRef.current?.spawnEnemyNear(kind, spawnX, spawnY, undefined, rankMult, {
                  homeX: isl.x,
                  homeY: isl.y,
                  homeIslandId: isl.id,
                  dnaBiome: isl.biome,
                  territoryRadius: Math.max(290, isl.radius * 0.84),
                  syncId: delta.syncId,
                });
              }
            }
          }
          return;
        }
        if (res.killedRemotely && res.removedEnemy) {
          const dead = res.removedEnemy;
          const cb = roomCallbacksRef.current;
          cb?.pushPop(dead.x, dead.y - 20, '💀 Derrotado', '#fbbf24');
          const pl = playerRef.current;
          if (Math.hypot(dead.x - pl.x, dead.y - pl.y) <= 950) {
            cb?.advanceMissionGoal(['kill'], 1, dead.x, dead.y, dead.storyMissionId);
            const assistXp = Math.max(6, Math.round((dead.fameReward || 18) * 0.45));
            cb?.grantXpAndFame(assistXp, Math.round(assistXp * 0.6));
          }
        }
      },
      onRoomEnemiesPos: (updates) => {
        roomEnemiesCoordRef.current.applyPositionUpdates(
          updates,
          multiplayerClientRef.current?.getLocalPlayerId() || stateRef.current.playerProfile.id
        );
      },
      onRoomAnimalsSync: (records) => {
        roomWorldSyncRef.current.reconcileServerAnimals(
          animalsRef.current,
          records,
          () => eid++
        );
      },
      onRoomAnimalDelta: (delta) => {
        const res = roomWorldSyncRef.current.applyAnimalDelta(animalsRef.current, delta);
        if (res.respawned && delta.islandId) {
          const isl = islandsRef.current.find((x) => x.id === delta.islandId);
          if (isl && !animalsRef.current.some((a) => a.syncId === delta.syncId)) {
            const [cxStr, cyStr] = isl.chunkKey.split(',');
            const cx = Number(cxStr);
            const cy = Number(cyStr);
            if (Number.isFinite(cx) && Number.isFinite(cy)) {
              const regen = generateChunkIsland(cx, cy, () => eid++, activeWorldSeedRef.current);
              const matched = regen?.animals.find((a) => a.syncId === delta.syncId);
              if (matched && regen) {
                matched.x =
                  typeof delta.x === 'number' ? delta.x : isl.x + (matched.x - regen.island.x);
                matched.y =
                  typeof delta.y === 'number' ? delta.y : isl.y + (matched.y - regen.island.y);
                animalsRef.current.push(matched);
                roomWorldSyncRef.current.markAnimalsConfirmed([delta.syncId]);
                const myId =
                  multiplayerClientRef.current?.getLocalPlayerId() ||
                  stateRef.current.playerProfile.id;
                if (isLocalRandomSpawnOwner(matched.x, matched.y, myId, client.getSnapshot().players)) {
                  client.syncRoomAnimals([buildAnimalSyncSnapshot(matched, myId)]);
                }
              }
            }
          }
          return;
        }
        const myId =
          multiplayerClientRef.current?.getLocalPlayerId() || stateRef.current.playerProfile.id;
        if (res.killedRemotely && res.removedAnimal) {
          const deadAn = res.removedAnimal;
          const cb = roomCallbacksRef.current;
          if (delta.capturedBy) {
            const hadPending = pendingAnimalCaptureIdsRef.current.delete(delta.syncId);
            if (delta.winnerId === myId || delta.capturedBy === myId) {
              cb?.finalizeCapturedAnimal(deadAn);
            } else {
              cb?.pushPop(deadAn.x, deadAn.y - 18, '🐾 Capturado', '#4ade80');
              if (hadPending) cb?.showToast('⚠️ Otro capitán capturó ese animal primero');
            }
          } else if (delta.winnerId === myId) {
            cb?.awardDefeatedAnimalLoot(deadAn);
          } else {
            cb?.pushPop(deadAn.x, deadAn.y - 18, '🐾 Cazado', '#fca5a5');
          }
        } else if (delta.capturedBy) {
          pendingAnimalCaptureIdsRef.current.delete(delta.syncId);
        }
      },
      onRoomAnimalsPos: (updates) => {
        roomWorldSyncRef.current.applyAnimalPositionUpdates(
          updates,
          multiplayerClientRef.current?.getLocalPlayerId() || stateRef.current.playerProfile.id
        );
      },
      onRoomBotLeaderChange: (info) => {
        if (info.bots && info.bots.length > 0) {
          worldBotShipsRef.current.applyRemoteBotSync(
            info.bots,
            false,
            stateRef.current,
            roomWorldSyncRef.current,
            true
          );
        }
        if (info.isLeader) {
          if (worldBotShipsRef.current.getShips().length === 0) {
            worldBotShipsRef.current.syncFromDirector(
              stateRef.current,
              playerRef.current.x,
              playerRef.current.y,
              islandsRef.current
            );
          }
          const recs = worldBotShipsRef.current.getSyncRecords();
          if (recs.length > 0) {
            client.syncRoomBots(recs, true);
          }
        }
      },
      onRoomBotsSync: (bots, leaderId) => {
        const myId =
          multiplayerClientRef.current?.getLocalPlayerId() || stateRef.current.playerProfile.id;
        const isBotLeader = leaderId
          ? leaderId === myId
          : multiplayerClientRef.current?.isRoomBotLeader() !== false;
        worldBotShipsRef.current.applyRemoteBotSync(
          bots,
          isBotLeader,
          stateRef.current,
          roomWorldSyncRef.current
        );
      },
      onRoomBotHit: (hit) => {
        const hitShip = worldBotShipsRef.current.applyRemoteBotHit(hit, roomWorldSyncRef.current);
        if (hitShip && typeof hit.x === 'number' && typeof hit.y === 'number') {
          roomCallbacksRef.current?.pushPop(
            hit.x,
            hit.y - 22,
            `-${hit.dmg}`,
            hit.sunk ? '#fbbf24' : '#fde047'
          );
        }
      },
      onRoomAgentNetwork: (company) => {
        agentCompanyRef.current.setLocalIdentity(
          stateRef.current.playerProfile.id,
          stateRef.current.playerProfile.name
        );
        agentCompanyRef.current.applyRoomCompanyNetwork(company);
        setAgentCompanyUi({ ...agentCompanyRef.current.getCompanyState() });
        setAgentCacheStatsUi(agentCompanyRef.current.getCacheStats());
      },
      onRoomAgentCacheShare: (entries) => {
        agentCompanyRef.current.ingestRemoteEntries(entries);
        setAgentCompanyUi({ ...agentCompanyRef.current.getCompanyState() });
        setAgentCacheStatsUi(agentCompanyRef.current.getCacheStats());
      },
      onVoicePeersSync: (peers) => {
        voiceManager.handleVoicePeersSync(peers);
      },
      onVoiceState: (info) => {
        voiceManager.handleRemoteVoiceState(info);
      },
      onVoiceSignal: (info) => {
        void voiceManager.handleVoiceSignal(info);
      },
      onVoiceAudio: (packet) => {
        voiceManager.handleVoiceAudio(packet);
      },
      onFallbackToSolo: (reason) => {
        const pendingFallback = pendingRoomJoinTransitionRef.current;
        if (pendingFallback) {
          pendingRoomJoinTransitionRef.current = null;
          roomCallbacksRef.current?.finishLoadingTransition?.(pendingFallback.seq);
        }
        voiceManager.handleRoomDisconnected();
        activeWorldSeedRef.current = 0;
        syncedRoomClockIdRef.current = null;
        roomEnemiesCoordRef.current.reset();
        roomWorldSyncRef.current.reset();
        pendingAnimalCaptureIdsRef.current.clear();
        agentCompanyRef.current.resetForRoom(null);
        setAgentCompanyUi({ ...agentCompanyRef.current.getCompanyState() });
        setAgentCacheStatsUi(agentCompanyRef.current.getCacheStats());
        const cb = roomCallbacksRef.current;
        cb?.switchActiveSaveContext(null);
        cb?.showToast(`🔄 ${reason} — Volviste a Un Jugador sin perder progreso`);
      },
    });
    multiplayerClientRef.current = client;
    return () => {
      voiceManager.destroy();
      proximityVoiceRef.current = null;
      client.destroy();
      multiplayerClientRef.current = null;
    };
  }, []);

  useEffect(() => {
    proximityVoiceRef.current?.handleVisibilityOrPause(mode === 'PAUSED');
  }, [mode]);

  // Bartolomé Acuña Impenetrable Barrier when opening panels in live gameplay (with anti-abuse lockout/cooldown)
  useEffect(() => {
    const pushRoomBarrierSync = (activeFlag: boolean) => {
      const sCurr = stateRef.current;
      const plCurr = playerRef.current;
      const rCurr = raftRef.current;
      const activeTitle = sCurr.activeTitleId ? TITLE_MAP[sCurr.activeTitleId]?.name || '' : '';
      multiplayerClientRef.current?.sendPlayerState(
        {
          id: sCurr.playerProfile.id,
          name: sCurr.playerProfile.name || 'Lufro D. Marea',
          country: sCurr.playerProfile.country || 'CO',
          clanId: sCurr.clan.founded ? sCurr.clan.roomClanId || '' : '',
          clanTag: sCurr.clan.founded ? sCurr.clan.tag : '',
          titleName: activeTitle,
          shipClass: getShipClassName(rCurr.level),
          level: sCurr.level,
          bounty: sCurr.bounty,
          x: plCurr.x,
          y: plCurr.y,
          angle: plCurr.angle,
          raftX: rCurr.x,
          raftY: rCurr.y,
          raftLevel: rCurr.level,
          raftAngle: rCurr.angle,
          onRaft: plCurr.onRaft,
          swimming: plCurr.swimming,
          piloting: plCurr.piloting,
          donorSkin: Boolean(sCurr.donorUnlocked && sCurr.donorSkinEnabled),
          hpPct: Math.round((sCurr.hp / Math.max(1, sCurr.maxHp)) * 100),
          barrierActive: activeFlag,
        },
        true
      );
    };

    if (mode !== 'PLAYING' || introRef.current.active) {
      if (barrierActiveRef.current) {
        barrierActiveRef.current = false;
        setBarrierActive(false);
        pushRoomBarrierSync(false);
      }
      prevUiOverlayOpenRef.current = uiOverlayOpen;
      prevDialogueOverlayActiveRef.current = dialogueOverlayActive;
      return;
    }

    const wasOpen = prevUiOverlayOpenRef.current;
    const wasDialogueOpen = prevDialogueOverlayActiveRef.current;
    prevUiOverlayOpenRef.current = uiOverlayOpen;
    prevDialogueOverlayActiveRef.current = dialogueOverlayActive;

    const dialogueJustStarted = dialogueOverlayActive && !wasDialogueOpen;

    if ((uiOverlayOpen && !wasOpen) || (dialogueJustStarted && !barrierActiveRef.current)) {
      const nowMs = Date.now();
      const outsideSafeOrInCombat =
        !isPointInSanctuaryOrSafeZone(playerRef.current.x, playerRef.current.y) ||
        nowMs - lastCombatDamageAtRef.current < 8000 ||
        enemiesRef.current.some(
          (en) => en.hp > 0 && Math.hypot(en.x - playerRef.current.x, en.y - playerRef.current.y) < 420
        );
      const bypassLockout = dialogueOverlayActive && outsideSafeOrInCombat;

      if (!bypassLockout && nowMs - lastCombatDamageAtRef.current < 3000) {
        if (inMultiplayerRoom && nowMs - lastBarrierToastAtRef.current > 4000) {
          lastBarrierToastAtRef.current = nowMs;
          showToast('🤞 Bartolomé Acuña: «¡Aguanta 3s tras recibir golpe para levantar la barrera!»');
        }
        return;
      }
      if (!bypassLockout && nowMs < barrierCooldownUntilRef.current) {
        const waitSec = Math.max(1, Math.ceil((barrierCooldownUntilRef.current - nowMs) / 1000));
        if (inMultiplayerRoom && nowMs - lastBarrierToastAtRef.current > 4000) {
          lastBarrierToastAtRef.current = nowMs;
          showToast(`⏳ Barrera de Bartolomé enfriándose (${waitSec}s)`);
        }
        return;
      }

      barrierActiveRef.current = true;
      setBarrierActive(true);
      sfx.pickup(stateRef.current.sound);
      pushRoomBarrierSync(true);

      if (bypassLockout || nowMs - lastBarrierToastAtRef.current > 10000) {
        lastBarrierToastAtRef.current = nowMs;
        const capName = stateRef.current.playerProfile.name || 'Lufro-sempai';
        const lines = [
          `🤞 Bartolomé Acuña: «¡Bari-Bari! ¡Nadie toca a ${capName}-sempai mientras escucha a su tripulación!»`,
          `🤞 Bartolomé Acuña: «¡Barrera desplegada! Revisa tranquilo, ¡soy tu fan #1!»`,
          `🤞 Bartolomé Acuña: «¡Mi barrera es irrompible, sempai! Nada interrumpirá el aviso.»`,
          `🤞 Bartolomé Acuña: «¡Que ni una bala ni un Rey del Mar te moleste ahora!»`,
        ];
        const line = lines[Math.floor(Math.random() * lines.length)];
        showToast(line);
        pushComic(
          'Bartolomé Acuña',
          '¡Aquí estoy, sempai! ¡Bari-Bari no Mi cubriéndote las espaldas!',
          playerRef.current.x,
          playerRef.current.y - 28,
          '#34d399'
        );
      }
    } else if (!uiOverlayOpen && wasOpen) {
      if (barrierActiveRef.current) {
        barrierActiveRef.current = false;
        setBarrierActive(false);
        barrierCooldownUntilRef.current = Date.now() + 5000;
        pushRoomBarrierSync(false);
      }
    }
  }, [dialogueOverlayActive, inMultiplayerRoom, isPointInSanctuaryOrSafeZone, mode, pushComic, showToast, uiOverlayOpen]);

  // Main 60FPS Simulation Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const frameStartMs = performance.now();
      const rafIntervalMs = Math.min(100, Math.max(1, now - lastTs));
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const dt = isGamePausedRef.current ? 0 : rawDt;
      if (dt > 0) simTickCounterRef.current += 1;
      const simTick = simTickCounterRef.current;
      const adaptiveProfile = perfTrackerRef.current.getEffectiveProfile(hybridTurboModeRef.current);
      adaptiveProfileRef.current = adaptiveProfile;
      const lowOverheadActive =
        hybridTurboModeRef.current ||
        hybridProfileNameRef.current === 'tier1_integrated_local' ||
        adaptiveProfile.level >= 2;

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const { width, height } = sizeRef.current;
      const t = timersRef.current;
      const s = stateRef.current;
      const pl = playerRef.current;
      const raft = raftRef.current;
      const inDangerousWater = isDangerousOceanAt(pl.x, pl.y);
      const isRoomConnectedFrame = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
      const frameRemotePlayers = isRoomConnectedFrame
        ? multiplayerClientRef.current!.getRemotePlayersForRender(dt)
        : EMPTY_REMOTE_PLAYERS;
      const frameClaimedIslands = isRoomConnectedFrame
        ? multiplayerClientRef.current!.getClaimedIslands()
        : EMPTY_CLAIMED_ISLANDS;
      const frameSharedEvents = isRoomConnectedFrame
        ? multiplayerClientRef.current!.getSharedEventsForRender()
        : EMPTY_SHARED_EVENTS;

      if (!isGamePausedRef.current && activeInstanceRef.current) {
        const activeInst = activeInstanceRef.current;
        const isRoomClockSync = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
        t.world += dt;
        s.elapsedSeconds += dt;
        if (isRoomClockSync) {
          t.dayClock = (t.dayClock + dt) % DAY_CYCLE_SECONDS;
        } else {
          t.dayClock += dt;
          if (t.dayClock >= DAY_CYCLE_SECONDS) {
            t.dayClock -= DAY_CYCLE_SECONDS;
            const nextDay = Math.max(
              s.dayCount + 1,
              Math.floor(s.elapsedSeconds / DAY_CYCLE_SECONDS) + 1
            );
            advanceWorldDayEffects(nextDay, undefined, false);
          }
        }
        t.shake = Math.max(0, t.shake - dt * 2.8);
        pl.cd = Math.max(0, pl.cd - dt);
        pl.atkT = Math.max(0, pl.atkT - dt);
        pl.dashT = Math.max(0, pl.dashT - dt);
        pl.invT = Math.max(0, pl.invT - dt);

        const gpInst = gamepadPollRef.current();
        if (gpInst.connected) {
          if (gpInst.pausePressed) setMode((p) => (p === 'PLAYING' ? 'PAUSED' : 'PLAYING'));
          if (gpInst.drawerPressed) setDrawerOpen((p) => !p);
          if (!uiOverlayOpenRef.current && gpInst.interactPressed) {
            handleInteract();
          }
        }

        let ix = uiOverlayOpenRef.current ? 0 : joyInputRef.current.x;
        let iy = uiOverlayOpenRef.current ? 0 : joyInputRef.current.y;
        if (!uiOverlayOpenRef.current) {
          if (gpInst.connected && gpInst.moveX * gpInst.moveX + gpInst.moveY * gpInst.moveY > 0.01) {
            ix += gpInst.moveX;
            iy += gpInst.moveY;
          }
          if (keyInputRef.current.left) ix -= 1;
          if (keyInputRef.current.right) ix += 1;
          if (keyInputRef.current.up) iy -= 1;
          if (keyInputRef.current.down) iy += 1;
        }
        const magSq = ix * ix + iy * iy;
        if (magSq > 1) {
          const mag = Math.sqrt(magSq);
          ix /= mag;
          iy /= mag;
        }

        const perfInst = computeVitalPerformanceModifiers(s);
        const walkSpd = (pl.speed || 175) * perfInst.speedMult;
        pl.vx = ix * walkSpd;
        pl.vy = iy * walkSpd;
        const resolved = resolveInstanceCollisions(
          pl.x + pl.vx * dt,
          pl.y + pl.vy * dt,
          13,
          activeInst
        );
        pl.x = resolved.x;
        pl.y = resolved.y;
        pl.onIsland = true;
        pl.onRaft = false;
        pl.swimming = false;
        pl.piloting = false;
        if (magSq > 0.01) {
          pl.angle = Math.atan2(iy, ix);
          pl.gaitPhase += dt * 11;
        }

        const camLerp = Math.min(1, dt * 8.5);
        camRef.current.x += (pl.x - camRef.current.x) * camLerp;
        camRef.current.y += (pl.y - camRef.current.y) * camLerp;
        camZoomRef.current += (1.08 - camZoomRef.current) * Math.min(1, dt * 5);

        stepInstanceNpcs(activeInst, dt);

        for (let i = popsRef.current.length - 1; i >= 0; i--) {
          popsRef.current[i].y -= 24 * dt;
          popsRef.current[i].life -= dt * 1.1;
          if (popsRef.current[i].life <= 0) popsRef.current.splice(i, 1);
        }
        for (let i = comicsRef.current.length - 1; i >= 0; i--) {
          comicsRef.current[i].life -= dt;
          if (comicsRef.current[i].life <= 0) comicsRef.current.splice(i, 1);
        }

        t.uiSync += dt;
        if (t.uiSync >= 0.14 || uiDirtyRef.current) {
          t.uiSync = 0;
          uiDirtyRef.current = false;
          setNearbyVillage((prev) => (prev ? null : prev));
          setNearbyEnterableVillage((prev) => (prev ? null : prev));
          setNearbyAnimal((prev) => (prev ? null : prev));
          setNearbyWorldNpc((prev) => (prev ? null : prev));
          setDangerousWater((prev) => (prev ? false : prev));
          const instTitle = `🚪 ${activeInst.title}`;
          setLocationLabel((prev) => (prev === instTitle ? prev : instTitle));
          const instInteract = findNearestInstanceInteractTarget(pl.x, pl.y, activeInst);
          setInteractHint((prev) =>
            prev.label === instInteract.label && prev.active === instInteract.active
              ? prev
              : { label: instInteract.label, active: instInteract.active }
          );
          if (isRoomConnectedFrame) {
            proximityVoiceRef.current?.syncRemotePlayers(
              { x: pl.x, y: pl.y, onSea: false },
              frameRemotePlayers
            );
          }
          syncUi();
        }

        t.save += dt;
        if (t.save >= 4) {
          t.save = 0;
          saveState(s);
          setHasSave((prev) => (prev ? prev : true));
        }
        t.leaderboardSync += dt;
        if (t.leaderboardSync >= 28) {
          t.leaderboardSync = 0;
          syncLeaderboard(false);
        }
      } else if (!isGamePausedRef.current && introRef.current.active) {
        const ic = introRef.current;
        ic.elapsed += dt;
        ic.phaseElapsed += dt;
        t.world += dt;

        for (let i = splashesRef.current.length - 1; i >= 0; i--) {
          splashesRef.current[i].life -= dt;
          if (splashesRef.current[i].life <= 0) splashesRef.current.splice(i, 1);
        }
        for (let i = comicsRef.current.length - 1; i >= 0; i--) {
          comicsRef.current[i].life -= dt;
          if (comicsRef.current[i].life <= 0) comicsRef.current.splice(i, 1);
        }
        stepComicPaceQueue(
          comicPaceRef.current,
          comicsRef.current,
          performance.now(),
          () => eid++
        );

        if (ic.phase === 'adrift') {
          pl.swimming = true;
          pl.onRaft = false;
          pl.vx = 0;
          pl.vy = 0;
          pl.gaitPhase += dt * 3.8;
          pl.angle = -0.4 + Math.sin(t.world * 1.4) * 0.45;
          camRef.current.x += (pl.x - camRef.current.x) * Math.min(1, dt * 4);
          camRef.current.y += (pl.y - camRef.current.y) * Math.min(1, dt * 4);
        } else if (ic.phase === 'spot_raft') {
          pl.vx = 0;
          pl.vy = 0;
          pl.angle = Math.atan2(raft.y - pl.y, raft.x - pl.x);
          pl.gaitPhase += dt * 3;
          const midX = (pl.x + raft.x) * 0.45;
          const midY = (pl.y + raft.y) * 0.45;
          camRef.current.x += (midX - camRef.current.x) * Math.min(1, dt * 3);
          camRef.current.y += (midY - camRef.current.y) * Math.min(1, dt * 3);

          if (!introCueRef.current.spotBubble && ic.phaseElapsed >= 0.35) {
            introCueRef.current.spotBubble = true;
            pushComic(
              s.playerProfile.name,
              '¡Una balsa! ¡Alguien sobrevivió! ¡Tengo que nadar hacia ella!',
              pl.x,
              pl.y - 14,
              '#fde047'
            );
            sfx.pickup(s.sound);
          }
        } else if (ic.phase === 'swim_to_raft') {
          const targetX = raft.x - 16;
          const targetY = raft.y + 8;
          const dxR = targetX - pl.x;
          const dyR = targetY - pl.y;
          const distRSq = dxR * dxR + dyR * dyR;
          pl.angle = Math.atan2(dyR, dxR);
          const swimSpd = 88;
          if (distRSq > 64) {
            const distR = Math.sqrt(distRSq) || 1;
            pl.vx = (dxR / distR) * swimSpd;
            pl.vy = (dyR / distR) * swimSpd;
            pl.x += pl.vx * dt;
            pl.y += pl.vy * dt;
            pl.gaitPhase += dt * 14;
            introCueRef.current.swimSplashT -= dt;
            if (introCueRef.current.swimSplashT <= 0) {
              introCueRef.current.swimSplashT = 0.28;
              splashesRef.current.push({
                x: pl.x,
                y: pl.y,
                life: 0.45,
                maxLife: 0.45,
                maxRadius: 22,
              });
            }
          }
          camRef.current.x += (pl.x - camRef.current.x) * Math.min(1, dt * 5);
          camRef.current.y += (pl.y - camRef.current.y) * Math.min(1, dt * 5);

          if (distRSq <= 196 || ic.phaseElapsed >= 4.0) {
            pl.x = targetX;
            pl.y = targetY;
            pl.vx = 0;
            pl.vy = 0;
            pl.swimming = false;
            pl.onRaft = true;
            pl.angle = 0;
            sfx.dash(s.sound);
            splashesRef.current.push({
              x: pl.x,
              y: pl.y,
              life: 0.55,
              maxLife: 0.55,
              maxRadius: 30,
            });
            ic.phase = 'meet_vega';
            ic.phaseElapsed = 0;
            ic.captionTitle = 'Acontecimientos de la Historia · Vega';
            ic.captionText =
              '«¡Agarra mi mano, capitán! El Gran Archipiélago guarda el Tesoro del Horizonte, pero piratas y el Gobierno Mundial vigilan cada isla.»';
            setIntroUi({ ...ic });
            if (!introCueRef.current.vegaLine1) {
              introCueRef.current.vegaLine1 = true;
              pushComic(
                'Vega',
                '¡Bienvenido a bordo! Soy Vega, tu navegante. Reclutaremos una tripulación fiel e iremos por la cima del mar.',
                raft.x,
                raft.y - 16,
                '#38bdf8'
              );
            }
          }
        } else if (ic.phase === 'meet_vega') {
          camRef.current.x += (raft.x - camRef.current.x) * Math.min(1, dt * 5);
          camRef.current.y += (raft.y - camRef.current.y) * Math.min(1, dt * 5);

          if (!introCueRef.current.vegaLine1 && ic.phaseElapsed >= 0.2) {
            introCueRef.current.vegaLine1 = true;
            pushComic(
              'Vega',
              '¡Bienvenido a bordo! Soy Vega, tu navegante. Reclutaremos una tripulación fiel e iremos por la cima del mar.',
              raft.x,
              raft.y - 16,
              '#38bdf8'
            );
          }
        }
        camZoomRef.current += (1 - camZoomRef.current) * Math.min(1, rawDt * 4.5);
      } else if (!isGamePausedRef.current) {
        const isRoomClockSync = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
        t.world += dt;
        s.elapsedSeconds += dt;
        if (isRoomClockSync) {
          t.dayClock = (t.dayClock + dt) % DAY_CYCLE_SECONDS;
        } else {
          t.dayClock += dt;
          if (t.dayClock >= DAY_CYCLE_SECONDS) {
            t.dayClock -= DAY_CYCLE_SECONDS;
            const nextDay = Math.max(
              s.dayCount + 1,
              Math.floor(s.elapsedSeconds / DAY_CYCLE_SECONDS) + 1
            );
            advanceWorldDayEffects(nextDay, undefined, false);
          }
        }
        if (s.elapsedSeconds >= 180 && !t.calmNotified) {
          t.calmNotified = true;
          showToast('¡Fin de Aguas Tranquilas! Cuidado en ☣️ Aguas Peligrosas');
          sfx.warHorn(s.sound);
        }

        if (s.stealthTimer > 0) {
          s.stealthTimer = Math.max(0, s.stealthTimer - dt);
        }
        t.shake = Math.max(0, t.shake - dt * 2.8);

        // Dynamic 6-state Weather Cycle (authoritative server clock while in a room)
        if (!isRoomClockSync) {
          t.weather -= dt;
          if (t.weather <= 0) {
            t.weather = 34 + Math.random() * 24;
            const options: WeatherType[] = [
              'despejado',
              'brisa',
              'lluvia',
              'tormenta',
              'niebla',
              'oleaje',
            ];
            const nextW = options[Math.floor(Math.random() * options.length)];
            weatherRef.current = nextW;
            setWeather(nextW);
            showToast(`Clima: ${nextW.toUpperCase()}`);
          }
        } else {
          t.weather = Math.max(1, t.weather - dt);
        }
        if (weatherRef.current === 'tormenta') {
          t.lightningCd -= dt;
          if (t.lightningCd <= 0) {
            t.lightningCd = 5 + Math.random() * 9;
            t.lightning = 0.45;
            sfx.explosion(s.sound);
          }
        }
        t.lightning = Math.max(0, t.lightning - dt * 1.4);

        // Nano-repair Tech Module & Warship Purifier hull repair
        const hullRepairRate =
          (s.craftedTech.includes('tech_nanorep') ? 2.5 : 0) +
          (hasWarshipPassive(s, 'wp_anti_radiacion') ? 1.0 : 0);
        if (hullRepairRate > 0 && s.raft.hp < s.raft.maxHp) {
          s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp + hullRepairRate * dt);
          if (s.raft.hp >= 25 && s.raft.damagedMode) {
            s.raft.damagedMode = false;
            raft.damagedMode = false;
          }
          raft.hp = s.raft.hp;
        }

        // Timers for hangover, EMP jamming, nuclear radiation, Devil Fruit curse, Haki & Ancient Weapon
        if ((s.hangoverTimer || 0) > 0) {
          s.hangoverTimer = Math.max(0, (s.hangoverTimer || 0) - dt);
        }
        if ((s.devilFruitCurseTimer || 0) > 0) {
          s.devilFruitCurseTimer = Math.max(0, (s.devilFruitCurseTimer || 0) - dt);
        }
        if (s.haki && (s.haki.conquerorCd || 0) > 0) {
          s.haki.conquerorCd = Math.max(0, s.haki.conquerorCd - dt);
        }
        if ((s.ancientWeaponCd || 0) > 0) {
          s.ancientWeaponCd = Math.max(0, (s.ancientWeaponCd || 0) - dt);
        }
        if ((s.jammedTimer || 0) > 0) {
          s.jammedTimer = s.shipRadioBuilt ? 0 : Math.max(0, (s.jammedTimer || 0) - dt);
        }
        let nearReactor = false;
        for (let si = 0; si < s.islandStructures.length; si++) {
          const st = s.islandStructures[si];
          if (st.kind !== 'nuclear_reactor') continue;
          const rdx = st.x - pl.x;
          const rdy = st.y - pl.y;
          if (rdx * rdx + rdy * rdy < 62500) {
            nearReactor = true;
            break;
          }
        }
        const radResist =
          (s.radiationSuitCrafted ? 0.9 : 0) +
          (hasWarshipPassive(s, 'wp_anti_radiacion') ? 0.45 : 0);
        if (nearReactor && radResist < 0.85) {
          s.radiationExposure = Math.min(100, (s.radiationExposure || 0) + dt * 5.2 * (1 - radResist));
        } else if ((s.radiationExposure || 0) > 0) {
          const decay = s.radiationSuitCrafted ? 4.2 : 1.5;
          s.radiationExposure = Math.max(0, (s.radiationExposure || 0) - dt * decay);
        }
        if ((s.radiationExposure || 0) >= 70 && !s.radiationSuitCrafted && !barrierActiveRef.current) {
          s.hp = Math.max(0, s.hp - dt * 1.4);
          if (s.hp <= 0) {
            triggerPlayerDeath('radiation');
          }
        }
        for (const child of s.family.children) {
          if (!child.activeMission) continue;
          child.activeMission.remainingSec -= dt;
          if (child.activeMission.remainingSec <= 0) {
            const mKind = child.activeMission.kind;
            const mTarget = child.activeMission.targetName;
            const childMult = child.stage === 'oficial' ? 1.35 : 1;
            const officerTag = child.stage === 'oficial' ? ' (Oficial)' : '';
            child.activeMission = null;
            if (mKind === 'explore') {
              const madGain = Math.round(4 * childMult);
              const criGain = child.stage === 'oficial' ? 2 : 1;
              s.resources.mad += madGain;
              s.resources.cri += criGain;
              grantXpAndFame(Math.round(45 * childMult), Math.round(55 * childMult));
              showToast(`🧭 ${child.name}${officerTag} regresó de explorar ${mTarget}: +${madGain} Mad · +${criGain} Cristal`);
            } else if (mKind === 'trade') {
              const oroGain = Math.round(6 * childMult);
              const vegGain = Math.round(3 * childMult);
              const aguGain = Math.round(3 * childMult);
              s.resources.oro += oroGain;
              s.resources.veg += vegGain;
              s.resources.agu += aguGain;
              grantXpAndFame(Math.round(35 * childMult), Math.round(45 * childMult));
              showToast(`⛵ ${child.name}${officerTag} completó comercio en ${mTarget}: +${oroGain} Oro · +${vegGain} Veg · +${aguGain} Agu`);
            } else {
              const oroGain = Math.round(6 * childMult);
              const hieGain = Math.round(3 * childMult);
              s.resources.oro += oroGain;
              s.resources.hie += hieGain;
              if (Math.random() < (child.stage === 'oficial' ? 0.12 : 0.05)) s.resources.frag_epico += 1;
              grantXpAndFame(Math.round(70 * childMult), Math.round(90 * childMult));
              showToast(`⚔️ ${child.name}${officerTag} volvió del saqueo a ${mTarget}: +${oroGain} Oro · +${hieGain} Hierro`);
            }
            sfx.pickup(s.sound);
          }
        }

        // Passive Farm Plots Growth & Auto-Harvest (boosted by island Farmers)
        const farmersByIsland = farmersByIslandScratchRef.current;
        if (farmersByIsland.size > 0) farmersByIsland.clear();
        if (s.farmPlots.length > 0 && s.islandUnits && s.islandUnits.length > 0) {
          for (let ui = 0; ui < s.islandUnits.length; ui++) {
            const u = s.islandUnits[ui];
            if (u.kind === 'farmer' && u.islandId) {
              farmersByIsland.set(u.islandId, (farmersByIsland.get(u.islandId) || 0) + 1);
            }
          }
        }
        for (const plot of s.farmPlots) {
          if (!plot.crop) continue;
          const cropDef = CROP_BY_ID.get(plot.crop);
          if (!cropDef) continue;
          const weatherMult = weatherRef.current === 'lluvia' ? 1.35 : 1;
          const waterMult = plot.watered ? 2.0 : 1;
          const farmerCount =
            plot.location === 'island' && plot.islandId && farmersByIsland
              ? farmersByIsland.get(plot.islandId) || 0
              : 0;
          const farmerMult = farmerCount > 0 ? 1 + Math.min(1.5, farmerCount * 0.65) : 1;
          plot.growth += (dt * 100 * waterMult * weatherMult * farmerMult) / cropDef.growSeconds;
          if (plot.growth >= 100) {
            plot.growth = 0;
            plot.watered = false;
            s.resources.veg += cropDef.yieldVeg;
            if (cropDef.yieldBonusKey && cropDef.yieldBonusAmount) {
              s.resources[cropDef.yieldBonusKey] += cropDef.yieldBonusAmount;
            }
            const popX = plot.location === 'raft' ? raft.x : plot.x;
            const popY = plot.location === 'raft' ? raft.y - 28 : plot.y - 18;
            pushPop(popX, popY, `+${cropDef.yieldVeg} Veg (${cropDef.name.split(' ')[0]})`, '#4ade80');
          }
        }

        // Passive Captive Animal Production
        for (const cap of s.captiveAnimals) {
          cap.prodTimer += dt;
          if (cap.prodTimer >= cap.prodInterval) {
            cap.prodTimer = 0;
            const info = ANIMAL_RANCH_INFO[cap.kind];
            const amt = info.yieldAmt + (cap.level - 1);
            s.resources[info.yieldKey] += amt;
            if (Math.random() < info.bonusOroChance) {
              s.resources.oro += 1;
            }
            const popX = cap.location === 'raft' ? raft.x : pl.x;
            const popY = cap.location === 'raft' ? raft.y + 24 : pl.y - 24;
            pushPop(popX, popY, `+${amt} ${info.yieldKey.toUpperCase()} (${cap.name.split(' ')[0]})`, '#fde047');
          }
        }

        pl.cd = Math.max(0, pl.cd - dt);
        pl.atkT = Math.max(0, pl.atkT - dt);
        pl.dashT = Math.max(0, pl.dashT - dt);
        pl.invT = Math.max(0, pl.invT - dt);

        ensureChunksAround(pl.x, pl.y);

        const gp = gamepadPollRef.current();
        if (gp.connected) {
          if (gp.pausePressed) setMode((p) => (p === 'PLAYING' ? 'PAUSED' : 'PLAYING'));
          if (gp.drawerPressed) setDrawerOpen((p) => !p);
          if (!uiOverlayOpenRef.current) {
            if (gp.dashPressed) doDash();
            if (gp.interactPressed) handleInteract();
            if (gp.helmPressed) togglePiloting();
            if (gp.nextSlotPressed || gp.prevSlotPressed) {
              const stepDir = gp.nextSlotPressed ? 1 : -1;
              s.equippedSlot = (s.equippedSlot + stepDir + s.hotbar.length) % s.hotbar.length;
              uiDirtyRef.current = true;
            }
          }
        }

        let ix = uiOverlayOpenRef.current ? 0 : joyInputRef.current.x;
        let iy = uiOverlayOpenRef.current ? 0 : joyInputRef.current.y;
        if (ix * ix + iy * iy > 0.0025) {
          pointerWorldRef.current.active = false;
        }
        if (!uiOverlayOpenRef.current) {
          if (gp.connected && gp.moveX * gp.moveX + gp.moveY * gp.moveY > 0.01) {
            ix += gp.moveX;
            iy += gp.moveY;
            pointerWorldRef.current.active = false;
          }
          if (keyInputRef.current.left) ix -= 1;
          if (keyInputRef.current.right) ix += 1;
          if (keyInputRef.current.up) iy -= 1;
          if (keyInputRef.current.down) iy += 1;
        }
        const magSq = ix * ix + iy * iy;
        if (magSq > 1) {
          const mag = Math.sqrt(magSq);
          ix /= mag;
          iy /= mag;
        }

        const halfRaft = getRaftHalfSize(raft.level);
        const relicStats = getRelicTotals(s);
        const perf = computeVitalPerformanceModifiers(s);
        const wasOnRaft = pl.onRaft;
        const wasSwimming = pl.swimming;

        const weatherSpdMult =
          weatherRef.current === 'brisa'
            ? 1.18
            : weatherRef.current === 'oleaje'
              ? 0.85
              : weatherRef.current === 'tormenta'
                ? 0.9
                : 1;

        if (pl.piloting) {
          const raftSpd = computeRaftSpeed(s) * weatherSpdMult * perf.speedMult;
          const shipMods = getShipModuleBonusTotals(s);
          const oceanDrift = getOceanDriftAt(raft.x, raft.y, t.world);
          const driftFactor = 1 - shipMods.currentResistance;
          raft.vx = raft.vx * 0.88 + ix * raftSpd * 0.12;
          raft.vy = raft.vy * 0.88 + iy * raftSpd * 0.12;
          raft.x += (raft.vx + oceanDrift.vx * driftFactor) * dt;
          raft.y += (raft.vy + oceanDrift.vy * driftFactor) * dt;
          if (oceanDrift.inMaelstrom && performance.now() - lastMaelstromWarnRef.current > 8500) {
            lastMaelstromWarnRef.current = performance.now();
            pushPop(raft.x, raft.y - 26, '🌀 Remolino Oceánico', '#38bdf8');
            showToast('🌀 ¡Corriente y remolino fuerte! Mejora el Timón del navío para estabilizar.');
          }

          const bounded = resolveNearbyIslandBoundary(raft.x, raft.y, halfRaft * 0.85);
          if (bounded.collided) {
            raft.x = bounded.x;
            raft.y = bounded.y;
            raft.vx *= 0.2;
            raft.vy *= 0.2;
          }
          for (let ci = 0; ci < frameClaimedIslands.length; ci++) {
            const c = frameClaimedIslands[ci];
            if (c.online || c.ownerId === s.playerProfile.id) continue;
            const dxC = raft.x - c.x;
            const dyC = raft.y - c.y;
            const minR = c.radius + halfRaft * 0.85 + 22;
            const dCSq = dxC * dxC + dyC * dyC;
            if (dCSq < minR * minR) {
              const dC = Math.sqrt(dCSq) || 1;
              raft.x = c.x + (dxC / dC) * (minR + 2);
              raft.y = c.y + (dyC / dC) * (minR + 2);
              raft.vx *= 0.15;
              raft.vy *= 0.15;
              if (now - lastFogToastRef.current > 3500) {
                lastFogToastRef.current = now;
                pushPop(raft.x, raft.y - 26, '🌫️ Escudo de Niebla', '#94a3b8');
                showToast(`🌫️ "${c.islandName}" está elevada bajo Escudo de Niebla (${c.ownerName} desconectado)`);
              }
            }
          }

          const remoteVesselsPilot = frameRemotePlayers;
          const sepPilot = separateIntersectingVessels(
            raft,
            Boolean(s.raft.damagedMode && s.raft.level < 7),
            remoteVesselsPilot,
            enemiesRef.current
          );
          if (sepPilot.collided) {
            const postSepBound = resolveNearbyIslandBoundary(raft.x, raft.y, halfRaft * 0.85);
            raft.x = postSepBound.x;
            raft.y = postSepBound.y;
          }

          if (raft.vx * raft.vx + raft.vy * raft.vy > 100) {
            raft.angle = Math.atan2(raft.vy, raft.vx);
            pl.angle = raft.angle;
          }
          pl.x = raft.x + Math.cos(raft.angle) * (halfRaft - 20);
          pl.y = raft.y + Math.sin(raft.angle) * (halfRaft - 20);
          pl.vx = raft.vx;
          pl.vy = raft.vy;
          pl.onRaft = true;
          pl.swimming = false;
          pl.onIsland = false;
          pl.inShelter = false;
        } else {
          raft.vx *= 0.92;
          raft.vy *= 0.92;
          raft.x += raft.vx * dt;
          raft.y += raft.vy * dt;
          const boundedRaft = resolveNearbyIslandBoundary(raft.x, raft.y, halfRaft * 0.85);
          raft.x = boundedRaft.x;
          raft.y = boundedRaft.y;
          for (let ci = 0; ci < frameClaimedIslands.length; ci++) {
            const c = frameClaimedIslands[ci];
            if (c.online || c.ownerId === s.playerProfile.id) continue;
            const dxC = raft.x - c.x;
            const dyC = raft.y - c.y;
            const minR = c.radius + halfRaft * 0.85 + 22;
            const dCSq = dxC * dxC + dyC * dyC;
            if (dCSq < minR * minR) {
              const dC = Math.sqrt(dCSq) || 1;
              raft.x = c.x + (dxC / dC) * (minR + 2);
              raft.y = c.y + (dyC / dC) * (minR + 2);
            }
          }

          const remoteVesselsDrift = frameRemotePlayers;
          const sepDrift = separateIntersectingVessels(
            raft,
            Boolean(s.raft.damagedMode && s.raft.level < 7),
            remoteVesselsDrift,
            enemiesRef.current
          );
          if (sepDrift.collided) {
            const postSepBoundDrift = resolveNearbyIslandBoundary(raft.x, raft.y, halfRaft * 0.85);
            raft.x = postSepBoundDrift.x;
            raft.y = postSepBoundDrift.y;
          }

          const onRaftNow =
            !(s.raft.damagedMode && s.raft.level < 7) &&
            Math.abs(pl.x - raft.x) <= halfRaft &&
            Math.abs(pl.y - raft.y) <= halfRaft;
          const currentIsland: IslandEntity | null = findIslandContainingPoint(pl.x, pl.y) || null;

          pl.onRaft = onRaftNow;
          pl.onIsland = Boolean(currentIsland && !onRaftNow);
          pl.swimming = !onRaftNow && !pl.onIsland;

          if (!wasSwimming && pl.swimming) {
            splashesRef.current.push({
              x: pl.x,
              y: pl.y,
              life: 0.45,
              maxLife: 0.45,
              maxRadius: 28,
            });
            pushPop(pl.x, pl.y - 18, '🥽 Nadando', '#7dd3fc');
            sfx.dash(s.sound);
          }

          if (
            (wasOnRaft !== pl.onRaft || wasSwimming !== pl.swimming) &&
            multiplayerClientRef.current?.isConnectedToRoom()
          ) {
            multiplayerClientRef.current.sendPlayerState(buildRoomPlayerSnapshot(), true);
          }

          let inShelterNow = false;
          for (let si = 0; si < s.islandStructures.length; si++) {
            const st = s.islandStructures[si];
            if (st.hp !== undefined && st.hp <= 0) continue;
            if (
              st.kind !== 'shelter' &&
              st.kind !== 'hq' &&
              st.kind !== 'nuclear_bunker' &&
              !(st.kind === 'settlement' && st.level >= 2)
            ) {
              continue;
            }
            const sdx = st.x - pl.x;
            const sdy = st.y - pl.y;
            if (sdx * sdx + sdy * sdy <= 7225 && isBotStructureFriendly(st, s)) {
              inShelterNow = true;
              break;
            }
          }
          pl.inShelter = inShelterNow;

          if (currentIsland && !currentIsland.discovered) {
            currentIsland.discovered = true;
            if (!s.discoveredIslands.includes(currentIsland.id)) {
              s.discoveredIslands.push(currentIsland.id);
              s.stats.islandsVisited += 1;
              logWorldEvent(
                s,
                'explore',
                `Exploraste ${currentIsland.name}${currentIsland.cultureName ? ` (${currentIsland.cultureName})` : ''}`
              );
              grantXpAndFame(35, 35);
              showToast(
                currentIsland.dangerous
                  ? `¡Isla Peligrosa: ${currentIsland.name}!`
                  : `¡Isla descubierta: ${currentIsland.name}!`
              );
              // Discover stranded crewmates when exploring new islands beyond the starting sector
              let undiscoveredCrew: PersistentState['survivors'][number] | undefined;
              for (let svi = 0; svi < s.survivors.length; svi++) {
                const sv = s.survivors[svi];
                if (sv.id !== 'vega' && !sv.discovered && !sv.unlocked) {
                  undiscoveredCrew = sv;
                  break;
                }
              }
              if (undiscoveredCrew && (currentIsland.chunkKey !== '0,0' || s.discoveredIslands.length >= 2)) {
                undiscoveredCrew.discovered = true;
                const crewDef = SURVIVOR_BY_ID.get(undiscoveredCrew.id);
                if (crewDef) {
                  logWorldEvent(
                    s,
                    'explore',
                    `Encontraste a ${crewDef.name} (${crewDef.role}) varado en ${currentIsland.name}`
                  );
                  showToast(
                    `🧭 ¡Superviviente hallado en ${currentIsland.name}: ${crewDef.name} (${crewDef.role})! Ya puedes reclutarlo.`
                  );
                  pushComic(
                    crewDef.name,
                    `¡Por fin una vela amiga en ${currentIsland.name}! Si tienes hueco en tu tripulación, me uno a la travesía.`,
                    pl.x,
                    pl.y - 26,
                    crewDef.color
                  );
                }
              }
              sfx.chest(s.sound);
              checkTitlesAndAchievements();
            }
          }

          if (s.activeStoryMissionId) {
            let activeSm: PersistentState['storyMissions'][number] | undefined;
            for (let mi = 0; mi < s.storyMissions.length; mi++) {
              if (s.storyMissions[mi].id === s.activeStoryMissionId) {
                activeSm = s.storyMissions[mi];
                break;
              }
            }
            const activeDef = activeSm ? STORY_MISSION_MAP[activeSm.id] : undefined;
            if (activeSm && activeDef && activeSm.status === 'active') {
              const onTargetIsl = Boolean(
                activeSm.targetIslandId && currentIsland?.id === activeSm.targetIslandId
              );
              const targetR = activeSm.targetRadius || 240;
              const inMissionZone =
                onTargetIsl ||
                (typeof activeSm.markerX === 'number' &&
                  typeof activeSm.markerY === 'number' &&
                  (pl.x - activeSm.markerX) * (pl.x - activeSm.markerX) +
                    (pl.y - activeSm.markerY) * (pl.y - activeSm.markerY) <=
                    targetR * targetR);
              if (inMissionZone && !activeSm.arrivedAtTarget) {
                activeSm.arrivedAtTarget = true;
                showToast(`⚓ ¡Llegaste a la zona de misión: ${activeSm.targetZoneName || activeDef.title}!`);
                sfx.pickup(s.sound);
                uiDirtyRef.current = true;
              }
              if (inMissionZone && activeDef.goalType === 'visit') {
                advanceMissionGoal(['visit'], 1, pl.x, pl.y);
              } else if (
                inMissionZone &&
                activeDef.goalType === 'age' &&
                (s.ageTier || 1) >= activeSm.target
              ) {
                advanceMissionGoal(['age'], activeSm.target, pl.x, pl.y);
              }
            }
          }

          const currentControl = currentIsland ? getIslandFactionControl(currentIsland) : null;
          if (currentIsland && currentControl === 'neutral_safe') {
            if (prevSafeZoneIdRef.current !== currentIsland.id) {
              prevSafeZoneIdRef.current = currentIsland.id;
              pushPop(pl.x, pl.y - 26, '🕊 Zona Segura Neutral', '#34d399');
              showToast(`🕊 ${currentIsland.name} es Zona Segura Neutral: nadie arma problemas aquí`);
            }
          } else {
            prevSafeZoneIdRef.current = null;
          }

          const dfCursedWater = pl.swimming && (s.devilFruitCurseTimer || 0) > 0;
          if (dfCursedWater && !barrierActiveRef.current) {
            s.hp = Math.max(0, s.hp - dt * 7.5);
            if (performance.now() - lastDrownWarnRef.current > 3800) {
              lastDrownWarnRef.current = performance.now();
              pushPop(pl.x, pl.y - 26, '🌊 ¡Maldición Fruta del Demonio!', '#c084fc');
              showToast('🌊 ¡Te hundes por la maldición de Fruta del Demonio! Un tripulante sin fruta acude a rescatarte.');
            }
            if (s.hp <= 0) {
              triggerPlayerDeath('unknown', 'Maldición de Fruta del Demonio en el agua');
            }
          }

          const baseSpd = pl.swimming ? (dfCursedWater ? 56 : 124) : pl.speed;
          const hangoverMult = (s.hangoverTimer || 0) > 0 ? 0.88 : 1;
          const moveSpd = baseSpd * (1 + relicStats.speedBonus) * perf.speedMult * hangoverMult;
          pl.vx = ix * moveSpd;
          pl.vy = iy * moveSpd;
          pl.x += pl.vx * dt;
          pl.y += pl.vy * dt;

          for (let ci = 0; ci < frameClaimedIslands.length; ci++) {
            const c = frameClaimedIslands[ci];
            if (c.online || c.ownerId === s.playerProfile.id) continue;
            const dxC = pl.x - c.x;
            const dyC = pl.y - c.y;
            const minR = c.radius + 16;
            const dCSq = dxC * dxC + dyC * dyC;
            if (dCSq < minR * minR) {
              const dC = Math.sqrt(dCSq) || 1;
              pl.x = c.x + (dxC / dC) * (minR + 2);
              pl.y = c.y + (dyC / dC) * (minR + 2);
              if (now - lastFogToastRef.current > 3500) {
                lastFogToastRef.current = now;
                pushPop(pl.x, pl.y - 26, '🌫️ Escudo de Niebla', '#94a3b8');
                showToast(`🌫️ "${c.islandName}" está protegida por Escudo de Niebla hasta que regrese ${c.ownerName}`);
              }
            }
          }

          // Island Access Control: Marina/Gov HQ & Checkpoints block restricted interior & fire when hostile/wanted
          if (currentIsland && currentControl === 'marina_gov') {
            let marinaRel = 0;
            for (let ki = 0; ki < s.kingdoms.length; ki++) {
              if (s.kingdoms[ki].id === 'marina') {
                marinaRel = s.kingdoms[ki].relation;
                break;
              }
            }
            const wantedNow = getMarineWantedLevel(s);
            let marineHqNode: IslandNode | undefined;
            let marineCpNode: IslandNode | undefined;
            for (let ni = 0; ni < currentIsland.nodes.length; ni++) {
              const n = currentIsland.nodes[ni];
              if (n.depleted) continue;
              if (n.kind === 'marine_hq' && !marineHqNode) marineHqNode = n;
              else if (n.kind === 'marine_checkpoint' && !marineCpNode) marineCpNode = n;
            }
            const activeMarineBase = marineHqNode || marineCpNode;
            if (activeMarineBase && (marinaRel < 20 || wantedNow.stars >= 1)) {
              const dxIsl = pl.x - activeMarineBase.x;
              const dyIsl = pl.y - activeMarineBase.y;
              const distBaseSq = dxIsl * dxIsl + dyIsl * dyIsl;
              const restrictR = activeMarineBase.kind === 'marine_hq' ? 88 : Math.round(currentIsland.radius * 0.56);
              if (distBaseSq < restrictR * restrictR) {
                const distBase = Math.sqrt(distBaseSq) || 1;
                pl.x = activeMarineBase.x + (dxIsl / distBase) * restrictR;
                pl.y = activeMarineBase.y + (dyIsl / distBase) * restrictR;
                if (t.islandDefenseCd <= 0) {
                  t.islandDefenseCd = 3.5;
                  pushPop(pl.x, pl.y - 26, '⚓ ¡Acceso Restringido!', '#60a5fa');
                  showToast(
                    activeMarineBase.kind === 'marine_hq'
                      ? '🏛️ Zona Militar de La Marina: derrumba sus muros o el Cuartel General para capturarla'
                      : '⚓ Isla controlada por La Marina: destruye el Puesto de Control costero para entrar'
                  );
                }
              }
              const alertR = restrictR + 75;
              if (t.islandDefenseCd <= 0 && (distBaseSq < alertR * alertR || wantedNow.stars >= 1)) {
                t.islandDefenseCd = 6.5;
                let nearbyMarina = 0;
                for (let ei = 0; ei < enemiesRef.current.length; ei++) {
                  const en = enemiesRef.current[ei];
                  if (getEnemyFaction(en) !== 'marina_gov') continue;
                  const edx = en.x - activeMarineBase.x;
                  const edy = en.y - activeMarineBase.y;
                  if (edx * edx + edy * edy < 115600) nearbyMarina += 1;
                }
                if (nearbyMarina < 3) {
                  spawnEnemyNear(
                    activeMarineBase.kind === 'marine_hq' && nearbyMarina === 0 ? 'marine_captain' : 'marine_patrol',
                    activeMarineBase.x + 26,
                    activeMarineBase.y + 18,
                    undefined,
                    1,
                    { homeX: activeMarineBase.x, homeY: activeMarineBase.y, territoryRadius: 340 }
                  );
                }
                const angShot = Math.atan2(pl.y - activeMarineBase.y, pl.x - activeMarineBase.x);
                projectilesRef.current.push({
                  id: eid++,
                  fromPlayer: false,
                  faction: 'marina_gov',
                  kind: 'enemy_shot',
                  x: activeMarineBase.x,
                  y: activeMarineBase.y,
                  vx: Math.cos(angShot) * 290,
                  vy: Math.sin(angShot) * 290,
                  dmg: activeMarineBase.kind === 'marine_hq' ? 18 : 14,
                  life: 1.45,
                  color: '#60a5fa',
                });
                logWorldEvent(s, 'marina', `Defensas de La Marina repelieron tu intrusión en ${currentIsland.name}`);
              }
            }
          }

          // Solid Island Structures (can enter through South doorway; walls block cleanly)
          const stHit = resolveSolidStructureCollision(
            pl.x,
            pl.y,
            13,
            s.islandStructures,
            s.ageTier || 1
          );
          if (stHit.collided) {
            pl.x = stHit.x;
            pl.y = stHit.y;
          }

          // Solid Perimeter Compound Walls & Friendly vs Hostile Gates
          const wallHit = resolveCompoundWallCollision(
            pl.x,
            pl.y,
            13,
            compoundWallsRef.current,
            collectNearbyChunkIslandsInto(pl.x, pl.y, 1, wallNearbyIslandsScratchRef.current),
            s
          );
          if (wallHit.collided) {
            pl.x = wallHit.x;
            pl.y = wallHit.y;
          }

          if (pl.vx * pl.vx + pl.vy * pl.vy > 100) {
            pl.gaitPhase += dt * (pl.swimming ? 9 : 13);
          }

          const inputSq = ix * ix + iy * iy;
          if (aimJoyInputRef.current.active) {
            pl.angle = Math.atan2(aimJoyInputRef.current.y, aimJoyInputRef.current.x);
            if (pl.cd <= 0) doPrimaryAction(pl.angle);
          } else if (gp.aimActive) {
            pl.angle = Math.atan2(gp.aimY, gp.aimX);
          } else if (pointerWorldRef.current.active && inputSq <= 0.0064) {
            pl.angle = Math.atan2(pointerWorldRef.current.y - pl.y, pointerWorldRef.current.x - pl.x);
          } else if (inputSq > 0.0064) {
            pl.angle = Math.atan2(iy, ix);
          } else if (pointerWorldRef.current.active) {
            pl.angle = Math.atan2(pointerWorldRef.current.y - pl.y, pointerWorldRef.current.x - pl.x);
          }
          if (gp.attackHeld && pl.cd <= 0) {
            doPrimaryAction(pl.angle);
          }
        }

        camRef.current.x += (pl.x - camRef.current.x) * Math.min(1, dt * 8);
        camRef.current.y += (pl.y - camRef.current.y) * Math.min(1, dt * 8);
        const targetCamZoom = pl.piloting
          ? raft.level >= 7
            ? 0.5
            : raft.level >= 5
              ? 0.58
              : raft.level >= 3
                ? 0.66
                : 0.76
          : 1.0;
        camZoomRef.current += (targetCamZoom - camZoomRef.current) * Math.min(1, dt * 4.2);

        const stRegen =
          (pl.onRaft || pl.inShelter ? 24 : 12) *
          (hasDestiny(s, 'alquimia_t2') ? 1 + DESTINY_MODIFIERS.alquimia_t2_staminaRegen : 1) *
          perf.staminaRegenMult;
        if (s.st < s.maxSt) s.st = Math.min(s.maxSt, s.st + stRegen * dt);

        const rawPassiveHpRegen =
          (hasDestiny(s, 'alquimia_master') ? DESTINY_MODIFIERS.alquimia_master_hpRegen : 0) +
          relicStats.hpRegen +
          (pl.inShelter ? 4.5 : 0);
        const passiveHpRegen = pl.inShelter
          ? rawPassiveHpRegen
          : computeSoftCappedRegen(rawPassiveHpRegen);
        if (passiveHpRegen > 0 && s.hp < s.maxHp) {
          s.hp = Math.min(s.maxHp, s.hp + passiveHpRegen * dt);
        }

        if (isCursedFogOceanAt(pl.x, pl.y) && !pl.inShelter) {
          const nowMs = performance.now();
          if (nowMs - lastCursedFogWarnRef.current > 15000) {
            lastCursedFogWarnRef.current = nowMs;
            pushPop(pl.x, pl.y - 26, '🌫️ Niebla Maldita', '#a3e635');
            showToast('🌫️ ¡Atraviesas un banco de Niebla Maldita! Acechan almas errantes.');
            if (!isPointInSanctuaryOrSafeZone(pl.x, pl.y) && enemiesRef.current.length < 7) {
              spawnEnemyNear(Math.random() < 0.6 ? 'zombie_walker' : 'zombie_spitter');
            }
          }
        }

        // Tick Player Vital Needs, Situational Combat States & Psychological State
        let nearLeviathan = false;
        let nearBoss = false;
        let nearbyEnemiesCount = 0;
        for (let ei = 0; ei < enemiesRef.current.length; ei++) {
          const e = enemiesRef.current[ei];
          const edx = e.x - pl.x;
          const edy = e.y - pl.y;
          const distPlSq = edx * edx + edy * edy;
          if (e.isLeviathan && distPlSq < 774400) nearLeviathan = true;
          if ((e.isBoss || e.isSemiBoss || e.kind.startsWith('abysmal_')) && distPlSq < 313600) nearBoss = true;
          if (distPlSq < 176400) nearbyEnemiesCount += 1;
        }
        const needsOutcome = tickPlayerNeeds(s, dt, {
          pl,
          weather: weatherRef.current,
          dangerousWater: inDangerousWater,
          nearLeviathan,
          isMoving: ix * ix + iy * iy > 0.01,
          nearbyEnemiesCount,
          nearBoss,
          warActive: warRef.current.active,
        });
        for (const alert of needsOutcome.alerts) {
          showToast(alert.message);
          pushPop(pl.x, pl.y - 26, alert.message.split(':')[0], alert.color);
          if (alert.isCritical) sfx.hurt(s.sound);
        }
        if (needsOutcome.triggeredHallucination) {
          pushComic(
            s.playerProfile.name,
            needsOutcome.triggeredHallucination,
            pl.x,
            pl.y - 14,
            '#e879f9'
          );
        }
        if (needsOutcome.hpDrain > 0 && !barrierActiveRef.current) {
          s.hp = Math.max(0, s.hp - needsOutcome.hpDrain);
          if (s.hp <= 0) {
            triggerPlayerDeath('needs');
          }
        }

        const autoConsumeEvents = tryAutoConsumeVitals(s);
        for (const ev of autoConsumeEvents) {
          sfx.eat(s.sound);
          showToast(ev.message);
          pushPop(
            pl.x,
            pl.y - 24,
            ev.kind === 'thirst' ? '💧 Auto-Agua' : '🍲 Auto-Comida',
            ev.kind === 'thirst' ? '#38bdf8' : '#4ade80'
          );
        }

        // Vega Secret Spouse 10-Second Exact Map-Wide Protection Strike
        if (s.vegaMarried) {
          t.vegaProtectCd -= dt;
          if (t.vegaProtectCd <= 0) {
            t.vegaProtectCd = 14.0;
            const vegaDmg = 110 + s.level * 14;
            const vegaRangeSq = 1150 * 1150;
            let hitByVega = 0;
            for (let ei = enemiesRef.current.length - 1; ei >= 0; ei--) {
              const en = enemiesRef.current[ei];
              const edx = en.x - pl.x;
              const edy = en.y - pl.y;
              if (edx * edx + edy * edy > vegaRangeSq) continue;
              const dmgDealt = en.isLeviathan ? Math.round(vegaDmg * 0.35) : vegaDmg;
              en.hp -= dmgDealt;
              syncRoomEnemyDamage(en, dmgDealt);
              en.hitT = 0.28;
              en.provoked = true;
              hitByVega += 1;
              pushPop(en.x, en.y - 22, `💖 -${dmgDealt}`, '#f472b6');
              if (en.hp <= 0) handleEnemyDefeated(ei);
            }
            explosionsRef.current.push({
              x: pl.x,
              y: pl.y,
              radius: 520,
              life: 0.55,
              maxLife: 0.55,
              color: 'rgba(244, 114, 182, 0.42)',
            });
            explosionsRef.current.push({
              x: pl.x,
              y: pl.y,
              radius: 260,
              life: 0.4,
              maxLife: 0.4,
              color: 'rgba(56, 189, 248, 0.55)',
            });
            sfx.explosion(s.sound);
            if (hitByVega > 0) {
              timersRef.current.shake = 0.65;
              pushComic(
                'Vega',
                `¡Nadie toca a mi Amorcito Hermoso! (${hitByVega} enemigos barridos)`,
                pl.x,
                pl.y - 28,
                '#f472b6'
              );
              showToast(`💖 Vega protegió a su Amorcito Hermoso (${hitByVega} objetivos dañados)`);
            } else {
              pushPop(pl.x, pl.y - 28, '💖 Aura de Vega activa', '#f472b6');
            }
          }
        }

        // Island Structures (Extractors, AoE Mills, Markets, Watchtowers, Turrets - friendly only)
        const harvestBonusMult = s.aoeUpgrades?.includes('cosecha_imperial') ? 1.5 : 1;
        for (const st of s.islandStructures) {
          if (st.hp !== undefined && st.hp <= 0) continue;
          if (!isBotStructureFriendly(st, s)) continue;
          st.timer += dt;
          if (st.kind === 'extractor' && st.timer >= 14) {
            st.timer = 0;
            const isl = getIslandByIdFast(st.islandId);
            const resKey: ResourceKey =
              isl?.biome === 'volcanica' || isl?.biome === 'minera'
                ? Math.random() < 0.45
                  ? 'hie'
                  : 'car'
                : isl?.biome === 'chatarra' || isl?.biome === 'abisal'
                  ? Math.random() < 0.35
                    ? 'tec'
                    : 'cht'
                  : Math.random() < 0.5
                    ? 'mad'
                    : 'cht';
            s.resources[resKey] += 1;
            pushPop(st.x, st.y - 18, `+1 ${resKey.toUpperCase()}`, '#38bdf8');
          } else if (st.kind === 'mill' && st.timer >= 16) {
            st.timer = 0;
            const vegAmt = Math.round(2 * harvestBonusMult);
            s.resources.veg += vegAmt;
            s.resources.agu += 1;
            pushPop(st.x, st.y - 18, `+${vegAmt} Veg · +1 Agu`, '#4ade80');
          } else if (st.kind === 'market' && st.timer >= 20) {
            st.timer = 0;
            s.resources.oro += 1;
            pushPop(st.x, st.y - 18, '+1 Oro (Mercado)', '#fbbf24');
          } else if (st.kind === 'distillery' && st.timer >= 26) {
            st.timer = 0;
            s.resources.alc = (s.resources.alc || 0) + 1;
            pushPop(st.x, st.y - 18, '+1 Ron', '#f59e0b');
          } else if (
            (st.kind === 'turret' ||
              st.kind === 'watchtower' ||
              (st.kind === 'settlement' && st.level >= 2)) &&
            st.timer >= (st.kind === 'watchtower' ? 0.92 : st.kind === 'settlement' && st.level >= 3 ? 0.9 : 1.15) &&
            enemiesRef.current.length > 0
          ) {
            const towerRange = st.kind === 'watchtower' ? 450 : 390;
            const towerRangeSq = towerRange * towerRange;
            let target: EnemyEntity | undefined;
            for (let ei = 0; ei < enemiesRef.current.length; ei++) {
              const e = enemiesRef.current[ei];
              if (e.isLeviathan || e.hp <= 0) continue;
              const edx = e.x - st.x;
              const edy = e.y - st.y;
              if (edx * edx + edy * edy < towerRangeSq) {
                target = e;
                break;
              }
            }
            if (target) {
              st.timer = 0;
              const ang = Math.atan2(target.y - st.y, target.x - st.x);
              projectilesRef.current.push({
                id: eid++,
                fromPlayer: true,
                kind: 'bullet',
                x: st.x,
                y: st.y,
                vx: Math.cos(ang) * 510,
                vy: Math.sin(ang) * 510,
                dmg: st.kind === 'watchtower' ? 23 : st.kind === 'settlement' ? (st.level >= 3 ? 26 : 18) : 16,
                life: 0.95,
                color: st.kind === 'watchtower' ? '#38bdf8' : st.kind === 'settlement' && st.level >= 3 ? '#fde047' : '#fbbf24',
              });
            }
          }
        }

        // Finite Minerals + Slow Botanical Renewal: mineral veins are finite; only trees slowly regrow on non-barren islands
        treeRegenAccRef.current += dt;
        const isBotLeaderForRegrow =
          !multiplayerClientRef.current?.isConnectedToRoom() ||
          multiplayerClientRef.current.isRoomBotLeader() !== false;
        if (isBotLeaderForRegrow && simTick % 15 === 0) {
          const regenDt = treeRegenAccRef.current;
          treeRegenAccRef.current = 0;
          for (const isl of islandsRef.current) {
            if (isl.biome === 'desierto' || isl.biome === 'volcanica' || isl.biome === 'chatarra') continue;
            isl.regenTimer = (isl.regenTimer || 0) + regenDt;
            if (isl.regenTimer >= 135) {
              isl.regenTimer = 0;
              const renewable = renewableNodesScratchRef.current;
              renewable.length = 0;
              for (let ni = 0; ni < isl.nodes.length; ni++) {
                const n = isl.nodes[ni];
                if (n.depleted && n.kind === 'tree') renewable.push(n);
              }
              if (renewable.length > 0) {
                const pickNode = renewable[Math.floor(Math.random() * renewable.length)];
                pickNode.depleted = false;
                pickNode.hp = pickNode.maxHp;
                if (multiplayerClientRef.current?.isConnectedToRoom()) {
                  roomTeamAgentRef.current.publishWorldDelta(multiplayerClientRef.current, {
                    id: pickNode.id,
                    kind: 'resource_node',
                    nodeKind: 'tree',
                    islandId: isl.id,
                    x: pickNode.x,
                    y: pickNode.y,
                    hp: pickNode.maxHp,
                    maxHp: pickNode.maxHp,
                    depleted: false,
                    updatedBy: s.playerProfile.name || 'Capitán',
                  });
                }
                const pdx = pickNode.x - pl.x;
                const pdy = pickNode.y - pl.y;
                if (pdx * pdx + pdy * pdy < 810000) {
                  pushPop(pickNode.x, pickNode.y - 18, '🌱 +1 Brote de Madera', '#34d399');
                }
              }
            }
          }
        }

        // AoE Island Units AI (Villagers gather resources, Guards defend island, Patrol Ships guard coast)
        const guardDmgBoost =
          (s.aoeUpgrades?.includes('forja_hierro') ? 1.3 : 1) *
          ((s.ageTier || 1) >= 3 ? 1.3 : 1);
        const patrolBoost = s.aoeUpgrades?.includes('tactica_patrulla') ? 1.35 : 1;
        const farmPlotsByIsland = farmPlotsByIslandRef.current;
        for (const existingList of farmPlotsByIsland.values()) {
          existingList.length = 0;
        }
        if (s.islandUnits.length > 0 && s.farmPlots.length > 0) {
          for (let pi = 0; pi < s.farmPlots.length; pi++) {
            const p = s.farmPlots[pi];
            if (p.location !== 'island' || !p.islandId) continue;
            let list = farmPlotsByIsland.get(p.islandId);
            if (!list) {
              list = [];
              farmPlotsByIsland.set(p.islandId, list);
            }
            list.push(p);
          }
        }
        const unitOffscreenStride = lowOverheadActive ? 3 : 2;
        for (let ui = s.islandUnits.length - 1; ui >= 0; ui--) {
          const u = s.islandUnits[ui];
          const isl = getIslandByIdFast(u.islandId);
          if (!isl) continue;
          const isDistantUnit = Math.abs(u.x - pl.x) > 1350 || Math.abs(u.y - pl.y) > 1350;
          if (isDistantUnit && (simTick + ui) % unitOffscreenStride !== 0) {
            continue;
          }
          const unitDt = isDistantUnit ? dt * unitOffscreenStride : dt;
          u.cd = Math.max(0, u.cd - unitDt);

          if (u.kind === 'patrol_ship') {
            // Detect approaching pirates/raiders within 580px of protected island or 520px of patrol boat
            let interceptTarget: EnemyEntity | undefined;
            let bestPriority = 2;
            let bestIslDistSq = Infinity;
            for (let ei = 0; ei < enemiesRef.current.length; ei++) {
              const en = enemiesRef.current[ei];
              if (en.isLeviathan || en.hp <= 0) continue;
              const dIslDx = en.x - isl.x;
              const dIslDy = en.y - isl.y;
              const dIslSq = dIslDx * dIslDx + dIslDy * dIslDy;
              const dUDx = en.x - u.x;
              const dUDy = en.y - u.y;
              const dUSq = dUDx * dUDx + dUDy * dUDy;
              if (dIslSq > 336400 && dUSq > 270400) continue;
              const pri = en.isBandit || en.isThief || en.isHacker ? 0 : 1;
              if (pri < bestPriority || (pri === bestPriority && dIslSq < bestIslDistSq)) {
                bestPriority = pri;
                bestIslDistSq = dIslSq;
                interceptTarget = en;
              }
            }

            if (interceptTarget) {
              // Steer actively to intercept raider outside the island shoreline, holding optimal broadside range (185-250px)
              const dxT = interceptTarget.x - u.x;
              const dyT = interceptTarget.y - u.y;
              const distTSq = dxT * dxT + dyT * dyT;
              let desiredX = interceptTarget.x;
              let desiredY = interceptTarget.y;
              if (distTSq < 30625) {
                const strafeAng = Math.atan2(dyT, dxT) + Math.PI * 0.65;
                desiredX = u.x + Math.cos(strafeAng) * 90;
                desiredY = u.y + Math.sin(strafeAng) * 90;
              }
              const toIslX = desiredX - isl.x;
              const toIslY = desiredY - isl.y;
              const dIslSq = toIslX * toIslX + toIslY * toIslY;
              const safeIslR = isl.radius + 20;
              if (dIslSq < safeIslR * safeIslR) {
                const dIsl = Math.sqrt(dIslSq) || 1;
                desiredX = isl.x + (toIslX / dIsl) * (isl.radius + 24);
                desiredY = isl.y + (toIslY / dIsl) * (isl.radius + 24);
              }
              const mx = desiredX - u.x;
              const my = desiredY - u.y;
              const md = Math.sqrt(mx * mx + my * my) || 1;
              const spd = 138 * patrolBoost;
              u.vx = (mx / md) * spd;
              u.vy = (my / md) * spd;
              u.x += u.vx * unitDt;
              u.y += u.vy * unitDt;
              u.gaitPhase += unitDt * 9;

              if (u.cd <= 0 && distTSq <= 148225) {
                u.cd = Math.max(0.5, 1.15 / patrolBoost);
                const ang = Math.atan2(interceptTarget.y - u.y, interceptTarget.x - u.x);
                projectilesRef.current.push({
                  id: eid++,
                  fromPlayer: true,
                  kind: 'bullet',
                  x: u.x,
                  y: u.y,
                  vx: Math.cos(ang) * 485,
                  vy: Math.sin(ang) * 485,
                  dmg: Math.round(20 * patrolBoost),
                  life: 0.95,
                  color: '#38bdf8',
                });
              }
            } else {
              // Calm coastal patrol orbit
              const orbitAng = t.world * 0.42 * patrolBoost + ui * 1.7;
              const targetOrbitX = isl.x + Math.cos(orbitAng) * (isl.radius + 54);
              const targetOrbitY = isl.y + Math.sin(orbitAng) * (isl.radius + 54);
              u.vx = (targetOrbitX - u.x) * 2.2;
              u.vy = (targetOrbitY - u.y) * 2.2;
              u.x += u.vx * unitDt;
              u.y += u.vy * unitDt;
              u.gaitPhase += unitDt * 7;
            }
          } else if (u.kind === 'guard') {
            let nearEnemy: EnemyEntity | undefined;
            let nearEnemyIdx = -1;
            for (let ei = 0; ei < enemiesRef.current.length; ei++) {
              const en = enemiesRef.current[ei];
              if (en.isLeviathan || en.hp <= 0) continue;
              const edx = en.x - u.x;
              const edy = en.y - u.y;
              if (edx * edx + edy * edy <= 90000) {
                nearEnemy = en;
                nearEnemyIdx = ei;
                break;
              }
            }
            if (nearEnemy) {
              const dxU = nearEnemy.x - u.x;
              const dyU = nearEnemy.y - u.y;
              const dUSq = dxU * dxU + dyU * dyU;
              if (dUSq > 1444) {
                const dU = Math.sqrt(dUSq) || 1;
                u.vx = (dxU / dU) * 98;
                u.vy = (dyU / dU) * 98;
                u.x += u.vx * unitDt;
                u.y += u.vy * unitDt;
                u.gaitPhase += unitDt * 10;
              } else if (u.cd <= 0) {
                u.cd = 1.0;
                const dmg = Math.round(16 * guardDmgBoost);
                nearEnemy.hp -= dmg;
                syncRoomEnemyDamage(nearEnemy, dmg);
                nearEnemy.hitT = 0.12;
                pushPop(nearEnemy.x, nearEnemy.y - 16, `-${dmg} Guardia`, '#60a5fa');
                if (nearEnemy.hp <= 0 && nearEnemyIdx >= 0) handleEnemyDefeated(nearEnemyIdx);
              }
            } else {
              const patAng = t.world * 0.5 + ui * 2.1;
              const px = isl.x + Math.cos(patAng) * isl.radius * 0.48;
              const py = isl.y + Math.sin(patAng) * isl.radius * 0.48;
              const dxP = px - u.x;
              const dyP = py - u.y;
              const dPSq = dxP * dxP + dyP * dyP;
              if (dPSq > 144) {
                const dP = Math.sqrt(dPSq) || 1;
                u.x += (dxP / dP) * 60 * unitDt;
                u.y += (dyP / dP) * 60 * unitDt;
                u.gaitPhase += unitDt * 7;
              }
            }
          } else if (u.kind === 'farmer') {
            // Farmer unit tends island farmPlots: auto-waters, auto-plants, and yields fresh crops
            const islPlots = farmPlotsByIsland.get(u.islandId) || EMPTY_FARM_PLOTS;
            let unwateredPlot: PersistentState['farmPlots'][number] | undefined;
            let emptyPlot: PersistentState['farmPlots'][number] | undefined;
            for (let pi = 0; pi < islPlots.length; pi++) {
              const p = islPlots[pi];
              if (p.crop && !p.watered && !unwateredPlot) {
                unwateredPlot = p;
                break;
              }
              if (!p.crop && !emptyPlot) emptyPlot = p;
            }
            const targetPlot =
              unwateredPlot ||
              emptyPlot ||
              (islPlots.length > 0 ? islPlots[ui % islPlots.length] : undefined);
            const destX = targetPlot ? targetPlot.x : isl.x + Math.cos(t.world * 0.3 + ui * 1.6) * isl.radius * 0.38;
            const destY = targetPlot ? targetPlot.y : isl.y + Math.sin(t.world * 0.3 + ui * 1.6) * isl.radius * 0.38;
            const dxF = destX - u.x;
            const dyF = destY - u.y;
            const dFSq = dxF * dxF + dyF * dyF;
            if (dFSq > 324) {
              const dF = Math.sqrt(dFSq) || 1;
              u.vx = (dxF / dF) * 62;
              u.vy = (dyF / dF) * 62;
              u.x += u.vx * unitDt;
              u.y += u.vy * unitDt;
              u.gaitPhase += unitDt * 8;
            } else {
              u.vx = 0;
              u.vy = 0;
              if (targetPlot) {
                if (targetPlot.crop && !targetPlot.watered) {
                  targetPlot.watered = true;
                  pushPop(targetPlot.x, targetPlot.y - 16, '💧 Regado', '#38bdf8');
                } else if (!targetPlot.crop && s.resources.mad >= 1) {
                  s.resources.mad -= 1;
                  targetPlot.crop = 'algas';
                  targetPlot.growth = 5;
                  targetPlot.watered = true;
                  pushPop(targetPlot.x, targetPlot.y - 16, '🌱 Sembrado', '#4ade80');
                }
              }
            }
            if (u.cd <= 0) {
              u.cd = Math.max(6.5, 11.5 / harvestBonusMult);
              s.resources.veg += 1;
              if (Math.random() < 0.28) s.resources.agu += 1;
              pushPop(u.x, u.y - 14, '+1 VEG', '#10b981');
            }
          } else {
            // Villager gathers wood/stone/gold from island nodes periodically
            const gAng = t.world * 0.35 + ui * 1.4;
            const gx = isl.x + Math.cos(gAng) * isl.radius * 0.42;
            const gy = isl.y + Math.sin(gAng) * isl.radius * 0.42;
            const dxG = gx - u.x;
            const dyG = gy - u.y;
            const dGSq = dxG * dxG + dyG * dyG;
            if (dGSq > 196) {
              const dG = Math.sqrt(dGSq) || 1;
              u.x += (dxG / dG) * 52 * unitDt;
              u.y += (dyG / dG) * 52 * unitDt;
              u.gaitPhase += unitDt * 7;
            }
            if (u.cd <= 0) {
              u.cd = Math.max(5.5, 10 / harvestBonusMult);
              const pool =
                isl.biome === 'minera' || isl.biome === 'volcanica'
                  ? MINER_VILLAGER_POOL
                  : FOREST_VILLAGER_POOL;
              const rk = pool[ui % pool.length];
              s.resources[rk] += 1;
              pushPop(u.x, u.y - 14, `+1 ${rk.toUpperCase()}`, '#34d399');
            }
          }
        }

        // Distiller passive water
        t.distiller += dt;
        if (t.distiller >= Math.max(7, 16 - s.raft.distillerLevel * 1.6)) {
          t.distiller = 0;
          s.resources.agu += 1;
          pushPop(raft.x, raft.y - 26, '+1 Agua', '#38bdf8');
        }

        // Sanjo & Choppo passives
        const betoLv = getSurvivorLevel(s, 'beto');
        const choppoLv = getSurvivorLevel(s, 'choppo');
        if (betoLv > 0 || choppoLv > 0) {
          t.beto += dt;
          if (t.beto >= Math.max(18, 34 - Math.max(betoLv, choppoLv) * 2)) {
            t.beto = 0;
            if (betoLv > 0) {
              s.resources.gui += 1;
              if (s.hp < s.maxHp) s.hp = Math.min(s.maxHp, s.hp + 5 + betoLv * 2);
              pushComic('Sanjo', '¡Salió guiso fresco de la olla!', raft.x, raft.y, '#34d399');
            }
            if (choppoLv > 0) {
              if (s.hp < s.maxHp) s.hp = Math.min(s.maxHp, s.hp + 4 + Math.round(choppoLv * 2.5));
              s.vitals.fatigue = Math.min(100, s.vitals.fatigue + 4 + choppoLv * 1.5);
              s.radiationExposure = Math.max(0, (s.radiationExposure || 0) - (3 + choppoLv * 1.5));
              if (betoLv === 0) {
                pushComic('Choppo', '¡Tónico herbal listo para la tripulación!', raft.x, raft.y, '#fda4af');
              }
            }
          }
        }

        // Island Wildlife & Monster AI (pack wolves, charging boars, skittish farm fauna)
        const isRoomAnimalSyncActive = isRoomConnectedFrame;
        const localAnimalAuthId =
          multiplayerClientRef.current?.getLocalPlayerId() || s.playerProfile.id;
        const remotePlsForAnimalAuth = frameRemotePlayers;
        const playerOnSafeZoneIsl = Boolean(isPointInSafeZoneIslandFast(pl.x, pl.y));
        for (let ai = 0; ai < animalsRef.current.length; ai++) {
          const a = animalsRef.current[ai];
          const adxPl = pl.x - a.x;
          const adyPl = pl.y - a.y;
          const aDistSq = adxPl * adxPl + adyPl * adyPl;
          const camDx = camRef.current.x - a.x;
          const camDy = camRef.current.y - a.y;
          const aCamDistSq = camDx * camDx + camDy * camDy;
          if (aDistSq > 6760000 && aCamDistSq > 6760000) {
            if ((simTick + ai) % 4 !== 0) continue;
            a.hitT = Math.max(0, a.hitT - dt * 4);
            a.cd = Math.max(0, a.cd - dt * 4);
            continue;
          }
          if (Math.abs(adxPl) > 1200 || Math.abs(adyPl) > 1200) {
            a.hitT = Math.max(0, a.hitT - dt);
            a.cd = Math.max(0, a.cd - dt);
            continue;
          }
          const staggeredAnimal = lowOverheadActive && aDistSq > 722500;
          if (staggeredAnimal && (simTick + ai) % 2 === 1) {
            continue;
          }
          const anDt = staggeredAnimal ? dt * 2 : dt;
          a.hitT = Math.max(0, a.hitT - anDt);
          a.cd = Math.max(0, a.cd - anDt);
          if (
            isRoomAnimalSyncActive &&
            a.syncId &&
            !isLocalAuthorityForAnimal(a, localAnimalAuthId, pl.x, pl.y, remotePlsForAnimalAuth)
          ) {
            continue;
          }
          const isl = getIslandByIdFast(a.islandId);
          if (!isl) continue;

          const steer = computeWildlifeMonsterAi(a, isl, anDt, {
            pl,
            allAnimals: animalsRef.current,
            stealthActive: s.stealthTimer > 0,
          });
          a.vx = steer.vx;
          a.vy = steer.vy;

          const hitRad = a.radius + 14;
          if (
            a.isWild &&
            aDistSq <= hitRad * hitRad &&
            !pl.inShelter &&
            s.stealthTimer <= 0 &&
            a.cd <= 0 &&
            pl.invT <= 0 &&
            !playerOnSafeZoneIsl
          ) {
            if (barrierActiveRef.current) {
              a.cd = 1.05;
              emitBarrierBlockFeedback(pl.x, pl.y);
            } else {
              a.cd = 1.25;
              pl.invT = 0.45;
              lastCombatDamageAtRef.current = Date.now();
              const wildDmg = Math.max(1, Math.round(a.dmg * perf.defenseMult));
              s.hp = Math.max(0, s.hp - wildDmg);
              const wildRatio = wildDmg / Math.max(1, s.maxHp);
              const dmgMood = registerPlayerDamageMood(s, wildRatio);
              if (dmgMood.newMoodAlert) showToast(dmgMood.newMoodAlert);
              const sitDmgWild = registerCombatActionIntensity(s, { tookDamageRatio: wildRatio });
              if (sitDmgWild.alert) showToast(sitDmgWild.alert);
              sfx.hurt(s.sound);
              pushPop(pl.x, pl.y - 18, `-${wildDmg} (${a.name.split(' ')[0]})`, '#fb7185');
              if (s.hp <= 0) {
                triggerPlayerDeath('animal', a.name);
                break;
              }
            }
          }

          a.x += a.vx * anDt;
          a.y += a.vy * anDt;
          if (a.vx * a.vx + a.vy * a.vy > 25) a.gaitPhase += anDt * 8 * steer.gaitMult;
          const dxI = a.x - isl.x;
          const dyI = a.y - isl.y;
          const maxR = isl.radius * 0.8;
          const dISq = dxI * dxI + dyI * dyI;
          if (dISq > maxR * maxR) {
            const dI = Math.sqrt(dISq) || 1;
            a.x = isl.x + (dxI / dI) * maxR;
            a.y = isl.y + (dyI / dI) * maxR;
            a.vx *= -1;
            a.vy *= -1;
          }
        }

        if (isRoomAnimalSyncActive) {
          const isAnimalAuthFn = (an: AnimalEntity) =>
            isLocalAuthorityForAnimal(an, localAnimalAuthId, pl.x, pl.y, remotePlsForAnimalAuth);
          roomWorldSyncRef.current.stepNonAuthorityAnimalInterpolation(
            animalsRef.current,
            dt,
            isAnimalAuthFn
          );
          const animalPosUpdates = roomWorldSyncRef.current.collectOwnedAnimalPositionUpdates(
            animalsRef.current,
            localAnimalAuthId,
            pl.x,
            pl.y,
            isAnimalAuthFn
          );
          if (animalPosUpdates) {
            multiplayerClientRef.current?.sendRoomAnimalPositions(animalPosUpdates);
          }
          const nowAnMs = performance.now();
          if (nowAnMs - lastRoomAnimalSyncCheckAtRef.current >= 250) {
            lastRoomAnimalSyncCheckAtRef.current = nowAnMs;
            const toRegAnimals = roomWorldSyncRef.current.collectUnsyncedNearbyAnimals(
              animalsRef.current,
              localAnimalAuthId,
              pl.x,
              pl.y
            );
            if (toRegAnimals.length > 0) {
              multiplayerClientRef.current?.syncRoomAnimals(toRegAnimals);
            }
          }
        }

        // Strict per-island ecology & respawn limit director (gated at 1.35s to avoid per-frame context/closure churn)
        ecologyDtAccRef.current += dt;
        if (ecologyDtAccRef.current >= 1.35) {
          const ecologyDt = ecologyDtAccRef.current;
          ecologyDtAccRef.current = 0;
          const ecologyRoomPlayers = isRoomAnimalSyncActive
            ? multiplayerClientRef.current?.getSnapshot().players || []
            : [];
          islandEcologyRef.current.stepIslandRespawns(ecologyDt, {
            nowMs: Date.now(),
            playerX: pl.x,
            playerY: pl.y,
            worldSeed: activeWorldSeedRef.current,
            elapsedSeconds: s.elapsedSeconds,
            dayCount: s.dayCount,
            playerLevel: s.level,
            raftLevel: raft.level,
            islands: islandsRef.current,
            animals: animalsRef.current,
            enemies: enemiesRef.current,
            swallowedIslands: s.swallowedIslands,
            adapter: gameAdapterRef.current,
            nextEntityId: () => eid++,
            isSpawnOwner: (sx, sy) =>
              !isRoomAnimalSyncActive ||
              isLocalRandomSpawnOwner(
                sx,
                sy,
                localAnimalAuthId,
                ecologyRoomPlayers
              ),
            onSpawnAnimal: (newAnimal) => {
              animalsRef.current.push(newAnimal);
              if (isRoomAnimalSyncActive && newAnimal.syncId) {
                multiplayerClientRef.current?.syncRoomAnimals([
                  buildAnimalSyncSnapshot(newAnimal, localAnimalAuthId),
                ]);
                roomWorldSyncRef.current.markAnimalsConfirmed([newAnimal.syncId]);
              }
            },
            onSpawnMonster: ({ kind, x: mx, y: my, island, syncId, rankMult }) => {
              spawnEnemyNear(kind, mx, my, undefined, rankMult, {
                homeX: island.x,
                homeY: island.y,
                homeIslandId: island.id,
                dnaBiome: island.biome,
                territoryRadius: Math.max(290, island.radius * 0.84),
                syncId,
              });
            },
          });
        }

        // Human Crew AI (progressive level scale, mood-driven cadence, island personalities, rescue & strict no-swim)
        const nearbyRaftIslands = collectNearbyChunkIslandsInto(
          raft.x,
          raft.y,
          1,
          raftNearbyIslandsScratchRef.current
        );
        let dockIsl: IslandEntity | null = null;
        for (let ii = 0; ii < nearbyRaftIslands.length; ii++) {
          const isl = nearbyRaftIslands[ii];
          const dx = raft.x - isl.x;
          const dy = raft.y - isl.y;
          const dockR = isl.radius + 130;
          if (dx * dx + dy * dy < dockR * dockR) {
            dockIsl = isl;
            break;
          }
        }
        let enemyNearTeam = false;
        for (let ei = 0; ei < enemiesRef.current.length; ei++) {
          const e = enemiesRef.current[ei];
          if (e.isLeviathan || e.hp <= 0) continue;
          const rx = e.x - raft.x;
          const ry = e.y - raft.y;
          const px = e.x - pl.x;
          const py = e.y - pl.y;
          if (rx * rx + ry * ry < 144400 || px * px + py * py < 115600) {
            enemyNearTeam = true;
            break;
          }
        }
        const needsRescue = pl.swimming && (s.devilFruitCurseTimer || 0) > 0 && s.hp > 0;
        let rescuerSvId: SurvivorId | null = null;
        if (needsRescue) {
          let bestDistSq = Infinity;
          for (const sv of s.survivors) {
            if (!sv.unlocked) continue;
            const cDef = SURVIVOR_BY_ID.get(sv.id);
            if (!cDef || cDef.hasDevilFruit) continue;
            const prevLive = npcLiveStatesRef.current[sv.id];
            const lx = prevLive ? prevLive.x : raft.x;
            const ly = prevLive ? prevLive.y : raft.y;
            const d2 = (pl.x - lx) * (pl.x - lx) + (pl.y - ly) * (pl.y - ly);
            if (d2 < bestDistSq) {
              bestDistSq = d2;
              rescuerSvId = sv.id;
            }
          }
        }

        let visualCrewIdx = 0;
        for (let svi = 0; svi < s.survivors.length; svi++) {
          const sv = s.survivors[svi];
          if (!sv.unlocked) continue;
          const idx = visualCrewIdx++;
          const def = SURVIVOR_BY_ID.get(sv.id);
          if (!def) continue;

          const npcMood = getNpcMoodState(s, sv.id);
          const existing = npcLiveStatesRef.current[sv.id];
          const live: NpcLiveVisualState = existing || {
            animState: 'walking',
            mood: npcMood.mood,
            activityLabel: 'A bordo',
            speakingUntil: 0,
            viaAi: false,
            x: raft.x,
            y: raft.y,
            foragingIsland: false,
            rescuingPlayer: false,
            onLand: false,
          };
          live.mood = npcMood.mood;

          crewCooldownsRef.current[sv.id] = Math.max(0, (crewCooldownsRef.current[sv.id] || 0) - dt);
          if (crewCooldownsRef.current[sv.id] <= 0 && enemiesRef.current.length > 0) {
            const aiDecision = evaluateCrewHumanAi(
              sv,
              def,
              npcMood,
              enemiesRef.current,
              raft,
              halfRaft,
              s
            );
            if (aiDecision.targetIndex >= 0) {
              const target = enemiesRef.current[aiDecision.targetIndex];
              if (!isPointInSanctuaryOrSafeZone(target.x, target.y) && !isPointInSanctuaryOrSafeZone(raft.x, raft.y)) {
                crewCooldownsRef.current[sv.id] = Math.max(0.35, def.attackCd * aiDecision.cdMult);
                const dmg = Math.round(def.attackDmg * aiDecision.dmgMult);
                const originX = live.foragingIsland ? live.x : raft.x;
                const originY = live.foragingIsland ? live.y : raft.y;
                const ang = Math.atan2(target.y - originY, target.x - originX);

                if (aiDecision.tacticalCallout) {
                  pushComic(def.name, aiDecision.tacticalCallout, originX, originY - 12, def.color);
                }

                if (def.isRanged) {
                  projectilesRef.current.push({
                    id: eid++,
                    fromPlayer: true,
                    kind: sv.id === 'nerea' ? 'harpoon' : 'bullet',
                    x: originX + Math.cos(ang) * 16,
                    y: originY + Math.sin(ang) * 16,
                    vx: Math.cos(ang) * 500,
                    vy: Math.sin(ang) * 500,
                    dmg,
                    life: 0.95,
                    color: def.color,
                  });
                } else {
                  slashesRef.current.push({
                    x: originX + Math.cos(ang) * (halfRaft * 0.6),
                    y: originY + Math.sin(ang) * (halfRaft * 0.6),
                    angle: ang,
                    reach: 45,
                    life: 0.16,
                    maxLife: 0.16,
                    color: def.color,
                  });
                  target.hp -= dmg;
                  syncRoomEnemyDamage(target, dmg);
                  target.hitT = 0.12;
                  target.provoked = true;
                  target.stealProgress = Math.max(0, target.stealProgress - 1.5);
                  target.x += Math.cos(ang) * 26;
                  target.y += Math.sin(ang) * 26;
                  sfx.hit(s.sound);
                  pushPop(target.x, target.y - 16, `-${dmg} (${def.name.split(' ')[0]})`, def.color);
                  if (target.hp <= 0) handleEnemyDefeated(aiDecision.targetIndex);
                }
              }
            }
          }

          // Strictly No-Swim Rule (unless raft.damagedMode OR non-DF crewmate rescuing cursed captain)
          if (rescuerSvId === sv.id && needsRescue) {
            live.rescuingPlayer = true;
            live.foragingIsland = false;
            live.onLand = false;
            live.animState = 'swimming';
            live.activityLabel = 'Rescatando';
            const rdx = pl.x - live.x;
            const rdy = pl.y - live.y;
            const rDistSq = rdx * rdx + rdy * rdy;
            if (rDistSq > 676) {
              const rDist = Math.sqrt(rDistSq) || 1;
              live.x += (rdx / rDist) * 230 * dt;
              live.y += (rdy / rDist) * 230 * dt;
            } else {
              if (!s.raft.damagedMode || s.raft.level >= 7) {
                pl.x = raft.x;
                pl.y = raft.y;
                pl.swimming = false;
                pl.onRaft = true;
              } else if (dockIsl) {
                const angBack = Math.atan2(pl.y - dockIsl.y, pl.x - dockIsl.x);
                pl.x = dockIsl.x + Math.cos(angBack) * Math.max(20, dockIsl.radius * 0.45);
                pl.y = dockIsl.y + Math.sin(angBack) * Math.max(20, dockIsl.radius * 0.45);
                pl.swimming = false;
                pl.onIsland = true;
              } else {
                pl.x = raft.x;
                pl.y = raft.y;
              }
              s.hp = Math.min(s.maxHp, s.hp + 14);
              live.rescuingPlayer = false;
              live.animState = 'walking';
              live.x = raft.x;
              live.y = raft.y;
              sfx.pickup(s.sound);
              pushPop(pl.x, pl.y - 26, `🛟 ¡Rescatado por ${def.name.split(' ')[0]}!`, '#34d399');
              pushComic(
                def.name,
                '¡Te saqué a salvo del agua, capitán! ¡Cuidado con esa maldición!',
                raft.x,
                raft.y - 16,
                def.color
              );
            }
          } else if (s.raft.damagedMode && idx === 0) {
            live.rescuingPlayer = false;
            live.foragingIsland = false;
            live.onLand = false;
            live.animState = 'swimming';
            live.activityLabel = 'A flote';
            live.x = raft.x;
            live.y = raft.y;
          } else if (
            dockIsl &&
            !pl.piloting &&
            !enemyNearTeam &&
            (crewCooldownsRef.current[sv.id] || 0) <= 0.05 &&
            (pl.onIsland ||
              (raft.x - dockIsl.x) * (raft.x - dockIsl.x) +
                (raft.y - dockIsl.y) * (raft.y - dockIsl.y) <
                (dockIsl.radius + 95) * (dockIsl.radius + 95))
          ) {
            const angToRaft = Math.atan2(raft.y - dockIsl.y, raft.x - dockIsl.x);
            const shoreAng = angToRaft + (idx - 2) * 0.42;
            const shoreR = Math.max(24, Math.min(dockIsl.radius * 0.65, dockIsl.radius * 0.48));
            const targetShoreX =
              dockIsl.x + Math.cos(shoreAng) * shoreR + Math.sin(t.world * 0.55 + idx) * 12;
            const targetShoreY =
              dockIsl.y + Math.sin(shoreAng) * shoreR + Math.cos(t.world * 0.48 + idx) * 12;
            if (!live.foragingIsland) {
              live.x = targetShoreX;
              live.y = targetShoreY;
            } else {
              live.x += (targetShoreX - live.x) * Math.min(1, dt * 3.5);
              live.y += (targetShoreY - live.y) * Math.min(1, dt * 3.5);
            }
            live.foragingIsland = true;
            live.rescuingPlayer = false;
            live.onLand = true;
            const actPool = def.islandActivityPool || ['Explorando isla'];
            const actIdx = Math.floor((t.world * 0.16 + idx * 1.3) % actPool.length);
            live.activityLabel = actPool[actIdx] || 'Explorando';
            live.animState = (t.world + idx * 1.5) % 4.5 > 2.4 ? 'interacting' : 'walking';
            if (def.islandQuips && def.islandQuips.length > 0 && Math.random() < dt * 0.045 && live.speakingUntil < t.world) {
              const q = def.islandQuips[Math.floor(Math.random() * def.islandQuips.length)];
              live.speakingUntil = t.world + 4.5;
              live.lastSpeech = q;
              pushComic(def.name, q, live.x, live.y - 16, def.color);
            }
          } else {
            live.foragingIsland = false;
            live.rescuingPlayer = false;
            live.onLand = false;
            live.x = raft.x;
            live.y = raft.y;
            live.animState = (t.world + idx * 1.7) % 6 > 4.2 ? 'interacting' : 'walking';
            live.activityLabel = (crewCooldownsRef.current[sv.id] || 0) > 0.1 ? 'Combate' : 'A bordo';
          }

          npcLiveStatesRef.current[sv.id] = live;
        }

        const playerIslandForStories = findIslandContainingPoint(pl.x, pl.y) || dockIsl;
        const campfireStory = stepCrewCampfireStories({
          state: s,
          island: playerIslandForStories,
          playerX: pl.x,
          playerY: pl.y,
          playerOnIsland: pl.onIsland,
          enemyNearTeam,
          worldTime: t.world,
          npcLiveStates: npcLiveStatesRef.current,
        });
        if (campfireStory) {
          pushComic(
            campfireStory.speaker,
            campfireStory.text,
            campfireStory.x,
            campfireStory.y,
            campfireStory.color
          );
        }

        // Raft Auto-Turrets (up to 8 railgun/cannon turrets)
        const solarBoost = 1 + (s.raft.solarLevel - 1) * 0.14;
        const warshipTurretMult = hasWarshipPassive(s, 'wp_torretas_dobles') ? 1.24 : 1;
        const navalBoost =
          (1 +
            (hasDestiny(s, 'naval_t4') ? DESTINY_MODIFIERS.naval_t4_turret : 0) +
            (hasDestiny(s, 'naval_master') ? DESTINY_MODIFIERS.naval_master_turret : 0) +
            relicStats.turretBonus) *
          warshipTurretMult;
        const kikoLv = getSurvivorLevel(s, 'kiko');

        if (s.raft.turretLevel > 0 && enemiesRef.current.length > 0) {
          t.turret += dt;
          const cd = Math.max(0.24, 1.35 / (solarBoost * navalBoost));
          if (t.turret >= cd) {
            t.turret = 0;
            const turCap = Math.min(8, s.raft.turretLevel);
            const inRange = selectClosestTargetsSq(enemiesRef.current, raft.x, raft.y, 500, turCap);
            const shotsCount = inRange.length > 0 ? Math.min(turCap, Math.max(inRange.length, Math.ceil(turCap / 2))) : 0;
            for (let k = 0; k < shotsCount; k++) {
              const target = inRange[k % inRange.length];
              const ang = Math.atan2(target.y - raft.y, target.x - raft.x) + (k >= inRange.length ? (Math.random() - 0.5) * 0.08 : 0);
              projectilesRef.current.push({
                id: eid++,
                fromPlayer: true,
                kind: 'bullet',
                x: raft.x,
                y: raft.y,
                vx: Math.cos(ang) * 540,
                vy: Math.sin(ang) * 540,
                dmg: Math.round((16 + s.raft.turretLevel * 7) * (1 + kikoLv * 0.08) * warshipTurretMult),
                life: 1.0,
                color: s.raft.level >= 7 ? '#38bdf8' : '#fde047',
              });
            }
            if (shotsCount > 0) sfx.turret(s.sound);
          }
        }

        // VLS Naval Missile Salvos
        const missileLv = s.raft.missileLevel || 0;
        if (missileLv > 0 && enemiesRef.current.length > 0) {
          t.missileCd -= dt;
          if (t.missileCd <= 0) {
            t.missileCd = Math.max(1.7, (4.8 - missileLv * 0.72) / solarBoost);
            const salvoCount = Math.min(missileLv, 4);
            const targets = selectClosestTargetsSq(enemiesRef.current, raft.x, raft.y, 600, salvoCount);
            if (targets.length > 0) {
              for (let m = 0; m < salvoCount; m++) {
                const target = targets[m % targets.length];
                const ang = Math.atan2(target.y - raft.y, target.x - raft.x) + (m - (salvoCount - 1) / 2) * 0.08;
                projectilesRef.current.push({
                  id: eid++,
                  fromPlayer: true,
                  kind: 'missile',
                  x: raft.x + Math.cos(raft.angle) * (halfRaft * 0.45),
                  y: raft.y + Math.sin(raft.angle) * (halfRaft * 0.45),
                  vx: Math.cos(ang) * 425,
                  vy: Math.sin(ang) * 425,
                  dmg: Math.round((42 + missileLv * 22) * (1 + kikoLv * 0.08)),
                  aoeRadius: 74 + missileLv * 14,
                  life: 1.5,
                  color: '#fb923c',
                });
              }
              sfx.gun(s.sound);
            }
          }
        }

        // Orbiting Defense Drones Laser Pulses
        const droneLv = s.raft.droneLevel || 0;
        if (droneLv > 0 && enemiesRef.current.length > 0) {
          t.droneCd -= dt;
          if (t.droneCd <= 0) {
            t.droneCd = Math.max(0.4, (1.3 - droneLv * 0.25) / solarBoost);
            const droneCap = Math.min(3, droneLv);
            const nearDrones = selectClosestTargetsSq(enemiesRef.current, raft.x, raft.y, 460, droneCap);
            if (nearDrones.length > 0) {
              for (let d = 0; d < droneCap; d++) {
                const target = nearDrones[d % nearDrones.length];
                const da = t.world * 2.1 + (d * Math.PI * 2) / droneLv;
                const orbitR = halfRaft + (s.raft.level >= 7 ? 48 : 30);
                const dx = raft.x + Math.cos(da) * orbitR;
                const dy = raft.y + Math.sin(da) * orbitR;
                const ang = Math.atan2(target.y - dy, target.x - dx);
                projectilesRef.current.push({
                  id: eid++,
                  fromPlayer: true,
                  kind: 'plasma',
                  x: dx,
                  y: dy,
                  vx: Math.cos(ang) * 580,
                  vy: Math.sin(ang) * 580,
                  dmg: Math.round(18 + droneLv * 9),
                  life: 0.85,
                  color: '#22d3ee',
                });
              }
            }
          }
        }

        // Deflector Shield Passive Slow Hull Regeneration
        const shieldLv = s.raft.shieldLevel || 0;
        if (shieldLv > 0 && !s.raft.damagedMode && s.raft.hp < s.raft.maxHp) {
          s.raft.hp = Math.min(s.raft.maxHp, s.raft.hp + (1.4 + shieldLv * 1.15) * dt);
          raft.hp = s.raft.hp;
        }

        // Living NPC Dialogues, AI Ambient Banter & Old World Facts
        t.comic -= dt;
        if (t.comic <= 0) {
          t.comic = 18 + Math.random() * 10;
          const aiLine = aiBanterQueueRef.current.shift();
          if (aiLine) {
            const lowerSpeaker = aiLine.speaker.toLowerCase();
            let matchedColor = '#38bdf8';
            for (let ci = 0; ci < SURVIVORS_CATALOG.length; ci++) {
              const c = SURVIVORS_CATALOG[ci];
              if (c.name.toLowerCase().includes(lowerSpeaker) || lowerSpeaker.includes(c.id)) {
                matchedColor = c.color;
                break;
              }
            }
            pushComic(aiLine.speaker, aiLine.text, raft.x, raft.y, matchedColor);
          } else if (s.family.children.length > 0 && Math.random() < 0.2) {
            const c = s.family.children[Math.floor(Math.random() * s.family.children.length)];
            const q = CHILD_QUOTES[Math.floor(Math.random() * CHILD_QUOTES.length)];
            pushComic(c.name, q, raft.x, raft.y, '#f472b6');
          } else {
            let unlockedCount = 0;
            for (let svi = 0; svi < s.survivors.length; svi++) {
              if (s.survivors[svi].unlocked) unlockedCount += 1;
            }
            let pickCrew: PersistentState['survivors'][number] | undefined;
            if (unlockedCount > 0) {
              let targetRank = Math.floor(Math.random() * unlockedCount);
              for (let svi = 0; svi < s.survivors.length; svi++) {
                if (!s.survivors[svi].unlocked) continue;
                if (targetRank === 0) {
                  pickCrew = s.survivors[svi];
                  break;
                }
                targetRank -= 1;
              }
            }
            const crewDef = pickCrew ? SURVIVOR_BY_ID.get(pickCrew.id) : undefined;
            if (Math.random() < 0.28) {
              const fact = OLD_WORLD_FACTS[Math.floor(Math.random() * OLD_WORLD_FACTS.length)];
              pushComic(crewDef?.name || 'Tripulación', fact, raft.x, raft.y, crewDef?.color || '#fbbf24');
            } else if (crewDef) {
              const npcMood = getNpcMoodState(s, crewDef.id);
              const worldCtx: WorldDialogueContext = {
                dayCount: s.dayCount,
                weather: weatherRef.current,
                dangerousWater: inDangerousWater,
                nearLeviathan,
                islandsVisited: s.stats.islandsVisited,
              };
              const line = getRichNpcAmbientDialogue(crewDef.id, npcMood.mood, s, worldCtx);
              pushComic(crewDef.name, line, raft.x, raft.y, crewDef.color);
            } else {
              const line = COMIC_EVENT_LINES[Math.floor(Math.random() * COMIC_EVENT_LINES.length)];
              pushComic('Tripulación', line, raft.x, raft.y, '#38bdf8');
            }
          }
        }

        // Player Character Situational Comments, Dreams, Fears & Joys
        t.playerThought -= dt;
        if (t.playerThought <= 0) {
          t.playerThought = 24 + Math.random() * 12;
          let nearLeviathanNow = false;
          for (let ei = 0; ei < enemiesRef.current.length; ei++) {
            const e = enemiesRef.current[ei];
            if (!e.isLeviathan) continue;
            const ldx = e.x - pl.x;
            const ldy = e.y - pl.y;
            if (ldx * ldx + ldy * ldy < 810000) {
              nearLeviathanNow = true;
              break;
            }
          }
          const standingIsland = findIslandContainingPoint(pl.x, pl.y);
          const thought = getPlayerSituationalThought({
            state: s,
            pl,
            weather: weatherRef.current,
            dangerousWater: inDangerousWater,
            nearLeviathan: nearLeviathanNow,
            pirateIslandRank: standingIsland?.pirateRank,
          });
          pushComic(s.playerProfile.name, thought.text, pl.x, pl.y - 12, thought.color);
        }

        // Onboarding Tutorial Step Auto-Progression
        if (!s.tutorialDismissed && s.tutorialStep < 3) {
          let m1: PersistentState['storyMissions'][number] | undefined;
          for (let mi = 0; mi < s.storyMissions.length; mi++) {
            if (s.storyMissions[mi].id === 'boya_nombres') {
              m1 = s.storyMissions[mi];
              break;
            }
          }
          if (s.tutorialStep === 0 && (pl.piloting || pl.x * pl.x + pl.y * pl.y > 16900)) {
            s.tutorialStep = 1;
          } else if (
            s.tutorialStep === 1 &&
            m1 &&
            (m1.status === 'decision_pending' || m1.status === 'completed')
          ) {
            s.tutorialStep = 2;
          } else if (
            s.tutorialStep === 2 &&
            s.stats.islandsVisited >= 1 &&
            (s.islandStructures.length >= 1 || s.elapsedSeconds > 180)
          ) {
            s.tutorialStep = 3;
          }
        }

        // Random Events Manager
        if (randomEventRef.current.active) {
          randomEventRef.current.timer -= dt;
          if (randomEventRef.current.kind === 'fish_frenzy') {
            t.fishBurst -= dt;
            if (t.fishBurst <= 0) {
              t.fishBurst = 1.9;
              const ang = Math.random() * Math.PI * 2;
              const dist = 70 + Math.random() * 130;
              const fx = pl.x + Math.cos(ang) * dist;
              const fy = pl.y + Math.sin(ang) * dist;
              spawnFloatingDrop(fx, fy, 'pez', 1);
              splashesRef.current.push({
                x: fx,
                y: fy,
                life: 0.5,
                maxLife: 0.5,
                maxRadius: 24,
              });
            }
          } else if (randomEventRef.current.kind === 'salvage_surge') {
            t.fishBurst -= dt;
            if (t.fishBurst <= 0) {
              t.fishBurst = 2.8;
              const ang = Math.random() * Math.PI * 2;
              const dist = 90 + Math.random() * 160;
              const pool: ResourceKey[] = ['mad', 'cht', 'hie', 'tec'];
              spawnFloatingDrop(
                pl.x + Math.cos(ang) * dist,
                pl.y + Math.sin(ang) * dist,
                pool[Math.floor(Math.random() * pool.length)],
                1
              );
            }
          }
          if (randomEventRef.current.timer <= 0) {
            randomEventRef.current.active = false;
            showToast('El evento del horizonte ha concluido');
          }
        } else {
          t.randomEventCd -= dt;
          if (t.randomEventCd <= 0) {
            t.randomEventCd = 38 + Math.random() * 18;
            triggerRandomEvent();
          }
        }

        const isRoomConnSpawns = isRoomConnectedFrame;
        const remotePlSpawns = frameRemotePlayers;
        const localRoomCapId = multiplayerClientRef.current?.getLocalPlayerId() || s.playerProfile.id;
        const canSpawnSharedRandomHere =
          !isRoomConnSpawns ||
          isLocalRandomSpawnOwner(pl.x, pl.y, localRoomCapId, remotePlSpawns);

        // Scarce ambient ocean drops (single proximity owner in room so peers share exact spawns)
        t.drop += dt;
        if (t.drop >= 14.5 && dropsRef.current.length < 5 && canSpawnSharedRandomHere) {
          t.drop = 0;
          const ang = Math.random() * Math.PI * 2;
          const dist = 170 + Math.random() * 220;
          const pool: ResourceKey[] = ['mad', 'cht', 'agu', 'pez', 'veg'];
          spawnFloatingDrop(
            pl.x + Math.cos(ang) * dist,
            pl.y + Math.sin(ang) * dist,
            pool[Math.floor(Math.random() * pool.length)],
            1
          );
        }

        // Collect drops (atomic server claim in multiplayer room + magnetic attraction for Devil Fruit fragments)
        roomWorldSyncRef.current.pruneStaleClaims();
        for (let i = dropsRef.current.length - 1; i >= 0; i--) {
          const d = dropsRef.current[i];
          if (d.kind !== 'devil_fruit') {
            const maxAge = d.maxAge ?? (d.kind === 'pvp_chest' ? 95 : 52);
            const ageStep = barrierActiveRef.current && !isRoomConnSpawns ? rawDt * 11 : dt;
            d.age = (d.age || 0) + ageStep;
            d.maxAge = maxAge;
            if (d.age >= maxAge) {
              dropsRef.current.splice(i, 1);
              continue;
            }
          }
          if (d.kind === 'devil_fruit') {
            const dxP = pl.x - d.x;
            const dyP = pl.y - d.y;
            const distPSq = dxP * dxP + dyP * dyP;
            if (distPSq > 64 && distPSq < 21025) {
              const distP = Math.sqrt(distPSq);
              d.x += (dxP / distP) * 235 * dt;
              d.y += (dyP / distP) * 235 * dt;
            }
          }
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.vx *= 0.96;
          d.vy *= 0.96;
          const collectDx = d.x - pl.x;
          const collectDy = d.y - pl.y;
          if (collectDx * collectDx + collectDy * collectDy < 1156) {
            if (isRoomConnSpawns) {
              if (d.syncId) {
                roomWorldSyncRef.current.requestDropClaim(
                  d,
                  multiplayerClientRef.current,
                  dropsRef.current
                );
              } else {
                // Remove unverified local-only drop without granting duplicate reward
                dropsRef.current.splice(i, 1);
              }
            } else {
              applyFloatingDropReward(d);
              dropsRef.current.splice(i, 1);
            }
            uiDirtyRef.current = true;
          }
        }

        // Non-Constant Zone & Difficulty-Scaled Spawning:
        // Safe Islands protect EVERY player regardless of rank (even #1 Rey de los Piratas!) or wanted stars
        const diffMod = getDifficultyModifiers(s.difficulty);
        const distTierInfo = getDistanceTierInfo(pl.x, pl.y);
        const playerInSafeZone = isPointInSanctuaryOrSafeZone(pl.x, pl.y);
        const protectedNow = s.stealthTimer > 0 || pl.inShelter || playerInSafeZone;
        const earlyGracePhase = s.dayCount <= diffMod.graceDays && s.elapsedSeconds < Math.max(70, diffMod.graceDays * 55);
        let anyKingdomOrClanWar = false;
        for (let ki = 0; ki < s.kingdoms.length; ki++) {
          if (s.kingdoms[ki].atWar) {
            anyKingdomOrClanWar = true;
            break;
          }
        }
        if (!anyKingdomOrClanWar) {
          for (let ci = 0; ci < s.clan.rivals.length; ci++) {
            if (s.clan.rivals[ci].atWar) {
              anyKingdomOrClanWar = true;
              break;
            }
          }
        }

        if (!warRef.current.active && !protectedNow && !earlyGracePhase) {
          if (inDangerousWater || anyKingdomOrClanWar || distTierInfo.tier >= 3) {
            warRef.current.cooldown -= dt * 0.85 * diffMod.spawnRateMult;
          }
          if (warRef.current.cooldown <= 0 && (inDangerousWater || anyKingdomOrClanWar)) {
            startWarEvent();
          } else {
            t.enemy -= dt;
            const maxConcurrent = Math.max(
              1,
              (inDangerousWater ? 4 : anyKingdomOrClanWar ? 2 : 2) + diffMod.maxConcurrentBonus + Math.floor(distTierInfo.tier / 2)
            );
            const spawnInterval = Math.max(
              5.5,
              (inDangerousWater ? 11 : anyKingdomOrClanWar ? 15 : 24) / diffMod.spawnRateMult
            );

            if (t.enemy <= 0 && enemiesRef.current.length < maxConcurrent && canSpawnSharedRandomHere) {
              t.enemy = spawnInterval;
              if (inDangerousWater || distTierInfo.tier >= 2) {
                let hasLeviathan = false;
                for (let ei = 0; ei < enemiesRef.current.length; ei++) {
                  if (enemiesRef.current[ei].isLeviathan) {
                    hasLeviathan = true;
                    break;
                  }
                }
                const seaGate = computeProgressiveMonsterGate({
                  playerLevel: s.level,
                  dayCount: s.dayCount,
                  raftLevel: raft.level,
                });
                const roll = Math.random();
                let kind: EnemyKind = 'shark';
                if (!hasLeviathan && seaGate.allowLeviathanBaby && roll > 0.82) {
                  kind =
                    distTierInfo.tier >= 5 && seaGate.allowLeviathanElder
                      ? 'leviathan_elder'
                      : distTierInfo.tier >= 4 && seaGate.allowLeviathanAdult
                        ? 'leviathan_adult'
                        : 'leviathan_baby';
                } else if (distTierInfo.tier >= 5 && seaGate.allowElderAbyss && roll > 0.62) {
                  const elderAbyssPool: EnemyKind[] = [
                    'abysmal_sovereign',
                    'abysmal_empress',
                    'abysmal_behemoth',
                    'abysmal_hydra',
                    'abysmal_necromancer',
                  ];
                  kind = elderAbyssPool[Math.floor(Math.random() * elderAbyssPool.length)];
                } else if (distTierInfo.tier >= 4 && seaGate.allowDeepAbyss && roll > 0.56) {
                  const deepAbyssPool: EnemyKind[] = [
                    'abysmal_warden',
                    'abysmal_golem',
                    'abysmal_angler',
                    'abysmal_knight',
                    'hacker_corsair',
                  ];
                  kind = deepAbyssPool[Math.floor(Math.random() * deepAbyssPool.length)];
                } else if (distTierInfo.tier >= 3 && seaGate.allowMidAbyss && roll > 0.54) {
                  const midAbyssPool: EnemyKind[] = [
                    'abysmal_eel',
                    'abysmal_siren',
                    'hacker_jammer',
                    'hacker_siphoner',
                    'kraken',
                  ];
                  kind = midAbyssPool[Math.floor(Math.random() * midAbyssPool.length)];
                } else {
                  kind = roll > 0.42 && seaGate.allowShark ? 'shark' : roll > 0.2 ? 'crab' : 'jelly';
                }
                if (!isMonsterAllowedByGate(kind, seaGate)) {
                  kind = seaGate.allowShark && roll > 0.45 ? 'shark' : 'crab';
                }
                spawnEnemyNear(kind);
              } else if (anyKingdomOrClanWar) {
                spawnEnemyNear(Math.random() < 0.5 ? 'bandit_grunt' : 'bandit_gunner');
              } else if (Math.random() < 0.55) {
                spawnEnemyNear(Math.random() < 0.5 ? 'crab' : 'jelly');
              }
            }
          }
        }

        // La Marina Naval Escalation & Active Marina HQ / Hostile Island Garrisons
        t.factionSkirmishLogCd = Math.max(0, t.factionSkirmishLogCd - dt);
        t.islandDefenseCd = Math.max(0, t.islandDefenseCd - dt);
        t.missionHintCd = Math.max(0, t.missionHintCd - dt);
        t.baseGarrisonCd -= dt;
        t.marinePatrolCd -= dt;
        const wanted = getMarineWantedLevel(s);
        let marinaRelGlobal = 0;
        let marinaWar = false;
        let govWar = false;
        for (let ki = 0; ki < s.kingdoms.length; ki++) {
          const k = s.kingdoms[ki];
          if (k.id === 'marina') {
            marinaRelGlobal = k.relation;
            marinaWar = Boolean(k.atWar);
          } else if (k.id === 'gobierno_mundial') {
            govWar = Boolean(k.atWar);
          }
        }
        const marinaHostileToPlayer = wanted.stars >= 1 || marinaWar || govWar || marinaRelGlobal < 0;

        if (t.baseGarrisonCd <= 0) {
          t.baseGarrisonCd = 4.2;
          for (let ii = 0; ii < islandsRef.current.length; ii++) {
            const isl = islandsRef.current[ii];
            const idxPl = isl.x - pl.x;
            const idyPl = isl.y - pl.y;
            if (idxPl * idxPl + idyPl * idyPl > 1562500) continue;
            let hqNode: IslandNode | undefined;
            let cpNode: IslandNode | undefined;
            let pCamp: IslandNode | undefined;
            for (let ni = 0; ni < isl.nodes.length; ni++) {
              const n = isl.nodes[ni];
              if (n.depleted) continue;
              if (n.kind === 'marine_hq' && !hqNode) hqNode = n;
              else if (n.kind === 'marine_checkpoint' && !cpNode) cpNode = n;
              else if (n.kind === 'pirate_camp' && !pCamp) pCamp = n;
            }
            const activeMarinaNode = hqNode || cpNode;
            if (activeMarinaNode) {
              let nearDefenders = 0;
              let cannonTarget: EnemyEntity | undefined;
              const cannonRangeSq = hqNode ? 193600 : 115600;
              for (let ei = 0; ei < enemiesRef.current.length; ei++) {
                const en = enemiesRef.current[ei];
                const edx = en.x - activeMarinaNode.x;
                const edy = en.y - activeMarinaNode.y;
                const edSq = edx * edx + edy * edy;
                const f = getEnemyFaction(en);
                if (f === 'marina_gov' && edSq < 144400) {
                  nearDefenders += 1;
                } else if (
                  !cannonTarget &&
                  en.hp > 0 &&
                  !en.isLeviathan &&
                  edSq <= cannonRangeSq &&
                  areFactionsHostile('marina_gov', f, undefined, en.kind)
                ) {
                  cannonTarget = en;
                }
              }
              const desiredCap = hqNode ? 3 : 2;
              if (
                nearDefenders < desiredCap &&
                enemiesRef.current.length < 18 &&
                (!isRoomConnSpawns ||
                  isLocalRandomSpawnOwner(
                    activeMarinaNode.x,
                    activeMarinaNode.y,
                    localRoomCapId,
                    remotePlSpawns
                  ))
              ) {
                const spawnK: EnemyKind =
                  hqNode && nearDefenders === 0 ? 'marine_captain' : 'marine_patrol';
                const sa = Math.random() * Math.PI * 2;
                spawnEnemyNear(
                  spawnK,
                  activeMarinaNode.x + Math.cos(sa) * 34,
                  activeMarinaNode.y + Math.sin(sa) * 34,
                  undefined,
                  1,
                  {
                    homeX: activeMarinaNode.x,
                    homeY: activeMarinaNode.y,
                    territoryRadius: Math.max(320, isl.radius * 0.88),
                    syncId: isRoomConnSpawns
                      ? makeDynamicEnemySyncId(`garr_${isl.id}`, localRoomCapId, eid)
                      : undefined,
                  }
                );
              }
              if (cannonTarget) {
                const angC = Math.atan2(cannonTarget.y - activeMarinaNode.y, cannonTarget.x - activeMarinaNode.x);
                projectilesRef.current.push({
                  id: eid++,
                  fromPlayer: false,
                  faction: 'marina_gov',
                  sourceEnemyId: -99,
                  kind: 'enemy_shot',
                  x: activeMarinaNode.x,
                  y: activeMarinaNode.y,
                  vx: Math.cos(angC) * 320,
                  vy: Math.sin(angC) * 320,
                  dmg: hqNode ? 22 : 15,
                  life: 1.5,
                  color: '#60a5fa',
                });
              }
            }

            if (pCamp && isl.pirateRank && enemiesRef.current.length < 18) {
              let nearPirates = 0;
              for (let ei = 0; ei < enemiesRef.current.length; ei++) {
                const en = enemiesRef.current[ei];
                if (getEnemyFaction(en) !== 'pirate') continue;
                const pdx = en.x - pCamp.x;
                const pdy = en.y - pCamp.y;
                if (pdx * pdx + pdy * pdy < 129600) nearPirates += 1;
              }
              if (
                nearPirates < 2 &&
                (!isRoomConnSpawns ||
                  isLocalRandomSpawnOwner(pCamp.x, pCamp.y, localRoomCapId, remotePlSpawns))
              ) {
                const rm = getPirateRankInfo(isl.pirateRank);
                spawnEnemyNear(
                  Math.random() < 0.45 ? 'bandit_gunner' : 'bandit_grunt',
                  pCamp.x + (Math.random() - 0.5) * 44,
                  pCamp.y + (Math.random() - 0.5) * 44,
                  undefined,
                  rm.statMult,
                  {
                    homeX: pCamp.x,
                    homeY: pCamp.y,
                    territoryRadius: Math.max(300, isl.radius * 0.75),
                    syncId: isRoomConnSpawns
                      ? makeDynamicEnemySyncId(`pgarr_${isl.id}`, localRoomCapId, eid)
                      : undefined,
                  }
                );
              }
            }
          }
        }
        const gw = govWaveRef.current;
        if (simTick % 4 === 0 || (gw.active && gw.spawnedInWave >= gw.waveCap) || t.marinePatrolCd <= 0) {
          let govCnt = 0;
          for (let ei = 0; ei < enemiesRef.current.length; ei++) {
            if (enemiesRef.current[ei].kind === 'gov_agent') govCnt += 1;
          }
          lastGovAgentsCountRef.current = govCnt;
        }
        const activeGovAgents = lastGovAgentsCountRef.current;

        if (gw.active && gw.spawnedInWave >= gw.waveCap && activeGovAgents === 0) {
          gw.active = false;
          gw.cooldown = 52;
          grantXpAndFame(65, 85);
          logWorldEvent(
            s,
            'marina',
            `Repeliste la Oleada #${gw.waveNumber} del Gobierno Mundial (${gw.waveCap} agentes élite)`
          );
          showToast(`🕶️ ¡Oleada #${gw.waveNumber} del Gobierno Mundial repelida! Reagrupando fuerzas`);
        } else if (!gw.active && (wanted.agentsActive || govWar) && !protectedNow && !earlyGracePhase && s.elapsedSeconds > 115) {
          gw.cooldown -= dt;
          if (gw.cooldown <= 0) {
            gw.active = true;
            gw.waveNumber += 1;
            gw.waveCap = Math.min(5, 2 + (wanted.stars >= 5 ? 2 : 1) + (govWar ? 1 : 0));
            gw.spawnedInWave = 0;
            logWorldEvent(
              s,
              'marina',
              `El Gobierno Mundial lanzó la Oleada #${gw.waveNumber} de Agentes Élite (límite ${gw.waveCap})`
            );
            showToast(`🕶️ ¡Oleada #${gw.waveNumber} del Gobierno Mundial! (Máx. ${gw.waveCap} agentes)`);
          }
        }

        if (t.marinePatrolCd <= 0 && !protectedNow && !earlyGracePhase && s.elapsedSeconds > 105) {
          t.marinePatrolCd = Math.max(12, 34 - wanted.stars * 4);
          if ((wanted.pursuitActive || marinaWar || govWar) && enemiesRef.current.length < 8 && canSpawnSharedRandomHere) {
            if (
              gw.active &&
              gw.spawnedInWave < gw.waveCap &&
              activeGovAgents < gw.waveCap &&
              (wanted.agentsActive || govWar)
            ) {
              gw.spawnedInWave += 1;
              lastGovAgentsCountRef.current += 1;
              spawnEnemyNear('gov_agent', undefined, undefined, undefined, 1, { noTerritory: true });
              showToast(`🕶️ ¡Agente del Gobierno Mundial (${gw.spawnedInWave}/${gw.waveCap}) en intercepción!`);
            } else if (wanted.pursuitActive || marinaWar) {
              const pressRep = computeFactionReputations(s);
              if ((s.pressMeta?.postSaltoUnlocked || s.bounty >= 180_000_000) && s.bounty >= 45_000_000 && Math.random() < 0.24) {
                spawnEnemyNear('cross_guild_enforcer', undefined, undefined, undefined, 1, { noTerritory: true });
                showToast('🏴‍☠️ ¡Un Ejecutor del Consorcio Cruzado busca cobrar carteles en este sector!');
              } else if (s.bounty >= 15_000_000 && Math.random() < 0.26) {
                spawnEnemyNear('bounty_hunter', undefined, undefined, undefined, 1, { noTerritory: true });
                showToast(`🎯 ¡Cazarrecompensas persigue tu cartel (${pressRep.marinaTier})!`);
              } else if (wanted.stars >= 4) {
                const spawnKind = Math.random() < 0.65 ? 'marine_fleet_admiral' : 'marine_admiral';
                spawnEnemyNear(spawnKind, undefined, undefined, undefined, 1, { noTerritory: true });
                showToast(
                  spawnKind === 'marine_fleet_admiral'
                    ? '⚓ ¡Almirante de Flota de La Marina encabeza la cacería!'
                    : '⚓ ¡Un Almirante de La Marina escolta el bloqueo!'
                );
              } else if (wanted.stars === 3) {
                const spawnKind = Math.random() < 0.6 ? 'marine_admiral' : 'marine_vice_admiral';
                spawnEnemyNear(spawnKind, undefined, undefined, undefined, 1, { noTerritory: true });
                showToast(
                  spawnKind === 'marine_admiral'
                    ? '⚓ ¡Un Almirante de La Marina entra en persecución!'
                    : '⚓ ¡Un Vicealmirante de La Marina refuerza la cacería!'
                );
              } else if (wanted.stars === 2) {
                const spawnKind = Math.random() < 0.55 ? 'marine_vice_admiral' : 'marine_captain';
                spawnEnemyNear(spawnKind, undefined, undefined, undefined, 1, { noTerritory: true });
                showToast(
                  spawnKind === 'marine_vice_admiral'
                    ? '⚓ ¡Un Vicealmirante de La Marina intercepta tu rumbo!'
                    : '⚓ ¡Capitán de La Marina persigue tu navío!'
                );
              } else {
                const spawnKind = Math.random() < 0.48 || marinaWar ? 'marine_captain' : 'marine_patrol';
                spawnEnemyNear(spawnKind, undefined, undefined, undefined, 1, { noTerritory: true });
                showToast(
                  spawnKind === 'marine_captain'
                    ? '⚓ ¡Capitán de La Marina lidera cacería en tu sector!'
                    : '⚓ ¡Patrullero de La Marina interceptando tu navío!'
                );
              }
            }
          }
        }

        // Visible Ejército del Alba Libre patrols skirmishing against Pirates / La Marina
        t.revPatrolCd -= dt;
        if (t.revPatrolCd <= 0) {
          t.revPatrolCd = 36 + Math.random() * 14;
          let activeRev = 0;
          for (let ei = 0; ei < enemiesRef.current.length; ei++) {
            if (getEnemyFaction(enemiesRef.current[ei]) === 'revolutionary') activeRev += 1;
          }
          if (!earlyGracePhase && activeRev < 3 && enemiesRef.current.length < 11 && canSpawnSharedRandomHere) {
            const angRev = Math.random() * Math.PI * 2;
            const revX = pl.x + Math.cos(angRev) * (520 + Math.random() * 240);
            const revY = pl.y + Math.sin(angRev) * (520 + Math.random() * 240);
            spawnEnemyNear('rev_raider', revX, revY, undefined, 1, { noTerritory: true });
            if (Math.random() < 0.42) {
              spawnEnemyNear('rev_commander', revX + 24, revY - 18, undefined, 1, { noTerritory: true });
            }
          }
        }

        // Occasional Leviathan Island-Swallowing Hunger Trigger
        t.leviathanSwallowCd -= dt;
        if (t.leviathanSwallowCd <= 0) {
          t.leviathanSwallowCd = 90 + Math.random() * 45;
          let hungryLev: EnemyEntity | undefined;
          for (let ei = 0; ei < enemiesRef.current.length; ei++) {
            const e = enemiesRef.current[ei];
            if (e.isLeviathan && !e.provoked && !e.swallowTargetIslandId) {
              hungryLev = e;
              break;
            }
          }
          if (hungryLev) {
            let candidate: IslandEntity | undefined;
            let bestCandDistSq = 3802500;
            for (let ii = 0; ii < islandsRef.current.length; ii++) {
              const isl = islandsRef.current[ii];
              if (isl.chunkKey === '0,0' || isl.id === s.hqIslandId || isl.isSafeZone || getIslandFactionControl(isl) === 'neutral_safe') continue;
              const ldx = isl.x - hungryLev.x;
              const ldy = isl.y - hungryLev.y;
              const ldSq = ldx * ldx + ldy * ldy;
              if (ldSq >= bestCandDistSq) continue;
              let hasShield = false;
              for (let si = 0; si < s.islandStructures.length; si++) {
                const st = s.islandStructures[si];
                if (
                  st.islandId === isl.id &&
                  (st.kind === 'nuclear_bunker' || (st.kind === 'settlement' && st.level >= 3))
                ) {
                  hasShield = true;
                  break;
                }
              }
              if (hasShield) continue;
              bestCandDistSq = ldSq;
              candidate = isl;
            }
            if (candidate) {
              hungryLev.swallowTargetIslandId = candidate.id;
              hungryLev.swallowTimer = 15;
              showToast(`🌋 ¡Alerta abisal! Un Rey del Mar se acerca para tragarse ${candidate.name}`);
              pushComic(
                'Vega',
                `¡Ese coloso va a devorar ${candidate.name}! ¡Solo un Buque o Búnker Nuclear lo detendrá!`,
                raft.x,
                raft.y,
                '#22d3ee'
              );
            }
          }
        }

        // Enemy AI: Cross-Faction Combat (Pirates vs Marina/Gov vs Monsters), Island Control & Safe Zones!
        const factionEffectiveProtected = protectedNow || playerInSafeZone;
        const antennaTick = antennaDirectorRef.current.tick(
          dt,
          { x: pl.x, y: pl.y, inSafeZone: playerInSafeZone },
          s,
          islandsRef.current,
          enemiesRef.current,
          weatherRef.current
        );
        if (antennaTick.cancelledCleanly) {
          lastAntennaActiveRef.current = false;
          setAntennaAlert(antennaTick.snapshot);
          grantXpAndFame(25, 30);
          showToast(
            `📡 ¡Antena de ${antennaTick.cancelledCleanly.islandName} neutralizada antes de 4s! Sin refuerzos enemigos.`
          );
        } else if (antennaTick.dispatchReinforcements) {
          lastAntennaActiveRef.current = false;
          setAntennaAlert(antennaTick.snapshot);
          const { islandName, x: ax, y: ay, triggeredByHacker } = antennaTick.dispatchReinforcements;
          const reinforceKinds: EnemyKind[] = triggeredByHacker
            ? ['gov_agent', 'marine_captain']
            : ['marine_patrol', 'bandit_boss'];
          for (let ri = 0; ri < reinforceKinds.length; ri++) {
            const angR = Math.random() * Math.PI * 2;
            const rx = ax + Math.cos(angR) * (165 + ri * 40);
            const ry = ay + Math.sin(angR) * (165 + ri * 40);
            if (!isPointInSanctuaryOrSafeZone(rx, ry)) {
              spawnEnemyNear(reinforceKinds[ri], rx, ry, undefined, 1.05, { noTerritory: true });
            }
          }
          const alertNews = maybeCensorSensitiveArticle(
            {
              id: `imu_ant_${Date.now()}`,
              category: 'PELIGRO',
              headline: `📡 Red de Información activa refuerzos contra ${s.playerProfile.name} en ${islandName}`,
              body: `La antena de ${islandName} completó la transmisión de 4s (${triggeredByHacker ? 'enlace Hacker Táctico' : 'vigilancia costera'}) desplegando escuadrones de respuesta.`,
              day: s.dayCount,
            },
            s
          );
          s.newspaper.articles = [alertNews, ...s.newspaper.articles].slice(0, 8);
          s.newspaper.unread = true;
          pushRoomNewsArticleIfConnected(alertNews);
          sfx.warHorn(s.sound);
          showToast(`🚨 ¡Antena de ${islandName} completó alerta (4s)! Refuerzos en camino`);
        } else if (antennaTick.snapshot.active && antennaDirectorRef.current.shouldEmitUi(performance.now())) {
          lastAntennaActiveRef.current = true;
          setAntennaAlert(antennaTick.snapshot);
        } else if (!antennaTick.snapshot.active && lastAntennaActiveRef.current) {
          lastAntennaActiveRef.current = false;
          setAntennaAlert(antennaTick.snapshot);
        }

        // Scalable spatial chunk lookup around camera/player for sector awareness & hybrid cache warming
        const sectorChunkKey = `sector:${Math.floor(pl.x / CHUNK_SIZE)}:${Math.floor(pl.y / CHUNK_SIZE)}`;
        const cachedMirror = sectorCacheMirrorRef.current;
        let nearbyIslandsForVis: IslandEntity[];
        if (
          cachedMirror &&
          cachedMirror.chunkKey === sectorChunkKey &&
          simTick - cachedMirror.updatedTick < (lowOverheadActive ? 24 : 12)
        ) {
          nearbyIslandsForVis = cachedMirror.nearbyIslands;
        } else {
          nearbyIslandsForVis = collectNearbyChunkIslands(pl.x, pl.y, 1);
          sectorCacheMirrorRef.current = {
            chunkKey: sectorChunkKey,
            updatedTick: simTick,
            nearbyIslands: nearbyIslandsForVis,
          };
        }
        if (lowOverheadActive && simTick % 60 === 1) {
          const cacheKey = `world:${sectorChunkKey}`;
          const rt = hybridRuntimeRef.current;
          void rt.cacheAndFallback.getCached(cacheKey).then((hit) => {
            if (!hit) {
              void rt.cacheAndFallback.setCached(
                cacheKey,
                { islands: nearbyIslandsForVis.length, enemies: enemiesRef.current.length },
                { ttlMs: 12000 }
              );
            }
          });
        }

        // Precompute islands where at least one living hostile enemy has visual spot inside its observation circle (staggered every 2 ticks)
        const visuallySpottedIslands = visuallySpottedIslandsRef.current;
        if (simTick % 2 === 0) {
          visuallySpottedIslands.clear();
          for (let si = 0; si < enemiesRef.current.length; si++) {
            const se = enemiesRef.current[si];
            if (se.hp <= 0 || se.isLeviathan) continue;
            const sf = getEnemyFaction(se);
            if (sf === 'revolutionary') continue;
            if (sf === 'marina_gov' && !marinaHostileToPlayer && !se.provoked && !se.storyMissionId) {
              continue;
            }
            const seDx = pl.x - se.x;
            const seDy = pl.y - se.y;
            if (!se.provoked && (Math.abs(seDx) > 450 || Math.abs(seDy) > 450)) continue;
            const obsRad = getEnemyObservationRadius(se, {
              weather: weatherRef.current,
              stealthActive: s.stealthTimer > 0,
              inShelter: pl.inShelter,
            });
            if (!se.provoked && seDx * seDx + seDy * seDy > obsRad * obsRad) continue;
            for (let ii = 0; ii < nearbyIslandsForVis.length; ii++) {
              const isl = nearbyIslandsForVis[ii];
              const idDx = se.x - isl.x;
              const idDy = se.y - isl.y;
              const spotR = isl.radius + 160;
              if (idDx * idDx + idDy * idDy <= spotR * spotR) {
                visuallySpottedIslands.add(isl.id);
              }
            }
          }
        }

        const isRoomEnemySyncActive = isRoomConnectedFrame;
        const localEnemyAuthId = multiplayerClientRef.current?.getLocalPlayerId() || s.playerProfile.id;
        const remotePlsForEnemyAuth = frameRemotePlayers;
        const friendlySafeDomes = friendlySafeDomesRef.current;
        friendlySafeDomes.length = 0;
        for (let si = 0; si < s.islandStructures.length; si++) {
          const st = s.islandStructures[si];
          if (st.hp !== undefined && st.hp <= 0) continue;
          if (st.kind !== 'shelter' && st.kind !== 'hq' && st.kind !== 'nuclear_bunker') continue;
          if (isBotStructureFriendly(st, s)) friendlySafeDomes.push(st);
        }
        const enemiesById = enemiesByIdScratchRef.current;
        enemiesById.clear();
        for (let ei = 0; ei < enemiesRef.current.length; ei++) {
          const en = enemiesRef.current[ei];
          if (en.hp > 0) enemiesById.set(en.id, en);
        }
        if (!combatWorkerRef.current) {
          combatWorkerRef.current = new CombatWorkerCoordinator();
        }
        combatWorkerRef.current.dispatchIfDue({
          nowMs: frameStartMs,
          intervalMs: adaptiveProfile.workerIntervalMs,
          enemies: enemiesRef.current,
          islands: islandsRef.current,
          friendlySafeDomes,
          botShips: worldBotShipsRef.current.getShips(),
          state: s,
        });
        const workerFresh = combatWorkerRef.current.hasFreshResult(frameStartMs);
        const isInSanctuaryOrSafeDomeFast = (wx: number, wy: number): boolean => {
          if (isPointInSafeZoneIslandFast(wx, wy)) return true;
          for (let fi = 0; fi < friendlySafeDomes.length; fi++) {
            const st = friendlySafeDomes[fi];
            if (st.hp !== undefined && st.hp <= 0) continue;
            const sdx = st.x - wx;
            const sdy = st.y - wy;
            if (sdx * sdx + sdy * sdy <= 8464) return true;
          }
          return false;
        };

        for (let i = enemiesRef.current.length - 1; i >= 0; i--) {
          const e = enemiesRef.current[i];
          if (e.hp <= 0) continue;
          const distToPlSq = (pl.x - e.x) * (pl.x - e.x) + (pl.y - e.y) * (pl.y - e.y);
          const camDx = camRef.current.x - e.x;
          const camDy = camRef.current.y - e.y;
          const distToCamSq = camDx * camDx + camDy * camDy;
          const canDeepStagger =
            !e.isBoss &&
            !e.isLeviathan &&
            !e.alerted &&
            !e.provoked &&
            !e.storyMissionId &&
            !e.bountyId &&
            !e.swallowTargetIslandId;
          const farOffCamera = canDeepStagger && distToPlSq > 6760000 && distToCamSq > 6760000;
          if (farOffCamera && (simTick + i) % 4 !== 0) {
            continue;
          }
          const offScreenStagger =
            !farOffCamera &&
            canDeepStagger &&
            ((distToPlSq > 2560000 && distToCamSq > 2560000) ||
              (lowOverheadActive && distToPlSq > 518400));
          if (offScreenStagger && (simTick + i) % 2 === 1) {
            continue;
          }
          const enemyDt = farOffCamera ? dt * 4 : offScreenStagger ? dt * 2 : dt;
          e.freezeTimer = Math.max(0, (e.freezeTimer || 0) - enemyDt);
          e.stunTimer = Math.max(0, (e.stunTimer || 0) - enemyDt);
          e.slowTimer = Math.max(0, (e.slowTimer || 0) - enemyDt);
          e.cd = Math.max(0, e.cd - enemyDt);
          e.hitT = Math.max(0, e.hitT - enemyDt);
          const ccLocked = (e.freezeTimer || 0) > 0 || (e.stunTimer || 0) > 0;
          if (!ccLocked) {
            e.gaitPhase += enemyDt * 9 * ((e.slowTimer || 0) > 0 ? 0.45 : 1);
          }

          if (
            isRoomEnemySyncActive &&
            e.syncId &&
            !isLocalAuthorityForEnemy(e, localEnemyAuthId, pl.x, pl.y, remotePlsForEnemyAuth)
          ) {
            continue;
          }

          const enemyNearbyIslands = collectNearbyChunkIslandsInto(
            e.x,
            e.y,
            1,
            enemyNearbyIslandsScratchRef.current
          );
          const myFaction = getEnemyFaction(e);
          const marinaPassiveToPlayer =
            myFaction === 'marina_gov' &&
            !marinaHostileToPlayer &&
            !e.provoked &&
            !e.storyMissionId;
          const enemyInSafeZone = isInSanctuaryOrSafeDomeFast(e.x, e.y);
          const skipRivalScanThisTick =
            distToPlSq > 1000000 && !e.alerted && !e.provoked && (simTick + i) % 2 === 1;
          let rivalTarget: EnemyEntity | null = null;
          if (!enemyInSafeZone && !skipRivalScanThisTick) {
            const workerRivalId =
              workerFresh && enemiesRef.current.length >= 4
                ? combatWorkerRef.current.getRivalTargetId(e.id)
                : undefined;
            if (workerRivalId !== undefined) {
              const cand = enemiesById.get(workerRivalId);
              if (cand && cand.hp > 0) rivalTarget = cand;
            } else if (!workerFresh || enemiesRef.current.length < 4) {
              rivalTarget = findHostileFactionEnemyTarget(
                e,
                enemiesRef.current,
                enemyNearbyIslands,
                myFaction === 'marina_gov' ? 540 : 430
              );
            }
          }
          let combatTargetEnemy: EnemyEntity | null = null;
          if (rivalTarget) {
            if (marinaPassiveToPlayer || factionEffectiveProtected) {
              combatTargetEnemy = rivalTarget;
            } else {
              const rDx = rivalTarget.x - e.x;
              const rDy = rivalTarget.y - e.y;
              const rivalLimit = Math.min(310, Math.sqrt(distToPlSq) * 1.18);
              if (rDx * rDx + rDy * rDy < rivalLimit * rivalLimit) {
                combatTargetEnemy = rivalTarget;
              }
            }
          }

          let targetX = combatTargetEnemy ? combatTargetEnemy.x : pl.x;
          let targetY = combatTargetEnemy ? combatTargetEnemy.y : pl.y;
          let swallowedNow = false;

          // Vision & Enemy Antenna Awareness Check (No global blind auto-chase!)
          const wasAlerted = Boolean(e.alerted);
          let hasVisualSectorSpot = false;
          if (visuallySpottedIslands.size > 0) {
            for (let ii = 0; ii < enemyNearbyIslands.length; ii++) {
              const isl = enemyNearbyIslands[ii];
              if (!visuallySpottedIslands.has(isl.id)) continue;
              const vdx = e.x - isl.x;
              const vdy = e.y - isl.y;
              const vr = isl.radius + 200;
              if (vdx * vdx + vdy * vdy <= vr * vr) {
                hasVisualSectorSpot = true;
                break;
              }
            }
          }
          const awareness = marinaPassiveToPlayer
            ? { detected: Boolean(combatTargetEnemy), viaAntenna: false }
            : evaluateEnemyAwareness(e, pl, enemyNearbyIslands, enemyDt, {
                weather: weatherRef.current,
                stealthActive: s.stealthTimer > 0,
                warActive: warRef.current.active,
                hasEnemyTarget: Boolean(combatTargetEnemy),
                hasVisualSectorSpot,
              });
          if (!wasAlerted && awareness.detected && awareness.viaAntenna && !e.isLeviathan) {
            pushPop(e.x, e.y - 22, '📡 ¡Rastreado por Antena!', '#fb7185');
          }
          if (isRoomEnemySyncActive) {
            e.targetPlayerId = combatTargetEnemy
              ? undefined
              : awareness.detected || e.provoked
                ? localEnemyAuthId
                : undefined;
          }

          // Dual AI Steering: IA Humana (Piratas/Bandidos/Marina/Gob) vs IA de Monstruos (Depredadores y Leviatanes)
          let aiSpeedMult = 1;
          if (!e.isLeviathan && !awareness.detected && !combatTargetEnemy) {
            e.aiState = 'patrol';
            e.stealProgress = 0;
            if (typeof e.homeX === 'number' && typeof e.homeY === 'number') {
              const patR =
                typeof e.territoryRadius === 'number'
                  ? Math.min(180, e.territoryRadius * 0.42)
                  : 120;
              const patAng = t.world * 0.42 + e.id * 1.15;
              targetX = e.homeX + Math.cos(patAng) * patR;
              targetY = e.homeY + Math.sin(patAng) * patR;
            } else {
              e.patrolAngle = (e.patrolAngle ?? e.id * 1.17) + enemyDt * 0.36 * (e.id % 2 === 0 ? 1 : -1);
              targetX = e.x + Math.cos(e.patrolAngle) * 120;
              targetY = e.y + Math.sin(e.patrolAngle) * 120;
            }
            aiSpeedMult = 0.54;
          } else if (e.isLeviathan && !e.provoked) {
            // Leviathan patrols deep waters away from islands unless swallowing an unshielded one
            if (e.swallowTargetIslandId) {
              const targetIsl = getIslandByIdFast(e.swallowTargetIslandId);
              let shielded = true;
              if (targetIsl) {
                shielded = false;
                for (let si = 0; si < s.islandStructures.length; si++) {
                  const st = s.islandStructures[si];
                  if (
                    st.islandId === targetIsl.id &&
                    (st.kind === 'nuclear_bunker' || (st.kind === 'settlement' && st.level >= 3))
                  ) {
                    shielded = true;
                    break;
                  }
                }
              }
              if (!targetIsl || shielded) {
                e.swallowTargetIslandId = null;
              } else {
                e.aiState = 'swallow';
                targetX = targetIsl.x;
                targetY = targetIsl.y;
                e.swallowTimer = Math.max(0, (e.swallowTimer || 0) - enemyDt);
                const sdx = targetIsl.x - e.x;
                const sdy = targetIsl.y - e.y;
                const swallowR = Math.max(85, targetIsl.radius * 0.45);
                if (sdx * sdx + sdy * sdy <= swallowR * swallowR || e.swallowTimer <= 0) {
                  swallowedNow = true;
                  e.swallowTargetIslandId = null;
                  if (!s.swallowedIslands.includes(targetIsl.id)) {
                    s.swallowedIslands.push(targetIsl.id);
                  }
                  const strandedNpcs = strandedNpcsScratchRef.current;
                  strandedNpcs.length = 0;
                  for (let wni = worldNpcsRef.current.length - 1; wni >= 0; wni--) {
                    const wn = worldNpcsRef.current[wni];
                    if (wn.islandId === targetIsl.id) {
                      strandedNpcs.push(wn);
                      worldNpcsRef.current.splice(wni, 1);
                    }
                  }
                  let hadVillage = false;
                  for (let ni = 0; ni < targetIsl.nodes.length; ni++) {
                    const nk = targetIsl.nodes[ni].kind;
                    if (nk === 'village' || nk === 'fishing_post') {
                      hadVillage = true;
                      break;
                    }
                  }
                  for (let ii = islandsRef.current.length - 1; ii >= 0; ii--) {
                    if (islandsRef.current[ii].id === targetIsl.id) islandsRef.current.splice(ii, 1);
                  }
                  for (let si = s.islandStructures.length - 1; si >= 0; si--) {
                    if (s.islandStructures[si].islandId === targetIsl.id) s.islandStructures.splice(si, 1);
                  }
                  for (let fpi = s.farmPlots.length - 1; fpi >= 0; fpi--) {
                    if (s.farmPlots[fpi].islandId === targetIsl.id) s.farmPlots.splice(fpi, 1);
                  }
                  for (let ani = animalsRef.current.length - 1; ani >= 0; ani--) {
                    if (animalsRef.current[ani].islandId === targetIsl.id) animalsRef.current.splice(ani, 1);
                  }

                  // Spawn Rescue Lifeboat (Barco Salvavidas) carrying NPCs & villagers to nearest intact island
                  let destIsl: IslandEntity | undefined;
                  let bestDestSq = Infinity;
                  for (let ii = 0; ii < islandsRef.current.length; ii++) {
                    const cand = islandsRef.current[ii];
                    const ddx = cand.x - targetIsl.x;
                    const ddy = cand.y - targetIsl.y;
                    const dSq = ddx * ddx + ddy * ddy;
                    if (dSq < bestDestSq) {
                      bestDestSq = dSq;
                      destIsl = cand;
                    }
                  }
                  let rescueLine = '';
                  if (destIsl) {
                    const passengers: RescueBoatEntity['passengers'] = [];
                    for (let spi = 0; spi < strandedNpcs.length; spi++) {
                      const wn = strandedNpcs[spi];
                      passengers.push({
                        id: wn.id,
                        name: wn.name,
                        color: wn.color,
                        hatColor: wn.hatColor,
                        role: wn.role,
                        title: wn.title,
                        specialty: wn.specialty,
                        greeting: wn.greeting,
                      });
                    }
                    if (hadVillage || passengers.length === 0) {
                      passengers.push({
                        name: `Colono de ${targetIsl.name}`,
                        color: targetIsl.cultureColor || '#38bdf8',
                        hatColor: '#fde047',
                      });
                    }
                    if (passengers.length < 2) {
                      passengers.push({
                        name: `Vigía de ${targetIsl.name}`,
                        color: '#fb923c',
                        hatColor: '#f8fafc',
                      });
                    }
                    const angToDest = Math.atan2(
                      destIsl.y - targetIsl.y,
                      destIsl.x - targetIsl.x
                    );
                    const dropX =
                      destIsl.x + Math.cos(angToDest + Math.PI) * Math.max(30, destIsl.radius * 0.65);
                    const dropY =
                      destIsl.y + Math.sin(angToDest + Math.PI) * Math.max(30, destIsl.radius * 0.65);
                    rescueBoatsRef.current.push({
                      id: eid++,
                      sourceIslandId: targetIsl.id,
                      sourceIslandName: targetIsl.name,
                      targetIslandId: destIsl.id,
                      targetIslandName: destIsl.name,
                      x: targetIsl.x + Math.cos(angToDest) * (targetIsl.radius * 0.55),
                      y: targetIsl.y + Math.sin(angToDest) * (targetIsl.radius * 0.55),
                      targetX: dropX,
                      targetY: dropY,
                      angle: angToDest,
                      passengers,
                      life: 90,
                    });
                    rescueLine = ` Un Barco Salvavidas zarpó con ${passengers.length} sobrevivientes rumbo a ${destIsl.name}.`;
                    pushPop(
                      targetIsl.x,
                      targetIsl.y - 34,
                      `🛟 Salvavidas → ${destIsl.name}`,
                      '#fb923c'
                    );
                  }

                  if (pointInIsland(pl.x, pl.y, targetIsl)) {
                    pl.onIsland = false;
                    pl.inShelter = false;
                    pl.swimming = !pl.onRaft;
                    pushPop(pl.x, pl.y - 26, '🌊 ¡Isla devorada!', '#22d3ee');
                  }
                  for (let k = 0; k < 4; k++) {
                    splashesRef.current.push({
                      x: targetIsl.x + (Math.random() - 0.5) * targetIsl.radius * 0.6,
                      y: targetIsl.y + (Math.random() - 0.5) * targetIsl.radius * 0.6,
                      life: 0.9,
                      maxLife: 0.9,
                      maxRadius: targetIsl.radius * 0.8,
                    });
                  }
                  t.shake = 1.0;
                  sfx.explosion(s.sound);
                  showToast(
                    destIsl
                      ? `🕳️ ¡El Rey del Mar tragó ${targetIsl.name}! 🛟 Barco Salvavidas rumbo a ${destIsl.name}`
                      : `🕳️ ¡El Rey del Mar se tragó por completo la isla ${targetIsl.name}!`
                  );
                  const swallowArticle: NewsArticle = {
                    id: `swallow_${Date.now()}`,
                    category: 'PORTADA',
                    headline: `¡Rey del Mar colosal devora la isla ${targetIsl.name}!`,
                    body: `Testigos vieron emerger un coloso marino que hundió ${targetIsl.name} bajo las olas del Horizonte.${rescueLine} Solo un Búnker o Buque Nuclear puede hacerles frente.`,
                    day: s.dayCount,
                  };
                  s.newspaper.articles.unshift(swallowArticle);
                  s.newspaper.unread = true;
                  pushRoomNewsArticleIfConnected(swallowArticle);
                  saveState(s);
                  uiDirtyRef.current = true;
                }
              }
            }
            if (!e.swallowTargetIslandId && !swallowedNow) {
              e.aiState = 'patrol';
              const orbitAng = t.world * 0.25 + e.id;
              let avoidX = 0;
              let avoidY = 0;
              for (let ii = 0; ii < enemyNearbyIslands.length; ii++) {
                const isl = enemyNearbyIslands[ii];
                const dxI = e.x - isl.x;
                const dyI = e.y - isl.y;
                const safeR = isl.radius + e.radius + 115;
                const dISq = dxI * dxI + dyI * dyI;
                if (dISq < safeR * safeR) {
                  const dI = Math.sqrt(dISq) || 1;
                  const strength = (safeR - dI) / safeR;
                  avoidX += (dxI / dI) * 260 * strength;
                  avoidY += (dyI / dI) * 260 * strength;
                }
              }
              targetX = e.x + Math.cos(orbitAng) * 90 + avoidX;
              targetY = e.y + Math.sin(orbitAng) * 90 + avoidY;
            }
          } else if (e.isBandit) {
            if (!combatTargetEnemy && e.isThief && !e.stolenBag && !factionEffectiveProtected) {
              const rDx = raft.x - e.x;
              const rDy = raft.y - e.y;
              const stealLimit = halfRaft + e.radius + 16;
              if (rDx * rDx + rDy * rDy <= stealLimit * stealLimit) {
                if (e.stealProgress === 0) {
                  sfx.stealAlert(s.sound);
                  pushPop(e.x, e.y - 24, '¡Intentando robar!', '#fde047');
                }
                e.stealProgress += enemyDt;
                if (e.stealProgress >= 3.0) {
                  e.stealProgress = 0;
                  let chosen: ResourceKey = 'mad';
                  for (let si = 0; si < STEAL_RESOURCE_OPTIONS.length; si++) {
                    const rk = STEAL_RESOURCE_OPTIONS[si];
                    if (s.resources[rk] >= 2) {
                      chosen = rk;
                      break;
                    }
                  }
                  const amt = Math.min(3, Math.max(1, s.resources[chosen]));
                  s.resources[chosen] = Math.max(0, s.resources[chosen] - amt);
                  e.stolenBag = { key: chosen, amount: amt };
                  sfx.stealAlert(s.sound);
                  pushComic(e.name, '¡Gracias por el botín, pringao!', e.x, e.y, '#fbbf24');
                  showToast(`¡Un bandido robó ${amt} ${chosen.toUpperCase()} de tu navío!`);
                }
              } else {
                e.stealProgress = Math.max(0, e.stealProgress - enemyDt * 1.5);
              }
            }

            const workerNearbyAllies = workerFresh
              ? combatWorkerRef.current?.getNearbyAlliesCount(e.id)
              : undefined;
            const pirateSteer = computePirateHumanAi(e, enemyDt, {
              pl,
              targetPos: combatTargetEnemy ? { x: combatTargetEnemy.x, y: combatTargetEnemy.y } : null,
              raft,
              halfRaft,
              protectedNow: factionEffectiveProtected,
              allEnemies: enemiesRef.current,
              nearbyAlliesHint: workerNearbyAllies,
              state: s,
              worldTime: t.world,
            });
            targetX = pirateSteer.targetX;
            targetY = pirateSteer.targetY;
            aiSpeedMult = pirateSteer.speedMult;
            if (pirateSteer.barkText) {
              pushComic(e.name, pirateSteer.barkText, e.x, e.y - 10, pirateSteer.barkColor || '#fca5a5');
            }
          } else {
            const monsterSteer = computeSeaMonsterAi(e, enemyDt, {
              pl,
              targetPos: combatTargetEnemy ? { x: combatTargetEnemy.x, y: combatTargetEnemy.y } : null,
              raft,
              protectedNow: factionEffectiveProtected,
              state: s,
              worldTime: t.world,
            });
            targetX = monsterSteer.targetX;
            targetY = monsterSteer.targetY;
            aiSpeedMult = monsterSteer.speedMult;
          }

          if ((e.slowTimer || 0) > 0) aiSpeedMult *= 0.42;

          const dxE = targetX - e.x;
          const dyE = targetY - e.y;
          const distSq = dxE * dxE + dyE * dyE;
          const stopDist =
            e.kind === 'bandit_gunner' && !factionEffectiveProtected && e.aiState !== 'flank' && e.aiState !== 'flee'
              ? 185
              : e.radius + 10;

          if (ccLocked) {
            e.vx = 0;
            e.vy = 0;
          } else if (distSq > stopDist * stopDist) {
            const dist = Math.sqrt(distSq) || 1;
            const leviSpd = e.swallowTargetIslandId ? 76 : 42;
            const spd = (e.isLeviathan && !e.provoked ? leviSpd : e.speed) * aiSpeedMult;
            e.vx = (dxE / dist) * spd;
            e.vy = (dyE / dist) * spd;
            e.x += e.vx * enemyDt;
            e.y += e.vy * enemyDt;
          }

          if (e.bountyId) {
            for (let bi = 0; bi < s.pirateBounties.length; bi++) {
              const pb = s.pirateBounties[bi];
              if (pb.id === e.bountyId) {
                pb.targetX = e.x;
                pb.targetY = e.y;
                break;
              }
            }
          }

          if (e.isAquatic) {
            if (!(e.isLeviathan && e.swallowTargetIslandId)) {
              const pad = e.isLeviathan && !e.provoked ? e.radius + 65 : e.radius + 4;
              const boundedMonster = resolveNearbyIslandBoundary(e.x, e.y, pad);
              e.x = boundedMonster.x;
              e.y = boundedMonster.y;
            }
            e.onLand = false;

            // Collide sea monsters with Player Raft/Warship hull!
            if (!(s.raft.damagedMode && s.raft.level < 7)) {
              const hullHit = resolveRaftBoatCollision(
                e.x,
                e.y,
                e.radius + 2,
                raft.x,
                raft.y,
                halfRaft
              );
              e.x = hullHit.x;
              e.y = hullHit.y;

              if (!ccLocked && hullHit.collided && e.isLargeMonster && e.cd <= 0 && !factionEffectiveProtected) {
                if (!e.isLeviathan || e.provoked) {
                  if (barrierActiveRef.current && pl.onRaft) {
                    e.cd = 1.2;
                    emitBarrierBlockFeedback(raft.x, raft.y);
                  } else {
                    e.cd = e.isLeviathan ? 1.5 : 1.8;
                    const shieldMult =
                      (s.craftedTech.includes('tech_escudo') ? 0.6 : 1) *
                      (hasWarshipPassive(s, 'wp_blindaje_titanio') ? 0.8 : 1) *
                      (1 - Math.min(0.48, (s.raft.shieldLevel || 0) * 0.12));
                    const hullDmg = Math.max(4, Math.round(e.dmg * 1.15 * shieldMult));
                    s.raft.hp = Math.max(0, s.raft.hp - hullDmg);
                    raft.hp = s.raft.hp;
                    t.shake = 0.85;
                    sfx.hurt(s.sound);
                    pushPop(raft.x, raft.y - 26, `-${hullDmg} Casco`, '#f97316');
                    if (Math.random() < 0.35) {
                      shiftWorldNpcMoods(s, 'hull_hit');
                    }

                    if (s.raft.hp <= 0) {
                      s.raft.damagedMode = true;
                      raft.damagedMode = true;
                      if (s.raft.level >= 7) {
                        showToast('¡Buque de Guerra averiado! No se hunde, pero debes reparar el casco');
                      } else {
                        pl.piloting = false;
                        pl.x = raft.x + halfRaft + 28;
                        showToast('¡El monstruo destruyó tu balsa! Nada y repárala');
                      }
                    }
                  }
                }
              }
            }
          } else {
            // Island Faction Access Enforcement for AI units (Marina/Gov cannot enter Pirate islands; Pirates cannot enter Marina/Gov islands; Nobody fights inside Neutral Safe Zones)
            const accessRes = resolveIslandFactionAccessForEnemy(e, enemyNearbyIslands);
            if (accessRes.blocked && accessRes.island && e.cd <= 0) {
              if (accessRes.blockedByControl === 'marina_gov' && myFaction === 'pirate') {
                e.cd = 1.6;
                e.hp -= 18;
                syncRoomEnemyDamage(e, 18);
                e.hitT = 0.14;
                pushPop(e.x, e.y - 18, '⚓ Defensa Marina -18', '#60a5fa');
                if (t.factionSkirmishLogCd <= 0) {
                  t.factionSkirmishLogCd = 24;
                  logWorldEvent(s, 'marina', `Defensas de La Marina rechazaron piratas en ${accessRes.island.name}`);
                }
              } else if (accessRes.blockedByControl === 'pirate' && myFaction === 'marina_gov') {
                e.cd = 1.6;
                e.hp -= 18;
                syncRoomEnemyDamage(e, 18);
                e.hitT = 0.14;
                pushPop(e.x, e.y - 18, '🏴‍☠️ Defensa Pirata -18', '#fb7185');
                if (t.factionSkirmishLogCd <= 0) {
                  t.factionSkirmishLogCd = 24;
                  logWorldEvent(s, 'combat', `Piratas de ${accessRes.island.name} repelieron a fuerzas de ${e.kind === 'gov_agent' ? 'Gobierno Mundial' : 'La Marina'}`);
                }
              }
            }

            e.onLand = Boolean(findIslandContainingPoint(e.x, e.y));
            if (e.isBandit && !combatTargetEnemy) {
              if (!e.onLand && !e.boardedRaft) {
                const hDx = e.x - raft.x;
                const hDy = e.y - raft.y;
                const boardR = halfRaft + e.radius + 14;
                if (hDx * hDx + hDy * hDy <= boardR * boardR && !s.raft.damagedMode && !playerInSafeZone) {
                  // Realistic Pirate Boarding: Anchor boat alongside hull and step onto deck!
                  const ang = Math.atan2(raft.y - e.y, raft.x - e.x);
                  e.parkedBoat = { x: e.x, y: e.y, angle: ang };
                  e.boardedRaft = true;
                  e.x = raft.x + Math.cos(ang + Math.PI) * (halfRaft * 0.72);
                  e.y = raft.y + Math.sin(ang + Math.PI) * (halfRaft * 0.72);
                  pushPop(e.x, e.y - 20, '¡Abordaje!', '#fb7185');
                } else {
                  const boatBound = resolveRaftBoatCollision(
                    e.x,
                    e.y,
                    e.radius + 6,
                    raft.x,
                    raft.y,
                    halfRaft
                  );
                  e.x = boatBound.x;
                  e.y = boatBound.y;
                }
              } else if (e.boardedRaft) {
                // If player moves far off the raft onto land, unboard cleanly
                const uDx = e.x - raft.x;
                const uDy = e.y - raft.y;
                const unboardR = halfRaft + 70;
                if (uDx * uDx + uDy * uDy > unboardR * unboardR) {
                  e.boardedRaft = false;
                  e.parkedBoat = null;
                }
              }
            }

            // Solid island structures & fortified compound walls block ground enemies; enemies attack walls/buildings blocking them
            const eStHit = resolveSolidStructureCollision(
              e.x,
              e.y,
              e.radius,
              s.islandStructures,
              s.ageTier || 1
            );
            if (eStHit.collided && eStHit.hitStructure) {
              e.x = eStHit.x;
              e.y = eStHit.y;
              if (e.cd <= 0 && !enemyInSafeZone) {
                e.cd = 1.25;
                const stTarget = eStHit.hitStructure;
                stTarget.hp = Math.max(0, (stTarget.hp ?? 240) - e.dmg);
                pushPop(stTarget.x, stTarget.y - 18, `-${e.dmg} Estructura`, '#fb7185');
                if (stTarget.hp <= 0) {
                  showToast('⚠️ ¡Una estructura de tu isla ha caído! Repárala desde el menú');
                }
              }
            }
            const eWallHit = resolveCompoundWallCollision(
              e.x,
              e.y,
              e.radius,
              compoundWallsRef.current,
              enemyNearbyIslands,
              s
            );
            if (eWallHit.collided) {
              e.x = eWallHit.x;
              e.y = eWallHit.y;
            }
          }

          // Repel enemies gently outside 94px of any standing friendly Santuario/Cuartel/Bunker safe dome
          for (let fi = 0; fi < friendlySafeDomes.length; fi++) {
            const st = friendlySafeDomes[fi];
            const sdx = e.x - st.x;
            const sdy = e.y - st.y;
            const domeR = 94 + e.radius;
            const sdSq = sdx * sdx + sdy * sdy;
            if (sdSq < domeR * domeR) {
              const sd = Math.sqrt(sdSq) || 1;
              e.x = st.x + (sdx / sd) * domeR;
              e.y = st.y + (sdy / sd) * domeR;
            }
          }

          // Enforce boss/semi-boss territorial tether (never leave home territory)
          let playerInsideBossTerritory = true;
          if (
            typeof e.homeX === 'number' &&
            typeof e.homeY === 'number' &&
            typeof e.territoryRadius === 'number' &&
            !e.bountyId &&
            !e.storyMissionId
          ) {
            const dxHome = e.x - e.homeX;
            const dyHome = e.y - e.homeY;
            const dHomeSq = dxHome * dxHome + dyHome * dyHome;
            const terrSq = e.territoryRadius * e.territoryRadius;
            if (dHomeSq > terrSq) {
              const dHome = Math.sqrt(dHomeSq) || 1;
              e.x = e.homeX + (dxHome / dHome) * e.territoryRadius;
              e.y = e.homeY + (dyHome / dHome) * e.territoryRadius;
            }
            const plHomeDx = pl.x - e.homeX;
            const plHomeDy = pl.y - e.homeY;
            playerInsideBossTerritory = plHomeDx * plHomeDx + plHomeDy * plHomeDy <= terrSq;
          }

          const stillInSafe =
            enemyInSafeZone || (!ccLocked && e.cd <= 0 && isInSanctuaryOrSafeDomeFast(e.x, e.y));

          // Ranged Attacks & Marina Rank / Gov Agent Specials (vs hostile faction enemy OR vs player)
          const hasMarinaOrGovSpecial =
            e.kind === 'marine_vice_admiral' ||
            e.kind === 'marine_admiral' ||
            e.kind === 'marine_fleet_admiral' ||
            e.kind === 'gov_agent';
          if (
            !ccLocked &&
            !stillInSafe &&
            (combatTargetEnemy || (myFaction !== 'revolutionary' && !marinaPassiveToPlayer && !factionEffectiveProtected && playerInsideBossTerritory)) &&
            (e.kind === 'bandit_gunner' || e.rangedShotKind || hasMarinaOrGovSpecial) &&
            distSq < 115600 &&
            e.cd <= 0
          ) {
            const tx = combatTargetEnemy ? combatTargetEnemy.x : pl.x;
            const ty = combatTargetEnemy ? combatTargetEnemy.y : pl.y;
            const ang = Math.atan2(ty - e.y, tx - e.x);

            if (e.kind === 'marine_admiral') {
              e.cd = 1.9;
              for (let bIdx = 0; bIdx < ADMIRAL_SHOT_OFFSETS.length; bIdx++) {
                const offset = ADMIRAL_SHOT_OFFSETS[bIdx];
                projectilesRef.current.push({
                  id: eid++,
                  fromPlayer: false,
                  faction: myFaction,
                  sourceEnemyId: e.id,
                  kind: 'enemy_shot',
                  x: e.x,
                  y: e.y,
                  vx: Math.cos(ang + offset) * 320,
                  vy: Math.sin(ang + offset) * 320,
                  dmg: Math.round(e.dmg * 0.9),
                  life: 1.55,
                  color: ADMIRAL_SHOT_COLORS[bIdx],
                });
              }
              pushPop(e.x, e.y - 24, '❄️🌋✨ ¡Justicia Elemental!', '#fde047');
            } else if (e.kind === 'marine_fleet_admiral') {
              e.cd = 1.75;
              for (let bIdx = 0; bIdx < FLEET_ADMIRAL_OFFSETS.length; bIdx++) {
                const offset = FLEET_ADMIRAL_OFFSETS[bIdx];
                projectilesRef.current.push({
                  id: eid++,
                  fromPlayer: false,
                  faction: myFaction,
                  sourceEnemyId: e.id,
                  kind: 'enemy_shot',
                  x: e.x,
                  y: e.y,
                  vx: Math.cos(ang + offset) * 340,
                  vy: Math.sin(ang + offset) * 340,
                  dmg: Math.round(e.dmg * 0.85),
                  life: 1.6,
                  color: '#facc15',
                });
              }
              pushPop(e.x, e.y - 24, '⚓ ¡Salva Absoluta!', '#facc15');
            } else if (e.kind === 'marine_vice_admiral') {
              e.cd = 1.85;
              for (let bIdx = 0; bIdx < VICE_ADMIRAL_OFFSETS.length; bIdx++) {
                const offset = VICE_ADMIRAL_OFFSETS[bIdx];
                projectilesRef.current.push({
                  id: eid++,
                  fromPlayer: false,
                  faction: myFaction,
                  sourceEnemyId: e.id,
                  kind: 'enemy_shot',
                  x: e.x,
                  y: e.y,
                  vx: Math.cos(ang + offset) * 310,
                  vy: Math.sin(ang + offset) * 310,
                  dmg: Math.round(e.dmg * 0.85),
                  life: 1.45,
                  color: '#38bdf8',
                });
              }
            } else if (e.kind === 'gov_agent') {
              e.cd = 1.5;
              if (distSq > 9025) {
                e.x += Math.cos(ang) * 44;
                e.y += Math.sin(ang) * 44;
                pushPop(e.x, e.y - 20, '🕶️ ¡Soru!', '#fbbf24');
              }
              projectilesRef.current.push({
                id: eid++,
                fromPlayer: false,
                faction: myFaction,
                sourceEnemyId: e.id,
                kind: 'enemy_shot',
                x: e.x,
                y: e.y,
                vx: Math.cos(ang) * 390,
                vy: Math.sin(ang) * 390,
                dmg: Math.round(e.dmg * 0.95),
                life: 1.35,
                color: '#fb7185',
              });
            } else {
              e.cd = e.rangedShotKind ? 2.1 : 1.65;
              const shotColor =
                e.rangedShotKind === 'shock'
                  ? '#22d3ee'
                  : e.rangedShotKind === 'sonic'
                    ? '#e879f9'
                    : e.rangedShotKind === 'void'
                      ? '#a855f7'
                      : e.rangedShotKind === 'necrotic'
                        ? '#a3e635'
                        : '#fb7185';
              projectilesRef.current.push({
                id: eid++,
                fromPlayer: false,
                faction: myFaction,
                sourceEnemyId: e.id,
                kind: 'enemy_shot',
                x: e.x,
                y: e.y,
                vx: Math.cos(ang) * 290,
                vy: Math.sin(ang) * 290,
                dmg: e.dmg,
                life: 1.5,
                color: shotColor,
              });
            }
          }

          // Cross-Faction Melee Combat (Pirates <-> Marina/Gov <-> Monsters)
          if (
            !ccLocked &&
            !stillInSafe &&
            combatTargetEnemy &&
            combatTargetEnemy.hp > 0 &&
            e.cd <= 0
          ) {
            const cDx = combatTargetEnemy.x - e.x;
            const cDy = combatTargetEnemy.y - e.y;
            const cReach = e.radius + combatTargetEnemy.radius + 16;
            if (cDx * cDx + cDy * cDy <= cReach * cReach) {
              e.cd = 1.05;
              combatTargetEnemy.hp -= e.dmg;
              syncRoomEnemyDamage(combatTargetEnemy, e.dmg);
              combatTargetEnemy.hitT = 0.14;
              combatTargetEnemy.provoked = true;
              pushPop(
                combatTargetEnemy.x,
                combatTargetEnemy.y - 18,
                `-${e.dmg}`,
                myFaction === 'marina_gov' ? '#60a5fa' : myFaction === 'pirate' ? '#fb7185' : '#a855f7'
              );
              if (distToPlSq < 270400) sfx.hit(s.sound);
              if (t.factionSkirmishLogCd <= 0) {
                t.factionSkirmishLogCd = 24;
                logWorldEvent(
                  s,
                  myFaction === 'marina_gov' || getEnemyFaction(combatTargetEnemy) === 'marina_gov' ? 'marina' : 'combat',
                  `Choque entre facciones: ${e.name} combatió contra ${combatTargetEnemy.name}`
                );
              }
            }
          }

          // Small monsters CANNOT hurt player while player is standing aboard the raft!
          const blockedByRaftDeck = e.isAquatic && !e.isLargeMonster && pl.onRaft;
          const meleeReach = e.radius + 15;
          const currPlDx = pl.x - e.x;
          const currPlDy = pl.y - e.y;
          if (
            !ccLocked &&
            !stillInSafe &&
            !combatTargetEnemy &&
            myFaction !== 'revolutionary' &&
            !marinaPassiveToPlayer &&
            !factionEffectiveProtected &&
            !blockedByRaftDeck &&
            (!e.isLeviathan || e.provoked) &&
            currPlDx * currPlDx + currPlDy * currPlDy <= meleeReach * meleeReach &&
            e.cd <= 0 &&
            pl.invT <= 0
          ) {
            if (barrierActiveRef.current) {
              e.cd = 1.0;
              emitBarrierBlockFeedback(pl.x, pl.y);
            } else {
              e.cd = 1.05;
              const hakiDef = getHakiBonuses(s);
              if (hakiDef.dodgeChance > 0 && Math.random() < hakiDef.dodgeChance) {
                pl.invT = 0.4;
                sfx.dash(s.sound);
                pushPop(pl.x, pl.y - 24, '👁️ ¡Observación!', '#38bdf8');
              } else {
                pl.invT = 0.55;
                lastCombatDamageAtRef.current = Date.now();
                const totalRed = computeSoftCappedDefenseReduction(
                  (hasDestiny(s, 'abordaje_t4') ? DESTINY_MODIFIERS.abordaje_t4_dmgRed : 0) +
                    relicStats.damageReduction +
                    hakiDef.damageReduction
                );
                const dmgTaken = Math.max(1, Math.round(e.dmg * (1 - totalRed) * perf.defenseMult));
                s.hp = Math.max(0, s.hp - dmgTaken);
                const dmgRatio = dmgTaken / Math.max(1, s.maxHp);
                const dmgMood = registerPlayerDamageMood(s, dmgRatio);
                if (dmgMood.newMoodAlert) showToast(dmgMood.newMoodAlert);
                const sitDmgEnemy = registerCombatActionIntensity(s, { tookDamageRatio: dmgRatio });
                if (sitDmgEnemy.alert) {
                  showToast(sitDmgEnemy.alert);
                  pushPop(pl.x, pl.y - 30, sitDmgEnemy.alert.split('!')[0] + '!', sitDmgEnemy.color || '#f43f5e');
                }
                t.shake = 0.75;
                sfx.hurt(s.sound);
                pushPop(pl.x, pl.y - 20, `-${dmgTaken} HP`, '#fb7185');
                if (s.hp <= 0) {
                  triggerPlayerDeath(
                    e.isLeviathan ? 'leviathan' : e.isBandit ? 'pirate' : 'enemy',
                    e.name
                  );
                  break;
                }
                uiDirtyRef.current = true;
              }
            }
          }
        }

        if (isRoomEnemySyncActive) {
          const isAuthFn = (en: EnemyEntity) =>
            isLocalAuthorityForEnemy(en, localEnemyAuthId, pl.x, pl.y, remotePlsForEnemyAuth);
          roomEnemiesCoordRef.current.stepNonAuthorityInterpolation(
            enemiesRef.current,
            dt,
            isAuthFn
          );
          const posUpdates = roomEnemiesCoordRef.current.collectOwnedPositionUpdates(
            enemiesRef.current,
            localEnemyAuthId,
            pl.x,
            pl.y,
            isAuthFn
          );
          if (posUpdates) {
            multiplayerClientRef.current?.sendRoomEnemyPositions(posUpdates);
          }
          const nowMs = performance.now();
          if (nowMs - lastRoomEnemySyncCheckAtRef.current >= 250) {
            lastRoomEnemySyncCheckAtRef.current = nowMs;
            const toRegister = roomEnemiesCoordRef.current.collectUnsyncedNearbyEnemies(
              enemiesRef.current,
              localEnemyAuthId,
              pl.x,
              pl.y
            );
            if (toRegister.length > 0) {
              multiplayerClientRef.current?.syncRoomEnemies(toRegister);
            }
          }
        }

        // Throttled background AI cache step for nearest active threat (3.2s cadence, zero render cost)
        const nowAiMs = performance.now();
        if (
          enemiesRef.current.length > 0 &&
          nowAiMs - lastBgAiCacheAtRef.current >= 3200
        ) {
          lastBgAiCacheAtRef.current = nowAiMs;
          let nearestThreat: EnemyEntity | null = null;
          let nearestD2 = 950 * 950;
          for (const en of enemiesRef.current) {
            if (en.hp <= 0) continue;
            const d2 = (en.x - pl.x) * (en.x - pl.x) + (en.y - pl.y) * (en.y - pl.y);
            if (d2 < nearestD2) {
              nearestD2 = d2;
              nearestThreat = en;
            }
          }
          if (nearestThreat && gameAdapterRef.current) {
            const c = getChunkCoords(pl.x, pl.y);
            void gameAdapterRef.current.stepEntityAiHybrid(
              nearestThreat.syncId || nearestThreat.kind,
              {
                day: s.dayCount,
                weather: weatherRef.current,
                x: nearestThreat.x,
                y: nearestThreat.y,
                kind: nearestThreat.kind,
              },
              16,
              { priority: 'high', sectorKey: `${c.cx},${c.cy}` }
            );
          }
        }

        // Physical World Pirate Bot Ships & Sabo (Alba Libre) simulation
        safeSubsystemRun(undefined, () => {
          const isRoomBotSync = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
          const isBotLeader =
            !isRoomBotSync || multiplayerClientRef.current?.isRoomBotLeader() !== false;

          if (!isBotLeader) {
            botShipsDtAccRef.current = 0;
            roomWorldSyncRef.current.interpolateNonLeaderBots(
              worldBotShipsRef.current.getShips(),
              dt
            );
          } else {
            botShipsDtAccRef.current += dt;
            const botShipsList = worldBotShipsRef.current.getShips();
            let hasNearOrActiveBotShip = botShipsList.length === 0;
            const botNearSq = 1960000; // 1400^2
            const camBotX = camRef.current.x;
            const camBotY = camRef.current.y;
            for (let bsi = 0; bsi < botShipsList.length; bsi++) {
              const bs = botShipsList[bsi];
              if (bs.combatTargetPlayer || bs.hitT > 0) {
                hasNearOrActiveBotShip = true;
                break;
              }
              const bx =
                (bs.onLand || bs.garrisoned) && bs.landAnchorX !== undefined ? bs.landAnchorX : bs.x;
              const by =
                (bs.onLand || bs.garrisoned) && bs.landAnchorY !== undefined ? bs.landAnchorY : bs.y;
              const plDx = bx - pl.x;
              const plDy = by - pl.y;
              if (plDx * plDx + plDy * plDy <= botNearSq) {
                hasNearOrActiveBotShip = true;
                break;
              }
              const cmDx = bx - camBotX;
              const cmDy = by - camBotY;
              if (cmDx * cmDx + cmDy * cmDy <= botNearSq) {
                hasNearOrActiveBotShip = true;
                break;
              }
            }
            const botStride = adaptiveProfile.botTickStride;
            const shouldStepBotShips = hasNearOrActiveBotShip
              ? !lowOverheadActive || simTick % Math.max(2, botStride) === 0
              : simTick % Math.max(2, botStride) === 0;
            if (shouldStepBotShips) {
              const botDt = botShipsDtAccRef.current;
              botShipsDtAccRef.current = 0;
              const botStep = worldBotShipsRef.current.step(
                botDt,
                s,
                pl.x,
                pl.y,
                enemiesRef.current,
                islandsRef.current,
                raftRef.current,
                weatherRef.current,
                () => eid++,
                playerInSafeZone,
                workerFresh ? combatWorkerRef.current?.getBotTargetsMap() : undefined,
                enemiesById
              );
            if (botStep.projectiles && botStep.projectiles.length > 0) {
              for (const bProj of botStep.projectiles) {
                projectilesRef.current.push(bProj);
                explosionsRef.current.push({
                  x: bProj.x,
                  y: bProj.y,
                  radius: 14,
                  life: 0.22,
                  maxLife: 0.22,
                  color: 'rgba(251, 146, 60, 0.55)',
                });
              }
            }
            if (botStep.cannonAlerts && botStep.cannonAlerts.length > 0) {
              const nowMs = performance.now();
              for (const cAl of botStep.cannonAlerts) {
                pushPop(cAl.x, cAl.y - 26, '💣 ¡Fuego Hostil!', '#fb7185');
              }
              if (nowMs - lastBotCannonWarnAtRef.current >= 5500) {
                lastBotCannonWarnAtRef.current = nowMs;
                showToast(`⚔️ ${botStep.cannonAlerts[0].botName} abrió fuego contra tu navío`);
              }
            }
            if (botStep.clanJoinedEvents.length > 0 || botStep.clanLeftEvents.length > 0) {
              for (const ev of botStep.clanJoinedEvents) {
                showToast(`🤝 [${ev.clanTag}] ${ev.botName} decidió unirse a tu clan por voluntad propia`);
              }
              for (const ev of botStep.clanLeftEvents) {
                showToast(`⛵ ${ev.botName} dejó tu clan para trazar su propio rumbo`);
              }
              if (inMultiplayerRoomRef.current && s.clan.roomClanId) {
                multiplayerClientRef.current?.syncRoomClanBots(
                  s.clan.roomClanId,
                  s.clan.botMemberIds || [],
                  s.clan.botMemberNames || []
                );
              }
              uiDirtyRef.current = true;
            }
            for (const killEv of botStep.combatKillEvents) {
              pushPop(killEv.x, killEv.y - 16, `⚔️ ${killEv.botName}`, '#34d399');
            }
            if (botStep.builtStructures && botStep.builtStructures.length > 0) {
              for (const bEv of botStep.builtStructures) {
                pushPop(
                  bEv.structure.x,
                  bEv.structure.y - 20,
                  bEv.upgraded ? `🔨 ${bEv.shipName.split(' ')[0]} mejoró base` : `🏗️ ${bEv.shipName.split(' ')[0]} construyó`,
                  '#38bdf8'
                );
                if (inMultiplayerRoomRef.current) {
                  roomTeamAgentRef.current.publishStructureDelta(
                    multiplayerClientRef.current,
                    bEv.structure,
                    bEv.shipName,
                    s.clan.founded ? s.clan.roomClanId || undefined : undefined
                  );
                }
              }
              uiDirtyRef.current = true;
            }
            if (botStep.playerHitEvents && botStep.playerHitEvents.length > 0) {
              for (const pHit of botStep.playerHitEvents) {
                if (pl.invT > 0 || pl.inShelter || playerInSafeZone) continue;
                if (barrierActiveRef.current) {
                  emitBarrierBlockFeedback(pl.x, pl.y);
                  continue;
                }
                const hakiDefBot = getHakiBonuses(s);
                if (hakiDefBot.dodgeChance > 0 && Math.random() < hakiDefBot.dodgeChance) {
                  pl.invT = 0.35;
                  sfx.dash(s.sound);
                  pushPop(pl.x, pl.y - 24, '👁️ ¡Observación!', '#38bdf8');
                  continue;
                }
                pl.invT = 0.45;
                lastCombatDamageAtRef.current = Date.now();
                const totalRed = computeSoftCappedDefenseReduction(
                  (hasDestiny(s, 'abordaje_t4') ? DESTINY_MODIFIERS.abordaje_t4_dmgRed : 0) +
                    relicStats.damageReduction +
                    hakiDefBot.damageReduction
                );
                const dmgTaken = Math.max(1, Math.round(pHit.rawDmg * (1 - totalRed) * perf.defenseMult));
                s.hp = Math.max(0, s.hp - dmgTaken);
                t.shake = Math.max(t.shake, 0.55);
                sfx.hurt(s.sound);
                pushPop(pl.x, pl.y - 22, `-${dmgTaken} ${pHit.botName.split(' ')[0]}`, '#fb7185');
                uiDirtyRef.current = true;
                if (s.hp <= 0) {
                  triggerPlayerDeath('pirate', pHit.botName);
                  break;
                }
              }
            }
            if (botStep.structureDamageEvents && botStep.structureDamageEvents.length > 0) {
              for (const sEv of botStep.structureDamageEvents) {
                pushPop(
                  sEv.x,
                  sEv.y - 20,
                  sEv.destroyed
                    ? `💥 ${sEv.botName.split(' ')[0]} destruyó estructura`
                    : `⚔️ ${sEv.botName.split(' ')[0]} ataca base`,
                  sEv.destroyed ? '#f43f5e' : '#fb923c'
                );
                if (isRoomBotSync) {
                  let matchedSt: IslandStructure | undefined;
                  for (let si = 0; si < s.islandStructures.length; si++) {
                    if (s.islandStructures[si].id === sEv.structureId) {
                      matchedSt = s.islandStructures[si];
                      break;
                    }
                  }
                  roomTeamAgentRef.current.publishWorldDelta(multiplayerClientRef.current, {
                    id: sEv.structureId,
                    kind: 'structure',
                    islandId: sEv.islandId,
                    x: sEv.x,
                    y: sEv.y,
                    hp: sEv.destroyed ? 0 : Math.round(matchedSt?.hp ?? 180),
                    maxHp: Math.round(matchedSt?.maxHp ?? 220),
                    depleted: sEv.destroyed,
                    structureKind: sEv.structureKind,
                    structureLevel: matchedSt?.level ?? 1,
                    updatedBy: sEv.botName,
                  });
                }
                if (sEv.destroyed) {
                  showToast(`🏴‍☠️ ${sEv.botName} destruyó tu ${sEv.structureKind} en ${sEv.islandName}!`);
                  uiDirtyRef.current = true;
                }
              }
            }
            if (botStep.marinaIncidentEvents && botStep.marinaIncidentEvents.length > 0) {
              for (const mEv of botStep.marinaIncidentEvents) {
                if (mEv.article) {
                  s.newspaper.articles = [mEv.article, ...s.newspaper.articles].slice(0, 8);
                  s.newspaper.unread = true;
                  pushRoomNewsArticleIfConnected(mEv.article);
                }
                if (mEv.text) {
                  showToast(mEv.text);
                }
              }
              uiDirtyRef.current = true;
            }
            if (botStep.marinaNodeRaidEvents && botStep.marinaNodeRaidEvents.length > 0) {
              for (const rEv of botStep.marinaNodeRaidEvents) {
                pushPop(
                  rEv.node.x,
                  rEv.node.y - 22,
                  rEv.destroyed
                    ? `💥 ${rEv.botName.split(' ')[0]} arrasó base Marina`
                    : `⚓ -${rEv.dmg} ${rEv.botName.split(' ')[0]}`,
                  rEv.destroyed ? '#fbbf24' : '#60a5fa'
                );
                if (isRoomBotSync) {
                  roomTeamAgentRef.current.publishWorldDelta(multiplayerClientRef.current, {
                    id: rEv.node.id,
                    kind: 'resource_node',
                    nodeKind: rEv.node.kind as 'marine_checkpoint' | 'marine_hq',
                    islandId: rEv.islandId,
                    x: rEv.node.x,
                    y: rEv.node.y,
                    hp: Math.max(0, Math.round(rEv.node.hp)),
                    maxHp: Math.max(1, Math.round(rEv.node.maxHp || 120)),
                    dmg: Math.max(1, Math.round(rEv.dmg)),
                    depleted: rEv.destroyed,
                    updatedBy: rEv.botName,
                  });
                }
                if (rEv.destroyed) uiDirtyRef.current = true;
              }
            }
            const botStateChanged =
              botStep.builtStructures.length > 0 ||
              botStep.structureDamageEvents.length > 0 ||
              botStep.combatKillEvents.length > 0 ||
              botStep.clanJoinedEvents.length > 0 ||
              botStep.clanLeftEvents.length > 0 ||
              botStep.marinaIncidentEvents.length > 0 ||
              botStep.marinaNodeRaidEvents.length > 0;
            if (isRoomBotSync && roomWorldSyncRef.current.shouldPublishBotSync(200, botStateChanged)) {
              const botRecs = worldBotShipsRef.current.getSyncRecords();
              multiplayerClientRef.current?.syncRoomBots(botRecs, botStateChanged);
            }
            }
          }
          hostileDefDtAccRef.current += dt;
          if (simTick % 4 === 0 && s.islandStructures.length > 0) {
            const hostileDefDt = hostileDefDtAccRef.current;
            hostileDefDtAccRef.current = 0;
            const hostileDefOut = stepHostileStructureDefenses(
              hostileDefDt,
              s,
              pl.x,
              pl.y,
              raftRef.current.x,
              raftRef.current.y,
              getRaftHalfSize(raftRef.current.level),
              worldBotShipsRef.current.getActiveGarrisonedBotIds(),
              () => eid++
            );
            for (const proj of hostileDefOut.projectiles) {
              projectilesRef.current.push(proj);
            }
            for (const popEv of hostileDefOut.pops) {
              pushPop(popEv.x, popEv.y, popEv.text, popEv.color);
            }
          }
        });

        // Sweep any enemies defeated by cross-faction combat, bot ships, or island defenses
        for (let di = enemiesRef.current.length - 1; di >= 0; di--) {
          const deadEn = enemiesRef.current[di];
          if (deadEn.hp <= 0) {
            if (deadEn.syncId && !roomEnemiesCoordRef.current.isRecentlyDefeated(deadEn.syncId)) {
              syncRoomEnemyDamage(deadEn, Math.max(25, deadEn.maxHp));
            }
            handleEnemyDefeated(di);
          }
        }

        // Rescue Lifeboats (Barcos Salvavidas): evacuate NPCs from swallowed islands to safe shores
        for (let bi = rescueBoatsRef.current.length - 1; bi >= 0; bi--) {
          const boat = rescueBoatsRef.current[bi];
          boat.life -= dt;
          let destIsl: IslandEntity | undefined;
          for (let ii = 0; ii < islandsRef.current.length; ii++) {
            if (islandsRef.current[ii].id === boat.targetIslandId) {
              destIsl = islandsRef.current[ii];
              break;
            }
          }
          if (!destIsl && islandsRef.current.length > 0) {
            let bestDistSq = Infinity;
            for (let ii = 0; ii < islandsRef.current.length; ii++) {
              const cand = islandsRef.current[ii];
              const ddx = cand.x - boat.x;
              const ddy = cand.y - boat.y;
              const dSq = ddx * ddx + ddy * ddy;
              if (dSq < bestDistSq) {
                bestDistSq = dSq;
                destIsl = cand;
              }
            }
            if (destIsl) {
              boat.targetIslandId = destIsl.id;
              boat.targetIslandName = destIsl.name;
              const angNew = Math.atan2(destIsl.y - boat.y, destIsl.x - boat.x);
              boat.targetX =
                destIsl.x + Math.cos(angNew + Math.PI) * Math.max(30, destIsl.radius * 0.65);
              boat.targetY =
                destIsl.y + Math.sin(angNew + Math.PI) * Math.max(30, destIsl.radius * 0.65);
            }
          }
          const dxB = boat.targetX - boat.x;
          const dyB = boat.targetY - boat.y;
          const distBSq = dxB * dxB + dyB * dyB;
          if (distBSq > 576 && boat.life > 0) {
            const distB = Math.sqrt(distBSq) || 1;
            boat.angle = Math.atan2(dyB, dxB);
            const boatSpd = 98;
            boat.x += (dxB / distB) * boatSpd * dt;
            boat.y += (dyB / distB) * boatSpd * dt;
          } else {
            if (destIsl) {
              for (let idx = 0; idx < boat.passengers.length; idx++) {
                const p = boat.passengers[idx];
                if (!p.role) continue;
                const offsetAng = (idx * 1.3) % (Math.PI * 2);
                const nx = boat.targetX + Math.cos(offsetAng) * 26;
                const ny = boat.targetY + Math.sin(offsetAng) * 26;
                const npcId = p.id || `rescued_${boat.id}_${idx}`;
                let discEntry: PersistentState['discoveredWorldNpcs'][number] | undefined;
                for (let di = 0; di < s.discoveredWorldNpcs.length; di++) {
                  if (s.discoveredWorldNpcs[di].id === npcId) {
                    discEntry = s.discoveredWorldNpcs[di];
                    break;
                  }
                }
                worldNpcsRef.current.push({
                  id: npcId,
                  role: p.role,
                  name: p.name,
                  title: p.title || 'Sobreviviente Rescatado',
                  islandId: destIsl.id,
                  islandName: destIsl.name,
                  x: nx,
                  y: ny,
                  color: p.color,
                  hatColor: p.hatColor || '#f8fafc',
                  specialty: p.specialty || 'Evacuado en barco salvavidas',
                  greeting:
                    p.greeting ||
                    `¡Gracias al cielo por el barco salvavidas! Apenas escapamos de ${boat.sourceIslandName}.`,
                  discovered: Boolean(discEntry),
                });
                if (discEntry) {
                  discEntry.islandName = destIsl.name;
                  discEntry.x = nx;
                  discEntry.y = ny;
                }
              }
              pushPop(
                boat.targetX,
                boat.targetY - 24,
                `🛟 ¡${boat.passengers.length} rescatados en ${destIsl.name}!`,
                '#fb923c'
              );
              showToast(
                `🛟 Barco Salvavidas atracó en ${destIsl.name}: sobrevivientes de ${boat.sourceIslandName} a salvo.`
              );
            }
            rescueBoatsRef.current.splice(bi, 1);
          }
        }

        // Soft separation between enemies (use Web Worker O(N) spatial-grid deltas when fresh; fallback to culled pair scan)
        const enemySepList = enemiesRef.current;
        const enemySepCount = enemySepList.length;
        if (enemySepCount > 1) {
          if (workerFresh && enemySepCount >= 6 && combatWorkerRef.current) {
            for (let i = 0; i < enemySepCount; i++) {
              const a = enemySepList[i];
              if (a.hp <= 0) continue;
              const sep = combatWorkerRef.current.getSeparationDelta(a.id);
              if (sep) {
                a.x += sep[0];
                a.y += sep[1];
              }
            }
          } else {
            const camSepX = camRef.current.x;
            const camSepY = camRef.current.y;
            const farSepSq = 2560000; // 1600^2
            for (let i = 0; i < enemySepCount; i++) {
              const a = enemySepList[i];
              if (a.hp <= 0) continue;
              const aPlDx = a.x - pl.x;
              const aPlDy = a.y - pl.y;
              const aCamDx = a.x - camSepX;
              const aCamDy = a.y - camSepY;
              const aFar =
                aPlDx * aPlDx + aPlDy * aPlDy > farSepSq &&
                aCamDx * aCamDx + aCamDy * aCamDy > farSepSq;
              if (aFar && (simTick + i) % 2 === 1) continue;
              for (let j = i + 1; j < enemySepCount; j++) {
                const b = enemySepList[j];
                if (b.hp <= 0) continue;
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const minD = a.radius + b.radius + 6;
                if (dx > minD || dx < -minD || dy > minD || dy < -minD) continue;
                if (aFar) {
                  const bPlDx = b.x - pl.x;
                  const bPlDy = b.y - pl.y;
                  const bCamDx = b.x - camSepX;
                  const bCamDy = b.y - camSepY;
                  if (
                    bPlDx * bPlDx + bPlDy * bPlDy > farSepSq &&
                    bCamDx * bCamDx + bCamDy * bCamDy > farSepSq
                  ) {
                    continue;
                  }
                }
                const dSq = dx * dx + dy * dy;
                if (dSq >= minD * minD || dSq <= 0.000001) continue;
                const d = Math.sqrt(dSq);
                const push = (minD - d) * 0.5;
                const nx = (dx / d) * push;
                const ny = (dy / d) * push;
                a.x -= nx;
                a.y -= ny;
                b.x += nx;
                b.y += ny;
              }
            }
          }
        }

        // Update Projectiles
        for (let i = projectilesRef.current.length - 1; i >= 0; i--) {
          const p = projectilesRef.current[i];
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= dt;

          let consumed = false;
          if (isInSanctuaryOrSafeDomeFast(p.x, p.y)) {
            consumed = true;
          } else if (p.fromPlayer) {
            const remoteProjTargets = frameRemotePlayers;
            for (const rp of remoteProjTargets) {
              const rpDx = rp.x - p.x;
              const rpDy = rp.y - p.y;
              if (rpDx * rpDx + rpDy * rpDy <= 324) {
                if (isInSanctuaryOrSafeDomeFast(rp.x, rp.y)) {
                  consumed = true;
                  break;
                }
                if (isSameRoomClan(rp, s)) {
                  continue;
                }
                if ((p.kind === 'bomb' || p.kind === 'nuke' || p.kind === 'magic' || p.kind === 'missile') && p.aoeRadius) {
                  detonateExplosion(p.x, p.y, p.aoeRadius, p.dmg, Boolean(p.isNuclear), p.weaponRarity);
                  consumed = true;
                  break;
                }
                if (rp.barrierActive) {
                  pushPop(rp.x, rp.y - 26, '🤞 ¡Bloqueado por Barrera!', '#34d399');
                  consumed = true;
                  break;
                }
                sfx.hit(s.sound);
                const projAng = Math.atan2(p.vy, p.vx);
                const projBurst = buildPvpHitBurst(rp.x, rp.y, projAng, 'projectile');
                slashesRef.current.push(projBurst.slash);
                explosionsRef.current.push(projBurst.explosion);
                timersRef.current.shake = Math.max(timersRef.current.shake, projBurst.shake);
                multiplayerClientRef.current?.sendPvpHit({
                  targetId: rp.id,
                  dmg: Math.max(3, Math.round(p.dmg * 0.55)),
                  kind: 'projectile',
                  angle: projAng,
                  knockback: 14,
                });
                consumed = true;
                break;
              }
            }
            if (!consumed) {
              for (let j = enemiesRef.current.length - 1; j >= 0; j--) {
              const e = enemiesRef.current[j];
              const hitR = e.radius + 10;
              const pDx = e.x - p.x;
              const pDy = e.y - p.y;
              if (pDx * pDx + pDy * pDy <= hitR * hitR) {
                if (isInSanctuaryOrSafeDomeFast(e.x, e.y)) {
                  consumed = true;
                  break;
                }
                if (e.isLeviathan && !p.isNuclear) {
                  pushPop(e.x, e.y - e.radius * 0.4, '🛡️ Inmune (Solo Nuclear)', '#38bdf8');
                  consumed = true;
                  break;
                }
                if ((p.kind === 'bomb' || p.kind === 'nuke' || p.kind === 'magic' || p.kind === 'missile') && p.aoeRadius) {
                  detonateExplosion(p.x, p.y, p.aoeRadius, p.dmg, Boolean(p.isNuclear), p.weaponRarity);
                } else {
                  const mit = p.weaponRarity ? computeWeaponArmorMitigation(p.weaponRarity, e) : { mult: 1 };
                  const appliedDmg = Math.max(1, Math.round(p.dmg * mit.mult));
                  e.hp -= appliedDmg;
                  syncRoomEnemyDamage(e, appliedDmg);
                  e.hitT = 0.1;
                  e.provoked = true;
                  e.alerted = true;
                  e.stealProgress = Math.max(0, e.stealProgress - 0.6);
                  sfx.hit(s.sound);
                  pushPop(
                    e.x,
                    e.y - (e.isLeviathan ? e.radius * 0.35 : 16),
                    p.isNuclear
                      ? `☢ -${appliedDmg}`
                      : mit.armoredLabel && Math.random() < 0.45
                        ? `-${appliedDmg} (${mit.armoredLabel})`
                        : `-${appliedDmg}`,
                    p.isNuclear ? '#a3e635' : mit.mult < 1 ? '#94a3b8' : '#fde047'
                  );
                  const sitProjHit = registerCombatActionIntensity(s, { hitEnemy: true });
                  if (sitProjHit.alert) showToast(sitProjHit.alert);
                  if (e.hp <= 0) handleEnemyDefeated(j);
                }
                consumed = true;
                break;
              }
            }
            }
            if (!consumed) {
              for (const bShip of worldBotShipsRef.current.getShips()) {
                if (bShip.garrisoned && !bShip.landIslandId) continue;
                const bx =
                  (bShip.onLand || bShip.garrisoned) && bShip.landAnchorX !== undefined
                    ? bShip.landAnchorX
                    : bShip.x;
                const by =
                  (bShip.onLand || bShip.garrisoned) && bShip.landAnchorY !== undefined
                    ? bShip.landAnchorY
                    : bShip.y;
                const bRadius =
                  bShip.onLand || bShip.garrisoned
                    ? 20
                    : getRaftHalfSize(bShip.raftLevel) * 0.68 + 10;
                const bDx = bx - p.x;
                const bDy = by - p.y;
                if (bDx * bDx + bDy * bDy <= bRadius * bRadius) {
                  if (isInSanctuaryOrSafeDomeFast(bx, by)) {
                    consumed = true;
                    break;
                  }
                  const botHit = worldBotShipsRef.current.applyPlayerDamageToShip(
                    bShip.id,
                    p.dmg,
                    s,
                    islandsRef.current
                  );
                  if (botHit.blockedFriendlyFire) {
                    pushPop(bx, by - 26, '🤝 Fuego Amigo Desactivado', '#34d399');
                    consumed = true;
                    break;
                  }
                  if (botHit.protectedInFort) {
                    pushPop(bx, by - 26, '🛡️ Cubierto en Fortín', '#38bdf8');
                    consumed = true;
                    break;
                  }
                  if (botHit.hit) {
                    if (multiplayerClientRef.current?.isConnectedToRoom()) {
                      multiplayerClientRef.current.sendRoomBotHit({
                        botId: bShip.id,
                        dmg: p.dmg,
                        hp: bShip.hp,
                        maxHp: bShip.maxHp,
                        sunk: botHit.sunk,
                        x: bx,
                        y: by,
                      });
                    }
                    sfx.hit(s.sound);
                    pushPop(bx, by - 22, `-${p.dmg}`, '#fde047');
                    if (botHit.sunk) {
                      s.resources.oro += botHit.rewardOro;
                      grantXpAndFame(Math.round(botHit.rewardFame * 0.6), botHit.rewardFame);
                      const lootSummaryParts: string[] = [];
                      for (const loot of botHit.lootBundle || []) {
                        const res = collectHarvestedResourceWithOverflow(s, loot.key, loot.amount, true, null);
                        const stored = res.addedActive + res.addedShip + res.addedWarehouse;
                        if (stored < loot.amount) {
                          spawnFloatingDrop(bx, by, loot.key, loot.amount - stored);
                        }
                        lootSummaryParts.push(`+${loot.amount} ${loot.label}`);
                      }
                      const lootNote = lootSummaryParts.length > 0 ? ` · Botín: ${lootSummaryParts.join(', ')}` : '';
                      showToast(
                        `🏴‍☠️ ¡Navío rival ${botHit.shipName} derrotado! +${botHit.rewardOro} Oro · +${botHit.rewardFame} Fama${lootNote}`
                      );
                    }
                    consumed = true;
                    break;
                  }
                }
              }
            }
            if (!consumed) {
              const botStructHit = damageEnemyBotStructure(s, p.x, p.y, 14, p.dmg);
              if (botStructHit.blockedFriendly && botStructHit.structure) {
                pushPop(botStructHit.structure.x, botStructHit.structure.y - 20, '🤝 Aliado', '#34d399');
                consumed = true;
              } else if (botStructHit.hit && botStructHit.structure) {
                worldBotShipsRef.current.onStructureAttackedOrDestroyed(
                  botStructHit.structure,
                  botStructHit.destroyed,
                  islandsRef.current
                );
                sfx.hit(s.sound);
                pushPop(
                  botStructHit.structure.x,
                  botStructHit.structure.y - 20,
                  botStructHit.destroyed ? '💥 Base Destruida' : `-${botStructHit.appliedDmg} Base`,
                  botStructHit.destroyed ? '#fbbf24' : '#fde047'
                );
                if (botStructHit.destroyed) {
                  for (const drop of botStructHit.loot) {
                    const res = collectHarvestedResourceWithOverflow(s, drop.key, drop.amount, true, null);
                    const stored = res.addedActive + res.addedShip + res.addedWarehouse;
                    if (stored < drop.amount) {
                      spawnFloatingDrop(botStructHit.structure.x, botStructHit.structure.y, drop.key, drop.amount - stored);
                    }
                  }
                  sfx.explosion(s.sound);
                  showToast('💥 ¡Base pirata rival derribada a distancia!');
                }
                consumed = true;
              }
            }
            if (!consumed) {
              const projIslands = collectNearbyChunkIslandsInto(
                p.x,
                p.y,
                1,
                projNearbyIslandsScratchRef.current
              );
              for (const isl of projIslands) {
                const prR = isl.radius + 45;
                const prDx = isl.x - p.x;
                const prDy = isl.y - p.y;
                if (prDx * prDx + prDy * prDy > prR * prR) continue;
                for (const node of isl.nodes) {
                  if (node.depleted || node.kind !== 'radio_tower' || !node.isEnemyAntenna) continue;
                  const nDx = node.x - p.x;
                  const nDy = node.y - p.y;
                  if (nDx * nDx + nDy * nDy <= 676) {
                    const inRoomAntProj = Boolean(multiplayerClientRef.current?.isConnectedToRoom());
                    const nextAntProjHp = node.hp - p.dmg;
                    node.hp = inRoomAntProj ? Math.max(1, nextAntProjHp) : nextAntProjHp;
                    sfx.hit(s.sound);
                    pushPop(node.x, node.y - 20, `-${p.dmg} Antena`, '#f43f5e');
                    const awardProjAntennaDepleted = () => {
                      node.depleted = true;
                      node.hp = 0;
                      const abortedProj = antennaDirectorRef.current.notifyAntennaDestroyed(
                        isl.id,
                        isl.name,
                        node.x,
                        node.y
                      );
                      s.resources.tec += 2;
                      s.resources.oro += 3;
                      grantXpAndFame(abortedProj ? 60 : 40, abortedProj ? 65 : 45);
                      explosionsRef.current.push({
                        x: node.x,
                        y: node.y,
                        radius: 52,
                        life: 0.38,
                        maxLife: 0.38,
                        color: 'rgba(244, 63, 94, 0.58)',
                      });
                      for (let ei = 0; ei < enemiesRef.current.length; ei++) {
                        const en = enemiesRef.current[ei];
                        if (en.provoked) continue;
                        const adx = en.x - node.x;
                        const ady = en.y - node.y;
                        if (adx * adx + ady * ady <= 2102500) {
                          en.alerted = false;
                          en.alertTimer = 0;
                        }
                      }
                      logWorldEvent(s, 'combat', `Destruiste a distancia la antena enemiga en ${isl.name}`);
                      showToast(
                        abortedProj
                          ? `📡 ¡Antena destruida a distancia antes de 4s! Refuerzos cancelados (+2 Tec · +3 Oro)`
                          : `📡 ¡Antena enemiga en ${isl.name} destruida! (+2 Tec · +3 Oro)`
                      );
                      sfx.explosion(s.sound);
                    };
                    roomWorldSyncRef.current.publishNodeDamage(multiplayerClientRef.current, {
                      id: node.id,
                      kind: 'antenna',
                      islandId: isl.id,
                      x: node.x,
                      y: node.y,
                      hp: Math.max(0, nextAntProjHp),
                      maxHp: node.maxHp || 120,
                      dmg: p.dmg,
                      updatedBy: s.playerProfile.name || 'Capitán',
                      onDepletedWin: awardProjAntennaDepleted,
                    });
                    consumed = true;
                    break;
                  }
                }
                if (consumed) break;
              }
            }
            if (!consumed) {
              for (const wall of compoundWallsRef.current) {
                if (wall.destroyed || isCompoundGatePassable(wall, islandsRef.current, s)) continue;
                const isVert = Math.abs(Math.sin(wall.angle)) > 0.7;
                const hw = (isVert ? wall.height : wall.width) * 0.5;
                const hh = (isVert ? wall.width : wall.height) * 0.5;
                if (
                  Math.abs(p.x - wall.x) <= hw + 8 &&
                  Math.abs(p.y - wall.y) <= hh + 8
                ) {
                  wall.hp = Math.max(0, wall.hp - p.dmg);
                  sfx.hit(s.sound);
                  pushPop(wall.x, wall.y - 16, `-${p.dmg} Muro`, '#fca5a5');
                  if (wall.hp <= 0) {
                    wall.destroyed = true;
                    explosionsRef.current.push({
                      x: wall.x,
                      y: wall.y,
                      radius: 34,
                      life: 0.3,
                      maxLife: 0.3,
                      color: 'rgba(251, 146, 60, 0.55)',
                    });
                    sfx.explosion(s.sound);
                    showToast('⚔ ¡Muro derribado! Paso abierto para saquear');
                  }
                  consumed = true;
                  break;
                }
              }
            }
            if (!consumed) {
              for (let j = animalsRef.current.length - 1; j >= 0; j--) {
                const a = animalsRef.current[j];
                const aHitR = a.radius + 7;
                const aDx = a.x - p.x;
                const aDy = a.y - p.y;
                if (aDx * aDx + aDy * aDy <= aHitR * aHitR) {
                  a.hitT = 0.12;
                  sfx.hit(s.sound);
                  pushPop(a.x, a.y - 14, `-${p.dmg}`, '#fca5a5');
                  if (a.syncId && multiplayerClientRef.current?.isConnectedToRoom()) {
                    const myId =
                      multiplayerClientRef.current.getLocalPlayerId() || s.playerProfile.id;
                    roomWorldSyncRef.current.markAnimalHit(a.syncId);
                    a.hp = Math.max(1, a.hp - p.dmg);
                    multiplayerClientRef.current.sendRoomAnimalHit(
                      a.syncId,
                      p.dmg,
                      a.x,
                      a.y,
                      buildAnimalSyncSnapshot(a, myId)
                    );
                  } else {
                    a.hp -= p.dmg;
                    if (a.hp <= 0) handleAnimalDefeated(j);
                  }
                  consumed = true;
                  break;
                }
              }
            }
            if (!consumed && p.life <= 0 && (p.kind === 'bomb' || p.kind === 'nuke' || p.kind === 'magic' || p.kind === 'missile') && p.aoeRadius) {
              detonateExplosion(p.x, p.y, p.aoeRadius, p.dmg, Boolean(p.isNuclear), p.weaponRarity);
              consumed = true;
            }
          } else {
            for (let j = enemiesRef.current.length - 1; j >= 0; j--) {
              const e = enemiesRef.current[j];
              if (e.id === p.sourceEnemyId || e.hp <= 0) continue;
              if (!areFactionsHostile(p.faction || 'pirate', getEnemyFaction(e), undefined, e.kind)) continue;
              if (isInSanctuaryOrSafeDomeFast(e.x, e.y)) continue;
              const eHitR = e.radius + 10;
              const eDx = e.x - p.x;
              const eDy = e.y - p.y;
              if (eDx * eDx + eDy * eDy <= eHitR * eHitR) {
                e.hp -= p.dmg;
                syncRoomEnemyDamage(e, p.dmg);
                e.hitT = 0.12;
                e.provoked = true;
                pushPop(e.x, e.y - 16, `-${p.dmg}`, p.color);
                if (e.hp <= 0) handleEnemyDefeated(j);
                consumed = true;
                break;
              }
            }
            const plProjDx = pl.x - p.x;
            const plProjDy = pl.y - p.y;
            const hitPlayerBody = plProjDx * plProjDx + plProjDy * plProjDy <= 256;
            const raftHullHitR = Math.max(20, getRaftHalfSize(raft.level) * 0.65);
            const rProjDx = raft.x - p.x;
            const rProjDy = raft.y - p.y;
            const hitRaftHull =
              !hitPlayerBody &&
              p.kind === 'enemy_shot' &&
              (pl.onRaft || pl.piloting) &&
              !(s.raft.damagedMode && s.raft.level < 7) &&
              rProjDx * rProjDx + rProjDy * rProjDy <= raftHullHitR * raftHullHitR;

            if (
              !consumed &&
              p.sourceEnemyId !== -99 &&
              p.faction !== 'revolutionary' &&
              !protectedNow &&
              !playerInSafeZone &&
              ((hitPlayerBody && pl.invT <= 0) || hitRaftHull)
            ) {
              if (barrierActiveRef.current) {
                consumed = true;
                emitBarrierBlockFeedback(hitRaftHull ? raft.x : pl.x, hitRaftHull ? raft.y : pl.y);
              } else if (hitRaftHull) {
                const shieldMult =
                  (s.craftedTech.includes('tech_escudo') ? 0.6 : 1) *
                  (hasWarshipPassive(s, 'wp_blindaje_titanio') ? 0.8 : 1) *
                  (1 - Math.min(0.48, (s.raft.shieldLevel || 0) * 0.12));
                const hullDmg = Math.max(2, Math.round(p.dmg * shieldMult * perf.defenseMult));
                s.raft.hp = Math.max(0, s.raft.hp - hullDmg);
                raft.hp = s.raft.hp;
                t.shake = Math.max(t.shake, 0.45);
                sfx.hurt(s.sound);
                pushPop(raft.x, raft.y - 24, `-${hullDmg} Casco`, '#fb923c');
                if (s.raft.hp <= 0) {
                  s.raft.damagedMode = true;
                  raft.damagedMode = true;
                  showToast(
                    s.raft.level >= 7
                      ? '¡Buque de Guerra averiado por fuego enemigo! Repara el casco'
                      : '¡Fuego enemigo dañó tu navío! Repara el casco'
                  );
                }
                consumed = true;
              } else {
                const hakiDef = getHakiBonuses(s);
                if (hakiDef.dodgeChance > 0 && Math.random() < hakiDef.dodgeChance) {
                  pl.invT = 0.35;
                  consumed = true;
                  sfx.dash(s.sound);
                  pushPop(pl.x, pl.y - 24, '👁️ ¡Observación!', '#38bdf8');
                } else {
                  pl.invT = 0.45;
                  lastCombatDamageAtRef.current = Date.now();
                  const projDmg = Math.max(
                    1,
                    Math.round(
                      p.dmg *
                        (1 - computeSoftCappedDefenseReduction(hakiDef.damageReduction + relicStats.damageReduction * 0.5)) *
                        perf.defenseMult
                    )
                  );
                  s.hp = Math.max(0, s.hp - projDmg);
                  const projRatio = projDmg / Math.max(1, s.maxHp);
                  const dmgMood = registerPlayerDamageMood(s, projRatio);
                  if (dmgMood.newMoodAlert) showToast(dmgMood.newMoodAlert);
                  const sitProjDmg = registerCombatActionIntensity(s, { tookDamageRatio: projRatio });
                  if (sitProjDmg.alert) showToast(sitProjDmg.alert);
                  sfx.hurt(s.sound);
                  pushPop(pl.x, pl.y - 20, `-${projDmg} HP`, '#fb7185');
                  consumed = true;
                  if (s.hp <= 0) {
                    triggerPlayerDeath(
                      'projectile',
                      p.kind === 'enemy_shot' ? 'Artillería Hostil' : 'Proyectil Abismal'
                    );
                  }
                }
              }
            }
          }

          if (consumed || p.life <= 0) {
            projectilesRef.current.splice(i, 1);
          }
        }

        const maxSlashFx = Math.min(
          adaptiveProfile.maxSlashes,
          lowOverheadActive || s.settings?.graphicsQuality === 'bajo' ? 10 : 16
        );
        const maxExpFx = Math.min(
          adaptiveProfile.maxExplosions,
          lowOverheadActive || s.settings?.graphicsQuality === 'bajo' ? 10 : 14
        );
        const maxSplashFx = Math.min(
          adaptiveProfile.maxSplashes,
          lowOverheadActive || s.settings?.graphicsQuality === 'bajo' ? 12 : 18
        );
        for (let i = slashesRef.current.length - 1; i >= 0; i--) {
          slashesRef.current[i].life -= dt;
          if (slashesRef.current[i].life <= 0) slashesRef.current.splice(i, 1);
        }
        if (slashesRef.current.length > maxSlashFx) {
          slashesRef.current.splice(0, slashesRef.current.length - maxSlashFx);
        }
        for (let i = explosionsRef.current.length - 1; i >= 0; i--) {
          explosionsRef.current[i].life -= dt;
          if (explosionsRef.current[i].life <= 0) explosionsRef.current.splice(i, 1);
        }
        if (explosionsRef.current.length > maxExpFx) {
          explosionsRef.current.splice(0, explosionsRef.current.length - maxExpFx);
        }
        for (let i = splashesRef.current.length - 1; i >= 0; i--) {
          splashesRef.current[i].life -= dt;
          if (splashesRef.current[i].life <= 0) splashesRef.current.splice(i, 1);
        }
        if (splashesRef.current.length > maxSplashFx) {
          splashesRef.current.splice(0, splashesRef.current.length - maxSplashFx);
        }
        const fSess = fishingSessionRef.current;
        if (fSess) {
          const fDx = fSess.x - pl.x;
          const fDy = fSess.y - pl.y;
          if (fDx * fDx + fDy * fDy > 13225) {
            fishingSessionRef.current = null;
            pushPop(pl.x, pl.y - 20, '🎣 Sedal recogido', '#94a3b8');
            uiDirtyRef.current = true;
          } else {
            fSess.timer += dt;
            if (fSess.phase === 'waiting' && fSess.timer >= fSess.biteAt) {
              fSess.phase = 'bite';
              splashesRef.current.push({
                x: fSess.x + 14,
                y: fSess.y + 8,
                maxRadius: 22,
                life: 0.55,
                maxLife: 0.55,
              });
              sfx.chest(s.sound);
              pushPop(fSess.x, fSess.y - 28, '🐟 ¡PICÓ! Pulsa [E]', '#fde047');
              uiDirtyRef.current = true;
            } else if (fSess.timer >= fSess.expireAt) {
              fishingSessionRef.current = null;
              pushPop(fSess.x, fSess.y - 24, '💨 Se soltó el pez', '#94a3b8');
              uiDirtyRef.current = true;
            }
          }
        }
        if (projectilesRef.current.length > 75) {
          projectilesRef.current.splice(0, projectilesRef.current.length - 75);
        }
        for (let i = popsRef.current.length - 1; i >= 0; i--) {
          popsRef.current[i].y -= 24 * dt;
          popsRef.current[i].life -= dt * 1.1;
          if (popsRef.current[i].life <= 0) popsRef.current.splice(i, 1);
        }
        for (let i = comicsRef.current.length - 1; i >= 0; i--) {
          comicsRef.current[i].life -= dt;
          if (comicsRef.current[i].life <= 0) comicsRef.current.splice(i, 1);
        }
        stepComicPaceQueue(
          comicPaceRef.current,
          comicsRef.current,
          performance.now(),
          () => eid++
        );

        t.uiSync += dt;
        const shouldSyncUi = t.uiSync >= 0.55 || (uiDirtyRef.current && t.uiSync >= 0.08);
        if (shouldSyncUi) {
          const wasDirtyUi = uiDirtyRef.current;
          t.uiSync = 0;
          uiDirtyRef.current = false;
          const isl = findIslandContainingPoint(pl.x, pl.y);
          const nextIslId = isl ? isl.id : null;
          const nextIslName = isl ? isl.name : null;
          setCurrentIslandId((prev) => (prev === nextIslId ? prev : nextIslId));
          setCurrentIslandName((prev) => (prev === nextIslName ? prev : nextIslName));
          let vNode: IslandNode | null = null;
          if (isl) {
            for (let ni = 0; ni < isl.nodes.length; ni++) {
              const n = isl.nodes[ni];
              if (
                n.kind === 'village' &&
                !n.depleted &&
                (n.x - pl.x) * (n.x - pl.x) + (n.y - pl.y) * (n.y - pl.y) <= 11025
              ) {
                vNode = n;
                break;
              }
            }
          }
          setNearbyVillage((prev) => ((prev?.id ?? null) === (vNode?.id ?? null) ? prev : vNode));
          const nextEnterableIsl = vNode && isl ? isl : null;
          setNearbyEnterableVillage((prev) =>
            (prev?.id ?? null) === (nextEnterableIsl?.id ?? null) ? prev : nextEnterableIsl
          );
          if (performance.now() >= captureAnimUntilRef.current) {
            let nearAn: AnimalEntity | null = null;
            for (let ai = 0; ai < animalsRef.current.length; ai++) {
              const a = animalsRef.current[ai];
              if ((a.x - pl.x) * (a.x - pl.x) + (a.y - pl.y) * (a.y - pl.y) <= 4624) {
                nearAn = a;
                break;
              }
            }
            setNearbyAnimal((prev) => ((prev?.id ?? null) === (nearAn?.id ?? null) ? prev : nearAn));
          }
          let nearWnpc: WorldNpcEntity | null = null;
          for (let wni = 0; wni < worldNpcsRef.current.length; wni++) {
            const n = worldNpcsRef.current[wni];
            if ((n.x - pl.x) * (n.x - pl.x) + (n.y - pl.y) * (n.y - pl.y) <= 6084) {
              nearWnpc = n;
              break;
            }
          }
          if (nearWnpc) {
            nearWnpc.discovered = true;
            let alreadyDisc = false;
            for (let di = 0; di < s.discoveredWorldNpcs.length; di++) {
              if (s.discoveredWorldNpcs[di].id === nearWnpc.id) {
                alreadyDisc = true;
                break;
              }
            }
            if (!alreadyDisc) {
              s.discoveredWorldNpcs.push({
                id: nearWnpc.id,
                role: nearWnpc.role,
                name: nearWnpc.name,
                islandName: nearWnpc.islandName,
                x: nearWnpc.x,
                y: nearWnpc.y,
              });
            }
          }
          setNearbyWorldNpc((prev) => ((prev?.id ?? null) === (nearWnpc?.id ?? null) ? prev : nearWnpc));
          setDangerousWater((prev) => (prev === inDangerousWater ? prev : inDangerousWater));
          setInShelter((prev) => (prev === pl.inShelter ? prev : pl.inShelter));
          const nextInteract = computeInteractTarget();
          const stabilized = stabilizeInteractTransition(
            interactStableRef.current,
            { kind: nextInteract.kind, label: nextInteract.label, active: nextInteract.active },
            performance.now(),
            pl.piloting
          );
          interactStableRef.current = stabilized;
          setInteractHint((prev) =>
            prev.label === stabilized.label && prev.active === stabilized.active
              ? prev
              : { label: stabilized.label, active: stabilized.active }
          );

          const nextCrewStatuses: Partial<
            Record<SurvivorId, { label: string; tone: CrewStatusTone }>
          > = {};
          let activeIdx = 0;
          for (let svi = 0; svi < s.survivors.length; svi++) {
            const sv = s.survivors[svi];
            if (!sv.unlocked) continue;
            const live = npcLiveStatesRef.current[sv.id];
            if (live?.rescuingPlayer) {
              nextCrewStatuses[sv.id] = { label: 'Rescatando', tone: 'swim' };
            } else if (raft.damagedMode && activeIdx === 0) {
              nextCrewStatuses[sv.id] = { label: 'Nadando', tone: 'swim' };
            } else if ((crewCooldownsRef.current[sv.id] || 0) > 0.12) {
              nextCrewStatuses[sv.id] = { label: 'Combate', tone: 'combat' };
            } else if (live?.foragingIsland && live.activityLabel) {
              nextCrewStatuses[sv.id] = { label: live.activityLabel, tone: 'patrol' };
            } else if (raft.hp < raft.maxHp && (sv.id === 'kiko' || sv.id === 'beto')) {
              nextCrewStatuses[sv.id] = { label: 'Reparando', tone: 'repair' };
            } else {
              const idleLabel =
                sv.id === 'vega'
                  ? 'Mando'
                  : sv.id === 'pipo'
                    ? 'Vigía'
                    : sv.id === 'nerea'
                      ? 'Alerta'
                      : sv.id === 'choppo'
                        ? 'Botica'
                        : sv.id === 'robina'
                          ? 'Archivo'
                          : sv.id === 'jinbo'
                            ? 'Timón'
                            : 'Patrulla';
              nextCrewStatuses[sv.id] = { label: idleLabel, tone: 'patrol' };
            }
            activeIdx++;
          }
          setCrewStatuses((prev) => {
            const keys = Object.keys(nextCrewStatuses) as SurvivorId[];
            if (
              keys.length === Object.keys(prev).length &&
              keys.every(
                (k) =>
                  prev[k]?.label === nextCrewStatuses[k]?.label &&
                  prev[k]?.tone === nextCrewStatuses[k]?.tone
              )
            ) {
              return prev;
            }
            return nextCrewStatuses;
          });

          const nextLocLabel = pl.piloting
            ? `Timón · ${getShipClassName(raft.level)}`
            : pl.inShelter
              ? `Refugio · ${isl?.name || 'Isla'}`
              : pl.onRaft
                ? `Sobre ${getShipClassName(raft.level)}`
                : pl.onIsland
                  ? isl && getIslandFactionControl(isl) === 'neutral_safe'
                    ? `🕊 Zona Segura · ${isl.name}`
                    : `Isla: ${isl?.name || 'Tierra'}${isl?.cultureName ? ` (${isl.cultureEmblem || ''} ${isl.cultureName})` : ''}`
                  : '🥽 Nadando';
          setLocationLabel((prev) => (prev === nextLocLabel ? prev : nextLocLabel));

          if (isRoomConnectedFrame) {
            proximityVoiceRef.current?.syncRemotePlayers(
              {
                x: pl.x,
                y: pl.y,
                onSea: Boolean(pl.onRaft || pl.piloting || pl.swimming),
              },
              frameRemotePlayers
            );
          }

          if (wasDirtyUi) {
            syncUi();
          } else if (!uiOverlayOpenRef.current) {
            const nextHp = Math.ceil(s.hp);
            const nextSt = Math.floor(s.st);
            const nextRaftHp = Math.round(s.raft.hp);
            const nextFame = Math.round(s.fame);
            const nextThirst = Math.round(s.vitals.thirst);
            const nextHunger = Math.round(s.vitals.hunger);
            const nextSleep = Math.round(s.vitals.sleepiness);
            const nextFatigue = Math.round(s.vitals.fatigue);
            const nextMental = Math.round(s.vitals.mentalHealth);
            const nextRad = Math.round(s.radiationExposure || 0);
            const nextJam = Math.ceil(s.jammedTimer || 0);
            const nextCurse = Math.ceil(s.devilFruitCurseTimer || 0);
            const nextStealth = Math.ceil(s.stealthTimer || 0);
            const nextReSec = randomEventRef.current.active
              ? Math.ceil(randomEventRef.current.timer)
              : 0;
            const nextTier = distTierInfo.tier;
            const nextEquippedItemId = s.hotbar[s.equippedSlot] || '';
            const prevSig = lastPeriodicUiSigRef.current;
            const r = s.resources;
            const uiSigChanged =
              !prevSig ||
              prevSig.hp !== nextHp ||
              prevSig.maxHp !== s.maxHp ||
              prevSig.st !== nextSt ||
              prevSig.maxSt !== s.maxSt ||
              prevSig.raftHp !== nextRaftHp ||
              prevSig.raftMaxHp !== s.raft.maxHp ||
              prevSig.raftDamaged !== Boolean(s.raft.damagedMode) ||
              prevSig.dayCount !== s.dayCount ||
              prevSig.xp !== s.xp ||
              prevSig.level !== s.level ||
              prevSig.fame !== nextFame ||
              prevSig.thirst !== nextThirst ||
              prevSig.hunger !== nextHunger ||
              prevSig.sleepiness !== nextSleep ||
              prevSig.fatigue !== nextFatigue ||
              prevSig.mentalHealth !== nextMental ||
              prevSig.mood !== s.vitals.mood ||
              prevSig.situationalState !== (s.vitals.situationalState || 'normal') ||
              prevSig.radiation !== nextRad ||
              prevSig.jammedSec !== nextJam ||
              prevSig.curseSec !== nextCurse ||
              prevSig.stealthSec !== nextStealth ||
              prevSig.mad !== r.mad ||
              prevSig.veg !== r.veg ||
              prevSig.agu !== r.agu ||
              prevSig.gui !== r.gui ||
              prevSig.pez !== r.pez ||
              prevSig.hie !== r.hie ||
              prevSig.oro !== r.oro ||
              prevSig.cht !== r.cht ||
              prevSig.tec !== r.tec ||
              prevSig.car !== r.car ||
              prevSig.tit !== r.tit ||
              prevSig.repelente !== s.consumables.repelente ||
              prevSig.hamaca !== s.consumables.hamaca ||
              prevSig.warActive !== warRef.current.active ||
              prevSig.warRemaining !== warRef.current.remaining ||
              prevSig.reActive !== randomEventRef.current.active ||
              prevSig.reSec !== nextReSec ||
              prevSig.unreadNews !== Boolean(s.newspaper.unread) ||
              prevSig.tutorialStep !== s.tutorialStep ||
              prevSig.tutorialDismissed !== Boolean(s.tutorialDismissed) ||
              prevSig.islandsVisited !== s.stats.islandsVisited ||
              prevSig.structsLen !== s.islandStructures.length ||
              prevSig.survivorsLen !== s.survivors.length ||
              prevSig.equippedItemId !== nextEquippedItemId ||
              prevSig.equippedSlot !== s.equippedSlot ||
              prevSig.distanceTier !== nextTier;
            if (uiSigChanged) {
              if (prevSig) {
                prevSig.hp = nextHp;
                prevSig.maxHp = s.maxHp;
                prevSig.st = nextSt;
                prevSig.maxSt = s.maxSt;
                prevSig.raftHp = nextRaftHp;
                prevSig.raftMaxHp = s.raft.maxHp;
                prevSig.raftDamaged = Boolean(s.raft.damagedMode);
                prevSig.dayCount = s.dayCount;
                prevSig.xp = s.xp;
                prevSig.level = s.level;
                prevSig.fame = nextFame;
                prevSig.thirst = nextThirst;
                prevSig.hunger = nextHunger;
                prevSig.sleepiness = nextSleep;
                prevSig.fatigue = nextFatigue;
                prevSig.mentalHealth = nextMental;
                prevSig.mood = s.vitals.mood;
                prevSig.situationalState = s.vitals.situationalState || 'normal';
                prevSig.radiation = nextRad;
                prevSig.jammedSec = nextJam;
                prevSig.curseSec = nextCurse;
                prevSig.stealthSec = nextStealth;
                prevSig.mad = r.mad;
                prevSig.veg = r.veg;
                prevSig.agu = r.agu;
                prevSig.gui = r.gui;
                prevSig.pez = r.pez;
                prevSig.hie = r.hie;
                prevSig.oro = r.oro;
                prevSig.cht = r.cht;
                prevSig.tec = r.tec;
                prevSig.car = r.car;
                prevSig.tit = r.tit;
                prevSig.repelente = s.consumables.repelente;
                prevSig.hamaca = s.consumables.hamaca;
                prevSig.warActive = warRef.current.active;
                prevSig.warRemaining = warRef.current.remaining;
                prevSig.reActive = randomEventRef.current.active;
                prevSig.reSec = nextReSec;
                prevSig.unreadNews = Boolean(s.newspaper.unread);
                prevSig.tutorialStep = s.tutorialStep;
                prevSig.tutorialDismissed = Boolean(s.tutorialDismissed);
                prevSig.islandsVisited = s.stats.islandsVisited;
                prevSig.structsLen = s.islandStructures.length;
                prevSig.survivorsLen = s.survivors.length;
                prevSig.equippedItemId = nextEquippedItemId;
                prevSig.equippedSlot = s.equippedSlot;
                prevSig.distanceTier = nextTier;
              } else {
                lastPeriodicUiSigRef.current = {
                  hp: nextHp,
                  maxHp: s.maxHp,
                  st: nextSt,
                  maxSt: s.maxSt,
                  raftHp: nextRaftHp,
                  raftMaxHp: s.raft.maxHp,
                  raftDamaged: Boolean(s.raft.damagedMode),
                  dayCount: s.dayCount,
                  xp: s.xp,
                  level: s.level,
                  fame: nextFame,
                  thirst: nextThirst,
                  hunger: nextHunger,
                  sleepiness: nextSleep,
                  fatigue: nextFatigue,
                  mentalHealth: nextMental,
                  mood: s.vitals.mood,
                  situationalState: s.vitals.situationalState || 'normal',
                  radiation: nextRad,
                  jammedSec: nextJam,
                  curseSec: nextCurse,
                  stealthSec: nextStealth,
                  mad: r.mad,
                  veg: r.veg,
                  agu: r.agu,
                  gui: r.gui,
                  pez: r.pez,
                  hie: r.hie,
                  oro: r.oro,
                  cht: r.cht,
                  tec: r.tec,
                  car: r.car,
                  tit: r.tit,
                  repelente: s.consumables.repelente,
                  hamaca: s.consumables.hamaca,
                  warActive: warRef.current.active,
                  warRemaining: warRef.current.remaining,
                  reActive: randomEventRef.current.active,
                  reSec: nextReSec,
                  unreadNews: Boolean(s.newspaper.unread),
                  tutorialStep: s.tutorialStep,
                  tutorialDismissed: Boolean(s.tutorialDismissed),
                  islandsVisited: s.stats.islandsVisited,
                  structsLen: s.islandStructures.length,
                  survivorsLen: s.survivors.length,
                  equippedItemId: nextEquippedItemId,
                  equippedSlot: s.equippedSlot,
                  distanceTier: nextTier,
                };
              }
              syncUi();
            }
          }
        }

        t.save += dt;
        if (t.save >= 4) {
          t.save = 0;
          saveState(s);
          setHasSave((prev) => (prev ? prev : true));
          titanAutosaveTickRef.current += 1;
          if (titanBridgeClient.isConfigured()) {
            const tryFlushNow = titanAutosaveTickRef.current % 8 === 0;
            void titanBridgeClient.enqueueAndSync(
              hybridRuntimeRef.current.syncState,
              'player:autosave',
              {
                dayCount: s.dayCount,
                level: s.level,
                bounty: s.bounty,
                updatedAtMs: Date.now(),
              },
              { priority: 'bulk', tryFlushNow },
            );
          }
        }

        t.leaderboardSync += dt;
        if (t.leaderboardSync >= 28) {
          t.leaderboardSync = 0;
          syncLeaderboard(false);
        }
      } else {
        if (modeRef.current !== 'PLAYING') t.world += rawDt * 0.4;
      }

      if (ctx) {
        const curTick = simTickCounterRef.current;
        const islArr = islandsRef.current;
        const discLen = s.discoveredIslands.length;
        const cachedLp = logPoseCacheRef.current;
        const movedSinceLpSq = cachedLp
          ? (pl.x - cachedLp.x) * (pl.x - cachedLp.x) + (pl.y - cachedLp.y) * (pl.y - cachedLp.y)
          : Infinity;
        const cachedStillUndiscovered =
          cachedLp && cachedLp.targetId
            ? !s.discoveredIslands.includes(cachedLp.targetId)
            : true;
        let logPoseTarget: { x: number; y: number; name: string } | null = null;
        if (
          cachedLp &&
          cachedStillUndiscovered &&
          cachedLp.islLen === islArr.length &&
          cachedLp.discLen === discLen &&
          movedSinceLpSq < 67600 &&
          curTick - cachedLp.updatedTick < (lowOverheadActive ? 32 : 18)
        ) {
          logPoseTarget = cachedLp.target;
        } else {
          let minLogDistSq = Infinity;
          let targetId: string | null = null;
          for (let ii = 0; ii < islArr.length; ii++) {
            const isl = islArr[ii];
            if (isl.discovered || s.discoveredIslands.includes(isl.id)) continue;
            const ddx = isl.x - pl.x;
            const ddy = isl.y - pl.y;
            const dIslSq = ddx * ddx + ddy * ddy;
            if (dIslSq < minLogDistSq) {
              minLogDistSq = dIslSq;
              targetId = isl.id;
              logPoseTarget = { x: isl.x, y: isl.y, name: isl.name };
            }
          }
          logPoseCacheRef.current = {
            target: logPoseTarget,
            targetId,
            updatedTick: curTick,
            x: pl.x,
            y: pl.y,
            islLen: islArr.length,
            discLen,
          };
        }
        if (multiplayerClientRef.current?.isConnectedToRoom()) {
          safeSubsystemRun(undefined, () => {
            multiplayerClientRef.current?.sendPlayerState(buildRoomPlayerSnapshot());
          });
        }

        if (activeInstanceRef.current) {
          const activeInst = activeInstanceRef.current;
          if (canvas && width > 0 && height > 0) {
            ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
          }

          renderActiveInstance({
            ctx,
            width,
            height,
            camX: camRef.current.x,
            camY: camRef.current.y,
            camZoom: camZoomRef.current,
            time: t.world,
            dayClock: t.dayClock,
            dayCycleSeconds: DAY_CYCLE_SECONDS,
            instance: activeInst,
            player: pl,
            state: s,
            remotePlayers: frameRemotePlayers,
            localClanId: s.clan.founded ? s.clan.roomClanId || undefined : undefined,
            localClanTag: s.clan.founded ? s.clan.tag : undefined,
            pops: popsRef.current,
            interactTarget: findNearestInstanceInteractTarget(pl.x, pl.y, activeInst),
            lowOverhead: lowOverheadActive,
          });

          const frameWorkMs = performance.now() - frameStartMs;
          perfTrackerRef.current.recordSample(frameWorkMs, rafIntervalMs);
          const snapInst = perfTrackerRef.current.sampleIfDue({
            enemiesCount: 0,
            projectilesCount: 0,
            botShipsCount: 0,
            islandsCount: 0,
          });
          if (snapInst && (s.settings?.showPerfHud || hybridBoardOpenRef.current)) {
            setPerfSnapshot((prev) =>
              prev &&
              prev.fps === snapInst.fps &&
              prev.realFps === snapInst.realFps &&
              prev.avgFrameMs === snapInst.avgFrameMs &&
              Math.round(prev.worstFrameMs) === Math.round(snapInst.worstFrameMs) &&
              prev.enemiesCount === snapInst.enemiesCount &&
              prev.botShipsCount === snapInst.botShipsCount &&
              prev.islandsCount === snapInst.islandsCount &&
              prev.tierLabel === snapInst.tierLabel &&
              prev.adaptiveLevel === snapInst.adaptiveLevel &&
              prev.autoAdaptEnabled === snapInst.autoAdaptEnabled
                ? prev
                : snapInst
            );
          }
        } else {
          const chunkRenderRadius = Math.max(
            MIN_CHUNK_RENDER_RADIUS,
            Math.min(
              MAX_CHUNK_RENDER_RADIUS,
              Math.round(s.settings?.chunkRenderRadius ?? DEFAULT_CHUNK_RENDER_RADIUS)
            )
          );

          const adaptiveLowOverhead = lowOverheadActive;
          if (canvas && width > 0 && height > 0) {
            ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
          }

          renderTopDownWorld({
            ctx,
            width,
            height,
            camX: camRef.current.x,
            camY: camRef.current.y,
            camZoom: camZoomRef.current,
            time: t.world,
            dayClock: t.dayClock,
            shake: t.shake,
            weather: weatherRef.current,
            lightningAlpha: t.lightning,
            dangerousWater: inDangerousWater,
            randomEvent: randomEventRef.current,
            uiPaused: uiPausedRef.current,
            state: s,
            raft,
            player: pl,
            islands: islandsRef.current,
            worldNpcs: worldNpcsRef.current,
            nearbyWorldNpcId: nearbyWorldNpc?.id || null,
            compoundWalls: compoundWallsRef.current,
            rescueBoats: rescueBoatsRef.current,
            animals: animalsRef.current,
            enemies: enemiesRef.current,
            projectiles: projectilesRef.current,
            drops: dropsRef.current,
            explosions: explosionsRef.current,
            splashes: splashesRef.current,
            slashes: slashesRef.current,
            pops: popsRef.current,
            comics: comicsRef.current,
            introCutscene: introRef.current,
            npcLiveStates: npcLiveStatesRef.current as Record<string, NpcLiveVisualState>,
            logPoseTarget,
            remotePlayers: frameRemotePlayers,
            sharedEvents: frameSharedEvents,
            claimedIslands: frameClaimedIslands,
            localClanId: s.clan.founded ? s.clan.roomClanId || undefined : undefined,
            localClanTag: s.clan.founded ? s.clan.tag : undefined,
            barrierActive: barrierActiveRef.current,
            worldBotShips: worldBotShipsRef.current.getShips(),
            turboMode: hybridTurboModeRef.current,
            lowOverhead: adaptiveLowOverhead,
            adaptivePerf: adaptiveProfile,
            chunkRenderRadius,
          });

          const frameWorkMs = performance.now() - frameStartMs;
          perfTrackerRef.current.recordSample(frameWorkMs, rafIntervalMs);

          // Always sample every 500ms so progressive auto-adjust reacts even with HUD closed;
          // only update React state when Perf HUD or HybridBoardModal is visible.
          const snap = perfTrackerRef.current.sampleIfDue({
            enemiesCount: enemiesRef.current.length,
            projectilesCount: projectilesRef.current.length,
            botShipsCount: worldBotShipsRef.current.getShips().length,
            islandsCount: islandsRef.current.length,
          });
          if (snap && (s.settings?.showPerfHud || hybridBoardOpenRef.current)) {
            setPerfSnapshot((prev) =>
              prev &&
              prev.fps === snap.fps &&
              prev.realFps === snap.realFps &&
              prev.avgFrameMs === snap.avgFrameMs &&
              Math.round(prev.worstFrameMs) === Math.round(snap.worstFrameMs) &&
              prev.enemiesCount === snap.enemiesCount &&
              prev.botShipsCount === snap.botShipsCount &&
              prev.islandsCount === snap.islandsCount &&
              prev.tierLabel === snap.tierLabel &&
              prev.adaptiveLevel === snap.adaptiveLevel &&
              prev.autoAdaptEnabled === snap.autoAdaptEnabled &&
              (!hybridBoardOpenRef.current ||
                (prev.projectilesCount === snap.projectilesCount &&
                  prev.fpsGainPct === snap.fpsGainPct &&
                  prev.frameTimeDeltaMs === snap.frameTimeDeltaMs))
                ? prev
                : snap
            );
          }
        }
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    applyCanvasQualityDpr,
    applyFloatingDropReward,
    buildRoomPlayerSnapshot,
    checkTitlesAndAchievements,
    collectNearbyChunkIslands,
    collectNearbyChunkIslandsInto,
    computeInteractTarget,
    detonateExplosion,
    doDash,
    doPrimaryAction,
    emitBarrierBlockFeedback,
    ensureChunksAround,
    findIslandContainingPoint,
    finishIntroCutscene,
    getIslandByIdFast,
    getOceanDriftAt,
    grantXpAndFame,
    handleAnimalDefeated,
    handleEnemyDefeated,
    handleInteract,
    isIslandShroudedOffline,
    isPointInSafeZoneIslandFast,
    isPointInSanctuaryOrSafeZone,
    isSameRoomClan,
    publishDailyNewspaper,
    pushComic,
    pushPop,
    pushRoomNewsArticleIfConnected,
    resolveNearbyIslandBoundary,
    showToast,
    spawnEnemyNear,
    spawnFloatingDrop,
    startWarEvent,
    syncLeaderboard,
    syncUi,
    titanBridgeClient,
    togglePiloting,
    triggerPlayerDeath,
    triggerRandomEvent,
  ]);

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (Math.hypot(joyInputRef.current.x, joyInputRef.current.y) > 0.05) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const zoom = Math.max(0.35, camZoomRef.current || 1);
    pointerWorldRef.current = {
      x: camRef.current.x + (sx - sizeRef.current.width * 0.5) / zoom,
      y: camRef.current.y + (sy - sizeRef.current.height * 0.5) / zoom,
      active: true,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (hotbarExpanded) {
      setHotbarExpanded(false);
      return;
    }
    if (modeRef.current !== 'PLAYING' || uiOverlayOpenRef.current || introRef.current.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const canvasW = rect.width || sizeRef.current.width;
    const canvasH = rect.height || sizeRef.current.height;
    if (isPointInsideMinimap(sx, sy, canvasW, canvasH)) {
      if (!activeInstanceRef.current) setWorldMapOpen(true);
      return;
    }
    const zoom = Math.max(0.35, camZoomRef.current || 1);
    const wx = camRef.current.x + (sx - sizeRef.current.width * 0.5) / zoom;
    const wy = camRef.current.y + (sy - sizeRef.current.height * 0.5) / zoom;
    const activeInst = activeInstanceRef.current;
    if (activeInst) {
      const tappedNpc = activeInst.npcs.find((n) => {
        const dx = n.x - wx;
        const dy = n.y - wy;
        const pdx = n.x - playerRef.current.x;
        const pdy = n.y - playerRef.current.y;
        return dx * dx + dy * dy <= 34 * 34 && pdx * pdx + pdy * pdy <= 240 * 240;
      });
      if (tappedNpc) {
        openInstanceNpcChat(tappedNpc, activeInst);
        return;
      }
      const nearTarget = findNearestInstanceInteractTarget(
        playerRef.current.x,
        playerRef.current.y,
        activeInst
      );
      if (nearTarget.active) {
        handleInteract();
      }
      return;
    }
    const clickedBot = worldBotShipsRef.current.getShips().find((ship) => {
      if (ship.garrisoned) return false;
      const bx = ship.onLand && ship.landAnchorX !== undefined ? ship.landAnchorX : ship.x;
      const by = ship.onLand && ship.landAnchorY !== undefined ? ship.landAnchorY : ship.y;
      return (
        Math.hypot(bx - wx, by - wy) <= 44 &&
        Math.hypot(bx - playerRef.current.x, by - playerRef.current.y) <= 420
      );
    });
    if (clickedBot) {
      setBotDialogueText(buildBotDialogueLine(clickedBot, stateRef.current));
      setSelectedBotId(clickedBot.id);
      return;
    }
    const ang = Math.atan2(wy - playerRef.current.y, wx - playerRef.current.x);
    if (e.pointerType !== 'mouse') {
      pointerWorldRef.current.active = false;
    }
    doPrimaryAction(ang);
  };

  const needsHullRepair = uiState.raft.hp < uiState.raft.maxHp || uiState.raft.damagedMode;
  const equippedWeapon =
    WEAPON_MAP[uiState.hotbar[uiState.equippedSlot] || ''] || WEAPON_MAP.lanza_madera;
  const discoveredIslandsList = useMemo(() => {
    if (!drawerOpen) return [];
    return islandsRef.current
      .filter((isl) => uiState.discoveredIslands.includes(isl.id) || isl.id === currentIslandId)
      .map((isl) => ({
        id: isl.id,
        name: isl.name,
        biome: isl.biome,
        cultureName: isl.cultureName,
        cultureEmblem: isl.cultureEmblem,
        cultureColor: isl.cultureColor,
        cultureTradition: isl.cultureTradition,
      }));
  }, [currentIslandId, drawerOpen, uiState.discoveredIslands]);

  const clanBotRosterSummary = useMemo(
    () =>
      drawerOpen && drawerTab === 'clans'
        ? worldBotShipsRef.current.getClanBotRosterSummary(uiState)
        : undefined,
    [drawerOpen, drawerTab, uiState]
  );

  const { myRank, activePlayersCount } = useMemo(() => {
    const idx = leaderboard.findIndex((p) => p.id === uiState.playerProfile.id);
    let activeCount = 0;
    for (let i = 0; i < leaderboard.length; i++) {
      if (leaderboard[i].activeNow) activeCount++;
    }
    return {
      myRank: idx >= 0 ? idx + 1 : null,
      activePlayersCount: activeCount,
    };
  }, [leaderboard, uiState.playerProfile.id]);

  const compactCrewByDefault = useMemo(
    () =>
      viewport.height < 460 ||
      viewport.width < 640 ||
      (typeof window !== 'undefined' &&
        ('ontouchstart' in window || navigator.maxTouchPoints > 0)),
    [viewport.height, viewport.width]
  );

  const handleToggleDrawer = useCallback(() => setDrawerOpen((o) => !o), []);
  const handleCloseDrawer = useCallback(() => setDrawerOpen(false), []);
  const handleOpenDestiny = useCallback(() => setDestinyModalOpen(true), []);
  const handleCloseDestiny = useCallback(() => setDestinyModalOpen(false), []);
  const handleOpenProfile = useCallback(() => setProfileOpen(true), []);
  const handleCloseProfile = useCallback(() => setProfileOpen(false), []);
  const handleOpenMiniProfile = useCallback(() => setMiniProfileOpen(true), []);
  const handleOpenDonations = useCallback(() => {
    setDonationPurpose('donation');
    setDonationOpen(true);
  }, []);
  const handleOpenExtraLifeDonation = useCallback(() => {
    setDonationPurpose('extra_life');
    setDonationOpen(true);
  }, []);
  const handleOpenStory = useCallback(() => setStoryOpen(true), []);
  const handleCloseStory = useCallback(() => setStoryOpen(false), []);
  const handleOpenMap = useCallback(() => setWorldMapOpen(true), []);
  const handleCloseMap = useCallback(() => setWorldMapOpen(false), []);
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const handleOpenAccount = useCallback(() => setAccountOpen(true), []);
  const handleOpenHybridBoard = useCallback(() => setHybridBoardOpen(true), []);
  const handleCloseHybridBoard = useCallback(() => setHybridBoardOpen(false), []);
  const handleOpenInstall = useCallback(() => setInstallOpen(true), []);
  const handleCloseInstall = useCallback(() => setInstallOpen(false), []);
  const handleOpenMultiplayer = useCallback(() => setMultiplayerOpen(true), []);
  const handleOpenCredits = useCallback(() => setCreditsOpen(true), []);
  const handleCloseCredits = useCallback(() => setCreditsOpen(false), []);
  const handleOpenCrewDrawerTab = useCallback(() => {
    setDrawerTab('crew');
    setDrawerOpen(true);
  }, []);
  const handleOpenDrawerIslands = useCallback(() => {
    setDrawerTab('islands');
    setDrawerOpen(true);
  }, []);
  const handleDismissTutorial = useCallback(() => {
    stateRef.current.tutorialDismissed = true;
    saveState(stateRef.current);
    syncUi();
  }, [syncUi]);
  const handleToggleSoundDirect = useCallback(() => {
    stateRef.current.sound = !stateRef.current.sound;
    saveState(stateRef.current);
    syncUi();
  }, [syncUi]);
  const handleTogglePauseDirect = useCallback(
    () => setMode((p) => (p === 'PLAYING' ? 'PAUSED' : 'PLAYING')),
    []
  );
  const handleResumeGame = useCallback(() => setMode('PLAYING'), []);
  const handleToggleFullscreenDirect = useCallback(() => {
    void fullscreen.toggle();
  }, [fullscreen]);
  const handleToggleVoiceDirect = useCallback(() => {
    void proximityVoiceRef.current?.toggleMic();
  }, []);
  const handleToggleListenVoiceDirect = useCallback(() => {
    const enabled = proximityVoiceRef.current?.toggleListenOthers();
    showToast(
      enabled ? '🔊 Escuchando voz de otros jugadores' : '🔇 Voz de otros jugadores silenciada'
    );
  }, [showToast]);
  const handleToggleMuteVoicePeerDirect = useCallback(
    (playerId: string) => {
      const muted = proximityVoiceRef.current?.toggleMutePeer(playerId);
      showToast(muted ? '🔇 Jugador silenciado en voz' : '🔊 Audio del jugador activado');
    },
    [showToast]
  );
  const handleSaveCheckpointZero = useCallback(() => {
    saveCheckpoint();
  }, [saveCheckpoint]);
  const handleOpenWorldNpcInDrawer = useCallback((npc: WorldNpcEntity) => {
    setDrawerOpen(false);
    setActiveMerchantNpc(npc);
  }, []);
  const handleRefreshLeaderboardTrue = useCallback(
    () => syncLeaderboard(true),
    [syncLeaderboard]
  );
  const handleGenerateAiNewspaperCurrent = useCallback(() => {
    void generateAiNewspaperForDay(stateRef.current.dayCount);
  }, [generateAiNewspaperForDay]);
  const handleCloseNewspaper = useCallback(() => setNewspaperOpen(false), []);
  const handleDeferDilemma = useCallback(() => setPendingDilemmaId(null), []);

  const hasActiveCrew = uiState.survivors.some((sv) => sv.unlocked);

  const layoutPlan = useMemo(
    () =>
      computeHudLayoutPlan({
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
        orientation: viewport.orientation,
        consumablesCollapsed,
        hotbarExpanded,
        rightClusterSize,
        hasConqBtn: Boolean(uiState.haki?.unlocked && uiState.haki.conquerorLv > 0),
        hasAegisBtn: Boolean(uiState.ancientWeaponAwakened),
        hasHakiOrAegis: Boolean(uiState.haki?.unlocked || uiState.ancientWeaponAwakened),
        joystickScale: uiState.settings.joystickScale || 1,
        twinStickMobile: Boolean(uiState.settings.twinStickMobile),
        warActive: warState.active,
        hasActiveCrew,
      }),
    [
      consumablesCollapsed,
      hasActiveCrew,
      hotbarExpanded,
      rightClusterSize,
      uiState.ancientWeaponAwakened,
      uiState.haki?.conquerorLv,
      uiState.haki?.unlocked,
      uiState.settings.joystickScale,
      uiState.settings.twinStickMobile,
      viewport,
      warState.active,
    ]
  );

  const tutorialBottomPx =
    layoutPlan.hotbarBottomPx + (hotbarExpanded ? 66 : 44) + (needsHullRepair ? 26 : 0);

  const currentDistanceTier = getCachedDistanceTierInfo(playerRef.current.x, playerRef.current.y);

  return (
    <div className="h-[100dvh] h-dvh w-screen overflow-hidden flex flex-col bg-[#04111d] select-none">
      <HudBar
        state={uiState}
        mode={mode}
        uiPaused={uiPaused}
        layoutMode={layoutPlan.hudLayoutMode}
        locationLabel={locationLabel}
        weather={weather}
        dangerousWater={dangerousWater}
        inShelter={inShelter}
        distanceTier={currentDistanceTier}
        gamepadConnected={gamepad.connected}
        war={warState}
        randomEvent={randomEventState}
        drawerOpen={drawerOpen}
        onToggleDrawer={handleToggleDrawer}
        onOpenDestiny={handleOpenDestiny}
        onOpenNewspaper={openNewspaperModal}
        onOpenProfile={handleOpenProfile}
        onOpenMiniProfile={handleOpenMiniProfile}
        onOpenDonations={handleOpenDonations}
        onOpenStory={handleOpenStory}
        onOpenMap={handleOpenMap}
        onOpenSettings={handleOpenSettings}
        onOpenHybridBoard={handleOpenHybridBoard}
        hybridMode={hybridSnapshot?.activeMode}
        onOpenInstall={handleOpenInstall}
        onOpenMultiplayer={handleOpenMultiplayer}
        roomSnapshot={roomUi}
        voiceSnapshot={voiceUi}
        onToggleVoice={handleToggleVoiceDirect}
        onToggleListenVoice={handleToggleListenVoiceDirect}
        onToggleMuteVoicePeer={handleToggleMuteVoicePeerDirect}
        onPanelOpenChange={setHudPanelOpen}
        onToggleSound={handleToggleSoundDirect}
        onTogglePause={handleTogglePauseDirect}
        isFullscreen={fullscreen.isFullscreen}
        fullscreenSupported={fullscreen.supported}
        onToggleFullscreen={handleToggleFullscreenDirect}
        isOnline={isOnline}
        myRank={myRank}
        activePlayersCount={activePlayersCount}
      />

      <main ref={stageRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerMove={handleCanvasPointerMove}
          onPointerDown={handleCanvasPointerDown}
          className="absolute inset-0 w-full h-full block cursor-crosshair touch-none"
        />

        {mode === 'PLAYING' && (barrierActive || (uiState.devilFruitCurseTimer || 0) > 0) && (
          <div
            className={`pointer-events-none absolute ${
              layoutPlan.consumablesAtRight ? 'top-[50px]' : 'top-2.5'
            } left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5`}
          >
            {barrierActive && (
              <div className="px-3 py-1 rounded-full bg-emerald-950/85 border border-emerald-400/70 text-emerald-200 text-[11px] font-bold shadow-lg backdrop-blur-sm whitespace-nowrap">
                🤞 Barrera de Bartolomé Acuña · Daño bloqueado
              </div>
            )}
            {(uiState.devilFruitCurseTimer || 0) > 0 && (
              <div
                title="Maldición de Fruta del Demonio: no puedes nadar, busca tu balsa o una isla"
                className="px-3 py-1 rounded-full bg-fuchsia-950/85 border border-fuchsia-400/70 text-fuchsia-200 text-[11px] font-bold shadow-lg backdrop-blur-sm whitespace-nowrap"
              >
                🌊 Maldición de Fruta del Demonio · {Math.ceil(uiState.devilFruitCurseTimer || 0)}s
              </div>
            )}
          </div>
        )}

        {/* Orientation-Adaptive Consumables Panel (Landscape: top-right single horizontal row; Portrait: top-left grid) */}
        {mode === 'PLAYING' && !drawerOpen && !introUi.active && (() => {
          const btnSizeClass = layoutPlan.consumablesCompactBtns
            ? 'shrink-0 px-1.5 py-1'
            : 'min-w-[74px] px-1.5 py-1';
          return (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              style={{ maxWidth: `${layoutPlan.consumablesMaxW}px` }}
              className={`absolute top-2.5 ${
                layoutPlan.consumablesAtRight ? 'right-2.5' : 'left-2.5'
              } z-20 bg-[#061522]/40 hover:bg-[#061522]/80 focus-within:bg-[#061522]/80 backdrop-blur-[2px] border border-[#224766]/50 rounded-lg p-1 shadow-md opacity-60 hover:opacity-100 focus-within:opacity-100 transition-all`}
            >
              {consumablesCollapsed ? (
                <button
                  type="button"
                  onClick={() => setConsumablesCollapsed(false)}
                  className="px-2 py-1 rounded bg-[#0c2438]/70 hover:bg-[#12334f]/90 hover:scale-105 transition-all duration-150 text-sky-100 text-[10px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  title="Mostrar menú de consumibles"
                >
                  <Backpack className="w-3 h-3 text-amber-300 shrink-0" />
                  <span>
                    Bolsa ({uiState.resources.gui}G · {uiState.resources.veg}V ·{' '}
                    {uiState.resources.agu}A)
                  </span>
                  <ChevronDown className="w-3 h-3 text-slate-300 shrink-0" />
                </button>
              ) : (
                <div
                  className={`flex gap-1 ${
                    layoutPlan.consumablesHorizontal ? 'items-center' : 'items-start'
                  }`}
                >
                  <div
                    className={
                      layoutPlan.consumablesHorizontal
                        ? 'flex items-center gap-1 overflow-x-auto deck-scroll'
                        : 'grid grid-cols-2 gap-1'
                    }
                  >
                    <button
                      type="button"
                      disabled={
                        uiState.resources.gui <= 0 ||
                        (uiState.hp >= uiState.maxHp &&
                          uiState.vitals.hunger >= 95 &&
                          uiState.vitals.mentalHealth >= 95)
                      }
                      onClick={doEat}
                      className={`${btnSizeClass} rounded bg-emerald-600/65 hover:bg-emerald-500/95 hover:scale-105 disabled:opacity-35 disabled:hover:scale-100 transition-all duration-150 text-white text-[10px] font-bold inline-flex items-center justify-between gap-1 cursor-pointer whitespace-nowrap`}
                      title="Comer Guiso (+40 HP, +60 Hambre, +14 Mente, Tecla E)"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Utensils className="w-3 h-3 shrink-0" />
                        <span>Guiso</span>
                      </span>
                      <span className="font-mono-num text-[9px] px-1 rounded bg-black/25">
                        {uiState.resources.gui}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={
                        uiState.resources.veg <= 0 ||
                        (uiState.hp >= uiState.maxHp &&
                          uiState.st >= uiState.maxSt &&
                          uiState.vitals.hunger >= 95)
                      }
                      onClick={handleEatVeg}
                      className={`${btnSizeClass} rounded bg-lime-700/65 hover:bg-lime-600/95 hover:scale-105 disabled:opacity-35 disabled:hover:scale-100 transition-all duration-150 text-white text-[10px] font-bold inline-flex items-center justify-between gap-1 cursor-pointer whitespace-nowrap`}
                      title="Comer cultivo (+22 HP, +20 ST, +34 Hambre, +12 Sed)"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Leaf className="w-3 h-3 shrink-0" />
                        <span>Veg</span>
                      </span>
                      <span className="font-mono-num text-[9px] px-1 rounded bg-black/25">
                        {uiState.resources.veg}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={
                        uiState.resources.agu <= 0 ||
                        (uiState.vitals.thirst >= 98 && uiState.vitals.fatigue >= 95)
                      }
                      onClick={handleDrinkWater}
                      className={`${btnSizeClass} rounded bg-cyan-700/65 hover:bg-cyan-600/95 hover:scale-105 disabled:opacity-35 disabled:hover:scale-100 transition-all duration-150 text-white text-[10px] font-bold inline-flex items-center justify-between gap-1 cursor-pointer whitespace-nowrap`}
                      title="Beber Agua dulce (+52 Sed, +14 Fatiga, +18 ST, +6 Mente)"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Droplets className="w-3 h-3 shrink-0" />
                        <span>Agua</span>
                      </span>
                      <span className="font-mono-num text-[9px] px-1 rounded bg-black/25">
                        {uiState.resources.agu}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={uiState.consumables.repelente <= 0 || uiState.stealthTimer > 0}
                      onClick={doUseStealth}
                      className={`${btnSizeClass} rounded bg-[#142a42]/65 hover:bg-[#1b3a5c]/95 hover:scale-105 disabled:opacity-35 disabled:hover:scale-100 transition-all duration-150 border border-purple-400/40 text-purple-100 text-[10px] font-bold inline-flex items-center justify-between gap-1 cursor-pointer whitespace-nowrap`}
                      title="Evitar ataques por 45 segundos"
                    >
                      <span className="inline-flex items-center gap-1">
                        <EyeOff className="w-3 h-3 shrink-0" />
                        <span>Sigilo</span>
                      </span>
                      <span className="font-mono-num text-[9px] px-1 rounded bg-black/25">
                        {uiState.consumables.repelente}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={warState.active}
                      onClick={doSleep}
                      className={`${btnSizeClass} rounded bg-[#142a42]/65 hover:bg-[#1b3a5c]/95 hover:scale-105 disabled:opacity-35 disabled:hover:scale-100 transition-all duration-150 border border-sky-400/40 text-sky-100 text-[10px] font-bold inline-flex items-center justify-between gap-1 cursor-pointer whitespace-nowrap`}
                      title="Dormir: restaura 100% Sueño y Cansancio, +28% Mente y guarda Punto de Control"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Moon className="w-3 h-3 shrink-0" />
                        <span>Dormir</span>
                      </span>
                      <span className="font-mono-num text-[9px] px-1 rounded bg-black/25">
                        {uiState.consumables.hamaca}
                      </span>
                    </button>

                    {!warState.active && (
                      <button
                        type="button"
                        onClick={() => startWarEvent()}
                        className={`${btnSizeClass} rounded bg-rose-700/65 hover:bg-rose-600/95 hover:scale-105 transition-all duration-150 text-white text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap`}
                        title="Iniciar evento de guerra"
                      >
                        <Flame className="w-3 h-3 shrink-0" />
                        <span>Guerra</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setConsumablesCollapsed(true)}
                    className="p-1 rounded bg-[#0c2438]/60 hover:bg-[#12334f] text-slate-300 cursor-pointer shrink-0 self-stretch flex items-center"
                    title="Recoger menú de consumibles"
                    aria-label="Recoger consumibles"
                  >
                    <ChevronUp className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        {/* Compact Active Crew HUD (Landscape: beside top-left Minimap; Portrait: below consumables) */}
        {mode === 'PLAYING' && !drawerOpen && !introUi.active && (
          <CrewHud
            survivors={uiState.survivors}
            npcMoods={uiState.npcMoods}
            crewStatuses={crewStatuses}
            topPx={layoutPlan.crewHudTopPx}
            leftPx={layoutPlan.crewHudLeftPx}
            widthPx={layoutPlan.crewHudWidthPx}
            maxHeightPx={layoutPlan.crewHudMaxHeightPx}
            compactByDefault={compactCrewByDefault}
            onOpenCrewTab={handleOpenCrewDrawerTab}
            onTalkToNpc={handleOpenNpcChat}
          />
        )}

        {mode === 'PLAYING' && !drawerOpen && !introUi.active && !uiState.tutorialDismissed && (
          <TutorialGuideCard
            state={uiState}
            bottomPx={tutorialBottomPx}
            onOpenStory={handleOpenStory}
            onOpenDrawerIslands={handleOpenDrawerIslands}
            onDismiss={handleDismissTutorial}
          />
        )}

        {/* Second-0 Intro Cutscene Narrative Caption Overlay (Paused step-by-step with Siguiente 💬) */}
        {mode === 'PLAYING' && introUi.active && !uiPaused && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 w-[min(660px,calc(100vw-24px))] rounded-xl bg-[#051320]/95 border-2 border-amber-400/70 px-4 py-3.5 shadow-2xl backdrop-blur-xs"
          >
            <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/45 text-[10px] font-bold uppercase tracking-wider text-amber-300 shrink-0">
                  Prólogo · Desde 0
                </span>
                <h3 className="text-xs sm:text-sm font-extrabold text-sky-200 truncate">
                  {introUi.captionTitle}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={finishIntroCutscene}
                  className="px-2 py-1 rounded-lg bg-[#0d2840] hover:bg-[#153c5e] text-slate-300 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  Saltar todo
                </button>
                <button
                  type="button"
                  onClick={advanceIntroStep}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 text-xs font-extrabold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shadow-lg"
                >
                  <span>
                    {introUi.phase === 'spot_raft'
                      ? '¡Nadar a la balsa! 💬'
                      : introUi.phase === 'meet_vega' &&
                          introUi.captionTitle.includes('Misión 1')
                        ? 'Comenzar Misión 1 💬'
                        : 'Siguiente 💬'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
              {introUi.captionText}
            </p>
            <div className="mt-1.5 text-[10px] text-slate-400">
              ⏸️ Lee con calma y pulsa [Siguiente 💬] o [Espacio] para avanzar el prólogo.
            </div>
          </div>
        )}

        {toast && (
          <div
            role="status"
            aria-live="polite"
            style={{ top: `${layoutPlan.toastTopPx}px` }}
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-md bg-[#071828]/90 border border-amber-400/75 text-amber-300 text-[11px] font-bold whitespace-nowrap shadow-lg max-w-[calc(100vw-24px)] truncate"
          >
            {toast}
          </div>
        )}

        {/* 4.0s Destructible Enemy Antenna Countdown HUD (only visible during active alert) */}
        {mode === 'PLAYING' && antennaAlert.active && !introUi.active && (
          <div
            style={{ top: `${layoutPlan.toastTopPx + 30}px` }}
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-20 w-[min(320px,calc(100vw-24px))] rounded-lg bg-[#1a0912]/92 border border-rose-500/80 px-3 py-1.5 shadow-xl"
          >
            <div className="flex items-center justify-between text-[10px] font-extrabold text-rose-200">
              <span className="truncate">
                📡 {antennaAlert.sourceLabel} ({antennaAlert.islandName})
              </span>
              <span className="font-mono-num text-amber-300 shrink-0 ml-2">
                {antennaAlert.countdownRemaining.toFixed(1)}s
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full rounded-full bg-rose-950 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-rose-500 transition-[width] duration-75"
                style={{
                  width: `${Math.max(
                    0,
                    Math.min(
                      100,
                      (antennaAlert.countdownRemaining / Math.max(0.1, antennaAlert.countdownTotal)) * 100
                    )
                  )}%`,
                }}
              />
            </div>
            <div className="mt-0.5 text-[9.5px] text-rose-200/85">
              ¡Destruye la antena roja antes de 0.0s para evitar refuerzos!
            </div>
          </div>
        )}

        {/* Non-blocking Pirate Alliance Offer Banner (Accept / Reject) */}
        {mode === 'PLAYING' &&
          !drawerOpen &&
          !introUi.active &&
          (uiState.factionDirector?.pendingAllianceOffers?.length || 0) > 0 && (() => {
            const offer = uiState.factionDirector!.pendingAllianceOffers[0];
            return (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                style={{ top: `${layoutPlan.stripTopPx + (antennaAlert.active ? 44 : 0)}px` }}
                className="pointer-events-auto absolute left-1/2 -translate-x-1/2 z-20 w-[min(360px,calc(100vw-24px))] rounded-xl bg-[#071828]/94 border border-amber-400/70 px-3 py-2 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-amber-300 truncate">
                    🏴‍☠️ Alianza · {offer.captainName}
                  </span>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-200 shrink-0">
                    {offer.tier === 'emperador' ? 'Emperador' : 'Supernova'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-200 mt-0.5 leading-snug">{offer.reason}</p>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="text-[9.5px] font-bold text-emerald-300 truncate">
                    {offer.perkSummary}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleResolveAllianceOffer(offer.id, false)}
                      className="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-[10px] font-bold text-slate-200 cursor-pointer"
                    >
                      Rechazar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveAllianceOffer(offer.id, true)}
                      className="px-2.5 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-[10px] font-extrabold text-slate-950 cursor-pointer"
                    >
                      Aceptar Pacto
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

        {/* Active Zone / Interior Instance Banner */}
        {mode === 'PLAYING' && activeInstanceUi && !drawerOpen && !introUi.active && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{ top: `${layoutPlan.stripTopPx}px` }}
            className="absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-[#071828]/92 backdrop-blur-xs border border-sky-400/70 rounded-xl px-3 py-1.5 shadow-xl max-w-[calc(100vw-24px)]"
          >
            <DoorOpen className="w-4 h-4 text-sky-300 shrink-0" />
            <div className="min-w-0 leading-tight">
              <div className="text-[11px] font-extrabold text-sky-100 truncate">
                {activeInstanceUi.title}
              </div>
              <div className="text-[9.5px] text-slate-300 truncate">{activeInstanceUi.subtitle}</div>
            </div>
            <button
              type="button"
              onClick={() => void exitCurrentInstance()}
              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-[11px] font-extrabold text-slate-950 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3 h-3" />
              <span>{activeInstanceUi.isZoneReturn ? 'Salir al distrito' : 'Salir'}</span>
            </button>
          </div>
        )}

        {/* Quick Village Interaction Strip */}
        {!activeInstanceUi && nearbyVillage && !nearbyVillage.depleted && !drawerOpen && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{ top: `${layoutPlan.stripTopPx}px` }}
            className="absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 bg-[#071828]/88 backdrop-blur-xs border border-amber-400/70 rounded-lg px-2.5 py-1 shadow-xl flex-wrap justify-center max-w-[calc(100vw-20px)]"
          >
            <Store className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="text-xs font-bold text-slate-100 whitespace-nowrap">
              {nearbyVillage.villageName}
            </span>
            {nearbyEnterableVillage && (
              <button
                type="button"
                onClick={() =>
                  void enterZoneInstance({
                    island: nearbyEnterableVillage,
                    triggerSource: 'village',
                  })
                }
                className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-[11px] font-extrabold text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <DoorOpen className="w-3 h-3" />
                <span>Entrar</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleOpenNpcChat('aldeano', nearbyVillage.villageName)}
              className="px-2 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <MessageCircle className="w-3 h-3" />
              <span>Hablar</span>
            </button>
            <button
              type="button"
              onClick={() => handleVillageAction(nearbyVillage, 'trade')}
              className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white cursor-pointer whitespace-nowrap"
            >
              Comerciar
            </button>
            <button
              type="button"
              onClick={() => handleVillageAction(nearbyVillage, 'pillage')}
              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-[11px] font-bold text-white cursor-pointer whitespace-nowrap"
            >
              Saquear
            </button>
          </div>
        )}

        {/* Quick Wild/Farm Animal Capture Strip when standing near an island animal */}
        {nearbyAnimal && !drawerOpen && mode === 'PLAYING' && (
          <div
            style={{
              top: `${
                nearbyVillage && !nearbyVillage.depleted
                  ? layoutPlan.stripTopPx + 38
                  : layoutPlan.stripTopPx
              }px`,
            }}
            className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-[#071828]/88 backdrop-blur-xs border border-emerald-400/80 rounded-lg px-2.5 py-1 shadow-xl transition-all duration-150 hover:drop-shadow-[0_6px_14px_rgba(52,211,153,0.34)] ${
              capturePulse ? 'capture-bar-pulse' : ''
            }`}
          >
            <Sprout
              className={`w-3.5 h-3.5 shrink-0 ${
                nearbyAnimal.capturable ? 'text-emerald-300' : 'text-rose-400'
              }`}
            />
            <span className="text-xs font-bold text-slate-100 whitespace-nowrap">
              {nearbyAnimal.name}
            </span>
            {nearbyAnimal.capturable ? (
              <button
                type="button"
                onClick={() => handleCaptureAnimal(nearbyAnimal)}
                className="px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 active:scale-95 transition-transform duration-150 text-[11px] font-bold text-white cursor-pointer whitespace-nowrap"
              >
                Capturar (1 Veg/Agu)
              </button>
            ) : (
              <span className="px-2 py-0.5 rounded bg-rose-950/90 border border-rose-500/50 text-[10px] font-bold text-rose-200 whitespace-nowrap">
                Salvaje indomable (No capturable)
              </span>
            )}
          </div>
        )}

        {/* Quick World NPC Interaction Strip (Armero, Forjador, Mercader, etc.) */}
        {nearbyWorldNpc && !drawerOpen && mode === 'PLAYING' && (
          <div
            style={{
              top: `${
                layoutPlan.stripTopPx +
                (nearbyVillage && !nearbyVillage.depleted ? 38 : 0) +
                (nearbyAnimal ? 38 : 0)
              }px`,
            }}
            className="absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-[#071828]/92 backdrop-blur-xs border border-cyan-400/80 rounded-lg px-2.5 py-1 shadow-xl"
          >
            <Store className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span className="text-xs font-bold text-slate-100 whitespace-nowrap">
              {nearbyWorldNpc.name} · {nearbyWorldNpc.title.split(' ')[0]}
            </span>
            <button
              type="button"
              onClick={() => setActiveMerchantNpc(nearbyWorldNpc)}
              className="px-2.5 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 text-[11px] font-bold text-white cursor-pointer whitespace-nowrap"
            >
              {nearbyWorldNpc.role === 'armero' || nearbyWorldNpc.role === 'forjador'
                ? 'Forjar / Comerciar'
                : 'Abrir Puesto'}
            </button>
          </div>
        )}

        {/* Orientation-Adaptive Collision-Free Bottom Controls Layer */}
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 transition-all duration-200 ${
            drawerOpen || introUi.active ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          {/* Left: Compact Analog Joystick */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              bottom: `${layoutPlan.edgePad}px`,
              left: `${layoutPlan.edgePad}px`,
            }}
            className="pointer-events-auto absolute z-20"
          >
            <VirtualJoystick
              scale={uiState.settings.joystickScale}
              opacity={uiState.settings.joystickOpacity}
              label="Mover"
              variant="move"
              onVector={(vx, vy) => {
                joyInputRef.current.x = vx;
                joyInputRef.current.y = vy;
                if (Math.hypot(vx, vy) > 0.05) {
                  pointerWorldRef.current.active = false;
                }
              }}
            />
          </div>

          {uiState.settings.twinStickMobile && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                bottom: `${layoutPlan.aimJoystickBottomPx}px`,
                right: `${layoutPlan.edgePad}px`,
              }}
              className="pointer-events-auto absolute z-20 transition-[bottom] duration-150"
            >
              <VirtualJoystick
                scale={Math.max(0.75, uiState.settings.joystickScale * 0.9)}
                opacity={uiState.settings.joystickOpacity}
                label="Apuntar"
                variant="aim"
                onVector={(vx, vy) => {
                  aimJoyInputRef.current = {
                    x: vx,
                    y: vy,
                    active: Math.hypot(vx, vy) > 0.22,
                  };
                  if (aimJoyInputRef.current.active) {
                    pointerWorldRef.current.active = false;
                  }
                }}
              />
            </div>
          )}

          {/* Center/Adaptive: Collapsible & Translucent Weapon Hotbar */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              bottom: `${layoutPlan.hotbarBottomPx}px`,
              left: `${layoutPlan.hotbarLeftPx}px`,
            }}
            className="pointer-events-auto touch-none absolute -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 transition-[bottom,left] duration-200"
          >
            {needsHullRepair && (
              <button
                type="button"
                onClick={handleRepairRaft}
                className="px-2.5 py-0.5 rounded bg-amber-500/80 hover:bg-amber-400 text-slate-950 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-md backdrop-blur-[2px]"
              >
                <Wrench className="w-3 h-3" />
                <span>Reparar Casco</span>
              </button>
            )}

            {!hotbarExpanded ? (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  lastActionPointerDownAtRef.current = performance.now();
                  setHotbarExpanded(true);
                }}
                onClick={() => {
                  if (performance.now() - lastActionPointerDownAtRef.current < 450) return;
                  setHotbarExpanded(true);
                }}
                title="Desplegar casillas de armas [1-5]"
                aria-label={`Arma equipada [${uiState.equippedSlot + 1}] ${equippedWeapon.name}. Toca para cambiar de arma`}
                className="touch-none px-2.5 py-1.5 rounded-xl bg-[#061522]/40 hover:bg-[#0b2338]/90 border border-[#2a567a]/55 text-slate-200 backdrop-blur-[2px] opacity-60 hover:opacity-100 hover:scale-105 active:scale-95 transition-all duration-150 cursor-pointer flex items-center gap-2 shadow-md"
              >
                <div className="w-5 h-5 rounded bg-[#05101b]/70 border border-[#2a567a]/50 flex items-center justify-center shrink-0">
                  <WeaponIcon
                    weaponId={equippedWeapon.id}
                    category={equippedWeapon.category}
                    className="w-4 h-4"
                  />
                </div>
                <span className="text-[10px] font-mono-num text-amber-300 font-extrabold">
                  [{uiState.equippedSlot + 1}]
                </span>
                <span className="text-[11px] font-bold truncate max-w-[82px]">
                  {equippedWeapon.name.split(' ')[0]}
                </span>
                <ChevronUp className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              </button>
            ) : (
              <div className="flex items-center gap-1 bg-[#061522]/85 backdrop-blur-xs border border-[#2a567a]/80 rounded-xl p-1.5 shadow-2xl">
                {uiState.hotbar.map((wId, idx) => {
                  const wDef = wId ? WEAPON_MAP[wId] : null;
                  const active = uiState.equippedSlot === idx;
                  const selectSlot = () => {
                    stateRef.current.equippedSlot = idx;
                    syncUi();
                    setHotbarExpanded(false);
                    if (!wId) {
                      setDrawerTab('arsenal');
                      setDrawerOpen(true);
                    }
                  };
                  return (
                    <button
                      key={idx}
                      type="button"
                      aria-label={`Arma ranura ${idx + 1}: ${wDef ? wDef.name : 'Vacío'}`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        lastActionPointerDownAtRef.current = performance.now();
                        selectSlot();
                      }}
                      onClick={() => {
                        if (performance.now() - lastActionPointerDownAtRef.current < 450) return;
                        selectSlot();
                      }}
                      className={`touch-none min-w-[52px] sm:min-w-[62px] h-10 px-1.5 py-1 rounded-lg border text-left hover:scale-105 hover:opacity-100 active:scale-95 transition-all duration-150 cursor-pointer flex items-center gap-1.5 shrink-0 ${
                        active
                          ? 'bg-[#173e5e]/95 border-amber-400 text-amber-200 ring-1 ring-amber-400/60 shadow-inner opacity-100 scale-[1.03]'
                          : 'bg-[#0a1d2d]/75 border-[#1d3d59] text-slate-300 opacity-85 hover:bg-[#102940] hover:border-[#2c5c85]'
                      }`}
                    >
                      <div className="shrink-0 w-5 h-5 rounded bg-[#05101b] border border-[#1d3d59] flex items-center justify-center">
                        <WeaponIcon
                          weaponId={wDef?.id}
                          category={wDef?.category}
                          className="w-4 h-4"
                        />
                      </div>
                      <div className="min-w-0 flex flex-col">
                        <span
                          className={`text-[9px] font-mono-num leading-none ${
                            active ? 'text-amber-300 font-extrabold' : 'text-slate-400'
                          }`}
                        >
                          [{idx + 1}]
                        </span>
                        <span className="text-[10px] font-bold truncate max-w-[36px] sm:max-w-[44px] leading-tight mt-0.5">
                          {wDef ? wDef.name.split(' ')[0] : 'Vacío'}
                        </span>
                      </div>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setHotbarExpanded(false)}
                  aria-label="Recoger casillas de armas"
                  title="Recoger barra de armas"
                  className="p-1.5 rounded-lg bg-[#0a1d2d]/75 hover:bg-[#143450] hover:scale-105 transition-all duration-150 border border-[#1d3d59] text-slate-300 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Right: Orientation-Adaptive Translucent Interaction + Action Cluster */}
          <div
            id="rightCluster"
            ref={rightClusterRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              bottom: `${layoutPlan.edgePad}px`,
              right: `${layoutPlan.edgePad}px`,
            }}
            className="pointer-events-auto touch-none absolute z-20 flex flex-col items-end gap-1.5 opacity-70 hover:opacity-100 focus-within:opacity-100 active:opacity-100 transition-opacity duration-150"
          >
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                lastActionPointerDownAtRef.current = performance.now();
                handleInteract();
              }}
              onClick={() => {
                if (performance.now() - lastActionPointerDownAtRef.current < 450) return;
                handleInteract();
              }}
              title="Botón de Interacción contextual: abrir cofres, capturar animales, comerciar, recolectar, regar o usar timón (Tecla G)"
              className={`touch-none min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold shadow-md backdrop-blur-[2px] cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap hover:scale-105 active:scale-95 transition-all duration-150 ${
                layoutPlan.useHorizontalActions ? 'min-w-[140px]' : 'w-full'
              } ${
                interactHint.active
                  ? 'bg-emerald-500/85 hover:bg-emerald-400 text-slate-950 ring-1 ring-emerald-300/60'
                  : 'bg-[#0e2a42]/60 hover:bg-[#153a59]/95 border border-[#2c5c85]/60 text-slate-200'
              }`}
            >
              <Hand className="w-3.5 h-3.5 shrink-0" />
              <span>{interactHint.label}</span>
            </button>

            <div
              className={
                layoutPlan.useHorizontalActions
                  ? 'flex flex-wrap items-center justify-end gap-1 max-w-[330px] lg:max-w-[430px]'
                  : 'grid grid-cols-2 gap-1.5'
              }
            >
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  lastAttackPointerDownAtRef.current = performance.now();
                  attackPointerIdRef.current = e.pointerId;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore environments without pointer capture
                  }
                  doPrimaryAction();
                  if (attackHoldTimerRef.current !== null) {
                    window.clearInterval(attackHoldTimerRef.current);
                  }
                  attackHoldTimerRef.current = window.setInterval(() => {
                    if (modeRef.current === 'PLAYING' && !uiOverlayOpenRef.current && !introRef.current.active) {
                      doPrimaryAction();
                    }
                  }, 210);
                }}
                onPointerUp={(e) => {
                  if (attackPointerIdRef.current === e.pointerId) {
                    attackPointerIdRef.current = null;
                    if (attackHoldTimerRef.current !== null) {
                      window.clearInterval(attackHoldTimerRef.current);
                      attackHoldTimerRef.current = null;
                    }
                  }
                }}
                onPointerCancel={() => {
                  attackPointerIdRef.current = null;
                  if (attackHoldTimerRef.current !== null) {
                    window.clearInterval(attackHoldTimerRef.current);
                    attackHoldTimerRef.current = null;
                  }
                }}
                onLostPointerCapture={() => {
                  attackPointerIdRef.current = null;
                  if (attackHoldTimerRef.current !== null) {
                    window.clearInterval(attackHoldTimerRef.current);
                    attackHoldTimerRef.current = null;
                  }
                }}
                onClick={() => {
                  if (performance.now() - lastAttackPointerDownAtRef.current < 450) return;
                  doPrimaryAction();
                }}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-rose-600/75 hover:bg-rose-500 hover:scale-105 active:scale-95 transition-all duration-150 text-white text-[11px] font-bold shadow-md backdrop-blur-[2px] cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap touch-none"
              >
                <Swords className="w-3.5 h-3.5" />
                <span>Atacar</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (uiState.st < 18) return;
                  lastActionPointerDownAtRef.current = performance.now();
                  doDash();
                }}
                onClick={() => {
                  if (performance.now() - lastActionPointerDownAtRef.current < 450) return;
                  doDash();
                }}
                disabled={uiState.st < 18}
                className="touch-none min-h-[32px] px-2.5 py-1 rounded-lg bg-sky-600/70 hover:bg-sky-500 hover:scale-105 disabled:opacity-35 disabled:hover:scale-100 active:scale-95 transition-all duration-150 text-white text-[11px] font-bold shadow-md backdrop-blur-[2px] cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Esquivar</span>
              </button>

              {uiState.haki?.unlocked && uiState.haki.conquerorLv > 0 && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if ((uiState.haki?.conquerorCd || 0) > 0) return;
                    lastActionPointerDownAtRef.current = performance.now();
                    handleActivateConquerorHaki();
                  }}
                  onClick={() => {
                    if (performance.now() - lastActionPointerDownAtRef.current < 450) return;
                    handleActivateConquerorHaki();
                  }}
                  disabled={(uiState.haki.conquerorCd || 0) > 0}
                  title="Desatar Haki del Conquistador (Tecla H)"
                  className="touch-none min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-500/80 hover:bg-amber-400 active:scale-95 transition-all duration-150 disabled:opacity-45 text-slate-950 text-[11px] font-extrabold shadow-md cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>
                    {(uiState.haki.conquerorCd || 0) > 0
                      ? `Haki ${Math.ceil(uiState.haki.conquerorCd || 0)}s`
                      : 'Haki [H]'}
                  </span>
                </button>
              )}

              {uiState.ancientWeaponAwakened && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if ((uiState.ancientWeaponCd || 0) > 0) return;
                    lastActionPointerDownAtRef.current = performance.now();
                    handleFireAncientWeapon();
                  }}
                  onClick={() => {
                    if (performance.now() - lastActionPointerDownAtRef.current < 450) return;
                    handleFireAncientWeapon();
                  }}
                  disabled={(uiState.ancientWeaponCd || 0) > 0}
                  title="Disparar Cañón Solar Ancestral Aegis Solis (Tecla X)"
                  className="touch-none min-h-[32px] px-2.5 py-1 rounded-lg bg-yellow-400/90 hover:bg-yellow-300 active:scale-95 transition-all duration-150 disabled:opacity-45 text-slate-950 text-[11px] font-extrabold shadow-md cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>
                    {(uiState.ancientWeaponCd || 0) > 0
                      ? `Aegis ${Math.ceil(uiState.ancientWeaponCd || 0)}s`
                      : 'Aegis [X]'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Slideable / Collapsible Drawer (Pauses in solo; live world + Bartolomé Barrier in multiplayer rooms!) */}
        <SlideDrawer
          open={drawerOpen}
          tab={drawerTab}
          state={uiState}
          currentIslandId={currentIslandId}
          currentIslandName={currentIslandName}
          discoveredIslands={discoveredIslandsList}
          inShelter={inShelter}
          nearbyVillage={nearbyVillage}
          nearbyWorldNpc={nearbyWorldNpc}
          onClose={handleCloseDrawer}
          onTabChange={setDrawerTab}
          onEquipWeapon={handleEquipWeapon}
          onCraftWeapon={handleCraftWeapon}
          onCraftTechPiece={handleCraftTechPiece}
          onRepairRaft={handleRepairRaft}
          onCookStew={handleCookStew}
          onCraftConsumable={handleCraftConsumable}
          onUpgradeRaft={handleUpgradeRaft}
          onUnlockWarshipPassive={handleUnlockWarshipPassive}
          onUnlockNuclearShield={handleUnlockNuclearShield}
          onCraftRadiationSuit={handleCraftRadiationSuit}
          onBuildShipRadio={handleBuildShipRadio}
          onBrewAlcohol={handleBrewAlcohol}
          onDrinkAlcohol={handleDrinkAlcohol}
          onBuildOnIsland={handleBuildOnIsland}
          onUpgradeAge={handleUpgradeAge}
          onTrainIslandUnit={handleTrainIslandUnit}
          onResearchAoeTech={handleResearchAoeTech}
          onRepairStructures={handleRepairStructures}
          onFoundSettlement={handleFoundSettlement}
          onUpgradeSettlement={handleUpgradeSettlement}
          onDesignateHqIsland={handleDesignateHqIsland}
          onSaveCheckpoint={handleSaveCheckpointZero}
          onDeclareIslandWar={handleDeclareIslandWar}
          onKingdomAction={handleKingdomAction}
          onFoundOrUpgradeClan={handleFoundOrUpgradeClan}
          onUnlockClanPerk={handleUnlockClanPerk}
          onClanAction={handleClanAction}
          onVillageAction={handleVillageAction}
          onTrade={handleTrade}
          onRecruitOrUpgradeSurvivor={handleRecruitOrUpgradeSurvivor}
          onToggleRelic={handleToggleRelic}
          onUnlockSecondRelicSlot={handleUnlockSecondRelicSlot}
          onSelectTitle={handleSelectTitle}
          onToggleDonorSkin={handleToggleDonorSkin}
          onRomanceAction={handleRomanceAction}
          onHaveChild={handleHaveChild}
          onSendChildMission={handleSendChildMission}
          onBuildFarmPlot={handleBuildFarmPlot}
          onPlantCrop={handlePlantCrop}
          onWaterPlot={handleWaterPlot}
          onEatVeg={handleEatVeg}
          onCookGreenStew={handleCookGreenStew}
          onFeedCaptiveAnimal={handleFeedCaptiveAnimal}
          onBreedCaptiveAnimal={handleBreedCaptiveAnimal}
          onTalkToNpc={handleOpenNpcChat}
          onOpenWorldNpc={handleOpenWorldNpcInDrawer}
          onUpgradeHaki={handleUpgradeHaki}
          onToggleArmamentHaki={handleToggleArmamentHaki}
          onActivateConquerorHaki={handleActivateConquerorHaki}
          onUpgradeShipModule={handleUpgradeShipModule}
          onAwakenAncientWeapon={handleAwakenAncientWeapon}
          onFireAncientWeapon={handleFireAncientWeapon}
          roomState={roomUi}
          clanBotRoster={clanBotRosterSummary}
          onJoinRoomClan={handleJoinRoomClan}
          onLeaveRoomClan={handleLeaveRoomClan}
          onLeaveAnyClan={handleLeaveAnyClan}
          onJoinRivalClan={handleJoinRivalClan}
          onBreakBotAlliance={handleBreakBotAlliance}
          onBreakRivalClanAlliance={handleBreakRivalClanAlliance}
          onBreakKingdomAlliance={handleBreakKingdomAlliance}
          onToggleClanBot={handleToggleClanBot}
          onPayClanUpkeep={handlePayClanUpkeep}
          onUpgradeClanBastion={handleUpgradeClanBastion}
          onDepositResource={handleDepositResource}
          onWithdrawResource={handleWithdrawResource}
          onDepositSurplus={handleDepositSurplus}
          onUpgradeShipHold={handleUpgradeShipHold}
          worldNpcs={worldNpcsRef.current}
          playerX={playerRef.current.x}
          playerY={playerRef.current.y}
        />

        {!drawerOpen && !introUi.active && mode === 'PLAYING' && (
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            style={{
              top: `${layoutPlan.drawerBtnTopPx}px`,
              right: `${layoutPlan.drawerBtnRightPx}px`,
            }}
            className="absolute z-20 p-2 rounded-lg bg-[#081a2b]/65 hover:bg-[#102d47]/95 border border-[#285175]/70 text-amber-300 text-xs font-bold shadow-md backdrop-blur-[2px] opacity-75 hover:opacity-100 hover:scale-105 transition-all duration-150 cursor-pointer flex items-center justify-center"
            title="Desplegar menú lateral (Tab)"
          >
            <Shield className="w-3.5 h-3.5" />
          </button>
        )}

        {(bootSequenceDone || mode !== 'TITLE_MENU') && (
          <GameOverlay
            mode={mode}
            state={uiState}
            hasSave={hasSave}
            onStartNew={startNewGame}
            onContinue={continueGame}
            onResume={handleResumeGame}
            onRestart={startNewGame}
            onSaveGame={handleSaveGame}
            onOpenSettings={handleOpenSettings}
            onOpenAccount={handleOpenAccount}
            onChangeDifficulty={handleChangeDifficulty}
            onToggleSound={handleToggleSoundDirect}
            onChangeLanguage={handleChangeLanguage}
            onRespawnCheckpoint={handleRespawnAtCheckpoint}
            onBuyExtraLife={handleOpenExtraLifeDonation}
            onOpenDonations={handleOpenDonations}
            onOpenCredits={handleOpenCredits}
            onOpenInstall={handleOpenInstall}
            onOpenMultiplayer={handleOpenMultiplayer}
            roomSnapshot={roomUi}
            isFullscreen={fullscreen.isFullscreen}
            fullscreenSupported={fullscreen.supported}
            onToggleFullscreen={handleToggleFullscreenDirect}
          />
        )}

        <BootSequenceOverlay
          active={!bootSequenceDone}
          soundEnabled={uiState.sound}
          onComplete={handleBootComplete}
        />
      </main>

      {destinyModalOpen && (
        <Suspense fallback={null}>
          <DestinyTreeModal
            open={destinyModalOpen}
            state={uiState}
            onClose={handleCloseDestiny}
            onUnlockNode={handleUnlockDestinyNode}
          />
        </Suspense>
      )}

      {newspaperOpen && (
        <Suspense fallback={null}>
          <NewspaperModal
            open={newspaperOpen}
            state={uiState}
            roomName={roomUi.mode === 'room' && roomUi.status === 'connected' ? roomUi.roomName || roomUi.roomId : null}
            aiLoading={newsAiLoading}
            aiError={newsAiError}
            onGenerateAiEdition={handleGenerateAiNewspaperCurrent}
            onRevealBlackMarketNews={handleRevealBlackMarketNews}
            onClose={handleCloseNewspaper}
            onHuntBounty={handleHuntBounty}
          />
        </Suspense>
      )}

      {profileOpen && (
        <Suspense fallback={null}>
          <ProfileLeaderboardModal
            open={profileOpen}
            state={uiState}
            leaderboard={leaderboard}
            loading={leaderboardLoading}
            isOnline={isOnline}
            lastSyncedAt={lastSyncedAt}
            pendingSync={pendingSync}
            onClose={handleCloseProfile}
            onSaveProfile={handleSaveProfile}
            onRefreshLeaderboard={handleRefreshLeaderboardTrue}
            onOpenCredits={handleOpenCredits}
          />
        </Suspense>
      )}

      <MiniProfileModal
        open={miniProfileOpen}
        state={uiState}
        myRank={myRank}
        onClose={() => setMiniProfileOpen(false)}
        onOpenFullLeaderboard={() => {
          setMiniProfileOpen(false);
          setProfileOpen(true);
        }}
      />

      <CreditsModal
        open={creditsOpen}
        onClose={handleCloseCredits}
        onOpenDonations={handleOpenDonations}
      />

      <DonationModal
        open={donationOpen}
        purpose={donationPurpose}
        playerProfileId={uiState.playerProfile.id}
        defaultDonorName={uiState.playerProfile.name}
        donorUnlocked={uiState.donorUnlocked}
        donorSkinEnabled={uiState.donorSkinEnabled}
        onToggleDonorSkin={handleToggleDonorSkin}
        onClose={() => setDonationOpen(false)}
        onDonationRecorded={(
          amountCop: number,
          donorName: string,
          verifiedPurpose?: 'donation' | 'extra_life',
          instantRewards?: BrebRewardPayload | null,
          packName?: string
        ) => {
          const s = stateRef.current;
          const rw = instantRewards || {};
          if (rw.donorUnlock !== false) {
            s.donorUnlocked = true;
            s.donorSkinEnabled = true;
            saveDonorUnlocked(true);
            if (!s.unlockedTitles.includes('title_mecenas_cenizas')) {
              s.unlockedTitles.push('title_mecenas_cenizas');
            }
            s.activeTitleId = 'title_mecenas_cenizas';
          }

          if (rw.oro) s.resources.oro += rw.oro;
          if (rw.gui) s.resources.gui += rw.gui;
          if (rw.mad) s.resources.mad += rw.mad;
          if (rw.hie) s.resources.hie += rw.hie;
          if (rw.tit) s.resources.tit += rw.tit;
          if (rw.cri) s.resources.cri += rw.cri;
          if (rw.tec) s.resources.tec += rw.tec;
          if (rw.frag_epico) s.resources.frag_epico += rw.frag_epico;
          if (rw.frag_legendario) s.resources.frag_legendario += rw.frag_legendario;
          if (rw.frag_divino) s.resources.frag_divino += rw.frag_divino;

          s.maxHp = computeEffectiveMaxHp(s);
          s.hp = Math.min(s.maxHp, s.hp + 25);

          const isExtraLife =
            verifiedPurpose === 'extra_life' ||
            donationPurpose === 'extra_life' ||
            Boolean(rw.extraLives);

          if (isExtraLife || rw.extraLives) {
            const addedLives = rw.extraLives && rw.extraLives > 0 ? rw.extraLives : 1;
            s.extraLivesPurchased = (s.extraLivesPurchased || 0) + addedLives;
          }

          saveState(s);
          syncUi();
          syncLeaderboard(false);
          sfx.levelUp(s.sound);

          if (isExtraLife && !rw.oro && !rw.frag_epico && !rw.frag_legendario && !rw.frag_divino) {
            setDonationOpen(false);
            showToast(
              `❤️ ¡+1 Vida Extra aprobada y activada (${getRemainingLives(s)} disponible) vía Bre-B (@3155552964)!`
            );
            return;
          }

          setDonationOpen(false);
          showToast(
            `✅ ¡Apoyo Bre-B ($${Math.round(amountCop).toLocaleString('es-CO')} COP${packName ? ` · ${packName}` : ''}) aprobado y acreditado para ${donorName}!`
          );
        }}
      />

      {storyOpen && (
        <Suspense fallback={null}>
          <StoryMissionsModal
            open={storyOpen}
            canStartMissions={mode === 'PLAYING' || mode === 'PAUSED'}
            state={uiState}
            playerX={playerRef.current.x}
            playerY={playerRef.current.y}
            onClose={handleCloseStory}
            onStartMission={handleStartStoryMission}
            onResolveChoice={handleResolveStoryChoice}
          />
        </Suspense>
      )}

      {pendingDilemmaId && (
        <Suspense fallback={null}>
          <StoryDilemmaPopup
            missionId={pendingDilemmaId}
            onResolveChoice={handleResolveStoryChoice}
            onDefer={handleDeferDilemma}
          />
        </Suspense>
      )}

      <PausedDialogueOverlay
        queue={dialogueQueue}
        onNext={handleNextPausedDialogue}
        onSkipAll={() => setDialogueQueue([])}
      />

      <NpcChatModal
        session={npcChatSession}
        state={uiState}
        onSelectChoice={handleSelectNpcChoice}
        onSendFreeMessage={handleSendFreeNpcMessage}
        onToggleAiMode={handleToggleNpcAiMode}
        onNextStep={handleNextNpcStep}
        onClose={() => updateNpcChatSession(null)}
      />

      {worldMapOpen && (
        <Suspense fallback={null}>
          <WorldMapModal
            open={worldMapOpen}
            state={uiState}
            player={playerRef.current}
            raft={raftRef.current}
            islands={islandsRef.current}
            enemies={enemiesRef.current}
            worldNpcs={worldNpcsRef.current}
            remotePlayers={roomUi.players}
            sharedEvents={roomUi.sharedEvents}
            claimedIslands={roomUi.claimedIslands}
            voiceSnapshot={voiceUi}
            onToggleMuteVoicePeer={handleToggleMuteVoicePeerDirect}
            onSetWaypoint={(wp) => {
              stateRef.current.customWaypoint = wp;
              saveState(stateRef.current);
              syncUi();
              showToast(wp ? `📍 Ruta fijada: ${wp.label}` : 'Marca de ruta eliminada');
            }}
            onClose={handleCloseMap}
          />
        </Suspense>
      )}

      <MultiplayerModal
        open={multiplayerOpen}
        roomState={roomUi}
        voiceSnapshot={voiceUi}
        onToggleVoice={() => {
          void proximityVoiceRef.current?.toggleMic();
        }}
        onToggleListenVoice={() => {
          const enabled = proximityVoiceRef.current?.toggleListenOthers();
          showToast(
            enabled ? '🔊 Escuchando voz de otros jugadores' : '🔇 Voz de otros jugadores silenciada'
          );
        }}
        onToggleMuteVoicePeer={(playerId) => {
          const muted = proximityVoiceRef.current?.toggleMutePeer(playerId);
          showToast(muted ? '🔇 Jugador silenciado en voz' : '🔊 Audio del jugador activado');
        }}
        playerName={uiState.playerProfile.name || 'Lufro D. Marea'}
        onClose={() => setMultiplayerOpen(false)}
        onSwitchToSinglePlayer={() => {
          proximityVoiceRef.current?.handleRoomDisconnected();
          multiplayerClientRef.current?.disconnectToSinglePlayer();
          switchActiveSaveContext(null);
          showToast('🧭 Modo Un Jugador activado (progreso local independiente)');
        }}
        onJoinRoom={(roomId, opts) => {
          activeInstanceRef.current = null;
          setActiveInstanceUi(null);
          setNearbyEnterableVillage(null);
          const joinSeq = beginLoadingTransition({
            kind: 'multiplayer_join',
            title: `Conectando a Sala ${roomId}`,
            subtitle: 'Enlazando servidor multijugador y verificando semilla...',
            maxTimeoutMs: 9000,
          });
          pendingRoomJoinTransitionRef.current = { seq: joinSeq, roomId };
          proximityVoiceRef.current?.handleRoomDisconnected();
          switchActiveSaveContext(roomId);
          activeWorldSeedRef.current = -1;
          pendingRoomHqReclaimRef.current = Boolean(stateRef.current.hqIslandId);
          multiplayerClientRef.current?.connect(roomId, buildRoomPlayerSnapshot(), opts);
        }}
        onSendChat={(text) => multiplayerClientRef.current?.sendChatMessage(text) ?? false}
      />

      <SettingsModal
        open={settingsOpen}
        sound={uiState.sound}
        language={uiState.language || 'es'}
        settings={uiState.settings}
        state={uiState}
        gamepadConnected={gamepad.connected}
        isFullscreen={fullscreen.isFullscreen}
        fullscreenSupported={fullscreen.supported}
        onToggleFullscreen={() => void fullscreen.toggle()}
        onClose={() => setSettingsOpen(false)}
        onToggleSound={() => {
          stateRef.current.sound = !stateRef.current.sound;
          saveState(stateRef.current);
          syncUi();
        }}
        onChangeLanguage={(lang) => {
          if (lang === 'es' || lang === 'en') handleChangeLanguage(lang);
        }}
        onChangeSettings={handleChangeSettings}
        onResetSettings={handleResetSettings}
        onImportSave={(saveObj, sourceLabel) => {
          const merged = mergeLoadedState(saveObj);
          stateRef.current = merged;
          saveState(merged, undefined, true);
          resetWorldEntities();
          if (merged.checkpoint) {
            raftRef.current.x = merged.checkpoint.raftX;
            raftRef.current.y = merged.checkpoint.raftY;
            playerRef.current.x = merged.checkpoint.x;
            playerRef.current.y = merged.checkpoint.y;
            camRef.current = { x: merged.checkpoint.x, y: merged.checkpoint.y };
            ensureChunksAround(merged.checkpoint.x, merged.checkpoint.y);
          }
          setHasSave(true);
          syncUi();
          showToast(`💾 Partida restaurada desde ${sourceLabel} (Día ${merged.dayCount} · Nv.${merged.level})`);
        }}
        onNotify={(msg) => showToast(msg)}
      />

      <AccountModal
        open={accountOpen}
        state={uiState}
        onClose={() => setAccountOpen(false)}
        onSyncAccountProfile={(captainName, country, profileId) => {
          const s = stateRef.current;
          s.playerProfile.name = captainName;
          s.playerProfile.country = country;
          if (profileId) s.playerProfile.id = profileId;
          saveProfile(s.playerProfile);
          saveState(s);
          syncUi();
          syncLeaderboard(true);
        }}
        onLoadCloudSave={(saveData) => {
          const merged = mergeLoadedState(saveData as Partial<PersistentState>);
          stateRef.current = merged;
          saveState(merged);
          resetWorldEntities();
          syncUi();
          setHasSave(true);
          showToast('☁️ Partida cargada desde la nube');
        }}
        onNotify={(text) => showToast(text)}
      />

      <NpcMerchantModal
        npc={activeMerchantNpc}
        state={uiState}
        player={playerRef.current}
        onClose={() => setActiveMerchantNpc(null)}
        onForgeWeapon={handleNpcForgeWeapon}
        onTradeAction={handleNpcTradeAction}
        onOpenChat={(npc) => {
          setActiveMerchantNpc(null);
          handleOpenNpcChat(npc.id, npc.name);
        }}
      />

      <BotInteractionModal
        ship={selectedBotId ? worldBotShipsRef.current.getShipById(selectedBotId) || null : null}
        dialogueText={botDialogueText}
        playerGold={uiState.resources.oro || 0}
        playerWood={uiState.resources.mad || 0}
        clanFounded={uiState.clan.founded}
        onClose={() => setSelectedBotId(null)}
        onTalk={(shipId) => {
          const res = worldBotShipsRef.current.interactWithShip(shipId, 'talk', stateRef.current);
          setBotDialogueText(res.dialogue || res.message);
          if (
            multiplayerClientRef.current?.isConnectedToRoom() &&
            multiplayerClientRef.current.isRoomBotLeader()
          ) {
            multiplayerClientRef.current.syncRoomBots(
              worldBotShipsRef.current.getSyncRecords(),
              true
            );
          }
        }}
        onTrade={(shipId, tradeMode) => {
          const action = tradeMode === 'buy_iron' ? 'trade_buy_iron' : 'trade_sell_wood';
          const res = worldBotShipsRef.current.interactWithShip(shipId, action, stateRef.current);
          setBotDialogueText(res.dialogue || res.message);
          showToast(res.message);
          if (res.ok) {
            if (
              multiplayerClientRef.current?.isConnectedToRoom() &&
              multiplayerClientRef.current.isRoomBotLeader()
            ) {
              multiplayerClientRef.current.syncRoomBots(
                worldBotShipsRef.current.getSyncRecords(),
                true
              );
            }
            sfx.pickup(stateRef.current.sound);
            saveState(stateRef.current);
            syncUi();
          }
        }}
        onProposeAlliance={(shipId) => {
          const res = worldBotShipsRef.current.interactWithShip(
            shipId,
            'propose_alliance',
            stateRef.current
          );
          setBotDialogueText(res.dialogue || res.message);
          showToast(res.message);
          if (res.ok) {
            if (
              multiplayerClientRef.current?.isConnectedToRoom() &&
              multiplayerClientRef.current.isRoomBotLeader()
            ) {
              multiplayerClientRef.current.syncRoomBots(
                worldBotShipsRef.current.getSyncRecords(),
                true
              );
            }
            sfx.levelUp(stateRef.current.sound);
            saveState(stateRef.current);
            syncUi();
          }
        }}
        onBreakAlliance={handleBreakBotAlliance}
        onAttack={(shipId) => {
          const ship = worldBotShipsRef.current.getShipById(shipId);
          setSelectedBotId(null);
          if (ship) {
            const ang = Math.atan2(ship.y - playerRef.current.y, ship.x - playerRef.current.x);
            doPrimaryAction(ang);
          }
        }}
      />

      {hybridBoardOpen && (
        <Suspense fallback={null}>
          <HybridBoardModal
            open={hybridBoardOpen}
            onClose={handleCloseHybridBoard}
            backend={hybridPersistence.backend}
            deviceRecommendation={deviceRecommendation}
            profileName={hybridProfileName}
            onChangeProfile={handleChangeHybridProfile}
            turboMode={hybridTurboMode}
            onToggleTurboMode={handleToggleHybridTurboMode}
            autoAdaptEnabled={hybridAutoAdaptEnabled}
            onToggleAutoAdapt={handleToggleHybridAutoAdapt}
            onResetDefaults={handleResetHybridDefaults}
            lanOnline={hybridLanOnline}
            onToggleLan={setHybridLanOnline}
            cloudOnline={hybridCloudOnline}
            onToggleCloud={setHybridCloudOnline}
            upsState={hybridUpsState}
            onChangeUpsState={setHybridUpsState}
            cpuLoadPct={hybridCpuLoadPct}
            onChangeCpuLoadPct={setHybridCpuLoadPct}
            cpuTempC={hybridCpuTempC}
            onChangeCpuTempC={setHybridCpuTempC}
            lanUtilPct={hybridLanUtilPct}
            onChangeLanUtilPct={setHybridLanUtilPct}
            snapshot={hybridSnapshot}
            pendingSync={hybridPendingSync}
            perfSnapshot={perfSnapshot}
            onRecalibrateBaseline={() => {
              perfTrackerRef.current.captureBaseline();
              setPerfSnapshot({ ...perfTrackerRef.current.getLatest() });
            }}
            lastDecision={hybridLastDecision}
            lastOutput={hybridLastOutput}
            onCommitGameTick={handleCommitHybridGameTick}
            onFlushOutbox={handleFlushHybridOutbox}
            titanLinkStatus={titanLinkStatus}
            titanSyncing={titanSyncing}
            onProbeAndSyncTitan={handleProbeAndSyncTitan}
            agentCompany={agentCompanyUi}
            agentCacheStats={agentCacheStatsUi}
          />
        </Suspense>
      )}
      <InstallAppModal open={installOpen} onClose={handleCloseInstall} />
      <PerfHudBadge visible={Boolean(uiState.settings?.showPerfHud)} snapshot={perfSnapshot} />
      <TransitionLoadingOverlay transition={loadingTransition} />
    </div>
  );
}

import {
  DAY_CYCLE_SECONDS,
  DEFAULT_CHUNK_RENDER_RADIUS,
  getHakiBonuses,
  getIslandCorralLimit,
  getRaftCorralLimit,
  getRaftHalfSize,
  getRelicTotals,
} from './constants';
import { SITUATIONAL_META } from './needsAndPsychology';
import { SURVIVORS_CATALOG } from './destinyTree';
import { ROMANCE_CANDIDATES, CROPS_CATALOG, TITLE_MAP } from './socialAndKingdoms';
import { WEAPON_MAP } from './weapons';
import { getEnemyFaction, getEnemyObservationRadius } from './entityAi';
import { CHUNK_SIZE, getIslandFactionControl, getPirateRankInfo, isCursedFogOceanAt, MYSTERY_MAP } from './worldGen';
import { shiftHexColor } from './proyectoNDna';
import { isBotStructureFriendly } from './clanDiplomacy';
import { drawFishFrenzySchools, drawOceanCurrents, drawWeatherOverlay } from './renderEnvironment';
import {
  drawCachedBeamCone,
  drawCachedRadialGlow,
  getCachedScreenRadialGradient,
  type GradientStop,
} from './renderGradients';
import {
  applyCachedPattern,
  drawArticulatedTopDownAvatar,
  drawHandTorchOrLantern,
  drawVesselLanternSconce,
  drawWorldSeaTextureLayer,
  fillTexturedBox,
  getCachedTorchBloomSprite,
  type ArticulatedAvatarOptions,
  type TorchLightKind,
} from './shipAndWorldTextures';
import { drawRedesignedPlayerVessel, drawStyledParkedPirateBoat, getPlayerVesselTorchOffsets } from './shipRenderer';
import {
  drawBartolomeBarrier,
  drawCampfireVisual,
  drawLogPoseWidget,
  drawMinimap,
  drawRemoteCaptainAndVessel,
  drawWorldBotShip,
} from './renderOverlays';
import type {
  ActiveNpcChatRenderInfo,
  AnimalEntity,
  CaptiveAnimal,
  ComicBubble,
  CompoundWallSegment,
  EnemyEntity,
  ExplosionFx,
  FarmPlot,
  FloatingDrop,
  FloatingPopup,
  GraphicsQualityMode,
  IntroCutsceneState,
  IslandEntity,
  IslandStructure,
  IslandUnit,
  NpcAnimState,
  NpcAttitudeMood,
  NpcLiveVisualState,
  PersistentState,
  PlayerEntity,
  ProjectileEntity,
  ProyectoNDnaPhenotype,
  RaftEntity,
  RandomEventState,
  RescueBoatEntity,
  SlashFx,
  SplashFx,
  WeatherType,
  WorldBotShipEntity,
  WorldNpcEntity,
} from './types';
import type { ClaimedRoomIsland, RemotePlayerState, SharedWorldEvent } from './multiplayer';
import type { AdaptivePerfProfile } from './perfDiagnostics';

export type { NpcAnimState };

export interface TopDownRenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  camX: number;
  camY: number;
  time: number;
  shake: number;
  weather: WeatherType;
  lightningAlpha: number;
  dangerousWater: boolean;
  randomEvent: RandomEventState;
  uiPaused: boolean;
  state: PersistentState;
  raft: RaftEntity;
  player: PlayerEntity;
  islands: IslandEntity[];
  animals: AnimalEntity[];
  enemies: EnemyEntity[];
  projectiles: ProjectileEntity[];
  drops: FloatingDrop[];
  explosions: ExplosionFx[];
  splashes: SplashFx[];
  slashes: SlashFx[];
  pops: FloatingPopup[];
  comics: ComicBubble[];
  introCutscene?: IntroCutsceneState;
  activeNpcChat?: ActiveNpcChatRenderInfo | null;
  npcLiveStates?: Record<string, NpcLiveVisualState>;
  worldNpcs?: WorldNpcEntity[];
  nearbyWorldNpcId?: string | null;
  compoundWalls?: CompoundWallSegment[];
  rescueBoats?: RescueBoatEntity[];
  camZoom?: number;
  logPoseTarget?: { x: number; y: number; name: string } | null;
  remotePlayers?: RemotePlayerState[];
  sharedEvents?: SharedWorldEvent[];
  claimedIslands?: ClaimedRoomIsland[];
  localClanId?: string;
  localClanTag?: string;
  barrierActive?: boolean;
  worldBotShips?: WorldBotShipEntity[];
  turboMode?: boolean;
  lowOverhead?: boolean;
  adaptivePerf?: AdaptivePerfProfile;
  chunkRenderRadius?: number;
  dayClock?: number;
}

let frameLowOverhead = false;
let frameSkipShadows = false;
let frameAdaptiveLevel = 0;

// Reusable per-frame containers (cleared every frame, zero per-frame allocations)
const _frameOfflineClaimsByIsland = new Map<string, ClaimedRoomIsland>();
const _frameOfflineShroudedIslands: IslandEntity[] = [];
const _frameIslandsById = new Map<string, IslandEntity>();
const _frameCulledIslands: IslandEntity[] = [];

interface IslandPalette {
  shore: string;
  wetSand: string;
  inner: string;
  innerHi: string;
  ring: string;
}

const ISLAND_BIOME_PALETTES: Record<IslandEntity['biome'], IslandPalette> = {
  tropical: { shore: '#f3d999', wetSand: '#d9b978', inner: '#256c3e', innerHi: '#349456', ring: 'rgba(125, 211, 252, 0.25)' },
  desierto: { shore: '#fde68a', wetSand: '#e2bd64', inner: '#d99b26', innerHi: '#f5be41', ring: 'rgba(250, 204, 21, 0.24)' },
  volcanica: { shore: '#78716c', wetSand: '#57534e', inner: '#292524', innerHi: '#44403c', ring: 'rgba(249, 115, 22, 0.24)' },
  minera: { shore: '#a8a29e', wetSand: '#78716c', inner: '#44403c', innerHi: '#57534e', ring: 'rgba(148, 163, 184, 0.24)' },
  chatarra: { shore: '#c2b280', wetSand: '#96875b', inner: '#3f4d5e', innerHi: '#526378', ring: 'rgba(56, 189, 248, 0.24)' },
  pirata: { shore: '#e7c687', wetSand: '#b8945a', inner: '#5c2626', innerHi: '#783232', ring: 'rgba(225, 29, 72, 0.26)' },
  pradera: { shore: '#f3d999', wetSand: '#d4b472', inner: '#2e8b4e', innerHi: '#4ade80', ring: 'rgba(74, 222, 128, 0.24)' },
  abisal: { shore: '#818cf8', wetSand: '#4f46e5', inner: '#1e1b4b', innerHi: '#312e81', ring: 'rgba(192, 132, 252, 0.30)' },
  zombie: { shore: '#9ca3af', wetSand: '#6b7280', inner: '#1e3a2f', innerHi: '#3f6212', ring: 'rgba(132, 204, 22, 0.28)' },
  glaciar: { shore: '#e0f2fe', wetSand: '#7dd3fc', inner: '#bae6fd', innerHi: '#f0f9ff', ring: 'rgba(186, 230, 253, 0.34)' },
  jungla: { shore: '#ebd59b', wetSand: '#c8ab6c', inner: '#14532d', innerHi: '#15803d', ring: 'rgba(34, 197, 94, 0.26)' },
  celestial: { shore: '#fef9c3', wetSand: '#fde68a', inner: '#e0f2fe', innerHi: '#fef08a', ring: 'rgba(253, 224, 71, 0.32)' },
  niebla_maldita: { shore: '#94a3b8', wetSand: '#475569', inner: '#1e293b', innerHi: '#334155', ring: 'rgba(148, 163, 184, 0.30)' },
};

const OCEAN_SCREEN_STOPS: Record<'swim' | 'danger' | 'storm' | 'night' | 'day', readonly GradientStop[]> = {
  swim: [[0, '#0a4866'], [1, '#041a29']],
  danger: [[0, '#0f3642'], [1, '#05151e']],
  storm: [[0, '#09314a'], [1, '#041421']],
  night: [[0, '#0b3c58'], [1, '#061d2e']],
  day: [[0, '#0f5478'], [1, '#061d2e']],
};

const CURSED_FOG_SCREEN_STOPS: readonly GradientStop[] = [
  [0, 'rgba(30, 41, 59, 0.06)'],
  [1, 'rgba(15, 23, 42, 0.44)'],
];

const SWIM_VIGNETTE_STOPS: readonly GradientStop[] = [
  [0, 'rgba(0,0,0,0)'],
  [1, 'rgba(3, 24, 38, 0.45)'],
];

const INTRO_RAFT_GLOW_STOPS: readonly GradientStop[] = [
  [0, 'rgba(251, 191, 36, 0.34)'],
  [1, 'rgba(56, 189, 248, 0)'],
];
const SHROUDED_DOME_STOPS: readonly GradientStop[] = [
  [0, 'rgba(226, 232, 240, 0.72)'],
  [0.55, 'rgba(148, 163, 184, 0.66)'],
  [0.88, 'rgba(71, 85, 105, 0.56)'],
  [1, 'rgba(56, 189, 248, 0.32)'],
];
const SANCTUARY_DOME_STOPS: readonly GradientStop[] = [
  [0, 'rgba(16, 185, 129, 0.04)'],
  [0.8, 'rgba(16, 185, 129, 0.09)'],
  [1, 'rgba(16, 185, 129, 0)'],
];
const DONOR_SHELTER_GLOW_STOPS: readonly GradientStop[] = [
  [0, 'rgba(251, 191, 36, 0.24)'],
  [1, 'rgba(16, 185, 129, 0)'],
];
const DONOR_PLAYER_GLOW_STOPS: readonly GradientStop[] = [
  [0, 'rgba(251, 191, 36, 0.34)'],
  [1, 'rgba(16, 185, 129, 0)'],
];
const SZS_GLOW_STOPS: readonly GradientStop[] = [
  [0, 'rgba(253, 224, 71, 0.4)'],
  [1, 'rgba(253, 224, 71, 0)'],
];
const ABYSMAL_BOSS_STOPS: readonly GradientStop[] = [
  [0, 'rgba(192, 38, 211, 0.34)'],
  [1, 'rgba(2, 6, 23, 0)'],
];
const ABYSMAL_MINI_STOPS: readonly GradientStop[] = [
  [0, 'rgba(6, 182, 212, 0.28)'],
  [1, 'rgba(2, 6, 23, 0)'],
];
const LEVIATHAN_GLOW_STOPS = {
  elder: [
    [0, 'rgba(153, 27, 27, 0.32)'],
    [1, 'rgba(6, 78, 59, 0)'],
  ] as readonly GradientStop[],
  baby: [
    [0, 'rgba(56, 189, 248, 0.22)'],
    [1, 'rgba(6, 78, 59, 0)'],
  ] as readonly GradientStop[],
  adult: [
    [0, 'rgba(8, 145, 178, 0.26)'],
    [1, 'rgba(6, 78, 59, 0)'],
  ] as readonly GradientStop[],
};
const DEVIL_FRUIT_GLOW_STOPS = {
  hielo: [
    [0, 'rgba(56, 189, 248, 0.72)'],
    [1, 'rgba(0, 0, 0, 0)'],
  ] as readonly GradientStop[],
  gravedad: [
    [0, 'rgba(168, 85, 247, 0.75)'],
    [1, 'rgba(0, 0, 0, 0)'],
  ] as readonly GradientStop[],
  onda: [
    [0, 'rgba(251, 146, 60, 0.75)'],
    [1, 'rgba(0, 0, 0, 0)'],
  ] as readonly GradientStop[],
};

const COLOR_GLOW_STOPS_CACHE = new Map<string, readonly GradientStop[]>();
function getSimpleColorGlowStops(innerHexWithAlpha: string, outerHexWithAlpha = 'rgba(0, 0, 0, 0)'): readonly GradientStop[] {
  const key = `${innerHexWithAlpha}|${outerHexWithAlpha}`;
  let stops = COLOR_GLOW_STOPS_CACHE.get(key);
  if (!stops) {
    stops = [
      [0, innerHexWithAlpha],
      [1, outerHexWithAlpha],
    ];
    COLOR_GLOW_STOPS_CACHE.set(key, stops);
  }
  return stops;
}


const CROP_BY_ID = new Map(CROPS_CATALOG.map((c) => [c.id, c]));
const SURVIVOR_BY_ID = new Map(SURVIVORS_CATALOG.map((c) => [c.id, c]));
const ROMANCE_BY_ID = new Map(ROMANCE_CANDIDATES.map((c) => [c.id, c]));
const SETTLEMENT_BANNER_COLORS: Record<string, string> = {
  dorado: '#fbbf24',
  esmeralda: '#10b981',
  carmesi: '#e11d48',
  cian: '#22d3ee',
};
const WORLD_NPC_BADGES: Record<WorldNpcEntity['role'], string> = {
  armero: '⚒ Armero',
  forjador: '✧ Forjador',
  mercader: '⚖ Mercader',
  alquimista: '⚗ Alquimista',
  cartografo: '🧭 Cartógrafo',
  chatarrero: '⚙ Chatarrero',
  hacker: '💻 Hacker',
};

const COMIC_TEXT_WIDTH_CACHE = new Map<string, number>();

interface IslandGeomCache {
  pointCount: number;
  cos: Float32Array;
  sin: Float32Array;
  r: Float32Array;
  shroudedCliffPath: Path2D | null;
  wetSandPath: Path2D | null;
  shorePath: Path2D | null;
  inlandPath: Path2D | null;
  highlightPath: Path2D | null;
}

const islandGeomCache = new WeakMap<IslandEntity, IslandGeomCache>();
const HAS_PATH2D = typeof Path2D !== 'undefined';

function getIslandGeom(isl: IslandEntity): IslandGeomCache {
  const pts = isl.points;
  const n = pts.length;
  const hit = islandGeomCache.get(isl);
  if (hit && hit.pointCount === n) return hit;

  const cos = new Float32Array(n);
  const sin = new Float32Array(n);
  const r = new Float32Array(n);

  const buildPath = (scale: number, addR: number, offsetY: number): Path2D | null => {
    if (!HAS_PATH2D || n === 0) return null;
    const p = new Path2D();
    for (let i = 0; i < n; i++) {
      const rad = r[i] * scale + addR;
      const px = cos[i] * rad;
      const py = sin[i] * rad + offsetY;
      if (i === 0) p.moveTo(px, py);
      else p.lineTo(px, py);
    }
    p.closePath();
    return p;
  };

  for (let i = 0; i < n; i++) {
    cos[i] = Math.cos(pts[i].angle);
    sin[i] = Math.sin(pts[i].angle);
    r[i] = pts[i].r;
  }

  const next: IslandGeomCache = {
    pointCount: n,
    cos,
    sin,
    r,
    shroudedCliffPath: buildPath(1, 3, 26),
    wetSandPath: buildPath(1, 4, 0),
    shorePath: buildPath(1, 0, 0),
    inlandPath: buildPath(0.77, 0, 0),
    highlightPath: buildPath(0.52, 0, 0),
  };
  islandGeomCache.set(isl, next);
  return next;
}

let sharedLightmapCanvas: HTMLCanvasElement | null = null;
let sharedLightmapCtx: CanvasRenderingContext2D | null = null;
let cachedCutoutSprite: HTMLCanvasElement | null = null;

interface PooledLightEmitter {
  sx: number;
  sy: number;
  cutoutRadiusPx: number;
  cutoutAlpha: number;
  bloomRadiusPx: number;
  bloomAlpha: number;
  kind: TorchLightKind;
}

const MAX_LIGHT_EMITTERS = 56;
const LIGHT_EMITTER_POOL: PooledLightEmitter[] = Array.from({ length: MAX_LIGHT_EMITTERS }, () => ({
  sx: 0,
  sy: 0,
  cutoutRadiusPx: 0,
  cutoutAlpha: 1,
  bloomRadiusPx: 0,
  bloomAlpha: 0.45,
  kind: 'ally_amber' as TorchLightKind,
}));

function getLightmapCutoutSprite(): HTMLCanvasElement | null {
  if (cachedCutoutSprite) return cachedCutoutSprite;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.38, 'rgba(255, 255, 255, 0.88)');
  grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.34)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  cachedCutoutSprite = c;
  return c;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Minecraft-inspired chunk frontier mist rendered in world space so unloaded chunk borders
 * dissolve smoothly into atmospheric horizon fog without popping or per-frame gradient allocations.
 */
function drawMinecraftChunkFogWorld(
  ctx: CanvasRenderingContext2D,
  camX: number,
  camY: number,
  viewW: number,
  viewH: number,
  chunkMinX: number,
  chunkMaxX: number,
  chunkMinY: number,
  chunkMaxY: number,
  time: number,
  nightFactor: number,
  duskFactor: number,
  weather: WeatherType,
  quality: GraphicsQualityMode
): void {
  const vLeft = camX - viewW * 0.6;
  const vRight = camX + viewW * 0.6;
  const vTop = camY - viewH * 0.6;
  const vBottom = camY + viewH * 0.6;

  const bandDepth = weather === 'niebla' ? 420 : 310;
  const hasWest = vLeft < chunkMinX + bandDepth;
  const hasEast = vRight > chunkMaxX - bandDepth;
  const hasNorth = vTop < chunkMinY + bandDepth;
  const hasSouth = vBottom > chunkMaxY - bandDepth;
  if (!hasWest && !hasEast && !hasNorth && !hasSouth) return;

  // Dynamic horizon fog color harmonized with day/dusk/night & fog weather
  let r = 132;
  let g = 176;
  let b = 201;
  if (weather === 'niebla') {
    r = 186;
    g = 204;
    b = 219;
  } else if (weather === 'tormenta') {
    r = 38;
    g = 62;
    b = 84;
  } else if (duskFactor > 0.08) {
    r = Math.round(r + (176 - r) * duskFactor * 0.65);
    g = Math.round(g + (116 - g) * duskFactor * 0.65);
    b = Math.round(b + (118 - b) * duskFactor * 0.65);
  }
  if (nightFactor > 0.02) {
    const nr = weather === 'niebla' ? 16 : 6;
    const ng = weather === 'niebla' ? 28 : 13;
    const nb = weather === 'niebla' ? 46 : 28;
    r = Math.round(r + (nr - r) * nightFactor);
    g = Math.round(g + (ng - g) * nightFactor);
    b = Math.round(b + (nb - b) * nightFactor);
  }

  const solidFog = `rgba(${r}, ${g}, ${b}, 0.96)`;
  const bandSteps = quality === 'bajo' ? 3 : 5;

  // 1. Solid outer void beyond loaded chunks
  ctx.fillStyle = solidFog;
  if (vLeft < chunkMinX) {
    ctx.fillRect(vLeft, vTop, chunkMinX - vLeft + 4, vBottom - vTop);
  }
  if (vRight > chunkMaxX) {
    ctx.fillRect(chunkMaxX - 4, vTop, vRight - chunkMaxX + 4, vBottom - vTop);
  }
  const innerL = Math.max(vLeft, chunkMinX - 2);
  const innerR = Math.min(vRight, chunkMaxX + 2);
  if (innerR > innerL) {
    if (vTop < chunkMinY) {
      ctx.fillRect(innerL, vTop, innerR - innerL, chunkMinY - vTop + 4);
    }
    if (vBottom > chunkMaxY) {
      ctx.fillRect(innerL, chunkMaxY - 4, innerR - innerL, vBottom - chunkMaxY + 4);
    }
  }

  // 2. Stepped inward horizon fade strips (Minecraft-like layered fog curtain)
  const stepW = bandDepth / bandSteps;
  for (let i = 0; i < bandSteps; i++) {
    const t = 1 - i / bandSteps;
    const alpha = Math.min(0.84, t * t * (weather === 'niebla' ? 0.86 : 0.72));
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    const off0 = i * stepW;
    if (hasWest) {
      const bx = chunkMinX + off0;
      ctx.fillRect(bx, Math.max(vTop, chunkMinY), stepW + 2, Math.min(vBottom, chunkMaxY) - Math.max(vTop, chunkMinY));
    }
    if (hasEast) {
      const bx = chunkMaxX - off0 - stepW;
      ctx.fillRect(bx, Math.max(vTop, chunkMinY), stepW + 2, Math.min(vBottom, chunkMaxY) - Math.max(vTop, chunkMinY));
    }
    if (hasNorth) {
      const by = chunkMinY + off0;
      ctx.fillRect(Math.max(vLeft, chunkMinX), by, Math.min(vRight, chunkMaxX) - Math.max(vLeft, chunkMinX), stepW + 2);
    }
    if (hasSouth) {
      const by = chunkMaxY - off0 - stepW;
      ctx.fillRect(Math.max(vLeft, chunkMinX), by, Math.min(vRight, chunkMaxX) - Math.max(vLeft, chunkMinX), stepW + 2);
    }
  }

  // 3. Subtle drifting blocky mist bands along active edges (skipped on 'bajo' for peak FPS)
  if (quality !== 'bajo') {
    const drift = (time * 22) % 320;
    ctx.fillStyle = `rgba(${Math.min(255, r + 24)}, ${Math.min(255, g + 24)}, ${Math.min(255, b + 24)}, ${nightFactor > 0.45 ? 0.14 : 0.22})`;
    const spanY0 = Math.max(vTop, chunkMinY) - drift;
    const spanY1 = Math.min(vBottom, chunkMaxY);
    if (hasWest) {
      for (let y = spanY0; y < spanY1; y += 220) {
        ctx.fillRect(chunkMinX - 10, y, 165, 96);
      }
    }
    if (hasEast) {
      for (let y = spanY0 + 90; y < spanY1; y += 220) {
        ctx.fillRect(chunkMaxX - 155, y, 165, 96);
      }
    }
    const spanX0 = Math.max(vLeft, chunkMinX) - drift;
    const spanX1 = Math.min(vRight, chunkMaxX);
    if (hasNorth) {
      for (let x = spanX0; x < spanX1; x += 240) {
        ctx.fillRect(x, chunkMinY - 10, 120, 130);
      }
    }
    if (hasSouth) {
      for (let x = spanX0 + 110; x < spanX1; x += 240) {
        ctx.fillRect(x, chunkMaxY - 120, 120, 130);
      }
    }
  }
}

function getEnemyTorchLightKind(e: EnemyEntity): TorchLightKind | null {
  if (
    e.kind === 'marine_patrol' ||
    e.kind === 'marine_captain' ||
    e.kind === 'marine_vice_admiral' ||
    e.kind === 'marine_admiral' ||
    e.kind === 'marine_fleet_admiral' ||
    e.kind === 'gov_agent'
  ) {
    return 'marine_cold';
  }
  if (e.kind === 'rev_raider' || e.kind === 'rev_commander') {
    return 'ally_amber';
  }
  if (e.kind.startsWith('abysmal_') || e.isZombie) {
    return 'spectral_teal';
  }
  if (e.isBandit || e.isHacker) {
    return 'pirate_ember';
  }
  return null;
}

/**
 * Low-resolution offscreen darkness lightmap + natural faction-colored torch cutout/bloom pass.
 * Uses a zero-allocation emitter pool, 4 cached radial sprites, and strict viewport culling to hold 50+ FPS.
 */
function applyDynamicNightAndTorchLighting(
  ctx: CanvasRenderingContext2D,
  rc: TopDownRenderContext,
  width: number,
  height: number,
  camX: number,
  camY: number,
  zoom: number,
  time: number,
  nightFactor: number,
  duskFactor: number,
  weather: WeatherType,
  quality: GraphicsQualityMode,
  culledIslands: IslandEntity[]
): void {
  const inCursedFog = isCursedFogOceanAt(rc.player.x, rc.player.y);
  const weatherDark = weather === 'niebla' ? 0.16 : weather === 'tormenta' ? 0.18 : 0;
  const duskDark = duskFactor * 0.22;
  const maxNightDark = quality === 'bajo' ? 0.66 : 0.77;
  const darknessAlpha = Math.min(0.82, nightFactor * maxNightDark + duskDark + weatherDark + (inCursedFog ? 0.18 : 0));

  const bloomIntensity = Math.min(
    0.82,
    nightFactor * 0.62 + duskFactor * 0.28 + (weather === 'niebla' ? 0.22 : 0) + (inCursedFog ? 0.16 : 0)
  );
  if (darknessAlpha <= 0.05 && bloomIntensity <= 0.07) return;

  const halfSize = getRaftHalfSize(rc.raft.level);
  const shipTorches = getPlayerVesselTorchOffsets(rc.raft.level, halfSize);
  const cosShip = Math.cos(rc.raft.angle);
  const sinShip = Math.sin(rc.raft.angle);
  const flicker = quality === 'bajo' ? 1 : 0.94 + Math.sin(time * 9.5) * 0.06;

  const pTorchWorldX = rc.player.x + Math.cos(rc.player.angle) * 11 - Math.sin(rc.player.angle) * -10;
  const pTorchWorldY = rc.player.y + Math.sin(rc.player.angle) * 11 + Math.cos(rc.player.angle) * -10;

  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const adaptiveMaxEmitters = rc.adaptivePerf?.maxLightEmitters;
  const baseMaxEmitters = quality === 'bajo' ? 24 : MAX_LIGHT_EMITTERS;
  const maxEmitters = Math.min(
    MAX_LIGHT_EMITTERS,
    typeof adaptiveMaxEmitters === 'number' ? Math.min(baseMaxEmitters, adaptiveMaxEmitters) : baseMaxEmitters
  );
  let lightCount = 0;

  const pushLight = (
    wx: number,
    wy: number,
    cutoutRadiusWorld: number,
    cutoutAlpha: number,
    bloomRadiusWorld: number,
    bloomAlpha: number,
    kind: TorchLightKind
  ): void => {
    if (lightCount >= maxEmitters) return;
    const sx = halfW + (wx - camX) * zoom;
    const sy = halfH + (wy - camY) * zoom;
    const cRadPx = cutoutRadiusWorld * zoom;
    const bRadPx = bloomRadiusWorld * zoom;
    const maxR = Math.max(cRadPx, bRadPx);
    if (sx + maxR < 0 || sx - maxR > width || sy + maxR < 0 || sy - maxR > height) return;
    const slot = LIGHT_EMITTER_POOL[lightCount++];
    slot.sx = sx;
    slot.sy = sy;
    slot.cutoutRadiusPx = cRadPx;
    slot.cutoutAlpha = cutoutAlpha;
    slot.bloomRadiusPx = bRadPx;
    slot.bloomAlpha = bloomAlpha;
    slot.kind = kind;
  };

  // 1. Player hand torch (warm amber-gold)
  pushLight(
    pTorchWorldX,
    pTorchWorldY,
    (rc.player.swimming ? 175 : 235) * flicker,
    1,
    132 * flicker,
    0.54,
    'ally_amber'
  );

  // 2. Player ship bow & stern torches (warm amber-gold)
  const shipCutoutR = (rc.raft.level >= 7 ? 245 : rc.raft.level >= 3 ? 210 : 175) * flicker;
  const shipBloomR = (rc.raft.level >= 7 ? 148 : 116) * flicker;
  for (let i = 0; i < shipTorches.length; i++) {
    const [lx, ly] = shipTorches[i];
    const wx = rc.raft.x + lx * cosShip - ly * sinShip;
    const wy = rc.raft.y + lx * sinShip + ly * cosShip;
    pushLight(wx, wy, shipCutoutR, 0.92, shipBloomR, 0.44, 'ally_amber');
  }

  // 3. Lit island structures (friendly = warm amber, rival/hostile = dark red-orange)
  const structures = rc.state.islandStructures;
  for (let i = 0; i < structures.length && lightCount < maxEmitters; i++) {
    const st = structures[i];
    if (st.hp !== undefined && st.hp <= 0) continue;
    if (
      st.kind === 'watchtower' ||
      st.kind === 'forge_gate' ||
      st.kind === 'hq' ||
      st.kind === 'shelter' ||
      st.kind === 'nuclear_bunker' ||
      st.kind === 'campfire' ||
      st.kind === 'market' ||
      st.kind === 'nuclear_reactor' ||
      st.kind === 'settlement' ||
      st.kind === 'blacksmith'
    ) {
      const friendly = isBotStructureFriendly(st, rc.state);
      const rad =
        st.kind === 'watchtower' || st.kind === 'forge_gate'
          ? 310
          : st.kind === 'hq' || st.kind === 'settlement'
            ? 265
            : 205;
      pushLight(
        st.x,
        st.y,
        rad,
        0.9,
        rad * 0.56,
        friendly ? 0.42 : 0.4,
        friendly ? 'ally_amber' : 'pirate_ember'
      );
    }
  }

  // 4. Visible island landmarks & faction posts
  for (let i = 0; i < culledIslands.length && lightCount < maxEmitters; i++) {
    const isl = culledIslands[i];
    const isSpectralBiome =
      isl.biome === 'niebla_maldita' || isl.biome === 'abisal' || isl.biome === 'zombie';
    for (let j = 0; j < isl.nodes.length && lightCount < maxEmitters; j++) {
      const n = isl.nodes[j];
      if (n.depleted && n.kind !== 'mystery_monolith') continue;
      if (n.kind === 'marine_hq' || n.kind === 'marine_checkpoint') {
        const isHq = n.kind === 'marine_hq';
        pushLight(
          n.x,
          n.y,
          isHq ? 245 : 180,
          0.85,
          isHq ? 150 : 108,
          0.44,
          'marine_cold'
        );
      } else if (n.kind === 'pirate_camp') {
        pushLight(n.x, n.y, 225, 0.85, 142, 0.44, 'pirate_ember');
      } else if (n.kind === 'mystery_monolith' || n.kind === 'zombie_grave') {
        if (!n.depleted) {
          pushLight(n.x, n.y, 145, 0.68, 96, 0.34, 'spectral_teal');
        }
      } else if (
        n.kind === 'village' ||
        n.kind === 'fishing_post' ||
        n.kind === 'campfire' ||
        n.kind === 'abandoned_lighthouse'
      ) {
        const rad = n.kind === 'village' ? 230 : n.kind === 'abandoned_lighthouse' ? 245 : 170;
        const lKind: TorchLightKind =
          n.kind === 'abandoned_lighthouse' && isSpectralBiome ? 'spectral_teal' : 'ally_amber';
        pushLight(n.x, n.y, rad, 0.78, rad * 0.54, lKind === 'spectral_teal' ? 0.34 : 0.4, lKind);
      }
    }
  }

  // 5. Remote multiplayer vessels & captains
  const localClanId = rc.localClanId;
  const localClanTag = rc.localClanTag;
  for (const rp of rc.remotePlayers || []) {
    if (lightCount >= maxEmitters) break;
    const sameClan =
      (Boolean(localClanId) && rp.clanId === localClanId) ||
      (Boolean(localClanTag) && Boolean(rp.clanTag) && rp.clanTag === localClanTag);
    const kind: TorchLightKind = sameClan ? 'ally_amber' : 'pirate_ember';
    pushLight(rp.raftX, rp.raftY, 185, 0.78, 118, 0.42, kind);
    if (!rp.onRaft) {
      pushLight(rp.x, rp.y, 150, 0.82, 92, 0.42, kind);
    }
  }

  // 6. World Bot Ships (Sabo / allies = warm amber; hostile pirates = dark red-orange brazier)
  for (const bot of rc.worldBotShips || []) {
    if (lightCount >= maxEmitters) break;
    const isAllied = Boolean(bot.isSabo || bot.alliedWithPlayer || bot.clanTag || bot.isRevolutionary);
    const kind: TorchLightKind = isAllied ? 'ally_amber' : 'pirate_ember';
    pushLight(bot.x, bot.y, 195, 0.8, 126, 0.44, kind);
    if ((bot.onLand || bot.garrisoned) && typeof bot.landAnchorX === 'number' && typeof bot.landAnchorY === 'number') {
      pushLight(bot.landAnchorX, bot.landAnchorY, 150, 0.78, 92, 0.4, kind);
    }
  }

  // 7. Nearby naval/ground captains, Marina patrols, bandits & spectral horrors
  for (let i = 0; i < rc.enemies.length && lightCount < maxEmitters; i++) {
    const e = rc.enemies[i];
    const kind = getEnemyTorchLightKind(e);
    if (!kind) continue;
    const atSea = !e.onLand && !e.boardedRaft;
    const cutoutR = e.isBoss ? 195 : atSea ? 175 : 140;
    const bloomR = e.isBoss ? 124 : atSea ? 110 : 86;
    const bloomAlpha = kind === 'spectral_teal' ? 0.34 : 0.42;
    pushLight(e.x, e.y, cutoutR, e.isBoss ? 0.86 : 0.76, bloomR, bloomAlpha, kind);
  }

  if (darknessAlpha > 0.05 && typeof document !== 'undefined') {
    const lmDiv = Math.max(6, rc.adaptivePerf?.lightmapDivider ?? 6);
    const lmW = Math.max(40, Math.ceil(width / lmDiv));
    const lmH = Math.max(30, Math.ceil(height / lmDiv));
    if (!sharedLightmapCanvas) {
      sharedLightmapCanvas = document.createElement('canvas');
      sharedLightmapCtx = sharedLightmapCanvas.getContext('2d');
    }
    if (sharedLightmapCanvas && sharedLightmapCtx) {
      if (sharedLightmapCanvas.width !== lmW || sharedLightmapCanvas.height !== lmH) {
        sharedLightmapCanvas.width = lmW;
        sharedLightmapCanvas.height = lmH;
      }
      const lctx = sharedLightmapCtx;
      const sxScale = lmW / width;
      const syScale = lmH / height;

      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, 0, lmW, lmH);
      lctx.fillStyle = inCursedFog
        ? `rgba(10, 26, 30, ${darknessAlpha.toFixed(3)})`
        : weather === 'niebla' && nightFactor < 0.35
          ? `rgba(18, 30, 44, ${darknessAlpha.toFixed(3)})`
          : `rgba(3, 8, 22, ${darknessAlpha.toFixed(3)})`;
      lctx.fillRect(0, 0, lmW, lmH);

      const cutout = getLightmapCutoutSprite();
      if (cutout) {
        lctx.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < lightCount; i++) {
          const em = LIGHT_EMITTER_POOL[i];
          const lx = em.sx * sxScale;
          const ly = em.sy * syScale;
          const rPx = em.cutoutRadiusPx * sxScale;
          lctx.globalAlpha = em.cutoutAlpha;
          lctx.drawImage(cutout, lx - rPx, ly - rPx, rPx * 2, rPx * 2);
        }
        lctx.globalAlpha = 1;
        lctx.globalCompositeOperation = 'source-over';
      }

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sharedLightmapCanvas, 0, 0, width, height);
      ctx.restore();
    }
  }

  // Natural cached faction-colored bloom halos visible during night, dusk & mist
  const bloomAllowed = rc.adaptivePerf ? rc.adaptivePerf.bloomEnabled : true;
  if (bloomAllowed && bloomIntensity > 0.07) {
    ctx.save();
    ctx.globalCompositeOperation = quality === 'bajo' ? 'source-over' : 'lighter';
    for (let i = 0; i < lightCount; i++) {
      const em = LIGHT_EMITTER_POOL[i];
      const sprite = getCachedTorchBloomSprite(em.kind);
      if (!sprite) continue;
      const r = em.bloomRadiusPx;
      ctx.globalAlpha = bloomIntensity * em.bloomAlpha;
      ctx.drawImage(sprite, em.sx - r, em.sy - r, r * 2, r * 2);
    }
    ctx.restore();
  }
}

export function renderTopDownWorld(rc: TopDownRenderContext): void {
  const { ctx, width, height, camX, camY, time, shake, weather } = rc;
  const adaptivePerf = rc.adaptivePerf;
  const adaptiveLevel = adaptivePerf?.level ?? (rc.lowOverhead || rc.turboMode ? 2 : 0);
  const lowOverhead = Boolean(rc.turboMode || rc.lowOverhead || adaptiveLevel >= 2);
  const skipShadows = adaptivePerf ? !adaptivePerf.shadowEnabled : lowOverhead;
  const animStep = adaptivePerf?.secondaryAnimStep ?? 1;
  const secTime = animStep > 1 ? Math.floor(time * (18 / animStep)) / (18 / animStep) : time;
  const quality = rc.state.settings?.graphicsQuality || 'medio';
  const zoom = Math.max(0.35, Math.min(1.4, rc.camZoom || 1));
  const viewW = width / zoom;
  const viewH = height / zoom;
  const chunkRadius = Math.max(
    1,
    Math.min(4, Math.round(rc.chunkRenderRadius ?? rc.state.settings?.chunkRenderRadius ?? DEFAULT_CHUNK_RENDER_RADIUS))
  );
  const pChunkX = Math.floor(rc.player.x / CHUNK_SIZE);
  const pChunkY = Math.floor(rc.player.y / CHUNK_SIZE);
  const chunkMinX = (pChunkX - chunkRadius) * CHUNK_SIZE;
  const chunkMaxX = (pChunkX + chunkRadius + 1) * CHUNK_SIZE;
  const chunkMinY = (pChunkY - chunkRadius) * CHUNK_SIZE;
  const chunkMaxY = (pChunkY + chunkRadius + 1) * CHUNK_SIZE;

  frameLowOverhead = lowOverhead || quality === 'bajo';
  frameSkipShadows = skipShadows || quality === 'bajo';
  frameAdaptiveLevel = adaptiveLevel;
  try {
  ctx.save();
  if (shake > 0.05) {
    ctx.translate((Math.random() - 0.5) * shake * 10, (Math.random() - 0.5) * shake * 10);
  }

  // 1. Ocean background (longer 300s day/night cycle with prominent night darkness & golden dusk/dawn)
  const daySourceSeconds = typeof rc.dayClock === 'number' ? rc.dayClock : rc.state.elapsedSeconds;
  const dayPhase = (daySourceSeconds % DAY_CYCLE_SECONDS) / DAY_CYCLE_SECONDS;
  const nightFactor =
    dayPhase >= 0.43 && dayPhase <= 0.56
      ? smoothstep01(0.43, 0.56, dayPhase)
      : dayPhase > 0.56 && dayPhase < 0.86
        ? 1
        : dayPhase >= 0.86 && dayPhase <= 0.96
          ? 1 - smoothstep01(0.86, 0.96, dayPhase)
          : 0;
  const duskFactor =
    dayPhase >= 0.39 && dayPhase <= 0.55
      ? Math.sin(((dayPhase - 0.39) / 0.16) * Math.PI)
      : dayPhase >= 0.86 && dayPhase <= 0.99
        ? Math.sin(((dayPhase - 0.86) / 0.13) * Math.PI) * 0.85
        : 0;

  if (quality === 'alto') {
    const oceanVariant: 'swim' | 'danger' | 'storm' | 'night' | 'day' = rc.player.swimming
      ? 'swim'
      : rc.dangerousWater
        ? 'danger'
        : weather === 'tormenta'
          ? 'storm'
          : nightFactor > 0.25
            ? 'night'
            : 'day';
    ctx.fillStyle = getCachedScreenRadialGradient(
      ctx,
      `ocean:${oceanVariant}`,
      width * 0.5,
      height * 0.5,
      80,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78,
      OCEAN_SCREEN_STOPS[oceanVariant],
    );
  } else {
    ctx.fillStyle = rc.player.swimming
      ? '#07344b'
      : rc.dangerousWater
        ? '#0a2630'
        : weather === 'tormenta'
          ? '#062336'
          : nightFactor > 0.35
            ? '#061f33'
            : '#0b415e';
  }
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  const cullHalfW = viewW * 0.65 + 200;
  const cullHalfH = viewH * 0.65 + 200;
  const viewCull = { camX, camY, halfW: cullHalfW, halfH: cullHalfH };

  // 2. Cached Sea Surface Texture, Ocean Currents & Fish Frenzy schools
  drawWorldSeaTextureLayer(ctx, camX, camY, viewW, viewH, weather, rc.dangerousWater, quality);
  drawOceanCurrents(
    ctx,
    camX,
    camY,
    viewW,
    viewH,
    secTime,
    weather,
    rc.dangerousWater,
    quality,
    lowOverhead || adaptiveLevel >= 1
  );
  if (
    !lowOverhead &&
    rc.randomEvent.active &&
    rc.randomEvent.kind === 'fish_frenzy' &&
    Math.abs(rc.player.x - camX) <= cullHalfW + 300 &&
    Math.abs(rc.player.y - camY) <= cullHalfH + 300
  ) {
    drawFishFrenzySchools(ctx, rc.player.x, rc.player.y, secTime);
  }

  _frameOfflineClaimsByIsland.clear();
  _frameOfflineShroudedIslands.length = 0;
  let hasOfflineClaims = false;
  if (rc.claimedIslands?.length) {
    for (let i = 0; i < rc.claimedIslands.length; i++) {
      const claim = rc.claimedIslands[i];
      if (!claim.online && claim.ownerId !== rc.state.playerProfile.id) {
        _frameOfflineClaimsByIsland.set(claim.islandId, claim);
        hasOfflineClaims = true;
      }
    }
  }
  const offlineClaimsByIsland = hasOfflineClaims ? _frameOfflineClaimsByIsland : null;
  const offlineShroudedIslands = _frameOfflineShroudedIslands;
  const isPointInShroudedIsland = (wx: number, wy: number): boolean => {
    for (let i = 0; i < offlineShroudedIslands.length; i++) {
      const si = offlineShroudedIslands[i];
      const dx = wx - si.x;
      const dy = wy - si.y;
      const rad = si.radius + 36;
      if (dx * dx + dy * dy <= rad * rad) return true;
    }
    return false;
  };
  const chunkPad = 240;
  const isInRenderChunks = (wx: number, wy: number, pad = chunkPad) =>
    wx >= chunkMinX - pad && wx <= chunkMaxX + pad && wy >= chunkMinY - pad && wy <= chunkMaxY + pad;

  // Build quick ID index for frame lookups (used by walls, corrals, starter forge)
  _frameIslandsById.clear();
  _frameCulledIslands.length = 0;
  const islandsById = _frameIslandsById;
  const culledIslands = _frameCulledIslands;

  // 3. Large Proportional Procedural Islands & Built Structures
  for (let i = 0; i < rc.islands.length; i++) {
    const isl = rc.islands[i];
    islandsById.set(isl.id, isl);
    const offlineClaim = offlineClaimsByIsland ? offlineClaimsByIsland.get(isl.id) : undefined;
    if (offlineClaim) offlineShroudedIslands.push(isl);
    if (
      Math.abs(isl.x - camX) > cullHalfW + isl.radius + 120 ||
      Math.abs(isl.y - camY) > cullHalfH + isl.radius + 120 ||
      !isInRenderChunks(isl.x, isl.y, isl.radius + 180)
    ) {
      continue;
    }
    culledIslands.push(isl);
    drawIsland(ctx, isl, rc.state, time, rc.player, rc.activeNpcChat, offlineClaim, quality, viewCull);
  }

  const isDonorSkin = Boolean(rc.state.donorUnlocked && rc.state.donorSkinEnabled);

  // Fortified compound perimeter walls & gates around villages and pirate camps
  if (rc.compoundWalls) {
    for (const wall of rc.compoundWalls) {
      if (wall.destroyed) continue;
      if (
        Math.abs(wall.x - camX) > cullHalfW + 90 ||
        Math.abs(wall.y - camY) > cullHalfH + 90 ||
        !isInRenderChunks(wall.x, wall.y)
      ) {
        continue;
      }
      if (isPointInShroudedIsland(wall.x, wall.y)) continue;
      ctx.save();
      try {
        drawCompoundWall(ctx, wall, islandsById, rc.state, time, quality);
      } catch {
        // Keep remaining walls rendering if one segment fails
      } finally {
        ctx.restore();
      }
    }
  }

  for (const st of rc.state.islandStructures) {
    if (
      Math.abs(st.x - camX) > cullHalfW + 110 ||
      Math.abs(st.y - camY) > cullHalfH + 110 ||
      !isInRenderChunks(st.x, st.y)
    ) {
      continue;
    }
    if (isPointInShroudedIsland(st.x, st.y)) continue;
    ctx.save();
    try {
      drawIslandStructure(
        ctx,
        st,
        rc.enemies,
        time,
        isDonorSkin,
        quality,
        isBotStructureFriendly(st, rc.state),
        rc.player
      );
    } catch {
      // Isolate structure errors so remaining structures stay visible
    } finally {
      ctx.restore();
    }
  }

  // Natural Portón Forja del Alba landmark on the starter island (always on land, never open ocean)
  const starterIsl = islandsById.get('isl_1_0');
  if (starterIsl) {
    const gx = starterIsl.x - starterIsl.radius * 0.34;
    const gy = starterIsl.y + starterIsl.radius * 0.12;
    if (Math.abs(gx - camX) <= cullHalfW + 120 && Math.abs(gy - camY) <= cullHalfH + 120) {
      drawStarterForgeBarge(ctx, gx, gy, time, '⚒ PORTÓN FORJA DEL ALBA', quality);
    }
  }

  // Interactive World NPCs (Armeros, Forjadores, Mercaderes, Alquimistas, Cartógrafos, Chatarreros, Hackers)
  if (rc.worldNpcs) {
    for (const wNpc of rc.worldNpcs) {
      if (Math.abs(wNpc.x - camX) > cullHalfW + 90 || Math.abs(wNpc.y - camY) > cullHalfH + 90) continue;
      if (isPointInShroudedIsland(wNpc.x, wNpc.y)) continue;
      drawWorldNpc(ctx, wNpc, time, rc.nearbyWorldNpcId === wNpc.id);
    }
  }

  // AoE Island Units (villagers, guards, patrol ships)
  for (const unit of rc.state.islandUnits || []) {
    if (Math.abs(unit.x - camX) > cullHalfW + 80 || Math.abs(unit.y - camY) > cullHalfH + 80) continue;
    if (isPointInShroudedIsland(unit.x, unit.y)) continue;
    drawIslandUnit(ctx, unit, time);
  }

  // Active Story Mission Event Scene & Distress Beacon
  const hideMissionMarkersForIntro =
    Boolean(rc.introCutscene?.active) && rc.introCutscene?.phase !== 'meet_vega';
  const activeMission = !hideMissionMarkersForIntro
    ? rc.state.storyMissions.find(
        (m) => m.status === 'active' && typeof m.markerX === 'number' && typeof m.markerY === 'number'
      )
    : undefined;
  if (activeMission && typeof activeMission.markerX === 'number' && typeof activeMission.markerY === 'number') {
    const zRad = activeMission.targetRadius || 235;
    if (
      Math.abs(activeMission.markerX - camX) <= cullHalfW + zRad + 40 &&
      Math.abs(activeMission.markerY - camY) <= cullHalfH + zRad + 40
    ) {
      const arrived = Boolean(activeMission.arrivedAtTarget);
      ctx.save();
      ctx.strokeStyle = arrived ? 'rgba(52, 211, 153, 0.72)' : 'rgba(34, 211, 238, 0.55)';
      ctx.fillStyle = arrived ? 'rgba(16, 185, 129, 0.08)' : 'rgba(6, 182, 212, 0.07)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(activeMission.markerX, activeMission.markerY, zRad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '800 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = arrived ? '#6ee7b7' : '#67e8f9';
      ctx.fillText(
        arrived
          ? `✓ EN ZONA: ${activeMission.targetZoneName || 'Objetivo de Misión'}`
          : `⚓ ZONA DE MISIÓN (${activeMission.targetZoneName || 'Navega aquí'})`,
        activeMission.markerX,
        activeMission.markerY - zRad - 8
      );
      ctx.restore();

      drawMissionEventScene(
        ctx,
        activeMission.markerX,
        activeMission.markerY,
        activeMission.eventKind || 'convoy_buoy',
        time
      );
    }
  }

  // Saved Checkpoint Beacon on Island/World
  if (rc.state.checkpoint && rc.state.checkpoint.islandId) {
    const cp = rc.state.checkpoint;
    if (Math.abs(cp.x - camX) <= cullHalfW && Math.abs(cp.y - camY) <= cullHalfH) {
      drawCheckpointBeacon(ctx, cp.x, cp.y, time);
    }
  }

  // Custom Player Waypoint Beacon (Magenta #e879f9)
  if (rc.state.customWaypoint) {
    const wp = rc.state.customWaypoint;
    if (Math.abs(wp.x - camX) <= cullHalfW && Math.abs(wp.y - camY) <= cullHalfH) {
      const pulse = 22 + Math.sin(time * 5.2) * 5;
      ctx.save();
      ctx.translate(wp.x, wp.y);
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.85)';
      ctx.fillStyle = 'rgba(217, 70, 239, 0.16)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e879f9';
      ctx.strokeStyle = '#4a044e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(-8, -8);
      ctx.arc(0, -10, 8, Math.PI, 0);
      ctx.lineTo(0, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fdf4ff';
      ctx.beginPath();
      ctx.arc(0, -10, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '800 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f5d0fe';
      ctx.fillText(`📍 ${wp.label}`, 0, -24);
      ctx.restore();
    }
  }

  // Island Farm Plots & Island Captive Pens
  for (const plot of rc.state.farmPlots) {
    if (plot.location !== 'island') continue;
    if (Math.abs(plot.x - camX) > cullHalfW || Math.abs(plot.y - camY) > cullHalfH) continue;
    drawFarmPlot(ctx, plot, plot.x, plot.y, time);
  }

  // Children out on map expeditions (traveling along route)
  for (const child of rc.state.family.children) {
    const m = child.activeMission;
    if (!m) continue;
    const progress = m.totalSec > 0 ? 1 - Math.max(0, m.remainingSec) / m.totalSec : 0.5;
    const ex = rc.raft.x + (m.targetX - rc.raft.x) * progress;
    const ey = rc.raft.y + (m.targetY - rc.raft.y) * progress;
    if (Math.abs(ex - camX) <= cullHalfW && Math.abs(ey - camY) <= cullHalfH) {
      ctx.save();
      ctx.translate(ex, ey);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 9px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fbcfe8';
      ctx.fillText(`⛵ ${child.name} → ${m.targetName}`, 0, -16);
      ctx.restore();
    }
  }

  // 4. Farm & Wild Island Animals
  for (const an of rc.animals) {
    if (Math.abs(an.x - camX) > cullHalfW + 90 || Math.abs(an.y - camY) > cullHalfH + 90) continue;
    drawAnimal(ctx, an, time);
  }

  // 5. Water Splash Ripples (viewport culled; capped/skipped under progressive relief or Turbo)
  const maxSplashDraw = adaptivePerf?.maxSplashes ?? rc.splashes.length;
  if (!lowOverhead && maxSplashDraw > 0) {
    const splashStart = Math.max(0, rc.splashes.length - maxSplashDraw);
    for (let si = splashStart; si < rc.splashes.length; si++) {
      const sp = rc.splashes[si];
      if (
        Math.abs(sp.x - camX) > cullHalfW + sp.maxRadius + 40 ||
        Math.abs(sp.y - camY) > cullHalfH + sp.maxRadius + 40
      ) {
        continue;
      }
      const t = 1 - sp.life / sp.maxLife;
      ctx.save();
      ctx.strokeStyle = `rgba(186, 230, 253, ${Math.max(0, 1 - t)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 8 + t * sp.maxRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 6. Shaped Resource Drops & PvP Chests (viewport culled)
  for (const drop of rc.drops) {
    if (Math.abs(drop.x - camX) > cullHalfW + 80 || Math.abs(drop.y - camY) > cullHalfH + 80) {
      continue;
    }
    drawDrop(ctx, drop, time);
  }

  // 7. Parked Pirate Boats (from Boarding Pirates) & Rescue Lifeboats (viewport culled)
  for (const enemy of rc.enemies) {
    if (enemy.parkedBoat) {
      if (
        Math.abs(enemy.parkedBoat.x - camX) > cullHalfW + 90 ||
        Math.abs(enemy.parkedBoat.y - camY) > cullHalfH + 90
      ) {
        continue;
      }
      drawParkedPirateBoat(ctx, enemy.parkedBoat.x, enemy.parkedBoat.y, enemy.parkedBoat.angle, enemy.isBoss, time, quality);
    }
  }
  for (const boat of rc.rescueBoats || []) {
    if (Math.abs(boat.x - camX) > cullHalfW + 90 || Math.abs(boat.y - camY) > cullHalfH + 90) {
      continue;
    }
    drawRescueBoat(ctx, boat, time);
  }

  // 8. Evolving Raft / Warship, Raft Farm Plots, Captive Animals & Animated Fighting Crew
  if (
    rc.introCutscene?.active &&
    (rc.introCutscene.phase === 'spot_raft' || rc.introCutscene.phase === 'swim_to_raft')
  ) {
    const glowR = 54 + Math.sin(time * 5) * 6;
    ctx.save();
    ctx.translate(rc.raft.x, rc.raft.y);
    if (lowOverhead) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
    } else {
      drawCachedRadialGlow(ctx, 0, 0, glowR, 0.22, INTRO_RAFT_GLOW_STOPS);
    }
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, glowR * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '800 11px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.fillText('¡BALSA · TU SALVACIÓN!', 0, -glowR * 0.78);
    ctx.restore();
  }
  drawTopDownRaft(ctx, rc.raft, rc.state, rc.enemies, time, quality);
  drawRaftFarmAndPens(ctx, rc.raft, rc.state, islandsById, time, viewCull);
  drawCrewOnRaft(ctx, rc.raft, rc.state, time, rc.player, rc.activeNpcChat, rc.npcLiveStates);

  // 9. Territorial Boss Zones + Skinned & Shaped Enemies + 3s Steal Timer Ring
  for (const enemy of rc.enemies) {
    if (
      typeof enemy.homeX === 'number' &&
      typeof enemy.homeY === 'number' &&
      typeof enemy.territoryRadius === 'number' &&
      !enemy.bountyId &&
      !enemy.storyMissionId
    ) {
      const dxZ = rc.player.x - enemy.homeX;
      const dyZ = rc.player.y - enemy.homeY;
      const d2Z = dxZ * dxZ + dyZ * dyZ;
      const maxRange = enemy.territoryRadius + 460;
      if (d2Z <= maxRange * maxRange) {
        const inside = d2Z <= enemy.territoryRadius * enemy.territoryRadius;
        ctx.save();
        ctx.strokeStyle = inside ? 'rgba(244, 63, 94, 0.45)' : 'rgba(251, 113, 133, 0.24)';
        ctx.fillStyle = inside ? 'rgba(244, 63, 94, 0.05)' : 'rgba(244, 63, 94, 0.02)';
        ctx.lineWidth = inside ? 2.4 : 1.6;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.arc(enemy.homeX, enemy.homeY, enemy.territoryRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    const enemyVisualPad = enemy.radius * 3 + 140;
    if (
      Math.abs(enemy.x - camX) > cullHalfW + enemyVisualPad + 320 ||
      Math.abs(enemy.y - camY) > cullHalfH + enemyVisualPad + 320
    ) {
      continue;
    }
    const enemyFaction = getEnemyFaction(enemy);
    const allowObsRings = adaptivePerf?.obsRingsEnabled ?? true;
    if (!enemy.isLeviathan && enemyFaction !== 'revolutionary' && enemy.hp > 0) {
      const obsR = getEnemyObservationRadius(enemy, {
        weather,
        stealthActive: rc.state.stealthTimer > 0,
        inShelter: rc.player.inShelter,
      });
      let showObs = false;
      if (allowObsRings) {
        showObs = quality !== 'bajo';
        if (!showObs) {
          const dxO = rc.player.x - enemy.x;
          const dyO = rc.player.y - enemy.y;
          const maxObs = obsR + 280;
          showObs = dxO * dxO + dyO * dyO <= maxObs * maxObs;
        }
      } else if (enemy.alerted) {
        const dxO = rc.player.x - enemy.x;
        const dyO = rc.player.y - enemy.y;
        showObs = dxO * dxO + dyO * dyO <= 360 * 360;
      }
      if (showObs) {
        ctx.save();
        ctx.strokeStyle = enemy.alerted
          ? 'rgba(251, 113, 133, 0.42)'
          : enemyFaction === 'marina_gov'
            ? 'rgba(96, 165, 250, 0.30)'
            : 'rgba(251, 146, 60, 0.28)';
        ctx.lineWidth = enemy.alerted ? 1.8 : 1.3;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.arc(enemy.x, enemy.y, obsR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }
    if (
      Math.abs(enemy.x - camX) <= cullHalfW + enemyVisualPad &&
      Math.abs(enemy.y - camY) <= cullHalfH + enemyVisualPad
    ) {
      drawEnemy(ctx, enemy, secTime, quality, lowOverhead);
    }
  }

  // 9.7. Physical World Pirate Bot Ships & Sabo (Alba Libre)
  for (const botShip of rc.worldBotShips || []) {
    const shipInView =
      Math.abs(botShip.x - camX) <= cullHalfW + 160 &&
      Math.abs(botShip.y - camY) <= cullHalfH + 160;
    const anchorInView =
      typeof botShip.landAnchorX === 'number' &&
      typeof botShip.landAnchorY === 'number' &&
      Math.abs(botShip.landAnchorX - camX) <= cullHalfW + 160 &&
      Math.abs(botShip.landAnchorY - camY) <= cullHalfH + 160;
    if (!shipInView && !anchorInView) {
      continue;
    }
    drawWorldBotShip(ctx, botShip, secTime, quality, lowOverhead);
  }

  // 9.8. Shared Multiplayer Events & Remote Captains (Room Mode)
  for (const ev of rc.sharedEvents || []) {
    if (Math.abs(ev.x - camX) > cullHalfW + 120 || Math.abs(ev.y - camY) > cullHalfH + 120) continue;
    const pulseR = 26 + Math.sin(secTime * 4.2) * 5;
    ctx.save();
    ctx.strokeStyle =
      ev.kind === 'boss'
        ? 'rgba(250, 204, 21, 0.72)'
        : ev.kind === 'war'
          ? 'rgba(244, 63, 94, 0.72)'
          : 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(ev.x, ev.y, pulseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '700 10px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fef08a';
    ctx.fillText(ev.label, ev.x, ev.y - pulseR - 6);
    ctx.restore();
  }

  for (const rp of rc.remotePlayers || []) {
    if (rp.instanceId) continue;
    const capInView =
      Math.abs(rp.x - camX) <= cullHalfW + 180 &&
      Math.abs(rp.y - camY) <= cullHalfH + 180;
    const raftInViewRemote =
      Math.abs(rp.raftX - camX) <= cullHalfW + 180 &&
      Math.abs(rp.raftY - camY) <= cullHalfH + 180;
    if (!capInView && !raftInViewRemote) continue;
    const sameClan =
      (Boolean(rc.localClanId) && rp.clanId === rc.localClanId) ||
      (Boolean(rc.localClanTag) && Boolean(rp.clanTag) && rp.clanTag === rc.localClanTag);
    drawRemoteCaptainAndVessel(ctx, rp, secTime, sameClan, quality, lowOverhead);
  }

  // 10. Articulated Player
  drawTopDownPlayer(ctx, rc.player, rc.state, time, quality);

  if (rc.barrierActive) {
    const bx = rc.player.onRaft ? rc.raft.x : rc.player.x;
    const by = rc.player.onRaft ? rc.raft.y : rc.player.y;
    const br = rc.player.onRaft ? getRaftHalfSize(rc.raft.level) + 18 : 26;
    drawBartolomeBarrier(ctx, bx, by, br, time, '🤞 Barrera de Bartolomé', quality);
  }

  // 11. Projectiles & FX (viewport culled)
  for (const proj of rc.projectiles) {
    if (Math.abs(proj.x - camX) > cullHalfW + 80 || Math.abs(proj.y - camY) > cullHalfH + 80) continue;
    drawProjectile(ctx, proj, time);
  }

  const maxSlashDraw = adaptivePerf?.maxSlashes ?? rc.slashes.length;
  const slashStart = Math.max(0, rc.slashes.length - maxSlashDraw);
  for (let si = slashStart; si < rc.slashes.length; si++) {
    const slash = rc.slashes[si];
    if (Math.abs(slash.x - camX) > cullHalfW + slash.reach + 40 || Math.abs(slash.y - camY) > cullHalfH + slash.reach + 40) continue;
    const t = slash.life / slash.maxLife;
    ctx.save();
    ctx.translate(slash.x, slash.y);
    ctx.rotate(slash.angle);
    ctx.strokeStyle = slash.color;
    ctx.globalAlpha = Math.min(1, t * 1.4);
    ctx.lineWidth = 4 + t * 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, slash.reach * 0.68, -0.85, 0.85);
    ctx.stroke();
    ctx.restore();
  }

  const maxExpDraw = adaptivePerf?.maxExplosions ?? rc.explosions.length;
  const expStart = Math.max(0, rc.explosions.length - maxExpDraw);
  for (let ei = expStart; ei < rc.explosions.length; ei++) {
    const exp = rc.explosions[ei];
    if (
      Math.abs(exp.x - camX) > cullHalfW + exp.radius + 40 ||
      Math.abs(exp.y - camY) > cullHalfH + exp.radius + 40
    ) {
      continue;
    }
    const t = 1 - exp.life / exp.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - t);
    ctx.fillStyle = exp.color;
    ctx.beginPath();
    ctx.arc(exp.x, exp.y, exp.radius * (0.35 + t * 0.65), 0, Math.PI * 2);
    ctx.fill();
    if (!lowOverhead) {
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  const maxPopDraw = adaptivePerf?.maxPops ?? rc.pops.length;
  const popStart = Math.max(0, rc.pops.length - maxPopDraw);
  const skipPopShadow = lowOverhead || adaptiveLevel >= 2;
  for (let pi = popStart; pi < rc.pops.length; pi++) {
    const p = rc.pops[pi];
    if (Math.abs(p.x - camX) > cullHalfW + 120 || Math.abs(p.y - camY) > cullHalfH + 120) continue;
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.2));
    if (!skipPopShadow) {
      ctx.fillStyle = 'rgba(4, 15, 25, 0.85)';
      ctx.fillText(p.text, p.x + 1, p.y + 1);
    }
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;

  for (const c of rc.comics) {
    if (Math.abs(c.x - camX) > cullHalfW + 160 || Math.abs(c.y - camY) > cullHalfH + 120) continue;
    drawComicBubble(ctx, c);
  }

  // Minecraft-style Horizon Chunk Boundary Mist (World Space)
  drawMinecraftChunkFogWorld(
    ctx,
    camX,
    camY,
    viewW,
    viewH,
    chunkMinX,
    chunkMaxX,
    chunkMinY,
    chunkMaxY,
    secTime,
    nightFactor,
    duskFactor,
    weather,
    quality
  );

  ctx.restore(); // end world transform

  // 12. Weather Particles & Atmospheric Overlay (Screen Space)
  drawWeatherOverlay(
    ctx,
    width,
    height,
    weather,
    rc.lightningAlpha,
    secTime,
    quality,
    lowOverhead || adaptiveLevel >= 1,
    adaptivePerf?.weatherDensityScale
  );

  if (duskFactor > 0.04) {
    ctx.fillStyle = `rgba(217, 119, 6, ${(duskFactor * 0.14).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  if (isCursedFogOceanAt(rc.player.x, rc.player.y)) {
    if (quality === 'alto') {
      ctx.fillStyle = getCachedScreenRadialGradient(
        ctx,
        'cursed_fog',
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.22,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
        CURSED_FOG_SCREEN_STOPS,
      );
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    }
    ctx.fillRect(0, 0, width, height);
  }

  // Diving Vignette + Prominent Night/Fog Lightmap & Warm Ship/Player Torch Illumination
  if (rc.player.swimming) {
    if (quality === 'alto') {
      ctx.fillStyle = getCachedScreenRadialGradient(
        ctx,
        'vig:swim',
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.28,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.74,
        SWIM_VIGNETTE_STOPS,
      );
    } else {
      ctx.fillStyle = 'rgba(3, 24, 38, 0.24)';
    }
    ctx.fillRect(0, 0, width, height);
  }

  applyDynamicNightAndTorchLighting(
    ctx,
    rc,
    width,
    height,
    camX,
    camY,
    zoom,
    time,
    nightFactor,
    duskFactor,
    weather,
    quality,
    culledIslands
  );

  // Subtle depth-of-horizon mist frame when rendering tight chunk radius or fog weather
  if (weather === 'niebla' || chunkRadius <= 1) {
    ctx.fillStyle =
      nightFactor > 0.4
        ? `rgba(15, 23, 42, ${weather === 'niebla' ? 0.14 : 0.08})`
        : `rgba(203, 213, 225, ${weather === 'niebla' ? 0.16 : 0.08})`;
    ctx.fillRect(0, 0, width, height);
  }

  const clampCompassPoint = (rawX: number, rawY: number): [number, number] => {
    let cx = Math.max(84, Math.min(width - 84, rawX));
    let cy = Math.max(58, Math.min(height - 128, rawY));
    if (width < height) {
      if (cx > width - 146 && cy < 182) {
        if (height > 320) cy = 186;
        else cx = width - 150;
      }
      if (cx < 210 && cy < 84) cy = 88;
    } else {
      if (cx < 252 && cy < 156) cy = 160;
      if (cx > width - 390 && cy < 58) cy = 62;
    }
    return [cx, cy];
  };

  // Off-screen Story Mission Directional Compass Arrow
  if (
    activeMission &&
    typeof activeMission.markerX === 'number' &&
    typeof activeMission.markerY === 'number'
  ) {
    const dxM = activeMission.markerX - rc.player.x;
    const dyM = activeMission.markerY - rc.player.y;
    const distM = Math.hypot(dxM, dyM);
    if (distM > Math.min(width, height) * 0.34) {
      const angM = Math.atan2(dyM, dxM);
      const rad = Math.min(width, height) * 0.31;
      const [px, py] = clampCompassPoint(width / 2 + Math.cos(angM) * rad, height / 2 + Math.sin(angM) * rad);
      ctx.save();
      ctx.translate(px, py);
      ctx.save();
      ctx.rotate(angM);
      ctx.fillStyle = '#22d3ee';
      ctx.strokeStyle = '#082f49';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-8, -8);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.font = '700 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#67e8f9';
      ctx.fillText(`Misión (${Math.round(distM / 10)}m)`, 0, -14);
      ctx.restore();
    }
  }

  // Off-screen Custom Waypoint Directional Compass Arrow (Distinct Magenta #e879f9)
  if (rc.state.customWaypoint) {
    const wp = rc.state.customWaypoint;
    const dxW = wp.x - rc.player.x;
    const dyW = wp.y - rc.player.y;
    const distW = Math.hypot(dxW, dyW);
    if (distW > 125) {
      const angW = Math.atan2(dyW, dxW);
      const radW = Math.min(width, height) * 0.34;
      const [wpx, wpy] = clampCompassPoint(width / 2 + Math.cos(angW) * radW, height / 2 + Math.sin(angW) * radW);
      ctx.save();
      ctx.translate(wpx, wpy);
      ctx.save();
      ctx.rotate(angW);
      ctx.fillStyle = '#e879f9';
      ctx.strokeStyle = '#4a044e';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(-8, -8);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.font = '800 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f5d0fe';
      ctx.fillText(`📍 ${wp.label} (${Math.round(distW / 10)}m)`, 0, -15);
      ctx.restore();
    }
  }

  // 13. Minimap Radar & Log Pose (hidden during intro cutscene for clean cinematic framing)
  if (!rc.introCutscene?.active) {
    drawMinimap(ctx, width, rc, height, adaptivePerf?.minimapStride ?? 1);
    if (rc.logPoseTarget) {
      drawLogPoseWidget(ctx, width, rc.player, rc.logPoseTarget, secTime, height);
    }
  } else {
    const barH = Math.max(22, Math.min(44, Math.round(height * 0.065)));
    ctx.fillStyle = 'rgba(2, 8, 16, 0.78)';
    ctx.fillRect(0, 0, width, barH);
    ctx.fillRect(0, height - barH, width, barH);
  }

  // 14. Subtle UI Pause Tint
  if (rc.uiPaused) {
    ctx.fillStyle = 'rgba(4, 15, 25, 0.28)';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
  } finally {
    frameLowOverhead = false;
    frameSkipShadows = false;
    frameAdaptiveLevel = 0;
  }
}


function drawIsland(
  ctx: CanvasRenderingContext2D,
  isl: IslandEntity,
  state: PersistentState,
  time: number,
  player?: PlayerEntity,
  activeNpcChat?: ActiveNpcChatRenderInfo | null,
  offlineClaim?: ClaimedRoomIsland,
  quality: 'bajo' | 'medio' | 'alto' = 'medio',
  viewCull?: { camX: number; camY: number; halfW: number; halfH: number }
): void {
  const palette = ISLAND_BIOME_PALETTES[isl.biome];
  const geom = getIslandGeom(isl);
  const gCos = geom.cos;
  const gSin = geom.sin;
  const gR = geom.r;
  const nPts = geom.pointCount;

  const isHQ = state.hqIslandId === isl.id;
  const isShrouded = Boolean(offlineClaim);

  ctx.save();
  ctx.translate(isl.x, isl.y);

  if (isShrouded) {
    // Deep ocean drop-shadow beneath elevated kingdom island
    ctx.fillStyle = 'rgba(2, 10, 20, 0.56)';
    ctx.beginPath();
    ctx.ellipse(0, 14, isl.radius * 1.04, isl.radius * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sea-foam boundary warning ring
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, isl.radius + 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Elevate island landmass 22px above sea surface with rocky underside cliffs
    ctx.translate(0, -22);
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    if (geom.shroudedCliffPath) {
      ctx.fill(geom.shroudedCliffPath);
      ctx.stroke(geom.shroudedCliffPath);
    } else {
      ctx.beginPath();
      for (let idx = 0; idx < nPts; idx++) {
        const px = gCos[idx] * (gR[idx] + 3);
        const py = gSin[idx] * (gR[idx] + 3) + 26;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Outer shallow surf & animated foam ring (quantized surf clock for smooth FPS)
  const surfT = Math.round(time * 16) / 16;
  ctx.fillStyle = isl.isSafeZone
    ? 'rgba(16, 185, 129, 0.24)'
    : isHQ
      ? 'rgba(52, 211, 153, 0.28)'
      : palette.ring;
  ctx.beginPath();
  for (let idx = 0; idx < nPts; idx++) {
    const r = gR[idx] + 28 + Math.sin(surfT * 2.1 + idx) * 4;
    const px = gCos[idx] * r;
    const py = gSin[idx] * r;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  // Hostile surveillance dotted perimeter on Pirate islands and Marina HQ/Checkpoints
  const islControl = getIslandFactionControl(isl);
  if (!isShrouded && (islControl === 'pirate' || islControl === 'marina_gov' || isl.biome === 'pirata' || Boolean(isl.pirateRank))) {
    const watchRadius = isl.radius + 95;
    ctx.strokeStyle =
      islControl === 'marina_gov'
        ? 'rgba(96, 165, 250, 0.42)'
        : 'rgba(244, 63, 94, 0.40)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, watchRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.strokeStyle = isl.isSafeZone
    ? 'rgba(110, 231, 183, 0.72)'
    : 'rgba(224, 242, 254, 0.38)';
  ctx.lineWidth = isl.isSafeZone ? 3.2 : 2.5;
  ctx.beginPath();
  for (let idx = 0; idx < nPts; idx++) {
    const r = gR[idx] + 11 + Math.sin(surfT * 2.4 + idx * 0.7) * 2.5;
    const px = gCos[idx] * r;
    const py = gSin[idx] * r;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();

  if (isl.isSafeZone) {
    ctx.strokeStyle = 'rgba(236, 253, 245, 0.6)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, isl.radius + 36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (isl.isMythical) {
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.42 + Math.sin(time * 2.5) * 0.2})`;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([14, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, isl.radius + 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  let hasActiveMarinaCheckpoint = false;
  let hasActiveMarinaHq = false;
  for (let i = 0; i < isl.nodes.length; i++) {
    const n = isl.nodes[i];
    if (n.depleted) continue;
    if (n.kind === 'marine_hq') {
      hasActiveMarinaHq = true;
      hasActiveMarinaCheckpoint = true;
      break;
    } else if (n.kind === 'marine_checkpoint') {
      hasActiveMarinaCheckpoint = true;
    }
  }
  if (hasActiveMarinaCheckpoint) {
    ctx.strokeStyle = hasActiveMarinaHq ? 'rgba(96, 165, 250, 0.85)' : 'rgba(59, 130, 246, 0.65)';
    ctx.lineWidth = hasActiveMarinaHq ? 3.2 : 2.5;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, isl.radius * (hasActiveMarinaHq ? 0.78 : 0.66), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Wet shoreline rim
  ctx.fillStyle = palette.wetSand;
  if (geom.wetSandPath) {
    ctx.fill(geom.wetSandPath);
  } else {
    ctx.beginPath();
    for (let idx = 0; idx < nPts; idx++) {
      const px = gCos[idx] * (gR[idx] + 4);
      const py = gSin[idx] * (gR[idx] + 4);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Dry beach / rocky coast with single-pass cached terrain_sand texture
  ctx.fillStyle = palette.shore;
  if (geom.shorePath) {
    ctx.fill(geom.shorePath);
    if (quality !== 'bajo') {
      applyCachedPattern(ctx, 'terrain_sand', quality, 1, geom.shorePath);
    }
    ctx.strokeStyle = isl.isSafeZone
      ? '#34d399'
      : isHQ
        ? '#34d399'
        : 'rgba(15, 23, 42, 0.34)';
    ctx.lineWidth = isl.isSafeZone || isHQ ? 3.5 : 2.2;
    ctx.stroke(geom.shorePath);
  } else {
    ctx.beginPath();
    for (let idx = 0; idx < nPts; idx++) {
      const px = gCos[idx] * gR[idx];
      const py = gSin[idx] * gR[idx];
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    applyCachedPattern(ctx, 'terrain_sand', quality, 1);
    ctx.strokeStyle = isl.isSafeZone
      ? '#34d399'
      : isHQ
        ? '#34d399'
        : 'rgba(15, 23, 42, 0.34)';
    ctx.lineWidth = isl.isSafeZone || isHQ ? 3.5 : 2.2;
    ctx.stroke();
  }

  // Subtle beach pebbles & shells batched into 2 paths (dark + light)
  const pebbleCount = quality === 'bajo' ? 4 : quality === 'medio' ? 8 : 14;
  ctx.fillStyle = 'rgba(120, 113, 108, 0.42)';
  ctx.beginPath();
  for (let s = 0; s < pebbleCount; s += 2) {
    const sa = s * 0.45 + isl.x * 0.01;
    const sr = isl.radius * (0.78 + (s % 3) * 0.05);
    const px = Math.cos(sa) * sr;
    const py = Math.sin(sa) * sr;
    const pr = 2.2 + (s % 2);
    ctx.moveTo(px + pr, py);
    ctx.arc(px, py, pr, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.beginPath();
  for (let s = 1; s < pebbleCount; s += 2) {
    const sa = s * 0.45 + isl.x * 0.01;
    const sr = isl.radius * (0.78 + (s % 3) * 0.05);
    const px = Math.cos(sa) * sr;
    const py = Math.sin(sa) * sr;
    const pr = 2.2 + (s % 2);
    ctx.moveTo(px + pr, py);
    ctx.arc(px, py, pr, 0, Math.PI * 2);
  }
  ctx.fill();

  // Elevated inland biome terrain with relief rim & single-pass cached terrain_grass texture
  if (geom.inlandPath) {
    if (quality === 'alto') {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 4.5;
      ctx.stroke(geom.inlandPath);
    }
    ctx.fillStyle = palette.inner;
    ctx.fill(geom.inlandPath);
    if (quality !== 'bajo') {
      applyCachedPattern(ctx, 'terrain_grass', quality, 1, geom.inlandPath);
    }
  } else {
    ctx.beginPath();
    for (let idx = 0; idx < nPts; idx++) {
      const px = gCos[idx] * gR[idx] * 0.77;
      const py = gSin[idx] * gR[idx] * 0.77;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (quality === 'alto') {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 4.5;
      ctx.stroke();
    }
    ctx.fillStyle = palette.inner;
    ctx.fill();
    applyCachedPattern(ctx, 'terrain_grass', quality, 1);
  }

  ctx.fillStyle = palette.innerHi;
  ctx.globalAlpha = 0.26;
  if (geom.highlightPath) {
    ctx.fill(geom.highlightPath);
  } else {
    ctx.beginPath();
    for (let idx = 0; idx < nPts; idx++) {
      const px = gCos[idx] * gR[idx] * 0.52;
      const py = gSin[idx] * gR[idx] * 0.52;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Desert Oasis Pool or Volcanic Caldera Centerpiece
  if (isl.biome === 'desierto') {
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.ellipse(-28, 22, 38, 24, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.ellipse(-30, 20, 24, 14, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (isl.hasVolcano) {
    ctx.fillStyle = '#1c1917';
    ctx.strokeStyle = '#57534e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Magma cracks
    ctx.strokeStyle = '#ea580c';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let f = 0; f < 5; f++) {
      const fa = (f / 5) * Math.PI * 2 + 0.4;
      ctx.moveTo(Math.cos(fa) * 26, Math.sin(fa) * 26);
      ctx.lineTo(Math.cos(fa + 0.15) * 52, Math.sin(fa + 0.15) * 52);
    }
    ctx.stroke();
    const pulse = 0.72 + Math.sin(time * 4) * 0.28;
    ctx.fillStyle = `rgba(249, 115, 22, ${pulse})`;
    ctx.beginPath();
    ctx.arc(0, 0, 31, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  if (isShrouded && offlineClaim) {
    // Swirling Escudo de Niebla concealing all inland details while owner is offline
    ctx.save();
    ctx.translate(isl.x, isl.y - 22);
    const domeR = isl.radius * 1.03;
    if (quality === 'alto') {
      drawCachedRadialGlow(ctx, 0, 0, domeR, 0.12, SHROUDED_DOME_STOPS);
    } else {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.62)';
      ctx.beginPath();
      ctx.arc(0, 0, domeR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Swirling mist wisps (skip extra arcs on bajo quality)
    if (quality !== 'bajo') {
      for (let w = 0; w < 6; w++) {
        const ang = time * 0.4 + (w / 6) * Math.PI * 2;
        const wx = Math.cos(ang) * domeR * 0.48;
        const wy = Math.sin(ang) * domeR * 0.42;
        ctx.fillStyle = 'rgba(241, 245, 249, 0.24)';
        ctx.beginPath();
        ctx.ellipse(wx, wy, domeR * 0.32, domeR * 0.18, ang * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, domeR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '800 12px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-130, -16, 260, 24);
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-130, -16, 260, 24);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(`🌫️ Escudo de Niebla · ${offlineClaim.ownerName}`, 0, 0);
    ctx.restore();
  }

  if (!isShrouded) {
    for (const node of isl.nodes) {
    if (node.depleted && node.kind !== 'mystery_monolith') continue;
    if (
      viewCull &&
      (Math.abs(node.x - viewCull.camX) > viewCull.halfW + 140 ||
        Math.abs(node.y - viewCull.camY) > viewCull.halfH + 140)
    ) {
      continue;
    }
    ctx.save();
    try {
    ctx.translate(node.x, node.y);

    if (node.kind === 'village') {
      ctx.fillStyle = 'rgba(214, 211, 209, 0.26)';
      ctx.beginPath();
      ctx.arc(0, 0, 78, 0, Math.PI * 2);
      ctx.fill();

      // Cobblestone Plaza + stone tiles
      fillTexturedBox(ctx, -32, -24, 64, 48, '#78716c', 'struct_stone', quality, 8, '#57534e', 2, false);
      ctx.fillStyle = '#a8a29e';
      ctx.fillRect(-16, -10, 12, 8);
      ctx.fillRect(6, 4, 12, 8);

      // House 1 (North-West) with textured stucco walls, shingled pitched roof & chimney
      fillTexturedBox(ctx, -58, -54, 42, 32, '#f5f5f4', 'struct_stone', quality, 2, '#78350f', 2);
      ctx.beginPath();
      ctx.moveTo(-62, -52);
      ctx.lineTo(-37, -72);
      ctx.lineTo(-12, -52);
      ctx.closePath();
      ctx.fillStyle = '#c2410c';
      ctx.fill();
      applyCachedPattern(ctx, 'struct_shingle_roof', quality, 1);
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-37, -72);
      ctx.lineTo(-37, -52);
      ctx.stroke();
      ctx.fillStyle = '#57534e';
      ctx.fillRect(-26, -65, 6, 8);

      // House 2 (North-East)
      fillTexturedBox(ctx, 16, -52, 42, 34, '#e7e5e4', 'struct_stone', quality, 2, '#78350f', 2);
      ctx.beginPath();
      ctx.moveTo(12, -50);
      ctx.lineTo(37, -70);
      ctx.lineTo(62, -50);
      ctx.closePath();
      ctx.fillStyle = '#0369a1';
      ctx.fill();
      applyCachedPattern(ctx, 'struct_shingle_roof', quality, 1);
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Tavern (South-West) with timber planks & barrels
      fillTexturedBox(ctx, -54, 18, 44, 34, '#fde68a', 'struct_wood', quality, 2, '#78350f', 2);
      fillTexturedBox(ctx, -54, 18, 44, 12, '#92400e', 'struct_shingle_roof', quality, 0, '#451a03', 1.2, false);
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(-6, 44, 4.5, 0, Math.PI * 2);
      ctx.arc(-6, 33, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Market Stall & Textured Wooden Pier (East)
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(18, 20, 34, 18);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(24, 20, 8, 18);
      ctx.fillRect(40, 20, 8, 18);
      fillTexturedBox(ctx, 54, -9, 32, 18, '#92400e', 'struct_wood', quality, 2, '#451a03', 1.5);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(60, -11, 4, 22);
      ctx.fillRect(78, -11, 4, 22);

      // Animated Villagers with distinct states (strolling, trading/interacting at stall, swimming by pier)
      const villPhase = (time * 0.85) % 8;
      const plazaWalkAngle = time * 0.8 + 0.5;
      const aldeanoMood: NpcAttitudeMood = state.npcMoods?.aldeano?.mood || 'equilibrio';
      const talkingToVillager = activeNpcChat?.npcId === 'aldeano';
      const merchantWorldX = node.x + 12;
      const merchantWorldY = node.y + 28;
      const mdx = player ? player.x - merchantWorldX : 0;
      const mdy = player ? player.y - merchantWorldY : 0;
      const merchantNearPlayer =
        talkingToVillager &&
        player &&
        mdx * mdx + mdy * mdy < 176400;
      const merchantAngle =
        merchantNearPlayer && player
          ? Math.atan2(player.y - merchantWorldY, player.x - merchantWorldX)
          : -Math.PI * 0.35;

      drawAnimatedNpc(ctx, {
        x: Math.cos(plazaWalkAngle) * 20,
        y: Math.sin(plazaWalkAngle * 1.2) * 14,
        angle: plazaWalkAngle + Math.PI * 0.5,
        time,
        animState: villPhase > 5.8 ? 'interacting' : 'walking',
        interactMood: 'chat',
        mood: aldeanoMood,
        scale: 0.72,
        coatColor: '#0284c7',
        trimColor: '#fde68a',
        hatStyle: 'straw',
        hatColor: '#eab308',
        prop: 'scroll',
        phaseOffset: 0.4,
      });

      // Market merchant interacting with customers (or directly with player in AI dialogue)
      drawAnimatedNpc(ctx, {
        x: 12,
        y: 28,
        angle: merchantAngle,
        time,
        animState: 'interacting',
        interactMood: merchantNearPlayer ? 'chat' : 'trade',
        mood: aldeanoMood,
        aiSpeaking: Boolean(merchantNearPlayer && (activeNpcChat?.aiMode || activeNpcChat?.aiLoading)),
        aiThinking: Boolean(merchantNearPlayer && activeNpcChat?.aiLoading),
        scale: 0.74,
        coatColor: '#059669',
        trimColor: '#fef08a',
        hatStyle: 'bandana',
        hatColor: '#dc2626',
        prop: 'crate',
        phaseOffset: 2.1,
      });

      // Swimmer villager splashing off the East wooden pier
      const swimT = time * 1.1;
      drawAnimatedNpc(ctx, {
        x: 78 + Math.cos(swimT) * 8,
        y: 22 + Math.sin(swimT * 1.4) * 7,
        angle: Math.atan2(Math.cos(swimT * 1.4) * 1.4, -Math.sin(swimT)),
        time,
        animState: 'swimming',
        mood: 'felicidad',
        scale: 0.68,
        coatColor: '#0ea5e9',
        trimColor: '#e0f2fe',
        hatStyle: 'none',
        phaseOffset: 4.3,
      });

      ctx.font = '700 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(node.villageName || 'Aldea', 0, -78);
    } else if (node.kind === 'fishing_post') {
      fillTexturedBox(ctx, -26, -18, 34, 26, '#92400e', 'struct_wood', quality, 2, '#fde68a', 1.8);
      fillTexturedBox(ctx, -28, -22, 38, 12, '#0369a1', 'struct_shingle_roof', quality, 2, '#0c4a6e', 1.2, false);
      fillTexturedBox(ctx, 10, -7, 30, 14, '#78350f', 'struct_wood', quality, 2, '#451a03', 1.3);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-20, 14, 22, 6);
      drawAnimatedNpc(ctx, {
        x: 24,
        y: 0,
        angle: 0.15,
        time,
        animState: 'interacting',
        interactMood: 'trade',
        scale: 0.72,
        coatColor: '#0284c7',
        trimColor: '#bae6fd',
        hatStyle: 'straw',
        hatColor: '#facc15',
        prop: 'fish',
        phaseOffset: 1.3,
      });
      ctx.font = '700 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#bae6fd';
      ctx.fillText('Puesto Pesquero', 0, -28);
    } else if (node.kind === 'abandoned_ruin') {
      ctx.fillStyle = 'rgba(100, 116, 139, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.fill();
      fillTexturedBox(ctx, -26, -24, 18, 14, '#475569', 'struct_stone', quality, 2, '#94a3b8', 2);
      fillTexturedBox(ctx, 10, -22, 16, 22, '#475569', 'struct_stone', quality, 2, '#94a3b8', 2);
      fillTexturedBox(ctx, -20, 10, 36, 12, '#475569', 'struct_stone', quality, 2, '#94a3b8', 2);
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(-14, -4, 4.5, 0, Math.PI * 2);
      ctx.arc(0, -14, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(-18, -18, 5, 0, Math.PI * 2);
      ctx.arc(16, 12, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '700 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('Ruinas Antiguas', 0, -32);
    } else if (node.kind === 'abandoned_lighthouse') {
      // Rotating subtle lighthouse beam
      ctx.save();
      ctx.rotate(time * 0.9);
      drawCachedBeamCone(ctx, 75, 20, 'rgba(253, 224, 71, 0.32)', 'rgba(253, 224, 71, 0)');
      ctx.restore();

      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      applyCachedPattern(ctx, 'struct_stone', quality, 1);
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      applyCachedPattern(ctx, 'struct_stone', quality, 0.65);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(253, 224, 71, ${0.4 + Math.sin(time * 3) * 0.25})`;
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '700 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde68a';
      ctx.fillText('Faro Abandonado', 0, -28);
    } else if (node.kind === 'shipwreck') {
      ctx.save();
      ctx.rotate(0.42);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(2, 4, 30, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5c3317';
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(32, 0);
      ctx.quadraticCurveTo(0, 18, -28, 12);
      ctx.lineTo(-22, -12);
      ctx.quadraticCurveTo(0, -16, 32, 0);
      ctx.fill();
      applyCachedPattern(ctx, 'wood_hull_dark', quality, 0.8);
      ctx.stroke();
      // Exposed broken ribs
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.4;
      for (let rx = -14; rx <= 14; rx += 9) {
        ctx.beginPath();
        ctx.moveTo(rx, -11);
        ctx.lineTo(rx, 11);
        ctx.stroke();
      }
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -14);
      ctx.lineTo(10, 16);
      ctx.stroke();
      ctx.restore();
      ctx.font = '700 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fdba74';
      ctx.fillText('Barco Encallado', 0, -24);
    } else if (node.kind === 'abandoned_bunker') {
      fillTexturedBox(ctx, -24, -18, 48, 36, '#1e293b', 'struct_tech', quality, 4, '#64748b', 2.5);
      fillTexturedBox(ctx, -10, -10, 20, 20, '#78350f', 'struct_tech', quality, 2, '#475569', 1.5, false);
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(14, -10, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '700 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('Búnker Oxidado', 0, -24);
    } else if (node.kind === 'pirate_camp') {
      const rank = node.pirateRank || isl.pirateRank || 'F';
      const rankMeta = getPirateRankInfo(rank);

      // Fortified Pirate HQ walls & corner towers
      fillTexturedBox(
        ctx,
        -36,
        -28,
        72,
        56,
        '#450a0a',
        'struct_stone',
        quality,
        6,
        rankMeta.color,
        rank === 'S' || rank === 'SS' || rank === 'SSS' ? 3.2 : 2.5
      );

      fillTexturedBox(ctx, -38, -30, 12, 12, '#1f2937', 'struct_tech', quality, 2, rankMeta.color, 1.2, false);
      fillTexturedBox(ctx, 26, -30, 12, 12, '#1f2937', 'struct_tech', quality, 2, rankMeta.color, 1.2, false);
      fillTexturedBox(ctx, -38, 18, 12, 12, '#1f2937', 'struct_tech', quality, 2, rankMeta.color, 1.2, false);
      fillTexturedBox(ctx, 26, 18, 12, 12, '#1f2937', 'struct_tech', quality, 2, rankMeta.color, 1.2, false);

      // Skull Emblem & Pirate Braziers
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, -2, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-4, -5, 2.5, 2.5);
      ctx.fillRect(1.5, -5, 2.5, 2.5);
      drawVesselLanternSconce(ctx, -28, 21, time, quality, 'pirate_ember', 0.5);
      drawVesselLanternSconce(ctx, 28, 21, time, quality, 'pirate_ember', 2.2);

      // Rank Banner & Label
      ctx.fillStyle = rankMeta.color;
      ctx.fillRect(-30, -49, 60, 13);
      ctx.font = '800 9px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090d16';
      ctx.fillText(`CUARTEL ${rank}`, 0, -39);

      // HP Bar
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-28, -34, 56, 5);
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(-28, -34, 56 * Math.max(0, node.hp / node.maxHp), 5);
    } else if (node.kind === 'tree') {
      if (isl.biome === 'desierto') {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(3, 5, 9, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#15803d';
        ctx.strokeStyle = '#14532d';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(-5, -18, 10, 32, 5);
        ctx.roundRect(-14, -10, 9, 6, 3);
        ctx.roundRect(5, -13, 9, 6, 3);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.beginPath();
        ctx.ellipse(4, 5, 20, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#78350f';
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
        ctx.fill();
        if (isl.biome === 'tropical') {
          ctx.fillStyle = '#451a03';
          ctx.beginPath();
          ctx.arc(-4, 4, 2.6, 0, Math.PI * 2);
          ctx.arc(4, 3, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        const wind = quality !== 'bajo' ? Math.sin(time * 1.4 + node.x * 0.015) * 0.06 : 0;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + wind;
          ctx.fillStyle =
            isl.biome === 'glaciar'
              ? i % 2 === 0
                ? '#38bdf8'
                : '#e0f2fe'
              : isl.biome === 'celestial'
                ? i % 2 === 0
                  ? '#f59e0b'
                  : '#fef08a'
                : isl.biome === 'niebla_maldita'
                  ? i % 2 === 0
                    ? '#475569'
                    : '#64748b'
                  : isl.biome === 'jungla'
                    ? i % 2 === 0
                      ? '#065f46'
                      : '#10b981'
                    : i % 2 === 0
                      ? isl.biome === 'pradera'
                        ? '#16a34a'
                        : '#15803d'
                      : isl.biome === 'pradera'
                        ? '#4ade80'
                        : '#22c55e';
          ctx.beginPath();
          ctx.ellipse(Math.cos(a) * 14, Math.sin(a) * 14, 14, 6.5, a, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (node.kind === 'rock') {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(2, 4, 15, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-14, 6);
      ctx.lineTo(-9, -12);
      ctx.lineTo(8, -13);
      ctx.lineTo(14, 4);
      ctx.lineTo(3, 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(-3, -4, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (node.kind === 'coal') {
      ctx.fillStyle = '#292524';
      ctx.strokeStyle = '#57534e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-6, -6, 6, 6);
      ctx.fillRect(2, 1, 6, 6);
    } else if (node.kind === 'iron') {
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-6, -5, 6, 5);
      ctx.fillRect(2, 1, 6, 5);
    } else if (node.kind === 'gold_vein') {
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-6, -6, 6, 6);
      ctx.fillRect(2, 1, 6, 6);
    } else if (node.kind === 'titanium') {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(-13, 5);
      ctx.lineTo(-7, -12);
      ctx.lineTo(10, -10);
      ctx.lineTo(13, 6);
      ctx.lineTo(0, 13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-5, -5, 5, 5);
      ctx.fillRect(2, 1, 5, 5);
    } else if (node.kind === 'tech_wreck') {
      const glow = 0.65 + 0.35 * Math.sin(time * 5);
      ctx.fillStyle = `rgba(34, 211, 238, ${glow * 0.25})`;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -11, 28, 22, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(-8, -4, 6, 6);
      ctx.fillRect(2, 0, 7, 4);
    } else if (node.kind === 'crystal') {
      const glow = 0.7 + 0.3 * Math.sin(time * 4);
      ctx.fillStyle = `rgba(192, 132, 252, ${glow * 0.35})`;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c084fc';
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.lineTo(11, 4);
      ctx.lineTo(0, 13);
      ctx.lineTo(-11, 4);
      ctx.closePath();
      ctx.fill();
    } else if (node.kind === 'radio_tower') {
      const isHostile = Boolean(node.isEnemyAntenna);
      ctx.strokeStyle = isHostile ? '#f87171' : '#94a3b8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-11, 16);
      ctx.lineTo(0, -24);
      ctx.lineTo(11, 16);
      ctx.moveTo(-7, 2);
      ctx.lineTo(7, 2);
      ctx.stroke();
      const waveR = 10 + ((time * (isHostile ? 26 : 18)) % (isHostile ? 28 : 20));
      ctx.strokeStyle = isHostile
        ? `rgba(244, 63, 94, ${Math.max(0, 1 - waveR / 38)})`
        : `rgba(34, 211, 238, ${Math.max(0, 1 - waveR / 30)})`;
      ctx.lineWidth = isHostile ? 2 : 1.6;
      ctx.beginPath();
      ctx.arc(0, -24, waveR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = isHostile ? '#f43f5e' : '#22d3ee';
      ctx.beginPath();
      ctx.arc(0, -24, isHostile ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (isHostile && node.hp < node.maxHp) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-16, 20, 32, 4);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(-16, 20, 32 * Math.max(0, node.hp / Math.max(1, node.maxHp)), 4);
      }
      ctx.font = '800 9px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isHostile ? '#fda4af' : '#67e8f9';
      ctx.fillText(isHostile ? '📡 ANTENA ENEMIGA (Destruible)' : 'TORRE DE RADIO', 0, -34);
    } else if (node.kind === 'zombie_grave') {
      ctx.fillStyle = 'rgba(132, 204, 22, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#374151';
      ctx.strokeStyle = '#84cc16';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-11, -14, 22, 24, [10, 10, 2, 2]);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#a3e635';
      ctx.fillRect(-1.5, -9, 3, 12);
      ctx.fillRect(-5, -5, 10, 2.5);
      ctx.font = '700 9px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#bef264';
      ctx.fillText('☣ FOSA ZOMBI', 0, -20);
    } else if (node.kind === 'chest') {
      const pulse = 0.75 + 0.25 * Math.sin(time * 5);
      ctx.fillStyle = `rgba(251, 191, 36, ${pulse * 0.38})`;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#92400e';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-12, -9, 24, 18, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-3, -2, 6, 5);
    } else if (node.kind === 'mystery_monolith') {
      const mDef = node.mysteryId ? MYSTERY_MAP[node.mysteryId] : undefined;
      const glowColor = mDef?.color || '#22d3ee';
      const active = !node.depleted;
      if (active) {
        const pulse = 0.55 + 0.45 * Math.sin(time * 3.8);
        ctx.fillStyle = `${glowColor}33`;
        ctx.beginPath();
        ctx.arc(0, 0, 24 + pulse * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = active ? '#0f172a' : '#1e293b';
      ctx.strokeStyle = active ? glowColor : '#475569';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-10, 14);
      ctx.lineTo(-7, -18);
      ctx.lineTo(0, -24);
      ctx.lineTo(7, -18);
      ctx.lineTo(10, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Carved ancient glyph lines
      ctx.strokeStyle = active ? glowColor : '#64748b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(0, 7);
      ctx.moveTo(-5, -5);
      ctx.lineTo(5, -5);
      ctx.moveTo(-4, 2);
      ctx.lineTo(4, 2);
      ctx.stroke();
      ctx.font = '800 9px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = active ? glowColor : '#94a3b8';
      ctx.fillText(active ? `🗿 ${mDef?.shortTag || 'Misterio'}` : '🗿 Descifrado', 0, -30);
    } else if (node.kind === 'easter_egg') {
      const mDef = node.mysteryId ? MYSTERY_MAP[node.mysteryId] : undefined;
      const glowColor = mDef?.color || '#fde047';
      const pulse = 0.65 + 0.35 * Math.sin(time * 5.4);
      ctx.fillStyle = `${glowColor}40`;
      ctx.beginPath();
      ctx.arc(0, 0, 19 + pulse * 3, 0, Math.PI * 2);
      ctx.fill();
      // Pedestal + ornate egg/relic capsule
      ctx.fillStyle = '#422006';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-10, 4, 20, 8, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = glowColor;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, -3, 8, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-6, -3);
      ctx.lineTo(-2, -6);
      ctx.lineTo(2, -1);
      ctx.lineTo(6, -4);
      ctx.stroke();
      ctx.font = '800 9px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`🥚 ${mDef?.shortTag || 'Secreto'}`, 0, -21);
    } else if (node.kind === 'marine_hq') {
      // Cuartel General Fortificado de La Marina
      const pulse = 0.25 + 0.1 * Math.sin(time * 3);
      ctx.fillStyle = `rgba(37, 99, 235, ${pulse})`;
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fill();

      fillTexturedBox(ctx, -42, -30, 84, 60, '#0f2942', 'struct_stone', quality, 7, '#93c5fd', 3);

      // Marble fortress hall & blue justice bands
      fillTexturedBox(ctx, -32, -20, 64, 40, '#e2e8f0', 'struct_stone', quality, 2, undefined, 1, false);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(-32, -5, 64, 10);

      // Corner bastion towers
      for (const [tx, ty] of [[-38, -26], [26, -26], [-38, 14], [26, 14]]) {
        fillTexturedBox(ctx, tx, ty, 12, 12, '#1e3a8a', 'struct_tech', quality, 2, '#bfdbfe', 1.6, false);
      }

      // Twin cannons & Naval Lanterns
      ctx.fillStyle = '#334155';
      ctx.fillRect(-16, 20, 8, 12);
      ctx.fillRect(8, 20, 8, 12);
      drawVesselLanternSconce(ctx, -34, 22, time, quality, 'marine_cold', 0.3);
      drawVesselLanternSconce(ctx, 34, 22, time, quality, 'marine_cold', 1.9);

      // Tall Marina Flagpole & Flag
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, -50);
      ctx.stroke();
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.moveTo(0, -50);
      ctx.lineTo(26, -42 + Math.sin(time * 5.5) * 2.4);
      ctx.lineTo(0, -34);
      ctx.closePath();
      ctx.fill();

      ctx.font = '800 9.5px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#bfdbfe';
      ctx.fillText('🏛️ CUARTEL DE LA MARINA', 0, -56);

      if (node.hp < node.maxHp) {
        const pct = Math.max(0, node.hp / Math.max(1, node.maxHp));
        ctx.fillStyle = 'rgba(4, 14, 23, 0.9)';
        ctx.fillRect(-28, 34, 56, 6);
        ctx.fillStyle = '#60a5fa';
        ctx.fillRect(-27, 35, 54 * pct, 4);
      }
    } else if (node.kind === 'marine_checkpoint') {
      // Puesto de Control de La Marina
      fillTexturedBox(ctx, -24, -18, 48, 36, '#0f2942', 'struct_stone', quality, 5, '#60a5fa', 2.4);

      fillTexturedBox(ctx, -16, -10, 32, 20, '#f8fafc', 'struct_stone', quality, 2, undefined, 1, false);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(-16, -3, 32, 6);
      drawVesselLanternSconce(ctx, -18, 13, time, quality, 'marine_cold', 1.1);
      drawVesselLanternSconce(ctx, 18, 13, time, quality, 'marine_cold', 2.6);

      // Flagpole + Marina Flag
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, -34);
      ctx.stroke();
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(18, -28 + Math.sin(time * 5) * 1.8);
      ctx.lineTo(0, -22);
      ctx.closePath();
      ctx.fill();

      ctx.font = '800 9px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#93c5fd';
      ctx.fillText('⚓ PUESTO MARINA', 0, -38);
    } else if (node.kind === 'campfire') {
      drawCampfireVisual(ctx, time, quality, '🔥 Fogata');
    }
    } catch {
      // Keep remaining island nodes rendering cleanly if a single node throws
    } finally {
      ctx.restore();
    }
  }
  }

  ctx.save();
  ctx.textAlign = 'center';
  const hasCulture = Boolean(isl.cultureName);
  const boxH = hasCulture ? 32 : 20;
  const boxY = isl.y - (isShrouded ? 22 : 0) - isl.radius - (hasCulture ? 38 : 28);
  ctx.fillStyle = 'rgba(5, 17, 28, 0.9)';
  ctx.fillRect(isl.x - 142, boxY, 284, boxH);
  if (hasCulture && isl.cultureColor) {
    ctx.strokeStyle = `${isl.cultureColor}66`;
    ctx.lineWidth = 1;
    ctx.strokeRect(isl.x - 142, boxY, 284, boxH);
  }
  let hasActiveMarinaHqLabel = false;
  let hasActiveMarinaCheckpointLabel = false;
  for (let i = 0; i < isl.nodes.length; i++) {
    const n = isl.nodes[i];
    if (n.depleted) continue;
    if (n.kind === 'marine_hq') {
      hasActiveMarinaHqLabel = true;
      hasActiveMarinaCheckpointLabel = true;
      break;
    } else if (n.kind === 'marine_checkpoint') {
      hasActiveMarinaCheckpointLabel = true;
    }
  }
  const hasActiveMarina =
    isl.factionControl === 'marina_gov' ||
    hasActiveMarinaHqLabel ||
    hasActiveMarinaCheckpointLabel;
  const isRev = isl.factionControl === 'revolutionary';
  const isCG = isl.factionControl === 'cross_guild';
  ctx.font = '700 13px "Outfit", sans-serif';
  const rankCol = isl.pirateRank ? getPirateRankInfo(isl.pirateRank).color : '#fda4af';
  ctx.fillStyle = isShrouded
    ? '#cbd5e1'
    : isl.isSafeZone
      ? '#34d399'
      : isHQ
        ? '#6ee7b7'
        : isRev
          ? '#34d399'
          : isCG
            ? '#fb7185'
            : hasActiveMarina
              ? '#60a5fa'
              : isl.biome === 'zombie' || isl.biome === 'niebla_maldita'
                ? '#a3e635'
                : isl.biome === 'celestial'
                  ? '#fde047'
                  : isl.biome === 'glaciar'
                    ? '#bae6fd'
                    : isl.pirateRank
                      ? rankCol
                      : isl.dangerous
                        ? '#fda4af'
                        : isl.discovered
                          ? '#fde68a'
                          : '#7dd3fc';
  const moodTag =
    isl.discovered && isl.villagerPersonality === 'hostile'
      ? ' · ⚔ Hostil'
      : isl.discovered && isl.villagerPersonality === 'foolish'
        ? ' · 🤪 Mensos'
        : '';
  const mythicPrefix = isl.isMythical ? '✨ ' : '';
  const tag = isShrouded && offlineClaim
    ? `${isl.name} [🌫️ NIEBLA · ${offlineClaim.ownerName}]`
    : isl.isSafeZone
      ? `${mythicPrefix}${isl.name} [🕊 ZONA SEGURA · PAZ]`
      : isHQ
        ? `${mythicPrefix}${isl.name} [CUARTEL]`
        : isRev
          ? `${mythicPrefix}${isl.name} [✊ ALBA LIBRE]`
          : isCG
            ? `${mythicPrefix}${isl.name} [🏴‍☠️ CONSORCIO CRUZADO]`
            : hasActiveMarinaHqLabel
              ? `${mythicPrefix}${isl.name} [🏛️ BASE DE LA MARINA]`
              : hasActiveMarina
                ? `${mythicPrefix}${isl.name} [⚓ MARINA / GOB]`
              : isl.biome === 'zombie'
                ? `${mythicPrefix}${isl.name} [☣ ZOMBIS]`
                : isl.biome === 'niebla_maldita'
                  ? `${mythicPrefix}${isl.name} [🌫️ NIEBLA MALDITA]`
                  : isl.pirateRank
                    ? `${mythicPrefix}${isl.name} [🏴‍☠️ PIRATA ${isl.pirateRank}]`
                    : isl.biome === 'pirata'
                      ? `${mythicPrefix}${isl.name} [🏴‍☠️ ISLA PIRATA]`
                      : isl.dangerous
                        ? `${mythicPrefix}${isl.name} (Peligro${moodTag})`
                        : `${mythicPrefix}${isl.name}${moodTag}`;
  const mainY = hasCulture
    ? isl.y - (isShrouded ? 22 : 0) - isl.radius - 23
    : isl.y - (isShrouded ? 22 : 0) - isl.radius - 13;
  ctx.fillText(isl.discovered || isShrouded ? tag : `${tag} ?`, isl.x, mainY);
  if (hasCulture) {
    ctx.font = '700 10px "Outfit", sans-serif';
    ctx.fillStyle = isl.cultureColor || '#93c5fd';
    ctx.fillText(
      `${isl.cultureEmblem || '🧭'} Cultura ${isl.cultureName}`,
      isl.x,
      isl.y - (isShrouded ? 22 : 0) - isl.radius - 10
    );
  }
  ctx.restore();
}

function drawProyectoNPatternOverlay(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  dna: ProyectoNDnaPhenotype
): void {
  if (dna.patternStyle === 'solid') return;
  ctx.save();
  ctx.globalAlpha = dna.patternStyle === 'abyssal_runes' ? 0.72 : 0.56;
  ctx.fillStyle = dna.accentTint;
  ctx.strokeStyle = dna.accentTint;

  if (dna.patternStyle === 'spotted') {
    const spotR = Math.max(1.2, Math.min(4.2, rx * 0.14));
    ctx.beginPath();
    ctx.arc(-rx * 0.35, -ry * 0.32, spotR, 0, Math.PI * 2);
    ctx.arc(rx * 0.05, ry * 0.28, spotR * 0.9, 0, Math.PI * 2);
    ctx.arc(-rx * 0.12, -ry * 0.1, spotR * 0.75, 0, Math.PI * 2);
    ctx.fill();
  } else if (dna.patternStyle === 'striped') {
    ctx.lineWidth = Math.max(1.1, rx * 0.11);
    for (let s = -1; s <= 1; s++) {
      const sx = s * rx * 0.34;
      ctx.beginPath();
      ctx.moveTo(sx - rx * 0.08, -ry * 0.68);
      ctx.lineTo(sx + rx * 0.08, ry * 0.68);
      ctx.stroke();
    }
  } else if (dna.patternStyle === 'brindle') {
    ctx.lineWidth = Math.max(1, rx * 0.09);
    for (let i = -2; i <= 2; i++) {
      const bx = i * rx * 0.22;
      const by = (i % 2 === 0 ? -1 : 1) * ry * 0.28;
      ctx.beginPath();
      ctx.moveTo(bx - rx * 0.1, by);
      ctx.lineTo(bx + rx * 0.1, by + (i % 2 === 0 ? 1.5 : -1.5));
      ctx.stroke();
    }
  } else if (dna.patternStyle === 'abyssal_runes') {
    ctx.lineWidth = Math.max(1.1, rx * 0.09);
    ctx.beginPath();
    ctx.moveTo(-rx * 0.36, 0);
    ctx.lineTo(0, -ry * 0.42);
    ctx.lineTo(rx * 0.36, 0);
    ctx.lineTo(0, ry * 0.42);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function drawProyectoNCrestOverlay(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  dna: ProyectoNDnaPhenotype
): void {
  if (dna.crestOrSpines === 'none') return;
  ctx.save();
  ctx.fillStyle = dna.accentTint;
  ctx.strokeStyle = dna.accentTint;

  if (dna.crestOrSpines === 'ridge') {
    ctx.lineWidth = Math.max(1.4, ry * 0.22);
    ctx.beginPath();
    ctx.moveTo(-rx * 0.62, 0);
    ctx.lineTo(rx * 0.35, 0);
    ctx.stroke();
  } else if (dna.crestOrSpines === 'horns') {
    ctx.lineWidth = Math.max(1.5, rx * 0.14);
    ctx.beginPath();
    ctx.moveTo(rx * 0.45, -ry * 0.48);
    ctx.quadraticCurveTo(rx * 0.92, -ry * 1.18, rx * 0.18, -ry * 1.15);
    ctx.moveTo(rx * 0.45, ry * 0.48);
    ctx.quadraticCurveTo(rx * 0.92, ry * 1.18, rx * 0.18, ry * 1.15);
    ctx.stroke();
  } else if (dna.crestOrSpines === 'fins') {
    ctx.globalAlpha = 0.78;
    ctx.beginPath();
    ctx.moveTo(0, -ry * 0.72);
    ctx.lineTo(-rx * 0.38, -ry * 1.32);
    ctx.lineTo(-rx * 0.48, -ry * 0.55);
    ctx.closePath();
    ctx.moveTo(0, ry * 0.72);
    ctx.lineTo(-rx * 0.38, ry * 1.32);
    ctx.lineTo(-rx * 0.48, ry * 0.55);
    ctx.closePath();
    ctx.fill();
  } else if (dna.crestOrSpines === 'spines') {
    for (let i = -1; i <= 1; i++) {
      const sx = i * rx * 0.36;
      ctx.beginPath();
      ctx.moveTo(sx - rx * 0.12, -ry * 0.76);
      ctx.lineTo(sx - rx * 0.22, -ry * 1.24);
      ctx.lineTo(sx + rx * 0.12, -ry * 0.76);
      ctx.moveTo(sx - rx * 0.12, ry * 0.76);
      ctx.lineTo(sx - rx * 0.22, ry * 1.24);
      ctx.lineTo(sx + rx * 0.12, ry * 0.76);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawProyectoNScarAndBiolum(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  dna: ProyectoNDnaPhenotype,
  time: number,
  entityId: number
): void {
  if (dna.bioluminescent && frameAdaptiveLevel < 2) {
    const pulse = 0.44 + 0.24 * Math.sin(time * 3.8 + entityId);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = dna.accentTint;
    const dotR = Math.max(1.3, Math.min(3.6, rx * 0.14));
    ctx.beginPath();
    ctx.arc(-rx * 0.28, -ry * 0.48, dotR, 0, Math.PI * 2);
    ctx.arc(-rx * 0.28, ry * 0.48, dotR, 0, Math.PI * 2);
    ctx.arc(rx * 0.26, 0, dotR * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  if (dna.scarred) {
    ctx.save();
    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = Math.max(1.2, rx * 0.11);
    ctx.beginPath();
    ctx.moveTo(rx * 0.05, -ry * 0.56);
    ctx.lineTo(rx * 0.48, -ry * 0.08);
    ctx.stroke();
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = Math.max(0.7, rx * 0.05);
    ctx.beginPath();
    ctx.moveTo(rx * 0.08, -ry * 0.52);
    ctx.lineTo(rx * 0.45, -ry * 0.12);
    ctx.stroke();
    ctx.restore();
  }
}

function drawProyectoNBackMorph(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  dna: ProyectoNDnaPhenotype,
  time: number,
  entityId: number,
  baseHex: string
): void {
  const sway = Math.sin(time * 5.2 + entityId) * Math.max(1.8, ry * 0.28);
  const trimCol = shiftHexColor(baseHex, dna.secondaryHueShift);

  if (dna.auraStyle && dna.auraStyle !== 'none') {
    ctx.save();
    if (dna.auraStyle === 'embers') {
      ctx.fillStyle = '#fb923c';
      for (let i = 0; i < 3; i++) {
        const a = time * 2.8 + entityId + i * 2.09;
        ctx.globalAlpha = 0.52;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (rx * 1.25), Math.sin(a) * (ry * 1.25), Math.max(1.2, rx * 0.11), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (dna.auraStyle === 'frost_mist') {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
      ctx.lineWidth = Math.max(1.1, rx * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(rx, ry) * 1.22, time, time + Math.PI * 1.35);
      ctx.stroke();
    } else if (dna.auraStyle === 'bio_spores') {
      ctx.fillStyle = dna.accentTint;
      for (let i = 0; i < 3; i++) {
        const a = time * 2.1 + entityId * 0.7 + i * 2.1;
        ctx.globalAlpha = 0.48;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (rx * 1.2), Math.sin(a) * (ry * 1.2), Math.max(1.3, rx * 0.1), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (dna.auraStyle === 'celestial_halo') {
      ctx.strokeStyle = dna.accentTint;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = Math.max(1.2, rx * 0.09);
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(rx, ry) * 1.28, -time * 1.4, -time * 1.4 + Math.PI * 1.6);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Tail behind body (-x)
  ctx.save();
  ctx.fillStyle = trimCol;
  ctx.strokeStyle = dna.accentTint;
  if (dna.tailStyle === 'whip') {
    ctx.lineWidth = Math.max(1.6, ry * 0.22);
    ctx.beginPath();
    ctx.moveTo(-rx * 0.78, 0);
    ctx.quadraticCurveTo(-rx * 1.38, sway, -rx * 1.85, -sway * 0.6);
    ctx.stroke();
  } else if (dna.tailStyle === 'plume') {
    ctx.beginPath();
    ctx.ellipse(-rx * 1.22, sway * 0.35, rx * 0.45, ry * 0.34, sway * 0.05, 0, Math.PI * 2);
    ctx.fill();
  } else if (dna.tailStyle === 'spiked') {
    ctx.lineWidth = Math.max(1.8, ry * 0.24);
    ctx.beginPath();
    ctx.moveTo(-rx * 0.8, 0);
    ctx.lineTo(-rx * 1.45, sway * 0.4);
    ctx.stroke();
    ctx.fillStyle = dna.accentTint;
    ctx.beginPath();
    ctx.arc(-rx * 1.52, sway * 0.4, Math.max(2, ry * 0.28), 0, Math.PI * 2);
    ctx.fill();
  } else if (dna.tailStyle === 'forked') {
    ctx.lineWidth = Math.max(1.4, ry * 0.18);
    ctx.beginPath();
    ctx.moveTo(-rx * 0.8, 0);
    ctx.lineTo(-rx * 1.5, -ry * 0.42 + sway * 0.3);
    ctx.moveTo(-rx * 0.8, 0);
    ctx.lineTo(-rx * 1.5, ry * 0.42 + sway * 0.3);
    ctx.stroke();
  }

  // Ears / lateral fins / frills
  if (dna.earOrFinStyle === 'tufted') {
    ctx.fillStyle = trimCol;
    ctx.beginPath();
    ctx.moveTo(rx * 0.35, -ry * 0.72);
    ctx.lineTo(rx * 0.12, -ry * 1.25);
    ctx.lineTo(rx * 0.58, -ry * 0.82);
    ctx.moveTo(rx * 0.35, ry * 0.72);
    ctx.lineTo(rx * 0.12, ry * 1.25);
    ctx.lineTo(rx * 0.58, ry * 0.82);
    ctx.fill();
  } else if (dna.earOrFinStyle === 'frilled') {
    ctx.fillStyle = dna.accentTint;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(rx * 0.25, -ry * 0.88, rx * 0.28, ry * 0.28, -0.3, 0, Math.PI * 2);
    ctx.ellipse(rx * 0.25, ry * 0.88, rx * 0.28, ry * 0.28, 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (dna.earOrFinStyle === 'bladed') {
    ctx.fillStyle = dna.accentTint;
    ctx.beginPath();
    ctx.moveTo(rx * 0.2, -ry * 0.7);
    ctx.lineTo(-rx * 0.25, -ry * 1.38);
    ctx.lineTo(-rx * 0.35, -ry * 0.62);
    ctx.moveTo(rx * 0.2, ry * 0.7);
    ctx.lineTo(-rx * 0.25, ry * 1.38);
    ctx.lineTo(-rx * 0.35, ry * 0.62);
    ctx.fill();
  }
  ctx.restore();
}

function drawProyectoNEyesOverlay(
  ctx: CanvasRenderingContext2D,
  frontX: number,
  spreadY: number,
  dna: ProyectoNDnaPhenotype
): void {
  if (dna.eyeStyle === 'round') return;
  ctx.save();
  if (dna.eyeStyle === 'glowing') {
    ctx.fillStyle = dna.accentTint;
    ctx.beginPath();
    ctx.arc(frontX, -spreadY, Math.max(1.5, spreadY * 0.5), 0, Math.PI * 2);
    ctx.arc(frontX, spreadY, Math.max(1.5, spreadY * 0.5), 0, Math.PI * 2);
    ctx.fill();
  } else if (dna.eyeStyle === 'slit') {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(frontX - 1.2, -spreadY - 1.4, 2.8, 1.4);
    ctx.fillRect(frontX - 1.2, spreadY, 2.8, 1.4);
  } else if (dna.eyeStyle === 'multi') {
    ctx.fillStyle = dna.accentTint;
    const r = Math.max(1.2, spreadY * 0.36);
    ctx.beginPath();
    ctx.arc(frontX, -spreadY, r, 0, Math.PI * 2);
    ctx.arc(frontX, spreadY, r, 0, Math.PI * 2);
    ctx.arc(frontX - 2.6, -spreadY * 0.55, r * 0.8, 0, Math.PI * 2);
    ctx.arc(frontX - 2.6, spreadY * 0.55, r * 0.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (dna.eyeStyle === 'visored') {
    ctx.strokeStyle = dna.accentTint;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(frontX, -spreadY * 1.1);
    ctx.lineTo(frontX + 1.5, 0);
    ctx.lineTo(frontX, spreadY * 1.1);
    ctx.stroke();
  }
  ctx.restore();
}

function getDnaBodyAspect(dna?: ProyectoNDnaPhenotype): { sx: number; sy: number } {
  if (!dna) return { sx: 1, sy: 1 };
  switch (dna.bodyMorph) {
    case 'muscular':
      return { sx: 1.04, sy: 1.12 };
    case 'lithe':
      return { sx: 1.12, sy: 0.88 };
    case 'armored':
      return { sx: 1.0, sy: 1.14 };
    case 'serpentine':
      return { sx: 1.16, sy: 0.84 };
    default:
      return { sx: 0.96, sy: 1.0 };
  }
}

function drawAnimal(ctx: CanvasRenderingContext2D, a: AnimalEntity, time: number): void {
  ctx.save();
  ctx.translate(a.x, a.y);
  const colHit = a.hitT > 0;
  const ang = Math.atan2(a.vy, a.vx);
  const hop = Math.abs(Math.sin(a.gaitPhase)) * 2.2;
  const dna = a.dnaPhenotype;
  const hue = dna ? dna.primaryHueShift : 0;
  const hue2 = dna ? dna.secondaryHueShift : 0;
  const dnaScale = dna ? Math.max(0.86, Math.min(1.22, dna.scaleMult)) : 1;
  const morph = getDnaBodyAspect(dna);

  if (!frameSkipShadows) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(2, 3, (a.radius + 1) * dnaScale, a.radius * 0.72 * dnaScale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.rotate(ang);
  ctx.translate(0, -hop);
  if (dnaScale !== 1 || morph.sx !== 1 || morph.sy !== 1) {
    ctx.scale(dnaScale * morph.sx, dnaScale * morph.sy);
  }

  if (a.kind === 'chicken') {
    const bodyCol = colHit ? '#fff' : shiftHexColor('#f8fafc', hue);
    const wingCol = colHit ? '#fff' : shiftHexColor('#e2e8f0', hue2);
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 7.5, 5.5, dna, time, a.id, '#f8fafc');
    ctx.fillStyle = wingCol;
    ctx.beginPath();
    ctx.moveTo(-8, -3);
    ctx.lineTo(-12, 0);
    ctx.lineTo(-8, 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = bodyCol;
    ctx.strokeStyle = shiftHexColor('#94a3b8', hue);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = wingCol;
    ctx.beginPath();
    ctx.ellipse(-1, -4.5, 4, 2, -0.2, 0, Math.PI * 2);
    ctx.ellipse(-1, 4.5, 4, 2, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dna ? dna.accentTint : '#ef4444';
    ctx.fillRect(3, -2, 3.5, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(7, -2);
    ctx.lineTo(10.5, 0);
    ctx.lineTo(7, 2);
    ctx.closePath();
    ctx.fill();
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 7.5, 5.5, dna);
      drawProyectoNCrestOverlay(ctx, 7.5, 5.5, dna);
      drawProyectoNScarAndBiolum(ctx, 7.5, 5.5, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 5.5, 2.2, dna);
    }
  } else if (a.kind === 'pig') {
    const pigBody = colHit ? '#fff' : shiftHexColor('#f9a8d4', hue);
    const pigTrim = colHit ? '#fff' : shiftHexColor('#f472b6', hue2);
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 11, 7.8, dna, time, a.id, '#f9a8d4');
    ctx.strokeStyle = pigTrim;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-12, 0, 2.5, 0, Math.PI * 1.5);
    ctx.stroke();
    ctx.fillStyle = pigBody;
    ctx.strokeStyle = shiftHexColor('#db2777', hue);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 7.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pigTrim;
    ctx.beginPath();
    ctx.ellipse(5, -6, 3, 2, 0.5, 0, Math.PI * 2);
    ctx.ellipse(5, 6, 3, 2, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(9.5, -3, 3.8, 6);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(7, -3.5, 1.5, 1.5);
    ctx.fillRect(7, 2, 1.5, 1.5);
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 11, 7.8, dna);
      drawProyectoNCrestOverlay(ctx, 11, 7.8, dna);
      drawProyectoNScarAndBiolum(ctx, 11, 7.8, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 7.5, 2.8, dna);
    }
  } else if (a.kind === 'goat') {
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 11, 6.8, dna, time, a.id, '#e7e5e4');
    ctx.fillStyle = colHit ? '#fff' : shiftHexColor('#e7e5e4', hue);
    ctx.strokeStyle = shiftHexColor('#78716c', hue);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = dna ? dna.accentTint : '#78350f';
    ctx.lineWidth = dna?.dnaMutantTier === 'alfa' || dna?.dnaMutantTier === 'primordial' ? 2.9 : 2.4;
    ctx.beginPath();
    ctx.moveTo(6, -3);
    ctx.quadraticCurveTo(2, -9, -4, -7);
    ctx.moveTo(6, 3);
    ctx.quadraticCurveTo(2, 9, -4, 7);
    ctx.stroke();
    ctx.fillStyle = shiftHexColor('#d6d3d1', hue2);
    ctx.beginPath();
    ctx.arc(9, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 11, 6.8, dna);
      drawProyectoNCrestOverlay(ctx, 11, 6.8, dna);
      drawProyectoNScarAndBiolum(ctx, 11, 6.8, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 9.5, 2.2, dna);
    }
  } else if (a.kind === 'boar') {
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 13, 8.8, dna, time, a.id, '#57534e');
    ctx.fillStyle = colHit ? '#fff' : shiftHexColor('#57534e', hue);
    ctx.strokeStyle = shiftHexColor('#292524', hue);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 8.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = dna ? dna.accentTint : '#292524';
    ctx.fillRect(-9, -2, 16, 4);
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.moveTo(10, -4);
    ctx.lineTo(16, -6);
    ctx.lineTo(12, -2);
    ctx.moveTo(10, 4);
    ctx.lineTo(16, 6);
    ctx.lineTo(12, 2);
    ctx.fill();
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 13, 8.8, dna);
      drawProyectoNCrestOverlay(ctx, 13, 8.8, dna);
      drawProyectoNScarAndBiolum(ctx, 13, 8.8, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 9.5, 3, dna);
    }
  } else if (a.kind === 'scorpion') {
    const scorpBody = colHit ? '#fff' : shiftHexColor('#92400e', hue);
    const scorpLimb = colHit ? '#fff' : shiftHexColor('#78350f', hue2);
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 10, 6.2, dna, time, a.id, '#92400e');
    ctx.strokeStyle = scorpLimb;
    ctx.lineWidth = 1.8;
    for (let l = -1; l <= 1; l++) {
      const lx = l * 3.5;
      ctx.beginPath();
      ctx.moveTo(lx, -5);
      ctx.lineTo(lx - 2, -11);
      ctx.moveTo(lx, 5);
      ctx.lineTo(lx - 2, 11);
      ctx.stroke();
    }
    ctx.fillStyle = scorpBody;
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = shiftHexColor('#d97706', hue);
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.quadraticCurveTo(-17, Math.sin(time * 8) * 3, -12, -9);
    ctx.stroke();
    ctx.fillStyle = dna ? dna.accentTint : '#ef4444';
    ctx.beginPath();
    ctx.arc(-12, -9, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = scorpBody;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(7, -4);
    ctx.lineTo(12, -7);
    ctx.moveTo(7, 4);
    ctx.lineTo(12, 7);
    ctx.stroke();
    ctx.fillStyle = shiftHexColor('#b45309', hue2);
    ctx.beginPath();
    ctx.arc(13, -7, 3.6, 0, Math.PI * 2);
    ctx.arc(13, 7, 3.6, 0, Math.PI * 2);
    ctx.fill();
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 10, 6.2, dna);
      drawProyectoNCrestOverlay(ctx, 10, 6.2, dna);
      drawProyectoNScarAndBiolum(ctx, 10, 6.2, dna, time, a.id);
    }
  } else if (a.kind === 'jaguar') {
    // Sleek Jungle Jaguar: muscular shoulders, rosette spots, long sinuous tail, fierce gold/emerald eyes
    const jagFur = colHit ? '#fff' : shiftHexColor('#d97706', hue);
    const jagTrim = colHit ? '#fff' : shiftHexColor('#92400e', hue2);
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 13.5, 7, dna, time, a.id, '#d97706');
    ctx.strokeStyle = jagTrim;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.quadraticCurveTo(-18, Math.sin(time * 6 + a.id) * 5, -22, 0);
    ctx.stroke();
    ctx.fillStyle = jagFur;
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 13.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Rosette spots
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.arc(-5, -3, 1.8, 0, Math.PI * 2);
    ctx.arc(1, 3.2, 1.8, 0, Math.PI * 2);
    ctx.arc(-2, 0.5, 1.5, 0, Math.PI * 2);
    ctx.arc(4, -2.8, 1.5, 0, Math.PI * 2);
    ctx.fill();
    // Head + rounded ears
    ctx.fillStyle = jagFur;
    ctx.beginPath();
    ctx.arc(10, 0, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = jagTrim;
    ctx.beginPath();
    ctx.arc(8, -5, 2.2, 0, Math.PI * 2);
    ctx.arc(8, 5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dna?.bioluminescent ? dna.accentTint : '#fde047';
    ctx.fillRect(11, -3, 2.2, 1.8);
    ctx.fillRect(11, 1.2, 2.2, 1.8);
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 13.5, 7, dna);
      drawProyectoNCrestOverlay(ctx, 13.5, 7, dna);
      drawProyectoNScarAndBiolum(ctx, 13.5, 7, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 12, 2.2, dna);
    }
  } else if (a.kind === 'salamander') {
    // Volcanic Magma Salamander: splayed legs, sinuous glowing tail, dorsal ember spine
    const salBody = colHit ? '#fff' : shiftHexColor('#9a3412', hue);
    const salGlow = colHit ? '#fff' : shiftHexColor('#fb923c', hue2);
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 12, 6.2, dna, time, a.id, '#9a3412');
    ctx.strokeStyle = salBody;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(5, -4);
    ctx.lineTo(8, -10);
    ctx.moveTo(5, 4);
    ctx.lineTo(8, 10);
    ctx.moveTo(-5, -4);
    ctx.lineTo(-7, -10);
    ctx.moveTo(-5, 4);
    ctx.lineTo(-7, 10);
    ctx.stroke();
    ctx.strokeStyle = salGlow;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.quadraticCurveTo(-16, Math.sin(time * 7 + a.id) * 4.5, -21, 0);
    ctx.stroke();
    ctx.fillStyle = salBody;
    ctx.strokeStyle = '#431407';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 12, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = dna ? dna.accentTint : salGlow;
    ctx.fillRect(-7, -1.5, 14, 3);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(8, -3, 2.2, 1.8);
    ctx.fillRect(8, 1.2, 2.2, 1.8);
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 12, 6.2, dna);
      drawProyectoNCrestOverlay(ctx, 12, 6.2, dna);
      drawProyectoNScarAndBiolum(ctx, 12, 6.2, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 9, 2.2, dna);
    }
  } else if (a.kind === 'frost_bear') {
    // Hulking Glacier Polar/Frost Bear: broad muscular torso, icy shoulder plates, heavy snout
    const bearCoat = colHit ? '#fff' : shiftHexColor('#e0f2fe', hue);
    const bearIce = colHit ? '#fff' : shiftHexColor('#38bdf8', hue2);
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 15, 10.5, dna, time, a.id, '#e0f2fe');
    ctx.fillStyle = bearCoat;
    ctx.strokeStyle = bearIce;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 15, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Broad paws
    ctx.fillStyle = shiftHexColor('#bae6fd', hue);
    ctx.beginPath();
    ctx.arc(8, -9, 3.6, 0, Math.PI * 2);
    ctx.arc(8, 9, 3.6, 0, Math.PI * 2);
    ctx.fill();
    // Rounded bear ears & icy snout
    ctx.fillStyle = bearCoat;
    ctx.beginPath();
    ctx.arc(10, -6.5, 2.8, 0, Math.PI * 2);
    ctx.arc(10, 6.5, 2.8, 0, Math.PI * 2);
    ctx.arc(13, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(15.5, -2.5, 3, 5);
    ctx.fillStyle = dna?.bioluminescent ? dna.accentTint : '#0ea5e9';
    ctx.fillRect(12, -3.5, 2.2, 2);
    ctx.fillRect(12, 1.5, 2.2, 2);
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 15, 10.5, dna);
      drawProyectoNCrestOverlay(ctx, 15, 10.5, dna);
      drawProyectoNScarAndBiolum(ctx, 15, 10.5, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 13, 2.5, dna);
    }
  } else if (a.kind === 'sand_drake') {
    // Winged Desert Sand Drake: swept amber scales, folded sail-wings, horned snout
    const drakeBody = colHit ? '#fff' : shiftHexColor('#f59e0b', hue);
    const drakeWing = colHit ? '#fff' : shiftHexColor('#b45309', hue2);
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 14, 7.5, dna, time, a.id, '#f59e0b');
    // Swept drake wings
    ctx.fillStyle = drakeWing;
    ctx.beginPath();
    ctx.moveTo(4, -5);
    ctx.lineTo(-9, -15);
    ctx.lineTo(-8, -4);
    ctx.moveTo(4, 5);
    ctx.lineTo(-9, 15);
    ctx.lineTo(-8, 4);
    ctx.fill();
    ctx.fillStyle = drakeBody;
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Swept horns
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(9, -3);
    ctx.lineTo(3, -8);
    ctx.moveTo(9, 3);
    ctx.lineTo(3, 8);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(10, -2.5, 2, 1.8);
    ctx.fillRect(10, 0.7, 2, 1.8);
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 14, 6.8, dna);
      drawProyectoNCrestOverlay(ctx, 14, 6.8, dna);
      drawProyectoNScarAndBiolum(ctx, 14, 6.8, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 11, 2, dna);
    }
  } else if (a.kind === 'abyss_stalker') {
    // Dark Teal Abyssal Prowler: bioluminescent gill slits, tendril whiskers, glowing triad eyes
    const abBody = colHit ? '#fff' : shiftHexColor('#0f172a', hue);
    const abTrim = colHit ? '#fff' : shiftHexColor('#14b8a6', hue2);
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 14, 7.2, dna, time, a.id, '#14b8a6');
    ctx.fillStyle = abBody;
    ctx.strokeStyle = dna ? dna.accentTint : abTrim;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Whisker tendrils
    ctx.strokeStyle = abTrim;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(11, -3);
    ctx.quadraticCurveTo(17, -7, 19, -4);
    ctx.moveTo(11, 3);
    ctx.quadraticCurveTo(17, 7, 19, 4);
    ctx.stroke();
    ctx.fillStyle = '#2dd4bf';
    ctx.beginPath();
    ctx.arc(9, -2.8, 2, 0, Math.PI * 2);
    ctx.arc(9, 2.8, 2, 0, Math.PI * 2);
    ctx.arc(11.5, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 14, 7.2, dna);
      drawProyectoNCrestOverlay(ctx, 14, 7.2, dna);
      drawProyectoNScarAndBiolum(ctx, 14, 7.2, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 10, 2.8, dna);
    }
  } else if (a.kind === 'celestial_stag') {
    // Luminous Celestial Stag: pearl-ivory coat & branching golden/cyan crystalline antlers
    const stagCoat = colHit ? '#fff' : shiftHexColor('#fef9c3', hue);
    const antlerCol = colHit ? '#fff' : dna ? dna.accentTint : '#38bdf8';
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 13, 6.8, dna, time, a.id, '#fef9c3');
    ctx.fillStyle = stagCoat;
    ctx.strokeStyle = shiftHexColor('#ca8a04', hue2);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Branching antlers
    ctx.strokeStyle = antlerCol;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(8, -2.5);
    ctx.lineTo(4, -10.5);
    ctx.lineTo(8, -13);
    ctx.moveTo(6, -7);
    ctx.lineTo(1, -9);
    ctx.moveTo(8, 2.5);
    ctx.lineTo(4, 10.5);
    ctx.lineTo(8, 13);
    ctx.moveTo(6, 7);
    ctx.lineTo(1, 9);
    ctx.stroke();
    ctx.fillStyle = stagCoat;
    ctx.beginPath();
    ctx.arc(10.5, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(10.5, -2.4, 2, 1.8);
    ctx.fillRect(10.5, 0.6, 2, 1.8);
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 13, 6.8, dna);
      drawProyectoNCrestOverlay(ctx, 13, 6.8, dna);
      drawProyectoNScarAndBiolum(ctx, 13, 6.8, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 11.5, 2, dna);
    }
  } else {
    // Wild Wolf: bushy tail, fur mane, pointed ears, snout & fierce predator eyes
    const wolfFur = colHit ? '#fff' : shiftHexColor('#64748b', hue);
    const wolfMane = colHit ? '#fff' : shiftHexColor('#94a3b8', hue2);
    if (dna && !colHit) drawProyectoNBackMorph(ctx, 12.5, 6.5, dna, time, a.id, '#64748b');
    ctx.fillStyle = shiftHexColor('#475569', hue);
    ctx.beginPath();
    ctx.ellipse(-13, Math.sin(time * 7) * 1.5, 5.5, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = wolfFur;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 12.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = wolfMane;
    ctx.beginPath();
    ctx.ellipse(6, 0, 5.5, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shiftHexColor('#475569', hue);
    ctx.beginPath();
    ctx.moveTo(6, -6);
    ctx.lineTo(4, -10);
    ctx.lineTo(9, -4);
    ctx.moveTo(6, 6);
    ctx.lineTo(4, 10);
    ctx.lineTo(9, 4);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.fillRect(10, -2.5, 5, 5);
    ctx.fillStyle = dna && dna.bioluminescent ? dna.accentTint : '#ef4444';
    ctx.fillRect(9, -3.5, 2, 2);
    ctx.fillRect(9, 1.5, 2, 2);
    if (dna && !colHit) {
      drawProyectoNPatternOverlay(ctx, 12.5, 6.5, dna);
      drawProyectoNCrestOverlay(ctx, 12.5, 6.5, dna);
      drawProyectoNScarAndBiolum(ctx, 12.5, 6.5, dna, time, a.id);
      drawProyectoNEyesOverlay(ctx, 10.5, 2.4, dna);
    }
  }

  ctx.restore();
  ctx.restore();
}

function drawIslandStructure(
  ctx: CanvasRenderingContext2D,
  st: IslandStructure,
  enemies: EnemyEntity[],
  time: number,
  isDonorSkin = false,
  quality: 'bajo' | 'medio' | 'alto' = 'medio',
  isFriendly = true,
  playerPos?: { x: number; y: number }
): void {
  ctx.save();
  ctx.translate(st.x, st.y);

  const isStandingSanctuary =
    isFriendly &&
    (st.kind === 'shelter' || st.kind === 'hq' || st.kind === 'nuclear_bunker') &&
    (st.hp === undefined || st.hp > 0);
  if (isStandingSanctuary) {
    const domePulse = 92 + Math.sin(time * 2.4) * 2;
    if (quality === 'alto') {
      drawCachedRadialGlow(ctx, 0, 0, domePulse, 0.28, SANCTUARY_DOME_STOPS);
    } else {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.07)';
      ctx.beginPath();
      ctx.arc(0, 0, domePulse, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = isDonorSkin ? 'rgba(251, 191, 36, 0.32)' : 'rgba(52, 211, 153, 0.28)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (!isFriendly && (st.hp === undefined || st.hp > 0)) {
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.34)';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (st.kind === 'shelter') {
    if (isDonorSkin && isFriendly) {
      // Exclusive Donor Sanctuary Refugio appearance
      const auraR = 62 + Math.sin(time * 3) * 2.5;
      if (quality === 'alto') {
        drawCachedRadialGlow(ctx, 0, 0, auraR, 0.2, DONOR_SHELTER_GLOW_STOPS);
      } else {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ivory-marble sanctuary walls & gilded roof
      fillTexturedBox(ctx, -25, -20, 50, 40, '#0f293d', 'struct_stone', quality, 8, '#fbbf24', 2.6);
      fillTexturedBox(ctx, -19, -14, 38, 28, '#047857', 'struct_shingle_roof', quality, 5, '#fde68a', 1.6, false);

      // Golden central lantern crystal
      ctx.fillStyle = `rgba(253, 224, 71, ${0.72 + Math.sin(time * 6) * 0.2})`;
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();

      // Dual emerald-gold banners
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-25, -26, 3, 14);
      ctx.fillRect(22, -26, 3, 14);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(-22, -26, 7, 5);
      ctx.fillRect(15, -26, 7, 5);

      ctx.font = '700 9px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.fillText('★ SANTUARIO MECENAS', 0, -29);
    } else {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      fillTexturedBox(ctx, -22, -18, 44, 36, '#78350f', 'struct_wood', quality, 5, '#fbbf24', 2);
      // South Doorway (Puerta única de entrada)
      ctx.fillStyle = '#071522';
      ctx.fillRect(-10, 12, 20, 9);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(-12, 12, 3, 9);
      ctx.fillRect(9, 12, 3, 9);
      ctx.fillStyle = `rgba(251, 146, 60, ${0.55 + Math.sin(time * 8) * 0.2})`;
      ctx.beginPath();
      ctx.arc(0, 26, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '700 8px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde68a';
      ctx.fillText('PUERTA', 0, 19);

      ctx.font = '700 10px "Outfit", sans-serif';
      ctx.fillStyle = isFriendly ? '#6ee7b7' : '#fda4af';
      ctx.fillText(isFriendly ? 'REFUGIO' : st.customName || '🏴‍☠️ FORTÍN RIVAL', 0, -24);
    }
  } else if (st.kind === 'hq') {
    fillTexturedBox(
      ctx,
      -30,
      -24,
      60,
      48,
      isDonorSkin ? '#0f2740' : '#1e293b',
      'struct_stone',
      quality,
      6,
      isDonorSkin ? '#fde047' : '#fbbf24',
      isDonorSkin ? 3.2 : 2.5
    );
    ctx.fillStyle = isDonorSkin ? '#d97706' : '#475569';
    ctx.fillRect(-30, -24, 11, 11);
    ctx.fillRect(19, -24, 11, 11);
    ctx.fillRect(-30, 13, 11, 11);
    ctx.fillRect(19, 13, 11, 11);
    if (isDonorSkin) {
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -30);
    ctx.stroke();
    ctx.fillStyle = isDonorSkin ? '#10b981' : '#e11d48';
    ctx.beginPath();
    ctx.moveTo(0, -30);
    ctx.lineTo(18, -24 + Math.sin(time * 6) * 2);
    ctx.lineTo(0, -18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#071522';
    ctx.fillRect(-11, 17, 22, 10);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-13, 17, 3, 10);
    ctx.fillRect(10, 17, 3, 10);
    ctx.font = '700 8px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.fillText('PUERTA', 0, 25);
    ctx.font = '700 10px "Outfit", sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText(isDonorSkin ? '★ CUARTEL MECENAS' : 'CUARTEL', 0, 38);
  } else if (st.kind === 'warehouse') {
    fillTexturedBox(ctx, -22, -17, 44, 34, '#451a03', 'struct_wood', quality, 4, '#38bdf8', 2);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(-14, -10, 11, 11);
    ctx.fillRect(3, -10, 11, 11);
    ctx.fillRect(-5, 3, 11, 10);
    ctx.font = '700 10px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText('ALMACÉN', 0, -22);
  } else if (st.kind === 'nuclear_bunker') {
    // Reinforced Nuclear Warhead Bunker
    fillTexturedBox(ctx, -28, -22, 56, 44, '#1e293b', 'struct_tech', quality, 6, '#facc15', 2.5);

    // Silo blast door & nuclear glow
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = `rgba(163, 230, 53, ${0.55 + Math.sin(time * 5) * 0.25})`;
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();

    // Hazard corners
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-26, -20, 7, 4);
    ctx.fillRect(19, -20, 7, 4);
    ctx.fillRect(-26, 16, 7, 4);
    ctx.fillRect(19, 16, 7, 4);

    // South Blast Door
    ctx.fillStyle = '#020617';
    ctx.fillRect(-11, 15, 22, 9);
    ctx.fillStyle = '#a3e635';
    ctx.fillRect(-13, 15, 3, 9);
    ctx.fillRect(10, 15, 3, 9);
    ctx.font = '700 8px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#bef264';
    ctx.fillText('PUERTA', 0, 23);

    ctx.font = '700 9px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#bef264';
    ctx.fillText('☢ BÚNKER NUCLEAR', 0, -28);
  } else if (st.kind === 'settlement') {
    const bannerCol = SETTLEMENT_BANNER_COLORS[st.styleBanner || 'dorado'] || '#fbbf24';
    const tier = Math.max(1, Math.min(3, st.level || 1));
    const titlePrefix = tier === 1 ? 'Pueblo' : tier === 2 ? 'Reino' : 'Imperio';
    const labelText = `${titlePrefix}: ${st.customName || 'Nueva Costa'}`;

    if (tier === 1) {
      // Nv.1 PUEBLO: Cottages + central hearth plaza + banner
      ctx.strokeStyle = `${bannerCol}66`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const huts = [
        [-22, -14],
        [10, -16],
        [-20, 10],
        [12, 12],
      ];
      for (const [hx, hy] of huts) {
        fillTexturedBox(ctx, hx - 9, hy - 7, 18, 14, '#78350f', 'struct_wood', quality, 3, '#fde68a', 1.4);
      }
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (tier === 2) {
      // Nv.2 REINO: Stone walls, corner towers, courtyard & royal banner
      ctx.strokeStyle = `${bannerCol}88`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.stroke();

      fillTexturedBox(ctx, -36, -30, 72, 60, '#334155', 'struct_stone', quality, 6, bannerCol, 2.4);

      fillTexturedBox(ctx, -26, -20, 52, 40, '#475569', 'struct_stone', quality, 2, undefined, 1, false);
      // Corner watchtowers
      for (const [tx, ty] of [
        [-36, -30],
        [24, -30],
        [-36, 18],
        [24, 18],
      ]) {
        fillTexturedBox(ctx, tx, ty, 12, 12, '#1e293b', 'struct_tech', quality, 2, bannerCol, 1.4, false);
      }
      // Keep roof
      fillTexturedBox(ctx, -12, -10, 24, 20, bannerCol, 'struct_shingle_roof', quality, 4, '#f8fafc', 1.2, false);
    } else {
      // Nv.3 IMPERIO: Monumental gilded citadel, spires, dual banners & aura
      const auraR = 92 + Math.sin(time * 2.5) * 3;
      if (quality === 'alto') {
        drawCachedRadialGlow(ctx, 0, 0, auraR, 0.2, getSimpleColorGlowStops(`${bannerCol}33`, 'rgba(0,0,0,0)'));
      } else {
        ctx.fillStyle = `${bannerCol}22`;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      fillTexturedBox(ctx, -48, -38, 96, 76, '#1e293b', 'struct_stone', quality, 10, '#fde047', 3);

      // Inner palace wings
      fillTexturedBox(ctx, -32, -24, 64, 48, '#0f172a', 'struct_tech', quality, 6, bannerCol, 2, false);

      // Twin side domes + central imperial dome
      ctx.fillStyle = bannerCol;
      ctx.beginPath();
      ctx.arc(-20, 0, 9, 0, Math.PI * 2);
      ctx.arc(20, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();

      // Imperial flagpole
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, -46);
      ctx.stroke();
      ctx.fillStyle = bannerCol;
      ctx.beginPath();
      ctx.moveTo(0, -46);
      ctx.lineTo(24, -38 + Math.sin(time * 5) * 2.5);
      ctx.lineTo(0, -30);
      ctx.closePath();
      ctx.fill();
    }

    // South Entrance Archway on Settlement (Pueblo / Reino / Imperio)
    const doorY = tier >= 3 ? 32 : tier === 2 ? 24 : 20;
    ctx.fillStyle = '#071522';
    ctx.fillRect(-12, doorY, 24, 10);
    ctx.fillStyle = bannerCol;
    ctx.fillRect(-14, doorY, 3, 10);
    ctx.fillRect(11, doorY, 3, 10);
    ctx.font = '700 8px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.fillText('PUERTA', 0, doorY + 8);

    ctx.font = '700 10px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fef08a';
    ctx.fillText(labelText, 0, tier === 3 ? -52 : tier === 2 ? -38 : -32);
  } else if (st.kind === 'turret') {
    const aimTarget = !isFriendly && playerPos ? playerPos : enemies[0];
    const ang = aimTarget ? Math.atan2(aimTarget.y - st.y, aimTarget.x - st.x) : time;
    ctx.fillStyle = isFriendly ? '#1e293b' : '#3b0a18';
    ctx.strokeStyle = isFriendly ? '#64748b' : '#fb7185';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    applyCachedPattern(ctx, 'struct_tech', quality, 1);
    ctx.stroke();
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = isFriendly ? '#fbbf24' : '#f43f5e';
    ctx.fillRect(0, -3, 18, 6);
    ctx.restore();
    if (!isFriendly) {
      ctx.font = '700 8.5px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fda4af';
      ctx.fillText(st.customName || '🏴‍☠️ TORRETA', 0, -20);
    }
  } else if (st.kind === 'wall') {
    fillTexturedBox(ctx, -22, -13, 44, 26, '#334155', 'struct_stone', quality, 4, '#94a3b8', 2.4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-18, -10, 10, 6);
    ctx.fillRect(-4, -10, 8, 6);
    ctx.fillRect(8, -10, 10, 6);
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`MURO Nv.${st.level}`, 0, -18);
  } else if (st.kind === 'house') {
    fillTexturedBox(ctx, -16, -13, 32, 26, '#78350f', 'struct_wood', quality, 4, '#fde68a', 1.8);
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.moveTo(-19, -11);
    ctx.lineTo(0, -23);
    ctx.lineTo(19, -11);
    ctx.closePath();
    ctx.fill();
    applyCachedPattern(ctx, 'struct_shingle_roof', quality, 1);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.fillText('CASA', 0, -26);
  } else if (st.kind === 'mill') {
    ctx.fillStyle = '#57534e';
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    applyCachedPattern(ctx, 'struct_stone', quality, 1);
    ctx.stroke();
    ctx.save();
    ctx.rotate(time * 2.1);
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(22, 0);
    ctx.moveTo(0, -22);
    ctx.lineTo(0, 22);
    ctx.stroke();
    ctx.restore();
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.fillText('MOLINO', 0, -24);
  } else if (st.kind === 'barracks') {
    fillTexturedBox(ctx, -22, -18, 44, 36, '#450a0a', 'struct_stone', quality, 5, '#fb7185', 2.2);
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(-14, -10, 28, 8);
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fda4af';
    ctx.fillText('CUARTEL MILITAR', 0, -23);
  } else if (st.kind === 'blacksmith') {
    fillTexturedBox(ctx, -19, -15, 38, 30, '#27272a', 'struct_tech', quality, 5, '#f97316', 2.2);
    ctx.fillStyle = `rgba(251, 146, 60, ${0.65 + Math.sin(time * 7) * 0.25})`;
    ctx.beginPath();
    ctx.arc(-6, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(4, -5, 10, 10);
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fdba74';
    ctx.fillText('HERRERÍA', 0, -20);
  } else if (st.kind === 'watchtower') {
    ctx.save();
    ctx.rotate(time * 1.1);
    if (quality === 'bajo') {
      ctx.fillStyle = isFriendly ? 'rgba(56, 189, 248, 0.14)' : 'rgba(244, 63, 94, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(55, -16);
      ctx.lineTo(55, 16);
      ctx.closePath();
      ctx.fill();
    } else {
      drawCachedBeamCone(
        ctx,
        55,
        16,
        isFriendly ? 'rgba(56, 189, 248, 0.28)' : 'rgba(244, 63, 94, 0.28)',
        isFriendly ? 'rgba(56, 189, 248, 0)' : 'rgba(244, 63, 94, 0)',
      );
    }
    ctx.restore();
    ctx.fillStyle = isFriendly ? '#1e293b' : '#3b0a18';
    ctx.strokeStyle = isFriendly ? '#38bdf8' : '#fb7185';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    applyCachedPattern(ctx, 'struct_tech', quality, 1);
    ctx.stroke();
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isFriendly ? '#7dd3fc' : '#fda4af';
    ctx.fillText(isFriendly ? 'ATALAYA' : st.customName || '🏴‍☠️ ATALAYA RIVAL', 0, -22);
  } else if (st.kind === 'market') {
    fillTexturedBox(ctx, -22, -16, 44, 32, '#92400e', 'struct_wood', quality, 5, '#fbbf24', 2);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-18, -12, 12, 10);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-6, -12, 12, 10);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(6, -12, 12, 10);
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.fillText('MERCADO', 0, -21);
  } else if (st.kind === 'patrol_dock') {
    fillTexturedBox(ctx, -24, -14, 48, 28, '#78350f', 'struct_wood', quality, 4, '#38bdf8', 2);
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(-14, -6, 28, 12);
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText('ASTILLERO PATRULLA', 0, -20);
  } else if (st.kind === 'radio_antenna') {
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    applyCachedPattern(ctx, 'struct_tech', quality, 1);
    ctx.stroke();
    const rPulse = 16 + ((time * 24) % 24);
    ctx.strokeStyle = `rgba(34, 211, 238, ${Math.max(0, 1 - rPulse / 40)})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, rPulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#67e8f9';
    ctx.fillText('ANTENA RADIO', 0, -20);
  } else if (st.kind === 'distillery') {
    fillTexturedBox(ctx, -18, -14, 36, 28, '#451a03', 'struct_wood', quality, 5, '#f59e0b', 2);
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(-6, 0, 6, 0, Math.PI * 2);
    ctx.arc(7, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fcd34d';
    ctx.fillText('DESTILERÍA', 0, -20);
  } else if (st.kind === 'nuclear_lab') {
    fillTexturedBox(ctx, -24, -19, 48, 38, '#0f172a', 'struct_tech', quality, 8, '#38bdf8', 2.4);
    ctx.fillStyle = `rgba(34, 211, 238, ${0.5 + Math.sin(time * 5) * 0.25})`;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#67e8f9';
    ctx.fillText('⚛ LAB. NUCLEAR', 0, -24);
  } else if (st.kind === 'nuclear_reactor') {
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#a3e635';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    applyCachedPattern(ctx, 'struct_tech', quality, 0.9);
    ctx.stroke();
    ctx.fillStyle = `rgba(163, 230, 53, ${0.65 + Math.sin(time * 7) * 0.3})`;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 8.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#bef264';
    ctx.fillText('☢ REACTOR NUCLEAR', 0, -28);
  } else if (st.kind === 'forge_gate') {
    drawStarterForgeBarge(ctx, 0, 0, time, st.customName || '⚒ PORTÓN FORJA DEL ALBA', quality);
  } else if (st.kind === 'campfire') {
    drawCampfireVisual(ctx, time, quality, '🔥 FOGATA');
  } else {
    fillTexturedBox(ctx, -14, -14, 28, 28, '#0f172a', 'struct_tech', quality, 4, '#38bdf8', 2);
    ctx.save();
    ctx.rotate(time * 2.4);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(9, 0);
    ctx.moveTo(0, -9);
    ctx.lineTo(0, 9);
    ctx.stroke();
    ctx.restore();
  }

  // Structure HP Bar if damaged or hostile
  if (
    typeof st.hp === 'number' &&
    typeof st.maxHp === 'number' &&
    st.maxHp > 0 &&
    (st.hp < st.maxHp || !isFriendly)
  ) {
    const pct = Math.max(0, Math.min(1, st.hp / st.maxHp));
    ctx.fillStyle = 'rgba(4, 14, 23, 0.88)';
    ctx.fillRect(-20, 22, 40, 5);
    ctx.fillStyle = !isFriendly ? '#fb7185' : pct > 0.4 ? '#34d399' : '#fb7185';
    ctx.fillRect(-19, 23, 38 * pct, 3);
  }

  ctx.restore();
}

function drawCompoundWall(
  ctx: CanvasRenderingContext2D,
  wall: CompoundWallSegment,
  islandsById: Map<string, IslandEntity>,
  state: PersistentState,
  time: number,
  quality: GraphicsQualityMode = 'medio'
): void {
  const isl = islandsById.get(wall.islandId);
  const k = wall.kind === 'village' && isl?.kingdomId
    ? state.kingdoms.find((kg) => kg.id === isl.kingdomId)
    : undefined;
  const isPermissiveVillage =
    wall.kind === 'village' &&
    isl?.villagerPersonality !== 'hostile' &&
    !k?.atWar &&
    (k?.relation ?? 0) > -25;

  ctx.save();
  ctx.translate(wall.x, wall.y);
  ctx.rotate(wall.angle);

  if (wall.isGate && isPermissiveVillage) {
    // Open welcoming wooden/stone gate archway
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.fillRect(-wall.width / 2, -wall.height / 2, 8, wall.height);
    ctx.fillRect(wall.width / 2 - 8, -wall.height / 2, 8, wall.height);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(-wall.width / 2 + 8, 0);
    ctx.lineTo(wall.width / 2 - 8, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.rotate(-wall.angle);
    ctx.font = '700 9px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6ee7b7';
    ctx.fillText('PUERTA ABIERTA', 0, -14);
  } else {
    // Solid heavily fortified wall or locked gate
    const isPirate = wall.kind === 'pirate_camp';
    const isMarinaWall = wall.kind === 'marine_hq';
    const wallFill = wall.isGate
      ? '#1f2937'
      : isPirate
        ? '#450a0a'
        : isMarinaWall
          ? '#0f2942'
          : '#475569';
    const wallStroke = wall.isGate
      ? '#fbbf24'
      : isPirate
        ? '#f43f5e'
        : isMarinaWall
          ? '#60a5fa'
          : isPermissiveVillage
            ? '#94a3b8'
            : '#fb7185';
    fillTexturedBox(
      ctx,
      -wall.width / 2,
      -wall.height / 2,
      wall.width,
      wall.height,
      wallFill,
      wall.isGate ? 'struct_tech' : 'struct_stone',
      quality,
      3,
      wallStroke,
      2.2,
      false
    );

    // Battlement studs / spikes
    ctx.fillStyle = wall.isGate ? '#fbbf24' : '#cbd5e1';
    for (let sx = -wall.width / 2 + 5; sx <= wall.width / 2 - 5; sx += 9) {
      ctx.fillRect(sx - 1.5, -wall.height / 2 - 1.5, 3, 3);
    }

    if (wall.hp < wall.maxHp) {
      ctx.rotate(-wall.angle);
      const pct = Math.max(0, wall.hp / wall.maxHp);
      ctx.fillStyle = 'rgba(4, 14, 23, 0.9)';
      ctx.fillRect(-18, -15, 36, 5);
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(-17, -14, 34 * pct, 3);
    } else if (wall.isGate && !isPermissiveVillage) {
      ctx.rotate(-wall.angle);
      const pulse = 0.75 + 0.25 * Math.sin(time * 4);
      ctx.font = '700 8.5px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(253, 164, 175, ${pulse})`;
      ctx.fillText('⚔ MURO SELLADO (ROMPER)', 0, -14);
    }
  }
  ctx.restore();
}

function drawStarterForgeBarge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  label = '⚒ PORTÓN FORJA DEL ALBA',
  quality: GraphicsQualityMode = 'medio'
): void {
  ctx.save();
  ctx.translate(x, y);
  // Stone foundation pillars & archway on island ground
  fillTexturedBox(ctx, -36, -24, 18, 42, '#1e293b', 'struct_stone', quality, 4, '#fb923c', 2.4);
  fillTexturedBox(ctx, 18, -24, 18, 42, '#1e293b', 'struct_stone', quality, 4, '#fb923c', 2.4);

  // Top lintel arch
  fillTexturedBox(ctx, -40, -32, 80, 14, '#334155', 'struct_tech', quality, 5, '#f59e0b', 2.2);

  // Glowing dawnforge rune threshold inside gate
  const glow = 0.55 + Math.sin(time * 5) * 0.25;
  ctx.fillStyle = `rgba(251, 146, 60, ${glow * 0.45})`;
  ctx.fillRect(-18, -18, 36, 36);
  ctx.strokeStyle = `rgba(56, 248, 226, ${glow})`;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-14, -14, 28, 28);

  // Side anvil glow
  ctx.fillStyle = `rgba(251, 146, 60, ${glow})`;
  ctx.beginPath();
  ctx.arc(-27, -2, 5, 0, Math.PI * 2);
  ctx.arc(27, -2, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '800 9px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde68a';
  ctx.fillText(label, 0, -39);
  ctx.restore();
}

function drawWorldNpc(
  ctx: CanvasRenderingContext2D,
  npc: WorldNpcEntity,
  time: number,
  isNearby: boolean
): void {
  ctx.save();
  if (isNearby) {
    const r = 24 + Math.sin(time * 6) * 3;
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(npc.x, npc.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawAnimatedNpc(ctx, {
    x: npc.x,
    y: npc.y,
    angle: Math.PI * 0.5 + Math.sin(time * 0.8) * 0.25,
    time,
    animState: 'interacting',
    interactMood: npc.role === 'armero' || npc.role === 'forjador' ? 'repair' : 'trade',
    mood: 'equilibrio',
    scale: 0.84,
    coatColor: npc.color,
    trimColor: '#fde68a',
    hatStyle: npc.role === 'forjador' ? 'hood' : npc.role === 'cartografo' ? 'tricorn' : 'cap',
    hatColor: npc.hatColor,
    prop: npc.role === 'armero' || npc.role === 'forjador' ? 'wrench' : 'crate',
    label: `${npc.name} (${WORLD_NPC_BADGES[npc.role]})`,
    labelColor: isNearby ? '#fde047' : '#e0f2fe',
    phaseOffset: npc.x * 0.01,
  });
  if (isNearby) {
    ctx.font = '800 9.5px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.fillText('[G] / Tocar · Hablar y Forjar', npc.x, npc.y + 26);
  }
  ctx.restore();
}

function drawIslandUnit(
  ctx: CanvasRenderingContext2D,
  unit: IslandUnit,
  time: number
): void {
  ctx.save();
  ctx.translate(unit.x, unit.y);
  const ang = Math.atan2(unit.vy, unit.vx) || 0;
  if (unit.kind === 'patrol_ship') {
    ctx.rotate(ang);
    ctx.fillStyle = '#0c4a6e';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.quadraticCurveTo(0, 10, -14, 7);
    ctx.lineTo(-14, -7);
    ctx.quadraticCurveTo(0, -10, 16, 0);
    ctx.fill();
    ctx.stroke();
  } else {
    const isGuard = unit.kind === 'guard';
    const isFarmer = unit.kind === 'farmer';
    drawAnimatedNpc(ctx, {
      x: 0,
      y: 0,
      angle: ang,
      time,
      animState: unit.vx * unit.vx + unit.vy * unit.vy > 36 ? 'walking' : 'idle',
      scale: 0.66,
      coatColor: isGuard ? '#dc2626' : isFarmer ? '#10b981' : '#0284c7',
      trimColor: isGuard ? '#fde047' : isFarmer ? '#d1fae5' : '#bae6fd',
      hatStyle: isGuard ? 'cap' : 'straw',
      hatColor: isGuard ? '#7f1d1d' : isFarmer ? '#fde68a' : '#eab308',
      prop: isGuard ? 'sword' : isFarmer ? 'hoe' : 'crate',
      label: unit.role,
      labelColor: isGuard ? '#fecaca' : isFarmer ? '#6ee7b7' : '#bae6fd',
    });
  }
  ctx.restore();
}

function drawMissionEventScene(
  ctx: CanvasRenderingContext2D,
  mx: number,
  my: number,
  eventKind: string,
  time: number
): void {
  const pulse = 32 + Math.sin(time * 4.5) * 7;
  const colorMap: Record<string, { ring: string; core: string; label: string }> = {
    convoy_buoy: { ring: '#22d3ee', core: '#fbbf24', label: '📡 EVENTO: BOYA CONVOY' },
    pirate_blockade: { ring: '#f43f5e', core: '#fb7185', label: '☠ EVENTO: BLOQUEO PIRATA' },
    zombie_nest: { ring: '#84cc16', core: '#a3e635', label: '☣ EVENTO: NIDO ZOMBI' },
    hacker_relay: { ring: '#22d3ee', core: '#a78bfa', label: '⚡ EVENTO: NODO HACKER' },
    siege_village: { ring: '#f59e0b', core: '#fde047', label: '🛡 EVENTO: ASEDIO EN CURSO' },
    leviathan_lair: { ring: '#0ea5e9', core: '#67e8f9', label: '🐉 EVENTO: GUARIDA ABISAL' },
    wreck_field: { ring: '#fb923c', core: '#fed7aa', label: '⚓ EVENTO: PECIOS Y CARGA' },
  };
  const meta = colorMap[eventKind] || colorMap.convoy_buoy;

  ctx.save();
  ctx.translate(mx, my);
  ctx.strokeStyle = meta.ring;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Event-specific floating debris / relay / buoys around marker
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + time * 0.45;
    const rx = Math.cos(a) * 24;
    const ry = Math.sin(a) * 24;
    ctx.fillStyle = eventKind === 'zombie_nest' ? '#365314' : '#451a03';
    ctx.strokeStyle = meta.core;
    ctx.lineWidth = 1.4;
    ctx.fillRect(rx - 5, ry - 4, 10, 8);
    ctx.strokeRect(rx - 5, ry - 4, 10, 8);
  }

  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = meta.core;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = Math.sin(time * 6) > 0 ? meta.ring : meta.core;
  ctx.beginPath();
  ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '800 10px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = meta.core;
  ctx.fillText(meta.label, 0, -20);
  ctx.restore();
}

function drawParkedPirateBoat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  isBoss: boolean,
  time: number,
  quality: GraphicsQualityMode = 'medio'
): void {
  drawStyledParkedPirateBoat(ctx, x, y, angle, isBoss, time, quality);
}

function drawRescueBoat(
  ctx: CanvasRenderingContext2D,
  boat: RescueBoatEntity,
  time: number
): void {
  ctx.save();
  ctx.translate(boat.x, boat.y + Math.sin(time * 4) * 2.2);

  // Water wake behind boat
  ctx.save();
  ctx.rotate(boat.angle);
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-24, -4);
  ctx.lineTo(-42 - (Math.sin(time * 8) + 1) * 6, -12);
  ctx.moveTo(-24, 4);
  ctx.lineTo(-42 - (Math.sin(time * 8) + 1) * 6, 12);
  ctx.stroke();

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(2, 5, 27, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  // High-visibility Orange & White Rescue Lifeboat Hull
  ctx.fillStyle = '#ea580c';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.quadraticCurveTo(4, 18, -24, 13);
  ctx.lineTo(-24, -13);
  ctx.quadraticCurveTo(4, -18, 28, 0);
  ctx.fill();
  ctx.stroke();

  // Inner deck & orange lifebuoy ring on bow
  ctx.fillStyle = '#fed7aa';
  ctx.beginPath();
  ctx.ellipse(-2, 0, 17, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(15, 0, 4.5, 0, Math.PI * 2);
  ctx.stroke();

  // Rescued NPCs / Villagers sitting aboard
  const maxShown = Math.min(6, boat.passengers.length);
  for (let i = 0; i < maxShown; i++) {
    const p = boat.passengers[i];
    const px = -12 + (i % 3) * 8;
    const py = i < 3 ? -4.5 : 4.5;
    ctx.fillStyle = p.color || '#38bdf8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, py, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (p.hatColor) {
      ctx.fillStyle = p.hatColor;
      ctx.beginPath();
      ctx.arc(px, py - 1.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Label above rescue lifeboat
  ctx.font = '800 10px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(6, 21, 34, 0.86)';
  ctx.fillRect(-76, -34, 152, 16);
  ctx.fillStyle = '#fdba74';
  ctx.fillText(`🛟 Salvavidas (${boat.passengers.length}) → ${boat.targetIslandName}`, 0, -22);
  ctx.restore();
}

function drawCheckpointBeacon(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
  ctx.save();
  ctx.translate(x, y);
  const pulse = 14 + Math.sin(time * 4) * 3;
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(0, -28, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 9px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fef08a';
  ctx.fillText('PUNTO GUARDADO', 0, -37);
  ctx.restore();
}

function drawTopDownRaft(
  ctx: CanvasRenderingContext2D,
  raft: RaftEntity,
  state: PersistentState,
  enemies: EnemyEntity[],
  time: number,
  quality: GraphicsQualityMode = 'medio'
): void {
  drawRedesignedPlayerVessel(ctx, raft, state, enemies, time, quality, frameLowOverhead);
}

function drawFarmPlot(
  ctx: CanvasRenderingContext2D,
  plot: FarmPlot,
  wx: number,
  wy: number,
  time: number
): void {
  ctx.save();
  ctx.translate(wx, wy);
  ctx.fillStyle = '#451a03';
  ctx.strokeStyle = plot.watered ? '#38bdf8' : '#92400e';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-13, -10, 26, 20, 3);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-9, -4);
  ctx.lineTo(9, -4);
  ctx.moveTo(-9, 3);
  ctx.lineTo(9, 3);
  ctx.stroke();

  if (plot.crop) {
    const def = CROP_BY_ID.get(plot.crop);
    const col = def?.color || '#22c55e';
    const pct = Math.max(0.25, Math.min(1, plot.growth / 100));
    const sway = Math.sin(time * 3 + wx) * 1.4;
    for (let i = -1; i <= 1; i++) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(i * 6 + sway * 0.4, -2, 3.8 * pct + 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (plot.growth >= 95) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-14, -11, 28, 22);
    }
  }
  ctx.restore();
}

function drawCaptiveSprite(
  ctx: CanvasRenderingContext2D,
  cap: CaptiveAnimal,
  wx: number,
  wy: number,
  time: number
): void {
  ctx.save();
  ctx.translate(wx, wy + Math.sin(time * 4 + wx * 0.2) * 1.5);
  ctx.scale(1.22, 1.22);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(1, 3, 7.5, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const col =
    cap.kind === 'chicken'
      ? '#f8fafc'
      : cap.kind === 'pig'
        ? '#f9a8d4'
        : cap.kind === 'goat'
          ? '#e7e5e4'
          : '#57534e';
  ctx.fillStyle = col;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 8, 5.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (cap.kind === 'chicken') {
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(1, -5, 3.5, 3.5);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(6.5, -1.5, 3.5, 3);
  } else if (cap.kind === 'pig') {
    ctx.fillStyle = '#f472b6';
    ctx.fillRect(6.5, -2.5, 3.5, 5);
  } else if (cap.kind === 'goat') {
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, -3);
    ctx.lineTo(1, -7);
    ctx.moveTo(4, 3);
    ctx.lineTo(1, 7);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(6, -4.5, 3.5, 2);
    ctx.fillRect(6, 2.5, 3.5, 2);
  }
  ctx.restore();
}

function drawWoodenCorralFence(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  label: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  // Open-air sunlit straw bedding floor (NO roof!)
  ctx.fillStyle = 'rgba(217, 155, 38, 0.42)';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 4);
  ctx.fill();

  // Hay bale & water trough
  ctx.fillStyle = '#facc15';
  ctx.fillRect(-w / 2 + 5, -h / 2 + 5, 9, 7);
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(w / 2 - 14, -h / 2 + 5, 9, 5);

  // Open wooden fence rails around perimeter
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2.6;
  ctx.strokeRect(-w / 2, -h / 2, w, h);

  // Fence corner & mid posts
  ctx.fillStyle = '#fef3c7';
  const posts = [
    [-w / 2, -h / 2],
    [0, -h / 2],
    [w / 2, -h / 2],
    [-w / 2, h / 2],
    [0, h / 2],
    [w / 2, h / 2],
  ];
  for (const [px, py] of posts) {
    ctx.beginPath();
    ctx.arc(px, py, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.font = '700 8px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde68a';
  ctx.fillText(label, 0, h / 2 + 10);
  ctx.restore();
}

function drawRaftFarmAndPens(
  ctx: CanvasRenderingContext2D,
  raft: RaftEntity,
  state: PersistentState,
  islandsById: Map<string, IslandEntity>,
  time: number,
  viewCull?: { camX: number; camY: number; halfW: number; halfH: number }
): void {
  const halfSize = getRaftHalfSize(raft.level);
  const cos = Math.cos(raft.angle);
  const sin = Math.sin(raft.angle);
  const raftLimit = getRaftCorralLimit(raft.level);

  // Portside Garden Deck (clean grid in port open deck)
  let raftPlotIdx = 0;
  for (let i = 0; i < state.farmPlots.length; i++) {
    const plot = state.farmPlots[i];
    if (plot.location !== 'raft') continue;
    const lx = 4 + (raftPlotIdx % 2) * 28;
    const ly = -halfSize + 24 + Math.floor(raftPlotIdx / 2) * 22;
    const wx = raft.x + lx * cos - ly * sin;
    const wy = raft.y + lx * sin + ly * cos;
    drawFarmPlot(ctx, plot, wx, wy, time);
    raftPlotIdx++;
  }

  // Open-air Starboard Corral on the Raft (completely uncovered, no roof, clear view of animals!)
  const penW = 52 + Math.min(24, (raft.level - 1) * 5);
  const penH = 40 + Math.min(18, (raft.level - 1) * 4);
  const penLx = 4;
  const penLy = halfSize * 0.44;
  const penX = raft.x + penLx * cos - penLy * sin;
  const penY = raft.y + penLx * sin + penLy * cos;

  let raftAnimalCount = 0;
  let byIsland: Map<string, CaptiveAnimal[]> | null = null;
  for (let i = 0; i < state.captiveAnimals.length; i++) {
    const a = state.captiveAnimals[i];
    if (a.location === 'raft') {
      raftAnimalCount++;
    } else if (a.location === 'island' && a.islandId) {
      if (!byIsland) byIsland = new Map<string, CaptiveAnimal[]>();
      let list = byIsland.get(a.islandId);
      if (!list) {
        list = [];
        byIsland.set(a.islandId, list);
      }
      list.push(a);
    }
  }

  drawWoodenCorralFence(
    ctx,
    penX,
    penY,
    penW,
    penH,
    `Corral ${raftAnimalCount}/${raftLimit}`
  );

  // Captive animals roam visibly inside the open-air raft corral!
  if (raftAnimalCount > 0) {
    let drawn = 0;
    for (let i = 0; i < state.captiveAnimals.length && drawn < raftLimit; i++) {
      const cap = state.captiveAnimals[i];
      if (cap.location !== 'raft') continue;
      const roamX = Math.sin(time * 1.15 + drawn * 2.1) * (penW * 0.28);
      const roamY = Math.cos(time * 0.95 + drawn * 2.4) * (penH * 0.24);
      drawCaptiveSprite(ctx, cap, penX + roamX, penY + roamY, time);
      drawn++;
    }
  }

  // Island Corrals ALWAYS anchored to their actual Island (viewport culled)
  const structureAnchorByIsland = new Map<string, IslandStructure>();
  for (let i = 0; i < state.islandStructures.length; i++) {
    const st = state.islandStructures[i];
    if (!structureAnchorByIsland.has(st.islandId)) {
      structureAnchorByIsland.set(st.islandId, st);
    }
    if (st.kind === 'hq' || st.kind === 'shelter') {
      if (!byIsland) byIsland = new Map<string, CaptiveAnimal[]>();
      if (!byIsland.has(st.islandId)) byIsland.set(st.islandId, []);
    }
  }
  if (byIsland) {
    for (const [islId, list] of byIsland.entries()) {
      const isl = islandsById.get(islId);
      const st = structureAnchorByIsland.get(islId);
      if (!isl && !st) continue;
      const baseX = st ? st.x + 56 : isl!.x + 54;
      const baseY = st ? st.y + 34 : isl!.y + 42;
      if (
        viewCull &&
        (Math.abs(baseX - viewCull.camX) > viewCull.halfW + 90 ||
          Math.abs(baseY - viewCull.camY) > viewCull.halfH + 90)
      ) {
        continue;
      }
      const capLimit = getIslandCorralLimit(state, islId);
      drawWoodenCorralFence(ctx, baseX, baseY, 76, 56, `Corral Isla ${list.length}/${capLimit}`);
      const drawCount = Math.min(capLimit, list.length);
      for (let idx = 0; idx < drawCount; idx++) {
        const roamX = Math.sin(time * 1.0 + idx * 1.7) * 24;
        const roamY = Math.cos(time * 0.85 + idx * 2.1) * 16;
        drawCaptiveSprite(ctx, list[idx], baseX + roamX, baseY + roamY, time);
      }
    }
  }
}

export interface AnimatedNpcOptions {
  x: number;
  y: number;
  angle: number;
  time: number;
  animState: NpcAnimState;
  scale?: number;
  coatColor: string;
  trimColor?: string;
  skinColor?: string;
  hatStyle?: 'tricorn' | 'bandana' | 'straw' | 'cap' | 'hood' | 'none';
  hatColor?: string;
  prop?: 'wrench' | 'spyglass' | 'crate' | 'lantern' | 'cannon_ram' | 'sword' | 'scroll' | 'fish' | 'hoe' | 'violin' | 'none';
  label?: string;
  labelColor?: string;
  phaseOffset?: number;
  interactMood?: 'trade' | 'repair' | 'chat' | 'cheer';
  mood?: NpcAttitudeMood;
  aiSpeaking?: boolean;
  aiThinking?: boolean;
  activityHint?: string;
  isSkeleton?: boolean;
}

function getNpcMoodVisualProfile(mood: NpcAttitudeMood = 'equilibrio'): {
  cadenceMult: number;
  postureTilt: number;
  auraColor: string | null;
  eyeColor: string;
  browSlope: number;
  badgeText?: string;
  badgeColor?: string;
} {
  switch (mood) {
    case 'felicidad':
      return {
        cadenceMult: 1.18,
        postureTilt: 0.04,
        auraColor: 'rgba(52, 211, 153, 0.24)',
        eyeColor: '#0f172a',
        browSlope: -0.22,
        badgeColor: '#34d399',
      };
    case 'orgullo':
      return {
        cadenceMult: 1.08,
        postureTilt: 0.08,
        auraColor: 'rgba(251, 191, 36, 0.26)',
        eyeColor: '#0f172a',
        browSlope: -0.1,
        badgeColor: '#fbbf24',
      };
    case 'soberbia':
      return {
        cadenceMult: 0.96,
        postureTilt: 0.11,
        auraColor: 'rgba(249, 115, 22, 0.28)',
        eyeColor: '#1e1b4b',
        browSlope: 0.25,
        badgeColor: '#fb923c',
      };
    case 'enojo':
      return {
        cadenceMult: 1.24,
        postureTilt: 0.06,
        auraColor: 'rgba(244, 63, 94, 0.34)',
        eyeColor: '#450a0a',
        browSlope: 0.42,
        badgeText: '💢',
        badgeColor: '#fb7185',
      };
    case 'tristeza':
      return {
        cadenceMult: 0.72,
        postureTilt: -0.09,
        auraColor: 'rgba(96, 165, 250, 0.22)',
        eyeColor: '#1e293b',
        browSlope: -0.35,
        badgeText: '💧',
        badgeColor: '#93c5fd',
      };
    case 'cansancio':
      return {
        cadenceMult: 0.68,
        postureTilt: -0.12,
        auraColor: 'rgba(148, 163, 184, 0.20)',
        eyeColor: '#334155',
        browSlope: -0.18,
        badgeText: 'zZ',
        badgeColor: '#cbd5e1',
      };
    case 'lokito':
      return {
        cadenceMult: 1.42,
        postureTilt: 0.05,
        auraColor: 'rgba(192, 132, 252, 0.36)',
        eyeColor: '#581c87',
        browSlope: 0.35,
        badgeText: '⚡',
        badgeColor: '#e879f9',
      };
    default:
      return {
        cadenceMult: 1.0,
        postureTilt: 0,
        auraColor: null,
        eyeColor: '#0f172a',
        browSlope: 0,
      };
  }
}

/**
 * Renderiza el estado animado completo de un NPC (caminando, nadando, interactuando o en reposo),
 * integrando su personalidad emocional y los pulsos visuales del sistema de diálogos con IA.
 */
export function renderNpcAnimationState(ctx: CanvasRenderingContext2D, opts: AnimatedNpcOptions): void {
  const {
    x,
    y,
    angle,
    time,
    animState,
    scale = 0.78,
    coatColor,
    trimColor = '#fbbf24',
    skinColor = '#fde68a',
    hatStyle = 'bandana',
    hatColor = '#1e293b',
    prop = 'none',
    label,
    labelColor = '#f8fafc',
    phaseOffset = 0,
    interactMood = 'chat',
    mood = 'equilibrio',
    aiSpeaking = false,
    aiThinking = false,
    activityHint,
    isSkeleton = false,
  } = opts;

  const moodProfile = getNpcMoodVisualProfile(mood);
  const t = time * moodProfile.cadenceMult + phaseOffset;
  const isWalking = animState === 'walking';
  const isSwimming = animState === 'swimming';
  const isInteracting = animState === 'interacting';

  const walkCycle = t * 9.6;
  const swimCycle = t * 6.8;
  const interactCycle = t * (aiSpeaking ? 6.4 : 5.0);

  const lokitoJitterX = mood === 'lokito' ? Math.sin(time * 18 + phaseOffset) * 1.1 : 0;
  const lokitoJitterY = mood === 'lokito' ? Math.cos(time * 15 + phaseOffset) * 0.9 : 0;

  const stride = isWalking
    ? Math.sin(walkCycle) * (mood === 'cansancio' || mood === 'tristeza' ? 3.2 : 4.6)
    : isSwimming
      ? Math.sin(swimCycle * 1.4) * 2.4
      : 0;
  const bounce = isWalking
    ? Math.abs(Math.sin(walkCycle)) * (mood === 'felicidad' ? 1.8 : 1.15)
    : isSwimming
      ? Math.sin(t * 3.8) * 1.25
      : isInteracting && aiSpeaking
        ? Math.abs(Math.sin(interactCycle * 0.8)) * 0.9
        : 0;
  const swayAngle = isWalking
    ? Math.sin(walkCycle) * (mood === 'lokito' ? 0.16 : 0.085)
    : isInteracting
      ? Math.sin(interactCycle) * (aiSpeaking ? 0.14 : 0.1)
      : isSwimming
        ? Math.sin(swimCycle) * 0.16
        : Math.sin(t * 2) * 0.03;

  ctx.save();
  ctx.translate(x + lokitoJitterX, y - bounce + lokitoJitterY);
  ctx.scale(scale, scale);

  // Subtle Emotional Personality Aura & AI Dialogue Halo
  if (moodProfile.auraColor && !frameLowOverhead) {
    const auraR = 14 + Math.sin(time * 3.5 + phaseOffset) * 1.8;
    drawCachedRadialGlow(ctx, 0, 0, auraR, 0.2, getSimpleColorGlowStops(moodProfile.auraColor));
  }

  if (aiSpeaking || aiThinking) {
    const pulseR = 15 + ((time * 16) % 10);
    const pulseAlpha = Math.max(0.12, 0.72 - ((time * 16) % 10) * 0.06);
    ctx.strokeStyle = aiThinking
      ? `rgba(251, 191, 36, ${pulseAlpha})`
      : `rgba(34, 211, 238, ${pulseAlpha})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = aiThinking ? 'rgba(251, 191, 36, 0.48)' : 'rgba(52, 211, 153, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, 14.5, time * 1.6, time * 1.6 + Math.PI * 1.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Ground shadow & walking deck scuffs vs Water immersion ripples
  if (isSwimming) {
    const r1 = 12 + ((t * 10) % 9);
    const a1 = Math.max(0.08, 0.56 - ((t * 10) % 9) * 0.05);
    ctx.strokeStyle = `rgba(186, 230, 253, ${a1})`;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(0, 0, r1, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(125, 211, 252, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 10 + ((t * 10 + 4.5) % 8), 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(14, 165, 233, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 1, 13.5, 10.5, angle, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(2.5, 4.2, 10.5, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isWalking) {
      // Subtle walking footstep dust/foam trail behind the NPC
      const stepFade = Math.abs(Math.cos(walkCycle));
      ctx.fillStyle = `rgba(226, 232, 240, ${0.14 + stepFade * 0.16})`;
      ctx.beginPath();
      ctx.arc(-Math.cos(angle) * 10, -Math.sin(angle) * 10 + 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.save();
  ctx.rotate(angle + swayAngle);

  // Legs / Boots (flutter-kicking when swimming, striding when walking, grounded when interacting)
  if (isSwimming) {
    const kickL = Math.sin(swimCycle * 1.7) * 2.8;
    const kickR = -kickL;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
    ctx.beginPath();
    ctx.ellipse(-9.5 + kickL * 0.45, -3.8, 4.8, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(-9.5 + kickR * 0.45, 3.8, 4.8, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wake foam bubbles
    ctx.fillStyle = 'rgba(224, 242, 254, 0.78)';
    ctx.beginPath();
    ctx.arc(-14 - ((t * 9) % 6), -3 + kickL * 0.35, 1.9, 0, Math.PI * 2);
    ctx.arc(-16 - ((t * 7) % 6), 3 + kickR * 0.35, 1.6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const footShift = isInteracting ? Math.sin(interactCycle * 0.5) * 0.9 : stride;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(-2 + footShift, -5, 4.7, 2.6, 0, 0, Math.PI * 2);
    ctx.ellipse(-2 - footShift, 5, 4.7, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Arms & Expressive State Motion
  if (isSwimming) {
    const strokeL = Math.sin(swimCycle);
    const strokeR = Math.sin(swimCycle + Math.PI);
    const lx = 2.5 + strokeL * 7.5;
    const ly = -9 - Math.cos(swimCycle) * 2.7;
    const rx = 2.5 + strokeR * 7.5;
    const ry = 9 + Math.cos(swimCycle) * 2.7;

    ctx.strokeStyle = coatColor;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(lx, ly);
    ctx.moveTo(0, 7);
    ctx.lineTo(rx, ry);
    ctx.stroke();

    ctx.fillStyle = skinColor;
    ctx.beginPath();
    ctx.arc(lx, ly, 3, 0, Math.PI * 2);
    ctx.arc(rx, ry, 3, 0, Math.PI * 2);
    ctx.fill();

    // Splash foam arcs around active crawl hands
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(lx + 1, ly, 4.8, -0.75, 0.95);
    ctx.arc(rx + 1, ry, 4.8, -0.95, 0.75);
    ctx.stroke();
  } else {
    const gestureAmp = aiSpeaking ? 5.8 : 4.2;
    const armSwingL = isWalking
      ? -stride * 0.75
      : isInteracting
        ? Math.sin(interactCycle) * gestureAmp
        : Math.sin(t * 2) * 0.8;
    const armSwingR = isWalking
      ? stride * 0.75
      : isInteracting
        ? Math.cos(interactCycle) * gestureAmp + 3.2
        : -Math.sin(t * 2) * 0.8;

    ctx.strokeStyle = coatColor;
    ctx.lineWidth = 4.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(5 + armSwingL, -9.5);
    ctx.moveTo(0, 7.5);
    ctx.lineTo(5 + armSwingR, 9.5);
    ctx.stroke();

    ctx.fillStyle = isSkeleton ? '#f8fafc' : skinColor;
    ctx.beginPath();
    ctx.arc(5.5 + armSwingL, -9.5, 3.1, 0, Math.PI * 2);
    ctx.arc(5.5 + armSwingR, 9.5, 3.1, 0, Math.PI * 2);
    ctx.fill();

    // Props / Tools
    if (prop === 'wrench') {
      ctx.fillStyle = '#475569';
      ctx.fillRect(6 + armSwingR, 7.8, 9, 2.6);
      ctx.beginPath();
      ctx.arc(15 + armSwingR, 9.1, 4.2, 0.5, Math.PI * 2 - 0.5);
      ctx.fill();
      if (isInteracting && Math.sin(interactCycle * 2) > 0.35) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(18 + armSwingR, 5);
        ctx.lineTo(22 + armSwingR, 2);
        ctx.moveTo(19 + armSwingR, 11);
        ctx.lineTo(23 + armSwingR, 13);
        ctx.stroke();
      }
    } else if (prop === 'spyglass') {
      ctx.fillStyle = '#b45309';
      ctx.fillRect(6 + armSwingR, 7.5, 13, 3);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(16 + armSwingR, 7, 4, 4);
    } else if (prop === 'crate') {
      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.2;
      ctx.fillRect(6, -5.5, 9, 11);
      ctx.strokeRect(6, -5.5, 9, 11);
    } else if (prop === 'lantern') {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(9 + armSwingR, 10, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(253, 224, 71, 0.24)';
      ctx.beginPath();
      ctx.arc(9 + armSwingR, 10, 12, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop === 'cannon_ram') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(5 + armSwingR, 7, 15, 4);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(18 + armSwingR, 7, 3, 4);
    } else if (prop === 'sword') {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(6 + armSwingR, 7.5, 14, 2.8);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(6 + armSwingR, 6.2, 2.5, 5.4);
    } else if (prop === 'scroll') {
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(7 + armSwingR, 6.5, 7, 5);
    } else if (prop === 'fish') {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.ellipse(12 + armSwingR * 0.5, 6, 5.5, 2.6, 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop === 'hoe') {
      ctx.fillStyle = '#92400e';
      ctx.fillRect(4 + armSwingR, 7.5, 16, 2.2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(17 + armSwingR, 4, 2.5, 7);
    } else if (prop === 'violin') {
      // Violin tucked at shoulder + sweeping musical bow
      ctx.fillStyle = '#92400e';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(6.5, -8.5, 5.2, 3.2, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#451a03';
      ctx.fillRect(10.5, -10.5, 6, 1.8);
      const bowOsc = Math.sin(t * 9) * 3.5;
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(4 + armSwingR * 0.4, -2 + bowOsc);
      ctx.lineTo(14 + armSwingR * 0.4, -12 + bowOsc);
      ctx.stroke();
    }
  }

  // Torso / Coat with Trim Collar & Mood Posture Lean
  const leanX = (isInteracting ? 1.5 : 0) + moodProfile.postureTilt * 8;
  ctx.fillStyle = coatColor;
  ctx.strokeStyle = aiSpeaking ? '#22d3ee' : '#0f172a';
  ctx.lineWidth = aiSpeaking ? 2.1 : 1.8;
  ctx.beginPath();
  ctx.ellipse(leanX, 0, isSwimming ? 6.5 : 7.5, isSwimming ? 9 : 10.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (isSwimming) {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.35)';
    ctx.beginPath();
    ctx.ellipse(leanX - 1.5, 0, 5.5, 8.2, 0, Math.PI * 0.4, Math.PI * 1.6);
    ctx.fill();
  }

  // Coat trim / Sash
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(leanX + 1.5, 0, 6.4, -1.1, 1.1);
  ctx.stroke();

  if (isSkeleton) {
    // Bone ribcage stripes across dark coat
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1.3;
    for (let r = -4.5; r <= 4.5; r += 3) {
      ctx.beginPath();
      ctx.moveTo(leanX - 2.5, r);
      ctx.lineTo(leanX + 3.2, r);
      ctx.stroke();
    }
  }

  // Head turning subtly with personality & dialogue
  const headTurn = isInteracting
    ? Math.sin(interactCycle * 0.85) * (aiSpeaking ? 0.24 : 0.17)
    : mood === 'lokito'
      ? Math.sin(time * 9 + phaseOffset) * 0.2
      : 0;
  ctx.save();
  ctx.translate(leanX + 1.4, 0);
  ctx.rotate(headTurn);

  if (isSkeleton) {
    // Large dark afro behind ivory skull
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(-2.6, 0, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Ivory skull cranium + jaw
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(1.2, 0, 5.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hollow black eye sockets & toothy Yohohoho grin
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(3.5, -2.1, 1.35, 0, Math.PI * 2);
    ctx.arc(3.5, 2.1, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(4.8, -2.4, 1.7, 4.8);

    // Tilted aristocratic top hat with violet ribbon
    ctx.fillStyle = hatColor || '#1e1b4b';
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(-3.5, -1.5, 5.2, 4.2, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eyes & emotional brows
  const eyeR = mood === 'lokito' ? 1.25 : mood === 'cansancio' ? 0.72 : 0.92;
  ctx.fillStyle = moodProfile.eyeColor;
  ctx.beginPath();
  ctx.arc(3.4, -2, eyeR, 0, Math.PI * 2);
  ctx.arc(3.4, 2, mood === 'lokito' ? eyeR * 0.8 : eyeR, 0, Math.PI * 2);
  ctx.fill();

  if (mood !== 'equilibrio') {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(2.4, -3.4 - moodProfile.browSlope);
    ctx.lineTo(4.2, -1.2 + moodProfile.browSlope);
    ctx.moveTo(2.4, 3.4 + moodProfile.browSlope);
    ctx.lineTo(4.2, 1.2 - moodProfile.browSlope);
    ctx.stroke();
  }

  // Headwear / Hair
  if (hatStyle === 'tricorn') {
    ctx.fillStyle = hatColor;
    ctx.strokeStyle = trimColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-5, -7.5);
    ctx.lineTo(8, 0);
    ctx.lineTo(-5, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (hatStyle === 'straw') {
    ctx.fillStyle = hatColor;
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(-0.5, 0, 7.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.arc(-0.5, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (hatStyle === 'cap') {
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.arc(-0.5, 0, 5.6, Math.PI * 0.35, Math.PI * 1.65);
    ctx.fill();
    ctx.fillRect(1.5, -4, 4.5, 8);
  } else if (hatStyle === 'hood') {
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.arc(-1, 0, 6.4, Math.PI * 0.3, Math.PI * 1.7);
    ctx.fill();
  } else if (hatStyle === 'bandana') {
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.arc(-0.5, 0, 5.6, Math.PI * 0.45, Math.PI * 1.55);
    ctx.fill();
    const tailWag = Math.sin(t * 7) * 1.8;
    ctx.strokeStyle = hatColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-5.5, -1.5);
    ctx.lineTo(-9.5, -3 + tailWag);
    ctx.moveTo(-5.5, 1.5);
    ctx.lineTo(-9.5, 3 + tailWag);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(-1.2, 0, 4.8, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fill();
  }
  }

  ctx.restore();
  ctx.restore();

  // Floating state / personality / AI dialogue indicator
  const bobI = Math.sin(time * 4 + phaseOffset) * 1.5;
  if (aiSpeaking || aiThinking) {
    // AI sound wave badge connecting canvas animation with active AI dialogue
    ctx.save();
    ctx.fillStyle = aiThinking ? 'rgba(120, 53, 15, 0.92)' : 'rgba(8, 47, 73, 0.92)';
    ctx.strokeStyle = aiThinking ? '#fbbf24' : '#22d3ee';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(7, -21 + bobI, 21, 11, 5);
    ctx.fill();
    ctx.stroke();
    ctx.font = '800 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = aiThinking ? '#fde047' : '#67e8f9';
    ctx.fillText(aiThinking ? 'IA…' : 'IA💬', 17.5, -13 + bobI);
    ctx.restore();
  } else if (isInteracting) {
    if (interactMood === 'repair') {
      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 9px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚒', 10, -14 + bobI);
    } else if (interactMood === 'trade') {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(9, -12 + bobI, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (interactMood === 'cheer') {
      ctx.fillStyle = '#34d399';
      ctx.font = '800 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★', 9, -13 + bobI);
    } else {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
      for (let d = 0; d < 3; d++) {
        ctx.beginPath();
        ctx.arc(6 + d * 3.5, -13 + Math.sin(t * 5 + d) * 1.2, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (moodProfile.badgeText) {
    ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = moodProfile.badgeColor || '#f8fafc';
    ctx.fillText(moodProfile.badgeText, 11, -13 + bobI);
  }

  if (label) {
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = aiSpeaking ? '#67e8f9' : labelColor;
    ctx.fillText(label, 0, -18);
  }

  if (activityHint && aiSpeaking) {
    ctx.font = '600 8px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a5f3fc';
    ctx.fillText(activityHint, 0, -28);
  }

  ctx.restore();
}

export function drawAnimatedNpc(ctx: CanvasRenderingContext2D, opts: AnimatedNpcOptions): void {
  renderNpcAnimationState(ctx, opts);
}

function drawCrewOnRaft(
  ctx: CanvasRenderingContext2D,
  raft: RaftEntity,
  state: PersistentState,
  time: number,
  player?: PlayerEntity,
  activeNpcChat?: ActiveNpcChatRenderInfo | null,
  npcLiveStates?: Record<string, NpcLiveVisualState>
): void {
  const halfSize = getRaftHalfSize(raft.level);
  const deckSpan = Math.min(halfSize * 0.45, 22 + (raft.level - 1) * 5);

  let idx = -1;
  for (let sIdx = 0; sIdx < state.survivors.length; sIdx++) {
    const member = state.survivors[sIdx];
    if (!member.unlocked) continue;
    idx++;
    const def = SURVIVOR_BY_ID.get(member.id);
    if (!def) continue;

    const live = npcLiveStates?.[member.id];
    const npcMood: NpcAttitudeMood =
      live?.mood || state.npcMoods?.[member.id]?.mood || 'equilibrio';
    const isChattingNow = activeNpcChat?.npcId === member.id;
    const isSpeakingAmbient = Boolean(live && live.speakingUntil > time);

    // Resolve animation state: crewmates NEVER swim unless ship is sunk OR a non-DF crewmate rescues a cursed captain
    const cycle = (time * 0.45 + idx * 2.1) % 7;
    const isDiverEmergency = raft.damagedMode && idx === 0;
    const isRescuing = Boolean(live?.rescuingPlayer && Number.isFinite(live.x) && Number.isFinite(live.y));
    const rawAnim: NpcAnimState = isChattingNow
      ? 'interacting'
      : live?.animState
        ? live.animState
        : isDiverEmergency
          ? 'swimming'
          : cycle > 4.6
            ? 'interacting'
            : 'walking';
    const animState: NpcAnimState =
      rawAnim === 'swimming' && !isDiverEmergency && !isRescuing ? 'walking' : rawAnim;

    const phase =
      time * (animState === 'interacting' ? 0.14 : 0.72 + idx * 0.14) + idx * 1.4;
    let sx: number;
    let sy: number;
    let facing: number;

    if (isRescuing && live) {
      sx = live.x as number;
      sy = live.y as number;
      facing = player ? Math.atan2(player.y - sy, player.x - sx) : Math.atan2(raft.y - sy, raft.x - sx);
    } else if (live?.foragingIsland && Number.isFinite(live.x) && Number.isFinite(live.y)) {
      sx = live.x;
      sy = live.y;
      facing = player ? Math.atan2(player.y - sy, player.x - sx) : Math.sin(time + idx);
    } else if (animState === 'swimming' && isDiverEmergency) {
      const orbitA = time * 0.9 + idx * 1.6;
      sx = raft.x + Math.cos(orbitA) * (halfSize + 15);
      sy = raft.y + Math.sin(orbitA) * (halfSize + 15);
      facing = orbitA + Math.PI * 0.5;
    } else {
      const ox = Math.cos(phase) * deckSpan;
      const oy = Math.sin(phase * 1.3) * (deckSpan * 0.65);
      sx = raft.x + ox;
      sy = raft.y + oy;
      if (isChattingNow && player) {
        facing = Math.atan2(player.y - sy, player.x - sx);
      } else {
        const vx = -Math.sin(phase) * deckSpan;
        const vy = Math.cos(phase * 1.3) * deckSpan * 0.9;
        facing = animState === 'interacting' ? Math.atan2(-oy, -ox) : Math.atan2(vy, vx);
      }
    }

    if (isRescuing) {
      ctx.save();
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.78)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(sx, sy, 19 + Math.sin(time * 8) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    const hatStyle: AnimatedNpcOptions['hatStyle'] =
      member.id === 'vega' || member.id === 'morgana' || member.id === 'robina'
        ? 'tricorn'
        : member.id === 'nerea'
          ? 'hood'
          : member.id === 'pipo' || member.id === 'choppo'
            ? 'cap'
            : member.id === 'broko'
              ? 'none'
              : 'bandana';

    const prop: AnimatedNpcOptions['prop'] =
      member.id === 'beto'
        ? 'wrench'
        : member.id === 'broko'
          ? 'violin'
          : member.id === 'pipo' || member.id === 'robina'
            ? 'spyglass'
            : member.id === 'kiko' || member.id === 'choppo'
              ? 'crate'
              : member.id === 'nerea'
                ? 'lantern'
                : member.id === 'morgana' || member.id === 'jinbo'
                  ? 'cannon_ram'
                  : 'sword';

    const interactMood: AnimatedNpcOptions['interactMood'] = isChattingNow || isSpeakingAmbient
      ? 'chat'
      : member.id === 'beto' || member.id === 'morgana' || member.id === 'jinbo'
        ? 'repair'
        : member.id === 'vega' || member.id === 'choppo' || member.id === 'broko'
          ? 'cheer'
          : member.id === 'kiko'
            ? 'trade'
            : 'chat';

    const baseScale =
      member.id === 'morgana' || member.id === 'jinbo' || member.id === 'broko'
        ? 0.8
        : member.id === 'pipo' || member.id === 'choppo'
          ? 0.66
          : 0.74;

    renderNpcAnimationState(ctx, {
      x: sx,
      y: sy,
      angle: facing,
      time,
      animState,
      scale: baseScale,
      coatColor: def.color,
      trimColor: isRescuing ? '#34d399' : member.id === 'vega' ? '#fde047' : member.id === 'broko' ? '#c084fc' : '#fbbf24',
      hatStyle,
      hatColor: def.hatColor,
      prop,
      interactMood,
      mood: npcMood,
      aiSpeaking: isChattingNow
        ? Boolean(activeNpcChat?.aiMode)
        : Boolean(isSpeakingAmbient && live?.viaAi),
      aiThinking: Boolean(isChattingNow && activeNpcChat?.aiLoading),
      activityHint: isChattingNow || live?.foragingIsland || isRescuing ? live?.activityLabel : undefined,
      label: member.id === 'vega' ? 'Vega' : def.name.split(' ')[0],
      labelColor: isRescuing ? '#6ee7b7' : live?.foragingIsland ? '#fde047' : '#f8fafc',
      phaseOffset: idx * 1.7,
      isSkeleton: Boolean(def.isSkeleton),
    });
  }

  // Visible Spouse sprite on deck or HQ
  if (state.family.partnerId) {
    const partnerDef = ROMANCE_BY_ID.get(state.family.partnerId);
    if (partnerDef) {
      const spAngle = time * 0.45 + 1.1;
      const sx = raft.x + Math.cos(spAngle) * (deckSpan * 0.75);
      const sy = raft.y + Math.sin(spAngle) * (deckSpan * 0.55);
      renderNpcAnimationState(ctx, {
        x: sx,
        y: sy,
        angle: spAngle + Math.PI * 0.4,
        time,
        animState: 'interacting',
        interactMood: 'cheer',
        mood: 'felicidad',
        scale: 0.72,
        coatColor: partnerDef.color,
        trimColor: '#fda4af',
        hatStyle: 'bandana',
        hatColor: '#f43f5e',
        label: `♥ ${partnerDef.name.split(' ')[0]}`,
        labelColor: '#fda4af',
        phaseOffset: 5.2,
      });
    }
  }

  state.family.children.forEach((child, cIdx) => {
    if (child.activeMission) return;
    const childPhase = (time * 0.6 + cIdx * 1.9) % 5;
    const cx = raft.x - 14 + cIdx * 16 + Math.cos(time * 1.4 + cIdx) * 6;
    const cy = raft.y + Math.sin(time * 2.2 + cIdx) * 5;
    renderNpcAnimationState(ctx, {
      x: cx,
      y: cy,
      angle: Math.sin(time * 1.4 + cIdx) >= 0 ? 0.3 : Math.PI - 0.3,
      time,
      animState: childPhase > 3.2 ? 'interacting' : 'walking',
      interactMood: 'cheer',
      mood: 'felicidad',
      scale: child.stage === 'bebé' ? 0.44 : child.stage === 'grumete' ? 0.54 : 0.62,
      coatColor: '#ec4899',
      trimColor: '#fbcfe8',
      hatStyle: child.stage === 'oficial' ? 'cap' : 'bandana',
      hatColor: '#f43f5e',
      label: child.name,
      labelColor: '#fbcfe8',
      phaseOffset: cIdx * 2.3,
    });
  });
}

export function drawTopDownPlayer(
  ctx: CanvasRenderingContext2D,
  pl: PlayerEntity,
  state: PersistentState,
  time: number,
  quality: 'bajo' | 'medio' | 'alto' = 'medio'
): void {
  const weapon = WEAPON_MAP[state.hotbar[state.equippedSlot]] || WEAPON_MAP.lanza_madera;
  const isBlinking = pl.invT > 0 && Math.floor(pl.invT * 20) % 2 === 0;
  const moving = pl.vx * pl.vx + pl.vy * pl.vy > 144;
  const stride = moving ? Math.sin(pl.gaitPhase) : Math.sin(time * 2.5) * 0.12;
  const relicStats = getRelicTotals(state);
  const titleName = TITLE_MAP[state.activeTitleId]?.name;
  const clanTag = state.clan.founded ? `[${state.clan.tag}] ` : '';
  const isDonorSkin = Boolean(state.donorUnlocked && state.donorSkinEnabled);

  ctx.save();
  ctx.translate(pl.x, pl.y);
  ctx.scale(0.75, 0.75);
  if (isBlinking) ctx.globalAlpha = 0.5;

  if (isDonorSkin) {
    const donorAura = 24 + Math.sin(time * 4) * 2.5;
    if (quality === 'alto') {
      drawCachedRadialGlow(ctx, 0, 0, donorAura, 0.2, DONOR_PLAYER_GLOW_STOPS);
    } else {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.18)';
      ctx.beginPath();
      ctx.arc(0, 0, donorAura, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 19, time * 0.9, time * 0.9 + Math.PI * 1.4);
    ctx.stroke();
  }

  if (relicStats.hasSZS) {
    const aura = 25 + Math.sin(time * 5) * 3;
    if (quality === 'alto') {
      drawCachedRadialGlow(ctx, 0, 0, aura, 0.25, SZS_GLOW_STOPS);
    } else {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.16)';
      ctx.beginPath();
      ctx.arc(0, 0, aura, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const sitState = state.vitals?.situationalState || 'normal';
  const sitMeta = SITUATIONAL_META[sitState];
  if (sitState !== 'normal') {
    const pulseR = (sitState === 'berserker' ? 27 : 23) + Math.sin(time * (sitState === 'berserker' ? 9 : 6)) * 3.5;
    if (quality === 'alto') {
      drawCachedRadialGlow(ctx, 0, 0, pulseR, 0.25, getSimpleColorGlowStops(`${sitMeta.color}55`, `${sitMeta.color}00`));
    } else {
      ctx.fillStyle = `${sitMeta.color}28`;
      ctx.beginPath();
      ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = `${sitMeta.color}aa`;
    ctx.lineWidth = sitState === 'berserker' ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 20, time * 2.2, time * 2.2 + Math.PI * 1.35);
    ctx.stroke();

    if (sitState === 'berserker') {
      for (let sp = 0; sp < 4; sp++) {
        const ang = time * 4 + sp * (Math.PI * 0.5);
        ctx.fillStyle = sp % 2 === 0 ? '#fb7185' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * 22, Math.sin(ang) * 22, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (state.stealthTimer > 0) {
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Haki & Devil Fruit Water Curse visual feedback
  const hakiBonus = getHakiBonuses(state);
  if (hakiBonus.unlocked) {
    if (hakiBonus.observationLv > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 22.5, -time * 2.4, -time * 2.4 + Math.PI * 1.2);
      ctx.stroke();
    }
    if (hakiBonus.armamentActive && hakiBonus.armamentLv > 0) {
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.72)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 17.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  if ((state.devilFruitCurseTimer || 0) > 0 && pl.swimming) {
    const curseR = 22 + Math.sin(time * 9) * 3;
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.85)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, curseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (!pl.swimming) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(3, 4, 11, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const ripple = 16 + Math.sin(time * 7) * 3;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.6)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, ripple, 0, Math.PI * 2);
    ctx.stroke();

    if (moving) {
      ctx.fillStyle = 'rgba(224, 242, 254, 0.5)';
      ctx.beginPath();
      ctx.arc(
        -Math.cos(pl.angle) * 18,
        -Math.sin(pl.angle) * 18 + Math.sin(time * 12) * 3,
        2.8,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  if (pl.dashT > 0) {
    ctx.fillStyle = 'rgba(114, 239, 221, 0.35)';
    ctx.beginPath();
    ctx.arc(-Math.cos(pl.angle) * 14, -Math.sin(pl.angle) * 14, 13, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.rotate(pl.angle);

  if (pl.swimming) {
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.ellipse(-10 + stride * 4, -5, 8, 3.5, stride * 0.2, 0, Math.PI * 2);
    ctx.ellipse(-10 - stride * 4, 5, 8, 3.5, -stride * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(-3 + stride * 7, -6, 6, 3.2, 0, 0, Math.PI * 2);
    ctx.ellipse(-3 - stride * 7, 6, 6, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const thrust = pl.atkT > 0 ? 11 : 0;
  const armSwing = pl.swimming ? Math.sin(pl.gaitPhase * 1.4) * 8 : stride * 5;
  const torchHandX = 4 - armSwing;

  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(torchHandX, -11, 3.4, 0, Math.PI * 2);
  ctx.arc(5 + armSwing * 0.6 + thrust * 0.5, 10, 3.4, 0, Math.PI * 2);
  ctx.fill();

  // Left-hand Captain Torch (lights the captain's path through night darkness & chunk mist)
  drawHandTorchOrLantern(ctx, torchHandX, -11, time, quality, 'ally_amber', pl.swimming, 0);

  if (weapon.category === 'lanza') {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-4 + thrust, 9);
    ctx.lineTo(27 + thrust, 9);
    ctx.stroke();
    ctx.fillStyle = weapon.rarity === 'legendario' ? '#fbbf24' : '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(33 + thrust, 9);
    ctx.lineTo(25 + thrust, 5);
    ctx.lineTo(25 + thrust, 13);
    ctx.closePath();
    ctx.fill();
  } else if (weapon.category === 'espada') {
    const swingAngle = pl.atkT > 0 ? -0.6 : 0;
    ctx.save();
    ctx.rotate(swingAngle);
    ctx.fillStyle = weapon.rarity === 'legendario' ? '#fbbf24' : '#e2e8f0';
    ctx.fillRect(6 + thrust * 0.6, 7, 21, 4);
    ctx.restore();
  } else if (weapon.category === 'arco') {
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(8, 0, 12, -1.1, 1.1);
    ctx.stroke();
  } else if (weapon.category === 'fuego') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(6, 5, 16, 5);
    ctx.fillStyle = weapon.rarity === 'legendario' ? '#38bdf8' : '#fbbf24';
    ctx.fillRect(19, 5, 4, 5);
  } else if (weapon.category === 'bomba') {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(12, 8, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(14, 5, 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(2, 9);
    ctx.lineTo(19 + thrust, 9);
    ctx.stroke();
  }

    ctx.save();
    ctx.rotate(stride * 0.14);
    // Shaded Naval Jacket & Shoulders + Belt (Exclusive Donor Admiral Skin vs Standard)
    ctx.fillStyle = isDonorSkin
      ? pl.swimming
        ? '#0e7490'
        : '#1e1b4b'
      : pl.swimming
        ? '#0284c7'
        : '#0f766e';
    ctx.strokeStyle = isDonorSkin ? '#fde047' : '#e2e8f0';
    ctx.lineWidth = isDonorSkin ? 2.4 : 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 8.8, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (isDonorSkin) {
      // Golden epaulets & emerald sash
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-3.5, -13, 7, 3.5);
      ctx.fillRect(-3.5, 9.5, 7, 3.5);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(-3, -10, 6, 20);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-4.5, -4, 3, 8);
    } else {
      // Coat lapels & leather belt
      ctx.fillStyle = pl.swimming ? '#0369a1' : '#115e59';
      ctx.fillRect(-3, -10, 6, 20);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-4, -3, 2.5, 6);
    }
    ctx.restore();

    // Head + Hair/Captain Bandana + Exclusive Donor Gilded Tricorn
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(2, 0, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isDonorSkin ? '#22d3ee' : pl.swimming ? '#38bdf8' : '#0f172a';
    ctx.fillRect(4.5, -3.5, 3.5, 7);
    if (!pl.swimming) {
      if (isDonorSkin) {
        // Gilded Admiral Tricorn Hat + Emerald Gem
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-7, -9);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-7, 9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(-1, 0, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.arc(0, 0, 6.6, Math.PI * 0.55, Math.PI * 1.45);
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-5, -4, 4, 8);
      }
    } else {
      ctx.strokeStyle = isDonorSkin ? '#fde047' : '#facc15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(4, -7);
      ctx.lineTo(-4, -10);
      ctx.stroke();
    }
    ctx.restore();

    if (titleName || clanTag) {
      ctx.font = '700 9px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isDonorSkin ? '#fef08a' : '#fde047';
      ctx.fillText(`${isDonorSkin ? '★ ' : ''}${clanTag}${titleName || ''}`, 0, -20);
    }

    if (sitState !== 'normal') {
      ctx.font = '800 8.5px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = sitMeta.color;
      ctx.fillText(`${sitMeta.icon} ${sitMeta.shortLabel.toUpperCase()}`, 0, -30);
    }

    ctx.restore();
  }

function drawEnemy(
  ctx: CanvasRenderingContext2D,
  e: EnemyEntity,
  time: number,
  quality: 'bajo' | 'medio' | 'alto' = 'medio',
  lowOverhead = false
): void {
  const effQuality: 'bajo' | 'medio' | 'alto' = lowOverhead ? 'bajo' : quality;
  const skipAvatarShadow = frameSkipShadows || lowOverhead;
  ctx.save();
  ctx.translate(e.x, e.y);

  const dna = e.dnaPhenotype;
  const baseCol = dna && dna.primaryHueShift !== 0 ? shiftHexColor(e.color, dna.primaryHueShift) : e.color;
  const col = e.hitT > 0 ? '#ffffff' : baseCol;
  const dnaScale = dna ? Math.max(0.88, Math.min(1.18, dna.scaleMult)) : 1;
  const moveSwing = Math.sin(e.gaitPhase) * 4.5;
  const ang = Math.atan2(e.vy, e.vx);

  if (e.kind === 'rev_raider' || e.kind === 'rev_commander') {
    const isCmd = e.kind === 'rev_commander';
    if (!e.onLand && !e.boardedRaft) {
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = '#064e3b';
      ctx.strokeStyle = isCmd ? '#fde047' : '#34d399';
      ctx.lineWidth = isCmd ? 2.6 : 2.0;
      ctx.beginPath();
      ctx.moveTo(e.radius + 16, 0);
      ctx.quadraticCurveTo(0, e.radius + 5, -e.radius - 11, e.radius * 0.74);
      ctx.lineTo(-e.radius - 11, -e.radius * 0.74);
      ctx.quadraticCurveTo(0, -e.radius - 5, e.radius + 16, 0);
      ctx.fill();
      ctx.stroke();

      // Revolutionary Dawn Sail & Bow Torch
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.moveTo(0, -e.radius * 0.8);
      ctx.lineTo(10, 0);
      ctx.lineTo(0, e.radius * 0.8);
      ctx.closePath();
      ctx.fill();
      drawVesselLanternSconce(ctx, e.radius + 6, -3.5, time, effQuality, 'ally_amber', e.id, lowOverhead);
      ctx.restore();
    }

    drawArticulatedTopDownAvatar(ctx, {
      x: 0,
      y: 0,
      angle: ang,
      time,
      scale: Math.max(0.68, Math.min(1.05, e.radius / 18)),
      gaitPhase: e.gaitPhase,
      moving: e.onLand || e.boardedRaft ? e.vx * e.vx + e.vy * e.vy > 16 : false,
      swimming: false,
      attacking: e.cd > 0.7,
      quality: effQuality,
      coatColor: isCmd ? '#065f46' : '#047857',
      lapelColor: '#064e3b',
      strokeColor: isCmd ? '#fde047' : '#6ee7b7',
      beltColor: '#fde047',
      epauletColor: isCmd ? '#fde047' : undefined,
      hatStyle: isCmd ? 'tricorn' : 'hood',
      hatColor: '#064e3b',
      hatTrimColor: isCmd ? '#fde047' : '#34d399',
      weapon: isCmd ? 'sword' : 'rifle',
      weaponColor: isCmd ? '#fde047' : '#6ee7b7',
      torchKind: 'ally_amber',
      showTorch: !lowOverhead,
      skipShadow: skipAvatarShadow,
      lowFx: lowOverhead,
      hitFlash: e.hitT > 0,
      phaseOffset: e.id,
    });

    if (isCmd) {
      ctx.save();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 5 + Math.sin(time * 5) * 1.4, time * 2, time * 2 + Math.PI * 1.45);
      ctx.stroke();
      ctx.restore();
    }
  } else if (
    e.kind === 'marine_patrol' ||
    e.kind === 'marine_captain' ||
    e.kind === 'marine_vice_admiral' ||
    e.kind === 'marine_admiral' ||
    e.kind === 'marine_fleet_admiral' ||
    e.kind === 'gov_agent'
  ) {
    const isGov = e.kind === 'gov_agent';
    const isFleetAdmiral = e.kind === 'marine_fleet_admiral';
    const isAdmiral = e.kind === 'marine_admiral';
    const isViceAdmiral = e.kind === 'marine_vice_admiral';
    const isCapt = e.kind === 'marine_captain';
    const isOfficer = isCapt || isViceAdmiral || isAdmiral || isFleetAdmiral;
    const rankAccent = isGov
      ? '#fbbf24'
      : isFleetAdmiral
        ? '#facc15'
        : isAdmiral
          ? '#fb7185'
          : isViceAdmiral
            ? '#38bdf8'
            : '#2563eb';
    if (!e.onLand && !e.boardedRaft) {
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = isGov ? '#090d16' : '#f8fafc';
      ctx.strokeStyle = rankAccent;
      ctx.lineWidth = isFleetAdmiral || isAdmiral ? 2.8 : 2.2;
      ctx.beginPath();
      ctx.moveTo(e.radius + 16, 0);
      ctx.quadraticCurveTo(0, e.radius + 6, -e.radius - 12, e.radius * 0.76);
      ctx.lineTo(-e.radius - 12, -e.radius * 0.76);
      ctx.quadraticCurveTo(0, -e.radius - 6, e.radius + 16, 0);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isGov ? '#1e293b' : rankAccent;
      ctx.fillRect(-4, -e.radius * 0.65, 8, e.radius * 1.3);
      drawVesselLanternSconce(ctx, e.radius + 7, -3.5, time, effQuality, 'marine_cold', e.id, lowOverhead);
      ctx.restore();
    }

    drawArticulatedTopDownAvatar(ctx, {
      x: 0,
      y: 0,
      angle: ang,
      time,
      scale: Math.max(0.7, Math.min(1.12, e.radius / 18)),
      gaitPhase: e.gaitPhase,
      moving: e.onLand || e.boardedRaft ? e.vx * e.vx + e.vy * e.vy > 16 : false,
      swimming: false,
      attacking: e.cd > 0.7,
      quality: effQuality,
      coatColor: isGov ? '#111827' : '#f8fafc',
      lapelColor: isGov ? '#1e293b' : isAdmiral ? '#e11d48' : isFleetAdmiral ? '#ca8a04' : '#1d4ed8',
      strokeColor: isGov || isFleetAdmiral ? '#fbbf24' : isAdmiral ? '#fb7185' : '#1d4ed8',
      beltColor: isGov || isFleetAdmiral ? '#fbbf24' : '#38bdf8',
      epauletColor: isOfficer || isGov ? rankAccent : undefined,
      capeColor: isAdmiral || isFleetAdmiral || isViceAdmiral ? '#f8fafc' : undefined,
      hatStyle: isGov || isFleetAdmiral || isAdmiral ? 'tricorn' : 'marine_cap',
      hatColor: isGov ? '#0f172a' : isFleetAdmiral ? '#1e293b' : '#f8fafc',
      hatTrimColor: rankAccent,
      plumeColor: isAdmiral ? '#fb7185' : isFleetAdmiral ? '#facc15' : undefined,
      weapon: isGov ? 'pistol' : e.kind === 'marine_patrol' ? 'rifle' : 'sword',
      weaponColor: isOfficer || isGov ? '#fbbf24' : '#cbd5e1',
      torchKind: 'marine_cold',
      showTorch: !lowOverhead,
      skipShadow: skipAvatarShadow,
      lowFx: lowOverhead,
      hitFlash: e.hitT > 0,
      phaseOffset: e.id,
    });

    if (isViceAdmiral || isAdmiral || isFleetAdmiral || isGov) {
      ctx.save();
      ctx.strokeStyle = rankAccent;
      ctx.lineWidth = isFleetAdmiral || isAdmiral ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 5 + Math.sin(time * 5) * 1.5, time * 2, time * 2 + Math.PI * 1.45);
      ctx.stroke();
      ctx.restore();
    }
  } else if (e.isBandit) {
    if (!e.onLand && !e.boardedRaft) {
      // Sailing on Pirate Boat
      ctx.save();
      ctx.rotate(ang);
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -e.radius);
      ctx.lineTo(moveSwing, -e.radius - 10);
      ctx.moveTo(0, e.radius);
      ctx.lineTo(moveSwing, e.radius + 10);
      ctx.stroke();

      ctx.fillStyle = e.isBoss ? '#450a0a' : '#451a03';
      ctx.strokeStyle = e.isBoss ? '#fbbf24' : '#dc2626';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(e.radius + 14, 0);
      ctx.quadraticCurveTo(0, e.radius + 5, -e.radius - 10, e.radius * 0.72);
      ctx.lineTo(-e.radius - 10, -e.radius * 0.72);
      ctx.quadraticCurveTo(0, -e.radius - 5, e.radius + 14, 0);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = e.isBoss ? '#991b1b' : '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(0, -e.radius * 0.85);
      ctx.lineTo(11, 0);
      ctx.lineTo(0, e.radius * 0.85);
      ctx.closePath();
      ctx.fill();
      drawVesselLanternSconce(ctx, e.radius + 5, -3.5, time, effQuality, 'pirate_ember', e.id, lowOverhead);
      ctx.restore();
    }

    const isCG = e.kind === 'cross_guild_enforcer';
    const isHunter = e.kind === 'bounty_hunter';
    const banditOpts: ArticulatedAvatarOptions = isCG
      ? {
          x: 0,
          y: 0,
          angle: ang,
          time,
          scale: Math.max(0.75, Math.min(1.12, e.radius / 18)),
          gaitPhase: e.gaitPhase,
          moving: e.onLand || e.boardedRaft ? e.vx * e.vx + e.vy * e.vy > 16 : false,
          quality,
          coatColor: '#1e293b',
          lapelColor: '#92400e',
          strokeColor: '#f59e0b',
          beltColor: '#fbbf24',
          epauletColor: '#fbbf24',
          capeColor: '#451a03',
          hatStyle: 'tricorn',
          hatColor: '#0f172a',
          hatTrimColor: '#f59e0b',
          plumeColor: '#ef4444',
          weapon: 'sword',
          weaponColor: '#fde047',
          torchKind: 'pirate_ember',
          hitFlash: e.hitT > 0,
          phaseOffset: e.id,
        }
      : isHunter
        ? {
            x: 0,
            y: 0,
            angle: ang,
            time,
            scale: Math.max(0.7, Math.min(1.02, e.radius / 18)),
            gaitPhase: e.gaitPhase,
            moving: e.onLand || e.boardedRaft ? e.vx * e.vx + e.vy * e.vy > 16 : false,
            quality,
            coatColor: '#9a3412',
            lapelColor: '#7c2d12',
            strokeColor: '#fb923c',
            beltColor: '#fbbf24',
            hatStyle: 'helmet',
            hatColor: '#334155',
            hatTrimColor: '#fb923c',
            weapon: 'rifle',
            weaponColor: '#cbd5e1',
            torchKind: 'pirate_ember',
            hitFlash: e.hitT > 0,
            phaseOffset: e.id,
          }
        : e.isBoss
          ? {
              x: 0,
              y: 0,
              angle: ang,
              time,
              scale: Math.max(0.8, Math.min(1.15, e.radius / 18)),
              gaitPhase: e.gaitPhase,
              moving: e.onLand || e.boardedRaft ? e.vx * e.vx + e.vy * e.vy > 16 : false,
              quality,
              coatColor: '#450a0a',
              lapelColor: '#991b1b',
              strokeColor: '#fbbf24',
              beltColor: '#fde047',
              epauletColor: '#fbbf24',
              capeColor: '#7f1d1d',
              hatStyle: 'tricorn',
              hatColor: '#1e293b',
              hatTrimColor: '#fbbf24',
              plumeColor: '#ef4444',
              weapon: 'sword',
              weaponColor: '#fde047',
              torchKind: 'pirate_ember',
              hitFlash: e.hitT > 0,
              phaseOffset: e.id,
            }
          : e.kind === 'bandit_gunner'
            ? {
                x: 0,
                y: 0,
                angle: ang,
                time,
                scale: Math.max(0.68, Math.min(0.95, e.radius / 18)),
                gaitPhase: e.gaitPhase,
                moving: e.onLand || e.boardedRaft ? e.vx * e.vx + e.vy * e.vy > 16 : false,
                quality,
                coatColor: col,
                lapelColor: '#7f1d1d',
                strokeColor: '#0f172a',
                beltColor: '#fbbf24',
                hatStyle: 'tricorn',
                hatColor: '#1e293b',
                hatTrimColor: '#fb923c',
                weapon: 'rifle',
                weaponColor: '#cbd5e1',
                torchKind: 'pirate_ember',
                hitFlash: e.hitT > 0,
                phaseOffset: e.id,
              }
            : e.isThief
              ? {
                  x: 0,
                  y: 0,
                  angle: ang,
                  time,
                  scale: Math.max(0.66, Math.min(0.92, e.radius / 18)),
                  gaitPhase: e.gaitPhase,
                  moving: e.onLand || e.boardedRaft ? e.vx * e.vx + e.vy * e.vy > 16 : false,
                  quality,
                  coatColor: '#334155',
                  lapelColor: '#1e293b',
                  strokeColor: '#0f172a',
                  beltColor: '#cbd5e1',
                  hatStyle: 'hood',
                  hatColor: '#1e293b',
                  hatTrimColor: '#f8fafc',
                  weapon: 'dagger',
                  weaponColor: '#e2e8f0',
                  torchKind: 'pirate_ember',
                  hitFlash: e.hitT > 0,
                  phaseOffset: e.id,
                }
              : {
                  x: 0,
                  y: 0,
                  angle: ang,
                  time,
                  scale: Math.max(0.66, Math.min(0.95, e.radius / 18)),
                  gaitPhase: e.gaitPhase,
                  moving: e.onLand || e.boardedRaft ? e.vx * e.vx + e.vy * e.vy > 16 : false,
                  quality,
                  coatColor: col,
                  lapelColor: '#7f1d1d',
                  strokeColor: '#0f172a',
                  beltColor: '#fbbf24',
                  hatStyle: 'bandana',
                  hatColor: '#dc2626',
                  hatTrimColor: '#fb923c',
                  weapon: 'sword',
                  weaponColor: '#cbd5e1',
                  torchKind: 'pirate_ember',
                  hitFlash: e.hitT > 0,
                  phaseOffset: e.id,
                };
    drawArticulatedTopDownAvatar(ctx, {
      ...banditOpts,
      quality: effQuality,
      attacking: e.cd > 0.7,
      showTorch: !lowOverhead,
      skipShadow: skipAvatarShadow,
      lowFx: lowOverhead,
    });

    if (e.stolenBag) {
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(-9, -9, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (e.stealProgress > 0 && !e.stolenBag) {
      const pct = Math.min(1, e.stealProgress / 3.0);
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.3)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();

      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.fillText(`Robando ${(3 - e.stealProgress).toFixed(1)}s`, 0, -e.radius - 20);
      ctx.restore();
    }
  } else if (e.isLeviathan) {
    // 3-Stage Leviathans: baby (peaceful bioluminescent), adult (aggressive predator), elder (1080px+ primordial horror!)
    const stage = e.leviathanStage || (e.radius >= 600 ? 'elder' : e.radius >= 280 ? 'adult' : 'baby');
    ctx.save();
    ctx.rotate(ang);
    if (dnaScale !== 1) {
      ctx.scale(dnaScale, dnaScale);
    }

    const wakeR = e.radius * 1.18 + Math.sin(time * 2.2) * (stage === 'elder' ? 18 : 8);
    if (effQuality === 'alto') {
      drawCachedRadialGlow(
        ctx,
        0,
        0,
        wakeR,
        0.3,
        stage === 'elder'
          ? LEVIATHAN_GLOW_STOPS.elder
          : stage === 'baby'
            ? LEVIATHAN_GLOW_STOPS.baby
            : LEVIATHAN_GLOW_STOPS.adult
      );
    } else if (!lowOverhead) {
      ctx.fillStyle =
        stage === 'elder'
          ? 'rgba(153, 27, 27, 0.16)'
          : stage === 'baby'
            ? 'rgba(56, 189, 248, 0.14)'
            : 'rgba(8, 145, 178, 0.15)';
      ctx.beginPath();
      ctx.arc(0, 0, wakeR, 0, Math.PI * 2);
      ctx.fill();
    }

    const leviHue = dna ? dna.primaryHueShift : 0;
    const headBaseColor =
      stage === 'elder'
        ? shiftHexColor('#31102f', leviHue)
        : stage === 'baby'
          ? shiftHexColor('#0284c7', leviHue)
          : shiftHexColor('#0c4a6e', leviHue);
    const spinePlateColor = e.provoked || stage === 'elder'
      ? shiftHexColor('#9f1239', leviHue)
      : shiftHexColor('#155e75', leviHue);

    const segCount = stage === 'elder' ? 9 : stage === 'adult' ? 7 : 5;
    for (let seg = segCount - 1; seg >= 0; seg--) {
      const sx = -seg * (e.radius * 0.42);
      const sy = Math.sin(time * 2.4 + seg * 0.7) * (stage === 'elder' ? 42 : 18);
      const sr = e.radius * (1 - seg * (0.65 / segCount));
      ctx.fillStyle =
        e.hitT > 0
          ? '#ffffff'
          : seg === 0
            ? headBaseColor
            : col;
      ctx.strokeStyle = e.provoked
        ? '#f43f5e'
        : dna
          ? dna.accentTint
          : stage === 'elder'
            ? '#fb7185'
            : stage === 'baby'
              ? '#7dd3fc'
              : '#22d3ee';
      ctx.lineWidth = stage === 'elder' ? 7 : stage === 'baby' ? 2.5 : 4;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Elder primordial spines or adult dorsal plates + Proyecto N crest/pattern
      if (stage !== 'baby' || (dna && dna.crestOrSpines !== 'none')) {
        ctx.fillStyle = spinePlateColor;
        ctx.beginPath();
        ctx.moveTo(sx + sr * 0.22, sy - sr * 0.36);
        ctx.lineTo(sx - sr * 0.45, sy);
        ctx.lineTo(sx + sr * 0.22, sy + sr * 0.36);
        ctx.closePath();
        ctx.fill();
      }

      if (dna && e.hitT <= 0 && !lowOverhead) {
        if (dna.patternStyle !== 'solid' && seg % 2 === 0) {
          ctx.save();
          ctx.translate(sx, sy);
          drawProyectoNPatternOverlay(ctx, sr * 0.72, sr * 0.72, dna);
          ctx.restore();
        }
        if (dna.crestOrSpines === 'fins' && (seg === 0 || seg === 2)) {
          ctx.fillStyle = dna.accentTint;
          ctx.globalAlpha = 0.72;
          ctx.beginPath();
          ctx.moveTo(sx, sy - sr * 0.85);
          ctx.lineTo(sx - sr * 0.55, sy - sr * 1.48);
          ctx.lineTo(sx - sr * 0.72, sy - sr * 0.52);
          ctx.moveTo(sx, sy + sr * 0.85);
          ctx.lineTo(sx - sr * 0.55, sy + sr * 1.48);
          ctx.lineTo(sx - sr * 0.72, sy + sr * 0.52);
          ctx.fill();
          ctx.globalAlpha = 1;
        } else if (dna.crestOrSpines === 'spines' && seg % 2 === 0) {
          ctx.fillStyle = dna.accentTint;
          ctx.beginPath();
          ctx.moveTo(sx + sr * 0.14, sy - sr * 0.82);
          ctx.lineTo(sx - sr * 0.22, sy - sr * 1.28);
          ctx.lineTo(sx - sr * 0.26, sy - sr * 0.74);
          ctx.moveTo(sx + sr * 0.14, sy + sr * 0.82);
          ctx.lineTo(sx - sr * 0.22, sy + sr * 1.28);
          ctx.lineTo(sx - sr * 0.26, sy + sr * 0.74);
          ctx.fill();
        } else if (dna.crestOrSpines === 'horns' && seg === 0) {
          ctx.strokeStyle = dna.accentTint;
          ctx.lineWidth = stage === 'elder' ? 14 : 6;
          ctx.beginPath();
          ctx.moveTo(sr * 0.42, -sr * 0.45);
          ctx.quadraticCurveTo(sr * 0.95, -sr * 1.15, sr * 0.22, -sr * 1.2);
          ctx.moveTo(sr * 0.42, sr * 0.45);
          ctx.quadraticCurveTo(sr * 0.95, sr * 1.15, sr * 0.22, sr * 1.2);
          ctx.stroke();
        }
        if (dna.bioluminescent) {
          const glowAlpha = 0.42 + 0.26 * Math.sin(time * 3.4 + seg + e.id);
          ctx.fillStyle = dna.accentTint;
          ctx.globalAlpha = glowAlpha;
          const nodeR = Math.max(3, sr * 0.12);
          ctx.beginPath();
          ctx.arc(sx, sy - sr * 0.62, nodeR, 0, Math.PI * 2);
          ctx.arc(sx, sy + sr * 0.62, nodeR, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    }

    if (dna?.scarred && e.hitT <= 0) {
      ctx.save();
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = stage === 'elder' ? 9 : 4;
      ctx.beginPath();
      ctx.moveTo(-e.radius * 0.1, -e.radius * 0.48);
      ctx.lineTo(e.radius * 0.46, -e.radius * 0.08);
      ctx.stroke();
      ctx.strokeStyle = '#fecaca';
      ctx.lineWidth = stage === 'elder' ? 3.5 : 1.6;
      ctx.beginPath();
      ctx.moveTo(-e.radius * 0.06, -e.radius * 0.44);
      ctx.lineTo(e.radius * 0.42, -e.radius * 0.11);
      ctx.stroke();
      ctx.restore();
    }

    // Abyssal Eyes (Gentle round eyes for baby vs fierce glowing slit eyes for adult/elder)
    const eyeR = stage === 'elder' ? 26 : stage === 'adult' ? 13 : 8;
    ctx.fillStyle = stage === 'baby' && !e.provoked ? '#e0f2fe' : stage === 'elder' ? '#f43f5e' : '#fef08a';
    ctx.beginPath();
    ctx.arc(e.radius * 0.56, -e.radius * 0.28, eyeR, 0, Math.PI * 2);
    ctx.arc(e.radius * 0.56, e.radius * 0.28, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.arc(e.radius * 0.59, -e.radius * 0.28, eyeR * 0.42, 0, Math.PI * 2);
    ctx.arc(e.radius * 0.59, e.radius * 0.28, eyeR * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (e.isZombie) {
    // Mutated Plague Zombies (walker, brute, spitter) + Proyecto N traits
    ctx.save();
    ctx.rotate(ang);
    if (dnaScale !== 1) ctx.scale(dnaScale, dnaScale);
    ctx.fillStyle = 'rgba(132, 204, 22, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, e.radius + 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.strokeStyle = dna ? dna.accentTint : '#3f6212';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, e.radius * 0.72, e.radius * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Outstretched arms
    ctx.fillStyle = shiftHexColor('#65a30d', dna?.primaryHueShift || 0);
    ctx.fillRect(4, -e.radius * 0.78, 12, 4);
    ctx.fillRect(4, e.radius * 0.78 - 4, 12, 4);
    ctx.fillStyle = dna?.bioluminescent ? dna.accentTint : '#bef264';
    ctx.beginPath();
    ctx.arc(e.radius * 0.35, -3.5, 2.4, 0, Math.PI * 2);
    ctx.arc(e.radius * 0.35, 3.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
    if (dna && e.hitT <= 0) {
      drawProyectoNPatternOverlay(ctx, e.radius * 0.72, e.radius * 0.92, dna);
      drawProyectoNCrestOverlay(ctx, e.radius * 0.72, e.radius * 0.92, dna);
      drawProyectoNScarAndBiolum(ctx, e.radius * 0.72, e.radius * 0.92, dna, time, e.id);
    }
    ctx.restore();
  } else if (e.isHacker) {
    // Cyber Corsairs & Jammers with glowing antenna dish, circuit boat & articulated cyber-corsair captain
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(e.radius + 12, 0);
    ctx.lineTo(-e.radius, e.radius * 0.75);
    ctx.lineTo(-e.radius, -e.radius * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = Math.sin(time * 16) > 0 ? '#a78bfa' : '#22d3ee';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-4, 0, e.radius + 6, -0.7, 0.7);
    ctx.stroke();
    drawVesselLanternSconce(ctx, e.radius + 5, -3, time, effQuality, 'pirate_ember', e.id, lowOverhead);
    ctx.restore();

    drawArticulatedTopDownAvatar(ctx, {
      x: 0,
      y: 0,
      angle: ang,
      time,
      scale: Math.max(0.68, Math.min(0.95, e.radius / 18)),
      gaitPhase: e.gaitPhase,
      moving: e.onLand || e.boardedRaft ? e.vx * e.vx + e.vy * e.vy > 16 : false,
      quality: effQuality,
      coatColor: '#0f172a',
      lapelColor: col,
      strokeColor: '#22d3ee',
      beltColor: '#22d3ee',
      hatStyle: 'helmet',
      hatColor: '#1e293b',
      hatTrimColor: '#22d3ee',
      weapon: 'pistol',
      weaponColor: '#22d3ee',
      torchKind: 'pirate_ember',
      showTorch: !lowOverhead,
      skipShadow: skipAvatarShadow,
      lowFx: lowOverhead,
      hitFlash: e.hitT > 0,
      phaseOffset: e.id,
    });
  } else if (e.kind === 'shark') {
    // Realistic Top-Down Shark with Pectoral Fins, Gills, Tail Fin & Proyecto N Phenotype
    const tailWag = Math.sin(time * 10 + e.id) * 6;
    ctx.save();
    ctx.rotate(ang);
    if (dnaScale !== 1) ctx.scale(dnaScale, dnaScale);
    ctx.fillStyle = col;
    // Pectoral fins
    ctx.beginPath();
    ctx.moveTo(4, -5);
    ctx.lineTo(-4, -17);
    ctx.lineTo(-6, -5);
    ctx.moveTo(4, 5);
    ctx.lineTo(-4, 17);
    ctx.lineTo(-6, 5);
    ctx.fill();
    ctx.strokeStyle = dna ? dna.accentTint : '#0c4a6e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(e.radius + 11, 0);
    ctx.quadraticCurveTo(0, e.radius * 0.72, -e.radius - 2, 0);
    ctx.quadraticCurveTo(0, -e.radius * 0.72, e.radius + 11, 0);
    ctx.fill();
    ctx.stroke();
    // Gill slits & Dorsal fin
    ctx.strokeStyle = '#075985';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(6, -6);
    ctx.lineTo(4, -8);
    ctx.moveTo(6, 6);
    ctx.lineTo(4, 8);
    ctx.stroke();
    ctx.fillStyle = dna ? dna.accentTint : '#0284c7';
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(-6, -11);
    ctx.lineTo(-9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-e.radius, 0);
    ctx.lineTo(-e.radius - 14, -8 + tailWag);
    ctx.lineTo(-e.radius - 14, 8 + tailWag);
    ctx.closePath();
    ctx.fill();
    if (dna && e.hitT <= 0) {
      drawProyectoNPatternOverlay(ctx, e.radius, e.radius * 0.58, dna);
      drawProyectoNCrestOverlay(ctx, e.radius, e.radius * 0.58, dna);
      drawProyectoNScarAndBiolum(ctx, e.radius, e.radius * 0.58, dna, time, e.id);
    }
    ctx.restore();
  } else if (e.kind === 'kraken') {
    ctx.save();
    if (dnaScale !== 1) ctx.scale(dnaScale, dnaScale);
    ctx.fillStyle = col;
    ctx.strokeStyle = dna ? dna.accentTint : '#7c2d12';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = dna ? dna.accentTint : '#fb923c';
    ctx.lineWidth = 4.2;
    for (let t = 0; t < 8; t++) {
      const a = (t / 8) * Math.PI * 2 + time * 1.5;
      const wave = Math.sin(time * 5 + t) * 5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * e.radius * 0.7, Math.sin(a) * e.radius * 0.7);
      ctx.quadraticCurveTo(
        Math.cos(a + 0.25) * (e.radius + 11) + wave,
        Math.sin(a + 0.25) * (e.radius + 11),
        Math.cos(a + 0.4) * (e.radius + 19),
        Math.sin(a + 0.4) * (e.radius + 19)
      );
      ctx.stroke();
    }
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-6, -4, 3.4, 0, Math.PI * 2);
    ctx.arc(6, -4, 3.4, 0, Math.PI * 2);
    ctx.fill();
    if (dna && e.hitT <= 0) {
      drawProyectoNPatternOverlay(ctx, e.radius * 0.85, e.radius * 0.85, dna);
      drawProyectoNCrestOverlay(ctx, e.radius * 0.85, e.radius * 0.85, dna);
      drawProyectoNScarAndBiolum(ctx, e.radius * 0.85, e.radius * 0.85, dna, time, e.id);
    }
    ctx.restore();
  } else if (e.kind === 'crab') {
    ctx.save();
    if (dnaScale !== 1) ctx.scale(dnaScale, dnaScale);
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    for (let l = -1; l <= 1; l += 2) {
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(l * 8, k * 5);
        ctx.lineTo(l * (e.radius + 7), k * 7 + moveSwing * k * 0.4);
        ctx.stroke();
      }
    }
    ctx.fillStyle = dna ? dna.accentTint : '#b91c1c';
    ctx.beginPath();
    ctx.arc(-12, -11 + Math.sin(time * 8) * 2, 5.2, 0, Math.PI * 2);
    ctx.arc(12, -11 - Math.sin(time * 8) * 2, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, e.radius + 2, e.radius - 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-4, -4, 2.2, 0, Math.PI * 2);
    ctx.arc(4, -4, 2.2, 0, Math.PI * 2);
    ctx.fill();
    if (dna && e.hitT <= 0) {
      drawProyectoNPatternOverlay(ctx, e.radius, e.radius * 0.85, dna);
      drawProyectoNCrestOverlay(ctx, e.radius, e.radius * 0.85, dna);
      drawProyectoNScarAndBiolum(ctx, e.radius, e.radius * 0.85, dna, time, e.id);
    }
    ctx.restore();
  } else if (e.kind.startsWith('abysmal_')) {
    // 11 Abyssal Semi-Bosses & Abyssal Bosses + Proyecto N Phenotype
    const abyssPulse = 1 + Math.sin(time * 5 + e.id) * 0.08;
    const isBoss = e.isBoss;
    const auraR = e.radius * (isBoss ? 1.55 : 1.32);
    if (effQuality === 'alto') {
      drawCachedRadialGlow(ctx, 0, 0, auraR, 0.2, isBoss ? ABYSMAL_BOSS_STOPS : ABYSMAL_MINI_STOPS);
    } else if (!lowOverhead) {
      ctx.fillStyle = isBoss ? 'rgba(192, 38, 211, 0.18)' : 'rgba(6, 182, 212, 0.16)';
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.rotate(ang);
    if (dnaScale !== 1) ctx.scale(dnaScale, dnaScale);
    if (e.kind === 'abysmal_eel') {
      // Serpentina eléctrica con arcos voltaicos
      for (let s = 4; s >= 0; s--) {
        const sx = -s * 12;
        const sy = Math.sin(time * 8 + s * 0.8 + e.id) * 9;
        const sr = e.radius * (1 - s * 0.14);
        ctx.fillStyle = e.hitT > 0 ? '#ffffff' : s === 0 ? shiftHexColor('#0e7490', dna?.primaryHueShift || 0) : shiftHexColor('#083344', dna?.primaryHueShift || 0);
        ctx.strokeStyle = dna ? dna.accentTint : '#22d3ee';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(8, -10);
      ctx.lineTo(18, -4);
      ctx.lineTo(13, 6);
      ctx.stroke();
    } else if (e.kind === 'abysmal_knight' || e.kind === 'abysmal_warden') {
      // Caballero Coralino Ahogado / Centinela Óseo Abismal
      const isWarden = e.kind === 'abysmal_warden';
      ctx.fillStyle = col;
      ctx.strokeStyle = isWarden ? '#e2e8f0' : dna ? dna.accentTint : '#2dd4bf';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-e.radius * 0.72, -e.radius * 0.88, e.radius * 1.44, e.radius * 1.76, 8);
      ctx.fill();
      ctx.stroke();
      // Shoulder spikes / horn helm
      ctx.fillStyle = isWarden ? '#cbd5e1' : '#f43f5e';
      ctx.beginPath();
      ctx.moveTo(2, -e.radius * 0.9);
      ctx.lineTo(14, -e.radius * 1.25);
      ctx.lineTo(-4, -e.radius * 0.55);
      ctx.moveTo(2, e.radius * 0.9);
      ctx.lineTo(14, e.radius * 1.25);
      ctx.lineTo(-4, e.radius * 0.55);
      ctx.fill();
      // Abyssal trident / glaive
      ctx.fillStyle = isWarden ? '#f8fafc' : '#22d3ee';
      ctx.fillRect(6, 7, e.radius + 14, 4);
      ctx.fillStyle = isWarden ? '#fb7185' : '#5eead4';
      ctx.beginPath();
      ctx.arc(4, -5, 3, 0, Math.PI * 2);
      ctx.arc(4, 5, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'abysmal_siren') {
      // Sirena de la Fosa Negra con halo sónico
      ctx.strokeStyle = `rgba(168, 85, 247, ${0.4 + Math.sin(time * 9) * 0.3})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 10 + (time * 18) % 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.strokeStyle = dna ? dna.accentTint : '#c084fc';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, e.radius * 0.85, e.radius * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#06b6d4';
      ctx.beginPath();
      ctx.moveTo(-e.radius * 0.7, 0);
      ctx.lineTo(-e.radius - 14, -11);
      ctx.lineTo(-e.radius - 14, 11);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f0abfc';
      ctx.beginPath();
      ctx.arc(5, -4, 2.8, 0, Math.PI * 2);
      ctx.arc(5, 4, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'abysmal_angler') {
      // Rape Abismal Devorador con señuelo bioluminiscente frontal
      ctx.fillStyle = col;
      ctx.strokeStyle = '#1e1b4b';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, e.radius, e.radius * 0.84, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Mandíbulas con colmillos
      ctx.fillStyle = '#f8fafc';
      for (let f = -2; f <= 2; f++) {
        ctx.beginPath();
        ctx.moveTo(e.radius * 0.65, f * 5 - 2);
        ctx.lineTo(e.radius + 8, f * 5);
        ctx.lineTo(e.radius * 0.65, f * 5 + 2);
        ctx.fill();
      }
      // Antena luminosa
      ctx.strokeStyle = dna ? dna.accentTint : '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.quadraticCurveTo(e.radius * 0.8, -14, e.radius + 14, -4);
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(e.radius + 15, -4, 5 * abyssPulse, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'abysmal_golem') {
      // Coloso de Magma Submarino
      ctx.fillStyle = '#292524';
      ctx.strokeStyle = dna ? dna.accentTint : '#fb923c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const r = i % 2 === 0 ? e.radius : e.radius * 0.84;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-12, -10);
      ctx.lineTo(12, 10);
      ctx.moveTo(-10, 12);
      ctx.lineTo(10, -12);
      ctx.stroke();
    } else if (e.kind === 'abysmal_empress') {
      // BOSS: Emperatriz Medusoide del Vacío
      for (let t = 0; t < 10; t++) {
        const a = (t / 10) * Math.PI * 2 + time * 1.1;
        ctx.strokeStyle = t % 2 === 0 ? (dna ? dna.accentTint : '#e879f9') : '#22d3ee';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(
          Math.cos(a + 0.3) * (e.radius + 14),
          Math.sin(a + 0.3) * (e.radius + 14),
          Math.cos(a - 0.15) * (e.radius + 26),
          Math.sin(a - 0.15) * (e.radius + 26)
        );
        ctx.stroke();
      }
      ctx.fillStyle = col;
      ctx.strokeStyle = '#f0abfc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * abyssPulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(6, 0, e.radius * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'abysmal_behemoth') {
      // BOSS: Behemot Triturador de Quillas
      ctx.fillStyle = shiftHexColor('#1f2937', dna?.primaryHueShift || 0);
      ctx.strokeStyle = dna ? dna.accentTint : '#fb7185';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, e.radius * 1.08, e.radius * 0.88, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Placas acorazadas y cuernos de ariete
      ctx.fillStyle = '#9f1239';
      ctx.beginPath();
      ctx.moveTo(e.radius * 0.65, -18);
      ctx.lineTo(e.radius + 20, -10);
      ctx.lineTo(e.radius * 0.65, -2);
      ctx.moveTo(e.radius * 0.65, 18);
      ctx.lineTo(e.radius + 20, 10);
      ctx.lineTo(e.radius * 0.65, 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(14, -10, 4.5, 0, Math.PI * 2);
      ctx.arc(14, 10, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'abysmal_necromancer') {
      // BOSS: Archiliche de las Cenizas
      ctx.strokeStyle = dna ? dna.accentTint : '#a855f7';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 10, time, time + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = shiftHexColor('#3b0764', dna?.primaryHueShift || 0);
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(6, -2, e.radius + 16, 4);
      ctx.fillStyle = '#c084fc';
      ctx.beginPath();
      ctx.arc(e.radius + 22, 0, 6.5 * abyssPulse, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'abysmal_hydra') {
      // BOSS: Hidra de las Tres Fosas (3 cabezas serpentinas)
      for (const offset of [-18, 0, 18]) {
        const sway = Math.sin(time * 5 + offset) * 6;
        ctx.strokeStyle = '#064e3b';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.quadraticCurveTo(e.radius * 0.45, offset + sway, e.radius + 10, offset);
        ctx.stroke();
        ctx.fillStyle = shiftHexColor('#10b981', dna?.primaryHueShift || 0);
        ctx.strokeStyle = dna ? dna.accentTint : '#bef264';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.radius + 12, offset, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = col;
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-4, 0, e.radius * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // BOSS FINAL ABISMAL: Soberano del Ojo Abisal
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + time * 1.4;
        ctx.fillStyle = dna ? dna.accentTint : '#e11d48';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (e.radius + 10), Math.sin(a) * (e.radius + 10), 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#090d16';
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * abyssPulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.ellipse(2, 0, e.radius * 0.48, e.radius * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(2, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (dna && e.hitT <= 0) {
      drawProyectoNPatternOverlay(ctx, e.radius * 0.82, e.radius * 0.76, dna);
      drawProyectoNCrestOverlay(ctx, e.radius * 0.82, e.radius * 0.76, dna);
      drawProyectoNScarAndBiolum(ctx, e.radius * 0.82, e.radius * 0.76, dna, time, e.id);
    }
    ctx.restore();
  } else if (
    e.kind === 'island_raptor' ||
    e.kind === 'magma_golem' ||
    e.kind === 'frost_yeti' ||
    e.kind === 'jungle_hydra' ||
    e.kind === 'sand_basilisk' ||
    e.kind === 'dna_chimera'
  ) {
    // Proyecto N Procedural Island Monsters — Unique morphology, tail, eyes, aura, crests, patterns & dual hue shift
    const monMorph = getDnaBodyAspect(dna);
    const secCol = e.hitT > 0 ? '#ffffff' : dna ? shiftHexColor(e.color, dna.secondaryHueShift) : e.color;
    const accent = dna ? dna.accentTint : '#fbbf24';
    ctx.save();
    ctx.rotate(ang);
    ctx.scale(dnaScale * monMorph.sx, dnaScale * monMorph.sy);
    if (dna && e.hitT <= 0) {
      drawProyectoNBackMorph(ctx, e.radius * 0.9, e.radius * 0.78, dna, time, e.id, e.color);
    }

    if (e.kind === 'island_raptor') {
      // Feathered/crested pack predator with sickle claws & slashing tail
      ctx.fillStyle = secCol;
      ctx.beginPath();
      ctx.moveTo(4, -e.radius * 0.55);
      ctx.lineTo(-4, -e.radius * 1.18);
      ctx.lineTo(-8, -e.radius * 0.48);
      ctx.moveTo(4, e.radius * 0.55);
      ctx.lineTo(-4, e.radius * 1.18);
      ctx.lineTo(-8, e.radius * 0.48);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, e.radius * 1.08, e.radius * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Snout + sickle fangs
      ctx.fillStyle = secCol;
      ctx.beginPath();
      ctx.moveTo(e.radius * 0.65, -e.radius * 0.35);
      ctx.lineTo(e.radius * 1.45, 0);
      ctx.lineTo(e.radius * 0.65, e.radius * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(e.radius * 0.8, -3.5, 2.5, 2);
      ctx.fillRect(e.radius * 0.8, 1.5, 2.5, 2);
    } else if (e.kind === 'magma_golem') {
      // Jagged basalt stone torso with molten magma veins & heavy fists
      ctx.fillStyle = e.hitT > 0 ? '#ffffff' : shiftHexColor('#292524', dna?.primaryHueShift || 0);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const r = k % 2 === 0 ? e.radius : e.radius * 0.82;
        if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Lava fissures & fists
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-9, -8);
      ctx.lineTo(8, 7);
      ctx.moveTo(-8, 9);
      ctx.lineTo(8, -7);
      ctx.stroke();
      ctx.fillStyle = secCol;
      ctx.beginPath();
      ctx.arc(e.radius * 0.72, -e.radius * 0.72, e.radius * 0.34, 0, Math.PI * 2);
      ctx.arc(e.radius * 0.72, e.radius * 0.72, e.radius * 0.34, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'frost_yeti') {
      // Hulking glacial yeti with frost fur & ice horns
      ctx.fillStyle = col;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, e.radius * 0.88, e.radius * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = secCol;
      ctx.beginPath();
      ctx.arc(e.radius * 0.65, -e.radius * 0.75, e.radius * 0.34, 0, Math.PI * 2);
      ctx.arc(e.radius * 0.65, e.radius * 0.75, e.radius * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(e.radius * 0.42, -5, 3, 2.5);
      ctx.fillRect(e.radius * 0.42, 2.5, 3, 2.5);
    } else if (e.kind === 'jungle_hydra') {
      // Multi-headed primal jungle hydra
      for (const offset of [-13, 0, 13]) {
        const sway = Math.sin(time * 5.2 + offset + e.id) * 4.5;
        ctx.strokeStyle = shiftHexColor('#14532d', dna?.primaryHueShift || 0);
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.quadraticCurveTo(e.radius * 0.45, offset + sway, e.radius * 0.95, offset);
        ctx.stroke();
        ctx.fillStyle = secCol;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(e.radius * 1.02, offset, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = col;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-4, 0, e.radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (e.kind === 'sand_basilisk') {
      // Segmented desert basilisk with flared hood
      for (let s = 3; s >= 0; s--) {
        const sx = -s * (e.radius * 0.5);
        const sy = Math.sin(time * 7 + s * 0.9 + e.id) * 6;
        const sr = e.radius * (0.95 - s * 0.16);
        ctx.fillStyle = e.hitT > 0 ? '#ffffff' : s % 2 === 0 ? col : secCol;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // Flared desert hood & fangs
      ctx.fillStyle = secCol;
      ctx.beginPath();
      ctx.ellipse(e.radius * 0.35, 0, e.radius * 0.48, e.radius * 0.98, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(e.radius * 0.65, -4, 4, 2);
      ctx.fillRect(e.radius * 0.65, 2, 4, 2);
    } else {
      // dna_chimera: Apex Proyecto N Chimera (wings + armored mane + triple eyes + scorpion tail)
      ctx.fillStyle = secCol;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(2, -e.radius * 0.5);
      ctx.lineTo(-e.radius * 0.55, -e.radius * 1.45);
      ctx.lineTo(-e.radius * 0.75, -e.radius * 0.45);
      ctx.moveTo(2, e.radius * 0.5);
      ctx.lineTo(-e.radius * 0.55, e.radius * 1.45);
      ctx.lineTo(-e.radius * 0.75, e.radius * 0.45);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = col;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, e.radius * 0.98, e.radius * 0.84, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(e.radius * 0.58, -4.5, 2.6, 0, Math.PI * 2);
      ctx.arc(e.radius * 0.58, 4.5, 2.6, 0, Math.PI * 2);
      ctx.arc(e.radius * 0.76, 0, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    if (dna && e.hitT <= 0) {
      drawProyectoNPatternOverlay(ctx, e.radius * 0.85, e.radius * 0.72, dna);
      drawProyectoNCrestOverlay(ctx, e.radius * 0.85, e.radius * 0.72, dna);
      drawProyectoNScarAndBiolum(ctx, e.radius * 0.85, e.radius * 0.72, dna, time, e.id);
      drawProyectoNEyesOverlay(ctx, e.radius * 0.65, e.radius * 0.28, dna);
    }
    ctx.restore();
  } else {
    const pulse = 1 + Math.sin(time * 6 + e.id) * 0.14;
    ctx.save();
    if (dnaScale !== 1) ctx.scale(dnaScale, dnaScale);
    ctx.strokeStyle = dna ? dna.accentTint : 'rgba(216, 180, 254, 0.7)';
    ctx.lineWidth = 2;
    for (let t = 0; t < 5; t++) {
      const a = (t / 5) * Math.PI * 2 + time;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (e.radius + 8), Math.sin(a) * (e.radius + 8));
      ctx.stroke();
    }
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(0, 0, e.radius * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(0, 0, e.radius * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (dna && e.hitT <= 0) {
      drawProyectoNPatternOverlay(ctx, e.radius * 0.85, e.radius * 0.85, dna);
      drawProyectoNScarAndBiolum(ctx, e.radius * 0.85, e.radius * 0.85, dna, time, e.id);
    }
    ctx.restore();
  }

  // Crowd Control State Visual Overlays (Devil Fruit Ice Freeze / Shock Stun / Gravity Slow)
  if ((e.freezeTimer || 0) > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(103, 232, 249, 0.36)';
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.2;
      const rx = Math.cos(a) * (e.radius + 7);
      const ry = Math.sin(a) * (e.radius + 7);
      if (k === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  if ((e.slowTimer || 0) > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.8)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, e.radius + 9, time * 2, time * 2 + Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if ((e.stunTimer || 0) > 0) {
    ctx.save();
    ctx.fillStyle = '#fde047';
    for (let s = 0; s < 3; s++) {
      const sa = time * 6 + (s * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(sa) * (e.radius * 0.75), -e.radius - 4 + Math.sin(sa) * 3, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const barW = e.isLeviathan ? (e.leviathanStage === 'elder' ? 240 : 140) : e.isBoss ? 72 : e.isSemiBoss ? 52 : 34;
  const barY = -e.radius - 14;
  ctx.fillStyle = 'rgba(4, 14, 23, 0.85)';
  ctx.fillRect(-barW / 2 - 1, barY - 1, barW + 2, 6);
  ctx.fillStyle = e.kind.startsWith('abysmal_')
    ? e.isBoss
      ? '#e879f9'
      : '#22d3ee'
    : e.isBandit
      ? '#fb7185'
      : e.isZombie
        ? '#a3e635'
        : e.isHacker
          ? '#22d3ee'
          : e.isLeviathan
            ? e.leviathanStage === 'elder'
              ? '#f43f5e'
              : '#22d3ee'
            : '#fbbf24';
  ctx.fillRect(-barW / 2, barY, barW * Math.max(0, e.hp / e.maxHp), 4);

  if (e.stolenBag) {
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.fillText('¡LADRÓN!', 0, barY - 5);
  } else if (e.isLeviathan) {
    const stage = e.leviathanStage || (e.radius >= 600 ? 'elder' : e.radius >= 280 ? 'adult' : 'baby');
    ctx.font = stage === 'elder' ? '800 13px "Outfit", sans-serif' : '700 11px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = e.provoked || stage === 'elder' ? '#fb7185' : stage === 'baby' ? '#7dd3fc' : '#67e8f9';
    ctx.fillText(
      e.swallowTargetIslandId
        ? '⚠ REY DEL MAR DEVORANDO ISLA'
        : stage === 'elder'
          ? '☠ REY DEL MAR ANCIANO (BUQUE NUCLEAR REQUERIDO)'
          : stage === 'baby' && !e.provoked
            ? 'REY DEL MAR CRÍA · PACÍFICO'
            : e.provoked
              ? '☠ REY DEL MAR ADULTO ENFURECIDO'
              : 'REY DEL MAR ADULTO · HOSTIL',
      0,
      barY - 6
    );
  } else if (
    e.isBoss ||
    e.isSemiBoss ||
    e.isHacker ||
    e.kind === 'rev_raider' ||
    e.kind === 'rev_commander' ||
    e.kind === 'marine_patrol' ||
    e.kind === 'marine_captain' ||
    e.kind === 'marine_vice_admiral' ||
    e.kind === 'marine_admiral' ||
    e.kind === 'marine_fleet_admiral' ||
    e.kind === 'gov_agent' ||
    e.kind === 'cross_guild_enforcer' ||
    e.kind === 'bounty_hunter'
  ) {
    ctx.font = e.isBoss ? '800 11px "Outfit", sans-serif' : '700 10px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle =
      e.kind === 'rev_commander'
        ? '#fde047'
        : e.kind === 'rev_raider'
          ? '#6ee7b7'
          : e.kind === 'gov_agent' || e.kind === 'marine_fleet_admiral' || e.kind === 'bounty_hunter'
            ? '#fde68a'
            : e.kind === 'marine_admiral' || e.kind === 'cross_guild_enforcer'
              ? '#fda4af'
              : e.kind === 'marine_patrol' || e.kind === 'marine_captain' || e.kind === 'marine_vice_admiral'
                ? '#93c5fd'
                : e.kind.startsWith('abysmal_')
                  ? e.isBoss
                    ? '#f0abfc'
                    : '#67e8f9'
                  : e.isHacker
                    ? '#67e8f9'
                    : '#fda4af';
    ctx.fillText(
      e.kind.startsWith('abysmal_')
        ? `${e.isBoss ? '☠ BOSS ABISMAL' : '◆ SEMI-BOSS'} · ${e.name}`
        : e.name,
      0,
      barY - 5
    );
  }

  ctx.restore();
}

function drawDrop(ctx: CanvasRenderingContext2D, drop: FloatingDrop, time: number): void {
  const pulse = Math.sin(time * 4 + drop.bob) * 2.5;
  ctx.save();
  if (typeof drop.age === 'number' && typeof drop.maxAge === 'number' && drop.maxAge > 0) {
    const rem = drop.maxAge - drop.age;
    if (rem < 1.2) {
      ctx.globalAlpha = Math.max(0.15, Math.min(1, rem / 1.2));
    }
  }
  ctx.translate(drop.x, drop.y + pulse);

  ctx.fillStyle = `${drop.color}28`;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();

  const k = drop.resourceKey;
  if (k === 'mad') {
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(-10, -4.5, 20, 9, 2);
    ctx.fill();
    ctx.stroke();
  } else if (k === 'cht') {
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? 9 : 6;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (k === 'agu') {
    ctx.fillStyle = '#0ea5e9';
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(9, 1, 0, 9);
    ctx.quadraticCurveTo(-9, 1, 0, -10);
    ctx.fill();
    ctx.stroke();
  } else if (k === 'pez') {
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#854d0e';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(-2, 0, 8, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(11, -5);
    ctx.lineTo(11, 5);
    ctx.closePath();
    ctx.fill();
  } else if (k === 'oro') {
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-8, -5, 16, 10, 2);
    ctx.fill();
    ctx.stroke();
  } else if (k === 'car') {
    ctx.fillStyle = '#1c1917';
    ctx.strokeStyle = '#78716c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (k === 'hie') {
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-8, -4, 16, 8);
    ctx.strokeRect(-8, -4, 16, 8);
  } else if (k === 'tec') {
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.6;
    ctx.fillRect(-8, -6, 16, 12);
    ctx.strokeRect(-8, -6, 16, 12);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(-3, -2, 6, 4);
  } else if (k === 'tit') {
    ctx.fillStyle = '#3b82f6';
    ctx.strokeStyle = '#dbeafe';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-9, 4);
    ctx.lineTo(-5, -5);
    ctx.lineTo(9, -5);
    ctx.lineTo(5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (k === 'cri') {
    ctx.fillStyle = '#c084fc';
    ctx.strokeStyle = '#f5d0fe';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (k === 'veg') {
    ctx.fillStyle = '#22c55e';
    ctx.strokeStyle = '#bbf7d0';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 1, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(-2, 2, 3, 0, Math.PI * 2);
    ctx.arc(3, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (drop.kind === 'devil_fruit') {
    const dfKind = drop.devilFruitKind || 'onda';
    const bodyColor =
      dfKind === 'hielo' ? '#0ea5e9' : dfKind === 'gravedad' ? '#7e22ce' : '#ea580c';
    const rimColor =
      dfKind === 'hielo' ? '#e0f2fe' : dfKind === 'gravedad' ? '#f5d0fe' : '#fde047';

    const auraR = 16 + Math.sin(time * 7) * 3;
    if (frameLowOverhead) {
      ctx.fillStyle = bodyColor;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else {
      const dfStops =
        dfKind === 'hielo'
          ? DEVIL_FRUIT_GLOW_STOPS.hielo
          : dfKind === 'gravedad'
            ? DEVIL_FRUIT_GLOW_STOPS.gravedad
            : DEVIL_FRUIT_GLOW_STOPS.onda;
      drawCachedRadialGlow(ctx, 0, 0, auraR, 0.15, dfStops);
    }

    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 1, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (dfKind === 'hielo') {
      ctx.moveTo(-4, 1);
      ctx.lineTo(4, 1);
      ctx.moveTo(0, -3);
      ctx.lineTo(0, 5);
    } else {
      ctx.arc(0, 1, 4.5, 0.2, Math.PI * 1.65);
    }
    ctx.stroke();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.quadraticCurveTo(4, -12, 7, -10);
    ctx.stroke();
  } else if (drop.kind === 'pvp_chest') {
    if (drop.floatingOnWater) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.58)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 7, 17 + Math.sin(time * 4) * 1.5, 6.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-14, 3, 28, 6, 2);
      ctx.fill();
      ctx.stroke();
    }
    // Sturdy PvP treasure chest
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-11, -8, 22, 16, 3);
    ctx.fill();
    ctx.stroke();
    // Metal straps & lid seam
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-7, -8, 2.6, 16);
    ctx.fillRect(4.4, -8, 2.6, 16);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(-11, -1, 22, 2);
    // Golden lock
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.roundRect(-2.5, -3, 5, 5.5, 1);
    ctx.fill();
  } else {
    ctx.fillStyle = drop.color;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.font = '700 9px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle =
    drop.kind === 'devil_fruit' ? '#f5d0fe' : drop.kind === 'pvp_chest' ? '#fde047' : '#f8fafc';
  ctx.fillText(drop.label, 0, -14);
  ctx.restore();
}

function drawProjectile(ctx: CanvasRenderingContext2D, proj: ProjectileEntity, time: number): void {
  ctx.save();
  ctx.translate(proj.x, proj.y);
  ctx.rotate(Math.atan2(proj.vy, proj.vx));

  if (proj.kind === 'nuke') {
    ctx.fillStyle = 'rgba(163, 230, 53, 0.35)';
    ctx.beginPath();
    ctx.arc(-8, 0, 12 + Math.sin(time * 24) * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#bef264';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-10, -4.5, 22, 9, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(8, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (proj.kind === 'bomb') {
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 7 + Math.sin(time * 18) * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (proj.kind === 'arrow' || proj.kind === 'harpoon') {
    ctx.strokeStyle = proj.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(7, -3.5);
    ctx.lineTo(7, 3.5);
    ctx.closePath();
    ctx.fill();
  } else if (proj.kind === 'missile') {
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(-9, 0, 3.5 + Math.sin(time * 28) * 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-7, -3, 15, 6, 2);
    ctx.fill();
    ctx.stroke();
  } else if (proj.kind === 'magic') {
    ctx.fillStyle = 'rgba(192, 132, 252, 0.45)';
    ctx.beginPath();
    ctx.arc(0, 0, 10 + Math.sin(time * 20) * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = proj.color;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = proj.color;
    ctx.beginPath();
    ctx.roundRect(-6, -2.5, 12, 5, 2.5);
    ctx.fill();
  }

  ctx.restore();
}

function drawComicBubble(ctx: CanvasRenderingContext2D, c: ComicBubble): void {
  ctx.save();
  ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
  let textW = COMIC_TEXT_WIDTH_CACHE.get(c.text);
  if (textW === undefined) {
    textW = ctx.measureText(c.text).width;
    if (COMIC_TEXT_WIDTH_CACHE.size >= 256) {
      const first = COMIC_TEXT_WIDTH_CACHE.keys().next().value;
      if (first !== undefined) COMIC_TEXT_WIDTH_CACHE.delete(first);
    }
    COMIC_TEXT_WIDTH_CACHE.set(c.text, textW);
  }
  const w = Math.min(265, textW + 18);
  const h = 24;
  const bx = c.x - w / 2;
  const by = c.y - 38;

  ctx.globalAlpha = Math.max(0, Math.min(1, c.life * 1.5));
  ctx.fillStyle = 'rgba(10, 26, 42, 0.94)';
  ctx.strokeStyle = c.color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, 8);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(c.text, c.x, by + 16, w - 12);
  ctx.restore();
}



import { computeNpcProyectoNPersonality, type NpcProyectoNPersonality } from './proyectoNDna';
import type { IslandEntity, IslandStructure, PersistentState } from './types';

export type ZoneInstanceKind = 'puerto' | 'pueblo' | 'reino' | 'imperio';
export type InteriorInstanceKind = 'house' | 'barracks' | 'blacksmith' | 'market';
export type InstanceSpaceKind = ZoneInstanceKind | InteriorInstanceKind;

export interface InstanceReturnAnchor {
  mode: 'world' | 'zone';
  worldX: number;
  worldY: number;
  islandId: string;
  islandName: string;
  zoneSnapshot?: {
    zoneKind: ZoneInstanceKind;
    islandId: string;
    islandName: string;
    biome: string;
    returnX: number;
    returnY: number;
    worldX: number;
    worldY: number;
  };
}

export interface InstanceProp {
  id: string;
  kind:
    | 'crate'
    | 'barrel'
    | 'lantern'
    | 'fountain'
    | 'stall'
    | 'planter'
    | 'pier_post'
    | 'banner'
    | 'bed'
    | 'table'
    | 'rug'
    | 'hearth'
    | 'anvil'
    | 'furnace'
    | 'weapon_rack'
    | 'dummy'
    | 'strategy_table'
    | 'counter'
    | 'monument';
  x: number;
  y: number;
  w: number;
  h: number;
  solid: boolean;
  color: string;
  accent?: string;
  label?: string;
}

export interface InstanceBuildingFacade {
  id: string;
  interiorKind: InteriorInstanceKind;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  roofColor: string;
  wallColor: string;
  doorX: number;
  doorY: number;
}

export interface InstancePortal {
  id: string;
  kind: 'exit_world' | 'exit_to_zone' | 'enter_interior';
  label: string;
  x: number;
  y: number;
  radius: number;
  targetInteriorKind?: InteriorInstanceKind;
  targetBuildingLabel?: string;
}

export interface InstanceStation {
  id: string;
  kind: 'rest_bed' | 'forge_anvil' | 'market_ledger' | 'tactical_table' | 'harbor_bell';
  label: string;
  x: number;
  y: number;
  radius: number;
}

export interface InstanceNpcEntity {
  id: string;
  name: string;
  role: 'ciudadano' | 'guardia' | 'mercader' | 'forjador' | 'residente' | 'oficial' | 'tabernero';
  roleLabel: string;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  angle: number;
  gaitPhase: number;
  radius: number;
  color: string;
  hatColor: string;
  moveTimer: number;
  pauseTimer: number;
  barkText: string | null;
  barkTimer: number;
  nextBarkAt: number;
  personality: NpcProyectoNPersonality;
}

export interface ActiveZoneInstance {
  instanceId: string;
  layer: 'zone' | 'interior';
  spaceKind: InstanceSpaceKind;
  title: string;
  subtitle: string;
  islandId: string;
  islandName: string;
  biome: string;
  width: number;
  height: number;
  spawnX: number;
  spawnY: number;
  floorPalette: {
    bg: string;
    primary: string;
    secondary: string;
    accent: string;
    wall: string;
    waterEdge?: boolean;
  };
  props: InstanceProp[];
  buildings: InstanceBuildingFacade[];
  portals: InstancePortal[];
  stations: InstanceStation[];
  npcs: InstanceNpcEntity[];
  returnAnchor: InstanceReturnAnchor;
}

export type InstanceInteractTarget =
  | { kind: 'portal'; portal: InstancePortal; label: string; active: true }
  | { kind: 'npc'; npc: InstanceNpcEntity; label: string; active: true }
  | { kind: 'station'; station: InstanceStation; label: string; active: true }
  | { kind: 'none'; label: string; active: false };

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const FIRST_NAMES = [
  'Mateo',
  'Lucía',
  'Bastián',
  'Clara',
  'Tadeo',
  'Valeria',
  'Bruno',
  'Elena',
  'Gael',
  'Sofía',
  'Hugo',
  'Inés',
  'Marco',
  'Nora',
  'Rocco',
  'Vera',
];

const LAST_NAMES = [
  'Brisa',
  'Marea',
  'Quilla',
  'Yunque',
  'Coral',
  'Timón',
  'Ancla',
  'Faro',
  'Vela',
  'Viento',
  'Roca',
  'Alba',
];

function pickNpcName(seed: string): string {
  const h = hashString(seed);
  return `${FIRST_NAMES[h % FIRST_NAMES.length]} ${LAST_NAMES[(h >>> 5) % LAST_NAMES.length]}`;
}

export function classifyIslandZoneKind(
  island: IslandEntity,
  state: PersistentState,
  triggerSource?: 'village' | 'fishing_post' | 'settlement' | 'marine_hq' | 'kingdom'
): ZoneInstanceKind {
  if (triggerSource === 'fishing_post') return 'puerto';
  if (triggerSource === 'marine_hq' || state.hqIslandId === island.id) return 'imperio';

  let maxSettlementLv = 0;
  let hasHarborStruct = false;
  for (let i = 0; i < state.islandStructures.length; i++) {
    const st = state.islandStructures[i];
    if (st.islandId !== island.id) continue;
    if (st.kind === 'settlement') maxSettlementLv = Math.max(maxSettlementLv, st.level || 1);
    if (st.kind === 'patrol_dock') hasHarborStruct = true;
  }

  if (maxSettlementLv >= 3) return 'imperio';
  if (island.kingdomId || maxSettlementLv === 2) return 'reino';

  const hasFishingNode = island.nodes.some((n) => n.kind === 'fishing_post');
  const lowName = island.name.toLowerCase();
  if (
    hasHarborStruct ||
    (hasFishingNode && (lowName.includes('puerto') || lowName.includes('cala') || lowName.includes('muelle') || island.biome === 'tropical'))
  ) {
    return 'puerto';
  }

  return 'pueblo';
}

export function getZoneKindDisplayLabel(kind: InstanceSpaceKind): string {
  switch (kind) {
    case 'puerto':
      return 'Puerto Libre';
    case 'pueblo':
      return 'Pueblo Isleño';
    case 'reino':
      return 'Reino Soberano';
    case 'imperio':
      return 'Ciudadela Imperial';
    case 'house':
      return 'Vivienda Interior';
    case 'barracks':
      return 'Cuartel de Guardia';
    case 'blacksmith':
      return 'Herrería y Forja';
    case 'market':
      return 'Mercado y Taberna';
  }
}

function createInstanceNpc(params: {
  id: string;
  role: InstanceNpcEntity['role'];
  roleLabel: string;
  spaceKind: InstanceSpaceKind;
  x: number;
  y: number;
  color: string;
  hatColor: string;
  worldSeed: number;
}): InstanceNpcEntity {
  const personality = computeNpcProyectoNPersonality({
    npcId: params.id,
    role: params.role,
    spaceKind: params.spaceKind,
    worldSeed: params.worldSeed,
  });
  const h = hashString(`${params.id}|${params.worldSeed}`);
  return {
    id: params.id,
    name: pickNpcName(`${params.id}|${params.worldSeed}`),
    role: params.role,
    roleLabel: params.roleLabel,
    x: params.x,
    y: params.y,
    homeX: params.x,
    homeY: params.y,
    vx: 0,
    vy: 0,
    angle: ((h % 628) / 100),
    gaitPhase: (h % 100) * 0.06,
    radius: 13,
    color: params.color,
    hatColor: params.hatColor,
    moveTimer: 1.2 + (h % 3) * 0.8,
    pauseTimer: (h % 2) * 1.1,
    barkText: null,
    barkTimer: 0,
    nextBarkAt: 2.5 + (h % 7),
    personality,
  };
}

export function buildZoneInstance(params: {
  island: IslandEntity;
  zoneKind: ZoneInstanceKind;
  worldSeed: number;
  returnWorldX: number;
  returnWorldY: number;
}): ActiveZoneInstance {
  const { island, zoneKind, worldSeed, returnWorldX, returnWorldY } = params;
  const width = zoneKind === 'imperio' ? 1120 : zoneKind === 'reino' ? 1040 : 960;
  const height = zoneKind === 'imperio' ? 820 : zoneKind === 'reino' ? 760 : 700;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const instanceId = `zone:${zoneKind}:${island.id}`;

  const paletteMap: Record<ZoneInstanceKind, ActiveZoneInstance['floorPalette']> = {
    puerto: {
      bg: '#082538',
      primary: '#7c532e',
      secondary: '#5b3c20',
      accent: '#38bdf8',
      wall: '#334155',
      waterEdge: true,
    },
    pueblo: {
      bg: '#1c2b21',
      primary: '#4b5544',
      secondary: '#6b5b45',
      accent: '#fbbf24',
      wall: '#475569',
    },
    reino: {
      bg: '#1b1d33',
      primary: '#64748b',
      secondary: '#475569',
      accent: '#e11d48',
      wall: '#312e81',
    },
    imperio: {
      bg: '#121826',
      primary: '#334155',
      secondary: '#1e293b',
      accent: '#f59e0b',
      wall: '#0f172a',
    },
  };

  const buildings: InstanceBuildingFacade[] = [
    {
      id: `${instanceId}:b_house`,
      interiorKind: 'house',
      label: zoneKind === 'imperio' ? 'Residencia Noble' : 'Casa Costera',
      x: 150,
      y: 120,
      w: 154,
      h: 108,
      roofColor: zoneKind === 'imperio' ? '#7c2d12' : zoneKind === 'reino' ? '#881337' : '#92400e',
      wallColor: '#e2e8f0',
      doorX: 227,
      doorY: 236,
    },
    {
      id: `${instanceId}:b_blacksmith`,
      interiorKind: 'blacksmith',
      label: zoneKind === 'puerto' ? 'Herrería del Muelle' : 'Herrería Local',
      x: width - 310,
      y: 120,
      w: 162,
      h: 108,
      roofColor: '#374151',
      wallColor: '#94a3b8',
      doorX: width - 229,
      doorY: 236,
    },
    {
      id: `${instanceId}:b_market`,
      interiorKind: 'market',
      label: zoneKind === 'puerto' ? 'Taberna y Lonja' : 'Mercado Central',
      x: 150,
      y: height - 295,
      w: 168,
      h: 108,
      roofColor: '#b45309',
      wallColor: '#fde68a',
      doorX: 234,
      doorY: height - 179,
    },
    {
      id: `${instanceId}:b_barracks`,
      interiorKind: 'barracks',
      label: zoneKind === 'imperio' ? 'Bastión Imperial' : zoneKind === 'reino' ? 'Cuartel Real' : 'Puesto de Guardia',
      x: width - 318,
      y: height - 295,
      w: 170,
      h: 108,
      roofColor: zoneKind === 'imperio' ? '#1e3a8a' : '#1d4ed8',
      wallColor: '#cbd5e1',
      doorX: width - 233,
      doorY: height - 179,
    },
  ];

  const portals: InstancePortal[] = [
    {
      id: `${instanceId}:exit_gate`,
      kind: 'exit_world',
      label: 'Salir al Mundo Base',
      x: cx,
      y: height - 48,
      radius: 42,
    },
    ...buildings.map((b) => ({
      id: `${b.id}:portal`,
      kind: 'enter_interior' as const,
      label: `Entrar: ${b.label}`,
      x: b.doorX,
      y: b.doorY + 12,
      radius: 34,
      targetInteriorKind: b.interiorKind,
      targetBuildingLabel: b.label,
    })),
  ];

  const props: InstanceProp[] = [
    {
      id: 'plaza_center',
      kind: zoneKind === 'imperio' || zoneKind === 'reino' ? 'fountain' : zoneKind === 'puerto' ? 'monument' : 'fountain',
      x: cx - 34,
      y: cy - 34,
      w: 68,
      h: 68,
      solid: true,
      color: zoneKind === 'imperio' ? '#f59e0b' : '#38bdf8',
      label: zoneKind === 'imperio' ? 'Obelisco Imperial' : zoneKind === 'puerto' ? 'Rosa de los Vientos' : 'Fuente Central',
    },
    { id: 'st_1', kind: 'stall', x: cx - 135, y: cy - 110, w: 62, h: 34, solid: true, color: '#d97706', accent: '#fef3c7' },
    { id: 'st_2', kind: 'stall', x: cx + 75, y: cy - 110, w: 62, h: 34, solid: true, color: '#0ea5e9', accent: '#e0f2fe' },
    { id: 'cr_1', kind: 'crate', x: 76, y: cy - 30, w: 32, h: 32, solid: true, color: '#92400e' },
    { id: 'br_1', kind: 'barrel', x: 76, y: cy + 16, w: 26, h: 26, solid: true, color: '#78350f' },
    { id: 'cr_2', kind: 'crate', x: width - 112, y: cy - 20, w: 34, h: 34, solid: true, color: '#92400e' },
    { id: 'ln_1', kind: 'lantern', x: cx - 72, y: height - 96, w: 18, h: 18, solid: false, color: '#fde047' },
    { id: 'ln_2', kind: 'lantern', x: cx + 54, y: height - 96, w: 18, h: 18, solid: false, color: '#fde047' },
    { id: 'ln_3', kind: 'lantern', x: cx - 72, y: 120, w: 18, h: 18, solid: false, color: '#fde047' },
    { id: 'ln_4', kind: 'lantern', x: cx + 54, y: 120, w: 18, h: 18, solid: false, color: '#fde047' },
  ];

  if (zoneKind === 'puerto') {
    props.push(
      { id: 'pier_1', kind: 'pier_post', x: cx - 190, y: 42, w: 20, h: 20, solid: true, color: '#92400e' },
      { id: 'pier_2', kind: 'pier_post', x: cx + 170, y: 42, w: 20, h: 20, solid: true, color: '#92400e' },
      { id: 'pier_3', kind: 'barrel', x: cx + 140, y: 66, w: 24, h: 24, solid: true, color: '#78350f' }
    );
  } else {
    props.push(
      { id: 'ban_1', kind: 'banner', x: cx - 110, y: 74, w: 24, h: 42, solid: false, color: paletteMap[zoneKind].accent },
      { id: 'ban_2', kind: 'banner', x: cx + 86, y: 74, w: 24, h: 42, solid: false, color: paletteMap[zoneKind].accent },
      { id: 'plt_1', kind: 'planter', x: 74, y: 132, w: 34, h: 34, solid: true, color: '#15803d' },
      { id: 'plt_2', kind: 'planter', x: width - 108, y: 132, w: 34, h: 34, solid: true, color: '#15803d' }
    );
  }

  const stations: InstanceStation[] = [
    {
      id: `${instanceId}:bell`,
      kind: 'harbor_bell',
      label: zoneKind === 'puerto' ? 'Campana del Muelle (+Moral)' : 'Pregonero de Plaza (+Moral)',
      x: cx,
      y: cy + 72,
      radius: 36,
    },
  ];

  const npcs: InstanceNpcEntity[] = [
    createInstanceNpc({
      id: `${instanceId}:npc_guard_gate`,
      role: 'guardia',
      roleLabel: zoneKind === 'imperio' ? 'Centinela Imperial' : zoneKind === 'reino' ? 'Guardia Real' : 'Vigilante del Portón',
      spaceKind: zoneKind,
      x: cx - 86,
      y: height - 118,
      color: zoneKind === 'imperio' ? '#f59e0b' : '#3b82f6',
      hatColor: '#1e3a8a',
      worldSeed,
    }),
    createInstanceNpc({
      id: `${instanceId}:npc_merchant`,
      role: 'mercader',
      roleLabel: zoneKind === 'puerto' ? 'Consignatario del Muelle' : 'Mercader de Plaza',
      spaceKind: zoneKind,
      x: cx - 95,
      y: cy - 48,
      color: '#10b981',
      hatColor: '#92400e',
      worldSeed,
    }),
    createInstanceNpc({
      id: `${instanceId}:npc_citizen_1`,
      role: 'ciudadano',
      roleLabel: zoneKind === 'puerto' ? 'Marinero Franco' : 'Habitante Local',
      spaceKind: zoneKind,
      x: cx + 102,
      y: cy - 30,
      color: '#38bdf8',
      hatColor: '#0369a1',
      worldSeed,
    }),
    createInstanceNpc({
      id: `${instanceId}:npc_citizen_2`,
      role: zoneKind === 'imperio' || zoneKind === 'reino' ? 'oficial' : 'tabernero',
      roleLabel: zoneKind === 'imperio' ? 'Intendente Imperial' : zoneKind === 'reino' ? 'Heraldo del Reino' : 'Posadero',
      spaceKind: zoneKind,
      x: cx + 18,
      y: 120,
      color: '#fb923c',
      hatColor: '#7c2d12',
      worldSeed,
    }),
  ];

  return {
    instanceId,
    layer: 'zone',
    spaceKind: zoneKind,
    title: `${getZoneKindDisplayLabel(zoneKind)} · ${island.name}`,
    subtitle: `Distrito aislado de ${island.name} · Puertas interiores activas`,
    islandId: island.id,
    islandName: island.name,
    biome: island.biome,
    width,
    height,
    spawnX: cx,
    spawnY: height - 108,
    floorPalette: paletteMap[zoneKind],
    props,
    buildings,
    portals,
    stations,
    npcs,
    returnAnchor: {
      mode: 'world',
      worldX: returnWorldX,
      worldY: returnWorldY,
      islandId: island.id,
      islandName: island.name,
    },
  };
}

export function buildInteriorInstance(params: {
  interiorKind: InteriorInstanceKind;
  buildingLabel: string;
  islandId: string;
  islandName: string;
  biome: string;
  worldSeed: number;
  returnAnchor: InstanceReturnAnchor;
  slotKey: string;
}): ActiveZoneInstance {
  const { interiorKind, buildingLabel, islandId, islandName, biome, worldSeed, returnAnchor, slotKey } = params;
  const width = interiorKind === 'barracks' || interiorKind === 'market' ? 680 : 600;
  const height = interiorKind === 'barracks' || interiorKind === 'market' ? 500 : 450;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const instanceId = `interior:${interiorKind}:${islandId}:${slotKey}`;

  const palettes: Record<InteriorInstanceKind, ActiveZoneInstance['floorPalette']> = {
    house: { bg: '#1e1610', primary: '#6f4e37', secondary: '#5a3d29', accent: '#f59e0b', wall: '#3b2618' },
    barracks: { bg: '#111827', primary: '#475569', secondary: '#334155', accent: '#60a5fa', wall: '#1e293b' },
    blacksmith: { bg: '#181414', primary: '#3f3f46', secondary: '#27272a', accent: '#fb923c', wall: '#292524' },
    market: { bg: '#1d1810', primary: '#78552b', secondary: '#5c401f', accent: '#fbbf24', wall: '#422c14' },
  };

  const props: InstanceProp[] = [];
  const stations: InstanceStation[] = [];
  const npcs: InstanceNpcEntity[] = [];

  if (interiorKind === 'house') {
    props.push(
      { id: 'rug_h', kind: 'rug', x: cx - 75, y: cy - 30, w: 150, h: 96, solid: false, color: '#991b1b', accent: '#fde68a' },
      { id: 'bed_h', kind: 'bed', x: 70, y: 78, w: 72, h: 46, solid: true, color: '#e2e8f0', accent: '#b91c1c' },
      { id: 'tbl_h', kind: 'table', x: cx - 32, y: cy - 18, w: 64, h: 44, solid: true, color: '#92400e' },
      { id: 'hrt_h', kind: 'hearth', x: width - 134, y: 66, w: 64, h: 40, solid: true, color: '#57534e', accent: '#f97316' }
    );
    stations.push({
      id: `${instanceId}:rest`,
      kind: 'rest_bed',
      label: 'Descansar en Cama (+Energía / +Moral)',
      x: 112,
      y: 136,
      radius: 42,
    });
    npcs.push(
      createInstanceNpc({
        id: `${instanceId}:resident_1`,
        role: 'residente',
        roleLabel: 'Anfitrión del Hogar',
        spaceKind: 'house',
        x: cx + 68,
        y: cy + 8,
        color: '#fbbf24',
        hatColor: '#92400e',
        worldSeed,
      }),
      createInstanceNpc({
        id: `${instanceId}:resident_2`,
        role: 'ciudadano',
        roleLabel: 'Vecino Invitado',
        spaceKind: 'house',
        x: cx - 86,
        y: cy + 36,
        color: '#34d399',
        hatColor: '#065f46',
        worldSeed,
      })
    );
  } else if (interiorKind === 'barracks') {
    props.push(
      { id: 'rug_b', kind: 'rug', x: cx - 90, y: cy - 42, w: 180, h: 110, solid: false, color: '#1e3a8a', accent: '#93c5fd' },
      { id: 'stbl_b', kind: 'strategy_table', x: cx - 44, y: cy - 26, w: 88, h: 52, solid: true, color: '#1e40af', accent: '#38bdf8' },
      { id: 'wr_1', kind: 'weapon_rack', x: 74, y: 74, w: 72, h: 28, solid: true, color: '#78350f', accent: '#cbd5e1' },
      { id: 'wr_2', kind: 'weapon_rack', x: width - 146, y: 74, w: 72, h: 28, solid: true, color: '#78350f', accent: '#cbd5e1' },
      { id: 'dum_1', kind: 'dummy', x: 102, y: cy + 40, w: 32, h: 32, solid: true, color: '#d97706' }
    );
    stations.push({
      id: `${instanceId}:tactical`,
      kind: 'tactical_table',
      label: 'Mesa Táctica (+Fama / +Moral)',
      x: cx,
      y: cy + 38,
      radius: 42,
    });
    npcs.push(
      createInstanceNpc({
        id: `${instanceId}:officer`,
        role: 'oficial',
        roleLabel: 'Oficial de Guarnición',
        spaceKind: 'barracks',
        x: cx - 88,
        y: cy - 36,
        color: '#60a5fa',
        hatColor: '#1e3a8a',
        worldSeed,
      }),
      createInstanceNpc({
        id: `${instanceId}:guard_int`,
        role: 'guardia',
        roleLabel: 'Soldado de Turno',
        spaceKind: 'barracks',
        x: width - 132,
        y: cy + 16,
        color: '#38bdf8',
        hatColor: '#0f172a',
        worldSeed,
      })
    );
  } else if (interiorKind === 'blacksmith') {
    props.push(
      { id: 'furn_f', kind: 'furnace', x: cx - 52, y: 66, w: 104, h: 48, solid: true, color: '#44403c', accent: '#f97316' },
      { id: 'anv_f', kind: 'anvil', x: cx - 20, y: cy - 16, w: 40, h: 32, solid: true, color: '#334155', accent: '#94a3b8' },
      { id: 'bar_f', kind: 'barrel', x: 78, y: 92, w: 28, h: 28, solid: true, color: '#0369a1' },
      { id: 'wr_f', kind: 'weapon_rack', x: width - 148, y: 92, w: 68, h: 28, solid: true, color: '#78350f', accent: '#e2e8f0' }
    );
    stations.push({
      id: `${instanceId}:anvil`,
      kind: 'forge_anvil',
      label: 'Yunque Maestro (Afilar / Reparar Casco)',
      x: cx,
      y: cy + 28,
      radius: 44,
    });
    npcs.push(
      createInstanceNpc({
        id: `${instanceId}:smith`,
        role: 'forjador',
        roleLabel: 'Maestro Forjador',
        spaceKind: 'blacksmith',
        x: cx + 74,
        y: cy - 22,
        color: '#fb923c',
        hatColor: '#451a03',
        worldSeed,
      }),
      createInstanceNpc({
        id: `${instanceId}:apprentice`,
        role: 'ciudadano',
        roleLabel: 'Aprendiz de Fragua',
        spaceKind: 'blacksmith',
        x: 112,
        y: cy + 36,
        color: '#fbbf24',
        hatColor: '#78350f',
        worldSeed,
      })
    );
  } else {
    props.push(
      { id: 'ctr_m', kind: 'counter', x: 96, y: 120, w: 196, h: 34, solid: true, color: '#92400e', accent: '#fde68a' },
      { id: 'tbl_m1', kind: 'table', x: width - 190, y: 132, w: 64, h: 44, solid: true, color: '#78350f' },
      { id: 'tbl_m2', kind: 'table', x: width - 190, y: cy + 48, w: 64, h: 44, solid: true, color: '#78350f' },
      { id: 'bar_m', kind: 'barrel', x: 82, y: 74, w: 28, h: 28, solid: true, color: '#b45309' },
      { id: 'crt_m', kind: 'crate', x: 122, y: 74, w: 30, h: 30, solid: true, color: '#92400e' }
    );
    stations.push({
      id: `${instanceId}:ledger`,
      kind: 'market_ledger',
      label: 'Mostrador Comercial (+Oro / Provisiones)',
      x: 194,
      y: 168,
      radius: 42,
    });
    npcs.push(
      createInstanceNpc({
        id: `${instanceId}:keeper`,
        role: 'tabernero',
        roleLabel: 'Tabernero / Mercader',
        spaceKind: 'market',
        x: 194,
        y: 92,
        color: '#fbbf24',
        hatColor: '#78350f',
        worldSeed,
      }),
      createInstanceNpc({
        id: `${instanceId}:patron`,
        role: 'ciudadano',
        roleLabel: 'Parroquiano',
        spaceKind: 'market',
        x: width - 150,
        y: cy + 16,
        color: '#34d399',
        hatColor: '#065f46',
        worldSeed,
      })
    );
  }

  const exitLabel =
    returnAnchor.mode === 'zone' && returnAnchor.zoneSnapshot
      ? `Salir a ${returnAnchor.zoneSnapshot.islandName}`
      : 'Salir al Mundo Base';

  const portals: InstancePortal[] = [
    {
      id: `${instanceId}:exit`,
      kind: returnAnchor.mode === 'zone' ? 'exit_to_zone' : 'exit_world',
      label: exitLabel,
      x: cx,
      y: height - 42,
      radius: 38,
    },
  ];

  return {
    instanceId,
    layer: 'interior',
    spaceKind: interiorKind,
    title: `${buildingLabel} · ${islandName}`,
    subtitle: `${getZoneKindDisplayLabel(interiorKind)} · Interior aislado`,
    islandId,
    islandName,
    biome,
    width,
    height,
    spawnX: cx,
    spawnY: height - 92,
    floorPalette: palettes[interiorKind],
    props,
    buildings: [],
    portals,
    stations,
    npcs,
    returnAnchor,
  };
}

export function resolveInstanceCollisions(
  x: number,
  y: number,
  radius: number,
  inst: ActiveZoneInstance
): { x: number; y: number } {
  const wallPad = inst.layer === 'interior' ? 48 : 54;
  let nx = Math.max(wallPad + radius, Math.min(inst.width - wallPad - radius, x));
  let ny = Math.max(wallPad + radius, Math.min(inst.height - wallPad - radius, y));

  const pushOutRect = (rx: number, ry: number, rw: number, rh: number) => {
    const closestX = Math.max(rx, Math.min(nx, rx + rw));
    const closestY = Math.max(ry, Math.min(ny, ry + rh));
    const dx = nx - closestX;
    const dy = ny - closestY;
    const distSq = dx * dx + dy * dy;
    if (distSq < radius * radius) {
      if (distSq > 0.0001) {
        const d = Math.sqrt(distSq);
        const push = radius - d;
        nx += (dx / d) * push;
        ny += (dy / d) * push;
      } else {
        nx += radius;
      }
    }
  };

  for (let i = 0; i < inst.props.length; i++) {
    const p = inst.props[i];
    if (!p.solid) continue;
    pushOutRect(p.x, p.y, p.w, p.h);
  }
  for (let i = 0; i < inst.buildings.length; i++) {
    const b = inst.buildings[i];
    pushOutRect(b.x, b.y, b.w, b.h);
  }

  return { x: nx, y: ny };
}

export function stepInstanceNpcs(inst: ActiveZoneInstance, dt: number): void {
  for (let i = 0; i < inst.npcs.length; i++) {
    const npc = inst.npcs[i];

    // Personality-driven ambient speech barks
    if (npc.barkTimer > 0) {
      npc.barkTimer = Math.max(0, npc.barkTimer - dt);
      if (npc.barkTimer <= 0) npc.barkText = null;
    } else {
      npc.nextBarkAt -= dt;
      if (npc.nextBarkAt <= 0 && npc.personality.idleBarks.length > 0) {
        const idx = Math.floor((npc.x + npc.y + i * 7 + performance.now() * 0.01) % npc.personality.idleBarks.length);
        npc.barkText = npc.personality.idleBarks[Math.abs(idx)];
        npc.barkTimer = 3.4;
        npc.nextBarkAt = npc.personality.behaviorStyle === 'social' ? 6.5 : 10.5;
      }
    }

    if (npc.pauseTimer > 0) {
      npc.pauseTimer -= dt;
      npc.vx = 0;
      npc.vy = 0;
      if (npc.personality.behaviorStyle === 'vigilant') {
        npc.angle += dt * 0.7;
      }
      continue;
    }

    npc.moveTimer -= dt;
    if (npc.moveTimer <= 0) {
      const style = npc.personality.behaviorStyle;
      const roamR = style === 'vigilant' ? 28 : style === 'ponder' ? 38 : 68;
      const randA = ((Math.sin(npc.x * 13.7 + npc.y * 7.3 + i * 3.1 + performance.now() * 0.002) + 1) * 0.5) * Math.PI * 2;
      const tx = npc.homeX + Math.cos(randA) * roamR;
      const ty = npc.homeY + Math.sin(randA) * roamR;
      const dx = tx - npc.x;
      const dy = ty - npc.y;
      const mag = Math.hypot(dx, dy) || 1;
      const spd = 28 * npc.personality.speedFactor;
      npc.vx = (dx / mag) * spd;
      npc.vy = (dy / mag) * spd;
      npc.angle = Math.atan2(dy, dx);
      npc.moveTimer = 1.6 + (i % 3) * 0.5;
      npc.pauseTimer = style === 'ponder' ? 2.4 : style === 'vigilant' ? 2.0 : 1.1;
    }

    const nextPos = resolveInstanceCollisions(
      npc.x + npc.vx * dt,
      npc.y + npc.vy * dt,
      npc.radius,
      inst
    );
    npc.x = nextPos.x;
    npc.y = nextPos.y;
    if (npc.vx * npc.vx + npc.vy * npc.vy > 25) {
      npc.gaitPhase += dt * 8.5;
    }
  }
}

export function findNearestInstanceInteractTarget(
  px: number,
  py: number,
  inst: ActiveZoneInstance
): InstanceInteractTarget {
  for (let i = 0; i < inst.portals.length; i++) {
    const p = inst.portals[i];
    const dx = p.x - px;
    const dy = p.y - py;
    if (dx * dx + dy * dy <= (p.radius + 16) * (p.radius + 16)) {
      return { kind: 'portal', portal: p, label: p.label, active: true };
    }
  }
  for (let i = 0; i < inst.npcs.length; i++) {
    const npc = inst.npcs[i];
    const dx = npc.x - px;
    const dy = npc.y - py;
    if (dx * dx + dy * dy <= 62 * 62) {
      return {
        kind: 'npc',
        npc,
        label: `Hablar: ${npc.name.split(' ')[0]}`,
        active: true,
      };
    }
  }
  for (let i = 0; i < inst.stations.length; i++) {
    const st = inst.stations[i];
    const dx = st.x - px;
    const dy = st.y - py;
    if (dx * dx + dy * dy <= (st.radius + 16) * (st.radius + 16)) {
      return { kind: 'station', station: st, label: st.label, active: true };
    }
  }
  return { kind: 'none', label: 'Interactuar', active: false };
}

export function canStructureOpenInterior(st: IslandStructure): InteriorInstanceKind | null {
  if (st.kind === 'blacksmith') return 'blacksmith';
  if (st.kind === 'market') return 'market';
  if (st.kind === 'settlement') return 'house';
  if (st.kind === 'hq') return 'barracks';
  return null;
}

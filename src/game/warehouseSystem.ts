import { RESOURCE_LABELS } from './constants';
import { getSpecialistAccessContext } from './progressionGates';
import type { PersistentState, ResourceBag, ResourceKey, WorldNpcEntity } from './types';

export const MAX_SHIP_HOLD_LEVEL = 5;

const SHIP_HOLD_CAPACITIES = [0, 20, 34, 50, 70, 96];

export const STORABLE_RESOURCE_KEYS: ResourceKey[] = [
  'mad',
  'cht',
  'agu',
  'pez',
  'veg',
  'gui',
  'hie',
  'car',
  'tit',
  'cri',
  'tec',
  'alc',
  'oro',
  'frag_epico',
  'frag_legendario',
  'frag_divino',
  'cel_frag',
  'nuc_frag',
  'mad_adan',
];

export function getShipHoldCapacity(shipHoldLevel = 1): number {
  const lv = Math.max(1, Math.min(MAX_SHIP_HOLD_LEVEL, Math.floor(shipHoldLevel || 1)));
  return SHIP_HOLD_CAPACITIES[lv] || 20;
}

export function getShipHoldUpgradeCost(currentLevel = 1): Partial<ResourceBag> | null {
  const lv = Math.max(1, Math.floor(currentLevel || 1));
  if (lv >= MAX_SHIP_HOLD_LEVEL) return null;
  if (lv === 1) return { mad: 10, cht: 6, hie: 2 };
  if (lv === 2) return { mad: 16, hie: 6, oro: 4 };
  if (lv === 3) return { mad: 22, hie: 10, tit: 3, oro: 8 };
  return { mad: 28, tit: 6, tec: 3, oro: 14 };
}

export function getCargoCount(bag?: Partial<ResourceBag> | null): number {
  if (!bag) return 0;
  let total = 0;
  for (const key of STORABLE_RESOURCE_KEYS) {
    const val = Number(bag[key] || 0);
    if (Number.isFinite(val) && val > 0) total += Math.floor(val);
  }
  return total;
}

export const getResourceBagTotal = getCargoCount;

export function getIslandWarehouseCount(state: PersistentState, islandId: string | null): number {
  if (!islandId) return 0;
  let count = 0;
  for (const st of state.islandStructures || []) {
    if (st.islandId === islandId && st.kind === 'warehouse') {
      count += 1;
    }
  }
  return count;
}

export function getIslandWarehouseCapacity(state: PersistentState, islandId: string | null): number {
  if (!islandId) return 0;
  let warehouseCount = 0;
  let settlementLevelSum = 0;
  for (const st of state.islandStructures || []) {
    if (st.islandId !== islandId) continue;
    if (st.kind === 'warehouse') warehouseCount += 1;
    if (st.kind === 'settlement') settlementLevelSum += Math.max(1, st.level || 1);
  }
  if (warehouseCount <= 0) return 0;
  return warehouseCount * 55 + settlementLevelSum * 15;
}

export function getActivePocketSoftLimit(state: PersistentState): number {
  // Personal pocket scales gently with level while keeping ship hold & warehouses meaningful
  return 48 + Math.min(36, Math.max(0, (state.level || 1) - 1) * 3) + ((state.raft?.level || 1) >= 4 ? 12 : 0);
}

export function ensureStorageBags(state: PersistentState): {
  shipCargo: Partial<ResourceBag>;
  islandWarehouses: Record<string, Partial<ResourceBag>>;
} {
  if (!state.shipHoldLevel || state.shipHoldLevel < 1) state.shipHoldLevel = 1;
  if (!state.shipCargo || typeof state.shipCargo !== 'object') state.shipCargo = {};
  if (!state.islandWarehouses || typeof state.islandWarehouses !== 'object') {
    state.islandWarehouses = {};
  }
  return {
    shipCargo: state.shipCargo,
    islandWarehouses: state.islandWarehouses,
  };
}

export function moveResourceToStorage(
  state: PersistentState,
  target: 'ship' | 'island',
  islandId: string | null,
  key: ResourceKey,
  requestedAmount: number
): { ok: boolean; moved: number; reason?: string } {
  const amount = Math.max(1, Math.floor(requestedAmount));
  const available = Math.max(0, Math.floor(state.resources[key] || 0));
  if (available <= 0) {
    return { ok: false, moved: 0, reason: `No tienes ${RESOURCE_LABELS[key]} en tu inventario activo.` };
  }
  const { shipCargo, islandWarehouses } = ensureStorageBags(state);

  if (target === 'ship') {
    const cap = getShipHoldCapacity(state.shipHoldLevel);
    const used = getCargoCount(shipCargo);
    const free = Math.max(0, cap - used);
    if (free <= 0) {
      return { ok: false, moved: 0, reason: 'La bodega del navío está llena. Mejórala o usa un almacén en isla.' };
    }
    const moved = Math.min(amount, available, free);
    state.resources[key] -= moved;
    shipCargo[key] = (shipCargo[key] || 0) + moved;
    return { ok: true, moved };
  }

  if (!islandId) {
    return { ok: false, moved: 0, reason: 'Debes estar en una isla para usar su almacén.' };
  }
  const cap = getIslandWarehouseCapacity(state, islandId);
  if (cap <= 0) {
    return { ok: false, moved: 0, reason: 'Construye primero un Almacén Costero en esta isla.' };
  }
  if (!islandWarehouses[islandId]) islandWarehouses[islandId] = {};
  const bag = islandWarehouses[islandId];
  const used = getCargoCount(bag);
  const free = Math.max(0, cap - used);
  if (free <= 0) {
    return { ok: false, moved: 0, reason: 'El almacén de esta isla está lleno. Construye otro almacén.' };
  }
  const moved = Math.min(amount, available, free);
  state.resources[key] -= moved;
  bag[key] = (bag[key] || 0) + moved;
  return { ok: true, moved };
}

export function withdrawResourceFromStorage(
  state: PersistentState,
  source: 'ship' | 'island',
  islandId: string | null,
  key: ResourceKey,
  requestedAmount: number
): { ok: boolean; moved: number; reason?: string } {
  const amount = Math.max(1, Math.floor(requestedAmount));
  const { shipCargo, islandWarehouses } = ensureStorageBags(state);
  const bag = source === 'ship' ? shipCargo : islandId ? islandWarehouses[islandId] : undefined;
  if (!bag) {
    return { ok: false, moved: 0, reason: 'No hay depósito disponible.' };
  }
  const stored = Math.max(0, Math.floor(bag[key] || 0));
  if (stored <= 0) {
    return { ok: false, moved: 0, reason: `No hay ${RESOURCE_LABELS[key]} guardado aquí.` };
  }
  const moved = Math.min(amount, stored);
  bag[key] = stored - moved;
  if ((bag[key] || 0) <= 0) delete bag[key];
  state.resources[key] = (state.resources[key] || 0) + moved;
  return { ok: true, moved };
}

export function depositSurplusToStorage(
  state: PersistentState,
  target: 'ship' | 'island',
  islandId: string | null
): { movedTotal: number; message: string } {
  const rawKeys: ResourceKey[] = ['mad', 'cht', 'hie', 'car', 'tit', 'agu', 'pez', 'veg', 'cri', 'tec'];
  let movedTotal = 0;
  for (const k of rawKeys) {
    const amt = Math.floor(state.resources[k] || 0);
    if (amt <= 4) continue;
    const toStore = amt - 4;
    const res = moveResourceToStorage(state, target, islandId, k, toStore);
    if (res.ok) movedTotal += res.moved;
  }
  return {
    movedTotal,
    message:
      movedTotal > 0
        ? `📦 ${movedTotal} unidades excedentes guardadas a salvo.`
        : 'No hubo espacio disponible o no había excedentes (>4) por guardar.',
  };
}

export function upgradeShipHoldState(
  state: PersistentState,
  worldNpcs: WorldNpcEntity[] = [],
  playerX = 0,
  playerY = 0
): { ok: boolean; message: string } {
  ensureStorageBags(state);
  const curLv = state.shipHoldLevel || 1;
  const cost = getShipHoldUpgradeCost(curLv);
  if (!cost) {
    return { ok: false, message: 'La bodega del navío ya está al nivel máximo.' };
  }
  if (curLv >= 2) {
    const ctx = getSpecialistAccessContext(state, worldNpcs, playerX, playerY);
    if (!ctx.hasShipyardAccess) {
      return {
        ok: false,
        message: 'Recluta a Kiko (Carpintero) o acude a un Armero / Forjador para ampliar la bodega.',
      };
    }
  }
  for (const [k, req] of Object.entries(cost)) {
    if ((req || 0) > 0 && (state.resources[k as ResourceKey] || 0) < (req || 0)) {
      return { ok: false, message: 'Faltan materiales para ampliar la bodega del navío.' };
    }
  }
  for (const [k, req] of Object.entries(cost)) {
    if ((req || 0) > 0) {
      state.resources[k as ResourceKey] -= req || 0;
    }
  }
  state.shipHoldLevel = curLv + 1;
  const nextCap = getShipHoldCapacity(state.shipHoldLevel);
  return {
    ok: true,
    message: `📦 Bodega del Navío ampliada a Nv.${state.shipHoldLevel} (${nextCap} espacios).`,
  };
}

/**
 * Adds harvested resource with overflow check into nearby Ship Hold (if on/near ship) or Island Warehouse.
 * Never silently deletes existing player goods; guides excess cleanly into storage.
 */
export function collectHarvestedResourceWithOverflow(
  state: PersistentState,
  key: ResourceKey,
  amount: number,
  nearShip: boolean,
  islandId: string | null
): { addedActive: number; addedShip: number; addedWarehouse: number; overflowBlocked: number } {
  const qty = Math.max(0, Math.floor(amount));
  if (qty <= 0) return { addedActive: 0, addedShip: 0, addedWarehouse: 0, overflowBlocked: 0 };

  const pocketUsed = getCargoCount(state.resources);
  const pocketCap = getActivePocketSoftLimit(state);
  const pocketFree = Math.max(0, pocketCap - pocketUsed);

  let remaining = qty;
  let addedActive = 0;
  let addedShip = 0;
  let addedWarehouse = 0;

  if (pocketFree > 0) {
    addedActive = Math.min(remaining, pocketFree);
    state.resources[key] = (state.resources[key] || 0) + addedActive;
    remaining -= addedActive;
  }

  if (remaining > 0 && nearShip) {
    const { shipCargo } = ensureStorageBags(state);
    const shipFree = Math.max(0, getShipHoldCapacity(state.shipHoldLevel) - getCargoCount(shipCargo));
    if (shipFree > 0) {
      addedShip = Math.min(remaining, shipFree);
      shipCargo[key] = (shipCargo[key] || 0) + addedShip;
      remaining -= addedShip;
    }
  }

  if (remaining > 0 && islandId) {
    const { islandWarehouses } = ensureStorageBags(state);
    const whCap = getIslandWarehouseCapacity(state, islandId);
    if (whCap > 0) {
      if (!islandWarehouses[islandId]) islandWarehouses[islandId] = {};
      const bag = islandWarehouses[islandId];
      const whFree = Math.max(0, whCap - getCargoCount(bag));
      if (whFree > 0) {
        addedWarehouse = Math.min(remaining, whFree);
        bag[key] = (bag[key] || 0) + addedWarehouse;
        remaining -= addedWarehouse;
      }
    }
  }

  return {
    addedActive,
    addedShip,
    addedWarehouse,
    overflowBlocked: remaining,
  };
}

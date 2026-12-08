import { memo, useState } from 'react';
import {
  Anvil,
  Beer,
  BookmarkCheck,
  Flag,
  Hammer,
  Radiation,
  Radio,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  ANCIENT_WEAPON_AWAKEN_COST,
  AOE_AGES_CATALOG,
  AOE_BUILDINGS_CATALOG,
  AOE_TECHS_CATALOG,
  NUCLEAR_SHIELD_COST,
  SHIP_MODULES_CATALOG,
  WARSHIP_PASSIVES_CATALOG,
  canAfford,
  canAwakenAncientWeapon,
  getNextShipModuleRarity,
  getPopulationStats,
  getRaftPartUpgradeCost,
  getShipModuleBonusTotals,
  hasWarshipPassive,
} from '../game/constants';
import {
  getRaftPartGateStatus,
  getShipHoldGateStatus,
  getShipModuleGateStatus,
  getWeaponGateStatus,
} from '../game/progressionGates';
import { TECH_PIECES_CATALOG, getShipClassName } from '../game/socialAndKingdoms';
import {
  WEAPONS,
  WEAPON_MAP,
  getEffectiveWeaponBaseDamage,
  getRarityColor,
  getRarityLabel,
  getWeaponUnlockStatus,
  isNpcForgedRarity,
} from '../game/weapons';
import { WeaponIcon } from './WeaponIcon';
import { AGE_ROMAN, TradeRow, UpgradeRow, formatCost } from './drawer/drawerShared';
import { ClansTabPanel, KingdomsTabPanel, TradeTabPanel, type TradeAction } from './drawer/ClansKingdomsTabs';
import { FarmTabPanel } from './drawer/FarmTabPanel';
import { StorageTabPanel } from './drawer/StorageTabPanel';
import {
  AchievementsTabPanel,
  CrewTabPanel,
  FamilyTabPanel,
  RelicsTabPanel,
} from './drawer/CrewFamilyTabs';
import type {
  CropKind,
  DrawerTab,
  IslandNode,
  IslandStructure,
  PersistentState,
  ResourceKey,
  ShipModuleSlot,
  SurvivorId,
  WorldNpcEntity,
} from '../game/types';
import type { RoomUiSnapshot } from '../game/multiplayer';
import type { ClanBotRosterEntry } from '../game/worldBotShips';

export type { TradeAction };

interface SlideDrawerProps {
  open: boolean;
  tab: DrawerTab;
  state: PersistentState;
  currentIslandId: string | null;
  currentIslandName: string | null;
  discoveredIslands: Array<{
    id: string;
    name: string;
    biome: string;
    cultureName?: string;
    cultureEmblem?: string;
    cultureColor?: string;
    cultureTradition?: string;
  }>;
  inShelter: boolean;
  nearbyVillage: IslandNode | null;
  nearbyWorldNpc?: WorldNpcEntity | null;
  onClose: () => void;
  onTabChange: (tab: DrawerTab) => void;
  onEquipWeapon: (weaponId: string) => void;
  onCraftWeapon: (weaponId: string) => void;
  onCraftTechPiece: (techId: string) => void;
  onRepairRaft: () => void;
  onCookStew: () => void;
  onCraftConsumable: (kind: 'repelente' | 'hamaca') => void;
  onUpgradeRaft: (
    part:
      | 'level'
      | 'engineLevel'
      | 'turretLevel'
      | 'distillerLevel'
      | 'solarLevel'
      | 'missileLevel'
      | 'shieldLevel'
      | 'droneLevel'
  ) => void;
  onUnlockWarshipPassive?: (passiveId: string) => void;
  onUnlockNuclearShield?: () => void;
  onCraftRadiationSuit?: () => void;
  onBuildShipRadio?: () => void;
  onBrewAlcohol?: () => void;
  onDrinkAlcohol?: () => void;
  onBuildOnIsland: (kind: IslandStructure['kind']) => void;
  onUpgradeAge?: () => void;
  onTrainIslandUnit?: (kind: 'villager' | 'farmer' | 'guard' | 'patrol_ship') => void;
  onResearchAoeTech?: (techId: string) => void;
  onRepairStructures?: () => void;
  onFoundSettlement: (name: string, banner: string) => void;
  onUpgradeSettlement: (structureId: string) => void;
  onDesignateHqIsland: (islandId: string) => void;
  onSaveCheckpoint: () => void;
  onDeclareIslandWar: (kingdomId: string) => void;
  onKingdomAction: (kingdomId: string, action: 'gift' | 'peace') => void;
  onFoundOrUpgradeClan: (name?: string, tag?: string) => void;
  onUnlockClanPerk: (perkId: string) => void;
  onClanAction: (clanId: string, action: 'gift' | 'peace' | 'war') => void;
  onVillageAction: (villageNode: IslandNode, action: 'trade' | 'pillage') => void;
  onTrade: (action: TradeAction) => void;
  onRecruitOrUpgradeSurvivor: (id: SurvivorId) => void;
  onToggleRelic: (relicId: string) => void;
  onUnlockSecondRelicSlot?: () => void;
  onSelectTitle: (titleId: string) => void;
  onToggleDonorSkin: () => void;
  onRomanceAction: (candidateId: string, action: 'court' | 'marry') => void;
  onHaveChild: () => void;
  onSendChildMission?: (childId: string, kind: 'explore' | 'trade' | 'raid') => void;
  onBuildFarmPlot: (location: 'raft' | 'island') => void;
  onPlantCrop: (plotId: string, crop: CropKind) => void;
  onWaterPlot: (plotId: string) => void;
  onEatVeg: () => void;
  onCookGreenStew: () => void;
  onFeedCaptiveAnimal: (animalId: string) => void;
  onBreedCaptiveAnimal: (animalId: string) => void;
  onTalkToNpc: (npcId: string) => void;
  onOpenWorldNpc?: (npc: WorldNpcEntity) => void;
  onUpgradeHaki?: (branch: 'observation' | 'armament' | 'conqueror') => void;
  onToggleArmamentHaki?: () => void;
  onActivateConquerorHaki?: () => void;
  onUpgradeShipModule?: (slot: ShipModuleSlot) => void;
  onAwakenAncientWeapon?: () => void;
  onFireAncientWeapon?: () => void;
  roomState?: RoomUiSnapshot;
  clanBotRoster?: ClanBotRosterEntry[];
  onJoinRoomClan?: (clanId: string) => void;
  onLeaveRoomClan?: () => void;
  onLeaveAnyClan?: () => void;
  onJoinRivalClan?: (rivalClanId: string) => void;
  onBreakBotAlliance?: (botId: string) => void;
  onBreakRivalClanAlliance?: (rivalClanId: string) => void;
  onBreakKingdomAlliance?: (kingdomId: string) => void;
  onToggleClanBot?: (botId: string) => void;
  onPayClanUpkeep?: () => void;
  onUpgradeClanBastion?: () => void;
  onDepositResource?: (target: 'ship' | 'island', key: ResourceKey, amount: number) => void;
  onWithdrawResource?: (source: 'ship' | 'island', key: ResourceKey, amount: number) => void;
  onDepositSurplus?: (target: 'ship' | 'island') => void;
  onUpgradeShipHold?: () => void;
  worldNpcs?: WorldNpcEntity[];
  playerX?: number;
  playerY?: number;
}

export const SlideDrawer = memo(function SlideDrawer({
  open,
  tab,
  state,
  currentIslandId,
  currentIslandName,
  discoveredIslands,
  inShelter,
  nearbyVillage,
  nearbyWorldNpc,
  onClose,
  onTabChange,
  onEquipWeapon,
  onCraftWeapon,
  onCraftTechPiece,
  onRepairRaft,
  onCookStew,
  onCraftConsumable,
  onUpgradeRaft,
  onUnlockWarshipPassive,
  onUnlockNuclearShield,
  onCraftRadiationSuit,
  onBuildShipRadio,
  onBrewAlcohol,
  onDrinkAlcohol,
  onBuildOnIsland,
  onUpgradeAge,
  onTrainIslandUnit,
  onResearchAoeTech,
  onRepairStructures,
  onFoundSettlement,
  onUpgradeSettlement,
  onDesignateHqIsland,
  onSaveCheckpoint,
  onDeclareIslandWar,
  onKingdomAction,
  onFoundOrUpgradeClan,
  onUnlockClanPerk,
  onClanAction,
  onVillageAction,
  onTrade,
  onRecruitOrUpgradeSurvivor,
  onToggleRelic,
  onUnlockSecondRelicSlot,
  onSelectTitle,
  onToggleDonorSkin,
  onRomanceAction,
  onHaveChild,
  onSendChildMission,
  onBuildFarmPlot,
  onPlantCrop,
  onWaterPlot,
  onEatVeg,
  onCookGreenStew,
  onFeedCaptiveAnimal,
  onBreedCaptiveAnimal,
  onTalkToNpc,
  onOpenWorldNpc,
  onUpgradeHaki,
  onToggleArmamentHaki,
  onActivateConquerorHaki,
  onUpgradeShipModule,
  onAwakenAncientWeapon,
  onFireAncientWeapon,
  roomState,
  clanBotRoster,
  onJoinRoomClan,
  onLeaveRoomClan,
  onLeaveAnyClan,
  onJoinRivalClan,
  onBreakBotAlliance,
  onBreakRivalClanAlliance,
  onBreakKingdomAlliance,
  onToggleClanBot,
  onPayClanUpkeep,
  onUpgradeClanBastion,
  onDepositResource,
  onWithdrawResource,
  onDepositSurplus,
  onUpgradeShipHold,
  worldNpcs = [],
  playerX = 0,
  playerY = 0,
}: SlideDrawerProps) {
  const [settlementNameInput, setSettlementNameInput] = useState('Puerto Horizonte');
  const [settlementBannerInput, setSettlementBannerInput] = useState<
    'dorado' | 'esmeralda' | 'carmesi' | 'cian'
  >('dorado');

  const r = state.resources;
  const shipClass = getShipClassName(state.raft.level, state.warshipNuclearShield);
  const repairNeeded = state.raft.hp < state.raft.maxHp || state.raft.damagedMode;
  const canAffordRepair = r.mad >= 4 && (r.cht >= 2 || state.raft.damagedMode);
  const hasBaseOnCurrentIsland = Boolean(
    currentIslandId &&
      state.islandStructures.some(
        (s) => s.islandId === currentIslandId && (s.kind === 'hq' || s.kind === 'shelter')
      )
  );
  const currentIslandSettlements = currentIslandId
    ? state.islandStructures.filter(
        (st) => st.islandId === currentIslandId && st.kind === 'settlement'
      )
    : [];
  const allSettlements = state.islandStructures.filter((st) => st.kind === 'settlement');
  const nuclearOperational =
    state.raft.level >= 7 &&
    state.nuclearLabBuilt &&
    state.nuclearReactorBuilt &&
    state.radiationSuitCrafted &&
    state.warshipNuclearShield;

  const popStats = getPopulationStats(state);
  const currentAge = state.ageTier || 1;
  const nextAgeDef = AOE_AGES_CATALOG.find((a) => a.tier === currentAge + 1);
  const currentIslandStructures = currentIslandId
    ? state.islandStructures.filter((s) => s.islandId === currentIslandId)
    : [];
  const damagedStructuresCount = currentIslandStructures.filter(
    (s) => typeof s.hp === 'number' && typeof s.maxHp === 'number' && s.hp < s.maxHp
  ).length;

  const nearestForgeNpc =
    state.discoveredWorldNpcs?.find((n) => n.role === 'forjador' || n.role === 'armero') || null;

  return (
    <aside
      aria-label="Menú lateral deslizable"
      onPointerDown={(e) => e.stopPropagation()}
      className={`fixed top-[46px] right-0 bottom-0 z-40 w-full max-w-[405px] bg-[#071522]/96 backdrop-blur-md border-l border-[#1f4260] shadow-2xl flex flex-col transition-transform duration-200 ease-out safe-pb ${
        open ? 'translate-x-0' : 'translate-x-full'
      }`}
    >
      {/* Header & Scrollable Tabs */}
      <div className="flex items-center justify-between px-2.5 py-2 bg-[#0a1d2e] border-b border-[#193852] gap-2">
        <div className="flex items-center gap-1 overflow-x-auto deck-scroll">
          {(
            [
              ['arsenal', 'Arsenal'],
              ['raft', 'Navío'],
              ['bodega', 'Bodega'],
              ['farm', 'Granja'],
              ['islands', 'Islas AoE'],
              ['clans', 'Clanes'],
              ['kingdoms', 'Reinos'],
              ['trade', 'Comercio'],
              ['crew', 'Equipo & NPCs'],
              ['family', 'Familia'],
              ['relics', 'Reliquias'],
              ['achievements', 'Logros'],
            ] as Array<[DrawerTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:bg-[#133049]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-w-[40px] min-h-[40px] rounded-lg text-slate-300 hover:text-white hover:bg-[#14324d] flex items-center justify-center cursor-pointer shrink-0"
          aria-label="Recoger menú"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto deck-scroll p-3 space-y-2.5">
        {tab === 'arsenal' && (
          <>
            {/* Fragment Wallet */}
            <div className="rounded-xl p-2.5 bg-[#091c2d] border border-[#22476a] space-y-1.5">
              <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Anvil className="w-4 h-4" />
                <span>Fragmentos de Forja Especializada</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num">
                <div className="rounded bg-[#06131f] px-2 py-1 border border-purple-400/35 text-purple-300">
                  Épico: <b>{r.frag_epico}</b>
                </div>
                <div className="rounded bg-[#06131f] px-2 py-1 border border-amber-400/35 text-amber-300">
                  Legend: <b>{r.frag_legendario}</b>
                </div>
                <div className="rounded bg-[#06131f] px-2 py-1 border border-cyan-400/35 text-cyan-300">
                  Divino: <b>{r.frag_divino}</b>
                </div>
                <div className="rounded bg-[#06131f] px-2 py-1 border border-sky-400/30 text-sky-300">
                  Celest: <b>{r.cel_frag}</b>
                </div>
                <div className="rounded bg-[#06131f] px-2 py-1 border border-lime-400/30 text-lime-300">
                  Nuclear: <b>{r.nuc_frag}</b>
                </div>
                <div className="rounded bg-[#06131f] px-2 py-1 border border-amber-400/30 text-amber-200">
                  Alcohol: <b>{r.alc}</b>
                </div>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Las armas <b className="text-purple-300">Épicas</b>, <b className="text-amber-300">Legendarias</b> y{' '}
                <b className="text-cyan-300">Divinas</b> solo las forja un <b className="text-orange-300">Armero</b> o{' '}
                <b className="text-cyan-300">Forjador</b> del mapa.
                {nearestForgeNpc
                  ? ` Más cercano: ${nearestForgeNpc.name} en ${nearestForgeNpc.islandName} (${Math.round(nearestForgeNpc.x)}, ${Math.round(nearestForgeNpc.y)}).`
                  : ' Los Portones Forja del Alba están en las islas (o construye el tuyo en la pestaña Islas).'}
              </p>
              {nearbyWorldNpc &&
                (nearbyWorldNpc.role === 'armero' || nearbyWorldNpc.role === 'forjador') &&
                onOpenWorldNpc && (
                  <button
                    type="button"
                    onClick={() => onOpenWorldNpc(nearbyWorldNpc)}
                    className="w-full min-h-[42px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Hammer className="w-4 h-4" />
                    <span>Abrir Forja de {nearbyWorldNpc.name}</span>
                  </button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-2">
              <div className="flex items-center justify-between bg-[#0d2235] border border-[#1f415e] rounded-lg px-3 py-2">
                <div>
                  <div className="text-xs font-bold text-emerald-300">Cocinar Guiso</div>
                  <div className="text-[11px] text-slate-300">2 Pez · 2 Agu → +1 Guiso</div>
                </div>
                <button
                  type="button"
                  disabled={r.pez < 2 || r.agu < 2}
                  onClick={onCookStew}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                >
                  Cocinar
                </button>
              </div>

              <div className="flex items-center justify-between bg-[#0d2235] border border-[#1f415e] rounded-lg px-3 py-2">
                <div>
                  <div className="text-xs font-bold text-purple-300">Incienso de Sigilo</div>
                  <div className="text-[11px] text-slate-300">3 Mad · 2 Agu · 1 Oro → 45s sin ataques</div>
                </div>
                <button
                  type="button"
                  disabled={r.mad < 3 || r.agu < 2 || r.oro < 1}
                  onClick={() => onCraftConsumable('repelente')}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                >
                  Crear
                </button>
              </div>

              <div className="flex items-center justify-between bg-[#0d2235] border border-[#1f415e] rounded-lg px-3 py-2">
                <div>
                  <div className="text-xs font-bold text-sky-300">Saco de Descanso</div>
                  <div className="text-[11px] text-slate-300">5 Mad · 2 Cht → Permite dormir</div>
                </div>
                <button
                  type="button"
                  disabled={r.mad < 5 || r.cht < 2}
                  onClick={() => onCraftConsumable('hamaca')}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                >
                  Crear
                </button>
              </div>
            </div>

            <div className="text-xs font-semibold text-slate-400 pt-1">
              Armas y Herramientas ({state.ownedWeapons.length}/{WEAPONS.length})
            </div>

            {WEAPONS.map((w) => {
              const owned = state.ownedWeapons.includes(w.id);
              const inHotbarIdx = state.hotbar.indexOf(w.id);
              const isEquipped = inHotbarIdx === state.equippedSlot;
              const tierStatus = getWeaponUnlockStatus(w.id, state.ownedWeapons);
              const npcRequired = isNpcForgedRarity(w.rarity);
              const gate = getWeaponGateStatus(
                state,
                w.id,
                nearbyWorldNpc?.role || null,
                worldNpcs,
                playerX,
                playerY
              );
              const craftable = Boolean(!npcRequired && gate.allowed && w.craftCost && canAfford(r, w.craftCost));
              const rarityCol = getRarityColor(w.rarity);

              return (
                <div
                  key={w.id}
                  className={`rounded-lg p-2.5 border ${
                    isEquipped
                      ? 'bg-[#122f47] border-amber-400/70'
                      : !owned && !gate.allowed
                        ? 'bg-[#071522] border-[#152d42] opacity-85'
                        : 'bg-[#0b1f31] border-[#1c3b56]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <div className="w-8 h-8 rounded bg-[#071522] border border-[#1d3e5b] flex items-center justify-center shrink-0 mt-0.5">
                        <WeaponIcon weaponId={w.id} category={w.category} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="px-1 py-0.2 rounded bg-slate-800 border border-slate-600 text-[9px] font-mono-num font-bold text-amber-200 shrink-0">
                            T{tierStatus.tier}
                          </span>
                          <span className="text-xs font-bold truncate" style={{ color: rarityCol }}>
                            {w.name}
                          </span>
                          <span className="text-[10px] text-slate-400 uppercase shrink-0">{w.category}</span>
                        </div>
                        <div className="text-[11px] text-slate-300 mt-0.5">{w.description}</div>
                        <div className="text-[10px] font-mono-num text-slate-400 mt-1">
                          {getRarityLabel(w.rarity)} · Poder {getEffectiveWeaponBaseDamage(w)} · Alcance {w.range}
                        </div>
                        {!owned && !gate.allowed && gate.reason && (
                          <div className="text-[10px] font-bold text-rose-300 mt-1">
                            🔒 {gate.reason}
                          </div>
                        )}
                        {w.isNuclear && (
                          <div
                            className={`text-[10px] font-bold mt-1 ${
                              nuclearOperational ? 'text-lime-300' : 'text-amber-300'
                            }`}
                          >
                            {nuclearOperational
                              ? '☢ Operativa solo a bordo de tu Buque de Guerra Nuclear Blindado'
                              : '☢ Requiere Buque Nv.7 + Lab + Reactor + Traje + Blindaje Nuclear'}
                          </div>
                        )}
                      </div>
                    </div>

                    {owned ? (
                      <button
                        type="button"
                        onClick={() => onEquipWeapon(w.id)}
                        className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer shrink-0 ${
                          isEquipped
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-[#163a57] hover:bg-[#1d4a6e] text-sky-200'
                        }`}
                      >
                        {isEquipped ? 'En uso' : inHotbarIdx >= 0 ? `Slot ${inHotbarIdx + 1}` : 'Equipar'}
                      </button>
                    ) : npcRequired ? (
                      <span className="px-2 py-1 rounded bg-[#071522] border border-amber-400/40 text-[10px] font-bold text-amber-300 text-right shrink-0">
                        {w.craftedByNpc === 'forjador' ? 'Solo Forjador' : 'Armero / Forjador'}
                      </span>
                    ) : w.craftCost ? (
                      <button
                        type="button"
                        disabled={!craftable}
                        onClick={() => onCraftWeapon(w.id)}
                        className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-bold text-white whitespace-nowrap cursor-pointer shrink-0"
                      >
                        {gate.allowed ? 'Forjar' : 'Bloqueada'}
                      </button>
                    ) : (
                      <span className="text-[10px] font-semibold text-amber-300 whitespace-nowrap">
                        Cofre raro
                      </span>
                    )}
                  </div>
                  {!owned && w.craftCost && (
                    <div className="text-[10px] font-mono-num text-emerald-300 mt-1">
                      Costo: {formatCost(w.craftCost)}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}

        {tab === 'raft' && (
          <div className="space-y-2.5">
            <div className="rounded-lg p-2.5 bg-[#0d2235] border border-[#1f415e] text-xs text-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span>
                  Clase: <b className="text-amber-300">{shipClass}</b> (Nv.{state.raft.level})
                </span>
                <span className="font-mono-num text-amber-200 font-bold">
                  Casco {Math.ceil(state.raft.hp)}/{state.raft.maxHp}
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                {state.raft.level >= 7
                  ? '¡Buque de Guerra Nuclear activo! Desbloquea habilidades pasivas navales y blindaje atómico.'
                  : 'Mejora la balsa hasta Nv.7 para convertirla en un Buque de Guerra Nuclear.'}
              </div>
              {repairNeeded && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#1c3b56]">
                  <span className="text-[11px] text-rose-300 font-semibold">
                    {state.raft.damagedMode ? '¡CASCO AVERIADO!' : 'Casco dañado (+120 HP)'}
                  </span>
                  <button
                    type="button"
                    disabled={!canAffordRepair}
                    onClick={onRepairRaft}
                    className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Reparar (4 Mad{!state.raft.damagedMode ? ' · 2 Cht' : ''})</span>
                  </button>
                </div>
              )}
            </div>

            {(() => {
              const gLevel = getRaftPartGateStatus(state, 'level', worldNpcs, playerX, playerY);
              const gEngine = getRaftPartGateStatus(state, 'engineLevel', worldNpcs, playerX, playerY);
              const gTurret = getRaftPartGateStatus(state, 'turretLevel', worldNpcs, playerX, playerY);
              const gMissile = getRaftPartGateStatus(state, 'missileLevel', worldNpcs, playerX, playerY);
              const gShield = getRaftPartGateStatus(state, 'shieldLevel', worldNpcs, playerX, playerY);
              const gDrone = getRaftPartGateStatus(state, 'droneLevel', worldNpcs, playerX, playerY);
              const gDistiller = getRaftPartGateStatus(state, 'distillerLevel', worldNpcs, playerX, playerY);
              const gSolar = getRaftPartGateStatus(state, 'solarLevel', worldNpcs, playerX, playerY);
              return (
                <>
                  <UpgradeRow
                    title={`Cubierta & Casco · Nv.${state.raft.level}/10`}
                    desc={
                      gLevel.allowed
                        ? '+115 HP casco/nv (+320 en Buque Nv.7+) y evoluciona de Balsa hacia Buque de Guerra Moderno.'
                        : `🔒 ${gLevel.reason}`
                    }
                    cost={getRaftPartUpgradeCost('level', state.raft)}
                    bag={r}
                    forceDisable={state.raft.level >= 10 || !gLevel.allowed}
                    buttonLabel={state.raft.level >= 10 ? 'Máx' : gLevel.allowed ? 'Mejorar' : 'Bloqueado'}
                    onClick={() => onUpgradeRaft('level')}
                  />
                  <UpgradeRow
                    title={`Motor & Propulsión · Nv.${state.raft.engineLevel}`}
                    desc={
                      gEngine.allowed
                        ? 'Aumenta +28 velocidad por nivel para atravesar mares lejanos y tormentas con potencia.'
                        : `🔒 ${gEngine.reason}`
                    }
                    cost={getRaftPartUpgradeCost('engineLevel', state.raft)}
                    bag={r}
                    forceDisable={!gEngine.allowed}
                    buttonLabel={gEngine.allowed ? 'Mejorar' : 'Bloqueado'}
                    onClick={() => onUpgradeRaft('engineLevel')}
                  />
                  <UpgradeRow
                    title={`Torretas Automáticas · Nv.${state.raft.turretLevel}/8`}
                    desc={
                      gTurret.allowed
                        ? 'Monta hasta 8 torretas de alto calibre (+7 daño/nv, railguns dobles en Buque Nv.7+).'
                        : `🔒 ${gTurret.reason}`
                    }
                    cost={getRaftPartUpgradeCost('turretLevel', state.raft)}
                    bag={r}
                    forceDisable={state.raft.turretLevel >= 8 || !gTurret.allowed}
                    buttonLabel={state.raft.turretLevel >= 8 ? 'Máx' : gTurret.allowed ? 'Instalar' : 'Bloqueado'}
                    onClick={() => onUpgradeRaft('turretLevel')}
                  />
                  <UpgradeRow
                    title={`Batería de Misiles VLS · Nv.${state.raft.missileLevel || 0}/4`}
                    desc={
                      gMissile.allowed
                        ? 'Lanza salvas de misiles explosivos pesados (+22 daño/nv y mayor cadencia por nivel).'
                        : `🔒 ${gMissile.reason}`
                    }
                    cost={getRaftPartUpgradeCost('missileLevel', state.raft)}
                    bag={r}
                    forceDisable={(state.raft.missileLevel || 0) >= 4 || !gMissile.allowed}
                    buttonLabel={(state.raft.missileLevel || 0) >= 4 ? 'Máx' : gMissile.allowed ? 'Montar' : 'Bloqueado'}
                    onClick={() => onUpgradeRaft('missileLevel')}
                  />
                  <UpgradeRow
                    title={`Escudo Deflector Naval · Nv.${state.raft.shieldLevel || 0}/4`}
                    desc={
                      gShield.allowed
                        ? 'Barrera electromagnética reforzada (+95 HP casco/nv, mitigación y autorreparación rápida).'
                        : `🔒 ${gShield.reason}`
                    }
                    cost={getRaftPartUpgradeCost('shieldLevel', state.raft)}
                    bag={r}
                    forceDisable={(state.raft.shieldLevel || 0) >= 4 || !gShield.allowed}
                    buttonLabel={(state.raft.shieldLevel || 0) >= 4 ? 'Máx' : gShield.allowed ? 'Activar' : 'Bloqueado'}
                    onClick={() => onUpgradeRaft('shieldLevel')}
                  />
                  <UpgradeRow
                    title={`Drones de Defensa Orbital · Nv.${state.raft.droneLevel || 0}/3`}
                    desc={
                      gDrone.allowed
                        ? 'Despliega drones autónomos alrededor del barco que disparan láseres de plasma (+9 daño/nv).'
                        : `🔒 ${gDrone.reason}`
                    }
                    cost={getRaftPartUpgradeCost('droneLevel', state.raft)}
                    bag={r}
                    forceDisable={(state.raft.droneLevel || 0) >= 3 || !gDrone.allowed}
                    buttonLabel={(state.raft.droneLevel || 0) >= 3 ? 'Máx' : gDrone.allowed ? 'Desplegar' : 'Bloqueado'}
                    onClick={() => onUpgradeRaft('droneLevel')}
                  />
                  <UpgradeRow
                    title={`Destilador Marino · Nv.${state.raft.distillerLevel}`}
                    desc={
                      gDistiller.allowed
                        ? 'Condensa agua potable periódicamente para travesías largas.'
                        : `🔒 ${gDistiller.reason}`
                    }
                    cost={getRaftPartUpgradeCost('distillerLevel', state.raft)}
                    bag={r}
                    forceDisable={!gDistiller.allowed}
                    buttonLabel={gDistiller.allowed ? 'Mejorar' : 'Bloqueado'}
                    onClick={() => onUpgradeRaft('distillerLevel')}
                  />
                  <UpgradeRow
                    title={`Paneles Solares · Nv.${state.raft.solarLevel}`}
                    desc={
                      gSolar.allowed
                        ? 'Acelera la cadencia de torretas, misiles, drones y recarga energética del navío.'
                        : `🔒 ${gSolar.reason}`
                    }
                    cost={getRaftPartUpgradeCost('solarLevel', state.raft)}
                    bag={r}
                    forceDisable={!gSolar.allowed}
                    buttonLabel={gSolar.allowed ? 'Mejorar' : 'Bloqueado'}
                    onClick={() => onUpgradeRaft('solarLevel')}
                  />
                </>
              );
            })()}

            {/* Nuclear Warship Shield & Chain Checklist */}
            <div className="rounded-xl p-3 bg-[#0c2330] border border-lime-400/45 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-lime-300">
                  <Radiation className="w-4 h-4" />
                  <span>Blindaje Nuclear del Buque</span>
                </div>
                <span className="text-[10px] font-bold text-lime-200">
                  {state.warshipNuclearShield ? 'ACTIVO' : 'Requisito Atómico'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[10px]">
                <span className={state.raft.level >= 7 ? 'text-emerald-300' : 'text-slate-400'}>
                  {state.raft.level >= 7 ? '✓' : '○'} Buque Nv.7+
                </span>
                <span className={state.nuclearLabBuilt ? 'text-emerald-300' : 'text-slate-400'}>
                  {state.nuclearLabBuilt ? '✓' : '○'} Lab Nuclear
                </span>
                <span className={state.nuclearReactorBuilt ? 'text-emerald-300' : 'text-slate-400'}>
                  {state.nuclearReactorBuilt ? '✓' : '○'} Reactor Nuclear
                </span>
                <span className={state.radiationSuitCrafted ? 'text-emerald-300' : 'text-slate-400'}>
                  {state.radiationSuitCrafted ? '✓' : '○'} Traje Antirradiación
                </span>
              </div>
              {onUnlockNuclearShield && !state.warshipNuclearShield && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#183b4a]">
                  <span className="text-[10px] font-mono-num text-amber-300">
                    {formatCost(NUCLEAR_SHIELD_COST)}
                  </span>
                  <button
                    type="button"
                    disabled={
                      state.raft.level < 7 ||
                      !state.nuclearLabBuilt ||
                      !state.nuclearReactorBuilt ||
                      !state.radiationSuitCrafted ||
                      !canAfford(r, NUCLEAR_SHIELD_COST)
                    }
                    onClick={onUnlockNuclearShield}
                    className="min-h-[38px] px-3 py-1 rounded-lg bg-lime-500 hover:bg-lime-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    Instalar Blindaje Nuclear
                  </button>
                </div>
              )}
            </div>

            {/* 6 Modular Ship Upgrades & Ancient Weapon Awakening */}
            {(() => {
              const modTotals = getShipModuleBonusTotals(state);
              const awakenCheck = canAwakenAncientWeapon(state);
              return (
                <div className="pt-2 border-t border-[#193852] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs font-bold text-amber-300">
                      Piezas Legendarias del Navío (Árbol de Adán: {r.mad_adan || 0})
                    </div>
                    <span className="text-[10px] font-mono-num text-emerald-300">
                      +{modTotals.hpBonus} HP · +{Math.round(modTotals.speedBonusMult * 100)}% Vel · +{Math.round(modTotals.turretMultBonus * 100)}% Torretas
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {SHIP_MODULES_CATALOG.map((mod) => {
                      const currentRarity = state.shipModules?.[mod.slot] || null;
                      const nextRarity = getNextShipModuleRarity(currentRarity);
                      const nextCost = nextRarity ? mod.costsByRarity[nextRarity] : undefined;
                      const modGate = getShipModuleGateStatus(
                        state,
                        mod.slot,
                        nextRarity,
                        worldNpcs,
                        playerX,
                        playerY
                      );
                      const canUpgrade = Boolean(
                        nextRarity && nextCost && modGate.allowed && canAfford(r, nextCost)
                      );
                      const rarityCol = currentRarity ? getRarityColor(currentRarity) : '#94a3b8';
                      return (
                        <div
                          key={mod.slot}
                          className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#1d3e5b] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-slate-100">{mod.name}</span>
                              <span
                                className="px-1.5 py-0.5 rounded bg-slate-900/80 border text-[9px] font-extrabold uppercase"
                                style={{ color: rarityCol, borderColor: `${rarityCol}66` }}
                              >
                                {currentRarity ? getRarityLabel(currentRarity) : 'Base'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-300 mt-0.5">{mod.subtitle}</div>
                            <div className="text-[10px] text-cyan-300 font-semibold mt-0.5">
                              {mod.bonusPerTierText}
                            </div>
                            {nextRarity && nextCost && (
                              <div className="text-[10px] font-mono-num text-amber-300 mt-0.5">
                                → {getRarityLabel(nextRarity)}: {formatCost(nextCost)}
                              </div>
                            )}
                            {nextRarity && !modGate.allowed && modGate.reason && (
                              <div className="text-[10px] font-bold text-rose-300 mt-0.5">
                                🔒 {modGate.reason}
                              </div>
                            )}
                          </div>
                          {nextRarity ? (
                            <button
                              type="button"
                              disabled={!canUpgrade || !onUpgradeShipModule}
                              onClick={() => onUpgradeShipModule?.(mod.slot)}
                              className="min-h-[38px] px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-extrabold cursor-pointer shrink-0"
                            >
                              {modGate.allowed ? 'Subir' : 'Bloq.'}
                            </button>
                          ) : (
                            <span className="px-2 py-1 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-bold shrink-0">
                              Divino Máx
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Ancient Weapon: Aegis Solis */}
                  <div
                    className={`rounded-xl p-3 border space-y-2 ${
                      state.ancientWeaponAwakened
                        ? 'bg-[#171204] border-amber-400/75'
                        : 'bg-[#081928] border-amber-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-amber-300">
                        ☀ Arma Ancestral: Aegis Solis · Navío Ancestral
                      </span>
                      {state.ancientWeaponAwakened && (
                        <span className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-[10px] font-extrabold text-amber-200">
                          ACTIVA (+25% Módulos)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug">
                      Despierta los planos perdidos del carpintero para convertir el buque en un arma solar imparable con Súper Cañón [X].
                    </p>
                    {!state.ancientWeaponAwakened ? (
                      <>
                        <div className="text-[10px] font-mono-num text-amber-300">
                          Costo: {formatCost(ANCIENT_WEAPON_AWAKEN_COST)}
                        </div>
                        {!awakenCheck.ready && awakenCheck.reasons.length > 0 && (
                          <div className="text-[10px] text-rose-300 space-y-0.5">
                            {awakenCheck.reasons.map((rs) => (
                              <div key={rs}>○ {rs}</div>
                            ))}
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={!awakenCheck.ready || !onAwakenAncientWeapon}
                          onClick={() => onAwakenAncientWeapon?.()}
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-110 disabled:opacity-40 text-slate-950 text-xs font-extrabold cursor-pointer"
                        >
                          Despertar Arma Ancestral Aegis Solis
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono-num text-amber-200">
                          {(state.ancientWeaponCd || 0) > 0
                            ? `Recargando: ${Math.ceil(state.ancientWeaponCd || 0)}s`
                            : 'Súper Cañón Solar listo'}
                        </span>
                        <button
                          type="button"
                          disabled={(state.ancientWeaponCd || 0) > 0 || !onFireAncientWeapon}
                          onClick={() => onFireAncientWeapon?.()}
                          className="min-h-[38px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-extrabold cursor-pointer"
                        >
                          Disparar Aegis [X]
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Warship Passives (Nv.7+) */}
            <div className="pt-2 border-t border-[#193852] space-y-2">
              <div className="text-xs font-bold text-amber-300">
                Habilidades Pasivas del Buque de Guerra (Nv.7+)
              </div>
              {WARSHIP_PASSIVES_CATALOG.map((wp) => {
                const active = hasWarshipPassive(state, wp.id);
                const canBuy = state.raft.level >= wp.minRaftLevel && canAfford(r, wp.cost);
                return (
                  <div
                    key={wp.id}
                    className={`rounded-lg p-2.5 border flex items-center justify-between gap-2 ${
                      active ? 'bg-[#112d28] border-emerald-400/60' : 'bg-[#0b1f31] border-[#1c3b56]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-amber-200">{wp.name}</div>
                      <div className="text-[11px] text-slate-300">{wp.description}</div>
                      <div className="text-[10px] font-semibold text-emerald-300 mt-0.5">{wp.bonusText}</div>
                      {!active && (
                        <div className="text-[10px] font-mono-num text-amber-300 mt-0.5">
                          Nv.{wp.minRaftLevel}+ · {formatCost(wp.cost)}
                        </div>
                      )}
                    </div>
                    {active ? (
                      <span className="text-[11px] font-bold text-emerald-300 shrink-0">Activa</span>
                    ) : (
                      onUnlockWarshipPassive && (
                        <button
                          type="button"
                          disabled={!canBuy}
                          onClick={() => onUnlockWarshipPassive(wp.id)}
                          className="min-h-[38px] px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
                        >
                          Activar
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>

            {/* Ship Radio & Alcohol */}
            <div className="grid grid-cols-1 gap-2 pt-2 border-t border-[#193852]">
              {onBuildShipRadio && (
                <div className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#1c3b56] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-cyan-300 flex items-center gap-1">
                      <Radio className="w-3.5 h-3.5" />
                      <span>Radio Transmisor Naval</span>
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Conecta con tus islas, detecta tormentas y neutraliza ataques de hackers.
                    </div>
                    {!state.shipRadioBuilt && (
                      <div className="text-[10px] font-mono-num text-amber-300">
                        4 Tec · 6 Hie · 6 Cht
                      </div>
                    )}
                  </div>
                  {state.shipRadioBuilt ? (
                    <span className="text-[11px] font-bold text-cyan-300 shrink-0">En línea</span>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford(r, { tec: 4, hie: 6, cht: 6 })}
                      onClick={onBuildShipRadio}
                      className="min-h-[38px] px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      Instalar
                    </button>
                  )}
                </div>
              )}

              {(onBrewAlcohol || onDrinkAlcohol) && (
                <div className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#1c3b56] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-amber-300 flex items-center gap-1">
                      <Beer className="w-3.5 h-3.5" />
                      <span>Ron y Alcohol de Travesía ({r.alc})</span>
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Sube la moral (+25 Mente, +20 HP), pero beber en exceso provoca resaca.
                    </div>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    {onBrewAlcohol && (
                      <button
                        type="button"
                        disabled={r.veg < 3 || r.agu < 2}
                        onClick={onBrewAlcohol}
                        className="min-h-[38px] px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Destilar
                      </button>
                    )}
                    {onDrinkAlcohol && (
                      <button
                        type="button"
                        disabled={r.alc <= 0}
                        onClick={onDrinkAlcohol}
                        className="min-h-[38px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Beber
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-[#193852] space-y-2">
              <div className="text-xs font-bold text-cyan-300">
                Taller Tecnológico (Piezas Tech de Islas Chatarra/Abisales)
              </div>
              {TECH_PIECES_CATALOG.map((tech) => {
                const crafted = state.craftedTech.includes(tech.id);
                const affordable = canAfford(r, tech.cost);
                return (
                  <div
                    key={tech.id}
                    className={`rounded-lg p-2.5 border flex items-center justify-between gap-2 ${
                      crafted ? 'bg-[#102d38] border-cyan-400/70' : 'bg-[#0b1f31] border-[#1c3b56]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-cyan-200">{tech.name}</div>
                      <div className="text-[11px] text-slate-300">{tech.description}</div>
                      <div className="text-[10px] font-semibold text-emerald-300 mt-0.5">
                        {tech.bonusText}
                      </div>
                      {!crafted && (
                        <div className="text-[10px] font-mono-num text-amber-300 mt-0.5">
                          Costo: {formatCost(tech.cost)}
                        </div>
                      )}
                    </div>
                    {crafted ? (
                      <span className="text-[11px] font-bold text-cyan-300 shrink-0">Instalado</span>
                    ) : (
                      <button
                        type="button"
                        disabled={!affordable}
                        onClick={() => onCraftTechPiece(tech.id)}
                        className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        Ensamblar
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'islands' && (
          <div className="space-y-2.5">
            {/* AoE Imperial Age Progression */}
            <div className="rounded-xl p-3 bg-gradient-to-br from-[#0e263c] to-[#081726] border border-amber-400/55 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-amber-300">
                    {AOE_AGES_CATALOG[currentAge - 1]?.name || 'Edad I'}
                  </div>
                  <div className="text-[10px] text-slate-300">
                    Población Imperial: <b className="text-sky-300">{popStats.pop}/{popStats.popCap}</b> ({popStats.villagers} ald. · {popStats.farmers} granj. · {popStats.guards} guard. · {popStats.patrolShips} patr.)
                  </div>
                  <div className="text-[10px] text-cyan-300 font-semibold mt-0.5">
                    🗿 Misterios y Huevos de Pascua hallados: <b className="text-amber-300">{state.discoveredMysteries?.length || 0}/8</b>
                  </div>
                </div>
                {onRepairStructures && damagedStructuresCount > 0 && (
                  <button
                    type="button"
                    disabled={r.mad < 4}
                    onClick={onRepairStructures}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer shrink-0"
                  >
                    Reparar ({damagedStructuresCount})
                  </button>
                )}
              </div>

              {nextAgeDef && onUpgradeAge ? (
                <div className="pt-2 border-t border-[#1c3e5e] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-emerald-300 truncate">
                      Avanzar a {nextAgeDef.name}
                    </div>
                    <div className="text-[10px] font-mono-num text-amber-300">
                      {formatCost(nextAgeDef.cost)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canAfford(r, nextAgeDef.cost)}
                    onClick={onUpgradeAge}
                    className="min-h-[38px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-extrabold cursor-pointer shrink-0"
                  >
                    Avanzar Edad
                  </button>
                </div>
              ) : (
                <div className="text-[10px] font-bold text-lime-300">
                  ★ Era Nuclear Máxima alcanzada
                </div>
              )}
            </div>

            <div className="rounded-lg p-3 bg-[#0b1f31] border border-[#1d3e5b] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-300">
                  Base Isleña, Cuartel y Punto de Control
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                    currentIslandName
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                      : 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                  }`}
                >
                  {currentIslandName ? `En tierra: ${currentIslandName}` : 'En el mar'}
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                {currentIslandName
                  ? `Construcción AoE activa en ${currentIslandName}. Los Refugios, Cuarteles, Búnkeres y Pueblos tienen muros sólidos: entra solo por la Puerta Sur.`
                  : 'Para construir edificios debes bajar a una isla (acércate a la orilla o pulsa F al desembarcar).'}
                {(() => {
                  const currIsl = discoveredIslands.find((x) => x.id === currentIslandId);
                  if (!currIsl?.cultureName) return null;
                  return (
                    <span
                      className="block font-semibold mt-1"
                      style={{ color: currIsl.cultureColor || '#7dd3fc' }}
                    >
                      {currIsl.cultureEmblem || '🧭'} Cultura {currIsl.cultureName}
                      {currIsl.cultureTradition ? ` · ${currIsl.cultureTradition}` : ''}
                    </span>
                  );
                })()}
                {state.hqIslandName && (
                  <span className="block text-emerald-300 font-semibold mt-1">
                    Cuartel establecido en: {state.hqIslandName}
                  </span>
                )}
              </div>

              {currentIslandStructures.length > 0 && (
                <div className="pt-2 border-t border-[#173652] space-y-1 max-h-28 overflow-y-auto deck-scroll pr-1">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-sky-300">
                    Estructuras en esta isla ({currentIslandStructures.length})
                  </div>
                  {currentIslandStructures.map((st) => {
                    const hp = st.hp ?? st.maxHp ?? 100;
                    const maxHp = st.maxHp ?? 100;
                    return (
                      <div
                        key={st.id}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#071522] border border-[#18344d] text-[10px]"
                      >
                        <span className="font-semibold text-slate-200 capitalize truncate">
                          {st.customName || st.kind.replace('_', ' ')} (Nv.{st.level})
                        </span>
                        <span className="font-mono-num text-emerald-300 shrink-0">
                          {Math.ceil(hp)}/{maxHp} HP
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 border-t border-[#173652] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wide text-emerald-300 font-bold">
                    Punto de Control Actual
                  </div>
                  <div className="text-[11px] text-slate-200 truncate">
                    {state.checkpoint?.label || 'Fondeadero Inicial'} (Día {state.checkpoint?.savedDay || 1})
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!inShelter && !hasBaseOnCurrentIsland}
                  onClick={onSaveCheckpoint}
                  className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer shrink-0"
                >
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  <span>Guardar aquí</span>
                </button>
              </div>
            </div>

            {/* Designate HQ Island */}
            <div className="rounded-lg p-3 bg-[#0b1f31] border border-amber-400/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                  <Flag className="w-3.5 h-3.5" />
                  <span>Elegir Tu Isla Cuartel</span>
                </div>
                <span className="text-[10px] text-emerald-300 font-semibold">
                  {state.hqIslandId ? 'Traslado libre' : 'Costo HQ: 16 Mad · 12 Cht · 4 Oro'}
                </span>
              </div>
              {discoveredIslands.length === 0 ? (
                <div className="text-[11px] text-slate-400 italic">
                  Descubre al menos una isla tocando su costa para poder designarla como Cuartel General.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-32 overflow-y-auto deck-scroll pr-1">
                  {discoveredIslands.map((isl) => {
                    const isCurrentHq = state.hqIslandId === isl.id;
                    const canEstablish = Boolean(state.hqIslandId) || canAfford(r, { mad: 16, cht: 12, oro: 4 });
                    return (
                      <div
                        key={isl.id}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border ${
                          isCurrentHq ? 'bg-[#102e2a] border-emerald-400/70' : 'bg-[#071522] border-[#18344d]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-slate-100 truncate">
                            {isl.name}
                            {currentIslandId === isl.id && <span className="ml-1 text-[10px] text-sky-300">(Aquí)</span>}
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                            <span className="capitalize">Bioma: {isl.biome}</span>
                            {isl.cultureName && (
                              <span style={{ color: isl.cultureColor || '#93c5fd' }}>
                                · {isl.cultureEmblem || '🧭'} {isl.cultureName}
                              </span>
                            )}
                          </div>
                        </div>
                        {isCurrentHq ? (
                          <span className="text-[10px] font-bold text-emerald-300 shrink-0">Cuartel Actual</span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canEstablish}
                            onClick={() => onDesignateHqIsland(isl.id)}
                            className="px-2 py-1 rounded bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-[10px] font-bold cursor-pointer shrink-0"
                          >
                            {state.hqIslandId ? 'Mover HQ' : 'Hacer HQ'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* AoE Buildings */}
            <div className="text-xs font-bold text-sky-300 pt-1">
              Edificios de Aldea e Imperio (Age of Empires)
            </div>
            {AOE_BUILDINGS_CATALOG.map((b) => (
              <UpgradeRow
                key={b.kind}
                title={`${b.name} (Edad ${AGE_ROMAN[b.minAge]})`}
                desc={b.description}
                cost={b.cost}
                bag={r}
                forceDisable={!currentIslandName || currentAge < b.minAge}
                buttonLabel={currentAge < b.minAge ? `Edad ${AGE_ROMAN[b.minAge]}` : 'Construir'}
                onClick={() => onBuildOnIsland(b.kind)}
              />
            ))}

            {/* Train AoE Units */}
            {onTrainIslandUnit && (
              <div className="rounded-lg p-3 bg-[#0d2235] border border-cyan-500/40 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-cyan-300">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-4 h-4" /> Reclutar Trabajadores y Defensores
                  </span>
                  <span className="font-mono-num">{popStats.pop}/{popStats.popCap}</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  <TradeRow
                    title="Aldeano Recolector (4 Mad · 3 Gui) — Tala, pica y huye del peligro"
                    disabled={!currentIslandName || popStats.pop >= popStats.popCap || r.mad < 4 || r.gui < 3}
                    onClick={() => onTrainIslandUnit('villager')}
                  />
                  <TradeRow
                    title="Granjero Cultivador (4 Mad · 2 Veg · 1 Agu) — Siembra, riega y acelera huertos"
                    disabled={!currentIslandName || popStats.pop >= popStats.popCap || r.mad < 4 || r.veg < 2 || r.agu < 1}
                    onClick={() => onTrainIslandUnit('farmer')}
                  />
                  <TradeRow
                    title="Guardia Armado (6 Hie · 4 Oro · Cuartel) — Defiende la isla de saqueadores"
                    disabled={
                      !currentIslandName ||
                      popStats.pop >= popStats.popCap ||
                      !currentIslandStructures.some((s) => s.kind === 'barracks') ||
                      r.hie < 6 ||
                      r.oro < 4
                    }
                    onClick={() => onTrainIslandUnit('guard')}
                  />
                  <TradeRow
                    title="Barco Patrulla (10 Mad · 6 Hie · 6 Oro · Muelle) — Intercepta piratas en el mar"
                    disabled={
                      !currentIslandName ||
                      popStats.pop >= popStats.popCap ||
                      !currentIslandStructures.some((s) => s.kind === 'patrol_dock') ||
                      r.mad < 10 ||
                      r.hie < 6 ||
                      r.oro < 6
                    }
                    onClick={() => onTrainIslandUnit('patrol_ship')}
                  />
                </div>
              </div>
            )}

            {/* Blacksmith Technologies */}
            {onResearchAoeTech && (
              <div className="space-y-1.5 pt-1">
                <div className="text-xs font-bold text-amber-300">
                  Investigaciones de Herrería Imperial
                </div>
                {AOE_TECHS_CATALOG.map((tech) => {
                  const done = state.aoeUpgrades?.includes(tech.id);
                  const canResearch = !done && currentAge >= tech.minAge && canAfford(r, tech.cost);
                  return (
                    <div
                      key={tech.id}
                      className={`rounded-lg p-2.5 border flex items-center justify-between gap-2 ${
                        done ? 'bg-[#102d2a] border-emerald-400/50' : 'bg-[#0b1f31] border-[#1c3b56]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-100">{tech.name}</div>
                        <div className="text-[10px] text-emerald-300">{tech.bonusText}</div>
                        {!done && (
                          <div className="text-[10px] font-mono-num text-amber-300">
                            Edad {AGE_ROMAN[tech.minAge]} · {formatCost(tech.cost)}
                          </div>
                        )}
                      </div>
                      {done ? (
                        <span className="text-[10px] font-bold text-emerald-300 shrink-0">Completa</span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canResearch}
                          onClick={() => onResearchAoeTech(tech.id)}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
                        >
                          Investigar
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Classic & Strategic Island Structures + Nuclear Chain */}
            <div className="text-xs font-bold text-lime-300 pt-1">
              Campamento, Defensas y Complejo Nuclear
            </div>
            <UpgradeRow
              title="Fogata de Campamento"
              desc="Ilumina la isla y reúne a tu tripulación para compartir historias de su pasado."
              cost={{ mad: 4 }}
              bag={r}
              forceDisable={!currentIslandName}
              buttonLabel="Encender"
              onClick={() => onBuildOnIsland('campfire')}
            />
            <UpgradeRow
              title="Almacén Seguro"
              desc="Protege tus recursos de los ladrones y suma +1 Oro cada día."
              cost={{ mad: 14, cht: 8 }}
              bag={r}
              forceDisable={!currentIslandName}
              buttonLabel="Construir"
              onClick={() => onBuildOnIsland('warehouse')}
            />
            <UpgradeRow
              title="Refugio Seguro (Con HP y Muro)"
              desc="Los enemigos golpean la puerta sin atravesarla y curas dentro."
              cost={{ mad: 12, cht: 6, hie: 4 }}
              bag={r}
              forceDisable={!currentIslandName}
              buttonLabel="Construir"
              onClick={() => onBuildOnIsland('shelter')}
            />
            <UpgradeRow
              title="Torreta de Isla"
              desc="Vigía armado permanente sobre la isla."
              cost={{ mad: 8, cht: 10, oro: 2 }}
              bag={r}
              forceDisable={!currentIslandName}
              buttonLabel="Construir"
              onClick={() => onBuildOnIsland('turret')}
            />
            <UpgradeRow
              title="Extractor de Recursos"
              desc="Extrae madera, carbón, hierro, chatarra o titanio automáticamente."
              cost={{ mad: 10, cht: 12, tit: 1 }}
              bag={r}
              forceDisable={!currentIslandName}
              buttonLabel="Construir"
              onClick={() => onBuildOnIsland('extractor')}
            />
            <UpgradeRow
              title="Antena de Radio Isleña"
              desc="Conecta islas en red de radio y neutraliza interferencias de hackers."
              cost={{ mad: 10, hie: 8, tec: 4 }}
              bag={r}
              forceDisable={!currentIslandName}
              buttonLabel="Construir"
              onClick={() => onBuildOnIsland('radio_antenna')}
            />
            <UpgradeRow
              title="Destilería Isleña"
              desc="Produce Alcohol/Ron periódicamente para abastecer a tu tripulación."
              cost={{ mad: 12, cht: 6, veg: 4 }}
              bag={r}
              forceDisable={!currentIslandName}
              buttonLabel="Construir"
              onClick={() => onBuildOnIsland('distillery')}
            />
            <UpgradeRow
              title="Laboratorio Nuclear"
              desc="Paso 1 de la cadena nuclear. Requiere Edad III+ o tecnología avanzada."
              cost={{ hie: 16, tit: 8, tec: 6, cri: 3 }}
              bag={r}
              forceDisable={!currentIslandName || state.nuclearLabBuilt}
              buttonLabel={state.nuclearLabBuilt ? 'Construido' : 'Construir'}
              onClick={() => onBuildOnIsland('nuclear_lab')}
            />
            <UpgradeRow
              title="Reactor Nuclear"
              desc="Paso 2: enriquece combustible atómico (requiere Laboratorio Nuclear)."
              cost={{ hie: 20, tit: 12, tec: 8, cri: 5, nuc_frag: 3 }}
              bag={r}
              forceDisable={!currentIslandName || !state.nuclearLabBuilt || state.nuclearReactorBuilt}
              buttonLabel={state.nuclearReactorBuilt ? 'Operativo' : 'Construir'}
              onClick={() => onBuildOnIsland('nuclear_reactor')}
            />
            {onCraftRadiationSuit && (
              <div className="rounded-lg p-2.5 bg-[#0b1f31] border border-lime-400/40 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-lime-300">
                    Traje Antirradiación (Paso 3)
                  </div>
                  <div className="text-[11px] text-slate-300">
                    Bloquea 90% de la radiación del reactor y zonas tóxicas.
                  </div>
                  {!state.radiationSuitCrafted && (
                    <div className="text-[10px] font-mono-num text-amber-300">
                      6 Tit · 4 Cri · 4 Tec · 6 Cht
                    </div>
                  )}
                </div>
                {state.radiationSuitCrafted ? (
                  <span className="text-[11px] font-bold text-lime-300 shrink-0">Equipado</span>
                ) : (
                  <button
                    type="button"
                    disabled={!state.nuclearLabBuilt || !canAfford(r, { tit: 6, cri: 4, tec: 4, cht: 6 })}
                    onClick={onCraftRadiationSuit}
                    className="min-h-[38px] px-3 py-1 rounded-lg bg-lime-500 hover:bg-lime-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold cursor-pointer shrink-0"
                  >
                    Fabricar
                  </button>
                )}
              </div>
            )}

            {/* Custom Island Settlements */}
            <div className="rounded-lg p-3 bg-[#0d2235] border border-amber-400/55 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-amber-300">
                  Fundar Pueblo → Reino → Imperio
                </div>
                <span className="text-[10px] font-mono-num text-emerald-300">
                  {allSettlements.length} fundado(s)
                </span>
              </div>
              <div className="space-y-1.5 bg-[#071522]/85 border border-[#1a3a57] rounded-lg p-2">
                <input
                  type="text"
                  maxLength={24}
                  value={settlementNameInput}
                  onChange={(e) => setSettlementNameInput(e.target.value)}
                  placeholder="Nombre del pueblo o reino..."
                  className="w-full min-h-[38px] px-2.5 py-1 rounded bg-[#0a1c2d] border border-[#285073] text-xs text-slate-100"
                />
                <div className="flex items-center gap-1 flex-wrap">
                  {(
                    [
                      ['dorado', 'Dorado', 'bg-amber-400'],
                      ['esmeralda', 'Esmeralda', 'bg-emerald-400'],
                      ['carmesi', 'Carmesí', 'bg-rose-500'],
                      ['cian', 'Cian', 'bg-cyan-400'],
                    ] as const
                  ).map(([id, label, dotClass]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSettlementBannerInput(id)}
                      className={`px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer border ${
                        settlementBannerInput === id
                          ? 'bg-[#173957] border-amber-300 text-white'
                          : 'bg-[#081726] border-[#1d3e5b] text-slate-300'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${dotClass}`} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] font-mono-num text-emerald-300">
                    14 Mad · 8 Cht · 3 Veg
                  </span>
                  <button
                    type="button"
                    disabled={!currentIslandName || !canAfford(r, { mad: 14, cht: 8, veg: 3 })}
                    onClick={() =>
                      onFoundSettlement(
                        settlementNameInput.trim() || 'Puerto Horizonte',
                        settlementBannerInput
                      )
                    }
                    className="min-h-[38px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-[11px] font-extrabold cursor-pointer shrink-0"
                  >
                    Fundar Pueblo
                  </button>
                </div>
              </div>

              {currentIslandSettlements.map((st) => {
                const tierName = st.level >= 3 ? 'Imperio' : st.level === 2 ? 'Reino' : 'Pueblo';
                const nextCost =
                  st.level === 1
                    ? { mad: 18, hie: 6, oro: 6 }
                    : st.level === 2
                      ? { hie: 12, tit: 4, cri: 2, oro: 12 }
                      : null;
                return (
                  <div key={st.id} className="rounded-lg p-2 bg-[#071522] border border-[#244a6d] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-100 truncate">
                        {tierName} {st.customName || 'Sin Nombre'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#122e47] text-[10px] font-bold text-amber-300">
                        Nv.{st.level}
                      </span>
                    </div>
                    {nextCost && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono-num text-amber-200">{formatCost(nextCost)}</span>
                        <button
                          type="button"
                          disabled={!canAfford(r, nextCost)}
                          onClick={() => onUpgradeSettlement(st.id)}
                          className="min-h-[36px] px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                        >
                          {st.level === 1 ? 'Elevar a Reino' : 'Proclamar Imperio'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'clans' && (
          <ClansTabPanel
            state={state}
            roomState={roomState}
            clanBotRoster={clanBotRoster}
            onFoundOrUpgradeClan={onFoundOrUpgradeClan}
            onUnlockClanPerk={onUnlockClanPerk}
            onClanAction={onClanAction}
            onJoinRoomClan={onJoinRoomClan}
            onLeaveRoomClan={onLeaveRoomClan}
            onLeaveAnyClan={onLeaveAnyClan}
            onJoinRivalClan={onJoinRivalClan}
            onBreakBotAlliance={onBreakBotAlliance}
            onBreakRivalClanAlliance={onBreakRivalClanAlliance}
            onToggleClanBot={onToggleClanBot}
            onPayClanUpkeep={onPayClanUpkeep}
            onUpgradeClanBastion={onUpgradeClanBastion}
          />
        )}

        {tab === 'bodega' && onDepositResource && onWithdrawResource && onDepositSurplus && onUpgradeShipHold && (
          <StorageTabPanel
            state={state}
            currentIslandId={currentIslandId}
            currentIslandName={currentIslandName}
            holdGate={getShipHoldGateStatus(state, state.shipHoldLevel || 1, worldNpcs, playerX, playerY)}
            onDepositResource={onDepositResource}
            onWithdrawResource={onWithdrawResource}
            onDepositSurplus={onDepositSurplus}
            onUpgradeShipHold={onUpgradeShipHold}
            onSwitchToIslandsTab={() => onTabChange('islands')}
          />
        )}

        {tab === 'farm' && (
          <FarmTabPanel
            state={state}
            currentIslandId={currentIslandId}
            currentIslandName={currentIslandName}
            onEatVeg={onEatVeg}
            onCookGreenStew={onCookGreenStew}
            onBuildFarmPlot={onBuildFarmPlot}
            onTrainIslandUnit={onTrainIslandUnit}
            onPlantCrop={onPlantCrop}
            onWaterPlot={onWaterPlot}
            onFeedCaptiveAnimal={onFeedCaptiveAnimal}
            onBreedCaptiveAnimal={onBreedCaptiveAnimal}
          />
        )}

        {tab === 'kingdoms' && (
          <KingdomsTabPanel
            state={state}
            nearbyVillage={nearbyVillage}
            onVillageAction={onVillageAction}
            onKingdomAction={onKingdomAction}
            onDeclareIslandWar={onDeclareIslandWar}
            onBreakKingdomAlliance={onBreakKingdomAlliance}
          />
        )}

        {tab === 'trade' && <TradeTabPanel resources={r} onTrade={onTrade} />}

        {tab === 'crew' && (
          <CrewTabPanel
            state={state}
            onRecruitOrUpgradeSurvivor={onRecruitOrUpgradeSurvivor}
            onTalkToNpc={onTalkToNpc}
            onUpgradeHaki={onUpgradeHaki}
            onToggleArmamentHaki={onToggleArmamentHaki}
            onActivateConquerorHaki={onActivateConquerorHaki}
          />
        )}

        {tab === 'family' && (
          <FamilyTabPanel
            state={state}
            onToggleDonorSkin={onToggleDonorSkin}
            onSelectTitle={onSelectTitle}
            onHaveChild={onHaveChild}
            onSendChildMission={onSendChildMission}
            onRomanceAction={onRomanceAction}
          />
        )}

        {tab === 'relics' && (
          <RelicsTabPanel
            state={state}
            onToggleRelic={onToggleRelic}
            onUnlockSecondRelicSlot={onUnlockSecondRelicSlot}
          />
        )}

        {tab === 'achievements' && <AchievementsTabPanel state={state} />}
      </div>

      <div className="px-3 py-2 bg-[#0a1d2e] border-t border-[#193852] text-[11px] text-slate-300 flex items-center justify-between">
        <span>En mano:</span>
        <span className="font-semibold text-amber-300 truncate max-w-[200px]">
          {WEAPON_MAP[state.hotbar[state.equippedSlot]]?.name || 'Ninguna'}
        </span>
      </div>
    </aside>
  );
});

export type { ResourceKey };

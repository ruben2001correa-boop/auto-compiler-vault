import { memo } from 'react';
import { Anchor, ArrowDownToLine, ArrowUpFromLine, Boxes, Package, ShieldAlert, Sparkles } from 'lucide-react';
import { canAfford } from '../../game/constants';
import type { GateCheckResult } from '../../game/progressionGates';
import type { PersistentState, ResourceKey } from '../../game/types';
import {
  MAX_SHIP_HOLD_LEVEL,
  getActivePocketSoftLimit,
  getIslandWarehouseCapacity,
  getIslandWarehouseCount,
  getResourceBagTotal,
  getShipHoldCapacity,
  getShipHoldUpgradeCost,
} from '../../game/warehouseSystem';
import { formatCost } from './drawerShared';

const RESOURCE_LABELS: Record<ResourceKey, { label: string; color: string }> = {
  mad: { label: 'Madera', color: 'text-amber-300' },
  cht: { label: 'Chatarra', color: 'text-cyan-300' },
  car: { label: 'Carbón', color: 'text-slate-300' },
  hie: { label: 'Hierro', color: 'text-slate-200' },
  oro: { label: 'Oro', color: 'text-yellow-300' },
  tit: { label: 'Titanio', color: 'text-sky-300' },
  cri: { label: 'Cristal', color: 'text-purple-300' },
  tec: { label: 'Pieza Tech', color: 'text-teal-300' },
  mad_adan: { label: 'Árbol Adán', color: 'text-emerald-300' },
  pez: { label: 'Pez', color: 'text-sky-200' },
  veg: { label: 'Verdura', color: 'text-lime-300' },
  agu: { label: 'Agua', color: 'text-blue-300' },
  gui: { label: 'Guiso', color: 'text-emerald-200' },
  alc: { label: 'Ron', color: 'text-orange-300' },
  frag_epico: { label: 'Frag. Épico', color: 'text-purple-300' },
  frag_legendario: { label: 'Frag. Legendario', color: 'text-amber-300' },
  frag_divino: { label: 'Frag. Divino', color: 'text-yellow-200' },
  cel_frag: { label: 'Frag. Celestial', color: 'text-cyan-200' },
  nuc_frag: { label: 'Frag. Nuclear', color: 'text-lime-300' },
};

const DISPLAY_ORDER: ResourceKey[] = [
  'mad',
  'cht',
  'car',
  'hie',
  'oro',
  'tit',
  'cri',
  'tec',
  'mad_adan',
  'pez',
  'veg',
  'agu',
  'gui',
  'alc',
  'frag_epico',
  'frag_legendario',
  'frag_divino',
  'cel_frag',
  'nuc_frag',
];

export const StorageTabPanel = memo(function StorageTabPanel({
  state,
  currentIslandId,
  currentIslandName,
  holdGate,
  onDepositResource,
  onWithdrawResource,
  onDepositSurplus,
  onUpgradeShipHold,
  onSwitchToIslandsTab,
}: {
  state: PersistentState;
  currentIslandId: string | null;
  currentIslandName: string | null;
  holdGate?: GateCheckResult;
  onDepositResource: (target: 'ship' | 'island', key: ResourceKey, amount: number) => void;
  onWithdrawResource: (source: 'ship' | 'island', key: ResourceKey, amount: number) => void;
  onDepositSurplus: (target: 'ship' | 'island') => void;
  onUpgradeShipHold: () => void;
  onSwitchToIslandsTab?: () => void;
}) {
  const pocketUsed = getResourceBagTotal(state.resources);
  const pocketCap = getActivePocketSoftLimit(state);
  const holdLv = Math.max(1, state.shipHoldLevel || 1);
  const shipCargo = state.shipCargo || {};
  const shipUsed = getResourceBagTotal(shipCargo);
  const shipCap = getShipHoldCapacity(holdLv);
  const nextHoldCost = getShipHoldUpgradeCost(holdLv);

  const whCount = currentIslandId ? getIslandWarehouseCount(state, currentIslandId) : 0;
  const whCap = currentIslandId ? getIslandWarehouseCapacity(state, currentIslandId) : 0;
  const whBag = (currentIslandId && state.islandWarehouses?.[currentIslandId]) || {};
  const whUsed = getResourceBagTotal(whBag);

  const activeRows = DISPLAY_ORDER.filter(
    (k) =>
      (state.resources[k] || 0) > 0 ||
      (shipCargo[k] || 0) > 0 ||
      (whBag[k] || 0) > 0
  );

  return (
    <div className="space-y-3">
      {/* Summary Header */}
      <div className="rounded-xl p-3 bg-[#091c2d] border border-[#1f4263] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
            <Boxes className="w-4 h-4" />
            <span>Logística, Bodega del Navío y Almacenes</span>
          </div>
          <span className="text-[10px] font-mono-num px-2 py-0.5 rounded bg-[#06131f] border border-[#1c3e5e] text-cyan-200">
            Mochila: {pocketUsed}/{pocketCap}
          </span>
        </div>
        <p className="text-[10.5px] text-slate-300 leading-snug">
          Tu mochila activa prioriza lo esencial en ruta. Lo guardado en la{' '}
          <b className="text-sky-300">Bodega del Navío</b> o en un{' '}
          <b className="text-emerald-300">Almacén Isleño</b> queda protegido contra pérdidas al caer en combate.
        </p>
      </div>

      {/* Ship Hold Card */}
      <div className="rounded-xl p-3 bg-[#0b1f31] border border-sky-500/45 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-sky-300 flex items-center gap-1.5">
              <Anchor className="w-3.5 h-3.5" />
              <span>Bodega del Navío (Nv.{holdLv}/{MAX_SHIP_HOLD_LEVEL})</span>
            </div>
            <div className="text-[10.5px] font-mono-num text-slate-300 mt-0.5">
              Ocupación: <b className="text-sky-200">{shipUsed}</b> / {shipCap} unidades
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDepositSurplus('ship')}
            disabled={pocketUsed <= Math.floor(pocketCap * 0.65) || shipUsed >= shipCap}
            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-[10.5px] font-bold cursor-pointer shrink-0"
          >
            Guardar Excedentes
          </button>
        </div>

        <div className="w-full h-2 rounded-full bg-[#06131f] overflow-hidden border border-[#1b3a56]">
          <div
            className="h-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-all"
            style={{ width: `${Math.min(100, Math.round((shipUsed / Math.max(1, shipCap)) * 100))}%` }}
          />
        </div>

        {nextHoldCost ? (
          <div className="pt-2 border-t border-[#183854] flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold text-amber-200">
                Ampliar Bodega a Nv.{holdLv + 1} ({getShipHoldCapacity(holdLv + 1)} esp.)
              </div>
              <div className="text-[10px] font-mono-num text-amber-300">
                Costo: {formatCost(nextHoldCost)}
              </div>
              {holdGate && !holdGate.allowed && (
                <div className="text-[9.5px] text-rose-300 flex items-center gap-1 mt-0.5">
                  <ShieldAlert className="w-3 h-3 shrink-0" />
                  <span>{holdGate.reason}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={!canAfford(state.resources, nextHoldCost) || (holdGate ? !holdGate.allowed : false)}
              onClick={onUpgradeShipHold}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-[11px] font-extrabold cursor-pointer shrink-0 inline-flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              <span>Ampliar</span>
            </button>
          </div>
        ) : (
          <div className="text-[10px] font-bold text-emerald-300">
            ★ Bodega del Navío al nivel máximo ({shipCap} espacios).
          </div>
        )}
      </div>

      {/* Island Warehouse Card */}
      <div className="rounded-xl p-3 bg-[#0b1f31] border border-emerald-500/40 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" />
              <span>
                {currentIslandName
                  ? `Almacén en ${currentIslandName}`
                  : 'Almacén Isleño'}
              </span>
            </div>
            {currentIslandId && whCap > 0 ? (
              <div className="text-[10.5px] font-mono-num text-slate-300 mt-0.5">
                {whCount} almacén(es) · Ocupación: <b className="text-emerald-200">{whUsed}</b> / {whCap}
              </div>
            ) : (
              <div className="text-[10.5px] text-slate-400 mt-0.5">
                {currentIslandId
                  ? 'No has construido un Almacén en esta isla todavía.'
                  : 'Desembarca en una isla con Almacén construido para depositar aquí.'}
              </div>
            )}
          </div>
          {currentIslandId && whCap > 0 ? (
            <button
              type="button"
              onClick={() => onDepositSurplus('island')}
              disabled={pocketUsed <= Math.floor(pocketCap * 0.65) || whUsed >= whCap}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10.5px] font-bold cursor-pointer shrink-0"
            >
              Depositar Exc.
            </button>
          ) : (
            onSwitchToIslandsTab && (
              <button
                type="button"
                onClick={onSwitchToIslandsTab}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#12304a] hover:bg-[#194063] border border-emerald-400/40 text-emerald-200 text-[10px] font-bold cursor-pointer shrink-0"
              >
                Ir a Islas
              </button>
            )
          )}
        </div>
      </div>

      {/* Resource Transfer Matrix */}
      <div className="space-y-1.5">
        <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
          Transferencia de Materiales ({activeRows.length} tipos activos)
        </div>
        {activeRows.length === 0 ? (
          <div className="rounded-lg p-3 bg-[#081726] border border-[#1a3a57] text-[11px] text-slate-400 text-center">
            Recolecta madera, minerales o provisiones en las islas para almacenarlos aquí.
          </div>
        ) : (
          activeRows.map((k) => {
            const meta = RESOURCE_LABELS[k];
            const pocketAmt = Math.floor(state.resources[k] || 0);
            const shipAmt = Math.floor(shipCargo[k] || 0);
            const whAmt = Math.floor(whBag[k] || 0);

            return (
              <div
                key={k}
                className="rounded-lg p-2.5 bg-[#081726] border border-[#1a3a57] space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-xs font-extrabold ${meta.color}`}>{meta.label}</span>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-num">
                    <span className="text-slate-200">Mochila: <b>{pocketAmt}</b></span>
                    <span className="text-sky-300">Bodega: <b>{shipAmt}</b></span>
                    {whCap > 0 && <span className="text-emerald-300">Isla: <b>{whAmt}</b></span>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pocketAmt <= 0 || shipUsed >= shipCap}
                    onClick={() => onDepositResource('ship', k, 1)}
                    className="px-2 py-1 rounded bg-sky-700/80 hover:bg-sky-600 disabled:opacity-35 text-white text-[10px] font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <ArrowDownToLine className="w-3 h-3" />
                    <span>+1 Bodega</span>
                  </button>
                  <button
                    type="button"
                    disabled={pocketAmt <= 0 || shipUsed >= shipCap}
                    onClick={() => onDepositResource('ship', k, Math.min(5, pocketAmt))}
                    className="px-2 py-1 rounded bg-sky-700/80 hover:bg-sky-600 disabled:opacity-35 text-white text-[10px] font-bold cursor-pointer"
                  >
                    +5 Bodega
                  </button>
                  <button
                    type="button"
                    disabled={shipAmt <= 0}
                    onClick={() => onWithdrawResource('ship', k, Math.min(5, shipAmt))}
                    className="px-2 py-1 rounded bg-[#153552] hover:bg-[#1e4970] disabled:opacity-35 text-sky-200 text-[10px] font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <ArrowUpFromLine className="w-3 h-3" />
                    <span>Sacar Bodega</span>
                  </button>

                  {whCap > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={pocketAmt <= 0 || whUsed >= whCap}
                        onClick={() => onDepositResource('island', k, Math.min(5, pocketAmt))}
                        className="px-2 py-1 rounded bg-emerald-700/80 hover:bg-emerald-600 disabled:opacity-35 text-white text-[10px] font-bold cursor-pointer"
                      >
                        +5 Isla
                      </button>
                      <button
                        type="button"
                        disabled={whAmt <= 0}
                        onClick={() => onWithdrawResource('island', k, Math.min(5, whAmt))}
                        className="px-2 py-1 rounded bg-[#12382c] hover:bg-[#1a4f3e] disabled:opacity-35 text-emerald-200 text-[10px] font-bold cursor-pointer"
                      >
                        Sacar Isla
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});

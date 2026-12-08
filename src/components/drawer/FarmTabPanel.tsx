import { memo, useState } from 'react';
import {
  canAfford,
  getIslandCorralLimit,
  getPopulationStats,
  getRaftCorralLimit,
} from '../../game/constants';
import { ANIMAL_RANCH_INFO, CROPS_CATALOG } from '../../game/socialAndKingdoms';
import type { CropKind, PersistentState } from '../../game/types';
import { formatCost } from './drawerShared';

export const FarmTabPanel = memo(function FarmTabPanel({
  state,
  currentIslandId,
  currentIslandName,
  onEatVeg,
  onCookGreenStew,
  onBuildFarmPlot,
  onTrainIslandUnit,
  onPlantCrop,
  onWaterPlot,
  onFeedCaptiveAnimal,
  onBreedCaptiveAnimal,
}: {
  state: PersistentState;
  currentIslandId: string | null;
  currentIslandName: string | null;
  onEatVeg: () => void;
  onCookGreenStew: () => void;
  onBuildFarmPlot: (location: 'raft' | 'island') => void;
  onTrainIslandUnit?: (kind: 'villager' | 'farmer' | 'guard' | 'patrol_ship') => void;
  onPlantCrop: (plotId: string, crop: CropKind) => void;
  onWaterPlot: (plotId: string) => void;
  onFeedCaptiveAnimal: (animalId: string) => void;
  onBreedCaptiveAnimal: (animalId: string) => void;
}) {
  const [selectedCrop, setSelectedCrop] = useState<CropKind>('algas');
  const r = state.resources;
  const raftPlotsCount = state.farmPlots.filter((p) => p.location === 'raft').length;
  const raftAnimalsCount = state.captiveAnimals.filter((a) => a.location === 'raft').length;
  const islandAnimalsCount = state.captiveAnimals.filter(
    (a) => a.location === 'island' && (!currentIslandId || a.islandId === currentIslandId)
  ).length;
  const raftCorralLimit = getRaftCorralLimit(state.raft.level);
  const islandCorralLimit = getIslandCorralLimit(state, currentIslandId);
  const popStats = getPopulationStats(state);

  return (
    <div className="space-y-3">
      <div className="rounded-lg p-2.5 bg-[#0d2235] border border-emerald-500/50 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-lime-300">
            Despensa Verde ({r.veg} Cultivos)
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={r.veg <= 0 || (state.hp >= state.maxHp && state.st >= state.maxSt)}
            onClick={onEatVeg}
            className="min-h-[40px] px-2 py-1.5 rounded bg-lime-600 hover:bg-lime-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
          >
            Comer 1 Veg (+22 HP/ST)
          </button>
          <button
            type="button"
            disabled={r.veg < 2 || r.pez < 1}
            onClick={onCookGreenStew}
            className="min-h-[40px] px-2 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
          >
            2 Veg + 1 Pez → +1 Guiso
          </button>
        </div>
      </div>

      <div className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#1d3e5b] space-y-2">
        <div className="text-xs font-bold text-amber-300">
          Huertos de Cultivo ({raftPlotsCount}/4 Balsa)
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={raftPlotsCount >= 4 || r.mad < 4 || r.agu < 2}
            onClick={() => onBuildFarmPlot('raft')}
            className="min-h-[40px] px-2 py-1.5 rounded bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-[11px] font-bold cursor-pointer"
          >
            Huerto Balsa (4 Mad · 2 Agu)
          </button>
          <button
            type="button"
            disabled={!currentIslandName || r.mad < 4 || r.agu < 2}
            onClick={() => onBuildFarmPlot('island')}
            className="min-h-[40px] px-2 py-1.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
          >
            Huerto Isla (4 Mad · 2 Agu)
          </button>
        </div>

        {onTrainIslandUnit && (
          <div className="pt-1.5 border-t border-[#183852] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-emerald-300">
                Reclutar Granjero en esta Isla ({popStats.farmers} activos · {popStats.pop}/{popStats.popCap})
              </div>
              <div className="text-[10px] text-slate-300">
                Siembra, riega y acelera los huertos de la isla automáticamente.
              </div>
            </div>
            <button
              type="button"
              disabled={!currentIslandName || popStats.pop >= popStats.popCap || r.mad < 4 || r.veg < 2 || r.agu < 1}
              onClick={() => onTrainIslandUnit('farmer')}
              className="min-h-[38px] px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer shrink-0"
            >
              Reclutar (4 Mad · 2 Veg · 1 Agu)
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1">
          {CROPS_CATALOG.map((crop) => (
            <button
              key={crop.id}
              type="button"
              onClick={() => setSelectedCrop(crop.id)}
              className={`px-2 py-1.5 rounded border text-left text-[10px] cursor-pointer ${
                selectedCrop === crop.id
                  ? 'bg-[#143752] border-amber-400 text-amber-200 font-bold'
                  : 'bg-[#071522] border-[#18344d] text-slate-300'
              }`}
            >
              <div>{crop.name}</div>
              <div className="text-[9px] text-emerald-300">
                {formatCost(crop.seedCost)} → +{crop.yieldVeg} Veg
              </div>
            </button>
          ))}
        </div>
      </div>

      {state.farmPlots.map((plot, idx) => {
        const cropDef = plot.crop ? CROPS_CATALOG.find((c) => c.id === plot.crop) : null;
        const chosenCrop = CROPS_CATALOG.find((c) => c.id === selectedCrop)!;
        const canPlant = canAfford(r, chosenCrop.seedCost);
        return (
          <div
            key={plot.id}
            className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#1d3e5b] flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-100">
                Parcela #{idx + 1} · {plot.location === 'raft' ? 'En Navío' : 'En Isla'}
              </div>
              {cropDef ? (
                <div className="text-[11px] text-emerald-300">
                  {cropDef.name} · {Math.min(100, Math.round(plot.growth))}%
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">Lista para sembrar</div>
              )}
            </div>
            {!plot.crop ? (
              <button
                type="button"
                disabled={!canPlant}
                onClick={() => onPlantCrop(plot.id, selectedCrop)}
                className="min-h-[38px] px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer shrink-0"
              >
                Sembrar
              </button>
            ) : (
              <button
                type="button"
                disabled={plot.watered || r.agu < 1}
                onClick={() => onWaterPlot(plot.id)}
                className="min-h-[38px] px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer shrink-0"
              >
                {plot.watered ? 'Regado' : 'Regar (1 Agu)'}
              </button>
            )}
          </div>
        );
      })}

      <div className="pt-2 border-t border-[#193852] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-amber-300">Corral Visible</span>
          <span className="font-mono-num text-[10px] font-bold text-sky-300">
            Navío {raftAnimalsCount}/{raftCorralLimit} · Isla {islandAnimalsCount}/{islandCorralLimit}
          </span>
        </div>
        {state.captiveAnimals.map((cap) => {
          const info = ANIMAL_RANCH_INFO[cap.kind];
          const pct = Math.min(100, Math.round((cap.prodTimer / cap.prodInterval) * 100));
          const locCount =
            cap.location === 'raft'
              ? raftAnimalsCount
              : state.captiveAnimals.filter(
                  (a) => a.location === 'island' && a.islandId === cap.islandId
                ).length;
          const locLimit =
            cap.location === 'raft'
              ? raftCorralLimit
              : getIslandCorralLimit(state, cap.islandId);
          return (
            <div
              key={cap.id}
              className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#1d3e5b] space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-100">
                  {cap.name} · Nv.{cap.level}
                </span>
                <span className="text-[10px] font-mono-num text-emerald-300">
                  +{info.yieldAmt + (cap.level - 1)} {info.yieldKey.toUpperCase()} ({pct}%)
                </span>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={r.veg < 1}
                  onClick={() => onFeedCaptiveAnimal(cap.id)}
                  className="flex-1 min-h-[38px] px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                >
                  Alimentar (1 Veg)
                </button>
                <button
                  type="button"
                  disabled={locCount >= locLimit || r.veg < 2 || r.agu < 2}
                  onClick={() => onBreedCaptiveAnimal(cap.id)}
                  className="flex-1 min-h-[38px] px-2 py-1 rounded bg-pink-600 hover:bg-pink-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                >
                  {locCount >= locLimit ? 'Lleno' : 'Criar (2 Veg · 2 Agu)'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

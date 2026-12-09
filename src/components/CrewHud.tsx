import { ChevronDown, ChevronUp, MessageCircle, Users } from 'lucide-react';
import { memo, useState } from 'react';
import { SURVIVORS_CATALOG } from '../game/destinyTree';
import { MOOD_META } from '../game/needsAndPsychology';
import type { PersistentState, SurvivorId } from '../game/types';

export type CrewStatusTone = 'combat' | 'swim' | 'repair' | 'patrol';

export interface CrewHudProps {
  survivors: PersistentState['survivors'];
  npcMoods: PersistentState['npcMoods'];
  crewStatuses: Partial<Record<SurvivorId, { label: string; tone: CrewStatusTone }>>;
  topPx: number;
  leftPx: number;
  widthPx?: number;
  maxHeightPx: number;
  compactByDefault: boolean;
  onOpenCrewTab: () => void;
  onTalkToNpc: (npcId: string) => void;
}

const CREW_HUD_COLLAPSED_KEY = 'mareamutante_crew_hud_collapsed_v1';

function loadCrewHudCollapsed(defaultCollapsed: boolean): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return defaultCollapsed;
  try {
    const raw = window.localStorage.getItem(CREW_HUD_COLLAPSED_KEY);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore storage read errors
  }
  return defaultCollapsed;
}

function saveCrewHudCollapsed(collapsed: boolean): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CREW_HUD_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // ignore storage write errors
  }
}

export const CrewHud = memo(function CrewHud({
  survivors,
  npcMoods,
  crewStatuses,
  topPx,
  leftPx,
  widthPx = 144,
  maxHeightPx,
  compactByDefault,
  onOpenCrewTab,
  onTalkToNpc,
}: CrewHudProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    loadCrewHudCollapsed(compactByDefault)
  );
  const activeCrew = survivors.filter((sv) => sv.unlocked);

  if (activeCrew.length === 0) return null;

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      saveCrewHudCollapsed(next);
      return next;
    });
  };

  const toneBadge: Record<CrewStatusTone, string> = {
    combat: 'text-rose-300 bg-rose-500/20 border-rose-400/40',
    swim: 'text-sky-200 bg-sky-500/20 border-sky-400/40',
    repair: 'text-amber-200 bg-amber-500/20 border-amber-400/40',
    patrol: 'text-emerald-200 bg-emerald-500/15 border-emerald-400/30',
  };

  const toneDot: Record<CrewStatusTone, string> = {
    combat: 'bg-rose-400',
    swim: 'bg-sky-400',
    repair: 'bg-amber-400',
    patrol: 'bg-emerald-400',
  };

  return (
    <aside
      aria-label="Estado de la tripulación activa"
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        top: `${topPx}px`,
        left: `${leftPx}px`,
        width: `${widthPx}px`,
        maxHeight: `${Math.max(36, maxHeightPx)}px`,
      }}
      className="absolute z-20 bg-[#061522]/35 hover:bg-[#061522]/85 focus-within:bg-[#061522]/85 backdrop-blur-[2px] border border-[#224766]/50 rounded-lg p-1 shadow-md opacity-60 hover:opacity-100 focus-within:opacity-100 transition-all flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between gap-1 px-1 pb-0.5 shrink-0">
        <button
          type="button"
          onClick={onOpenCrewTab}
          className="flex items-center gap-1 text-[10px] font-bold text-amber-200 hover:text-amber-100 cursor-pointer truncate"
          title="Gestionar tripulación"
        >
          <Users className="w-3 h-3 text-amber-300 shrink-0" />
          <span>Trip. ({activeCrew.length})</span>
        </button>
        <button
          type="button"
          onClick={toggleCollapsed}
          className="p-0.5 rounded bg-[#0c2438]/60 hover:bg-[#12334f] text-slate-300 cursor-pointer shrink-0"
          aria-label={collapsed ? 'Expandir tripulación' : 'Recoger tripulación'}
          title={collapsed ? 'Ver miembros de la tripulación' : 'Recoger panel'}
        >
          {collapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
        </button>
      </div>

      {!collapsed && (
        <div className="min-h-0 flex-1 flex flex-col gap-1 overflow-y-auto deck-scroll pr-0.5">
          {activeCrew.map((sv) => {
            const def = SURVIVORS_CATALOG.find((c) => c.id === sv.id);
            if (!def) return null;
            const status = crewStatuses[sv.id] || { label: 'Patrulla', tone: 'patrol' as const };
            const shortName = sv.id === 'vega' ? 'Vega' : def.name.split(' ')[0];
            const npcMoodKey = npcMoods?.[sv.id]?.mood || 'equilibrio';
            const moodMeta = MOOD_META[npcMoodKey] || MOOD_META.equilibrio;

            return (
              <div
                key={sv.id}
                className={`w-full px-1.5 py-1 rounded border flex items-center gap-1 transition-all duration-150 ${moodMeta.bgClass} ${moodMeta.borderClass} hover:brightness-125`}
              >
                <button
                  type="button"
                  onClick={onOpenCrewTab}
                  title={`${def.name} (Nv.${sv.level}) · ${status.label} · Actitud: ${moodMeta.label}`}
                  className="min-w-0 flex-1 text-left flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform duration-150"
                >
                  <div
                    className="relative w-5 h-5 rounded-full shrink-0 border border-slate-900 flex items-center justify-center shadow-xs"
                    style={{ backgroundColor: def.color }}
                  >
                    <span
                      className="w-3 h-1.5 rounded-t-full border border-black/30 -mt-1.5"
                      style={{ backgroundColor: def.hatColor }}
                    />
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-[#061522] ${toneDot[status.tone]}`}
                    />
                  </div>

                  <div className="min-w-0 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-1 leading-none">
                      <span className="text-[10px] font-bold text-slate-100 truncate">
                        {shortName}
                      </span>
                      <span className="text-[9px] font-mono-num font-extrabold text-amber-300 shrink-0">
                        Nv.{sv.level}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                      <span
                        className={`inline-block px-1 py-[1px] rounded border text-[8px] font-semibold leading-none ${toneBadge[status.tone]}`}
                      >
                        {status.label}
                      </span>
                      <span
                        className={`inline-block px-1 py-[1px] rounded border text-[8px] font-semibold leading-none ${moodMeta.bgClass} ${moodMeta.borderClass} ${moodMeta.textClass}`}
                      >
                        {moodMeta.shortLabel}
                      </span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onTalkToNpc(sv.id)}
                  title={`Hablar con ${def.name} (3 ocasiones)`}
                  aria-label={`Hablar con ${def.name}`}
                  className="p-1 rounded bg-cyan-500/20 hover:bg-cyan-400/35 active:scale-90 transition-all duration-150 border border-cyan-400/45 text-cyan-200 cursor-pointer shrink-0"
                >
                  <MessageCircle className="w-2.5 h-2.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
});

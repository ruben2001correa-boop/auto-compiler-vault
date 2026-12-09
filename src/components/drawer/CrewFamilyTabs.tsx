import { Compass, History, MessageCircle } from 'lucide-react';
import { memo, useState } from 'react';
import {
  HAKI_UNLOCK_REQ,
  canAfford,
  getCrewUpgradeCost,
  getHakiBonuses,
  getHakiUpgradeCost,
  getMaxRelicSlots,
} from '../../game/constants';
import { ACHIEVEMENTS_CATALOG, SURVIVORS_CATALOG, getCrewLevelScaling } from '../../game/destinyTree';
import { MOOD_META } from '../../game/needsAndPsychology';
import { getNpcMoodState } from '../../game/npcConversations';
import { canAwakenHakiWithGates, getHakiBranchGateStatus } from '../../game/progressionGates';
import {
  RELICS_CATALOG,
  getRelicRankColor,
  getSecondRelicSlotRequirementStatus,
} from '../../game/relics';
import { ROMANCE_CANDIDATES, TITLES_CATALOG } from '../../game/socialAndKingdoms';
import type { PersistentState, ResourceBag, SurvivorId } from '../../game/types';
import { formatCost } from './drawerShared';

export const CrewTabPanel = memo(function CrewTabPanel({
  state,
  onRecruitOrUpgradeSurvivor,
  onTalkToNpc,
  onUpgradeHaki,
  onToggleArmamentHaki,
  onActivateConquerorHaki,
}: {
  state: PersistentState;
  onRecruitOrUpgradeSurvivor: (id: SurvivorId) => void;
  onTalkToNpc: (npcId: string) => void;
  onUpgradeHaki?: (branch: 'observation' | 'armament' | 'conqueror') => void;
  onToggleArmamentHaki?: () => void;
  onActivateConquerorHaki?: () => void;
}) {
  const [expandedHistoryNpcId, setExpandedHistoryNpcId] = useState<string | null>(null);
  const r = state.resources;
  const haki = getHakiBonuses(state);
  const hState = state.haki;
  const obsLv = hState?.observationLv || 0;
  const armLv = hState?.armamentLv || 0;
  const conqLv = hState?.conquerorLv || 0;
  const obsCost = getHakiUpgradeCost('observation', obsLv);
  const armCost = getHakiUpgradeCost('armament', armLv);
  const conqCost = getHakiUpgradeCost('conqueror', conqLv);
  const awakenGate = canAwakenHakiWithGates(state);
  const obsGate = getHakiBranchGateStatus(state, 'observation', obsLv);
  const armGate = getHakiBranchGateStatus(state, 'armament', armLv);
  const conqGate = getHakiBranchGateStatus(state, 'conqueror', conqLv);

  return (
    <div className="space-y-3">
      <div className="rounded-lg p-2.5 bg-[#0d2235] border border-[#1f415e] text-[11px] text-slate-300">
        Tu tripulación desembarca en las islas contigo según su personalidad y entra en combate si detecta enemigos. Los compañeros sin Fruta del Demonio se lanzan a rescatarte si te debilitas en el agua.
      </div>

      <div className="rounded-xl p-3 bg-[#081928] border border-sky-500/45 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-extrabold text-sky-300">
            ⚡ Maestría de Haki del Capitán
          </span>
          {haki.unlocked ? (
            <span className="text-[10px] font-mono-num text-emerald-300">
              Evasión +{Math.round(haki.dodgeChance * 100)}% · Crít +{Math.round(haki.critChance * 100)}%
            </span>
          ) : (
            <span className="text-[10px] font-bold text-amber-300">
              🔒 {awakenGate.reason || `Nv.${HAKI_UNLOCK_REQ.minLevel} o ${HAKI_UNLOCK_REQ.minFame} Fama + Historia`}
            </span>
          )}
        </div>
        {haki.unlocked && (
          <div className="space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0b2033] px-2.5 py-1.5 border border-[#1a3a57]">
              <div className="min-w-0">
                <div className="font-bold text-sky-200">Haki de Observación Nv.{haki.observationLv}/5</div>
                <div className="text-[10px] text-slate-300">Evasión y golpes críticos</div>
                {haki.observationLv < 5 && (
                  <div className="text-[9.5px] font-mono-num text-amber-300">Costo: {formatCost(obsCost)}</div>
                )}
                {haki.observationLv < 5 && !obsGate.allowed && (
                  <div className="text-[9.5px] font-bold text-rose-300">🔒 {obsGate.reason}</div>
                )}
              </div>
              {haki.observationLv < 5 && onUpgradeHaki && (
                <button
                  type="button"
                  disabled={!obsGate.allowed || !canAfford(r, obsCost)}
                  onClick={() => onUpgradeHaki('observation')}
                  className="min-h-[34px] px-2.5 py-1 rounded bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-slate-950 text-[11px] font-extrabold cursor-pointer shrink-0"
                >
                  {obsGate.allowed ? 'Entrenar' : 'Historia'}
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0b2033] px-2.5 py-1.5 border border-[#1a3a57]">
              <div className="min-w-0">
                <div className="font-bold text-rose-200">
                  Haki de Armadura Nv.{haki.armamentLv}/5 ({haki.armamentActive ? 'Activo' : 'Reposo'})
                </div>
                <div className="text-[10px] text-slate-300">
                  +{Math.round(haki.dmgBonus * 100)}% daño · -{Math.round(haki.damageReduction * 100)}% daño recibido
                </div>
                {haki.armamentLv < 5 && (
                  <div className="text-[9.5px] font-mono-num text-amber-300">Costo: {formatCost(armCost)}</div>
                )}
                {haki.armamentLv < 5 && !armGate.allowed && (
                  <div className="text-[9.5px] font-bold text-rose-300">🔒 {armGate.reason}</div>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {haki.armamentLv > 0 && onToggleArmamentHaki && (
                  <button
                    type="button"
                    onClick={onToggleArmamentHaki}
                    className="min-h-[34px] px-2 py-1 rounded bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 text-rose-200 text-[10px] font-bold cursor-pointer"
                  >
                    {haki.armamentActive ? 'Desactivar' : 'Activar'}
                  </button>
                )}
                {haki.armamentLv < 5 && onUpgradeHaki && (
                  <button
                    type="button"
                    disabled={!armGate.allowed || !canAfford(r, armCost)}
                    onClick={() => onUpgradeHaki('armament')}
                    className="min-h-[34px] px-2.5 py-1 rounded bg-rose-400 hover:bg-rose-300 disabled:opacity-40 text-slate-950 text-[11px] font-extrabold cursor-pointer"
                  >
                    {armGate.allowed ? 'Entrenar' : 'Historia'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0b2033] px-2.5 py-1.5 border border-[#1a3a57]">
              <div className="min-w-0">
                <div className="font-bold text-amber-200">Haki del Conquistador Nv.{haki.conquerorLv}/5</div>
                <div className="text-[10px] text-slate-300">
                  Onda expansiva [H] que aturde enemigos en área
                </div>
                {haki.conquerorLv < 5 && (
                  <div className="text-[9.5px] font-mono-num text-amber-300">Costo: {formatCost(conqCost)}</div>
                )}
                {haki.conquerorLv < 5 && !conqGate.allowed && (
                  <div className="text-[9.5px] font-bold text-rose-300">🔒 {conqGate.reason}</div>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {haki.conquerorLv > 0 && onActivateConquerorHaki && (
                  <button
                    type="button"
                    disabled={(hState?.conquerorCd || 0) > 0}
                    onClick={onActivateConquerorHaki}
                    className="min-h-[34px] px-2 py-1 rounded bg-amber-500/25 hover:bg-amber-500/40 disabled:opacity-40 border border-amber-400/55 text-amber-200 text-[10px] font-bold cursor-pointer"
                  >
                    {(hState?.conquerorCd || 0) > 0 ? `${Math.ceil(hState?.conquerorCd || 0)}s` : 'Liberar [H]'}
                  </button>
                )}
                {haki.conquerorLv < 5 && onUpgradeHaki && (
                  <button
                    type="button"
                    disabled={!conqGate.allowed || !canAfford(r, conqCost)}
                    onClick={() => onUpgradeHaki('conqueror')}
                    className="min-h-[34px] px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-[11px] font-extrabold cursor-pointer"
                  >
                    {conqGate.allowed ? 'Entrenar' : 'Historia'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {SURVIVORS_CATALOG.map((def) => {
        const st = state.survivors.find((s) => s.id === def.id);
        const unlocked = Boolean(st?.unlocked);
        const discovered = Boolean(st?.discovered || unlocked || def.id === 'vega');
        const reqMissionDone =
          !def.requiredMissionId ||
          Boolean(
            state.storyMissions.find((m) => m.id === def.requiredMissionId)?.status === 'completed'
          );
        const canRecruitNow = unlocked || (discovered && reqMissionDone);
        const level = st?.level || 1;
        const scaled = getCrewLevelScaling(def, level);
        const nextScaled = getCrewLevelScaling(def, level + 1);
        const cost: Partial<ResourceBag> = unlocked ? getCrewUpgradeCost(level) : def.recruitCost;
        const affordable = canAfford(r, cost);
        const npcMood = getNpcMoodState(state, def.id);
        const moodMeta = MOOD_META[npcMood.mood] || MOOD_META.equilibrio;
        const history = state.npcChatHistory?.[def.id] || [];
        const showHist = expandedHistoryNpcId === def.id;

        return (
          <div key={def.id} className="rounded-lg p-3 bg-[#0b1f31] border border-[#1d3e5b] space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                    style={{ backgroundColor: def.color }}
                  />
                  <span className="text-xs font-bold text-slate-100 truncate">{def.name}</span>
                  {def.isSkeleton && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-200/15 border border-slate-300/45 text-[9.5px] font-bold text-slate-100 shrink-0">
                      🦴 Esqueleto
                    </span>
                  )}
                  {!def.hasDevilFruit && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/45 text-[9.5px] font-bold text-emerald-300 shrink-0">
                      🛟 Rescatista
                    </span>
                  )}
                  {unlocked && (
                    <>
                      <span className="font-mono-num text-[11px] text-amber-300 font-bold shrink-0">
                        Nv.{level}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${moodMeta.bgClass} ${moodMeta.borderClass} ${moodMeta.textClass}`}
                      >
                        {moodMeta.shortLabel}
                      </span>
                    </>
                  )}
                </div>
                <div className="text-[10px] font-semibold text-amber-300 mt-0.5">
                  {def.role} · {scaled.rankLabel}
                </div>
                <div className="text-[10px] font-mono-num text-cyan-200 mt-0.5">
                  Daño {scaled.effectiveDmg} · Cad. {scaled.effectiveCd}s · Alc. {scaled.effectiveRange}
                  {unlocked ? ` → Nv.${level + 1}: ${nextScaled.effectiveDmg} dmg (${nextScaled.starsText})` : ''}
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">{def.personality}</div>
                <div className="text-[10px] text-emerald-300 mt-0.5">{def.uniqueSkillDesc}</div>
              </div>
              <div className="flex flex-col gap-1.5 shrink-0">
                {canRecruitNow ? (
                  <button
                    type="button"
                    disabled={!affordable}
                    onClick={() => onRecruitOrUpgradeSurvivor(def.id)}
                    className="min-h-[38px] px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    {unlocked ? 'Mejorar' : 'Reclutar'}
                  </button>
                ) : !reqMissionDone ? (
                  <span className="px-2 py-1.5 rounded bg-amber-500/15 border border-amber-400/45 text-[9.5px] font-bold text-amber-200 max-w-[130px] text-center leading-tight">
                    🔒 Misión: {def.requiredMissionTitle}
                  </span>
                ) : (
                  <span className="px-2.5 py-1.5 rounded bg-slate-800/80 border border-slate-600/70 text-[10px] font-bold text-amber-200 whitespace-nowrap">
                    🗺️ Explora islas
                  </span>
                )}
                {unlocked && (
                  <button
                    type="button"
                    onClick={() => onTalkToNpc(def.id)}
                    className="min-h-[38px] px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-200 text-[11px] font-bold whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Hablar</span>
                  </button>
                )}
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExpandedHistoryNpcId(showHist ? null : def.id)}
                    className="min-h-[32px] px-2 py-0.5 rounded bg-[#071522] border border-[#244c70] text-[10px] font-bold text-amber-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <History className="w-3 h-3" />
                    <span>Historial ({history.length})</span>
                  </button>
                )}
              </div>
            </div>
            <div className="text-[10px] font-mono-num text-emerald-300">
              {!reqMissionDone
                ? `Completa "${def.requiredMissionTitle}" en Historia del Mundo para desbloquear su reclutamiento.`
                : discovered
                  ? `Costo: ${formatCost(cost)}`
                  : 'Encuéntralo explorando nuevas islas del mundo para poder reclutarlo.'}
            </div>
            {showHist && history.length > 0 && (
              <div className="rounded bg-[#06131f] border border-[#1a3a57] p-2 max-h-32 overflow-y-auto deck-scroll space-y-1">
                {history.slice(-10).map((entry, idx) => (
                  <div key={idx} className="text-[10px] text-slate-300">
                    <b className="text-sky-300">{entry.name}:</b> {entry.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}

      <div className="pt-2 border-t border-[#193852] space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
          <Compass className="w-4 h-4" />
          <span>NPCs Especialistas del Mundo ({state.discoveredWorldNpcs?.length || 0})</span>
        </div>
        {!state.discoveredWorldNpcs || state.discoveredWorldNpcs.length === 0 ? (
          <div className="rounded-lg p-2.5 bg-[#071522] border border-[#18344d] text-[11px] text-slate-400">
            Explora islas (o construye tu propio Portón Forja del Alba sobre una isla) para descubrir Armeros, Forjadores, Mercaderes, Alquimistas, Cartógrafos y Chatarreros.
          </div>
        ) : (
          state.discoveredWorldNpcs.map((npc) => (
            <div
              key={npc.id}
              className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#214769] flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-100 truncate">
                  {npc.name} · <span className="text-amber-300 uppercase text-[10px]">{npc.role}</span>
                </div>
                <div className="text-[10px] text-sky-300 font-mono-num">
                  {npc.islandName} · ({Math.round(npc.x)}, {Math.round(npc.y)})
                </div>
              </div>
              <button
                type="button"
                onClick={() => onTalkToNpc(npc.id)}
                className="min-h-[36px] px-2.5 py-1 rounded bg-[#102940] hover:bg-[#173b5c] border border-[#2a557c] text-[10px] font-bold text-cyan-200 cursor-pointer shrink-0"
              >
                Conversar
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
});

export const FamilyTabPanel = memo(function FamilyTabPanel({
  state,
  onToggleDonorSkin,
  onSelectTitle,
  onHaveChild,
  onSendChildMission,
  onRomanceAction,
}: {
  state: PersistentState;
  onToggleDonorSkin: () => void;
  onSelectTitle: (titleId: string) => void;
  onHaveChild: () => void;
  onSendChildMission?: (childId: string, kind: 'explore' | 'trade' | 'raid') => void;
  onRomanceAction: (candidateId: string, action: 'court' | 'marry') => void;
}) {
  const r = state.resources;
  return (
    <div className="space-y-3">
      {state.donorUnlocked && (
        <div className="rounded-lg bg-amber-500/10 border border-amber-400/45 p-2.5 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-amber-300">Aspecto Exclusivo de Mecenas</div>
            <div className="text-[10px] text-slate-300">Cambia tu apariencia a dorado real.</div>
          </div>
          <button
            type="button"
            onClick={onToggleDonorSkin}
            className={`min-h-[38px] px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer shrink-0 ${
              state.donorSkinEnabled
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-[#122e47] text-slate-200 border border-[#285378]'
            }`}
          >
            {state.donorSkinEnabled ? 'Activo' : 'Activar'}
          </button>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-amber-300">
          <span>Títulos Raros, Épicos, Legendarios y Míticos</span>
          <span className="font-mono-num text-[10px] text-slate-300">
            {state.unlockedTitles.length}/{TITLES_CATALOG.length}
          </span>
        </div>
        {TITLES_CATALOG.map((tt) => {
          const unlocked = state.unlockedTitles.includes(tt.id);
          const active = state.activeTitleId === tt.id;
          const unlockNote = state.titleUnlockLog?.[tt.id];
          return (
            <div
              key={tt.id}
              className={`rounded-lg p-2 border flex items-center justify-between gap-2 ${
                active
                  ? 'bg-[#172c44] border-amber-400'
                  : unlocked
                    ? 'bg-[#0b1f31] border-[#264b6b]'
                    : 'bg-[#071522] border-[#13293d] opacity-80'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-[10px] font-bold uppercase ${
                      tt.tier === 'mitico'
                        ? 'text-rose-300'
                        : tt.tier === 'legendario'
                          ? 'text-amber-300'
                          : tt.tier === 'epico'
                            ? 'text-purple-300'
                            : 'text-sky-300'
                    }`}
                  >
                    [{tt.tier}]
                  </span>
                  <span className="text-xs font-bold text-slate-100 truncate">{tt.name}</span>
                </div>
                <div className="text-[10px] text-emerald-300 mt-0.5">{tt.bonusText}</div>
                <div className="text-[10px] text-slate-300/90 mt-0.5">
                  <b className="text-sky-300">Condición:</b> {tt.requirementText}
                </div>
                {unlocked && unlockNote && (
                  <div className="text-[10px] text-amber-200/90 mt-0.5">
                    ✓ {unlockNote}
                  </div>
                )}
              </div>
              {unlocked && (
                <button
                  type="button"
                  onClick={() => onSelectTitle(tt.id)}
                  className={`min-h-[36px] px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer shrink-0 ${
                    active ? 'bg-amber-400 text-slate-950' : 'bg-[#163a57] text-sky-200'
                  }`}
                >
                  {active ? 'Activo' : 'Usar'}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="space-y-2 pt-2 border-t border-[#193852]">
        <div className="text-xs font-bold text-pink-300">
          Pareja Visible en el Cartel / Pueblo e Hijos en Misiones
        </div>

        {state.vegaMarried && (
          <div className="rounded-lg p-2.5 bg-gradient-to-r from-[#1f1636] to-[#12283d] border border-pink-400/70 space-y-1">
            <div className="text-xs font-extrabold text-pink-200">
              💍 Esposa Secreta Oficial: Vega
            </div>
            <div className="text-[11px] text-cyan-200">
              Te llama <b>“Amorcito Hermoso”</b> y protege tu vida cada 10s con una descarga devastadora de mapa completo.
            </div>
          </div>
        )}

        {state.family.married && state.family.partnerId && (
          <div className="rounded-lg p-2.5 bg-[#1b1b36] border border-pink-400/60">
            <div className="text-xs font-bold text-pink-200">
              Casado/a con:{' '}
              {ROMANCE_CANDIDATES.find((c) => c.id === state.family.partnerId)?.name}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              Hijos visibles: {state.family.children.length}/4 (+8 HP máx cada hijo)
            </div>
            <button
              type="button"
              disabled={state.family.children.length >= 4 || r.gui < 1 || r.oro < 4}
              onClick={onHaveChild}
              className="mt-2 min-h-[40px] px-3 py-1.5 rounded bg-pink-600 hover:bg-pink-500 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
            >
              Tener Hijo (1 Guiso · 4 Oro)
            </button>
          </div>
        )}

        {state.family.children.map((child) => {
          const mission = child.activeMission;
          const totalSec = Math.max(1, mission?.totalSec || 45);
          const pct = mission
            ? Math.max(0, Math.min(100, Math.round(((totalSec - mission.remainingSec) / totalSec) * 100)))
            : 0;
          return (
            <div
              key={child.id}
              className="rounded-lg px-3 py-2.5 bg-[#0b1f31] border border-pink-400/40 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-pink-200 flex items-center gap-1.5 flex-wrap">
                    <span>{child.name} ({child.stage})</span>
                    {child.stage === 'oficial' && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-[9.5px] font-extrabold text-amber-200">
                        ★ Oficial (+Botín)
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-300">Rasgo: {child.trait}</div>
                </div>
                <span className="text-[10px] text-emerald-300 font-semibold shrink-0">+8 HP</span>
              </div>

              {mission ? (
                <div className="rounded bg-[#071522] border border-cyan-500/35 px-2.5 py-1.5 text-[10px] text-cyan-200 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      En misión ({mission.kind}): <b>{mission.targetName}</b>
                    </span>
                    <span className="font-mono-num">
                      {pct}% · {Math.ceil(mission.remainingSec)}s
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded bg-[#0c2235] overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              ) : (
                onSendChildMission && (
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={() => onSendChildMission(child.id, 'explore')}
                      className="min-h-[34px] px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Explorar
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendChildMission(child.id, 'trade')}
                      className="min-h-[34px] px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Comercio
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendChildMission(child.id, 'raid')}
                      className="min-h-[34px] px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Guerra
                    </button>
                  </div>
                )
              )}
            </div>
          );
        })}

        {ROMANCE_CANDIDATES.map((cand) => {
          const aff = state.family.affection[cand.id] || 0;
          const isPartner = state.family.partnerId === cand.id;
          const canGift = canAfford(r, cand.giftCost);

          return (
            <div
              key={cand.id}
              className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#1d3e5b]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold" style={{ color: cand.color }}>
                  {cand.name}
                </span>
                <span className="text-[10px] font-mono-num text-pink-300">
                  Afecto: {aff}/100
                </span>
              </div>
              <div className="text-[10px] text-slate-400">{cand.role} · {cand.location}</div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono-num text-emerald-300">
                  Regalo: {formatCost(cand.giftCost)}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={!canGift}
                    onClick={() => onRomanceAction(cand.id, 'court')}
                    className="min-h-[36px] px-2.5 py-1 rounded bg-pink-600 hover:bg-pink-500 disabled:opacity-40 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Cortejar
                  </button>
                  {aff >= 60 && !state.family.married && (
                    <button
                      type="button"
                      onClick={() => onRomanceAction(cand.id, 'marry')}
                      className="min-h-[36px] px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-[11px] font-bold text-slate-950 cursor-pointer"
                    >
                      Casarse
                    </button>
                  )}
                  {isPartner && (
                    <span className="text-[11px] font-bold text-amber-300 self-center">
                      Pareja
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

export const RelicsTabPanel = memo(function RelicsTabPanel({
  state,
  onToggleRelic,
  onUnlockSecondRelicSlot,
}: {
  state: PersistentState;
  onToggleRelic: (relicId: string) => void;
  onUnlockSecondRelicSlot?: () => void;
}) {
  const maxSlots = getMaxRelicSlots(state);
  const slotStatus = getSecondRelicSlotRequirementStatus(state);
  const canPaySlot = slotStatus.ready && canAfford(state.resources, slotStatus.cost);

  return (
    <div className="space-y-2.5">
      <div className="rounded-lg p-2.5 bg-[#0d2235] border border-[#1f415e] text-xs text-slate-300 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span>
            <b className="text-amber-300">Reliquias del Mundo Antiguo:</b> Equipadas:{' '}
            <b className="font-mono-num text-sky-300">
              {state.equippedRelics.length}/{maxSlots}
            </b>
          </span>
          <span className="text-[10px] text-emerald-300 font-semibold">
            {slotStatus.unlocked ? '2ª Ranura Activa' : 'Máx. 2 con Desafío'}
          </span>
        </div>

        {!slotStatus.unlocked && (
          <div className="rounded bg-[#071522] border border-[#1a3a57] p-2 space-y-1.5 text-[10.5px]">
            <div className="font-bold text-amber-200">
              Desbloquear 2ª Ranura de Reliquia (Límite máx: 2)
            </div>
            {slotStatus.reasons.length > 0 ? (
              <div className="text-rose-300 space-y-0.5">
                {slotStatus.reasons.map((rs, i) => (
                  <div key={i}>• {rs}</div>
                ))}
              </div>
            ) : (
              <div className="text-emerald-300">✓ Requisitos de combate y Destino cumplidos.</div>
            )}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="font-mono-num text-amber-300">
                Costo: {formatCost(slotStatus.cost)}
              </span>
              {onUnlockSecondRelicSlot && (
                <button
                  type="button"
                  disabled={!canPaySlot}
                  onClick={onUnlockSecondRelicSlot}
                  className="min-h-[34px] px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-extrabold cursor-pointer shrink-0"
                >
                  Desbloquear 2ª Ranura
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {RELICS_CATALOG.map((rel) => {
        const owned = state.relicsOwned.includes(rel.id);
        const equipped = state.equippedRelics.includes(rel.id);
        const rankCol = getRelicRankColor(rel.rank);

        return (
          <div
            key={rel.id}
            className={`rounded-lg p-2.5 border ${
              equipped
                ? 'bg-[#172c44] border-amber-400'
                : owned
                  ? 'bg-[#0b1f31] border-[#264b6b]'
                  : 'bg-[#071522] border-[#13293d] opacity-65'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="font-mono-num text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-[#040d16]"
                    style={{ color: rankCol }}
                  >
                    {rel.rank}
                  </span>
                  <span className="text-xs font-bold text-slate-100 truncate">
                    {owned ? rel.name : 'Reliquia Desconocida'}
                  </span>
                </div>
                <div className="text-[11px] text-emerald-300 font-medium mt-1">
                  {owned ? rel.utility : 'Encuéntrala en cofres de islas o jefes abisales.'}
                </div>
              </div>

              {owned && (
                <button
                  type="button"
                  onClick={() => onToggleRelic(rel.id)}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded text-xs font-bold whitespace-nowrap cursor-pointer shrink-0 ${
                    equipped
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-[#163a57] hover:bg-[#1e4d73] text-sky-200'
                  }`}
                >
                  {equipped ? 'Equipada' : 'Equipar'}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
});

export const AchievementsTabPanel = memo(function AchievementsTabPanel({
  state,
}: {
  state: PersistentState;
}) {
  return (
    <div className="space-y-2">
      {ACHIEVEMENTS_CATALOG.map((ach) => {
        const unlocked = state.achievementsUnlocked.includes(ach.id);
        const current =
          ach.statKey === 'weaponsOwned'
            ? state.ownedWeapons.length
            : ach.statKey === 'destinyUnlocked'
              ? state.destinyUnlocked.length
              : ach.statKey === 'level'
                ? state.level
                : ach.statKey === 'dayCount'
                  ? state.dayCount
                  : ach.statKey === 'bountyMillions'
                    ? Math.floor(state.bounty / 1000000)
                    : ach.statKey === 'nuclearShieldReady'
                      ? state.warshipNuclearShield
                        ? 1
                        : 0
                      : ach.statKey === 'relicsOwned'
                        ? state.relicsOwned.length
                        : ach.statKey === 'specialIslandsUnlocked'
                          ? (state.unlockedSpecialIslands || []).length
                          : ach.statKey === 'bountiesClaimed'
                            ? state.pirateBounties.filter((b) => b.claimed).length
                            : ach.statKey === 'survivorsUnlocked'
                              ? state.survivors.filter((sv) => sv.unlocked).length
                              : ach.statKey === 'marineBasesCleared'
                                ? state.stats.marineBasesCleared || 0
                                : ach.statKey === 'mysteriesFound'
                                  ? (state.discoveredMysteries || []).length
                                  : ach.statKey === 'raftLevel'
                                    ? state.raft.level
                                    : ach.statKey === 'storyMissionsCompleted'
                                      ? state.storyMissions.filter((m) => m.status === 'completed').length
                                      : ach.statKey === 'hakiTotalLevel'
                                        ? (state.haki?.armamentLv || 0) +
                                          (state.haki?.observationLv || 0) +
                                          (state.haki?.conquerorLv || 0)
                                        : state.stats[ach.statKey];

        return (
          <div
            key={ach.id}
            className={`rounded-lg p-2.5 border ${
              unlocked
                ? 'bg-[#122e2b] border-emerald-500/50'
                : 'bg-[#0b1f31] border-[#1c3b56]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-300">{ach.title}</span>
              <span className="font-mono-num text-[11px] text-slate-300">
                {Math.min(current, ach.target)}/{ach.target}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">{ach.description}</div>
            <div className="text-[10px] font-semibold text-emerald-300 mt-1">
              {unlocked ? 'Desbloqueado · ' : 'Recompensa: '}
              {ach.rewardText}
            </div>
          </div>
        );
      })}
    </div>
  );
});

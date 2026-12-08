import { memo, useState } from 'react';
import { canAfford } from '../../game/constants';
import type { RoomUiSnapshot } from '../../game/multiplayer';
import { getClanSinkInfo } from '../../game/progressionGates';
import {
  CLAN_PERKS_CATALOG,
  KINGDOMS_CATALOG,
  getMarineWantedLevel,
  getShipClassName,
} from '../../game/socialAndKingdoms';
import { pickCreatorSupportPrompt } from '../../game/supportPrompts';
import type { ClanBotRosterEntry } from '../../game/worldBotShips';
import type { IslandNode, PersistentState } from '../../game/types';
import { TradeRow, formatCost } from './drawerShared';

export type TradeAction =
  | 'sell_mad'
  | 'sell_pez'
  | 'sell_car'
  | 'buy_mad'
  | 'buy_cht'
  | 'buy_agu'
  | 'buy_hie'
  | 'buy_tit'
  | 'buy_cri'
  | 'buy_tec'
  | 'buy_mad_adan'
  | 'buy_repelente'
  | 'buy_hamaca';

export const ClansTabPanel = memo(function ClansTabPanel({
  state,
  roomState,
  clanBotRoster = [],
  onFoundOrUpgradeClan,
  onUnlockClanPerk,
  onClanAction,
  onJoinRoomClan,
  onLeaveRoomClan,
  onLeaveAnyClan,
  onJoinRivalClan,
  onBreakBotAlliance,
  onBreakRivalClanAlliance,
  onToggleClanBot,
  onPayClanUpkeep,
  onUpgradeClanBastion,
}: {
  state: PersistentState;
  roomState?: RoomUiSnapshot;
  clanBotRoster?: ClanBotRosterEntry[];
  onFoundOrUpgradeClan: (name?: string, tag?: string) => void;
  onUnlockClanPerk: (perkId: string) => void;
  onClanAction: (clanId: string, action: 'gift' | 'peace' | 'war') => void;
  onJoinRoomClan?: (clanId: string) => void;
  onLeaveRoomClan?: () => void;
  onLeaveAnyClan?: () => void;
  onJoinRivalClan?: (rivalClanId: string) => void;
  onBreakBotAlliance?: (botId: string) => void;
  onBreakRivalClanAlliance?: (rivalClanId: string) => void;
  onToggleClanBot?: (botId: string) => void;
  onPayClanUpkeep?: () => void;
  onUpgradeClanBastion?: () => void;
}) {
  const [clanNameInput, setClanNameInput] = useState(state.clan.name || 'Marea Libre');
  const [clanTagInput, setClanTagInput] = useState(state.clan.tag || 'MAREA');
  const r = state.resources;
  const sinkInfo = getClanSinkInfo(state);
  const inRoom = roomState?.mode === 'room' && roomState?.status === 'connected';
  const myRoomClan = inRoom
    ? roomState.clans.find(
        (c) => c.id === state.clan.roomClanId || c.memberIds.includes(state.playerProfile.id)
      )
    : undefined;
  const botMemberIds = state.clan.botMemberIds || [];
  const botMembers = state.clan.botMemberNames || [];
  const activeContracts = (state.factionDirector?.activeContracts || []).slice(-4);
  const realPlayerCount = myRoomClan ? myRoomClan.memberIds.length : state.clan.founded ? 1 : 0;
  const realClanTotal = realPlayerCount + botMemberIds.length;
  const crewCount = state.survivors.filter((s) => s.unlocked).length;
  const onlinePlayersById = new Map((roomState?.players || []).map((p) => [p.id, p]));

  const playerRosterRows = myRoomClan
    ? myRoomClan.memberIds.map((pid, idx) => {
        const isSelf = pid === state.playerProfile.id;
        const onlinePeer = onlinePlayersById.get(pid);
        const isOnline = isSelf || Boolean(onlinePeer);
        return {
          id: pid,
          name: isSelf
            ? state.playerProfile.name || myRoomClan.memberNames[idx] || 'Capitán'
            : onlinePeer?.name || myRoomClan.memberNames[idx] || 'Capitán',
          isLeader: pid === myRoomClan.ownerId,
          isOnline,
          isSelf,
          level: isSelf ? state.level : onlinePeer?.level,
          shipClass: isSelf
            ? getShipClassName(state.raft.level, state.warshipNuclearShield)
            : onlinePeer?.shipClass,
        };
      })
    : [
        {
          id: state.playerProfile.id,
          name: state.playerProfile.name || 'Capitán',
          isLeader: true,
          isOnline: true,
          isSelf: true,
          level: state.level,
          shipClass: getShipClassName(state.raft.level, state.warshipNuclearShield),
        },
      ];

  const botRowsInClan = clanBotRoster.filter((b) => b.inClan || botMemberIds.includes(b.id));
  const botRowsAvailable = clanBotRoster.filter((b) => !b.inClan && !botMemberIds.includes(b.id));

  return (
    <div className="space-y-2.5">
      {!state.clan.founded ? (
        <div className="rounded-lg p-3 bg-[#0d2235] border border-amber-400/60 space-y-2">
          <div className="text-xs font-bold text-amber-300">Fundar Tu Propio Clan Naval</div>
          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="text"
              maxLength={20}
              value={clanNameInput}
              onChange={(e) => setClanNameInput(e.target.value)}
              placeholder="Nombre del clan"
              className="col-span-2 min-h-[40px] px-2.5 py-1 rounded bg-[#071522] border border-[#285073] text-xs text-slate-100"
            />
            <input
              type="text"
              maxLength={5}
              value={clanTagInput}
              onChange={(e) => setClanTagInput(e.target.value.toUpperCase())}
              placeholder="TAG"
              className="min-h-[40px] px-2.5 py-1 rounded bg-[#071522] border border-[#285073] text-xs text-amber-300 font-mono-num uppercase"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono-num text-emerald-300">6 Mad · 4 Oro · 2 Hie</span>
            <button
              type="button"
              disabled={r.mad < 6 || r.oro < 4 || r.hie < 2}
              onClick={() => onFoundOrUpgradeClan(clanNameInput, clanTagInput)}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-bold cursor-pointer"
            >
              Fundar Clan
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-lg p-3 bg-[#0d2235] border border-amber-400/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-amber-300 truncate">
                [{state.clan.tag}] {state.clan.name}
                {state.clan.joinedNpcClanId && (
                  <span className="ml-1.5 text-[10px] text-cyan-300">(Clan Aliado NPC)</span>
                )}
              </div>
              <div className="text-[11px] text-slate-300">
                Rango Nv.{state.clan.level} · Miembros reales: <b>{realClanTotal}</b> ({realPlayerCount} cap. · {botMemberIds.length} bot) · Tripulación propia: {crewCount}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={r.oro < 6 + state.clan.level * 3 || r.hie < 4}
                onClick={() => onFoundOrUpgradeClan()}
                className="min-h-[38px] px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-[11px] font-bold cursor-pointer shrink-0"
              >
                Subir Nv. ({6 + state.clan.level * 3} Oro)
              </button>
              {(onLeaveAnyClan || onLeaveRoomClan) && (
                <button
                  type="button"
                  onClick={() => (onLeaveAnyClan ? onLeaveAnyClan() : onLeaveRoomClan?.())}
                  className="min-h-[38px] px-2.5 py-1 rounded-lg bg-rose-700/85 hover:bg-rose-600 text-white text-[11px] font-bold cursor-pointer shrink-0"
                >
                  Salir
                </button>
              )}
            </div>
          </div>

          {/* Real Detailed Members Roster (Players + Allied Bot Captains) */}
          <div className="rounded-lg bg-[#071522] border border-emerald-500/35 p-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <span className="font-extrabold text-emerald-300">
                👥 Lista Real de Miembros (Fuego Amigo Desactivado)
              </span>
              <span className="font-mono-num text-slate-400">
                {realClanTotal} total
              </span>
            </div>

            <div className="space-y-1">
              {playerRosterRows.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded bg-[#0a1d2e] border border-[#193852] px-2 py-1 text-[10px]"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100 truncate">
                      {m.isLeader ? '👑' : '⚓'} {m.name} {m.isSelf ? '(Tú)' : ''}
                    </div>
                    <div className="text-slate-400 truncate">
                      {m.isLeader ? 'Líder' : 'Miembro'}
                      {m.level ? ` · Nv.${m.level}` : ''}
                      {m.shipClass ? ` · ${m.shipClass}` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                      m.isOnline
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-700/60 text-slate-300'
                    }`}
                  >
                    {m.isOnline ? '🟢 En línea' : '⚫ Offline'}
                  </span>
                </div>
              ))}

              {botRowsInClan.length > 0 ? (
                botRowsInClan.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-2 rounded bg-[#091c2c] border border-cyan-500/35 px-2 py-1 text-[10px]"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-cyan-200 truncate">
                        🤖 {b.name}
                      </div>
                      <div className="text-slate-300 truncate">
                        Capitán BOT ({b.tier}) · {b.shipClass} ·{' '}
                        {b.onLand ? `🏝 En tierra (${b.islandName || 'Isla'})` : '⛵ Navegando'} · HP {b.hp}/{b.maxHp}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onToggleClanBot && (
                        <button
                          type="button"
                          onClick={() => onToggleClanBot(b.id)}
                          className="px-2 py-0.5 rounded bg-amber-600/85 hover:bg-amber-500 text-white text-[9px] font-bold cursor-pointer shrink-0"
                        >
                          Retirar
                        </button>
                      )}
                      {onBreakBotAlliance && b.id !== 'BOT-SABO-ALBA' && (
                        <button
                          type="button"
                          onClick={() => onBreakBotAlliance(b.id)}
                          className="px-2 py-0.5 rounded bg-rose-700/85 hover:bg-rose-600 text-white text-[9px] font-bold cursor-pointer shrink-0"
                        >
                          Romper Pacto
                        </button>
                      )}
                    </div>
                  </div>
                ))
              ) : botMembers.length > 0 ? (
                <div className="text-[10px] text-cyan-200 px-1">
                  Bots aliados: {botMembers.join(', ')}
                </div>
              ) : null}

              {onToggleClanBot && botRowsAvailable.length > 0 && (
                <div className="pt-1 border-t border-[#15314a] space-y-1">
                  <div className="text-[9.5px] font-bold text-amber-300">
                    Capitanes aliados invitables al clan ({botRowsInClan.length}/{Math.min(5, 1 + state.clan.level)} cupos):
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {botRowsAvailable.slice(0, 4).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => onToggleClanBot(b.id)}
                        className="px-2 py-1 rounded bg-cyan-600/80 hover:bg-cyan-500 text-white text-[9.5px] font-bold cursor-pointer"
                      >
                        + Invitar {b.name.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Endgame Oro & Material Sinks: Fleet Upkeep & Imperial Clan Bastion */}
          {(onPayClanUpkeep || onUpgradeClanBastion) && (
            <div className="rounded-lg bg-[#081726] border border-[#1d3f5e] p-2.5 space-y-2">
              <div className="text-[10.5px] font-extrabold text-amber-300">
                ⚓ Logística de Flota & Bastión del Clan (Tier {sinkInfo.bastionTier}/{sinkInfo.maxBastionTier} · +{sinkInfo.bastionTier * 35} HP Casco pasivo)
              </div>
              {onPayClanUpkeep && (
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <div className="min-w-0">
                    <div className="text-slate-200 font-semibold">Suministro Diario de Flota (+Fama · +Recompensa · +160 HP Casco)</div>
                    <div className="font-mono-num text-emerald-300">{formatCost(sinkInfo.upkeepCost)}</div>
                  </div>
                  <button
                    type="button"
                    disabled={sinkInfo.upkeepPaidToday || !canAfford(r, sinkInfo.upkeepCost)}
                    onClick={onPayClanUpkeep}
                    className="min-h-[34px] px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold cursor-pointer shrink-0"
                  >
                    {sinkInfo.upkeepPaidToday ? 'Pagado hoy' : 'Abastecer'}
                  </button>
                </div>
              )}
              {onUpgradeClanBastion && (
                <div className="flex items-center justify-between gap-2 text-[10px] pt-1.5 border-t border-[#15314a]">
                  <div className="min-w-0">
                    <div className="text-slate-200 font-semibold">Fortificar Bastión (+35 HP Casco/tier · +260 Fama · +18M B)</div>
                    <div className="font-mono-num text-amber-300">
                      {sinkInfo.nextBastionCost ? formatCost(sinkInfo.nextBastionCost) : 'Nivel máximo alcanzado'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!sinkInfo.nextBastionCost || !canAfford(r, sinkInfo.nextBastionCost)}
                    onClick={onUpgradeClanBastion}
                    className="min-h-[34px] px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-extrabold cursor-pointer shrink-0"
                  >
                    {sinkInfo.nextBastionCost ? `Tier ${sinkInfo.bastionTier + 1}` : 'Máx'}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="pt-1.5 border-t border-[#1a3a57] space-y-1.5">
            {CLAN_PERKS_CATALOG.map((pk) => {
              const owned = state.clan.perks.includes(pk.id);
              const affordable = canAfford(r, pk.cost);
              return (
                <div
                  key={pk.id}
                  className="flex items-center justify-between gap-2 bg-[#071522] border border-[#18344d] rounded px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-100">{pk.name}</div>
                    <div className="text-[10px] text-emerald-300">{pk.desc}</div>
                  </div>
                  {owned ? (
                    <span className="text-[10px] font-bold text-emerald-300">Activo</span>
                  ) : (
                    <button
                      type="button"
                      disabled={!affordable}
                      onClick={() => onUnlockClanPerk(pk.id)}
                      className="min-h-[36px] px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer shrink-0"
                    >
                      Activar
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeContracts.length > 0 && (
        <div className="rounded-lg p-2.5 bg-[#091b2b] border border-emerald-500/45 space-y-1.5">
          <div className="text-[11px] font-extrabold text-emerald-300">
            📜 Contratos de Alianza Pirata Activos
          </div>
          {activeContracts.map((c) => (
            <div
              key={c.id}
              className="rounded bg-[#06131f] border border-[#1a3a57] px-2.5 py-1.5 text-[10px] space-y-0.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-amber-200 truncate">
                  {c.captainName}: {c.targetLabel}
                </span>
                <span className={`font-mono-num font-bold shrink-0 ${c.status === 'completed' ? 'text-emerald-300' : 'text-cyan-300'}`}>
                  {c.status === 'completed' ? '✓ Cumplido' : `${c.progress}/${c.targetCount} · Día ${c.expiresDay}`}
                </span>
              </div>
              <div className="text-slate-300 font-mono-num">
                Recompensa al destruir objetivo: +{c.rewardOro} Oro · +{c.rewardFame} Fama
              </div>
            </div>
          ))}
        </div>
      )}

      {roomState?.mode === 'room' && roomState?.status === 'connected' && (
        <div className="rounded-lg p-3 bg-[#091c2c] border border-cyan-400/55 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-cyan-300">
              Clanes en esta Sala ({roomState.roomName || roomState.roomId})
            </span>
            {state.clan.founded && state.clan.roomClanId && onLeaveRoomClan && (
              <button
                type="button"
                onClick={onLeaveRoomClan}
                className="px-2 py-1 rounded bg-rose-600/80 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
              >
                Salir del Clan
              </button>
            )}
          </div>
          <p className="text-[10px] text-slate-300">
            Los miembros (jugadores y bots aliados de libre albedrío) comparten insignia y están protegidos contra fuego amigo en PvP.
          </p>
          {roomState.clans.length === 0 ? (
            <div className="text-[11px] text-slate-400">
              Aún no hay clanes fundados en esta sala. ¡Funda el primero arriba!
            </div>
          ) : (
            <div className="space-y-1.5">
              {roomState.clans.map((rc) => {
                const isMember =
                  state.clan.roomClanId === rc.id ||
                  rc.memberIds.includes(state.playerProfile.id);
                const botsInClan = rc.botMemberNames || [];
                const memberTags = rc.memberIds.map((pid, idx) => {
                  const isOn = pid === state.playerProfile.id || onlinePlayersById.has(pid);
                  const roleTag = pid === rc.ownerId ? '👑' : '⚓';
                  return `${roleTag} ${rc.memberNames[idx] || pid} (${isOn ? 'ON' : 'OFF'})`;
                });
                return (
                  <div
                    key={rc.id}
                    className="rounded-lg px-2.5 py-2 bg-[#071522] border border-[#1a3a57] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold text-amber-300 truncate">
                        [{rc.tag}] {rc.name} · Nv.{rc.level}
                      </div>
                      <div className="text-[10px] text-slate-300 truncate">
                        Líder: {rc.ownerName} · {rc.memberIds.length} cap.
                        {botsInClan.length > 0 ? ` · ${botsInClan.length} bot(s)` : ''}
                      </div>
                      <div className="text-[9.5px] text-emerald-200 truncate">
                        {memberTags.join(' · ')}
                      </div>
                      {botsInClan.length > 0 && (
                        <div className="text-[9.5px] text-cyan-300 truncate">
                          Bots: {botsInClan.join(', ')}
                        </div>
                      )}
                    </div>
                    {isMember ? (
                      onLeaveRoomClan ? (
                        <button
                          type="button"
                          onClick={onLeaveRoomClan}
                          className="min-h-[32px] px-2.5 py-1 rounded bg-rose-600/85 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer shrink-0"
                        >
                          Salir
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold shrink-0">
                          Tu Clan
                        </span>
                      )
                    ) : (
                      onJoinRoomClan && (
                        <button
                          type="button"
                          onClick={() => onJoinRoomClan(rc.id)}
                          className="min-h-[32px] px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[10px] font-extrabold cursor-pointer shrink-0"
                        >
                          Unirse
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Allied Bots Outside Clan (can break pact anytime) */}
      {(() => {
        const alliedBots = (state.factionDirector?.pirateBots || []).filter(
          (b) => b.alliedWithPlayer && b.id !== 'BOT-SABO-ALBA'
        );
        if (alliedBots.length === 0 || !onBreakBotAlliance) return null;
        return (
          <div className="rounded-lg p-2.5 bg-[#091c2e] border border-cyan-500/45 space-y-1.5">
            <div className="text-[11px] font-extrabold text-cyan-300">
              🤝 Capitanes Aliados en el Mundo ({alliedBots.length})
            </div>
            {alliedBots.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between gap-2 rounded bg-[#06131f] border border-[#1a3a57] px-2 py-1 text-[10px]"
              >
                <span className="font-bold text-slate-100 truncate">
                  {b.name} · {b.titleName}
                </span>
                <button
                  type="button"
                  onClick={() => onBreakBotAlliance(b.id)}
                  className="px-2 py-0.5 rounded bg-rose-700/85 hover:bg-rose-600 text-white text-[9.5px] font-bold cursor-pointer shrink-0"
                >
                  Romper Alianza
                </button>
              </div>
            ))}
          </div>
        );
      })()}

      {state.clan.rivals.map((rc) => {
        const isJoinedHere = state.clan.joinedNpcClanId === rc.id;
        const isAllied = Boolean(rc.alliedWithPlayer || rc.relation >= 35 || isJoinedHere);
        const status = rc.conquered
          ? 'Sometido'
          : isJoinedHere
            ? 'Tu Clan Actual'
            : rc.atWar
              ? 'En Guerra'
              : isAllied
                ? 'Aliado'
                : rc.relation <= -30
                  ? 'Hostil'
                  : 'Neutral';

        return (
          <div key={rc.id} className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#1d3e5b]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold" style={{ color: rc.color }}>
                [{rc.tag}] {rc.name}
              </span>
              <span className="text-[10px] font-mono-num text-slate-200 font-bold">
                {status} · Poder {rc.power}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">{rc.specialty}</div>
            {!rc.conquered && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={r.oro < 3}
                  onClick={() => onClanAction(rc.id, 'gift')}
                  className="min-h-[36px] px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-[11px] font-bold text-white cursor-pointer"
                >
                  Tributo (3 Oro)
                </button>
                {onJoinRivalClan && !state.clan.founded && !rc.atWar && (
                  <button
                    type="button"
                    disabled={rc.relation < 15 && r.oro < 5}
                    onClick={() => onJoinRivalClan(rc.id)}
                    className="min-h-[36px] px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-[11px] font-extrabold text-slate-950 cursor-pointer"
                  >
                    {rc.relation >= 15 ? 'Unirse al Clan' : 'Unirse (5 Oro)'}
                  </button>
                )}
                {isJoinedHere && onLeaveAnyClan && (
                  <button
                    type="button"
                    onClick={onLeaveAnyClan}
                    className="min-h-[36px] px-2.5 py-1 rounded bg-rose-700 hover:bg-rose-600 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Salir del Clan
                  </button>
                )}
                {isAllied && !rc.atWar && onBreakRivalClanAlliance && (
                  <button
                    type="button"
                    onClick={() => onBreakRivalClanAlliance(rc.id)}
                    className="min-h-[36px] px-2.5 py-1 rounded bg-orange-600/85 hover:bg-orange-500 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Romper Alianza
                  </button>
                )}
                {rc.atWar ? (
                  <button
                    type="button"
                    disabled={r.oro < 7}
                    onClick={() => onClanAction(rc.id, 'peace')}
                    className="min-h-[36px] px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Tregua (7 Oro)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!state.clan.founded || isJoinedHere}
                    onClick={() => onClanAction(rc.id, 'war')}
                    className="min-h-[36px] px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Guerra de Clanes
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
});

export const KingdomsTabPanel = memo(function KingdomsTabPanel({
  state,
  nearbyVillage,
  onVillageAction,
  onKingdomAction,
  onDeclareIslandWar,
  onBreakKingdomAlliance,
}: {
  state: PersistentState;
  nearbyVillage: IslandNode | null;
  onVillageAction: (villageNode: IslandNode, action: 'trade' | 'pillage') => void;
  onKingdomAction: (kingdomId: string, action: 'gift' | 'peace') => void;
  onDeclareIslandWar: (kingdomId: string) => void;
  onBreakKingdomAlliance?: (kingdomId: string) => void;
}) {
  const r = state.resources;
  const wanted = getMarineWantedLevel(state);

  return (
    <div className="space-y-2.5">
      <div className="rounded-lg p-2.5 bg-[#091c2e] border border-sky-500/45 space-y-1 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-sky-300">⚓ La Marina Naval</span>
          <span className="font-mono-num font-bold text-amber-300">
            {wanted.stars > 0 ? '★'.repeat(wanted.stars) : '0★'} {wanted.label}
          </span>
        </div>
        <div className="text-slate-300">
          Amenaza Mundial: <b className="text-sky-200">{Math.round(state.marineThreat || 0)}%</b> · Patrullas en océano y puestos costeros activos.
        </div>
        <div className="text-[10.5px] text-amber-200 pt-0.5 border-t border-[#183852]">
          🏛️ <b>Decreto del Gobierno Mundial:</b> {state.worldGovDecree || 'Vigilancia Marítima Activa'}
        </div>
        <div className="text-[10px] text-emerald-300 pt-0.5 border-t border-[#183852]">
          🔥 <b>Alba Libre (Sabo · Hermano Jurado):</b> {state.factionDirector?.saboStatus || 'Protegiendo rutas libres contra el tributo imperial.'}
        </div>
      </div>

      {nearbyVillage && !nearbyVillage.depleted && (
        <div className="rounded-lg p-3 bg-[#132c42] border border-amber-400">
          <div className="text-xs font-bold text-amber-300">
            Pueblo Cercano: {nearbyVillage.villageName}
          </div>
          <div className="text-[11px] text-slate-200 mt-0.5">
            Si decides saquearlo, toda tu tripulación bajará a robar y hacer de las suyas.
          </div>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => onVillageAction(nearbyVillage, 'trade')}
              className="flex-1 min-h-[40px] px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
            >
              Comerciar
            </button>
            <button
              type="button"
              onClick={() => onVillageAction(nearbyVillage, 'pillage')}
              className="flex-1 min-h-[40px] px-2.5 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
            >
              ¡Saquear con Tripulación!
            </button>
          </div>
        </div>
      )}

      {KINGDOMS_CATALOG.map((kd) => {
        const kState = state.kingdoms.find((x) => x.id === kd.id);
        const rel = kState?.relation ?? 0;
        const statusText = kState?.conquered
          ? 'Conquistado'
          : kState?.atWar
            ? 'En Guerra'
            : rel >= 40
              ? 'Aliado'
              : rel >= 10
                ? 'Amigo'
                : rel <= -30
                  ? 'Enemigo'
                  : 'Neutral';

        return (
          <div key={kd.id} className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#1d3e5b]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold" style={{ color: kd.color }}>
                {kd.name}
              </span>
              <span className="text-[10px] font-mono-num font-bold text-slate-200">
                {statusText} ({rel})
              </span>
            </div>
            <div className="text-[11px] text-slate-300 mt-1">{kd.description}</div>

            {!kState?.conquered && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={r.oro < 3}
                  onClick={() => onKingdomAction(kd.id, 'gift')}
                  className="min-h-[36px] px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-[11px] font-bold text-white cursor-pointer"
                >
                  Regalo (3 Oro)
                </button>
                {(kState?.alliedWithPlayer || rel >= 35) && !kState?.atWar && onBreakKingdomAlliance && (
                  <button
                    type="button"
                    onClick={() => onBreakKingdomAlliance(kd.id)}
                    className="min-h-[36px] px-2.5 py-1 rounded bg-orange-600/85 hover:bg-orange-500 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Romper Alianza
                  </button>
                )}
                {kState?.atWar ? (
                  <button
                    type="button"
                    disabled={r.oro < 8}
                    onClick={() => onKingdomAction(kd.id, 'peace')}
                    className="min-h-[36px] px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Firmar Paz (8 Oro)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!state.hqIslandId}
                    onClick={() => onDeclareIslandWar(kd.id)}
                    className="min-h-[36px] px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Guerra de Islas
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Subtle varied supporter note inside Nations/Kingdoms */}
      {(() => {
        const sp = pickCreatorSupportPrompt(state.dayCount || 1, 'clans');
        return (
          <div className="rounded-lg p-2.5 bg-[#081623] border border-amber-400/35 text-[10.5px] text-slate-300 leading-snug">
            <span className="font-bold text-amber-300">🏛️ {sp.title}: </span>
            {sp.body}
          </div>
        );
      })()}
    </div>
  );
});

export const TradeTabPanel = memo(function TradeTabPanel({
  resources,
  onTrade,
}: {
  resources: PersistentState['resources'];
  onTrade: (action: TradeAction) => void;
}) {
  return (
    <div className="space-y-2">
      <TradeRow title="Vender 6 Madera → +3 Oro" disabled={resources.mad < 6} onClick={() => onTrade('sell_mad')} />
      <TradeRow title="Vender 4 Pez → +3 Oro" disabled={resources.pez < 4} onClick={() => onTrade('sell_pez')} />
      <TradeRow title="Vender 5 Carbón → +4 Oro" disabled={resources.car < 5} onClick={() => onTrade('sell_car')} />
      <TradeRow title="Comprar 5 Madera ← 3 Oro" disabled={resources.oro < 3} onClick={() => onTrade('buy_mad')} />
      <TradeRow title="Comprar 4 Chatarra ← 3 Oro" disabled={resources.oro < 3} onClick={() => onTrade('buy_cht')} />
      <TradeRow title="Comprar 4 Agua ← 2 Oro" disabled={resources.oro < 2} onClick={() => onTrade('buy_agu')} />
      <TradeRow title="Comprar 4 Hierro ← 4 Oro" disabled={resources.oro < 4} onClick={() => onTrade('buy_hie')} />
      <TradeRow title="Comprar 2 Titanio ← 15 Oro" disabled={resources.oro < 15} onClick={() => onTrade('buy_tit')} />
      <TradeRow title="Comprar 1 Cristal Abisal ← 20 Oro" disabled={resources.oro < 20} onClick={() => onTrade('buy_cri')} />
      <TradeRow title="Comprar 1 Pieza Tech ← 16 Oro" disabled={resources.oro < 16} onClick={() => onTrade('buy_tec')} />
      <TradeRow title="Comprar 1 Árbol de Adán (Subasta Rara) ← 95 Oro" disabled={resources.oro < 95} onClick={() => onTrade('buy_mad_adan')} />
      <TradeRow title="Comprar Incienso Sigilo ← 4 Oro" disabled={resources.oro < 4} onClick={() => onTrade('buy_repelente')} />
      <TradeRow title="Comprar Saco Descanso ← 5 Oro" disabled={resources.oro < 5} onClick={() => onTrade('buy_hamaca')} />
    </div>
  );
});

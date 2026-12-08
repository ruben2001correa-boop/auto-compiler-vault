import type { RoomClanInfo } from './multiplayer';
import type { IslandStructure, PersistentState, ResourceKey } from './types';
import type { WorldBotShipsManager } from './worldBotShips';

export function extractBotIdFromStructureId(structureId: string): string | null {
  if (!structureId.startsWith('botst_')) return null;
  const rest = structureId.slice('botst_'.length);
  const islIdx = rest.indexOf('_isl_');
  if (islIdx > 0) return rest.slice(0, islIdx);
  const specIdx = rest.indexOf('_spec_');
  if (specIdx > 0) return rest.slice(0, specIdx);
  const lastUnderscore = rest.lastIndexOf('_');
  return lastUnderscore > 0 ? rest.slice(0, lastUnderscore) : rest;
}

export function isBotStructureFriendly(
  st: IslandStructure,
  state: PersistentState
): boolean {
  if (!st.id.startsWith('botst_')) return true;
  const botId = extractBotIdFromStructureId(st.id);
  if (!botId) return false;
  if (botId === 'BOT-SABO-ALBA') return true;
  if ((state.clan.botMemberIds || []).includes(botId)) return true;
  const bot = state.factionDirector?.pirateBots.find((b) => b.id === botId);
  if (bot?.alliedWithPlayer) return true;
  return false;
}

export function leaveAnyClan(
  state: PersistentState,
  botManager?: WorldBotShipsManager | null
): { ok: boolean; previousName: string } {
  if (!state.clan.founded) {
    return { ok: false, previousName: '' };
  }
  const previousName = state.clan.name || 'Clan';
  const wasExternal =
    Boolean(state.clan.joinedNpcClanId) ||
    (Boolean(state.clan.roomClanId) && state.clan.ownerId !== state.playerProfile.id);
  state.clan.founded = false;
  state.clan.roomClanId = null;
  state.clan.joinedNpcClanId = null;
  state.clan.ownerId = null;
  state.clan.memberNames = [];
  state.clan.botMemberIds = [];
  state.clan.botMemberNames = [];
  state.clan.members = 1;
  if (wasExternal) {
    state.clan.perks = [];
  }

  if (botManager) {
    for (const ship of botManager.getShips()) {
      ship.clanId = undefined;
      ship.clanTag = undefined;
    }
  }
  return { ok: true, previousName };
}

export function applyRoomClanSnapshotToPlayerState(
  state: PersistentState,
  clans: RoomClanInfo[],
  botManager?: WorldBotShipsManager | null
): { changed: boolean; joinedClanName?: string; leftRoomClan?: boolean } {
  const myId = state.playerProfile.id;
  const myClan = clans.find((c) => c.memberIds.includes(myId));
  if (myClan) {
    const switching = state.clan.roomClanId !== myClan.id || !state.clan.founded;
    state.clan.founded = true;
    state.clan.roomClanId = myClan.id;
    state.clan.joinedNpcClanId = null;
    state.clan.name = myClan.name;
    state.clan.tag = myClan.tag;
    state.clan.level = myClan.level;
    state.clan.perks = [...myClan.perks];
    state.clan.ownerId = myClan.ownerId;
    state.clan.memberNames = [...myClan.memberNames];
    state.clan.botMemberIds = [...(myClan.botMemberIds || [])];
    state.clan.botMemberNames = [...(myClan.botMemberNames || [])];
    state.clan.members = myClan.memberIds.length + (myClan.botMemberIds?.length || 0);
    return { changed: true, joinedClanName: switching ? `[${myClan.tag}] ${myClan.name}` : undefined };
  }
  if (state.clan.roomClanId) {
    leaveAnyClan(state, botManager);
    return { changed: true, leftRoomClan: true };
  }
  return { changed: false };
}

export function joinRivalNpcClan(
  state: PersistentState,
  rivalClanId: string
): { ok: boolean; message: string } {
  if (state.clan.founded) {
    return { ok: false, message: 'Sal primero de tu clan actual antes de unirte a otro.' };
  }
  const rc = state.clan.rivals.find((c) => c.id === rivalClanId);
  if (!rc) {
    return { ok: false, message: 'Clan naval no encontrado.' };
  }
  if (rc.conquered) {
    return { ok: false, message: `[${rc.tag}] ${rc.name} ya fue sometido.` };
  }
  if (rc.atWar) {
    return { ok: false, message: `Estás en guerra con [${rc.tag}] ${rc.name}. Firma tregua primero.` };
  }

  if (rc.relation < 15) {
    if ((state.resources.oro || 0) < 5) {
      return {
        ok: false,
        message: `Requiere relación >= 15 o 5 Oro de tributo de ingreso para unirte a [${rc.tag}].`,
      };
    }
    state.resources.oro -= 5;
  }

  rc.relation = Math.max(rc.relation, 65);
  rc.alliedWithPlayer = true;
  state.clan.founded = true;
  state.clan.name = rc.name;
  state.clan.tag = rc.tag;
  state.clan.level = Math.max(1, Math.min(5, Math.round((rc.power || 20) / 18)));
  state.clan.joinedNpcClanId = rc.id;
  state.clan.roomClanId = null;
  state.clan.ownerId = null;
  state.clan.memberNames = [state.playerProfile.name || 'Capitán'];
  state.clan.members = 1 + (state.clan.botMemberIds?.length || 0);

  return {
    ok: true,
    message: `🤝 Te uniste al clan [${rc.tag}] ${rc.name}. ¡Ahora comparten estandarte y protección!`,
  };
}

export function breakBotAlliance(
  state: PersistentState,
  botId: string,
  botManager?: WorldBotShipsManager | null
): { ok: boolean; botName: string; message: string } {
  const botSeed = state.factionDirector?.pirateBots.find((b) => b.id === botId);
  const ship = botManager?.getShipById(botId);
  const botName = ship?.name || botSeed?.name || botId;

  if (ship?.isSabo || botId === 'BOT-SABO-ALBA') {
    return {
      ok: false,
      botName,
      message: 'Sabo es tu hermano jurado del Alba Libre; el pacto de sangre no se rompe.',
    };
  }

  let changed = false;
  if (botSeed?.alliedWithPlayer) {
    botSeed.alliedWithPlayer = false;
    botSeed.statusLabel = 'Alianza rota · Hostil/Neutral';
    changed = true;
  }
  if (ship) {
    if (ship.alliedWithPlayer || ship.clanId || ship.clanTag) changed = true;
    ship.alliedWithPlayer = false;
    ship.clanId = undefined;
    ship.clanTag = undefined;
    ship.speech = '⚔️ ¡Pacto roto! Fuego libre.';
    ship.speechT = 3.2;
  }

  const prevLen = state.clan.botMemberIds?.length || 0;
  if (prevLen > 0) {
    const idx = state.clan.botMemberIds!.indexOf(botId);
    if (idx >= 0) {
      state.clan.botMemberIds!.splice(idx, 1);
      state.clan.botMemberNames?.splice(idx, 1);
      state.clan.members = 1 + state.clan.botMemberIds!.length;
      changed = true;
    }
  }

  if (!changed) {
    return { ok: false, botName, message: `No hay una alianza activa con ${botName}.` };
  }

  if (state.factionDirector) {
    state.factionDirector.botAlliancesLog = [
      `💔 Rompiste la alianza naval con ${botName}.`,
      ...(state.factionDirector.botAlliancesLog || []),
    ].slice(0, 12);
  }

  return {
    ok: true,
    botName,
    message: `💔 Rompiste la alianza con ${botName}. Ahora pueden combatir entre sí.`,
  };
}

export function breakRivalClanAlliance(
  state: PersistentState,
  rivalClanId: string,
  botManager?: WorldBotShipsManager | null
): { ok: boolean; message: string } {
  const rc = state.clan.rivals.find((c) => c.id === rivalClanId);
  if (!rc) return { ok: false, message: 'Clan no encontrado.' };

  const wasMember = state.clan.joinedNpcClanId === rivalClanId;
  if (wasMember) {
    leaveAnyClan(state, botManager);
  }
  rc.alliedWithPlayer = false;
  rc.relation = Math.min(rc.relation, -15);
  return {
    ok: true,
    message: wasMember
      ? `💔 Abandonaste y rompiste alianza con [${rc.tag}] ${rc.name}.`
      : `💔 Rompiste el pacto con [${rc.tag}] ${rc.name}.`,
  };
}

export function breakKingdomAlliance(
  state: PersistentState,
  kingdomId: string
): { ok: boolean; message: string } {
  const k = state.kingdoms.find((x) => x.id === kingdomId);
  if (!k) return { ok: false, message: 'Reino no encontrado.' };
  k.alliedWithPlayer = false;
  k.relation = Math.min(k.relation, -10);
  return {
    ok: true,
    message: '💔 Alianza rota con el reino; vuelve a estado neutral/tenso.',
  };
}

export interface BotStructureDamageResult {
  hit: boolean;
  blockedFriendly: boolean;
  destroyed: boolean;
  botId: string | null;
  structure?: IslandStructure;
  appliedDmg: number;
  loot: Array<{ key: ResourceKey; amount: number }>;
}

export function damageEnemyBotStructure(
  state: PersistentState,
  hitX: number,
  hitY: number,
  hitRadius: number,
  dmg: number
): BotStructureDamageResult {
  const list = state.islandStructures || [];
  for (let i = list.length - 1; i >= 0; i--) {
    const st = list[i];
    if (!st.id.startsWith('botst_')) continue;
    if (st.hp !== undefined && st.hp <= 0) continue;
    if (Math.hypot(st.x - hitX, st.y - hitY) > hitRadius + 24) continue;
    const botId = extractBotIdFromStructureId(st.id);
    if (isBotStructureFriendly(st, state)) {
      return {
        hit: false,
        blockedFriendly: true,
        destroyed: false,
        botId,
        structure: st,
        appliedDmg: 0,
        loot: [],
      };
    }
    const maxHp = st.maxHp || 240;
    const curHp = st.hp ?? maxHp;
    const appliedDmg = Math.max(1, Math.round(dmg));
    st.maxHp = maxHp;
    st.hp = Math.max(0, curHp - appliedDmg);
    if (st.hp <= 0) {
      list.splice(i, 1);
      const levelBonus = Math.max(0, Math.min(2, (st.level || 1) - 1));
      return {
        hit: true,
        blockedFriendly: false,
        destroyed: true,
        botId,
        structure: st,
        appliedDmg,
        loot: [
          { key: 'mad', amount: 1 + levelBonus },
          { key: 'hie', amount: 1 },
          { key: 'oro', amount: 1 + Math.floor(levelBonus / 2) },
        ],
      };
    }
    return {
      hit: true,
      blockedFriendly: false,
      destroyed: false,
      botId,
      structure: st,
      appliedDmg,
      loot: [],
    };
  }
  return {
    hit: false,
    blockedFriendly: false,
    destroyed: false,
    botId: null,
    appliedDmg: 0,
    loot: [],
  };
}

import { notifyServerReachable, readJsonSafe, resolveApiUrl, resolveWsUrl } from './netUtils';
import { TtlLruCache, safeSubsystemRun } from './runtimeCache';
import type {
  FloatingDrop,
  RoomAnimalDeltaPayload,
  RoomAnimalPosUpdate,
  RoomAnimalSyncRecord,
  RoomBotHitPayload,
  RoomBotSyncRecord,
  RoomEnemyDeltaPayload,
  RoomEnemyPosUpdate,
  RoomEnemySyncRecord,
  RoomWorldClockPayload,
  RoomWorldEntityDelta,
} from './types';
import type { RoomAgentCacheEntry, RoomAgentCompanyState } from '../hybrid-board-module';

export type PlayModePreference = 'single' | 'room';

export type RoomConnectionStatus =
  | 'offline'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'fallback_solo';

export interface RoomSummary {
  id: string;
  name: string;
  playerCount: number;
  maxPlayers: number;
  isPrivate: boolean;
  createdAt: number;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  country: string;
  clanId?: string;
  clanTag: string;
  titleName: string;
  shipClass: string;
  level: number;
  bounty: number;
  x: number;
  y: number;
  angle: number;
  raftX: number;
  raftY: number;
  raftLevel: number;
  raftAngle: number;
  onRaft: boolean;
  swimming: boolean;
  piloting: boolean;
  donorSkin: boolean;
  hpPct: number;
  barrierActive?: boolean;
  instanceId?: string;
  atkT: number;
  updatedAt: number;
}

export interface RoomChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: number;
  seq?: number;
  system?: boolean;
}

export interface SharedWorldEvent {
  id: string;
  kind: 'boss' | 'war' | 'discovery' | 'combat_ping';
  label: string;
  x: number;
  y: number;
  authorName: string;
  createdAt?: number;
  expiresAt: number;
  seq?: number;
}

export interface RoomNewsArticle {
  id: string;
  category: string;
  headline: string;
  body: string;
  day: number;
  authorName?: string;
  viaAi?: boolean;
  createdAt?: number;
  seq?: number;
}

export interface RoomNewspaperState {
  edition: number;
  lastDayPublished: number;
  articles: RoomNewsArticle[];
  aiSummary?: string;
}

export interface RoomReputationEntry {
  playerId: string;
  name: string;
  bounty: number;
  titleName: string;
  clanId: string;
  clanTag: string;
  pvpWins: number;
  updatedAt: number;
}

export interface RoomClanInfo {
  id: string;
  name: string;
  tag: string;
  ownerId: string;
  ownerName: string;
  level: number;
  memberIds: string[];
  memberNames: string[];
  botMemberIds?: string[];
  botMemberNames?: string[];
  perks: string[];
  createdAt: number;
}

export interface ClaimedRoomIsland {
  islandId: string;
  islandName: string;
  chunkKey: string;
  ownerId: string;
  ownerName: string;
  clanId?: string;
  clanTag?: string;
  x: number;
  y: number;
  radius: number;
  online: boolean;
  updatedAt: number;
}

export interface MultiplayerSnapshotPayload {
  id: string;
  name: string;
  country: string;
  clanId?: string;
  clanTag: string;
  titleName: string;
  shipClass: string;
  level: number;
  bounty: number;
  x: number;
  y: number;
  angle: number;
  raftX: number;
  raftY: number;
  raftLevel: number;
  raftAngle: number;
  onRaft: boolean;
  swimming: boolean;
  piloting: boolean;
  donorSkin: boolean;
  hpPct: number;
  barrierActive?: boolean;
  instanceId?: string;
}

export interface RoomUiSnapshot {
  mode: PlayModePreference;
  status: RoomConnectionStatus;
  roomId: string | null;
  roomName: string | null;
  roomSeed: number | null;
  latencyMs: number | null;
  players: RemotePlayerState[];
  messages: RoomChatMessage[];
  sharedEvents: SharedWorldEvent[];
  clans: RoomClanInfo[];
  claimedIslands: ClaimedRoomIsland[];
  reputations?: RoomReputationEntry[];
  newspaper: RoomNewspaperState | null;
  lastError: string | null;
}

export type VoiceSignalType = 'offer' | 'answer' | 'ice';

export interface VoiceAudioPacket {
  fromId: string;
  data: string;
  sampleRate: number;
  seq: number;
  rms: number;
}

export interface MultiplayerClientCallbacks {
  onStateChange: (snapshot: RoomUiSnapshot) => void;
  onRemoteCombatFx?: (fx: {
    playerId: string;
    playerName: string;
    kind: 'slash' | 'shot' | 'haki';
    angle: number;
    x: number;
    y: number;
  }) => void;
  onPvpHit?: (hit: {
    attackerId: string;
    attackerName: string;
    attackerClanTag?: string;
    dmg: number;
    kind: 'melee' | 'projectile' | 'aoe' | 'haki';
    angle: number;
    knockback: number;
  }) => void;
  onPvpBlocked?: (info: {
    targetId: string;
    targetName: string;
    x: number;
    y: number;
    reason: string;
  }) => void;
  onPvpFx?: (fx: {
    attackerId: string;
    targetId: string;
    dmg: number;
    x: number;
    y: number;
    kind: string;
  }) => void;
  onPvpDefeated?: (info: {
    victimId: string;
    victimName: string;
    killerId: string;
    killerName: string;
  }) => void;
  onRoomNewspaper?: (newspaper: RoomNewspaperState) => void;
  onRoomClans?: (clans: RoomClanInfo[]) => void;
  onClaimedIslands?: (islands: ClaimedRoomIsland[]) => void;
  onRoomDropsSync?: (
    drops: FloatingDrop[],
    meta?: { authoritative?: boolean; claimedDropIds?: string[] }
  ) => void;
  onRoomDropClaimed?: (info: {
    syncId: string;
    claimedById: string;
    claimedByName: string;
    seq?: number;
  }) => void;
  onRoomDropClaimRejected?: (info: { syncId: string; reason: string }) => void;
  onWorldEntityDelta?: (delta: RoomWorldEntityDelta) => void;
  onRoomWorldDeltasSnapshot?: (deltas: RoomWorldEntityDelta[]) => void;
  onVoicePeersSync?: (peers: Array<{ playerId: string; micOn: boolean }>) => void;
  onVoiceState?: (info: { playerId: string; micOn: boolean; speaking: boolean }) => void;
  onVoiceSignal?: (info: {
    fromId: string;
    signalType: VoiceSignalType;
    payload: Record<string, unknown>;
  }) => void;
  onVoiceAudio?: (packet: VoiceAudioPacket) => void;
  onRoomSeed?: (seed: number) => void;
  onRoomWorldClock?: (clock: RoomWorldClockPayload) => void;
  onRoomBotLeaderChange?: (info: {
    leaderId: string | null;
    isLeader: boolean;
    bots?: RoomBotSyncRecord[];
  }) => void;
  onRoomEnemiesSync?: (enemies: RoomEnemySyncRecord[]) => void;
  onRoomEnemyDelta?: (delta: RoomEnemyDeltaPayload) => void;
  onRoomEnemiesPos?: (updates: RoomEnemyPosUpdate[]) => void;
  onRoomAnimalsSync?: (animals: RoomAnimalSyncRecord[]) => void;
  onRoomAnimalDelta?: (delta: RoomAnimalDeltaPayload) => void;
  onRoomAnimalsPos?: (updates: RoomAnimalPosUpdate[]) => void;
  onRoomBotsSync?: (bots: RoomBotSyncRecord[], leaderId?: string) => void;
  onRoomBotHit?: (hit: RoomBotHitPayload) => void;
  onRoomAgentNetwork?: (company: RoomAgentCompanyState) => void;
  onRoomAgentCacheShare?: (
    entries: RoomAgentCacheEntry[],
    meta?: { fromSnapshot?: boolean; senderId?: string }
  ) => void;
  onFallbackToSolo?: (reason: string) => void;
}

const MAX_RECONNECT_ATTEMPTS = 5;
const MAX_RATE_LIMIT_RECONNECTS = 3;
const CLIENT_OUT_TRAFFIC_WINDOW_MS = 1000;
const CLIENT_OUT_SOFT_LIMIT = 110;
const CLIENT_WS_BACKPRESSURE_BYTES = 192 * 1024;
const CLIENT_CONTROL_TYPES = new Set(['ping', 'leave_room', 'join_room']);
const CLIENT_COALESCE_STREAM_TYPES = new Set([
  'player_state',
  'room_enemies_pos',
  'room_animals_pos',
  'sync_room_bots',
]);

export async function fetchAvailableRooms(): Promise<{ ok: boolean; rooms: RoomSummary[]; error?: string }> {
  try {
    const res = await fetch(resolveApiUrl('/api/rooms'), { cache: 'no-store' });
    const parsed = await readJsonSafe<{ ok?: boolean; rooms?: RoomSummary[]; error?: string }>(res);
    if (!res.ok || !parsed.ok || !Array.isArray(parsed.data?.rooms)) {
      return {
        ok: false,
        rooms: [],
        error: parsed.error || `Servidor de salas no disponible (HTTP ${res.status})`,
      };
    }
    notifyServerReachable(true);
    return { ok: true, rooms: parsed.data.rooms };
  } catch {
    return { ok: false, rooms: [], error: 'Sin conexión al servidor de salas.' };
  }
}

export function mergeOrderedRoomMessages(
  existing: RoomChatMessage[],
  incoming: RoomChatMessage[],
  maxItems = 40
): RoomChatMessage[] {
  const byId = new Map<string, RoomChatMessage>();
  for (const m of [...existing, ...incoming]) {
    if (!m || typeof m.id !== 'string' || !m.id) continue;
    const prev = byId.get(m.id);
    if (!prev || (m.seq ?? 0) > (prev.seq ?? 0) || (m.createdAt ?? 0) > (prev.createdAt ?? 0)) {
      byId.set(m.id, m);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => {
      const seqA = a.seq ?? 0;
      const seqB = b.seq ?? 0;
      if (seqA !== seqB && seqA > 0 && seqB > 0) return seqA - seqB;
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      if (seqA !== seqB) return seqA - seqB;
      return a.id.localeCompare(b.id);
    })
    .slice(-maxItems);
}

export function mergeOrderedSharedEvents(
  existing: SharedWorldEvent[],
  incoming: SharedWorldEvent[],
  now = Date.now(),
  maxItems = 12
): SharedWorldEvent[] {
  const byId = new Map<string, SharedWorldEvent>();
  for (const ev of [...existing, ...incoming]) {
    if (!ev || typeof ev.id !== 'string' || !ev.id || ev.expiresAt <= now) continue;
    const prev = byId.get(ev.id);
    if (!prev || (ev.seq ?? 0) >= (prev.seq ?? 0)) {
      byId.set(ev.id, ev);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => {
      const seqA = a.seq ?? 0;
      const seqB = b.seq ?? 0;
      if (seqA !== seqB && seqA > 0 && seqB > 0) return seqA - seqB;
      const timeA = a.createdAt ?? a.expiresAt;
      const timeB = b.createdAt ?? b.expiresAt;
      if (timeA !== timeB) return timeA - timeB;
      return a.id.localeCompare(b.id);
    })
    .slice(-maxItems);
}

export function mergeOrderedNewsArticles(
  existing: RoomNewsArticle[],
  incoming: RoomNewsArticle[],
  maxItems = 8
): RoomNewsArticle[] {
  const byId = new Map<string, RoomNewsArticle>();
  for (const art of [...existing, ...incoming]) {
    if (!art || typeof art.id !== 'string' || !art.id) continue;
    const prev = byId.get(art.id);
    if (!prev || (art.seq ?? 0) >= (prev.seq ?? 0)) {
      byId.set(art.id, art);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => {
      const seqA = a.seq ?? 0;
      const seqB = b.seq ?? 0;
      if (seqA !== seqB && seqA > 0 && seqB > 0) return seqB - seqA;
      const timeA = a.createdAt ?? a.day;
      const timeB = b.createdAt ?? b.day;
      if (timeA !== timeB) return timeB - timeA;
      return b.id.localeCompare(a.id);
    })
    .slice(0, maxItems);
}

export class RoomMultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerClientCallbacks;
  private status: RoomConnectionStatus = 'offline';
  private mode: PlayModePreference = 'single';
  private roomId: string | null = null;
  private roomName: string | null = null;
  private roomSeed: number | null = null;
  private latencyMs: number | null = null;
  private lastError: string | null = null;
  private players = new Map<string, RemotePlayerState>();
  private playerTargets = new Map<
    string,
    { x: number; y: number; angle: number; raftX: number; raftY: number; raftAngle: number }
  >();
  private messages: RoomChatMessage[] = [];
  private seenMessageIds = new TtlLruCache<string, boolean>(160, 300_000);
  private sharedEvents: SharedWorldEvent[] = [];
  private clans: RoomClanInfo[] = [];
  private claimedIslands: ClaimedRoomIsland[] = [];
  private reputations: RoomReputationEntry[] = [];
  private roomDrops = new Map<string, FloatingDrop>();
  private claimedDropIds = new TtlLruCache<string, boolean>(320, 240_000);
  private worldEntityDeltas = new Map<string, RoomWorldEntityDelta>();
  private worldClock: RoomWorldClockPayload | null = null;
  private serverBotLeaderId: string | null = null;
  private agentCompany: RoomAgentCompanyState | null = null;
  private newspaper: RoomNewspaperState | null = null;
  private localMeta: MultiplayerSnapshotPayload | null = null;
  private joinPassword = '';
  private createName = '';
  private createPrivate = false;
  private intentionalClose = false;
  private destroyed = false;
  private reconnectAttempts = 0;
  private rateLimitReconnects = 0;
  private connectedHealthyAt = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private stateFlushTimer: number | null = null;
  private coalesceFlushTimer: number | null = null;
  private pendingPlayerSnapshot: MultiplayerSnapshotPayload | null = null;
  private pendingCoalescedPayloads = new Map<string, Record<string, unknown>>();
  private outTrafficWinStart = 0;
  private outTrafficCount = 0;
  private lastCombatFxAt = 0;
  private lastPongAt = 0;
  private lastStateSentAt = 0;
  private lastDropsSyncSentAt = 0;
  private lastSentX = NaN;
  private lastSentY = NaN;
  private lastSentAngle = NaN;
  private lastSentRaftX = NaN;
  private lastSentRaftY = NaN;
  private lastSentRaftAngle = NaN;
  private lastSentStateSig = '';

  private handleNetworkWake = (): void => {
    if (this.destroyed || this.intentionalClose || this.mode !== 'room' || !this.roomId) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    if (this.status === 'connected' && this.ws?.readyState === WebSocket.OPEN) {
      if (this.lastPongAt > 0 && Date.now() - this.lastPongAt > 15_000) {
        this.forceReconnect();
      } else {
        this.sendRaw({ type: 'ping', ts: Date.now() });
      }
      return;
    }

    if ((this.status === 'reconnecting' || this.status === 'connecting') && !this.ws) {
      if (this.reconnectTimer !== null) {
        window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.openSocket();
    }
  };

  constructor(callbacks: MultiplayerClientCallbacks) {
    this.callbacks = callbacks;
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleNetworkWake);
      window.addEventListener('online', this.handleNetworkWake);
      window.addEventListener('pageshow', this.handleNetworkWake);
    }
  }

  getSnapshot(): RoomUiSnapshot {
    const now = Date.now();
    this.sharedEvents = this.sharedEvents.filter((ev) => ev.expiresAt > now);
    return {
      mode: this.mode,
      status: this.status,
      roomId: this.roomId,
      roomName: this.roomName,
      roomSeed: this.roomSeed,
      latencyMs: this.latencyMs,
      players: Array.from(this.players.values()),
      messages: [...this.messages],
      sharedEvents: [...this.sharedEvents],
      clans: [...this.clans],
      claimedIslands: [...this.claimedIslands],
      reputations: [...this.reputations],
      newspaper: this.newspaper,
      lastError: this.lastError,
    };
  }

  private emit(): void {
    safeSubsystemRun(undefined, () => {
      this.callbacks.onStateChange(this.getSnapshot());
    });
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.stateFlushTimer !== null) {
      window.clearTimeout(this.stateFlushTimer);
      this.stateFlushTimer = null;
    }
    if (this.coalesceFlushTimer !== null) {
      window.clearTimeout(this.coalesceFlushTimer);
      this.coalesceFlushTimer = null;
    }
    this.pendingPlayerSnapshot = null;
    this.pendingCoalescedPayloads.clear();
  }

  connect(
    roomId: string,
    playerMeta: MultiplayerSnapshotPayload,
    options?: { createName?: string; isPrivate?: boolean; password?: string }
  ): void {
    this.clearTimers();
    if (this.ws) {
      this.intentionalClose = true;
      try {
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }

    const cleanRoom = (roomId || 'mar-este-1').trim().slice(0, 32) || 'mar-este-1';
    this.destroyed = false;
    this.mode = 'room';
    this.status = 'connecting';
    this.roomId = cleanRoom;
    this.roomName = options?.createName?.trim() || cleanRoom;
    this.roomSeed = null;
    this.localMeta = playerMeta;
    this.lastSentX = NaN;
    this.lastSentY = NaN;
    this.lastSentAngle = NaN;
    this.lastSentRaftX = NaN;
    this.lastSentRaftY = NaN;
    this.lastSentRaftAngle = NaN;
    this.lastSentStateSig = '';
    this.createName = options?.createName?.trim().slice(0, 32) || '';
    this.createPrivate = Boolean(options?.isPrivate);
    this.joinPassword = (options?.password || '').slice(0, 32);
    this.lastError = null;
    this.intentionalClose = false;
    this.reconnectAttempts = 0;
    this.rateLimitReconnects = 0;
    this.connectedHealthyAt = 0;
    this.outTrafficWinStart = 0;
    this.outTrafficCount = 0;
    this.lastCombatFxAt = 0;
    this.lastPongAt = Date.now();
    this.players.clear();
    this.playerTargets.clear();
    this.messages = [];
    this.seenMessageIds.clear();
    this.sharedEvents = [];
    this.clans = [];
    this.claimedIslands = [];
    this.reputations = [];
    this.roomDrops.clear();
    this.claimedDropIds.clear();
    this.worldEntityDeltas.clear();
    this.worldClock = null;
    this.serverBotLeaderId = null;
    this.agentCompany = null;
    this.newspaper = null;
    this.emit();

    this.openSocket();
  }

  private openSocket(): void {
    if (this.destroyed || this.intentionalClose || this.mode !== 'room' || typeof window === 'undefined' || !this.roomId || !this.localMeta) return;
    try {
      const url = resolveWsUrl('/ws', { roomId: this.roomId });
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.status = 'connected';
        this.connectedHealthyAt = Date.now();
        this.lastPongAt = this.connectedHealthyAt;
        this.lastError = null;
        this.outTrafficWinStart = this.connectedHealthyAt;
        this.outTrafficCount = 0;
        this.sendRaw({
          type: 'join_room',
          roomId: this.roomId,
          createName: this.createName || undefined,
          isPrivate: this.createPrivate || undefined,
          password: this.joinPassword || undefined,
          player: this.localMeta,
        });
        this.startPingLoop();
        this.emit();
      };

      ws.onmessage = (evt) => {
        if (this.ws !== ws) return;
        safeSubsystemRun(undefined, () => {
          const msg = JSON.parse(String(evt.data || '{}')) as Record<string, unknown>;
          this.handleServerMessage(msg);
        });
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        this.lastError = 'No se pudo conectar con la sala multijugador.';
      };

      ws.onclose = (evt) => {
        if (this.ws !== ws) return;
        this.ws = null;
        this.clearTimers();
        if (this.intentionalClose || this.destroyed || this.mode !== 'room') {
          return;
        }
        if (evt.code === 4008) {
          const reasonLower = (evt.reason || '').toLowerCase();
          const isPermanentRoomLimit = reasonLower.includes('creación de salas');
          if (!isPermanentRoomLimit && this.rateLimitReconnects < MAX_RATE_LIMIT_RECONNECTS) {
            this.rateLimitReconnects += 1;
            const cooldownDelayMs = 1400 * this.rateLimitReconnects;
            this.scheduleReconnect(
              cooldownDelayMs,
              `Sincronización intensa; reconectando a la sala (${this.rateLimitReconnects}/${MAX_RATE_LIMIT_RECONNECTS})...`
            );
            return;
          }
          const reason = evt.reason || 'Límite de tráfico WebSocket excedido.';
          this.fallbackToSolo(reason);
          return;
        }
        if (
          evt.code === 4001 ||
          evt.code === 4003 ||
          evt.code === 4004 ||
          evt.code === 4009
        ) {
          const reason = evt.reason || 'Sala llena o acceso denegado.';
          this.fallbackToSolo(reason);
          return;
        }
        this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private forceReconnect(): void {
    const oldWs = this.ws;
    this.ws = null;
    this.clearTimers();
    if (oldWs) {
      try {
        oldWs.close();
      } catch {
        // ignore close errors
      }
    }
    this.scheduleReconnect();
  }

  private startPingLoop(): void {
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.pingTimer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (this.lastPongAt > 0 && Date.now() - this.lastPongAt > 15_000) {
        this.forceReconnect();
        return;
      }
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.sendRaw({ type: 'ping', ts: Date.now() });
      }
    }, 4500);
  }

  private scheduleReconnect(minDelayMs?: number, statusLabel?: string): void {
    if (this.intentionalClose || this.destroyed || this.mode !== 'room') return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.status = 'reconnecting';
      this.lastError = 'En pausa en segundo plano; reconectará al volver a la pestaña...';
      this.emit();
      return;
    }
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.fallbackToSolo('Servidor no disponible tras reintentos. Regresando a Un Jugador sin perder progreso.');
      return;
    }
    this.reconnectAttempts += 1;
    this.status = 'reconnecting';
    this.lastError = statusLabel || `Reconectando a sala (${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`;
    this.emit();
    const delayMs = Math.max(minDelayMs || 0, 1200 * Math.pow(2, this.reconnectAttempts - 1));
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.intentionalClose && !this.destroyed && this.mode === 'room') {
        this.openSocket();
      }
    }, delayMs);
  }

  private fallbackToSolo(reason: string): void {
    this.clearTimers();
    this.mode = 'single';
    this.status = 'fallback_solo';
    this.roomId = null;
    this.roomName = null;
    this.roomSeed = null;
    this.latencyMs = null;
    this.players.clear();
    this.playerTargets.clear();
    this.sharedEvents = [];
    this.clans = [];
    this.claimedIslands = [];
    this.reputations = [];
    this.roomDrops.clear();
    this.claimedDropIds.clear();
    this.worldEntityDeltas.clear();
    this.worldClock = null;
    this.serverBotLeaderId = null;
    this.agentCompany = null;
    this.newspaper = null;
    this.lastSentX = NaN;
    this.lastSentRaftX = NaN;
    this.lastSentStateSig = '';
    this.lastError = reason;
    this.emit();
    safeSubsystemRun(undefined, () => {
      this.callbacks.onFallbackToSolo?.(reason);
    });
  }

  disconnectToSinglePlayer(): void {
    this.intentionalClose = true;
    this.clearTimers();
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.sendRaw({ type: 'leave_room' });
      }
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.mode = 'single';
    this.status = 'offline';
    this.roomId = null;
    this.roomName = null;
    this.roomSeed = null;
    this.latencyMs = null;
    this.lastError = null;
    this.players.clear();
    this.playerTargets.clear();
    this.messages = [];
    this.seenMessageIds.clear();
    this.sharedEvents = [];
    this.clans = [];
    this.claimedIslands = [];
    this.reputations = [];
    this.roomDrops.clear();
    this.claimedDropIds.clear();
    this.worldEntityDeltas.clear();
    this.worldClock = null;
    this.serverBotLeaderId = null;
    this.agentCompany = null;
    this.newspaper = null;
    this.lastSentX = NaN;
    this.lastSentRaftX = NaN;
    this.lastSentStateSig = '';
    this.emit();
  }

  destroy(): void {
    this.destroyed = true;
    this.disconnectToSinglePlayer();
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleNetworkWake);
      window.removeEventListener('online', this.handleNetworkWake);
      window.removeEventListener('pageshow', this.handleNetworkWake);
    }
  }

  private handleServerMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    if (type === 'pong') {
      const now = Date.now();
      this.lastPongAt = now;
      this.reconnectAttempts = 0;
      if (this.connectedHealthyAt > 0 && now - this.connectedHealthyAt >= 8000) {
        this.rateLimitReconnects = 0;
      }
      notifyServerReachable(true);
      const ts = Number(msg.ts);
      if (Number.isFinite(ts) && ts > 0) {
        this.latencyMs = Math.max(1, Math.min(9999, now - ts));
        this.emit();
      }
      return;
    }

    if (type === 'room_snapshot') {
      this.lastPongAt = Date.now();
      this.reconnectAttempts = 0;
      this.rateLimitReconnects = 0;
      notifyServerReachable(true);
      if (typeof msg.roomId === 'string') this.roomId = msg.roomId;
      if (typeof msg.roomName === 'string') this.roomName = msg.roomName;
      if (typeof msg.selfId === 'string' && msg.selfId && this.localMeta) {
        this.localMeta.id = msg.selfId;
      }

      this.claimedDropIds.clear();
      const snapshotClaimedIds: string[] = [];
      if (Array.isArray(msg.claimedDropIds)) {
        for (const cid of msg.claimedDropIds) {
          if (typeof cid === 'string' && cid) {
            this.claimedDropIds.set(cid, true);
            snapshotClaimedIds.push(cid);
          }
        }
      }

      if (Array.isArray(msg.roomDrops)) {
        this.roomDrops.clear();
        for (const d of msg.roomDrops as FloatingDrop[]) {
          if (d && d.syncId && !this.claimedDropIds.get(d.syncId)) {
            this.roomDrops.set(d.syncId, d);
          }
        }
      }

      if (Array.isArray(msg.worldEntityDeltas)) {
        this.worldEntityDeltas.clear();
        for (const wd of msg.worldEntityDeltas as RoomWorldEntityDelta[]) {
          if (wd && wd.id) {
            this.worldEntityDeltas.set(wd.id, wd);
          }
        }
      }

      if (msg.agentCompany && typeof msg.agentCompany === 'object') {
        this.agentCompany = msg.agentCompany as RoomAgentCompanyState;
        this.callbacks.onRoomAgentNetwork?.(this.agentCompany);
      }
      if (Array.isArray(msg.agentSharedCache) && msg.agentSharedCache.length > 0) {
        this.callbacks.onRoomAgentCacheShare?.(
          msg.agentSharedCache as RoomAgentCacheEntry[],
          { fromSnapshot: true }
        );
      }

      if (typeof msg.roomSeed === 'number' && Number.isFinite(msg.roomSeed)) {
        this.roomSeed = Math.floor(msg.roomSeed);
        this.callbacks.onRoomSeed?.(this.roomSeed);
      }

      const incomingPlayers = Array.isArray(msg.players) ? (msg.players as RemotePlayerState[]) : [];
      this.players.clear();
      this.playerTargets.clear();
      const myId = this.localMeta?.id;
      for (const p of incomingPlayers) {
        if (p && typeof p.id === 'string' && p.id !== myId) {
          this.players.set(p.id, { ...p, atkT: 0, updatedAt: Date.now() });
          this.playerTargets.set(p.id, {
            x: p.x,
            y: p.y,
            angle: p.angle,
            raftX: p.raftX,
            raftY: p.raftY,
            raftAngle: p.raftAngle,
          });
        }
      }
      if (Array.isArray(msg.messages)) {
        const incomingMsgs = msg.messages as RoomChatMessage[];
        for (const m of incomingMsgs) {
          if (m && typeof m.id === 'string' && m.id) {
            this.seenMessageIds.set(m.id, true);
          }
        }
        this.messages = mergeOrderedRoomMessages(this.messages, incomingMsgs, 40);
      }
      if (Array.isArray(msg.sharedEvents)) {
        this.sharedEvents = mergeOrderedSharedEvents(
          this.sharedEvents,
          msg.sharedEvents as SharedWorldEvent[],
          Date.now(),
          12
        );
      }
      if (Array.isArray(msg.clans)) {
        this.clans = msg.clans as RoomClanInfo[];
        this.callbacks.onRoomClans?.(this.clans);
      }
      if (Array.isArray(msg.claimedIslands)) {
        this.claimedIslands = msg.claimedIslands as ClaimedRoomIsland[];
        this.callbacks.onClaimedIslands?.(this.claimedIslands);
      }
      if (Array.isArray(msg.reputations)) {
        this.reputations = (msg.reputations as RoomReputationEntry[]).slice(0, 30);
      }
      if (msg.newspaper && typeof msg.newspaper === 'object') {
        const incomingNews = msg.newspaper as RoomNewspaperState;
        this.newspaper = {
          ...incomingNews,
          articles: mergeOrderedNewsArticles([], incomingNews.articles || [], 8),
        };
        this.callbacks.onRoomNewspaper?.(this.newspaper);
      }
      if (Array.isArray(msg.roomDrops)) {
        this.callbacks.onRoomDropsSync?.(Array.from(this.roomDrops.values()), {
          authoritative: true,
          claimedDropIds: snapshotClaimedIds,
        });
      }
      if (Array.isArray(msg.worldEntityDeltas)) {
        const deltaList = Array.from(this.worldEntityDeltas.values());
        if (this.callbacks.onRoomWorldDeltasSnapshot) {
          this.callbacks.onRoomWorldDeltasSnapshot(deltaList);
        } else {
          for (const wd of deltaList) {
            this.callbacks.onWorldEntityDelta?.(wd);
          }
        }
      }
      if (Array.isArray(msg.roomEnemies)) {
        this.callbacks.onRoomEnemiesSync?.(msg.roomEnemies as RoomEnemySyncRecord[]);
      }
      if (Array.isArray(msg.roomAnimals)) {
        this.callbacks.onRoomAnimalsSync?.(msg.roomAnimals as RoomAnimalSyncRecord[]);
      }
      if (typeof msg.botLeaderId === 'string' && msg.botLeaderId) {
        this.serverBotLeaderId = msg.botLeaderId;
      } else {
        this.serverBotLeaderId = this.computeLowestOnlineLeaderId();
      }
      const effectiveLeaderId = this.serverBotLeaderId || this.computeLowestOnlineLeaderId();
      const snapshotBots = Array.isArray(msg.roomBots)
        ? (msg.roomBots as RoomBotSyncRecord[])
        : undefined;
      if (snapshotBots) {
        this.callbacks.onRoomBotsSync?.(snapshotBots, effectiveLeaderId || undefined);
      }
      if (msg.worldClock && typeof msg.worldClock === 'object') {
        const rawClock = msg.worldClock as RoomWorldClockPayload;
        if (typeof rawClock.roomWorldSeconds === 'number') {
          this.worldClock = rawClock;
          this.callbacks.onRoomWorldClock?.(rawClock);
        }
      }
      if (effectiveLeaderId) {
        this.callbacks.onRoomBotLeaderChange?.({
          leaderId: effectiveLeaderId,
          isLeader: Boolean(myId && effectiveLeaderId === myId),
          bots: snapshotBots,
        });
      }
      if (Array.isArray(msg.voicePeers)) {
        const cleanVoicePeers = (msg.voicePeers as Array<{ playerId?: unknown; micOn?: unknown }>)
          .filter((vp) => vp && typeof vp.playerId === 'string' && vp.playerId !== myId)
          .map((vp) => ({ playerId: String(vp.playerId), micOn: Boolean(vp.micOn) }));
        this.callbacks.onVoicePeersSync?.(cleanVoicePeers);
      }
      this.emit();
      return;
    }

    if (type === 'room_agent_network' && msg.agentCompany && typeof msg.agentCompany === 'object') {
      this.agentCompany = msg.agentCompany as RoomAgentCompanyState;
      this.callbacks.onRoomAgentNetwork?.(this.agentCompany);
      return;
    }

    if (type === 'room_agent_cache_share' && Array.isArray(msg.entries)) {
      if (msg.agentCompany && typeof msg.agentCompany === 'object') {
        this.agentCompany = msg.agentCompany as RoomAgentCompanyState;
        this.callbacks.onRoomAgentNetwork?.(this.agentCompany);
      }
      this.callbacks.onRoomAgentCacheShare?.(
        msg.entries as RoomAgentCacheEntry[],
        {
          fromSnapshot: false,
          senderId: typeof msg.senderId === 'string' ? msg.senderId : undefined,
        }
      );
      return;
    }

    if (type === 'room_world_clock') {
      const rawClock =
        msg.worldClock && typeof msg.worldClock === 'object'
          ? (msg.worldClock as RoomWorldClockPayload)
          : (msg as unknown as RoomWorldClockPayload);
      if (rawClock && typeof rawClock.roomWorldSeconds === 'number') {
        this.worldClock = rawClock;
        this.callbacks.onRoomWorldClock?.(rawClock);
      }
      return;
    }

    if (type === 'room_bot_leader') {
      const nextLeaderId = typeof msg.leaderId === 'string' && msg.leaderId ? msg.leaderId : null;
      this.serverBotLeaderId = nextLeaderId;
      const incomingBots = Array.isArray(msg.bots) ? (msg.bots as RoomBotSyncRecord[]) : undefined;
      if (incomingBots) {
        this.callbacks.onRoomBotsSync?.(incomingBots, nextLeaderId || undefined);
      }
      this.callbacks.onRoomBotLeaderChange?.({
        leaderId: nextLeaderId,
        isLeader: Boolean(nextLeaderId && nextLeaderId === this.localMeta?.id),
        bots: incomingBots,
      });
      return;
    }

    if (type === 'player_joined' && msg.player && typeof msg.player === 'object') {
      const p = msg.player as RemotePlayerState;
      if (p.id && p.id !== this.localMeta?.id) {
        const existedBefore = this.players.has(p.id);
        this.players.set(p.id, { ...p, atkT: 0, updatedAt: Date.now() });
        this.playerTargets.set(p.id, {
          x: p.x,
          y: p.y,
          angle: p.angle,
          raftX: p.raftX,
          raftY: p.raftY,
          raftAngle: p.raftAngle,
        });
        const nextLeaderId = this.computeLowestOnlineLeaderId();
        if (nextLeaderId && nextLeaderId !== this.serverBotLeaderId) {
          this.serverBotLeaderId = nextLeaderId;
          this.callbacks.onRoomBotLeaderChange?.({
            leaderId: nextLeaderId,
            isLeader: Boolean(nextLeaderId === this.localMeta?.id),
          });
        }
        this.emit();
        if (!existedBefore) {
          this.callbacks.onVoicePeersSync?.([{ playerId: p.id, micOn: false }]);
        }
      }
      return;
    }

    if (type === 'player_left' && typeof msg.playerId === 'string') {
      this.players.delete(msg.playerId);
      this.playerTargets.delete(msg.playerId);
      const nextLeaderId = this.computeLowestOnlineLeaderId();
      if (nextLeaderId !== this.serverBotLeaderId) {
        this.serverBotLeaderId = nextLeaderId;
        this.callbacks.onRoomBotLeaderChange?.({
          leaderId: nextLeaderId,
          isLeader: Boolean(nextLeaderId && nextLeaderId === this.localMeta?.id),
        });
      }
      this.emit();
      return;
    }

    if (type === 'player_state' && msg.player && typeof msg.player === 'object') {
      const p = msg.player as Partial<RemotePlayerState>;
      if (!p.id || p.id === this.localMeta?.id) return;
      const existing = this.players.get(p.id);
      const nextTargetX = typeof p.x === 'number' ? p.x : existing?.x ?? 0;
      const nextTargetY = typeof p.y === 'number' ? p.y : existing?.y ?? 0;
      const nextTargetAngle = typeof p.angle === 'number' ? p.angle : existing?.angle ?? 0;
      const nextTargetRaftX = typeof p.raftX === 'number' ? p.raftX : existing?.raftX ?? 0;
      const nextTargetRaftY = typeof p.raftY === 'number' ? p.raftY : existing?.raftY ?? 0;
      const nextTargetRaftAngle = typeof p.raftAngle === 'number' ? p.raftAngle : existing?.raftAngle ?? 0;
      this.playerTargets.set(p.id, {
        x: nextTargetX,
        y: nextTargetY,
        angle: nextTargetAngle,
        raftX: nextTargetRaftX,
        raftY: nextTargetRaftY,
        raftAngle: nextTargetRaftAngle,
      });
      const instanceChanged = (existing?.instanceId || '') !== (p.instanceId || '');
      this.players.set(p.id, {
        ...(existing || ({} as RemotePlayerState)),
        ...p,
        id: p.id,
        instanceId: typeof p.instanceId === 'string' ? p.instanceId : existing?.instanceId || '',
        x: existing && !instanceChanged ? existing.x : nextTargetX,
        y: existing && !instanceChanged ? existing.y : nextTargetY,
        angle: existing && !instanceChanged ? existing.angle : nextTargetAngle,
        raftX: existing ? existing.raftX : nextTargetRaftX,
        raftY: existing ? existing.raftY : nextTargetRaftY,
        raftAngle: existing ? existing.raftAngle : nextTargetRaftAngle,
        atkT: existing?.atkT || 0,
        updatedAt: Date.now(),
      });
      return;
    }

    if (type === 'combat_fx' && typeof msg.playerId === 'string') {
      if (msg.playerId === this.localMeta?.id) return;
      const existing = this.players.get(msg.playerId);
      if (existing) {
        existing.atkT = 0.22;
      }
      const kind = msg.kind === 'shot' || msg.kind === 'haki' ? msg.kind : 'slash';
      const angle = Number.isFinite(Number(msg.angle)) ? Number(msg.angle) : 0;
      const x = Number.isFinite(Number(msg.x)) ? Number(msg.x) : existing?.x || 0;
      const y = Number.isFinite(Number(msg.y)) ? Number(msg.y) : existing?.y || 0;
      this.callbacks.onRemoteCombatFx?.({
        playerId: msg.playerId,
        playerName: existing?.name || String(msg.playerName || 'Aliado'),
        kind,
        angle,
        x,
        y,
      });
      return;
    }

    if (type === 'voice_state' && typeof msg.playerId === 'string') {
      if (msg.playerId === this.localMeta?.id) return;
      this.callbacks.onVoiceState?.({
        playerId: msg.playerId,
        micOn: Boolean(msg.micOn),
        speaking: Boolean(msg.speaking),
      });
      return;
    }

    if (
      type === 'voice_signal' &&
      typeof msg.fromId === 'string' &&
      (msg.signalType === 'offer' || msg.signalType === 'answer' || msg.signalType === 'ice') &&
      msg.payload &&
      typeof msg.payload === 'object'
    ) {
      if (msg.fromId === this.localMeta?.id) return;
      this.callbacks.onVoiceSignal?.({
        fromId: msg.fromId,
        signalType: msg.signalType,
        payload: msg.payload as Record<string, unknown>,
      });
      return;
    }

    if (
      type === 'voice_audio' &&
      typeof msg.fromId === 'string' &&
      typeof msg.data === 'string' &&
      msg.data.length >= 32 &&
      msg.data.length <= 2400
    ) {
      if (msg.fromId === this.localMeta?.id) return;
      const sampleRate =
        typeof msg.sampleRate === 'number' && Number.isFinite(msg.sampleRate)
          ? Math.max(8000, Math.min(16000, Math.round(msg.sampleRate)))
          : 10000;
      const seq =
        typeof msg.seq === 'number' && Number.isFinite(msg.seq) && msg.seq >= 0
          ? Math.floor(msg.seq)
          : 0;
      const rms =
        typeof msg.rms === 'number' && Number.isFinite(msg.rms)
          ? Math.max(0, Math.min(1, msg.rms))
          : 0;
      this.callbacks.onVoiceAudio?.({
        fromId: msg.fromId,
        data: msg.data,
        sampleRate,
        seq,
        rms,
      });
      return;
    }

    if (type === 'world_event' && msg.event && typeof msg.event === 'object') {
      const ev = msg.event as SharedWorldEvent;
      if (ev.id && ev.label) {
        this.sharedEvents = mergeOrderedSharedEvents(this.sharedEvents, [ev], Date.now(), 12);
        this.emit();
      }
      return;
    }

    if (type === 'chat' && msg.message && typeof msg.message === 'object') {
      const chatMsg = msg.message as RoomChatMessage;
      if (chatMsg.id && this.seenMessageIds.get(chatMsg.id)) return;
      if (chatMsg.id) this.seenMessageIds.set(chatMsg.id, true);
      this.messages = mergeOrderedRoomMessages(this.messages, [chatMsg], 40);
      this.emit();
      return;
    }

    if (type === 'pvp_hit' && typeof msg.attackerId === 'string') {
      this.callbacks.onPvpHit?.({
        attackerId: msg.attackerId,
        attackerName: String(msg.attackerName || 'Capitán Rival'),
        attackerClanTag: typeof msg.attackerClanTag === 'string' ? msg.attackerClanTag : undefined,
        dmg: Math.max(1, Number(msg.dmg) || 10),
        kind:
          msg.kind === 'projectile' || msg.kind === 'aoe' || msg.kind === 'haki'
            ? msg.kind
            : 'melee',
        angle: Number(msg.angle) || 0,
        knockback: Number(msg.knockback) || 16,
      });
      return;
    }

    if (type === 'pvp_blocked' && typeof msg.targetId === 'string') {
      this.callbacks.onPvpBlocked?.({
        targetId: msg.targetId,
        targetName: String(msg.targetName || 'Rival'),
        x: Number(msg.x) || 0,
        y: Number(msg.y) || 0,
        reason: String(msg.reason || 'barrier'),
      });
      return;
    }

    if (type === 'pvp_fx' && typeof msg.targetId === 'string') {
      this.callbacks.onPvpFx?.({
        attackerId: String(msg.attackerId || ''),
        targetId: msg.targetId,
        dmg: Number(msg.dmg) || 0,
        x: Number(msg.x) || 0,
        y: Number(msg.y) || 0,
        kind: String(msg.kind || 'melee'),
      });
      return;
    }

    if (type === 'pvp_defeated' && typeof msg.victimId === 'string') {
      this.callbacks.onPvpDefeated?.({
        victimId: msg.victimId,
        victimName: String(msg.victimName || 'Capitán'),
        killerId: String(msg.killerId || ''),
        killerName: String(msg.killerName || 'Rival'),
      });
      return;
    }

    if (type === 'room_news' && msg.newspaper && typeof msg.newspaper === 'object') {
      const incomingNews = msg.newspaper as RoomNewspaperState;
      this.newspaper = {
        ...incomingNews,
        articles: mergeOrderedNewsArticles(
          this.newspaper?.articles || [],
          incomingNews.articles || [],
          8
        ),
      };
      this.callbacks.onRoomNewspaper?.(this.newspaper);
      this.emit();
      return;
    }

    if (type === 'room_clans' && Array.isArray(msg.clans)) {
      this.clans = msg.clans as RoomClanInfo[];
      if (this.localMeta) {
        const mine = this.clans.find((c) => c.memberIds.includes(this.localMeta!.id));
        if (mine) {
          this.localMeta.clanId = mine.id;
          this.localMeta.clanTag = mine.tag;
        } else if (this.localMeta.clanId?.startsWith('rclan_')) {
          this.localMeta.clanId = '';
          this.localMeta.clanTag = '';
        }
      }
      this.callbacks.onRoomClans?.(this.clans);
      this.emit();
      return;
    }

    if (type === 'claimed_islands' && Array.isArray(msg.claimedIslands)) {
      this.claimedIslands = msg.claimedIslands as ClaimedRoomIsland[];
      this.callbacks.onClaimedIslands?.(this.claimedIslands);
      this.emit();
      return;
    }

    if (type === 'room_drops_sync' && Array.isArray(msg.drops)) {
      const claimedList: string[] = [];
      if (Array.isArray(msg.claimedDropIds)) {
        for (const cid of msg.claimedDropIds) {
          if (typeof cid === 'string' && cid) {
            this.claimedDropIds.set(cid, true);
            this.roomDrops.delete(cid);
            claimedList.push(cid);
          }
        }
      }
      const incoming = (msg.drops as FloatingDrop[]).filter(
        (d) => d && d.syncId && !this.claimedDropIds.get(d.syncId)
      );
      if (msg.authoritative === true) {
        this.roomDrops.clear();
        for (const d of incoming) {
          this.roomDrops.set(d.syncId!, d);
        }
        this.callbacks.onRoomDropsSync?.(Array.from(this.roomDrops.values()), {
          authoritative: true,
          claimedDropIds: claimedList,
        });
      } else {
        for (const d of incoming) {
          this.roomDrops.set(d.syncId!, d);
        }
        this.callbacks.onRoomDropsSync?.(incoming, {
          authoritative: false,
          claimedDropIds: claimedList,
        });
      }
      return;
    }

    if (type === 'room_drop_spawned' && msg.drop && typeof msg.drop === 'object') {
      const d = msg.drop as FloatingDrop;
      if (d.syncId && !this.claimedDropIds.get(d.syncId)) {
        this.roomDrops.set(d.syncId, d);
        this.callbacks.onRoomDropsSync?.([d], { authoritative: false });
      }
      return;
    }

    if (type === 'room_drop_claimed' && typeof msg.syncId === 'string') {
      this.claimedDropIds.set(msg.syncId, true);
      this.roomDrops.delete(msg.syncId);
      this.callbacks.onRoomDropClaimed?.({
        syncId: msg.syncId,
        claimedById: String(msg.claimedById || ''),
        claimedByName: String(msg.claimedByName || 'Aliado'),
        seq: typeof msg.seq === 'number' ? msg.seq : undefined,
      });
      return;
    }

    if (type === 'room_drop_claim_rejected' && typeof msg.syncId === 'string') {
      this.claimedDropIds.set(msg.syncId, true);
      this.roomDrops.delete(msg.syncId);
      this.callbacks.onRoomDropClaimRejected?.({
        syncId: msg.syncId,
        reason: String(msg.reason || 'already_claimed'),
      });
      return;
    }

    if (type === 'world_entity_delta' && msg.delta && typeof msg.delta === 'object') {
      const wd = msg.delta as RoomWorldEntityDelta;
      if (wd.id) {
        this.worldEntityDeltas.set(wd.id, wd);
        this.callbacks.onWorldEntityDelta?.(wd);
      }
      return;
    }

    if (type === 'room_enemies_sync' && Array.isArray(msg.enemies)) {
      this.callbacks.onRoomEnemiesSync?.(msg.enemies as RoomEnemySyncRecord[]);
      return;
    }

    if (type === 'room_enemy_delta') {
      const rawDelta =
        msg.delta && typeof msg.delta === 'object'
          ? (msg.delta as RoomEnemyDeltaPayload)
          : (msg as unknown as RoomEnemyDeltaPayload);
      if (rawDelta && typeof rawDelta.syncId === 'string') {
        this.callbacks.onRoomEnemyDelta?.(rawDelta);
      }
      return;
    }

    if (type === 'room_enemies_pos' && Array.isArray(msg.enemies)) {
      this.callbacks.onRoomEnemiesPos?.(msg.enemies as RoomEnemyPosUpdate[]);
      return;
    }

    if (type === 'room_animals_sync' && Array.isArray(msg.animals)) {
      this.callbacks.onRoomAnimalsSync?.(msg.animals as RoomAnimalSyncRecord[]);
      return;
    }

    if (type === 'room_animal_delta') {
      const rawDelta =
        msg.delta && typeof msg.delta === 'object'
          ? (msg.delta as RoomAnimalDeltaPayload)
          : (msg as unknown as RoomAnimalDeltaPayload);
      if (rawDelta && typeof rawDelta.syncId === 'string') {
        this.callbacks.onRoomAnimalDelta?.(rawDelta);
      }
      return;
    }

    if (type === 'room_animals_pos' && Array.isArray(msg.animals)) {
      this.callbacks.onRoomAnimalsPos?.(msg.animals as RoomAnimalPosUpdate[]);
      return;
    }

    if (type === 'room_bots_sync' && Array.isArray(msg.bots)) {
      this.callbacks.onRoomBotsSync?.(
        msg.bots as RoomBotSyncRecord[],
        typeof msg.leaderId === 'string' ? msg.leaderId : undefined
      );
      return;
    }

    if (type === 'room_bot_hit' && typeof msg.botId === 'string') {
      this.callbacks.onRoomBotHit?.({
        botId: msg.botId,
        dmg: Number(msg.dmg) || 0,
        hp: typeof msg.hp === 'number' ? msg.hp : undefined,
        maxHp: typeof msg.maxHp === 'number' ? msg.maxHp : undefined,
        sunk: typeof msg.sunk === 'boolean' ? msg.sunk : undefined,
        attackerId: typeof msg.attackerId === 'string' ? msg.attackerId : undefined,
        attackerName: typeof msg.attackerName === 'string' ? msg.attackerName : undefined,
        x: typeof msg.x === 'number' ? msg.x : undefined,
        y: typeof msg.y === 'number' ? msg.y : undefined,
        seq: typeof msg.seq === 'number' ? msg.seq : undefined,
      });
      return;
    }

    if (type === 'room_error' && typeof msg.error === 'string') {
      this.lastError = msg.error;
      this.emit();
    }
  }

  getRemotePlayersForRender(dt: number): RemotePlayerState[] {
    if (this.mode !== 'room' || this.status !== 'connected') return [];
    const now = Date.now();
    const alpha = dt > 0 ? Math.min(1, dt * 24) : 0;
    const lerpAngle = (cur: number, target: number, t: number) => {
      const diff = Math.atan2(Math.sin(target - cur), Math.cos(target - cur));
      return cur + diff * t;
    };
    const list: RemotePlayerState[] = [];
    for (const [id, p] of this.players.entries()) {
      if (now - p.updatedAt > 30_000) {
        this.players.delete(id);
        this.playerTargets.delete(id);
        continue;
      }
      if (dt > 0) {
        const tgt = this.playerTargets.get(id);
        if (tgt) {
          if (Math.hypot(tgt.x - p.x, tgt.y - p.y) > 280) {
            p.x = tgt.x;
            p.y = tgt.y;
            p.angle = tgt.angle;
          } else {
            p.x += (tgt.x - p.x) * alpha;
            p.y += (tgt.y - p.y) * alpha;
            p.angle = lerpAngle(p.angle, tgt.angle, alpha);
          }
          if (Math.hypot(tgt.raftX - p.raftX, tgt.raftY - p.raftY) > 320) {
            p.raftX = tgt.raftX;
            p.raftY = tgt.raftY;
            p.raftAngle = tgt.raftAngle;
          } else {
            p.raftX += (tgt.raftX - p.raftX) * alpha;
            p.raftY += (tgt.raftY - p.raftY) * alpha;
            p.raftAngle = lerpAngle(p.raftAngle, tgt.raftAngle, alpha);
          }
        }
        if (p.atkT > 0) p.atkT = Math.max(0, p.atkT - dt);
      }
      list.push(p);
    }
    return list;
  }

  getRemotePlayerById(id: string): RemotePlayerState | undefined {
    return this.players.get(id);
  }

  getRoomSeed(): number | null {
    return this.roomSeed;
  }

  getSharedEventsForRender(): SharedWorldEvent[] {
    if (this.mode !== 'room' || this.status !== 'connected') return [];
    const now = Date.now();
    this.sharedEvents = this.sharedEvents.filter((e) => e.expiresAt > now);
    return this.sharedEvents;
  }

  getClaimedIslands(): ClaimedRoomIsland[] {
    if (this.mode !== 'room' || this.status !== 'connected') return [];
    return this.claimedIslands;
  }

  getRoomReputations(): RoomReputationEntry[] {
    if (this.mode !== 'room' || this.status !== 'connected') return [];
    return this.reputations;
  }

  sendPlayerState(snapshot: MultiplayerSnapshotPayload, force = false): void {
    this.localMeta = snapshot;
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    const now = performance.now();
    const rx = Math.round(snapshot.x * 10) / 10;
    const ry = Math.round(snapshot.y * 10) / 10;
    const rAngle = Math.round(snapshot.angle * 1000) / 1000;
    const rRaftX = Math.round(snapshot.raftX * 10) / 10;
    const rRaftY = Math.round(snapshot.raftY * 10) / 10;
    const rRaftAngle = Math.round(snapshot.raftAngle * 1000) / 1000;
    const dx = rx - this.lastSentX;
    const dy = ry - this.lastSentY;
    const rdx = rRaftX - this.lastSentRaftX;
    const rdy = rRaftY - this.lastSentRaftY;
    const stateSig = `${snapshot.onRaft ? 1 : 0}|${snapshot.swimming ? 1 : 0}|${snapshot.piloting ? 1 : 0}|${snapshot.barrierActive ? 1 : 0}|${Math.round(snapshot.hpPct)}|${snapshot.raftLevel}|${snapshot.level}|${snapshot.instanceId || ''}`;
    const movedOrChanged =
      !Number.isFinite(this.lastSentX) ||
      !Number.isFinite(this.lastSentRaftX) ||
      dx * dx + dy * dy > 2.25 ||
      rdx * rdx + rdy * rdy > 2.25 ||
      Math.abs(rAngle - this.lastSentAngle) > 0.045 ||
      Math.abs(rRaftAngle - this.lastSentRaftAngle) > 0.045 ||
      stateSig !== this.lastSentStateSig;

    const minIntervalMs = force ? 24 : movedOrChanged ? 55 : 600;
    const elapsed = now - this.lastStateSentAt;
    if (elapsed < minIntervalMs) {
      // Coalesce rapid state updates instead of bursting or dropping forced state transitions
      if (force || stateSig !== this.lastSentStateSig) {
        this.pendingPlayerSnapshot = snapshot;
        if (this.stateFlushTimer === null) {
          const waitMs = Math.max(12, Math.ceil(minIntervalMs - elapsed));
          this.stateFlushTimer = window.setTimeout(() => {
            this.stateFlushTimer = null;
            const pending = this.pendingPlayerSnapshot;
            this.pendingPlayerSnapshot = null;
            if (pending) this.sendPlayerState(pending, true);
          }, waitMs);
        }
      }
      return;
    }

    if (this.stateFlushTimer !== null) {
      window.clearTimeout(this.stateFlushTimer);
      this.stateFlushTimer = null;
    }
    this.pendingPlayerSnapshot = null;
    this.lastStateSentAt = now;
    this.lastSentX = rx;
    this.lastSentY = ry;
    this.lastSentAngle = rAngle;
    this.lastSentRaftX = rRaftX;
    this.lastSentRaftY = rRaftY;
    this.lastSentRaftAngle = rRaftAngle;
    this.lastSentStateSig = stateSig;

    this.sendRaw({
      type: 'player_state',
      player: {
        ...snapshot,
        x: rx,
        y: ry,
        angle: rAngle,
        raftX: rRaftX,
        raftY: rRaftY,
        raftAngle: rRaftAngle,
        hpPct: Math.round(snapshot.hpPct * 1000) / 1000,
      },
    });
  }

  sendCombatEvent(kind: 'slash' | 'shot' | 'haki', angle: number, x: number, y: number): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    const now = performance.now();
    if (now - this.lastCombatFxAt < 28) return;
    this.lastCombatFxAt = now;
    this.sendRaw({ type: 'combat_fx', kind, angle, x, y });
  }

  sendPvpHit(payload: {
    targetId: string;
    dmg: number;
    kind: 'melee' | 'projectile' | 'aoe' | 'haki';
    angle: number;
    knockback?: number;
  }): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'pvp_hit', ...payload });
  }

  sendPvpDefeated(killerId: string, killerName: string, day: number): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'pvp_defeated', killerId, killerName, day });
  }

  publishRoomNews(payload: {
    article?: RoomNewsArticle;
    articles?: RoomNewsArticle[];
    aiSummary?: string;
    edition?: number;
  }): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'publish_room_news', ...payload });
  }

  createRoomClan(name: string, tag: string, level = 1, perks: string[] = [], day = 1): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'create_room_clan', name, tag, level, perks, day });
  }

  joinRoomClan(clanId: string): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'join_room_clan', clanId });
  }

  leaveRoomClan(): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'leave_room_clan' });
  }

  upgradeRoomClan(clanId: string, level: number, perks: string[]): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'upgrade_room_clan', clanId, level, perks });
  }

  syncRoomClanBots(clanId: string, botMemberIds: string[], botMemberNames: string[]): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({
      type: 'sync_room_clan_bots',
      clanId,
      botMemberIds: botMemberIds.slice(0, 6),
      botMemberNames: botMemberNames.slice(0, 6),
    });
  }

  claimRoomIsland(payload: {
    islandId: string;
    islandName: string;
    chunkKey: string;
    x: number;
    y: number;
    radius: number;
  }): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'claim_room_island', ...payload });
  }

  sendSharedWorldEvent(
    kind: SharedWorldEvent['kind'],
    label: string,
    x: number,
    y: number
  ): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'world_event', kind, label, x, y });
  }

  sendChatMessage(text: string): boolean {
    const clean = text.trim().slice(0, 220);
    if (!clean) return false;
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.sendRaw({ type: 'chat', text: clean });
    return true;
  }

  /**
   * Synchronizes the state of `dropsRef` across players in the same room for ALL room drops
   * (common resources, rare fragments, weapons, devil fruits, and PvP chests).
   */
  syncDropsRefState(drops: FloatingDrop[], onlyImportant = false, force = false): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    const now = performance.now();
    if (!force && now - this.lastDropsSyncSentAt < 280) return;

    const myId = this.localMeta?.id || 'local';
    const filtered = drops
      .filter((d) => {
        if (d.syncId && this.claimedDropIds.get(d.syncId)) return false;
        if (!onlyImportant) return true;
        return (
          d.kind === 'devil_fruit' ||
          d.kind === 'weapon' ||
          d.kind === 'pvp_chest' ||
          d.resourceKey === 'mad_adan' ||
          d.resourceKey === 'cel_frag' ||
          d.resourceKey === 'nuc_frag' ||
          d.resourceKey === 'frag_divino' ||
          d.resourceKey === 'frag_legendario'
        );
      })
      .slice(0, 64)
      .map((d) => {
        const syncId =
          d.syncId ||
          `rdrop_${myId.slice(0, 8)}_${Date.now().toString(36)}_${Math.round(d.x)}_${Math.round(d.y)}`;
        d.syncId = syncId;
        d.ownerId = d.ownerId || myId;
        return {
          ...d,
          syncId,
          ownerId: d.ownerId,
        };
      });

    if (filtered.length === 0) return;
    this.lastDropsSyncSentAt = now;
    for (const d of filtered) {
      if (d.syncId) this.roomDrops.set(d.syncId, d);
    }
    this.sendRaw({ type: 'sync_room_drops', drops: filtered });
  }

  spawnRoomDrop(drop: FloatingDrop): void {
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    if (drop.syncId && this.claimedDropIds.get(drop.syncId)) {
      return;
    }
    const myId = this.localMeta?.id || 'local';
    const syncId =
      drop.syncId ||
      `rdrop_${myId.slice(0, 8)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    drop.syncId = syncId;
    drop.ownerId = drop.ownerId || myId;
    this.roomDrops.set(syncId, { ...drop });
    this.sendRaw({ type: 'spawn_room_drop', drop });
  }

  claimRoomDrop(syncId: string): void {
    if (!syncId) return;
    this.roomDrops.delete(syncId);
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'collect_room_drop', syncId });
  }

  isDropClaimed(syncId?: string): boolean {
    if (!syncId) return false;
    return Boolean(this.claimedDropIds.get(syncId));
  }

  syncWorldEntityDelta(delta: RoomWorldEntityDelta): void {
    this.worldEntityDeltas.set(delta.id, delta);
    if (this.mode !== 'room' || this.status !== 'connected' || this.ws?.readyState !== WebSocket.OPEN) {
      return;
    }
    this.sendRaw({ type: 'world_entity_delta', delta });
  }

  getRoomDrops(): FloatingDrop[] {
    return Array.from(this.roomDrops.values());
  }

  getWorldEntityDeltas(): RoomWorldEntityDelta[] {
    return Array.from(this.worldEntityDeltas.values());
  }

  getWorldEntityDelta(id: string): RoomWorldEntityDelta | undefined {
    return this.worldEntityDeltas.get(id);
  }

  getLocalPlayerId(): string | null {
    return this.localMeta?.id || null;
  }

  isConnectedToRoom(): boolean {
    return (
      this.mode === 'room' &&
      this.status === 'connected' &&
      this.ws?.readyState === WebSocket.OPEN
    );
  }

  sendVoiceState(micOn: boolean, speaking = false): void {
    if (!this.isConnectedToRoom()) return;
    this.sendRaw({ type: 'voice_state', micOn: Boolean(micOn), speaking: Boolean(micOn && speaking) });
  }

  sendVoiceSignal(
    targetId: string,
    signalType: VoiceSignalType,
    payload: Record<string, unknown>
  ): void {
    if (!targetId || !this.isConnectedToRoom()) return;
    this.sendRaw({ type: 'voice_signal', targetId, signalType, payload });
  }

  sendVoiceAudio(
    targetIds: string[],
    payload: { data: string; sampleRate: number; seq: number; rms: number }
  ): void {
    if (!this.isConnectedToRoom() || !Array.isArray(targetIds) || targetIds.length === 0) return;
    const cleanTargets = Array.from(
      new Set(
        targetIds
          .filter((id) => typeof id === 'string' && id.length >= 3 && id !== this.localMeta?.id)
      )
    ).slice(0, 5);
    if (cleanTargets.length === 0 || !payload?.data) return;
    this.sendRaw({
      type: 'voice_audio',
      targetIds: cleanTargets,
      data: payload.data,
      sampleRate: payload.sampleRate,
      seq: payload.seq,
      rms: payload.rms,
    });
  }

  getRoomWorldClock(): RoomWorldClockPayload | null {
    return this.worldClock;
  }

  private computeLowestOnlineLeaderId(): string | null {
    const localId = this.localMeta?.id;
    if (!localId) return null;
    if (!this.isConnectedToRoom()) return localId;
    let leader = localId;
    for (const id of this.players.keys()) {
      if (id < leader) leader = id;
    }
    return leader;
  }

  syncRoomEnemies(enemies: RoomEnemySyncRecord[]): void {
    if (!this.isConnectedToRoom() || enemies.length === 0) return;
    this.sendRaw({ type: 'sync_room_enemies', enemies: enemies.slice(0, 24) });
  }

  sendRoomEnemyHit(
    syncId: string,
    dmg: number,
    x: number,
    y: number,
    seed?: RoomEnemySyncRecord
  ): void {
    if (!syncId || !this.isConnectedToRoom()) return;
    this.sendRaw({
      type: 'room_enemy_hit',
      syncId,
      dmg: Math.max(1, Math.round(dmg)),
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      ...(seed ? { seed } : {}),
    });
  }

  sendRoomEnemyPositions(updates: RoomEnemyPosUpdate[]): void {
    if (!this.isConnectedToRoom() || updates.length === 0) return;
    const compact = updates.slice(0, 24).map((u) => ({
      syncId: u.syncId,
      x: u.x,
      y: u.y,
      vx: u.vx,
      vy: u.vy,
      provoked: u.provoked,
      alerted: u.alerted,
      ...(u.targetPlayerId ? { targetPlayerId: u.targetPlayerId } : {}),
    }));
    this.sendRaw({ type: 'room_enemies_pos', enemies: compact });
  }

  syncRoomAnimals(animals: RoomAnimalSyncRecord[]): void {
    if (!this.isConnectedToRoom() || animals.length === 0) return;
    this.sendRaw({ type: 'sync_room_animals', animals: animals.slice(0, 28) });
  }

  sendRoomAnimalHit(
    syncId: string,
    dmg: number,
    x: number,
    y: number,
    seed?: RoomAnimalSyncRecord
  ): void {
    if (!syncId || !this.isConnectedToRoom()) return;
    this.sendRaw({
      type: 'room_animal_hit',
      syncId,
      dmg: Math.max(1, Math.round(dmg)),
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      seed,
    });
  }

  sendRoomAnimalCapture(syncId: string, seed?: RoomAnimalSyncRecord): void {
    if (!syncId || !this.isConnectedToRoom()) return;
    this.sendRaw({ type: 'room_animal_capture', syncId, seed });
  }

  sendRoomAnimalPositions(updates: RoomAnimalPosUpdate[]): void {
    if (!this.isConnectedToRoom() || updates.length === 0) return;
    const compact = updates.slice(0, 24).map((u) => ({
      syncId: u.syncId,
      x: u.x,
      y: u.y,
      vx: u.vx,
      vy: u.vy,
    }));
    this.sendRaw({ type: 'room_animals_pos', animals: compact });
  }

  getRoomBotLeaderId(): string | null {
    if (!this.isConnectedToRoom()) return this.localMeta?.id || null;
    return this.serverBotLeaderId || this.computeLowestOnlineLeaderId();
  }

  isRoomBotLeader(): boolean {
    const localId = this.localMeta?.id;
    if (!localId) return true;
    if (!this.isConnectedToRoom()) return true;
    return this.getRoomBotLeaderId() === localId;
  }

  syncRoomBots(bots: RoomBotSyncRecord[], authoritative = false): void {
    if (!this.isConnectedToRoom() || bots.length === 0) return;
    this.sendRaw({
      type: 'sync_room_bots',
      bots: bots.slice(0, 16),
      authoritative,
    });
  }

  sendRoomBotHit(hit: RoomBotHitPayload): void {
    if (!hit.botId || !this.isConnectedToRoom()) return;
    this.sendRaw({
      type: 'room_bot_hit',
      ...hit,
      dmg: Math.max(1, Math.round(hit.dmg)),
    });
  }

  getRoomAgentCompany(): RoomAgentCompanyState | null {
    return this.agentCompany;
  }

  shareAgentCacheEntries(entries: RoomAgentCacheEntry[]): void {
    if (!this.isConnectedToRoom() || entries.length === 0) return;
    const batch: RoomAgentCacheEntry[] = [];
    for (const entry of entries) {
      if (!entry || !entry.key) continue;
      try {
        const serialized = JSON.stringify(entry.payload);
        if (!serialized || serialized.length > 11_500) continue;
      } catch {
        continue;
      }
      batch.push(entry);
      if (batch.length >= 6) break;
    }
    if (batch.length === 0) return;
    this.sendRaw({
      type: 'room_agent_cache_share',
      entries: batch,
    });
  }

  private scheduleCoalesceFlush(): void {
    if (this.coalesceFlushTimer !== null) return;
    this.coalesceFlushTimer = window.setTimeout(() => {
      this.coalesceFlushTimer = null;
      if (
        this.destroyed ||
        this.intentionalClose ||
        !this.ws ||
        this.ws.readyState !== WebSocket.OPEN ||
        this.pendingCoalescedPayloads.size === 0
      ) {
        return;
      }
      const entries = Array.from(this.pendingCoalescedPayloads.entries());
      this.pendingCoalescedPayloads.clear();
      for (const [, payload] of entries) {
        this.sendRaw(payload);
      }
    }, 65);
  }

  private sendRaw(payload: Record<string, unknown>): void {
    safeSubsystemRun(undefined, () => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const type = typeof payload.type === 'string' ? payload.type : '';
      if (CLIENT_CONTROL_TYPES.has(type)) {
        this.ws.send(JSON.stringify(payload));
        return;
      }

      const now = Date.now();
      if (now - this.outTrafficWinStart >= CLIENT_OUT_TRAFFIC_WINDOW_MS) {
        this.outTrafficWinStart = now;
        this.outTrafficCount = 0;
      }

      const overBudget = this.outTrafficCount >= CLIENT_OUT_SOFT_LIMIT;
      const backpressured = this.ws.bufferedAmount > CLIENT_WS_BACKPRESSURE_BYTES;
      if ((overBudget || backpressured) && CLIENT_COALESCE_STREAM_TYPES.has(type)) {
        this.pendingCoalescedPayloads.set(type, payload);
        this.scheduleCoalesceFlush();
        return;
      }

      this.outTrafficCount += 1;
      this.ws.send(JSON.stringify(payload));
    });
  }
}

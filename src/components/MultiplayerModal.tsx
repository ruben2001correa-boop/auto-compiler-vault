import {
  Copy,
  Globe,
  Lock,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  User,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  fetchAvailableRooms,
  type RoomSummary,
  type RoomUiSnapshot,
} from '../game/multiplayer';
import type { ProximityVoiceSnapshot } from '../game/proximityVoice';

interface MultiplayerModalProps {
  open: boolean;
  playerName: string;
  roomState: RoomUiSnapshot;
  voiceSnapshot?: ProximityVoiceSnapshot;
  onToggleVoice?: () => void;
  onToggleListenVoice?: () => void;
  onToggleMuteVoicePeer?: (playerId: string) => void;
  onClose: () => void;
  onSwitchToSinglePlayer: () => void;
  onJoinRoom: (roomId: string, opts?: { createName?: string; isPrivate?: boolean; password?: string }) => void;
  onSendChat: (text: string) => boolean;
}

export function MultiplayerModal({
  open,
  playerName,
  roomState,
  voiceSnapshot,
  onToggleVoice,
  onToggleListenVoice,
  onToggleMuteVoicePeer,
  onClose,
  onSwitchToSinglePlayer,
  onJoinRoom,
  onSendChat,
}: MultiplayerModalProps) {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomPassword, setNewRoomPassword] = useState('');
  const [newRoomPrivate, setNewRoomPrivate] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  const loadRooms = useCallback(async () => {
    setLoadingRooms(true);
    setRoomsError(null);
    const res = await fetchAvailableRooms();
    setLoadingRooms(false);
    if (res.ok) {
      setRooms(res.rooms);
    } else {
      setRoomsError(res.error || 'No se pudieron cargar las salas.');
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadRooms();
  }, [open, loadRooms]);

  if (!open) return null;

  const isInRoom = roomState.mode === 'room' && (roomState.status === 'connected' || roomState.status === 'connecting' || roomState.status === 'reconnecting');

  const handleCreateRoom = () => {
    const baseName = newRoomName.trim() || `Flota de ${playerName.slice(0, 14)}`;
    const slug = baseName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 18);
    const code = `${slug || 'sala'}-${Math.random().toString(36).slice(2, 6)}`;
    onJoinRoom(code, {
      createName: baseName,
      isPrivate: newRoomPrivate || Boolean(newRoomPassword.trim()),
      password: newRoomPassword.trim(),
    });
    setNewRoomName('');
    setNewRoomPassword('');
  };

  const handleJoinByCode = () => {
    const clean = joinCode.trim();
    if (!clean) return;
    onJoinRoom(clean, { password: joinPassword.trim() });
    setJoinCode('');
  };

  const handleCopyCode = () => {
    if (!roomState.roomId) return;
    try {
      void navigator.clipboard.writeText(roomState.roomId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const submitChat = () => {
    const clean = chatInput.trim();
    if (!clean) return;
    if (onSendChat(clean)) {
      setChatInput('');
    }
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030b14]/85 backdrop-blur-sm p-3 sm:p-5 safe-p-all"
    >
      <div className="w-full max-w-2xl max-h-[90dvh] rounded-2xl bg-[#071726] border border-[#244c70] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#183854] flex items-center justify-between gap-2 bg-[#0a1f33]">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-cyan-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-100 truncate">
                Modo de Navegación · Un Jugador / Salas Pequeñas
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Juega 100% local sin conexión o únete a una sala privada/pública de hasta 6 capitanes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-[#0d273f] hover:bg-[#163a5c] text-slate-300 cursor-pointer shrink-0"
            aria-label="Cerrar multijugador"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto deck-scroll p-4 space-y-3.5">
          {/* Mode Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onSwitchToSinglePlayer}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                !isInRoom
                  ? 'bg-emerald-500/15 border-emerald-400 text-emerald-100'
                  : 'bg-[#0b1f31] border-[#1c3d5c] text-slate-300 hover:border-sky-400/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                  <User className="w-4 h-4 text-emerald-300" />
                  Un Jugador (Local)
                </span>
                {!isInRoom && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-extrabold">
                    ACTIVO
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-300 mt-1">
                Funciona offline al 100% con guardado local automático y sin latencia.
              </p>
            </button>

            <div
              className={`p-3 rounded-xl border text-left ${
                isInRoom
                  ? 'bg-cyan-500/15 border-cyan-400 text-cyan-100'
                  : 'bg-[#0b1f31] border-[#1c3d5c] text-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                  <Globe className="w-4 h-4 text-cyan-300" />
                  Multijugador por Salas (≤ 6)
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                    roomState.status === 'connected'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : roomState.status === 'reconnecting' || roomState.status === 'connecting'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-slate-700/60 text-slate-300'
                  }`}
                >
                  {roomState.status === 'connected' ? (
                    <>
                      <Wifi className="w-3 h-3" />
                      {roomState.latencyMs ? `${roomState.latencyMs}ms` : 'Conectado'}
                    </>
                  ) : roomState.status === 'reconnecting' ? (
                    'Reconectando...'
                  ) : roomState.status === 'connecting' ? (
                    'Conectando...'
                  ) : (
                    <>
                      <WifiOff className="w-3 h-3" />
                      Desconectado
                    </>
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-1">
                Cada sala guarda tu progreso aparte desde cero. Sincroniza PvP, periódico, clanes y protección por niebla al desconectar.
              </p>
            </div>
          </div>

          {roomState.lastError && (
            <div className="rounded-lg bg-amber-500/15 border border-amber-400/50 px-3 py-2 text-xs text-amber-200 font-semibold">
              {roomState.lastError}
            </div>
          )}

          {isInRoom ? (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#0a1e30] border border-cyan-500/45 p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-cyan-200">
                    Sala activa: {roomState.roomName || roomState.roomId}
                  </div>
                  <div className="text-[11px] font-mono-num text-slate-300">
                    Código: <b className="text-amber-300">{roomState.roomId}</b> · Capitanes:{' '}
                    <b>{roomState.players.length + 1}/6</b>
                    {roomState.latencyMs ? ` · Ping ${roomState.latencyMs}ms` : ''}
                  </div>
                  <div className="text-[10px] text-emerald-300/90 mt-0.5">
                    💾 Progreso guardado de forma independiente para esta sala (no pisa Un Jugador ni otras salas).
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#13324d] hover:bg-[#1b466b] text-sky-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedId ? 'Copiado' : 'Código'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSwitchToSinglePlayer}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-600/85 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Salir a Un Jugador
                  </button>
                </div>
              </div>

              {(roomState.clans.length > 0 || roomState.claimedIslands.some((c) => !c.online)) && (
                <div className="rounded-xl bg-[#0a1b2b] border border-[#1a3a57] px-3 py-2 text-[11px] text-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    🏴‍☠️ Clanes en sala: <b>{roomState.clans.length}</b> · 🌫️ Reinos en Niebla:{' '}
                    <b>{roomState.claimedIslands.filter((c) => !c.online).length}</b>
                  </span>
                  <span className="text-rose-300 font-semibold">⚔️ PvP activo entre rivales (no aliados)</span>
                </div>
              )}

              {/* Proximity Voice Bar inside active room */}
              {(onToggleVoice || onToggleListenVoice) && (
                <div className="rounded-xl bg-[#091c2e] border border-cyan-500/40 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold text-cyan-200 flex items-center gap-1.5">
                      {voiceSnapshot?.micOn ? (
                        <Mic className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      ) : (
                        <MicOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span>
                        Voz por Proximidad ·{' '}
                        {voiceSnapshot?.localContext === 'naval'
                          ? '⚓ Batalla Naval / Mar (1350px)'
                          : '🏝️ Isla / Puerto (460px)'}{' '}
                        <span
                          className={`text-[10px] font-normal ${
                            (voiceSnapshot?.wsFallbackCount || 0) > 0
                              ? 'text-cyan-300 font-semibold'
                              : voiceSnapshot?.turnAuthFailed
                                ? 'text-rose-300 font-semibold'
                                : voiceSnapshot?.turnConfigured
                                  ? 'text-emerald-300/90'
                                  : 'text-amber-300/90'
                          }`}
                        >
                          ({(voiceSnapshot?.wsFallbackCount || 0) > 0
                            ? 'Híbrido · Respaldo WS activo'
                            : voiceSnapshot?.turnAuthFailed
                              ? 'TURN auth error'
                              : voiceSnapshot?.turnConfigured
                                ? 'STUN+TURN activo'
                                : 'Solo STUN · respaldo WS listo'})
                        </span>
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-300 mt-0.5">
                      {voiceSnapshot?.statusMessage ||
                        (() => {
                          const peersList = Object.values(voiceSnapshot?.peerStates || {});
                          const wsPeer = peersList.find(
                            (p) =>
                              p.transportMode === 'ws_fallback' &&
                              p.inRange &&
                              !p.mutedByUser
                          );
                          const natPeer = peersList.find((p) => p.audioState === 'blocked_nat');
                          const hasConnecting = peersList.some(
                            (p) =>
                              p.inRange &&
                              !p.mutedByUser &&
                              !p.connected &&
                              p.transportMode !== 'ws_fallback' &&
                              (p.micOn || voiceSnapshot?.micOn)
                          );
                          if (voiceSnapshot?.listenOthersEnabled === false) {
                            return 'Escucha de voces desactivada (el audio del juego sigue activo). Tu micrófono es independiente.';
                          }
                          if (wsPeer) {
                            return 'Respaldo de voz por sala (WebSocket) activo por red/NAT; si WebRTC P2P conecta, volverá a P2P automáticamente.';
                          }
                          if (natPeer) {
                            if (natPeer.natFailureReason === 'turn_auth_failed') {
                              return 'Credenciales TURN rechazadas (401/403). Activando respaldo de voz por sala (WebSocket)...';
                            }
                            if (natPeer.natFailureReason === 'turn_unreachable') {
                              return 'Relay TURN sin respuesta. Activando respaldo de voz por sala (WebSocket)...';
                            }
                            if (natPeer.natFailureReason === 'no_turn') {
                              return 'Sin ruta P2P en red restrictiva: respaldo de voz por sala (WebSocket) listo.';
                            }
                            return 'Sin ruta P2P/TURN con un capitán cercano. Reintentando enlace...';
                          }
                          if (hasConnecting) {
                            return 'Conectando enlace P2P de voz (si tarda, cambiará automáticamente a respaldo WebSocket)...';
                          }
                          return voiceSnapshot?.micOn
                            ? 'Micrófono encendido: tu volumen se atenúa suavemente según la distancia real.'
                            : 'Micrófono apagado: escuchas a capitanes cercanos o puedes silenciar voces sin mutear el juego.';
                        })()}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {onToggleListenVoice && (
                      <button
                        type="button"
                        onClick={onToggleListenVoice}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer border ${
                          voiceSnapshot?.listenOthersEnabled !== false
                            ? 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                            : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400 text-rose-200'
                        }`}
                        title="Activar o silenciar las voces de otros jugadores sin mutear los efectos del juego"
                      >
                        {voiceSnapshot?.listenOthersEnabled !== false ? (
                          <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
                        ) : (
                          <VolumeX className="w-3.5 h-3.5 text-rose-300" />
                        )}
                        <span>
                          {voiceSnapshot?.listenOthersEnabled !== false ? 'Escuchar ON' : 'Escuchar OFF'}
                        </span>
                      </button>
                    )}
                    {onToggleVoice && (
                      <button
                        type="button"
                        onClick={onToggleVoice}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer border ${
                          voiceSnapshot?.micOn
                            ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400 text-emerald-200'
                            : voiceSnapshot?.micStatus === 'permission_denied' ||
                                voiceSnapshot?.micStatus === 'unavailable'
                              ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400 text-rose-200'
                              : 'bg-[#13324d] hover:bg-[#1b466b] border-cyan-400/50 text-cyan-100'
                        }`}
                      >
                        {voiceSnapshot?.micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                        <span>
                          {voiceSnapshot?.micOn
                            ? 'Apagar Mic'
                            : voiceSnapshot?.micStatus === 'permission_denied'
                              ? 'Reintentar Mic'
                              : 'Encender Mic'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Players in room */}
              <div className="rounded-xl bg-[#0a1b2b] border border-[#1a3a57] p-3 space-y-2">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Capitanes en la Sala ({roomState.players.length + 1}/6)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <div className="rounded-lg px-2.5 py-1.5 bg-emerald-500/10 border border-emerald-400/40 text-xs flex items-center justify-between">
                    <span className="font-bold text-emerald-200 truncate">{playerName} (Tú)</span>
                    <span className="text-[10px] font-mono-num text-emerald-300">
                      {voiceSnapshot?.micOn ? '🎙️ Mic ON' : 'Local'}
                    </span>
                  </div>
                  {roomState.players.map((rp) => {
                    const vp = voiceSnapshot?.peerStates[rp.id];
                    const muted = Boolean(vp?.mutedByUser);
                    const natFailLabel =
                      vp?.natFailureReason === 'turn_auth_failed'
                        ? 'Error credenciales TURN'
                        : vp?.natFailureReason === 'turn_unreachable'
                          ? 'TURN sin respuesta'
                          : vp?.natFailureReason === 'no_turn'
                            ? 'Sin TURN (red/NAT)'
                            : 'Sin ruta P2P (red/NAT)';
                    const voiceLabel = muted
                      ? 'Silenciado'
                      : vp?.audioState === 'blocked_autoplay'
                        ? 'Toca pantalla'
                        : vp?.transportMode === 'ws_fallback'
                          ? vp.speaking
                            ? 'Hablando (WS)'
                            : vp.inRange
                              ? `Voz WS (${Math.round((vp.gain || 0) * 100)}%)`
                              : 'Lejos'
                          : vp?.audioState === 'blocked_nat'
                            ? natFailLabel
                            : vp?.speaking
                              ? 'Hablando (P2P)'
                              : vp?.inRange
                                ? !vp.connected && (vp.micOn || voiceSnapshot?.micOn)
                                  ? 'Conectando...'
                                  : vp.connected && vp.micOn && !vp.hasRemoteTrack
                                    ? 'Conectando audio...'
                                    : vp.connected
                                      ? `${Math.round((vp.gain || 0) * 100)}%`
                                      : 'En espera'
                                : 'Lejos';
                    const diagP2p = vp
                      ? vp.connectionState === 'none'
                        ? 'sin P2P'
                        : `${vp.connectionState}/${vp.iceConnectionState}`
                      : 'sin datos';
                    const diagAudio = !vp
                      ? ''
                      : vp.audioState === 'blocked_autoplay'
                        ? 'bloqueado autoplay'
                        : vp.audioState === 'playing' && vp.transportMode === 'ws_fallback'
                          ? 'audio vía sala (WS)'
                          : vp.audioState === 'playing' && vp.connected && vp.hasRemoteTrack
                            ? 'reproduciendo P2P'
                            : vp.audioState === 'blocked_nat'
                              ? natFailLabel.toLowerCase()
                              : vp.audioState === 'muted'
                                ? 'en silencio'
                                : 'sin audio';
                    const diagAudioTone =
                      vp?.audioState === 'playing' && vp.transportMode === 'ws_fallback'
                        ? 'text-cyan-300 font-semibold'
                        : vp?.audioState === 'playing' && vp.connected && vp.hasRemoteTrack
                          ? 'text-emerald-300'
                          : vp?.audioState === 'blocked_nat'
                            ? 'text-rose-300 font-semibold'
                            : vp?.audioState === 'blocked_autoplay'
                              ? 'text-amber-300 font-semibold'
                              : 'text-slate-400';
                    return (
                      <div
                        key={rp.id}
                        className="rounded-lg px-2.5 py-1.5 bg-[#0f263b] border border-[#244a6d] text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-100 truncate">
                            {rp.clanTag ? `[${rp.clanTag}] ` : ''}
                            {rp.name}
                          </div>
                          <div className="text-[10px] font-mono-num text-sky-300 truncate">
                            Nv.{rp.level} · {rp.shipClass} ·{' '}
                            <span
                              className={
                                vp?.speaking
                                  ? 'text-emerald-300 font-bold'
                                  : vp?.transportMode === 'ws_fallback' && vp.inRange && !muted
                                    ? 'text-cyan-300 font-semibold'
                                    : 'text-slate-400'
                              }
                            >
                              {voiceLabel}
                            </span>
                          </div>
                          {vp && (
                            <div className="text-[9.5px] font-mono-num text-slate-400 truncate mt-0.5">
                              Ruta:{' '}
                              <span
                                className={
                                  vp.transportMode === 'ws_fallback'
                                    ? 'text-cyan-300'
                                    : vp.connected
                                      ? 'text-emerald-300'
                                      : 'text-slate-300'
                                }
                              >
                                {vp.transportMode === 'ws_fallback'
                                  ? `WS (${diagP2p})`
                                  : diagP2p}
                              </span>
                              {' · '}Pista: <span className={vp.hasRemoteTrack ? 'text-emerald-300' : 'text-slate-400'}>{vp.hasRemoteTrack ? 'sí' : 'no'}</span>
                              {' · '}<span className={diagAudioTone}>{diagAudio}</span>
                            </div>
                          )}
                        </div>
                        {onToggleMuteVoicePeer && (
                          <button
                            type="button"
                            onClick={() => onToggleMuteVoicePeer(rp.id)}
                            className={`min-h-[28px] px-2 py-1 rounded border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                              muted
                                ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                                : 'bg-[#122e47] hover:bg-[#194063] border-[#2b587f] text-slate-200'
                            }`}
                            title={muted ? `Escuchar a ${rp.name}` : `Silenciar a ${rp.name}`}
                          >
                            {muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                            <span>{muted ? 'Mute' : 'Voz'}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Room Chat */}
              <div className="rounded-xl bg-[#091826] border border-[#1a3a57] p-3 space-y-2">
                <div className="text-xs font-bold text-cyan-300">Chat de Sala</div>
                <div className="h-36 overflow-y-auto deck-scroll space-y-1 bg-[#05101a] rounded-lg p-2 border border-[#132c44]">
                  {roomState.messages.length === 0 ? (
                    <div className="text-[11px] text-slate-400">
                      Envía un mensaje para coordinar rutas, jefes o enfrentamientos en el mar.
                    </div>
                  ) : (
                    roomState.messages.map((m) => (
                      <div key={m.id} className="text-[11px] leading-snug">
                        {m.system ? (
                          <span className="text-amber-300/90 italic">• {m.text}</span>
                        ) : (
                          <span>
                            <b className="text-cyan-300">{m.senderName}:</b>{' '}
                            <span className="text-slate-100">{m.text}</span>
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={chatInput}
                    maxLength={200}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        submitChat();
                      }
                    }}
                    placeholder="Escribe a tu sala..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#05111c] border border-[#244a6d] text-xs text-slate-100 outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    disabled={!chatInput.trim() || roomState.status !== 'connected'}
                    onClick={submitChat}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Enviar</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Public Rooms List */}
              <div className="rounded-xl bg-[#0a1b2b] border border-[#1a3a57] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-300">Salas Activas Disponibles</span>
                  <button
                    type="button"
                    onClick={() => void loadRooms()}
                    className="px-2 py-1 rounded bg-[#122e47] hover:bg-[#194063] text-sky-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingRooms ? 'animate-spin' : ''}`} />
                    <span>Actualizar</span>
                  </button>
                </div>

                {roomsError ? (
                  <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-400/40 rounded-lg p-2">
                    {roomsError} Puedes seguir jugando normalmente en <b>Un Jugador (Local)</b>.
                  </div>
                ) : rooms.length === 0 ? (
                  <div className="text-[11px] text-slate-400">
                    {loadingRooms ? 'Buscando salas...' : 'No hay salas listadas todavía.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {rooms.map((rm) => {
                      const full = rm.playerCount >= rm.maxPlayers;
                      return (
                        <div
                          key={rm.id}
                          className="rounded-lg p-2.5 bg-[#071522] border border-[#1d3f5e] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-100 truncate flex items-center gap-1">
                              {rm.isPrivate && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                              <span className="truncate">{rm.name}</span>
                            </div>
                            <div className="text-[10px] font-mono-num text-slate-400">
                              {rm.id} · {rm.playerCount}/{rm.maxPlayers} jugadores
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={full}
                            onClick={() => onJoinRoom(rm.id, { password: joinPassword.trim() })}
                            className="px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-[11px] font-extrabold cursor-pointer shrink-0"
                          >
                            {full ? 'Llena' : 'Unirse'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Join by code & Create room */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#0a1b2b] border border-[#1a3a57] p-3 space-y-2">
                  <div className="text-xs font-bold text-cyan-300">Unirse por Código</div>
                  <input
                    type="text"
                    value={joinCode}
                    maxLength={32}
                    onChange={(e) => setJoinCode(e.target.value)}
                    placeholder="Ej: mar-este-1"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#05111c] border border-[#244a6d] text-xs text-slate-100 outline-none focus:border-cyan-400"
                  />
                  <input
                    type="password"
                    value={joinPassword}
                    maxLength={32}
                    onChange={(e) => setJoinPassword(e.target.value)}
                    placeholder="Clave (si es privada)"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#05111c] border border-[#244a6d] text-xs text-slate-100 outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    disabled={!joinCode.trim()}
                    onClick={handleJoinByCode}
                    className="w-full min-h-[36px] rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    Entrar a Sala
                  </button>
                </div>

                <div className="rounded-xl bg-[#0a1b2b] border border-[#1a3a57] p-3 space-y-2">
                  <div className="text-xs font-bold text-amber-300 inline-flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" />
                    <span>Crear Sala Pequeña (≤ 6)</span>
                  </div>
                  <input
                    type="text"
                    value={newRoomName}
                    maxLength={28}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="Nombre de tu sala"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#05111c] border border-[#244a6d] text-xs text-slate-100 outline-none focus:border-amber-400"
                  />
                  <input
                    type="password"
                    value={newRoomPassword}
                    maxLength={32}
                    onChange={(e) => setNewRoomPassword(e.target.value)}
                    placeholder="Clave opcional (privada)"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#05111c] border border-[#244a6d] text-xs text-slate-100 outline-none focus:border-amber-400"
                  />
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newRoomPrivate}
                      onChange={(e) => setNewRoomPrivate(e.target.checked)}
                    />
                    <span>Ocultar en lista pública (solo código)</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleCreateRoom}
                    className="w-full min-h-[36px] rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    Crear y Navegar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

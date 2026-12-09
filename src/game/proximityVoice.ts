import type { RemotePlayerState, VoiceSignalType } from './multiplayer';
import { safeSubsystemRun } from './runtimeCache';

export type VoiceMicStatus =
  | 'off'
  | 'requesting'
  | 'active'
  | 'permission_denied'
  | 'unavailable';

export type VoiceContextKind = 'land' | 'coastal' | 'naval';

export interface VoiceRangeSpec {
  innerRadius: number;
  maxRadius: number;
  label: string;
}

export const PROXIMITY_VOICE_RANGES: Record<VoiceContextKind, VoiceRangeSpec> = {
  land: {
    innerRadius: 110,
    maxRadius: 460,
    label: 'Isla / Puerto',
  },
  coastal: {
    innerRadius: 160,
    maxRadius: 780,
    label: 'Costa / Muelle',
  },
  naval: {
    innerRadius: 260,
    maxRadius: 1350,
    label: 'Batalla Naval / Mar',
  },
};

export const MAX_ACTIVE_VOICE_PEERS = 5;
const TETHER_MULTIPLIER = 1.45;
const TETHER_GRACE_MS = 6500;
const VOICE_TICK_MS = 110;
export const VAD_SPEAK_THRESHOLD = 0.022;
export const VAD_CONTINUE_THRESHOLD = 0.015;
export const VAD_HOLD_MS = 380;
export const MIC_FILTER_CONFIG = {
  highpassFreqHz: 95,
  highpassQ: 0.707,
  lowpassFreqHz: 5000,
  lowpassQ: 0.707,
  compressorThresholdDb: -24,
  compressorKneeDb: 18,
  compressorRatio: 2.5,
  compressorAttackSec: 0.012,
  compressorReleaseSec: 0.18,
} as const;

export function isVadSpeechActive(rms: number, currentlySpeaking: boolean): boolean {
  if (!Number.isFinite(rms) || rms <= 0) return false;
  return rms >= (currentlySpeaking ? VAD_CONTINUE_THRESHOLD : VAD_SPEAK_THRESHOLD);
}

export async function requestMicrophoneWithFallback(
  mediaDevices: Pick<MediaDevices, 'getUserMedia'>
): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = [
    {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
      video: false,
    },
    {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    },
    { audio: true, video: false },
  ];

  let lastError: unknown = null;
  for (let i = 0; i < attempts.length; i += 1) {
    try {
      return await mediaDevices.getUserMedia(attempts[i]);
    } catch (err) {
      lastError = err;
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name || '')
          : '';
      const nonRecoverable =
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError' ||
        errName === 'NotFoundError' ||
        errName === 'DevicesNotFoundError' ||
        errName === 'NotReadableError' ||
        errName === 'TrackStartError';
      if (nonRecoverable || i === attempts.length - 1) {
        throw err;
      }
    }
  }
  throw lastError;
}

const CONNECT_ICE_RESTART_MS = 4000;
const CONNECT_TIMEOUT_MS = 9000;
export const WS_AUDIO_SAMPLE_RATE = 10000;
export const WS_AUDIO_FRAME_SAMPLES = 800;
export const WS_FALLBACK_CONNECT_WAIT_MS = 4000;
export const WS_FALLBACK_NO_TURN_WAIT_MS = 3000;
const WS_AUDIO_RECENT_RX_MS = 2500;
const P2P_RECOVERY_RETRY_MS = 12000;
const MUTED_PEERS_STORAGE_KEY = 'mareamutante_muted_voice_peers_v1';
const LISTEN_VOICE_STORAGE_KEY = 'mareamutante_listen_voice_v1';

const MULAW_BIAS = 0x84;
const MULAW_CLIP = 32635;

export function linearToMulaw(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0));
  let pcm = Math.round(clamped * 32767);
  let sign = 0;
  if (pcm < 0) {
    sign = 0x80;
    pcm = -pcm;
  }
  if (pcm > MULAW_CLIP) pcm = MULAW_CLIP;
  pcm += MULAW_BIAS;

  let exponent = 7;
  for (let expMask = 0x4000; (pcm & expMask) === 0 && exponent > 0; exponent -= 1) {
    expMask >>= 1;
  }
  const mantissa = (pcm >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

export function mulawToLinear(uVal: number): number {
  const u = (~uVal) & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + MULAW_BIAS) << exponent;
  sample -= MULAW_BIAS;
  return (sign !== 0 ? -sample : sample) / 32768;
}

export function resampleLinearMono(
  input: Float32Array,
  srcRate: number,
  dstRate: number
): Float32Array {
  if (input.length === 0) return new Float32Array(0);
  const safeSrc = Number.isFinite(srcRate) && srcRate > 0 ? srcRate : dstRate;
  const safeDst = Number.isFinite(dstRate) && dstRate > 0 ? dstRate : safeSrc;
  if (Math.abs(safeSrc - safeDst) < 1) {
    return new Float32Array(input);
  }
  const ratio = safeSrc / safeDst;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(input.length - 1, idx + 1)] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }
  const Buf = (globalThis as unknown as { Buffer?: { from(b: Uint8Array): { toString(enc: string): string } } }).Buffer;
  return Buf ? Buf.from(bytes).toString('base64') : '';
}

function base64ToUint8(base64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  const Buf = (globalThis as unknown as { Buffer?: { from(s: string, enc: string): Uint8Array } }).Buffer;
  return Buf ? new Uint8Array(Buf.from(base64, 'base64')) : new Uint8Array(0);
}

export function encodeMulawBase64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    bytes[i] = linearToMulaw(samples[i]);
  }
  return uint8ToBase64(bytes);
}

export function decodeMulawBase64(base64: string): Float32Array {
  if (!base64) return new Float32Array(0);
  try {
    const bytes = base64ToUint8(base64);
    const out = new Float32Array(bytes.length);
    for (let i = 0; i < bytes.length; i += 1) {
      out[i] = mulawToLinear(bytes[i]);
    }
    return out;
  } catch {
    return new Float32Array(0);
  }
}

function readVoiceEnv(envOverride?: Record<string, string | undefined>): Record<string, string | undefined> {
  if (envOverride) return envOverride;
  try {
    return ((import.meta as unknown as { env?: Record<string, string | undefined> }).env || {}) as Record<
      string,
      string | undefined
    >;
  } catch {
    return {};
  }
}

export function getVoiceIceServers(envOverride?: Record<string, string | undefined>): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
  ];
  const env = readVoiceEnv(envOverride);
  const rawTurnUrls = typeof env.VITE_TURN_URLS === 'string' ? env.VITE_TURN_URLS : '';
  const urls = rawTurnUrls
    .split(/[\s,;]+/)
    .map((u) => u.trim())
    .filter((u) => /^(turns?|stuns?):/i.test(u));
  if (urls.length > 0) {
    const username = typeof env.VITE_TURN_USERNAME === 'string' ? env.VITE_TURN_USERNAME.trim() : '';
    const credential = typeof env.VITE_TURN_CREDENTIAL === 'string' ? env.VITE_TURN_CREDENTIAL.trim() : '';
    servers.push({
      urls: urls.length === 1 ? urls[0] : urls,
      ...(username ? { username } : {}),
      ...(credential ? { credential } : {}),
    });
  }
  return servers;
}

export function hasTurnServerConfigured(envOverride?: Record<string, string | undefined>): boolean {
  return getVoiceIceServers(envOverride).some((srv) => {
    const list = Array.isArray(srv.urls) ? srv.urls : [srv.urls];
    return list.some((u) => /^turns?:/i.test(u));
  });
}

export function hasTurnCredentialsConfigured(envOverride?: Record<string, string | undefined>): boolean {
  return getVoiceIceServers(envOverride).some((srv) => {
    const list = Array.isArray(srv.urls) ? srv.urls : [srv.urls];
    return list.some((u) => /^turns?:/i.test(u)) && Boolean(srv.username && srv.credential);
  });
}

export type VoicePeerAudioState =
  | 'playing'
  | 'muted'
  | 'blocked_autoplay'
  | 'blocked_nat'
  | 'no_audio';

export type VoiceTransportMode = 'none' | 'p2p' | 'ws_fallback';

export type VoiceNatFailureReason =
  | 'none'
  | 'no_turn'
  | 'turn_auth_failed'
  | 'turn_unreachable'
  | 'p2p_blocked';

export interface VoicePeerUiInfo {
  playerId: string;
  micOn: boolean;
  speaking: boolean;
  inRange: boolean;
  gain: number;
  distance: number;
  context: VoiceContextKind;
  mutedByUser: boolean;
  connected: boolean;
  connectionState: RTCPeerConnectionState | 'none';
  iceConnectionState: RTCIceConnectionState | 'none';
  hasRemoteTrack: boolean;
  audioState: VoicePeerAudioState;
  transportMode: VoiceTransportMode;
  natFailureReason: VoiceNatFailureReason;
  playbackReady: boolean;
}

export interface ProximityVoiceSnapshot {
  micStatus: VoiceMicStatus;
  micOn: boolean;
  listenOthersEnabled: boolean;
  localSpeaking: boolean;
  localContext: 'land' | 'naval';
  activeRangePx: number;
  nearbySpeakingCount: number;
  nearbySpeakingNames: string[];
  mutedPeerIds: string[];
  peerStates: Record<string, VoicePeerUiInfo>;
  statusMessage: string | null;
  turnConfigured: boolean;
  turnAuthFailed: boolean;
  wsFallbackCount: number;
}

export interface SpatialVoiceActor {
  x: number;
  y: number;
  onSea: boolean;
}

export interface ProximityVoiceAdapter {
  getLocalPlayerId: () => string | null;
  isRoomConnected: () => boolean;
  getRemotePlayerMeta?: (id: string) => RemotePlayerState | undefined;
  sendVoiceState: (micOn: boolean, speaking: boolean) => void;
  sendVoiceSignal: (
    targetId: string,
    signalType: VoiceSignalType,
    payload: Record<string, unknown>
  ) => void;
  sendVoiceAudio?: (
    targetIds: string[],
    payload: { data: string; sampleRate: number; seq: number; rms: number }
  ) => void;
  onSnapshot: (snapshot: ProximityVoiceSnapshot) => void;
  onNotice?: (message: string) => void;
}

export function resolveVoiceContext(
  localOnSea: boolean,
  remoteOnSea: boolean
): VoiceContextKind {
  if (!localOnSea && !remoteOnSea) return 'land';
  if (localOnSea && remoteOnSea) return 'naval';
  return 'coastal';
}

export function computeProximityGain(
  distancePx: number,
  localOnSea: boolean,
  remoteOnSea: boolean
): { gain: number; inRange: boolean; context: VoiceContextKind; maxRadius: number } {
  const context = resolveVoiceContext(localOnSea, remoteOnSea);
  const spec = PROXIMITY_VOICE_RANGES[context];
  const d = Number.isFinite(distancePx) ? Math.max(0, distancePx) : Infinity;

  if (d <= spec.innerRadius) {
    return { gain: 1, inRange: true, context, maxRadius: spec.maxRadius };
  }
  if (d >= spec.maxRadius) {
    return { gain: 0, inRange: false, context, maxRadius: spec.maxRadius };
  }
  const t = (d - spec.innerRadius) / Math.max(1, spec.maxRadius - spec.innerRadius);
  const gain = Math.max(0, Math.min(1, Math.pow(1 - t, 1.65)));
  return {
    gain: gain > 0.015 ? gain : 0,
    inRange: gain > 0.015,
    context,
    maxRadius: spec.maxRadius,
  };
}

export function computeStereoPan(dx: number, maxRadius: number): number {
  if (!Number.isFinite(dx) || maxRadius <= 0) return 0;
  const raw = dx / Math.max(120, maxRadius * 0.75);
  return Math.max(-0.65, Math.min(0.65, raw));
}

export function createEmptyProximityVoiceSnapshot(): ProximityVoiceSnapshot {
  return {
    micStatus: 'off',
    micOn: false,
    listenOthersEnabled: loadListenOthersFromStorage(),
    localSpeaking: false,
    localContext: 'land',
    activeRangePx: PROXIMITY_VOICE_RANGES.land.maxRadius,
    nearbySpeakingCount: 0,
    nearbySpeakingNames: [],
    mutedPeerIds: [],
    peerStates: {},
    statusMessage: null,
    turnConfigured: hasTurnServerConfigured(),
    turnAuthFailed: false,
    wsFallbackCount: 0,
  };
}

function loadListenOthersFromStorage(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return true;
  try {
    const raw = window.localStorage.getItem(LISTEN_VOICE_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function saveListenOthersToStorage(enabled: boolean): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LISTEN_VOICE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

function loadMutedPeersFromStorage(): Set<string> {
  if (typeof window === 'undefined' || !window.localStorage) return new Set();
  try {
    const raw = window.localStorage.getItem(MUTED_PEERS_STORAGE_KEY);
    if (!raw) return new Set();
    const arr: unknown = JSON.parse(raw);
    if (!Array.isArray(arr)) return new Set();
    return new Set(
      arr.filter((v): v is string => typeof v === 'string' && v.length > 0).slice(0, 64)
    );
  } catch {
    return new Set();
  }
}

function saveMutedPeersToStorage(peers: Set<string>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      MUTED_PEERS_STORAGE_KEY,
      JSON.stringify(Array.from(peers).slice(-64))
    );
  } catch {
    // ignore storage quota errors
  }
}

interface InternalPeerEntry {
  id: string;
  name: string;
  x: number;
  y: number;
  onSea: boolean;
  micOn: boolean;
  micActiveSince: number;
  remoteSpeakingFlag: boolean;
  speaking: boolean;
  speakingHoldUntil: number;
  inRange: boolean;
  gain: number;
  distance: number;
  context: VoiceContextKind;
  outOfTetherSince: number;
  connectingSince: number;
  disconnectedSince: number;
  iceRestarted: boolean;
  retryAfter: number;
  retryCount: number;
  lastPlayAttemptAt: number;
  pc: RTCPeerConnection | null;
  makingOffer: boolean;
  pendingRenegotiate: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingIce: RTCIceCandidateInit[];
  remoteStream: MediaStream | null;
  audioEl: HTMLAudioElement | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  gainNode: GainNode | null;
  pannerNode: StereoPannerNode | null;
  analyserNode: AnalyserNode | null;
  connected: boolean;
  playbackReady: boolean;
  audioPlayBlocked: boolean;
  turnAuthFailed: boolean;
  turnRelayError: boolean;
  wsFallbackActive: boolean;
  wsGainNode: GainNode | null;
  wsPannerNode: StereoPannerNode | null;
  wsNextPlayAt: number;
  wsActiveNodes: Set<AudioBufferSourceNode>;
  wsLastAudioAt: number;
  wsLastSeq: number;
}

export class ProximityVoiceManager {
  private adapter: ProximityVoiceAdapter;
  private audioCtx: AudioContext | null = null;
  private rawLocalStream: MediaStream | null = null;
  private localStream: MediaStream | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localFilterNodes: AudioNode[] = [];
  private localProcessedNode: AudioNode | null = null;
  private localProcessedDest: MediaStreamAudioDestinationNode | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private wsProcessorNode: ScriptProcessorNode | null = null;
  private wsSilentSink: GainNode | null = null;
  private wsCaptureQueue = new Float32Array(WS_AUDIO_FRAME_SAMPLES * 2);
  private wsCaptureQueueLen = 0;
  private wsAudioSeq = 0;
  private wsLastSendAt = 0;
  private vadBuffer = new Uint8Array(64);
  private micStatus: VoiceMicStatus = 'off';
  private listenOthersEnabled = loadListenOthersFromStorage();
  private statusMessage: string | null = null;
  private autoplayBlocked = false;
  private voiceNetworkErrorPeerId: string | null = null;
  private noticedFailurePeers = new Set<string>();
  private localSpeaking = false;
  private localSpeakHoldUntil = 0;
  private lastSentVoiceState: { micOn: boolean; speaking: boolean } | null = null;
  private localActor: SpatialVoiceActor = { x: 0, y: 0, onSea: false };
  private peers = new Map<string, InternalPeerEntry>();
  private mutedPeers = loadMutedPeersFromStorage();
  private tickTimer: number | null = null;
  private lastEmitSignature = '';
  private destroyed = false;
  private appHiddenOrPaused = false;

  private handleBrowserVisibility = (): void => {
    if (this.destroyed || typeof document === 'undefined') return;
    this.handleVisibilityOrPause(document.visibilityState === 'hidden');
  };

  private handlePageHide = (): void => {
    if (this.destroyed) return;
    this.handleVisibilityOrPause(true);
  };

  private retryBlockedPeerPlayback(): void {
    if (this.destroyed || this.appHiddenOrPaused) return;
    let retried = false;
    for (const peer of this.peers.values()) {
      if (!peer.audioEl || !peer.remoteStream) continue;
      if (!peer.audioEl.paused && !peer.audioPlayBlocked) continue;
      const mutedByUser = this.mutedPeers.has(peer.id) || !this.listenOthersEnabled;
      const targetGain = !mutedByUser && peer.inRange ? peer.gain : 0;
      const shouldBeAudible = targetGain > 0.01;
      peer.audioEl.muted = !shouldBeAudible;
      peer.audioEl.volume = shouldBeAudible ? Math.max(0.05, Math.min(1, targetGain)) : 0;
      retried = true;
      void peer.audioEl
        .play()
        .then(() => {
          peer.audioPlayBlocked = false;
          this.autoplayBlocked = false;
          peer.playbackReady = true;
          if (this.statusMessage?.includes('Toca la pantalla')) {
            this.statusMessage = null;
          }
          if (this.adapter.isRoomConnected()) {
            this.stepAudioAndConnections();
          } else {
            this.emitSnapshot(true);
          }
        })
        .catch(() => {
          // Wait for next explicit gesture if still blocked
        });
    }
    if (retried && this.autoplayBlocked && !this.peers.size) {
      this.autoplayBlocked = false;
    }
  }

  private handleUserGestureUnlock = (): void => {
    if (this.destroyed || this.appHiddenOrPaused) return;
    const ctx = this.ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          this.autoplayBlocked = false;
          for (const peer of this.peers.values()) {
            if (peer.wsFallbackActive) {
              peer.audioPlayBlocked = false;
            }
          }
          if (this.statusMessage?.includes('Toca la pantalla')) {
            this.statusMessage = null;
          }
          if (this.adapter.isRoomConnected()) {
            this.stepAudioAndConnections();
          } else {
            this.emitSnapshot(true);
          }
        })
        .catch(() => {
          // ignore until next gesture
        });
    } else if (ctx && ctx.state === 'running') {
      let clearedWsBlock = false;
      for (const peer of this.peers.values()) {
        if (peer.wsFallbackActive && peer.audioPlayBlocked) {
          peer.audioPlayBlocked = false;
          clearedWsBlock = true;
        }
      }
      if (clearedWsBlock) {
        this.autoplayBlocked = false;
        if (this.statusMessage?.includes('Toca la pantalla')) {
          this.statusMessage = null;
        }
        this.emitSnapshot(true);
      }
    }
    this.retryBlockedPeerPlayback();
  };

  constructor(adapter: ProximityVoiceAdapter) {
    this.adapter = adapter;
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleBrowserVisibility);
      window.addEventListener('pagehide', this.handlePageHide);
      window.addEventListener('pointerdown', this.handleUserGestureUnlock, { passive: true });
      window.addEventListener('touchstart', this.handleUserGestureUnlock, { passive: true });
      window.addEventListener('keydown', this.handleUserGestureUnlock, { passive: true });
      window.addEventListener('click', this.handleUserGestureUnlock, { passive: true });
    }
  }

  getSnapshot(): ProximityVoiceSnapshot {
    const nearbySpeakingNames: string[] = [];
    const peerStates: Record<string, VoicePeerUiInfo> = {};
    const turnConfigured = hasTurnServerConfigured();
    const now = Date.now();
    let anyTurnAuthFailed = false;
    let wsFallbackCount = 0;

    for (const [id, peer] of this.peers.entries()) {
      const mutedByUser = this.mutedPeers.has(id) || !this.listenOthersEnabled;
      const hasRemoteTrack = this.hasPeerLiveAudioTrack(peer);
      const wsRecentRx = now - peer.wsLastAudioAt <= WS_AUDIO_RECENT_RX_MS;
      const p2pReady = peer.connected && peer.playbackReady && hasRemoteTrack;
      const transportMode: VoiceTransportMode = peer.connected
        ? 'p2p'
        : peer.wsFallbackActive || wsRecentRx
          ? 'ws_fallback'
          : 'none';

      if (transportMode === 'ws_fallback' && peer.inRange && !mutedByUser) {
        wsFallbackCount += 1;
      }

      const wsPlaybackReady = Boolean(
        transportMode === 'ws_fallback' &&
          !peer.audioPlayBlocked &&
          this.audioCtx &&
          this.audioCtx.state === 'running'
      );
      const effectivePlaybackReady = peer.connected ? peer.playbackReady : wsPlaybackReady;

      const effectiveSpeaking =
        !mutedByUser &&
        peer.inRange &&
        peer.speaking &&
        (p2pReady || (transportMode === 'ws_fallback' && wsRecentRx && !peer.audioPlayBlocked));
      if (effectiveSpeaking) {
        nearbySpeakingNames.push(peer.name);
      }
      const connectionState: RTCPeerConnectionState | 'none' = peer.pc
        ? peer.pc.connectionState
        : 'none';
      const iceConnectionState: RTCIceConnectionState | 'none' = peer.pc
        ? peer.pc.iceConnectionState
        : 'none';

      if (peer.turnAuthFailed) {
        anyTurnAuthFailed = true;
      }

      const natFailed =
        !peer.connected &&
        (peer.turnAuthFailed ||
          (peer.retryCount >= 1 && (peer.micOn || this.micStatus === 'active')) ||
          connectionState === 'failed' ||
          iceConnectionState === 'failed');

      let natFailureReason: VoiceNatFailureReason = 'none';
      if (natFailed) {
        if (peer.turnAuthFailed) {
          natFailureReason = 'turn_auth_failed';
        } else if (peer.turnRelayError) {
          natFailureReason = 'turn_unreachable';
        } else if (!turnConfigured) {
          natFailureReason = 'no_turn';
        } else {
          natFailureReason = 'p2p_blocked';
        }
      }

      let audioState: VoicePeerAudioState = 'no_audio';
      if (peer.audioPlayBlocked) {
        audioState = 'blocked_autoplay';
      } else if (mutedByUser || !peer.inRange || peer.gain <= 0.01) {
        audioState = 'muted';
      } else if (p2pReady) {
        audioState = 'playing';
      } else if (
        transportMode === 'ws_fallback' &&
        (peer.micOn || this.micStatus === 'active' || wsRecentRx)
      ) {
        audioState = 'playing';
      } else if (natFailed) {
        audioState = 'blocked_nat';
      }

      peerStates[id] = {
        playerId: id,
        micOn: peer.micOn,
        speaking: effectiveSpeaking,
        inRange: peer.inRange,
        gain: mutedByUser ? 0 : Number(peer.gain.toFixed(3)),
        distance: Math.round(peer.distance),
        context: peer.context,
        mutedByUser: this.mutedPeers.has(id),
        connected: peer.connected,
        connectionState,
        iceConnectionState,
        hasRemoteTrack,
        audioState,
        transportMode,
        natFailureReason,
        playbackReady: effectivePlaybackReady,
      };
    }

    return {
      micStatus: this.micStatus,
      micOn: this.micStatus === 'active',
      listenOthersEnabled: this.listenOthersEnabled,
      localSpeaking: this.micStatus === 'active' && this.localSpeaking,
      localContext: this.localActor.onSea ? 'naval' : 'land',
      activeRangePx: this.localActor.onSea
        ? PROXIMITY_VOICE_RANGES.naval.maxRadius
        : PROXIMITY_VOICE_RANGES.land.maxRadius,
      nearbySpeakingCount: nearbySpeakingNames.length,
      nearbySpeakingNames,
      mutedPeerIds: Array.from(this.mutedPeers),
      peerStates,
      statusMessage: this.statusMessage,
      turnConfigured,
      turnAuthFailed: anyTurnAuthFailed,
      wsFallbackCount,
    };
  }

  private emitSnapshot(force = false): void {
    const snap = this.getSnapshot();
    const peerSig = Object.values(snap.peerStates)
      .map(
        (p) =>
          `${p.playerId}:${p.micOn ? 1 : 0}${p.speaking ? 1 : 0}${p.inRange ? 1 : 0}${p.mutedByUser ? 1 : 0}${p.connected ? 1 : 0}:${p.connectionState}:${p.iceConnectionState}:${p.hasRemoteTrack ? 1 : 0}:${p.audioState}:${p.transportMode}:${p.natFailureReason}`
      )
      .join('|');
    const sig = `${snap.micStatus}|${snap.listenOthersEnabled ? 1 : 0}|${snap.localSpeaking ? 1 : 0}|${snap.localContext}|${snap.nearbySpeakingCount}|${snap.wsFallbackCount}|${snap.mutedPeerIds.join(',')}|${snap.turnAuthFailed ? 1 : 0}|${snap.statusMessage || ''}|${peerSig}`;
    if (!force && sig === this.lastEmitSignature) return;
    this.lastEmitSignature = sig;
    safeSubsystemRun(undefined, () => {
      this.adapter.onSnapshot(snap);
    });
  }

  private ensureTickLoop(): void {
    if (this.destroyed || typeof window === 'undefined') return;
    if (!this.adapter.isRoomConnected() || this.appHiddenOrPaused) {
      this.stopTickLoop();
      return;
    }
    if (this.tickTimer !== null) return;
    this.tickTimer = window.setInterval(() => {
      this.stepAudioAndConnections();
    }, VOICE_TICK_MS);
  }

  private stopTickLoop(): void {
    if (this.tickTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return null;
    if (!this.audioCtx) {
      try {
        this.audioCtx = new AudioCtxCtor({ latencyHint: 'interactive' });
      } catch {
        try {
          this.audioCtx = new AudioCtxCtor();
        } catch {
          return null;
        }
      }
      if (this.audioCtx) {
        this.audioCtx.onstatechange = () => {
          if (this.destroyed) return;
          if (this.audioCtx?.state === 'running') {
            this.autoplayBlocked = false;
            if (
              this.micStatus === 'active' &&
              this.rawLocalStream &&
              !this.localProcessedDest
            ) {
              const processed = this.setupLocalMicChain(this.rawLocalStream);
              if (processed !== this.localStream) {
                this.localStream = processed;
                this.attachLocalTrackToActivePeers(processed);
              }
              this.syncWsFallbackCapture();
            }
            for (const peer of this.peers.values()) {
              if (peer.remoteStream && !peer.analyserNode) {
                this.setupPeerWebAudioGraph(peer, peer.remoteStream, !peer.audioEl);
              }
            }
            if (this.adapter.isRoomConnected() && !this.appHiddenOrPaused) {
              this.stepAudioAndConnections();
            }
          }
        };
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended' && !this.appHiddenOrPaused) {
      void this.audioCtx
        .resume()
        .then(() => {
          this.autoplayBlocked = false;
          if (!this.destroyed && this.adapter.isRoomConnected()) {
            this.stepAudioAndConnections();
          }
        })
        .catch(() => {
          // ignore autoplay resume rejections until next gesture
        });
    }
    return this.audioCtx;
  }

  async toggleMic(): Promise<{ ok: boolean; micOn: boolean; reason?: string }> {
    if (this.destroyed) return { ok: false, micOn: false, reason: 'destroyed' };

    if (!this.adapter.isRoomConnected()) {
      if (this.micStatus === 'active' || this.micStatus === 'requesting') {
        this.stopLocalMicCapture(false);
      }
      this.statusMessage =
        'Voz por proximidad requiere estar en una Sala Multijugador. En modo Solo el chat y juego siguen activos.';
      this.adapter.onNotice?.(
        '🎙️ La voz por proximidad se activa dentro de una Sala Multijugador (Modo / Salas).'
      );
      this.emitSnapshot(true);
      return { ok: false, micOn: false, reason: 'solo' };
    }

    if (this.micStatus === 'active' || this.micStatus === 'requesting') {
      this.stopLocalMicCapture(true);
      this.statusMessage = null;
      this.retryBlockedPeerPlayback();
      this.emitSnapshot(true);
      return { ok: true, micOn: false };
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof RTCPeerConnection === 'undefined'
    ) {
      this.micStatus = 'unavailable';
      this.statusMessage =
        'Micrófono o WebRTC no disponible en este navegador/contexto. El chat de texto sigue funcionando.';
      this.adapter.onNotice?.(
        '⚠️ Micrófono no disponible en este dispositivo/contexto. El chat de texto sigue 100% activo.'
      );
      this.emitSnapshot(true);
      return { ok: false, micOn: false, reason: 'unavailable' };
    }

    this.ensureAudioContext();
    this.retryBlockedPeerPlayback();
    this.micStatus = 'requesting';
    this.statusMessage = 'Solicitando acceso al micrófono...';
    this.emitSnapshot(true);

    try {
      const rawStream = await requestMicrophoneWithFallback(navigator.mediaDevices);

      if (this.destroyed || this.appHiddenOrPaused || !this.adapter.isRoomConnected()) {
        for (const t of rawStream.getTracks()) t.stop();
        this.micStatus = 'off';
        this.statusMessage = null;
        this.emitSnapshot(true);
        return { ok: false, micOn: false, reason: 'cancelled' };
      }

      const ctx = this.ensureAudioContext();
      if (ctx && ctx.state === 'suspended') {
        await Promise.race([
          ctx.resume().catch(() => {}),
          new Promise<void>((resolve) => {
            globalThis.setTimeout(resolve, 180);
          }),
        ]);
      }

      this.rawLocalStream = rawStream;
      const outboundStream = this.setupLocalMicChain(rawStream);
      this.localStream = outboundStream;

      for (const track of rawStream.getAudioTracks()) {
        track.onended = () => {
          if (!this.destroyed && this.micStatus === 'active') {
            this.stopLocalMicCapture(true);
            this.statusMessage = 'Micrófono desconectado.';
            this.adapter.onNotice?.('🎙️ Se desconectó el micrófono.');
            this.emitSnapshot(true);
          }
        };
      }

      this.micStatus = 'active';
      this.statusMessage = null;
      this.pushVoiceStateIfChanged(true, false);
      this.attachLocalTrackToActivePeers(outboundStream);
      this.ensureTickLoop();
      this.stepAudioAndConnections();
      this.emitSnapshot(true);
      return { ok: true, micOn: true };
    } catch (err) {
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name || '')
          : '';
      const isDenied =
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError';
      this.micStatus = isDenied ? 'permission_denied' : 'unavailable';
      this.statusMessage = isDenied
        ? 'Permiso de micrófono denegado. Puedes activar el permiso desde tu navegador/ajustes o seguir usando el chat de texto.'
        : 'No se detectó micrófono activo. Puedes seguir jugando y usando el chat de texto.';
      this.adapter.onNotice?.(
        isDenied
          ? '🎙️ Permiso de micrófono denegado. El juego y el chat de texto siguen funcionando normalmente.'
          : '🎙️ Micrófono no disponible. El juego y el chat de texto siguen funcionando normalmente.'
      );
      this.pushVoiceStateIfChanged(false, false);
      this.emitSnapshot(true);
      return { ok: false, micOn: false, reason: isDenied ? 'permission_denied' : 'unavailable' };
    }
  }

  private setupLocalMicChain(rawStream: MediaStream): MediaStream {
    this.teardownLocalAnalyser();
    const ctx = this.ensureAudioContext();
    if (!ctx) return rawStream;
    try {
      const src = ctx.createMediaStreamSource(rawStream);
      const filterNodes: AudioNode[] = [];
      let tail: AudioNode = src;

      if (typeof ctx.createBiquadFilter === 'function') {
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = MIC_FILTER_CONFIG.highpassFreqHz;
        highpass.Q.value = MIC_FILTER_CONFIG.highpassQ;
        tail.connect(highpass);
        tail = highpass;
        filterNodes.push(highpass);

        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = MIC_FILTER_CONFIG.lowpassFreqHz;
        lowpass.Q.value = MIC_FILTER_CONFIG.lowpassQ;
        tail.connect(lowpass);
        tail = lowpass;
        filterNodes.push(lowpass);
      }

      if (typeof ctx.createDynamicsCompressor === 'function') {
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = MIC_FILTER_CONFIG.compressorThresholdDb;
        compressor.knee.value = MIC_FILTER_CONFIG.compressorKneeDb;
        compressor.ratio.value = MIC_FILTER_CONFIG.compressorRatio;
        compressor.attack.value = MIC_FILTER_CONFIG.compressorAttackSec;
        compressor.release.value = MIC_FILTER_CONFIG.compressorReleaseSec;
        tail.connect(compressor);
        tail = compressor;
        filterNodes.push(compressor);
      }

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.55;
      tail.connect(analyser);

      let processedDest: MediaStreamAudioDestinationNode | null = null;
      let outboundStream: MediaStream = rawStream;
      if (ctx.state === 'running' && typeof ctx.createMediaStreamDestination === 'function') {
        try {
          const dest = ctx.createMediaStreamDestination();
          tail.connect(dest);
          if (dest.stream && dest.stream.getAudioTracks().length > 0) {
            processedDest = dest;
            outboundStream = dest.stream;
          } else {
            dest.disconnect();
          }
        } catch {
          processedDest = null;
          outboundStream = rawStream;
        }
      }

      this.localSource = src;
      this.localFilterNodes = filterNodes;
      this.localProcessedNode = tail;
      this.localProcessedDest = processedDest;
      this.localAnalyser = analyser;
      return outboundStream;
    } catch {
      this.teardownLocalAnalyser();
      return rawStream;
    }
  }

  private teardownLocalAnalyser(): void {
    this.teardownWsFallbackCapture();
    try {
      this.localSource?.disconnect();
    } catch {
      // ignore audio node disconnect errors
    }
    for (const node of this.localFilterNodes) {
      try {
        node.disconnect();
      } catch {
        // ignore audio node disconnect errors
      }
    }
    try {
      if (this.localProcessedNode && this.localProcessedNode !== this.localSource) {
        this.localProcessedNode.disconnect();
      }
      this.localAnalyser?.disconnect();
      this.localProcessedDest?.disconnect();
      if (this.localProcessedDest?.stream) {
        for (const t of this.localProcessedDest.stream.getTracks()) {
          t.stop();
        }
      }
    } catch {
      // ignore audio node disconnect errors
    }
    this.localSource = null;
    this.localFilterNodes = [];
    this.localProcessedNode = null;
    this.localProcessedDest = null;
    this.localAnalyser = null;
  }

  private getWsFallbackSendTargetIds(): string[] {
    if (
      this.destroyed ||
      this.appHiddenOrPaused ||
      this.micStatus !== 'active' ||
      !this.adapter.isRoomConnected() ||
      !this.adapter.sendVoiceAudio
    ) {
      return [];
    }
    const targets: string[] = [];
    for (const peer of this.peers.values()) {
      if (
        peer.inRange &&
        !this.mutedPeers.has(peer.id) &&
        !peer.connected &&
        peer.wsFallbackActive
      ) {
        targets.push(peer.id);
      }
      if (targets.length >= MAX_ACTIVE_VOICE_PEERS) break;
    }
    return targets;
  }

  private needsWsFallbackSend(): boolean {
    return this.getWsFallbackSendTargetIds().length > 0;
  }

  private syncWsFallbackCapture(): void {
    const captureNode = this.localProcessedNode || this.localSource;
    if (!this.needsWsFallbackSend() || !captureNode) {
      this.teardownWsFallbackCapture();
      return;
    }
    if (this.wsProcessorNode) return;
    const ctx = this.ensureAudioContext();
    if (!ctx || typeof ctx.createScriptProcessor !== 'function') return;
    try {
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;

      processor.onaudioprocess = (ev) => {
        if (
          this.destroyed ||
          this.appHiddenOrPaused ||
          this.micStatus !== 'active' ||
          !this.adapter.isRoomConnected()
        ) {
          this.wsCaptureQueueLen = 0;
          return;
        }
        const targetIds = this.getWsFallbackSendTargetIds();
        if (targetIds.length === 0) {
          this.wsCaptureQueueLen = 0;
          return;
        }
        const input = ev.inputBuffer.getChannelData(0);
        if (!input || input.length === 0) return;

        let sumSq = 0;
        for (let i = 0; i < input.length; i += 2) {
          const s = input[i];
          sumSq += s * s;
        }
        const frameRms = Math.sqrt(sumSq / Math.max(1, Math.ceil(input.length / 2)));
        const now = Date.now();
        if (isVadSpeechActive(frameRms, this.localSpeaking || now < this.localSpeakHoldUntil)) {
          this.localSpeakHoldUntil = Math.max(this.localSpeakHoldUntil, now + VAD_HOLD_MS);
          if (!this.localSpeaking) {
            this.localSpeaking = true;
            this.pushVoiceStateIfChanged(true, true);
          }
        }
        if (now >= this.localSpeakHoldUntil) {
          this.wsCaptureQueueLen = 0;
          return;
        }

        const resampled = resampleLinearMono(input, ctx.sampleRate, WS_AUDIO_SAMPLE_RATE);
        if (this.wsCaptureQueueLen + resampled.length > this.wsCaptureQueue.length) {
          this.wsCaptureQueueLen = 0;
        }
        this.wsCaptureQueue.set(resampled, this.wsCaptureQueueLen);
        this.wsCaptureQueueLen += resampled.length;

        while (this.wsCaptureQueueLen >= WS_AUDIO_FRAME_SAMPLES) {
          const chunk = this.wsCaptureQueue.slice(0, WS_AUDIO_FRAME_SAMPLES);
          const rem = this.wsCaptureQueueLen - WS_AUDIO_FRAME_SAMPLES;
          if (rem > 0) {
            this.wsCaptureQueue.copyWithin(0, WS_AUDIO_FRAME_SAMPLES, this.wsCaptureQueueLen);
          }
          this.wsCaptureQueueLen = rem;

          if (now - this.wsLastSendAt < 45) {
            continue;
          }
          this.wsLastSendAt = now;
          const b64 = encodeMulawBase64(chunk);
          if (b64.length >= 32 && b64.length <= 2400) {
            this.wsAudioSeq += 1;
            this.adapter.sendVoiceAudio?.(targetIds, {
              data: b64,
              sampleRate: WS_AUDIO_SAMPLE_RATE,
              seq: this.wsAudioSeq,
              rms: Number(Math.min(1, frameRms).toFixed(4)),
            });
          }
        }
      };

      captureNode.connect(processor);
      processor.connect(silentSink);
      silentSink.connect(ctx.destination);
      this.wsProcessorNode = processor;
      this.wsSilentSink = silentSink;
    } catch {
      this.teardownWsFallbackCapture();
    }
  }

  private teardownWsFallbackCapture(): void {
    if (this.wsProcessorNode) {
      try {
        this.wsProcessorNode.onaudioprocess = null;
        this.wsProcessorNode.disconnect();
      } catch {
        // ignore
      }
      this.wsProcessorNode = null;
    }
    if (this.wsSilentSink) {
      try {
        this.wsSilentSink.disconnect();
      } catch {
        // ignore
      }
      this.wsSilentSink = null;
    }
    this.wsCaptureQueueLen = 0;
  }

  private attachLocalTrackToActivePeers(stream: MediaStream): void {
    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) return;
    for (const peer of this.peers.values()) {
      const pc = peer.pc;
      if (!pc) continue;
      if (
        pc.connectionState === 'failed' ||
        pc.connectionState === 'closed' ||
        pc.iceConnectionState === 'failed'
      ) {
        this.teardownPeer(peer.id);
        peer.retryAfter = 0;
        peer.retryCount = 0;
        continue;
      }
      const transceivers = typeof pc.getTransceivers === 'function' ? pc.getTransceivers() : [];
      const audioTr = transceivers.find(
        (tr) =>
          tr.sender?.track?.kind === 'audio' ||
          tr.receiver?.track?.kind === 'audio' ||
          tr.mid !== null
      );
      if (audioTr && audioTr.sender) {
        // NOTE: replaceTrack() never fires onnegotiationneeded! If currentDirection is 'recvonly'
        // or null/inactive, we MUST renegotiate even if audioTr.direction was already 'sendrecv'.
        const needsRenegotiate = audioTr.currentDirection !== 'sendrecv';
        try {
          audioTr.direction = 'sendrecv';
        } catch {
          // ignore readonly direction on closed pc
        }
        void audioTr.sender
          .replaceTrack(audioTrack)
          .then(() => {
            if (needsRenegotiate) {
              if (pc.signalingState === 'stable') {
                void this.triggerPeerOffer(peer);
              } else {
                peer.pendingRenegotiate = true;
              }
            }
          })
          .catch(() => {
            // Fallback to addTrack if replaceTrack rejected
            try {
              pc.addTrack(audioTrack, stream);
            } catch {
              // ignore addTrack error
            }
          });
      } else {
        const existingSender = pc
          .getSenders()
          .find((s) => s.track?.kind === 'audio' || s.track === audioTrack);
        if (existingSender) {
          void existingSender
            .replaceTrack(audioTrack)
            .then(() => {
              if (pc.signalingState === 'stable') {
                void this.triggerPeerOffer(peer);
              } else {
                peer.pendingRenegotiate = true;
              }
            })
            .catch(() => {});
        } else {
          try {
            pc.addTrack(audioTrack, stream);
          } catch {
            // ignore addTrack error
          }
        }
      }
    }
  }

  private async triggerPeerOffer(peer: InternalPeerEntry): Promise<void> {
    const pc = peer.pc;
    if (this.destroyed || !pc || peer.makingOffer) {
      return;
    }
    if (pc.signalingState !== 'stable') {
      peer.pendingRenegotiate = true;
      return;
    }
    try {
      peer.pendingRenegotiate = false;
      peer.makingOffer = true;
      const offer = await pc.createOffer();
      if (peer.pc !== pc || this.destroyed) return;
      await pc.setLocalDescription(offer);
      if (pc.localDescription?.sdp) {
        this.adapter.sendVoiceSignal(peer.id, 'offer', {
          type: 'offer',
          sdp: pc.localDescription.sdp,
        });
      }
    } catch {
      // ignore transient negotiation errors
    } finally {
      peer.makingOffer = false;
    }
  }

  private stopLocalMicCapture(broadcastOff: boolean): void {
    this.teardownLocalAnalyser();
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        try {
          track.onended = null;
          track.stop();
        } catch {
          // ignore
        }
      }
      this.localStream = null;
    }
    if (this.rawLocalStream) {
      for (const track of this.rawLocalStream.getTracks()) {
        try {
          track.onended = null;
          track.stop();
        } catch {
          // ignore
        }
      }
      this.rawLocalStream = null;
    }
    for (const peer of this.peers.values()) {
      if (!peer.pc) continue;
      for (const sender of peer.pc.getSenders()) {
        if (sender.track && sender.track.kind === 'audio') {
          try {
            void sender.replaceTrack(null).catch(() => {});
          } catch {
            // ignore
          }
        }
      }
    }
    this.localSpeaking = false;
    this.localSpeakHoldUntil = 0;
    this.wsAudioSeq = 0;
    if (this.micStatus === 'active' || this.micStatus === 'requesting') {
      this.micStatus = 'off';
    }
    if (broadcastOff) {
      this.pushVoiceStateIfChanged(false, false);
    } else {
      this.lastSentVoiceState = null;
    }
  }

  private pushVoiceStateIfChanged(micOn: boolean, speaking: boolean): void {
    const cleanSpeaking = Boolean(micOn && speaking);
    if (
      this.lastSentVoiceState &&
      this.lastSentVoiceState.micOn === micOn &&
      this.lastSentVoiceState.speaking === cleanSpeaking
    ) {
      return;
    }
    this.lastSentVoiceState = { micOn, speaking: cleanSpeaking };
    this.adapter.sendVoiceState(micOn, cleanSpeaking);
  }

  toggleListenOthers(): boolean {
    return this.setListenOthers(!this.listenOthersEnabled);
  }

  setListenOthers(enabled: boolean): boolean {
    this.listenOthersEnabled = Boolean(enabled);
    saveListenOthersToStorage(this.listenOthersEnabled);
    if (this.listenOthersEnabled) {
      this.ensureAudioContext();
      this.autoplayBlocked = false;
      if (this.statusMessage?.includes('Toca la pantalla')) {
        this.statusMessage = null;
      }
    }
    for (const peer of this.peers.values()) {
      const muted = !this.listenOthersEnabled || this.mutedPeers.has(peer.id);
      if (muted) {
        this.applyGainToPeer(peer, 0, 0);
        this.stopPeerWsPlayback(peer);
        peer.speaking = false;
      } else {
        const hasLiveTrack = this.hasPeerLiveAudioTrack(peer);
        const target = (peer.micOn || hasLiveTrack || peer.wsFallbackActive) && peer.inRange ? peer.gain : 0;
        this.applyGainToPeer(peer, target, 0);
        if (peer.wsFallbackActive) {
          peer.audioPlayBlocked = Boolean(this.audioCtx && this.audioCtx.state === 'suspended');
        }
      }
    }
    if (this.listenOthersEnabled) {
      this.retryBlockedPeerPlayback();
    }
    this.emitSnapshot(true);
    if (this.adapter.isRoomConnected() && !this.appHiddenOrPaused) {
      this.ensureTickLoop();
      this.stepAudioAndConnections();
    }
    return this.listenOthersEnabled;
  }

  isListenOthersEnabled(): boolean {
    return this.listenOthersEnabled;
  }

  toggleMutePeer(playerId: string): boolean {
    if (!playerId) return false;
    let nowMuted = false;
    if (this.mutedPeers.has(playerId)) {
      this.mutedPeers.delete(playerId);
      nowMuted = false;
    } else {
      this.mutedPeers.add(playerId);
      nowMuted = true;
    }
    saveMutedPeersToStorage(this.mutedPeers);
    const peer = this.peers.get(playerId);
    if (peer) {
      if (!nowMuted && this.listenOthersEnabled) {
        this.ensureAudioContext();
      }
      this.applyGainToPeer(peer, nowMuted || !this.listenOthersEnabled ? 0 : peer.gain, 0);
      if (nowMuted) {
        this.stopPeerWsPlayback(peer);
        peer.speaking = false;
      } else if (this.listenOthersEnabled) {
        this.retryBlockedPeerPlayback();
      }
    }
    this.syncWsFallbackCapture();
    this.emitSnapshot(true);
    return nowMuted;
  }

  isPeerMuted(playerId: string): boolean {
    return this.mutedPeers.has(playerId);
  }

  private hasPeerLiveAudioTrack(peer: InternalPeerEntry): boolean {
    return Boolean(
      peer.remoteStream?.getAudioTracks().some((t) => t.readyState === 'live' && !t.muted)
    );
  }

  private ensurePeerEntry(playerId: string): InternalPeerEntry | null {
    if (!playerId) return null;
    const localId = this.adapter.getLocalPlayerId();
    if (localId && playerId === localId) return null;
    const existing = this.peers.get(playerId);
    if (existing) return existing;
    const meta = this.adapter.getRemotePlayerMeta?.(playerId);
    const remoteOnSea = Boolean(meta && (meta.onRaft || meta.piloting || meta.swimming));
    const dist = meta
      ? Math.hypot(meta.x - this.localActor.x, meta.y - this.localActor.y)
      : Infinity;
    const prox = computeProximityGain(dist, this.localActor.onSea, meta ? remoteOnSea : this.localActor.onSea);
    const entry: InternalPeerEntry = {
      id: playerId,
      name: meta?.name || 'Capitán',
      x: meta?.x ?? this.localActor.x,
      y: meta?.y ?? this.localActor.y,
      onSea: meta ? remoteOnSea : this.localActor.onSea,
      micOn: false,
      micActiveSince: 0,
      remoteSpeakingFlag: false,
      speaking: false,
      speakingHoldUntil: 0,
      inRange: meta ? prox.inRange : false,
      gain: meta ? prox.gain : 0,
      distance: dist,
      context: prox.context,
      outOfTetherSince: 0,
      connectingSince: 0,
      disconnectedSince: 0,
      iceRestarted: false,
      retryAfter: 0,
      retryCount: 0,
      lastPlayAttemptAt: 0,
      pc: null,
      makingOffer: false,
      pendingRenegotiate: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      pendingIce: [],
      remoteStream: null,
      audioEl: null,
      sourceNode: null,
      gainNode: null,
      pannerNode: null,
      analyserNode: null,
      connected: false,
      playbackReady: false,
      audioPlayBlocked: false,
      turnAuthFailed: false,
      turnRelayError: false,
      wsFallbackActive: false,
      wsGainNode: null,
      wsPannerNode: null,
      wsNextPlayAt: 0,
      wsActiveNodes: new Set(),
      wsLastAudioAt: 0,
      wsLastSeq: 0,
    };
    this.peers.set(playerId, entry);
    return entry;
  }

  syncRemotePlayers(localActor: SpatialVoiceActor, remotePlayers: RemotePlayerState[]): void {
    this.localActor = localActor;

    if (!this.adapter.isRoomConnected()) {
      if (this.peers.size > 0) {
        this.handleRoomDisconnected();
      }
      return;
    }

    const activeIds = new Set<string>();
    for (const rp of remotePlayers) {
      if (!rp?.id) continue;
      activeIds.add(rp.id);
      const remoteOnSea = Boolean(rp.onRaft || rp.piloting || rp.swimming);
      const dist = Math.hypot(rp.x - localActor.x, rp.y - localActor.y);
      const prox = computeProximityGain(dist, localActor.onSea, remoteOnSea);
      const existing = this.peers.get(rp.id);
      if (existing) {
        existing.name = rp.name || existing.name;
        existing.x = rp.x;
        existing.y = rp.y;
        existing.onSea = remoteOnSea;
        existing.distance = dist;
        existing.inRange = prox.inRange;
        existing.gain = prox.gain;
        existing.context = prox.context;
      } else {
        this.peers.set(rp.id, {
          id: rp.id,
          name: rp.name || 'Capitán',
          x: rp.x,
          y: rp.y,
          onSea: remoteOnSea,
          micOn: false,
          micActiveSince: 0,
          remoteSpeakingFlag: false,
          speaking: false,
          speakingHoldUntil: 0,
          inRange: prox.inRange,
          gain: prox.gain,
          distance: dist,
          context: prox.context,
          outOfTetherSince: 0,
          connectingSince: 0,
          disconnectedSince: 0,
          iceRestarted: false,
          retryAfter: 0,
          retryCount: 0,
          lastPlayAttemptAt: 0,
          pc: null,
          makingOffer: false,
          pendingRenegotiate: false,
          ignoreOffer: false,
          isSettingRemoteAnswerPending: false,
          pendingIce: [],
          remoteStream: null,
          audioEl: null,
          sourceNode: null,
          gainNode: null,
          pannerNode: null,
          analyserNode: null,
          connected: false,
          playbackReady: false,
          audioPlayBlocked: false,
          turnAuthFailed: false,
          turnRelayError: false,
          wsFallbackActive: false,
          wsGainNode: null,
          wsPannerNode: null,
          wsNextPlayAt: 0,
          wsActiveNodes: new Set(),
          wsLastAudioAt: 0,
          wsLastSeq: 0,
        });
      }
    }

    for (const id of Array.from(this.peers.keys())) {
      if (!activeIds.has(id)) {
        this.teardownPeer(id);
        this.peers.delete(id);
      }
    }

    this.ensureTickLoop();
  }

  handleVoicePeersSync(peers: Array<{ playerId: string; micOn: boolean }>): void {
    const now = Date.now();
    for (const vp of peers) {
      const entry = this.ensurePeerEntry(vp.playerId);
      if (entry) {
        entry.micOn = Boolean(vp.micOn);
        entry.micActiveSince = entry.micOn ? entry.micActiveSince || now : 0;
        if (!entry.micOn) {
          entry.remoteSpeakingFlag = false;
          entry.speaking = false;
        }
      }
    }
    if (this.micStatus === 'active' && this.adapter.isRoomConnected()) {
      this.adapter.sendVoiceState(true, this.localSpeaking);
    }
    this.ensureTickLoop();
    if (this.adapter.isRoomConnected() && !this.appHiddenOrPaused) {
      this.stepAudioAndConnections();
    } else {
      this.emitSnapshot();
    }
  }

  handleRemoteVoiceState(info: { playerId: string; micOn: boolean; speaking: boolean }): void {
    const entry = this.ensurePeerEntry(info.playerId);
    if (!entry) return;
    const now = Date.now();
    entry.micOn = Boolean(info.micOn);
    entry.micActiveSince = entry.micOn ? entry.micActiveSince || now : 0;
    entry.remoteSpeakingFlag = Boolean(info.micOn && info.speaking);
    if (!entry.micOn) {
      entry.speaking = false;
      entry.speakingHoldUntil = 0;
      this.stopPeerWsPlayback(entry);
    } else if (
      entry.remoteSpeakingFlag &&
      ((entry.connected && entry.playbackReady) || entry.wsFallbackActive)
    ) {
      entry.speakingHoldUntil = now + VAD_HOLD_MS;
    }
    this.ensureTickLoop();
    this.stepAudioAndConnections();
  }

  handleVoiceAudio(packet: {
    fromId: string;
    data: string;
    sampleRate: number;
    seq: number;
    rms: number;
  }): void {
    if (this.destroyed || this.appHiddenOrPaused || !this.adapter.isRoomConnected()) return;
    const localId = this.adapter.getLocalPlayerId();
    if (!localId || packet.fromId === localId) return;
    if (!this.listenOthersEnabled || this.mutedPeers.has(packet.fromId)) return;

    const peer = this.ensurePeerEntry(packet.fromId);
    if (!peer) return;

    // Prioritize P2P whenever connected with live playable audio — never play duplicate WS audio!
    if (peer.connected && this.hasPeerLiveAudioTrack(peer) && peer.playbackReady) {
      return;
    }

    if (!peer.inRange || peer.gain <= 0.01) {
      this.stopPeerWsPlayback(peer);
      return;
    }

    const now = Date.now();
    if (packet.seq > 0 && peer.wsLastSeq > 0 && packet.seq <= peer.wsLastSeq && peer.wsLastSeq - packet.seq < 200) {
      return;
    }
    if (packet.seq > 0) {
      peer.wsLastSeq = packet.seq;
    }

    peer.wsFallbackActive = true;
    peer.wsLastAudioAt = now;
    if (!peer.micOn) {
      peer.micOn = true;
      peer.micActiveSince = peer.micActiveSince || now;
    }
    peer.speakingHoldUntil = now + VAD_HOLD_MS;
    peer.speaking = true;

    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      peer.audioPlayBlocked = true;
      this.autoplayBlocked = true;
      this.statusMessage =
        'Toca la pantalla o pulsa "Escuchar ON" para activar el audio de voz.';
      this.emitSnapshot();
      return;
    }

    peer.audioPlayBlocked = false;
    const samples = decodeMulawBase64(packet.data);
    if (samples.length === 0) return;

    try {
      if (!peer.wsGainNode) {
        const gainNode = ctx.createGain();
        gainNode.gain.value = peer.gain;
        const panner =
          typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
        if (panner) {
          gainNode.connect(panner);
          panner.connect(ctx.destination);
        } else {
          gainNode.connect(ctx.destination);
        }
        peer.wsGainNode = gainNode;
        peer.wsPannerNode = panner;
      }

      const maxRadius =
        peer.context === 'naval'
          ? PROXIMITY_VOICE_RANGES.naval.maxRadius
          : peer.context === 'coastal'
            ? PROXIMITY_VOICE_RANGES.coastal.maxRadius
            : PROXIMITY_VOICE_RANGES.land.maxRadius;
      const pan = computeStereoPan(peer.x - this.localActor.x, maxRadius);
      peer.wsGainNode.gain.setTargetAtTime(peer.gain, ctx.currentTime, 0.03);
      if (peer.wsPannerNode) {
        peer.wsPannerNode.pan.setTargetAtTime(pan, ctx.currentTime, 0.03);
      }

      const safeRate = Math.max(8000, Math.min(16000, packet.sampleRate || WS_AUDIO_SAMPLE_RATE));
      const buffer = ctx.createBuffer(1, samples.length, safeRate);
      buffer.getChannelData(0).set(samples);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(peer.wsGainNode);

      const nowCtx = ctx.currentTime;
      if (peer.wsNextPlayAt < nowCtx + 0.015 || peer.wsNextPlayAt > nowCtx + 0.34) {
        peer.wsNextPlayAt = nowCtx + 0.055;
      }
      const startAt = peer.wsNextPlayAt;
      peer.wsNextPlayAt = startAt + buffer.duration;
      peer.wsActiveNodes.add(src);
      src.onended = () => {
        peer.wsActiveNodes.delete(src);
        try {
          src.disconnect();
        } catch {
          // ignore
        }
      };
      src.start(startAt);
      this.emitSnapshot();
    } catch {
      // ignore transient WebAudio scheduling failure
    }
  }

  async handleVoiceSignal(info: {
    fromId: string;
    signalType: VoiceSignalType;
    payload: Record<string, unknown>;
  }): Promise<void> {
    if (this.destroyed || !this.adapter.isRoomConnected() || this.appHiddenOrPaused) return;
    const localId = this.adapter.getLocalPlayerId();
    if (!localId || info.fromId === localId) return;

    const peer = this.ensurePeerEntry(info.fromId);
    if (!peer) return;

    if (!peer.pc) {
      if (info.signalType === 'answer') return;
      if (this.getActivePeerConnectionCount() >= MAX_ACTIVE_VOICE_PEERS) {
        return;
      }
      this.createPeerConnection(peer, false);
    }
    const pc = peer.pc;
    if (!pc) return;

    const polite = localId < peer.id;

    try {
      if (info.signalType === 'offer' || info.signalType === 'answer') {
        const sdp = typeof info.payload.sdp === 'string' ? info.payload.sdp : '';
        if (!sdp) return;
        const description: RTCSessionDescriptionInit = {
          type: info.signalType,
          sdp,
        };

        if (info.signalType === 'answer') {
          if (pc.signalingState !== 'have-local-offer') {
            return;
          }
          peer.isSettingRemoteAnswerPending = true;
          await pc.setRemoteDescription(description);
          peer.isSettingRemoteAnswerPending = false;
        } else {
          const readyForOffer =
            !peer.makingOffer &&
            (pc.signalingState === 'stable' || peer.isSettingRemoteAnswerPending);
          const offerCollision = !readyForOffer;

          peer.ignoreOffer = !polite && offerCollision;
          if (peer.ignoreOffer) return;

          if (polite && peer.makingOffer) {
            // Defer slightly so in-flight setLocalDescription settles cleanly before rollback
            setTimeout(() => {
              if (!this.destroyed && peer.pc === pc) {
                void this.handleVoiceSignal(info);
              }
            }, 45);
            return;
          }

          if (polite && pc.signalingState === 'have-local-offer') {
            try {
              await pc.setLocalDescription({ type: 'rollback' });
            } catch {
              // Ignore if older WebView auto-rolls back on setRemoteDescription
            }
          }

          await pc.setRemoteDescription(description);
        }

        if (peer.pendingIce.length > 0) {
          const queued = peer.pendingIce.splice(0, 48);
          for (const ice of queued) {
            try {
              await pc.addIceCandidate(ice);
            } catch {
              // ignore stale ice
            }
          }
        }

        if (info.signalType === 'offer') {
          const localTrack = this.localStream?.getAudioTracks()[0] || null;
          let attachedLocalTrack = false;
          if (typeof pc.getTransceivers === 'function') {
            for (const tr of pc.getTransceivers()) {
              if (
                tr.receiver?.track?.kind === 'audio' ||
                tr.sender?.track?.kind === 'audio' ||
                tr.mid !== null
              ) {
                try {
                  tr.direction = 'sendrecv';
                  if (localTrack && tr.sender) {
                    if (tr.sender.track !== localTrack) {
                      await tr.sender.replaceTrack(localTrack);
                    }
                    attachedLocalTrack = true;
                  }
                } catch {
                  // ignore transceiver update error
                }
              }
            }
          }
          if (localTrack && this.localStream && !attachedLocalTrack) {
            try {
              const existingSender = pc
                .getSenders()
                .find((s) => s.track === localTrack || s.track?.kind === 'audio');
              if (existingSender) {
                await existingSender.replaceTrack(localTrack);
              } else {
                pc.addTrack(localTrack, this.localStream);
              }
            } catch {
              // ignore
            }
          }

          const answer = await pc.createAnswer();
          if (peer.pc !== pc || this.destroyed) return;
          await pc.setLocalDescription(answer);
          if (pc.localDescription?.sdp) {
            this.adapter.sendVoiceSignal(peer.id, 'answer', {
              type: 'answer',
              sdp: pc.localDescription.sdp,
            });
          }
        }
      } else if (info.signalType === 'ice') {
        const candidateStr =
          typeof info.payload.candidate === 'string' ? info.payload.candidate : '';
        if (!candidateStr) return;
        const iceInit: RTCIceCandidateInit = {
          candidate: candidateStr,
          sdpMid:
            typeof info.payload.sdpMid === 'string' || info.payload.sdpMid === null
              ? (info.payload.sdpMid as string | null)
              : undefined,
          sdpMLineIndex:
            typeof info.payload.sdpMLineIndex === 'number' || info.payload.sdpMLineIndex === null
              ? (info.payload.sdpMLineIndex as number | null)
              : undefined,
        };
        if (!pc.remoteDescription || !pc.remoteDescription.type) {
          if (peer.pendingIce.length < 48) peer.pendingIce.push(iceInit);
        } else {
          try {
            await pc.addIceCandidate(iceInit);
          } catch {
            // ignore late or superseded ICE candidate
          }
        }
      }
    } catch {
      peer.isSettingRemoteAnswerPending = false;
      peer.makingOffer = false;
    }
  }

  private getActivePeerConnectionCount(): number {
    let count = 0;
    for (const p of this.peers.values()) {
      if (p.pc) count += 1;
    }
    return count;
  }

  private handlePeerFailure(peer: InternalPeerEntry): void {
    if (!peer.pc && peer.retryAfter > Date.now()) return;
    const prevRetries = peer.retryCount;
    const wasInRange = peer.inRange;
    const authFailed = peer.turnAuthFailed;
    const relayError = peer.turnRelayError;
    const turnConfigured = hasTurnServerConfigured();
    this.teardownPeerConnectionOnly(peer);
    peer.turnAuthFailed = authFailed;
    peer.turnRelayError = relayError;
    peer.wsFallbackActive = true;
    peer.retryCount = Math.min(6, prevRetries + 1);
    const backoffMs =
      peer.retryCount >= 3 ? P2P_RECOVERY_RETRY_MS : Math.min(7000, 2200 * peer.retryCount);
    peer.retryAfter = Date.now() + backoffMs;
    if (peer.retryCount >= 1 && wasInRange && (peer.micOn || this.micStatus === 'active')) {
      this.voiceNetworkErrorPeerId = peer.id;
      if (authFailed) {
        this.statusMessage =
          'TURN rechazado (401/403): voz cambiada a respaldo por sala (WebSocket).';
      } else if (relayError) {
        this.statusMessage =
          'Relay TURN sin respuesta: voz híbrida por sala (WebSocket) activa.';
      } else if (!turnConfigured) {
        this.statusMessage =
          `Red/NAT restrictiva con ${peer.name}: usando respaldo de voz por sala (WebSocket).`;
      } else {
        this.statusMessage =
          `P2P/TURN bloqueado con ${peer.name}: usando respaldo de voz por sala (WebSocket).`;
      }
      if (!this.noticedFailurePeers.has(peer.id)) {
        this.noticedFailurePeers.add(peer.id);
        this.adapter.onNotice?.(
          `📡 Enlace P2P bloqueado con ${peer.name}: voz cambiada automáticamente a respaldo por sala.`
        );
      }
    }
    this.syncWsFallbackCapture();
    this.emitSnapshot(true);
  }

  private createPeerConnection(peer: InternalPeerEntry, asInitiator = true): void {
    if (this.destroyed || typeof RTCPeerConnection === 'undefined' || peer.pc) return;
    try {
      const pc = new RTCPeerConnection({
        iceServers: getVoiceIceServers(),
        iceCandidatePoolSize: 2,
      });
      peer.pc = pc;
      peer.connected = false;
      peer.connectingSince = Date.now();
      peer.disconnectedSince = 0;
      peer.iceRestarted = false;
      peer.turnAuthFailed = false;
      peer.turnRelayError = false;

      if (asInitiator) {
        if (this.localStream) {
          const audioTrack = this.localStream.getAudioTracks()[0];
          if (audioTrack) {
            pc.addTrack(audioTrack, this.localStream);
          }
        } else if (typeof pc.addTransceiver === 'function') {
          try {
            pc.addTransceiver('audio', { direction: 'sendrecv' });
          } catch {
            // ignore addTransceiver error on older browsers
          }
        }
      }

      pc.onnegotiationneeded = () => {
        if (this.destroyed || peer.pc !== pc) return;
        void this.triggerPeerOffer(peer);
      };

      pc.onicecandidate = ({ candidate }) => {
        if (!candidate || !candidate.candidate || this.destroyed || peer.pc !== pc) return;
        this.adapter.sendVoiceSignal(peer.id, 'ice', {
          candidate: candidate.candidate,
          sdpMid: candidate.sdpMid,
          sdpMLineIndex: candidate.sdpMLineIndex,
        });
      };

      pc.onicecandidateerror = (evt) => {
        if (this.destroyed || peer.pc !== pc) return;
        const iceEvt = evt as unknown as {
          errorCode?: number;
          errorText?: string;
          url?: string;
        };
        const url = typeof iceEvt.url === 'string' ? iceEvt.url : '';
        const code = typeof iceEvt.errorCode === 'number' ? iceEvt.errorCode : 0;
        const text = typeof iceEvt.errorText === 'string' ? iceEvt.errorText : '';
        if (/^turns?:/i.test(url) || (hasTurnServerConfigured() && (code === 401 || code === 403 || code === 438))) {
          if (
            code === 401 ||
            code === 403 ||
            code === 438 ||
            /unauthorized|wrong credentials|stale nonce|401|403/i.test(text)
          ) {
            peer.turnAuthFailed = true;
            this.statusMessage =
              'Credenciales TURN inválidas/rechazadas. Revisa VITE_TURN_USERNAME y VITE_TURN_CREDENTIAL.';
            this.emitSnapshot(true);
          } else if (code >= 500 || code === 701) {
            peer.turnRelayError = true;
            this.emitSnapshot();
          }
        }
      };

      pc.onsignalingstatechange = () => {
        if (peer.pc !== pc) return;
        if (pc.signalingState === 'stable' && peer.pendingRenegotiate) {
          peer.pendingRenegotiate = false;
          void this.triggerPeerOffer(peer);
        }
      };

      const syncConnectionState = () => {
        if (peer.pc !== pc) return;
        const conn = pc.connectionState;
        const ice = pc.iceConnectionState;
        const isNowConnected =
          conn === 'connected' || ice === 'connected' || ice === 'completed';
        peer.connected = isNowConnected;
        if (isNowConnected) {
          peer.connectingSince = 0;
          peer.disconnectedSince = 0;
          peer.retryCount = 0;
          peer.iceRestarted = false;
          peer.turnAuthFailed = false;
          peer.turnRelayError = false;
          peer.wsFallbackActive = false;
          peer.wsLastAudioAt = 0;
          this.stopPeerWsPlayback(peer);
          this.syncWsFallbackCapture();
          this.noticedFailurePeers.delete(peer.id);
          if (this.voiceNetworkErrorPeerId === peer.id) {
            this.voiceNetworkErrorPeerId = null;
            if (
              this.statusMessage &&
              (this.statusMessage.includes(peer.name) ||
                this.statusMessage.includes('P2P') ||
                this.statusMessage.includes('NAT') ||
                this.statusMessage.includes('TURN') ||
                this.statusMessage.includes('WebSocket'))
            ) {
              this.statusMessage = null;
            }
          }
          this.syncPeerReceiverTrack(peer);
        } else if (conn === 'disconnected' || ice === 'disconnected') {
          if (peer.disconnectedSince === 0) peer.disconnectedSince = Date.now();
        } else if (conn === 'failed' || ice === 'failed' || conn === 'closed') {
          this.handlePeerFailure(peer);
          return;
        }
        this.emitSnapshot();
      };

      pc.onconnectionstatechange = syncConnectionState;
      pc.oniceconnectionstatechange = syncConnectionState;

      pc.ontrack = (evt) => {
        if (peer.pc !== pc) return;
        const stream = evt.streams?.[0] || new MediaStream([evt.track]);
        evt.track.onunmute = () => {
          if (peer.pc !== pc) return;
          if (!peer.micOn) {
            peer.micOn = true;
            peer.micActiveSince = peer.micActiveSince || Date.now();
          }
          if (this.adapter.isRoomConnected() && !this.appHiddenOrPaused) {
            this.stepAudioAndConnections();
          }
        };
        evt.track.onmute = () => {
          if (peer.pc !== pc) return;
          if (!this.hasPeerLiveAudioTrack(peer)) {
            peer.speaking = false;
            this.emitSnapshot();
          }
        };
        this.attachRemoteAudioStream(peer, stream);
      };

      // Safety kick: some Android WebViews do not fire onnegotiationneeded for addTransceiver without track
      if (asInitiator) {
        globalThis.setTimeout(() => {
          if (
            !this.destroyed &&
            peer.pc === pc &&
            !peer.makingOffer &&
            pc.signalingState === 'stable' &&
            !pc.localDescription
          ) {
            void this.triggerPeerOffer(peer);
          }
        }, 45);
      }
    } catch {
      peer.pc = null;
      peer.connected = false;
      peer.connectingSince = 0;
    }
  }

  private syncPeerReceiverTrack(peer: InternalPeerEntry): void {
    const pc = peer.pc;
    if (!pc || typeof pc.getReceivers !== 'function' || typeof MediaStream === 'undefined') return;
    try {
      const liveTrack = pc
        .getReceivers()
        .map((r) => r.track)
        .find((t) => t && t.kind === 'audio' && t.readyState === 'live' && !t.muted);
      if (!liveTrack) return;
      const alreadyAttached = peer.remoteStream?.getAudioTracks().some((t) => t.id === liveTrack.id);
      if (!alreadyAttached) {
        this.attachRemoteAudioStream(peer, new MediaStream([liveTrack]));
      }
    } catch {
      // ignore receiver inspection errors
    }
  }

  private setupPeerWebAudioGraph(
    peer: InternalPeerEntry,
    stream: MediaStream,
    connectToDestination = false
  ): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      peer.sourceNode?.disconnect();
      peer.analyserNode?.disconnect();
      peer.pannerNode?.disconnect();
      peer.gainNode?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    try {
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.55;
      // Always feed silent AnalyserNode for remote VAD/speaking meter
      src.connect(analyser);

      if (connectToDestination) {
        // Fallback output graph ONLY when no <audio> element exists (prevents double-audio echo)
        const gainNode = ctx.createGain();
        gainNode.gain.value = 0;
        const panner =
          typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
        src.connect(gainNode);
        if (panner) {
          gainNode.connect(panner);
          panner.connect(ctx.destination);
        } else {
          gainNode.connect(ctx.destination);
        }
        peer.gainNode = gainNode;
        peer.pannerNode = panner;
      } else {
        peer.gainNode = null;
        peer.pannerNode = null;
      }

      peer.sourceNode = src;
      peer.analyserNode = analyser;
    } catch {
      peer.sourceNode = null;
      peer.gainNode = null;
      peer.pannerNode = null;
      peer.analyserNode = null;
    }
  }

  private attachRemoteAudioStream(peer: InternalPeerEntry, stream: MediaStream): void {
    this.teardownPeerAudio(peer);
    peer.remoteStream = stream;
    peer.audioPlayBlocked = false;

    const hasLiveTrack = this.hasPeerLiveAudioTrack(peer);
    if (hasLiveTrack && !peer.micOn) {
      peer.micOn = true;
      peer.micActiveSince = peer.micActiveSince || Date.now();
    }

    const mutedByUser = this.mutedPeers.has(peer.id) || !this.listenOthersEnabled;
    const initialGain = !mutedByUser && peer.inRange ? peer.gain : 0;
    const shouldBeAudible = initialGain > 0.01;

    if (typeof document !== 'undefined') {
      try {
        const audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.setAttribute('playsinline', 'true');
        audioEl.setAttribute('webkit-playsinline', 'true');
        audioEl.style.display = 'none';
        audioEl.srcObject = stream;
        audioEl.muted = !shouldBeAudible;
        audioEl.volume = shouldBeAudible ? Math.max(0, Math.min(1, initialGain)) : 0;
        if (document.body) {
          document.body.appendChild(audioEl);
        }
        peer.audioEl = audioEl;
        audioEl.onplaying = () => {
          if (peer.audioEl !== audioEl || this.destroyed) return;
          peer.audioPlayBlocked = false;
          this.autoplayBlocked = false;
          peer.playbackReady = true;
          if (this.statusMessage?.includes('Toca la pantalla')) {
            this.statusMessage = null;
          }
          this.emitSnapshot();
        };
        audioEl.onpause = () => {
          if (peer.audioEl !== audioEl || this.destroyed) return;
          this.emitSnapshot();
        };
        void audioEl.play().catch((err) => {
          const name =
            err && typeof err === 'object' && 'name' in err
              ? String((err as { name?: unknown }).name || '')
              : '';
          if (name === 'NotAllowedError') {
            peer.audioPlayBlocked = true;
            this.autoplayBlocked = true;
            this.statusMessage =
              'Toca la pantalla o pulsa "Escuchar ON" para activar el audio de voz.';
            // Keep RTP pipeline warm via muted autoplay until next gesture unlocks audible play
            audioEl.muted = true;
            void audioEl.play().catch(() => {});
            this.emitSnapshot(true);
          }
        });
      } catch {
        peer.audioEl = null;
      }
    }

    // Use WebAudio purely for VAD analyser when <audio> is present so audio is never duplicated
    this.setupPeerWebAudioGraph(peer, stream, !peer.audioEl);

    if (this.adapter.isRoomConnected() && !this.appHiddenOrPaused) {
      this.stepAudioAndConnections();
    }
  }

  private teardownPeerAudio(peer: InternalPeerEntry): void {
    try {
      peer.sourceNode?.disconnect();
      peer.analyserNode?.disconnect();
      peer.pannerNode?.disconnect();
      peer.gainNode?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    peer.sourceNode = null;
    peer.analyserNode = null;
    peer.pannerNode = null;
    peer.gainNode = null;
    if (peer.audioEl) {
      try {
        peer.audioEl.onplaying = null;
        peer.audioEl.onpause = null;
        peer.audioEl.pause();
        peer.audioEl.srcObject = null;
        peer.audioEl.remove();
      } catch {
        // ignore
      }
      peer.audioEl = null;
    }
    peer.remoteStream = null;
    peer.playbackReady = false;
    peer.audioPlayBlocked = false;
  }

  private stopPeerWsPlayback(peer: InternalPeerEntry): void {
    for (const node of peer.wsActiveNodes) {
      try {
        node.onended = null;
        node.stop();
        node.disconnect();
      } catch {
        // ignore stopped source errors
      }
    }
    peer.wsActiveNodes.clear();
    peer.wsNextPlayAt = 0;
  }

  private teardownPeerWsAudio(peer: InternalPeerEntry): void {
    this.stopPeerWsPlayback(peer);
    try {
      peer.wsPannerNode?.disconnect();
      peer.wsGainNode?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    peer.wsPannerNode = null;
    peer.wsGainNode = null;
    peer.wsFallbackActive = false;
    peer.wsLastAudioAt = 0;
    peer.wsLastSeq = 0;
  }

  private teardownPeerConnectionOnly(peer: InternalPeerEntry): void {
    this.teardownPeerAudio(peer);
    if (peer.pc) {
      try {
        peer.pc.onsignalingstatechange = null;
        peer.pc.onnegotiationneeded = null;
        peer.pc.onicecandidate = null;
        peer.pc.onicecandidateerror = null;
        peer.pc.onconnectionstatechange = null;
        peer.pc.oniceconnectionstatechange = null;
        peer.pc.ontrack = null;
        peer.pc.close();
      } catch {
        // ignore
      }
      peer.pc = null;
    }
    peer.makingOffer = false;
    peer.pendingRenegotiate = false;
    peer.ignoreOffer = false;
    peer.isSettingRemoteAnswerPending = false;
    peer.pendingIce = [];
    peer.connected = false;
    peer.connectingSince = 0;
    peer.disconnectedSince = 0;
    peer.iceRestarted = false;
    peer.playbackReady = false;
    peer.audioPlayBlocked = false;
  }

  private teardownPeer(playerId: string): void {
    const peer = this.peers.get(playerId);
    if (!peer) return;
    this.teardownPeerConnectionOnly(peer);
    this.teardownPeerWsAudio(peer);
    peer.speaking = false;
    peer.speakingHoldUntil = 0;
    peer.gain = 0;
    peer.inRange = false;
  }

  private readAnalyserRms(analyser: AnalyserNode | null): number {
    if (!analyser) return 0;
    try {
      if (this.vadBuffer.length !== analyser.fftSize) {
        this.vadBuffer = new Uint8Array(analyser.fftSize);
      }
      analyser.getByteTimeDomainData(this.vadBuffer);
      let sumSq = 0;
      for (let i = 0; i < this.vadBuffer.length; i += 2) {
        const v = (this.vadBuffer[i] - 128) / 128;
        sumSq += v * v;
      }
      return Math.sqrt(sumSq / Math.max(1, this.vadBuffer.length / 2));
    } catch {
      return 0;
    }
  }

  private applyGainToPeer(peer: InternalPeerEntry, targetGain: number, pan: number): void {
    const clampedGain = Math.max(0, Math.min(1, targetGain));
    const clampedPan = Math.max(-0.65, Math.min(0.65, pan));
    const shouldBeAudible = clampedGain > 0.01;

    if (!shouldBeAudible) {
      this.stopPeerWsPlayback(peer);
    }
    if (peer.wsGainNode && this.audioCtx && this.audioCtx.state === 'running') {
      try {
        peer.wsGainNode.gain.setTargetAtTime(shouldBeAudible ? clampedGain : 0, this.audioCtx.currentTime, 0.035);
        if (peer.wsPannerNode) {
          peer.wsPannerNode.pan.setTargetAtTime(clampedPan, this.audioCtx.currentTime, 0.035);
        }
      } catch {
        // ignore WebAudio param error
      }
    }

    // Primary audible path: direct <audio> element (works reliably across Chrome & Android WebView)
    if (peer.audioEl) {
      if (peer.gainNode) {
        peer.gainNode.gain.value = 0;
      }
      peer.audioEl.muted = !shouldBeAudible;
      if (shouldBeAudible) {
        const curVol = Number.isFinite(peer.audioEl.volume) ? peer.audioEl.volume : clampedGain;
        const nextVol =
          curVol <= 0.01
            ? clampedGain
            : Math.max(0, Math.min(1, curVol + (clampedGain - curVol) * 0.72));
        peer.audioEl.volume = nextVol;
      } else {
        peer.audioEl.volume = 0;
      }

      if (shouldBeAudible && peer.audioEl.paused && peer.remoteStream) {
        const now = Date.now();
        if (now - peer.lastPlayAttemptAt > 750) {
          peer.lastPlayAttemptAt = now;
          void peer.audioEl
            .play()
            .then(() => {
              peer.audioPlayBlocked = false;
              this.autoplayBlocked = false;
              peer.playbackReady = true;
              if (this.statusMessage?.includes('Toca la pantalla')) {
                this.statusMessage = null;
              }
              this.emitSnapshot();
            })
            .catch((err) => {
              const name =
                err && typeof err === 'object' && 'name' in err
                  ? String((err as { name?: unknown }).name || '')
                  : '';
              if (name === 'NotAllowedError') {
                peer.audioPlayBlocked = true;
                this.autoplayBlocked = true;
                this.statusMessage =
                  'Toca la pantalla o pulsa "Escuchar ON" para activar el audio de voz.';
                this.emitSnapshot(true);
              }
            });
        }
      }
      // Do not depend on audioEl.muted to mark playbackReady so mute/range transitions stay responsive
      peer.playbackReady = Boolean(
        peer.remoteStream &&
          !peer.audioPlayBlocked &&
          (!peer.audioEl.paused || peer.audioEl.readyState >= 2)
      );
      return;
    }

    // Headless / no-DOM fallback: WebAudio GainNode output
    const ctx = this.audioCtx;
    const webAudioRunning = Boolean(ctx && ctx.state === 'running' && peer.gainNode);
    if (webAudioRunning && ctx && peer.gainNode) {
      try {
        if (typeof peer.gainNode.gain.setTargetAtTime === 'function') {
          peer.gainNode.gain.setTargetAtTime(clampedGain, ctx.currentTime, 0.045);
        } else {
          peer.gainNode.gain.value = clampedGain;
        }
        if (peer.pannerNode) {
          if (typeof peer.pannerNode.pan.setTargetAtTime === 'function') {
            peer.pannerNode.pan.setTargetAtTime(clampedPan, ctx.currentTime, 0.045);
          } else {
            peer.pannerNode.pan.value = clampedPan;
          }
        }
      } catch {
        // ignore WebAudio param error
      }
      peer.playbackReady = Boolean(peer.remoteStream);
      return;
    }

    peer.playbackReady = false;
  }

  private stepAudioAndConnections(): void {
    if (this.destroyed || !this.adapter.isRoomConnected() || this.appHiddenOrPaused) {
      this.stopTickLoop();
      return;
    }

    const now = Date.now();
    const localId = this.adapter.getLocalPlayerId();

    // 1. Local mic VAD (lightweight RMS check with hysteresis against background hum)
    if (this.micStatus === 'active' && (this.localStream || this.rawLocalStream)) {
      const rms = this.readAnalyserRms(this.localAnalyser);
      if (isVadSpeechActive(rms, this.localSpeaking || now < this.localSpeakHoldUntil)) {
        this.localSpeakHoldUntil = now + VAD_HOLD_MS;
      }
      const nextLocalSpeaking = now < this.localSpeakHoldUntil;
      if (nextLocalSpeaking !== this.localSpeaking) {
        this.localSpeaking = nextLocalSpeaking;
        this.pushVoiceStateIfChanged(true, nextLocalSpeaking);
      }
    } else if (this.localSpeaking) {
      this.localSpeaking = false;
    }

    // 2. Compute proximity gain & rank peers by distance so we respect MAX_ACTIVE_VOICE_PEERS
    const orderedPeers = Array.from(this.peers.values())
      .map((peer) => {
        const dx = peer.x - this.localActor.x;
        const dy = peer.y - this.localActor.y;
        const dist = Math.hypot(dx, dy);
        const prox = computeProximityGain(dist, this.localActor.onSea, peer.onSea);
        peer.distance = dist;
        peer.context = prox.context;
        peer.inRange = prox.inRange;
        peer.gain = prox.gain;

        const mutedByUser = this.mutedPeers.has(peer.id) || !this.listenOthersEnabled;
        if (peer.connected && !this.hasPeerLiveAudioTrack(peer)) {
          this.syncPeerReceiverTrack(peer);
        }
        const hasLiveAudioTrack = this.hasPeerLiveAudioTrack(peer);
        const pan = computeStereoPan(dx, prox.maxRadius);
        const targetGain =
          !mutedByUser && (peer.micOn || hasLiveAudioTrack || peer.wsFallbackActive) && prox.inRange
            ? prox.gain
            : 0;
        this.applyGainToPeer(peer, targetGain, pan);

        const p2pAudioReady = peer.connected && hasLiveAudioTrack && peer.playbackReady;
        const wsRecentRx = now - peer.wsLastAudioAt <= WS_AUDIO_RECENT_RX_MS;

        if (!mutedByUser && prox.inRange && p2pAudioReady) {
          const remoteRms = this.readAnalyserRms(peer.analyserNode);
          if (isVadSpeechActive(remoteRms, peer.speaking) || peer.remoteSpeakingFlag) {
            peer.speakingHoldUntil = now + VAD_HOLD_MS;
          }
          peer.speaking = now < peer.speakingHoldUntil;
        } else if (!mutedByUser && prox.inRange && peer.wsFallbackActive && wsRecentRx && !peer.audioPlayBlocked) {
          peer.speaking = now < peer.speakingHoldUntil;
        } else {
          peer.speaking = false;
          peer.speakingHoldUntil = 0;
        }

        const tetherLimit = prox.maxRadius * TETHER_MULTIPLIER;
        const wantsConnection =
          !this.mutedPeers.has(peer.id) &&
          (this.micStatus === 'active' || (peer.micOn && this.listenOthersEnabled)) &&
          dist <= tetherLimit;
        return { peer, dist, tetherLimit, wantsConnection };
      })
      .sort((a, b) => a.dist - b.dist);

    // 3. Enforce connection cap, activate WS fallback seamlessly on slow/blocked NAT, and recover P2P
    const turnConfigured = hasTurnServerConfigured();
    const fallbackWaitMs = turnConfigured ? WS_FALLBACK_CONNECT_WAIT_MS : WS_FALLBACK_NO_TURN_WAIT_MS;
    let allowedOpenCount = 0;
    for (const item of orderedPeers) {
      const { peer, dist, tetherLimit, wantsConnection } = item;

      if (peer.pc && !peer.connected) {
        if (
          peer.disconnectedSince > 0 &&
          now - peer.disconnectedSince >= 3500
        ) {
          this.handlePeerFailure(peer);
        } else if (peer.connectingSince > 0) {
          const elapsed = now - peer.connectingSince;
          if (elapsed >= fallbackWaitMs && !peer.wsFallbackActive && peer.inRange) {
            peer.wsFallbackActive = true;
            if (!this.statusMessage) {
              this.statusMessage = turnConfigured
                ? `Enlace P2P lento con ${peer.name}: respaldo de voz por sala (WebSocket) activo.`
                : `Red/NAT sin TURN con ${peer.name}: respaldo de voz por sala (WebSocket) activo.`;
            }
          }
          if (elapsed >= CONNECT_TIMEOUT_MS) {
            this.handlePeerFailure(peer);
          } else if (
            elapsed >= CONNECT_ICE_RESTART_MS &&
            !peer.iceRestarted &&
            peer.pc.signalingState === 'stable' &&
            peer.pc.localDescription &&
            typeof peer.pc.restartIce === 'function'
          ) {
            peer.iceRestarted = true;
            try {
              peer.pc.restartIce();
              void this.triggerPeerOffer(peer);
            } catch {
              // ignore restartIce error
            }
          }
        }
      }

      if (wantsConnection && allowedOpenCount < MAX_ACTIVE_VOICE_PEERS) {
        allowedOpenCount += 1;
        peer.outOfTetherSince = 0;

        if (!peer.pc && localId && now >= peer.retryAfter) {
          const fallbackInitiate =
            peer.micActiveSince > 0 && now - peer.micActiveSince >= 1000;
          const bothMicsOn = this.micStatus === 'active' && peer.micOn;
          const shouldInitiate = bothMicsOn
            ? localId < peer.id || fallbackInitiate
            : this.micStatus === 'active'
              ? true
              : peer.micOn && this.listenOthersEnabled && fallbackInitiate;

          if (shouldInitiate) {
            this.createPeerConnection(peer, true);
          }
        }
      } else {
        if (!peer.inRange || !wantsConnection) {
          peer.wsFallbackActive = false;
          this.stopPeerWsPlayback(peer);
        }
        if (peer.pc) {
          if (!wantsConnection || dist > tetherLimit * 1.15) {
            if (peer.outOfTetherSince === 0) peer.outOfTetherSince = now;
            if (now - peer.outOfTetherSince >= TETHER_GRACE_MS) {
              this.teardownPeer(peer.id);
            }
          } else if (allowedOpenCount >= MAX_ACTIVE_VOICE_PEERS) {
            this.teardownPeer(peer.id);
          }
        }
      }
    }

    this.syncWsFallbackCapture();
    this.emitSnapshot();
  }

  handleVisibilityOrPause(hiddenOrPaused: boolean): void {
    this.appHiddenOrPaused = hiddenOrPaused;
    if (hiddenOrPaused) {
      this.stopTickLoop();
      this.teardownWsFallbackCapture();
      if (this.micStatus === 'active' || this.micStatus === 'requesting') {
        this.stopLocalMicCapture(true);
        this.statusMessage = 'Micrófono pausado automáticamente al ocultar/pausar el juego.';
      }
      if (this.audioCtx && this.audioCtx.state === 'running') {
        void this.audioCtx.suspend().catch(() => {});
      }
      for (const peer of this.peers.values()) {
        this.stopPeerWsPlayback(peer);
        this.applyGainToPeer(peer, 0, 0);
      }
      this.emitSnapshot(true);
    } else {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      this.ensureTickLoop();
      this.syncWsFallbackCapture();
      this.emitSnapshot(true);
    }
  }

  handleRoomDisconnected(): void {
    this.stopTickLoop();
    this.stopLocalMicCapture(false);
    for (const id of Array.from(this.peers.keys())) {
      this.teardownPeer(id);
    }
    this.peers.clear();
    this.noticedFailurePeers.clear();
    this.voiceNetworkErrorPeerId = null;
    this.autoplayBlocked = false;
    if (this.micStatus !== 'permission_denied' && this.micStatus !== 'unavailable') {
      this.micStatus = 'off';
    }
    this.statusMessage = null;
    this.emitSnapshot(true);
  }

  destroy(): void {
    this.destroyed = true;
    this.handleRoomDisconnected();
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleBrowserVisibility);
      window.removeEventListener('pagehide', this.handlePageHide);
      window.removeEventListener('pointerdown', this.handleUserGestureUnlock);
      window.removeEventListener('touchstart', this.handleUserGestureUnlock);
      window.removeEventListener('keydown', this.handleUserGestureUnlock);
      window.removeEventListener('click', this.handleUserGestureUnlock);
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // ignore
      }
      this.audioCtx = null;
    }
  }
}

import { resolveApiUrl } from '../game/netUtils';
import type { SyncEnvelope } from '../hybrid-board-module/core/boardTypes';
import type { HybridSyncState } from '../hybrid-board-module/core/syncState';
import {
  TitanBridgeClient,
  createTitanBridgeClient,
  createTitanBridgePortTransport,
  createTitanBridgeServerTransport,
  validateTitanDiscoveryManifest,
  type TitanBridgeClientOptions,
  type TitanBridgeDiscoveryManifest,
  type TitanCapabilitiesResult,
  type TitanDiscoveryResult,
  type TitanHealthCheckResult,
  type TitanPullBatchParams,
  type TitanPullBatchResult,
  type TitanPushBatchResult,
  type TitanRpcErrorPayload,
  type TitanRpcMethod,
  type TitanRpcMethodSpec,
  type TitanRpcRequestOptions,
  type TitanRpcResponseEnvelope,
  type TitanRuntimeStatusResult,
} from '../hybrid-board-module/adapters/titanBridgeClient';

export {
  TitanBridgeClient,
  createTitanBridgeClient,
  createTitanBridgePortTransport,
  createTitanBridgeServerTransport,
  validateTitanDiscoveryManifest,
  type TitanBridgeClientOptions,
  type TitanBridgeDiscoveryManifest,
  type TitanCapabilitiesResult,
  type TitanDiscoveryResult,
  type TitanHealthCheckResult,
  type TitanPullBatchParams,
  type TitanPullBatchResult,
  type TitanPushBatchResult,
  type TitanRpcErrorPayload,
  type TitanRpcMethod,
  type TitanRpcMethodSpec,
  type TitanRpcRequestOptions,
  type TitanRpcResponseEnvelope,
  type TitanRuntimeStatusResult,
};

export interface TitanLinkUiStatus {
  configured: boolean;
  connected: boolean;
  statusLabel: 'Conectado (HTTP-RPC)' | 'Local / Sin enlace';
  nodeId: string | null;
  latencyMs: number | null;
  route: 'lan' | 'cloud' | 'offline';
  endpointHost: string | null;
  lastSyncAtMs: number | null;
  lastError: string | null;
}

export interface TitanDialogueTaskResult {
  npcReply: string;
  npcNextMood?: string;
  npcReason?: string;
  affinityDelta?: number;
  mentalDelta?: number;
  outcomeNote?: string;
  triggersVegaMarriage?: boolean;
  nextChoices?: Array<{
    toneKind?: string;
    toneLabel?: string;
    playerText?: string;
    npcReply?: string;
    npcNextMood?: string;
    affinityDelta?: number;
    mentalDelta?: number;
    outcomeNote?: string;
  }>;
}

export const TITAN_PROXY_DISCOVERY_PATH = '/api/titan-proxy/discovery';
export const TITAN_PROXY_RPC_PATH = '/api/titan-proxy/rpc';

function readStaticEnvTitanUrl(): string {
  try {
    const raw = import.meta.env.VITE_TITAN_BRIDGE_URL;
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

function readStaticEnvTitanToken(): string {
  try {
    const raw = import.meta.env.VITE_TITAN_BRIDGE_TOKEN;
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

export function sanitizeTitanBaseUrl(rawUrl?: string | null): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim().replace(/^['"]+|['"]+$/g, '').replace(/[/?#\s]+$/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') ? trimmed : '';
  }
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(localhost|127\.0\.0\.1|10\.|192\.168\.)/i.test(trimmed)
      ? `http://${trimmed}`
      : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    // Strip embedded credentials or hash fragments if accidentally pasted
    parsed.username = '';
    parsed.password = '';
    parsed.hash = '';
    return parsed.toString().replace(/[/?#\s]+$/, '');
  } catch {
    return '';
  }
}

export function resolveTitanBridgeUrl(profileUrl?: string | null): string {
  const fromProfile = sanitizeTitanBaseUrl(profileUrl);
  if (fromProfile) return fromProfile;
  return sanitizeTitanBaseUrl(readStaticEnvTitanUrl());
}

export function resolveTitanBridgeToken(): string {
  return readStaticEnvTitanToken();
}

export function shouldUseTitanServerProxy(profileUrl?: string | null): boolean {
  const envUrl = sanitizeTitanBaseUrl(readStaticEnvTitanUrl());
  if (!envUrl) return false;
  const fromProfile = sanitizeTitanBaseUrl(profileUrl);
  return !fromProfile || fromProfile === envUrl;
}

export function syncTitanBridgeClientProfile(
  client: TitanBridgeClient,
  profileUrl?: string | null,
): void {
  const baseUrl = resolveTitanBridgeUrl(profileUrl);
  const useProxy = shouldUseTitanServerProxy(profileUrl);
  client.updateConfig({
    baseUrl: baseUrl || undefined,
    useSameOriginProxy: useProxy,
    discoveryPath: useProxy ? TITAN_PROXY_DISCOVERY_PATH : '/.well-known/titan-bridge',
    rpcPathOverride: useProxy ? TITAN_PROXY_RPC_PATH : undefined,
  });
}

export function formatSafeTitanEndpointHost(rawUrl?: string | null): string | null {
  const clean = sanitizeTitanBaseUrl(rawUrl);
  if (!clean) return null;
  if (clean.startsWith('/')) return clean;
  try {
    const u = new URL(clean);
    return u.host;
  } catch {
    return null;
  }
}

export function createConfiguredTitanBridgeClient(
  overrides: Partial<TitanBridgeClientOptions> & { profileUrl?: string } = {},
): TitanBridgeClient {
  const baseUrl = resolveTitanBridgeUrl(overrides.baseUrl ?? overrides.profileUrl);
  const authToken = overrides.authToken ?? resolveTitanBridgeToken();
  const useProxy =
    overrides.useSameOriginProxy !== undefined
      ? Boolean(overrides.useSameOriginProxy)
      : shouldUseTitanServerProxy(overrides.baseUrl ?? overrides.profileUrl);

  return createTitanBridgeClient({
    discoveryPath: useProxy
      ? TITAN_PROXY_DISCOVERY_PATH
      : overrides.discoveryPath ?? '/.well-known/titan-bridge',
    rpcPathOverride: useProxy ? overrides.rpcPathOverride ?? TITAN_PROXY_RPC_PATH : overrides.rpcPathOverride,
    useSameOriginProxy: useProxy,
    baseUrl: baseUrl || undefined,
    authToken: authToken || undefined,
    clientName: overrides.clientName ?? 'one-pice-game',
    channel: overrides.channel ?? 'auto',
    timeoutMs: overrides.timeoutMs ?? 2000,
    maxRetries: overrides.maxRetries ?? 1,
    discoveryTtlMs: overrides.discoveryTtlMs ?? 30000,
    offlineCooldownMs: overrides.offlineCooldownMs ?? 15000,
    maxCooldownMs: overrides.maxCooldownMs ?? 60000,
    fetchImpl: overrides.fetchImpl,
  });
}

export function getTitanLinkUiStatus(
  client: TitanBridgeClient,
  lastSyncAtMs: number | null = null,
): TitanLinkUiStatus {
  const diag = client.getDiagnostics();
  const connected = Boolean(
    diag.configured && diag.discovered && !diag.inCooldown && diag.activeRoute !== 'offline',
  );
  return {
    configured: diag.configured,
    connected,
    statusLabel: connected ? 'Conectado (HTTP-RPC)' : 'Local / Sin enlace',
    nodeId: diag.nodeId,
    latencyMs: diag.lastLatencyMs,
    route: connected ? diag.activeRoute : 'offline',
    endpointHost: formatSafeTitanEndpointHost(diag.configuredBaseUrl || diag.rpcUrl),
    lastSyncAtMs,
    lastError: diag.configured ? diag.lastError : null,
  };
}

export async function probeAndSyncTitanBridge(
  client: TitanBridgeClient,
  syncState: HybridSyncState,
  stateSnapshot: Record<string, unknown>,
  recentDialogues: Array<{ npcId: string; turns: unknown[] }>,
): Promise<{
  ok: boolean;
  status: TitanLinkUiStatus;
  pushed: number;
  pulled: number;
  latencyMs: number | null;
  message: string;
}> {
  if (!client.isConfigured()) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      try {
        const res = await fetch(resolveApiUrl(TITAN_PROXY_DISCOVERY_PATH), {
          method: 'GET',
          headers: {
            Accept: 'application/json, application/titan+json',
            'X-Titan-Client': 'one-pice-game',
            'X-Titan-Channel': 'auto',
          },
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (res.ok && body && validateTitanDiscoveryManifest(body).valid) {
          client.updateConfig({
            baseUrl: resolveApiUrl('/api/titan-proxy'),
            useSameOriginProxy: true,
            discoveryPath: TITAN_PROXY_DISCOVERY_PATH,
            rpcPathOverride: TITAN_PROXY_RPC_PATH,
          });
        } else {
          return {
            ok: false,
            status: getTitanLinkUiStatus(client, null),
            pushed: 0,
            pulled: 0,
            latencyMs: null,
            message:
              typeof body?.reason === 'string' && body.reason
                ? `${body.reason} · operando en respaldo local.`
                : 'Sin URL de TITÁN configurada (VITE_TITAN_BRIDGE_URL vacía) · operando en respaldo local.',
          };
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return {
        ok: false,
        status: getTitanLinkUiStatus(client, null),
        pushed: 0,
        pulled: 0,
        latencyMs: null,
        message: 'Sin URL de TITÁN configurada (VITE_TITAN_BRIDGE_URL vacía) · operando en respaldo local.',
      };
    }
  }

  const disc = await client.discover(true);
  if (!disc.ok) {
    return {
      ok: false,
      status: getTitanLinkUiStatus(client, null),
      pushed: 0,
      pulled: 0,
      latencyMs: disc.latencyMs || null,
      message: `TITAN sin respuesta (${disc.reason}); respaldo local activo.`,
    };
  }

  const health = await client.healthCheck({ timeoutMs: 2000, maxRetries: 0 });
  if (!health.ok) {
    return {
      ok: false,
      status: getTitanLinkUiStatus(client, null),
      pushed: 0,
      pulled: 0,
      latencyMs: health.latencyMs || null,
      message: health.error?.message ?? 'TITAN health.check sin respuesta; respaldo local activo.',
    };
  }

  await syncState.markEntityPendingSync('player:captain_state', stateSnapshot, 'local', 'realtime');
  if (recentDialogues.length > 0) {
    await syncState.markEntityPendingSync(
      'npc:dialogue_batch',
      { updatedAtMs: Date.now(), dialogues: recentDialogues },
      'local',
      'bulk',
    );
  }

  const flushRes = await client.flushPendingQueue(syncState, { maxBatchSize: 24, includeBulk: true });
  const pullRes = await client.pullAndReconcile(syncState, { limit: 24 });
  const syncAt = Date.now();
  const status = getTitanLinkUiStatus(client, syncAt);

  return {
    ok: true,
    status,
    pushed: flushRes.pushed,
    pulled: pullRes.applied,
    latencyMs: health.latencyMs,
    message: `TITAN HTTP-RPC conectado (${status.nodeId || status.route.toUpperCase()}) · ${health.latencyMs} ms · push=${flushRes.pushed}, pull=${pullRes.applied}`,
  };
}

export async function tryDelegateNpcDialogueToTitan(
  client: TitanBridgeClient,
  payload: Record<string, unknown>,
  timeoutMs = 2000,
): Promise<TitanDialogueTaskResult | null> {
  if (!client.isAvailable()) return null;

  const res = await client.executeTask<Record<string, unknown>, unknown>(
    'npc.dialogue',
    payload,
    { timeoutMs, maxRetries: 0 },
  );
  if (!res.ok || !res.result || typeof res.result !== 'object') {
    return null;
  }

  const raw = res.result as Record<string, unknown>;
  const nested =
    raw.data && typeof raw.data === 'object' ? (raw.data as Record<string, unknown>) : raw;
  const replyRaw = nested.npcReply ?? nested.reply ?? nested.text;
  if (typeof replyRaw !== 'string' || !replyRaw.trim()) {
    return null;
  }

  return {
    npcReply: replyRaw.trim(),
    npcNextMood: typeof nested.npcNextMood === 'string' ? nested.npcNextMood : undefined,
    npcReason: typeof nested.npcReason === 'string' ? nested.npcReason : undefined,
    affinityDelta: typeof nested.affinityDelta === 'number' ? nested.affinityDelta : undefined,
    mentalDelta: typeof nested.mentalDelta === 'number' ? nested.mentalDelta : undefined,
    outcomeNote: typeof nested.outcomeNote === 'string' ? nested.outcomeNote : undefined,
    triggersVegaMarriage:
      typeof nested.triggersVegaMarriage === 'boolean' ? nested.triggersVegaMarriage : undefined,
    nextChoices: Array.isArray(nested.nextChoices)
      ? (nested.nextChoices as TitanDialogueTaskResult['nextChoices'])
      : undefined,
  };
}

export async function pullRecentTitanEnvelopes<T = unknown>(
  client: TitanBridgeClient,
  syncState: HybridSyncState,
  limit = 20,
): Promise<SyncEnvelope<T>[]> {
  if (!client.isAvailable()) return [];
  const res = await client.pullAndReconcile<T>(syncState, { limit });
  return res.ok ? res.envelopes : [];
}

import {
  isKnownServerReachable,
  notifyServerReachable,
  resolveApiUrl,
} from '../../game/netUtils';
import type {
  FlushResult,
  OutboxRecord,
  SyncEnvelope,
} from '../core/boardTypes';
import type { HybridSyncState } from '../core/syncState';
import type {
  TitanActiveRoute,
  TitanBridgeConfig,
  TitanPortExchangeResult,
  TitanPortProbeResult,
  TitanPortTransport,
} from './titanExternalPort';
import type { ServerTransportClient } from './titanServerAdapter';

export type StandardTitanRpcMethod =
  | 'health.check'
  | 'sync.pushBatch'
  | 'sync.pullBatch'
  | 'runtime.capabilities'
  | 'runtime.status'
  | 'tasks.execute';

export type TitanRpcMethod = StandardTitanRpcMethod | (string & {});

export interface TitanRpcMethodSpec {
  method: TitanRpcMethod;
  description: string;
  idempotent: boolean;
}

export interface TitanBridgeDiscoveryManifest {
  service: 'titan-bridge';
  vendor?: string;
  bridge?: string;
  titan?: boolean;
  nodeId?: string;
  version?: string;
  protocol: string;
  rpcEndpoint: string;
  channel?: 'lan' | 'cloud';
  capabilities?: string[];
  methods?: string[];
}

export interface TitanDiscoveryResult {
  ok: boolean;
  discovered: boolean;
  manifest: TitanBridgeDiscoveryManifest | null;
  rpcUrl: string | null;
  activeRoute: TitanActiveRoute;
  latencyMs: number;
  reason: string;
  fromCache: boolean;
}

export interface TitanRpcRequestOptions {
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  skipDiscoveryCache?: boolean;
  channel?: 'lan' | 'cloud' | 'auto';
  authToken?: string;
}

export interface TitanRpcErrorPayload {
  code: number;
  message: string;
  data?: unknown;
}

export interface TitanRpcResponseEnvelope<TResult = unknown> {
  ok: boolean;
  method: string;
  id: string;
  result?: TResult;
  error?: TitanRpcErrorPayload;
  latencyMs: number;
  attempts: number;
  route: TitanActiveRoute;
  httpStatus?: number;
  bytesSent: number;
  bytesReceived: number;
}

export interface TitanHealthCheckResult {
  ok: boolean;
  service?: string;
  nodeId?: string;
  uptimeSec?: number;
  timestampMs?: number;
}

export interface TitanCapabilitiesResult {
  service?: string;
  methods?: string[];
  features?: string[];
  maxBatchSize?: number;
}

export interface TitanRuntimeStatusResult {
  ready: boolean;
  cpuLoadPct?: number;
  memoryFreeMb?: number;
  activeWorkers?: number;
  queueDepth?: number;
}

export interface TitanPullBatchParams {
  sinceRevision?: number;
  sinceMs?: number;
  entityIds?: string[];
  limit?: number;
}

export interface TitanPullBatchResult<T = unknown> {
  envelopes: SyncEnvelope<T>[];
  nextRevision?: number;
  serverTimeMs?: number;
}

export interface TitanPushBatchResult {
  acknowledgedIds: string[];
  rejectedIds?: string[];
  conflicts?: Array<{ entityId: string; serverRevision: number }>;
}

export interface TitanBridgeClientOptions {
  discoveryPath?: string;
  rpcPathOverride?: string;
  useSameOriginProxy?: boolean;
  baseUrl?: string;
  authToken?: string;
  clientName?: string;
  channel?: 'auto' | 'lan' | 'cloud';
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  discoveryTtlMs?: number;
  offlineCooldownMs?: number;
  maxCooldownMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_RPC_METHODS: TitanRpcMethodSpec[] = [
  { method: 'health.check', description: 'TITAN node liveness & latency check', idempotent: true },
  { method: 'sync.pushBatch', description: 'Push local Outbox batch to TITAN', idempotent: true },
  { method: 'sync.pullBatch', description: 'Pull updated state envelopes from TITAN', idempotent: true },
  { method: 'runtime.capabilities', description: 'Query supported TITAN bridge features', idempotent: true },
  { method: 'runtime.status', description: 'Query TITAN host/runtime resource status', idempotent: true },
  { method: 'tasks.execute', description: 'Execute remote workload task on TITAN', idempotent: false },
];

const TRANSIENT_HTTP_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

function nowPerfMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function estimateBytes(value: unknown): number {
  try {
    return JSON.stringify(value).length * 2;
  } catch {
    return 64;
  }
}

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isSafeHttpOrRelativeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const u = new URL(trimmed);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function resolveAgainstBase(target: string, baseUrl?: string): string {
  const cleanTarget = target.trim().replace(/\?+$/, '');
  if (!baseUrl) return cleanTarget.startsWith('/') ? resolveApiUrl(cleanTarget) : cleanTarget;
  try {
    if (cleanTarget.startsWith('http://') || cleanTarget.startsWith('https://')) {
      return cleanTarget;
    }
    const cleanBase = baseUrl.trim().replace(/[/?#\s]+$/, '');
    if (cleanTarget.startsWith('/')) {
      if (cleanBase.startsWith('http://') || cleanBase.startsWith('https://')) {
        return new URL(cleanTarget, cleanBase).toString().replace(/\?+$/, '');
      }
      return `${cleanBase}${cleanTarget}`;
    }
    return `${cleanBase}/${cleanTarget}`;
  } catch {
    return cleanTarget;
  }
}

function inferRouteFromEndpoint(url: string, manifestChannel?: string, fallbackChannel?: string): TitanActiveRoute {
  if (manifestChannel === 'lan' || fallbackChannel === 'lan') return 'lan';
  if (manifestChannel === 'cloud' || fallbackChannel === 'cloud') return 'cloud';
  const low = url.toLowerCase();
  if (
    low.includes('127.0.0.1') ||
    low.includes('localhost') ||
    low.includes('192.168.') ||
    low.includes('10.') ||
    low.includes('.local')
  ) {
    return 'lan';
  }
  return 'cloud';
}

export function validateTitanDiscoveryManifest(
  raw: unknown,
): { valid: true; manifest: TitanBridgeDiscoveryManifest } | { valid: false; reason: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, reason: 'El manifiesto de descubrimiento no es un objeto JSON válido.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.service !== 'titan-bridge') {
    return { valid: false, reason: 'El endpoint no declara service="titan-bridge".' };
  }
  const hasTitanIdentity =
    obj.titan === true ||
    String(obj.vendor || '').trim().toUpperCase() === 'TITAN' ||
    String(obj.bridge || '').trim().toUpperCase() === 'TITAN';
  if (!hasTitanIdentity) {
    return { valid: false, reason: 'Manifiesto rechazado: falta firma de pertenencia a TITAN.' };
  }
  if (typeof obj.protocol !== 'string' || !obj.protocol.trim()) {
    return { valid: false, reason: 'Manifiesto inválido: protocol ausente.' };
  }
  const protocolNorm = obj.protocol.trim().toLowerCase();
  if (
    !protocolNorm.includes('http-rpc') &&
    !protocolNorm.includes('json-rpc') &&
    !protocolNorm.includes('titan')
  ) {
    return { valid: false, reason: `Protocolo no compatible: ${obj.protocol}` };
  }
  const resolvedRpcEndpoint =
    typeof obj.rpcEndpoint === 'string' && obj.rpcEndpoint.trim()
      ? obj.rpcEndpoint.trim()
      : '/api/titan/bridge/rpc';
  if (!isSafeHttpOrRelativeUrl(resolvedRpcEndpoint)) {
    return { valid: false, reason: 'Manifiesto inválido: rpcEndpoint no es una URL HTTP(S) o ruta segura.' };
  }

  return {
    valid: true,
    manifest: {
      service: 'titan-bridge',
      vendor: typeof obj.vendor === 'string' ? obj.vendor : undefined,
      bridge: typeof obj.bridge === 'string' ? obj.bridge : undefined,
      titan: typeof obj.titan === 'boolean' ? obj.titan : undefined,
      nodeId: typeof obj.nodeId === 'string' ? obj.nodeId : undefined,
      version: typeof obj.version === 'string' ? obj.version : undefined,
      protocol: obj.protocol.trim(),
      rpcEndpoint: resolvedRpcEndpoint,
      channel: obj.channel === 'lan' || obj.channel === 'cloud' ? obj.channel : undefined,
      capabilities: Array.isArray(obj.capabilities)
        ? obj.capabilities.filter((x): x is string => typeof x === 'string')
        : undefined,
      methods: Array.isArray(obj.methods)
        ? obj.methods.filter((x): x is string => typeof x === 'string')
        : undefined,
    },
  };
}

function isBrowserOffline(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    navigator.onLine === false &&
    !isKnownServerReachable(30_000)
  );
}

function isTransientNetworkError(err: unknown): boolean {
  if (!err) return true;
  if (err instanceof Error) {
    if (err.name === 'AbortError' || err.name === 'TypeError') return true;
    const msg = err.message.toLowerCase();
    return msg.includes('network') || msg.includes('fetch') || msg.includes('timeout') || msg.includes('abort');
  }
  return true;
}

export class TitanBridgeClient {
  private options: Required<
    Pick<
      TitanBridgeClientOptions,
      | 'discoveryPath'
      | 'channel'
      | 'timeoutMs'
      | 'maxRetries'
      | 'retryBaseDelayMs'
      | 'discoveryTtlMs'
      | 'offlineCooldownMs'
      | 'maxCooldownMs'
    >
  > & {
    rpcPathOverride?: string;
    useSameOriginProxy: boolean;
    baseUrl?: string;
    authToken?: string;
    clientName: string;
    fetchImpl?: typeof fetch;
  };

  private methodRegistry = new Map<string, TitanRpcMethodSpec>();
  private cachedManifest: TitanBridgeDiscoveryManifest | null = null;
  private cachedRpcUrl: string | null = null;
  private cachedRoute: TitanActiveRoute = 'offline';
  private cacheExpiresAtMs = 0;
  private cooldownUntilMs = 0;
  private consecutiveFailures = 0;
  private inflightDiscovery: Promise<TitanDiscoveryResult> | null = null;
  private inflightFlush: Promise<FlushResult> | null = null;
  private rpcSeq = 0;
  private lastError: string | null = null;
  private lastLatencyMs: number | null = null;

  constructor(options: TitanBridgeClientOptions = {}) {
    this.options = {
      discoveryPath: options.discoveryPath?.trim() || '/.well-known/titan-bridge',
      rpcPathOverride: options.rpcPathOverride?.trim() || undefined,
      useSameOriginProxy: Boolean(options.useSameOriginProxy),
      baseUrl: options.baseUrl?.trim() || undefined,
      authToken: options.authToken?.trim() || undefined,
      clientName: options.clientName?.trim() || 'one-pice-game',
      channel: options.channel ?? 'auto',
      timeoutMs: Math.max(400, Math.min(20000, options.timeoutMs ?? 2000)),
      maxRetries: Math.max(0, Math.min(4, options.maxRetries ?? 1)),
      retryBaseDelayMs: Math.max(80, Math.min(2000, options.retryBaseDelayMs ?? 180)),
      discoveryTtlMs: Math.max(2000, options.discoveryTtlMs ?? 30000),
      offlineCooldownMs: Math.max(2000, options.offlineCooldownMs ?? 15000),
      maxCooldownMs: Math.max(5000, options.maxCooldownMs ?? 60000),
      fetchImpl: options.fetchImpl,
    };

    for (const spec of DEFAULT_RPC_METHODS) {
      this.methodRegistry.set(spec.method, spec);
    }
  }

  registerMethod(spec: TitanRpcMethodSpec): void {
    this.methodRegistry.set(spec.method, spec);
  }

  getRegisteredMethods(): TitanRpcMethodSpec[] {
    return Array.from(this.methodRegistry.values());
  }

  isConfigured(): boolean {
    return Boolean(this.options.baseUrl && isSafeHttpOrRelativeUrl(this.options.baseUrl));
  }

  isUsingSameOriginProxy(): boolean {
    return this.options.useSameOriginProxy;
  }

  updateConfig(partial: Partial<TitanBridgeClientOptions>): void {
    const baseChanged = partial.baseUrl !== undefined && partial.baseUrl.trim() !== (this.options.baseUrl ?? '');
    const pathChanged =
      partial.discoveryPath !== undefined && partial.discoveryPath.trim() !== this.options.discoveryPath;
    const proxyChanged =
      partial.useSameOriginProxy !== undefined &&
      Boolean(partial.useSameOriginProxy) !== this.options.useSameOriginProxy;

    if (partial.discoveryPath !== undefined) {
      this.options.discoveryPath = partial.discoveryPath.trim() || '/.well-known/titan-bridge';
    }
    if (partial.rpcPathOverride !== undefined) {
      this.options.rpcPathOverride = partial.rpcPathOverride.trim() || undefined;
    }
    if (partial.useSameOriginProxy !== undefined) {
      this.options.useSameOriginProxy = Boolean(partial.useSameOriginProxy);
    }
    if (partial.baseUrl !== undefined) {
      this.options.baseUrl = partial.baseUrl.trim() || undefined;
    }
    if (partial.authToken !== undefined) {
      this.options.authToken = partial.authToken.trim() || undefined;
    }
    if (partial.clientName !== undefined) {
      this.options.clientName = partial.clientName.trim() || 'one-pice-game';
    }
    if (partial.channel !== undefined) {
      this.options.channel = partial.channel;
    }
    if (partial.timeoutMs !== undefined) {
      this.options.timeoutMs = Math.max(400, Math.min(20000, partial.timeoutMs));
    }
    if (partial.maxRetries !== undefined) {
      this.options.maxRetries = Math.max(0, Math.min(4, partial.maxRetries));
    }

    if (baseChanged || pathChanged || proxyChanged) {
      this.invalidateDiscovery();
    }
  }

  invalidateDiscovery(): void {
    this.cachedManifest = null;
    this.cachedRpcUrl = null;
    this.cachedRoute = 'offline';
    this.cacheExpiresAtMs = 0;
    this.cooldownUntilMs = 0;
    this.consecutiveFailures = 0;
  }

  isInCooldown(): boolean {
    return Date.now() < this.cooldownUntilMs;
  }

  isAvailable(): boolean {
    return Boolean(
      this.isConfigured() &&
        this.cachedManifest &&
        this.cachedRpcUrl &&
        Date.now() < this.cacheExpiresAtMs &&
        !this.isInCooldown(),
    );
  }

  getDiagnostics(): {
    configured: boolean;
    configuredBaseUrl: string | null;
    discovered: boolean;
    activeRoute: TitanActiveRoute;
    rpcUrl: string | null;
    nodeId: string | null;
    inCooldown: boolean;
    cooldownRemainingMs: number;
    consecutiveFailures: number;
    lastLatencyMs: number | null;
    lastError: string | null;
  } {
    const now = Date.now();
    return {
      configured: this.isConfigured(),
      configuredBaseUrl: this.options.baseUrl ?? null,
      discovered: Boolean(this.cachedManifest && now < this.cacheExpiresAtMs),
      activeRoute: this.cachedRoute,
      rpcUrl: this.cachedRpcUrl,
      nodeId: this.cachedManifest?.nodeId ?? null,
      inCooldown: now < this.cooldownUntilMs,
      cooldownRemainingMs: Math.max(0, this.cooldownUntilMs - now),
      consecutiveFailures: this.consecutiveFailures,
      lastLatencyMs: this.lastLatencyMs,
      lastError: this.lastError,
    };
  }

  private getFetchFn(): typeof fetch | null {
    if (this.options.fetchImpl) return this.options.fetchImpl;
    if (typeof fetch === 'function') return fetch.bind(globalThis);
    return null;
  }

  private scheduleCooldown(reason: string): void {
    this.consecutiveFailures += 1;
    const exp = Math.min(4, Math.max(0, this.consecutiveFailures - 1));
    const cooldownMs = Math.min(
      this.options.maxCooldownMs,
      this.options.offlineCooldownMs * Math.pow(2, exp),
    );
    this.cooldownUntilMs = Date.now() + cooldownMs;
    this.cachedManifest = null;
    this.cachedRpcUrl = null;
    this.cachedRoute = 'offline';
    this.cacheExpiresAtMs = 0;
    this.lastError = reason;
  }

  async discover(force = false): Promise<TitanDiscoveryResult> {
    if (!this.options.baseUrl) {
      const reason = 'Sin URL de TITÁN configurada (VITE_TITAN_BRIDGE_URL vacía); usando respaldo local.';
      this.cachedManifest = null;
      this.cachedRpcUrl = null;
      this.cachedRoute = 'offline';
      this.cacheExpiresAtMs = 0;
      this.lastLatencyMs = null;
      this.lastError = null;
      return {
        ok: false,
        discovered: false,
        manifest: null,
        rpcUrl: null,
        activeRoute: 'offline',
        latencyMs: 0,
        reason,
        fromCache: false,
      };
    }

    const now = Date.now();
    if (!force && this.cachedManifest && this.cachedRpcUrl && now < this.cacheExpiresAtMs) {
      return {
        ok: true,
        discovered: true,
        manifest: this.cachedManifest,
        rpcUrl: this.cachedRpcUrl,
        activeRoute: this.cachedRoute,
        latencyMs: this.lastLatencyMs ?? 1,
        reason: 'Manifiesto TITAN obtenido desde caché local.',
        fromCache: true,
      };
    }

    if (!force && now < this.cooldownUntilMs) {
      return {
        ok: false,
        discovered: false,
        manifest: null,
        rpcUrl: null,
        activeRoute: 'offline',
        latencyMs: 0,
        reason: this.lastError ?? 'TITAN en enfriamiento tras desconexión previa.',
        fromCache: true,
      };
    }

    if (isBrowserOffline()) {
      const reason = 'Navegador sin conexión de red; descubrimiento TITAN omitido.';
      this.lastError = reason;
      return {
        ok: false,
        discovered: false,
        manifest: null,
        rpcUrl: null,
        activeRoute: 'offline',
        latencyMs: 0,
        reason,
        fromCache: false,
      };
    }

    if (this.inflightDiscovery) {
      return this.inflightDiscovery;
    }

    const fetchFn = this.getFetchFn();
    if (!fetchFn) {
      return {
        ok: false,
        discovered: false,
        manifest: null,
        rpcUrl: null,
        activeRoute: 'offline',
        latencyMs: 0,
        reason: 'Fetch API no disponible en este entorno.',
        fromCache: false,
      };
    }

    const discoveryUrl = this.options.useSameOriginProxy
      ? resolveApiUrl(this.options.discoveryPath)
      : resolveAgainstBase(this.options.discoveryPath, this.options.baseUrl);
    if (!isSafeHttpOrRelativeUrl(discoveryUrl)) {
      return {
        ok: false,
        discovered: false,
        manifest: null,
        rpcUrl: null,
        activeRoute: 'offline',
        latencyMs: 0,
        reason: 'Ruta de descubrimiento /.well-known/titan-bridge inválida.',
        fromCache: false,
      };
    }

    this.inflightDiscovery = (async (): Promise<TitanDiscoveryResult> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);
      const t0 = nowPerfMs();

      try {
        const headers: Record<string, string> = {
          Accept: 'application/json, application/titan+json',
          'X-Titan-Client': this.options.clientName,
          'X-Titan-Channel': this.options.channel,
        };
        if (this.options.authToken) {
          headers.Authorization = `Bearer ${this.options.authToken}`;
        }

        const res = await fetchFn(discoveryUrl, {
          method: 'GET',
          headers,
          cache: 'no-store',
          signal: controller.signal,
        });
        const latencyMs = Number(Math.max(0.1, nowPerfMs() - t0).toFixed(1));
        this.lastLatencyMs = latencyMs;

        if (!res.ok) {
          const reason = `/.well-known/titan-bridge respondió HTTP ${res.status}`;
          this.scheduleCooldown(reason);
          return {
            ok: false,
            discovered: false,
            manifest: null,
            rpcUrl: null,
            activeRoute: 'offline',
            latencyMs,
            reason,
            fromCache: false,
          };
        }

        const ctype = (res.headers.get('content-type') || '').toLowerCase();
        if (!ctype.includes('json')) {
          const reason = `Respuesta de descubrimiento no-JSON (${ctype || 'sin content-type'}); descartado fallback HTML.`;
          this.scheduleCooldown(reason);
          return {
            ok: false,
            discovered: false,
            manifest: null,
            rpcUrl: null,
            activeRoute: 'offline',
            latencyMs,
            reason,
            fromCache: false,
          };
        }

        const text = await res.text();
        let parsed: unknown;
        try {
          parsed = text ? JSON.parse(text) : null;
        } catch {
          const reason = 'JSON malformado en /.well-known/titan-bridge';
          this.scheduleCooldown(reason);
          return {
            ok: false,
            discovered: false,
            manifest: null,
            rpcUrl: null,
            activeRoute: 'offline',
            latencyMs,
            reason,
            fromCache: false,
          };
        }

        const checked = validateTitanDiscoveryManifest(parsed);
        if (!checked.valid) {
          this.scheduleCooldown(checked.reason);
          return {
            ok: false,
            discovered: false,
            manifest: null,
            rpcUrl: null,
            activeRoute: 'offline',
            latencyMs,
            reason: checked.reason,
            fromCache: false,
          };
        }

        const rpcUrl = this.options.useSameOriginProxy
          ? resolveApiUrl(this.options.rpcPathOverride || '/api/titan-proxy/rpc')
          : resolveAgainstBase(checked.manifest.rpcEndpoint, this.options.baseUrl);
        if (!isSafeHttpOrRelativeUrl(rpcUrl)) {
          const reason = 'rpcEndpoint resuelto fuera de esquema seguro HTTP(S)/relativo.';
          this.scheduleCooldown(reason);
          return {
            ok: false,
            discovered: false,
            manifest: null,
            rpcUrl: null,
            activeRoute: 'offline',
            latencyMs,
            reason,
            fromCache: false,
          };
        }

        const route = inferRouteFromEndpoint(
          this.options.baseUrl || rpcUrl,
          checked.manifest.channel,
          this.options.channel,
        );
        this.cachedManifest = checked.manifest;
        this.cachedRpcUrl = rpcUrl;
        this.cachedRoute = route;
        this.cacheExpiresAtMs = Date.now() + this.options.discoveryTtlMs;
        this.cooldownUntilMs = 0;
        this.consecutiveFailures = 0;
        this.lastError = null;
        notifyServerReachable(true);

        return {
          ok: true,
          discovered: true,
          manifest: checked.manifest,
          rpcUrl,
          activeRoute: route,
          latencyMs,
          reason: `TITAN descubierto (${checked.manifest.nodeId ?? route.toUpperCase()}) en ${latencyMs} ms`,
          fromCache: false,
        };
      } catch (err) {
        const latencyMs = Number(Math.max(0.1, nowPerfMs() - t0).toFixed(1));
        const msg = err instanceof Error ? err.message : 'Error de red descubriendo TITAN';
        this.scheduleCooldown(msg);
        return {
          ok: false,
          discovered: false,
          manifest: null,
          rpcUrl: null,
          activeRoute: 'offline',
          latencyMs,
          reason: msg,
          fromCache: false,
        };
      } finally {
        clearTimeout(timer);
        this.inflightDiscovery = null;
      }
    })();

    return this.inflightDiscovery;
  }

  async call<TParams = Record<string, unknown>, TResult = unknown>(
    method: TitanRpcMethod,
    params?: TParams,
    options: TitanRpcRequestOptions = {},
  ): Promise<TitanRpcResponseEnvelope<TResult>> {
    this.rpcSeq += 1;
    const reqId = `titan-${Date.now()}-${this.rpcSeq}`;
    const timeoutMs = Math.max(400, Math.min(20000, options.timeoutMs ?? this.options.timeoutMs));
    const maxRetries = Math.max(0, Math.min(4, options.maxRetries ?? this.options.maxRetries));
    const baseDelay = Math.max(50, options.retryBaseDelayMs ?? this.options.retryBaseDelayMs);

    const requestBody = {
      jsonrpc: '2.0' as const,
      id: reqId,
      method,
      params: params ?? {},
    };
    const bytesSent = estimateBytes(requestBody);

    if (isBrowserOffline()) {
      return {
        ok: false,
        method,
        id: reqId,
        error: { code: -32001, message: 'Sin conexión de red local (navigator.onLine=false)' },
        latencyMs: 0,
        attempts: 0,
        route: 'offline',
        bytesSent,
        bytesReceived: 0,
      };
    }

    const discovery = await this.discover(Boolean(options.skipDiscoveryCache));
    if (!discovery.ok || !discovery.rpcUrl) {
      return {
        ok: false,
        method,
        id: reqId,
        error: { code: -32002, message: discovery.reason },
        latencyMs: discovery.latencyMs,
        attempts: 0,
        route: 'offline',
        bytesSent,
        bytesReceived: 0,
      };
    }

    if (
      discovery.manifest?.methods &&
      discovery.manifest.methods.length > 0 &&
      !discovery.manifest.methods.includes(method)
    ) {
      return {
        ok: false,
        method,
        id: reqId,
        error: { code: -32601, message: `Método RPC ${method} no soportado por el nodo TITAN activo` },
        latencyMs: 0,
        attempts: 0,
        route: discovery.activeRoute,
        bytesSent,
        bytesReceived: 0,
      };
    }

    const fetchFn = this.getFetchFn();
    if (!fetchFn) {
      return {
        ok: false,
        method,
        id: reqId,
        error: { code: -32003, message: 'Fetch API no disponible' },
        latencyMs: 0,
        attempts: 0,
        route: 'offline',
        bytesSent,
        bytesReceived: 0,
      };
    }

    const rpcUrl = discovery.rpcUrl;
    const authToken = options.authToken ?? this.options.authToken;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Titan-Client': this.options.clientName,
      'X-Titan-Channel': options.channel ?? this.options.channel,
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    let lastErr: TitanRpcErrorPayload = { code: -32000, message: 'Error desconocido RPC TITAN' };
    let lastHttpStatus: number | undefined;
    let totalAttempts = 0;
    const tOverallStart = nowPerfMs();

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      totalAttempts += 1;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetchFn(rpcUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });
        lastHttpStatus = res.status;
        const text = await res.text();
        const bytesReceived = text.length * 2;
        const ctype = (res.headers.get('content-type') || '').toLowerCase();

        if (!res.ok) {
          lastErr = {
            code: -32000 - res.status,
            message: `HTTP ${res.status} en RPC ${method}`,
          };
          if (TRANSIENT_HTTP_STATUSES.has(res.status) && attempt < maxRetries) {
            await sleepMs(baseDelay * Math.pow(2, attempt) + Math.floor(Math.random() * 45));
            continue;
          }
          if (res.status >= 500) {
            this.scheduleCooldown(lastErr.message);
          }
          return {
            ok: false,
            method,
            id: reqId,
            error: lastErr,
            latencyMs: Number(Math.max(0.1, nowPerfMs() - tOverallStart).toFixed(1)),
            attempts: totalAttempts,
            route: 'offline',
            httpStatus: res.status,
            bytesSent,
            bytesReceived,
          };
        }

        if (!ctype.includes('json')) {
          lastErr = {
            code: -32700,
            message: `Respuesta RPC no-JSON desde ${rpcUrl}`,
          };
          this.scheduleCooldown(lastErr.message);
          return {
            ok: false,
            method,
            id: reqId,
            error: lastErr,
            latencyMs: Number(Math.max(0.1, nowPerfMs() - tOverallStart).toFixed(1)),
            attempts: totalAttempts,
            route: 'offline',
            httpStatus: res.status,
            bytesSent,
            bytesReceived,
          };
        }

        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(text) as Record<string, unknown>;
        } catch {
          lastErr = { code: -32700, message: 'JSON-RPC malformado en respuesta TITAN' };
          return {
            ok: false,
            method,
            id: reqId,
            error: lastErr,
            latencyMs: Number(Math.max(0.1, nowPerfMs() - tOverallStart).toFixed(1)),
            attempts: totalAttempts,
            route: 'offline',
            httpStatus: res.status,
            bytesSent,
            bytesReceived,
          };
        }

        const latencyMs = Number(Math.max(0.1, nowPerfMs() - tOverallStart).toFixed(1));
        this.lastLatencyMs = latencyMs;

        if (parsed.error && typeof parsed.error === 'object') {
          const errObj = parsed.error as Record<string, unknown>;
          const rpcErr: TitanRpcErrorPayload = {
            code: typeof errObj.code === 'number' ? errObj.code : -32000,
            message: typeof errObj.message === 'string' ? errObj.message : 'Error RPC TITAN',
            data: errObj.data,
          };
          return {
            ok: false,
            method,
            id: reqId,
            error: rpcErr,
            latencyMs,
            attempts: totalAttempts,
            route: discovery.activeRoute,
            httpStatus: res.status,
            bytesSent,
            bytesReceived,
          };
        }

        const result = ('result' in parsed ? parsed.result : parsed) as TResult;
        this.lastError = null;
        return {
          ok: true,
          method,
          id: reqId,
          result,
          latencyMs,
          attempts: totalAttempts,
          route: discovery.activeRoute,
          httpStatus: res.status,
          bytesSent,
          bytesReceived,
        };
      } catch (err) {
        lastErr = {
          code: err instanceof Error && err.name === 'AbortError' ? -32004 : -32005,
          message: err instanceof Error ? err.message : 'Error de transporte HTTP-RPC TITAN',
        };
        if (isTransientNetworkError(err) && !isBrowserOffline() && attempt < maxRetries) {
          await sleepMs(baseDelay * Math.pow(2, attempt) + Math.floor(Math.random() * 45));
          continue;
        }
        this.scheduleCooldown(lastErr.message);
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    return {
      ok: false,
      method,
      id: reqId,
      error: lastErr,
      latencyMs: Number(Math.max(0.1, nowPerfMs() - tOverallStart).toFixed(1)),
      attempts: totalAttempts,
      route: 'offline',
      httpStatus: lastHttpStatus,
      bytesSent,
      bytesReceived: 0,
    };
  }

  healthCheck(options?: TitanRpcRequestOptions): Promise<TitanRpcResponseEnvelope<TitanHealthCheckResult>> {
    return this.call<{ client: string; ts: number }, TitanHealthCheckResult>(
      'health.check',
      { client: this.options.clientName, ts: Date.now() },
      options,
    );
  }

  pushBatch(
    records: OutboxRecord[],
    options?: TitanRpcRequestOptions,
  ): Promise<TitanRpcResponseEnvelope<TitanPushBatchResult>> {
    return this.call<{ records: OutboxRecord[]; sentAtMs: number }, TitanPushBatchResult>(
      'sync.pushBatch',
      { records, sentAtMs: Date.now() },
      options,
    );
  }

  pullBatch<T = unknown>(
    params: TitanPullBatchParams = {},
    options?: TitanRpcRequestOptions,
  ): Promise<TitanRpcResponseEnvelope<TitanPullBatchResult<T>>> {
    return this.call<TitanPullBatchParams, TitanPullBatchResult<T>>('sync.pullBatch', params, options);
  }

  getCapabilities(
    options?: TitanRpcRequestOptions,
  ): Promise<TitanRpcResponseEnvelope<TitanCapabilitiesResult>> {
    return this.call<Record<string, never>, TitanCapabilitiesResult>('runtime.capabilities', {}, options);
  }

  getStatus(
    options?: TitanRpcRequestOptions,
  ): Promise<TitanRpcResponseEnvelope<TitanRuntimeStatusResult>> {
    return this.call<Record<string, never>, TitanRuntimeStatusResult>('runtime.status', {}, options);
  }

  executeTask<TPayload = unknown, TResult = unknown>(
    task: string,
    payload: TPayload,
    options?: TitanRpcRequestOptions,
  ): Promise<TitanRpcResponseEnvelope<TResult>> {
    return this.call<{ task: string; payload: TPayload; clientTimeMs: number }, TResult>(
      'tasks.execute',
      { task, payload, clientTimeMs: Date.now() },
      options,
    );
  }

  /**
   * Queues a state change in local durable Outbox first, then flushes in background
   * ONLY if TITAN is currently reachable (never blocks frame loop, never fakes success).
   */
  async enqueueAndSync<T>(
    syncState: HybridSyncState,
    entityId: string,
    payload: T,
    opts?: { priority?: 'realtime' | 'bulk'; tryFlushNow?: boolean },
  ): Promise<{ envelope: SyncEnvelope<T>; pendingCount: number; pushedNow: number }> {
    const record = await syncState.markEntityPendingSync(
      entityId,
      payload,
      'local',
      opts?.priority ?? 'bulk',
    );
    if (!opts?.tryFlushNow || isBrowserOffline() || this.isInCooldown()) {
      return {
        envelope: record.envelope,
        pendingCount: syncState.getPendingCount(),
        pushedNow: 0,
      };
    }

    const flushRes = await this.flushPendingQueue(syncState, { maxBatchSize: 16, includeBulk: true });
    return {
      envelope: record.envelope,
      pendingCount: flushRes.remaining,
      pushedNow: flushRes.pushed,
    };
  }

  async flushPendingQueue(
    syncState: HybridSyncState,
    options?: { maxBatchSize?: number; includeBulk?: boolean; forceDiscovery?: boolean },
  ): Promise<FlushResult> {
    await syncState.hydrate();
    if (syncState.getPendingCount() === 0) {
      return {
        pushed: 0,
        remaining: 0,
        conflictsDetected: 0,
        acknowledgedIds: [],
        errors: [],
      };
    }

    if (this.inflightFlush) {
      return this.inflightFlush;
    }

    this.inflightFlush = (async (): Promise<FlushResult> => {
      const disc = await this.discover(Boolean(options?.forceDiscovery));
      if (!disc.ok) {
        return {
          pushed: 0,
          remaining: syncState.getPendingCount(),
          conflictsDetected: 0,
          acknowledgedIds: [],
          errors: [disc.reason],
        };
      }

      return syncState.flushOutbox(
        async (batch) => {
          const res = await this.pushBatch(batch);
          if (!res.ok) {
            throw new Error(res.error?.message ?? 'TITAN sync.pushBatch falló');
          }
          return {
            acknowledgedIds: Array.isArray(res.result?.acknowledgedIds)
              ? res.result.acknowledgedIds
              : [],
          };
        },
        {
          maxBatchSize: options?.maxBatchSize ?? 24,
          includeBulk: options?.includeBulk ?? true,
        },
      );
    })();

    try {
      return await this.inflightFlush;
    } finally {
      this.inflightFlush = null;
    }
  }

  async pullAndReconcile<T = unknown>(
    syncState: HybridSyncState,
    params: TitanPullBatchParams = {},
  ): Promise<{ ok: boolean; applied: number; conflicts: number; envelopes: SyncEnvelope<T>[]; error?: string }> {
    await syncState.hydrate();
    const res = await this.pullBatch<T>(params);
    if (!res.ok || !res.result) {
      return {
        ok: false,
        applied: 0,
        conflicts: 0,
        envelopes: [],
        error: res.error?.message ?? 'Sin respuesta de sync.pullBatch',
      };
    }

    const envelopes = Array.isArray(res.result.envelopes) ? res.result.envelopes : [];
    let applied = 0;
    let conflicts = 0;
    for (const env of envelopes) {
      if (!env || typeof env.entityId !== 'string') continue;
      const rec = syncState.reconcile(env.entityId, env);
      if (rec.conflict) conflicts += 1;
      if (rec.winner === 'remote') applied += 1;
    }
    return { ok: true, applied, conflicts, envelopes };
  }
}

export function createTitanBridgeClient(options?: TitanBridgeClientOptions): TitanBridgeClient {
  return new TitanBridgeClient(options);
}

/**
 * Connects ExternalTitanGatewayPort to the real /.well-known/titan-bridge + HTTP-RPC client.
 * Never simulates a fake server: when TITAN is off, calls fail cleanly with offline status.
 */
export function createTitanBridgePortTransport(client: TitanBridgeClient): TitanPortTransport {
  const applyConfigToClient = (cfg: TitanBridgeConfig): void => {
    const partial: Partial<TitanBridgeClientOptions> = {
      channel: cfg.channel,
      timeoutMs: cfg.timeoutMs,
    };
    if (cfg.authToken && cfg.authToken.trim()) {
      partial.authToken = cfg.authToken.trim();
    }
    if (!client.isUsingSameOriginProxy()) {
      if (cfg.endpointUrl.trim().startsWith('http://') || cfg.endpointUrl.trim().startsWith('https://')) {
        partial.baseUrl = cfg.endpointUrl.trim();
      } else if (cfg.endpointUrl.includes('.well-known/titan-bridge')) {
        partial.discoveryPath = cfg.endpointUrl.trim();
      }
    }
    client.updateConfig(partial);
  };

  return {
    async probe(config): Promise<TitanPortProbeResult> {
      applyConfigToClient(config);
      const disc = await client.discover(false);
      if (!disc.ok) {
        return {
          ok: false,
          latencyMs: disc.latencyMs,
          activeRoute: 'offline',
          message: disc.reason,
        };
      }
      const health = await client.healthCheck({ timeoutMs: config.timeoutMs });
      return {
        ok: health.ok,
        latencyMs: health.latencyMs,
        activeRoute: health.ok ? health.route : 'offline',
        message: health.ok
          ? `TITAN HTTP-RPC activo (${health.route.toUpperCase()}) en ${health.latencyMs} ms`
          : health.error?.message ?? 'TITAN health.check sin respuesta',
      };
    },

    async send<TPayload = unknown, TResult = unknown>(
      config: TitanBridgeConfig,
      operation: string,
      payload: TPayload,
    ): Promise<TitanPortExchangeResult<TResult>> {
      applyConfigToClient(config);
      const rpcMethod: TitanRpcMethod =
        operation.includes('.') ? (operation as TitanRpcMethod) : 'tasks.execute';
      const rpcParams =
        rpcMethod === 'tasks.execute' && !operation.includes('.')
          ? { task: operation, payload }
          : payload;
      const res = await client.call<unknown, TResult>(rpcMethod, rpcParams, {
        timeoutMs: config.timeoutMs,
        channel: config.channel,
        authToken: config.authToken,
      });
      if (!res.ok) {
        return {
          ok: false,
          latencyMs: res.latencyMs,
          route: 'offline',
          data: null as unknown as TResult,
          summary: `TITAN offline para ${operation}: ${res.error?.message ?? 'sin enlace'}`,
          error: res.error?.message ?? 'TITAN no disponible',
        };
      }
      return {
        ok: true,
        latencyMs: res.latencyMs,
        route: res.route,
        data: res.result as TResult,
        summary: `HTTP-RPC ${rpcMethod} OK (${res.route.toUpperCase()} · ${res.latencyMs} ms)`,
      };
    },

    async pull<TResult = unknown>(
      config: TitanBridgeConfig,
      resource: string,
      params?: Record<string, unknown>,
    ): Promise<TitanPortExchangeResult<TResult>> {
      applyConfigToClient(config);
      const method: TitanRpcMethod =
        resource === 'runtime.status' || resource === 'runtime.capabilities' || resource === 'sync.pullBatch'
          ? resource
          : 'sync.pullBatch';
      const res = await client.call<Record<string, unknown>, TResult>(
        method,
        method === 'sync.pullBatch' ? { resource, ...(params ?? {}) } : params ?? {},
        {
          timeoutMs: config.timeoutMs,
          channel: config.channel,
          authToken: config.authToken,
        },
      );
      if (!res.ok) {
        return {
          ok: false,
          latencyMs: res.latencyMs,
          route: 'offline',
          data: null as unknown as TResult,
          summary: `PULL ${resource} en espera local: ${res.error?.message ?? 'TITAN offline'}`,
          error: res.error?.message ?? 'TITAN no disponible',
        };
      }
      return {
        ok: true,
        latencyMs: res.latencyMs,
        route: res.route,
        data: res.result as TResult,
        summary: `PULL ${method} OK (${res.route.toUpperCase()} · ${res.latencyMs} ms)`,
      };
    },
  };
}

/**
 * Connects TitanServerAdapter to the real TitanBridgeClient without fake LAN/Cloud mocks.
 */
export function createTitanBridgeServerTransport(client: TitanBridgeClient): ServerTransportClient {
  return {
    async ping(target) {
      const diag = client.getDiagnostics();
      if (diag.inCooldown || isBrowserOffline()) {
        return { ok: false, rttMs: 9999 };
      }
      const res = await client.healthCheck({ channel: target, maxRetries: 0 });
      if (!res.ok) {
        return { ok: false, rttMs: 9999 };
      }
      const matchRoute = res.route === target || res.route !== 'offline';
      return {
        ok: matchRoute,
        rttMs: res.latencyMs,
      };
    },

    async dispatchRpc<TPayload = unknown, TResult = unknown>(
      target: 'lan' | 'cloud',
      fnName: string,
      payload: TPayload,
    ): Promise<TResult> {
      const res = await client.executeTask<TPayload, TResult>(fnName, payload, {
        channel: target,
      });
      if (!res.ok) {
        throw new Error(res.error?.message ?? `TITAN (${target}) offline`);
      }
      return res.result as TResult;
    },

    async pushSyncBatch(target, records) {
      const res = await client.pushBatch(records, { channel: target });
      if (!res.ok) {
        return { acknowledgedIds: [] };
      }
      return {
        acknowledgedIds: Array.isArray(res.result?.acknowledgedIds)
          ? res.result.acknowledgedIds
          : [],
      };
    },
  };
}

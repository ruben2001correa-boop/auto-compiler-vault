import { notifyServerReachable, resolveApiUrl, resolveWsUrl } from '../../game/netUtils';

export type TitanLinkChannel = 'auto' | 'lan' | 'cloud';

export type TitanPortProtocol = 'bridge-adapter' | 'http-rpc' | 'websocket';

export type TitanConnectionState = 'connected' | 'disconnected' | 'reconnecting';

export type TitanActiveRoute = 'lan' | 'cloud' | 'offline';

export interface TitanBridgeConfig {
  endpointUrl: string;
  channel: TitanLinkChannel;
  protocol: TitanPortProtocol;
  authToken?: string;
  timeoutMs: number;
}

export interface TitanPortStatusSnapshot {
  connectionState: TitanConnectionState;
  activeRoute: TitanActiveRoute;
  endpointUrl: string;
  channel: TitanLinkChannel;
  protocol: TitanPortProtocol;
  latencyMs: number | null;
  lastExchangeAtMs: number | null;
  lastExchangeSummary: string;
  lastError: string | null;
  bytesSent: number;
  bytesReceived: number;
}

export interface TitanPortExchangeResult<TData = unknown> {
  ok: boolean;
  latencyMs: number;
  route: TitanActiveRoute;
  data: TData;
  summary: string;
  error?: string;
}

export interface TitanPortProbeResult {
  ok: boolean;
  latencyMs: number;
  activeRoute: TitanActiveRoute;
  message: string;
}

/**
 * Pluggable transport contract for connecting One Pice to an external TITAN node.
 * TITAN acts strictly as an external bridge/gateway port (LAN or Cloud),
 * completely decoupled from game simulation and rendering rules.
 */
export interface TitanPortTransport {
  probe(config: TitanBridgeConfig): Promise<TitanPortProbeResult>;
  send<TPayload = unknown, TResult = unknown>(
    config: TitanBridgeConfig,
    operation: string,
    payload: TPayload,
  ): Promise<TitanPortExchangeResult<TResult>>;
  pull<TResult = unknown>(
    config: TitanBridgeConfig,
    resource: string,
    params?: Record<string, unknown>,
  ): Promise<TitanPortExchangeResult<TResult>>;
}

export interface TitanExternalPort {
  getConfig(): TitanBridgeConfig;
  updateConfig(partial: Partial<TitanBridgeConfig>): TitanBridgeConfig;
  getStatus(): TitanPortStatusSnapshot;
  connect(): Promise<TitanPortStatusSnapshot>;
  disconnect(): Promise<TitanPortStatusSnapshot>;
  probeLatency(): Promise<TitanPortProbeResult>;
  sendToTitan<TPayload = unknown, TResult = unknown>(
    operation: string,
    payload: TPayload,
  ): Promise<TitanPortExchangeResult<TResult>>;
  pullFromTitan<TResult = unknown>(
    resource: string,
    params?: Record<string, unknown>,
  ): Promise<TitanPortExchangeResult<TResult>>;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function estimatePayloadBytes(value: unknown): number {
  try {
    return JSON.stringify(value).length * 2;
  } catch {
    return 64;
  }
}

export function isValidTitanEndpointUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'ws:' ||
      parsed.protocol === 'wss:' ||
      parsed.protocol === 'bridge:'
    );
  } catch {
    return false;
  }
}

function inferRouteFromConfig(config: TitanBridgeConfig): TitanActiveRoute {
  if (config.channel === 'lan') return 'lan';
  if (config.channel === 'cloud') return 'cloud';
  const url = config.endpointUrl.trim().toLowerCase();
  if (
    url.includes('127.0.0.1') ||
    url.includes('localhost') ||
    url.includes('192.168.') ||
    url.includes('10.') ||
    url.startsWith('bridge://lan')
  ) {
    return 'lan';
  }
  return 'cloud';
}

function buildHeaders(config: TitanBridgeConfig, includeJson: boolean): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  headers['X-Titan-Channel'] = config.channel;
  const token = config.authToken?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function probeViaHttpFetch(config: TitanBridgeConfig): Promise<TitanPortProbeResult> {
  const url = config.endpointUrl.trim();
  if (!isValidTitanEndpointUrl(url)) {
    return {
      ok: false,
      latencyMs: 0,
      activeRoute: 'offline',
      message: 'URL de puerto TITAN inválida (usa http(s)://, ws(s):// o ruta relativa /api/...)',
    };
  }
  const route = inferRouteFromConfig(config);
  const timeoutMs = Math.max(400, Math.min(15000, config.timeoutMs || 2500));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = nowMs();

  const targetUrl = url.startsWith('/') ? resolveApiUrl(url) : url.replace(/\?+$/, '');
  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: buildHeaders(config, false),
      signal: controller.signal,
    });
    const latencyMs = Number(Math.max(0.1, nowMs() - t0).toFixed(1));
    if (!res.ok) {
      return {
        ok: false,
        latencyMs,
        activeRoute: 'offline',
        message: `HTTP ${res.status} desde puerto TITAN (${url})`,
      };
    }
    notifyServerReachable(true);
    return {
      ok: true,
      latencyMs,
      activeRoute: route,
      message: `Enlace HTTP TITAN activo (${route.toUpperCase()}) en ${latencyMs} ms`,
    };
  } catch (err) {
    const latencyMs = Number(Math.max(0.1, nowMs() - t0).toFixed(1));
    const reason = err instanceof Error ? err.message : 'Sin respuesta del endpoint';
    return {
      ok: false,
      latencyMs,
      activeRoute: 'offline',
      message: `Sin respuesta de ${url}: ${reason}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function probeViaWebSocket(config: TitanBridgeConfig): Promise<TitanPortProbeResult> {
  const url = config.endpointUrl.trim();
  if (!isValidTitanEndpointUrl(url) || typeof WebSocket === 'undefined') {
    return {
      ok: false,
      latencyMs: 0,
      activeRoute: 'offline',
      message: 'WebSocket no disponible o URL inválida para puerto TITAN',
    };
  }

  let wsUrl = url;
  if (wsUrl.startsWith('/')) {
    wsUrl = resolveWsUrl(wsUrl);
  } else if (wsUrl.startsWith('http://') || wsUrl.startsWith('https://')) {
    wsUrl = resolveWsUrl(wsUrl);
  }

  const route = inferRouteFromConfig(config);
  const timeoutMs = Math.max(400, Math.min(15000, config.timeoutMs || 2500));
  const t0 = nowMs();

  return new Promise<TitanPortProbeResult>((resolve) => {
    let settled = false;
    let ws: WebSocket | null = null;
    const finish = (res: TitanPortProbeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // Ignore close cleanup errors
      }
      resolve(res);
    };

    const timer = setTimeout(() => {
      finish({
        ok: false,
        latencyMs: Number((nowMs() - t0).toFixed(1)),
        activeRoute: 'offline',
        message: `Timeout WebSocket TITAN (${timeoutMs} ms)`,
      });
    }, timeoutMs);

    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        notifyServerReachable(true);
        const latencyMs = Number(Math.max(0.1, nowMs() - t0).toFixed(1));
        finish({
          ok: true,
          latencyMs,
          activeRoute: route,
          message: `Handshake WebSocket TITAN (${route.toUpperCase()}) en ${latencyMs} ms`,
        });
      };
      ws.onerror = () => {
        finish({
          ok: false,
          latencyMs: Number(Math.max(0.1, nowMs() - t0).toFixed(1)),
          activeRoute: 'offline',
          message: `Error de socket en ${wsUrl}`,
        });
      };
    } catch (err) {
      finish({
        ok: false,
        latencyMs: Number(Math.max(0.1, nowMs() - t0).toFixed(1)),
        activeRoute: 'offline',
        message: err instanceof Error ? err.message : 'Fallo iniciando WebSocket TITAN',
      });
    }
  });
}

export class ExternalTitanGatewayPort implements TitanExternalPort {
  private config: TitanBridgeConfig;
  private status: TitanPortStatusSnapshot;
  private customTransport?: TitanPortTransport;

  constructor(
    initialConfig?: Partial<TitanBridgeConfig>,
    customTransport?: TitanPortTransport,
  ) {
    this.config = {
      endpointUrl: initialConfig?.endpointUrl ?? '/api/health',
      channel: initialConfig?.channel ?? 'auto',
      protocol: initialConfig?.protocol ?? 'bridge-adapter',
      authToken: initialConfig?.authToken ?? '',
      timeoutMs: initialConfig?.timeoutMs ?? 2500,
    };
    this.customTransport = customTransport;
    this.status = {
      connectionState: 'disconnected',
      activeRoute: 'offline',
      endpointUrl: this.config.endpointUrl,
      channel: this.config.channel,
      protocol: this.config.protocol,
      latencyMs: null,
      lastExchangeAtMs: null,
      lastExchangeSummary: 'Puerto TITAN inicializado (sin enlace activo aún).',
      lastError: null,
      bytesSent: 0,
      bytesReceived: 0,
    };
  }

  getConfig(): TitanBridgeConfig {
    return { ...this.config };
  }

  updateConfig(partial: Partial<TitanBridgeConfig>): TitanBridgeConfig {
    this.config = {
      ...this.config,
      ...partial,
      endpointUrl: (partial.endpointUrl ?? this.config.endpointUrl).trim().replace(/\?+$/, ''),
      timeoutMs: Math.max(300, Math.min(30000, partial.timeoutMs ?? this.config.timeoutMs)),
    };
    this.status = {
      ...this.status,
      endpointUrl: this.config.endpointUrl,
      channel: this.config.channel,
      protocol: this.config.protocol,
    };
    return this.getConfig();
  }

  getStatus(): TitanPortStatusSnapshot {
    return { ...this.status };
  }

  async probeLatency(): Promise<TitanPortProbeResult> {
    if (this.config.protocol === 'bridge-adapter' && this.customTransport) {
      return this.customTransport.probe(this.getConfig());
    }
    if (this.config.protocol === 'websocket') {
      return probeViaWebSocket(this.config);
    }
    if (this.config.protocol === 'http-rpc') {
      return probeViaHttpFetch(this.config);
    }
    return probeViaHttpFetch(this.config);
  }

  async connect(): Promise<TitanPortStatusSnapshot> {
    this.status = {
      ...this.status,
      connectionState: 'reconnecting',
      lastError: null,
    };

    const probe = await this.probeLatency();
    const now = Date.now();
    this.status = {
      ...this.status,
      connectionState: probe.ok ? 'connected' : 'disconnected',
      activeRoute: probe.ok ? probe.activeRoute : 'offline',
      endpointUrl: this.config.endpointUrl,
      channel: this.config.channel,
      protocol: this.config.protocol,
      latencyMs: probe.latencyMs,
      lastExchangeAtMs: now,
      lastExchangeSummary: probe.message,
      lastError: probe.ok ? null : probe.message,
    };
    return this.getStatus();
  }

  async disconnect(): Promise<TitanPortStatusSnapshot> {
    this.status = {
      ...this.status,
      connectionState: 'disconnected',
      activeRoute: 'offline',
      latencyMs: null,
      lastExchangeAtMs: Date.now(),
      lastExchangeSummary: 'Puerto TITAN desconectado manualmente.',
      lastError: null,
    };
    return this.getStatus();
  }

  async sendToTitan<TPayload = unknown, TResult = unknown>(
    operation: string,
    payload: TPayload,
  ): Promise<TitanPortExchangeResult<TResult>> {
    const sentBytes = estimatePayloadBytes({ operation, payload });
    if (this.config.protocol === 'bridge-adapter' && this.customTransport) {
      const res = await this.customTransport.send<TPayload, TResult>(
        this.getConfig(),
        operation,
        payload,
      );
      this.recordExchangeOutcome(res, sentBytes);
      return res;
    }

    if (!isValidTitanEndpointUrl(this.config.endpointUrl)) {
      const failRes: TitanPortExchangeResult<TResult> = {
        ok: false,
        latencyMs: 0,
        route: 'offline',
        data: null as unknown as TResult,
        summary: `URL inválida para sendToTitan(${operation})`,
        error: 'URL de puerto TITAN inválida',
      };
      this.recordExchangeOutcome(failRes, sentBytes);
      return failRes;
    }

    const timeoutMs = Math.max(400, Math.min(15000, this.config.timeoutMs || 2500));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const t0 = nowMs();
    const route = inferRouteFromConfig(this.config);

    try {
      const targetUrl = this.config.endpointUrl.startsWith('/')
        ? resolveApiUrl(this.config.endpointUrl)
        : this.config.endpointUrl;
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: buildHeaders(this.config, true),
        body: JSON.stringify({ operation, payload, channel: this.config.channel, ts: Date.now() }),
        signal: controller.signal,
      });
      const latencyMs = Number(Math.max(0.1, nowMs() - t0).toFixed(1));
      const text = await res.text();
      let parsed: unknown = text;
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        parsed = { raw: text };
      }

      if (!res.ok) {
        const failRes: TitanPortExchangeResult<TResult> = {
          ok: false,
          latencyMs,
          route: 'offline',
          data: parsed as TResult,
          summary: `HTTP ${res.status} en sendToTitan(${operation})`,
          error: `HTTP ${res.status}`,
        };
        this.recordExchangeOutcome(failRes, sentBytes);
        return failRes;
      }

      const okRes: TitanPortExchangeResult<TResult> = {
        ok: true,
        latencyMs,
        route,
        data: parsed as TResult,
        summary: `PUSH -> ${operation} vía ${route.toUpperCase()} (${latencyMs} ms)`,
      };
      this.recordExchangeOutcome(okRes, sentBytes);
      return okRes;
    } catch (err) {
      const latencyMs = Number(Math.max(0.1, nowMs() - t0).toFixed(1));
      const msg = err instanceof Error ? err.message : 'Fallo de red hacia TITAN';
      const failRes: TitanPortExchangeResult<TResult> = {
        ok: false,
        latencyMs,
        route: 'offline',
        data: null as unknown as TResult,
        summary: `Error sendToTitan(${operation}): ${msg}`,
        error: msg,
      };
      this.recordExchangeOutcome(failRes, sentBytes);
      return failRes;
    } finally {
      clearTimeout(timer);
    }
  }

  async pullFromTitan<TResult = unknown>(
    resource: string,
    params?: Record<string, unknown>,
  ): Promise<TitanPortExchangeResult<TResult>> {
    const sentBytes = estimatePayloadBytes({ resource, params });
    if (this.config.protocol === 'bridge-adapter' && this.customTransport) {
      const res = await this.customTransport.pull<TResult>(
        this.getConfig(),
        resource,
        params,
      );
      this.recordExchangeOutcome(res, sentBytes);
      return res;
    }

    if (!isValidTitanEndpointUrl(this.config.endpointUrl)) {
      const failRes: TitanPortExchangeResult<TResult> = {
        ok: false,
        latencyMs: 0,
        route: 'offline',
        data: null as unknown as TResult,
        summary: `URL inválida para pullFromTitan(${resource})`,
        error: 'URL de puerto TITAN inválida',
      };
      this.recordExchangeOutcome(failRes, sentBytes);
      return failRes;
    }

    const timeoutMs = Math.max(400, Math.min(15000, this.config.timeoutMs || 2500));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const t0 = nowMs();
    const route = inferRouteFromConfig(this.config);

    try {
      const base = this.config.endpointUrl.startsWith('/')
        ? resolveApiUrl(this.config.endpointUrl)
        : this.config.endpointUrl;
      const sep = base.includes('?') ? '&' : '?';
      const query = new URLSearchParams({ resource });
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          if (v !== undefined && v !== null) query.set(k, String(v));
        }
      }
      const res = await fetch(`${base}${sep}${query.toString()}`, {
        method: 'GET',
        headers: buildHeaders(this.config, false),
        signal: controller.signal,
      });
      const latencyMs = Number(Math.max(0.1, nowMs() - t0).toFixed(1));
      const text = await res.text();
      let parsed: unknown = text;
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        parsed = { raw: text };
      }

      if (!res.ok) {
        const failRes: TitanPortExchangeResult<TResult> = {
          ok: false,
          latencyMs,
          route: 'offline',
          data: parsed as TResult,
          summary: `HTTP ${res.status} en pullFromTitan(${resource})`,
          error: `HTTP ${res.status}`,
        };
        this.recordExchangeOutcome(failRes, sentBytes);
        return failRes;
      }

      const okRes: TitanPortExchangeResult<TResult> = {
        ok: true,
        latencyMs,
        route,
        data: parsed as TResult,
        summary: `PULL <- ${resource} vía ${route.toUpperCase()} (${latencyMs} ms)`,
      };
      this.recordExchangeOutcome(okRes, sentBytes);
      return okRes;
    } catch (err) {
      const latencyMs = Number(Math.max(0.1, nowMs() - t0).toFixed(1));
      const msg = err instanceof Error ? err.message : 'Fallo de lectura desde TITAN';
      const failRes: TitanPortExchangeResult<TResult> = {
        ok: false,
        latencyMs,
        route: 'offline',
        data: null as unknown as TResult,
        summary: `Error pullFromTitan(${resource}): ${msg}`,
        error: msg,
      };
      this.recordExchangeOutcome(failRes, sentBytes);
      return failRes;
    } finally {
      clearTimeout(timer);
    }
  }

  private recordExchangeOutcome<TData>(
    res: TitanPortExchangeResult<TData>,
    sentBytes: number,
  ): void {
    const receivedBytes = estimatePayloadBytes(res.data);
    this.status = {
      ...this.status,
      connectionState: res.ok ? 'connected' : 'disconnected',
      activeRoute: res.ok ? res.route : 'offline',
      latencyMs: res.latencyMs,
      lastExchangeAtMs: Date.now(),
      lastExchangeSummary: res.summary,
      lastError: res.ok ? null : res.error ?? res.summary,
      bytesSent: this.status.bytesSent + sentBytes,
      bytesReceived: this.status.bytesReceived + (res.ok ? receivedBytes : 0),
    };
  }
}

export function createTitanExternalPort(
  initialConfig?: Partial<TitanBridgeConfig>,
  customTransport?: TitanPortTransport,
): TitanExternalPort {
  return new ExternalTitanGatewayPort(initialConfig, customTransport);
}

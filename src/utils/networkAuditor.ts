import type {
  MultiplayerAuditConfig,
  MultiplayerTransportMode,
  NetworkPatchPlanItem,
  NetworkStrictPatchPlan,
  ProjectAnalysis,
  PublicUrlAuditResult,
  SignalingCandidateProposal,
  UrlProbeKind,
  UrlSubpathProbe,
} from '../types/builder';

export const DEFAULT_LOCAL_FALLBACK_BEHAVIOR =
  'Respaldo obligatorio a Un Jugador (Local): si la URL no está configurada, tarda más de 4.5s, falla o devuelve HTML/formato inesperado, el cliente valida Content-Type antes de parsear y cae limpiamente a modo local sin bloquear la partida ni repetir alertas.';

const DEFAULT_PEERJS_SIGNALING_URL = 'https://0.peerjs.com';
const DEFAULT_LIGHT_JSON_SIGNALING_URL = 'https://ntfy.sh/autobuilder-salas/json';

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function isHtmlContentTypeOrBody(
  contentType: string | null,
  bodyText: string
): boolean {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml+xml')) {
    return true;
  }
  const trimmed = bodyText.trimStart().slice(0, 200).toLowerCase();
  return (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<head') ||
    trimmed.startsWith('<body') ||
    trimmed.startsWith('<!--')
  );
}

function trySafeParseJson(
  contentType: string | null,
  rawText: string
): { valid: boolean; parsed: unknown } {
  if (isHtmlContentTypeOrBody(contentType, rawText)) {
    return { valid: false, parsed: null };
  }
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { valid: false, parsed: null };
  }
  const ct = (contentType || '').toLowerCase();
  const looksLikeJson =
    ct.includes('application/json') ||
    ct.includes('+json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  if (!looksLikeJson) {
    return { valid: false, parsed: null };
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed !== null && typeof parsed === 'object') {
      return { valid: true, parsed };
    }
    return { valid: false, parsed: null };
  } catch {
    return { valid: false, parsed: null };
  }
}

async function probeWebSocketHandshake(
  wsUrl: string,
  timeoutMs = 4500
): Promise<{ ok: boolean; detail: string }> {
  return new Promise((resolve) => {
    let settled = false;
    let socket: WebSocket | null = null;

    const finish = (ok: boolean, detail: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (socket) {
        try {
          socket.onopen = null;
          socket.onerror = null;
          socket.onclose = null;
          if (
            socket.readyState === WebSocket.OPEN ||
            socket.readyState === WebSocket.CONNECTING
          ) {
            socket.close();
          }
        } catch {
          // Ignore close error
        }
      }
      resolve({ ok, detail });
    };

    const timer = window.setTimeout(() => {
      finish(
        false,
        `Tiempo agotado (${Math.round(timeoutMs / 1000)}s) esperando handshake WebSocket.`
      );
    }, timeoutMs);

    try {
      socket = new WebSocket(wsUrl);
      socket.onopen = () => {
        finish(true, 'Handshake WebSocket activo (conexión abierta y validada).');
      };
      socket.onerror = () => {
        finish(
          false,
          'El canal WebSocket rechazó la conexión o no responde en esa ruta.'
        );
      };
      socket.onclose = (ev) => {
        if (!settled) {
          finish(
            false,
            `Canal WebSocket cerrado antes de negociar (código ${ev.code}).`
          );
        }
      };
    } catch (err) {
      finish(
        false,
        err instanceof Error
          ? `URL WebSocket inválida: ${err.message}`
          : 'No se pudo abrir WebSocket.'
      );
    }
  });
}

async function fetchTextWithTimeout(
  url: string,
  timeoutMs = 6000
): Promise<{
  status: number;
  contentType: string | null;
  text: string;
}> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json, text/plain, */*',
      },
    });
    const contentType = response.headers.get('content-type');
    const rawText = await response.text();
    return {
      status: response.status,
      contentType,
      text: rawText.slice(0, 4096),
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function auditPublicGameUrl(
  rawUrl: string
): Promise<PublicUrlAuditResult> {
  const trimmed = rawUrl.trim();
  const auditedAt = nowTimeLabel();

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsedUrl.protocol)) {
      throw new Error('Protocolo no compatible');
    }
  } catch {
    return {
      url: trimmed,
      auditedAt,
      httpStatus: null,
      contentType: null,
      kind: 'invalid-url',
      diagnosisLabel: 'URL inválida — verifica que incluya https:// o wss://',
      detail:
        'La dirección ingresada no es una URL HTTP/HTTPS/WS válida para inspeccionar.',
      bodySnippet: null,
      isHtmlResponse: false,
      isValidMultiplayerEndpoint: false,
      subpathChecks: [],
    };
  }

  if (parsedUrl.protocol === 'ws:' || parsedUrl.protocol === 'wss:') {
    const wsRes = await probeWebSocketHandshake(parsedUrl.toString());
    return {
      url: parsedUrl.toString(),
      auditedAt,
      httpStatus: null,
      contentType: 'websocket',
      kind: wsRes.ok ? 'websocket-signaling' : 'unreachable',
      diagnosisLabel: wsRes.ok
        ? 'Canal WebSocket verificado — apto para señalización'
        : 'Canal WebSocket no disponible — requiere alternativa o respaldo local',
      detail: wsRes.detail,
      bodySnippet: null,
      isHtmlResponse: false,
      isValidMultiplayerEndpoint: wsRes.ok,
      subpathChecks: [],
    };
  }

  let rootRes: { status: number; contentType: string | null; text: string };
  try {
    rootRes = await fetchTextWithTimeout(parsedUrl.toString(), 6000);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err || '');
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    return {
      url: parsedUrl.toString(),
      auditedAt,
      httpStatus: null,
      contentType: null,
      kind: isTimeout ? 'unreachable' : 'cors-opaque',
      diagnosisLabel:
        'URL de interfaz/web o bloqueada por CORS — no apta como endpoint directo de salas',
      detail: isTimeout
        ? 'Tiempo agotado (6s) consultando la URL pública. Se aplicará respaldo local o un endpoint específico de señalización/P2P.'
        : `No se pudo leer respuesta JSON directa desde el navegador (${errMsg || 'CORS / red'}). No se asume endpoint de salas; elige señalización/P2P verificada o Un Jugador (Local).`,
      bodySnippet: null,
      isHtmlResponse: false,
      isValidMultiplayerEndpoint: false,
      subpathChecks: [],
    };
  }

  const rootIsHtml = isHtmlContentTypeOrBody(rootRes.contentType, rootRes.text);
  const rootJson = trySafeParseJson(rootRes.contentType, rootRes.text);
  const snippet = rootRes.text.trim().slice(0, 180) || null;

  if (!rootIsHtml && rootJson.valid && rootRes.status >= 200 && rootRes.status < 300) {
    return {
      url: parsedUrl.toString(),
      auditedAt,
      httpStatus: rootRes.status,
      contentType: rootRes.contentType,
      kind: 'json-api',
      diagnosisLabel: 'Endpoint JSON válido detectado',
      detail: `Respondió HTTP ${rootRes.status} (${rootRes.contentType || 'JSON'}) con estructura JSON válida sin HTML.`,
      bodySnippet: snippet,
      isHtmlResponse: false,
      isValidMultiplayerEndpoint: true,
      subpathChecks: [],
    };
  }

  // Probe standard lightweight subpaths cleanly (never parsing HTML as JSON)
  const subpathChecks: UrlSubpathProbe[] = [];
  const origin = parsedUrl.origin;
  const candidatePaths = ['/api/rooms', '/api/health', '/health'];

  for (const path of candidatePaths) {
    try {
      const subRes = await fetchTextWithTimeout(`${origin}${path}`, 3500);
      const subHtml = isHtmlContentTypeOrBody(subRes.contentType, subRes.text);
      const subJson = trySafeParseJson(subRes.contentType, subRes.text);
      let kind: UrlProbeKind = 'unreachable';
      if (subHtml) {
        kind = 'html-ui';
      } else if (subJson.valid && subRes.status >= 200 && subRes.status < 300) {
        kind = 'json-api';
      }
      subpathChecks.push({
        path,
        status: subRes.status,
        contentType: subRes.contentType,
        kind,
      });
    } catch {
      subpathChecks.push({
        path,
        status: null,
        contentType: null,
        kind: 'unreachable',
      });
    }
  }

  const validJsonSubpath = subpathChecks.find((s) => s.kind === 'json-api');

  if (rootIsHtml) {
    return {
      url: parsedUrl.toString(),
      auditedAt,
      httpStatus: rootRes.status,
      contentType: rootRes.contentType,
      kind: 'html-ui',
      diagnosisLabel: 'URL de interfaz/web — no apta como endpoint directo de salas',
      detail: validJsonSubpath
        ? `La URL principal devolvió HTML (${rootRes.contentType || 'text/html'}, HTTP ${rootRes.status}) y se omitió JSON.parse(). Sin embargo, ${validJsonSubpath.path} respondió JSON válido.`
        : `La URL devolvió HTML (${rootRes.contentType || 'text/html'}, HTTP ${rootRes.status}) en lugar de JSON o señalización WebSocket. Se bloqueó cualquier JSON.parse() sobre HTML y se requiere canal específico de señalización/P2P o Un Jugador (Local).`,
      bodySnippet: snippet,
      isHtmlResponse: true,
      isValidMultiplayerEndpoint: false,
      subpathChecks,
    };
  }

  return {
    url: parsedUrl.toString(),
    auditedAt,
    httpStatus: rootRes.status,
    contentType: rootRes.contentType,
    kind: 'unreachable',
    diagnosisLabel: 'URL de interfaz/web — no apta como endpoint directo de salas',
    detail: `La URL devolvió HTTP ${rootRes.status} (${rootRes.contentType || 'sin Content-Type JSON'}) sin formato JSON ni señalización válida.`,
    bodySnippet: snippet,
    isHtmlResponse: false,
    isValidMultiplayerEndpoint: false,
    subpathChecks,
  };
}

export function buildDefaultSignalingProposals(
  publicAudit?: PublicUrlAuditResult | null
): SignalingCandidateProposal[] {
  const validSubpathUrl =
    publicAudit?.subpathChecks.find((s) => s.kind === 'json-api') &&
    publicAudit.url
      ? (() => {
          try {
            const sub = publicAudit.subpathChecks.find((s) => s.kind === 'json-api')!;
            return `${new URL(publicAudit.url).origin}${sub.path}`;
          } catch {
            return null;
          }
        })()
      : null;

  const list: SignalingCandidateProposal[] = [
    {
      id: 'prop-webrtc-peerjs',
      mode: 'webrtc-peerjs',
      label: 'WebRTC / PeerJS P2P (Señalización ligera gratuita)',
      url: DEFAULT_PEERJS_SIGNALING_URL,
      description:
        'Conexión directa P2P entre jugadores por código de sala usando PeerJS + Google STUN (stun:stun.l.google.com:19302), sin servidor propio ni TITÁN.',
      verificationStatus: 'unverified',
      verificationDetail: 'Pulsa "Verificar endpoint en vivo" para comprobar respuesta activa de PeerJS.',
      verifiedFormat: null,
      titanFree: true,
      serverlessOrFree: true,
    },
    {
      id: 'prop-json-ws',
      mode: 'json-websocket',
      label: 'Canal JSON / WebSocket ligero (Sin servidor pesado)',
      url: validSubpathUrl || DEFAULT_LIGHT_JSON_SIGNALING_URL,
      description: validSubpathUrl
        ? 'Endpoint JSON detectado en subruta segura de tu aplicación.'
        : 'Sincronización HTTP JSON / SSE ligera y gratuita (ej. ntfy.sh o tu propia URL wss:// / JSON verificada), libre de TITÁN.',
      verificationStatus: 'unverified',
      verificationDetail: 'Pulsa "Verificar endpoint en vivo" para validar Content-Type JSON o handshake WebSocket.',
      verifiedFormat: null,
      titanFree: true,
      serverlessOrFree: true,
    },
    {
      id: 'prop-local-only',
      mode: 'single-player-local',
      label: 'Un Jugador (Local) — Sin dependencias externas',
      url: '',
      description:
        'Ejecuta el juego 100% en modo local sin conexión a salas remotas ni alertas de red.',
      verificationStatus: 'verified',
      verificationDetail: 'Modo local siempre disponible y garantizado offline.',
      verifiedFormat: 'Modo local sin red',
      titanFree: true,
      serverlessOrFree: true,
    },
  ];

  return list;
}

export async function verifySignalingOrP2pUrl(
  rawUrl: string,
  mode: MultiplayerTransportMode
): Promise<{
  verified: boolean;
  format: string | null;
  detail: string;
}> {
  if (mode === 'single-player-local') {
    return {
      verified: true,
      format: 'Modo local sin red',
      detail: 'Respaldo directo a Un Jugador (Local) sin peticiones externas.',
    };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      verified: false,
      format: null,
      detail: 'Ingresa una URL de señalización o canal JSON/WebSocket antes de verificar.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      verified: false,
      format: null,
      detail: 'La URL propuesta no tiene un formato válido (usa https:// o wss://).',
    };
  }

  if (parsed.protocol === 'ws:' || parsed.protocol === 'wss:') {
    const wsCheck = await probeWebSocketHandshake(parsed.toString(), 4500);
    return {
      verified: wsCheck.ok,
      format: wsCheck.ok ? 'WebSocket handshake OK' : null,
      detail: wsCheck.detail,
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      verified: false,
      format: null,
      detail: 'Solo se admiten protocolos https://, http://, wss:// o ws://.',
    };
  }

  if (mode === 'webrtc-peerjs') {
    const probeTarget = parsed.pathname.includes('/peerjs')
      ? parsed.toString()
      : `${parsed.origin}/peerjs/id`;
    try {
      const res = await fetchTextWithTimeout(probeTarget, 5500);
      if (isHtmlContentTypeOrBody(res.contentType, res.text)) {
        return {
          verified: false,
          format: null,
          detail: `El servidor (${probeTarget}) devolvió HTML en lugar de ID/señalización PeerJS.`,
        };
      }
      const idText = res.text.trim();
      const jsonCheck = trySafeParseJson(res.contentType, res.text);
      if (res.status >= 200 && res.status < 300 && (jsonCheck.valid || /^[a-z0-9_-]{6,64}$/i.test(idText))) {
        return {
          verified: true,
          format: jsonCheck.valid ? 'JSON de señalización PeerJS' : `PeerJS ID activo (${idText.slice(0, 14)}...)`,
          detail: `Verificado en vivo (${probeTarget} → HTTP ${res.status}). Listo para conexión P2P WebRTC sin TITÁN.`,
        };
      }
      return {
        verified: false,
        format: null,
        detail: `PeerJS respondió HTTP ${res.status} con formato no esperado.`,
      };
    } catch (err) {
      return {
        verified: false,
        format: null,
        detail: `No se pudo verificar PeerJS (${err instanceof Error ? err.message : 'error de red'}). Se usará respaldo a Un Jugador (Local) si falla en tiempo de ejecución.`,
      };
    }
  }

  // JSON HTTP lightweight check
  const probeUrl =
    parsed.hostname === 'ntfy.sh' || parsed.hostname.endsWith('.ntfy.sh')
      ? `${parsed.origin}/v1/health`
      : parsed.toString();

  try {
    const res = await fetchTextWithTimeout(probeUrl, 5500);
    if (isHtmlContentTypeOrBody(res.contentType, res.text)) {
      return {
        verified: false,
        format: null,
        detail: `El endpoint (${probeUrl}) devolvió HTML (${res.contentType || 'text/html'}) y no JSON válido.`,
      };
    }
    const jsonCheck = trySafeParseJson(res.contentType, res.text);
    if (res.status >= 200 && res.status < 300 && jsonCheck.valid) {
      return {
        verified: true,
        format: `JSON válido (${res.contentType || 'application/json'})`,
        detail: `Verificado en vivo (${probeUrl} → HTTP ${res.status}). Respuesta JSON validada sin HTML.`,
      };
    }
    return {
      verified: false,
      format: null,
      detail: `El endpoint respondió HTTP ${res.status} (${res.contentType || 'sin JSON'}) sin payload JSON válido.`,
    };
  } catch (err) {
    return {
      verified: false,
      format: null,
      detail: `No se pudo conectar con ${probeUrl}: ${err instanceof Error ? err.message : 'error de red'}.`,
    };
  }
}

export function createInitialMultiplayerConfig(
  analysis: ProjectAnalysis | null
): MultiplayerAuditConfig {
  const scan = analysis?.networkScan;
  const detectedUrls = scan?.detectedUrls ?? [];
  const detectedTitanRefs = scan?.detectedTitanRefs ?? [];
  const hasMultiplayerSignals = Boolean(scan?.hasMultiplayerSignals);
  const hasUnsafeJsonParse = Boolean(scan?.hasUnsafeJsonParse);

  const firstHttpUrl =
    detectedUrls.find((u) => /^https?:\/\//i.test(u)) || detectedUrls[0] || '';
  const proposals = buildDefaultSignalingProposals(null);
  const defaultProposal = proposals[0];

  const shouldEnableByDefault =
    hasMultiplayerSignals ||
    detectedUrls.length > 0 ||
    detectedTitanRefs.length > 0;

  return {
    enabled: shouldEnableByDefault,
    publicUrlInput: firstHttpUrl,
    publicUrlAudit: null,
    selectedMode: 'webrtc-peerjs',
    proposedSignalingUrl: defaultProposal.url,
    proposals,
    selectedProposalVerification: defaultProposal,
    fallbackBehavior: DEFAULT_LOCAL_FALLBACK_BEHAVIOR,
    approvedForBuild: false,
    approvedAt: null,
    detectedUrlsInZip: detectedUrls,
    detectedTitanRefs,
    hasMultiplayerSignalsInZip: hasMultiplayerSignals,
    hasUnsafeJsonParseInZip: hasUnsafeJsonParse,
  };
}

export function requiresMultiplayerApprovalBeforeApk(
  config: MultiplayerAuditConfig | null,
  willBuildAndroid: boolean
): boolean {
  if (!config || !willBuildAndroid) return false;
  return config.enabled && !config.approvedForBuild;
}

export function computeMultiplayerPatchPlan(
  analysis: ProjectAnalysis | null,
  config: MultiplayerAuditConfig | null
): NetworkStrictPatchPlan {
  const scan = analysis?.networkScan;
  const hasWs = Boolean(scan?.hasWebSocketModule);
  const hasWebRtc = Boolean(scan?.hasWebRtcOrPeerJs);
  const hasHttpJson = Boolean(scan?.hasHttpJsonRoomsClient);
  const hasRooms = Boolean(scan?.hasActiveRoomsFlow);
  const hasLocalFallback = Boolean(scan?.hasLocalFallback);
  const hasGuard = Boolean(scan?.hasExistingNetworkGuard);
  const hasUnsafeJson = Boolean(scan?.hasUnsafeJsonParse);
  const titanRefs = scan?.detectedTitanRefs ?? config?.detectedTitanRefs ?? [];
  const existingFiles = scan?.existingMultiplayerFiles ?? [];
  const activeRoomsFiles = scan?.activeRoomsFiles ?? [];

  const toCreateOrModify: NetworkPatchPlanItem[] = [];
  const keptIntact: NetworkPatchPlanItem[] = [];

  if (hasWebRtc) {
    keptIntact.push({
      id: 'intact-webrtc',
      target: 'Módulo P2P WebRTC / PeerJS existente',
      action: 'keep_intact',
      reason: 'Se deja intacto: el paquete ya incluye soporte P2P por WebRTC/PeerJS.',
    });
  }

  if (hasWs) {
    keptIntact.push({
      id: 'intact-ws',
      target: 'Cliente WebSocket / señalización existente',
      action: 'keep_intact',
      reason: 'Se deja intacto: ya gestiona eventos de sala por WebSocket.',
    });
  }

  if (hasHttpJson && !hasUnsafeJson && !config?.publicUrlAudit?.isHtmlResponse) {
    keptIntact.push({
      id: 'intact-http-json',
      target: 'Cliente HTTP JSON existente',
      action: 'keep_intact',
      reason: 'Se deja intacto: ya valida respuestas HTTP JSON sin parsear HTML.',
    });
  }

  if (hasRooms) {
    keptIntact.push({
      id: 'intact-active-rooms',
      target:
        activeRoomsFiles.length > 0
          ? `Salas Activas (${activeRoomsFiles.slice(0, 2).join(', ')})`
          : 'Interfaz y flujo de Salas Activas',
      action: 'keep_intact',
      reason:
        'Se respeta intacto el código original de Salas Activas; solo se enlaza por puente en tiempo de ejecución si falta algún transporte.',
    });
  }

  if (hasLocalFallback) {
    keptIntact.push({
      id: 'intact-local-fallback',
      target: 'Respaldo a Un Jugador (Local)',
      action: 'keep_intact',
      reason: 'Se deja intacto: el paquete ya contempla modo local de respaldo.',
    });
  }

  if (existingFiles.length > 0) {
    keptIntact.push({
      id: 'intact-user-sources',
      target: existingFiles.slice(0, 4).join(', '),
      action: 'keep_intact',
      reason: 'Archivos fuente originales preservados sin edición destructiva.',
    });
  }

  if (titanRefs.length === 0) {
    keptIntact.push({
      id: 'intact-pkg-deps',
      target: 'package.json (dependencias de red)',
      action: 'keep_intact',
      reason: 'Sin dependencias TITÁN que limpiar; se conservan tus dependencias actuales.',
    });
  }

  if (!config?.enabled) {
    return {
      toCreateOrModify,
      keptIntact,
      needsManagerModule: false,
      needsNetworkGuard: false,
      needsConfigJson: false,
      needsHtmlScriptTag: false,
      needsTitanCleanup: false,
    };
  }

  const missingCoordinatedModules =
    !hasWs || !hasWebRtc || !hasHttpJson || !hasLocalFallback || !hasRooms;
  const needsTitanCleanup = titanRefs.length > 0;
  const needsNetworkGuard =
    !hasGuard ||
    hasUnsafeJson ||
    Boolean(config.publicUrlAudit?.isHtmlResponse) ||
    Boolean(config.publicUrlInput.trim());

  const prefixOut =
    analysis?.projectKind === 'static-html'
      ? ''
      : analysis?.projectKind === 'prebuilt-dist'
      ? `${analysis.viteOutDir || 'dist'}/`
      : 'public/';

  const needsManagerModule = missingCoordinatedModules;
  const needsConfigJson = needsManagerModule || needsNetworkGuard || !hasGuard;

  if (needsConfigJson) {
    toCreateOrModify.push({
      id: 'plan-network-json',
      target: `${prefixOut}autobuilder-network.json`,
      action: 'create',
      reason: `Guarda configuración verificada (${config.selectedMode}, sin TITÁN) y respaldo a Un Jugador (Local).`,
    });
  }

  if (needsNetworkGuard) {
    toCreateOrModify.push({
      id: 'plan-network-guard',
      target: `${prefixOut}autobuilder-network-guard.js`,
      action: hasGuard ? 'update' : 'create',
      reason: hasUnsafeJson || config.publicUrlAudit?.isHtmlResponse
        ? 'Protege fetch/JSON.parse() contra HTML, fija timeout de 4.5s y activa respaldo Un Jugador (Local).'
        : 'Asegura validación estricta de Content-Type y fallback sin bloqueos.',
    });
  } else if (hasGuard) {
    keptIntact.push({
      id: 'intact-network-guard',
      target: `${prefixOut}autobuilder-network-guard.js`,
      action: 'keep_intact',
      reason: 'Se deja intacto: guardia anti-HTML ya presente en el paquete.',
    });
  }

  if (needsManagerModule) {
    const missingParts: string[] = [];
    if (!hasWs) missingParts.push('WebSocket/señalización ligera');
    if (!hasWebRtc) missingParts.push('P2P WebRTC/PeerJS');
    if (!hasHttpJson) missingParts.push('HTTP JSON estricto');
    if (!hasLocalFallback) missingParts.push('respaldo Un Jugador (Local)');
    if (!hasRooms) missingParts.push('puente para Salas Activas');

    toCreateOrModify.push({
      id: 'plan-multiplayer-manager',
      target: `${prefixOut}autobuilder-multiplayer-manager.js`,
      action: 'create',
      reason: `Completa automáticamente lo faltante (${missingParts.join(', ')}) conectado al flujo de Salas Activas sin editar archivos fuente manualmente.`,
    });
  } else {
    keptIntact.push({
      id: 'intact-full-manager',
      target: 'Gestor multijugador coordinado',
      action: 'keep_intact',
      reason: 'Se deja intacto: el paquete ya cubre WS, WebRTC, HTTP JSON, Salas Activas y respaldo local.',
    });
  }

  const needsHtmlScriptTag = needsManagerModule || needsNetworkGuard;
  if (needsHtmlScriptTag) {
    const htmlTarget =
      analysis?.projectKind === 'prebuilt-dist'
        ? `${analysis.viteOutDir || 'dist'}/index.html`
        : 'index.html';
    toCreateOrModify.push({
      id: 'plan-html-hook',
      target: htmlTarget,
      action: 'update',
      reason:
        'Enlaza únicamente los scripts necesarios en <head> para activar la protección y el puente automático con Salas Activas.',
    });
  }

  if (needsTitanCleanup) {
    toCreateOrModify.push({
      id: 'plan-titan-cleanup',
      target: 'package.json',
      action: 'update',
      reason: `Elimina ${titanRefs.length} referencia(s)/dependencia(s) TITÁN manteniendo el proyecto 100% libre de TITÁN.`,
    });
  }

  return {
    toCreateOrModify,
    keptIntact,
    needsManagerModule,
    needsNetworkGuard,
    needsConfigJson,
    needsHtmlScriptTag,
    needsTitanCleanup,
  };
}

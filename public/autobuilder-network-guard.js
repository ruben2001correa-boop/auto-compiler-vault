(function () {
  if (typeof window === 'undefined') return;
  if (window.__AUTOBUILDER_NETWORK__ && window.__AUTOBUILDER_NETWORK__.__installed) return;

  var CONFIG = {
  "mode": "json-websocket",
  "signalingUrl": "https://marea-mutante.ruben2001correa.workers.dev/api/rooms",
  "auditedPublicUrl": "https://marea-mutante.ruben2001correa.workers.dev",
  "publicUrlReturnsHtml": true,
  "fallbackMode": "single-player-local",
  "titanFree": true,
  "timeoutMs": 4500,
  "iceServers": [
    {
      "urls": "stun:stun.l.google.com:19302"
    }
  ]
};
  var fallbackState = {
    active: CONFIG.mode === 'single-player-local' || !CONFIG.signalingUrl,
    reason: CONFIG.mode === 'single-player-local'
      ? 'Modo Un Jugador (Local) seleccionado por el usuario.'
      : (!CONFIG.signalingUrl ? 'URL de señalización no configurada; iniciando en Un Jugador (Local).' : null),
    notifiedOnce: false
  };

  function safeUrlOrigin(raw) {
    try {
      return raw ? new URL(raw, window.location.href).origin : '';
    } catch (_) {
      return '';
    }
  }

  var auditedOrigin = safeUrlOrigin(CONFIG.auditedPublicUrl);
  var signalingOrigin = safeUrlOrigin(CONFIG.signalingUrl);

  function isHtmlPayload(contentType, bodyText) {
    var ct = String(contentType || '').toLowerCase();
    if (ct.indexOf('text/html') !== -1 || ct.indexOf('application/xhtml+xml') !== -1) {
      return true;
    }
    var trimmed = String(bodyText || '').replace(/^\s+/, '').slice(0, 160).toLowerCase();
    return (
      trimmed.indexOf('<!doctype') === 0 ||
      trimmed.indexOf('<html') === 0 ||
      trimmed.indexOf('<head') === 0 ||
      trimmed.indexOf('<body') === 0 ||
      trimmed.indexOf('<!--') === 0
    );
  }

  function activateLocalFallback(reason) {
    fallbackState.active = true;
    fallbackState.reason = reason || 'Conexión no disponible; ejecutando en modo Un Jugador (Local).';
    if (!fallbackState.notifiedOnce) {
      fallbackState.notifiedOnce = true;
      try {
        console.info('[AutoBuilder Network] Respaldo a Un Jugador (Local):', fallbackState.reason);
        window.dispatchEvent(new CustomEvent('autobuilder:local-fallback', {
          detail: { mode: 'single-player-local', reason: fallbackState.reason }
        }));
      } catch (_) {}
    }
    return {
      ok: false,
      fallback: 'single-player-local',
      mode: 'single-player-local',
      rooms: [],
      reason: fallbackState.reason
    };
  }

  function makeLocalJsonResponse(reason) {
    var body = JSON.stringify(activateLocalFallback(reason));
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-AutoBuilder-Fallback': 'single-player-local'
      }
    });
  }

  var nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

  async function safeFetchJson(url, init) {
    if (!url || CONFIG.mode === 'single-player-local') {
      return activateLocalFallback('Modo Un Jugador (Local) activo.');
    }
    if (!nativeFetch) {
      return activateLocalFallback('Fetch no disponible; activando modo local.');
    }
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, CONFIG.timeoutMs || 4500) : null;
    try {
      var opts = Object.assign({}, init || {});
      if (controller && !opts.signal) {
        opts.signal = controller.signal;
      }
      var res = await nativeFetch(url, opts);
      var ct = res.headers ? res.headers.get('content-type') : '';
      var text = await res.text();
      if (!res.ok || isHtmlPayload(ct, text)) {
        return activateLocalFallback('La URL devolvió HTML o estado HTTP ' + res.status + '; cambiando a Un Jugador (Local).');
      }
      var trimmed = text.trim();
      if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[' && String(ct || '').toLowerCase().indexOf('json') === -1)) {
        return activateLocalFallback('Formato inesperado (no JSON); cambiando a Un Jugador (Local).');
      }
      return { ok: true, data: JSON.parse(trimmed) };
    } catch (err) {
      return activateLocalFallback(err && err.message ? err.message : 'Fallo o timeout de red; cambiando a Un Jugador (Local).');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function isMultiplayerTargetUrl(targetUrl) {
    if (!targetUrl) return false;
    var lower = String(targetUrl).toLowerCase();
    var targetOrigin = safeUrlOrigin(targetUrl);
    var looksMultiplayerPath = /\/api\/(rooms?|lobby|match|multiplayer|signal)|peerjs/i.test(lower);
    if (auditedOrigin && targetOrigin === auditedOrigin && (CONFIG.publicUrlReturnsHtml || looksMultiplayerPath)) {
      return true;
    }
    if (signalingOrigin && targetOrigin === signalingOrigin) {
      return true;
    }
    return false;
  }

  if (nativeFetch) {
    window.fetch = async function (input, init) {
      var reqUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      var isTarget = isMultiplayerTargetUrl(reqUrl);

      if (isTarget && (CONFIG.mode === 'single-player-local' || (auditedOrigin && safeUrlOrigin(reqUrl) === auditedOrigin && CONFIG.publicUrlReturnsHtml))) {
        return makeLocalJsonResponse('URL pública HTML / modo local: evitando JSON.parse sobre HTML.');
      }

      if (!isTarget) {
        return nativeFetch(input, init);
      }

      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = controller ? setTimeout(function () { controller.abort(); }, CONFIG.timeoutMs || 4500) : null;
      try {
        var nextInit = Object.assign({}, init || {});
        if (controller && !nextInit.signal) {
          nextInit.signal = controller.signal;
        }
        var response = await nativeFetch(input, nextInit);
        var ct = response.headers ? (response.headers.get('content-type') || '') : '';
        if (ct.toLowerCase().indexOf('text/html') !== -1) {
          return makeLocalJsonResponse('El endpoint respondió text/html en lugar de JSON.');
        }
        var origJson = response.json ? response.json.bind(response) : null;
        if (origJson) {
          response.json = async function () {
            try {
              var cloneText = await response.clone().text();
              if (isHtmlPayload(ct, cloneText)) {
                return activateLocalFallback('Respuesta HTML interceptada antes de JSON.parse().');
              }
              return JSON.parse(cloneText);
            } catch (_) {
              return activateLocalFallback('Respuesta inválida; ejecutando respaldo Un Jugador (Local).');
            }
          };
        }
        return response;
      } catch (err) {
        return makeLocalJsonResponse(err && err.message ? err.message : 'Timeout de señalización; respaldo Un Jugador (Local).');
      } finally {
        if (timer) clearTimeout(timer);
      }
    };
  }

  window.__AUTOBUILDER_NETWORK__ = {
    __installed: true,
    mode: CONFIG.mode,
    signalingUrl: CONFIG.signalingUrl,
    auditedPublicUrl: CONFIG.auditedPublicUrl,
    fallbackMode: 'single-player-local',
    titanFree: true,
    iceServers: CONFIG.iceServers,
    timeoutMs: CONFIG.timeoutMs,
    safeFetchJson: safeFetchJson,
    activateLocalFallback: activateLocalFallback,
    isLocalFallbackActive: function () { return fallbackState.active; },
    getFallbackReason: function () { return fallbackState.reason; }
  };
})();

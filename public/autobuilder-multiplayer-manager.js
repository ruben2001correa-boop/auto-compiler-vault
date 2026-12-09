(function () {
  if (typeof window === 'undefined') return;
  if (window.__AUTOBUILDER_MULTIPLAYER__ && window.__AUTOBUILDER_MULTIPLAYER__.__installed) return;

  var CFG = {
  "mode": "json-websocket",
  "signalingUrl": "https://marea-mutante.ruben2001correa.workers.dev/api/rooms",
  "auditedPublicUrl": "https://marea-mutante.ruben2001correa.workers.dev",
  "fallbackMode": "single-player-local",
  "timeoutMs": 4500,
  "iceServers": [
    {
      "urls": "stun:stun.l.google.com:19302"
    }
  ]
};
  var netGuard = window.__AUTOBUILDER_NETWORK__ || null;

  var state = {
    mode: CFG.mode,
    connected: false,
    fallbackActive: CFG.mode === 'single-player-local' || !CFG.signalingUrl,
    fallbackReason: CFG.mode === 'single-player-local'
      ? 'Modo Un Jugador (Local) activo.'
      : (!CFG.signalingUrl ? 'Sin URL de señalización; operando en Un Jugador (Local).' : null),
    currentRoom: null,
    activeRooms: [],
    ws: null,
    peerConnection: null,
    dataChannel: null,
    peerId: 'ab-' + Math.random().toString(36).slice(2, 8),
    listeners: []
  };

  function emit(name, detail) {
    try {
      window.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (_) {}
  }

  function isHtmlBody(ct, txt) {
    var s = String(ct || '').toLowerCase();
    if (s.indexOf('text/html') !== -1 || s.indexOf('application/xhtml+xml') !== -1) return true;
    var t = String(txt || '').replace(/^\s+/, '').slice(0, 140).toLowerCase();
    return t.indexOf('<!doctype') === 0 || t.indexOf('<html') === 0 || t.indexOf('<head') === 0;
  }

  function activateLocalFallback(reason) {
    state.fallbackActive = true;
    state.connected = false;
    state.mode = 'single-player-local';
    state.fallbackReason = reason || 'Conexión no disponible; respaldo a Un Jugador (Local).';
    if (netGuard && typeof netGuard.activateLocalFallback === 'function') {
      netGuard.activateLocalFallback(state.fallbackReason);
    }
    if (state.activeRooms.length === 0) {
      state.activeRooms = [
        {
          id: 'LOCAL-1',
          code: 'LOCAL-1',
          name: 'Sala Local (Un Jugador)',
          players: 1,
          maxPlayers: 1,
          transport: 'single-player-local',
          status: 'active'
        }
      ];
    }
    emit('autobuilder:rooms-updated', { rooms: state.activeRooms, mode: state.mode, fallback: true });
    return {
      ok: false,
      fallback: 'single-player-local',
      mode: 'single-player-local',
      rooms: state.activeRooms,
      reason: state.fallbackReason
    };
  }

  async function fetchRoomsHttpJson(overrideUrl) {
    var target = (overrideUrl || CFG.signalingUrl || '').trim();
    if (!target || state.mode === 'single-player-local' || /^wss?:/i.test(target)) {
      return activateLocalFallback('Sin endpoint HTTP JSON; usando Salas Activas locales.');
    }
    if (netGuard && typeof netGuard.safeFetchJson === 'function') {
      var guarded = await netGuard.safeFetchJson(target, { method: 'GET' });
      if (!guarded || !guarded.ok) {
        return activateLocalFallback(guarded && guarded.reason ? guarded.reason : 'Endpoint HTTP no devolvió JSON válido.');
      }
      var list = Array.isArray(guarded.data)
        ? guarded.data
        : (guarded.data && Array.isArray(guarded.data.rooms) ? guarded.data.rooms : []);
      state.activeRooms = list;
      state.connected = true;
      state.fallbackActive = false;
      emit('autobuilder:rooms-updated', { rooms: list, mode: 'json-websocket', fallback: false });
      return { ok: true, mode: 'json-websocket', rooms: list, data: guarded.data };
    }
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, CFG.timeoutMs) : null;
    try {
      var res = await fetch(target, ctrl ? { signal: ctrl.signal } : undefined);
      var ct = res.headers ? res.headers.get('content-type') : '';
      var text = await res.text();
      if (!res.ok || isHtmlBody(ct, text)) {
        return activateLocalFallback('Respuesta HTML interceptada en HTTP JSON.');
      }
      var parsed = JSON.parse(text);
      var rooms = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.rooms) ? parsed.rooms : []);
      state.activeRooms = rooms;
      state.connected = true;
      emit('autobuilder:rooms-updated', { rooms: rooms, mode: 'json-websocket', fallback: false });
      return { ok: true, mode: 'json-websocket', rooms: rooms, data: parsed };
    } catch (err) {
      return activateLocalFallback(err && err.message ? err.message : 'Error HTTP JSON.');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function connectWebSocket(roomId, customWsUrl) {
    return new Promise(function (resolve) {
      var url = (customWsUrl || CFG.signalingUrl || '').trim();
      if (!url || !/^wss?:/i.test(url) || typeof WebSocket === 'undefined') {
        resolve(activateLocalFallback('Canal WebSocket no configurado; respaldo local activo.'));
        return;
      }
      var settled = false;
      var ws = null;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        try { if (ws) ws.close(); } catch (_) {}
        resolve(activateLocalFallback('Timeout WebSocket (4.5s); cambiando a Un Jugador (Local).'));
      }, CFG.timeoutMs);

      try {
        ws = new WebSocket(url);
        state.ws = ws;
        ws.onopen = function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          state.connected = true;
          state.fallbackActive = false;
          try {
            ws.send(JSON.stringify({ type: 'join_room', roomId: roomId || 'sala-1', peerId: state.peerId }));
          } catch (_) {}
          resolve({ ok: true, mode: 'json-websocket', transport: 'websocket', roomId: roomId || 'sala-1' });
        };
        ws.onmessage = function (ev) {
          try {
            if (isHtmlBody('', ev.data)) return;
            var msg = JSON.parse(String(ev.data || '{}'));
            if (Array.isArray(msg.rooms)) {
              state.activeRooms = msg.rooms;
              emit('autobuilder:rooms-updated', { rooms: msg.rooms, mode: 'json-websocket', fallback: false });
            }
            emit('autobuilder:room-event', msg);
          } catch (_) {}
        };
        ws.onerror = function () {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(activateLocalFallback('Error en WebSocket; cambiando a Un Jugador (Local).'));
          }
        };
      } catch (err) {
        settled = true;
        clearTimeout(timer);
        resolve(activateLocalFallback(err && err.message ? err.message : 'WebSocket no disponible.'));
      }
    });
  }

  async function connectPeerP2P(roomCode) {
    var code = (roomCode || ('SALA-' + Math.random().toString(36).slice(2, 6).toUpperCase())).trim();
    if (typeof RTCPeerConnection === 'undefined') {
      return activateLocalFallback('WebRTC no disponible en este navegador; usando Un Jugador (Local).');
    }
    try {
      var pc = new RTCPeerConnection({ iceServers: CFG.iceServers });
      state.peerConnection = pc;
      var dc = pc.createDataChannel('autobuilder-rooms');
      state.dataChannel = dc;
      dc.onmessage = function (ev) {
        try {
          if (isHtmlBody('', ev.data)) return;
          emit('autobuilder:room-event', JSON.parse(String(ev.data || '{}')));
        } catch (_) {}
      };
      var offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      var roomObj = {
        id: code,
        code: code,
        name: 'Sala P2P ' + code,
        players: 1,
        maxPlayers: 4,
        transport: 'webrtc-peerjs',
        peerId: state.peerId,
        status: 'active'
      };
      state.currentRoom = roomObj;
      if (!state.activeRooms.some(function (r) { return r.code === code; })) {
        state.activeRooms = [roomObj].concat(state.activeRooms);
      }
      state.connected = true;
      state.fallbackActive = false;
      emit('autobuilder:rooms-updated', { rooms: state.activeRooms, mode: 'webrtc-peerjs', fallback: false });
      emit('autobuilder:room-joined', roomObj);
      return { ok: true, mode: 'webrtc-peerjs', room: roomObj, sdpOffer: offer };
    } catch (err) {
      return activateLocalFallback(err && err.message ? err.message : 'Fallo iniciando WebRTC P2P.');
    }
  }

  async function createRoom(nameOrCode) {
    var code = String(nameOrCode || ('SALA-' + Math.random().toString(36).slice(2, 6).toUpperCase())).trim();
    if (state.mode === 'webrtc-peerjs') {
      return connectPeerP2P(code);
    }
    if (state.mode === 'json-websocket' && /^wss?:/i.test(CFG.signalingUrl)) {
      var wsRes = await connectWebSocket(code, CFG.signalingUrl);
      if (wsRes && wsRes.ok) {
        var wsRoom = { id: code, code: code, name: code, players: 1, maxPlayers: 4, transport: 'json-websocket', status: 'active' };
        state.currentRoom = wsRoom;
        state.activeRooms = [wsRoom].concat(state.activeRooms.filter(function (r) { return r.code !== code; }));
        emit('autobuilder:rooms-updated', { rooms: state.activeRooms, mode: 'json-websocket', fallback: false });
        emit('autobuilder:room-joined', wsRoom);
        return { ok: true, room: wsRoom };
      }
      return wsRes;
    }
    return activateLocalFallback('Sala local creada en modo Un Jugador.');
  }

  async function joinRoom(roomCode) {
    if (state.mode === 'single-player-local' || !CFG.signalingUrl) {
      return activateLocalFallback('Unido en modo Un Jugador (Local).');
    }
    return createRoom(roomCode);
  }

  function sendEvent(payload) {
    var serialized = JSON.stringify(payload || {});
    if (state.dataChannel && state.dataChannel.readyState === 'open') {
      state.dataChannel.send(serialized);
      return true;
    }
    if (state.ws && state.ws.readyState === 1) {
      state.ws.send(serialized);
      return true;
    }
    return false;
  }

  async function refreshActiveRooms() {
    if (state.mode === 'single-player-local') {
      return activateLocalFallback('Salas Activas en modo Un Jugador (Local).');
    }
    if (state.mode === 'webrtc-peerjs') {
      if (state.activeRooms.length === 0) {
        return connectPeerP2P('SALA-P2P');
      }
      emit('autobuilder:rooms-updated', { rooms: state.activeRooms, mode: 'webrtc-peerjs', fallback: false });
      return { ok: true, mode: 'webrtc-peerjs', rooms: state.activeRooms };
    }
    if (/^wss?:/i.test(CFG.signalingUrl)) {
      return connectWebSocket('salas-activas', CFG.signalingUrl);
    }
    return fetchRoomsHttpJson(CFG.signalingUrl);
  }

  // Bridge relative /api/rooms & /salas calls directly into Salas Activas without editing source files
  var prevFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  if (prevFetch) {
    window.fetch = async function (input, init) {
      var reqUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      var method = (init && init.method ? init.method : 'GET').toUpperCase();
      var isRoomsEndpoint = /\/(api\/(rooms?|salas?|lobby)|salas-activas)(\?|$|\/)?/i.test(reqUrl);
      var pointsToHtmlUi = false;
      try {
        if (CFG.auditedPublicUrl && reqUrl) {
          pointsToHtmlUi = new URL(reqUrl, window.location.href).origin === new URL(CFG.auditedPublicUrl).origin;
        }
      } catch (_) {}

      if (isRoomsEndpoint && (state.mode === 'single-player-local' || pointsToHtmlUi || reqUrl.indexOf('/api/') === 0)) {
        if (method === 'POST') {
          var bodyName = 'SALA-1';
          try {
            if (init && typeof init.body === 'string') {
              var parsedBody = JSON.parse(init.body);
              bodyName = parsedBody.code || parsedBody.name || parsedBody.roomId || bodyName;
            }
          } catch (_) {}
          var created = await createRoom(bodyName);
          return new Response(JSON.stringify(created), {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
          });
        }
        var roomsResult = await refreshActiveRooms();
        return new Response(JSON.stringify(roomsResult), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
      return prevFetch(input, init);
    };
  }

  window.__AUTOBUILDER_ROOMS__ = {
    list: function () { return state.activeRooms.slice(); },
    refresh: refreshActiveRooms,
    create: createRoom,
    join: joinRoom,
    leave: function () {
      state.currentRoom = null;
      if (state.ws) { try { state.ws.close(); } catch (_) {} state.ws = null; }
      if (state.peerConnection) { try { state.peerConnection.close(); } catch (_) {} state.peerConnection = null; }
    }
  };

  window.__AUTOBUILDER_MULTIPLAYER__ = {
    __installed: true,
    mode: state.mode,
    getActiveRooms: function () { return state.activeRooms.slice(); },
    refreshActiveRooms: refreshActiveRooms,
    createRoom: createRoom,
    joinRoom: joinRoom,
    connectWebSocket: connectWebSocket,
    connectPeerP2P: connectPeerP2P,
    fetchRoomsHttpJson: fetchRoomsHttpJson,
    sendEvent: sendEvent,
    activateLocalFallback: activateLocalFallback,
    getStatus: function () {
      return {
        mode: state.mode,
        connected: state.connected,
        fallbackActive: state.fallbackActive,
        fallbackReason: state.fallbackReason,
        currentRoom: state.currentRoom,
        roomsCount: state.activeRooms.length
      };
    }
  };
})();

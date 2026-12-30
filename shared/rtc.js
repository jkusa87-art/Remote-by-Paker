/* Pomoc i Dostęp Zdalny by Paker — rdzeń połączeń.
   Sygnalizacja: serwer zgodny z PeerJS (domyślnie publiczny 0.peerjs.com), sam obraz i dane idą bezpośrednio
   między urządzeniami (WebRTC, szyfrowanie DTLS-SRTP). Hasło sprawdzane wyzwaniem HMAC-SHA256 powiązanym
   z odciskami certyfikatów DTLS obu stron, więc serwer pośredniczący nie może podszyć się pod żadną ze stron.
   Plik działa w przeglądarce, w Electronie i w WebView Androida (strona sterująca). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PakerRTC = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PREFIX = 'pakerrd-';
  const DEFAULTS = {
    signal: 'wss://public:public@public.cloud.shiftr.io wss://broker.emqx.io:8084/mqtt wss://broker.hivemq.com:8884/mqtt',
    ice: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }],
  };
  const LEVEL = { VIEW: 1, CONTROL: 2, FULL: 3 };
  const PW_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

  /* ---------- SHA-256 / HMAC (bez WebCrypto: działa też w WebView z file://) ---------- */
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function utf8(s) { return new TextEncoder().encode(String(s)); }
  function sha256(bytes) {
    const l = bytes.length, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n);
    m.set(bytes); m[l] = 0x80;
    const dv = new DataView(m.buffer); dv.setUint32(n - 4, l * 8); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), W = new Uint32Array(64);
    const r = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = W[i - 15], b = W[i - 2];
        W[i] = (W[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + W[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i]);
    return out;
  }
  function hmac(key, msg) {
    let k = utf8(key); if (k.length > 64) k = sha256(k);
    const ip = new Uint8Array(64 + msg.length), op = new Uint8Array(96);
    for (let i = 0; i < 64; i++) { ip[i] = (k[i] || 0) ^ 0x36; op[i] = (k[i] || 0) ^ 0x5c; }
    ip.set(msg, 64); op.set(sha256(ip), 64);
    return hex(sha256(op));
  }
  function hex(b) { return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(''); }
  function rnd(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
  function fingerprint(sdp) { const m = /a=fingerprint:\S+\s+([0-9A-Fa-f:]+)/.exec(sdp || ''); return m ? m[1].toUpperCase() : ''; }
  function proof(password, nonce, fpHost, fpCtl) { return hmac(normPw(password), utf8(nonce + '|' + fpHost + '|' + fpCtl)); }
  function normPw(p) { return String(p || '').trim().toLowerCase(); }
  function newPassword() { const b = rnd(6); return Array.from(b, (x) => PW_ALPHABET[x % PW_ALPHABET.length]).join(''); }
  function newId() { const b = rnd(4); let n = 0; for (const x of b) n = n * 256 + x; return String(100000000 + (n % 900000000)); }
  function fmtId(id) { return String(id).replace(/\D/g, '').replace(/(\d{3})(?=\d)/g, '$1 '); }
  function eq(a, b) { a = String(a); b = String(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

  /* ---------- emiter ---------- */
  class Emitter {
    constructor() { this._h = {}; }
    on(e, f) { (this._h[e] = this._h[e] || []).push(f); return this; }
    off(e, f) { this._h[e] = (this._h[e] || []).filter((x) => x !== f); }
    emit(e, ...a) { for (const f of (this._h[e] || []).slice()) { try { f(...a); } catch (err) { console.error(err); } } }
  }

  /* ---------- sygnalizacja przez publiczne brokery MQTT (WebSocket) ----------
     Każde urządzenie słucha na temacie wyliczonym z jego ID (skrót SHA-256, więc ID nie widać w sieci).
     Treść jest szyfrowana AES-GCM kluczem wyliczonym z ID udostępniającego, a wiadomość idzie przez kilka
     brokerów naraz (duplikaty są odrzucane) – gdy jeden nie działa, połączenie i tak dochodzi do skutku. */
  const TOPIC = (id) => 'pakerrd/v1/' + hex(sha256(utf8('topic|' + id))).slice(0, 32);
  const MAX_SIGNAL = 256 * 1024, MAX_BUFFER = 2 * MAX_SIGNAL, MAX_QUEUE = 64, MAX_ICE = 128;
  const keyCache = Object.create(null);
  function validSignal(m, now = Date.now()) {
    return !!m && typeof m === 'object' && typeof m.i === 'string' && /^[0-9a-f]{16}$/.test(m.i)
      && typeof m.src === 'string' && /^pakerrd-(?:[1-9]\d{8}|c[0-9a-f]{16})$/.test(m.src)
      && Number.isSafeInteger(m.t) && Math.abs(now - m.t) <= 600000
      && ['OFFER', 'ANSWER', 'CANDIDATE', 'LEAVE'].includes(m.type)
      && m.payload && typeof m.payload === 'object' && !Array.isArray(m.payload)
      && (!['OFFER', 'ANSWER'].includes(m.type) || (typeof m.payload.sdp === 'string' && m.payload.sdp.length > 0))
      && (m.type !== 'CANDIDATE' || (m.payload.c && typeof m.payload.c === 'object' && !Array.isArray(m.payload.c)));
  }
  function aesKey(id) { return keyCache[id] || (keyCache[id] = crypto.subtle.importKey('raw', sha256(utf8('key|' + id)), 'AES-GCM', false, ['encrypt', 'decrypt'])); }
  async function seal(id, text) { const iv = rnd(12); const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(id), utf8(text))); const o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return o; }
  async function open_(id, u8) { const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12) }, await aesKey(id), u8.subarray(12)); return new TextDecoder().decode(p); }
  function mqLen(n) { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return o; }
  function mqStr(s) { const b = utf8(s); return [b.length >> 8, b.length & 255, ...b]; }
  function mqPkt(t, body) { const h = [t, ...mqLen(body.length)], o = new Uint8Array(h.length + body.length); o.set(h); o.set(body, h.length); return o; }
  class MqttConn extends Emitter {
    constructor(url, topic) {
      super(); this.topic = topic;
      const m = /^(wss?:\/\/)([^:@/]+):([^@/]*)@(.*)$/.exec(url); /* użytkownik:hasło@ w adresie brokera */
      this.url = m ? m[1] + m[4] : url; this.user = m ? decodeURIComponent(m[2]) : ''; this.pass = m ? decodeURIComponent(m[3]) : ''; this.ready = false; this.closed = false; this.retry = 0; this.buf = new Uint8Array(0); }
    connect() {
      let ws; try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { this._later(); return; }
      this.buf = new Uint8Array(0); this.ws = ws; ws.binaryType = 'arraybuffer';
      ws.onopen = () => ws.send(mqPkt(0x10, [...mqStr('MQTT'), 4, this.user ? 0xc2 : 2, 0, 60, ...mqStr('pk' + hex(rnd(8))), ...(this.user ? [...mqStr(this.user), ...mqStr(this.pass)] : [])]));
      ws.onmessage = (ev) => {
        if (ws !== this.ws || this.closed) return;
        if (!(ev.data instanceof ArrayBuffer) || ev.data.byteLength + this.buf.length > MAX_BUFFER) { this._reject(); return; }
        const u = new Uint8Array(ev.data), n = new Uint8Array(this.buf.length + u.length); n.set(this.buf); n.set(u, this.buf.length); this.buf = n; this._parse();
      };
      ws.onclose = () => { if (ws !== this.ws) return; this.buf = new Uint8Array(0); const was = this.ready; this.ready = false; clearInterval(this.ping); if (was) this.emit('down'); if (!this.closed) this._later(); };
      ws.onerror = () => {};
    }
    _reject() { this.buf = new Uint8Array(0); this.ws.close(); }
    _parse() {
      for (;;) {
        const b = this.buf; if (b.length < 2) return;
        let len = 0, mul = 1, i = 1;
        for (;; i++) { if (i >= b.length) return; len += (b[i] & 127) * mul; mul *= 128; if (!(b[i] & 128)) break; if (i >= 4) { this._reject(); return; } }
        if (len > MAX_SIGNAL) { this._reject(); return; }
        const start = i + 1, end = start + len; if (b.length < end) return;
        const t = b[0] & 0xf0, body = b.subarray(start, end); this.buf = b.slice(end);
        if (t === 0x20) { if (body.length === 2 && body[1] === 0) this.ws.send(mqPkt(0x82, [0, 1, ...mqStr(this.topic), 0])); else this.ws.close(); }
        else if (t === 0x90) { if (body.length !== 3 || body[0] !== 0 || body[1] !== 1 || body[2] !== 0) { this._reject(); return; } this.ready = true; this.retry = 0; clearInterval(this.ping); this.ping = setInterval(() => { try { this.ws.send(new Uint8Array([0xc0, 0])); } catch (e) { /* nic */ } }, 30000); this.emit('ready'); }
        else if (t === 0x30) {
          if (body.length < 2 || (b[0] & 6) !== 0) { this._reject(); return; }
          const tl = (body[0] << 8) | body[1], off = 2 + tl;
          if (!tl || off > body.length) { this._reject(); return; }
          if (this.ready && new TextDecoder().decode(body.subarray(2, off)) === this.topic) this.emit('data', body.slice(off));
        }
      }
    }
    publish(topic, payload) { if (!this.ready || payload.length + utf8(topic).length + 2 > MAX_SIGNAL || this.ws.bufferedAmount > MAX_BUFFER) return false; try { this.ws.send(mqPkt(0x30, [...mqStr(topic), ...payload])); return true; } catch (e) { return false; } }
    _later() { clearTimeout(this.rt); const cap = Math.min(30000, 1000 * Math.pow(2, this.retry++)); const d = Math.floor(cap / 2 + Math.random() * cap / 2); this.rt = setTimeout(() => { if (!this.closed) this.connect(); }, d); }
    close() { this.closed = true; clearInterval(this.ping); clearTimeout(this.rt); try { if (this.ws) { if (this.ws.readyState === 1) this.ws.send(new Uint8Array([0xe0, 0])); this.ws.close(); } } catch (e) { /* nic */ } }
  }
  class Signal extends Emitter {
    /* opts: { signal: 'wss://… wss://…', id: własne ID, keyId: ID udostępniającego (klucz szyfrowania) } */
    constructor(opts) { super(); this.o = opts; this.open = false; this.seen = new Set(); this.conns = []; this.qIn = Promise.resolve(); this.qOut = Promise.resolve(); this.pendingIn = 0; this.pendingOut = 0; this.closed = false; }
    connect() {
      const urls = String(this.o.signal || DEFAULTS.signal).split(/[\s,]+/).filter(Boolean);
      for (const u of urls) {
        const c = new MqttConn(u, TOPIC(this.o.id));
        c.queue = [];
        c.on('ready', () => { const q = c.queue.splice(0); for (const [t, b, at] of q) if (Date.now() - at < 30000) c.publish(t, b); if (!this.open) { this.open = true; this.emit('open'); } });
        c.on('down', () => { if (this.open && !this.conns.some((x) => x.ready)) { this.open = false; this.emit('down'); } });
        c.on('data', (u8) => this._enqueue(u8));
        this.conns.push(c); c.connect();
      }
      this.retryTimer = setTimeout(() => { if (!this.closed && !this.open) this.emit('retry'); }, 8000);
    }
    _enqueue(u8) {
      if (this.closed || u8.length < 28 || u8.length > MAX_SIGNAL || this.pendingIn >= MAX_QUEUE) return false;
      this.pendingIn++;
      this.qIn = this.qIn.then(() => this._in(u8)).catch(() => {}).finally(() => { this.pendingIn--; });
      return true;
    }
    async _in(u8) {
      if (this.closed) return;
      let m; try { m = JSON.parse(await open_(this.o.keyId, u8)); } catch (e) { return; }
      if (this.closed || !validSignal(m) || this.seen.has(m.i) || m.src === this.o.id) return;
      this.seen.add(m.i); if (this.seen.size > 2000) this.seen = new Set(Array.from(this.seen).slice(-500));
      this.emit('msg', m.src, m.type, m.payload || {});
    }
    send(dst, type, payload) {
      if (this.closed || this.pendingOut >= MAX_QUEUE) return false;
      const text = JSON.stringify({ i: hex(rnd(8)), t: Date.now(), src: this.o.id, type, payload });
      if (utf8(text).length > MAX_SIGNAL - 128) return false;
      this.pendingOut++;
      this.qOut = this.qOut.then(async () => {
        const body = await seal(this.o.keyId, text), topic = TOPIC(dst);
        if (this.closed) return;
        for (const c of this.conns) if (!c.publish(topic, body)) {
          c.queue = c.queue.filter(([, , at]) => Date.now() - at < 30000);
          if (c.queue.length >= MAX_QUEUE) c.queue.shift();
          c.queue.push([topic, body, Date.now()]);
        }
      }).catch(() => {}).finally(() => { this.pendingOut--; });
      return true;
    }
    close() { this.closed = true; clearTimeout(this.retryTimer); for (const c of this.conns) { c.queue = []; c.close(); } this.conns = []; this.open = false; }
  }

  /* ---------- wspólne: kanał danych z kolejką i plikami ---------- */
  const CHUNK = 48 * 1024;
  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; }

  class Peer extends Emitter {
    constructor(opts) { super(); this.o = opts; this.pc = null; this.dc = null; this.files = {}; this.closedFlag = false; }
    _pc() {
      const pc = new RTCPeerConnection({ iceServers: this.o.ice || DEFAULTS.ice });
      pc.onconnectionstatechange = () => {
        this.emit('state', pc.connectionState);
        if (pc.connectionState === 'failed') this.close('net');
      };
      pc.oniceconnectionstatechange = () => { if (pc.iceConnectionState === 'disconnected') { clearTimeout(this._dt); this._dt = setTimeout(() => { if (pc.iceConnectionState === 'disconnected') this.close('net'); }, 15000); } };
      this.pc = pc; return pc;
    }
    _bindDc(dc) {
      this.dc = dc;
      dc.onopen = () => this.emit('dcopen');
      dc.onclose = () => this.close('closed');
      dc.binaryType = 'arraybuffer';
      dc.onmessage = (ev) => { if (typeof ev.data !== 'string') { if (this.fileMode && ev.data instanceof ArrayBuffer) this.emit('fbin', new Uint8Array(ev.data)); return; } let m; try { m = JSON.parse(ev.data); } catch (e) { return; } this._onMsg(m); };
    }
    send(m) { if (this.dc && this.dc.readyState === 'open') { try { this.dc.send(JSON.stringify(m)); return true; } catch (e) { return false; } } return false; }
    sendBin(u8) { if (this.dc && this.dc.readyState === 'open') { try { this.dc.send(u8); return true; } catch (e) { return false; } } return false; }
    buffered() { return this.dc ? this.dc.bufferedAmount : 0; }
    async _drain() { const dc = this.dc; while (dc && dc.readyState === 'open' && dc.bufferedAmount > 1 << 20) await new Promise((r) => setTimeout(r, 30)); }
    async sendFile(name, bytes, onProgress) {
      const id = hex(rnd(6)); const size = bytes.length;
      this.send({ t: 'file-start', id, name: String(name).slice(0, 200), size });
      for (let o = 0; o < size; o += CHUNK) {
        if (this.closedFlag) return false;
        await this._drain();
        this.send({ t: 'file-chunk', id, d: b64(bytes.subarray(o, o + CHUNK)) });
        if (onProgress) onProgress(Math.min(1, (o + CHUNK) / size));
      }
      this.send({ t: 'file-end', id });
      return true;
    }
    _file(m, allowed) {
      if (m.t === 'file-start') {
        if (!allowed) { this.send({ t: 'file-refused', id: m.id }); return; }
        if (!(m.size >= 0 && m.size <= 2 * 1024 * 1024 * 1024)) return;
        this.files[m.id] = { name: m.name, size: m.size, parts: [], got: 0 };
        this.emit('file-progress', { id: m.id, name: m.name, p: 0, dir: 'in' });
      } else if (m.t === 'file-chunk') {
        const f = this.files[m.id]; if (!f) return;
        const u = unb64(m.d); f.parts.push(u); f.got += u.length;
        this.emit('file-progress', { id: m.id, name: f.name, p: f.size ? f.got / f.size : 1, dir: 'in' });
      } else if (m.t === 'file-end') {
        const f = this.files[m.id]; if (!f) return; delete this.files[m.id];
        const all = new Uint8Array(f.got); let o = 0; for (const p of f.parts) { all.set(p, o); o += p.length; }
        this.emit('file', { name: f.name, bytes: all });
      }
    }
    /* ---- rozmowa głosowa / wideo (te same połączenie, osobne ścieżki) ---- */
    _callTrack(e) {
      if (this.screenTx && e.transceiver === this.screenTx) return false;
      if (!this.remoteCall) this.remoteCall = new MediaStream();
      if (!this.remoteCall.getTracks().includes(e.track)) this.remoteCall.addTrack(e.track);
      this.emit('call-stream', this.remoteCall);
      return true;
    }
    callTransceivers() { return this.pc ? this.pc.getTransceivers().filter((t) => t !== this.screenTx && t.mid !== null && !t.stopped && (this.callMids || []).includes(t.mid)) : []; }
    async attachCall() {
      const st = this.localCall; const tx = this.callTransceivers();
      for (const t of tx) {
        const kind = t.receiver.track && t.receiver.track.kind; const tr = st ? st.getTracks().find((x) => x.kind === kind) || null : null;
        try { t.direction = 'sendrecv'; await t.sender.replaceTrack(tr); if (tr && st) t.sender.setStreams && t.sender.setStreams(st); } catch (e) { /* nic */ }
      }
    }
    stopLocalCall() {
      if (this.localCall) this.localCall.getTracks().forEach((t) => t.stop());
      this.localCall = null;
      for (const t of this.callTransceivers()) { try { t.sender.replaceTrack(null); } catch (e) { /* nic */ } }
    }
    endCall(silent) {
      if (!this.call) return;
      if (!silent) this.send({ t: 'call-end' });
      this.stopLocalCall(); this.call = null;
      this.emit('call', null);
    }
    _onCallMsg(m) {
      if (m.t === 'call-req') { if (this.call) { this.send({ t: 'call-no', busy: true }); return true; } this.call = { state: 'in', video: !!m.video }; this.emit('call', this.call); return true; }
      if (m.t === 'call-no') { this.stopLocalCall(); this.call = null; this.emit('call', null); this.emit('call-declined', m); return true; }
      if (m.t === 'call-end') { this.endCall(true); return true; }
      if (m.t === 'call-mids') { this.callMids = m.mids || []; return true; }
      return false;
    }
    close(reason) {
      if (this.closedFlag) return; this.closedFlag = true;
      try { this.stopLocalCall(); } catch (e) { /* nic */ }
      try { this.send({ t: 'bye' }); } catch (e) { /* nic */ }
      try { this.dc && this.dc.close(); } catch (e) { /* nic */ }
      try { this.pc && this.pc.close(); } catch (e) { /* nic */ }
      this.emit('closed', reason || 'closed');
    }
  }

  /* ---------- strona UDOSTĘPNIAJĄCA (host) ---------- */
  /* opts: { signal, key, ice, id, token, getPasswords():[...], name, os, caps, decide(req)->Promise<level|0>, media(displayIndex)->Promise<MediaStream>, handle(msg, session) } */
  class Host extends Emitter {
    constructor(opts) {
      super(); this.o = opts; this.sessions = new Map(); this.fails = []; this.sig = null;
    }
    start() {
      const o = this.o;
      this.sig = new Signal({ signal: o.signal || DEFAULTS.signal, id: PREFIX + o.id, keyId: PREFIX + o.id });
      this.sig.on('open', () => this.emit('online'));
      this.sig.on('down', () => this.emit('offline'));
      this.sig.on('retry', () => this.emit('offline'));
      this.sig.on('taken', () => this.emit('taken'));
      this.sig.on('error', (e) => this.emit('error', e));
      this.sig.on('msg', (src, type, p) => this._sig(src, type, p));
      this.sig.connect();
    }
    stop() { if (this.sig) this.sig.close(); for (const s of this.sessions.values()) s.close('stopped'); this.sessions.clear(); }
    locked() { const now = Date.now(); this.fails = this.fails.filter((t) => now - t < 10 * 60000); return this.fails.length >= 8; }
    async _sig(src, type, p) {
      if (!src.startsWith(PREFIX)) return;
      let s = this.sessions.get(src);
      if (type === 'OFFER' && p.sdp) {
        if (s) s.close('replaced');
        const all = Array.from(this.sessions.values());
        if (all.length >= 14 || all.filter((x) => !x.fileMode).length >= 3) { this.sig.send(src, 'LEAVE', { reason: 'busy' }); return; }
        s = new HostSession(this, src); this.sessions.set(src, s);
        s.on('closed', () => { if (this.sessions.get(src) === s) this.sessions.delete(src); this.emit('change'); });
        try { await s.answer(p.sdp); } catch (e) { s.close('error'); }
      } else if (type === 'CANDIDATE' && s && p.c) s.remoteIce(p.c);
      else if (type === 'LEAVE' && s) s.close('remote');
    }
    active() { return Array.from(this.sessions.values()).filter((s) => s.level > 0); }
  }

  class HostSession extends Peer {
    async remoteIce(c) { if (!this.pc || !this.pc.remoteDescription) { this._iceQ = this._iceQ || []; if (this._iceQ.length < MAX_ICE) this._iceQ.push(c); return; } try { await this.pc.addIceCandidate(c); } catch (e) { /* stary kandydat */ } }
    constructor(host, src) {
      super(host.o); this.host = host; this.src = src; this.level = 0; this.nonce = hex(rnd(16)); this.peerName = ''; this.want = 1; this.stream = null; this.display = 0; this.privacy = false;
    }
    async answer(sdp) {
      const pc = this._pc();
      pc.onicecandidate = (e) => { if (e.candidate) this.host.sig.send(this.src, 'CANDIDATE', { c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
      pc.ondatachannel = (e) => { if (e.channel.label === 'ctl') this._bindDc(e.channel); else if (e.channel.label === 'lan') { if (this.onLan) this.onLan(e.channel); else e.channel.close(); } };
      pc.ontrack = (e) => this._callTrack(e);
      await pc.setRemoteDescription({ type: 'offer', sdp });
      for (const c of (this._iceQ || []).splice(0)) { try { await pc.addIceCandidate(c); } catch (e) { /* nic */ } }
      this.screenTx = pc.getTransceivers()[0];
      const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
      this.host.sig.send(this.src, 'ANSWER', { sdp: pc.localDescription.sdp });
      this._authTimer = setTimeout(() => { if (!this.level && !this.fileMode) this.close('timeout'); }, 120000);
    }
    async _onMsg(m) {
      const H = this.host, o = H.o;
      if (m.t === 'bye') { this.close('remote'); return; }
      if (m.t === 'hello') {
        this.peerName = String(m.name || '').slice(0, 60); this.want = [1, 2, 3].includes(m.want) ? m.want : 1; this.peerOs = String(m.os || '').slice(0, 30); this.peerId = /^[1-9]\d{8}$/.test(m.pid) ? String(m.pid) : ''; this.wantFiles = m.files === true;
        this.send({ t: 'challenge', nonce: this.nonce, name: o.name, os: o.os, v: 1 });
        return;
      }
      if (m.t === 'auth') {
        if (this.level || this._deciding || this.fileMode) return;
        if (!this.wantFiles && H.locked()) { this.send({ t: 'auth-fail', locked: true }); this.close('locked'); return; }
        const fpH = fingerprint(this.pc.localDescription.sdp), fpC = fingerprint(this.pc.remoteDescription.sdp);
        const pws = (o.getPasswords() || []).filter(Boolean);
        /* klucz do plików działa tylko dla plików, a hasło do ekranu tylko dla ekranu */
        const hit = pws.find((p) => !!(p.files || p.pair) === !!this.wantFiles && eq(proof(p.pw, this.nonce, fpH, fpC), m.mac || ''));
        /* odłączony telefon próbujący wysłać plik nie może zablokować pomocy ani zmieniać hasła */
        if (!hit && this.wantFiles) { H.emit('badfiles'); this.send({ t: 'auth-fail' }); this.close('badpw'); return; }
        if (!hit) {
          H.fails.push(Date.now()); H.emit('badpw');
          this.send({ t: 'auth-fail', locked: H.locked() }); this.close('badpw'); return;
        }
        if (hit.files || hit.pair) { this.fileMode = true; clearTimeout(this._authTimer); this.send({ t: 'files-ok' }); H.emit(hit.pair ? 'pair' : 'files', this, hit); return; }
        this.permanent = !!hit.permanent; this.acct = !!hit.acct;
        this._deciding = true; this.send({ t: 'wait' });
        let level = 0;
        try { level = await o.decide({ session: this, name: this.peerName, os: this.peerOs, want: this.want, permanent: !!hit.permanent, acct: !!hit.acct }); } catch (e) { level = 0; }
        this._deciding = false;
        if (this.closedFlag) return;
        if (!level) { this.send({ t: 'denied' }); this.close('denied'); return; }
        clearTimeout(this._authTimer);
        this.level = level;
        this.send({ t: 'accepted', level, caps: o.caps(level), displays: o.displays ? await o.displays() : [] });
        H.emit('change');
        await this._startMedia(0);
        return;
      }
      if (m.t === 'code' && this._codeCb) { const f = this._codeCb; this._codeCb = null; f(String(m.v || '').slice(0, 12)); return; }
      if (this.fileMode) { if (m.t === 'f') this.emit('fmsg', m); return; }
      if (!this.level) return;
      if (m.t === 'sdp' && m.answer) { try { await this.pc.setRemoteDescription({ type: 'answer', sdp: m.answer }); } catch (e) { console.error(e); } return; }
      if (m.t === 'ice' && m.c) { try { await this.pc.addIceCandidate(m.c); } catch (e) { /* nic */ } return; }
      if (m.t === 'display') { await this._startMedia(m.i | 0); return; }
      if (m.t === 'quality') {
        const tx = this.screenTx, snd = tx && tx.sender; const br = { low: 1200000, med: 3000000, high: 6000000 }[m.q] || 6000000;
        if (snd) { try { const p = snd.getParameters(); p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}]; p.encodings[0].maxBitrate = br; p.degradationPreference = m.q === 'low' ? 'maintain-framerate' : 'maintain-resolution'; await snd.setParameters(p); } catch (e) { /* nieobsługiwane */ } }
        return;
      }
      if (m.t === 'file-start' || m.t === 'file-chunk' || m.t === 'file-end') { this._file(m, this.level >= LEVEL.FULL); return; }
      if (m.t === 'chat') { this.emit('chat', String(m.s || '').slice(0, 4000)); return; }
      if (this._onCallMsg(m)) return;
      if (m.t === 'call-ok') { if (this.call) await this.startCall(); return; }
      try { await o.handle(m, this); } catch (e) { console.error(e); }
    }
    /* dodatkowy kod z aplikacji uwierzytelniającej, zanim host przyzna dostęp */
    askCode(again) { this.send({ t: 'need-code', again: !!again }); return new Promise((r) => { this._codeCb = r; this.on('closed', () => r('')); }); }
    async _startMedia(i) {
      const o = this.host.o;
      let st;
      try { st = await o.media(i); } catch (e) { this.send({ t: 'info', k: 'nomedia' }); return; }
      this.display = i;
      const track = st.getVideoTracks()[0];
      try { if (track.contentHint !== undefined) track.contentHint = 'detail'; } catch (e) { /* nic */ }
      const old = this.stream; this.stream = st;
      const tx = this.screenTx, snd = tx.sender;
      if (this._screenSent) { if (!this.guarded) await snd.replaceTrack(track); }
      else {
        this._screenSent = true;
        tx.direction = 'sendonly';
        await snd.replaceTrack(this.guarded ? null : track);
        try { snd.setStreams && snd.setStreams(st); } catch (e) { /* nic */ }
        try { const p = snd.getParameters(); p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}]; p.encodings[0].maxBitrate = 6000000; p.degradationPreference = 'maintain-resolution'; await snd.setParameters(p); } catch (e) { /* nieobsługiwane */ }
        this.pc.onicecandidate = (e) => { if (e.candidate) this.send({ t: 'ice', c: e.candidate.toJSON() }); };
        const off = await this.pc.createOffer(); await this.pc.setLocalDescription(off);
        this.send({ t: 'sdp', offer: this.pc.localDescription.sdp });
      }
      track.onended = () => { if (this.stream === st) this.send({ t: 'info', k: 'ended' }); };
      if (old && old !== st) old.getTracks().forEach((t) => t.stop());
      this.send({ t: 'display', i });
    }
    /* rozmowa: host zawsze prowadzi negocjację (jedna strona składa oferty – bez kolizji) */
    requestCall(video, stream) { this.localCall = stream; this.call = { state: 'out', video: !!video }; this.send({ t: 'call-req', video: !!video }); this.emit('call', this.call); }
    async acceptCall(stream) { this.localCall = stream; await this.startCall(); }
    declineCall() { this.call = null; this.send({ t: 'call-no' }); this.emit('call', null); }
    async startCall() {
      if (!this.call) return;
      this.call.state = 'on'; this.emit('call', this.call);
      let tx = this.callTransceivers();
      if (!tx.length) {
        const st = this.localCall || new MediaStream();
        const a = st.getAudioTracks()[0], v = st.getVideoTracks()[0];
        const ta = this.pc.addTransceiver(a || 'audio', { direction: 'sendrecv', streams: [st] });
        const tv = this.pc.addTransceiver(v || 'video', { direction: 'sendrecv', streams: [st] });
        const off = await this.pc.createOffer(); await this.pc.setLocalDescription(off);
        this.callMids = [ta.mid, tv.mid];
        this.send({ t: 'call-mids', mids: this.callMids });
        this.send({ t: 'sdp', offer: this.pc.localDescription.sdp });
      } else await this.attachCall();
      this.send({ t: 'call-start', video: this.call.video });
    }
    /* ochrona przed oszustwami: wstrzymanie obrazu i sterowania */
    async setGuard(on, what) {
      on = !!on; if (this.guarded === on) return; this.guarded = on;
      const snd = this.screenTx && this.screenTx.sender;
      try { if (snd) await snd.replaceTrack(on ? null : (this.stream && this.stream.getVideoTracks()[0]) || null); } catch (e) { /* nic */ }
      this.send({ t: 'guard', on, what: what || '' });
    }
    setLevel(l) { this.level = l; this.send({ t: 'level', level: l, caps: this.host.o.caps(l) }); this.host.emit('change'); }
    close(reason) {
      if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
      clearTimeout(this._authTimer);
      super.close(reason);
    }
  }

  /* ---------- strona STERUJĄCA ---------- */
  class Controller extends Peer {
    /* opts: { signal, key, ice, target, password, want, name, os } */
    constructor(opts) { super(opts); this.level = 0; this.caps = {}; this.myId = PREFIX + 'c' + hex(rnd(8)); this.stream = null; }
    connect() {
      const o = this.o, dst = PREFIX + String(o.target).replace(/\D/g, '');
      this.dst = dst;
      const sig = this.sig = new Signal({ signal: o.signal || DEFAULTS.signal, id: this.myId, keyId: dst });
      this.emit('phase', 'signal');
      const giveUp = setTimeout(() => { if (!this.dc || this.dc.readyState !== 'open') this.close(sig.open ? 'nopeer' : 'nosignal'); }, 25000);
      sig.on('open', async () => {
        if (this.pc) return;
        this.emit('phase', 'peer');
        const pc = this._pc();
        if (!o.files) this.screenTx = pc.addTransceiver('video', { direction: 'recvonly' });
        this._bindDc(pc.createDataChannel('ctl', { ordered: true }));
        pc.onicecandidate = (e) => { if (e.candidate) sig.send(dst, 'CANDIDATE', { c: e.candidate.toJSON() }); };
        pc.ontrack = (e) => { if (this._callTrack(e)) return; this.stream = new MediaStream([e.track]); this.emit('stream', this.stream); };
        const off = await pc.createOffer(); await pc.setLocalDescription(off);
        sig.send(dst, 'OFFER', { sdp: pc.localDescription.sdp });
      });
      sig.on('msg', async (src, type, p) => {
        if (src !== dst || !this.pc) return;
        if (type === 'ANSWER' && p.sdp) {
          if (this.pc.remoteDescription) return;
          try { await this.pc.setRemoteDescription({ type: 'answer', sdp: p.sdp }); } catch (e) { this.close('error'); return; }
          for (const c of (this._iceQ || []).splice(0)) { try { await this.pc.addIceCandidate(c); } catch (e) { /* nic */ } }
        } else if (type === 'CANDIDATE' && p.c) {
          if (!this.pc.remoteDescription) { this._iceQ = this._iceQ || []; if (this._iceQ.length < MAX_ICE) this._iceQ.push(p.c); return; }
          try { await this.pc.addIceCandidate(p.c); } catch (e) { /* nic */ }
        }
        else if (type === 'LEAVE') this.close(p && p.reason === 'busy' ? 'busy' : 'remote');
      });
      sig.on('expire', (src) => { if (src === dst) this.close('nopeer'); });
      sig.on('error', () => {});
      this.on('dcopen', () => { clearTimeout(giveUp); this.emit('phase', 'auth'); this.send({ t: 'hello', v: 1, name: o.name, want: o.want, os: o.os, files: o.files ? true : undefined, pid: o.pid }); });
      this.on('closed', () => { clearTimeout(giveUp); sig.close(); });
      sig.connect();
    }
    async _onMsg(m) {
      if (m.t === 'bye') { this.close('remote'); return; }
      if (m.t === 'challenge') {
        this.peerName = String(m.name || '').slice(0, 60); this.peerOs = String(m.os || '');
        const fpH = fingerprint(this.pc.remoteDescription.sdp), fpC = fingerprint(this.pc.localDescription.sdp);
        this.send({ t: 'auth', mac: proof(this.o.password, m.nonce, fpH, fpC) });
        return;
      }
      if (m.t === 'auth-fail') { this.close(m.locked ? 'locked' : 'badpw'); return; }
      if (this.o.files) { /* połączenie tylko do plików */
        if (m.t === 'files-ok') { this.fileMode = true; this.emit('files'); } else if (this.fileMode && m.t === 'f') this.emit('fmsg', m); else if (m.t === 'wait') this.close('badpw');
        return;
      }
      if (m.t === 'wait') { this.emit('phase', 'wait'); return; }
      if (m.t === 'need-code') { this.emit('need-code', !!m.again); return; }
      if (m.t === 'denied') { this.close('denied'); return; }
      if (m.t === 'accepted' || m.t === 'level') {
        this.level = m.level; this.caps = m.caps || {}; if (m.displays) this.displays = m.displays;
        this.emit(m.t === 'accepted' ? 'accepted' : 'level', m); return;
      }
      if (m.t === 'sdp' && m.offer) {
        this.pc.onicecandidate = (e) => { if (e.candidate) this.send({ t: 'ice', c: e.candidate.toJSON() }); };
        await this.pc.setRemoteDescription({ type: 'offer', sdp: m.offer });
        await this.attachCall();
        const a = await this.pc.createAnswer(); await this.pc.setLocalDescription(a);
        this.send({ t: 'sdp', answer: this.pc.localDescription.sdp });
        return;
      }
      if (m.t === 'ice' && m.c) { try { await this.pc.addIceCandidate(m.c); } catch (e) { /* nic */ } return; }
      if (m.t === 'file-start' || m.t === 'file-chunk' || m.t === 'file-end') { this._file(m, true); return; }
      if (this._onCallMsg(m)) return;
      if (m.t === 'call-start') { if (this.call) { this.call.state = 'on'; this.call.video = !!m.video; await this.attachCall(); this.emit('call', this.call); } return; }
      if (m.t === 'guard') { this.guarded = !!m.on; this.emit('guard', m); return; }
      this.emit('msg', m);
    }
    requestCall(video, stream) { this.localCall = stream; this.call = { state: 'out', video: !!video }; this.send({ t: 'call-req', video: !!video }); this.emit('call', this.call); }
    acceptCall(stream) { this.localCall = stream; this.call.state = 'wait'; this.send({ t: 'call-ok' }); this.emit('call', this.call); this.attachCall(); }
    declineCall() { this.call = null; this.send({ t: 'call-no' }); this.emit('call', null); }
  }

  return { DEFAULTS, LEVEL, PREFIX, Signal, MqttConn, validSignal, TOPIC, seal, open_, Host, Controller, newPassword, newId, fmtId, normPw, sha256, hmac, proof, fingerprint, hex, utf8, b64, unb64 };
});

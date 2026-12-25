/* Pomoc i Dostęp Zdalny by Paker — wysyłanie plików między własnymi, sparowanymi urządzeniami.
   Osobne połączenie z osobnym kluczem: daje wyłącznie przesyłanie plików, nigdy obraz ani sterowanie.
   Dane idą kawałkami prosto z dysku na dysk (bez wczytywania całego pliku do pamięci), z potwierdzeniami odbiorcy. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PakerFiles = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const CHUNK = 60 * 1024, WINDOW = 6 * 1024 * 1024, ACK = 512 * 1024;
  const COMPUTER = /^(win32|linux|darwin)$/;
  const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').split(/[\\/]/).pop().trim().slice(0, 180) || 'plik';

  /* czyta duże bloki z dysku i oddaje je po kawałku */
  function blocks(size, readBig, close) {
    let at = 0, buf = null; const BIG = 16 * CHUNK;
    return { size, close, read: async (o, n) => { if (!buf || o < at || o >= at + buf.length) { at = o; buf = await readBig(o, BIG); if (!buf || !buf.length) return null; } return buf.subarray(o - at, o - at + n); } };
  }
  const fromBlob = (f) => ({ name: f.name, size: f.size, open: async () => blocks(f.size, async (o, n) => (o >= f.size ? null : new Uint8Array(await f.slice(o, o + n).arrayBuffer()))) });

  /* Jedno połączenie plikowe. peer: send(obj), sendBin(u8), on(event), close(); io.sink(name, size) → { write(u8), end(ok) → ścieżka } */
  class Link {
    constructor(peer, io) {
      this.p = peer; this.io = io; this.out = null; this.in = null; this.q = Promise.resolve(); this.n = 0; this.dead = false;
      peer.on('fmsg', (m) => { this.q = this.q.then(() => this._msg(m)).catch(() => this._failIn('error')); });
      peer.on('fbin', (u) => { this.q = this.q.then(() => this._bin(u)).catch(() => this._failIn('disk')); });
      peer.on('closed', () => { this.dead = true; this._wake(); this.q = this.q.then(() => this._failIn('net')).catch(() => {}); });
    }
    get busy() { return !!(this.out || this.in); }
    _wake() { const w = this._w; this._w = null; if (w) w(); }
    _sleep(ms) { return new Promise((r) => { const t = setTimeout(done, ms); const me = this; function done() { clearTimeout(t); if (me._w === done) me._w = null; r(); } this._w = done; }); }
    /* src: { name, size (-1 = nieznany), read(offset, len) → Uint8Array (pusta = koniec), close() } */
    async send(src, onProgress) {
      if (this.out || this.dead) throw new Error('net');
      const o = this.out = { n: ++this.n, sent: 0, acked: 0, state: 'ask' };
      try {
        this.p.send({ t: 'f', a: 'start', n: o.n, name: cleanName(src.name), size: src.size });
        const t0 = Date.now();
        while (o.state === 'ask') { if (this.dead) throw new Error('net'); if (Date.now() - t0 > 30000) throw new Error('net'); await this._sleep(1000); }
        for (;;) {
          if (this.dead) throw new Error('net');
          if (o.state !== 'go') throw new Error(o.state);
          if (o.sent - o.acked > WINDOW || this.p.buffered() > 1 << 20) { await this._sleep(this.p.buffered() > 1 << 20 ? 15 : 1000); continue; }
          const u = await src.read(o.sent, CHUNK);
          if (!u || !u.length) break;
          if (!this.p.sendBin(u)) { if (this.dead) throw new Error('net'); await this._sleep(50); if (!this.p.sendBin(u)) throw new Error('net'); }
          o.sent += u.length; if (onProgress) onProgress(o.sent);
        }
        if (src.size >= 0 && o.sent !== src.size) throw new Error('changed');
        this.p.send({ t: 'f', a: 'end', n: o.n, size: o.sent });
        while (o.state === 'go') { if (this.dead) throw new Error('net'); await this._sleep(1000); }
        if (o.state !== 'ok') throw new Error(o.state);
        return o.sent;
      } catch (e) { if (!this.dead && o.state !== 'ok') this.p.send({ t: 'f', a: 'stop', n: o.n }); throw e; }
      finally { this.out = null; if (src.close) src.close(); }
    }
    cancel() { if (this.out) { this.out.state = 'cancel'; this._wake(); } }
    async cancelIn() { const n = this.in && this.in.n; if (n) { this.q = this.q.then(() => this._failIn('cancel')); await this.q; } }
    async _failIn(why) {
      const i = this.in; if (!i) return; this.in = null; this.skip = true;
      if (!this.dead) this.p.send({ t: 'f', a: 'no', n: i.n, why });
      try { await i.sink.end(false); } catch (e) { /* nic do sprzątania */ }
      if (this.io.fail) this.io.fail({ name: i.name, why });
    }
    async _msg(m) {
      const o = this.out;
      if (m.a === 'go' || m.a === 'ack' || m.a === 'ok' || m.a === 'no') {
        if (!o || m.n !== o.n || o.state === 'cancel') return;
        if (m.a === 'go') o.state = 'go';
        else if (m.a === 'ack') o.acked = Math.min(o.sent, Number(m.b) || 0);
        else if (m.a === 'ok') o.state = 'ok';
        else o.state = ['disk', 'cancel'].includes(m.why) ? m.why : 'error';
        this._wake(); return;
      }
      if (m.a === 'start') {
        if (this.in) await this._failIn('error');
        const size = Number.isSafeInteger(m.size) && m.size >= 0 ? m.size : -1, name = cleanName(m.name);
        this.skip = false; let sink;
        try { sink = await this.io.sink(name, size); } catch (e) { this.p.send({ t: 'f', a: 'no', n: m.n, why: 'disk' }); return; }
        this.in = { n: m.n, name, size, got: 0, told: 0, sink }; this.p.send({ t: 'f', a: 'go', n: m.n });
        if (this.io.progress) this.io.progress({ name, size, got: 0 });
      } else if (m.a === 'end') {
        const i = this.in; if (!i || i.n !== m.n) return;
        if (i.got !== m.size || (i.size >= 0 && i.got !== i.size)) { await this._failIn('error'); return; }
        const path = await i.sink.end(true); this.in = null;
        if (!path) { this.p.send({ t: 'f', a: 'no', n: i.n, why: 'disk' }); if (this.io.fail) this.io.fail({ name: i.name, why: 'disk' }); return; }
        this.p.send({ t: 'f', a: 'ok', n: i.n }); if (this.io.done) this.io.done({ name: i.name, size: i.got, path });
      } else if (m.a === 'stop') { if (this.in && this.in.n === m.n) await this._failIn('cancel'); }
      else if (this.io.other) this.io.other(m);
    }
    async _bin(u) {
      const i = this.in; if (!i) return;
      if (i.size >= 0 && i.got + u.length > i.size) { await this._failIn('error'); return; }
      await i.sink.write(u); i.got += u.length;
      if (i.got - i.told >= ACK) { i.told = i.got; this.p.send({ t: 'f', a: 'ack', n: i.n, b: i.got }); if (this.io.progress) this.io.progress({ name: i.name, size: i.size, got: i.got }); }
    }
  }

  /* Kolejki i połączenia ze wszystkimi urządzeniami.
     io: peers() → [{ id, name, os }], dial(peer) → Peer w trybie plików, sink(name, size, peer), received(info), failed(info), change(), keep() → czy trzymać połączenia */
  class Manager {
    constructor(io) { this.io = io; this.links = new Map(); this.queue = []; this.dialing = new Map(); this.wait = new Map(); this.incoming = new Map(); this.seq = 0; this.timer = setInterval(() => this.tick(), 2000); }
    stop() { clearInterval(this.timer); for (const s of this.links.values()) for (const l of s) l.p.close('local'); }
    online(id) { return !!(this.links.get(id) && this.links.get(id).size); }
    attach(id, peer) {
      const who = () => this.io.peers().find((x) => x.id === id) || { id, name: '' };
      const l = new Link(peer, {
        sink: (n, s) => this.io.sink(n, s, who()),
        progress: (p) => { this.incoming.set(l, Object.assign({ from: who().name || id, id }, p)); this.io.change(); },
        done: (f) => { this.incoming.delete(l); this.io.received(Object.assign({ from: who().name || id }, f)); this.io.change(); },
        other: (m) => { if (m.a === 'unpair' && this.io.unpaired) this.io.unpaired(id); },
        fail: (f) => { this.incoming.delete(l); if (f.why !== 'cancel') this.io.failed(Object.assign({ from: who().name || id }, f)); this.io.change(); },
      });
      if (!this.links.has(id)) this.links.set(id, new Set());
      this.links.get(id).add(l); this.wait.delete(id);
      peer.on('closed', () => { const s = this.links.get(id); if (s) { s.delete(l); if (!s.size) this.links.delete(id); } this.io.change(); });
      this.io.change(); this.pump(id); return l;
    }
    add(id, srcs) { for (const s of srcs) this.queue.push({ k: ++this.seq, id, src: s, name: cleanName(s.name), size: s.size, sent: 0, state: 'wait' }); this.wait.delete(id); this.io.change(); this.pump(id); this.tick(); }
    remove(k) {
      const x = this.queue.find((q) => q.k === k); if (!x) return;
      if (x.state === 'send' && x.link) { x.gone = true; x.link.cancel(); } else if (x.src.drop) x.src.drop();
      this.queue = this.queue.filter((q) => q !== x); this.io.change();
    }
    retry(k) { const x = this.queue.find((q) => q.k === k); if (x && x.state === 'err') { x.state = 'wait'; x.err = ''; this.wait.delete(x.id); this.io.change(); this.pump(x.id); this.tick(); } }
    clearDone() { this.queue = this.queue.filter((q) => q.state !== 'ok'); this.io.change(); }
    /* tell: druga strona też usuwa parowanie */
    forget(id, tell) { for (const q of this.queue.filter((x) => x.id === id)) this.remove(q.k); for (const l of Array.from(this.links.get(id) || [])) { if (tell) { l.p.send({ t: 'f', a: 'unpair' }); setTimeout(() => l.p.close('local'), 400); } else l.p.close('local'); } }
    async pump(id) {
      const l = Array.from(this.links.get(id) || []).find((x) => !x.dead && !x.out); if (!l || this.queue.some((q) => q.id === id && q.state === 'send')) return;
      const x = this.queue.find((q) => q.id === id && q.state === 'wait'); if (!x) return;
      x.state = 'send'; x.sent = 0; x.link = l; this.io.change();
      try {
        const src = await x.src.open(); if (!src) throw new Error('changed');
        x.size = src.size;
        await l.send(Object.assign({ name: x.name }, src), (n) => { x.sent = n; this.io.change(); });
        x.state = 'ok'; x.sent = x.size = Math.max(x.size, x.sent); if (x.src.drop) x.src.drop(); if (this.io.sent) this.io.sent(x);
      } catch (e) {
        const w = e && e.message;
        if (x.gone) { if (x.src.drop) x.src.drop(); }
        else if (w === 'net' && (x.tries = (x.tries || 0) + 1) <= 5) x.state = 'wait'; /* przerwane połączenie: wyśle ponownie po powrocie */
        else { x.state = 'err'; x.err = ['disk', 'changed', 'cancel', 'net'].includes(w) ? w : 'error'; }
      }
      x.link = null; this.io.change(); this.pump(id);
    }
    /* łączy się tam, gdzie coś czeka (albo wszędzie, gdy telefon ma otwarty program); telefony łączą się same */
    tick() {
      const keep = this.io.keep();
      for (const p of this.io.peers()) {
        if (!COMPUTER.test(p.os) || this.online(p.id) || this.dialing.has(p.id)) continue;
        if (!keep && !this.queue.some((q) => q.id === p.id && q.state === 'wait')) continue;
        const w = this.wait.get(p.id); if (w && Date.now() < w.at) continue;
        this.dial(p);
      }
      if (!keep) for (const s of this.links.values()) for (const l of s) { if (l.busy || !l.p.dialed || this.queue.some((q) => q.state !== 'ok' && q.state !== 'err')) l.idle = 0; else if (++l.idle > 15) l.p.close('local'); }
    }
    dial(p) {
      const c = this.io.dial(p); this.dialing.set(p.id, c); c.dialed = true; this.io.change();
      c.on('files', () => { this.dialing.delete(p.id); this.attach(p.id, c); });
      c.on('closed', (why) => {
        if (this.dialing.get(p.id) !== c) return; this.dialing.delete(p.id);
        const n = Math.min(4, ((this.wait.get(p.id) || {}).n || 0) + 1); this.wait.set(p.id, { n, why, at: Date.now() + (why === 'badpw' ? 600000 : [0, 3000, 8000, 20000, 45000][n]) }); this.io.change();
      });
    }
  }
  return { Link, Manager, blocks, fromBlob, cleanName, COMPUTER, CHUNK };
});

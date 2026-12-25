/* Pomoc i Dostęp Zdalny by Paker — dostęp do urządzeń w sieci drugiej osoby (dekoder, router, inny komputer).
   Połączenia TCP idą osobnym kanałem danych „lan” w tym samym szyfrowanym połączeniu WebRTC.
   Ramka: [typ 1 B][numer połączenia 4 B][treść]. Numery nadaje tylko strona pomagająca.
   Każde połączenie ma okno WINDOW bajtów: odbiorca potwierdza (ACK) dopiero to, co naprawdę zapisał. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PakerLan = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const OPEN = 1, OPENED = 2, DATA = 3, CLOSE = 4, ACK = 5;
  const CHUNK = 16 * 1024, WINDOW = 192 * 1024, MAX_CONN = 80;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const EMPTY = new Uint8Array(0);

  function frame(type, id, body) {
    const b = body || EMPTY, u = new Uint8Array(5 + b.length);
    u[0] = type; new DataView(u.buffer).setUint32(1, id); u.set(b, 5); return u;
  }
  function parse(data) {
    const u = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (u.length < 5) return null;
    return { type: u[0], id: new DataView(u.buffer, u.byteOffset).getUint32(1), body: u.subarray(5) };
  }
  function num(n) { const u = new Uint8Array(4); new DataView(u.buffer).setUint32(0, n); return u; }
  function unnum(u) { return u.length === 4 ? new DataView(u.buffer, u.byteOffset).getUint32(0) : 0; }

  const ipNum = (ip) => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip)); if (!m) return -1; let n = 0; for (let i = 1; i < 5; i++) { if (+m[i] > 255) return -1; n = n * 256 + (+m[i]); } return n; };
  const ipStr = (n) => [n / 16777216, n / 65536, n / 256, n].map((x) => Math.floor(x) % 256).join('.');
  function isPrivate(ip) { const n = ipNum(ip); if (n < 0) return false; const a = Math.floor(n / 16777216), b = Math.floor(n / 65536) % 256; return a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168); }
  function inNet(ip, net) { const size = Math.pow(2, 32 - net.prefix), n = ipNum(ip); return n >= 0 && Math.floor(n / size) === Math.floor(ipNum(net.ip) / size); }
  /* dozwolone: prywatny adres z sieci tego urządzenia, ale nie ono samo ani adres rozgłoszeniowy */
  function allowed(host, nets) {
    if (!isPrivate(host)) return false;
    return (nets || []).some((k) => {
      if (!isPrivate(k.ip) || !(k.prefix >= 8 && k.prefix <= 30) || !inNet(host, k)) return false;
      const size = Math.pow(2, 32 - k.prefix), r = ipNum(host) % size;
      return r !== 0 && r !== size - 1;
    }) && !(nets || []).some((k) => k.ip === host);
  }
  /* adresy do przeszukania: najwyżej 254 wokół urządzenia, żeby duża sieć nie trwała wieki */
  function hosts(net) {
    const p = Math.max(24, net.prefix), size = Math.pow(2, 32 - p), base = Math.floor(ipNum(net.ip) / size) * size, out = [];
    for (let i = 1; i < size - 1; i++) { const ip = ipStr(base + i); if (allowed(ip, [net])) out.push(ip); }
    return out;
  }

  class Mux {
    constructor(dc) {
      this.dc = dc; this.dead = false; dc.binaryType = 'arraybuffer';
      dc.addEventListener('message', (e) => { if (typeof e.data === 'string') return; const f = parse(e.data); if (f) this._frame(f); });
      dc.addEventListener('close', () => this.destroy());
    }
    _send(type, id, body) { if (this.dead || this.dc.readyState !== 'open') return false; try { this.dc.send(frame(type, id, body)); return true; } catch (e) { return false; } }
    _data(id, u8) { for (let o = 0; o < u8.length; o += CHUNK) if (!this._send(DATA, id, u8.subarray(o, o + CHUNK))) return false; return true; }
  }

  /* ---------- strona pomagająca ---------- */
  class Client extends Mux {
    constructor(dc) { super(dc); this.next = 1; this.conns = new Map(); }
    /* h: { open(), data(u8, ack), close(reason), ack(n) }; bez h.manual dane potwierdzane są od razu */
    open(host, port, h) {
      const id = this.next++; this.conns.set(id, h);
      if (!this._send(OPEN, id, enc.encode(host + ':' + port))) { this.conns.delete(id); setTimeout(() => h.close && h.close('gone'), 0); }
      return id;
    }
    write(id, u8) { if (this.conns.has(id) && !this._data(id, u8)) this.close(id); }
    ack(id, n) { if (n > 0) this._send(ACK, id, num(n)); }
    close(id) { if (this.conns.delete(id)) this._send(CLOSE, id); }
    _frame(f) {
      const h = this.conns.get(f.id); if (!h) return;
      if (f.type === OPENED) h.open && h.open();
      else if (f.type === DATA) { h.data && h.data(f.body); if (!h.manual) this.ack(f.id, f.body.length); }
      else if (f.type === ACK) h.ack && h.ack(unnum(f.body));
      else if (f.type === CLOSE) { this.conns.delete(f.id); h.close && h.close(dec.decode(f.body) || 'eof'); }
    }
    destroy() { if (this.dead) return; this.dead = true; const a = Array.from(this.conns.values()); this.conns.clear(); a.forEach((h) => h.close && h.close('gone')); }

    /* czy port odpowiada: 'open' | 'refused' (urządzenie jest, port zamknięty) | inne = brak odpowiedzi */
    probe(host, port) {
      return new Promise((res) => {
        const t = setTimeout(() => { this.close(id); res('timeout'); }, 9000);
        const id = this.open(host, port, { open: () => { clearTimeout(t); this.close(id); res('open'); }, close: (r) => { clearTimeout(t); res(r); } });
      });
    }
    http(host, port, path) {
      return new Promise((res) => {
        const parts = []; let got = 0, done = false;
        const end = () => { if (done) return; done = true; clearTimeout(t); this.close(id); const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } res(dec.decode(all)); };
        const t = setTimeout(end, 6000);
        const id = this.open(host, port, {
          open: () => this.write(id, enc.encode(`GET ${path} HTTP/1.0\r\nHost: ${host}\r\nConnection: close\r\n\r\n`)),
          data: (u) => { parts.push(u.slice()); got += u.length; if (got > 65536) end(); }, close: end,
        });
      });
    }
    async pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length && !this.dead) await fn(items[i++]); })); }
    async identify(d) {
      if (d.ports.includes(80)) {
        const a = await this.http(d.ip, 80, '/api/about');
        const g = (k) => { const m = new RegExp('"' + k + '"\\s*:\\s*"([^"\\\\]{1,40})"').exec(a); return m ? m[1].trim() : ''; };
        if (/open\s?webif/i.test(a) || (g('brand') && /"(enigmaver|imagever|boxtype)"/.test(a))) {
          d.kind = 'enigma'; const br = g('brand'), mo = g('model');
          d.name = (mo.toLowerCase().startsWith(br.toLowerCase()) ? mo : br + ' ' + mo).trim();
        }
      }
      const wp = [80, 8080, 5000].find((p) => d.ports.includes(p));
      if (!d.kind && wp) {
        const r = await this.http(d.ip, wp, '/');
        const m = /<title[^>]*>([^<]{1,200})/i.exec(r), s = /^server:\s*([^\r\n]{1,60})/im.exec(r), rl = /^www-authenticate:[^\r\n]*realm="([^"]{1,60})"/im.exec(r);
        d.name = ((m && m[1]) || (rl && rl[1]) || (s && s[1]) || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (/open\s?webif|enigma/i.test(r)) d.kind = 'enigma';
      }
      if (!d.kind && d.ports.includes(8001) && d.ports.includes(80)) d.kind = 'enigma';
      if (!d.kind && (d.ports.includes(3389) || d.ports.includes(445))) d.kind = 'windows';
      return d;
    }
    async inspect(ip) {
      const d = { ip, ports: [], alive: false };
      await Promise.all(PORTS.map(async (p) => { const r = await this.probe(ip, p); if (r === 'open') d.ports.push(p); if (r === 'open' || r === 'refused') d.alive = true; }));
      d.ports.sort((a, b) => a - b);
      return d.ports.length ? this.identify(d) : d;
    }
    async scan(nets, onProgress, onDevice) {
      const list = Array.from(new Set([].concat(...(nets || []).slice(0, 3).map(hosts))));
      let n = 0, chain = Promise.resolve();
      await this.pool(list, 28, async (ip) => {
        const r = await Promise.all([this.probe(ip, 80), this.probe(ip, 445)]);
        /* odpowiedź lub odmowa = urządzenie jest; szczegóły sprawdzamy od razu, po jednym, żeby zmieścić się w limicie połączeń */
        if (r.some((x) => x === 'open' || x === 'refused')) chain = chain.then(async () => { const d = await this.inspect(ip); if (!this.dead && d.ports.length) onDevice(d); });
        onProgress(++n / list.length);
      });
      await chain;
      onProgress(1);
    }
  }
  const PORTS = [80, 443, 21, 22, 23, 445, 554, 3389, 5000, 5900, 8001, 8002, 8080, 8443];

  /* ---------- strona udostępniająca na komputerze; gniazda TCP trzyma proces główny (desktop/lan.js) ---------- */
  class Server extends Mux {
    /* io: { connect(key, host, port), write(key, u8), ack(key, n), close(key) }, ok(): czy zgoda nadal obowiązuje */
    constructor(dc, tag, io, ok) { super(dc); this.tag = tag; this.io = io; this.ok = ok; this.ids = new Set(); }
    _key(id) { return this.tag + '/' + id; }
    _frame(f) {
      if (f.type === OPEN) {
        if (this.ids.has(f.id)) return;
        const m = /^([\d.]{7,15}):(\d{1,5})$/.exec(dec.decode(f.body));
        if (!m || !this.ok() || this.ids.size >= MAX_CONN || +m[2] < 1 || +m[2] > 65535) { this._send(CLOSE, f.id, enc.encode('denied')); return; }
        this.ids.add(f.id); this.io.connect(this._key(f.id), m[1], +m[2]); return;
      }
      if (!this.ids.has(f.id)) return;
      if (f.type === DATA) this.io.write(this._key(f.id), f.body);
      else if (f.type === ACK) this.io.ack(this._key(f.id), unnum(f.body));
      else if (f.type === CLOSE) { this.ids.delete(f.id); this.io.close(this._key(f.id)); }
    }
    /* zdarzenie z procesu głównego; zwraca false, gdy klucz nie jest nasz */
    event(type, key, v) {
      if (!key.startsWith(this.tag + '/')) return false;
      const id = Number(key.slice(this.tag.length + 1)); if (!this.ids.has(id)) return true;
      if (type === 'open') this._send(OPENED, id);
      else if (type === 'data') { if (!this._data(id, v)) { this.ids.delete(id); this.io.close(key); } }
      else if (type === 'ack') this._send(ACK, id, num(v));
      else if (type === 'close') { this.ids.delete(id); this._send(CLOSE, id, enc.encode(v || 'eof')); }
      return true;
    }
    destroy() { if (this.dead) return; for (const id of this.ids) this.io.close(this._key(id)); this.ids.clear(); this.dead = true; try { this.dc.close(); } catch (e) { /* nic */ } }
  }

  return { Client, Server, frame, parse, allowed, hosts, isPrivate, inNet, PORTS, CHUNK, WINDOW, MAX_CONN };
});

/* Gniazda TCP dla dostępu do urządzeń w sieci (proces główny; protokół opisuje shared/lan.js).
   Strona udostępniająca: connect() – tylko do prywatnych adresów z własnej sieci.
   Strona pomagająca: listen() – adresy 127.77.x.y na tym komputerze, za którymi stoi zdalne urządzenie. */
const net = require('net'), os = require('os');
const L = (() => { try { return require('./app/lan.js'); } catch { return require('../shared/lan.js'); } })();
const VIRTUAL = /vethernet|virtualbox|vmware|vmnet|docker|^br-|^veth|virbr|wsl|tailscale|zerotier|hyper-v|loopback|^tun|^tap|^utun/i;

function nets() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL.test(name)) continue;
    for (const a of list || []) {
      if ((a.family !== 'IPv4' && a.family !== 4) || a.internal || !L.isPrivate(a.address)) continue;
      const prefix = Number(String(a.cidr || '').split('/')[1]) || 24;
      if (prefix >= 8 && prefix <= 30) out.push({ ip: a.address, prefix });
    }
  }
  return out.slice(0, 3);
}

class Lan {
  constructor(emit, opts) { this.emit = emit; this.o = Object.assign({ nets, timeout: 3000 }, opts); this.socks = new Map(); this.servers = new Map(); this.n = 0; }

  /* ---- wspólne ---- */
  _wire(key, s) {
    const c = { s, out: 0, reason: '' }; this.socks.set(key, c);
    s.setNoDelay(true);
    s.on('data', (d) => {
      c.out += d.length; if (c.out >= L.WINDOW) s.pause();
      this.emit('data', key, d);
    });
    s.on('error', (e) => { c.reason = e.code === 'ECONNREFUSED' ? 'refused' : e.code === 'ETIMEDOUT' ? 'timeout' : 'error'; });
    s.on('close', () => {
      if (this.socks.get(key) === c) { this.socks.delete(key); this.emit('close', key, c.reason || 'eof'); }
    });
    return c;
  }
  write(key, u8) { const c = this.socks.get(key); if (c && !c.s.destroyed) { const n = u8.length; c.s.write(Buffer.from(u8), (e) => { if (!e) this.emit('ack', key, n); }); } }
  ack(key, n) { const c = this.socks.get(key); if (!c) return; c.out = Math.max(0, c.out - n); if (c.out < L.WINDOW) c.s.resume(); }
  close(key) { const c = this.socks.get(key); if (!c) return; this.socks.delete(key); c.s.end(); c.s.resume(); setTimeout(() => c.s.destroy(), 5000).unref(); }

  /* ---- strona udostępniająca ---- */
  connect(key, host, port) {
    if (!L.allowed(host, this.o.nets())) { this.emit('close', key, 'denied'); return; }
    const s = net.connect({ host, port });
    const c = this._wire(key, s);
    const t = setTimeout(() => { c.reason = 'timeout'; s.destroy(); }, this.o.timeout);
    s.on('connect', () => { clearTimeout(t); this.emit('open', key); });
    s.on('close', () => clearTimeout(t));
  }

  /* ---- strona pomagająca ---- */
  _server(host, port, at, want, once) {
    return new Promise((res) => {
      const srv = net.createServer((s) => {
        if (this.socks.size >= L.MAX_CONN) { s.destroy(); return; }
        const key = 'l' + (++this.n), c = this._wire(key, s); c.local = true;
        if (port === 21) this._ftp(key, c, host, s.localAddress.replace(/^::ffff:/, ''));
        if (once) srv.close();
        this.emit('conn', key, { host, port });
      });
      srv.on('error', () => res(null));
      srv.listen(want, at, () => res({ srv, at, port: srv.address().port }));
    });
  }
  /* soft: port otwierany na zapas – tylko pod swoim numerem; null, gdy na tym komputerze jest zajęty */
  async listen(host, port, soft) {
    const id = host + ':' + port;
    if (this.servers.has(id)) { const r = await this.servers.get(id).catch(() => null); if (r) return { at: r.at, port: r.port }; if (soft) return null; }
    const p = (async () => {
      const oct = host.split('.'), nice = `127.77.${oct[2]}.${oct[3]}`;
      if (soft) { const s = port !== 3389 && await this._server(host, port, nice, port); if (!s) throw new Error('listen'); return s; }
      /* ten sam numer portu, gdy się da – dzięki temu działają też odnośniki tworzone przez samo urządzenie */
      const r = (port !== 3389 && await this._server(host, port, nice, port)) || await this._server(host, port, nice, port + 20000 < 65536 ? port + 20000 : 0)
        || await this._server(host, port, nice, 0) || await this._server(host, port, '127.0.0.1', 0);
      if (!r) throw new Error('listen');
      return r;
    })();
    this.servers.set(id, p); p.catch(() => { if (this.servers.get(id) === p) this.servers.delete(id); });
    const r = await (soft ? p.catch(() => null) : p); return r && { at: r.at, port: r.port };
  }
  /* FTP: serwer podaje osobny port na dane – otwieramy go lokalnie i podmieniamy w odpowiedzi */
  _ftp(key, c, host, at) {
    let buf = ''; c.chain = Promise.resolve();
    c.ftp = (u8, done) => {
      buf += Buffer.from(u8).toString('latin1');
      let i; const lines = [];
      while ((i = buf.indexOf('\n')) >= 0) { lines.push(buf.slice(0, i + 1)); buf = buf.slice(i + 1); }
      c.chain = c.chain.then(async () => {
        let out = '';
        for (const ln of lines) out += await this._ftpLine(ln, host, at);
        if (out && !c.s.destroyed) c.s.write(Buffer.from(out, 'latin1'), done); else done();
      });
    };
  }
  async _ftpLine(ln, host, at) {
    const p = /^227 .*?(\d+),(\d+),(\d+),(\d+),(\d+),(\d+)/.exec(ln), e = /^229 .*\(\|\|\|(\d+)\|\)/.exec(ln);
    const port = p ? (+p[5]) * 256 + (+p[6]) : e ? +e[1] : 0;
    if (!port || port > 65535) return ln;
    const r = await this._server(host, port, at, port, true) || await this._server(host, port, at, 0, true);
    if (!r) return ln;
    setTimeout(() => r.srv.close(), 60000).unref();
    if (e) return `229 Entering Extended Passive Mode (|||${r.port}|)\r\n`;
    return `227 Entering Passive Mode (${at.replace(/\./g, ',')},${r.port >> 8},${r.port & 255}).\r\n`;
  }
  /* dane ze zdalnego urządzenia do lokalnego programu */
  deliver(key, u8) {
    const c = this.socks.get(key); if (!c) return;
    if (c.ftp) c.ftp(u8, () => this.emit('ack', key, u8.length)); else this.write(key, u8);
  }
  finish(key) { const c = this.socks.get(key); if (c && c.chain) c.chain.then(() => this.close(key)); else this.close(key); }
  stopAll() { this.stopLocal(); for (const c of this.socks.values()) c.s.destroy(); this.socks.clear(); }
  stopLocal() {
    for (const p of this.servers.values()) p.then((r) => r.srv.close(), () => {});
    this.servers.clear();
    for (const [k, c] of Array.from(this.socks)) if (c.local) { this.socks.delete(k); c.s.destroy(); }
  }
}
module.exports = { Lan, nets };

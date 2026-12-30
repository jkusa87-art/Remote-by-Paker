/* Terminal SSH i Telnet (proces główny). Interfejs wysyła klawisze i rozmiar okna, stąd wracają zdarzenia:
   data(bajty) · ask({k:'password'|'hostkey', …}) · state('connecting'|'open'|'closed', powód) · install('start'|'progress', %|'ok'|'noopkg'|'fail') · restart('ok'|'fail').
   Hasło podaje się w oknie programu, trzymane jest tylko do końca logowania i nigdzie nie jest zapisywane. */
const net = require('net'), fs = require('fs'), crypto = require('crypto');
const { Client } = require('ssh2');

const HOST = /^(?=.{1,253}$)[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/, USER = /^[A-Za-z0-9._][A-Za-z0-9._@-]{0,63}$/;
const clampSize = (c, r) => [Math.max(20, Math.min(500, c | 0 || 80)), Math.max(5, Math.min(300, r | 0 || 24))];
/* starsze dekodery i routery mają tylko starsze algorytmy – dopisujemy je na końcu listy, więc nowsze mają pierwszeństwo */
const OLD = { kex: ['diffie-hellman-group14-sha1', 'diffie-hellman-group-exchange-sha1', 'diffie-hellman-group1-sha1'], serverHostKey: ['ssh-rsa'], cipher: ['aes256-cbc', 'aes128-cbc', '3des-cbc'], hmac: ['hmac-sha1'] };
const INSTALL = `command -v opkg >/dev/null 2>&1 || exit 77; d=$(mktemp -d /tmp/paker-remote.XXXXXX) || exit 1; trap 'rm -f "$d/paker-remote.ipk"; rmdir "$d"' EXIT; cat > "$d/paker-remote.ipk" && opkg install --force-reinstall "$d/paker-remote.ipk" && test -f /usr/lib/enigma2/python/Plugins/Extensions/PakerRemote/plugin.py && paker-remote version`;
/* sam interfejs dekodera: init uruchamia go od razu na nowo, a połączenie SSH i usługa pomocy zdalnej działają dalej */
const RESTART = `if command -v systemctl >/dev/null 2>&1 && systemctl cat enigma2 >/dev/null 2>&1; then systemctl restart enigma2; else killall -9 enigma2 2>/dev/null || kill -9 $(pidof enigma2); fi`;

class Known {
  constructor(file) { this.file = file; }
  all() { try { const v = JSON.parse(fs.readFileSync(this.file, 'utf8')); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
  get(k) { const a = this.all(); return Object.prototype.hasOwnProperty.call(a, k) ? a[k] : ''; }
  set(k, v) { const a = this.all(); a[k] = v; try { fs.writeFileSync(this.file, JSON.stringify(a, null, 1)); } catch { /* zapyta następnym razem */ } }
}

class Telnet {
  constructor(o, ev) {
    [this.cols, this.rows] = clampSize(o.cols, o.rows); this.ev = ev; this.st = 0; this.cmd = 0; this.naws = false; this.sent = new Set();
    this.s = net.connect({ host: o.host, port: o.port });
    this.s.setTimeout(12000, () => { if (!this.up) { this.err = 'timeout'; this.s.destroy(); } });
    this.s.on('connect', () => { this.up = true; this.s.setTimeout(0); this.s.setKeepAlive(true, 30000); ev('state', 'open'); });
    this.s.on('data', (d) => this._in(d));
    this.s.on('error', (e) => { this.err = e.code === 'ECONNREFUSED' ? 'refused' : 'net'; });
    this.s.on('close', () => ev('state', 'closed', this.err || ''));
  }
  _reply(c, opt) { const k = c + ':' + opt; if (this.sent.has(k)) return; this.sent.add(k); this.s.write(Buffer.from([255, c, opt])); }
  _in(d) {
    const out = [];
    for (const b of d) {
      if (this.st === 0) { if (b === 255) this.st = 1; else out.push(b); }
      else if (this.st === 1) {
        if (b === 255) { out.push(255); this.st = 0; } else if (b >= 251 && b <= 254) { this.cmd = b; this.st = 2; } else if (b === 250) { this.sb = []; this.st = 3; } else this.st = 0;
      } else if (this.st === 2) {
        this.st = 0;
        if (this.cmd === 253) { /* DO */
          if (b === 31) { this._reply(251, 31); this.naws = true; this._size(); } else if (b === 24 || b === 3) this._reply(251, b); else this._reply(252, b);
        } else if (this.cmd === 251) this._reply(b === 1 || b === 3 ? 253 : 254, b); /* WILL: echo i SGA tak, reszta nie */
      } else if (this.st === 3) { if (b === 255) this.st = 4; else if (this.sb.length < 256) this.sb.push(b); }
      else { if (b === 240) { this.st = 0; if (this.sb[0] === 24 && this.sb[1] === 1) this.s.write(Buffer.concat([Buffer.from([255, 250, 24, 0]), Buffer.from('xterm'), Buffer.from([255, 240])])); } else this.st = 3; }
    }
    if (out.length) this.ev('data', Buffer.from(out));
  }
  _size() { if (!this.naws) return; const n = [this.cols >> 8, this.cols & 255, this.rows >> 8, this.rows & 255].flatMap((x) => (x === 255 ? [255, 255] : [x])); this.s.write(Buffer.from([255, 250, 31, ...n, 255, 240])); }
  write(t) { if (!this.up) return; const b = Buffer.from(t, 'utf8'), o = []; for (const x of b) { o.push(x); if (x === 255) o.push(255); else if (x === 13) o.push(0); } this.s.write(Buffer.from(o)); }
  resize(c, r) { [this.cols, this.rows] = clampSize(c, r); this._size(); }
  pause() { this.s.pause(); } resume() { this.s.resume(); }
  answer() {} close() { this.s.destroy(); }
}

class Ssh {
  constructor(o, ev, known) {
    [this.cols, this.rows] = clampSize(o.cols, o.rows); this.o = o; this.ev = ev; this.known = known; this.err = ''; this.tries = 0;
    const c = this.c = new Client(), id = o.alias || o.host + ':' + o.port;
    c.on('ready', () => {
      this.ready = true; try { c.setNoDelay(true); } catch { /* bez wpływu na działanie */ }
      c.shell({ term: 'xterm-256color', cols: this.cols, rows: this.rows }, (e, st) => {
        if (e) { this.err = 'net'; c.end(); return; }
        this.st = st; ev('state', 'open');
        st.on('data', (d) => ev('data', d)); st.stderr.on('data', (d) => ev('data', d)); st.on('close', () => { if (!this.busy) c.end(); });
      });
    });
    c.on('error', (e) => { this.err = this.err || (e.level === 'client-authentication' ? 'auth' : e.level === 'client-timeout' ? 'timeout' : e.code === 'ECONNREFUSED' ? 'refused' : 'net'); this.msg = String(e.message || '').slice(0, 200); });
    c.on('close', () => { if (!this.done) { this.done = true; ev('state', 'closed', this.err, this.msg); } });
    const algorithms = {}; for (const k of Object.keys(OLD)) algorithms[k] = { append: OLD[k] };
    try {
      c.connect({
        host: o.host, port: o.port, username: o.user, readyTimeout: 0, keepaliveInterval: 20000, keepaliveCountMax: 4, algorithms,
        hostVerifier: (key, cb) => {
          clearTimeout(this.t);
          const fp = 'SHA256:' + crypto.createHash('sha256').update(key).digest('base64').replace(/=+$/, ''), old = known.get(id);
          if (old === fp) { cb(true); return; }
          this._ask({ k: 'hostkey', fp, changed: !!old }, (v) => { if (v === true) known.set(id, fp); else this.err = 'hostkey'; cb(v === true); });
        },
        authHandler: (left, partial, next) => {
          if (!this.none) { this.none = true; next('none'); return; }
          const m = left || ['password']; /* serwer zawsze podaje, co przyjmuje */
          const kind = m.includes('password') ? 'password' : m.includes('keyboard-interactive') ? 'keyboard-interactive' : '';
          if (!kind || this.tries >= 3) { this.err = kind ? 'auth' : 'method'; next(false); return; }
          const again = this.tries++ > 0;
          this._ask({ k: 'password', user: o.user, again }, (v) => {
            if (typeof v !== 'string') { this.err = 'cancel'; next(false); return; }
            next(kind === 'password' ? { type: 'password', username: o.user, password: v }
              : { type: 'keyboard-interactive', username: o.user, prompt: (n, i, l, prompts, fin) => fin(prompts.map(() => v)) });
          });
        },
      });
    } catch (e) { this.err = 'net'; this.msg = String(e.message || ''); setImmediate(() => { if (!this.done) { this.done = true; ev('state', 'closed', this.err, this.msg); } }); }
    this.t = setTimeout(() => { this.err = 'timeout'; c.destroy(); }, 15000);
  }
  _ask(q, cb) { this.cb = cb; this.ev('ask', q); }
  answer(v) { const f = this.cb; this.cb = null; if (f) f(v); }
  write(t) { if (this.st) this.st.write(t); }
  resize(c, r) { [this.cols, this.rows] = clampSize(c, r); if (this.st) this.st.setWindow(this.rows, this.cols, 0, 0); }
  pause() { if (this.st) this.st.pause(); } resume() { if (this.st) this.st.resume(); }
  /* wtyczka na dekoder: pakiet idzie tym samym, już zalogowanym połączeniem */
  install(ipk) {
    if (!this.ready || this.busy) return;
    let data; try { data = fs.readFileSync(ipk); } catch { this.ev('install', 'fail'); return; }
    this.busy = true; this.ev('install', 'start');
    const end = (r) => { if (!this.busy) return; this.busy = false; this.ev('install', r); };
    this.c.exec(INSTALL, (e, st) => {
      if (e) { end('fail'); return; }
      const show = (d) => this.ev('data', Buffer.from(d.toString('utf8').replace(/\r?\n/g, '\r\n')));
      let code = null;
      st.on('data', show); st.stderr.on('data', show); st.on('exit', (c) => { code = c; }); st.on('error', () => {});
      st.on('close', () => end(code === 0 ? 'ok' : code === 77 ? 'noopkg' : 'fail'));
      let o = 0, last = -1;
      const next = () => {
        if (!this.busy || st.destroyed) return;
        const p = Math.floor(o / data.length * 100); if (p !== last) { last = p; this.ev('install', 'progress', p); }
        if (o >= data.length) { st.end(); return; }
        st.write(data.subarray(o, o += 32768), next);
      };
      next();
    });
  }
  restart() {
    if (!this.ready || this.busy) return;
    let code = null;
    this.c.exec(RESTART, (e, st) => {
      if (e) { this.ev('restart', 'fail'); return; }
      st.resume(); st.stderr.resume(); st.on('error', () => {}); st.on('exit', (c) => { code = c; }); st.on('close', () => this.ev('restart', code === 0 ? 'ok' : 'fail'));
    });
  }
  close() { clearTimeout(this.t); this.cb = null; this.c.end(); setTimeout(() => this.c.destroy(), 1000).unref(); }
}

class Terms {
  constructor(emit, knownFile) { this.emit = emit; this.known = new Known(knownFile); this.m = new Map(); this.n = 0; }
  open(o) {
    const host = String(o.host || '').trim(), port = Number(o.port), user = String(o.user || 'root').trim(), proto = o.proto === 'telnet' ? 'telnet' : 'ssh';
    if (!HOST.test(host) || !Number.isInteger(port) || port < 1 || port > 65535 || (proto === 'ssh' && !USER.test(user)) || this.m.size >= 8) return 0;
    const id = ++this.n, q = { host, port, user, cols: o.cols, rows: o.rows, alias: String(o.alias || '').slice(0, 120) };
    const t = { wait: 0 };
    const ev = (type, ...a) => {
      if (this.m.get(id) !== t) return;
      if (type === 'data') { t.wait += a[0].length; if (t.wait > 1 << 20) t.x.pause(); }
      if (type === 'state' && a[0] === 'closed') this.m.delete(id);
      this.emit(id, type, ...a);
    };
    this.m.set(id, t);
    t.x = proto === 'telnet' ? new Telnet(q, ev) : new Ssh(q, ev, this.known);
    return id;
  }
  _x(id) { const t = this.m.get(id); return t && t.x; }
  write(id, s) { const x = this._x(id); if (x) x.write(String(s)); }
  resize(id, c, r) { const x = this._x(id); if (x) x.resize(c, r); }
  answer(id, v) { const x = this._x(id); if (x) x.answer(v); }
  /* ekran potwierdza, ile już narysował – dzięki temu „cat” wielkiego pliku nie zapycha pamięci */
  shown(id, n) { const t = this.m.get(id); if (t) { t.wait = Math.max(0, t.wait - n); if (t.wait < 1 << 18) t.x.resume(); } }
  install(id, ipk) { const x = this._x(id); if (x && x.install) x.install(ipk); }
  restart(id) { const x = this._x(id); if (x && x.restart) x.restart(); }
  close(id) { const t = this.m.get(id); if (t) { this.m.delete(id); t.x.close(); } }
  closeAll() { for (const id of Array.from(this.m.keys())) this.close(id); }
}
module.exports = { Terms, INSTALL, RESTART };


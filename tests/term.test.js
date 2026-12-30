// Terminal: prawdziwy serwer SSH (ssh2) i Telnet na tym komputerze. Wymaga `npm install` w desktop/.
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), crypto = require('crypto');
const { Server } = require('../desktop/node_modules/ssh2');
const { Terms, INSTALL, RESTART } = require('../desktop/term.js');
const key = () => crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'pkcs1', format: 'pem' } }).privateKey;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkr-')), ipk = path.join(dir, 'p.ipk'), data = crypto.randomBytes(3 << 20); fs.writeFileSync(ipk, data);
let sizes = [], got = null, opkg = true, gui = [];
const serve = (hostKey, algorithms, noPw) => new Promise((res) => {
  const s = new Server({ hostKeys: [hostKey], algorithms }, (c) => {
    c.on('error', () => {});
    c.on('authentication', (x) => { if ((noPw && x.method === 'none') || (x.method === 'password' && x.username === 'root' && x.password === 'dobre ż')) x.accept(); else x.reject(['password']); });
    c.on('session', (a) => { const ss = a();
      ss.on('pty', (ok, no, i) => { sizes.push([i.cols, i.rows]); ok(); }); ss.on('window-change', (ok, no, i) => { sizes.push([i.cols, i.rows]); if (ok) ok(); });
      ss.on('shell', (ok) => { const st = ok(); st.write('root@h9s:~# '); st.on('data', (d) => { if (String(d) === 'exit\r') { st.exit(0); st.end(); } else if (String(d) === 'big\r') st.write(Buffer.alloc(5 << 20, 65)); else st.write('<' + d + '>'); }); });
      ss.on('exec', (ok, no, i) => { if (i.command === RESTART) { const st = ok(); gui.push(1); st.exit(gui.length === 1 ? 0 : 1); st.end(); return; } assert.equal(i.command, INSTALL); const st = ok(); if (!opkg) { st.exit(77); st.end(); return; } const p = []; st.on('data', (d) => p.push(d)); st.on('end', () => { got = Buffer.concat(p); st.write('Installing\n1.9.6\n'); st.exit(0); st.end(); }); });
    });
  }).listen(0, '127.0.0.1', () => res(s));
});
function session(T, o, replies, shown = true) {
  const S = { out: '', n: 0, asks: [], ev: [] }; let wake = () => {};
  S.id = T.open(Object.assign({ host: '127.0.0.1', user: 'root', cols: 100, rows: 30 }, o));
  T.on[S.id] = (type, a, b) => { if (type === 'data') { S.n += a.length; if (S.n < 1e5) S.out += a.toString('utf8'); if (shown) T.shown(S.id, a.length); } else if (type === 'ask') { S.asks.push(a); const r = replies.shift(); setImmediate(() => T.answer(S.id, r)); } else S.ev.push([type, a, b].filter((x) => x !== undefined).join(':')); wake(); };
  S.until = async (f, m) => { const e = Date.now() + 15000; while (!f()) { if (Date.now() > e) throw new Error('czas: ' + m + ' ' + JSON.stringify([S.asks, S.ev, S.out.slice(0, 200)])); await new Promise((r) => { wake = r; setTimeout(r, 200); }); } };
  return S;
}
const mk = (f) => { const T = new Terms((id, ...a) => { (T.on[id] || (() => {}))(...a); }, f); T.on = {}; return T; };
(async () => {
  const T = mk(path.join(dir, 'known.json')), k1 = key(), s1 = await serve(k1), port = s1.address().port;
  for (const bad of [{ host: '-oX' }, { host: 'a b' }, { host: '' }, { port: 0 }, { port: 70000 }, { user: '-x' }, { user: 'a;b' }]) assert.equal(T.open(Object.assign({ host: '127.0.0.1', port, user: 'root' }, bad)), 0, JSON.stringify(bad));
  let S = session(T, { port, alias: 'box' }, [true, 'zle', 'dobre ż']);
  await S.until(() => /root@h9s/.test(S.out), 'logowanie');
  assert.deepEqual(S.asks.map((a) => a.k + (a.again ? '!' : '')), ['hostkey', 'password', 'password!']); assert.match(S.asks[0].fp, /^SHA256:/); assert.equal(S.asks[0].changed, false);
  assert.deepEqual(sizes, [[100, 30]]); T.resize(S.id, 132, 40); T.write(S.id, 'ls ż\r'); await S.until(() => S.out.includes('<ls ż\r>') && sizes.length > 1, 'echo'); assert.deepEqual(sizes[1], [132, 40]);
  T.install(S.id, ipk); await S.until(() => S.ev.includes('install:ok'), 'instalacja'); assert.ok(got.equals(data)); assert.match(S.out, /Installing\r\n1\.9\.6\r\n/); assert.doesNotMatch(INSTALL, /\bpaker-remote\s+show\b/);
  T.restart(S.id); await S.until(() => S.ev.includes('restart:ok'), 'restart GUI'); T.restart(S.id); await S.until(() => S.ev.includes('restart:fail'), 'nieudany restart GUI'); assert.equal(gui.length, 2);
  opkg = false; T.install(S.id, ipk); await S.until(() => S.ev.includes('install:noopkg'), 'bez opkg');
  T.write(S.id, 'exit\r'); await S.until(() => S.ev.some((e) => /^state:closed/.test(e)), 'wyjście'); assert.equal(T.m.size, 0);
  S = session(T, { port, alias: 'box' }, ['dobre ż'], false); await S.until(() => S.ev.includes('state:open'), 'znany klucz'); assert.equal(S.asks.length, 1);
  T.write(S.id, 'big\r'); await new Promise((r) => setTimeout(r, 1500)); assert.ok(S.n < 4 << 20, 'hamowanie ' + S.n); const seen = S.n; T.on[S.id] = ((f) => (t, a, b) => { f(t, a, b); if (t === 'data') T.shown(S.id, a.length); })(T.on[S.id]); T.shown(S.id, seen); await S.until(() => S.n >= 5 << 20, 'reszta'); T.close(S.id);
  s1.close();
  /* zmieniony klucz: odmowa kończy połączenie i nie nadpisuje zapamiętanego */
  const old = { kex: ['diffie-hellman-group14-sha1'], serverHostKey: ['ssh-rsa'], cipher: ['aes128-cbc'], hmac: ['hmac-sha1'] }, s2 = await serve(key(), old, true), before = fs.readFileSync(path.join(dir, 'known.json'), 'utf8');
  S = session(T, { port: s2.address().port, alias: 'box' }, [false]); await S.until(() => S.ev.some((e) => /^state:closed:hostkey/.test(e)), 'odmowa klucza'); assert.equal(S.asks[0].changed, true); assert.equal(fs.readFileSync(path.join(dir, 'known.json'), 'utf8'), before);
  S = session(T, { port: s2.address().port, alias: 'stary' }, [true]); await S.until(() => /root@h9s/.test(S.out), 'stary serwer bez hasła'); assert.equal(S.asks.length, 1); T.close(S.id); s2.close();
  S = session(T, { port: 1 }, []); await S.until(() => S.ev.some((e) => /^state:closed:refused/.test(e)), 'zamknięty port');
  let raw = Buffer.alloc(0); const tn = net.createServer((c) => { c.on('error', () => {}); c.write(Buffer.from([255, 253, 31, 255, 253, 24, 255, 251, 1, 255, 251, 99, 255])); setTimeout(() => c.write(Buffer.concat([Buffer.from([253, 5]), Buffer.from('login: ż'), Buffer.from([255, 255, 255, 250, 24, 1, 255, 240])])), 50); c.on('data', (d) => { raw = Buffer.concat([raw, d]); }); }).listen(0, '127.0.0.1');
  await new Promise((r) => tn.on('listening', r));
  S = session(T, { port: tn.address().port, proto: 'telnet', cols: 80, rows: 24 }, []); await S.until(() => /login: ż/.test(S.out), 'telnet'); T.write(S.id, 'root\r'); T.resize(S.id, 90, 20); await S.until(() => raw.includes(Buffer.from([255, 250, 31, 0, 90, 0, 20, 255, 240])), 'rozmiar');
  for (const b of [[255, 251, 31], [255, 250, 31, 0, 80, 0, 24, 255, 240], [255, 251, 24], [255, 253, 1], [255, 254, 99], [255, 252, 5], [255, 250, 24, 0, ...Buffer.from('xterm'), 255, 240], [...Buffer.from('root'), 13, 0]]) assert.ok(raw.includes(Buffer.from(b)), 'telnet ' + b);
  T.closeAll(); assert.equal(T.m.size, 0);
  console.log('OK – terminal SSH i Telnet, klucze serwerów, stare algorytmy, instalacja wtyczki (' + process.platform + ')'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

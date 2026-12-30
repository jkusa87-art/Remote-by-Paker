// Test tunelu do urządzeń w sieci: prawdziwe gniazda TCP, udawany kanał WebRTC. Udaje dekoder (HTTP 80, FTP 21).
// Wymaga prawa do portów 21 i 80 (root). LAN_IP wskazuje własny adres prywatny, a LAN_GATE=host:port podłącza zamiast desktop/lan.js zewnętrzną bramę (LanGate.kt).
const assert = require('node:assert/strict'), net = require('net'), http = require('http'), os = require('os'), crypto = require('crypto');
const L = require('../shared/lan.js'), { Lan } = require('../desktop/lan.js');

assert.ok(L.isPrivate('192.168.1.5') && L.isPrivate('172.31.0.1') && !L.isPrivate('172.32.0.1') && !L.isPrivate('8.8.8.8') && !L.isPrivate('127.0.0.1') && !L.isPrivate('10.0.0.256'));
const home = [{ ip: '192.168.1.23', prefix: 24 }];
for (const [ip, ok] of [['192.168.1.50', true], ['192.168.1.23', false], ['192.168.1.255', false], ['192.168.1.0', false], ['192.168.2.50', false], ['127.0.0.1', false], ['169.254.169.254', false], ['1.1.1.1', false], ['x', false]]) assert.equal(L.allowed(ip, home), ok, ip);
/* w większej sieci końcówka .0 lub .255 to zwykły adres */
for (const [ip, ok] of [['10.1.1.0', true], ['10.1.1.255', true], ['10.1.0.0', false], ['10.1.15.255', false], ['10.1.16.1', false]]) assert.equal(L.allowed(ip, [{ ip: '10.1.0.9', prefix: 20 }]), ok, ip);
assert.equal(L.hosts(home[0]).length, 253);
assert.equal(L.hosts({ ip: '10.0.5.9', prefix: 8 }).length, 253);

class Dc { constructor() { this.readyState = 'open'; this.h = { message: [], close: [] }; }
  addEventListener(e, f) { this.h[e].push(f); }
  send(u) { if (this.readyState !== 'open') throw new Error('closed'); this.tx(u); }
  rx(u) { this.h.message.forEach((f) => f({ data: u })); }
  close() { if (this.readyState === 'closed') return; this.readyState = 'closed'; this.h.close.forEach((f) => f({})); if (this.peer) this.peer.close(); } }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (opt) => new Promise((res, rej) => http.get(opt, (r) => { const p = []; r.on('data', (d) => p.push(d)); r.on('end', () => res(Buffer.concat(p))); }).on('error', rej));

async function main() {
  const dev = process.env.LAN_IP ? { address: process.env.LAN_IP } : Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal && L.isPrivate(a.address));
  if (!dev) { console.log('Pominięto test tunelu: brak prywatnego adresu.'); return; }
  const ip = dev.address, o = ip.split('.').map(Number), self = [...o.slice(0, 3), o[3] === 9 ? 10 : 9].join('.');
  const nets = [{ ip: self, prefix: Number(String(dev.cidr || '').split('/')[1]) || 24 }], big = crypto.randomBytes(12 * 1024 * 1024);
  const web = http.createServer((q, r) => {
    if (q.url === '/api/about') r.end('{"info": {"brand": "Zgemma", "model": "H9S", "boxtype": "h9", "enigmaver": "2026-01-01"}}');
    else if (q.url === '/big') r.end(big);
    else if (q.method === 'POST') { const h = crypto.createHash('sha256'); q.on('data', (d) => h.update(d)); q.on('end', () => r.end(h.digest('hex'))); }
    else r.end('<title>Open Webif</title>' + q.headers.host + `<ul><li><a href="http://${q.headers.host}:18888" target='_blank'>OSCam Webinterface</a></li><li><a class="lmc" href="ajax/at">AutoTimer</a></li></ul>`);
  }).listen(80, ip);
  const ftp = net.createServer((s) => { s.write('220 hi\r\n'); s.on('data', (d) => {
    const pasv = /PASV/.test(d), data = net.createServer((x) => { x.end('LISTING'); data.close(); });
    data.listen(0, ip, () => { const p = data.address().port; s.write(pasv ? `227 Entering Passive Mode (${ip.replace(/\./g, ',')},${p >> 8},${p & 255}).\r\n` : `229 Entering Extended Passive Mode (|||${p}|)\r\n`); });
  }); s.on('error', () => {}); }).listen(21, ip);
  /* OSCam na nietypowym porcie, usługa WWW na nieznanym porcie i drukarka, do której nie wolno nic wysłać */
  const cam = http.createServer((q, r) => { r.setHeader('Server', 'webserver/1.0'); r.end('<title>OSCAM 1.20</title>'); }).listen(18888, ip);
  const web2 = http.createServer((q, r) => r.end('ok')).listen(23456, ip);
  let printed = 0; const raw = net.createServer((s) => { s.on('data', (x) => { printed += x.length; }); s.on('error', () => {}); }).listen(9100, ip);
  await wait(200);

  const a = new Dc(), b = new Dc(); let allow = true, srv, hostLan;
  if (process.env.LAN_GATE) {
    const [h, p] = process.env.LAN_GATE.split(':'); const s = net.connect(+p, h); let buf = Buffer.alloc(0);
    a.tx = (u) => { const l = Buffer.alloc(4); l.writeUInt32BE(u.length); s.write(Buffer.concat([l, Buffer.from(u)])); };
    s.on('data', (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= 4) { const n = buf.readUInt32BE(0); if (buf.length < 4 + n) break; a.rx(new Uint8Array(buf.subarray(4, 4 + n))); buf = buf.subarray(4 + n); } });
    await new Promise((r) => s.on('connect', r)); srv = { destroy() { s.destroy(); a.close(); } };
  } else {
    a.peer = b; b.peer = a;
    a.tx = (u) => { const c = u.slice(); setImmediate(() => b.rx(c)); }; b.tx = (u) => { const c = u.slice(); setImmediate(() => a.rx(c)); };
    hostLan = new Lan((t, k, v) => srv.event(t, k, v), { nets: () => nets });
    srv = new L.Server(b, 's1', hostLan, () => allow);
  }
  const cl = new L.Client(a), ids = new Map();
  const io = new Lan((type, key, v) => {
    if (type === 'conn') { ids.set(key, cl.open(v.host, v.port, { manual: true, data: (u) => io.deliver(key, u), ack: (n) => io.ack(key, n), close: () => { ids.delete(key); io.finish(key); } })); return; }
    const id = ids.get(key); if (id === undefined) return;
    if (type === 'data') cl.write(id, v); else if (type === 'ack') cl.ack(id, v); else if (type === 'close') { ids.delete(key); cl.close(id); }
  });

  assert.equal(await cl.probe(ip, 80), 'open');
  assert.equal(await cl.probe(ip, 81), 'refused');
  for (const bad of ['127.0.0.1', self, '8.8.8.8', '169.254.169.254']) assert.equal(await cl.probe(bad, 80), 'denied', bad);
  const d = await cl.inspect(ip);
  assert.equal(d.kind, 'enigma'); assert.equal(d.name, 'Zgemma H9S'); assert.ok(d.ports.includes(21) && d.ports.includes(80));

  assert.deepEqual(d.cam, { name: 'OSCam', port: 18888, tls: false }); assert.deepEqual(d.links, [18888]);
  assert.equal(await cl.port(ip, 23456), 'http'); assert.equal(await cl.port(ip, 9100), 'addr'); assert.equal(await cl.port(ip, 23457), null); assert.equal(printed, 0);
  /* bez odnośnika (hasło na OpenWebif): OSCam znaleziony po porcie */
  for (const p of [8888, 83, 8181]) {
    const s = http.createServer((q, r) => { r.statusCode = 401; r.setHeader('Server', 'webserver/1.0'); r.end(); }).listen(p, ip); await wait(50);
    const x = { ip, ports: L.PORTS.includes(p) ? [p] : [], kind: 'enigma' }; await cl.findCam(x); assert.equal(x.cam && x.cam.port, p); await new Promise((q) => s.close(q));
  }
  assert.deepEqual(L.links('<a href="https://10.0.0.2:88/x"><i>a</i> NCam</a><a href="http://10.0.0.3:99">b</a>', '10.0.0.2').map((x) => [x.port, x.tls, x.text.trim()]), [[88, true, 'a  NCam']]);

  const w = await io.listen(ip, 80);
  assert.match(w.at, /^127\./);
  assert.match(String(await get({ host: w.at, port: w.port, path: '/' })), /Open Webif/);
  assert.deepEqual(await io.listen(ip, 80), w);
  const t0 = Date.now();
  const all = await Promise.all([1, 2, 3].map(() => get({ host: w.at, port: w.port, path: '/big' })));
  for (const x of all) assert.ok(x.equals(big));
  const up = await new Promise((res, rej) => { const q = http.request({ host: w.at, port: w.port, method: 'POST', path: '/up' }, (r) => { let s = ''; r.on('data', (x) => s += x); r.on('end', () => res(s)); }); q.on('error', rej); q.end(big); });
  assert.equal(up, crypto.createHash('sha256').update(big).digest('hex'));
  const ms = Date.now() - t0;

  /* wszystkie popularne porty naraz: ten sam numer, więc odnośniki ze stron urządzenia działają */
  const t1 = Date.now(), spare = await Promise.all(L.COMMON.concat(18888).map((p) => io.listen(ip, p, true)));
  const open = spare.filter(Boolean).length; assert.ok(open > 200, String(open)); assert.ok(spare.every((x) => !x || x.at === w.at));
  const c1 = await io.listen(ip, 18888); assert.equal(c1.port, 18888);
  assert.match(String(await get({ host: c1.at, port: c1.port, path: '/' })), /OSCAM/);
  await assert.rejects(get({ host: w.at, port: 8123, path: '/' }));
  /* port zajęty na tym komputerze: na zapas – nic, na życzenie – inny numer */
  const busy = net.createServer().listen(23456, w.at); await wait(50);
  assert.equal(await io.listen(ip, 23456, true), null); const alt = await io.listen(ip, 23456); assert.notEqual(alt.port, 23456);
  assert.equal(String(await get({ host: alt.at, port: alt.port, path: '/' })), 'ok'); busy.close();
  console.log(`${open} portów otwartych w ${Date.now() - t1} ms`);

  const f = await io.listen(ip, 21);
  for (const cmd of ['PASV', 'EPSV']) {
    const out = await new Promise((res, rej) => {
      const s = net.connect(f.port, f.at); let t = '';
      s.on('error', rej); setTimeout(() => rej(new Error('ftp timeout ' + t)), 5000).unref();
      s.on('data', (x) => {
        t += x; if (/^220/.test(t) && !/22[79]/.test(t)) { s.write(cmd + '\r\n'); return; }
        const m = /227 .*\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+)\)/.exec(t), e = /229 .*\|\|\|(\d+)\|/.exec(t); if (!m && !e) return;
        const at = m ? m.slice(1, 5).join('.') : f.at, port = m ? m[5] * 256 + +m[6] : +e[1];
        assert.match(at, /^127\./);
        const q = net.connect(port, at); let y = ''; q.on('error', rej); q.on('data', (z) => y += z); q.on('end', () => { s.destroy(); res(y); });
      });
    });
    assert.equal(out, 'LISTING', cmd);
  }

  if (!process.env.LAN_GATE) { allow = false; assert.equal(await cl.probe(ip, 80), 'denied'); allow = true; assert.equal(await cl.probe(ip, 80), 'open'); }
  /* zerwanie: nic nie zostaje otwarte */
  const live = net.connect(w.port, w.at); await wait(150);
  const gone = new Promise((r) => live.on('close', r)); live.on('error', () => {});
  srv.destroy(); await gone; await wait(100);
  assert.equal(ids.size, 0); if (hostLan) assert.equal(hostLan.socks.size, 0);
  io.stopAll(); await wait(50);
  await assert.rejects(get({ host: w.at, port: w.port, path: '/' }));
  web.close(); ftp.close(); cam.close(); web2.close(); raw.close();
  console.log(`OK – urządzenia w sieci: zakres adresów, dekoder, OSCam, dowolne porty, 48 MB w ${ms} ms, FTP, cofnięcie zgody i rozłączenie`);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

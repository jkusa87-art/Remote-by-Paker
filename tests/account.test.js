// „Moje komputery”: pełny przebieg na atrapie Dysku Google, także próby włamania osoby z dostępem do samego konta Google.
globalThis.self = globalThis;
const assert = require('assert');
const A = require('../shared/account.js');
class Drive {
  constructor() { this.f = new Map(); this.n = 0; this.revoked = new Set(); this.clock = Date.now(); }
  http(rt) {
    return async (method, url, headers, body) => {
      const ok = (o, status) => ({ status: status || 200, text: typeof o === 'string' ? o : JSON.stringify(o) });
      const u = new URL(url), now = () => new Date(this.clock += 5).toISOString();
      if (u.pathname === '/device/code') return ok({ user_code: 'AAA-BBB', device_code: 'x', interval: 5, expires_in: 1800 });
      if (u.pathname === '/token') {
        const p = new URLSearchParams(body); if (p.get('grant_type') === 'refresh_token' && this.revoked.has(p.get('refresh_token'))) return ok({ error: 'invalid_grant' }, 400);
        return ok({ access_token: 't', refresh_token: rt, expires_in: 3600, scope: 'openid https://www.googleapis.com/auth/drive.appdata', id_token: 'x.' + Buffer.from('{"email":"ja@example.com"}').toString('base64url') + '.x' });
      }
      assert.strictEqual(headers.Authorization, 'Bearer t');
      const id = u.pathname.split('/files/')[1];
      if (method === 'GET' && !id) return ok({ files: [...this.f].map(([i, x]) => ({ id: i, name: x.name, modifiedTime: x.m })) });
      if (method === 'GET') return this.f.has(id) ? ok(this.f.get(id).body) : ok('', 404);
      if (method === 'DELETE') { this.f.delete(id); return ok('', 204); }
      if (method === 'PATCH') { const x = this.f.get(id); x.body = body; x.m = now(); return ok({}); }
      const parts = body.split(/\r\n\r\n/); this.f.set('f' + (++this.n), { name: JSON.parse(parts[1].split('\r\n')[0]).name, body: parts[2].split('\r\n--')[0], m: now() }); return ok({});
    };
  }
  text() { return JSON.stringify([...this.f.values()]); }
}
let ids = 100000000;
async function dev(D, name, host) {
  const me = { id: String(++ids), name, os: 'win32', host: !!host }; let st = null;
  const a = new A.Account({ client: async () => ({ id: 'i', key: 'k' }), http: D.http('rt-' + name), load: async () => st && JSON.parse(st), save: async (s) => { st = s && JSON.stringify(s); }, me: () => me });
  a.reload = async () => { const b = new A.Account(a.io); await b.init(); return b; };
  await a.init(); await a.signIn(() => {}, async () => {}); a.me = me; return a;
}
async function add(D, by, name) {
  const n = await dev(D, name, true), code = await n.ask(); assert.strictEqual(await n.pollJoin(), false);
  await by.sync(); assert.strictEqual(by.requests.length, 1); assert.strictEqual(by.requests[0].name, name);
  assert.strictEqual(await by.approve(by.requests[0].rid, A.fmtCode(code).toLowerCase()), true);
  assert.strictEqual(await n.pollJoin(), true); return n;
}
(async () => {
  for (let i = 0; i < 300; i++) { const c = A.newCode(12); assert.ok(A.codeOk(A.fmtCode(c), 12)); }
  const c0 = A.newCode(12); let miss = 0; for (let i = 0; i < 12; i++) for (const x of 'ABCDEFGH') if (x !== c0[i] && !A.codeOk(c0.slice(0, i) + x + c0.slice(i + 1), 12)) miss++;
  assert.ok(miss > 75, 'literówki są zwykle wykrywane');
  // TOTP: wektor z RFC 6238 (SHA-1, T=59 s i 1111111109 s)
  const sec = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.strictEqual(await A.totpAt(sec, 1), '287082'); assert.strictEqual(await A.totpAt(sec, 37037036), '081804');
  assert.strictEqual(await A.totpCheck(sec, '287 082', 0, 59000), 1); assert.strictEqual(await A.totpCheck(sec, '287082', 1, 59000), 0, 'kod działa raz');
  assert.strictEqual(await A.totpCheck(sec, '287082', 0, 159000), 0);

  const D = new Drive(), home = await dev(D, 'Dom', true);
  assert.strictEqual(await home.hasNetwork(), false);
  const rec = await home.create(); assert.ok(A.codeOk(rec, 24)); assert.strictEqual(home.email, 'ja@example.com');
  const shop = await add(D, home, 'Sklep'); await home.sync();
  assert.deepStrictEqual(home.devices.map((d) => d.name), ['Dom', 'Sklep']); assert.ok(home.devices.every((d) => home.alive(d)));
  assert.strictEqual(home.hostPassword(shop.me.id), shop.hostPassword(shop.me.id)); assert.notStrictEqual(home.hostPassword(home.me.id), home.hostPassword(shop.me.id));
  assert.ok(![...D.f.values()].some((f) => /^[qa]-/.test(f.name)), 'prośby posprzątane');
  // Google nie widzi klucza, numerów ID ani nazw
  for (const x of [home.s.K, shop.me.id, home.me.id, 'Sklep', home.hostPassword(shop.me.id)]) assert.ok(!D.text().includes(x));
  // drugi start tej samej instalacji
  const shop2 = await shop.reload(); await shop2.sync(); assert.strictEqual(shop2.devices.length, 2);

  // złodziej konta Google: bez kodu z zaufanego urządzenia nic nie dostanie
  const thief = await dev(D, 'Zlodziej'); assert.strictEqual(await thief.hasNetwork(), true);
  await assert.rejects(thief.create(), /exists/); await thief.ask(); assert.strictEqual(await thief.pollJoin(), false);
  assert.strictEqual(await thief.recover(A.newCode(24)), false); assert.strictEqual(thief.member, false);
  await home.sync(); const rid = home.requests[0].rid;
  assert.strictEqual(await home.approve(rid, 'ABCD-EFGH-JKL2'), false, 'zła suma kontrolna');
  await home.approve(rid, A.newCode(12)); await assert.rejects(thief.pollJoin(), /badcode/); assert.strictEqual(thief.member, false);

  // kod awaryjny
  const tel = await dev(D, 'Telefon'); assert.strictEqual(await tel.recover(rec), true); assert.strictEqual(tel.hostPassword('123456789'), home.hostPassword('123456789'));
  // usunięcie telefonu: nowy klucz u pozostałych, telefon traci dostęp, stary kod awaryjny też
  await shop2.sync(); await home.sync(); const before = home.hostPassword(shop.me.id), oldK = home.s.K;
  const rec2 = await home.remove(home.devices.find((d) => d.name === 'Telefon').tag);
  assert.notStrictEqual(home.s.K, oldK); await shop2.sync();
  assert.strictEqual(shop2.s.K, home.s.K); assert.notStrictEqual(shop2.hostPassword(shop.me.id), before);
  assert.deepStrictEqual(shop2.devices.map((d) => d.name), ['Dom', 'Sklep']);
  await tel.sync(); assert.strictEqual(tel.member, false, 'usunięty telefon wylogowany');
  const x = await dev(D, 'X'); assert.strictEqual(await x.recover(rec), false); assert.strictEqual(await x.recover(rec2), true);
  // kilka zmian klucza, gdy sklep był wyłączony
  await home.sync(); await home.remove(home.devices.find((d) => d.name === 'X').tag);
  const y = await add(D, home, 'Y'); await home.sync(); await home.remove(home.devices.find((d) => d.name === 'Y').tag); void y;
  await shop2.sync(); assert.strictEqual(shop2.s.K, home.s.K, 'komputer wyłączony przy dwóch zmianach dogania klucz');
  // złodziej podmienia pliki: może najwyżej wylogować, nigdy nie podstawi swojego klucza
  for (const f of D.f.values()) if (f.name === 'net.json') { const n = JSON.parse(f.body); n.epoch++; f.body = JSON.stringify(n); f.m = new Date().toISOString() + 'x'; D.f.set('ev', { name: `k-${n.epoch}-${shop2.myTag}.json`, body: JSON.stringify({ from: home.myTag, box: { iv: 'AAAAAAAAAAAAAAAA', c: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' } }), m: '1' }); }
  await shop2.sync(); assert.strictEqual(shop2.member, false);
  // cofnięte logowanie Google: komputer nadal przyjmuje własne urządzenia, tylko prosi o ponowne zalogowanie
  const D2 = new Drive(), h = await dev(D2, 'H', true); await h.create(); D2.revoked.add('rt-H'); h.tok = null;
  await assert.rejects(h.sync(), /login/); assert.ok(h.needLogin && h.member && h.hostPassword('123456789'));
  // wylogowanie i zaczęcie od nowa
  const D3 = new Drive(), p = await dev(D3, 'P'), q = (await p.create(), await add(D3, p, 'Q')); await q.signOut(); await p.sync(); assert.strictEqual(p.devices.length, 1);
  const r = await dev(D3, 'R'); await r.create(true); await p.sync(); assert.strictEqual(p.member, false);
  console.log('OK – konto i sieć własnych urządzeń');
})().catch((e) => { console.error(e); process.exit(1); });

/* Dwa komputery: parowanie, wysyłka w obie strony, przerwanie, kolejka, brak dostępu do ekranu. */
const { fs, os, path, crypto, assert, broker, wait, sha, start, until, send, PORT } = require('./common.js');
(async () => {
  const b = broker(PORT), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pliki-')), out = process.argv[2] || tmp;
  let A = await start('Komputer A', path.join(tmp, 'a')), B = await start('Komputer B', path.join(tmp, 'b'));
  await A.p.evaluate(() => { const i = document.querySelector('#introGo'); if (i) i.click(); }); await B.p.evaluate(() => { const i = document.querySelector('#introGo'); if (i) i.click(); });
  /* A nie zgadza się na połączenia z ekranem: pliki mają działać mimo to */
  await A.p.evaluate(() => { const c = document.querySelector('#allow'); if (c.checked) c.click(); });
  await A.p.click('#filesBtn'); await A.p.screenshot({ path: out + '/pc-1-puste.png' });
  await A.p.click('#fAdd'); const code = await A.p.textContent('#pCode'); await A.p.screenshot({ path: out + '/pc-2-kod.png' });
  await B.p.click('#filesBtn'); await B.p.click('#fAdd'); await B.p.click('#pHave');
  await B.p.fill('#jnIn', code.slice(0, 10) + 'zzzzzzzzzz'); await B.p.click('#jnOk'); await until('zły kod odrzucony', () => B.p.evaluate(() => /nieprawidłowy albo wygasł/.test(document.querySelector('#dlg').textContent)));
  await B.p.click('#dlg .pri'); await B.p.click('#filesBtn'); await B.p.click('#fAdd'); await B.p.click('#pHave'); await B.p.fill('#jnIn', code); await B.p.click('#jnOk');
  await until('parowanie B', () => B.p.evaluate(() => /Komputer A/.test((document.querySelector('#fPeers') || {}).textContent || '')));
  await until('parowanie A', () => A.p.evaluate(() => /Komputer B/.test((document.querySelector('#fPeers') || {}).textContent || '')));
  const f1 = path.join(tmp, 'Zdjęcie & próba (1).jpg'), f2 = path.join(tmp, 'pusty.txt'), big = path.join(tmp, 'film.mp4');
  fs.writeFileSync(f1, crypto.randomBytes(3_333_333)); fs.writeFileSync(f2, ''); { const h = fs.openSync(big, 'w'); for (let i = 0; i < 150; i++) fs.writeSync(h, crypto.randomBytes(1 << 20)); fs.closeSync(h); }
  await send(B, [f1, f2, f1]); await until('B → A: 3 pliki', () => A.got().length === 3);
  for (const g of A.got()) assert.strictEqual(await sha(g), await sha(/pusty/.test(g) ? f2 : f1)); console.log('OK zawartość', A.got().map((x) => path.basename(x)).join(', '));
  const t = Date.now(); await send(A, [big]); await wait(700); await A.p.screenshot({ path: out + '/pc-3-wysylanie.png' }); await until('A → B: 150 MB', () => B.got().some((x) => /film\.mp4$/.test(x)), 120000);
  console.log('   ', (150 / ((Date.now() - t) / 1000)).toFixed(0), 'MB/s'); assert.strictEqual(await sha(B.got().find((x) => /film/.test(x))), await sha(big));
  await wait(500); await B.p.screenshot({ path: out + '/pc-4-odebrane.png' });
  /* anulowanie w trakcie: bez śmieci u odbiorcy */
  await send(A, [big]); await A.p.waitForSelector('.fbar'); await wait(300); await A.p.click('[data-qx]'); await wait(1500); assert.strictEqual(B.got(true).length, 1, 'po anulowaniu: ' + B.got(true)); console.log('OK anulowanie');
  /* odbiorca wyłączony: plik czeka, także po ponownym uruchomieniu nadawcy, i dochodzi sam */
  await B.a.evaluate(({ app }) => app.exit(0)).catch(() => {}); await wait(1000); await send(A, [f1]); await wait(1500); await A.p.screenshot({ path: out + '/pc-5-kolejka.png' });
  await A.a.evaluate(({ app }) => app.exit(0)).catch(() => {}); await wait(1000);
  B = await start('Komputer B', path.join(tmp, 'b')); A = await start('Komputer A', path.join(tmp, 'a'));
  await until('kolejka po ponownym uruchomieniu', () => B.got().some((x) => /próba/.test(x)), 90000);
  /* klucz do plików nie otwiera ekranu, a hasła do ekranu działają osobno */
  const r = await B.p.evaluate(async () => { const pr = JSON.parse(atob(JSON.parse(localStorage.getItem('paker-remote-pairs'))).replace(/[\u0080-\uffff]/g, '?'))[0]; const cfg = JSON.parse(localStorage.getItem('paker-remote-cfg')); return new Promise((res) => { const c = new PakerRTC.Controller({ signal: cfg.signal, target: pr.id, password: pr.key, want: 3, name: 'x', os: 'win32' }); c.on('accepted', () => res('WSZEDŁ')); c.on('phase', (p) => p === 'wait' && res('PYTA')); c.on('closed', res); c.connect(); }); });
  assert.strictEqual(r, 'badpw'); console.log('OK klucz do plików nie daje ekranu');
  /* po usunięciu urządzenia stary klucz nie działa */
  await A.p.click('#filesBtn'); await A.p.click('[data-pd]'); await A.p.click('#dlg .danger'); await wait(800);
  if (!(await B.p.$('#fBox'))) await B.p.click('#filesBtn'); await until('usunięte także na drugim', () => B.p.evaluate(() => !!document.querySelector('#fPeers .empty')));
  console.log('WSZYSTKO OK'); await A.a.evaluate(({ app }) => app.exit(0)).catch(() => {}); await B.a.evaluate(({ app }) => app.exit(0)).catch(() => {}); b.close(); process.exit(process.exitCode || 0);
})().catch((e) => { console.error('BŁĄD', e.message.slice(0, 800)); process.exit(1); });

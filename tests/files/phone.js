/* Telefon (emulator) i komputer: parowanie kodem QR, wysyłka w obie strony, „Udostępnij”, praca w tle. node phone.js katalog_na_zdjęcia */
const { fs, os, path, crypto, assert, broker, wait, sha, start, until, give, PORT } = require('./common.js');
const { execSync } = require('child_process'), sh = (c) => execSync(c, { encoding: 'utf8', maxBuffer: 5e7 });
const PKG = 'io.github.jkusa87art.remote', out = process.argv[2]; let sock = null;
async function ev(code) {
  if (!sock || sock.readyState !== 1) {
    const pid = sh(`adb shell pidof ${PKG}`).trim(); sh(`adb forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
    const t = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((x) => /appassets/.test(x.url)); sock = new WebSocket(t.webSocketDebuggerUrl); sock.n = 0; await new Promise((r, x) => { sock.onopen = r; sock.onerror = () => x(new Error('ws')); });
  }
  const s = sock, id = ++s.n;
  return new Promise((res, rej) => { const f = (e) => { const m = JSON.parse(e.data); if (m.id !== id) return; s.removeEventListener('message', f); clearTimeout(k); m.result && !m.result.exceptionDetails ? res(m.result.result.value) : rej(new Error(JSON.stringify(m.result || m.error).slice(0, 400))); }; const k = setTimeout(() => rej(new Error('czas')), 15000); s.addEventListener('message', f); s.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } })); });
}
const tel = (what, code, ms) => until(what, async () => { try { return await ev(code); } catch (e) { sock = null; return false; } }, ms || 60000);
const shot = (n) => { try { fs.writeFileSync(`${out}/${n}.png`, execSync('adb exec-out screencap -p', { maxBuffer: 5e7 })); } catch (e) { /* nic */ } };
const onPhone = () => sh(`adb shell "ls -1 /sdcard/Download/Paker/*/ 2>/dev/null || true"`).split('\n').map((x) => x.trim()).filter(Boolean);
const phoneSha = (n) => sh(`adb shell "sha256sum /sdcard/Download/Paker/*/'${n}'"`).split(' ')[0];
(async () => {
  broker(PORT); sh(`adb reverse tcp:${PORT} tcp:${PORT}`); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pliki-'));
  const A = await start('Komputer', path.join(tmp, 'a')); await A.p.evaluate(() => { const i = document.querySelector('#introGo'); if (i) i.click(); });
  sh(`adb shell pm grant ${PKG} android.permission.POST_NOTIFICATIONS`); sh(`adb shell am start -W -n ${PKG}/.MainActivity`);
  await tel('program na telefonie', `!!document.querySelector('#filesBtn')`);
  await ev(`(()=>{const c=JSON.parse(localStorage.getItem('paker-remote-cfg'));c.signal='ws://127.0.0.1:${PORT}';c.name='Telefon';localStorage.setItem('paker-remote-cfg',JSON.stringify(c));localStorage.setItem('paker-remote-lang','"pl"');setTimeout(()=>location.reload(),50)})()`); await wait(3000);
  await tel('po zmianie ustawień', `!!document.querySelector('#filesBtn')&&!document.querySelector('#filesBtn').hidden`); await ev(`document.querySelector('#introGo')?.click()`);
  await ev(`document.querySelector('#filesBtn').click()`); await wait(700); shot('tel-1-puste'); await ev(`document.querySelector('#fAdd').click()`); await wait(700); shot('tel-2-dodaj');
  await A.p.click('#filesBtn'); await A.p.click('#fAdd'); const [id, f] = (await A.p.textContent('#pCode')).split('-');
  await ev(`PakerOpenLink('https://jkusa87-art.github.io/Remote-by-Paker/#id=${id}&f=${f}')`);
  await tel('parowanie', `/Komputer/.test((document.querySelector('#fPeers')||{}).textContent||'')`); await until('połączenie', () => A.p.evaluate(() => /Telefon[\s\S]*połączone/.test((document.querySelector('#fPeers') || {}).textContent || '')));
  const small = path.join(tmp, 'Zdjęcie próbne 1.jpg'), big = path.join(tmp, 'film.mp4');
  fs.writeFileSync(small, crypto.randomBytes(5_000_001)); { const h = fs.openSync(big, 'w'); for (let i = 0; i < 120; i++) fs.writeSync(h, crypto.randomBytes(1 << 20)); fs.closeSync(h); }
  const pcSend = async (l) => { await give(A, l); await A.p.click('#fPick'); await A.p.waitForFunction(() => !document.querySelector('#fClear').hidden); await A.p.click('#fPeers .btn'); };
  await pcSend([small]); await until('komputer → telefon', () => onPhone().includes('Zdjęcie próbne 1.jpg')); await wait(800); assert.strictEqual(phoneSha('Zdjęcie próbne 1.jpg'), await sha(small)); shot('tel-3-odebrane');
  sh('adb shell cmd statusbar expand-notifications'); await wait(1500); shot('tel-4-powiadomienie'); sh('adb shell cmd statusbar collapse'); await wait(800);
  /* duży plik; w trakcie telefon idzie na ekran główny */
  let t = Date.now(); await pcSend([big]); await wait(1500); shot('tel-5-odbieranie'); await wait(300); sh('adb shell input keyevent 3'); await wait(1200); sh('adb shell cmd statusbar expand-notifications'); await wait(1200); shot('tel-6-w-tle'); sh('adb shell cmd statusbar collapse');
  await until('120 MB w tle', () => onPhone().includes('film.mp4'), 240000); await wait(1000); console.log('   ', (120 / ((Date.now() - t) / 1000)).toFixed(1), 'MB/s'); assert.strictEqual(phoneSha('film.mp4'), await sha(big));
  /* „Udostępnij” z telefonu: plik zapisany wcześniej przez program */
  const q = sh(`adb shell "content query --uri content://media/external/downloads --projection _id:_display_name"`), m = /_id=(\d+), _display_name=film\.mp4/.exec(q); assert.ok(m, q);
  const q1 = /_id=(\d+), _display_name=Zdj/.exec(q); t = Date.now();
  sh(`adb shell am start -W -n ${PKG}/.MainActivity -a android.intent.action.SEND -t video/mp4 --eu android.intent.extra.STREAM content://media/external/downloads/${m[1]}`);
  await tel('okno po „Udostępnij”', `/film\\.mp4/.test((document.querySelector('#fPicked')||{}).textContent||'')`); shot('tel-7-udostepnij');
  await ev(`document.querySelector('#fPeers .btn').click()`); await wait(1500); shot('tel-8-wysylanie');
  await until('telefon → komputer 120 MB', () => A.got().some((x) => /film\.mp4$/.test(x)), 240000); console.log('   ', (120 / ((Date.now() - t) / 1000)).toFixed(1), 'MB/s'); assert.strictEqual(await sha(A.got().find((x) => /film/.test(x))), await sha(big));
  /* komputer wysyła, gdy program na telefonie jest zamknięty: plik czeka i dochodzi po otwarciu */
  sh(`adb shell am force-stop ${PKG}`); sock = null; await wait(20000); fs.writeFileSync(path.join(tmp, 'pozniej.txt'), 'czekam'); await pcSend([path.join(tmp, 'pozniej.txt')]); await wait(3000); assert.ok(!onPhone().includes('pozniej.txt')); await A.p.screenshot({ path: out + '/pc-czeka.png' });
  sh(`adb shell am start -W -a android.intent.action.SEND -t text/plain -n ${PKG}/.MainActivity --es android.intent.extra.TEXT https://pakersoft.com`);
  await until('zaległy plik po otwarciu', () => onPhone().includes('pozniej.txt'), 90000);
  await tel('udostępniony tekst', `/tekst\\.txt/.test((document.querySelector('#fPicked')||{}).textContent||'')`); await ev(`document.querySelector('#fPeers .btn').click()`); await until('tekst na komputerze', () => A.got().some((x) => /tekst\.txt$/.test(x) && fs.readFileSync(x, 'utf8') === 'https://pakersoft.com'));
  sh('adb shell settings put system accelerometer_rotation 0; adb shell settings put system user_rotation 1'); await wait(2500); shot('tel-9-poziom');
  console.log('WSZYSTKO OK'); process.exit(process.exitCode || 0);
})().catch((e) => { console.error('BŁĄD', e.message.slice(0, 900)); shot('tel-blad'); try { console.log(sh("adb logcat -d | grep -E 'chromium|AndroidRuntime|jkusa87|ForegroundService' | tail -60")); } catch (x) { /* nic */ } process.exit(1); });

/* Telefon (emulator) → dodatek → prawdziwy Home Assistant. Program sterowany przez narzędzia WebView wersji testowej. */
const { execSync } = require('child_process'), fs = require('fs');
const sh = (c) => execSync(c, { encoding: 'utf8', maxBuffer: 5e7 }), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PKG = 'io.github.jkusa87art.remote', cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = process.argv[3];
let pages = {};
async function targets() { const pid = sh(`adb shell pidof ${PKG}`).trim(); sh(`adb forward tcp:9222 localabstract:webview_devtools_remote_${pid}`); return (await (await fetch('http://127.0.0.1:9222/json')).json()).filter((t) => t.type === 'page'); }
async function ev(match, code) {
  const t = (await targets()).find((x) => match.test(x.url)); if (!t) throw new Error('brak strony ' + match);
  let s = pages[t.id]; if (!s || s.readyState !== 1) { s = pages[t.id] = new WebSocket(t.webSocketDebuggerUrl); s.n = 0; await new Promise((r, x) => { s.onopen = r; s.onerror = () => x(new Error('ws')); }); }
  const id = ++s.n;
  return new Promise((res, rej) => {
    const f = (e) => { const m = JSON.parse(e.data); if (m.id !== id) return; s.removeEventListener('message', f); clearTimeout(k); m.result && !m.result.exceptionDetails ? res(m.result.result.value) : rej(new Error(JSON.stringify(m.result || m.error).slice(0, 400))); };
    const k = setTimeout(() => rej(new Error('czas: ' + code.slice(0, 60))), 15000); s.addEventListener('message', f);
    s.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } }));
  });
}
async function until(name, match, code, ms = 90000) { const t = Date.now(); let last; while (Date.now() - t < ms) { try { last = await ev(match, code); if (last) { console.log('OK', name, Math.round((Date.now() - t) / 100) / 10 + ' s'); return last; } } catch (e) { last = e.message; } await wait(500); } shot('blad'); throw new Error(name + ': ' + last); }
const shot = (n) => { try { fs.writeFileSync(`${out}/${n}.png`, execSync('adb exec-out screencap -p', { maxBuffer: 5e7 })); } catch (e) { /* nic */ } };
const APP = /appassets/, HA = /^http:\/\/127\.0\.0\.1:\d+/;
/* tekst z całej strony Home Assistanta razem z shadow DOM */
const DEEP = `const all=(r,a=[])=>{for(const e of r.querySelectorAll('*')){a.push(e);if(e.shadowRoot)all(e.shadowRoot,a)}return a};`;
(async () => {
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`);
  await until('program', APP, `!!window.PakerRemoteApp`); await ev(APP, `document.querySelector('#introGo')?.click()`);
  await ev(APP, `PakerOpenLink('https://jkusa87-art.github.io/Remote-by-Paker/#id=${cfg.id}&pw=${cfg.password}')`);
  await until('połączenie z domem', APP, `!!(PakerRemoteApp.ctl&&PakerRemoteApp.ctl.lan&&PakerRemoteApp.ctl.lan.cl)`);
  await until('strona logowania', HA, `(()=>{${DEEP}return all(document).filter(e=>e.tagName==='INPUT').length>=2})()`);
  await wait(2500); shot('1-logowanie');
  try { sh('adb shell input keyevent 4'); } catch (e) { /* okno z pytaniem o ikonę */ } await wait(800);
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`); await wait(800);
  await ev(HA, `(async()=>{${DEEP}const i=all(document).filter(e=>e.tagName==='INPUT'&&e.type!=='checkbox');const put=(e,v)=>{e.focus();e.value=v;for(const t of['input','change'])e.dispatchEvent(new Event(t,{bubbles:true,composed:true}))};put(i[0],'paker');put(i[1],'${cfg.haPassword}');await new Promise(r=>setTimeout(r,400));const b=all(document).filter(e=>/^(HA-BUTTON|MWC-BUTTON|BUTTON)$/.test(e.tagName)&&/log in|zaloguj/i.test(e.textContent));(b[0]).click()})()`);
  const STATE = `!!(document.querySelector('home-assistant')?.hass?.states?.['sun.sun'])&&document.querySelector('home-assistant').hass.connected`;
  await until('pulpit Home Assistanta', HA, STATE, 120000); await wait(4000); shot('2-pulpit');
  sh('adb shell settings put system accelerometer_rotation 0; adb shell settings put system user_rotation 1'); await wait(3500); shot('3-poziom'); sh('adb shell settings put system user_rotation 0');
  /* zmiana sieci: Wi-Fi → komórkowa */
  sh('adb shell svc wifi disable'); await wait(1500);
  await until('powrót po zmianie sieci', HA, STATE, 120000); await until('połączenie po zmianie sieci', APP, `!!(PakerRemoteApp.ctl&&PakerRemoteApp.ctl.lan&&PakerRemoteApp.ctl.lan.cl)`);
  await until('dane po zmianie sieci', HA, `document.querySelector('home-assistant').hass.callWS({type:'get_config'}).then(c=>!!c.version)`);
  /* restart dodatku (jak aktualizacja) */
  sh('docker kill dodatek || true'); await wait(1000); fs.writeFileSync('/tmp/restart', '1');
  await until('powrót po restarcie dodatku', APP, `!!(PakerRemoteApp.ctl&&PakerRemoteApp.ctl.lan&&PakerRemoteApp.ctl.lan.cl)`, 150000);
  await until('dane po restarcie', HA, `document.querySelector('home-assistant').hass.callWS({type:'get_config'}).then(c=>!!c.version)`, 60000);
  /* zamknięcie programu i otwarcie ikoną: bez ponownego logowania */
  sh(`adb shell am force-stop ${PKG}`); pages = {}; await wait(1000);
  sh(`adb shell am start -W -a ${PKG}.HOME -n ${PKG}/.MainActivity --es id ${cfg.id}`);
  await until('otwarcie ikoną bez logowania', HA, STATE, 90000); await wait(2500); shot('4-ikona');
  /* inne urządzenia w domu są niedostępne, dopóki właściciel ich nie włączy */
  const no = await ev(APP, `(async()=>{const l=PakerRemoteApp.ctl.lan;return [await l.cl.probe('172.30.32.1',22),await l.cl.probe('10.0.0.1',80),l.all]})()`);
  if (no[0] !== 'denied' || no[1] !== 'denied' || no[2]) throw new Error('dostęp poza Home Assistanta: ' + no); console.log('OK tylko Home Assistant');
  await ev(APP, `onPakerHome('close')`); await wait(1500); shot('5-lista');
  if (await ev(APP, `!!PakerRemoteApp.ctl`)) throw new Error('nie rozłączono');
  console.log('WSZYSTKO OK'); process.exit(0);
})().catch((e) => { console.error('BŁĄD', e.message); try { console.log(sh("adb logcat -d | grep -E 'chromium|AndroidRuntime|jkusa87' | tail -60")); } catch (x) { /* nic */ } process.exit(1); });

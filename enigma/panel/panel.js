/* Pomoc i Dostęp Zdalny by Paker – strona dodatku w Home Assistancie */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s), I = window.PakerI18n;
  const ha = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }; /* ustawienia samego Home Assistanta */
  const LANG = I.pick(String(ha('selectedLanguage') || '').toLowerCase().split('-')[0], navigator.languages || navigator.language), T = I.translator(LANG);
  document.documentElement.lang = LANG;
  const mq = matchMedia('(prefers-color-scheme: dark)'), theme = () => { const t = ha('selectedTheme'); document.documentElement.classList.toggle('dark', t && typeof t.dark === 'boolean' ? t.dark : mq.matches); };
  theme(); mq.addEventListener('change', theme); window.addEventListener('storage', theme);
  const app = I.APP_NAMES[LANG] || I.APP_NAMES.en, by = / by Paker$/.test(app);
  $('#name').textContent = by ? app.replace(/ by Paker$/, ' ') : app; if (by) { const s = document.createElement('span'); s.textContent = 'by Paker'; $('#name').append(s); }
  document.title = app; $('#tag').textContent = T('Home Assistant w telefonie, także poza domem');
  $('#app').innerHTML = `
    <section class="card"><div class="st"><i class="dot" id="dot"></i><b id="state"></b></div>
      <div class="kv"><span>ID</span><b id="id"></b></div>
      <div class="kv"><span>${T('Hasło')}</span><b id="pw"></b></div>
      <button id="eye"></button> <button id="fresh">${T('Nowe hasło')}</button><p class="err" id="err" hidden></p></section>
    <section class="card qr"><h2>${T('Kod QR do połączenia')}</h2><div id="qr"></div></section>
    <section class="card"><h2>${T('Jak połączyć telefon')}</h2><ol>
      <li>${T('Zainstaluj na telefonie z Androidem program Pomoc i Dostęp Zdalny by Paker ze strony PakerSoft.com.')}</li>
      <li>${T('Naciśnij w nim „Zeskanuj kod QR” i skieruj telefon na kod obok.')}</li>
      <li>${T('Zaloguj się do Home Assistanta jak zwykle. Następnym razem wystarczy jedno stuknięcie.')}</li></ol></section>
    <section class="card"><h2>${T('Ustawienia')}</h2>
      <label><input type="checkbox" id="enabled"><span>${T('Pozwól łączyć się spoza domu')}</span></label>
      <label><input type="checkbox" id="lan"><span>${T('Dostęp także do innych urządzeń w domu')}<small>${T('Router, dekoder lub komputer w tej samej sieci. Włączaj tylko, gdy tego potrzebujesz.')}</small></span></label></section>`;
  let d = null, show = false, drawn = '';
  function qr(text) {
    const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(), k = 6, m = 4, c = document.createElement('canvas');
    c.width = c.height = k * (n + 2 * m); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + m) * k, (y + m) * k, k, k);
    $('#qr').replaceChildren(c);
  }
  function draw() {
    const s = d.status || {}, on = d.enabled && s.state === 'on', who = s.sessions || [];
    $('#dot').className = 'dot ' + (!d.enabled ? 'off' : on ? 'on' : '');
    $('#state').textContent = !d.enabled ? T('Dostęp wyłączony') : !on ? T('Łączenie…') : who.length ? T('Połączono: {n}', { n: who.join(', ') }) : T('Gotowe do połączenia');
    $('#id').textContent = d.id.replace(/(\d{3})(?=\d)/g, '$1 '); $('#pw').textContent = show ? d.password : '••••••••';
    $('#eye').textContent = show ? T('Ukryj hasło') : T('Pokaż hasło'); $('#enabled').checked = d.enabled; $('#lan').checked = d.lan; $('#ver').textContent = d.version;
    const link = 'https://jkusa87-art.github.io/Remote-by-Paker/#id=' + d.id + '&pw=' + encodeURIComponent(d.password); if (link !== drawn) { drawn = link; qr(link); }
  }
  async function call(body) {
    try {
      const r = await fetch(body ? 'api/set' : 'api/state', body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
      if (!r.ok) throw new Error(r.status); d = await r.json(); $('#err').hidden = true; draw();
    } catch (e) { $('#err').hidden = false; $('#err').textContent = T('Dodatek nie odpowiada. Uruchom go ponownie.'); }
  }
  $('#eye').onclick = () => { show = !show; if (d) draw(); };
  $('#fresh').onclick = () => { if (confirm(T('Zmienić hasło? Połączone telefony trzeba będzie połączyć od nowa.'))) call({ newPassword: true }); };
  for (const k of ['enabled', 'lan']) $('#' + k).onchange = (e) => call({ [k]: e.target.checked });
  call(); setInterval(() => { if (!document.hidden) call(); }, 3000);
})();

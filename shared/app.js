/* Pomoc i Dostęp Zdalny by Paker — interfejs (komputer: Electron, Android: WebView, strona: przeglądarka) */
(function () {
  'use strict';
  const R = window.PakerRTC;
  const G = window.PakerGuard;
  const N = window.PakerLan;
  const desktop = !!window.paker, android = !!window.PakerAndroid;
  const isTv = android && !!(window.PakerAndroid.isTv && window.PakerAndroid.isTv());
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('paker-remote-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('paker-remote-' + k, JSON.stringify(v)); } catch (e) { /* brak miejsca */ } },
  };

  /* ====================== język ====================== */
  const I = window.PakerI18n;
  const LANG = I.pick(store.get('lang', '') || (function () { try { return localStorage.getItem('paker-lang') || ''; } catch (e) { return ''; } })(), navigator.languages && navigator.languages.length ? navigator.languages : navigator.language);
  const T = I.translator(LANG);
  const NAME = I.APP_NAMES[LANG] || I.APP_NAMES.en;
  document.documentElement.lang = LANG;
  document.title = NAME;
  if (android && window.PakerAndroid.setLang) window.PakerAndroid.setLang(LANG);
  if (desktop && window.paker.setLang) window.paker.setLang(LANG);

  /* ====================== ustawienia ====================== */
  const cfg = Object.assign({
    id: '', token: '', name: '', permPw: '', unattended: false, unattendedLevel: 2, allow: true,
    acctOn: false, acctLevel: 3, acctCode: false, awake: true,
    signal: '', turnUrl: '', turnUser: '', turnPass: '', want: 2, maxMin: 0, lanAuto: false,
  }, store.get('cfg', {}));
  if (!cfg.id) { cfg.id = R.newId(); cfg.token = R.hex(crypto.getRandomValues(new Uint8Array(8))); }
  if (!cfg.name) cfg.name = (desktop && window.paker.hostname) ? window.paker.hostname() : (android && window.PakerAndroid.deviceName ? window.PakerAndroid.deviceName() : '');
  if (/peerjs/i.test(cfg.signal || '')) cfg.signal = ''; /* stary serwer MQTT już nie przekazuje wiadomości */
  const saveCfg = () => store.set('cfg', cfg);
  saveCfg();
  let otp = R.newPassword();
  function iceServers() {
    const ice = R.DEFAULTS.ice.slice();
    if (cfg.turnUrl) ice.push({ urls: cfg.turnUrl.split(/[\s,]+/).filter(Boolean), username: cfg.turnUser, credential: cfg.turnPass });
    return ice;
  }
  const signalUrl = () => cfg.signal || R.DEFAULTS.signal;
  const myOs = desktop ? (window.paker.platform ? window.paker.platform() : 'desktop') : android ? (isTv ? 'androidtv' : 'android') : 'web';
  const OS_NAME = { win32: 'Windows', linux: 'Linux', darwin: 'macOS', android: 'Android', androidtv: 'Android TV', enigma2: 'Enigma2', homeassistant: 'Home Assistant', web: T('przeglądarka') };
  const LVL = { 1: T('Tylko podgląd'), 2: T('Sterowanie'), 3: T('Pełny dostęp') };
  const LVL_DESC = {
    1: T('Widzi ekran, ale niczego nie kliknie.'),
    2: T('Może używać myszy, klawiatury i schowka.'),
    3: T('Jak sterowanie, a do tego: przesyłanie plików, programy, ustawienia, ponowne uruchomienie i zasłonięcie ekranu.'),
  };
  const maxLevel = desktop ? (window.paker.canControl && window.paker.canControl() ? 3 : 1) : android ? 3 : 1;

  /* ====================== układ ====================== */
  const ic = (p) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    copy: ic('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
    refresh: ic('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>'),
    gear: ic('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    chat: ic('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
    file: ic('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-6M9 15l3-3 3 3"/>'),
    pad: ic('<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10v5M4.5 12.5h5"/><circle cx="16" cy="11" r="1"/><circle cx="18.5" cy="14" r="1"/>'),
    rec: ic('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'),
    shot: ic('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
    kbd: ic('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
    screen: ic('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'),
    eye: ic('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    eyeoff: ic('<path d="M17.9 17.9A10 10 0 0 1 12 19c-6.5 0-10-7-10-7a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c6.5 0 10 7 10 7a18 18 0 0 1-2.2 3.2M1 1l22 22"/>'),
    tools: ic('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>'),
    full: ic('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
    fit: ic('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'),
    clip: ic('<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>'),
    x: ic('<path d="M18 6 6 18M6 6l12 12"/>'),
    back: ic('<path d="M15 18l-6-6 6-6"/>'),
    home: ic('<circle cx="12" cy="12" r="8"/>'),
    apps: ic('<rect x="5" y="5" width="14" height="14" rx="2"/>'),
    qr: ic('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>'),
    scan: ic('<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/>'),
    phone: ic('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>'),
    video: ic('<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3z"/>'),
    mic: ic('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>'),
    micoff: ic('<path d="M1 1l22 22M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.9-.6M17 16.9A7 7 0 0 1 5 11M19 11a7 7 0 0 1-.1 1.2M12 18v4"/>'),
    shield: ic('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
    net: ic('<rect x="9" y="2" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/><path d="M12 8v4M5 16v-4h14v4"/>'),
    term: ic('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 9l3 3-3 3M12 15h5"/>'),
    help: ic('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 1 1 3.6 2.5c-.8.4-1.1.9-1.1 1.8M12 17h.01"/>'),
    plug: ic('<path d="M12 22v-5M9 8V2M15 8V2M18 8v5a6 6 0 0 1-12 0V8z"/>'),
  };

  $('#app').innerHTML = `
  <header>
    <img class="logo" id="hlogo" src="icon.png" alt="">
    <div class="ttl"><h1>${esc(NAME)}</h1><small>${T('połącz się i pomóż – albo poproś o pomoc')}</small></div>
    <div class="sp"></div>
    <select id="lang" class="langsel" data-notr aria-label="${T('Język')}">${Object.keys(I.NAMES).map((c) => `<option value="${c}"${c === LANG ? ' selected' : ''}>${I.NAMES[c]}</option>`).join('')}</select>
    <button class="ibtn" id="setBtn" title="${T('Ustawienia')}" aria-label="${T('Ustawienia')}">${IC.gear}</button>
  </header>
  <main id="home">
    <section class="card" id="me">
      <h2><span class="dot" id="dot"></span>${T('To urządzenie')} <span class="sp"></span><small id="netState" class="muted"></small></h2>
      <div class="pad">
        <div class="hero" id="heroBox"><img id="heroImg" src="icon.png" alt=""><p>${T('Podaj osobie, która ma Ci pomóc, ten numer i hasło.')}</p><span class="sp"></span><button class="btn sm" id="howTo">${IC.help} ${T('Jak to działa')}</button></div>
        <div class="kv"><label>${T('Twoje ID')}</label><div class="big" id="myId"></div><button class="ibtn" id="cpId" title="${T('Kopiuj')}">${IC.copy}</button></div>
        <div class="kv"><label>${T('Hasło jednorazowe')}</label><div class="big mono" id="myPw"></div><button class="ibtn" id="cpPw" title="${T('Kopiuj')}">${IC.copy}</button><button class="ibtn" id="newPw" title="${T('Nowe hasło')}">${IC.refresh}</button></div>
        <button class="btn wide" id="showQr">${IC.qr} ${T('Pokaż kod QR do połączenia')}</button>
        <label class="chk" id="allowRow"><input type="checkbox" id="allow"> <span>${T('Pozwól na połączenia z tym urządzeniem')}</span></label>
        <div id="hostNote" class="note"></div>
        <div id="andPerm" class="perm" hidden></div>
        <div id="sessions"></div>
        <div id="mine" hidden></div>
      </div>
    </section>
    <section class="card" id="other">
      <h2>${T('Połącz z innym urządzeniem')}</h2>
      <div class="pad">
        <form id="conForm" autocomplete="off">
          <label class="fl">${T('ID drugiego urządzenia')}<input id="cId" inputmode="numeric" placeholder="123 456 789" required></label>
          <label class="fl">${T('Hasło')}<input id="cPw" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required data-eye="typed"></label>
          <div class="fl">${T('O jaki dostęp prosisz')}
            <div class="seg" id="wantSeg" role="radiogroup">${[1, 2, 3].map((l) => `<button type="button" role="radio" data-l="${l}">${LVL[l]}</button>`).join('')}</div>
            <small class="muted" id="wantDesc"></small>
          </div>
          <label class="chk" id="saveRow" hidden><input type="checkbox" id="cSave"> <span>${T('Zapamiętaj hasło na tym urządzeniu')}</span></label>
          <div class="cbtns"><button class="btn pri wide" id="conBtn" type="submit">${IC.plug} ${T('Połącz')}</button>
          <button class="btn wide" id="scanQr" type="button">${IC.scan} ${T('Zeskanuj kod QR')}</button></div>
        </form>
        <button class="btn wide" id="filesBtn" type="button" hidden></button>
        <button class="btn wide" id="termBtn" type="button" hidden>${IC.term} ${T('Terminal SSH i Telnet')}</button>
        <div class="row contacts-head"><h3>${T('Zapisane połączenia')}</h3><span class="sp"></span><button class="btn sm" type="button" id="bookAdd">${T('Dodaj kontakt')}</button></div>
        <input id="bookSearch" type="search" placeholder="${T('Szukaj kontaktu')}" aria-label="${T('Szukaj kontaktu')}" autocomplete="off">
        <div id="book"></div>
        <h3>${T('Ostatnie połączenia')}</h3>
        <ul class="list" id="recent"></ul>
        <button class="more" id="recentMore" hidden></button>
      </div>
    </section>
  </main>
  <div id="view" hidden>
    <div class="vbar" id="vbar">
      <button class="ibtn" id="vClose" title="${T('Rozłącz')}">${IC.x}</button>
      <span class="vname" id="vName"></span><span class="chip" id="vLevel"></span>
      <span class="sp"></span>
      <select id="vDisp" hidden></select>
      <span id="vAnd" hidden><button class="ibtn" data-nav="back" title="${T('Wstecz')}">${IC.back}</button><button class="ibtn" data-nav="home" title="${T('Ekran główny')}">${IC.home}</button><button class="ibtn" data-nav="recents" title="${T('Ostatnie aplikacje')}">${IC.apps}</button></span>
      <span class="vtime" id="vTime"></span>
      <select id="vQual" title="${T('Jakość obrazu')}" hidden><option value="high">${T('Jakość: wysoka')}</option><option value="med">${T('Jakość: średnia')}</option><option value="low">${T('Jakość: niska (szybciej)')}</option></select>
      <button class="ibtn" id="vRec" title="${T('Nagrywaj sesję')}">${IC.rec}</button>
      <button class="ibtn" id="vShot" title="${T('Zrzut ekranu')}">${IC.shot}</button>
      <button class="ibtn" id="vPad" title="${T('Tryb pada: drążek i dwa przyciski myszy')}" hidden>${IC.pad}</button>
      <button class="ibtn" id="vKeys" title="${T('Klawisze specjalne')}">${IC.kbd}</button>
      <button class="ibtn" id="vClip" title="${T('Schowek')}">${IC.clip}</button>
      <button class="ibtn" id="vFile" title="${T('Wyślij plik')}">${IC.file}</button>
      <button class="ibtn" id="vChat" title="${T('Czat')}">${IC.chat}<i class="badge" id="vBadge" hidden></i></button>
      <button class="ibtn" id="vCallA" title="${T('Rozmowa głosowa')}">${IC.phone}</button>
      <button class="ibtn" id="vCallV" title="${T('Rozmowa wideo')}">${IC.video}</button>
      <button class="ibtn" id="vPriv" title="${T('Zasłoń ekran')}">${IC.eyeoff}</button>
      <button class="ibtn" id="vLan" title="${T('Urządzenia w sieci')}" hidden>${IC.net}</button>
      <button class="ibtn" id="vTools" title="${T('Narzędzia zaawansowane')}">${IC.tools}</button>
      <button class="ibtn" id="vFit" title="${T('Dopasuj / rzeczywisty rozmiar')}">${IC.fit}</button>
      <button class="ibtn" id="vFull" title="${T('Pełny ekran')}">${IC.full}</button>
    </div>
    <div class="vwrap" id="vwrap" tabindex="0">
      <video id="vid" autoplay playsinline muted></video>
      <div class="vcur" id="vcur" hidden></div>
      <div class="vmsg" id="vmsg"></div>
      <div class="vguard" id="vguard" hidden>${IC.shield}<b>${T('Obraz i sterowanie są wstrzymane')}</b><span>${T('Druga osoba ma otwartą stronę lub aplikację finansową (bank, płatności, BLIK). Dla bezpieczeństwa nie widzisz jej ekranu, dopóki jej nie zamknie.')}</span></div>
      <div class="vpad" id="vpad" hidden>
        <div class="vstick" id="vstick"><i id="vknob"></i></div>
        <div class="vpbtns"><button id="vpL" aria-label="LPM">L</button><button id="vpR" aria-label="PPM">R</button></div>
      </div>
      <input id="vInput" class="vinput" autocomplete="off" autocapitalize="off" spellcheck="false" aria-hidden="true">
    </div>
    <aside class="drawer" id="drawer" hidden></aside>
  </div>
  <div class="callbox" id="callbox" hidden>
    <div class="cvid"><video id="cRemote" autoplay playsinline></video><div class="cname" id="cName"></div><video id="cLocal" autoplay playsinline muted></video></div>
    <div class="crow"><span id="cState" class="muted"></span><span class="sp"></span>
      <button class="ibtn" id="cMic" title="${T('Wycisz mikrofon')}">${IC.mic}</button>
      <button class="ibtn" id="cCam" title="${T('Kamera')}">${IC.video}</button>
      <button class="btn sm danger" id="cEnd">${IC.phone} ${T('Rozłącz rozmowę')}</button></div>
  </div>
  <div class="term" id="term" hidden>
    <div class="vbar"><button class="ibtn" id="tClose" title="${T('Zamknij')}">${IC.x}</button><span class="vname" id="tName"></span><span class="chip" id="tState"></span><span class="sp"></span>
      <button class="btn sm" id="tInst" hidden>${T('Zainstaluj wtyczkę na dekoderze')}</button>
      <button class="ibtn" id="tCopy" title="${T('Kopiuj')} (Ctrl+Shift+C)">${IC.copy}</button><button class="ibtn" id="tPaste" title="${T('Wklej')} (Ctrl+V)">${IC.clip}</button>
      <button class="ibtn" id="tMinus" title="${T('Mniejszy tekst')}">A−</button><button class="ibtn" id="tPlus" title="${T('Większy tekst')}">A+</button>
      <button class="btn sm" id="tAgain" hidden>${IC.refresh} ${T('Połącz ponownie')}</button></div>
    <div class="tbox" id="tBox"></div>
  </div>
  <div class="modal" id="modal" hidden><div class="dlg" id="dlg" role="dialog" aria-modal="true"></div></div>
  <div class="toast" id="toast" hidden></div>`;

  if (android) $('#hlogo').hidden = false;
  /* jedna zębatka: standardowe okno ustawień ma przycisk „Ustawienia programu” */
  window.PakerMoreSettings = () => $('#setBtn').click();
  const gear = () => document.documentElement.classList.toggle('has-gear', !!$('#paker-settings')); gear(); new MutationObserver(gear).observe(document.body, { childList: true, subtree: true });
  $('#lang').addEventListener('change', (e) => { store.set('lang', e.target.value); try { localStorage.setItem('paker-lang', e.target.value); } catch (x) { /* nic */ } location.reload(); });
  /* animowana ikona w środku okna (jak w całej rodzinie Paker) */
  const anim = new Image(); anim.onload = () => { $('#heroImg').src = anim.src; }; anim.src = 'icon-anim.webp';

  /* ====================== drobiazgi ====================== */
  let toastT;
  function toast(s, ms) { const t = $('#toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms || 2600); }
  async function copy(s) {
    try {
      if (desktop && window.paker.clipWrite) window.paker.clipWrite(s);
      else if (android && window.PakerAndroid.copy) window.PakerAndroid.copy(s);
      else await navigator.clipboard.writeText(s);
      toast(T('Skopiowano'));
    } catch (e) { toast(T('Nie udało się skopiować')); }
  }
  let modalResolve = null;
  function modal(html, init) {
    return new Promise((res) => {
      if (modalResolve) modalResolve(null);
      modalResolve = res;
      $('#dlg').innerHTML = html; $('#modal').hidden = false;
      const close = (v) => { if (modalResolve !== res) return; modalResolve = null; $('#modal').hidden = true; $('#dlg').innerHTML = ''; res(v); };
      $$('[data-close]', $('#dlg')).forEach((b) => b.addEventListener('click', () => close(b.dataset.close === '' ? null : b.dataset.close)));
      eyes($('#dlg')); if (init) init($('#dlg'), close);
      const f = $('#dlg [autofocus]') || $('#dlg button.pri') || $('#dlg button'); if (f) setTimeout(() => f.focus(), 30);
      modal.close = close;
    });
  }
  $('#modal').addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal.close && !$('#dlg [data-noesc]')) modal.close(null); });
  /* pola hasła z okiem: na ekranie połączenia hasło widać podczas pisania (wybór jest zapamiętany), zapisane hasło zostaje zakryte */
  function eye(inp) {
    if (inp.parentNode.classList.contains('pw')) return;
    const box = document.createElement('span'); box.className = 'pw'; inp.replaceWith(box); box.append(inp);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ibtn sm'; box.append(b);
    const typed = inp.dataset.eye === 'typed';
    inp.reveal = (on) => { inp.type = on ? 'text' : 'password'; b.innerHTML = on ? IC.eyeoff : IC.eye; b.title = on ? T('Ukryj hasło') : T('Pokaż hasło'); b.setAttribute('aria-label', b.title); b.setAttribute('aria-pressed', String(on)); };
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => { const on = inp.type === 'password'; inp.reveal(on); if (typed) store.set('showPw', on); });
    if (typed) inp.addEventListener('input', () => { if (inp.saved) { inp.saved = false; inp.reveal(store.get('showPw', true)); } });
    inp.reveal(typed && store.get('showPw', true));
  }
  const eyes = (root) => $$('input[data-eye]', root).forEach(eye);
  const setPw = (v) => { const i = $('#cPw'); i.value = v; i.saved = !!v; i.reveal(!v && store.get('showPw', true)); };
  eyes(document);
  const info = (title, text) => modal(`<h3>${esc(title)}</h3><p>${esc(text)}</p><div class="row end"><button class="btn pri" data-close="ok">${T('OK')}</button></div>`);
  /* instrukcja „Jak to działa”: wspólna dla strony i programu (pakersoft.com/pomoc) */
  $('#howTo').onclick = () => {
    if (!navigator.onLine) { info(T('Jak to działa'), T('Do obejrzenia instrukcji potrzebny jest internet.')); return; }
    const u = 'https://pakersoft.com/pomoc/?app=remote&embed=1&lang=' + LANG + '&theme=' + (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
    modal(`<div class="ghead"><h3>${T('Jak to działa')}</h3><button class="ibtn" data-close="" title="${T('Zamknij')}">${IC.x}</button></div><iframe class="guide" src="${esc(u)}" title="${T('Jak to działa')}"></iframe>`);
  };
  function fmtSize(n) { const u = ['B', 'kB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return (i ? n.toFixed(1) : n) + ' ' + u[i]; }
  function saveIncoming(f) {
    if (desktop && window.paker.saveFile) return window.paker.saveFile(f.name, f.bytes).then((p) => { if (p) toast(T('Zapisano: {p}', { p }), 5000); });
    if (android && window.PakerAndroid.saveFile) { const p = window.PakerAndroid.saveFile(f.name, R.b64(f.bytes)); if (p) toast(T('Zapisano: {p}', { p }), 5000); return Promise.resolve(); }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([f.bytes])); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return Promise.resolve();
  }
  function pickFile() {
    return new Promise((res) => {
      const inp = document.createElement('input'); inp.type = 'file';
      inp.onchange = async () => { const f = inp.files[0]; if (!f) return res(null); res({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); };
      inp.click();
    });
  }

  /* ====================== rozmowy głosowe i wideo ====================== */
  let callPeer = null, incomingOpen = null;
  async function getCallMedia(video) {
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    try { return await navigator.mediaDevices.getUserMedia({ audio, video: video ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' } : false }); }
    catch (e) {
      if (video) { try { const st = await navigator.mediaDevices.getUserMedia({ audio }); toast(T('Brak kamery – rozmowa tylko głosowa.')); return st; } catch (e2) { /* niżej */ } }
      toast(T('Brak dostępu do mikrofonu.')); return null;
    }
  }
  function wireCall(peer, nameFn) {
    peer.on('call', (c) => renderCall(peer, nameFn(), c));
    peer.on('call-stream', (st) => { const v = $('#cRemote'); if (v.srcObject !== st) v.srcObject = st; v.play().catch(() => {}); if (peer.call) renderCall(peer, nameFn(), peer.call); });
    peer.on('call-declined', (m) => toast(m && m.busy ? T('Druga osoba prowadzi już inną rozmowę.') : T('Druga osoba nie odebrała rozmowy.')));
    peer.on('closed', () => { if (callPeer === peer) hideCall(); });
  }
  async function startCall(peer, name, video) {
    if (callPeer && callPeer !== peer && callPeer.call) { toast(T('Najpierw zakończ obecną rozmowę.')); return; }
    if (peer.call) return;
    let st = null;
    if (!peer.native) { st = await getCallMedia(video); if (!st) return; }
    callPeer = peer; peer.requestCall(video, st); renderCall(peer, name, peer.call);
  }
  function renderCall(peer, name, c) {
    if (!c) { if (incomingOpen === peer && modal.close) modal.close(null); if (callPeer === peer) hideCall(); return; }
    if (c.state === 'in') { incomingCall(peer, name, c); return; }
    callPeer = peer;
    const box = $('#callbox'); box.hidden = false;
    $('#cName').textContent = name || '';
    $('#cState').textContent = c.state === 'on' ? (c.video ? T('Rozmowa wideo') : T('Rozmowa głosowa')) : c.state === 'wait' ? T('Łączenie…') : T('Dzwonię…');
    const lv = $('#cLocal'); if (lv.srcObject !== (peer.localCall || null)) lv.srcObject = peer.localCall || null;
    const rv = $('#cRemote'); if (peer.remoteCall && rv.srcObject !== peer.remoteCall) { rv.srcObject = peer.remoteCall; rv.play().catch(() => {}); }
    const hasVid = !!(peer.localCall && peer.localCall.getVideoTracks().length);
    lv.hidden = !hasVid; $('#cCam').hidden = !hasVid; $('#cMic').hidden = !!peer.native;
    box.classList.toggle('vid', !!c.video);
  }
  function hideCall() { $('#callbox').hidden = true; $('#cRemote').srcObject = null; $('#cLocal').srcObject = null; $('#cMic').innerHTML = IC.mic; $('#cMic').classList.remove('on'); callPeer = null; }
  function incomingCall(peer, name, c) {
    if (desktop && window.paker.attention) window.paker.attention();
    if (android && window.PakerAndroid.attention) window.PakerAndroid.attention();
    incomingOpen = peer;
    modal(`<h3>${c.video ? T('Przychodząca rozmowa wideo') : T('Przychodząca rozmowa głosowa')}</h3><p><b>${esc(name || T('(bez nazwy)'))}</b></p>
      <div class="row end"><button class="btn danger" data-close="0">${IC.phone} ${T('Odrzuć')}</button><button class="btn pri" data-close="1">${c.video ? IC.video : IC.phone} ${T('Odbierz')}</button></div>`).then(async (v) => {
      incomingOpen = null;
      if (!peer.call || peer.call.state !== 'in') return;
      if (v !== '1') { peer.declineCall(); return; }
      if (callPeer && callPeer !== peer && callPeer.call) { peer.declineCall(); toast(T('Najpierw zakończ obecną rozmowę.')); return; }
      let st = null;
      if (!peer.native) { st = await getCallMedia(c.video); if (!st) { peer.declineCall(); return; } }
      callPeer = peer; await peer.acceptCall(st); renderCall(peer, name, peer.call);
    });
  }
  $('#cEnd').onclick = () => { const p = callPeer; hideCall(); if (p) p.endCall(); };
  $('#cMic').onclick = () => { const t = callPeer && callPeer.localCall && callPeer.localCall.getAudioTracks()[0]; if (!t) return; t.enabled = !t.enabled; $('#cMic').innerHTML = t.enabled ? IC.mic : IC.micoff; $('#cMic').classList.toggle('on', !t.enabled); };
  $('#cCam').onclick = () => { const t = callPeer && callPeer.localCall && callPeer.localCall.getVideoTracks()[0]; if (!t) return; t.enabled = !t.enabled; $('#cCam').classList.toggle('on', !t.enabled); };

  /* ====================== ochrona przed oszustwami ====================== */
  let guardOpen = false;
  function guardWarn(what, allow, end) {
    if (desktop && window.paker.attention) window.paker.attention();
    if (android && window.PakerAndroid.attention) window.PakerAndroid.attention();
    guardOpen = true;
    modal(`<h3>${IC.shield} ${T('Strona finansowa – ochrona włączona')}</h3>
      <p>${T('Na tym urządzeniu otwarto stronę lub aplikację finansową ({w}). Osoba pomagająca nie widzi teraz Twojego ekranu i nie może nim sterować.', { w: '<b>' + esc(what) + '</b>' })}</p>
      <div class="warn">${T('Oszuści podszywają się pod bank, policję, kuriera lub „pomoc techniczną” i proszą o kod BLIK, przelew, hasło albo kod z SMS. Nikt uczciwy o to nie prosi. Jeśli ktoś Cię do tego namawia – rozłącz się.')}</div>
      <div class="row end"><button class="btn" id="gAllow" disabled></button><button class="btn danger" data-close="end" data-noesc>${T('Rozłącz')}</button><button class="btn pri" data-close="ok">${T('Rozumiem')}</button></div>`, (d, close) => {
      let n = 10; const b = $('#gAllow', d);
      const tick = () => { if (!b.isConnected) return clearInterval(t); b.textContent = n > 0 ? T('Pokaż pomocnikowi ekran ({s} s)', { s: n }) : T('Pokaż pomocnikowi ekran'); b.disabled = n > 0; n--; };
      const t = setInterval(tick, 1000); tick();
      b.onclick = () => close('allow');
    }).then((v) => { guardOpen = false; if (v === 'end') end(); else if (v === 'allow') allow(); });
  }
  function riskCheck(sid, text) {
    const msgs = chats[sid] = chats[sid] || [], k = window.PakerScam && PakerScam.check(text);
    if (k) { msgs.push({ warn: true, s: PakerScam.say(LANG, k.kind) }); return; } // wspólny filtr oszustw
    const w = G.words(text); if (!w.length) return;
    msgs.push({ warn: true, s: T('Uwaga: w wiadomości są słowa „{w}”. Nie podawaj nikomu kodów BLIK, haseł ani kodów z SMS i nie rób przelewów na czyjąś prośbę.', { w: w.slice(0, 4).join(', ') }) });
  }

  /* ====================== to urządzenie (host) ====================== */
  $('#myId').textContent = R.fmtId(cfg.id);
  let qrRedraw = null;
  const showPw = () => { $('#myPw').textContent = otp; if (qrRedraw) qrRedraw(); };
  showPw();
  $('#cpId').onclick = () => copy(cfg.id);
  $('#cpPw').onclick = () => copy(otp);
  $('#newPw').onclick = () => { otp = R.newPassword(); showPw(); if (backend && backend.passwords) backend.passwords(); };
  $('#allow').checked = !!cfg.allow;

  function passwords() { const a = [{ pw: otp, permanent: false }]; if (cfg.permPw) a.push({ pw: cfg.permPw, permanent: true }); if (A && A.member && cfg.acctOn) a.push({ pw: A.hostPassword(cfg.id), permanent: false, acct: desktop }); return a; }
  function setNet(state) {
    const d = $('#dot'); d.className = 'dot ' + state;
    $('#netState').textContent = { on: T('gotowe do połączeń'), off: T('łączenie z siecią…'), stop: T('połączenia wyłączone') }[state] || '';
  }

  /* --- prośba o dostęp: decyzja osoby przy tym urządzeniu --- */
  function decide(req) {
    if (req.acct) return acctDecide(req);
    if (req.permanent && cfg.unattended) return Promise.resolve(Math.min(cfg.unattendedLevel, maxLevel));
    if (desktop && window.paker.attention) window.paker.attention();
    if (android && window.PakerAndroid.attention) window.PakerAndroid.attention();
    const lv = Math.min(req.want, maxLevel);
    const opts = [1, 2, 3].filter((l) => l <= maxLevel).map((l) => `<label class="opt"><input type="radio" name="lv" value="${l}"${l === lv ? ' checked' : ''}><span><b>${LVL[l]}</b><small>${LVL_DESC[l]}</small></span></label>`).join('');
    const p = modal(`<h3>${T('Prośba o połączenie')}</h3>
      <p><b>${esc(req.name || T('(bez nazwy)'))}</b> ${req.os ? '· ' + esc(OS_NAME[req.os] || req.os) : ''}<br>${T('chce połączyć się z tym urządzeniem i prosi o: {l}.', { l: '<b>' + LVL[req.want] + '</b>' })}</p>
      <div class="warn">${T('Akceptuj tylko, jeśli znasz tę osobę i sam(a) poprosiłeś(-aś) o pomoc. Nikt z banku, policji ani urzędu nie prosi o zdalny dostęp.')}</div>
      <div class="opts">${opts}</div>
      <p class="muted" id="cnt"></p>
      <div class="row end"><button class="btn danger" data-close="0">${T('Odrzuć')}</button><button class="btn pri" id="okLv">${T('Akceptuj')}</button></div>`, (d, close) => {
      $('#okLv', d).onclick = () => close($('input[name=lv]:checked', d).value);
      let s = 60; const tick = () => { const c = $('#cnt', d); if (!c) return clearInterval(t); c.textContent = T('Automatyczne odrzucenie za {s} s', { s }); if (--s < 0) { clearInterval(t); close('0'); } };
      const t = setInterval(tick, 1000); tick();
    });
    if (req.session && req.session.on) req.session.on('closed', () => { if (modal.close) modal.close('0'); });
    return p.then((v) => Number(v) || 0);
  }

  /* --- prośba o dostęp do innych urządzeń w tej sieci (osobna zgoda, jedno kliknięcie) --- */
  let lanAskSid = null;
  function askLan(sid, name) {
    if (desktop && window.paker.attention) window.paker.attention();
    if (android && window.PakerAndroid.attention) window.PakerAndroid.attention();
    lanAskSid = sid;
    return modal(`<h3>${IC.net} ${T('Dostęp do urządzeń w Twojej sieci')}</h3>
      <p>${T('{n} prosi o dostęp do innych urządzeń w tej sieci, np. dekodera, routera lub komputera.', { n: '<b>' + esc(name || T('(bez nazwy)')) + '</b>' })}</p>
      <div class="warn">${T('Zgódź się tylko, jeśli znasz tę osobę i prosisz ją o pomoc przy takim urządzeniu. Dostęp znika po zakończeniu połączenia.')}</div>
      <div class="row end"><button class="btn danger" data-close="0">${T('Odrzuć')}</button><button class="btn pri" data-close="1">${T('Zgadzam się')}</button></div>`).then((v) => { lanAskSid = null; return v === '1'; });
  }
  function lanAskGone(alive) { if (lanAskSid && !alive(lanAskSid) && modal.close) modal.close('0'); }

  /* --- zaplecze hosta: JS (komputer, strona) albo natywne (Android) --- */
  let backend = null, A = null; /* A = konto „Moje komputery” */
  class JsBackend {
    constructor() { this.h = null; this.listeners = {}; this.clipLast = ''; }
    on(e, f) { (this.listeners[e] = this.listeners[e] || []).push(f); }
    emit(e, ...a) { (this.listeners[e] || []).forEach((f) => f(...a)); }
    start() {
      const P = window.paker;
      const h = this.h = new R.Host({
        signal: signalUrl(), ice: iceServers(), id: cfg.id, token: cfg.token, name: cfg.name, os: myOs,
        getPasswords: () => (cfg.allow || !desktop ? passwords() : []).concat(desktop ? filePws() : []), decide,
        caps: (l) => ({
          control: l >= 2 && maxLevel >= 2, clipboard: l >= 2 && !!desktop, files: l >= 3, privacy: l >= 3 && !!(desktop && P.privacy && P.platform() === 'win32'),
          programs: l >= 3 && !!(desktop && P.platform() === 'win32'), lan: l >= 3 && !!(desktop && P.lan), call: { video: true }, guard: !!desktop, actions: l >= 3 && desktop ? (P.platform() === 'win32' ? ['settings', 'control', 'taskmgr', 'lock', 'restart'] : ['lock']) : [], kind: desktop ? 'desktop' : 'web',
        }),
        displays: async () => (desktop ? (await P.sources()).map((s, i) => ({ i, name: s.name, w: s.w, h: s.h })) : [{ i: 0, name: T('Ekran') }]),
        media: async (i) => {
          if (desktop) {
            const src = (await P.sources())[i] || (await P.sources())[0];
            P.useDisplay(src.display_id, i);
            return navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: src.id, maxWidth: src.w || 3840, maxHeight: src.h || 2160, maxFrameRate: 30 } } });
          }
          if (this._webStream && this._webStream.active) return this._webStream.clone();
          this._webStream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
          return this._webStream.clone();
        },
        handle: (m, s) => this.handle(m, s),
      });
      h.on('online', () => this.emit('net', cfg.allow || !desktop ? 'on' : 'stop'));
      h.on('offline', () => this.emit('net', cfg.allow || !desktop ? 'off' : 'stop'));
      h.on('files', (s, hit) => { const id = hit.files === 'own' ? s.peerId : hit.files; if (!FM || (hit.files === 'own' && !A.devices.some((d) => d.id === id))) { s.close('local'); return; } FM.attach(id, s); });
      h.on('pair', (s) => pairAccept(s));
      h.on('badfiles', () => { if (pairing && ++pairing.bad > 4) { const f = pairing.close; pairing = null; if (f) f('x'); } });
      h.on('taken', () => { cfg.id = R.newId(); cfg.token = R.hex(crypto.getRandomValues(new Uint8Array(8))); saveCfg(); location.reload(); });
      h.on('badpw', () => { otp = R.newPassword(); showPw(); });
      h.on('change', () => {
        for (const s of h.sessions.values()) if (!s._wired) {
          s._wired = true;
          s.on('chat', (txt) => this.emit('chat', s.src, txt));
          s.on('file', (f) => saveIncoming(f));
          s.on('closed', () => { if (s.privacy) this.privacy(false); if (s.lanSrv) s.lanSrv.destroy(); s.lanOk = false; lanAskGone((sid) => sid !== s.src); this.emit('change'); });
          s.onLan = (ch) => this.lanChannel(s, ch);
          wireCall(s, () => s.peerName);
        }
        for (const s of h.sessions.values()) if (this.guardOn && s.level) s.setGuard(true, this.guardWhat);
        this.emit('change');
      });
      h.start();
      this.limitT = setInterval(() => {
        const now = Date.now();
        for (const s of h.active()) {
          if (!s._t0) s._t0 = now;
          if (this.paused && !s._pz && s.level) { s.send({ t: 'paused', on: true }); s._pz = true; }
          if (cfg.maxMin > 0 && now - s._t0 > cfg.maxMin * 60000) { s.send({ t: 'info', k: 'time-limit' }); s.close('local'); }
        }
      }, 5000);
      if (desktop && P.clipRead) this.clipT = setInterval(() => {
        const t = P.clipRead(); if (!t || t === this.clipLast) return; this.clipLast = t;
        for (const s of h.active()) if (s.level >= 2 && !s.guarded) s.send({ t: 'clip', s: t.slice(0, 100000) });
      }, 1200);
      if (desktop && P.onBar && !this._barWired) { this._barWired = true; P.onBar((a) => { if (a === 'disconnect') this.disconnectAll(); if (a === 'unblank') this.privacy(false); if (a === 'pause') this.pauseCtl(!this.paused); }); }
      if (desktop && P.onForeground && !this._fgWired) { this._fgWired = true; P.onForeground((title) => this.checkGuard(title)); }
    }
    checkGuard(title) {
      const hit = G.site(title);
      if (!hit) this.guardAllowed = '';
      const on = !!hit && this.guardAllowed !== hit;
      if (on === !!this.guardOn) return;
      this.guardOn = on; this.guardWhat = hit;
      if (!this.h || !this.h.active().length) return;
      for (const s of this.h.active()) s.setGuard(on, hit);
      if (on) {
        this.privacy(false);
        if (!guardOpen) guardWarn(hit, () => { this.guardAllowed = hit; this.guardOn = false; if (this.h) for (const s of this.h.active()) s.setGuard(false); }, () => this.disconnectAll());
      } else if (guardOpen && modal.close) modal.close('ok');
    }
    stop() { if (this.h) this.h.stop(); this.h = null; clearInterval(this.clipT); clearInterval(this.limitT); this.paused = false; this.privacy(false); this.emit('net', 'stop'); this.emit('change'); }
    passwords() { /* hasła czytane przy każdej próbie */ }
    sessions() { return this.h ? this.h.active().map((s) => ({ sid: s.src, name: s.peerName, os: s.peerOs, level: s.level, lan: !!s.lanOk })) : []; }
    lanChannel(s, ch) {
      if (!s.lanOk || s.lanSrv) { ch.close(); return; }
      const srv = s.lanSrv = new N.Server(ch, s.src, window.paker.lan, () => s.lanOk && s.level >= 3 && !s.guarded);
      ch.addEventListener('close', () => { if (s.lanSrv === srv) s.lanSrv = null; });
    }
    async lanReq(s) {
      const no = (why) => s.send({ t: 'lan', ok: false, why });
      if (s.lanAsk) return;
      if (!window.paker.lan.nets().length) { no('nonet'); return; }
      s.lanAsk = true;
      const ok = s.lanOk || (s.permanent && cfg.unattended && cfg.lanAuto) || s.acct || await askLan(s.src, s.peerName);
      s.lanAsk = false;
      if (!ok || s.level < 3 || s.closedFlag) { no('denied'); return; }
      s.lanOk = true; s.send({ t: 'lan', ok: true, nets: window.paker.lan.nets() }); this.emit('change');
    }
    lanStop(sid) {
      const s = this.get(sid); if (!s || !s.lanOk) return;
      s.lanOk = false; if (s.lanSrv) { s.lanSrv.destroy(); s.lanSrv = null; }
      s.send({ t: 'lan', ok: false, why: 'off' }); this.emit('change');
    }
    get(sid) { return this.h && this.h.sessions.get(sid); }
    peer(sid) { return this.get(sid); }
    setLevel(sid, l) { const s = this.get(sid); if (s) { if (l < 3 && s.privacy) this.privacy(false); if (l < 3) this.lanStop(sid); s.setLevel(l); } }
    disconnect(sid) { const s = this.get(sid); if (s) s.close('local'); }
    disconnectAll() { if (this.h) for (const s of this.h.active()) s.close('local'); }
    chat(sid, txt) { const s = this.get(sid); if (s) s.send({ t: 'chat', s: txt }); }
    sendFile(sid, f, prog) { const s = this.get(sid); return s ? s.sendFile(f.name, f.bytes, prog) : null; }
    pauseCtl(on) {
      this.paused = !!on;
      if (this.h) for (const s of this.h.sessions.values()) if (s.level) { s.send({ t: 'paused', on: this.paused }); s._pz = this.paused; }
      this.emit('change');
    }
    privacy(on) {
      if (!this.h) on = false;
      if (desktop && window.paker.privacy) window.paker.privacy(!!on);
      if (this.h) for (const s of this.h.sessions.values()) { if (s.privacy !== !!on && s.level) s.send({ t: 'privacy', on: !!on }); s.privacy = !!on; }
      this.emit('change');
    }
    async handle(m, s) {
      const P = window.paker, L = s.level;
      if (s.guarded && m.t !== 'programs') return;
      if (m.t === 'in') { if (L >= 2 && maxLevel >= 2 && desktop && !this.paused) P.input(m); return; }
      if (m.t === 'clip') { if (L >= 2 && desktop) { this.clipLast = String(m.s || ''); P.clipWrite(this.clipLast); } return; }
      if (L < 3 || !desktop) return;
      if (m.t === 'lan-req') { await this.lanReq(s); return; }
      if (m.t === 'lan-stop') { this.lanStop(s.src); return; }
      if (m.t === 'privacy') { if (m.on && this.guardOn) { s.send({ t: 'privacy', on: false }); return; } this.privacy(!!m.on); return; }
      if (m.t === 'programs') { s.send({ t: 'programs', list: await P.programs() }); return; }
      if (m.t === 'uninstall') { const r = await P.uninstall(String(m.id)); s.send({ t: 'info', k: r ? 'uninstall-started' : 'uninstall-failed' }); return; }
      if (m.t === 'action') { const r = await P.action(String(m.a)); s.send({ t: 'info', k: r ? 'action-ok' : 'action-failed', a: m.a }); }
    }
  }

  class AndroidBackend {
    constructor() { this.listeners = {}; this.list = []; this.pending = {}; }
    on(e, f) { (this.listeners[e] = this.listeners[e] || []).push(f); }
    emit(e, ...a) { (this.listeners[e] || []).forEach((f) => f(...a)); }
    conf() { return JSON.stringify({ guardSites: G.SITES.map(G.fold), guardApps: G.APPS, signal: signalUrl(), ice: iceServers(), id: R.PREFIX + cfg.id, token: cfg.token, name: cfg.name, os: myOs, passwords: passwords(), unattended: cfg.unattended, unattendedLevel: cfg.unattendedLevel, lanAuto: !!cfg.lanAuto }); }
    start() {
      window.PakerHostEvent = (json) => {
        let ev; try { ev = JSON.parse(json); } catch (e) { return; }
        if (ev.e === 'net') this.emit('net', ev.s);
        else if (ev.e === 'taken') { cfg.id = R.newId(); cfg.token = R.hex(crypto.getRandomValues(new Uint8Array(8))); saveCfg(); location.reload(); }
        else if (ev.e === 'badpw') { otp = R.newPassword(); showPw(); this.passwords(); }
        else if (ev.e === 'request') {
          const fake = { on: (x, f) => { this.pending[ev.sid] = f; } };
          decide({ name: ev.name, os: ev.os, want: ev.want, permanent: ev.permanent, session: fake }).then((l) => { delete this.pending[ev.sid]; window.PakerAndroid.hostDecide(ev.sid, l); });
        } else if (ev.e === 'gone') { const f = this.pending[ev.sid]; if (f) f(); }
        else if (ev.e === 'sessions') { this.list = ev.list || []; lanAskGone((sid) => this.list.some((s) => s.sid === sid)); this.emit('change'); }
        else if (ev.e === 'lan') askLan(ev.sid, ev.name).then((ok) => window.PakerAndroid.hostLan(ev.sid, ok));
        else if (ev.e === 'chat') this.emit('chat', ev.sid, ev.s);
        else if (ev.e === 'file') toast(T('Zapisano: {p}', { p: ev.path }), 5000);
        else if (ev.e === 'perm') renderAndPerm();
        else if (ev.e === 'call') { const p = this.peer(ev.sid); p.call = ev.state ? { state: ev.state, video: false } : null; renderCall(p, ev.name || nameOf(ev.sid), p.call); }
        else if (ev.e === 'call-declined') toast(T('Druga osoba nie odebrała rozmowy.'));
        else if (ev.e === 'guard') { if (ev.on && !guardOpen) guardWarn(ev.what, () => window.PakerAndroid.hostGuardAllow(), () => this.disconnectAll()); else if (!ev.on && guardOpen && modal.close) modal.close('ok'); }
      };
      window.PakerAndroid.hostStart(this.conf());
    }
    stop() { window.PakerAndroid.hostStop(); this.list = []; this.emit('net', 'stop'); this.emit('change'); }
    passwords() { window.PakerAndroid.hostConfig(this.conf()); }
    sessions() { return this.list; }
    setLevel(sid, l) { window.PakerAndroid.hostSetLevel(sid, l); }
    lanStop(sid) { window.PakerAndroid.hostLan(sid, false); }
    disconnect(sid) { window.PakerAndroid.hostDisconnect(sid); }
    disconnectAll() { this.list.forEach((s) => this.disconnect(s.sid)); }
    chat(sid, txt) { window.PakerAndroid.hostChat(sid, txt); }
    sendFile(sid, f) { window.PakerAndroid.hostSendFile(sid, f.name, R.b64(f.bytes)); return Promise.resolve(true); }
    peer(sid) {
      this.peers = this.peers || {};
      if (!this.peers[sid]) this.peers[sid] = {
        native: true, call: null, localCall: null,
        requestCall() { this.call = { state: 'out', video: false }; window.PakerAndroid.hostCall(sid, false); },
        acceptCall() { this.call = { state: 'on', video: false }; window.PakerAndroid.hostCallAnswer(sid, true); },
        declineCall() { this.call = null; window.PakerAndroid.hostCallAnswer(sid, false); },
        endCall() { this.call = null; window.PakerAndroid.hostCallEnd(sid); },
      };
      return this.peers[sid];
    }
  }

  const chats = {}; /* sid -> [{me, s}] */
  const nameOf = (sid) => { const x = (backend ? backend.sessions() : []).find((q) => q.sid === sid); return x ? x.name : ''; };
  function renderSessions() {
    const box = $('#sessions'); const list = backend ? backend.sessions() : [];
    if (desktop && window.paker.sessionBar) {
      const priv = backend && backend.h && Array.from(backend.h.sessions.values()).some((s) => s.privacy);
      window.paker.sessionBar(list.length ? { names: list.map((s) => s.name || '?').join(', '), level: LVL[Math.max(...list.map((s) => s.level))], privacy: !!priv, paused: !!(backend && backend.paused), t: { pause: T('Wstrzymaj sterowanie'), resume: T('Wznów sterowanie'), disconnect: T('Rozłącz'), unblank: T('Odsłoń ekran'), connected: T('Połączono:'), blanked: T('Osoba pomagająca zasłoniła Twój ekran.') } } : null);
    }
    if (!list.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<h3>${T('Aktywne połączenia')}</h3>` + list.map((s) => `<div class="sess" data-sid="${esc(s.sid)}">
      <div class="srow"><b>${esc(s.name || T('(bez nazwy)'))}</b><span class="muted">${esc(OS_NAME[s.os] || s.os || '')}</span><span class="sp"></span>
      <select class="slv" aria-label="${T('Poziom dostępu')}">${[1, 2, 3].filter((l) => l <= maxLevel).map((l) => `<option value="${l}"${l === s.level ? ' selected' : ''}>${LVL[l]}</option>`).join('')}</select></div>
      <div class="srow"><button class="btn sm" data-a="chat">${IC.chat} ${T('Czat')}</button><button class="btn sm" data-a="file">${IC.file} ${T('Wyślij plik')}</button><button class="btn sm" data-a="call" title="${T('Rozmowa głosowa')}">${IC.phone}</button>${android ? '' : `<button class="btn sm" data-a="vcall" title="${T('Rozmowa wideo')}">${IC.video}</button>`}<button class="btn sm" data-a="pause">${backend && backend.paused ? T('Wznów sterowanie') : T('Wstrzymaj sterowanie')}</button><span class="sp"></span><button class="btn sm danger" data-a="end">${T('Rozłącz')}</button></div>${s.lan ? `<div class="srow"><small>${T('Osoba pomagająca ma dostęp do urządzeń w tej sieci.')}</small><span class="sp"></span><button class="btn sm" data-a="lan">${T('Cofnij dostęp')}</button></div>` : ''}</div>`).join('');
    $$('.sess', box).forEach((el) => {
      const sid = el.dataset.sid;
      $('.slv', el).onchange = (e) => backend.setLevel(sid, Number(e.target.value));
      const ln = $('[data-a=lan]', el); if (ln) ln.onclick = () => backend.lanStop(sid);
      $('[data-a=end]', el).onclick = () => backend.disconnect(sid);
      const pz = $('[data-a=pause]', el); if (pz) { if (!backend.pauseCtl) pz.hidden = true; else pz.onclick = () => backend.pauseCtl(!backend.paused); }
      $('[data-a=chat]', el).onclick = () => openChat(sid, (txt) => backend.chat(sid, txt));
      $('[data-a=call]', el).onclick = () => { const p = backend.peer(sid); if (p) startCall(p, nameOf(sid), false); };
      const vc = $('[data-a=vcall]', el); if (vc) vc.onclick = () => { const p = backend.peer(sid); if (p) startCall(p, nameOf(sid), true); };
      $('[data-a=file]', el).onclick = async () => { const f = await pickFile(); if (f) { await backend.sendFile(sid, f); toast(T('Wysłano: {n}', { n: f.name })); } };
    });
  }

  function openChat(sid, send, inView) {
    const msgs = chats[sid] = chats[sid] || [];
    const html = `<h3>${T('Czat')}</h3><div class="chatlog" id="chatlog"></div><form class="row" id="chatForm"><input id="chatIn" autofocus autocomplete="off" placeholder="${T('Napisz wiadomość…')}"><button class="btn pri">${T('Wyślij')}</button></form>`;
    const render = (root) => { const lg = $('#chatlog', root); if (!lg) return; lg.innerHTML = msgs.map((m) => `<div class="msg ${m.me ? 'me' : ''}${m.warn ? ' mwarn' : ''}">${esc(m.s)}</div>`).join('') || `<div class="muted">${T('Brak wiadomości.')}</div>`; lg.scrollTop = 1e9; };
    const wire = (root) => {
      render(root);
      $('#chatForm', root).onsubmit = (e) => { e.preventDefault(); const v = $('#chatIn', root).value.trim(); if (!v) return; send(v); msgs.push({ me: true, s: v }); $('#chatIn', root).value = ''; render(root); };
    };
    openChat.render = () => render(inView ? $('#drawer') : $('#dlg'));
    openChat.sid = sid;
    if (inView) { const d = $('#drawer'); d.innerHTML = `<button class="ibtn dclose" id="dClose">${IC.x}</button>` + html; d.hidden = false; $('#dClose').onclick = () => { d.hidden = true; openChat.sid = null; }; wire(d); setTimeout(() => $('#chatIn', d).focus(), 30); }
    else modal(html + `<div class="row end"><button class="btn" data-close="">${T('Zamknij')}</button></div>`, (d) => wire(d)).then(() => { openChat.sid = null; });
  }
  function gotChat(sid, s, inView) {
    const msgs = chats[sid] = chats[sid] || []; msgs.push({ me: false, s }); riskCheck(sid, s);
    const risky = msgs.length && msgs[msgs.length - 1].warn;
    if (openChat.sid === sid) openChat.render();
    else if (inView) { $('#vBadge').hidden = false; toast(s, 4000); }
    else if (risky) openChat(sid, (txt) => backend.chat(sid, txt));
    else toast(T('Nowa wiadomość: {s}', { s }), 5000);
    if (desktop && window.paker.attention && !inView) window.paker.attention();
  }

  function renderAndPerm() {
    const el = $('#andPerm'); if (!android || !window.PakerAndroid.permState) { el.hidden = true; return; }
    let st = {}; try { st = JSON.parse(window.PakerAndroid.permState()); } catch (e) { /* nic */ }
    el.hidden = false;
    el.innerHTML = `<div class="prow"><span>${st.access ? '✔' : '✖'} ${T('Sterowanie dotykiem (usługa ułatwień dostępu)')}</span>${st.access ? '' : `<button class="btn sm" id="pAcc">${T('Włącz')}</button>`}</div>
      ${st.notif === false ? `<div class="prow"><span>✖ ${T('Powiadomienia (potrzebne, by działać w tle)')}</span><button class="btn sm" id="pNot">${T('Włącz')}</button></div>` : ''}
      ${st.access ? '' : `<small class="muted">${T('Bez tej usługi druga osoba będzie tylko widzieć ekran. Jeśli Android jej nie pokazuje: Ustawienia › Aplikacje › Pomoc i Dostęp Zdalny › ⋮ › Zezwól na ustawienia z ograniczeniami.')}</small>`}`;
    const a = $('#pAcc', el); if (a) a.onclick = () => window.PakerAndroid.openAccessibility();
    const n = $('#pNot', el); if (n) n.onclick = () => window.PakerAndroid.askNotifications();
  }

  function startHost() {
    if (!backend) {
      backend = android ? new AndroidBackend() : new JsBackend();
      backend.on('net', setNet);
      backend.on('change', renderSessions);
      backend.on('chat', (sid, s) => gotChat(sid, s, false));
    }
    if (!desktop && !android) { setNet('stop'); return; } /* przeglądarka: udostępnianie na żądanie */
    backend.start();
    setNet('off');
  }
  function hostNote() {
    const n = $('#hostNote');
    if (!desktop && !android) n.innerHTML = `${T('W przeglądarce można tylko pokazać ekran (bez sterowania). Pełna pomoc działa w programie na Windows i Androida.')} <button class="btn sm" id="webShare">${IC.screen} ${T('Pokaż mój ekran')}</button>`;
    else if (desktop && maxLevel < 3) n.textContent = T('Na tym systemie druga osoba może tylko oglądać ekran.');
    else n.textContent = isTv ? T('Na telewizorze sterowanie obejmuje dotknięcia, Wstecz i Ekran główny.') : '';
    const ws = $('#webShare'); if (ws) ws.onclick = async () => {
      try { backend._webStream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false }); } catch (e) { return; }
      backend._webStream.getVideoTracks()[0].onended = () => { backend.stop(); ws.hidden = false; };
      if (!backend.h) { backend.start(); setNet('off'); } ws.hidden = true;
    };
  }
  $('#allow').addEventListener('change', (e) => {
    cfg.allow = e.target.checked; saveCfg();
    if (cfg.allow) { if (backend && backend.h) setNet('on'); else startHost(); } else if (backend) { if (desktop && filesWanted()) { backend.disconnectAll(); setNet('stop'); } else backend.stop(); }
  });
  hostNote();
  if (android) { renderAndPerm(); document.addEventListener('visibilitychange', () => { if (!document.hidden) renderAndPerm(); }); }
  if (desktop || android) { if (cfg.allow) startHost(); else { startHost(); backend.stop(); } }
  else { $('#allowRow').hidden = true; backend = new JsBackend(); backend.on('net', setNet); backend.on('change', renderSessions); backend.on('chat', (sid, s) => gotChat(sid, s, false)); setNet('stop'); }

  /* ====================== kod QR ======================
     Kod zawiera link do wersji w przeglądarce z ID i hasłem w części po „#” (nie trafia ona na żaden serwer).
     Zeskanowany aparatem telefonu otwiera stronę albo aplikację i od razu łączy. */
  const WEB_URL = 'https://jkusa87-art.github.io/Remote-by-Paker/';
  const linkFor = () => WEB_URL + '#id=' + cfg.id + '&pw=' + encodeURIComponent(otp);
  function parseLink(text) {
    const f = /(?:[#?&]id=|^\s*)(\d{3} ?\d{3} ?\d{3})(?:&f=|\s*-\s*)([a-z2-9]{10})\b/i.exec(String(text || '')); if (f) return { id: f[1].replace(/ /g, ''), f: f[2].toLowerCase(), pw: '' };
    const m = /[#?&]id=(\d{9})(?:&pw=([^&\s]+))?/.exec(String(text || ''));
    return m ? { id: m[1], pw: m[2] ? decodeURIComponent(m[2]) : '' } : null;
  }
  function qrCanvas(text, px) {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), m = 4, k = Math.floor(px / (n + 2 * m)), c = document.createElement('canvas');
    c.width = c.height = k * (n + 2 * m); const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (q.isDark(r, col)) g.fillRect((col + m) * k, (r + m) * k, k, k);
    c.className = 'qrc'; return c;
  }
  $('#showQr').onclick = () => {
    let url = linkFor();
    modal(`<h3>${T('Kod QR do połączenia')}</h3><p class="muted">${T('Osoba pomagająca skanuje ten kod aparatem telefonu albo przyciskiem „Zeskanuj kod QR” w programie. Kod zawiera ID i hasło jednorazowe – pokazuj go tylko osobie, której ufasz.')}</p>
      <div class="qrbox" id="qrBox"></div><p class="center big" id="qrId"></p>
      <div class="row end"><button class="btn" id="qrCopy">${IC.copy} ${T('Kopiuj link')}</button><button class="btn pri" data-close="">${T('Zamknij')}</button></div>`, (d) => {
      const draw = () => { url = linkFor(); const b = $('#qrBox', d); if (!b) return; b.innerHTML = ''; b.appendChild(qrCanvas(url, 300)); $('#qrId', d).textContent = R.fmtId(cfg.id) + '  ·  ' + otp; };
      draw(); qrRedraw = draw;
      $('#qrCopy', d).onclick = () => copy(url);
    }).then(() => { qrRedraw = null; });
  };
  function scanQr() {
    let stream = null, stop = false;
    const end = () => { stop = true; if (stream) stream.getTracks().forEach((t) => t.stop()); };
    modal(`<h3>${T('Zeskanuj kod QR')}</h3><p class="muted">${T('Skieruj kamerę na kod QR wyświetlony na drugim urządzeniu.')}</p>
      <div class="scanbox"><video id="scV" playsinline muted></video><div class="scline"></div></div><p class="bad" id="scErr" hidden></p>
      <div class="row"><button class="btn" id="scFile">${T('Ze zdjęcia…')}</button><span class="sp"></span><button class="btn" data-close="">${T('Anuluj')}</button></div>`, async (d, close) => {
      const found = (txt) => { const l = parseLink(txt); if (!l) return false; end(); close(null); useLink(l); return true; };
      const decode = (img, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h); const r = jsQR(g.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' }); return r && r.data; };
      $('#scFile', d).onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { const f = i.files[0]; if (!f) return; const im = new Image(); im.onload = () => { const sc = Math.min(1, 1200 / Math.max(im.width, im.height)); const t = decode(im, Math.round(im.width * sc), Math.round(im.height * sc)); if (!t || !found(t)) { $('#scErr', d).hidden = false; $('#scErr', d).textContent = T('Nie znaleziono kodu połączenia.'); } URL.revokeObjectURL(im.src); }; im.src = URL.createObjectURL(f); }; i.click(); };
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
        const v = $('#scV', d); v.srcObject = stream; await v.play();
        const tick = () => {
          if (stop || !v.videoWidth) { if (!stop) requestAnimationFrame(tick); return; }
          const sc = Math.min(1, 640 / v.videoWidth), t = decode(v, Math.round(v.videoWidth * sc), Math.round(v.videoHeight * sc));
          if (t && found(t)) return;
          setTimeout(() => requestAnimationFrame(tick), 120);
        };
        tick();
      } catch (e) { $('#scErr', d).hidden = false; $('#scErr', d).textContent = T('Nie udało się włączyć kamery. Możesz wczytać zdjęcie kodu.'); }
    }).then(end);
  }
  $('#scanQr').onclick = scanQr;
  function useLink(l) {
    if (l.f) { pairJoin(l); return; } /* kod do wysyłania plików */
    $('#cId').value = R.fmtId(l.id); setPw(l.pw || '');
    if (l.id === cfg.id) { toast(T('To jest ID tego urządzenia.')); return; }
    if (l.pw) connectTo(l.id, l.pw, cfg.want || 2); else $('#cPw').focus();
  }
  /* link otwarty z kodu (strona: część po #, Android: link przekazany przez aplikację) */
  window.PakerOpenLink = (u) => { const l = parseLink(u); if (l) useLink(l); };
  setTimeout(() => { const l = parseLink(location.hash); if (l) { history.replaceState(null, '', location.pathname); useLink(l); } }, 0);
  $('#cId').addEventListener('paste', (e) => { const l = parseLink((e.clipboardData || window.clipboardData).getData('text')); if (l) { e.preventDefault(); useLink(l); } });

  /* ====================== połącz z innym ====================== */
  const setWant = (l) => { cfg.want = l; saveCfg(); $$('#wantSeg button').forEach((b) => { const on = Number(b.dataset.l) === l; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); $('#wantDesc').textContent = LVL_DESC[l]; };
  $$('#wantSeg button').forEach((b) => b.addEventListener('click', () => setWant(Number(b.dataset.l))));
  setWant(cfg.want || 2);
  $('#cId').addEventListener('input', (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 9); e.target.value = R.fmtId(v); });

  const canPin = () => !!(android && window.PakerAndroid.canPin && window.PakerAndroid.canPin());
  const Book = window.PakerContacts;
  const bookClosed = new Set();
  const groupName = (type) => ({computer:T('Komputery'),enigma2:T('Dekodery Enigma2'),phone:T('Telefony i tablety'),tv:T('Telewizory'),homeassistant:'Home Assistant',other:T('Inne urządzenia')})[type];
  function renderContacts() {
    const box = $('#book'), query = $('#bookSearch').value, all = Book.search(store.get('recent', []),query);
    box.innerHTML = Book.TYPES.map(type => {
      const group = all.filter(r => Book.typeOf(r) === type); if (!group.length) return '';
      return `<details class="contact-group" data-group="${type}"${query || !bookClosed.has(type) ? ' open' : ''}><summary>${esc(groupName(type))} <small class="muted">(${group.length})</small></summary><ul class="list">${group.map(r => {const i=all.indexOf(r); return `<li><button class="rc" type="button" data-book-connect="${i}"><b>${r.fav?'★ ':''}${esc(r.owner || r.alias || r.name || R.fmtId(r.id))}</b><small>${esc([r.owner && (r.alias || r.name), R.fmtId(r.id),r.os && (OS_NAME[r.os]||r.os)].filter(Boolean).join(' · '))}${r.enc?' · 🔒':''}</small></button><button type="button" class="ibtn sm" data-book-fav="${i}" title="${T('Przypnij na górze')}">${r.fav?'★':'☆'}</button><button type="button" class="ibtn sm" data-book-edit="${i}" title="${T('Edytuj kontakt')}">✎</button><button type="button" class="ibtn sm" data-book-delete="${i}" title="${T('Usuń z listy')}">${IC.x}</button></li>`;}).join('')}</ul></details>`;
    }).join('') || `<p class="muted">${T('Brak zapisanych połączeń')}</p>`;
    $$('[data-group]',box).forEach(d => d.ontoggle=()=>{if(query)return; if(d.open)bookClosed.delete(d.dataset.group);else bookClosed.add(d.dataset.group);});
    $$('[data-book-connect]',box).forEach(b=>b.onclick=()=>openRecent(all[Number(b.dataset.bookConnect)]));
    $$('[data-book-edit]',box).forEach(b=>b.onclick=()=>editContact(all[Number(b.dataset.bookEdit)]));
    $$('[data-book-fav]',box).forEach(b=>b.onclick=()=>{const id=all[Number(b.dataset.bookFav)].id; store.set('recent',store.get('recent',[]).map(r=>r.id===id?{...r,fav:!r.fav,saved:true}:r));renderRecent();});
    $$('[data-book-delete]',box).forEach(b=>b.onclick=async()=>{const r=all[Number(b.dataset.bookDelete)];if(await modal(`<h3>${T('Usuń z listy')}?</h3><p>${esc(r.owner || r.alias || R.fmtId(r.id))}</p><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn pri" data-close="yes">${T('Usuń')}</button></div>`)){store.set('recent',store.get('recent',[]).filter(x=>x.id!==r.id));renderRecent();}});
  }
  async function editContact(r) {
    const existing = !!r, x = r || {};
    const form = await modal(`<h3>${existing?T('Edytuj kontakt'):T('Dodaj kontakt')}</h3><form id="contactForm" autocomplete="off"><label class="fl">${T('ID drugiego urządzenia')}<input id="bookId" value="${esc(x.id?R.fmtId(x.id):'')}" inputmode="numeric" maxlength="11" required ${existing?'readonly':''}></label><label class="fl">${T('Użytkownik')}<input id="bookOwner" maxlength="60" value="${esc(x.owner||'')}"></label><label class="fl">${T('Nazwa urządzenia')}<input id="bookAlias" maxlength="60" value="${esc(x.alias||x.name||'')}"></label><label class="fl">${T('Rodzaj urządzenia')}<select id="bookType">${Book.TYPES.map(t=>`<option value="${t}"${t===Book.typeOf(x)?' selected':''}>${esc(groupName(t))}</option>`).join('')}</select></label><label class="fl">${T('Uwagi')}<textarea id="bookNotes" maxlength="200" rows="2">${esc(x.notes||'')}</textarea></label>${canSave?`<label class="fl">${T('Hasło')}<input id="bookPassword" type="password" data-eye="masked" autocomplete="new-password" autocapitalize="none" spellcheck="false" maxlength="128" placeholder="${x.enc?'••••••••':''}"></label>${x.enc?`<label class="chk"><input id="bookForget" type="checkbox">${T('Usuń zapisane hasło')}</label>`:''}<small class="muted">${T('Zapamiętaj hasło na tym urządzeniu')}</small>`:''}<div class="row end"><button type="button" class="btn" data-close="">${T('Anuluj')}</button><button type="submit" class="btn pri">${T('Zapisz')}</button></div></form>`,(d,close)=>{
      $('#contactForm',d).onsubmit=e=>{e.preventDefault(); const id=Book.idOf($('#bookId',d).value); if(!Book.validId(id)){ $('#bookId',d).setCustomValidity(T('Nieprawidłowy identyfikator'));$('#bookId',d).reportValidity();return;} close({id,owner:$('#bookOwner',d).value,alias:$('#bookAlias',d).value,type:$('#bookType',d).value,notes:$('#bookNotes',d).value,pw:$('#bookPassword',d)?.value||'',forget:!!$('#bookForget',d)?.checked});};
      $('#bookId',d).oninput=e=>e.target.setCustomValidity('');
    });
    if(!form)return;
    let encrypted;
    try { if(form.pw){ if(!canSave)throw Error('storage'); encrypted=await acctSecret('enc',form.pw); if(!encrypted)throw Error('storage'); }else if(form.forget)encrypted=null; } catch { info(T('Hasło'),T('Nie udało się bezpiecznie zapisać hasła'));return; }
    finally{delete form.pw;}
    try { store.set('recent',Book.upsert(store.get('recent',[]),form,encrypted,existing?x.id:undefined));renderRecent(); } catch { info(T('Dodaj kontakt'),T('Nieprawidłowy identyfikator lub urządzenie jest już zapisane')); }
  }
  $('#bookAdd').onclick=()=>editContact(null);
  $('#bookSearch').oninput=renderContacts;
  let recentOpen = false;
  function renderRecent() {
    const list = store.get('recent', []).filter(r=>!!r.t).slice().sort((x, y) => (y.fav ? 1 : 0) - (x.fav ? 1 : 0)); const ul = $('#recent');
    const shown = recentOpen ? list : list.slice(0, 3);
    ul.innerHTML = shown.length ? shown.map((r, i) => `<li><button class="rc" data-i="${i}"><b>${r.fav ? '★ ' : ''}${esc(r.alias || r.name || R.fmtId(r.id))}</b><small>${esc(R.fmtId(r.id))}${r.os ? ' · ' + esc(OS_NAME[r.os] || r.os) : ''}</small></button><button class="ibtn sm" data-fav="${i}" title="${T('Przypnij na górze')}">${r.fav ? '★' : '☆'}</button>${r.os === 'homeassistant' && canPin() ? `<button class="ibtn sm" data-pin="${i}" title="${T('Dodaj ikonę na ekran telefonu')}">${IC.home}</button>` : ''}<button class="ibtn sm" data-ren="${i}" title="${T('Zmień nazwę')}">✎</button><button class="ibtn sm" data-del="${i}" title="${T('Usuń z listy')}">${IC.x}</button></li>`).join('') : `<li class="empty muted">${T('Tu pojawią się urządzenia, z którymi się łączysz.')}</li>`;
    const more = $('#recentMore'); more.hidden = list.length <= 3; more.textContent = recentOpen ? T('Pokaż mniej') : T('Pokaż więcej');
    $$('[data-i]', ul).forEach((b) => b.onclick = () => { openRecent(shown[Number(b.dataset.i)]); });
    const save = () => store.set('recent', store.get('recent', []).map((x) => { const y = list.find((q) => q.id === x.id); return y || x; }));
    $$('[data-fav]', ul).forEach((b) => b.onclick = () => { const r = shown[Number(b.dataset.fav)]; r.fav = !r.fav; save(); renderRecent(); });
    $$('[data-pin]', ul).forEach((b) => b.onclick = () => { const r = shown[Number(b.dataset.pin)]; window.PakerAndroid.homePin(r.id, r.alias || r.name || 'Home Assistant'); });
    $$('[data-ren]', ul).forEach(b=>b.onclick=()=>editContact(shown[Number(b.dataset.ren)]));
    $$('[data-del]', ul).forEach(b=>b.onclick=()=>{const r=shown[Number(b.dataset.del)];store.set('recent',store.get('recent',[]).flatMap(x=>x.id!==r.id?[x]:Book.isContact(x)?[{...x,t:0}]:[]));renderRecent();});
    renderContacts();
  }
  $('#recentMore').onclick = () => { recentOpen = !recentOpen; renderRecent(); };
  renderRecent();
  /* ====================== moje komputery: stały dostęp przez konto Google ====================== */
  const AC = window.PakerAccount;
  const acctSecret = (op, v) => (desktop ? window.paker.secret(op, v) : Promise.resolve(window.PakerAndroid.secret(op, v)));
  const acctCan = !!((desktop && window.paker.gfetch && window.paker.canSave()) || (android && window.PakerAndroid.http));
  const openWeb = (u) => { if (desktop) window.paker.openUrl(u); else window.PakerAndroid.openUrl(u); };
  const httpWait = {};
  window.onPakerHttp = (id, status, text) => { const f = httpWait[id]; delete httpWait[id]; if (f) f({ status, text }); };
  const acctHttp = (method, url, headers, body) => (desktop ? window.paker.gfetch(method, url, headers, body)
    : new Promise((res) => { const id = R.hex(crypto.getRandomValues(new Uint8Array(12))); httpWait[id] = res; window.PakerAndroid.http(id, method, url, JSON.stringify(headers || {}), body == null ? '' : body); }));
  const acctErr = (e) => ({ net: T('Nie udało się połączyć z Google. Spróbuj ponownie.'), denied: T('Logowanie odrzucone.'), expired: T('Kod wygasł. Spróbuj ponownie.'), scope: T('Bez zgody na folder programu na Dysku Google lista komputerów nie zadziała.'), other: T('To inne konto Google niż dotychczas. Najpierw się wyloguj.'), badcode: T('Na zaufanym urządzeniu wpisano inny kod. Spróbuj ponownie.') }[e && e.message] || T('Nie udało się połączyć z Google. Spróbuj ponownie.'));
  /* zdalna osoba nie może włączyć stałego dostępu za plecami właściciela */
  function acctBlocked(title) {
    if (!backend || !backend.sessions().length) return false;
    info(title || T('Moje komputery'), T('Ktoś jest teraz połączony z tym urządzeniem. Dla bezpieczeństwa najpierw zakończ połączenie.')); return true;
  }
  function acctApply() {
    if (A && !A.member && (cfg.acctOn || cfg.acctCode)) { cfg.acctOn = false; cfg.acctCode = false; store.set('acctTotp', ''); saveCfg(); }
    const acct = !!(A && A.member && cfg.acctOn);
    if (desktop) window.paker.always({ on: acct || (filesWanted() && !!cfg.filesBg), awake: acct && cfg.awake, open: T('Otwórz program'), quit: acct ? T('Zakończ (wyłącza stały dostęp)') : T('Zakończ') });
    if (filesInit.ready) { hostApply(); renderFilesBtn(); }
    if (backend && backend.passwords) backend.passwords();
  }
  /* połączenie z własnego urządzenia: bez pytania, ewentualnie z kodem z aplikacji */
  async function acctDecide(req) {
    if (!cfg.acctOn || !A || !A.member) return 0;
    if (cfg.acctCode) {
      const sec = await acctSecret('dec', store.get('acctTotp', '')); let ok = false;
      for (let i = 0; sec && !ok && i < 3; i++) {
        const v = await req.session.askCode(i > 0); if (req.session.closedFlag) return 0;
        const step = await AC.totpCheck(sec, v, store.get('acctStep', 0));
        if (step) { store.set('acctStep', step); ok = true; } else req.session.host.fails.push(Date.now());
      }
      if (!ok) return 0;
    }
    const log = store.get('acctLog', []); log.unshift({ n: req.name, o: req.os, t: Date.now() }); store.set('acctLog', log.slice(0, 50));
    return Math.min(cfg.acctLevel, maxLevel);
  }
  function renderMine() {
    const box = $('#mine'); if (!acctCan || !A) { box.hidden = true; return; } box.hidden = false;
    if (!A.member) { box.innerHTML = `<button class="btn wide" id="mineIn" type="button">${IC.screen} ${T('Moje komputery – zaloguj się przez Google')}</button>`; $('#mineIn').onclick = acctStart; return; }
    const list = A.devices.filter((d) => !d.me && d.host), all = renderMine.all, shown = all ? list : list.slice(0, 3);
    box.innerHTML = `<h3>${T('Moje komputery')}</h3>${A.requests.length ? `<button class="btn wide pri" id="mineReq" type="button">${IC.shield} ${T('Nowe urządzenie prosi o dostęp')}</button>` : ''}<ul class="list">${shown.map((d, i) => `<li><span class="dot${A.alive(d) ? ' on' : ''}"></span><button class="rc" type="button" data-m="${i}"><b>${esc(d.name || R.fmtId(d.id))}</b><small>${esc(OS_NAME[d.os] || d.os)} · ${A.alive(d) ? T('włączony') : T('ostatnio: {t}', { t: new Date(d.seen).toLocaleString(LANG, { dateStyle: 'short', timeStyle: 'short' }) })}</small></button></li>`).join('') || `<li class="empty muted">${T('Zaloguj się na to samo konto na drugim komputerze i włącz tam stały dostęp.')}</li>`}</ul>
      ${list.length > 3 ? `<button class="more" id="mineMore" type="button">${all ? T('Pokaż mniej') : T('Pokaż więcej')}</button>` : ''}<button class="btn wide" id="mineSet" type="button">${IC.screen} ${T('Konto i stały dostęp')}${A.needLogin ? ' ⚠' : ''}</button>`;
    $$('[data-m]', box).forEach((b) => { b.onclick = () => { const d = shown[Number(b.dataset.m)]; connectTo(d.id, A.hostPassword(d.id), 3); }; });
    if ($('#mineMore')) $('#mineMore').onclick = () => { renderMine.all = !all; renderMine(); };
    if ($('#mineReq')) $('#mineReq').onclick = acctApprove;
    $('#mineSet').onclick = acctWindow;
  }
  const showCode = (title, text, code) => modal(`<h3>${title}</h3><p>${text}</p><div class="codebig">${esc(AC.fmtCode(code))}</div><div class="row end"><button class="btn" id="cdCp">${IC.copy} ${T('Kopiuj')}</button><button class="btn pri" data-close="1">${T('Zapisałem(-am) kod')}</button></div>`, (d) => { $('#cdCp', d).onclick = () => copy(AC.fmtCode(code)); });
  const showRecovery = (code) => showCode(T('Kod awaryjny'), T('Zapisz lub wydrukuj ten kod i schowaj go w domu. Tylko nim odzyskasz dostęp, gdy stracisz wszystkie zaufane urządzenia. Nikomu go nie podawaj.'), code);
  async function acctLogin() {
    let fail = null;
    const r = await modal(`<h3>${T('Moje komputery – zaloguj się przez Google')}</h3><p>${T('Ten kod wpisz lub potwierdź na stronie Google:')}</p><div class="codebig" id="gCode">…</div>
      <div class="warn">${T('Loguj się tylko na własne konto. Jeśli ktoś podaje Ci swoje konto Google albo prosi o kod z tego okna – to oszustwo.')}</div>
      <div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn pri" id="gOpen" disabled>${T('Otwórz stronę Google')}</button></div>`, (d, close) => {
      A.signIn((x) => { if (!$('#gCode', d)) return; $('#gCode', d).textContent = x.code; const b = $('#gOpen', d); b.disabled = false; b.onclick = () => openWeb(isTv ? 'https://www.google.com/device' : x.url); }).then(() => close('ok'), (e) => { if (e.message !== 'cancel') { fail = e; close(null); } });
    });
    if (r !== 'ok') { A.cancel(); if (fail) await info(T('Moje komputery'), acctErr(fail)); return false; }
    return true;
  }
  async function acctStart() {
    if (acctBlocked()) return;
    if (!A.signed || A.needLogin) { if (!await acctLogin()) return; }
    try {
      if (!A.member) {
        if (!await A.hasNetwork()) await showRecovery(await A.create());
        else if (!await acctJoin()) { renderMine(); return; }
      }
    } catch (e) { await info(T('Moje komputery'), acctErr(e)); return; }
    acctApply(); renderMine();
    if (desktop && maxLevel >= 2 && !cfg.acctOn) await acctWindow();
  }
  async function acctJoin() {
    const code = await A.ask(); let t = 0, fail = null, stop = false;
    const v = await modal(`<h3>${T('Potwierdź na zaufanym urządzeniu')}</h3><p>${T('Otwórz program Pomoc i Dostęp Zdalny na urządzeniu, które już należy do Twojej sieci, i wpisz tam ten kod:')}</p><div class="codebig">${AC.fmtCode(code)}</div><p class="muted">${T('Czekam na potwierdzenie…')}</p>
      <div class="row end"><button class="btn" id="jRec">${T('Mam kod awaryjny')}</button><button class="btn" data-close="">${T('Anuluj')}</button></div>`, (d, close) => {
      const poll = async () => { if (stop) return; try { if (await A.pollJoin()) { close('ok'); return; } } catch (e) { if (['expired', 'badcode', 'login'].includes(e.message)) { fail = e; close(null); return; } } if (!stop) t = setTimeout(poll, 5000); };
      t = setTimeout(poll, 5000); $('#jRec', d).onclick = () => close('rec');
    });
    stop = true; clearTimeout(t);
    if (v === 'ok') return true;
    if (fail) { await info(T('Moje komputery'), acctErr(fail)); return false; }
    if (v !== 'rec') { await A.cancelJoin(); return A.member; }
    return acctRecover();
  }
  async function acctRecover() {
    let done = false;
    const v = await modal(`<h3>${T('Kod awaryjny')}</h3><p>${T('Wpisz 24 znaki zapisane przy pierwszym uruchomieniu.')}</p><input id="rcIn" class="codein" maxlength="40" autofocus autocomplete="off" spellcheck="false"><p class="bad" id="rcBad" hidden>${T('Nieprawidłowy kod.')}</p>
      <div class="row"><button class="btn danger" data-close="reset">${T('Nie mam kodu – zacznij od nowa')}</button><span class="sp"></span><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn pri" id="rcOk">OK</button></div>`, (d, close) => {
      $('#rcOk', d).onclick = async () => { $('#rcOk', d).disabled = true; try { done = await A.recover($('#rcIn', d).value); } catch (e) { done = false; } if (done) close('ok'); else if ($('#rcBad', d)) { $('#rcBad', d).hidden = false; $('#rcOk', d).disabled = false; } };
    });
    if (done) return true;
    if (v === 'reset') {
      const y = await modal(`<h3>${T('Nie mam kodu – zacznij od nowa')}</h3><div class="warn">${T('Wszystkie dotychczasowe urządzenia stracą stały dostęp. Na każdym komputerze trzeba będzie zalogować się ponownie, na miejscu.')}</div><div class="row end"><button class="btn pri" data-close="">${T('Anuluj')}</button><button class="btn danger" data-close="y">${T('Zacznij od nowa')}</button></div>`);
      if (y === 'y') { await showRecovery(await A.create(true)); return true; }
    }
    await A.cancelJoin(); return false;
  }
  async function acctApprove() {
    const q = A.requests[0]; if (!q || acctBlocked()) return;
    const v = await modal(`<h3>${IC.shield} ${T('Nowe urządzenie prosi o dostęp')}</h3><p><b>${esc(q.name || T('(bez nazwy)'))}</b> · ${esc(OS_NAME[q.os] || q.os)}</p><p>${T('Wpisz kod widoczny na ekranie nowego urządzenia. Musisz mieć je przed sobą.')}</p>
      <div class="warn">${T('Jeśli kod podał Ci ktoś przez telefon lub wiadomość – odrzuć. Ta osoba dostałaby stały dostęp do wszystkich Twoich komputerów.')}</div>
      <input id="apIn" class="codein" maxlength="20" autofocus autocomplete="off" spellcheck="false"><p class="bad" id="apBad" hidden>${T('Nieprawidłowy kod.')}</p>
      <div class="row end"><button class="btn danger" data-close="no">${T('Odrzuć')}</button><button class="btn pri" id="apOk">${T('Dodaj urządzenie')}</button></div>`, (d, close) => {
      $('#apIn', d).oninput = () => { $('#apBad', d).hidden = true; };
      $('#apOk', d).onclick = async () => { const b = $('#apOk', d); b.disabled = true; let ok = false; try { ok = await A.approve(q.rid, $('#apIn', d).value); } catch (e) { close('gone'); return; } if (ok) close('ok'); else { $('#apBad', d).hidden = false; b.disabled = false; } };
    });
    if (v === 'no') await A.reject(q.rid).catch(() => {});
    if (v === 'ok') toast(T('Gotowe.'));
    if (v === 'gone') info(T('Moje komputery'), acctErr({ message: 'expired' }));
  }
  async function acctWindow() {
    if (A.needLogin) { if (acctBlocked() || !await acctLogin()) return; A.sync().catch(() => {}); }
    const host = desktop && maxLevel >= 2, log = store.get('acctLog', []), fmt = (t) => new Date(t).toLocaleString(LANG, { dateStyle: 'short', timeStyle: 'short' });
    const v = await modal(`<h3>${T('Konto i stały dostęp')}</h3><p class="muted">${esc(A.email)}</p>
      ${host ? `<label class="chk"><input type="checkbox" id="aOn"${cfg.acctOn ? ' checked' : ''}> <span><b>${T('Stały dostęp do tego komputera z moich urządzeń, bez potwierdzania')}</b></span></label>
      <div id="aMore"><label class="fl">${T('Poziom dostępu')}<select id="aLv">${[1, 2, 3].filter((l) => l <= maxLevel).map((l) => `<option value="${l}"${l === cfg.acctLevel ? ' selected' : ''}>${LVL[l]}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" id="aWake"${cfg.awake ? ' checked' : ''}> <span>${T('Nie pozwalaj temu komputerowi zasnąć')}</span></label>
      <label class="chk"><input type="checkbox" id="aCode"${cfg.acctCode ? ' checked' : ''}> <span>${T('Przy każdym połączeniu pytaj o kod z aplikacji (np. Google Authenticator)')}</span></label>
      <small class="muted">${T('Program uruchamia się razem z systemem, a po zamknięciu okna działa dalej obok zegara. Po restarcie komputer jest dostępny dopiero po zalogowaniu do Windows.')}</small></div>` : `<p class="muted">${desktop ? T('Na tym systemie druga osoba może tylko oglądać ekran.') : T('Z tego urządzenia połączysz się ze swoimi komputerami. Ono samo nadal pyta o zgodę przy każdym połączeniu.')}</p>`}
      <h3>${T('Zaufane urządzenia')}</h3><ul class="list">${A.devices.map((d, i) => `<li><span class="dot${A.alive(d) ? ' on' : ''}"></span><span class="rc"><b>${esc(d.name)}${d.me ? ' (' + T('to urządzenie') + ')' : ''}</b></span>${d.me ? '' : `<button class="btn sm danger" data-x="${i}">${T('Usuń')}</button>`}</li>`).join('')}</ul>
      ${log.length ? `<details><summary>${T('Ostatnie wejścia na ten komputer')}</summary>${log.slice(0, 10).map((x) => `<div class="prow"><span>${esc(x.n || T('(bez nazwy)'))}</span><small class="muted">${esc(fmt(x.t))}</small></div>`).join('')}</details>` : ''}
      <div class="row"><button class="btn sm danger" data-close="out">${T('Wyloguj')}</button><button class="btn sm" data-close="rec">${T('Nowy kod awaryjny')}</button><span class="sp"></span><button class="btn" data-close="">${T('Zamknij')}</button>${host ? `<button class="btn pri" id="aOk">${T('Zapisz')}</button>` : ''}</div>`, (d, close) => {
      $$('[data-x]', d).forEach((b) => { b.onclick = () => close('x' + b.dataset.x); });
      if (!host) return;
      const on = $('#aOn', d), more = () => { $('#aMore', d).hidden = !on.checked; }; on.onchange = more; more();
      $('#aOk', d).onclick = () => { acctWindow.set = { on: on.checked, lv: Number($('#aLv', d).value), wake: $('#aWake', d).checked, code: on.checked && $('#aCode', d).checked }; close('save'); };
    });
    if (!v || acctBlocked()) return;
    try {
      if (v === 'save') { const s = acctWindow.set; if (s.code && !cfg.acctCode && !await acctTotp()) s.code = false; Object.assign(cfg, { acctOn: s.on, acctLevel: s.lv, awake: s.wake, acctCode: s.code }); if (s.on) { cfg.allow = true; $('#allow').checked = true; if (backend && !backend.h) startHost(); if (window.paker.platform() === 'win32') window.paker.loginItem(true); } if (!s.code) store.set('acctTotp', ''); saveCfg(); acctApply(); await A.sync(); toast(T('Zapisano')); return; }
      if (v === 'out') { await A.signOut(); acctApply(); renderMine(); return; }
      if (v === 'rec') { await showRecovery(await A.newRecovery()); return; }
      const dv = A.devices[Number(v.slice(1))];
      const y = await modal(`<h3>${T('Usunąć urządzenie {n}?', { n: esc(dv.name) })}</h3><p>${T('Straci dostęp do wszystkich Twoich komputerów. Pozostałe dostaną nowy klucz same, gdy tylko będą włączone, a Ty dostaniesz nowy kod awaryjny.')}</p><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn danger" data-close="y">${T('Usuń')}</button></div>`);
      if (y === 'y') { const code = await A.remove(dv.tag); acctApply(); await showRecovery(code); }
    } catch (e) { info(T('Moje komputery'), acctErr(e)); }
  }
  async function acctTotp() {
    const sec = AC.newTotp(); let ok = false;
    await modal(`<h3>${T('Kod z aplikacji')}</h3><p>${T('Zeskanuj ten kod aplikacją uwierzytelniającą w telefonie, a potem przepisz 6 cyfr.')}</p><div class="qrsm" id="tQr"></div><p class="center muted mono">${sec.replace(/(.{4})/g, '$1 ')}</p>
      <input id="tIn" class="codein" inputmode="numeric" maxlength="7" autofocus autocomplete="off"><p class="bad" id="tBad" hidden>${T('Nieprawidłowy kod.')}</p><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn pri" id="tOk">OK</button></div>`, (d, close) => {
      $('#tQr', d).appendChild(qrCanvas(AC.totpUri(sec, cfg.name || 'PC'), 280));
      $('#tOk', d).onclick = async () => { const st = await AC.totpCheck(sec, $('#tIn', d).value, 0); if (st) { store.set('acctStep', st); ok = true; close('ok'); } else $('#tBad', d).hidden = false; };
    });
    if (ok) store.set('acctTotp', await acctSecret('enc', sec));
    return ok;
  }
  if (acctCan) (async () => {
    const a = new AC.Account({
      http: acctHttp,
      client: async () => { /* odczyt jako tekst, bez uruchamiania; ostatnie dobre dane zostają na wypadek przerwy strony */
        try { const t = await (await fetch('https://pakersoft.com/wideo/config.js', { cache: 'no-cache', credentials: 'omit' })).text(), g = (k) => (new RegExp('\\b' + k + ":\\s*'([\\w.-]+)'").exec(t) || [])[1]; const c = { id: g('TV_CLIENT_ID'), key: g('TV_CLIENT_SECRET') }; if (c.id && c.key) { store.set('acctApp', c); return c; } } catch (e) { /* niżej */ }
        return store.get('acctApp', null);
      },
      load: async () => { const v = store.get('acct', ''); if (!v) return null; try { return JSON.parse(await acctSecret('dec', v)); } catch (e) { return null; } },
      save: async (s) => { store.set('acct', s ? await acctSecret('enc', JSON.stringify(s)) : ''); },
      me: () => ({ id: cfg.id, name: cfg.name || 'PC', os: myOs, host: !!(desktop && cfg.acctOn) }),
    });
    await a.init(); A = a; let had = 0;
    A.onchange = () => { acctApply(); renderMine(); if (A.requests.length > had) { if (desktop && !(backend && backend.sessions().length)) window.paker.attention(); if ($('#modal').hidden && !C) acctApprove(); } had = A.requests.length; };
    acctApply(); renderMine();
    /* w tle co minutę, przy otwartym oknie co 20 s */
    let last = 0; const tick = () => { if (!A.member || A.needLogin || Date.now() - last < (document.hidden || !document.hasFocus() ? 60000 : 20000)) return; last = Date.now(); A.sync().catch(() => {}); };
    setInterval(tick, 5000); tick();
  })();
  /* zapamiętane hasło: jedno kliknięcie na liście łączy od razu */
  const canSave = !!((desktop && typeof window.paker.secret === 'function' && window.paker.canSave && window.paker.canSave()) || (android && typeof window.PakerAndroid.secret === 'function'));
  $('#saveRow').hidden = !canSave;
  async function openRecent(r) {
    $('#cId').value = R.fmtId(r.id); setPw(''); $('#cSave').checked = !!r.enc;
    let pw=''; try { if(r.enc && canSave)pw=await acctSecret('dec',r.enc); } catch { /* do not reveal or overwrite saved ciphertext */ }
    if (pw) connectTo(r.id, pw, /^(enigma2|homeassistant)$/.test(r.os) ? 3 : cfg.want || 2, true); else $('#cPw').focus();
  }
  async function keepPassword(id, pw, keep) {
    // A runtime without secure storage must never remove previously sealed credentials.
    if(!canSave)return;
    let enc=''; if(keep && canSave){try{enc=await acctSecret('enc',pw);}catch{return;}if(!enc)return;}
    const list = store.get('recent', []), r = list.find((x) => x.id === id); if (!r) return;
    if (enc) r.enc = enc; else delete r.enc;
    store.set('recent', list); renderRecent();
  }
  function remember(id, name, os) {
    store.set('recent',Book.remember(store.get('recent',[]),id,name,os));renderRecent();
  }


  /* ====================== wysyłanie plików między własnymi urządzeniami ====================== */
  const FL = window.PakerFiles, AF = window.PakerFilesAndroid, PF = desktop && window.paker.files;
  const filesCan = !!((PF && window.paker.canSave()) || (AF && window.PakerAndroid.secret));
  let pairs = [], FM = null, pairing = null; /* pairs: [{ id, name, os, key }] */
  const ownKey = (id) => R.hmac(A.hostPassword(id), R.utf8('files'));
  const ownPeers = () => (A && A.member ? A.devices.filter((d) => !d.me && !pairs.some((p) => p.id === d.id)).map((d) => ({ id: d.id, name: d.name, os: d.os, own: true })) : []);
  const filePeers = () => pairs.concat(ownPeers());
  const filesWanted = () => !!(PF && filesCan && (pairs.length || (A && A.member)));
  function filePws() { const a = pairs.map((p) => ({ pw: p.key, files: p.id })); if (A && A.member) a.push({ pw: ownKey(cfg.id), files: 'own' }); if (pairing) a.push({ pw: pairing.token, pair: true }); return a; }
  async function savePairs() { store.set('pairs', await acctSecret('enc', JSON.stringify(pairs))); acctApply(); hostApply(); renderFilesBtn(); }
  const fileErr = { disk: T('Brak miejsca albo prawa zapisu na drugim urządzeniu.'), changed: T('Plik zmienił się albo zniknął.'), cancel: T('Anulowano na drugim urządzeniu.'), net: T('Połączenie zostało przerwane.'), error: T('Nie udało się wysłać pliku.') };
  function filesInit() {
    FM = new FL.Manager({
      peers: filePeers, keep: () => android && !document.hidden,
      dial: (p) => { const c = new R.Controller({ signal: signalUrl(), ice: iceServers(), target: p.id, password: p.own ? ownKey(p.id) : p.key, files: true, pid: cfg.id, want: 1, name: cfg.name, os: myOs }); c.connect(); return c; },
      sink: async (name, size) => {
        if (PF) { const id = await PF.inOpen(name, size); return { write: (u) => PF.inWrite(id, u), end: (ok) => PF.inEnd(id, ok) }; }
        const id = AF.inOpen(name, size); if (!id) throw new Error('disk');
        return { write: async (u) => { if (!AF.inWrite(id, R.b64(u))) throw new Error('disk'); }, end: async (ok) => AF.inEnd(id, !!ok) };
      },
      received: (f) => {
        const title = T('Odebrano plik od: {n}', { n: f.from }); toast(title + ' · ' + f.name, 5000);
        filesDone.unshift(f); filesDone.length = Math.min(filesDone.length, 5);
        if (PF) PF.note(title, f.name, f.path); else AF.note(title, f.name);
      },
      unpaired: async (id) => { if (!pairs.some((p) => p.id === id)) return; pairs = pairs.filter((p) => p.id !== id); FM.forget(id); await savePairs(); filesDraw(); },
      failed: (f) => { if (f.why !== 'net') toast(T('Nie udało się odebrać: {n}', { n: f.name }), 5000); },
      change: () => { if (filesInit.t) return; filesInit.t = setTimeout(() => { filesInit.t = 0; filesDraw(); }, 150); },
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { FM.wait.clear(); FM.tick(); } });
    /* przerwana kolejka z poprzedniego uruchomienia (komputer) */
    if (PF) for (const q of store.get('filesQ', [])) FM.add(q.id, [fromToken(q)]);
    filesInit.ready = true;
  }
  const filesDone = [];
  const fromToken = (t) => ({ name: t.name, size: t.size, token: t.token, drop: () => PF.drop(t.token), open: async () => { const n = await PF.size(t.token); return n < 0 ? null : FL.blocks(n, (o, l) => PF.read(t.token, o, l)); } });
  const fromShared = (s) => ({ name: s.name, size: s.size, drop: () => AF.sharedClose(s.i), open: async () => { if (!AF.sharedOpen(s.i)) return null; return FL.blocks(s.size, async (o, n) => R.unb64(AF.sharedRead(s.i, n))); } });
  async function pickFiles() {
    if (PF) return tokens(await PF.pick());
    return new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.onchange = () => res(Array.from(i.files).map(FL.fromBlob)); i.oncancel = () => res([]); i.click(); });
  }
  function tokens(list) { if (list.some((x) => x.dir)) toast(T('Folderu nie da się wysłać. Spakuj go do pliku ZIP.'), 5000); return list.filter((x) => x.token).map(fromToken); }
  /* przycisk na ekranie głównym i postęp w powiadomieniu telefonu */
  function filesBusy() {
    if (!FM) return null; const q = FM.queue.find((x) => x.state === 'send'), n = Array.from(FM.incoming.values())[0];
    const x = q ? { name: q.name, got: q.sent, size: q.size, out: true } : n || null; if (!x) return null;
    return { name: x.name, out: !!x.out, p: x.size > 0 ? Math.min(100, Math.floor(x.got / x.size * 100)) : -1 };
  }
  function renderFilesBtn() {
    const b = $('#filesBtn'); b.hidden = !filesCan; if (!filesCan) return; const s = filesBusy(), pc = s && s.p >= 0 ? ` ${s.p}%` : '';
    b.innerHTML = `${IC.file} ${s ? (s.out ? T('Wysyłanie…') : T('Odbieranie…')) + pc : T('Wyślij pliki')}`;
    if (AF) AF.busy(s ? (s.out ? T('Wysyłanie…') : T('Odbieranie…')) + ' ' + s.name : '', s ? s.p : -1);
  }
  let picked = [];
  function filesDraw() {
    renderFilesBtn(); if (PF && filesInit.ready) store.set('filesQ', FM.queue.filter((q) => q.src.token && q.state !== 'ok').map((q) => ({ id: q.id, token: q.src.token, name: q.name, size: q.size })));
    const d = $('#fBox'); if (!d) return; const peers = filePeers(), nm = (id) => (peers.find((p) => p.id === id) || {}).name || R.fmtId(id);
    const sum = picked.reduce((a, x) => a + Math.max(0, x.size), 0);
    $('#fPicked', d).innerHTML = picked.length ? `<b>${picked.length === 1 ? esc(picked[0].name) : T('Wybrane pliki: {n}', { n: picked.length })}</b> <small class="muted">${fmtSize(sum)}</small>` : `<span class="muted">${desktop ? T('Wybierz pliki albo przeciągnij je na okno programu.') : T('Wybierz pliki, a potem urządzenie.')}</span>`;
    $('#fClear', d).hidden = !picked.length;
    $('#fPeers', d).innerHTML = peers.map((p, i) => {
      const on = FM.online(p.id), w = FM.wait.get(p.id), st = on ? T('połączone') : FM.dialing.has(p.id) ? T('Łączenie…') : w && w.why === 'badpw' ? T('Usunięto parowanie. Dodaj urządzenie jeszcze raz.') : FL.COMPUTER.test(p.os) ? (w ? T('niedostępne') : T('gotowe')) : T('otwórz program na tym urządzeniu');
      return `<li><span class="dot${on ? ' on' : ''}"></span><button class="rc" type="button" data-p="${i}"><b>${esc(p.name || R.fmtId(p.id))}</b><small>${esc(OS_NAME[p.os] || p.os || '')} · ${st}</small></button><button class="btn sm${picked.length ? ' pri' : ''}" type="button" data-p="${i}">${T('Wyślij')}</button>${p.own ? '' : `<button class="ibtn sm" type="button" data-pd="${i}" title="${T('Usuń z listy')}">${IC.x}</button>`}</li>`;
    }).join('') || `<li class="empty muted">${T('Najpierw dodaj urządzenie. Robi się to raz.')}</li>`;
    const bar = (name, who, got, size, st, k) => `<div class="frow"><div class="fname"><b>${esc(name)}</b><small class="${st && st.bad ? 'bad' : 'muted'}">${esc(who)} · ${st ? st.text : size > 0 ? `${fmtSize(got)} / ${fmtSize(size)}` : fmtSize(got)}</small></div>${k}</div>${st ? '' : `<div class="fbar"><i style="width:${size > 0 ? Math.min(100, got / size * 100) : 100}%"></i></div>`}`;
    const x = (k) => `<button class="ibtn sm" type="button" data-qx="${k}" title="${T('Anuluj')}">${IC.x}</button>`;
    $('#fQueue', d).innerHTML = Array.from(FM.incoming.values()).map((n) => bar(n.name, '← ' + n.from, n.got, n.size, null, '')).join('') + FM.queue.map((q) => bar(q.name, '→ ' + nm(q.id), q.sent, q.size, q.state === 'send' ? null : q.state === 'ok' ? { text: '✔ ' + T('wysłano') } : q.state === 'err' ? { text: fileErr[q.err] || fileErr.error, bad: true } : { text: FM.online(q.id) ? T('czeka w kolejce') : T('wyśle się, gdy urządzenie będzie dostępne') },
      (q.state === 'err' ? `<button class="btn sm" type="button" data-qr="${q.k}">${T('Ponów')}</button>` : '') + (q.state === 'ok' ? '' : x(q.k)))).join('')
      + filesDone.map((f, i) => bar(f.name, '← ' + f.from, 0, 0, { text: '✔ ' + T('odebrano') + ' · ' + fmtSize(f.size) }, PF ? `<button class="btn sm" type="button" data-fs="${i}">${T('Pokaż')}</button>` : '')).join('');
    $$('[data-p]', d).forEach((b) => { b.onclick = async () => { const p = peers[Number(b.dataset.p)]; if (!picked.length) picked = await pickFiles(); if (!picked.length) return; const l = picked; picked = []; FM.clearDone(); FM.add(p.id, l); filesDraw(); }; });
    $$('[data-pd]', d).forEach((b) => { b.onclick = async () => { const p = peers[Number(b.dataset.pd)]; const y = await modal(`<h3>${T('Usunąć urządzenie {n}?', { n: esc(p.name) })}</h3><p>${T('Nie będzie można już wysyłać plików między tymi urządzeniami.')}</p><div class="row end"><button class="btn" data-close="x">${T('Anuluj')}</button><button class="btn danger" data-close="y">${T('Usuń')}</button></div>`); if (y === 'y') { pairs = pairs.filter((q) => q.id !== p.id); FM.forget(p.id, true); await savePairs(); } if (y) filesWindow(); }; });
    $$('[data-qx]', d).forEach((b) => { b.onclick = () => FM.remove(Number(b.dataset.qx)); });
    $$('[data-qr]', d).forEach((b) => { b.onclick = () => FM.retry(Number(b.dataset.qr)); });
    $$('[data-fs]', d).forEach((b) => { b.onclick = () => PF.show(filesDone[Number(b.dataset.fs)].path); });
  }
  function filesWindow(add) {
    if (!filesCan || !FM) return; if (add && add.length) picked = picked.concat(add);
    return modal(`<h3>${IC.file} ${T('Wyślij pliki')}</h3><div id="fBox">
      <div class="fpick"><div id="fPicked"></div><button class="ibtn sm" id="fClear" type="button" title="${T('Usuń z listy')}" hidden>${IC.x}</button><span class="sp"></span><button class="btn sm" id="fPick" type="button">${T('Wybierz pliki')}</button></div>
      <ul class="list" id="fPeers"></ul><button class="btn wide" id="fAdd" type="button">${IC.plug} ${T('Dodaj urządzenie')}</button><div id="fQueue"></div>
      ${PF ? `<label class="chk"><input type="checkbox" id="fBg"${cfg.filesBg ? ' checked' : ''}> <span>${T('Odbieraj pliki także po zamknięciu okna (program działa obok zegara)')}</span></label>` : ''}</div>
      <div class="row">${PF ? `<button class="btn sm" id="fDir" type="button">${T('Folder z odebranymi')}</button>` : ''}<span class="sp"></span><button class="btn" data-close="">${T('Zamknij')}</button></div>`, (d) => {
      $('#fPick', d).onclick = async () => { const l = await pickFiles(); if (l.length) { picked = picked.concat(l); filesDraw(); } };
      $('#fClear', d).onclick = () => { for (const s of picked) if (s.drop) s.drop(); picked = []; filesDraw(); };
      $('#fAdd', d).onclick = pairStart;
      if (PF) { $('#fDir', d).onclick = () => PF.dir(); $('#fBg', d).onchange = (e) => { cfg.filesBg = e.target.checked; saveCfg(); acctApply(); if (cfg.filesBg && window.paker.platform() === 'win32') window.paker.loginItem(true); }; }
      filesDraw(); FM.tick();
    });
  }
  /* ---- parowanie: komputer pokazuje kod, drugie urządzenie go skanuje albo wpisuje ---- */
  const pairLink = () => WEB_URL + '#id=' + cfg.id + '&f=' + pairing.token;
  async function pairStart() {
    if (acctBlocked(T('Dodaj urządzenie'))) return;
    if (!PF) { await pairJoinWindow(); return; }
    const old = !!pairing; pairing = { token: R.newPassword() + R.newPassword().slice(0, 4), bad: 0, until: Date.now() + 5 * 60000 }; if (!old) hostApply();
    const v = await modal(`<h3>${T('Dodaj urządzenie')}</h3><p>${T('Na telefonie otwórz program Pomoc i Dostęp Zdalny i naciśnij „Zeskanuj kod QR”. Na drugim komputerze wybierz „Wyślij pliki”, „Dodaj urządzenie” i „Mam kod z innego komputera”.')}</p>
      <div class="qrbox" id="pQr"></div><p class="center big mono" id="pCode">${esc(cfg.id + '-' + pairing.token)}</p><p class="muted center" id="pWait">${T('Czekam na drugie urządzenie…')}</p>
      <p class="muted">${T('Kod działa 5 minut i pozwala tylko na przesyłanie plików. Pokazuj go wyłącznie własnym urządzeniom.')}</p>
      <div class="row"><button class="btn" id="pHave" type="button">${T('Mam kod z innego komputera')}</button><span class="sp"></span><button class="btn" data-close="x">${T('Zamknij')}</button></div>`, (d, close) => {
      $('#pQr', d).appendChild(qrCanvas(pairLink(), 260)); $('#pHave', d).onclick = () => close('have'); pairing.close = close;
      const t = setInterval(() => { if (!$('#pQr') || !pairing) return clearInterval(t); if (Date.now() > pairing.until) { clearInterval(t); close('x'); } }, 1000);
    });
    pairing = null; hostApply();
    if (v === 'have') await pairJoinWindow(); else if (v) filesWindow(); /* null = na wierzch weszło inne okno, np. prośba o połączenie */
  }
  /* strona pokazująca kod: nadaje klucz na stałe */
  function pairAccept(s) {
    s.on('fmsg', async (m) => {
      if (m.a !== 'pair' || !pairing || !s.peerId || s.peerId === cfg.id) { s.close('local'); return; }
      const p = { id: s.peerId, name: s.peerName, os: s.peerOs, key: R.hex(crypto.getRandomValues(new Uint8Array(24))) }, done = pairing.close; pairing = null;
      s.send({ t: 'f', a: 'paired', key: p.key, name: cfg.name, os: myOs });
      await pairSave(p); toast(T('Dodano: {n}', { n: p.name }), 5000); if (done) done('ok');
    });
  }
  async function pairSave(p) {
    pairs = pairs.filter((q) => q.id !== p.id).concat(p); if (FM) { FM.forget(p.id); FM.wait.delete(p.id); }
    if (PF && cfg.filesBg === undefined) { cfg.filesBg = true; saveCfg(); if (window.paker.platform() === 'win32') window.paker.loginItem(true); }
    if (android && window.PakerAndroid.askNotifications) window.PakerAndroid.askNotifications(); /* powiadomienie o odebranym pliku */
    await savePairs();
  }
  async function pairJoinWindow() {
    let code = '';
    const v = await modal(`<h3>${T('Dodaj urządzenie')}</h3><p>${android ? T('Na komputerze otwórz program i wybierz „Wyślij pliki”, a potem „Dodaj urządzenie”. Zeskanuj kod, który się pojawi.') : T('Wpisz kod widoczny na drugim komputerze (Wyślij pliki › Dodaj urządzenie).')}</p>
      ${android && !isTv ? `<button class="btn wide pri" data-close="scan" type="button">${IC.scan} ${T('Zeskanuj kod QR')}</button>` : ''}<input id="jnIn" class="codein" maxlength="120" placeholder="123456789-abcdefgh23" autocomplete="off" autocapitalize="none" spellcheck="false"${android ? '' : ' autofocus'}><p class="bad" id="jnBad" hidden>${T('Nieprawidłowy kod.')}</p>
      <div class="row end"><button class="btn" data-close="x">${T('Anuluj')}</button><button class="btn pri" id="jnOk" type="button">OK</button></div>`, (d, close) => {
      const go = () => { const l = parseLink($('#jnIn', d).value); if (l && l.f && l.id !== cfg.id) { code = l; close('ok'); } else $('#jnBad', d).hidden = false; };
      $('#jnOk', d).onclick = go; $('#jnIn', d).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
    });
    if (v === 'scan') { scanQr(); return; }
    if (v === 'ok') await pairJoin(code); else if (v) filesWindow();
  }
  async function pairJoin(l) {
    if (!filesCan) { info(T('Wyślij pliki'), T('Wysyłanie plików działa w programie na Windows, macOS, Linuksa i Androida.')); return; }
    if (l.id === cfg.id) { toast(T('To jest ID tego urządzenia.')); return; }
    let why = 'net', got = null; const c = new R.Controller({ signal: signalUrl(), ice: iceServers(), target: l.id, password: l.f, files: true, pid: cfg.id, want: 1, name: cfg.name || T('(bez nazwy)'), os: myOs });
    await modal(`<h3>${T('Dodaj urządzenie')}</h3><p class="center">${T('Łączenie…')}</p><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button></div>`, (d, close) => {
      c.on('files', () => c.send({ t: 'f', a: 'pair' }));
      c.on('fmsg', (m) => { if (m.a === 'paired' && /^[0-9a-f]{48}$/.test(m.key)) { got = { id: l.id, key: m.key, name: String(m.name || '').slice(0, 60), os: String(m.os || '').slice(0, 20) }; c.close('local'); close('ok'); } });
      c.on('closed', (r) => { why = r; if (!got) close(null); }); c.connect();
    });
    if (!got) { const stopped = !c.closedFlag; c.close('local'); if (!stopped) await info(T('Dodaj urządzenie'), why === 'badpw' ? T('Kod jest nieprawidłowy albo wygasł. Pokaż na komputerze nowy.') : REASON[why] || REASON.error); if (picked.length) filesWindow(); return; }
    await pairSave(got); toast(T('Dodano: {n}', { n: got.name }), 5000); filesWindow();
  }
  /* host włączony dla pomocy zdalnej, dla plików albo dla obu; bez zgody na połączenia działa wyłącznie dla plików */
  function hostApply() {
    if (!PF || !backend) return;
    const need = cfg.allow || filesWanted() || !!pairing;
    if (need && !backend.h) backend.start(); else if (!need && backend.h) backend.stop();
    if (!cfg.allow) setNet('stop');
  }
  $('#filesBtn').onclick = () => filesWindow();
  window.PakerShared = () => { let l = []; try { l = JSON.parse(AF.shared()); } catch (e) { /* nic */ } if (l.length && FM) filesWindow(l.map(fromShared)); };
  if (filesCan) (async () => {
    try { const v = store.get('pairs', ''); pairs = v ? JSON.parse(await acctSecret('dec', v)) : []; } catch (e) { pairs = []; }
    if (!Array.isArray(pairs)) pairs = [];
    filesInit(); acctApply(); hostApply(); renderFilesBtn(); if (AF) window.PakerShared();
  })(); else renderFilesBtn();
  if (PF) {
    document.addEventListener('dragover', (e) => { if (!C && e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault(); });
    document.addEventListener('drop', async (e) => { if (C || !e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); const l = tokens(await PF.dropped(e.dataTransfer.files)); if (l.length) filesWindow(l); });
  }

  $('#conForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = $('#cId').value.replace(/\D/g, ''); const pw = $('#cPw').value;
    if (id.length !== 9) { toast(T('ID ma 9 cyfr.')); $('#cId').focus(); return; }
    if (id === cfg.id) { toast(T('To jest ID tego urządzenia.')); return; }
    if (!pw) { $('#cPw').focus(); return; }
    connectTo(id, pw, cfg.want || 2, $('#cSave').checked);
  });

  /* ====================== sesja sterowania ====================== */
  const REASON = {
    nosignal: T('Brak połączenia z serwerem pośredniczącym. Sprawdź internet.'),
    nopeer: T('Urządzenie o tym ID jest niedostępne. Sprawdź numer i czy program jest tam uruchomiony.'),
    badpw: T('Nieprawidłowe hasło.'),
    locked: T('Zbyt wiele nieudanych prób. Spróbuj za kilka minut.'),
    denied: T('Druga osoba odrzuciła połączenie.'),
    busy: T('Urządzenie jest zajęte innymi połączeniami.'),
    remote: T('Druga strona zakończyła połączenie.'),
    net: T('Połączenie zostało przerwane.'),
    error: T('Nie udało się nawiązać połączenia.'),
    timeout: T('Upłynął czas oczekiwania.'),
  };
  let C = null; let fit = true; let lastMove = 0; let pendingMove = null; let cur = { x: 0.5, y: 0.5 };
  const vid = $('#vid'), wrap = $('#vwrap');

  function connectTo(id, pw, want, keep) {
    if (H && H.id !== id) homeEnd();
    if (C) C.close('local');
    const c = C = new R.Controller({ signal: signalUrl(), ice: iceServers(), target: id, password: pw, want, name: cfg.name || T('(bez nazwy)'), os: myOs });
    $('#home').hidden = true; $('#view').hidden = false; document.body.classList.add('inview');
    $('#vName').textContent = R.fmtId(id); $('#vLevel').textContent = ''; $('#vmsg').textContent = T('Łączenie…'); $('#vmsg').hidden = false;
    $('#drawer').hidden = true; $('#vBadge').hidden = true; chats.view = [];
    toolbar();
    c.on('phase', (p) => { $('#vmsg').textContent = { signal: T('Łączenie…'), peer: T('Szukam urządzenia…'), auth: T('Sprawdzanie hasła…'), wait: T('Czekam, aż druga osoba zaakceptuje połączenie…') }[p] || ''; });
    c.on('accepted', (m) => {
      $('#vName').textContent = (c.peerName || R.fmtId(id)); $('#vmsg').textContent = T('Uruchamianie obrazu…');
      remember(id, c.peerName, c.peerOs); if (keep !== undefined) keepPassword(id, pw, keep); toolbar(); wrap.focus();
      if (isHa(c)) { homeStart(c, id, pw); return; }
      if (isBox(c)) { /* dekoder z wtyczką: bez obrazu, od razu lista usług */
        $('#vmsg').textContent = LAN ? T('Dekoder połączony. Jego usługi otworzysz ikoną sieci na pasku.') : T('Dekoder połączony, ale jego usługi otworzysz tylko w programie na komputer.');
        if (LAN) $('#vLan').click();
        return;
      }
      if (m.level < want) toast(T('Druga osoba przyznała mniejszy dostęp: {l}', { l: LVL[m.level] }), 5000);
    });
    c.on('need-code', async (again) => {
      let v = ''; const ok = await modal(`<h3>${IC.shield} ${T('Kod z aplikacji')}</h3><p>${T('Ten komputer wymaga 6-cyfrowego kodu z aplikacji uwierzytelniającej w telefonie.')}</p>${again ? `<p class="bad">${T('Nieprawidłowy kod.')}</p>` : ''}<input id="ncIn" class="codein" inputmode="numeric" maxlength="7" autocomplete="one-time-code" autofocus><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn pri" data-close="1">OK</button></div>`, (d) => { const i = $('#ncIn', d); i.oninput = () => { v = i.value; }; i.onkeydown = (e) => { if (e.key === 'Enter') $('.pri', d).click(); }; });
      if (C !== c) return; if (ok) c.send({ t: 'code', v }); else c.close('local');
    });
    c.on('level', (m) => { toolbar(); toast(T('Zmieniono poziom dostępu: {l}', { l: LVL[m.level] }), 4000); });
    c.on('stream', (st) => { vid.srcObject = st; vid.play().catch(() => {}); });
    vid.onplaying = () => { $('#vmsg').hidden = true; };
    c.on('msg', (m) => {
      if (m.t === 'chat') gotChat('view', String(m.s || ''), true);
      else if (m.t === 'clip') { const s = String(m.s || ''); if (desktop) window.paker.clipWrite(s); else if (android && window.PakerAndroid.copy) window.PakerAndroid.copy(s); else navigator.clipboard && navigator.clipboard.writeText(s).catch(() => {}); c.lastClip = s; toast(T('Schowek z drugiego urządzenia jest gotowy do wklejenia.')); }
      else if (m.t === 'privacy') { c.privacy = !!m.on; toolbar(); toast(m.on ? T('Ekran drugiej osoby jest zasłonięty.') : T('Ekran drugiej osoby jest odsłonięty.')); }
      else if (m.t === 'display') { $('#vDisp').value = String(m.i); }
      else if (m.t === 'paused') { c.paused = !!m.on; toolbar(); syncPad(); toast(m.on ? T('Druga osoba wstrzymała sterowanie.') : T('Sterowanie wznowione.'), 4000); }
      else if (m.t === 'programs') showPrograms(m.list || []);
      else if (m.t === 'lan') lanAnswer(c, m);
      else if (m.t === 'file-refused') toast(T('Druga strona nie przyjmuje plików przy tym poziomie dostępu.'));
      else if (m.t === 'info') {
        const k = { 'time-limit': T('Połączenie zakończone: upłynął limit czasu sesji.'), 'uninstall-started': T('Uruchomiono odinstalowanie. Jeśli pojawi się okno systemu z pytaniem o zgodę, musi je potwierdzić osoba przy tamtym komputerze.'), 'uninstall-failed': T('Nie udało się uruchomić odinstalowania.'), 'action-ok': T('Gotowe.'), 'action-failed': T('Nie udało się.'), nomedia: T('Druga strona nie udostępniła obrazu.'), ended: T('Udostępnianie obrazu zostało zatrzymane.'), 'noaccess': T('Na tamtym urządzeniu nie włączono usługi ułatwień dostępu – możesz tylko oglądać.') }[m.k];
        if (k) toast(k, 6000);
      }
    });
    c.on('file', (f) => saveIncoming(f));
    wireCall(c, () => c.peerName || R.fmtId(id));
    c.on('guard', (m) => { $('#vguard').hidden = !m.on; toolbar(); });
    c.on('closed', (r) => {
      if (C !== c) return;
      if ($('#ncIn') && modal.close) modal.close(null);
      if (TM && TM.o.own === c) closeTerm(); lanEnd(c); C = null; vid.srcObject = null; exitFull();
      $('#view').hidden = true; $('#home').hidden = false; document.body.classList.remove('inview');
      if (homeAgain(id, r)) return;
      if (r !== 'local') info(T('Połączenie zakończone'), REASON[r] || REASON.remote);
    });
    c.connect();
  }

  const isHa = (c) => !!(c && c.caps && c.caps.kind === 'ha');
  const isBox = (c) => isHa(c) || !!(c && c.caps && c.caps.kind === 'enigma'); /* bez obrazu ekranu: same usługi */
  function toolbar() {
    const c = C; if (!c) return;
    for (const s of ['#vRec', '#vShot', '#vFit', '#vFull']) $(s).hidden = isBox(c);
    const caps = c.caps || {}, L = c.level || 0, isAnd = /android/.test(c.peerOs || '');
    $('#vLevel').textContent = L ? LVL[L] + (c.paused ? ' · ' + T('sterowanie wstrzymane') : '') : '';
    $('#vAnd').hidden = !(L >= 2 && isAnd && caps.control);
    $('#vKeys').hidden = !(L >= 2 && caps.control);
    $('#vQual').hidden = !(c.level >= 1) || isBox(c);
    $('#vPad').hidden = !(L >= 2 && caps.control && touchDev);
    syncPad();
    $('#vClip').hidden = !(L >= 2 && caps.clipboard);
    $('#vFile').hidden = !(L >= 3 && caps.files);
    $('#vPriv').hidden = !(L >= 3 && caps.privacy);
    $('#vPriv').innerHTML = c.privacy ? IC.eye : IC.eyeoff; $('#vPriv').title = c.privacy ? T('Odsłoń ekran') : T('Zasłoń ekran');
    $('#vPriv').classList.toggle('on', !!c.privacy);
    $('#vLan').hidden = !(L >= 3 && caps.lan) || (isHa(c) && !(LAN && c.lan && c.lan.all));
    $('#vLan').classList.toggle('on', !!(c.lan && c.lan.cl));
    $('#vTools').hidden = !(L >= 3 && (caps.programs || (caps.actions || []).length));
    $('#vChat').hidden = !L || isBox(c);
    $('#vCallA').hidden = !(L && caps.call);
    $('#vCallV').hidden = !(L && caps.call && caps.call.video);
    if (!c.guarded) $('#vguard').hidden = true;
    const ds = c.displays || []; const sel = $('#vDisp');
    sel.hidden = ds.length < 2; sel.innerHTML = ds.map((d) => `<option value="${d.i}">${esc(d.name || T('Ekran {n}', { n: d.i + 1 }))}${d.w ? ' (' + d.w + '×' + d.h + ')' : ''}</option>`).join('');
    wrap.classList.toggle('ctl', L >= 2 && !!caps.control);
    $('#vcur').hidden = !((isTv || padOn()) && L >= 2);
  }
  $('#vCallA').onclick = () => C && startCall(C, C.peerName, false);
  $('#vCallV').onclick = () => C && startCall(C, C.peerName, true);
  $('#vDisp').onchange = (e) => C && C.send({ t: 'display', i: Number(e.target.value) });
  /* Ctrl+Alt+1…9 – przeskok na monitor drugiej osoby; Ctrl+Alt+0 – następny */
  window.addEventListener('keydown', (e) => {
    if (!C || $('#view').hidden || !$('#term').hidden || !e.ctrlKey || !e.altKey || e.shiftKey || e.metaKey) return;
    const n = (e.code || '').match(/^(?:Digit|Numpad)(\d)$/); if (!n) return;
    const sel = $('#vDisp'); if (sel.hidden || !sel.options.length) return;
    e.preventDefault(); e.stopPropagation();
    const i = n[1] === '0' ? (sel.selectedIndex + 1) % sel.options.length : Number(n[1]) - 1;
    if (i < 0 || i >= sel.options.length) return;
    sel.selectedIndex = i; sel.dispatchEvent(new Event('change'));
    toast(sel.options[i].textContent, 1800);
  }, true);
  $('#vClose').onclick = () => { if (C) C.close('local'); };
  $('#vFit').onclick = () => { fit = !fit; wrap.classList.toggle('real', !fit); };
  function exitFull() { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
  $('#vFull').onclick = () => { if (document.fullscreenElement) exitFull(); else $('#view').requestFullscreen().catch(() => {}); };
  $('#vChat').onclick = () => { $('#vBadge').hidden = true; if (!$('#drawer').hidden && openChat.sid === 'view') { $('#drawer').hidden = true; openChat.sid = null; return; } openChat('view', (s) => C && C.send({ t: 'chat', s }), true); };
  $('#vFile').onclick = async () => {
    const f = await pickFile(); if (!f || !C) return;
    toast(T('Wysyłanie: {n}…', { n: f.name }), 60000);
    const ok = await C.sendFile(f.name, f.bytes, (p) => { $('#toast').textContent = T('Wysyłanie: {n}…', { n: f.name }) + ' ' + Math.round(p * 100) + '%'; });
    toast(ok ? T('Wysłano: {n}', { n: f.name }) : T('Nie udało się wysłać pliku.'));
  };
  /* przeciągnięcie pliku na obraz = wysłanie na drugie urządzenie */
  async function sendDropped(f) {
    if (!C || !(C.level >= 3 && C.caps && C.caps.files)) { toast(T('Druga strona nie przyjmuje plików przy tym poziomie dostępu.')); return; }
    const bytes = new Uint8Array(await f.arrayBuffer());
    toast(T('Wysyłanie: {n}…', { n: f.name }), 60000);
    const ok = await C.sendFile(f.name, bytes, (p) => { $('#toast').textContent = T('Wysyłanie: {n}…', { n: f.name }) + ' ' + Math.round(p * 100) + '%'; });
    toast(ok ? T('Wysłano: {n}', { n: f.name }) : T('Nie udało się wysłać pliku.'));
  }
  wrap.addEventListener('dragover', (e) => { if (C) e.preventDefault(); });
  wrap.addEventListener('drop', async (e) => { if (!C) return; e.preventDefault(); for (const f of Array.from(e.dataTransfer.files || []).slice(0, 5)) await sendDropped(f); });
  $('#vPriv').onclick = () => {
    if (!C) return;
    if (!C.privacy) modal(`<h3>${T('Zasłoń ekran')}</h3><p>${T('Monitor drugiej osoby zrobi się czarny, a Ty nadal będziesz widzieć jej pulpit. Ona zobaczy komunikat i w każdej chwili może ekran odsłonić albo zakończyć połączenie.')}</p><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn pri" data-close="1">${T('Zasłoń')}</button></div>`).then((v) => { if (v && C) C.send({ t: 'privacy', on: true }); });
    else C.send({ t: 'privacy', on: false });
  };
  $('#vClip').onclick = () => modal(`<h3>${T('Schowek')}</h3><p class="muted">${T('Tekst skopiowany na drugim urządzeniu trafia tu samoczynnie. Tu możesz wysłać tekst do jego schowka.')}</p>
      <textarea id="clipTx" rows="5" autofocus>${esc(C && C.lastClip || '')}</textarea>
      <div class="row end"><button class="btn" data-close="">${T('Zamknij')}</button><button class="btn" id="clipPaste">${T('Wklej z mojego schowka')}</button><button class="btn pri" id="clipSend">${T('Wyślij do schowka')}</button></div>`, (d, close) => {
    $('#clipPaste', d).onclick = async () => { try { $('#clipTx', d).value = desktop ? window.paker.clipRead() : await navigator.clipboard.readText(); } catch (e) { toast(T('Brak dostępu do schowka – wklej tekst ręcznie (Ctrl+V).')); } };
    $('#clipSend', d).onclick = () => { if (C) C.send({ t: 'clip', s: $('#clipTx', d).value }); close(null); toast(T('Wysłano do schowka.')); };
  });
  const COMBOS = [
    ['Win', ['MetaLeft']], ['Alt+Tab', ['AltLeft', 'Tab']], ['Win+D', ['MetaLeft', 'KeyD']], ['Win+R', ['MetaLeft', 'KeyR']], ['Win+E', ['MetaLeft', 'KeyE']], ['Win+I', ['MetaLeft', 'KeyI']],
    ['Ctrl+Shift+Esc', ['ControlLeft', 'ShiftLeft', 'Escape']], ['Alt+F4', ['AltLeft', 'F4']], ['Ctrl+C', ['ControlLeft', 'KeyC']], ['Ctrl+V', ['ControlLeft', 'KeyV']], ['Ctrl+Z', ['ControlLeft', 'KeyZ']], ['Esc', ['Escape']], ['Enter', ['Enter']], ['PrtSc', ['PrintScreen']],
  ];
  $('#vKeys').onclick = () => {
    const isAnd = /android/.test(C && C.peerOs || '');
    const btns = isAnd ? '' : COMBOS.map((c, i) => `<button class="btn sm" data-k="${i}">${c[0]}</button>`).join('');
    const nav = isAnd ? ['back', 'home', 'recents', 'notifications', 'quick', 'power', 'lock'].map((a) => `<button class="btn sm" data-n="${a}">${{ back: T('Wstecz'), home: T('Ekran główny'), recents: T('Ostatnie aplikacje'), notifications: T('Powiadomienia'), quick: T('Szybkie ustawienia'), power: T('Menu zasilania'), lock: T('Zablokuj ekran') }[a]}</button>`).join('') : '';
    modal(`<h3>${T('Klawisze specjalne')}</h3><div class="keys">${btns}${nav}</div>
      <form class="row" id="txForm"><input id="txIn" placeholder="${T('Wpisz tekst do wysłania…')}" autocomplete="off"><button class="btn pri">${T('Wyślij tekst')}</button></form>
      <div class="row end"><button class="btn" data-close="">${T('Zamknij')}</button></div>`, (d, close) => {
      $$('[data-k]', d).forEach((b) => b.onclick = () => { C && C.send({ t: 'in', e: 'combo', keys: COMBOS[Number(b.dataset.k)][1] }); close(null); });
      $$('[data-n]', d).forEach((b) => b.onclick = () => { C && C.send({ t: 'in', e: 'nav', a: b.dataset.n }); close(null); });
      $('#txForm', d).onsubmit = (e) => { e.preventDefault(); const v = $('#txIn', d).value; if (v && C) C.send({ t: 'in', e: 'txt', s: v }); close(null); };
    });
  };
  $$('#vAnd [data-nav]').forEach((b) => b.onclick = () => C && C.send({ t: 'in', e: 'nav', a: b.dataset.nav }));
  $('#vTools').onclick = () => {
    const caps = (C && C.caps) || {}; const acts = caps.actions || [];
    const name = { settings: T('Ustawienia systemu'), control: T('Panel sterowania'), taskmgr: T('Menedżer zadań'), lock: T('Zablokuj komputer'), restart: T('Uruchom ponownie') };
    modal(`<h3>${T('Narzędzia zaawansowane')}</h3><div class="keys">
      ${caps.programs ? `<button class="btn" id="tProg">${T('Zainstalowane programy…')}</button>` : ''}
      ${acts.map((a) => `<button class="btn${a === 'restart' ? ' danger' : ''}" data-a="${a}">${name[a] || a}</button>`).join('')}</div>
      <div class="row end"><button class="btn" data-close="">${T('Zamknij')}</button></div>`, (d, close) => {
      const p = $('#tProg', d); if (p) p.onclick = () => { close(null); C.send({ t: 'programs' }); toast(T('Wczytywanie listy programów…')); };
      $$('[data-a]', d).forEach((b) => b.onclick = async () => {
        const a = b.dataset.a; close(null);
        if (a === 'restart') { const ok = await modal(`<h3>${T('Uruchom ponownie')}</h3><p>${T('Komputer drugiej osoby uruchomi się ponownie, a połączenie zostanie przerwane. Po ponownym uruchomieniu ktoś musi tam znów otworzyć program.')}</p><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn danger" data-close="1">${T('Uruchom ponownie')}</button></div>`); if (!ok) return; }
        C && C.send({ t: 'action', a });
      });
    });
  };
  function showPrograms(list) {
    let q = '';
    modal(`<h3>${T('Zainstalowane programy')}</h3><input id="pq" placeholder="${T('Szukaj…')}" autofocus><ul class="list progs" id="pl"></ul><div class="row end"><button class="btn" data-close="">${T('Zamknij')}</button></div>`, (d) => {
      const draw = () => {
        const f = list.filter((p) => !q || (p.name + ' ' + (p.pub || '')).toLowerCase().includes(q)).slice(0, 400);
        $('#pl', d).innerHTML = f.map((p) => `<li><div><b>${esc(p.name)}</b><small>${esc([p.ver, p.pub].filter(Boolean).join(' · '))}</small></div><button class="btn sm danger" data-u="${esc(p.id)}">${T('Odinstaluj')}</button></li>`).join('') || `<li class="muted">${T('Brak wyników.')}</li>`;
        $$('[data-u]', d).forEach((b) => b.onclick = async () => {
          const p = list.find((x) => x.id === b.dataset.u);
          if (await confirmBox(T('Odinstalować „{n}”?', { n: p.name }), T('Odinstaluj'))) C && C.send({ t: 'uninstall', id: p.id });
          showPrograms(list);
        });
      };
      $('#pq', d).oninput = (e) => { q = e.target.value.toLowerCase(); draw(); };
      draw();
    });
  }
  /* ---- urządzenia w sieci drugiej osoby ----
     Każde znalezione urządzenie dostaje na tym komputerze własny adres 127.77.x.y; ruch idzie przez połączenie pomocy. */
  const lanConns = new Map(); /* klucz gniazda w procesie głównym -> numer połączenia */
  const KIND = { enigma: T('Dekoder Enigma2'), windows: T('Komputer Windows'), printer: T('Drukarka') };
  /* na telefonie to samo robi LanLocal.kt; adresem jest wtedy 127.0.0.1 ze stałym portem */
  const LAN = desktop ? window.paker.lan || null : android && window.PakerAndroid.lanListen ? (() => {
    const P = window.PakerAndroid, shut = (key) => P.lanFinish(key);
    return {
      on(cb) { window.onPakerLan = (type, key, v) => { const m = /^(.*):(\d+)$/.exec(v); cb(type, key, type === 'data' ? R.unb64(v) : type === 'conn' ? { host: m[1], port: Number(m[2]) } : Number(v)); }; },
      deliver: (key, u8) => P.lanDeliver(key, R.b64(u8)), ack: (key, n) => P.lanAck(key, n), close: shut, finish: shut, stopLocal: () => P.lanStop(),
      listen: async (host, port) => { const p = P.lanListen(String(C ? C.o.target : ''), host, port); return p ? { at: '127.0.0.1', port: p } : null; },
      run: async (kind, at, port) => { if (kind !== 'http') return false; homeShow(`http://${at}:${port}/`, C && C.lan && C.lan.title || T('Panel WWW')); return true; },
    };
  })() : null;
  const lanLink = (cl, key, v) => lanConns.set(key, cl.open(v.host, v.port, { manual: true, data: (u) => LAN.deliver(key, u), ack: (n) => LAN.ack(key, n), close: () => { lanConns.delete(key); LAN.finish(key); } }));
  if (LAN) LAN.on((type, key, v) => {
    if (backend && backend.h) for (const s of backend.h.sessions.values()) if (s.lanSrv && s.lanSrv.event(type, key, v)) return;
    const cl = C && C.lan && C.lan.cl;
    if (type === 'conn') { if (cl) lanLink(cl, key, v); else if (H) homeHold(key, v); else LAN.close(key); return; }
    const held = H && H.held.get(key);
    if (held) { if (type === 'data') held.parts.push(v); else if (type === 'close') H.held.delete(key); return; }
    const id = lanConns.get(key); if (id === undefined || !cl) return;
    if (type === 'data') cl.write(id, v);
    else if (type === 'ack') cl.ack(id, v);
    else if (type === 'close') { lanConns.delete(key); cl.close(id); }
  });

  /* ---- Home Assistant ----
     Jedno stuknięcie otwiera go na tym urządzeniu. Gdy połączenie padnie (zmiana sieci, uśpiony telefon), program sam łączy się od nowa,
     a zapytania strony czekają w kolejce, więc nie trzeba niczego odświeżać ani logować się drugi raz. */
  let H = null; /* { id, pw, url, held, tries, timer } */
  const css = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  /* paski Androida dookoła okna w kolorze programu; null: znów kolory tej strony */
  function homeEdge(on) {
    const n = (k) => parseInt(css(k).replace('#', ''), 16), p = n('--panel'), b = n('--bg');
    window.PakerEdgeOver = on && !isNaN(p) && !isNaN(b) ? [p, 44 * (window.devicePixelRatio || 1), b, -1, b] : null; if (window.PakerEdgeNow) window.PakerEdgeNow();
  }
  function homeHide() { homeEdge(false); window.PakerAndroid.homeClose(); }
  function homeShow(url, title) { homeEdge(true); window.PakerAndroid.homeOpen(JSON.stringify({ url, title, close: T('Rozłącz'), reload: T('Odśwież'), bg: css('--bg'), panel: css('--panel'), text: css('--txt'), muted: css('--mut') })); }
  const homeSay = (s) => { if (android && H && H.url) window.PakerAndroid.homeSay(s); };
  function homeStart(c, id, pw) {
    if (!LAN) { $('#vmsg').textContent = T('Home Assistanta otworzysz w programie na telefon z Androidem albo na komputer.'); return; }
    if (!H) H = { id, pw, url: '', held: new Map(), tries: 0, timer: 0 };
    keepPassword(id, pw, true);
    c.lan = { state: 'done', devs: [], p: 0, user: 'root' }; c.send({ t: 'lan-req' });
  }
  async function homeReady(c) {
    const l = c.lan, h = H, r = await LAN.listen(l.ha.host, l.ha.port).catch(() => null);
    if (H !== h || C !== c || !h) return;
    if (!r) { toast(T('Nie udało się otworzyć połączenia.'), 4000); return; }
    const first = !h.url, name = c.peerName || 'Home Assistant'; h.tries = 0; h.url = `http://${r.at}:${r.port}/`;
    for (const [key, x] of h.held) { lanLink(l.cl, key, x.v); const cid = lanConns.get(key); for (const u of x.parts) l.cl.write(cid, u); } h.held.clear();
    const box = $('#vmsg'); box.innerHTML = `<div><p>${T('Home Assistant jest połączony.')}</p><button class="btn pri" id="haGo">${T('Otwórz Home Assistanta')}</button></div>`; box.hidden = false;
    const open = () => { if (android) homeShow(h.url, name); else LAN.run('http', r.at, r.port, ''); };
    $('#haGo').onclick = open; toolbar();
    if (first) {
      open();
      if (canPin() && !store.get('pin-' + h.id, false)) { store.set('pin-' + h.id, true); setTimeout(() => window.PakerAndroid.homeAsk(h.id, name, T('Dodać na ekran telefonu ikonę, która od razu otwiera Home Assistanta?'), T('Dodaj'), T('Nie teraz')), 1200); }
    } else if (android) window.PakerAndroid.homeBack();
  }
  function homeHold(key, v) {
    if (H.held.size > 60) { const k = H.held.keys().next().value; H.held.delete(k); LAN.close(k); }
    const h = H; h.held.set(key, { v, parts: [] });
    setTimeout(() => { if (h.held.delete(key)) LAN.close(key); }, 45000);
    if (!C && !h.timer) homeRetry(0);
  }
  function homeRetry(ms) { const h = H; if (!h) return; clearTimeout(h.timer); h.timer = setTimeout(() => { h.timer = 0; if (H === h && !C) connectTo(h.id, h.pw, 3); }, ms); }
  /* true: połączenie Home Assistanta zostanie wznowione samo */
  function homeAgain(id, why) {
    if (!H || H.id !== id) return false;
    if (['local', 'badpw', 'locked', 'denied'].includes(why) || (!H.url && !H.tries)) { homeEnd(); return false; }
    H.tries++; homeSay(H.tries > 2 ? REASON[why] || REASON.net : T('Łączę ponownie…'));
    if (!H.paused) homeRetry([400, 1500, 4000, 8000, 15000][Math.min(H.tries - 1, 4)]);
    return true;
  }
  function homeEnd() { const h = H; if (!h) return; H = null; clearTimeout(h.timer); for (const k of h.held.keys()) LAN.close(k); if (LAN) LAN.stopLocal(); if (android) homeHide(); }
  /* zdarzenia z Androida: przyciski na pasku okna, uśpienie i powrót, zmiana sieci */
  window.onPakerHome = async (e) => {
    if (e === 'close') { if (H) { if (C) C.close('local'); homeEnd(); } else homeHide(); return; }
    if (!H) return; const h = H;
    if (e === 'pause') { h.paused = Date.now(); clearTimeout(h.timer); h.timer = 0; return; }
    if (e === 'retry' || e === 'resume') {
      const slept = h.paused ? Date.now() - h.paused : 0; h.paused = 0;
      if (!C) { h.tries = Math.min(h.tries, 1); homeSay(T('Łączę ponownie…')); homeRetry(0); return; }
      const cl = C.lan && C.lan.cl, c = C; if (!cl || (e === 'resume' && slept < 15000)) return;
      const ok = await Promise.race([cl.probe(c.lan.ha.host, c.lan.ha.port), new Promise((res) => setTimeout(res, 4000, 'timeout'))]);
      if (ok === 'timeout' && C === c) c.close('net');
    } else if (e === 'net' && C) C.close('net');
  };
  window.PakerOpenHome = (id) => {
    if (H && H.id === id) { window.onPakerHome('resume'); return; }
    const x = store.get('recent', []).find((q) => q.id === id);
    if (x) openRecent(x); else { $('#cId').value = R.fmtId(id); $('#cPw').focus(); }
  };
  function lanEnd(c) {
    if (!c.lan) return;
    if (c.lan.cl) { const cl = c.lan.cl; c.lan.cl = null; try { cl.dc.close(); } catch (e) { /* nic */ } cl.destroy(); }
    lanConns.clear(); if (LAN && !H) { LAN.stopLocal(); if (android) homeHide(); }
    if (c.lan.open && modal.close) modal.close(null);
    c.lan = null;
  }
  $('#vLan').onclick = () => {
    if (!C) return;
    if (!LAN) { toast(T('Dostęp do urządzeń w sieci działa w programie na komputer.'), 5000); return; }
    if (!C.lan) { C.lan = { state: 'wait', devs: [], p: 0, user: 'root' }; C.send({ t: 'lan-req' }); }
    lanShow(C);
  };
  function lanAnswer(c, m) {
    const l = c.lan; if (!l) return;
    if (!m.ok) {
      const why = { nonet: T('Tamto urządzenie nie jest połączone z Wi-Fi ani kablem. Połącz je z tą samą siecią co dekoder.'), off: T('Druga osoba cofnęła dostęp do sieci.') }[m.why] || T('Druga osoba nie zgodziła się na dostęp do sieci.');
      lanEnd(c); toolbar(); toast(why, 6000); return;
    }
    if (l.cl) return;
    l.self = !!m.self; l.all = m.ha ? !!m.all : !m.self || !!m.all;
    l.nets = (Array.isArray(m.nets) ? m.nets : []).filter((n) => n && N.isPrivate(n.ip) && n.prefix >= 8 && n.prefix <= 30).slice(0, 3);
    const dc = c.pc.createDataChannel('lan', { ordered: true });
    if (m.ha && N.isPrivate(m.ha.host) && m.ha.port > 0 && m.ha.port < 65536) l.ha = { host: m.ha.host, port: m.ha.port | 0 };
    dc.onopen = () => { if (c.lan !== l) return; l.cl = new N.Client(dc); toolbar(); if (l.ha) homeReady(c); else lanScan(c); };
    dc.addEventListener('close', () => { if (c.lan === l) { lanEnd(c); toolbar(); } });
  }
  async function lanScan(c) {
    const l = c.lan; if (!l || !l.cl || l.state === 'scan') return;
    l.state = 'scan'; l.p = 0; lanDraw(c);
    if (l.self) for (const n of l.nets) { const d = await l.cl.inspect(n.ip); if (d.ports.length) { if (!l.ha) d.kind = 'enigma'; d.name = d.name || c.peerName; lanPut(l, d); lanDraw(c); break; } }
    if (l.all) await l.cl.scan(l.nets, (p) => { l.p = p; const b = $('#lanP'); if (b) b.value = p; }, (d) => { lanPut(l, d); lanDraw(c); });
    if (c.lan === l) { l.state = 'done'; lanDraw(c); }
  }
  function lanPut(l, d) { const old = l.devs.find((x) => x.ip === d.ip); if (old && old.extra && !d.extra) d.extra = old.extra; l.devs = l.devs.filter((x) => x.ip !== d.ip).concat(d); const n = (x) => x.ip.split('.').reduce((a, b) => a * 256 + Number(b), 0); l.devs.sort((a, b) => (b.kind === 'enigma') - (a.kind === 'enigma') || n(a) - n(b)); }
  function lanShow(c) {
    const l = c.lan;
    modal(`<h3>${IC.net} ${T('Urządzenia w sieci')}</h3><div id="lanTop"></div><ul class="list progs" id="lanList"></ul>
      <form class="row" id="lanForm"><input id="lanIp" inputmode="url" autocomplete="off" autocapitalize="off" placeholder="${T('Adres IP lub adres:port')}"><button class="btn">${T('Sprawdź')}</button></form>
      <label class="fl">${T('Użytkownik do SSH i FTP')}<input id="lanUser" maxlength="32" autocomplete="off" value="${esc(l.user)}"></label>
      <div class="row end"><button class="btn" id="lanAgain">${IC.refresh} ${T('Szukaj ponownie')}</button><button class="btn pri" data-close="">${T('Zamknij')}</button></div>`, (d) => {
      l.open = true; lanDraw(c);
      $('#lanUser', d).oninput = (e) => { l.user = e.target.value.trim(); };
      $('#lanAgain', d).onclick = () => lanScan(c);
      $('#lanForm', d).onsubmit = async (e) => {
        e.preventDefault(); if (!l.cl) return;
        const m = /^(?:https?:\/\/)?([\d.]+)(?::(\d{1,5}))?(?:\/.*)?$/i.exec($('#lanIp', d).value.trim()), ip = m ? m[1] : '', port = m && m[2] ? Number(m[2]) : 0;
        if (!N.allowed(ip, l.nets) && !(l.self && l.nets.some((n) => n.ip === ip))) { toast(T('Ten adres jest spoza sieci drugiej osoby.'), 4000); return; }
        if (m[2]) {
          const kind = port > 0 && port < 65536 ? await l.cl.port(ip, port) : null;
          if (!kind) { toast(T('Port {p} nie odpowiada.', { p: m[2] }), 4000); return; }
          if (c.lan !== l) return;
          const dev = l.devs.find((x) => x.ip === ip) || { ip, ports: [], alive: true };
          dev.extra = (dev.extra || []).filter((x) => x.port !== port).concat({ port, kind }); lanPut(l, dev); lanDraw(c); return;
        }
        const dev = await l.cl.inspect(ip);
        if (!dev.alive) { toast(T('To urządzenie nie odpowiada.'), 4000); return; }
        lanPut(l, dev); lanDraw(c);
      };
    }).then(() => { l.open = false; });
  }
  function lanDraw(c) {
    const l = c.lan, top = $('#lanTop'), ul = $('#lanList'); if (!l || !top) return;
    top.innerHTML = l.state === 'wait' ? `<p class="muted">${T('Czekam na zgodę drugiej osoby…')}</p>` : l.state === 'scan' ? `<p class="muted">${T('Szukam urządzeń w sieci…')}</p><progress id="lanP" max="1" value="${l.p}"></progress>`
      : `<p class="muted">${l.devs.length ? T('Kliknij, aby otworzyć na swoim komputerze. Adresy działają do końca połączenia.') : T('Nie znaleziono urządzeń. Możesz wpisać adres ręcznie.')}</p>`;
    $('#lanAgain').disabled = l.state !== 'done';
    const win = desktop && window.paker.platform() === 'win32';
    ul.innerHTML = l.devs.map((d, i) => {
      const has = (p) => d.ports.includes(p), b = [], add = (k, p, t) => b.push(`<button class="btn sm" data-i="${i}" data-k="${k}" data-p="${p}">${t}</button>`);
      const cam = d.cam, free = (p) => has(p) && !(cam && cam.port === p), web = N.WEB.find(free), tls = N.TLS.find(free);
      if (web) add('http', web, T('Panel WWW')); else if (tls && desktop) add('https', tls, T('Panel WWW'));
      if (cam && (!cam.tls || desktop)) add(cam.tls ? 'https' : 'http', cam.port, esc(cam.name));
      for (const p of N.WEB) if (p !== web && free(p)) add('http', p, 'WWW :' + p);
      for (const x of d.extra || []) if (!b.some((s) => s.includes(`data-p="${x.port}"`)) && (desktop || x.kind === 'http' || x.kind === 'addr')) add(x.kind, x.port, ':' + x.port);
      if (android && !b.length) b.push(`<small class="muted">${T('tylko na komputerze')}</small>`);
      if (desktop) {
      if (has(22)) add('ssh', 22, T('Terminal'));
      if (has(21)) add('ftp', 21, 'FTP');
      if (has(3389)) add('rdp', 3389, T('Pulpit zdalny'));
      if (has(23)) add('telnet', 23, has(22) ? 'Telnet' : T('Terminal'));
      if (has(5900)) add('addr', 5900, 'VNC');
      }
      return `<li><div><b>${esc(d.name || KIND[d.kind] || T('Urządzenie'))}</b><small>${esc(d.ip)}${d.kind && d.name ? ' · ' + KIND[d.kind] : ''}</small></div><span class="lanb">${b.join('')}</span></li>`;
    }).join('');
    $$('[data-k]', ul).forEach((el) => { el.onclick = () => lanOpen(c, l.devs[Number(el.dataset.i)], el.dataset.k, Number(el.dataset.p), win); });
  }
  async function lanOpen(c, d, kind, port, win) {
    const io = LAN; c.lan.title = d.name || d.ip;
    /* wszystkie używane porty naraz – panel dekodera odsyła np. do podglądu kanału na 8001 i do OSCama */
    const r = await io.listen(d.ip, port);
    if (desktop) await io.spare(d.ip, Array.from(new Set(d.ports.concat(d.links || [], d.cam ? d.cam.port : [], (d.extra || []).map((x) => x.port), N.COMMON))).filter((p) => p !== port));
    if (!r) { toast(T('Nie udało się otworzyć połączenia.'), 4000); return; }
    const user = c.lan && c.lan.user || 'root';
    if (kind === 'ssh' || kind === 'telnet') { openTerm({ host: r.at, port: r.port, proto: kind, user, alias: cAlias(c, d) + (port === 22 ? '' : ':' + port), title: d.name || d.ip, sub: d.ip, own: c, box: d.kind === 'enigma' && !isBox(c) }); return; }
    if (kind !== 'addr' && await io.run(kind, r.at, r.port, user)) return;
    const a = `${kind === 'addr' ? '' : kind + '://'}${r.at}:${r.port}`;
    await copy(a); toast(T('Skopiowano adres: {a}', { a }), 8000);
  }
  const cAlias = (c, d) => 'paker-' + String(c.o.target).replace(/\D/g, '') + '-' + d.ip;

  /* ====================== terminal SSH i Telnet (komputer) ====================== */
  let TM = null, xReady = null;
  const hasTerm = !!(desktop && window.paker.term);
  $('#termBtn').hidden = !hasTerm;
  const loadX = () => xReady || (xReady = new Promise((res, rej) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'xterm.css'; document.head.appendChild(css);
    const js = (src) => new Promise((ok, no) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = no; document.head.appendChild(e); });
    js('xterm.js').then(() => js('xterm-fit.js')).then(res, rej);
  }));
  const TERR = {
    refused: T('Urządzenie odrzuciło połączenie – ta usługa jest tam wyłączona.'), timeout: T('Urządzenie nie odpowiada.'), auth: T('Nieprawidłowe hasło.'), hostkey: T('Połączenie anulowane.'), cancel: T('Połączenie anulowane.'),
    method: T('To urządzenie nie pozwala logować się hasłem.'), net: T('Połączenie zostało przerwane.'),
  };
  if (hasTerm) window.paker.term.on((id, type, a, b) => {
    const t = TM; if (!t || t.id !== id) return;
    if (type === 'data') { t.x.write(a, () => window.paker.term.shown(id, a.length)); return; }
    if (type === 'state') {
      if (a === 'open') { t.open = true; $('#tState').textContent = T('połączono'); $('#tInst').hidden = !t.o.box; t.fit(); t.x.focus(); }
      else { t.open = false; t.id = 0; t.q = null; if (modal.close && t.ask) modal.close(null); $('#tState').textContent = T('rozłączono'); $('#tInst').hidden = true; $('#tAgain').hidden = false; t.x.write('\r\n\x1b[33m' + (TERR[b] || T('Połączenie zakończone')) + '\x1b[0m\r\n'); }
    } else if (type === 'ask') termAsk(t, id, a);
    else if (type === 'install') {
      if (a === 'progress') { t.x.write('\r\x1b[36m' + T('Instaluję wtyczkę…') + ' ' + b + '%\x1b[0m' + (b === 100 ? '\r\n' : '')); return; }
      if (a === 'start') { $('#tInst').disabled = true; t.x.write('\r\n'); return; }
      $('#tInst').disabled = false; if (a === 'ok') $('#tInst').hidden = true;
      if (a === 'ok') { t.x.write('\r\n\x1b[32m' + T('Wtyczka zainstalowana. ID i hasło odczytasz w niej na telewizorze.') + '\x1b[0m\r\n'); termRestartAsk(t); return; }
      t.x.write('\r\n' + ('\x1b[31m' + (a === 'noopkg' ? T('To urządzenie nie jest dekoderem z Enigma2.') : T('Instalacja nie powiodła się.'))) + '\x1b[0m\r\n');
      window.paker.term.write(id, '\r'); t.x.focus();
    } else if (type === 'restart') {
      t.x.write((a === 'ok' ? '\x1b[32m✔ ' + T('GUI zrestartowane. Obraz wróci za kilkanaście sekund.') : '\x1b[31m' + T('Nie udało się zrestartować GUI. Zrób to w menu dekodera.')) + '\x1b[0m\r\n');
      window.paker.term.write(id, '\r'); t.x.focus();
    }
  });
  /* pytanie po instalacji: litery „tak” i „nie” są w nawiasie w danym języku, inne klawisze są pomijane */
  function termRestartAsk(t) {
    const q = T('Czy chcesz teraz zrestartować GUI Enigma2? [t/n]'), m = /\[(.)\/(.)\]/.exec(q);
    t.q = { yes: m[1], no: m[2] }; t.x.write('\x1b[33m' + q + ':\x1b[0m '); t.x.focus();
  }
  function termKey(t, s) {
    if (!t.q) { window.paker.term.write(t.id, s); return; }
    const k = s.toLowerCase(), yes = k === t.q.yes; if (!yes && k !== t.q.no) return;
    t.q = null; t.x.write(s + '\r\n');
    if (yes) { t.x.write('\x1b[36m' + T('Restartuję GUI…') + '\x1b[0m\r\n'); window.paker.term.restart(t.id); return; }
    t.x.write('\x1b[33m' + T('Bez restartu. Wtyczka pojawi się po ponownym uruchomieniu GUI.') + '\x1b[0m\r\n'); window.paker.term.write(t.id, '\r');
  }
  async function termAsk(t, id, q) {
    let v = null; t.ask = true;
    if (q.k === 'password') {
      await modal(`<h3>${T('Hasło')}</h3><p>${T('Użytkownik {u} na urządzeniu {n}', { u: '<b>' + esc(q.user) + '</b>', n: '<b>' + esc(t.o.title) + '</b>' })}</p>${q.again ? `<p class="bad">${T('Nieprawidłowe hasło.')}</p>` : ''}<input id="tmPw" type="password" autocomplete="off" autofocus data-eye><p class="muted">${T('Jeśli na dekoderze nie ustawiono hasła, zostaw puste.')}</p><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn pri" id="tmOk">${T('Zaloguj')}</button></div>`, (d, close) => {
        const go = () => { v = $('#tmPw', d).value; close('1'); }; $('#tmOk', d).onclick = go; $('#tmPw', d).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
      });
    } else {
      v = (await modal(`<h3>${q.changed ? T('Uwaga: to może być inne urządzenie') : T('Pierwsze połączenie z tym urządzeniem')}</h3>${q.changed ? `<div class="warn">${T('Klucz urządzenia jest inny niż poprzednio. To normalne po wgraniu nowego systemu na dekoder. Jeśli nic nie zmieniano – anuluj.')}</div>` : `<p>${T('Program zapamięta klucz tego urządzenia i ostrzeże, gdy kiedyś się zmieni.')}</p>`}<p class="muted fpr">${esc(q.fp)}</p><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn ${q.changed ? 'danger' : 'pri'}" data-close="1">${T('Połącz')}</button></div>`)) === '1';
    }
    t.ask = false; if (TM === t && t.id === id) { window.paker.term.answer(id, v); t.x.focus(); }
  }
  async function openTerm(o) {
    try { await loadX(); } catch (e) { xReady = null; toast(T('Nie udało się.')); return; }
    closeTerm();
    const io = window.paker.term, X = window.Terminal, F = window.FitAddon.FitAddon;
    if (modal.close) modal.close(null);
    $('#term').hidden = false; document.body.classList.add('interm'); $('#tBox').innerHTML = '';
    const x = new X({ fontFamily: 'Consolas, "DejaVu Sans Mono", Menlo, monospace', fontSize: store.get('termFont', 15), cursorBlink: true, scrollback: 5000, theme: { background: '#0b0f18', foreground: '#dfe6f3' } });
    const f = new F(); x.loadAddon(f); x.open($('#tBox'));
    const t = TM = { o, x, id: 0, open: false, fit() { try { f.fit(); } catch (e) { /* ukryte okno */ } } };
    t.fit(); x.onData((s) => { if (t.id) termKey(t, s); }); x.onResize((z) => { if (t.id) io.resize(t.id, z.cols, z.rows); });
    x.attachCustomKeyEventHandler((e) => {
      if (!e.ctrlKey || e.altKey || e.metaKey) return true;
      const k = e.code; const cp = k === 'KeyC' && (e.shiftKey || x.hasSelection()), ps = k === 'KeyV';
      if (!cp && !ps) return true;
      if (e.type === 'keydown') { if (cp) termCopy(); else termPaste(); } e.preventDefault(); return false;
    });
    $('#tName').textContent = o.title + (o.sub && o.sub !== o.title ? ' · ' + o.sub : '');
    await termStart(t);
  }
  async function termStart(t) {
    $('#tState').textContent = T('Łączenie…'); $('#tAgain').hidden = true; $('#tInst').hidden = true; $('#tInst').disabled = false;
    const id = await window.paker.term.open({ host: t.o.host, port: t.o.port, proto: t.o.proto, user: t.o.user, alias: t.o.alias, cols: t.x.cols, rows: t.x.rows });
    if (TM !== t) { if (id) window.paker.term.close(id); return; }
    t.id = id; if (!id) { $('#tState').textContent = T('rozłączono'); t.x.write(T('Nie udało się otworzyć połączenia.') + '\r\n'); $('#tAgain').hidden = false; }
    t.x.focus();
  }
  function closeTerm() { const t = TM; if (!t) return; TM = null; if (t.ask && modal.close) modal.close(null); if (t.id) window.paker.term.close(t.id); t.x.dispose(); $('#term').hidden = true; document.body.classList.remove('interm'); $('#tBox').innerHTML = ''; }
  function termCopy() { const s = TM && TM.x.getSelection(); if (s) copy(s); }
  function termPaste() { const s = window.paker.clipRead(); if (TM && s) { TM.x.paste(s); TM.x.focus(); } }
  $('#tClose').onclick = closeTerm; $('#tCopy').onclick = termCopy; $('#tPaste').onclick = termPaste;
  $('#tBox').addEventListener('contextmenu', (e) => { e.preventDefault(); if (TM && TM.x.hasSelection()) { termCopy(); TM.x.clearSelection(); } else termPaste(); });
  const termFont = (d) => { if (!TM) return; const n = Math.min(32, Math.max(9, TM.x.options.fontSize + d)); TM.x.options.fontSize = n; store.set('termFont', n); TM.fit(); TM.x.focus(); };
  $('#tMinus').onclick = () => termFont(-1); $('#tPlus').onclick = () => termFont(1);
  $('#tAgain').onclick = () => { if (TM && !TM.id) termStart(TM); };
  new ResizeObserver(() => { if (TM) TM.fit(); }).observe($('#tBox'));
  $('#tInst').onclick = async () => {
    const t = TM; if (!t || !t.open) return;
    const ok = await modal(`<h3>${T('Zainstaluj wtyczkę na dekoderze')}</h3><p>${T('Po instalacji otwórz na dekoderze Menu → Wtyczki → Pomoc i Dostęp Zdalny by Paker. Znajdziesz tam ID, a żółtym przyciskiem pokażesz hasło usługi.')}</p><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn pri" data-close="1">${T('Zainstaluj')}</button></div>`);
    if (ok && TM === t && t.id) window.paker.term.install(t.id);
  };
  /* urządzenie w mojej własnej sieci: adres wpisany ręcznie */
  $('#termBtn').onclick = () => {
    const last = store.get('terms', []), l0 = last[0] || { host: '', proto: 'ssh', port: 22, user: 'root' };
    modal(`<h3>${IC.term} ${T('Terminal SSH i Telnet')}</h3><p class="muted">${T('Dla dekodera, routera lub komputera w Twojej sieci. Ze zdalnym dekoderem połącz się najpierw po ID – terminal będzie na jego liście.')}</p>
      <form id="tmForm"><label class="fl">${T('Adres urządzenia')}<input id="tmHost" list="tmList" autocomplete="off" placeholder="192.168.1.50" value="${esc(l0.host)}" required autofocus></label><datalist id="tmList">${last.map((q) => `<option value="${esc(q.host)}">`).join('')}</datalist>
      <div class="fl">${T('Rodzaj połączenia')}<div class="seg" id="tmSeg"><button type="button" data-p="ssh">SSH</button><button type="button" data-p="telnet">Telnet</button></div></div>
      <div class="row"><label class="fl" style="flex:2" id="tmUserRow">${T('Użytkownik')}<input id="tmUser" maxlength="64" autocomplete="off"></label><label class="fl" style="flex:1">${T('Port')}<input id="tmPort" inputmode="numeric" maxlength="5"></label></div>
      <div class="row end"><button class="btn" type="button" data-close="">${T('Anuluj')}</button><button class="btn pri" type="submit">${T('Połącz')}</button></div></form>`, (d) => {
      let proto = 'ssh';
      const set = (p, port) => { proto = p; $$('#tmSeg button', d).forEach((b) => b.classList.toggle('on', b.dataset.p === p)); $('#tmPort', d).value = port || (p === 'ssh' ? 22 : 23); $('#tmUserRow', d).hidden = p !== 'ssh'; };
      const fill = (q) => { set(q.proto, q.port); $('#tmUser', d).value = q.user || 'root'; }; fill(l0);
      $$('#tmSeg button', d).forEach((b) => { b.onclick = () => set(b.dataset.p); });
      $('#tmHost', d).onchange = (e) => { const q = last.find((y) => y.host === e.target.value.trim()); if (q) fill(q); };
      $('#tmForm', d).onsubmit = (e) => {
        e.preventDefault(); const q = { host: $('#tmHost', d).value.trim(), proto, port: Number($('#tmPort', d).value), user: $('#tmUser', d).value.trim() || 'root' };
        if (!q.host) return;
        store.set('terms', [q].concat(last.filter((y) => y.host !== q.host)).slice(0, 10));
        openTerm(Object.assign({ title: q.host, box: proto === 'ssh' }, q));
      };
    });
  };

  const confirmBox = (text, ok) => modal(`<p>${esc(text)}</p><div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn danger" data-close="1">${esc(ok)}</button></div>`).then((v) => !!v);

  /* --- wejście: mysz, dotyk, klawiatura, pilot --- */
  function rel(ev) {
    const r = vid.getBoundingClientRect(), vw = vid.videoWidth || 16, vh = vid.videoHeight || 9;
    let w = r.width, h = r.height, ox = r.left, oy = r.top;
    if (fit) { const s = Math.min(r.width / vw, r.height / vh); w = vw * s; h = vh * s; ox += (r.width - w) / 2; oy += (r.height - h) / 2; }
    return { x: Math.min(1, Math.max(0, (ev.clientX - ox) / w)), y: Math.min(1, Math.max(0, (ev.clientY - oy) / h)) };
  }
  const canCtl = () => C && C.level >= 2 && C.caps && C.caps.control && !C.guarded && !C.paused;
  const send = (m) => { if (canCtl()) C.send(Object.assign({ t: 'in' }, m)); };
  function flushMove() { if (pendingMove) { send(pendingMove); pendingMove = null; } lastMove = performance.now(); }
  const BTN = { 0: 'left', 1: 'middle', 2: 'right' };
  let touchMode = false, lp = null, tStart = null, twoY = null;
  wrap.addEventListener('pointerdown', (e) => {
    if (!canCtl() || e.pointerType === 'touch') return;
    wrap.focus(); e.preventDefault(); wrap.setPointerCapture(e.pointerId);
    const p = rel(e); flushMove(); send({ e: 'mm', x: p.x, y: p.y }); send({ e: 'md', b: BTN[e.button] || 'left', x: p.x, y: p.y });
  });
  wrap.addEventListener('pointermove', (e) => {
    if (!canCtl() || e.pointerType === 'touch') return;
    const p = rel(e); pendingMove = { e: 'mm', x: p.x, y: p.y };
    if (performance.now() - lastMove > 16) flushMove(); else { clearTimeout(flushMove.t); flushMove.t = setTimeout(flushMove, 20); }
  });
  wrap.addEventListener('pointerup', (e) => { if (!canCtl() || e.pointerType === 'touch') return; e.preventDefault(); flushMove(); const p = rel(e); send({ e: 'mu', b: BTN[e.button] || 'left', x: p.x, y: p.y }); });
  wrap.addEventListener('contextmenu', (e) => { if (canCtl()) e.preventDefault(); });
  wrap.addEventListener('wheel', (e) => { if (!canCtl()) return; e.preventDefault(); const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1; send({ e: 'wh', dx: Math.round(e.deltaX * k), dy: Math.round(e.deltaY * k) }); }, { passive: false });
  /* dotyk: stuknięcie = klik, przytrzymanie = prawy klik, przeciągnięcie = przeciągnij, dwa palce = przewijanie */
  wrap.addEventListener('touchstart', (e) => {
    if (!canCtl()) return; if (padOn() && e.touches.length !== 2) return; touchMode = true; e.preventDefault();
    if (e.touches.length === 2) { clearTimeout(lp); if (tStart && tStart.down) send({ e: 'mu', b: 'left', x: tStart.x, y: tStart.y }); tStart = null; twoY = (e.touches[0].clientY + e.touches[1].clientY) / 2; return; }
    const p = rel(e.touches[0]); tStart = { x: p.x, y: p.y, cx: e.touches[0].clientX, cy: e.touches[0].clientY, t: Date.now(), moved: false, down: false };
    send({ e: 'mm', x: p.x, y: p.y });
    lp = setTimeout(() => { if (tStart && !tStart.moved) { send({ e: 'md', b: 'right', x: p.x, y: p.y }); send({ e: 'mu', b: 'right', x: p.x, y: p.y }); tStart.done = true; if (navigator.vibrate) navigator.vibrate(20); } }, 600);
  }, { passive: false });
  wrap.addEventListener('touchmove', (e) => {
    if (!canCtl()) return; if (padOn() && twoY == null) return; e.preventDefault();
    if (e.touches.length === 2 && twoY != null) { const y = (e.touches[0].clientY + e.touches[1].clientY) / 2; const dy = twoY - y; if (Math.abs(dy) > 8) { send({ e: 'wh', dx: 0, dy: Math.round(dy * 3) }); twoY = y; } return; }
    if (!tStart || tStart.done) return;
    const t = e.touches[0];
    if (!tStart.moved && Math.hypot(t.clientX - tStart.cx, t.clientY - tStart.cy) > 10) { tStart.moved = true; clearTimeout(lp); send({ e: 'md', b: 'left', x: tStart.x, y: tStart.y }); tStart.down = true; }
    if (tStart.moved) { const p = rel(t); pendingMove = { e: 'mm', x: p.x, y: p.y }; tStart.lx = p.x; tStart.ly = p.y; if (performance.now() - lastMove > 16) flushMove(); }
  }, { passive: false });
  wrap.addEventListener('touchend', (e) => {
    if (!canCtl()) return; e.preventDefault(); clearTimeout(lp);
    if (e.touches.length === 0) twoY = null;
    if (!tStart) return;
    flushMove();
    if (tStart.down) send({ e: 'mu', b: 'left', x: tStart.lx || tStart.x, y: tStart.ly || tStart.y });
    else if (!tStart.done) { send({ e: 'md', b: 'left', x: tStart.x, y: tStart.y }); send({ e: 'mu', b: 'left', x: tStart.x, y: tStart.y }); }
    tStart = null;
  }, { passive: false });
  /* klawiatura ekranowa na telefonie: ukryte pole, które zbiera tekst */
  const vin = $('#vInput');
  wrap.addEventListener('dblclick', () => { if (touchMode && canCtl()) vin.focus(); });
  vin.addEventListener('input', () => { const v = vin.value; if (v) send({ e: 'txt', s: v }); vin.value = ''; });
  vin.addEventListener('keydown', (e) => { if (e.key === 'Backspace' || e.key === 'Enter') { e.preventDefault(); send({ e: 'combo', keys: [e.key === 'Enter' ? 'Enter' : 'Backspace'] }); } });

  const held = new Set();
  function keyEv(e, down) {
    if (!C || $('#view').hidden || !$('#modal').hidden || !$('#term').hidden || document.activeElement === vin || (document.activeElement && document.activeElement.closest('#drawer'))) return;
    if (isTv && C.level >= 2 && tvKey(e, down)) return;
    if (!canCtl()) return;
    if (e.ctrlKey && e.altKey && /^(Digit|Numpad)\d$/.test(e.code)) return;
    e.preventDefault(); e.stopPropagation();
    if (down) held.add(e.code); else held.delete(e.code);
    send({ e: down ? 'kd' : 'ku', code: e.code, key: e.key.length === 1 ? e.key : '' });
  }
  window.addEventListener('keydown', (e) => keyEv(e, true), true);
  window.addEventListener('keyup', (e) => keyEv(e, false), true);
  window.addEventListener('blur', () => { for (const c of held) send({ e: 'ku', code: c, key: '' }); held.clear(); });
  /* pilot telewizora: strzałki przesuwają kursor, OK klika */
  function tvKey(e, down) {
    const step = e.repeat ? 0.035 : 0.02;
    const map = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (map[e.key]) { e.preventDefault(); if (down) { cur.x = Math.min(1, Math.max(0, cur.x + map[e.key][0])); cur.y = Math.min(1, Math.max(0, cur.y + map[e.key][1])); send({ e: 'mm', x: cur.x, y: cur.y }); drawCur(); } return true; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); send({ e: down ? 'md' : 'mu', b: 'left', x: cur.x, y: cur.y }); return true; }
    if (e.key === 'GoBack' || e.key === 'BrowserBack') { e.preventDefault(); if (down) send({ e: 'nav', a: 'back' }); return true; }
    return false;
  }


  /* zrzut ekranu, czas sesji i statystyki połączenia */
  $('#vShot').onclick = () => {
    try {
      const cv = document.createElement('canvas'); cv.width = vid.videoWidth; cv.height = vid.videoHeight;
      if (!cv.width) { toast(T('Brak obrazu do zapisania.')); return; }
      cv.getContext('2d').drawImage(vid, 0, 0);
      cv.toBlob((b) => { const u = URL.createObjectURL(b), l = document.createElement('a'); l.href = u; l.download = 'zrzut-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.png'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); toast(T('Zrzut ekranu zapisany.')); }, 'image/png');
    } catch (e) { toast(T('Brak obrazu do zapisania.')); }
  };
  $('#vQual').onchange = (e) => { if (C) C.send({ t: 'quality', q: e.target.value }); };
  let rec = null;
  function stopRec() { if (rec && rec.state !== 'inactive') rec.stop(); }
  $('#vRec').onclick = () => {
    if (rec && rec.state === 'recording') { stopRec(); return; }
    const st = vid.srcObject; if (!st || typeof MediaRecorder === 'undefined') { toast(T('Brak obrazu do zapisania.')); return; }
    const chunks = []; const mt = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
    try { rec = new MediaRecorder(st, mt ? { mimeType: mt, videoBitsPerSecond: 3000000 } : {}); } catch (e) { toast(T('Brak obrazu do zapisania.')); return; }
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => { $('#vRec').classList.remove('on'); const b = new Blob(chunks, { type: 'video/webm' }), u = URL.createObjectURL(b), l = document.createElement('a'); l.href = u; l.download = 'sesja-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.webm'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 8000); toast(T('Nagranie zapisane.')); rec = null; };
    rec.start(1000); $('#vRec').classList.add('on'); toast(T('Nagrywanie rozpoczęte.'));
  };
  let sessT0 = 0, statT = null, lastIn = null;
  const fmtT = (ms) => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  setInterval(() => {
    const el = $('#vTime'); if (!el) return;
    if (!C) { sessT0 = 0; lastIn = null; el.textContent = ''; stopRec(); return; }
    if (!sessT0) sessT0 = Date.now();
    el.textContent = fmtT(Date.now() - sessT0) + (el.dataset.st ? ' · ' + el.dataset.st : '');
  }, 1000);
  setInterval(async () => {
    const el = $('#vTime'); if (!C || !C.pc || !el) return;
    try {
      const rep = await C.pc.getStats(); let fps = 0, rtt = 0, bytes = 0;
      rep.forEach((r) => { if (r.type === 'inbound-rtp' && r.kind === 'video') { fps = Math.round(r.framesPerSecond || 0); bytes = r.bytesReceived || 0; } if (r.type === 'candidate-pair' && r.nominated && r.currentRoundTripTime) rtt = Math.round(r.currentRoundTripTime * 1000); });
      const now = performance.now(); let kb = 0; if (lastIn && now > lastIn.t) kb = Math.round((bytes - lastIn.b) * 8 / (now - lastIn.t)); lastIn = { b: bytes, t: now };
      el.dataset.st = [fps ? fps + ' fps' : '', rtt ? rtt + ' ms' : '', kb > 0 ? (kb > 1000 ? (kb / 1000).toFixed(1) + ' Mb/s' : kb + ' kb/s') : ''].filter(Boolean).join(' · ');
    } catch (e) { /* nic */ }
  }, 2000);

  /* tryb pada (telefon): drążek po lewej steruje kursorem, po prawej dwa przyciski myszy (L, P) */
  const touchDev = !isTv && !desktop && (navigator.maxTouchPoints || 0) > 0;
  let padPref = true; try { padPref = localStorage.getItem('padMode') !== '0'; } catch (e) {}
  const padOn = () => touchDev && padPref && canCtl();
  function syncPad() { const on = padOn(); $('#vpad').hidden = !on; $('#vcur').hidden = !on && !isTv; $('#vPad').classList.toggle('on', touchDev && padPref); if (on) drawCur(); }
  $('#vPad').onclick = () => { padPref = !padPref; try { localStorage.setItem('padMode', padPref ? '1' : '0'); } catch (e) {} syncPad(); toast(padPref ? T('Tryb pada: drążek i dwa przyciski myszy') : '—'); };
  (function () {
    const base = $('#vstick'), knob = $('#vknob'); let id = null, dx = 0, dy = 0, raf = 0, last = 0;
    const R = () => base.getBoundingClientRect().width / 2;
    function upd(e) { const r = base.getBoundingClientRect(), m = R(); let x = e.clientX - (r.left + m), y = e.clientY - (r.top + m); const d = Math.hypot(x, y); if (d > m) { x = x / d * m; y = y / d * m; } dx = x / m; dy = y / m; knob.style.transform = `translate(${x}px,${y}px)`; }
    function tick(t) {
      raf = 0; if (id == null) return;
      const dt = Math.min(0.05, (t - last) / 1000); last = t; const mag = Math.hypot(dx, dy);
      if (mag > 0.08) { const k = Math.pow(mag, 1.6) * 0.9 * dt / mag; cur.x = Math.min(1, Math.max(0, cur.x + dx * k)); cur.y = Math.min(1, Math.max(0, cur.y + dy * k)); send({ e: 'mm', x: cur.x, y: cur.y }); drawCur(); }
      raf = requestAnimationFrame(tick);
    }
    base.addEventListener('pointerdown', (e) => { if (id != null) return; id = e.pointerId; base.setPointerCapture(id); upd(e); last = performance.now(); if (!raf) raf = requestAnimationFrame(tick); e.preventDefault(); });
    base.addEventListener('pointermove', (e) => { if (e.pointerId === id) upd(e); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; dx = dy = 0; knob.style.transform = ''; };
    base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
    [['#vpL', 'left'], ['#vpR', 'right']].forEach(([sel, b]) => {
      const el = $(sel); let down = false;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); down = true; el.classList.add('on'); send({ e: 'md', b, x: cur.x, y: cur.y }); if (navigator.vibrate) navigator.vibrate(10); });
      const up = () => { if (!down) return; down = false; el.classList.remove('on'); send({ e: 'mu', b, x: cur.x, y: cur.y }); };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
  })();
  function drawCur() {
    const r = vid.getBoundingClientRect(), vw = vid.videoWidth || 16, vh = vid.videoHeight || 9, s = Math.min(r.width / vw, r.height / vh);
    const w = vw * s, h = vh * s, ox = (r.width - w) / 2, oy = (r.height - h) / 2;
    const el = $('#vcur'); el.style.left = (ox + cur.x * w) + 'px'; el.style.top = (oy + cur.y * h) + 'px';
  }

  /* ====================== ustawienia ====================== */
  $('#setBtn').onclick = () => {
    const ver = desktop && window.paker.version ? window.paker.version() : android && window.PakerAndroid.version ? window.PakerAndroid.version() : '';
    modal(`<h3>${T('Ustawienia')}</h3>
      <label class="fl">${T('Nazwa tego urządzenia (widzi ją druga osoba)')}<input id="sName" maxlength="40" value="${esc(cfg.name)}"></label>
      <label class="fl">${T('Stałe hasło (opcjonalne)')}<input id="sPerm" data-eye type="password" autocomplete="new-password" placeholder="${T('puste = tylko hasło jednorazowe')}" value="${esc(cfg.permPw)}"></label>
      <label class="chk"><input type="checkbox" id="sUn"${cfg.unattended ? ' checked' : ''}> <span>${T('Dostęp bez potwierdzania, gdy ktoś poda stałe hasło')}</span></label>
      <label class="fl" id="sUnLvRow">${T('Poziom dostępu bez potwierdzania')}<select id="sUnLv">${[1, 2, 3].filter((l) => l <= maxLevel).map((l) => `<option value="${l}"${l === cfg.unattendedLevel ? ' selected' : ''}>${LVL[l]}</option>`).join('')}</select></label>
      ${desktop || android ? `<label class="chk" id="sLanRow"><input type="checkbox" id="sLan"${cfg.lanAuto ? ' checked' : ''}> <span>${T('Dostęp do urządzeń w sieci bez pytania (przy pełnym dostępie ze stałym hasłem)')}</span></label>` : ''}
      <label class="fl">${T('Limit czasu sesji')}<select id="sMax">${[0, 15, 30, 60, 120].map((m) => `<option value="${m}"${m === (cfg.maxMin || 0) ? ' selected' : ''}>${m ? T('{n} min', { n: m }) : T('bez limitu')}</option>`).join('')}</select></label>
      <small class="muted">${T('Przydatne dla własnego komputera lub telewizora. Stałe hasło powinno mieć co najmniej 8 znaków.')}</small>
      ${desktop && window.paker.platform() === 'win32' ? `<label class="chk"><input type="checkbox" id="sLogin"${window.paker.loginItem() ? ' checked' : ''}> <span>${T('Uruchamiaj razem z Windows (w tle)')}</span></label>` : ''}
      <details><summary>${T('Zaawansowane: własny serwer')}</summary>
        <label class="fl">${T('Serwer sygnalizacji (zgodny z MQTT)')}<input id="sSig" placeholder="${esc(R.DEFAULTS.signal)}" value="${esc(cfg.signal)}"></label>
        <label class="fl">${T('Serwer TURN (gdy połączenie bezpośrednie się nie udaje)')}<input id="sTurn" placeholder="turn:host:3478" value="${esc(cfg.turnUrl)}"></label>
        <div class="row"><input id="sTu" placeholder="${T('Użytkownik')}" value="${esc(cfg.turnUser)}"><input id="sTp" data-eye type="password" placeholder="${T('Hasło')}" value="${esc(cfg.turnPass)}"></div>
        <div class="row"><button class="btn sm" id="sNewId" type="button">${T('Nadaj nowe ID')}</button></div>
      </details>
      <p class="muted about">${esc(NAME)} ${esc(ver)} · © 2026 PakerSoft (pakersoft.com) · ${T('licencja GNU GPL v3')} · <a href="https://jkusa87-art.github.io/" target="_blank" rel="noopener">jkusa87-art.github.io</a> · <a href="https://github.com/jkusa87-art/Remote-by-Paker" target="_blank" rel="noopener">GitHub</a></p>
      <div class="row end"><button class="btn" data-close="">${T('Anuluj')}</button><button class="btn pri" id="sOk">${T('Zapisz')}</button></div>`, (d, close) => {
      const un = () => { $('#sUnLvRow', d).hidden = !$('#sUn', d).checked; if ($('#sLanRow', d)) $('#sLanRow', d).hidden = !$('#sUn', d).checked || $('#sUnLv', d).value !== '3'; }; $('#sUnLv', d).onchange = () => un(); $('#sUn', d).onchange = un; un();
      $('#sNewId', d).onclick = () => { cfg.id = R.newId(); cfg.token = R.hex(crypto.getRandomValues(new Uint8Array(8))); saveCfg(); location.reload(); };
      $('#sOk', d).onclick = () => {
        const perm = $('#sPerm', d).value;
        if (perm && perm.length < 8) { toast(T('Stałe hasło musi mieć co najmniej 8 znaków.')); return; }
        const restart = $('#sSig', d).value.trim() !== cfg.signal || $('#sTurn', d).value.trim() !== cfg.turnUrl;
        Object.assign(cfg, { name: $('#sName', d).value.trim(), permPw: perm, unattended: $('#sUn', d).checked && !!perm, unattendedLevel: Number($('#sUnLv', d).value), maxMin: Number($('#sMax', d).value) || 0, lanAuto: !!($('#sLan', d) && $('#sLan', d).checked && $('#sUn', d).checked && perm), signal: $('#sSig', d).value.trim(), turnUrl: $('#sTurn', d).value.trim(), turnUser: $('#sTu', d).value, turnPass: $('#sTp', d).value });
        if ($('#sLogin', d)) window.paker.loginItem($('#sLogin', d).checked);
        saveCfg(); close(null); toast(T('Zapisano')); if (A) A.sync().catch(() => {});
        if (backend && backend.passwords) backend.passwords();
        if (restart && backend && cfg.allow && (desktop || android)) { backend.stop(); backend.start(); }
        else if (backend && backend.h) { backend.h.o.name = cfg.name; }
      };
    });
  };
  /* ====================== pierwsze uruchomienie (Android): animowana ikona, potem wybór języka ====================== */
  if (android && !store.get('intro', false)) {
    const ov = document.createElement('div'); ov.className = 'intro';
    ov.innerHTML = `<img src="icon-anim.webp" alt=""><h2>${esc(NAME)}</h2><p class="muted">${T('połącz się i pomóż – albo poproś o pomoc')}</p>
      <label class="fl">${T('Wybierz język')}<select id="introLang" data-notr>${Object.keys(I.NAMES).map((c) => `<option value="${c}"${c === LANG ? ' selected' : ''}>${I.NAMES[c]}</option>`).join('')}</select></label>
      <button class="btn pri wide" id="introGo">${T('Dalej')}</button>`;
    document.body.appendChild(ov);
    $('#introLang', ov).onchange = (e) => { store.set('lang', e.target.value); try { localStorage.setItem('paker-lang', e.target.value); } catch (x) { /* nic */ } location.reload(); };
    $('#introGo', ov).onclick = () => { store.set('intro', true); store.set('lang', $('#introLang', ov).value); ov.remove(); };
    setTimeout(() => $('#introGo', ov).focus(), 50);
  }
  window.addEventListener('beforeunload', () => { if (C) C.close('local'); if (backend && backend.h) backend.stop(); });
  window.PakerRemoteApp = { connectTo, cfg, get otp() { return otp; }, get backend() { return backend; }, get ctl() { return C; }, get account() { return A; } };
})();

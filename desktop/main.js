/* Pomoc Zdalna by Paker — komputer (Electron).
   Okno główne pokazuje wspólny interfejs (app/). Proces główny daje mu: listę ekranów do przechwycenia,
   wstrzykiwanie myszy i klawiatury (Windows: PakerInput.exe, Linux: xdotool), zasłonięcie ekranu,
   pasek sesji, listę programów, akcje systemowe i zapis plików. */
const { Notification, dialog, app, nativeTheme, nativeImage, BrowserWindow, ipcMain, Menu, shell, desktopCapturer, screen, clipboard, session, globalShortcut, safeStorage, Tray, powerSaveBlocker, net } = require('electron');
require('./starsze.js'); // Electron 22 w wydaniu dla starszych Windows
require('./menu-pol.js'); // Wklej pod prawym przyciskiem
const path = require('path');
const saveDir = require('./paker-folder')('Pomoc Zdalna', 'Remote Help'); // Pulpit/Paker/<nazwa>, do zmiany w ustawieniach
const fs = require('fs');
const os = require('os');
const cp = require('child_process');
const VK = require('./vk.js');
const { Lan, nets: lanNets } = require('./lan.js');
const { Terms } = require('./term.js');

let win = null, bar = null, curDisplay = null, helper = null, lang = 'en';
const covers = new Map();
const isWin = process.platform === 'win32', isLinux = process.platform === 'linux';
const OK_URL = /^(https?:|mailto:)/i;

function appTitle() {
  try { const I = require(path.join(__dirname, 'app', 'i18n.js')); return I.APP_NAMES[I.pick('', [app.getLocale()])]; }
  catch { return 'Remote Help by Paker'; }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1100, height: 720, minWidth: 640, minHeight: 500, backgroundColor: '#0f1420',
    title: appTitle(), icon: path.join(__dirname, 'icon.png'), show: !process.argv.includes('--hidden'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false },
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (OK_URL.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (OK_URL.test(url)) shell.openExternal(url); } });
  /* stały dostęp: zamknięcie okna chowa program do zasobnika, żeby komputer pozostał osiągalny */
  win.on('close', (e) => { if (always.on && !quitting) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; lan.stopAll(); if (terms) terms.closeAll(); privacy(false); sessionBar(null); });
}

/* ---------------- stały dostęp do własnych komputerów ---------------- */
let always = { on: false }, tray = null, quitting = false, awakeId = null;
const showWin = () => { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); };
function setAlways(o) {
  always = { on: !!(o && o.on), awake: !!(o && o.awake), open: String((o && o.open) || 'Open'), quit: String((o && o.quit) || 'Quit') };
  const wake = always.on && always.awake;
  if (wake && awakeId === null) awakeId = powerSaveBlocker.start('prevent-app-suspension');
  if (!wake && awakeId !== null) { powerSaveBlocker.stop(awakeId); awakeId = null; }
  if (!always.on) { if (tray) tray.destroy(); tray = null; if (win && !win.isVisible()) showWin(); return; }
  try {
    if (!tray) { tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 32, height: 32 })); tray.on('click', showWin); }
    tray.setToolTip(appTitle());
    tray.setContextMenu(Menu.buildFromTemplate([{ label: always.open, click: showWin }, { type: 'separator' }, { label: always.quit, click: () => { quitting = true; app.quit(); } }]));
  } catch { always.on = false; /* brak zasobnika (niektóre Linuksy): okno zamyka się zwyczajnie */ }
}
ipcMain.on('always', (e, o) => setAlways(o));
ipcMain.on('openUrl', (e, u) => { if (/^https:\/\//i.test(String(u))) shell.openExternal(String(u)); });
/* zapytania do Google (logowanie i ukryty folder programu na Dysku) – tylko te dwa adresy */
const G_OK = /^https:\/\/(oauth2|www)\.googleapis\.com\/(token|device\/code|(upload\/)?drive\/v3\/files([\/?]|$))/;
ipcMain.handle('gfetch', async (e, method, url, headers, body) => {
  if (!G_OK.test(String(url)) || !['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) return { status: 0, text: '' };
  const r = await net.fetch(String(url), { method, headers: headers || {}, body: body == null ? undefined : String(body), redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(30000) });
  return { status: r.status, text: await r.text() };
});

/* ---------------- wstrzykiwanie wejścia ---------------- */
function helperPath() {
  const p = app.isPackaged ? path.join(process.resourcesPath, 'PakerInput.exe') : path.join(__dirname, 'helper', 'PakerInput.exe');
  return fs.existsSync(p) ? p : null;
}
let xdotool = undefined;
function hasXdotool() { if (xdotool === undefined) { try { cp.execFileSync('xdotool', ['version'], { stdio: 'ignore' }); xdotool = true; } catch { xdotool = false; } } return xdotool; }
function canControl() { return isWin ? !!helperPath() : isLinux ? (hasXdotool() && !process.env.WAYLAND_DISPLAY) : false; }
function sendHelper(line) {
  if (!helper || helper.killed || helper.exitCode !== null) {
    if (isWin) { const h = helperPath(); if (!h) return; helper = cp.spawn(h, [], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true }); }
    else if (isLinux && hasXdotool()) helper = cp.spawn('xdotool', ['-'], { stdio: ['pipe', 'ignore', 'ignore'] });
    else return;
    helper.on('error', () => { helper = null; });
    helper.stdin.on('error', () => { helper = null; });
  }
  try { helper.stdin.write(line + '\n'); } catch { helper = null; }
}
function displayFor() {
  const all = screen.getAllDisplays();
  return all.find((d) => String(d.id) === String(curDisplay)) || screen.getPrimaryDisplay();
}
function toScreen(x, y) {
  const d = displayFor(), b = d.bounds;
  const p = { x: Math.round(b.x + Math.min(1, Math.max(0, x)) * (b.width - 1)), y: Math.round(b.y + Math.min(1, Math.max(0, y)) * (b.height - 1)) };
  if (isWin) return screen.dipToScreenPoint(p);
  return { x: Math.round(p.x * (isLinux ? 1 : d.scaleFactor)), y: Math.round(p.y * (isLinux ? 1 : d.scaleFactor)) };
}
const XBTN = { left: 1, middle: 2, right: 3 };
function input(m) {
  if (!canControl()) return;
  const e = m.e;
  if (e === 'mm' || ((e === 'md' || e === 'mu') && m.x != null)) {
    const p = toScreen(+m.x, +m.y);
    sendHelper(isWin ? `M ${p.x} ${p.y}` : `mousemove ${p.x} ${p.y}`);
  }
  if (e === 'md' || e === 'mu') {
    const b = ['left', 'right', 'middle'].includes(m.b) ? m.b : 'left';
    sendHelper(isWin ? `${e === 'md' ? 'D' : 'U'} ${b[0]}` : `${e === 'md' ? 'mousedown' : 'mouseup'} ${XBTN[b]}`);
  } else if (e === 'wh') {
    const dy = Math.max(-2400, Math.min(2400, Math.round(-(+m.dy || 0) * 1.2))), dx = Math.max(-2400, Math.min(2400, Math.round((+m.dx || 0) * 1.2)));
    if (isWin) sendHelper(`W ${dy} ${dx}`);
    else { const n = Math.min(10, Math.max(1, Math.round(Math.abs(dy) / 120))); if (dy) sendHelper(`click --repeat ${n} ${dy > 0 ? 4 : 5}`); }
  } else if (e === 'kd' || e === 'ku') {
    key(String(m.code || ''), e === 'kd', String(m.key || ''));
  } else if (e === 'combo' && Array.isArray(m.keys)) {
    const ks = m.keys.slice(0, 5).map(String);
    ks.forEach((k) => key(k, true, '')); ks.slice().reverse().forEach((k) => key(k, false, ''));
  } else if (e === 'txt') {
    const s = String(m.s || '').slice(0, 5000);
    if (isWin) sendHelper('T ' + Buffer.from(s, 'utf8').toString('base64'));
    else sendHelper('type --delay 5 ' + JSON.stringify(s).replace(/\n/g, ' '));
  }
}
function key(code, down, ch) {
  if (isWin) {
    const k = VK.win[code];
    if (k) sendHelper(`K ${k[0]} ${down ? 1 : 0} ${k[1] ? 1 : 0}`);
    else if (ch && down) sendHelper('T ' + Buffer.from(ch, 'utf8').toString('base64'));
  } else if (isLinux) {
    const k = VK.x11[code];
    if (k) sendHelper(`${down ? 'keydown' : 'keyup'} ${k}`);
    else if (ch && down) sendHelper('type ' + JSON.stringify(ch));
  }
}

/* ---------------- ochrona przed oszustwami: tytuły widocznych okien ---------------- */
let watcher = null, watchTimer = null, lastTitles = null;
function emitTitles(t) { if (t !== lastTitles) { lastTitles = t; if (win) win.webContents.send('fg', t); } }
function guardWatch(on) {
  if (!on) { try { watcher && watcher.kill(); } catch { /* nic */ } watcher = null; clearInterval(watchTimer); watchTimer = null; return; }
  if (isWin) {
    if (watcher) return;
    const h = helperPath(); if (!h) return;
    watcher = cp.spawn(h, ['--watch'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    let buf = '';
    watcher.stdout.on('data', (d) => {
      buf += d.toString('latin1'); let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line.startsWith('W ')) emitTitles(Buffer.from(line.slice(2), 'base64').toString('utf8')); }
    });
    watcher.on('exit', () => { watcher = null; });
  } else if (isLinux && hasXdotool() && !watchTimer) {
    watchTimer = setInterval(() => cp.execFile('xdotool', ['getactivewindow', 'getwindowname'], { timeout: 900 }, (e, out) => { if (!e) emitTitles(String(out).trim()); }), 1000);
  }
}

/* ---------------- zasłonięcie ekranu ---------------- */
function privacy(on) {
  for (const w of covers.values()) if (!w.isDestroyed()) w.destroy();
  covers.clear();
  globalShortcut.unregister('CommandOrControl+Alt+Shift+U');
  if (!on || !isWin) return;
  for (const d of screen.getAllDisplays()) {
    const w = new BrowserWindow({
      x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, frame: false, show: false, skipTaskbar: true, resizable: false, movable: false,
      focusable: false, alwaysOnTop: true, backgroundColor: '#000000', fullscreenable: false, hasShadow: false,
      webPreferences: { contextIsolation: true, sandbox: true },
    });
    w.setContentProtection(true); /* WDA_EXCLUDEFROMCAPTURE: monitor czarny, przechwytywany obraz bez zasłony */
    w.setAlwaysOnTop(true, 'screen-saver');
    w.setIgnoreMouseEvents(true);
    w.loadFile(path.join(__dirname, 'cover.html'), { query: { t: barTexts.blanked || '', h: barTexts.hint || '' } });
    w.once('ready-to-show', () => { w.showInactive(); w.setBounds(d.bounds); if (bar && !bar.isDestroyed()) bar.moveTop(); });
    covers.set(d.id, w);
  }
  /* skrót zawsze odsłania ekran – działa też, gdy osoba pomagająca nie reaguje */
  globalShortcut.register('CommandOrControl+Alt+Shift+U', () => { if (win) win.webContents.send('bar', 'unblank'); });
}

/* ---------------- pasek sesji (widzi go tylko osoba przy komputerze) ---------------- */
let barTexts = {};
let barHideTimer = null, barPrivacy = false, barShownAt = 0, barHidden = false;
/* pasek chowa się u góry ekranu i wysuwa po najechaniu kursorem na górną krawędź (gdy ekran zasłonięty – zawsze widoczny) */
function barAutoHide() {
  if (barHideTimer) return;
  barHideTimer = setInterval(() => {
    if (!bar || bar.isDestroyed()) { clearInterval(barHideTimer); barHideTimer = null; return; }
    const pd = screen.getPrimaryDisplay().workArea, b = bar.getBounds(), p = screen.getCursorScreenPoint();
    const overX = p.x >= b.x - 20 && p.x <= b.x + b.width + 20;
    const hot = overX && p.y <= pd.y + (barHidden ? 3 : b.height + 6);
    const keep = barPrivacy || Date.now() - barShownAt < 4000 || hot;
    if (keep && barHidden) { bar.setPosition(b.x, pd.y + 6); barHidden = false; }
    else if (!keep && !barHidden) { bar.setPosition(b.x, pd.y - b.height + 10); barHidden = true; }
  }, 120);
}
function sessionBar(st) {
  if (!st) { if (barHideTimer) { clearInterval(barHideTimer); barHideTimer = null; } barHidden = false; if (bar && !bar.isDestroyed()) bar.destroy(); bar = null; return; }
  barPrivacy = !!st.privacy;
  barTexts = st.t || barTexts;
  barTexts.hint = 'Ctrl+Alt+Shift+U';
  const pd = screen.getPrimaryDisplay().workArea, W = 640, H = 52;
  if (!bar || bar.isDestroyed()) {
    bar = new BrowserWindow({
      width: W, height: H, x: Math.round(pd.x + (pd.width - W) / 2), y: pd.y + 6, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true,
      transparent: true, hasShadow: false, focusable: true, minimizable: false, maximizable: false, fullscreenable: false,
      webPreferences: { preload: path.join(__dirname, 'bar-preload.js'), contextIsolation: true, sandbox: true },
    });
    bar.setContentProtection(true);
    bar.setAlwaysOnTop(true, 'screen-saver', 1);
    bar.loadFile(path.join(__dirname, 'bar.html'));
    bar.webContents.once('did-finish-load', () => bar && bar.webContents.send('state', st));
    barShownAt = Date.now(); barHidden = false; barAutoHide();
    if (win && !win.isMinimized()) win.minimize(); /* pulpit widoczny dla osoby pomagającej */
  } else bar.webContents.send('state', st);
}

/* ---------------- programy i akcje (Windows) ---------------- */
const PS = (script) => new Promise((res) => {
  cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' }, (err, out) => res(err ? '' : out));
});
/* Windows 7 ma PowerShell 2.0, bez ConvertTo-Json: każdy program to wiersz pól w base64 */
const OLD = parseInt(process.versions.electron, 10) === 22, FIELDS = ['DisplayName', 'DisplayVersion', 'Publisher', 'UninstallString'];
const OLD_LIST = `ForEach-Object { $p=$_; (@('${FIELDS.join("','")}') | ForEach-Object { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$p.$_)) }) -join '|' }`;
const oldList = (t) => String(t || '').split(/\s+/).filter((l) => l.includes('|')).map((l) => Object.fromEntries(l.split('|').map((x, i) => [FIELDS[i], Buffer.from(x, 'base64').toString('utf8')])));
let progCache = [];
async function programs() {
  if (!isWin) return [];
  const out = await PS(`[Console]::OutputEncoding=[Text.Encoding]::UTF8; $k='HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'; Get-ItemProperty $k -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -and $_.UninstallString -and -not $_.SystemComponent -and -not $_.ParentKeyName } | Select-Object DisplayName,DisplayVersion,Publisher,UninstallString,PSPath | ` + (OLD ? OLD_LIST : 'ConvertTo-Json -Compress') + '; exit 0');
  let list = []; try { list = OLD ? oldList(out) : JSON.parse(out || '[]'); } catch { list = []; }
  if (!Array.isArray(list)) list = [list];
  const seen = new Set();
  progCache = list.filter((p) => p && p.DisplayName && !seen.has(p.DisplayName + p.DisplayVersion) && seen.add(p.DisplayName + p.DisplayVersion))
    .map((p, i) => ({ id: 'p' + i, name: String(p.DisplayName), ver: String(p.DisplayVersion || ''), pub: String(p.Publisher || ''), cmd: String(p.UninstallString) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return progCache.map(({ id, name, ver, pub }) => ({ id, name, ver, pub }));
}
function uninstall(id) {
  const p = progCache.find((x) => x.id === id); if (!p || !isWin) return false;
  let cmd = p.cmd.trim();
  const msi = /msiexec(\.exe)?\s+\/[IX]\s*(\{[0-9A-F-]+\})/i.exec(cmd);
  if (msi) cmd = `msiexec.exe /x ${msi[2]}`;
  try { cp.spawn('cmd.exe', ['/d', '/s', '/c', 'start "" ' + cmd], { windowsHide: true, detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref(); return true; } catch { return false; }
}
function action(a) {
  const run = (f, args) => { try { cp.spawn(f, args, { detached: true, stdio: 'ignore', windowsHide: false }).unref(); return true; } catch { return false; } };
  if (isWin) {
    if (a === 'settings') return shell.openExternal('ms-settings:').then(() => true, () => false);
    if (a === 'control') return run('control.exe', []);
    if (a === 'taskmgr') return run('taskmgr.exe', []);
    if (a === 'lock') return run('rundll32.exe', ['user32.dll,LockWorkStation']);
    if (a === 'restart') return run('shutdown.exe', ['/r', '/t', '10', '/c', 'Remote Help by Paker']);
  } else if (isLinux && a === 'lock') return run('loginctl', ['lock-session']);
  return false;
}

/* ---------------- pliki ---------------- */
function saveFile(name, bytes) {
  const dir = saveDir();
  const safe = String(name).replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/^\.+/, '_').slice(0, 180) || 'plik';
  const ext = path.extname(safe), base = safe.slice(0, safe.length - ext.length);
  let p = path.join(dir, safe), i = 1;
  while (fs.existsSync(p)) p = path.join(dir, `${base} (${i++})${ext}`);
  fs.writeFileSync(p, Buffer.from(bytes));
  return p;
}

/* ---------------- wysyłanie i odbieranie plików między sparowanymi urządzeniami ----------------
   Okno dostaje tylko znaczniki plików, które użytkownik sam wskazał (przeciągnięcie albo okno wyboru), nigdy dowolną ścieżkę. */
const outFile = () => path.join(app.getPath('userData'), 'files-out.json');
let outMap = null;
const outs = () => { if (!outMap) { try { outMap = new Map(Object.entries(JSON.parse(fs.readFileSync(outFile(), 'utf8')))); } catch { outMap = new Map(); } } return outMap; };
const outSave = () => { try { fs.writeFileSync(outFile(), JSON.stringify(Object.fromEntries(outs()))); } catch { /* kolejka zniknie po zamknięciu */ } };
async function outAdd(paths) {
  const r = [];
  for (const p of (Array.isArray(paths) ? paths : []).slice(0, 500)) {
    try { const st = await fs.promises.stat(String(p)); if (!st.isFile()) { r.push({ dir: true, name: path.basename(String(p)) }); continue; }
      const k = require('crypto').randomBytes(12).toString('hex'); outs().set(k, String(p)); r.push({ token: k, name: path.basename(String(p)), size: st.size }); } catch { /* brak dostępu */ }
  }
  outSave(); return r;
}
const inn = new Map(), received = new Set(); let innSeq = 0;
const freeName = (dir, name) => {
  const safe = String(name).replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/^\.+/, '_').replace(/[. ]+$/, '').slice(0, 180) || 'plik';
  const base0 = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(safe) ? '_' + safe : safe, ext = path.extname(base0), base = base0.slice(0, base0.length - ext.length);
  let p = path.join(dir, base0), i = 1; while (fs.existsSync(p)) p = path.join(dir, `${base} (${i++})${ext}`); return p;
};
const FILES = {
  add: outAdd,
  pick: async () => { const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] }); return r.canceled ? [] : outAdd(r.filePaths); },
  size: async (k) => { const p = outs().get(String(k)); try { return p ? (await fs.promises.stat(p)).size : -1; } catch { return -1; } },
  read: async (k, off, len) => {
    const p = outs().get(String(k)); if (!p) throw new Error('changed');
    const f = await fs.promises.open(p, 'r'); try { const b = Buffer.alloc(Math.min(4 << 20, Number(len))); const { bytesRead } = await f.read(b, 0, b.length, Number(off)); return b.subarray(0, bytesRead); } finally { await f.close(); }
  },
  drop: (k) => { outs().delete(String(k)); outSave(); },
  inOpen: async (name, size) => {
    const dir = saveDir();
    if (size > 0 && fs.promises.statfs) { const s = await fs.promises.statfs(dir).catch(() => null); if (s && s.bavail * s.bsize < size + (64 << 20)) throw new Error('disk'); }
    const id = ++innSeq, tmp = path.join(dir, `.paker-${process.pid}-${id}.part`); inn.set(id, { name, dir, tmp, f: await fs.promises.open(tmp, 'wx') }); return id;
  },
  inWrite: async (id, u8) => { const x = inn.get(id); if (!x) throw new Error('disk'); const b = Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength); let o = 0; while (o < b.length) o += (await x.f.write(b, o)).bytesWritten; },
  inEnd: async (id, ok) => {
    const x = inn.get(id); if (!x) return ''; inn.delete(id); await x.f.close().catch(() => {});
    if (!ok) { await fs.promises.unlink(x.tmp).catch(() => {}); return ''; }
    try { const p = freeName(x.dir, x.name); await fs.promises.rename(x.tmp, p); received.add(p); return p; } catch { await fs.promises.unlink(x.tmp).catch(() => {}); return ''; }
  },
  show: (p) => { if (received.has(String(p))) shell.showItemInFolder(String(p)); },
  dir: () => shell.openPath(saveDir()),
  note: (title, body, p) => { try { const n = new Notification({ title: String(title), body: String(body), icon: path.join(__dirname, 'icon.png') }); n.on('click', () => FILES.show(p)); n.show(); } catch { /* system bez powiadomień */ } },
};
ipcMain.handle('files', (e, op, ...a) => (Object.prototype.hasOwnProperty.call(FILES, op) ? FILES[op](...a) : null));

/* ---------------- urządzenia w sieci ---------------- */
const lan = new Lan((type, key, v) => { if (win && !win.isDestroyed()) win.webContents.send('lan', type, key, v); });
const LAN_OPS = ['connect', 'write', 'deliver', 'ack', 'close', 'finish', 'stopLocal'];
ipcMain.on('lan', (e, op, ...a) => { if (LAN_OPS.includes(op)) lan[op](...a); });
ipcMain.handle('lanListen', (e, host, port) => lan.listen(String(host), Number(port)).catch(() => null));
ipcMain.handle('lanSpare', async (e, host, ports) => { await Promise.all((Array.isArray(ports) ? ports : []).slice(0, 400).map((p) => lan.listen(String(host), Number(p), true).catch(() => null))); });
/* otwiera lokalny adres tunelu w odpowiednim programie; false = tego systemu nie obsługujemy, interfejs pokaże adres */
const run = (r) => new Promise((res) => {
  if (!r) { res(false); return; }
  try { const p = cp.spawn(r[0], r[1], Object.assign({ detached: true, stdio: 'ignore' }, r[2])); p.on('error', () => res(false)); p.on('spawn', () => { p.unref(); res(true); }); } catch { res(false); }
});
ipcMain.handle('lanRun', async (e, kind, at, port, user) => {
  at = String(at); port = Number(port); user = String(user || 'root');
  if (!/^127(\.\d{1,3}){3}$/.test(at) || !(port > 0 && port < 65536) || !/^[A-Za-z0-9._][A-Za-z0-9._-]{0,31}$/.test(user)) return false;
  if (kind === 'http' || kind === 'https') { await shell.openExternal(`${kind}://${at}:${port}/`); return true; }
  if (isWin && kind === 'ftp') return run(['explorer.exe', [`ftp://${user}@${at}:${port}/`]]);
  if (isWin && kind === 'rdp') return run(['mstsc.exe', [`/v:${at}:${port}`]]);
  return false;
});

/* ---------------- terminal SSH i Telnet ---------------- */
let terms = null;
const term = () => terms || (terms = new Terms((id, ...a) => { if (win && !win.isDestroyed()) win.webContents.send('term', id, ...a); }, path.join(app.getPath('userData'), 'ssh-known.json')));
const ipkPath = () => (app.isPackaged ? path.join(process.resourcesPath, 'paker-remote.ipk') : path.join(__dirname, '..', 'enigma', 'dist', 'paker-remote.ipk'));
ipcMain.handle('termOpen', (e, o) => term().open(o || {}));
ipcMain.on('term', (e, op, id, ...a) => { if (op === 'install') term().install(id, ipkPath()); else if (['write', 'resize', 'answer', 'shown', 'restart', 'close'].includes(op)) term()[op](id, ...a); });

/* ---------------- zapamiętane hasła: szyfrowane kontem użytkownika systemu (DPAPI, Pęk kluczy, libsecret) ---------------- */
const canSave = () => { try { return safeStorage.isEncryptionAvailable() && !(isLinux && safeStorage.getSelectedStorageBackend() === 'basic_text'); } catch { return false; } };
ipcMain.handle('secret', (e, op, v) => {
  try {
    if (!canSave()) return '';
    return op === 'enc' ? safeStorage.encryptString(String(v)).toString('base64') : safeStorage.decryptString(Buffer.from(String(v), 'base64'));
  } catch { return ''; }
});

/* ---------------- IPC ---------------- */
ipcMain.on('sync', (e, k, v) => {
  if (k === 'hostname') e.returnValue = os.hostname();
  else if (k === 'platform') e.returnValue = process.platform;
  else if (k === 'version') e.returnValue = app.getVersion();
  else if (k === 'canSave') e.returnValue = canSave();
  else if (k === 'lanNets') e.returnValue = lanNets();
  else if (k === 'canControl') e.returnValue = canControl();
  else if (k === 'clipRead') e.returnValue = clipboard.readText();
  else if (k === 'loginItem') e.returnValue = isWin ? app.getLoginItemSettings().openAtLogin : false;
  else e.returnValue = null;
});
ipcMain.on('clipWrite', (e, s) => clipboard.writeText(String(s)));
ipcMain.on('input', (e, m) => input(m || {}));
ipcMain.on('useDisplay', (e, id) => { curDisplay = id; });
ipcMain.on('privacy', (e, on) => privacy(!!on));
ipcMain.on('guardWatch', (e, on) => guardWatch(!!on));
ipcMain.on('sessionBar', (e, st) => sessionBar(st));
ipcMain.on('setLang', (e, l) => { lang = String(l); });
ipcMain.on('loginItem', (e, on) => { if (isWin) app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] }); });
ipcMain.on('attention', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.setAlwaysOnTop(true); win.focus(); win.flashFrame(true);
  setTimeout(() => win && win.setAlwaysOnTop(false), 1500);
});
ipcMain.on('barAction', (e, a) => { if (win) win.webContents.send('bar', String(a)); if (a === 'open' && win) { win.restore(); win.show(); win.focus(); } });
ipcMain.handle('sources', async () => {
  const src = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
  const ds = screen.getAllDisplays();
  return src.map((s, i) => {
    const d = ds.find((x) => String(x.id) === String(s.display_id)) || ds[i] || screen.getPrimaryDisplay();
    return { id: s.id, name: s.name, display_id: String(d.id), w: Math.round(d.size.width * d.scaleFactor), h: Math.round(d.size.height * d.scaleFactor) };
  });
});
ipcMain.handle('programs', () => programs());
ipcMain.handle('uninstall', (e, id) => uninstall(String(id)));
ipcMain.handle('action', (e, a) => action(String(a)));
ipcMain.handle('saveFile', (e, name, bytes) => { try { return saveFile(name, bytes); } catch { return ''; } });

Menu.setApplicationMenu(null);
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showWin);
  app.on('before-quit', () => { quitting = true; });
  app.whenReady().then(() => {
    nativeTheme.themeSource = 'system';
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(['media', 'display-capture', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'fullscreen'].includes(permission)));
    session.defaultSession.setPermissionCheckHandler((wc, permission) => ['media', 'display-capture', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'].includes(permission));
    createWindow();
  });
  app.on('will-quit', () => { for (const x of inn.values()) { try { fs.unlinkSync(x.tmp); } catch { /* nic */ } } globalShortcut.unregisterAll(); guardWatch(false); try { helper && helper.kill(); } catch { /* nic */ } });
  app.on('window-all-closed', () => app.quit());
}

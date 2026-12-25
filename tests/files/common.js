/* Wspólne dla prób wysyłania plików: uruchamianie programu na komputer w osobnym profilu. */
const { _electron } = require('playwright'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), assert = require('assert');
const broker = require('./broker.js'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (f) => new Promise((r) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', (d) => h.update(d)).on('end', () => r(h.digest('hex'))); });
const root = path.join(__dirname, '..', '..'), PORT = 18083;
const start = async (name, dir) => {
  fs.mkdirSync(path.join(dir, 'pulpit'), { recursive: true });
  const a = await _electron.launch({ executablePath: require(path.join(root, 'desktop', 'node_modules', 'electron')), args: ['--no-sandbox', '--lang=pl', '--user-data-dir=' + dir, path.join(__dirname, 'electron-main.js')], env: { ...process.env, PROBA_PULPIT: path.join(dir, 'pulpit'), LANG: 'pl_PL.UTF-8' } });
  const p = await a.firstWindow(); p.on('pageerror', (e) => { console.log(name, 'BŁĄD', e.message); process.exitCode = 1; });
  await p.waitForSelector('#filesBtn', { state: 'attached' });
  if (!(await p.evaluate(() => JSON.parse(localStorage.getItem('paker-remote-cfg')).signal))) { await p.evaluate(([n, u]) => { const c = JSON.parse(localStorage.getItem('paker-remote-cfg')); c.signal = u; c.name = n; localStorage.setItem('paker-remote-cfg', JSON.stringify(c)); localStorage.setItem('paker-remote-lang', '"pl"'); location.reload(); }, [name, 'ws://127.0.0.1:' + PORT]); await wait(1500); }
  return { a, p, dir, got: (all) => { const out = []; const w = (d) => { if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) { const q = path.join(d, f); fs.statSync(q).isDirectory() ? w(q) : out.push(q); } }; w(path.join(dir, 'pulpit')); return all ? out : out.filter((f) => !f.endsWith('.part')); } };
};
const until = async (what, f, ms = 40000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await f(); if (v) { console.log('OK', what, ((Date.now() - t) / 1000).toFixed(1) + ' s'); return v; } await wait(200); } throw new Error(what); };
const give = (x, files) => x.a.evaluate(({ dialog }, l) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: l }); }, files);
const send = async (x, files) => { await give(x, files); if (!(await x.p.$('#fBox'))) await x.p.click('#filesBtn'); await x.p.click('#fPick'); await x.p.waitForFunction(() => !document.querySelector('#fClear').hidden); await x.p.click('#fPeers .btn'); };
module.exports = { fs, os, path, crypto, assert, broker, wait, sha, start, until, give, send, PORT };

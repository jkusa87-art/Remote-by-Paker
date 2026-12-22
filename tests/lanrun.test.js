// Polecenia SSH i instalacji wtyczki: podstawiony program „ssh” zapisuje, co dostał (Windows: prawdziwe cmd i okna „start”).
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const LR = require('../desktop/lanrun.js');
const win = process.platform === 'win32', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkr test ')), log = path.join(dir, 'log.json');
const ipk = path.join(dir, "it's.ipk"), data = Buffer.from(Array.from({ length: 70000 }, (_, i) => (i * 7) & 255)); fs.writeFileSync(ipk, data);
fs.writeFileSync(path.join(dir, 'stub.js'), `const fs=require('fs');const go=(b)=>{fs.writeFileSync(process.env.PKR_LOG+'.t',JSON.stringify({a:process.argv.slice(2),n:b.length,h:require('crypto').createHash('sha256').update(b).digest('hex')}));fs.renameSync(process.env.PKR_LOG+'.t',process.env.PKR_LOG)};process.stdin.isTTY?go(Buffer.alloc(0)):go(fs.readFileSync(0));`);
if (win) fs.writeFileSync(path.join(dir, 'ssh.cmd'), `@"${process.execPath}" "${path.join(dir, 'stub.js')}" %*\r\n`);
else fs.writeFileSync(path.join(dir, 'ssh'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(dir, 'stub.js')}" "$@"\n`, { mode: 0o755 });
const env = Object.assign({}, process.env, { PKR_LOG: log }); const pk = Object.keys(env).find((k) => /^path$/i.test(k)); env[pk] = dir + path.delimiter + env[pk];
const result = async () => { for (let i = 0; i < 100; i++) { if (fs.existsSync(log)) { const r = JSON.parse(fs.readFileSync(log)); fs.unlinkSync(log); return r; } await new Promise((r) => setTimeout(r, 200)); } throw new Error('ssh nie został uruchomiony'); };
const run = (r) => cp.spawn(r[0], r[1], Object.assign({ detached: true, stdio: 'ignore', env }, r[2])).unref();
const base = ['-o', 'HostKeyAlias=paker-1-192.168.1.5', '-o', 'HostKeyAlgorithms=+ssh-rsa', '-p', '22', 'root@127.77.1.5'];

for (const f of [LR.windows.bind(null, 'ssh'), LR.windowsInstall.bind(null, ipk), LR.shellInstall.bind(null, ipk)]) {
  for (const bad of [['1.2.3.4', 22, 'root'], ['127.0.0.1', 0, 'root'], ['127.0.0.1', 22, 'a b'], ['127.0.0.1', 22, '-oProxyCommand=x'], ['127.0.0.1', 22, 'a&calc'], ['127.0.0.1&calc', 22, 'root']]) assert.ok(!f(...bad, 'x'), bad.join());
}
assert.ok(!LR.windowsInstall(ipk + 'brak', '127.0.0.1', 22, 'root', 'x'));
assert.ok(!/[&|<>"]/.test(LR.windows('ssh', '127.0.0.1', 22, 'root', 'a"&calc|<x>')[1][2].replace('start "SSH" ', '')));
(async () => {
  if (win) {
    run(LR.windows('ssh', '127.77.1.5', 22, 'root', 'paker-1-192.168.1.5')); assert.deepEqual((await result()).a, base);
    run(LR.windowsInstall(ipk, '127.77.1.5', 22, 'root', 'paker-1-192.168.1.5'));
  } else cp.execSync(LR.shellInstall(ipk, '127.77.1.5', 22, 'root', 'paker-1-192.168.1.5'), { env });
  const r = await result();
  assert.deepEqual(r.a.slice(0, -1), base); assert.match(r.a.at(-1), /^cat > \/tmp\/paker-remote\.ipk && opkg install .* && paker-remote show; rm -f \/tmp\/paker-remote\.ipk$/);
  assert.equal(r.n, data.length); assert.equal(r.h, require('crypto').createHash('sha256').update(data).digest('hex'));
  console.log('OK – SSH i instalacja wtyczki (' + process.platform + ')'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

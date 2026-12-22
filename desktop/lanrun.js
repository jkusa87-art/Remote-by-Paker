/* Polecenia otwierające adres tunelu w programach Windows oraz instalacja wtyczki na dekoderze przez SSH. */
const fs = require('fs'), os = require('os'), path = require('path');

const okAt = (at, port) => /^127(\.\d{1,3}){3}$/.test(at) && Number.isInteger(port) && port > 0 && port < 65536;
const okUser = (u) => /^[A-Za-z0-9._][A-Za-z0-9._-]{0,31}$/.test(u);
const alias = (s) => String(s || '').replace(/[^A-Za-z0-9.-]/g, '').replace(/^-+/, '').slice(0, 60) || 'paker';
/* klucz serwera zapamiętywany pod nazwą urządzenia, a nie lokalnego adresu – ten bywa wspólny dla różnych sieci */
const sshArgs = (at, port, user, al) => `-o HostKeyAlias=${alias(al)} -o HostKeyAlgorithms=+ssh-rsa -p ${port} ${user}@${at}`;
const REMOTE = 'cat > /tmp/paker-remote.ipk && opkg install --force-reinstall /tmp/paker-remote.ipk && paker-remote show; rm -f /tmp/paker-remote.ipk';

/* zwraca [program, argumenty, opcje] albo null */
function windows(kind, at, port, user, al) {
  if (!okAt(at, port) || !okUser(user)) return null;
  if (kind === 'ftp') return ['explorer.exe', [`ftp://${user}@${at}:${port}/`], {}];
  if (kind === 'rdp') return ['mstsc.exe', [`/v:${at}:${port}`], {}];
  if (kind === 'ssh') return ['cmd.exe', ['/d', '/c', `start "SSH" cmd /k ssh ${sshArgs(at, port, user, al)}`], { windowsVerbatimArguments: true, windowsHide: true }];
  return null;
}
/* okno z ssh, do którego trafia pakiet; hasło dekodera wpisuje się w tym oknie i nigdzie się go nie zapisuje */
function windowsInstall(ipk, at, port, user, al) {
  if (!okAt(at, port) || !okUser(user) || !fs.existsSync(ipk)) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paker-'));
  fs.copyFileSync(ipk, path.join(dir, 'paker-remote.ipk'));
  fs.writeFileSync(path.join(dir, 'instaluj.cmd'), ['@echo off', 'chcp 65001 >nul', 'cd /d "%~dp0"', `ssh ${sshArgs(at, port, user, al)} "${REMOTE}" < paker-remote.ipk`, 'echo.', 'pause', ''].join('\r\n'));
  return ['cmd.exe', ['/d', '/c', 'start "Paker" instaluj.cmd'], { cwd: dir, windowsVerbatimArguments: true, windowsHide: true }];
}
/* Linux i Mac: gotowe polecenie do schowka */
function shellInstall(ipk, at, port, user, al) {
  if (!okAt(at, port) || !okUser(user) || !fs.existsSync(ipk)) return '';
  return `ssh ${sshArgs(at, port, user, al)} '${REMOTE}' < '${ipk.replace(/'/g, `'\\''`)}'`;
}
module.exports = { windows, windowsInstall, shellInstall };

/* Lista programów bez ConvertTo-Json (Windows 7 ma PowerShell 2.0). Bierze polecenie wprost z main.js. Tylko Windows. */
const fs = require('fs'), path = require('path'), assert = require('assert'), { execFileSync } = require('child_process');
const s = fs.readFileSync(path.join(__dirname, '../desktop/main.js'), 'utf8'), cut = (a, b) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a)));
const script = new Function('process', cut('const OLD = ', 'let progCache') + '\nreturn [' + /await PS\((`\[Console\][\s\S]*?ConvertTo-Json -Compress'\) \+ '; exit 0')\)/.exec(s)[1] + ', oldList];')({ versions: { electron: '22.3.27' } });
const list = script[1](execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script[0]], { encoding: 'utf8', maxBuffer: 3e7 }));
assert(!/ConvertTo-Json/.test(script[0])); assert(list.length > 3 && list.every((p) => p.DisplayName && p.UninstallString), JSON.stringify(list.slice(0, 3))); console.log('Lista programów bez ConvertTo-Json: ' + list.length);

// Kopiuje wspólne pliki (../shared) do app/, żeby trafiły do paczki.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'shared'), dst = path.join(__dirname, 'app');
fs.mkdirSync(dst, { recursive: true });
for (const f of fs.readdirSync(src)) if (!/^(sw\.js|manifest\.webmanifest)$/.test(f)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
/* terminal: tylko w wersji na komputer */
const x = path.join(__dirname, 'node_modules', '@xterm');
for (const [f, t] of [['xterm/lib/xterm.js', 'xterm.js'], ['xterm/css/xterm.css', 'xterm.css'], ['addon-fit/lib/addon-fit.js', 'xterm-fit.js']]) fs.copyFileSync(path.join(x, f), path.join(dst, t));
console.log('Zsynchronizowano pliki wspólne.');

// Kopiuje wspólne pliki (../shared) do app/, żeby trafiły do paczki.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'shared'), dst = path.join(__dirname, 'app');
fs.mkdirSync(dst, { recursive: true });
for (const f of fs.readdirSync(src)) if (!/^(sw\.js|manifest\.webmanifest)$/.test(f)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
console.log('Zsynchronizowano pliki wspólne.');

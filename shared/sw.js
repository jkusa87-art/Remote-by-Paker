const C = 'paker-remote-v2', F = ['./', 'index.html', 'qrcode.js', 'jsQR.js', 'i18n.js', 'rtc.js', 'guard.js', 'app.js', 'paker-ads.js', 'paker-theme.js', 'style.css', 'icon.png', 'icon-anim.webp'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => { if (e.request.method === 'GET') e.respondWith(fetch(e.request).catch(() => caches.match(e.request))); });

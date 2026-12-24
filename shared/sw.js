const C = 'paker-remote-v12', F = ['./', 'index.html', 'qrcode.js?v=1.6.6', 'jsQR.js?v=1.6.6', 'i18n.js?v=1.6.6', 'rtc.js?v=1.6.6', 'lan.js?v=1.6.6', 'guard.js?v=1.6.6', 'app.js?v=1.6.6', 'paker-ads.js?v=1.6.6', 'paker-theme.js?v=1.6.6', 'style.css?v=1.6.6', 'icon.png', 'icon-anim.webp'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => { if (e.request.method === 'GET') e.respondWith(fetch(e.request).catch(() => caches.match(e.request))); });

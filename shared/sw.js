const C = 'paker-remote-v12', F = ['./', 'index.html', 'qrcode.js?v=1.6.8', 'jsQR.js?v=1.6.8', 'i18n.js?v=1.6.8', 'rtc.js?v=1.6.8', 'lan.js?v=1.6.8', 'guard.js?v=1.6.8', 'app.js?v=1.6.8', 'paker-ads.js?v=1.6.8', 'paker-theme.js?v=1.6.8', 'style.css?v=1.6.8', 'icon.png', 'icon-anim.webp'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => { if (e.request.method === 'GET') e.respondWith(fetch(e.request).catch(() => caches.match(e.request))); });

// Macht die Seite ohne Netz nutzbar: erst Netz, dann der letzte gespeicherte Stand. Fremde Adressen (Datenbank) bleiben unberührt.
const C = 'seite-karten';
const FILES = ["./", "icon.png", "../gemeinsam/wolke.js", "fonts/fonts.css", "fonts/jersey-10-latin-400-normal.woff2", "fonts/rubik-latin-wght-normal.woff2", "data/sets.json", "css/album.css", "css/base.css", "css/forms.css", "css/platine.svg", "css/value.css", "js/app.js", "js/catalog.js", "js/chart.js", "js/demo.js", "js/embleme.js", "js/kinds.js", "js/market.js", "js/module.js", "js/platform.js", "js/store.js", "js/ui.js", "js/value.js", "js/views/add.js", "js/views/album.js", "js/views/cards.js", "js/views/detail.js", "js/views/home.js", "js/views/sales.js", "js/views/settings.js", "js/views/wishes.js"];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(u.pathname, k)).catch(() => {})); } return r; }).catch(() => caches.open(C).then(c => c.match(u.pathname, { ignoreSearch: true })).then(r => r || Response.error())));
});

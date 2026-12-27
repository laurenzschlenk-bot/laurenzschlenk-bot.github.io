// Macht die Seite ohne Netz nutzbar: erst Netz, dann der letzte gespeicherte Stand. Fremde Adressen (Datenbank) bleiben unberührt.
const C = 'seite-giessplan';
const FILES = ["./", "icon.png", "../gemeinsam/wolke.js", "fonts/fonts.css", "fonts/nunito-latin-wght-normal.woff2", "three/three.module.min.js", "three/controls/OrbitControls.js"];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(u.pathname, k)).catch(() => {})); } return r; }).catch(() => caches.open(C).then(c => c.match(u.pathname, { ignoreSearch: true })).then(r => r || Response.error())));
});

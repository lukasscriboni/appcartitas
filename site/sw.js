// Deja la app usable sin conexión: primero la red, y si falla, la última copia.
const CACHE = 'escaner-v3';
const BASE = ['./', 'index.html', 'estilo.css', 'js/app.js', 'js/codigo.js', 'js/lector.js', 'js/coleccion.js', 'js/imagen.js', 'js/obrero.js', 'manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const lector = u.hostname === 'cdn.jsdelivr.net';
  if (u.origin !== location.origin && !lector) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), copia = await cache.match(e.request);
    if (lector && copia) return copia; // versión fija: no cambia
    try {
      const r = await fetch(e.request);
      if (r.ok) e.waitUntil(cache.put(e.request, r.clone()));
      return r;
    } catch (err) { if (copia) return copia; throw err; }
  })());
});

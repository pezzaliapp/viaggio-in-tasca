// Prima la rete, poi la copia locale: online sei sempre aggiornato, offline l'app funziona.
const CACHE = 'viaggio-in-tasca-v14';
const FILE = ['./', 'css/stile.css', 'js/app.js', 'js/motore.js', 'js/richiesta.js', 'js/alloggi.js', 'data/luoghi.json', 'data/strade.json', 'data/live.json', 'data/parametri.json', 'data/aggiunte.json', 'manifest.webmanifest', 'fonts/overpass-latin-400-normal.woff2', 'fonts/overpass-latin-700-normal.woff2', 'fonts/overpass-latin-800-normal.woff2', 'icone/icona-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE)).then(() => self.skipWaiting())));
// il dominio è condiviso con le altre app: si cancellano solo le proprie copie
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('viaggio-in-tasca-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), copia = () => c.match(e.request, { ignoreSearch: true }).then(r => r ?? (e.request.mode === 'navigate' ? c.match('./') : undefined));
    try {
      // il limite di tempo vale solo se c'è già una copia da mostrare
      const r = await fetch(e.request, { cache: 'no-cache', ...(await copia() ? { signal: AbortSignal.timeout(6000) } : {}) });
      if (r.ok) { c.put(e.request, r.clone()); return r; }
      return (await copia()) ?? r;
    } catch { return (await copia()) ?? Response.error(); }
  })());
});

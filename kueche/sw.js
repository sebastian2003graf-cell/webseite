/* Offline-Speicher für diese App-Seite. Version ändert sich mit jedem neuen Hochladen der Skripte. */
const CACHE = 'stamm-app-1afa065be8';
const DATEIEN = ['./', '../assets/style.css', '../assets/orga.css', '../assets/konfig.js', '../assets/orga-rechnen.js', '../assets/orga.js'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN)
    .then(() => c.add('../assets/bilder/logo.png').catch(() => null))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.indexOf('stamm-app-') === 0 && x !== CACHE).map((x) => caches.delete(x))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return; // Schnittstelle und alles Fremde: nie speichern
  const seite = e.request.mode === 'navigate';
  const schluessel = seite ? './' : e.request;
  e.respondWith(caches.open(CACHE).then((c) => c.match(schluessel, { ignoreSearch: true }).then((alt) => {
    const bekannt = seite || DATEIEN.some((d) => d !== './' && u.pathname.endsWith(d.slice(2)));
    const neu = fetch(e.request).then((r) => { if (r && r.ok && bekannt) c.put(schluessel, r.clone()); return r; });
    return alt ? (neu.catch(() => null), alt) : neu;
  })));
});

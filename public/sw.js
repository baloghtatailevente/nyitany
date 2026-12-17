'use strict';
/* A felület offline is betöltődjön a bejáratnál.
   Elv: a hálózat az első, a gyorstár csak tartalék. Az API-t és a nyilvános
   jelentkezési oldalt soha nem fogjuk el. A gyorstárazandó fájlokat az oldal küldi át,
   így nem kell itt verziószámot karbantartani. */
const CACHE = 'nyitany-shell-v2';

self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type !== 'cache' || !Array.isArray(d.urls)) return;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (const u of d.urls) {
      try { const r = await fetch(u, { cache: 'reload' }); if (r.ok) await c.put(u, r.clone()); } catch (_) {}
    }
  })());
});

function shellRequest(req, url) {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith('/api/')) return false;
  if (url.pathname.startsWith('/j/')) return false;
  // a kivetítő és a szavazóoldal mindig élő adat, nem a szervezői felület része
  if (url.pathname.startsWith('/kivetito/') || url.pathname.startsWith('/sz/')) return false;
  // a szelfi-automata és a vendég képe sem
  if (url.pathname.startsWith('/foto/') || url.pathname.startsWith('/szelfi/')) return false;
  if (req.method !== 'GET') return false;
  return true;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (!shellRequest(e.request, url)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const net = await fetch(e.request);
      if (net && net.ok) c.put(e.request, net.clone()).catch(() => {});
      return net;
    } catch (_) {
      const hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      if (e.request.mode === 'navigate') {
        const idx = await c.match('/index.html', { ignoreSearch: true }) || await c.match('/', { ignoreSearch: true });
        if (idx) return idx;
      }
      return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});

// Macht die öffentliche Seite offline nutzbar. VERSION und DATEIEN setzt der Bau ein (server/offline.ts).
const VERSION = '__VERSION__';
const DATEIEN = __DATEIEN__;
const CACHE = `notebook-${VERSION}`;
const START = new URL('index.html', self.registration.scope).href;

// Alles oder nichts: Offline passen Seite, Schriften und Noten immer zusammen.
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(DATEIEN.map(async (d) => {
      // Die Version in der Adresse umgeht veraltete Kopien bei GitHub.
      const a = await fetch(`${d}?v=${VERSION}`, { cache: 'reload' });
      if (!a.ok) throw new Error(`${d}: ${a.status}`);
      await cache.put(new URL(d, self.registration.scope).href, new Response(a.body, { headers: a.headers }));
    }));
  } catch (f) {
    await caches.delete(CACHE);
    throw f;
  }
  await self.skipWaiting();
})()));

// Die vorherige Version bleibt liegen, eine noch offene Seite kann daraus nachladen.
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const alte = (await caches.keys()).filter((k) => k.startsWith('notebook-') && k !== CACHE);
  await Promise.all(alte.slice(0, -1).map((k) => caches.delete(k)));
  await self.clients.claim();
})()));

async function gespeichert(adresse) {
  return (await (await caches.open(CACHE)).match(adresse)) ?? caches.match(adresse);
}

async function antworte(anfrage, adresse) {
  if (adresse.includes('/assets/')) return (await gespeichert(adresse)) ?? fetch(anfrage);
  // Zuerst das Netz, damit immer der neuste Stand kommt. Hängt es, springt nach 4 Sekunden der gespeicherte ein.
  const netz = fetch(anfrage);
  const schnell = await Promise.race([netz.catch(() => null), new Promise((r) => setTimeout(r, 4000, null))]);
  if (schnell && schnell.status < 500) return schnell;
  return (await gespeichert(adresse)) ?? netz;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith(antworte(e.request, e.request.mode === 'navigate' ? START : url.origin + url.pathname));
});

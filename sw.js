// Receivables app (Yasin 3 Dec 2026): always load the newest page from the network, never a stale copy.
// 8 Dec: the page is fetched with a unique ?t= so GitHub's CDN (10 min cache) can't serve an old copy either.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method === 'GET' && u.origin === location.origin && (r.mode === 'navigate' || /\/(index\.html)?$/.test(u.pathname))) {
    const f = new URL(u); f.searchParams.set('t', Date.now());
    e.respondWith(fetch(f.href, { cache: 'no-store', credentials: 'same-origin' }).catch(() => fetch(r)));
  }
});

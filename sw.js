// Receivables app (Yasin 3 Dec 2026): always load the newest page from the network, never a stale copy.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method === 'GET' && (r.mode === 'navigate' || /\/(index\.html)?(\?.*)?$/.test(new URL(r.url).pathname))) {
    e.respondWith(fetch(r, { cache: 'no-store' }).catch(() => fetch(r)));
  }
});

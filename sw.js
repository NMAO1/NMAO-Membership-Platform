/* NMAO PWA service worker — network-first for assets, NEVER caches app HTML.
   Lives at the site ROOT so its scope ("/") can control /portal.html (Member)
   and /dashboard.html (Staff). A fetch handler is required for PWA installability
   (Play/TWA packaging via PWABuilder). Bump CACHE to force clients to update. */
const CACHE = 'nmao-pwa-v3';

self.addEventListener('install', (e) => { self.skipWaiting(); });

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // Drop old caches on version bump (also purges any HTML cached by earlier versions).
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isHtml(req, url) {
  return req.mode === 'navigate'
    || req.destination === 'document'
    || url.pathname === '/'
    || url.pathname.endsWith('.html');
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;                 // never cache POST/auth calls
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;  // let cross-origin (Supabase/Stripe) pass through untouched

  // App HTML is ALWAYS fetched live and NEVER cached: a deploy reaches every tab on its next load,
  // and a stale shell can never be served. (The app needs Supabase/Stripe, so it can't run offline anyway.)
  if (isHtml(req, url)) { e.respondWith(fetch(req)); return; }

  // Static same-origin assets: network-first with cache fallback for offline resilience + speed.
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res && res.status === 200) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch (_err) {
      const cached = await caches.match(req);
      if (cached) return cached;
      return Response.error();
    }
  })());
});

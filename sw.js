// JB TV service worker: app shell + playlists + channel logos. Video streams are never touched.
const V = 'jbtv-v3', IMG = 'jbtv-img-v1', IMG_MAX = 400;
const SHELL = ['./'];
const CDN = ['cdnjs.cloudflare.com', 'cdn.tailwindcss.com'];
const LISTS = ['/iptv/index.m3u', '/iptv/index.language.m3u'];
const noCors = new Set(); // hosts whose logos do not allow CORS (they can't be stored safely, so the browser loads them normally)

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const keep = (key, res) => {
  if (res && (res.ok || res.type === 'opaque')) { const c = res.clone(); caches.open(V).then(ch => ch.put(key, c)).catch(() => {}); }
  return res;
};
// Show the cached copy instantly, refresh it in the background
const swr = req => caches.match(req).then(hit => {
  const net = fetch(req).then(res => keep(req, res)).catch(() => hit);
  return hit || net;
});

// Channel logos and posters: served from the cache after the first time (only logos that allow CORS are stored)
async function logo(req) {
  const c = await caches.open(IMG), hit = await c.match(req.url);
  if (hit) return hit;
  const host = new URL(req.url).host;
  if (!noCors.has(host)) {
    try {
      const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
      if (res.ok) {
        c.put(req.url, res.clone());
        c.keys().then(ks => { if (ks.length > IMG_MAX) ks.slice(0, ks.length - IMG_MAX).forEach(k => c.delete(k)); });
        return res;
      }
    } catch (e) { noCors.add(host); }
  }
  return fetch(req);
}

self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url), same = u.origin === location.origin;
  if (r.mode === 'navigate' && same) { // page: network first, cached copy when offline
    const key = u.origin + u.pathname;
    e.respondWith(fetch(r).then(res => keep(key, res)).catch(() => caches.match(key).then(m => m || caches.match('./'))));
    return;
  }
  if (r.destination === 'image') { e.respondWith(logo(r)); return; }
  const playlist = u.hostname === 'iptv-org.github.io' && LISTS.includes(u.pathname);
  if (same || CDN.includes(u.hostname) || playlist) e.respondWith(swr(r));
});

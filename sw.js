/* Offline kopie. Elk bestand heeft een eigen vingerafdruk, dus bij een update worden alleen gewijzigde bestanden opgehaald. */
const NOW = '48ee1ab8', CORE = {"LICENTIES.txt": "fcbbac5bc7", "app.js": "b583dcf847", "bord.json": "43e2667797", "data.js": "bad43af457", "engine.js": "14d0ccc25b", "eye.js": "3f90bc32fa", "favicon-64.png": "681d1f6c27", "games.js": "9b5a8a5c79", "icoon-192.png": "fdc68fd6cf", "icoon-512.png": "8e2bec10d1", "icoon-apple-180.png": "c4362fe036", "icoon-masker-512.png": "0a46746998", "index.html": "4e5edc9d74", "install.js": "3524f37e49", "manifest.webmanifest": "efa30908f2", "ort-wasm-simd-threaded.mjs": "745eb7c0ce", "ort-wasm-simd-threaded.wasm": "207d02be45", "ort.wasm.min.js": "e66568724f", "punt.json": "5f59334f99", "saira-semi-condensed-400.woff2": "dc06c1d83a", "saira-semi-condensed-500.woff2": "afc5d740db", "saira-semi-condensed-600.woff2": "47d0957392", "saira-semi-condensed-700.woff2": "33c46115f5", "stats.js": "477afb4222", "stem-ref.json": "748923a833", "stem-ref.mp3": "d4460ccca7", "tektur.woff2": "060ffb7a47", "vision.js": "2175a750a1"}, LATER = {"stem-en.json": "0f2a307a04", "stem-en.mp3": "26de64e8b8", "stem-nl.json": "65fd5d0f5d", "stem-nl.mp3": "d36bf71dda", "stem-ref2.json": "e84803f3c6", "stem-ref2.mp3": "59097c5482"}, ALL = { ...CORE, ...LATER }, BOX = 'dart-scorebord';
const key = f => new URL(f + '?v=' + ALL[f], registration.scope).href;
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(BOX);
  for (const f of Object.keys(CORE)) { if (await c.match(key(f))) continue; const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f + ' ' + r.status); await c.put(key(f), r); }
  if (!registration.active) await self.skipWaiting();
})()));
self.addEventListener('message', e => { if (e.data === 'nu') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  const c = await caches.open(BOX), keep = new Set(Object.keys(ALL).map(key)); for (const q of await c.keys()) if (!keep.has(q.url)) await c.delete(q);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || !u.href.startsWith(registration.scope)) return;
  let f = u.href.split(/[?#]/)[0].slice(registration.scope.length); if (q.mode === 'navigate' && (f === '' || f === 'index.html')) f = 'index.html'; if (!(f in ALL)) return;
  e.respondWith((async () => { const c = await caches.open(BOX), hit = await c.match(key(f)); if (hit) return hit; const r = await fetch(f, { cache: 'no-cache' }); if (r.ok && r.status === 200) c.put(key(f), r.clone()); return r; })());
});

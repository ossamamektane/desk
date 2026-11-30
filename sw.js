// Reader's offline helper: opens instantly and without internet.
// The page: from the network, never from the browser's cache, when it answers within 2 seconds (so updates show at once), else the saved copy.
// app.js?v=N, icon, manifest: the saved copy (a new version has a new address).
const CACHE = "reader-app";
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "manifest.json", "icon.png"])).catch(() => {})); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const net = fetch(req.url, { cache: "no-store" }).then((r) => { if (r.ok) c.put("./", r.clone()); return r; });
      const timeout = new Promise((ok) => setTimeout(ok, 2000));
      const r = await Promise.race([net.catch(() => null), timeout]);
      return r || (await c.match("./")) || net;
    })());
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
});

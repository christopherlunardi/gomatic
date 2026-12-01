// GoMatic's service worker (made by tools/web.py): keeps every file of one build in its own cache so the game plays offline.
// The KataGo networks (nets/) are big and rarely change, so they live in their own cache that builds share: fetched once, kept.
// A newer build installs in the background and waits; the game tells it to take over (message "skip"), then the old cache goes.
const BUILD = 12, CACHE = "gomatic-" + BUILD, NETS = "gomatic-nets", FILES = ["./", "brain-worker.js", "brain.js", "game.js", "go.js", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "index.html", "kata-wasm/tfjs-backend-wasm-simd.wasm", "kata-wasm/tfjs-backend-wasm-threaded-simd.wasm", "kata-wasm/tfjs-backend-wasm.wasm", "kata.js", "logo.js", "manifest.webmanifest", "pwa.js"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});
self.addEventListener("message", (e) => { if (e.data === "skip") self.skipWaiting(); else if (e.data === "build" && e.source) e.source.postMessage({ build: BUILD }); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("gomatic-") && k !== CACHE && k !== NETS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url); if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/version.json")) return;   // always asked of the network (the page checks it for a new build)
  if (url.pathname.includes("/nets/")) {
    e.respondWith(caches.open(NETS).then((c) => c.match(req, { ignoreSearch: true }).then((r) => r || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }))));
    return;
  }
  e.respondWith(caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true })
    .then((r) => r || (req.mode === "navigate" ? c.match("./") : undefined))
    .then((r) => r || fetch(req))));
});

// Giúp trang mở được khi mất mạng.
// Mở app: hiện ngay bản đã lưu, đồng thời tải bản mới ở nền cho lần mở sau.
const CACHE = "wc-v1";
const FILES = ["./", "manifest.json", "apple-touch-icon.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("wc-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const home = new URL(self.registration.scope).pathname;
  const isHome = url.pathname === home || url.pathname === home + "index.html";
  const key = isHome ? "./" : e.request;
  const cache = caches.open(CACHE);
  const fresh = fetch(e.request.url, { cache: "no-cache" }).then(async res => {
    if (res.ok) await (await cache).put(key, res.clone());
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(cache.then(c => c.match(key)).then(hit => hit || fresh));
});

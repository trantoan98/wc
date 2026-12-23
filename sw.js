/* WC gần đây – service worker
 * - Mở trang từ bản đã lưu ngay lập tức, kể cả khi sóng yếu hoặc mất mạng.
 * - Bản mới được tải ngầm, lần mở sau sẽ thấy.
 * - Khi đổi icon, manifest hoặc giao diện chính: tăng số trong VERSION để máy người dùng tải lại.
 */
const VERSION = 'wc-v3';
const PAGE = 'index.html';
const CORE = [
  './', PAGE, 'manifest.json', 'map.css', 'map.js', 'favicon.svg', 'favicon-32.png',
  'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Google Maps, thời tiết, font ngoài: để trình duyệt tự xử lý

  const scopePath = new URL(self.registration.scope).pathname;
  const isPage = req.mode === 'navigate' && (url.pathname === scopePath || url.pathname === scopePath + PAGE);
  if (isPage) {
    // Trang chính (kể cả ?source=pwa, ?go=..., ?lang=...): trả bản đã lưu ngay, đồng thời tải bản mới cho lần sau.
    const refresh = caches.open(VERSION)
      .then((cache) => fetch(PAGE, { cache: 'no-cache' }).then((res) => {
        if (res.ok) cache.put(PAGE, res.clone());
        return res;
      }))
      .catch(() => null);
    event.waitUntil(refresh);
    event.respondWith(
      caches.match(PAGE, { ignoreSearch: true }).then((hit) => hit || refresh.then((res) => res || Response.error()))
    );
    return;
  }

  // File tĩnh (icon, manifest...): lấy từ bộ nhớ, chưa có thì tải rồi lưu.
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(VERSION).then((cache) => cache.put(req, copy));
      }
      return res;
    }))
  );
});

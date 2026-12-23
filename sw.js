/* WC gần đây – service worker
 * - Mở trang, tài nguyên & dữ liệu từ bộ nhớ đệm ngay lập tức (xem được khi mất mạng / sóng yếu).
 * - Luôn tải ngầm bản mới (stale-while-revalidate) cho cả giao diện lẫn dữ liệu JSON ở data/.
 * - Khi kích hoạt: CHỈ xóa các cache bắt đầu bằng "wc-" không còn dùng.
 */
const VERSION = 'wc-v7';
const DATA_CACHE = 'wc-data-v1';
const PAGE = 'index.html';
const CORE = [
  './',
  PAGE,
  'manifest.json',
  'assets/css/style.css',
  'assets/js/favorites.js',
  'assets/js/speech.js',
  'assets/js/weather.js',
  'assets/js/maps.js',
  'assets/js/app.js',
  'assets/icons/favicon.svg',
  'assets/icons/favicon-32.png',
  'assets/icons/apple-touch-icon.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png'
];
const CORE_DATA = [
  'data/index.json',
  'data/locations.json',
  'data/languages/vi.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(VERSION).then((cache) => cache.addAll(CORE)),
      caches.open(DATA_CACHE).then((cache) => Promise.all(
        CORE_DATA.map((url) => cache.add(url).catch(() => {}))
      ))
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([VERSION, DATA_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith('wc-') && !keep.has(k))
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function staleWhileRevalidate(event, cacheName, matchKey, fetchUrl, ignoreSearch) {
  const refresh = caches.open(cacheName)
    .then((cache) => fetch(fetchUrl, { cache: 'no-cache' }).then((res) => {
      if (res && res.ok) cache.put(matchKey, res.clone());
      return res;
    }))
    .catch(() => null);

  event.waitUntil(refresh);
  event.respondWith(
    caches.open(cacheName)
      .then((cache) => cache.match(matchKey, ignoreSearch ? { ignoreSearch: true } : undefined))
      .then((hit) => hit || refresh.then((res) => res || Response.error()))
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Google Maps, thời tiết, OSM, Leaflet CDN, font ngoài: để trình duyệt tự xử lý

  const scopePath = new URL(self.registration.scope).pathname;

  // 1. Trang chính (kể cả ?source=pwa, ?go=..., ?lang=...)
  if (req.mode === 'navigate' && (url.pathname === scopePath || url.pathname === scopePath + PAGE)) {
    staleWhileRevalidate(event, VERSION, PAGE, PAGE, true);
    return;
  }

  // 2. Dữ liệu JSON theo khu vực, cấu hình địa điểm & gói ngôn ngữ (data/**)
  if (url.pathname.startsWith(scopePath + 'data/')) {
    staleWhileRevalidate(event, DATA_CACHE, req.url, req.url, false);
    return;
  }

  // 3. Các file tĩnh cùng origin (assets/css, assets/js, assets/icons, manifest.json...): trả bản cũ ngay & tải bản mới ở nền
  staleWhileRevalidate(event, VERSION, req, req.url, false);
});

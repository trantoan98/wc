/* WC gần đây – service worker
 * - Mở trang, tài nguyên & dữ liệu từ bộ nhớ đệm ngay lập tức (xem được khi mất mạng / sóng yếu).
 * - Khi cài đặt bản mới: tải mới hoàn toàn (cache: 'reload') tất cả tài nguyên CORE và toàn bộ 10 gói ngôn ngữ.
 * - Khi kích hoạt: CHỈ xóa các cache bắt đầu bằng "wc-" không còn dùng.
 * - Khi có phiên bản mới: chờ người dùng bấm "Cập nhật" (SKIP_WAITING) để không làm gián đoạn thao tác.
 */
const VERSION = 'wc-v17';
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
  'assets/js/jp-addr.js',
  'assets/js/camera.js',
  'assets/js/locate.js',
  'assets/js/nearby.js',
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
  'data/languages/vi.json',
  'data/languages/ja.json',
  'data/languages/en.json',
  'data/languages/zh.json',
  'data/languages/ko.json',
  'data/languages/fil.json',
  'data/languages/ne.json',
  'data/languages/id.json',
  'data/languages/my.json',
  'data/languages/pt-BR.json'
];

function precacheFresh(cache, url) {
  return fetch(new Request(url, { cache: 'reload' })).then((res) => {
    if (!res || !res.ok) throw new Error('HTTP ' + (res && res.status) + ' ' + url);
    return cache.put(url, res);
  });
}

self.addEventListener('install', (event) => {
  const isFirstInstall = !self.registration.active;
  event.waitUntil(
    Promise.all([
      caches.open(VERSION).then((cache) => Promise.all(
        CORE.map((url) => precacheFresh(cache, url))
      )),
      caches.open(DATA_CACHE).then((cache) => Promise.all(
        CORE_DATA.map((url) => precacheFresh(cache, url).catch(() => {}))
      ))
    ]).then(() => {
      if (isFirstInstall) return self.skipWaiting();
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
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

function isCacheable(res) {
  return !!(res && res.ok && (res.type === 'basic' || res.type === 'cors'));
}

function staleWhileRevalidate(event, cacheName, matchKey, fetchUrl, ignoreSearch) {
  const refresh = caches.open(cacheName)
    .then((cache) => fetch(fetchUrl, { cache: 'no-cache' }).then((res) => {
      if (isCacheable(res)) cache.put(matchKey, res.clone());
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

/* WC gần đây – service worker
 * - Mở trang, tài nguyên, Leaflet cục bộ & dữ liệu từ bộ nhớ đệm ngay lập tức (xem được khi mất mạng / sóng yếu).
 * - Khi cài đặt bản mới: tải mới hoàn toàn (cache: 'reload') tất cả tài nguyên CORE và toàn bộ 10 gói ngôn ngữ + danh sách ga offline.
 * - Khi kích hoạt: CHỈ xóa các cache bắt đầu bằng "wc-" không còn dùng.
 * - Lưu đệm Cache-First giới hạn tối đa 120 ô bản đồ OSM đã xem (wc-tiles-v1) để xem bản đồ ngoại tuyến và tôn trọng OSM Tile Usage Policy.
 * - Khi có phiên bản mới: chờ người dùng bấm "Cập nhật" (SKIP_WAITING) để không làm gián đoạn thao tác.
 */
const VERSION = 'wc-v36';
const DATA_CACHE = 'wc-data-v1';
const AUDIO_CACHE = 'wc-audio-v1';
const VENDOR_CACHE = 'wc-vendor-v1';
const TILE_CACHE = 'wc-tiles-v1';
const MAX_MAP_TILES = 120;
const PAGE = 'index.html';
const CORE = [
  './',
  PAGE,
  'manifest.json',
  'assets/css/style.css',
  'assets/css/a11y.css',
  'assets/vendor/leaflet/leaflet.min.css',
  'assets/vendor/leaflet/leaflet.min.js',
  'assets/vendor/leaflet/images/marker-icon.png',
  'assets/vendor/leaflet/images/marker-icon-2x.png',
  'assets/vendor/leaflet/images/marker-shadow.png',
  'assets/vendor/leaflet/images/layers.png',
  'assets/vendor/leaflet/images/layers-2x.png',
  'assets/js/a11y.js',
  'assets/js/offline-map.js',
  'assets/js/share-target.js',
  'assets/js/voice-search.js',
  'assets/js/addr-autoclear.js',
  'assets/js/qr.js',
  'assets/js/auth-config.js',
  'assets/js/auth.js',
  'assets/js/reviews.js',
  'assets/js/favorites.js',
  'assets/js/speech.js',
  'assets/js/prefectures.js',
  'assets/js/weather.js',
  'assets/js/jp-addr.js',
  'assets/js/camera.js',
  'assets/js/locate.js',
  'assets/js/hours.js',
  'assets/js/stations.js',
  'assets/js/geocode.js',
  'assets/js/providers.js',
  'assets/js/voice-nav.js',
  'assets/js/nearby.js',
  'assets/js/maps.js',
  'assets/js/emergency.js',
  'assets/js/station-floors.js',
  'assets/js/disaster.js',
  'assets/js/app.js',
  'assets/icons/sprite.svg',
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
  'data/stations.json',
  'data/station-floors.json',
  'data/shelters/index.json',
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
const CORE_AUDIO = [
  'assets/audio/phrases/ask-borrow.mp3',
  'assets/audio/phrases/ask-buy.mp3',
  'assets/audio/phrases/ask-key.mp3',
  'assets/audio/phrases/ask-wheelchair.mp3',
  'assets/audio/phrases/ask-baby.mp3',
  'assets/audio/phrases/way-toilet.mp3',
  'assets/audio/phrases/way-konbini.mp3',
  'assets/audio/phrases/way-station.mp3',
  'assets/audio/phrases/way-minutes.mp3',
  'assets/audio/phrases/help-general.mp3',
  'assets/audio/phrases/help-sick.mp3',
  'assets/audio/phrases/help-ostomate.mp3',
  'assets/audio/phrases/help-route.mp3',
  'assets/audio/phrases/issue-paper.mp3',
  'assets/audio/phrases/issue-noflush.mp3',
  'assets/audio/phrases/issue-clogged.mp3',
  'assets/audio/phrases/issue-lock.mp3',
  'assets/audio/phrases/issue-dirty.mp3',
  'assets/audio/phrases/issue-trapped.mp3'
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
      )),
      caches.open(AUDIO_CACHE).then((cache) => Promise.all(
        CORE_AUDIO.map((url) => precacheFresh(cache, url).catch(() => {}))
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
  const keep = new Set([VERSION, DATA_CACHE, AUDIO_CACHE, VENDOR_CACHE, TILE_CACHE]);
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

function trimTileCache(cache) {
  return cache.keys().then((keys) => {
    if (keys.length <= MAX_MAP_TILES) return;
    const extra = keys.slice(0, keys.length - MAX_MAP_TILES);
    return Promise.all(extra.map((k) => cache.delete(k)));
  });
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

  // Bounded offline cache for OpenStreetMap map tiles (strict Cache-First per OSM Tile Usage Policy)
  if (url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(
      caches.open(TILE_CACHE).then((cache) =>
        cache.match(req).then((hit) => {
          if (hit) return hit;
          return fetch(req).then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              cache.put(req, res.clone()).then(() => trimTileCache(cache)).catch(() => {});
            }
            return res;
          }).catch(() => Response.error());
        })
      )
    );
    return;
  }

  // Cache-First for protomaps-leaflet renderer script so offline PMTiles works in subways after first load
  if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('protomaps-leaflet')) {
    event.respondWith(
      caches.open(VENDOR_CACHE).then((cache) =>
        cache.match(req).then((hit) => {
          if (hit) return hit;
          return fetch(req).then((res) => {
            if (isCacheable(res)) cache.put(req, res.clone()).catch(() => {});
            return res;
          }).catch(() => Response.error());
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (req.headers && req.headers.get('X-WC-Pack') === '1') return;

  const scopePath = new URL(self.registration.scope).pathname;

  // 1. Trang chính (kể cả ?source=pwa, ?go=..., ?lang=..., ?lat=...&lon=...)
  if (req.mode === 'navigate' && (url.pathname === scopePath || url.pathname === scopePath + PAGE)) {
    staleWhileRevalidate(event, VERSION, PAGE, PAGE, true);
    return;
  }

  // 2. Audio phát âm câu tiếng Nhật (Cache-First cho offline ổn định)
  if (url.pathname.startsWith(scopePath + 'assets/audio/')) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then((cache) =>
        cache.match(req).then((hit) => {
          if (hit) return hit;
          return fetch(req).then((res) => {
            if (isCacheable(res)) cache.put(req, res.clone()).catch(() => {});
            return res;
          }).catch(() => Response.error());
        })
      )
    );
    return;
  }

  // 3. Dữ liệu JSON khu vực, lưới 0.25° (data/tiles/**), nơi lánh nạn GSI (data/shelters/**), ga offline & ngôn ngữ (data/**)
  if (url.pathname.startsWith(scopePath + 'data/')) {
    staleWhileRevalidate(event, DATA_CACHE, req.url, req.url, false);
    return;
  }

  // 4. Các file tĩnh cùng origin (assets/css, assets/js, assets/vendor, assets/icons, manifest.json...)
  staleWhileRevalidate(event, VERSION, req, req.url, false);
});

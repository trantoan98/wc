/* WC gần đây – service worker
 * - Mở trang, tài nguyên, Leaflet cục bộ & dữ liệu từ bộ nhớ đệm ngay lập tức (xem được khi mất mạng / sóng yếu).
 * - Khi cài đặt bản mới: tải mới hoàn toàn (cache: 'reload') tất cả tài nguyên CORE và toàn bộ 10 gói ngôn ngữ + danh sách ga offline.
 * - Khi kích hoạt: CHỈ xóa các cache bắt đầu bằng "wc-" không còn dùng.
 * - Lưu đệm Cache-First giới hạn tối đa 120 ô bản đồ OSM đã xem (wc-tiles-v1) để xem bản đồ ngoại tuyến và tôn trọng OSM Tile Usage Policy.
 * - Khi có phiên bản mới: chờ người dùng bấm "Cập nhật" (SKIP_WAITING) để không làm gián đoạn thao tác.
 */
const VERSION = 'wc-v37';
const DATA_CACHE = 'wc-data-v1';
const AUDIO_CACHE = 'wc-audio-v1';
const VENDOR_CACHE = 'wc-vendor-v1';
const TILE_CACHE = 'wc-tiles-v1';
const ALERT_PREFS_CACHE = 'wc-alert-prefs-v1';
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
  const keep = new Set([VERSION, DATA_CACHE, AUDIO_CACHE, VENDOR_CACHE, TILE_CACHE, ALERT_PREFS_CACHE]);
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

// ── wc-v37: Web Push + Periodic Background Sync for Earthquake & Tsunami Alerts ──
const QUAKE_SYNC_TAG = 'wc-quake-check';
const QUAKE_PREFS_URL = '/__wc_alert_prefs__';
const QUAKE_LAST_ID_URL = '/__wc_last_alert_id__';
const QUAKE_SCALE_MAP = { 10: '1', 20: '2', 30: '3', 40: '4', 45: '5-', 50: '5+', 55: '6-', 60: '6+', 70: '7' };

function showQuakeNotification(payload) {
  const title = (payload && payload.title) || '⚠️ Cảnh báo động đất';
  const url = (payload && payload.url) || './?go=shelter';
  const actions = Array.isArray(payload && payload.actions) && payload.actions.length
    ? payload.actions
    : [{ action: 'shelter', title: 'Nơi lánh nạn gần nhất' }];
  return self.registration.showNotification(title, {
    body: (payload && payload.body) || '',
    icon: 'assets/icons/icon-192.png',
    badge: 'assets/icons/favicon-32.png',
    tag: (payload && payload.tag) || 'wc-quake-alert',
    renotify: true,
    requireInteraction: !!(payload && payload.requireInteraction),
    vibrate: [300, 150, 300, 150, 600, 150, 300],
    data: { url },
    actions
  });
}

function broadcastPushAlert(payload) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    list.forEach((client) => {
      try {
        client.postMessage({ type: 'PUSH_ALERT', payload });
      } catch (e) {}
    });
  }).catch(() => {});
}

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(Promise.all([showQuakeNotification(payload), broadcastPushAlert(payload)]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetRel = (event.action === 'shelter' || !(event.notification.data && event.notification.data.url))
    ? '?go=shelter'
    : event.notification.data.url.replace(/^\.\//, '');
  const targetUrl = new URL(targetRel, self.registration.scope).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.startsWith(self.registration.scope)) {
          return client.focus().then((focused) => {
            if (focused && typeof focused.postMessage === 'function') {
              focused.postMessage({ type: 'OPEN_SHELTER' });
            }
            return focused;
          });
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});

function swMatchesQuake(rec, prefs) {
  if (!rec || !prefs || !prefs.enabled) return null;
  const code = Number(rec.code);
  const lang = String(prefs.lang || 'vi');
  const isJa = lang.startsWith('ja');
  const isEn = lang.startsWith('en');
  const shelterTitle = isJa ? '最寄りの避難場所' : isEn ? 'Nearest Shelter' : 'Nơi lánh nạn gần nhất';

  if (code === 552) {
    if (!prefs.tsunamiEnabled || rec.cancelled) return null;
    const areas = Array.isArray(rec.areas) ? rec.areas.map((a) => a && a.name).filter(Boolean).slice(0, 3).join(', ') : '';
    return {
      title: isJa ? '🌊 津波情報' : isEn ? '🌊 Tsunami Alert' : '🌊 Cảnh báo sóng thần',
      body: areas || (isJa ? '海岸付近から離れてください。' : isEn ? 'Move away from coastal areas.' : 'Rời xa khu vực ven biển ngay.'),
      tag: 'wc-tsunami-' + (rec.id || Date.now()),
      url: './?go=shelter',
      requireInteraction: true,
      actions: [{ action: 'shelter', title: shelterTitle }]
    };
  }

  if (code !== 551 || !rec.earthquake) return null;
  const minScale = Number(prefs.minScale) || 30;
  const prefJa = String(prefs.prefJa || '');
  let scale = Number(rec.earthquake.maxScale) || 0;
  if (prefJa) {
    const pts = Array.isArray(rec.points) ? rec.points : [];
    if (pts.length) {
      let best = 0;
      for (const p of pts) {
        if (p && p.pref === prefJa && (Number(p.scale) || 0) > best) best = Number(p.scale) || 0;
      }
      scale = best;
    } else {
      const base = prefJa.replace(/[都道府県]$/, '');
      const hypo = String((rec.earthquake.hypocenter && rec.earthquake.hypocenter.name) || '');
      if (!base || !hypo.includes(base)) return null;
    }
  }
  if (scale < minScale) return null;
  const shindo = QUAKE_SCALE_MAP[scale] || String(scale);
  const place = String((rec.earthquake.hypocenter && rec.earthquake.hypocenter.name) || '');
  const mag = rec.earthquake.hypocenter && rec.earthquake.hypocenter.magnitude != null
    ? ' M' + rec.earthquake.hypocenter.magnitude
    : '';
  return {
    title: isJa ? ('⚠️ 地震 震度' + shindo + mag) : isEn ? ('⚠️ Earthquake Shindo ' + shindo + mag) : ('⚠️ Động đất Shindo ' + shindo + mag),
    body: place,
    tag: 'wc-quake-' + (rec.id || Date.now()),
    url: './?go=shelter',
    requireInteraction: scale >= 40,
    actions: [{ action: 'shelter', title: shelterTitle }]
  };
}

function runPeriodicQuakeCheck() {
  return caches.open(ALERT_PREFS_CACHE).then((cache) =>
    cache.match(QUAKE_PREFS_URL).then((res) => (res ? res.json() : null)).then((prefs) => {
      if (!prefs || !prefs.enabled) return;
      return Promise.all([
        fetch('https://api.p2pquake.net/v2/history?codes=551&codes=552&limit=5').then((r) => (r.ok ? r.json() : [])),
        cache.match(QUAKE_LAST_ID_URL).then((r) => (r ? r.text() : ''))
      ]).then(([events, lastId]) => {
        if (!Array.isArray(events) || !events.length) return;
        const latest = events[0];
        const eid = String((latest && latest.id) || '');
        if (!eid || eid === lastId) return;
        const payload = swMatchesQuake(latest, prefs);
        return cache.put(QUAKE_LAST_ID_URL, new Response(eid)).then(() => {
          if (payload) return showQuakeNotification(payload);
        });
      });
    })
  ).catch(() => {});
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === QUAKE_SYNC_TAG) {
    event.waitUntil(runPeriodicQuakeCheck());
  }
});


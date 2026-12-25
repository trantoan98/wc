/* Offline Base Map support (#5):
 * - Respects OSM Tile Usage Policy (never bulk-scrapes tile.openstreetmap.org).
 * - Provides an offline Canvas schematic GridLayer fallback (lat/lon grid + offline station markers)
 *   whenever OSM tiles cannot be fetched offline.
 * - Lets users configure a self-hosted PMTiles / XYZ tile pack URL for prefecture-level offline maps.
 */
(function () {
  'use strict';

  var PMTILES_KEY = 'wc-pmtiles-url';
  var PROTOMAPS_CDN = 'https://cdn.jsdelivr.net/npm/protomaps-leaflet@5.1.0/dist/protomaps-leaflet.js';
  var protomapsPromise = null;
  var changeListeners = [];
  var LABELS = {
    vi: {
      title: 'Bản đồ nền ngoại tuyến (PMTiles / XYZ)',
      hint: 'Để tuân thủ chính sách OpenStreetMap, app không tải hàng loạt ô bản đồ OSM. Khi mất mạng, app tự hiện lưới bản đồ ngoại tuyến kèm tên ga tàu. Bạn cũng có thể dán URL tệp PMTiles (Protomaps) hoặc nguồn ô {z}/{x}/{y} tự lưu trữ để hiển thị trực tiếp trên bản đồ.',
      placeholder: 'https://example.com/japan.pmtiles',
      save: 'Lưu URL',
      clear: 'Xóa',
      saved: 'Đã lưu và áp dụng URL bản đồ nền',
      cleared: 'Đã xóa URL bản đồ nền — dùng lại OSM mặc định',
      invalid: 'URL phải bắt đầu bằng https:// hoặc http://',
      activeBadge: 'Đang dùng PMTiles',
      activeXyzBadge: 'Đang dùng nguồn ô XYZ',
      fallbackBadge: 'Lưới ngoại tuyến (0 KB)',
      loadFailed: 'Không thể tải bộ hiển thị PMTiles — dùng tạm bản đồ OSM mặc định'
    },
    ja: {
      title: 'オフラインベースマップ (PMTiles / XYZ)',
      hint: 'OSM利用規約を尊重し、タイルの一括ダウンロードは行いません。オフライン時は駅名付きグリッドを自動表示します。独自ホストのPMTilesや{z}/{x}/{y}タイルURLを設定すると地図に直接反映されます。',
      placeholder: 'https://example.com/japan.pmtiles',
      save: '保存',
      clear: '削除',
      saved: 'ベースマップURLを保存して適用しました',
      cleared: 'ベースマップURLを削除し、標準OSMに戻しました',
      invalid: 'https:// または http:// で始まるURLを入力してください',
      activeBadge: 'PMTilesを使用中',
      activeXyzBadge: 'カスタムXYZを使用中',
      fallbackBadge: 'オフライングリッド (0 KB)',
      loadFailed: 'PMTilesの読み込みに失敗しました（標準OSMを表示中）'
    },
    en: {
      title: 'Offline Base Map (PMTiles / XYZ)',
      hint: 'To respect the OSM Tile Usage Policy, the app never bulk-scrapes OSM tiles. When offline, a schematic grid with station names renders automatically. You can also configure a self-hosted PMTiles or {z}/{x}/{y} tile URL to render directly on the map.',
      placeholder: 'https://example.com/japan.pmtiles',
      save: 'Save URL',
      clear: 'Clear',
      saved: 'Base map URL saved and applied',
      cleared: 'Base map URL cleared — reverted to default OSM',
      invalid: 'URL must start with https:// or http://',
      activeBadge: 'PMTiles active',
      activeXyzBadge: 'Custom XYZ active',
      fallbackBadge: 'Offline grid (0 KB)',
      loadFailed: 'Could not load PMTiles renderer — falling back to default OSM'
    },
    zh: {
      title: '离线底图 (PMTiles / XYZ)',
      hint: '为遵守 OpenStreetMap 瓦片使用政策，本应用不会批量下载 OSM 瓦片。离线时会自动显示带车站名称的网格底图，您也可以填写自托管的 PMTiles 或 {z}/{x}/{y} 瓦片 URL 直接渲染。',
      placeholder: 'https://example.com/japan.pmtiles',
      save: '保存 URL',
      clear: '清除',
      saved: '已保存并应用底图 URL',
      cleared: '已清除底图 URL，恢复默认 OSM',
      invalid: 'URL 必须以 https:// 或 http:// 开头',
      activeBadge: '正在使用 PMTiles',
      activeXyzBadge: '正在使用自定义 XYZ',
      fallbackBadge: '离线网格 (0 KB)',
      loadFailed: '无法加载 PMTiles 渲染器，已回退到默认 OSM'
    },
    ko: {
      title: '오프라인 기본 지도 (PMTiles / XYZ)',
      hint: 'OSM 타일 사용 정책을 준수하기 위해 OSM 타일을 대량 다운로드하지 않습니다. 오프라인 시 역 이름이 표시된 그리드가 자동 표시되며, 자체 호스팅 PMTiles 또는 {z}/{x}/{y} 타일 URL을 설정할 수 있습니다.',
      placeholder: 'https://example.com/japan.pmtiles',
      save: 'URL 저장',
      clear: '삭제',
      saved: '기본 지도 URL이 저장되어 적용되었습니다',
      cleared: '기본 지도 URL을 삭제하고 기본 OSM으로 복원했습니다',
      invalid: 'URL은 https:// 또는 http://로 시작해야 합니다',
      activeBadge: 'PMTiles 사용 중',
      activeXyzBadge: '사용자 지정 XYZ 사용 중',
      fallbackBadge: '오프라인 그리드 (0 KB)',
      loadFailed: 'PMTiles 렌더러를 불러올 수 없어 기본 OSM을 표시합니다'
    },
    fil: {
      title: 'Offline na Base Map (PMTiles / XYZ)',
      hint: 'Bilang pagsunod sa patakaran ng OpenStreetMap, hindi nagda-download nang maramihan ng OSM tiles ang app. Kapag offline, awtomatikong lalabas ang grid na may pangalan ng estasyon. Maaari ka ring maglagay ng sariling PMTiles o {z}/{x}/{y} tile URL.',
      placeholder: 'https://example.com/japan.pmtiles',
      save: 'I-save ang URL',
      clear: 'Burahin',
      saved: 'Na-save at nailapat ang base map URL',
      cleared: 'Nabura ang base map URL — bumalik sa default na OSM',
      invalid: 'Dapat magsimula ang URL sa https:// o http://',
      activeBadge: 'Aktibo ang PMTiles',
      activeXyzBadge: 'Aktibo ang custom XYZ',
      fallbackBadge: 'Offline grid (0 KB)',
      loadFailed: 'Hindi ma-load ang PMTiles renderer — bumalik sa default na OSM'
    },
    ne: {
      title: 'अफलाइन आधार नक्सा (PMTiles / XYZ)',
      hint: 'OpenStreetMap नीति पालना गर्न एपले OSM टाइलहरू एकैचोटि डाउनलोड गर्दैन। अफलाइन हुँदा स्टेसन नामसहितको ग्रिड स्वतः देखिन्छ। तपाईं आफ्नो PMTiles वा {z}/{x}/{y} टाइल URL पनि राख्न सक्नुहुन्छ।',
      placeholder: 'https://example.com/japan.pmtiles',
      save: 'URL सुरक्षित गर्नुहोस्',
      clear: 'हटाउनुहोस्',
      saved: 'आधार नक्सा URL सुरक्षित र लागू भयो',
      cleared: 'आधार नक्सा URL हटाइयो — पूर्वनिर्धारित OSM मा फर्कियो',
      invalid: 'URL https:// वा http:// बाट सुरु हुनुपर्छ',
      activeBadge: 'PMTiles सक्रिय',
      activeXyzBadge: 'अनुकूल XYZ सक्रिय',
      fallbackBadge: 'अफलाइन ग्रिड (0 KB)',
      loadFailed: 'PMTiles रेन्डरर लोड भएन — पूर्वनिर्धारित OSM देखाइँदैछ'
    },
    id: {
      title: 'Peta Dasar Offline (PMTiles / XYZ)',
      hint: 'Untuk mematuhi kebijakan OpenStreetMap, aplikasi tidak mengunduh tile OSM secara massal. Saat offline, kisi peta dengan nama stasiun tampil otomatis. Anda juga dapat memasang URL PMTiles atau tile {z}/{x}/{y} sendiri.',
      placeholder: 'https://example.com/japan.pmtiles',
      save: 'Simpan URL',
      clear: 'Hapus',
      saved: 'URL peta dasar disimpan dan diterapkan',
      cleared: 'URL peta dasar dihapus — kembali ke OSM bawaan',
      invalid: 'URL harus diawali dengan https:// atau http://',
      activeBadge: 'PMTiles aktif',
      activeXyzBadge: 'XYZ kustom aktif',
      fallbackBadge: 'Kisi offline (0 KB)',
      loadFailed: 'Gagal memuat renderer PMTiles — kembali ke OSM bawaan'
    },
    my: {
      title: 'အော့ဖ်လိုင်း အခြေခံမြေပုံ (PMTiles / XYZ)',
      hint: 'OpenStreetMap မူဝါဒကို လိုက်နာရန် OSM tile များကို အစုလိုက် ဒေါင်းလုဒ်မလုပ်ပါ။ အင်တာနက်ပြတ်ချိန်တွင် ဘူတာအမည်ပါ ဇယားကွက် အလိုအလျောက်ပေါ်မည်။ ကိုယ်ပိုင် PMTiles သို့မဟုတ် {z}/{x}/{y} URL ကိုလည်း ထည့်သုံးနိုင်သည်။',
      placeholder: 'https://example.com/japan.pmtiles',
      save: 'URL သိမ်းရန်',
      clear: 'ဖျက်ရန်',
      saved: 'အခြေခံမြေပုံ URL ကို သိမ်းပြီး အသုံးပြုထားပါပြီ',
      cleared: 'အခြေခံမြေပုံ URL ကို ဖျက်ပြီး မူလ OSM သို့ ပြန်ပြောင်းပါပြီ',
      invalid: 'URL သည် https:// သို့မဟုတ် http:// ဖြင့် စတင်ရမည်',
      activeBadge: 'PMTiles အသုံးပြုနေသည်',
      activeXyzBadge: 'စိတ်ကြိုက် XYZ အသုံးပြုနေသည်',
      fallbackBadge: 'အော့ဖ်လိုင်း ဇယားကွက် (0 KB)',
      loadFailed: 'PMTiles မဖွင့်နိုင်ပါ — မူလ OSM ကို ပြန်သုံးနေသည်'
    },
    'pt-BR': {
      title: 'Mapa base offline (PMTiles / XYZ)',
      hint: 'Para respeitar a política do OpenStreetMap, o app não baixa tiles OSM em massa. Offline, uma grade com nomes de estações aparece automaticamente. Você também pode configurar uma URL PMTiles ou {z}/{x}/{y} própria.',
      placeholder: 'https://example.com/japan.pmtiles',
      save: 'Salvar URL',
      clear: 'Limpar',
      saved: 'URL do mapa base salva e aplicada',
      cleared: 'URL do mapa base removida — voltou ao OSM padrão',
      invalid: 'A URL deve começar com https:// ou http://',
      activeBadge: 'PMTiles ativo',
      activeXyzBadge: 'XYZ personalizado ativo',
      fallbackBadge: 'Grade offline (0 KB)',
      loadFailed: 'Não foi possível carregar o renderizador PMTiles — usando OSM padrão'
    }
  };

  function getLang(lang) {
    if (lang && LABELS[lang]) return lang;
    if (lang) {
      var lb = String(lang).split('-')[0];
      if (LABELS[lb]) return lb;
    }
    try {
      var dl = document.documentElement && document.documentElement.getAttribute('lang');
      if (dl && LABELS[dl]) return dl;
      if (dl) {
        var db = String(dl).split('-')[0];
        if (LABELS[db]) return db;
      }
    } catch (e) {}
    return 'vi';
  }

  function lbl(key, lang) {
    var l = getLang(lang);
    return (LABELS[l] && LABELS[l][key]) || LABELS.en[key] || key;
  }

  function validateUrl(url) {
    var s = String(url || '').trim();
    if (!s) return '';
    try {
      var u = new URL(s);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
      return u.toString().replace(/%7B([zxsyr])%7D/gi, '{$1}');
    } catch (e) {
      return null;
    }
  }

  function classifyTileUrl(url) {
    var v = validateUrl(url);
    if (!v) return 'none';
    var hasZxy = /\{z\}/i.test(v) && /\{x\}/i.test(v) && /\{y\}/i.test(v);
    if (hasZxy) {
      var pathPart = v.split(/[?#]/)[0];
      if (/\.(?:mvt|pbf)$/i.test(pathPart)) return 'pmtiles';
      return 'xyz';
    }
    return 'pmtiles';
  }

  function getPmtilesUrl() {
    try { return String(localStorage.getItem(PMTILES_KEY) || '').trim(); } catch (e) { return ''; }
  }

  function notifyChange(url) {
    for (var i = 0; i < changeListeners.length; i++) {
      try { changeListeners[i](url); } catch (e) {}
    }
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('wc-pmtiles-change', { detail: { url: url } }));
      }
    } catch (e) {}
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return function () {};
    changeListeners.push(fn);
    return function () {
      var idx = changeListeners.indexOf(fn);
      if (idx >= 0) changeListeners.splice(idx, 1);
    };
  }

  function setPmtilesUrl(url) {
    var v = validateUrl(url);
    if (v === null) return false;
    try {
      if (v) localStorage.setItem(PMTILES_KEY, v);
      else localStorage.removeItem(PMTILES_KEY);
    } catch (e) {}
    notifyChange(v);
    return true;
  }

  function normalizeMapLang(lang) {
    var l = String(lang || '').trim().toLowerCase();
    if (!l) return 'ja';
    if (l === 'pt-br') return 'pt';
    if (l === 'fil') return 'tl';
    return l.split('-')[0] || 'ja';
  }

  /* IndexedDB storage for offline prefecture .pmtiles archives (works 100% offline in subways) */
  var IDB_NAME = 'wc-pmtiles-db';
  var IDB_STORE = 'archives';
  var IDB_ACTIVE_KEY = 'active';
  var LOCAL_META_KEY = 'wc-pmtiles-local-meta';

  function getLocalMeta() {
    try {
      var raw = localStorage.getItem(LOCAL_META_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && parsed.name ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function setLocalMeta(meta) {
    try {
      if (meta) localStorage.setItem(LOCAL_META_KEY, JSON.stringify(meta));
      else localStorage.removeItem(LOCAL_META_KEY);
    } catch (e) {}
  }

  function openPmtilesDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
    });
  }

  function saveLocalArchive(file) {
    if (!file || typeof file.slice !== 'function') return Promise.reject(new Error('Invalid PMTiles file'));
    var meta = {
      name: String(file.name || 'offline.pmtiles'),
      size: Number(file.size || 0),
      updatedAt: Date.now()
    };
    return openPmtilesDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        var store = tx.objectStore(IDB_STORE);
        store.put({ name: meta.name, size: meta.size, updatedAt: meta.updatedAt, blob: file }, IDB_ACTIVE_KEY);
        tx.oncomplete = function () {
          db.close();
          setLocalMeta(meta);
          notifyChange('local:' + meta.name);
          resolve(meta);
        };
        tx.onerror = function () {
          db.close();
          reject(tx.error || new Error('IndexedDB write failed'));
        };
      });
    });
  }

  function loadLocalArchive() {
    return openPmtilesDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).get(IDB_ACTIVE_KEY);
        req.onsuccess = function () {
          db.close();
          resolve(req.result || null);
        };
        req.onerror = function () {
          db.close();
          reject(req.error || new Error('IndexedDB read failed'));
        };
      });
    });
  }

  function deleteLocalArchive() {
    setLocalMeta(null);
    return openPmtilesDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(IDB_ACTIVE_KEY);
        tx.oncomplete = function () {
          db.close();
          notifyChange(getPmtilesUrl());
          resolve(true);
        };
        tx.onerror = function () {
          db.close();
          reject(tx.error || new Error('IndexedDB delete failed'));
        };
      });
    }).catch(function () {
      notifyChange(getPmtilesUrl());
      return true;
    });
  }

  /* PMTiles Source adapter over a local Blob/File (supports HTTP-like range reads offline) */
  function createBlobSource(key, blob) {
    return {
      getKey: function () { return String(key || 'local.pmtiles'); },
      getBytes: function (offset, length) {
        var start = Math.max(0, Number(offset) || 0);
        var len = Math.max(0, Number(length) || 0);
        var end = len > 0 ? start + len : undefined;
        return blob.slice(start, end).arrayBuffer().then(function (buf) {
          return { data: buf };
        });
      }
    };
  }

  function fmtMb(bytes) {
    var b = Number(bytes || 0);
    if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.max(1, Math.round(b / 1024)) + ' KB';
  }

  function loadProtomaps() {
    if (typeof window !== 'undefined' && window.protomapsL && typeof window.protomapsL.leafletLayer === 'function') {
      return Promise.resolve(window.protomapsL);
    }
    if (protomapsPromise) return protomapsPromise;
    if (typeof document === 'undefined' || !document.head) {
      return Promise.reject(new Error('Protomaps Leaflet unavailable'));
    }
    protomapsPromise = new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-wc-protomaps]');
      if (existing) existing.parentNode && existing.parentNode.removeChild(existing);
      var s = document.createElement('script');
      s.setAttribute('data-wc-protomaps', '1');
      s.src = PROTOMAPS_CDN;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.onload = function () {
        if (window.protomapsL && typeof window.protomapsL.leafletLayer === 'function') {
          resolve(window.protomapsL);
        } else {
          protomapsPromise = null;
          reject(new Error('Protomaps Leaflet missing'));
        }
      };
      s.onerror = function () {
        protomapsPromise = null;
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('Protomaps Leaflet load error'));
      };
      document.head.appendChild(s);
    });
    return protomapsPromise;
  }

  function createCustomLayer(L, urlOrArchive, opts) {
    if (urlOrArchive && typeof urlOrArchive === 'object' && urlOrArchive.blob) {
      var src = createBlobSource(urlOrArchive.name || 'local.pmtiles', urlOrArchive.blob);
      return loadProtomaps().then(function (pmL) {
        return pmL.leafletLayer({
          url: src,
          flavor: 'light',
          lang: normalizeMapLang(opts && opts.lang),
          maxDataZoom: 15,
          attribution: '&copy; OpenStreetMap &middot; Protomaps (Offline)'
        });
      });
    }
    var v = validateUrl(urlOrArchive);
    if (!v) return Promise.resolve(null);
    var kind = classifyTileUrl(v);
    if (kind === 'xyz') {
      if (!L || typeof L.tileLayer !== 'function') return Promise.resolve(null);
      return Promise.resolve(L.tileLayer(v, {
        maxZoom: 19,
        crossOrigin: true,
        zIndex: 1,
        attribution: '&copy; OpenStreetMap &middot; Custom Tiles'
      }));
    }
    return loadProtomaps().then(function (pmL) {
      return pmL.leafletLayer({
        url: v,
        flavor: 'light',
        lang: normalizeMapLang(opts && opts.lang),
        maxDataZoom: 15,
        attribution: '&copy; OpenStreetMap &middot; Protomaps'
      });
    });
  }

  /* Pure Leaflet GridLayer fallback drawing a crisp coordinate grid + nearby offline stations */
  function createFallbackLayer(L, getStations) {
    if (!L || typeof L.GridLayer !== 'function') return null;
    var OfflineGrid = L.GridLayer.extend({
      createTile: function (coords) {
        var tile = document.createElement('canvas');
        var size = this.getTileSize();
        tile.width = size.x;
        tile.height = size.y;
        var ctx = tile.getContext('2d');
        if (!ctx) return tile;

        var isDark = false;
        try {
          isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        } catch (e) {}

        ctx.fillStyle = isDark ? '#141923' : '#f1f5f9';
        ctx.fillRect(0, 0, size.x, size.y);

        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.18)' : 'rgba(100,116,139,0.22)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0.5, 0.5, size.x - 1, size.y - 1);

        // Subtle crosshairs
        ctx.beginPath();
        ctx.moveTo(size.x / 2, 0); ctx.lineTo(size.x / 2, size.y);
        ctx.moveTo(0, size.y / 2); ctx.lineTo(size.x, size.y / 2);
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.08)' : 'rgba(100,116,139,0.10)';
        ctx.stroke();

        // Draw offline stations inside this tile if available
        var map = this._map;
        var stations = typeof getStations === 'function' ? getStations() : [];
        if (map && stations && stations.length && coords.z >= 11) {
          var nwPoint = coords.scaleBy(size);
          var sePoint = nwPoint.add(size);
          ctx.font = '600 11px system-ui, -apple-system, sans-serif';
          ctx.textBaseline = 'middle';
          for (var i = 0; i < stations.length; i++) {
            var st = stations[i];
            if (!st || !isFinite(st.lat) || !isFinite(st.lon)) continue;
            var pt = map.project([st.lat, st.lon], coords.z);
            if (pt.x < nwPoint.x - 40 || pt.x > sePoint.x + 40 || pt.y < nwPoint.y - 20 || pt.y > sePoint.y + 20) continue;
            var lx = pt.x - nwPoint.x;
            var ly = pt.y - nwPoint.y;
            ctx.fillStyle = isDark ? '#60a5fa' : '#0a4f9c';
            ctx.beginPath();
            ctx.arc(lx, ly, 3.5, 0, Math.PI * 2);
            ctx.fill();
            var labelText = st.ja || st.name || '';
            if (labelText && coords.z >= 12) {
              ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
              ctx.fillText(labelText, lx + 6, ly);
            }
          }
        }
        return tile;
      }
    });
    return new OfflineGrid({ opacity: 0.95, pane: 'tilePane', zIndex: 0 });
  }

  function renderSettingsSection(container, opts) {
    if (!container) return null;
    var lang = opts && opts.lang;
    var sec = document.createElement('div');
    sec.className = 'personal-sec offline-map-sec';

    var h = document.createElement('h3');
    h.textContent = '🗺️ ' + lbl('title', lang);
    sec.appendChild(h);

    var hint = document.createElement('p');
    hint.className = 'p-empty';
    hint.textContent = lbl('hint', lang);
    sec.appendChild(hint);

    var badge = document.createElement('span');
    badge.className = 'offline-map-badge';
    function updateBadge() {
      var local = getLocalMeta();
      var cur = getPmtilesUrl();
      if (local) {
        badge.textContent = '✓ ' + local.name + ' (' + fmtMb(local.size) + ')';
      } else if (!cur) {
        badge.textContent = '✓ ' + lbl('fallbackBadge', lang);
      } else {
        var kind = classifyTileUrl(cur);
        badge.textContent = '✓ ' + lbl(kind === 'xyz' ? 'activeXyzBadge' : 'activeBadge', lang);
      }
    }
    updateBadge();
    sec.appendChild(badge);

    var row = document.createElement('div');
    row.className = 'pmtiles-row';

    var input = document.createElement('input');
    input.type = 'url';
    input.className = 'pmtiles-input';
    input.placeholder = lbl('placeholder', lang);
    input.value = getPmtilesUrl();
    input.setAttribute('aria-label', lbl('title', lang));

    var saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-line';
    saveBtn.textContent = lbl('save', lang);
    saveBtn.addEventListener('click', function () {
      var ok = setPmtilesUrl(input.value);
      if (!ok) {
        if (opts && opts.toast) opts.toast(lbl('invalid', lang));
        return;
      }
      updateBadge();
      if (opts && opts.toast) opts.toast(lbl(getPmtilesUrl() ? 'saved' : 'cleared', lang), 'ok');
    });

    var clrBtn = document.createElement('button');
    clrBtn.type = 'button';
    clrBtn.className = 'btn btn-line';
    clrBtn.textContent = lbl('clear', lang);
    clrBtn.addEventListener('click', function () {
      input.value = '';
      setPmtilesUrl('');
      updateBadge();
      if (opts && opts.toast) opts.toast(lbl('cleared', lang), 'ok');
    });

    row.appendChild(input);
    row.appendChild(saveBtn);
    row.appendChild(clrBtn);
    sec.appendChild(row);

    /* Local offline prefecture .pmtiles archive import (stored in IndexedDB) */
    var localRow = document.createElement('div');
    localRow.className = 'pmtiles-row pmtiles-local-row';
    var fileLbl = document.createElement('label');
    fileLbl.className = 'btn btn-line pmtiles-file-btn';
    fileLbl.textContent = '📁 .pmtiles';
    var fileIn = document.createElement('input');
    fileIn.type = 'file';
    fileIn.accept = '.pmtiles,application/octet-stream';
    fileIn.hidden = true;
    fileLbl.appendChild(fileIn);

    var delLocalBtn = document.createElement('button');
    delLocalBtn.type = 'button';
    delLocalBtn.className = 'btn btn-line';
    delLocalBtn.textContent = '🗑️ ' + lbl('clear', lang);
    delLocalBtn.hidden = !getLocalMeta();

    fileIn.addEventListener('change', function () {
      var f = fileIn.files && fileIn.files[0];
      fileIn.value = '';
      if (!f) return;
      saveLocalArchive(f).then(function (meta) {
        delLocalBtn.hidden = false;
        updateBadge();
        loadProtomaps().catch(function () {});
        if (opts && opts.toast) opts.toast('✓ ' + meta.name + ' (' + fmtMb(meta.size) + ')', 'ok');
      }).catch(function () {
        if (opts && opts.toast) opts.toast(lbl('loadFailed', lang));
      });
    });

    delLocalBtn.addEventListener('click', function () {
      deleteLocalArchive().then(function () {
        delLocalBtn.hidden = true;
        updateBadge();
        if (opts && opts.toast) opts.toast(lbl('cleared', lang), 'ok');
      });
    });

    localRow.appendChild(fileLbl);
    localRow.appendChild(delLocalBtn);
    sec.appendChild(localRow);

    container.appendChild(sec);
    return sec;
  }

  var api = {
    PMTILES_KEY: PMTILES_KEY,
    LOCAL_META_KEY: LOCAL_META_KEY,
    PROTOMAPS_CDN: PROTOMAPS_CDN,
    validateUrl: validateUrl,
    classifyTileUrl: classifyTileUrl,
    getPmtilesUrl: getPmtilesUrl,
    setPmtilesUrl: setPmtilesUrl,
    getLocalMeta: getLocalMeta,
    saveLocalArchive: saveLocalArchive,
    loadLocalArchive: loadLocalArchive,
    deleteLocalArchive: deleteLocalArchive,
    createBlobSource: createBlobSource,
    onChange: onChange,
    loadProtomaps: loadProtomaps,
    createCustomLayer: createCustomLayer,
    createFallbackLayer: createFallbackLayer,
    renderSettingsSection: renderSettingsSection,
    label: lbl
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCOfflineMap = api;
})();

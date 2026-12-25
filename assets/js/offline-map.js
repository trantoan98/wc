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
    }
  };

  function getLang(lang) {
    if (lang && LABELS[lang]) return lang;
    try {
      var dl = document.documentElement && document.documentElement.getAttribute('lang');
      if (dl && LABELS[dl]) return dl;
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

  function createCustomLayer(L, url, opts) {
    var v = validateUrl(url);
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
      var cur = getPmtilesUrl();
      if (!cur) {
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
    container.appendChild(sec);
    return sec;
  }

  var api = {
    PMTILES_KEY: PMTILES_KEY,
    PROTOMAPS_CDN: PROTOMAPS_CDN,
    validateUrl: validateUrl,
    classifyTileUrl: classifyTileUrl,
    getPmtilesUrl: getPmtilesUrl,
    setPmtilesUrl: setPmtilesUrl,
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

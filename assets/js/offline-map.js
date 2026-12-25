/* Offline Base Map support (#5):
 * - Respects OSM Tile Usage Policy (never bulk-scrapes tile.openstreetmap.org).
 * - Provides an offline Canvas schematic GridLayer fallback (lat/lon grid + offline station markers)
 *   whenever OSM tiles cannot be fetched offline.
 * - Lets users configure a self-hosted PMTiles / XYZ tile pack URL for prefecture-level offline maps.
 */
(function () {
  'use strict';

  var PMTILES_KEY = 'wc-pmtiles-url';
  var LABELS = {
    vi: {
      title: 'Bản đồ nền ngoại tuyến (PMTiles)',
      hint: 'Để tuân thủ chính sách OpenStreetMap, app không tải hàng loạt ô bản đồ OSM. Khi mất mạng, app tự hiện lưới bản đồ ngoại tuyến kèm tên ga tàu. Bạn cũng có thể dán URL tệp PMTiles (Protomaps) tự lưu trữ.',
      placeholder: 'https://example.com/japan.pmtiles',
      save: 'Lưu URL',
      clear: 'Xóa',
      saved: 'Đã lưu URL bản đồ ngoại tuyến',
      cleared: 'Đã xóa URL bản đồ ngoại tuyến',
      invalid: 'URL phải bắt đầu bằng https:// hoặc http://',
      activeBadge: 'Đang cấu hình PMTiles',
      fallbackBadge: 'Lưới ngoại tuyến (0 KB)'
    },
    ja: {
      title: 'オフラインベースマップ (PMTiles)',
      hint: 'OSM利用規約を尊重し、タイルの一括ダウンロードは行いません。オフライン時は駅名付きグリッドを自動表示します。独自ホストのPMTiles URLも設定できます。',
      placeholder: 'https://example.com/japan.pmtiles',
      save: '保存',
      clear: '削除',
      saved: 'PMTiles URLを保存しました',
      cleared: 'PMTiles URLを削除しました',
      invalid: 'https:// または http:// で始まるURLを入力してください',
      activeBadge: 'PMTiles設定済み',
      fallbackBadge: 'オフライングリッド (0 KB)'
    },
    en: {
      title: 'Offline Base Map (PMTiles)',
      hint: 'To respect the OSM Tile Usage Policy, the app never bulk-scrapes OSM tiles. When offline, a schematic grid with station names renders automatically. You can also configure a self-hosted PMTiles URL.',
      placeholder: 'https://example.com/japan.pmtiles',
      save: 'Save URL',
      clear: 'Clear',
      saved: 'Offline map URL saved',
      cleared: 'Offline map URL cleared',
      invalid: 'URL must start with https:// or http://',
      activeBadge: 'PMTiles configured',
      fallbackBadge: 'Offline grid (0 KB)'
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
      return u.toString();
    } catch (e) {
      return null;
    }
  }

  function getPmtilesUrl() {
    try { return String(localStorage.getItem(PMTILES_KEY) || '').trim(); } catch (e) { return ''; }
  }

  function setPmtilesUrl(url) {
    var v = validateUrl(url);
    if (v === null) return false;
    try {
      if (v) localStorage.setItem(PMTILES_KEY, v);
      else localStorage.removeItem(PMTILES_KEY);
    } catch (e) {}
    return true;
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
      badge.textContent = getPmtilesUrl() ? ('✓ ' + lbl('activeBadge', lang)) : ('✓ ' + lbl('fallbackBadge', lang));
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
    validateUrl: validateUrl,
    getPmtilesUrl: getPmtilesUrl,
    setPmtilesUrl: setPmtilesUrl,
    createFallbackLayer: createFallbackLayer,
    renderSettingsSection: renderSettingsSection
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCOfflineMap = api;
})();

/* Map UI: self-hosted Leaflet renderer, marker clustering, Search-This-Area, pin picker, turn-by-turn routing with live compass/reroute, shared target view & OSM quick report */
(function () {
  'use strict';

  var LEAFLET_CSS_LOCAL = 'assets/vendor/leaflet/leaflet.min.css';
  var LEAFLET_CSS_CDN = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.css';
  var LEAFLET_JS_LOCAL = 'assets/vendor/leaflet/leaflet.min.js';
  var LEAFLET_JS_CDN = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.js';
  var MAX_RESULTS = 15;

  var CATS = {};
  var quickStations = [];
  var opts = null;
  var originGps = null;
  var originCustom = null;
  var leafletPromise = null;
  var map = null, osmTileLayer = null, customBaseLayer = null, customBaseUrl = '', customBaseLang = '', baseLayerReqId = 0;
  var markersLayer = null, routeLayer = null, corridorMarkersLayer = null, gpsDotMarker = null, watchId = null;
  var currentCat = null, currentFallbackUrl = '', allCandidates = [], currentResults = [], currentRadius = 0, currentRadiusIdx = 0, selectedIdx = -1;
  var activeFilter = 'all', activeClassFilter = 'all', walkSortState = 'idle', lastApiState = null;
  var viewMode = 'list', currentRouteDest = null, currentRouteOrigin = null, travelMode = 'walk';
  var lastRouteData = null, lastRouteStraight = false, sharedTarget = null;
  var routeCorridorAll = [], routeCorridorNightOnly = false, routeCorridorLoading = false, routeCorridorOpen = null;
  var savedMainRoute = null;
  var routeParkItems = null, routeParkLoading = false, routeParkError = false, routeParkMode = '', routeParkReqId = 0;
  var searchReqId = 0, routeReqId = 0, walkReqId = 0;
  var markerRefs = [], lastSearchCenter = null, suppressMoveCheck = false;
  var compassActive = false, routeCompassHeading = null, routeCompassArrow = null;
  var pinClickHandler = null, pickedCoords = null, pinMarker = null;
  var originMarkerRef = null, renderedMeHeading = null, markerCfgDlg = null;
  var el = {};

  var MARKER_PREFS_KEY = 'wc-map-marker-prefs';
  var MARKER_SHAPES = ['arrow', 'dot', 'pin'];
  var MARKER_COLORS = ['#1685e5', '#e11d48', '#15803d', '#d97706', '#7c3aed'];
  var MARKER_SIZES = { sm: 24, md: 32, lg: 40 };

  var MARKER_LABELS = {
    vi: {
      btn: 'Tùy chỉnh vị trí',
      title: 'Tùy chỉnh biểu tượng vị trí',
      shape: 'Kiểu biểu tượng',
      arrow: 'Mũi tên',
      dot: 'Chấm tròn',
      pin: 'Ghim',
      color: 'Màu sắc',
      size: 'Kích thước',
      sm: 'Nhỏ',
      md: 'Vừa',
      lg: 'Lớn',
      cone: 'Hiện nón chỉ hướng trên bản đồ',
      close: 'Đóng'
    },
    ja: {
      btn: '現在地の設定',
      title: '現在地マーカーのカスタマイズ',
      shape: 'アイコン形状',
      arrow: '矢印',
      dot: '丸ドット',
      pin: 'ピン',
      color: 'カラー',
      size: 'サイズ',
      sm: '小',
      md: '中',
      lg: '大',
      cone: '地図上に方向コーンを表示',
      close: '閉じる'
    },
    en: {
      btn: 'Marker style',
      title: 'Customize location marker',
      shape: 'Icon style',
      arrow: 'Arrow',
      dot: 'Dot',
      pin: 'Pin',
      color: 'Color',
      size: 'Size',
      sm: 'Small',
      md: 'Medium',
      lg: 'Large',
      cone: 'Show direction cone on map',
      close: 'Close'
    }
  };

  function mkt(key) {
    var lang = 'vi';
    try {
      var dl = document.documentElement && document.documentElement.getAttribute('lang');
      if (dl) lang = String(dl).split('-')[0];
    } catch (e) {}
    var p = MARKER_LABELS[lang] || MARKER_LABELS.en;
    return p[key] || MARKER_LABELS.en[key] || key;
  }

  function getMarkerPrefs() {
    var def = { shape: 'arrow', color: '#1685e5', size: 'md', showCone: true };
    try {
      var raw = localStorage.getItem(MARKER_PREFS_KEY);
      if (!raw) return def;
      var p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return def;
      return {
        shape: MARKER_SHAPES.indexOf(p.shape) >= 0 ? p.shape : 'arrow',
        color: MARKER_COLORS.indexOf(p.color) >= 0 ? p.color : '#1685e5',
        size: MARKER_SIZES[p.size] ? p.size : 'md',
        showCone: p.showCone !== false
      };
    } catch (e) {
      return def;
    }
  }

  function saveMarkerPrefs(next) {
    var cur = getMarkerPrefs();
    var merged = {
      shape: next && MARKER_SHAPES.indexOf(next.shape) >= 0 ? next.shape : cur.shape,
      color: next && MARKER_COLORS.indexOf(next.color) >= 0 ? next.color : cur.color,
      size: next && MARKER_SIZES[next.size] ? next.size : cur.size,
      showCone: next && typeof next.showCone === 'boolean' ? next.showCone : cur.showCone
    };
    try { localStorage.setItem(MARKER_PREFS_KEY, JSON.stringify(merged)); } catch (e) {}
    applyMarkerPrefsToMap();
    return merged;
  }

  function buildUserMarkerHtml(prefs, headingDeg) {
    var px = MARKER_SIZES[prefs.size] || 32;
    var hasHeading = headingDeg != null && isFinite(headingDeg);
    var rot = hasHeading ? headingDeg : 0;
    var coneHtml = prefs.showCone
      ? '<span class="wc-me-cone" style="border-bottom-color:' + prefs.color + '44;' + (hasHeading ? '' : 'opacity:.45;') + '"></span>'
      : '';
    var bodyCls = 'wc-me-body wc-me-' + prefs.shape;
    var bodyStyle = 'background:' + prefs.color + ';';
    if (prefs.shape === 'arrow') {
      bodyStyle = 'border-bottom-color:' + prefs.color + ';';
    }
    var glyph = prefs.shape === 'pin' ? '<span class="wc-me-pin-dot"></span>' : '';
    return '<div class="wc-me-wrap" style="width:' + px + 'px;height:' + px + 'px">' +
      '<div class="wc-me-rotator" style="transform:rotate(' + rot.toFixed(1) + 'deg)">' +
      coneHtml +
      '<span class="' + bodyCls + '" style="' + bodyStyle + '">' + glyph + '</span>' +
      '</div></div>';
  }

  function createUserMarkerIcon(headingDeg) {
    var prefs = getMarkerPrefs();
    var px = MARKER_SIZES[prefs.size] || 32;
    return window.L.divIcon({
      className: 'wc-me-icon',
      html: buildUserMarkerHtml(prefs, headingDeg),
      iconSize: [px, px],
      iconAnchor: [px / 2, px / 2]
    });
  }

  function currentUserMapHeading() {
    if (routeCompassHeading != null && isFinite(routeCompassHeading)) return routeCompassHeading;
    return null;
  }

  function updateUserMarkerHeading() {
    var h = currentUserMapHeading();
    if (h == null) return;
    if (window.WCLocate && WCLocate.unwrapAngle) renderedMeHeading = WCLocate.unwrapAngle(renderedMeHeading, h);
    else renderedMeHeading = h;
    var degStr = 'rotate(' + renderedMeHeading.toFixed(1) + 'deg)';
    [gpsDotMarker, originMarkerRef].forEach(function (mk) {
      if (!mk || typeof mk.getElement !== 'function') return;
      var rootEl = mk.getElement();
      if (!rootEl) return;
      var rot = rootEl.querySelector('.wc-me-rotator');
      if (rot) rot.style.transform = degStr;
      var cone = rootEl.querySelector('.wc-me-cone');
      if (cone) cone.style.opacity = '1';
    });
  }

  function applyMarkerPrefsToMap() {
    if (!window.L) return;
    var icon = createUserMarkerIcon(currentUserMapHeading());
    if (gpsDotMarker && typeof gpsDotMarker.setIcon === 'function') gpsDotMarker.setIcon(icon);
    if (originMarkerRef && typeof originMarkerRef.setIcon === 'function') originMarkerRef.setIcon(icon);
  }

  function openMarkerCustomizer() {
    if (typeof document === 'undefined') return;
    if (markerCfgDlg && markerCfgDlg.parentNode) markerCfgDlg.parentNode.removeChild(markerCfgDlg);
    var dlg = document.createElement('dialog');
    dlg.className = 'note-dialog comm-dialog';
    dlg.setAttribute('aria-label', mkt('title'));
    var box = document.createElement('div');
    box.className = 'note-dialog-box';

    var h = document.createElement('h3');
    h.className = 'note-dialog-title';
    h.textContent = '🎨 ' + mkt('title');
    box.appendChild(h);

    var preview = document.createElement('div');
    preview.className = 'wc-me-preview';
    box.appendChild(preview);

    function renderPreview() {
      var prefs = getMarkerPrefs();
      var px = MARKER_SIZES[prefs.size] || 32;
      preview.textContent = '';
      var wrap = document.createElement('div');
      wrap.className = 'wc-me-wrap';
      wrap.style.width = px + 'px';
      wrap.style.height = px + 'px';
      var rot = document.createElement('div');
      rot.className = 'wc-me-rotator';
      rot.style.transform = 'rotate(35deg)';
      if (prefs.showCone) {
        var cone = document.createElement('span');
        cone.className = 'wc-me-cone';
        cone.style.borderBottomColor = prefs.color + '55';
        rot.appendChild(cone);
      }
      var body = document.createElement('span');
      body.className = 'wc-me-body wc-me-' + prefs.shape;
      if (prefs.shape === 'arrow') body.style.borderBottomColor = prefs.color;
      else body.style.background = prefs.color;
      if (prefs.shape === 'pin') {
        var pd = document.createElement('span');
        pd.className = 'wc-me-pin-dot';
        body.appendChild(pd);
      }
      rot.appendChild(body);
      wrap.appendChild(rot);
      preview.appendChild(wrap);
    }

    var sLbl = document.createElement('div'); sLbl.className = 'comm-sub-label'; sLbl.textContent = mkt('shape');
    box.appendChild(sLbl);
    var sRow = document.createElement('div'); sRow.className = 'note-tags-row';
    var shapeBtns = [];
    MARKER_SHAPES.forEach(function (sh) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sort-chip' + (getMarkerPrefs().shape === sh ? ' active' : '');
      b.textContent = mkt(sh);
      b.addEventListener('click', function () {
        saveMarkerPrefs({ shape: sh });
        shapeBtns.forEach(function (pair) { pair.b.classList.toggle('active', pair.id === sh); });
        renderPreview();
      });
      shapeBtns.push({ id: sh, b: b });
      sRow.appendChild(b);
    });
    box.appendChild(sRow);

    var cLbl = document.createElement('div'); cLbl.className = 'comm-sub-label'; cLbl.textContent = mkt('color');
    box.appendChild(cLbl);
    var cRow = document.createElement('div'); cRow.className = 'wc-me-color-row';
    var colorBtns = [];
    MARKER_COLORS.forEach(function (col) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'wc-me-swatch' + (getMarkerPrefs().color === col ? ' active' : '');
      b.style.background = col;
      b.setAttribute('aria-label', col);
      b.addEventListener('click', function () {
        saveMarkerPrefs({ color: col });
        colorBtns.forEach(function (pair) { pair.b.classList.toggle('active', pair.id === col); });
        renderPreview();
      });
      colorBtns.push({ id: col, b: b });
      cRow.appendChild(b);
    });
    box.appendChild(cRow);

    var zLbl = document.createElement('div'); zLbl.className = 'comm-sub-label'; zLbl.textContent = mkt('size');
    box.appendChild(zLbl);
    var zRow = document.createElement('div'); zRow.className = 'note-tags-row';
    var sizeBtns = [];
    ['sm', 'md', 'lg'].forEach(function (sz) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sort-chip' + (getMarkerPrefs().size === sz ? ' active' : '');
      b.textContent = mkt(sz);
      b.addEventListener('click', function () {
        saveMarkerPrefs({ size: sz });
        sizeBtns.forEach(function (pair) { pair.b.classList.toggle('active', pair.id === sz); });
        renderPreview();
      });
      sizeBtns.push({ id: sz, b: b });
      zRow.appendChild(b);
    });
    box.appendChild(zRow);

    var coneLbl = document.createElement('label'); coneLbl.className = 'quake-alert-check';
    var coneChk = document.createElement('input'); coneChk.type = 'checkbox';
    coneChk.checked = getMarkerPrefs().showCone;
    coneChk.addEventListener('change', function () {
      saveMarkerPrefs({ showCone: !!coneChk.checked });
      renderPreview();
    });
    var coneTxt = document.createElement('span'); coneTxt.textContent = mkt('cone');
    coneLbl.appendChild(coneChk); coneLbl.appendChild(coneTxt);
    box.appendChild(coneLbl);

    var acts = document.createElement('div'); acts.className = 'note-dialog-actions';
    var closeB = document.createElement('button'); closeB.type = 'button'; closeB.className = 'btn btn-solid';
    closeB.textContent = mkt('close');
    function closeDlg() {
      try { if (dlg.open && typeof dlg.close === 'function') dlg.close(); } catch (e) {}
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      if (markerCfgDlg === dlg) markerCfgDlg = null;
    }
    closeB.addEventListener('click', closeDlg);
    acts.appendChild(closeB);
    box.appendChild(acts);

    dlg.appendChild(box);
    dlg.addEventListener('click', function (ev) { if (ev.target === dlg) closeDlg(); });
    dlg.addEventListener('close', closeDlg);
    markerCfgDlg = dlg;
    document.body.appendChild(dlg);
    renderPreview();
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  function pv() { return window.WCProviders; }
  function mt(key, vars) {
    var s = (opts && opts.trSection('map', key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(String(vars[k])); });
    return s;
  }
  function nt(key, vars) {
    var s = (opts && opts.trSection('nearby', key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(String(vars[k])); });
    return s;
  }
  function haversine(a, b, c, d) { return pv() ? pv().haversine(a, b, c, d) : 0; }
  function bearingDeg(a, b, c, d) { return pv() ? pv().bearingDeg(a, b, c, d) : 0; }
  function compassDir(deg) {
    var keys = ['dirN', 'dirNE', 'dirE', 'dirSE', 'dirS', 'dirSW', 'dirW', 'dirNW'];
    return mt(keys[Math.round(((deg || 0) + 360) % 360 / 45) % 8]);
  }
  function fmtDist(m) {
    if (m < 10) return Math.max(1, Math.round(m)) + ' m';
    if (m < 1000) return Math.round(m / 10) * 10 + ' m';
    return (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km';
  }
  function fmtDur(sec) {
    var mins = Math.max(1, Math.round(sec / 60));
    if (mins < 60) return mins + ' ' + mt('minShort');
    var h = Math.floor(mins / 60), rm = mins % 60;
    return h + ' ' + mt('hrShort') + (rm ? ' ' + rm + ' ' + mt('minShort') : '');
  }
  function cleanName(s) { return String(s || '').replace(/;/g, ' · ').trim(); }

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise(function (resolve, reject) {
      if (!document.getElementById('leaflet-css')) {
        var link = document.createElement('link');
        link.id = 'leaflet-css'; link.rel = 'stylesheet'; link.href = LEAFLET_CSS_LOCAL;
        link.onerror = function () { if (link.href.indexOf(LEAFLET_CSS_CDN) < 0) link.href = LEAFLET_CSS_CDN; };
        document.head.appendChild(link);
      }
      function loadScript(src, fallback) {
        var s = document.createElement('script'); s.src = src; s.async = true;
        s.onload = function () { if (window.L) resolve(window.L); else reject(new Error('Leaflet missing')); };
        s.onerror = function () { if (fallback) loadScript(fallback, null); else { leafletPromise = null; reject(new Error('Leaflet load error')); } };
        document.head.appendChild(s);
      }
      loadScript(LEAFLET_JS_LOCAL, LEAFLET_JS_CDN);
    });
    return leafletPromise;
  }

  function updateSearchAreaBtn() {
    if (!el.searchAreaBtn || !map) return;
    if (viewMode !== 'list' || !currentCat || !lastSearchCenter || suppressMoveCheck) {
      el.searchAreaBtn.hidden = true;
      return;
    }
    var c = map.getCenter();
    var moved = haversine(lastSearchCenter.lat, lastSearchCenter.lon, c.lat, c.lng);
    el.searchAreaBtn.hidden = moved < 250;
  }

  function syncBaseTileLayer(L) {
    if (!map || !L) return;
    var reqId = ++baseLayerReqId;
    var lang = opts && opts.getLang ? opts.getLang() : 'ja';
    var localMeta = (window.WCOfflineMap && typeof WCOfflineMap.getLocalMeta === 'function')
      ? WCOfflineMap.getLocalMeta()
      : null;
    var url = (window.WCOfflineMap && typeof WCOfflineMap.getPmtilesUrl === 'function')
      ? WCOfflineMap.getPmtilesUrl()
      : '';
    var targetKey = localMeta ? ('local:' + localMeta.name + ':' + localMeta.updatedAt) : url;
    if (!targetKey) {
      if (customBaseLayer && map.hasLayer(customBaseLayer)) map.removeLayer(customBaseLayer);
      customBaseLayer = null;
      customBaseUrl = '';
      customBaseLang = '';
      if (osmTileLayer && !map.hasLayer(osmTileLayer)) osmTileLayer.addTo(map);
      return;
    }
    if (customBaseLayer && customBaseUrl === targetKey && customBaseLang === lang && map.hasLayer(customBaseLayer)) {
      return;
    }
    if (osmTileLayer && !map.hasLayer(osmTileLayer) && !customBaseLayer) {
      osmTileLayer.addTo(map);
    }
    if (!window.WCOfflineMap || typeof WCOfflineMap.createCustomLayer !== 'function') return;
    var sourcePromise = localMeta && typeof WCOfflineMap.loadLocalArchive === 'function'
      ? WCOfflineMap.loadLocalArchive()
      : Promise.resolve(url);
    sourcePromise.then(function (sourceVal) {
      if (reqId !== baseLayerReqId || !map) return null;
      if (!sourceVal) return url ? WCOfflineMap.createCustomLayer(L, url, { lang: lang }) : null;
      return WCOfflineMap.createCustomLayer(L, sourceVal, { lang: lang });
    }).then(function (layer) {
      if (reqId !== baseLayerReqId || !map || !layer) return;
      if (customBaseLayer && map.hasLayer(customBaseLayer)) map.removeLayer(customBaseLayer);
      if (osmTileLayer && map.hasLayer(osmTileLayer)) map.removeLayer(osmTileLayer);
      customBaseLayer = layer;
      customBaseUrl = targetKey;
      customBaseLang = lang;
      layer.addTo(map);
    }).catch(function () {
      if (reqId !== baseLayerReqId || !map) return;
      if (customBaseLayer && map.hasLayer(customBaseLayer)) map.removeLayer(customBaseLayer);
      customBaseLayer = null;
      customBaseUrl = '';
      customBaseLang = '';
      if (osmTileLayer && !map.hasLayer(osmTileLayer)) osmTileLayer.addTo(map);
      if (opts && opts.toast && window.WCOfflineMap && typeof WCOfflineMap.label === 'function') {
        opts.toast(WCOfflineMap.label('loadFailed', lang));
      }
    });
  }

  function ensureMap() {
    return loadLeaflet().then(function (L) {
      if (!map) {
        map = L.map('leaflet-map', { zoomControl: true, attributionControl: true });
        if (window.WCOfflineMap && WCOfflineMap.createFallbackLayer) {
          var fbLayer = WCOfflineMap.createFallbackLayer(L, function () {
            return (window.WCStations && typeof WCStations.getAll === 'function') ? WCStations.getAll() : [];
          });
          if (fbLayer) fbLayer.addTo(map);
        }
        osmTileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap', zIndex: 1 });
        syncBaseTileLayer(L);
        markersLayer = L.layerGroup().addTo(map);
        routeLayer = L.layerGroup().addTo(map);
        corridorMarkersLayer = L.layerGroup().addTo(map);
        map.on('moveend', updateSearchAreaBtn);
        map.on('zoomend', function () {
          if (viewMode === 'list' && currentResults.length) {
            var org = getActiveOrigin();
            if (org) renderClusterMarkers(org, currentResults, selectedIdx);
          }
        });
      }
      refreshMapSize();
      return L;
    });
  }
  function refreshMapSize() {
    if (!map) return;
    requestAnimationFrame(function () { if (map) map.invalidateSize(); });
    setTimeout(function () { if (map) map.invalidateSize(); }, 160);
  }
  function setMapOverlay(text, withSpinner) {
    if (!text) { el.mapOverlay.hidden = true; el.mapOverlay.textContent = ''; return; }
    el.mapOverlay.textContent = '';
    if (withSpinner) { var sp = document.createElement('span'); sp.className = 'spinner'; el.mapOverlay.appendChild(sp); }
    var span = document.createElement('span'); span.textContent = text; el.mapOverlay.appendChild(span);
    el.mapOverlay.hidden = false;
  }

  function getActiveOrigin() {
    if (originCustom) return { lat: originCustom.lat, lon: originCustom.lon, label: originCustom.label, isCustom: true };
    if (originGps) return { lat: originGps.lat, lon: originGps.lon, label: originGps.label || mt('originGps'), isCustom: false };
    return null;
  }

  function buildPlaceShareUrl(it) {
    var base = location.origin + location.pathname.replace(/index\.html$/, '');
    var q = '?lat=' + encodeURIComponent(Number(it.lat).toFixed(5)) +
      '&lon=' + encodeURIComponent(Number(it.lon).toFixed(5));
    if (it.name) q += '&name=' + encodeURIComponent(String(it.name).slice(0, 80));
    var lang = opts && opts.getLang ? opts.getLang() : 'vi';
    if (lang && lang !== 'vi') q += '&lang=' + encodeURIComponent(lang);
    return base + q;
  }

  function sharePlace(it) {
    if (!it || it.lat == null || it.lon == null) return;
    var url = buildPlaceShareUrl(it);
    var title = it.name || opts.trCore('title');
    var text = title + (it.sub ? (' · ' + it.sub) : '');
    if (navigator.share) {
      navigator.share({ title: title, text: text, url: url }).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(
        function () { if (opts && opts.toast) opts.toast(nt('shareCopied'), 'ok'); },
        function () { if (opts && opts.toast) opts.toast(url); }
      );
    } else if (opts && opts.toast) {
      opts.toast(url);
    }
  }

  function renderQuickStations() {
    var wrap = document.getElementById('quick-stations');
    if (!wrap) return;
    wrap.textContent = '';
    quickStations.forEach(function (st) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'quick-chip'; b.textContent = '🚉 ' + st.label;
      b.addEventListener('click', function () {
        setCustomOrigin({ lat: st.lat, lon: st.lon, label: st.label, sub: '' });
        if (window.WCFavorites) WCFavorites.addHistory({ type: 'addr', label: st.label, lat: st.lat, lon: st.lon });
        if (opts && opts.toast) opts.toast(mt('addrSetToast') + ': ' + st.label, 'ok');
      });
      wrap.appendChild(b);
    });
  }

  function renderOriginStatus() {
    var active = getActiveOrigin();
    el.gpsBtn.classList.toggle('active', !!active && !active.isCustom);
    el.originStatus.textContent = '';
    var pill = document.createElement('span'); pill.className = 'origin-pill' + (active && active.isCustom ? ' is-custom' : '');
    var txt = document.createElement('span');
    if (active && active.isCustom) {
      txt.textContent = '📍 ' + mt('originCustom') + ' ' + active.label;
    } else if (originGps && originGps.acc && window.WCLocate) {
      txt.textContent = '🎯 ' + WCLocate.formatAccuracyText(originGps.acc, nt);
    } else {
      txt.textContent = '🎯 ' + ((active && active.label) || mt('originGps'));
    }
    pill.appendChild(txt); el.originStatus.appendChild(pill);

    if (active && active.isCustom) {
      var findBtn = document.createElement('button'); findBtn.type = 'button'; findBtn.className = 'origin-chip-btn is-primary';
      findBtn.textContent = mt('findWcHereBtn');
      findBtn.addEventListener('click', function () { openCategory('wcNearby'); });
      el.originStatus.appendChild(findBtn);

      if (window.WCFavorites) {
        var favO = document.createElement('button'); favO.type = 'button';
        var isFO = WCFavorites.isFavPlace(active.lat, active.lon);
        favO.className = 'origin-save-btn' + (isFO ? ' on' : '');
        favO.textContent = WCFavorites.saveBtnLabel(isFO);
        favO.addEventListener('click', function () {
          WCFavorites.toggleFavPlace({ label: active.label, sub: originCustom.sub || '', lat: active.lat, lon: active.lon });
          renderOriginStatus();
        });
        el.originStatus.appendChild(favO);
      }
      var dirBtn = document.createElement('button'); dirBtn.type = 'button'; dirBtn.className = 'origin-chip-btn';
      dirBtn.textContent = '🧭 ' + mt('routeToAddr');
      dirBtn.addEventListener('click', function () { routeToEnteredAddress(active); });
      el.originStatus.appendChild(dirBtn);

      var resetBtn = document.createElement('button'); resetBtn.type = 'button'; resetBtn.className = 'origin-chip-btn ghost';
      resetBtn.textContent = mt('useGpsBtn');
      resetBtn.addEventListener('click', function () {
        originCustom = null; el.addrInput.value = ''; syncAddrClearBtn(); hideAddrUI(); renderOriginStatus(); updateCardGmapsLinks();
        if (window.WCAddrAutoClear && typeof WCAddrAutoClear.stopTimer === 'function') WCAddrAutoClear.stopTimer();
        if (opts && opts.onOriginChanged) opts.onOriginChanged(originGps);
      });
      el.originStatus.appendChild(resetBtn);
    } else if (window.WCLocate) {
      var pinBtn = document.createElement('button'); pinBtn.type = 'button'; pinBtn.className = 'origin-save-btn';
      pinBtn.textContent = nt('pinPickBtn');
      pinBtn.addEventListener('click', function () { openPinPicker(); });
      el.originStatus.appendChild(pinBtn);
    }
  }

  function syncAddrClearBtn() {
    if (!el.addrInput || !el.addrClearBtn) return;
    var hasVal = String(el.addrInput.value || '').length > 0;
    el.addrClearBtn.hidden = !hasVal;
    if (el.addrInputWrap) el.addrInputWrap.classList.toggle('has-value', hasVal);
  }
  function makeCloseIcon() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg'); svg.setAttribute('aria-hidden', 'true');
    var use = document.createElementNS(ns, 'use'); use.setAttribute('href', 'assets/icons/sprite.svg#i-close');
    svg.appendChild(use); return svg;
  }
  function hideAddrUI() { el.addrMsg.hidden = true; el.addrChoices.hidden = true; el.addrChoices.textContent = ''; }
  function showAddrMsg(text) { el.addrMsg.textContent = text; el.addrMsg.hidden = false; }

  function setCustomOrigin(pl) {
    if (!pl || pl.lat == null || pl.lon == null) return;
    originCustom = { lat: Number(pl.lat), lon: Number(pl.lon), label: pl.label || '', sub: pl.sub || '' };
    if (el.addrInput) el.addrInput.value = originCustom.label;
    syncAddrClearBtn();
    if (window.WCAddrAutoClear && typeof WCAddrAutoClear.scheduleClear === 'function') WCAddrAutoClear.scheduleClear();
    hideAddrUI();
    renderOriginStatus();
    updateCardGmapsLinks();
    if (opts && opts.onOriginChanged) opts.onOriginChanged({ lat: originCustom.lat, lon: originCustom.lon, label: originCustom.label, isCustom: true });
    if (el.sheet && el.sheet.open && currentCat) loadNearby(currentCat, true);
  }

  function selectCustomAddress(item, searchOpts) {
    var shortLabel = cleanName(item.title || item.name || item.display_name || '');
    var sub = cleanName(item.sub || '');
    var pl = { lat: parseFloat(item.lat), lon: parseFloat(item.lon), label: shortLabel, sub: sub };
    if (window.WCFavorites) WCFavorites.addHistory({ type: 'addr', label: shortLabel, lat: pl.lat, lon: pl.lon });
    setCustomOrigin(pl);
    if (opts && opts.toast) opts.toast(mt('addrSetToast') + ': ' + shortLabel, 'ok');
    if (searchOpts && searchOpts.openWc && !(el.sheet && el.sheet.open)) {
      openCategory('wcNearby');
    }
  }

  var addrReqId = 0;

  function searchAddress(query, targetMsgEl, targetListEl, searchOpts) {
    syncAddrClearBtn();
    var raw = String(query || '').trim();
    if (!raw) return;
    var reqId = ++addrReqId;
    var msgBox = targetMsgEl || el.addrMsg;
    var listBox = targetListEl || el.addrChoices;
    if (window.WCLocate && WCLocate.parseDirectCoords) {
      var parsedCoords = WCLocate.parseDirectCoords(raw);
      if (parsedCoords) {
        var cLbl = nt('coordsLabel') + ' (' + parsedCoords.lat.toFixed(4) + ', ' + parsedCoords.lon.toFixed(4) + ')';
        selectCustomAddress({ lat: parsedCoords.lat, lon: parsedCoords.lon, title: cLbl, sub: '' }, searchOpts);
        return;
      }
    }
    listBox.hidden = true; listBox.textContent = '';
    msgBox.textContent = mt('searchingAddr'); msgBox.hidden = false;
    if (!window.WCGeocode) { msgBox.textContent = mt('addrError'); return; }

    var isOffline = navigator.onLine === false;
    if (el.addrSearchBtn) el.addrSearchBtn.classList.add('is-loading');
    var langPref = ((opts.getLangMeta() && opts.getLangMeta().geoLang) || 'en') + ',ja,en';

    WCGeocode.search(raw, { langPref: langPref, refGps: originGps, offlineOnly: isOffline }).then(function (rows) {
      if (reqId !== addrReqId) return;
      if (!rows.length) { msgBox.textContent = isOffline ? mt('offlineMapMsg') : mt('addrNotFound'); return; }
      if (rows.length === 1) { msgBox.hidden = true; selectCustomAddress(rows[0], searchOpts); return; }
      msgBox.textContent = mt('pickAddr');
      rows.forEach(function (item) {
        var li = document.createElement('li');
        var btn = document.createElement('button'); btn.type = 'button';
        var st = document.createElement('strong'); st.textContent = item.title;
        var sm = document.createElement('small'); sm.textContent = item.sub || '';
        btn.appendChild(st); btn.appendChild(sm);
        btn.addEventListener('click', function () { msgBox.hidden = true; listBox.hidden = true; listBox.textContent = ''; selectCustomAddress(item, searchOpts); });
        li.appendChild(btn); listBox.appendChild(li);
      });
      listBox.hidden = false;
    }).catch(function () {
      if (reqId !== addrReqId) return;
      msgBox.textContent = isOffline ? mt('offlineMapMsg') : mt('addrError');
    }).then(function () {
      if (reqId === addrReqId && el.addrSearchBtn) el.addrSearchBtn.classList.remove('is-loading');
    });
  }

  function requestGpsOnce(forceFresh) {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) { reject(new Error('nogeo')); return; }
      function onSuccess(p) {
        originGps = { lat: p.coords.latitude, lon: p.coords.longitude, label: (originGps && originGps.label) || mt('originGps'), acc: p.coords.accuracy || null };
        renderOriginStatus();
        if (opts && opts.onGpsCoords) opts.onGpsCoords({ lat: originGps.lat, lon: originGps.lon });
        resolve(originGps);
      }
      navigator.geolocation.getCurrentPosition(onSuccess, function (e) {
        if (e && e.code === 1) { reject(e); return; }
        navigator.geolocation.getCurrentPosition(onSuccess, function (e2) { reject(e2); }, {
          enableHighAccuracy: false, timeout: 8000, maximumAge: forceFresh ? 30000 : 120000
        });
      }, { enableHighAccuracy: true, timeout: 10000, maximumAge: forceFresh ? 0 : 15000 });
    });
  }

  function makeGmapsLink(url) {
    var a = document.createElement('a'); a.className = 'gmaps-fallback'; a.target = '_blank'; a.rel = 'noopener'; a.href = url;
    a.textContent = mt('openGmapsFallback'); return a;
  }

  function routeToEnteredAddress(dest) {
    if (!dest) return;
    currentCat = null;
    currentFallbackUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest.lat + ',' + dest.lon) + '&travelmode=walking';
    openSheet();
    el.sheetTitle.textContent = '🧭 ' + dest.label;
    el.sheetSub.textContent = mt('gettingGps');
    el.body.textContent = '';
    setMapOverlay(mt('gettingGps'), true);
    (originGps ? Promise.resolve(originGps) : requestGpsOnce(false)).then(function (gps) {
      startRoute({ lat: gps.lat, lon: gps.lon, label: gps.label || mt('originGps') }, { name: dest.label, sub: dest.sub || '', lat: dest.lat, lon: dest.lon });
    }).catch(function () {
      setMapOverlay(null);
      viewMode = 'need-origin';
      el.sheetSub.textContent = mt('gpsRequiredTitle');
      var box = document.createElement('div'); box.className = 'sheet-empty';
      var pMsg = document.createElement('p'); pMsg.textContent = mt('gpsRequiredHint');
      box.appendChild(pMsg); box.appendChild(makeGmapsLink(currentFallbackUrl)); el.body.appendChild(box);
    });
  }

  var routeCompassWasAligned = false;
  var routeCompassBtn = null;

  function updateRouteCompassArrow() {
    updateUserMarkerHeading();
    if (!compassActive || !routeCompassArrow || routeCompassHeading == null || !currentRouteDest) return;
    var refOrg = (watchId !== null && originGps) ? originGps : currentRouteOrigin;
    if (!refOrg) return;
    var brg = bearingDeg(refOrg.lat, refOrg.lon, currentRouteDest.lat, currentRouteDest.lon);
    var rel = (brg - routeCompassHeading + 360) % 360;
    routeCompassArrow.style.transform = 'rotate(' + rel.toFixed(1) + 'deg)';
    if (window.WCLocate && WCLocate.relativeTurn) {
      var turn = WCLocate.relativeTurn(brg, routeCompassHeading);
      var aligned = !!(turn && turn.state === 'ahead');
      if (routeCompassBtn) routeCompassBtn.classList.toggle('is-aligned', aligned);
      if (aligned && !routeCompassWasAligned && WCLocate.triggerAlignedFeedback) {
        WCLocate.triggerAlignedFeedback();
      }
      routeCompassWasAligned = aligned;
    }
  }

  function stopFollowGps() {
    if (watchId !== null && navigator.geolocation) { try { navigator.geolocation.clearWatch(watchId); } catch (e) {} watchId = null; }
    if (gpsDotMarker && map) { try { map.removeLayer(gpsDotMarker); } catch (e) {} gpsDotMarker = null; }
    if (window.WCLocate && WCLocate.stopCompass) WCLocate.stopCompass();
    if (window.WCVoiceNav && WCVoiceNav.stop) WCVoiceNav.stop();
    compassActive = false; routeCompassHeading = null; routeCompassArrow = null; routeCompassBtn = null; routeCompassWasAligned = false;
    if (map && pinClickHandler) { map.off('click', pinClickHandler); pinClickHandler = null; }
    if (pinMarker && markersLayer) { try { markersLayer.removeLayer(pinMarker); } catch (e) {} pinMarker = null; }
  }

  function openPinPicker() {
    viewMode = 'pin-pick';
    stopFollowGps();
    if (el.searchAreaBtn) el.searchAreaBtn.hidden = true;
    var startOrg = getActiveOrigin();
    var lat0 = startOrg ? startOrg.lat : 35.6812;
    var lon0 = startOrg ? startOrg.lon : 139.7671;
    pickedCoords = { lat: lat0, lon: lon0 };
    openSheet();
    el.sheetTitle.textContent = nt('pinPickBtn');
    el.sheetSub.textContent = lat0.toFixed(4) + ', ' + lon0.toFixed(4);
    el.body.textContent = '';
    var box = document.createElement('div'); box.className = 'sheet-prompt';
    var p = document.createElement('p'); p.textContent = nt('pinPickHint');
    var useBtn = document.createElement('button'); useBtn.type = 'button'; useBtn.className = 'btn btn-solid';
    useBtn.textContent = '📍 ' + nt('pinPickUseBtn');
    useBtn.addEventListener('click', function () {
      var c = pickedCoords || { lat: lat0, lon: lon0 };
      var lbl = nt('coordsLabel') + ' (' + c.lat.toFixed(4) + ', ' + c.lon.toFixed(4) + ')';
      stopFollowGps();
      currentCat = null;
      setCustomOrigin({ lat: c.lat, lon: c.lon, label: lbl, sub: '' });
      openCategory('wcNearby');
    });
    box.appendChild(p); box.appendChild(useBtn);
    el.body.appendChild(box);
    setMapOverlay(mt('routingLoading'), true);
    ensureMap().then(function (L) {
      if (viewMode !== 'pin-pick') return;
      setMapOverlay(null);
      clearLayers();
      map.setView([lat0, lon0], startOrg ? 16 : 12);
      pinMarker = L.marker([lat0, lon0], {
        draggable: true,
        icon: L.divIcon({ className: '', html: '<div class="wc-pin-origin"></div>', iconSize: [22, 22], iconAnchor: [11, 11] })
      }).addTo(markersLayer);
      function updatePick(lat, lon) {
        pickedCoords = { lat: lat, lon: lon };
        el.sheetSub.textContent = lat.toFixed(4) + ', ' + lon.toFixed(4);
      }
      pinMarker.on('dragend', function () { var pos = pinMarker.getLatLng(); updatePick(pos.lat, pos.lng); });
      pinClickHandler = function (ev) { pinMarker.setLatLng(ev.latlng); updatePick(ev.latlng.lat, ev.latlng.lng); };
      map.on('click', pinClickHandler);
      refreshMapSize();
    }).catch(function () { setMapOverlay(mt('mapLibError'), false); });
  }

  function startFollowGpsWatch() {
    if (watchId !== null || !navigator.geolocation) return false;
    watchId = navigator.geolocation.watchPosition(function (p) {
      var lat = p.coords.latitude, lon = p.coords.longitude;
      originGps = { lat: lat, lon: lon, label: (originGps && originGps.label) || mt('originGps'), acc: p.coords.accuracy || null };
      if (map && window.L) {
        if (!gpsDotMarker) gpsDotMarker = window.L.marker([lat, lon], { icon: createUserMarkerIcon(currentUserMapHeading()), zIndexOffset: 900 }).addTo(map);
        else gpsDotMarker.setLatLng([lat, lon]);
        map.panTo([lat, lon], { animate: true });
      }
      updateRouteCompassArrow();
      if (window.WCVoiceNav && WCVoiceNav.isActive()) {
        var loc = (opts.getLangMeta() && opts.getLangMeta().locale) || 'vi-VN';
        WCVoiceNav.onPosition({ lat: lat, lon: lon }, loc);
      }
    }, function (e) {
      try { navigator.geolocation.clearWatch(watchId); } catch (er) {}
      watchId = null;
      if (viewMode === 'route') renderRoutePanel();
      if (opts && opts.toast) opts.toast(opts.trCore(e && e.code === 1 ? 'denied' : 'locationError'));
    }, { enableHighAccuracy: true, maximumAge: 4000, timeout: 15000 });
    return true;
  }

  function toggleFollowGps(btn) {
    if (watchId !== null) {
      try { navigator.geolocation.clearWatch(watchId); } catch (e) {}
      watchId = null;
      if (gpsDotMarker && map) { try { map.removeLayer(gpsDotMarker); } catch (e) {} gpsDotMarker = null; }
      if (btn) { btn.classList.remove('on'); btn.textContent = '🎯 ' + mt('followGps'); }
      if (viewMode === 'route') renderRoutePanel();
      return;
    }
    if (!navigator.geolocation) { if (opts && opts.toast) opts.toast(opts.trCore('noGeo')); return; }
    if (btn) { btn.classList.add('on'); btn.textContent = '● ' + mt('followingGps'); }
    startFollowGpsWatch();
    if (viewMode === 'route') renderRoutePanel();
  }

  function clearLayers() {
    markerRefs = [];
    originMarkerRef = null;
    if (markersLayer) markersLayer.clearLayers();
    if (routeLayer) routeLayer.clearLayers();
    if (corridorMarkersLayer) corridorMarkersLayer.clearLayers();
  }

  function renderClusterMarkers(origin, items, activeIdx) {
    if (!map || !window.L) return;
    var L = window.L;
    clearLayers();
    originMarkerRef = L.marker([origin.lat, origin.lon], { icon: createUserMarkerIcon(currentUserMapHeading()), zIndexOffset: 800 })
      .addTo(markersLayer).bindPopup(origin.label || mt('originGps'));

    var zoom = map.getZoom();
    var groups = (pv() && pv().clusterPoints) ? pv().clusterPoints(items, zoom) : items.map(function (it, idx) {
      return { type: 'point', lat: it.lat, lon: it.lon, item: it, idx: idx };
    });

    markerRefs = new Array(items.length);
    groups.forEach(function (g) {
      if (g.type === 'cluster') {
        var cmk = L.marker([g.lat, g.lon], {
          icon: L.divIcon({ className: '', html: '<div class="wc-cluster">' + g.count + '</div>', iconSize: [36, 36], iconAnchor: [18, 18] }),
          zIndexOffset: 500
        }).addTo(markersLayer);
        cmk.on('click', function () {
          var pts = g.members.map(function (m) { return [m.item.lat, m.item.lon]; });
          map.fitBounds(pts, { padding: [48, 48], maxZoom: 17 });
        });
        return;
      }
      var it = g.item, idx = g.idx;
      var mk = L.marker([it.lat, it.lon], {
        icon: L.divIcon({ className: '', html: '<div class="wc-pin' + (idx === activeIdx ? ' active' : '') + '">' + (idx + 1) + '</div>', iconSize: [30, 30], iconAnchor: [15, 15] }),
        zIndexOffset: idx === activeIdx ? 700 : 100 - idx
      }).addTo(markersLayer);
      var pop = document.createElement('div');
      var title = document.createElement('strong'); title.textContent = it.name; pop.appendChild(title);
      var info = document.createElement('div'); info.textContent = fmtDist(it.dist) + ' · ~' + fmtDur((it.dist / 75) * 60); pop.appendChild(info);
      var pBtn = document.createElement('button'); pBtn.type = 'button'; pBtn.className = 'pop-btn'; pBtn.textContent = '🧭 ' + mt('directionsBtn');
      pBtn.addEventListener('click', function () { startRoute(origin, it); });
      pop.appendChild(pBtn); mk.bindPopup(pop);
      mk.on('click', function () { highlightResult(idx, false); });
      markerRefs[idx] = mk;
    });
  }

  function plotResults(origin, items, activeIdx) {
    if (!map || !window.L) return;
    suppressMoveCheck = true;
    var bounds = [[origin.lat, origin.lon]];
    items.forEach(function (it) { bounds.push([it.lat, it.lon]); });
    if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    else map.setView([origin.lat, origin.lon], 15);
    renderClusterMarkers(origin, items, activeIdx);
    lastSearchCenter = { lat: origin.lat, lon: origin.lon };
    if (el.searchAreaBtn) el.searchAreaBtn.hidden = true;
    setTimeout(function () { suppressMoveCheck = false; }, 350);
    refreshMapSize();
  }

  function highlightResult(idx, panTo) {
    selectedIdx = idx;
    var cards = el.body.querySelectorAll('.res-card');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('active', i === idx);
    markerRefs.forEach(function (mk, i) { if (!mk) return; var n = mk.getElement(); var pin = n && n.querySelector('.wc-pin'); if (pin) pin.classList.toggle('active', i === idx); });
    if (panTo && currentResults[idx] && map) {
      map.setView([currentResults[idx].lat, currentResults[idx].lon], Math.max(map.getZoom(), 16), { animate: true });
      setTimeout(function () { if (markerRefs[idx]) markerRefs[idx].openPopup(); }, 220);
    }
    if (!panTo && cards[idx]) cards[idx].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderOfflineState() {
    viewMode = 'offline';
    if (el.searchAreaBtn) el.searchAreaBtn.hidden = true;
    setMapOverlay(mt('offlineMapMsg'), false);
    el.body.textContent = '';
    var box = document.createElement('div'); box.className = 'sheet-empty';
    var p = document.createElement('p'); p.textContent = mt('offlineMapMsg');
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-solid'; btn.textContent = mt('askStaffShort');
    btn.addEventListener('click', function () { closeSheet(); if (opts.onGoPhrases) opts.onGoPhrases(); });
    box.appendChild(p); box.appendChild(btn); el.body.appendChild(box);
  }

  function renderNeedOriginPrompt() {
    viewMode = 'need-origin';
    if (el.searchAreaBtn) el.searchAreaBtn.hidden = true;
    setMapOverlay(mt('gpsRequiredTitle'), false);
    el.sheetSub.textContent = mt('gpsRequiredTitle');
    el.body.textContent = '';
    var box = document.createElement('div'); box.className = 'sheet-prompt';
    var h3 = document.createElement('h3'); h3.textContent = mt('gpsRequiredTitle');
    var p = document.createElement('p'); p.textContent = mt('gpsRequiredHint');
    var row = document.createElement('form'); row.className = 'sheet-addr-row';
    var inputWrap = document.createElement('div'); inputWrap.className = 'addr-input-box';
    var input = document.createElement('input'); input.type = 'search'; input.placeholder = mt('addrPlaceholder'); input.setAttribute('aria-label', mt('addrPlaceholder'));
    var clrBtn = document.createElement('button'); clrBtn.type = 'button'; clrBtn.className = 'addr-clear-btn'; clrBtn.title = mt('clearAddr'); clrBtn.setAttribute('aria-label', mt('clearAddr')); clrBtn.hidden = true;
    clrBtn.appendChild(makeCloseIcon());
    function syncSheetClear() {
      var hasVal = String(input.value || '').length > 0;
      clrBtn.hidden = !hasVal;
      inputWrap.classList.toggle('has-value', hasVal);
    }
    input.addEventListener('input', syncSheetClear);
    clrBtn.addEventListener('click', function () {
      input.value = ''; syncSheetClear(); msgBox.hidden = true; listBox.hidden = true; listBox.textContent = ''; input.focus();
    });
    inputWrap.appendChild(input); inputWrap.appendChild(clrBtn);
    var subBtn = document.createElement('button'); subBtn.type = 'submit'; subBtn.className = 'origin-btn origin-btn-search'; subBtn.textContent = mt('addrSearchBtn');
    row.appendChild(inputWrap); row.appendChild(subBtn);
    var msgBox = document.createElement('p'); msgBox.className = 'addr-msg'; msgBox.hidden = true;
    msgBox.style.background = 'rgba(10,79,156,.1)'; msgBox.style.color = 'var(--fg)';
    var listBox = document.createElement('ul'); listBox.className = 'addr-choices'; listBox.hidden = true;
    row.addEventListener('submit', function (e) { e.preventDefault(); searchAddress(input.value, msgBox, listBox); });
    box.appendChild(h3); box.appendChild(p); box.appendChild(row); box.appendChild(msgBox); box.appendChild(listBox);
    if (window.WCLocate) {
      var altRow = document.createElement('div'); altRow.className = 'nearby-cta-row'; altRow.style.marginTop = '10px';
      var pBtn = document.createElement('button'); pBtn.type = 'button'; pBtn.className = 'btn btn-line nearby-map-btn';
      pBtn.textContent = nt('pinPickBtn'); pBtn.addEventListener('click', openPinPicker);
      altRow.appendChild(pBtn); box.appendChild(altRow);
    }
    if (currentFallbackUrl) box.appendChild(makeGmapsLink(currentFallbackUrl));
    el.body.appendChild(box);
  }

  function renderSharedTargetView() {
    if (!sharedTarget) return;
    viewMode = 'shared';
    if (el.searchAreaBtn) el.searchAreaBtn.hidden = true;
    var t = sharedTarget;
    el.sheetTitle.textContent = '📍 ' + t.name;
    el.sheetSub.textContent = t.lat.toFixed(5) + ', ' + t.lon.toFixed(5);
    el.body.textContent = '';

    var box = document.createElement('div'); box.className = 'sheet-prompt';
    var h3 = document.createElement('h3'); h3.textContent = nt('sharedTitle');
    var p = document.createElement('p'); p.textContent = t.name + ' (' + t.lat.toFixed(5) + ', ' + t.lon.toFixed(5) + ')';
    box.appendChild(h3); box.appendChild(p);
    var sharedNote = window.WCFavorites && WCFavorites.getPlaceNote ? WCFavorites.getPlaceNote(t.lat, t.lon) : null;
    if (sharedNote) {
      var snBadge = document.createElement('p'); snBadge.className = 'place-note-badge';
      snBadge.textContent = WCFavorites.formatNoteBadge(sharedNote);
      box.appendChild(snBadge);
    }

    var acts = document.createElement('div'); acts.className = 'shared-actions';
    var dirBtn = document.createElement('button'); dirBtn.type = 'button'; dirBtn.className = 'btn btn-solid';
    dirBtn.textContent = '🧭 ' + nt('sharedRouteBtn');
    dirBtn.addEventListener('click', function () {
      routeToEnteredAddress({ lat: t.lat, lon: t.lon, label: t.name, sub: '' });
    });
    acts.appendChild(dirBtn);

    var aroundBtn = document.createElement('button'); aroundBtn.type = 'button'; aroundBtn.className = 'btn btn-line';
    aroundBtn.textContent = '🚻 ' + nt('sharedAroundBtn');
    aroundBtn.addEventListener('click', function () {
      setCustomOrigin({ lat: t.lat, lon: t.lon, label: t.name, sub: '' });
      openCategory('wcNearby');
    });
    acts.appendChild(aroundBtn);

    if (window.WCFavorites) {
      var isF = WCFavorites.isFavPlace(t.lat, t.lon);
      var favB = document.createElement('button'); favB.type = 'button'; favB.className = 'btn btn-line';
      favB.textContent = WCFavorites.saveBtnLabel(isF);
      favB.addEventListener('click', function () {
        var now = WCFavorites.toggleFavPlace({ label: t.name, sub: '', lat: t.lat, lon: t.lon });
        favB.textContent = WCFavorites.saveBtnLabel(now);
      });
      acts.appendChild(favB);
      if (WCFavorites.openNoteEditor) {
        var noteB = document.createElement('button'); noteB.type = 'button'; noteB.className = 'btn btn-line';
        noteB.textContent = '📝 ' + opts.trSection('personal', 'noteBtn');
        noteB.addEventListener('click', function () {
          WCFavorites.openNoteEditor({ label: t.name, lat: t.lat, lon: t.lon }, function () { renderSharedTargetView(); });
        });
        acts.appendChild(noteB);
      }
    }

    var gmUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(t.lat + ',' + t.lon) + '&travelmode=walking';
    var gmA = document.createElement('a'); gmA.className = 'btn btn-line'; gmA.target = '_blank'; gmA.rel = 'noopener';
    gmA.href = gmUrl; gmA.textContent = nt('gmapsDirBtn');
    acts.appendChild(gmA);

    box.appendChild(acts);
    el.body.appendChild(box);
  }

  function openSharedTarget(target) {
    if (!target || !isFinite(target.lat) || !isFinite(target.lon)) return;
    stopFollowGps();
    currentCat = null;
    var label = cleanName(target.name || '') || (nt('coordsLabel') + ' (' + target.lat.toFixed(4) + ', ' + target.lon.toFixed(4) + ')');
    sharedTarget = { lat: Number(target.lat), lon: Number(target.lon), name: label };
    openSheet();
    renderSharedTargetView();
    setMapOverlay(mt('routingLoading'), true);
    ensureMap().then(function (L) {
      if (viewMode !== 'shared') return;
      setMapOverlay(null);
      clearLayers();
      map.setView([sharedTarget.lat, sharedTarget.lon], 17);
      L.marker([sharedTarget.lat, sharedTarget.lon], {
        icon: L.divIcon({ className: '', html: '<div class="wc-pin active">★</div>', iconSize: [32, 32], iconAnchor: [16, 16] }),
        zIndexOffset: 900
      }).addTo(markersLayer).bindPopup(sharedTarget.name).openPopup();
      refreshMapSize();
    }).catch(function () { setMapOverlay(mt('mapLibError'), false); });
  }

  function getVisibleResults() {
    var list = allCandidates.slice();
    if (activeFilter !== 'all') {
      list = list.filter(function (it) {
        if (window.WCNearby && WCNearby.matchesWcFilter) return WCNearby.matchesWcFilter(it, activeFilter);
        return activeFilter === '24h' ? it.is24h : (activeFilter === 'wheelchair' ? it.isWheelchair : true);
      });
    }
    if (activeClassFilter !== 'all') list = list.filter(function (it) { return (it.accessClass || 'unknown') === activeClassFilter; });
    if (activeFilter === 'nightSafe') {
      list.sort(function (a, b) {
        var effA = (pv() ? pv().effectiveDist(a) : a.dist) - ((a.nightTier === 'confirmed' || a.is24h) ? 120 : 0);
        var effB = (pv() ? pv().effectiveDist(b) : b.dist) - ((b.nightTier === 'confirmed' || b.is24h) ? 120 : 0);
        return effA - effB;
      });
      return list.slice(0, MAX_RESULTS);
    }
    return (pv() ? pv().sortItemsNearest(list) : list).slice(0, MAX_RESULTS);
  }

  function renderResultsList() {
    viewMode = 'list'; stopFollowGps();
    var origin = getActiveOrigin();
    if (!origin || !currentCat) return;
    el.sheetTitle.textContent = opts.trCore(CATS[currentCat].labelKey);
    el.sheetSub.textContent = (origin.isCustom ? mt('originCustom') + ' ' : '🎯 ') + origin.label;
    el.body.textContent = '';

    if ((currentCat === 'aed' || currentCat === 'evacuationShelter') &&
        window.WCEmergency && typeof window.WCEmergency.buildEmergency119Card === 'function') {
      el.body.appendChild(window.WCEmergency.buildEmergency119Card(origin));
    }

    currentResults = getVisibleResults();
    var isWcCat = window.WCNearby && WCNearby.isWcCategory(currentCat);
    var apiBusy = !!(lastApiState && (lastApiState.rateLimited || lastApiState.overloaded));
    var radii = (CATS[currentCat] && CATS[currentCat].radii) || [1200, 3000, 8000];
    var canExpand = currentRadiusIdx < radii.length - 1;

    if (!allCandidates.length) {
      var empty = document.createElement('div'); empty.className = 'sheet-empty';
      var p = document.createElement('p'); p.textContent = apiBusy ? nt('apiOverloaded') : mt('noPlacesFound');
      var retry = document.createElement('button'); retry.type = 'button'; retry.className = 'btn btn-solid'; retry.textContent = mt('retryBtn');
      retry.addEventListener('click', function () { loadNearby(currentCat, true, null, true); });
      empty.appendChild(p); empty.appendChild(retry); empty.appendChild(makeGmapsLink(currentFallbackUrl));
      el.body.appendChild(empty); return;
    }

    if (isWcCat) {
      var cChips = document.createElement('div'); cChips.className = 'sort-chips';
      var cPub = allCandidates.filter(function (x) { return x.accessClass === 'public'; }).length;
      var cCus = allCandidates.filter(function (x) { return x.accessClass === 'customers'; }).length;
      var cUnk = allCandidates.filter(function (x) { return !x.accessClass || x.accessClass === 'unknown'; }).length;
      [
        { id: 'all', label: nt('classAll') + ' (' + allCandidates.length + ')' },
        { id: 'public', label: '🟢 ' + nt('classPublicShort') + ' (' + cPub + ')' },
        { id: 'customers', label: '🟠 ' + nt('classCustomersShort') + ' (' + cCus + ')' },
        { id: 'unknown', label: '⚪ ' + nt('classUnknownShort') + ' (' + cUnk + ')' }
      ].forEach(function (df) {
        var isOn = activeClassFilter === df.id;
        var b = document.createElement('button'); b.type = 'button';
        b.className = 'sort-chip' + (isOn ? ' active' : '');
        b.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        b.textContent = df.label;
        b.addEventListener('click', function () {
          activeClassFilter = activeClassFilter === df.id && df.id !== 'all' ? 'all' : df.id;
          selectedIdx = -1; renderResultsList();
          if (map && window.L) plotResults(origin, currentResults, -1);
        });
        cChips.appendChild(b);
      });
      el.body.appendChild(cChips);

      var wChips = document.createElement('div'); wChips.className = 'sort-chips wc-attr-filters';
      var classPool = activeClassFilter !== 'all'
        ? allCandidates.filter(function (x) { return (x.accessClass || 'unknown') === activeClassFilter; })
        : allCandidates;
      (WCNearby.WC_FILTERS || []).concat(WCNearby.QUICK_FILTERS || []).forEach(function (wf) {
        var cnt = wf.id === 'all' ? classPool.length : classPool.filter(function (it) { return WCNearby.matchesWcFilter(it, wf.id); }).length;
        var isOn = activeFilter === wf.id;
        var b = document.createElement('button'); b.type = 'button';
        b.className = 'sort-chip' + (isOn ? ' active' : '');
        b.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        b.textContent = (wf.ico ? wf.ico + ' ' : '') + nt(wf.key) + ' (' + cnt + ')';
        b.addEventListener('click', function () {
          activeFilter = activeFilter === wf.id && wf.id !== 'all' ? 'all' : wf.id;
          selectedIdx = -1; renderResultsList();
          if (map && window.L) plotResults(origin, currentResults, -1);
        });
        wChips.appendChild(b);
      });
      el.body.appendChild(wChips);
      if (activeFilter === 'nightSafe') {
        var nightHint = document.createElement('p');
        nightHint.className = 'night-mode-note';
        nightHint.textContent = '🌙 ' + nt('nightModeHint');
        el.body.appendChild(nightHint);
      }
    }

    var metaRow = document.createElement('div'); metaRow.className = 'res-meta';
    var metaLeft = document.createElement('div'); metaLeft.className = 'res-meta-left';
    var sp1 = document.createElement('span'); sp1.textContent = mt('foundCount', { n: currentResults.length }) + ' · ' + mt('radiusLabel', { r: fmtDist(currentRadius) });
    metaLeft.appendChild(sp1);
    var spSort = document.createElement('span'); spSort.className = 'res-sort-note';
    var sortNote = walkSortState === 'walk' ? ('🚶 ' + mt('sortedByWalk'))
      : walkSortState === 'loading' ? mt('sortWalkLoading')
      : mt('sortedByStraight');
    if (apiBusy && (!lastApiState || (!lastApiState.hadLiveOverpass && !lastApiState.hadLiveBackup))) sortNote += ' · ' + nt('apiPartialNote');
    spSort.textContent = sortNote;
    metaLeft.appendChild(spSort);
    metaRow.appendChild(metaLeft);
    if (!origin.isCustom && navigator.geolocation) {
      var refGps = document.createElement('button'); refGps.type = 'button'; refGps.className = 'res-gps-btn';
      refGps.textContent = mt('refreshGpsBtn');
      refGps.addEventListener('click', function () {
        refGps.disabled = true;
        requestGpsOnce(true).then(function () { loadNearby(currentCat, true, null, true); }).catch(function (e) {
          refGps.disabled = false;
          if (opts && opts.toast) opts.toast(opts.trCore(e && e.code === 1 ? 'denied' : 'locationError'));
        });
      });
      metaRow.appendChild(refGps);
    }
    el.body.appendChild(metaRow);

    if (!currentResults.length) {
      var nf = document.createElement('div'); nf.className = 'sheet-empty';
      var np = document.createElement('p'); np.textContent = mt('noFilterMatch');
      var showAll = document.createElement('button'); showAll.type = 'button'; showAll.className = 'btn btn-solid'; showAll.textContent = mt('showAllBtn');
      showAll.addEventListener('click', function () {
        activeFilter = 'all'; activeClassFilter = 'all'; renderResultsList();
        if (map && window.L) plotResults(origin, currentResults, -1);
      });
      nf.appendChild(np); nf.appendChild(showAll); el.body.appendChild(nf);
      return;
    }

    var ul = document.createElement('ul'); ul.className = 'res-list';
    currentResults.forEach(function (it, idx) {
      var li = document.createElement('li'); li.className = 'res-card' + (idx === selectedIdx ? ' active' : '') + (idx === 0 ? ' is-nearest' : '');
      var rank = document.createElement('div'); rank.className = 'res-rank' + (idx === 0 ? ' first' : ''); rank.textContent = String(idx + 1);
      var info = document.createElement('div'); info.className = 'res-info';
      var titleRow = document.createElement('div'); titleRow.className = 'res-title-row';
      var h = document.createElement('p'); h.className = 'res-title'; h.textContent = it.name; titleRow.appendChild(h);
      if (idx === 0) {
        var nearPill = document.createElement('span'); nearPill.className = 'res-nearest-pill'; nearPill.textContent = mt('nearestBadge');
        titleRow.appendChild(nearPill);
      }
      info.appendChild(titleRow);
      if (isWcCat || (it.badges && it.badges.length)) {
        var br = document.createElement('div'); br.className = 'res-badges';
        if (isWcCat && window.WCNearby) {
          var am = WCNearby.accessBadgeMeta(it.accessClass || 'unknown');
          var ap = document.createElement('span'); ap.className = 'acc-pill ' + am.cls; ap.title = am.full; ap.textContent = am.ico + ' ' + am.text;
          br.appendChild(ap);
        }
        var dyBadges = (pv() && pv().buildItemBadges) ? pv().buildItemBadges(it, currentCat) : (it.badges || []);
        dyBadges.forEach(function (b) { var s = document.createElement('span'); s.className = 'res-badge'; s.textContent = b; br.appendChild(s); });
        info.appendChild(br);
      }
      if (window.WCNearby && WCNearby.buildMetaList) {
        info.appendChild(WCNearby.buildMetaList(it, isWcCat, nt, fmtDist, fmtDur, compassDir(it.dirDeg != null ? it.dirDeg : 0)));
      }
      var rNote = window.WCFavorites && WCFavorites.getPlaceNote ? WCFavorites.getPlaceNote(it.lat, it.lon) : null;
      if (rNote) {
        var rnBadge = document.createElement('div');
        rnBadge.className = 'place-note-badge';
        rnBadge.textContent = WCFavorites.formatNoteBadge(rNote);
        info.appendChild(rnBadge);
      }
      if (isWcCat && window.WCReviews && WCReviews.buildSummaryEl) {
        var rCommEl = WCReviews.buildSummaryEl(it);
        if (rCommEl) info.appendChild(rCommEl);
      }
      var dRow = document.createElement('div'); dRow.className = 'res-dist-row';
      var grp = document.createElement('div'); grp.className = 'res-actions';
      if (window.WCFavorites) {
        var rFav = document.createElement('button'); rFav.type = 'button';
        var isRF = WCFavorites.isFavPlace(it.lat, it.lon);
        rFav.className = 'fav-btn' + (isRF ? ' on' : ''); rFav.textContent = isRF ? '★' : '☆';
        rFav.setAttribute('aria-pressed', isRF ? 'true' : 'false');
        rFav.setAttribute('aria-label', WCFavorites.saveBtnLabel(isRF));
        rFav.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var now = WCFavorites.toggleFavPlace({ label: it.name, sub: it.sub || '', lat: it.lat, lon: it.lon });
          rFav.classList.toggle('on', now); rFav.textContent = now ? '★' : '☆';
          rFav.setAttribute('aria-pressed', now ? 'true' : 'false');
          rFav.setAttribute('aria-label', WCFavorites.saveBtnLabel(now));
        });
        grp.appendChild(rFav);
        if (WCFavorites.openNoteEditor) {
          var rNoteBtn = document.createElement('button'); rNoteBtn.type = 'button';
          rNoteBtn.className = 'res-mini-btn' + (rNote ? ' has-note' : '');
          rNoteBtn.textContent = '📝';
          rNoteBtn.title = opts.trSection('personal', 'noteBtn');
          rNoteBtn.setAttribute('aria-label', opts.trSection('personal', 'noteBtn'));
          rNoteBtn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            WCFavorites.openNoteEditor({ label: it.name, lat: it.lat, lon: it.lon }, function () { renderResultsList(); });
          });
          grp.appendChild(rNoteBtn);
        }
      }
      if (isWcCat && window.WCReviews && WCReviews.appendCardButtons) {
        WCReviews.appendCardButtons(grp, { label: it.name, lat: it.lat, lon: it.lon }, function () { renderResultsList(); });
      }
      var shBtn = document.createElement('button'); shBtn.type = 'button'; shBtn.className = 'res-mini-btn';
      shBtn.textContent = '↗'; shBtn.title = nt('sharePlaceBtn'); shBtn.setAttribute('aria-label', nt('sharePlaceBtn'));
      shBtn.addEventListener('click', function (ev) { ev.stopPropagation(); sharePlace(it); });
      grp.appendChild(shBtn);

      var osmLink = document.createElement('a'); osmLink.className = 'res-mini-btn';
      osmLink.target = '_blank'; osmLink.rel = 'noopener noreferrer';
      osmLink.href = pv() ? pv().buildOsmNoteUrl(it) : 'https://www.openstreetmap.org/note/new';
      osmLink.textContent = '✏️'; osmLink.title = nt('osmReportBtn'); osmLink.setAttribute('aria-label', nt('osmReportBtn'));
      osmLink.addEventListener('click', function (ev) { ev.stopPropagation(); });
      grp.appendChild(osmLink);

      var gMode = (currentCat === 'parking' || currentCat === 'gasStation' || currentCat === 'mopedParking')
        ? 'driving'
        : (currentCat === 'bikeParking' ? 'bicycling' : 'walking');
      var gmCard = document.createElement('a');
      gmCard.className = 'res-gmaps-btn';
      gmCard.target = '_blank'; gmCard.rel = 'noopener';
      gmCard.href = window.WCNearby
        ? WCNearby.buildGmapsDirectionsUrl(origin, it, gMode)
        : ('https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(origin.lat + ',' + origin.lon) + '&destination=' + encodeURIComponent(it.lat + ',' + it.lon) + '&travelmode=' + gMode);
      gmCard.textContent = mt('gmapsShort');
      gmCard.addEventListener('click', function (ev) { ev.stopPropagation(); });
      grp.appendChild(gmCard);

      var dirBtn = document.createElement('button'); dirBtn.type = 'button'; dirBtn.className = 'res-dir-btn'; dirBtn.textContent = '🧭 ' + mt('directionsBtn');
      dirBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (currentCat === 'bikeParking') travelMode = 'bike';
        else if (currentCat === 'mopedParking') travelMode = 'moped50';
        else if (currentCat === 'parking' || currentCat === 'gasStation') travelMode = 'drive';
        else travelMode = 'walk';
        startRoute(origin, it);
      });
      grp.appendChild(dirBtn);
      dRow.appendChild(grp); info.appendChild(dRow);
      li.appendChild(rank); li.appendChild(info);
      li.addEventListener('click', function () { highlightResult(idx, true); });
      ul.appendChild(li);
    });
    el.body.appendChild(ul);
    if (isWcCat && currentResults.length && window.WCReviews && WCReviews.loadSummariesForPlaces) {
      WCReviews.loadSummariesForPlaces(currentResults, function () { renderResultsList(); });
    }
    if (canExpand) {
      var expBtn = document.createElement('button'); expBtn.type = 'button'; expBtn.className = 'btn btn-line res-expand-btn';
      expBtn.textContent = mt('expandRadiusBtn') + ' (' + fmtDist(radii[currentRadiusIdx + 1]) + ')';
      expBtn.addEventListener('click', function () { loadNearby(currentCat, true, currentRadiusIdx + 1); });
      el.body.appendChild(expBtn);
    }
    el.body.appendChild(makeGmapsLink(currentFallbackUrl));
  }

  function stepArrow(type, modifier) {
    if (type === 'arrive') return '🏁'; if (type === 'depart') return '▶';
    if (type === 'roundabout' || type === 'rotary' || type === 'roundabout turn') return '↻';
    if (modifier === 'uturn') return '↺';
    if (modifier === 'sharp right') return '⤷'; if (modifier === 'right') return '↱'; if (modifier === 'slight right') return '↗';
    if (modifier === 'sharp left') return '⤶'; if (modifier === 'left') return '↰'; if (modifier === 'slight left') return '↖';
    return '↑';
  }
  function stepText(step, includeStreet) {
    var m = step.maneuver || {}, type = m.type || '', mod = m.modifier || '', base;
    if (type === 'arrive') base = mt('stepArrive');
    else if (type === 'depart') base = mt('stepDepart');
    else if (type === 'roundabout' || type === 'rotary' || type === 'roundabout turn') base = mt('stepRoundabout');
    else if (mod === 'uturn') base = mt('stepUturn');
    else if (mod === 'sharp right') base = mt('stepSharpRight'); else if (mod === 'right') base = mt('stepTurnRight'); else if (mod === 'slight right') base = mt('stepSlightRight');
    else if (mod === 'sharp left') base = mt('stepSharpLeft'); else if (mod === 'left') base = mt('stepTurnLeft'); else if (mod === 'slight left') base = mt('stepSlightLeft');
    else base = mt('stepContinue');
    if (includeStreet === false) return base;
    var nm = cleanName(step.name || '');
    return nm && type !== 'arrive' ? (base + ' ' + mt('stepOnStreet', { s: nm })) : base;
  }

  function drawRouteOnMap(origin, dest, coordsLatLng, dashed) {
    if (!map || !window.L) return;
    var L = window.L;
    clearLayers();
    if (!dashed) L.polyline(coordsLatLng, { color: '#ffffff', weight: 10, opacity: 0.92, lineJoin: 'round', lineCap: 'round' }).addTo(routeLayer);
    var line = L.polyline(coordsLatLng, { color: dashed ? '#c4161c' : '#0a4f9c', weight: dashed ? 4 : 6, opacity: 0.96, dashArray: dashed ? '8 8' : null, lineJoin: 'round', lineCap: 'round' }).addTo(routeLayer);
    originMarkerRef = L.marker([origin.lat, origin.lon], { icon: createUserMarkerIcon(currentUserMapHeading()), zIndexOffset: 800 }).addTo(markersLayer).bindPopup(origin.label || mt('originGps'));
    L.marker([dest.lat, dest.lon], { icon: L.divIcon({ className: '', html: '<div class="wc-pin active">★</div>', iconSize: [30, 30], iconAnchor: [15, 15] }), zIndexOffset: 850 }).addTo(markersLayer).bindPopup(dest.name);
    map.fitBounds(line.getBounds(), { padding: [42, 42], maxZoom: 17 });
    refreshMapSize();
  }

  function gmapsTravelMode(mode) {
    if (mode === 'bike') return 'bicycling';
    return (mode === 'drive' || mode === 'moped50') ? 'driving' : 'walking';
  }

  function straightSpeedMpm(mode) {
    if (mode === 'drive') return 500;
    if (mode === 'moped50') return 400;
    if (mode === 'bike') return 230;
    return 75;
  }

  function routeVoiceLocale() {
    return (opts && opts.getLangMeta && opts.getLangMeta() && opts.getLangMeta().locale) || 'vi-VN';
  }

  function voiceIncludeStreet() {
    return !(window.WCVoiceNav && WCVoiceNav.shouldReadStreetNames && !WCVoiceNav.shouldReadStreetNames());
  }

  function formatVoiceEvent(ev) {
    if (!ev || !ev.event) return '';
    if (ev.event === 'arrive') return mt('voiceArrive');
    if (ev.event === 'offroute') return mt('voiceOffRoute');
    var act = ev.step ? stepText(ev.step, voiceIncludeStreet()) : '';
    if (ev.event === 'now') return mt('voiceTurnNow', { act: act });
    if (ev.event === 'prep') return mt('voiceTurnPrep', { dist: fmtDist(ev.distToTurn || 0), act: act });
    return '';
  }

  function buildVoiceIntro(origin, dest) {
    var modeLbl = mt(travelMode === 'bike' ? 'modeBike' : (travelMode === 'moped50' ? 'modeMoped50' : (travelMode === 'drive' ? 'modeDrive' : 'modeWalk'))).replace(/^[^\p{L}\p{N}]+/u, '');
    if (lastRouteData && !lastRouteStraight) {
      var steps = window.WCVoiceNav ? WCVoiceNav.getNavigableSteps(lastRouteData) : [];
      var intro = mt('voiceStart', { mode: modeLbl, dist: fmtDist(lastRouteData.distance), dur: fmtDur(lastRouteData.duration) });
      if (steps.length) {
        var st0 = steps[0];
        var stTxt = stepText(st0, voiceIncludeStreet());
        var nextLine = st0.distance > 15
          ? mt('voiceTurnPrep', { dist: fmtDist(st0.distance), act: stTxt })
          : stTxt;
        intro += ' ' + nextLine;
      }
      return intro;
    }
    if (origin && dest) {
      var sm = haversine(origin.lat, origin.lon, dest.lat, dest.lon);
      return mt('straightLineNote', { dir: compassDir(bearingDeg(origin.lat, origin.lon, dest.lat, dest.lon)) }) + ' ' + fmtDist(sm);
    }
    return '';
  }

  function highlightActiveStep(idx) {
    var list = el.body ? el.body.querySelector('.steps-list') : null;
    if (!list) return;
    var items = list.children;
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle('is-current-step', i === idx);
    }
  }

  function toggleVoiceNav(origin, dest) {
    if (!window.WCVoiceNav || !WCVoiceNav.canSpeak()) {
      if (opts && opts.toast) opts.toast(mt('voiceUnsupported'));
      return;
    }
    if (WCVoiceNav.isActive()) {
      WCVoiceNav.stop();
      renderRoutePanel();
      return;
    }
    var loc = routeVoiceLocale();
    WCVoiceNav.start({
      route: lastRouteData,
      mode: travelMode,
      locale: loc,
      introText: buildVoiceIntro(origin, dest),
      formatSpeech: formatVoiceEvent,
      onProgress: function (ev) { if (ev && typeof ev.stepIdx === 'number') highlightActiveStep(ev.stepIdx); },
      onOffRoute: function (gps) {
        if (currentRouteDest) {
          startRoute({ lat: gps.lat, lon: gps.lon, label: (originGps && originGps.label) || mt('originGps') }, currentRouteDest, { preserveSavedMain: !!savedMainRoute });
        }
      }
    });
    if (watchId === null && navigator.geolocation) startFollowGpsWatch();
    if (opts && opts.toast) opts.toast(mt('voiceHeadphoneHint'), 'ok');
    renderRoutePanel();
  }

  function getVisibleCorridorWcs() {
    if (!routeCorridorNightOnly) return routeCorridorAll;
    return routeCorridorAll.filter(function (it) {
      return !!(it.isNightSafe || it.is24h || it.nightTier || it.isKonbini || it.isRoadside);
    });
  }

  function startCorridorDetour(stopItem) {
    if (!stopItem || !currentRouteOrigin || !currentRouteDest) return;
    if (!savedMainRoute) {
      savedMainRoute = { origin: currentRouteOrigin, dest: currentRouteDest, mode: travelMode };
    }
    var curOrg = (watchId !== null && originGps)
      ? { lat: originGps.lat, lon: originGps.lon, label: originGps.label || mt('originGps') }
      : currentRouteOrigin;
    startRoute(curOrg, stopItem, { preserveSavedMain: true });
  }

  function renderCorridorMarkers() {
    if (!map || !window.L || !corridorMarkersLayer) return;
    corridorMarkersLayer.clearLayers();
    if (viewMode !== 'route' || !currentRouteOrigin) return;
    var L = window.L;
    var stops = getVisibleCorridorWcs();
    stops.forEach(function (st) {
      var mk = L.marker([st.lat, st.lon], {
        icon: L.divIcon({ className: '', html: '<div class="wc-pin wc-pin-corridor">🚻</div>', iconSize: [26, 26], iconAnchor: [13, 13] }),
        zIndexOffset: 620
      }).addTo(corridorMarkersLayer);
      var pop = document.createElement('div');
      var title = document.createElement('strong'); title.textContent = st.name; pop.appendChild(title);
      var info = document.createElement('div');
      info.textContent = nt('routeWcStopMeta', { along: fmtDist(st.alongM || 0), detour: fmtDist(st.detourM || 0) });
      pop.appendChild(info);
      var detBtn = document.createElement('button'); detBtn.type = 'button'; detBtn.className = 'pop-btn';
      detBtn.textContent = '🧭 ' + nt('routeWcDetourBtn');
      detBtn.addEventListener('click', function () { startCorridorDetour(st); });
      pop.appendChild(detBtn);
      mk.bindPopup(pop);
    });
  }

  function loadRouteCorridorWcs(rid, coords) {
    routeCorridorAll = [];
    if (!opts || !opts.findLocalToiletsForBounds || !pv() || !pv().findToiletsAlongRoute || !Array.isArray(coords) || coords.length < 2) {
      routeCorridorLoading = false;
      return;
    }
    var minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (var i = 0; i < coords.length; i++) {
      var lo = coords[i][0], la = coords[i][1];
      if (!isFinite(lo) || !isFinite(la)) continue;
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
    }
    if (!isFinite(minLat)) { routeCorridorLoading = false; return; }
    routeCorridorLoading = true;
    var maxDetourM = (travelMode === 'moped50' || travelMode === 'drive') ? 300 : 200;
    var memWcs = (currentCat && window.WCNearby && WCNearby.isWcCategory(currentCat) && allCandidates.length) ? allCandidates : [];
    opts.findLocalToiletsForBounds(minLat, minLon, maxLat, maxLon).then(function (rows) {
      if (rid !== routeReqId || viewMode !== 'route') return;
      var pool = (rows || []).concat(memWcs);
      routeCorridorAll = pv().findToiletsAlongRoute(coords, pool, maxDetourM, { excludeDestRadiusM: 40, limit: 12 });
      routeCorridorLoading = false;
      renderCorridorMarkers();
      renderRoutePanel();
    }).catch(function () {
      if (rid !== routeReqId) return;
      routeCorridorAll = memWcs.length ? pv().findToiletsAlongRoute(coords, memWcs, maxDetourM, { excludeDestRadiusM: 40, limit: 12 }) : [];
      routeCorridorLoading = false;
      renderCorridorMarkers();
      if (viewMode === 'route') renderRoutePanel();
    });
  }

  function loadDestParking(dest, mode) {
    if (!dest || !pv()) return;
    var catKey = mode === 'bike' ? 'bikeParking' : 'mopedParking';
    var prid = ++routeParkReqId;
    routeParkLoading = true;
    routeParkError = false;
    routeParkMode = mode;
    routeParkItems = null;
    renderRoutePanel();
    pv().findNearby(catKey, dest.lat, dest.lon, 0).then(function (res) {
      if (prid !== routeParkReqId || viewMode !== 'route') return;
      var raw = (res && res.items) || [];
      var near = raw.filter(function (it) { return it.dist <= 600; });
      routeParkItems = (near.length ? near : raw.filter(function (it) { return it.dist <= 1500; })).slice(0, 4);
      routeParkLoading = false;
      renderRoutePanel();
    }).catch(function () {
      if (prid !== routeParkReqId) return;
      routeParkItems = [];
      routeParkError = true;
      routeParkLoading = false;
      if (viewMode === 'route') renderRoutePanel();
    });
  }

  function renderRoutePanel() {
    viewMode = 'route';
    if (el.searchAreaBtn) el.searchAreaBtn.hidden = true;
    var origin = currentRouteOrigin, dest = currentRouteDest;
    if (!origin || !dest) return;
    el.sheetTitle.textContent = dest.name;
    el.sheetSub.textContent = (origin.label || mt('originGps')) + ' → ' + dest.name;
    el.body.textContent = '';

    var top = document.createElement('div'); top.className = 'route-top';
    if (savedMainRoute) {
      var retBtn = document.createElement('button'); retBtn.type = 'button'; retBtn.className = 'route-back corridor-return-btn';
      retBtn.textContent = '↩ ' + nt('routeWcReturnBtn', { dest: savedMainRoute.dest.name });
      retBtn.addEventListener('click', function () {
        var main = savedMainRoute;
        savedMainRoute = null;
        travelMode = main.mode || travelMode;
        var curOrg = (watchId !== null && originGps)
          ? { lat: originGps.lat, lon: originGps.lon, label: originGps.label || mt('originGps') }
          : main.origin;
        startRoute(curOrg, main.dest);
      });
      top.appendChild(retBtn);
    } else if (currentCat && currentResults.length) {
      var back = document.createElement('button'); back.type = 'button'; back.className = 'route-back'; back.textContent = mt('backToList');
      back.addEventListener('click', function () {
        savedMainRoute = null;
        stopFollowGps(); renderResultsList();
        ensureMap().then(function () { plotResults(getActiveOrigin() || origin, currentResults, selectedIdx); }).catch(function () {});
      });
      top.appendChild(back);
    }
    if (top.children.length) el.body.appendChild(top);

    var card = document.createElement('div'); card.className = 'route-dest';
    var h3 = document.createElement('h3'); h3.textContent = dest.name; card.appendChild(h3);
    if (dest.sub) { var sub = document.createElement('p'); sub.textContent = dest.sub; card.appendChild(sub); }
    var dNote = window.WCFavorites && WCFavorites.getPlaceNote ? WCFavorites.getPlaceNote(dest.lat, dest.lon) : null;
    if (dNote) {
      var dnBadge = document.createElement('p'); dnBadge.className = 'place-note-badge';
      dnBadge.textContent = WCFavorites.formatNoteBadge(dNote);
      card.appendChild(dnBadge);
    }
    var tabs = document.createElement('div'); tabs.className = 'mode-tabs mode-tabs-4';
    [['walk', 'modeWalk'], ['bike', 'modeBike'], ['moped50', 'modeMoped50'], ['drive', 'modeDrive']].forEach(function (pair) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'mode-tab' + (travelMode === pair[0] ? ' active' : '');
      b.textContent = mt(pair[1]);
      b.addEventListener('click', function () {
        if (travelMode !== pair[0]) {
          travelMode = pair[0];
          startRoute(origin, dest, { preserveSavedMain: !!savedMainRoute });
        }
      });
      tabs.appendChild(b);
    });
    card.appendChild(tabs); el.body.appendChild(card);

    if (travelMode === 'moped50') {
      var mNote = document.createElement('p'); mNote.className = 'route-note route-moped-note';
      mNote.textContent = mt('moped50Note') + (lastRouteData && lastRouteData.meta && lastRouteData.meta.fallbackCar ? (' ' + mt('moped50FallbackNote')) : '');
      el.body.appendChild(mNote);
    }

    var summary = document.createElement('div'); summary.className = 'route-summary';
    var stats = document.createElement('div'); stats.className = 'route-stats';
    var eta = document.createElement('span'); eta.className = 'route-eta';
    var dist = document.createElement('span'); dist.className = 'route-dist';
    if (lastRouteData && !lastRouteStraight) { eta.textContent = fmtDur(lastRouteData.duration); dist.textContent = '· ' + fmtDist(lastRouteData.distance); }
    else if (lastRouteStraight) {
      var sm = haversine(origin.lat, origin.lon, dest.lat, dest.lon);
      eta.textContent = '~' + fmtDur((sm / straightSpeedMpm(travelMode)) * 60); dist.textContent = '· ' + fmtDist(sm);
    } else eta.textContent = mt('routingLoading');
    stats.appendChild(eta); stats.appendChild(dist); summary.appendChild(stats);

    var ctrlRow = document.createElement('div'); ctrlRow.className = 'route-ctrl-row';
    if (window.WCVoiceNav && WCVoiceNav.canSpeak()) {
      var vOn = WCVoiceNav.isActive();
      var vBtn = document.createElement('button'); vBtn.type = 'button'; vBtn.className = 'follow-btn voice-btn' + (vOn ? ' on' : '');
      vBtn.setAttribute('aria-pressed', vOn ? 'true' : 'false');
      vBtn.textContent = vOn ? ('🔊 ' + mt('voiceNavOn')) : ('🎧 ' + mt('voiceNavBtn'));
      vBtn.addEventListener('click', function () { toggleVoiceNav(origin, dest); });
      ctrlRow.appendChild(vBtn);
      if (vOn) {
        var readBtn = document.createElement('button'); readBtn.type = 'button'; readBtn.className = 'follow-btn';
        readBtn.textContent = '▶ ' + mt('voiceReadStep');
        readBtn.addEventListener('click', function () {
          var steps = lastRouteData ? WCVoiceNav.getNavigableSteps(lastRouteData) : [];
          var idx = WCVoiceNav.getActiveStepIdx();
          var st = steps[idx] || steps[0];
          var incSt = voiceIncludeStreet();
          var txt = st ? (st.distance > 15 ? mt('voiceTurnPrep', { dist: fmtDist(st.distance), act: stepText(st, incSt) }) : stepText(st, incSt)) : buildVoiceIntro(origin, dest);
          WCVoiceNav.announce(txt, routeVoiceLocale(), 'prep');
        });
        ctrlRow.appendChild(readBtn);
      }
    }
    if (navigator.geolocation) {
      var fol = document.createElement('button'); fol.type = 'button'; fol.className = 'follow-btn' + (watchId !== null ? ' on' : '');
      fol.textContent = watchId !== null ? '● ' + mt('followingGps') : '🎯 ' + mt('followGps');
      fol.addEventListener('click', function () { toggleFollowGps(fol); });
      ctrlRow.appendChild(fol);
      if (watchId !== null && originGps) {
        var reroute = document.createElement('button'); reroute.type = 'button'; reroute.className = 'follow-btn';
        reroute.textContent = '↻ ' + nt('rerouteBtn');
        reroute.addEventListener('click', function () { startRoute({ lat: originGps.lat, lon: originGps.lon, label: originGps.label || mt('originGps') }, dest, { preserveSavedMain: !!savedMainRoute }); });
        ctrlRow.appendChild(reroute);
      }
    }
    if (window.WCLocate && WCLocate.startCompass && typeof window.DeviceOrientationEvent !== 'undefined') {
      var cmpBtn = document.createElement('button'); cmpBtn.type = 'button'; cmpBtn.className = 'follow-btn compass-btn' + (compassActive ? ' on' : '');
      var cmpArrow = document.createElement('span'); cmpArrow.className = 'compass-arrow'; cmpArrow.textContent = '↑';
      var cmpTxt = document.createElement('span'); cmpTxt.textContent = nt(compassActive ? 'compassOn' : 'compassBtn');
      cmpBtn.appendChild(cmpArrow); cmpBtn.appendChild(cmpTxt);
      routeCompassArrow = cmpArrow;
      routeCompassBtn = cmpBtn;
      updateRouteCompassArrow();
      cmpBtn.addEventListener('click', function () {
        if (compassActive) {
          WCLocate.stopCompass(); compassActive = false; routeCompassHeading = null; routeCompassWasAligned = false;
          cmpBtn.classList.remove('on'); cmpBtn.classList.remove('is-aligned'); cmpTxt.textContent = nt('compassBtn'); cmpArrow.style.transform = '';
          return;
        }
        if (WCLocate.unlockAlignAudio) WCLocate.unlockAlignAudio();
        var warnedNoMag = false;
        WCLocate.startCompass(function (heading, info) {
          if (info && !info.absolute) {
            if (!warnedNoMag) {
              warnedNoMag = true;
              if (opts && opts.toast) opts.toast(nt('compassNoMag'));
            }
            return;
          }
          routeCompassHeading = heading;
          updateRouteCompassArrow();
        }).then(function () {
          compassActive = true; cmpBtn.classList.add('on');
          cmpTxt.textContent = nt('compassOn');
          updateRouteCompassArrow();
        }).catch(function () {
          if (opts && opts.toast) opts.toast(nt('compassNoSensor'));
        });
      });
      ctrlRow.appendChild(cmpBtn);
    }
    var styleBtn = document.createElement('button');
    styleBtn.type = 'button';
    styleBtn.className = 'follow-btn';
    styleBtn.textContent = '🎨 ' + mkt('btn');
    styleBtn.addEventListener('click', openMarkerCustomizer);
    ctrlRow.appendChild(styleBtn);
    summary.appendChild(ctrlRow);
    el.body.appendChild(summary);

    if (window.WCVoiceNav && WCVoiceNav.canSpeak() && WCVoiceNav.getSettings) {
      var vs = WCVoiceNav.getSettings();
      var vFold = document.createElement('details');
      vFold.className = 'voice-settings-fold';
      if (travelMode === 'moped50' || WCVoiceNav.isActive()) vFold.open = true;
      var vSum = document.createElement('summary');
      vSum.textContent = '🔔 ' + mt('voiceSettingsTitle');
      vFold.appendChild(vSum);
      var vBody = document.createElement('div');
      vBody.className = 'voice-settings-body';

      var rRow = document.createElement('div'); rRow.className = 'vs-row';
      var rLbl = document.createElement('span'); rLbl.className = 'vs-lbl'; rLbl.textContent = mt('voiceRate');
      rRow.appendChild(rLbl);
      var rChips = document.createElement('div'); rChips.className = 'vs-chips';
      [0.85, 1.0, 1.15, 1.3].forEach(function (rateVal) {
        var rb = document.createElement('button'); rb.type = 'button';
        var isCur = Math.abs(vs.rate - rateVal) < 0.05;
        rb.className = 'sort-chip' + (isCur ? ' active' : '');
        rb.setAttribute('aria-pressed', isCur ? 'true' : 'false');
        rb.textContent = (rateVal === 1.0 ? '1.0' : String(rateVal)) + '×';
        rb.addEventListener('click', function () {
          WCVoiceNav.setSettings({ rate: rateVal });
          renderRoutePanel();
        });
        rChips.appendChild(rb);
      });
      rRow.appendChild(rChips);
      vBody.appendChild(rRow);

      var volRow = document.createElement('div'); volRow.className = 'vs-row';
      var volLbl = document.createElement('span'); volLbl.className = 'vs-lbl';
      volLbl.textContent = mt('voiceVolume') + ' (' + Math.round(vs.volume * 100) + '%)';
      var volIn = document.createElement('input');
      volIn.type = 'range'; volIn.min = '0.3'; volIn.max = '1'; volIn.step = '0.1';
      volIn.value = String(vs.volume);
      volIn.className = 'vs-range';
      volIn.setAttribute('aria-label', mt('voiceVolume'));
      volIn.addEventListener('input', function () {
        var nv = Number(volIn.value);
        WCVoiceNav.setSettings({ volume: nv });
        volLbl.textContent = mt('voiceVolume') + ' (' + Math.round(nv * 100) + '%)';
      });
      volRow.appendChild(volLbl); volRow.appendChild(volIn);
      vBody.appendChild(volRow);

      var tRow = document.createElement('div'); tRow.className = 'vs-toggles';
      var chBtn = document.createElement('button'); chBtn.type = 'button';
      chBtn.className = 'sort-chip' + (vs.chime ? ' active' : '');
      chBtn.setAttribute('aria-pressed', vs.chime ? 'true' : 'false');
      chBtn.textContent = (vs.chime ? '🔔 ' : '🔕 ') + mt('voiceChime');
      chBtn.addEventListener('click', function () {
        var next = !WCVoiceNav.getSettings().chime;
        WCVoiceNav.setSettings({ chime: next });
        if (next) { WCVoiceNav.resumeAudio(); WCVoiceNav.playChime('prep'); }
        renderRoutePanel();
      });
      var snBtn = document.createElement('button'); snBtn.type = 'button';
      snBtn.className = 'sort-chip' + (vs.streetNames ? ' active' : '');
      snBtn.setAttribute('aria-pressed', vs.streetNames ? 'true' : 'false');
      snBtn.textContent = '🛣️ ' + mt('voiceStreetNames');
      snBtn.addEventListener('click', function () {
        WCVoiceNav.setSettings({ streetNames: !WCVoiceNav.getSettings().streetNames });
        renderRoutePanel();
      });
      var tstBtn = document.createElement('button'); tstBtn.type = 'button';
      tstBtn.className = 'sort-chip vs-test-btn';
      tstBtn.textContent = '▶ ' + mt('voiceTestBtn');
      tstBtn.addEventListener('click', function () {
        WCVoiceNav.resumeAudio();
        WCVoiceNav.announce(mt('voiceTestSample'), routeVoiceLocale(), 'now');
      });
      tRow.appendChild(chBtn); tRow.appendChild(snBtn); tRow.appendChild(tstBtn);
      vBody.appendChild(tRow);

      vFold.appendChild(vBody);
      el.body.appendChild(vFold);
    }

    // Along-route WC corridor fold (offline OSM multi-tile geometric projection)
    if (opts && opts.findLocalToiletsForBounds && pv() && pv().findToiletsAlongRoute) {
      var visibleStops = getVisibleCorridorWcs();
      var cFold = document.createElement('details');
      cFold.className = 'route-corridor-fold';
      var shouldOpen = routeCorridorOpen !== null
        ? routeCorridorOpen
        : (!savedMainRoute && currentCat === null && (visibleStops.length > 0 || routeCorridorNightOnly));
      if (shouldOpen) cFold.open = true;
      cFold.addEventListener('toggle', function () { routeCorridorOpen = cFold.open; });

      var cSum = document.createElement('summary');
      cSum.textContent = routeCorridorLoading
        ? ('🚻 ' + nt('routeWcLoading'))
        : ('🚻 ' + nt('routeWcTitle', { n: visibleStops.length }));
      cFold.appendChild(cSum);

      var cBody = document.createElement('div');
      cBody.className = 'corridor-body';

      var cHead = document.createElement('div');
      cHead.className = 'corridor-head-row';
      var nightToggle = document.createElement('button');
      nightToggle.type = 'button';
      nightToggle.className = 'sort-chip' + (routeCorridorNightOnly ? ' active' : '');
      nightToggle.setAttribute('aria-pressed', routeCorridorNightOnly ? 'true' : 'false');
      nightToggle.textContent = '🌙 ' + nt('routeWcNightOnly');
      nightToggle.addEventListener('click', function () {
        routeCorridorNightOnly = !routeCorridorNightOnly;
        routeCorridorOpen = true;
        renderCorridorMarkers();
        renderRoutePanel();
      });
      cHead.appendChild(nightToggle);
      var radHint = document.createElement('span');
      radHint.className = 'corridor-rad-hint';
      radHint.textContent = '≤ ' + ((travelMode === 'moped50' || travelMode === 'drive') ? '300 m' : '200 m');
      cHead.appendChild(radHint);
      cBody.appendChild(cHead);

      if (routeCorridorNightOnly) {
        var cNightNote = document.createElement('p');
        cNightNote.className = 'night-mode-note';
        cNightNote.textContent = '🌙 ' + nt('nightModeHint');
        cBody.appendChild(cNightNote);
      }

      if (routeCorridorLoading) {
        var cLoad = document.createElement('p');
        cLoad.className = 'corridor-empty';
        cLoad.textContent = nt('routeWcLoading');
        cBody.appendChild(cLoad);
      } else if (!visibleStops.length) {
        var cEmp = document.createElement('p');
        cEmp.className = 'corridor-empty';
        cEmp.textContent = nt('routeWcEmpty');
        cBody.appendChild(cEmp);
      } else {
        var cUl = document.createElement('ul');
        cUl.className = 'corridor-list';
        visibleStops.forEach(function (st) {
          var cli = document.createElement('li');
          cli.className = 'corridor-item';
          var cInfo = document.createElement('div');
          cInfo.className = 'corridor-info';
          var cName = document.createElement('strong');
          cName.className = 'corridor-name';
          cName.textContent = st.name;
          cInfo.appendChild(cName);
          var cMeta = document.createElement('span');
          cMeta.className = 'corridor-meta';
          cMeta.textContent = nt('routeWcStopMeta', { along: fmtDist(st.alongM || 0), detour: fmtDist(st.detourM || 0) });
          cInfo.appendChild(cMeta);
          var cDyBadges = (pv() && pv().buildItemBadges) ? pv().buildItemBadges(st, 'wcNearby') : (st.badges || []);
          if (cDyBadges.length) {
            var cBadges = document.createElement('div');
            cBadges.className = 'corridor-badges';
            cDyBadges.slice(0, 4).forEach(function (bd) {
              var sp = document.createElement('span'); sp.className = 'res-badge'; sp.textContent = bd;
              cBadges.appendChild(sp);
            });
            cInfo.appendChild(cBadges);
          }
          cInfo.addEventListener('click', function () {
            if (map) map.setView([st.lat, st.lon], Math.max(map.getZoom(), 16), { animate: true });
          });
          cli.appendChild(cInfo);

          var detBtn = document.createElement('button');
          detBtn.type = 'button';
          detBtn.className = 'res-dir-btn corridor-detour-btn';
          detBtn.textContent = '🧭 ' + nt('routeWcDetourBtn');
          detBtn.addEventListener('click', function () { startCorridorDetour(st); });
          cli.appendChild(detBtn);
          cUl.appendChild(cli);
        });
        cBody.appendChild(cUl);
      }
      cFold.appendChild(cBody);
      el.body.appendChild(cFold);
    }

    // Contextual Bike / 50cc Moped parking near destination
    if (travelMode === 'bike' || travelMode === 'moped50') {
      var pkBox = document.createElement('div');
      pkBox.className = 'route-park-box';
      var pkBtn = document.createElement('button');
      pkBtn.type = 'button';
      pkBtn.className = 'btn btn-line route-park-btn';
      pkBtn.disabled = routeParkLoading;
      pkBtn.textContent = travelMode === 'bike'
        ? ('🚲 ' + nt('routeParkBikeBtn'))
        : ('🛵 ' + nt('routeParkMopedBtn'));
      pkBtn.addEventListener('click', function () { loadDestParking(dest, travelMode); });
      pkBox.appendChild(pkBtn);

      var pkTip = document.createElement('p');
      pkTip.className = 'route-park-tip';
      pkTip.textContent = nt('routeParkTip');
      pkBox.appendChild(pkTip);

      if (routeParkLoading && routeParkMode === travelMode) {
        var pkLd = document.createElement('p');
        pkLd.className = 'corridor-empty';
        pkLd.textContent = nt('routeParkLoading');
        pkBox.appendChild(pkLd);
      } else if (routeParkMode === travelMode && Array.isArray(routeParkItems)) {
        if (!routeParkItems.length) {
          var pkEmp = document.createElement('p');
          pkEmp.className = 'corridor-empty';
          pkEmp.textContent = routeParkError ? nt('apiOverloaded') : nt('routeParkEmpty');
          pkBox.appendChild(pkEmp);
        } else {
          var pkUl = document.createElement('ul');
          pkUl.className = 'route-park-list';
          routeParkItems.forEach(function (pk) {
            var pli = document.createElement('li');
            pli.className = 'route-park-item';
            var pInfo = document.createElement('div');
            pInfo.className = 'corridor-info';
            var pName = document.createElement('strong');
            pName.className = 'corridor-name';
            pName.textContent = pk.name;
            pInfo.appendChild(pName);
            var pMeta = document.createElement('span');
            pMeta.className = 'corridor-meta';
            var pParts = [nt('routeParkDist', { dist: fmtDist(pk.dist || 0) })];
            if (pk.feeStatus === 'free') pParts.push(nt('feeFree'));
            else if (pk.feeStatus === 'paid') pParts.push(nt('feePaid'));
            if (pk.isCovered) pParts.push('☂️ ' + nt('routeParkCovered'));
            pMeta.textContent = pParts.join(' · ');
            pInfo.appendChild(pMeta);
            pli.appendChild(pInfo);

            var pActs = document.createElement('div');
            pActs.className = 'route-park-acts';
            var pGo = document.createElement('button');
            pGo.type = 'button';
            pGo.className = 'res-dir-btn';
            pGo.textContent = '🧭 ' + nt('routeParkGoBtn');
            pGo.addEventListener('click', function () { startCorridorDetour(pk); });
            pActs.appendChild(pGo);
            var pGm = document.createElement('a');
            pGm.className = 'res-gmaps-btn';
            pGm.target = '_blank'; pGm.rel = 'noopener';
            pGm.href = window.WCNearby
              ? WCNearby.buildGmapsDirectionsUrl(origin, pk, travelMode)
              : ('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(pk.lat + ',' + pk.lon) + '&travelmode=' + gmapsTravelMode(travelMode));
            pGm.textContent = mt('gmapsShort');
            pActs.appendChild(pGm);
            pli.appendChild(pActs);
            pkUl.appendChild(pli);
          });
          pkBox.appendChild(pkUl);
        }
      }
      el.body.appendChild(pkBox);
    }

    if (lastRouteStraight) {
      var note = document.createElement('p'); note.className = 'route-note';
      note.textContent = mt('straightLineNote', { dir: compassDir(bearingDeg(origin.lat, origin.lon, dest.lat, dest.lon)) });
      el.body.appendChild(note);
    } else if (lastRouteData && lastRouteData.legs && lastRouteData.legs[0] && Array.isArray(lastRouteData.legs[0].steps)) {
      var ol = document.createElement('ol'); ol.className = 'steps-list';
      var activeIdx = (window.WCVoiceNav && WCVoiceNav.isActive()) ? WCVoiceNav.getActiveStepIdx() : -1;
      var navSteps = window.WCVoiceNav ? WCVoiceNav.getNavigableSteps(lastRouteData) : lastRouteData.legs[0].steps.filter(function (st) { return !(st.distance === 0 && st.maneuver && st.maneuver.type === 'depart'); });
      navSteps.forEach(function (st, sIdx) {
        var li = document.createElement('li');
        if (sIdx === activeIdx) li.className = 'is-current-step';
        var ico = document.createElement('span'); ico.className = 'step-ico'; ico.setAttribute('aria-hidden', 'true');
        ico.textContent = stepArrow(st.maneuver && st.maneuver.type, st.maneuver && st.maneuver.modifier);
        var tx = document.createElement('span'); tx.className = 'step-txt'; tx.textContent = stepText(st, true);
        var ds = document.createElement('span'); ds.className = 'step-dist'; ds.textContent = st.distance > 0 ? fmtDist(st.distance) : '';
        li.appendChild(ico); li.appendChild(tx); li.appendChild(ds);
        if (window.WCVoiceNav && WCVoiceNav.canSpeak()) {
          li.classList.add('is-speakable');
          li.title = mt('voiceTapStepHint');
          li.addEventListener('click', function () {
            WCVoiceNav.resumeAudio();
            var incSt = voiceIncludeStreet();
            var line = st.distance > 15 ? mt('voiceTurnPrep', { dist: fmtDist(st.distance), act: stepText(st, incSt) }) : stepText(st, incSt);
            WCVoiceNav.announce(line, routeVoiceLocale(), 'prep');
            highlightActiveStep(sIdx);
          });
        }
        ol.appendChild(li);
      });
      el.body.appendChild(ol);
    }
    var qa = document.createElement('div'); qa.className = 'route-quick-actions';
    var askBtn = document.createElement('button'); askBtn.type = 'button'; askBtn.className = 'btn btn-line';
    askBtn.textContent = '💬 ' + mt('askStaffShort');
    askBtn.addEventListener('click', function () { closeSheet(); if (opts.onGoPhrases) opts.onGoPhrases(); });
    qa.appendChild(askBtn);

    if (window.WCFavorites && WCFavorites.openNoteEditor) {
      var rNoteA = document.createElement('button'); rNoteA.type = 'button'; rNoteA.className = 'btn btn-line';
      rNoteA.textContent = '📝 ' + opts.trSection('personal', 'noteBtn');
      rNoteA.addEventListener('click', function () {
        WCFavorites.openNoteEditor({ label: dest.name, lat: dest.lat, lon: dest.lon }, function () { renderRoutePanel(); });
      });
      qa.appendChild(rNoteA);
    }

    var shareBtn = document.createElement('button'); shareBtn.type = 'button'; shareBtn.className = 'btn btn-line';
    shareBtn.textContent = '↗ ' + nt('sharePlaceBtn');
    shareBtn.addEventListener('click', function () { sharePlace(dest); });
    qa.appendChild(shareBtn);

    var osmBtn = document.createElement('a'); osmBtn.className = 'btn btn-line';
    osmBtn.target = '_blank'; osmBtn.rel = 'noopener noreferrer';
    osmBtn.href = pv() ? pv().buildOsmNoteUrl(dest) : 'https://www.openstreetmap.org/note/new';
    osmBtn.textContent = '✏️ ' + nt('osmReportBtn');
    qa.appendChild(osmBtn);
    el.body.appendChild(qa);

    var gmUrl = 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(origin.lat + ',' + origin.lon) +
      '&destination=' + encodeURIComponent(dest.lat + ',' + dest.lon) + '&travelmode=' + gmapsTravelMode(travelMode);
    el.body.appendChild(makeGmapsLink(gmUrl));
  }

  function startRoute(origin, dest, startOpts) {
    var rid = ++routeReqId;
    var preserve = !!(startOpts && startOpts.preserveSavedMain);
    if (!preserve) savedMainRoute = null;
    if (!currentRouteDest || currentRouteDest.lat !== dest.lat || currentRouteDest.lon !== dest.lon || routeParkMode !== travelMode) {
      routeParkItems = null; routeParkLoading = false; routeParkError = false; routeParkMode = ''; routeParkReqId++;
    }
    routeCorridorAll = []; routeCorridorLoading = true; routeCorridorOpen = null;
    currentRouteOrigin = origin; currentRouteDest = dest; lastRouteData = null; lastRouteStraight = false;
    renderRoutePanel();
    setMapOverlay(mt('routingLoading'), true);
    var mapReady = ensureMap().catch(function () { return null; });
    var routeP = (navigator.onLine === false || !pv()) ? Promise.resolve(null) : pv().fetchOsrm(origin, dest, travelMode).catch(function () { return null; });
    Promise.all([mapReady, routeP]).then(function (pair) {
      if (rid !== routeReqId) return;
      var L = pair[0], route = pair[1];
      if (!L) setMapOverlay(mt('mapLibError'), false); else setMapOverlay(null);
      var routeCoordsLonLat;
      if (route && route.geometry && Array.isArray(route.geometry.coordinates)) {
        lastRouteData = route; lastRouteStraight = false;
        routeCoordsLonLat = route.geometry.coordinates;
        if (L) drawRouteOnMap(origin, dest, routeCoordsLonLat.map(function (c) { return [c[1], c[0]]; }), false);
      } else {
        lastRouteData = null; lastRouteStraight = true;
        routeCoordsLonLat = [[origin.lon, origin.lat], [dest.lon, dest.lat]];
        if (L) drawRouteOnMap(origin, dest, [[origin.lat, origin.lon], [dest.lat, dest.lon]], true);
      }
      if (window.WCVoiceNav && WCVoiceNav.isActive()) {
        WCVoiceNav.setRoute(lastRouteData, travelMode, routeVoiceLocale(), buildVoiceIntro(origin, dest));
      }
      renderRoutePanel();
      loadRouteCorridorWcs(rid, routeCoordsLonLat);
    });
  }

  function loadNearby(catKey, forceShowList, explicitRadiusIdx, forceFresh) {
    var rid = ++searchReqId;
    var wrid = ++walkReqId;
    currentCat = catKey;
    if (forceShowList) { selectedIdx = -1; stopFollowGps(); }
    var origin = getActiveOrigin();
    if (!origin) { renderNeedOriginPrompt(); return; }
    el.sheetTitle.textContent = opts.trCore(CATS[catKey].labelKey);
    el.sheetSub.textContent = (origin.isCustom ? mt('originCustom') + ' ' : '🎯 ') + origin.label;
    setMapOverlay(mt('searchingPlaces'), true);
    walkSortState = navigator.onLine === false ? 'straight' : 'loading';
    el.body.textContent = '';
    Promise.all([
      ensureMap().catch(function () { return null; }),
      pv() ? pv().findNearby(catKey, origin.lat, origin.lon, explicitRadiusIdx, { forceFresh: !!forceFresh }).catch(function () { return { items: [], radius: (CATS[catKey].radii || [1200])[0], radiusIdx: 0 }; }) : Promise.resolve({ items: [], radius: 1200, radiusIdx: 0 })
    ]).then(function (pair) {
      if (rid !== searchReqId) return;
      var L = pair[0], res = pair[1];
      allCandidates = res.items || [];
      lastApiState = res.apiState || null;
      currentRadius = res.radius || 1200;
      currentRadiusIdx = res.radiusIdx != null ? res.radiusIdx : 0;
      currentResults = getVisibleResults();
      if (!L) setMapOverlay(navigator.onLine === false ? mt('offlineMapMsg') : mt('mapLibError'), false);
      else { setMapOverlay(null); plotResults(origin, currentResults, -1); }
      renderResultsList();

      if (navigator.onLine !== false && allCandidates.length && pv()) {
        pv().fetchWalkTable(origin, allCandidates).then(function (table) {
          if (rid !== searchReqId || wrid !== walkReqId || viewMode !== 'list') return;
          if (!table) { walkSortState = 'straight'; renderResultsList(); return; }
          var subsetLen = Math.min(allCandidates.length, pv().WALK_TABLE_CAP);
          var anyWalk = false;
          for (var i = 0; i < subsetLen; i++) {
            var wd = table.dists[i], wt = table.durs[i];
            if (wd != null && isFinite(wd) && wd >= 0) {
              allCandidates[i].walkDist = wd;
              allCandidates[i].walkDur = (wt != null && isFinite(wt) && wt >= 0) ? wt : (wd / 75) * 60;
              anyWalk = true;
            }
          }
          pv().sortItemsNearest(allCandidates);
          walkSortState = anyWalk ? 'walk' : 'straight';
          selectedIdx = -1;
          currentResults = getVisibleResults();
          if (L) plotResults(origin, currentResults, -1);
          renderResultsList();
        }).catch(function () {
          if (rid !== searchReqId || wrid !== walkReqId || viewMode !== 'list') return;
          walkSortState = 'straight';
          renderResultsList();
        });
      }
    });
  }

  function openSheet() { if (typeof el.sheet.showModal === 'function') { if (!el.sheet.open) el.sheet.showModal(); } else el.sheet.setAttribute('open', ''); refreshMapSize(); }
  function closeSheet() {
    savedMainRoute = null;
    routeCorridorAll = [];
    routeCorridorLoading = false;
    routeParkItems = null;
    routeParkLoading = false;
    stopFollowGps();
    if (typeof el.sheet.close === 'function') { if (el.sheet.open) el.sheet.close(); } else el.sheet.removeAttribute('open');
  }

  function openCategory(catKey, fallbackUrl, initialFilter) {
    if (!CATS[catKey]) return;
    savedMainRoute = null;
    currentCat = catKey;
    travelMode = catKey === 'bikeParking' ? 'bike' : (catKey === 'mopedParking' ? 'moped50' : ((catKey === 'parking' || catKey === 'gasStation') ? 'drive' : 'walk'));
    activeFilter = initialFilter || 'all';
    activeClassFilter = 'all';
    var curOrg = getActiveOrigin();
    var cleanLabel = curOrg && curOrg.isCustom ? String(curOrg.label || '').replace(/\s*\([^)]*\)\s*$/, '').trim() : '';
    var gQuery = (cleanLabel ? cleanLabel + ' ' : '') + '近くの' + CATS[catKey].ja;
    currentFallbackUrl = fallbackUrl || ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(gQuery));
    allCandidates = []; currentResults = []; selectedIdx = -1; currentRadiusIdx = 0; walkSortState = 'idle'; lastApiState = null;
    openSheet();
    el.sheetTitle.textContent = opts.trCore(CATS[catKey].labelKey);
    if (window.WCFavorites) WCFavorites.addHistory({ type: 'cat', cat: catKey, labelKey: CATS[catKey].labelKey, label: opts.trCore(CATS[catKey].labelKey) });
    if (navigator.onLine === false && !(CATS[catKey].local && opts.findLocalToilets)) { renderOfflineState(); return; }
    if (curOrg) { loadNearby(catKey, true); return; }
    el.sheetSub.textContent = mt('gettingGps'); setMapOverlay(mt('gettingGps'), true); el.body.textContent = '';
    requestGpsOnce(false).then(function () { if (el.sheet.open && currentCat === catKey) loadNearby(catKey, true); })
      .catch(function () { if (el.sheet.open && currentCat === catKey) renderNeedOriginPrompt(); });
  }

  function searchNearbyWithWalk(catKey, origin, onUpdate, searchOpts) {
    return pv() ? pv().searchNearbyWithWalk(catKey, origin, onUpdate, searchOpts) : Promise.resolve();
  }

  function openRouteTo(origin, dest, mode) {
    if (!origin || !dest) return;
    savedMainRoute = null;
    currentCat = null;
    travelMode = (mode === 'drive' || mode === 'bike' || mode === 'moped50') ? mode : 'walk';
    currentFallbackUrl = window.WCNearby
      ? WCNearby.buildGmapsDirectionsUrl(origin, dest, gmapsTravelMode(travelMode))
      : ('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest.lat + ',' + dest.lon) + '&travelmode=' + gmapsTravelMode(travelMode));
    openSheet();
    startRoute(origin, dest);
  }

  function updateCardGmapsLinks() {
    var active = getActiveOrigin();
    var cleanLabel = active && active.isCustom ? String(active.label || '').replace(/\s*\([^)]*\)\s*$/, '').trim() : '';
    var links = document.querySelectorAll('a[data-gmaps-cat]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i], cat = CATS[a.getAttribute('data-gmaps-cat')];
      if (!cat) continue;
      var q = cleanLabel ? (cleanLabel + ' 近くの' + cat.ja) : ('近くの' + cat.ja);
      a.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
    }
  }

  function applyStaticI18n() {
    if (!el.addrInput) return;
    el.addrInput.placeholder = mt('addrPlaceholder');
    el.addrInput.setAttribute('aria-label', mt('addrPlaceholder'));
    if (el.addrClearBtn) {
      el.addrClearBtn.title = mt('clearAddr');
      el.addrClearBtn.setAttribute('aria-label', mt('clearAddr'));
    }
    el.addrSearchBtn.textContent = mt('addrSearchBtn');
    el.gpsBtn.title = mt('useGpsBtn');
    el.gpsBtn.setAttribute('aria-label', mt('useGpsBtn'));
    el.closeBtn.textContent = mt('mapClose');
    if (el.searchAreaBtn) el.searchAreaBtn.textContent = '🔍 ' + nt('searchAreaBtn');
    var qsWrap = document.getElementById('quick-stations');
    if (qsWrap) qsWrap.setAttribute('aria-label', opts.trCore('stationToilet'));
    renderOriginStatus();
    if (map && window.L && customBaseUrl) syncBaseTileLayer(window.L);
    if (el.sheet.open) {
      if (viewMode === 'list') renderResultsList();
      else if (viewMode === 'route') renderRoutePanel();
      else if (viewMode === 'shared') renderSharedTargetView();
      else if (viewMode === 'need-origin') renderNeedOriginPrompt();
      else if (viewMode === 'offline') renderOfflineState();
    }
  }

  window.WCMaps = {
    init: function (config) {
      opts = config;
      if (pv()) pv().init(config);
      el.addrForm = document.getElementById('addr-form');
      el.addrInput = document.getElementById('addr-input');
      el.addrInputWrap = el.addrInput ? el.addrInput.parentNode : null;
      el.addrClearBtn = document.getElementById('addr-clear-btn');
      el.addrSearchBtn = document.getElementById('addr-search-btn');
      el.gpsBtn = document.getElementById('addr-gps-btn');
      el.originStatus = document.getElementById('origin-status');
      el.addrMsg = document.getElementById('addr-msg');
      el.addrChoices = document.getElementById('addr-choices');
      el.sheet = document.getElementById('map-sheet');
      el.sheetTitle = document.getElementById('map-sheet-title');
      el.sheetSub = document.getElementById('map-sheet-sub');
      el.closeBtn = document.getElementById('map-close');
      el.mapOverlay = document.getElementById('map-overlay-msg');
      el.searchAreaBtn = document.getElementById('map-search-area-btn');
      el.body = document.getElementById('map-body-inner');

      el.addrForm.addEventListener('submit', function (e) { e.preventDefault(); searchAddress(el.addrInput.value, null, null, { openWc: true }); });
      el.addrInput.addEventListener('input', syncAddrClearBtn);
      el.addrInput.addEventListener('change', syncAddrClearBtn);
      if (el.addrClearBtn) {
        el.addrClearBtn.addEventListener('click', function () {
          el.addrInput.value = ''; syncAddrClearBtn(); hideAddrUI(); el.addrInput.focus();
        });
      }
      syncAddrClearBtn();
      el.gpsBtn.addEventListener('click', function () {
        originCustom = null; el.addrInput.value = ''; syncAddrClearBtn(); hideAddrUI();
        if (navigator.geolocation) {
          showAddrMsg(mt('gettingGps'));
          requestGpsOnce(false).then(function (g) { hideAddrUI(); if (opts.onOriginChanged) opts.onOriginChanged({ lat: g.lat, lon: g.lon, label: g.label, isCustom: false }); })
            .catch(function (e) {
              var k = e && e.message === 'nogeo' ? 'noGeo' : (e && e.code === 1 ? 'denied' : 'locationError');
              showAddrMsg(opts.trCore(k));
            });
        } else showAddrMsg(opts.trCore('noGeo'));
        renderOriginStatus(); updateCardGmapsLinks();
      });
      el.closeBtn.addEventListener('click', closeSheet);
      el.sheet.addEventListener('close', stopFollowGps);
      el.sheet.addEventListener('click', function (e) { if (e.target === el.sheet) closeSheet(); });
      if (el.searchAreaBtn) {
        el.searchAreaBtn.addEventListener('click', function () {
          if (!map || !currentCat) return;
          var c = map.getCenter();
          el.searchAreaBtn.hidden = true;
          var lbl = nt('coordsLabel') + ' (' + c.lat.toFixed(4) + ', ' + c.lng.toFixed(4) + ')';
          setCustomOrigin({ lat: c.lat, lon: c.lng, label: lbl, sub: '' });
        });
      }

      var btns = document.querySelectorAll('[data-cat]');
      for (var i = 0; i < btns.length; i++) {
        (function (node) {
          node.addEventListener('click', function (e) {
            if (node.tagName === 'A') e.preventDefault();
            openCategory(node.getAttribute('data-cat'), node.tagName === 'A' ? node.href : node.getAttribute('data-gmaps'));
          });
        })(btns[i]);
      }

      if (window.WCOfflineMap && typeof WCOfflineMap.onChange === 'function') {
        WCOfflineMap.onChange(function () {
          if (map && window.L) syncBaseTileLayer(window.L);
        });
      }

      fetch('data/locations.json')
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (cfg) {
          CATS = cfg.categories || {};
          if (pv()) pv().setCategories(CATS);
          quickStations = cfg.quickStations || [];
          renderQuickStations();
          updateCardGmapsLinks();
          if (opts.onReady) opts.onReady();
        })
        .catch(function () { updateCardGmapsLinks(); });

      applyStaticI18n();
    },
    openCategory: openCategory,
    openRouteTo: openRouteTo,
    getMarkerPrefs: getMarkerPrefs,
    saveMarkerPrefs: saveMarkerPrefs,
    openMarkerCustomizer: openMarkerCustomizer,
    openPinPicker: openPinPicker,
    openEmergencyMode: function () { if (window.WCEmergency) WCEmergency.openEmergencyMode(); },
    openSharedTarget: openSharedTarget,
    sharePlace: sharePlace,
    buildPlaceShareUrl: buildPlaceShareUrl,
    searchNearbyWithWalk: searchNearbyWithWalk,
    requestGps: requestGpsOnce,
    searchAddress: searchAddress,
    onLanguageChange: applyStaticI18n,
    getActiveOrigin: getActiveOrigin,
    setCustomOrigin: setCustomOrigin,
    setGpsOrigin: function (lat, lon, label) { originGps = { lat: lat, lon: lon, label: label || (originGps && originGps.label) || '' }; if (!originCustom) renderOriginStatus(); },
    updateGpsLabel: function (label) { if (originGps) { originGps.label = label; if (!originCustom) renderOriginStatus(); } },
    updateCardGmapsLinks: updateCardGmapsLinks,
    helpers: { haversine: haversine, bearingDeg: bearingDeg, fmtDist: fmtDist }
  };
})();

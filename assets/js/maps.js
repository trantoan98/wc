/* Map UI, Leaflet offline-ready renderer, pin picker, in-app turn-by-turn routing, Emergency One-Tap Compass Mode, deep-link share & OSM quick report */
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
  var map = null, markersLayer = null, routeLayer = null, gpsDotMarker = null, watchId = null;
  var currentCat = null, currentFallbackUrl = '', allCandidates = [], currentResults = [], currentRadius = 0, currentRadiusIdx = 0, selectedIdx = -1;
  var activeFilter = 'all', activeClassFilter = 'all', walkSortState = 'idle', lastApiState = null;
  var viewMode = 'list', currentRouteDest = null, currentRouteOrigin = null, travelMode = 'walk';
  var lastRouteData = null, lastRouteStraight = false;
  var searchReqId = 0, routeReqId = 0, walkReqId = 0;
  var markerRefs = [];
  var compassActive = false, pinClickHandler = null, pickedCoords = null, pinMarker = null;

  // Emergency one-tap compass state
  var emgCandidates = [], emgIdx = 0, emgOrigin = null, emgWatchId = null, emgCompassOn = false, emgHeading = null, emgReqId = 0;
  var el = {};

  function pv() { return window.WCProviders; }
  function mt(key, vars) {
    var s = (opts && opts.trSection('map', key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', String(vars[k])); });
    return s;
  }
  function nt(key, vars) {
    var s = (opts && opts.trSection('nearby', key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', String(vars[k])); });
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

  function ensureMap() {
    return loadLeaflet().then(function (L) {
      if (!map) {
        map = L.map('leaflet-map', { zoomControl: true, attributionControl: true });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
        markersLayer = L.layerGroup().addTo(map);
        routeLayer = L.layerGroup().addTo(map);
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
        if (opts && opts.onOriginChanged) opts.onOriginChanged(originGps);
      });
      el.originStatus.appendChild(resetBtn);
    } else if (window.WCLocate) {
      var pinBtn = document.createElement('button'); pinBtn.type = 'button'; pinBtn.className = 'origin-save-btn';
      pinBtn.textContent = nt('pinPickBtn');
      pinBtn.addEventListener('click', function () { openPinPicker(); });
      el.originStatus.appendChild(pinBtn);

      var ipBtn = document.createElement('button'); ipBtn.type = 'button'; ipBtn.className = 'origin-save-btn';
      ipBtn.textContent = nt('ipLocBtn');
      ipBtn.addEventListener('click', function () { triggerIpLocate(ipBtn); });
      el.originStatus.appendChild(ipBtn);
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
    var use = document.createElementNS(ns, 'use'); use.setAttribute('href', '#i-close');
    svg.appendChild(use); return svg;
  }
  function hideAddrUI() { el.addrMsg.hidden = true; el.addrChoices.hidden = true; el.addrChoices.textContent = ''; }
  function showAddrMsg(text) { el.addrMsg.textContent = text; el.addrMsg.hidden = false; }

  function setCustomOrigin(pl) {
    if (!pl || pl.lat == null || pl.lon == null) return;
    originCustom = { lat: Number(pl.lat), lon: Number(pl.lon), label: pl.label || '', sub: pl.sub || '' };
    if (el.addrInput) el.addrInput.value = originCustom.label;
    syncAddrClearBtn();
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

  function searchAddress(query, targetMsgEl, targetListEl, searchOpts) {
    syncAddrClearBtn();
    var raw = String(query || '').trim();
    if (!raw) return;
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
    if (navigator.onLine === false) { msgBox.textContent = mt('offlineMapMsg'); return; }
    if (!window.WCGeocode) { msgBox.textContent = mt('addrError'); return; }

    if (el.addrSearchBtn) el.addrSearchBtn.classList.add('is-loading');
    var langPref = ((opts.getLangMeta() && opts.getLangMeta().geoLang) || 'en') + ',ja,en';

    WCGeocode.search(raw, { langPref: langPref, refGps: originGps }).then(function (rows) {
      if (!rows.length) { msgBox.textContent = mt('addrNotFound'); return; }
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
    }).catch(function () { msgBox.textContent = mt('addrError'); })
      .then(function () { if (el.addrSearchBtn) el.addrSearchBtn.classList.remove('is-loading'); });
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
    currentFallbackUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest.lat + ',' + dest.lon);
    openSheet();
    el.sheetTitle.textContent = '🧭 ' + dest.label;
    el.sheetSub.textContent = mt('gettingGps');
    el.body.textContent = '';
    setMapOverlay(mt('gettingGps'), true);
    if (navigator.onLine === false) { renderOfflineState(); return; }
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

  function stopFollowGps() {
    if (watchId !== null && navigator.geolocation) { try { navigator.geolocation.clearWatch(watchId); } catch (e) {} watchId = null; }
    if (window.WCLocate && WCLocate.stopCompass) WCLocate.stopCompass();
    compassActive = false;
    if (map && pinClickHandler) { map.off('click', pinClickHandler); pinClickHandler = null; }
    if (pinMarker && markersLayer) { try { markersLayer.removeLayer(pinMarker); } catch (e) {} pinMarker = null; }
  }

  function triggerIpLocate(btn) {
    if (!window.WCLocate || !WCLocate.locateByIp) return;
    if (navigator.onLine === false) { if (opts && opts.toast) opts.toast(mt('offlineMapMsg')); return; }
    if (btn) btn.disabled = true;
    showAddrMsg(mt('gettingGps'));
    WCLocate.locateByIp().then(function (res) {
      hideAddrUI();
      var lbl = nt('ipLocLabel') + (res.city ? (' · ' + res.city) : '');
      setCustomOrigin({ lat: res.lat, lon: res.lon, label: lbl, sub: '' });
      if (opts && opts.toast) opts.toast(lbl, 'ok');
    }).catch(function () {
      showAddrMsg(nt('ipLocError'));
    }).then(function () {
      if (btn) btn.disabled = false;
    });
  }

  function openPinPicker() {
    viewMode = 'pin-pick';
    stopFollowGps();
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
      pinMarker.on('dragend', function () {
        var pos = pinMarker.getLatLng();
        updatePick(pos.lat, pos.lng);
      });
      pinClickHandler = function (ev) {
        pinMarker.setLatLng(ev.latlng);
        updatePick(ev.latlng.lat, ev.latlng.lng);
      };
      map.on('click', pinClickHandler);
      refreshMapSize();
    }).catch(function () {
      setMapOverlay(mt('mapLibError'), false);
    });
  }

  function toggleFollowGps(btn) {
    if (watchId !== null) { stopFollowGps(); btn.classList.remove('on'); btn.textContent = '🎯 ' + mt('followGps'); return; }
    if (!navigator.geolocation) { if (opts && opts.toast) opts.toast(opts.trCore('noGeo')); return; }
    btn.classList.add('on'); btn.textContent = '● ' + mt('followingGps');
    watchId = navigator.geolocation.watchPosition(function (p) {
      var lat = p.coords.latitude, lon = p.coords.longitude;
      originGps = { lat: lat, lon: lon, label: (originGps && originGps.label) || mt('originGps'), acc: p.coords.accuracy || null };
      if (map && window.L) {
        if (!gpsDotMarker) gpsDotMarker = window.L.marker([lat, lon], { icon: window.L.divIcon({ className: '', html: '<div class="wc-pin-gps"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 900 }).addTo(map);
        else gpsDotMarker.setLatLng([lat, lon]);
        map.panTo([lat, lon], { animate: true });
      }
    }, function (e) {
      stopFollowGps(); btn.classList.remove('on'); btn.textContent = '🎯 ' + mt('followGps');
      if (opts && opts.toast) opts.toast(opts.trCore(e && e.code === 1 ? 'denied' : 'locationError'));
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
  }

  function clearLayers() { markerRefs = []; if (markersLayer) markersLayer.clearLayers(); if (routeLayer) routeLayer.clearLayers(); }

  function plotResults(origin, items, activeIdx) {
    if (!map || !window.L) return;
    var L = window.L;
    clearLayers();
    var bounds = [[origin.lat, origin.lon]];
    L.marker([origin.lat, origin.lon], { icon: L.divIcon({ className: '', html: '<div class="wc-pin-origin"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }), zIndexOffset: 800 })
      .addTo(markersLayer).bindPopup(origin.label || mt('originGps'));
    items.forEach(function (it, idx) {
      bounds.push([it.lat, it.lon]);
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
      markerRefs.push(mk);
    });
    if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    else map.setView([origin.lat, origin.lon], 15);
    refreshMapSize();
  }

  function highlightResult(idx, panTo) {
    selectedIdx = idx;
    var cards = el.body.querySelectorAll('.res-card');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('active', i === idx);
    markerRefs.forEach(function (mk, i) { var n = mk.getElement(); var pin = n && n.querySelector('.wc-pin'); if (pin) pin.classList.toggle('active', i === idx); });
    if (panTo && currentResults[idx] && map) {
      map.setView([currentResults[idx].lat, currentResults[idx].lon], Math.max(map.getZoom(), 16), { animate: true });
      if (markerRefs[idx]) markerRefs[idx].openPopup();
    }
    if (!panTo && cards[idx]) cards[idx].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderOfflineState() {
    viewMode = 'offline';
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
      pBtn.textContent = nt('pinPickBtn');
      pBtn.addEventListener('click', openPinPicker);
      var iBtn = document.createElement('button'); iBtn.type = 'button'; iBtn.className = 'btn btn-line nearby-map-btn';
      iBtn.textContent = nt('ipLocBtn');
      iBtn.addEventListener('click', function () { triggerIpLocate(iBtn); });
      altRow.appendChild(pBtn); altRow.appendChild(iBtn);
      box.appendChild(altRow);
    }
    if (currentFallbackUrl) box.appendChild(makeGmapsLink(currentFallbackUrl));
    el.body.appendChild(box);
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
    return (pv() ? pv().sortItemsNearest(list) : list).slice(0, MAX_RESULTS);
  }

  function renderResultsList() {
    viewMode = 'list'; stopFollowGps();
    var origin = getActiveOrigin();
    if (!origin || !currentCat) return;
    el.sheetTitle.textContent = opts.trCore(CATS[currentCat].labelKey);
    el.sheetSub.textContent = (origin.isCustom ? mt('originCustom') + ' ' : '🎯 ') + origin.label;
    el.body.textContent = '';

    currentResults = getVisibleResults();
    var isWcCat = window.WCNearby && WCNearby.isWcCategory(currentCat);
    var apiBusy = !!(lastApiState && (lastApiState.rateLimited || lastApiState.overloaded));
    var radii = (CATS[currentCat] && CATS[currentCat].radii) || [1200, 3000, 8000];
    var canExpand = currentRadiusIdx < radii.length - 1;

    if (!allCandidates.length) {
      var empty = document.createElement('div'); empty.className = 'sheet-empty';
      var p = document.createElement('p'); p.textContent = apiBusy ? nt('apiOverloaded') : mt('noPlacesFound');
      var retry = document.createElement('button'); retry.type = 'button'; retry.className = 'btn btn-solid'; retry.textContent = mt('retryBtn');
      retry.addEventListener('click', function () { loadNearby(currentCat, true); });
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
      (WCNearby.WC_FILTERS || []).forEach(function (wf) {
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
    }

    var metaRow = document.createElement('div'); metaRow.className = 'res-meta';
    var metaLeft = document.createElement('div'); metaLeft.className = 'res-meta-left';
    var sp1 = document.createElement('span'); sp1.textContent = mt('foundCount', { n: currentResults.length }) + ' · ' + mt('radiusLabel', { r: fmtDist(currentRadius) });
    metaLeft.appendChild(sp1);
    var spSort = document.createElement('span'); spSort.className = 'res-sort-note';
    var sortNote = walkSortState === 'walk' ? ('🚶 ' + mt('sortedByWalk'))
      : walkSortState === 'loading' ? mt('sortWalkLoading')
      : mt('sortedByStraight');
    if (apiBusy && (!lastApiState || !lastApiState.hadLiveOverpass)) sortNote += ' · ' + nt('apiPartialNote');
    spSort.textContent = sortNote;
    metaLeft.appendChild(spSort);
    metaRow.appendChild(metaLeft);
    if (!origin.isCustom && navigator.geolocation) {
      var refGps = document.createElement('button'); refGps.type = 'button'; refGps.className = 'res-gps-btn';
      refGps.textContent = mt('refreshGpsBtn');
      refGps.addEventListener('click', function () {
        refGps.disabled = true;
        requestGpsOnce(true).then(function () { loadNearby(currentCat, true); }).catch(function (e) {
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
        (it.badges || []).forEach(function (b) { var s = document.createElement('span'); s.className = 'res-badge'; s.textContent = b; br.appendChild(s); });
        info.appendChild(br);
      }
      if (window.WCNearby && WCNearby.buildMetaList) {
        info.appendChild(WCNearby.buildMetaList(it, isWcCat, nt, fmtDist, fmtDur, compassDir(it.dirDeg != null ? it.dirDeg : 0)));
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

      var gMode = (currentCat === 'parking' || currentCat === 'gasStation') ? 'driving' : 'walking';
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
      dirBtn.addEventListener('click', function (ev) { ev.stopPropagation(); startRoute(origin, it); });
      grp.appendChild(dirBtn);
      dRow.appendChild(grp); info.appendChild(dRow);
      li.appendChild(rank); li.appendChild(info);
      li.addEventListener('click', function () { highlightResult(idx, true); });
      ul.appendChild(li);
    });
    el.body.appendChild(ul);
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
  function stepText(step) {
    var m = step.maneuver || {}, type = m.type || '', mod = m.modifier || '', base;
    if (type === 'arrive') base = mt('stepArrive');
    else if (type === 'depart') base = mt('stepDepart');
    else if (type === 'roundabout' || type === 'rotary' || type === 'roundabout turn') base = mt('stepRoundabout');
    else if (mod === 'uturn') base = mt('stepUturn');
    else if (mod === 'sharp right') base = mt('stepSharpRight'); else if (mod === 'right') base = mt('stepTurnRight'); else if (mod === 'slight right') base = mt('stepSlightRight');
    else if (mod === 'sharp left') base = mt('stepSharpLeft'); else if (mod === 'left') base = mt('stepTurnLeft'); else if (mod === 'slight left') base = mt('stepSlightLeft');
    else base = mt('stepContinue');
    var nm = cleanName(step.name || '');
    return nm && type !== 'arrive' ? (base + ' ' + mt('stepOnStreet', { s: nm })) : base;
  }

  function drawRouteOnMap(origin, dest, coordsLatLng, dashed) {
    if (!map || !window.L) return;
    var L = window.L;
    clearLayers();
    if (!dashed) L.polyline(coordsLatLng, { color: '#ffffff', weight: 10, opacity: 0.92, lineJoin: 'round', lineCap: 'round' }).addTo(routeLayer);
    var line = L.polyline(coordsLatLng, { color: dashed ? '#c4161c' : '#0a4f9c', weight: dashed ? 4 : 6, opacity: 0.96, dashArray: dashed ? '8 8' : null, lineJoin: 'round', lineCap: 'round' }).addTo(routeLayer);
    L.marker([origin.lat, origin.lon], { icon: L.divIcon({ className: '', html: '<div class="wc-pin-origin"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }), zIndexOffset: 800 }).addTo(markersLayer).bindPopup(origin.label || mt('originGps'));
    L.marker([dest.lat, dest.lon], { icon: L.divIcon({ className: '', html: '<div class="wc-pin active">★</div>', iconSize: [30, 30], iconAnchor: [15, 15] }), zIndexOffset: 850 }).addTo(markersLayer).bindPopup(dest.name);
    map.fitBounds(line.getBounds(), { padding: [42, 42], maxZoom: 17 });
    refreshMapSize();
  }

  function renderRoutePanel() {
    viewMode = 'route';
    var origin = currentRouteOrigin, dest = currentRouteDest;
    if (!origin || !dest) return;
    el.sheetTitle.textContent = dest.name;
    el.sheetSub.textContent = (origin.label || mt('originGps')) + ' → ' + dest.name;
    el.body.textContent = '';

    var top = document.createElement('div'); top.className = 'route-top';
    if (currentCat && currentResults.length) {
      var back = document.createElement('button'); back.type = 'button'; back.className = 'route-back'; back.textContent = mt('backToList');
      back.addEventListener('click', function () {
        stopFollowGps(); renderResultsList();
        ensureMap().then(function () { plotResults(getActiveOrigin() || origin, currentResults, selectedIdx); }).catch(function () {});
      });
      top.appendChild(back);
    }
    el.body.appendChild(top);

    var card = document.createElement('div'); card.className = 'route-dest';
    var h3 = document.createElement('h3'); h3.textContent = dest.name; card.appendChild(h3);
    if (dest.sub) { var sub = document.createElement('p'); sub.textContent = dest.sub; card.appendChild(sub); }
    var tabs = document.createElement('div'); tabs.className = 'mode-tabs';
    [['walk', 'modeWalk'], ['drive', 'modeDrive']].forEach(function (pair) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'mode-tab' + (travelMode === pair[0] ? ' active' : '');
      b.textContent = mt(pair[1]);
      b.addEventListener('click', function () { if (travelMode !== pair[0]) { travelMode = pair[0]; startRoute(origin, dest); } });
      tabs.appendChild(b);
    });
    card.appendChild(tabs); el.body.appendChild(card);

    var summary = document.createElement('div'); summary.className = 'route-summary';
    var stats = document.createElement('div'); stats.className = 'route-stats';
    var eta = document.createElement('span'); eta.className = 'route-eta';
    var dist = document.createElement('span'); dist.className = 'route-dist';
    if (lastRouteData && !lastRouteStraight) { eta.textContent = fmtDur(lastRouteData.duration); dist.textContent = '· ' + fmtDist(lastRouteData.distance); }
    else if (lastRouteStraight) {
      var sm = haversine(origin.lat, origin.lon, dest.lat, dest.lon);
      eta.textContent = '~' + fmtDur((sm / (travelMode === 'drive' ? 500 : 75)) * 60); dist.textContent = '· ' + fmtDist(sm);
    } else eta.textContent = mt('routingLoading');
    stats.appendChild(eta); stats.appendChild(dist); summary.appendChild(stats);
    if (navigator.geolocation) {
      var fol = document.createElement('button'); fol.type = 'button'; fol.className = 'follow-btn' + (watchId !== null ? ' on' : '');
      fol.textContent = watchId !== null ? '● ' + mt('followingGps') : '🎯 ' + mt('followGps');
      fol.addEventListener('click', function () { toggleFollowGps(fol); });
      summary.appendChild(fol);
    }
    if (window.WCLocate && WCLocate.startCompass && typeof window.DeviceOrientationEvent !== 'undefined') {
      var cmpBtn = document.createElement('button'); cmpBtn.type = 'button'; cmpBtn.className = 'follow-btn compass-btn' + (compassActive ? ' on' : '');
      var cmpArrow = document.createElement('span'); cmpArrow.className = 'compass-arrow'; cmpArrow.textContent = '↑';
      var cmpTxt = document.createElement('span'); cmpTxt.textContent = nt(compassActive ? 'compassOn' : 'compassBtn');
      cmpBtn.appendChild(cmpArrow); cmpBtn.appendChild(cmpTxt);
      var targetBearing = bearingDeg(origin.lat, origin.lon, dest.lat, dest.lon);
      cmpBtn.addEventListener('click', function () {
        if (compassActive) {
          WCLocate.stopCompass(); compassActive = false; cmpBtn.classList.remove('on');
          cmpTxt.textContent = nt('compassBtn');
          cmpArrow.style.transform = '';
          return;
        }
        WCLocate.startCompass(function (heading) {
          var rel = (targetBearing - heading + 360) % 360;
          cmpArrow.style.transform = 'rotate(' + rel.toFixed(0) + 'deg)';
        }).then(function () {
          compassActive = true; cmpBtn.classList.add('on');
          cmpTxt.textContent = nt('compassOn');
        }).catch(function () {
          if (opts && opts.toast) opts.toast(nt('compassNoSensor'));
        });
      });
      summary.appendChild(cmpBtn);
    }
    el.body.appendChild(summary);

    if (lastRouteStraight) {
      var note = document.createElement('p'); note.className = 'route-note';
      note.textContent = mt('straightLineNote', { dir: compassDir(bearingDeg(origin.lat, origin.lon, dest.lat, dest.lon)) });
      el.body.appendChild(note);
    } else if (lastRouteData && lastRouteData.legs && lastRouteData.legs[0] && Array.isArray(lastRouteData.legs[0].steps)) {
      var ol = document.createElement('ol'); ol.className = 'steps-list';
      lastRouteData.legs[0].steps.forEach(function (st) {
        if (st.distance === 0 && st.maneuver && st.maneuver.type === 'depart') return;
        var li = document.createElement('li');
        var ico = document.createElement('span'); ico.className = 'step-ico'; ico.setAttribute('aria-hidden', 'true');
        ico.textContent = stepArrow(st.maneuver && st.maneuver.type, st.maneuver && st.maneuver.modifier);
        var tx = document.createElement('span'); tx.className = 'step-txt'; tx.textContent = stepText(st);
        var ds = document.createElement('span'); ds.className = 'step-dist'; ds.textContent = st.distance > 0 ? fmtDist(st.distance) : '';
        li.appendChild(ico); li.appendChild(tx); li.appendChild(ds); ol.appendChild(li);
      });
      el.body.appendChild(ol);
    }
    var qa = document.createElement('div'); qa.className = 'route-quick-actions';
    var askBtn = document.createElement('button'); askBtn.type = 'button'; askBtn.className = 'btn btn-line';
    askBtn.textContent = '💬 ' + mt('askStaffShort');
    askBtn.addEventListener('click', function () { closeSheet(); if (opts.onGoPhrases) opts.onGoPhrases(); });
    qa.appendChild(askBtn);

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
      '&destination=' + encodeURIComponent(dest.lat + ',' + dest.lon) + '&travelmode=' + (travelMode === 'drive' ? 'driving' : 'walking');
    el.body.appendChild(makeGmapsLink(gmUrl));
  }

  function startRoute(origin, dest) {
    var rid = ++routeReqId;
    currentRouteOrigin = origin; currentRouteDest = dest; lastRouteData = null; lastRouteStraight = false;
    renderRoutePanel();
    setMapOverlay(mt('routingLoading'), true);
    var mapReady = ensureMap().catch(function () { return null; });
    var routeP = (navigator.onLine === false || !pv()) ? Promise.resolve(null) : pv().fetchOsrm(origin, dest, travelMode).catch(function () { return null; });
    Promise.all([mapReady, routeP]).then(function (pair) {
      if (rid !== routeReqId) return;
      var L = pair[0], route = pair[1];
      if (!L) setMapOverlay(mt('mapLibError'), false); else setMapOverlay(null);
      if (route && route.geometry && Array.isArray(route.geometry.coordinates)) {
        lastRouteData = route; lastRouteStraight = false;
        if (L) drawRouteOnMap(origin, dest, route.geometry.coordinates.map(function (c) { return [c[1], c[0]]; }), false);
      } else {
        lastRouteData = null; lastRouteStraight = true;
        if (L) drawRouteOnMap(origin, dest, [[origin.lat, origin.lon], [dest.lat, dest.lon]], true);
      }
      renderRoutePanel();
    });
  }

  function loadNearby(catKey, forceShowList, explicitRadiusIdx) {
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
      pv() ? pv().findNearby(catKey, origin.lat, origin.lon, explicitRadiusIdx).catch(function () { return { items: [], radius: (CATS[catKey].radii || [1200])[0], radiusIdx: 0 }; }) : Promise.resolve({ items: [], radius: 1200, radiusIdx: 0 })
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
  function closeSheet() { stopFollowGps(); if (typeof el.sheet.close === 'function') { if (el.sheet.open) el.sheet.close(); } else el.sheet.removeAttribute('open'); }

  function openCategory(catKey, fallbackUrl) {
    if (!CATS[catKey]) return;
    currentCat = catKey;
    activeFilter = 'all';
    activeClassFilter = 'all';
    var curOrg = getActiveOrigin();
    var cleanLabel = curOrg && curOrg.isCustom ? String(curOrg.label || '').replace(/\s*\([^)]*\)\s*$/, '').trim() : '';
    var gQuery = (cleanLabel ? cleanLabel + ' ' : '') + '近くの' + CATS[catKey].ja;
    currentFallbackUrl = fallbackUrl || ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(gQuery));
    allCandidates = []; currentResults = []; selectedIdx = -1; currentRadiusIdx = 0; walkSortState = 'idle'; lastApiState = null;
    openSheet();
    el.sheetTitle.textContent = opts.trCore(CATS[catKey].labelKey);
    if (window.WCFavorites) WCFavorites.addHistory({ type: 'cat', cat: catKey, label: opts.trCore(CATS[catKey].labelKey) });
    if (navigator.onLine === false && !(CATS[catKey].local && opts.findLocalToilets)) { renderOfflineState(); return; }
    if (curOrg) { loadNearby(catKey, true); return; }
    el.sheetSub.textContent = mt('gettingGps'); setMapOverlay(mt('gettingGps'), true); el.body.textContent = '';
    requestGpsOnce(false).then(function () { if (el.sheet.open && currentCat === catKey) loadNearby(catKey, true); })
      .catch(function () { if (el.sheet.open && currentCat === catKey) renderNeedOriginPrompt(); });
  }

  function searchNearbyWithWalk(catKey, origin, onUpdate) {
    return pv() ? pv().searchNearbyWithWalk(catKey, origin, onUpdate) : Promise.resolve();
  }

  function openRouteTo(origin, dest, mode) {
    if (!origin || !dest) return;
    currentCat = null;
    travelMode = mode === 'drive' ? 'drive' : 'walk';
    currentFallbackUrl = window.WCNearby
      ? WCNearby.buildGmapsDirectionsUrl(origin, dest, travelMode === 'drive' ? 'driving' : 'walking')
      : ('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest.lat + ',' + dest.lon));
    openSheet();
    startRoute(origin, dest);
  }

  function openSharedTarget(target) {
    if (!target || !isFinite(target.lat) || !isFinite(target.lon)) return;
    var label = cleanName(target.name || '') || (nt('coordsLabel') + ' (' + target.lat.toFixed(4) + ', ' + target.lon.toFixed(4) + ')');
    setCustomOrigin({ lat: target.lat, lon: target.lon, label: label, sub: '' });
    if (opts && opts.toast) opts.toast('📍 ' + label, 'ok');
    openCategory('wcNearby');
  }

  /* Emergency One-Tap Compass Guidance Mode */
  function stopEmergencySensors() {
    if (emgWatchId !== null && navigator.geolocation) { try { navigator.geolocation.clearWatch(emgWatchId); } catch (e) {} emgWatchId = null; }
    if (window.WCLocate && WCLocate.stopCompass) WCLocate.stopCompass();
    emgCompassOn = false; emgHeading = null;
  }
  function closeEmergency() {
    stopEmergencySensors();
    if (!el.emgSheet) return;
    if (typeof el.emgSheet.close === 'function') { if (el.emgSheet.open) el.emgSheet.close(); }
    else el.emgSheet.removeAttribute('open');
  }
  function updateEmergencyArrow() {
    if (!el.emgArrow || !emgOrigin || !emgCandidates[emgIdx]) return;
    var dest = emgCandidates[emgIdx];
    var brg = bearingDeg(emgOrigin.lat, emgOrigin.lon, dest.lat, dest.lon);
    var deg = emgCompassOn && emgHeading != null ? ((brg - emgHeading + 360) % 360) : brg;
    el.emgArrow.style.transform = 'rotate(' + deg.toFixed(0) + 'deg)';
    if (el.emgDirLabel) {
      el.emgDirLabel.textContent = compassDir(brg) + (emgCompassOn ? (' · ' + nt('compassOn')) : '');
    }
  }
  function renderEmergencyCard() {
    if (!el.emgBody) return;
    el.emgBody.textContent = '';
    if (!emgCandidates.length || !emgOrigin) {
      var emp = document.createElement('p'); emp.className = 'emg-status'; emp.textContent = mt('noPlacesFound');
      el.emgBody.appendChild(emp);
      return;
    }
    var it = emgCandidates[emgIdx];
    var isWalk = it.walkDist != null && isFinite(it.walkDist);
    var distM = isWalk ? it.walkDist : haversine(emgOrigin.lat, emgOrigin.lon, it.lat, it.lon);
    var durS = isWalk && it.walkDur != null ? it.walkDur : (distM / 75) * 60;

    var dial = document.createElement('div'); dial.className = 'emg-dial';
    var arrow = document.createElement('div'); arrow.className = 'emg-arrow'; arrow.textContent = '⬆';
    el.emgArrow = arrow;
    dial.appendChild(arrow);
    el.emgBody.appendChild(dial);

    var distEl = document.createElement('div'); distEl.className = 'emg-dist';
    distEl.textContent = (isWalk ? '🚶 ' : '') + fmtDist(distM) + ' · ~' + fmtDur(durS);
    el.emgBody.appendChild(distEl);

    var dirEl = document.createElement('div'); dirEl.className = 'emg-dir';
    el.emgDirLabel = dirEl;
    el.emgBody.appendChild(dirEl);
    updateEmergencyArrow();

    var nm = document.createElement('h3'); nm.className = 'emg-name'; nm.textContent = it.name;
    el.emgBody.appendChild(nm);

    var meta = document.createElement('div'); meta.className = 'emg-badges';
    if (window.WCNearby) {
      var am = WCNearby.accessBadgeMeta(it.accessClass || 'unknown');
      var ap = document.createElement('span'); ap.className = 'acc-pill ' + am.cls; ap.textContent = am.ico + ' ' + am.text;
      meta.appendChild(ap);
    }
    if (it.level) { var lv = document.createElement('span'); lv.className = 'res-badge'; lv.textContent = '🏢 ' + it.level; meta.appendChild(lv); }
    if (it.gateStatus === 'inside') { var gi = document.createElement('span'); gi.className = 'res-badge'; gi.textContent = '🎫 ' + nt('gateInsideShort'); meta.appendChild(gi); }
    else if (it.gateStatus === 'outside') { var go = document.createElement('span'); go.className = 'res-badge'; go.textContent = '🚶 ' + nt('gateOutsideShort'); meta.appendChild(go); }
    if (it.is24h) { var b24 = document.createElement('span'); b24.className = 'res-badge'; b24.textContent = mt('badge24h'); meta.appendChild(b24); }
    else if (it.hoursConfidence === 'high' && it.hoursState === 'open') { var bo = document.createElement('span'); bo.className = 'res-badge'; bo.textContent = '🟢 ' + nt('hoursStatusOpen'); meta.appendChild(bo); }
    else if (it.hoursConfidence === 'high' && it.hoursState === 'closed') { var bc = document.createElement('span'); bc.className = 'res-badge'; bc.textContent = '🔴 ' + nt('hoursStatusClosed'); meta.appendChild(bc); }
    el.emgBody.appendChild(meta);
    if (it.sub) { var sp = document.createElement('p'); sp.className = 'emg-sub'; sp.textContent = it.sub; el.emgBody.appendChild(sp); }

    var acts = document.createElement('div'); acts.className = 'emg-actions';
    if (window.WCLocate && WCLocate.startCompass && typeof window.DeviceOrientationEvent !== 'undefined') {
      var cmp = document.createElement('button'); cmp.type = 'button'; cmp.className = 'btn ' + (emgCompassOn ? 'btn-solid' : 'btn-line');
      cmp.textContent = '🧭 ' + nt(emgCompassOn ? 'compassOn' : 'compassBtn');
      cmp.addEventListener('click', function () {
        if (emgCompassOn) { WCLocate.stopCompass(); emgCompassOn = false; emgHeading = null; renderEmergencyCard(); return; }
        WCLocate.startCompass(function (h) { emgHeading = h; updateEmergencyArrow(); }).then(function () {
          emgCompassOn = true; renderEmergencyCard();
        }).catch(function () { if (opts && opts.toast) opts.toast(nt('compassNoSensor')); });
      });
      acts.appendChild(cmp);
    }
    var speakBtn = document.createElement('button'); speakBtn.type = 'button'; speakBtn.className = 'btn btn-line';
    speakBtn.textContent = '🔊 ' + nt('urgentAskBtn');
    speakBtn.addEventListener('click', function () {
      if (window.WCSpeech && WCSpeech.say) WCSpeech.say('すみません、トイレはどこですか？');
    });
    acts.appendChild(speakBtn);

    if (emgCandidates.length > 1) {
      var nxt = document.createElement('button'); nxt.type = 'button'; nxt.className = 'btn btn-line';
      nxt.textContent = '⏭ ' + nt('urgentNextBtn') + ' (' + (emgIdx + 1) + '/' + Math.min(emgCandidates.length, 6) + ')';
      nxt.addEventListener('click', function () {
        emgIdx = (emgIdx + 1) % Math.min(emgCandidates.length, 6);
        renderEmergencyCard();
      });
      acts.appendChild(nxt);
    }
    var mapBtn = document.createElement('button'); mapBtn.type = 'button'; mapBtn.className = 'btn btn-line';
    mapBtn.textContent = '🗺️ ' + nt('openMapBtn');
    mapBtn.addEventListener('click', function () { closeEmergency(); openRouteTo(emgOrigin, it, 'walk'); });
    acts.appendChild(mapBtn);

    var gm = document.createElement('a'); gm.className = 'btn btn-solid'; gm.target = '_blank'; gm.rel = 'noopener';
    gm.href = window.WCNearby ? WCNearby.buildGmapsDirectionsUrl(emgOrigin, it, 'walking')
      : ('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(it.lat + ',' + it.lon) + '&travelmode=walking');
    gm.textContent = nt('gmapsDirBtn');
    acts.appendChild(gm);
    el.emgBody.appendChild(acts);
  }

  function openEmergencyMode() {
    if (!el.emgSheet || !el.emgBody) { openCategory('wcNearby'); return; }
    var rid = ++emgReqId;
    stopEmergencySensors();
    emgCandidates = []; emgIdx = 0;
    if (el.emgTitle) el.emgTitle.textContent = '🚨 ' + nt('urgentTitle');
    el.emgBody.textContent = '';
    var ld = document.createElement('p'); ld.className = 'emg-status'; ld.textContent = nt('loading');
    el.emgBody.appendChild(ld);
    if (typeof el.emgSheet.showModal === 'function') { if (!el.emgSheet.open) el.emgSheet.showModal(); }
    else el.emgSheet.setAttribute('open', '');

    var active = getActiveOrigin();
    var orgP = active ? Promise.resolve(active) : requestGpsOnce(false);
    orgP.then(function (origin) {
      if (rid !== emgReqId) return;
      emgOrigin = origin;
      if (!origin.isCustom && navigator.geolocation) {
        emgWatchId = navigator.geolocation.watchPosition(function (p) {
          emgOrigin = { lat: p.coords.latitude, lon: p.coords.longitude, label: mt('originGps'), isCustom: false };
          updateEmergencyArrow();
        }, function () {}, { enableHighAccuracy: true, maximumAge: 4000, timeout: 12000 });
      }
      return searchNearbyWithWalk('wcNearby', origin, function (partial) {
        if (rid !== emgReqId) return;
        var ranked = pv() && pv().rankUrgentCandidates ? pv().rankUrgentCandidates(partial.items || []) : (partial.items || []);
        emgCandidates = ranked;
        if (emgIdx >= emgCandidates.length) emgIdx = 0;
        renderEmergencyCard();
      });
    }).catch(function () {
      if (rid !== emgReqId) return;
      closeEmergency();
      openCategory('wcNearby');
    });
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
    if (el.emgClose) el.emgClose.textContent = mt('mapClose');
    if (el.urgentBtn) el.urgentBtn.textContent = '🚨 ' + nt('urgentBtn');
    renderOriginStatus();
    if (el.sheet.open) {
      if (viewMode === 'list') renderResultsList();
      else if (viewMode === 'route') renderRoutePanel();
      else if (viewMode === 'need-origin') renderNeedOriginPrompt();
      else if (viewMode === 'offline') renderOfflineState();
    }
    if (el.emgSheet && el.emgSheet.open) renderEmergencyCard();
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
      el.body = document.getElementById('map-body-inner');
      el.urgentBtn = document.getElementById('urgent-compass-btn');
      el.emgSheet = document.getElementById('emergency-sheet');
      el.emgTitle = document.getElementById('emg-title');
      el.emgClose = document.getElementById('emg-close');
      el.emgBody = document.getElementById('emg-body');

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
      if (el.urgentBtn) el.urgentBtn.addEventListener('click', openEmergencyMode);
      if (el.emgClose) el.emgClose.addEventListener('click', closeEmergency);
      if (el.emgSheet) {
        el.emgSheet.addEventListener('close', stopEmergencySensors);
        el.emgSheet.addEventListener('click', function (e) { if (e.target === el.emgSheet) closeEmergency(); });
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
    openPinPicker: openPinPicker,
    openEmergencyMode: openEmergencyMode,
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

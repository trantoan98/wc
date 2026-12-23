/* Maps, address geocoding, nearby search (Overpass -> local OSM JSON -> Nominatim) & in-app turn-by-turn directions (Leaflet + OSRM) */
(function () {
  'use strict';

  var LEAFLET_CSS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.css';
  var LEAFLET_JS  = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.js';
  var LEAFLET_JS_FALLBACK = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  var OVERPASS_URLS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter'
  ];
  var NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
  var GSI_URL = 'https://msearch.gsi.go.jp/address-search/AddressSearch';
  var PHOTON_URL = 'https://photon.komoot.io/api/';
  var ZIPCLOUD_URL = 'https://zipcloud.ibsnet.co.jp/api/search';
  var OSRM_FOOT = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/';
  var OSRM_FOOT_TABLE = 'https://routing.openstreetmap.de/routed-foot/table/v1/foot/';
  var OSRM_CAR  = 'https://routing.openstreetmap.de/routed-car/route/v1/driving/';
  var OSRM_CAR_FALLBACK = 'https://router.project-osrm.org/route/v1/driving/';
  var MAX_RESULTS = 15;
  var MAX_CANDIDATES = 25;
  var WALK_TABLE_CAP = 30;
  var CACHE_TTL_MS = 10 * 60 * 1000;
  var OVERPASS_COOLDOWN_MS = 5 * 60 * 1000;

  var CATS = {};
  var quickStations = [];
  var opts = null;
  var originGps = null;
  var originCustom = null;
  var leafletPromise = null;
  var map = null, markersLayer = null, routeLayer = null, gpsDotMarker = null, watchId = null;
  var currentCat = null, currentFallbackUrl = '', allCandidates = [], currentResults = [], currentRadius = 0, currentRadiusIdx = 0, selectedIdx = -1;
  var activeFilter = 'all', activeClassFilter = 'all', walkSortState = 'idle', lastApiState = null; // idle | loading | walk | straight
  var viewMode = 'list', currentRouteDest = null, currentRouteOrigin = null, travelMode = 'walk';
  var lastRouteData = null, lastRouteStraight = false;
  var searchReqId = 0, routeReqId = 0, walkReqId = 0;
  var searchCache = Object.create(null), inflightSearch = Object.create(null), overpassDownUntil = Object.create(null);
  var routeCache = Object.create(null), walkCache = Object.create(null), markerRefs = [];
  var el = {};

  function mt(key, vars) {
    var s = (opts && opts.trSection('map', key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', String(vars[k])); });
    return s;
  }
  function haversine(lat1, lon1, lat2, lon2) {
    var R = 6371000, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  function bearingDeg(lat1, lon1, lat2, lon2) {
    var rad = Math.PI / 180, dLon = (lon2 - lon1) * rad;
    var y = Math.sin(dLon) * Math.cos(lat2 * rad);
    var x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos(dLon);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  function compassDir(deg) {
    var keys = ['dirN', 'dirNE', 'dirE', 'dirSE', 'dirS', 'dirSW', 'dirW', 'dirNW'];
    return mt(keys[Math.round(deg / 45) % 8]);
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

  function fetchWithTimeout(url, fetchOpts, timeoutMs) {
    if (typeof AbortController !== 'function') return fetch(url, fetchOpts);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs);
    return fetch(url, Object.assign({}, fetchOpts || {}, { signal: ctrl.signal }))
      .then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise(function (resolve, reject) {
      if (!document.getElementById('leaflet-css')) {
        var link = document.createElement('link'); link.id = 'leaflet-css'; link.rel = 'stylesheet'; link.href = LEAFLET_CSS;
        document.head.appendChild(link);
      }
      function loadScript(src, fallback) {
        var s = document.createElement('script'); s.src = src; s.async = true;
        s.onload = function () { if (window.L) resolve(window.L); else reject(new Error('Leaflet missing')); };
        s.onerror = function () { if (fallback) loadScript(fallback, null); else { leafletPromise = null; reject(new Error('Leaflet load error')); } };
        document.head.appendChild(s);
      }
      loadScript(LEAFLET_JS, LEAFLET_JS_FALLBACK);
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
      txt.textContent = '🎯 ' + WCLocate.formatAccuracyText(originGps.acc, function (k) { return opts.trSection('nearby', k); });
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
      pinBtn.textContent = opts.trSection('nearby', 'pinPickBtn');
      pinBtn.addEventListener('click', function () { openPinPicker(); });
      el.originStatus.appendChild(pinBtn);

      var ipBtn = document.createElement('button'); ipBtn.type = 'button'; ipBtn.className = 'origin-save-btn';
      ipBtn.textContent = opts.trSection('nearby', 'ipLocBtn');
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
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    var use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#i-close');
    svg.appendChild(use);
    return svg;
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

  function inJapan(lat, lon) { return lat >= 20 && lat <= 46 && lon >= 122 && lon <= 154; }

  function fetchZipcloud(zip) {
    if (!zip) return Promise.resolve(null);
    return fetchWithTimeout(ZIPCLOUD_URL + '?zipcode=' + encodeURIComponent(zip), null, 4500)
      .then(function (r) { if (!r.ok) return null; return r.json(); })
      .then(function (j) {
        if (!j || !Array.isArray(j.results) || !j.results[0]) return null;
        var a = j.results[0];
        return [a.address1, a.address2, a.address3].filter(Boolean).join('');
      })
      .catch(function () { return null; });
  }

  function geocodeNominatim(q, langPref) {
    var url = NOMINATIM_URL + '?format=jsonv2&limit=6&countrycodes=jp&addressdetails=1&accept-language=' + encodeURIComponent(langPref) + '&q=' + encodeURIComponent(q);
    return fetchWithTimeout(url, null, 6500)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (rows) {
        if (!Array.isArray(rows)) return [];
        return rows.map(function (row) {
          var parts = String(row.display_name || '').split(',').map(function (p) { return p.trim(); }).filter(Boolean);
          var title = cleanName(row.name || parts[0]);
          var sub = parts.slice(row.name && parts[0] === row.name ? 1 : 0, 5).join(', ');
          var isStation = row.type === 'station' || row.type === 'train_station' || row.category === 'railway' || /駅$/.test(title);
          return { lat: parseFloat(row.lat), lon: parseFloat(row.lon), title: title, sub: sub, source: 'nom', isStation: isStation, importance: row.importance || 0.3 };
        }).filter(function (x) { return isFinite(x.lat) && isFinite(x.lon); });
      })
      .catch(function () { return []; });
  }

  function geocodeGsi(q) {
    var url = GSI_URL + '?q=' + encodeURIComponent(q);
    return fetchWithTimeout(url, null, 6000)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (rows) {
        if (!Array.isArray(rows)) return [];
        return rows.slice(0, 8).map(function (f) {
          var c = f.geometry && f.geometry.coordinates;
          var title = cleanName((f.properties && f.properties.title) || '');
          if (!c || c.length < 2 || !title) return null;
          return { lat: Number(c[1]), lon: Number(c[0]), title: title, sub: 'Japan (GSI)', source: 'gsi', isStation: /駅$/.test(title), importance: /駅$/.test(title) ? 0.78 : 0.6 };
        }).filter(Boolean);
      })
      .catch(function () { return []; });
  }

  function geocodePhoton(q) {
    var url = PHOTON_URL + '?limit=6&bbox=122.9,24.0,153.9,45.6&q=' + encodeURIComponent(q);
    return fetchWithTimeout(url, null, 5500)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (json) {
        if (!json || !Array.isArray(json.features)) return [];
        return json.features.map(function (f) {
          var c = f.geometry && f.geometry.coordinates, p = f.properties || {};
          if (!c || c.length < 2) return null;
          if (p.countrycode && String(p.countrycode).toUpperCase() !== 'JP') return null;
          var title = cleanName(p.name || p.street || p.city || '');
          var sub = [p.district || p.locality, p.city, p.state].filter(Boolean).join(', ');
          if (!title) return null;
          var isStation = p.osm_value === 'station' || p.osm_key === 'railway' || /駅$/.test(title);
          return { lat: Number(c[1]), lon: Number(c[0]), title: title, sub: sub, source: 'pho', isStation: isStation, importance: isStation ? 0.55 : 0.25 };
        }).filter(Boolean);
      })
      .catch(function () { return []; });
  }

  function rankAndDedupeGeo(items, wantStation, refGps) {
    var jpItems = items.filter(function (x) { return inJapan(x.lat, x.lon); });
    var pool = jpItems.length ? jpItems : items;
    var hasPrimary = pool.some(function (x) { return x.source === 'gsi' || x.source === 'nom'; });
    pool.forEach(function (it) {
      var sc = (it.importance || 0) * 10;
      if (it.source === 'gsi') sc += 3.5;
      else if (it.source === 'nom') sc += 2.2;
      else if (hasPrimary) sc -= 3.0;
      if (wantStation && it.isStation) sc += 5.5;
      if (it.sub && it.sub !== 'Japan (GSI)') sc += 0.5;
      if (refGps) {
        var km = haversine(refGps.lat, refGps.lon, it.lat, it.lon) / 1000;
        if (km < 5) sc += 2.2;
        else if (km < 25) sc += 1.2;
      }
      it._score = sc;
    });
    pool.sort(function (a, b) { return b._score - a._score; });
    var out = [];
    for (var i = 0; i < pool.length && out.length < 7; i++) {
      var cur = pool[i], dupIdx = -1;
      for (var j = 0; j < out.length; j++) {
        if (haversine(cur.lat, cur.lon, out[j].lat, out[j].lon) < 120) { dupIdx = j; break; }
      }
      if (dupIdx < 0) out.push(cur);
      else if (out[dupIdx].sub === 'Japan (GSI)' && cur.sub && cur.sub !== 'Japan (GSI)') out[dupIdx].sub = cur.sub;
    }
    return out;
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
        var cLbl = opts.trSection('nearby', 'coordsLabel') + ' (' + parsedCoords.lat.toFixed(4) + ', ' + parsedCoords.lon.toFixed(4) + ')';
        selectCustomAddress({ lat: parsedCoords.lat, lon: parsedCoords.lon, title: cLbl, sub: '' }, searchOpts);
        return;
      }
    }
    listBox.hidden = true; listBox.textContent = '';
    msgBox.textContent = mt('searchingAddr'); msgBox.hidden = false;
    if (navigator.onLine === false) { msgBox.textContent = mt('offlineMapMsg'); return; }

    if (el.addrSearchBtn) el.addrSearchBtn.classList.add('is-loading');
    var langPref = ((opts.getLangMeta() && opts.getLangMeta().geoLang) || 'en') + ',ja,en';
    var jp = window.WCJpAddr;
    var variants = jp ? jp.buildQueryVariants(raw) : { normalized: raw, postalCode: null, nominatim: [raw], gsi: [raw], photon: [raw] };
    var wantStation = /(駅|えき|エキ|\bstation\b|\beki\b)/i.test(variants.normalized);

    (variants.postalCode ? fetchZipcloud(variants.postalCode) : Promise.resolve(null)).then(function (zipAddr) {
      var tasks = [];
      if (zipAddr) {
        tasks.push(geocodeGsi(zipAddr));
        tasks.push(geocodeNominatim(zipAddr, langPref));
      }
      variants.gsi.slice(0, 2).forEach(function (vq) { tasks.push(geocodeGsi(vq)); });
      variants.nominatim.slice(0, 3).forEach(function (vq) { tasks.push(geocodeNominatim(vq, langPref)); });

      return Promise.all(tasks).then(function (sets) {
        var all = [];
        sets.forEach(function (s) { if (Array.isArray(s)) all = all.concat(s); });
        if (all.length >= 2) return all;
        var extra = [];
        variants.gsi.slice(2).forEach(function (vq) { extra.push(geocodeGsi(vq)); });
        variants.nominatim.slice(3).forEach(function (vq) { extra.push(geocodeNominatim(vq, langPref)); });
        if (variants.photon[0]) extra.push(geocodePhoton(variants.photon[0]));
        if (!extra.length) return all;
        return Promise.all(extra).then(function (exSets) {
          exSets.forEach(function (s) { if (Array.isArray(s)) all = all.concat(s); });
          return all;
        });
      });
    }).then(function (all) {
      var rows = rankAndDedupeGeo(all, wantStation, originGps);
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

  function effectiveDist(it) {
    return it.walkDist != null && isFinite(it.walkDist) ? it.walkDist : it.dist;
  }
  function sortItemsNearest(items) {
    items.sort(function (a, b) {
      var diff = effectiveDist(a) - effectiveDist(b);
      return diff !== 0 ? diff : (a.dist - b.dist);
    });
    return items;
  }
  function attachFreshMetrics(rawItems, lat, lon) {
    return rawItems.map(function (it) {
      var d = haversine(lat, lon, it.lat, it.lon);
      return {
        name: it.name,
        sub: it.sub || '',
        lat: it.lat,
        lon: it.lon,
        badges: it.badges ? it.badges.slice() : [],
        is24h: !!it.is24h,
        openingHours: it.openingHours || '',
        feeStatus: it.feeStatus || 'unknown',
        feeCharge: it.feeCharge || '',
        wheelchairStatus: it.wheelchairStatus || (it.isWheelchair ? 'yes' : 'unknown'),
        isWheelchair: !!it.isWheelchair || it.wheelchairStatus === 'yes',
        isMale: !!it.isMale,
        isFemale: !!it.isFemale,
        isUnisex: !!it.isUnisex,
        hasIndoorToilet: !!it.hasIndoorToilet,
        isNamed: !!it.isNamed,
        accessClass: it.accessClass || 'unknown',
        dataSource: it.dataSource || 'unknown',
        dist: d,
        dirDeg: bearingDeg(lat, lon, it.lat, it.lon),
        walkDist: null,
        walkDur: null
      };
    });
  }
  function itemRichness(it) {
    var accBonus = it.accessClass === 'public' ? 3 : (it.accessClass === 'customers' ? 2 : 0);
    var srcBonus = it.dataSource === 'overpass' ? 4 : (it.dataSource === 'nominatim' ? 1 : 0);
    var metaBonus = (it.feeStatus && it.feeStatus !== 'unknown' ? 1 : 0) +
      (it.openingHours ? 1 : 0) +
      (it.wheelchairStatus && it.wheelchairStatus !== 'unknown' ? 1 : 0) +
      (it.isMale || it.isFemale || it.isUnisex ? 1 : 0);
    return (it.isNamed ? 4 : 0) + (it.sub ? 2 : 0) + (it.badges ? it.badges.length : 0) + accBonus + srcBonus + metaBonus;
  }
  function dedupeAndSort(items, limit) {
    items.sort(function (a, b) { return a.dist - b.dist; });
    var out = [];
    var cap = limit || MAX_CANDIDATES;
    for (var i = 0; i < items.length; i++) {
      var cur = items[i], dupIdx = -1;
      for (var j = 0; j < out.length; j++) {
        var d = haversine(cur.lat, cur.lon, out[j].lat, out[j].lon);
        if (d < 15 || (cur.isNamed && out[j].isNamed && cur.name === out[j].name && d < 35)) { dupIdx = j; break; }
      }
      if (dupIdx < 0) {
        if (out.length < cap) out.push(cur);
      } else if (itemRichness(cur) > itemRichness(out[dupIdx])) {
        var keepDist = Math.min(cur.dist, out[dupIdx].dist);
        cur.dist = keepDist;
        out[dupIdx] = cur;
      }
    }
    out.sort(function (a, b) { return a.dist - b.dist; });
    return out.slice(0, cap);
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

  function fallbackPlaceName(catKey, tags) {
    var t = tags || {};
    if (catKey === 'konbini' || (catKey === 'wcNearby' && t.shop === 'convenience')) {
      return (opts && opts.trSection('nearby', 'tabKonbini')) || opts.trCore('convenience') || mt('unnamedPlace');
    }
    if (catKey === 'wcNearby') {
      if (t.shop === 'supermarket') return opts.trCore('supermarket') || 'Supermarket';
      if (t.amenity === 'cafe') return 'Cafe';
      if (t.amenity === 'restaurant' || t.amenity === 'fast_food') return 'Restaurant';
      return 'WC';
    }
    return opts.trCore(CATS[catKey].labelKey) || mt('unnamedPlace');
  }

  function formatOverpassItem(elItem, catKey) {
    var t = elItem.tags || {};
    var iLat = elItem.lat != null ? elItem.lat : (elItem.center && elItem.center.lat);
    var iLon = elItem.lon != null ? elItem.lon : (elItem.center && elItem.center.lon);
    if (iLat == null || iLon == null) return null;
    var rawName = cleanName(t.name || t['name:en'] || t.brand || t['brand:en'] || '');
    var name = rawName || fallbackPlaceName(catKey, t);
    var addrFull = cleanName(t['addr:full'] || '');
    var addrParts = [t['addr:province'], t['addr:city'], t['addr:suburb'] || t['addr:neighbourhood'] || t['addr:quarter'], t['addr:block_number'], t['addr:street'], t['addr:housenumber']].filter(Boolean);
    var subText = addrFull || cleanName(addrParts.slice(0, 4).join(', ')) || cleanName([t.branch, t.operator].filter(Boolean).join(', '));
    var badges = [];
    var openingHours = cleanName(t.opening_hours || '');
    var is24h = openingHours === '24/7';
    var wcRaw = String(t['toilets:wheelchair'] || t.wheelchair || '').trim().toLowerCase();
    var wheelchairStatus = (wcRaw === 'yes' || wcRaw === 'limited' || wcRaw === 'no') ? wcRaw : 'unknown';
    var isWheelchair = wheelchairStatus === 'yes';
    var feeRaw = String(t['toilets:fee'] || t.fee || '').trim().toLowerCase();
    var feeStatus = feeRaw === 'no' ? 'free' : (feeRaw === 'yes' ? 'paid' : 'unknown');
    var feeCharge = cleanName(t['toilets:charge'] || t.charge || '');
    var hasIndoorToilet = t.amenity !== 'toilets' && (String(t.toilets || '').toLowerCase() === 'yes' || !!t['toilets:access']);
    var isMale = String(t.male || '').toLowerCase() === 'yes' || String(t['toilets:male'] || '').toLowerCase() === 'yes';
    var isFemale = String(t.female || '').toLowerCase() === 'yes' || String(t['toilets:female'] || '').toLowerCase() === 'yes';
    var isUnisex = String(t.unisex || '').toLowerCase() === 'yes' || String(t['toilets:unisex'] || '').toLowerCase() === 'yes' ||
      String(t.multipurpose || '').toLowerCase() === 'yes' ||
      /(多目的|だれでも|みんなの|ユニバーサル|multipurpose)/i.test(rawName + ' ' + String(t.description || '')) ||
      String(t['toilets:ostomate'] || '').toLowerCase() === 'yes' ||
      (isWheelchair && (String(t.changing_table || '').toLowerCase() === 'yes' || String(t.diaper || '').toLowerCase() === 'yes' || String(t['toilets:changing_table'] || '').toLowerCase() === 'yes'));
    if (hasIndoorToilet) badges.push('🚻 ' + opts.trSection('nearby', 'indoorWcBadge'));
    if (is24h) badges.push(mt('badge24h'));
    if (isWheelchair) badges.push(mt('badgeWheelchair'));
    if (feeStatus === 'free') badges.push(mt('badgeFree'));
    var accessClass = window.WCNearby ? WCNearby.classifyToilet({ tags: t, catKey: catKey }) : 'unknown';
    return {
      name: name, isNamed: !!rawName, sub: subText, lat: iLat, lon: iLon,
      badges: badges, is24h: is24h, openingHours: openingHours,
      feeStatus: feeStatus, feeCharge: feeCharge,
      wheelchairStatus: wheelchairStatus, isWheelchair: isWheelchair,
      isMale: isMale, isFemale: isFemale, isUnisex: isUnisex,
      hasIndoorToilet: hasIndoorToilet,
      accessClass: accessClass, dataSource: 'overpass'
    };
  }

  function queryOverpass(catKey, lat, lon, radius) {
    var cat = CATS[catKey];
    var q;
    if (cat.unionSplit && cat.ov.length >= 5) {
      q = '[out:json][timeout:8];' +
        '(' + cat.ov[0] + '(around:' + radius + ',' + lat + ',' + lon + ');)->.t;.t out center 160;' +
        '(' + cat.ov[1] + '(around:' + radius + ',' + lat + ',' + lon + ');' + cat.ov[2] + '(around:' + radius + ',' + lat + ',' + lon + ');)->.i;.i out center 120;' +
        '(' + cat.ov[3] + '(around:' + radius + ',' + lat + ',' + lon + ');)->.s;.s out center 80;' +
        '(' + cat.ov[4] + '(around:' + radius + ',' + lat + ',' + lon + ');)->.r;.r out center 40;';
    } else if (cat.unionSplit && cat.ov.length === 3) {
      q = '[out:json][timeout:8];' +
        '(' + cat.ov[0] + '(around:' + radius + ',' + lat + ',' + lon + ');)->.t;.t out center 180;' +
        '(' + cat.ov[1] + '(around:' + radius + ',' + lat + ',' + lon + ');)->.s;.s out center 80;' +
        '(' + cat.ov[2] + '(around:' + radius + ',' + lat + ',' + lon + ');)->.r;.r out center 40;';
    } else {
      var parts = cat.ov.map(function (sel) { return sel + '(around:' + radius + ',' + lat + ',' + lon + ');'; }).join('');
      q = '[out:json][timeout:6];(' + parts + ');out center 250;';
    }
    var body = 'data=' + encodeURIComponent(q);
    var now = Date.now();
    var eps = OVERPASS_URLS.filter(function (ep) { return !overpassDownUntil[ep] || overpassDownUntil[ep] <= now; });
    if (!eps.length) {
      return Promise.resolve({ items: [], ok: false, rateLimited: false, overloaded: true });
    }
    var idx = 0, rateLimited = false, overloaded = false;
    function tryNext() {
      if (idx >= eps.length) {
        return Promise.resolve({ items: [], ok: false, rateLimited: rateLimited, overloaded: overloaded || true });
      }
      var ep = eps[idx++];
      return fetchWithTimeout(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: body }, 2400)
        .then(function (r) {
          if (r.status === 429) { rateLimited = true; overpassDownUntil[ep] = Date.now() + OVERPASS_COOLDOWN_MS; throw new Error('429'); }
          if (!r.ok) { if (r.status >= 500) overloaded = true; overpassDownUntil[ep] = Date.now() + OVERPASS_COOLDOWN_MS; throw new Error(String(r.status)); }
          return r.json();
        })
        .then(function (json) {
          if (!json || !Array.isArray(json.elements)) { overloaded = true; overpassDownUntil[ep] = Date.now() + OVERPASS_COOLDOWN_MS; throw new Error('bad json'); }
          var list = []; json.elements.forEach(function (it) { var m = formatOverpassItem(it, catKey); if (m) list.push(m); });
          return { items: list, ok: true, rateLimited: false, overloaded: false };
        })
        .catch(function () {
          overloaded = true;
          overpassDownUntil[ep] = Date.now() + OVERPASS_COOLDOWN_MS;
          return tryNext();
        });
    }
    return tryNext();
  }

  function fetchNomQuery(qStr, catKey, lat, lon, radius, langPref) {
    var dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
    var vb = [(lon - dLon).toFixed(5), (lat + dLat).toFixed(5), (lon + dLon).toFixed(5), (lat - dLat).toFixed(5)].join(',');
    var url = NOMINATIM_URL + '?format=jsonv2&limit=50&bounded=1&addressdetails=1&viewbox=' + vb + '&accept-language=' + encodeURIComponent(langPref) + '&q=' + encodeURIComponent(qStr);
    return fetchWithTimeout(url, null, 6500)
      .then(function (r) {
        if (r.status === 429) return { items: [], ok: false, rateLimited: true, overloaded: true };
        if (!r.ok) return { items: [], ok: false, rateLimited: false, overloaded: r.status >= 500 };
        return r.json().then(function (rows) {
          if (!Array.isArray(rows)) return { items: [], ok: false, rateLimited: false, overloaded: true };
          var acc = window.WCNearby ? WCNearby.classifyToilet({ catKey: catKey }) : 'unknown';
          var mapped = rows.map(function (row) {
            var rLat = parseFloat(row.lat), rLon = parseFloat(row.lon), addr = row.address || {};
            var rawName = cleanName(row.name || '');
            return {
              name: rawName || fallbackPlaceName(catKey),
              isNamed: !!rawName,
              sub: cleanName([addr.road, addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district].filter(Boolean).join(', ')),
              lat: rLat, lon: rLon, badges: [], is24h: false, openingHours: '',
              feeStatus: 'unknown', feeCharge: '',
              wheelchairStatus: 'unknown', isWheelchair: false,
              isMale: false, isFemale: false, isUnisex: false,
              accessClass: acc, dataSource: 'nominatim'
            };
          });
          return { items: mapped, ok: true, rateLimited: false, overloaded: false };
        });
      })
      .catch(function () { return { items: [], ok: false, rateLimited: false, overloaded: true }; });
  }

  function queryNominatimPlaces(catKey, lat, lon, radius) {
    // Do not fall back to unfiltered [amenity=toilets] for specialized WC categories (would mislabel ordinary toilets).
    if (catKey === 'wheelchairToilet' || catKey === 'babyToilet' || catKey === 'toilet24h' || catKey === 'ostomateToilet') {
      return Promise.resolve({ items: [], ok: true, rateLimited: false, overloaded: false });
    }
    var cat = CATS[catKey];
    var langPref = ((opts.getLangMeta() && opts.getLangMeta().geoLang) || 'en') + ',ja,en';
    return fetchNomQuery(cat.nom, catKey, lat, lon, radius, langPref).then(function (res) {
      if (res.items.length || res.rateLimited || !cat.ja || cat.nom === cat.ja) return res;
      if (catKey === 'konbini' || catKey === 'gasStation' || catKey === 'atm' || catKey === 'parking') {
        return fetchNomQuery(cat.ja, catKey, lat, lon, radius, langPref);
      }
      return res;
    });
  }

  function fetchWalkTable(origin, candidates) {
    if (navigator.onLine === false || !candidates.length) return Promise.resolve(null);
    var subset = candidates.slice(0, WALK_TABLE_CAP);
    var key = origin.lat.toFixed(4) + ',' + origin.lon.toFixed(4) + '|' + subset.map(function (c) { return c.lat.toFixed(4) + ',' + c.lon.toFixed(4); }).join(';');
    if (walkCache[key]) return Promise.resolve(walkCache[key]);
    var coords = [origin.lon.toFixed(6) + ',' + origin.lat.toFixed(6)]
      .concat(subset.map(function (c) { return c.lon.toFixed(6) + ',' + c.lat.toFixed(6); })).join(';');
    var url = OSRM_FOOT_TABLE + coords + '?sources=0&annotations=distance,duration';
    return fetchWithTimeout(url, null, 4500)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (json) {
        if (!json || json.code !== 'Ok' || !json.distances || !json.distances[0] || !json.durations || !json.durations[0]) throw new Error('bad table');
        var out = { dists: json.distances[0].slice(1), durs: json.durations[0].slice(1) };
        walkCache[key] = out;
        return out;
      });
  }

  function mergeNearbyCandidates(catKey, items) {
    if (catKey !== 'wcNearby') return dedupeAndSort(items, MAX_CANDIDATES);
    var pool = dedupeAndSort(items, 60);
    var out = pool.slice(0, MAX_CANDIDATES);
    var custCount = 0;
    for (var i = 0; i < out.length; i++) if (out[i].accessClass === 'customers') custCount++;
    if (custCount < 10) {
      for (var j = MAX_CANDIDATES; j < pool.length && custCount < 10 && out.length < WALK_TABLE_CAP; j++) {
        if (pool[j].accessClass === 'customers') {
          out.push(pool[j]);
          custCount++;
        }
      }
      out.sort(function (a, b) { return a.dist - b.dist; });
    }
    return out;
  }

  function findNearby(catKey, lat, lon, startRadiusIdx) {
    var cat = CATS[catKey], radii = cat.radii || [1200, 3000, 8000];
    function queryLocalFallback(r) {
      if (!cat.local || !opts.findLocalToilets) return Promise.resolve([]);
      return opts.findLocalToilets(cat.local, lat, lon, r, MAX_CANDIDATES).then(function (rows) {
        return rows.map(function (row) {
          var fl = String(row.flags || '');
          var badges = [];
          var openingHours = cleanName(row.hours || '');
          var is24h = openingHours === '24/7';
          var isWheelchair = fl.indexOf('w') >= 0;
          var feeStatus = fl.indexOf('f') >= 0 ? 'free' : (fl.indexOf('x') >= 0 ? 'paid' : 'unknown');
          var isMale = fl.indexOf('m') >= 0;
          var isFemale = fl.indexOf('e') >= 0;
          var isUnisex = fl.indexOf('u') >= 0 || fl.indexOf('o') >= 0 || (isWheelchair && fl.indexOf('b') >= 0);
          var hasIndoorToilet = fl.indexOf('i') >= 0;
          if (hasIndoorToilet) badges.push('🚻 ' + opts.trSection('nearby', 'indoorWcBadge'));
          if (is24h) badges.push(mt('badge24h'));
          if (isWheelchair) badges.push(mt('badgeWheelchair'));
          if (feeStatus === 'free') badges.push(mt('badgeFree'));
          var rawName = cleanName(row.name || '');
          var accessClass = window.WCNearby ? WCNearby.classifyToilet({ flags: fl, catKey: catKey }) : 'unknown';
          return {
            name: rawName || fallbackPlaceName(catKey), isNamed: !!rawName, sub: '',
            lat: row.lat, lon: row.lon, badges: badges,
            is24h: is24h, openingHours: openingHours,
            feeStatus: feeStatus, feeCharge: '',
            wheelchairStatus: isWheelchair ? 'yes' : 'unknown', isWheelchair: isWheelchair,
            isMale: isMale, isFemale: isFemale, isUnisex: isUnisex,
            hasIndoorToilet: hasIndoorToilet,
            accessClass: accessClass, dataSource: 'local'
          };
        });
      }).catch(function () { return []; });
    }
    function cacheItems(cacheKey, list, apiState) {
      searchCache[cacheKey] = {
        ts: Date.now(),
        apiState: apiState,
        items: list.map(function (it) {
          return {
            name: it.name, isNamed: it.isNamed, sub: it.sub, lat: it.lat, lon: it.lon,
            badges: it.badges, is24h: it.is24h, openingHours: it.openingHours || '',
            feeStatus: it.feeStatus || 'unknown', feeCharge: it.feeCharge || '',
            wheelchairStatus: it.wheelchairStatus || 'unknown', isWheelchair: !!it.isWheelchair,
            isMale: !!it.isMale, isFemale: !!it.isFemale, isUnisex: !!it.isUnisex,
            hasIndoorToilet: !!it.hasIndoorToilet,
            accessClass: it.accessClass, dataSource: it.dataSource || 'unknown'
          };
        })
      };
    }
    function tryRadiusIdx(idx) {
      var r = radii[Math.min(idx, radii.length - 1)];
      var cacheKey = catKey + ':' + lat.toFixed(3) + ',' + lon.toFixed(3) + ':' + r;
      var cached = searchCache[cacheKey];
      if (cached && cached.ts && (Date.now() - cached.ts) < CACHE_TTL_MS) {
        var fresh = mergeNearbyCandidates(catKey, attachFreshMetrics(cached.items, lat, lon));
        return Promise.resolve({ items: fresh, radius: r, radiusIdx: idx, apiState: cached.apiState || null });
      }
      if (navigator.onLine === false) {
        return queryLocalFallback(r).then(function (localRows) {
          var sorted = mergeNearbyCandidates(catKey, attachFreshMetrics(localRows, lat, lon));
          return { items: sorted, radius: r, radiusIdx: idx, apiState: { rateLimited: false, overloaded: false, hadLiveOverpass: false } };
        });
      }
      if (inflightSearch[cacheKey]) {
        return inflightSearch[cacheKey].then(function (res) {
          return { items: mergeNearbyCandidates(catKey, attachFreshMetrics(res.items, lat, lon)), radius: res.radius, radiusIdx: res.radiusIdx, apiState: res.apiState };
        });
      }
      var ovP = queryOverpass(catKey, lat, lon, r);
      var locP = cat.local ? queryLocalFallback(r) : Promise.resolve([]);
      // Always fetch Nominatim convenience stores in parallel for konbini and wcNearby so slow/blocked Overpass or dense local toilets never hide nearby konbini.
      var nomKonbiniP = (catKey === 'konbini' || catKey === 'wcNearby')
        ? queryNominatimPlaces('konbini', lat, lon, r)
        : Promise.resolve({ items: [], ok: true, rateLimited: false, overloaded: false });

      var p = Promise.all([ovP, locP, nomKonbiniP]).then(function (triple) {
        var ovRes = triple[0], locRows = triple[1], nkRes = triple[2];
        var apiState = {
          rateLimited: !!(ovRes.rateLimited || nkRes.rateLimited),
          overloaded: !!(ovRes.overloaded || nkRes.overloaded),
          hadLiveOverpass: !!(ovRes.ok && ovRes.items.length)
        };
        var combined = ovRes.items.concat(locRows).concat(nkRes.items);
        var merged = mergeNearbyCandidates(catKey, attachFreshMetrics(combined, lat, lon));
        var hasKonbiniOrEnough = catKey === 'konbini' ? merged.length >= 1 : merged.length >= 3;
        if (hasKonbiniOrEnough) {
          cacheItems(cacheKey, merged, apiState);
          return { items: merged, radius: r, radiusIdx: idx, apiState: apiState };
        }
        if (catKey === 'konbini' || apiState.rateLimited) {
          return { items: merged, radius: r, radiusIdx: idx, apiState: apiState };
        }
        return queryNominatimPlaces(catKey, lat, lon, r).then(function (nomRes) {
          apiState.rateLimited = apiState.rateLimited || !!nomRes.rateLimited;
          apiState.overloaded = apiState.overloaded || !!nomRes.overloaded;
          var finalMerged = mergeNearbyCandidates(catKey, attachFreshMetrics(combined.concat(nomRes.items), lat, lon));
          if (finalMerged.length) cacheItems(cacheKey, finalMerged, apiState);
          return { items: finalMerged, radius: r, radiusIdx: idx, apiState: apiState };
        });
      });
      inflightSearch[cacheKey] = p;
      p.then(function () { delete inflightSearch[cacheKey]; }, function () { delete inflightSearch[cacheKey]; });
      return p;
    }
    var initial = startRadiusIdx != null ? startRadiusIdx : 0;
    function step(idx) {
      return tryRadiusIdx(idx).then(function (res) {
        if (res.apiState && res.apiState.rateLimited) return res;
        if (res.items.length >= 5 || idx >= radii.length - 1 || startRadiusIdx != null) return res;
        return step(idx + 1);
      });
    }
    return step(initial);
  }

  var compassActive = false, pinClickHandler = null, pickedCoords = null, pinMarker = null;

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
      var lbl = opts.trSection('nearby', 'ipLocLabel') + (res.city ? (' · ' + res.city) : '');
      setCustomOrigin({ lat: res.lat, lon: res.lon, label: lbl, sub: '' });
      if (opts && opts.toast) opts.toast(lbl, 'ok');
    }).catch(function () {
      showAddrMsg(opts.trSection('nearby', 'ipLocError'));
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
    el.sheetTitle.textContent = opts.trSection('nearby', 'pinPickBtn');
    el.sheetSub.textContent = lat0.toFixed(4) + ', ' + lon0.toFixed(4);
    el.body.textContent = '';
    var box = document.createElement('div'); box.className = 'sheet-prompt';
    var p = document.createElement('p'); p.textContent = opts.trSection('nearby', 'pinPickHint');
    var useBtn = document.createElement('button'); useBtn.type = 'button'; useBtn.className = 'btn btn-solid';
    useBtn.textContent = '📍 ' + opts.trSection('nearby', 'pinPickUseBtn');
    useBtn.addEventListener('click', function () {
      var c = pickedCoords || { lat: lat0, lon: lon0 };
      var lbl = opts.trSection('nearby', 'coordsLabel') + ' (' + c.lat.toFixed(4) + ', ' + c.lon.toFixed(4) + ')';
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
      pBtn.textContent = opts.trSection('nearby', 'pinPickBtn');
      pBtn.addEventListener('click', openPinPicker);
      var iBtn = document.createElement('button'); iBtn.type = 'button'; iBtn.className = 'btn btn-line nearby-map-btn';
      iBtn.textContent = opts.trSection('nearby', 'ipLocBtn');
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
    return sortItemsNearest(list).slice(0, MAX_RESULTS);
  }

  function formatItemDistMeta(it) {
    var isWalk = it.walkDist != null && isFinite(it.walkDist);
    var distM = isWalk ? it.walkDist : it.dist;
    var durSec = isWalk && it.walkDur != null && isFinite(it.walkDur) ? it.walkDur : (distM / 75) * 60;
    var dir = compassDir(it.dirDeg != null ? it.dirDeg : 0);
    return (isWalk ? '🚶 ' : '') + fmtDist(distM) + ' · ~' + fmtDur(durSec) + (isWalk ? ' ' + mt('walkDistTag') : '') + ' · ' + dir;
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
    var ntNearby = function (k) { return opts.trSection('nearby', k); };

    if (!allCandidates.length) {
      var empty = document.createElement('div'); empty.className = 'sheet-empty';
      var p = document.createElement('p'); p.textContent = apiBusy ? ntNearby('apiOverloaded') : mt('noPlacesFound');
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
        { id: 'all', label: ntNearby('classAll') + ' (' + allCandidates.length + ')' },
        { id: 'public', label: '🟢 ' + ntNearby('classPublicShort') + ' (' + cPub + ')' },
        { id: 'customers', label: '🟠 ' + ntNearby('classCustomersShort') + ' (' + cCus + ')' },
        { id: 'unknown', label: '⚪ ' + ntNearby('classUnknownShort') + ' (' + cUnk + ')' }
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
        b.textContent = (wf.ico ? wf.ico + ' ' : '') + ntNearby(wf.key) + ' (' + cnt + ')';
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
    if (apiBusy && (!lastApiState || !lastApiState.hadLiveOverpass)) sortNote += ' · ' + ntNearby('apiPartialNote');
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
        info.appendChild(WCNearby.buildMetaList(it, isWcCat, ntNearby, fmtDist, fmtDur, compassDir(it.dirDeg != null ? it.dirDeg : 0)));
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

  function fetchOsrm(origin, dest, mode) {
    var cacheKey = mode + ':' + origin.lat.toFixed(4) + ',' + origin.lon.toFixed(4) + '->' + dest.lat.toFixed(4) + ',' + dest.lon.toFixed(4);
    if (routeCache[cacheKey]) return Promise.resolve(routeCache[cacheKey]);
    var coords = origin.lon.toFixed(6) + ',' + origin.lat.toFixed(6) + ';' + dest.lon.toFixed(6) + ',' + dest.lat.toFixed(6);
    var suffix = '?overview=full&geometries=geojson&steps=true';
    var url = (mode === 'drive' ? OSRM_CAR : OSRM_FOOT) + coords + suffix;
    function parse(json) { if (!json || json.code !== 'Ok' || !json.routes || !json.routes[0]) throw new Error('no route'); return json.routes[0]; }
    return fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 8500)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(parse)
      .catch(function (err) {
        if (mode !== 'drive') throw err;
        return fetchWithTimeout(OSRM_CAR_FALLBACK + coords + suffix, { headers: { Accept: 'application/json' } }, 8500)
          .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(parse);
      })
      .then(function (route) { routeCache[cacheKey] = route; return route; });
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
      var cmpTxt = document.createElement('span'); cmpTxt.textContent = opts.trSection('nearby', compassActive ? 'compassOn' : 'compassBtn');
      cmpBtn.appendChild(cmpArrow); cmpBtn.appendChild(cmpTxt);
      var targetBearing = bearingDeg(origin.lat, origin.lon, dest.lat, dest.lon);
      cmpBtn.addEventListener('click', function () {
        if (compassActive) {
          WCLocate.stopCompass(); compassActive = false; cmpBtn.classList.remove('on');
          cmpTxt.textContent = opts.trSection('nearby', 'compassBtn');
          cmpArrow.style.transform = '';
          return;
        }
        WCLocate.startCompass(function (heading) {
          var rel = (targetBearing - heading + 360) % 360;
          cmpArrow.style.transform = 'rotate(' + rel.toFixed(0) + 'deg)';
        }).then(function () {
          compassActive = true; cmpBtn.classList.add('on');
          cmpTxt.textContent = opts.trSection('nearby', 'compassOn');
        }).catch(function () {
          if (opts && opts.toast) opts.toast(opts.trSection('nearby', 'compassNoSensor'));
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
    qa.appendChild(askBtn); el.body.appendChild(qa);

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
    Promise.all([mapReady, fetchOsrm(origin, dest, travelMode).catch(function () { return null; })]).then(function (pair) {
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
      navigator.onLine === false ? Promise.resolve(null) : ensureMap().catch(function () { return null; }),
      findNearby(catKey, origin.lat, origin.lon, explicitRadiusIdx).catch(function () { return { items: [], radius: (CATS[catKey].radii || [1200])[0], radiusIdx: 0 }; })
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

      if (navigator.onLine !== false && allCandidates.length) {
        fetchWalkTable(origin, allCandidates).then(function (table) {
          if (rid !== searchReqId || wrid !== walkReqId || viewMode !== 'list') return;
          if (!table) { walkSortState = 'straight'; renderResultsList(); return; }
          var subsetLen = Math.min(allCandidates.length, WALK_TABLE_CAP);
          var anyWalk = false;
          for (var i = 0; i < subsetLen; i++) {
            var wd = table.dists[i], wt = table.durs[i];
            if (wd != null && isFinite(wd) && wd >= 0) {
              allCandidates[i].walkDist = wd;
              allCandidates[i].walkDur = (wt != null && isFinite(wt) && wt >= 0) ? wt : (wd / 75) * 60;
              anyWalk = true;
            }
          }
          sortItemsNearest(allCandidates);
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
    if (!CATS[catKey] || !origin) return Promise.resolve();
    return findNearby(catKey, origin.lat, origin.lon).then(function (res) {
      var list = res.items || [];
      var st = res.apiState || null;
      if (onUpdate) onUpdate({ items: list.slice(), radius: res.radius, walkSorted: false, apiState: st });
      if (navigator.onLine === false || !list.length) return;
      return fetchWalkTable(origin, list).then(function (table) {
        if (!table) return;
        var subsetLen = Math.min(list.length, WALK_TABLE_CAP);
        var anyWalk = false;
        for (var i = 0; i < subsetLen; i++) {
          var wd = table.dists[i], wt = table.durs[i];
          if (wd != null && isFinite(wd) && wd >= 0) {
            list[i].walkDist = wd;
            list[i].walkDur = (wt != null && isFinite(wt) && wt >= 0) ? wt : (wd / 75) * 60;
            anyWalk = true;
          }
        }
        sortItemsNearest(list);
        if (onUpdate) onUpdate({ items: list.slice(), radius: res.radius, walkSorted: anyWalk, apiState: st });
      }).catch(function () {});
    });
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
    renderOriginStatus();
    if (el.sheet.open) {
      if (viewMode === 'list') renderResultsList();
      else if (viewMode === 'route') renderRoutePanel();
      else if (viewMode === 'need-origin') renderNeedOriginPrompt();
      else if (viewMode === 'offline') renderOfflineState();
    }
  }

  window.WCMaps = {
    init: function (config) {
      opts = config;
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

      el.addrForm.addEventListener('submit', function (e) { e.preventDefault(); searchAddress(el.addrInput.value, null, null, { openWc: true }); });
      el.addrInput.addEventListener('input', syncAddrClearBtn);
      el.addrInput.addEventListener('change', syncAddrClearBtn);
      if (el.addrClearBtn) {
        el.addrClearBtn.addEventListener('click', function () {
          el.addrInput.value = '';
          syncAddrClearBtn();
          hideAddrUI();
          el.addrInput.focus();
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

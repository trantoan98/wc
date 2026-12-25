/* Main app bootstrap: lazy per-language JSON loader, offline/online UX, offline nearest toilets, thumb nav, install & share */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var SUPPORTED_LANGS = ['vi', 'ja', 'en', 'zh', 'ko', 'fil', 'ne', 'id', 'my', 'pt-BR'];
  var langCache = Object.create(null);
  var currentLang = 'vi';
  var currentPack = null;
  var pendingGo = null, pendingTarget = null, pendingShareQuery = null;

  var osmIndexPromise = null, regionDataCache = Object.create(null), tileDataCache = Object.create(null);
  var lastNearOrigin = null, lastNearItems = null, lastNearRegion = null;

  try {
    var spBoot = new URLSearchParams(location.search);
    pendingGo = spBoot.get('go');
    var pLat = parseFloat(spBoot.get('lat')), pLon = parseFloat(spBoot.get('lon'));
    if (isFinite(pLat) && isFinite(pLon) && pLat >= -90 && pLat <= 90 && pLon >= -180 && pLon <= 180) {
      pendingTarget = { lat: pLat, lon: pLon, name: spBoot.get('name') || '' };
    } else if (typeof window !== 'undefined' && window.WCShareTarget && typeof WCShareTarget.extractFromUrl === 'function') {
      var shared = WCShareTarget.extractFromUrl(location.search);
      if (shared && shared.kind === 'coords') {
        pendingTarget = { lat: shared.lat, lon: shared.lon, name: shared.name || '' };
      } else if (shared && shared.kind === 'query' && shared.query) {
        pendingShareQuery = shared.query;
      }
    }
  } catch (e) {}

  function detectBrowserLang() {
    var raw = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']);
    var map = { vi: 'vi', ja: 'ja', en: 'en', zh: 'zh', ko: 'ko', fil: 'fil', tl: 'fil', ne: 'ne', id: 'id', in: 'id', my: 'my', pt: 'pt-BR' };
    for (var i = 0; i < raw.length; i++) {
      var tag = String(raw[i] || '').toLowerCase().replace('_', '-');
      if (!tag) continue;
      if (tag === 'pt-br') return 'pt-BR';
      var base = tag.split('-')[0];
      if (map[base]) return map[base];
    }
    return 'vi';
  }

  function initialLang() {
    try {
      var qLang = new URLSearchParams(location.search).get('lang');
      if (qLang && SUPPORTED_LANGS.indexOf(qLang) >= 0) return qLang;
      var saved = localStorage.getItem('wc-language');
      if (saved && SUPPORTED_LANGS.indexOf(saved) >= 0) return saved;
    } catch (e) {}
    return detectBrowserLang();
  }

  function setBusy(on) {
    var bar = $('#loading-bar');
    if (bar) bar.hidden = !on;
  }

  var toastEl = $('#toast'), toastTimer;
  var toastSupportsPopover = !!(toastEl && typeof toastEl.showPopover === 'function' && typeof toastEl.hidePopover === 'function');
  if (toastSupportsPopover) {
    try { toastEl.setAttribute('popover', 'manual'); } catch (e) { toastSupportsPopover = false; }
  }
  function getTopOpenDialog() {
    var dialogs = $$('dialog[open]');
    return dialogs.length ? dialogs[dialogs.length - 1] : null;
  }
  function toast(text, kind) {
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.className = 'toast on' + (kind === 'ok' ? ' ok' : '');
    if (toastSupportsPopover) {
      try {
        if (toastEl.matches(':popover-open')) toastEl.hidePopover();
        toastEl.showPopover();
      } catch (e) {}
    } else {
      var topDlg = getTopOpenDialog();
      var host = topDlg || document.body;
      if (toastEl.parentNode !== host) host.appendChild(toastEl);
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('on');
      if (toastSupportsPopover) {
        try { if (toastEl.matches(':popover-open')) toastEl.hidePopover(); } catch (e) {}
      } else if (toastEl.parentNode !== document.body) {
        document.body.appendChild(toastEl);
      }
    }, 2400);
  }
  if (typeof window !== 'undefined') window.WCToast = toast;

  function trCore(key) { return (currentPack && currentPack.core && currentPack.core[key]) || key; }
  function trSection(sec, key) { return (currentPack && currentPack[sec] && currentPack[sec][key]) || key; }
  function getLangMeta() { return (currentPack && currentPack.meta) || { htmlLang: 'vi', locale: 'vi-VN', geoLang: 'vi', font: null }; }
  function getDays() { return (currentPack && currentPack.days) || ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']; }
  function getPhrases() { return (currentPack && currentPack.phrases) || []; }

  function ensureScriptFont(meta) {
    if (!meta || !meta.font) return;
    var id = 'font-' + currentLang;
    if (document.getElementById(id)) return;
    var link = document.createElement('link');
    link.id = id; link.rel = 'stylesheet'; link.href = meta.font;
    document.head.appendChild(link);
  }

  function applyPack(pack) {
    currentPack = pack;
    currentLang = pack.lang;
    var meta = getLangMeta();
    document.documentElement.lang = meta.htmlLang;
    document.title = trCore('pageTitle');
    var metaDesc = $('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', trCore('metaDesc'));
    var canon = $('link[rel="canonical"]');
    if (canon) {
      var baseCanon = 'https://trantoan98.github.io/wc/';
      canon.setAttribute('href', currentLang === 'vi' ? baseCanon : (baseCanon + '?lang=' + encodeURIComponent(currentLang)));
    }
    var sel = $('#language');
    if (sel) { sel.value = currentLang; sel.setAttribute('aria-label', trCore('langLabel')); }
    $$('[data-i18n]').forEach(function (el) { el.textContent = trCore(el.getAttribute('data-i18n')); });
    var packBtn = $('#offline-pack-btn');
    if (packBtn) packBtn.textContent = '📥 ' + trSection('nearby', 'offlinePackBtn');
    ensureScriptFont(meta);

    if (window.WCProviders && WCProviders.clearSearchCache) WCProviders.clearSearchCache();
    if (window.WCNearby) WCNearby.onLanguageChange();
    if (window.WCMaps) WCMaps.onLanguageChange();
    if (window.WCEmergency) WCEmergency.onLanguageChange();
    if (window.WCStationFloors) WCStationFloors.onLanguageChange();
    if (window.WCCamera) WCCamera.onLanguageChange();
    if (window.WCSpeech) WCSpeech.onLanguageChange();
    if (window.WCWeather) WCWeather.onLanguageChange();
    if (window.WCFavorites) WCFavorites.onLanguageChange();
    if (window.WCA11y && typeof window.WCA11y.apply === 'function') window.WCA11y.apply();
    if (window.WCAuth && typeof window.WCAuth.onLanguageChange === 'function') window.WCAuth.onLanguageChange();
    if (window.WCOfflinePacks) WCOfflinePacks.onLanguageChange();
    if (lastNearOrigin && lastNearItems) renderNearToilets(lastNearOrigin, lastNearItems, lastNearRegion);
  }

  function loadLanguage(lang, persist) {
    var target = SUPPORTED_LANGS.indexOf(lang) >= 0 ? lang : 'vi';
    if (persist) { try { localStorage.setItem('wc-language', target); } catch (e) {} }
    if (langCache[target]) { applyPack(langCache[target]); return Promise.resolve(langCache[target]); }
    setBusy(true);
    return fetch('data/languages/' + encodeURIComponent(target) + '.json')
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (pack) { langCache[target] = pack; applyPack(pack); return pack; })
      .catch(function () {
        if (currentPack) { toast(trCore('langLoadErr')); return currentPack; }
        if (target !== 'vi') return loadLanguage('vi', false);
        throw new Error('Could not load language pack');
      })
      .then(function (res) { setBusy(false); return res; });
  }

  /* Offline nearest toilets: prefers compact 0.25-deg grid tiles (data/tiles/*.json), falls back to regional files */
  function loadOsmIndex() {
    if (!osmIndexPromise) {
      osmIndexPromise = fetch('data/index.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .catch(function (e) { osmIndexPromise = null; throw e; });
    }
    return osmIndexPromise;
  }
  function distMeters(lat1, lon1, lat2, lon2) {
    var R = 6371000, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  function bearingInfo(lat1, lon1, lat2, lon2) {
    var rad = Math.PI / 180, dLon = (lon2 - lon1) * rad;
    var y = Math.sin(dLon) * Math.cos(lat2 * rad);
    var x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos(dLon);
    var idx = Math.round(((Math.atan2(y, x) * 180 / Math.PI + 360) % 360) / 45) % 8;
    return { arrow: ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][idx], key: ['dirN', 'dirNE', 'dirE', 'dirSE', 'dirS', 'dirSW', 'dirW', 'dirNW'][idx] };
  }
  function fmtNearDist(m) { return m < 1000 ? Math.max(1, Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km'; }
  function matchRegions(regions, lat, lon) {
    var pad = 0.2;
    return regions.filter(function (r) { var b = r.bounds; return b && lat >= b[0] - pad && lat <= b[2] + pad && lon >= b[1] - pad && lon <= b[3] + pad; });
  }
  function matchTileKeys(idx, lat, lon, radiusM) {
    if (!idx || !idx.tiles || !idx.tileStep) return [];
    var step = Number(idx.tileStep) || 0.25;
    var dec = idx.tileDecimals != null ? Number(idx.tileDecimals) : (step < 0.5 ? 2 : 1);
    var padDeg = Math.max(0.005, ((radiusM || 10000) / 111320) + 0.004);
    var minLa = Math.floor((lat - padDeg) / step) * step;
    var maxLa = Math.floor((lat + padDeg) / step) * step;
    var minLo = Math.floor((lon - padDeg * 1.3) / step) * step;
    var maxLo = Math.floor((lon + padDeg * 1.3) / step) * step;
    var keys = [];
    for (var la = minLa; la <= maxLa + 1e-6; la += step) {
      for (var lo = minLo; lo <= maxLo + 1e-6; lo += step) {
        var k = la.toFixed(dec) + '_' + lo.toFixed(dec);
        if (idx.tiles[k]) keys.push(k);
      }
    }
    return keys;
  }
  function loadTileJson(dir, key) {
    if (tileDataCache[key]) return Promise.resolve(tileDataCache[key]);
    var url = (dir || 'data/tiles') + '/' + key + '.json';
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { tileDataCache[key] = d; return d; });
  }
  function loadRegionJson(rg) {
    if (regionDataCache[rg.id]) return Promise.resolve(regionDataCache[rg.id]);
    return fetch(rg.file).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { regionDataCache[rg.id] = d; return d; });
  }
  function unpackRow(r) {
    return { lat: r[0], lon: r[1], name: r[2] || '', hours: r[3] || '', flags: r[4] || '', level: r[5] || '' };
  }
  function loadLocalToiletRows(lat, lon, radiusM) {
    return loadOsmIndex().then(function (idx) {
      var tileKeys = matchTileKeys(idx, lat, lon, radiusM || 12000);
      if (tileKeys.length) {
        return Promise.all(tileKeys.map(function (k) { return loadTileJson(idx.tilesDir, k).catch(function () { return null; }); }))
          .then(function (sets) {
            var rows = [];
            sets.forEach(function (ds) { if (ds && ds.items) ds.items.forEach(function (r) { rows.push(unpackRow(r)); }); });
            if (rows.length) return rows;
            return loadRegionFallback(idx, lat, lon);
          });
      }
      return loadRegionFallback(idx, lat, lon);
    });
  }
  function loadLocalToiletRowsForBounds(minLat, minLon, maxLat, maxLon) {
    return loadOsmIndex().then(function (idx) {
      var pad = 0.004;
      var la0 = Math.min(minLat, maxLat) - pad;
      var la1 = Math.max(minLat, maxLat) + pad;
      var lo0 = Math.min(minLon, maxLon) - pad;
      var lo1 = Math.max(minLon, maxLon) + pad;
      var keys = [];
      if (idx && idx.tiles && idx.tileStep) {
        var step = Number(idx.tileStep) || 0.25;
        var dec = idx.tileDecimals != null ? Number(idx.tileDecimals) : (step < 0.5 ? 2 : 1);
        var sLa = Math.floor(la0 / step) * step;
        var eLa = Math.floor(la1 / step) * step;
        var sLo = Math.floor(lo0 / step) * step;
        var eLo = Math.floor(lo1 / step) * step;
        for (var la = sLa; la <= eLa + 1e-6; la += step) {
          for (var lo = sLo; lo <= eLo + 1e-6; lo += step) {
            var k = la.toFixed(dec) + '_' + lo.toFixed(dec);
            if (idx.tiles[k]) keys.push(k);
          }
        }
      }
      // Cap tile fetch count on ultra-long cross-country routes by sampling evenly
      if (keys.length > 8) {
        var sampled = [];
        for (var i = 0; i < 8; i++) sampled.push(keys[Math.floor(i * (keys.length - 1) / 7)]);
        keys = sampled;
      }
      if (keys.length) {
        return Promise.all(keys.map(function (k) { return loadTileJson(idx.tilesDir, k).catch(function () { return null; }); }))
          .then(function (sets) {
            var rows = [];
            sets.forEach(function (ds) {
              if (!ds || !ds.items) return;
              for (var r = 0; r < ds.items.length; r++) {
                var raw = ds.items[r];
                if (raw[0] >= la0 && raw[0] <= la1 && raw[1] >= lo0 && raw[1] <= lo1) rows.push(unpackRow(raw));
              }
            });
            return rows;
          });
      }
      return loadRegionFallback(idx, (la0 + la1) / 2, (lo0 + lo1) / 2).then(function (rows) {
        return rows.filter(function (r) { return r.lat >= la0 && r.lat <= la1 && r.lon >= lo0 && r.lon <= lo1; });
      });
    });
  }
  function loadRegionFallback(idx, lat, lon) {
    var hits = matchRegions(idx.regions || [], lat, lon);
    if (!hits.length) return Promise.resolve([]);
    return Promise.all(hits.map(function (rg) { return loadRegionJson(rg).catch(function () { return null; }); }))
      .then(function (sets) {
        var rows = [];
        sets.forEach(function (ds) { if (ds && ds.items) ds.items.forEach(function (r) { rows.push(unpackRow(r)); }); });
        return rows;
      });
  }
  function downloadOfflineArea(origin) {
    var btn = $('#offline-pack-btn'), st = $('#near-wc-status');
    if (btn) btn.disabled = true;
    if (st) st.textContent = trSection('nearby', 'offlinePackLoading');
    return loadOsmIndex().then(function (idx) {
      var keys = matchTileKeys(idx, origin.lat, origin.lon, 35000);
      function finish(good) {
        if (!good.length) throw new Error('no_tiles');
        var cnt = good.reduce(function (acc, d) { return acc + ((d && d.items && d.items.length) || 0); }, 0);
        var msg = trSection('nearby', 'offlinePackDone').replace('{tiles}', String(good.length)).replace('{n}', String(cnt));
        if (st) st.textContent = msg;
        toast(msg, 'ok');
        notifyPrefPackListeners();
      }
      if (!keys.length) {
        var hits = matchRegions(idx.regions || [], origin.lat, origin.lon);
        if (!hits.length) { if (st) st.textContent = trCore('nearWcOutOfRange'); return; }
        return Promise.all(hits.map(function (rg) { return loadRegionJson(rg).catch(function () { return null; }); }))
          .then(function (sets) { finish(sets.filter(Boolean)); });
      }
      var saved = [];
      var chain = Promise.resolve();
      keys.forEach(function (k) {
        chain = chain.then(function () {
          return fetchAndCacheTile(idx.tilesDir, k, false).then(function (d) { if (d) saved.push(d); }, function () {});
        });
      });
      return chain.then(function () {
        if (saved.length) { finish(saved); return; }
        var hits = matchRegions(idx.regions || [], origin.lat, origin.lon);
        if (!hits.length) throw new Error('no_tiles');
        return Promise.all(hits.map(function (rg) { return loadRegionJson(rg).catch(function () { return null; }); }))
          .then(function (sets) { finish(sets.filter(Boolean)); });
      });
    }).catch(function () {
      if (st) st.textContent = trCore('nearWcNoData');
    }).then(function () {
      if (btn) btn.disabled = false;
    });
  }

  /* 47-Prefecture Offline WC Pack Manager (stores tiles in wc-data-v1 matching sw.js) */
  var DATA_CACHE_NAME = 'wc-data-v1';
  var prefPackListeners = [];
  var prefSelectedId = '13';
  var prefManualChoice = false;
  var prefBusyId = null;
  var prefBusyProgress = null;

  function resolveTileUrl(dir, key) {
    var rel = (dir || 'data/tiles') + '/' + key + '.json';
    try { return new URL(rel, location.href).href; } catch (e) { return rel; }
  }

  function fetchAndCacheTile(dir, key, forceFresh) {
    var rel = (dir || 'data/tiles') + '/' + key + '.json';
    var absUrl = resolveTileUrl(dir, key);
    if (!forceFresh && tileDataCache[key] && typeof caches === 'undefined') {
      return Promise.resolve(tileDataCache[key]);
    }
    var reqOpts = { headers: { 'X-WC-Pack': '1' } };
    if (forceFresh) reqOpts.cache = 'no-cache';
    return fetch(rel, reqOpts).then(function (res) {
      if (!res || !res.ok) throw new Error('HTTP ' + (res && res.status));
      var cloned = null;
      if (typeof caches !== 'undefined' && typeof res.clone === 'function') {
        try { cloned = res.clone(); } catch (e) { cloned = null; }
      }
      return res.json().then(function (d) {
        tileDataCache[key] = d;
        if (!cloned) return d;
        return caches.open(DATA_CACHE_NAME)
          .then(function (c) { return c.put(absUrl, cloned); })
          .then(function () { return d; });
      });
    });
  }

  function getCachedTileSet() {
    var set = Object.create(null);
    if (typeof caches === 'undefined') {
      Object.keys(tileDataCache).forEach(function (k) { set[k] = true; });
      return Promise.resolve(set);
    }
    return caches.open(DATA_CACHE_NAME)
      .then(function (c) { return c.keys(); })
      .then(function (reqs) {
        reqs.forEach(function (req) {
          var m = /\/data\/tiles\/([^/?#]+)\.json(?:[?#]|$)/.exec(req.url || '');
          if (m && m[1]) set[m[1]] = true;
        });
        return set;
      })
      .catch(function () { return set; });
  }

  function buildPrefStat(pref, idx, cachedSet) {
    var P = window.WCPrefectures;
    var info = (P && P.getPrefectureTileKeys) ? P.getPrefectureTileKeys(pref, idx) : { tileKeys: [], toiletCount: 0, estKb: 0 };
    var cachedCount = 0;
    for (var i = 0; i < info.tileKeys.length; i++) {
      if (cachedSet[info.tileKeys[i]]) cachedCount++;
    }
    return {
      pref: pref,
      tileKeys: info.tileKeys,
      toiletCount: info.toiletCount,
      estKb: info.estKb,
      cachedCount: cachedCount,
      isComplete: info.tileKeys.length > 0 && cachedCount === info.tileKeys.length
    };
  }

  function getAllPrefStats() {
    var P = window.WCPrefectures;
    if (!P || !P.PREFS) return Promise.resolve({ idx: null, cachedSet: Object.create(null), list: [], byId: Object.create(null), downloaded: [] });
    return Promise.all([loadOsmIndex(), getCachedTileSet()]).then(function (pair) {
      var idx = pair[0], cachedSet = pair[1];
      var byId = Object.create(null), list = [], downloaded = [];
      for (var i = 0; i < P.PREFS.length; i++) {
        var st = buildPrefStat(P.PREFS[i], idx, cachedSet);
        byId[st.pref.id] = st;
        list.push(st);
        if (st.isComplete) downloaded.push(st);
      }
      return { idx: idx, cachedSet: cachedSet, list: list, byId: byId, downloaded: downloaded };
    });
  }

  function notifyPrefPackListeners(fastOnly) {
    var alive = [];
    for (var i = 0; i < prefPackListeners.length; i++) {
      var entry = prefPackListeners[i];
      if (entry.el && entry.el.isConnected === false) continue;
      alive.push(entry);
      try { entry.fn(!!fastOnly); } catch (e) {}
    }
    prefPackListeners = alive;
  }

  function downloadPrefecture(prefId, onProgress, forceFresh) {
    var P = window.WCPrefectures;
    var pref = P && P.BY_ID && P.BY_ID[prefId];
    if (!pref) return Promise.reject(new Error('invalid_pref'));
    if (prefBusyId) return Promise.reject(new Error('busy'));
    prefBusyId = prefId;
    prefBusyProgress = { prefId: prefId, done: 0, total: 0 };
    notifyPrefPackListeners(true);

    return Promise.all([loadOsmIndex(), getCachedTileSet()]).then(function (pair) {
      var idx = pair[0], cachedSet = pair[1];
      var info = P.getPrefectureTileKeys(pref, idx);
      var keys = info.tileKeys;
      var total = keys.length;
      if (!total) throw new Error('no_tiles');
      var queue = forceFresh ? keys.slice() : keys.filter(function (k) { return !cachedSet[k]; });
      var done = total - queue.length;
      var failed = 0;
      prefBusyProgress = { prefId: prefId, done: done, total: total };
      if (onProgress) onProgress({ done: done, total: total, prefId: prefId, failed: failed });
      notifyPrefPackListeners(true);

      var cursor = 0;
      var CONCURRENCY = 3;
      function worker() {
        if (cursor >= queue.length) return Promise.resolve();
        var k = queue[cursor++];
        return fetchAndCacheTile(idx.tilesDir, k, !!forceFresh)
          .then(function () { done++; }, function () { failed++; })
          .then(function () {
            prefBusyProgress = { prefId: prefId, done: done, total: total };
            if (onProgress) onProgress({ done: done, total: total, prefId: prefId, failed: failed });
            notifyPrefPackListeners(true);
            return worker();
          });
      }
      var runners = [];
      var nRunners = Math.min(CONCURRENCY, Math.max(1, queue.length));
      for (var r = 0; r < nRunners; r++) runners.push(worker());
      return Promise.all(runners).then(function () {
        try {
          if (navigator.storage && typeof navigator.storage.persist === 'function') {
            navigator.storage.persist().catch(function () {});
          }
        } catch (e) {}
        return { pref: pref, total: total, done: done, failed: failed, toiletCount: info.toiletCount };
      });
    }).then(function (res) {
      prefBusyId = null;
      prefBusyProgress = null;
      notifyPrefPackListeners();
      return res;
    }, function (err) {
      prefBusyId = null;
      prefBusyProgress = null;
      notifyPrefPackListeners();
      throw err;
    });
  }

  function removePrefecture(prefId) {
    var P = window.WCPrefectures;
    var pref = P && P.BY_ID && P.BY_ID[prefId];
    if (!pref) return Promise.resolve({ pref: null, removed: 0 });
    return getAllPrefStats().then(function (snap) {
      var target = snap.byId[prefId];
      if (!target || !target.tileKeys.length) return { pref: pref, removed: 0 };
      // Preserve shared border tiles still belonging to another downloaded prefecture
      var keepMap = Object.create(null);
      snap.downloaded.forEach(function (st) {
        if (st.pref.id === prefId) return;
        st.tileKeys.forEach(function (k) { keepMap[k] = true; });
      });
      var toDelete = Object.create(null);
      var delCount = 0;
      target.tileKeys.forEach(function (k) {
        if (!keepMap[k]) {
          toDelete[k] = true;
          delete tileDataCache[k];
          delCount++;
        }
      });
      if (typeof caches === 'undefined' || !delCount) {
        notifyPrefPackListeners();
        return { pref: pref, removed: delCount };
      }
      return caches.open(DATA_CACHE_NAME).then(function (c) {
        return c.keys().then(function (reqs) {
          return Promise.all(reqs.filter(function (req) {
            var m = /\/data\/tiles\/([^/?#]+)\.json(?:[?#]|$)/.exec(req.url || '');
            return !!(m && toDelete[m[1]]);
          }).map(function (req) { return c.delete(req); }));
        });
      }).then(function () {
        notifyPrefPackListeners();
        return { pref: pref, removed: delCount };
      });
    });
  }

  function renderPrefPackWidget(container, widgetOpts) {
    var P = window.WCPrefectures;
    if (!container || !P || !P.PREFS) return;
    var cbChanged = widgetOpts && widgetOpts.onChanged;
    var lastStatus = null;

    function pt(key, vars) {
      var s = trSection('nearby', key);
      if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(String(vars[k])); });
      return s;
    }

    function fmtPrefName(pref) {
      return P.formatName ? P.formatName(pref, currentLang) : (pref.en + ' (' + pref.ja + ')');
    }

    function locNum(n) {
      try { return Number(n).toLocaleString(getLangMeta().locale || 'en-US'); } catch (e) { return String(n); }
    }

    function formatLastStatus() {
      if (!lastStatus) return '';
      if (lastStatus.key === 'prefPackDone') {
        return pt('prefPackDone', { pref: fmtPrefName(lastStatus.pref), tiles: lastStatus.tiles, n: locNum(lastStatus.count) });
      }
      if (lastStatus.key === 'prefPackRemoved') {
        return pt('prefPackRemoved', { pref: fmtPrefName(lastStatus.pref) });
      }
      return pt(lastStatus.key);
    }

    function draw(snap) {
      if (!container.isConnected) return;
      container.textContent = '';
      var box = document.createElement('div');
      box.className = 'pref-pack-box';

      var head = document.createElement('div');
      head.className = 'pref-pack-head';
      var title = document.createElement('strong');
      title.textContent = '🗾 ' + pt('prefPackTitle');
      head.appendChild(title);
      box.appendChild(head);

      var hint = document.createElement('p');
      hint.className = 'pref-pack-hint';
      hint.textContent = pt('prefPackHint');
      box.appendChild(hint);

      var idxUpdated = (snap && snap.idx && snap.idx.updated) || (snap && snap.updated) || '';
      if (idxUpdated) {
        var updLine = document.createElement('p');
        updLine.className = 'pref-pack-updated';
        updLine.textContent = '🗓️ ' + trCore('osmUpdatedBadge') + ' ' + idxUpdated;
        box.appendChild(updLine);
      }

      var popularIds = P.POPULAR_IDS || ['13', '27', '26', '14', '23', '40', '01', '47'];
      var chips = document.createElement('div');
      chips.className = 'pref-pack-chips';
      popularIds.forEach(function (id) {
        var st = snap && snap.byId ? snap.byId[id] : null;
        var p = st ? st.pref : P.BY_ID[id];
        if (!p) return;
        var chip = document.createElement('button');
        chip.type = 'button';
        var isSaved = !!(st && st.isComplete);
        chip.className = 'pref-pack-chip' + (isSaved ? ' is-saved' : '') + (prefSelectedId === id ? ' is-active' : '');
        chip.textContent = (isSaved ? '✓ ' : '') + (currentLang === 'ja' ? p.ja.replace(/[都道府県]$/, '') : p.en);
        chip.setAttribute('aria-pressed', prefSelectedId === id ? 'true' : 'false');
        chip.addEventListener('click', function () {
          prefSelectedId = id;
          prefManualChoice = true;
          lastStatus = null;
          notifyPrefPackListeners();
        });
        chips.appendChild(chip);
      });
      box.appendChild(chips);

      var row = document.createElement('div');
      row.className = 'pref-pack-row';
      var sel = document.createElement('select');
      sel.className = 'p-select pref-pack-select';
      sel.setAttribute('aria-label', pt('prefPackSelectLabel'));
      P.PREFS.forEach(function (p) {
        var st = snap && snap.byId ? snap.byId[p.id] : null;
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = fmtPrefName(p) + (st && st.isComplete ? ' ✓' : '');
        if (p.id === prefSelectedId) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', function () {
        prefSelectedId = sel.value;
        prefManualChoice = true;
        lastStatus = null;
        notifyPrefPackListeners();
      });
      row.appendChild(sel);
      box.appendChild(row);

      var curStat = snap && snap.byId ? snap.byId[prefSelectedId] : null;
      var meta = document.createElement('div');
      meta.className = 'pref-pack-meta';
      if (curStat) {
        var txt = document.createElement('span');
        txt.textContent = pt('prefPackStats', {
          tiles: curStat.tileKeys.length,
          n: locNum(curStat.toiletCount),
          kb: locNum(curStat.estKb)
        });
        meta.appendChild(txt);
        if (curStat.isComplete) {
          var badge = document.createElement('span');
          badge.className = 'pref-pack-badge';
          badge.textContent = '✅ ' + pt('prefPackSavedTag');
          meta.appendChild(badge);
        } else if (curStat.cachedCount > 0) {
          var part = document.createElement('span');
          part.className = 'pref-pack-partial';
          part.textContent = pt('prefPackPartial', { cached: curStat.cachedCount, total: curStat.tileKeys.length });
          meta.appendChild(part);
        }
      } else {
        meta.textContent = trCore('loadingGeneric');
      }
      box.appendChild(meta);

      var acts = document.createElement('div');
      acts.className = 'pref-pack-acts';
      var isBusy = !!prefBusyId;
      var dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'btn ' + (curStat && curStat.isComplete ? 'btn-line' : 'btn-solid') + ' pref-pack-dl';
      dlBtn.disabled = isBusy || !curStat;
      dlBtn.textContent = (curStat && curStat.isComplete)
        ? ('↻ ' + pt('prefPackUpdateBtn'))
        : ('📥 ' + pt('prefPackDownloadBtn'));
      dlBtn.addEventListener('click', function () {
        if (!curStat || prefBusyId) return;
        var force = !!curStat.isComplete;
        lastStatus = null;
        downloadPrefecture(curStat.pref.id, null, force).then(function (res) {
          if (res.failed > 0 && res.done < res.total) {
            lastStatus = { key: 'prefPackErr', ok: false };
          } else {
            lastStatus = { key: 'prefPackDone', pref: res.pref, tiles: res.total, count: res.toiletCount, ok: true };
            toast(formatLastStatus(), 'ok');
          }
          if (cbChanged) cbChanged();
          notifyPrefPackListeners();
        }).catch(function () {
          lastStatus = { key: 'prefPackErr', ok: false };
          notifyPrefPackListeners();
        });
      });
      acts.appendChild(dlBtn);

      if (curStat && curStat.cachedCount > 0) {
        var rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'btn btn-line pref-pack-rm';
        rmBtn.disabled = isBusy;
        rmBtn.textContent = '🗑️ ' + pt('prefPackRemoveBtn');
        rmBtn.addEventListener('click', function () {
          if (prefBusyId) return;
          removePrefecture(curStat.pref.id).then(function (res) {
            lastStatus = { key: 'prefPackRemoved', pref: res.pref || curStat.pref, ok: false };
            toast(formatLastStatus());
            if (cbChanged) cbChanged();
            notifyPrefPackListeners();
          });
        });
        acts.appendChild(rmBtn);
      }
      box.appendChild(acts);

      if (prefBusyProgress && prefBusyProgress.total > 0) {
        var progWrap = document.createElement('div');
        progWrap.className = 'pref-pack-progress';
        var progTxt = document.createElement('span');
        progTxt.textContent = '⏳ ' + pt('prefPackProgress', { done: prefBusyProgress.done, total: prefBusyProgress.total });
        var bar = document.createElement('progress');
        bar.className = 'pref-pack-bar';
        bar.max = prefBusyProgress.total;
        bar.value = prefBusyProgress.done;
        progWrap.appendChild(progTxt);
        progWrap.appendChild(bar);
        box.appendChild(progWrap);
      } else if (lastStatus) {
        var stEl = document.createElement('p');
        stEl.className = 'pref-pack-status' + (lastStatus.ok ? ' is-ok' : '');
        stEl.setAttribute('role', 'status');
        stEl.textContent = formatLastStatus();
        box.appendChild(stEl);
      }

      if (snap && snap.downloaded && snap.downloaded.length) {
        var savedWrap = document.createElement('div');
        savedWrap.className = 'pref-pack-saved';
        var savedLbl = document.createElement('span');
        savedLbl.className = 'pref-pack-saved-lbl';
        savedLbl.textContent = '✅ ' + pt('prefPackSavedList', { n: snap.downloaded.length });
        savedWrap.appendChild(savedLbl);
        snap.downloaded.forEach(function (st) {
          var pill = document.createElement('span');
          pill.className = 'pref-saved-pill';
          var nmBtn = document.createElement('button');
          nmBtn.type = 'button';
          nmBtn.className = 'pref-saved-name';
          nmBtn.textContent = currentLang === 'ja' ? st.pref.ja : st.pref.en;
          nmBtn.addEventListener('click', function () {
            prefSelectedId = st.pref.id;
            prefManualChoice = true;
            notifyPrefPackListeners();
          });
          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'pref-saved-del';
          delBtn.textContent = '×';
          delBtn.setAttribute('aria-label', pt('prefPackRemoveBtn') + ' ' + fmtPrefName(st.pref));
          delBtn.disabled = isBusy;
          delBtn.addEventListener('click', function () {
            if (prefBusyId) return;
            removePrefecture(st.pref.id).then(function (res) {
              lastStatus = { key: 'prefPackRemoved', pref: res.pref || st.pref, ok: false };
              toast(formatLastStatus());
              if (cbChanged) cbChanged();
              notifyPrefPackListeners();
            });
          });
          pill.appendChild(nmBtn);
          pill.appendChild(delBtn);
          savedWrap.appendChild(pill);
        });
        box.appendChild(savedWrap);
      }

      container.appendChild(box);
    }

    var latestSnap = null;
    var lastSnapSig = '';
    function snapSig(s) {
      if (!s || !s.cachedSet) return '';
      var cachedN = Object.keys(s.cachedSet).length;
      var dl = (s.downloaded || []).map(function (st) { return st.pref.id; }).join(',');
      return cachedN + '|' + dl;
    }
    function refresh(fastOnly) {
      if (!container.isConnected) return;
      if (latestSnap) draw(latestSnap);
      if (fastOnly && latestSnap) return;
      getAllPrefStats().then(function (snap) {
        latestSnap = snap;
        draw(snap);
        var sig = snapSig(snap);
        if (cbChanged && sig !== lastSnapSig) {
          lastSnapSig = sig;
          cbChanged();
        }
      }).catch(function () {
        draw(null);
      });
    }

    // Replace any existing listener registered for this exact container
    prefPackListeners = prefPackListeners.filter(function (e) { return e.el !== container && e.el && e.el.isConnected !== false; });
    prefPackListeners.push({ el: container, fn: refresh });
    refresh(false);
  }

  window.WCOfflinePacks = {
    getCachedTileSet: getCachedTileSet,
    getAllPrefStats: getAllPrefStats,
    downloadPrefecture: downloadPrefecture,
    removePrefecture: removePrefecture,
    renderPrefPackWidget: renderPrefPackWidget,
    clearMemoryTileCache: function () {
      tileDataCache = Object.create(null);
      notifyPrefPackListeners();
    },
    suggestOrigin: function (origin) {
      if (prefManualChoice || !origin || !window.WCPrefectures) return;
      var p = WCPrefectures.findPrefecture(origin.lat, origin.lon, origin.label);
      if (p && p.id !== prefSelectedId) {
        prefSelectedId = p.id;
        notifyPrefPackListeners();
      }
    },
    onLanguageChange: notifyPrefPackListeners,
    notify: notifyPrefPackListeners
  };
  var lastModeOriginKey = '';
  function updateModeDistances(origin) {
    if (!origin || !isFinite(origin.lat) || !isFinite(origin.lon)) return;
    var oKey = origin.lat.toFixed(3) + ',' + origin.lon.toFixed(3);
    if (oKey === lastModeOriginKey) return;
    lastModeOriginKey = oKey;
    loadLocalToiletRows(origin.lat, origin.lon, 8000).then(function (rows) {
      if (!rows.length) return;
      var best = { all: Infinity, w: Infinity, o: Infinity, b: Infinity, '24h': Infinity };
      rows.forEach(function (r) {
        var d = distMeters(origin.lat, origin.lon, r.lat, r.lon);
        if (d < best.all) best.all = d;
        if (r.flags.indexOf('w') >= 0 && d < best.w) best.w = d;
        if (r.flags.indexOf('o') >= 0 && d < best.o) best.o = d;
        if (r.flags.indexOf('b') >= 0 && d < best.b) best.b = d;
        if ((r.hours === '24/7' || r.hours === '00:00-24:00') && d < best['24h']) best['24h'] = d;
      });
      $$('[data-dist-cat]').forEach(function (el) {
        var k = el.getAttribute('data-dist-cat');
        if (isFinite(best[k])) { el.textContent = '📍 ' + fmtNearDist(best[k]); el.hidden = false; } else el.hidden = true;
      });
    }).catch(function () {});
  }
  function renderNearToilets(origin, items, regionMeta) {
    var list = $('#near-wc-list'), status = $('#near-wc-status'), upd = $('#near-wc-updated');
    list.textContent = '';
    if (regionMeta && regionMeta.updated) upd.textContent = trCore('nearWcUpdated') + ' ' + regionMeta.updated;
    if (!items || !items.length) { status.textContent = trCore('nearWcOutOfRange'); return; }
    status.textContent = trCore('nearWcFound').replace('{n}', String(items.length)).replace('{region}', regionMeta ? regionMeta.label : '');
    items.forEach(function (it, idx) {
      var a = document.createElement('a'); a.className = 'near-wc-item' + (idx === 0 ? ' is-nearest' : ''); a.target = '_blank'; a.rel = 'noopener';
      a.href = 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(origin.lat + ',' + origin.lon) + '&destination=' + encodeURIComponent(it.lat + ',' + it.lon) + '&travelmode=walking';
      var rank = document.createElement('span'); rank.className = 'near-wc-rank' + (idx === 0 ? ' first' : ''); rank.textContent = String(idx + 1);
      var main = document.createElement('div'); main.className = 'near-wc-main';
      var nm = document.createElement('span'); nm.className = 'near-wc-name'; nm.textContent = it.name || trCore('publicToilet');
      var b = bearingInfo(origin.lat, origin.lon, it.lat, it.lon);
      var meta = document.createElement('span'); meta.className = 'near-wc-meta'; meta.textContent = fmtNearDist(it.dist) + ' · ' + b.arrow + ' ' + trCore(b.key);
      main.appendChild(nm); main.appendChild(meta);
      var flags = it.flags || '';
      if (idx === 0 || it.hours || flags || it.level) {
        var br = document.createElement('div'); br.className = 'near-wc-badges';
        if (idx === 0) { var bn = document.createElement('span'); bn.className = 'near-wc-badge nearest'; bn.textContent = trSection('map', 'nearestBadge'); br.appendChild(bn); }
        if (it.level) { var bl = document.createElement('span'); bl.className = 'near-wc-badge'; bl.textContent = '🏢 ' + (window.WCProviders ? WCProviders.formatLevel(it.level) : it.level); br.appendChild(bl); }
        if (flags.indexOf('g') >= 0) { var bg = document.createElement('span'); bg.className = 'near-wc-badge'; bg.textContent = '🎫 ' + trSection('nearby', 'gateInsideShort'); br.appendChild(bg); }
        else if (flags.indexOf('k') >= 0) { var bk = document.createElement('span'); bk.className = 'near-wc-badge'; bk.textContent = '🚶 ' + trSection('nearby', 'gateOutsideShort'); br.appendChild(bk); }
        if (it.hours) { var bh = document.createElement('span'); bh.className = 'near-wc-badge'; bh.textContent = it.hours; br.appendChild(bh); }
        if (flags.indexOf('w') >= 0) { var bw = document.createElement('span'); bw.className = 'near-wc-badge'; bw.textContent = trCore('nearWcWheelchair'); br.appendChild(bw); }
        if (flags.indexOf('f') >= 0) { var bf = document.createElement('span'); bf.className = 'near-wc-badge'; bf.textContent = trCore('nearWcFree'); br.appendChild(bf); }
        if (flags.indexOf('b') >= 0) { var bb = document.createElement('span'); bb.className = 'near-wc-badge'; bb.textContent = trCore('nearWcDiaper'); br.appendChild(bb); }
        if (flags.indexOf('c') >= 0) { var bc = document.createElement('span'); bc.className = 'near-wc-badge'; bc.textContent = trCore('nearWcCust'); br.appendChild(bc); }
        if (regionMeta && regionMeta.updated) {
          var bo = document.createElement('span');
          bo.className = 'near-wc-badge osm-fresh-badge';
          bo.textContent = '🗓️ ' + trCore('osmUpdatedBadge') + ' ' + regionMeta.updated;
          br.appendChild(bo);
        }
        main.appendChild(br);
      }
      var go = document.createElement('span'); go.className = 'near-wc-go'; go.setAttribute('aria-hidden', 'true'); go.textContent = '↗';
      a.appendChild(rank); a.appendChild(main); a.appendChild(go);
      var li = document.createElement('li'); li.appendChild(a); list.appendChild(li);
    });
  }
  function findOfflineNearest(origin) {
    var status = $('#near-wc-status'), btn = $('#near-wc-btn');
    status.textContent = trCore('nearWcLoading');
    if (btn) btn.classList.add('is-loading');
    loadOsmIndex().then(function (idx) {
      var hits = matchRegions(idx.regions || [], origin.lat, origin.lon);
      var meta = hits[0] || { label: 'Japan', updated: idx.updated };
      return loadLocalToiletRows(origin.lat, origin.lon, 15000).then(function (rows) {
        if (!rows.length) { lastNearOrigin = origin; lastNearItems = []; lastNearRegion = meta; renderNearToilets(origin, [], meta); return; }
        var candidates = rows.map(function (r) {
          return { lat: r.lat, lon: r.lon, name: r.name, hours: r.hours, flags: r.flags, level: r.level || '', dist: distMeters(origin.lat, origin.lon, r.lat, r.lon) };
        });
        candidates.sort(function (a, b) { return a.dist - b.dist; });
        var top = [];
        for (var i = 0; i < candidates.length && top.length < 10; i++) {
          var c = candidates[i], dup = false;
          for (var j = 0; j < top.length; j++) {
            if (distMeters(c.lat, c.lon, top[j].lat, top[j].lon) < 15 && (!c.name || c.name === top[j].name)) { dup = true; break; }
          }
          if (!dup) top.push(c);
        }
        lastNearOrigin = origin; lastNearItems = top; lastNearRegion = meta;
        renderNearToilets(origin, top, meta);
      });
    }).catch(function () { status.textContent = trCore('nearWcNoData'); })
      .then(function () { if (btn) btn.classList.remove('is-loading'); });
  }

  /* Offline / Online banner */
  var offEl = $('#offline'), wasOffline = navigator.onLine === false;
  function syncNet() {
    var offline = navigator.onLine === false;
    offEl.hidden = !offline;
    if (!offline && wasOffline && currentPack) toast(trCore('backOnline'), 'ok');
    wasOffline = offline;
  }
  window.addEventListener('online', syncNet);
  window.addEventListener('offline', syncNet);
  syncNet();

  /* 4-tab shell synced across bottom mobile thumb-nav and top tablet/desktop app-tabs */
  function switchTab(tab, opts) {
    if (tab !== 'wc' && tab !== 'phrases' && tab !== 'weather' && tab !== 'personal') tab = 'wc';
    $$('[data-panel]').forEach(function (sec) {
      var active = sec.getAttribute('data-panel') === tab;
      sec.hidden = !active;
      sec.classList.toggle('is-active', active);
    });
    var searchWrap = $('#header-search-wrap');
    if (searchWrap) searchWrap.hidden = tab !== 'wc';
    $$('.thumb-nav button, .app-tabs button').forEach(function (b) {
      var on = b.getAttribute('data-nav') === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (tab === 'weather') { var w = $('#weather'); if (w) w.open = true; }
    if (tab === 'personal') {
      if (window.WCFavorites && WCFavorites.renderIfDirty) WCFavorites.renderIfDirty();
    }
    if (!(opts && opts.noScroll)) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  $$('.thumb-nav button, .app-tabs button').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var act = btn.getAttribute('data-nav');
      if (act === 'map') { if (window.WCMaps) WCMaps.openCategory('wcNearby'); }
      else switchTab(act);
    });
  });
  var offlineLink = $('#offline a[href="#hoi"]');
  if (offlineLink) {
    offlineLink.addEventListener('click', function (e) { e.preventDefault(); switchTab('phrases'); });
  }
  (function initTabFromHash() {
    var h = (location.hash || '').toLowerCase();
    if (h === '#hoi' || h === '#howto') switchTab('phrases', { noScroll: true });
    else if (h === '#weather') switchTab('weather', { noScroll: true });
    else if (h === '#personal-panel') switchTab('personal', { noScroll: true });
    else switchTab('wc', { noScroll: true });
  })();

  /* PWA install & Share */
  var inst = $('#install'), instBtn = $('#install-btn'), instIos = $('#install-ios'), deferred = null;
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!standalone) {
    if (isIOS) { inst.hidden = false; instIos.hidden = false; }
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; inst.hidden = false; instBtn.hidden = false; });
    instBtn.addEventListener('click', function () {
      if (!deferred) return;
      var promptEvt = deferred; deferred = null; instBtn.hidden = true;
      promptEvt.prompt();
      promptEvt.userChoice.then(function (choice) {
        if (choice && choice.outcome === 'accepted') inst.hidden = true;
      }).catch(function () {});
    });
    window.addEventListener('appinstalled', function () { deferred = null; inst.hidden = true; });
  }
  $('#share').addEventListener('click', function () {
    var base = location.origin + location.pathname.replace(/index\.html$/, '');
    var url = currentLang === 'vi' ? base : base + '?lang=' + encodeURIComponent(currentLang);
    var data = { title: trCore('title'), text: trCore('shareText'), url: url };
    if (navigator.share) { navigator.share(data).catch(function () {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { toast(trCore('copied'), 'ok'); }, function () { toast(url); });
    } else toast(url);
  });

  $('#language').addEventListener('change', function (e) { loadLanguage(e.target.value, true); });
  $('#near-wc-btn').addEventListener('click', function () {
    var active = window.WCMaps ? WCMaps.getActiveOrigin() : null;
    if (active && active.isCustom) { findOfflineNearest(active); return; }
    if (!navigator.geolocation) { $('#near-wc-status').textContent = trCore('noGeo'); return; }
    $('#near-wc-status').textContent = trCore('gettingLocation');
    function onPos(p) {
      var lat = p.coords.latitude, lon = p.coords.longitude;
      if (window.WCMaps) WCMaps.setGpsOrigin(lat, lon, '');
      updateModeDistances({ lat: lat, lon: lon });
      findOfflineNearest({ lat: lat, lon: lon });
    }
    navigator.geolocation.getCurrentPosition(onPos, function (e) {
      if (e && e.code === 1) { $('#near-wc-status').textContent = trCore('denied'); return; }
      navigator.geolocation.getCurrentPosition(onPos, function (e2) {
        $('#near-wc-status').textContent = trCore(e2 && e2.code === 1 ? 'denied' : 'locationError');
      }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 180000 });
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 });
  });
  var packBtnEl = $('#offline-pack-btn');
  if (packBtnEl) {
    packBtnEl.addEventListener('click', function () {
      var active = window.WCMaps ? WCMaps.getActiveOrigin() : null;
      if (active) { downloadOfflineArea(active); return; }
      if (!navigator.geolocation) { $('#near-wc-status').textContent = trCore('noGeo'); return; }
      $('#near-wc-status').textContent = trCore('gettingLocation');
      navigator.geolocation.getCurrentPosition(function (p) {
        var o = { lat: p.coords.latitude, lon: p.coords.longitude };
        if (window.WCMaps) WCMaps.setGpsOrigin(o.lat, o.lon, '');
        downloadOfflineArea(o);
      }, function (e) {
        $('#near-wc-status').textContent = trCore(e && e.code === 1 ? 'denied' : 'locationError');
      }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 180000 });
    });
  }

  /* Service Worker registration & safe interactive update flow */
  var updateBanner = $('#update-banner'), updateBtn = $('#update-btn');
  var waitingWorker = null, lastSwCheck = 0, reloadingForSw = false;
  function showUpdateBanner(worker) {
    waitingWorker = worker;
    if (updateBanner) updateBanner.hidden = false;
  }
  if (updateBtn) {
    updateBtn.addEventListener('click', function () {
      updateBanner.hidden = true;
      if (waitingWorker) {
        try { waitingWorker.postMessage({ type: 'SKIP_WAITING' }); } catch (e) { location.reload(); }
      } else {
        location.reload();
      }
    });
  }
  if ('serviceWorker' in navigator) {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (hadController && !reloadingForSw) {
        reloadingForSw = true;
        location.reload();
      }
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        lastSwCheck = Date.now();
        if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner(reg.waiting);
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              showUpdateBanner(nw);
            }
          });
        });
        function checkUpdate() {
          if (navigator.onLine === false) return;
          var now = Date.now();
          if (now - lastSwCheck < 300000) return;
          lastSwCheck = now;
          reg.update().catch(function () {});
        }
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible') checkUpdate();
        });
        window.addEventListener('online', checkUpdate);
      }).catch(function () {});
    });
    navigator.serviceWorker.addEventListener('message', function (ev) {
      if (!ev.data) return;
      if (ev.data.type === 'PUSH_ALERT' && window.WCDisaster && typeof WCDisaster.triggerEmergencyAlert === 'function') {
        WCDisaster.triggerEmergencyAlert(ev.data.payload || {});
      } else if (ev.data.type === 'OPEN_SHELTER') {
        switchTab('wc');
        if (window.WCDisaster && typeof WCDisaster.openNearestShelter === 'function') {
          WCDisaster.openNearestShelter();
        } else if (window.WCMaps && typeof WCMaps.openCategory === 'function') {
          WCMaps.openCategory('evacuationShelter');
        }
      }
    });
  }

  /* Bootstrap in exact order: load initial language pack FIRST, then initialize all modules */
  var bootLang = initialLang();
  loadLanguage(bootLang, false).then(function () {
    if (window.WCAuth && typeof window.WCAuth.init === 'function') {
      window.WCAuth.init({
        getLang: function () { return currentLang; },
        toast: toast
      });
    }
    if (window.WCReviews && typeof window.WCReviews.init === 'function') {
      window.WCReviews.init({
        getLang: function () { return currentLang; },
        toast: toast
      });
    }
    if (window.WCFavorites) {
      WCFavorites.init({
        getLang: function () { return currentLang; },
        trCore: trCore,
        trSection: trSection,
        toast: toast,
        setLanguage: loadLanguage,
        onResetAutoLang: function () { loadLanguage(detectBrowserLang(), false); },
        onSelectPlace: function (pl) {
          switchTab('wc');
          if (window.WCMaps) WCMaps.setCustomOrigin(pl);
          else if (window.WCWeather) { WCWeather.setCustomActive(true); WCWeather.loadAt(pl.lat, pl.lon, pl.label); }
        },
        onOpenCat: function (cat) { if (window.WCMaps) WCMaps.openCategory(cat); },
        onDataCleared: function () {
          if (window.WCSpeech) WCSpeech.onLanguageChange();
          if (window.WCWeather) WCWeather.syncFavBtn();
          if (window.WCNearby && WCNearby.refreshNotes) WCNearby.refreshNotes();
          if (window.WCStationFloors && WCStationFloors.refreshNotes) WCStationFloors.refreshNotes();
        }
      });
    }
    if (window.WCSpeech) {
      WCSpeech.init({
        getLang: function () { return currentLang; },
        trCore: trCore,
        trSection: trSection,
        getPhrases: getPhrases,
        toast: toast
      });
    }
    if (window.WCEmergency) {
      WCEmergency.init({
        trCore: trCore,
        trSection: trSection,
        toast: toast
      });
    }
    if (window.WCStationFloors) {
      WCStationFloors.init({
        trCore: trCore,
        trSection: trSection,
        toast: toast,
        getActiveOrigin: function () { return window.WCMaps ? WCMaps.getActiveOrigin() : null; }
      });
    }
    if (window.WCMaps) {
      WCMaps.init({
        getLang: function () { return currentLang; },
        getLangMeta: getLangMeta,
        trCore: trCore,
        trSection: trSection,
        toast: toast,
        onGoPhrases: function () { switchTab('phrases'); },
        onGpsCoords: updateModeDistances,
        findLocalToilets: function (filterMode, lat, lon, radius, limit) {
          return loadLocalToiletRows(lat, lon, radius).then(function (rows) {
            var filtered = rows.filter(function (r) {
              if (filterMode === 'all') return true;
              if (filterMode === '24h') {
                return window.WCHours ? WCHours.evaluate(r.hours).is24h : (r.hours === '24/7' || r.hours === '00:00-24:00');
              }
              return r.flags && r.flags.indexOf(filterMode) >= 0;
            }).map(function (r) { return { lat: r.lat, lon: r.lon, name: r.name, hours: r.hours, flags: r.flags, level: r.level || '', dist: distMeters(lat, lon, r.lat, r.lon) }; })
              .filter(function (r) { return !radius || r.dist <= radius; });
            filtered.sort(function (a, b) { return a.dist - b.dist; });
            var out = [];
            for (var i = 0; i < filtered.length && out.length < (limit || 15); i++) {
              var c = filtered[i], dup = false;
              for (var j = 0; j < out.length; j++) if (distMeters(c.lat, c.lon, out[j].lat, out[j].lon) < 15 && (!c.name || c.name === out[j].name)) { dup = true; break; }
              if (!dup) out.push(c);
            }
            return out;
          });
        },
        findLocalToiletsForBounds: loadLocalToiletRowsForBounds,
        onOriginChanged: function (origin) {
          if (origin && origin.isCustom) {
            if (window.WCWeather) { WCWeather.setCustomActive(true); WCWeather.loadAt(origin.lat, origin.lon, origin.label); }
            updateModeDistances(origin);
          } else {
            if (window.WCWeather) {
              WCWeather.setCustomActive(false);
              if (origin && origin.lat != null && origin.lon != null) WCWeather.loadAt(origin.lat, origin.lon, null);
              else WCWeather.fetchCurrent();
            }
            if (origin) updateModeDistances(origin);
          }
          if (origin && window.WCOfflinePacks) WCOfflinePacks.suggestOrigin(origin);
          if (window.WCNearby) WCNearby.onOriginChanged(origin);
        },
        onReady: function () {
          if (pendingTarget) {
            WCMaps.openSharedTarget(pendingTarget);
            pendingTarget = null;
          } else if (pendingGo === 'urgent') {
            WCMaps.openEmergencyMode();
            pendingGo = null;
          } else if (pendingGo === 'shelter') {
            switchTab('wc');
            if (window.WCDisaster && typeof WCDisaster.openNearestShelter === 'function') {
              WCDisaster.openNearestShelter();
            } else {
              WCMaps.openCategory('evacuationShelter');
            }
            pendingGo = null;
          } else if (pendingGo) {
            var t = $$('a[data-go]').filter(function (a) { return a.getAttribute('data-go') === pendingGo; })[0];
            if (t) WCMaps.openCategory(t.getAttribute('data-cat'), t.href);
            pendingGo = null;
          } else if (pendingShareQuery) {
            var addrIn = $('#addr-input');
            var addrForm = $('#addr-form');
            if (addrIn) {
              addrIn.value = pendingShareQuery;
              if (addrForm && typeof addrForm.requestSubmit === 'function') addrForm.requestSubmit();
              else if (addrForm) addrForm.dispatchEvent(new Event('submit', { cancelable: true }));
            }
            pendingShareQuery = null;
          }
        }
      });
    }
    if (window.WCNearby) {
      WCNearby.init({
        trCore: trCore,
        trSection: trSection
      });
    }
    if (window.WCCamera) {
      WCCamera.init({
        trSection: trSection,
        toast: toast,
        onRecognized: function (text, confirmedPlace) {
          switchTab('wc');
          var input = $('#addr-input');
          var label = (confirmedPlace && confirmedPlace.title) ? confirmedPlace.title : text;
          if (input) {
            input.value = label;
            try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
          }
          if (window.WCAddrAutoClear && typeof WCAddrAutoClear.scheduleClear === 'function') WCAddrAutoClear.scheduleClear();
          if (confirmedPlace && isFinite(confirmedPlace.lat) && isFinite(confirmedPlace.lon) && window.WCMaps && WCMaps.setCustomOrigin) {
            WCMaps.setCustomOrigin({ lat: confirmedPlace.lat, lon: confirmedPlace.lon, label: label, sub: confirmedPlace.sub || '' });
            if (WCMaps.openCategory) WCMaps.openCategory('wcNearby');
            return;
          }
          if (window.WCMaps && WCMaps.searchAddress) WCMaps.searchAddress(text, null, null, { openWc: true });
        }
      });
    }
    if (window.WCWeather) {
      WCWeather.init({
        getLang: function () { return currentLang; },
        getLangMeta: getLangMeta,
        getDays: getDays,
        trCore: trCore,
        trSection: trSection,
        onGpsCoords: function (o) {
          updateModeDistances(o);
          if (window.WCOfflinePacks) WCOfflinePacks.suggestOrigin(o);
        }
      });
    }
    if (window.WCDisaster && typeof window.WCDisaster.init === 'function') {
      window.WCDisaster.init({ toast: toast });
    }
    var offGuideBody = $('#offline-wc .guide-body');
    if (offGuideBody && window.WCOfflinePacks) {
      var homePrefHost = document.createElement('div');
      homePrefHost.className = 'pref-pack-host';
      var osmAttr = $('.osm-attr', offGuideBody);
      if (osmAttr) offGuideBody.insertBefore(homePrefHost, osmAttr);
      else offGuideBody.appendChild(homePrefHost);
      WCOfflinePacks.renderPrefPackWidget(homePrefHost);
    }
  }).catch(function () {
    var msg = $('#offline'); if (msg) msg.hidden = false;
  });
})();

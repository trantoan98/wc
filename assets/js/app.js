/* Main app bootstrap: lazy per-language JSON loader, offline/online UX, offline nearest toilets, thumb nav, install & share */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var SUPPORTED_LANGS = ['vi', 'ja', 'en', 'zh', 'ko', 'fil', 'ne', 'id', 'my', 'pt-BR'];
  var langCache = Object.create(null);
  var currentLang = 'vi';
  var currentPack = null;
  var pendingGo = null;

  var osmIndexPromise = null, regionDataCache = Object.create(null);
  var lastNearOrigin = null, lastNearItems = null, lastNearRegion = null;

  try { pendingGo = new URLSearchParams(location.search).get('go'); } catch (e) {}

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
  function toast(text, kind) {
    toastEl.textContent = text;
    toastEl.className = 'toast on' + (kind === 'ok' ? ' ok' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 2400);
  }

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
    var sel = $('#language');
    if (sel) { sel.value = currentLang; sel.setAttribute('aria-label', trCore('langLabel')); }
    $$('[data-i18n]').forEach(function (el) { el.textContent = trCore(el.getAttribute('data-i18n')); });
    ensureScriptFont(meta);

    if (window.WCNearby) WCNearby.onLanguageChange();
    if (window.WCMaps) WCMaps.onLanguageChange();
    if (window.WCCamera) WCCamera.onLanguageChange();
    if (window.WCSpeech) WCSpeech.onLanguageChange();
    if (window.WCWeather) WCWeather.onLanguageChange();
    if (window.WCFavorites) WCFavorites.onLanguageChange();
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

  /* Offline nearest toilets (data/index.json + data/toilets/*.json) */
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
  function loadRegionJson(rg) {
    if (regionDataCache[rg.id]) return Promise.resolve(regionDataCache[rg.id]);
    return fetch(rg.file).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { regionDataCache[rg.id] = d; return d; });
  }
  function loadLocalToiletRows(lat, lon) {
    return loadOsmIndex().then(function (idx) {
      var hits = matchRegions(idx.regions || [], lat, lon);
      if (!hits.length) return [];
      return Promise.all(hits.map(function (rg) { return loadRegionJson(rg).catch(function () { return null; }); }))
        .then(function (sets) {
          var rows = [];
          sets.forEach(function (ds) {
            if (!ds || !ds.items) return;
            ds.items.forEach(function (r) { rows.push({ lat: r[0], lon: r[1], name: r[2] || '', hours: r[3] || '', flags: r[4] || '' }); });
          });
          return rows;
        });
    });
  }
  function updateModeDistances(origin) {
    if (!origin) return;
    loadLocalToiletRows(origin.lat, origin.lon).then(function (rows) {
      if (!rows.length) return;
      var best = { all: Infinity, w: Infinity, o: Infinity, b: Infinity, '24h': Infinity };
      rows.forEach(function (r) {
        var d = distMeters(origin.lat, origin.lon, r.lat, r.lon);
        if (d < best.all) best.all = d;
        if (r.flags.indexOf('w') >= 0 && d < best.w) best.w = d;
        if (r.flags.indexOf('o') >= 0 && d < best.o) best.o = d;
        if (r.flags.indexOf('b') >= 0 && d < best.b) best.b = d;
        if (r.hours === '24/7' && d < best['24h']) best['24h'] = d;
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
      if (idx === 0 || it.hours || flags) {
        var br = document.createElement('div'); br.className = 'near-wc-badges';
        if (idx === 0) { var bn = document.createElement('span'); bn.className = 'near-wc-badge nearest'; bn.textContent = trSection('map', 'nearestBadge'); br.appendChild(bn); }
        if (it.hours) { var bh = document.createElement('span'); bh.className = 'near-wc-badge'; bh.textContent = it.hours; br.appendChild(bh); }
        if (flags.indexOf('w') >= 0) { var bw = document.createElement('span'); bw.className = 'near-wc-badge'; bw.textContent = trCore('nearWcWheelchair'); br.appendChild(bw); }
        if (flags.indexOf('f') >= 0) { var bf = document.createElement('span'); bf.className = 'near-wc-badge'; bf.textContent = trCore('nearWcFree'); br.appendChild(bf); }
        if (flags.indexOf('b') >= 0) { var bb = document.createElement('span'); bb.className = 'near-wc-badge'; bb.textContent = trCore('nearWcDiaper'); br.appendChild(bb); }
        if (flags.indexOf('c') >= 0) { var bc = document.createElement('span'); bc.className = 'near-wc-badge'; bc.textContent = trCore('nearWcCust'); br.appendChild(bc); }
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
      if (!hits.length) { lastNearOrigin = origin; lastNearItems = []; lastNearRegion = null; renderNearToilets(origin, [], null); return; }
      return Promise.all(hits.map(function (rg) {
        return loadRegionJson(rg).then(function (ds) { return { meta: rg, ds: ds }; }).catch(function () { return null; });
      })).then(function (loaded) {
        var good = loaded.filter(Boolean);
        if (!good.length) throw new Error('all regions failed');
        var candidates = [];
        good.forEach(function (entry) {
          (entry.ds.items || []).forEach(function (row) {
            candidates.push({ lat: row[0], lon: row[1], name: row[2] || '', hours: row[3] || '', flags: row[4] || '', dist: distMeters(origin.lat, origin.lon, row[0], row[1]) });
          });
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
        lastNearOrigin = origin; lastNearItems = top; lastNearRegion = good[0].meta;
        renderNearToilets(origin, top, good[0].meta);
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
  var currentTab = 'wc';
  function switchTab(tab, opts) {
    if (tab !== 'wc' && tab !== 'phrases' && tab !== 'weather' && tab !== 'personal') tab = 'wc';
    currentTab = tab;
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
    if (tab === 'personal') { var p = $('#personal-panel'); if (p) p.open = true; }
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
  }

  /* Bootstrap in exact order: load initial language pack FIRST, then initialize all modules */
  var bootLang = initialLang();
  loadLanguage(bootLang, false).then(function () {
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
          return loadLocalToiletRows(lat, lon).then(function (rows) {
            var filtered = rows.filter(function (r) {
              if (filterMode === 'all') return true;
              if (filterMode === '24h') return r.hours === '24/7';
              return r.flags && r.flags.indexOf(filterMode) >= 0;
            }).map(function (r) { return { lat: r.lat, lon: r.lon, name: r.name, hours: r.hours, flags: r.flags, dist: distMeters(lat, lon, r.lat, r.lon) }; })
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
          if (window.WCNearby) WCNearby.onOriginChanged(origin);
        },
        onReady: function () {
          if (pendingGo) {
            var t = $$('a[data-go]').filter(function (a) { return a.getAttribute('data-go') === pendingGo; })[0];
            if (t) WCMaps.openCategory(t.getAttribute('data-cat'), t.href);
            pendingGo = null;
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
        onRecognized: function (text) {
          switchTab('wc');
          var input = $('#addr-input');
          if (input) input.value = text;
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
        onGpsCoords: updateModeDistances
      });
    }
  }).catch(function () {
    var msg = $('#offline'); if (msg) msg.hidden = false;
  });
})();

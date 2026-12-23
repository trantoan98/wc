/* Personal features persisted in LocalStorage: theme, favorite places, search history, favorite phrases, default language, home button layout */
(function () {
  'use strict';

  var KEYS = {
    theme: 'wc-theme',
    favPlaces: 'wc-fav-places',
    history: 'wc-history',
    favPhrases: 'wc-fav-phrases',
    homeCfg: 'wc-home-cfg',
    lang: 'wc-language',
    lastWeather: 'wc-last-weather'
  };
  var persistRequested = false;
  function requestPersistStorage() {
    if (persistRequested) return;
    persistRequested = true;
    try {
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(function () {});
      }
    } catch (e) {}
  }
  var MAX_FAVS = 20;
  var MAX_HIST = 15;
  var DEFAULT_GRID_ORDER = [
    'supermarket', 'homeCenter', 'gasStation', 'park', 'station',
    'roadside', 'drugstore', 'atm', 'laundry', 'hospital'
  ];
  var SECTION_ITEMS = [
    { id: 'sec-konbini',    labelKey: 'secKonbini',    sel: 'a[data-go="konbini"]' },
    { id: 'sec-publicwide', labelKey: 'secPublicWide', sel: 'a[data-go="cong-cong"]' },
    { id: 'sec-wcmodes',    labelKey: 'secWcModes',    sel: '#wc-modes' },
    { id: 'sec-offlinewc',  labelKey: 'secOfflineWc',  sel: '#offline-wc' },
    { id: 'sec-howto',      labelKey: 'secHowto',      sel: '#howto' },
    { id: 'sec-guide',      labelKey: 'secGuide',      sel: '.guide-signs' },
    { id: 'sec-weather',    labelKey: 'secWeather',    sel: '.weather' }
  ];

  var opts = null;
  var panelBody = null;
  var quickThemeBtn = null;

  function pt(key) {
    return (opts && opts.trSection('personal', key)) || key;
  }
  function loadJson(key, fallback) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      requestPersistStorage();
      return true;
    } catch (e) {
      if (opts && opts.toast && opts.trCore) opts.toast(opts.trCore('storageErr'));
      return false;
    }
  }

  function getTheme() {
    try {
      var t = localStorage.getItem(KEYS.theme);
      if (t === 'light' || t === 'dark' || t === 'auto') return t;
    } catch (e) {}
    return 'auto';
  }
  function isEffectiveDark() {
    var t = getTheme();
    if (t === 'dark') return true;
    if (t === 'light') return false;
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function applyTheme(t) {
    var val = (t === 'light' || t === 'dark') ? t : 'auto';
    try { localStorage.setItem(KEYS.theme, val); } catch (e) {}
    if (val === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', val);
    if (quickThemeBtn) {
      quickThemeBtn.textContent = val === 'dark' ? '🌙' : val === 'light' ? '☀️' : '🌓';
      var lbl = pt('themeLabel') + ': ' + pt(val === 'dark' ? 'themeDark' : val === 'light' ? 'themeLight' : 'themeAuto');
      quickThemeBtn.setAttribute('aria-label', lbl);
      quickThemeBtn.title = lbl;
    }
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isEffectiveDark() ? '#073d7a' : '#0a4f9c');
  }
  function cycleTheme() {
    var cur = getTheme();
    applyTheme(cur === 'auto' ? 'light' : cur === 'light' ? 'dark' : 'auto');
    renderPanel();
  }

  function placeId(lat, lon) { return Number(lat).toFixed(4) + ',' + Number(lon).toFixed(4); }
  function getFavPlaces() { var a = loadJson(KEYS.favPlaces, []); return Array.isArray(a) ? a : []; }
  function isFavPlace(lat, lon) { var id = placeId(lat, lon); return getFavPlaces().some(function (x) { return x.id === id; }); }
  function toggleFavPlace(place) {
    if (!place || place.lat == null || place.lon == null) return false;
    var id = placeId(place.lat, place.lon);
    var list = getFavPlaces();
    var idx = list.findIndex(function (x) { return x.id === id; });
    var saved;
    if (idx >= 0) {
      list.splice(idx, 1); saved = false;
      if (opts && opts.toast) opts.toast(pt('removedPlace'));
    } else {
      list.unshift({
        id: id,
        label: String(place.label || place.name || id).slice(0, 80),
        sub: String(place.sub || '').slice(0, 120),
        lat: Number(place.lat), lon: Number(place.lon)
      });
      if (list.length > MAX_FAVS) list = list.slice(0, MAX_FAVS);
      saved = true;
      if (opts && opts.toast) opts.toast(pt('savedPlace'), 'ok');
    }
    saveJson(KEYS.favPlaces, list);
    renderPanel();
    return saved;
  }

  function getHistory() { var a = loadJson(KEYS.history, []); return Array.isArray(a) ? a : []; }
  function addHistory(entry) {
    if (!entry || !entry.label) return;
    var list = getHistory().filter(function (x) {
      return entry.type === 'addr' ? !(x.type === 'addr' && x.label === entry.label) : !(x.type === 'cat' && x.cat === entry.cat);
    });
    list.unshift({
      type: entry.type,
      label: String(entry.label).slice(0, 80),
      lat: entry.lat != null ? Number(entry.lat) : null,
      lon: entry.lon != null ? Number(entry.lon) : null,
      cat: entry.cat || null,
      ts: Date.now()
    });
    if (list.length > MAX_HIST) list = list.slice(0, MAX_HIST);
    saveJson(KEYS.history, list);
    renderPanel();
  }
  function clearHistory() { saveJson(KEYS.history, []); renderPanel(); }

  function getFavPhrases() { var a = loadJson(KEYS.favPhrases, []); return Array.isArray(a) ? a : []; }
  function isFavPhrase(id) { return getFavPhrases().indexOf(id) >= 0; }
  function toggleFavPhrase(id) {
    var list = getFavPhrases();
    var idx = list.indexOf(id);
    var saved;
    if (idx >= 0) {
      list.splice(idx, 1); saved = false;
      if (opts && opts.toast) opts.toast(pt('removedPlace'));
    } else {
      list.unshift(id); saved = true;
      if (opts && opts.toast) opts.toast(pt('savedPlace'), 'ok');
    }
    saveJson(KEYS.favPhrases, list);
    return saved;
  }

  function getHomeCfg() {
    var cfg = loadJson(KEYS.homeCfg, null);
    if (!cfg || typeof cfg !== 'object') return { hidden: {}, order: DEFAULT_GRID_ORDER.slice() };
    var hidden = cfg.hidden && typeof cfg.hidden === 'object' ? cfg.hidden : {};
    var order = Array.isArray(cfg.order) ? cfg.order.filter(function (id) { return DEFAULT_GRID_ORDER.indexOf(id) >= 0; }) : [];
    DEFAULT_GRID_ORDER.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
    return { hidden: hidden, order: order };
  }
  function applyHomeCfg() {
    var cfg = getHomeCfg();
    SECTION_ITEMS.forEach(function (it) {
      var node = document.querySelector(it.sel);
      if (node) node.hidden = !!cfg.hidden[it.id];
    });
    var grid = document.getElementById('other-grid');
    if (grid) {
      var byCat = {};
      var anchors = grid.querySelectorAll('a[data-cat]');
      for (var i = 0; i < anchors.length; i++) byCat[anchors[i].getAttribute('data-cat')] = anchors[i];
      cfg.order.forEach(function (catId) {
        var a = byCat[catId];
        if (!a) return;
        a.hidden = !!cfg.hidden[catId];
        grid.appendChild(a);
      });
      var anyVisible = cfg.order.some(function (id) { return !cfg.hidden[id]; });
      var otherFold = document.getElementById('fold-other');
      if (otherFold) otherFold.hidden = !anyVisible;
      var otherTitle = document.querySelector('.other-title');
      if (otherTitle) otherTitle.hidden = !anyVisible;
      grid.hidden = !anyVisible;
    }
  }

  function renderPanel() {
    if (!panelBody || !opts) return;
    panelBody.textContent = '';

    /* 1. Theme */
    var secTheme = document.createElement('div'); secTheme.className = 'personal-sec';
    var hTheme = document.createElement('h3'); hTheme.textContent = pt('themeLabel');
    secTheme.appendChild(hTheme);
    var seg = document.createElement('div'); seg.className = 'seg-row';
    var curTheme = getTheme();
    [['auto', 'themeAuto'], ['light', 'themeLight'], ['dark', 'themeDark']].forEach(function (pair) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn' + (curTheme === pair[0] ? ' active' : '');
      b.textContent = pt(pair[1]);
      b.addEventListener('click', function () { applyTheme(pair[0]); renderPanel(); });
      seg.appendChild(b);
    });
    secTheme.appendChild(seg);
    panelBody.appendChild(secTheme);

    /* 2. Default language */
    var secLang = document.createElement('div'); secLang.className = 'personal-sec';
    var hLang = document.createElement('h3'); hLang.textContent = pt('defaultLangLabel');
    secLang.appendChild(hLang);
    var sel = document.createElement('select'); sel.className = 'p-select';
    sel.setAttribute('aria-label', pt('defaultLangLabel'));
    var optAuto = document.createElement('option'); optAuto.value = 'auto'; optAuto.textContent = pt('langAuto');
    sel.appendChild(optAuto);
    var mainSel = document.getElementById('language');
    if (mainSel) {
      for (var i = 0; i < mainSel.options.length; i++) {
        var o = document.createElement('option');
        o.value = mainSel.options[i].value;
        o.textContent = mainSel.options[i].textContent;
        sel.appendChild(o);
      }
    }
    var savedLang = null;
    try { savedLang = localStorage.getItem(KEYS.lang); } catch (e) {}
    sel.value = savedLang || 'auto';
    sel.addEventListener('change', function () {
      if (sel.value === 'auto') {
        try { localStorage.removeItem(KEYS.lang); } catch (e) {}
        if (opts.onResetAutoLang) opts.onResetAutoLang();
      } else if (opts.setLanguage) {
        opts.setLanguage(sel.value, true);
      }
    });
    secLang.appendChild(sel);
    panelBody.appendChild(secLang);

    /* 3. Favorite places */
    var secFav = document.createElement('div'); secFav.className = 'personal-sec';
    var hFav = document.createElement('h3'); hFav.textContent = pt('favPlacesTitle');
    secFav.appendChild(hFav);
    var favs = getFavPlaces();
    if (!favs.length) {
      var ef = document.createElement('p'); ef.className = 'p-empty'; ef.textContent = pt('favPlacesEmpty');
      secFav.appendChild(ef);
    } else {
      var ulF = document.createElement('ul'); ulF.className = 'p-list';
      favs.forEach(function (pl) {
        var li = document.createElement('li'); li.className = 'p-item';
        var main = document.createElement('button'); main.type = 'button'; main.className = 'p-item-main';
        var st = document.createElement('strong'); st.textContent = '★ ' + pl.label;
        main.appendChild(st);
        if (pl.sub) { var sm = document.createElement('small'); sm.textContent = pl.sub; main.appendChild(sm); }
        main.addEventListener('click', function () {
          if (opts.onSelectPlace) opts.onSelectPlace(pl);
          var det = document.getElementById('personal-panel'); if (det) det.open = false;
        });
        var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'p-mini-btn'; rm.textContent = '✕';
        rm.setAttribute('aria-label', pt('removedPlace'));
        rm.addEventListener('click', function () { toggleFavPlace(pl); });
        li.appendChild(main); li.appendChild(rm); ulF.appendChild(li);
      });
      secFav.appendChild(ulF);
    }
    panelBody.appendChild(secFav);

    /* 4. Search history */
    var secHist = document.createElement('div'); secHist.className = 'personal-sec';
    var hHist = document.createElement('h3');
    var ht = document.createElement('span'); ht.textContent = pt('historyTitle');
    hHist.appendChild(ht);
    var hist = getHistory();
    if (hist.length) {
      var clr = document.createElement('button'); clr.type = 'button'; clr.className = 'p-link-btn';
      clr.textContent = pt('clearHistory'); clr.addEventListener('click', clearHistory);
      hHist.appendChild(clr);
    }
    secHist.appendChild(hHist);
    if (!hist.length) {
      var eh = document.createElement('p'); eh.className = 'p-empty'; eh.textContent = pt('historyEmpty');
      secHist.appendChild(eh);
    } else {
      var ulH = document.createElement('ul'); ulH.className = 'p-list';
      hist.forEach(function (item) {
        var li = document.createElement('li'); li.className = 'p-item';
        var main = document.createElement('button'); main.type = 'button'; main.className = 'p-item-main';
        var st = document.createElement('strong');
        st.textContent = item.type === 'addr' ? ('📍 ' + item.label) : ('🔎 ' + (item.label || opts.trCore(item.cat || '')));
        main.appendChild(st);
        main.addEventListener('click', function () {
          if (item.type === 'addr' && item.lat != null && item.lon != null && opts.onSelectPlace) {
            opts.onSelectPlace({ label: item.label, lat: item.lat, lon: item.lon, sub: '' });
          } else if (item.type === 'cat' && item.cat && opts.onOpenCat) {
            opts.onOpenCat(item.cat);
          }
          var det = document.getElementById('personal-panel'); if (det) det.open = false;
        });
        li.appendChild(main); ulH.appendChild(li);
      });
      secHist.appendChild(ulH);
    }
    panelBody.appendChild(secHist);

    /* 5. Customize home buttons */
    var secCust = document.createElement('div'); secCust.className = 'personal-sec';
    var hCust = document.createElement('h3'); hCust.textContent = pt('customizeTitle');
    secCust.appendChild(hCust);
    var cfg = getHomeCfg();
    var box = document.createElement('div'); box.className = 'custom-btn-list';

    SECTION_ITEMS.forEach(function (it) {
      var row = document.createElement('div'); row.className = 'custom-btn-row';
      var lbl = document.createElement('label');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !cfg.hidden[it.id];
      cb.addEventListener('change', function () {
        var c = getHomeCfg(); c.hidden[it.id] = !cb.checked; saveJson(KEYS.homeCfg, c); applyHomeCfg();
      });
      var sp = document.createElement('span'); sp.textContent = pt(it.labelKey);
      lbl.appendChild(cb); lbl.appendChild(sp); row.appendChild(lbl); box.appendChild(row);
    });

    cfg.order.forEach(function (catId, idx) {
      var row = document.createElement('div'); row.className = 'custom-btn-row';
      var lbl = document.createElement('label');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !cfg.hidden[catId];
      cb.addEventListener('change', function () {
        var c = getHomeCfg(); c.hidden[catId] = !cb.checked; saveJson(KEYS.homeCfg, c); applyHomeCfg();
      });
      var sp = document.createElement('span'); sp.textContent = opts.trCore(catId);
      lbl.appendChild(cb); lbl.appendChild(sp);

      var up = document.createElement('button'); up.type = 'button'; up.className = 'p-mini-btn'; up.textContent = '↑';
      up.setAttribute('aria-label', opts.trCore('ariaMoveUp') + ': ' + opts.trCore(catId));
      up.disabled = idx === 0;
      up.addEventListener('click', function () {
        var c = getHomeCfg(); var t = c.order[idx - 1]; c.order[idx - 1] = c.order[idx]; c.order[idx] = t;
        saveJson(KEYS.homeCfg, c); applyHomeCfg(); renderPanel();
      });
      var dn = document.createElement('button'); dn.type = 'button'; dn.className = 'p-mini-btn'; dn.textContent = '↓';
      dn.setAttribute('aria-label', opts.trCore('ariaMoveDown') + ': ' + opts.trCore(catId));
      dn.disabled = idx === cfg.order.length - 1;
      dn.addEventListener('click', function () {
        var c = getHomeCfg(); var t = c.order[idx + 1]; c.order[idx + 1] = c.order[idx]; c.order[idx] = t;
        saveJson(KEYS.homeCfg, c); applyHomeCfg(); renderPanel();
      });
      row.appendChild(lbl); row.appendChild(up); row.appendChild(dn); box.appendChild(row);
    });
    secCust.appendChild(box);

    var resetRow = document.createElement('div'); resetRow.className = 'p-reset-row';
    var rLayout = document.createElement('button'); rLayout.type = 'button'; rLayout.className = 'btn btn-line';
    rLayout.textContent = pt('resetLayout');
    rLayout.addEventListener('click', function () {
      try { localStorage.removeItem(KEYS.homeCfg); } catch (e) {}
      applyHomeCfg(); renderPanel();
      if (opts.toast) opts.toast(pt('layoutResetToast'), 'ok');
    });
    var rAll = document.createElement('button'); rAll.type = 'button'; rAll.className = 'btn btn-line p-danger';
    rAll.textContent = pt('clearAllData');
    rAll.addEventListener('click', function () {
      if (!confirm(pt('clearConfirm'))) return;
      [KEYS.favPlaces, KEYS.history, KEYS.favPhrases, KEYS.homeCfg, KEYS.theme, KEYS.lastWeather].forEach(function (k) {
        try { localStorage.removeItem(k); } catch (e) {}
      });
      applyTheme('auto'); applyHomeCfg(); renderPanel();
      if (opts.onDataCleared) opts.onDataCleared();
      if (opts.toast) opts.toast(pt('clearedToast'));
    });
    resetRow.appendChild(rLayout); resetRow.appendChild(rAll); secCust.appendChild(resetRow);
    panelBody.appendChild(secCust);

    /* 6. Backup & Restore JSON */
    var secBk = document.createElement('div'); secBk.className = 'personal-sec';
    var hBk = document.createElement('h3'); hBk.textContent = pt('backupTitle');
    secBk.appendChild(hBk);
    var bkHint = document.createElement('p'); bkHint.className = 'p-empty'; bkHint.textContent = pt('backupHint');
    secBk.appendChild(bkHint);
    var bkRow = document.createElement('div'); bkRow.className = 'p-reset-row';
    var expBtn = document.createElement('button'); expBtn.type = 'button'; expBtn.className = 'btn btn-line';
    expBtn.textContent = '⬇ ' + pt('exportBtn');
    expBtn.addEventListener('click', exportBackup);
    var impBtn = document.createElement('button'); impBtn.type = 'button'; impBtn.className = 'btn btn-line';
    impBtn.textContent = '⬆ ' + pt('importBtn');
    var fileIn = document.createElement('input');
    fileIn.type = 'file'; fileIn.accept = 'application/json,.json'; fileIn.hidden = true;
    fileIn.addEventListener('change', function () {
      var f = fileIn.files && fileIn.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var ok = importBackup(String(reader.result || ''));
        if (opts && opts.toast) opts.toast(pt(ok ? 'importOk' : 'importErr'), ok ? 'ok' : '');
      };
      reader.onerror = function () { if (opts && opts.toast) opts.toast(pt('importErr')); };
      reader.readAsText(f);
      fileIn.value = '';
    });
    impBtn.addEventListener('click', function () { fileIn.click(); });
    bkRow.appendChild(expBtn); bkRow.appendChild(impBtn); bkRow.appendChild(fileIn);
    secBk.appendChild(bkRow);
    panelBody.appendChild(secBk);

    /* 7. Offline Cache Storage Manager */
    if (typeof caches !== 'undefined') {
      var secCache = document.createElement('div'); secCache.className = 'personal-sec';
      var hCache = document.createElement('h3'); hCache.textContent = pt('cacheTitle');
      secCache.appendChild(hCache);
      var cStat = document.createElement('p'); cStat.className = 'p-empty'; cStat.textContent = pt('cacheLoading');
      secCache.appendChild(cStat);

      function refreshCacheStats() {
        Promise.all([
          caches.open('wc-data-v1').then(function (c) { return c.keys(); }).catch(function () { return []; }),
          caches.open('wc-tiles-v1').then(function (c) { return c.keys(); }).catch(function () { return []; }),
          (navigator.storage && navigator.storage.estimate) ? navigator.storage.estimate().catch(function () { return null; }) : Promise.resolve(null)
        ]).then(function (triple) {
          var dataKeys = triple[0] || [], mapKeys = triple[1] || [], est = triple[2];
          var wcTileCnt = dataKeys.filter(function (req) {
            return /\/data\/(?:tiles|toilets)\//.test(req.url || '');
          }).length;
          var mbTxt = (est && isFinite(est.usage)) ? (' · ~' + (est.usage / (1024 * 1024)).toFixed(1) + ' MB') : '';
          cStat.textContent = pt('cacheSummary')
            .replace('{wc}', String(wcTileCnt))
            .replace('{map}', String(mapKeys.length)) + mbTxt;
        }).catch(function () { cStat.textContent = ''; });
      }
      refreshCacheStats();

      var cRow = document.createElement('div'); cRow.className = 'p-reset-row';
      var clrMapBtn = document.createElement('button'); clrMapBtn.type = 'button'; clrMapBtn.className = 'btn btn-line';
      clrMapBtn.textContent = '🧹 ' + pt('clearMapCacheBtn');
      clrMapBtn.addEventListener('click', function () {
        caches.delete('wc-tiles-v1').then(function () {
          refreshCacheStats();
          if (opts && opts.toast) opts.toast(pt('cacheClearedToast'), 'ok');
        }).catch(function () {});
      });
      var clrWcBtn = document.createElement('button'); clrWcBtn.type = 'button'; clrWcBtn.className = 'btn btn-line';
      clrWcBtn.textContent = '🗑️ ' + pt('clearWcCacheBtn');
      clrWcBtn.addEventListener('click', function () {
        caches.open('wc-data-v1').then(function (c) {
          return c.keys().then(function (keys) {
            return Promise.all(keys.filter(function (req) {
              return /\/data\/(?:tiles|toilets)\//.test(req.url || '');
            }).map(function (req) { return c.delete(req); }));
          });
        }).then(function () {
          refreshCacheStats();
          if (opts && opts.toast) opts.toast(pt('cacheClearedToast'), 'ok');
        }).catch(function () {});
      });
      cRow.appendChild(clrMapBtn); cRow.appendChild(clrWcBtn);
      secCache.appendChild(cRow);
      panelBody.appendChild(secCache);
    }
  }

  var VALID_LANGS = ['vi', 'ja', 'en', 'zh', 'ko', 'fil', 'ne', 'id', 'my', 'pt-BR'];

  function parseBackupPayload(rawText) {
    try {
      var obj = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
      if (!obj || typeof obj !== 'object' || obj.app !== 'wc-gan-day') return null;
      var out = {};
      if (obj.theme === 'auto' || obj.theme === 'light' || obj.theme === 'dark') out.theme = obj.theme;
      if (obj.lang === null || obj.lang === 'auto' || VALID_LANGS.indexOf(obj.lang) >= 0) out.lang = obj.lang;
      if (Array.isArray(obj.favPlaces)) {
        out.favPlaces = obj.favPlaces.filter(function (p) {
          return p && isFinite(Number(p.lat)) && isFinite(Number(p.lon)) &&
            Number(p.lat) >= -90 && Number(p.lat) <= 90 && Number(p.lon) >= -180 && Number(p.lon) <= 180;
        }).slice(0, MAX_FAVS).map(function (p) {
          var lat = Number(p.lat), lon = Number(p.lon);
          return { id: placeId(lat, lon), label: String(p.label || placeId(lat, lon)).slice(0, 80), sub: String(p.sub || '').slice(0, 120), lat: lat, lon: lon };
        });
      }
      if (Array.isArray(obj.favPhrases)) {
        out.favPhrases = obj.favPhrases.filter(function (id) { return typeof id === 'string' && id.length > 0 && id.length <= 40; }).slice(0, 50);
      }
      if (Array.isArray(obj.history)) {
        out.history = obj.history.filter(function (h) { return h && (h.type === 'addr' || h.type === 'cat') && typeof h.label === 'string'; })
          .slice(0, MAX_HIST).map(function (h) {
            return {
              type: h.type,
              label: String(h.label).slice(0, 80),
              lat: h.lat != null && isFinite(Number(h.lat)) ? Number(h.lat) : null,
              lon: h.lon != null && isFinite(Number(h.lon)) ? Number(h.lon) : null,
              cat: h.cat ? String(h.cat).slice(0, 32) : null,
              ts: isFinite(Number(h.ts)) ? Number(h.ts) : Date.now()
            };
          });
      }
      if (obj.homeCfg && typeof obj.homeCfg === 'object') {
        var hidden = {};
        if (obj.homeCfg.hidden && typeof obj.homeCfg.hidden === 'object') {
          Object.keys(obj.homeCfg.hidden).forEach(function (k) { if (obj.homeCfg.hidden[k]) hidden[String(k).slice(0, 32)] = true; });
        }
        var order = Array.isArray(obj.homeCfg.order)
          ? obj.homeCfg.order.filter(function (id) { return DEFAULT_GRID_ORDER.indexOf(id) >= 0; })
          : [];
        DEFAULT_GRID_ORDER.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
        out.homeCfg = { hidden: hidden, order: order };
      }
      return out;
    } catch (e) {
      return null;
    }
  }

  function exportBackup() {
    var savedLang = null;
    try { savedLang = localStorage.getItem(KEYS.lang); } catch (e) {}
    var payload = {
      app: 'wc-gan-day',
      version: 1,
      exportedAt: new Date().toISOString(),
      theme: getTheme(),
      lang: savedLang || 'auto',
      favPlaces: getFavPlaces(),
      favPhrases: getFavPhrases(),
      history: getHistory(),
      homeCfg: getHomeCfg()
    };
    try {
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'wc-ganday-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      if (opts && opts.toast) opts.toast(pt('exportOk'), 'ok');
    } catch (e) {
      if (opts && opts.toast) opts.toast(pt('importErr'));
    }
  }

  function importBackup(rawText) {
    var parsed = parseBackupPayload(rawText);
    if (!parsed) return false;
    if (parsed.favPlaces) saveJson(KEYS.favPlaces, parsed.favPlaces);
    if (parsed.favPhrases) saveJson(KEYS.favPhrases, parsed.favPhrases);
    if (parsed.history) saveJson(KEYS.history, parsed.history);
    if (parsed.homeCfg) saveJson(KEYS.homeCfg, parsed.homeCfg);
    if (parsed.theme) applyTheme(parsed.theme);
    if (parsed.lang === 'auto' || parsed.lang === null) {
      try { localStorage.removeItem(KEYS.lang); } catch (e) {}
      if (opts && opts.onResetAutoLang) opts.onResetAutoLang();
    } else if (parsed.lang && opts && opts.setLanguage) {
      opts.setLanguage(parsed.lang, true);
    }
    applyHomeCfg();
    renderPanel();
    if (opts && opts.onDataCleared) opts.onDataCleared();
    return true;
  }

  var api = {
    init: function (config) {
      opts = config;
      panelBody = document.getElementById('personal-body');
      quickThemeBtn = document.getElementById('theme-toggle');
      if (quickThemeBtn) quickThemeBtn.addEventListener('click', cycleTheme);
      applyTheme(getTheme());
      applyHomeCfg();
      renderPanel();
      var titleEl = document.getElementById('personal-title');
      if (titleEl) titleEl.textContent = pt('panelTitle');
    },
    onLanguageChange: function () {
      var titleEl = document.getElementById('personal-title');
      if (titleEl) titleEl.textContent = pt('panelTitle');
      applyTheme(getTheme());
      renderPanel();
    },
    getTheme: getTheme,
    applyTheme: applyTheme,
    isFavPlace: isFavPlace,
    toggleFavPlace: toggleFavPlace,
    addHistory: addHistory,
    isFavPhrase: isFavPhrase,
    toggleFavPhrase: toggleFavPhrase,
    parseBackupPayload: parseBackupPayload,
    exportBackup: exportBackup,
    importBackup: importBackup,
    saveBtnLabel: function (on) { return on ? ('★ ' + pt('savedBtn')) : ('☆ ' + pt('saveBtn')); }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCFavorites = api;
})();

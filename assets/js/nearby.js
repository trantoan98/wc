/* Unified "Địa điểm xung quanh tôi" module: GPS + OSM + OSRM walking distance + Google Maps Directions + 3-tier WC access classifier */
(function (root) {
  'use strict';

  var CUSTOMER_SHOPS = {
    convenience: 1, supermarket: 1, department_store: 1, mall: 1,
    chemist: 1, drugstore: 1, doityourself: 1, hardware: 1
  };
  var CUSTOMER_AMENITIES = {
    restaurant: 1, cafe: 1, fast_food: 1, bar: 1, pub: 1,
    food_court: 1, fuel: 1, bank: 1, pharmacy: 1
  };
  var CUSTOMER_CATS = {
    konbini: 1, supermarket: 1, mallToilet: 1, drugstore: 1, homeCenter: 1
  };
  var WC_CATS = {
    wcNearby: 1, publicToilet: 1, wheelchairToilet: 1, ostomateToilet: 1,
    babyToilet: 1, stationToilet: 1, mallToilet: 1, toilet24h: 1, konbini: 1, supermarket: 1
  };
  var HUB_TABS = [
    { cat: 'wcNearby',   ico: '🚻', key: 'tabWc',      mode: 'walking', isWc: true },
    { cat: 'konbini',    ico: '🏪', key: 'tabKonbini', mode: 'walking', isWc: true },
    { cat: 'gasStation', ico: '⛽', key: 'tabGas',     mode: 'driving', isWc: false },
    { cat: 'atm',        ico: '🏧', key: 'tabAtm',     mode: 'walking', isWc: false },
    { cat: 'parking',    ico: '🅿️', key: 'tabParking', mode: 'driving', isWc: false }
  ];

  function classifyToilet(info) {
    var tags = (info && info.tags) || {};
    var flags = String((info && info.flags) || '');
    var catKey = String((info && info.catKey) || '');
    var access = String(tags.access || '').trim().toLowerCase();
    var tAccess = String(tags['toilets:access'] || '').trim().toLowerCase();
    var shop = String(tags.shop || '').trim().toLowerCase();
    var amenity = String(tags.amenity || '').trim().toLowerCase();

    if (access === 'customers' || tAccess === 'customers' || flags.indexOf('c') >= 0) {
      return 'customers';
    }
    if (access === 'yes' || access === 'public' || access === 'permissive' ||
        tAccess === 'yes' || tAccess === 'public' || tAccess === 'permissive' ||
        flags.indexOf('p') >= 0) {
      return 'public';
    }
    if (CUSTOMER_SHOPS[shop] || CUSTOMER_AMENITIES[amenity] || CUSTOMER_CATS[catKey]) {
      return 'customers';
    }
    return 'unknown';
  }

  function isWcCategory(catKey) {
    return !!WC_CATS[catKey];
  }

  function buildGmapsDirectionsUrl(origin, dest, mode) {
    var travel = mode === 'driving' ? 'driving' : 'walking';
    var url = 'https://www.google.com/maps/dir/?api=1';
    if (origin && origin.lat != null && origin.lon != null) {
      url += '&origin=' + encodeURIComponent(origin.lat + ',' + origin.lon);
    }
    url += '&destination=' + encodeURIComponent(dest.lat + ',' + dest.lon) + '&travelmode=' + travel;
    return url;
  }

  var api = {
    classifyToilet: classifyToilet,
    isWcCategory: isWcCategory,
    buildGmapsDirectionsUrl: buildGmapsDirectionsUrl,
    HUB_TABS: HUB_TABS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCNearby = api;

  if (typeof document === 'undefined') return;

  var opts = null;
  var el = {};
  var activeTab = 'wcNearby';
  var activeClassFilter = 'all'; // all | public | customers | unknown
  var lastOrigin = null;
  var lastItems = [];
  var lastWalkSorted = false;
  var lastRadius = 0;
  var reqId = 0;
  var hasSearched = false;

  function nt(key) { return (opts && opts.trSection('nearby', key)) || key; }
  function mt(key, vars) {
    var s = (opts && opts.trSection('map', key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', String(vars[k])); });
    return s;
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
  function dirLabel(deg) {
    var keys = ['dirN', 'dirNE', 'dirE', 'dirSE', 'dirS', 'dirSW', 'dirW', 'dirNW'];
    return mt(keys[Math.round((deg || 0) / 45) % 8]);
  }
  function currentTabDef() {
    for (var i = 0; i < HUB_TABS.length; i++) if (HUB_TABS[i].cat === activeTab) return HUB_TABS[i];
    return HUB_TABS[0];
  }
  function accessBadgeMeta(cls) {
    if (cls === 'public') return { cls: 'acc-public', ico: '🟢', text: nt('classPublicShort'), full: nt('classPublic') };
    if (cls === 'customers') return { cls: 'acc-customers', ico: '🟠', text: nt('classCustomersShort'), full: nt('classCustomers') };
    return { cls: 'acc-unknown', ico: '⚪', text: nt('classUnknownShort'), full: nt('classUnknown') };
  }

  function renderTabs() {
    if (!el.tabs) return;
    el.tabs.textContent = '';
    HUB_TABS.forEach(function (tb) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'nearby-tab' + (activeTab === tb.cat ? ' active' : '');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', activeTab === tb.cat ? 'true' : 'false');
      b.textContent = tb.ico + ' ' + nt(tb.key);
      b.addEventListener('click', function () {
        if (activeTab === tb.cat && hasSearched) return;
        activeTab = tb.cat;
        activeClassFilter = 'all';
        renderTabs();
        var activeOrg = window.WCMaps ? WCMaps.getActiveOrigin() : null;
        if (hasSearched || activeOrg) runSearch(false);
        else renderResults();
      });
      el.tabs.appendChild(b);
    });
  }

  function renderLegend() {
    if (!el.legend) return;
    el.legend.textContent = '';
    var title = document.createElement('span');
    title.className = 'nearby-legend-title';
    title.textContent = nt('legendTitle');
    el.legend.appendChild(title);
    [['acc-public', '🟢', 'classPublic', 'classPublicDesc'],
     ['acc-customers', '🟠', 'classCustomers', 'classCustomersDesc'],
     ['acc-unknown', '⚪', 'classUnknown', 'classUnknownDesc']].forEach(function (p) {
      var item = document.createElement('div');
      item.className = 'nearby-legend-item';
      var badge = document.createElement('span');
      badge.className = 'acc-pill ' + p[0];
      badge.textContent = p[1] + ' ' + nt(p[2]);
      var desc = document.createElement('span');
      desc.className = 'nearby-legend-desc';
      desc.textContent = nt(p[3]);
      item.appendChild(badge);
      item.appendChild(desc);
      el.legend.appendChild(item);
    });
  }

  function renderClassFilters(tabDef) {
    if (!el.classFilters) return;
    el.classFilters.textContent = '';
    if (!tabDef.isWc || !lastItems.length) { el.classFilters.hidden = true; return; }
    var counts = { all: lastItems.length, public: 0, customers: 0, unknown: 0 };
    lastItems.forEach(function (it) {
      var c = it.accessClass || 'unknown';
      if (counts[c] != null) counts[c]++;
    });
    var defs = [
      { id: 'all', label: nt('classAll') + ' (' + counts.all + ')' },
      { id: 'public', label: '🟢 ' + nt('classPublicShort') + ' (' + counts.public + ')' },
      { id: 'customers', label: '🟠 ' + nt('classCustomersShort') + ' (' + counts.customers + ')' },
      { id: 'unknown', label: '⚪ ' + nt('classUnknownShort') + ' (' + counts.unknown + ')' }
    ];
    defs.forEach(function (df) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sort-chip' + (activeClassFilter === df.id ? ' active' : '');
      b.setAttribute('aria-pressed', activeClassFilter === df.id ? 'true' : 'false');
      b.textContent = df.label;
      b.addEventListener('click', function () {
        activeClassFilter = df.id;
        renderResults();
      });
      el.classFilters.appendChild(b);
    });
    el.classFilters.hidden = false;
  }

  function renderResults() {
    if (!el.list || !opts) return;
    var tabDef = currentTabDef();
    el.list.textContent = '';
    if (el.legend) el.legend.hidden = !tabDef.isWc;

    var activeOrg = window.WCMaps ? WCMaps.getActiveOrigin() : null;
    if (el.findBtn) el.findBtn.textContent = activeOrg && activeOrg.isCustom ? ('📍 ' + nt('useAddrBtn')) : ('📍 ' + nt('findBtn'));
    if (el.openMapBtn) { el.openMapBtn.textContent = '🗺️ ' + nt('openMapBtn'); el.openMapBtn.hidden = !hasSearched && !activeOrg; }

    if (!hasSearched) {
      if (el.classFilters) el.classFilters.hidden = true;
      if (el.status) el.status.textContent = nt('emptyPrompt');
      return;
    }

    renderClassFilters(tabDef);
    var shown = tabDef.isWc && activeClassFilter !== 'all'
      ? lastItems.filter(function (it) { return (it.accessClass || 'unknown') === activeClassFilter; })
      : lastItems;
    shown = shown.slice(0, 10);

    if (el.status) {
      if (!lastItems.length) {
        el.status.textContent = nt('emptyNone');
      } else if (!shown.length) {
        el.status.textContent = nt('emptyFilter');
      } else {
        var sortTxt = lastWalkSorted ? ('🚶 ' + nt('walkSorted')) : nt('straightSorted');
        el.status.textContent = mt('foundCount', { n: shown.length }) + (lastRadius ? (' · ' + mt('radiusLabel', { r: fmtDist(lastRadius) })) : '') + ' · ' + sortTxt;
      }
    }

    shown.forEach(function (it, idx) {
      var li = document.createElement('li');
      li.className = 'nearby-card' + (idx === 0 ? ' is-nearest' : '');

      var top = document.createElement('div');
      top.className = 'nearby-card-top';
      var rank = document.createElement('span');
      rank.className = 'res-rank' + (idx === 0 ? ' first' : '');
      rank.textContent = String(idx + 1);
      top.appendChild(rank);

      var main = document.createElement('div');
      main.className = 'nearby-card-main';
      var titleRow = document.createElement('div');
      titleRow.className = 'res-title-row';
      var title = document.createElement('strong');
      title.className = 'res-title';
      title.textContent = it.name;
      titleRow.appendChild(title);
      if (idx === 0) {
        var np = document.createElement('span');
        np.className = 'res-nearest-pill';
        np.textContent = mt('nearestBadge');
        titleRow.appendChild(np);
      }
      main.appendChild(titleRow);

      if (it.sub) {
        var sub = document.createElement('p');
        sub.className = 'res-sub';
        sub.textContent = it.sub;
        main.appendChild(sub);
      }

      var bRow = document.createElement('div');
      bRow.className = 'res-badges';
      if (tabDef.isWc) {
        var am = accessBadgeMeta(it.accessClass || 'unknown');
        var ap = document.createElement('span');
        ap.className = 'acc-pill ' + am.cls;
        ap.title = am.full;
        ap.textContent = am.ico + ' ' + am.text;
        bRow.appendChild(ap);
      }
      (it.badges || []).forEach(function (bd) {
        var sp = document.createElement('span');
        sp.className = 'res-badge';
        sp.textContent = bd;
        bRow.appendChild(sp);
      });
      if (bRow.children.length) main.appendChild(bRow);

      var isWalk = it.walkDist != null && isFinite(it.walkDist);
      var distM = isWalk ? it.walkDist : it.dist;
      var durS = isWalk && it.walkDur != null && isFinite(it.walkDur) ? it.walkDur : (distM / 75) * 60;
      var meta = document.createElement('p');
      meta.className = 'nearby-dist-line';
      meta.textContent = (isWalk ? '🚶 ' : '') + fmtDist(distM) + ' · ~' + fmtDur(durS) + (isWalk ? (' ' + mt('walkDistTag')) : '') + ' · ' + dirLabel(it.dirDeg);
      main.appendChild(meta);
      top.appendChild(main);
      li.appendChild(top);

      var acts = document.createElement('div');
      acts.className = 'nearby-card-actions';

      var gm = document.createElement('a');
      gm.className = 'btn btn-solid nearby-gm-btn';
      gm.target = '_blank'; gm.rel = 'noopener';
      gm.href = buildGmapsDirectionsUrl(lastOrigin, it, tabDef.mode);
      gm.textContent = nt('gmapsDirBtn');
      acts.appendChild(gm);

      var inApp = document.createElement('button');
      inApp.type = 'button';
      inApp.className = 'btn btn-line nearby-route-btn';
      inApp.textContent = '🧭 ' + nt('inAppDirBtn');
      inApp.addEventListener('click', function () {
        if (window.WCMaps && WCMaps.openRouteTo && lastOrigin) {
          WCMaps.openRouteTo(lastOrigin, it, tabDef.mode === 'driving' ? 'drive' : 'walk');
        }
      });
      acts.appendChild(inApp);

      if (window.WCFavorites) {
        var fav = document.createElement('button');
        fav.type = 'button';
        var on = WCFavorites.isFavPlace(it.lat, it.lon);
        fav.className = 'fav-btn' + (on ? ' on' : '');
        fav.textContent = on ? '★' : '☆';
        fav.setAttribute('aria-pressed', on ? 'true' : 'false');
        fav.setAttribute('aria-label', WCFavorites.saveBtnLabel(on));
        fav.addEventListener('click', function () {
          var now = WCFavorites.toggleFavPlace({ label: it.name, sub: it.sub || '', lat: it.lat, lon: it.lon });
          fav.classList.toggle('on', now);
          fav.textContent = now ? '★' : '☆';
          fav.setAttribute('aria-pressed', now ? 'true' : 'false');
          fav.setAttribute('aria-label', WCFavorites.saveBtnLabel(now));
        });
        acts.appendChild(fav);
      }

      li.appendChild(acts);
      el.list.appendChild(li);
    });
  }

  function runSearch(forceFreshGps) {
    if (!window.WCMaps || !WCMaps.searchNearbyWithWalk) return;
    var rid = ++reqId;
    hasSearched = true;
    el.status.textContent = nt('loading');
    el.findBtn.classList.add('is-loading');

    var activeOrg = WCMaps.getActiveOrigin();
    var originPromise = (activeOrg && activeOrg.isCustom && !forceFreshGps)
      ? Promise.resolve(activeOrg)
      : (activeOrg && !forceFreshGps ? Promise.resolve(activeOrg) : WCMaps.requestGps(forceFreshGps));

    originPromise.then(function (origin) {
      if (rid !== reqId) return;
      lastOrigin = origin;
      lastWalkSorted = false;
      return WCMaps.searchNearbyWithWalk(activeTab, origin, function (partial) {
        if (rid !== reqId) return;
        lastItems = partial.items || [];
        lastRadius = partial.radius || 0;
        lastWalkSorted = !!partial.walkSorted;
        renderResults();
      });
    }).catch(function (e) {
      if (rid !== reqId) return;
      var key = e && e.message === 'nogeo' ? 'noGeo' : (e && e.code === 1 ? 'denied' : 'locationError');
      el.status.textContent = opts.trCore(key);
    }).then(function () {
      if (rid === reqId && el.findBtn) el.findBtn.classList.remove('is-loading');
    });
  }

  function applyStaticI18n() {
    if (!el.title || !opts) return;
    el.title.textContent = nt('title');
    el.sub.textContent = nt('subtitle');
    el.source.textContent = nt('sourceNote');
    renderTabs();
    renderLegend();
    renderResults();
  }

  api.init = function (config) {
    opts = config;
    el.title = document.getElementById('nearby-title');
    el.sub = document.getElementById('nearby-sub');
    el.tabs = document.getElementById('nearby-tabs');
    el.findBtn = document.getElementById('nearby-find-btn');
    el.openMapBtn = document.getElementById('nearby-map-btn');
    el.legend = document.getElementById('nearby-legend');
    el.classFilters = document.getElementById('nearby-class-filters');
    el.status = document.getElementById('nearby-status');
    el.list = document.getElementById('nearby-list');
    el.source = document.getElementById('nearby-source');
    if (!el.tabs) return;

    el.findBtn.addEventListener('click', function () {
      var active = window.WCMaps ? WCMaps.getActiveOrigin() : null;
      runSearch(!(active && active.isCustom));
    });
    el.openMapBtn.addEventListener('click', function () {
      if (window.WCMaps) WCMaps.openCategory(activeTab);
    });
    applyStaticI18n();
  };
  api.onLanguageChange = applyStaticI18n;
  api.onOriginChanged = function (origin) {
    if (origin && hasSearched) runSearch(false);
    else renderResults();
  };
  api.accessBadgeMeta = accessBadgeMeta;
})(typeof window !== 'undefined' ? window : globalThis);

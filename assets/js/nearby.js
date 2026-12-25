/* Unified "Địa điểm xung quanh tôi" module: GPS + OSM + OSRM walking distance + Google Maps Directions + 3-tier classifier + 8 WC filters + full honest card metadata */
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
    { cat: 'wcNearby',     ico: '🚻', key: 'tabWc',        mode: 'walking',   routeMode: 'walk',    isWc: true },
    { cat: 'konbini',      ico: '🏪', key: 'tabKonbini',   mode: 'walking',   routeMode: 'walk',    isWc: true },
    { cat: 'bikeParking',  ico: '🚲', key: 'tabBikePark',  mode: 'bicycling', routeMode: 'bike',    isWc: false },
    { cat: 'mopedParking', ico: '🛵', key: 'tabMopedPark', mode: 'driving',   routeMode: 'moped50', isWc: false },
    { cat: 'gasStation',   ico: '⛽', key: 'tabGas',       mode: 'driving',   routeMode: 'drive',   isWc: false },
    { cat: 'atm',          ico: '🏧', key: 'tabAtm',       mode: 'walking',   routeMode: 'walk',    isWc: false },
    { cat: 'parking',      ico: '🅿️', key: 'tabParking',   mode: 'driving',   routeMode: 'drive',   isWc: false }
  ];
  var WC_FILTERS = [
    { id: 'all',        ico: '',   key: 'filterAll' },
    { id: 'free',       ico: '🆓', key: 'filterFree' },
    { id: 'paid',       ico: '💴', key: 'filterPaid' },
    { id: '24h',        ico: '🕒', key: 'filter24h' },
    { id: 'wheelchair', ico: '♿', key: 'filterWheelchair' },
    { id: 'male',       ico: '🚹', key: 'filterMale' },
    { id: 'female',     ico: '🚺', key: 'filterFemale' },
    { id: 'unisex',     ico: '🚻', key: 'filterUnisex' }
  ];
  var QUICK_FILTERS = [
    { id: 'openOsm',     ico: '🟢', key: 'filterOpenOsm' },
    { id: 'nightSafe',   ico: '🌙', key: 'filterNightSafe' },
    { id: 'gateInside',  ico: '🎫', key: 'filterGateInside' },
    { id: 'gateOutside', ico: '🚶', key: 'filterGateOutside' },
    { id: 'nursing',     ico: '🤱', key: 'filterNursing' },
    { id: 'ostomate',    ico: '🏥', key: 'filterOstomate' },
    { id: 'seated',      ico: '🚽', key: 'filterSeated' },
    { id: 'washlet',     ico: '💦', key: 'filterWashlet' },
    { id: 'squat',       ico: '',   key: 'filterSquat' }
  ];

  function classifyToilet(info) {
    var tags = (info && info.tags) || {};
    var flags = String((info && info.flags) || '');
    var catKey = String((info && info.catKey) || '');
    var access = String(tags.access || '').trim().toLowerCase();
    var tAccess = String(tags['toilets:access'] || '').trim().toLowerCase();
    var shop = String(tags.shop || '').trim().toLowerCase();
    var amenity = String(tags.amenity || '').trim().toLowerCase();
    var isStandalone = amenity === 'toilets';
    var isCommercial = !!(CUSTOMER_SHOPS[shop] || CUSTOMER_AMENITIES[amenity] || CUSTOMER_CATS[catKey]);

    if (tAccess === 'customers' || flags.indexOf('c') >= 0) {
      return 'customers';
    }
    if (tAccess === 'yes' || tAccess === 'public' || tAccess === 'permissive') {
      return 'public';
    }
    if (isCommercial && !isStandalone) {
      // Do not treat shop-level access=yes (public store entry) as confirmed public toilet access.
      return 'customers';
    }
    if (access === 'customers') {
      return 'customers';
    }
    if (access === 'yes' || access === 'public' || access === 'permissive' || flags.indexOf('p') >= 0) {
      return 'public';
    }
    return 'unknown';
  }

  function isWcCategory(catKey) {
    return !!WC_CATS[catKey];
  }

  function matchesWcFilter(it, filterId) {
    if (!filterId || filterId === 'all') return true;
    if (!it) return false;
    if (filterId === 'free') return it.feeStatus === 'free';
    if (filterId === 'paid') return it.feeStatus === 'paid';
    if (filterId === '24h') return !!it.is24h;
    if (filterId === 'wheelchair') return it.wheelchairStatus === 'yes' || !!it.isWheelchair;
    if (filterId === 'male') return !!it.isMale;
    if (filterId === 'female') return !!it.isFemale;
    if (filterId === 'unisex') return !!it.isUnisex;
    if (filterId === 'openOsm') return !!it.is24h || (it.hoursConfidence === 'high' && it.hoursState === 'open');
    if (filterId === 'nightSafe') return !!(it.isNightSafe || it.is24h || it.nightTier || it.isKonbini || it.isRoadside);
    if (filterId === 'gateInside') return it.gateStatus === 'inside';
    if (filterId === 'gateOutside') return it.gateStatus === 'outside';
    if (filterId === 'nursing') return !!it.hasNursing;
    if (filterId === 'baby') return !!(it.hasNursing || it.isBaby || it.hasChangingTable || it.catKey === 'babyToilet');
    if (filterId === 'indoor') return !!(it.isIndoor || it.catKey === 'stationToilet' || it.catKey === 'mallToilet' || /(駅|モール|デパート|百貨|商業|ビル|地下|station|mall|department|arcade|underground)/i.test(String(it.name || '') + ' ' + String(it.sub || '')));
    if (filterId === 'ostomate') return !!it.isOstomate;
    if (filterId === 'seated') return !!it.hasSeated;
    if (filterId === 'washlet') return !!it.hasWashlet;
    if (filterId === 'squat') return !!it.hasSquat;
    return true;
  }

  function buildGmapsDirectionsUrl(origin, dest, mode) {
    var travel = mode === 'driving' || mode === 'drive' || mode === 'moped50'
      ? 'driving'
      : (mode === 'bicycling' || mode === 'bike' ? 'bicycling' : 'walking');
    var url = 'https://www.google.com/maps/dir/?api=1';
    if (origin && origin.lat != null && origin.lon != null) {
      url += '&origin=' + encodeURIComponent(origin.lat + ',' + origin.lon);
    }
    url += '&destination=' + encodeURIComponent(dest.lat + ',' + dest.lon) + '&travelmode=' + travel;
    return url;
  }

  function sourceLabel(src, trNearby) {
    if (src === 'overpass') return trNearby('srcOverpass');
    if (src === 'qlever') return trNearby('srcQlever');
    if (src === 'nominatim') return trNearby('srcNominatim');
    if (src === 'local') return trNearby('srcLocal');
    return 'OpenStreetMap';
  }

  function buildMetaList(it, isWc, trNearby, fmtDistFn, fmtDurFn, dirStr) {
    var dl = document.createElement('dl');
    dl.className = 'meta-grid';
    function addRow(labelKey, valText, cls) {
      var wrap = document.createElement('div');
      wrap.className = 'meta-row' + (cls ? ' ' + cls : '');
      var dt = document.createElement('dt');
      dt.textContent = trNearby(labelKey);
      var dd = document.createElement('dd');
      dd.textContent = valText;
      wrap.appendChild(dt);
      wrap.appendChild(dd);
      dl.appendChild(wrap);
    }
    var isWalk = it.walkDist != null && isFinite(it.walkDist);
    var distM = isWalk ? it.walkDist : it.dist;
    var durS = isWalk && it.walkDur != null && isFinite(it.walkDur) ? it.walkDur : (distM / 75) * 60;

    addRow('metaAddr', it.sub ? it.sub : trNearby('noAddrValue'), 'meta-wide');
    addRow(
      'metaWalkDist',
      (isWalk ? '🚶 ' : '') + fmtDistFn(distM) + (isWalk ? '' : (' (' + trNearby('straightNote') + ')')) + (dirStr ? (' · ' + dirStr) : ''),
      'meta-num'
    );
    addRow(
      'metaWalkTime',
      '~' + fmtDurFn(durS) + (isWalk ? '' : (' (' + trNearby('estTimeNote') + ')')),
      'meta-num'
    );
    if (isWc && (it.level || it.gateStatus)) {
      var flParts = [];
      if (it.level) flParts.push('🏢 ' + it.level);
      if (it.gateStatus === 'inside') flParts.push('🎫 ' + trNearby('gateInside'));
      else if (it.gateStatus === 'outside') flParts.push('🚶 ' + trNearby('gateOutside'));
      addRow('metaFloor', flParts.join(' · '), 'meta-wide');
    }
    if (isWc || (it.feeStatus && it.feeStatus !== 'unknown')) {
      var feeTxt = it.feeStatus === 'free'
        ? trNearby('feeFree')
        : (it.feeStatus === 'paid' ? (trNearby('feePaid') + (it.feeCharge ? (' (' + it.feeCharge + ')') : '')) : trNearby('unknownValue'));
      addRow('metaFee', feeTxt);
    }
    var hoursTxt = it.is24h
      ? trNearby('hours24h')
      : (it.openingHours ? String(it.openingHours) : trNearby('unknownValue'));
    if (!it.is24h && it.hoursConfidence === 'high') {
      if (it.hoursState === 'open') hoursTxt += ' · 🟢 ' + trNearby('hoursStatusOpen');
      else if (it.hoursState === 'closed') hoursTxt += ' · 🔴 ' + trNearby('hoursStatusClosed');
    }
    addRow('metaHours', hoursTxt);
    if (isWc) {
      var wcTxt = (it.wheelchairStatus === 'yes' || it.isWheelchair)
        ? ('♿ ' + trNearby('wcYes'))
        : (it.wheelchairStatus === 'limited' ? trNearby('wcLimited')
          : (it.wheelchairStatus === 'no' ? trNearby('wcNo') : trNearby('unknownValue')));
      addRow('metaWheelchair', wcTxt);
      var extras = [];
      if (it.hasNursing) extras.push('🤱 ' + trNearby('extraNursing'));
      if (it.hasSeated) extras.push('🚽 ' + trNearby('extraSeated'));
      if (it.hasWashlet) extras.push('💦 ' + trNearby('extraWashlet'));
      if (it.hasSquat) extras.push(trNearby('extraSquat'));
      if (it.paperStatus === 'yes') extras.push('🧻 ' + trNearby('extraPaper'));
      if (it.handwashStatus === 'yes') extras.push('🧼 ' + trNearby('extraHandwash'));
      if (it.isIndoor) extras.push('🏠 ' + trNearby('extraIndoor'));
      if (extras.length) addRow('metaExtras', extras.join(' · '), 'meta-wide');
    }
    addRow('metaSource', sourceLabel(it.dataSource, trNearby), 'meta-wide meta-src');
    return dl;
  }

  var api = {
    classifyToilet: classifyToilet,
    isWcCategory: isWcCategory,
    matchesWcFilter: matchesWcFilter,
    buildGmapsDirectionsUrl: buildGmapsDirectionsUrl,
    buildMetaList: buildMetaList,
    sourceLabel: sourceLabel,
    HUB_TABS: HUB_TABS,
    WC_FILTERS: WC_FILTERS,
    QUICK_FILTERS: QUICK_FILTERS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCNearby = api;

  if (typeof document === 'undefined') return;

  var opts = null;
  var el = {};
  var activeTab = 'wcNearby';
  var activeClassFilter = 'all'; // all | public | customers | unknown
  var activeWcFilter = 'all';    // all | free | paid | 24h | wheelchair | male | female | unisex | openOsm | gateInside | gateOutside | nursing | ostomate
  var lastOrigin = null;
  var lastItems = [];
  var lastWalkSorted = false;
  var lastRadius = 0;
  var lastApiState = null;
  var reqId = 0;
  var hasSearched = false;
  var isCollapsed = false;

  function nt(key, vars) {
    var s = (opts && opts.trSection('nearby', key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(String(vars[k])); });
    return s;
  }
  function mt(key, vars) {
    var s = (opts && opts.trSection('map', key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(String(vars[k])); });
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
    return mt(keys[Math.round(((deg || 0) + 360) % 360 / 45) % 8]);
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
        if (activeTab === tb.cat && hasSearched) {
          isCollapsed = !isCollapsed;
          renderResults();
          return;
        }
        activeTab = tb.cat;
        activeClassFilter = 'all';
        activeWcFilter = 'all';
        isCollapsed = false;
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

  function renderWcFilters(tabDef) {
    if (!el.wcFilters) return;
    el.wcFilters.textContent = '';
    if (!tabDef.isWc || !lastItems.length) { el.wcFilters.hidden = true; return; }
    var classPool = activeClassFilter !== 'all'
      ? lastItems.filter(function (it) { return (it.accessClass || 'unknown') === activeClassFilter; })
      : lastItems;
    WC_FILTERS.concat(QUICK_FILTERS).forEach(function (wf) {
      var cnt = wf.id === 'all'
        ? classPool.length
        : classPool.filter(function (it) { return matchesWcFilter(it, wf.id); }).length;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sort-chip' + (activeWcFilter === wf.id ? ' active' : '');
      b.setAttribute('aria-pressed', activeWcFilter === wf.id ? 'true' : 'false');
      b.textContent = (wf.ico ? wf.ico + ' ' : '') + nt(wf.key) + ' (' + cnt + ')';
      b.addEventListener('click', function () {
        activeWcFilter = wf.id === activeWcFilter && wf.id !== 'all' ? 'all' : wf.id;
        renderResults();
      });
      el.wcFilters.appendChild(b);
    });
    el.wcFilters.hidden = false;
  }

  function renderResults() {
    if (!el.list || !opts) return;
    var tabDef = currentTabDef();
    el.list.textContent = '';
    if (el.legendFold) el.legendFold.hidden = !tabDef.isWc;
    if (el.legend) el.legend.hidden = !tabDef.isWc;

    var activeOrg = window.WCMaps ? WCMaps.getActiveOrigin() : null;
    if (el.findBtn) el.findBtn.textContent = activeOrg && activeOrg.isCustom ? ('📍 ' + nt('useAddrBtn')) : ('📍 ' + nt('findBtn'));
    if (el.openMapBtn) { el.openMapBtn.textContent = '🗺️ ' + nt('openMapBtn'); el.openMapBtn.hidden = !hasSearched && !activeOrg; }

    if (!hasSearched) {
      if (el.collapseBtn) el.collapseBtn.hidden = true;
      if (el.collapseBottom) el.collapseBottom.hidden = true;
      if (el.filtersFold) el.filtersFold.hidden = true;
      if (el.classFilters) el.classFilters.hidden = true;
      if (el.wcFilters) el.wcFilters.hidden = true;
      el.list.hidden = false;
      if (el.status) el.status.textContent = nt('emptyPrompt');
      return;
    }

    var filteredPool = lastItems.filter(function (it) {
      if (tabDef.isWc && activeClassFilter !== 'all' && (it.accessClass || 'unknown') !== activeClassFilter) return false;
      if (tabDef.isWc && activeWcFilter !== 'all' && !matchesWcFilter(it, activeWcFilter)) return false;
      return true;
    });
    if (tabDef.isWc && activeWcFilter === 'nightSafe') {
      filteredPool.sort(function (a, b) {
        var effA = (a.walkDist != null && isFinite(a.walkDist) ? a.walkDist : a.dist) - ((a.nightTier === 'confirmed' || a.is24h) ? 120 : 0);
        var effB = (b.walkDist != null && isFinite(b.walkDist) ? b.walkDist : b.dist) - ((b.nightTier === 'confirmed' || b.is24h) ? 120 : 0);
        return effA - effB;
      });
    }
    var shown = filteredPool.slice(0, 10);

    if (el.collapseBtn) {
      el.collapseBtn.hidden = false;
      el.collapseBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
      el.collapseBtn.textContent = isCollapsed
        ? ('▼ ' + nt('expandListBtn') + (shown.length ? (' (' + shown.length + ')') : ''))
        : ('▲ ' + nt('collapseListBtn'));
    }

    var apiBusy = !!(lastApiState && (lastApiState.rateLimited || lastApiState.overloaded));
    if (el.status) {
      if (!lastItems.length) {
        el.status.textContent = apiBusy ? nt('apiOverloaded') : nt('emptyNone');
      } else if (!shown.length) {
        el.status.textContent = nt('emptyFilter');
      } else {
        var sortTxt = lastWalkSorted ? ('🚶 ' + nt('walkSorted')) : nt('straightSorted');
        var statusTxt = mt('foundCount', { n: shown.length }) + (lastRadius ? (' · ' + mt('radiusLabel', { r: fmtDist(lastRadius) })) : '') + ' · ' + sortTxt;
        if (apiBusy && (!lastApiState || (!lastApiState.hadLiveOverpass && !lastApiState.hadLiveBackup))) statusTxt += ' · ' + nt('apiPartialNote');
        el.status.textContent = statusTxt;
      }
    }

    if (isCollapsed) {
      if (el.filtersFold) el.filtersFold.hidden = true;
      if (el.classFilters) el.classFilters.hidden = true;
      if (el.wcFilters) el.wcFilters.hidden = true;
      el.list.hidden = true;
      if (el.collapseBottom) el.collapseBottom.hidden = true;
      return;
    }

    el.list.hidden = false;
    renderClassFilters(tabDef);
    renderWcFilters(tabDef);
    if (el.filtersFold) {
      el.filtersFold.hidden = !tabDef.isWc || !lastItems.length;
      if (el.filtersSummary) {
        var baseLbl = String(nt('filterTitle')).replace(/[:：]\s*$/, '');
        var activeCount = (activeClassFilter !== 'all' ? 1 : 0) + (activeWcFilter !== 'all' ? 1 : 0);
        el.filtersSummary.textContent = '🎛️ ' + baseLbl + (activeCount ? (' (' + activeCount + ')') : '');
      }
    }

    if (tabDef.isWc && activeWcFilter === 'nightSafe') {
      var nNote = document.createElement('li');
      nNote.className = 'night-mode-note';
      nNote.textContent = '🌙 ' + nt('nightModeHint');
      el.list.appendChild(nNote);
    }

    if (lastItems.length && !shown.length) {
      if (el.collapseBottom) el.collapseBottom.hidden = true;
      var resetLi = document.createElement('li');
      resetLi.className = 'nearby-empty-filter';
      var resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn btn-line';
      resetBtn.textContent = mt('showAllBtn');
      resetBtn.addEventListener('click', function () {
        activeClassFilter = 'all';
        activeWcFilter = 'all';
        renderResults();
      });
      resetLi.appendChild(resetBtn);
      el.list.appendChild(resetLi);
      return;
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
      var dyBadges = (window.WCProviders && WCProviders.buildItemBadges) ? WCProviders.buildItemBadges(it, activeTab) : (it.badges || []);
      dyBadges.forEach(function (bd) {
        var sp = document.createElement('span');
        sp.className = 'res-badge';
        sp.textContent = bd;
        bRow.appendChild(sp);
      });
      if (bRow.children.length) main.appendChild(bRow);

      top.appendChild(main);
      li.appendChild(top);
      var pNote = window.WCFavorites && WCFavorites.getPlaceNote ? WCFavorites.getPlaceNote(it.lat, it.lon) : null;
      if (pNote) {
        var nBadge = document.createElement('div');
        nBadge.className = 'place-note-badge';
        nBadge.textContent = WCFavorites.formatNoteBadge(pNote);
        li.appendChild(nBadge);
      }
      if (tabDef.isWc && window.WCReviews && WCReviews.buildSummaryEl) {
        var commEl = WCReviews.buildSummaryEl(it);
        if (commEl) li.appendChild(commEl);
      }
      li.appendChild(buildMetaList(it, tabDef.isWc, nt, fmtDist, fmtDur, dirLabel(it.dirDeg)));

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
          WCMaps.openRouteTo(lastOrigin, it, tabDef.routeMode || (tabDef.mode === 'driving' ? 'drive' : 'walk'));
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
        if (WCFavorites.openNoteEditor) {
          var nbBtn = document.createElement('button');
          nbBtn.type = 'button';
          nbBtn.className = 'res-mini-btn' + (pNote ? ' has-note' : '');
          nbBtn.textContent = '📝';
          nbBtn.title = opts.trSection('personal', 'noteBtn');
          nbBtn.setAttribute('aria-label', opts.trSection('personal', 'noteBtn'));
          nbBtn.addEventListener('click', function () {
            WCFavorites.openNoteEditor({ label: it.name, lat: it.lat, lon: it.lon }, function () { renderResults(); });
          });
          acts.appendChild(nbBtn);
        }
      }

      if (tabDef.isWc && window.WCReviews && WCReviews.appendCardButtons) {
        WCReviews.appendCardButtons(acts, { label: it.name, lat: it.lat, lon: it.lon }, function () { renderResults(); });
      }

      if (window.WCMaps && WCMaps.sharePlace) {
        var sh = document.createElement('button');
        sh.type = 'button';
        sh.className = 'res-mini-btn';
        sh.textContent = '↗';
        sh.title = nt('sharePlaceBtn');
        sh.setAttribute('aria-label', nt('sharePlaceBtn'));
        sh.addEventListener('click', function () { WCMaps.sharePlace(it); });
        acts.appendChild(sh);
      }

      var osmA = document.createElement('a');
      osmA.className = 'res-mini-btn';
      osmA.target = '_blank';
      osmA.rel = 'noopener noreferrer';
      osmA.href = window.WCProviders ? WCProviders.buildOsmNoteUrl(it) : 'https://www.openstreetmap.org/note/new';
      osmA.textContent = '✏️';
      osmA.title = nt('osmReportBtn');
      osmA.setAttribute('aria-label', nt('osmReportBtn'));
      acts.appendChild(osmA);

      li.appendChild(acts);
      el.list.appendChild(li);
    });

    if (tabDef.isWc && shown.length && window.WCReviews && WCReviews.loadSummariesForPlaces) {
      WCReviews.loadSummariesForPlaces(shown, function () { renderResults(); });
    }

    if (el.collapseBottom) {
      el.collapseBottom.hidden = shown.length === 0;
      el.collapseBottom.textContent = '▲ ' + nt('collapseListBtn');
    }
  }

  function runSearch(forceFreshGps, forceFreshApi) {
    if (!window.WCMaps || !WCMaps.searchNearbyWithWalk) return;
    var rid = ++reqId;
    isCollapsed = false;
    lastApiState = null;
    el.status.textContent = nt('loading');
    el.findBtn.classList.add('is-loading');

    var activeOrg = WCMaps.getActiveOrigin();
    var originPromise = (activeOrg && !forceFreshGps)
      ? Promise.resolve(activeOrg)
      : WCMaps.requestGps(forceFreshGps);

    originPromise.then(function (origin) {
      if (rid !== reqId) return;
      hasSearched = true;
      lastOrigin = origin;
      lastWalkSorted = false;
      return WCMaps.searchNearbyWithWalk(activeTab, origin, function (partial) {
        if (rid !== reqId) return;
        lastItems = partial.items || [];
        lastRadius = partial.radius || 0;
        lastWalkSorted = !!partial.walkSorted;
        if (partial.apiState) lastApiState = partial.apiState;
        renderResults();
      }, { forceFresh: !!(forceFreshGps || forceFreshApi) });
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
    if (el.legendSummary) el.legendSummary.textContent = String(nt('legendTitle')).replace(/[:：]\s*$/, '');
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
    el.collapseBtn = document.getElementById('nearby-collapse-btn');
    el.collapseBottom = document.getElementById('nearby-collapse-bottom');
    el.legendFold = document.getElementById('nearby-legend-fold');
    el.legendSummary = document.getElementById('nearby-legend-summary');
    el.legend = document.getElementById('nearby-legend');
    el.filtersFold = document.getElementById('nearby-filters-fold');
    el.filtersSummary = document.getElementById('nearby-filters-summary');
    el.classFilters = document.getElementById('nearby-class-filters');
    el.wcFilters = document.getElementById('nearby-wc-filters');
    el.status = document.getElementById('nearby-status');
    el.list = document.getElementById('nearby-list');
    el.source = document.getElementById('nearby-source');
    if (!el.tabs) return;

    el.findBtn.addEventListener('click', function () {
      var active = window.WCMaps ? WCMaps.getActiveOrigin() : null;
      runSearch(!(active && active.isCustom), true);
    });
    el.openMapBtn.addEventListener('click', function () {
      if (window.WCMaps) WCMaps.openCategory(activeTab);
    });
    function toggleCollapse() {
      isCollapsed = !isCollapsed;
      renderResults();
      if (isCollapsed && el.title && el.title.scrollIntoView) {
        try { el.title.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
      }
    }
    if (el.collapseBtn) el.collapseBtn.addEventListener('click', toggleCollapse);
    if (el.collapseBottom) el.collapseBottom.addEventListener('click', toggleCollapse);
    applyStaticI18n();
  };
  api.onLanguageChange = applyStaticI18n;
  api.refreshNotes = function () { if (hasSearched) renderResults(); };
  api.onOriginChanged = function (origin) {
    if (origin && hasSearched) runSearch(false);
    else renderResults();
  };
  api.accessBadgeMeta = accessBadgeMeta;
})(typeof window !== 'undefined' ? window : globalThis);

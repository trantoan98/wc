/* Nearby place providers (Overpass multi-mirror failover, Nominatim, local OSM grid/region fallback, OSRM walking distance & routes) with bounded LRU caches and rich OSM floor/gate/amenity parsing */
(function (root) {
  'use strict';

  var OVERPASS_URLS = [
    'https://ovp.dresel.systems/api-as/interpreter',
    'https://maps.vk.com/osm/tools/overpass/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter'
  ];
  var QLEVER_URL = 'https://qlever.dev/api/osm-planet';
  var NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
  var OSRM_FOOT = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/';
  var OSRM_FOOT_TABLE = 'https://routing.openstreetmap.de/routed-foot/table/v1/foot/';
  var OSRM_BIKE = 'https://routing.openstreetmap.de/routed-bike/route/v1/driving/';
  var OSRM_CAR = 'https://routing.openstreetmap.de/routed-car/route/v1/driving/';
  var OSRM_CAR_FALLBACK = 'https://router.project-osrm.org/route/v1/driving/';
  var VALHALLA_URL = 'https://valhalla1.openstreetmap.de/route';

  var MAX_CANDIDATES = 25;
  var WALK_TABLE_CAP = 30;
  var OVERPASS_TIMEOUT_MS = 8500;
  var QLEVER_TIMEOUT_MS = 7500;
  var HEDGE_DELAY_MS = 3200;
  var CACHE_TTL_MS = 10 * 60 * 1000;
  var DEGRADED_CACHE_TTL_MS = 25 * 1000;
  var OVERPASS_COOLDOWN_MS = 45 * 1000;
  var OVERPASS_429_COOLDOWN_MS = 2 * 60 * 1000;
  var QLEVER_COOLDOWN_MS = 60 * 1000;
  var CACHE_CAPS = { search: 40, walk: 60, route: 40 };

  var searchCache = Object.create(null);
  var inflightSearch = Object.create(null);
  var overpassDownUntil = Object.create(null);
  var lastGoodOverpassUrl = null;
  var qleverDownUntil = 0;
  var routeCache = Object.create(null);
  var walkCache = Object.create(null);

  var opts = null;
  var CATS = {};

  function cleanName(s) { return String(s || '').replace(/;/g, ' · ').trim(); }
  function cleanHours(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

  function putBounded(store, key, val, maxEntries) {
    if (key in store) delete store[key];
    store[key] = val;
    var keys = Object.keys(store);
    while (keys.length > maxEntries) {
      delete store[keys.shift()];
    }
  }

  function haversine(lat1, lon1, lat2, lon2) {
    var R = 6371000, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    var rad = Math.PI / 180, dLon = (lon2 - lon1) * rad;
    var y = Math.sin(dLon) * Math.cos(lat2 * rad);
    var x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos(dLon);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function fetchWithTimeout(url, fetchOpts, timeoutMs, externalSignal) {
    if (typeof AbortController !== 'function') return fetch(url, fetchOpts);
    var ctrl = new AbortController();
    var onExtAbort = function () { ctrl.abort(); };
    if (externalSignal) {
      if (externalSignal.aborted) {
        ctrl.abort();
      } else if (typeof externalSignal.addEventListener === 'function') {
        externalSignal.addEventListener('abort', onExtAbort, { once: true });
      }
    }
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      if (externalSignal && typeof externalSignal.removeEventListener === 'function') {
        externalSignal.removeEventListener('abort', onExtAbort);
      }
    }
    return fetch(url, Object.assign({}, fetchOpts || {}, { signal: ctrl.signal }))
      .then(function (r) { cleanup(); return r; }, function (e) { cleanup(); throw e; });
  }

  function mt(key) { return (opts && opts.trSection && opts.trSection('map', key)) || key; }
  function nt(key) { return (opts && opts.trSection && opts.trSection('nearby', key)) || key; }

  function formatLevel(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    // Normalize full-width digits and minus signs
    s = s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[－−]/g, '-');
    if (/^G(?:\/F)?$/i.test(s)) return '1F';
    if (/^[Bb]?\d+[Ff階]$/.test(s) || /^地下\d+/.test(s)) return s.toUpperCase();
    var num = Number(s);
    if (/^-?\d+$/.test(s) && isFinite(num)) {
      if (num < 0) return 'B' + Math.abs(num) + 'F';
      if (num === 0) return '1F (L0)';
      return (num + 1) + 'F (L' + num + ')';
    }
    // Multi-floor OSM lists/ranges like "-2;-1;0;1;2;3;4;", "0;1", "0-2", "-1-4"
    var rangeM = s.match(/^(-?\d+)-(-?\d+)$/);
    if (rangeM) {
      var a = parseInt(rangeM[1], 10), b = parseInt(rangeM[2], 10);
      if (isFinite(a) && isFinite(b) && b > a) {
        var la = a < 0 ? ('B' + (-a) + 'F') : ((a + 1) + 'F');
        var lb = b < 0 ? ('B' + (-b) + 'F') : ((b + 1) + 'F');
        return la + '–' + lb;
      }
    }
    if (/[;,、・]/.test(s)) {
      var explicitJp = /[Ff階BbMm]/.test(s);
      var parts = s.split(/[;,、・]+/).map(function (x) { return x.trim(); }).filter(Boolean);
      var parsed = [];
      for (var i = 0; i < parts.length; i++) {
        var tk = parts[i];
        var bm = tk.match(/^[Bb](\d+)[Ff]?$/);
        if (bm) { parsed.push({ n: -parseInt(bm[1], 10), l: 'B' + parseInt(bm[1], 10) + 'F' }); continue; }
        var fm = tk.match(/^(\d+)[Ff階]$/);
        if (fm) { parsed.push({ n: parseInt(fm[1], 10), l: parseInt(fm[1], 10) + 'F' }); continue; }
        if (/^-?\d+$/.test(tk)) {
          var v = parseInt(tk, 10);
          if (explicitJp) {
            parsed.push(v < 0 ? { n: v, l: 'B' + (-v) + 'F' } : { n: v || 1, l: (v || 1) + 'F' });
          } else {
            parsed.push(v < 0 ? { n: v, l: 'B' + (-v) + 'F' } : { n: v + 1, l: (v + 1) + 'F' });
          }
        }
      }
      if (parsed.length >= 2) {
        parsed.sort(function (x, y) { return x.n - y.n; });
        return parsed.length === 2 ? (parsed[0].l + '·' + parsed[1].l) : (parsed[0].l + '–' + parsed[parsed.length - 1].l);
      }
      if (parsed.length === 1) return parsed[0].l;
    }
    return s.slice(0, 16);
  }

  function detectGateStatus(tags, flags) {
    var fl = String(flags || '');
    if (fl.indexOf('k') >= 0) return 'outside';
    if (fl.indexOf('g') >= 0) return 'inside';
    var t = tags || {};
    var txt = [t.name, t['name:ja'], t['name:en'], t.description, t.note, t.location, t['access:conditional']].filter(Boolean).join(' ');
    if (!txt) return '';
    var low = txt.toLowerCase();
    if (txt.indexOf('改札外') >= 0 || low.indexOf('outside ticket gate') >= 0 || low.indexOf('outside gate') >= 0) return 'outside';
    if (txt.indexOf('改札内') >= 0 || low.indexOf('inside ticket gate') >= 0 || low.indexOf('paid area') >= 0) return 'inside';
    return '';
  }

  function evalHoursInfo(openingHours) {
    var hrs = cleanHours(openingHours);
    if (!hrs) return { is24h: false, hoursState: 'unknown', hoursConfidence: 'low' };
    var mod = (typeof window !== 'undefined' && window.WCHours) || (typeof root !== 'undefined' && root.WCHours);
    if (mod && mod.evaluate) {
      var ev = mod.evaluate(hrs);
      return { is24h: !!ev.is24h, hoursState: ev.state || 'unknown', hoursConfidence: ev.confidence || 'low' };
    }
    var is24 = hrs === '24/7' || hrs === '00:00-24:00';
    return { is24h: is24, hoursState: is24 ? 'open' : 'unknown', hoursConfidence: is24 ? 'high' : 'low' };
  }

  function fallbackPlaceName(catKey, tags) {
    var t = tags || {};
    if (catKey === 'konbini' || (catKey === 'wcNearby' && t.shop === 'convenience')) {
      return nt('tabKonbini') || (opts && opts.trCore && opts.trCore('convenience')) || mt('unnamedPlace');
    }
    if (catKey === 'wcNearby') {
      if (t.shop === 'supermarket') return (opts && opts.trCore && opts.trCore('supermarket')) || 'Supermarket';
      if (t.amenity === 'cafe') return 'Cafe';
      if (t.amenity === 'restaurant' || t.amenity === 'fast_food') return 'Restaurant';
      return 'WC';
    }
    var cat = CATS[catKey];
    return (cat && opts && opts.trCore && opts.trCore(cat.labelKey)) || mt('unnamedPlace');
  }

  var KONBINI_RE = /(7-?eleven|seven-?eleven|セブン-?イレブン|family\s?mart|ファミリーマート|ファミマ|lawson|ローソン|ministop|ミニストップ|daily\s?yamazaki|デイリーヤマザキ|seicomart|セイコーマート|newdays|ニューデイズ|poplar|ポプラ)/i;
  var ROADSIDE_RE = /(道の駅|サービスエリア|パーキングエリア|michinoeki|\bSA\b|\bPA\b)/i;

  function evalNightInfo(openingHours, is24h, isKonbini, isRoadside) {
    var mod = (typeof window !== 'undefined' && window.WCHours) || (typeof root !== 'undefined' && root.WCHours);
    var nightHours = !!(mod && mod.isNightAccessible && mod.isNightAccessible(openingHours));
    var tier = (is24h || nightHours || isRoadside) ? 'confirmed' : (isKonbini ? 'konbini' : '');
    return { isNightSafe: !!tier, nightTier: tier, isNightHours: nightHours };
  }

  function formatOverpassItem(elItem, catKey) {
    var t = (elItem && elItem.tags) || {};
    var iLat = elItem.lat != null ? elItem.lat : (elItem.center && elItem.center.lat);
    var iLon = elItem.lon != null ? elItem.lon : (elItem.center && elItem.center.lon);
    if (iLat == null || iLon == null) return null;
    var rawName = cleanName(t.name || t['name:en'] || t.brand || t['brand:en'] || '');
    var name = rawName || fallbackPlaceName(catKey, t);
    var addrFull = cleanName(t['addr:full'] || '');
    var addrParts = [t['addr:province'], t['addr:city'], t['addr:suburb'] || t['addr:neighbourhood'] || t['addr:quarter'], t['addr:block_number'], t['addr:street'], t['addr:housenumber']].filter(Boolean);
    var subText = addrFull || cleanName(addrParts.slice(0, 4).join(', ')) || cleanName([t.branch, t.operator].filter(Boolean).join(', '));
    var badges = [];
    var openingHours = cleanHours(t.opening_hours || '');
    var hInfo = evalHoursInfo(openingHours);
    var is24h = hInfo.is24h;
    var wcRaw = String(t['toilets:wheelchair'] || t.wheelchair || '').trim().toLowerCase();
    var wheelchairStatus = (wcRaw === 'yes' || wcRaw === 'limited' || wcRaw === 'no') ? wcRaw : 'unknown';
    var isWheelchair = wheelchairStatus === 'yes';
    var feeRaw = String(t['toilets:fee'] || t.fee || '').trim().toLowerCase();
    var feeStatus = feeRaw === 'no' ? 'free' : (feeRaw === 'yes' ? 'paid' : 'unknown');
    var feeCharge = cleanName(t['toilets:charge'] || t.charge || '');
    var hasIndoorToilet = t.amenity !== 'toilets' && (String(t.toilets || '').toLowerCase() === 'yes' || !!t['toilets:access']);
    var isMale = String(t.male || '').toLowerCase() === 'yes' || String(t['toilets:male'] || '').toLowerCase() === 'yes';
    var isFemale = String(t.female || '').toLowerCase() === 'yes' || String(t['toilets:female'] || '').toLowerCase() === 'yes';
    var isOstomate = String(t['toilets:ostomate'] || '').toLowerCase() === 'yes' ||
      String(t['toilets:ostomy'] || '').toLowerCase() === 'yes' ||
      String(t.ostomate || '').toLowerCase() === 'yes' ||
      String(t.ostomy || '').toLowerCase() === 'yes' ||
      String(t['toilets:disposal'] || '').toLowerCase() === 'ostomy' ||
      /(オストメイト|ostomate)/i.test(rawName + ' ' + String(t.description || ''));
    var isUnisex = String(t.unisex || '').toLowerCase() === 'yes' || String(t['toilets:unisex'] || '').toLowerCase() === 'yes' ||
      String(t.multipurpose || '').toLowerCase() === 'yes' ||
      /(多目的|だれでも|みんなの|ユニバーサル|multipurpose)/i.test(rawName + ' ' + String(t.description || '')) ||
      isOstomate ||
      (isWheelchair && (String(t.changing_table || '').toLowerCase() === 'yes' || String(t.diaper || '').toLowerCase() === 'yes' || String(t['toilets:changing_table'] || '').toLowerCase() === 'yes'));
    var level = formatLevel(t['addr:floor'] || t.level || t['toilets:level'] || '');
    var gateStatus = detectGateStatus(t, '');
    var hasNursing = String(t.baby_feeding || '').toLowerCase() === 'yes' || String(t.nursing || '').toLowerCase() === 'yes' ||
      String(t['toilets:baby_feeding'] || '').toLowerCase() === 'yes' || t.amenity === 'nursing_room' ||
      /(授乳室|ベビーケアルーム|nursing)/i.test(rawName + ' ' + String(t.description || ''));
    var paperRaw = String(t['toilets:paper_supplied'] || '').trim().toLowerCase();
    var paperStatus = (paperRaw === 'yes' || paperRaw === 'no') ? paperRaw : 'unknown';
    var hwRaw = String(t['toilets:handwashing'] || '').trim().toLowerCase();
    var handwashStatus = (hwRaw === 'yes' || hwRaw === 'no') ? hwRaw : 'unknown';
    var isIndoor = String(t.indoor || '').toLowerCase() === 'yes' || /^(indoor|underground)$/i.test(String(t.location || ''));
    var posTokens = String(t['toilets:position'] || '').toLowerCase().split(';').map(function (x) { return x.trim(); }).filter(Boolean);
    var hasSeated = posTokens.indexOf('seated') >= 0 || String(t['toilets:seated'] || '').trim().toLowerCase() === 'yes';
    var hasSquat = posTokens.indexOf('squat') >= 0 || String(t['toilets:squat'] || '').trim().toLowerCase() === 'yes';
    var isWashletTag = function (v) { var s = String(v || '').trim().toLowerCase(); return s === 'yes' || s === 'electronic' || s === 'electric'; };
    var hasWashlet = isWashletTag(t['toilets:bidet']) || isWashletTag(t.bidet) ||
      isWashletTag(t.washlet) || isWashletTag(t['toilets:washlet']) ||
      isWashletTag(t['toilets:warm_water']) || isWashletTag(t.heated_seat) ||
      isWashletTag(t['toilets:heated_seat']) ||
      /(washlet|ウォシュレット|シャワートイレ|温水洗浄便座)/i.test(rawName + ' ' + String(t.description || ''));
    var isKonbini = t.shop === 'convenience' || catKey === 'konbini' || KONBINI_RE.test(rawName + ' ' + String(t.brand || ''));
    var isRoadside = t.highway === 'rest_area' || t.highway === 'services' || catKey === 'roadside' || ROADSIDE_RE.test(rawName);
    var nightInfo = evalNightInfo(openingHours, is24h, isKonbini, isRoadside);
    var isCovered = String(t.covered || '').trim().toLowerCase() === 'yes' ||
      /^(building|shed|underground|lockers)$/i.test(String(t.bicycle_parking || '').trim());
    var capacity = /^\d+$/.test(String(t.capacity || '').trim()) ? String(t.capacity).trim() : '';

    if (hasIndoorToilet) badges.push('🚻 ' + nt('indoorWcBadge'));
    if (level) badges.push('🏢 ' + level);
    if (gateStatus === 'inside') badges.push('🎫 ' + nt('gateInsideShort'));
    else if (gateStatus === 'outside') badges.push('🚶 ' + nt('gateOutsideShort'));
    if (is24h) badges.push(mt('badge24h'));
    else if (nightInfo.nightTier === 'confirmed') badges.push('🌙 ' + nt('nightBadge'));
    if (isWheelchair) badges.push(mt('badgeWheelchair'));
    if (feeStatus === 'free') badges.push(mt('badgeFree'));
    if (catKey === 'bikeParking' || catKey === 'mopedParking') {
      if (isCovered) badges.push('☂️ ' + nt('routeParkCovered'));
      if (capacity) badges.push('🅿️ ' + capacity);
    }
    if (hasSeated) badges.push('🚽 ' + nt('extraSeated'));
    if (hasWashlet) badges.push('💦 ' + nt('extraWashlet'));

    var nb = (typeof window !== 'undefined' && window.WCNearby) || (typeof root !== 'undefined' && root.WCNearby);
    var accessClass = nb ? nb.classifyToilet({ tags: t, catKey: catKey }) : 'unknown';
    return {
      name: name, isNamed: !!rawName, sub: subText, lat: iLat, lon: iLon,
      badges: badges, is24h: is24h, openingHours: openingHours,
      hoursState: hInfo.hoursState, hoursConfidence: hInfo.hoursConfidence,
      isKonbini: isKonbini, isRoadside: isRoadside,
      isNightSafe: nightInfo.isNightSafe, nightTier: nightInfo.nightTier,
      isCovered: isCovered, capacity: capacity,
      feeStatus: feeStatus, feeCharge: feeCharge,
      wheelchairStatus: wheelchairStatus, isWheelchair: isWheelchair,
      isMale: isMale, isFemale: isFemale, isUnisex: isUnisex, isOstomate: isOstomate,
      hasIndoorToilet: hasIndoorToilet,
      level: level, gateStatus: gateStatus,
      hasNursing: hasNursing, paperStatus: paperStatus, handwashStatus: handwashStatus, isIndoor: isIndoor,
      hasSeated: hasSeated, hasSquat: hasSquat, hasWashlet: hasWashlet,
      osmType: elItem.type || '', osmId: elItem.id || null,
      accessClass: accessClass, dataSource: 'overpass'
    };
  }

  function computeBbox(lat, lon, radius) {
    var dLat = radius / 111320;
    var dLon = radius / (111320 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
    return [
      (lat - dLat).toFixed(5),
      (lon - dLon).toFixed(5),
      (lat + dLat).toFixed(5),
      (lon + dLon).toFixed(5)
    ].join(',');
  }

  function inAsia(lat, lon) {
    return lat >= -15 && lat <= 80 && lon >= 25 && lon <= 180;
  }

  function buildOverpassQuery(catKey, lat, lon, radius) {
    var cat = CATS[catKey];
    var bbox = computeBbox(lat, lon, radius);
    if (cat && cat.unionSplit && cat.ov && cat.ov.length >= 5) {
      // Fast bbox exact-tag query: avoids slow (around:...) distance scans, regex scans, and thousands of untagged cafes/restaurants
      return '[out:json][timeout:8][bbox:' + bbox + '];' +
        '(nwr["amenity"="toilets"];)->.t;.t out center 160;' +
        '(nwr["toilets"="yes"];nwr["toilets:access"="customers"];nwr["toilets:access"="yes"];nwr["toilets:access"="public"];nwr["toilets:access"="permissive"];)->.i;.i out center 120;' +
        '(nwr["shop"="convenience"];nwr["shop"="supermarket"];)->.s;.s out center 80;';
    }
    if (cat && cat.unionSplit && cat.ov && cat.ov.length === 3) {
      return '[out:json][timeout:8][bbox:' + bbox + '];' +
        '(' + cat.ov[0] + ';)->.t;.t out center 180;' +
        '(' + cat.ov[1] + ';)->.s;.s out center 80;' +
        '(' + cat.ov[2] + ';)->.r;.r out center 40;';
    }
    var parts = ((cat && cat.ov) || []).map(function (sel) { return sel + ';'; }).join('');
    return '[out:json][timeout:8][bbox:' + bbox + '];(' + parts + ');out center 250;';
  }

  function getOrderedOverpassMirrors(lat, lon) {
    var now = Date.now();
    var asia = inAsia(lat, lon);
    var eps = OVERPASS_URLS.filter(function (ep) {
      if (!asia && ep.indexOf('/api-as/') >= 0) return false;
      return !overpassDownUntil[ep] || overpassDownUntil[ep] <= now;
    });
    if (lastGoodOverpassUrl) {
      var idx = eps.indexOf(lastGoodOverpassUrl);
      if (idx > 0) {
        eps.splice(idx, 1);
        eps.unshift(lastGoodOverpassUrl);
      }
    }
    return eps;
  }

  function queryOverpass(catKey, lat, lon, radius, externalSignal) {
    var q = buildOverpassQuery(catKey, lat, lon, radius);
    var body = 'data=' + encodeURIComponent(q);
    var eps = getOrderedOverpassMirrors(lat, lon);
    if (!eps.length) {
      return Promise.resolve({ items: [], ok: false, rateLimited: false, overloaded: true, source: null });
    }
    var idx = 0, rateLimited = false, overloaded = false;
    function tryNext() {
      if (externalSignal && externalSignal.aborted) {
        return Promise.resolve({ items: [], ok: false, aborted: true, rateLimited: false, overloaded: false, source: null });
      }
      if (idx >= eps.length) {
        return Promise.resolve({ items: [], ok: false, rateLimited: rateLimited, overloaded: overloaded || true, source: null });
      }
      var ep = eps[idx++];
      return fetchWithTimeout(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: body }, OVERPASS_TIMEOUT_MS, externalSignal)
        .then(function (r) {
          if (r.status === 429) { rateLimited = true; overpassDownUntil[ep] = Date.now() + OVERPASS_429_COOLDOWN_MS; throw new Error('429'); }
          if (!r.ok) { if (r.status >= 500) overloaded = true; overpassDownUntil[ep] = Date.now() + OVERPASS_COOLDOWN_MS; throw new Error(String(r.status)); }
          return r.json();
        })
        .then(function (json) {
          if (!json || !Array.isArray(json.elements)) { overloaded = true; overpassDownUntil[ep] = Date.now() + OVERPASS_COOLDOWN_MS; throw new Error('bad json'); }
          lastGoodOverpassUrl = ep;
          var list = []; json.elements.forEach(function (it) { var m = formatOverpassItem(it, catKey); if (m) list.push(m); });
          return { items: list, ok: true, rateLimited: false, overloaded: false, source: 'overpass' };
        })
        .catch(function () {
          if (externalSignal && externalSignal.aborted) {
            return { items: [], ok: false, aborted: true, rateLimited: false, overloaded: false, source: null };
          }
          overloaded = true;
          if (!overpassDownUntil[ep] || overpassDownUntil[ep] < Date.now() + 1000) {
            overpassDownUntil[ep] = Date.now() + OVERPASS_COOLDOWN_MS;
          }
          return tryNext();
        });
    }
    return tryNext();
  }

  var QLEVER_CLAUSES = {
    wcNearby: '{ ?osm osmkey:amenity "toilets" } UNION { ?osm osmkey:toilets "yes" } UNION { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:access> "customers" } UNION { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:access> "yes" } UNION { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:access> "public" } UNION { ?osm osmkey:shop "convenience" } UNION { ?osm osmkey:shop "supermarket" }',
    konbini: '?osm osmkey:shop "convenience" .',
    publicToilet: '{ ?osm osmkey:amenity "toilets" } UNION { ?osm osmkey:toilets "yes" ; <https://www.openstreetmap.org/wiki/Key:toilets:access> "yes" } UNION { ?osm osmkey:toilets "yes" ; <https://www.openstreetmap.org/wiki/Key:toilets:access> "public" } UNION { ?osm osmkey:toilets "yes" ; <https://www.openstreetmap.org/wiki/Key:toilets:access> "permissive" }',
    wheelchairToilet: '{ ?osm osmkey:amenity "toilets" ; osmkey:wheelchair "yes" } UNION { ?osm osmkey:amenity "toilets" ; <https://www.openstreetmap.org/wiki/Key:toilets:wheelchair> "yes" }',
    ostomateToilet: '{ ?osm osmkey:amenity "toilets" ; <https://www.openstreetmap.org/wiki/Key:toilets:ostomate> "yes" } UNION { ?osm osmkey:amenity "toilets" ; <https://www.openstreetmap.org/wiki/Key:toilets:ostomy> "yes" } UNION { ?osm osmkey:amenity "toilets" ; osmkey:ostomate "yes" } UNION { ?osm osmkey:amenity "toilets" ; osmkey:ostomy "yes" }',
    babyToilet: '{ ?osm osmkey:amenity "toilets" ; osmkey:changing_table "yes" } UNION { ?osm osmkey:amenity "toilets" ; osmkey:diaper "yes" } UNION { ?osm osmkey:amenity "toilets" ; <https://www.openstreetmap.org/wiki/Key:toilets:changing_table> "yes" } UNION { ?osm osmkey:amenity "toilets" ; osmkey:baby_feeding "yes" }',
    stationToilet: '?osm osmkey:railway "station" .',
    mallToilet: '{ ?osm osmkey:shop "mall" } UNION { ?osm osmkey:shop "department_store" }',
    toilet24h: '{ ?osm osmkey:amenity "toilets" ; osmkey:opening_hours "24/7" } UNION { ?osm osmkey:amenity "toilets" ; osmkey:opening_hours "00:00-24:00" }',
    parking: '?osm osmkey:amenity "parking" .',
    supermarket: '?osm osmkey:shop "supermarket" .',
    homeCenter: '{ ?osm osmkey:shop "doityourself" } UNION { ?osm osmkey:shop "hardware" }',
    gasStation: '?osm osmkey:amenity "fuel" .',
    park: '?osm osmkey:leisure "park" .',
    station: '?osm osmkey:railway "station" .',
    roadside: '{ ?osm osmkey:highway "rest_area" } UNION { ?osm osmkey:highway "services" }',
    drugstore: '{ ?osm osmkey:shop "chemist" } UNION { ?osm osmkey:shop "drugstore" } UNION { ?osm osmkey:amenity "pharmacy" }',
    atm: '?osm osmkey:amenity "atm" .',
    laundry: '?osm osmkey:shop "laundry" .',
    hospital: '{ ?osm osmkey:amenity "hospital" } UNION { ?osm osmkey:amenity "clinic" }',
    bikeParking: '?osm osmkey:amenity "bicycle_parking" .',
    mopedParking: '{ ?osm osmkey:amenity "motorcycle_parking" } UNION { ?osm osmkey:amenity "bicycle_parking" ; osmkey:motorcycle "yes" } UNION { ?osm osmkey:amenity "bicycle_parking" ; osmkey:moped "yes" }',
    aed: '?osm osmkey:emergency "defibrillator" .',
    drinkingWater: '?osm osmkey:amenity "drinking_water" .',
    coinLocker: '{ ?osm osmkey:amenity "luggage_locker" } UNION { ?osm osmkey:amenity "locker" }',
    freeWifi: '{ ?osm osmkey:internet_access "wlan" ; osmkey:internet_access:fee "no" } UNION { ?osm osmkey:internet_access "wlan" ; osmkey:fee "no" }',
    smokingArea: '{ ?osm osmkey:amenity "smoking_area" } UNION { ?osm osmkey:smoking "dedicated" }',
    evacuationShelter: '{ ?osm osmkey:emergency "assembly_point" } UNION { ?osm osmkey:amenity "social_facility" ; osmkey:social_facility "shelter" } UNION { ?osm osmkey:evacuation_center "yes" }'
  };

  var QLEVER_WC_CATS = {
    wcNearby: 1, publicToilet: 1, wheelchairToilet: 1, ostomateToilet: 1,
    babyToilet: 1, stationToilet: 1, mallToilet: 1, toilet24h: 1, konbini: 1, supermarket: 1
  };

  function buildQleverQuery(catKey, lat, lon, radius) {
    var clauses = QLEVER_CLAUSES[catKey];
    if (!clauses) return null;
    var km = Math.max(0.2, Number(radius || 1000) / 1000).toFixed(3);
    var pt = 'POINT(' + Number(lon).toFixed(5) + ' ' + Number(lat).toFixed(5) + ')';
    var isWc = !!QLEVER_WC_CATS[catKey];
    var vars = isWc
      ? '?osm (geof:centroid(?g) AS ?loc) (geof:distance(?g, "' + pt + '"^^geo:wktLiteral) AS ?dist) ?name ?brand ?amenity ?shop ?toilets ?access ?taccess ?oh ?wc ?twc ?fee ?tfee ?level ?floor ?pos ?bidet ?washlet ?hseat ?male ?female ?unisex ?ostomate ?ostomy ?ostomateRaw ?ostomyRaw ?nursing ?ctable ?tctable ?diaper ?paper ?hw ?indoor ?addr ?desc'
      : '?osm (geof:centroid(?g) AS ?loc) (geof:distance(?g, "' + pt + '"^^geo:wktLiteral) AS ?dist) ?name ?brand ?amenity ?shop ?oh ?fee ?covered ?cap ?addr ?op';
    var optsBlock = isWc
      ? 'OPTIONAL { ?osm osmkey:name ?name } OPTIONAL { ?osm osmkey:brand ?brand } OPTIONAL { ?osm osmkey:amenity ?amenity } OPTIONAL { ?osm osmkey:shop ?shop } OPTIONAL { ?osm osmkey:toilets ?toilets } OPTIONAL { ?osm osmkey:access ?access } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:access> ?taccess } OPTIONAL { ?osm osmkey:opening_hours ?oh } OPTIONAL { ?osm osmkey:wheelchair ?wc } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:wheelchair> ?twc } OPTIONAL { ?osm osmkey:fee ?fee } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:fee> ?tfee } OPTIONAL { ?osm osmkey:level ?level } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:addr:floor> ?floor } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:position> ?pos } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:bidet> ?bidet } OPTIONAL { ?osm osmkey:washlet ?washlet } OPTIONAL { ?osm osmkey:heated_seat ?hseat } OPTIONAL { ?osm osmkey:male ?male } OPTIONAL { ?osm osmkey:female ?female } OPTIONAL { ?osm osmkey:unisex ?unisex } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:ostomate> ?ostomate } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:ostomy> ?ostomy } OPTIONAL { ?osm osmkey:ostomate ?ostomateRaw } OPTIONAL { ?osm osmkey:ostomy ?ostomyRaw } OPTIONAL { ?osm osmkey:baby_feeding ?nursing } OPTIONAL { ?osm osmkey:changing_table ?ctable } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:changing_table> ?tctable } OPTIONAL { ?osm osmkey:diaper ?diaper } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:paper_supplied> ?paper } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:toilets:handwashing> ?hw } OPTIONAL { ?osm osmkey:indoor ?indoor } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:addr:full> ?addr } OPTIONAL { ?osm osmkey:description ?desc }'
      : 'OPTIONAL { ?osm osmkey:name ?name } OPTIONAL { ?osm osmkey:brand ?brand } OPTIONAL { ?osm osmkey:amenity ?amenity } OPTIONAL { ?osm osmkey:shop ?shop } OPTIONAL { ?osm osmkey:opening_hours ?oh } OPTIONAL { ?osm osmkey:fee ?fee } OPTIONAL { ?osm osmkey:covered ?covered } OPTIONAL { ?osm osmkey:capacity ?cap } OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:addr:full> ?addr } OPTIONAL { ?osm osmkey:operator ?op }';
    return 'PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>\n' +
      'PREFIX geo: <http://www.opengis.net/ont/geosparql#>\n' +
      'PREFIX geof: <http://www.opengis.net/def/function/geosparql/>\n' +
      'SELECT ' + vars + ' WHERE { ' + clauses + ' ?osm geo:hasGeometry/geo:asWKT ?g . ' +
      'FILTER(geof:distance(?g, "' + pt + '"^^geo:wktLiteral) <= ' + km + ') ' +
      optsBlock + ' } ORDER BY ?dist LIMIT 80';
  }

  function parseWktPoint(wkt) {
    var m = String(wkt || '').match(/POINT\s*\(\s*([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)\s*\)/i);
    if (!m) return null;
    var lon = parseFloat(m[1]), lat = parseFloat(m[2]);
    return (isFinite(lat) && isFinite(lon)) ? { lat: lat, lon: lon } : null;
  }

  function parseQleverRow(row, catKey) {
    if (!row || !row.loc || !row.loc.value) return null;
    var pt = parseWktPoint(row.loc.value);
    if (!pt) return null;
    var val = function (k) { return row[k] && row[k].value != null ? String(row[k].value) : ''; };
    var tags = {};
    var map = [
      ['name', 'name'], ['brand', 'brand'], ['amenity', 'amenity'], ['shop', 'shop'],
      ['toilets', 'toilets'], ['access', 'access'], ['taccess', 'toilets:access'],
      ['oh', 'opening_hours'], ['wc', 'wheelchair'], ['twc', 'toilets:wheelchair'],
      ['fee', 'fee'], ['tfee', 'toilets:fee'], ['covered', 'covered'], ['cap', 'capacity'],
      ['level', 'level'], ['floor', 'addr:floor'],
      ['pos', 'toilets:position'], ['bidet', 'toilets:bidet'], ['washlet', 'washlet'],
      ['hseat', 'heated_seat'], ['male', 'male'], ['female', 'female'], ['unisex', 'unisex'],
      ['ostomate', 'toilets:ostomate'], ['ostomy', 'toilets:ostomy'],
      ['ostomateRaw', 'ostomate'], ['ostomyRaw', 'ostomy'], ['nursing', 'baby_feeding'],
      ['ctable', 'changing_table'], ['tctable', 'toilets:changing_table'], ['diaper', 'diaper'],
      ['paper', 'toilets:paper_supplied'], ['hw', 'toilets:handwashing'], ['indoor', 'indoor'],
      ['addr', 'addr:full'], ['desc', 'description'], ['op', 'operator']
    ];
    for (var i = 0; i < map.length; i++) {
      var v = val(map[i][0]);
      if (v) tags[map[i][1]] = v;
    }
    var osmUri = val('osm');
    var om = osmUri.match(/\/(node|way|relation)\/(\d+)$/);
    var item = formatOverpassItem({
      type: om ? om[1] : '',
      id: om ? Number(om[2]) : null,
      lat: pt.lat,
      lon: pt.lon,
      tags: tags
    }, catKey);
    if (item) item.dataSource = 'qlever';
    return item;
  }

  function queryQlever(catKey, lat, lon, radius, externalSignal) {
    var sparql = buildQleverQuery(catKey, lat, lon, radius);
    if (!sparql) return Promise.resolve({ items: [], ok: false, rateLimited: false, overloaded: false, source: null });
    if (qleverDownUntil && qleverDownUntil > Date.now()) {
      return Promise.resolve({ items: [], ok: false, rateLimited: false, overloaded: true, source: null });
    }
    var url = QLEVER_URL + '?query=' + encodeURIComponent(sparql);
    return fetchWithTimeout(url, { headers: { Accept: 'application/sparql-results+json' } }, QLEVER_TIMEOUT_MS, externalSignal)
      .then(function (r) {
        if (r.status === 429) { qleverDownUntil = Date.now() + OVERPASS_429_COOLDOWN_MS; return { items: [], ok: false, rateLimited: true, overloaded: true, source: null }; }
        if (!r.ok) { qleverDownUntil = Date.now() + QLEVER_COOLDOWN_MS; return { items: [], ok: false, rateLimited: false, overloaded: r.status >= 500, source: null }; }
        return r.json().then(function (json) {
          var bindings = json && json.results && Array.isArray(json.results.bindings) ? json.results.bindings : null;
          if (!bindings) { qleverDownUntil = Date.now() + QLEVER_COOLDOWN_MS; return { items: [], ok: false, rateLimited: false, overloaded: true, source: null }; }
          var seen = Object.create(null);
          var list = [];
          for (var i = 0; i < bindings.length; i++) {
            var b = bindings[i];
            var key = b.osm && b.osm.value ? b.osm.value : String(i);
            if (seen[key]) continue;
            seen[key] = 1;
            var mapped = parseQleverRow(b, catKey);
            if (mapped) list.push(mapped);
          }
          return { items: list, ok: true, rateLimited: false, overloaded: false, source: 'qlever' };
        });
      })
      .catch(function () {
        if (externalSignal && externalSignal.aborted) {
          return { items: [], ok: false, aborted: true, rateLimited: false, overloaded: false, source: null };
        }
        qleverDownUntil = Date.now() + QLEVER_COOLDOWN_MS;
        return { items: [], ok: false, rateLimited: false, overloaded: true, source: null };
      });
  }

  function queryLiveOsm(catKey, lat, lon, radius) {
    var eligible = getOrderedOverpassMirrors(lat, lon);
    if (!eligible.length) {
      return queryQlever(catKey, lat, lon, radius).then(function (qRes) {
        if (qRes.ok) {
          return { items: qRes.items, ok: true, rateLimited: false, overloaded: false, hadLiveOverpass: false, hadLiveBackup: true, source: 'qlever' };
        }
        return { items: [], ok: false, rateLimited: !!qRes.rateLimited, overloaded: true, hadLiveOverpass: false, hadLiveBackup: false, source: null };
      });
    }

    return new Promise(function (resolve) {
      var settled = false;
      var ovDone = false;
      var ovResult = null;
      var qStarted = false;
      var qDone = false;
      var qResult = null;
      var ovCtrl = typeof AbortController === 'function' ? new AbortController() : null;
      var qCtrl = typeof AbortController === 'function' ? new AbortController() : null;
      var hedgeTimer = null;

      function finish(res) {
        if (settled) return;
        settled = true;
        if (hedgeTimer !== null) { clearTimeout(hedgeTimer); hedgeTimer = null; }
        resolve(res);
      }

      function tryResolveBothFailed() {
        if (!ovDone || !qDone) return;
        if (qResult && qResult.ok) {
          finish({ items: qResult.items, ok: true, rateLimited: false, overloaded: false, hadLiveOverpass: false, hadLiveBackup: true, source: 'qlever' });
          return;
        }
        finish({
          items: [],
          ok: false,
          rateLimited: !!((ovResult && ovResult.rateLimited) || (qResult && qResult.rateLimited)),
          overloaded: true,
          hadLiveOverpass: false,
          hadLiveBackup: false,
          source: null
        });
      }

      function launchQlever() {
        if (qStarted || settled) return;
        qStarted = true;
        queryQlever(catKey, lat, lon, radius, qCtrl ? qCtrl.signal : null).then(function (res) {
          qDone = true;
          qResult = res;
          if (settled) return;
          if (res.ok && (res.items.length > 0 || ovDone)) {
            if (ovCtrl && !ovDone) { try { ovCtrl.abort(); } catch (e) {} }
            finish({ items: res.items, ok: true, rateLimited: false, overloaded: false, hadLiveOverpass: false, hadLiveBackup: true, source: 'qlever' });
            return;
          }
          tryResolveBothFailed();
        });
      }

      if (HEDGE_DELAY_MS > 0 && QLEVER_CLAUSES[catKey] && (!qleverDownUntil || qleverDownUntil <= Date.now())) {
        hedgeTimer = setTimeout(function () {
          hedgeTimer = null;
          if (!settled && !ovDone) launchQlever();
        }, HEDGE_DELAY_MS);
      }

      queryOverpass(catKey, lat, lon, radius, ovCtrl ? ovCtrl.signal : null).then(function (res) {
        ovDone = true;
        ovResult = res;
        if (hedgeTimer !== null) { clearTimeout(hedgeTimer); hedgeTimer = null; }
        if (settled) return;
        if (res.ok) {
          if (qCtrl && qStarted && !qDone) { try { qCtrl.abort(); } catch (e) {} }
          finish({ items: res.items, ok: true, rateLimited: false, overloaded: false, hadLiveOverpass: true, hadLiveBackup: false, source: 'overpass' });
          return;
        }
        if (!qStarted) {
          launchQlever();
        } else {
          tryResolveBothFailed();
        }
      });
    });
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
          var nb = (typeof window !== 'undefined' && window.WCNearby) || (typeof root !== 'undefined' && root.WCNearby);
          var acc = nb ? nb.classifyToilet({ catKey: catKey }) : 'unknown';
          var mapped = rows.map(function (row) {
            var rLat = parseFloat(row.lat), rLon = parseFloat(row.lon), addr = row.address || {};
            var rawName = cleanName(row.name || '');
            var isKonbini = catKey === 'konbini' || KONBINI_RE.test(rawName);
            var isRoadside = catKey === 'roadside' || ROADSIDE_RE.test(rawName);
            var nightInfo = evalNightInfo('', false, isKonbini, isRoadside);
            return {
              name: rawName || fallbackPlaceName(catKey),
              isNamed: !!rawName,
              sub: cleanName([addr.road, addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district].filter(Boolean).join(', ')),
              lat: rLat, lon: rLon, badges: [], is24h: false, openingHours: '',
              hoursState: 'unknown', hoursConfidence: 'low',
              isKonbini: isKonbini, isRoadside: isRoadside,
              isNightSafe: nightInfo.isNightSafe, nightTier: nightInfo.nightTier,
              isCovered: false, capacity: '',
              feeStatus: 'unknown', feeCharge: '',
              wheelchairStatus: 'unknown', isWheelchair: false,
              isMale: false, isFemale: false, isUnisex: false,
              hasIndoorToilet: false,
              level: '', gateStatus: '',
              hasNursing: false, paperStatus: 'unknown', handwashStatus: 'unknown', isIndoor: false,
              hasSeated: false, hasSquat: false, hasWashlet: false,
              osmType: row.osm_type || '', osmId: row.osm_id || null,
              accessClass: acc, dataSource: 'nominatim'
            };
          });
          return { items: mapped, ok: true, rateLimited: false, overloaded: false };
        });
      })
      .catch(function () { return { items: [], ok: false, rateLimited: false, overloaded: true }; });
  }

  function queryNominatimPlaces(catKey, lat, lon, radius) {
    if (catKey === 'wheelchairToilet' || catKey === 'babyToilet' || catKey === 'toilet24h' || catKey === 'ostomateToilet') {
      return Promise.resolve({ items: [], ok: true, rateLimited: false, overloaded: false });
    }
    var cat = CATS[catKey];
    var langPref = ((opts && opts.getLangMeta && opts.getLangMeta() && opts.getLangMeta().geoLang) || 'en') + ',ja,en';
    return fetchNomQuery(cat.nom, catKey, lat, lon, radius, langPref).then(function (res) {
      if (res.items.length || res.rateLimited || !cat.ja || cat.nom === cat.ja) return res;
      if (catKey === 'konbini' || catKey === 'gasStation' || catKey === 'atm' || catKey === 'parking' || catKey === 'bikeParking' || catKey === 'mopedParking') {
        return fetchNomQuery(cat.ja, catKey, lat, lon, radius, langPref);
      }
      return res;
    });
  }

  function fetchWalkTable(origin, candidates) {
    if ((typeof navigator !== 'undefined' && navigator.onLine === false) || !candidates.length) return Promise.resolve(null);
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
        putBounded(walkCache, key, out, CACHE_CAPS.walk);
        return out;
      });
  }

  function decodePolyline6(str) {
    var coords = [], index = 0, lat = 0, lon = 0, len = str ? str.length : 0;
    while (index < len) {
      var b, shift = 0, result = 0;
      do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && index < len);
      lat += (result & 1) ? ~(result >> 1) : (result >> 1);
      shift = 0; result = 0;
      do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && index < len);
      lon += (result & 1) ? ~(result >> 1) : (result >> 1);
      coords.push([lon / 1e6, lat / 1e6]);
    }
    return coords;
  }

  function mapValhallaManeuver(t) {
    if (t === 1 || t === 2 || t === 3) return { type: 'depart', modifier: '' };
    if (t === 4 || t === 5 || t === 6) return { type: 'arrive', modifier: '' };
    if (t === 9 || t === 18 || t === 20 || t === 23) return { type: 'turn', modifier: 'slight right' };
    if (t === 10) return { type: 'turn', modifier: 'right' };
    if (t === 11) return { type: 'turn', modifier: 'sharp right' };
    if (t === 12 || t === 13) return { type: 'turn', modifier: 'uturn' };
    if (t === 14) return { type: 'turn', modifier: 'sharp left' };
    if (t === 15) return { type: 'turn', modifier: 'left' };
    if (t === 16 || t === 19 || t === 21 || t === 24) return { type: 'turn', modifier: 'slight left' };
    if (t === 26 || t === 27) return { type: 'roundabout', modifier: '' };
    return { type: 'continue', modifier: 'straight' };
  }

  function valhallaToOsrmRoute(trip, isMoped50) {
    if (!trip || !Array.isArray(trip.legs) || !trip.legs[0]) throw new Error('no valhalla route');
    var leg = trip.legs[0];
    var coords = decodePolyline6(leg.shape || '');
    if (coords.length < 2) throw new Error('bad valhalla shape');
    var distM = Number(trip.summary && trip.summary.length ? trip.summary.length : 0) * 1000;
    var durS = Number(trip.summary && trip.summary.time ? trip.summary.time : 0);
    if (isMoped50 && distM > 0) {
      // Legal 50cc top speed in Japan is 30 km/h; keep realistic urban average <= 24 km/h
      durS = Math.max(durS, Math.round((distM / 1000) / 24 * 3600));
    }
    var steps = (leg.maneuvers || []).map(function (m) {
      var mapped = mapValhallaManeuver(m.type);
      var pt = coords[Math.min(Math.max(0, m.begin_shape_index || 0), coords.length - 1)];
      var street = Array.isArray(m.street_names) && m.street_names.length ? m.street_names[0] : '';
      return {
        distance: Number(m.length || 0) * 1000,
        duration: Number(m.time || 0),
        name: street,
        maneuver: { type: mapped.type, modifier: mapped.modifier, location: pt }
      };
    });
    return {
      distance: distM,
      duration: durS,
      geometry: { type: 'LineString', coordinates: coords },
      legs: [{ steps: steps }],
      meta: {
        engine: 'valhalla',
        avoidHighways: !!isMoped50,
        hasHighway: !!(trip.summary && trip.summary.has_highway),
        hasToll: !!(trip.summary && trip.summary.has_toll)
      }
    };
  }

  function fetchValhalla(origin, dest, costing, costingOpts, isMoped50) {
    var payload = {
      locations: [{ lat: origin.lat, lon: origin.lon }, { lat: dest.lat, lon: dest.lon }],
      costing: costing,
      units: 'kilometers'
    };
    if (costingOpts) {
      payload.costing_options = {};
      payload.costing_options[costing] = costingOpts;
    }
    return fetchWithTimeout(VALHALLA_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    }, 8500)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (json) { return valhallaToOsrmRoute(json && json.trip, isMoped50); });
  }

  function fetchOsrm(origin, dest, mode) {
    var m = mode || 'walk';
    var cacheKey = m + ':' + origin.lat.toFixed(4) + ',' + origin.lon.toFixed(4) + '->' + dest.lat.toFixed(4) + ',' + dest.lon.toFixed(4);
    if (routeCache[cacheKey]) return Promise.resolve(routeCache[cacheKey]);
    var coords = origin.lon.toFixed(6) + ',' + origin.lat.toFixed(6) + ';' + dest.lon.toFixed(6) + ',' + dest.lat.toFixed(6);
    var suffix = '?overview=full&geometries=geojson&steps=true';
    function parse(json) { if (!json || json.code !== 'Ok' || !json.routes || !json.routes[0]) throw new Error('no route'); return json.routes[0]; }
    function getOsrm(base) {
      return fetchWithTimeout(base + coords + suffix, { headers: { Accept: 'application/json' } }, 8500)
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(parse);
    }

    var req;
    if (m === 'moped50') {
      req = fetchValhalla(origin, dest, 'motor_scooter', { top_speed: 30, use_highways: 0, use_tolls: 0 }, true)
        .catch(function () {
          return getOsrm(OSRM_CAR).catch(function () { return getOsrm(OSRM_CAR_FALLBACK); }).then(function (rt) {
            rt.duration = Math.max(rt.duration || 0, Math.round((rt.distance / 1000) / 24 * 3600));
            rt.meta = { engine: 'osrm-car-fallback', fallbackCar: true };
            return rt;
          });
        });
    } else if (m === 'bike') {
      req = getOsrm(OSRM_BIKE).catch(function () {
        return fetchValhalla(origin, dest, 'bicycle', { use_roads: 0.4, use_hills: 0.4 }, false);
      });
    } else if (m === 'drive') {
      req = getOsrm(OSRM_CAR).catch(function () { return getOsrm(OSRM_CAR_FALLBACK); });
    } else {
      req = getOsrm(OSRM_FOOT);
    }

    return req.then(function (route) { putBounded(routeCache, cacheKey, route, CACHE_CAPS.route); return route; });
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
        hoursState: it.hoursState || 'unknown',
        hoursConfidence: it.hoursConfidence || 'low',
        isKonbini: !!it.isKonbini,
        isRoadside: !!it.isRoadside,
        isNightSafe: !!it.isNightSafe,
        nightTier: it.nightTier || '',
        isCovered: !!it.isCovered,
        capacity: it.capacity || '',
        feeStatus: it.feeStatus || 'unknown',
        feeCharge: it.feeCharge || '',
        wheelchairStatus: it.wheelchairStatus || (it.isWheelchair ? 'yes' : 'unknown'),
        isWheelchair: !!it.isWheelchair || it.wheelchairStatus === 'yes',
        isMale: !!it.isMale,
        isFemale: !!it.isFemale,
        isUnisex: !!it.isUnisex,
        isOstomate: !!it.isOstomate,
        hasIndoorToilet: !!it.hasIndoorToilet,
        level: it.level || '',
        gateStatus: it.gateStatus || '',
        hasNursing: !!it.hasNursing,
        paperStatus: it.paperStatus || 'unknown',
        handwashStatus: it.handwashStatus || 'unknown',
        isIndoor: !!it.isIndoor,
        hasSeated: !!it.hasSeated,
        hasSquat: !!it.hasSquat,
        hasWashlet: !!it.hasWashlet,
        osmType: it.osmType || '',
        osmId: it.osmId || null,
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
    var srcBonus = (it.dataSource === 'overpass' || it.dataSource === 'qlever') ? 4 : (it.dataSource === 'nominatim' ? 1 : 0);
    var metaBonus = (it.feeStatus && it.feeStatus !== 'unknown' ? 1 : 0) +
      (it.openingHours ? 1 : 0) +
      (it.wheelchairStatus && it.wheelchairStatus !== 'unknown' ? 1 : 0) +
      (it.isMale || it.isFemale || it.isUnisex ? 1 : 0) +
      (it.hasSeated || it.hasSquat || it.hasWashlet ? 1 : 0) +
      (it.level ? 1 : 0) + (it.gateStatus ? 1 : 0);
    return (it.isNamed ? 4 : 0) + (it.sub ? 2 : 0) + (it.badges ? it.badges.length : 0) + accBonus + srcBonus + metaBonus;
  }

  function mergeDuplicateMeta(winner, loser) {
    if (!winner.sub && loser.sub) winner.sub = loser.sub;
    if (!winner.openingHours && loser.openingHours) {
      winner.openingHours = loser.openingHours;
      winner.is24h = loser.is24h;
      winner.hoursState = loser.hoursState;
      winner.hoursConfidence = loser.hoursConfidence;
    }
    if (!winner.isKonbini && loser.isKonbini) winner.isKonbini = true;
    if (!winner.isRoadside && loser.isRoadside) winner.isRoadside = true;
    if (loser.nightTier === 'confirmed' && winner.nightTier !== 'confirmed') {
      winner.nightTier = 'confirmed';
      winner.isNightSafe = true;
    } else if (!winner.isNightSafe && loser.isNightSafe) {
      winner.isNightSafe = true;
      winner.nightTier = loser.nightTier || 'konbini';
    }
    if (!winner.isCovered && loser.isCovered) winner.isCovered = true;
    if (!winner.capacity && loser.capacity) winner.capacity = loser.capacity;
    if (!winner.level && loser.level) winner.level = loser.level;
    if (!winner.gateStatus && loser.gateStatus) winner.gateStatus = loser.gateStatus;
    if (!winner.hasNursing && loser.hasNursing) winner.hasNursing = true;
    if (!winner.isOstomate && loser.isOstomate) winner.isOstomate = true;
    if (!winner.hasSeated && loser.hasSeated) winner.hasSeated = true;
    if (!winner.hasSquat && loser.hasSquat) winner.hasSquat = true;
    if (!winner.hasWashlet && loser.hasWashlet) winner.hasWashlet = true;
    if (winner.feeStatus === 'unknown' && loser.feeStatus !== 'unknown') winner.feeStatus = loser.feeStatus;
    if (winner.wheelchairStatus === 'unknown' && loser.wheelchairStatus !== 'unknown') {
      winner.wheelchairStatus = loser.wheelchairStatus;
      winner.isWheelchair = loser.isWheelchair;
    }
    if (!winner.osmId && loser.osmId) { winner.osmType = loser.osmType; winner.osmId = loser.osmId; }
    winner.badges = buildItemBadges(winner, winner.catKey || '');
  }

  function buildItemBadges(it, catKey) {
    if (!it) return [];
    var badges = [];
    if (it.hasIndoorToilet) badges.push('🚻 ' + nt('indoorWcBadge'));
    if (it.level) badges.push('🏢 ' + it.level);
    if (it.gateStatus === 'inside') badges.push('🎫 ' + nt('gateInsideShort'));
    else if (it.gateStatus === 'outside') badges.push('🚶 ' + nt('gateOutsideShort'));
    if (it.is24h) badges.push(mt('badge24h'));
    else if (it.nightTier === 'confirmed') badges.push('🌙 ' + nt('nightBadge'));
    if (it.isWheelchair || it.wheelchairStatus === 'yes') badges.push(mt('badgeWheelchair'));
    if (it.feeStatus === 'free') badges.push(mt('badgeFree'));
    if (catKey === 'bikeParking' || catKey === 'mopedParking' || (!catKey && (it.isCovered || it.capacity))) {
      if (it.isCovered) badges.push('☂️ ' + nt('routeParkCovered'));
      if (it.capacity) badges.push('🅿️ ' + it.capacity);
    }
    if (it.hasSeated) badges.push('🚽 ' + nt('extraSeated'));
    if (it.hasWashlet) badges.push('💦 ' + nt('extraWashlet'));
    return badges;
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
        var prev = out[dupIdx];
        cur.dist = Math.min(cur.dist, prev.dist);
        mergeDuplicateMeta(cur, prev);
        out[dupIdx] = cur;
      } else {
        mergeDuplicateMeta(out[dupIdx], cur);
      }
    }
    out.sort(function (a, b) { return a.dist - b.dist; });
    return out.slice(0, cap);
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

  function formatLocalRow(row, catKey) {
    var fl = String(row.flags || '');
    var badges = [];
    var rawName = cleanName(row.name || '');
    var openingHours = cleanHours(row.hours || row.openingHours || '');
    var hInfo = evalHoursInfo(openingHours);
    var is24h = hInfo.is24h;
    var isWheelchair = fl.indexOf('w') >= 0;
    var feeStatus = fl.indexOf('f') >= 0 ? 'free' : (fl.indexOf('x') >= 0 ? 'paid' : 'unknown');
    var isMale = fl.indexOf('m') >= 0;
    var isFemale = fl.indexOf('e') >= 0;
    var isOstomate = fl.indexOf('o') >= 0;
    var isUnisex = fl.indexOf('u') >= 0 || isOstomate || (isWheelchair && fl.indexOf('b') >= 0);
    var hasIndoorToilet = fl.indexOf('i') >= 0;
    var level = formatLevel(row.level || '');
    var gateStatus = detectGateStatus({ name: row.name }, fl);
    var hasNursing = fl.indexOf('n') >= 0;
    var paperStatus = fl.indexOf('r') >= 0 ? 'yes' : 'unknown';
    var handwashStatus = fl.indexOf('h') >= 0 ? 'yes' : 'unknown';
    var isIndoor = fl.indexOf('d') >= 0;
    var hasSeated = fl.indexOf('s') >= 0;
    var hasSquat = fl.indexOf('q') >= 0;
    var hasWashlet = fl.indexOf('j') >= 0;
    var isKonbini = KONBINI_RE.test(rawName);
    var isRoadside = ROADSIDE_RE.test(rawName);
    var nightInfo = evalNightInfo(openingHours, is24h, isKonbini, isRoadside);

    if (hasIndoorToilet) badges.push('🚻 ' + nt('indoorWcBadge'));
    if (level) badges.push('🏢 ' + level);
    if (gateStatus === 'inside') badges.push('🎫 ' + nt('gateInsideShort'));
    else if (gateStatus === 'outside') badges.push('🚶 ' + nt('gateOutsideShort'));
    if (is24h) badges.push(mt('badge24h'));
    else if (nightInfo.nightTier === 'confirmed') badges.push('🌙 ' + nt('nightBadge'));
    if (isWheelchair) badges.push(mt('badgeWheelchair'));
    if (feeStatus === 'free') badges.push(mt('badgeFree'));
    if (hasSeated) badges.push('🚽 ' + nt('extraSeated'));
    if (hasWashlet) badges.push('💦 ' + nt('extraWashlet'));

    var nb = (typeof window !== 'undefined' && window.WCNearby) || (typeof root !== 'undefined' && root.WCNearby);
    var accessClass = nb ? nb.classifyToilet({ flags: fl, catKey: catKey }) : 'unknown';
    return {
      name: rawName || fallbackPlaceName(catKey), isNamed: !!rawName, sub: '',
      lat: row.lat, lon: row.lon, badges: badges,
      is24h: is24h, openingHours: openingHours,
      hoursState: hInfo.hoursState, hoursConfidence: hInfo.hoursConfidence,
      isKonbini: isKonbini, isRoadside: isRoadside,
      isNightSafe: nightInfo.isNightSafe, nightTier: nightInfo.nightTier,
      isCovered: false, capacity: '',
      feeStatus: feeStatus, feeCharge: '',
      wheelchairStatus: isWheelchair ? 'yes' : 'unknown', isWheelchair: isWheelchair,
      isMale: isMale, isFemale: isFemale, isUnisex: isUnisex, isOstomate: isOstomate,
      hasIndoorToilet: hasIndoorToilet,
      level: level, gateStatus: gateStatus,
      hasNursing: hasNursing, paperStatus: paperStatus, handwashStatus: handwashStatus, isIndoor: isIndoor,
      hasSeated: hasSeated, hasSquat: hasSquat, hasWashlet: hasWashlet,
      osmType: '', osmId: null,
      accessClass: accessClass, dataSource: 'local'
    };
  }

  function findNearby(catKey, lat, lon, startRadiusIdx, findOpts) {
    var cat = CATS[catKey], radii = (cat && cat.radii) || [1200, 3000, 8000];
    var forceFresh = !!(findOpts && findOpts.forceFresh);
    function queryLocalFallback(r) {
      if (!cat || !cat.local || !opts || !opts.findLocalToilets) return Promise.resolve([]);
      return opts.findLocalToilets(cat.local, lat, lon, r, MAX_CANDIDATES).then(function (rows) {
        return rows.map(function (row) { return formatLocalRow(row, catKey); });
      }).catch(function () { return []; });
    }
    function cacheItems(cacheKey, list, apiState) {
      putBounded(searchCache, cacheKey, {
        ts: Date.now(),
        apiState: apiState,
        items: list.map(function (it) {
          return {
            name: it.name, isNamed: it.isNamed, sub: it.sub, lat: it.lat, lon: it.lon,
            badges: it.badges, is24h: it.is24h, openingHours: it.openingHours || '',
            hoursState: it.hoursState || 'unknown', hoursConfidence: it.hoursConfidence || 'low',
            isKonbini: !!it.isKonbini, isRoadside: !!it.isRoadside,
            isNightSafe: !!it.isNightSafe, nightTier: it.nightTier || '',
            isCovered: !!it.isCovered, capacity: it.capacity || '',
            feeStatus: it.feeStatus || 'unknown', feeCharge: it.feeCharge || '',
            wheelchairStatus: it.wheelchairStatus || 'unknown', isWheelchair: !!it.isWheelchair,
            isMale: !!it.isMale, isFemale: !!it.isFemale, isUnisex: !!it.isUnisex, isOstomate: !!it.isOstomate,
            hasIndoorToilet: !!it.hasIndoorToilet,
            level: it.level || '', gateStatus: it.gateStatus || '',
            hasNursing: !!it.hasNursing, paperStatus: it.paperStatus || 'unknown',
            handwashStatus: it.handwashStatus || 'unknown', isIndoor: !!it.isIndoor,
            hasSeated: !!it.hasSeated, hasSquat: !!it.hasSquat, hasWashlet: !!it.hasWashlet,
            osmType: it.osmType || '', osmId: it.osmId || null,
            accessClass: it.accessClass, dataSource: it.dataSource || 'unknown'
          };
        })
      }, CACHE_CAPS.search);
    }
    function tryRadiusIdx(idx) {
      var r = radii[Math.min(idx, radii.length - 1)];
      var cacheKey = catKey + ':' + lat.toFixed(3) + ',' + lon.toFixed(3) + ':' + r;
      var cached = searchCache[cacheKey];
      var cachedLive = !!(cached && cached.apiState && (cached.apiState.hadLiveOverpass || cached.apiState.hadLiveBackup));
      var ttl = cachedLive ? CACHE_TTL_MS : DEGRADED_CACHE_TTL_MS;
      if (!forceFresh && cached && cached.ts && (Date.now() - cached.ts) < ttl) {
        var fresh = mergeNearbyCandidates(catKey, attachFreshMetrics(cached.items, lat, lon));
        return Promise.resolve({ items: fresh, radius: r, radiusIdx: idx, apiState: cached.apiState || null });
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return queryLocalFallback(r).then(function (localRows) {
          var sorted = mergeNearbyCandidates(catKey, attachFreshMetrics(localRows, lat, lon));
          return { items: sorted, radius: r, radiusIdx: idx, apiState: { rateLimited: false, overloaded: false, hadLiveOverpass: false, hadLiveBackup: false, liveSource: null } };
        });
      }
      if (!forceFresh && inflightSearch[cacheKey]) {
        return inflightSearch[cacheKey].then(function (res) {
          return { items: mergeNearbyCandidates(catKey, attachFreshMetrics(res.items, lat, lon)), radius: res.radius, radiusIdx: res.radiusIdx, apiState: res.apiState };
        });
      }
      var liveP = queryLiveOsm(catKey, lat, lon, r);
      var locP = cat && cat.local ? queryLocalFallback(r) : Promise.resolve([]);

      var p = Promise.all([liveP, locP]).then(function (pair) {
        var liveRes = pair[0], locRows = pair[1];
        var hasLiveCust = liveRes.items.some(function (it) { return it.accessClass === 'customers'; });
        var nomKonbiniP = (catKey === 'konbini' || catKey === 'wcNearby')
          ? ((!liveRes.ok || !hasLiveCust)
            ? queryNominatimPlaces('konbini', lat, lon, r)
            : Promise.resolve({ items: [], ok: true, rateLimited: false, overloaded: false }))
          : Promise.resolve({ items: [], ok: true, rateLimited: false, overloaded: false });

        return nomKonbiniP.then(function (nkRes) {
          var hasLive = !!(liveRes.hadLiveOverpass || liveRes.hadLiveBackup);
          var apiState = {
            rateLimited: !!(liveRes.rateLimited || (!hasLive && nkRes.rateLimited)),
            overloaded: hasLive ? false : !!(liveRes.overloaded || nkRes.overloaded),
            hadLiveOverpass: !!liveRes.hadLiveOverpass,
            hadLiveBackup: !!liveRes.hadLiveBackup,
            liveSource: liveRes.source || null
          };
          var combined = liveRes.items.concat(locRows).concat(nkRes.items);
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
            if (!hasLive) {
              apiState.rateLimited = apiState.rateLimited || !!nomRes.rateLimited;
              apiState.overloaded = apiState.overloaded || !!nomRes.overloaded;
            }
            var finalMerged = mergeNearbyCandidates(catKey, attachFreshMetrics(combined.concat(nomRes.items), lat, lon));
            if (finalMerged.length) cacheItems(cacheKey, finalMerged, apiState);
            return { items: finalMerged, radius: r, radiusIdx: idx, apiState: apiState };
          });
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

  function searchNearbyWithWalk(catKey, origin, onUpdate, searchOpts) {
    if (!CATS[catKey] || !origin) return Promise.resolve();
    return findNearby(catKey, origin.lat, origin.lon, null, searchOpts).then(function (res) {
      var list = res.items || [];
      var st = res.apiState || null;
      if (onUpdate) onUpdate({ items: list.slice(), radius: res.radius, walkSorted: false, apiState: st });
      if ((typeof navigator !== 'undefined' && navigator.onLine === false) || !list.length) return;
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

  function buildOsmNoteUrl(item) {
    if (!item || item.lat == null || item.lon == null) return 'https://www.openstreetmap.org/note/new';
    return 'https://www.openstreetmap.org/note/new#map=19/' + Number(item.lat).toFixed(5) + '/' + Number(item.lon).toFixed(5);
  }

  function rankUrgentCandidates(items, nowDate) {
    var hrsMod = (typeof window !== 'undefined' && window.WCHours) || (typeof root !== 'undefined' && root.WCHours);
    var lateNight = !!(hrsMod && hrsMod.isJapanLateNight && hrsMod.isJapanLateNight(nowDate));
    return items.slice().sort(function (a, b) {
      function score(it) {
        var d = effectiveDist(it);
        var penalty = 0;
        if (it.hoursConfidence === 'high' && it.hoursState === 'closed') penalty += 800;
        else if (it.is24h || (it.hoursConfidence === 'high' && it.hoursState === 'open')) penalty -= 60;
        if (lateNight) {
          if (it.nightTier === 'confirmed' || it.is24h) penalty -= 40;
          else if (it.nightTier === 'konbini' || it.isKonbini) penalty -= 15;
        }
        if (it.accessClass === 'public') penalty -= 35;
        else if (it.accessClass === 'customers') penalty -= 20;
        return d + penalty;
      }
      return score(a) - score(b);
    });
  }

  /**
   * Finds toilets inside a geometric corridor along a GeoJSON LineString route (coords = [[lon, lat], ...]).
   * Supports raw offline rows ({ lat, lon, name, hours, flags, level }) or formatted place items.
   * Returns stops sorted ascending by cumulative distance along the route (alongM), with perpendicular detourM.
   */
  function findToiletsAlongRoute(coords, candidates, maxDetourM, routeOpts) {
    if (!Array.isArray(coords) || coords.length < 2 || !Array.isArray(candidates) || !candidates.length) return [];
    var capDetour = maxDetourM != null && isFinite(maxDetourM) ? Number(maxDetourM) : 200;
    var ro = routeOpts || {};
    var nightOnly = !!ro.nightOnly;
    var excludeDestM = ro.excludeDestRadiusM != null ? Number(ro.excludeDestRadiusM) : 35;
    var excludeStartM = ro.excludeStartRadiusM != null ? Number(ro.excludeStartRadiusM) : 0;
    var limit = ro.limit != null ? Math.max(1, Number(ro.limit)) : 12;

    var minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (var i = 0; i < coords.length; i++) {
      var lo = coords[i][0], la = coords[i][1];
      if (!isFinite(lo) || !isFinite(la)) continue;
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
    }
    if (!isFinite(minLat)) return [];

    var refLat = (minLat + maxLat) / 2;
    var mPerLat = 111320;
    var mPerLon = 111320 * Math.max(0.2, Math.cos(refLat * Math.PI / 180));
    var padLat = (capDetour + 40) / mPerLat;
    var padLon = (capDetour + 40) / mPerLon;
    var oLon = coords[0][0], oLat = coords[0][1];
    var dLon = coords[coords.length - 1][0], dLat = coords[coords.length - 1][1];

    var segs = [];
    var totalLen = 0;
    for (var s = 0; s < coords.length - 1; s++) {
      var ax = (coords[s][0] - oLon) * mPerLon;
      var ay = (coords[s][1] - oLat) * mPerLat;
      var bx = (coords[s + 1][0] - oLon) * mPerLon;
      var by = (coords[s + 1][1] - oLat) * mPerLat;
      var dx = bx - ax, dy = by - ay;
      var lenSq = dx * dx + dy * dy;
      var segLen = Math.sqrt(lenSq);
      segs.push({ ax: ax, ay: ay, dx: dx, dy: dy, lenSq: lenSq, segLen: segLen, cumStart: totalLen });
      totalLen += segLen;
    }
    if (!segs.length) return [];

    var hits = [];
    var capSq = capDetour * capDetour;
    for (var c = 0; c < candidates.length; c++) {
      var raw = candidates[c];
      if (!raw || !isFinite(raw.lat) || !isFinite(raw.lon)) continue;
      if (raw.lat < minLat - padLat || raw.lat > maxLat + padLat || raw.lon < minLon - padLon || raw.lon > maxLon + padLon) continue;

      if (excludeDestM > 0 && haversine(raw.lat, raw.lon, dLat, dLon) <= excludeDestM) continue;
      if (excludeStartM > 0 && haversine(raw.lat, raw.lon, oLat, oLon) <= excludeStartM) continue;

      var px = (raw.lon - oLon) * mPerLon;
      var py = (raw.lat - oLat) * mPerLat;
      var bestDSq = Infinity;
      var bestAlong = 0;
      for (var k = 0; k < segs.length; k++) {
        var sg = segs[k];
        var t = sg.lenSq > 0 ? ((px - sg.ax) * sg.dx + (py - sg.ay) * sg.dy) / sg.lenSq : 0;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        var rx = px - (sg.ax + t * sg.dx);
        var ry = py - (sg.ay + t * sg.dy);
        var dSq = rx * rx + ry * ry;
        if (dSq < bestDSq) {
          bestDSq = dSq;
          bestAlong = sg.cumStart + t * sg.segLen;
        }
      }
      if (bestDSq > capSq) continue;

      var item = raw.dataSource ? Object.assign({}, raw) : formatLocalRow(raw, 'wcNearby');
      if (item.isNightSafe == null) {
        var ni = evalNightInfo(item.openingHours || item.hours || '', !!item.is24h, !!item.isKonbini, !!item.isRoadside);
        item.isNightSafe = ni.isNightSafe;
        item.nightTier = ni.nightTier;
      }
      if (nightOnly && !item.isNightSafe) continue;

      item.detourM = Math.round(Math.sqrt(bestDSq));
      item.alongM = Math.round(bestAlong);
      hits.push(item);
    }

    if (!hits.length) return [];

    // Deduplicate nearby stops within 40m (prefer smaller detour and richer metadata)
    hits.sort(function (a, b) {
      var scoreA = a.detourM - (a.is24h ? 20 : 0) - (a.isNamed ? 15 : 0);
      var scoreB = b.detourM - (b.is24h ? 20 : 0) - (b.isNamed ? 15 : 0);
      return scoreA !== scoreB ? scoreA - scoreB : (a.alongM - b.alongM);
    });
    var deduped = [];
    for (var h = 0; h < hits.length; h++) {
      var cur = hits[h], dup = false;
      for (var d = 0; d < deduped.length; d++) {
        if (haversine(cur.lat, cur.lon, deduped[d].lat, deduped[d].lon) < 40) { dup = true; break; }
      }
      if (!dup) deduped.push(cur);
    }

    if (deduped.length <= limit) {
      deduped.sort(function (a, b) { return a.alongM - b.alongM || a.detourM - b.detourM; });
      return deduped;
    }

    // Spread stops across the full route length via buckets so dense start stations don't starve later segments
    var bucketCount = limit;
    var bucketW = Math.max(150, totalLen / bucketCount);
    var buckets = new Array(bucketCount);
    for (var b = 0; b < deduped.length; b++) {
      var it = deduped[b];
      var bIdx = Math.min(bucketCount - 1, Math.max(0, Math.floor(it.alongM / bucketW)));
      if (!buckets[bIdx]) buckets[bIdx] = it;
    }
    var chosen = [];
    var chosenSet = new Set();
    for (var bi = 0; bi < bucketCount; bi++) {
      if (buckets[bi]) { chosen.push(buckets[bi]); chosenSet.add(buckets[bi]); }
    }
    for (var f = 0; f < deduped.length && chosen.length < limit; f++) {
      if (!chosenSet.has(deduped[f])) { chosen.push(deduped[f]); chosenSet.add(deduped[f]); }
    }
    chosen.sort(function (a, b) { return a.alongM - b.alongM || a.detourM - b.detourM; });
    return chosen;
  }

  // Zero-dependency screen-pixel radius clusterer for dense urban stations (disabled at zoom >= 16)
  function clusterPoints(items, zoom) {
    var list = Array.isArray(items) ? items : [];
    var z = typeof zoom === 'number' && isFinite(zoom) ? zoom : 16;
    if (z >= 16 || list.length <= 1) {
      return list.map(function (it, idx) {
        return { type: 'point', lat: it.lat, lon: it.lon, item: it, idx: idx, members: [{ item: it, idx: idx }] };
      });
    }
    var metersPerPx = 127100 / Math.pow(2, Math.max(8, z));
    var thresholdM = Math.max(25, 38 * metersPerPx);
    var clusters = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var hit = null;
      for (var c = 0; c < clusters.length; c++) {
        if (haversine(it.lat, it.lon, clusters[c].lat, clusters[c].lon) <= thresholdM) {
          hit = clusters[c];
          break;
        }
      }
      if (!hit) {
        clusters.push({ lat: it.lat, lon: it.lon, sumLat: it.lat, sumLon: it.lon, members: [{ item: it, idx: i }] });
      } else {
        hit.members.push({ item: it, idx: i });
        hit.sumLat += it.lat;
        hit.sumLon += it.lon;
        hit.lat = hit.sumLat / hit.members.length;
        hit.lon = hit.sumLon / hit.members.length;
      }
    }
    return clusters.map(function (cl) {
      if (cl.members.length === 1) {
        return { type: 'point', lat: cl.members[0].item.lat, lon: cl.members[0].item.lon, item: cl.members[0].item, idx: cl.members[0].idx, members: cl.members };
      }
      return { type: 'cluster', lat: cl.lat, lon: cl.lon, count: cl.members.length, members: cl.members };
    });
  }

  function clearSearchCache() {
    searchCache = Object.create(null);
  }

  function resetState() {
    searchCache = Object.create(null);
    inflightSearch = Object.create(null);
    overpassDownUntil = Object.create(null);
    lastGoodOverpassUrl = null;
    qleverDownUntil = 0;
    routeCache = Object.create(null);
    walkCache = Object.create(null);
  }

  var api = {
    init: function (config) { opts = config; },
    setCategories: function (c) { CATS = c || {}; },
    haversine: haversine,
    bearingDeg: bearingDeg,
    effectiveDist: effectiveDist,
    sortItemsNearest: sortItemsNearest,
    formatLevel: formatLevel,
    detectGateStatus: detectGateStatus,
    evalHoursInfo: evalHoursInfo,
    formatOverpassItem: formatOverpassItem,
    formatLocalRow: formatLocalRow,
    buildItemBadges: buildItemBadges,
    buildOverpassQuery: buildOverpassQuery,
    getOrderedOverpassMirrors: getOrderedOverpassMirrors,
    queryOverpass: queryOverpass,
    buildQleverQuery: buildQleverQuery,
    parseQleverRow: parseQleverRow,
    queryQlever: queryQlever,
    queryLiveOsm: queryLiveOsm,
    queryNominatimPlaces: queryNominatimPlaces,
    fetchWalkTable: fetchWalkTable,
    fetchOsrm: fetchOsrm,
    decodePolyline6: decodePolyline6,
    valhallaToOsrmRoute: valhallaToOsrmRoute,
    findNearby: findNearby,
    searchNearbyWithWalk: searchNearbyWithWalk,
    mergeNearbyCandidates: mergeNearbyCandidates,
    buildOsmNoteUrl: buildOsmNoteUrl,
    rankUrgentCandidates: rankUrgentCandidates,
    findToiletsAlongRoute: findToiletsAlongRoute,
    clusterPoints: clusterPoints,
    putBounded: putBounded,
    clearSearchCache: clearSearchCache,
    resetState: resetState,
    OVERPASS_URLS: OVERPASS_URLS,
    QLEVER_URL: QLEVER_URL,
    OVERPASS_TIMEOUT_MS: OVERPASS_TIMEOUT_MS,
    DEGRADED_CACHE_TTL_MS: DEGRADED_CACHE_TTL_MS,
    HEDGE_DELAY_MS: HEDGE_DELAY_MS,
    OSRM_BIKE: OSRM_BIKE,
    VALHALLA_URL: VALHALLA_URL,
    WALK_TABLE_CAP: WALK_TABLE_CAP,
    CACHE_CAPS: CACHE_CAPS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCProviders = api;
})(typeof window !== 'undefined' ? window : globalThis);

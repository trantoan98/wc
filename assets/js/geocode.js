/* Multi-source Japanese address geocoder: direct coords/Maps URL, Zipcloud postal lookup, GSI Japan, Nominatim, and Photon */
(function (root) {
  'use strict';

  var NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
  var GSI_URL = 'https://msearch.gsi.go.jp/address-search/AddressSearch';
  var PHOTON_URL = 'https://photon.komoot.io/api/';
  var ZIPCLOUD_URL = 'https://zipcloud.ibsnet.co.jp/api/search';

  function cleanName(s) { return String(s || '').replace(/;/g, ' · ').trim(); }
  function inJapan(lat, lon) { return lat >= 20 && lat <= 46 && lon >= 122 && lon <= 154; }

  function haversine(lat1, lon1, lat2, lon2) {
    var R = 6371000, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function fetchWithTimeout(url, fetchOpts, timeoutMs) {
    if (typeof AbortController !== 'function') return fetch(url, fetchOpts);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs);
    return fetch(url, Object.assign({}, fetchOpts || {}, { signal: ctrl.signal }))
      .then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }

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
    var hasPrimary = pool.some(function (x) { return x.source === 'gsi' || x.source === 'nom' || x.source === 'station'; });
    pool.forEach(function (it) {
      var sc = (it.importance || 0) * 10;
      if (it.source === 'station') sc += 3.8;
      else if (it.source === 'gsi') sc += 3.5;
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

  var GEO_CACHE_TTL_MS = 10 * 60 * 1000;
  var GEO_CACHE_CAP = 30;
  var geoCache = Object.create(null);

  function putGeoCache(key, items) {
    if (key in geoCache) delete geoCache[key];
    geoCache[key] = { ts: Date.now(), items: items };
    var keys = Object.keys(geoCache);
    while (keys.length > GEO_CACHE_CAP) delete geoCache[keys.shift()];
  }

  function clearCache() { geoCache = Object.create(null); }

  function search(raw, options) {
    var cfg = options || {};
    var langPref = cfg.langPref || cfg.lang || 'en,ja';
    var jp = cfg.jpAddr || (typeof window !== 'undefined' ? window.WCJpAddr : null);
    var stMod = cfg.stations || (typeof window !== 'undefined' ? window.WCStations : null);
    var variants = jp ? jp.buildQueryVariants(raw) : { normalized: raw, postalCode: null, nominatim: [raw], gsi: [raw], photon: [raw] };
    var wantStation = /(駅|えき|エキ|\bstation\b|\beki\b)/i.test(variants.normalized);
    var isOff = !!(cfg.offlineOnly || (typeof navigator !== 'undefined' && navigator.onLine === false));

    var cacheKey = (isOff ? 'off:' : 'on:') + langPref + ':' + String(variants.normalized || raw).toLowerCase();
    var hit = geoCache[cacheKey];
    if (hit && (Date.now() - hit.ts) < GEO_CACHE_TTL_MS) {
      return Promise.resolve(hit.items.slice());
    }

    var offlineStP = (stMod && stMod.search) ? stMod.search(raw, 6).catch(function () { return []; }) : Promise.resolve([]);
    if (isOff) {
      return offlineStP.then(function (stHits) {
        var ranked = rankAndDedupeGeo(stHits, true, cfg.refGps || null);
        if (ranked.length) putGeoCache(cacheKey, ranked);
        return ranked;
      });
    }

    return Promise.all([
      offlineStP,
      variants.postalCode ? fetchZipcloud(variants.postalCode) : Promise.resolve(null)
    ]).then(function (pair) {
      var stHits = pair[0] || [], zipAddr = pair[1];
      var tasks = [];
      if (zipAddr) {
        tasks.push(geocodeGsi(zipAddr));
        tasks.push(geocodeNominatim(zipAddr, langPref));
      } else {
        // Wave 1: at most 1 Nominatim request (respecting 1 req/s policy) + up to 2 GSI Japan requests
        variants.gsi.slice(0, 2).forEach(function (vq) { tasks.push(geocodeGsi(vq)); });
        if (variants.nominatim[0]) tasks.push(geocodeNominatim(variants.nominatim[0], langPref));
      }

      return Promise.all(tasks).then(function (sets) {
        var all = stHits.slice();
        sets.forEach(function (s) { if (Array.isArray(s)) all = all.concat(s); });
        if (all.length >= 2) return all;
        var extra = [];
        variants.gsi.slice(zipAddr ? 0 : 2, 4).forEach(function (vq) { extra.push(geocodeGsi(vq)); });
        if (variants.nominatim[1]) extra.push(geocodeNominatim(variants.nominatim[1], langPref));
        else if (zipAddr && variants.nominatim[0]) extra.push(geocodeNominatim(variants.nominatim[0], langPref));
        if (variants.photon[0]) extra.push(geocodePhoton(variants.photon[0]));
        if (!extra.length) return all;
        return Promise.all(extra).then(function (exSets) {
          exSets.forEach(function (s) { if (Array.isArray(s)) all = all.concat(s); });
          return all;
        });
      });
    }).then(function (all) {
      var ranked = rankAndDedupeGeo(all, wantStation, cfg.refGps || null);
      if (ranked.length) putGeoCache(cacheKey, ranked);
      return ranked;
    });
  }

  var revCache = Object.create(null);

  function reverseJa(lat, lon, options) {
    var la = Number(lat), lo = Number(lon);
    if (!isFinite(la) || !isFinite(lo)) return Promise.resolve({ addressJa: '', coords: '', source: 'none' });
    var key = la.toFixed(4) + ',' + lo.toFixed(4);
    var coords = la.toFixed(5) + ', ' + lo.toFixed(5);
    var hit = revCache[key];
    if (hit && (Date.now() - hit.ts) < GEO_CACHE_TTL_MS) {
      return Promise.resolve(hit.val);
    }
    var cfg = options || {};
    var isOff = !!(cfg.offlineOnly || (typeof navigator !== 'undefined' && navigator.onLine === false));
    var stMod = cfg.stations || (typeof window !== 'undefined' ? window.WCStations : null);

    function nearestStationFallback() {
      if (!stMod || typeof stMod.getAll !== 'function') {
        return Promise.resolve({ addressJa: '', coords: coords, source: 'coords' });
      }
      return Promise.resolve().then(function () { return stMod.getAll(); }).then(function (list) {
        if (!Array.isArray(list) || !list.length) return { addressJa: '', coords: coords, source: 'coords' };
        var best = null, bestD = Infinity;
        for (var i = 0; i < list.length; i++) {
          var s = list[i];
          if (!s || !isFinite(Number(s.lat)) || !isFinite(Number(s.lon))) continue;
          var d = haversine(la, lo, Number(s.lat), Number(s.lon));
          if (d < bestD) { bestD = d; best = s; }
        }
        if (best && bestD < 5000) {
          var nm = best.name || best.ja || best.label || '';
          var distTxt = bestD < 1000 ? Math.round(bestD) + 'm' : (bestD / 1000).toFixed(1) + 'km';
          return { addressJa: nm ? (nm + ' 付近（約' + distTxt + '）') : '', coords: coords, source: 'station' };
        }
        return { addressJa: '', coords: coords, source: 'coords' };
      }).catch(function () {
        return { addressJa: '', coords: coords, source: 'coords' };
      });
    }

    if (isOff) return nearestStationFallback();

    var nomUrl = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=ja' +
      '&lat=' + encodeURIComponent(la) + '&lon=' + encodeURIComponent(lo);
    return fetchWithTimeout(nomUrl, null, 5500)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        var a = (j && j.address) || {};
        var ordered = [
          a.province || a.state,
          a.city || a.county || a.town || a.village,
          a.city_district || a.suburb || a.ward,
          a.quarter || a.neighbourhood,
          a.road,
          a.house_number
        ].filter(Boolean);
        var built = ordered.join('');
        if (!built && j && j.display_name) {
          built = String(j.display_name).split(',').map(function (p) { return p.trim(); }).reverse().filter(function (p) {
            return p && p !== '日本' && !/^\d{3}-\d{4}$/.test(p);
          }).join('');
        }
        if (!built) throw new Error('empty');
        var val = { addressJa: built, coords: coords, source: 'nominatim' };
        revCache[key] = { ts: Date.now(), val: val };
        return val;
      })
      .catch(function () {
        var gsiRevUrl = 'https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=' +
          encodeURIComponent(la) + '&lon=' + encodeURIComponent(lo);
        return fetchWithTimeout(gsiRevUrl, null, 4500)
          .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
          .then(function (j) {
            var lv = j && j.results && j.results.lv01Nm;
            if (!lv || lv === '−') throw new Error('empty');
            var val = { addressJa: String(lv), coords: coords, source: 'gsi' };
            revCache[key] = { ts: Date.now(), val: val };
            return val;
          })
          .catch(nearestStationFallback);
      });
  }

  var api = {
    inJapan: inJapan,
    fetchZipcloud: fetchZipcloud,
    geocodeNominatim: geocodeNominatim,
    geocodeGsi: geocodeGsi,
    geocodePhoton: geocodePhoton,
    rankAndDedupeGeo: rankAndDedupeGeo,
    search: search,
    reverseJa: reverseJa,
    clearCache: clearCache
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCGeocode = api;
})(typeof window !== 'undefined' ? window : globalThis);

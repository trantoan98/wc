/* Supplementary positioning technologies: hybrid accuracy classifier, direct coords/Maps URL parser, opt-in coarse IP fallback (no API key, never persisted), and digital compass heading (iOS/Android) */
(function (root) {
  'use strict';

  var IP_ENDPOINTS = [
    {
      url: 'https://get.geojs.io/v1/ip/geo.json',
      parse: function (j) {
        if (!j || j.latitude == null || j.longitude == null) return null;
        return { lat: parseFloat(j.latitude), lon: parseFloat(j.longitude), city: [j.city, j.region].filter(Boolean).join(', ') };
      }
    },
    {
      url: 'https://ipwho.is/',
      parse: function (j) {
        if (!j || j.success === false || j.latitude == null || j.longitude == null) return null;
        return { lat: parseFloat(j.latitude), lon: parseFloat(j.longitude), city: [j.city, j.region].filter(Boolean).join(', ') };
      }
    }
  ];

  function validCoord(lat, lon) {
    return isFinite(lat) && isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
  }

  function parseDirectCoords(input) {
    var s = String(input || '').trim();
    if (!s) return null;
    var m = s.match(/^geo:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
    if (m) {
      var gLat = parseFloat(m[1]), gLon = parseFloat(m[2]);
      if (validCoord(gLat, gLon)) return { lat: gLat, lon: gLon };
    }
    var gMap = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) ||
      s.match(/[?&](?:q|ll|query|destination)=(-?\d+(?:\.\d+)?)(?:%2C|,)(-?\d+(?:\.\d+)?)/i);
    if (gMap) {
      var uLat = parseFloat(gMap[1]), uLon = parseFloat(gMap[2]);
      if (validCoord(uLat, uLon)) return { lat: uLat, lon: uLon };
    }
    var plain = s.match(/^(-?\d{1,2}\.\d{3,})\s*[,;\s]\s*(-?\d{1,3}\.\d{3,})$/);
    if (plain) {
      var pLat = parseFloat(plain[1]), pLon = parseFloat(plain[2]);
      if (validCoord(pLat, pLon)) return { lat: pLat, lon: pLon };
    }
    return null;
  }

  function classifyPosition(accMeters) {
    if (accMeters == null || !isFinite(accMeters) || accMeters <= 0) return { method: 'gps', labelKey: 'accGps', acc: null };
    if (accMeters <= 40) return { method: 'gps', labelKey: 'accGps', acc: Math.round(accMeters) };
    if (accMeters <= 500) return { method: 'network', labelKey: 'accNetwork', acc: Math.round(accMeters) };
    return { method: 'coarse', labelKey: 'accCoarse', acc: Math.round(accMeters) };
  }

  function formatAccuracyText(accMeters, trNearby) {
    var info = classifyPosition(accMeters);
    var lbl = trNearby ? trNearby(info.labelKey) : info.method;
    if (info.acc == null) return lbl;
    var distTxt = info.acc < 1000 ? ('±' + info.acc + ' m') : ('±' + (info.acc / 1000).toFixed(1) + ' km');
    return lbl + ' ' + distTxt;
  }

  function fetchWithTimeout(url, ms) {
    if (typeof AbortController !== 'function') return fetch(url);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, ms);
    return fetch(url, { signal: ctrl.signal })
      .then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }

  // Only call when the user explicitly requests coarse IP estimation; never persisted to localStorage.
  function locateByIp() {
    var idx = 0;
    function tryNext() {
      if (idx >= IP_ENDPOINTS.length) return Promise.reject(new Error('ip_unavailable'));
      var ep = IP_ENDPOINTS[idx++];
      return fetchWithTimeout(ep.url, 5000)
        .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
        .then(function (json) {
          var parsed = ep.parse(json);
          if (!parsed || !validCoord(parsed.lat, parsed.lon)) throw new Error('ip_invalid');
          return { lat: parsed.lat, lon: parsed.lon, city: parsed.city || '', method: 'ip', acc: null };
        })
        .catch(tryNext);
    }
    return tryNext();
  }

  var compassHandler = null;
  var compassEventName = null;
  var compassFallbackTimer = null;

  function stopCompass() {
    if (compassFallbackTimer) {
      clearTimeout(compassFallbackTimer);
      compassFallbackTimer = null;
    }
    if (typeof window === 'undefined' || !compassHandler || !compassEventName) return;
    window.removeEventListener(compassEventName, compassHandler, true);
    compassHandler = null;
    compassEventName = null;
  }

  function extractHeading(e) {
    if (!e) return null;
    if (typeof e.webkitCompassHeading === 'number' && isFinite(e.webkitCompassHeading)) {
      return (e.webkitCompassHeading + 360) % 360;
    }
    if (typeof e.alpha === 'number' && isFinite(e.alpha) && e.absolute !== false) {
      return (360 - e.alpha) % 360;
    }
    if (typeof e.alpha === 'number' && isFinite(e.alpha)) {
      return (360 - e.alpha) % 360;
    }
    return null;
  }

  function startCompass(onHeading) {
    stopCompass();
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return Promise.reject(new Error('no_compass'));
    }
    function bind() {
      return new Promise(function (resolve) {
        var gotFirst = false;
        compassEventName = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
        compassHandler = function (e) {
          var h = extractHeading(e);
          if (h == null) return;
          gotFirst = true;
          onHeading(h);
        };
        window.addEventListener(compassEventName, compassHandler, true);
        compassFallbackTimer = setTimeout(function () {
          compassFallbackTimer = null;
          if (!gotFirst && compassEventName === 'deviceorientationabsolute') {
            stopCompass();
            compassEventName = 'deviceorientation';
            compassHandler = function (e) {
              var h = extractHeading(e);
              if (h != null) onHeading(h);
            };
            window.addEventListener(compassEventName, compassHandler, true);
          }
        }, 1200);
        resolve(true);
      }).catch(function (err) { stopCompass(); throw err; });
    }
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      return DeviceOrientationEvent.requestPermission().then(function (state) {
        if (state !== 'granted') throw new Error('compass_denied');
        return bind();
      });
    }
    return bind();
  }

  var api = {
    parseDirectCoords: parseDirectCoords,
    classifyPosition: classifyPosition,
    formatAccuracyText: formatAccuracyText,
    locateByIp: locateByIp,
    startCompass: startCompass,
    stopCompass: stopCompass
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCLocate = api;
})(typeof window !== 'undefined' ? window : globalThis);

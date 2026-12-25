/* Web Share Target parser: extracts coordinates or search text from shared Google Maps / geo / plain links */
(function () {
  'use strict';

  function extractFromUrl(search) {
    try {
      var sp = new URLSearchParams(search || '');
      var rawTitle = String(sp.get('shared_title') || '').trim();
      var rawText = String(sp.get('shared_text') || '').trim();
      var rawUrl = String(sp.get('shared_url') || '').trim();
      if (!rawTitle && !rawText && !rawUrl) return null;

      var candidates = [rawUrl, rawText, rawTitle].filter(Boolean);
      var locate = (typeof window !== 'undefined' && window.WCLocate) ? window.WCLocate : null;
      if (locate && typeof locate.parseCoords === 'function') {
        for (var i = 0; i < candidates.length; i++) {
          var hit = locate.parseCoords(candidates[i]);
          if (hit && isFinite(hit.lat) && isFinite(hit.lon)) {
            return {
              kind: 'coords',
              lat: hit.lat,
              lon: hit.lon,
              name: rawTitle || rawText.slice(0, 80) || ''
            };
          }
        }
      }

      // Fallback regex for raw lat,lon or @lat,lon or q=lat,lon inside shared text/URL
      var combined = candidates.join(' ');
      var m = combined.match(/(?:@|[?&](?:q|query|ll|center)=|geo:)\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i) ||
              combined.match(/\b(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})\b/);
      if (m) {
        var lat = parseFloat(m[1]), lon = parseFloat(m[2]);
        if (isFinite(lat) && isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
          return { kind: 'coords', lat: lat, lon: lon, name: rawTitle || '' };
        }
      }

      var query = (rawTitle || rawText).replace(/https?:\/\/\S+/g, '').trim().slice(0, 120);
      if (query) return { kind: 'query', query: query };
      return null;
    } catch (e) {
      return null;
    }
  }

  var api = { extractFromUrl: extractFromUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCShareTarget = api;
})();

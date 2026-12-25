/* Weather widget: Open-Meteo current + 24h hourly + 1-3h rain + heatstroke/snow alerts + UV + wind + 4-day forecast + BigDataCloud place name */
(function () {
  'use strict';

  var API_PARAMS = 'current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,snowfall,weather_code,wind_speed_10m,uv_index&hourly=temperature_2m,precipitation_probability,precipitation,snowfall,weather_code,uv_index,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,snowfall_sum&timezone=auto&forecast_days=4';

  var W = function (c) {
    return c === 0 ? ['☀️', 'clear'] :
           c <= 2 ? ['⛅', 'fewClouds'] :
           c === 3 ? ['☁️', 'cloudy'] :
           c <= 48 ? ['🌫️', 'fog'] :
           c <= 57 ? ['🌦️', 'drizzle'] :
           c <= 67 ? ['🌧️', 'rainDesc'] :
           c <= 77 ? ['❄️', 'snow'] :
           c <= 82 ? ['🌧️', 'showers'] :
           c <= 86 ? ['❄️', 'snowFall'] : ['⛈️', 'storm'];
  };

  function isSnowCode(c) { return (c >= 71 && c <= 77) || c === 85 || c === 86; }
  function findStartHourIdx(d) {
    var H = d.hourly;
    if (!H || !Array.isArray(H.time) || !H.time.length) return -1;
    var cur = d.current && d.current.time ? String(d.current.time).slice(0, 13) : '';
    if (cur) for (var i = 0; i < H.time.length; i++) if (String(H.time[i]).slice(0, 13) === cur) return i;
    return 0;
  }

  var WEATHER_CACHE_KEY = 'wc-last-weather';
  var opts = null;
  var lastWeather = null, lastPlace = null, lastCoords = null, customWeatherActive = false;
  var descKey = 'noData', placeKey = 'weatherTapPrompt', statusKey = null, updatedAt = null;
  var placeReqId = 0, weatherReqId = 0;

  function fetchWithTimeout(url, timeoutMs) {
    if (typeof AbortController !== 'function') return fetch(url);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs);
    return fetch(url, { signal: ctrl.signal })
      .then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }

  function saveWeatherCache() {
    if (!lastWeather) return;
    try {
      // Never persist coordinates to localStorage (keep only coarse human-readable place name).
      var safePlace = lastPlace ? {
        locality: lastPlace.locality || '',
        city: lastPlace.city || '',
        principalSubdivision: lastPlace.principalSubdivision || '',
        lang: lastPlace.lang || ''
      } : null;
      if (safePlace && !safePlace.locality && !safePlace.city && !safePlace.principalSubdivision) safePlace = null;
      localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({
        data: lastWeather,
        place: safePlace,
        updatedAt: updatedAt ? updatedAt.toISOString() : new Date().toISOString()
      }));
    } catch (e) {}
  }
  function loadWeatherCache() {
    try {
      var raw = localStorage.getItem(WEATHER_CACHE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && parsed.data && parsed.data.current ? parsed : null;
    } catch (e) { return null; }
  }

  function $id(id) { return document.getElementById(id); }
  function wt(key, vars) {
    var s = (opts && opts.trSection('weather', key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', String(vars[k])); });
    return s;
  }
  function tr(key) { return (opts && opts.trCore(key)) || key; }

  function uvInfo(val) {
    var v = val == null ? 0 : val;
    if (v >= 8) return { cls: 'uv-very', label: wt('uvVery') };
    if (v >= 6) return { cls: 'uv-high', label: wt('uvHigh') };
    if (v >= 3) return { cls: 'uv-mod', label: wt('uvMod') };
    return { cls: 'uv-low', label: wt('uvLow') };
  }

  function renderStatus() {
    var el = $id('status');
    if (!el) return;
    if (!statusKey) { el.textContent = ''; return; }
    if ((statusKey === 'updated' || statusKey === 'savedOfflineAt') && updatedAt) {
      var locale = (opts.getLangMeta() && opts.getLangMeta().locale) || 'vi-VN';
      var t;
      try { t = updatedAt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }); }
      catch (e) { t = updatedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
      el.textContent = tr(statusKey) + ' ' + t;
    } else {
      el.textContent = tr(statusKey);
    }
  }
  function msg(key) { statusKey = key; renderStatus(); }

  function syncFavBtn() {
    var fb = $id('weather-fav-btn');
    if (!fb || !window.WCFavorites || !lastCoords) return;
    fb.hidden = false;
    var on = WCFavorites.isFavPlace(lastCoords.lat, lastCoords.lon);
    fb.classList.toggle('on', on);
    fb.setAttribute('aria-pressed', on ? 'true' : 'false');
    fb.setAttribute('aria-label', WCFavorites.saveBtnLabel(on));
    fb.textContent = on ? '★' : '☆';
  }

  function placeNameText(g) {
    var n = [g.locality || g.city, g.principalSubdivision].filter(Boolean).join(', ');
    $id('place').textContent = n || g.coords || tr(placeKey);
  }

  function placeName(lat, lon) {
    var reqId = ++placeReqId;
    var coords = lat.toFixed(2) + ', ' + lon.toFixed(2);
    if (!lastPlace || lastPlace.coords !== coords) {
      lastPlace = { coords: coords };
      $id('place').textContent = coords;
    }
    var geoLang = (opts.getLangMeta() && opts.getLangMeta().geoLang) || 'vi';
    fetchWithTimeout('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + lat + '&longitude=' + lon + '&localityLanguage=' + geoLang, 5500)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (g) {
        if (reqId !== placeReqId) return;
        lastPlace = { locality: g.locality, city: g.city, principalSubdivision: g.principalSubdivision, coords: coords, lang: opts.getLang() };
        placeNameText(lastPlace);
        saveWeatherCache();
        if (g.principalSubdivision) loadNeighborWeather(lat, lon, g.principalSubdivision);
        if (window.WCMaps && !customWeatherActive) WCMaps.updateGpsLabel([g.locality || g.city, g.principalSubdivision].filter(Boolean).join(', '));
      })
      .catch(function () {});
  }

  function renderExtras(d) {
    var c = d.current || {};
    var H = d.hourly || {};
    var startIdx = findStartHourIdx(d);

    var uvLbl = $id('uv-label');
    if (uvLbl) uvLbl.textContent = wt('uvLabel');

    var uvEl = $id('uv');
    if (uvEl) {
      var uvVal = c.uv_index != null ? c.uv_index : (startIdx >= 0 && H.uv_index ? H.uv_index[startIdx] : null);
      uvEl.textContent = '';
      if (uvVal != null) {
        var info = uvInfo(uvVal);
        uvEl.appendChild(document.createTextNode(uvVal.toFixed(1).replace(/\.0$/, '')));
        var tag = document.createElement('span'); tag.className = 'uv-tag ' + info.cls; tag.textContent = info.label;
        uvEl.appendChild(tag);
      } else uvEl.textContent = '--';
    }

    var alertsEl = $id('weather-alerts');
    if (alertsEl) {
      alertsEl.textContent = '';
      var appT = c.apparent_temperature != null ? Math.round(c.apparent_temperature) : Math.round(c.temperature_2m || 0);
      var realT = c.temperature_2m || 0;
      var hum = c.relative_humidity_2m || 0;

      function addAlert(cls, ico, title, body) {
        var box = document.createElement('div'); box.className = 'w-alert ' + cls;
        var spI = document.createElement('span'); spI.className = 'w-alert-ico'; spI.setAttribute('aria-hidden', 'true'); spI.textContent = ico;
        var txt = document.createElement('div');
        var st = document.createElement('strong'); st.textContent = title;
        var bd = document.createElement('span'); bd.textContent = body;
        txt.appendChild(st); txt.appendChild(bd); box.appendChild(spI); box.appendChild(txt);
        alertsEl.appendChild(box);
      }

      if (appT >= 35 || (realT >= 33 && hum >= 65)) addAlert('danger', '🚨', wt('heatDangerTitle'), wt('heatDangerBody', { t: appT }));
      else if (appT >= 31 || (realT >= 30 && hum >= 60)) addAlert('heat', '🌡️', wt('heatWarnTitle'), wt('heatWarnBody', { t: appT }));
      else if (appT >= 28) addAlert('caution', '💧', wt('heatCautionTitle'), wt('heatCautionBody', { t: appT }));

      var curSnow = c.snowfall || 0;
      var snowSum = curSnow;
      var hasSnow = isSnowCode(c.weather_code) || curSnow > 0;
      if (startIdx >= 0 && Array.isArray(H.time)) {
        var firstHrSnow = (H.snowfall && H.snowfall[startIdx]) || 0;
        snowSum = Math.max(curSnow, firstHrSnow);
        if (firstHrSnow > 0 || (H.weather_code && isSnowCode(H.weather_code[startIdx]))) hasSnow = true;
        for (var s = startIdx + 1; s < Math.min(startIdx + 12, H.time.length); s++) {
          var sAmt = (H.snowfall && H.snowfall[s]) || 0;
          snowSum += sAmt;
          if (sAmt > 0 || (H.weather_code && isSnowCode(H.weather_code[s]))) hasSnow = true;
        }
      }
      if (hasSnow) addAlert('snow', '❄️', wt('snowAlertTitle'), wt('snowAlertBody', { mm: snowSum.toFixed(1) }));
      alertsEl.hidden = alertsEl.children.length === 0;
    }

    var rainBox = $id('rain-next');
    if (rainBox && startIdx >= 0 && Array.isArray(H.time)) {
      rainBox.textContent = '';
      var slots = [], peak = null;
      for (var k = 1; k <= 3; k++) {
        var idx = startIdx + k;
        if (idx >= H.time.length) break;
        var sl = {
          time: String(H.time[idx]).slice(11, 16),
          prob: (H.precipitation_probability && H.precipitation_probability[idx]) || 0,
          mm: (H.precipitation && H.precipitation[idx]) || 0
        };
        slots.push(sl);
        if ((sl.prob >= 40 || sl.mm >= 0.2) && (!peak || sl.prob > peak.prob || sl.mm > peak.mm)) peak = sl;
      }
      var head = document.createElement('p'); head.className = 'rain-next-head';
      head.textContent = peak ? ('🌧️ ' + wt('rainLikely', { t: peak.time, p: peak.prob, mm: peak.mm.toFixed(1) })) : ('✓ ' + wt('rainNextTitle') + ' · ' + wt('rainNone'));
      rainBox.appendChild(head);
      var grid = document.createElement('div'); grid.className = 'rain-next-grid';
      slots.forEach(function (sl) {
        var cell = document.createElement('div'); cell.className = 'rain-slot' + ((sl.prob >= 40 || sl.mm >= 0.2) ? ' wet' : '');
        var rt = document.createElement('span'); rt.className = 'r-time'; rt.textContent = sl.time;
        var rp = document.createElement('span'); rp.className = 'r-prob'; rp.textContent = sl.prob + '%';
        var rm = document.createElement('span'); rm.className = 'r-mm'; rm.textContent = sl.mm.toFixed(1) + ' mm';
        cell.appendChild(rt); cell.appendChild(rp); cell.appendChild(rm); grid.appendChild(cell);
      });
      rainBox.appendChild(grid);
      rainBox.hidden = slots.length === 0;
    }

    var hTitle = $id('hourly-title'); if (hTitle) hTitle.textContent = wt('hourlyTitle');
    var hList = $id('hourly');
    if (hList && startIdx >= 0 && Array.isArray(H.time)) {
      hList.textContent = '';
      var endIdx = Math.min(startIdx + 24, H.time.length);
      for (var h = startIdx; h < endIdx; h++) {
        var li = document.createElement('li');
        var ht = document.createElement('span'); ht.className = 'h-time'; ht.textContent = h === startIdx ? wt('nowLabel') : String(H.time[h]).slice(11, 16);
        var hi = document.createElement('span'); hi.className = 'h-ico'; hi.setAttribute('aria-hidden', 'true'); hi.textContent = W(H.weather_code ? H.weather_code[h] : 0)[0];
        var htmp = document.createElement('span'); htmp.className = 'h-temp'; htmp.textContent = Math.round(H.temperature_2m ? H.temperature_2m[h] : 0) + '°';
        var hp = document.createElement('span'); hp.className = 'h-prob'; hp.textContent = '💧' + ((H.precipitation_probability && H.precipitation_probability[h]) || 0) + '%';
        var hw = document.createElement('span'); hw.className = 'h-wind'; hw.textContent = Math.round((H.wind_speed_10m && H.wind_speed_10m[h]) || 0) + ' km/h';
        li.appendChild(ht); li.appendChild(hi); li.appendChild(htmp); li.appendChild(hp); li.appendChild(hw);
        hList.appendChild(li);
      }
      var wrap = $id('hourly-wrap'); if (wrap) wrap.hidden = false;
    }
  }

  function showWeather(d) {
    lastWeather = d;
    var c = d.current;
    var pair = W(c.weather_code);
    $id('icon').textContent = pair[0];
    $id('desc').textContent = tr(pair[1]);
    $id('temp').textContent = Math.round(c.temperature_2m) + '°';
    var sumBadge = $id('weather-sum-badge');
    if (sumBadge) { sumBadge.textContent = pair[0] + ' ' + Math.round(c.temperature_2m) + '°'; sumBadge.hidden = false; }
    $id('feel').textContent = tr('feels') + ' ' + Math.round(c.apparent_temperature) + '°C';
    $id('rain').textContent = c.precipitation + ' mm';
    $id('wind').textContent = Math.round(c.wind_speed_10m) + ' km/h';
    $id('hum').textContent = c.relative_humidity_2m + '%';
    renderExtras(d);
    renderOutfitAdvice(d);
    var D = d.daily;
    var list = $id('days');
    list.textContent = '';
    var dayNames = opts.getDays();
    for (var k = 0; k < D.time.length; k++) {
      var p = D.precipitation_probability_max[k] == null ? 0 : D.precipitation_probability_max[k];
      var name = k === 0 ? tr('today') : k === 1 ? tr('tomorrow') : dayNames[new Date(D.time[k] + 'T00:00').getDay()];
      var li = document.createElement('li');
      var spN = document.createElement('span'); spN.className = 'dname'; spN.textContent = name;
      var spI = document.createElement('span'); spI.className = 'dico'; spI.setAttribute('aria-hidden', 'true'); spI.textContent = W(D.weather_code[k])[0];
      var bar = document.createElement('div'); bar.className = 'bar';
      var fill = document.createElement('i'); fill.style.width = Math.max(0, Math.min(100, p)) + '%'; bar.appendChild(fill);
      var spP = document.createElement('span'); spP.className = 'prob'; spP.textContent = p + '%';
      var bT = document.createElement('b'); bT.textContent = Math.round(D.temperature_2m_min[k]) + '° / ' + Math.round(D.temperature_2m_max[k]) + '°';
      li.appendChild(spN); li.appendChild(spI); li.appendChild(bar); li.appendChild(spP); li.appendChild(bT);
      list.appendChild(li);
    }
  }

  var neighborCache = Object.create(null);
  var NEIGHBOR_TTL_MS = 15 * 60 * 1000;
  var neighborReqId = 0;
  var lastNeighborData = null;

  function renderNeighborWeather() {
    var wrap = $id('neighbor-weather-wrap');
    var titleEl = $id('neighbor-weather-title');
    var curEl = $id('neighbor-pref-cur');
    var grid = $id('neighbor-weather-grid');
    if (!wrap || !grid) return;
    if (!lastNeighborData || !lastNeighborData.items || !lastNeighborData.items.length) {
      wrap.hidden = true;
      return;
    }
    var lang = opts ? opts.getLang() : 'vi';
    if (titleEl) titleEl.textContent = wt('neighborsTitle');
    if (curEl && lastNeighborData.current && window.WCPrefectures) {
      curEl.textContent = WCPrefectures.formatName(lastNeighborData.current, lang);
    }
    grid.textContent = '';
    lastNeighborData.items.forEach(function (entry) {
      var pref = entry.pref;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nb-pref-card';
      btn.setAttribute('aria-label', (window.WCPrefectures ? WCPrefectures.formatName(pref, lang) : pref.en) + ' ' + Math.round(entry.temp) + '°C');

      var top = document.createElement('div'); top.className = 'nb-pref-top';
      var nm = document.createElement('strong'); nm.className = 'nb-pref-name';
      nm.textContent = lang === 'ja' ? pref.ja : pref.en;
      var sub = document.createElement('span'); sub.className = 'nb-pref-ja';
      sub.textContent = lang === 'ja' ? '' : pref.ja;
      top.appendChild(nm);
      if (sub.textContent) top.appendChild(sub);

      var mid = document.createElement('div'); mid.className = 'nb-pref-mid';
      var ico = document.createElement('span'); ico.className = 'nb-pref-ico'; ico.setAttribute('aria-hidden', 'true');
      ico.textContent = W(entry.code)[0];
      var tmp = document.createElement('span'); tmp.className = 'nb-pref-temp';
      tmp.textContent = Math.round(entry.temp) + '°';
      mid.appendChild(ico); mid.appendChild(tmp);

      var bot = document.createElement('div'); bot.className = 'nb-pref-bot';
      var hilo = document.createElement('span');
      hilo.textContent = Math.round(entry.min) + '° / ' + Math.round(entry.max) + '°';
      var rain = document.createElement('span'); rain.className = 'nb-pref-rain';
      rain.textContent = '💧' + Math.round(entry.rainProb || 0) + '%';
      bot.appendChild(hilo); bot.appendChild(rain);

      btn.appendChild(top); btn.appendChild(mid); btn.appendChild(bot);
      btn.addEventListener('click', function () {
        customWeatherActive = true;
        var lbl = window.WCPrefectures ? WCPrefectures.formatName(pref, lang) : pref.en;
        loadAt(pref.lat, pref.lon, lbl, pref.ja);
      });
      grid.appendChild(btn);
    });
    wrap.hidden = false;
  }

  function loadNeighborWeather(lat, lon, hintName) {
    if (!window.WCPrefectures || navigator.onLine === false) return;
    var info = WCPrefectures.getNeighbors(lat, lon, hintName, 6);
    if (!info || !info.neighbors || !info.neighbors.length) {
      lastNeighborData = null;
      renderNeighborWeather();
      return;
    }
    var cacheKey = info.current.id;
    var cached = neighborCache[cacheKey];
    if (cached && (Date.now() - cached.ts) < NEIGHBOR_TTL_MS) {
      lastNeighborData = cached.payload;
      renderNeighborWeather();
      return;
    }
    var nrid = ++neighborReqId;
    var lats = info.neighbors.map(function (p) { return p.lat.toFixed(4); }).join(',');
    var lons = info.neighbors.map(function (p) { return p.lon.toFixed(4); }).join(',');
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lats + '&longitude=' + lons +
      '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=auto';
    fetchWithTimeout(url, 8000)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (res) {
        if (nrid !== neighborReqId) return;
        var arr = Array.isArray(res) ? res : (res && res.current ? [res] : []);
        var items = [];
        for (var i = 0; i < info.neighbors.length && i < arr.length; i++) {
          var d = arr[i];
          if (!d || !d.current) continue;
          var daily = d.daily || {};
          items.push({
            pref: info.neighbors[i],
            temp: d.current.temperature_2m,
            code: d.current.weather_code,
            max: (daily.temperature_2m_max && daily.temperature_2m_max[0] != null) ? daily.temperature_2m_max[0] : d.current.temperature_2m,
            min: (daily.temperature_2m_min && daily.temperature_2m_min[0] != null) ? daily.temperature_2m_min[0] : d.current.temperature_2m,
            rainProb: (daily.precipitation_probability_max && daily.precipitation_probability_max[0]) || 0
          });
        }
        if (!items.length) return;
        var payload = { current: info.current, items: items };
        neighborCache[cacheKey] = { ts: Date.now(), payload: payload };
        lastNeighborData = payload;
        renderNeighborWeather();
      })
      .catch(function () {});
  }

  function loadAt(lat, lon, labelOverride, prefHint) {
    var reqId = ++weatherReqId;
    lastCoords = { lat: lat, lon: lon };
    syncFavBtn();
    if (labelOverride) {
      lastPlace = { locality: labelOverride, coords: lat.toFixed(2) + ', ' + lon.toFixed(2), lang: opts.getLang() };
      placeNameText(lastPlace);
    } else placeName(lat, lon);
    loadNeighborWeather(lat, lon, prefHint || labelOverride || null);
    msg('loadingWeather');
    var btn = $id('refresh');
    if (btn) btn.classList.add('is-loading');
    fetchWithTimeout('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&' + API_PARAMS, 8000)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        if (reqId !== weatherReqId) return;
        showWeather(d); updatedAt = new Date(); saveWeatherCache(); msg('updated');
      })
      .catch(function () {
        if (reqId !== weatherReqId) return;
        if (!lastWeather) { descKey = 'noData'; $id('desc').textContent = tr(descKey); }
        msg(lastWeather && updatedAt ? 'savedOfflineAt' : 'loadError');
      })
      .then(function () {
        if (reqId === weatherReqId && btn) btn.classList.remove('is-loading');
      });
  }

  function fetchCurrent() {
    var active = window.WCMaps ? WCMaps.getActiveOrigin() : null;
    if (active && active.isCustom) {
      customWeatherActive = true;
      loadAt(active.lat, active.lon, active.label);
      return;
    }
    customWeatherActive = false;
    if (!lastWeather) { descKey = 'loading'; $id('desc').textContent = tr(descKey); }
    if (!navigator.geolocation) { descKey = 'noData'; $id('desc').textContent = tr(descKey); msg('noGeo'); return; }
    msg('gettingLocation');
    navigator.geolocation.getCurrentPosition(function (p) {
      var lat = p.coords.latitude, lon = p.coords.longitude;
      if (window.WCMaps) WCMaps.setGpsOrigin(lat, lon, '');
      if (opts.onGpsCoords) opts.onGpsCoords({ lat: lat, lon: lon });
      loadAt(lat, lon, null);
    }, function (e) {
      if (!lastPlace) { placeKey = 'noLocation'; $id('place').textContent = tr(placeKey); }
      if (!lastWeather) { descKey = 'noData'; $id('desc').textContent = tr(descKey); }
      msg(e && e.code === 1 ? 'denied' : 'locationError');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }

  window.WCWeather = {
    init: function (config) {
      opts = config;
      var ref = $id('refresh');
      if (ref) ref.addEventListener('click', fetchCurrent);
      var fb = $id('weather-fav-btn');
      if (fb) {
        fb.addEventListener('click', function () {
          if (!lastCoords || !window.WCFavorites) return;
          var lbl = ($id('place').textContent || '').trim() || (lastCoords.lat.toFixed(2) + ', ' + lastCoords.lon.toFixed(2));
          WCFavorites.toggleFavPlace({ label: lbl, lat: lastCoords.lat, lon: lastCoords.lon });
          syncFavBtn();
        });
      }
      var uvLbl = $id('uv-label'); if (uvLbl) uvLbl.textContent = wt('uvLabel');
      var cached = loadWeatherCache();
      if (cached) {
        lastCoords = null;
        lastPlace = cached.place || null;
        updatedAt = cached.updatedAt ? new Date(cached.updatedAt) : null;
        if (lastPlace) placeNameText(lastPlace); else $id('place').textContent = tr(placeKey);
        showWeather(cached.data);
        syncFavBtn();
        statusKey = 'savedOfflineAt';
        renderStatus();
        if (lastPlace && (lastPlace.principalSubdivision || lastPlace.locality)) {
          loadNeighborWeather(null, null, lastPlace.principalSubdivision || lastPlace.locality);
        }
      } else {
        $id('place').textContent = tr(placeKey);
        $id('desc').textContent = tr(descKey);
      }
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'geolocation' }).then(function (st) {
          if (st.state === 'granted' && navigator.onLine !== false) fetchCurrent();
          st.onchange = function () {
            if (st.state === 'granted' && !customWeatherActive && navigator.onLine !== false) fetchCurrent();
          };
        }).catch(function () {});
      }
      buildAutoRefreshControl();
      restartAutoTimer();
    },
    onLanguageChange: function () {
      var uvLbl = $id('uv-label'); if (uvLbl) uvLbl.textContent = wt('uvLabel');
      if (lastWeather) showWeather(lastWeather); else $id('desc').textContent = tr(descKey);
      renderNeighborWeather();
      if (lastPlace) {
        placeNameText(lastPlace);
        if (lastCoords && lastPlace.lang !== opts.getLang() && navigator.onLine !== false) placeName(lastCoords.lat, lastCoords.lon);
      } else $id('place').textContent = tr(placeKey);
      renderStatus();
      syncFavBtn();
      updateAutoRefreshLabels();
      if (lastWeather) renderOutfitAdvice(lastWeather);
    },
    loadAt: loadAt,
    fetchCurrent: fetchCurrent,
    syncFavBtn: syncFavBtn,
    getAutoSec: getAutoSec,
    saveAutoSec: saveAutoSec,
    setCustomActive: function (flag) { customWeatherActive = flag; },
    helpers: { isSnowCode: isSnowCode, uvInfo: uvInfo, weatherIcon: W, outfitAdvice: outfitAdvice }
  };

  var outfitBoxEl = null;
  var OUTFIT_LABELS = {
    vi: {
      title: 'Gợi ý trang phục hôm nay',
      freezing: 'Áo phao dày, áo giữ nhiệt, khăn len & găng tay.',
      cold: 'Áo khoác dày/dạ, áo len và quần dài ấm.',
      chilly: 'Áo khoác nhẹ/cardigan kết hợp áo dài tay.',
      mild: 'Áo sơ mi hoặc thun dài tay thoải mái.',
      warm: 'Áo thun hoặc sơ mi mỏng thoáng mát.',
      hot: 'Quần áo mỏng nhẹ, thấm mồ hôi tốt.',
      veryHot: 'Trang phục mát tối đa, ưu tiên vải cotton/lanh sáng màu.',
      umbrella: '🌂 Mang ô / áo mưa',
      snowBoots: '🥾 Giày chống trượt',
      sunscreen: '🧴 Kem chống nắng / mũ',
      warmLayer: '🧣 Mang thêm áo khoác tối',
      windbreaker: '🌬️ Áo chắn gió'
    },
    ja: {
      title: '今日の服装おすすめ',
      freezing: '厚手のダウン、ヒートテック、マフラー・手袋を。',
      cold: '厚手のコートやニット、暖かいパンツがおすすめ。',
      chilly: 'ライトアウター・カーディガン＋長袖が快適。',
      mild: 'シャツや長袖カットソー1枚で過ごせます。',
      warm: '半袖Tシャツや薄手のシャツがおすすめ。',
      hot: '通気性の良い薄手の服で涼しく過ごしましょう。',
      veryHot: '綿・麻など明るい色の涼しい服装で熱中症対策を。',
      umbrella: '🌂 傘・レインコート持参',
      snowBoots: '🥾 滑りにくい靴',
      sunscreen: '🧴 日焼け止め・帽子',
      warmLayer: '🧣 夜の冷え込み対策に上着を',
      windbreaker: '🌬️ 防風ジャケット'
    },
    en: {
      title: 'What to wear today',
      freezing: 'Heavy down coat, thermal layer, scarf & gloves.',
      cold: 'Warm coat or sweater with long pants.',
      chilly: 'Light jacket or cardigan over a long-sleeve top.',
      mild: 'Comfortable long-sleeve shirt or light top.',
      warm: 'T-shirt or breathable short-sleeve shirt.',
      hot: 'Lightweight, sweat-wicking clothing.',
      veryHot: 'Light-colored linen/cotton clothing to stay cool.',
      umbrella: '🌂 Bring umbrella / raincoat',
      snowBoots: '🥾 Non-slip boots',
      sunscreen: '🧴 Sunscreen / hat',
      warmLayer: '🧣 Extra layer for evening',
      windbreaker: '🌬️ Windbreaker'
    }
  };

  function ot(key) {
    var lang = (opts && typeof opts.getLang === 'function' ? opts.getLang() : 'vi') || 'vi';
    var base = String(lang).split('-')[0];
    var pack = OUTFIT_LABELS[lang] || OUTFIT_LABELS[base] || OUTFIT_LABELS.en;
    return pack[key] || OUTFIT_LABELS.en[key] || key;
  }

  function outfitAdvice(d) {
    if (!d || !d.current) return null;
    var c = d.current;
    var D = d.daily || {};
    var curT = Number(c.temperature_2m);
    var tMax = (D.temperature_2m_max && D.temperature_2m_max[0] != null) ? Number(D.temperature_2m_max[0]) : curT;
    var tMin = (D.temperature_2m_min && D.temperature_2m_min[0] != null) ? Number(D.temperature_2m_min[0]) : curT;
    var effT = isFinite(tMax) && isFinite(tMin) ? (curT * 0.5 + tMax * 0.3 + tMin * 0.2) : curT;
    var tier = 'mild';
    var ico = '👕';
    if (effT <= 5) { tier = 'freezing'; ico = '🧥'; }
    else if (effT <= 10) { tier = 'cold'; ico = '🧥'; }
    else if (effT <= 15) { tier = 'chilly'; ico = '🧶'; }
    else if (effT <= 20) { tier = 'mild'; ico = '👔'; }
    else if (effT <= 25) { tier = 'warm'; ico = '👕'; }
    else if (effT <= 30) { tier = 'hot'; ico = '🩳'; }
    else { tier = 'veryHot'; ico = '🧢'; }

    var tips = [];
    var rainProb = (D.precipitation_probability_max && D.precipitation_probability_max[0]) || 0;
    var snowSum = (D.snowfall_sum && D.snowfall_sum[0]) || 0;
    var uvMax = (D.uv_index_max && D.uv_index_max[0]) || 0;
    var wind = Number(c.wind_speed_10m) || 0;

    if (rainProb >= 40 || (Number(c.precipitation) || 0) > 0) tips.push('umbrella');
    if (snowSum > 0 || isSnowCode(c.weather_code)) tips.push('snowBoots');
    if (uvMax >= 6) tips.push('sunscreen');
    if (isFinite(tMax) && isFinite(tMin) && (tMax - tMin) >= 8) tips.push('warmLayer');
    if (wind >= 25) tips.push('windbreaker');

    return { tier: tier, ico: ico, tips: tips, effTemp: Math.round(effT) };
  }

  function renderOutfitAdvice(d) {
    if (typeof document === 'undefined') return;
    var adv = outfitAdvice(d);
    if (!adv) return;
    if (!outfitBoxEl) {
      var anchor = $id('rain-next') || $id('feel');
      if (!anchor || !anchor.parentNode) return;
      outfitBoxEl = document.createElement('div');
      outfitBoxEl.className = 'weather-outfit';
      if (anchor.nextSibling) anchor.parentNode.insertBefore(outfitBoxEl, anchor.nextSibling);
      else anchor.parentNode.appendChild(outfitBoxEl);
    }
    outfitBoxEl.textContent = '';
    var h = document.createElement('p');
    h.className = 'weather-outfit-head';
    h.textContent = adv.ico + ' ' + ot('title');
    outfitBoxEl.appendChild(h);

    var main = document.createElement('p');
    main.className = 'weather-outfit-main';
    main.textContent = ot(adv.tier);
    outfitBoxEl.appendChild(main);

    if (adv.tips.length) {
      var tipRow = document.createElement('div');
      tipRow.className = 'weather-outfit-tips';
      adv.tips.forEach(function (tk) {
        var sp = document.createElement('span');
        sp.className = 'weather-outfit-chip';
        sp.textContent = ot(tk);
        tipRow.appendChild(sp);
      });
      outfitBoxEl.appendChild(tipRow);
    }
  }

  var AUTO_SEC_KEY = 'wc-weather-auto-sec';
  var AUTO_OPTIONS = [0, 30, 60, 120, 300];
  var autoTimer = null;
  var autoLblEl = null;
  var autoSelEl = null;

  var AUTO_LABELS = {
    vi: { label: 'Tự động cập nhật vị trí', off: 'Tắt', sec: '{n} giây', min: '{n} phút' },
    ja: { label: '位置情報の自動更新', off: 'オフ', sec: '{n}秒', min: '{n}分' },
    en: { label: 'Auto-update location', off: 'Off', sec: '{n}s', min: '{n}m' }
  };

  function at(key, vars) {
    var lang = (opts && typeof opts.getLang === 'function' ? opts.getLang() : 'vi') || 'vi';
    var base = String(lang).split('-')[0];
    var pack = AUTO_LABELS[lang] || AUTO_LABELS[base] || AUTO_LABELS.en;
    var s = pack[key] || AUTO_LABELS.en[key] || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', String(vars[k])); });
    return s;
  }

  function formatAutoOpt(sec) {
    if (!sec) return at('off');
    if (sec >= 60 && sec % 60 === 0) return at('min', { n: sec / 60 });
    return at('sec', { n: sec });
  }

  function getAutoSec() {
    try {
      var raw = localStorage.getItem(AUTO_SEC_KEY);
      if (raw == null || raw === '') return 60;
      var n = Number(raw);
      return AUTO_OPTIONS.indexOf(n) >= 0 ? n : 60;
    } catch (e) {
      return 60;
    }
  }

  function restartAutoTimer() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    var sec = getAutoSec();
    if (sec <= 0) return;
    autoTimer = setInterval(function () {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (!customWeatherActive) fetchCurrent();
    }, sec * 1000);
    if (autoTimer && typeof autoTimer.unref === 'function') autoTimer.unref();
  }

  function saveAutoSec(sec) {
    var n = Number(sec);
    var val = AUTO_OPTIONS.indexOf(n) >= 0 ? n : 60;
    try { localStorage.setItem(AUTO_SEC_KEY, String(val)); } catch (e) {}
    restartAutoTimer();
    return val;
  }

  function updateAutoRefreshLabels() {
    if (autoLblEl) autoLblEl.textContent = '🔄 ' + at('label');
    if (autoSelEl && autoSelEl.options) {
      for (var i = 0; i < autoSelEl.options.length; i++) {
        var o = autoSelEl.options[i];
        o.textContent = formatAutoOpt(Number(o.value));
      }
    }
  }

  function buildAutoRefreshControl() {
    if (typeof document === 'undefined' || autoSelEl) return;
    var ref = $id('refresh');
    if (!ref || !ref.parentNode) return;
    var row = document.createElement('div');
    row.className = 'weather-auto-row';
    autoLblEl = document.createElement('label');
    autoLblEl.setAttribute('for', 'weather-interval-sel');
    autoSelEl = document.createElement('select');
    autoSelEl.id = 'weather-interval-sel';
    autoSelEl.className = 'auth-input';
    var cur = getAutoSec();
    AUTO_OPTIONS.forEach(function (sec) {
      var o = document.createElement('option');
      o.value = String(sec);
      o.textContent = formatAutoOpt(sec);
      if (cur === sec) o.selected = true;
      autoSelEl.appendChild(o);
    });
    autoSelEl.addEventListener('change', function () {
      saveAutoSec(Number(autoSelEl.value));
    });
    row.appendChild(autoLblEl);
    row.appendChild(autoSelEl);
    if (ref.nextSibling) ref.parentNode.insertBefore(row, ref.nextSibling);
    else ref.parentNode.appendChild(row);
    updateAutoRefreshLabels();
  }
})();

/* Hands-free Voice Turn-by-Turn Navigation (headphones/Bluetooth TTS, GPS maneuver proximity alerts, off-route detection & screen Wake Lock) */
(function (root) {
  'use strict';

  var THRESHOLDS = {
    walk:    { prep: 45,  now: 18, arrive: 20, offRoute: 65  },
    bike:    { prep: 90,  now: 25, arrive: 25, offRoute: 80  },
    moped50: { prep: 130, now: 35, arrive: 30, offRoute: 95  },
    drive:   { prep: 180, now: 45, arrive: 35, offRoute: 110 }
  };

  function haversine(lat1, lon1, lat2, lon2) {
    var R = 6371000, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function distPointToSegMeters(lat, lon, lat1, lon1, lat2, lon2) {
    var rad = Math.PI / 180;
    var cosLat = Math.cos(lat * rad);
    var mPerDegLat = 111320;
    var mPerDegLon = 111320 * Math.max(0.2, cosLat);
    var px = (lon - lon1) * mPerDegLon;
    var py = (lat - lat1) * mPerDegLat;
    var dx = (lon2 - lon1) * mPerDegLon;
    var dy = (lat2 - lat1) * mPerDegLat;
    var len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return Math.hypot(px, py);
    var t = Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
    return Math.hypot(px - t * dx, py - t * dy);
  }

  function minDistToRouteMeters(lat, lon, coords) {
    if (!Array.isArray(coords) || coords.length < 2) return 0;
    var best = Infinity;
    for (var i = 0; i < coords.length - 1; i++) {
      var a = coords[i], b = coords[i + 1];
      var d = distPointToSegMeters(lat, lon, a[1], a[0], b[1], b[0]);
      if (d < best) best = d;
    }
    return best;
  }

  function getNavigableSteps(route) {
    var raw = (route && route.legs && route.legs[0] && Array.isArray(route.legs[0].steps)) ? route.legs[0].steps : [];
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var st = raw[i];
      if (st.distance === 0 && st.maneuver && st.maneuver.type === 'depart') continue;
      out.push(st);
    }
    return out;
  }

  function createProgressState() {
    return { stepIdx: 0, spokenPrep: Object.create(null), spokenNow: Object.create(null), arrived: false, lastRerouteTs: 0 };
  }

  function evaluateProgress(gps, route, state, mode, nowTs) {
    if (!gps || !route || !state) return { event: null, stepIdx: 0 };
    var th = THRESHOLDS[mode] || THRESHOLDS.walk;
    var steps = getNavigableSteps(route);
    var coords = route.geometry && Array.isArray(route.geometry.coordinates) ? route.geometry.coordinates : [];
    if (!steps.length) return { event: null, stepIdx: 0 };

    var lastPt = coords.length ? coords[coords.length - 1] : null;
    var lastStepLoc = steps[steps.length - 1] && steps[steps.length - 1].maneuver && steps[steps.length - 1].maneuver.location;
    var destLon = lastPt ? lastPt[0] : (lastStepLoc ? lastStepLoc[0] : null);
    var destLat = lastPt ? lastPt[1] : (lastStepLoc ? lastStepLoc[1] : null);
    var distToDest = (destLat != null && destLon != null) ? haversine(gps.lat, gps.lon, destLat, destLon) : Infinity;

    if (!state.arrived && distToDest <= th.arrive) {
      state.arrived = true;
      state.stepIdx = steps.length - 1;
      return { event: 'arrive', stepIdx: state.stepIdx, step: steps[state.stepIdx], distToTurn: distToDest, distToDest: distToDest };
    }

    var ts = typeof nowTs === 'number' ? nowTs : Date.now();
    if (coords.length >= 2) {
      var offDist = minDistToRouteMeters(gps.lat, gps.lon, coords);
      if (offDist > th.offRoute && (ts - state.lastRerouteTs) > 15000) {
        state.lastRerouteTs = ts;
        return { event: 'offroute', stepIdx: state.stepIdx, offDist: Math.round(offDist), distToDest: distToDest };
      }
    }

    // Advance active maneuver index when user passes a step and gets closer to a later maneuver
    if (state.stepIdx >= steps.length) state.stepIdx = steps.length - 1;
    while (state.stepIdx < steps.length - 1) {
      var curLoc = steps[state.stepIdx].maneuver && steps[state.stepIdx].maneuver.location;
      var nxtLoc = steps[state.stepIdx + 1].maneuver && steps[state.stepIdx + 1].maneuver.location;
      if (!curLoc || !nxtLoc) break;
      var dCur = haversine(gps.lat, gps.lon, curLoc[1], curLoc[0]);
      var dNxt = haversine(gps.lat, gps.lon, nxtLoc[1], nxtLoc[0]);
      if ((state.spokenNow[state.stepIdx] && dCur > th.now * 1.4 && dNxt < dCur) || (dCur < 12 && dNxt < 45)) {
        state.stepIdx++;
      } else {
        break;
      }
    }

    var idx = state.stepIdx;
    var active = steps[idx];
    var loc = active && active.maneuver && active.maneuver.location;
    if (!loc) return { event: null, stepIdx: idx, distToDest: distToDest };
    var distToTurn = haversine(gps.lat, gps.lon, loc[1], loc[0]);

    if (distToTurn <= th.now && !state.spokenNow[idx]) {
      state.spokenNow[idx] = true;
      state.spokenPrep[idx] = true;
      return { event: 'now', stepIdx: idx, step: active, distToTurn: Math.round(distToTurn), distToDest: Math.round(distToDest) };
    }
    if (distToTurn <= th.prep && !state.spokenPrep[idx]) {
      state.spokenPrep[idx] = true;
      return { event: 'prep', stepIdx: idx, step: active, distToTurn: Math.round(distToTurn), distToDest: Math.round(distToDest) };
    }
    return { event: null, stepIdx: idx, step: active, distToTurn: Math.round(distToTurn), distToDest: Math.round(distToDest) };
  }

  var active = false;
  var curRoute = null;
  var curMode = 'walk';
  var curState = createProgressState();
  var wakeLock = null;
  var hooks = null;

  function canSpeak() {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  }

  function speakText(text, locale) {
    if (!canSpeak() || !text) return false;
    try {
      window.speechSynthesis.cancel();
      if (typeof window.speechSynthesis.resume === 'function') window.speechSynthesis.resume();
      var u = new window.SpeechSynthesisUtterance(String(text));
      var target = String(locale || 'vi-VN').replace('_', '-');
      var base = target.split('-')[0].toLowerCase();
      u.lang = target;
      u.rate = 0.96;
      u.pitch = 1.0;
      var voices = window.speechSynthesis.getVoices() || [];
      var exact = null, prefix = null;
      for (var i = 0; i < voices.length; i++) {
        var vl = String(voices[i].lang || '').replace('_', '-').toLowerCase();
        if (vl === target.toLowerCase()) { exact = voices[i]; break; }
        if (!prefix && vl.indexOf(base) === 0) prefix = voices[i];
      }
      if (exact || prefix) u.voice = exact || prefix;
      window.speechSynthesis.speak(u);
      return true;
    } catch (e) {
      return false;
    }
  }

  function requestWakeLock() {
    if (typeof navigator === 'undefined' || !navigator.wakeLock || !navigator.wakeLock.request) return;
    navigator.wakeLock.request('screen').then(function (lock) {
      wakeLock = lock;
      lock.addEventListener('release', function () { if (wakeLock === lock) wakeLock = null; });
    }).catch(function () {});
  }

  function releaseWakeLock() {
    if (!wakeLock) return;
    try { wakeLock.release(); } catch (e) {}
    wakeLock = null;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && active && !wakeLock) requestWakeLock();
    });
  }

  function start(config) {
    hooks = config || {};
    curRoute = hooks.route || null;
    curMode = hooks.mode || 'walk';
    curState = createProgressState();
    active = true;
    requestWakeLock();
    if (hooks.introText) speakText(hooks.introText, hooks.locale);
    return true;
  }

  function setRoute(route, mode, locale, introText) {
    curRoute = route || null;
    curMode = mode || curMode;
    curState = createProgressState();
    if (active && introText) speakText(introText, locale);
  }

  function stop() {
    active = false;
    curRoute = null;
    curState = createProgressState();
    releaseWakeLock();
    if (canSpeak()) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
  }

  function onPosition(gps, locale) {
    if (!active || !curRoute || !gps) return null;
    var ev = evaluateProgress(gps, curRoute, curState, curMode);
    if (hooks && hooks.onProgress) hooks.onProgress(ev);
    if (!ev.event) return ev;
    if (hooks && hooks.formatSpeech) {
      var line = hooks.formatSpeech(ev);
      if (line) speakText(line, locale || (hooks && hooks.locale));
    }
    if (ev.event === 'offroute' && hooks && hooks.onOffRoute) {
      hooks.onOffRoute(gps);
    }
    return ev;
  }

  var api = {
    THRESHOLDS: THRESHOLDS,
    minDistToRouteMeters: minDistToRouteMeters,
    getNavigableSteps: getNavigableSteps,
    createProgressState: createProgressState,
    evaluateProgress: evaluateProgress,
    canSpeak: canSpeak,
    speakText: speakText,
    start: start,
    setRoute: setRoute,
    stop: stop,
    onPosition: onPosition,
    isActive: function () { return active; },
    getActiveStepIdx: function () { return curState.stepIdx; }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCVoiceNav = api;
})(typeof window !== 'undefined' ? window : globalThis);

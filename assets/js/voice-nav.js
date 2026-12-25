/* Hands-free Voice Turn-by-Turn Navigation (headphones/Bluetooth TTS, GPS maneuver proximity alerts, off-route detection & screen Wake Lock) */
(function (root) {
  'use strict';

  var SETTINGS_KEY = 'wc-voice-settings';
  var DEFAULT_SETTINGS = { rate: 1.0, volume: 1.0, chime: true, streetNames: true };
  var THRESHOLDS = {
    walk:    { prep: 45,  now: 18, arrive: 20, offRoute: 65  },
    bike:    { prep: 95,  now: 28, arrive: 25, offRoute: 80  },
    moped50: { prep: 150, now: 40, arrive: 30, offRoute: 95  },
    drive:   { prep: 190, now: 48, arrive: 35, offRoute: 110 }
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
      var segLen = haversine(curLoc[1], curLoc[0], nxtLoc[1], nxtLoc[0]);
      var movingTowardNext = dNxt < dCur || (segLen > 20 && dNxt < segLen - 10);
      if ((state.spokenNow[state.stepIdx] && dCur > th.now * 1.35 && movingTowardNext) || (dCur < 12 && dNxt < 45)) {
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
  var audioCtx = null;
  var pendingSpeakTimer = null;

  function clamp(num, lo, hi, fallback) {
    var n = Number(num);
    if (!isFinite(n)) return fallback;
    return Math.max(lo, Math.min(hi, n));
  }

  function sanitizeSettings(raw) {
    var obj = raw && typeof raw === 'object' ? raw : {};
    return {
      rate: Math.round(clamp(obj.rate, 0.7, 1.5, DEFAULT_SETTINGS.rate) * 100) / 100,
      volume: Math.round(clamp(obj.volume, 0.2, 1.0, DEFAULT_SETTINGS.volume) * 100) / 100,
      chime: typeof obj.chime === 'boolean' ? obj.chime : DEFAULT_SETTINGS.chime,
      streetNames: typeof obj.streetNames === 'boolean' ? obj.streetNames : DEFAULT_SETTINGS.streetNames
    };
  }

  function loadSettings() {
    try {
      if (typeof localStorage === 'undefined') return sanitizeSettings(null);
      var raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? sanitizeSettings(JSON.parse(raw)) : sanitizeSettings(null);
    } catch (e) {
      return sanitizeSettings(null);
    }
  }

  var settings = loadSettings();

  function getSettings() {
    return Object.assign({}, settings);
  }

  function setSettings(patch) {
    settings = sanitizeSettings(Object.assign({}, settings, patch || {}));
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {}
    return getSettings();
  }

  function clearPendingSpeak() {
    if (pendingSpeakTimer !== null) {
      clearTimeout(pendingSpeakTimer);
      pendingSpeakTimer = null;
    }
  }

  function getAudioCtx() {
    if (typeof window === 'undefined') return null;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      try { audioCtx = new Ctx(); } catch (e) { return null; }
    }
    return audioCtx;
  }

  function resumeAudio() {
    var ctx = getAudioCtx();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(function () {});
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  var CHIME_PATTERNS = {
    start:    [{ f: 659.25, t: 0,    d: 0.12, g: 0.18 }],
    prep:     [{ f: 880.00, t: 0,    d: 0.13, g: 0.24 }],
    now:      [{ f: 987.77, t: 0,    d: 0.10, g: 0.34 }, { f: 1318.51, t: 0.12, d: 0.14, g: 0.36 }],
    arrive:   [{ f: 523.25, t: 0,    d: 0.11, g: 0.26 }, { f: 659.25, t: 0.12, d: 0.11, g: 0.28 }, { f: 783.99, t: 0.24, d: 0.20, g: 0.30 }],
    offroute: [{ f: 440.00, t: 0,    d: 0.12, g: 0.28 }, { f: 349.23, t: 0.14, d: 0.16, g: 0.28 }]
  };

  function playChime(kind) {
    if (!settings.chime) return false;
    var ctx = getAudioCtx();
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') return false;
    var notes = CHIME_PATTERNS[kind] || CHIME_PATTERNS.prep;
    var volScale = clamp(settings.volume, 0.2, 1.0, 1.0);
    function schedule() {
      try {
        var base = ctx.currentTime + 0.01;
        for (var i = 0; i < notes.length; i++) {
          (function (n) {
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = kind === 'now' ? 'triangle' : 'sine';
            osc.frequency.setValueAtTime(n.f, base + n.t);
            var peak = Math.min(0.45, n.g * volScale);
            gain.gain.setValueAtTime(0.0001, base + n.t);
            gain.gain.linearRampToValueAtTime(peak, base + n.t + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, base + n.t + n.d);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.onended = function () {
              try { osc.disconnect(); gain.disconnect(); } catch (e) {}
            };
            osc.start(base + n.t);
            osc.stop(base + n.t + n.d + 0.02);
          })(notes[i]);
        }
      } catch (e) {}
    }
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        var resP = ctx.resume();
        if (resP && typeof resP.then === 'function') resP.then(schedule).catch(function () {});
        else schedule();
      } else {
        schedule();
      }
      return true;
    } catch (e) {
      return false;
    }
  }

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
      u.rate = clamp(settings.rate, 0.7, 1.5, DEFAULT_SETTINGS.rate);
      u.volume = clamp(settings.volume, 0.2, 1.0, DEFAULT_SETTINGS.volume);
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

  function announce(text, locale, kind) {
    clearPendingSpeak();
    var chimed = settings.chime && kind ? playChime(kind) : false;
    if (!text) return chimed;
    if (chimed) {
      var delay = kind === 'arrive' ? 420 : ((kind === 'now' || kind === 'offroute') ? 300 : 210);
      pendingSpeakTimer = setTimeout(function () {
        pendingSpeakTimer = null;
        speakText(text, locale);
      }, delay);
      return true;
    }
    return speakText(text, locale);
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
    resumeAudio();
    // Unlock iOS Safari speechSynthesis synchronously inside the user gesture before delayed chime playback
    if (canSpeak() && settings.chime && hooks.introText) {
      try {
        var prime = new window.SpeechSynthesisUtterance('');
        prime.volume = 0;
        prime.lang = String(hooks.locale || 'vi-VN').replace('_', '-');
        window.speechSynthesis.speak(prime);
      } catch (e) {}
    }
    requestWakeLock();
    if (hooks.introText) announce(hooks.introText, hooks.locale, 'start');
    return true;
  }

  function setRoute(route, mode, locale, introText) {
    curRoute = route || null;
    curMode = mode || curMode;
    curState = createProgressState();
    if (active && introText) announce(introText, locale, 'start');
  }

  function stop() {
    active = false;
    curRoute = null;
    curState = createProgressState();
    clearPendingSpeak();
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
      if (line) announce(line, locale || (hooks && hooks.locale), ev.event);
      else if (settings.chime) playChime(ev.event);
    }
    if (ev.event === 'offroute' && hooks && hooks.onOffRoute) {
      hooks.onOffRoute(gps);
    }
    return ev;
  }

  var api = {
    SETTINGS_KEY: SETTINGS_KEY,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    CHIME_PATTERNS: CHIME_PATTERNS,
    THRESHOLDS: THRESHOLDS,
    minDistToRouteMeters: minDistToRouteMeters,
    getNavigableSteps: getNavigableSteps,
    createProgressState: createProgressState,
    evaluateProgress: evaluateProgress,
    getSettings: getSettings,
    setSettings: setSettings,
    loadSettings: function () { settings = loadSettings(); return getSettings(); },
    shouldReadStreetNames: function () { return !!settings.streetNames; },
    resumeAudio: resumeAudio,
    playChime: playChime,
    canSpeak: canSpeak,
    speakText: speakText,
    announce: announce,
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

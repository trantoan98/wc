/* Supplementary positioning technologies: hybrid accuracy classifier, direct coords/Maps URL parser, and digital compass heading (iOS/Android) */
(function (root) {
  'use strict';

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
    var plain = s.match(/^(-?\d{1,2}\.\d{2,})\s*[,;]\s*(-?\d{1,3}\.\d{2,})$/) ||
      s.match(/^(-?\d{1,2}\.\d{3,})\s+(-?\d{1,3}\.\d{3,})$/);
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

  var compassHandler = null;
  var compassEventName = null;
  var compassFallbackHandler = null;
  var compassFallbackTimer = null;
  var lastSmoothHeading = null;

  function screenAngle() {
    if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number') {
      return screen.orientation.angle;
    }
    if (typeof window !== 'undefined' && typeof window.orientation === 'number') {
      return window.orientation;
    }
    return 0;
  }

  function angularDiff(a, b) {
    return (((b - a) % 360) + 540) % 360 - 180;
  }

  function unwrapAngle(prevDeg, nextDeg) {
    var norm = ((nextDeg % 360) + 360) % 360;
    if (prevDeg == null || !isFinite(prevDeg)) return norm;
    return prevDeg + angularDiff(prevDeg, norm);
  }

  function adaptiveAlpha(prevDeg, nextDeg) {
    if (prevDeg == null || !isFinite(prevDeg)) return 1;
    var absD = Math.abs(angularDiff(prevDeg, nextDeg));
    if (absD >= 25) return 0.85;
    if (absD >= 4) return 0.55;
    return 0.28;
  }

  function smoothAngle(prevDeg, nextDeg, alpha) {
    if (prevDeg == null || !isFinite(prevDeg)) return ((nextDeg % 360) + 360) % 360;
    var a = typeof alpha === 'number' ? alpha : adaptiveAlpha(prevDeg, nextDeg);
    var r1 = prevDeg * Math.PI / 180;
    var r2 = nextDeg * Math.PI / 180;
    var x = (1 - a) * Math.cos(r1) + a * Math.cos(r2);
    var y = (1 - a) * Math.sin(r1) + a * Math.sin(r2);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function relativeTurn(bearingDeg, headingDeg) {
    var delta = angularDiff(headingDeg, bearingDeg);
    var absDeg = Math.round(Math.abs(delta));
    var state = 'ahead';
    if (absDeg > 150) state = 'back';
    else if (delta > 20) state = 'right';
    else if (delta < -20) state = 'left';
    return { delta: delta, absDeg: absDeg, state: state };
  }

  function stopCompass() {
    if (compassFallbackTimer) {
      clearTimeout(compassFallbackTimer);
      compassFallbackTimer = null;
    }
    lastSmoothHeading = null;
    if (typeof window === 'undefined') return;
    if (compassHandler && compassEventName) {
      window.removeEventListener(compassEventName, compassHandler, true);
      compassHandler = null;
      compassEventName = null;
    }
    if (compassFallbackHandler) {
      window.removeEventListener('deviceorientation', compassFallbackHandler, true);
      compassFallbackHandler = null;
    }
  }

  function extractHeadingInfo(e) {
    if (!e) return null;
    var rot = screenAngle();
    if (typeof e.webkitCompassHeading === 'number' && isFinite(e.webkitCompassHeading)) {
      if (typeof e.webkitCompassAccuracy === 'number' && e.webkitCompassAccuracy < 0) return null;
      return { heading: (e.webkitCompassHeading + rot + 360) % 360, absolute: true };
    }
    if (typeof e.alpha === 'number' && isFinite(e.alpha)) {
      var isAbs = e.absolute === true || e.type === 'deviceorientationabsolute';
      return { heading: (360 - e.alpha + rot + 360) % 360, absolute: isAbs };
    }
    return null;
  }

  var alignAudioCtx = null;
  var audioUnlocked = false;
  var lastAlignCueAt = 0;

  function unlockAlignAudio() {
    if (typeof window === 'undefined') return null;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!alignAudioCtx) alignAudioCtx = new Ctx();
      if (alignAudioCtx.state === 'suspended' && typeof alignAudioCtx.resume === 'function') {
        alignAudioCtx.resume().catch(function () {});
      }
      // iOS Safari requires playing a silent buffer inside a user gesture to unlock Web Audio output
      if (!audioUnlocked && typeof alignAudioCtx.createBuffer === 'function' && typeof alignAudioCtx.createBufferSource === 'function') {
        try {
          var buf = alignAudioCtx.createBuffer(1, 1, 22050);
          var src = alignAudioCtx.createBufferSource();
          src.buffer = buf;
          src.connect(alignAudioCtx.destination);
          if (typeof src.start === 'function') src.start(0);
          audioUnlocked = true;
        } catch (e) {}
      }
      return alignAudioCtx;
    } catch (e) {
      return null;
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    var onFirstGesture = function () {
      unlockAlignAudio();
      if (alignAudioCtx && alignAudioCtx.state === 'running') {
        window.removeEventListener('pointerdown', onFirstGesture, true);
        window.removeEventListener('touchstart', onFirstGesture, true);
        window.removeEventListener('click', onFirstGesture, true);
      }
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('click', onFirstGesture, { capture: true, passive: true });
  }

  function playAlignedBeep() {
    var ctx = unlockAlignAudio();
    if (!ctx) return false;
    try {
      var fire = function () {
        var t0 = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(960, t0);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.exponentialRampToValueAtTime(0.45, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.18);
      };
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().then(fire).catch(function () {});
      } else {
        fire();
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function triggerAlignedFeedback() {
    var nowMs = Date.now();
    if (nowMs - lastAlignCueAt <= 1200) return false;
    lastAlignCueAt = nowMs;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate([160, 60, 120]); } catch (e) {}
    }
    playAlignedBeep();
    return true;
  }

  function startCompass(onHeading) {
    stopCompass();
    unlockAlignAudio();
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return Promise.reject(new Error('no_compass'));
    }
    var lockedAbsolute = false;

    function handleEvent(e) {
      var info = extractHeadingInfo(e);
      if (!info) return false;
      if (info.absolute) {
        if (!lockedAbsolute) {
          lockedAbsolute = true;
          if (compassFallbackHandler) {
            window.removeEventListener('deviceorientation', compassFallbackHandler, true);
            compassFallbackHandler = null;
          }
          if (compassFallbackTimer) {
            clearTimeout(compassFallbackTimer);
            compassFallbackTimer = null;
          }
        }
        lastSmoothHeading = smoothAngle(lastSmoothHeading, info.heading);
        onHeading(lastSmoothHeading, { absolute: true, raw: info.heading });
      } else if (!lockedAbsolute) {
        onHeading(info.heading, { absolute: false, raw: info.heading });
      }
      return true;
    }

    function bind() {
      return new Promise(function (resolve) {
        compassEventName = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
        compassHandler = function (e) { handleEvent(e); };
        window.addEventListener(compassEventName, compassHandler, true);
        if (compassEventName === 'deviceorientationabsolute') {
          // Listen to standard deviceorientation in parallel so the UI responds immediately if the device doesn't emit absolute events
          compassFallbackHandler = function (e) {
            if (!lockedAbsolute) handleEvent(e);
          };
          window.addEventListener('deviceorientation', compassFallbackHandler, true);
        }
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
    startCompass: startCompass,
    stopCompass: stopCompass,
    smoothAngle: smoothAngle,
    unwrapAngle: unwrapAngle,
    relativeTurn: relativeTurn,
    extractHeadingInfo: extractHeadingInfo,
    unlockAlignAudio: unlockAlignAudio,
    playAlignedBeep: playAlignedBeep,
    triggerAlignedFeedback: triggerAlignedFeedback
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCLocate = api;
})(typeof window !== 'undefined' ? window : globalThis);

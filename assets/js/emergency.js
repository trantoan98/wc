/* Emergency One-Tap Compass Guidance Mode (live GPS distance + bearing) & Special Assistance Care Cards (Wheelchair, Baby/Nursing, Ostomate) */
(function (root) {
  'use strict';

  var CARE_CARDS = [
    {
      id: 'wheelchair',
      ico: '♿',
      labelKey: 'careWheelchair',
      cat: 'wheelchairToilet',
      ja: 'すみません、多目的トイレはどこですか？',
      ro: 'Sumimasen, tamokuteki toire wa doko desu ka?',
      meaningKey: 'careWheelchairCard'
    },
    {
      id: 'baby',
      ico: '🤱',
      labelKey: 'careBaby',
      cat: 'babyToilet',
      ja: 'すみません、おむつ交換台や授乳室はありますか？',
      ro: 'Sumimasen, omutsu kōkandai ya junyūshitsu wa arimasu ka?',
      meaningKey: 'careBabyCard'
    },
    {
      id: 'ostomate',
      ico: '🏥',
      labelKey: 'careOstomate',
      cat: 'ostomateToilet',
      ja: 'すみません、オストメイト対応トイレはありますか？急いでいます。',
      ro: 'Sumimasen, osutomeito taiō toire wa arimasu ka? Isoide imasu.',
      meaningKey: 'careOstomateCard'
    }
  ];

  var URGENT_CARD = {
    ja: 'すみません、急いでいます。一番近いトイレを教えてください。',
    ro: 'Sumimasen, isoide imasu. Ichiban chikai toire o oshiete kudasai.',
    meaningKey: 'urgentCardMeaning'
  };

  var opts = null;
  var el = {};
  var candidates = [];
  var activeIdx = 0;
  var origin = null;
  var startOrigin = null;
  var watchId = null;
  var compassOn = false;
  var compassAbsolute = false;
  var heading = null;
  var wasAligned = false;
  var reqId = 0;

  function pv() {
    return (typeof window !== 'undefined' && window.WCProviders) || (root && root.WCProviders);
  }
  function loc() {
    return (typeof window !== 'undefined' && window.WCLocate) || (root && root.WCLocate);
  }
  function mt(key, vars) {
    var s = (opts && opts.trSection('map', key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', String(vars[k])); });
    return s;
  }
  function nt(key, vars) {
    var s = (opts && opts.trSection('nearby', key)) || key;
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
  function compassDir(deg) {
    var keys = ['dirN', 'dirNE', 'dirE', 'dirSE', 'dirS', 'dirSW', 'dirW', 'dirNW'];
    return mt(keys[Math.round(((deg || 0) + 360) % 360 / 45) % 8]);
  }

  function computeLiveMetrics(curOrg, initOrg, dest) {
    var straightM = pv() ? pv().haversine(curOrg.lat, curOrg.lon, dest.lat, dest.lon) : (dest.dist || 0);
    var movedM = (initOrg && pv()) ? pv().haversine(curOrg.lat, curOrg.lon, initOrg.lat, initOrg.lon) : 0;
    // Once the user walks > 20 m from the initial spot, prefer live GPS distance so meters count down accurately.
    var useWalk = movedM <= 20 && dest.walkDist != null && isFinite(dest.walkDist);
    var distM = useWalk ? dest.walkDist : straightM;
    var durS = useWalk && dest.walkDur != null && isFinite(dest.walkDur) ? dest.walkDur : (distM / 75) * 60;
    var brg = pv() ? pv().bearingDeg(curOrg.lat, curOrg.lon, dest.lat, dest.lon) : 0;
    return { distM: distM, durS: durS, isWalk: useWalk, bearing: brg };
  }

  function stopSensors() {
    if (watchId !== null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(watchId); } catch (e) {}
      watchId = null;
    }
    if (window.WCLocate && WCLocate.stopCompass) WCLocate.stopCompass();
    compassOn = false;
    compassAbsolute = false;
    heading = null;
    wasAligned = false;
  }

  function closeEmergency() {
    stopSensors();
    if (!el.sheet) return;
    if (typeof el.sheet.close === 'function') { if (el.sheet.open) el.sheet.close(); }
    else el.sheet.removeAttribute('open');
  }

  function updateLiveGuidance() {
    if (!origin || !candidates[activeIdx]) return;
    var dest = candidates[activeIdx];
    var m = computeLiveMetrics(origin, startOrigin, dest);
    var liveHeading = compassOn && compassAbsolute && heading != null;
    var deg = liveHeading ? ((m.bearing - heading + 360) % 360) : m.bearing;
    var turn = liveHeading && loc() && loc().relativeTurn ? loc().relativeTurn(m.bearing, heading) : null;
    var aligned = !!(turn && turn.state === 'ahead');

    if (el.arrow) {
      el.arrow.style.transform = 'rotate(' + deg.toFixed(0) + 'deg)';
    }
    if (el.rose) {
      el.rose.style.transform = liveHeading ? ('rotate(' + ((-heading).toFixed(0)) + 'deg)') : 'rotate(0deg)';
    }
    if (el.dial) {
      el.dial.classList.toggle('is-aligned', aligned);
      el.dial.classList.toggle('is-live', liveHeading);
    }
    if (el.topMarker) {
      el.topMarker.classList.toggle('is-aligned', aligned);
      el.topMarker.textContent = liveHeading ? ('▲ ' + nt('compassPhoneFront')) : ('▲ ' + mt('dirN') + ' (N)');
    }
    if (aligned && !wasAligned && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(35); } catch (e) {}
    }
    wasAligned = aligned;

    if (el.cue) {
      el.cue.className = 'emg-cue';
      if (liveHeading && turn) {
        if (turn.state === 'ahead') {
          el.cue.classList.add('is-ahead');
          el.cue.textContent = '✅ ' + nt('compassAligned');
        } else if (turn.state === 'right') {
          el.cue.classList.add('is-turn');
          el.cue.textContent = '↪ ' + nt('compassTurnRight', { deg: turn.absDeg });
        } else if (turn.state === 'left') {
          el.cue.classList.add('is-turn');
          el.cue.textContent = '↩ ' + nt('compassTurnLeft', { deg: turn.absDeg });
        } else {
          el.cue.classList.add('is-back');
          el.cue.textContent = '🔄 ' + nt('compassTurnBack');
        }
      } else if (compassOn && !compassAbsolute && heading != null) {
        el.cue.classList.add('is-hint');
        el.cue.textContent = '⚠️ ' + nt('compassNoMag');
      } else {
        el.cue.classList.add('is-hint');
        el.cue.textContent = '🧭 ' + nt('compassMapNorthHint');
      }
    }

    if (el.distEl) {
      el.distEl.textContent = (m.isWalk ? '🚶 ' : '') + fmtDist(m.distM) + ' · ~' + fmtDur(m.durS);
    }
    if (el.compassBtn) {
      el.compassBtn.classList.toggle('btn-solid', compassOn);
      el.compassBtn.classList.toggle('btn-line', !compassOn);
      el.compassBtn.textContent = '🧭 ' + nt(compassOn ? 'compassOn' : 'compassBtn');
    }
    if (el.dirLabel) {
      var brgRounded = Math.round(m.bearing);
      el.dirLabel.textContent = compassDir(m.bearing) + ' (' + brgRounded + '°)' + (liveHeading ? (' · ' + nt('compassOn')) : '');
    }
  }

  function renderEmergencyCard() {
    if (!el.body) return;
    el.body.textContent = '';
    if (!candidates.length || !origin) {
      var emp = document.createElement('p'); emp.className = 'emg-status'; emp.textContent = mt('noPlacesFound');
      el.body.appendChild(emp);
      return;
    }
    var it = candidates[activeIdx];

    var dialWrap = document.createElement('div'); dialWrap.className = 'emg-dial-wrap';
    var topMarker = document.createElement('div'); topMarker.className = 'emg-top-marker';
    el.topMarker = topMarker;
    dialWrap.appendChild(topMarker);

    var dial = document.createElement('div'); dial.className = 'emg-dial';
    el.dial = dial;
    var notch = document.createElement('div'); notch.className = 'emg-notch'; notch.setAttribute('aria-hidden', 'true');
    dial.appendChild(notch);

    var rose = document.createElement('div'); rose.className = 'emg-rose'; rose.setAttribute('aria-hidden', 'true');
    [['n', 'N'], ['e', 'E'], ['s', 'S'], ['w', 'W']].forEach(function (pair) {
      var sp = document.createElement('span'); sp.className = 'emg-cardinal emg-c-' + pair[0]; sp.textContent = pair[1];
      rose.appendChild(sp);
    });
    el.rose = rose;
    dial.appendChild(rose);

    var arrow = document.createElement('div'); arrow.className = 'emg-arrow'; arrow.textContent = '⬆';
    el.arrow = arrow;
    dial.appendChild(arrow);
    dialWrap.appendChild(dial);
    el.body.appendChild(dialWrap);

    var cue = document.createElement('div'); cue.className = 'emg-cue'; cue.setAttribute('role', 'status'); cue.setAttribute('aria-live', 'polite');
    el.cue = cue;
    el.body.appendChild(cue);

    var distEl = document.createElement('div'); distEl.className = 'emg-dist';
    el.distEl = distEl;
    el.body.appendChild(distEl);

    var dirEl = document.createElement('div'); dirEl.className = 'emg-dir';
    el.dirLabel = dirEl;
    el.body.appendChild(dirEl);
    updateLiveGuidance();

    var nm = document.createElement('h3'); nm.className = 'emg-name'; nm.textContent = it.name;
    el.body.appendChild(nm);

    var meta = document.createElement('div'); meta.className = 'emg-badges';
    if (window.WCNearby) {
      var am = WCNearby.accessBadgeMeta(it.accessClass || 'unknown');
      var ap = document.createElement('span'); ap.className = 'acc-pill ' + am.cls; ap.textContent = am.ico + ' ' + am.text;
      meta.appendChild(ap);
    }
    if (it.level) { var lv = document.createElement('span'); lv.className = 'res-badge'; lv.textContent = '🏢 ' + it.level; meta.appendChild(lv); }
    if (it.gateStatus === 'inside') { var gi = document.createElement('span'); gi.className = 'res-badge'; gi.textContent = '🎫 ' + nt('gateInsideShort'); meta.appendChild(gi); }
    else if (it.gateStatus === 'outside') { var go = document.createElement('span'); go.className = 'res-badge'; go.textContent = '🚶 ' + nt('gateOutsideShort'); meta.appendChild(go); }
    if (it.is24h) { var b24 = document.createElement('span'); b24.className = 'res-badge'; b24.textContent = mt('badge24h'); meta.appendChild(b24); }
    else if (it.hoursConfidence === 'high' && it.hoursState === 'open') { var bo = document.createElement('span'); bo.className = 'res-badge'; bo.textContent = '🟢 ' + nt('hoursStatusOpen'); meta.appendChild(bo); }
    else if (it.hoursConfidence === 'high' && it.hoursState === 'closed') { var bc = document.createElement('span'); bc.className = 'res-badge'; bc.textContent = '🔴 ' + nt('hoursStatusClosed'); meta.appendChild(bc); }
    el.body.appendChild(meta);
    if (it.sub) { var sp = document.createElement('p'); sp.className = 'emg-sub'; sp.textContent = it.sub; el.body.appendChild(sp); }

    var acts = document.createElement('div'); acts.className = 'emg-actions';
    if (window.WCLocate && WCLocate.startCompass && typeof window.DeviceOrientationEvent !== 'undefined') {
      var cmp = document.createElement('button'); cmp.type = 'button'; cmp.className = 'btn ' + (compassOn ? 'btn-solid' : 'btn-line');
      cmp.textContent = '🧭 ' + nt(compassOn ? 'compassOn' : 'compassBtn');
      el.compassBtn = cmp;
      cmp.addEventListener('click', function () {
        if (compassOn) {
          WCLocate.stopCompass();
          compassOn = false; compassAbsolute = false; heading = null; wasAligned = false;
          renderEmergencyCard();
          return;
        }
        WCLocate.startCompass(function (h, info) {
          heading = h;
          compassAbsolute = !!(info && info.absolute);
          updateLiveGuidance();
        }).then(function () {
          compassOn = true;
          renderEmergencyCard();
        }).catch(function () { if (opts && opts.toast) opts.toast(nt('compassNoSensor')); });
      });
      acts.appendChild(cmp);
    } else {
      el.compassBtn = null;
    }

    var speakBtn = document.createElement('button'); speakBtn.type = 'button'; speakBtn.className = 'btn btn-line';
    speakBtn.textContent = '🔊 ' + nt('urgentAskBtn');
    speakBtn.addEventListener('click', function () {
      if (window.WCSpeech && WCSpeech.say) WCSpeech.say(URGENT_CARD.ja);
    });
    acts.appendChild(speakBtn);

    var showCardBtn = document.createElement('button'); showCardBtn.type = 'button'; showCardBtn.className = 'btn btn-line';
    showCardBtn.textContent = '📺 ' + nt('showHelpCardBtn');
    showCardBtn.addEventListener('click', function () {
      closeEmergency();
      if (window.WCSpeech && WCSpeech.showCard) {
        WCSpeech.showCard(URGENT_CARD.ja, URGENT_CARD.ro, nt(URGENT_CARD.meaningKey));
      }
    });
    acts.appendChild(showCardBtn);

    if (candidates.length > 1) {
      var nxt = document.createElement('button'); nxt.type = 'button'; nxt.className = 'btn btn-line';
      nxt.textContent = '⏭ ' + nt('urgentNextBtn') + ' (' + (activeIdx + 1) + '/' + Math.min(candidates.length, 6) + ')';
      nxt.addEventListener('click', function () {
        activeIdx = (activeIdx + 1) % Math.min(candidates.length, 6);
        wasAligned = false;
        renderEmergencyCard();
      });
      acts.appendChild(nxt);
    }

    var mapBtn = document.createElement('button'); mapBtn.type = 'button'; mapBtn.className = 'btn btn-line';
    mapBtn.textContent = '🗺️ ' + nt('openMapBtn');
    mapBtn.addEventListener('click', function () {
      var dest = it, org = origin;
      closeEmergency();
      if (window.WCMaps && WCMaps.openRouteTo) WCMaps.openRouteTo(org, dest, 'walk');
    });
    acts.appendChild(mapBtn);

    var gm = document.createElement('a'); gm.className = 'btn btn-solid'; gm.target = '_blank'; gm.rel = 'noopener';
    gm.href = window.WCNearby ? WCNearby.buildGmapsDirectionsUrl(origin, it, 'walking')
      : ('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(it.lat + ',' + it.lon) + '&travelmode=walking');
    gm.textContent = nt('gmapsDirBtn');
    acts.appendChild(gm);
    el.body.appendChild(acts);
  }

  function openEmergencyMode() {
    if (!el.sheet || !el.body) {
      if (window.WCMaps) WCMaps.openCategory('wcNearby');
      return;
    }
    var rid = ++reqId;
    stopSensors();
    candidates = []; activeIdx = 0;
    if (el.title) el.title.textContent = '🚨 ' + nt('urgentTitle');
    el.body.textContent = '';
    var ld = document.createElement('p'); ld.className = 'emg-status'; ld.textContent = nt('loading');
    el.body.appendChild(ld);
    if (typeof el.sheet.showModal === 'function') { if (!el.sheet.open) el.sheet.showModal(); }
    else el.sheet.setAttribute('open', '');

    // Auto-start magnetic compass on devices that don't require iOS permission gesture (only uses absolute true-north events)
    if (window.WCLocate && WCLocate.startCompass && typeof window.DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function') {
      WCLocate.startCompass(function (h, info) {
        if (rid !== reqId) return;
        if (info && info.absolute) {
          heading = h;
          compassAbsolute = true;
          compassOn = true;
          updateLiveGuidance();
        }
      }).catch(function () {});
    }

    var active = window.WCMaps ? WCMaps.getActiveOrigin() : null;
    var orgP = active ? Promise.resolve(active) : (window.WCMaps ? WCMaps.requestGps(false) : Promise.reject(new Error('nogeo')));
    orgP.then(function (org) {
      if (rid !== reqId) return;
      origin = org;
      startOrigin = { lat: org.lat, lon: org.lon };
      if (!org.isCustom && navigator.geolocation) {
        watchId = navigator.geolocation.watchPosition(function (p) {
          origin = { lat: p.coords.latitude, lon: p.coords.longitude, label: mt('originGps'), isCustom: false };
          updateLiveGuidance();
        }, function () {}, { enableHighAccuracy: true, maximumAge: 4000, timeout: 12000 });
      }
      if (!window.WCMaps) return;
      return WCMaps.searchNearbyWithWalk('wcNearby', org, function (partial) {
        if (rid !== reqId) return;
        var ranked = pv() && pv().rankUrgentCandidates ? pv().rankUrgentCandidates(partial.items || []) : (partial.items || []);
        candidates = ranked;
        if (activeIdx >= candidates.length) activeIdx = 0;
        renderEmergencyCard();
      });
    }).catch(function () {
      if (rid !== reqId) return;
      closeEmergency();
      if (window.WCMaps) WCMaps.openCategory('wcNearby');
    });
  }

  function renderCareStrip() {
    if (!el.careStrip || !opts) return;
    el.careStrip.textContent = '';
    CARE_CARDS.forEach(function (c) {
      var wrap = document.createElement('div');
      wrap.className = 'care-pill';

      var findBtn = document.createElement('button');
      findBtn.type = 'button';
      findBtn.className = 'care-find-btn';
      findBtn.textContent = c.ico + ' ' + nt(c.labelKey);
      findBtn.addEventListener('click', function () {
        if (window.WCMaps) WCMaps.openCategory(c.cat);
      });

      var cardBtn = document.createElement('button');
      cardBtn.type = 'button';
      cardBtn.className = 'care-card-btn';
      cardBtn.textContent = '📺';
      cardBtn.title = nt('showHelpCardBtn');
      cardBtn.setAttribute('aria-label', nt('showHelpCardBtn') + ': ' + nt(c.labelKey));
      cardBtn.addEventListener('click', function () {
        if (window.WCSpeech && WCSpeech.showCard) {
          WCSpeech.showCard(c.ja, c.ro, nt(c.meaningKey));
        }
      });

      wrap.appendChild(findBtn);
      wrap.appendChild(cardBtn);
      el.careStrip.appendChild(wrap);
    });
  }

  function applyI18n() {
    if (!opts) return;
    if (el.urgentBtn) el.urgentBtn.textContent = '🚨 ' + nt('urgentBtn');
    if (el.closeBtn) el.closeBtn.textContent = mt('mapClose');
    renderCareStrip();
    if (el.sheet && el.sheet.open) renderEmergencyCard();
  }

  var api = {
    init: function (config) {
      opts = config;
      el.urgentBtn = document.getElementById('urgent-compass-btn');
      el.careStrip = document.getElementById('care-strip');
      el.sheet = document.getElementById('emergency-sheet');
      el.title = document.getElementById('emg-title');
      el.closeBtn = document.getElementById('emg-close');
      el.body = document.getElementById('emg-body');
      if (el.urgentBtn) el.urgentBtn.addEventListener('click', openEmergencyMode);
      if (el.closeBtn) el.closeBtn.addEventListener('click', closeEmergency);
      if (el.sheet) {
        el.sheet.addEventListener('close', stopSensors);
        el.sheet.addEventListener('click', function (e) { if (e.target === el.sheet) closeEmergency(); });
      }
      applyI18n();
    },
    openEmergencyMode: openEmergencyMode,
    closeEmergency: closeEmergency,
    onLanguageChange: applyI18n,
    computeLiveMetrics: computeLiveMetrics,
    CARE_CARDS: CARE_CARDS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCEmergency = api;
})(typeof window !== 'undefined' ? window : globalThis);

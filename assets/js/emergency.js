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

  var SITUATION_FILTERS = [
    { id: 'rain', ico: '🌧️', cat: 'wcNearby', filter: 'indoor' },
    { id: 'night', ico: '🌙', cat: 'wcNearby', filter: 'nightSafe' },
    { id: 'baby', ico: '👶', cat: 'wcNearby', filter: 'baby' },
    { id: 'wheelchair', ico: '♿', cat: 'wheelchairToilet', filter: 'wheelchair' }
  ];

  var SITUATION_LABELS = {
    vi: {
      rain: 'Đang mưa',
      rainHint: 'Ưu tiên trong ga / TTTM',
      night: 'Đêm khuya',
      nightHint: '24h + Konbini',
      baby: 'Có em bé',
      babyHint: 'Thay tã + phòng cho bú',
      wheelchair: 'Xe lăn',
      wheelchairHint: 'WC người khuyết tật'
    },
    ja: {
      rain: '雨の日',
      rainHint: '駅・商業施設を優先',
      night: '深夜',
      nightHint: '24時間 + コンビニ',
      baby: '赤ちゃん連れ',
      babyHint: 'おむつ交換台・授乳室',
      wheelchair: '車いす',
      wheelchairHint: '多目的トイレ'
    },
    en: {
      rain: 'Rainy',
      rainHint: 'Prefer station / mall',
      night: 'Late night',
      nightHint: '24h + Konbini',
      baby: 'With baby',
      babyHint: 'Diaper + nursing room',
      wheelchair: 'Wheelchair',
      wheelchairHint: 'Accessible WC'
    },
    zh: {
      rain: '下雨天',
      rainHint: '优先车站/商场内',
      night: '深夜',
      nightHint: '24小时 + 便利店',
      baby: '带宝宝',
      babyHint: '换尿布 + 哺乳室',
      wheelchair: '轮椅',
      wheelchairHint: '无障碍厕所'
    },
    ko: {
      rain: '비 올 때',
      rainHint: '역·쇼핑몰 내부 우선',
      night: '심야',
      nightHint: '24시간 + 편의점',
      baby: '아기 동반',
      babyHint: '기저귀 교환대·수유실',
      wheelchair: '휠체어',
      wheelchairHint: '장애인 화장실'
    },
    fil: {
      rain: 'Umuulan',
      rainHint: 'Unahin istasyon / mall',
      night: 'Hatinggabi',
      nightHint: '24h + Konbini',
      baby: 'May sanggol',
      babyHint: 'Palitan ng diaper + nursing',
      wheelchair: 'Wheelchair',
      wheelchairHint: 'Accessible WC'
    },
    ne: {
      rain: 'पानी परेको',
      rainHint: 'स्टेशन / मल प्राथमिकता',
      night: 'राति अबेर',
      nightHint: '२४ घण्टा + कन्बिनी',
      baby: 'बच्चासँगै',
      babyHint: 'डायपर + स्तनपान कक्ष',
      wheelchair: 'ह्वीलचेयर',
      wheelchairHint: 'अपाङ्गमैत्री शौचालय'
    },
    id: {
      rain: 'Hujan',
      rainHint: 'Prioritas stasiun / mal',
      night: 'Tengah malam',
      nightHint: '24 jam + Konbini',
      baby: 'Bawa bayi',
      babyHint: 'Ganti popok + ruang laktasi',
      wheelchair: 'Kursi roda',
      wheelchairHint: 'WC disabilitas'
    },
    my: {
      rain: 'မိုးရွာနေ',
      rainHint: 'ဘူတာ / မောလ်အတွင်း ဦးစားပေး',
      night: 'ညနက်',
      nightHint: '၂၄ နာရီ + Konbini',
      baby: 'ကလေးပါ',
      babyHint: 'ဒိုင်ပါလဲ + နို့တိုက်ခန်း',
      wheelchair: 'ဘီးတပ်ကုလားထိုင်',
      wheelchairHint: 'မသန်စွမ်း WC'
    },
    'pt-BR': {
      rain: 'Chovendo',
      rainHint: 'Priorizar estação / shopping',
      night: 'Madrugada',
      nightHint: '24h + Konbini',
      baby: 'Com bebê',
      babyHint: 'Fraldário + amamentação',
      wheelchair: 'Cadeirante',
      wheelchairHint: 'WC acessível'
    }
  };

  function getSituationText(key) {
    var lang = 'vi';
    try {
      var dl = typeof document !== 'undefined' && document.documentElement && document.documentElement.getAttribute('lang');
      if (dl && SITUATION_LABELS[dl]) lang = dl;
      else if (dl) {
        var db = String(dl).split('-')[0];
        if (SITUATION_LABELS[db]) lang = db;
      }
    } catch (e) {}
    return (SITUATION_LABELS[lang] && SITUATION_LABELS[lang][key]) || SITUATION_LABELS.en[key] || key;
  }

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
    if (guidanceRaf != null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(guidanceRaf);
      guidanceRaf = null;
    }
    renderedArrowDeg = null;
    renderedRoseDeg = null;
    heading = null;
    wasAligned = false;
  }

  var loadTimer = null;

  function stopLoadProgress() {
    if (loadTimer) { clearInterval(loadTimer); loadTimer = null; }
  }

  function closeEmergency() {
    stopLoadProgress();
    stopSensors();
    if (!el.sheet) return;
    if (typeof el.sheet.close === 'function') { if (el.sheet.open) el.sheet.close(); }
    else el.sheet.removeAttribute('open');
  }

  var renderedArrowDeg = null;
  var renderedRoseDeg = null;
  var guidanceRaf = null;

  function scheduleLiveGuidance() {
    if (typeof requestAnimationFrame !== 'function') { updateLiveGuidance(); return; }
    if (guidanceRaf != null) return;
    guidanceRaf = requestAnimationFrame(function () {
      guidanceRaf = null;
      updateLiveGuidance();
    });
  }

  var alignAudioCtx = null;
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
      return alignAudioCtx;
    } catch (e) {
      return null;
    }
  }

  function playAlignedBeep() {
    var ctx = unlockAlignAudio();
    if (!ctx) return false;
    try {
      var t0 = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.exponentialRampToValueAtTime(0.18, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.14);
      return true;
    } catch (e) {
      return false;
    }
  }

  function updateLiveGuidance() {
    if (!origin || !candidates[activeIdx]) return;
    var dest = candidates[activeIdx];
    var m = computeLiveMetrics(origin, startOrigin, dest);
    var liveHeading = compassOn && compassAbsolute && heading != null;
    var targetArrowDeg = liveHeading ? ((m.bearing - heading + 360) % 360) : m.bearing;
    var targetRoseDeg = liveHeading ? (-heading) : 0;
    var unwrap = loc() && loc().unwrapAngle;
    renderedArrowDeg = unwrap ? unwrap(renderedArrowDeg, targetArrowDeg) : targetArrowDeg;
    renderedRoseDeg = unwrap ? unwrap(renderedRoseDeg, targetRoseDeg) : targetRoseDeg;
    var turn = liveHeading && loc() && loc().relativeTurn ? loc().relativeTurn(m.bearing, heading) : null;
    var aligned = !!(turn && turn.state === 'ahead');

    if (el.arrow) {
      el.arrow.style.transform = 'rotate(' + renderedArrowDeg.toFixed(1) + 'deg)';
    }
    if (el.rose) {
      el.rose.style.transform = 'rotate(' + renderedRoseDeg.toFixed(1) + 'deg)';
    }
    if (el.dial) {
      el.dial.classList.toggle('is-aligned', aligned);
      el.dial.classList.toggle('is-live', liveHeading);
    }
    if (el.topMarker) {
      el.topMarker.classList.toggle('is-aligned', aligned);
      el.topMarker.textContent = liveHeading ? ('▲ ' + nt('compassPhoneFront')) : ('▲ ' + mt('dirN') + ' (N)');
    }
    if (aligned && !wasAligned) {
      var nowMs = Date.now();
      if (nowMs - lastAlignCueAt > 1200) {
        lastAlignCueAt = nowMs;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate([70, 40, 70]); } catch (e) {}
        }
        playAlignedBeep();
      }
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
        unlockAlignAudio();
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

  function loadText(key) {
    var lang = 'vi';
    try {
      var dl = typeof document !== 'undefined' && document.documentElement && document.documentElement.getAttribute('lang');
      if (dl) lang = String(dl).split('-')[0];
    } catch (e) {}
    var pack = {
      vi: {
        gps: 'Đang xác định vị trí GPS…',
        search: 'Đang tìm WC gần nhất…'
      },
      ja: {
        gps: '現在地（GPS）を取得中…',
        search: '一番近いトイレを検索中…'
      },
      en: {
        gps: 'Getting your GPS location…',
        search: 'Finding the nearest WC…'
      }
    };
    return ((pack[lang] || pack.en)[key]) || pack.en[key] || key;
  }

  function createProgressView() {
    var wrap = document.createElement('div');
    wrap.className = 'emg-progress-wrap';

    var label = document.createElement('p');
    label.className = 'emg-status emg-progress-label';
    label.textContent = '📍 ' + loadText('gps');
    wrap.appendChild(label);

    var track = document.createElement('div');
    track.className = 'emg-progress-track';
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', '18');

    var fill = document.createElement('div');
    fill.className = 'emg-progress-fill';
    fill.style.width = '18%';
    track.appendChild(fill);
    wrap.appendChild(track);

    var pct = document.createElement('div');
    pct.className = 'emg-progress-pct';
    pct.textContent = '18%';
    wrap.appendChild(pct);

    return {
      wrap: wrap,
      set: function (val, text) {
        var v = Math.max(5, Math.min(100, Math.round(val)));
        fill.style.width = v + '%';
        track.setAttribute('aria-valuenow', String(v));
        pct.textContent = v + '%';
        if (text) label.textContent = text;
      }
    };
  }

  function openEmergencyMode() {
    if (!el.sheet || !el.body) {
      if (window.WCMaps) WCMaps.openCategory('wcNearby');
      return;
    }
    var rid = ++reqId;
    stopLoadProgress();
    stopSensors();
    candidates = []; activeIdx = 0;
    if (el.title) el.title.textContent = '🚨 ' + nt('urgentTitle');
    el.body.textContent = '';

    var prog = createProgressView();
    el.body.appendChild(prog.wrap);
    var curPct = 18;
    var stage = 'gps';
    loadTimer = setInterval(function () {
      if (rid !== reqId) { stopLoadProgress(); return; }
      var cap = stage === 'gps' ? 45 : 92;
      if (curPct < cap) {
        curPct += stage === 'gps' ? 3 : 2.5;
        if (curPct > cap) curPct = cap;
        prog.set(curPct);
      }
    }, 280);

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
          scheduleLiveGuidance();
        }
      }).catch(function () {});
    }

    var active = window.WCMaps ? WCMaps.getActiveOrigin() : null;
    var orgP = active ? Promise.resolve(active) : (window.WCMaps ? WCMaps.requestGps(false) : Promise.reject(new Error('nogeo')));
    orgP.then(function (org) {
      if (rid !== reqId) return;
      origin = org;
      startOrigin = { lat: org.lat, lon: org.lon };
      stage = 'search';
      curPct = Math.max(curPct, 52);
      prog.set(curPct, '🚽 ' + loadText('search'));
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
        stopLoadProgress();
        renderEmergencyCard();
      });
    }).catch(function () {
      if (rid !== reqId) return;
      stopLoadProgress();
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

  function renderSituationStrip() {
    if (!el.situationStrip) return;
    el.situationStrip.textContent = '';
    SITUATION_FILTERS.forEach(function (sf) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'situation-btn';
      btn.setAttribute('data-situation', sf.id);
      var lbl = getSituationText(sf.id);
      var hint = getSituationText(sf.id + 'Hint');
      var top = document.createElement('span');
      top.className = 'sit-label';
      top.textContent = sf.ico + ' ' + lbl;
      var sub = document.createElement('span');
      sub.className = 'sit-hint';
      sub.textContent = hint;
      btn.appendChild(top);
      btn.appendChild(sub);
      btn.title = lbl + ' — ' + hint;
      btn.addEventListener('click', function () {
        if (window.WCMaps && typeof window.WCMaps.openCategory === 'function') {
          window.WCMaps.openCategory(sf.cat, null, sf.filter);
        }
      });
      el.situationStrip.appendChild(btn);
    });
  }

  function applyI18n() {
    if (!opts) return;
    if (el.urgentBtn) el.urgentBtn.textContent = '🚨 ' + nt('urgentBtn');
    if (el.closeBtn) el.closeBtn.textContent = mt('mapClose');
    renderCareStrip();
    renderSituationStrip();
    if (el.sheet && el.sheet.open) renderEmergencyCard();
  }

  var EMG119_LABELS = {
    vi: {
      title: 'Khẩn cấp tại Nhật — Đọc địa chỉ cho tổng đài',
      loading: 'Đang lấy địa chỉ tiếng Nhật hiện tại…',
      noAddr: 'Chưa xác định địa chỉ — hãy đọc tọa độ bên dưới:',
      call119: 'Gọi 119 (Cứu thương)',
      call110: 'Gọi 110 (Cảnh sát)',
      copy: 'Sao chép',
      copied: 'Đã sao chép địa chỉ!',
      showBig: 'Phóng to',
      say: 'Đọc mẫu câu',
      phrasePrefix: 'ここは '
    },
    ja: {
      title: '緊急通報（119・110）用・現在地住所',
      loading: '現在地の住所を取得中…',
      noAddr: '住所を取得できません。下の座標をお伝えください：',
      call119: '119番（救急・消防）',
      call110: '110番（警察）',
      copy: 'コピー',
      copied: '住所をコピーしました',
      showBig: '大きく表示',
      say: '読み上げ',
      phrasePrefix: 'ここは '
    },
    en: {
      title: 'Emergency Call — Read this address to operator',
      loading: 'Getting Japanese address…',
      noAddr: 'Address unavailable — read coordinates below:',
      call119: 'Call 119 (Ambulance)',
      call110: 'Call 110 (Police)',
      copy: 'Copy',
      copied: 'Address copied!',
      showBig: 'Full screen',
      say: 'Speak',
      phrasePrefix: 'ここは '
    },
    zh: {
      title: '紧急求助 — 向接线员念出此日文地址',
      loading: '正在获取当前日文地址…',
      noAddr: '无法获取地址，请报出下方坐标：',
      call119: '拨打 119（急救）',
      call110: '拨打 110（报警）',
      copy: '复制',
      copied: '已复制地址！',
      showBig: '放大显示',
      say: '朗读',
      phrasePrefix: 'ここは '
    },
    ko: {
      title: '긴급 신고 — 상담원에게 아래 일본어 주소를 읽으세요',
      loading: '현재 일본어 주소 확인 중…',
      noAddr: '주소를 가져올 수 없습니다. 아래 좌표를 알려주세요:',
      call119: '119 전화 (구급)',
      call110: '110 전화 (경찰)',
      copy: '복사',
      copied: '주소가 복사되었습니다!',
      showBig: '크게 보기',
      say: '음성 재생',
      phrasePrefix: 'ここは '
    },
    fil: {
      title: 'Emergency — Basahin ang address na ito sa operator',
      loading: 'Kinukuha ang Japanese address…',
      noAddr: 'Walang address — basahin ang coordinates sa ibaba:',
      call119: 'Tawagan 119 (Ambulansya)',
      call110: 'Tawagan 110 (Pulis)',
      copy: 'Kopyahin',
      copied: 'Nakopya ang address!',
      showBig: 'Palakihin',
      say: 'Basahin',
      phrasePrefix: 'ここは '
    },
    ne: {
      title: 'आपत्कालीन — यो जापानी ठेगाना अपरेटरलाई पढ्नुहोस्',
      loading: 'हालको जापानी ठेगाना लिँदै…',
      noAddr: 'ठेगाना उपलब्ध छैन — तलको निर्देशाङ्क भन्नुहोस्:',
      call119: '119 कल (एम्बुलेन्स)',
      call110: '110 कल (प्रहरी)',
      copy: 'कपी',
      copied: 'ठेगाना कपी भयो!',
      showBig: 'ठूलो पार्नुहोस्',
      say: 'सुनाउनुहोस्',
      phrasePrefix: 'ここは '
    },
    id: {
      title: 'Darurat — Bacakan alamat Jepang ini ke operator',
      loading: 'Mengambil alamat Jepang saat ini…',
      noAddr: 'Alamat tidak tersedia — bacakan koordinat di bawah:',
      call119: 'Panggil 119 (Ambulans)',
      call110: 'Panggil 110 (Polisi)',
      copy: 'Salin',
      copied: 'Alamat disalin!',
      showBig: 'Perbesar',
      say: 'Bacakan',
      phrasePrefix: 'ここは '
    },
    my: {
      title: 'အရေးပေါ် — ဤဂျပန်လိပ်စာကို ဖုန်းဖြေသူအား ဖတ်ပြပါ',
      loading: 'လက်ရှိဂျပန်လိပ်စာ ရယူနေသည်…',
      noAddr: 'လိပ်စာမရပါ — အောက်ပါ coordinates ကိုပြောပြပါ:',
      call119: '119 ခေါ်မည် (လူနာတင်ယာဉ်)',
      call110: '110 ခေါ်မည် (ရဲ)',
      copy: 'ကူးယူမည်',
      copied: 'လိပ်စာကူးယူပြီးပါပြီ!',
      showBig: 'အကြီးချဲ့မည်',
      say: 'အသံထွက်',
      phrasePrefix: 'ここは '
    },
    'pt-BR': {
      title: 'Emergência — Leia este endereço em japonês ao atendente',
      loading: 'Obtendo endereço em japonês…',
      noAddr: 'Endereço indisponível — leia as coordenadas abaixo:',
      call119: 'Ligar 119 (Ambulância)',
      call110: 'Ligar 110 (Polícia)',
      copy: 'Copiar',
      copied: 'Endereço copiado!',
      showBig: 'Tela cheia',
      say: 'Falar',
      phrasePrefix: 'ここは '
    }
  };

  function emg119Text(key) {
    var lang = 'vi';
    try {
      var dl = typeof document !== 'undefined' && document.documentElement && document.documentElement.getAttribute('lang');
      if (dl && EMG119_LABELS[dl]) lang = dl;
      else if (dl) {
        var db = String(dl).split('-')[0];
        if (EMG119_LABELS[db]) lang = db;
      }
    } catch (e) {}
    return (EMG119_LABELS[lang] && EMG119_LABELS[lang][key]) || EMG119_LABELS.en[key] || key;
  }

  function buildEmergency119Card(org) {
    var card = document.createElement('div');
    card.className = 'emg119-card';
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', emg119Text('title'));

    var head = document.createElement('div');
    head.className = 'emg119-head';
    head.textContent = '🆘 ' + emg119Text('title');
    card.appendChild(head);

    var addrEl = document.createElement('p');
    addrEl.className = 'emg119-addr';
    addrEl.setAttribute('lang', 'ja');
    addrEl.textContent = emg119Text('loading');
    card.appendChild(addrEl);

    var coordEl = document.createElement('p');
    coordEl.className = 'emg119-coords';
    var hasOrigin = org && isFinite(Number(org.lat)) && isFinite(Number(org.lon));
    var coordsStr = hasOrigin ? (Number(org.lat).toFixed(5) + ', ' + Number(org.lon).toFixed(5)) : '';
    if (coordsStr) coordEl.textContent = 'GPS: ' + coordsStr;
    card.appendChild(coordEl);

    var currentJa = '';

    var callRow = document.createElement('div');
    callRow.className = 'emg119-calls';
    var a119 = document.createElement('a');
    a119.className = 'emg119-call-btn is-119';
    a119.href = 'tel:119';
    a119.textContent = '📞 ' + emg119Text('call119');
    var a110 = document.createElement('a');
    a110.className = 'emg119-call-btn is-110';
    a110.href = 'tel:110';
    a110.textContent = '📞 ' + emg119Text('call110');
    callRow.appendChild(a119);
    callRow.appendChild(a110);
    card.appendChild(callRow);

    var toolRow = document.createElement('div');
    toolRow.className = 'emg119-tools';

    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-line emg119-mini';
    copyBtn.textContent = '📋 ' + emg119Text('copy');
    copyBtn.addEventListener('click', function () {
      var payload = [currentJa, coordsStr ? ('(' + coordsStr + ')') : ''].filter(Boolean).join(' ');
      if (!payload) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(payload).then(
          function () { if (opts && opts.toast) opts.toast(emg119Text('copied'), 'ok'); },
          function () { if (opts && opts.toast) opts.toast(payload); }
        );
      } else if (opts && opts.toast) {
        opts.toast(payload);
      }
    });

    var bigBtn = document.createElement('button');
    bigBtn.type = 'button';
    bigBtn.className = 'btn btn-line emg119-mini';
    bigBtn.textContent = '📺 ' + emg119Text('showBig');
    bigBtn.addEventListener('click', function () {
      var txt = currentJa || coordsStr;
      if (txt && window.WCSpeech && WCSpeech.showCard) {
        WCSpeech.showCard('助けてください。現在地は：\n' + txt, '', coordsStr ? ('GPS: ' + coordsStr) : emg119Text('title'));
      }
    });

    var sayBtn = document.createElement('button');
    sayBtn.type = 'button';
    sayBtn.className = 'btn btn-line emg119-mini';
    sayBtn.textContent = '🔊 ' + emg119Text('say');
    sayBtn.addEventListener('click', function () {
      var txt = currentJa ? (emg119Text('phrasePrefix') + currentJa + ' です。助けてください。') : '';
      if (txt && window.WCSpeech && WCSpeech.say) WCSpeech.say(txt);
    });

    toolRow.appendChild(copyBtn);
    toolRow.appendChild(bigBtn);
    toolRow.appendChild(sayBtn);
    card.appendChild(toolRow);

    if (hasOrigin && window.WCGeocode && typeof window.WCGeocode.reverseJa === 'function') {
      window.WCGeocode.reverseJa(org.lat, org.lon).then(function (res) {
        if (res && res.addressJa) {
          currentJa = res.addressJa;
          addrEl.textContent = res.addressJa;
        } else {
          currentJa = (org.label && org.isCustom) ? String(org.label) : '';
          addrEl.textContent = currentJa || emg119Text('noAddr');
        }
      }).catch(function () {
        addrEl.textContent = (org.label && org.isCustom) ? String(org.label) : emg119Text('noAddr');
      });
    } else {
      currentJa = (org && org.label && org.isCustom) ? String(org.label) : '';
      addrEl.textContent = currentJa || emg119Text('noAddr');
    }

    return card;
  }

  var api = {
    init: function (config) {
      opts = config;
      el.urgentBtn = document.getElementById('urgent-compass-btn');
      el.careStrip = document.getElementById('care-strip');
      el.situationStrip = document.getElementById('situation-strip');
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
    buildEmergency119Card: buildEmergency119Card,
    CARE_CARDS: CARE_CARDS,
    SITUATION_FILTERS: SITUATION_FILTERS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCEmergency = api;
})(typeof window !== 'undefined' ? window : globalThis);

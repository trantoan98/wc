/* 100% Offline Multi-Floor Station Toilet Directory & 3D Floor + Magnetic Compass Guidance (Zero Network, Zero GPS required) */
(function (root) {
  'use strict';

  var QUICK_STATIONS = [
    { ja: '新宿駅', short: 'Shinjuku' },
    { ja: '渋谷駅', short: 'Shibuya' },
    { ja: '東京駅', short: 'Tokyo' },
    { ja: '池袋駅', short: 'Ikebukuro' },
    { ja: '大阪駅', short: 'Osaka' },
    { ja: '京都駅', short: 'Kyoto' },
    { ja: '博多駅', short: 'Hakata' },
    { ja: '名古屋駅', short: 'Nagoya' }
  ];
  var ASK_FLOOR_CARD = {
    ja: 'すみません、この駅のトイレは何階にありますか？',
    ro: 'Sumimasen, kono eki no toire wa nankai ni arimasu ka?'
  };
  var ASK_ELEV_CARD = {
    ja: 'すみません、エレベーターはどこですか？',
    ro: 'Sumimasen, erebētā wa doko desu ka?'
  };
  var ASK_EXIT_CARD = {
    ja: 'すみません、出口はどこですか？',
    ro: 'Sumimasen, deguchi wa doko desu ka?'
  };
  var DIR_ALIASES = [
    ['đông', '東'], ['dong', '東'], ['east', '東'],
    ['tây', '西'], ['tay', '西'], ['west', '西'],
    ['nam', '南'], ['south', '南'],
    ['bắc', '北'], ['bac', '北'], ['north', '北'],
    ['trung tâm', '中央'], ['trung tam', '中央'], ['central', '中央'], ['center', '中央'],
    ['cổng', '改札'], ['cong', '改札'], ['gate', '改札']
  ];
  var COMMON_FLOORS = [-3, -2, -1, 1, 2, 3];

  var opts = null, el = {}, floorData = null, floorDataPromise = null;
  var activeStation = null, activeView = 'wc', currentFloorNum = null, selectedFloorKey = null;
  var aimedWcId = null, aimedElevId = null, aimedExitId = null;
  var searchHits = [], searchQuery = '', exitQuery = '', exitWcOnly = false, lastOriginKey = '';
  var compassOn = false, compassAbsolute = false, heading = null, wasAligned = false, liveRefs = null;

  function pv() { return (typeof window !== 'undefined' && window.WCProviders) || (root && root.WCProviders); }
  function loc() { return (typeof window !== 'undefined' && window.WCLocate) || (root && root.WCLocate); }
  function stMod() { return (typeof window !== 'undefined' && window.WCStations) || (root && root.WCStations); }

  function trSec(sec, key, vars) {
    var s = (opts && opts.trSection && opts.trSection(sec, key)) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(String(vars[k])); });
    return s;
  }
  function nt(key, vars) { return trSec('nearby', key, vars); }
  function mt(key, vars) { return trSec('map', key, vars); }

  function mk(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function mkBtn(cls, text, onClick) {
    var b = mk('button', cls, text);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }

  function toAsciiDigits(s) {
    return String(s || '').replace(/[０-９]/g, function (c) {
      return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
    }).replace(/[－−ー]/g, '-');
  }

  function formatFloorNum(num) {
    if (num == null || !isFinite(num) || num === 0) return '';
    if (num < 0) {
      var absB = Math.abs(num);
      return Number.isInteger(absB) ? ('B' + absB + 'F') : ('MB' + Math.ceil(absB) + 'F');
    }
    return Number.isInteger(num) ? (num + 'F') : ('M' + Math.ceil(num) + 'F');
  }

  /* Continuous 0-based vertical index for Japanese floors (no floor 0: B1F -> 1F is exactly +1) */
  function floorToIndex(num) {
    if (num == null || !isFinite(num) || num === 0) return null;
    return num > 0 ? (num - 1) : num;
  }

  function floorStepDiff(fromNum, toNum) {
    var a = floorToIndex(fromNum), b = floorToIndex(toNum);
    return (a == null || b == null) ? null : Math.round((b - a) * 2) / 2;
  }

  function osmLevelToFloor(val) {
    if (!isFinite(val)) return null;
    var n = val < 0 ? val : (val + 1);
    return { num: n, label: formatFloorNum(n) };
  }

  function addUniqueFloor(list, seen, obj) {
    if (!obj || obj.num == null || obj.num === 0 || !obj.label || obj.num < -10 || obj.num > 60) return;
    var key = String(obj.num);
    if (!seen[key]) { seen[key] = true; list.push(obj); }
  }

  function parseFloors(rawLevel, name) {
    var out = [], seen = Object.create(null);
    var raw = toAsciiDigits(rawLevel).trim();

    if (raw) {
      if (/^G(?:\/F)?$/i.test(raw)) {
        addUniqueFloor(out, seen, { num: 1, label: '1F' });
        return out;
      }
      var rangeM = raw.match(/^(-?\d+)-(-?\d+)$/);
      if (rangeM) {
        var rA = parseInt(rangeM[1], 10), rB = parseInt(rangeM[2], 10);
        if (isFinite(rA) && isFinite(rB) && rB >= rA && (rB - rA) <= 20) {
          for (var rv = rA; rv <= rB; rv++) addUniqueFloor(out, seen, osmLevelToFloor(rv));
          out.sort(function (a, b) { return b.num - a.num; });
          return out;
        }
      }
      var hasJp = /[Ff階BbMm]|地下/.test(raw);
      var tokens = raw.split(/[;,、・\/]+/).map(function (t) { return t.trim(); }).filter(Boolean);
      for (var i = 0; i < tokens.length; i++) {
        var tk = tokens[i], m;
        if (/^G$/i.test(tk)) { addUniqueFloor(out, seen, { num: 1, label: '1F' }); continue; }
        if ((m = tk.match(/^地下(\d+)[階Ff]?$/)) || (m = tk.match(/^[Bb](\d+)[Ff]?$/))) {
          var bn = -parseInt(m[1], 10);
          addUniqueFloor(out, seen, { num: bn, label: formatFloorNum(bn) });
        } else if ((m = tk.match(/^[Mm](\d+)[Ff]?$/))) {
          var mn = parseInt(m[1], 10);
          if (mn >= 1) addUniqueFloor(out, seen, { num: mn - 0.5, label: 'M' + mn + 'F' });
        } else if ((m = tk.match(/^(\d+)[Ff階]$/))) {
          var fn = parseInt(m[1], 10);
          if (fn >= 1) addUniqueFloor(out, seen, { num: fn, label: fn + 'F' });
        } else if (/^-?\d+(?:\.5)?$/.test(tk)) {
          var v = parseFloat(tk);
          if (hasJp) {
            var jn = v === 0 ? 1 : v;
            addUniqueFloor(out, seen, { num: jn, label: formatFloorNum(jn) });
          } else {
            addUniqueFloor(out, seen, osmLevelToFloor(v));
          }
        }
      }
      if (out.length) {
        out.sort(function (a, b) { return b.num - a.num; });
        return out;
      }
    }

    var nm = toAsciiDigits(name || '');
    if (nm) {
      var nb = nm.match(/地下([1-9])[階Ff]/) || nm.match(/(?:^|[^A-Za-z0-9])[Bb]([1-9])[Ff](?:$|[^A-Za-z0-9])/);
      var nf = !nb && (nm.match(/(?:^|[^地下0-9])([1-9]\d?)階/) || nm.match(/(?:^|[^A-Za-z0-9Bb])([1-9]\d?)F(?:$|[^A-Za-z0-9])/));
      if (nb) {
        var bv = -parseInt(nb[1], 10);
        addUniqueFloor(out, seen, { num: bv, label: formatFloorNum(bv) });
      } else if (nf) {
        var fv = parseInt(nf[1], 10);
        addUniqueFloor(out, seen, { num: fv, label: fv + 'F' });
      } else if (/地下街|地下通路|地下コンコース/.test(nm)) {
        addUniqueFloor(out, seen, { num: -1, label: 'B1F' });
      }
    }
    return out;
  }

  function haversine(lat1, lon1, lat2, lon2) {
    if (pv() && pv().haversine) return pv().haversine(lat1, lon1, lat2, lon2);
    var R = 6371000, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    if (pv() && pv().bearingDeg) return pv().bearingDeg(lat1, lon1, lat2, lon2);
    var rad = Math.PI / 180, dLon = (lon2 - lon1) * rad;
    var y = Math.sin(dLon) * Math.cos(lat2 * rad);
    var x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos(dLon);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function compassDir(deg) {
    var keys = ['dirN', 'dirNE', 'dirE', 'dirSE', 'dirS', 'dirSW', 'dirW', 'dirNW'];
    var arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
    var idx = Math.round(((deg || 0) + 360) % 360 / 45) % 8;
    return { arrow: arrows[idx], label: mt(keys[idx]) };
  }

  function fmtDist(m) {
    if (!isFinite(m) || m < 10) return Math.max(1, Math.round(m || 1)) + ' m';
    return m < 1000 ? (Math.round(m / 5) * 5 + ' m') : ((m / 1000).toFixed(1) + ' km');
  }

  function unpackStationRow(station, row, idx) {
    var isArr = Array.isArray(row);
    var lat = Number(isArr ? row[0] : row.lat), lon = Number(isArr ? row[1] : row.lon);
    var name = String((isArr ? row[2] : row.name) || '');
    var hours = String((isArr ? row[3] : row.hours) || '');
    var flags = String((isArr ? row[4] : row.flags) || '');
    var rawLevel = String((isArr ? row[5] : row.level) || '');
    var gate = flags.indexOf('k') >= 0 ? 'outside' : (flags.indexOf('g') >= 0 ? 'inside' : '');
    if (!gate && name) {
      if (name.indexOf('改札外') >= 0 || /outside\s+(?:ticket\s+)?gate/i.test(name)) gate = 'outside';
      else if (name.indexOf('改札内') >= 0 || /inside\s+(?:ticket\s+)?gate|paid\s+area/i.test(name)) gate = 'inside';
    }
    return {
      id: station.ja + ':' + idx + ':' + lat.toFixed(5) + ',' + lon.toFixed(5),
      lat: lat, lon: lon, name: name, hours: hours, flags: flags, rawLevel: rawLevel,
      floors: parseFloors(rawLevel, name),
      dist: haversine(station.lat, station.lon, lat, lon),
      bearing: bearingDeg(station.lat, station.lon, lat, lon),
      gateStatus: gate,
      is24h: hours === '24/7' || hours === '00:00-24:00',
      isWheelchair: flags.indexOf('w') >= 0,
      hasBaby: flags.indexOf('b') >= 0,
      isOstomate: flags.indexOf('o') >= 0,
      isFree: flags.indexOf('f') >= 0,
      isPaid: flags.indexOf('x') >= 0,
      hasWashlet: flags.indexOf('j') >= 0,
      hasSeated: flags.indexOf('s') >= 0,
      hasSquat: flags.indexOf('q') >= 0,
      isUnisex: flags.indexOf('u') >= 0,
      isIndoor: flags.indexOf('i') >= 0
    };
  }

  function groupByFloor(station, rows, curFloorNum) {
    var items = (rows || []).map(function (r, idx) { return unpackStationRow(station, r, idx); });
    var buckets = Object.create(null), unknownItems = [], knownCount = 0;

    items.forEach(function (it) {
      if (!it.floors.length) { unknownItems.push(it); return; }
      knownCount++;
      it.floors.forEach(function (fl) {
        if (!buckets[fl.label]) buckets[fl.label] = { key: fl.label, num: fl.num, label: fl.label, items: [] };
        buckets[fl.label].items.push(it);
      });
    });

    var floors = Object.keys(buckets).map(function (k) {
      var b = buckets[k];
      b.items.sort(function (a, c) { return a.dist - c.dist; });
      b.stepDiff = curFloorNum != null ? floorStepDiff(curFloorNum, b.num) : null;
      return b;
    }).sort(function (a, b) { return b.num - a.num; });

    unknownItems.sort(function (a, b) { return a.dist - b.dist; });
    var unknownBucket = unknownItems.length ? { key: 'unknown', num: null, label: '', items: unknownItems, stepDiff: null } : null;

    var bestTarget = null, bestScore = Infinity;
    items.forEach(function (it) {
      if (!it.floors.length) return;
      var chosenFl = it.floors[0], chosenDiff = null;
      if (curFloorNum != null) {
        var minAbs = Infinity;
        it.floors.forEach(function (fl) {
          var d = floorStepDiff(curFloorNum, fl.num);
          if (d != null && Math.abs(d) < minAbs) { minAbs = Math.abs(d); chosenFl = fl; chosenDiff = d; }
        });
      } else {
        var bestPref = Infinity;
        it.floors.forEach(function (fl) {
          var idx = floorToIndex(fl.num);
          var pref = idx != null ? Math.abs(idx) : 5;
          if (pref < bestPref) { bestPref = pref; chosenFl = fl; }
        });
      }
      var score = it.dist + (chosenDiff != null ? Math.abs(chosenDiff) * 500 : 0) + (it.isIndoor ? 25 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestTarget = { item: it, floor: chosenFl, stepDiff: chosenDiff };
      }
    });
    if (!bestTarget && unknownItems.length) bestTarget = { item: unknownItems[0], floor: null, stepDiff: null };

    return {
      floors: floors, unknown: unknownBucket, items: items, bestTarget: bestTarget,
      knownFloorCount: knownCount, totalCount: items.length
    };
  }

  function unpackAccessRow(station, row, idx, kind) {
    var isArr = Array.isArray(row);
    var lat = Number(isArr ? row[0] : row.lat), lon = Number(isArr ? row[1] : row.lon);
    var name = String((isArr ? row[2] : row.name) || '');
    var rawLevel = String((isArr ? row[3] : row.level) || '');
    var flags = String((isArr ? row[4] : row.flags) || '');
    var gate = flags.indexOf('k') >= 0 ? 'outside' : (flags.indexOf('g') >= 0 ? 'inside' : '');
    return {
      id: station.ja + ':' + kind + ':' + idx + ':' + lat.toFixed(5) + ',' + lon.toFixed(5),
      kind: kind,
      lat: lat, lon: lon, name: name, rawLevel: rawLevel, flags: flags,
      floors: parseFloors(rawLevel, kind === 'exit' ? '' : name),
      dist: haversine(station.lat, station.lon, lat, lon),
      bearing: bearingDeg(station.lat, station.lon, lat, lon),
      gateStatus: gate,
      isWheelchair: flags.indexOf('w') >= 0,
      isSubway: flags.indexOf('s') >= 0,
      isTrain: flags.indexOf('t') >= 0
    };
  }

  function formatFloorSpan(floors) {
    if (!floors || !floors.length) return '';
    if (floors.length === 1) return floors[0].label;
    var sorted = floors.slice().sort(function (a, b) { return a.num - b.num; });
    return sorted[0].label + ' ↔ ' + sorted[sorted.length - 1].label;
  }

  function elevatorConnectsFloor(elItem, floorNum) {
    if (!elItem || floorNum == null || !elItem.floors || !elItem.floors.length) return false;
    var minN = Infinity, maxN = -Infinity;
    for (var i = 0; i < elItem.floors.length; i++) {
      var n = elItem.floors[i].num;
      if (n === floorNum) return true;
      if (n < minN) minN = n;
      if (n > maxN) maxN = n;
    }
    return elItem.floors.length >= 2 && floorNum >= minN && floorNum <= maxN;
  }

  function findConnectingElevator(elevators, fromFloorNum, toFloorNum) {
    if (!Array.isArray(elevators) || !elevators.length) return null;
    var best = null, bestScore = Infinity;
    for (var i = 0; i < elevators.length; i++) {
      var ev = elevators[i];
      var hasFrom = fromFloorNum != null && elevatorConnectsFloor(ev, fromFloorNum);
      var hasTo = toFloorNum != null && elevatorConnectsFloor(ev, toFloorNum);
      var both = hasFrom && hasTo;
      var tierPenalty = both ? 0 : ((hasFrom || hasTo) ? 600 : 1200);
      var score = tierPenalty + (ev.dist || 0) - (ev.isWheelchair ? 25 : 0) - (ev.floors.length >= 2 ? 20 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = { item: ev, connectsBoth: both, connectsFrom: hasFrom, connectsTo: hasTo };
      }
    }
    return best;
  }

  function filterExits(exits, query, wcOnly) {
    var list = Array.isArray(exits) ? exits : [];
    var q = toAsciiDigits(String(query || '')).trim().toLowerCase();
    var aliasHits = [];
    if (q) {
      for (var a = 0; a < DIR_ALIASES.length; a++) {
        if (q.indexOf(DIR_ALIASES[a][0]) >= 0) aliasHits.push(DIR_ALIASES[a][1]);
      }
    }
    return list.filter(function (ex) {
      if (wcOnly && !ex.isWheelchair) return false;
      if (!q) return true;
      var hay = toAsciiDigits((ex.name || '') + ' ' + (ex.rawLevel || '') + ' ' + formatFloorSpan(ex.floors)).toLowerCase();
      if (hay.indexOf(q) >= 0) return true;
      for (var k = 0; k < aliasHits.length; k++) {
        if ((ex.name || '').indexOf(aliasHits[k]) >= 0) return true;
      }
      return false;
    });
  }

  function loadData() {
    if (floorData) return Promise.resolve(floorData);
    if (floorDataPromise) return floorDataPromise;
    if (typeof fetch !== 'function') return Promise.resolve({ stations: {} });
    floorDataPromise = fetch('data/station-floors.json')
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { floorData = d || { stations: {} }; return floorData; })
      .catch(function () { floorDataPromise = null; return { stations: {} }; });
    return floorDataPromise;
  }

  function setData(d) {
    floorData = d || { stations: {} };
    floorDataPromise = Promise.resolve(floorData);
  }

  function stopCompass() {
    if (loc() && loc().stopCompass) loc().stopCompass();
    compassOn = false; compassAbsolute = false; heading = null; wasAligned = false;
  }

  function updateLiveCompass() {
    if (!liveRefs) return;
    var brg = liveRefs.bearing || 0;
    var live = compassOn && compassAbsolute && heading != null;
    var deg = live ? ((brg - heading + 360) % 360) : brg;
    var turn = live && loc() && loc().relativeTurn ? loc().relativeTurn(brg, heading) : null;
    var aligned = !!(turn && turn.state === 'ahead');

    if (liveRefs.arrow) liveRefs.arrow.style.transform = 'rotate(' + deg.toFixed(0) + 'deg)';
    if (liveRefs.rose) liveRefs.rose.style.transform = live ? ('rotate(' + ((-heading).toFixed(0)) + 'deg)') : 'rotate(0deg)';
    if (liveRefs.dial) { liveRefs.dial.classList.toggle('is-aligned', aligned); liveRefs.dial.classList.toggle('is-live', live); }
    if (liveRefs.topMarker) {
      liveRefs.topMarker.classList.toggle('is-aligned', aligned);
      liveRefs.topMarker.textContent = live ? ('▲ ' + nt('compassPhoneFront')) : ('▲ ' + mt('dirN') + ' (N)');
    }
    if (aligned && !wasAligned && loc() && loc().triggerAlignedFeedback) {
      loc().triggerAlignedFeedback();
    }
    wasAligned = aligned;

    if (liveRefs.cue) {
      liveRefs.cue.className = 'emg-cue sf-cue';
      if (live && turn) {
        if (turn.state === 'ahead') { liveRefs.cue.classList.add('is-ahead'); liveRefs.cue.textContent = '✅ ' + nt('compassAligned'); }
        else if (turn.state === 'right') { liveRefs.cue.classList.add('is-turn'); liveRefs.cue.textContent = '↪ ' + nt('compassTurnRight', { deg: turn.absDeg }); }
        else if (turn.state === 'left') { liveRefs.cue.classList.add('is-turn'); liveRefs.cue.textContent = '↩ ' + nt('compassTurnLeft', { deg: turn.absDeg }); }
        else { liveRefs.cue.classList.add('is-back'); liveRefs.cue.textContent = '🔄 ' + nt('compassTurnBack'); }
      } else if (compassOn && !compassAbsolute && heading != null) {
        liveRefs.cue.classList.add('is-hint'); liveRefs.cue.textContent = '⚠️ ' + nt('compassNoMag');
      } else {
        liveRefs.cue.classList.add('is-hint'); liveRefs.cue.textContent = '🧭 ' + nt('compassMapNorthHint');
      }
    }
    if (liveRefs.dirLabel) {
      var dInfo = compassDir(brg);
      liveRefs.dirLabel.textContent = dInfo.arrow + ' ' + dInfo.label + ' (' + Math.round(brg) + '°)' + (live ? (' · ' + nt('compassOn')) : '');
    }
  }

  function stepBadgeInfo(stepDiff, curNum, targetLabel) {
    if (stepDiff == null || curNum == null) return null;
    if (stepDiff === 0) return { cls: 'is-same', text: '✅ ' + nt('sfSameFloor', { floor: targetLabel }) };
    var n = Math.abs(stepDiff), nStr = Number.isInteger(n) ? String(n) : n.toFixed(1);
    var fromLbl = formatFloorNum(curNum);
    return stepDiff > 0
      ? { cls: 'is-up', text: '⬆ ' + nt('sfGoUp', { n: nStr, from: fromLbl, to: targetLabel }) }
      : { cls: 'is-down', text: '⬇ ' + nt('sfGoDown', { n: nStr, from: fromLbl, to: targetLabel }) };
  }

  function makeWcDisplayName(station, it) {
    if (it.name) return it.name;
    var dInfo = compassDir(it.bearing);
    return '🚻 WC · ' + station.ja + ' (' + dInfo.arrow + ' ' + dInfo.label + ')';
  }

  function appendWcBadges(container, it) {
    function add(cls, txt) { container.appendChild(mk('span', cls, txt)); }
    if (it.gateStatus === 'inside') add('res-badge sf-b-gate', '🎫 ' + nt('gateInsideShort'));
    else if (it.gateStatus === 'outside') add('res-badge sf-b-gate', '🚶 ' + nt('gateOutsideShort'));
    if (it.isWheelchair) add('res-badge', mt('badgeWheelchair'));
    if (it.hasBaby) add('res-badge', '👶 ' + nt('careBaby'));
    if (it.isOstomate) add('res-badge', '🏥 ' + nt('careOstomate'));
    if (it.hasWashlet) add('res-badge', '💦 ' + nt('extraWashlet'));
    else if (it.hasSeated) add('res-badge', '🚽 ' + nt('extraSeated'));
    else if (it.hasSquat) add('res-badge', nt('extraSquat'));
    if (it.isFree) add('res-badge', mt('badgeFree'));
    else if (it.isPaid) add('res-badge', '💴 ' + nt('feePaid'));
    if (it.is24h) add('res-badge', mt('badge24h'));
  }

  function renderPersonalNote(parent, it) {
    if (!window.WCFavorites || !WCFavorites.getPlaceNote || !WCFavorites.formatNoteBadge) return;
    var note = WCFavorites.getPlaceNote(it.lat, it.lon);
    var text = note ? WCFavorites.formatNoteBadge(note) : '';
    if (text) parent.appendChild(mk('div', 'place-note-badge', text));
  }

  function selectStationByJa(ja, fallbackStation) {
    var st = (stMod() && stMod().getByJaSync && stMod().getByJaSync(ja)) || fallbackStation || null;
    if (!st) return;
    activeStation = st; currentFloorNum = null; selectedFloorKey = null; aimedWcId = null; aimedElevId = null; aimedExitId = null;
    searchHits = []; exitQuery = ''; exitWcOnly = false;
    render();
  }

  function renderPicker(parent) {
    var pickBox = mk('div', 'sf-picker');
    var inputWrap = mk('div', 'sf-search-row');
    var inp = mk('input', 'sf-search-input');
    inp.type = 'search'; inp.placeholder = nt('sfSearchPh'); inp.value = searchQuery;
    inp.setAttribute('autocomplete', 'off'); inp.setAttribute('aria-label', nt('sfSearchPh'));
    inputWrap.appendChild(inp);
    pickBox.appendChild(inputWrap);

    var sugList = mk('div', 'sf-sug-list');
    function fillSuggestions(hits) {
      sugList.textContent = '';
      sugList.hidden = !hits.length;
      hits.forEach(function (h) {
        var stCount = (floorData && floorData.stations && floorData.stations[h.ja]) ? floorData.stations[h.ja].length : 0;
        var label = '🚉 ' + h.title + (stCount ? (' · ' + nt('sfWcCount', { n: stCount })) : '');
        sugList.appendChild(mkBtn('sf-sug-item', label, function () {
          searchQuery = '';
          selectStationByJa(h.ja, { lat: h.lat, lon: h.lon, ja: h.ja, en: h.en || '', kana: h.kana || '' });
        }));
      });
    }
    fillSuggestions(searchHits);

    inp.addEventListener('input', function () {
      searchQuery = inp.value;
      var q = searchQuery.trim();
      if (q.length < 2 && !/[\u4E00-\u9FFF]/.test(q)) { searchHits = []; fillSuggestions([]); return; }
      if (stMod() && stMod().search) {
        stMod().search(q, 6).then(function (hits) {
          if (inp.value.trim() !== q) return;
          searchHits = hits || [];
          fillSuggestions(searchHits);
        });
      }
    });
    pickBox.appendChild(sugList);

    var chips = mk('div', 'sf-quick-chips');
    QUICK_STATIONS.forEach(function (qst) {
      var isAct = activeStation && activeStation.ja === qst.ja;
      chips.appendChild(mkBtn('sort-chip' + (isAct ? ' active' : ''), qst.ja, function () {
        searchQuery = '';
        if (stMod() && stMod().load) stMod().load().then(function () { selectStationByJa(qst.ja); });
        else selectStationByJa(qst.ja);
      }));
    });
    pickBox.appendChild(chips);
    parent.appendChild(pickBox);
  }

  function renderModeTabs(parent, wcCount, elevCount, exitCount) {
    var tabs = mk('div', 'sf-mode-tabs');
    tabs.setAttribute('role', 'tablist');
    [
      { id: 'wc', label: '🚻 ' + nt('sfTabWc') + ' (' + wcCount + ')' },
      { id: 'elevators', label: '🛗 ' + nt('sfTabElevators') + ' (' + elevCount + ')' },
      { id: 'exits', label: '🚪 ' + nt('sfTabExits') + ' (' + exitCount + ')' }
    ].forEach(function (tb) {
      var on = activeView === tb.id;
      var btn = mkBtn('sf-mode-tab' + (on ? ' active' : ''), tb.label, function () {
        if (activeView === tb.id) return;
        activeView = tb.id;
        render();
      });
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      tabs.appendChild(btn);
    });
    parent.appendChild(tabs);
  }

  function renderCurrentFloorSelector(parent, grouped, elevators) {
    var set = Object.create(null);
    COMMON_FLOORS.forEach(function (n) { set[n] = true; });
    (grouped.floors || []).forEach(function (f) { if (Number.isInteger(f.num) && f.num >= -5 && f.num <= 12) set[f.num] = true; });
    (elevators || []).forEach(function (ev) {
      (ev.floors || []).forEach(function (f) { if (Number.isInteger(f.num) && f.num >= -5 && f.num <= 12) set[f.num] = true; });
    });
    if (activeView === 'wc' && !grouped.floors.length) return;
    if (activeView === 'elevators' && !(elevators && elevators.length)) return;
    var curBox = mk('div', 'sf-cur-floor');
    curBox.appendChild(mk('div', 'sf-sec-label', '📍 ' + nt('sfCurFloorLabel')));
    var floorOpts = Object.keys(set).map(Number).sort(function (a, b) { return a - b; });

    var pills = mk('div', 'sf-floor-pills');
    pills.appendChild(mkBtn('sort-chip' + (currentFloorNum == null ? ' active' : ''), nt('sfAllFloors'), function () {
      currentFloorNum = null; selectedFloorKey = null; aimedWcId = null; render();
    }));
    floorOpts.forEach(function (fn) {
      var mark = activeView === 'elevators'
        ? ((elevators || []).some(function (ev) { return elevatorConnectsFloor(ev, fn); }) ? ' 🛗' : '')
        : (grouped.floors.some(function (f) { return f.num === fn; }) ? ' 🚻' : '');
      pills.appendChild(mkBtn('sort-chip' + (currentFloorNum === fn ? ' active' : ''), formatFloorNum(fn) + mark, function () {
        currentFloorNum = fn; selectedFloorKey = null; aimedWcId = null; render();
      }));
    });
    curBox.appendChild(pills);
    parent.appendChild(curBox);
  }

  function buildCompassWidget(card, bearing) {
    var cmpWrap = mk('div', 'sf-compass-box');
    var dialCol = mk('div', 'sf-dial-col');
    var topMk = mk('div', 'emg-top-marker sf-top-mk');
    var dial = mk('div', 'emg-dial sf-dial');
    var notch = mk('div', 'emg-notch'); notch.setAttribute('aria-hidden', 'true');
    var rose = mk('div', 'emg-rose'); rose.setAttribute('aria-hidden', 'true');
    [['n', 'N'], ['e', 'E'], ['s', 'S'], ['w', 'W']].forEach(function (pair) {
      rose.appendChild(mk('span', 'emg-cardinal emg-c-' + pair[0], pair[1]));
    });
    var arrow = mk('div', 'emg-arrow sf-arrow', '⬆');
    dial.appendChild(notch); dial.appendChild(rose); dial.appendChild(arrow);
    dialCol.appendChild(topMk); dialCol.appendChild(dial);
    cmpWrap.appendChild(dialCol);

    var cmpInfo = mk('div', 'sf-cmp-info');
    var cue = mk('div', 'emg-cue sf-cue'); cue.setAttribute('role', 'status');
    var dirLbl = mk('div', 'sf-dir-lbl');
    cmpInfo.appendChild(cue); cmpInfo.appendChild(dirLbl);

    if (loc() && loc().startCompass && typeof window !== 'undefined' && typeof window.DeviceOrientationEvent !== 'undefined') {
      cmpInfo.appendChild(mkBtn('btn ' + (compassOn ? 'btn-solid' : 'btn-line') + ' sf-cmp-btn', '🧭 ' + nt(compassOn ? 'compassOn' : 'compassBtn'), function () {
        if (compassOn) { stopCompass(); render(); return; }
        if (loc().unlockAlignAudio) loc().unlockAlignAudio();
        loc().startCompass(function (h, info) {
          heading = h; compassAbsolute = !!(info && info.absolute); updateLiveCompass();
        }).then(function () { compassOn = true; render(); })
          .catch(function () { if (opts && opts.toast) opts.toast(nt('compassNoSensor')); });
      }));
    }
    cmpInfo.appendChild(mk('p', 'sf-caveat', '⚠️ ' + nt('sfMagCaveat')));
    cmpWrap.appendChild(cmpInfo);
    card.appendChild(cmpWrap);

    liveRefs = { arrow: arrow, rose: rose, dial: dial, topMarker: topMk, cue: cue, dirLabel: dirLbl, bearing: bearing };
    updateLiveCompass();
  }

  function renderBestCard(parent, targetObj, elevators) {
    if (!targetObj || !targetObj.item) return;
    var tItem = targetObj.item;
    var card = mk('section', 'sf-best-card');
    var cardTop = mk('div', 'sf-best-top');
    cardTop.appendChild(mk('div', 'sf-floor-hero' + (targetObj.floor ? '' : ' is-unknown'),
      targetObj.floor ? ('🏢 ' + nt('sfTargetFloor', { floor: targetObj.floor.label })) : ('❓ ' + nt('sfUnknownFloor'))));
    cardTop.appendChild(mk('span', 'sf-best-tag', aimedWcId ? ('🎯 ' + nt('sfAiming')) : ('⭐ ' + nt('sfBestBadge'))));
    card.appendChild(cardTop);

    if (targetObj.floor && currentFloorNum != null) {
      var stepInfo = stepBadgeInfo(targetObj.stepDiff, currentFloorNum, targetObj.floor.label);
      if (stepInfo) card.appendChild(mk('div', 'sf-vert-banner ' + stepInfo.cls, stepInfo.text));
      if (targetObj.stepDiff !== 0 && elevators && elevators.length) {
        var conn = findConnectingElevator(elevators, currentFloorNum, targetObj.floor.num);
        if (conn && conn.item) {
          var ev = conn.item;
          var eDir = compassDir(ev.bearing);
          var span = formatFloorSpan(ev.floors);
          var eHint = mk('div', 'sf-elev-hint');
          var eTxt = '🛗 ' + nt('sfNearestElevHint', {
            span: span ? (span + ' · ') : '',
            dist: fmtDist(ev.dist),
            dir: eDir.arrow + ' ' + eDir.label
          });
          eHint.appendChild(mk('span', 'sf-elev-hint-txt', eTxt));
          eHint.appendChild(mkBtn('sort-chip sf-elev-jump', '🧭 ' + nt('sfAimElevShort'), function () {
            activeView = 'elevators';
            aimedElevId = ev.id;
            render();
            if (el.body) el.body.scrollTop = 0;
          }));
          card.appendChild(eHint);
        }
      }
    }

    card.appendChild(mk('div', 'sf-target-name', makeWcDisplayName(activeStation, tItem)));
    var dInfo = compassDir(tItem.bearing);
    card.appendChild(mk('div', 'sf-target-dist', dInfo.arrow + ' ' + nt('sfFromCenter', { dist: fmtDist(tItem.dist), dir: dInfo.label })));

    var tBadges = mk('div', 'sf-badges');
    if (tItem.floors.length > 1) tBadges.appendChild(mk('span', 'res-badge', '🏢 ' + tItem.floors.map(function (f) { return f.label; }).join('·')));
    appendWcBadges(tBadges, tItem);
    if (tBadges.childNodes.length) card.appendChild(tBadges);
    renderPersonalNote(card, tItem);
    buildCompassWidget(card, tItem.bearing);
    parent.appendChild(card);
  }

  function renderAccessCompassCard(parent, item, kind) {
    if (!item) return;
    var card = mk('section', 'sf-best-card');
    var cardTop = mk('div', 'sf-best-top');
    var span = formatFloorSpan(item.floors);
    var heroTxt = kind === 'elevator'
      ? (span ? ('🛗 ' + span) : ('🛗 ' + nt('sfElevatorDefault')))
      : ('🚪 ' + (item.name || nt('sfExitDefault')));
    cardTop.appendChild(mk('div', 'sf-floor-hero' + (kind === 'elevator' && !span ? ' is-unknown' : ''), heroTxt));
    cardTop.appendChild(mk('span', 'sf-best-tag', '🎯 ' + nt('sfAiming')));
    card.appendChild(cardTop);

    var title = kind === 'elevator'
      ? (item.name || (nt('sfElevatorDefault') + (span ? (' (' + span + ')') : '')))
      : (item.name || nt('sfExitDefault'));
    if (kind === 'elevator' && item.name) card.appendChild(mk('div', 'sf-target-name', title));
    var dInfo = compassDir(item.bearing);
    card.appendChild(mk('div', 'sf-target-dist', dInfo.arrow + ' ' + nt('sfFromCenter', { dist: fmtDist(item.dist), dir: dInfo.label })));

    var bdg = mk('div', 'sf-badges');
    if (kind === 'exit' && span) bdg.appendChild(mk('span', 'res-badge', '🏢 ' + span));
    if (kind === 'elevator' && currentFloorNum != null && elevatorConnectsFloor(item, currentFloorNum)) {
      bdg.appendChild(mk('span', 'res-badge sf-b-match', '✅ ' + nt('sfElevMatchesFloor', { floor: formatFloorNum(currentFloorNum) })));
    }
    if (item.gateStatus === 'inside') bdg.appendChild(mk('span', 'res-badge sf-b-gate', '🎫 ' + nt('gateInsideShort')));
    else if (item.gateStatus === 'outside') bdg.appendChild(mk('span', 'res-badge sf-b-gate', '🚶 ' + nt('gateOutsideShort')));
    if (item.isWheelchair) bdg.appendChild(mk('span', 'res-badge', mt('badgeWheelchair')));
    if (item.isSubway) bdg.appendChild(mk('span', 'res-badge', '🚇 ' + nt('sfExitSubway')));
    else if (item.isTrain) bdg.appendChild(mk('span', 'res-badge', '🚉 ' + nt('sfExitTrain')));
    if (bdg.childNodes.length) card.appendChild(bdg);

    buildCompassWidget(card, item.bearing);
    parent.appendChild(card);
  }

  function renderElevatorsView(parent, elevators, grouped) {
    renderCurrentFloorSelector(parent, grouped, elevators);
    if (!elevators.length) {
      parent.appendChild(mk('div', 'sf-empty-note', 'ℹ️ ' + nt('sfNoElevators')));
      return;
    }
    var sorted = elevators.slice().sort(function (a, b) {
      var ma = (currentFloorNum != null && elevatorConnectsFloor(a, currentFloorNum)) ? 0 : 1;
      var mb = (currentFloorNum != null && elevatorConnectsFloor(b, currentFloorNum)) ? 0 : 1;
      if (ma !== mb) return ma - mb;
      return a.dist - b.dist;
    });
    var aimed = sorted.filter(function (x) { return x.id === aimedElevId; })[0] || sorted[0];
    renderAccessCompassCard(parent, aimed, 'elevator');

    var sec = mk('section', 'sf-dir-sec');
    sec.appendChild(mk('h4', 'sf-sec-label', '🛗 ' + nt('sfElevDirTitle', { n: sorted.length })));
    var ul = mk('ul', 'sf-wc-list sf-access-list');
    sorted.forEach(function (ev, idx) {
      var isAimed = aimed && aimed.id === ev.id;
      var matchesCur = currentFloorNum != null && elevatorConnectsFloor(ev, currentFloorNum);
      var li = mk('li', 'sf-wc-item' + (isAimed ? ' is-aimed' : ''));
      var head = mk('div', 'sf-wc-head');
      var span = formatFloorSpan(ev.floors);
      var label = ev.name || (nt('sfElevatorDefault') + ' #' + (idx + 1) + (span ? (' · ' + span) : ''));
      head.appendChild(mk('strong', null, '🛗 ' + label));
      var di = compassDir(ev.bearing);
      head.appendChild(mk('span', 'sf-wc-dist', di.arrow + ' ' + fmtDist(ev.dist)));
      li.appendChild(head);

      var bdg = mk('div', 'sf-badges');
      if (span) bdg.appendChild(mk('span', 'res-badge sf-b-gate', '🏢 ' + span));
      else bdg.appendChild(mk('span', 'res-badge', '❓ ' + nt('sfUnknownFloor')));
      if (matchesCur) bdg.appendChild(mk('span', 'res-badge sf-b-match', '✅ ' + nt('sfElevMatchesFloor', { floor: formatFloorNum(currentFloorNum) })));
      if (ev.isWheelchair) bdg.appendChild(mk('span', 'res-badge', mt('badgeWheelchair')));
      if (ev.gateStatus === 'inside') bdg.appendChild(mk('span', 'res-badge', '🎫 ' + nt('gateInsideShort')));
      else if (ev.gateStatus === 'outside') bdg.appendChild(mk('span', 'res-badge', '🚶 ' + nt('gateOutsideShort')));
      li.appendChild(bdg);

      var actRow = mk('div', 'sf-wc-actions');
      actRow.appendChild(mkBtn('btn ' + (isAimed ? 'btn-solid' : 'btn-line') + ' sf-aim-btn',
        isAimed ? ('🎯 ' + nt('sfAiming')) : ('🧭 ' + nt('sfAimElev')),
        function () { aimedElevId = ev.id; render(); if (el.body) el.body.scrollTop = 0; }));
      li.appendChild(actRow);
      ul.appendChild(li);
    });
    sec.appendChild(ul);
    parent.appendChild(sec);
  }

  function renderExitsView(parent, exits) {
    if (!exits.length) {
      parent.appendChild(mk('div', 'sf-empty-note', 'ℹ️ ' + nt('sfNoExits')));
      return;
    }
    var aimed = exits.filter(function (x) { return x.id === aimedExitId; })[0] || exits[0];
    renderAccessCompassCard(parent, aimed, 'exit');

    var sec = mk('section', 'sf-dir-sec');
    sec.appendChild(mk('h4', 'sf-sec-label', '🚪 ' + nt('sfExitDirTitle', { n: exits.length })));

    var filterBar = mk('div', 'sf-exit-filter');
    var inp = mk('input', 'sf-search-input sf-exit-input');
    inp.type = 'search'; inp.placeholder = nt('sfExitSearchPh'); inp.value = exitQuery;
    inp.setAttribute('autocomplete', 'off'); inp.setAttribute('aria-label', nt('sfExitSearchPh'));
    filterBar.appendChild(inp);

    var wcCount = exits.filter(function (x) { return x.isWheelchair; }).length;
    if (wcCount > 0) {
      var wcBtn = mkBtn('sort-chip' + (exitWcOnly ? ' active' : ''), '♿ ' + nt('filterWheelchair') + ' (' + wcCount + ')', function () {
        exitWcOnly = !exitWcOnly;
        wcBtn.classList.toggle('active', exitWcOnly);
        wcBtn.setAttribute('aria-pressed', exitWcOnly ? 'true' : 'false');
        fillExitList();
      });
      wcBtn.setAttribute('aria-pressed', exitWcOnly ? 'true' : 'false');
      filterBar.appendChild(wcBtn);
    }
    sec.appendChild(filterBar);

    var ul = mk('ul', 'sf-wc-list sf-access-list');
    function fillExitList() {
      ul.textContent = '';
      var shown = filterExits(exits, exitQuery, exitWcOnly);
      if (!shown.length) {
        ul.appendChild(mk('li', 'sf-empty-note', nt('sfExitNoMatch')));
        return;
      }
      shown.forEach(function (ex) {
        var isAimed = aimed && aimed.id === ex.id;
        var li = mk('li', 'sf-wc-item' + (isAimed ? ' is-aimed' : ''));
        var head = mk('div', 'sf-wc-head');
        head.appendChild(mk('strong', null, '🚪 ' + ex.name));
        var di = compassDir(ex.bearing);
        head.appendChild(mk('span', 'sf-wc-dist', di.arrow + ' ' + fmtDist(ex.dist)));
        li.appendChild(head);

        var bdg = mk('div', 'sf-badges');
        var span = formatFloorSpan(ex.floors);
        if (span) bdg.appendChild(mk('span', 'res-badge sf-b-gate', '🏢 ' + span));
        if (ex.isSubway) bdg.appendChild(mk('span', 'res-badge', '🚇 ' + nt('sfExitSubway')));
        else if (ex.isTrain) bdg.appendChild(mk('span', 'res-badge', '🚉 ' + nt('sfExitTrain')));
        if (ex.isWheelchair) bdg.appendChild(mk('span', 'res-badge', mt('badgeWheelchair')));
        if (bdg.childNodes.length) li.appendChild(bdg);

        var actRow = mk('div', 'sf-wc-actions');
        actRow.appendChild(mkBtn('btn ' + (isAimed ? 'btn-solid' : 'btn-line') + ' sf-aim-btn',
          isAimed ? ('🎯 ' + nt('sfAiming')) : ('🧭 ' + nt('sfAimExit')),
          function () { aimedExitId = ex.id; render(); if (el.body) el.body.scrollTop = 0; }));
        li.appendChild(actRow);
        ul.appendChild(li);
      });
    }
    inp.addEventListener('input', function () {
      exitQuery = inp.value;
      fillExitList();
    });
    fillExitList();
    sec.appendChild(ul);
    parent.appendChild(sec);
  }

  function renderFloorDirectory(parent, grouped, targetObj) {
    var allBuckets = grouped.floors.slice();
    if (grouped.unknown) allBuckets.push(grouped.unknown);
    if (!allBuckets.length) return;

    var dirSec = mk('section', 'sf-dir-sec');
    dirSec.appendChild(mk('h4', 'sf-sec-label', '🗂️ ' + nt('sfFloorDirTitle', { known: grouped.knownFloorCount, total: grouped.totalCount })));
    var activeKey = selectedFloorKey || (targetObj ? (targetObj.floor ? targetObj.floor.label : 'unknown') : null);
    var dirList = mk('div', 'sf-floor-dir');

    allBuckets.forEach(function (bucket) {
      var isOpen = activeKey === bucket.key;
      var rowWrap = mk('div', 'sf-floor-group' + (isOpen ? ' is-open' : ''));
      var rowBtn = mkBtn('sf-floor-row', null, function () {
        selectedFloorKey = isOpen ? '__none__' : bucket.key;
        render();
      });
      rowBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      rowBtn.appendChild(mk('span', 'sf-fl-badge' + (bucket.key === 'unknown' ? ' is-unknown' : ''), bucket.key === 'unknown' ? '❓' : bucket.label));

      var mid = mk('span', 'sf-fl-mid');
      mid.appendChild(mk('strong', null, bucket.key === 'unknown' ? nt('sfUnknownFloor') : nt('sfTargetFloor', { floor: bucket.label })));
      var icons = [];
      if (bucket.items.some(function (x) { return x.gateStatus === 'inside'; })) icons.push('🎫');
      if (bucket.items.some(function (x) { return x.isWheelchair; })) icons.push('♿');
      if (bucket.items.some(function (x) { return x.hasBaby; })) icons.push('👶');
      if (bucket.items.some(function (x) { return x.isOstomate; })) icons.push('🏥');
      if (bucket.items.some(function (x) { return x.hasWashlet; })) icons.push('💦');
      mid.appendChild(mk('span', 'sf-fl-sub', nt('sfWcCount', { n: bucket.items.length }) + (icons.length ? (' · ' + icons.join(' ')) : '')));
      rowBtn.appendChild(mid);

      if (bucket.num != null && currentFloorNum != null) {
        var sd = floorStepDiff(currentFloorNum, bucket.num);
        var absD = Math.abs(sd), dStr = Number.isInteger(absD) ? String(absD) : absD.toFixed(1);
        rowBtn.appendChild(mk('span', 'sf-delta-pill ' + (sd === 0 ? 'is-same' : (sd > 0 ? 'is-up' : 'is-down')),
          sd === 0 ? '✅' : (sd > 0 ? ('⬆ +' + dStr) : ('⬇ -' + dStr))));
      }
      rowBtn.appendChild(mk('span', 'sf-chev', isOpen ? '▴' : '▾'));
      rowWrap.appendChild(rowBtn);

      if (isOpen) {
        var ul = mk('ul', 'sf-wc-list');
        bucket.items.forEach(function (it) {
          var isAimed = !!(targetObj && targetObj.item && targetObj.item.id === it.id);
          var li = mk('li', 'sf-wc-item' + (isAimed ? ' is-aimed' : ''));
          var head = mk('div', 'sf-wc-head');
          head.appendChild(mk('strong', null, makeWcDisplayName(activeStation, it)));
          var di = compassDir(it.bearing);
          head.appendChild(mk('span', 'sf-wc-dist', di.arrow + ' ' + fmtDist(it.dist)));
          li.appendChild(head);

          var bdg = mk('div', 'sf-badges');
          appendWcBadges(bdg, it);
          if (it.hours && !it.is24h) bdg.appendChild(mk('span', 'res-badge', '🕒 ' + it.hours));
          if (bdg.childNodes.length) li.appendChild(bdg);
          renderPersonalNote(li, it);

          var actRow = mk('div', 'sf-wc-actions');
          actRow.appendChild(mkBtn('btn ' + (isAimed ? 'btn-solid' : 'btn-line') + ' sf-aim-btn',
            isAimed ? ('🎯 ' + nt('sfAiming')) : ('🧭 ' + nt('sfAimHere')),
            function () { aimedWcId = it.id; render(); if (el.body) el.body.scrollTop = 0; }));

          if (window.WCFavorites && WCFavorites.openNoteEditor) {
            var hasNote = !!(WCFavorites.getPlaceNote && WCFavorites.getPlaceNote(it.lat, it.lon));
            var noteTitle = trSec('personal', 'noteBtn');
            var noteBtn = mkBtn('res-mini-btn' + (hasNote ? ' has-note' : ''), '📝', function () {
              WCFavorites.openNoteEditor({
                label: makeWcDisplayName(activeStation, it) + (bucket.num != null ? (' (' + bucket.label + ')') : ''),
                lat: it.lat,
                lon: it.lon
              }, function () { render(); });
            });
            noteBtn.title = noteTitle; noteBtn.setAttribute('aria-label', noteTitle);
            actRow.appendChild(noteBtn);
          }
          li.appendChild(actRow);
          ul.appendChild(li);
        });
        rowWrap.appendChild(ul);
      }
      dirList.appendChild(rowWrap);
    });
    dirSec.appendChild(dirList);
    parent.appendChild(dirSec);
  }

  function renderHelpBox(parent) {
    var helpBox = mk('section', 'sf-help-box');
    var askRow = mk('div', 'sf-ask-row');
    var cardCfg = activeView === 'elevators'
      ? { card: ASK_ELEV_CARD, speakKey: 'sfAskElevSpeak', showKey: 'sfAskElevCard', meanKey: 'sfAskElevMeaning' }
      : (activeView === 'exits'
        ? { card: ASK_EXIT_CARD, speakKey: 'sfAskExitSpeak', showKey: 'sfAskExitCard', meanKey: 'sfAskExitMeaning' }
        : { card: ASK_FLOOR_CARD, speakKey: 'sfAskFloorSpeak', showKey: 'sfAskFloorCard', meanKey: 'sfAskFloorMeaning' });

    askRow.appendChild(mkBtn('btn btn-line', '🔊 ' + nt(cardCfg.speakKey), function () {
      if (window.WCSpeech && WCSpeech.say) WCSpeech.say(cardCfg.card.ja);
    }));
    askRow.appendChild(mkBtn('btn btn-solid', '📺 ' + nt(cardCfg.showKey), function () {
      close();
      if (window.WCSpeech && WCSpeech.showCard) WCSpeech.showCard(cardCfg.card.ja, cardCfg.card.ro, nt(cardCfg.meanKey));
    }));
    helpBox.appendChild(askRow);

    var tipsFold = mk('details', 'sf-tips-fold');
    tipsFold.appendChild(mk('summary', null, '💡 ' + nt('sfTipsTitle')));
    var tipsList = mk('div', 'sf-tips-body');
    String(nt('sfTipsBody')).split('\n').forEach(function (line) {
      if (line.trim()) tipsList.appendChild(mk('p', null, line.trim()));
    });
    tipsFold.appendChild(tipsList);
    helpBox.appendChild(tipsFold);
    parent.appendChild(helpBox);
  }

  function resolveTarget(grouped) {
    if (!aimedWcId) return grouped.bestTarget;
    for (var i = 0; i < grouped.items.length; i++) {
      if (grouped.items[i].id !== aimedWcId) continue;
      var it = grouped.items[i], fl = it.floors.length ? it.floors[0] : null;
      if (it.floors.length > 1 && currentFloorNum != null) {
        var mAbs = Infinity;
        it.floors.forEach(function (f) {
          var d = floorStepDiff(currentFloorNum, f.num);
          if (d != null && Math.abs(d) < mAbs) { mAbs = Math.abs(d); fl = f; }
        });
      }
      return { item: it, floor: fl, stepDiff: (fl && currentFloorNum != null) ? floorStepDiff(currentFloorNum, fl.num) : null };
    }
    return grouped.bestTarget;
  }

  function render() {
    if (!el.body) return;
    liveRefs = null;
    el.body.textContent = '';
    el.body.appendChild(mk('div', 'sf-top-badge', '📴 ' + nt('sfOfflineBadge')));
    renderPicker(el.body);
    if (!activeStation) return;

    var rawRows = (floorData && floorData.stations && floorData.stations[activeStation.ja]) || [];
    var rawElevs = (floorData && floorData.elevators && floorData.elevators[activeStation.ja]) || [];
    var rawExits = (floorData && floorData.exits && floorData.exits[activeStation.ja]) || [];
    var grouped = groupByFloor(activeStation, rawRows, currentFloorNum);
    var elevators = rawElevs.map(function (r, idx) { return unpackAccessRow(activeStation, r, idx, 'elevator'); })
      .sort(function (a, b) { return a.dist - b.dist; });
    var exits = rawExits.map(function (r, idx) { return unpackAccessRow(activeStation, r, idx, 'exit'); })
      .sort(function (a, b) { return a.dist - b.dist; });

    var stHead = mk('div', 'sf-station-head');
    stHead.appendChild(mk('h3', 'sf-station-name', '🚉 ' + activeStation.ja + (activeStation.en ? (' · ' + activeStation.en.replace(/\s+Station$/i, '')) : '')));
    if (grouped.floors.length) {
      stHead.appendChild(mk('div', 'sf-floor-summary', '🏢 ' + nt('sfFloorsAvailable', { floors: grouped.floors.map(function (f) { return f.label; }).join(' · ') })));
    } else if (grouped.totalCount > 0) {
      stHead.appendChild(mk('div', 'sf-floor-summary is-muted', 'ℹ️ ' + nt('sfNoFloorTags', { n: grouped.totalCount })));
    } else if (elevators.length || exits.length) {
      var accessParts = [];
      if (elevators.length) accessParts.push('🛗 ' + nt('sfTabElevators') + ' (' + elevators.length + ')');
      if (exits.length) accessParts.push('🚪 ' + nt('sfTabExits') + ' (' + exits.length + ')');
      stHead.appendChild(mk('div', 'sf-floor-summary is-muted', 'ℹ️ ' + nt('sfNoDataStation') + ' — ' + accessParts.join(' · ')));
    } else {
      stHead.appendChild(mk('div', 'sf-floor-summary is-muted', 'ℹ️ ' + nt('sfNoDataStation')));
    }
    el.body.appendChild(stHead);

    renderModeTabs(el.body, grouped.totalCount, elevators.length, exits.length);

    if (activeView === 'elevators') {
      renderElevatorsView(el.body, elevators, grouped);
    } else if (activeView === 'exits') {
      renderExitsView(el.body, exits);
    } else {
      renderCurrentFloorSelector(el.body, grouped, elevators);
      var targetObj = resolveTarget(grouped);
      renderBestCard(el.body, targetObj, elevators);
      renderFloorDirectory(el.body, grouped, targetObj);
    }
    renderHelpBox(el.body);
  }

  function open(initialStationJa) {
    if (!el.sheet || !el.body) return;
    if (el.title) el.title.textContent = '🏢 ' + nt('sfTitle');
    if (el.closeBtn) el.closeBtn.textContent = mt('mapClose');
    el.body.textContent = '';
    el.body.appendChild(mk('p', 'emg-status', (opts && opts.trCore && opts.trCore('loadingGeneric')) || 'Loading…'));
    if (typeof el.sheet.showModal === 'function') { if (!el.sheet.open) el.sheet.showModal(); }
    else el.sheet.setAttribute('open', '');

    var stLoad = (stMod() && stMod().load) ? stMod().load() : Promise.resolve([]);
    Promise.all([stLoad, loadData()]).then(function () {
      if (initialStationJa && stMod() && stMod().getByJaSync) {
        var found = stMod().getByJaSync(initialStationJa);
        if (found) { activeStation = found; currentFloorNum = null; selectedFloorKey = null; aimedWcId = null; aimedElevId = null; aimedExitId = null; exitQuery = ''; exitWcOnly = false; }
      } else if (opts && opts.getActiveOrigin && stMod() && stMod().findNearestSync) {
        var org = opts.getActiveOrigin();
        if (org && isFinite(org.lat) && isFinite(org.lon)) {
          var oKey = org.lat.toFixed(4) + ',' + org.lon.toFixed(4);
          if (!activeStation || oKey !== lastOriginKey) {
            lastOriginKey = oKey;
            var nearSt = stMod().findNearestSync(org.lat, org.lon, 900);
            if (nearSt) { activeStation = nearSt; currentFloorNum = null; selectedFloorKey = null; aimedWcId = null; aimedElevId = null; aimedExitId = null; exitQuery = ''; exitWcOnly = false; }
          }
        }
      }
      if (!activeStation && stMod() && stMod().getByJaSync) {
        activeStation = stMod().getByJaSync('新宿駅') || { lat: 35.69083, lon: 139.70028, ja: '新宿駅', en: 'Shinjuku Station', kana: 'しんじゅくえき' };
      }
      render();
    });
  }

  function close() {
    stopCompass();
    if (!el.sheet) return;
    if (typeof el.sheet.close === 'function') { if (el.sheet.open) el.sheet.close(); }
    else el.sheet.removeAttribute('open');
  }

  function applyI18n() {
    if (!opts) return;
    if (el.triggerBtn) el.triggerBtn.textContent = '🏢 ' + nt('sfBtn');
    if (el.title) el.title.textContent = '🏢 ' + nt('sfTitle');
    if (el.closeBtn) el.closeBtn.textContent = mt('mapClose');
    if (el.sheet && el.sheet.open) render();
  }

  var api = {
    init: function (config) {
      opts = config;
      el.triggerBtn = document.getElementById('station-floor-btn');
      el.sheet = document.getElementById('station-floor-sheet');
      el.title = document.getElementById('sf-title');
      el.closeBtn = document.getElementById('sf-close');
      el.body = document.getElementById('sf-body');
      if (el.triggerBtn) el.triggerBtn.addEventListener('click', function () { open(); });
      if (el.closeBtn) el.closeBtn.addEventListener('click', close);
      if (el.sheet) {
        el.sheet.addEventListener('close', stopCompass);
        el.sheet.addEventListener('click', function (e) { if (e.target === el.sheet) close(); });
      }
      applyI18n();
    },
    open: open, close: close, onLanguageChange: applyI18n,
    refreshNotes: function () { if (el.sheet && el.sheet.open) render(); },
    loadData: loadData, setData: setData,
    parseFloors: parseFloors, floorStepDiff: floorStepDiff, formatFloorNum: formatFloorNum, groupByFloor: groupByFloor,
    unpackAccessRow: unpackAccessRow, formatFloorSpan: formatFloorSpan,
    elevatorConnectsFloor: elevatorConnectsFloor, findConnectingElevator: findConnectingElevator, filterExits: filterExits,
    QUICK_STATIONS: QUICK_STATIONS, ASK_FLOOR_CARD: ASK_FLOOR_CARD, ASK_ELEV_CARD: ASK_ELEV_CARD, ASK_EXIT_CARD: ASK_EXIT_CARD
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCStationFloors = api;
})(typeof window !== 'undefined' ? window : globalThis);

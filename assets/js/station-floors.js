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

  var COMMON_FLOORS = [-3, -2, -1, 1, 2, 3];

  var opts = null;
  var el = {};
  var floorData = null;
  var floorDataPromise = null;

  var activeStation = null;     // { lat, lon, ja, en, kana }
  var currentFloorNum = null;   // null = All floors, or floor number (-3,-2,-1,1,2,3...)
  var selectedFloorKey = null;  // null = auto/all, or floor label ('B1F', '1F', 'unknown')
  var aimedWcId = null;         // explicit user-picked WC id for 3D card + compass
  var searchHits = [];
  var searchQuery = '';

  var compassOn = false;
  var compassAbsolute = false;
  var heading = null;
  var wasAligned = false;
  var liveRefs = null;          // { arrow, rose, dial, topMarker, cue, dirLabel, bearing }

  function pv() {
    return (typeof window !== 'undefined' && window.WCProviders) || (root && root.WCProviders);
  }
  function loc() {
    return (typeof window !== 'undefined' && window.WCLocate) || (root && root.WCLocate);
  }
  function stMod() {
    return (typeof window !== 'undefined' && window.WCStations) || (root && root.WCStations);
  }

  function nt(key, vars) {
    var s = (opts && opts.trSection && opts.trSection('nearby', key)) || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(String(vars[k]));
      });
    }
    return s;
  }
  function mt(key, vars) {
    var s = (opts && opts.trSection && opts.trSection('map', key)) || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(String(vars[k]));
      });
    }
    return s;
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

  /**
   * Convert Japanese floor number (no floor 0: ..., -2=B2F, -1=B1F, 1=1F, 2=2F, ...)
   * to a continuous 0-based vertical index so B1F -> 1F is exactly +1 floor.
   */
  function floorToIndex(num) {
    if (num == null || !isFinite(num) || num === 0) return null;
    return num > 0 ? (num - 1) : num;
  }

  function floorStepDiff(fromNum, toNum) {
    var a = floorToIndex(fromNum);
    var b = floorToIndex(toNum);
    if (a == null || b == null) return null;
    var diff = b - a;
    return Math.round(diff * 2) / 2;
  }

  function osmLevelToFloor(val) {
    if (!isFinite(val)) return null;
    if (val < 0) {
      return { num: val, label: formatFloorNum(val) };
    }
    var jp = val + 1;
    return { num: jp, label: formatFloorNum(jp) };
  }

  function addUniqueFloor(list, seen, obj) {
    if (!obj || obj.num == null || obj.num === 0 || !obj.label) return;
    if (obj.num < -10 || obj.num > 60) return;
    var key = String(obj.num);
    if (seen[key]) return;
    seen[key] = true;
    list.push(obj);
  }

  /**
   * Parse explicit OSM `level` tag (or explicit floor label inside `name` ONLY when level is blank)
   * into an array of Japanese floor objects: [{ num: -1, label: 'B1F' }, { num: 1, label: '1F' }, ...].
   * Never guesses or invents a floor if none is stated.
   */
  function parseFloors(rawLevel, name) {
    var out = [];
    var seen = Object.create(null);
    var raw = toAsciiDigits(rawLevel).trim();

    if (raw) {
      if (/^G(?:\/F)?$/i.test(raw)) {
        addUniqueFloor(out, seen, { num: 1, label: '1F' });
        return out;
      }

      // Pure OSM integer range like "-1-4", "0-1", "2-6" (without F/階)
      var rangeM = raw.match(/^(-?\d+)-(-?\d+)$/);
      if (rangeM) {
        var rA = parseInt(rangeM[1], 10);
        var rB = parseInt(rangeM[2], 10);
        if (isFinite(rA) && isFinite(rB) && rB >= rA && (rB - rA) <= 20) {
          for (var rv = rA; rv <= rB; rv++) {
            addUniqueFloor(out, seen, osmLevelToFloor(rv));
          }
          out.sort(function (a, b) { return b.num - a.num; });
          return out;
        }
      }

      var hasExplicitJpMarker = /[Ff階BbMm]|地下/.test(raw);
      var tokens = raw.split(/[;,、・\/]+/).map(function (t) { return t.trim(); }).filter(Boolean);

      for (var i = 0; i < tokens.length; i++) {
        var tk = tokens[i];
        if (/^G$/i.test(tk)) {
          addUniqueFloor(out, seen, { num: 1, label: '1F' });
          continue;
        }
        var bJa = tk.match(/^地下(\d+)[階Ff]?$/);
        if (bJa) {
          var bn1 = -parseInt(bJa[1], 10);
          addUniqueFloor(out, seen, { num: bn1, label: formatFloorNum(bn1) });
          continue;
        }
        var bEn = tk.match(/^[Bb](\d+)[Ff]?$/);
        if (bEn) {
          var bn2 = -parseInt(bEn[1], 10);
          addUniqueFloor(out, seen, { num: bn2, label: formatFloorNum(bn2) });
          continue;
        }
        var mEn = tk.match(/^[Mm](\d+)[Ff]?$/);
        if (mEn) {
          var mn = parseInt(mEn[1], 10);
          if (mn >= 1) addUniqueFloor(out, seen, { num: mn - 0.5, label: 'M' + mn + 'F' });
          continue;
        }
        var fJp = tk.match(/^(\d+)[Ff階]$/);
        if (fJp) {
          var fn = parseInt(fJp[1], 10);
          if (fn >= 1) addUniqueFloor(out, seen, { num: fn, label: fn + 'F' });
          continue;
        }
        if (/^-?\d+(?:\.5)?$/.test(tk)) {
          var numVal = parseFloat(tk);
          if (hasExplicitJpMarker) {
            if (numVal < 0) addUniqueFloor(out, seen, { num: numVal, label: formatFloorNum(numVal) });
            else if (numVal >= 1) addUniqueFloor(out, seen, { num: numVal, label: formatFloorNum(numVal) });
            else if (numVal === 0) addUniqueFloor(out, seen, { num: 1, label: '1F' });
          } else {
            addUniqueFloor(out, seen, osmLevelToFloor(numVal));
          }
        }
      }
      if (out.length) {
        out.sort(function (a, b) { return b.num - a.num; });
        return out;
      }
    }

    // Fallback: explicit floor marker literally written in the toilet name (never guess)
    var nm = toAsciiDigits(name || '');
    if (nm) {
      var nbJa = nm.match(/地下([1-9])[階Ff]/);
      if (nbJa) {
        var v1 = -parseInt(nbJa[1], 10);
        addUniqueFloor(out, seen, { num: v1, label: formatFloorNum(v1) });
      } else {
        var nbEn = nm.match(/(?:^|[^A-Za-z0-9])[Bb]([1-9])[Ff]?(?:$|[^A-Za-z0-9])/);
        if (nbEn) {
          var v2 = -parseInt(nbEn[1], 10);
          addUniqueFloor(out, seen, { num: v2, label: formatFloorNum(v2) });
        } else {
          var nfJa = nm.match(/(?:^|[^地下0-9])([1-9]\d?)階/);
          var nfEn = nm.match(/(?:^|[^A-Za-z0-9Bb])([1-9]\d?)F(?:$|[^A-Za-z0-9])/);
          if (nfJa) {
            var v3 = parseInt(nfJa[1], 10);
            addUniqueFloor(out, seen, { num: v3, label: v3 + 'F' });
          } else if (nfEn) {
            var v4 = parseInt(nfEn[1], 10);
            addUniqueFloor(out, seen, { num: v4, label: v4 + 'F' });
          } else if (/地下街|地下通路|地下コンコース/.test(nm)) {
            addUniqueFloor(out, seen, { num: -1, label: 'B1F' });
          }
        }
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
    if (m < 1000) return Math.round(m / 5) * 5 + ' m';
    return (m / 1000).toFixed(1) + ' km';
  }

  function unpackStationRow(station, row, idx) {
    var lat = Array.isArray(row) ? Number(row[0]) : Number(row.lat);
    var lon = Array.isArray(row) ? Number(row[1]) : Number(row.lon);
    var name = Array.isArray(row) ? String(row[2] || '') : String(row.name || '');
    var hours = Array.isArray(row) ? String(row[3] || '') : String(row.hours || '');
    var flags = Array.isArray(row) ? String(row[4] || '') : String(row.flags || '');
    var rawLevel = Array.isArray(row) ? String(row[5] || '') : String(row.level || '');
    var floors = parseFloors(rawLevel, name);
    var dist = haversine(station.lat, station.lon, lat, lon);
    var brg = bearingDeg(station.lat, station.lon, lat, lon);
    var gate = flags.indexOf('k') >= 0 ? 'outside' : (flags.indexOf('g') >= 0 ? 'inside' : '');
    if (!gate && name) {
      if (name.indexOf('改札外') >= 0 || /outside\s+(?:ticket\s+)?gate/i.test(name)) gate = 'outside';
      else if (name.indexOf('改札内') >= 0 || /inside\s+(?:ticket\s+)?gate|paid\s+area/i.test(name)) gate = 'inside';
    }
    var is24h = hours === '24/7' || hours === '00:00-24:00';
    return {
      id: station.ja + ':' + idx + ':' + lat.toFixed(5) + ',' + lon.toFixed(5),
      lat: lat,
      lon: lon,
      name: name,
      hours: hours,
      flags: flags,
      rawLevel: rawLevel,
      floors: floors,
      dist: dist,
      bearing: brg,
      gateStatus: gate,
      is24h: is24h,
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

  /**
   * Group a station's toilets by explicit floor (top-down) plus an honest 'unknown' bucket.
   * Also ranks and returns `bestTarget` based on `currentFloorNum` (same floor -> fewest steps -> closest).
   */
  function groupByFloor(station, rows, curFloorNum) {
    var items = (rows || []).map(function (r, idx) { return unpackStationRow(station, r, idx); });
    var buckets = Object.create(null);
    var unknownItems = [];
    var knownCount = 0;

    items.forEach(function (it) {
      if (!it.floors.length) {
        unknownItems.push(it);
        return;
      }
      knownCount++;
      it.floors.forEach(function (fl) {
        if (!buckets[fl.label]) {
          buckets[fl.label] = {
            key: fl.label,
            num: fl.num,
            label: fl.label,
            items: []
          };
        }
        buckets[fl.label].items.push(it);
      });
    });

    var floors = Object.keys(buckets).map(function (k) {
      var b = buckets[k];
      b.items.sort(function (a, c) { return a.dist - c.dist; });
      b.stepDiff = curFloorNum != null ? floorStepDiff(curFloorNum, b.num) : null;
      return b;
    });
    // Top-down elevator order (highest floor at top, deepest basement at bottom)
    floors.sort(function (a, b) { return b.num - a.num; });

    unknownItems.sort(function (a, b) { return a.dist - b.dist; });
    var unknownBucket = unknownItems.length ? {
      key: 'unknown',
      num: null,
      label: '',
      items: unknownItems,
      stepDiff: null
    } : null;

    // Pick best recommended WC (prefer explicit floor; when currentFloorNum is set, heavily favor same floor / minimal steps)
    var bestTarget = null;
    var bestScore = Infinity;

    items.forEach(function (it) {
      if (it.floors.length) {
        // Choose the most convenient floor of this WC relative to curFloorNum
        var chosenFl = it.floors[0];
        var chosenDiff = null;
        if (curFloorNum != null) {
          var minAbs = Infinity;
          it.floors.forEach(function (fl) {
            var d = floorStepDiff(curFloorNum, fl.num);
            if (d != null && Math.abs(d) < minAbs) {
              minAbs = Math.abs(d);
              chosenFl = fl;
              chosenDiff = d;
            }
          });
        } else {
          // Without current floor, prefer 1F / B1F / 2F (typical concourse levels)
          var bestPref = Infinity;
          it.floors.forEach(function (fl) {
            var idx = floorToIndex(fl.num);
            var pref = idx != null ? Math.abs(idx) : 5;
            if (pref < bestPref) { bestPref = pref; chosenFl = fl; }
          });
        }
        var score = it.dist + (chosenDiff != null ? Math.abs(chosenDiff) * 500 : 0);
        // Light tie-break for dedicated station toilets over indoor shop toilets
        if (it.isIndoor) score += 25;
        if (score < bestScore) {
          bestScore = score;
          bestTarget = {
            item: it,
            floor: chosenFl,
            stepDiff: chosenDiff
          };
        }
      }
    });

    // If station has NO floor-tagged WCs at all, pick closest unknown WC honestly
    if (!bestTarget && unknownItems.length) {
      bestTarget = {
        item: unknownItems[0],
        floor: null,
        stepDiff: null
      };
    }

    return {
      floors: floors,
      unknown: unknownBucket,
      items: items,
      bestTarget: bestTarget,
      knownFloorCount: knownCount,
      totalCount: items.length
    };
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
    compassOn = false;
    compassAbsolute = false;
    heading = null;
    wasAligned = false;
  }

  function updateLiveCompass() {
    if (!liveRefs) return;
    var brg = liveRefs.bearing || 0;
    var liveHeading = compassOn && compassAbsolute && heading != null;
    var deg = liveHeading ? ((brg - heading + 360) % 360) : brg;
    var turn = liveHeading && loc() && loc().relativeTurn ? loc().relativeTurn(brg, heading) : null;
    var aligned = !!(turn && turn.state === 'ahead');

    if (liveRefs.arrow) liveRefs.arrow.style.transform = 'rotate(' + deg.toFixed(0) + 'deg)';
    if (liveRefs.rose) liveRefs.rose.style.transform = liveHeading ? ('rotate(' + ((-heading).toFixed(0)) + 'deg)') : 'rotate(0deg)';
    if (liveRefs.dial) {
      liveRefs.dial.classList.toggle('is-aligned', aligned);
      liveRefs.dial.classList.toggle('is-live', liveHeading);
    }
    if (liveRefs.topMarker) {
      liveRefs.topMarker.classList.toggle('is-aligned', aligned);
      liveRefs.topMarker.textContent = liveHeading ? ('▲ ' + nt('compassPhoneFront')) : ('▲ ' + mt('dirN') + ' (N)');
    }
    if (aligned && !wasAligned && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(35); } catch (e) {}
    }
    wasAligned = aligned;

    if (liveRefs.cue) {
      liveRefs.cue.className = 'emg-cue sf-cue';
      if (liveHeading && turn) {
        if (turn.state === 'ahead') {
          liveRefs.cue.classList.add('is-ahead');
          liveRefs.cue.textContent = '✅ ' + nt('compassAligned');
        } else if (turn.state === 'right') {
          liveRefs.cue.classList.add('is-turn');
          liveRefs.cue.textContent = '↪ ' + nt('compassTurnRight', { deg: turn.absDeg });
        } else if (turn.state === 'left') {
          liveRefs.cue.classList.add('is-turn');
          liveRefs.cue.textContent = '↩ ' + nt('compassTurnLeft', { deg: turn.absDeg });
        } else {
          liveRefs.cue.classList.add('is-back');
          liveRefs.cue.textContent = '🔄 ' + nt('compassTurnBack');
        }
      } else if (compassOn && !compassAbsolute && heading != null) {
        liveRefs.cue.classList.add('is-hint');
        liveRefs.cue.textContent = '⚠️ ' + nt('compassNoMag');
      } else {
        liveRefs.cue.classList.add('is-hint');
        liveRefs.cue.textContent = '🧭 ' + nt('compassMapNorthHint');
      }
    }
    if (liveRefs.dirLabel) {
      var dInfo = compassDir(brg);
      liveRefs.dirLabel.textContent = dInfo.arrow + ' ' + dInfo.label + ' (' + Math.round(brg) + '°)' + (liveHeading ? (' · ' + nt('compassOn')) : '');
    }
  }

  function stepBadgeInfo(stepDiff, curNum, targetLabel) {
    if (stepDiff == null || curNum == null) return null;
    var fromLbl = formatFloorNum(curNum);
    if (stepDiff === 0) {
      return {
        cls: 'is-same',
        text: '✅ ' + nt('sfSameFloor', { floor: targetLabel })
      };
    }
    var n = Math.abs(stepDiff);
    var nStr = Number.isInteger(n) ? String(n) : n.toFixed(1);
    if (stepDiff > 0) {
      return {
        cls: 'is-up',
        text: '⬆ ' + nt('sfGoUp', { n: nStr, from: fromLbl, to: targetLabel })
      };
    }
    return {
      cls: 'is-down',
      text: '⬇ ' + nt('sfGoDown', { n: nStr, from: fromLbl, to: targetLabel })
    };
  }

  function makeWcDisplayName(station, it) {
    if (it.name) return it.name;
    var dInfo = compassDir(it.bearing);
    return '🚻 WC · ' + station.ja + ' (' + dInfo.arrow + ' ' + dInfo.label + ')';
  }

  function appendWcBadges(container, it) {
    if (it.gateStatus === 'inside') {
      var gi = document.createElement('span'); gi.className = 'res-badge sf-b-gate';
      gi.textContent = '🎫 ' + nt('gateInsideShort'); container.appendChild(gi);
    } else if (it.gateStatus === 'outside') {
      var go = document.createElement('span'); go.className = 'res-badge sf-b-gate';
      go.textContent = '🚶 ' + nt('gateOutsideShort'); container.appendChild(go);
    }
    if (it.isWheelchair) {
      var bw = document.createElement('span'); bw.className = 'res-badge';
      bw.textContent = mt('badgeWheelchair'); container.appendChild(bw);
    }
    if (it.hasBaby) {
      var bb = document.createElement('span'); bb.className = 'res-badge';
      bb.textContent = '👶 ' + nt('careBaby'); container.appendChild(bb);
    }
    if (it.isOstomate) {
      var bo = document.createElement('span'); bo.className = 'res-badge';
      bo.textContent = '🏥 ' + nt('careOstomate'); container.appendChild(bo);
    }
    if (it.hasWashlet) {
      var bwl = document.createElement('span'); bwl.className = 'res-badge';
      bwl.textContent = '🚿 ' + nt('extraWashlet'); container.appendChild(bwl);
    } else if (it.hasSeated) {
      var bst = document.createElement('span'); bst.className = 'res-badge';
      bst.textContent = '🪑 ' + nt('extraSeated'); container.appendChild(bst);
    } else if (it.hasSquat) {
      var bsq = document.createElement('span'); bsq.className = 'res-badge';
      bsq.textContent = '⬇️ ' + nt('extraSquat'); container.appendChild(bsq);
    }
    if (it.isFree) {
      var bf = document.createElement('span'); bf.className = 'res-badge';
      bf.textContent = mt('badgeFree'); container.appendChild(bf);
    } else if (it.isPaid) {
      var bp = document.createElement('span'); bp.className = 'res-badge';
      bp.textContent = '💴 ' + nt('feePaid'); container.appendChild(bp);
    }
    if (it.is24h) {
      var b24 = document.createElement('span'); b24.className = 'res-badge';
      b24.textContent = mt('badge24h'); container.appendChild(b24);
    }
  }

  function renderPersonalNote(parent, it, station) {
    if (!window.WCFavorites || !WCFavorites.getPlaceNote) return;
    var note = WCFavorites.getPlaceNote(it.lat, it.lon);
    if (!note || (!note.text && (!note.tags || !note.tags.length))) return;
    var nb = document.createElement('div');
    nb.className = 'place-note-badge';
    var parts = [];
    if (note.tags && note.tags.length && WCFavorites.formatNoteTag) {
      parts.push(note.tags.map(function (tid) { return WCFavorites.formatNoteTag(tid); }).join(' · '));
    }
    if (note.text) parts.push(note.text);
    nb.textContent = '📝 ' + parts.join(' — ');
    parent.appendChild(nb);
  }

  function selectStationByJa(ja, fallbackStation) {
    var st = (stMod() && stMod().getByJaSync && stMod().getByJaSync(ja)) || fallbackStation || null;
    if (!st) return;
    activeStation = st;
    selectedFloorKey = null;
    aimedWcId = null;
    searchHits = [];
    render();
  }

  function render() {
    if (!el.body) return;
    liveRefs = null;
    el.body.textContent = '';

    // 1. Offline status badge
    var badgeRow = document.createElement('div');
    badgeRow.className = 'sf-top-badge';
    badgeRow.textContent = '📴 ' + nt('sfOfflineBadge');
    el.body.appendChild(badgeRow);

    // 2. Offline station search + quick major station chips
    var pickBox = document.createElement('div');
    pickBox.className = 'sf-picker';

    var inputWrap = document.createElement('div');
    inputWrap.className = 'sf-search-row';
    var inp = document.createElement('input');
    inp.type = 'search';
    inp.className = 'sf-search-input';
    inp.placeholder = nt('sfSearchPh');
    inp.value = searchQuery;
    inp.setAttribute('autocomplete', 'off');
    inp.setAttribute('aria-label', nt('sfSearchPh'));
    inputWrap.appendChild(inp);
    pickBox.appendChild(inputWrap);

    var sugList = document.createElement('div');
    sugList.className = 'sf-sug-list';
    sugList.hidden = !searchHits.length;

    function fillSuggestions(hits) {
      sugList.textContent = '';
      sugList.hidden = !hits.length;
      hits.forEach(function (h) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'sf-sug-item';
        var stCount = (floorData && floorData.stations && floorData.stations[h.ja]) ? floorData.stations[h.ja].length : 0;
        b.textContent = '🚉 ' + h.title + (stCount ? (' · ' + nt('sfWcCount', { n: stCount })) : '');
        b.addEventListener('click', function () {
          searchQuery = '';
          selectStationByJa(h.ja, { lat: h.lat, lon: h.lon, ja: h.ja, en: h.en || '', kana: h.kana || '' });
        });
        sugList.appendChild(b);
      });
    }
    fillSuggestions(searchHits);

    inp.addEventListener('input', function () {
      searchQuery = inp.value;
      var q = searchQuery.trim();
      if (q.length < 2) {
        searchHits = [];
        fillSuggestions([]);
        return;
      }
      if (stMod() && stMod().search) {
        stMod().search(q, 6).then(function (hits) {
          if (inp.value.trim() !== q) return;
          searchHits = hits || [];
          fillSuggestions(searchHits);
        });
      }
    });
    pickBox.appendChild(sugList);

    var chips = document.createElement('div');
    chips.className = 'sf-quick-chips';
    QUICK_STATIONS.forEach(function (qst) {
      var cb = document.createElement('button');
      cb.type = 'button';
      var isAct = activeStation && activeStation.ja === qst.ja;
      cb.className = 'sort-chip' + (isAct ? ' active' : '');
      cb.textContent = qst.ja;
      cb.addEventListener('click', function () {
        searchQuery = '';
        if (stMod() && stMod().load) {
          stMod().load().then(function () { selectStationByJa(qst.ja); });
        } else {
          selectStationByJa(qst.ja);
        }
      });
      chips.appendChild(cb);
    });
    pickBox.appendChild(chips);
    el.body.appendChild(pickBox);

    if (!activeStation) return;

    var rawRows = (floorData && floorData.stations && floorData.stations[activeStation.ja]) || [];
    var grouped = groupByFloor(activeStation, rawRows, currentFloorNum);

    // 3. Active station header & summary of floors with toilets
    var stHead = document.createElement('div');
    stHead.className = 'sf-station-head';
    var stTitle = document.createElement('h3');
    stTitle.className = 'sf-station-name';
    stTitle.textContent = '🚉 ' + activeStation.ja + (activeStation.en ? (' · ' + activeStation.en.replace(/\s+Station$/i, '')) : '');
    stHead.appendChild(stTitle);

    var flSummary = document.createElement('div');
    flSummary.className = 'sf-floor-summary';
    if (grouped.floors.length) {
      var labels = grouped.floors.map(function (f) { return f.label; }).join(' · ');
      flSummary.textContent = '🏢 ' + nt('sfFloorsAvailable', { floors: labels });
    } else if (grouped.totalCount > 0) {
      flSummary.classList.add('is-muted');
      flSummary.textContent = 'ℹ️ ' + nt('sfNoFloorTags', { n: grouped.totalCount });
    } else {
      flSummary.classList.add('is-muted');
      flSummary.textContent = 'ℹ️ ' + nt('sfNoDataStation');
    }
    stHead.appendChild(flSummary);
    el.body.appendChild(stHead);

    // 4. Current floor selector ("Bạn đang ở tầng mấy?")
    if (grouped.floors.length) {
      var curBox = document.createElement('div');
      curBox.className = 'sf-cur-floor';
      var curLbl = document.createElement('div');
      curLbl.className = 'sf-sec-label';
      curLbl.textContent = '📍 ' + nt('sfCurFloorLabel');
      curBox.appendChild(curLbl);

      var floorNumsSet = Object.create(null);
      COMMON_FLOORS.forEach(function (n) { floorNumsSet[n] = true; });
      grouped.floors.forEach(function (f) {
        if (Number.isInteger(f.num) && f.num >= -5 && f.num <= 12) floorNumsSet[f.num] = true;
      });
      var floorOpts = Object.keys(floorNumsSet).map(Number).sort(function (a, b) { return a - b; });

      var curPills = document.createElement('div');
      curPills.className = 'sf-floor-pills';

      var allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'sort-chip' + (currentFloorNum == null ? ' active' : '');
      allBtn.textContent = nt('sfAllFloors');
      allBtn.addEventListener('click', function () {
        currentFloorNum = null;
        selectedFloorKey = null;
        aimedWcId = null;
        render();
      });
      curPills.appendChild(allBtn);

      floorOpts.forEach(function (fn) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'sort-chip' + (currentFloorNum === fn ? ' active' : '');
        var hasWcOnFloor = grouped.floors.some(function (f) { return f.num === fn; });
        b.textContent = formatFloorNum(fn) + (hasWcOnFloor ? ' 🚻' : '');
        b.addEventListener('click', function () {
          currentFloorNum = fn;
          selectedFloorKey = null;
          aimedWcId = null;
          render();
        });
        curPills.appendChild(b);
      });
      curBox.appendChild(curPills);
      el.body.appendChild(curBox);
    }

    // 5. 3D Best / Aimed WC Guidance Card (Floor + Up/Down + Offline Magnetic Compass)
    var targetObj = grouped.bestTarget;
    if (aimedWcId) {
      for (var ti = 0; ti < grouped.items.length; ti++) {
        if (grouped.items[ti].id === aimedWcId) {
          var tIt = grouped.items[ti];
          var tFl = tIt.floors.length ? tIt.floors[0] : null;
          if (tIt.floors.length > 1 && currentFloorNum != null) {
            var mAbs = Infinity;
            tIt.floors.forEach(function (fl) {
              var d = floorStepDiff(currentFloorNum, fl.num);
              if (d != null && Math.abs(d) < mAbs) { mAbs = Math.abs(d); tFl = fl; }
            });
          }
          targetObj = {
            item: tIt,
            floor: tFl,
            stepDiff: (tFl && currentFloorNum != null) ? floorStepDiff(currentFloorNum, tFl.num) : null
          };
          break;
        }
      }
    }

    if (targetObj && targetObj.item) {
      var tItem = targetObj.item;
      var card = document.createElement('section');
      card.className = 'sf-best-card';

      var cardTop = document.createElement('div');
      cardTop.className = 'sf-best-top';

      var floorHero = document.createElement('div');
      floorHero.className = 'sf-floor-hero' + (targetObj.floor ? '' : ' is-unknown');
      floorHero.textContent = targetObj.floor
        ? ('🏢 ' + nt('sfTargetFloor', { floor: targetObj.floor.label }))
        : ('❓ ' + nt('sfUnknownFloor'));
      cardTop.appendChild(floorHero);

      var bestTag = document.createElement('span');
      bestTag.className = 'sf-best-tag';
      bestTag.textContent = aimedWcId ? ('🎯 ' + nt('sfAiming')) : ('⭐ ' + nt('sfBestBadge'));
      cardTop.appendChild(bestTag);
      card.appendChild(cardTop);

      // Vertical direction banner (Up X floors / Down X floors / Same floor)
      if (targetObj.floor && currentFloorNum != null) {
        var stepInfo = stepBadgeInfo(targetObj.stepDiff, currentFloorNum, targetObj.floor.label);
        if (stepInfo) {
          var vBanner = document.createElement('div');
          vBanner.className = 'sf-vert-banner ' + stepInfo.cls;
          vBanner.textContent = stepInfo.text;
          card.appendChild(vBanner);
        }
      }

      var tName = document.createElement('div');
      tName.className = 'sf-target-name';
      tName.textContent = makeWcDisplayName(activeStation, tItem);
      card.appendChild(tName);

      var dInfo = compassDir(tItem.bearing);
      var tMeta = document.createElement('div');
      tMeta.className = 'sf-target-dist';
      tMeta.textContent = dInfo.arrow + ' ' + nt('sfFromCenter', { dist: fmtDist(tItem.dist), dir: dInfo.label });
      card.appendChild(tMeta);

      var tBadges = document.createElement('div');
      tBadges.className = 'sf-badges';
      if (tItem.floors.length > 1) {
        var multiB = document.createElement('span'); multiB.className = 'res-badge';
        multiB.textContent = '🏢 ' + tItem.floors.map(function (f) { return f.label; }).join('·');
        tBadges.appendChild(multiB);
      }
      appendWcBadges(tBadges, tItem);
      if (tBadges.childNodes.length) card.appendChild(tBadges);

      renderPersonalNote(card, tItem, activeStation);

      // Compact Offline Magnetic Compass (no internet / no GPS required)
      var cmpWrap = document.createElement('div');
      cmpWrap.className = 'sf-compass-box';

      var dialCol = document.createElement('div');
      dialCol.className = 'sf-dial-col';

      var topMk = document.createElement('div');
      topMk.className = 'emg-top-marker sf-top-mk';
      dialCol.appendChild(topMk);

      var dial = document.createElement('div');
      dial.className = 'emg-dial sf-dial';
      var notch = document.createElement('div');
      notch.className = 'emg-notch';
      notch.setAttribute('aria-hidden', 'true');
      dial.appendChild(notch);

      var rose = document.createElement('div');
      rose.className = 'emg-rose';
      rose.setAttribute('aria-hidden', 'true');
      [['n', 'N'], ['e', 'E'], ['s', 'S'], ['w', 'W']].forEach(function (pair) {
        var sp = document.createElement('span');
        sp.className = 'emg-cardinal emg-c-' + pair[0];
        sp.textContent = pair[1];
        rose.appendChild(sp);
      });
      dial.appendChild(rose);

      var arrow = document.createElement('div');
      arrow.className = 'emg-arrow sf-arrow';
      arrow.textContent = '⬆';
      dial.appendChild(arrow);
      dialCol.appendChild(dial);
      cmpWrap.appendChild(dialCol);

      var cmpInfo = document.createElement('div');
      cmpInfo.className = 'sf-cmp-info';

      var cue = document.createElement('div');
      cue.className = 'emg-cue sf-cue';
      cue.setAttribute('role', 'status');
      cmpInfo.appendChild(cue);

      var dirLbl = document.createElement('div');
      dirLbl.className = 'sf-dir-lbl';
      cmpInfo.appendChild(dirLbl);

      if (loc() && loc().startCompass && typeof window !== 'undefined' && typeof window.DeviceOrientationEvent !== 'undefined') {
        var cmpBtn = document.createElement('button');
        cmpBtn.type = 'button';
        cmpBtn.className = 'btn ' + (compassOn ? 'btn-solid' : 'btn-line') + ' sf-cmp-btn';
        cmpBtn.textContent = '🧭 ' + nt(compassOn ? 'compassOn' : 'compassBtn');
        cmpBtn.addEventListener('click', function () {
          if (compassOn) {
            stopCompass();
            render();
            return;
          }
          loc().startCompass(function (h, info) {
            heading = h;
            compassAbsolute = !!(info && info.absolute);
            updateLiveCompass();
          }).then(function () {
            compassOn = true;
            render();
          }).catch(function () {
            if (opts && opts.toast) opts.toast(nt('compassNoSensor'));
          });
        });
        cmpInfo.appendChild(cmpBtn);
      }

      var caveat = document.createElement('p');
      caveat.className = 'sf-caveat';
      caveat.textContent = '⚠️ ' + nt('sfMagCaveat');
      cmpInfo.appendChild(caveat);

      cmpWrap.appendChild(cmpInfo);
      card.appendChild(cmpWrap);

      liveRefs = {
        arrow: arrow,
        rose: rose,
        dial: dial,
        topMarker: topMk,
        cue: cue,
        dirLabel: dirLbl,
        bearing: tItem.bearing
      };
      updateLiveCompass();
      el.body.appendChild(card);
    }

    // 6. Elevator-style Floor Directory (shows every floor that has toilets)
    var allBuckets = grouped.floors.slice();
    if (grouped.unknown) allBuckets.push(grouped.unknown);

    if (allBuckets.length) {
      var dirSec = document.createElement('section');
      dirSec.className = 'sf-dir-sec';

      var dirHead = document.createElement('h4');
      dirHead.className = 'sf-sec-label';
      dirHead.textContent = '🗂️ ' + nt('sfFloorDirTitle', { known: grouped.knownFloorCount, total: grouped.totalCount });
      dirSec.appendChild(dirHead);

      // Default expanded floor: if none selected, expand the floor of the recommended target
      var activeKey = selectedFloorKey;
      if (!activeKey && targetObj) {
        activeKey = targetObj.floor ? targetObj.floor.label : 'unknown';
      }

      var dirList = document.createElement('div');
      dirList.className = 'sf-floor-dir';

      allBuckets.forEach(function (bucket) {
        var isOpen = activeKey === bucket.key;
        var rowWrap = document.createElement('div');
        rowWrap.className = 'sf-floor-group' + (isOpen ? ' is-open' : '');

        var rowBtn = document.createElement('button');
        rowBtn.type = 'button';
        rowBtn.className = 'sf-floor-row';
        rowBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');

        var flTag = document.createElement('span');
        flTag.className = 'sf-fl-badge' + (bucket.key === 'unknown' ? ' is-unknown' : '');
        flTag.textContent = bucket.key === 'unknown' ? '❓' : bucket.label;
        rowBtn.appendChild(flTag);

        var mid = document.createElement('span');
        mid.className = 'sf-fl-mid';
        var titleSpan = document.createElement('strong');
        titleSpan.textContent = bucket.key === 'unknown'
          ? nt('sfUnknownFloor')
          : nt('sfTargetFloor', { floor: bucket.label });
        mid.appendChild(titleSpan);

        var subSpan = document.createElement('span');
        subSpan.className = 'sf-fl-sub';
        var icons = [];
        if (bucket.items.some(function (x) { return x.gateStatus === 'inside'; })) icons.push('🎫');
        if (bucket.items.some(function (x) { return x.isWheelchair; })) icons.push('♿');
        if (bucket.items.some(function (x) { return x.hasBaby; })) icons.push('👶');
        if (bucket.items.some(function (x) { return x.isOstomate; })) icons.push('🏥');
        if (bucket.items.some(function (x) { return x.hasWashlet; })) icons.push('🚿');
        subSpan.textContent = nt('sfWcCount', { n: bucket.items.length }) + (icons.length ? (' · ' + icons.join(' ')) : '');
        mid.appendChild(subSpan);
        rowBtn.appendChild(mid);

        if (bucket.num != null && currentFloorNum != null) {
          var sd = floorStepDiff(currentFloorNum, bucket.num);
          var deltaPill = document.createElement('span');
          deltaPill.className = 'sf-delta-pill ' + (sd === 0 ? 'is-same' : (sd > 0 ? 'is-up' : 'is-down'));
          var absD = Math.abs(sd);
          var dStr = Number.isInteger(absD) ? String(absD) : absD.toFixed(1);
          deltaPill.textContent = sd === 0 ? '✅' : (sd > 0 ? ('⬆ +' + dStr) : ('⬇ -' + dStr));
          rowBtn.appendChild(deltaPill);
        }

        var chev = document.createElement('span');
        chev.className = 'sf-chev';
        chev.textContent = isOpen ? '▴' : '▾';
        rowBtn.appendChild(chev);

        rowBtn.addEventListener('click', function () {
          selectedFloorKey = isOpen ? '__none__' : bucket.key;
          render();
        });
        rowWrap.appendChild(rowBtn);

        if (isOpen) {
          var ul = document.createElement('ul');
          ul.className = 'sf-wc-list';
          bucket.items.forEach(function (it) {
            var li = document.createElement('li');
            li.className = 'sf-wc-item' + (targetObj && targetObj.item && targetObj.item.id === it.id ? ' is-aimed' : '');

            var head = document.createElement('div');
            head.className = 'sf-wc-head';
            var nm = document.createElement('strong');
            nm.textContent = makeWcDisplayName(activeStation, it);
            head.appendChild(nm);

            var di = compassDir(it.bearing);
            var ds = document.createElement('span');
            ds.className = 'sf-wc-dist';
            ds.textContent = di.arrow + ' ' + fmtDist(it.dist);
            head.appendChild(ds);
            li.appendChild(head);

            var bdg = document.createElement('div');
            bdg.className = 'sf-badges';
            appendWcBadges(bdg, it);
            if (it.hours && !it.is24h) {
              var hr = document.createElement('span'); hr.className = 'res-badge';
              hr.textContent = '🕒 ' + it.hours; bdg.appendChild(hr);
            }
            if (bdg.childNodes.length) li.appendChild(bdg);

            renderPersonalNote(li, it, activeStation);

            var actRow = document.createElement('div');
            actRow.className = 'sf-wc-actions';
            var aimBtn = document.createElement('button');
            aimBtn.type = 'button';
            var isAimed = targetObj && targetObj.item && targetObj.item.id === it.id;
            aimBtn.className = 'btn ' + (isAimed ? 'btn-solid' : 'btn-line') + ' sf-aim-btn';
            aimBtn.textContent = isAimed ? ('🎯 ' + nt('sfAiming')) : ('🧭 ' + nt('sfAimHere'));
            aimBtn.addEventListener('click', function () {
              aimedWcId = it.id;
              render();
              if (el.body) el.body.scrollTop = 0;
            });
            actRow.appendChild(aimBtn);

            if (window.WCFavorites && WCFavorites.openNoteDialog) {
              var hasNote = !!(WCFavorites.getPlaceNote && WCFavorites.getPlaceNote(it.lat, it.lon));
              var noteBtn = document.createElement('button');
              noteBtn.type = 'button';
              noteBtn.className = 'res-mini-btn' + (hasNote ? ' has-note' : '');
              noteBtn.textContent = '📝';
              noteBtn.title = (opts && opts.trSection && opts.trSection('personal', 'noteBtn')) || 'Note';
              noteBtn.setAttribute('aria-label', noteBtn.title);
              noteBtn.addEventListener('click', function () {
                WCFavorites.openNoteDialog({
                  lat: it.lat,
                  lon: it.lon,
                  name: makeWcDisplayName(activeStation, it) + (bucket.num != null ? (' (' + bucket.label + ')') : '')
                }, function () { render(); });
              });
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
      el.body.appendChild(dirSec);
    }

    // 7. Offline Japanese Ask-Floor Phrase + Station Floor Survival Tips
    var helpBox = document.createElement('section');
    helpBox.className = 'sf-help-box';

    var askRow = document.createElement('div');
    askRow.className = 'sf-ask-row';

    var speakBtn = document.createElement('button');
    speakBtn.type = 'button';
    speakBtn.className = 'btn btn-line';
    speakBtn.textContent = '🔊 ' + nt('sfAskFloorSpeak');
    speakBtn.addEventListener('click', function () {
      if (window.WCSpeech && WCSpeech.say) WCSpeech.say(ASK_FLOOR_CARD.ja);
    });
    askRow.appendChild(speakBtn);

    var cardBtn = document.createElement('button');
    cardBtn.type = 'button';
    cardBtn.className = 'btn btn-solid';
    cardBtn.textContent = '📺 ' + nt('sfAskFloorCard');
    cardBtn.addEventListener('click', function () {
      close();
      if (window.WCSpeech && WCSpeech.showCard) {
        WCSpeech.showCard(ASK_FLOOR_CARD.ja, ASK_FLOOR_CARD.ro, nt('sfAskFloorMeaning'));
      }
    });
    askRow.appendChild(cardBtn);
    helpBox.appendChild(askRow);

    var tipsFold = document.createElement('details');
    tipsFold.className = 'sf-tips-fold';
    var tipsSum = document.createElement('summary');
    tipsSum.textContent = '💡 ' + nt('sfTipsTitle');
    tipsFold.appendChild(tipsSum);
    var tipsList = document.createElement('div');
    tipsList.className = 'sf-tips-body';
    String(nt('sfTipsBody')).split('\n').forEach(function (line) {
      if (!line.trim()) return;
      var p = document.createElement('p');
      p.textContent = line.trim();
      tipsList.appendChild(p);
    });
    tipsFold.appendChild(tipsList);
    helpBox.appendChild(tipsFold);

    el.body.appendChild(helpBox);
  }

  var lastOriginKey = '';

  function open(initialStationJa) {
    if (!el.sheet || !el.body) return;
    if (el.title) el.title.textContent = '🏢 ' + nt('sfTitle');
    if (el.closeBtn) el.closeBtn.textContent = mt('mapClose');

    el.body.textContent = '';
    var ld = document.createElement('p');
    ld.className = 'emg-status';
    ld.textContent = (opts && opts.trCore && opts.trCore('loadingGeneric')) || 'Loading…';
    el.body.appendChild(ld);

    if (typeof el.sheet.showModal === 'function') {
      if (!el.sheet.open) el.sheet.showModal();
    } else {
      el.sheet.setAttribute('open', '');
    }

    var stLoad = (stMod() && stMod().load) ? stMod().load() : Promise.resolve([]);
    Promise.all([stLoad, loadData()]).then(function () {
      if (initialStationJa && stMod() && stMod().getByJaSync) {
        var found = stMod().getByJaSync(initialStationJa);
        if (found) {
          activeStation = found;
          selectedFloorKey = null;
          aimedWcId = null;
        }
      } else if (opts && opts.getActiveOrigin && stMod() && stMod().findNearestSync) {
        var org = opts.getActiveOrigin();
        if (org && isFinite(org.lat) && isFinite(org.lon)) {
          var oKey = org.lat.toFixed(4) + ',' + org.lon.toFixed(4);
          if (!activeStation || oKey !== lastOriginKey) {
            lastOriginKey = oKey;
            var nearSt = stMod().findNearestSync(org.lat, org.lon, 900);
            if (nearSt) {
              activeStation = nearSt;
              selectedFloorKey = null;
              aimedWcId = null;
            }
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
    if (typeof el.sheet.close === 'function') {
      if (el.sheet.open) el.sheet.close();
    } else {
      el.sheet.removeAttribute('open');
    }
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
    open: open,
    close: close,
    onLanguageChange: applyI18n,
    loadData: loadData,
    setData: setData,
    parseFloors: parseFloors,
    floorStepDiff: floorStepDiff,
    formatFloorNum: formatFloorNum,
    groupByFloor: groupByFloor,
    QUICK_STATIONS: QUICK_STATIONS,
    ASK_FLOOR_CARD: ASK_FLOOR_CARD
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCStationFloors = api;
})(typeof window !== 'undefined' ? window : globalThis);

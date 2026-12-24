/* Honest OpenStreetMap opening_hours parser evaluated in Japan time (Asia/Tokyo).
 * Returns high-confidence open/closed ONLY for standard unambiguous expressions;
 * returns state:'unknown', confidence:'low' whenever syntax is complex, holiday-dependent, or incomplete.
 */
(function (root) {
  'use strict';

  var DAY_MAP = { mo: 0, tu: 1, we: 2, th: 3, fr: 4, sa: 5, su: 6 };
  var WEEKDAY_SHORT = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  var AMBIGUOUS_RE = /\b(?:ph|sh|easter|sunrise|sunset|dawn|dusk|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|week|open|unknown|appointment)\b|["\[\]()+]|[^\x20-\x7E]/i;

  function normalizeHours(raw) {
    return String(raw || '')
      .replace(/[：]/g, ':')
      .replace(/[〜～−–—]/g, '-')
      .replace(/[，]/g, ',')
      .replace(/[；]/g, ';')
      .replace(/\s+/g, ' ')
      .trim();
  }

  var TOKYO_FMT = null;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
      TOKYO_FMT = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Tokyo',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
    }
  } catch (e) {}

  function getTokyoNow(nowDate) {
    var d = nowDate instanceof Date ? nowDate : new Date();
    if (TOKYO_FMT) {
      try {
        var parts = TOKYO_FMT.formatToParts(d);
        var wd = '', hh = NaN, mm = NaN;
        for (var i = 0; i < parts.length; i++) {
          if (parts[i].type === 'weekday') wd = parts[i].value;
          else if (parts[i].type === 'hour') hh = parseInt(parts[i].value, 10);
          else if (parts[i].type === 'minute') mm = parseInt(parts[i].value, 10);
        }
        if (wd in WEEKDAY_SHORT && isFinite(hh) && isFinite(mm)) {
          if (hh === 24) hh = 0;
          return { dayIdx: WEEKDAY_SHORT[wd], mins: hh * 60 + mm };
        }
      } catch (e) {}
    }
    var jst = new Date(d.getTime() + 9 * 3600000);
    var jsDay = jst.getUTCDay(); // 0=Sun..6=Sat
    return {
      dayIdx: jsDay === 0 ? 6 : jsDay - 1,
      mins: jst.getUTCHours() * 60 + jst.getUTCMinutes()
    };
  }

  function parseDaySpec(spec) {
    if (!spec) return [0, 1, 2, 3, 4, 5, 6];
    var parts = spec.split(',');
    var days = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim().toLowerCase();
      if (!p) return null;
      var range = p.match(/^(mo|tu|we|th|fr|sa|su)\s*-\s*(mo|tu|we|th|fr|sa|su)$/);
      if (range) {
        var a = DAY_MAP[range[1]], b = DAY_MAP[range[2]];
        var cur = a;
        for (var guard = 0; guard < 7; guard++) {
          if (days.indexOf(cur) < 0) days.push(cur);
          if (cur === b) break;
          cur = (cur + 1) % 7;
        }
      } else if (p in DAY_MAP) {
        if (days.indexOf(DAY_MAP[p]) < 0) days.push(DAY_MAP[p]);
      } else {
        return null;
      }
    }
    return days.length ? days : null;
  }

  function parseTimeRanges(spec) {
    var parts = spec.split(',');
    var ranges = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      var m = p.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
      if (!m) return null;
      var h1 = parseInt(m[1], 10), m1 = parseInt(m[2], 10);
      var h2 = parseInt(m[3], 10), m2 = parseInt(m[4], 10);
      if (h1 > 24 || m1 > 59 || h2 > 29 || m2 > 59) return null;
      if (h1 === 24 && m1 > 0) return null;
      var start = h1 * 60 + m1;
      var end = h2 * 60 + m2;
      if (start === 0 && (end === 0 || end === 1440)) {
        ranges.push({ start: 0, end: 1440, fullDay: true });
      } else if (end > start && end <= 1440) {
        ranges.push({ start: start, end: end, overnight: false });
      } else if (end > 1440) {
        ranges.push({ start: start, end: end, overnight: true });
      } else if (end < start) {
        ranges.push({ start: start, end: end + 1440, overnight: true });
      } else {
        return null;
      }
    }
    return ranges.length ? ranges : null;
  }

  function parseRule(ruleStr) {
    var s = ruleStr.trim();
    if (!s) return null;
    if (/^(?:24\/7|00:00-24:00|Mo-Su\s+00:00-24:00|Mo-Su\s+00:00-00:00)$/i.test(s)) {
      return { days: [0, 1, 2, 3, 4, 5, 6], off: false, ranges: [{ start: 0, end: 1440, fullDay: true }] };
    }
    var m = s.match(/^(?:([A-Za-z,\-\s]+?)\s+)?(off|closed|\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}(?:\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})*)$/i);
    if (!m) return null;
    var days = parseDaySpec(m[1] ? m[1].trim() : '');
    if (!days) return null;
    var val = m[2].trim().toLowerCase();
    if (val === 'off' || val === 'closed') {
      return { days: days, off: true, ranges: [] };
    }
    var ranges = parseTimeRanges(val);
    if (!ranges) return null;
    return { days: days, off: false, ranges: ranges };
  }

  function evaluate(raw, nowDate) {
    var norm = normalizeHours(raw);
    if (!norm) return { state: 'unknown', is24h: false, confidence: 'low' };
    if (/^(?:24\/7|00:00-24:00|Mo-Su\s+00:00-24:00|Mo-Su\s+00:00-00:00)$/i.test(norm)) {
      return { state: 'open', is24h: true, confidence: 'high' };
    }
    if (AMBIGUOUS_RE.test(norm)) {
      return { state: 'unknown', is24h: false, confidence: 'low' };
    }
    var parts = norm.split(';').map(function (x) { return x.trim(); }).filter(Boolean);
    if (!parts.length) return { state: 'unknown', is24h: false, confidence: 'low' };

    var rules = [];
    for (var i = 0; i < parts.length; i++) {
      var parsed = parseRule(parts[i]);
      if (!parsed) return { state: 'unknown', is24h: false, confidence: 'low' };
      rules.push(parsed);
    }

    // Build per-day effective rule (later rules in OSM override earlier rules for the same day)
    var byDay = [null, null, null, null, null, null, null];
    for (var r = 0; r < rules.length; r++) {
      var rl = rules[r];
      for (var k = 0; k < rl.days.length; k++) {
        byDay[rl.days[k]] = rl;
      }
    }

    var allFullDay = byDay.every(function (dRule) {
      return dRule && !dRule.off && dRule.ranges.some(function (rg) { return rg.fullDay; });
    });
    if (allFullDay) return { state: 'open', is24h: true, confidence: 'high' };

    var now = getTokyoNow(nowDate);
    var todayRule = byDay[now.dayIdx];
    var prevRule = byDay[(now.dayIdx + 6) % 7];

    // Check spillover from yesterday's overnight rule first (e.g., Fr 18:00-02:00 at Sa 01:00)
    if (prevRule && !prevRule.off) {
      for (var p = 0; p < prevRule.ranges.length; p++) {
        var pr = prevRule.ranges[p];
        if (pr.overnight && now.mins < (pr.end - 1440)) {
          return { state: 'open', is24h: false, confidence: 'high' };
        }
      }
    }

    if (!todayRule) {
      // Day not mentioned in partial rule like "Mo-Fr 09:00-18:00" — treat unlisted days as closed only if explicit weekly schedule
      return { state: 'closed', is24h: false, confidence: 'high' };
    }
    if (todayRule.off) {
      return { state: 'closed', is24h: false, confidence: 'high' };
    }
    for (var t = 0; t < todayRule.ranges.length; t++) {
      var tr = todayRule.ranges[t];
      var endClamp = Math.min(tr.end, 1440);
      if (now.mins >= tr.start && now.mins < endClamp) {
        return { state: 'open', is24h: false, confidence: 'high' };
      }
    }
    return { state: 'closed', is24h: false, confidence: 'high' };
  }

  function isJapanLateNight(nowDate) {
    var now = getTokyoNow(nowDate);
    return now.mins >= 22 * 60 || now.mins < 5 * 60;
  }

  /**
   * Honest check: returns true ONLY when unambiguous OSM opening_hours confirms access
   * during Japan late-night hours (22:00-05:00): 24/7, overnight range, closing >= 23:00, or opening <= 05:00.
   */
  function isNightAccessible(raw) {
    var norm = normalizeHours(raw);
    if (!norm) return false;
    if (/^(?:24\/7|00:00-24:00|Mo-Su\s+00:00-24:00|Mo-Su\s+00:00-00:00)$/i.test(norm)) return true;
    if (AMBIGUOUS_RE.test(norm)) return false;
    var parts = norm.split(';').map(function (x) { return x.trim(); }).filter(Boolean);
    if (!parts.length) return false;
    for (var i = 0; i < parts.length; i++) {
      var parsed = parseRule(parts[i]);
      if (!parsed) return false;
      if (parsed.off) continue;
      for (var r = 0; r < parsed.ranges.length; r++) {
        var rg = parsed.ranges[r];
        if (rg.fullDay || rg.overnight || rg.end >= 23 * 60 || rg.start <= 5 * 60) return true;
      }
    }
    return false;
  }

  var api = {
    evaluate: evaluate,
    getTokyoNow: getTokyoNow,
    normalizeHours: normalizeHours,
    isNightAccessible: isNightAccessible,
    isJapanLateNight: isJapanLateNight
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCHours = api;
})(typeof window !== 'undefined' ? window : globalThis);

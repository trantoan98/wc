/* 100% offline Japanese train station index search (Kanji, Hiragana, Katakana, Romaji, English with macron normalization) */
(function (root) {
  'use strict';

  var loadPromise = null;
  var indexed = null;

  function normLatin(s) {
    return String(s || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[‐‑‒–—−ー－]/g, '-')
      .replace(/['’`]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function kataToHira(s) {
    return String(s || '').replace(/[\u30A1-\u30F6]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0x60);
    });
  }

  function buildIndex(rows) {
    return (rows || []).map(function (r) {
      var ja = String(r[2] || '');
      var en = String(r[3] || '');
      var kana = kataToHira(String(r[4] || ''));
      var enNorm = normLatin(en);
      var enBase = enNorm.replace(/\s+station$/i, '').replace(/[- ]+/g, '');
      var jaBase = ja.replace(/駅$/, '');
      var kanaBase = kana.replace(/えき$/, '');
      return {
        lat: Number(r[0]),
        lon: Number(r[1]),
        ja: ja,
        en: en,
        kana: kana,
        jaBase: jaBase,
        kanaBase: kanaBase,
        enNorm: enNorm,
        enBase: enBase
      };
    });
  }

  function setData(rows) {
    indexed = buildIndex(rows);
    loadPromise = Promise.resolve(indexed);
  }

  function load() {
    if (indexed) return Promise.resolve(indexed);
    if (loadPromise) return loadPromise;
    if (typeof fetch !== 'function') return Promise.resolve([]);
    loadPromise = fetch('data/stations.json')
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        indexed = buildIndex(d && d.items ? d.items : []);
        return indexed;
      })
      .catch(function () {
        loadPromise = null;
        return [];
      });
    return loadPromise;
  }

  function searchSync(raw, limit) {
    if (!indexed || !indexed.length) return [];
    var q = String(raw || '').trim();
    if (!q || (q.length < 2 && !/[\u4E00-\u9FFF]/.test(q))) return [];
    var qNorm = normLatin(q);
    var qCompact = qNorm.replace(/\b(station|eki|st)\b/g, '').replace(/[- ]+/g, '');
    var qHira = kataToHira(q).replace(/\s+/g, '');
    var qHiraBase = qHira.replace(/えき$/, '');
    var qJaBase = q.replace(/\s+/g, '').replace(/駅$/, '');

    var jp = (typeof window !== 'undefined' && window.WCJpAddr) || (typeof root !== 'undefined' && root.WCJpAddr);
    var rawRoma = (jp && jp.romajiToHira && /^[a-z0-9\s\-']+$/i.test(qNorm)) ? jp.romajiToHira(qNorm) : '';
    var romaHira = rawRoma ? String(rawRoma).replace(/えき$/, '') : '';
    var rawHiraRoma = (jp && jp.hiraToRomaji && /[\u3040-\u309F]/.test(qHira)) ? jp.hiraToRomaji(qHiraBase) : '';
    var hiraRoma = rawHiraRoma ? normLatin(rawHiraRoma).replace(/[- ]+/g, '') : '';

    var hits = [];
    for (var i = 0; i < indexed.length; i++) {
      var st = indexed[i];
      var sc = 0;
      if (st.ja === q || st.jaBase === qJaBase) sc = 100;
      else if (st.enNorm === qNorm || (qCompact.length >= 2 && st.enBase === qCompact)) sc = 96;
      else if (st.kana && (st.kana === qHira || (qHiraBase.length >= 2 && st.kanaBase === qHiraBase))) sc = 95;
      else if (romaHira.length >= 2 && st.kanaBase && st.kanaBase === romaHira) sc = 92;
      else if (hiraRoma.length >= 2 && st.enBase && st.enBase === hiraRoma) sc = 90;
      else if (qJaBase.length >= 2 && st.jaBase.indexOf(qJaBase) === 0) sc = 82;
      else if (qCompact.length >= 2 && st.enBase.indexOf(qCompact) === 0) sc = 78;
      else if (qHiraBase.length >= 2 && st.kanaBase && st.kanaBase.indexOf(qHiraBase) === 0) sc = 76;
      else if (romaHira.length >= 2 && st.kanaBase && st.kanaBase.indexOf(romaHira) === 0) sc = 72;
      else if (qCompact.length >= 3 && st.enBase.indexOf(qCompact) > 0) sc = 60;
      else if (qJaBase.length >= 2 && st.ja.indexOf(qJaBase) > 0) sc = 58;
      if (sc > 0) {
        // Tie-break by prominence (earlier index in stations.json = higher Wikidata sitelinks)
        hits.push({
          lat: st.lat,
          lon: st.lon,
          ja: st.ja,
          en: st.en,
          kana: st.kana,
          title: st.ja + (st.en ? (' (' + st.en.replace(/\s+Station$/i, '') + ')') : ''),
          sub: st.en + (st.kana ? (' · ' + st.kana) : ''),
          source: 'station',
          isStation: true,
          importance: 0.85,
          _sc: sc * 10000 - i
        });
      }
    }
    hits.sort(function (a, b) { return b._sc - a._sc; });
    return hits.slice(0, limit || 6);
  }

  function search(raw, limit) {
    return load().then(function () { return searchSync(raw, limit); });
  }

  function getByJaSync(ja) {
    if (!indexed || !ja) return null;
    for (var i = 0; i < indexed.length; i++) {
      if (indexed[i].ja === ja) {
        var st = indexed[i];
        return { lat: st.lat, lon: st.lon, ja: st.ja, en: st.en, kana: st.kana };
      }
    }
    return null;
  }

  function findNearestSync(lat, lon, maxDistM) {
    if (!indexed || !indexed.length || !isFinite(lat) || !isFinite(lon)) return null;
    var limitM = maxDistM || 800;
    var cosLat = Math.max(0.2, Math.cos(lat * Math.PI / 180));
    var best = null, bestD = limitM;
    for (var i = 0; i < indexed.length; i++) {
      var st = indexed[i];
      var dy = (st.lat - lat) * 111320;
      var dx = (st.lon - lon) * 111320 * cosLat;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d <= bestD) {
        bestD = d;
        best = { lat: st.lat, lon: st.lon, ja: st.ja, en: st.en, kana: st.kana, dist: d };
      }
    }
    return best;
  }

  var api = {
    load: load,
    setData: setData,
    searchSync: searchSync,
    search: search,
    getByJaSync: getByJaSync,
    findNearestSync: findNearestSync,
    getAll: function () { return indexed || []; },
    normLatin: normLatin
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCStations = api;
})(typeof window !== 'undefined' ? window : globalThis);

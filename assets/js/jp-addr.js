/* Pure-JS Japanese multi-script address normalizer, Romaji/Kana converter, postal extractor, and OCR address picker */
(function (root) {
  'use strict';

  var FULLWIDTH_MAP_DIFF = 0xFEE0;

  var ROMA_ALIAS = {
    tokyo: 'とうきょう',
    osaka: 'おおさか',
    kyoto: 'きょうと',
    hokkaido: 'ほっかいどう',
    kobe: 'こうべ',
    hyogo: 'ひょうご',
    oita: 'おおいた',
    kochi: 'こうち',
    ryogoku: 'りょうごく',
    ryougoku: 'りょうごく',
    roppongi: 'ろっぽんぎ',
    shinjuku: 'しんじゅく',
    sinjuku: 'しんじゅく',
    shibuya: 'しぶや',
    sibuya: 'しぶや',
    asakusa: 'あさくさ',
    akihabara: 'あきはばら',
    ikebukuro: 'いけぶくろ',
    ueno: 'うえの',
    ginza: 'ぎんざ',
    dotonbori: 'どうとんぼり',
    doutonbori: 'どうとんぼり',
    namba: 'なんば',
    nanba: 'なんば',
    umeda: 'うめだ',
    hakata: 'はかた',
    tenjin: 'てんじん',
    sapporo: 'さっぽろ',
    sendai: 'せんだい',
    yokohama: 'よこはま',
    nagoya: 'なごや',
    hiroshima: 'ひろしま',
    fukuoka: 'ふくおか',
    naha: 'なは',
    narita: 'なりた',
    haneda: 'はねだ',
    sensoji: 'せんそうじ',
    meiji: 'めいじ',
    odaiba: 'おだいば',
    harajuku: 'はらじゅく',
    ebisu: 'えびす',
    shinagawa: 'しながわ',
    nakano: 'なかの',
    yoyogi: 'よよぎ',
    kanda: 'かんだ',
    nihonbashi: 'にほんばし',
    nihombashi: 'にほんばし',
    nippori: 'にっぽり',
    ochanomizu: 'おちゃのみず',
    koriyama: 'こおりやま',
    kanazawa: 'かなざわ',
    kawasaki: 'かわさき',
    chiba: 'ちば',
    saitama: 'さいたま',
    okubo: 'おおくぼ',
    ookubo: 'おおくぼ',
    shinokubo: 'しんおおくぼ',
    tennoji: 'てんのうじ',
    shinsaibashi: 'しんさいばし',
    sinsaibasi: 'しんさいばし',
    tsukiji: 'つきじ',
    toyosu: 'とよす',
    kamakura: 'かまくら',
    nikko: 'にっこう',
    hakone: 'はこね',
    arashiyama: 'あらしやま',
    gion: 'ぎおん',
    kiyomizu: 'きよみず',
    fushimi: 'ふしみ'
  };

  var EN_SUFFIX_TO_JA = [
    [/\b(?:train\s+)?station\b/gi, '駅'],
    [/\b(?:eki)\b/gi, '駅'],
    [/\bairport\b/gi, '空港'],
    [/\b(?:kuko|kuukou)\b/gi, '空港'],
    [/\bpark\b/gi, '公園'],
    [/\b(?:koen|kouen)\b/gi, '公園'],
    [/\bcastle\b/gi, '城'],
    [/\bshrine\b/gi, '神社'],
    [/\bjinja\b/gi, '神社'],
    [/\btemple\b/gi, '寺'],
    [/\bhospital\b/gi, '病院'],
    [/\btower\b/gi, 'タワー'],
    [/\bbuilding\b/gi, 'ビル'],
    [/\bhotel\b/gi, 'ホテル'],
    [/\bcity\b/gi, '市'],
    [/\bward\b/gi, '区'],
    [/\bprefecture\b/gi, '県'],
    [/\b(\d+)[-\s]?chome\b/gi, '$1丁目'],
    [/\bchome\b/gi, '丁目']
  ];

  var ROMA_TABLE = [
    ['kya', 'きゃ'], ['kyu', 'きゅ'], ['kyo', 'きょ'],
    ['gya', 'ぎゃ'], ['gyu', 'ぎゅ'], ['gyo', 'ぎょ'],
    ['sha', 'しゃ'], ['shi', 'し'],   ['shu', 'しゅ'], ['sho', 'しょ'], ['she', 'しぇ'],
    ['sya', 'しゃ'], ['syu', 'しゅ'], ['syo', 'しょ'],
    ['cha', 'ちゃ'], ['chi', 'ち'],   ['chu', 'ちゅ'], ['cho', 'ちょ'], ['che', 'ちぇ'],
    ['tya', 'ちゃ'], ['tyu', 'ちゅ'], ['tyo', 'ちょ'], ['tsu', 'つ'],
    ['nya', 'にゃ'], ['nyu', 'にゅ'], ['nyo', 'にょ'],
    ['hya', 'ひゃ'], ['hyu', 'ひゅ'], ['hyo', 'ひょ'],
    ['bya', 'びゃ'], ['byu', 'びゅ'], ['byo', 'びょ'],
    ['pya', 'ぴゃ'], ['pyu', 'ぴゅ'], ['pyo', 'ぴょ'],
    ['mya', 'みゃ'], ['myu', 'みゅ'], ['myo', 'みょ'],
    ['rya', 'りゃ'], ['ryu', 'りゅ'], ['ryo', 'りょ'],
    ['jya', 'じゃ'], ['jyu', 'じゅ'], ['jyo', 'じょ'],
    ['ja', 'じゃ'],  ['ji', 'じ'],   ['ju', 'じゅ'],  ['jo', 'じょ'],  ['je', 'じぇ'],
    ['dya', 'ぢゃ'], ['dyu', 'ぢゅ'], ['dyo', 'ぢょ'], ['dzu', 'づ'],
    ['fa', 'ふぁ'],  ['fi', 'ふぃ'],  ['fe', 'ふぇ'],  ['fo', 'ふぉ'],
    ['ka', 'か'], ['ki', 'き'], ['ku', 'く'], ['ke', 'け'], ['ko', 'こ'],
    ['ga', 'が'], ['gi', 'ぎ'], ['gu', 'ぐ'], ['ge', 'げ'], ['go', 'ご'],
    ['sa', 'さ'], ['si', 'し'], ['su', 'す'], ['se', 'せ'], ['so', 'そ'],
    ['za', 'ざ'], ['zi', 'じ'], ['zu', 'ず'], ['ze', 'ぜ'], ['zo', 'ぞ'],
    ['ta', 'た'], ['ti', 'ち'], ['tu', 'つ'], ['te', 'て'], ['to', 'と'],
    ['da', 'だ'], ['di', 'ぢ'], ['du', 'づ'], ['de', 'で'], ['do', 'ど'],
    ['na', 'な'], ['ni', 'に'], ['nu', 'ぬ'], ['ne', 'ね'], ['no', 'の'],
    ['ha', 'は'], ['hi', 'ひ'], ['fu', 'ふ'], ['hu', 'ふ'], ['he', 'へ'], ['ho', 'ほ'],
    ['ba', 'ば'], ['bi', 'び'], ['bu', 'ぶ'], ['be', 'べ'], ['bo', 'ぼ'],
    ['pa', 'ぱ'], ['pi', 'ぴ'], ['pu', 'ぷ'], ['pe', 'ぺ'], ['po', 'ぽ'],
    ['ma', 'ま'], ['mi', 'み'], ['mu', 'む'], ['me', 'め'], ['mo', 'も'],
    ['ya', 'や'], ['yu', 'ゆ'], ['yo', 'よ'],
    ['ra', 'ら'], ['ri', 'り'], ['ru', 'る'], ['re', 'れ'], ['ro', 'ろ'],
    ['wa', 'わ'], ['wi', 'ゐ'], ['we', 'ゑ'], ['wo', 'を'],
    ['xa', 'ぁ'], ['xi', 'ぃ'], ['xu', 'ぅ'], ['xe', 'ぇ'], ['xo', 'ぉ'],
    ['a', 'あ'],  ['i', 'い'],  ['u', 'う'],  ['e', 'え'],  ['o', 'お']
  ];

  function normalizeQuery(raw) {
    return String(raw || '')
      .replace(/[\uFF01-\uFF5E]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - FULLWIDTH_MAP_DIFF); })
      .replace(/\u3000/g, ' ')
      .replace(/[‐‑‒–—―−ー]/g, function (m, idx, str) {
        var prev = idx > 0 ? str[idx - 1] : '';
        return /[\u3040-\u30FF]/.test(prev) ? m : '-';
      })
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hiraToKata(str) {
    return String(str || '').replace(/[\u3041-\u3096]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) + 0x60);
    });
  }

  function kataToHira(str) {
    return String(str || '').replace(/[\u30A1-\u30F6]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0x60);
    });
  }

  function convertRomajiWord(word) {
    var w = String(word || '').toLowerCase()
      .replace(/ā/g, 'aa').replace(/ī/g, 'ii').replace(/ū/g, 'uu').replace(/ē/g, 'ee').replace(/ō/g, 'ou')
      .replace(/'/g, '');
    if (ROMA_ALIAS[w]) return ROMA_ALIAS[w];
    if (w === 'eki') return 'えき';
    if (w === 'koen' || w === 'kouen') return 'こうえん';
    if (w === 'kuko' || w === 'kuukou') return 'くうこう';
    if (w === 'jinja') return 'じんじゃ';
    if (w === 'ku') return 'く';
    if (w === 'shi') return 'し';
    if (w === 'to') return 'と';
    if (w === 'fu') return 'ふ';
    if (w === 'ken') return 'けん';

    var out = '';
    var i = 0;
    while (i < w.length) {
      var ch = w[i];
      if (!/[a-z]/.test(ch)) { out += ch; i++; continue; }
      var next = w[i + 1] || '';
      if (ch === 'n') {
        if (!next || !/[aeiouy]/.test(next)) {
          out += 'ん';
          i++;
          continue;
        }
      }
      if (ch === 'm' && (next === 'b' || next === 'p' || next === 'm')) {
        out += 'ん';
        i++;
        continue;
      }
      if (ch === 't' && w.slice(i, i + 3) === 'tch') {
        out += 'っ';
        i++;
        continue;
      }
      if (ch === next && /[bcdfghjklmpqrstvwxyz]/.test(ch) && ch !== 'n') {
        out += 'っ';
        i++;
        continue;
      }
      var matched = false;
      for (var t = 0; t < ROMA_TABLE.length; t++) {
        var rom = ROMA_TABLE[t][0];
        if (w.slice(i, i + rom.length) === rom) {
          out += ROMA_TABLE[t][1];
          i += rom.length;
          matched = true;
          break;
        }
      }
      if (!matched) return null; // Not valid Romaji (e.g. English word like "Station" / "Castle")
    }
    return out;
  }

  function romajiToHira(input) {
    var norm = normalizeQuery(input).toLowerCase();
    var parts = norm.split(/[\s\-]+/).filter(Boolean);
    if (!parts.length) return null;
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (/^\d+$/.test(p)) { out.push(p); continue; }
      var cv = convertRomajiWord(p);
      if (!cv) return null;
      out.push(cv);
    }
    return out.join('');
  }

  function extractPostalCode(raw) {
    var norm = normalizeQuery(raw);
    var m = norm.match(/(?:〒\s*)?\b(\d{3})-?(\d{4})\b/);
    return m ? (m[1] + m[2]) : null;
  }

  function hasKana(s) { return /[\u3040-\u30FF]/.test(s); }
  function hasKanji(s) { return /[\u4E00-\u9FFF]/.test(s); }
  function hasLatin(s) { return /[A-Za-z]/.test(s); }

  var HIRA_TO_ROMA = {
    'きゃ':'kya','きゅ':'kyu','きょ':'kyo','ぎゃ':'gya','ぎゅ':'gyu','ぎょ':'gyo',
    'しゃ':'sha','しゅ':'shu','しょ':'sho','じゃ':'ja','じゅ':'ju','じょ':'jo',
    'ちゃ':'cha','ちゅ':'chu','ちょ':'cho','にゃ':'nya','にゅ':'nyu','にょ':'nyo',
    'ひゃ':'hya','ひゅ':'hyu','ひょ':'hyo','びゃ':'bya','びゅ':'byu','びょ':'byo',
    'ぴゃ':'pya','ぴゅ':'pyu','ぴょ':'pyo','みゃ':'mya','みゅ':'myu','みょ':'myo',
    'りゃ':'rya','りゅ':'ryu','りょ':'ryo',
    'あ':'a','い':'i','う':'u','え':'e','お':'o',
    'か':'ka','き':'ki','く':'ku','け':'ke','こ':'ko',
    'が':'ga','ぎ':'gi','ぐ':'gu','げ':'ge','ご':'go',
    'さ':'sa','し':'shi','す':'su','せ':'se','そ':'so',
    'ざ':'za','じ':'ji','ず':'zu','ぜ':'ze','ぞ':'zo',
    'た':'ta','ち':'chi','つ':'tsu','て':'te','と':'to',
    'だ':'da','ぢ':'di','づ':'du','で':'de','ど':'do',
    'な':'na','に':'ni','ぬ':'nu','ね':'ne','の':'no',
    'は':'ha','ひ':'hi','ふ':'fu','へ':'he','ほ':'ho',
    'ば':'ba','び':'bi','ぶ':'bu','べ':'be','ぼ':'bo',
    'ぱ':'pa','ぴ':'pi','ぷ':'pu','ぺ':'pe','ぽ':'po',
    'ま':'ma','み':'mi','む':'mu','め':'me','も':'mo',
    'や':'ya','ゆ':'yu','よ':'yo',
    'ら':'ra','り':'ri','る':'ru','れ':'re','ろ':'ro',
    'わ':'wa','ゐ':'wi','ゑ':'we','を':'o','ん':'n'
  };

  function hiraToRomaji(str) {
    var h = kataToHira(str);
    var out = '';
    for (var i = 0; i < h.length; i++) {
      var ch = h[i];
      if (ch === 'っ') {
        var next2 = HIRA_TO_ROMA[h.slice(i + 1, i + 3)] || HIRA_TO_ROMA[h[i + 1]] || '';
        if (next2) out += next2[0];
        continue;
      }
      if (ch === 'ー' && out.length) {
        out += out[out.length - 1];
        continue;
      }
      var dig = HIRA_TO_ROMA[h.slice(i, i + 2)];
      if (dig) { out += dig; i++; continue; }
      var mon = HIRA_TO_ROMA[ch];
      out += mon != null ? mon : ch;
    }
    return out;
  }

  function buildQueryVariants(raw) {
    var norm = normalizeQuery(raw).replace(/^〒\s*/, '').trim();
    var nomSet = [], gsiSet = [], seenNom = Object.create(null), seenGsi = Object.create(null);
    function addNom(v) { v = String(v || '').trim(); if (v && !seenNom[v]) { seenNom[v] = 1; nomSet.push(v); } }
    function addGsi(v) { v = String(v || '').trim(); if (v && !seenGsi[v]) { seenGsi[v] = 1; gsiSet.push(v); } }

    addNom(norm);
    if (hasKanji(norm) || hasKana(norm)) addGsi(norm);

    if (hasKanji(norm)) {
      // Strip detailed banchi/go numbers for Nominatim fallback (e.g. 東京都新宿区西新宿2-8-1 -> 東京都新宿区西新宿)
      var noBanchi = norm.replace(/\d+(?:-\d+)+.*$/, '').replace(/(?:丁目|番地|番|号).*$/, '').trim();
      if (noBanchi && noBanchi !== norm && noBanchi.length >= 3) {
        addNom(noBanchi);
      }
    }

    if (hasKana(norm)) {
      var asHira = kataToHira(norm);
      var asKata = hiraToKata(norm);
      addGsi(asHira);
      addGsi(asKata);
      if (asHira.length > 3 && /えき$/.test(asHira)) {
        var baseH = asHira.replace(/えき$/, '');
        var baseRom = hiraToRomaji(baseH);
        addNom(baseRom + ' station');
        addGsi(baseH);
      } else {
        addNom(hiraToRomaji(asHira));
      }
      addNom(asHira);
    }

    if (hasLatin(norm)) {
      var deHyphen = norm.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
      var enToJa = deHyphen;
      EN_SUFFIX_TO_JA.forEach(function (pair) { enToJa = enToJa.replace(pair[0], pair[1]); });
      enToJa = enToJa.replace(/\s+(?=[駅空港公園城神社寺病院市区県丁目])/g, '');
      addNom(deHyphen);
      if (enToJa !== deHyphen) {
        addNom(enToJa);
        if (!hasLatin(enToJa)) addGsi(enToJa);
      }
      var ekiAsStation = deHyphen.replace(/\beki\b/gi, 'station');
      if (ekiAsStation !== deHyphen) addNom(ekiAsStation);
      var stationStripped = deHyphen.replace(/\b(station|eki|ku|ward|city|prefecture|koen|kouen|park)\b/gi, '').replace(/\s+/g, ' ').trim();
      if (stationStripped && stationStripped !== deHyphen) addNom(stationStripped);

      var romHira = romajiToHira(norm);
      if (romHira) {
        addGsi(romHira);
        addGsi(hiraToKata(romHira));
      } else if (stationStripped) {
        var baseHira = romajiToHira(stationStripped);
        if (baseHira) {
          var withSuffix = /\b(station|eki)\b/i.test(deHyphen) ? (baseHira + 'えき')
            : /\b(park|koen|kouen)\b/i.test(deHyphen) ? (baseHira + 'こうえん')
            : baseHira;
          addGsi(withSuffix);
          if (withSuffix !== baseHira) addGsi(baseHira);
        }
      }
    }

    return {
      normalized: norm,
      postalCode: extractPostalCode(norm),
      nominatim: nomSet.slice(0, 4),
      gsi: gsiSet.slice(0, 4),
      photon: nomSet.slice(0, 2)
    };
  }

  function cleanOcrLine(line) {
    var s = normalizeQuery(line)
      .replace(/^(?:TEL|FAX|PHONE|HP|URL|WEB|OPEN|HOURS|営業時間|電話)[:\s：]*.*/i, '')
      .replace(/^(?:住所|所在地|Address|Addr)[:\s：]+/i, '')
      .replace(/[|｜•・※◆◇■□●○►▶▼▲<>《》【】「」『』]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    // Collapse OCR spaces inserted between Japanese characters: "東 京 都" -> "東京都"
    var prev;
    do {
      prev = s;
      s = s.replace(/([\u3040-\u30FF\u4E00-\u9FFF〒])\s+([\u3040-\u30FF\u4E00-\u9FFF\d])/g, '$1$2');
      s = s.replace(/(\d)\s*-\s*(?=\d)/g, '$1-');
    } while (s !== prev);
    s = s.replace(/〒\s*(\d)/g, '〒$1');
    return s.trim();
  }

  function scoreAddressLine(s) {
    if (!s || s.length < 2) return -1;
    var score = 0;
    if (/〒\s*\d{3}-?\d{4}/.test(s)) score += 6;
    else if (/\b\d{3}-\d{4}\b/.test(s)) score += 4;
    if (/(東京都|北海道|大阪府|京都府|.{1,3}県)/.test(s)) score += 5;
    if (/[市区町村]/.test(s)) score += 3;
    if (/(丁目|番地|番|号|\d+-\d+)/.test(s)) score += 3;
    if (/(駅|公園|空港|病院|ホテル|ビル|タワー|神社|寺|大学|ホール|モール|プラザ)/.test(s)) score += 4;
    if (/\b(station|park|ward|city|prefecture|tokyo|osaka|kyoto|shinjuku|shibuya|ueno|asakusa|ginza|chome|st\.?|ave\.?|rd\.?|bldg\.?|hotel|airport)\b/i.test(s)) score += 4;
    if (/[\u4E00-\u9FFF]/.test(s)) score += 1;
    if (/^[\d\s\-.:/]+$/.test(s)) score -= 5;
    if (s.length > 65) score -= 2;
    return score;
  }

  function extractAddressCandidates(rawOcr) {
    var lines = String(rawOcr || '').split(/\r?\n/).map(cleanOcrLine).filter(function (l) { return l.length >= 2; });
    var scored = [], seen = Object.create(null);
    function pushCand(text, bonus) {
      var t = text.trim();
      if (!t || t.length < 2 || seen[t]) return;
      var sc = scoreAddressLine(t) + (bonus || 0);
      if (sc < 0) return;
      seen[t] = 1;
      scored.push({ text: t, score: sc });
    }
    var postal = extractPostalCode(rawOcr);
    if (postal) pushCand('〒' + postal.slice(0, 3) + '-' + postal.slice(3), 5);

    for (var i = 0; i < lines.length; i++) {
      pushCand(lines[i], 0);
      if (i + 1 < lines.length && lines[i].length <= 24 && lines[i + 1].length <= 28) {
        var joined = cleanOcrLine(lines[i] + (hasLatin(lines[i]) && hasLatin(lines[i + 1]) ? ' ' : '') + lines[i + 1]);
        if (scoreAddressLine(joined) >= 6) pushCand(joined, 1);
      }
    }
    scored.sort(function (a, b) { return b.score - a.score || b.text.length - a.text.length; });
    return scored.slice(0, 6).map(function (x) { return x.text; });
  }

  var api = {
    normalizeQuery: normalizeQuery,
    hiraToKata: hiraToKata,
    kataToHira: kataToHira,
    romajiToHira: romajiToHira,
    hiraToRomaji: hiraToRomaji,
    extractPostalCode: extractPostalCode,
    buildQueryVariants: buildQueryVariants,
    cleanOcrLine: cleanOcrLine,
    extractAddressCandidates: extractAddressCandidates
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCJpAddr = api;
})(typeof window !== 'undefined' ? window : globalThis);

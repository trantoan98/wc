/* All 47 Japanese prefectures with capital coordinates, bounding boxes, and neighbor adjacency for regional weather & offline packs */
(function (root) {
  'use strict';

  var PREFS = [
    { id: '01', ja: '北海道', en: 'Hokkaido', lat: 43.0642, lon: 141.3469, r: 'hokkaido', b: [41.35, 139.30, 45.60, 145.85], n: ['02', '03', '05'] },
    { id: '02', ja: '青森県', en: 'Aomori', lat: 40.8244, lon: 140.7400, r: 'tohoku', b: [40.20, 139.80, 41.58, 141.70], n: ['01', '03', '05'] },
    { id: '03', ja: '岩手県', en: 'Iwate', lat: 39.7036, lon: 141.1527, r: 'tohoku', b: [38.74, 140.65, 40.46, 142.10], n: ['02', '05', '04'] },
    { id: '04', ja: '宮城県', en: 'Miyagi', lat: 38.2688, lon: 140.8721, r: 'tohoku', b: [37.77, 140.27, 39.00, 141.68], n: ['03', '05', '06', '07'] },
    { id: '05', ja: '秋田県', en: 'Akita', lat: 39.7186, lon: 140.1024, r: 'tohoku', b: [38.87, 139.68, 40.52, 141.00], n: ['02', '03', '04', '06'] },
    { id: '06', ja: '山形県', en: 'Yamagata', lat: 38.2404, lon: 140.3633, r: 'tohoku', b: [37.73, 139.50, 39.21, 140.65], n: ['05', '04', '07', '15'] },
    { id: '07', ja: '福島県', en: 'Fukushima', lat: 37.7503, lon: 140.4676, r: 'tohoku', b: [36.79, 139.16, 37.98, 141.05], n: ['04', '06', '15', '10', '09', '08'] },
    { id: '08', ja: '茨城県', en: 'Ibaraki', lat: 36.3418, lon: 140.4468, r: 'kanto', b: [35.73, 139.68, 36.95, 140.86], n: ['07', '09', '11', '12', '13'] },
    { id: '09', ja: '栃木県', en: 'Tochigi', lat: 36.5657, lon: 139.8836, r: 'kanto', b: [36.19, 139.32, 37.16, 140.30], n: ['07', '08', '10', '11'] },
    { id: '10', ja: '群馬県', en: 'Gunma', lat: 36.3912, lon: 139.0608, r: 'kanto', b: [35.98, 138.39, 37.06, 139.67], n: ['07', '09', '11', '20', '15'] },
    { id: '11', ja: '埼玉県', en: 'Saitama', lat: 35.8570, lon: 139.6489, r: 'kanto', b: [35.75, 138.71, 36.29, 139.90], n: ['13', '12', '08', '09', '10', '19'] },
    { id: '12', ja: '千葉県', en: 'Chiba', lat: 35.6051, lon: 140.1233, r: 'kanto', b: [34.89, 139.74, 36.11, 140.89], n: ['13', '11', '08', '14'] },
    { id: '13', ja: '東京都', en: 'Tokyo', lat: 35.6895, lon: 139.6917, r: 'kanto', b: [35.50, 138.94, 35.90, 139.92], n: ['14', '11', '12', '19', '22', '08'] },
    { id: '14', ja: '神奈川県', en: 'Kanagawa', lat: 35.4478, lon: 139.6425, r: 'kanto', b: [35.12, 138.91, 35.68, 139.80], n: ['13', '19', '22', '12', '11'] },
    { id: '15', ja: '新潟県', en: 'Niigata', lat: 37.9026, lon: 139.0236, r: 'chubu', b: [36.73, 137.63, 38.56, 139.90], n: ['06', '07', '10', '20', '16'] },
    { id: '16', ja: '富山県', en: 'Toyama', lat: 36.6953, lon: 137.2113, r: 'chubu', b: [36.27, 136.76, 36.99, 137.77], n: ['15', '20', '21', '17'] },
    { id: '17', ja: '石川県', en: 'Ishikawa', lat: 36.5947, lon: 136.6256, r: 'chubu', b: [36.06, 136.24, 37.56, 137.37], n: ['16', '21', '18'] },
    { id: '18', ja: '福井県', en: 'Fukui', lat: 36.0652, lon: 136.2216, r: 'chubu', b: [35.34, 135.44, 36.30, 136.84], n: ['17', '21', '25', '26'] },
    { id: '19', ja: '山梨県', en: 'Yamanashi', lat: 35.6642, lon: 138.5684, r: 'chubu', b: [35.16, 138.18, 35.98, 139.14], n: ['13', '14', '11', '20', '22'] },
    { id: '20', ja: '長野県', en: 'Nagano', lat: 36.6513, lon: 138.1810, r: 'chubu', b: [35.19, 137.32, 37.03, 138.75], n: ['15', '10', '19', '22', '23', '21'] },
    { id: '21', ja: '岐阜県', en: 'Gifu', lat: 35.3912, lon: 136.7223, r: 'chubu', b: [35.13, 136.27, 36.47, 137.66], n: ['23', '20', '16', '18', '25', '24'] },
    { id: '22', ja: '静岡県', en: 'Shizuoka', lat: 34.9769, lon: 138.3831, r: 'chubu', b: [34.57, 137.47, 35.65, 139.18], n: ['14', '19', '20', '23', '13'] },
    { id: '23', ja: '愛知県', en: 'Aichi', lat: 35.1802, lon: 136.9066, r: 'chubu', b: [34.57, 136.67, 35.43, 137.84], n: ['21', '24', '22', '20', '25'] },
    { id: '24', ja: '三重県', en: 'Mie', lat: 34.7303, lon: 136.5086, r: 'kansai', b: [33.72, 135.85, 35.26, 136.99], n: ['23', '21', '25', '26', '29', '30'] },
    { id: '25', ja: '滋賀県', en: 'Shiga', lat: 35.0045, lon: 135.8686, r: 'kansai', b: [34.79, 135.76, 35.71, 136.46], n: ['26', '27', '18', '21', '24'] },
    { id: '26', ja: '京都府', en: 'Kyoto', lat: 35.0212, lon: 135.7556, r: 'kansai', b: [34.70, 134.85, 35.78, 136.06], n: ['27', '25', '28', '29', '18', '24'] },
    { id: '27', ja: '大阪府', en: 'Osaka', lat: 34.6863, lon: 135.5200, r: 'kansai', b: [34.27, 135.09, 35.05, 135.75], n: ['26', '28', '29', '30', '25'] },
    { id: '28', ja: '兵庫県', en: 'Hyogo', lat: 34.6913, lon: 135.1830, r: 'kansai', b: [34.15, 134.25, 35.68, 135.47], n: ['27', '26', '33', '31', '36'] },
    { id: '29', ja: '奈良県', en: 'Nara', lat: 34.6851, lon: 135.8327, r: 'kansai', b: [33.85, 135.54, 34.78, 136.23], n: ['27', '26', '30', '24'] },
    { id: '30', ja: '和歌山県', en: 'Wakayama', lat: 34.2260, lon: 135.1675, r: 'kansai', b: [33.43, 135.00, 34.39, 136.00], n: ['27', '29', '24', '36'] },
    { id: '31', ja: '鳥取県', en: 'Tottori', lat: 35.5039, lon: 134.2377, r: 'chugoku', b: [35.05, 133.13, 35.62, 134.51], n: ['32', '33', '28', '34'] },
    { id: '32', ja: '島根県', en: 'Shimane', lat: 35.4723, lon: 133.0505, r: 'chugoku', b: [34.30, 131.66, 36.36, 133.40], n: ['31', '34', '35'] },
    { id: '33', ja: '岡山県', en: 'Okayama', lat: 34.6618, lon: 133.9344, r: 'chugoku', b: [34.29, 133.26, 35.36, 134.42], n: ['34', '28', '31', '37'] },
    { id: '34', ja: '広島県', en: 'Hiroshima', lat: 34.3966, lon: 132.4596, r: 'chugoku', b: [34.02, 132.03, 35.11, 133.47], n: ['33', '35', '32', '38', '31'] },
    { id: '35', ja: '山口県', en: 'Yamaguchi', lat: 34.1861, lon: 131.4705, r: 'chugoku', b: [33.71, 130.77, 34.80, 132.49], n: ['34', '32', '40', '44'] },
    { id: '36', ja: '徳島県', en: 'Tokushima', lat: 34.0658, lon: 134.5593, r: 'shikoku', b: [33.53, 133.65, 34.26, 134.83], n: ['37', '38', '39', '28', '30'] },
    { id: '37', ja: '香川県', en: 'Kagawa', lat: 34.3401, lon: 134.0434, r: 'shikoku', b: [34.01, 133.44, 34.57, 134.45], n: ['36', '38', '33'] },
    { id: '38', ja: '愛媛県', en: 'Ehime', lat: 33.8417, lon: 132.7657, r: 'shikoku', b: [32.89, 132.01, 34.30, 133.70], n: ['37', '36', '39', '34', '44'] },
    { id: '39', ja: '高知県', en: 'Kochi', lat: 33.5597, lon: 133.5311, r: 'shikoku', b: [32.70, 132.47, 33.89, 134.32], n: ['38', '36', '37'] },
    { id: '40', ja: '福岡県', en: 'Fukuoka', lat: 33.6064, lon: 130.4183, r: 'kyushu', b: [33.00, 130.03, 34.02, 131.20], n: ['41', '44', '43', '35'] },
    { id: '41', ja: '佐賀県', en: 'Saga', lat: 33.2494, lon: 130.2988, r: 'kyushu', b: [32.95, 129.73, 33.62, 130.54], n: ['40', '42', '43'] },
    { id: '42', ja: '長崎県', en: 'Nagasaki', lat: 32.7448, lon: 129.8737, r: 'kyushu', b: [32.55, 128.59, 34.72, 130.39], n: ['41', '40', '43'] },
    { id: '43', ja: '熊本県', en: 'Kumamoto', lat: 32.7898, lon: 130.7417, r: 'kyushu', b: [32.09, 129.94, 33.20, 131.33], n: ['40', '44', '45', '46', '42'] },
    { id: '44', ja: '大分県', en: 'Oita', lat: 33.2382, lon: 131.6126, r: 'kyushu', b: [32.71, 130.82, 33.74, 132.09], n: ['40', '43', '45', '35', '38'] },
    { id: '45', ja: '宮崎県', en: 'Miyazaki', lat: 31.9111, lon: 131.4239, r: 'kyushu', b: [31.36, 130.70, 32.84, 131.89], n: ['44', '43', '46'] },
    { id: '46', ja: '鹿児島県', en: 'Kagoshima', lat: 31.5602, lon: 130.5581, r: 'kyushu', b: [27.00, 128.30, 32.32, 131.22], n: ['43', '45', '47'] },
    { id: '47', ja: '沖縄県', en: 'Okinawa', lat: 26.2124, lon: 127.6809, r: 'kyushu', b: [24.00, 122.90, 27.10, 128.40], n: ['46', '45', '43'] }
  ];

  var POPULAR_IDS = ['13', '27', '26', '14', '23', '40', '01', '47'];

  var BY_ID = Object.create(null);
  PREFS.forEach(function (p) { BY_ID[p.id] = p; });

  function normText(s) {
    return String(s || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\b(prefecture|metropolis|fu|ken|to|do)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    var R = 6371, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function findByName(name) {
    var raw = String(name || '').trim();
    if (!raw) return null;
    var n = normText(raw);
    for (var i = 0; i < PREFS.length; i++) {
      var p = PREFS[i];
      var jaBase = p.ja.replace(/[都道府県]$/, '');
      if (raw.indexOf(p.ja) >= 0 || (jaBase.length >= 2 && raw.indexOf(jaBase) >= 0)) return p;
      if (n && (n === p.en.toLowerCase() || n.indexOf(p.en.toLowerCase()) >= 0)) return p;
    }
    return null;
  }

  function findPrefecture(lat, lon, hintName) {
    if (hintName) {
      var byName = findByName(hintName);
      if (byName) return byName;
    }
    if (lat == null || lon == null || !isFinite(lat) || !isFinite(lon)) return null;
    var best = null, bestKm = Infinity;
    for (var i = 0; i < PREFS.length; i++) {
      var d = haversineKm(lat, lon, PREFS[i].lat, PREFS[i].lon);
      if (d < bestKm) { bestKm = d; best = PREFS[i]; }
    }
    // Outside Japan (> 400 km from every prefectural capital)
    if (bestKm > 400) return null;
    return best;
  }

  function getNeighbors(lat, lon, hintName, limit) {
    var cur = findPrefecture(lat, lon, hintName);
    if (!cur) return null;
    var list = cur.n.map(function (id) { return BY_ID[id]; }).filter(Boolean);
    if (lat != null && lon != null && isFinite(lat) && isFinite(lon)) {
      list.sort(function (a, b) {
        return haversineKm(lat, lon, a.lat, a.lon) - haversineKm(lat, lon, b.lat, b.lon);
      });
    }
    return { current: cur, neighbors: list.slice(0, limit || 6) };
  }

  function formatName(pref, lang) {
    if (!pref) return '';
    if (lang === 'ja') return pref.ja;
    return pref.en + ' (' + pref.ja + ')';
  }

  function getPrefectureTileKeys(prefOrId, idx) {
    var pref = typeof prefOrId === 'string' ? BY_ID[prefOrId] : prefOrId;
    if (!pref || !pref.b || !idx || !idx.tiles) return { tileKeys: [], toiletCount: 0, estKb: 0 };
    var step = Number(idx.tileStep) || 0.25;
    var dec = idx.tileDecimals != null ? Number(idx.tileDecimals) : (step < 0.5 ? 2 : 1);
    var minLa = Math.floor(pref.b[0] / step) * step;
    var maxLa = Math.floor(pref.b[2] / step) * step;
    var minLo = Math.floor(pref.b[1] / step) * step;
    var maxLo = Math.floor(pref.b[3] / step) * step;
    var keys = [];
    var count = 0;
    for (var la = minLa; la <= maxLa + 1e-6; la += step) {
      for (var lo = minLo; lo <= maxLo + 1e-6; lo += step) {
        var k = la.toFixed(dec) + '_' + lo.toFixed(dec);
        if (idx.tiles[k]) {
          keys.push(k);
          count += Number(idx.tiles[k]) || 0;
        }
      }
    }
    // ~42 bytes raw JSON per compact toilet row + ~60 bytes overhead per tile
    var estKb = Math.max(1, Math.round((count * 42 + keys.length * 60) / 1024));
    return { tileKeys: keys, toiletCount: count, estKb: estKb };
  }

  var api = {
    PREFS: PREFS,
    BY_ID: BY_ID,
    POPULAR_IDS: POPULAR_IDS,
    findByName: findByName,
    findPrefecture: findPrefecture,
    getNeighbors: getNeighbors,
    formatName: formatName,
    getPrefectureTileKeys: getPrefectureTileKeys
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCPrefectures = api;
})(typeof window !== 'undefined' ? window : globalThis);

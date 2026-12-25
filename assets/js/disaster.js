/* Real-time Japan earthquake alerts (P2PQuake public API) + 1-tap offline GSI evacuation shelter finder */
(function () {
  'use strict';

  var P2PQUAKE_URL = 'https://api.p2pquake.net/v2/history?codes=551&limit=5';
  var LAST_QUAKE_KEY = 'wc-last-quake';
  var FETCH_TIMEOUT_MS = 7000;

  var SCALE_MAP = {
    10: '1', 20: '2', 30: '3', 40: '4',
    45: '5-', 50: '5+', 55: '6-', 60: '6+', 70: '7'
  };

  var LABELS = {
    vi: {
      title: 'Động đất & Nơi lánh nạn',
      shelterBtn: 'Nơi lánh nạn gần nhất',
      loading: 'Đang kiểm tra thông tin động đất…',
      noData: 'Chưa có dữ liệu động đất gần đây.',
      shindo: 'Cường độ',
      tsunamiWarn: 'Cảnh báo sóng thần!',
      tsunamiNone: 'Không có cảnh báo sóng thần',
      findingShelter: 'Đang tìm nơi lánh nạn offline gần nhất…',
      shelterFound: 'Nơi lánh nạn động đất gần nhất (GSI offline):',
      noOrigin: 'Bật GPS hoặc nhập địa chỉ để tìm nơi lánh nạn gần nhất.',
      noLocalShelter: 'Chưa có dữ liệu GSI tại khu vực này — đang mở bản đồ trực tuyến…',
      routeBtn: 'Chỉ đường',
      offlineNote: 'Dữ liệu nơi lánh nạn: © 国土地理院 (GSI) — chạy offline',
      refresh: 'Làm mới',
      magPrefix: 'M'
    },
    ja: {
      title: '地震情報・最寄り避難場所',
      shelterBtn: '最寄りの避難場所',
      loading: '最新の地震情報を確認中…',
      noData: '最近の地震情報はありません。',
      shindo: '震度',
      tsunamiWarn: '津波の心配あり！',
      tsunamiNone: '津波の心配なし',
      findingShelter: 'オフライン避難場所を検索中…',
      shelterFound: '最寄りの地震避難場所（国土地理院オフライン）:',
      noOrigin: 'GPSを有効にするか住所を入力して最寄り避難場所を検索してください。',
      noLocalShelter: 'この地域のオフラインデータがないため、オンライン地図を開きます…',
      routeBtn: 'ルート案内',
      offlineNote: '避難場所データ: 出典 国土地理院 (GSI) オフライン対応',
      refresh: '更新',
      magPrefix: 'M'
    },
    en: {
      title: 'Earthquakes & Shelters',
      shelterBtn: 'Nearest Shelter',
      loading: 'Checking recent earthquakes…',
      noData: 'No recent earthquake data available.',
      shindo: 'Shindo',
      tsunamiWarn: 'Tsunami warning!',
      tsunamiNone: 'No tsunami risk',
      findingShelter: 'Finding nearest offline shelter…',
      shelterFound: 'Nearest earthquake shelters (GSI offline):',
      noOrigin: 'Enable GPS or enter an address to find the nearest shelter.',
      noLocalShelter: 'No offline GSI tile here — opening online search…',
      routeBtn: 'Directions',
      offlineNote: 'Shelter data: © GSI Japan (works offline)',
      refresh: 'Refresh',
      magPrefix: 'M'
    },
    zh: {
      title: '地震速报与避难场所',
      shelterBtn: '最近避难场所',
      loading: '正在获取最新地震信息…',
      noData: '暂无近期地震数据。',
      shindo: '震度',
      tsunamiWarn: '有海啸风险！',
      tsunamiNone: '无海啸风险',
      findingShelter: '正在查找最近的离线避难场所…',
      shelterFound: '最近的地震避难场所（GSI 离线）：',
      noOrigin: '请开启定位或输入地址以查找最近避难场所。',
      noLocalShelter: '该区域暂无离线数据，正在打开在线地图…',
      routeBtn: '导航',
      offlineNote: '避难场所数据：© 国土地理院 (GSI) 离线可用',
      refresh: '刷新',
      magPrefix: 'M'
    },
    ko: {
      title: '지진 정보 및 대피소',
      shelterBtn: '가까운 대피소',
      loading: '최근 지진 정보를 확인 중…',
      noData: '최근 지진 정보가 없습니다.',
      shindo: '진도',
      tsunamiWarn: '쓰나미 주의!',
      tsunamiNone: '쓰나미 우려 없음',
      findingShelter: '가까운 오프라인 대피소 검색 중…',
      shelterFound: '가장 가까운 지진 대피소 (GSI 오프라인):',
      noOrigin: 'GPS를 켜거나 주소를 입력해 가까운 대피소를 찾으세요.',
      noLocalShelter: '이 지역의 오프라인 데이터가 없어 온라인 검색을 엽니다…',
      routeBtn: '길찾기',
      offlineNote: '대피소 데이터: © 국토지리원 (GSI) 오프라인 지원',
      refresh: '새로고침',
      magPrefix: 'M'
    },
    fil: {
      title: 'Lindol at Evacuation Shelter',
      shelterBtn: 'Pinakamalapit na Shelter',
      loading: 'Sinusuri ang kamakailang lindol…',
      noData: 'Walang kamakailang datos ng lindol.',
      shindo: 'Shindo',
      tsunamiWarn: 'Babala ng tsunami!',
      tsunamiNone: 'Walang banta ng tsunami',
      findingShelter: 'Hinahanap ang pinakamalapit na offline shelter…',
      shelterFound: 'Pinakamalapit na shelter sa lindol (GSI offline):',
      noOrigin: 'Buksan ang GPS o maglagay ng address upang mahanap ang shelter.',
      noLocalShelter: 'Walang offline GSI data dito — binubuksan ang online search…',
      routeBtn: 'Direksyon',
      offlineNote: 'Datos ng shelter: © GSI Japan (offline)',
      refresh: 'I-refresh',
      magPrefix: 'M'
    },
    ne: {
      title: 'भूकम्प र आश्रयस्थल',
      shelterBtn: 'नजिकको आश्रयस्थल',
      loading: 'हालको भूकम्प जानकारी जाँच हुँदैछ…',
      noData: 'हालैको भूकम्प डेटा छैन।',
      shindo: 'सिन्दो',
      tsunamiWarn: 'सुनामी चेतावनी!',
      tsunamiNone: 'सुनामी खतरा छैन',
      findingShelter: 'नजिकको अफलाइन आश्रयस्थल खोजिँदैछ…',
      shelterFound: 'नजिकका भूकम्प आश्रयस्थलहरू (GSI अफलाइन):',
      noOrigin: 'नजिकको आश्रयस्थल खोज्न GPS खोल्नुहोस् वा ठेगाना हाल्नुहोस्।',
      noLocalShelter: 'यहाँ अफलाइन GSI डेटा छैन — अनलाइन नक्सा खोलिँदैछ…',
      routeBtn: 'बाटो',
      offlineNote: 'आश्रयस्थल डेटा: © GSI Japan (अफलाइन)',
      refresh: 'ताजा पार्नुहोस्',
      magPrefix: 'M'
    },
    id: {
      title: 'Gempa & Tempat Evakuasi',
      shelterBtn: 'Evakuasi Terdekat',
      loading: 'Memeriksa info gempa terbaru…',
      noData: 'Belum ada data gempa terbaru.',
      shindo: 'Shindo',
      tsunamiWarn: 'Peringatan tsunami!',
      tsunamiNone: 'Tidak ada risiko tsunami',
      findingShelter: 'Mencari tempat evakuasi offline terdekat…',
      shelterFound: 'Tempat evakuasi gempa terdekat (GSI offline):',
      noOrigin: 'Aktifkan GPS atau masukkan alamat untuk mencari tempat evakuasi.',
      noLocalShelter: 'Belum ada data offline GSI di area ini — membuka pencarian online…',
      routeBtn: 'Rute',
      offlineNote: 'Data evakuasi: © GSI Japan (offline)',
      refresh: 'Segarkan',
      magPrefix: 'M'
    },
    my: {
      title: 'ငလျင်သတင်းနှင့် ခိုလှုံရာနေရာ',
      shelterBtn: 'အနီးဆုံး ခိုလှုံရာ',
      loading: 'နောက်ဆုံးငလျင်သတင်း စစ်ဆေးနေသည်…',
      noData: 'မကြာသေးမီက ငလျင်ဒေတာ မရှိပါ။',
      shindo: 'ပြင်းအား',
      tsunamiWarn: 'ဆူနာမီ သတိပေးချက်!',
      tsunamiNone: 'ဆူနာမီ အန္တရာယ်မရှိပါ',
      findingShelter: 'အနီးဆုံး အော့ဖ်လိုင်းခိုလှုံရာ ရှာနေသည်…',
      shelterFound: 'အနီးဆုံး ငလျင်ခိုလှုံရာများ (GSI အော့ဖ်လိုင်း):',
      noOrigin: 'ခိုလှုံရာရှာရန် GPS ဖွင့်ပါ သို့မဟုတ် လိပ်စာထည့်ပါ။',
      noLocalShelter: 'ဤနေရာတွင် အော့ဖ်လိုင်း GSI ဒေတာမရှိပါ — အွန်လိုင်းဖွင့်နေသည်…',
      routeBtn: 'လမ်းညွှန်',
      offlineNote: 'ခိုလှုံရာဒေတာ - © GSI Japan (အော့ဖ်လိုင်း)',
      refresh: 'ပြန်လည်စစ်ဆေး',
      magPrefix: 'M'
    },
    'pt-BR': {
      title: 'Terremotos e Abrigos',
      shelterBtn: 'Abrigo mais próximo',
      loading: 'Verificando terremotos recentes…',
      noData: 'Sem dados recentes de terremoto.',
      shindo: 'Shindo',
      tsunamiWarn: 'Alerta de tsunami!',
      tsunamiNone: 'Sem risco de tsunami',
      findingShelter: 'Buscando abrigo offline mais próximo…',
      shelterFound: 'Abrigos sísmicos mais próximos (GSI offline):',
      noOrigin: 'Ative o GPS ou digite um endereço para encontrar um abrigo.',
      noLocalShelter: 'Sem dados offline do GSI aqui — abrindo busca online…',
      routeBtn: 'Rota',
      offlineNote: 'Dados de abrigos: © GSI Japan (offline)',
      refresh: 'Atualizar',
      magPrefix: 'M'
    }
  };

  var opts = null;
  var cardEl = null;
  var statusEl = null;
  var quakeEl = null;
  var shelterListEl = null;
  var shelterBtnEl = null;
  var shelterIndexPromise = null;
  var shelterTileCache = Object.create(null);
  var lastQuake = null;

  function getLang(override) {
    if (override && LABELS[override]) return override;
    if (override) {
      var ob = String(override).split('-')[0];
      if (LABELS[ob]) return ob;
    }
    try {
      var dl = document.documentElement && document.documentElement.getAttribute('lang');
      if (dl && LABELS[dl]) return dl;
      if (dl) {
        var db = String(dl).split('-')[0];
        if (LABELS[db]) return db;
      }
    } catch (e) {}
    return 'vi';
  }

  function t(key, lang) {
    var l = getLang(lang);
    return (LABELS[l] && LABELS[l][key]) || LABELS.en[key] || key;
  }

  function formatScale(code) {
    return SCALE_MAP[Number(code)] || '?';
  }

  function hasTsunamiRisk(domesticTsunami) {
    var s = String(domesticTsunami || '').trim();
    return !!s && s !== 'None' && s !== 'Unknown' && s !== 'Checking';
  }

  function parseQuakeRecord(rec) {
    if (!rec || Number(rec.code) !== 551 || !rec.earthquake) return null;
    var eq = rec.earthquake;
    var hypo = eq.hypocenter || {};
    var maxScale = Number(eq.maxScale);
    if (!isFinite(maxScale) || maxScale < 0) maxScale = 0;
    var mag = Number(hypo.magnitude);
    return {
      id: String(rec.id || ''),
      time: String(eq.time || rec.time || ''),
      place: String(hypo.name || ''),
      magnitude: isFinite(mag) && mag >= 0 ? mag : null,
      depth: isFinite(Number(hypo.depth)) ? Number(hypo.depth) : null,
      maxScale: maxScale,
      scaleText: formatScale(maxScale),
      tsunami: String(eq.domesticTsunami || 'None'),
      tsunamiRisk: hasTsunamiRisk(eq.domesticTsunami),
      isStrong: maxScale >= 30
    };
  }

  function pickLatestQuake(records) {
    if (!Array.isArray(records) || !records.length) return null;
    for (var i = 0; i < records.length; i++) {
      var parsed = parseQuakeRecord(records[i]);
      if (parsed && parsed.place) return parsed;
    }
    return null;
  }

  function haversine(lat1, lon1, lat2, lon2) {
    var R = 6371000;
    var rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad;
    var dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingArrow(lat1, lon1, lat2, lon2) {
    var rad = Math.PI / 180;
    var dLon = (lon2 - lon1) * rad;
    var y = Math.sin(dLon) * Math.cos(lat2 * rad);
    var x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos(dLon);
    var deg = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    return ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][Math.round(deg / 45) % 8];
  }

  function fmtDist(m) {
    return m < 1000 ? Math.max(1, Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(1) + ' km';
  }

  function matchShelterTileKeys(idx, lat, lon, radiusM) {
    if (!idx || !idx.tiles || !idx.tileStep) return [];
    var step = Number(idx.tileStep) || 0.25;
    var dec = idx.tileDecimals != null ? Number(idx.tileDecimals) : 2;
    var padDeg = Math.max(0.02, ((radiusM || 6000) / 111320) + 0.01);
    var minLa = Math.floor((lat - padDeg) / step) * step;
    var maxLa = Math.floor((lat + padDeg) / step) * step;
    var minLo = Math.floor((lon - padDeg * 1.3) / step) * step;
    var maxLo = Math.floor((lon + padDeg * 1.3) / step) * step;
    var keys = [];
    for (var la = minLa; la <= maxLa + 1e-6; la += step) {
      for (var lo = minLo; lo <= maxLo + 1e-6; lo += step) {
        var k = la.toFixed(dec) + '_' + lo.toFixed(dec);
        if (idx.tiles[k]) keys.push(k);
      }
    }
    return keys;
  }

  function loadShelterIndex() {
    if (!shelterIndexPromise) {
      shelterIndexPromise = fetch('data/shelters/index.json')
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .catch(function (err) { shelterIndexPromise = null; throw err; });
    }
    return shelterIndexPromise;
  }

  function loadShelterTile(dir, key) {
    if (shelterTileCache[key]) return Promise.resolve(shelterTileCache[key]);
    var url = dir.replace(/\/$/, '') + '/' + encodeURIComponent(key) + '.json';
    return fetch(url)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (rows) {
        var list = Array.isArray(rows) ? rows : [];
        shelterTileCache[key] = list;
        return list;
      });
  }

  function findNearestShelters(lat, lon, limit) {
    var maxItems = limit || 3;
    return loadShelterIndex().then(function (idx) {
      var keys = matchShelterTileKeys(idx, lat, lon, 8000);
      if (!keys.length) return [];
      var dir = idx.tilesDir || 'data/shelters/tiles';
      return Promise.all(keys.map(function (k) {
        return loadShelterTile(dir, k).catch(function () { return []; });
      })).then(function (chunks) {
        var all = [];
        chunks.forEach(function (arr) {
          for (var i = 0; i < arr.length; i++) {
            var s = arr[i];
            if (!s || !isFinite(s.lat) || !isFinite(s.lon) || !s.n) continue;
            var d = haversine(lat, lon, s.lat, s.lon);
            all.push({
              lat: s.lat,
              lon: s.lon,
              name: s.n,
              address: s.a || '',
              hazards: s.h || 'q',
              dist: d,
              arrow: bearingArrow(lat, lon, s.lat, s.lon)
            });
          }
        });
        all.sort(function (a, b) { return a.dist - b.dist; });
        return all.slice(0, maxItems);
      });
    });
  }

  function loadCachedQuake() {
    try {
      var raw = localStorage.getItem(LAST_QUAKE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && parsed.place ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function saveCachedQuake(q) {
    if (!q) return;
    try { localStorage.setItem(LAST_QUAKE_KEY, JSON.stringify(q)); } catch (e) {}
  }

  function fetchWithTimeout(url, ms) {
    var ac = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ac ? setTimeout(function () { try { ac.abort(); } catch (e) {} }, ms) : null;
    return fetch(url, ac ? { signal: ac.signal } : undefined)
      .then(function (res) { if (timer) clearTimeout(timer); return res; })
      .catch(function (err) { if (timer) clearTimeout(timer); throw err; });
  }

  function renderQuakeInfo() {
    if (!quakeEl || !cardEl) return;
    quakeEl.textContent = '';
    if (!lastQuake) {
      cardEl.classList.remove('is-alert');
      var empty = document.createElement('p');
      empty.className = 'quake-empty';
      empty.textContent = t('noData');
      quakeEl.appendChild(empty);
      return;
    }
    cardEl.classList.toggle('is-alert', !!(lastQuake.isStrong || lastQuake.tsunamiRisk));
    var badge = document.createElement('span');
    badge.className = 'quake-shindo' + (lastQuake.maxScale >= 45 ? ' is-high' : (lastQuake.maxScale >= 30 ? ' is-mid' : ''));
    badge.textContent = t('shindo') + ' ' + lastQuake.scaleText;

    var info = document.createElement('div');
    info.className = 'quake-info';
    var top = document.createElement('strong');
    var magTxt = lastQuake.magnitude != null ? (' · ' + t('magPrefix') + lastQuake.magnitude.toFixed(1)) : '';
    top.textContent = lastQuake.place + magTxt;
    info.appendChild(top);

    var sub = document.createElement('small');
    sub.textContent = lastQuake.time + ' · ' + t(lastQuake.tsunamiRisk ? 'tsunamiWarn' : 'tsunamiNone');
    info.appendChild(sub);

    quakeEl.appendChild(badge);
    quakeEl.appendChild(info);
  }

  function fetchQuakes() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      lastQuake = loadCachedQuake();
      renderQuakeInfo();
      return Promise.resolve(lastQuake);
    }
    if (statusEl) statusEl.textContent = t('loading');
    return fetchWithTimeout(P2PQUAKE_URL, FETCH_TIMEOUT_MS)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (rows) {
        var latest = pickLatestQuake(rows);
        if (latest) {
          lastQuake = latest;
          saveCachedQuake(latest);
        }
        if (statusEl) statusEl.textContent = '';
        renderQuakeInfo();
        return lastQuake;
      })
      .catch(function () {
        if (statusEl) statusEl.textContent = '';
        lastQuake = loadCachedQuake();
        renderQuakeInfo();
        return lastQuake;
      });
  }

  function resolveOrigin() {
    if (window.WCMaps && typeof WCMaps.getActiveOrigin === 'function') {
      var cur = WCMaps.getActiveOrigin();
      if (cur && isFinite(cur.lat) && isFinite(cur.lon)) return Promise.resolve(cur);
    }
    if (window.WCMaps && typeof WCMaps.requestGps === 'function') {
      return WCMaps.requestGps(false);
    }
    return Promise.reject(new Error('no-origin'));
  }

  function renderShelterResults(items) {
    if (!shelterListEl) return;
    shelterListEl.textContent = '';
    if (!items || !items.length) {
      shelterListEl.hidden = true;
      return;
    }
    items.forEach(function (it) {
      var li = document.createElement('li');
      li.className = 'shelter-item';
      var info = document.createElement('div');
      info.className = 'shelter-info';
      var st = document.createElement('strong');
      st.textContent = it.arrow + ' ' + it.name;
      info.appendChild(st);
      var meta = document.createElement('small');
      meta.textContent = fmtDist(it.dist) + (it.address ? (' · ' + it.address) : '');
      info.appendChild(meta);

      var go = document.createElement('button');
      go.type = 'button';
      go.className = 'btn btn-solid shelter-route-btn';
      go.textContent = '🧭 ' + t('routeBtn');
      go.addEventListener('click', function () {
        if (window.WCMaps && typeof WCMaps.openRouteTo === 'function') {
          WCMaps.openRouteTo({
            lat: it.lat,
            lon: it.lon,
            name: it.name,
            sub: it.address || '',
            catKey: 'evacuationShelter'
          });
        }
      });

      li.appendChild(info);
      li.appendChild(go);
      shelterListEl.appendChild(li);
    });
    shelterListEl.hidden = false;
  }

  function onTapNearestShelter() {
    if (!statusEl) return;
    statusEl.textContent = t('findingShelter');
    if (shelterListEl) { shelterListEl.hidden = true; shelterListEl.textContent = ''; }
    resolveOrigin()
      .then(function (origin) {
        return findNearestShelters(origin.lat, origin.lon, 3);
      })
      .then(function (items) {
        if (!items.length) {
          statusEl.textContent = t('noLocalShelter');
          if (window.WCMaps && typeof WCMaps.openCategory === 'function') {
            WCMaps.openCategory('evacuationShelter');
          }
          return;
        }
        statusEl.textContent = t('shelterFound');
        renderShelterResults(items);
      })
      .catch(function () {
        statusEl.textContent = t('noOrigin');
        if (opts && opts.toast) opts.toast(t('noOrigin'));
      });
  }

  function applyI18n() {
    if (!cardEl) return;
    var h = cardEl.querySelector('.quake-title');
    if (h) h.textContent = '🛟 ' + t('title');
    if (shelterBtnEl) shelterBtnEl.textContent = '🛟 ' + t('shelterBtn');
    var refBtn = cardEl.querySelector('.quake-refresh-btn');
    if (refBtn) {
      refBtn.title = t('refresh');
      refBtn.setAttribute('aria-label', t('refresh'));
    }
    var attr = cardEl.querySelector('.quake-attr');
    if (attr) attr.textContent = t('offlineNote');
    renderQuakeInfo();
  }

  function buildUi() {
    if (typeof document === 'undefined') return;
    var panel = document.getElementById('panel-wc');
    if (!panel || document.getElementById('quake-card')) return;

    cardEl = document.createElement('section');
    cardEl.id = 'quake-card';
    cardEl.className = 'quake-card';
    cardEl.setAttribute('aria-label', t('title'));

    var head = document.createElement('div');
    head.className = 'quake-head';
    var title = document.createElement('h2');
    title.className = 'quake-title';
    head.appendChild(title);

    var refBtn = document.createElement('button');
    refBtn.type = 'button';
    refBtn.className = 'quake-refresh-btn';
    refBtn.textContent = '↻';
    refBtn.addEventListener('click', fetchQuakes);
    head.appendChild(refBtn);
    cardEl.appendChild(head);

    quakeEl = document.createElement('div');
    quakeEl.className = 'quake-row';
    cardEl.appendChild(quakeEl);

    var actions = document.createElement('div');
    actions.className = 'quake-actions';
    shelterBtnEl = document.createElement('button');
    shelterBtnEl.type = 'button';
    shelterBtnEl.id = 'nearest-shelter-btn';
    shelterBtnEl.className = 'btn btn-solid quake-shelter-btn';
    shelterBtnEl.addEventListener('click', onTapNearestShelter);
    actions.appendChild(shelterBtnEl);
    cardEl.appendChild(actions);

    statusEl = document.createElement('p');
    statusEl.className = 'quake-status';
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');
    cardEl.appendChild(statusEl);

    shelterListEl = document.createElement('ul');
    shelterListEl.className = 'shelter-list';
    shelterListEl.hidden = true;
    cardEl.appendChild(shelterListEl);

    var attr = document.createElement('p');
    attr.className = 'quake-attr';
    cardEl.appendChild(attr);

    var offlineWc = document.getElementById('offline-wc');
    if (offlineWc && offlineWc.parentNode === panel) panel.insertBefore(cardEl, offlineWc);
    else panel.appendChild(cardEl);

    applyI18n();
  }

  function init(config) {
    opts = config || {};
    lastQuake = loadCachedQuake();
    buildUi();
    fetchQuakes();
  }

  var api = {
    P2PQUAKE_URL: P2PQUAKE_URL,
    LAST_QUAKE_KEY: LAST_QUAKE_KEY,
    SCALE_MAP: SCALE_MAP,
    formatScale: formatScale,
    hasTsunamiRisk: hasTsunamiRisk,
    parseQuakeRecord: parseQuakeRecord,
    pickLatestQuake: pickLatestQuake,
    matchShelterTileKeys: matchShelterTileKeys,
    findNearestShelters: findNearestShelters,
    fetchQuakes: fetchQuakes,
    label: t,
    init: init,
    onLanguageChange: applyI18n
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCDisaster = api;
})();

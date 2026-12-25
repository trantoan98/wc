/* Real-time Japan earthquake alerts (P2PQuake public API) + 1-tap offline GSI evacuation shelter finder */
(function () {
  'use strict';

  var P2PQUAKE_URL = 'https://api.p2pquake.net/v2/history?codes=551&limit=15';
  var LAST_QUAKE_KEY = 'wc-last-quake';
  var QUAKE_HISTORY_KEY = 'wc-quake-history-v1';
  var LAST_ALERTED_KEY = 'wc-last-notified-quake-id';
  var MAX_HISTORY_ITEMS = 30;
  var POLL_INTERVAL_MS = 60000;
  var FETCH_TIMEOUT_MS = 7000;

  var SCALE_MAP = {
    10: '1', 20: '2', 30: '3', 40: '4',
    45: '5-', 50: '5+', 55: '6-', 60: '6+', 70: '7'
  };
  var ALERT_PREFS_KEY = 'wc-quake-alert-prefs';
  var ALERT_PREFS_CACHE = 'wc-alert-prefs-v1';
  var QUAKE_PREFS_URL = '/__wc_alert_prefs__';
  var QUAKE_SYNC_TAG = 'wc-quake-check';
  var ALERT_SCALES = [10, 20, 30, 40, 45, 50, 55, 60, 70];

  var TTS_LANG_MAP = {
    vi: 'vi-VN',
    ja: 'ja-JP',
    en: 'en-US',
    zh: 'zh-CN',
    ko: 'ko-KR',
    fil: 'fil-PH',
    ne: 'ne-NP',
    id: 'id-ID',
    my: 'my-MM',
    'pt-BR': 'pt-BR',
    pt: 'pt-BR'
  };

  var PUSH_LABELS = {
    vi: {
      toggle: 'Cảnh báo đẩy (động đất / sóng thần)',
      prefLabel: 'Tỉnh theo dõi',
      allJapan: 'Toàn Nhật Bản',
      minScaleLabel: 'Cường độ (Shindo) tối thiểu',
      tsunamiLabel: 'Nhận cảnh báo sóng thần',
      flashLabel: 'Nháy đèn flash / màn hình',
      vibrateLabel: 'Rung mạnh khi có cảnh báo',
      speakLabel: 'Đọc to nội dung nguy hiểm theo ngôn ngữ',
      stopAlertBtn: 'Dừng cảnh báo',
      historyTitle: 'Lịch sử động đất gần đây',
      historyEmpty: 'Chưa có lịch sử động đất được lưu.',
      clearHistoryBtn: 'Xóa lịch sử',
      historyCleared: 'Đã xóa lịch sử động đất.',
      localAlertTitle: '🚨 Động đất tại {pref} (Shindo {s})',
      enableBtn: 'Bật cảnh báo đẩy',
      disableBtn: 'Tắt cảnh báo',
      testBtn: 'Thử thông báo',
      statusOff: 'Chưa bật cảnh báo đẩy.',
      statusDenied: 'Trình duyệt đang chặn thông báo — hãy bật lại trong Cài đặt.',
      statusWebPush: 'Đang bật Web Push (Supabase + VAPID).',
      statusPeriodic: 'Đang bật kiểm tra nền định kỳ (Periodic Sync).',
      statusForeground: 'Đã bật lọc cảnh báo (kiểm tra khi mở app; cần VAPID để đẩy khi đóng app).',
      testTitle: '⚠️ Thử nghiệm cảnh báo động đất (Shindo 4)',
      testBody: 'Nhấn nút bên dưới để mở ngay nơi lánh nạn gần nhất.',
      testSent: 'Đã gửi thông báo thử nghiệm!'
    },
    ja: {
      toggle: '地震・津波のプッシュ通知',
      prefLabel: '対象都道府県',
      allJapan: '全国',
      minScaleLabel: '最小震度',
      tsunamiLabel: '津波警報も受け取る',
      flashLabel: 'フラッシュ点滅（ライト／画面）',
      vibrateLabel: 'バイブレーションで警告',
      speakLabel: '危険内容を音声で読み上げ',
      stopAlertBtn: '警告を停止',
      historyTitle: '最近の地震履歴',
      historyEmpty: '保存された地震履歴はありません。',
      clearHistoryBtn: '履歴を削除',
      historyCleared: '地震履歴を削除しました。',
      localAlertTitle: '🚨 {pref}で地震（震度{s}）',
      enableBtn: '通知を有効にする',
      disableBtn: '通知をオフにする',
      testBtn: 'テスト通知',
      statusOff: 'プッシュ通知はオフです。',
      statusDenied: '通知がブロックされています。ブラウザ設定で許可してください。',
      statusWebPush: 'Web Push（Supabase + VAPID）で有効中。',
      statusPeriodic: '定期バックグラウンド同期で有効中。',
      statusForeground: 'アプリ表示中に監視中（バックグラウンド配信には VAPID 設定が必要）。',
      testTitle: '⚠️ 地震アラート テスト（震度4）',
      testBody: '下のボタンから最寄りの避難場所を開けます。',
      testSent: 'テスト通知を送信しました！'
    },
    en: {
      toggle: 'Earthquake / Tsunami Push Alerts',
      prefLabel: 'Prefecture filter',
      allJapan: 'All Japan',
      minScaleLabel: 'Minimum Shindo',
      tsunamiLabel: 'Include tsunami warnings',
      flashLabel: 'Flash torch / screen strobe',
      vibrateLabel: 'Strong vibration alert',
      speakLabel: 'Read danger alert aloud in your language',
      stopAlertBtn: 'Stop alert',
      historyTitle: 'Recent earthquake history',
      historyEmpty: 'No saved earthquake history.',
      clearHistoryBtn: 'Clear history',
      historyCleared: 'Earthquake history cleared.',
      localAlertTitle: '🚨 Earthquake in {pref} (Shindo {s})',
      enableBtn: 'Enable alerts',
      disableBtn: 'Disable alerts',
      testBtn: 'Test notification',
      statusOff: 'Push alerts are off.',
      statusDenied: 'Notifications are blocked in browser settings.',
      statusWebPush: 'Active via Web Push (Supabase + VAPID).',
      statusPeriodic: 'Active via Periodic Background Sync.',
      statusForeground: 'Filter active in foreground (configure VAPID for background push).',
      testTitle: '⚠️ Test Earthquake Alert (Shindo 4)',
      testBody: 'Tap the action button below to open the nearest shelter.',
      testSent: 'Test notification sent!'
    }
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

    var trLatest = translateEpicenter(lastQuake.place);
    if (trLatest.romaji) {
      var romL = document.createElement('span');
      romL.className = 'quake-history-romaji';
      romL.textContent = 'Romaji: ' + trLatest.romaji;
      info.appendChild(romL);
    }
    if (trLatest.en) {
      var enL = document.createElement('span');
      enL.className = 'quake-history-en';
      enL.textContent = 'EN: ' + trLatest.en;
      info.appendChild(enL);
    }

    var sub = document.createElement('small');
    sub.textContent = lastQuake.time + ' · ' + t(lastQuake.tsunamiRisk ? 'tsunamiWarn' : 'tsunamiNone');
    info.appendChild(sub);

    quakeEl.appendChild(badge);
    quakeEl.appendChild(info);
  }

  var quakeHistory = [];
  var historySumEl = null;
  var historyListEl = null;
  var historyClearBtn = null;
  var pollTimer = null;

  function loadQuakeHistory() {
    try {
      var raw = localStorage.getItem(QUAKE_HISTORY_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter(function (q) { return q && q.place; }).slice(0, MAX_HISTORY_ITEMS) : [];
    } catch (e) {
      return [];
    }
  }

  function mergeAndSaveQuakeHistory(parsedList) {
    var existing = loadQuakeHistory();
    var seen = Object.create(null);
    var merged = [];
    (parsedList || []).concat(existing).forEach(function (q) {
      if (!q || !q.place) return;
      var k = q.id || (q.time + '_' + q.place);
      if (seen[k]) return;
      seen[k] = true;
      merged.push(q);
    });
    merged = merged.slice(0, MAX_HISTORY_ITEMS);
    quakeHistory = merged;
    try { localStorage.setItem(QUAKE_HISTORY_KEY, JSON.stringify(merged)); } catch (e) {}
    return merged;
  }

  function clearQuakeHistory() {
    quakeHistory = [];
    lastQuake = null;
    try {
      localStorage.removeItem(QUAKE_HISTORY_KEY);
      localStorage.removeItem(LAST_QUAKE_KEY);
    } catch (e) {}
    renderQuakeInfo();
    renderQuakeHistory();
    if (opts && opts.toast) opts.toast(pt('historyCleared'), 'ok');
    return true;
  }

  var QUAKE_AREAS = [
    ['伊豆大島', 'Izu Oshima', 'Izu Oshima'],
    ['小笠原諸島', 'Ogasawara Shoto', 'Ogasawara Islands'],
    ['トカラ列島', 'Tokara Retto', 'Tokara Islands'],
    ['奄美大島', 'Amami Oshima', 'Amami Oshima'],
    ['沖縄本島', 'Okinawa Honto', 'Okinawa Main Island'],
    ['宮古島', 'Miyakojima', 'Miyako Island'],
    ['石垣島', 'Ishigakijima', 'Ishigaki Island'],
    ['与那国島', 'Yonagunijima', 'Yonaguni Island'],
    ['八重山', 'Yaeyama', 'Yaeyama'],
    ['能登半島', 'Noto Hanto', 'Noto Peninsula'],
    ['房総半島', 'Boso Hanto', 'Boso Peninsula'],
    ['紀伊半島', 'Kii Hanto', 'Kii Peninsula'],
    ['三浦半島', 'Miura Hanto', 'Miura Peninsula'],
    ['伊豆半島', 'Izu Hanto', 'Izu Peninsula'],
    ['薩摩半島', 'Satsuma Hanto', 'Satsuma Peninsula'],
    ['大隅半島', 'Osumi Hanto', 'Osumi Peninsula'],
    ['三陸', 'Sanriku', 'Sanriku'],
    ['十勝', 'Tokachi', 'Tokachi'],
    ['根室', 'Nemuro', 'Nemuro'],
    ['胆振', 'Iburi', 'Iburi'],
    ['日高', 'Hidaka', 'Hidaka'],
    ['石狩', 'Ishikari', 'Ishikari'],
    ['釧路', 'Kushiro', 'Kushiro'],
    ['網走', 'Abashiri', 'Abashiri'],
    ['宗谷', 'Soya', 'Soya'],
    ['留萌', 'Rumoi', 'Rumoi'],
    ['渡島', 'Oshima', 'Oshima'],
    ['檜山', 'Hiyama', 'Hiyama'],
    ['上川', 'Kamikawa', 'Kamikawa'],
    ['空知', 'Sorachi', 'Sorachi'],
    ['後志', 'Shiribeshi', 'Shiribeshi'],
    ['津軽', 'Tsugaru', 'Tsugaru'],
    ['下北', 'Shimokita', 'Shimokita'],
    ['播磨', 'Harima', 'Harima'],
    ['日向', 'Hyuga', 'Hyuga'],
    ['周防', 'Suo', 'Suo'],
    ['伊予', 'Iyo', 'Iyo'],
    ['安芸', 'Aki', 'Aki'],
    ['豊後', 'Bungo', 'Bungo'],
    ['紀伊', 'Kii', 'Kii'],
    ['相模', 'Sagami', 'Sagami'],
    ['駿河', 'Suruga', 'Suruga'],
    ['伊勢', 'Ise', 'Ise'],
    ['三河', 'Mikawa', 'Mikawa'],
    ['遠州', 'Enshu', 'Enshu'],
    ['熊野', 'Kumano', 'Kumano'],
    ['有明', 'Ariake', 'Ariake'],
    ['天草', 'Amakusa', 'Amakusa'],
    ['橘', 'Tachibana', 'Tachibana'],
    ['八丈島', 'Hachijojima', 'Hachijo Island'],
    ['三宅島', 'Miyakejima', 'Miyake Island'],
    ['新島', 'Niijima', 'Niijima'],
    ['神津島', 'Kozushima', 'Kozu Island'],
    ['父島', 'Chichijima', 'Chichijima'],
    ['鳥島', 'Torishima', 'Torishima'],
    ['硫黄島', 'Iwoto', 'Iwo Jima'],
    ['種子島', 'Tanegashima', 'Tanegashima'],
    ['屋久島', 'Yakushima', 'Yakushima'],
    ['五島', 'Goto', 'Goto'],
    ['対馬', 'Tsushima', 'Tsushima'],
    ['佐渡', 'Sado', 'Sado'],
    ['隠岐', 'Oki', 'Oki'],
    ['淡路島', 'Awajishima', 'Awaji Island'],
    ['小豆島', 'Shodoshima', 'Shodoshima'],
    ['若狭', 'Wakasa', 'Wakasa'],
    ['東京湾', 'Tokyo-wan', 'Tokyo Bay'],
    ['相模湾', 'Sagami-wan', 'Sagami Bay'],
    ['駿河湾', 'Suruga-wan', 'Suruga Bay'],
    ['伊勢湾', 'Ise-wan', 'Ise Bay'],
    ['大阪湾', 'Osaka-wan', 'Osaka Bay'],
    ['内浦湾', 'Uchiura-wan', 'Uchiura Bay'],
    ['鹿児島湾', 'Kagoshima-wan', 'Kagoshima Bay'],
    ['富山湾', 'Toyama-wan', 'Toyama Bay'],
    ['陸奥湾', 'Mutsu-wan', 'Mutsu Bay'],
    ['瀬戸内海', 'Seto Naikai', 'Seto Inland Sea'],
    ['日本海', 'Nihonkai', 'Sea of Japan'],
    ['東シナ海', 'Higashi Shina-kai', 'East China Sea'],
    ['オホーツク海', 'Ohotsuku-kai', 'Sea of Okhotsk'],
    ['千島', 'Chishima', 'Kuril'],
    ['台湾', 'Taiwan', 'Taiwan'],
    ['カムチャツカ', 'Kamuchatsuka', 'Kamchatka'],
    ['関東', 'Kanto', 'Kanto'],
    ['東海', 'Tokai', 'Tokai'],
    ['南海', 'Nankai', 'Nankai'],
    ['会津', 'Aizu', 'Aizu'],
    ['中越', 'Chuetsu', 'Chuetsu'],
    ['上越', 'Joetsu', 'Joetsu'],
    ['下越', 'Kaetsu', 'Kaetsu'],
    ['能登', 'Noto', 'Noto'],
    ['飛騨', 'Hida', 'Hida'],
    ['美濃', 'Mino', 'Mino'],
    ['尾張', 'Owari', 'Owari'],
    ['丹波', 'Tamba', 'Tamba'],
    ['但馬', 'Tajima', 'Tajima'],
    ['紀北', 'Kihoku', 'Northern Wakayama'],
    ['紀南', 'Kinan', 'Southern Wakayama'],
    ['石見', 'Iwami', 'Iwami'],
    ['出雲', 'Izumo', 'Izumo'],
    ['筑後', 'Chikugo', 'Chikugo'],
    ['筑豊', 'Chikuho', 'Chikuho'],
    ['薩摩', 'Satsuma', 'Satsuma'],
    ['大隅', 'Osumi', 'Osumi'],
    ['阿蘇', 'Aso', 'Aso'],
    ['天草', 'Amakusa', 'Amakusa'],
    ['球磨', 'Kuma', 'Kuma'],
    ['置賜', 'Okitama', 'Okitama'],
    ['庄内', 'Shonai', 'Shonai'],
    ['村山', 'Murayama', 'Murayama'],
    ['最上', 'Mogami', 'Mogami'],
    ['内陸', 'Nairiku', 'Inland'],
    ['沿岸', 'Engan', 'Coast']
  ];

  var QUAKE_DIRS = [
    ['北西部', 'Hokuseibu', 'Northwestern'],
    ['北東部', 'Hokutobu', 'Northeastern'],
    ['南西部', 'Nanseibu', 'Southwestern'],
    ['南東部', 'Nantobu', 'Southeastern'],
    ['東方沖', 'Toho Oki', 'Far East Off'],
    ['西方沖', 'Seiho Oki', 'Far West Off'],
    ['南方沖', 'Nanpo Oki', 'Far South Off'],
    ['北方沖', 'Hoppo Oki', 'Far North Off'],
    ['南東沖', 'Nanto Oki', 'Southeast Off'],
    ['南西沖', 'Nansei Oki', 'Southwest Off'],
    ['北東沖', 'Hokuto Oki', 'Northeast Off'],
    ['北西沖', 'Hokusei Oki', 'Northwest Off'],
    ['北部', 'Hokubu', 'Northern'],
    ['南部', 'Nanbu', 'Southern'],
    ['東部', 'Tobu', 'Eastern'],
    ['西部', 'Seibu', 'Western'],
    ['中部', 'Chubu', 'Central'],
    ['中東部', 'Chutobu', 'East-Central'],
    ['中西部', 'Chuseibu', 'West-Central'],
    ['北西', 'Hokusei', 'Northwest'],
    ['北東', 'Hokuto', 'Northeast'],
    ['南西', 'Nansei', 'Southwest'],
    ['南東', 'Nanto', 'Southeast'],
    ['東側', 'Higashigawa', 'East Side'],
    ['西側', 'Nishigawa', 'West Side'],
    ['南側', 'Minamigawa', 'South Side'],
    ['北側', 'Kitagawa', 'North Side']
  ];

  var QUAKE_SUFFIXES = [
    ['地方', 'Chiho', 'Region'],
    ['近海', 'Kinkai', 'Near'],
    ['沖', 'Oki', 'Off'],
    ['半島', 'Hanto', 'Peninsula'],
    ['列島', 'Retto', 'Islands'],
    ['諸島', 'Shoto', 'Islands'],
    ['海峡', 'Kaikyo', 'Strait'],
    ['水道', 'Suido', 'Channel'],
    ['湾', 'Wan', 'Bay'],
    ['灘', 'Nada', 'Sea'],
    ['沿岸', 'Engan', 'Coast'],
    ['海溝', 'Kaiko', 'Trench'],
    ['海域', 'Kaiiki', 'Waters']
  ];

  function prefSuffixRomaji(ja) {
    if (!ja) return '';
    if (ja.slice(-1) === '都') return '-to';
    if (ja.slice(-1) === '府') return '-fu';
    if (ja.slice(-1) === '県') return '-ken';
    return '';
  }

  function translateEpicenter(placeJa) {
    var raw = String(placeJa || '').trim();
    if (!raw) return { ja: '', romaji: '', en: '' };

    var rest = raw;
    var romParts = [];
    var enPrefixes = [];
    var enBase = '';
    var enSuffixes = [];

    // 1. Match prefecture prefix from WCPrefectures.PREFS (all 47 prefectures)
    var prefs = (typeof window !== 'undefined' && window.WCPrefectures && Array.isArray(window.WCPrefectures.PREFS))
      ? window.WCPrefectures.PREFS
      : [];

    for (var p = 0; p < prefs.length; p++) {
      var pf = prefs[p];
      if (pf && pf.ja && rest.indexOf(pf.ja) === 0) {
        romParts.push(pf.en + prefSuffixRomaji(pf.ja));
        enBase = pf.en;
        rest = rest.slice(pf.ja.length);
        break;
      }
    }

    // 2. Match known seismic areas / bays / islands / seas
    for (var a = 0; a < QUAKE_AREAS.length; a++) {
      var ar = QUAKE_AREAS[a];
      if (rest && rest.indexOf(ar[0]) >= 0) {
        var idx = rest.indexOf(ar[0]);
        if (idx === 0) {
          romParts.push(ar[1]);
          if (enBase) enBase = ar[2] + ', ' + enBase;
          else enBase = ar[2];
          rest = rest.slice(ar[0].length);
          break;
        }
      }
    }

    // 3. Match directional qualifiers (Northwestern, Off East, Northern...)
    for (var d = 0; d < QUAKE_DIRS.length; d++) {
      var dr = QUAKE_DIRS[d];
      if (rest && rest.indexOf(dr[0]) >= 0) {
        romParts.push(dr[1]);
        enPrefixes.push(dr[2]);
        rest = rest.replace(dr[0], '');
        break;
      }
    }

    // 4. Match trailing geographic suffixes (Off, Near, Region, Bay, Sea...)
    var changed = true;
    while (changed && rest) {
      changed = false;
      for (var s = 0; s < QUAKE_SUFFIXES.length; s++) {
        var sf = QUAKE_SUFFIXES[s];
        if (rest.indexOf(sf[0]) === 0) {
          romParts.push(sf[1]);
          if (sf[0] === '沖') enPrefixes.unshift('Off');
          else if (sf[0] === '近海') enPrefixes.unshift('Near');
          else enSuffixes.push(sf[2]);
          rest = rest.slice(sf[0].length);
          changed = true;
          break;
        }
      }
    }

    // 5. Fallback if nothing matched or partial remainder exists
    if (!romParts.length) {
      return { ja: raw, romaji: '', en: '' };
    }
    var leftover = rest.trim();
    if (leftover) romParts.push(leftover);

    var romaji = romParts.join(' ');
    var enStr = [enPrefixes.join(' '), enBase, enSuffixes.join(' ')].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (leftover) enStr = enStr ? (enStr + ' (' + leftover + ')') : leftover;
    return { ja: raw, romaji: romaji, en: enStr };
  }

  function renderQuakeHistory() {
    if (historySumEl) {
      historySumEl.textContent = '📋 ' + pt('historyTitle') + (quakeHistory.length ? (' (' + quakeHistory.length + ')') : '');
    }
    if (historyClearBtn) {
      historyClearBtn.textContent = '🗑️ ' + pt('clearHistoryBtn');
      historyClearBtn.disabled = quakeHistory.length === 0;
    }
    if (!historyListEl) return;
    historyListEl.textContent = '';
    if (!quakeHistory.length) {
      var emp = document.createElement('li');
      emp.className = 'quake-history-empty';
      emp.textContent = pt('historyEmpty');
      historyListEl.appendChild(emp);
      return;
    }
    quakeHistory.forEach(function (q) {
      var li = document.createElement('li');
      li.className = 'quake-history-item';
      var b = document.createElement('span');
      b.className = 'quake-shindo' + (q.maxScale >= 45 ? ' is-high' : (q.maxScale >= 30 ? ' is-mid' : ''));
      b.textContent = t('shindo') + ' ' + q.scaleText;
      var info = document.createElement('div');
      info.className = 'quake-history-info';
      var nm = document.createElement('strong');
      var mTxt = q.magnitude != null ? (' · ' + t('magPrefix') + q.magnitude.toFixed(1)) : '';
      nm.textContent = q.place + mTxt;
      info.appendChild(nm);

      var tr = translateEpicenter(q.place);
      if (tr.romaji) {
        var rom = document.createElement('span');
        rom.className = 'quake-history-romaji';
        rom.textContent = 'Romaji: ' + tr.romaji;
        info.appendChild(rom);
      }
      if (tr.en) {
        var en = document.createElement('span');
        en.className = 'quake-history-en';
        en.textContent = 'EN: ' + tr.en;
        info.appendChild(en);
      }

      var meta = document.createElement('small');
      meta.textContent = q.time + (q.tsunamiRisk ? (' · ' + t('tsunamiWarn')) : '');
      info.appendChild(meta);
      li.appendChild(b);
      li.appendChild(info);
      historyListEl.appendChild(li);
    });
  }

  function detectCurrentPrefectureJa() {
    try {
      if (typeof window !== 'undefined' && window.WCMaps && typeof window.WCMaps.getActiveOrigin === 'function' && window.WCPrefectures && typeof window.WCPrefectures.findPrefecture === 'function') {
        var org = window.WCMaps.getActiveOrigin();
        if (org && isFinite(org.lat) && isFinite(org.lon)) {
          var found = window.WCPrefectures.findPrefecture(org.lat, org.lon, org.label);
          if (found && found.ja) return found.ja;
        }
      }
    } catch (e) {}
    var prefs = getAlertPrefs();
    return prefs.prefJa || '';
  }

  function findPrefScaleInRecord(rec, prefJa) {
    if (!rec || Number(rec.code) !== 551 || !rec.earthquake || !prefJa) return 0;
    var pts = Array.isArray(rec.points) ? rec.points : [];
    if (pts.length) {
      var best = 0;
      for (var i = 0; i < pts.length; i++) {
        if (pts[i] && pts[i].pref === prefJa && (Number(pts[i].scale) || 0) > best) {
          best = Number(pts[i].scale) || 0;
        }
      }
      return best;
    }
    var base = prefJa.replace(/[都道府県]$/, '');
    var hypo = String((rec.earthquake.hypocenter && rec.earthquake.hypocenter.name) || '');
    return (base && hypo.indexOf(base) >= 0) ? (Number(rec.earthquake.maxScale) || 0) : 0;
  }

  function checkImmediatePrefectureAlert(rows, isInitialBoot) {
    if (!Array.isArray(rows) || !rows.length) return false;
    var latestId = String((rows[0] && rows[0].id) || '');
    var savedLast = '';
    try { savedLast = localStorage.getItem(LAST_ALERTED_KEY) || ''; } catch (e) {}

    // Seed on first ever run so we don't blast an old historical earthquake
    if (!savedLast && latestId) {
      try { localStorage.setItem(LAST_ALERTED_KEY, latestId); } catch (e) {}
      if (isInitialBoot) return false;
    }

    var prefJa = detectCurrentPrefectureJa();
    if (!prefJa) return false;

    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var eid = String((r && r.id) || '');
      if (!eid) continue;
      if (savedLast && eid === savedLast) break;
      var sc = findPrefScaleInRecord(r, prefJa);
      if (sc >= 10) {
        try { localStorage.setItem(LAST_ALERTED_KEY, eid); } catch (e) {}
        var parsed = parseQuakeRecord(r);
        var scaleTxt = formatScale(sc);
        var title = pt('localAlertTitle').replace('{pref}', prefJa).replace('{s}', scaleTxt);
        var body = parsed ? (parsed.place + (parsed.tsunamiRisk ? (' · ' + t('tsunamiWarn')) : '')) : '';
        if (cardFoldEl) cardFoldEl.open = true;
        if (cardEl) cardEl.classList.add('is-alert');
        if (typeof navigator !== 'undefined' && navigator.serviceWorker && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          navigator.serviceWorker.ready.then(function (reg) {
            if (reg && typeof reg.showNotification === 'function') {
              reg.showNotification(title, {
                body: body,
                icon: 'assets/icons/icon-192.png',
                tag: 'wc-local-quake-' + eid,
                renotify: true,
                requireInteraction: true,
                vibrate: [300, 150, 300, 150, 600, 150, 300],
                data: { url: './?go=shelter' },
                actions: [{ action: 'shelter', title: t('shelterBtn') }]
              });
            }
          }).catch(function () {});
        }
        triggerEmergencyAlert({ title: title, body: body, lang: getLang() });
        return true;
      }
    }
    if (latestId && savedLast !== latestId) {
      try { localStorage.setItem(LAST_ALERTED_KEY, latestId); } catch (e) {}
    }
    return false;
  }

  function fetchQuakes(fetchOpts) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      lastQuake = loadCachedQuake();
      quakeHistory = loadQuakeHistory();
      renderQuakeInfo();
      renderQuakeHistory();
      return Promise.resolve(lastQuake);
    }
    if (statusEl && !(fetchOpts && fetchOpts.silent)) statusEl.textContent = t('loading');
    return fetchWithTimeout(P2PQUAKE_URL, FETCH_TIMEOUT_MS)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (rows) {
        var parsedAll = Array.isArray(rows) ? rows.map(parseQuakeRecord).filter(function (q) { return q && q.place; }) : [];
        if (parsedAll.length) {
          mergeAndSaveQuakeHistory(parsedAll);
          lastQuake = parsedAll[0];
          saveCachedQuake(lastQuake);
        }
        checkImmediatePrefectureAlert(rows, !!(fetchOpts && fetchOpts.initialBoot));
        if (statusEl) statusEl.textContent = '';
        renderQuakeInfo();
        renderQuakeHistory();
        return lastQuake;
      })
      .catch(function () {
        if (statusEl) statusEl.textContent = '';
        lastQuake = loadCachedQuake();
        quakeHistory = loadQuakeHistory();
        renderQuakeInfo();
        renderQuakeHistory();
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

  var lastShelterOrigin = null;

  function renderShelterResults(items, origin) {
    if (!shelterListEl) return;
    shelterListEl.textContent = '';
    if (!items || !items.length) {
      shelterListEl.hidden = true;
      return;
    }
    var activeOrg = (origin && isFinite(origin.lat) && isFinite(origin.lon)) ? origin : lastShelterOrigin;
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
        var dest = {
          lat: it.lat,
          lon: it.lon,
          name: it.name,
          sub: it.address || '',
          catKey: 'evacuationShelter'
        };
        var goWithOrigin = function (org) {
          if (window.WCMaps && typeof WCMaps.openRouteTo === 'function' && org && isFinite(org.lat) && isFinite(org.lon)) {
            WCMaps.openRouteTo(org, dest, 'walk');
          } else if (typeof window !== 'undefined' && typeof window.open === 'function') {
            var q = encodeURIComponent(it.lat + ',' + it.lon);
            var origParam = (org && isFinite(org.lat) && isFinite(org.lon))
              ? ('&origin=' + encodeURIComponent(org.lat + ',' + org.lon))
              : '';
            window.open('https://www.google.com/maps/dir/?api=1' + origParam + '&destination=' + q + '&travelmode=walking', '_blank', 'noopener');
          }
        };
        if (activeOrg && isFinite(activeOrg.lat) && isFinite(activeOrg.lon)) {
          goWithOrigin(activeOrg);
        } else {
          resolveOrigin()
            .then(function (org) {
              lastShelterOrigin = org;
              goWithOrigin(org);
            })
            .catch(function () {
              if (opts && opts.toast) opts.toast(t('noOrigin'));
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
        lastShelterOrigin = origin;
        return findNearestShelters(origin.lat, origin.lon, 3).then(function (items) {
          return { origin: origin, items: items };
        });
      })
      .then(function (res) {
        var items = res && res.items ? res.items : [];
        if (!items.length) {
          statusEl.textContent = t('noLocalShelter');
          if (window.WCMaps && typeof WCMaps.openCategory === 'function') {
            WCMaps.openCategory('evacuationShelter');
          }
          return;
        }
        statusEl.textContent = t('shelterFound');
        renderShelterResults(items, res.origin);
      })
      .catch(function () {
        statusEl.textContent = t('noOrigin');
        if (opts && opts.toast) opts.toast(t('noOrigin'));
      });
  }

  function pt(key, lang) {
    var l = getLang(lang);
    return (PUSH_LABELS[l] && PUSH_LABELS[l][key]) || PUSH_LABELS.en[key] || key;
  }

  function parseTsunamiRecord(rec) {
    if (!rec || Number(rec.code) !== 552) return null;
    var areas = Array.isArray(rec.areas) ? rec.areas.filter(function (a) { return a && a.name; }) : [];
    return {
      id: String(rec.id || ''),
      code: 552,
      time: String(rec.time || ''),
      cancelled: !!rec.cancelled,
      areas: areas.map(function (a) { return { name: String(a.name), grade: String(a.grade || '') }; })
    };
  }

  function matchesAlertPrefs(rec, prefs) {
    if (!rec || !prefs || !prefs.enabled) return { match: false, scale: 0, isTsunami: false };
    var code = Number(rec.code);
    if (code === 552) {
      return { match: !!(prefs.tsunamiEnabled && !rec.cancelled), scale: 0, isTsunami: true };
    }
    if (code !== 551 || !rec.earthquake) return { match: false, scale: 0, isTsunami: false };
    var minScale = Number(prefs.minScale) || 30;
    var prefJa = String(prefs.prefJa || '');
    var scale = Number(rec.earthquake.maxScale) || 0;
    if (prefJa) {
      var pts = Array.isArray(rec.points) ? rec.points : [];
      if (pts.length) {
        var best = 0;
        for (var i = 0; i < pts.length; i++) {
          if (pts[i] && pts[i].pref === prefJa && (Number(pts[i].scale) || 0) > best) {
            best = Number(pts[i].scale) || 0;
          }
        }
        scale = best;
      } else {
        var base = prefJa.replace(/[都道府県]$/, '');
        var hypo = String((rec.earthquake.hypocenter && rec.earthquake.hypocenter.name) || '');
        if (!base || hypo.indexOf(base) < 0) return { match: false, scale: 0, isTsunami: false };
      }
    }
    return { match: scale >= minScale, scale: scale, isTsunami: false };
  }

  function urlBase64ToUint8Array(base64String) {
    var s = String(base64String || '').trim();
    var padding = '='.repeat((4 - (s.length % 4)) % 4);
    var base64 = (s + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = typeof atob === 'function' ? atob(base64) : '';
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function getAlertPrefs() {
    var defaults = {
      enabled: false,
      prefId: '',
      prefJa: '',
      minScale: 30,
      tsunamiEnabled: true,
      flashEnabled: true,
      vibrateEnabled: true,
      speakEnabled: true,
      mode: 'off',
      lang: getLang()
    };
    try {
      var raw = localStorage.getItem(ALERT_PREFS_KEY);
      if (!raw) return defaults;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaults;
      return {
        enabled: !!parsed.enabled,
        prefId: String(parsed.prefId || ''),
        prefJa: String(parsed.prefJa || ''),
        minScale: ALERT_SCALES.indexOf(Number(parsed.minScale)) >= 0 ? Number(parsed.minScale) : 30,
        tsunamiEnabled: parsed.tsunamiEnabled !== false,
        flashEnabled: parsed.flashEnabled !== false,
        vibrateEnabled: parsed.vibrateEnabled !== false,
        speakEnabled: parsed.speakEnabled !== false,
        mode: String(parsed.mode || 'off'),
        lang: String(parsed.lang || getLang())
      };
    } catch (e) {
      return defaults;
    }
  }

  function syncPrefsToSwCache(prefs) {
    if (typeof caches === 'undefined' || !caches.open || typeof Response === 'undefined') {
      return Promise.resolve(false);
    }
    return caches.open(ALERT_PREFS_CACHE)
      .then(function (cache) {
        return cache.put(QUAKE_PREFS_URL, new Response(JSON.stringify(prefs), {
          headers: { 'Content-Type': 'application/json' }
        }));
      })
      .then(function () { return true; })
      .catch(function () { return false; });
  }

  function saveAlertPrefs(next) {
    var cur = getAlertPrefs();
    var merged = {
      enabled: next && typeof next.enabled === 'boolean' ? next.enabled : cur.enabled,
      prefId: next && next.prefId != null ? String(next.prefId) : cur.prefId,
      prefJa: next && next.prefJa != null ? String(next.prefJa) : cur.prefJa,
      minScale: next && ALERT_SCALES.indexOf(Number(next.minScale)) >= 0 ? Number(next.minScale) : cur.minScale,
      tsunamiEnabled: next && typeof next.tsunamiEnabled === 'boolean' ? next.tsunamiEnabled : cur.tsunamiEnabled,
      flashEnabled: next && typeof next.flashEnabled === 'boolean' ? next.flashEnabled : cur.flashEnabled,
      vibrateEnabled: next && typeof next.vibrateEnabled === 'boolean' ? next.vibrateEnabled : cur.vibrateEnabled,
      speakEnabled: next && typeof next.speakEnabled === 'boolean' ? next.speakEnabled : cur.speakEnabled,
      mode: next && next.mode ? String(next.mode) : cur.mode,
      lang: getLang()
    };
    try { localStorage.setItem(ALERT_PREFS_KEY, JSON.stringify(merged)); } catch (e) {}
    syncPrefsToSwCache(merged);
    return merged;
  }

  function getPushConfig() {
    var base = (typeof window !== 'undefined' && window.WCAuthConfig) || {};
    var saved = (typeof window !== 'undefined' && window.WCAuth && typeof window.WCAuth.getConfig === 'function')
      ? window.WCAuth.getConfig()
      : {};
    var url = String(saved.supabaseUrl || base.supabaseUrl || '').replace(/\/+$/, '');
    var vapid = String(base.vapidPublicKey || '').trim();
    var fnPath = String(base.pushFunctionPath || '/functions/v1/quake-push');
    return {
      supabaseUrl: url,
      anonKey: String(saved.supabaseAnonKey || base.supabaseAnonKey || '').trim(),
      vapidPublicKey: vapid,
      endpoint: url ? (url + fnPath) : '',
      ready: !!(url && vapid)
    };
  }

  function postPushAction(cfg, body) {
    if (!cfg || !cfg.endpoint || typeof fetch !== 'function') return Promise.resolve(false);
    var headers = { 'Content-Type': 'application/json' };
    if (cfg.anonKey) headers.apikey = cfg.anonKey;
    return fetch(cfg.endpoint, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(body)
    }).then(function (r) { return r && r.ok; }).catch(function () { return false; });
  }

  function registerPeriodicSync() {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return Promise.resolve(false);
    return navigator.serviceWorker.ready.then(function (reg) {
      if (!reg || !reg.periodicSync || typeof reg.periodicSync.register !== 'function') return false;
      return reg.periodicSync.register(QUAKE_SYNC_TAG, { minInterval: 15 * 60 * 1000 })
        .then(function () { return true; })
        .catch(function () { return false; });
    }).catch(function () { return false; });
  }

  function subscribeWebPush(prefs) {
    var cfg = getPushConfig();
    if (!cfg.ready || typeof navigator === 'undefined' || !navigator.serviceWorker) return Promise.resolve(false);
    return navigator.serviceWorker.ready.then(function (reg) {
      if (!reg || !reg.pushManager) return false;
      return reg.pushManager.getSubscription().then(function (existing) {
        if (existing) return existing;
        return reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(cfg.vapidPublicKey)
        });
      }).then(function (sub) {
        if (!sub) return false;
        return postPushAction(cfg, {
          action: 'subscribe',
          subscription: sub.toJSON ? sub.toJSON() : sub,
          prefId: prefs.prefId,
          prefJa: prefs.prefJa,
          minScale: prefs.minScale,
          tsunamiEnabled: prefs.tsunamiEnabled,
          lang: getLang()
        });
      });
    }).catch(function () { return false; });
  }

  function unsubscribeWebPush() {
    var cfg = getPushConfig();
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return Promise.resolve(false);
    return navigator.serviceWorker.ready.then(function (reg) {
      if (!reg || !reg.pushManager) return false;
      return reg.pushManager.getSubscription().then(function (sub) {
        if (!sub) return false;
        var ep = sub.endpoint;
        return sub.unsubscribe()
          .then(function () { return postPushAction(cfg, { action: 'unsubscribe', endpoint: ep }); })
          .catch(function () { return false; });
      });
    }).catch(function () { return false; });
  }

  var alertSumEl = null;
  var alertStatusEl = null;
  var alertToggleBtn = null;
  var alertTestBtn = null;
  var alertPrefSel = null;
  var alertScaleSel = null;
  var alertTsunamiChk = null;

  function renderAlertStatus() {
    if (!alertStatusEl || !alertToggleBtn) return;
    var prefs = getAlertPrefs();
    var perm = (typeof Notification !== 'undefined') ? Notification.permission : 'default';
    if (perm === 'denied') {
      alertStatusEl.textContent = '⚠️ ' + pt('statusDenied');
      alertToggleBtn.textContent = '🔔 ' + pt('enableBtn');
      return;
    }
    if (!prefs.enabled) {
      alertStatusEl.textContent = pt('statusOff');
      alertToggleBtn.textContent = '🔔 ' + pt('enableBtn');
      return;
    }
    if (prefs.mode === 'webpush') alertStatusEl.textContent = '✅ ' + pt('statusWebPush');
    else if (prefs.mode === 'periodic') alertStatusEl.textContent = '🔄 ' + pt('statusPeriodic');
    else alertStatusEl.textContent = 'ℹ️ ' + pt('statusForeground');
    alertToggleBtn.textContent = '🔕 ' + pt('disableBtn');
  }

  function enableAlerts() {
    var permPromise = (typeof Notification !== 'undefined' && typeof Notification.requestPermission === 'function')
      ? (Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission())
      : Promise.resolve('unsupported');
    return permPromise.then(function (perm) {
      if (perm === 'denied') {
        renderAlertStatus();
        return getAlertPrefs();
      }
      var prefs = saveAlertPrefs({ enabled: true, mode: 'foreground' });
      return Promise.all([subscribeWebPush(prefs), registerPeriodicSync()]).then(function (res) {
        var mode = res[0] ? 'webpush' : (res[1] ? 'periodic' : 'foreground');
        var updated = saveAlertPrefs({ enabled: true, mode: mode });
        renderAlertStatus();
        if (opts && opts.toast) {
          opts.toast(pt(mode === 'webpush' ? 'statusWebPush' : mode === 'periodic' ? 'statusPeriodic' : 'statusForeground'), 'ok');
        }
        return updated;
      });
    });
  }

  function disableAlerts() {
    var updated = saveAlertPrefs({ enabled: false, mode: 'off' });
    unsubscribeWebPush();
    renderAlertStatus();
    return Promise.resolve(updated);
  }

  var flashOverlayEl = null;
  var flashStopTimer = null;
  var torchInterval = null;
  var torchStream = null;

  function resolveTtsLang(lang) {
    var l = String(lang || getLang() || 'vi');
    if (TTS_LANG_MAP[l]) return TTS_LANG_MAP[l];
    var base = l.split('-')[0];
    return TTS_LANG_MAP[base] || 'ja-JP';
  }

  function speakAlertText(text, lang, onDone) {
    if (!text || typeof window === 'undefined' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') {
      return false;
    }
    try {
      window.speechSynthesis.cancel();
      var utt = new window.SpeechSynthesisUtterance(String(text));
      utt.lang = resolveTtsLang(lang);
      utt.rate = 0.98;
      utt.volume = 1;
      if (typeof onDone === 'function') {
        utt.onend = onDone;
        utt.onerror = onDone;
      }
      window.speechSynthesis.speak(utt);
      return true;
    } catch (e) {
      return false;
    }
  }

  function triggerVibrate() {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { return !!navigator.vibrate([300, 150, 300, 150, 600, 150, 300]); } catch (e) {}
    }
    return false;
  }

  function stopTorchFlash() {
    if (torchInterval) { clearInterval(torchInterval); torchInterval = null; }
    if (torchStream) {
      try {
        var tracks = torchStream.getVideoTracks();
        tracks.forEach(function (tr) {
          try { tr.applyConstraints({ advanced: [{ torch: false }] }); } catch (e) {}
          try { tr.stop(); } catch (e) {}
        });
      } catch (e) {}
      torchStream = null;
    }
  }

  function triggerTorchFlash() {
    stopTorchFlash();
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      return Promise.resolve(false);
    }
    return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      .then(function (stream) {
        torchStream = stream;
        var track = stream.getVideoTracks && stream.getVideoTracks()[0];
        if (!track || typeof track.applyConstraints !== 'function') { stopTorchFlash(); return false; }
        var caps = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
        if (!caps || !caps.torch) { stopTorchFlash(); return false; }
        var on = false;
        var count = 0;
        torchInterval = setInterval(function () {
          on = !on;
          count++;
          try { track.applyConstraints({ advanced: [{ torch: on }] }); } catch (e) {}
          if (count >= 14) stopTorchFlash();
        }, 260);
        return true;
      })
      .catch(function () { return false; });
  }

  function stopVisualAlert() {
    stopTorchFlash();
    if (flashStopTimer) { clearTimeout(flashStopTimer); flashStopTimer = null; }
    if (flashOverlayEl && flashOverlayEl.parentNode) {
      flashOverlayEl.parentNode.removeChild(flashOverlayEl);
    }
    flashOverlayEl = null;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(0); } catch (e) {}
    }
  }

  function stopEmergencyAlert() {
    stopVisualAlert();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
  }

  function showScreenFlashOverlay(title, body, autoCloseMs) {
    if (typeof document === 'undefined' || !document.body) return;
    if (flashOverlayEl && flashOverlayEl.parentNode) flashOverlayEl.parentNode.removeChild(flashOverlayEl);
    var ov = document.createElement('div');
    ov.className = 'alert-flash-overlay';
    ov.setAttribute('role', 'alertdialog');
    ov.setAttribute('aria-live', 'assertive');
    var card = document.createElement('div');
    card.className = 'alert-flash-card';
    var h = document.createElement('h3');
    h.textContent = String(title || pt('testTitle'));
    var p = document.createElement('p');
    p.textContent = String(body || pt('testBody'));
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'alert-flash-stop';
    btn.textContent = pt('stopAlertBtn');
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      stopEmergencyAlert();
    });
    card.appendChild(h);
    card.appendChild(p);
    card.appendChild(btn);
    ov.appendChild(card);
    ov.addEventListener('click', stopEmergencyAlert);
    flashOverlayEl = ov;
    document.body.appendChild(ov);
    if (flashStopTimer) clearTimeout(flashStopTimer);
    flashStopTimer = setTimeout(stopVisualAlert, autoCloseMs || 30000);
  }

  function triggerEmergencyAlert(payload) {
    var prefs = getAlertPrefs();
    var title = (payload && payload.title) || pt('testTitle');
    var body = (payload && payload.body) || pt('testBody');
    var lang = (payload && payload.lang) || getLang();
    var didSpeak = false;
    if (prefs.vibrateEnabled) triggerVibrate();
    if (prefs.speakEnabled) {
      var spoken = [title, body].filter(Boolean).join('. ');
      didSpeak = speakAlertText(spoken.replace(/[⚠️🌊🔔🛟]/g, '').trim(), lang, function () {
        setTimeout(stopVisualAlert, 600);
      });
    }
    if (prefs.flashEnabled) {
      triggerTorchFlash();
      showScreenFlashOverlay(title, body, didSpeak ? 30000 : 5000);
    }
  }

  function sendTestNotification() {
    var title = pt('testTitle');
    var body = pt('testBody');
    var shelterTitle = t('shelterBtn');
    triggerEmergencyAlert({ title: title, body: body, lang: getLang() });
    if (typeof navigator !== 'undefined' && navigator.serviceWorker && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      navigator.serviceWorker.ready.then(function (reg) {
        if (reg && typeof reg.showNotification === 'function') {
          reg.showNotification(title, {
            body: body,
            icon: 'assets/icons/icon-192.png',
            tag: 'wc-quake-test',
            vibrate: [300, 150, 300, 150, 600, 150, 300],
            data: { url: './?go=shelter' },
            actions: [{ action: 'shelter', title: shelterTitle }]
          });
          if (opts && opts.toast) opts.toast(pt('testSent'), 'ok');
        }
      }).catch(function () {});
      return;
    }
    if (opts && opts.toast) opts.toast(title + ' — ' + body);
  }

  function buildAlertPanel(parent) {
    var det = document.createElement('details');
    det.className = 'quake-alert-fold';
    alertSumEl = document.createElement('summary');
    alertSumEl.textContent = '🔔 ' + pt('toggle');
    det.appendChild(alertSumEl);

    var body = document.createElement('div');
    body.className = 'quake-alert-body';
    var prefs = getAlertPrefs();

    var prefLbl = document.createElement('label');
    prefLbl.className = 'quake-alert-lbl';
    prefLbl.textContent = pt('prefLabel');
    alertPrefSel = document.createElement('select');
    alertPrefSel.className = 'auth-input';
    alertPrefSel.id = 'quake-alert-pref';
    var allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = pt('allJapan');
    alertPrefSel.appendChild(allOpt);
    var pList = (typeof window !== 'undefined' && window.WCPrefectures && Array.isArray(window.WCPrefectures.PREFS))
      ? window.WCPrefectures.PREFS
      : [];
    pList.forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.id;
      opt.setAttribute('data-ja', p.ja);
      opt.textContent = p.ja + ' (' + p.en + ')';
      if (prefs.prefId === p.id) opt.selected = true;
      alertPrefSel.appendChild(opt);
    });
    alertPrefSel.addEventListener('change', function () {
      var sel = alertPrefSel.options[alertPrefSel.selectedIndex];
      var next = saveAlertPrefs({ prefId: alertPrefSel.value, prefJa: (sel && sel.getAttribute('data-ja')) || '' });
      if (next.enabled && next.mode === 'webpush') subscribeWebPush(next);
    });
    body.appendChild(prefLbl);
    body.appendChild(alertPrefSel);

    var scLbl = document.createElement('label');
    scLbl.className = 'quake-alert-lbl';
    scLbl.textContent = pt('minScaleLabel');
    alertScaleSel = document.createElement('select');
    alertScaleSel.className = 'auth-input';
    alertScaleSel.id = 'quake-alert-scale';
    ALERT_SCALES.forEach(function (sc) {
      var o = document.createElement('option');
      o.value = String(sc);
      o.textContent = 'Shindo ' + (SCALE_MAP[sc] || sc);
      if (prefs.minScale === sc) o.selected = true;
      alertScaleSel.appendChild(o);
    });
    alertScaleSel.addEventListener('change', function () {
      var next = saveAlertPrefs({ minScale: Number(alertScaleSel.value) });
      if (next.enabled && next.mode === 'webpush') subscribeWebPush(next);
    });
    body.appendChild(scLbl);
    body.appendChild(alertScaleSel);

    var tsLbl = document.createElement('label');
    tsLbl.className = 'quake-alert-check';
    alertTsunamiChk = document.createElement('input');
    alertTsunamiChk.type = 'checkbox';
    alertTsunamiChk.checked = prefs.tsunamiEnabled;
    alertTsunamiChk.addEventListener('change', function () {
      var next = saveAlertPrefs({ tsunamiEnabled: !!alertTsunamiChk.checked });
      if (next.enabled && next.mode === 'webpush') subscribeWebPush(next);
    });
    var tsTxt = document.createElement('span');
    tsTxt.textContent = pt('tsunamiLabel');
    tsLbl.appendChild(alertTsunamiChk);
    tsLbl.appendChild(tsTxt);
    body.appendChild(tsLbl);

    function addAlertToggle(checked, labelText, onToggle) {
      var lbl = document.createElement('label');
      lbl.className = 'quake-alert-check';
      var chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = checked;
      chk.addEventListener('change', function () { onToggle(!!chk.checked); });
      var sp = document.createElement('span');
      sp.textContent = labelText;
      lbl.appendChild(chk);
      lbl.appendChild(sp);
      body.appendChild(lbl);
    }
    addAlertToggle(prefs.flashEnabled, '🔦 ' + pt('flashLabel'), function (v) { saveAlertPrefs({ flashEnabled: v }); });
    addAlertToggle(prefs.vibrateEnabled, '📳 ' + pt('vibrateLabel'), function (v) { saveAlertPrefs({ vibrateEnabled: v }); });
    addAlertToggle(prefs.speakEnabled, '🔊 ' + pt('speakLabel'), function (v) { saveAlertPrefs({ speakEnabled: v }); });

    var btnRow = document.createElement('div');
    btnRow.className = 'quake-alert-actions';
    alertToggleBtn = document.createElement('button');
    alertToggleBtn.type = 'button';
    alertToggleBtn.id = 'quake-alert-toggle-btn';
    alertToggleBtn.className = 'btn btn-solid';
    alertToggleBtn.addEventListener('click', function () {
      if (getAlertPrefs().enabled) disableAlerts();
      else enableAlerts();
    });
    alertTestBtn = document.createElement('button');
    alertTestBtn.type = 'button';
    alertTestBtn.className = 'btn btn-line';
    alertTestBtn.textContent = pt('testBtn');
    alertTestBtn.addEventListener('click', sendTestNotification);
    btnRow.appendChild(alertToggleBtn);
    btnRow.appendChild(alertTestBtn);
    body.appendChild(btnRow);

    alertStatusEl = document.createElement('p');
    alertStatusEl.className = 'quake-alert-status';
    alertStatusEl.setAttribute('role', 'status');
    body.appendChild(alertStatusEl);

    det.appendChild(body);
    parent.appendChild(det);
    renderAlertStatus();
  }

  var cardFoldEl = null;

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
    if (alertSumEl) alertSumEl.textContent = '🔔 ' + pt('toggle');
    if (alertTestBtn) alertTestBtn.textContent = pt('testBtn');
    renderAlertStatus();
    renderQuakeInfo();
    renderQuakeHistory();
  }

  function buildHistoryPanel(parent) {
    var det = document.createElement('details');
    det.className = 'quake-alert-fold quake-history-fold';
    historySumEl = document.createElement('summary');
    det.appendChild(historySumEl);

    var body = document.createElement('div');
    body.className = 'quake-alert-body';

    var head = document.createElement('div');
    head.className = 'quake-history-head';
    historyClearBtn = document.createElement('button');
    historyClearBtn.type = 'button';
    historyClearBtn.id = 'quake-history-clear-btn';
    historyClearBtn.className = 'btn btn-line p-danger quake-history-clear-btn';
    historyClearBtn.addEventListener('click', clearQuakeHistory);
    head.appendChild(historyClearBtn);
    body.appendChild(head);

    historyListEl = document.createElement('ul');
    historyListEl.className = 'quake-history-list';
    body.appendChild(historyListEl);

    det.appendChild(body);
    parent.appendChild(det);
    renderQuakeHistory();
  }

  function buildUi() {
    if (typeof document === 'undefined') return;
    var panel = document.getElementById('panel-wc');
    if (!panel || document.getElementById('quake-card')) return;

    cardEl = document.createElement('section');
    cardEl.id = 'quake-card';
    cardEl.className = 'quake-card quake-card-compact';
    cardEl.setAttribute('aria-label', t('title'));

    cardFoldEl = document.createElement('details');
    cardFoldEl.className = 'quake-card-fold';
    cardFoldEl.open = false;

    var sum = document.createElement('summary');
    sum.className = 'quake-card-summary';
    var title = document.createElement('h2');
    title.className = 'quake-title';
    sum.appendChild(title);
    var chev = document.createElement('span');
    chev.className = 'quake-fold-chev';
    chev.setAttribute('aria-hidden', 'true');
    chev.textContent = '▾';
    sum.appendChild(chev);
    cardFoldEl.appendChild(sum);

    var foldBody = document.createElement('div');
    foldBody.className = 'quake-card-body';

    var head = document.createElement('div');
    head.className = 'quake-head';
    var refBtn = document.createElement('button');
    refBtn.type = 'button';
    refBtn.className = 'quake-refresh-btn';
    refBtn.textContent = '↻';
    refBtn.addEventListener('click', function () { fetchQuakes({ silent: false }); });
    head.appendChild(refBtn);
    foldBody.appendChild(head);

    quakeEl = document.createElement('div');
    quakeEl.className = 'quake-row';
    foldBody.appendChild(quakeEl);

    var actions = document.createElement('div');
    actions.className = 'quake-actions';
    shelterBtnEl = document.createElement('button');
    shelterBtnEl.type = 'button';
    shelterBtnEl.id = 'nearest-shelter-btn';
    shelterBtnEl.className = 'btn btn-solid quake-shelter-btn';
    shelterBtnEl.addEventListener('click', onTapNearestShelter);
    actions.appendChild(shelterBtnEl);
    foldBody.appendChild(actions);

    statusEl = document.createElement('p');
    statusEl.className = 'quake-status';
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');
    foldBody.appendChild(statusEl);

    shelterListEl = document.createElement('ul');
    shelterListEl.className = 'shelter-list';
    shelterListEl.hidden = true;
    foldBody.appendChild(shelterListEl);

    buildHistoryPanel(foldBody);
    buildAlertPanel(foldBody);

    var attr = document.createElement('p');
    attr.className = 'quake-attr';
    foldBody.appendChild(attr);

    cardFoldEl.appendChild(foldBody);
    cardEl.appendChild(cardFoldEl);

    var offlineWc = document.getElementById('offline-wc');
    if (offlineWc && offlineWc.parentNode === panel) panel.insertBefore(cardEl, offlineWc);
    else panel.appendChild(cardEl);

    applyI18n();
  }

  function openNearestShelter() {
    if (cardFoldEl) cardFoldEl.open = true;
    if (cardEl && typeof cardEl.scrollIntoView === 'function') {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    onTapNearestShelter();
  }

  function init(config) {
    opts = config || {};
    lastQuake = loadCachedQuake();
    quakeHistory = loadQuakeHistory();
    buildUi();
    fetchQuakes({ initialBoot: true, silent: true });
    syncPrefsToSwCache(getAlertPrefs());
    if (pollTimer) clearInterval(pollTimer);
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      pollTimer = setInterval(function () {
        if (document.visibilityState === 'visible') {
          fetchQuakes({ silent: true });
        }
      }, POLL_INTERVAL_MS);
      if (pollTimer && typeof pollTimer.unref === 'function') pollTimer.unref();
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') {
          fetchQuakes({ silent: true });
        }
      });
    }
  }

  var api = {
    P2PQUAKE_URL: P2PQUAKE_URL,
    LAST_QUAKE_KEY: LAST_QUAKE_KEY,
    QUAKE_HISTORY_KEY: QUAKE_HISTORY_KEY,
    ALERT_PREFS_KEY: ALERT_PREFS_KEY,
    QUAKE_SYNC_TAG: QUAKE_SYNC_TAG,
    SCALE_MAP: SCALE_MAP,
    formatScale: formatScale,
    hasTsunamiRisk: hasTsunamiRisk,
    parseQuakeRecord: parseQuakeRecord,
    parseTsunamiRecord: parseTsunamiRecord,
    pickLatestQuake: pickLatestQuake,
    loadQuakeHistory: loadQuakeHistory,
    clearQuakeHistory: clearQuakeHistory,
    translateEpicenter: translateEpicenter,
    detectCurrentPrefectureJa: detectCurrentPrefectureJa,
    checkImmediatePrefectureAlert: checkImmediatePrefectureAlert,
    matchesAlertPrefs: matchesAlertPrefs,
    urlBase64ToUint8Array: urlBase64ToUint8Array,
    getAlertPrefs: getAlertPrefs,
    saveAlertPrefs: saveAlertPrefs,
    enableAlerts: enableAlerts,
    disableAlerts: disableAlerts,
    TTS_LANG_MAP: TTS_LANG_MAP,
    resolveTtsLang: resolveTtsLang,
    speakAlertText: speakAlertText,
    triggerEmergencyAlert: triggerEmergencyAlert,
    stopEmergencyAlert: stopEmergencyAlert,
    openNearestShelter: openNearestShelter,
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

/* Tính năng cá nhân lưu bằng LocalStorage: địa điểm yêu thích, lịch sử tìm kiếm, câu yêu thích, ngôn ngữ mặc định, sáng/tối, tùy chỉnh nút trang chủ */
(function () {
  'use strict';

  var KEYS = {
    theme: 'wc-theme',         // 'auto' | 'light' | 'dark'
    favPlaces: 'wc-fav-places',// [{ id, label, lat, lon, sub }]
    history: 'wc-history',     // [{ type:'addr'|'cat', label, lat, lon, cat, ts }]
    favPhrases: 'wc-fav-phrases', // [phraseId]
    homeCfg: 'wc-home-cfg',    // { hidden: { id: true }, order: [id...] }
    lang: 'wc-language'
  };

  var MAX_FAVS = 20;
  var MAX_HIST = 15;

  var I18N = {
    vi: {
      panelTitle: 'Cá nhân & Cài đặt',
      themeLabel: 'Chế độ sáng / tối',
      themeAuto: 'Tự động', themeLight: 'Sáng', themeDark: 'Tối',
      defaultLangLabel: 'Ngôn ngữ mặc định',
      langAuto: 'Theo ngôn ngữ máy (tự động)',
      favPlacesTitle: 'Địa điểm yêu thích',
      favPlacesEmpty: 'Chưa lưu địa điểm nào. Bấm ☆ bên cạnh địa chỉ hoặc kết quả tìm kiếm để lưu.',
      historyTitle: 'Lịch sử tìm kiếm',
      historyEmpty: 'Chưa có lịch sử tìm kiếm.',
      clearHistory: 'Xóa lịch sử',
      customizeTitle: 'Tùy chỉnh nút trên trang chủ',
      resetLayout: 'Khôi phục mặc định',
      clearAllData: 'Xóa dữ liệu đã lưu',
      clearConfirm: 'Xóa toàn bộ địa điểm yêu thích, lịch sử, câu yêu thích và tùy chỉnh?',
      savedPlace: 'Đã lưu vào Yêu thích',
      removedPlace: 'Đã bỏ khỏi Yêu thích',
      saveBtn: 'Lưu', savedBtn: 'Đã lưu',
      histCatPrefix: 'Tìm:',
      secKonbini: 'Nút Gấp lắm! (Konbini)',
      secPublicWide: 'Thẻ Nhà vệ sinh công cộng',
      secWcModes: 'Tìm WC chuyên biệt & Bãi đỗ xe',
      secOfflineWc: 'Toilet gần nhất (offline)',
      secHowto: 'Cách dùng toilet Nhật',
      secGuide: 'Đọc nút bồn cầu & biển báo',
      secWeather: 'Thời tiết',
      clearedToast: 'Đã xóa dữ liệu cục bộ',
      layoutResetToast: 'Đã khôi phục bố cục mặc định'
    },
    ja: {
      panelTitle: 'マイ設定・お気に入り',
      themeLabel: 'ライト / ダーク表示',
      themeAuto: '自動', themeLight: 'ライト', themeDark: 'ダーク',
      defaultLangLabel: '既定の言語',
      langAuto: '端末の言語に合わせる（自動）',
      favPlacesTitle: 'お気に入りの場所',
      favPlacesEmpty: '保存された場所はありません。住所や検索結果の ☆ を押して保存できます。',
      historyTitle: '検索履歴',
      historyEmpty: '検索履歴はまだありません。',
      clearHistory: '履歴を削除',
      customizeTitle: 'ホームボタンのカスタマイズ',
      resetLayout: '初期設定に戻す',
      clearAllData: '保存データをすべて削除',
      clearConfirm: 'お気に入り・履歴・保存フレーズ・設定をすべて削除しますか？',
      savedPlace: 'お気に入りに保存しました',
      removedPlace: 'お気に入りから削除しました',
      saveBtn: '保存', savedBtn: '保存済',
      histCatPrefix: '検索:',
      secKonbini: '急いでいます！（コンビニ）',
      secPublicWide: '公衆トイレ（大ボタン）',
      secWcModes: '目的別トイレ・駐車場',
      secOfflineWc: '最寄りのトイレ（オフライン）',
      secHowto: '日本のトイレの使い方',
      secGuide: 'トイレのボタンと表示',
      secWeather: '天気',
      clearedToast: '保存データを削除しました',
      layoutResetToast: '初期配置に戻しました'
    },
    en: {
      panelTitle: 'Personal & Settings',
      themeLabel: 'Light / Dark theme',
      themeAuto: 'Auto', themeLight: 'Light', themeDark: 'Dark',
      defaultLangLabel: 'Default language',
      langAuto: 'Device language (auto)',
      favPlacesTitle: 'Favorite places',
      favPlacesEmpty: 'No saved places yet. Tap ☆ next to an address or search result to save it.',
      historyTitle: 'Search history',
      historyEmpty: 'No search history yet.',
      clearHistory: 'Clear history',
      customizeTitle: 'Customize home buttons',
      resetLayout: 'Reset default',
      clearAllData: 'Clear saved data',
      clearConfirm: 'Delete all favorite places, history, saved phrases, and custom layout?',
      savedPlace: 'Saved to favorites',
      removedPlace: 'Removed from favorites',
      saveBtn: 'Save', savedBtn: 'Saved',
      histCatPrefix: 'Search:',
      secKonbini: 'Urgent! (Konbini)',
      secPublicWide: 'Public Toilet (wide)',
      secWcModes: 'Specialized toilets & parking',
      secOfflineWc: 'Nearest toilets (offline)',
      secHowto: 'How to use Japanese toilets',
      secGuide: 'Toilet buttons & signs',
      secWeather: 'Weather',
      clearedToast: 'Local data cleared',
      layoutResetToast: 'Default layout restored'
    },
    zh: {
      panelTitle: '个人收藏与设置',
      themeLabel: '浅色 / 深色模式',
      themeAuto: '自动', themeLight: '浅色', themeDark: '深色',
      defaultLangLabel: '默认语言',
      langAuto: '跟随系统语言（自动）',
      favPlacesTitle: '收藏地点',
      favPlacesEmpty: '暂无收藏地点。点击地址或搜索结果旁的 ☆ 即可保存。',
      historyTitle: '搜索历史',
      historyEmpty: '暂无搜索历史。',
      clearHistory: '清空历史',
      customizeTitle: '自定义首页按钮',
      resetLayout: '恢复默认',
      clearAllData: '清除本地数据',
      clearConfirm: '确定清除所有收藏地点、历史记录、收藏短语和自定义布局吗？',
      savedPlace: '已添加到收藏',
      removedPlace: '已从收藏移除',
      saveBtn: '收藏', savedBtn: '已收藏',
      histCatPrefix: '搜索:',
      secKonbini: '很急！（便利店）',
      secPublicWide: '公共厕所（大按钮）',
      secWcModes: '专项厕所与停车场',
      secOfflineWc: '最近厕所（离线）',
      secHowto: '日本厕所使用方法',
      secGuide: '马桶按钮与标识',
      secWeather: '天气',
      clearedToast: '已清除本地数据',
      layoutResetToast: '已恢复默认布局'
    },
    ko: {
      panelTitle: '개인 설정 · 즐겨찾기',
      themeLabel: '라이트 / 다크 모드',
      themeAuto: '자동', themeLight: '라이트', themeDark: '다크',
      defaultLangLabel: '기본 언어',
      langAuto: '기기 언어 (자동)',
      favPlacesTitle: '즐겨찾는 장소',
      favPlacesEmpty: '저장된 장소가 없습니다. 주소나 검색 결과 옆 ☆ 를 눌러 저장하세요.',
      historyTitle: '검색 기록',
      historyEmpty: '검색 기록이 없습니다.',
      clearHistory: '기록 삭제',
      customizeTitle: '홈 버튼 맞춤 설정',
      resetLayout: '기본값 복원',
      clearAllData: '저장 데이터 삭제',
      clearConfirm: '즐겨찾기, 기록, 저장된 문장, 맞춤 설정을 모두 삭제할까요?',
      savedPlace: '즐겨찾기에 저장했습니다',
      removedPlace: '즐겨찾기에서 삭제했습니다',
      saveBtn: '저장', savedBtn: '저장됨',
      histCatPrefix: '검색:',
      secKonbini: '급해요! (편의점)',
      secPublicWide: '공중화장실 (큰 버튼)',
      secWcModes: '맞춤 화장실 및 주차장',
      secOfflineWc: '가까운 화장실 (오프라인)',
      secHowto: '일본 화장실 이용 방법',
      secGuide: '변기 버튼 및 표지판',
      secWeather: '날씨',
      clearedToast: '로컬 데이터를 삭제했습니다',
      layoutResetToast: '기본 배치로 복원했습니다'
    },
    fil: {
      panelTitle: 'Personal at Settings',
      themeLabel: 'Maliwanag / Madilim na tema',
      themeAuto: 'Auto', themeLight: 'Maliwanag', themeDark: 'Madilim',
      defaultLangLabel: 'Default na wika',
      langAuto: 'Wika ng device (auto)',
      favPlacesTitle: 'Mga paboritong lugar',
      favPlacesEmpty: 'Wala pang naka-save na lugar. Pindutin ang ☆ sa tabi ng address o resulta.',
      historyTitle: 'Kasaysayan ng paghahanap',
      historyEmpty: 'Wala pang kasaysayan ng paghahanap.',
      clearHistory: 'Burahin ang history',
      customizeTitle: 'I-customize ang mga button',
      resetLayout: 'Ibalik sa default',
      clearAllData: 'Burahin ang naka-save',
      clearConfirm: 'Burahin lahat ng paborito, history, naka-save na parirala, at layout?',
      savedPlace: 'Na-save sa paborito',
      removedPlace: 'Tinanggal sa paborito',
      saveBtn: 'I-save', savedBtn: 'Naka-save',
      histCatPrefix: 'Hanap:',
      secKonbini: 'Nagmamadali! (Konbini)',
      secPublicWide: 'Pampublikong Banyo',
      secWcModes: 'Espesyal na WC at Paradahan',
      secOfflineWc: 'Pinakamalapit na WC (offline)',
      secHowto: 'Paano gumamit ng banyo sa Japan',
      secGuide: 'Mga buton at karatula',
      secWeather: 'Panahon',
      clearedToast: 'Nabura ang lokal na data',
      layoutResetToast: 'Naibalik ang default na layout'
    },
    ne: {
      panelTitle: 'व्यक्तिगत र सेटिङ',
      themeLabel: 'उज्यालो / अँध्यारो थिम',
      themeAuto: 'स्वतः', themeLight: 'उज्यालो', themeDark: 'अँध्यारो',
      defaultLangLabel: 'पूर्वनिर्धारित भाषा',
      langAuto: 'यन्त्रको भाषा (स्वतः)',
      favPlacesTitle: 'मनपर्ने स्थानहरू',
      favPlacesEmpty: 'कुनै स्थान सेभ गरिएको छैन। ठेगाना वा नतिजा छेउको ☆ थिचेर सेभ गर्नुहोस्।',
      historyTitle: 'खोज इतिहास',
      historyEmpty: 'अहिलेसम्म खोज इतिहास छैन।',
      clearHistory: 'इतिहास मेटाउनुहोस्',
      customizeTitle: 'होम बटन मिलाउनुहोस्',
      resetLayout: 'पूर्वनिर्धारितमा फर्काउनुहोस्',
      clearAllData: 'सेभ गरिएको डाटा मेटाउनुहोस्',
      clearConfirm: 'सबै मनपर्ने स्थान, इतिहास, वाक्य र लेआउट मेटाउने?',
      savedPlace: 'मनपर्नेमा सेभ भयो',
      removedPlace: 'मनपर्नेबाट हटाइयो',
      saveBtn: 'सेभ', savedBtn: 'सेभ भयो',
      histCatPrefix: 'खोज:',
      secKonbini: 'अति जरुरी! (कोन्बिनी)',
      secPublicWide: 'सार्वजनिक शौचालय',
      secWcModes: 'विशेष शौचालय र पार्किङ',
      secOfflineWc: 'नजिकको शौचालय (अफलाइन)',
      secHowto: 'जापानी शौचालय प्रयोग विधि',
      secGuide: 'बटन र संकेतहरू',
      secWeather: 'मौसम',
      clearedToast: 'डाटा मेटाइयो',
      layoutResetToast: 'पूर्वनिर्धारित लेआउट फर्काइयो'
    },
    id: {
      panelTitle: 'Pribadi & Pengaturan',
      themeLabel: 'Mode terang / gelap',
      themeAuto: 'Otomatis', themeLight: 'Terang', themeDark: 'Gelap',
      defaultLangLabel: 'Bahasa bawaan',
      langAuto: 'Bahasa perangkat (otomatis)',
      favPlacesTitle: 'Lokasi favorit',
      favPlacesEmpty: 'Belum ada lokasi tersimpan. Ketuk ☆ di samping alamat atau hasil pencarian.',
      historyTitle: 'Riwayat pencarian',
      historyEmpty: 'Belum ada riwayat pencarian.',
      clearHistory: 'Hapus riwayat',
      customizeTitle: 'Atur tombol beranda',
      resetLayout: 'Reset bawaan',
      clearAllData: 'Hapus data tersimpan',
      clearConfirm: 'Hapus semua favorit, riwayat, frasa tersimpan, dan pengaturan tombol?',
      savedPlace: 'Disimpan ke favorit',
      removedPlace: 'Dihapus dari favorit',
      saveBtn: 'Simpan', savedBtn: 'Tersimpan',
      histCatPrefix: 'Cari:',
      secKonbini: 'Darurat! (Konbini)',
      secPublicWide: 'Toilet umum (tombol besar)',
      secWcModes: 'Toilet khusus & Parkir',
      secOfflineWc: 'Toilet terdekat (offline)',
      secHowto: 'Cara menggunakan toilet Jepang',
      secGuide: 'Tombol toilet & papan tanda',
      secWeather: 'Cuaca',
      clearedToast: 'Data lokal dihapus',
      layoutResetToast: 'Tata letak bawaan dipulihkan'
    },
    my: {
      panelTitle: 'ကိုယ်ပိုင်နှင့် ဆက်တင်များ',
      themeLabel: 'အလင်း / အမှောင် မုဒ်',
      themeAuto: 'အလိုအလျောက်', themeLight: 'အလင်း', themeDark: 'အမှောင်',
      defaultLangLabel: 'မူလဘာသာစကား',
      langAuto: 'ဖုန်းဘာသာစကား (အလိုအလျောက်)',
      favPlacesTitle: 'အကြိုက်ဆုံးနေရာများ',
      favPlacesEmpty: 'သိမ်းထားသောနေရာ မရှိသေးပါ။ လိပ်စာ သို့မဟုတ် ရလဒ်ဘေးမှ ☆ ကိုနှိပ်၍ သိမ်းပါ။',
      historyTitle: 'ရှာဖွေမှုမှတ်တမ်း',
      historyEmpty: 'ရှာဖွေမှုမှတ်တမ်း မရှိသေးပါ။',
      clearHistory: 'မှတ်တမ်းဖျက်',
      customizeTitle: 'ပင်မခလုတ်များ စိတ်ကြိုက်ပြင်ရန်',
      resetLayout: 'မူလအတိုင်းပြန်ထား',
      clearAllData: 'သိမ်းထားသောဒေတာဖျက်',
      clearConfirm: 'အကြိုက်ဆုံးနေရာ၊ မှတ်တမ်း၊ စကားစုနှင့် ခလုတ်ဆက်တင်အားလုံးကို ဖျက်မလား။',
      savedPlace: 'အကြိုက်ဆုံးတွင် သိမ်းပြီးပါပြီ',
      removedPlace: 'အကြိုက်ဆုံးမှ ဖယ်ရှားပြီးပါပြီ',
      saveBtn: 'သိမ်းရန်', savedBtn: 'သိမ်းပြီး',
      histCatPrefix: 'ရှာရန်:',
      secKonbini: 'အရေးကြီး! (ကွန်ဘီနီ)',
      secPublicWide: 'အများသုံးအိမ်သာ',
      secWcModes: 'အထူးအိမ်သာနှင့် ကားပါကင်',
      secOfflineWc: 'အနီးဆုံးအိမ်သာ (အော့ဖ်လိုင်း)',
      secHowto: 'ဂျပန်အိမ်သာ အသုံးပြုနည်း',
      secGuide: 'ခလုတ်နှင့် ဆိုင်းဘုတ်များ',
      secWeather: 'ရာသီဥတု',
      clearedToast: 'ဒေတာအားလုံး ဖျက်ပြီးပါပြီ',
      layoutResetToast: 'မူလပုံစံ ပြန်ထားပြီးပါပြီ'
    },
    'pt-BR': {
      panelTitle: 'Pessoal e Configurações',
      themeLabel: 'Tema claro / escuro',
      themeAuto: 'Auto', themeLight: 'Claro', themeDark: 'Escuro',
      defaultLangLabel: 'Idioma padrão',
      langAuto: 'Idioma do aparelho (auto)',
      favPlacesTitle: 'Locais favoritos',
      favPlacesEmpty: 'Nenhum local salvo. Toque em ☆ ao lado do endereço ou resultado para salvar.',
      historyTitle: 'Histórico de busca',
      historyEmpty: 'Sem histórico de busca ainda.',
      clearHistory: 'Limpar histórico',
      customizeTitle: 'Personalizar botões iniciais',
      resetLayout: 'Restaurar padrão',
      clearAllData: 'Limpar dados salvos',
      clearConfirm: 'Apagar todos os favoritos, histórico, frases salvas e personalizações?',
      savedPlace: 'Salvo nos favoritos',
      removedPlace: 'Removido dos favoritos',
      saveBtn: 'Salvar', savedBtn: 'Salvo',
      histCatPrefix: 'Busca:',
      secKonbini: 'Urgente! (Konbini)',
      secPublicWide: 'Banheiro público (grande)',
      secWcModes: 'Banheiros especiais e estacionamento',
      secOfflineWc: 'Banheiros próximos (offline)',
      secHowto: 'Como usar banheiros no Japão',
      secGuide: 'Botões e placas do WC',
      secWeather: 'Clima',
      clearedToast: 'Dados locais removidos',
      layoutResetToast: 'Layout padrão restaurado'
    }
  };

  var DEFAULT_GRID_ORDER = [
    'supermarket', 'homeCenter', 'gasStation', 'park', 'station',
    'roadside', 'drugstore', 'atm', 'laundry', 'hospital'
  ];

  var SECTION_ITEMS = [
    { id: 'sec-konbini',    labelKey: 'secKonbini',    sel: 'a[data-go="konbini"]' },
    { id: 'sec-publicwide', labelKey: 'secPublicWide', sel: 'a[data-go="cong-cong"]' },
    { id: 'sec-wcmodes',    labelKey: 'secWcModes',    sel: '#wc-modes' },
    { id: 'sec-offlinewc',  labelKey: 'secOfflineWc',  sel: '#offline-wc' },
    { id: 'sec-howto',      labelKey: 'secHowto',      sel: '#howto' },
    { id: 'sec-guide',      labelKey: 'secGuide',      sel: '.guide-signs' },
    { id: 'sec-weather',    labelKey: 'secWeather',    sel: '.weather' }
  ];

  var opts = null;
  var panelBody = null;
  var quickThemeBtn = null;

  function pt(key) {
    var lang = opts ? opts.getLang() : 'vi';
    var d = I18N[lang] || I18N.vi;
    return d[key] || I18N.vi[key] || key;
  }

  function loadJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  /* --- Sáng / Tối --- */
  function getTheme() {
    try {
      var t = localStorage.getItem(KEYS.theme);
      if (t === 'light' || t === 'dark' || t === 'auto') return t;
    } catch (e) {}
    return 'auto';
  }

  function isEffectiveDark() {
    var t = getTheme();
    if (t === 'dark') return true;
    if (t === 'light') return false;
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function applyTheme(t) {
    var val = (t === 'light' || t === 'dark') ? t : 'auto';
    try { localStorage.setItem(KEYS.theme, val); } catch (e) {}
    if (val === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', val);
    if (quickThemeBtn) {
      quickThemeBtn.textContent = val === 'dark' ? '🌙' : val === 'light' ? '☀️' : '🌓';
      quickThemeBtn.setAttribute('aria-label', pt('themeLabel') + ': ' + pt(val === 'dark' ? 'themeDark' : val === 'light' ? 'themeLight' : 'themeAuto'));
      quickThemeBtn.title = quickThemeBtn.getAttribute('aria-label');
    }
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isEffectiveDark() ? '#073d7a' : '#0a4f9c');
  }

  function cycleTheme() {
    var cur = getTheme();
    var next = cur === 'auto' ? 'light' : cur === 'light' ? 'dark' : 'auto';
    applyTheme(next);
    renderPanel();
  }

  /* --- Địa điểm yêu thích --- */
  function getFavPlaces() {
    var arr = loadJson(KEYS.favPlaces, []);
    return Array.isArray(arr) ? arr : [];
  }

  function placeId(lat, lon) {
    return Number(lat).toFixed(4) + ',' + Number(lon).toFixed(4);
  }

  function isFavPlace(lat, lon) {
    var id = placeId(lat, lon);
    return getFavPlaces().some(function (x) { return x.id === id; });
  }

  function toggleFavPlace(place) {
    if (!place || place.lat == null || place.lon == null) return false;
    var id = placeId(place.lat, place.lon);
    var list = getFavPlaces();
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { idx = i; break; }
    var saved;
    if (idx >= 0) {
      list.splice(idx, 1);
      saved = false;
      if (opts && opts.toast) opts.toast(pt('removedPlace'));
    } else {
      list.unshift({
        id: id,
        label: String(place.label || place.name || id).slice(0, 80),
        sub: String(place.sub || '').slice(0, 120),
        lat: Number(place.lat),
        lon: Number(place.lon)
      });
      if (list.length > MAX_FAVS) list = list.slice(0, MAX_FAVS);
      saved = true;
      if (opts && opts.toast) opts.toast(pt('savedPlace'));
    }
    saveJson(KEYS.favPlaces, list);
    renderPanel();
    return saved;
  }

  /* --- Lịch sử tìm kiếm --- */
  function getHistory() {
    var arr = loadJson(KEYS.history, []);
    return Array.isArray(arr) ? arr : [];
  }

  function addHistory(entry) {
    if (!entry || !entry.label) return;
    var list = getHistory().filter(function (x) {
      if (entry.type === 'addr') return !(x.type === 'addr' && x.label === entry.label);
      return !(x.type === 'cat' && x.cat === entry.cat);
    });
    list.unshift({
      type: entry.type,
      label: String(entry.label).slice(0, 80),
      lat: entry.lat != null ? Number(entry.lat) : null,
      lon: entry.lon != null ? Number(entry.lon) : null,
      cat: entry.cat || null,
      ts: Date.now()
    });
    if (list.length > MAX_HIST) list = list.slice(0, MAX_HIST);
    saveJson(KEYS.history, list);
    renderPanel();
  }

  function clearHistory() {
    saveJson(KEYS.history, []);
    renderPanel();
  }

  /* --- Câu tiếng Nhật yêu thích --- */
  function getFavPhrases() {
    var arr = loadJson(KEYS.favPhrases, []);
    return Array.isArray(arr) ? arr : [];
  }

  function isFavPhrase(id) {
    return getFavPhrases().indexOf(id) >= 0;
  }

  function toggleFavPhrase(id) {
    var list = getFavPhrases();
    var idx = list.indexOf(id);
    var saved;
    if (idx >= 0) {
      list.splice(idx, 1);
      saved = false;
      if (opts && opts.toast) opts.toast(pt('removedPlace'));
    } else {
      list.unshift(id);
      saved = true;
      if (opts && opts.toast) opts.toast(pt('savedPlace'));
    }
    saveJson(KEYS.favPhrases, list);
    return saved;
  }

  /* --- Tùy chỉnh nút trang chủ --- */
  function getHomeCfg() {
    var cfg = loadJson(KEYS.homeCfg, null);
    if (!cfg || typeof cfg !== 'object') return { hidden: {}, order: DEFAULT_GRID_ORDER.slice() };
    var hidden = cfg.hidden && typeof cfg.hidden === 'object' ? cfg.hidden : {};
    var order = Array.isArray(cfg.order) ? cfg.order.filter(function (id) { return DEFAULT_GRID_ORDER.indexOf(id) >= 0; }) : [];
    DEFAULT_GRID_ORDER.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
    return { hidden: hidden, order: order };
  }

  function applyHomeCfg() {
    var cfg = getHomeCfg();
    SECTION_ITEMS.forEach(function (it) {
      var node = document.querySelector(it.sel);
      if (node) node.hidden = !!cfg.hidden[it.id];
    });
    var grid = document.getElementById('other-grid');
    if (grid) {
      var byCat = {};
      var anchors = grid.querySelectorAll('a[data-cat]');
      for (var i = 0; i < anchors.length; i++) {
        byCat[anchors[i].getAttribute('data-cat')] = anchors[i];
      }
      cfg.order.forEach(function (catId) {
        var a = byCat[catId];
        if (!a) return;
        a.hidden = !!cfg.hidden[catId];
        grid.appendChild(a);
      });
      var anyVisible = cfg.order.some(function (id) { return !cfg.hidden[id]; });
      var otherTitle = document.querySelector('.other-title');
      if (otherTitle) otherTitle.hidden = !anyVisible;
      grid.hidden = !anyVisible;
    }
  }

  function renderPanel() {
    if (!panelBody || !opts) return;
    panelBody.textContent = '';

    /* 1. Sáng / Tối */
    var secTheme = document.createElement('div');
    secTheme.className = 'personal-sec';
    var hTheme = document.createElement('h3'); hTheme.textContent = pt('themeLabel');
    secTheme.appendChild(hTheme);
    var seg = document.createElement('div'); seg.className = 'seg-row';
    var curTheme = getTheme();
    [['auto', 'themeAuto'], ['light', 'themeLight'], ['dark', 'themeDark']].forEach(function (pair) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn' + (curTheme === pair[0] ? ' active' : '');
      b.textContent = pt(pair[1]);
      b.addEventListener('click', function () { applyTheme(pair[0]); renderPanel(); });
      seg.appendChild(b);
    });
    secTheme.appendChild(seg);
    panelBody.appendChild(secTheme);

    /* 2. Ngôn ngữ mặc định */
    var secLang = document.createElement('div');
    secLang.className = 'personal-sec';
    var hLang = document.createElement('h3'); hLang.textContent = pt('defaultLangLabel');
    secLang.appendChild(hLang);
    var sel = document.createElement('select'); sel.className = 'p-select';
    sel.setAttribute('aria-label', pt('defaultLangLabel'));
    var optAuto = document.createElement('option'); optAuto.value = 'auto'; optAuto.textContent = pt('langAuto');
    sel.appendChild(optAuto);
    var mainSel = document.getElementById('language');
    if (mainSel) {
      for (var i = 0; i < mainSel.options.length; i++) {
        var o = document.createElement('option');
        o.value = mainSel.options[i].value;
        o.textContent = mainSel.options[i].textContent;
        sel.appendChild(o);
      }
    }
    var savedLang = null;
    try { savedLang = localStorage.getItem(KEYS.lang); } catch (e) {}
    sel.value = savedLang || 'auto';
    sel.addEventListener('change', function () {
      if (sel.value === 'auto') {
        try { localStorage.removeItem(KEYS.lang); } catch (e) {}
        if (opts.onResetAutoLang) opts.onResetAutoLang();
      } else {
        if (opts.setLanguage) opts.setLanguage(sel.value, true);
      }
    });
    secLang.appendChild(sel);
    panelBody.appendChild(secLang);

    /* 3. Địa điểm yêu thích */
    var secFav = document.createElement('div');
    secFav.className = 'personal-sec';
    var hFav = document.createElement('h3'); hFav.textContent = pt('favPlacesTitle');
    secFav.appendChild(hFav);
    var favs = getFavPlaces();
    if (!favs.length) {
      var ef = document.createElement('p'); ef.className = 'p-empty'; ef.textContent = pt('favPlacesEmpty');
      secFav.appendChild(ef);
    } else {
      var ulF = document.createElement('ul'); ulF.className = 'p-list';
      favs.forEach(function (pl) {
        var li = document.createElement('li'); li.className = 'p-item';
        var main = document.createElement('button'); main.type = 'button'; main.className = 'p-item-main';
        var st = document.createElement('strong'); st.textContent = '★ ' + pl.label;
        main.appendChild(st);
        if (pl.sub) { var sm = document.createElement('small'); sm.textContent = pl.sub; main.appendChild(sm); }
        main.addEventListener('click', function () {
          if (opts.onSelectPlace) opts.onSelectPlace(pl);
          var det = document.getElementById('personal-panel');
          if (det) det.open = false;
        });
        var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'p-mini-btn'; rm.textContent = '✕';
        rm.setAttribute('aria-label', pt('removedPlace'));
        rm.addEventListener('click', function () { toggleFavPlace(pl); });
        li.appendChild(main); li.appendChild(rm); ulF.appendChild(li);
      });
      secFav.appendChild(ulF);
    }
    panelBody.appendChild(secFav);

    /* 4. Lịch sử tìm kiếm */
    var secHist = document.createElement('div');
    secHist.className = 'personal-sec';
    var hHist = document.createElement('h3');
    var ht = document.createElement('span'); ht.textContent = pt('historyTitle');
    hHist.appendChild(ht);
    var hist = getHistory();
    if (hist.length) {
      var clr = document.createElement('button'); clr.type = 'button'; clr.className = 'p-link-btn';
      clr.textContent = pt('clearHistory');
      clr.addEventListener('click', clearHistory);
      hHist.appendChild(clr);
    }
    secHist.appendChild(hHist);
    if (!hist.length) {
      var eh = document.createElement('p'); eh.className = 'p-empty'; eh.textContent = pt('historyEmpty');
      secHist.appendChild(eh);
    } else {
      var ulH = document.createElement('ul'); ulH.className = 'p-list';
      hist.forEach(function (item) {
        var li = document.createElement('li'); li.className = 'p-item';
        var main = document.createElement('button'); main.type = 'button'; main.className = 'p-item-main';
        var st = document.createElement('strong');
        st.textContent = item.type === 'addr' ? ('📍 ' + item.label) : ('🔎 ' + pt('histCatPrefix') + ' ' + opts.trCore(item.catLabelKey || item.cat || '') );
        if (item.type === 'cat') st.textContent = '🔎 ' + (item.label || opts.trCore(item.cat || ''));
        main.appendChild(st);
        main.addEventListener('click', function () {
          if (item.type === 'addr' && item.lat != null && item.lon != null && opts.onSelectPlace) {
            opts.onSelectPlace({ label: item.label, lat: item.lat, lon: item.lon, sub: '' });
          } else if (item.type === 'cat' && item.cat && opts.onOpenCat) {
            opts.onOpenCat(item.cat);
          }
          var det = document.getElementById('personal-panel');
          if (det) det.open = false;
        });
        li.appendChild(main); ulH.appendChild(li);
      });
      secHist.appendChild(ulH);
    }
    panelBody.appendChild(secHist);

    /* 5. Tùy chỉnh nút trang chủ */
    var secCust = document.createElement('div');
    secCust.className = 'personal-sec';
    var hCust = document.createElement('h3'); hCust.textContent = pt('customizeTitle');
    secCust.appendChild(hCust);
    var cfg = getHomeCfg();
    var box = document.createElement('div'); box.className = 'custom-btn-list';

    SECTION_ITEMS.forEach(function (it) {
      var row = document.createElement('div'); row.className = 'custom-btn-row';
      var lbl = document.createElement('label');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !cfg.hidden[it.id];
      cb.addEventListener('change', function () {
        var c = getHomeCfg();
        c.hidden[it.id] = !cb.checked;
        saveJson(KEYS.homeCfg, c);
        applyHomeCfg();
      });
      var sp = document.createElement('span'); sp.textContent = pt(it.labelKey);
      lbl.appendChild(cb); lbl.appendChild(sp); row.appendChild(lbl); box.appendChild(row);
    });

    cfg.order.forEach(function (catId, idx) {
      var row = document.createElement('div'); row.className = 'custom-btn-row';
      var lbl = document.createElement('label');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !cfg.hidden[catId];
      cb.addEventListener('change', function () {
        var c = getHomeCfg();
        c.hidden[catId] = !cb.checked;
        saveJson(KEYS.homeCfg, c);
        applyHomeCfg();
      });
      var sp = document.createElement('span'); sp.textContent = opts.trCore(catId);
      lbl.appendChild(cb); lbl.appendChild(sp);

      var up = document.createElement('button'); up.type = 'button'; up.className = 'p-mini-btn'; up.textContent = '↑';
      up.disabled = idx === 0;
      up.addEventListener('click', function () {
        var c = getHomeCfg();
        var tmp = c.order[idx - 1]; c.order[idx - 1] = c.order[idx]; c.order[idx] = tmp;
        saveJson(KEYS.homeCfg, c); applyHomeCfg(); renderPanel();
      });

      var dn = document.createElement('button'); dn.type = 'button'; dn.className = 'p-mini-btn'; dn.textContent = '↓';
      dn.disabled = idx === cfg.order.length - 1;
      dn.addEventListener('click', function () {
        var c = getHomeCfg();
        var tmp = c.order[idx + 1]; c.order[idx + 1] = c.order[idx]; c.order[idx] = tmp;
        saveJson(KEYS.homeCfg, c); applyHomeCfg(); renderPanel();
      });

      row.appendChild(lbl); row.appendChild(up); row.appendChild(dn); box.appendChild(row);
    });
    secCust.appendChild(box);

    var resetRow = document.createElement('div'); resetRow.className = 'p-reset-row';
    var rLayout = document.createElement('button'); rLayout.type = 'button'; rLayout.className = 'btn btn-line';
    rLayout.textContent = pt('resetLayout');
    rLayout.addEventListener('click', function () {
      try { localStorage.removeItem(KEYS.homeCfg); } catch (e) {}
      applyHomeCfg(); renderPanel();
      if (opts.toast) opts.toast(pt('layoutResetToast'));
    });
    var rAll = document.createElement('button'); rAll.type = 'button'; rAll.className = 'btn btn-line p-danger';
    rAll.textContent = pt('clearAllData');
    rAll.addEventListener('click', function () {
      if (!confirm(pt('clearConfirm'))) return;
      [KEYS.favPlaces, KEYS.history, KEYS.favPhrases, KEYS.homeCfg, KEYS.theme].forEach(function (k) {
        try { localStorage.removeItem(k); } catch (e) {}
      });
      applyTheme('auto'); applyHomeCfg(); renderPanel();
      if (opts.onDataCleared) opts.onDataCleared();
      if (opts.toast) opts.toast(pt('clearedToast'));
    });
    resetRow.appendChild(rLayout); resetRow.appendChild(rAll); secCust.appendChild(resetRow);
    panelBody.appendChild(secCust);
  }

  window.WCPersonal = {
    init: function (config) {
      opts = config;
      panelBody = document.getElementById('personal-body');
      quickThemeBtn = document.getElementById('theme-toggle');
      if (quickThemeBtn) quickThemeBtn.addEventListener('click', cycleTheme);
      applyTheme(getTheme());
      applyHomeCfg();
      renderPanel();
      var titleEl = document.getElementById('personal-title');
      if (titleEl) titleEl.textContent = pt('panelTitle');
    },
    onLanguageChange: function () {
      var titleEl = document.getElementById('personal-title');
      if (titleEl) titleEl.textContent = pt('panelTitle');
      applyTheme(getTheme());
      renderPanel();
    },
    getTheme: getTheme,
    applyTheme: applyTheme,
    isFavPlace: isFavPlace,
    toggleFavPlace: toggleFavPlace,
    getFavPlaces: getFavPlaces,
    addHistory: addHistory,
    isFavPhrase: isFavPhrase,
    toggleFavPhrase: toggleFavPhrase,
    getFavPhrases: getFavPhrases,
    saveBtnLabel: function (on) { return on ? ('★ ' + pt('savedBtn')) : ('☆ ' + pt('saveBtn')); }
  };
})();

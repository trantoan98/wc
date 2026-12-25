/* Personal features persisted in LocalStorage: theme, favorite places, search history, favorite phrases, default language, home button layout */
(function () {
  'use strict';

  var APP_VERSION = 'wc-v36';
  var FEEDBACK_REPO = 'https://github.com/trantoan98/wc/issues/new';
  var KEYS = {
    theme: 'wc-theme',
    favPlaces: 'wc-fav-places',
    placeNotes: 'wc-place-notes',
    history: 'wc-history',
    favPhrases: 'wc-fav-phrases',
    homeCfg: 'wc-home-cfg',
    lang: 'wc-language',
    lastWeather: 'wc-last-weather'
  };
  var EXTRA_SETTING_KEYS = {
    a11y: 'wc-a11y',
    addrAutoClear: 'wc-addr-autoclear',
    voiceAutoStop: 'wc-voice-autostop',
    voiceLang: 'wc-voice-lang',
    camAutoCapture: 'wc-cam-autocap',
    camAutoDelay: 'wc-cam-autodelay',
    pmtilesUrl: 'wc-pmtiles-url',
    pmtilesLocalMeta: 'wc-pmtiles-local-meta',
    lastQuake: 'wc-last-quake'
  };
  var persistRequested = false;
  function requestPersistStorage() {
    if (persistRequested) return;
    persistRequested = true;
    try {
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(function () {});
      }
    } catch (e) {}
  }
  var MAX_FAVS = 20;
  var MAX_NOTES = 100;
  var MAX_HIST = 15;
  var NOTE_TAGS = [
    { id: 'clean',    key: 'noteTagClean' },
    { id: 'spacious', key: 'noteTagSpacious' },
    { id: 'quiet',    key: 'noteTagQuiet' },
    { id: 'washlet',  key: 'noteTagWashlet' },
    { id: 'keyReq',   key: 'noteTagKeyReq' },
    { id: 'avoid',    key: 'noteTagAvoid' }
  ];
  var NOTE_TAG_IDS = NOTE_TAGS.map(function (t) { return t.id; });
  var DEFAULT_GRID_ORDER = [
    'supermarket', 'homeCenter', 'gasStation', 'park', 'station',
    'roadside', 'drugstore', 'atm', 'laundry', 'hospital',
    'evacuationShelter', 'aed', 'drinkingWater', 'coinLocker', 'freeWifi', 'smokingArea'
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
  var memCache = Object.create(null);
  var panelDirty = false;

  function pt(key) {
    return (opts && opts.trSection('personal', key)) || key;
  }
  function invalidateMemCache(key) {
    if (key) delete memCache[key];
    else memCache = Object.create(null);
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', function (ev) { invalidateMemCache(ev && ev.key); });
  }
  function loadJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw == null) { delete memCache[key]; return fallback; }
      var hit = memCache[key];
      if (hit && hit.raw === raw) return hit.val;
      var parsed = JSON.parse(raw);
      memCache[key] = { raw: raw, val: parsed };
      return parsed;
    } catch (e) { return fallback; }
  }
  function saveJson(key, val) {
    try {
      var raw = JSON.stringify(val);
      localStorage.setItem(key, raw);
      memCache[key] = { raw: raw, val: val };
      requestPersistStorage();
      return true;
    } catch (e) {
      invalidateMemCache(key);
      if (opts && opts.toast && opts.trCore) opts.toast(opts.trCore('storageErr'));
      return false;
    }
  }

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
      var lbl = pt('themeLabel') + ': ' + pt(val === 'dark' ? 'themeDark' : val === 'light' ? 'themeLight' : 'themeAuto');
      quickThemeBtn.setAttribute('aria-label', lbl);
      quickThemeBtn.title = lbl;
    }
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isEffectiveDark() ? '#073d7a' : '#0a4f9c');
  }
  function cycleTheme() {
    var cur = getTheme();
    applyTheme(cur === 'auto' ? 'light' : cur === 'light' ? 'dark' : 'auto');
    renderPanel();
  }

  function placeId(lat, lon) { return Number(lat).toFixed(4) + ',' + Number(lon).toFixed(4); }
  function getFavPlaces() { var a = loadJson(KEYS.favPlaces, []); return Array.isArray(a) ? a : []; }
  function isFavPlace(lat, lon) { var id = placeId(lat, lon); return getFavPlaces().some(function (x) { return x.id === id; }); }
  function toggleFavPlace(place) {
    if (!place || place.lat == null || place.lon == null) return false;
    var id = placeId(place.lat, place.lon);
    var list = getFavPlaces();
    var idx = list.findIndex(function (x) { return x.id === id; });
    var saved;
    if (idx >= 0) {
      list.splice(idx, 1); saved = false;
      if (opts && opts.toast) opts.toast(pt('removedPlace'));
    } else {
      list.unshift({
        id: id,
        label: String(place.label || place.name || id).slice(0, 80),
        sub: String(place.sub || '').slice(0, 120),
        lat: Number(place.lat), lon: Number(place.lon)
      });
      if (list.length > MAX_FAVS) list = list.slice(0, MAX_FAVS);
      saved = true;
      if (opts && opts.toast) opts.toast(pt('savedPlace'), 'ok');
    }
    saveJson(KEYS.favPlaces, list);
    renderPanel();
    return saved;
  }

  function noteId(lat, lon) { return Number(lat).toFixed(5) + ',' + Number(lon).toFixed(5); }
  function loadNotesMap() {
    var m = loadJson(KEYS.placeNotes, {});
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  }
  function sanitizeTags(tags) {
    if (!Array.isArray(tags)) return [];
    var seen = Object.create(null), out = [];
    for (var i = 0; i < tags.length; i++) {
      var id = String(tags[i] || '').trim();
      if (NOTE_TAG_IDS.indexOf(id) >= 0 && !seen[id]) { seen[id] = 1; out.push(id); }
    }
    return out;
  }
  function getPlaceNote(lat, lon) {
    if (lat == null || lon == null || !isFinite(Number(lat)) || !isFinite(Number(lon))) return null;
    var map = loadNotesMap();
    var entry = map[noteId(lat, lon)];
    return entry && (entry.text || (Array.isArray(entry.tags) && entry.tags.length)) ? entry : null;
  }
  function listPlaceNotes() {
    var map = loadNotesMap();
    return Object.keys(map).map(function (k) { return map[k]; }).filter(function (n) {
      return n && isFinite(Number(n.lat)) && isFinite(Number(n.lon)) && (n.text || (Array.isArray(n.tags) && n.tags.length));
    }).sort(function (a, b) { return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0); });
  }
  function trimNotesMap(map) {
    var keys = Object.keys(map);
    if (keys.length <= MAX_NOTES) return map;
    keys.sort(function (a, b) { return (Number(map[b].updatedAt) || 0) - (Number(map[a].updatedAt) || 0); });
    var out = {};
    for (var i = 0; i < MAX_NOTES; i++) out[keys[i]] = map[keys[i]];
    return out;
  }
  function setPlaceNote(lat, lon, data) {
    if (lat == null || lon == null || !isFinite(Number(lat)) || !isFinite(Number(lon))) return null;
    var id = noteId(lat, lon);
    var map = loadNotesMap();
    var text = String((data && data.text) || '').trim().slice(0, 240);
    var tags = sanitizeTags(data && data.tags);
    if (!text && !tags.length) {
      delete map[id];
      saveJson(KEYS.placeNotes, map);
      renderPanel();
      return null;
    }
    var prev = map[id];
    var entry = {
      id: id,
      label: String((data && data.label) || (prev && prev.label) || id).slice(0, 80),
      lat: Number(lat),
      lon: Number(lon),
      text: text,
      tags: tags,
      updatedAt: Date.now()
    };
    map[id] = entry;
    saveJson(KEYS.placeNotes, trimNotesMap(map));
    renderPanel();
    return entry;
  }
  function deletePlaceNote(lat, lon) {
    if (lat == null || lon == null) return false;
    var id = noteId(lat, lon);
    var map = loadNotesMap();
    if (!(id in map)) return false;
    delete map[id];
    saveJson(KEYS.placeNotes, map);
    renderPanel();
    return true;
  }
  function noteTagLabel(tagId) {
    for (var i = 0; i < NOTE_TAGS.length; i++) {
      if (NOTE_TAGS[i].id === tagId) return pt(NOTE_TAGS[i].key);
    }
    return tagId;
  }
  function formatNoteBadge(note) {
    if (!note) return '';
    var parts = [];
    if (Array.isArray(note.tags) && note.tags.length) {
      parts.push(note.tags.map(noteTagLabel).join(', '));
    }
    if (note.text) parts.push(String(note.text));
    return parts.length ? ('📝 ' + parts.join(' · ')) : '';
  }

  var noteDialog = null;
  function openNoteEditor(place, onSaved) {
    if (!place || place.lat == null || place.lon == null || typeof document === 'undefined') return;
    var existing = getPlaceNote(place.lat, place.lon);
    var picked = Object.create(null);
    if (existing && Array.isArray(existing.tags)) existing.tags.forEach(function (t) { picked[t] = true; });
    if (noteDialog && noteDialog.parentNode) noteDialog.parentNode.removeChild(noteDialog);
    var dlg = document.createElement('dialog');
    dlg.className = 'note-dialog';
    dlg.setAttribute('aria-label', pt('noteEditTitle'));
    var box = document.createElement('div');
    box.className = 'note-dialog-box';
    var h = document.createElement('h3');
    h.className = 'note-dialog-title';
    h.textContent = '📝 ' + pt('noteEditTitle');
    var sub = document.createElement('p');
    sub.className = 'note-dialog-place';
    sub.textContent = String(place.label || place.name || noteId(place.lat, place.lon));
    var tagRow = document.createElement('div');
    tagRow.className = 'note-tags-row';
    NOTE_TAGS.forEach(function (tg) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sort-chip' + (picked[tg.id] ? ' active' : '');
      b.setAttribute('aria-pressed', picked[tg.id] ? 'true' : 'false');
      b.textContent = pt(tg.key);
      b.addEventListener('click', function () {
        if (picked[tg.id]) delete picked[tg.id];
        else picked[tg.id] = true;
        var on = !!picked[tg.id];
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      tagRow.appendChild(b);
    });
    var ta = document.createElement('textarea');
    ta.className = 'note-textarea';
    ta.rows = 3;
    ta.maxLength = 240;
    ta.placeholder = pt('notePlaceholder');
    ta.value = existing ? (existing.text || '') : '';
    var acts = document.createElement('div');
    acts.className = 'note-dialog-actions';
    var saveB = document.createElement('button');
    saveB.type = 'button'; saveB.className = 'btn btn-solid';
    saveB.textContent = pt('noteSaveBtn');
    saveB.addEventListener('click', function () {
      var tags = NOTE_TAG_IDS.filter(function (id) { return !!picked[id]; });
      var saved = setPlaceNote(place.lat, place.lon, { label: place.label || place.name || '', text: ta.value, tags: tags });
      if (opts && opts.toast) opts.toast(pt(saved ? 'noteSavedToast' : 'noteDeletedToast'), saved ? 'ok' : '');
      closeDlg();
      if (typeof onSaved === 'function') onSaved(saved);
    });
    var cancelB = document.createElement('button');
    cancelB.type = 'button'; cancelB.className = 'btn btn-line';
    cancelB.textContent = pt('noteCancelBtn');
    cancelB.addEventListener('click', closeDlg);
    acts.appendChild(saveB);
    if (existing) {
      var delB = document.createElement('button');
      delB.type = 'button'; delB.className = 'btn btn-line p-danger';
      delB.textContent = pt('noteDeleteBtn');
      delB.addEventListener('click', function () {
        deletePlaceNote(place.lat, place.lon);
        if (opts && opts.toast) opts.toast(pt('noteDeletedToast'));
        closeDlg();
        if (typeof onSaved === 'function') onSaved(null);
      });
      acts.appendChild(delB);
    }
    acts.appendChild(cancelB);
    box.appendChild(h); box.appendChild(sub); box.appendChild(tagRow); box.appendChild(ta); box.appendChild(acts);
    dlg.appendChild(box);
    dlg.addEventListener('click', function (ev) { if (ev.target === dlg) closeDlg(); });
    dlg.addEventListener('close', closeDlg);
    function closeDlg() {
      try { if (dlg.open && typeof dlg.close === 'function') dlg.close(); } catch (e) {}
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      if (noteDialog === dlg) noteDialog = null;
    }
    noteDialog = dlg;
    document.body.appendChild(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
    ta.focus();
  }

  function buildFeedbackUrl(lang, version, userAgent) {
    var l = lang || (opts && opts.getLang && opts.getLang()) || 'vi';
    var v = version || APP_VERSION;
    var ua = userAgent != null ? String(userAgent) : (typeof navigator !== 'undefined' && navigator.userAgent ? navigator.userAgent : '');
    var title = '[Góp ý / Bug] WC gần đây (' + v + ')';
    var body = [
      '### Mô tả góp ý hoặc lỗi',
      '',
      '',
      '### Thông tin ứng dụng (không chứa tọa độ GPS)',
      '- Version: ' + v,
      '- Language: ' + l,
      ua ? ('- User-Agent: ' + ua.slice(0, 180)) : ''
    ].filter(function (x, i, a) { return x !== '' || i < 3; }).join('\n');
    return FEEDBACK_REPO + '?title=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
  }

  function getHistory() { var a = loadJson(KEYS.history, []); return Array.isArray(a) ? a : []; }
  function addHistory(entry) {
    if (!entry || !entry.label) return;
    var list = getHistory().filter(function (x) {
      return entry.type === 'addr' ? !(x.type === 'addr' && x.label === entry.label) : !(x.type === 'cat' && x.cat === entry.cat);
    });
    list.unshift({
      type: entry.type,
      label: String(entry.label).slice(0, 80),
      labelKey: entry.labelKey ? String(entry.labelKey).slice(0, 40) : null,
      lat: entry.lat != null ? Number(entry.lat) : null,
      lon: entry.lon != null ? Number(entry.lon) : null,
      cat: entry.cat || null,
      ts: Date.now()
    });
    if (list.length > MAX_HIST) list = list.slice(0, MAX_HIST);
    saveJson(KEYS.history, list);
    var pPanel = typeof document !== 'undefined' ? document.getElementById('panel-personal') : null;
    if (pPanel && !pPanel.hidden) renderPanel();
    else panelDirty = true;
  }
  function clearHistory() { saveJson(KEYS.history, []); renderPanel(); }

  function getFavPhrases() { var a = loadJson(KEYS.favPhrases, []); return Array.isArray(a) ? a : []; }
  function isFavPhrase(id) { return getFavPhrases().indexOf(id) >= 0; }
  function toggleFavPhrase(id) {
    var list = getFavPhrases();
    var idx = list.indexOf(id);
    var saved;
    if (idx >= 0) {
      list.splice(idx, 1); saved = false;
      if (opts && opts.toast) opts.toast(pt('removedPlace'));
    } else {
      list.unshift(id); saved = true;
      if (opts && opts.toast) opts.toast(pt('savedPlace'), 'ok');
    }
    saveJson(KEYS.favPhrases, list);
    return saved;
  }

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
      for (var i = 0; i < anchors.length; i++) byCat[anchors[i].getAttribute('data-cat')] = anchors[i];
      var visibleCount = 0;
      cfg.order.forEach(function (catId) {
        var a = byCat[catId];
        if (!a) return;
        var isHidden = !!cfg.hidden[catId];
        a.hidden = isHidden;
        if (!isHidden) visibleCount++;
        grid.appendChild(a);
      });
      var anyVisible = cfg.order.some(function (id) { return !cfg.hidden[id]; });
      var otherFold = document.getElementById('fold-other');
      if (otherFold) {
        otherFold.hidden = !anyVisible;
        var foldCount = otherFold.querySelector ? otherFold.querySelector('.fold-count') : null;
        if (foldCount) foldCount.textContent = String(visibleCount);
      }
      var otherTitle = document.querySelector('.other-title');
      if (otherTitle) otherTitle.hidden = !anyVisible;
      grid.hidden = !anyVisible;
    }
  }

  function renderPanel() {
    if (!panelBody || !opts) return;
    panelDirty = false;
    var openGroups = {};
    if (typeof panelBody.querySelectorAll === 'function') {
      var existingGroups = panelBody.querySelectorAll('details.p-group[id]');
      for (var gi = 0; gi < existingGroups.length; gi++) {
        if (existingGroups[gi].open) openGroups[existingGroups[gi].id] = true;
      }
    }
    panelBody.textContent = '';

    var gLang = (opts && opts.getLang) ? opts.getLang() : 'vi';
    var GROUP_LABELS = {
      vi: { display: '🎨 Giao diện & Trợ năng', saved: '⭐ Địa điểm, Ghi chú & Lịch sử', search: '🔍 Tìm kiếm, Micro & Màn hình chính', data: '💾 Ngoại tuyến, Sao lưu & Góp ý' },
      ja: { display: '🎨 表示・アクセシビリティ', saved: '⭐ 保存済み・メモ・履歴', search: '🔍 検索・マイク・ホーム設定', data: '💾 オフライン・バックアップ・要望' },
      en: { display: '🎨 Display & Accessibility', saved: '⭐ Saved Places, Notes & History', search: '🔍 Search, Mic & Home Layout', data: '💾 Offline, Backup & Feedback' },
      zh: { display: '🎨 显示与无障碍', saved: '⭐ 收藏、备注与历史记录', search: '🔍 搜索、语音与主页布局', data: '💾 离线、备份与反馈' },
      ko: { display: '🎨 화면 및 접근성', saved: '⭐ 즐겨찾기·메모·기록', search: '🔍 검색·마이크·홈 화면 설정', data: '💾 오프라인·백업·의견 보내기' },
      fil: { display: '🎨 Display at Accessibility', saved: '⭐ Mga Naka-save, Tala at Kasaysayan', search: '🔍 Paghahanap, Mikropono at Home', data: '💾 Offline, Backup at Feedback' },
      ne: { display: '🎨 प्रदर्शन र पहुँचयोग्यता', saved: '⭐ सुरक्षित स्थान, नोट र इतिहास', search: '🔍 खोज, माइक र होम लेआउट', data: '💾 अफलाइन, ब्याकअप र सुझाव' },
      id: { display: '🎨 Tampilan & Aksesibilitas', saved: '⭐ Tersimpan, Catatan & Riwayat', search: '🔍 Pencarian, Mikrofon & Beranda', data: '💾 Offline, Cadangan & Masukan' },
      my: { display: '🎨 ပြသမှုနှင့် အသုံးပြုလွယ်ကူမှု', saved: '⭐ သိမ်းထားသည်၊ မှတ်စုနှင့် မှတ်တမ်း', search: '🔍 ရှာဖွေမှု၊ မိုက်နှင့် ပင်မစာမျက်နှာ', data: '💾 အော့ဖ်လိုင်း၊ အရန်သိမ်းနှင့် အကြံပြုချက်' },
      'pt-BR': { display: '🎨 Exibição e Acessibilidade', saved: '⭐ Favoritos, Notas e Histórico', search: '🔍 Busca, Microfone e Tela Inicial', data: '💾 Offline, Backup e Feedback' }
    };
    var gMap = GROUP_LABELS[gLang] || GROUP_LABELS[String(gLang || '').split('-')[0]] || GROUP_LABELS.en;
    function makeGroup(id, key) {
      var det = document.createElement('details');
      det.className = 'p-group';
      det.id = id;
      if (openGroups[id]) det.open = true;
      var sum = document.createElement('summary');
      sum.textContent = gMap[key] || key;
      det.appendChild(sum);
      var inner = document.createElement('div');
      inner.className = 'p-group-body';
      det.appendChild(inner);
      panelBody.appendChild(det);
      return inner;
    }

    var grpAccount = (typeof window !== 'undefined' && window.WCAuth && typeof window.WCAuth.renderAccountSection === 'function')
      ? makeGroup('pg-account', 'display')
      : null;
    if (grpAccount) {
      var accSum = grpAccount.parentNode && grpAccount.parentNode.querySelector ? grpAccount.parentNode.querySelector('summary') : null;
      if (accSum && typeof window.WCAuth.getGroupLabel === 'function') accSum.textContent = window.WCAuth.getGroupLabel();
      window.WCAuth.renderAccountSection(grpAccount, {
        getLang: function () { return gLang; },
        toast: opts && opts.toast
      });
    }
    var grpDisplay = makeGroup('pg-display', 'display');
    var grpSaved = makeGroup('pg-saved', 'saved');
    var grpSearch = makeGroup('pg-search', 'search');
    var grpData = makeGroup('pg-data', 'data');

    /* 1. Theme */
    var secTheme = document.createElement('div'); secTheme.className = 'personal-sec';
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
    grpDisplay.appendChild(secTheme);

    /* 2. Default language */
    var secLang = document.createElement('div'); secLang.className = 'personal-sec';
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
      } else if (opts.setLanguage) {
        opts.setLanguage(sel.value, true);
      }
    });
    secLang.appendChild(sel);
    grpDisplay.appendChild(secLang);

    /* 3. Favorite places */
    var secFav = document.createElement('div'); secFav.className = 'personal-sec';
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
          var det = document.getElementById('personal-panel'); if (det) det.open = false;
        });
        var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'p-mini-btn'; rm.textContent = '✕';
        rm.setAttribute('aria-label', pt('removedPlace'));
        rm.addEventListener('click', function () { toggleFavPlace(pl); });
        li.appendChild(main); li.appendChild(rm); ulF.appendChild(li);
      });
      secFav.appendChild(ulF);
    }
    grpSaved.appendChild(secFav);

    /* 3b. Personal WC notes */
    var secNotes = document.createElement('div'); secNotes.className = 'personal-sec';
    var hNotes = document.createElement('h3'); hNotes.textContent = pt('notesSectionTitle');
    secNotes.appendChild(hNotes);
    var notesList = listPlaceNotes();
    if (!notesList.length) {
      var en = document.createElement('p'); en.className = 'p-empty'; en.textContent = pt('notesEmpty');
      secNotes.appendChild(en);
    } else {
      var ulN = document.createElement('ul'); ulN.className = 'p-list';
      notesList.forEach(function (ntObj) {
        var li = document.createElement('li'); li.className = 'p-item';
        var main = document.createElement('button'); main.type = 'button'; main.className = 'p-item-main';
        var st = document.createElement('strong'); st.textContent = '📝 ' + ntObj.label;
        main.appendChild(st);
        var desc = formatNoteBadge(ntObj).replace(/^📝\s*/, '');
        if (desc) { var sm = document.createElement('small'); sm.textContent = desc; main.appendChild(sm); }
        main.addEventListener('click', function () {
          if (opts.onSelectPlace) opts.onSelectPlace({ label: ntObj.label, lat: ntObj.lat, lon: ntObj.lon, sub: '' });
          var det = document.getElementById('personal-panel'); if (det) det.open = false;
        });
        var ed = document.createElement('button'); ed.type = 'button'; ed.className = 'p-mini-btn'; ed.textContent = '✎';
        ed.setAttribute('aria-label', pt('noteEditTitle'));
        ed.addEventListener('click', function () {
          openNoteEditor({ label: ntObj.label, lat: ntObj.lat, lon: ntObj.lon }, function () {
            if (opts.onDataCleared) opts.onDataCleared();
          });
        });
        var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'p-mini-btn'; rm.textContent = '✕';
        rm.setAttribute('aria-label', pt('noteDeleteBtn'));
        rm.addEventListener('click', function () {
          deletePlaceNote(ntObj.lat, ntObj.lon);
          if (opts.toast) opts.toast(pt('noteDeletedToast'));
          if (opts.onDataCleared) opts.onDataCleared();
        });
        li.appendChild(main); li.appendChild(ed); li.appendChild(rm); ulN.appendChild(li);
      });
      secNotes.appendChild(ulN);
    }
    grpSaved.appendChild(secNotes);

    /* 4. Search history */
    var secHist = document.createElement('div'); secHist.className = 'personal-sec';
    var hHist = document.createElement('h3');
    var ht = document.createElement('span'); ht.textContent = pt('historyTitle');
    hHist.appendChild(ht);
    var hist = getHistory();
    if (hist.length) {
      var clr = document.createElement('button'); clr.type = 'button'; clr.className = 'p-link-btn';
      clr.textContent = pt('clearHistory'); clr.addEventListener('click', clearHistory);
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
        var catLbl = (item.labelKey || item.cat) ? opts.trCore(item.labelKey || item.cat) : '';
        var displayCat = (catLbl && catLbl !== item.labelKey && catLbl !== item.cat) ? catLbl : (item.label || catLbl);
        st.textContent = item.type === 'addr' ? ('📍 ' + item.label) : ('🔎 ' + displayCat);
        main.appendChild(st);
        main.addEventListener('click', function () {
          if (item.type === 'addr' && item.lat != null && item.lon != null && opts.onSelectPlace) {
            opts.onSelectPlace({ label: item.label, lat: item.lat, lon: item.lon, sub: '' });
          } else if (item.type === 'cat' && item.cat && opts.onOpenCat) {
            opts.onOpenCat(item.cat);
          }
          var det = document.getElementById('personal-panel'); if (det) det.open = false;
        });
        li.appendChild(main); ulH.appendChild(li);
      });
      secHist.appendChild(ulH);
    }
    grpSaved.appendChild(secHist);

    /* 5. Customize home buttons */
    var secCust = document.createElement('div'); secCust.className = 'personal-sec';
    var hCust = document.createElement('h3'); hCust.textContent = pt('customizeTitle');
    secCust.appendChild(hCust);
    var cfg = getHomeCfg();
    var box = document.createElement('div'); box.className = 'custom-btn-list';

    SECTION_ITEMS.forEach(function (it) {
      var row = document.createElement('div'); row.className = 'custom-btn-row';
      var lbl = document.createElement('label');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !cfg.hidden[it.id];
      cb.addEventListener('change', function () {
        var c = getHomeCfg(); c.hidden[it.id] = !cb.checked; saveJson(KEYS.homeCfg, c); applyHomeCfg();
      });
      var sp = document.createElement('span'); sp.textContent = pt(it.labelKey);
      lbl.appendChild(cb); lbl.appendChild(sp); row.appendChild(lbl); box.appendChild(row);
    });

    cfg.order.forEach(function (catId, idx) {
      var row = document.createElement('div'); row.className = 'custom-btn-row';
      var lbl = document.createElement('label');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !cfg.hidden[catId];
      cb.addEventListener('change', function () {
        var c = getHomeCfg(); c.hidden[catId] = !cb.checked; saveJson(KEYS.homeCfg, c); applyHomeCfg();
      });
      var sp = document.createElement('span'); sp.textContent = opts.trCore(catId);
      lbl.appendChild(cb); lbl.appendChild(sp);

      var up = document.createElement('button'); up.type = 'button'; up.className = 'p-mini-btn'; up.textContent = '↑';
      up.setAttribute('aria-label', opts.trCore('ariaMoveUp') + ': ' + opts.trCore(catId));
      up.disabled = idx === 0;
      up.addEventListener('click', function () {
        var c = getHomeCfg(); var t = c.order[idx - 1]; c.order[idx - 1] = c.order[idx]; c.order[idx] = t;
        saveJson(KEYS.homeCfg, c); applyHomeCfg(); renderPanel();
      });
      var dn = document.createElement('button'); dn.type = 'button'; dn.className = 'p-mini-btn'; dn.textContent = '↓';
      dn.setAttribute('aria-label', opts.trCore('ariaMoveDown') + ': ' + opts.trCore(catId));
      dn.disabled = idx === cfg.order.length - 1;
      dn.addEventListener('click', function () {
        var c = getHomeCfg(); var t = c.order[idx + 1]; c.order[idx + 1] = c.order[idx]; c.order[idx] = t;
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
      invalidateMemCache(KEYS.homeCfg);
      applyHomeCfg(); renderPanel();
      if (opts.toast) opts.toast(pt('layoutResetToast'), 'ok');
    });
    var rAll = document.createElement('button'); rAll.type = 'button'; rAll.className = 'btn btn-line p-danger';
    rAll.textContent = pt('clearAllData');
    rAll.addEventListener('click', function () {
      if (!confirm(pt('clearConfirm'))) return;
      [
        KEYS.favPlaces, KEYS.placeNotes, KEYS.history, KEYS.favPhrases, KEYS.homeCfg,
        KEYS.theme, KEYS.lastWeather, 'wc-voice-settings',
        EXTRA_SETTING_KEYS.a11y, EXTRA_SETTING_KEYS.addrAutoClear, EXTRA_SETTING_KEYS.voiceAutoStop,
        EXTRA_SETTING_KEYS.voiceLang, EXTRA_SETTING_KEYS.camAutoCapture, EXTRA_SETTING_KEYS.camAutoDelay,
        EXTRA_SETTING_KEYS.pmtilesUrl, EXTRA_SETTING_KEYS.pmtilesLocalMeta, EXTRA_SETTING_KEYS.lastQuake
      ].forEach(function (k) {
        try { localStorage.removeItem(k); } catch (e) {}
      });
      invalidateMemCache();
      if (typeof window !== 'undefined') {
        if (window.WCVoiceNav && window.WCVoiceNav.loadSettings) window.WCVoiceNav.loadSettings();
        if (window.WCA11y && window.WCA11y.reset) window.WCA11y.reset();
        if (window.WCAddrAutoClear && window.WCAddrAutoClear.stopTimer) window.WCAddrAutoClear.stopTimer();
        if (window.WCVoiceSearch && window.WCVoiceSearch.syncAutoStop) window.WCVoiceSearch.syncAutoStop();
        if (window.WCCamera && window.WCCamera.reloadSettings) window.WCCamera.reloadSettings();
        if (window.WCOfflineMap && window.WCOfflineMap.setPmtilesUrl) window.WCOfflineMap.setPmtilesUrl('');
        if (window.WCOfflineMap && window.WCOfflineMap.deleteLocalArchive) window.WCOfflineMap.deleteLocalArchive().catch(function () {});
      }
      applyTheme('auto'); applyHomeCfg(); renderPanel();
      if (opts.onDataCleared) opts.onDataCleared();
      if (opts.toast) opts.toast(pt('clearedToast'));
    });
    resetRow.appendChild(rLayout); resetRow.appendChild(rAll); secCust.appendChild(resetRow);
    grpSearch.appendChild(secCust);

    /* 6. Backup & Restore JSON */
    var secBk = document.createElement('div'); secBk.className = 'personal-sec';
    var hBk = document.createElement('h3'); hBk.textContent = pt('backupTitle');
    secBk.appendChild(hBk);
    var bkHint = document.createElement('p'); bkHint.className = 'p-empty'; bkHint.textContent = pt('backupHint');
    secBk.appendChild(bkHint);
    var bkRow = document.createElement('div'); bkRow.className = 'p-reset-row';
    var expBtn = document.createElement('button'); expBtn.type = 'button'; expBtn.className = 'btn btn-line';
    expBtn.textContent = '⬇ ' + pt('exportBtn');
    expBtn.addEventListener('click', exportBackup);
    var impBtn = document.createElement('button'); impBtn.type = 'button'; impBtn.className = 'btn btn-line';
    impBtn.textContent = '⬆ ' + pt('importBtn');
    var fileIn = document.createElement('input');
    fileIn.type = 'file'; fileIn.accept = 'application/json,.json'; fileIn.hidden = true;
    fileIn.addEventListener('change', function () {
      var f = fileIn.files && fileIn.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var ok = importBackup(String(reader.result || ''));
        if (opts && opts.toast) opts.toast(pt(ok ? 'importOk' : 'importErr'), ok ? 'ok' : '');
      };
      reader.onerror = function () { if (opts && opts.toast) opts.toast(pt('importErr')); };
      reader.readAsText(f);
      fileIn.value = '';
    });
    impBtn.addEventListener('click', function () { fileIn.click(); });
    bkRow.appendChild(expBtn); bkRow.appendChild(impBtn); bkRow.appendChild(fileIn);
    if (typeof window !== 'undefined' && window.WCQr) {
      var qrRow = document.createElement('div'); qrRow.className = 'p-reset-row p-qr-row';
      var qrExpBtn = document.createElement('button'); qrExpBtn.type = 'button'; qrExpBtn.className = 'btn btn-solid';
      qrExpBtn.textContent = '📱 ' + qrLabel('shareBtn');
      qrExpBtn.addEventListener('click', openQrShareDialog);
      var qrImpBtn = document.createElement('button'); qrImpBtn.type = 'button'; qrImpBtn.className = 'btn btn-line';
      qrImpBtn.textContent = '📷 ' + qrLabel('scanBtn');
      qrImpBtn.addEventListener('click', function () {
        if (window.WCCamera && typeof window.WCCamera.openSheet === 'function') {
          window.WCCamera.openSheet();
        } else {
          var code = typeof window.prompt === 'function' ? window.prompt(qrLabel('pastePrompt')) : '';
          if (code) {
            var dec = window.WCQr.decodeSharePayload(code);
            var ok = dec ? importBackup(dec) : false;
            if (opts && opts.toast) opts.toast(pt(ok ? 'importOk' : 'importErr'), ok ? 'ok' : '');
          }
        }
      });
      qrRow.appendChild(qrExpBtn); qrRow.appendChild(qrImpBtn);
      secBk.appendChild(qrRow);
    }
    secBk.appendChild(bkRow);
    grpData.appendChild(secBk);

    /* 7. Offline Cache Storage Manager */
    if (typeof caches !== 'undefined') {
      var secCache = document.createElement('div'); secCache.className = 'personal-sec';
      var hCache = document.createElement('h3'); hCache.textContent = pt('cacheTitle');
      secCache.appendChild(hCache);
      var cStat = document.createElement('p'); cStat.className = 'p-empty'; cStat.textContent = pt('cacheLoading');
      secCache.appendChild(cStat);

      function refreshCacheStats() {
        Promise.all([
          caches.open('wc-data-v1').then(function (c) { return c.keys(); }).catch(function () { return []; }),
          caches.open('wc-tiles-v1').then(function (c) { return c.keys(); }).catch(function () { return []; }),
          (navigator.storage && navigator.storage.estimate) ? navigator.storage.estimate().catch(function () { return null; }) : Promise.resolve(null)
        ]).then(function (triple) {
          var dataKeys = triple[0] || [], mapKeys = triple[1] || [], est = triple[2];
          var wcTileCnt = dataKeys.filter(function (req) {
            return /\/data\/(?:tiles|toilets)\//.test(req.url || '');
          }).length;
          var mbTxt = (est && isFinite(est.usage)) ? (' · ~' + (est.usage / (1024 * 1024)).toFixed(1) + ' MB') : '';
          cStat.textContent = pt('cacheSummary')
            .replace('{wc}', String(wcTileCnt))
            .replace('{map}', String(mapKeys.length)) + mbTxt;
        }).catch(function () { cStat.textContent = ''; });
      }
      refreshCacheStats();

      var cRow = document.createElement('div'); cRow.className = 'p-reset-row';
      var clrMapBtn = document.createElement('button'); clrMapBtn.type = 'button'; clrMapBtn.className = 'btn btn-line';
      clrMapBtn.textContent = '🧹 ' + pt('clearMapCacheBtn');
      clrMapBtn.addEventListener('click', function () {
        caches.delete('wc-tiles-v1').then(function () {
          refreshCacheStats();
          if (opts && opts.toast) opts.toast(pt('cacheClearedToast'), 'ok');
        }).catch(function () {});
      });
      var clrWcBtn = document.createElement('button'); clrWcBtn.type = 'button'; clrWcBtn.className = 'btn btn-line';
      clrWcBtn.textContent = '🗑️ ' + pt('clearWcCacheBtn');
      clrWcBtn.addEventListener('click', function () {
        caches.open('wc-data-v1').then(function (c) {
          return c.keys().then(function (keys) {
            return Promise.all(keys.filter(function (req) {
              return /\/data\/(?:tiles|toilets)\//.test(req.url || '');
            }).map(function (req) { return c.delete(req); }));
          });
        }).then(function () {
          if (window.WCOfflinePacks && WCOfflinePacks.clearMemoryTileCache) WCOfflinePacks.clearMemoryTileCache();
          refreshCacheStats();
          if (opts && opts.toast) opts.toast(pt('cacheClearedToast'), 'ok');
        }).catch(function () {});
      });
      cRow.appendChild(clrMapBtn); cRow.appendChild(clrWcBtn);
      secCache.appendChild(cRow);
      var prefHost = document.createElement('div');
      prefHost.className = 'pref-pack-host';
      secCache.appendChild(prefHost);
      grpData.appendChild(secCache);
      if (window.WCOfflinePacks && WCOfflinePacks.renderPrefPackWidget) {
        WCOfflinePacks.renderPrefPackWidget(prefHost, { onChanged: refreshCacheStats });
      }
    }

    /* 7b. Accessibility mode (large text & high contrast) */
    if (window.WCA11y && WCA11y.renderSection) {
      WCA11y.renderSection(grpDisplay, {
        lang: opts && opts.getLang ? opts.getLang() : undefined,
        toast: opts && opts.toast
      });
    }

    /* 7c. Offline base map (fallback grid + optional PMTiles URL) */
    if (window.WCOfflineMap && WCOfflineMap.renderSettingsSection) {
      WCOfflineMap.renderSettingsSection(grpData, {
        lang: opts && opts.getLang ? opts.getLang() : undefined,
        toast: opts && opts.toast
      });
    }

    /* 7d. Auto-clear address input */
    if (window.WCAddrAutoClear && WCAddrAutoClear.renderSettingsSection) {
      WCAddrAutoClear.renderSettingsSection(grpSearch, {
        lang: opts && opts.getLang ? opts.getLang() : undefined,
        toast: opts && opts.toast
      });
    }

    /* 7e. Auto-stop microphone on silence */
    if (window.WCVoiceSearch && WCVoiceSearch.renderSettingsSection) {
      WCVoiceSearch.renderSettingsSection(grpSearch, {
        lang: opts && opts.getLang ? opts.getLang() : undefined,
        toast: opts && opts.toast
      });
    }

    /* 8. Feedback / Bug Report */
    var secFb = document.createElement('div'); secFb.className = 'personal-sec';
    var hFb = document.createElement('h3'); hFb.textContent = pt('feedbackTitle');
    secFb.appendChild(hFb);
    var fbHint = document.createElement('p'); fbHint.className = 'p-empty'; fbHint.textContent = pt('feedbackHint');
    secFb.appendChild(fbHint);
    var fbRow = document.createElement('div'); fbRow.className = 'p-reset-row';
    var fbLink = document.createElement('a');
    fbLink.className = 'btn btn-line fb-issue-btn';
    fbLink.target = '_blank';
    fbLink.rel = 'noopener noreferrer';
    fbLink.href = buildFeedbackUrl();
    fbLink.textContent = '💬 ' + pt('feedbackBtn');
    fbRow.appendChild(fbLink);
    secFb.appendChild(fbRow);
    grpData.appendChild(secFb);
  }

  var VALID_LANGS = ['vi', 'ja', 'en', 'zh', 'ko', 'fil', 'ne', 'id', 'my', 'pt-BR'];

  function sanitizeBackupUrl(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    if (typeof window !== 'undefined' && window.WCOfflineMap && typeof window.WCOfflineMap.validateUrl === 'function') {
      return window.WCOfflineMap.validateUrl(s);
    }
    try {
      var u = new URL(s);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
      return u.toString().replace(/%7B([zxsyr])%7D/gi, '{$1}');
    } catch (e) {
      return null;
    }
  }

  function sanitizeA11yBackup(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var leg = { sm: 90, md: 100, lg: 115, xl: 130 };
    var pct = 100;
    if (raw.fontPercent != null && isFinite(Number(raw.fontPercent))) {
      pct = Math.max(85, Math.min(140, Math.round(Number(raw.fontPercent) / 5) * 5));
    } else if (raw.fontSize && leg[raw.fontSize]) {
      pct = leg[raw.fontSize];
    } else if (raw.largeText) {
      pct = 115;
    }
    var bucket = pct <= 92 ? 'sm' : (pct >= 125 ? 'xl' : (pct >= 110 ? 'lg' : 'md'));
    return {
      fontPercent: pct,
      fontSize: bucket,
      largeText: pct >= 115,
      highContrast: !!raw.highContrast
    };
  }

  function sanitizeTimedToggleBackup(raw, defSec) {
    if (!raw || typeof raw !== 'object') return null;
    var sec = Math.round(Number(raw.seconds));
    if (!isFinite(sec)) sec = defSec;
    sec = Math.max(3, Math.min(60, sec));
    return {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      seconds: sec
    };
  }

  function parseBackupPayload(rawText) {
    try {
      var obj = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
      if (!obj || typeof obj !== 'object' || obj.app !== 'wc-gan-day') return null;
      var out = {};
      if (obj.theme === 'auto' || obj.theme === 'light' || obj.theme === 'dark') out.theme = obj.theme;
      if (obj.lang === null || obj.lang === 'auto' || VALID_LANGS.indexOf(obj.lang) >= 0) out.lang = obj.lang;
      if (Array.isArray(obj.favPlaces)) {
        out.favPlaces = obj.favPlaces.filter(function (p) {
          return p && isFinite(Number(p.lat)) && isFinite(Number(p.lon)) &&
            Number(p.lat) >= -90 && Number(p.lat) <= 90 && Number(p.lon) >= -180 && Number(p.lon) <= 180;
        }).slice(0, MAX_FAVS).map(function (p) {
          var lat = Number(p.lat), lon = Number(p.lon);
          return { id: placeId(lat, lon), label: String(p.label || placeId(lat, lon)).slice(0, 80), sub: String(p.sub || '').slice(0, 120), lat: lat, lon: lon };
        });
      }
      if (Array.isArray(obj.placeNotes)) {
        out.placeNotes = obj.placeNotes.filter(function (n) {
          return n && isFinite(Number(n.lat)) && isFinite(Number(n.lon)) &&
            Number(n.lat) >= -90 && Number(n.lat) <= 90 && Number(n.lon) >= -180 && Number(n.lon) <= 180;
        }).slice(0, MAX_NOTES).map(function (n) {
          var lat = Number(n.lat), lon = Number(n.lon);
          var id = noteId(lat, lon);
          var text = String(n.text || '').trim().slice(0, 240);
          var tags = sanitizeTags(n.tags);
          return {
            id: id,
            label: String(n.label || id).slice(0, 80),
            lat: lat,
            lon: lon,
            text: text,
            tags: tags,
            updatedAt: isFinite(Number(n.updatedAt)) ? Number(n.updatedAt) : Date.now()
          };
        }).filter(function (n) { return n.text || n.tags.length; });
      }
      if (Array.isArray(obj.favPhrases)) {
        out.favPhrases = obj.favPhrases.filter(function (id) { return typeof id === 'string' && id.length > 0 && id.length <= 40; }).slice(0, 50);
      }
      if (Array.isArray(obj.history)) {
        out.history = obj.history.filter(function (h) { return h && (h.type === 'addr' || h.type === 'cat') && typeof h.label === 'string'; })
          .slice(0, MAX_HIST).map(function (h) {
            return {
              type: h.type,
              label: String(h.label).slice(0, 80),
              labelKey: h.labelKey ? String(h.labelKey).slice(0, 40) : null,
              lat: h.lat != null && isFinite(Number(h.lat)) ? Number(h.lat) : null,
              lon: h.lon != null && isFinite(Number(h.lon)) ? Number(h.lon) : null,
              cat: h.cat ? String(h.cat).slice(0, 32) : null,
              ts: isFinite(Number(h.ts)) ? Number(h.ts) : Date.now()
            };
          });
      }
      if (obj.homeCfg && typeof obj.homeCfg === 'object') {
        var hidden = {};
        if (obj.homeCfg.hidden && typeof obj.homeCfg.hidden === 'object') {
          Object.keys(obj.homeCfg.hidden).forEach(function (k) { if (obj.homeCfg.hidden[k]) hidden[String(k).slice(0, 32)] = true; });
        }
        var order = Array.isArray(obj.homeCfg.order)
          ? obj.homeCfg.order.filter(function (id) { return DEFAULT_GRID_ORDER.indexOf(id) >= 0; })
          : [];
        DEFAULT_GRID_ORDER.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
        out.homeCfg = { hidden: hidden, order: order };
      }
      if (obj.a11y && typeof obj.a11y === 'object') {
        var a11yClean = sanitizeA11yBackup(obj.a11y);
        if (a11yClean) out.a11y = a11yClean;
      }
      if (obj.addrAutoClear && typeof obj.addrAutoClear === 'object') {
        var acClean = sanitizeTimedToggleBackup(obj.addrAutoClear, 15);
        if (acClean) out.addrAutoClear = acClean;
      }
      if (obj.voiceAutoStop && typeof obj.voiceAutoStop === 'object') {
        var vsClean = sanitizeTimedToggleBackup(obj.voiceAutoStop, 10);
        if (vsClean) out.voiceAutoStop = vsClean;
      }
      if (typeof obj.camAutoCapture === 'boolean') {
        out.camAutoCapture = obj.camAutoCapture;
      } else if (obj.camAutoCapture === '1' || obj.camAutoCapture === '0') {
        out.camAutoCapture = obj.camAutoCapture === '1';
      }
      if (obj.camAutoDelay != null && isFinite(Number(obj.camAutoDelay))) {
        out.camAutoDelay = Math.max(2, Math.min(10, Math.round(Number(obj.camAutoDelay))));
      }
      if (typeof obj.pmtilesUrl === 'string') {
        var cleanUrl = sanitizeBackupUrl(obj.pmtilesUrl);
        if (cleanUrl !== null) out.pmtilesUrl = cleanUrl;
      }
      if (obj.voiceLang === 'ja-JP' || obj.voiceLang === 'vi-VN' || obj.voiceLang === 'en-US') {
        out.voiceLang = obj.voiceLang;
      }
      return out;
    } catch (e) {
      return null;
    }
  }

  function buildBackupPayload() {
    var savedLang = null;
    var a11yVal = null;
    var addrAutoClearVal = null;
    var voiceAutoStopVal = null;
    var camAutoCaptureVal = false;
    var camAutoDelayVal = 4;
    var pmtilesUrlVal = '';
    var voiceLangVal = 'ja-JP';
    try { savedLang = localStorage.getItem(KEYS.lang); } catch (e) {}
    try {
      var vl = localStorage.getItem(EXTRA_SETTING_KEYS.voiceLang);
      if (vl === 'ja-JP' || vl === 'vi-VN' || vl === 'en-US') voiceLangVal = vl;
    } catch (e) {}
    try {
      if (typeof window !== 'undefined' && window.WCA11y && typeof window.WCA11y.load === 'function') {
        a11yVal = window.WCA11y.load();
      } else {
        a11yVal = sanitizeA11yBackup(JSON.parse(localStorage.getItem(EXTRA_SETTING_KEYS.a11y) || 'null')) ||
          { fontPercent: 100, fontSize: 'md', largeText: false, highContrast: false };
      }
    } catch (e) { a11yVal = { fontPercent: 100, fontSize: 'md', largeText: false, highContrast: false }; }
    try {
      if (typeof window !== 'undefined' && window.WCAddrAutoClear && typeof window.WCAddrAutoClear.load === 'function') {
        addrAutoClearVal = window.WCAddrAutoClear.load();
      } else {
        addrAutoClearVal = sanitizeTimedToggleBackup(JSON.parse(localStorage.getItem(EXTRA_SETTING_KEYS.addrAutoClear) || 'null'), 15) ||
          { enabled: true, seconds: 15 };
      }
    } catch (e) { addrAutoClearVal = { enabled: true, seconds: 15 }; }
    try {
      if (typeof window !== 'undefined' && window.WCVoiceSearch && typeof window.WCVoiceSearch.loadAutoStop === 'function') {
        voiceAutoStopVal = window.WCVoiceSearch.loadAutoStop();
      } else {
        voiceAutoStopVal = sanitizeTimedToggleBackup(JSON.parse(localStorage.getItem(EXTRA_SETTING_KEYS.voiceAutoStop) || 'null'), 10) ||
          { enabled: true, seconds: 10 };
      }
    } catch (e) { voiceAutoStopVal = { enabled: true, seconds: 10 }; }
    try { camAutoCaptureVal = localStorage.getItem(EXTRA_SETTING_KEYS.camAutoCapture) === '1'; } catch (e) {}
    try {
      var dRaw = parseInt(localStorage.getItem(EXTRA_SETTING_KEYS.camAutoDelay) || '', 10);
      if (isFinite(dRaw) && dRaw >= 2 && dRaw <= 10) camAutoDelayVal = dRaw;
    } catch (e) {}
    try {
      if (typeof window !== 'undefined' && window.WCOfflineMap && typeof window.WCOfflineMap.getPmtilesUrl === 'function') {
        pmtilesUrlVal = window.WCOfflineMap.getPmtilesUrl();
      } else {
        pmtilesUrlVal = String(localStorage.getItem(EXTRA_SETTING_KEYS.pmtilesUrl) || '').trim();
      }
    } catch (e) {}
    return {
      app: 'wc-gan-day',
      version: 3,
      exportedAt: new Date().toISOString(),
      theme: getTheme(),
      lang: savedLang || 'auto',
      favPlaces: getFavPlaces(),
      placeNotes: listPlaceNotes(),
      favPhrases: getFavPhrases(),
      history: getHistory(),
      homeCfg: getHomeCfg(),
      a11y: a11yVal,
      addrAutoClear: addrAutoClearVal,
      voiceAutoStop: voiceAutoStopVal,
      voiceLang: voiceLangVal,
      camAutoCapture: camAutoCaptureVal,
      camAutoDelay: camAutoDelayVal,
      pmtilesUrl: pmtilesUrlVal
    };
  }

  function exportBackup() {
    var payload = buildBackupPayload();
    try {
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'wc-ganday-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      if (opts && opts.toast) opts.toast(pt('exportOk'), 'ok');
    } catch (e) {
      if (opts && opts.toast) opts.toast(pt('importErr'));
    }
  }

  function importBackup(rawText) {
    var parsed = parseBackupPayload(rawText);
    if (!parsed) return false;
    if (parsed.favPlaces) saveJson(KEYS.favPlaces, parsed.favPlaces);
    if (parsed.placeNotes) {
      var nMap = {};
      parsed.placeNotes.forEach(function (n) { nMap[n.id] = n; });
      saveJson(KEYS.placeNotes, trimNotesMap(nMap));
    }
    if (parsed.favPhrases) saveJson(KEYS.favPhrases, parsed.favPhrases);
    if (parsed.history) saveJson(KEYS.history, parsed.history);
    if (parsed.homeCfg) saveJson(KEYS.homeCfg, parsed.homeCfg);
    if (parsed.a11y) {
      if (typeof window !== 'undefined' && window.WCA11y && typeof window.WCA11y.apply === 'function') {
        window.WCA11y.apply(parsed.a11y);
      } else {
        try { localStorage.setItem(EXTRA_SETTING_KEYS.a11y, JSON.stringify(parsed.a11y)); } catch (e) {}
      }
    }
    if (parsed.addrAutoClear) {
      if (typeof window !== 'undefined' && window.WCAddrAutoClear && typeof window.WCAddrAutoClear.save === 'function') {
        var acSaved = window.WCAddrAutoClear.save(parsed.addrAutoClear);
        if (acSaved.enabled && window.WCAddrAutoClear.scheduleClear) window.WCAddrAutoClear.scheduleClear();
        else if (!acSaved.enabled && window.WCAddrAutoClear.stopTimer) window.WCAddrAutoClear.stopTimer();
      } else {
        try { localStorage.setItem(EXTRA_SETTING_KEYS.addrAutoClear, JSON.stringify(parsed.addrAutoClear)); } catch (e) {}
      }
    }
    if (parsed.voiceAutoStop) {
      if (typeof window !== 'undefined' && window.WCVoiceSearch && typeof window.WCVoiceSearch.saveAutoStop === 'function') {
        window.WCVoiceSearch.saveAutoStop(parsed.voiceAutoStop);
        if (window.WCVoiceSearch.syncAutoStop) window.WCVoiceSearch.syncAutoStop();
      } else {
        try { localStorage.setItem(EXTRA_SETTING_KEYS.voiceAutoStop, JSON.stringify(parsed.voiceAutoStop)); } catch (e) {}
      }
    }
    if (parsed.voiceLang) {
      try { localStorage.setItem(EXTRA_SETTING_KEYS.voiceLang, parsed.voiceLang); } catch (e) {}
    }
    var camChanged = false;
    if (typeof parsed.camAutoCapture === 'boolean') {
      try { localStorage.setItem(EXTRA_SETTING_KEYS.camAutoCapture, parsed.camAutoCapture ? '1' : '0'); } catch (e) {}
      camChanged = true;
    }
    if (typeof parsed.camAutoDelay === 'number') {
      try { localStorage.setItem(EXTRA_SETTING_KEYS.camAutoDelay, String(parsed.camAutoDelay)); } catch (e) {}
      camChanged = true;
    }
    if (camChanged && typeof window !== 'undefined' && window.WCCamera && typeof window.WCCamera.reloadSettings === 'function') {
      window.WCCamera.reloadSettings();
    }
    if (typeof parsed.pmtilesUrl === 'string') {
      if (typeof window !== 'undefined' && window.WCOfflineMap && typeof window.WCOfflineMap.setPmtilesUrl === 'function') {
        window.WCOfflineMap.setPmtilesUrl(parsed.pmtilesUrl);
      } else {
        try {
          if (parsed.pmtilesUrl) localStorage.setItem(EXTRA_SETTING_KEYS.pmtilesUrl, parsed.pmtilesUrl);
          else localStorage.removeItem(EXTRA_SETTING_KEYS.pmtilesUrl);
        } catch (e) {}
      }
    }
    if (parsed.theme) applyTheme(parsed.theme);
    if (parsed.lang === 'auto' || parsed.lang === null) {
      try { localStorage.removeItem(KEYS.lang); } catch (e) {}
      if (opts && opts.onResetAutoLang) opts.onResetAutoLang();
    } else if (parsed.lang && opts && opts.setLanguage) {
      opts.setLanguage(parsed.lang, true);
    }
    applyHomeCfg();
    renderPanel();
    if (opts && opts.onDataCleared) opts.onDataCleared();
    return true;
  }

  var QR_LABELS = {
    vi: {
      shareBtn: 'Chia sẻ qua mã QR',
      scanBtn: 'Quét mã QR để nhập',
      title: 'Chia sẻ WC yêu thích & cài đặt qua QR',
      hint: 'Đưa mã này cho máy khác quét bằng camera trong app (mục Tìm kiếm → Camera) để chuyển nhanh dữ liệu không cần file JSON.',
      summary: '{f} địa điểm yêu thích · {n} ghi chú · {p} câu Nhật',
      tooLarge: 'Dữ liệu hơi lớn cho 1 mã QR — hãy dùng xuất file JSON hoặc sao chép mã bên dưới.',
      copyCode: 'Sao chép mã chia sẻ',
      copied: 'Đã sao chép mã chia sẻ!',
      pasteLabel: 'Hoặc dán mã chia sẻ (WC1:…) từ máy khác:',
      pasteApply: 'Nhập từ mã',
      pastePrompt: 'Dán mã chia sẻ WC1:... vào đây:',
      close: 'Đóng'
    },
    ja: {
      shareBtn: 'QRコードで共有',
      scanBtn: 'QRを読み取って取込',
      title: 'お気に入り・設定をQRで共有',
      hint: '別のスマホのアプリ内カメラ（検索 → カメラ）でこのQRを読み取ると、JSONファイルなしで移行できます。',
      summary: 'お気に入り {f}件・メモ {n}件・フレーズ {p}件',
      tooLarge: 'データが大きすぎるため、JSONエクスポートまたは下のコードコピーをご利用ください。',
      copyCode: '共有コードをコピー',
      copied: '共有コードをコピーしました！',
      pasteLabel: 'または別の端末の共有コード（WC1:…）を貼り付け：',
      pasteApply: 'コードで取込',
      pastePrompt: 'WC1:... の共有コードを貼り付けてください：',
      close: '閉じる'
    },
    en: {
      shareBtn: 'Share via QR code',
      scanBtn: 'Scan QR to import',
      title: 'Share favorites & settings via QR',
      hint: 'Scan this QR code with the in-app camera (Search → Camera) on another phone to transfer without JSON files.',
      summary: '{f} favorite places · {n} notes · {p} phrases',
      tooLarge: 'Too much data for a single QR code — please use JSON export or copy the code below.',
      copyCode: 'Copy share code',
      copied: 'Share code copied!',
      pasteLabel: 'Or paste a share code (WC1:…) from another phone:',
      pasteApply: 'Import code',
      pastePrompt: 'Paste WC1:... share code here:',
      close: 'Close'
    }
  };

  function qrLabel(key) {
    var l = (opts && opts.getLang && opts.getLang()) || 'vi';
    var base = String(l).split('-')[0];
    var m = QR_LABELS[l] || QR_LABELS[base] || QR_LABELS.en;
    return m[key] || QR_LABELS.en[key] || key;
  }

  var qrDialog = null;
  function openQrShareDialog() {
    if (typeof document === 'undefined' || !window.WCQr) return;
    if (qrDialog && qrDialog.parentNode) qrDialog.parentNode.removeChild(qrDialog);

    var payload = buildBackupPayload();
    var encoded = window.WCQr.encodeSharePayload(payload);

    var dlg = document.createElement('dialog');
    dlg.className = 'qr-share-dialog';
    dlg.setAttribute('aria-label', qrLabel('title'));

    var box = document.createElement('div');
    box.className = 'qr-share-box';

    var h = document.createElement('h3');
    h.className = 'qr-share-title';
    h.textContent = '📱 ' + qrLabel('title');
    box.appendChild(h);

    var hint = document.createElement('p');
    hint.className = 'p-empty';
    hint.textContent = qrLabel('hint');
    box.appendChild(hint);

    var sum = document.createElement('p');
    sum.className = 'qr-share-sum';
    sum.textContent = qrLabel('summary')
      .replace('{f}', String((payload.favPlaces || []).length))
      .replace('{n}', String((payload.placeNotes || []).length))
      .replace('{p}', String((payload.favPhrases || []).length));
    box.appendChild(sum);

    if (encoded && encoded.fits) {
      var wrap = document.createElement('div');
      wrap.className = 'qr-canvas-wrap';
      var cv = document.createElement('canvas');
      cv.className = 'qr-canvas';
      window.WCQr.renderCanvas(cv, encoded.text, { size: 260, margin: 3 });
      wrap.appendChild(cv);
      box.appendChild(wrap);
    } else {
      var warn = document.createElement('p');
      warn.className = 'cam-verify-status is-warn';
      warn.textContent = '⚠️ ' + qrLabel('tooLarge');
      box.appendChild(warn);
    }

    var acts = document.createElement('div');
    acts.className = 'p-reset-row';
    if (encoded && encoded.text) {
      var cpBtn = document.createElement('button');
      cpBtn.type = 'button'; cpBtn.className = 'btn btn-line';
      cpBtn.textContent = '📋 ' + qrLabel('copyCode');
      cpBtn.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(encoded.text).then(
            function () { if (opts && opts.toast) opts.toast(qrLabel('copied'), 'ok'); },
            function () { if (opts && opts.toast) opts.toast(encoded.text.slice(0, 48) + '…'); }
          );
        } else if (opts && opts.toast) {
          opts.toast(encoded.text.slice(0, 48) + '…');
        }
      });
      acts.appendChild(cpBtn);
    }
    var closeB = document.createElement('button');
    closeB.type = 'button'; closeB.className = 'btn btn-solid';
    closeB.textContent = qrLabel('close');
    acts.appendChild(closeB);
    box.appendChild(acts);

    var pasteSec = document.createElement('div');
    pasteSec.className = 'qr-paste-sec';
    var pl = document.createElement('label');
    pl.className = 'p-empty';
    pl.textContent = qrLabel('pasteLabel');
    var pRow = document.createElement('div');
    pRow.className = 'qr-paste-row';
    var pIn = document.createElement('input');
    pIn.type = 'text';
    pIn.className = 'qr-paste-input';
    pIn.placeholder = 'WC1:...';
    var pBtn = document.createElement('button');
    pBtn.type = 'button';
    pBtn.className = 'btn btn-line';
    pBtn.textContent = qrLabel('pasteApply');
    pBtn.addEventListener('click', function () {
      var dec = window.WCQr.decodeSharePayload(pIn.value);
      var ok = dec ? importBackup(dec) : false;
      if (opts && opts.toast) opts.toast(pt(ok ? 'importOk' : 'importErr'), ok ? 'ok' : '');
      if (ok) closeDlg();
    });
    pRow.appendChild(pIn); pRow.appendChild(pBtn);
    pasteSec.appendChild(pl); pasteSec.appendChild(pRow);
    box.appendChild(pasteSec);

    dlg.appendChild(box);
    function closeDlg() {
      try { if (dlg.open && typeof dlg.close === 'function') dlg.close(); } catch (e) {}
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      if (qrDialog === dlg) qrDialog = null;
    }
    closeB.addEventListener('click', closeDlg);
    dlg.addEventListener('click', function (ev) { if (ev.target === dlg) closeDlg(); });
    dlg.addEventListener('close', closeDlg);
    qrDialog = dlg;
    document.body.appendChild(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  var api = {
    APP_VERSION: APP_VERSION,
    NOTE_TAGS: NOTE_TAGS,
    DEFAULT_GRID_ORDER: DEFAULT_GRID_ORDER,
    EXTRA_SETTING_KEYS: EXTRA_SETTING_KEYS,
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
    renderIfDirty: function () { if (panelDirty) renderPanel(); },
    getTheme: getTheme,
    applyTheme: applyTheme,
    isFavPlace: isFavPlace,
    toggleFavPlace: toggleFavPlace,
    getPlaceNote: getPlaceNote,
    setPlaceNote: setPlaceNote,
    deletePlaceNote: deletePlaceNote,
    listPlaceNotes: listPlaceNotes,
    formatNoteBadge: formatNoteBadge,
    openNoteEditor: openNoteEditor,
    buildFeedbackUrl: buildFeedbackUrl,
    addHistory: addHistory,
    isFavPhrase: isFavPhrase,
    toggleFavPhrase: toggleFavPhrase,
    parseBackupPayload: parseBackupPayload,
    buildBackupPayload: buildBackupPayload,
    exportBackup: exportBackup,
    importBackup: importBackup,
    openQrShareDialog: openQrShareDialog,
    saveBtnLabel: function (on) { return on ? ('★ ' + pt('savedBtn')) : ('☆ ' + pt('saveBtn')); }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCFavorites = api;
})();

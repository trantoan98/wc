/* Accessibility mode: selectable font sizes (sm/md/lg/xl), high contrast, & screen reader helpers */
(function () {
  'use strict';

  var STORAGE_KEY = 'wc-a11y';
  var SIZES = [
    { id: 'sm', short: 'A−', pct: '90%' },
    { id: 'md', short: 'A', pct: '100%' },
    { id: 'lg', short: 'A+', pct: '115%' },
    { id: 'xl', short: 'A++', pct: '130%' }
  ];
  var VALID_SIZES = { sm: true, md: true, lg: true, xl: true };

  var LABELS = {
    vi: { title: 'Trợ năng & Hiển thị', fontSize: 'Cỡ chữ', highContrast: 'Tương phản cao', reset: 'Mặc định', skip: 'Bỏ qua đến nội dung chính', on: 'Đang bật', off: 'Đang tắt' },
    ja: { title: 'アクセシビリティ', fontSize: '文字サイズ', highContrast: 'ハイコントラスト', reset: '標準に戻す', skip: 'メインコンテンツへ移動', on: 'オン', off: 'オフ' },
    en: { title: 'Accessibility', fontSize: 'Text size', highContrast: 'High contrast', reset: 'Default', skip: 'Skip to main content', on: 'On', off: 'Off' },
    zh: { title: '无障碍与显示', fontSize: '字体大小', highContrast: '高对比度', reset: '默认', skip: '跳至主要内容', on: '已开启', off: '已关闭' },
    ko: { title: '접근성', fontSize: '글자 크기', highContrast: '고대비', reset: '기본값', skip: '본문으로 건너뛰기', on: '켜짐', off: '꺼짐' },
    fil: { title: 'Accessibility', fontSize: 'Laki ng teksto', highContrast: 'Mataas na contrast', reset: 'Default', skip: 'Lumaktaw sa pangunahing nilalaman', on: 'Naka-on', off: 'Naka-off' },
    ne: { title: 'पहुँचयोग्यता', fontSize: 'अक्षर आकार', highContrast: 'उच्च कन्ट्रास्ट', reset: 'सामान्य', skip: 'मुख्य सामग्रीमा जानुहोस्', on: 'सक्रिय', off: 'निष्क्रिय' },
    id: { title: 'Aksesibilitas', fontSize: 'Ukuran teks', highContrast: 'Kontras tinggi', reset: 'Bawaan', skip: 'Lewati ke konten utama', on: 'Aktif', off: 'Nonaktif' },
    my: { title: 'အသုံးပြုရလွယ်ကူမှု', fontSize: 'စာလုံးအရွယ်အစား', highContrast: 'ကွန်ထရက်စ်မြင့်', reset: 'မူလအတိုင်း', skip: 'အဓိကအကြောင်းအရာသို့သွားပါ', on: 'ဖွင့်ထား', off: 'ပိတ်ထား' },
    'pt-BR': { title: 'Acessibilidade', fontSize: 'Tamanho da fonte', highContrast: 'Alto contraste', reset: 'Padrão', skip: 'Pular para o conteúdo principal', on: 'Ativado', off: 'Desativado' }
  };

  function getLang(lang) {
    if (lang && LABELS[lang]) return lang;
    try {
      var docLang = document.documentElement && document.documentElement.getAttribute('lang');
      if (docLang && LABELS[docLang]) return docLang;
    } catch (e) {}
    return 'vi';
  }

  function label(key, lang) {
    var l = getLang(lang);
    return (LABELS[l] && LABELS[l][key]) || LABELS.vi[key] || key;
  }

  function normalizeSize(raw) {
    if (raw && VALID_SIZES[raw.fontSize]) return raw.fontSize;
    if (raw && raw.largeText) return 'lg';
    return 'md';
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { fontSize: 'md', largeText: false, highContrast: false };
      var parsed = JSON.parse(raw);
      var sz = normalizeSize(parsed);
      return {
        fontSize: sz,
        largeText: sz === 'lg' || sz === 'xl',
        highContrast: !!(parsed && parsed.highContrast)
      };
    } catch (e) {
      return { fontSize: 'md', largeText: false, highContrast: false };
    }
  }

  function save(prefs) {
    var sz = normalizeSize(prefs);
    var clean = {
      fontSize: sz,
      largeText: sz === 'lg' || sz === 'xl',
      highContrast: !!(prefs && prefs.highContrast)
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch (e) {}
    return clean;
  }

  function apply(prefs) {
    var clean = prefs ? save(prefs) : load();
    var root = document.documentElement;
    if (!root) return clean;
    if (clean.fontSize && clean.fontSize !== 'md') root.setAttribute('data-a11y-size', clean.fontSize);
    else root.removeAttribute('data-a11y-size');
    if (clean.fontSize === 'lg' || clean.fontSize === 'xl') root.setAttribute('data-a11y-text', 'lg');
    else root.removeAttribute('data-a11y-text');
    if (clean.highContrast) root.setAttribute('data-a11y-contrast', 'high');
    else root.removeAttribute('data-a11y-contrast');
    var skip = document.querySelector('.skip-link');
    if (skip) skip.textContent = label('skip');
    return clean;
  }

  function setFontSize(sz) {
    var next = load();
    next.fontSize = VALID_SIZES[sz] ? sz : 'md';
    next.largeText = next.fontSize === 'lg' || next.fontSize === 'xl';
    return apply(next);
  }

  function setPref(key, value) {
    var next = load();
    if (key === 'largeText') {
      next.fontSize = value ? 'lg' : 'md';
      next.largeText = !!value;
    } else if (key === 'fontSize') {
      next.fontSize = VALID_SIZES[value] ? value : 'md';
      next.largeText = next.fontSize === 'lg' || next.fontSize === 'xl';
    } else {
      next[key] = !!value;
    }
    return apply(next);
  }

  function reset() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    var root = document.documentElement;
    if (root) {
      root.removeAttribute('data-a11y-size');
      root.removeAttribute('data-a11y-text');
      root.removeAttribute('data-a11y-contrast');
    }
    return { fontSize: 'md', largeText: false, highContrast: false };
  }

  function renderSection(container, opts) {
    if (!container) return null;
    var lang = opts && opts.lang;
    var sec = document.createElement('div');
    sec.className = 'personal-sec a11y-sec';

    var h = document.createElement('h3');
    h.textContent = '♿ ' + label('title', lang);
    sec.appendChild(h);

    var szLabel = document.createElement('p');
    szLabel.className = 'p-empty a11y-sub-label';
    szLabel.textContent = label('fontSize', lang);
    sec.appendChild(szLabel);

    var prefs = load();
    var sizeGroup = document.createElement('div');
    sizeGroup.className = 'a11y-size-group';
    sizeGroup.setAttribute('role', 'group');
    sizeGroup.setAttribute('aria-label', label('fontSize', lang));

    var sizeButtons = [];
    function syncSizeButtons(activeId) {
      sizeButtons.forEach(function (entry) {
        var on = entry.id === activeId;
        entry.btn.classList.toggle('is-on', on);
        entry.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    SIZES.forEach(function (sz) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-line a11y-size-btn' + (prefs.fontSize === sz.id ? ' is-on' : '');
      b.setAttribute('data-a11y-size', sz.id);
      b.setAttribute('aria-pressed', prefs.fontSize === sz.id ? 'true' : 'false');
      b.textContent = sz.short + ' ' + sz.pct;
      b.addEventListener('click', function () {
        setFontSize(sz.id);
        syncSizeButtons(sz.id);
        if (opts && opts.toast) opts.toast(label('fontSize', lang) + ': ' + sz.pct, 'ok');
      });
      sizeButtons.push({ id: sz.id, btn: b });
      sizeGroup.appendChild(b);
    });
    sec.appendChild(sizeGroup);

    var row = document.createElement('div');
    row.className = 'p-reset-row a11y-row';

    var hcBtn = document.createElement('button');
    hcBtn.type = 'button';
    hcBtn.className = 'btn btn-line a11y-toggle' + (prefs.highContrast ? ' is-on' : '');
    hcBtn.setAttribute('aria-pressed', prefs.highContrast ? 'true' : 'false');
    hcBtn.setAttribute('data-a11y-key', 'highContrast');
    hcBtn.textContent = '◐ ' + label('highContrast', lang);
    hcBtn.addEventListener('click', function () {
      var nextVal = !load().highContrast;
      setPref('highContrast', nextVal);
      hcBtn.classList.toggle('is-on', nextVal);
      hcBtn.setAttribute('aria-pressed', nextVal ? 'true' : 'false');
      if (opts && opts.toast) opts.toast(label('highContrast', lang) + ': ' + label(nextVal ? 'on' : 'off', lang), 'ok');
    });

    var rstBtn = document.createElement('button');
    rstBtn.type = 'button';
    rstBtn.className = 'btn btn-line a11y-reset';
    rstBtn.textContent = label('reset', lang);
    rstBtn.addEventListener('click', function () {
      reset();
      syncSizeButtons('md');
      hcBtn.classList.remove('is-on');
      hcBtn.setAttribute('aria-pressed', 'false');
      if (opts && opts.toast) opts.toast(label('reset', lang), 'ok');
    });

    row.appendChild(hcBtn);
    row.appendChild(rstBtn);
    sec.appendChild(row);
    container.appendChild(sec);
    return sec;
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    SIZES: SIZES,
    label: label,
    load: load,
    save: save,
    apply: apply,
    setFontSize: setFontSize,
    setPref: setPref,
    reset: reset,
    renderSection: renderSection
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCA11y = api;
})();

/* Accessibility mode: continuous font-size slider (85%–140%), high contrast, & screen reader helpers */
(function () {
  'use strict';

  var STORAGE_KEY = 'wc-a11y';
  var MIN_PCT = 85;
  var MAX_PCT = 140;
  var STEP_PCT = 5;
  var DEFAULT_PCT = 100;
  var LEGACY_SIZE_PCT = { sm: 90, md: 100, lg: 115, xl: 130 };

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
    if (lang) {
      var lb = String(lang).split('-')[0];
      if (LABELS[lb]) return lb;
    }
    try {
      var docLang = document.documentElement && document.documentElement.getAttribute('lang');
      if (docLang && LABELS[docLang]) return docLang;
      if (docLang) {
        var db = String(docLang).split('-')[0];
        if (LABELS[db]) return db;
      }
    } catch (e) {}
    return 'vi';
  }

  function label(key, lang) {
    var l = getLang(lang);
    return (LABELS[l] && LABELS[l][key]) || LABELS.vi[key] || key;
  }

  function clampPct(val) {
    var n = Math.round(Number(val) / STEP_PCT) * STEP_PCT;
    if (!isFinite(n)) return DEFAULT_PCT;
    return Math.max(MIN_PCT, Math.min(MAX_PCT, n));
  }

  function pctToBucket(pct) {
    if (pct <= 92) return 'sm';
    if (pct >= 125) return 'xl';
    if (pct >= 110) return 'lg';
    return 'md';
  }

  function normalizePct(raw) {
    if (!raw || typeof raw !== 'object') return DEFAULT_PCT;
    if (raw.fontPercent != null && isFinite(Number(raw.fontPercent))) return clampPct(raw.fontPercent);
    if (raw.fontSize && LEGACY_SIZE_PCT[raw.fontSize]) return LEGACY_SIZE_PCT[raw.fontSize];
    if (raw.largeText) return 115;
    return DEFAULT_PCT;
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { fontPercent: DEFAULT_PCT, fontSize: 'md', largeText: false, highContrast: false };
      var parsed = JSON.parse(raw);
      var pct = normalizePct(parsed);
      var bucket = pctToBucket(pct);
      return {
        fontPercent: pct,
        fontSize: bucket,
        largeText: pct >= 115,
        highContrast: !!(parsed && parsed.highContrast)
      };
    } catch (e) {
      return { fontPercent: DEFAULT_PCT, fontSize: 'md', largeText: false, highContrast: false };
    }
  }

  function save(prefs) {
    var pct = normalizePct(prefs);
    var bucket = pctToBucket(pct);
    var clean = {
      fontPercent: pct,
      fontSize: bucket,
      largeText: pct >= 115,
      highContrast: !!(prefs && prefs.highContrast)
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch (e) {}
    return clean;
  }

  function apply(prefs) {
    var clean = prefs ? save(prefs) : load();
    var root = document.documentElement;
    if (!root) return clean;
    if (clean.fontPercent !== DEFAULT_PCT) root.style.fontSize = clean.fontPercent + '%';
    else root.style.fontSize = '';
    if (clean.fontSize !== 'md') root.setAttribute('data-a11y-size', clean.fontSize);
    else root.removeAttribute('data-a11y-size');
    if (clean.fontPercent >= 115) root.setAttribute('data-a11y-text', 'lg');
    else root.removeAttribute('data-a11y-text');
    if (clean.highContrast) root.setAttribute('data-a11y-contrast', 'high');
    else root.removeAttribute('data-a11y-contrast');
    var skip = document.querySelector('.skip-link');
    if (skip) skip.textContent = label('skip');
    return clean;
  }

  function setFontPercent(pct) {
    var next = load();
    next.fontPercent = clampPct(pct);
    next.fontSize = pctToBucket(next.fontPercent);
    next.largeText = next.fontPercent >= 115;
    return apply(next);
  }

  function setFontSize(sz) {
    return setFontPercent(LEGACY_SIZE_PCT[sz] || DEFAULT_PCT);
  }

  function setPref(key, value) {
    var next = load();
    if (key === 'fontPercent') {
      next.fontPercent = clampPct(value);
    } else if (key === 'largeText') {
      next.fontPercent = value ? 115 : DEFAULT_PCT;
    } else if (key === 'fontSize') {
      next.fontPercent = LEGACY_SIZE_PCT[value] || DEFAULT_PCT;
    } else {
      next[key] = !!value;
    }
    return apply(next);
  }

  function reset() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    var root = document.documentElement;
    if (root) {
      root.style.fontSize = '';
      root.removeAttribute('data-a11y-size');
      root.removeAttribute('data-a11y-text');
      root.removeAttribute('data-a11y-contrast');
    }
    return { fontPercent: DEFAULT_PCT, fontSize: 'md', largeText: false, highContrast: false };
  }

  function renderSection(container, opts) {
    if (!container) return null;
    var lang = opts && opts.lang;
    var sec = document.createElement('div');
    sec.className = 'personal-sec a11y-sec';

    var h = document.createElement('h3');
    h.textContent = '♿ ' + label('title', lang);
    sec.appendChild(h);

    var prefs = load();

    var sliderHead = document.createElement('div');
    sliderHead.className = 'a11y-slider-head';
    var szLabel = document.createElement('label');
    szLabel.className = 'a11y-sub-label';
    szLabel.textContent = label('fontSize', lang);
    szLabel.setAttribute('for', 'a11y-font-slider');
    var pctVal = document.createElement('strong');
    pctVal.className = 'a11y-pct-val';
    pctVal.textContent = prefs.fontPercent + '%';
    sliderHead.appendChild(szLabel);
    sliderHead.appendChild(pctVal);
    sec.appendChild(sliderHead);

    var slider = document.createElement('input');
    slider.type = 'range';
    slider.id = 'a11y-font-slider';
    slider.className = 'a11y-size-slider';
    slider.min = String(MIN_PCT);
    slider.max = String(MAX_PCT);
    slider.step = String(STEP_PCT);
    slider.value = String(prefs.fontPercent);
    slider.setAttribute('aria-label', label('fontSize', lang));
    slider.setAttribute('aria-valuetext', prefs.fontPercent + '%');

    slider.addEventListener('input', function () {
      var next = setFontPercent(slider.value);
      pctVal.textContent = next.fontPercent + '%';
      slider.setAttribute('aria-valuetext', next.fontPercent + '%');
    });
    slider.addEventListener('change', function () {
      var next = setFontPercent(slider.value);
      pctVal.textContent = next.fontPercent + '%';
      if (opts && opts.toast) opts.toast(label('fontSize', lang) + ': ' + next.fontPercent + '%', 'ok');
    });
    sec.appendChild(slider);

    var ticks = document.createElement('div');
    ticks.className = 'a11y-slider-ticks';
    ticks.setAttribute('aria-hidden', 'true');
    [MIN_PCT + '%', DEFAULT_PCT + '%', MAX_PCT + '%'].forEach(function (txt) {
      var sp = document.createElement('span');
      sp.textContent = txt;
      ticks.appendChild(sp);
    });
    sec.appendChild(ticks);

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
      slider.value = String(DEFAULT_PCT);
      pctVal.textContent = DEFAULT_PCT + '%';
      slider.setAttribute('aria-valuetext', DEFAULT_PCT + '%');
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
    MIN_PCT: MIN_PCT,
    MAX_PCT: MAX_PCT,
    STEP_PCT: STEP_PCT,
    DEFAULT_PCT: DEFAULT_PCT,
    label: label,
    load: load,
    save: save,
    apply: apply,
    setFontPercent: setFontPercent,
    setFontSize: setFontSize,
    setPref: setPref,
    reset: reset,
    renderSection: renderSection
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCA11y = api;
})();

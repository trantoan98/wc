/* Accessibility mode: large text, high contrast, reduced motion respect & screen reader helpers */
(function () {
  'use strict';

  var STORAGE_KEY = 'wc-a11y';
  var LABELS = {
    vi: { title: 'Trợ năng & Hiển thị', largeText: 'Chữ lớn (A+)', highContrast: 'Tương phản cao', reset: 'Mặc định', skip: 'Bỏ qua đến nội dung chính', on: 'Đang bật', off: 'Đang tắt' },
    ja: { title: 'アクセシビリティ', largeText: '大きな文字 (A+)', highContrast: 'ハイコントラスト', reset: '標準に戻す', skip: 'メインコンテンツへ移動', on: 'オン', off: 'オフ' },
    en: { title: 'Accessibility', largeText: 'Large text (A+)', highContrast: 'High contrast', reset: 'Default', skip: 'Skip to main content', on: 'On', off: 'Off' },
    zh: { title: '无障碍与显示', largeText: '大号文字 (A+)', highContrast: '高对比度', reset: '默认', skip: '跳至主要内容', on: '已开启', off: '已关闭' },
    ko: { title: '접근성', largeText: '큰 글씨 (A+)', highContrast: '고대비', reset: '기본값', skip: '본문으로 건너뛰기', on: '켜짐', off: '꺼짐' },
    fil: { title: 'Accessibility', largeText: 'Malaking teksto (A+)', highContrast: 'Mataas na contrast', reset: 'Default', skip: 'Lumaktaw sa pangunahing nilalaman', on: 'Naka-on', off: 'Naka-off' },
    ne: { title: 'पहुँचयोग्यता', largeText: 'ठूलो अक्षर (A+)', highContrast: 'उच्च कन्ट्रास्ट', reset: 'सामान्य', skip: 'मुख्य सामग्रीमा जानुहोस्', on: 'सक्रिय', off: 'निष्क्रिय' },
    id: { title: 'Aksesibilitas', largeText: 'Teks besar (A+)', highContrast: 'Kontras tinggi', reset: 'Bawaan', skip: 'Lewati ke konten utama', on: 'Aktif', off: 'Nonaktif' },
    my: { title: 'အသုံးပြုရလွယ်ကူမှု', largeText: 'စာလုံးကြီး (A+)', highContrast: 'ကွန်ထရက်စ်မြင့်', reset: 'မူလအတိုင်း', skip: 'အဓိကအကြောင်းအရာသို့သွားပါ', on: 'ဖွင့်ထား', off: 'ပိတ်ထား' },
    'pt-BR': { title: 'Acessibilidade', largeText: 'Texto grande (A+)', highContrast: 'Alto contraste', reset: 'Padrão', skip: 'Pular para o conteúdo principal', on: 'Ativado', off: 'Desativado' }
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

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { largeText: false, highContrast: false };
      var parsed = JSON.parse(raw);
      return {
        largeText: !!(parsed && parsed.largeText),
        highContrast: !!(parsed && parsed.highContrast)
      };
    } catch (e) {
      return { largeText: false, highContrast: false };
    }
  }

  function save(prefs) {
    var clean = {
      largeText: !!(prefs && prefs.largeText),
      highContrast: !!(prefs && prefs.highContrast)
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch (e) {}
    return clean;
  }

  function apply(prefs) {
    var clean = prefs || load();
    var root = document.documentElement;
    if (!root) return clean;
    if (clean.largeText) root.setAttribute('data-a11y-text', 'lg');
    else root.removeAttribute('data-a11y-text');
    if (clean.highContrast) root.setAttribute('data-a11y-contrast', 'high');
    else root.removeAttribute('data-a11y-contrast');
    var skip = document.querySelector('.skip-link');
    if (skip) skip.textContent = label('skip');
    return clean;
  }

  function setPref(key, value) {
    var next = load();
    next[key] = !!value;
    save(next);
    return apply(next);
  }

  function reset() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    return apply({ largeText: false, highContrast: false });
  }

  function renderSection(container, opts) {
    if (!container) return null;
    var sec = document.createElement('div');
    sec.className = 'personal-sec a11y-sec';
    var h = document.createElement('h3');
    h.textContent = '♿ ' + label('title', opts && opts.lang);
    sec.appendChild(h);

    var row = document.createElement('div');
    row.className = 'p-reset-row a11y-row';

    var prefs = load();

    function makeToggle(prefKey, icon, textKey) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-line a11y-toggle' + (prefs[prefKey] ? ' is-on' : '');
      btn.setAttribute('aria-pressed', prefs[prefKey] ? 'true' : 'false');
      btn.setAttribute('data-a11y-key', prefKey);
      btn.textContent = icon + ' ' + label(textKey, opts && opts.lang);
      btn.addEventListener('click', function () {
        var cur = load();
        var nextVal = !cur[prefKey];
        setPref(prefKey, nextVal);
        btn.classList.toggle('is-on', nextVal);
        btn.setAttribute('aria-pressed', nextVal ? 'true' : 'false');
        if (opts && opts.toast) {
          opts.toast(label(textKey, opts.lang) + ': ' + label(nextVal ? 'on' : 'off', opts.lang), 'ok');
        }
      });
      return btn;
    }

    var lgBtn = makeToggle('largeText', '🔎', 'largeText');
    var hcBtn = makeToggle('highContrast', '◐', 'highContrast');
    var rstBtn = document.createElement('button');
    rstBtn.type = 'button';
    rstBtn.className = 'btn btn-line a11y-reset';
    rstBtn.textContent = label('reset', opts && opts.lang);
    rstBtn.addEventListener('click', function () {
      reset();
      lgBtn.classList.remove('is-on');
      lgBtn.setAttribute('aria-pressed', 'false');
      hcBtn.classList.remove('is-on');
      hcBtn.setAttribute('aria-pressed', 'false');
      if (opts && opts.toast) opts.toast(label('reset', opts.lang), 'ok');
    });

    row.appendChild(lgBtn);
    row.appendChild(hcBtn);
    row.appendChild(rstBtn);
    sec.appendChild(row);
    container.appendChild(sec);
    return sec;
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    label: label,
    load: load,
    save: save,
    apply: apply,
    setPref: setPref,
    reset: reset,
    renderSection: renderSection
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCA11y = api;
})();

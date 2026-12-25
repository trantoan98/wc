/* Auto-clear #addr-input after a configurable number of seconds (shown in Personal & Settings) */
(function () {
  'use strict';

  var STORAGE_KEY = 'wc-addr-autoclear';
  var MIN_SEC = 3;
  var MAX_SEC = 60;
  var DEFAULT_SEC = 15;

  var LABELS = {
    vi: {
      title: 'Tự xóa địa chỉ đã nhập',
      enable: 'Bật tự xóa ô nhập địa chỉ',
      seconds: 'Tự xóa sau',
      hint: 'Sau khi ngừng nhập hoặc tìm kiếm xong, ô địa chỉ sẽ tự xóa sau số giây đã chọn.',
      on: 'Đang bật',
      off: 'Đang tắt'
    },
    ja: {
      title: '入力住所の自動クリア',
      enable: '住所入力欄を自動で消去',
      seconds: '消去までの時間',
      hint: '入力や検索のあと、指定した秒数が経過すると住所欄を自動でクリアします。',
      on: 'オン',
      off: 'オフ'
    },
    en: {
      title: 'Auto-clear address input',
      enable: 'Automatically clear address box',
      seconds: 'Clear after',
      hint: 'After typing or searching, the address box clears automatically after the selected seconds.',
      on: 'On',
      off: 'Off'
    }
  };

  var timer = null;
  var inputEl = null;
  var formEl = null;

  function getLang(lang) {
    if (lang && LABELS[lang]) return lang;
    try {
      var dl = document.documentElement && document.documentElement.getAttribute('lang');
      if (dl && LABELS[dl]) return dl;
    } catch (e) {}
    return 'vi';
  }

  function lbl(key, lang) {
    var l = getLang(lang);
    return (LABELS[l] && LABELS[l][key]) || LABELS.vi[key] || key;
  }

  function clampSec(val) {
    var n = Math.round(Number(val));
    if (!isFinite(n)) return DEFAULT_SEC;
    return Math.max(MIN_SEC, Math.min(MAX_SEC, n));
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { enabled: true, seconds: DEFAULT_SEC };
      var p = JSON.parse(raw);
      return {
        enabled: p && typeof p.enabled === 'boolean' ? p.enabled : true,
        seconds: clampSec(p && p.seconds)
      };
    } catch (e) {
      return { enabled: true, seconds: DEFAULT_SEC };
    }
  }

  function save(cfg) {
    var clean = {
      enabled: !!(cfg && cfg.enabled),
      seconds: clampSec(cfg && cfg.seconds)
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch (e) {}
    return clean;
  }

  function stopTimer() {
    if (timer) { clearTimeout(timer); timer = null; }
  }

  function scheduleClear() {
    stopTimer();
    if (!inputEl && typeof document !== 'undefined') inputEl = document.getElementById('addr-input');
    if (!inputEl) return;
    var cfg = load();
    if (!cfg.enabled) return;
    if (!String(inputEl.value || '').trim()) return;
    timer = setTimeout(function () {
      timer = null;
      if (!inputEl || !String(inputEl.value || '').trim()) return;
      inputEl.value = '';
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    }, cfg.seconds * 1000);
  }

  function bindInput() {
    inputEl = document.getElementById('addr-input');
    formEl = document.getElementById('addr-form');
    if (!inputEl || inputEl.getAttribute('data-ac-bound') === '1') return;
    inputEl.setAttribute('data-ac-bound', '1');
    inputEl.addEventListener('input', scheduleClear);
    if (formEl) formEl.addEventListener('submit', scheduleClear);
    if (String(inputEl.value || '').trim()) scheduleClear();
  }

  function renderSettingsSection(container, opts) {
    if (!container) return null;
    var lang = opts && opts.lang;
    var cfg = load();

    var sec = document.createElement('div');
    sec.className = 'personal-sec addr-ac-sec';

    var h = document.createElement('h3');
    h.textContent = '🧹 ' + lbl('title', lang);
    sec.appendChild(h);

    var hint = document.createElement('p');
    hint.className = 'p-empty';
    hint.textContent = lbl('hint', lang);
    sec.appendChild(hint);

    var toggleRow = document.createElement('div');
    toggleRow.className = 'addr-ac-toggle-row';
    var toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn-line a11y-toggle' + (cfg.enabled ? ' is-on' : '');
    toggleBtn.setAttribute('data-ac-toggle', '1');
    toggleBtn.setAttribute('aria-pressed', cfg.enabled ? 'true' : 'false');
    function syncToggleText(on) {
      toggleBtn.textContent = (on ? '✓ ' : '') + lbl('enable', lang) + ' (' + lbl(on ? 'on' : 'off', lang) + ')';
    }
    syncToggleText(cfg.enabled);
    toggleRow.appendChild(toggleBtn);
    sec.appendChild(toggleRow);

    var sliderWrap = document.createElement('div');
    sliderWrap.className = 'addr-ac-slider-wrap';
    sliderWrap.hidden = !cfg.enabled;

    var head = document.createElement('div');
    head.className = 'a11y-slider-head';
    var sLbl = document.createElement('label');
    sLbl.className = 'a11y-sub-label';
    sLbl.setAttribute('for', 'addr-autoclear-slider');
    sLbl.textContent = lbl('seconds', lang);
    var sVal = document.createElement('strong');
    sVal.className = 'a11y-pct-val';
    sVal.id = 'addr-autoclear-val';
    sVal.textContent = cfg.seconds + 's';
    head.appendChild(sLbl);
    head.appendChild(sVal);
    sliderWrap.appendChild(head);

    var slider = document.createElement('input');
    slider.type = 'range';
    slider.id = 'addr-autoclear-slider';
    slider.className = 'a11y-size-slider';
    slider.min = String(MIN_SEC);
    slider.max = String(MAX_SEC);
    slider.step = '1';
    slider.value = String(cfg.seconds);
    slider.setAttribute('aria-label', lbl('seconds', lang));
    slider.setAttribute('aria-valuetext', cfg.seconds + 's');
    sliderWrap.appendChild(slider);

    var ticks = document.createElement('div');
    ticks.className = 'a11y-slider-ticks';
    ticks.setAttribute('aria-hidden', 'true');
    [MIN_SEC + 's', DEFAULT_SEC + 's', MAX_SEC + 's'].forEach(function (t) {
      var sp = document.createElement('span');
      sp.textContent = t;
      ticks.appendChild(sp);
    });
    sliderWrap.appendChild(ticks);
    sec.appendChild(sliderWrap);

    toggleBtn.addEventListener('click', function () {
      var cur = load();
      var next = save({ enabled: !cur.enabled, seconds: cur.seconds });
      toggleBtn.classList.toggle('is-on', next.enabled);
      toggleBtn.setAttribute('aria-pressed', next.enabled ? 'true' : 'false');
      syncToggleText(next.enabled);
      sliderWrap.hidden = !next.enabled;
      if (next.enabled) scheduleClear();
      else stopTimer();
      if (opts && opts.toast) opts.toast(lbl('title', lang) + ': ' + lbl(next.enabled ? 'on' : 'off', lang), 'ok');
    });

    slider.addEventListener('input', function () {
      var cur = load();
      var next = save({ enabled: cur.enabled, seconds: slider.value });
      sVal.textContent = next.seconds + 's';
      slider.setAttribute('aria-valuetext', next.seconds + 's');
      scheduleClear();
    });

    slider.addEventListener('change', function () {
      var next = load();
      if (opts && opts.toast) opts.toast(lbl('seconds', lang) + ': ' + next.seconds + 's', 'ok');
    });

    container.appendChild(sec);
    return sec;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindInput);
    else bindInput();
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    MIN_SEC: MIN_SEC,
    MAX_SEC: MAX_SEC,
    DEFAULT_SEC: DEFAULT_SEC,
    load: load,
    save: save,
    scheduleClear: scheduleClear,
    stopTimer: stopTimer,
    init: bindInput,
    renderSettingsSection: renderSettingsSection
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCAddrAutoClear = api;
})();

/* Japanese voice address search: continuous SpeechRecognition (ja-JP) fills #addr-input, auto-searches, and keeps mic ON until user stops it */
(function () {
  'use strict';

  function getRecognitionCtor() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  var AUTOSTOP_KEY = 'wc-voice-autostop';
  var AUTOSTOP_MIN_SEC = 3;
  var AUTOSTOP_MAX_SEC = 60;
  var AUTOSTOP_DEFAULT_SEC = 10;

  var LABELS = {
    vi: {
      btn: 'Đọc địa chỉ tiếng Nhật',
      listening: 'Đang nghe tiếng Nhật… bấm lại nút micro để tắt',
      found: 'Đã nghe: “{q}” — đang tìm… (mic vẫn bật)',
      stopped: 'Đã tắt micro',
      silenceOff: 'Đã tự tắt micro sau {s}s không nghe thấy âm thanh.',
      unsupported: 'Trình duyệt này chưa hỗ trợ nhận diện giọng nói',
      denied: 'Vui lòng cho phép quyền micro để đọc địa chỉ',
      noMic: 'Không tìm thấy micro trên thiết bị',
      network: 'Cần kết nối mạng để nhận diện giọng nói',
      empty: 'Chưa nghe rõ, hãy thử nói lại',
      asTitle: 'Tự tắt micro khi im lặng',
      asEnable: 'Bật tự tắt micro khi không có âm thanh',
      asSeconds: 'Tự tắt sau',
      asHint: 'Tự động tắt micro nếu không nghe thấy giọng nói trong khoảng thời gian đã chọn.',
      asOn: 'Đang bật',
      asOff: 'Đang tắt'
    },
    ja: {
      btn: '音声で住所を入力',
      listening: '日本語で話してください…もう一度押すと停止します',
      found: '「{q}」を検索しています…（マイク継続中）',
      stopped: 'マイクをオフにしました',
      silenceOff: '{s}秒間音声がなかったためマイクを自動でオフにしました。',
      unsupported: 'このブラウザは音声認識に対応していません',
      denied: 'マイクの権限を許可してください',
      noMic: 'マイクが見つかりません',
      network: '音声認識にはインターネット接続が必要です',
      empty: '聞き取れませんでした。もう一度お試しください',
      asTitle: '無音時にマイクを自動オフ',
      asEnable: '音声がない時にマイクを自動で停止',
      asSeconds: '自動オフまでの時間',
      asHint: '指定した秒数あいだ音声が検出されない場合、マイクを自動でオフにします。',
      asOn: 'オン',
      asOff: 'オフ'
    },
    en: {
      btn: 'Speak Japanese address',
      listening: 'Listening in Japanese… tap mic again to stop',
      found: 'Heard “{q}” — searching… (mic stays on)',
      stopped: 'Microphone turned off',
      silenceOff: 'Microphone turned off after {s}s of silence.',
      unsupported: 'Voice search is not supported in this browser',
      denied: 'Please allow microphone access',
      noMic: 'No microphone found on this device',
      network: 'Internet connection is required for voice recognition',
      empty: 'Could not hear clearly, please try again',
      asTitle: 'Auto-stop mic on silence',
      asEnable: 'Turn off mic automatically when silent',
      asSeconds: 'Stop after',
      asHint: 'Automatically turns off the microphone if no speech is heard for the selected seconds.',
      asOn: 'On',
      asOff: 'Off'
    }
  };

  var activeRec = null;
  var listening = false;
  var userWantsListening = false;
  var restartTimer = null;
  var silenceTimer = null;
  var toastTimer = null;
  var activeResetSilence = null;

  function clampAutoStopSec(val) {
    var n = Math.round(Number(val));
    if (!isFinite(n)) return AUTOSTOP_DEFAULT_SEC;
    return Math.max(AUTOSTOP_MIN_SEC, Math.min(AUTOSTOP_MAX_SEC, n));
  }

  function loadAutoStop() {
    try {
      var raw = localStorage.getItem(AUTOSTOP_KEY);
      if (!raw) return { enabled: true, seconds: AUTOSTOP_DEFAULT_SEC };
      var p = JSON.parse(raw);
      return {
        enabled: p && typeof p.enabled === 'boolean' ? p.enabled : true,
        seconds: clampAutoStopSec(p && p.seconds)
      };
    } catch (e) {
      return { enabled: true, seconds: AUTOSTOP_DEFAULT_SEC };
    }
  }

  function saveAutoStop(cfg) {
    var clean = {
      enabled: !!(cfg && cfg.enabled),
      seconds: clampAutoStopSec(cfg && cfg.seconds)
    };
    try { localStorage.setItem(AUTOSTOP_KEY, JSON.stringify(clean)); } catch (e) {}
    return clean;
  }

  function clearSilenceTimer() {
    if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
  }

  function syncAutoStop() {
    var cfg = loadAutoStop();
    if (!cfg.enabled || !userWantsListening) {
      clearSilenceTimer();
      return;
    }
    if (typeof activeResetSilence === 'function') activeResetSilence();
  }

  function getLang(overrideLang) {
    if (overrideLang && LABELS[overrideLang]) return overrideLang;
    try {
      var l = document.documentElement && document.documentElement.getAttribute('lang');
      if (l && LABELS[l]) return l;
    } catch (e) {}
    return 'vi';
  }

  function lbl(key, vars) {
    var l = getLang();
    var s = (LABELS[l] && LABELS[l][key]) || LABELS.en[key] || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(String(vars[k])); });
    }
    return s;
  }

  function showToast(msg, kind) {
    if (typeof window !== 'undefined' && typeof window.WCToast === 'function') {
      window.WCToast(msg, kind);
      return;
    }
    var toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.className = 'toast on' + (kind ? (' ' + kind) : '');
    if (typeof toast.showPopover === 'function' && !toast.matches(':popover-open')) {
      try { toast.showPopover(); } catch (e) {}
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove('on');
      if (typeof toast.hidePopover === 'function') {
        try { toast.hidePopover(); } catch (e) {}
      }
    }, 2800);
  }

  function setInlineStatus(msg) {
    var el = document.getElementById('addr-msg');
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.textContent = msg;
    el.hidden = false;
  }

  function triggerSearch(form, input, query) {
    var q = String(query || '').trim();
    if (!q) return false;
    input.value = q;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    showToast('🔍 ' + lbl('found', { q: q }), 'ok');
    setInlineStatus(lbl('found', { q: q }));
    var searchBtn = document.getElementById('addr-search-btn');
    if (typeof form.requestSubmit === 'function') {
      try {
        form.requestSubmit(searchBtn || undefined);
        return true;
      } catch (e) {}
    }
    if (searchBtn && typeof searchBtn.click === 'function') {
      searchBtn.click();
      return true;
    }
    return form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  function init() {
    var btn = document.getElementById('addr-voice-btn');
    var input = document.getElementById('addr-input');
    var form = document.getElementById('addr-form');
    if (!btn || !input || !form || btn.getAttribute('data-voice-bound') === '1') return;
    btn.setAttribute('data-voice-bound', '1');

    function syncLabel() {
      btn.title = lbl('btn');
      btn.setAttribute('aria-label', lbl('btn'));
    }
    syncLabel();

    if (typeof MutationObserver === 'function' && document.documentElement) {
      var mo = new MutationObserver(syncLabel);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    }

    var sessionState = null;

    function clearRestart() {
      if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    }

    function setMicUi(on) {
      listening = !!on;
      btn.classList.toggle('is-listening', listening);
      btn.setAttribute('aria-pressed', listening ? 'true' : 'false');
    }

    function stopMicByUser() {
      userWantsListening = false;
      clearRestart();
      clearSilenceTimer();
      if (activeRec) {
        try { activeRec.stop(); } catch (e) {}
      }
      setMicUi(false);
    }

    function resetSilenceTimer() {
      clearSilenceTimer();
      var cfg = loadAutoStop();
      if (!cfg.enabled || !userWantsListening) return;
      silenceTimer = setTimeout(function () {
        silenceTimer = null;
        if (!userWantsListening) return;
        userWantsListening = false;
        clearRestart();
        if (activeRec) {
          try { activeRec.stop(); } catch (e) {}
        }
        setMicUi(false);
        var msg = lbl('silenceOff', { s: cfg.seconds });
        showToast(msg);
        setInlineStatus(msg);
      }, cfg.seconds * 1000);
    }
    activeResetSilence = resetSilenceTimer;

    function startSession(isRestart) {
      clearRestart();
      var Recognition = getRecognitionCtor();
      if (!Recognition) {
        userWantsListening = false;
        clearSilenceTimer();
        setMicUi(false);
        showToast(lbl('unsupported'));
        setInlineStatus(lbl('unsupported'));
        return;
      }

      var rec = new Recognition();
      activeRec = rec;
      rec.lang = 'ja-JP';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      var state = {
        finalCount: 0,
        lastSubmitted: '',
        interimText: '',
        fatalError: false
      };
      sessionState = state;

      setMicUi(true);
      if (!isRestart) {
        resetSilenceTimer();
        showToast('🎤 ' + lbl('listening'));
        setInlineStatus('🎤 ' + lbl('listening'));
      }

      rec.onresult = function (ev) {
        if (sessionState !== state) return;
        var latestFinal = '';
        var interims = [];
        var fCount = 0;
        for (var i = 0; i < ev.results.length; i++) {
          var res = ev.results[i];
          var txt = (res && res[0] && res[0].transcript) ? String(res[0].transcript).trim() : '';
          if (!txt) continue;
          if (res.isFinal) {
            fCount++;
            latestFinal = txt;
          } else {
            interims.push(txt);
          }
        }
        state.interimText = interims.join(' ').trim();

        if (latestFinal || state.interimText) resetSilenceTimer();

        if (fCount > state.finalCount && latestFinal) {
          state.finalCount = fCount;
          state.lastSubmitted = latestFinal;
          triggerSearch(form, input, latestFinal);
          // Keep mic active!
          return;
        }

        if (state.interimText) {
          input.value = state.interimText;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          setInlineStatus('🎤 ' + state.interimText);
        }
      };

      rec.onerror = function (ev) {
        if (sessionState !== state) return;
        var err = ev && ev.error;
        if (err === 'aborted') return;
        if (err === 'no-speech') {
          // Benign pause while keeping mic open; silenceTimer still counts down.
          return;
        }
        var msgKey = 'empty';
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          msgKey = 'denied';
          state.fatalError = true;
          userWantsListening = false;
        } else if (err === 'audio-capture') {
          msgKey = 'noMic';
          state.fatalError = true;
          userWantsListening = false;
        } else if (err === 'network') {
          msgKey = 'network';
          state.fatalError = true;
          userWantsListening = false;
        }
        showToast(lbl(msgKey));
        setInlineStatus(lbl(msgKey));
        if (state.fatalError) {
          clearSilenceTimer();
          setMicUi(false);
        }
      };

      rec.onend = function () {
        if (activeRec === rec) activeRec = null;
        if (sessionState !== state) return;

        // If browser ended before flagging isFinal, search the captured interim phrase once
        var fallbackQ = state.interimText.trim();
        if (!state.fatalError && state.finalCount === 0 && fallbackQ && fallbackQ !== state.lastSubmitted) {
          state.lastSubmitted = fallbackQ;
          triggerSearch(form, input, fallbackQ);
        }

        // Keep mic ON automatically after search unless user explicitly stopped it, silence timer fired, or fatal error happened
        if (userWantsListening && !state.fatalError) {
          setMicUi(true);
          clearRestart();
          restartTimer = setTimeout(function () {
            if (userWantsListening) startSession(true);
          }, 250);
        } else {
          clearSilenceTimer();
          setMicUi(false);
        }
      };

      try {
        rec.start();
      } catch (e) {
        if (activeRec === rec) activeRec = null;
        userWantsListening = false;
        clearSilenceTimer();
        setMicUi(false);
        showToast(lbl('unsupported'));
        setInlineStatus(lbl('unsupported'));
      }
    }

    btn.addEventListener('click', function () {
      if (userWantsListening || listening) {
        stopMicByUser();
        showToast(lbl('stopped'));
        return;
      }
      userWantsListening = true;
      startSession(false);
    });
  }

  function renderSettingsSection(container, opts) {
    if (!container) return null;
    var lang = opts && opts.lang;
    function t(key) {
      var l = getLang(lang);
      return (LABELS[l] && LABELS[l][key]) || LABELS.vi[key] || key;
    }
    var cfg = loadAutoStop();

    var sec = document.createElement('div');
    sec.className = 'personal-sec voice-as-sec';

    var h = document.createElement('h3');
    h.textContent = '🎤 ' + t('asTitle');
    sec.appendChild(h);

    var hint = document.createElement('p');
    hint.className = 'p-empty';
    hint.textContent = t('asHint');
    sec.appendChild(hint);

    var toggleRow = document.createElement('div');
    toggleRow.className = 'addr-ac-toggle-row';
    var toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn-line a11y-toggle' + (cfg.enabled ? ' is-on' : '');
    toggleBtn.setAttribute('data-voice-as-toggle', '1');
    toggleBtn.setAttribute('aria-pressed', cfg.enabled ? 'true' : 'false');
    function syncToggleText(on) {
      toggleBtn.textContent = (on ? '✓ ' : '') + t('asEnable') + ' (' + t(on ? 'asOn' : 'asOff') + ')';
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
    sLbl.setAttribute('for', 'voice-autostop-slider');
    sLbl.textContent = t('asSeconds');
    var sVal = document.createElement('strong');
    sVal.className = 'a11y-pct-val';
    sVal.id = 'voice-autostop-val';
    sVal.textContent = cfg.seconds + 's';
    head.appendChild(sLbl);
    head.appendChild(sVal);
    sliderWrap.appendChild(head);

    var slider = document.createElement('input');
    slider.type = 'range';
    slider.id = 'voice-autostop-slider';
    slider.className = 'a11y-size-slider';
    slider.min = String(AUTOSTOP_MIN_SEC);
    slider.max = String(AUTOSTOP_MAX_SEC);
    slider.step = '1';
    slider.value = String(cfg.seconds);
    slider.setAttribute('aria-label', t('asSeconds'));
    slider.setAttribute('aria-valuetext', cfg.seconds + 's');
    sliderWrap.appendChild(slider);

    var ticks = document.createElement('div');
    ticks.className = 'a11y-slider-ticks';
    ticks.setAttribute('aria-hidden', 'true');
    [AUTOSTOP_MIN_SEC + 's', AUTOSTOP_DEFAULT_SEC + 's', AUTOSTOP_MAX_SEC + 's'].forEach(function (txt) {
      var sp = document.createElement('span');
      sp.textContent = txt;
      ticks.appendChild(sp);
    });
    sliderWrap.appendChild(ticks);
    sec.appendChild(sliderWrap);

    toggleBtn.addEventListener('click', function () {
      var cur = loadAutoStop();
      var next = saveAutoStop({ enabled: !cur.enabled, seconds: cur.seconds });
      toggleBtn.classList.toggle('is-on', next.enabled);
      toggleBtn.setAttribute('aria-pressed', next.enabled ? 'true' : 'false');
      syncToggleText(next.enabled);
      sliderWrap.hidden = !next.enabled;
      syncAutoStop();
      if (opts && opts.toast) opts.toast(t('asTitle') + ': ' + t(next.enabled ? 'asOn' : 'asOff'), 'ok');
    });

    slider.addEventListener('input', function () {
      var cur = loadAutoStop();
      var next = saveAutoStop({ enabled: cur.enabled, seconds: slider.value });
      sVal.textContent = next.seconds + 's';
      slider.setAttribute('aria-valuetext', next.seconds + 's');
      syncAutoStop();
    });

    slider.addEventListener('change', function () {
      var next = loadAutoStop();
      if (opts && opts.toast) opts.toast(t('asSeconds') + ': ' + next.seconds + 's', 'ok');
    });

    container.appendChild(sec);
    return sec;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  var api = {
    AUTOSTOP_KEY: AUTOSTOP_KEY,
    AUTOSTOP_MIN_SEC: AUTOSTOP_MIN_SEC,
    AUTOSTOP_MAX_SEC: AUTOSTOP_MAX_SEC,
    AUTOSTOP_DEFAULT_SEC: AUTOSTOP_DEFAULT_SEC,
    init: init,
    isSupported: function () { return !!getRecognitionCtor(); },
    triggerSearch: triggerSearch,
    loadAutoStop: loadAutoStop,
    saveAutoStop: saveAutoStop,
    syncAutoStop: syncAutoStop,
    renderSettingsSection: renderSettingsSection
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCVoiceSearch = api;
})();

/* Japanese voice address search: SpeechRecognition (ja-JP) fills #addr-input and auto-submits #addr-form */
(function () {
  'use strict';

  function getRecognitionCtor() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  var LABELS = {
    vi: {
      btn: 'Đọc địa chỉ tiếng Nhật',
      listening: 'Đang nghe tiếng Nhật… hãy nói tên ga hoặc địa chỉ',
      found: 'Đã nghe: “{q}” — đang tìm…',
      unsupported: 'Trình duyệt này chưa hỗ trợ nhận diện giọng nói',
      denied: 'Vui lòng cho phép quyền micro để đọc địa chỉ',
      noMic: 'Không tìm thấy micro trên thiết bị',
      network: 'Cần kết nối mạng để nhận diện giọng nói',
      empty: 'Chưa nghe rõ, hãy thử nói lại'
    },
    ja: {
      btn: '音声で住所を入力',
      listening: '日本語で話してください…（駅名・住所）',
      found: '「{q}」を検索しています…',
      unsupported: 'このブラウザは音声認識に対応していません',
      denied: 'マイクの権限を許可してください',
      noMic: 'マイクが見つかりません',
      network: '音声認識にはインターネット接続が必要です',
      empty: '聞き取れませんでした。もう一度お試しください'
    },
    en: {
      btn: 'Speak Japanese address',
      listening: 'Listening in Japanese… say a station or address',
      found: 'Heard “{q}” — searching…',
      unsupported: 'Voice search is not supported in this browser',
      denied: 'Please allow microphone access',
      noMic: 'No microphone found on this device',
      network: 'Internet connection is required for voice recognition',
      empty: 'Could not hear clearly, please try again'
    }
  };

  var activeRec = null;
  var listening = false;
  var toastTimer = null;

  function getLang() {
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

    function resetUi() {
      listening = false;
      btn.classList.remove('is-listening');
      btn.setAttribute('aria-pressed', 'false');
    }

    function stopActive() {
      if (activeRec) {
        try { activeRec.stop(); } catch (e) {}
      }
      resetUi();
    }

    btn.addEventListener('click', function () {
      if (listening) {
        // Ask engine to finalize current utterance; onend will submit captured text.
        stopActive();
        return;
      }
      var Recognition = getRecognitionCtor();
      if (!Recognition) {
        showToast(lbl('unsupported'));
        setInlineStatus(lbl('unsupported'));
        return;
      }

      var rec = new Recognition();
      activeRec = rec;
      listening = true;
      rec.lang = 'ja-JP';
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      var state = {
        finalText: '',
        interimText: '',
        errored: false,
        submitted: false
      };
      sessionState = state;

      btn.classList.add('is-listening');
      btn.setAttribute('aria-pressed', 'true');
      showToast('🎤 ' + lbl('listening'));
      setInlineStatus('🎤 ' + lbl('listening'));

      rec.onresult = function (ev) {
        if (sessionState !== state) return;
        var finals = [];
        var interims = [];
        for (var i = 0; i < ev.results.length; i++) {
          var res = ev.results[i];
          var txt = (res && res[0] && res[0].transcript) ? String(res[0].transcript).trim() : '';
          if (!txt) continue;
          if (res.isFinal) finals.push(txt);
          else interims.push(txt);
        }
        state.finalText = finals.join(' ').trim();
        state.interimText = interims.join(' ').trim();
        var display = (state.finalText + (state.interimText ? (' ' + state.interimText) : '')).trim();
        if (display) {
          input.value = display;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          setInlineStatus('🎤 ' + display);
        }
      };

      rec.onerror = function (ev) {
        if (sessionState !== state) return;
        var err = ev && ev.error;
        if (err === 'aborted') {
          resetUi();
          return;
        }
        state.errored = true;
        var msgKey = 'empty';
        if (err === 'not-allowed' || err === 'service-not-allowed') msgKey = 'denied';
        else if (err === 'audio-capture') msgKey = 'noMic';
        else if (err === 'network') msgKey = 'network';
        else if (err === 'no-speech') msgKey = 'empty';
        showToast(lbl(msgKey));
        setInlineStatus(lbl(msgKey));
        resetUi();
      };

      rec.onend = function () {
        if (activeRec === rec) activeRec = null;
        resetUi();
        if (sessionState !== state) return;
        // Accept finalText first; fall back to interimText (many mobile browsers stop before setting isFinal)
        var captured = (state.finalText || state.interimText || '').trim();
        if (captured && !state.submitted) {
          state.submitted = true;
          triggerSearch(form, input, captured);
        } else if (!state.errored && !captured) {
          showToast(lbl('empty'));
          setInlineStatus(lbl('empty'));
        }
      };

      try {
        rec.start();
      } catch (e) {
        if (activeRec === rec) activeRec = null;
        resetUi();
        showToast(lbl('unsupported'));
        setInlineStatus(lbl('unsupported'));
      }
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  var api = {
    init: init,
    isSupported: function () { return !!getRecognitionCtor(); },
    triggerSearch: triggerSearch
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCVoiceSearch = api;
})();

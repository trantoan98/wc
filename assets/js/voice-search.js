/* Japanese voice address search: continuous SpeechRecognition (ja-JP) fills #addr-input, auto-searches, and keeps mic ON until user stops it */
(function () {
  'use strict';

  function getRecognitionCtor() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  var LABELS = {
    vi: {
      btn: 'Đọc địa chỉ tiếng Nhật',
      listening: 'Đang nghe tiếng Nhật… bấm lại nút micro để tắt',
      found: 'Đã nghe: “{q}” — đang tìm… (mic vẫn bật)',
      stopped: 'Đã tắt micro',
      unsupported: 'Trình duyệt này chưa hỗ trợ nhận diện giọng nói',
      denied: 'Vui lòng cho phép quyền micro để đọc địa chỉ',
      noMic: 'Không tìm thấy micro trên thiết bị',
      network: 'Cần kết nối mạng để nhận diện giọng nói',
      empty: 'Chưa nghe rõ, hãy thử nói lại'
    },
    ja: {
      btn: '音声で住所を入力',
      listening: '日本語で話してください…もう一度押すと停止します',
      found: '「{q}」を検索しています…（マイク継続中）',
      stopped: 'マイクをオフにしました',
      unsupported: 'このブラウザは音声認識に対応していません',
      denied: 'マイクの権限を許可してください',
      noMic: 'マイクが見つかりません',
      network: '音声認識にはインターネット接続が必要です',
      empty: '聞き取れませんでした。もう一度お試しください'
    },
    en: {
      btn: 'Speak Japanese address',
      listening: 'Listening in Japanese… tap mic again to stop',
      found: 'Heard “{q}” — searching… (mic stays on)',
      stopped: 'Microphone turned off',
      unsupported: 'Voice search is not supported in this browser',
      denied: 'Please allow microphone access',
      noMic: 'No microphone found on this device',
      network: 'Internet connection is required for voice recognition',
      empty: 'Could not hear clearly, please try again'
    }
  };

  var activeRec = null;
  var listening = false;
  var userWantsListening = false;
  var restartTimer = null;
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
      if (activeRec) {
        try { activeRec.stop(); } catch (e) {}
      }
      setMicUi(false);
    }

    function startSession(isRestart) {
      clearRestart();
      var Recognition = getRecognitionCtor();
      if (!Recognition) {
        userWantsListening = false;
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
          // Benign pause while keeping mic open; onend will restart cleanly.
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
        if (state.fatalError) setMicUi(false);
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

        // Keep mic ON automatically after search unless user explicitly stopped it or a fatal error happened
        if (userWantsListening && !state.fatalError) {
          setMicUi(true);
          clearRestart();
          restartTimer = setTimeout(function () {
            if (userWantsListening) startSession(true);
          }, 250);
        } else {
          setMicUi(false);
        }
      };

      try {
        rec.start();
      } catch (e) {
        if (activeRec === rec) activeRec = null;
        userWantsListening = false;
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

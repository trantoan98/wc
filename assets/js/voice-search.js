/* Japanese voice address search: SpeechRecognition (ja-JP) fills #addr-input and auto-submits #addr-form */
(function () {
  'use strict';

  var Recognition = (typeof window !== 'undefined') && (window.SpeechRecognition || window.webkitSpeechRecognition);
  var LABELS = {
    vi: { btn: 'Đọc địa chỉ tiếng Nhật', listening: 'Đang nghe tiếng Nhật… hãy nói tên ga hoặc địa chỉ', unsupported: 'Trình duyệt này chưa hỗ trợ nhận diện giọng nói', denied: 'Vui lòng cho phép quyền micro để đọc địa chỉ', empty: 'Chưa nghe rõ, hãy thử nói lại' },
    ja: { btn: '音声で住所を入力', listening: '日本語で話してください…（駅名・住所）', unsupported: 'このブラウザは音声認識に対応していません', denied: 'マイクの権限を許可してください', empty: '聞き取れませんでした。もう一度お試しください' },
    en: { btn: 'Speak Japanese address', listening: 'Listening in Japanese… say a station or address', unsupported: 'Voice search is not supported in this browser', denied: 'Please allow microphone access', empty: 'Could not hear clearly, please try again' }
  };

  var activeRec = null;
  var listening = false;

  function getLang() {
    try {
      var l = document.documentElement && document.documentElement.getAttribute('lang');
      if (l && LABELS[l]) return l;
    } catch (e) {}
    return 'vi';
  }

  function lbl(key) {
    var l = getLang();
    return (LABELS[l] && LABELS[l][key]) || LABELS.en[key] || key;
  }

  function showToast(msg, kind) {
    var toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.className = 'toast show' + (kind ? (' ' + kind) : '');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { toast.classList.remove('show'); }, 2600);
  }

  function init() {
    var btn = document.getElementById('addr-voice-btn');
    var input = document.getElementById('addr-input');
    var form = document.getElementById('addr-form');
    if (!btn || !input || !form) return;

    function syncLabel() {
      btn.title = lbl('btn');
      btn.setAttribute('aria-label', lbl('btn'));
    }
    syncLabel();

    function stop() {
      listening = false;
      btn.classList.remove('is-listening');
      btn.setAttribute('aria-pressed', 'false');
      if (activeRec) {
        try { activeRec.stop(); } catch (e) {}
        activeRec = null;
      }
    }

    btn.addEventListener('click', function () {
      if (listening) { stop(); return; }
      if (!Recognition) { showToast(lbl('unsupported')); return; }

      var rec = new Recognition();
      activeRec = rec;
      listening = true;
      rec.lang = 'ja-JP';
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      var finalText = '';
      var submitted = false;

      btn.classList.add('is-listening');
      btn.setAttribute('aria-pressed', 'true');
      showToast('🎤 ' + lbl('listening'));

      rec.onresult = function (ev) {
        var interim = '';
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var res = ev.results[i];
          var txt = (res && res[0] && res[0].transcript) ? String(res[0].transcript).trim() : '';
          if (res.isFinal) finalText += (finalText ? ' ' : '') + txt;
          else interim += txt;
        }
        var display = (finalText || interim).trim();
        if (display) {
          input.value = display;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      };

      rec.onerror = function (ev) {
        var err = ev && ev.error;
        if (err === 'not-allowed' || err === 'service-not-allowed') showToast(lbl('denied'));
        stop();
      };

      rec.onend = function () {
        var q = (finalText || input.value || '').trim();
        stop();
        if (!submitted && q && finalText) {
          submitted = true;
          input.value = q;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          if (typeof form.requestSubmit === 'function') form.requestSubmit();
          else form.dispatchEvent(new Event('submit', { cancelable: true }));
        } else if (!q) {
          showToast(lbl('empty'));
        }
      };

      try {
        rec.start();
      } catch (e) {
        stop();
        showToast(lbl('unsupported'));
      }
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  var api = { init: init, isSupported: function () { return !!Recognition; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCVoiceSearch = api;
})();

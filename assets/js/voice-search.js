/* Japanese voice address search: continuous SpeechRecognition (ja-JP) fills #addr-input, auto-searches, and keeps mic ON until user stops it */
(function () {
  'use strict';

  function getRecognitionCtor() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  var AUTOSTOP_KEY = 'wc-voice-autostop';
  var VOICE_LANG_KEY = 'wc-voice-lang';
  var VOICE_LANGS = [
    { code: 'ja-JP', flag: '🇯🇵', short: '日本語' },
    { code: 'vi-VN', flag: '🇻🇳', short: 'Tiếng Việt' },
    { code: 'en-US', flag: '🇬🇧', short: 'English' }
  ];
  var AUTOSTOP_MIN_SEC = 3;
  var AUTOSTOP_MAX_SEC = 60;
  var AUTOSTOP_DEFAULT_SEC = 10;

  var LABELS = {
    vi: {
      btn: 'Đọc địa chỉ tiếng Nhật',
      listening: 'Đang nghe ({l})… bấm lại nút micro để tắt',
      found: 'Đã nghe: “{q}” — đang tìm… (mic vẫn bật)',
      cmdRun: 'Lệnh nhanh: “{q}” — đang mở…',
      langLabel: 'Ngôn ngữ micro',
      langHint: 'Chọn nhanh ngôn ngữ nói. Hỗ trợ lệnh ngắn: “konbini gần nhất”, “WC thay tã”, “ga Shinjuku”…',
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
      listening: '聞き取り中 ({l})…もう一度押すと停止します',
      found: '「{q}」を検索しています…（マイク継続中）',
      cmdRun: '音声コマンド: 「{q}」を開いています…',
      langLabel: 'マイクの言語',
      langHint: '話す言語を選べます。「コンビニ」「おむつ」「新宿駅」などの短い指示にも対応します。',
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
      btn: 'Speak address or command',
      listening: 'Listening ({l})… tap mic again to stop',
      found: 'Heard “{q}” — searching… (mic stays on)',
      cmdRun: 'Quick command: “{q}” — opening…',
      langLabel: 'Microphone language',
      langHint: 'Pick your speech language. Short commands work too: “nearest konbini”, “baby toilet”, “Shinjuku station”.',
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
    },
    zh: {
      btn: '语音输入日语地址',
      listening: '正在聆听 ({l})… 再次点击麦克风可关闭',
      found: '已识别：“{q}” — 正在搜索…（麦克风保持开启）',
      cmdRun: '快捷指令：“{q}” — 正在打开…',
      langLabel: '麦克风语言',
      langHint: '支持短指令：“最近便利店”、“婴儿换尿布”、“新宿站”。',
      stopped: '已关闭麦克风',
      silenceOff: '持续静音 {s} 秒，已自动关闭麦克风。',
      unsupported: '当前浏览器不支持语音识别',
      denied: '请允许麦克风权限以语音输入地址',
      noMic: '设备上未检测到麦克风',
      network: '语音识别需要网络连接',
      empty: '未能听清，请再说一次',
      asTitle: '静音时自动关闭麦克风',
      asEnable: '无声音时自动关闭麦克风',
      asSeconds: '自动关闭时间',
      asHint: '在所选秒数内未检测到语音时自动关闭麦克风。',
      asOn: '已开启',
      asOff: '已关闭'
    },
    ko: {
      btn: '일본어 주소 음성 입력',
      listening: '듣는 중 ({l})… 마이크 버튼을 다시 누르면 꺼집니다',
      found: '인식됨: “{q}” — 검색 중… (마이크 유지)',
      cmdRun: '빠른 명령: “{q}” — 여는 중…',
      langLabel: '마이크 언어',
      langHint: '짧은 명령 지원: “konbini”, “baby toilet”, “新宿駅”.',
      stopped: '마이크가 꺼졌습니다',
      silenceOff: '{s}초 동안 음성이 없어 마이크를 자동으로 껐습니다.',
      unsupported: '이 브라우저는 음성 인식을 지원하지 않습니다',
      denied: '주소를 말하려면 마이크 권한을 허용해 주세요',
      noMic: '기기에서 마이크를 찾을 수 없습니다',
      network: '음성 인식에는 인터넷 연결이 필요합니다',
      empty: '잘 들리지 않았습니다. 다시 말씀해 주세요',
      asTitle: '무음 시 마이크 자동 끄기',
      asEnable: '음성이 없을 때 마이크 자동으로 끄기',
      asSeconds: '자동 종료 시간',
      asHint: '설정한 시간 동안 음성이 감지되지 않으면 마이크를 자동으로 끕니다.',
      asOn: '켜짐',
      asOff: '꺼짐'
    },
    fil: {
      btn: 'Sabihin ang address o utos',
      listening: 'Nakikinig ({l})… pindutin muli ang mic upang patayin',
      found: 'Narinig: “{q}” — hinahanap… (nakabukas pa ang mic)',
      cmdRun: 'Mabilis na utos: “{q}” — binubuksan…',
      langLabel: 'Wika ng mikropono',
      langHint: 'Gumagana rin ang maiikling utos tulad ng “nearest konbini”, “baby toilet”, “Shinjuku station”.',
      stopped: 'Pinatay ang mikropono',
      silenceOff: 'Awtomatikong pinatay ang mikropono pagkatapos ng {s}s na katahimikan.',
      unsupported: 'Hindi suportado ang voice search sa browser na ito',
      denied: 'Pakipayagan ang access sa mikropono',
      noMic: 'Walang nakitang mikropono sa device na ito',
      network: 'Kailangan ng koneksyon sa internet para sa voice recognition',
      empty: 'Hindi malinaw ang narinig, pakisubukang sabihin muli',
      asTitle: 'Awtomatikong patayin ang mic kapag tahimik',
      asEnable: 'Patayin ang mic kapag walang tunog',
      asSeconds: 'Patayin pagkatapos ng',
      asHint: 'Awtomatikong papatayin ang mikropono kung walang boses sa napiling segundo.',
      asOn: 'Naka-on',
      asOff: 'Naka-off'
    },
    ne: {
      btn: 'ठेगाना वा आदेश बोल्नुहोस्',
      listening: 'सुन्दैछ ({l})… बन्द गर्न माइक फेरि थिच्नुहोस्',
      found: 'सुनियो: “{q}” — खोजिँदैछ… (माइक खुला छ)',
      cmdRun: 'द्रुत आदेश: “{q}” — खोलिँदैछ…',
      langLabel: 'माइक्रोफोन भाषा',
      langHint: 'छोटा आदेशहरू पनि चल्छन्: “nearest konbini”, “baby toilet”, “Shinjuku station”。',
      stopped: 'माइक्रोफोन बन्द गरियो',
      silenceOff: '{s} सेकेन्डसम्म आवाज नआएकाले माइक्रोफोन स्वतः बन्द भयो।',
      unsupported: 'यो ब्राउजरले आवाज पहिचान समर्थन गर्दैन',
      denied: 'कृपया माइक्रोफोन अनुमति दिनुहोस्',
      noMic: 'उपकरणमा माइक्रोफोन भेटिएन',
      network: 'आवाज पहिचानका लागि इन्टरनेट आवश्यक छ',
      empty: 'स्पष्ट सुनिएन, कृपया फेरि बोल्नुहोस्',
      asTitle: 'मौन हुँदा माइक स्वतः बन्द गर्ने',
      asEnable: 'आवाज नभएमा माइक स्वतः बन्द गर्नुहोस्',
      asSeconds: 'बन्द हुने समय',
      asHint: 'छानिएको सेकेन्डसम्म आवाज नआएमा माइक्रोफोन स्वतः बन्द हुन्छ।',
      asOn: 'सक्रिय',
      asOff: 'निष्क्रिय'
    },
    id: {
      btn: 'Ucapkan alamat atau perintah',
      listening: 'Mendengarkan ({l})… ketuk mikrofon lagi untuk mematikan',
      found: 'Terdengar “{q}” — mencari… (mikrofon tetap aktif)',
      cmdRun: 'Perintah cepat: “{q}” — membuka…',
      langLabel: 'Bahasa mikrofon',
      langHint: 'Mendukung perintah singkat seperti “nearest konbini”, “baby toilet”, “Shinjuku station”.',
      stopped: 'Mikrofon dimatikan',
      silenceOff: 'Mikrofon dimatikan otomatis setelah {s} detik tanpa suara.',
      unsupported: 'Browser ini belum mendukung pencarian suara',
      denied: 'Harap izinkan akses mikrofon',
      noMic: 'Mikrofon tidak ditemukan di perangkat ini',
      network: 'Koneksi internet diperlukan untuk pengenalan suara',
      empty: 'Kurang jelas, silakan ucapkan lagi',
      asTitle: 'Matikan mikrofon otomatis saat senyap',
      asEnable: 'Matikan mikrofon otomatis jika tidak ada suara',
      asSeconds: 'Matikan setelah',
      asHint: 'Mematikan mikrofon otomatis jika tidak ada suara selama detik yang dipilih.',
      asOn: 'Aktif',
      asOff: 'Nonaktif'
    },
    my: {
      btn: 'လိပ်စာ သို့မဟုတ် အမိန့်ကို ပြောရန်',
      listening: 'နားထောင်နေသည် ({l})… ပိတ်ရန် မိုက်ခလုတ်ကို ထပ်နှိပ်ပါ',
      found: 'ကြားရသည် - “{q}” — ရှာနေသည်… (မိုက်ဖွင့်ထားဆဲ)',
      cmdRun: 'အမြန်အမိန့် - “{q}” — ဖွင့်နေသည်…',
      langLabel: 'မိုက်ဘာသာစကား',
      langHint: 'အတိုကောက်အမိန့်များ ရသည် - “nearest konbini”, “baby toilet”, “Shinjuku station”。',
      stopped: 'မိုက်ကို ပိတ်လိုက်ပါပြီ',
      silenceOff: '{s} စက္ကန့်အတွင်း အသံမကြားရသဖြင့် မိုက်ကို အလိုအလျောက်ပိတ်လိုက်ပါပြီ။',
      unsupported: 'ဤဘရောက်ဇာသည် အသံဖြင့်ရှာဖွေမှုကို မပံ့ပိုးပါ',
      denied: 'မိုက်ခွင့်ပြုချက် ပေးပါ',
      noMic: 'စက်တွင် မိုက်မတွေ့ပါ',
      network: 'အသံမှတ်မိစနစ်အတွက် အင်တာနက်လိုအပ်သည်',
      empty: 'ရှင်းလင်းစွာမကြားရပါ၊ ထပ်ပြောကြည့်ပါ',
      asTitle: 'အသံတိတ်လျှင် မိုက်အလိုအလျောက်ပိတ်ရန်',
      asEnable: 'အသံမရှိလျှင် မိုက်အလိုအလျောက်ပိတ်ခြင်း ဖွင့်ရန်',
      asSeconds: 'ပိတ်မည့်အချိန်',
      asHint: 'ရွေးထားသောစက္ကန့်အတွင်း စကားသံမကြားရလျှင် မိုက်ကို အလိုအလျောက်ပိတ်မည်။',
      asOn: 'ဖွင့်ထား',
      asOff: 'ပိတ်ထား'
    },
    'pt-BR': {
      btn: 'Falar endereço ou comando',
      listening: 'Ouvindo ({l})… toque no microfone novamente para parar',
      found: 'Ouvido “{q}” — buscando… (microfone continua ligado)',
      cmdRun: 'Comando rápido: “{q}” — abrindo…',
      langLabel: 'Idioma do microfone',
      langHint: 'Também aceita comandos curtos: “nearest konbini”, “baby toilet”, “Shinjuku station”.',
      stopped: 'Microfone desligado',
      silenceOff: 'Microfone desligado após {s}s de silêncio.',
      unsupported: 'Este navegador não suporta busca por voz',
      denied: 'Permita o acesso ao microfone',
      noMic: 'Nenhum microfone encontrado neste dispositivo',
      network: 'É necessária conexão à internet para reconhecimento de voz',
      empty: 'Não foi possível ouvir claramente, tente novamente',
      asTitle: 'Desligar microfone no silêncio',
      asEnable: 'Desligar microfone automaticamente sem som',
      asSeconds: 'Desligar após',
      asHint: 'Desliga o microfone automaticamente se nenhuma fala for ouvida pelo tempo escolhido.',
      asOn: 'Ativado',
      asOff: 'Desativado'
    }
  };

  var activeRec = null;
  var listening = false;
  var userWantsListening = false;
  var restartTimer = null;
  var silenceTimer = null;
  var toastTimer = null;
  var activeResetSilence = null;

  function loadVoiceLang() {
    try {
      var saved = String(localStorage.getItem(VOICE_LANG_KEY) || '').trim();
      for (var i = 0; i < VOICE_LANGS.length; i++) {
        if (VOICE_LANGS[i].code === saved) return saved;
      }
    } catch (e) {}
    return 'ja-JP';
  }

  function saveVoiceLang(code) {
    var picked = 'ja-JP';
    for (var i = 0; i < VOICE_LANGS.length; i++) {
      if (VOICE_LANGS[i].code === code) { picked = code; break; }
    }
    try { localStorage.setItem(VOICE_LANG_KEY, picked); } catch (e) {}
    if (activeRec && userWantsListening) {
      try { activeRec.stop(); } catch (e) {}
    }
    return picked;
  }

  function voiceLangLabel(code) {
    for (var i = 0; i < VOICE_LANGS.length; i++) {
      if (VOICE_LANGS[i].code === code) return VOICE_LANGS[i].flag + ' ' + VOICE_LANGS[i].short;
    }
    return '🇯🇵 日本語';
  }

  /* Quick voice command parser supporting Vietnamese, Japanese, and English */
  function parseVoiceCommand(raw) {
    var s = String(raw || '').trim();
    if (!s) return null;
    var low = s.toLowerCase();

    if (/(gấp lắm|khẩn cấp|緊急|emergency|urgent)/i.test(low)) {
      return { kind: 'urgent', raw: s };
    }
    if (/(nơi lánh nạn|lánh nạn|tránh động đất|động đất|避難所|避難場所|shelter|evacuation)/i.test(low)) {
      return { kind: 'cat', cat: 'evacuationShelter', raw: s };
    }
    if (/(thay tã|tã em bé|trẻ em|おむつ|授乳|ベビー|baby|diaper|changing)/i.test(low)) {
      return { kind: 'cat', cat: 'babyToilet', raw: s };
    }
    if (/(xe lăn|khuyết tật|người khuyết tật|多目的トイレ|車椅子|バリアフリー|wheelchair|accessible)/i.test(low)) {
      return { kind: 'cat', cat: 'wheelchairToilet', raw: s };
    }
    if (/(ostomate|túi hậu môn|オストメイト)/i.test(low)) {
      return { kind: 'cat', cat: 'ostomateToilet', raw: s };
    }
    if (/(konbini|cửa hàng tiện lợi|combini|7-eleven|seven eleven|lawson|familymart|family mart|コンビニ)/i.test(low)) {
      return { kind: 'cat', cat: 'konbini', raw: s };
    }
    if (/(wc\s*24|toilet\s*24|nhà vệ sinh\s*24|24\s*giờ|24時間.*トイレ|24h)/i.test(low)) {
      return { kind: 'cat', cat: 'toilet24h', raw: s };
    }
    if (/(wc công cộng|vệ sinh công cộng|公衆トイレ|public toilet)/i.test(low)) {
      return { kind: 'cat', cat: 'publicToilet', raw: s };
    }
    if (/^(?:tìm\s+)?(?:wc|nhà vệ sinh|toilet|トイレ)(?:\s+(?:gần nhất|gần đây|quanh đây|quanh tôi|nearest|nearby))?$/i.test(low)) {
      return { kind: 'cat', cat: 'wcNearby', raw: s };
    }
    if (/(cây xăng|đổ xăng|ガソリン|gas station|petrol)/i.test(low)) {
      return { kind: 'cat', cat: 'gasStation', raw: s };
    }
    if (/\b(atm|rút tiền)\b/i.test(low)) {
      return { kind: 'cat', cat: 'atm', raw: s };
    }
    // Vietnamese station shorthand: "ga Shinjuku" -> "Shinjuku station"
    var gaMatch = s.match(/^(?:tìm\s+|đến\s+|đi\s+)?ga\s+(.+)$/i);
    if (gaMatch && gaMatch[1]) {
      var stName = gaMatch[1].trim();
      return { kind: 'search', query: /駅|station/i.test(stName) ? stName : (stName + ' station'), raw: s };
    }
    return { kind: 'search', query: s, raw: s };
  }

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
    if (overrideLang) {
      var ob = String(overrideLang).split('-')[0];
      if (LABELS[ob]) return ob;
    }
    try {
      var l = document.documentElement && document.documentElement.getAttribute('lang');
      if (l && LABELS[l]) return l;
      if (l) {
        var lb = String(l).split('-')[0];
        if (LABELS[lb]) return lb;
      }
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
    var cmd = parseVoiceCommand(q);
    if (cmd && cmd.kind === 'urgent' && typeof window !== 'undefined' && window.WCMaps && typeof window.WCMaps.openEmergencyMode === 'function') {
      showToast('🚨 ' + lbl('cmdRun', { q: q }), 'ok');
      setInlineStatus(lbl('cmdRun', { q: q }));
      window.WCMaps.openEmergencyMode();
      return true;
    }
    if (cmd && cmd.kind === 'cat' && typeof window !== 'undefined' && window.WCMaps && typeof window.WCMaps.openCategory === 'function') {
      showToast('⚡ ' + lbl('cmdRun', { q: q }), 'ok');
      setInlineStatus(lbl('cmdRun', { q: q }));
      window.WCMaps.openCategory(cmd.cat);
      return true;
    }
    var finalQ = (cmd && cmd.query) ? cmd.query : q;
    input.value = finalQ;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    showToast('🔍 ' + lbl('found', { q: finalQ }), 'ok');
    setInlineStatus(lbl('found', { q: finalQ }));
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
      var voiceLang = loadVoiceLang();
      rec.lang = voiceLang;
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
        var listenMsg = '🎤 ' + lbl('listening', { l: voiceLangLabel(voiceLang) });
        showToast(listenMsg);
        setInlineStatus(listenMsg);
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

    var langLbl = document.createElement('p');
    langLbl.className = 'a11y-sub-label voice-lang-title';
    langLbl.textContent = t('langLabel');
    sec.appendChild(langLbl);

    var langHint = document.createElement('p');
    langHint.className = 'p-empty';
    langHint.textContent = t('langHint');
    sec.appendChild(langHint);

    var langRow = document.createElement('div');
    langRow.className = 'seg-row voice-lang-row';
    var curVoiceLang = loadVoiceLang();
    var langBtns = [];
    VOICE_LANGS.forEach(function (vl) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn' + (curVoiceLang === vl.code ? ' active' : '');
      b.setAttribute('data-voice-lang', vl.code);
      b.textContent = vl.flag + ' ' + vl.short;
      b.addEventListener('click', function () {
        var picked = saveVoiceLang(vl.code);
        langBtns.forEach(function (x) {
          x.classList.toggle('active', x.getAttribute('data-voice-lang') === picked);
        });
        if (opts && opts.toast) opts.toast(t('langLabel') + ': ' + voiceLangLabel(picked), 'ok');
      });
      langBtns.push(b);
      langRow.appendChild(b);
    });
    sec.appendChild(langRow);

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
    VOICE_LANG_KEY: VOICE_LANG_KEY,
    VOICE_LANGS: VOICE_LANGS,
    AUTOSTOP_MIN_SEC: AUTOSTOP_MIN_SEC,
    AUTOSTOP_MAX_SEC: AUTOSTOP_MAX_SEC,
    AUTOSTOP_DEFAULT_SEC: AUTOSTOP_DEFAULT_SEC,
    init: init,
    isSupported: function () { return !!getRecognitionCtor(); },
    loadVoiceLang: loadVoiceLang,
    saveVoiceLang: saveVoiceLang,
    parseVoiceCommand: parseVoiceCommand,
    triggerSearch: triggerSearch,
    loadAutoStop: loadAutoStop,
    saveAutoStop: saveAutoStop,
    syncAutoStop: syncAutoStop,
    renderSettingsSection: renderSettingsSection
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WCVoiceSearch = api;
})();

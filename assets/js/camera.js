/* Camera OCR scanner: live rear camera + auto-capture delay + gallery upload + fast prewarmed Tesseract.js (jpn fast) */
(function () {
  'use strict';

  var TESS_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
  var TESS_WORKER = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js';
  var TESS_CORE = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5';
  var TESS_LANG_PATH = 'https://tessdata.projectnaptha.com/4.0.0_fast';
  var TESS_LANG = 'jpn';
  var MAX_DIM = 1024;
  var WORKER_IDLE_MS = 120000;

  var opts = null;
  var tessPromise = null;
  var workerPromise = null;
  var workerReady = false;
  var workerIdleTimer = null;
  var stream = null;
  var camReqId = 0;
  var ocrReqId = 0;
  var el = {};
  var busy = false;
  var AUTO_KEY = 'wc-cam-autocap';
  var AUTO_DELAY_KEY = 'wc-cam-autodelay';
  var autoCapture = false;
  var autoDelaySec = 4;
  var autoTimer = null;
  var autoStableTicks = 0;
  var prevFrameLuma = null;
  var CAM_IDLE_SEC = 30;
  var CAM_IDLE_WARN_SEC = 10;
  var idleTimer = null;
  var idleRemainSec = CAM_IDLE_SEC;
  var videoTrack = null;
  var torchOn = false;
  var torchSupported = false;
  var hwZoomSupported = false;
  var curZoom = 1;
  var zoomMin = 1;
  var zoomMax = 3;
  var zoomStep = 0.1;
  var qrDetector = null;
  var qrTimer = null;
  var qrBusy = false;
  var lastQrVal = '';

  try {
    autoCapture = localStorage.getItem(AUTO_KEY) === '1';
    var savedDelay = parseInt(localStorage.getItem(AUTO_DELAY_KEY) || '', 10);
    if (isFinite(savedDelay) && savedDelay >= 2 && savedDelay <= 10) autoDelaySec = savedDelay;
  } catch (e) {}

  function autoLabel(key) {
    var map = {
      vi: {
        toggle: 'Chụp tự động',
        delay: 'Thời gian chờ tự chụp',
        gallery: '📁 Tải ảnh từ thư viện',
        hold: 'Giữ máy ổn định… tự chụp sau {s}s',
        ready: 'Sẵn sàng tự chụp khi camera ổn định',
        warming: '⏳ Đang nạp sẵn bộ nhận diện chữ nhanh…',
        aiReady: '✓ Bộ nhận diện chữ đã sẵn sàng',
        idleWarn: 'Camera sẽ tự tắt sau {s}s nếu không chụp để bảo vệ thiết bị.',
        idleKeep: 'Giữ mở',
        idleOff: 'Đã tự tắt camera sau 30 giây không chụp để bảo vệ thiết bị. Bấm "Chụp lại" để mở lại.',
        verifying: '⏳ Đang kiểm tra chữ có phải địa chỉ và tự tìm trên bản đồ…',
        notAddrChecking: '⚠️ Chữ này có vẻ không phải địa chỉ đầy đủ — vẫn thử tìm kiếm…',
        matchFound: '✓ Đã tìm thấy địa chỉ! Chọn & xác nhận để tìm WC ngay:',
        matchNotFound: '✗ Không xác minh được địa chỉ này. Hãy chỉnh sửa chữ hoặc chụp lại.',
        confirmSearch: '✓ Xác nhận & tìm WC ngay',
        torchOn: 'Tắt đèn flash',
        torchOff: 'Bật đèn flash',
        zoomLabel: 'Thu phóng (Zoom)',
        qrActive: 'QR ✓',
        qrImported: '✓ Đã nhập danh sách WC yêu thích & cài đặt từ mã QR!',
        qrImportErr: '✗ Mã QR chia sẻ không hợp lệ.',
        qrFound: '✓ Đã quét mã QR!'
      },
      ja: {
        toggle: '自動撮影',
        delay: '自動撮影までの待ち時間',
        gallery: '📁 ギャラリーから選択',
        hold: 'カメラを固定… {s}秒後に自動撮影',
        ready: '安定すると自動撮影します',
        warming: '⏳ 高速OCRエンジンを事前読込中…',
        aiReady: '✓ OCRエンジンの準備完了',
        idleWarn: '端末保護のため、撮影しない場合は{s}秒後にカメラを自動でオフにします。',
        idleKeep: '続ける',
        idleOff: '端末保護のため30秒間撮影がなかったためカメラをオフにしました。「撮り直す」で再開できます。',
        verifying: '⏳ 住所かどうか確認し、地図で検索中…',
        notAddrChecking: '⚠️ 住所らしくない文字ですが、念のため検索中…',
        matchFound: '✓ 住所が見つかりました！確認してWCを検索：',
        matchNotFound: '✗ 地図上で住所を確認できませんでした。修正するか撮り直してください。',
        confirmSearch: '✓ 確認してWCを検索',
        torchOn: 'ライトを消す',
        torchOff: 'ライトを点ける',
        zoomLabel: 'ズーム',
        qrActive: 'QR ✓',
        qrImported: '✓ QRコードからお気に入り・設定を取り込みました！',
        qrImportErr: '✗ 無効な共有QRコードです。',
        qrFound: '✓ QRコードを読み取りました！'
      },
      en: {
        toggle: 'Auto-capture',
        delay: 'Auto-capture delay',
        gallery: '📁 Upload from gallery',
        hold: 'Hold steady… auto-capturing in {s}s',
        ready: 'Ready to auto-capture when steady',
        warming: '⏳ Preloading fast OCR engine…',
        aiReady: '✓ OCR engine ready',
        idleWarn: 'Camera will turn off in {s}s if unused to protect your device.',
        idleKeep: 'Keep open',
        idleOff: 'Camera turned off after 30s without capturing to protect your device. Tap Retry to reopen.',
        verifying: '⏳ Checking if text is an address and looking it up…',
        notAddrChecking: '⚠️ Text may not be a full address — searching anyway…',
        matchFound: '✓ Address found! Confirm below to search WC now:',
        matchNotFound: '✗ Could not verify this address. Edit the text or retake.',
        confirmSearch: '✓ Confirm & find WC now',
        torchOn: 'Turn off flash',
        torchOff: 'Turn on flash',
        zoomLabel: 'Zoom',
        qrActive: 'QR ✓',
        qrImported: '✓ Imported favorite WCs & settings from QR code!',
        qrImportErr: '✗ Invalid share QR code.',
        qrFound: '✓ QR code scanned!'
      },
      zh: {
        toggle: '自动拍摄',
        delay: '自动拍摄等待时间',
        gallery: '📁 从相册上传',
        hold: '请保持手机稳定… {s}秒后自动拍摄',
        ready: '画面稳定后将自动拍摄',
        warming: '⏳ 正在预加载快速 OCR 引擎…',
        aiReady: '✓ OCR 引擎已就绪',
        idleWarn: '为保护设备，若未拍摄，相机将在 {s}秒后自动关闭。',
        idleKeep: '保持开启',
        idleOff: '为保护设备，30秒未拍摄已自动关闭相机。点击“重拍”可重新打开。',
        verifying: '⏳ 正在验证文字是否为地址并在地图中查找…',
        notAddrChecking: '⚠️ 该文字可能不是完整地址 — 仍尝试搜索…',
        matchFound: '✓ 已找到地址！确认后立即查找厕所：',
        matchNotFound: '✗ 无法在地图上验证该地址，请修改文字或重拍。',
        confirmSearch: '✓ 确认并立即找厕所'
      },
      ko: {
        toggle: '자동 촬영',
        delay: '자동 촬영 대기 시간',
        gallery: '📁 갤러리에서 업로드',
        hold: '기기를 고정하세요… {s}초 후 자동 촬영',
        ready: '화면이 안정되면 자동 촬영합니다',
        warming: '⏳ 고속 OCR 엔진 사전 불러오는 중…',
        aiReady: '✓ OCR 엔진 준비 완료',
        idleWarn: '기기 보호를 위해 촬영하지 않으면 {s}초 후 카메라가 자동으로 꺼집니다.',
        idleKeep: '계속 켜기',
        idleOff: '기기 보호를 위해 30초간 촬영이 없어 카메라를 껐습니다. 다시 찍기를 눌러 재시작하세요.',
        verifying: '⏳ 주소인지 확인하고 지도에서 검색 중…',
        notAddrChecking: '⚠️ 완전한 주소가 아닐 수 있지만 검색을 시도합니다…',
        matchFound: '✓ 주소를 찾았습니다! 선택 후 바로 화장실 검색:',
        matchNotFound: '✗ 이 주소를 확인할 수 없습니다. 글자를 수정하거나 다시 찍어주세요.',
        confirmSearch: '✓ 확인하고 바로 화장실 찾기'
      },
      fil: {
        toggle: 'Auto-capture',
        delay: 'Oras bago mag-auto-capture',
        gallery: '📁 Mag-upload mula sa gallery',
        hold: 'Huwag igalaw… awtomatikong kukuha sa {s}s',
        ready: 'Handang mag-auto-capture kapag hindi gumagalaw',
        warming: '⏳ Inihahanda ang mabilis na OCR engine…',
        aiReady: '✓ Handa na ang OCR engine',
        idleWarn: 'Awtomatikong mamamatay ang camera sa {s}s kung hindi gagamitin upang maprotektahan ang device.',
        idleKeep: 'Panatilihing bukas',
        idleOff: 'Pinatay ang camera pagkatapos ng 30s na walang kuha upang maprotektahan ang device. Pindutin ang Ulitin upang buksan muli.',
        verifying: '⏳ Sinusuri kung address ang teksto at hinahanap sa mapa…',
        notAddrChecking: '⚠️ Mukhang hindi kumpletong address — sinusubukan pa ring hanapin…',
        matchFound: '✓ Nahanap ang address! Kumpirmahin sa ibaba upang maghanap agad ng CR:',
        matchNotFound: '✗ Hindi maberipika ang address na ito. I-edit ang teksto o kumuha muli.',
        confirmSearch: '✓ Kumpirmahin at maghanap ng CR'
      },
      ne: {
        toggle: 'स्वतः फोटो खिच्ने',
        delay: 'स्वतः खिच्ने प्रतीक्षा समय',
        gallery: '📁 ग्यालेरीबाट छान्नुहोस्',
        hold: 'स्थिर राख्नुहोस्… {s} सेकेन्डमा स्वतः खिचिनेछ',
        ready: 'स्थिर भएपछि स्वतः खिच्न तयार छ',
        warming: '⏳ छिटो OCR इन्जिन लोड हुँदैछ…',
        aiReady: '✓ OCR इन्जिन तयार छ',
        idleWarn: 'उपकरण जोगाउन फोटो नखिचे {s} सेकेन्डमा क्यामेरा स्वतः बन्द हुनेछ।',
        idleKeep: 'खुला राख्नुहोस्',
        idleOff: 'उपकरण जोगाउन ३० सेकेन्डसम्म फोटो नखिचेकाले क्यामेरा बन्द गरियो। फेरि खोल्न पुन: खिच्नुहोस् थिच्नुहोस्।',
        verifying: '⏳ यो ठेगाना हो कि होइन जाँच गरी नक्सामा खोजिँदैछ…',
        notAddrChecking: '⚠️ यो पूर्ण ठेगाना नहुन सक्छ — तैपनि खोजिँदैछ…',
        matchFound: '✓ ठेगाना भेटियो! शौचालय खोज्न तल पुष्टि गर्नुहोस्:',
        matchNotFound: '✗ यो ठेगाना पुष्टि गर्न सकिएन। पाठ सच्याउनुहोस् वा फेरि खिच्नुहोस्।',
        confirmSearch: '✓ पुष्टि गरी तुरुन्त शौचालय खोज्नुहोस्'
      },
      id: {
        toggle: 'Foto otomatis',
        delay: 'Jeda foto otomatis',
        gallery: '📁 Unggah dari galeri',
        hold: 'Tahan stabil… memotret otomatis dalam {s}d',
        ready: 'Siap memotret otomatis saat kamera stabil',
        warming: '⏳ Memuat mesin OCR cepat…',
        aiReady: '✓ Mesin OCR siap',
        idleWarn: 'Kamera akan mati otomatis dalam {s}d jika tidak dipakai demi menjaga perangkat.',
        idleKeep: 'Tetap buka',
        idleOff: 'Kamera dimatikan otomatis setelah 30 detik tanpa memotret demi menjaga perangkat. Ketuk Ulangi untuk membuka lagi.',
        verifying: '⏳ Memeriksa alamat dan mencari di peta…',
        notAddrChecking: '⚠️ Teks mungkin bukan alamat lengkap — tetap mencoba mencari…',
        matchFound: '✓ Alamat ditemukan! Konfirmasi di bawah untuk cari WC sekarang:',
        matchNotFound: '✗ Alamat tidak dapat diverifikasi. Ubah teks atau foto ulang.',
        confirmSearch: '✓ Konfirmasi & cari WC sekarang'
      },
      my: {
        toggle: 'အလိုအလျောက်ရိုက်ရန်',
        delay: 'အလိုအလျောက်ရိုက်မည့် စောင့်ချိန်',
        gallery: '📁 ဓာတ်ပုံပြခန်းမှ ရွေးရန်',
        hold: 'ဖုန်းကိုငြိမ်အောင်ကိုင်ပါ… {s}စက္ကန့်အတွင်း အလိုအလျောက်ရိုက်မည်',
        ready: 'ကင်မရာငြိမ်လျှင် အလိုအလျောက်ရိုက်ရန် အသင့်ဖြစ်သည်',
        warming: '⏳ အမြန်စာဖတ်စနစ် (OCR) ကို ကြိုတင်ဖွင့်နေသည်…',
        aiReady: '✓ စာဖတ်စနစ် အသင့်ဖြစ်ပါပြီ',
        idleWarn: 'စက်ကိုကာကွယ်ရန် မရိုက်ပါက {s}စက္ကန့်အတွင်း ကင်မရာ အလိုအလျောက်ပိတ်မည်။',
        idleKeep: 'ဆက်ဖွင့်ထားမည်',
        idleOff: 'စက်ကိုကာကွယ်ရန် ၃၀ စက္ကန့်မရိုက်သဖြင့် ကင်မရာပိတ်လိုက်ပါပြီ။ ပြန်ဖွင့်ရန် ပြန်ရိုက်ရန်ကိုနှိပ်ပါ။',
        verifying: '⏳ လိပ်စာဟုတ်မဟုတ် စစ်ဆေးပြီး မြေပုံတွင်ရှာနေသည်…',
        notAddrChecking: '⚠️ လိပ်စာအပြည့်အစုံမဟုတ်ပုံရသော်လည်း ဆက်ရှာကြည့်နေသည်…',
        matchFound: '✓ လိပ်စာတွေ့ပါပြီ! WC ချက်ချင်းရှာရန် အောက်တွင်အတည်ပြုပါ:',
        matchNotFound: '✗ ဤလိပ်စာကို အတည်မပြုနိုင်ပါ။ စာသားပြင်ပါ သို့မဟုတ် ပြန်ရိုက်ပါ။',
        confirmSearch: '✓ အတည်ပြုပြီး WC ချက်ချင်းရှာရန်'
      },
      'pt-BR': {
        toggle: 'Captura automática',
        delay: 'Tempo de espera da captura',
        gallery: '📁 Enviar da galeria',
        hold: 'Mantenha firme… capturando em {s}s',
        ready: 'Pronto para capturar automaticamente ao estabilizar',
        warming: '⏳ Pré-carregando mecanismo OCR rápido…',
        aiReady: '✓ Mecanismo OCR pronto',
        idleWarn: 'A câmera será desligada em {s}s se não for usada para proteger o dispositivo.',
        idleKeep: 'Manter aberta',
        idleOff: 'Câmera desligada após 30s sem captura para proteger o dispositivo. Toque em Repetir para reabrir.',
        verifying: '⏳ Verificando se o texto é um endereço e buscando no mapa…',
        notAddrChecking: '⚠️ O texto pode não ser um endereço completo — tentando buscar mesmo assim…',
        matchFound: '✓ Endereço encontrado! Confirme abaixo para buscar banheiros agora:',
        matchNotFound: '✗ Não foi possível verificar este endereço. Edite o texto ou tire outra foto.',
        confirmSearch: '✓ Confirmar e buscar WC agora'
      }
    };
    var lang = 'vi';
    try {
      var dl = document.documentElement && document.documentElement.getAttribute('lang');
      if (dl && map[dl]) lang = dl;
      else if (dl) {
        var db = String(dl).split('-')[0];
        if (map[db]) lang = db;
      }
    } catch (e) {}
    return (map[lang] && map[lang][key]) || map.en[key] || key;
  }

  var pendingMatch = null;
  var verifyReqId = 0;
  var verifyDebounceTimer = null;

  function reloadSettings() {
    autoCapture = false;
    autoDelaySec = 4;
    try {
      autoCapture = localStorage.getItem(AUTO_KEY) === '1';
      var savedDelay = parseInt(localStorage.getItem(AUTO_DELAY_KEY) || '', 10);
      if (isFinite(savedDelay) && savedDelay >= 2 && savedDelay <= 10) autoDelaySec = savedDelay;
    } catch (e) {}
    if (el.autoToggle) el.autoToggle.checked = autoCapture;
    syncDelayRow();
    if (el.sheet && el.sheet.open && stream && !busy) {
      if (autoCapture) startAutoCapture();
      else stopAutoCapture();
    } else if (!autoCapture) {
      stopAutoCapture();
    }
  }

  function looksLikeAddress(text) {
    var s = String(text || '').trim();
    if (!s || s.length < 2) return false;
    // Strong Japanese / English address & landmark indicators
    if (/〒\s*\d{3}[-－]?\d{4}|\b\d{3}-\d{4}\b/.test(s)) return true;
    if (/(東京都|北海道|(?:大阪|京都)府|.{1,3}県)/.test(s)) return true;
    if (/[市区町村丁目番地号駅空港公園通りビル]/.test(s)) return true;
    if (/\d+\s*[-－丁目]\s*\d+/.test(s)) return true;
    if (/\b(tokyo|osaka|kyoto|shinjuku|shibuya|station|eki|ward|city|chome|st\.?|ave\.?|road|rd\.?|airport|park)\b/i.test(s)) return true;
    return false;
  }

  function stopIdleGuard() {
    if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
    idleRemainSec = CAM_IDLE_SEC;
    if (el.idleWarn) el.idleWarn.hidden = true;
  }

  function startIdleGuard() {
    stopIdleGuard();
    if (!stream || busy) return;
    idleRemainSec = CAM_IDLE_SEC;
    idleTimer = setInterval(function () {
      if (!stream || busy || !el.sheet || !el.sheet.open) { stopIdleGuard(); return; }
      idleRemainSec--;
      if (idleRemainSec <= 0) {
        stopIdleGuard();
        stopStream();
        if (el.viewWrap) el.viewWrap.hidden = true;
        if (el.captureBtn) el.captureBtn.hidden = true;
        if (el.retakeBtn) el.retakeBtn.hidden = false;
        if (el.msg) {
          el.msg.textContent = autoLabel('idleOff');
          el.msg.hidden = false;
        }
        return;
      }
      if (idleRemainSec <= CAM_IDLE_WARN_SEC && el.idleWarn && el.idleWarnText) {
        el.idleWarnText.textContent = autoLabel('idleWarn').replace('{s}', String(idleRemainSec));
        el.idleWarn.hidden = false;
      }
    }, 1000);
  }

  function stopAutoCapture() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    autoStableTicks = 0;
    prevFrameLuma = null;
    if (el.autoStatus) { el.autoStatus.hidden = true; el.autoStatus.textContent = ''; }
  }

  function syncDelayRow() {
    if (el.delayRow) el.delayRow.hidden = !autoCapture;
    if (el.delayVal) el.delayVal.textContent = autoDelaySec + 's';
    if (el.delaySlider) {
      el.delaySlider.value = String(autoDelaySec);
      el.delaySlider.setAttribute('aria-valuetext', autoDelaySec + 's');
    }
  }

  function setEngineBadge(text, ready) {
    if (!el.engineBadge) return;
    if (!text) { el.engineBadge.hidden = true; return; }
    el.engineBadge.textContent = text;
    el.engineBadge.classList.toggle('is-ready', !!ready);
    el.engineBadge.hidden = false;
  }

  var sampleCanvas = null;
  var sampleCtx = null;

  function sampleCenterLuma() {
    if (!el.video || !el.video.videoWidth || !el.video.videoHeight) return null;
    try {
      if (!sampleCanvas) {
        sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = 24;
        sampleCanvas.height = 16;
        sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
      }
      if (!sampleCtx) return null;
      var vw = el.video.videoWidth, vh = el.video.videoHeight;
      sampleCtx.drawImage(el.video, vw * 0.25, vh * 0.25, vw * 0.5, vh * 0.5, 0, 0, 24, 16);
      var d = sampleCtx.getImageData(0, 0, 24, 16).data;
      var sum = 0;
      for (var i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      return sum / (24 * 16);
    } catch (e) {
      return null;
    }
  }

  function startAutoCapture() {
    stopAutoCapture();
    if (!autoCapture || !stream || busy) return;
    if (el.autoStatus) {
      el.autoStatus.textContent = autoLabel('ready');
      el.autoStatus.hidden = false;
    }
    autoTimer = setInterval(function () {
      if (!autoCapture || !stream || busy || !el.sheet || !el.sheet.open) { stopAutoCapture(); return; }
      var luma = sampleCenterLuma();
      if (luma == null) return;
      if (prevFrameLuma == null) { prevFrameLuma = luma; return; }
      var diff = Math.abs(luma - prevFrameLuma);
      prevFrameLuma = luma;
      var targetTicks = autoDelaySec * 2;
      if (diff < 8) {
        autoStableTicks++;
        var rem = Math.max(1, Math.ceil((targetTicks - autoStableTicks) / 2));
        if (el.autoStatus) {
          el.autoStatus.textContent = autoLabel('hold').replace('{s}', String(rem));
          el.autoStatus.hidden = false;
        }
        if (autoStableTicks >= targetTicks) {
          stopAutoCapture();
          captureFromVideo();
        }
      } else {
        autoStableTicks = 0;
        if (el.autoStatus) {
          el.autoStatus.textContent = autoLabel('ready');
          el.autoStatus.hidden = false;
        }
      }
    }, 500);
  }

  function ct(key) { return (opts && opts.trSection('camera', key)) || key; }

  function clearWorkerIdle() {
    if (workerIdleTimer) { clearTimeout(workerIdleTimer); workerIdleTimer = null; }
  }

  function terminateWorker() {
    clearWorkerIdle();
    if (!workerPromise || busy) return;
    var wp = workerPromise;
    workerPromise = null;
    workerReady = false;
    wp.then(function (w) {
      if (w && typeof w.terminate === 'function') return w.terminate();
    }).catch(function () {});
  }

  function scheduleWorkerCleanup() {
    clearWorkerIdle();
    if (!workerPromise) return;
    workerIdleTimer = setTimeout(function () {
      workerIdleTimer = null;
      if (!busy && (!el.sheet || !el.sheet.open)) terminateWorker();
    }, WORKER_IDLE_MS);
  }

  function loadTesseract() {
    if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
      return Promise.resolve(window.Tesseract);
    }
    if (tessPromise) return tessPromise;
    tessPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = TESS_CDN;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.onload = function () {
        if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') resolve(window.Tesseract);
        else { tessPromise = null; reject(new Error('Tesseract missing')); }
      };
      s.onerror = function () { tessPromise = null; reject(new Error('Tesseract load failed')); };
      document.head.appendChild(s);
    });
    return tessPromise;
  }

  function setProgress(pct, label) {
    if (!el.progressWrap) return;
    if (label == null) { el.progressWrap.hidden = true; return; }
    el.progressWrap.hidden = false;
    el.progressText.textContent = label + (pct != null ? (' ' + Math.round(pct) + '%') : '');
    if (el.progressBar) el.progressBar.style.width = Math.max(0, Math.min(100, pct || 0)) + '%';
  }

  function getWorker(silent) {
    clearWorkerIdle();
    if (workerPromise) return workerPromise;
    if (!silent) setProgress(8, ct('loadingEngine'));
    setEngineBadge(autoLabel('warming'), false);
    workerPromise = loadTesseract().then(function (T) {
      return T.createWorker(TESS_LANG, 1, {
        workerPath: TESS_WORKER,
        corePath: TESS_CORE,
        langPath: TESS_LANG_PATH,
        cacheMethod: 'write',
        logger: function (m) {
          if (!m || !m.status || (silent && !busy)) return;
          if (/recogniz/i.test(m.status)) setProgress(Math.max(15, (m.progress || 0) * 100), ct('reading'));
          else if (/load|initializ|download/i.test(m.status)) setProgress(Math.max(8, (m.progress || 0) * 100), ct('loadingEngine'));
        }
      });
    }).then(function (w) {
      workerReady = true;
      setEngineBadge(autoLabel('aiReady'), true);
      return w;
    }).catch(function (err) {
      workerPromise = null;
      workerReady = false;
      setEngineBadge('', false);
      throw err;
    });
    return workerPromise;
  }

  function prewarmWorker() {
    if (workerReady) { setEngineBadge(autoLabel('aiReady'), true); return; }
    if (navigator.onLine === false) return;
    getWorker(true).catch(function () {});
  }

  function preprocessToCanvas(source, sx, sy, sw, sh) {
    var scale = Math.min(1, MAX_DIM / Math.max(sw, sh));
    var dw = Math.max(1, Math.round(sw * scale));
    var dh = Math.max(1, Math.round(sh * scale));
    var canvas = el.canvas || document.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh);

    // Light grayscale + contrast stretch to sharpen street plates & station signs (single luminance pass)
    try {
      var img = ctx.getImageData(0, 0, dw, dh);
      var d = img.data;
      var minL = 255, maxL = 0;
      for (var i = 0; i < d.length; i += 4) {
        var lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0;
        d[i] = lum;
        if (lum < minL) minL = lum;
        if (lum > maxL) maxL = lum;
      }
      var invRange = 255 / Math.max(40, maxL - minL);
      for (var j = 0; j < d.length; j += 4) {
        var v = ((d[j] - minL) * invRange) | 0;
        v = v < 0 ? 0 : (v > 255 ? 255 : v);
        d[j] = d[j + 1] = d[j + 2] = v;
      }
      ctx.putImageData(img, 0, 0);
    } catch (e) {}
    return canvas;
  }

  function stopQrScan() {
    if (qrTimer) { clearInterval(qrTimer); qrTimer = null; }
    qrBusy = false;
    lastQrVal = '';
    if (el.qrBadge) el.qrBadge.hidden = true;
  }

  function ensureQrDetector() {
    if (qrDetector) return qrDetector;
    if (typeof window === 'undefined' || typeof window.BarcodeDetector !== 'function') return null;
    try {
      qrDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
      return qrDetector;
    } catch (e) {
      return null;
    }
  }

  function parseQrCoords(raw) {
    var s = String(raw || '').trim();
    var geoM = s.match(/^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i);
    if (geoM) {
      var gl = parseFloat(geoM[1]), go = parseFloat(geoM[2]);
      if (isFinite(gl) && isFinite(go) && gl >= -90 && gl <= 90 && go >= -180 && go <= 180) {
        return { lat: gl, lon: go, title: gl.toFixed(5) + ', ' + go.toFixed(5), sub: 'QR geo:' };
      }
    }
    if (window.WCShareTarget && typeof window.WCShareTarget.extractFromUrl === 'function') {
      try {
        if (/^https?:\/\//i.test(s)) {
          var u = new URL(s);
          var hit = window.WCShareTarget.extractFromUrl(u.search || ('?text=' + encodeURIComponent(s)));
          if (hit && hit.kind === 'coords') {
            return { lat: hit.lat, lon: hit.lon, title: hit.name || (hit.lat.toFixed(5) + ', ' + hit.lon.toFixed(5)), sub: 'QR URL' };
          }
        }
      } catch (e) {}
    }
    var pairM = s.match(/(?:q=|ll=|@)(-?\d{1,2}\.\d{3,}),(-?\d{1,3}\.\d{3,})/);
    if (pairM) {
      var lat = parseFloat(pairM[1]), lon = parseFloat(pairM[2]);
      if (isFinite(lat) && isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        return { lat: lat, lon: lon, title: lat.toFixed(5) + ', ' + lon.toFixed(5), sub: 'QR Map' };
      }
    }
    return null;
  }

  function handleQrPayload(rawVal) {
    var val = String(rawVal || '').trim();
    if (!val) return false;
    // 1. WC favorites / settings QR share payload (WC1:...)
    if (window.WCQr && val.indexOf(window.WCQr.QR_PREFIX) === 0) {
      var decoded = window.WCQr.decodeSharePayload(val);
      if (decoded && window.WCFavorites && typeof window.WCFavorites.importBackup === 'function') {
        var ok = window.WCFavorites.importBackup(decoded);
        if (ok) {
          stopStream();
          closeSheet();
          if (opts && opts.toast) opts.toast(autoLabel('qrImported'), 'ok');
          return true;
        }
      }
      if (el.msg) { el.msg.textContent = autoLabel('qrImportErr'); el.msg.hidden = false; }
      return true;
    }
    // 2. Coordinates / Google Maps / geo: URL QR
    var coords = parseQrCoords(val);
    if (coords) {
      stopStream();
      pendingMatch = coords;
      if (el.msg) { el.msg.textContent = autoLabel('qrFound'); el.msg.hidden = false; }
      if (el.viewWrap) el.viewWrap.hidden = true;
      if (el.captureBtn) el.captureBtn.hidden = true;
      if (el.retakeBtn) el.retakeBtn.hidden = false;
      if (el.resultInput) { el.resultInput.value = coords.title; syncResultClear(); }
      if (el.verifyStatus) {
        el.verifyStatus.textContent = autoLabel('matchFound');
        el.verifyStatus.className = 'cam-verify-status is-ok';
        el.verifyStatus.hidden = false;
      }
      if (el.searchBtn) el.searchBtn.textContent = autoLabel('confirmSearch');
      if (el.resultBox) el.resultBox.hidden = false;
      return true;
    }
    // 3. Plain text / Japanese address QR
    stopStream();
    if (el.msg) { el.msg.textContent = autoLabel('qrFound'); el.msg.hidden = false; }
    if (el.viewWrap) el.viewWrap.hidden = true;
    if (el.captureBtn) el.captureBtn.hidden = true;
    if (el.retakeBtn) el.retakeBtn.hidden = false;
    if (el.resultInput) { el.resultInput.value = val; syncResultClear(); }
    if (el.candLabel) el.candLabel.hidden = true;
    if (el.candList) el.candList.textContent = '';
    if (el.resultBox) el.resultBox.hidden = false;
    verifyAddressText(val);
    return true;
  }

  function startQrScan() {
    stopQrScan();
    var det = ensureQrDetector();
    if (!det || !stream || busy) return;
    if (el.qrBadge) {
      el.qrBadge.textContent = autoLabel('qrActive');
      el.qrBadge.hidden = false;
    }
    qrTimer = setInterval(function () {
      if (!stream || busy || qrBusy || !el.sheet || !el.sheet.open || !el.video || !el.video.videoWidth) return;
      qrBusy = true;
      det.detect(el.video).then(function (codes) {
        qrBusy = false;
        if (!codes || !codes.length || busy || !el.sheet || !el.sheet.open) return;
        var raw = codes[0] && codes[0].rawValue;
        if (raw && raw !== lastQrVal) {
          lastQrVal = raw;
          handleQrPayload(raw);
        }
      }).catch(function () { qrBusy = false; });
    }, 600);
  }

  function applyZoom(val) {
    var z = Math.max(zoomMin, Math.min(zoomMax, Number(val) || 1));
    curZoom = z;
    if (el.zoomVal) el.zoomVal.textContent = z.toFixed(1) + '×';
    if (el.zoomSlider) el.zoomSlider.value = String(z);
    if (hwZoomSupported && videoTrack && typeof videoTrack.applyConstraints === 'function') {
      videoTrack.applyConstraints({ advanced: [{ zoom: z }] }).catch(function () {});
      if (el.video) el.video.style.transform = '';
    } else if (el.video) {
      el.video.style.transform = z > 1.01 ? ('scale(' + z.toFixed(2) + ')') : '';
    }
  }

  function toggleTorch() {
    if (!videoTrack || !torchSupported || typeof videoTrack.applyConstraints !== 'function') return;
    var next = !torchOn;
    videoTrack.applyConstraints({ advanced: [{ torch: next }] }).then(function () {
      torchOn = next;
      if (el.torchBtn) {
        el.torchBtn.classList.toggle('is-on', torchOn);
        el.torchBtn.setAttribute('aria-pressed', torchOn ? 'true' : 'false');
        var lbl = autoLabel(torchOn ? 'torchOn' : 'torchOff');
        el.torchBtn.title = lbl;
        el.torchBtn.setAttribute('aria-label', lbl);
      }
    }).catch(function () {});
  }

  function setupTrackControls(track) {
    videoTrack = track || null;
    torchOn = false;
    torchSupported = false;
    hwZoomSupported = false;
    curZoom = 1;
    zoomMin = 1;
    zoomMax = 3;
    zoomStep = 0.1;
    if (el.video) el.video.style.transform = '';
    if (track && typeof track.getCapabilities === 'function') {
      try {
        var caps = track.getCapabilities() || {};
        if (caps.torch) torchSupported = true;
        if (caps.zoom && isFinite(caps.zoom.max) && caps.zoom.max > caps.zoom.min) {
          hwZoomSupported = true;
          zoomMin = Number(caps.zoom.min) || 1;
          zoomMax = Math.min(8, Number(caps.zoom.max) || 3);
          zoomStep = Number(caps.zoom.step) || 0.1;
        }
      } catch (e) {}
    }
    if (el.torchBtn) {
      el.torchBtn.hidden = !torchSupported;
      el.torchBtn.classList.remove('is-on');
      el.torchBtn.setAttribute('aria-pressed', 'false');
      var tLbl = autoLabel('torchOff');
      el.torchBtn.title = tLbl;
      el.torchBtn.setAttribute('aria-label', tLbl);
    }
    if (el.zoomRow && el.zoomSlider) {
      el.zoomSlider.min = String(zoomMin);
      el.zoomSlider.max = String(zoomMax);
      el.zoomSlider.step = String(zoomStep);
      el.zoomSlider.value = String(zoomMin);
      if (el.zoomVal) el.zoomVal.textContent = zoomMin.toFixed(1) + '×';
      if (el.zoomLabel) el.zoomLabel.textContent = '🔍 ' + autoLabel('zoomLabel');
      el.zoomRow.hidden = false;
    }
  }

  function stopStream() {
    stopAutoCapture();
    stopIdleGuard();
    stopQrScan();
    if (torchOn && videoTrack && typeof videoTrack.applyConstraints === 'function') {
      try { videoTrack.applyConstraints({ advanced: [{ torch: false }] }).catch(function () {}); } catch (e) {}
    }
    torchOn = false;
    videoTrack = null;
    if (el.torchBtn) el.torchBtn.hidden = true;
    if (el.zoomRow) el.zoomRow.hidden = true;
    if (el.video) el.video.style.transform = '';
    camReqId++;
    if (stream) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      stream = null;
    }
    if (el.video) {
      try { el.video.srcObject = null; } catch (e) {}
    }
  }

  function setControlsDisabled(disabled) {
    if (el.captureBtn) el.captureBtn.disabled = disabled;
    if (el.uploadInput) el.uploadInput.disabled = disabled;
    if (el.galleryInput) el.galleryInput.disabled = disabled;
  }

  function startCamera() {
    ocrReqId++;
    busy = false;
    setControlsDisabled(false);
    el.msg.hidden = true;
    el.resultBox.hidden = true;
    el.previewImg.removeAttribute('src');
    el.previewWrap.hidden = true;
    el.retakeBtn.hidden = true;
    setProgress(null, null);

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      el.viewWrap.hidden = true;
      el.captureBtn.hidden = true;
      el.msg.textContent = ct('noCam');
      el.msg.hidden = false;
      return;
    }
    stopStream();
    var myReq = ++camReqId;
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    }).then(function (s) {
      if (myReq !== camReqId || !el.sheet.open) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s;
      el.video.srcObject = s;
      var p = el.video.play();
      if (p && p.catch) p.catch(function () {});
      el.viewWrap.hidden = false;
      el.captureBtn.hidden = false;
      var tracks = s.getVideoTracks ? s.getVideoTracks() : [];
      setupTrackControls(tracks[0] || null);
      startIdleGuard();
      startQrScan();
      if (autoCapture) startAutoCapture();
      if (el.video && !el.video._wcAutoBound) {
        el.video._wcAutoBound = true;
        el.video.addEventListener('playing', function () {
          if (stream && el.sheet && el.sheet.open && autoCapture && !autoTimer && !busy) {
            startAutoCapture();
          }
        });
      }
    }).catch(function (err) {
      if (myReq !== camReqId) return;
      el.viewWrap.hidden = true;
      el.captureBtn.hidden = true;
      el.msg.textContent = ct(err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') ? 'permDenied' : 'noCam');
      el.msg.hidden = false;
    });
  }

  function clearVerifyUi() {
    if (verifyDebounceTimer) { clearTimeout(verifyDebounceTimer); verifyDebounceTimer = null; }
    verifyReqId++;
    pendingMatch = null;
    if (el.verifyStatus) { el.verifyStatus.hidden = true; el.verifyStatus.textContent = ''; el.verifyStatus.className = 'cam-verify-status'; }
    if (el.matchList) { el.matchList.textContent = ''; el.matchList.hidden = true; }
    if (el.searchBtn) el.searchBtn.textContent = '🔍 ' + ct('searchBtn');
  }

  function verifyAddressText(text) {
    var q = String(text || '').trim();
    clearVerifyUi();
    if (!q || !window.WCGeocode || typeof WCGeocode.search !== 'function') return;
    var myReq = ++verifyReqId;
    var isAddr = looksLikeAddress(q);
    if (el.verifyStatus) {
      el.verifyStatus.textContent = autoLabel(isAddr ? 'verifying' : 'notAddrChecking');
      el.verifyStatus.className = 'cam-verify-status' + (isAddr ? '' : ' is-warn');
      el.verifyStatus.hidden = false;
    }
    var docLang = 'vi';
    try { docLang = (document.documentElement && document.documentElement.getAttribute('lang')) || 'vi'; } catch (e) {}
    var langPref = docLang + ',ja,en';
    WCGeocode.search(q, { langPref: langPref }).then(function (hits) {
      if (myReq !== verifyReqId || !el.sheet || !el.sheet.open) return;
      var list = Array.isArray(hits) ? hits.slice(0, 3) : [];
      if (!list.length) {
        if (el.verifyStatus) {
          el.verifyStatus.textContent = autoLabel('matchNotFound');
          el.verifyStatus.className = 'cam-verify-status is-err';
          el.verifyStatus.hidden = false;
        }
        return;
      }
      pendingMatch = list[0];
      if (el.verifyStatus) {
        el.verifyStatus.textContent = autoLabel('matchFound');
        el.verifyStatus.className = 'cam-verify-status is-ok';
        el.verifyStatus.hidden = false;
      }
      if (el.matchList) {
        el.matchList.textContent = '';
        list.forEach(function (item, idx) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'cam-match-item' + (idx === 0 ? ' is-selected' : '');
          var st = document.createElement('strong');
          st.textContent = '📍 ' + (item.title || q);
          btn.appendChild(st);
          if (item.sub) {
            var sub = document.createElement('span');
            sub.textContent = item.sub;
            btn.appendChild(sub);
          }
          btn.addEventListener('click', function () {
            pendingMatch = item;
            var all = el.matchList.querySelectorAll('.cam-match-item');
            for (var i = 0; i < all.length; i++) all[i].classList.toggle('is-selected', all[i] === btn);
          });
          el.matchList.appendChild(btn);
        });
        el.matchList.hidden = false;
      }
      if (el.searchBtn) el.searchBtn.textContent = autoLabel('confirmSearch');
    }).catch(function () {
      if (myReq !== verifyReqId || !el.sheet || !el.sheet.open) return;
      if (el.verifyStatus) {
        el.verifyStatus.textContent = autoLabel('matchNotFound');
        el.verifyStatus.className = 'cam-verify-status is-err';
        el.verifyStatus.hidden = false;
      }
    });
  }

  function renderOcrResults(rawText) {
    var jp = window.WCJpAddr;
    var candidates = jp ? jp.extractAddressCandidates(rawText) : String(rawText || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 6);
    if (!candidates.length) {
      clearVerifyUi();
      el.resultBox.hidden = true;
      el.msg.textContent = ct('noText');
      el.msg.hidden = false;
      return;
    }
    // Prioritize candidates that look like real addresses
    candidates.sort(function (a, b) {
      return (looksLikeAddress(b) ? 1 : 0) - (looksLikeAddress(a) ? 1 : 0);
    });
    el.msg.hidden = true;
    el.resultInput.value = candidates[0];
    syncResultClear();
    el.candList.textContent = '';
    if (candidates.length > 1) {
      el.candLabel.hidden = false;
      candidates.forEach(function (txt, idx) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cam-cand-chip' + (idx === 0 ? ' active' : '');
        b.textContent = (looksLikeAddress(txt) ? '📍 ' : '') + txt;
        b.addEventListener('click', function () {
          el.resultInput.value = txt;
          syncResultClear();
          var all = el.candList.querySelectorAll('.cam-cand-chip');
          for (var i = 0; i < all.length; i++) all[i].classList.toggle('active', all[i] === b);
          verifyAddressText(txt);
        });
        el.candList.appendChild(b);
      });
    } else {
      el.candLabel.hidden = true;
    }
    el.resultBox.hidden = false;
    verifyAddressText(candidates[0]);
  }

  function runOcrOnCanvas(canvas) {
    if (busy) return;
    var myOcr = ++ocrReqId;
    busy = true;
    el.msg.hidden = true;
    el.resultBox.hidden = true;
    setControlsDisabled(true);
    try { el.previewImg.src = canvas.toDataURL('image/jpeg', 0.85); el.previewWrap.hidden = false; } catch (e) {}
    el.viewWrap.hidden = true;
    el.captureBtn.hidden = true;
    el.retakeBtn.hidden = false;

    if (navigator.onLine === false && !workerPromise) {
      busy = false;
      setControlsDisabled(false);
      setProgress(null, null);
      el.msg.textContent = ct('offlineErr');
      el.msg.hidden = false;
      return;
    }

    setProgress(5, ct('loadingEngine'));
    getWorker()
      .then(function (worker) {
        if (myOcr !== ocrReqId) return null;
        setProgress(20, ct('reading'));
        return worker.recognize(canvas);
      })
      .then(function (res) {
        if (!res || myOcr !== ocrReqId || !el.sheet || !el.sheet.open) return;
        setProgress(null, null);
        renderOcrResults((res && res.data && res.data.text) || '');
      })
      .catch(function () {
        if (myOcr !== ocrReqId || !el.sheet || !el.sheet.open) return;
        setProgress(null, null);
        el.msg.textContent = ct(navigator.onLine === false ? 'offlineErr' : 'ocrErr');
        el.msg.hidden = false;
      })
      .then(function () {
        if (myOcr === ocrReqId) {
          busy = false;
          setControlsDisabled(false);
        }
        if (!el.sheet || !el.sheet.open) scheduleWorkerCleanup();
      });
  }

  function captureFromVideo() {
    if (busy || !el.video || !el.video.videoWidth || !el.video.videoHeight) return;
    var vw = el.video.videoWidth, vh = el.video.videoHeight;
    var z = (!hwZoomSupported && curZoom > 1.01) ? curZoom : 1;
    // Crop roughly to the centered guide rectangle (90% width, 56% height), scaled down by digital zoom
    var sw = Math.round((vw * 0.9) / z);
    var sh = Math.round((vh * 0.56) / z);
    var sx = Math.round((vw - sw) / 2);
    var sy = Math.round((vh - sh) / 2);
    var canvas = preprocessToCanvas(el.video, sx, sy, sw, sh);
    stopStream();
    runOcrOnCanvas(canvas);
  }

  function handleFile(file) {
    if (!file || busy) return;
    stopStream();
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        if (busy) return;
        var det = ensureQrDetector();
        if (det) {
          det.detect(img).then(function (codes) {
            if (codes && codes.length && codes[0] && codes[0].rawValue) {
              handleQrPayload(codes[0].rawValue);
              return;
            }
            var canvas = preprocessToCanvas(img, 0, 0, img.naturalWidth || img.width, img.naturalHeight || img.height);
            runOcrOnCanvas(canvas);
          }).catch(function () {
            var canvas = preprocessToCanvas(img, 0, 0, img.naturalWidth || img.width, img.naturalHeight || img.height);
            runOcrOnCanvas(canvas);
          });
          return;
        }
        var canvas = preprocessToCanvas(img, 0, 0, img.naturalWidth || img.width, img.naturalHeight || img.height);
        runOcrOnCanvas(canvas);
      };
      img.onerror = function () { el.msg.textContent = ct('ocrErr'); el.msg.hidden = false; };
      img.src = String(reader.result || '');
    };
    reader.onerror = function () { el.msg.textContent = ct('ocrErr'); el.msg.hidden = false; };
    reader.readAsDataURL(file);
  }

  function applyI18n() {
    if (!el.openBtn) return;
    el.openBtn.title = ct('btnLabel');
    el.openBtn.setAttribute('aria-label', ct('btnLabel'));
    el.title.textContent = ct('title');
    el.closeBtn.textContent = ct('close');
    el.hint.textContent = ct('hint');
    el.captureBtn.textContent = '📸 ' + ct('capture');
    el.uploadLabel.textContent = '🖼️ ' + ct('upload');
    if (el.galleryLabel) el.galleryLabel.textContent = autoLabel('gallery');
    if (el.autoLabel) el.autoLabel.textContent = autoLabel('toggle');
    if (el.autoToggle) el.autoToggle.checked = autoCapture;
    if (el.delayLabel) el.delayLabel.textContent = autoLabel('delay');
    if (el.idleKeepBtn) el.idleKeepBtn.textContent = autoLabel('idleKeep');
    syncDelayRow();
    el.retakeBtn.textContent = '↻ ' + ct('retry');
    el.resultLabel.textContent = ct('resultLabel');
    el.candLabel.textContent = ct('candidatesLabel');
    el.searchBtn.textContent = '🔍 ' + ct('searchBtn');
    el.privacy.textContent = ct('privacy');
    if (el.resultClear) {
      var clrTxt = (opts && opts.trSection('map', 'clearAddr')) || 'Clear';
      el.resultClear.title = clrTxt;
      el.resultClear.setAttribute('aria-label', clrTxt);
    }
  }

  function syncResultClear() {
    if (!el.resultInput || !el.resultClear) return;
    var hasVal = String(el.resultInput.value || '').length > 0;
    el.resultClear.hidden = !hasVal;
    if (el.resultWrap) el.resultWrap.classList.toggle('has-value', hasVal);
  }

  function openSheet() {
    clearWorkerIdle();
    if (typeof el.sheet.showModal === 'function') { if (!el.sheet.open) el.sheet.showModal(); }
    else el.sheet.setAttribute('open', '');
    applyI18n();
    setProgress(null, null);
    startCamera();
    prewarmWorker();
  }

  function closeSheet() {
    ocrReqId++;
    busy = false;
    setControlsDisabled(false);
    stopStream();
    setProgress(null, null);
    if (typeof el.sheet.close === 'function') { if (el.sheet.open) el.sheet.close(); }
    else el.sheet.removeAttribute('open');
    scheduleWorkerCleanup();
  }

  window.WCCamera = {
    init: function (config) {
      opts = config;
      el.openBtn = document.getElementById('addr-cam-btn');
      el.sheet = document.getElementById('cam-sheet');
      el.title = document.getElementById('cam-title');
      el.closeBtn = document.getElementById('cam-close');
      el.hint = document.getElementById('cam-hint');
      el.viewWrap = document.getElementById('cam-view-wrap');
      el.video = document.getElementById('cam-video');
      el.torchBtn = document.getElementById('cam-torch-btn');
      el.qrBadge = document.getElementById('cam-qr-badge');
      el.zoomRow = document.getElementById('cam-zoom-row');
      el.zoomLabel = document.getElementById('cam-zoom-label');
      el.zoomSlider = document.getElementById('cam-zoom-slider');
      el.zoomVal = document.getElementById('cam-zoom-val');
      el.previewWrap = document.getElementById('cam-preview-wrap');
      el.previewImg = document.getElementById('cam-preview-img');
      el.canvas = document.getElementById('cam-canvas');
      el.captureBtn = document.getElementById('cam-capture-btn');
      el.uploadInput = document.getElementById('cam-file-input');
      el.uploadLabel = document.getElementById('cam-upload-text');
      el.galleryInput = document.getElementById('cam-gallery-input');
      el.galleryLabel = document.getElementById('cam-gallery-text');
      el.autoToggle = document.getElementById('cam-auto-toggle');
      el.autoLabel = document.getElementById('cam-auto-label');
      el.autoStatus = document.getElementById('cam-auto-status');
      el.delayRow = document.getElementById('cam-delay-row');
      el.delayLabel = document.getElementById('cam-delay-label');
      el.delaySlider = document.getElementById('cam-auto-delay');
      el.delayVal = document.getElementById('cam-auto-delay-val');
      el.engineBadge = document.getElementById('cam-engine-badge');
      el.idleWarn = document.getElementById('cam-idle-warn');
      el.idleWarnText = document.getElementById('cam-idle-warn-text');
      el.idleKeepBtn = document.getElementById('cam-idle-keep-btn');
      el.retakeBtn = document.getElementById('cam-retake-btn');
      el.progressWrap = document.getElementById('cam-progress-wrap');
      el.progressText = document.getElementById('cam-progress-text');
      el.progressBar = document.getElementById('cam-progress-bar');
      el.msg = document.getElementById('cam-msg');
      el.resultBox = document.getElementById('cam-result-box');
      el.resultLabel = document.getElementById('cam-result-label');
      el.resultWrap = document.getElementById('cam-result-wrap');
      el.resultInput = document.getElementById('cam-result-input');
      el.resultClear = document.getElementById('cam-result-clear');
      el.candLabel = document.getElementById('cam-cand-label');
      el.candList = document.getElementById('cam-cand-list');
      el.verifyStatus = document.getElementById('cam-verify-status');
      el.matchList = document.getElementById('cam-match-list');
      el.searchBtn = document.getElementById('cam-search-btn');
      el.privacy = document.getElementById('cam-privacy');

      if (!el.openBtn || !el.sheet) return;
      el.openBtn.addEventListener('click', openSheet);
      el.closeBtn.addEventListener('click', closeSheet);
      el.sheet.addEventListener('close', function () {
        if (el.sheet && el.sheet.open) return;
        ocrReqId++;
        busy = false;
        setControlsDisabled(false);
        stopStream();
        scheduleWorkerCleanup();
      });
      window.addEventListener('pagehide', terminateWorker);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden' && (!el.sheet || !el.sheet.open)) terminateWorker();
      });
      el.sheet.addEventListener('click', function (e) { if (e.target === el.sheet) closeSheet(); });
      el.captureBtn.addEventListener('click', captureFromVideo);
      el.retakeBtn.addEventListener('click', startCamera);
      el.uploadInput.addEventListener('change', function () {
        var f = el.uploadInput.files && el.uploadInput.files[0];
        el.uploadInput.value = '';
        if (f) handleFile(f);
      });
      if (el.galleryInput) {
        el.galleryInput.addEventListener('change', function () {
          var f = el.galleryInput.files && el.galleryInput.files[0];
          el.galleryInput.value = '';
          if (f) handleFile(f);
        });
      }
      if (el.autoToggle) {
        el.autoToggle.checked = autoCapture;
        el.autoToggle.addEventListener('change', function () {
          autoCapture = !!el.autoToggle.checked;
          try { localStorage.setItem(AUTO_KEY, autoCapture ? '1' : '0'); } catch (e) {}
          syncDelayRow();
          if (autoCapture) startAutoCapture();
          else stopAutoCapture();
        });
      }
      if (el.delaySlider) {
        el.delaySlider.value = String(autoDelaySec);
        el.delaySlider.addEventListener('input', function () {
          var v = parseInt(el.delaySlider.value, 10);
          if (!isFinite(v)) return;
          autoDelaySec = Math.max(2, Math.min(10, v));
          try { localStorage.setItem(AUTO_DELAY_KEY, String(autoDelaySec)); } catch (e) {}
          syncDelayRow();
          autoStableTicks = 0;
        });
      }
      if (el.torchBtn) el.torchBtn.addEventListener('click', toggleTorch);
      if (el.zoomSlider) {
        el.zoomSlider.addEventListener('input', function () {
          applyZoom(parseFloat(el.zoomSlider.value));
        });
      }
      if (el.idleKeepBtn) {
        el.idleKeepBtn.addEventListener('click', function () {
          startIdleGuard();
        });
      }
      el.searchBtn.addEventListener('click', function () {
        var q = String(el.resultInput.value || '').trim();
        var match = pendingMatch;
        if (!q && !(match && isFinite(match.lat) && isFinite(match.lon))) return;
        closeSheet();
        if (opts.onRecognized) opts.onRecognized(q || (match && match.title) || '', match);
      });
      el.resultInput.addEventListener('input', function () {
        syncResultClear();
        clearVerifyUi();
        var q = String(el.resultInput.value || '').trim();
        if (q.length >= 2) {
          verifyDebounceTimer = setTimeout(function () {
            verifyDebounceTimer = null;
            if (el.sheet && el.sheet.open && String(el.resultInput.value || '').trim() === q) {
              verifyAddressText(q);
            }
          }, 550);
        }
      });
      if (el.resultClear) {
        el.resultClear.addEventListener('click', function () {
          el.resultInput.value = '';
          syncResultClear();
          clearVerifyUi();
          el.resultInput.focus();
        });
      }
      el.resultInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); el.searchBtn.click(); }
      });

      applyI18n();
    },
    onLanguageChange: applyI18n,
    reloadSettings: reloadSettings,
    handleQrPayload: handleQrPayload,
    parseQrCoords: parseQrCoords,
    openSheet: openSheet
  };
})();

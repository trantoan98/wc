/* Camera OCR scanner: live rear camera + photo/native-camera fallback + lazy Tesseract.js (jpn+eng) + editable address picker */
(function () {
  'use strict';

  var TESS_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
  var TESS_WORKER = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js';
  var TESS_CORE = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5';
  var MAX_DIM = 1600;

  var opts = null;
  var tessPromise = null;
  var workerPromise = null;
  var workerIdleTimer = null;
  var stream = null;
  var camReqId = 0;
  var ocrReqId = 0;
  var el = {};
  var busy = false;

  function ct(key) { return (opts && opts.trSection('camera', key)) || key; }

  function clearWorkerIdle() {
    if (workerIdleTimer) { clearTimeout(workerIdleTimer); workerIdleTimer = null; }
  }

  function terminateWorker() {
    clearWorkerIdle();
    if (!workerPromise || busy) return;
    var wp = workerPromise;
    workerPromise = null;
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
    }, 30000);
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

  function getWorker() {
    clearWorkerIdle();
    if (workerPromise) return workerPromise;
    setProgress(8, ct('loadingEngine'));
    workerPromise = loadTesseract().then(function (T) {
      return T.createWorker('jpn+eng', 1, {
        workerPath: TESS_WORKER,
        corePath: TESS_CORE,
        logger: function (m) {
          if (!m || !m.status) return;
          if (/recogniz/i.test(m.status)) setProgress(Math.max(15, (m.progress || 0) * 100), ct('reading'));
          else if (/load|initializ|download/i.test(m.status)) setProgress(Math.max(8, (m.progress || 0) * 100), ct('loadingEngine'));
        }
      });
    }).catch(function (err) {
      workerPromise = null;
      throw err;
    });
    return workerPromise;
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

  function stopStream() {
    camReqId++;
    if (stream) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      stream = null;
    }
    if (el.video) {
      try { el.video.srcObject = null; } catch (e) {}
    }
  }

  function startCamera() {
    ocrReqId++;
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
    }).catch(function (err) {
      if (myReq !== camReqId) return;
      el.viewWrap.hidden = true;
      el.captureBtn.hidden = true;
      el.msg.textContent = ct(err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') ? 'permDenied' : 'noCam');
      el.msg.hidden = false;
    });
  }

  function renderOcrResults(rawText) {
    var jp = window.WCJpAddr;
    var candidates = jp ? jp.extractAddressCandidates(rawText) : String(rawText || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 6);
    if (!candidates.length) {
      el.resultBox.hidden = true;
      el.msg.textContent = ct('noText');
      el.msg.hidden = false;
      return;
    }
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
        b.textContent = txt;
        b.addEventListener('click', function () {
          el.resultInput.value = txt;
          syncResultClear();
          var all = el.candList.querySelectorAll('.cam-cand-chip');
          for (var i = 0; i < all.length; i++) all[i].classList.toggle('active', all[i] === b);
        });
        el.candList.appendChild(b);
      });
    } else {
      el.candLabel.hidden = true;
    }
    el.resultBox.hidden = false;
  }

  function runOcrOnCanvas(canvas) {
    if (busy) return;
    var myOcr = ++ocrReqId;
    busy = true;
    el.msg.hidden = true;
    el.resultBox.hidden = true;
    el.captureBtn.disabled = true;
    if (el.uploadInput) el.uploadInput.disabled = true;
    try { el.previewImg.src = canvas.toDataURL('image/jpeg', 0.85); el.previewWrap.hidden = false; } catch (e) {}
    el.viewWrap.hidden = true;
    el.captureBtn.hidden = true;
    el.retakeBtn.hidden = false;

    if (navigator.onLine === false && !workerPromise) {
      busy = false;
      el.captureBtn.disabled = false;
      if (el.uploadInput) el.uploadInput.disabled = false;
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
        busy = false;
        el.captureBtn.disabled = false;
        if (el.uploadInput) el.uploadInput.disabled = false;
        if (!el.sheet || !el.sheet.open) scheduleWorkerCleanup();
      });
  }

  function captureFromVideo() {
    if (busy || !el.video || !el.video.videoWidth || !el.video.videoHeight) return;
    var vw = el.video.videoWidth, vh = el.video.videoHeight;
    // Crop roughly to the centered guide rectangle (90% width, 48% height)
    var sw = Math.round(vw * 0.9);
    var sh = Math.round(vh * 0.56);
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
  }

  function closeSheet() {
    ocrReqId++;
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
      el.previewWrap = document.getElementById('cam-preview-wrap');
      el.previewImg = document.getElementById('cam-preview-img');
      el.canvas = document.getElementById('cam-canvas');
      el.captureBtn = document.getElementById('cam-capture-btn');
      el.uploadInput = document.getElementById('cam-file-input');
      el.uploadLabel = document.getElementById('cam-upload-text');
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
      el.searchBtn = document.getElementById('cam-search-btn');
      el.privacy = document.getElementById('cam-privacy');

      if (!el.openBtn || !el.sheet) return;
      el.openBtn.addEventListener('click', openSheet);
      el.closeBtn.addEventListener('click', closeSheet);
      el.sheet.addEventListener('close', function () { stopStream(); scheduleWorkerCleanup(); });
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
      el.searchBtn.addEventListener('click', function () {
        var q = String(el.resultInput.value || '').trim();
        if (!q) return;
        closeSheet();
        if (opts.onRecognized) opts.onRecognized(q);
      });
      el.resultInput.addEventListener('input', syncResultClear);
      if (el.resultClear) {
        el.resultClear.addEventListener('click', function () {
          el.resultInput.value = '';
          syncResultClear();
          el.resultInput.focus();
        });
      }
      el.resultInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); el.searchBtn.click(); }
      });

      applyI18n();
    },
    onLanguageChange: applyI18n
  };
})();

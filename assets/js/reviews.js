/* WC gần đây – Community Reviews (1–5★ + quick tags), Issue Reports & Offline Queue */
(function (root) {
  'use strict';

  var QUEUE_KEY = 'wc-community-queue-v1';
  var CACHE_KEY = 'wc-community-cache-v1';
  var MAX_CACHE_PLACES = 150;
  var MAX_QUEUE_ITEMS = 100;
  var SUMMARY_TTL_MS = 3 * 60 * 1000;

  var REVIEW_TAGS = [
    { id: 'clean', key: 'tagClean', ico: '✨' },
    { id: 'washlet', key: 'tagWashlet', ico: '🚿' },
    { id: 'paper', key: 'tagPaper', ico: '🧻' },
    { id: 'spacious', key: 'tagSpacious', ico: '📏' },
    { id: 'accessible', key: 'tagAccessible', ico: '♿' },
    { id: 'baby', key: 'tagBaby', ico: '👶' }
  ];

  var REPORT_TYPES = [
    { id: 'closed', key: 'repClosed', ico: '🚫' },
    { id: 'dirty', key: 'repDirty', ico: '🤢' },
    { id: 'no_paper', key: 'repNoPaper', ico: '🧻' },
    { id: 'not_exist', key: 'repNotExist', ico: '❓' },
    { id: 'broken', key: 'repBroken', ico: '🔧' },
    { id: 'locked', key: 'repLocked', ico: '🔒' }
  ];

  var LABELS = {
    vi: {
      rateBtn: 'Đánh giá',
      reportBtn: 'Báo sự cố',
      reviewTitle: 'Đánh giá WC',
      reportTitle: 'Báo tình trạng WC',
      starLabel: 'Chọn số sao (1–5)',
      starAria: '{n} sao',
      tagsHint: 'Nhãn nhanh:',
      commentPlaceholder: 'Nhận xét ngắn (không bắt buộc, tối đa 500 ký tự)…',
      reportNotePlaceholder: 'Ghi chú thêm (không bắt buộc, vd: khóa cửa từ 22h)…',
      submitReview: 'Gửi đánh giá',
      submitReport: 'Gửi báo cáo',
      cancel: 'Đóng',
      pickRating: 'Vui lòng chọn từ 1 đến 5 sao.',
      pickIssue: 'Vui lòng chọn loại sự cố.',
      reviewSent: 'Đã gửi đánh giá!',
      reportSent: 'Đã gửi báo cáo!',
      reviewQueued: 'Đã lưu tạm đánh giá — sẽ tự gửi khi có mạng & đăng nhập.',
      reportQueued: 'Đã lưu tạm báo cáo — sẽ tự gửi khi có mạng & đăng nhập.',
      offlineNotice: 'Đang offline — mục gửi sẽ được xếp hàng và tự động gửi khi có mạng lại.',
      signInNotice: 'Chưa đăng nhập / chưa cấu hình Supabase — mục gửi sẽ lưu trên máy & chờ đồng bộ.',
      flushedToast: 'Đã tự động gửi {n} đánh giá/báo cáo đang chờ!',
      pendingOne: 'chờ gửi',
      recentReviews: 'Đánh giá gần đây',
      recentReports: 'Báo cáo gần đây',
      noReviews: 'Chưa có đánh giá nào.',
      noReports: 'Chưa có báo cáo nào.',
      justNow: 'vừa xong',
      minsAgo: '{n} phút trước',
      hoursAgo: '{n} giờ trước',
      daysAgo: '{n} ngày trước',
      tagClean: 'Sạch',
      tagWashlet: 'Có Washlet',
      tagPaper: 'Có giấy',
      tagSpacious: 'Rộng rãi',
      tagAccessible: 'Xe lăn',
      tagBaby: 'Thay tã',
      repClosed: 'Đóng cửa',
      repDirty: 'Bẩn',
      repNoPaper: 'Hết giấy',
      repNotExist: 'Không tồn tại',
      repBroken: 'Hỏng',
      repLocked: 'Bị khóa'
    },
    ja: {
      rateBtn: '評価',
      reportBtn: '報告',
      reviewTitle: 'トイレを評価',
      reportTitle: 'トイレの状態を報告',
      starLabel: '星を選択（1〜5）',
      starAria: '{n}つ星',
      tagsHint: 'クイックタグ:',
      commentPlaceholder: '短いコメント（任意・最大500文字）…',
      reportNotePlaceholder: '補足メモ（任意・例：22時以降施錠）…',
      submitReview: '評価を送信',
      submitReport: '報告を送信',
      cancel: '閉じる',
      pickRating: '1〜5の星を選んでください。',
      pickIssue: '報告の種類を選んでください。',
      reviewSent: '評価を送信しました！',
      reportSent: '報告を送信しました！',
      reviewQueued: '評価を保存しました — オンライン＆ログイン後に自動送信します。',
      reportQueued: '報告を保存しました — オンライン＆ログイン後に自動送信します。',
      offlineNotice: 'オフライン中です — 接続回復後に自動送信されます。',
      signInNotice: '未ログイン／Supabase未設定のため、端末に保存して送信待ちにします。',
      flushedToast: '保留中の評価・報告 {n} 件を自動送信しました！',
      pendingOne: '送信待ち',
      recentReviews: '最近の評価',
      recentReports: '最近の報告',
      noReviews: 'まだ評価はありません。',
      noReports: 'まだ報告はありません。',
      justNow: 'たった今',
      minsAgo: '{n}分前',
      hoursAgo: '{n}時間前',
      daysAgo: '{n}日前',
      tagClean: '清潔',
      tagWashlet: 'ウォシュレット',
      tagPaper: '紙あり',
      tagSpacious: '広い',
      tagAccessible: '車いす対応',
      tagBaby: 'おむつ替え',
      repClosed: '閉鎖中',
      repDirty: '汚れている',
      repNoPaper: '紙切れ',
      repNotExist: '存在しない',
      repBroken: '故障',
      repLocked: '施錠中'
    },
    en: {
      rateBtn: 'Rate',
      reportBtn: 'Report',
      reviewTitle: 'Rate WC',
      reportTitle: 'Report WC issue',
      starLabel: 'Select rating (1–5)',
      starAria: '{n} stars',
      tagsHint: 'Quick tags:',
      commentPlaceholder: 'Short comment (optional, max 500 chars)…',
      reportNotePlaceholder: 'Extra note (optional, e.g. locked after 22:00)…',
      submitReview: 'Submit review',
      submitReport: 'Submit report',
      cancel: 'Close',
      pickRating: 'Please pick 1 to 5 stars.',
      pickIssue: 'Please choose an issue type.',
      reviewSent: 'Review submitted!',
      reportSent: 'Report submitted!',
      reviewQueued: 'Saved offline — will auto-send when online & signed in.',
      reportQueued: 'Saved offline — will auto-send when online & signed in.',
      offlineNotice: 'Offline — queued locally and will auto-send when back online.',
      signInNotice: 'Not signed in / Supabase not configured — saved locally in queue.',
      flushedToast: 'Auto-sent {n} queued review(s)/report(s)!',
      pendingOne: 'queued',
      recentReviews: 'Recent reviews',
      recentReports: 'Recent reports',
      noReviews: 'No reviews yet.',
      noReports: 'No reports yet.',
      justNow: 'just now',
      minsAgo: '{n}m ago',
      hoursAgo: '{n}h ago',
      daysAgo: '{n}d ago',
      tagClean: 'Clean',
      tagWashlet: 'Washlet',
      tagPaper: 'Has paper',
      tagSpacious: 'Spacious',
      tagAccessible: 'Accessible',
      tagBaby: 'Baby changing',
      repClosed: 'Closed',
      repDirty: 'Dirty',
      repNoPaper: 'No paper',
      repNotExist: 'Does not exist',
      repBroken: 'Broken',
      repLocked: 'Locked'
    }
  };

  var opts = null;
  var flushing = false;
  var activeDialog = null;
  var inflightKeys = Object.create(null);

  function t(key, vars) {
    var lang = 'vi';
    try {
      if (opts && typeof opts.getLang === 'function') lang = opts.getLang() || 'vi';
      else if (typeof document !== 'undefined' && document.documentElement) {
        lang = document.documentElement.getAttribute('lang') || 'vi';
      }
    } catch (e) {}
    var base = String(lang).split('-')[0];
    var pack = LABELS[lang] || LABELS[base] || LABELS.en;
    var s = pack[key] || LABELS.en[key] || key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.replace('{' + k + '}', String(vars[k]));
      });
    }
    return s;
  }

  function toast(msg, kind) {
    if (opts && typeof opts.toast === 'function') opts.toast(msg, kind);
    else if (typeof window !== 'undefined' && typeof window.WCToast === 'function') window.WCToast(msg, kind);
  }

  function placeKeyOf(lat, lon) {
    return Number(lat).toFixed(5) + ',' + Number(lon).toFixed(5);
  }

  function safeRead(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }

  function safeWrite(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (e) {
      return false;
    }
  }

  function getQueue() {
    var q = safeRead(QUEUE_KEY, []);
    return Array.isArray(q) ? q : [];
  }

  function saveQueue(q) {
    var arr = Array.isArray(q) ? q.slice(-MAX_QUEUE_ITEMS) : [];
    safeWrite(QUEUE_KEY, arr);
    return arr;
  }

  function getCache() {
    var c = safeRead(CACHE_KEY, {});
    return (c && typeof c === 'object' && !Array.isArray(c)) ? c : {};
  }

  function saveCache(cache) {
    var keys = Object.keys(cache);
    if (keys.length > MAX_CACHE_PLACES) {
      keys.sort(function (a, b) {
        return ((cache[b] && cache[b].fetchedAt) || 0) - ((cache[a] && cache[a].fetchedAt) || 0);
      });
      var trimmed = {};
      keys.slice(0, MAX_CACHE_PLACES).forEach(function (k) { trimmed[k] = cache[k]; });
      cache = trimmed;
    }
    safeWrite(CACHE_KEY, cache);
    return cache;
  }

  function isOnline() {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  function canSendRemote() {
    var auth = typeof window !== 'undefined' ? window.WCAuth : (root && root.WCAuth);
    if (!auth || typeof auth.getConfig !== 'function' || typeof auth.getUser !== 'function') return false;
    var cfg = auth.getConfig();
    return !!(cfg && cfg.configured && auth.getUser() && isOnline());
  }

  function enqueueItem(kind, payload) {
    var q = getQueue();
    var entry = {
      id: kind + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      kind: kind,
      placeKey: placeKeyOf(payload.lat, payload.lon),
      payload: payload,
      createdAt: new Date().toISOString()
    };
    q.push(entry);
    saveQueue(q);
    return entry;
  }

  function mergeIntoCache(placeKey, kind, row) {
    var cache = getCache();
    var cur = cache[placeKey] || { reviews: [], reports: [], fetchedAt: 0 };
    if (kind === 'review') {
      cur.reviews = [row].concat(cur.reviews || []).slice(0, 30);
    } else if (kind === 'report') {
      cur.reports = [row].concat(cur.reports || []).slice(0, 20);
    }
    cache[placeKey] = cur;
    saveCache(cache);
  }

  function submitReviewWithQueue(review) {
    if (!review || !isFinite(review.lat) || !isFinite(review.lon)) return Promise.resolve({ queued: false, error: 'invalid' });
    var rating = Math.max(1, Math.min(5, Math.round(Number(review.rating) || 0)));
    if (!rating) return Promise.resolve({ queued: false, error: 'rating' });
    var clean = {
      lat: Number(review.lat),
      lon: Number(review.lon),
      placeName: String(review.placeName || review.label || review.name || '').slice(0, 100),
      rating: rating,
      comment: String(review.comment || '').trim().slice(0, 500),
      tags: Array.isArray(review.tags) ? review.tags.slice(0, 8) : []
    };
    var pk = placeKeyOf(clean.lat, clean.lon);
    var auth = typeof window !== 'undefined' ? window.WCAuth : (root && root.WCAuth);

    if (!canSendRemote() || !auth || typeof auth.submitReview !== 'function') {
      var queued = enqueueItem('review', clean);
      return Promise.resolve({ queued: true, sent: false, entry: queued, placeKey: pk });
    }

    return auth.submitReview(clean).then(function (res) {
      if (!res) throw new Error('not_sent');
      mergeIntoCache(pk, 'review', {
        rating: clean.rating,
        comment: clean.comment,
        tags: clean.tags,
        created_at: new Date().toISOString()
      });
      return { queued: false, sent: true, placeKey: pk };
    }).catch(function () {
      var entry = enqueueItem('review', clean);
      return { queued: true, sent: false, entry: entry, placeKey: pk };
    });
  }

  function submitReportWithQueue(report) {
    if (!report || !isFinite(report.lat) || !isFinite(report.lon)) return Promise.resolve({ queued: false, error: 'invalid' });
    var issueType = String(report.issueType || '').trim();
    if (!issueType) return Promise.resolve({ queued: false, error: 'issue' });
    var clean = {
      lat: Number(report.lat),
      lon: Number(report.lon),
      issueType: issueType.slice(0, 32),
      note: String(report.note || '').trim().slice(0, 300)
    };
    var pk = placeKeyOf(clean.lat, clean.lon);
    var auth = typeof window !== 'undefined' ? window.WCAuth : (root && root.WCAuth);

    if (!canSendRemote() || !auth || typeof auth.submitReport !== 'function') {
      var queued = enqueueItem('report', clean);
      return Promise.resolve({ queued: true, sent: false, entry: queued, placeKey: pk });
    }

    return auth.submitReport(clean).then(function (res) {
      if (!res) throw new Error('not_sent');
      mergeIntoCache(pk, 'report', {
        issue_type: clean.issueType,
        note: clean.note,
        status: 'open',
        created_at: new Date().toISOString()
      });
      return { queued: false, sent: true, placeKey: pk };
    }).catch(function () {
      var entry = enqueueItem('report', clean);
      return { queued: true, sent: false, entry: entry, placeKey: pk };
    });
  }

  function flushQueue() {
    if (flushing || !canSendRemote()) return Promise.resolve(0);
    var q = getQueue();
    if (!q.length) return Promise.resolve(0);
    var auth = typeof window !== 'undefined' ? window.WCAuth : (root && root.WCAuth);
    if (!auth) return Promise.resolve(0);

    flushing = true;
    var sentCount = 0;
    var remaining = [];

    function next(i) {
      if (i >= q.length) {
        saveQueue(remaining);
        flushing = false;
        if (sentCount > 0) {
          toast(t('flushedToast', { n: sentCount }), 'ok');
          if (opts && typeof opts.onFlushed === 'function') {
            try { opts.onFlushed(sentCount); } catch (e) {}
          }
        }
        return Promise.resolve(sentCount);
      }
      var item = q[i];
      var op = item.kind === 'review'
        ? (typeof auth.submitReview === 'function' ? auth.submitReview(item.payload) : Promise.reject(new Error('missing')))
        : (typeof auth.submitReport === 'function' ? auth.submitReport(item.payload) : Promise.reject(new Error('missing')));
      return op.then(function (res) {
        if (!res) throw new Error('not_sent');
        sentCount++;
        if (item.kind === 'review') {
          mergeIntoCache(item.placeKey, 'review', {
            rating: item.payload.rating,
            comment: item.payload.comment,
            tags: item.payload.tags || [],
            created_at: item.createdAt
          });
        } else {
          mergeIntoCache(item.placeKey, 'report', {
            issue_type: item.payload.issueType,
            note: item.payload.note,
            status: 'open',
            created_at: item.createdAt
          });
        }
      }).catch(function () {
        remaining.push(item);
      }).then(function () {
        return next(i + 1);
      });
    }

    return next(0);
  }

  function tagMeta(id) {
    for (var i = 0; i < REVIEW_TAGS.length; i++) {
      if (REVIEW_TAGS[i].id === id) return REVIEW_TAGS[i];
    }
    return null;
  }

  function reportMeta(id) {
    for (var i = 0; i < REPORT_TYPES.length; i++) {
      if (REPORT_TYPES[i].id === id) return REPORT_TYPES[i];
    }
    return null;
  }

  function formatRelativeTime(iso) {
    if (!iso) return '';
    var ts = Date.parse(iso);
    if (!isFinite(ts)) return '';
    var diff = Math.max(0, Date.now() - ts);
    var mins = Math.floor(diff / 60000);
    if (mins < 2) return t('justNow');
    if (mins < 60) return t('minsAgo', { n: mins });
    var hrs = Math.floor(mins / 60);
    if (hrs < 48) return t('hoursAgo', { n: hrs });
    var days = Math.floor(hrs / 24);
    return t('daysAgo', { n: days });
  }

  function getPlaceSummary(lat, lon) {
    var pk = placeKeyOf(lat, lon);
    var cache = getCache();
    var entry = cache[pk] || { reviews: [], reports: [] };
    var q = getQueue().filter(function (item) { return item.placeKey === pk; });

    var reviews = (entry.reviews || []).slice();
    var reports = (entry.reports || []).slice();
    var pendingCount = 0;

    q.forEach(function (item) {
      pendingCount++;
      if (item.kind === 'review') {
        reviews.unshift({
          rating: item.payload.rating,
          comment: item.payload.comment,
          tags: item.payload.tags || [],
          created_at: item.createdAt,
          pending: true
        });
      } else if (item.kind === 'report') {
        reports.unshift({
          issue_type: item.payload.issueType,
          note: item.payload.note,
          status: 'open',
          created_at: item.createdAt,
          pending: true
        });
      }
    });

    var sum = 0;
    var tagCounts = Object.create(null);
    reviews.forEach(function (r) {
      sum += Number(r.rating) || 0;
      (Array.isArray(r.tags) ? r.tags : []).forEach(function (tg) {
        tagCounts[tg] = (tagCounts[tg] || 0) + 1;
      });
    });
    var topTags = Object.keys(tagCounts).sort(function (a, b) {
      return tagCounts[b] - tagCounts[a];
    }).slice(0, 3);

    return {
      placeKey: pk,
      reviewCount: reviews.length,
      avgRating: reviews.length ? Math.round((sum / reviews.length) * 10) / 10 : null,
      topTags: topTags,
      reviews: reviews.slice(0, 20),
      reports: reports.slice(0, 10),
      pendingCount: pendingCount
    };
  }

  function loadSummariesForPlaces(items, onReady) {
    if (!Array.isArray(items) || !items.length || !isOnline()) return;
    var auth = typeof window !== 'undefined' ? window.WCAuth : (root && root.WCAuth);
    if (!auth || typeof auth.getConfig !== 'function' || typeof auth.fetchPlaceSummaries !== 'function') return;
    var cfg = auth.getConfig();
    if (!cfg || !cfg.configured) return;

    var cache = getCache();
    var now = Date.now();
    var toFetch = [];
    var seen = Object.create(null);

    items.forEach(function (it) {
      if (!it || !isFinite(it.lat) || !isFinite(it.lon)) return;
      var pk = placeKeyOf(it.lat, it.lon);
      if (seen[pk] || inflightKeys[pk]) return;
      seen[pk] = true;
      var cur = cache[pk];
      if (cur && cur.fetchedAt && (now - cur.fetchedAt) < SUMMARY_TTL_MS) return;
      toFetch.push(pk);
      inflightKeys[pk] = true;
    });

    if (!toFetch.length) return;
    auth.fetchPlaceSummaries(toFetch).then(function (data) {
      var nextCache = getCache();
      var stamp = Date.now();
      toFetch.forEach(function (pk) {
        delete inflightKeys[pk];
        var bucket = (data && data[pk]) || { reviews: [], reports: [] };
        nextCache[pk] = {
          reviews: Array.isArray(bucket.reviews) ? bucket.reviews : [],
          reports: Array.isArray(bucket.reports) ? bucket.reports : [],
          fetchedAt: stamp
        };
      });
      saveCache(nextCache);
      if (typeof onReady === 'function') onReady(data);
    }).catch(function () {
      toFetch.forEach(function (pk) { delete inflightKeys[pk]; });
    });
  }

  function buildSummaryEl(place) {
    if (!place || !isFinite(place.lat) || !isFinite(place.lon) || typeof document === 'undefined') return null;
    var s = getPlaceSummary(place.lat, place.lon);
    if (!s.reviewCount && !s.reports.length && !s.pendingCount) return null;

    var wrap = document.createElement('div');
    wrap.className = 'comm-summary';

    if (s.reviewCount > 0 && s.avgRating != null) {
      var rPill = document.createElement('span');
      rPill.className = 'comm-pill comm-rating-pill';
      rPill.textContent = '★ ' + s.avgRating.toFixed(1) + ' (' + s.reviewCount + ')';
      wrap.appendChild(rPill);

      s.topTags.slice(0, 2).forEach(function (tid) {
        var tm = tagMeta(tid);
        if (!tm) return;
        var tPill = document.createElement('span');
        tPill.className = 'comm-pill comm-tag-pill';
        tPill.textContent = tm.ico + ' ' + t(tm.key);
        wrap.appendChild(tPill);
      });
    }

    s.reports.slice(0, 2).forEach(function (rep) {
      var rm = reportMeta(rep.issue_type);
      var lbl = rm ? (rm.ico + ' ' + t(rm.key)) : ('⚠️ ' + String(rep.issue_type || ''));
      var age = formatRelativeTime(rep.created_at);
      var rp = document.createElement('span');
      rp.className = 'comm-pill comm-report-pill';
      rp.textContent = lbl + (age ? ' · ' + age : '');
      wrap.appendChild(rp);
    });

    if (s.pendingCount > 0) {
      var pPill = document.createElement('span');
      pPill.className = 'comm-pill comm-pending-pill';
      pPill.textContent = '⏳ ' + s.pendingCount + ' ' + t('pendingOne');
      wrap.appendChild(pPill);
    }

    return wrap;
  }

  function appendCardButtons(container, place, onUpdated) {
    if (!container || !place || typeof document === 'undefined') return;
    var rateBtn = document.createElement('button');
    rateBtn.type = 'button';
    rateBtn.className = 'res-mini-btn';
    rateBtn.textContent = '⭐';
    rateBtn.title = t('rateBtn');
    rateBtn.setAttribute('aria-label', t('rateBtn'));
    rateBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openReviewDialog(place, onUpdated);
    });
    container.appendChild(rateBtn);

    var repBtn = document.createElement('button');
    repBtn.type = 'button';
    repBtn.className = 'res-mini-btn';
    repBtn.textContent = '🚩';
    repBtn.title = t('reportBtn');
    repBtn.setAttribute('aria-label', t('reportBtn'));
    repBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openReportDialog(place, onUpdated);
    });
    container.appendChild(repBtn);
  }

  function closeActiveDialog() {
    if (!activeDialog) return;
    var dlg = activeDialog;
    activeDialog = null;
    try { if (dlg.open && typeof dlg.close === 'function') dlg.close(); } catch (e) {}
    if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
  }

  function createDialogShell(titleText, place) {
    closeActiveDialog();
    var dlg = document.createElement('dialog');
    dlg.className = 'note-dialog comm-dialog';
    dlg.setAttribute('aria-label', titleText);
    var box = document.createElement('div');
    box.className = 'note-dialog-box';
    var h = document.createElement('h3');
    h.className = 'note-dialog-title';
    h.textContent = titleText;
    var sub = document.createElement('p');
    sub.className = 'note-dialog-place';
    sub.textContent = String(place.label || place.name || placeKeyOf(place.lat, place.lon));
    box.appendChild(h);
    box.appendChild(sub);

    if (!isOnline()) {
      var offN = document.createElement('p');
      offN.className = 'comm-notice';
      offN.textContent = '📡 ' + t('offlineNotice');
      box.appendChild(offN);
    } else if (!canSendRemote()) {
      var siN = document.createElement('p');
      siN.className = 'comm-notice';
      siN.textContent = '⏳ ' + t('signInNotice');
      box.appendChild(siN);
    }

    dlg.appendChild(box);
    dlg.addEventListener('click', function (ev) { if (ev.target === dlg) closeActiveDialog(); });
    dlg.addEventListener('close', closeActiveDialog);
    activeDialog = dlg;
    document.body.appendChild(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
    return { dlg: dlg, box: box };
  }

  function openReviewDialog(place, onSaved) {
    if (!place || !isFinite(place.lat) || !isFinite(place.lon) || typeof document === 'undefined') return;
    var shell = createDialogShell('⭐ ' + t('reviewTitle'), place);
    var box = shell.box;
    var rating = 5;
    var picked = Object.create(null);

    var starRow = document.createElement('div');
    starRow.className = 'rev-stars';
    starRow.setAttribute('role', 'group');
    starRow.setAttribute('aria-label', t('starLabel'));
    var starBtns = [];
    function paintStars() {
      starBtns.forEach(function (b, idx) {
        var on = (idx + 1) <= rating;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', (idx + 1) === rating ? 'true' : 'false');
        b.textContent = on ? '★' : '☆';
      });
    }
    for (var s = 1; s <= 5; s++) {
      (function (val) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'rev-star-btn';
        b.setAttribute('aria-label', t('starAria', { n: val }));
        b.addEventListener('click', function () {
          rating = val;
          paintStars();
        });
        starBtns.push(b);
        starRow.appendChild(b);
      })(s);
    }
    paintStars();
    box.appendChild(starRow);

    var tagHint = document.createElement('div');
    tagHint.className = 'comm-sub-label';
    tagHint.textContent = t('tagsHint');
    box.appendChild(tagHint);

    var tagRow = document.createElement('div');
    tagRow.className = 'note-tags-row';
    REVIEW_TAGS.forEach(function (tg) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sort-chip';
      b.setAttribute('aria-pressed', 'false');
      b.textContent = tg.ico + ' ' + t(tg.key);
      b.addEventListener('click', function () {
        if (picked[tg.id]) delete picked[tg.id];
        else picked[tg.id] = true;
        var on = !!picked[tg.id];
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      tagRow.appendChild(b);
    });
    box.appendChild(tagRow);

    var ta = document.createElement('textarea');
    ta.className = 'note-textarea';
    ta.rows = 3;
    ta.maxLength = 500;
    ta.placeholder = t('commentPlaceholder');
    box.appendChild(ta);

    var acts = document.createElement('div');
    acts.className = 'note-dialog-actions';
    var sendB = document.createElement('button');
    sendB.type = 'button';
    sendB.className = 'btn btn-solid';
    sendB.textContent = t('submitReview');
    sendB.addEventListener('click', function () {
      if (!rating) { toast(t('pickRating')); return; }
      sendB.disabled = true;
      var tags = REVIEW_TAGS.filter(function (tg) { return !!picked[tg.id]; }).map(function (tg) { return tg.id; });
      submitReviewWithQueue({
        lat: place.lat,
        lon: place.lon,
        placeName: place.label || place.name || '',
        rating: rating,
        tags: tags,
        comment: ta.value
      }).then(function (res) {
        toast(t(res && res.sent ? 'reviewSent' : 'reviewQueued'), res && res.sent ? 'ok' : '');
        closeActiveDialog();
        if (typeof onSaved === 'function') onSaved(res);
      });
    });
    var cancelB = document.createElement('button');
    cancelB.type = 'button';
    cancelB.className = 'btn btn-line';
    cancelB.textContent = t('cancel');
    cancelB.addEventListener('click', closeActiveDialog);
    acts.appendChild(sendB);
    acts.appendChild(cancelB);
    box.appendChild(acts);

    var summary = getPlaceSummary(place.lat, place.lon);
    if (summary.reviews.length) {
      var listWrap = document.createElement('div');
      listWrap.className = 'rev-recent';
      var lh = document.createElement('div');
      lh.className = 'comm-sub-label';
      lh.textContent = t('recentReviews') + ' (' + summary.reviewCount + ')';
      listWrap.appendChild(lh);
      var ul = document.createElement('ul');
      ul.className = 'rev-list';
      summary.reviews.slice(0, 5).forEach(function (rv) {
        var li = document.createElement('li');
        li.className = 'rev-item';
        var top = document.createElement('div');
        top.className = 'rev-item-top';
        top.textContent = '★'.repeat(Math.max(1, Math.min(5, Number(rv.rating) || 1))) + ' ' + formatRelativeTime(rv.created_at) + (rv.pending ? ' · ⏳ ' + t('pendingOne') : '');
        li.appendChild(top);
        if (Array.isArray(rv.tags) && rv.tags.length) {
          var tLine = document.createElement('div');
          tLine.className = 'rev-item-tags';
          tLine.textContent = rv.tags.map(function (id) {
            var m = tagMeta(id);
            return m ? (m.ico + ' ' + t(m.key)) : id;
          }).join(' · ');
          li.appendChild(tLine);
        }
        if (rv.comment) {
          var cLine = document.createElement('div');
          cLine.className = 'rev-item-comment';
          cLine.textContent = rv.comment;
          li.appendChild(cLine);
        }
        ul.appendChild(li);
      });
      listWrap.appendChild(ul);
      box.appendChild(listWrap);
    }
  }

  function openReportDialog(place, onSaved) {
    if (!place || !isFinite(place.lat) || !isFinite(place.lon) || typeof document === 'undefined') return;
    var shell = createDialogShell('🚩 ' + t('reportTitle'), place);
    var box = shell.box;
    var selectedType = 'closed';

    var grid = document.createElement('div');
    grid.className = 'report-types-grid';
    var typeBtns = [];
    REPORT_TYPES.forEach(function (rt) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sort-chip report-type-btn' + (rt.id === selectedType ? ' active' : '');
      b.setAttribute('aria-pressed', rt.id === selectedType ? 'true' : 'false');
      b.textContent = rt.ico + ' ' + t(rt.key);
      b.addEventListener('click', function () {
        selectedType = rt.id;
        typeBtns.forEach(function (pair) {
          var on = pair.id === selectedType;
          pair.btn.classList.toggle('active', on);
          pair.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
      typeBtns.push({ id: rt.id, btn: b });
      grid.appendChild(b);
    });
    box.appendChild(grid);

    var ta = document.createElement('textarea');
    ta.className = 'note-textarea';
    ta.rows = 2;
    ta.maxLength = 300;
    ta.placeholder = t('reportNotePlaceholder');
    box.appendChild(ta);

    var acts = document.createElement('div');
    acts.className = 'note-dialog-actions';
    var sendB = document.createElement('button');
    sendB.type = 'button';
    sendB.className = 'btn btn-solid';
    sendB.textContent = t('submitReport');
    sendB.addEventListener('click', function () {
      if (!selectedType) { toast(t('pickIssue')); return; }
      sendB.disabled = true;
      submitReportWithQueue({
        lat: place.lat,
        lon: place.lon,
        issueType: selectedType,
        note: ta.value
      }).then(function (res) {
        toast(t(res && res.sent ? 'reportSent' : 'reportQueued'), res && res.sent ? 'ok' : '');
        closeActiveDialog();
        if (typeof onSaved === 'function') onSaved(res);
      });
    });
    var cancelB = document.createElement('button');
    cancelB.type = 'button';
    cancelB.className = 'btn btn-line';
    cancelB.textContent = t('cancel');
    cancelB.addEventListener('click', closeActiveDialog);
    acts.appendChild(sendB);
    acts.appendChild(cancelB);
    box.appendChild(acts);

    var summary = getPlaceSummary(place.lat, place.lon);
    if (summary.reports.length) {
      var listWrap = document.createElement('div');
      listWrap.className = 'rev-recent';
      var lh = document.createElement('div');
      lh.className = 'comm-sub-label';
      lh.textContent = t('recentReports') + ' (' + summary.reports.length + ')';
      listWrap.appendChild(lh);
      var ul = document.createElement('ul');
      ul.className = 'rev-list';
      summary.reports.slice(0, 5).forEach(function (rep) {
        var li = document.createElement('li');
        li.className = 'rev-item';
        var rm = reportMeta(rep.issue_type);
        var top = document.createElement('div');
        top.className = 'rev-item-top';
        top.textContent = (rm ? (rm.ico + ' ' + t(rm.key)) : rep.issue_type) + ' · ' + formatRelativeTime(rep.created_at) + (rep.pending ? ' · ⏳ ' + t('pendingOne') : '');
        li.appendChild(top);
        if (rep.note) {
          var nLine = document.createElement('div');
          nLine.className = 'rev-item-comment';
          nLine.textContent = rep.note;
          li.appendChild(nLine);
        }
        ul.appendChild(li);
      });
      listWrap.appendChild(ul);
      box.appendChild(listWrap);
    }
  }

  var api = {
    QUEUE_KEY: QUEUE_KEY,
    CACHE_KEY: CACHE_KEY,
    REVIEW_TAGS: REVIEW_TAGS,
    REPORT_TYPES: REPORT_TYPES,
    init: function (config) {
      opts = config || {};
      if (typeof window !== 'undefined') {
        window.addEventListener('online', function () { flushQueue(); });
        if (window.WCAuth && typeof window.WCAuth.onAuthChange === 'function') {
          window.WCAuth.onAuthChange(function (user) {
            if (user) flushQueue();
          });
        }
      }
      flushQueue();
    },
    placeKeyOf: placeKeyOf,
    getQueue: getQueue,
    flushQueue: flushQueue,
    getPlaceSummary: getPlaceSummary,
    loadSummariesForPlaces: loadSummariesForPlaces,
    submitReview: submitReviewWithQueue,
    submitReport: submitReportWithQueue,
    buildSummaryEl: buildSummaryEl,
    appendCardButtons: appendCardButtons,
    openReviewDialog: openReviewDialog,
    openReportDialog: openReportDialog,
    onLanguageChange: function () { /* re-renders happen naturally on next dialog/card render */ }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCReviews = api;
})(typeof window !== 'undefined' ? window : globalThis);

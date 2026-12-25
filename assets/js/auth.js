/* WC gần đây – Provider-agnostic Auth & Community Sync Adapter (Supabase Auth: Passkey + Google + Apple + Magic Link) */
(function (root) {
  'use strict';

  var SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
  var CFG_STORAGE_KEY = 'wc-supabase-cfg';

  var opts = null;
  var sbPromise = null;
  var client = null;
  var clientKey = '';
  var currentUser = null;
  var passkeys = [];
  var authBusy = false;
  var authUnsub = null;
  var sectionHost = null;
  var authListeners = [];

  var LABELS = {
    vi: {
      groupTitle: '👤 Tài khoản & Đồng bộ cộng đồng',
      notConfigured: 'Chưa cấu hình máy chủ đăng nhập (Supabase). Dán URL & Anon Key bên dưới hoặc trong assets/js/auth-config.js để kích hoạt Google, Apple & Passkey.',
      cfgToggle: '⚙️ Cấu hình Supabase',
      cfgUrl: 'Supabase Project URL',
      cfgKey: 'Supabase Anon / Publishable Key',
      cfgSave: 'Lưu cấu hình',
      cfgClear: 'Xóa cấu hình',
      cfgSaved: 'Đã lưu cấu hình Supabase!',
      cfgInvalid: 'URL phải bắt đầu bằng https:// và có Anon Key.',
      offlineNote: 'Đang offline — đăng nhập & đồng bộ tạm nghỉ. Dữ liệu trên máy vẫn dùng bình thường.',
      signInHint: 'Đăng nhập 1 chạm để đồng bộ WC yêu thích, ghi chú giữa các thiết bị và sẵn sàng đóng góp cho cộng đồng.',
      btnPasskey: 'Đăng nhập bằng Passkey (Face ID / Vân tay)',
      btnGoogle: 'Tiếp tục với Google',
      btnApple: 'Tiếp tục với Apple',
      appleHint: 'Sign in with Apple cần tài khoản Apple Developer ($99/năm) để bật trên Dashboard.',
      magicLabel: 'Hoặc đăng nhập bằng link qua Email (không mật khẩu):',
      magicPlaceholder: 'you@example.com',
      magicBtn: 'Gửi link',
      magicSent: 'Đã gửi link đăng nhập vào email của bạn!',
      passkeyUnsupported: 'Trình duyệt này chưa hỗ trợ Passkey (WebAuthn).',
      signedInAs: 'Đã đăng nhập',
      syncNow: 'Đồng bộ ngay',
      syncUp: 'Tải lên',
      syncDown: 'Tải về',
      syncOk: 'Đã đồng bộ dữ liệu yêu thích & ghi chú!',
      syncErr: 'Không thể đồng bộ lúc này. Vui lòng thử lại.',
      pkTitle: 'Passkey của bạn',
      pkEmpty: 'Chưa thêm Passkey nào. Thêm để lần sau đăng nhập 1 chạm bằng Face ID / vân tay.',
      pkAdd: 'Thêm Passkey mới',
      pkAdded: 'Đã thêm Passkey thành công!',
      pkDelete: 'Xóa',
      pkDeleted: 'Đã xóa Passkey.',
      pkDefaultName: 'Thiết bị của tôi',
      signOut: 'Đăng xuất',
      signedOut: 'Đã đăng xuất.',
      authErr: 'Không thể đăng nhập. Kiểm tra cấu hình OAuth / Passkey trên Supabase.',
      loading: 'Đang xử lý…'
    },
    ja: {
      groupTitle: '👤 アカウント・コミュニティ同期',
      notConfigured: '認証サーバー（Supabase）が未設定です。下にURLとAnon Keyを入力するか、assets/js/auth-config.js に設定してください。',
      cfgToggle: '⚙️ Supabase 設定',
      cfgUrl: 'Supabase Project URL',
      cfgKey: 'Supabase Anon / Publishable Key',
      cfgSave: '設定を保存',
      cfgClear: '設定を削除',
      cfgSaved: 'Supabase 設定を保存しました！',
      cfgInvalid: 'URLは https:// で始まり、Anon Keyが必要です。',
      offlineNote: 'オフライン中です。ログイン・同期は一時停止していますが、端末内のデータは使えます。',
      signInHint: 'ワンタップでログインしてお気に入り・メモを同期し、コミュニティ機能に備えましょう。',
      btnPasskey: 'Passkey でログイン（Face ID / 指紋）',
      btnGoogle: 'Google で続ける',
      btnApple: 'Apple で続ける',
      appleHint: 'Sign in with Apple には Apple Developer アカウント（年$99）が必要です。',
      magicLabel: 'またはメールリンクでログイン（パスワード不要）:',
      magicPlaceholder: 'you@example.com',
      magicBtn: 'リンク送信',
      magicSent: 'ログインリンクをメールに送信しました！',
      passkeyUnsupported: 'このブラウザは Passkey（WebAuthn）に未対応です。',
      signedInAs: 'ログイン中',
      syncNow: '今すぐ同期',
      syncUp: 'アップロード',
      syncDown: 'ダウンロード',
      syncOk: 'お気に入り・メモを同期しました！',
      syncErr: '同期できませんでした。後ほどお試しください。',
      pkTitle: '登録済み Passkey',
      pkEmpty: 'Passkey はまだありません。追加すると次回からワンタップでログインできます。',
      pkAdd: 'Passkey を追加',
      pkAdded: 'Passkey を追加しました！',
      pkDelete: '削除',
      pkDeleted: 'Passkey を削除しました。',
      pkDefaultName: 'マイデバイス',
      signOut: 'ログアウト',
      signedOut: 'ログアウトしました。',
      authErr: 'ログインできませんでした。Supabase の設定を確認してください。',
      loading: '処理中…'
    },
    en: {
      groupTitle: '👤 Account & Community Sync',
      notConfigured: 'Auth server (Supabase) is not configured yet. Paste your URL & Anon Key below or in assets/js/auth-config.js to enable Google, Apple & Passkey.',
      cfgToggle: '⚙️ Supabase Config',
      cfgUrl: 'Supabase Project URL',
      cfgKey: 'Supabase Anon / Publishable Key',
      cfgSave: 'Save config',
      cfgClear: 'Clear config',
      cfgSaved: 'Supabase config saved!',
      cfgInvalid: 'URL must start with https:// and include an Anon Key.',
      offlineNote: 'Offline — sign-in & sync are paused. Local data continues to work.',
      signInHint: 'Sign in with one tap to sync favorite WCs & notes across devices and prepare for community features.',
      btnPasskey: 'Sign in with Passkey (Face ID / Touch ID)',
      btnGoogle: 'Continue with Google',
      btnApple: 'Continue with Apple',
      appleHint: 'Sign in with Apple requires an Apple Developer account ($99/yr) in the Supabase Dashboard.',
      magicLabel: 'Or sign in with an email magic link (passwordless):',
      magicPlaceholder: 'you@example.com',
      magicBtn: 'Send link',
      magicSent: 'Magic link sent to your email!',
      passkeyUnsupported: 'This browser does not support Passkeys (WebAuthn).',
      signedInAs: 'Signed in as',
      syncNow: 'Sync now',
      syncUp: 'Upload',
      syncDown: 'Download',
      syncOk: 'Favorites & notes synced!',
      syncErr: 'Could not sync right now. Please try again.',
      pkTitle: 'Your Passkeys',
      pkEmpty: 'No passkeys yet. Add one for 1-tap Face ID / Touch ID sign-in next time.',
      pkAdd: 'Add new Passkey',
      pkAdded: 'Passkey added!',
      pkDelete: 'Delete',
      pkDeleted: 'Passkey deleted.',
      pkDefaultName: 'My device',
      signOut: 'Sign out',
      signedOut: 'Signed out.',
      authErr: 'Sign-in failed. Check your OAuth / Passkey setup in Supabase.',
      loading: 'Working…'
    }
  };

  function t(key) {
    var lang = 'vi';
    try {
      if (opts && typeof opts.getLang === 'function') lang = opts.getLang() || 'vi';
      else if (typeof document !== 'undefined' && document.documentElement) {
        lang = document.documentElement.getAttribute('lang') || 'vi';
      }
    } catch (e) {}
    var base = String(lang).split('-')[0];
    var pack = LABELS[lang] || LABELS[base] || LABELS.en;
    return pack[key] || LABELS.en[key] || key;
  }

  function toast(msg, kind) {
    if (opts && typeof opts.toast === 'function') opts.toast(msg, kind);
    else if (typeof window !== 'undefined' && typeof window.WCToast === 'function') window.WCToast(msg, kind);
  }

  function isValidConfigUrl(url) {
    try {
      var u = new URL(String(url || '').trim());
      return u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    } catch (e) {
      return false;
    }
  }

  function getConfig() {
    var base = (typeof window !== 'undefined' && window.WCAuthConfig) || (root && root.WCAuthConfig) || {};
    var saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(CFG_STORAGE_KEY) || 'null');
    } catch (e) {}
    var url = String((saved && saved.supabaseUrl) || base.supabaseUrl || '').trim();
    var anonKey = String((saved && saved.supabaseAnonKey) || base.supabaseAnonKey || '').trim();
    var enableApple = typeof (saved && saved.enableApple) === 'boolean' ? saved.enableApple : !!base.enableApple;
    return {
      provider: 'supabase',
      supabaseUrl: url,
      supabaseAnonKey: anonKey,
      enableGoogle: base.enableGoogle !== false,
      enableApple: enableApple,
      enablePasskey: base.enablePasskey !== false,
      enableMagicLink: base.enableMagicLink !== false,
      configured: !!(url && anonKey && isValidConfigUrl(url))
    };
  }

  function saveConfig(url, anonKey) {
    var cleanUrl = String(url || '').trim().replace(/\/+$/, '');
    var cleanKey = String(anonKey || '').trim();
    if (!isValidConfigUrl(cleanUrl) || !cleanKey) return false;
    try {
      localStorage.setItem(CFG_STORAGE_KEY, JSON.stringify({ supabaseUrl: cleanUrl, supabaseAnonKey: cleanKey }));
      client = null;
      clientKey = '';
      currentUser = null;
      passkeys = [];
      return true;
    } catch (e) {
      return false;
    }
  }

  function clearConfig() {
    try { localStorage.removeItem(CFG_STORAGE_KEY); } catch (e) {}
    if (authUnsub && typeof authUnsub === 'function') {
      try { authUnsub(); } catch (e) {}
      authUnsub = null;
    }
    client = null;
    clientKey = '';
    currentUser = null;
    passkeys = [];
  }

  function supportsPasskey() {
    return typeof window !== 'undefined' &&
      typeof window.PublicKeyCredential !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      !!(navigator.credentials && typeof navigator.credentials.create === 'function');
  }

  function loadSupabaseSdk() {
    if (typeof window !== 'undefined' && window.supabase && typeof window.supabase.createClient === 'function') {
      return Promise.resolve(window.supabase);
    }
    if (sbPromise) return sbPromise;
    sbPromise = new Promise(function (resolve, reject) {
      if (typeof document === 'undefined') { reject(new Error('no-dom')); return; }
      var s = document.createElement('script');
      s.src = SUPABASE_CDN;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.onload = function () {
        if (window.supabase && typeof window.supabase.createClient === 'function') resolve(window.supabase);
        else { sbPromise = null; reject(new Error('supabase-missing')); }
      };
      s.onerror = function () { sbPromise = null; reject(new Error('supabase-load-failed')); };
      document.head.appendChild(s);
    });
    return sbPromise;
  }

  function getRedirectUrl() {
    if (typeof location === 'undefined') return '';
    return location.origin + location.pathname;
  }

  function ensureClient() {
    var c = getConfig();
    if (!c.configured) return Promise.reject(new Error('not-configured'));
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.reject(new Error('offline'));
    var key = c.supabaseUrl + '|' + c.supabaseAnonKey;
    if (client && clientKey === key) return Promise.resolve(client);
    return loadSupabaseSdk().then(function (sdk) {
      client = sdk.createClient(c.supabaseUrl, c.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
          experimental: { passkeys: true }
        }
      });
      clientKey = key;
      if (authUnsub) { try { authUnsub(); } catch (e) {} authUnsub = null; }
      var subRes = client.auth.onAuthStateChange(function (_evt, session) {
        currentUser = (session && session.user) || null;
        if (currentUser) refreshPasskeys();
        else passkeys = [];
        rerender();
        notifyAuthListeners();
      });
      if (subRes && subRes.data && subRes.data.subscription) {
        authUnsub = function () { subRes.data.subscription.unsubscribe(); };
      }
      return client.auth.getSession().then(function (res) {
        currentUser = (res && res.data && res.data.session && res.data.session.user) || null;
        if (currentUser) refreshPasskeys();
        rerender();
        notifyAuthListeners();
        return client;
      });
    });
  }

  function notifyAuthListeners() {
    authListeners.forEach(function (fn) {
      try { fn(currentUser); } catch (e) {}
    });
  }

  function refreshPasskeys() {
    if (!client || !currentUser || !client.auth || !client.auth.passkey || typeof client.auth.passkey.list !== 'function') {
      return Promise.resolve([]);
    }
    return client.auth.passkey.list().then(function (res) {
      passkeys = (res && res.data && Array.isArray(res.data)) ? res.data : (res && res.data && Array.isArray(res.data.passkeys) ? res.data.passkeys : []);
      rerender();
      return passkeys;
    }).catch(function () {
      passkeys = [];
      return [];
    });
  }

  function signInOAuth(provider) {
    authBusy = true;
    rerender();
    return ensureClient().then(function (sb) {
      return sb.auth.signInWithOAuth({
        provider: provider,
        options: { redirectTo: getRedirectUrl() }
      });
    }).then(function (res) {
      if (res && res.error) throw res.error;
      return res;
    }).catch(function (err) {
      toast((err && err.message) || t('authErr'));
      return null;
    }).then(function (res) {
      authBusy = false;
      rerender();
      return res;
    });
  }

  function signInWithPasskey() {
    if (!supportsPasskey()) {
      toast(t('passkeyUnsupported'));
      return Promise.resolve(null);
    }
    authBusy = true;
    rerender();
    return ensureClient().then(function (sb) {
      if (typeof sb.auth.signInWithPasskey === 'function') {
        return sb.auth.signInWithPasskey();
      }
      if (sb.auth.passkey && typeof sb.auth.passkey.startAuthentication === 'function') {
        return sb.auth.passkey.startAuthentication();
      }
      throw new Error('passkey-api-unavailable');
    }).then(function (res) {
      if (res && res.error) throw res.error;
      return res;
    }).catch(function (err) {
      toast((err && err.message) || t('authErr'));
      return null;
    }).then(function (res) {
      authBusy = false;
      rerender();
      return res;
    });
  }

  function registerPasskey(friendlyName) {
    if (!supportsPasskey()) {
      toast(t('passkeyUnsupported'));
      return Promise.resolve(null);
    }
    authBusy = true;
    rerender();
    return ensureClient().then(function (sb) {
      if (typeof sb.auth.registerPasskey === 'function') {
        return sb.auth.registerPasskey({ friendlyName: String(friendlyName || t('pkDefaultName')).slice(0, 48) });
      }
      if (sb.auth.passkey && typeof sb.auth.passkey.startRegistration === 'function') {
        return sb.auth.passkey.startRegistration({ friendlyName: String(friendlyName || t('pkDefaultName')).slice(0, 48) });
      }
      throw new Error('passkey-api-unavailable');
    }).then(function (res) {
      if (res && res.error) throw res.error;
      toast(t('pkAdded'), 'ok');
      return refreshPasskeys();
    }).catch(function (err) {
      toast((err && err.message) || t('authErr'));
      return null;
    }).then(function (res) {
      authBusy = false;
      rerender();
      return res;
    });
  }

  function deletePasskey(id) {
    if (!id) return Promise.resolve(false);
    return ensureClient().then(function (sb) {
      if (sb.auth.passkey && typeof sb.auth.passkey.delete === 'function') {
        return sb.auth.passkey.delete(id);
      }
      throw new Error('passkey-api-unavailable');
    }).then(function (res) {
      if (res && res.error) throw res.error;
      toast(t('pkDeleted'));
      return refreshPasskeys().then(function () { return true; });
    }).catch(function (err) {
      toast((err && err.message) || t('authErr'));
      return false;
    });
  }

  function signInMagicLink(email) {
    var clean = String(email || '').trim();
    if (!clean || clean.indexOf('@') < 1) return Promise.resolve(false);
    authBusy = true;
    rerender();
    return ensureClient().then(function (sb) {
      return sb.auth.signInWithOtp({
        email: clean,
        options: { emailRedirectTo: getRedirectUrl() }
      });
    }).then(function (res) {
      if (res && res.error) throw res.error;
      toast(t('magicSent'), 'ok');
      return true;
    }).catch(function (err) {
      toast((err && err.message) || t('authErr'));
      return false;
    }).then(function (res) {
      authBusy = false;
      rerender();
      return res;
    });
  }

  function signOut() {
    return ensureClient().then(function (sb) {
      return sb.auth.signOut();
    }).then(function () {
      currentUser = null;
      passkeys = [];
      toast(t('signedOut'));
      rerender();
    }).catch(function () {
      currentUser = null;
      passkeys = [];
      rerender();
    });
  }

  function syncUp() {
    if (!currentUser || !window.WCFavorites || typeof window.WCFavorites.buildBackupPayload !== 'function') {
      return Promise.resolve(false);
    }
    var payload = window.WCFavorites.buildBackupPayload();
    return ensureClient().then(function (sb) {
      var uid = currentUser.id;
      var favRows = (payload.favPlaces || []).map(function (p) {
        return {
          user_id: uid,
          place_key: Number(p.lat).toFixed(4) + ',' + Number(p.lon).toFixed(4),
          label: String(p.label || '').slice(0, 80),
          sub: String(p.sub || '').slice(0, 120),
          lat: Number(p.lat),
          lon: Number(p.lon)
        };
      });
      var noteRows = (payload.placeNotes || []).map(function (n) {
        return {
          user_id: uid,
          note_key: Number(n.lat).toFixed(5) + ',' + Number(n.lon).toFixed(5),
          label: String(n.label || '').slice(0, 80),
          text: String(n.text || '').slice(0, 240),
          tags: Array.isArray(n.tags) ? n.tags : [],
          lat: Number(n.lat),
          lon: Number(n.lon)
        };
      });
      var tasks = [];
      if (favRows.length) tasks.push(sb.from('user_favorites').upsert(favRows, { onConflict: 'user_id,place_key' }));
      if (noteRows.length) tasks.push(sb.from('user_notes').upsert(noteRows, { onConflict: 'user_id,note_key' }));
      return Promise.all(tasks);
    }).then(function (results) {
      var bad = (results || []).find(function (r) { return r && r.error; });
      if (bad) throw bad.error;
      toast(t('syncOk'), 'ok');
      return true;
    }).catch(function () {
      toast(t('syncErr'));
      return false;
    });
  }

  function syncDown() {
    if (!currentUser || !window.WCFavorites || typeof window.WCFavorites.importBackup !== 'function') {
      return Promise.resolve(false);
    }
    return ensureClient().then(function (sb) {
      return Promise.all([
        sb.from('user_favorites').select('label,sub,lat,lon').order('created_at', { ascending: false }).limit(20),
        sb.from('user_notes').select('label,text,tags,lat,lon,updated_at').order('updated_at', { ascending: false }).limit(100)
      ]);
    }).then(function (pair) {
      var favRes = pair[0], noteRes = pair[1];
      if (favRes && favRes.error) throw favRes.error;
      if (noteRes && noteRes.error) throw noteRes.error;
      var backup = {
        app: 'wc-gan-day',
        version: 3,
        favPlaces: ((favRes && favRes.data) || []).map(function (r) {
          return { lat: Number(r.lat), lon: Number(r.lon), label: String(r.label || ''), sub: String(r.sub || '') };
        }),
        placeNotes: ((noteRes && noteRes.data) || []).map(function (r) {
          return {
            lat: Number(r.lat),
            lon: Number(r.lon),
            label: String(r.label || ''),
            text: String(r.text || ''),
            tags: Array.isArray(r.tags) ? r.tags : [],
            updatedAt: r.updated_at ? Date.parse(r.updated_at) : Date.now()
          };
        })
      };
      var ok = window.WCFavorites.importBackup(backup);
      toast(t(ok ? 'syncOk' : 'syncErr'), ok ? 'ok' : '');
      return ok;
    }).catch(function () {
      toast(t('syncErr'));
      return false;
    });
  }

  /* Future Community API helpers (ready for wc_reviews & wc_reports tables) */
  function submitReview(review) {
    if (!currentUser || !review || !isFinite(review.lat) || !isFinite(review.lon)) return Promise.resolve(null);
    return ensureClient().then(function (sb) {
      return sb.from('wc_reviews').insert({
        user_id: currentUser.id,
        place_key: Number(review.lat).toFixed(5) + ',' + Number(review.lon).toFixed(5),
        place_name: String(review.placeName || '').slice(0, 100),
        lat: Number(review.lat),
        lon: Number(review.lon),
        rating: Math.max(1, Math.min(5, Math.round(Number(review.rating) || 5))),
        comment: String(review.comment || '').trim().slice(0, 500),
        tags: Array.isArray(review.tags) ? review.tags.slice(0, 8) : []
      });
    }).then(function (res) {
      if (res && res.error) throw res.error;
      return res;
    });
  }

  function listReviews(placeKey) {
    return ensureClient().then(function (sb) {
      return sb.from('wc_reviews')
        .select('id,rating,comment,tags,created_at,place_name')
        .eq('place_key', String(placeKey || ''))
        .order('created_at', { ascending: false })
        .limit(20);
    }).then(function (res) {
      if (res && res.error) throw res.error;
      return (res && res.data) || [];
    });
  }

  function submitReport(report) {
    if (!currentUser || !report || !isFinite(report.lat) || !isFinite(report.lon)) return Promise.resolve(null);
    return ensureClient().then(function (sb) {
      return sb.from('wc_reports').insert({
        user_id: currentUser.id,
        place_key: Number(report.lat).toFixed(5) + ',' + Number(report.lon).toFixed(5),
        lat: Number(report.lat),
        lon: Number(report.lon),
        issue_type: String(report.issueType || 'other').slice(0, 32),
        note: String(report.note || '').trim().slice(0, 300)
      });
    }).then(function (res) {
      if (res && res.error) throw res.error;
      return res;
    });
  }

  function listReports(placeKey) {
    return ensureClient().then(function (sb) {
      return sb.from('wc_reports')
        .select('id,issue_type,note,status,created_at')
        .eq('place_key', String(placeKey || ''))
        .order('created_at', { ascending: false })
        .limit(20);
    }).then(function (res) {
      if (res && res.error) throw res.error;
      return (res && res.data) || [];
    });
  }

  function fetchPlaceSummaries(placeKeys) {
    var keys = Array.isArray(placeKeys) ? placeKeys.filter(Boolean).slice(0, 60) : [];
    if (!keys.length) return Promise.resolve({});
    return ensureClient().then(function (sb) {
      return Promise.all([
        sb.from('wc_reviews')
          .select('place_key,rating,tags,comment,created_at')
          .in('place_key', keys)
          .order('created_at', { ascending: false })
          .limit(300),
        sb.from('wc_reports')
          .select('place_key,issue_type,note,status,created_at')
          .in('place_key', keys)
          .order('created_at', { ascending: false })
          .limit(200)
      ]);
    }).then(function (pair) {
      var revRes = pair[0], repRes = pair[1];
      if (revRes && revRes.error) throw revRes.error;
      if (repRes && repRes.error) throw repRes.error;
      var out = {};
      keys.forEach(function (k) {
        out[k] = { reviews: [], reports: [] };
      });
      ((revRes && revRes.data) || []).forEach(function (r) {
        if (!out[r.place_key]) out[r.place_key] = { reviews: [], reports: [] };
        out[r.place_key].reviews.push(r);
      });
      ((repRes && repRes.data) || []).forEach(function (r) {
        if (!out[r.place_key]) out[r.place_key] = { reviews: [], reports: [] };
        out[r.place_key].reports.push(r);
      });
      return out;
    });
  }

  function onAuthChange(fn) {
    if (typeof fn !== 'function') return function () {};
    authListeners.push(fn);
    return function () {
      authListeners = authListeners.filter(function (f) { return f !== fn; });
    };
  }

  function rerender() {
    if (sectionHost) renderAccountSection(sectionHost, opts);
  }

  function renderConfigEditor(parent, cfg) {
    var det = document.createElement('details');
    det.className = 'auth-cfg-fold';
    if (!cfg.configured) det.open = false;
    var sum = document.createElement('summary');
    sum.textContent = t('cfgToggle');
    det.appendChild(sum);

    var form = document.createElement('div');
    form.className = 'auth-cfg-body';

    var lblU = document.createElement('label');
    lblU.textContent = t('cfgUrl');
    var inU = document.createElement('input');
    inU.type = 'url';
    inU.className = 'auth-input';
    inU.placeholder = 'https://xxxxx.supabase.co';
    inU.value = cfg.supabaseUrl || '';

    var lblK = document.createElement('label');
    lblK.textContent = t('cfgKey');
    var inK = document.createElement('input');
    inK.type = 'password';
    inK.className = 'auth-input';
    inK.placeholder = 'sb_publishable_... / eyJ...';
    inK.value = cfg.supabaseAnonKey || '';

    var row = document.createElement('div');
    row.className = 'p-reset-row';
    var saveB = document.createElement('button');
    saveB.type = 'button';
    saveB.className = 'btn btn-solid';
    saveB.textContent = t('cfgSave');
    saveB.addEventListener('click', function () {
      if (saveConfig(inU.value, inK.value)) {
        toast(t('cfgSaved'), 'ok');
        ensureClient().catch(function () {});
        rerender();
      } else {
        toast(t('cfgInvalid'));
      }
    });
    row.appendChild(saveB);

    if (cfg.configured) {
      var clrB = document.createElement('button');
      clrB.type = 'button';
      clrB.className = 'btn btn-line p-danger';
      clrB.textContent = t('cfgClear');
      clrB.addEventListener('click', function () {
        clearConfig();
        rerender();
      });
      row.appendChild(clrB);
    }

    form.appendChild(lblU);
    form.appendChild(inU);
    form.appendChild(lblK);
    form.appendChild(inK);
    form.appendChild(row);
    det.appendChild(form);
    parent.appendChild(det);
  }

  function renderAccountSection(container, config) {
    if (!container) return;
    if (config) opts = config;
    sectionHost = container;
    container.textContent = '';

    var cfg = getConfig();
    var isOff = typeof navigator !== 'undefined' && navigator.onLine === false;

    var card = document.createElement('div');
    card.className = 'personal-sec auth-card';

    if (isOff) {
      var offP = document.createElement('p');
      offP.className = 'p-empty';
      offP.textContent = '📡 ' + t('offlineNote');
      card.appendChild(offP);
    }

    if (!cfg.configured) {
      var nc = document.createElement('p');
      nc.className = 'p-empty';
      nc.textContent = t('notConfigured');
      card.appendChild(nc);
      renderConfigEditor(card, cfg);
      container.appendChild(card);
      return;
    }

    if (currentUser) {
      var uRow = document.createElement('div');
      uRow.className = 'auth-user-row';
      var uMeta = document.createElement('div');
      uMeta.className = 'auth-user-meta';
      var uTitle = document.createElement('strong');
      uTitle.textContent = t('signedInAs');
      var uEmail = document.createElement('span');
      uEmail.textContent = currentUser.email || (currentUser.user_metadata && currentUser.user_metadata.full_name) || currentUser.id.slice(0, 8);
      uMeta.appendChild(uTitle);
      uMeta.appendChild(uEmail);
      var outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.className = 'btn btn-line p-danger';
      outBtn.textContent = t('signOut');
      outBtn.addEventListener('click', signOut);
      uRow.appendChild(uMeta);
      uRow.appendChild(outBtn);
      card.appendChild(uRow);

      var syncRow = document.createElement('div');
      syncRow.className = 'p-reset-row';
      var upB = document.createElement('button');
      upB.type = 'button';
      upB.className = 'btn btn-solid';
      upB.textContent = '☁️⬆ ' + t('syncUp');
      upB.disabled = isOff;
      upB.addEventListener('click', syncUp);
      var dnB = document.createElement('button');
      dnB.type = 'button';
      dnB.className = 'btn btn-line';
      dnB.textContent = '☁️⬇ ' + t('syncDown');
      dnB.disabled = isOff;
      dnB.addEventListener('click', syncDown);
      syncRow.appendChild(upB);
      syncRow.appendChild(dnB);
      card.appendChild(syncRow);

      if (cfg.enablePasskey && supportsPasskey()) {
        var pkSec = document.createElement('div');
        pkSec.className = 'auth-pk-sec';
        var pkH = document.createElement('h4');
        pkH.textContent = '🔑 ' + t('pkTitle');
        pkSec.appendChild(pkH);
        if (!passkeys.length) {
          var pe = document.createElement('p');
          pe.className = 'p-empty';
          pe.textContent = t('pkEmpty');
          pkSec.appendChild(pe);
        } else {
          var ul = document.createElement('ul');
          ul.className = 'auth-pk-list';
          passkeys.forEach(function (pk) {
            var li = document.createElement('li');
            var sp = document.createElement('span');
            sp.textContent = '🔑 ' + (pk.friendly_name || pk.name || t('pkDefaultName'));
            var rm = document.createElement('button');
            rm.type = 'button';
            rm.className = 'p-mini-btn';
            rm.textContent = t('pkDelete');
            rm.addEventListener('click', function () { deletePasskey(pk.id); });
            li.appendChild(sp);
            li.appendChild(rm);
            ul.appendChild(li);
          });
          pkSec.appendChild(ul);
        }
        var addPk = document.createElement('button');
        addPk.type = 'button';
        addPk.className = 'btn btn-line auth-btn-passkey';
        addPk.textContent = '➕ ' + t('pkAdd');
        addPk.disabled = authBusy || isOff;
        addPk.addEventListener('click', function () { registerPasskey(t('pkDefaultName')); });
        pkSec.appendChild(addPk);
        card.appendChild(pkSec);
      }

      renderConfigEditor(card, cfg);
      container.appendChild(card);
      return;
    }

    var hint = document.createElement('p');
    hint.className = 'p-empty';
    hint.textContent = t('signInHint');
    card.appendChild(hint);

    var btns = document.createElement('div');
    btns.className = 'auth-btn-stack';

    if (cfg.enablePasskey) {
      var bPk = document.createElement('button');
      bPk.type = 'button';
      bPk.className = 'btn auth-btn auth-btn-passkey';
      bPk.textContent = '🔑 ' + (authBusy ? t('loading') : t('btnPasskey'));
      bPk.disabled = authBusy || isOff || !supportsPasskey();
      bPk.addEventListener('click', signInWithPasskey);
      btns.appendChild(bPk);
    }
    if (cfg.enableGoogle) {
      var bG = document.createElement('button');
      bG.type = 'button';
      bG.className = 'btn auth-btn auth-btn-google';
      bG.textContent = 'G  ' + t('btnGoogle');
      bG.disabled = authBusy || isOff;
      bG.addEventListener('click', function () { signInOAuth('google'); });
      btns.appendChild(bG);
    }
    var bA = document.createElement('button');
    bA.type = 'button';
    bA.className = 'btn auth-btn auth-btn-apple';
    bA.textContent = '  ' + t('btnApple');
    bA.disabled = authBusy || isOff || !cfg.enableApple;
    bA.addEventListener('click', function () {
      if (!cfg.enableApple) { toast(t('appleHint')); return; }
      signInOAuth('apple');
    });
    btns.appendChild(bA);
    card.appendChild(btns);

    if (!cfg.enableApple) {
      var ah = document.createElement('p');
      ah.className = 'auth-apple-note';
      ah.textContent = t('appleHint');
      card.appendChild(ah);
    }

    if (cfg.enableMagicLink) {
      var ml = document.createElement('div');
      ml.className = 'auth-magic-sec';
      var mLbl = document.createElement('label');
      mLbl.className = 'p-empty';
      mLbl.textContent = t('magicLabel');
      var mRow = document.createElement('div');
      mRow.className = 'qr-paste-row';
      var mIn = document.createElement('input');
      mIn.type = 'email';
      mIn.className = 'auth-input';
      mIn.placeholder = t('magicPlaceholder');
      var mBtn = document.createElement('button');
      mBtn.type = 'button';
      mBtn.className = 'btn btn-line';
      mBtn.textContent = t('magicBtn');
      mBtn.disabled = authBusy || isOff;
      mBtn.addEventListener('click', function () { signInMagicLink(mIn.value); });
      mRow.appendChild(mIn);
      mRow.appendChild(mBtn);
      ml.appendChild(mLbl);
      ml.appendChild(mRow);
      card.appendChild(ml);
    }

    renderConfigEditor(card, cfg);
    container.appendChild(card);
  }

  var api = {
    CFG_STORAGE_KEY: CFG_STORAGE_KEY,
    init: function (config) {
      opts = config || {};
      var c = getConfig();
      if (c.configured && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        ensureClient().catch(function () {});
      }
    },
    getConfig: getConfig,
    saveConfig: saveConfig,
    clearConfig: clearConfig,
    supportsPasskey: supportsPasskey,
    getUser: function () { return currentUser; },
    getGroupLabel: function () { return t('groupTitle'); },
    signInOAuth: signInOAuth,
    signInWithPasskey: signInWithPasskey,
    registerPasskey: registerPasskey,
    deletePasskey: deletePasskey,
    signInMagicLink: signInMagicLink,
    signOut: signOut,
    syncUp: syncUp,
    syncDown: syncDown,
    submitReview: submitReview,
    listReviews: listReviews,
    submitReport: submitReport,
    listReports: listReports,
    fetchPlaceSummaries: fetchPlaceSummaries,
    onAuthChange: onAuthChange,
    renderAccountSection: renderAccountSection,
    onLanguageChange: rerender
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCAuth = api;
})(typeof window !== 'undefined' ? window : globalThis);

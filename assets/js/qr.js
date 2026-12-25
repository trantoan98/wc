/* Pure-JS Offline QR Code Encoder (ISO/IEC 18004, byte mode, ECC-L, versions 1–20) + WC Share Payload Codec */
/* global TextEncoder, TextDecoder, btoa, atob, Buffer */
(function (root) {
  'use strict';

  /* GF(256) with primitive polynomial 0x11d */
  var EXP = new Uint8Array(512);
  var LOG = new Uint8Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gfMul(a, b) {
    return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(deg) {
    var g = [1];
    for (var i = 0; i < deg; i++) {
      var next = new Array(g.length + 1).fill(0);
      for (var j = 0; j < g.length; j++) {
        next[j] ^= g[j];
        next[j + 1] ^= gfMul(g[j], EXP[i]);
      }
      g = next;
    }
    return g;
  }

  function rsRemainder(data, ecLen) {
    var gen = rsGenerator(ecLen);
    var res = new Uint8Array(ecLen);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res[0];
      for (var j = 0; j < ecLen - 1; j++) res[j] = res[j + 1];
      res[ecLen - 1] = 0;
      if (factor !== 0) {
        for (var k = 0; k < ecLen; k++) res[k] ^= gfMul(gen[k + 1], factor);
      }
    }
    return res;
  }

  /* ECC Level L table for versions 1..20: [ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] */
  var VER_TABLE_L = [
    null,
    [7, 1, 19, 0, 0],
    [10, 1, 34, 0, 0],
    [15, 1, 55, 0, 0],
    [20, 1, 80, 0, 0],
    [26, 1, 108, 0, 0],
    [18, 2, 68, 0, 0],
    [20, 2, 78, 0, 0],
    [24, 2, 97, 0, 0],
    [30, 2, 116, 0, 0],
    [18, 2, 68, 2, 69],
    [20, 4, 81, 0, 0],
    [24, 2, 92, 2, 93],
    [26, 4, 107, 0, 0],
    [30, 3, 115, 1, 116],
    [22, 5, 87, 1, 88],
    [24, 5, 98, 1, 99],
    [28, 1, 107, 5, 108],
    [30, 5, 120, 1, 121],
    [28, 3, 113, 4, 114],
    [28, 3, 107, 5, 108]
  ];

  var ALIGN_POS = [
    null,
    [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66],
    [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78],
    [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90]
  ];

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(String(str)));
    var enc = unescape(encodeURIComponent(String(str)));
    var out = [];
    for (var i = 0; i < enc.length; i++) out.push(enc.charCodeAt(i));
    return out;
  }

  function dataCapBytes(ver) {
    var t = VER_TABLE_L[ver];
    return t[1] * t[2] + t[3] * t[4];
  }

  function chooseVersion(byteLen) {
    for (var v = 1; v <= 20; v++) {
      var lenBits = v < 10 ? 8 : 16;
      var totalBits = 4 + lenBits + byteLen * 8;
      if (Math.ceil(totalBits / 8) <= dataCapBytes(v)) return v;
    }
    return -1;
  }

  function buildCodewords(bytes, ver) {
    var cap = dataCapBytes(ver);
    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    pushBits(4, 4); // byte mode indicator
    pushBits(bytes.length, ver < 10 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    var term = Math.min(4, cap * 8 - bits.length);
    for (var t = 0; t < term; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    var data = [];
    for (var b = 0; b < bits.length; b += 8) {
      var v = 0;
      for (var k = 0; k < 8; k++) v = (v << 1) | bits[b + k];
      data.push(v);
    }
    var pad = [0xec, 0x11], pi = 0;
    while (data.length < cap) { data.push(pad[pi & 1]); pi++; }

    var spec = VER_TABLE_L[ver];
    var ecLen = spec[0], g1c = spec[1], g1d = spec[2], g2c = spec[3], g2d = spec[4];
    var dataBlocks = [], ecBlocks = [], off = 0;
    for (var b1 = 0; b1 < g1c; b1++) {
      var d1 = data.slice(off, off + g1d); off += g1d;
      dataBlocks.push(d1);
      ecBlocks.push(rsRemainder(d1, ecLen));
    }
    for (var b2 = 0; b2 < g2c; b2++) {
      var d2 = data.slice(off, off + g2d); off += g2d;
      dataBlocks.push(d2);
      ecBlocks.push(rsRemainder(d2, ecLen));
    }
    var out = [];
    var maxD = Math.max(g1d, g2d);
    for (var di = 0; di < maxD; di++) {
      for (var j = 0; j < dataBlocks.length; j++) {
        if (di < dataBlocks[j].length) out.push(dataBlocks[j][di]);
      }
    }
    for (var ei = 0; ei < ecLen; ei++) {
      for (var m = 0; m < ecBlocks.length; m++) out.push(ecBlocks[m][ei]);
    }
    return out;
  }

  function bchFormat(ecBits, mask) {
    var d = (ecBits << 3) | mask;
    var r = d << 10;
    for (var i = 4; i >= 0; i--) {
      if ((r >>> (i + 10)) & 1) r ^= 0x537 << i;
    }
    return ((d << 10) | r) ^ 0x5412;
  }

  function bchVersion(ver) {
    var r = ver << 12;
    for (var i = 5; i >= 0; i--) {
      if ((r >>> (i + 12)) & 1) r ^= 0x1f25 << i;
    }
    return (ver << 12) | r;
  }

  function maskFn(id, r, c) {
    switch (id) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  }

  function makeMatrix(size) {
    var m = new Array(size);
    for (var r = 0; r < size; r++) m[r] = new Int8Array(size);
    return m;
  }

  function drawFinder(m, isFunc, r0, c0) {
    var sz = m.length;
    for (var dr = -1; dr <= 7; dr++) {
      for (var dc = -1; dc <= 7; dc++) {
        var r = r0 + dr, c = c0 + dc;
        if (r < 0 || r >= sz || c < 0 || c >= sz) continue;
        var inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        var dark = inOuter && (
          dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
        );
        m[r][c] = dark ? 1 : 0;
        isFunc[r][c] = 1;
      }
    }
  }

  function drawAlignment(m, isFunc, rc, cc) {
    for (var dr = -2; dr <= 2; dr++) {
      for (var dc = -2; dc <= 2; dc++) {
        var dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
        m[rc + dr][cc + dc] = dark ? 1 : 0;
        isFunc[rc + dr][cc + dc] = 1;
      }
    }
  }

  function penaltyScore(m) {
    var n = m.length, score = 0;
    var r, c, run, last, v;
    // Rule 1: adjacent same-color modules
    for (r = 0; r < n; r++) {
      run = 1; last = m[r][0];
      for (c = 1; c < n; c++) {
        v = m[r][c];
        if (v === last) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
        else { run = 1; last = v; }
      }
    }
    for (c = 0; c < n; c++) {
      run = 1; last = m[0][c];
      for (r = 1; r < n; r++) {
        v = m[r][c];
        if (v === last) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
        else { run = 1; last = v; }
      }
    }
    // Rule 2: 2x2 blocks
    for (r = 0; r < n - 1; r++) {
      for (c = 0; c < n - 1; c++) {
        v = m[r][c];
        if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
      }
    }
    // Rule 4: dark ratio balance
    var dark = 0;
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (m[r][c]) dark++;
    var pct = (dark * 100) / (n * n);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  function drawFormatBits(m, mask) {
    var n = m.length;
    var bits = bchFormat(1, mask); // ECC L = 01
    for (var i = 0; i <= 5; i++) m[8][i] = (bits >>> i) & 1;
    m[8][7] = (bits >>> 6) & 1;
    m[8][8] = (bits >>> 7) & 1;
    m[7][8] = (bits >>> 8) & 1;
    for (var j = 9; j <= 14; j++) m[14 - j][8] = (bits >>> j) & 1;
    for (var k = 0; k <= 7; k++) m[n - 1 - k][8] = (bits >>> k) & 1;
    for (var t = 8; t <= 14; t++) m[8][n - 15 + t] = (bits >>> t) & 1;
    m[n - 8][8] = 1; // dark module
  }

  function encodeMatrix(text) {
    var bytes = utf8Bytes(text);
    var ver = chooseVersion(bytes.length);
    if (ver < 1) return null;
    var size = ver * 4 + 17;
    var base = makeMatrix(size);
    var isFunc = makeMatrix(size);

    drawFinder(base, isFunc, 0, 0);
    drawFinder(base, isFunc, 0, size - 7);
    drawFinder(base, isFunc, size - 7, 0);

    for (var i = 8; i < size - 8; i++) {
      base[6][i] = (i % 2 === 0) ? 1 : 0; isFunc[6][i] = 1;
      base[i][6] = (i % 2 === 0) ? 1 : 0; isFunc[i][6] = 1;
    }

    var ap = ALIGN_POS[ver] || [];
    for (var ai = 0; ai < ap.length; ai++) {
      for (var aj = 0; aj < ap.length; aj++) {
        var isCorner = (ai === 0 && aj === 0) ||
          (ai === 0 && aj === ap.length - 1) ||
          (ai === ap.length - 1 && aj === 0);
        if (!isCorner) drawAlignment(base, isFunc, ap[ai], ap[aj]);
      }
    }

    // Reserve format areas
    for (var fi = 0; fi <= 8; fi++) {
      isFunc[8][fi] = 1; isFunc[fi][8] = 1;
    }
    for (var fj = 0; fj < 8; fj++) {
      isFunc[8][size - 1 - fj] = 1; isFunc[size - 1 - fj][8] = 1;
    }
    base[size - 8][8] = 1; isFunc[size - 8][8] = 1;

    // Version info for v >= 7
    if (ver >= 7) {
      var vBits = bchVersion(ver);
      for (var vi = 0; vi < 18; vi++) {
        var bit = (vBits >>> vi) & 1;
        var a = Math.floor(vi / 3), b = (vi % 3) + size - 11;
        base[a][b] = bit; isFunc[a][b] = 1;
        base[b][a] = bit; isFunc[b][a] = 1;
      }
    }

    // Place data + ECC codewords in zigzag order
    var codewords = buildCodewords(bytes, ver);
    var bitIdx = 0, totalBits = codewords.length * 8;
    var up = true;
    for (var col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col = 5;
      for (var step = 0; step < size; step++) {
        var row = up ? (size - 1 - step) : step;
        for (var dx = 0; dx < 2; dx++) {
          var cc = col - dx;
          if (isFunc[row][cc]) continue;
          var db = 0;
          if (bitIdx < totalBits) {
            db = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          base[row][cc] = db;
        }
      }
      up = !up;
    }

    // Pick lowest-penalty mask
    var bestMask = 0, bestScore = Infinity, bestM = null;
    for (var mask = 0; mask < 8; mask++) {
      var cand = makeMatrix(size);
      for (var r = 0; r < size; r++) {
        for (var c = 0; c < size; c++) {
          cand[r][c] = isFunc[r][c] ? base[r][c] : (base[r][c] ^ (maskFn(mask, r, c) ? 1 : 0));
        }
      }
      drawFormatBits(cand, mask);
      var sc = penaltyScore(cand);
      if (sc < bestScore) { bestScore = sc; bestMask = mask; bestM = cand; }
    }

    return { version: ver, size: size, mask: bestMask, modules: bestM };
  }

  function renderCanvas(canvas, text, options) {
    var qr = encodeMatrix(text);
    if (!qr || !canvas || typeof canvas.getContext !== 'function') return null;
    var opt = options || {};
    var margin = opt.margin != null ? opt.margin : 4;
    var targetPx = opt.size || 260;
    var total = qr.size + margin * 2;
    var scale = Math.max(2, Math.floor(targetPx / total));
    var px = total * scale;
    canvas.width = px;
    canvas.height = px;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = opt.bg || '#ffffff';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = opt.fg || '#000000';
    for (var r = 0; r < qr.size; r++) {
      for (var c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          ctx.fillRect((c + margin) * scale, (r + margin) * scale, scale, scale);
        }
      }
    }
    return qr;
  }

  /* Compact UTF-8 safe base64url codec for WC favorites & settings QR sharing */
  var QR_PREFIX = 'WC1:';

  function bytesToBase64Url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    var b64 = (typeof btoa === 'function')
      ? btoa(bin)
      : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function base64UrlToBytes(b64url) {
    var b64 = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    if (typeof atob === 'function') {
      var bin = atob(b64);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  function encodeSharePayload(backupObj) {
    if (!backupObj || typeof backupObj !== 'object') return null;
    // Ultra-compact keys so lots of favorites/notes fit in a crisp, easily scannable QR code
    var compact = { a: 'wc', v: 1 };
    if (backupObj.theme && backupObj.theme !== 'auto') compact.t = backupObj.theme;
    if (backupObj.lang && backupObj.lang !== 'auto') compact.l = backupObj.lang;
    if (backupObj.voiceLang) compact.vl = backupObj.voiceLang;
    if (backupObj.a11y) {
      compact.ac = [
        backupObj.a11y.fontPercent || 100,
        backupObj.a11y.highContrast ? 1 : 0
      ];
    }
    if (Array.isArray(backupObj.favPlaces) && backupObj.favPlaces.length) {
      compact.f = backupObj.favPlaces.slice(0, 15).map(function (p) {
        return [Number(p.lat.toFixed(5)), Number(p.lon.toFixed(5)), String(p.label || '').slice(0, 40)];
      });
    }
    if (Array.isArray(backupObj.placeNotes) && backupObj.placeNotes.length) {
      compact.n = backupObj.placeNotes.slice(0, 12).map(function (n) {
        return [
          Number(n.lat.toFixed(5)),
          Number(n.lon.toFixed(5)),
          String(n.label || '').slice(0, 32),
          String(n.text || '').slice(0, 80),
          Array.isArray(n.tags) ? n.tags.slice(0, 6) : []
        ];
      });
    }
    if (Array.isArray(backupObj.favPhrases) && backupObj.favPhrases.length) {
      compact.p = backupObj.favPhrases.slice(0, 20);
    }
    var raw = JSON.stringify(compact);
    var encoded = QR_PREFIX + bytesToBase64Url(utf8Bytes(raw));
    var byteLen = utf8Bytes(encoded).length;
    var ver = chooseVersion(byteLen);
    return { text: encoded, bytes: byteLen, version: ver, fits: ver >= 1 };
  }

  function decodeSharePayload(str) {
    var s = String(str || '').trim();
    if (!s || s.indexOf(QR_PREFIX) !== 0) return null;
    try {
      var bytes = base64UrlToBytes(s.slice(QR_PREFIX.length));
      var jsonStr = (typeof TextDecoder !== 'undefined')
        ? new TextDecoder().decode(bytes)
        : decodeURIComponent(escape(Array.from(bytes).map(function (b) { return String.fromCharCode(b); }).join('')));
      var c = JSON.parse(jsonStr);
      if (!c || c.a !== 'wc') return null;
      var out = { app: 'wc-gan-day', version: 3 };
      if (c.t === 'light' || c.t === 'dark' || c.t === 'auto') out.theme = c.t;
      if (c.l) out.lang = String(c.l);
      if (c.vl) out.voiceLang = String(c.vl);
      if (Array.isArray(c.ac)) {
        out.a11y = { fontPercent: Number(c.ac[0]) || 100, highContrast: !!c.ac[1] };
      }
      if (Array.isArray(c.f)) {
        out.favPlaces = c.f.filter(function (x) { return Array.isArray(x) && isFinite(x[0]) && isFinite(x[1]); })
          .map(function (x) { return { lat: Number(x[0]), lon: Number(x[1]), label: String(x[2] || ''), sub: '' }; });
      }
      if (Array.isArray(c.n)) {
        out.placeNotes = c.n.filter(function (x) { return Array.isArray(x) && isFinite(x[0]) && isFinite(x[1]); })
          .map(function (x) {
            return {
              lat: Number(x[0]),
              lon: Number(x[1]),
              label: String(x[2] || ''),
              text: String(x[3] || ''),
              tags: Array.isArray(x[4]) ? x[4] : []
            };
          });
      }
      if (Array.isArray(c.p)) out.favPhrases = c.p.slice(0, 50);
      return out;
    } catch (e) {
      return null;
    }
  }

  var api = {
    QR_PREFIX: QR_PREFIX,
    encodeMatrix: encodeMatrix,
    renderCanvas: renderCanvas,
    encodeSharePayload: encodeSharePayload,
    decodeSharePayload: decodeSharePayload
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WCQr = api;
})(typeof window !== 'undefined' ? window : globalThis);

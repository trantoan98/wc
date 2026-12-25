import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const ROOT = path.resolve(import.meta.dirname, '..');
const LANGS = ['vi', 'ja', 'en', 'zh', 'ko', 'fil', 'ne', 'id', 'my', 'pt-BR'];
const JS_FILES = [
  'assets/js/favorites.js',
  'assets/js/speech.js',
  'assets/js/prefectures.js',
  'assets/js/weather.js',
  'assets/js/jp-addr.js',
  'assets/js/camera.js',
  'assets/js/locate.js',
  'assets/js/hours.js',
  'assets/js/stations.js',
  'assets/js/geocode.js',
  'assets/js/providers.js',
  'assets/js/voice-nav.js',
  'assets/js/nearby.js',
  'assets/js/maps.js',
  'assets/js/emergency.js',
  'assets/js/station-floors.js',
  'assets/js/disaster.js',
  'assets/js/app.js',
  'sw.js'
];

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}\n      ${err.message}`);
    process.exitCode = 1;
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}\n      ${err.message}`);
    process.exitCode = 1;
  }
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}
function exists(rel) {
  return fs.existsSync(path.join(ROOT, rel));
}
function readJson(rel) {
  return JSON.parse(read(rel));
}

// 1. JS syntax checks
test('All JS modules and sw.js pass node --check', () => {
  for (const rel of JS_FILES) {
    assert.ok(exists(rel), `Missing JS file: ${rel}`);
    execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
  }
});

// 2. Old monolithic root files removed & new structure exists
test('Modular directory structure matches spec and obsolete files removed', () => {
  for (const old of ['map.css', 'map.js', 'phrases.js', 'personal.css', 'personal.js', 'weather.js', 'icon-192.png', 'icon-512.png', 'og-image.png']) {
    assert.ok(!exists(old), `Obsolete root file still exists: ${old}`);
  }
  for (const req of ['index.html', 'manifest.json', 'sw.js', 'assets/css/style.css', 'data/locations.json', 'data/index.json', 'data/stations.json']) {
    assert.ok(exists(req), `Missing required file: ${req}`);
  }
  const htmlSize = fs.statSync(path.join(ROOT, 'index.html')).size;
  assert.ok(htmlSize < 48000, `index.html should be lean (<48KB), got ${htmlSize} bytes`);
});

// 3. manifest.json references valid assets
test('manifest.json icons and shortcut icons exist', () => {
  const m = readJson('manifest.json');
  assert.ok(Array.isArray(m.icons) && m.icons.length >= 3);
  for (const ic of m.icons) assert.ok(exists(ic.src), `Missing manifest icon: ${ic.src}`);
  for (const sc of m.shortcuts || []) {
    for (const ic of sc.icons || []) assert.ok(exists(ic.src), `Missing shortcut icon: ${ic.src}`);
  }
});

// 4. sw.js CORE & CORE_DATA files exist and cleanup is scoped to wc-*
test('sw.js CORE/CORE_DATA exist and cache cleanup is scoped to wc-*', () => {
  const sw = read('sw.js');
  assert.match(sw, /const\s+VERSION\s*=\s*'wc-v\d+'/);
  assert.match(sw, /startsWith\('wc-'\)/);
  assert.match(sw, /staleWhileRevalidate/);
  const arrays = [...sw.matchAll(/const\s+(CORE|CORE_DATA)\s*=\s*\[([\s\S]*?)\];/g)];
  assert.equal(arrays.length, 2, 'Expected CORE and CORE_DATA arrays in sw.js');
  for (const match of arrays) {
    const items = [...match[2].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const it of items) {
      if (it === './') continue;
      assert.ok(exists(it), `Missing sw.js ${match[1]} entry: ${it}`);
    }
    if (match[1] === 'CORE') {
      assert.ok(items.includes('assets/css/style.css'));
      assert.ok(items.includes('assets/js/app.js'));
      assert.ok(items.includes('assets/icons/icon-192.png'));
    }
  }
});

// 5. index.html local href/src references & script load order
test('index.html local links/scripts exist and scripts are ordered correctly', () => {
  const html = read('index.html');
  for (const m of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    const val = m[1];
    if (/^(?:https?:|#|mailto:|tel:|data:)/.test(val)) continue;
    const localPath = val.split('#')[0];
    assert.ok(exists(localPath), `Missing local reference in index.html: ${val}`);
  }
  const scripts = [...html.matchAll(/<script\s+defer\s+src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  assert.deepEqual(scripts, [
    'assets/js/a11y.js',
    'assets/js/offline-map.js',
    'assets/js/share-target.js',
    'assets/js/voice-search.js',
    'assets/js/addr-autoclear.js',
    'assets/js/qr.js',
    'assets/js/auth-config.js',
    'assets/js/auth.js',
    'assets/js/reviews.js',
    'assets/js/favorites.js',
    'assets/js/speech.js',
    'assets/js/prefectures.js',
    'assets/js/weather.js',
    'assets/js/jp-addr.js',
    'assets/js/camera.js',
    'assets/js/locate.js',
    'assets/js/hours.js',
    'assets/js/stations.js',
    'assets/js/geocode.js',
    'assets/js/providers.js',
    'assets/js/voice-nav.js',
    'assets/js/nearby.js',
    'assets/js/maps.js',
    'assets/js/emergency.js',
    'assets/js/station-floors.js',
    'assets/js/disaster.js',
    'assets/js/app.js'
  ]);
  assert.match(html, /id="loading-bar"/);
  assert.match(html, /id="quick-stations"/);
  assert.match(html, /id="nearby-hub"/);
  assert.match(html, /class="thumb-nav"/);
  assert.match(html, /id="offline"\s+class="banner offline"/);
  assert.match(html, /id="weather"/);
  assert.match(html, /id="cam-sheet"/);
  assert.match(html, /id="addr-cam-btn"/);
  assert.match(html, /https:\/\/trantoan98\.github\.io\/wc\/assets\/icons\/og-image\.png/);
});

// 6. SVG symbols cover all <use href="assets/icons/sprite.svg#..."> and makeSvg(...) calls
test('All SVG <use> and JS icon references match defined <symbol> IDs', () => {
  const html = read('index.html');
  const sprite = read('assets/icons/sprite.svg');
  const defined = new Set([...sprite.matchAll(/<symbol\s+id="([^"]+)"/g)].map((m) => m[1]));
  const used = new Set([...html.matchAll(/<use\s+href="(?:assets\/icons\/sprite\.svg)?#([^"]+)"/g)].map((m) => m[1]));
  for (const rel of JS_FILES) {
    const code = read(rel);
    for (const m of code.matchAll(/makeSvg\('([^']+)'\)|iconSvg\('([^']+)'\)|assets\/icons\/sprite\.svg#([a-zA-Z0-9_-]+)/g)) {
      used.add(m[1] || m[2] || m[3]);
    }
  }
  for (const id of used) {
    assert.ok(defined.has(id), `Undefined SVG symbol: #${id}`);
  }
  assert.ok(defined.size >= 28, `Expected >=28 SVG symbols, found ${defined.size}`);
});

// 7. Language packs key parity & phrase schema
test('All 10 language JSON packs have complete key parity and 19 matching phrases', () => {
  const vi = readJson('data/languages/vi.json');
  const reqSections = ['meta', 'days', 'core', 'map', 'nearby', 'camera', 'weather', 'personal', 'phrasesUi', 'phrases'];
  const sortKeys = (o) => Object.keys(o).sort();

  assert.equal(vi.days.length, 7);
  assert.equal(vi.phrases.length, 19);

  for (const lang of LANGS) {
    const rel = `data/languages/${lang}.json`;
    assert.ok(exists(rel), `Missing language pack: ${rel}`);
    const pack = readJson(rel);
    assert.equal(pack.lang, lang);
    for (const s of reqSections) assert.ok(s in pack, `${lang} missing section ${s}`);
    assert.deepEqual(sortKeys(pack.meta), sortKeys(vi.meta), `${lang}.meta mismatch`);
    assert.equal(pack.days.length, 7, `${lang}.days length != 7`);
    for (const sec of ['core', 'map', 'nearby', 'camera', 'weather', 'personal', 'phrasesUi']) {
      assert.deepEqual(sortKeys(pack[sec]), sortKeys(vi[sec]), `${lang}.${sec} keys mismatch`);
      for (const [k, v] of Object.entries(pack[sec])) {
        assert.ok(typeof v === 'string' && v.trim().length > 0, `${lang}.${sec}.${k} is empty`);
      }
    }
    assert.equal(pack.phrases.length, vi.phrases.length, `${lang}.phrases length mismatch`);
    for (let i = 0; i < vi.phrases.length; i++) {
      assert.equal(pack.phrases[i].id, vi.phrases[i].id, `${lang}.phrases[${i}].id mismatch`);
      assert.equal(pack.phrases[i].topic, vi.phrases[i].topic, `${lang}.phrases[${i}].topic mismatch`);
      assert.ok(pack.phrases[i].ja && pack.phrases[i].ro && pack.phrases[i].meaning, `${lang}.phrases[${i}] missing field`);
    }
  }
});

// 8. Every data-i18n in index.html exists in vi.json.core
test('All data-i18n keys in index.html exist in language packs', () => {
  const html = read('index.html');
  const vi = readJson('data/languages/vi.json');
  const keys = new Set([...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]));
  assert.ok(keys.size >= 40, `Expected >=40 data-i18n keys, found ${keys.size}`);
  for (const k of keys) {
    assert.ok(k in vi.core, `Missing data-i18n key in vi.json.core: ${k}`);
  }
});

// 9. locations.json validates index.html data-cat / data-gmaps-cat & quick stations
test('data/locations.json validates all categories, wcModes, utilityGrid, and quickStations', () => {
  const loc = readJson('data/locations.json');
  const html = read('index.html');
  assert.equal(Object.keys(loc.categories).length, 28);
  assert.ok('wcNearby' in loc.categories);
  assert.equal(loc.wcModes.length, 8);
  assert.equal(loc.utilityGrid.length, 16);
  assert.ok(Array.isArray(loc.quickStations) && loc.quickStations.length >= 4);
  for (const k of [...loc.wcModes, ...loc.utilityGrid]) {
    assert.ok(k in loc.categories, `Category missing for ${k}`);
  }
  for (const m of html.matchAll(/data-(?:gmaps-)?cat="([^"]+)"/g)) {
    assert.ok(m[1] in loc.categories, `index.html uses unknown category: ${m[1]}`);
  }
  for (const st of loc.quickStations) {
    assert.ok(st.label && st.lat >= 20 && st.lat <= 46 && st.lon >= 122 && st.lon <= 154, `Invalid station coords: ${st.label}`);
  }
});

// 10. OSM offline toilet index & region JSON files
test('data/index.json and all 8 region toilet JSON files are valid', () => {
  const idx = readJson('data/index.json');
  assert.equal(idx.regions.length, 8);
  let sum = 0;
  for (const rg of idx.regions) {
    assert.ok(exists(rg.file), `Missing region file: ${rg.file}`);
    const ds = readJson(rg.file);
    assert.ok(Array.isArray(ds.items) && ds.items.length > 0, `Empty region: ${rg.id}`);
    assert.equal(ds.items.length, rg.count, `Count mismatch in ${rg.id}`);
    sum += ds.items.length;
    const sample = ds.items[0];
    assert.ok(sample[0] >= 20 && sample[0] <= 46 && sample[1] >= 122 && sample[1] <= 154);
  }
  assert.equal(sum, idx.total, `Total mismatch: ${sum} != ${idx.total}`);
  assert.equal(idx.tileStep, 0.25, 'Expected tileStep=0.25 in data/index.json');
  assert.equal(idx.tileDecimals, 2, 'Expected tileDecimals=2 in data/index.json');
  assert.ok(idx.tiles && Object.keys(idx.tiles).length >= 800, `Expected >=800 grid tiles, got ${idx.tiles ? Object.keys(idx.tiles).length : 0}`);
  const sampleTileKey = '35.50_139.50';
  assert.ok(idx.tiles[sampleTileKey] > 1000, `Expected dense Tokyo tile ${sampleTileKey}`);
  const sampleTile = readJson(`${idx.tilesDir}/${sampleTileKey}.json`);
  assert.equal(sampleTile.items.length, idx.tiles[sampleTileKey]);

  const stations = readJson('data/stations.json');
  assert.ok(Array.isArray(stations.items) && stations.items.length >= 500, `Expected >=500 offline Japan stations, got ${stations.items ? stations.items.length : 0}`);
  for (const st of stations.items) {
    assert.ok(st[0] >= 20 && st[0] <= 46 && st[1] >= 122 && st[1] <= 154 && st[2], `Invalid station entry: ${JSON.stringify(st)}`);
  }
});

// 11. Security & DOM safety check (no innerHTML with untrusted data)
test('JS modules avoid innerHTML assignments', () => {
  for (const rel of JS_FILES.filter((f) => f.startsWith('assets/js/'))) {
    const code = read(rel);
    assert.ok(!/\.innerHTML\s*=/.test(code), `Avoid innerHTML in ${rel}`);
    assert.ok(!/document\.write\(/.test(code), `Avoid document.write in ${rel}`);
  }
});

// 12. All DOM IDs queried via getElementById in JS exist in index.html (excluding dynamic ones)
test('Static getElementById targets exist in index.html', () => {
  const html = read('index.html');
  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const dynamicOrExternal = new Set(['leaflet-css', 'font-', 'quake-card']);
  for (const rel of JS_FILES.filter((f) => f.startsWith('assets/js/'))) {
    const code = read(rel);
    for (const m of code.matchAll(/(?:getElementById|\$id)\('([^']+)'\)/g)) {
      const id = m[1];
      if (dynamicOrExternal.has(id)) continue;
      assert.ok(htmlIds.has(id), `${rel} references missing #${id} in index.html`);
    }
  }
});

// 13. iPhone & Android PWA installability criteria
test('PWA manifest and iOS/Android meta tags meet installability requirements', () => {
  const html = read('index.html');
  const m = readJson('manifest.json');
  assert.equal(m.display, 'standalone');
  assert.ok(m.id && m.name && m.short_name && m.start_url && m.scope && m.theme_color && m.background_color);
  assert.ok(m.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any'));
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  assert.match(html, /rel="apple-touch-icon"\s+sizes="180x180"\s+href="assets\/icons\/apple-touch-icon\.png"/);
  assert.match(html, /name="apple-mobile-web-app-capable"\s+content="yes"/);
  assert.match(html, /name="mobile-web-app-capable"\s+content="yes"/);
  assert.match(html, /viewport-fit=cover/);
  function pngSize(rel) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.equal(buf.subarray(1, 4).toString('ascii'), 'PNG', `${rel} is not a valid PNG`);
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), colorType: buf[25] };
  }
  const ati = pngSize('assets/icons/apple-touch-icon.png');
  assert.deepEqual([ati.w, ati.h, ati.colorType], [180, 180, 2], 'apple-touch-icon must be 180x180 RGB PNG');
  const i192 = pngSize('assets/icons/icon-192.png');
  assert.deepEqual([i192.w, i192.h], [192, 192]);
  const i512 = pngSize('assets/icons/icon-512.png');
  assert.deepEqual([i512.w, i512.h], [512, 512]);
  const mask = pngSize('assets/icons/icon-maskable-512.png');
  assert.deepEqual([mask.w, mask.h, mask.colorType], [512, 512, 2], 'maskable icon should be opaque RGB PNG');
});

// 14. Service Worker update flow & full offline language precaching
test('sw.js precaches all 10 languages with cache reload and supports SKIP_WAITING update flow', () => {
  const sw = read('sw.js');
  const app = read('assets/js/app.js');
  const html = read('index.html');
  assert.match(sw, /cache:\s*'reload'/);
  assert.match(sw, /SKIP_WAITING/);
  assert.match(sw, /isCacheable/);
  for (const lang of LANGS) {
    assert.ok(sw.includes(`'data/languages/${lang}.json'`), `sw.js CORE_DATA missing ${lang}.json`);
  }
  assert.match(app, /updatefound/);
  assert.match(app, /controllerchange/);
  assert.match(app, /SKIP_WAITING/);
  assert.match(app, /visibilitychange/);
  assert.match(html, /id="update-banner"/);
  assert.match(html, /id="update-btn"/);
});

// 15. Offline weather cache, permission handling & Safari/Chrome compatibility checks
test('Offline weather cache, permissions handling, and Safari/Chrome fixes present', () => {
  const weather = read('assets/js/weather.js');
  const fav = read('assets/js/favorites.js');
  const maps = read('assets/js/maps.js');
  const speech = read('assets/js/speech.js');
  const css = read('assets/css/style.css');
  assert.match(weather, /wc-last-weather/);
  assert.match(weather, /st\.onchange/);
  assert.match(fav, /navigator\.storage\.persist/);
  assert.match(fav, /storageErr/);
  assert.match(maps, /navigator\.onLine === false/);
  assert.match(maps, /locationError/);
  assert.match(speech, /speechSynthesis\.resume/);
  assert.match(css, /height:100dvh/);
  assert.match(css, /#addr-input\{[^}]*font-size:1rem/);
  assert.match(css, /\.p-select\{[^}]*font-size:1rem/);
  assert.match(css, /\.sheet-addr-row input\{[^}]*font-size:1rem/);
});

// 16. Note: allow slightly higher lean HTML size threshold after adding #update-banner
test('All index.html interactive buttons have valid type or role', () => {
  const html = read('index.html');
  for (const m of html.matchAll(/<button\b([^>]*)>/g)) {
    assert.match(m[1], /\btype="(?:button|submit|reset)"/, `Button missing explicit type: <button${m[1]}>`);
  }
  for (const m of html.matchAll(/<a\b([^>]*target="_blank"[^>]*)>/g)) {
    assert.match(m[1], /\brel="noopener/, `External link missing rel="noopener": <a${m[1]}>`);
  }
});

// 17. Nearest-first sorting & real walking distance integration
test('Nearest-first sorting merges data, uses walking distance table, and sorts kanto.json ascending', () => {
  const maps = read('assets/js/maps.js');
  const prov = read('assets/js/providers.js');
  const app = read('assets/js/app.js');
  assert.match(prov, /out center 250;/);
  assert.match(prov, /limit=50/);
  assert.match(prov, /routed-foot\/table\/v1\/foot\//);
  assert.match(maps, /enableHighAccuracy:\s*true/);
  assert.match(prov, /effectiveDist/);
  assert.match(maps, /nearestBadge/);
  assert.match(maps, /expandRadiusBtn/);
  assert.match(maps, /buildGmapsDirectionsUrl/);
  assert.match(maps, /'driving' : 'walking'/);
  assert.match(read('assets/js/nearby.js'), /travelmode=/);
  assert.match(app, /top\.length < 10/);
  assert.match(app, /enableHighAccuracy:\s*true/);

  // Functional check on real kanto.json around Shinjuku Station
  const kanto = readJson('data/toilets/kanto.json');
  const lat0 = 35.6896, lon0 = 139.7006;
  const dist = (la1, lo1, la2, lo2) => {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (la2 - la1) * rad, dLon = (lo2 - lo1) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(la1 * rad) * Math.cos(la2 * rad) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };
  const sorted = kanto.items
    .map((r) => ({ lat: r[0], lon: r[1], name: r[2], d: dist(lat0, lon0, r[0], r[1]) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 10);
  assert.equal(sorted.length, 10);
  assert.ok(sorted[0].d < 150, `Expected closest Shinjuku toilet <150m, got ${sorted[0].d}`);
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(sorted[i].d >= sorted[i - 1].d, 'Distances must be strictly non-decreasing');
  }
});

// 18. Multi-script Japanese address converter & OCR address extractor
test('WCJpAddr handles English, Hiragana, Katakana, Kanji, Romaji, postal codes, and OCR noise', () => {
  const jp = require(path.join(ROOT, 'assets/js/jp-addr.js'));
  const css = read('assets/css/style.css');
  const cam = read('assets/js/camera.js');
  const geo = read('assets/js/geocode.js');

  assert.equal(jp.kataToHira('シンジュクエキ'), 'しんじゅくえき');
  assert.equal(jp.hiraToKata('しんじゅく'), 'シンジュク');
  assert.equal(jp.romajiToHira('shinjuku-eki'), 'しんじゅくえき');
  assert.equal(jp.romajiToHira('roppongi'), 'ろっぽんぎ');
  assert.equal(jp.romajiToHira('tokyo eki'), 'とうきょうえき');
  assert.equal(jp.hiraToRomaji('しんじゅくえき'), 'shinjukueki');
  assert.equal(jp.extractPostalCode('〒１６０ー００２３ 東京都'), '1600023');

  const vEn = jp.buildQueryVariants('Shinjuku Station');
  assert.ok(vEn.gsi.includes('しんじゅくえき'), `Expected しんじゅくえき in ${JSON.stringify(vEn)}`);
  assert.ok(vEn.gsi.every((g) => !/[A-Za-z]/.test(g)), `GSI queries should stay pure Kanji/Kana: ${JSON.stringify(vEn.gsi)}`);
  assert.ok(vEn.nominatim.includes('Shinjuku駅'), `Expected Shinjuku駅 in ${JSON.stringify(vEn)}`);

  const vHira = jp.buildQueryVariants('しんじゅくえき');
  assert.ok(vHira.gsi.includes('しんじゅくえき') && vHira.gsi.includes('シンジュクエキ'));
  assert.ok(vHira.nominatim.includes('shinjuku station'), `Expected shinjuku station in ${JSON.stringify(vHira.nominatim)}`);

  const vKata = jp.buildQueryVariants('シンジュクエキ');
  assert.ok(vKata.gsi.includes('しんじゅくえき'));

  const vKanji = jp.buildQueryVariants('東京都新宿区西新宿２−８−１');
  assert.ok(vKanji.gsi.includes('東京都新宿区西新宿2-8-1'));
  assert.ok(vKanji.nominatim.includes('東京都新宿区西新宿'), `Expected banchi-stripped variant in ${JSON.stringify(vKanji.nominatim)}`);

  const cands = jp.extractAddressCandidates('TEL: 03-5321-1111\n東 京 都 新 宿 区\n西 新 宿 2 - 8 - 1\n〒163-8001');
  assert.ok(cands.includes('〒163-8001'), `Expected postal code candidate in ${JSON.stringify(cands)}`);
  assert.ok(cands.some((c) => c.includes('東京都新宿区') && c.includes('西新宿2-8-1')), `Expected joined Kanji address in ${JSON.stringify(cands)}`);

  assert.match(geo, /msearch\.gsi\.go\.jp/);
  assert.match(geo, /photon\.komoot\.io/);
  assert.match(geo, /zipcloud\.ibsnet\.co\.jp/);
  assert.match(cam, /tesseract\.js@5/);
  assert.match(cam, /TESS_LANG\s*=\s*'jpn'/);
  assert.match(cam, /4\.0\.0_fast/);
  assert.match(css, /#cam-result-input\{[^}]*font-size:1rem/);
});

// 19. Unified "Địa điểm xung quanh tôi" module & 3-tier WC access classification
test('WCNearby classifies public, customers, and unverified toilets and builds exact Google Maps Directions URLs', () => {
  const nb = require(path.join(ROOT, 'assets/js/nearby.js'));
  const py = read('scripts/build_toilets.py');

  // Strict 3-tier classification
  assert.equal(nb.classifyToilet({ tags: { amenity: 'toilets', access: 'yes' } }), 'public');
  assert.equal(nb.classifyToilet({ tags: { amenity: 'toilets', access: 'public' } }), 'public');
  assert.equal(nb.classifyToilet({ tags: { amenity: 'toilets', 'toilets:access': 'permissive' } }), 'public');
  assert.equal(nb.classifyToilet({ flags: 'wpf' }), 'public');

  assert.equal(nb.classifyToilet({ tags: { amenity: 'toilets', access: 'customers' } }), 'customers');
  assert.equal(nb.classifyToilet({ tags: { shop: 'convenience' } }), 'customers');
  assert.equal(nb.classifyToilet({ tags: { shop: 'supermarket' } }), 'customers');
  assert.equal(nb.classifyToilet({ tags: { amenity: 'restaurant' } }), 'customers');
  assert.equal(nb.classifyToilet({ flags: 'wfc' }), 'customers');
  assert.equal(nb.classifyToilet({ catKey: 'konbini' }), 'customers');

  assert.equal(nb.classifyToilet({ tags: { amenity: 'toilets' } }), 'unknown');
  assert.equal(nb.classifyToilet({ flags: 'wf' }), 'unknown');
  assert.equal(nb.classifyToilet({ catKey: 'publicToilet' }), 'unknown');

  // Unified hub tabs cover WC, Combini, Bike/50cc Parking, Gas, ATM, Car Parking
  assert.deepEqual(nb.HUB_TABS.map((t) => t.cat), ['wcNearby', 'konbini', 'bikeParking', 'mopedParking', 'gasStation', 'atm', 'parking']);

  // Direct coordinate Google Maps Directions URL (not generic text search)
  const dirUrl = nb.buildGmapsDirectionsUrl({ lat: 35.6896, lon: 139.7006 }, { lat: 35.6901, lon: 139.7012 }, 'walking');
  assert.match(dirUrl, /google\.com\/maps\/dir\/\?api=1&origin=35\.6896%2C139\.7006&destination=35\.6901%2C139\.7012&travelmode=walking/);
  const carUrl = nb.buildGmapsDirectionsUrl({ lat: 35.6896, lon: 139.7006 }, { lat: 35.6901, lon: 139.7012 }, 'driving');
  assert.match(carUrl, /travelmode=driving/);

  assert.match(py, /flags\.append\("p"\)/);
});

// 20. Konbini search resilience & inclusion on address search
test('Address search and wcNearby always include nearby convenience stores with Overpass failover', () => {
  const maps = read('assets/js/maps.js');
  const prov = read('assets/js/providers.js');
  const app = read('assets/js/app.js');
  assert.match(prov, /OVERPASS_URLS\s*=/);
  assert.match(prov, /ovp\.dresel\.systems/);
  assert.match(prov, /overpass\.kumi\.systems/);
  assert.match(maps, /openCategory\('wcNearby'\)/);
  assert.doesNotMatch(maps, /openCategory\('publicToilet'\)/);
  assert.match(app, /openCategory\('wcNearby'\)/);
  assert.match(prov, /nomKonbiniP\s*=\s*\(catKey === 'konbini' \|\| catKey === 'wcNearby'\)/);
  assert.match(prov, /function mergeNearbyCandidates\(/);
  assert.match(prov, /fetchNomQuery\(cat\.ja,/);
});

// 21. 8 WC filters, honest metadata, privacy & API overload handling
test('8 WC filters, full honest metadata, TTL cache, Overpass cooldown, and GPS privacy checks pass', () => {
  const nb = require(path.join(ROOT, 'assets/js/nearby.js'));
  const maps = read('assets/js/maps.js');
  const prov = read('assets/js/providers.js');
  const weather = read('assets/js/weather.js');
  const py = read('scripts/build_toilets.py');

  assert.deepEqual(nb.WC_FILTERS.map((f) => f.id), ['all', 'free', 'paid', '24h', 'wheelchair', 'male', 'female', 'unisex']);
  assert.equal(nb.matchesWcFilter({ feeStatus: 'free' }, 'free'), true);
  assert.equal(nb.matchesWcFilter({ feeStatus: 'unknown' }, 'free'), false);
  assert.equal(nb.matchesWcFilter({ feeStatus: 'paid' }, 'paid'), true);
  assert.equal(nb.matchesWcFilter({ feeStatus: 'unknown' }, 'paid'), false);
  assert.equal(nb.matchesWcFilter({ is24h: true }, '24h'), true);
  assert.equal(nb.matchesWcFilter({ is24h: false }, '24h'), false);
  assert.equal(nb.matchesWcFilter({ wheelchairStatus: 'yes' }, 'wheelchair'), true);
  assert.equal(nb.matchesWcFilter({ wheelchairStatus: 'limited' }, 'wheelchair'), false);
  assert.equal(nb.matchesWcFilter({ isMale: true }, 'male'), true);
  assert.equal(nb.matchesWcFilter({ isMale: false }, 'male'), false);
  assert.equal(nb.matchesWcFilter({ isFemale: true }, 'female'), true);
  assert.equal(nb.matchesWcFilter({ isUnisex: true }, 'unisex'), true);
  assert.equal(typeof nb.buildMetaList, 'function');

  assert.match(prov, /CACHE_TTL_MS/);
  assert.match(prov, /inflightSearch/);
  assert.match(prov, /overpassDownUntil/);
  assert.match(prov, /rateLimited/);
  assert.match(prov, /dataSource:\s*'overpass'/);
  assert.match(prov, /dataSource:\s*'nominatim'/);
  assert.match(prov, /dataSource:\s*'local'/);
  assert.doesNotMatch(weather, /coords:\s*lastCoords/);
  assert.match(py, /flags\.append\("x"\)/);
  assert.match(py, /flags\.append\("m"\)/);
  assert.match(py, /flags\.append\("e"\)/);
  assert.match(py, /flags\.append\("u"\)/);
  assert.doesNotMatch(maps, /đang mở|open now/i);
  assert.doesNotMatch(prov, /đang mở|open now/i);
  assert.doesNotMatch(read('assets/js/nearby.js'), /đang mở|open now/i);
});

// 22. Indoor toilets (toilets=yes / toilets:access=customers) & supplementary positioning technologies
test('Indoor toilet OSM tags, classifyToilet priority, and WCLocate utilities pass checks', () => {
  const loc = readJson('data/locations.json');
  const nb = require(path.join(ROOT, 'assets/js/nearby.js'));
  const wcl = require(path.join(ROOT, 'assets/js/locate.js'));
  const py = read('scripts/build_toilets.py');
  const maps = read('assets/js/maps.js');
  const prov = read('assets/js/providers.js');
  const locateSrc = read('assets/js/locate.js');
  const sw = read('sw.js');

  // Indoor toilet selectors in locations.json
  const wcOv = loc.categories.wcNearby.ov;
  assert.ok(wcOv.length >= 5, `Expected >=5 wcNearby Overpass selectors, got ${wcOv.length}`);
  assert.ok(wcOv.some((s) => s.includes('"toilets"="yes"')), 'wcNearby.ov missing toilets=yes selector');
  assert.ok(wcOv.some((s) => s.includes('"toilets:access"~')), 'wcNearby.ov missing toilets:access selector');
  const pubOv = loc.categories.publicToilet.ov;
  assert.ok(pubOv.some((s) => s.includes('"toilets"="yes"') && s.includes('"toilets:access"')), 'publicToilet.ov missing indoor public toilet selector');

  // build_toilets.py indoor toilet handling & osmium filter
  assert.match(py, /nwr\/toilets=yes/);
  assert.match(py, /nwr\/toilets:access=yes,public,permissive,customers/);
  assert.match(py, /toilets:access/);
  assert.match(py, /t_val == "yes"/);
  assert.match(py, /flags\.append\("i"\)/);

  // Strict toilets:access priority over store-level access=yes
  assert.equal(nb.classifyToilet({ tags: { shop: 'convenience', access: 'yes', toilets: 'yes' } }), 'customers');
  assert.equal(nb.classifyToilet({ tags: { shop: 'supermarket', access: 'yes', toilets: 'yes' } }), 'customers');
  assert.equal(nb.classifyToilet({ tags: { shop: 'convenience', toilets: 'yes', 'toilets:access': 'customers' } }), 'customers');
  assert.equal(nb.classifyToilet({ tags: { shop: 'convenience', toilets: 'yes', 'toilets:access': 'public' } }), 'public');
  assert.equal(nb.classifyToilet({ tags: { amenity: 'toilets', access: 'public', 'toilets:access': 'customers' } }), 'customers');
  assert.equal(nb.classifyToilet({ tags: { amenity: 'restaurant', access: 'yes', toilets: 'yes' } }), 'customers');

  // providers.js / maps.js integration & sw.js precache
  assert.match(prov, /hasIndoorToilet/);
  assert.match(prov, /toilets:wheelchair/);
  assert.match(prov, /toilets:fee/);
  assert.match(maps, /openPinPicker/);
  assert.ok(!/triggerIpLocate/.test(maps), 'triggerIpLocate should be removed');
  assert.match(maps, /startCompass/);
  assert.match(maps, /parseDirectCoords/);
  assert.ok(sw.includes("'assets/js/locate.js'"), 'sw.js CORE missing assets/js/locate.js');

  // WCLocate direct coordinate & Maps URL parsing
  assert.deepEqual(wcl.parseDirectCoords('35.6896, 139.7006'), { lat: 35.6896, lon: 139.7006 });
  assert.deepEqual(wcl.parseDirectCoords('geo:35.6896,139.7006'), { lat: 35.6896, lon: 139.7006 });
  assert.deepEqual(wcl.parseDirectCoords('https://www.google.com/maps/@35.6896,139.7006,17z'), { lat: 35.6896, lon: 139.7006 });
  assert.deepEqual(wcl.parseDirectCoords('https://maps.google.com/?q=35.6896%2C139.7006'), { lat: 35.6896, lon: 139.7006 });
  assert.equal(wcl.parseDirectCoords('Shinjuku Station'), null);

  // Hybrid accuracy classification & zero coordinate persistence in locate.js
  assert.equal(wcl.classifyPosition(15).method, 'gps');
  assert.equal(wcl.classifyPosition(120).method, 'network');
  assert.equal(wcl.classifyPosition(1500).method, 'coarse');
  const locateCode = locateSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(locateCode, /localStorage|sessionStorage/);
});

// 23. Honest OSM opening_hours parser in Asia/Tokyo time
test('WCHours evaluates standard OSM opening_hours in Tokyo time and stays honest on ambiguous rules', () => {
  const hrs = require(path.join(ROOT, 'assets/js/hours.js'));
  // 2026-12-23T01:30:00Z = Wednesday 10:30 JST
  const wed1030Jst = new Date('2026-12-23T01:30:00Z');
  // 2026-12-22T17:00:00Z = Wednesday 02:00 JST
  const wed0200Jst = new Date('2026-12-22T17:00:00Z');
  // 2026-12-25T16:00:00Z = Saturday 01:00 JST (spillover from Friday night)
  const sat0100Jst = new Date('2026-12-25T16:00:00Z');
  // 2026-12-27T02:00:00Z = Sunday 11:00 JST
  const sun1100Jst = new Date('2026-12-27T02:00:00Z');

  assert.deepEqual(hrs.evaluate('24/7', wed0200Jst), { state: 'open', is24h: true, confidence: 'high' });
  assert.deepEqual(hrs.evaluate('00:00-24:00', wed0200Jst), { state: 'open', is24h: true, confidence: 'high' });
  assert.deepEqual(hrs.evaluate('Mo-Su 00:00-24:00', wed0200Jst), { state: 'open', is24h: true, confidence: 'high' });

  assert.deepEqual(hrs.evaluate('06:00-23:00', wed1030Jst), { state: 'open', is24h: false, confidence: 'high' });
  assert.deepEqual(hrs.evaluate('06:00-23:00', wed0200Jst), { state: 'closed', is24h: false, confidence: 'high' });

  assert.deepEqual(hrs.evaluate('Fr 18:00-02:00', sat0100Jst), { state: 'open', is24h: false, confidence: 'high' });
  assert.deepEqual(hrs.evaluate('Mo-Fr 09:00-18:00; Su off', sun1100Jst), { state: 'closed', is24h: false, confidence: 'high' });
  assert.deepEqual(hrs.evaluate('Mo-Fr 09:00-18:00; Sa 10:00-15:00', wed1030Jst), { state: 'open', is24h: false, confidence: 'high' });

  // Ambiguous / holiday-dependent / non-standard rules must NEVER guess open or closed
  assert.equal(hrs.evaluate('Mo-Fr 09:00-18:00; PH off', wed1030Jst).state, 'unknown');
  assert.equal(hrs.evaluate('sunrise-sunset', wed1030Jst).state, 'unknown');
  assert.equal(hrs.evaluate('不定休', wed1030Jst).state, 'unknown');
  assert.equal(hrs.evaluate('', wed1030Jst).state, 'unknown');
});

// 24. Providers fixes (6.5s Overpass timeout, LRU caps), floor/gate/amenities, self-hosted Leaflet, CI & README
test('WCProviders fixes, floor/gate/amenity parsing, self-hosted Leaflet, dark map tiles, CI & README pass', () => {
  const pv = require(path.join(ROOT, 'assets/js/providers.js'));
  const geo = require(path.join(ROOT, 'assets/js/geocode.js'));
  const css = read('assets/css/style.css');
  const maps = read('assets/js/maps.js');
  const sw = read('sw.js');

  assert.ok(pv.OVERPASS_TIMEOUT_MS >= 5000, `Expected Overpass timeout >= 5000ms, got ${pv.OVERPASS_TIMEOUT_MS}`);
  assert.ok(pv.CACHE_CAPS.search <= 60 && pv.CACHE_CAPS.walk <= 100 && pv.CACHE_CAPS.route <= 60);

  // Bounded LRU cache helper
  const bag = Object.create(null);
  pv.putBounded(bag, 'a', 1, 2);
  pv.putBounded(bag, 'b', 2, 2);
  pv.putBounded(bag, 'c', 3, 2);
  assert.deepEqual(Object.keys(bag), ['b', 'c']);

  // Floor/level & ticket gate & extra amenities extraction
  assert.equal(pv.formatLevel('-1'), 'B1F');
  assert.equal(pv.formatLevel('0'), '1F (L0)');
  assert.equal(pv.formatLevel('2F'), '2F');
  assert.equal(pv.detectGateStatus({ name: '新宿駅 改札内トイレ' }, ''), 'inside');
  assert.equal(pv.detectGateStatus({ name: '渋谷駅 改札外トイレ' }, ''), 'outside');
  assert.equal(pv.detectGateStatus({}, 'wg'), 'inside');
  assert.equal(pv.detectGateStatus({}, 'wk'), 'outside');

  const sample = pv.formatOverpassItem({
    type: 'node',
    id: 123456,
    lat: 35.6896,
    lon: 139.7006,
    tags: {
      amenity: 'toilets',
      name: '新宿駅 改札内トイレ',
      level: '-1',
      baby_feeding: 'yes',
      'toilets:paper_supplied': 'yes',
      'toilets:handwashing': 'yes',
      indoor: 'yes',
      opening_hours: '05:00-24:00'
    }
  }, 'wcNearby');
  assert.equal(sample.level, 'B1F');
  assert.equal(sample.gateStatus, 'inside');
  assert.equal(sample.hasNursing, true);
  assert.equal(sample.paperStatus, 'yes');
  assert.equal(sample.handwashStatus, 'yes');
  assert.equal(sample.isIndoor, true);
  assert.equal(sample.osmId, 123456);
  assert.match(pv.buildOsmNoteUrl(sample), /openstreetmap\.org\/note\/new#map=19\/35\.68960\/139\.70060/);

  // Urgent candidate ranking penalizes confirmed-closed places
  const ranked = pv.rankUrgentCandidates([
    { name: 'ClosedNear', dist: 80, hoursConfidence: 'high', hoursState: 'closed', accessClass: 'public' },
    { name: 'Open24h', dist: 150, is24h: true, hoursConfidence: 'high', hoursState: 'open', accessClass: 'customers' }
  ]);
  assert.equal(ranked[0].name, 'Open24h');

  // Geocoder ranking prefers Japan results
  const gRanked = geo.rankAndDedupeGeo([
    { lat: 40.0, lon: -74.0, title: 'Outside', sub: 'US', source: 'nom', importance: 0.9 },
    { lat: 35.6896, lon: 139.7006, title: '新宿駅', sub: 'Tokyo', source: 'gsi', isStation: true, importance: 0.7 }
  ], true, null);
  assert.equal(gRanked.length, 1);
  assert.equal(gRanked[0].title, '新宿駅');

  // Self-hosted Leaflet, dark map tiles, README, CI workflows
  assert.ok(exists('assets/vendor/leaflet/leaflet.min.js'));
  assert.ok(exists('assets/vendor/leaflet/leaflet.min.css'));
  assert.ok(sw.includes("'assets/vendor/leaflet/leaflet.min.js'"));
  assert.match(maps, /assets\/vendor\/leaflet\/leaflet\.min\.js/);
  assert.match(css, /\.leaflet-tile-pane\{filter:invert\(1\)/);
  assert.ok(exists('README.md'));
  assert.ok(exists('.github/workflows/ci.yml'));
  assert.match(read('.github/workflows/update-toilets.yml'), /node tests\/check\.mjs/);
});

// 25. JSON backup validation, Emergency 1-tap compass, Share deep-link, and 0.5-deg offline tiles
test('JSON backup roundtrip, emergency compass mode, place share deep-links, and offline tiles pass', () => {
  const fav = require(path.join(ROOT, 'assets/js/favorites.js'));
  const html = read('index.html');
  const maps = read('assets/js/maps.js');
  const app = read('assets/js/app.js');
  const sw = read('sw.js');

  const valid = fav.parseBackupPayload(JSON.stringify({
    app: 'wc-gan-day',
    version: 1,
    theme: 'dark',
    lang: 'ja',
    favPlaces: [{ label: 'Shinjuku', lat: 35.6896, lon: 139.7006 }, { label: 'Bad', lat: 999, lon: 0 }],
    favPhrases: ['where', 123],
    history: [{ type: 'addr', label: 'Tokyo', lat: 35.6812, lon: 139.7671 }],
    homeCfg: { hidden: { 'sec-weather': true }, order: ['atm', 'invalidCat'] }
  }));
  assert.ok(valid);
  assert.equal(valid.theme, 'dark');
  assert.equal(valid.lang, 'ja');
  assert.equal(valid.favPlaces.length, 1);
  assert.deepEqual(valid.favPhrases, ['where']);
  assert.equal(valid.homeCfg.order[0], 'atm');
  assert.equal(fav.parseBackupPayload('{"app":"other"}'), null);
  assert.equal(fav.parseBackupPayload('not-json'), null);

  assert.match(html, /id="urgent-compass-btn"/);
  assert.match(html, /id="emergency-sheet"/);
  assert.match(html, /id="offline-pack-btn"/);
  assert.match(maps, /openEmergencyMode/);
  assert.match(maps, /openSharedTarget/);
  assert.match(maps, /sharePlace/);
  assert.match(app, /matchTileKeys/);
  assert.match(app, /downloadOfflineArea/);
  assert.match(sw, /TILE_CACHE\s*=\s*'wc-tiles-v1'/);
  assert.match(sw, /tile\.openstreetmap\.org/);
});

// 26. Offline Japan station search, pixel clustering, extended quick filters & live emergency GPS metrics
test('WCStations offline search, WCProviders.clusterPoints, QUICK_FILTERS, and WCEmergency live metrics work', () => {
  const jp = require(path.join(ROOT, 'assets/js/jp-addr.js'));
  const st = require(path.join(ROOT, 'assets/js/stations.js'));
  const pv = require(path.join(ROOT, 'assets/js/providers.js'));
  const nb = require(path.join(ROOT, 'assets/js/nearby.js'));
  const emg = require(path.join(ROOT, 'assets/js/emergency.js'));
  globalThis.WCJpAddr = jp;
  globalThis.WCProviders = pv;

  const stData = readJson('data/stations.json');
  st.setData(stData.items);

  const rKanji = st.searchSync('新宿');
  assert.ok(rKanji.length >= 1 && rKanji[0].title.includes('新宿駅'), `Expected 新宿駅 first, got ${JSON.stringify(rKanji[0])}`);
  const rEn = st.searchSync('Shinjuku Station');
  assert.ok(rEn.length >= 1 && rEn[0].title.includes('新宿駅'));
  const rMacron = st.searchSync('kyoto');
  assert.ok(rMacron.length >= 1 && rMacron[0].title.includes('京都駅'), `Expected 京都駅 for kyoto, got ${JSON.stringify(rMacron[0])}`);
  const rHyphen = st.searchSync('shin-osaka');
  assert.ok(rHyphen.length >= 1 && rHyphen[0].title.includes('新大阪駅'), `Expected 新大阪駅 for shin-osaka, got ${JSON.stringify(rHyphen[0])}`);
  const rHira = st.searchSync('しぶや');
  assert.ok(rHira.length >= 1 && rHira[0].title.includes('渋谷駅'), `Expected 渋谷駅 for しぶや, got ${JSON.stringify(rHira[0])}`);
  const rKata = st.searchSync('シブヤ');
  assert.ok(rKata.length >= 1 && rKata[0].title.includes('渋谷駅'));

  // Pixel clustering merges dense pins at zoom 14, splits all at zoom 16
  const dense = [
    { lat: 35.6896, lon: 139.7006, name: 'A' },
    { lat: 35.6897, lon: 139.7007, name: 'B' },
    { lat: 35.6898, lon: 139.7008, name: 'C' },
    { lat: 35.7100, lon: 139.7200, name: 'Far' }
  ];
  const cl14 = pv.clusterPoints(dense, 14);
  assert.ok(cl14.some((g) => g.type === 'cluster' && g.count === 3), `Expected cluster of 3 at zoom 14: ${JSON.stringify(cl14)}`);
  assert.ok(cl14.some((g) => g.type === 'point' && g.item.name === 'Far'));
  const cl16 = pv.clusterPoints(dense, 16);
  assert.equal(cl16.length, 4);
  assert.ok(cl16.every((g) => g.type === 'point'));

  // Extended quick filters
  assert.deepEqual(nb.QUICK_FILTERS.map((f) => f.id), ['openOsm', 'nightSafe', 'gateInside', 'gateOutside', 'nursing', 'ostomate', 'seated', 'washlet', 'squat']);
  assert.equal(nb.matchesWcFilter({ hoursConfidence: 'high', hoursState: 'open' }, 'openOsm'), true);
  assert.equal(nb.matchesWcFilter({ hoursConfidence: 'low', hoursState: 'unknown' }, 'openOsm'), false);
  assert.equal(nb.matchesWcFilter({ is24h: true, hoursConfidence: 'low', hoursState: 'unknown' }, 'openOsm'), true);
  assert.equal(nb.matchesWcFilter({ gateStatus: 'inside' }, 'gateInside'), true);
  assert.equal(nb.matchesWcFilter({ gateStatus: 'outside' }, 'gateOutside'), true);
  assert.equal(nb.matchesWcFilter({ hasNursing: true }, 'nursing'), true);
  assert.equal(nb.matchesWcFilter({ isOstomate: true }, 'ostomate'), true);

  // Emergency live GPS countdown switches from initial walkDist to live straight distance after moving >20m
  const initOrg = { lat: 35.6896, lon: 139.7006 };
  const dest = { lat: 35.6914, lon: 139.7006, walkDist: 240, walkDur: 192 };
  const mStill = emg.computeLiveMetrics(initOrg, initOrg, dest);
  assert.equal(mStill.isWalk, true);
  assert.equal(mStill.distM, 240);
  const movedOrg = { lat: 35.6908, lon: 139.7006 }; // ~133m closer
  const mMoved = emg.computeLiveMetrics(movedOrg, initOrg, dest);
  assert.equal(mMoved.isWalk, false);
  assert.ok(mMoved.distM < 100, `Expected live remaining distance <100m, got ${mMoved.distM}`);
  assert.equal(emg.CARE_CARDS.length, 3);
});

// 27. Bug-fix regressions: weather race/timeout/privacy, camera worker cleanup, sw Cache-First tiles, shared view, cache manager
test('v19 bug-fix regressions and new UI controls are intact', () => {
  const weather = read('assets/js/weather.js');
  const cam = read('assets/js/camera.js');
  const sw = read('sw.js');
  const maps = read('assets/js/maps.js');
  const fav = read('assets/js/favorites.js');
  const html = read('index.html');
  const emg = read('assets/js/emergency.js');

  assert.match(weather, /weatherReqId/);
  assert.match(weather, /fetchWithTimeout/);
  const saveFnMatch = weather.match(/function\s+saveWeatherCache\(\)[\s\S]*?\n  \}/);
  assert.ok(saveFnMatch, 'Expected saveWeatherCache function in weather.js');
  assert.doesNotMatch(saveFnMatch[0], /coords/);

  assert.match(cam, /terminateWorker/);
  assert.match(cam, /scheduleWorkerCleanup/);
  assert.match(cam, /pagehide/);
  assert.doesNotMatch(cam, /function\s+showLiveView/);

  assert.match(sw, /const\s+VERSION\s*=\s*'wc-v37'/);
  assert.ok(sw.includes("'data/stations.json'"), 'sw.js CORE_DATA missing data/stations.json');
  assert.match(sw, /tile\.openstreetmap\.org[\s\S]*?if\s*\(hit\)\s*return\s*hit;/);
  assert.doesNotMatch(sw, /tile\.openstreetmap\.org[\s\S]{0,450}event\.waitUntil\(net\)/);

  assert.match(maps, /function\s+renderSharedTargetView/);
  assert.match(maps, /function\s+updateRouteCompassArrow/);
  assert.match(maps, /function\s+renderClusterMarkers/);
  assert.match(maps, /rerouteBtn/);
  assert.match(maps, /map-search-area-btn/);
  assert.match(emg, /openEmergencyMode/);
  assert.match(fav, /wc-tiles-v1/);
  assert.match(fav, /clearMapCacheBtn/);
  assert.match(fav, /clearWcCacheBtn/);
  assert.match(html, /id="care-strip"/);
  assert.match(html, /id="map-search-area-btn"/);
});

// 28. Real async mock-fetch behavioral test: Overpass 429/500 failover -> cooldown -> Nominatim + local merge & mirror recovery
await testAsync('WCProviders.findNearby handles Overpass 429/500 failover, cooldown, fallback merge, and mirror recovery', async () => {
  const pv = require(path.join(ROOT, 'assets/js/providers.js'));
  const nb = require(path.join(ROOT, 'assets/js/nearby.js'));
  const hrs = require(path.join(ROOT, 'assets/js/hours.js'));
  const loc = readJson('data/locations.json');
  globalThis.WCNearby = nb;
  globalThis.WCHours = hrs;

  const origFetch = globalThis.fetch;
  let overpassCalls = 0;
  let nomCalls = 0;

  try {
    pv.resetState();
    pv.setCategories(loc.categories);
    pv.init({
      trCore: (k) => k,
      trSection: (s, k) => k,
      findLocalToilets: async () => [
        { lat: 35.6897, lon: 139.7007, name: 'Shinjuku Local WC', hours: '24/7', flags: 'wpf', level: 'B1F' }
      ]
    });

    // Phase 1: All Overpass mirrors fail (429 / 503 / 500), QLever fails (404), Nominatim succeeds with a konbini
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('overpass') || u.includes('ovp.dresel.systems')) {
        overpassCalls++;
        const status = overpassCalls === 1 ? 429 : (overpassCalls === 2 ? 503 : 500);
        return { ok: false, status, json: async () => ({}) };
      }
      if (u.includes('nominatim')) {
        nomCalls++;
        return {
          ok: true,
          status: 200,
          json: async () => ([
            { lat: '35.6899', lon: '139.7010', name: 'Seven-Eleven Shinjuku', display_name: 'Seven-Eleven Shinjuku, Tokyo', class: 'shop', type: 'convenience' }
          ])
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    };

    const res1 = await pv.findNearby('wcNearby', 35.6896, 139.7006, 0);
    assert.equal(overpassCalls, pv.OVERPASS_URLS.length, `Expected all ${pv.OVERPASS_URLS.length} Overpass mirrors tried, got ${overpassCalls}`);
    assert.equal(res1.apiState.rateLimited, true);
    assert.equal(res1.apiState.overloaded, true);
    assert.equal(res1.apiState.hadLiveOverpass, false);
    assert.ok(res1.items.some((x) => x.name === 'Shinjuku Local WC' && x.dataSource === 'local'));
    assert.ok(res1.items.some((x) => x.name === 'Seven-Eleven Shinjuku' && x.accessClass === 'customers'));

    // Phase 2: Cooldown prevents hitting down Overpass mirrors again on a fresh nearby coordinate
    const prevOvCalls = overpassCalls;
    await pv.findNearby('wcNearby', 35.6950, 139.7050, 0);
    assert.equal(overpassCalls, prevOvCalls, 'Expected 0 Overpass requests while mirrors are in cooldown');

    // Phase 3: Reset state -> Mirror #1 returns 500, Mirror #2 succeeds with indoor customer ostomate toilet
    pv.resetState();
    overpassCalls = 0;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('overpass') || u.includes('ovp.dresel.systems')) {
        overpassCalls++;
        if (overpassCalls === 1) return { ok: false, status: 500, json: async () => ({}) };
        return {
          ok: true,
          status: 200,
          json: async () => ({
            elements: [
              {
                type: 'node',
                id: 999001,
                lat: 35.6897,
                lon: 139.7005,
                tags: {
                  name: 'FamilyMart Shinjuku',
                  shop: 'convenience',
                  toilets: 'yes',
                  'toilets:access': 'customers',
                  'toilets:ostomy': 'yes',
                  opening_hours: '24/7'
                }
              }
            ]
          })
        };
      }
      if (u.includes('nominatim')) return { ok: true, status: 200, json: async () => [] };
      return { ok: false, status: 404, json: async () => ({}) };
    };

    const res3 = await pv.findNearby('wcNearby', 35.6896, 139.7006, 0);
    assert.equal(overpassCalls, 2, 'Expected failover to succeed on Overpass mirror #2');
    assert.equal(res3.apiState.hadLiveOverpass, true);
    const fm = res3.items.find((x) => x.name === 'FamilyMart Shinjuku');
    assert.ok(fm, 'Expected FamilyMart Shinjuku from mirror #2');
    assert.equal(fm.accessClass, 'customers');
    assert.equal(fm.isOstomate, true);
    assert.equal(fm.hasIndoorToilet, true);
    assert.ok(nomCalls >= 1);
  } finally {
    globalThis.fetch = origFetch;
    pv.resetState();
  }
});

// 29. v20 features: Compass relativeTurn/smoothAngle, collapsible nearby hub, 47 prefectures adjacency, and WCVoiceNav proximity engine
test('Compass alignment cues, collapsible nearby hub, 47 prefectures neighbors, and WCVoiceNav progress work', () => {
  const wcl = require(path.join(ROOT, 'assets/js/locate.js'));
  const prf = require(path.join(ROOT, 'assets/js/prefectures.js'));
  const vn = require(path.join(ROOT, 'assets/js/voice-nav.js'));
  const nb = require(path.join(ROOT, 'assets/js/nearby.js'));
  const html = read('index.html');
  const emg = read('assets/js/emergency.js');
  const weather = read('assets/js/weather.js');
  const maps = read('assets/js/maps.js');

  // Compass alignment & circular wrap-around smoothing
  assert.equal(wcl.relativeTurn(10, 358).state, 'ahead');
  assert.equal(wcl.relativeTurn(90, 20).state, 'right');
  assert.equal(wcl.relativeTurn(90, 20).absDeg, 70);
  assert.equal(wcl.relativeTurn(300, 10).state, 'left');
  assert.equal(wcl.relativeTurn(300, 10).absDeg, 70);
  assert.equal(wcl.relativeTurn(190, 10).state, 'back');
  const sm = wcl.smoothAngle(355, 5, 0.5);
  assert.ok(sm < 5 || sm > 355, `Expected circular average near 0°, got ${sm}`);

  // All 47 prefectures valid with valid neighbor IDs & lookup
  assert.equal(prf.PREFS.length, 47);
  for (const p of prf.PREFS) {
    assert.ok(p.lat >= 24 && p.lat <= 46 && p.lon >= 122 && p.lon <= 146, `Bad pref coords: ${p.en}`);
    assert.ok(Array.isArray(p.n) && p.n.length >= 3, `Pref ${p.en} needs >=3 neighbors`);
    for (const nid of p.n) assert.ok(prf.BY_ID[nid], `Unknown neighbor id ${nid} in ${p.en}`);
  }
  const tokyoNb = prf.getNeighbors(35.6895, 139.6917, 'Tokyo');
  assert.equal(tokyoNb.current.id, '13');
  assert.ok(tokyoNb.neighbors.some((x) => x.en === 'Kanagawa'));
  assert.ok(tokyoNb.neighbors.some((x) => x.en === 'Saitama'));
  assert.ok(tokyoNb.neighbors.some((x) => x.en === 'Chiba'));
  assert.equal(prf.getNeighbors(40.7128, -74.006, 'New York'), null);

  // Voice nav proximity alerts: prep -> now -> arrive & off-route detection
  const route = {
    geometry: {
      type: 'LineString',
      coordinates: [[139.7000, 35.6900], [139.7000, 35.6920], [139.7020, 35.6920]]
    },
    legs: [{
      steps: [
        { distance: 0, maneuver: { type: 'depart', location: [139.7000, 35.6900] } },
        { distance: 222, name: 'Meiji-dori', maneuver: { type: 'turn', modifier: 'right', location: [139.7000, 35.6920] } },
        { distance: 180, name: '', maneuver: { type: 'arrive', location: [139.7020, 35.6920] } }
      ]
    }]
  };
  const st = vn.createProgressState();
  // ~75m before turn on moped50 (prep threshold 130m) -> prep
  const evPrep = vn.evaluateProgress({ lat: 35.69132, lon: 139.7000 }, route, st, 'moped50', 100000);
  assert.equal(evPrep.event, 'prep');
  // Repeat at same spot does NOT re-speak prep
  const evDup = vn.evaluateProgress({ lat: 35.69132, lon: 139.7000 }, route, st, 'moped50', 101000);
  assert.equal(evDup.event, null);
  // ~20m before turn (now threshold 35m) -> now
  const evNow = vn.evaluateProgress({ lat: 35.69182, lon: 139.7000 }, route, st, 'moped50', 102000);
  assert.equal(evNow.event, 'now');
  // Off-route (~180m west of polyline) -> offroute
  const evOff = vn.evaluateProgress({ lat: 35.6910, lon: 139.6980 }, route, st, 'moped50', 120000);
  assert.equal(evOff.event, 'offroute');
  // At destination (~5m away) -> arrive
  const evArr = vn.evaluateProgress({ lat: 35.6920, lon: 139.70196 }, route, st, 'moped50', 140000);
  assert.equal(evArr.event, 'arrive');

  // Google Maps bicycling URL + UI DOM IDs & hooks
  assert.match(nb.buildGmapsDirectionsUrl({ lat: 35.68, lon: 139.70 }, { lat: 35.69, lon: 139.71 }, 'bike'), /travelmode=bicycling/);
  assert.match(html, /id="nearby-collapse-btn"/);
  assert.match(html, /id="nearby-collapse-bottom"/);
  assert.match(html, /id="neighbor-weather-wrap"/);
  assert.match(emg, /compassAligned/);
  assert.match(emg, /emg-top-marker/);
  assert.match(weather, /loadNeighborWeather/);
  assert.match(maps, /modeMoped50/);
  assert.match(maps, /modeBike/);
  assert.match(maps, /toggleVoiceNav/);
});

// 30. Real async mock-fetch routing test: bicycle (OSRM bike) & 50cc moped (Valhalla motor_scooter avoiding highways + 30 km/h cap)
await testAsync('WCProviders.fetchOsrm routes bicycle via routed-bike and 50cc moped via Valhalla motor_scooter with car fallback', async () => {
  const pv = require(path.join(ROOT, 'assets/js/providers.js'));
  const origFetch = globalThis.fetch;
  let lastValhallaBody = null;
  let bikeUrlHit = '';

  try {
    pv.resetState();
    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.includes('routed-bike')) {
        bikeUrlHit = u;
        return {
          ok: true, status: 200,
          json: async () => ({
            code: 'Ok',
            routes: [{ distance: 1200, duration: 320, geometry: { type: 'LineString', coordinates: [[139.70, 35.69], [139.71, 35.695]] }, legs: [{ steps: [] }] }]
          })
        };
      }
      if (u.includes('valhalla1.openstreetmap.de')) {
        lastValhallaBody = JSON.parse(opts.body);
        return {
          ok: true, status: 200,
          json: async () => ({
            trip: {
              summary: { length: 2.4, time: 180, has_highway: false, has_toll: false },
              legs: [{
                shape: 'glhacA_~smiG}CoYeCaS',
                maneuvers: [
                  { type: 3, length: 1.2, time: 90, street_names: ['甲州街道'], begin_shape_index: 0 },
                  { type: 10, length: 1.2, time: 90, street_names: ['明治通り'], begin_shape_index: 1 },
                  { type: 4, length: 0, time: 0, begin_shape_index: 2 }
                ]
              }]
            }
          })
        };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    };

    const bikeRt = await pv.fetchOsrm({ lat: 35.6896, lon: 139.7006 }, { lat: 35.695, lon: 139.71 }, 'bike');
    assert.ok(bikeUrlHit.includes('routed-bike'));
    assert.equal(bikeRt.distance, 1200);

    const mopedRt = await pv.fetchOsrm({ lat: 35.6896, lon: 139.7006 }, { lat: 35.695, lon: 139.71 }, 'moped50');
    assert.equal(lastValhallaBody.costing, 'motor_scooter');
    assert.equal(lastValhallaBody.costing_options.motor_scooter.top_speed, 30);
    assert.equal(lastValhallaBody.costing_options.motor_scooter.use_highways, 0);
    assert.equal(lastValhallaBody.costing_options.motor_scooter.use_tolls, 0);
    assert.equal(mopedRt.distance, 2400);
    // 2.4 km at <=24 km/h realistic urban 50cc average => >= 360s even when raw time was 180s
    assert.ok(mopedRt.duration >= 360, `Expected 50cc speed-capped duration >=360s, got ${mopedRt.duration}`);
    assert.equal(mopedRt.legs[0].steps[1].maneuver.modifier, 'right');
    assert.equal(mopedRt.legs[0].steps[1].name, '明治通り');
    assert.equal(mopedRt.meta.avoidHighways, true);
  } finally {
    globalThis.fetch = origFetch;
    pv.resetState();
  }
});

// 31. v21: Voice settings & chimes, personal WC notes CRUD + backup, seated/squat/Washlet parsing & filtering
test('WCVoiceNav settings/chimes, WCFavorites notes CRUD & backup, and seated/squat/Washlet parsing work', () => {
  const vn = require(path.join(ROOT, 'assets/js/voice-nav.js'));
  const fav = require(path.join(ROOT, 'assets/js/favorites.js'));
  const pv = require(path.join(ROOT, 'assets/js/providers.js'));
  const nb = require(path.join(ROOT, 'assets/js/nearby.js'));
  const maps = read('assets/js/maps.js');
  const origLS = globalThis.localStorage;
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  try {
    // Voice settings clamp & persistence
    assert.equal(vn.THRESHOLDS.moped50.prep, 150);
    assert.ok(vn.CHIME_PATTERNS.prep && vn.CHIME_PATTERNS.now.length === 2 && vn.CHIME_PATTERNS.arrive.length === 3);
    const updated = vn.setSettings({ rate: 1.25, volume: 0.7, chime: false, streetNames: false });
    assert.deepEqual(updated, { rate: 1.25, volume: 0.7, chime: false, streetNames: false });
    assert.equal(vn.shouldReadStreetNames(), false);
    assert.deepEqual(JSON.parse(mem.get(vn.SETTINGS_KEY)), updated);
    const clamped = vn.setSettings({ rate: 5, volume: 0.01 });
    assert.equal(clamped.rate, 1.5);
    assert.equal(clamped.volume, 0.2);
    assert.equal(vn.playChime('now'), false); // disabled or no AudioContext
    vn.setSettings({ rate: 1.0, volume: 1.0, chime: true, streetNames: true });
    assert.match(maps, /voiceSettingsTitle/);
    assert.match(maps, /voiceIncludeStreet/);

    // Personal WC notes CRUD + auto-delete when empty + backup validation
    const n1 = fav.setPlaceNote(35.68961, 139.70062, { label: 'Shinjuku B1F', text: 'Clean, West Exit', tags: ['clean', 'washlet', 'invalidTag'] });
    assert.ok(n1 && n1.id === '35.68961,139.70062');
    assert.deepEqual(n1.tags, ['clean', 'washlet']);
    assert.equal(fav.getPlaceNote(35.68961, 139.70062).text, 'Clean, West Exit');
    assert.equal(fav.listPlaceNotes().length, 1);
    assert.match(fav.formatNoteBadge(n1), /Clean, West Exit/);
    assert.equal(fav.setPlaceNote(35.68961, 139.70062, { text: '   ', tags: [] }), null);
    assert.equal(fav.getPlaceNote(35.68961, 139.70062), null);
    fav.setPlaceNote(35.68123, 139.76712, { label: 'Tokyo Sta', text: 'Ask key', tags: ['keyReq'] });
    assert.equal(fav.deletePlaceNote(35.68123, 139.76712), true);
    assert.equal(fav.listPlaceNotes().length, 0);

    const parsed = fav.parseBackupPayload(JSON.stringify({
      app: 'wc-gan-day',
      version: 2,
      placeNotes: [
        { label: 'Good', lat: 35.6896, lon: 139.7006, text: 'Quiet', tags: ['quiet', 'bogus'] },
        { label: 'Empty', lat: 35.69, lon: 139.70, text: '', tags: [] },
        { label: 'BadCoord', lat: 999, lon: 0, text: 'nope', tags: ['clean'] }
      ]
    }));
    assert.ok(parsed && parsed.placeNotes.length === 1);
    assert.deepEqual(parsed.placeNotes[0].tags, ['quiet']);

    // Seated / squat / Washlet OSM parsing & filters
    const full = pv.formatOverpassItem({
      type: 'node', id: 777, lat: 35.6896, lon: 139.7006,
      tags: { amenity: 'toilets', name: 'Station WC', 'toilets:position': 'seated;squat', 'toilets:bidet': 'yes' }
    }, 'wcNearby');
    assert.equal(full.hasSeated, true);
    assert.equal(full.hasSquat, true);
    assert.equal(full.hasWashlet, true);
    assert.equal(nb.matchesWcFilter(full, 'seated'), true);
    assert.equal(nb.matchesWcFilter(full, 'washlet'), true);
    assert.equal(nb.matchesWcFilter(full, 'squat'), true);

    const heated = pv.formatOverpassItem({
      type: 'node', id: 778, lat: 35.6897, lon: 139.7007,
      tags: { amenity: 'toilets', heated_seat: 'yes', 'toilets:position': 'seated' }
    }, 'wcNearby');
    assert.equal(heated.hasWashlet, true);
    assert.equal(heated.hasSeated, true);
    assert.equal(heated.hasSquat, false);

    const plain = pv.formatOverpassItem({
      type: 'node', id: 779, lat: 35.6898, lon: 139.7008,
      tags: { amenity: 'toilets', 'toilets:bidet': 'no' }
    }, 'wcNearby');
    assert.equal(plain.hasSeated, false);
    assert.equal(plain.hasSquat, false);
    assert.equal(plain.hasWashlet, false);
    assert.equal(nb.matchesWcFilter(plain, 'washlet'), false);
    assert.equal(nb.matchesWcFilter(plain, 'seated'), false);

    const jaKw = pv.formatOverpassItem({
      type: 'node', id: 780, lat: 35.6899, lon: 139.7009,
      tags: { amenity: 'toilets', description: 'ウォシュレット付き' }
    }, 'wcNearby');
    assert.equal(jaKw.hasWashlet, true);
  } finally {
    globalThis.localStorage = origLS;
  }
});

// 32. v21: SEO files (robots.txt, sitemap.xml, JSON-LD WebApplication) & feedback Issue URL privacy
test('SEO files (robots.txt, sitemap.xml, JSON-LD) and feedback URL builder are valid', () => {
  const fav = require(path.join(ROOT, 'assets/js/favorites.js'));
  const sw = read('sw.js');
  const html = read('index.html');
  assert.ok(exists('robots.txt'), 'Missing robots.txt');
  assert.ok(exists('sitemap.xml'), 'Missing sitemap.xml');

  const robots = read('robots.txt');
  assert.match(robots, /User-agent:\s*\*/);
  assert.match(robots, /Allow:\s*\//);
  assert.match(robots, /Sitemap:\s*https:\/\/trantoan98\.github\.io\/wc\/sitemap\.xml/);

  const sitemap = read('sitemap.xml');
  assert.match(sitemap, /<urlset[\s\S]*xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/);
  assert.equal((sitemap.match(/<url>/g) || []).length, LANGS.length);
  assert.ok(sitemap.includes('<loc>https://trantoan98.github.io/wc/</loc>'), 'sitemap.xml missing root URL');
  assert.ok(!sitemap.includes('?lang=vi'), 'sitemap.xml should use root canonical URL for vi');
  assert.ok(sitemap.includes('hreflang="vi" href="https://trantoan98.github.io/wc/"'), 'sitemap.xml hreflang="vi" should match canonical root URL');
  for (const lang of LANGS) {
    if (lang !== 'vi') assert.ok(sitemap.includes(`?lang=${lang}`), `sitemap.xml missing ?lang=${lang}`);
    assert.ok(sitemap.includes(`hreflang="${lang}"`), `sitemap.xml missing hreflang="${lang}"`);
  }
  assert.ok(sitemap.includes('hreflang="x-default"'));

  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, 'Missing JSON-LD script in index.html');
  const ld = JSON.parse(ldMatch[1]);
  assert.equal(ld['@type'], 'WebApplication');
  assert.equal(ld.name, 'WC gần đây');
  assert.equal(ld.offers.price, '0');
  assert.equal(ld.author.name, 'Trần Quốc Toản');
  assert.equal(ld.inLanguage.length, LANGS.length);

  // Feedback URL matches sw.js version and carries no coordinates
  const swVer = (sw.match(/const\s+VERSION\s*=\s*'(wc-v\d+)'/) || [])[1];
  assert.equal(fav.APP_VERSION, swVer, `APP_VERSION (${fav.APP_VERSION}) should match sw.js (${swVer})`);
  const fbUrl = fav.buildFeedbackUrl('en', swVer, 'TestBrowser/1.0');
  assert.match(fbUrl, /^https:\/\/github\.com\/trantoan98\/wc\/issues\/new\?/);
  assert.ok(decodeURIComponent(fbUrl).includes(swVer));
  assert.ok(decodeURIComponent(fbUrl).includes('Language: en'));
  assert.doesNotMatch(decodeURIComponent(fbUrl), /35\.\d+|139\.\d+/);
});

// 33. v22: Fast Overpass bbox queries, 5 mirrors + Asia scoping, QLever OSM Planet live backup failover & degraded-cache bypass
await testAsync('WCProviders uses bbox queries, promotes healthy mirrors, and fails over cleanly to QLever OSM Planet', async () => {
  const pv = require(path.join(ROOT, 'assets/js/providers.js'));
  const nb = require(path.join(ROOT, 'assets/js/nearby.js'));
  const hrs = require(path.join(ROOT, 'assets/js/hours.js'));
  const loc = readJson('data/locations.json');
  globalThis.WCNearby = nb;
  globalThis.WCHours = hrs;

  const origFetch = globalThis.fetch;
  try {
    pv.resetState();
    pv.setCategories(loc.categories);
    pv.init({ trCore: (k) => k, trSection: (s, k) => k, findLocalToilets: async () => [] });

    // 1. Expanded mirror list + Asia scoping
    assert.ok(pv.OVERPASS_URLS.length >= 4, `Expected >=4 Overpass mirrors, got ${pv.OVERPASS_URLS.length}`);
    assert.ok(pv.OVERPASS_URLS.some((u) => u.includes('ovp.dresel.systems/api-as')));
    assert.ok(pv.OVERPASS_URLS.some((u) => u.includes('maps.vk.com/osm/tools/overpass')));
    assert.equal(pv.QLEVER_URL, 'https://qlever.dev/api/osm-planet');
    assert.ok(pv.getOrderedOverpassMirrors(35.6896, 139.7006).some((u) => u.includes('/api-as/')));
    assert.ok(!pv.getOrderedOverpassMirrors(40.7128, -74.006).some((u) => u.includes('/api-as/')));

    // 2. Fast indexed bbox query (no slow around: or untagged restaurant full scan on wcNearby)
    const ovQ = pv.buildOverpassQuery('wcNearby', 35.6896, 139.7006, 800);
    assert.match(ovQ, /\[bbox:35\.\d+,139\.\d+,35\.\d+,139\.\d+\]/);
    assert.doesNotMatch(ovQ, /\(around:/);
    assert.doesNotMatch(ovQ, /restaurant\|fast_food\|cafe/);
    assert.match(ovQ, /"toilets:access"="customers"/);

    // 3. QLever SPARQL query builds cleanly for all 20 categories
    for (const catKey of Object.keys(loc.categories)) {
      const sq = pv.buildQleverQuery(catKey, 35.6896, 139.7006, 1000);
      assert.ok(sq && sq.includes('geof:centroid') && sq.includes('ORDER BY ?dist'), `Missing QLever query for ${catKey}`);
    }

    // 4. QLever row parser extracts coordinates, OSM way ID, seated/Washlet, and dataSource='qlever'
    const parsed = pv.parseQleverRow({
      osm: { value: 'https://www.openstreetmap.org/way/149732537' },
      loc: { value: 'POINT(139.70085 35.68987)' },
      name: { value: 'Shinjuku West WC' },
      amenity: { value: 'toilets' },
      access: { value: 'public' },
      oh: { value: '24/7' },
      pos: { value: 'seated' },
      bidet: { value: 'yes' },
      level: { value: '-1' }
    }, 'wcNearby');
    assert.ok(parsed);
    assert.equal(parsed.dataSource, 'qlever');
    assert.equal(parsed.osmType, 'way');
    assert.equal(parsed.osmId, 149732537);
    assert.equal(parsed.accessClass, 'public');
    assert.equal(parsed.hasSeated, true);
    assert.equal(parsed.hasWashlet, true);
    assert.equal(parsed.level, 'B1F');
    assert.equal(nb.sourceLabel('qlever', (k) => k), 'srcQlever');

    // 5. All Overpass mirrors fail (HTML worker error / 504 / 429) -> QLever seamlessly supplies live OSM results with overloaded=false
    let qleverCalls = 0;
    let nomCalls = 0;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('overpass') || u.includes('ovp.dresel.systems')) {
        // Simulate private.coffee HTTP 200 HTML error on first mirror, 504 on rest
        return {
          ok: true,
          status: 200,
          json: async () => { throw new SyntaxError('Unexpected token <'); }
        };
      }
      if (u.includes('qlever.dev')) {
        qleverCalls++;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: {
              bindings: [
                {
                  osm: { value: 'https://www.openstreetmap.org/node/501' },
                  loc: { value: 'POINT(139.7007 35.6897)' },
                  name: { value: 'QLever Station Toilet' },
                  amenity: { value: 'toilets' },
                  access: { value: 'yes' },
                  oh: { value: '24/7' },
                  pos: { value: 'seated' },
                  bidet: { value: 'yes' }
                },
                {
                  osm: { value: 'https://www.openstreetmap.org/node/502' },
                  loc: { value: 'POINT(139.7010 35.6899)' },
                  name: { value: 'NewDays Shinjuku' },
                  shop: { value: 'convenience' }
                },
                {
                  osm: { value: 'https://www.openstreetmap.org/node/503' },
                  loc: { value: 'POINT(139.7012 35.6901)' },
                  name: { value: 'Cafe Indoor WC' },
                  amenity: { value: 'cafe' },
                  toilets: { value: 'yes' }
                }
              ]
            }
          })
        };
      }
      if (u.includes('nominatim')) { nomCalls++; return { ok: true, status: 200, json: async () => [] }; }
      return { ok: false, status: 404, json: async () => ({}) };
    };

    const resQ = await pv.findNearby('wcNearby', 35.6896, 139.7006, 0);
    assert.equal(qleverCalls, 1, 'Expected QLever backup API to be invoked once');
    assert.equal(nomCalls, 0, 'Expected Nominatim NOT called when QLever already supplied konbinis');
    assert.equal(resQ.apiState.hadLiveBackup, true);
    assert.equal(resQ.apiState.overloaded, false);
    assert.equal(resQ.apiState.liveSource, 'qlever');
    assert.ok(resQ.items.some((x) => x.name === 'QLever Station Toilet' && x.dataSource === 'qlever' && x.hasWashlet));

    // 6. Healthy Overpass mirror promotion + forceFresh bypasses degraded cache
    pv.resetState();
    const hitOrder = [];
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('overpass') || u.includes('ovp.dresel.systems')) {
        hitOrder.push(u);
        if (u.includes('ovp.dresel.systems')) {
          return {
            ok: true, status: 200,
            json: async () => ({ elements: [{ type: 'node', id: 88, lat: 35.6897, lon: 139.7007, tags: { amenity: 'toilets', name: 'Dresel WC' } }] })
          };
        }
        return { ok: false, status: 503, json: async () => ({}) };
      }
      return { ok: false, status: 503, json: async () => ({}) };
    };
    await pv.queryOverpass('wcNearby', 35.6896, 139.7006, 800);
    assert.equal(pv.getOrderedOverpassMirrors(35.6896, 139.7006)[0], 'https://ovp.dresel.systems/api-as/interpreter');
    assert.ok(pv.DEGRADED_CACHE_TTL_MS <= 30000);
  } finally {
    globalThis.fetch = origFetch;
    pv.resetState();
  }
});

// 34. v23: 100% Offline Multi-Floor Station Toilet Directory, 3D floor step math & SW precaching
test('Offline multi-floor station index, floor parser, Japanese vertical step math, ranking, and precaching pass', () => {
  const sf = require(path.join(ROOT, 'assets/js/station-floors.js'));
  const st = require(path.join(ROOT, 'assets/js/stations.js'));
  const pv = require(path.join(ROOT, 'assets/js/providers.js'));
  const sw = read('sw.js');
  const html = read('index.html');
  const ci = read('.github/workflows/ci.yml');
  const upd = read('.github/workflows/update-toilets.yml');

  // 1. Prebuilt offline station-floors.json exists, is compact, and covers major multi-floor Japan stations
  assert.ok(exists('data/station-floors.json'), 'Missing data/station-floors.json');
  const sfSize = fs.statSync(path.join(ROOT, 'data/station-floors.json')).size;
  assert.ok(sfSize < 250000, `Expected compact station-floors.json (<250KB), got ${sfSize} bytes`);
  const sfData = readJson('data/station-floors.json');
  const stNames = Object.keys(sfData.stations || {});
  assert.ok(stNames.length >= 400, `Expected >=400 stations in station-floors.json, got ${stNames.length}`);
  for (const major of ['新宿駅', '渋谷駅', '東京駅', '大阪駅', '京都駅']) {
    const rows = sfData.stations[major];
    assert.ok(Array.isArray(rows) && rows.length >= 5, `Expected >=5 offline WCs at ${major}`);
    assert.ok(rows.some((r) => r.length >= 6 && r[5]), `Expected explicit floor tags at ${major}`);
  }

  // 2. Floor parser: OSM 0-based, Japanese explicit labels, ranges, multi-floor lists, G/F, name fallback, and honest unknown
  assert.deepEqual(sf.parseFloors('0', ''), [{ num: 1, label: '1F' }]);
  assert.deepEqual(sf.parseFloors('-1', ''), [{ num: -1, label: 'B1F' }]);
  assert.deepEqual(sf.parseFloors('1', ''), [{ num: 2, label: '2F' }]);
  assert.deepEqual(sf.parseFloors('2F', ''), [{ num: 2, label: '2F' }]);
  assert.deepEqual(sf.parseFloors('地下1階', ''), [{ num: -1, label: 'B1F' }]);
  assert.deepEqual(sf.parseFloors('G', ''), [{ num: 1, label: '1F' }]);
  assert.deepEqual(sf.parseFloors('G/F', ''), [{ num: 1, label: '1F' }]);
  assert.deepEqual(sf.parseFloors('B1,1,2', '').map((x) => x.label), ['2F', '1F', 'B1F']);
  assert.deepEqual(sf.parseFloors('-2;-1;0;1;2;3;4;', '').map((x) => x.label), ['5F', '4F', '3F', '2F', '1F', 'B1F', 'B2F']);
  assert.deepEqual(sf.parseFloors('-1-4', '').map((x) => x.label), ['5F', '4F', '3F', '2F', '1F', 'B1F']);
  assert.deepEqual(sf.parseFloors('', '東京駅一番街 B1F'), [{ num: -1, label: 'B1F' }]);
  assert.deepEqual(sf.parseFloors('', '新宿駅トイレ'), []);

  // 3. Japanese vertical step math (no floor 0: B1F -> 1F is exactly +1 floor!)
  assert.equal(sf.floorStepDiff(-1, 1), 1);
  assert.equal(sf.floorStepDiff(-2, 1), 2);
  assert.equal(sf.floorStepDiff(2, -1), -2);
  assert.equal(sf.floorStepDiff(1, 1), 0);
  assert.equal(sf.floorStepDiff(-1, -2), -1);

  // 4. groupByFloor top-down ordering, same-floor recommendation, and honest unknown bucket
  const shinjuku = { lat: 35.69083, lon: 139.70028, ja: '新宿駅', en: 'Shinjuku Station' };
  const sampleRows = [
    [35.69090, 139.70035, 'B1F Gate WC', '05:00-24:00', 'wg', '-1'],
    [35.69110, 139.70060, '2F South WC', '', 'w', '1'],
    [35.69085, 139.70030, 'Unknown Floor WC', '', 'f']
  ];
  const gFrom2F = sf.groupByFloor(shinjuku, sampleRows, 2);
  assert.deepEqual(gFrom2F.floors.map((f) => f.label), ['2F', 'B1F']);
  assert.equal(gFrom2F.unknown.items.length, 1);
  assert.equal(gFrom2F.bestTarget.floor.label, '2F', 'Should recommend same-floor 2F WC when user is on 2F');
  assert.equal(gFrom2F.bestTarget.stepDiff, 0);

  const gFromB2F = sf.groupByFloor(shinjuku, sampleRows, -2);
  assert.equal(gFromB2F.bestTarget.floor.label, 'B1F', 'Should recommend closest vertical floor B1F when user is on B2F and B2F has no WC');
  assert.equal(gFromB2F.bestTarget.stepDiff, 1);

  // Even if B1F WC is closer to station center (35m) than a B2F WC (160m), selecting B2F must prefer same-floor B2F
  const rowsWithB2 = sampleRows.concat([[35.69220, 139.70028, 'B2F Farther WC', '', 'w', '-2']]);
  const gSameB2 = sf.groupByFloor(shinjuku, rowsWithB2, -2);
  assert.equal(gSameB2.bestTarget.floor.label, 'B2F');
  assert.equal(gSameB2.bestTarget.stepDiff, 0);

  // 5. WCProviders.formatLevel & WCStations offline lookup helpers
  assert.equal(pv.formatLevel('G'), '1F');
  assert.equal(pv.formatLevel('-2;-1;0;1;2;3;4;'), 'B2F–5F');
  assert.equal(pv.formatLevel('0;1'), '1F·2F');
  assert.equal(pv.formatLevel('0-2'), '1F–3F');

  const stRows = readJson('data/stations.json').items;
  st.setData(stRows);
  const shjHit = st.getByJaSync('新宿駅');
  assert.ok(shjHit && shjHit.ja === '新宿駅');
  const nearHit = st.findNearestSync(35.6909, 139.7003, 500);
  assert.ok(nearHit && nearHit.ja === '新宿駅');

  // 6. SW precaching, HTML controls, and CI / monthly data workflows
  assert.ok(sw.includes("'assets/js/station-floors.js'"), 'sw.js CORE missing assets/js/station-floors.js');
  assert.ok(sw.includes("'data/station-floors.json'"), 'sw.js CORE_DATA missing data/station-floors.json');
  assert.match(html, /id="station-floor-btn"/);
  assert.match(html, /id="station-floor-sheet"/);
  assert.match(ci, /build_station_floors\.py/);
  assert.match(upd, /build_station_floors\.py/);
});

// 35. v24: Codebase audit bug fixes, leak guards, and performance optimizations
await testAsync('v24 audit fixes: voice-nav long straightaway advance, geocode rate-limit/cache, notes wiring, leak guards, and multi-floor dedupe pass', async () => {
  const vn = require(path.join(ROOT, 'assets/js/voice-nav.js'));
  const wcl = require(path.join(ROOT, 'assets/js/locate.js'));
  const geo = require(path.join(ROOT, 'assets/js/geocode.js'));
  const pv = require(path.join(ROOT, 'assets/js/providers.js'));
  const sfSrc = read('assets/js/station-floors.js');
  const mapsSrc = read('assets/js/maps.js');
  const camSrc = read('assets/js/camera.js');
  const favSrc = read('assets/js/favorites.js');
  const hrsSrc = read('assets/js/hours.js');
  const wthSrc = read('assets/js/weather.js');
  const appSrc = read('assets/js/app.js');
  const nbSrc = read('assets/js/nearby.js');
  const pyToil = read('scripts/build_toilets.py');
  const pyStat = read('scripts/build_stations.py');

  // 1. Voice-nav advances past turn #0 on a 300m straightaway in time for 150m moped50 prep alert
  const longRoute = {
    geometry: {
      type: 'LineString',
      coordinates: [[139.7000, 35.6900], [139.7000, 35.6930], [139.7010, 35.6930]]
    },
    legs: [{
      steps: [
        { distance: 333, name: 'Main St', maneuver: { type: 'turn', modifier: 'right', location: [139.7000, 35.6900] } },
        { distance: 90, name: 'Goal St', maneuver: { type: 'turn', modifier: 'left', location: [139.7000, 35.6930] } },
        { distance: 0, name: '', maneuver: { type: 'arrive', location: [139.7010, 35.6930] } }
      ]
    }]
  };
  const vState = vn.createProgressState();
  // Fire "now" at turn #0
  const ev0 = vn.evaluateProgress({ lat: 35.6900, lon: 139.7000 }, longRoute, vState, 'moped50', 10000);
  assert.equal(ev0.event, 'now');
  assert.equal(ev0.stepIdx, 0);
  // Move 100m past turn #0 (still 233m from turn #1 -> dNxt > dCur, previously stuck on step 0!)
  const evMid = vn.evaluateProgress({ lat: 35.6909, lon: 139.7000 }, longRoute, vState, 'moped50', 20000);
  assert.equal(evMid.stepIdx, 1, 'Expected stepIdx to advance to turn #1 once past turn #0 on long segment');
  // Move to 130m before turn #1 -> must fire 150m moped50 prep alert for turn #1
  const evPrep1 = vn.evaluateProgress({ lat: 35.69185, lon: 139.7000 }, longRoute, vState, 'moped50', 30000);
  assert.equal(evPrep1.event, 'prep');
  assert.equal(evPrep1.stepIdx, 1);

  // 2. WCLocate parses 2-decimal comma-separated coords cleanly without false-matching plain words
  assert.deepEqual(wcl.parseDirectCoords('35.69, 139.70'), { lat: 35.69, lon: 139.70 });
  assert.equal(wcl.parseDirectCoords('35.69 139.70'), null);

  // 3. WCGeocode sends at most 1 Nominatim query in wave 1 and caches repeated searches
  const origFetch = globalThis.fetch;
  let nomCount = 0;
  try {
    geo.clearCache();
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('nominatim')) {
        nomCount++;
        return {
          ok: true, status: 200,
          json: async () => ([
            { lat: '35.6896', lon: '139.7006', name: 'Shinjuku', display_name: 'Shinjuku, Tokyo', type: 'station', importance: 0.8 },
            { lat: '35.6915', lon: '139.7025', name: 'Kabukicho', display_name: 'Kabukicho, Tokyo', type: 'suburb', importance: 0.6 }
          ])
        };
      }
      return { ok: true, status: 200, json: async () => [] };
    };
    const r1 = await geo.search('shinjuku station', { langPref: 'en,ja' });
    assert.ok(r1.length >= 2);
    assert.equal(nomCount, 1, `Expected at most 1 Nominatim call in wave 1, got ${nomCount}`);
    const r2 = await geo.search('shinjuku station', { langPref: 'en,ja' });
    assert.equal(r2.length, r1.length);
    assert.equal(nomCount, 1, 'Expected cached geocode result to issue 0 extra network calls');
  } finally {
    globalThis.fetch = origFetch;
    geo.clearCache();
  }

  // 4. Station-floors fixed personal note wiring (openNoteEditor + formatNoteBadge) & lean bundle (<56KB with elevators/exits)
  assert.match(sfSrc, /WCFavorites\.openNoteEditor/);
  assert.match(sfSrc, /WCFavorites\.formatNoteBadge/);
  assert.doesNotMatch(sfSrc, /openNoteDialog|formatNoteTag/);
  const sfBytes = fs.statSync(path.join(ROOT, 'assets/js/station-floors.js')).size;
  assert.ok(sfBytes < 56000, `Expected station-floors.js <56KB, got ${sfBytes} bytes`);

  // 5. Structural checks for fixed leaks, race guards, and performance caches
  assert.match(mapsSrc, /addrReqId/);
  assert.match(mapsSrc, /map\.removeLayer\(gpsDotMarker\)/);
  assert.match(mapsSrc, /info && !info\.absolute/);
  assert.match(camSrc, /camReqId/);
  assert.match(camSrc, /if \(!el\.sheet \|\| !el\.sheet\.open\) scheduleWorkerCleanup\(\)/);
  assert.match(favSrc, /memCache/);
  assert.match(favSrc, /dlg\.addEventListener\('close', closeDlg\)/);
  assert.match(hrsSrc, /var TOKYO_FMT = null/);
  assert.doesNotMatch(wthSrc, /lastPlace && lastPlace\.principalSubdivision\)/);
  assert.match(nbSrc, /\(\(deg \|\| 0\) \+ 360\) % 360/);
  assert.equal(typeof pv.clearSearchCache, 'function');
  assert.match(appSrc, /WCProviders\.clearSearchCache/);
  assert.match(appSrc, /lastModeOriginKey/);
  assert.match(appSrc, /WCStationFloors\.refreshNotes/);
  assert.match(pyToil, /key = \(round\(item\[0\], 4\), round\(item\[1\], 4\), item\[2\], lvl\)/);
  assert.match(pyToil, /flags\.append\("j"\)/);
  assert.match(pyStat, /--out/);
});

// 36. v25 Gói A: Late-night WC mode (22:00-05:00), bicycle/50cc parking, and along-route WC corridor finder
test('v25 Gói A: night-safe hours/filter/ranking, bike & 50cc parking, and geometric corridor WC finder work', () => {
  const hrs = require(path.join(ROOT, 'assets/js/hours.js'));
  const pv = require(path.join(ROOT, 'assets/js/providers.js'));
  const nb = require(path.join(ROOT, 'assets/js/nearby.js'));
  const loc = readJson('data/locations.json');
  const mapsSrc = read('assets/js/maps.js');
  const appSrc = read('assets/js/app.js');
  const nbSrc = read('assets/js/nearby.js');
  globalThis.WCHours = hrs;
  globalThis.WCNearby = nb;
  pv.setCategories(loc.categories);
  pv.init({ trCore: (k) => k, trSection: (s, k) => k });

  // 1. Late-night Tokyo clock & honest isNightAccessible parser
  const tokyo2330 = new Date('2026-12-23T14:30:00Z'); // 23:30 JST
  const tokyo0315 = new Date('2026-12-22T18:15:00Z'); // 03:15 JST
  const tokyo1400 = new Date('2026-12-23T05:00:00Z'); // 14:00 JST
  assert.equal(hrs.isJapanLateNight(tokyo2330), true);
  assert.equal(hrs.isJapanLateNight(tokyo0315), true);
  assert.equal(hrs.isJapanLateNight(tokyo1400), false);

  assert.equal(hrs.isNightAccessible('24/7'), true);
  assert.equal(hrs.isNightAccessible('00:00-24:00'), true);
  assert.equal(hrs.isNightAccessible('18:00-02:00'), true);
  assert.equal(hrs.isNightAccessible('06:00-23:30'), true);
  assert.equal(hrs.isNightAccessible('04:30-21:00'), true);
  assert.equal(hrs.isNightAccessible('09:00-18:00'), false);
  assert.equal(hrs.isNightAccessible('Mo-Fr 09:00-18:00; PH off'), false);
  assert.equal(hrs.isNightAccessible(''), false);

  // 2. Night-safe metadata tagging, quick filter, and late-night urgent ranking bonus
  const wcOvernight = pv.formatOverpassItem({
    type: 'node', id: 901, lat: 35.6896, lon: 139.7006,
    tags: { amenity: 'toilets', name: 'Kabukicho Late WC', opening_hours: '18:00-03:00' }
  }, 'wcNearby');
  assert.equal(wcOvernight.isNightSafe, true);
  assert.equal(wcOvernight.nightTier, 'confirmed');
  assert.equal(nb.matchesWcFilter(wcOvernight, 'nightSafe'), true);

  const wcKonbini = pv.formatOverpassItem({
    type: 'node', id: 902, lat: 35.6898, lon: 139.7008,
    tags: { shop: 'convenience', name: 'Lawson Shinjuku' }
  }, 'wcNearby');
  assert.equal(wcKonbini.isKonbini, true);
  assert.equal(wcKonbini.isNightSafe, true);
  assert.equal(wcKonbini.nightTier, 'konbini');
  assert.equal(nb.matchesWcFilter(wcKonbini, 'nightSafe'), true);

  const wcDay = pv.formatOverpassItem({
    type: 'node', id: 903, lat: 35.6899, lon: 139.7009,
    tags: { amenity: 'toilets', name: 'Park Daytime WC', opening_hours: '08:00-18:00' }
  }, 'wcNearby');
  assert.equal(wcDay.isNightSafe, false);
  assert.equal(wcDay.nightTier, '');
  assert.equal(nb.matchesWcFilter(wcDay, 'nightSafe'), false);

  const nightRanked = pv.rankUrgentCandidates([
    { name: 'UnknownNear', dist: 100, accessClass: 'public', nightTier: '' },
    { name: 'NightConfirmed', dist: 125, accessClass: 'public', nightTier: 'confirmed', isNightSafe: true }
  ], tokyo2330);
  assert.equal(nightRanked[0].name, 'NightConfirmed');

  // 3. Bicycle & 50cc moped parking categories, QLever queries, covered/capacity badges, and HUB_TABS route modes
  assert.ok(loc.categories.bikeParking && loc.categories.mopedParking);
  assert.match(pv.buildQleverQuery('bikeParking', 35.6896, 139.7006, 800), /bicycle_parking/);
  assert.match(pv.buildQleverQuery('mopedParking', 35.6896, 139.7006, 1200), /motorcycle_parking/);
  const bikeLot = pv.formatOverpassItem({
    type: 'way', id: 904, center: { lat: 35.6896, lon: 139.7006 },
    tags: { amenity: 'bicycle_parking', name: 'Shinjuku West Cycle Park', fee: 'no', covered: 'yes', capacity: '120' }
  }, 'bikeParking');
  assert.equal(bikeLot.isCovered, true);
  assert.equal(bikeLot.capacity, '120');
  assert.equal(bikeLot.feeStatus, 'free');
  const tabBike = nb.HUB_TABS.find((t) => t.cat === 'bikeParking');
  const tabMoped = nb.HUB_TABS.find((t) => t.cat === 'mopedParking');
  assert.equal(tabBike.routeMode, 'bike');
  assert.equal(tabMoped.routeMode, 'moped50');

  // 4. Along-route geometric corridor WC finder (projection, detour, chronological order, destination exclusion, nightOnly)
  const routeCoords = [
    [139.7000, 35.6800], // start
    [139.7000, 35.6900], // ~1113m north
    [139.7100, 35.6900]  // ~903m east (total ~2016m)
  ];
  const mockRows = [
    { lat: 35.6880, lon: 139.7005, name: 'Stop 2 Mid-North', hours: '09:00-18:00', flags: 'wf', level: '1F' },
    { lat: 35.6830, lon: 139.7004, name: 'Stop 1 Early 24h', hours: '24/7', flags: 'wpf', level: 'B1F' },
    { lat: 35.6904, lon: 139.7050, name: 'Stop 3 East Konbini', hours: '', flags: 'ic', level: '' }, // plain name -> not konbini unless branded
    { lat: 35.6905, lon: 139.7070, name: 'セブン-イレブン東店', hours: '', flags: 'ic', level: '' },
    { lat: 35.6850, lon: 139.7060, name: 'Far Off-Route WC', hours: '24/7', flags: 'wpf', level: '' }, // >500m away
    { lat: 35.69005, lon: 139.71005, name: 'Destination Duplicate WC', hours: '24/7', flags: 'wpf', level: '' } // ~7m from dest
  ];
  const allStops = pv.findToiletsAlongRoute(routeCoords, mockRows, 200, { excludeDestRadiusM: 35 });
  assert.equal(allStops.length, 4, `Expected 4 corridor stops, got ${allStops.length}: ${JSON.stringify(allStops.map((x) => x.name))}`);
  assert.deepEqual(
    allStops.map((s) => s.name),
    ['Stop 1 Early 24h', 'Stop 2 Mid-North', 'Stop 3 East Konbini', 'セブン-イレブン東店']
  );
  for (let i = 1; i < allStops.length; i++) {
    assert.ok(allStops[i].alongM >= allStops[i - 1].alongM, 'Corridor stops must be sorted chronologically by alongM');
    assert.ok(allStops[i].detourM <= 200, `Detour must be <= 200m, got ${allStops[i].detourM}`);
  }
  const nightStops = pv.findToiletsAlongRoute(routeCoords, mockRows, 200, { excludeDestRadiusM: 35, nightOnly: true });
  assert.deepEqual(nightStops.map((s) => s.name), ['Stop 1 Early 24h', 'セブン-イレブン東店']);

  // 5. UI & multi-tile corridor wiring checks
  assert.match(appSrc, /findLocalToiletsForBounds/);
  assert.match(mapsSrc, /loadRouteCorridorWcs/);
  assert.match(mapsSrc, /startCorridorDetour/);
  assert.match(mapsSrc, /loadDestParking/);
  assert.match(mapsSrc, /route-corridor-fold/);
  assert.match(mapsSrc, /route-park-box/);
  assert.match(nbSrc, /night-mode-note/);
});

// 37. v26: Offline station elevators & exits (出口) + 47-prefecture offline WC pack downloader
await testAsync('v26: station elevators/exits offline dataset & helpers + 47-prefecture offline pack mapper, E2E cache & wiring', async () => {
  const sf = require(path.join(ROOT, 'assets/js/station-floors.js'));
  const pref = require(path.join(ROOT, 'assets/js/prefectures.js'));
  const sfData = readJson('data/station-floors.json');
  const osmIdx = readJson('data/index.json');
  const appSrc = read('assets/js/app.js');
  const favSrc = read('assets/js/favorites.js');
  const swSrc = read('sw.js');
  const updSrc = read('.github/workflows/update-toilets.yml');

  // 1. Station-floors offline dataset includes real OSM elevators & exits across major stations
  const elevStations = Object.keys(sfData.elevators || {});
  const exitStations = Object.keys(sfData.exits || {});
  assert.ok(elevStations.length >= 200, `Expected >=200 stations with elevators, got ${elevStations.length}`);
  assert.ok(exitStations.length >= 200, `Expected >=200 stations with exits, got ${exitStations.length}`);
  for (const major of ['新宿駅', '渋谷駅', '東京駅', '大阪駅', '京都駅']) {
    const evs = sfData.elevators[major];
    const exs = sfData.exits[major];
    assert.ok(Array.isArray(evs) && evs.length >= 3, `Expected >=3 elevators at ${major}`);
    assert.ok(Array.isArray(exs) && exs.length >= 5, `Expected >=5 exits at ${major}`);
    assert.ok(Number.isFinite(evs[0][0]) && Number.isFinite(evs[0][1]), `Valid coords for ${major} elevator`);
    assert.ok(Number.isFinite(exs[0][0]) && Number.isFinite(exs[0][1]), `Valid coords for ${major} exit`);
  }

  // 2. WCStationFloors pure helpers for elevators, floor spans, connecting-elevator selection, and exit search
  const shinjuku = { lat: 35.69083, lon: 139.70028, ja: '新宿駅', en: 'Shinjuku Station' };
  const evUnpacked = [
    sf.unpackAccessRow(shinjuku, [35.69085, 139.70030, 'Surface Only EV', '0;1', 'w'], 0, 'elevator'),
    sf.unpackAccessRow(shinjuku, [35.69110, 139.70040, 'Full Shaft EV', '-2;1', 'w'], 1, 'elevator')
  ];
  assert.equal(sf.formatFloorSpan(evUnpacked[0].floors), '1F ↔ 2F');
  assert.equal(sf.formatFloorSpan(evUnpacked[1].floors), 'B2F ↔ 2F');
  assert.equal(sf.elevatorConnectsFloor(evUnpacked[1], -1), true, 'B2F–2F elevator spans intermediate B1F');
  assert.equal(sf.elevatorConnectsFloor(evUnpacked[0], -2), false, '1F–2F elevator does not reach B2F');
  const connEv = sf.findConnectingElevator(evUnpacked, -2, 1);
  assert.ok(connEv && connEv.item && connEv.item.name === 'Full Shaft EV' && connEv.connectsBoth === true, 'Should pick connecting elevator spanning B2F -> 1F over closer 1F-2F elevator');

  const exUnpacked = [
    sf.unpackAccessRow(shinjuku, [35.6909, 139.7009, 'JR中央東口', '0', 'tw'], 0, 'exit'),
    sf.unpackAccessRow(shinjuku, [35.6902, 139.7002, 'A12 (西口)', '-1', 's'], 1, 'exit'),
    sf.unpackAccessRow(shinjuku, [35.6895, 139.7004, '南口改札', '1', 'tw'], 2, 'exit')
  ];
  assert.deepEqual(sf.filterExits(exUnpacked, 'đông', false).map((x) => x.name), ['JR中央東口']);
  assert.deepEqual(sf.filterExits(exUnpacked, 'south', false).map((x) => x.name), ['南口改札']);
  assert.deepEqual(sf.filterExits(exUnpacked, 'a12', false).map((x) => x.name), ['A12 (西口)']);
  assert.equal(sf.filterExits(exUnpacked, '', true).length, 2, 'Wheelchair filter keeps only flag w exits');
  assert.ok(sf.ASK_ELEV_CARD && sf.ASK_ELEV_CARD.ja.includes('エレベーター'));
  assert.ok(sf.ASK_EXIT_CARD && sf.ASK_EXIT_CARD.ja.includes('出口'));

  // 3. WCPrefectures bounding boxes & 0.25-deg offline tile mapper across all 47 prefectures
  assert.equal(pref.PREFS.length, 47);
  assert.ok(Array.isArray(pref.POPULAR_IDS) && pref.POPULAR_IDS.length >= 8);
  assert.ok(pref.POPULAR_IDS.includes('13') && pref.POPULAR_IDS.includes('27'));
  const tileSets = {};
  for (const p of pref.PREFS) {
    assert.ok(Array.isArray(p.b) && p.b.length === 4, `Missing bounds on ${p.en}`);
    const [minLa, minLo, maxLa, maxLo] = p.b;
    assert.ok(minLa < maxLa && minLo < maxLo, `Invalid bounds order on ${p.en}`);
    assert.ok(p.lat >= minLa && p.lat <= maxLa && p.lon >= minLo && p.lon <= maxLo, `Capital outside bounds for ${p.en}`);
    const info = pref.getPrefectureTileKeys(p, osmIdx);
    assert.ok(info.tileKeys.length >= 10, `Expected >=10 tiles for ${p.en}, got ${info.tileKeys.length}`);
    assert.ok(info.toiletCount > 0, `Expected >0 toilets for ${p.en}`);
    assert.ok(info.estKb >= 1, `Expected estKb >=1 for ${p.en}`);
    tileSets[p.id] = new Set(info.tileKeys);
  }
  for (const a of pref.PREFS) {
    for (const b of pref.PREFS) {
      if (a.id === b.id) continue;
      let allIn = true;
      for (const k of tileSets[a.id]) {
        if (!tileSets[b.id].has(k)) { allIn = false; break; }
      }
      assert.equal(allIn, false, `${a.en} tile set should not be a strict subset of ${b.en}`);
    }
  }

  // 4. End-to-end WCOfflinePacks CacheStorage runtime test (Tokyo download, Kanagawa download, shared border preservation on remove)
  const cacheStore = new Map();
  const mockCache = {
    put: async (url, res) => { cacheStore.set(typeof url === 'string' ? url : url.url, res); },
    keys: async () => Array.from(cacheStore.keys()).map((u) => ({ url: u })),
    delete: async (req) => cacheStore.delete(typeof req === 'string' ? req : req.url)
  };
  const mockEl = () => ({
    hidden: false, textContent: '', className: '', value: '', open: false, isConnected: true,
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {}, getAttribute() { return ''; },
    addEventListener() {}, appendChild() {}, insertBefore() {}
  });
  const sandbox = {
    console, setTimeout, clearTimeout, URL, URLSearchParams, Promise, Object, Array, Number, String, Math, Error, isFinite, encodeURIComponent,
    location: { href: 'https://trantoan98.github.io/wc/', origin: 'https://trantoan98.github.io', pathname: '/wc/', search: '', hash: '' },
    navigator: { onLine: true, language: 'vi', languages: ['vi'], userAgent: 'node', platform: 'Linux', maxTouchPoints: 0 },
    localStorage: { getItem() { return null; }, setItem() {} },
    document: {
      documentElement: { lang: 'vi' }, title: '', head: { appendChild() {} },
      querySelector: mockEl, querySelectorAll: () => [], getElementById: () => null,
      createElement: mockEl, addEventListener() {}
    },
    caches: { open: async () => mockCache },
    fetch: async (rel) => {
      const cleanRel = String(rel).replace(/^https:\/\/trantoan98\.github\.io\/wc\//, '');
      const txt = fs.readFileSync(path.join(ROOT, cleanRel), 'utf8');
      const makeRes = () => {
        const r = {
          ok: true,
          status: 200,
          bodyUsed: false,
          clone() {
            if (r.bodyUsed) throw new TypeError('Response body is already used');
            return makeRes();
          },
          json: async () => {
            if (r.bodyUsed) throw new TypeError('Response body is already used');
            r.bodyUsed = true;
            return JSON.parse(txt);
          }
        };
        return r;
      };
      return makeRes();
    },
    WCPrefectures: pref
  };
  sandbox.window = sandbox;
  sandbox.window.addEventListener = () => {};
  vm.runInNewContext(appSrc, sandbox);
  const packs = sandbox.window.WCOfflinePacks;
  assert.ok(packs && typeof packs.downloadPrefecture === 'function');

  const rTokyo = await packs.downloadPrefecture('13');
  assert.equal(rTokyo.total, 10);
  assert.equal(rTokyo.done, 10);
  assert.equal(rTokyo.failed, 0);
  assert.equal(cacheStore.size, 10);
  let snap = await packs.getAllPrefStats();
  assert.equal(snap.byId['13'].isComplete, true);
  assert.equal(snap.downloaded.map((x) => x.pref.id).join(','), '13');

  const rKana = await packs.downloadPrefecture('14');
  assert.equal(rKana.failed, 0);
  snap = await packs.getAllPrefStats();
  assert.equal(snap.byId['13'].isComplete, true);
  assert.equal(snap.byId['14'].isComplete, true);

  const rmKana = await packs.removePrefecture('14');
  assert.ok(rmKana.removed > 0);
  snap = await packs.getAllPrefStats();
  assert.equal(snap.byId['14'].isComplete, false);
  assert.equal(snap.byId['13'].isComplete, true, 'Removing Kanagawa must preserve Tokyo shared border tiles');
  assert.equal(cacheStore.size, 10);

  const rmTokyo = await packs.removePrefecture('13');
  assert.equal(rmTokyo.removed, 10);
  assert.equal(cacheStore.size, 0);

  // 5. App, Favorites, SW & Workflow wiring checks
  assert.match(appSrc, /window\.WCOfflinePacks\s*=/);
  assert.match(appSrc, /X-WC-Pack/);
  assert.match(swSrc, /X-WC-Pack/);
  assert.match(appSrc, /#offline-wc \.guide-body/);
  assert.match(favSrc, /WCOfflinePacks\.renderPrefPackWidget/);
  assert.match(favSrc, /WCOfflinePacks\.clearMemoryTileCache/);
  assert.match(updSrc, /build_station_floors\.py\s+--fetch-access/);
});

// 38. wc-v27 full live-site audit fixes (#1-#13)
test('wc-v27 audit fixes: exit floor accuracy, CORS mirrors, Top Layer toast, dynamic badges, iOS TTS, camera OCR guard, 1-Kanji search & SEO', () => {
  const sf = require(path.join(ROOT, 'assets/js/station-floors.js'));
  const st = require(path.join(ROOT, 'assets/js/stations.js'));
  const pv = require(path.join(ROOT, 'assets/js/providers.js'));
  const sfData = readJson('data/station-floors.json');
  const stRows = readJson('data/stations.json').items;
  const appSrc = read('assets/js/app.js');
  const cssSrc = read('assets/css/style.css');
  const mapsSrc = read('assets/js/maps.js');
  const nbSrc = read('assets/js/nearby.js');
  const camSrc = read('assets/js/camera.js');
  const favSrc = read('assets/js/favorites.js');
  const emgSrc = read('assets/js/emergency.js');
  const spSrc = read('assets/js/speech.js');
  const vnSrc = read('assets/js/voice-nav.js');
  const pyToil = read('scripts/build_toilets.py');
  const pySf = read('scripts/build_station_floors.py');

  // 1. No misclassified B1-B9 exit refs as basement floors in dataset or JS/Python parsers
  let badExits = 0;
  for (const rows of Object.values(sfData.exits || {})) {
    for (const r of rows) {
      if (r[3] && /^B[1-9]F$/.test(r[3]) && !/B[1-9]F|地下[1-9][階F]/i.test(String(r[2] || ''))) badExits++;
    }
  }
  assert.equal(badExits, 0, `Expected 0 misclassified B1-B9 exit floors, got ${badExits}`);
  const shibuya = { lat: 35.658, lon: 139.7016, ja: '渋谷駅', en: 'Shibuya Station' };
  assert.deepEqual(sf.unpackAccessRow(shibuya, [35.658, 139.701, '出口 B7', '', 's'], 0, 'exit').floors, []);
  assert.deepEqual(sf.parseFloors('', '渋谷駅 B2F WC'), [{ num: -2, label: 'B2F' }]);
  assert.match(pySf, /B\(\[1-9\]\)F\(/);

  // 2. CORS-blocked overpass.private.coffee removed from OVERPASS_URLS
  assert.ok(!pv.OVERPASS_URLS.some((u) => u.includes('overpass.private.coffee')));

  // 3. Top Layer toast (Popover API + dialog fallback), dynamic canonical, and dirty Personal tab flush
  assert.match(appSrc, /showPopover/);
  assert.match(cssSrc, /\.toast:popover-open/);
  assert.match(appSrc, /link\[rel="canonical"\]/);
  assert.match(appSrc, /WCFavorites\.renderIfDirty/);

  // 4. Dynamic badges, QLever baby/24h tags, toilets:ostomy in build_toilets.py
  assert.equal(typeof pv.buildItemBadges, 'function');
  const qBaby = pv.buildQleverQuery('babyToilet', 35.69, 139.70, 800);
  const q24 = pv.buildQleverQuery('toilet24h', 35.69, 139.70, 800);
  assert.match(qBaby, /changing_table/);
  assert.match(q24, /00:00-24:00/);
  assert.match(pyToil, /toilets:ostomy/);

  // 5. Medium fixes wiring (travelMode reset, pinPicker, gpsDotMarker, resumeAudio, camera ocrReqId, emergency button sync, speech fallbackCopy, favorites lazy panel)
  assert.match(mapsSrc, /else travelMode = 'walk';/);
  assert.match(mapsSrc, /currentCat = null;\s*setCustomOrigin/);
  assert.match(mapsSrc, /WCVoiceNav\.resumeAudio\(\)/);
  assert.match(mapsSrc, /if \(gpsDotMarker && map\)/);
  assert.match(camSrc, /ocrReqId/);
  assert.match(emgSrc, /el\.compassBtn = cmp/);
  assert.match(spSrc, /var host = \(stage && stage\.open\) \? stage : document\.body/);
  assert.match(vnSrc, /var prime = new window\.SpeechSynthesisUtterance\(''\)/);
  assert.match(favSrc, /panelDirty/);
  assert.match(favSrc, /labelKey/);
  assert.match(nbSrc, /s\.split\('\{' \+ k \+ '\}'\)\.join/);

  // 6. 1-character Kanji station search (灘, 蕨, 森)
  st.setData(stRows);
  assert.ok(st.searchSync('森', 5).some((x) => x.ja === '森駅'));
  assert.ok(st.searchSync('蕨', 5).some((x) => x.ja === '蕨駅'));
  assert.ok(st.searchSync('灘', 5).some((x) => x.ja === '灘駅'));
});

// 39. wc-v29 follow-up audit fixes
test('wc-v29 fixes: station-floors 1-Kanji search, floor reset, access-only header, QLever OPTIONAL bindings, cbChanged dedupe, sitemap canonical', () => {
  const sfSrc = read('assets/js/station-floors.js');
  const pvSrc = read('assets/js/providers.js');
  const appSrc = read('assets/js/app.js');
  const favSrc = read('assets/js/favorites.js');
  const swSrc = read('sw.js');

  assert.match(swSrc, /const\s+VERSION\s*=\s*'wc-v37'/);
  assert.match(favSrc, /var\s+APP_VERSION\s*=\s*'wc-v37'/);

  // 1. 1-char Kanji search inside station-floors picker
  assert.match(sfSrc, /if\s*\(q\.length\s*<\s*2\s*&&\s*!\/\[\\u4E00-\\u9FFF\]\/\.test\(q\)\)/);

  // 2. Access-only stations (0 WC but has elevators/exits) display localized counts in header
  assert.match(sfSrc, /else\s+if\s*\(elevators\.length\s*\|\|\s*exits\.length\)/);
  assert.match(sfSrc, /accessParts\.push\('🛗 '\s*\+\s*nt\('sfTabElevators'\)/);
  assert.match(sfSrc, /accessParts\.push\('🚪 '\s*\+\s*nt\('sfTabExits'\)/);

  // 3. Reset currentFloorNum when switching stations
  const resets = sfSrc.match(/activeStation\s*=\s*(?:st|found|nearSt);\s*currentFloorNum\s*=\s*null;/g) || [];
  assert.equal(resets.length, 3, `Expected 3 station-switch currentFloorNum resets, got ${resets.length}`);

  // 4. QLever OPTIONAL bindings match filter tags (toilets:changing_table, ostomate, ostomy)
  assert.match(pvSrc, /\?tctable/);
  assert.match(pvSrc, /Key:toilets:changing_table>\s*\?tctable/);
  assert.match(pvSrc, /\['tctable',\s*'toilets:changing_table'\]/);
  assert.match(pvSrc, /osmkey:ostomate\s*\?ostomateRaw/);
  assert.match(pvSrc, /osmkey:ostomy\s*\?ostomyRaw/);
  assert.match(pvSrc, /\['ostomateRaw',\s*'ostomate'\]/);
  assert.match(pvSrc, /\['ostomyRaw',\s*'ostomy'\]/);

  // 5. Widget cbChanged signature guard avoids redundant CacheStorage scans
  assert.match(appSrc, /function\s+snapSig\(s\)/);
  assert.match(appSrc, /cbChanged\s*&&\s*sig\s*!==\s*lastSnapSig/);
});

// 40. Full-app strict-mode boot & urgent-compass-btn regression guard (catches wc-v27 ReferenceError: panelDirty)
await testAsync('Full app boot initializes all modules without throwing and urgent-compass-btn opens emergency sheet', async () => {
  const htmlSrc = read('index.html');
  const scriptSrcs = [...htmlSrc.matchAll(/<script[^>]*defer[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scriptSrcs.length >= 15, `Expected deferred scripts, got ${scriptSrcs.length}`);

  const elsById = new Map();
  function makeEl(tag, id = '') {
    const listeners = {}, attrs = {};
    let _text = '';
    return {
      tagName: tag.toUpperCase(), id, className: '', value: '', href: '', hidden: false, open: false,
      isConnected: true, children: [], parentNode: null, style: {}, options: [],
      get childNodes() { return this.children; },
      get textContent() { return _text; },
      set textContent(v) { _text = String(v ?? ''); if (_text === '') this.children = []; },
      classList: {
        _s: new Set(),
        add(...cs) { cs.forEach((c) => this._s.add(c)); },
        remove(...cs) { cs.forEach((c) => this._s.delete(c)); },
        toggle(c, f) { if (f === undefined) { if (this._s.has(c)) this._s.delete(c); else this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); },
        contains(c) { return this._s.has(c); }
      },
      setAttribute(k, v) { attrs[k] = String(v); },
      setAttributeNS(_ns, k, v) { attrs[k] = String(v); },
      getAttribute(k) { return k in attrs ? attrs[k] : null; },
      removeAttribute(k) { delete attrs[k]; },
      appendChild(c) { if (c) { c.parentNode = this; this.children.push(c); } return c; },
      insertBefore(c) { if (c) { c.parentNode = this; this.children.push(c); } return c; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; },
      addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
      removeEventListener() {},
      _emit(ev, e) { (listeners[ev] || []).forEach((fn) => fn(e || { target: this, preventDefault() {} })); },
      querySelector: () => null,
      querySelectorAll: () => [],
      matches: () => false,
      showModal() { this.open = true; },
      close() { this.open = false; this._emit('close'); },
      showPopover() {},
      hidePopover() {},
      focus() {},
      getBoundingClientRect: () => ({ width: 390, height: 48, top: 0, left: 0 })
    };
  }
  for (const m of htmlSrc.matchAll(/<([a-zA-Z0-9-]+)[^>]*\bid="([^"]+)"/g)) {
    elsById.set(m[2], makeEl(m[1], m[2]));
  }
  const sb = {
    console: { log: () => {}, warn: () => {}, error: () => {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
    Date, Math, JSON, Object, Array, String, Number, Boolean, Promise, Error, RegExp, URL, URLSearchParams,
    encodeURIComponent, decodeURIComponent, parseFloat, parseInt, isFinite, isNaN,
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
    location: { href: 'https://trantoan98.github.io/wc/', origin: 'https://trantoan98.github.io', pathname: '/wc/', search: '', hash: '', reload() {} },
    history: { replaceState() {}, pushState() {} },
    localStorage: { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
    navigator: {
      onLine: true, language: 'vi', languages: ['vi'],
      geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude: 35.6908, longitude: 139.7003, accuracy: 20 } }), watchPosition: () => 1, clearWatch: () => {} },
      storage: { persist: () => Promise.resolve(true) }
    },
    document: {
      documentElement: makeEl('html'), head: makeEl('head'), body: makeEl('body'), title: '', visibilityState: 'visible',
      getElementById: (id) => elsById.get(id) || null,
      querySelector: (sel) => (sel.startsWith('#') && /^#[a-zA-Z0-9_-]+$/.test(sel)) ? (elsById.get(sel.slice(1)) || null) : null,
      querySelectorAll: () => [],
      createElement: (tag) => makeEl(tag),
      createElementNS: (_ns, tag) => makeEl(tag),
      createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
      addEventListener: () => {},
      removeEventListener: () => {}
    },
    caches: {
      open: () => Promise.resolve({ keys: () => Promise.resolve([]), put: () => Promise.resolve(), match: () => Promise.resolve(undefined), delete: () => Promise.resolve(true) }),
      keys: () => Promise.resolve([]),
      delete: () => Promise.resolve(true)
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    DeviceOrientationEvent: function () {},
    addEventListener: () => {},
    removeEventListener: () => {},
    scrollTo: () => {},
    fetch: (url) => {
      const u = String(url);
      if (u.startsWith('data/') && exists(u)) {
        const txt = read(u);
        return Promise.resolve({ ok: true, status: 200, clone() { return this; }, json: () => Promise.resolve(JSON.parse(txt)), text: () => Promise.resolve(txt) });
      }
      return Promise.resolve({ ok: true, status: 200, clone() { return this; }, json: () => Promise.resolve({ elements: [], results: { bindings: [] }, routes: [], distances: [], durations: [] }) });
    }
  };
  sb.window = sb; sb.self = sb; sb.globalThis = sb;
  for (const s of scriptSrcs) {
    vm.runInNewContext(read(s), sb, { filename: s });
  }
  await new Promise((r) => setTimeout(r, 120));

  const urgentBtn = elsById.get('urgent-compass-btn');
  assert.ok(urgentBtn.textContent.includes('Gấp lắm'), `Boot aborted before WCEmergency.init (urgentBtn="${urgentBtn.textContent}")`);
  assert.equal(elsById.get('offline').hidden, true, 'App boot caught an error and showed #offline');
  assert.equal(elsById.get('care-strip').children.length, 3, 'Expected 3 care cards rendered');

  urgentBtn._emit('click');
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(elsById.get('emergency-sheet').open, true, 'Clicking urgent-compass-btn did not open #emergency-sheet');

  sb.WCFavorites.addHistory({ type: 'cat', cat: 'konbini', labelKey: 'konbini', label: 'Konbini' });
  sb.WCFavorites.renderIfDirty();
  assert.ok(sb.WCFavorites.buildFeedbackUrl().includes('wc-v37'));
});

// 41. wc-v30 fixes: CSP fonts/Leaflet/PMTiles, SW/app version bump, and real PMTiles/XYZ map layer wiring
await testAsync('wc-v30 fixes: CSP permits Google Fonts, jsDelivr CSS & custom tile URLs; WCOfflineMap renders PMTiles/XYZ in WCMaps', async () => {
  const html = read('index.html');
  const mapsSrc = read('assets/js/maps.js');
  const om = require(path.join(ROOT, 'assets/js/offline-map.js'));

  // 1. CSP allows Myanmar/Nepali Google Fonts, Leaflet CDN CSS, and HTTPS/localhost PMTiles/XYZ tiles
  const cspMatch = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);
  assert.ok(cspMatch, 'Missing Content-Security-Policy meta tag');
  const csp = cspMatch[1];
  assert.match(csp, /style-src[^;]*https:\/\/fonts\.googleapis\.com/);
  assert.match(csp, /style-src[^;]*https:\/\/cdn\.jsdelivr\.net/);
  assert.match(csp, /font-src[^;]*https:\/\/fonts\.gstatic\.com/);
  assert.match(csp, /connect-src[^;]*\bhttps:/);
  assert.match(csp, /img-src[^;]*\bhttps:/);

  // 2. WCOfflineMap URL validation (preserves {z}/{x}/{y}), classification, change notifications, and layer builders
  assert.equal(om.validateUrl('https://tiles.example.com/{z}/{x}/{y}.png'), 'https://tiles.example.com/{z}/{x}/{y}.png');
  assert.equal(om.validateUrl('https://example.com/japan.pmtiles'), 'https://example.com/japan.pmtiles');
  assert.equal(om.validateUrl('javascript:alert(1)'), null);
  assert.equal(om.classifyTileUrl(''), 'none');
  assert.equal(om.classifyTileUrl('https://tiles.example.com/{z}/{x}/{y}.png'), 'xyz');
  assert.equal(om.classifyTileUrl('https://tiles.example.com/{z}/{x}/{y}.mvt'), 'pmtiles');
  assert.equal(om.classifyTileUrl('https://example.com/japan.pmtiles'), 'pmtiles');

  const origLS = globalThis.localStorage;
  const origWin = globalThis.window;
  const mem = new Map();
  let notified = [];
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  const unsub = om.onChange((u) => notified.push(u));
  try {
    assert.equal(om.setPmtilesUrl('https://example.com/tokyo.pmtiles'), true);
    assert.equal(om.getPmtilesUrl(), 'https://example.com/tokyo.pmtiles');
    assert.deepEqual(notified, ['https://example.com/tokyo.pmtiles']);

    // XYZ raster tile URL builds L.tileLayer directly
    let tileArgs = null;
    const fakeL = {
      tileLayer: (url, opts) => { tileArgs = { url, opts }; return { _kind: 'xyz', url }; }
    };
    const xyzLayer = await om.createCustomLayer(fakeL, 'https://tiles.example.com/{z}/{x}/{y}.png', { lang: 'ja' });
    assert.equal(xyzLayer._kind, 'xyz');
    assert.equal(tileArgs.url, 'https://tiles.example.com/{z}/{x}/{y}.png');

    // PMTiles URL builds protomapsL.leafletLayer with light flavor (dark CSS handles inversion) and normalized lang
    let pmArgs = null;
    globalThis.window = {
      protomapsL: {
        leafletLayer: (opts) => { pmArgs = opts; return { _kind: 'pmtiles', opts }; }
      }
    };
    const pmLayer = await om.createCustomLayer(fakeL, 'https://example.com/tokyo.pmtiles', { lang: 'pt-BR' });
    assert.equal(pmLayer._kind, 'pmtiles');
    assert.equal(pmArgs.url, 'https://example.com/tokyo.pmtiles');
    assert.equal(pmArgs.flavor, 'light');
    assert.equal(pmArgs.lang, 'pt');

    assert.equal(om.setPmtilesUrl(''), true);
    assert.equal(om.getPmtilesUrl(), '');
    assert.deepEqual(notified, ['https://example.com/tokyo.pmtiles', '']);
  } finally {
    unsub();
    globalThis.localStorage = origLS;
    globalThis.window = origWin;
  }

  // 3. WCMaps wires WCOfflineMap.getPmtilesUrl, createCustomLayer, and onChange into ensureMap
  assert.match(mapsSrc, /function\s+syncBaseTileLayer/);
  assert.match(mapsSrc, /WCOfflineMap\.getPmtilesUrl/);
  assert.match(mapsSrc, /WCOfflineMap\.createCustomLayer/);
  assert.match(mapsSrc, /WCOfflineMap\.onChange/);
});

// 42. wc-v31 fixes (#4-#9): auto-clear triggers, Camera OCR edit & langPref, Personal accordion state, 6 settings backup/reset, voice silence timer & toast, 16-item home grid
test('wc-v31 fixes (#4-#9): auto-clear, Camera OCR edit/langPref, accordion preserve, 6-setting backup/clear, voice timer/toast, 16-item home grid', () => {
  const html = read('index.html');
  const mapsSrc = read('assets/js/maps.js');
  const appSrc = read('assets/js/app.js');
  const camSrc = read('assets/js/camera.js');
  const geoSrc = read('assets/js/geocode.js');
  const favSrc = read('assets/js/favorites.js');
  const vsSrc = read('assets/js/voice-search.js');
  const fav = require(path.join(ROOT, 'assets/js/favorites.js'));

  // #4: Auto-clear triggered on setCustomOrigin & Camera OCR onRecognized
  assert.match(mapsSrc, /function\s+setCustomOrigin[\s\S]{0,400}WCAddrAutoClear\.scheduleClear/);
  assert.match(appSrc, /onRecognized:[\s\S]{0,500}WCAddrAutoClear\.scheduleClear/);

  // #5: Camera OCR clears stale verify UI on edit/clear and passes langPref to WCGeocode.search
  assert.match(camSrc, /WCGeocode\.search\(q,\s*\{\s*langPref:/);
  assert.match(geoSrc, /cfg\.langPref\s*\|\|\s*cfg\.lang/);
  assert.match(camSrc, /el\.resultInput\.addEventListener\('input',[\s\S]{0,200}clearVerifyUi\(\)/);
  assert.match(camSrc, /el\.resultClear\.addEventListener\('click',[\s\S]{0,200}clearVerifyUi\(\)/);

  // #6: Personal panel preserves open accordion groups on re-render
  assert.match(favSrc, /var\s+openGroups\s*=\s*\{\}/);
  assert.match(favSrc, /if\s*\(openGroups\[id\]\)\s*det\.open\s*=\s*true/);

  // #7: Clear All Data & JSON Backup cover all 6 new settings
  for (const k of ['wc-a11y', 'wc-addr-autoclear', 'wc-voice-autostop', 'wc-cam-autocap', 'wc-cam-autodelay', 'wc-pmtiles-url']) {
    assert.ok(Object.values(fav.EXTRA_SETTING_KEYS).includes(k), `Missing EXTRA_SETTING_KEYS entry: ${k}`);
  }
  const parsed = fav.parseBackupPayload(JSON.stringify({
    app: 'wc-gan-day',
    version: 3,
    a11y: { fontPercent: 120, highContrast: true },
    addrAutoClear: { enabled: false, seconds: 25 },
    voiceAutoStop: { enabled: true, seconds: 18 },
    camAutoCapture: true,
    camAutoDelay: 7,
    pmtilesUrl: 'https://tiles.example.com/{z}/{x}/{y}.png'
  }));
  assert.ok(parsed);
  assert.equal(parsed.a11y.fontPercent, 120);
  assert.equal(parsed.a11y.highContrast, true);
  assert.deepEqual(parsed.addrAutoClear, { enabled: false, seconds: 25 });
  assert.deepEqual(parsed.voiceAutoStop, { enabled: true, seconds: 18 });
  assert.equal(parsed.camAutoCapture, true);
  assert.equal(parsed.camAutoDelay, 7);
  assert.equal(parsed.pmtilesUrl, 'https://tiles.example.com/{z}/{x}/{y}.png');

  // Invalid PMTiles URL in backup is ignored safely
  const badUrlParsed = fav.parseBackupPayload(JSON.stringify({ app: 'wc-gan-day', pmtilesUrl: 'javascript:alert(1)' }));
  assert.equal(badUrlParsed.pmtilesUrl, undefined);

  // Export payload builder roundtrip from localStorage
  const origLS = globalThis.localStorage;
  const mem = new Map([
    ['wc-a11y', JSON.stringify({ fontPercent: 115, highContrast: true })],
    ['wc-addr-autoclear', JSON.stringify({ enabled: true, seconds: 20 })],
    ['wc-voice-autostop', JSON.stringify({ enabled: false, seconds: 12 })],
    ['wc-cam-autocap', '1'],
    ['wc-cam-autodelay', '6'],
    ['wc-pmtiles-url', 'https://example.com/tokyo.pmtiles']
  ]);
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  try {
    const exported = fav.buildBackupPayload();
    assert.equal(exported.a11y.fontPercent, 115);
    assert.equal(exported.a11y.highContrast, true);
    assert.deepEqual(exported.addrAutoClear, { enabled: true, seconds: 20 });
    assert.deepEqual(exported.voiceAutoStop, { enabled: false, seconds: 12 });
    assert.equal(exported.camAutoCapture, true);
    assert.equal(exported.camAutoDelay, 6);
    assert.equal(exported.pmtilesUrl, 'https://example.com/tokyo.pmtiles');
  } finally {
    globalThis.localStorage = origLS;
  }

  // #8: Voice search restarts silence timer via syncAutoStop and shares window.WCToast
  assert.match(appSrc, /window\.WCToast\s*=\s*toast/);
  assert.match(vsSrc, /window\.WCToast/);
  assert.match(vsSrc, /function\s+syncAutoStop/);
  assert.match(vsSrc, /activeResetSilence\s*=\s*resetSilenceTimer/);

  // #9: All 6 extra utilities live in #other-grid and DEFAULT_GRID_ORDER (16 total)
  assert.doesNotMatch(html, /id="extra-other-grid"/);
  assert.equal(fav.DEFAULT_GRID_ORDER.length, 16);
  for (const cat of ['evacuationShelter', 'aed', 'drinkingWater', 'coinLocker', 'freeWifi', 'smokingArea']) {
    assert.ok(fav.DEFAULT_GRID_ORDER.includes(cat), `DEFAULT_GRID_ORDER missing ${cat}`);
  }
});

// 43. wc-v32 fixes (#10-#13): external SVG sprite, 10-lang translations + skip-link sync, speech zero-404 guard, real CI lint & strict E2E
test('wc-v32 fixes (#10-#13): external sprite.svg (<45KB HTML), 10-lang i18n + WCA11y.apply, zero-404 speech guard, CI lint & E2E', () => {
  const html = read('index.html');
  const htmlSize = fs.statSync(path.join(ROOT, 'index.html')).size;
  const swSrc = read('sw.js');
  const appSrc = read('assets/js/app.js');
  const spSrc = read('assets/js/speech.js');
  const camSrc = read('assets/js/camera.js');
  const vsSrc = read('assets/js/voice-search.js');
  const acSrc = read('assets/js/addr-autoclear.js');
  const omSrc = read('assets/js/offline-map.js');
  const favSrc = read('assets/js/favorites.js');
  const ciSrc = read('.github/workflows/ci.yml');
  const a11y = require(path.join(ROOT, 'assets/js/a11y.js'));
  const om = require(path.join(ROOT, 'assets/js/offline-map.js'));

  // #10: External SVG sprite extracted, index.html lean (<45KB), sprite precached in SW
  assert.ok(exists('assets/icons/sprite.svg'), 'Missing external assets/icons/sprite.svg');
  assert.ok(htmlSize < 45000, `Expected index.html <45KB after sprite extraction, got ${htmlSize} bytes`);
  assert.doesNotMatch(html, /<symbol\s+id="/, 'index.html should no longer inline <symbol> definitions');
  assert.ok(swSrc.includes("'assets/icons/sprite.svg'"), 'sw.js CORE missing assets/icons/sprite.svg');

  // #11: All 10 languages present in camera, voice-search, addr-autoclear, offline-map, favorites GROUP_LABELS; WCA11y.apply called in applyPack & handles zh-CN
  for (const lang of LANGS) {
    const keyPattern = lang.includes('-') ? new RegExp(`'${lang}':\\s*\\{`) : new RegExp(`\\b${lang}:\\s*\\{`);
    assert.match(camSrc, keyPattern, `camera.js missing language ${lang}`);
    assert.match(vsSrc, keyPattern, `voice-search.js missing language ${lang}`);
    assert.match(acSrc, keyPattern, `addr-autoclear.js missing language ${lang}`);
    assert.match(omSrc, keyPattern, `offline-map.js missing language ${lang}`);
    assert.match(favSrc, keyPattern, `favorites.js GROUP_LABELS missing language ${lang}`);
  }
  assert.match(appSrc, /function\s+applyPack[\s\S]{0,1600}WCA11y\.apply/);
  assert.equal(a11y.label('skip', 'zh-CN'), '跳至主要内容');
  assert.equal(a11y.label('skip', 'pt-BR'), 'Pular para o conteúdo principal');
  assert.equal(om.label('title', 'zh-CN'), '离线底图 (PMTiles / XYZ)');
  assert.equal(om.label('title', 'my'), 'အော့ဖ်လိုင်း အခြေခံမြေပုံ (PMTiles / XYZ)');

  // #12: speech.js gates MP3 fetch on AVAILABLE_AUDIO so no 404 requests fire when no MP3s exist
  assert.match(spSrc, /var\s+AVAILABLE_AUDIO\s*=/);
  assert.match(spSrc, /if\s*\(hasPrebuilt\s*&&\s*typeof\s+Audio\s*===\s*'function'/);

  // #13: CI actually runs ESLint and does not ignore Playwright E2E failures
  assert.match(ciSrc, /npm run lint/);
  assert.doesNotMatch(ciSrc, /continue-on-error:\s*true/);
});

// 44. wc-v33 features: GSI shelters + P2PQuake alerts, 19 pre-generated JP MP3s, IndexedDB PMTiles & multilingual voice commands
test('wc-v33 features: GSI shelters + P2PQuake, 19 JP phrase MP3s, IndexedDB PMTiles & multilingual voice commands', () => {
  const swSrc = read('sw.js');
  const spSrc = read('assets/js/speech.js');
  const wfSrc = read('.github/workflows/update-toilets.yml');
  const dis = require(path.join(ROOT, 'assets/js/disaster.js'));
  const om = require(path.join(ROOT, 'assets/js/offline-map.js'));
  const vs = require(path.join(ROOT, 'assets/js/voice-search.js'));

  // 1. GSI offline evacuation shelters + P2PQuake alert parser
  assert.ok(exists('data/shelters/index.json'), 'Missing data/shelters/index.json');
  const shIdx = readJson('data/shelters/index.json');
  assert.ok(shIdx.total >= 20000, `Expected >=20000 shelters, got ${shIdx.total}`);
  const sampleTiles = Object.keys(shIdx.tiles || {});
  assert.ok(sampleTiles.length > 0, 'Expected non-empty shelter tiles map');
  const firstTilePath = path.join('data/shelters/tiles', `${sampleTiles[0]}.json`);
  assert.ok(exists(firstTilePath), `Missing shelter tile: ${firstTilePath}`);
  assert.match(wfSrc, /scripts\/build_shelters\.py/);

  assert.equal(dis.formatScale(45), '5-');
  assert.equal(dis.hasTsunamiRisk('None'), false);
  assert.equal(dis.hasTsunamiRisk('Warning'), true);
  const parsedQuake = dis.parseQuakeRecord({
    id: 'q1',
    code: 551,
    earthquake: {
      time: '2026/12/25 10:00:00',
      maxScale: 40,
      domesticTsunami: 'None',
      hypocenter: { name: 'Tokyo Bay', magnitude: 4.8, depth: 30 }
    }
  });
  assert.ok(parsedQuake);
  assert.equal(parsedQuake.place, 'Tokyo Bay');
  assert.equal(parsedQuake.scaleText, '4');
  assert.equal(parsedQuake.isStrong, true);
  assert.equal(parsedQuake.tsunamiRisk, false);
  const matchedKeys = dis.matchShelterTileKeys(shIdx, 35.6896, 139.7006, 8000);
  assert.ok(matchedKeys.length >= 1, 'Expected at least 1 shelter tile near Shinjuku');

  // 2. 19 pre-generated Japanese phrase MP3s + SW AUDIO_CACHE precache
  const expectedAudioIds = [
    'ask-borrow', 'ask-buy', 'ask-key', 'ask-wheelchair', 'ask-baby',
    'way-toilet', 'way-konbini', 'way-station', 'way-minutes',
    'help-general', 'help-sick', 'help-ostomate', 'help-route',
    'issue-paper', 'issue-noflush', 'issue-clogged', 'issue-lock', 'issue-dirty', 'issue-trapped'
  ];
  assert.match(swSrc, /AUDIO_CACHE\s*=\s*'wc-audio-v1'/);
  for (const id of expectedAudioIds) {
    const mp3Rel = `assets/audio/phrases/${id}.mp3`;
    assert.ok(exists(mp3Rel), `Missing phrase audio: ${mp3Rel}`);
    assert.ok(fs.statSync(path.join(ROOT, mp3Rel)).size > 1000, `Phrase audio too small: ${mp3Rel}`);
    assert.ok(swSrc.includes(`'${mp3Rel}'`), `sw.js CORE_AUDIO missing ${mp3Rel}`);
    assert.ok(spSrc.includes(`'${id}'`), `speech.js AVAILABLE_AUDIO missing ${id}`);
  }

  // 3. True offline PMTiles (IndexedDB + BlobSource + SW VENDOR_CACHE)
  for (const fn of ['createBlobSource', 'getLocalMeta', 'saveLocalArchive', 'deleteLocalArchive']) {
    assert.equal(typeof om[fn], 'function', `WCOfflineMap missing ${fn}()`);
  }
  const src = om.createBlobSource('tokyo.pmtiles', { size: 1024, slice: () => ({ arrayBuffer: async () => new ArrayBuffer(0) }) });
  assert.equal(src.getKey(), 'tokyo.pmtiles');
  assert.match(swSrc, /VENDOR_CACHE\s*=\s*'wc-vendor-v1'/);
  assert.match(swSrc, /protomaps-leaflet/);

  // 4. Multilingual voice input (ja-JP, vi-VN, en-US) + quick voice commands
  assert.deepEqual(vs.VOICE_LANGS.map((l) => l.code), ['ja-JP', 'vi-VN', 'en-US']);
  assert.equal(vs.parseVoiceCommand('konbini gần nhất').cat, 'konbini');
  assert.equal(vs.parseVoiceCommand('WC thay tã').cat, 'babyToilet');
  assert.equal(vs.parseVoiceCommand('ga Shinjuku').query, 'Shinjuku station');
  assert.equal(vs.parseVoiceCommand('nơi lánh nạn').cat, 'evacuationShelter');
  assert.equal(vs.parseVoiceCommand('gấp lắm').kind, 'urgent');
  assert.equal(vs.parseVoiceCommand('新宿駅').query, '新宿駅');

  // 5. Clear-all / backup coverage for wc-v33 keys & protomaps pre-warm
  const fav = require(path.join(ROOT, 'assets/js/favorites.js'));
  const omSrc = read('assets/js/offline-map.js');
  for (const k of ['wc-voice-lang', 'wc-last-quake', 'wc-pmtiles-local-meta']) {
    assert.ok(Object.values(fav.EXTRA_SETTING_KEYS).includes(k), `Missing EXTRA_SETTING_KEYS entry: ${k}`);
  }
  const bk = fav.parseBackupPayload(JSON.stringify({ app: 'wc-gan-day', voiceLang: 'vi-VN' }));
  assert.equal(bk.voiceLang, 'vi-VN');
  assert.equal(fav.parseBackupPayload(JSON.stringify({ app: 'wc-gan-day', voiceLang: 'fr-FR' })).voiceLang, undefined);
  assert.match(omSrc, /saveLocalArchive\(f\)\.then\([\s\S]{0,200}loadProtomaps\(\)/);
});

// 45. wc-v34 features: situation quick filters (#5), 119/110 emergency Japanese address card (#6), camera torch/zoom/QR (#7), offline QR share (#8)
test('wc-v34 features: situation quick filters, 119/110 emergency card, camera torch/zoom/QR & offline QR share', () => {
  const nb = require(path.join(ROOT, 'assets/js/nearby.js'));
  const emg = require(path.join(ROOT, 'assets/js/emergency.js'));
  const geo = require(path.join(ROOT, 'assets/js/geocode.js'));
  const qr = require(path.join(ROOT, 'assets/js/qr.js'));
  const html = read('index.html');
  const camSrc = read('assets/js/camera.js');
  const mapsSrc = read('assets/js/maps.js');
  const favSrc = read('assets/js/favorites.js');
  const swSrc = read('sw.js');

  // #5 Situation quick filters
  assert.ok(html.includes('id="situation-strip"'), 'index.html missing #situation-strip');
  assert.deepEqual(emg.SITUATION_FILTERS.map((x) => x.id), ['rain', 'night', 'baby', 'wheelchair']);
  assert.equal(nb.matchesWcFilter({ isIndoor: true, name: 'Test' }, 'indoor'), true);
  assert.equal(nb.matchesWcFilter({ isIndoor: false, catKey: 'stationToilet', name: '新宿駅' }, 'indoor'), true);
  assert.equal(nb.matchesWcFilter({ isIndoor: false, name: 'Park WC' }, 'indoor'), false);
  assert.equal(nb.matchesWcFilter({ hasNursing: true }, 'baby'), true);
  assert.equal(nb.matchesWcFilter({ isBaby: true }, 'baby'), true);
  assert.equal(nb.matchesWcFilter({ isBaby: false, hasNursing: false }, 'baby'), false);

  // #6 Emergency 119/110 Japanese address card
  assert.equal(typeof geo.reverseJa, 'function', 'WCGeocode.reverseJa missing');
  assert.equal(typeof emg.buildEmergency119Card, 'function', 'WCEmergency.buildEmergency119Card missing');
  assert.match(mapsSrc, /currentCat === 'aed' \|\| currentCat === 'evacuationShelter'/);
  assert.match(read('assets/js/emergency.js'), /tel:119/);
  assert.match(read('assets/js/emergency.js'), /tel:110/);

  // #7 Camera torch, zoom, and BarcodeDetector QR
  for (const id of ['cam-torch-btn', 'cam-zoom-row', 'cam-zoom-slider', 'cam-qr-badge']) {
    assert.ok(html.includes(`id="${id}"`), `index.html missing #${id}`);
  }
  assert.match(camSrc, /BarcodeDetector/);
  assert.match(camSrc, /toggleTorch/);
  assert.match(camSrc, /applyZoom/);
  assert.match(camSrc, /handleQrPayload/);

  // #8 Offline QR code generator & share payload roundtrip
  assert.ok(swSrc.includes("'assets/js/qr.js'"), 'sw.js CORE missing assets/js/qr.js');
  assert.match(favSrc, /openQrShareDialog/);
  const mat = qr.encodeMatrix('https://trantoan98.github.io/wc/');
  assert.ok(mat && mat.size >= 21 && mat.modules.length === mat.size, 'QR matrix invalid');
  // Verify top-left finder pattern corner (7x7 outer ring)
  assert.equal(mat.modules[0][0], 1);
  assert.equal(mat.modules[0][6], 1);
  assert.equal(mat.modules[6][0], 1);
  assert.equal(mat.modules[1][1], 0);
  assert.equal(mat.modules[3][3], 1);

  const sampleBackup = {
    theme: 'dark',
    lang: 'vi',
    voiceLang: 'ja-JP',
    a11y: { fontPercent: 115, highContrast: true },
    favPlaces: [{ lat: 35.6895, lon: 139.6917, label: '新宿駅 WC', sub: 'Tokyo' }],
    placeNotes: [{ lat: 35.6895, lon: 139.6917, label: '新宿駅', text: 'Sạch sẽ, tầng 2', tags: ['clean', 'washlet'] }],
    favPhrases: ['ask-borrow', 'help-general']
  };
  const enc = qr.encodeSharePayload(sampleBackup);
  assert.ok(enc && enc.fits && enc.text.startsWith('WC1:'), 'QR share payload should fit in QR matrix');
  const dec = qr.decodeSharePayload(enc.text);
  assert.equal(dec.app, 'wc-gan-day');
  assert.equal(dec.theme, 'dark');
  assert.equal(dec.lang, 'vi');
  assert.equal(dec.voiceLang, 'ja-JP');
  assert.equal(dec.favPlaces[0].label, '新宿駅 WC');
  assert.equal(dec.placeNotes[0].text, 'Sạch sẽ, tầng 2');
  assert.deepEqual(dec.placeNotes[0].tags, ['clean', 'washlet']);
  assert.deepEqual(dec.favPhrases, ['ask-borrow', 'help-general']);
  assert.equal(qr.decodeSharePayload('INVALID'), null);
});

// 46. wc-v35 features: Supabase Auth adapter (Passkey + Google + Apple + Magic Link) & community SQL schema
test('wc-v35 features: WCAuth adapter, auth-config.js, SW precaching, supabase/schema.sql & SETUP.md', () => {
  const authCfg = require(path.join(ROOT, 'assets/js/auth-config.js'));
  const auth = require(path.join(ROOT, 'assets/js/auth.js'));
  const swSrc = read('sw.js');
  const html = read('index.html');
  const favSrc = read('assets/js/favorites.js');
  const schema = read('supabase/schema.sql');
  const setup = read('supabase/SETUP.md');

  assert.equal(authCfg.provider, 'supabase');
  assert.equal(authCfg.enableGoogle, true);
  assert.equal(authCfg.enablePasskey, true);
  assert.equal(authCfg.enableApple, false); // requires Apple Developer Program ($99/yr)

  for (const fn of [
    'init', 'getConfig', 'saveConfig', 'clearConfig', 'supportsPasskey',
    'signInOAuth', 'signInWithPasskey', 'registerPasskey', 'deletePasskey',
    'signInMagicLink', 'signOut', 'syncUp', 'syncDown',
    'submitReview', 'listReviews', 'submitReport', 'renderAccountSection'
  ]) {
    assert.equal(typeof auth[fn], 'function', `WCAuth missing ${fn}()`);
  }
  assert.equal(auth.getConfig().configured, false);
  assert.equal(auth.saveConfig('http://evil.example.com', 'abc'), false, 'Non-HTTPS URL should be rejected');

  assert.ok(swSrc.includes("'assets/js/auth-config.js'"), 'sw.js CORE missing auth-config.js');
  assert.ok(swSrc.includes("'assets/js/auth.js'"), 'sw.js CORE missing auth.js');
  assert.ok(html.includes('assets/js/auth-config.js'), 'index.html missing auth-config.js');
  assert.ok(html.includes('assets/js/auth.js'), 'index.html missing auth.js');
  assert.match(favSrc, /pg-account/);
  assert.match(favSrc, /WCAuth\.renderAccountSection/);

  // SQL schema has RLS enabled for all 5 tables
  for (const tbl of ['public.profiles', 'public.user_favorites', 'public.user_notes', 'public.wc_reviews', 'public.wc_reports']) {
    assert.ok(schema.includes(`create table if not exists ${tbl}`), `schema.sql missing ${tbl}`);
    assert.ok(schema.includes(`alter table ${tbl} enable row level security;`), `schema.sql missing RLS on ${tbl}`);
  }
  assert.ok(setup.includes('Passkey'), 'SETUP.md missing Passkey guide');
  assert.ok(setup.includes('Google'), 'SETUP.md missing Google guide');
  assert.ok(setup.includes('Apple'), 'SETUP.md missing Apple guide');
});

// 47. wc-v36 features: Community WC reviews (1-5★ + quick tags), issue reports & offline queue
await testAsync('wc-v36 features: WCReviews module, offline queue, summary calculation, schema not_exist & card wiring', async () => {
  const auth = require(path.join(ROOT, 'assets/js/auth.js'));
  const reviews = require(path.join(ROOT, 'assets/js/reviews.js'));
  const schema = read('supabase/schema.sql');
  const swSrc = read('sw.js');
  const html = read('index.html');
  const appSrc = read('assets/js/app.js');
  const nearbySrc = read('assets/js/nearby.js');
  const mapsSrc = read('assets/js/maps.js');
  const cssSrc = read('assets/css/style.css');

  // Auth helpers
  for (const fn of ['listReports', 'fetchPlaceSummaries', 'onAuthChange']) {
    assert.equal(typeof auth[fn], 'function', `WCAuth missing ${fn}()`);
  }
  assert.ok(schema.includes("'not_exist'"), 'schema.sql wc_reports should allow not_exist');

  // Reviews module API & metadata
  for (const fn of [
    'init', 'placeKeyOf', 'getQueue', 'flushQueue', 'getPlaceSummary',
    'loadSummariesForPlaces', 'submitReview', 'submitReport',
    'buildSummaryEl', 'appendCardButtons', 'openReviewDialog', 'openReportDialog'
  ]) {
    assert.equal(typeof reviews[fn], 'function', `WCReviews missing ${fn}()`);
  }

  const tagIds = reviews.REVIEW_TAGS.map((t) => t.id);
  for (const id of ['clean', 'washlet', 'paper']) {
    assert.ok(tagIds.includes(id), `WCReviews REVIEW_TAGS missing ${id}`);
  }
  const repIds = reviews.REPORT_TYPES.map((t) => t.id);
  for (const id of ['closed', 'dirty', 'no_paper', 'not_exist']) {
    assert.ok(repIds.includes(id), `WCReviews REPORT_TYPES missing ${id}`);
  }

  // Test offline queue & optimistic summary calculation with mocked localStorage
  const store = Object.create(null);
  const origLS = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  try {
    const r1 = await reviews.submitReview({ lat: 35.6895, lon: 139.6917, placeName: 'Test WC', rating: 4, tags: ['clean', 'washlet'] });
    const r2 = await reviews.submitReview({ lat: 35.6895, lon: 139.6917, placeName: 'Test WC', rating: 5, tags: ['clean', 'paper'] });
    const rp = await reviews.submitReport({ lat: 35.6895, lon: 139.6917, issueType: 'no_paper', note: 'Hết giấy tầng 1' });
    assert.equal(r1.queued, true);
    assert.equal(r2.queued, true);
    assert.equal(rp.queued, true);
    assert.equal(reviews.getQueue().length, 3);

    const sum = reviews.getPlaceSummary(35.6895, 139.6917);
    assert.equal(sum.reviewCount, 2);
    assert.equal(sum.avgRating, 4.5);
    assert.equal(sum.topTags[0], 'clean');
    assert.equal(sum.reports.length, 1);
    assert.equal(sum.reports[0].issue_type, 'no_paper');
    assert.equal(sum.pendingCount, 3);
  } finally {
    if (origLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = origLS;
  }

  // Wiring checks
  assert.ok(swSrc.includes("'assets/js/reviews.js'"), 'sw.js CORE missing reviews.js');
  assert.ok(swSrc.includes("const VERSION = 'wc-v37'"), 'sw.js VERSION should be bumped to wc-v37');
  assert.ok(html.includes('assets/js/reviews.js'), 'index.html missing reviews.js');
  assert.match(appSrc, /WCReviews\.init/);
  assert.match(nearbySrc, /WCReviews\.buildSummaryEl/);
  assert.match(nearbySrc, /WCReviews\.appendCardButtons/);
  assert.match(nearbySrc, /WCReviews\.loadSummariesForPlaces/);
  assert.match(mapsSrc, /WCReviews\.buildSummaryEl/);
  assert.match(mapsSrc, /WCReviews\.appendCardButtons/);
  assert.match(mapsSrc, /WCReviews\.loadSummariesForPlaces/);
  assert.match(cssSrc, /\.comm-summary/);
  assert.match(cssSrc, /\.rev-star-btn/);
  assert.match(cssSrc, /\.report-types-grid/);
});

// 48. wc-v37 features: Earthquake & Tsunami Web Push (Supabase Edge Function + VAPID) & Periodic Background Sync
test('wc-v37 features: WCDisaster push filters, SW push/periodicsync/notificationclick, Edge Function & schema', () => {
  const dis = require(path.join(ROOT, 'assets/js/disaster.js'));
  const authCfg = require(path.join(ROOT, 'assets/js/auth-config.js'));
  const swSrc = read('sw.js');
  const appSrc = read('assets/js/app.js');
  const cssSrc = read('assets/css/style.css');
  const schema = read('supabase/schema.sql');
  const fnSrc = read('supabase/functions/quake-push/index.ts');
  const pushDoc = read('supabase/PUSH_SETUP.md');

  assert.equal(authCfg.pushFunctionPath, '/functions/v1/quake-push');
  assert.equal(typeof authCfg.vapidPublicKey, 'string');

  for (const fn of [
    'parseTsunamiRecord', 'matchesAlertPrefs', 'urlBase64ToUint8Array',
    'getAlertPrefs', 'saveAlertPrefs', 'enableAlerts', 'disableAlerts', 'openNearestShelter'
  ]) {
    assert.equal(typeof dis[fn], 'function', `WCDisaster missing ${fn}()`);
  }

  // Filter logic: earthquake (code 551) by prefecture + minimum shindo
  const quake = {
    code: 551,
    id: 'q1',
    earthquake: { maxScale: 45, hypocenter: { name: '千葉県北西部' } },
    points: [
      { pref: '千葉県', scale: 45 },
      { pref: '東京都', scale: 30 },
      { pref: '大阪府', scale: 10 }
    ]
  };
  assert.equal(dis.matchesAlertPrefs(quake, { enabled: true, prefJa: '東京都', minScale: 30 }).match, true);
  assert.equal(dis.matchesAlertPrefs(quake, { enabled: true, prefJa: '東京都', minScale: 40 }).match, false);
  assert.equal(dis.matchesAlertPrefs(quake, { enabled: true, prefJa: '大阪府', minScale: 30 }).match, false);
  assert.equal(dis.matchesAlertPrefs(quake, { enabled: true, prefJa: '', minScale: 40 }).match, true);
  assert.equal(dis.matchesAlertPrefs(quake, { enabled: false, prefJa: '', minScale: 10 }).match, false);

  // Filter logic: tsunami (code 552)
  const tsu = { code: 552, id: 't1', cancelled: false, areas: [{ name: '東京都', grade: 'Warning' }] };
  assert.equal(dis.matchesAlertPrefs(tsu, { enabled: true, tsunamiEnabled: true }).match, true);
  assert.equal(dis.matchesAlertPrefs(tsu, { enabled: true, tsunamiEnabled: false }).match, false);
  assert.equal(dis.matchesAlertPrefs({ ...tsu, cancelled: true }, { enabled: true, tsunamiEnabled: true }).match, false);

  // SW handlers & deep-link wiring
  assert.match(swSrc, /addEventListener\('push'/);
  assert.match(swSrc, /addEventListener\('notificationclick'/);
  assert.match(swSrc, /addEventListener\('periodicsync'/);
  assert.ok(swSrc.includes('wc-alert-prefs-v1'), 'sw.js should preserve wc-alert-prefs-v1');
  assert.ok(swSrc.includes('?go=shelter'), 'sw.js notification should deep-link to ?go=shelter');
  assert.match(appSrc, /pendingGo === 'shelter'/);
  assert.match(appSrc, /OPEN_SHELTER/);
  assert.match(cssSrc, /\.quake-alert-fold/);

  // Schema, Edge Function & setup docs
  assert.ok(schema.includes('create table if not exists public.push_subscriptions'));
  assert.ok(schema.includes('create table if not exists public.quake_alert_state'));
  assert.ok(fnSrc.includes('webpush.sendNotification'));
  assert.ok(fnSrc.includes('api.p2pquake.net/v2/history'));
  assert.ok(pushDoc.includes('VAPID'));

  // Regression: shelter route button must pass (origin, dest, 'walk') to WCMaps.openRouteTo
  const disSrc = read('assets/js/disaster.js');
  assert.match(disSrc, /WCMaps\.openRouteTo\(org,\s*dest,\s*'walk'\)/);

  // Regression: prefecture dropdown must read WCPrefectures.PREFS (all 47 prefectures)
  const prefsMod = require(path.join(ROOT, 'assets/js/prefectures.js'));
  assert.equal(Array.isArray(prefsMod.PREFS), true);
  assert.equal(prefsMod.PREFS.length, 47);
  assert.match(disSrc, /WCPrefectures\.PREFS/);
  assert.doesNotMatch(disSrc, /WCPrefectures\.all\(/);

  // Dark-mode contrast + flash/vibrate/multilingual TTS alert engine
  assert.match(cssSrc, /select\.auth-input option/);
  assert.match(cssSrc, /\.alert-flash-overlay/);
  assert.match(cssSrc, /prefers-color-scheme:dark[\s\S]*?\.quake-card/);
  assert.equal(typeof dis.triggerEmergencyAlert, 'function');
  assert.equal(typeof dis.stopEmergencyAlert, 'function');
  assert.equal(typeof dis.speakAlertText, 'function');
  assert.equal(dis.resolveTtsLang('vi'), 'vi-VN');
  assert.equal(dis.resolveTtsLang('ja'), 'ja-JP');
  assert.equal(dis.resolveTtsLang('en'), 'en-US');
  assert.equal(dis.resolveTtsLang('pt-BR'), 'pt-BR');
  assert.match(swSrc, /PUSH_ALERT/);
  assert.match(appSrc, /PUSH_ALERT/);

  // Romaji & English translation for earthquake history
  assert.equal(typeof dis.translateEpicenter, 'function');
  const origWin = globalThis.window;
  globalThis.window = { WCPrefectures: prefsMod };
  try {
    const t1 = dis.translateEpicenter('千葉県北西部');
    assert.equal(t1.romaji, 'Chiba-ken Hokuseibu');
    assert.equal(t1.en, 'Northwestern Chiba');

    const t2 = dis.translateEpicenter('茨城県沖');
    assert.equal(t2.romaji, 'Ibaraki-ken Oki');
    assert.equal(t2.en, 'Off Ibaraki');

    const t3 = dis.translateEpicenter('東京湾');
    assert.equal(t3.romaji, 'Tokyo-wan');
    assert.equal(t3.en, 'Tokyo Bay');

    const t4 = dis.translateEpicenter('能登半島沖');
    assert.equal(t4.romaji, 'Noto Hanto Oki');
    assert.equal(t4.en, 'Off Noto Peninsula');
  } finally {
    if (origWin === undefined) delete globalThis.window;
    else globalThis.window = origWin;
  }
});

if (process.exitCode) {
  console.error(`\nChecks finished with failures (${passed} passed).`);
} else {
  console.log(`\nALL ${passed} CHECKS PASSED!`);
}

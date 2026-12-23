import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const LANGS = ['vi', 'ja', 'en', 'zh', 'ko', 'fil', 'ne', 'id', 'my', 'pt-BR'];
const JS_FILES = [
  'assets/js/favorites.js',
  'assets/js/speech.js',
  'assets/js/weather.js',
  'assets/js/maps.js',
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
  for (const req of ['index.html', 'manifest.json', 'sw.js', 'assets/css/style.css', 'data/locations.json', 'data/index.json']) {
    assert.ok(exists(req), `Missing required file: ${req}`);
  }
  const htmlSize = fs.statSync(path.join(ROOT, 'index.html')).size;
  assert.ok(htmlSize < 35000, `index.html should be lean (<35KB), got ${htmlSize} bytes`);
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
    assert.ok(exists(val), `Missing local reference in index.html: ${val}`);
  }
  const scripts = [...html.matchAll(/<script\s+defer\s+src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  assert.deepEqual(scripts, [
    'assets/js/favorites.js',
    'assets/js/speech.js',
    'assets/js/weather.js',
    'assets/js/maps.js',
    'assets/js/app.js'
  ]);
  assert.match(html, /id="loading-bar"/);
  assert.match(html, /id="quick-stations"/);
  assert.match(html, /class="thumb-nav"/);
  assert.match(html, /id="offline"\s+class="banner offline"/);
  assert.match(html, /id="weather"/);
  assert.match(html, /https:\/\/trantoan98\.github\.io\/wc\/assets\/icons\/og-image\.png/);
});

// 6. SVG symbols cover all <use href="#..."> and makeSvg(...) calls
test('All SVG <use> and JS icon references match defined <symbol> IDs', () => {
  const html = read('index.html');
  const defined = new Set([...html.matchAll(/<symbol\s+id="([^"]+)"/g)].map((m) => m[1]));
  const used = new Set([...html.matchAll(/<use\s+href="#([^"]+)"/g)].map((m) => m[1]));
  for (const rel of JS_FILES) {
    const code = read(rel);
    for (const m of code.matchAll(/makeSvg\('([^']+)'\)|iconSvg\('([^']+)'\)/g)) {
      used.add(m[1] || m[2]);
    }
  }
  for (const id of used) {
    assert.ok(defined.has(id), `Undefined SVG symbol: #${id}`);
  }
  assert.ok(defined.size >= 27, `Expected >=27 SVG symbols, found ${defined.size}`);
});

// 7. Language packs key parity & phrase schema
test('All 10 language JSON packs have complete key parity and 19 matching phrases', () => {
  const vi = readJson('data/languages/vi.json');
  const reqSections = ['meta', 'days', 'core', 'map', 'weather', 'personal', 'phrasesUi', 'phrases'];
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
    for (const sec of ['core', 'map', 'weather', 'personal', 'phrasesUi']) {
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
  assert.equal(Object.keys(loc.categories).length, 19);
  assert.equal(loc.wcModes.length, 8);
  assert.equal(loc.utilityGrid.length, 10);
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
  const dynamicOrExternal = new Set(['leaflet-css', 'font-']);
  for (const rel of JS_FILES.filter((f) => f.startsWith('assets/js/'))) {
    const code = read(rel);
    for (const m of code.matchAll(/(?:getElementById|\$id)\('([^']+)'\)/g)) {
      const id = m[1];
      if (dynamicOrExternal.has(id)) continue;
      assert.ok(htmlIds.has(id), `${rel} references missing #${id} in index.html`);
    }
  }
});

if (process.exitCode) {
  console.error(`\nChecks finished with failures (${passed} passed).`);
} else {
  console.log(`\nALL ${passed} CHECKS PASSED!`);
}

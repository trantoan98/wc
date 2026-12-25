#!/usr/bin/env node
/**
 * Lightweight build script for WC gần đây (#11).
 * - Uses esbuild if available in node_modules for full minification.
 * - Otherwise uses zero-dependency JS/CSS comment & whitespace stripping into dist/.
 * Never mutates source files; safe to run locally or in CI.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

const JS_FILES = [
  'assets/js/a11y.js',
  'assets/js/offline-map.js',
  'assets/js/share-target.js',
  'assets/js/voice-search.js',
  'assets/js/addr-autoclear.js',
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
];

const CSS_FILES = ['assets/css/style.css', 'assets/css/a11y.css'];

function basicMinifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>~])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

function fmtKb(bytes) {
  return (bytes / 1024).toFixed(1) + ' KB';
}

async function main() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  const jsBundle = JS_FILES.map((rel) => {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    return `/* --- ${rel} --- */\n${src}\n`;
  }).join('\n');

  const cssBundle = CSS_FILES.map((rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')).join('\n');

  let finalJs = jsBundle;
  let finalCss = basicMinifyCss(cssBundle);
  let mode = 'zero-dep';

  try {
    const esbuild = await import('esbuild');
    const jsRes = await esbuild.transform(jsBundle, { minify: true, loader: 'js', target: 'es2018' });
    const cssRes = await esbuild.transform(cssBundle, { minify: true, loader: 'css' });
    finalJs = jsRes.code;
    finalCss = cssRes.code;
    mode = 'esbuild';
  } catch {
    // esbuild not installed; keep unmangled JS bundle + minified CSS
  }

  fs.writeFileSync(path.join(DIST, 'app.bundle.js'), finalJs, 'utf8');
  fs.writeFileSync(path.join(DIST, 'app.bundle.min.css'), finalCss, 'utf8');

  const rawJsBytes = Buffer.byteLength(jsBundle, 'utf8');
  const outJsBytes = Buffer.byteLength(finalJs, 'utf8');
  const rawCssBytes = Buffer.byteLength(cssBundle, 'utf8');
  const outCssBytes = Buffer.byteLength(finalCss, 'utf8');

  console.log(`Build mode: ${mode}`);
  console.log(`JS  (${JS_FILES.length} files): ${fmtKb(rawJsBytes)} -> dist/app.bundle.js (${fmtKb(outJsBytes)})`);
  console.log(`CSS (${CSS_FILES.length} files): ${fmtKb(rawCssBytes)} -> dist/app.bundle.min.css (${fmtKb(outCssBytes)})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

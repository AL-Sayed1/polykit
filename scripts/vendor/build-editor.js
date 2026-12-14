'use strict';
// Builds the vendored, offline browser libraries (dev-only; never packaged or imported by src/):
//   src/renderer/vendor/editor/  Tiptap/ProseMirror + Markdown codec as one classic script
//   src/renderer/vendor/pdfjs/   pdf.js legacy build, worker, fonts and CMaps
// Usage: node scripts/vendor/build-editor.js
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..', '..');
const MODULES = path.join(ROOT, 'node_modules');
const VENDOR = path.join(ROOT, 'src', 'renderer', 'vendor');
const EDITOR_DIR = path.join(VENDOR, 'editor');
const PDF_DIR = path.join(VENDOR, 'pdfjs');
const BUILD_COMMAND = 'node scripts/vendor/build-editor.js';
const EDITOR_BUDGET_BYTES = 650 * 1024;
const TEXT_FILE_RE = /(\.(m?js|css|md|txt)|[\\/]LICENSE[A-Z0-9_]*)$/;

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const readText = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const pkgJson = (name) => JSON.parse(readText(path.join(MODULES, name, 'package.json')));

function emit(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

function copy(from, to) {
  emit(to, TEXT_FILE_RE.test(from) ? readText(from) : fs.readFileSync(from));
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

/** One digest for a folder: sha256 over "<relative path>\0<file sha256>\n" in name order. */
function folderDigest(dir) {
  const lines = listFiles(dir)
    .map((f) => `${path.relative(dir, f).split(path.sep).join('/')}\0${sha256(fs.readFileSync(f))}\n`)
    .sort();
  return sha256(lines.join(''));
}

function packageRow(name) {
  const pkg = pkgJson(name);
  return `| ${name} | ${pkg.version} | ${pkg.license} | https://www.npmjs.com/package/${name}/v/${pkg.version} |`;
}

// ProseMirror packages ship a LICENSE file; a few small ones only declare the license.
function licenseText(name) {
  const dir = path.join(MODULES, name);
  const file = fs.readdirSync(dir).find((f) => /^(licen[sc]e|copying)(\.|-|$)/i.test(f));
  if (file) return readText(path.join(dir, file)).trim();
  const pkg = pkgJson(name);
  const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name || 'the package authors';
  return `MIT License (declared in package.json; no license file is published)\nCopyright (c) ${author.replace(/\s*[<(].*$/, '')}`;
}

function bundledPackages(metafile) {
  const names = new Set();
  const out = Object.values(metafile.outputs)[0];
  for (const [input, info] of Object.entries(out.inputs)) {
    if (!info.bytesInOutput) continue;
    const at = input.lastIndexOf('node_modules/');
    if (at < 0) continue;
    const parts = input.slice(at + 'node_modules/'.length).split('/');
    names.add(parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]);
  }
  return [...names].sort();
}

function buildEditor() {
  const result = esbuild.buildSync({
    entryPoints: [path.join(__dirname, 'editor-entry.js')],
    bundle: true,
    format: 'iife',
    globalName: 'PolyKitEditorKit',
    platform: 'browser',
    target: 'chrome134',
    minify: true,
    legalComments: 'none',
    charset: 'utf8',
    define: {
      'process.env.NODE_ENV': '"production"',
      'process.env.PK_TIPTAP_VERSION': JSON.stringify(pkgJson('@tiptap/core').version),
    },
    absWorkingDir: ROOT,
    metafile: true,
    write: false,
  });
  const js = Buffer.from(result.outputFiles[0].contents);
  if (js.length > EDITOR_BUDGET_BYTES) {
    throw new Error(`Editor bundle is ${js.length} bytes; the budget is ${EDITOR_BUDGET_BYTES}.`);
  }
  const packages = bundledPackages(result.metafile);
  const notMit = packages.filter((name) => !/^(MIT|BSD-2-Clause)$/.test(pkgJson(name).license));
  if (notMit.length) throw new Error(`Packages without a permitted license: ${notMit.join(', ')}`);

  const css = ['prosemirror-view/style/prosemirror.css', 'prosemirror-gapcursor/style/gapcursor.css', 'prosemirror-tables/style/tables.css']
    .map((rel) => `/* ${rel} (MIT) */\n${readText(path.join(MODULES, rel)).trim()}\n`)
    .join('\n');

  fs.rmSync(EDITOR_DIR, { recursive: true, force: true });
  emit(path.join(EDITOR_DIR, 'polykit-editor.js'), js);
  emit(path.join(EDITOR_DIR, 'editor.css'), css);
  emit(path.join(EDITOR_DIR, 'LICENSES.txt'), packages
    .map((name) => `===== ${name} ${pkgJson(name).version} (${pkgJson(name).license}) =====\n\n${licenseText(name)}\n`)
    .join('\n'));
  const outputs = ['polykit-editor.js', 'editor.css', 'LICENSES.txt'];
  emit(path.join(EDITOR_DIR, 'VENDOR.md'), [
    '# Vendored: PolyKit editor kit',
    '',
    'Generated, do not edit. Source: `scripts/vendor/editor-entry.js`.',
    '',
    `Build command: \`${BUILD_COMMAND}\``,
    '',
    'Exposes `window.PolyKitEditorKit`. Create editors with `createEditor()` (it forces `injectCSS: false`); `editor.css` holds the styles.',
    '',
    '## Packages',
    '',
    '| Name | Version | License | Source |',
    '| --- | --- | --- | --- |',
    ...packages.map(packageRow),
    '',
    '## Outputs (sha256)',
    '',
    '| File | sha256 |',
    '| --- | --- |',
    ...outputs.map((f) => `| ${f} | ${sha256(fs.readFileSync(path.join(EDITOR_DIR, f)))} |`),
    '',
  ].join('\n'));
  return { bytes: js.length, packages: packages.length };
}

function vendorPdfjs() {
  const src = path.join(MODULES, 'pdfjs-dist');
  fs.rmSync(PDF_DIR, { recursive: true, force: true });
  const files = {
    'LICENSE': 'LICENSE',
    'pdf.min.mjs': 'legacy/build/pdf.min.mjs',
    'pdf.worker.min.mjs': 'legacy/build/pdf.worker.min.mjs',
    // WebAssembly is blocked by the app CSP; these are the pure-JS image decoders.
    'wasm/jbig2_nowasm_fallback.js': 'wasm/jbig2_nowasm_fallback.js',
    'wasm/openjpeg_nowasm_fallback.js': 'wasm/openjpeg_nowasm_fallback.js',
    'wasm/LICENSE_JBIG2': 'wasm/LICENSE_JBIG2',
    'wasm/LICENSE_OPENJPEG': 'wasm/LICENSE_OPENJPEG',
    'wasm/LICENSE_PDFJS_JBIG2': 'wasm/LICENSE_PDFJS_JBIG2',
    'wasm/LICENSE_PDFJS_OPENJPEG': 'wasm/LICENSE_PDFJS_OPENJPEG',
  };
  for (const [to, from] of Object.entries(files)) copy(path.join(src, from), path.join(PDF_DIR, to));
  for (const folder of ['cmaps', 'standard_fonts']) {
    for (const file of fs.readdirSync(path.join(src, folder))) {
      copy(path.join(src, folder, file), path.join(PDF_DIR, folder, file));
    }
  }
  emit(path.join(PDF_DIR, 'VENDOR.md'), [
    '# Vendored: pdf.js',
    '',
    'Generated, do not edit. Copied from the `pdfjs-dist` legacy build.',
    '',
    `Build command: \`${BUILD_COMMAND}\``,
    '',
    'The app CSP allows neither `eval` nor WebAssembly: open documents with `{ isEvalSupported: false, useWasm: false }` and point `wasmUrl`, `cMapUrl` and `standardFontDataUrl` at this folder. The worker needs `worker-src \'self\'`.',
    '',
    '## Packages',
    '',
    '| Name | Version | License | Source |',
    '| --- | --- | --- | --- |',
    packageRow('pdfjs-dist'),
    '',
    'Bundled data keeps its own licenses next to the files (Foxit and Liberation fonts, JBIG2 and OpenJPEG decoders).',
    '',
    '## Outputs (sha256)',
    '',
    'A trailing `/` marks a folder digest (see `folderDigest` in the build script).',
    '',
    '| File | sha256 |',
    '| --- | --- |',
    ...Object.keys(files).map((f) => `| ${f} | ${sha256(fs.readFileSync(path.join(PDF_DIR, f)))} |`),
    `| cmaps/ | ${folderDigest(path.join(PDF_DIR, 'cmaps'))} |`,
    `| standard_fonts/ | ${folderDigest(path.join(PDF_DIR, 'standard_fonts'))} |`,
    '',
  ].join('\n'));
}

if (require.main === module) {
  const editor = buildEditor();
  vendorPdfjs();
  process.stdout.write(`editor: ${editor.bytes} bytes (${editor.packages} packages); pdf.js copied\n`);
}

module.exports = { folderDigest, EDITOR_BUDGET_BYTES };

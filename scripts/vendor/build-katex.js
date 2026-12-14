'use strict';
// Copies the offline KaTeX files into src/renderer/vendor/katex/ (dev-only, never imported by src/).
// Only the woff2 fonts ship; the other font formats are removed from the stylesheet.
// Usage: node scripts/vendor/build-katex.js
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { folderDigest } = require('./build-editor');

const ROOT = path.join(__dirname, '..', '..');
const SOURCE = path.join(ROOT, 'node_modules', 'katex');
const OUT = path.join(ROOT, 'src', 'renderer', 'vendor', 'katex');

const readText = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function vendorKatex() {
  const pkg = JSON.parse(readText(path.join(SOURCE, 'package.json')));
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'fonts'), { recursive: true });

  fs.writeFileSync(path.join(OUT, 'katex.min.js'), readText(path.join(SOURCE, 'dist', 'katex.min.js')));
  const css = readText(path.join(SOURCE, 'dist', 'katex.min.css'))
    .replace(/,url\([^)]*\.(?:woff|ttf)\)\s*format\(["'](?:woff|truetype)["']\)/g, '');
  fs.writeFileSync(path.join(OUT, 'katex.min.css'), css);
  fs.writeFileSync(path.join(OUT, 'LICENSE'), readText(path.join(SOURCE, 'LICENSE')));
  for (const font of fs.readdirSync(path.join(SOURCE, 'dist', 'fonts')).filter((f) => f.endsWith('.woff2'))) {
    fs.copyFileSync(path.join(SOURCE, 'dist', 'fonts', font), path.join(OUT, 'fonts', font));
  }

  fs.writeFileSync(path.join(OUT, 'VENDOR.md'), [
    '# Vendored: KaTeX',
    '',
    'Generated, do not edit. Copied from the `katex` package; only the woff2 fonts are kept.',
    '',
    'Build command: `node scripts/vendor/build-katex.js`',
    '',
    'Render with `trust: false`.',
    '',
    '## Packages',
    '',
    '| Name | Version | License | Source |',
    '| --- | --- | --- | --- |',
    `| katex | ${pkg.version} | ${pkg.license} | https://www.npmjs.com/package/katex/v/${pkg.version} |`,
    '',
    '## Outputs (sha256)',
    '',
    'A trailing `/` marks a folder digest.',
    '',
    '| File | sha256 |',
    '| --- | --- |',
    ...['katex.min.js', 'katex.min.css', 'LICENSE'].map((f) => `| ${f} | ${sha256(path.join(OUT, f))} |`),
    `| fonts/ | ${folderDigest(path.join(OUT, 'fonts'))} |`,
    '',
  ].join('\n'));
}

if (require.main === module) {
  vendorKatex();
  process.stdout.write('katex copied\n');
}

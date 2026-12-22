'use strict';
// Collects the offline text recognition engine and the PDF writer (dev-only; never packaged or imported by src/):
//   src/services/ocr/vendor/  Tesseract compiled to WebAssembly, one model per language
//   src/services/vendor/      pdf-lib as one file
// The packages are fetched into a temporary folder, because together they are ten times the size of what is used.
// Usage: node scripts/vendor/build-ocr.js
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SERVICES = path.join(__dirname, '..', '..', 'src', 'services');
const LANGUAGES = ['ara', 'deu', 'eng', 'fra', 'spa'];
const PACKAGES = { 'tesseract.js-core': '6.1.2', '@cantoo/pdf-lib': '2.11.1', ...Object.fromEntries(LANGUAGES.map((l) => [`@tesseract.js-data/${l}`, '1.0.0'])) };
const BUNDLES = [
  {
    dir: path.join(SERVICES, 'ocr', 'vendor'),
    title: 'Text recognition',
    packages: Object.keys(PACKAGES).filter((name) => name !== '@cantoo/pdf-lib'),
    files: [
      ['tesseract.js-core', 'tesseract-core-simd-lstm.wasm.js'],
      ['tesseract.js-core', 'LICENSE'],
      ...LANGUAGES.map((l) => [`@tesseract.js-data/${l}`, `4.0.0_best_int/${l}.traineddata.gz`]),
    ],
  },
  {
    dir: path.join(SERVICES, 'vendor'),
    title: 'PDF writer',
    packages: ['@cantoo/pdf-lib'],
    files: [['@cantoo/pdf-lib', 'dist/pdf-lib.min.js'], ['@cantoo/pdf-lib', 'LICENSE.md']],
  },
];

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function build() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-ocr-'));
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ private: true, dependencies: PACKAGES }));
    execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: tmp, stdio: 'inherit', shell: process.platform === 'win32' });
    for (const { dir, title, packages, files } of BUNDLES) {
      fs.mkdirSync(dir, { recursive: true });
      const rows = files.map(([pkg, file]) => {
        const name = path.basename(file);
        fs.copyFileSync(path.join(tmp, 'node_modules', pkg, file), path.join(dir, name));
        return `| ${name} | ${sha256(path.join(dir, name))} |`;
      });
      fs.writeFileSync(path.join(dir, 'VENDOR.md'), [
        `# ${title} (vendored)`, '',
        'Unmodified files from npm, run on this computer only. Rebuild with `node scripts/vendor/build-ocr.js`.', '',
        ...packages.map((name) => `- ${name} ${PACKAGES[name]}`), '',
        '| File | SHA-256 |', '| --- | --- |', ...rows, '',
      ].join('\n'));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (require.main === module) build();
module.exports = { BUNDLES, LANGUAGES };

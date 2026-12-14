'use strict';
// Proves styles.css + styles/*.css (in <link> order) concatenate to the pre-split stylesheet.
// Usage: node scripts/refactor/css-concat-check.js [<git-rev>=HEAD]   (rev holding the single-file styles.css)
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..', '..');
const rev = process.argv[2] || 'HEAD';
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
const files = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/g)].map((m) => m[1].replace(/^\.\//, ''));
const norm = (s) => s.replace(/\r\n/g, '\n');
const joined = files.map((f) => norm(fs.readFileSync(path.join(root, 'src/renderer', f), 'utf8'))).join('');
const base = norm(execFileSync('git', ['show', `${rev}:src/renderer/styles.css`], { cwd: root, maxBuffer: 1 << 28 }).toString('utf8'));
if (joined === base) { console.log(`OK: ${files.length} stylesheets concatenate byte-equal to ${rev}:styles.css (${base.length} chars)`); process.exit(0); }
let i = 0; while (i < joined.length && joined[i] === base[i]) i++;
console.error(`MISMATCH at char ${i}: ${JSON.stringify(joined.slice(i, i + 60))} vs ${JSON.stringify(base.slice(i, i + 60))}`);
process.exit(1);

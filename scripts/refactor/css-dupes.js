'use strict';
// Lists selectors defined more than once at the same nesting context (dev-only, Stage 17).
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
const files = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/g)].map((m) => m[1].replace(/^\.\//, ''));
const seen = new Map();
for (const f of files) {
  const t = fs.readFileSync(path.join(root, 'src/renderer', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const stack = []; let buf = ''; let line = 1;
  for (const ch of t) {
    if (ch === '\n') line++;
    if (ch === '{') { stack.push(buf.trim().replace(/\s+/g, ' ')); buf = ''; if (stack.length >= 1) { const ctx = stack.slice(0, -1).join(' >> '); const sel = stack[stack.length - 1]; if (!sel.startsWith('@') && !/^(from|to|\d+%)/.test(sel)) { const k = ctx + '|' + sel; (seen.get(k) || seen.set(k, []).get(k)).push(`${f}:${line}`); } } }
    else if (ch === '}') { stack.pop(); buf = ''; }
    else if (ch === ';') buf = '';
    else buf += ch;
  }
}
const d = [...seen].filter(([, v]) => v.length > 1);
for (const [k, v] of d) console.log(v.length + '  ' + k + '\n     ' + v.join(', '));
console.log('duplicate selectors:', d.length);

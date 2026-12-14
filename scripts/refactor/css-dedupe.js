'use strict';
// Stage 17: removes declarations (and emptied rules) made dead by a LATER top-level rule with the
// identical selector. Cascade-neutral: the later rule always wins those properties.
// Usage: node scripts/refactor/css-dedupe.js [--dry]
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..', '..');
const dry = process.argv.includes('--dry');
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
const files = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/g)].map((m) => path.join(root, 'src/renderer', m[1].replace(/^\.\//, '')));
const texts = new Map(files.map((f) => [f, fs.readFileSync(f, 'utf8')]));

function parse(f) {
  const t = texts.get(f); const rules = []; let depth = 0; let selStart = 0; let i = 0; let atDepth = -1;
  while (i < t.length) {
    const c = t[i];
    if (c === '/' && t[i + 1] === '*') { const e = t.indexOf('*/', i + 2); i = e < 0 ? t.length : e + 2; if (depth === 0) selStart = i; continue; }
    if (c === '{') {
      if (depth === 0) {
        const sel = t.slice(selStart, i).trim();
        if (sel.startsWith('@')) { atDepth = 0; } else {
          let j = i + 1; let d = 1; while (j < t.length && d) { if (t[j] === '{') d++; else if (t[j] === '}') d--; j++; }
          const body = t.slice(i + 1, j - 1);
          if (!body.includes('{')) rules.push({ f, selStart, open: i, close: j - 1, sel: sel.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim(), body });
          i = j; selStart = i; continue;
        }
      }
      depth++;
    } else if (c === '}') { depth--; if (depth === 0) selStart = i + 1; }
    i++;
  }
  return rules;
}
function segments(body) {
  const segs = []; let start = 0; let p = 0; let q = null;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (q) { if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c; else if (c === '(') p++; else if (c === ')') p--;
    else if (c === ';' && p === 0) { segs.push(body.slice(start, i + 1)); start = i + 1; }
  }
  if (body.slice(start).trim()) segs.push(body.slice(start));
  return segs;
}
const info = (seg) => { const clean = seg.replace(/\/\*[\s\S]*?\*\//g, '').trim(); const m = clean.match(/^([-\w]+)\s*:\s*([\s\S]*?);?$/); return m ? { prop: m[1].toLowerCase(), imp: /!important/.test(m[2]) } : null; };

const all = files.flatMap(parse);
const byKey = new Map(); all.forEach((r) => (byKey.get(r.sel) || byKey.set(r.sel, []).get(r.sel)).push(r));
const edits = new Map(); let removedDecls = 0; let removedRules = 0;
for (const [, rs] of byKey) {
  if (rs.length < 2) continue;
  for (let a = 0; a < rs.length - 1; a++) {
    const later = new Map();
    for (const r of rs.slice(a + 1)) for (const s of segments(r.body)) { const d = info(s); if (d) later.set(d.prop, (later.get(d.prop) || false) || d.imp); }
    const segs = segments(rs[a].body); const keep = [];
    for (const s of segs) { const d = info(s); if (d && later.has(d.prop) && (!d.imp || later.get(d.prop))) { removedDecls++; continue; } keep.push(s); }
    if (keep.length === segs.length) continue;
    const nb = keep.join('');
    (edits.get(rs[a].f) || edits.set(rs[a].f, []).get(rs[a].f)).push({ r: rs[a], nb, empty: !nb.replace(/\/\*[\s\S]*?\*\//g, '').trim() });
  }
}
for (const [f, es] of edits) {
  let t = texts.get(f);
  es.sort((x, y) => y.r.selStart - x.r.selStart);
  for (const e of es) {
    if (e.empty) { removedRules++; let end = e.r.close + 1; while (t[end] === '\r' || t[end] === '\n') end++; t = t.slice(0, e.r.selStart) + t.slice(end); }
    else t = t.slice(0, e.r.open + 1) + e.nb + t.slice(e.r.close);
  }
  if (!dry) fs.writeFileSync(f, t);
}
console.log(`${dry ? '[dry] ' : ''}removed ${removedDecls} dead declarations, ${removedRules} emptied rules`);

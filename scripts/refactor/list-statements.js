#!/usr/bin/env node
'use strict';
// Dev-only. Lists the top-level statements of app.js inside a line range (line, length, kind, names)
// so a large banner section can be split at statement boundaries.
// Usage: node scripts/refactor/list-statements.js src/renderer/app.js 3044 6617
const path = require('node:path');
const { analyzeFile } = require('./lib/appAnalysis');

const [file, from, to] = process.argv.slice(2);
const a = analyzeFile(path.resolve(file || 'src/renderer/app.js'));
for (const st of a.statements) {
  const s = a.lineOf(st.start);
  const e = a.lineOf(st.end - 1);
  if (s < Number(from) || s > Number(to)) continue;
  const kind = require('typescript').SyntaxKind[st.node.kind].replace(/Declaration|Statement/, '');
  const label = st.names.length ? st.names.join(',') : a.text.slice(st.start, st.start + 70).split('\n')[0];
  console.log(`${String(s).padStart(6)} ${String(e - s + 1).padStart(5)}  ${kind.padEnd(10)} ${label}`);
}

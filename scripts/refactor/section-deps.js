#!/usr/bin/env node
'use strict';
// Dev-only. Given app.js and a line range (or a banner title), lists:
//   (a) top-level identifiers DECLARED in the range and referenced OUTSIDE it  → exports / stubs
//   (b) top-level identifiers REFERENCED in the range but declared OUTSIDE it   → ctx.api imports
// Usage:
//   node scripts/refactor/section-deps.js src/renderer/app.js 3636 4182
//   node scripts/refactor/section-deps.js src/renderer/app.js --section "HELP & GUIDE"
//   node scripts/refactor/section-deps.js src/renderer/app.js --list
const path = require('node:path');
const { analyzeFile, findSections } = require('./lib/appAnalysis');

function main(argv) {
  const file = path.resolve(argv[0] || 'src/renderer/app.js');
  const a = analyzeFile(file);
  if (argv.includes('--list')) {
    for (const s of findSections(a.text)) console.log(`${String(s.bodyStart).padStart(6)}–${String(s.bodyEnd).padEnd(6)} ${s.title}`);
    return;
  }
  let ranges = [];
  const si = argv.indexOf('--section');
  if (si >= 0) {
    const want = argv[si + 1].toUpperCase();
    const sec = findSections(a.text).filter((s) => s.title.toUpperCase().includes(want));
    if (!sec.length) throw new Error(`No section matching "${argv[si + 1]}"`);
    ranges = sec.map((s) => [s.bodyStart, s.bodyEnd]);
  } else {
    ranges = [[Number(argv[1]), Number(argv[2])]];
  }
  const inR = (pos) => ranges.some(([s, e]) => pos >= a.offsetOfLine(s) && pos < a.offsetOfLine(e + 1));
  const exportsOut = new Map();
  const importsIn = new Map();
  for (const r of a.refs) {
    const declIn = inR(r.decl.stmtStart);
    const refIn = inR(r.start);
    if (declIn && !refIn) exportsOut.set(r.name, r.decl);
    if (!declIn && refIn) importsIn.set(r.name, r.decl);
  }
  const fmt = (m) =>
    [...m.values()]
      .sort((x, y) => x.line - y.line)
      .map((d) => `  ${d.kind.padEnd(8)} ${d.name}  (line ${d.line}, ${d.refs.length} refs)`)
      .join('\n') || '  (none)';
  console.log(`Ranges: ${ranges.map(([s, e]) => `${s}–${e}`).join(', ')}`);
  console.log(`\n(a) Declared in range, referenced outside — ${exportsOut.size}:\n${fmt(exportsOut)}`);
  console.log(`\n(b) Referenced in range, declared outside — ${importsIn.size}:\n${fmt(importsIn)}`);
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

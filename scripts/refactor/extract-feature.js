#!/usr/bin/env node
'use strict';
// Dev-only (not packaged). Moves banner-delimited sections of src/renderer/app.js into
// src/renderer/features/<name>.js using the Stage 8 mechanism (src/renderer/core/features.js):
//
//  * The moved code is copied VERBATIM into `PolyKitFeatures.define('<name>', (appCtx) => { … })`.
//  * app.js names the moved code uses become a generated prologue:
//      - functions            → hoisted stub `function f() { return appApi.f.apply(this, arguments); }`
//      - consts declared before the section → snapshot `const X = appApi.X;`
//      - let/var (or later consts)          → every reference rewritten to the live binding `appApi.X`
//  * Moved names that app.js still uses:
//      - functions → hoisted forwarding stubs left in app.js at the section's position
//      - values    → references rewritten to `FEAT.<name>.X` (getter/setter on the feature object)
//  * The factory call `window.PolyKitFeatures.create('<name>', appCtx)` replaces the FIRST section,
//    so the moved top-level statements run at their original position.
//  * The `<polykit:api-bindings>` block in app.js is regenerated from scripts/refactor/feature-manifest.json.
//
// Usage:
//   node scripts/refactor/extract-feature.js --name help --stage 9 --title "Help & Guide" \
//        --section "HELP & GUIDE" [--section "…"] [--file moodle/courses.js] [--dry]
//   --file places the feature under src/renderer/features/<file> (nested folders allowed); --name stays
//   the registry key (FEAT.<name>), so it must be a valid identifier (e.g. moodleCourses).
const fs = require('node:fs');
const path = require('node:path');
const { analyzeText, findSections } = require('./lib/appAnalysis');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = path.join(ROOT, 'src', 'renderer', 'app.js');
const HTML = path.join(ROOT, 'src', 'renderer', 'index.html');
const MANIFEST = path.join(__dirname, 'feature-manifest.json');
const BIND_OPEN = '  // <polykit:api-bindings>';
const BIND_CLOSE = '  // </polykit:api-bindings>';
const RESERVED = new Set(['appCtx', 'appApi']);

function parseArgs(argv) {
  const out = { sections: [], dry: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--name') out.name = argv[++i];
    else if (a === '--stage') out.stage = argv[++i];
    else if (a === '--title') out.title = argv[++i];
    else if (a === '--section') out.sections.push(argv[++i]);
    else if (a === '--file') out.file = argv[++i];
    else if (a === '--dry') out.dry = true;
    else throw new Error(`Unknown arg ${a}`);
  }
  if (!out.name || !out.sections.length) throw new Error('--name and at least one --section are required');
  return out;
}

function loadManifest() {
  return fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : { features: {} };
}

function stripBindings(text) {
  const a = text.indexOf(BIND_OPEN);
  const b = text.indexOf(BIND_CLOSE);
  if (a < 0 || b < 0) throw new Error('api-bindings markers not found in app.js');
  const lineEnd = text.indexOf('\n', a);
  return { before: text.slice(0, lineEnd + 1), after: text.slice(b) };
}

function applyEdits(text, edits, base = 0) {
  const sorted = [...edits].sort((x, y) => y.start - x.start);
  let out = text;
  let last = Infinity;
  for (const e of sorted) {
    if (e.end > last) throw new Error(`Overlapping edits at ${e.start}`);
    out = out.slice(0, e.start - base) + e.text + out.slice(e.end - base);
    last = e.start;
  }
  return out;
}

function camel(name) {
  return name.replace(/(^|[-_])(\w)/g, (_, __, c) => c.toUpperCase());
}

function generateBindings(analysis, manifest) {
  const needed = new Set();
  for (const f of Object.values(manifest.features)) for (const n of f.imports) needed.add(n);
  const fnNames = [];
  const props = [];
  for (const n of [...needed].sort()) {
    if (RESERVED.has(n)) continue;
    const d = analysis.decls.get(n);
    if (d) {
      if (d.kind === 'function') fnNames.push(n);
      else if (d.kind === 'let' || d.kind === 'var') {
        props.push(`    ${n}: { get: () => ${n}, set: (v) => { ${n} = v; }, enumerable: true },`);
      } else props.push(`    ${n}: { get: () => ${n}, enumerable: true },`);
      continue;
    }
    const owner = Object.entries(manifest.features).find(
      ([, f]) => f.exports.functions.includes(n) || f.exports.values.some((v) => v.name === n)
    );
    if (!owner) throw new Error(`api-bindings: "${n}" is imported by a feature but declared nowhere`);
    const [fname, f] = owner;
    const val = f.exports.values.find((v) => v.name === n);
    if (val && val.writable) {
      props.push(`    ${n}: { get: () => FEAT.${fname}.${n}, set: (v) => { FEAT.${fname}.${n} = v; }, enumerable: true },`);
    } else props.push(`    ${n}: { get: () => FEAT.${fname}.${n}, enumerable: true },`);
  }
  const lines = [];
  if (fnNames.length) {
    lines.push('  Object.assign(appApi, {');
    for (const n of fnNames) lines.push(`    ${n},`);
    lines.push('  });');
  }
  if (props.length) {
    lines.push('  Object.defineProperties(appApi, {');
    lines.push(...props);
    lines.push('  });');
  }
  return lines.join('\n') + (lines.length ? '\n' : '');
}

function regenerateBindings(text, manifest) {
  const { before, after } = stripBindings(text);
  const stripped = before + after;
  const analysis = analyzeText(stripped);
  return before + generateBindings(analysis, manifest) + after;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const name = opts.name;
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) throw new Error(`--name "${name}" must be an identifier (use --file for nested paths)`);
  const featRel = `features/${opts.file || `${name}.js`}`;
  const featPath = path.join(ROOT, 'src', 'renderer', ...featRel.split('/'));
  const coreRel = `${'../'.repeat(featRel.split('/').length - 1)}core/features.js`;
  const manifest = loadManifest();
  if (manifest.features[name]) throw new Error(`Feature "${name}" already extracted`);

  const original = fs.readFileSync(APP, 'utf8');
  // Analyse with the bindings block emptied so generated getters never count as "outside" references.
  const { before: bBefore, after: bAfter } = stripBindings(original);
  const text = bBefore + bAfter;
  const a = analyzeText(text);

  const all = findSections(text);
  const ranges = opts.sections.map((want) => {
    const hits = all.filter((s) => s.title.startsWith(want));
    if (hits.length !== 1) throw new Error(`Section "${want}" matched ${hits.length} banners`);
    const s = hits[0];
    return { ...s, startOff: a.offsetOfLine(s.bodyStart), endOff: a.offsetOfLine(s.bodyEnd + 1) };
  });
  ranges.sort((x, y) => x.startOff - y.startOff);
  const inR = (pos) => ranges.some((r) => pos >= r.startOff && pos < r.endOff);

  for (const st of a.statements) {
    if (inR(st.start) !== inR(st.end - 1)) throw new Error(`Statement at line ${a.lineOf(st.start)} straddles a range edge`);
  }

  const firstLine = ranges[0].bodyStart;
  const imports = new Map();
  const exportsMap = new Map();
  for (const r of a.refs) {
    const declIn = inR(r.decl.stmtStart);
    const refIn = inR(r.start);
    if (!declIn && refIn && !RESERVED.has(r.name)) imports.set(r.name, r.decl);
    if (declIn && !refIn) exportsMap.set(r.name, r.decl);
  }
  // Names other (already extracted) features import through appApi that now move here.
  for (const f of Object.values(manifest.features)) {
    for (const n of f.imports) {
      const d = a.decls.get(n);
      if (d && inR(d.stmtStart)) exportsMap.set(n, d);
    }
  }

  const importMode = new Map();
  for (const [n, d] of imports) {
    if (d.kind === 'function') importMode.set(n, 'stub');
    else if ((d.kind === 'const' || d.kind === 'class') && d.line < firstLine) importMode.set(n, 'snapshot');
    else importMode.set(n, 'live');
  }

  const warnings = [];
  const innerEdits = [];
  const outerEdits = [];
  for (const r of a.refs) {
    const declIn = inR(r.decl.stmtStart);
    const refIn = inR(r.start);
    if (refIn && !declIn) {
      const mode = importMode.get(r.name);
      if (mode === 'live') {
        if (r.complexWrite) throw new Error(`Live import "${r.name}" used as destructuring target at line ${r.line}`);
        innerEdits.push({ start: r.start, end: r.end, text: r.isShorthand ? `${r.name}: appApi.${r.name}` : `appApi.${r.name}` });
      }
      if (mode === 'stub' && !r.isCall && !r.isTypeofCheck) warnings.push(`identity: imported fn "${r.name}" used as a value at line ${r.line}`);
    }
    if (!refIn && declIn) {
      if (r.decl.kind !== 'function') {
        if (r.complexWrite) throw new Error(`Exported value "${r.name}" used as destructuring target at line ${r.line}`);
        outerEdits.push({ start: r.start, end: r.end, text: r.isShorthand ? `${r.name}: FEAT.${name}.${r.name}` : `FEAT.${name}.${r.name}` });
      } else if (!r.isCall && !r.isTypeofCheck) {
        warnings.push(`identity: exported fn "${r.name}" used as a value outside at line ${r.line}`);
      }
      if (r.eager && r.start < ranges[0].startOff) warnings.push(`EAGER: "${r.name}" used at eval time (line ${r.line}) before the factory runs`);
    }
  }

  // ---- feature file ----
  const sortedImports = [...imports.entries()].sort((x, y) => x[1].line - y[1].line);
  const prologue = [];
  const snaps = sortedImports.filter(([n]) => importMode.get(n) === 'snapshot');
  const stubs = sortedImports.filter(([n]) => importMode.get(n) === 'stub');
  const lives = sortedImports.filter(([n]) => importMode.get(n) === 'live');
  if (snaps.length) {
    prologue.push('  // app.js constants (initialised before this factory runs)');
    for (const [n] of snaps) prologue.push(`  const ${n} = appApi.${n};`);
  }
  if (stubs.length) {
    prologue.push('  // app.js functions (late-bound, hoisted)');
    for (const [n] of stubs) prologue.push(`  function ${n}() { return appApi.${n}.apply(this, arguments); }`);
  }
  if (lives.length) {
    prologue.push(`  // app.js mutable bindings, referenced live as appApi.<name>: ${lives.map(([n]) => n).join(', ')}`);
  }

  const lines = text.split('\n');
  const segments = ranges.map((r) => {
    const segText = text.slice(r.startOff, r.endOff);
    const edits = innerEdits.filter((e) => e.start >= r.startOff && e.start < r.endOff);
    const banner = lines.slice(r.bannerLine - 1, r.bannerLine + 2).join('\n');
    return `${banner}\n${applyEdits(segText, edits, r.startOff).replace(/\n+$/, '\n')}`;
  });

  const exportFns = [...exportsMap.values()].filter((d) => d.kind === 'function').sort((x, y) => x.line - y.line);
  const exportVals = [...exportsMap.values()].filter((d) => d.kind !== 'function').sort((x, y) => x.line - y.line);
  const ret = ['  return {'];
  for (const d of exportFns) ret.push(`    ${d.name},`);
  for (const d of exportVals) {
    ret.push(`    get ${d.name}() { return ${d.name}; },`);
    if (d.kind === 'let' || d.kind === 'var') ret.push(`    set ${d.name}(v) { ${d.name} = v; },`);
  }
  ret.push('  };');

  const title = opts.title || name;
  const featureText = [
    `// PolyKit renderer feature: ${title}`,
    `// Moved verbatim from src/renderer/app.js in Stage ${opts.stage || '?'} (R-1: move ≠ change).`,
    '// Mechanism: src/renderer/core/features.js. The prologue (imports) and the return object',
    '// (exports) are GENERATED by scripts/refactor/extract-feature.js; app.js names that can change',
    '// at runtime are referenced live as `appApi.<name>`.',
    `(function attachPolyKitFeature${camel(name)}(pkRoot) {`,
    `  const pkRegistry = pkRoot.PolyKitFeatures || require('${coreRel}');`,
    `  const factory = pkRegistry.define('${name}', function create${camel(name)}Feature(appCtx) {`,
    '  const appApi = appCtx.api;',
    ...prologue,
    '',
    segments.join('\n'),
    ...ret,
    '  });',
    "  if (typeof module !== 'undefined' && module.exports) {",
    `    module.exports = { name: '${name}', factory };`,
    '  }',
    "})(typeof window !== 'undefined' ? window : globalThis);",
    '',
  ].join('\n');

  // ---- app.js ----
  const appEdits = [...outerEdits];
  ranges.forEach((r, i) => {
    let rep;
    if (i === 0) {
      const body = [
        `  // Extracted to src/renderer/${featRel} (Stage ${opts.stage || '?'}). The factory runs HERE so the`,
        '  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.',
        `  window.PolyKitFeatures.create('${name}', appCtx);`,
      ];
      const appStubs = exportFns.filter((d) => d.refs.some((ref) => !inR(ref.start)));
      for (const d of appStubs) {
        body.push(`  function ${d.name}() {`, `    return FEAT.${name}.${d.name}.apply(this, arguments);`, '  }');
      }
      rep = body.join('\n') + '\n\n';
    } else {
      rep = `  // Extracted to src/renderer/${featRel} (Stage ${opts.stage || '?'}); runs with "${ranges[0].title}".\n\n`;
    }
    appEdits.push({ start: r.startOff, end: r.endOff, text: rep });
  });
  let newApp = applyEdits(text, appEdits);

  manifest.features[name] = {
    file: `src/renderer/${featRel}`,
    stage: opts.stage || null,
    sections: ranges.map((r) => r.title),
    imports: [...imports.keys()].sort(),
    exports: {
      functions: exportFns.map((d) => d.name),
      values: exportVals.map((d) => ({ name: d.name, writable: d.kind === 'let' || d.kind === 'var' })),
    },
  };
  newApp = regenerateBindings(newApp, manifest);

  const report = {
    ranges: ranges.map((r) => `${r.bodyStart}-${r.bodyEnd} ${r.title}`),
    imports: { stub: stubs.length, snapshot: snaps.length, live: lives.map(([n]) => n) },
    exports: { functions: exportFns.map((d) => d.name), values: exportVals.map((d) => d.name) },
    appLines: { before: original.split('\n').length, after: newApp.split('\n').length },
    warnings,
  };
  console.log(JSON.stringify(report, null, 2));
  if (opts.dry) return;

  fs.mkdirSync(path.dirname(featPath), { recursive: true });
  fs.writeFileSync(featPath, featureText);
  fs.writeFileSync(APP, newApp);
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  let html = fs.readFileSync(HTML, 'utf8');
  const tag = `  <script src="./${featRel}"></script>\n`;
  if (!html.includes(tag)) {
    html = html.replace('  <!-- features:end -->', `${tag}  <!-- features:end -->`);
    fs.writeFileSync(HTML, html);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`extract-feature: ${err.message}`);
    process.exit(1);
  }
}

module.exports = { regenerateBindings, generateBindings };

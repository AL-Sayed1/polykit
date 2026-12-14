#!/usr/bin/env node
'use strict';
// Dev-only (not packaged). Restructures ONE banner section of src/renderer/app.js into several
// sub-banner sections so extract-feature.js can move each into its own file. Driven by a plan file:
//
//   {
//     "section": "MOODLE HUB",                       // banner title prefix of the section to regroup
//     "hoist": [                                       // optional: lift closures / if-blocks out of a function
//       { "in": "renderCourseWorkspaceSubtab", "const": "loadChoicePanel", "as": "loadChoicePanel", "to": "activities" },
//       { "in": "…", "const": "loadQuestionnairePanel", "as": "renderQuestionnairePanel",
//         "extraParams": ["sections = []"], "wrapper": true, "to": "activities" },
//       { "in": "…", "ifTab": "forums", "as": "renderCourseForumsTab", "params": ["tab", "body", "courseId", "forceRefresh"], "to": "announcements" }
//     ],
//     "groups": [                                      // emitted in this order; first keeps the original banner
//       { "id": "layout", "title": "MOODLE HUB (…)", "statements": ["moodleSidebarGroups", "@3213", …] },
//       …
//     ]
//   }
//
// Statements are named by their declared name or "@<line>" (first line, as printed by list-statements.js).
// Each statement keeps its leading comments/blank lines. Hoisted closures become top-level `function`
// declarations (template-literal lines are never re-indented, so generated HTML is byte-identical).
// Prints the eval-time (non-function) statement order before/after so reorders are reviewed explicitly.
//
// Usage: node scripts/refactor/regroup-section.js plan.json [--dry]
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { analyzeText, findSections } = require('./lib/appAnalysis');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = path.join(ROOT, 'src', 'renderer', 'app.js');
const BANNER = '  // =========================================================================';

function templateLineStarts(sf, text) {
  // Offsets of line starts that lie INSIDE a template literal's raw text (must not be re-indented).
  const spans = [];
  (function visit(n) {
    if (ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      spans.push([n.getStart(sf), n.getEnd()]);
    }
    ts.forEachChild(n, visit);
  })(sf);
  const inside = new Set();
  let pos = 0;
  while (pos < text.length) {
    const nl = text.indexOf('\n', pos);
    if (nl < 0) break;
    const ls = nl + 1;
    if (spans.some(([s, e]) => ls > s && ls < e)) inside.add(ls);
    pos = ls;
  }
  return inside;
}

function reindent(text, baseOffset, delta, keep) {
  // delta < 0 removes spaces; lines whose absolute start offset is in `keep` are untouched.
  const lines = text.split('\n');
  let off = baseOffset;
  return lines
    .map((line, i) => {
      const abs = off;
      off += line.length + 1;
      if (i === 0 || keep.has(abs) || !line.trim()) return line;
      if (delta < 0) {
        const n = Math.min(-delta, line.length - line.trimStart().length);
        return line.slice(n);
      }
      return ' '.repeat(delta) + line;
    })
    .join('\n');
}

function fixComment(comment) {
  return comment.replace(/^[ \t]*(\/\/.*)$/gm, '  $1');
}

function findFunction(sf, name) {
  let found = null;
  (function visit(n) {
    if (!found && ts.isFunctionDeclaration(n) && n.name && n.name.text === name) found = n;
    ts.forEachChild(n, visit);
  })(sf);
  if (!found) throw new Error(`function ${name} not found`);
  return found;
}

function findChunk(chunks, name) {
  if (name.startsWith('~')) {
    const hits = chunks.filter((x) => x.head.includes(name.slice(1)));
    if (hits.length > 1) throw new Error(`"${name}" is ambiguous`);
    return hits[0];
  }
  return chunks.find((x) => x.key === name || x.alt === name);
}

function lineStartOf(text, pos) {
  return text.lastIndexOf('\n', pos - 1) + 1;
}

function main() {
  const [planFile, ...rest] = process.argv.slice(2);
  const dry = rest.includes('--dry');
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  let text = fs.readFileSync(APP, 'utf8');

  // ---- 1. hoists (inside one function), applied bottom-up on the raw text ----
  const hoisted = new Map(); // group id -> [chunk text]
  if (plan.hoist && plan.hoist.length) {
    const sf = ts.createSourceFile('app.js', text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
    const keep = templateLineStarts(sf, text);
    const edits = [];
    for (const h of plan.hoist) {
      const fn = findFunction(sf, h.in);
      let target = null;
      (function visit(n) {
        if (target) return;
        if (h.const && ts.isVariableStatement(n) && n.declarationList.declarations.length === 1) {
          const d = n.declarationList.declarations[0];
          if (ts.isIdentifier(d.name) && d.name.text === h.const && d.initializer && ts.isArrowFunction(d.initializer)) target = n;
        }
        if (h.ifTab && ts.isIfStatement(n) && n.expression.getText(sf) === `tab === '${h.ifTab}'`) target = n;
        ts.forEachChild(n, visit);
      })(fn.body);
      if (!target) throw new Error(`hoist target not found: ${JSON.stringify(h)}`);
      const stStart = lineStartOf(text, target.getStart(sf));
      const indent = target.getStart(sf) - stStart;
      // Leading comment lines directly above the statement travel with it.
      let cStart = stStart;
      for (;;) {
        const prev = lineStartOf(text, cStart - 1);
        const line = text.slice(prev, cStart - 1);
        if (cStart > 0 && /^\s*\/\//.test(line)) cStart = prev;
        else break;
      }
      const comment = text.slice(cStart, stStart);
      let endLine = text.indexOf('\n', target.getEnd());
      if (endLine < 0) endLine = text.length;
      let chunk;
      let replacement;
      if (h.const) {
        const arrow = target.declarationList.declarations[0].initializer;
        const isAsync = (ts.getCombinedModifierFlags(arrow) & ts.ModifierFlags.Async) !== 0;
        const params = arrow.parameters.map((p) => p.getText(sf)).concat(h.extraParams || []);
        const bodyStart = arrow.body.getStart(sf); // '{'
        const bodyEnd = arrow.body.getEnd(); // after '}'
        const bodyText = text.slice(bodyStart, bodyEnd);
        const head = `${isAsync ? 'async ' : ''}function ${h.as}(${params.join(', ')}) `;
        chunk = fixComment(comment) + '  ' + head + reindent(bodyText, bodyStart, -(indent - 2), keep);
        if (h.wrapper) {
          const own = arrow.parameters.map((p) => p.getText(sf));
          const args = arrow.parameters.map((p) => p.name.getText(sf)).concat((h.extraParams || []).map((x) => x.split('=')[0].trim()));
          replacement = `${' '.repeat(indent)}const ${h.const} = (${own.join(', ')}) => ${h.as}(${args.join(', ')});`;
        } else replacement = '';
      } else {
        const block = target.thenStatement;
        const bodyStart = block.getStart(sf);
        const bodyText = text.slice(bodyStart, block.getEnd());
        const head = `async function ${h.as}(${h.params.join(', ')}) `;
        chunk = fixComment(comment) + '  ' + head + reindent(bodyText, bodyStart, -(indent - 2), keep);
        replacement = `${' '.repeat(indent)}if (tab === '${h.ifTab}') return ${h.as}(${h.params.map((p) => p.split('=')[0].trim()).join(', ')});`;
      }
      // Remove the statement (+ its comment) and one following blank line when deleting outright.
      let delEnd = endLine;
      if (!replacement && text.slice(delEnd + 1, delEnd + 2) === '\n') delEnd += 1;
      edits.push({ start: cStart, end: replacement ? endLine : delEnd + 1, text: replacement ? replacement : '' });
      if (!hoisted.has(h.to)) hoisted.set(h.to, []);
      hoisted.get(h.to).push(chunk.replace(/\n*$/, '\n'));
    }
    edits.sort((a, b) => b.start - a.start);
    for (const e of edits) text = text.slice(0, e.start) + e.text + text.slice(e.end);
  }

  // ---- 2. regroup the section's top-level statements ----
  const a = analyzeText(text);
  const sec = findSections(text).filter((s) => s.title.startsWith(plan.section));
  if (sec.length !== 1) throw new Error(`section "${plan.section}" matched ${sec.length}`);
  const S = sec[0];
  const secStart = a.offsetOfLine(S.bodyStart);
  const secEnd = a.offsetOfLine(S.bodyEnd + 1);
  const stmts = a.statements.filter((st) => st.start >= secStart && st.start < secEnd);
  const chunks = [];
  let cursor = secStart;
  for (const st of stmts) {
    const lineEnd = text.indexOf('\n', st.end - 1);
    const end = lineEnd < 0 ? text.length : lineEnd + 1;
    const key = st.names.length ? st.names[0] : `@${a.lineOf(st.start)}`;
    const isFn = ts.isFunctionDeclaration(st.node);
    const head = text.slice(st.start, text.indexOf('\n', st.start));
    chunks.push({ key, alt: `@${a.lineOf(st.start)}`, head, text: text.slice(cursor, end), isFn, line: a.lineOf(st.start) });
    cursor = end;
  }
  const tail = text.slice(cursor, secEnd);
  const used = new Set();
  const out = [];
  plan.groups.forEach((g, gi) => {
    if (gi > 0) out.push(`\n${BANNER}\n  // ${g.title}\n${BANNER}\n`);
    let first = true;
    let prev = null;
    for (const name of g.statements) {
      const c = findChunk(chunks, name);
      if (!c) throw new Error(`statement ${name} not found in section`);
      if (used.has(c)) throw new Error(`statement ${name} assigned twice`);
      used.add(c);
      let t = c.text;
      if (first) t = t.replace(/^\r?\n+/, '');
      // A blank separator only where the statement was not originally adjacent to its predecessor.
      else if (!/^\r?\n/.test(t) && chunks.indexOf(c) !== chunks.indexOf(prev) + 1) t = '\n' + t;
      first = false;
      prev = c;
      out.push(t);
    }
    for (const h of hoisted.get(g.id) || []) out.push('\n' + h);
  });
  const missing = chunks.filter((c) => !used.has(c));
  if (missing.length) throw new Error(`unassigned statements: ${missing.map((c) => `${c.key}@${c.line}`).join(', ')}`);
  const newSection = out.join('').replace(/\n*$/, '\n') + tail.replace(/^\n*/, '\n');
  const newText = text.slice(0, secStart) + newSection + text.slice(secEnd);

  // ---- 3. report eval-time order ----
  const evalOrder = (keys) => keys.filter((c) => !c.isFn).map((c) => c.key);
  const before = evalOrder(chunks);
  const after = evalOrder(plan.groups.flatMap((g) => g.statements.map((n) => findChunk(chunks, n))));
  console.log('eval order before:', before.join(' '));
  console.log('eval order after: ', after.join(' '));
  console.log('lines:', text.split('\n').length, '->', newText.split('\n').length);
  analyzeText(newText); // must still parse into one IIFE without duplicate declarations
  if (!dry) fs.writeFileSync(APP, newText);
}

try {
  main();
} catch (err) {
  console.error(`regroup-section: ${err.message}`);
  process.exit(1);
}

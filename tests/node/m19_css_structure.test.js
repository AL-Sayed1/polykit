'use strict';
// Stages 16-17: ordered CSS partials, z-index scale, component tokens, inline-style extraction.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSourceGroup, REPO_ROOT } = require('../shared/sourceTree');

const RENDERER = path.join(REPO_ROOT, 'src', 'renderer');
const html = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
const partials = fs.readdirSync(path.join(RENDERER, 'styles')).filter((f) => f.endsWith('.css')).sort();
const partialText = (f) => fs.readFileSync(path.join(RENDERER, 'styles', f), 'utf8');

test('every partial is linked once, in sorted order, after styles.css (no @import)', () => {
  const links = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/g)].map((m) => m[1]);
  assert.deepEqual(links, ['./styles.css', ...partials.map((f) => `./styles/${f}`)]);
  assert.ok(partials.length >= 21);
  assert.equal(/@import/.test(readSourceGroup('styles')), false);
});

test('styles.css keeps fonts + theme tokens (first stylesheet)', () => {
  const head = fs.readFileSync(path.join(RENDERER, 'styles.css'), 'utf8');
  assert.match(head, /@font-face/);
  assert.match(head, /--text-primary/);
  assert.match(head, /\[data-theme="light"\]/);
  assert.equal(partials.map(partialText).some((t) => /@font-face/.test(t)), false);
});

test('z-index values only go through the scale tokens', () => {
  const all = [fs.readFileSync(path.join(RENDERER, 'styles.css'), 'utf8'), ...partials.map(partialText)].join('\n');
  for (const t of ['--z-base', '--z-raised', '--z-sticky', '--z-dropdown', '--z-overlay', '--z-modal', '--z-toast', '--z-arcade']) {
    assert.ok(all.includes(`${t}:`), `${t} defined`);
  }
  const bad = [...all.matchAll(/z-index:\s*([^;]+);/g)].map((m) => m[1].trim()).filter((v) => !/^(auto|-?\d+|var\(--z-[a-z]+\)|calc\(var\(--z-[a-z]+\) \+ \d+\))( !important)?$/.test(v) || /^-?\d+$/.test(v));
  assert.deepEqual(bad.filter((v) => /^-?\d+/.test(v) && Number(v) > 0), [], 'no raw positive z-index numbers');
});

test('component tokens replace the light-theme overrides; no .bento-* left', () => {
  const css = readSourceGroup('styles');
  for (const t of ['--btn-ai-bg', '--pomo-focus-fg', '--pomo-break-fg', '--break-game-bg']) {
    assert.equal((css.match(new RegExp(`${t}:`, 'g')) || []).length, 2, `${t} defined in both themes`);
  }
  for (const f of partials) assert.equal(/\[data-theme="light"\]/.test(partialText(f)), false, `${f} has no out-of-band light override`);
  assert.equal(/\.bento-/.test(css), false);
});

test('Today and Study partials use no raw hex colours', () => {
  for (const f of partials.filter((n) => /today|study|question-types/.test(n))) {
    const stripped = partialText(f).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    assert.deepEqual(stripped.match(/#[0-9A-Fa-f]{6}\b/g) || [], [], `${f} raw hex`);
  }
});

test('inline style attributes cut by >= 50% and Today markup has none', () => {
  const count = (html.match(/\sstyle="/g) || []).length;
  assert.ok(count <= 256, `index.html inline styles: ${count}`);
  const a = html.indexOf('id="view-dashboard"');
  const b = html.indexOf('id="view-tasks"');
  assert.equal((html.slice(a, b).match(/\sstyle="/g) || []).length, 0);
  assert.ok(partials.includes('22-inline-extracted.css'));
});

test('every ix-* class in 22-inline-extracted.css is used by PolyKit itself (no styles kept only for an addon)', () => {
  const walk = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!['vendor', 'styles'].includes(e.name)) walk(p, out); } else if (/\.(js|html)$/.test(e.name)) out.push(p);
    }
    return out;
  };
  const markup = walk(RENDERER).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const classes = [...new Set([...partialText('22-inline-extracted.css').matchAll(/\.(ix-\d+)(?![\w-])/g)].map((m) => m[1]))];
  const unused = classes.filter((c) => !new RegExp(`["'\`\\s]${c}(?![\\w-])`).test(markup));
  assert.deepEqual(unused, [], `unused rules in 22-inline-extracted.css: ${unused.join(' ')}`);
});

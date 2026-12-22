'use strict';

// Stage N0: the vendored editor and pdf.js bundles are offline, CSP-clean, licensed, unmodified,
// and the editor's Markdown codec does not lose note content.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const { folderDigest, EDITOR_BUDGET_BYTES } = require('../../scripts/vendor/build-editor');

const ROOT = path.join(__dirname, '..', '..');
const EDITOR = path.join(ROOT, 'src', 'renderer', 'vendor', 'editor');
const PDFJS = path.join(ROOT, 'src', 'renderer', 'vendor', 'pdfjs');
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8');

function listedHashes(dir) {
  const section = read(dir, 'VENDOR.md').split('## Outputs (sha256)')[1];
  return [...section.matchAll(/^\| (\S+) \| ([a-f0-9]{64}) \|$/gm)].map((m) => ({ file: m[1], hash: m[2] }));
}

function loadKit() {
  const context = { console, URL };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read(EDITOR, 'polykit-editor.js'), context);
  return context.PolyKitEditorKit;
}

const kit = loadKit();
const codec = kit.createMarkdownCodec(kit.getSchema(kit.buildExtensions()));
const roundTrip = (markdown) => codec.serialize(codec.parse(markdown));
// JSON copy: documents come from the vm realm.
const doc = (markdown) => JSON.parse(JSON.stringify(codec.parse(markdown).toJSON()));

test('vendored files match the sha256 recorded in VENDOR.md', () => {
  for (const dir of [EDITOR, PDFJS]) {
    const entries = listedHashes(dir);
    assert.ok(entries.length >= 3);
    for (const { file, hash } of entries) {
      const actual = file.endsWith('/')
        ? folderDigest(path.join(dir, file))
        : crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex');
      assert.equal(actual, hash, `${file} was changed by hand; rebuild with scripts/vendor/build-editor.js`);
    }
  }
});

test('editor bundle stays inside its size budget, without eval or remote loads', () => {
  const js = read(EDITOR, 'polykit-editor.js');
  assert.ok(Buffer.byteLength(js) <= EDITOR_BUDGET_BYTES);
  assert.doesNotMatch(js, /\beval\s*\(|new Function|(?<![\w$.])Function\(/);
  assert.doesNotMatch(js, /createElement\(\s*["'](script|link|iframe)["']\s*\)/);
  // Global network APIs only: the suggestion plugin has its own local `.fetch()` method.
  assert.doesNotMatch(js, /(?<![\w$.])(fetch|importScripts)\s*\(|(window|globalThis|self)\.fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
  assert.doesNotMatch(read(EDITOR, 'editor.css'), /@import|url\(\s*["']?(https?:)?\/\//);
});

test('every bundled package is listed with a permitted license and its license text', () => {
  const rows = [...read(EDITOR, 'VENDOR.md').matchAll(/^\| (\S+) \| (\d[^ ]*) \| ([\w.-]+) \| https:/gm)];
  const names = rows.map((r) => r[1]);
  for (const required of ['@tiptap/core', 'prosemirror-view', 'prosemirror-markdown', 'markdown-it']) assert.ok(names.includes(required), required);
  const licenses = read(EDITOR, 'LICENSES.txt');
  for (const [, name, version, license] of rows) {
    assert.match(license, /^(MIT|BSD-2-Clause)$/, name);
    assert.ok(licenses.includes(`===== ${name} ${version} (${license}) =====`), name);
  }
  assert.ok(!names.some((n) => n.includes('tiptap-pro') || n.includes('tiptap-cloud')));
  assert.match(read(PDFJS, 'LICENSE'), /Apache License/);
});

test('editor packages are dev-only, so node_modules copies are never packaged', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const editorDep = /^(@tiptap\/|prosemirror-|markdown-it$|pdfjs-dist$|esbuild$)/;
  assert.deepEqual(Object.keys(pkg.dependencies).filter((d) => editorDep.test(d)), []);
  for (const [name, version] of Object.entries(pkg.devDependencies)) {
    if (editorDep.test(name)) assert.match(version, /^\d/, `${name} must be pinned exactly`);
  }
});

test('CSP allows same-origin workers and still no eval', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'index.html'), 'utf8');
  const csp = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];
  assert.match(csp, /(^|; )worker-src 'self';/);
  assert.doesNotMatch(csp, /unsafe-eval|wasm-unsafe-eval/);
});

// Written exactly as the editor saves it: loading and saving must not rewrite these.
const CANONICAL = [
  '# Title\n\n## Sub with `code`',
  'Plain **bold** *italic* ~~strike~~ <u>under</u> `code`',
  'q1 :: a1\nq2 :: a2\nWhat is it? >> This ^b-1a2b',
  '<!-- pk:q id=b-9x -->',
  '- one\n- two\n  - nested\n- three',
  '3. c\n4. d',
  '- [ ] todo\n- [x] done\n  - [ ] sub',
  '- bullet\n\n* [ ] task',
  '[[Linear Algebra]] and #IT6011 and #[[exam prep]] [[snake_case|alias]]',
  '- [[Week 1]] :: intro\n\n[[Page]]',
  '> quote\n> second line',
  '````\n```\nnested fence with a :: b >> c\n```\n````',
  'above\n\n---\n\nbelow',
  '| h1 | h2 |\n| --- | --- |\n| a \\| b | **c** |\n|  | d |',
  '[link](https://example.com "T") [`code link`](https://example.com/x) <https://example.com>',
  '![alt](polykit-asset://nb/a.png) ![remote](https://example.com/p.png "t")',
  'ملاحظات بالعربية :: إجابة **مهمة**\nسطر ثان',
  'a \\<u>literal\\</u> tag and <script>x</script>',
  '- item\n\n  ```py\n  x\n  ```\n- > quoted item',
  '',
];

test('Markdown round-trip is exact for canonical notes', () => {
  for (const markdown of CANONICAL) assert.equal(roundTrip(markdown), markdown);
});

test('Markdown written another way keeps the same document', () => {
  const inputs = [
    'line one  \nline two\\\nline three',
    'text\n=== not a heading\n\\- not a list\n+',
    'literal \\&amp; stays and 2 * 3 [1]',
    'Title ending in #\n===',
    'text ![i](polykit-asset://x.png) after\n\n---\n\n[![i](polykit-asset://x.png)',
    '- a\n\n  - ',
    '- a\n\n  ---',
    '* a\n* b',
    '```js\ncode\n```inner\n```',
  ];
  for (const input of inputs) {
    const saved = roundTrip(input);
    assert.deepEqual(doc(saved), doc(input), JSON.stringify(input));
    assert.equal(roundTrip(saved), saved);
  }
});

test('a list mixing checkboxes and plain items keeps both', () => {
  const saved = roundTrip('- [ ] a\n- plain\n- [x] b\n  - nested\n  - [ ] sub');
  assert.equal(saved, '- [ ] a\n\n* plain\n\n- [x] b\n  - nested\n  * [ ] sub');
  assert.equal(roundTrip(saved), saved);
  const json = JSON.stringify(doc(saved));
  assert.equal((json.match(/"taskItem"/g) || []).length, 3);
  assert.doesNotMatch(json, /\[[ x]\] /);
});

test('wiki links with Markdown inside the title still round-trip', () => {
  for (const input of ['[[a *b*]]', '[[_x_]]', '[[a`b`]]']) {
    const saved = roundTrip(input);
    assert.deepEqual(doc(saved), doc(input), input);
  }
});

test('math and callouts are saved exactly as written', () => {
  const cases = [
    '$a_1 + \\frac{x}{2}$',
    '$\\{a\\}$ and $x * y * z$ then **$e^{i\\pi}$**',
    '$$x_1 \\\\ y_2$$',
    '$$\n\\sum_{i=1}^n i_*\n\n[a] & b\n$$',
    '- step\n\n  $$\n  a_1\n  $$',
    '$$ \\sum_i\nx_i $$',
    'costs $5 and $10, or \\$x\\$ literally',
    '> [!note] Title\n> body with $y_1$',
    '> [!warning]-\n>\n> - [ ] check',
    '| f |\n| --- |\n| $\\|x\\|$ |',
    '```\n$$\nnot math\n$$\n```',
  ];
  for (const markdown of cases) assert.equal(roundTrip(markdown), markdown);
  assert.equal(doc('$$\na_1\n$$').content[0].attrs.language, '$$');
});

test('dollar signs near code do not turn into math', () => {
  for (const markdown of ['use $PATH and `$HOME`', '$$ `x` $$', 'run `a$` then b$c']) {
    assert.equal(roundTrip(markdown), markdown);
    assert.match(JSON.stringify(doc(markdown)), /"type":"code"/, markdown);
  }
});

test('math typed into the editor is not escaped on save', () => {
  const schema = codec.parse('x').type.schema;
  const typed = '$\\frac{1}{2}$ and [!tip] _not italic_';
  const saved = codec.serialize(schema.node('doc', null, [schema.node('paragraph', null, [schema.text(typed)])]));
  assert.equal(saved, '$\\frac{1}{2}$ and [!tip] \\_not italic\\_');
  assert.equal(codec.parse(saved).textContent, typed);
});

test('unsafe link schemes stay plain text and remote images are never loaded', () => {
  const json = JSON.stringify(doc('[x](javascript:alert(1)) [y](file:///etc/passwd) ![z](data:text/html,hi)'));
  assert.doesNotMatch(json, /"type":"(link|image)"/);
  assert.equal(kit.isLocalImageSrc('https://example.com/a.png'), false);
  assert.equal(kit.isLocalImageSrc('//example.com/a.png'), false);
  assert.equal(kit.isLocalImageSrc('polykit-asset://nb/a.png'), true);
});

test('==highlight== is a mark that round-trips; comparisons and escaped text stay text', () => {
  const marked = (md) => JSON.stringify(doc(md)).includes('"highlight"');
  for (const md of ['A ==key idea== here', '==**bold** idea==', '- ==item==', '==one== and ==two==']) {
    assert.ok(marked(md), md);
    assert.equal(roundTrip(md), md);
  }
  for (const md of ['if a==b and c==d', 'x == y == z', '`==code==`', '\\==not marked==']) {
    assert.equal(marked(md), false, md);
    assert.equal(roundTrip(roundTrip(md)), roundTrip(md));
    assert.equal(marked(roundTrip(md)), false, `${md} became marked after saving`);
  }
});

test('a citation link, on text or on a cropped picture, survives saving; other polykit links are not links', () => {
  const link = 'polykit://open/source/src_0123456789abcdef#h-abc12345';
  for (const md of [`[Notes, p. 3](${link})`, `[![Figure, p. 3|50%](assets/${'a'.repeat(40)}.png)](${link})`]) assert.equal(roundTrip(md), md);
  assert.equal(kit.isSafeLink(link), true);
  assert.equal(kit.isSafeLink('polykit://addon/some-addon/run'), false);
  assert.equal(kit.isSafeLink('javascript:alert(1)'), false);
});

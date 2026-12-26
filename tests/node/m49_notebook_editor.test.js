'use strict';

// Stage N5: the block editor keeps notes as Markdown, knows which line is being typed, loads its
// bundles only from a fixed list, and PolyNotebooks' controls are labelled for one platform.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const { folderDigest } = require('../../scripts/vendor/build-editor');
const Blocks = require('../../src/shared/notebookBlocks');
const platform = require('../../src/shared/platform');
const loader = require('../../src/renderer/features/notebook/editor/loader.js');
const adapter = require('../../src/renderer/features/notebook/editor/createEditor.js');
const { filterCommands, COMMANDS } = require('../../src/renderer/features/notebook/editor/commands.js');
const { mathSpans, calloutKind } = require('../../src/renderer/features/notebook/editor/mathCallout.js');
const ribbon = require('../../src/renderer/features/notebook/ribbon.js');
const { readSourceGroup } = require('../shared/sourceTree');

const ROOT = path.join(__dirname, '..', '..');
const RENDERER = path.join(ROOT, 'src', 'renderer');
const read = (...parts) => fs.readFileSync(path.join(RENDERER, ...parts), 'utf8');

const context = { console, URL };
context.window = context;
vm.createContext(context);
vm.runInContext(read('vendor', 'editor', 'polykit-editor.js'), context);
const Kit = context.PolyKitEditorKit;
// The editor adds `dir` itself (its `textDirection` option); a bare schema needs it declared.
const direction = Kit.Extension.create({
  name: 'testDirection',
  addGlobalAttributes: () => [{ types: ['paragraph', 'heading'], attributes: { dir: { default: null } } }],
});
const schema = Kit.getSchema([...Kit.buildExtensions(), direction]);
const codec = Kit.createMarkdownCodec(schema);

/** Position at the end of the first line that holds `text`. */
function endOf(doc, text) {
  const line = adapter.documentLines(doc).find((l) => l.text.includes(text));
  assert.ok(line, `no line holds ${text}`);
  return line.to;
}

test('pasted Markdown keeps its blocks, assistant math becomes $ math, and plain lines stay plain', () => {
  const paste = adapter.pastedMarkdown;
  assert.equal(paste('Two lines\nof plain text, 3 - 1 = 2'), null);
  assert.equal(paste(''), null);
  const source = ['# Access control', '', 'See \\(E = mc^2\\) and:', '', '\\[', '\\frac{1}{3}', '\\]', '', '| Model | Who |', '| --- | --- |', '| DAC | Owner |', '',
    '- [ ] Read', '- [x] Watch', '', '> A quote', '', '```js', 'const re = /\\(a\\)/;', '```', 'After'].join('\r\n');
  const text = paste(source);
  assert.match(text, /See \$E = mc\^2\$ and:\n\n\$\$\\frac\{1\}\{3\}\$\$\n/);
  assert.match(text, /const re = \/\\\(a\\\)\/;/, 'code is left as it is');
  const kinds = [];
  codec.parse(text).forEach((node) => kinds.push(node.type.name));
  assert.deepEqual(kinds, ['heading', 'paragraph', 'paragraph', 'table', 'taskList', 'blockquote', 'codeBlock', 'paragraph']);
});

test('the caret maps to its exact Markdown line, and that line gets no anchor', () => {
  const markdown = [
    'intro :: paragraph',
    '',
    '- outer :: one',
    '  - nested :: two',
    '  - nested :: three',
    '- first :: part',
    '  second :: part',
    '',
    '> [!note] Title',
    '> callout :: body',
    '',
    '| h |',
    '| --- |',
    '| cell |',
  ].join('\n');
  const doc = codec.parse(markdown);
  assert.equal(codec.serialize(doc), markdown);
  const state = Kit.EditorState.create({ doc });
  const lines = markdown.split('\n');
  for (const text of ['intro', 'nested :: two', 'second :: part', 'callout :: body', 'cell']) {
    const [line] = adapter.linesOfPositions(state, codec.serialize, [endOf(doc, text)]);
    assert.ok(lines[line].includes(text), `${text} resolved to ${JSON.stringify(lines[line])}`);
    const anchored = Blocks.ensureIds(markdown, { skipLine: line + 1 }).split('\n');
    assert.equal(anchored[line], lines[line], `${text} must not be anchored while typing`);
  }
  // All at once, as the anchor pass does.
  const all = adapter.documentLines(doc).map((l) => l.to);
  const numbers = adapter.linesOfPositions(state, codec.serialize, all);
  assert.deepEqual([...numbers], [...numbers].sort((a, b) => a - b));
  assert.ok(numbers.every((n) => n >= 0));
});

test('a picture keeps its width as `![alt|50%](src)`, in a table too', () => {
  for (const md of ['![dot|50%](assets/a.png)', '![|35%](assets/a.png)', '| ![dot\\|75%](assets/a.png) |\n| --- |\n| x |']) {
    assert.equal(codec.serialize(codec.parse(md)), md);
  }
  const image = codec.parse('![dot|50%](assets/a.png)').firstChild.firstChild;
  assert.deepEqual([image.attrs.alt, image.attrs.width], ['dot', 50]);
  // Out of range is just alt text.
  assert.equal(codec.parse('![a|500%](assets/a.png)').firstChild.firstChild.attrs.width, null);
});

test('alignment, math, callouts, tables, pictures and Arabic survive a save', () => {
  for (const markdown of [
    '<!-- pk:align center -->\nCentred',
    '<!-- pk:align right -->\n## عنوان\n\nplain',
    '<!-- pk:dir rtl -->\nRight to left',
    '<!-- pk:align center -->\n<!-- pk:dir rtl -->\nBoth',
    '![diagram](assets/0123456789abcdef.png)',
    'ملاحظة $x^2$ مهمة\n\n$$\n\\int_0^1 x\n$$',
  ]) assert.equal(codec.serialize(codec.parse(markdown)), markdown);
  assert.equal(codec.parse('<!-- pk:align center -->\nA').firstChild.attrs.textAlign, 'center');
  assert.equal(codec.parse('<!-- pk:dir rtl -->\nA').firstChild.attrs.dir, 'rtl');
});

test('math spans and callout markers are found without touching money or escapes', () => {
  assert.deepEqual(mathSpans('a $x^2$ b $$y$$ c').map((s) => [s.source, s.display]), [['x^2', false], ['y', true]]);
  assert.deepEqual(mathSpans('costs $5 and $10, or \\$x\\$'), []);
  assert.equal(calloutKind('[!warning]- Careful').kind, 'warning');
  assert.equal(calloutKind('[!unknown] x').kind, 'note');
  assert.equal(calloutKind('[not] x'), null);
});

test('slash commands filter by name and keyword, and each has a ribbon action', () => {
  assert.equal(filterCommands('tab')[0].id, 'table');
  assert.ok(filterCommands('equation').some((c) => c.id === 'math'));
  assert.deepEqual(filterCommands('zzz'), []);
  assert.equal(filterCommands('').length, COMMANDS.length);
  const { items } = require('../../src/renderer/features/notebook/editor/toolbar.js');
  const onRibbon = new Set(items().flatMap((i) => [i.id, i.command]));
  // Headings are the style dropdown, and inline math is typed.
  const elsewhere = ['text', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'inline-math'];
  assert.deepEqual(COMMANDS.map((c) => c.id).filter((id) => !onRibbon.has(id) && !elsewhere.includes(id)), []);
});

test('shortcut labels name one platform only', () => {
  const { items } = require('../../src/renderer/features/notebook/editor/toolbar.js');
  const shortcuts = items().map((i) => i.shortcut).filter(Boolean);
  assert.ok(shortcuts.includes('Mod+B'));
  for (const accel of shortcuts) {
    assert.doesNotMatch(platform.formatShortcut(accel, 'win32'), /⌘|⇧|Mod/);
    assert.doesNotMatch(platform.formatShortcut(accel, 'darwin'), /Ctrl|Mod/);
  }
  assert.equal(platform.formatShortcut('Mod+B', 'win32'), 'Ctrl+B');
  assert.equal(platform.formatShortcut('Mod+B', 'darwin'), '⌘B');
});

test('only the fixed vendor bundles are ever added as scripts', () => {
  assert.ok(Object.isFrozen(loader.BUNDLES));
  for (const bundle of Object.values(loader.BUNDLES)) {
    assert.ok(Object.isFrozen(bundle));
    for (const file of [bundle.script, bundle.style]) {
      assert.match(file, /^\.\/vendor\/[\w./-]+$/);
      assert.ok(fs.existsSync(path.join(RENDERER, file)), file);
    }
  }
  const adders = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'vendor' ? null : walk(full);
    if (entry.name.endsWith('.js') && /createElement\(\s*['"]script['"]|inject\(\s*['"]script['"]/.test(fs.readFileSync(full, 'utf8'))) adders.push(entry.name);
    return null;
  });
  walk(RENDERER);
  // core/addons.js (the app page) and boot/addonWindow.js (the Kip windows) add installed addons' own scripts, and
  // only from polykit-addon:// (see each page's CSP).
  assert.deepEqual(adders, ['addonWindow.js', 'addons.js', 'loader.js']);
  assert.match(fs.readFileSync(path.join(RENDERER, 'boot', 'addonWindow.js'), 'utf8'), /polykit-addon:/);
  const addonLoader = fs.readFileSync(path.join(RENDERER, 'core', 'addons.js'), 'utf8');
  assert.match(addonLoader, /polykit-addon:/);
});

test('the vendored KaTeX is unmodified, licensed and offline', () => {
  const dir = path.join(RENDERER, 'vendor', 'katex');
  const listed = [...read('vendor', 'katex', 'VENDOR.md').matchAll(/^\| (\S+) \| ([a-f0-9]{64}) \|$/gm)];
  assert.equal(listed.length, 4);
  for (const [, file, hash] of listed) {
    const actual = file.endsWith('/') ? folderDigest(path.join(dir, file)) : crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex');
    assert.equal(actual, hash, `${file} was changed by hand; rebuild with scripts/vendor/build-katex.js`);
  }
  assert.match(read('vendor', 'katex', 'LICENSE'), /MIT License/);
  assert.doesNotMatch(read('vendor', 'katex', 'katex.min.css'), /@import|url\(\s*["']?(https?:)?\/\/|\.(woff|ttf)\)/);
  assert.doesNotMatch(read('vendor', 'katex', 'katex.min.js'), /\beval\s*\(|new Function/);
  const pkg = require('../../package.json');
  assert.match(pkg.devDependencies.katex, /^\d/);
  assert.equal(pkg.dependencies.katex, undefined);
});

test('the Study ribbon moves the existing Practice buttons, which keep their ids', () => {
  const html = readSourceGroup('html');
  for (const id of [...Object.values(ribbon.MOVED).flat(), ...ribbon.DECK_MENU_IDS]) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `${id} must exist exactly once`);
  }
  assert.deepEqual(ribbon.DECK_MENU_IDS, ['btn-study-remind-task', 'btn-study-delete-deck']);
  // Creating a deck is at the top of the Decks sidebar, not in a ribbon menu.
  assert.match(html, /<div class="pk-side-create"[^>]*>\s*<button[^>]+id="btn-study-new-deck"/);
  assert.ok(html.includes('data-surface-host="study.sidebar.create"'), 'Study sidebar create slot exists for LMS addons');
  // Import and Export sit side by side in Transfer, where PolyNotebooks has them too.
  assert.deepEqual(ribbon.MOVED.transfer, ['btn-study-import', 'btn-study-export']);
});

test('the selection toolbar sits above, flips below near the top, and stays inside', () => {
  const { place } = require('../../src/renderer/features/notebook/editor/bubble.js');
  const bounds = { top: 100, left: 0, right: 600 };
  const size = { width: 200, height: 36 };
  assert.deepEqual(place({ top: 300, bottom: 320, left: 250, right: 350 }, size, bounds), { below: false, top: 256, left: 200 });
  assert.deepEqual(place({ top: 110, bottom: 130, left: 0, right: 20 }, size, bounds), { below: true, top: 138, left: 0 });
  assert.equal(place({ top: 300, bottom: 320, left: 580, right: 600 }, size, bounds).left, 400);
});

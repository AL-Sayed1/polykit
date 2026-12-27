'use strict';
// PolyKit Docs (the Help view): the page format, safe inline text, per-OS copy, search, and the demo player's maths.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const HELP = path.join(ROOT, 'src', 'renderer', 'features', 'help');
const Docs = require('../../src/shared/helpDocs.js');
for (const f of fs.readdirSync(path.join(HELP, 'pages'))) require(path.join(HELP, 'pages', f));
const { VIEWS } = require('../../src/shared/views.js');
const { ACTIONS } = require('../../src/shared/shortcuts.js');

const win = { platform: 'win32', keys: (a) => a.replace('Mod', 'Ctrl'), action: (id) => `[${id}]` };
const mac = { platform: 'darwin', keys: (a) => a.replace('Mod+', '⌘'), action: (id) => `[${id}]` };

test('every page is valid: known group, links, related pages, views and demos', () => {
  assert.deepEqual(Docs.validate({ views: VIEWS.map((v) => v.id), showmeIds: Object.keys(require('../../src/renderer/features/help.js').SHOW_ME), sandboxIds: [...fs.readFileSync(path.join(__dirname, '../../src/renderer/features/help/sandbox.js'), 'utf8').matchAll(/define\('([a-z0-9-]+)'/g)].map((m) => m[1]).concat(fs.existsSync(path.join(__dirname, '../../src/renderer/features/help/sandboxes')) ? fs.readdirSync(path.join(__dirname, '../../src/renderer/features/help/sandboxes')).flatMap((f) => [...fs.readFileSync(path.join(__dirname, '../../src/renderer/features/help/sandboxes', f), 'utf8').matchAll(/define\('([a-z0-9-]+)'/g)].map((m) => m[1])) : []), showcaseIds: fs.readdirSync(path.join(__dirname, '../../src/renderer/features/help/showcase')).flatMap((f) => [...fs.readFileSync(path.join(__dirname, '../../src/renderer/features/help/showcase', f), 'utf8').matchAll(/Show\.define\('([a-z0-9-]+)'/g)].map((m) => m[1])) }), []);
  assert.ok(Docs.ordered().length >= 30, 'one page per feature');
  const ids = Docs.ordered().map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'page ids are unique');
});

test('keys blocks name real shortcut actions, or a fixed key', () => {
  const actionIds = new Set(ACTIONS.map((a) => a.id));
  for (const page of Docs.ordered()) {
    for (const s of page.sections) {
      for (const b of s.blocks.filter((x) => x[0] === 'keys')) {
        for (const [id] of b[1]) assert.ok(actionIds.has(id) || /^key:/.test(id), `${page.id}: unknown action ${id}`);
      }
    }
  }
});

test('inline text is escaped before markup is added', () => {
  const html = Docs.inline('<img src=x onerror=alert(1)> **bold** `a<b` {key:Mod+K} {kbd:nav.spotlight} {ui:Save} [[kip|Meet Kip]]', win);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<code>a&lt;b<\/code>/);
  assert.match(html, /<kbd class="pk-doc-kbd" data-kbd="Mod\+K">Ctrl\+K<\/kbd>/);
  assert.match(html, /data-shortcut="nav\.spotlight"/);
  assert.match(html, /<span class="pk-doc-ui">Save<\/span>/);
  assert.match(html, /data-doc-link="kip"[^>]*>Meet Kip</);
});

test('{os:...} picks each platform its own words, and no page hedges with Ctrl/Cmd', () => {
  assert.equal(Docs.plain('{os:the taskbar|the menu bar}', win), 'the taskbar');
  assert.equal(Docs.plain('{os:the taskbar|the menu bar}', mac), 'the menu bar');
  const src = fs.readdirSync(path.join(HELP, 'pages')).map((f) => fs.readFileSync(path.join(HELP, 'pages', f), 'utf8')).join('\n');
  assert.doesNotMatch(src, /Ctrl\/Cmd|Cmd\/Ctrl|\(Win\/Mac\)/);
});

test('a link to a section of a page renders as a link that opens that section', () => {
  const [page] = Docs.ordered();
  const section = page.sections[0].id;
  const html = Docs.inline(`See [[${page.id}#${section}|there]].`);
  assert.ok(html.includes(`data-doc-link="${page.id}" data-doc-section="${section}">there</a>`), html);
  assert.equal(Docs.plain(`See [[${page.id}#${section}|there]].`), 'See there.');
  const rendered = Docs.ordered().flatMap((p) => p.sections.flatMap((s) => s.blocks)).map((b) => Docs.plain(JSON.stringify(b)));
  assert.deepEqual(rendered.filter((text) => /\[\[[a-z0-9-]+#/.test(text)), [], 'no section link is left as raw text');
});

test('search finds the page and the section that answer a question', () => {
  const top = (q) => Docs.search(q, win)[0];
  assert.equal(top('drag kip').page.id, 'kip');
  assert.equal(top('edit before').page.id, 'spotlight');
  assert.equal(top('install addon').page.id, 'addons');
  assert.equal(top('single sign-on').page.id, 'addon-login');
  assert.equal(top('license').page.id, 'licenses');
  assert.deepEqual(Docs.search('zzzz-nothing', win), []);
});

test('pages and neighbours follow the rail order, starting at the welcome page', () => {
  const ordered = Docs.ordered();
  assert.equal(ordered[0].id, 'welcome');
  const { prev, next } = Docs.neighbours('kip');
  assert.equal(ordered.indexOf(prev) + 2, ordered.indexOf(next));
  assert.equal(Docs.neighbours('welcome').prev, null);
});

test('the help scripts are loaded by index.html in a working order and no MP4 is bundled', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'index.html'), 'utf8');
  const at = (src) => html.indexOf(`<script src="${src}"></script>`);
  for (const src of ['../shared/helpDocs.js', './features/help/icons.js', './kip/sprite.js', './kip/room.js', './kip/bubble.js',
    './kipPet/body.js', './kipPet/poses.js', './features/help/showcase/stage.js', './features/help/showcase/kip.js', './features/help.js']) assert.ok(at(src) > 0, `${src} loaded`);
  for (const pageFile of fs.readdirSync(path.join(HELP, 'pages')).filter((f) => f.endsWith('.js'))) {
    assert.ok(at(`./features/help/pages/${pageFile}`) > 0, `help/pages/${pageFile} loaded by index.html`);
  }
  assert.ok(at('./kip/sprite.js') < at('./kipPet/body.js'), 'body reads sprite when it loads');
  assert.ok(at('./kip/room.js') < at('./features/help/showcase/kip.js'));
  assert.ok(at('./kip/bubble.js') < at('./features/help/showcase/kip.js'));
  assert.ok(at('./kipPet/body.js') < at('./features/help/showcase/kip.js'));
  assert.ok(at('./kipPet/poses.js') < at('./features/help/showcase/kip.js'));
  assert.ok(at('./features/help/showcase/stage.js') < at('./features/help/showcase/kip.js'));
  const files = fs.readdirSync(HELP, { recursive: true }).map(String);
  assert.equal(files.some((f) => /\.(mp4|webm|mov|gif)$/i.test(f)), false);
});

test('the demo player maths: spans clamp and springs settle', () => {
  const Show = require('../../src/renderer/features/help/showcase/stage.js');
  const M = Show.motion;
  assert.equal(M.span(50, 100, 200), 0);
  assert.equal(M.span(250, 100, 200), 1);
  assert.equal(M.span(150, 100, 200), 0.5);
  assert.ok(Math.abs(M.spring(5000, { stiffness: 200, damping: 14 }) - 1) < 0.01);
  assert.deepEqual(M.mixP({ x: 0, y: 0 }, { x: 10, y: 20 }, 0.5), { x: 5, y: 10 });
  assert.equal(Show.WIDTH / Show.HEIGHT, 1.6);
});

test('the Keyboard shortcuts page lists every category of the registry, and search finds its actions', () => {
  const Shortcuts = require('../../src/shared/shortcuts.js');
  const page = Docs.get('keyboard-shortcuts');
  assert.ok(page && !page.draft, 'the page is written');
  const listed = page.sections.flatMap((s) => s.blocks).filter((b) => b[0] === 'shortcuts').map((b) => b[1]);
  // Every built-in category, plus one block that lists whatever addons add.
  assert.deepEqual(listed.sort(), [...Shortcuts.CORE_CATEGORIES.map((c) => c.id), 'addons'].sort());
  for (const q of ['zoom', 'collapse sidebar', 'reset zoom']) {
    assert.ok(Docs.search(q).slice(0, 3).some((r) => r.page.id === 'keyboard-shortcuts'), `"${q}" finds the shortcut list`);
  }
});

test('Spotlight launchers start with a filter or command that Spotlight knows', () => {
  const launches = Docs.ordered().flatMap((p) => p.sections.flatMap((s) => s.blocks)).filter((b) => b[0] === 'launch').flatMap((b) => b[1]);
  assert.ok(launches.length >= 8);
  const known = /^(files:|materials:|assign:|quiz:|course:|task:|tag:|is:pending|is:overdue|\+task|\+exam|\+note|\+pomo) /;
  for (const [q, label] of launches) {
    assert.match(q, known, `${q} is a Spotlight filter or command`);
    assert.ok(label);
  }
});

test('"Show me" targets open a real view and point at a control that exists', () => {
  const { SHOW_ME } = require('../../src/renderer/features/help.js');
  const html = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'index.html'), 'utf8');
  const rendererJs = fs.readdirSync(path.join(ROOT, 'src', 'renderer'), { recursive: true }).map(String)
    .filter((f) => f.endsWith('.js') && !f.startsWith('vendor')).map((f) => fs.readFileSync(path.join(ROOT, 'src', 'renderer', f), 'utf8')).join('\n');
  const views = VIEWS.map((v) => v.id);
  for (const [id, t] of Object.entries(SHOW_ME)) {
    assert.ok(t.view === null || views.includes(t.view), `${id}: view ${t.view}`);
    if (t.section) assert.ok(['overview', 'notes', 'practice'].includes(t.section), `${id}: section ${t.section}`);
    assert.ok(t.label && t.selector, `${id}: label and selector`);
    for (const [, domId] of t.selector.matchAll(/#([A-Za-z0-9_-]+)/g)) {
      assert.ok(html.includes(`id="${domId}"`) || new RegExp(`['"]${domId}['"]`).test(rendererJs), `${id}: #${domId} is in index.html or drawn by a feature`);
    }
  }
  const used = Docs.ordered().flatMap((p) => p.sections.flatMap((s) => s.blocks)).filter((b) => b[0] === 'showme');
  assert.ok(used.length >= 10 && used.length <= 16, `a handful of Show me buttons, not one per paragraph (${used.length})`);
});

test('Kip guides a handful of pages with one short line each', () => {
  const guided = Docs.ordered().filter((p) => p.guide);
  assert.ok(guided.length >= 10 && guided.length <= 16, `${guided.length} pages`);
  for (const p of guided) assert.ok(p.guide.length <= Docs.GUIDE_MAX, `${p.id}: ${p.guide.length} characters`);
});

test('the first-run invite to the docs shows once, and never to someone who already used PolyKit', () => {
  assert.equal(Docs.inviteDecision(null, {}), 'show', 'a new profile is invited');
  assert.equal(Docs.inviteDecision(null, { storedKeys: ['help.page'] }), 'show', 'the docs remembering a page is not use');
  for (const recorded of ['shown', 'opened', 'dismissed', 'existing']) assert.equal(Docs.inviteDecision(recorded, {}), 'skip', recorded);
  for (const signals of [{ storedKeys: ['polykit_sidebar_width'] }, { signedIn: true }, { tasks: 2 }, { decks: 1 }, { pinned: 1 }]) {
    assert.equal(Docs.inviteDecision(null, signals), 'existing', JSON.stringify(signals));
  }
  // The renderer records the invite before it draws it, so closing PolyKit straight away still counts as shown.
  const src = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'features', 'help.js'), 'utf8');
  assert.match(src, /function showInvite\(\) \{\s*prefs\?\.set\(PREF_INVITE, 'shown'\);/);
  assert.match(src, /if \(verdict === 'existing'\) prefs\?\.set\(PREF_INVITE, 'existing'\);/);
});

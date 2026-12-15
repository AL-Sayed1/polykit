import crypto from 'node:crypto';
// Builds the PolyKit website (this gh-pages branch) from a PolyKit checkout.
//
//   cd tools && npm install && POLYKIT_SRC=/path/to/polykit node build.mjs
//
// What it writes, next to tools/:
//   assets/app/app.css       PolyKit's own stylesheets, so the docs and demos look exactly like the app
//   assets/app/demos.js      the docs' live demos and try-it sandboxes, with the app parts they draw from
//   assets/app/fonts, img    the fonts and pictures those need
//   docs/*.html              every page of the in-app Help, reworked for the web (see WEB below)
//   docs/search.json         the docs search index
//   index.html, whats-new.html, 404.html   from tools/content/*.html
// Releases for What's new come from the GitHub API, or tools/releases.json when offline.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS, '..');
const SRC = path.resolve(process.env.POLYKIT_SRC || path.join(ROOT, '..', 'polykit'));
const REPO = 'AL-Sayed1/polykit';
const SITE_URL = 'https://al-sayed1.github.io/polykit/';

const read = (p) => fs.readFileSync(p, 'utf8');
const write = (p, s) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, s);
};
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const copyDir = (from, to, filter = () => true) => {
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from)) if (filter(f)) fs.copyFileSync(path.join(from, f), path.join(to, f));
};

if (!fs.existsSync(path.join(SRC, 'src', 'shared', 'helpDocs.js'))) {
  console.error(`No PolyKit checkout at ${SRC}. Set POLYKIT_SRC.`);
  process.exit(1);
}
const pkg = JSON.parse(read(path.join(SRC, 'package.json')));
const VERSION = pkg.version;

// ------------------------------------------------------------------ the app's own code, loaded once in a DOM
const APP_JS = [
  'shared/platform.js', 'shared/views.js', 'shared/shortcuts.js', 'shared/bentoGrid.js',
  'renderer/core/companionStorage.js', 'renderer/core/shortcutState.js',
  'renderer/kip/data.js', 'renderer/kip/levels.js', 'renderer/kip/screenFace.js', 'renderer/kip/petFaces.js',
  'renderer/kip/pomodoroScreen.js', 'renderer/kip/scene.js', 'renderer/kipPet/poses.js', 'renderer/kipPet/petals.js',
  'renderer/spotlightParser.js', 'renderer/features/spotlight/view.js',
  'renderer/features/help/icons.js', 'renderer/features/help/showcase/stage.js',
  'renderer/features/help/showcase/kip.js', 'renderer/features/help/showcase/day.js', 'renderer/features/help/showcase/study.js',
  'renderer/features/help/showcase/notebooks.js', 'renderer/features/help/showcase/coursework.js',
  'renderer/features/help/showcase/power.js', 'renderer/features/help/showcase/extra.js',
  'renderer/features/help/sandbox.js', 'renderer/features/help/sandboxes/basics.js',
];
const DOC_PAGES = ['start', 'day', 'study', 'notebooks', 'coursework', 'power', 'trust', 'addons', 'addonHooks'];

/** The app points at its pictures with '../../assets'; on the site they sit in assets/app/img. */
function patchAssets(code, file) {
  let out = code
    .replace(/const ASSET = '\.\.\/\.\.\/assets';/g, 'const ASSET = PK_ASSETS;')
    .replace(/src: '\.\.\/\.\.\/assets\/([^']+)'/g, "src: PK_ASSETS + '/$1'")
    .replace(/="\.\.\/\.\.\/assets\//g, '="${PK_ASSETS}/');
  if (out.includes('../../assets')) throw new Error(`${file}: an asset path the build does not know how to move`);
  return out;
}

/** Changes for the web: each is checked, so a change in the app's code fails the build instead of passing quietly. */
const WEB_PATCHES = {
  // The focus demo: the app has no "Break Reward Unlocked" banner, so the cursor opens the game from the card's own button.
  'renderer/features/help/showcase/day.js': [
    [/\n\s*<div class="pk-sd-p-banner">[\s\S]*?<\/span>\n\s*<\/div>/, ''],
    ["const banner = $('.pk-sd-p-banner');", "const banner = document.createElement('div');"],
    ["const playBtn = banner.querySelector('[data-sd=\"play\"]');", "const playBtn = host.querySelector('.pk-sd-p-play');"],
    // That button only shows once the round is done, so it is measured with the class that shows it.
    ["play: stagePos(playBtn, world, { x: 640, y: 300 }),", "play: (() => { const had = host.classList.contains('has-game'); host.classList.add('has-game'); const p = stagePos(playBtn, world, { x: 300, y: 420 }); host.classList.toggle('has-game', had); return p; })(),"],
  ],
};
function webPatch(code, file) {
  for (const [from, to] of WEB_PATCHES[file] || []) {
    const next = code.replace(from, to);
    if (next === code) throw new Error(`${file}: a web change no longer matches (${String(from).slice(0, 60)})`);
    code = next;
  }
  return code;
}
const appSources = APP_JS.map((f) => ({ f, code: webPatch(patchAssets(read(path.join(SRC, 'src', f)), f), f) }));
const bundle = [
  '/* PolyKit docs demos, built from the PolyKit app (GPL-3.0-only). Source: https://github.com/' + REPO + ' */',
  "var PK_ASSETS = (function () { try { return new URL('img', document.currentScript.src).href; } catch (e) { return 'assets/app/img'; } })();",
  ...appSources.map(({ f, code }) => `/* ${f} */\n${code}`),
].join('\n');
write(path.join(ROOT, 'assets/app/demos.js'), bundle);

const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.com/assets/app/demos.js' });
const W = dom.window;
W.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
W.eval("var PK_ASSETS = 'IMG';");
for (const { f, code } of appSources) {
  try { W.eval(code); } catch (e) { throw new Error(`${f} did not load: ${e.message}`); }
}
const Icons = W.PolyKitHelpIcons;
const Platform = W.PolyKitPlatform;
const Shortcuts = W.PolyKitShortcuts;
const Show = W.PolyKitHelpShowcase;
const Sandbox = W.PolyKitHelpSandbox;
const icon = (name, size) => Icons.svg(name, size);

// ------------------------------------------------------------------ CSS, fonts and pictures
const indexHtml = read(path.join(SRC, 'src/renderer/index.html'));
const cssFiles = [...indexHtml.matchAll(/<link rel="stylesheet" href="\.\/([^"]+\.css)"/g)].map((m) => m[1]);
let css = cssFiles.map((f) => `/* ${f} */\n${read(path.join(SRC, 'src/renderer', f))}`).join('\n');
css = css
  .replace(/url\((['"]?)\.\.\/\.\.\/assets\/fonts\//g, 'url($1fonts/')
  .replace(/url\((['"]?)\.\.\/\.\.\/\.\.\/assets\//g, 'url($1img/')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\n\s*\n+/g, '\n')
  .replace(/^\s+/gm, '');
if (/url\(['"]?\.\./.test(css)) throw new Error('app.css: an url() the build does not know how to move');
write(path.join(ROOT, 'assets/app/app.css'), `/* PolyKit's own stylesheets (GPL-3.0-only), from https://github.com/${REPO} */\n${css}`);
copyDir(path.join(SRC, 'assets/fonts'), path.join(ROOT, 'assets/app/fonts'), (f) => f.endsWith('.woff2'));
copyDir(path.join(SRC, 'assets/kip'), path.join(ROOT, 'assets/app/img/kip'));
copyDir(path.join(SRC, 'assets/kip-pet'), path.join(ROOT, 'assets/app/img/kip-pet'));
copyDir(path.join(SRC, 'assets/arcade/coffee'), path.join(ROOT, 'assets/app/img/arcade/coffee'));
fs.copyFileSync(path.join(SRC, 'assets/logo.svg'), path.join(ROOT, 'assets/app/img/logo.svg'));
// icon.png is copied by tools/images.sh in a smaller size (it is drawn at 40 px at most).

// ------------------------------------------------------------------ Kip, drawn by the app's own scene
function kipChassis(prefix, mood = 'playful') {
  const tpl = W.document.createElement('template');
  tpl.innerHTML = W.PolyKitKipScene.buildCompanionSceneSvg({ mood, vibe: 'study', lampOn: true, level: 1, idPrefix: prefix, speakerOn: false });
  const src = tpl.content.querySelector('svg');
  const defs = src.querySelector('defs');
  const chassis = src.querySelector('.crt-chassis-group');
  chassis.querySelectorAll('title').forEach((n) => n.remove());
  chassis.querySelectorAll('[tabindex],[role],[data-comp-hit]').forEach((n) => ['tabindex', 'role', 'data-comp-hit', 'aria-label'].forEach((a) => n.removeAttribute(a)));
  return `<svg class="pk-kip-art" viewBox="82 43 178 146" aria-hidden="true" focusable="false">${defs ? defs.outerHTML : ''}${chassis.outerHTML}</svg>`;
}
const KIP_GUIDE = kipChassis('docs_guide_');
if (KIP_GUIDE.includes('IMG/')) throw new Error('Kip art points at a picture');
write(path.join(TOOLS, 'content/_kip.svg'), kipChassis('home_kip_', 'happy'));

/** Kip's whole desk, as the Today card draws it, with its pictures moved to assets/app/img. */
function kipScene(prefix, mood = 'happy', level = 4) {
  const tpl = W.document.createElement('template');
  tpl.innerHTML = W.PolyKitKipScene.buildCompanionSceneSvg({ mood, vibe: 'study', lampOn: true, level, idPrefix: prefix, speakerOn: false });
  const svg = tpl.content.querySelector('svg');
  svg.querySelectorAll('title').forEach((n) => n.remove());
  svg.querySelectorAll('[tabindex],[role],[data-comp-hit]').forEach((n) => ['tabindex', 'role', 'data-comp-hit', 'aria-label'].forEach((a) => n.removeAttribute(a)));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  return svg.outerHTML.replace(/(href)="IMG\//g, '$1="assets/app/img/');
}

// ------------------------------------------------------------------ the docs, reworked for the web
const Docs = require(path.join(SRC, 'src/shared/helpDocs.js'));
global.PolyKitHelpDocs = Docs;
for (const f of DOC_PAGES) require(path.join(SRC, 'src/renderer/features/help/pages', `${f}.js`));

const HOME = 'welcome';
const pageFile = (id) => (id === HOME ? './' : `${id}.html`);

/*
 * The in-app Help can open parts of PolyKit, point at a button ("Show me"), run a key or type into Spotlight. None of
 * that exists on a web page, so:
 *   'open'      → a link to the docs page about that part of PolyKit (dropped when it is the page you are on)
 *   'showme'    → dropped (the steps around it already say where the button is)
 *   'launch'    → the same Spotlight lines, shown as what to type
 *   'keys'      → the keys PolyKit starts with, for Windows and Linux or macOS (the reader picks)
 *   'aiskill'   → the card with what works on the web: the Claude Code plugin commands to copy
 *   the page's Open button → dropped
 * WEB_TEXT rewrites the few sentences that talk about clicking things on the page.
 */
const OPEN_TO_PAGE = {
  settings: 'settings', dashboard: 'today-board', tasks: 'tasks', calendar: 'calendar', moodle: 'moodle-courses', ide: 'ai-mcp',
  'study:practice': 'decks', 'study:notes': 'notebooks', 'study:overview': 'study-hub', study: 'study-hub',
};
const WEB_TEXT = {
  'welcome/first-keys#0': 'These are the keys PolyKit starts with. Each one can be changed in [[keyboard-shortcuts|Settings]].',
  'keyboard-shortcuts/first#0': 'A handful of keys cover most of a day in PolyKit. These are the keys it starts with. In the app, this page shows the keys set on your computer, and clicking one tries it.',
  'keyboard-shortcuts:guide': 'These are the keys PolyKit starts with. Change any of them in Settings.',
  'addon-guide/ai#2': [
    'In PolyKit, {ui:Install for AI Tools} on this card adds the skill to Claude Code, Codex, Antigravity, GitHub Copilot and Cursor on your computer. It is on the AI Integration & MCP page too.',
    '{ui:Copy Prompt} works with any other AI: paste it into the chat and the AI installs the skill itself.',
    'In Claude Code you can also add it as a plugin: `/plugin marketplace add AL-Sayed1/polykit`, then `/plugin install polykit-addon@polykit`.',
  ],
};
const DROP_GUIDE = new Set([]);

/** {os:Windows|macOS} → the Windows words only: the site has one version of the docs, not one per system. Runs before Docs.inline, which escapes everything. */
const OS_OPEN = '\u0001'; const OS_MID = '\u0002'; const OS_END = '\u0003';
const KEY_OPEN = '\u0004';
function webInline(text) {
  const marked = String(text ?? '').replace(/\{os:([^|{}]*)\|([^{}]*)\}/g, (_, a, b) => `${OS_OPEN}${a}${OS_MID}${b}${OS_END}`);
  let html = Docs.inline(marked, {
    platform: 'win32',
    keys: (accel) => accel,
    action: (id) => id,
    title: (id) => (Docs.get(id) ? Docs.get(id).title : id),
  });
  html = html.replace(new RegExp(`${OS_OPEN}([\\s\\S]*?)${OS_MID}([\\s\\S]*?)${OS_END}`, 'g'), '$1');
  html = html.replace(/<kbd class="pk-doc-kbd" data-kbd="([^"]+)">[^<]*<\/kbd>/g, (_, accel) => kbdFor(accel, 'pk-doc-kbd'));
  html = html.replace(/<kbd class="pk-doc-kbd" data-shortcut="([^"]+)">[^<]*<\/kbd>/g, (_, id) => kbdForAction(id, 'pk-doc-kbd'));
  html = html.replace(/<a href="#" class="pk-doc-link" data-doc-link="([a-z0-9-]+)">/g, (_, id) => `<a href="${pageFile(id)}" class="pk-doc-link">`);
  return html;
}
const fmtKeys = (accel, os) => Platform.formatShortcut(accel, os === 'mac' ? 'darwin' : 'win32');
function kbdFor(accel, cls = '') {
  return `<kbd${cls ? ` class="${cls}"` : ''}>${esc(fmtKeys(accel, 'win'))}</kbd>`;
}
function actionKeys(id) {
  const a = Shortcuts.getAction ? Shortcuts.getAction(id) : Shortcuts.ACTIONS.find((x) => x.id === id);
  if (!a || !a.defaults) return null;
  return { win: a.defaults.win ? fmtKeys(a.defaults.win, 'win') : '', mac: a.defaults.mac ? fmtKeys(a.defaults.mac, 'mac') : '' };
}
function kbdForAction(id, cls = '') {
  const k = actionKeys(id);
  if (!k) return `<kbd${cls ? ` class="${cls}"` : ''}>${esc(id)}</kbd>`;
  const show = (s) => s || 'Not set';
  return `<kbd${cls ? ` class="${cls}"` : ''}>${esc(show(k.win))}</kbd>`;
}

function keyRow([id, label]) {
  const fixed = id.startsWith('key:') ? id.slice(4) : null;
  return `<div class="pk-doc-key"><span>${webInline(label)}</span>${fixed ? kbdFor(fixed) : kbdForAction(id)}</div>`;
}

function shortcutsBlock(category) {
  if (category === 'addons') return '<p class="pk-doc-muted">Addons you install can add their own shortcuts. One that opens an addon page is listed under Navigation with the other pages, and the rest show up here and in Settings.</p>';
  const tag = (a) => (a.scope === 'global' ? '<span class="pk-doc-sc-tag">Any app</span>' : a.globalCapable ? '<span class="pk-doc-sc-tag">Can work in any app</span>' : '');
  const actions = Shortcuts.ACTIONS.filter((a) => a.category === category).map((a) => `
      <div class="pk-doc-sc-row">
        <span class="pk-doc-sc-name">${esc(a.label)}${a.description ? `<small>${esc(a.description)}</small>` : ''}</span>
        ${tag(a)}
        ${kbdForAction(a.id)}
      </div>`).join('');
  const fixed = Shortcuts.CONTEXT_KEYS.filter((c) => c.category === category).map((c) => `
      <div class="pk-doc-sc-row is-fixed">
        <span class="pk-doc-sc-name">${esc(c.label)}</span>
        <span class="pk-doc-sc-keys">${c.keys.map((k) => kbdFor(k)).join('')}</span>
      </div>`).join('');
  return `<div class="pk-doc-sc">${actions}${fixed ? `<div class="pk-doc-sc-group">On one page only</div>${fixed}` : ''}</div>`;
}

function mapBlock() {
  return `<div class="pk-doc-map">${Docs.nav().filter((g) => g.id !== 'start').map((g) => `
      <div class="pk-doc-map-group">
        <h3>${esc(g.title)}</h3>
        <div class="pk-doc-map-grid">${g.pages.map((p) => `
          <a href="${pageFile(p.id)}" class="pk-doc-map-card">
            <span class="pk-doc-map-icon">${icon(p.icon, 18)}</span>
            <span class="pk-doc-map-text"><strong>${esc(p.title)}</strong><span>${esc(plain(p.summary))}</span></span>
          </a>`).join('')}
        </div>
      </div>`).join('')}</div>`;
}
const plain = (t) => Docs.plain(String(t ?? '').replace(/\{os:([^|{}]*)\|[^{}]*\}/g, '$1'), { keys: (a) => fmtKeys(a, 'win'), action: (id) => actionKeys(id)?.win || id });

const AI_SKILL = `<div class="pk-doc-aiskill"><div class="card pk-ai-skill">
  <div class="pk-ai-skill-head">
    <span class="pk-ai-skill-icon">${icon('spark', 18)}</span>
    <div>
      <h2>Build Addons with AI</h2>
      <p>Describe the addon you want. Your AI builds, tests and packs it with PolyKit's addon skill. In PolyKit, this card installs the skill for you. In Claude Code, add it as a plugin:</p>
    </div>
  </div>
  <div class="pk-ai-skill-actions">
    <button type="button" class="btn btn-primary btn-sm" data-copy="/plugin marketplace add AL-Sayed1/polykit">Copy step 1</button>
    <button type="button" class="btn btn-sm" data-copy="/plugin install polykit-addon@polykit">Copy step 2</button>
  </div>
  <p class="pk-ai-skill-status" role="status" aria-live="polite"></p>
</div></div>`;

function block(b, page, at) {
  const [kind, a, c, d] = b;
  switch (kind) {
    case 'p': return `<p>${webInline(a)}</p>`;
    case 'steps': return `<ol class="pk-doc-steps">${a.map((s) => `<li>${webInline(s)}</li>`).join('')}</ol>`;
    case 'list': return `<ul class="pk-doc-list">${a.map((s) => `<li>${webInline(s)}</li>`).join('')}</ul>`;
    case 'tip': case 'note': case 'warn': {
      const label = c || { tip: 'Tip', note: 'Good to know', warn: 'Careful' }[kind];
      return `<aside class="pk-doc-callout is-${kind}"><span class="pk-doc-callout-icon">${icon(kind, 16)}</span><div><strong>${webInline(label)}</strong><p>${webInline(a)}</p></div></aside>`;
    }
    case 'keys': return `<div class="pk-doc-keys">${a.map(keyRow).join('')}</div>`;
    case 'table': return `<div class="pk-doc-table-wrap"><table class="pk-doc-table"><thead><tr>${a.map((h) => `<th>${webInline(h)}</th>`).join('')}</tr></thead><tbody>${c.map((r) => `<tr>${r.map((cell) => `<td>${webInline(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    case 'code': return `<figure class="pk-doc-code"><div class="pk-doc-code-head"><span>${esc(a || 'code')}</span><button type="button" class="btn btn-ghost btn-xs" data-doc-copy>Copy</button></div><pre><code>${esc(c)}</code></pre></figure>`;
    case 'facts': return `<dl class="pk-doc-facts">${a.map(([k, v]) => `<div><dt>${webInline(k)}</dt><dd>${webInline(v)}</dd></div>`).join('')}</dl>`;
    case 'cards': return `<div class="pk-doc-cards">${a.map(([ic, title, text]) => `<div class="pk-doc-card"><span class="pk-doc-card-icon">${icon(ic, 18)}</span><strong>${webInline(title)}</strong><p>${webInline(text)}</p></div>`).join('')}</div>`;
    case 'try': return Sandbox.has(a) ? `<figure class="pk-doc-figure pk-doc-tryfig"><div class="pk-doc-sandbox" data-sandbox="${esc(a)}"></div>${c ? `<figcaption>${webInline(c)}</figcaption>` : ''}</figure>` : '';
    case 'showcase': return Show.has(a) ? `<figure class="pk-doc-figure"><div class="pk-doc-demo" data-showcase="${esc(a)}"></div>${c ? `<figcaption>${webInline(c)}</figcaption>` : ''}</figure>` : '';
    case 'figure': return '';
    case 'showme': return '';
    case 'open': {
      const target = OPEN_TO_PAGE[c && d ? `${a}:${d}` : a] || OPEN_TO_PAGE[`${a}:${d}`] || OPEN_TO_PAGE[a];
      if (!target || target === page.id || !Docs.get(target)) return '';
      return `<a class="btn btn-sm pk-doc-open-inline" href="${pageFile(target)}">${esc(Docs.get(target).title)} ${icon('arrowRight', 14)}</a>`;
    }
    case 'launch': return `<div class="pk-doc-launch is-web" role="list" aria-label="Type these in Spotlight">${a.map(([q, label]) => `<div class="pk-doc-launch-btn" role="listitem"><code>${esc(q.trim())}</code><span>${webInline(label)}</span></div>`).join('')}</div>`;
    case 'shortcuts': return shortcutsBlock(a);
    case 'map': return mapBlock();
    case 'aiskill': return AI_SKILL;
    default: throw new Error(`${page.id} #${at}: unknown block ${kind}`);
  }
}

function guideMarkup(page) {
  const text = WEB_TEXT[`${page.id}:guide`] || page.guide;
  if (!text || DROP_GUIDE.has(page.id)) return '';
  return `
      <div class="pk-doc-guide" data-guide>
        <div class="pk-doc-guide-bubble" role="note" aria-label="A tip from Kip"><p>${webInline(text)}</p><button type="button" class="pk-doc-guide-x" data-guide-close aria-label="Close Kip's tip" title="Close">${icon('close', 12)}</button></div>
        <div class="pk-doc-guide-peek">${KIP_GUIDE}</div>
      </div>`;
}

const groupTitle = (id) => Docs.GROUPS.find((g) => g.id === id)?.title || '';

const HIDDEN_HINT = /very old game/i;
/** The app's hidden word, checked by its hash so the word itself is not written here. */
const HIDDEN_WORD = '6c58bc00fea09c8d7fdb97c7b58741ad37bd7ba8e5c76d35076e3b57071b172b';
const hasHiddenWord = (text) => (String(text).toLowerCase().match(/[a-z]+/g) || []).some((w) => crypto.createHash('sha256').update(w).digest('hex') === HIDDEN_WORD);
function webBlocks(page, sec) {
  return sec.blocks.flatMap((b, i) => {
    // A hint at the app's hidden menu stays in the app: the public site never mentions it.
    if (HIDDEN_HINT.test(JSON.stringify(b))) return [];
    const over = WEB_TEXT[`${page.id}/${sec.id}#${i}`];
    if (over === undefined) return [[b, i]];
    if (b[0] === 'p') return [[['p', over], i]];
    if (b[0] === 'list' || b[0] === 'steps') return [[[b[0], over], i]];
    throw new Error(`WEB_TEXT ${page.id}/${sec.id}#${i} is a ${b[0]} block`);
  });
}

function article(page) {
  const { prev, next } = Docs.neighbours(page.id);
  const guide = guideMarkup(page);
  const hero = page.hero?.showcase && Show.has(page.hero.showcase)
    ? `<figure class="pk-doc-hero"><div class="pk-doc-demo" data-showcase="${esc(page.hero.showcase)}"></div>${page.hero.caption ? `<figcaption>${webInline(page.hero.caption)}</figcaption>` : ''}</figure>`
    : '';
  const sections = page.sections.map((s) => `
      <section class="pk-doc-sec" id="${esc(s.id)}" data-sec="${esc(s.id)}">
        <h2>${webInline(s.title)}</h2>
        ${webBlocks(page, s).map(([b, i]) => block(b, page, i)).join('')}
      </section>`).join('');
  const related = page.related.map((id) => Docs.get(id)).filter(Boolean);
  return `
      <header class="pk-doc-head${page.id === HOME ? ' is-home' : ''}">
        <div class="pk-doc-kicker">${esc(groupTitle(page.group))}${page.kicker && page.id !== HOME ? ` · ${esc(page.kicker)}` : ''}</div>
        <h1 class="pk-doc-title">${esc(page.title)}</h1>
        <p class="pk-doc-lead">${webInline(page.summary)}</p>
        ${guide ? `<div class="pk-doc-head-foot">${guide}</div>` : ''}
      </header>
      ${hero}
      ${sections}
      ${related.length ? `
        <section class="pk-doc-related" aria-label="Related pages">
          <h2>Keep exploring</h2>
          <div class="pk-doc-related-grid">${related.map((p) => `
            <a href="${pageFile(p.id)}" class="pk-doc-related-card"><span class="pk-doc-map-icon">${icon(p.icon, 16)}</span><span><strong>${esc(p.title)}</strong><span>${esc(p.kicker || '')}</span></span></a>`).join('')}
          </div>
        </section>` : ''}
      <nav class="pk-doc-pager" aria-label="Previous and next page">
        ${prev ? `<a href="${pageFile(prev.id)}" class="pk-doc-pager-link is-prev"><span>${icon('arrowLeft', 14)} Previous</span><strong>${esc(prev.title)}</strong></a>` : '<span></span>'}
        ${next ? `<a href="${pageFile(next.id)}" class="pk-doc-pager-link is-next"><span>Next ${icon('arrowRight', 14)}</span><strong>${esc(next.title)}</strong></a>` : '<span></span>'}
      </nav>`;
}

function railNav(current) {
  const groups = Docs.nav();
  const group = groups.find((g) => g.pages.some((p) => p.id === current));
  return {
    label: [group?.title, Docs.get(current)?.title].filter(Boolean).join(' › '),
    html: groups.map((g) => `
      <div class="pk-docs-navgroup${g === group ? ' is-open' : ''}" data-group="${esc(g.title)}">
        <div class="pk-docs-navgroup-title">${esc(g.title)}</div>
        <button type="button" class="pk-docs-navgroup-toggle" data-group-toggle aria-expanded="${g === group}">${esc(g.title)}</button>
        <div class="pk-docs-navgroup-pages">${g.pages.map((p) => `<a href="${pageFile(p.id)}" class="pk-docs-navlink${p.id === current ? ' is-active' : ''}"${p.id === current ? ' aria-current="page"' : ''}>${icon(p.icon, 15)}<span>${esc(p.title)}</span></a>`).join('')}</div>
      </div>`).join(''),
  };
}

function toc(page) {
  if (page.sections.length < 2) return '';
  return `<div class="pk-docs-toc-title">On this page</div>${page.sections.map((s) => `<a href="#${esc(s.id)}" class="pk-docs-toc-link" data-toc="${esc(s.id)}">${esc(plain(s.title))}</a>`).join('')}`;
}

const SEARCH_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/></svg>';
function docsBody(page) {
  const nav = railNav(page.id);
  return `
  <main id="main" class="docs-main">
    <section id="view-help" class="docs-view">
      <div class="pk-docs">
        <aside class="pk-docs-rail" aria-label="PolyKit Docs">
          <div class="pk-docs-brand">
            <img src="../assets/app/img/icon-96.png" alt="" class="pk-docs-brand-logo" width="30" height="30" />
            <div><strong>PolyKit Docs</strong><span>Every feature, explained</span></div>
          </div>
          <div class="pk-docs-bar">
            <button type="button" class="pk-docs-menu-btn" id="btn-help-menu" aria-expanded="false" aria-controls="help-docs-panel">
              <span>${esc(nav.label || 'Docs')}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
            </button>
            <button type="button" class="pk-docs-search-btn" id="btn-help-search" aria-label="Search the docs" title="Search the docs" aria-expanded="false">${SEARCH_ICON}</button>
          </div>
          <div class="pk-docs-search">
            ${SEARCH_ICON}
            <input type="search" id="help-search-input" class="pk-docs-search-input" placeholder="Search the docs" aria-label="Search the docs" autocomplete="off" spellcheck="false" />
            <button type="button" class="pk-docs-search-clear hidden" id="btn-help-search-clear" aria-label="Clear search">&times;</button>
          </div>
          <div class="pk-docs-panel" id="help-docs-panel">
            <nav class="pk-docs-nav" id="help-doc-nav" aria-label="Docs pages">${nav.html}</nav>
            <div class="pk-docs-results hidden" id="help-search-results" role="list"></div>
          </div>
        </aside>
        <article class="pk-docs-article" id="help-doc-article" data-page="${esc(page.id)}">${article(page)}</article>
        <aside class="pk-docs-toc" id="help-doc-toc" aria-label="On this page">${toc(page)}</aside>
      </div>
    </section>
  </main>`;
}

// The search index: the same words the app searches, as plain text.
function blockPlain(b) {
  const [kind, a, c] = b;
  if (['p', 'tip', 'note', 'warn'].includes(kind)) return [a, c].filter(Boolean);
  if (kind === 'steps' || kind === 'list') return a;
  if (kind === 'keys') return a.map((r) => r[1]);
  if (kind === 'table') return [...a, ...c.flat()];
  if (kind === 'facts') return a.flat();
  if (kind === 'cards') return a.map((x) => `${x[1]} ${x[2]}`);
  if (kind === 'launch') return a.map((x) => `${x[0]} ${x[1]}`);
  if (kind === 'showcase' || kind === 'try') return [c].filter(Boolean);
  if (kind === 'code') return [a].filter(Boolean);
  return [];
}

const pages = Docs.ordered();
for (const page of pages) {
  for (const s of page.sections) for (const [i, b] of s.blocks.entries()) if (!Docs.BLOCK_KINDS?.includes?.(b[0]) && !['map', 'p', 'steps', 'list', 'tip', 'note', 'warn', 'keys', 'table', 'facts', 'code', 'cards', 'showcase', 'figure', 'open', 'launch', 'shortcuts', 'try', 'showme', 'aiskill'].includes(b[0])) throw new Error(`${page.id}/${s.id}#${i}: unknown block`);
}
const index = pages.map((p) => ({
  id: p.id, url: pageFile(p.id), title: p.title, group: groupTitle(p.group), kicker: p.kicker || '', summary: plain(p.summary),
  keywords: p.keywords || [],
  sections: p.sections.map((s) => {
    const blocks = WEB_TEXT ? webBlocks(p, s).map(([b]) => b) : s.blocks;
    return { id: s.id, title: plain(s.title), text: blocks.flatMap(blockPlain).map(plain).join(' ') };
  }),
}));
write(path.join(ROOT, 'docs/search.json'), JSON.stringify(index));

// ------------------------------------------------------------------ the shared frame
const NAV_FEATURES = [
  ['Your day', [['today-board', 'Today'], ['kip', 'Kip'], ['pomodoro', 'Pomodoro'], ['tasks', 'Tasks'], ['calendar', 'Calendar']]],
  ['Study', [['study-hub', 'Study Hub'], ['daily-review', 'Daily Review'], ['notebook-cards', 'Cards from notes'], ['practice-exam', 'Exam Mode']]],
  ['Coursework', [['moodle-courses', 'Moodle courses'], ['offline-vault', 'Offline files'], ['assignments', 'Assignments'], ['quizzes-grades', 'Quizzes and grades']]],
  ['Power tools', [['spotlight', 'Spotlight'], ['keyboard-shortcuts', 'Shortcuts'], ['ai-mcp', 'AI and MCP'], ['addons', 'Addons']]],
];
for (const [, links] of NAV_FEATURES) for (const [id] of links) if (!Docs.get(id)) throw new Error(`nav: no docs page ${id}`);

const DOWNLOADS = {
  win: { label: 'Windows', file: `PolyKit-${VERSION}-Windows-x64-Setup.exe` },
  mac: { label: 'macOS', file: `PolyKit-${VERSION}-macOS-arm64.dmg` },
  linux: { label: 'Linux', file: `PolyKit-${VERSION}-Linux-x86_64.AppImage` },
};
const dl = (os) => `https://github.com/${REPO}/releases/download/v${VERSION}/${DOWNLOADS[os].file}`;
const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;

const ARROW = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const CHEV = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const SUN = '<svg class="i-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>';
const MOON = '<svg class="i-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/></svg>';
const GH = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1.8a10.2 10.2 0 00-3.2 19.9c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.2-3.4-1.2-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.6 1 1.6 1 .9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.6-1.4-2.3-.3-4.6-1.1-4.6-5a3.9 3.9 0 011-2.7 3.6 3.6 0 01.1-2.7s.9-.3 2.8 1a9.6 9.6 0 015.1 0c1.9-1.3 2.8-1 2.8-1 .6 1.4.2 2.4.1 2.7a3.9 3.9 0 011 2.7c0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.8v2.7c0 .3.2.6.7.5A10.2 10.2 0 0012 1.8z"/></svg>';

function siteNav(rel, active) {
  const mega = NAV_FEATURES.map(([title, links]) => `
          <div class="mega-col">
            <div class="mega-title">${esc(title)}</div>
            ${links.map(([id, label]) => `<a class="mega-link" href="${rel}docs/${pageFile(id) === './' ? '' : pageFile(id)}"><span class="mega-icon">${icon(Docs.get(id).icon, 16)}</span><span><strong>${esc(label)}</strong><small>${esc(Docs.get(id).kicker || '')}</small></span></a>`).join('')}
          </div>`).join('');
  const cur = (k) => (active === k ? ' aria-current="page"' : '');
  return `
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-nav" data-nav>
    <div class="wrap nav-row">
      <a class="brand" href="${rel}./" aria-label="PolyKit home"><img src="${rel}assets/app/img/icon-96.png" alt="" width="30" height="30" /><span>PolyKit</span></a>
      <nav class="nav-links" aria-label="Main">
        <div class="nav-item has-mega">
          <button type="button" class="nav-link" aria-expanded="false" aria-controls="mega-features" data-mega>Features ${CHEV}</button>
          <div class="mega" id="mega-features">
            <div class="mega-grid">${mega}
              <a class="mega-feature" href="${rel}whats-new.html">
                <span class="mega-feature-kicker">New in ${esc(VERSION)}</span>
                <strong>A rebuilt Settings page and backups of everything</strong>
                <span class="mega-feature-more">See what's new ${ARROW}</span>
              </a>
            </div>
          </div>
        </div>
        <a class="nav-link" href="${rel}docs/"${cur('docs')}>Docs</a>
        <a class="nav-link" href="${rel}whats-new.html"${cur('new')}>What's new</a>
        <a class="nav-link" href="https://github.com/${REPO}">GitHub</a>
      </nav>
      <div class="nav-end">
        <button type="button" class="icon-btn theme-btn" data-theme-toggle aria-label="Switch to light theme" title="Switch theme">${SUN}${MOON}</button>
        <a class="btn-pill btn-pill-primary nav-cta" href="${rel}#download">Download</a>
        <button type="button" class="icon-btn menu-btn" data-menu aria-expanded="false" aria-controls="phone-menu" aria-label="Open the menu"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
      </div>
    </div>
    <div class="phone-menu" id="phone-menu" hidden>
      <div class="wrap">
        ${NAV_FEATURES.map(([title, links]) => `<div class="phone-group"><div class="mega-title">${esc(title)}</div>${links.map(([id, label]) => `<a href="${rel}docs/${pageFile(id) === './' ? '' : pageFile(id)}">${esc(label)}</a>`).join('')}</div>`).join('')}
        <div class="phone-group"><div class="mega-title">PolyKit</div><a href="${rel}docs/">Docs</a><a href="${rel}whats-new.html">What's new</a><a href="https://github.com/${REPO}">GitHub</a></div>
      </div>
    </div>
  </header>`;
}

function siteFooter(rel) {
  return `
  <footer class="site-footer">
    <div class="wrap footer-grid">
      <div class="footer-brand">
        <a class="brand" href="${rel}./"><img src="${rel}assets/app/img/icon-96.png" alt="" width="30" height="30" /><span>PolyKit</span></a>
        <p>Your whole semester, in one warm workspace. Free and open source under GPL-3.0-only.</p>
      </div>
      <div class="footer-col"><div class="footer-title">Get PolyKit</div>
        <a href="${dl('win')}">Windows</a><a href="${dl('mac')}">macOS (Apple Silicon)</a><a href="${dl('linux')}">Linux (AppImage)</a><a href="${RELEASES_URL}">All downloads</a></div>
      <div class="footer-col"><div class="footer-title">Learn</div>
        <a href="${rel}docs/">Docs</a><a href="${rel}docs/setup.html">Set up your accounts</a><a href="${rel}docs/addon-guide.html">Build an addon</a><a href="${rel}whats-new.html">What's new</a></div>
      <div class="footer-col"><div class="footer-title">Project</div>
        <a href="https://github.com/${REPO}">Source code</a><a href="https://github.com/${REPO}/issues">Report a problem</a><a href="${rel}docs/privacy.html">Privacy and safety</a><a href="${rel}docs/licenses.html">Licenses</a></div>
    </div>
    <div class="wrap footer-base">
      <p>PolyKit is not made by or connected to Moodle. Moodle is a registered trademark of Moodle Pty Ltd.</p>
      <p>Version ${esc(VERSION)}</p>
    </div>
  </footer>`;
}

function layout({ title, description, rel, body, active = '', bodyClass = '', canonical = '', extraHead = '', scripts = '' }) {
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="color-scheme" content="dark light" />
  <meta name="theme-color" content="#141210" />
  <link rel="icon" href="${rel}assets/app/img/icon-96.png" />
  <link rel="canonical" href="${SITE_URL}${canonical}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:image" content="${SITE_URL}assets/img/og.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <script>document.documentElement.classList.add('js');try{var t=localStorage.getItem('pk-site-theme');if(!t&&matchMedia('(prefers-color-scheme: light)').matches)t='light';if(t)document.documentElement.dataset.theme=t;}catch(e){}</script>
  <link rel="preload" href="${rel}assets/app/fonts/newsreader-700.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="${rel}assets/app/fonts/plus-jakarta-sans-500.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="${rel}assets/app/app.css" />
  <link rel="stylesheet" href="${rel}assets/site.css" />${extraHead}
</head>
<body class="${bodyClass}">
${siteNav(rel, active)}
${body}
${siteFooter(rel)}
  <script src="${rel}assets/site.js" defer></script>${scripts}
</body>
</html>
`;
}

// ------------------------------------------------------------------ write the docs
for (const page of pages) {
  const file = page.id === HOME ? 'docs/index.html' : `docs/${page.id}.html`;
  const html = layout({
    title: page.id === HOME ? 'PolyKit Docs' : `${page.title} · PolyKit Docs`,
    description: plain(page.summary),
    rel: '../',
    body: docsBody(page),
    active: 'docs',
    bodyClass: 'is-docs',
    canonical: page.id === HOME ? 'docs/' : `docs/${page.id}.html`,
    scripts: '\n  <script src="../assets/app/demos.js" defer></script>\n  <script src="../assets/docs.js" defer></script>',
  });
  if (hasHiddenWord(html)) throw new Error(`${page.id}: has a word it must not`);
  write(path.join(ROOT, file), html);
}

// ------------------------------------------------------------------ What's new, from the release notes
async function releases() {
  const cache = path.join(TOOLS, 'releases.json');
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'polykit-site-build' } });
    if (!res.ok) throw new Error(String(res.status));
    const list = (await res.json()).filter((r) => !r.draft && !r.prerelease).map((r) => ({ tag: r.tag_name, date: r.published_at, url: r.html_url, body: r.body }));
    write(cache, JSON.stringify(list, null, 2));
    return list;
  } catch (e) {
    console.warn(`Releases from tools/releases.json (${e.message})`);
    return JSON.parse(read(cache));
  }
}

/** The small part of Markdown the release notes use. */
function md(src) {
  const inlineMd = (t) => esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
  const out = [];
  let list = null;
  const flush = () => { if (list) { out.push(`<ul>${list.map((li) => `<li>${inlineMd(li)}</li>`).join('')}</ul>`); list = null; } };
  for (const line of src.replace(/\r/g, '').split('\n')) {
    if (/^\s*[-*] /.test(line)) { (list ||= []).push(line.replace(/^\s*[-*] /, '')); continue; }
    flush();
    if (!line.trim()) continue;
    const h = line.match(/^(#{2,4}) (.*)$/);
    if (h) out.push(`<h${h[1].length + 1}>${inlineMd(h[2])}</h${h[1].length + 1}>`);
    else out.push(`<p>${inlineMd(line)}</p>`);
  }
  flush();
  return out.join('\n');
}

function releaseSections(body) {
  const text = body.replace(/\r/g, '');
  const lead = (text.match(/^\*\*(.+)\*\*\s*$/m) || [])[1] || '';
  const parts = text.split(/^## /m).slice(1).map((chunk) => {
    const [head, ...rest] = chunk.split('\n');
    return { title: head.trim(), body: rest.join('\n').split(/^### /m)[0] };
  }).filter((p) => !/^(install|downloads)$/i.test(p.title));
  return { lead, parts };
}

const rels = await releases();
const fmtDate = (iso) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
const releaseHtml = rels.map((r, i) => {
  const { lead, parts } = releaseSections(r.body || '');
  const v = r.tag.replace(/^v/, '');
  return `
      <article class="release${i === 0 ? ' is-latest' : ''}" id="v${esc(v)}">
        <aside class="release-meta">
          <h2 class="release-version"><span>PolyKit</span> ${esc(v)}</h2>
          <time datetime="${esc(r.date)}">${esc(fmtDate(r.date))}</time>
          ${i === 0 ? '<span class="release-badge">Latest</span>' : ''}
          <a class="release-link" href="${esc(r.url)}">Release on GitHub ${ARROW}</a>
        </aside>
        <div class="release-body">
          <p class="release-lead">${esc(lead)}</p>
          <div class="release-parts">${parts.map((p) => `
            <section class="release-part">
              <h3>${esc(p.title)}</h3>
              ${md(p.body)}
            </section>`).join('')}
          </div>
        </div>
      </article>`;
}).join('');

// ------------------------------------------------------------------ the hand-written pages
const fill = (s) => s
  .replaceAll('{{VERSION}}', esc(VERSION))
  .replaceAll('{{DL_WIN}}', dl('win'))
  .replaceAll('{{DL_MAC}}', dl('mac'))
  .replaceAll('{{DL_LINUX}}', dl('linux'))
  .replaceAll('{{DL_LINUX_TAR}}', `https://github.com/${REPO}/releases/download/v${VERSION}/PolyKit-${VERSION}-Linux-x64.tar.gz`)
  .replaceAll('{{RELEASES}}', RELEASES_URL)
  .replaceAll('{{REPO}}', `https://github.com/${REPO}`)
  .replaceAll('{{KIP}}', read(path.join(TOOLS, 'content/_kip.svg')))
  .replace(/\{\{KIP_SCENE:([a-z_]+):([a-z]+):(\d)\}\}/g, (_, pre, mood, lv) => kipScene(pre, mood, Number(lv)))
  .replaceAll('{{RELEASE_LIST}}', releaseHtml)
  .replaceAll('{{LATEST_DATE}}', esc(fmtDate(rels[0].date)))
  .replace(/\{\{ICON:([a-zA-Z]+)(?::(\d+))?\}\}/g, (_, n, s) => icon(n, Number(s) || 18))
  .replace(/\{\{KBD:([^}]+)\}\}/g, (_, a) => kbdFor(a))
  .replace(/\{\{ACTION:([^}]+)\}\}/g, (_, id) => kbdForAction(id));

const PAGES = [
  { src: 'home.html', out: 'index.html', title: 'PolyKit · Your whole semester, in one warm workspace', description: 'PolyKit is a free, open-source study app for students: classes, deadlines, notes that turn into flashcards, Pomodoro and a tiny CRT companion called Kip. It connects to Moodle too. For Windows, macOS and Linux.', rel: '', bodyClass: 'is-home', canonical: '', scripts: '\n  <script src="assets/home.js" defer></script>' },
  { src: 'whats-new.html', out: 'whats-new.html', title: "What's new in PolyKit", description: `Every change in PolyKit ${VERSION} and the releases before it.`, rel: '', active: 'new', bodyClass: 'is-news', canonical: 'whats-new.html' },
  { src: '404.html', out: '404.html', title: 'Page not found · PolyKit', description: 'This page is not here.', rel: '/polykit/', bodyClass: 'is-404', canonical: '' },
];
for (const p of PAGES) {
  const html = layout({ ...p, body: fill(read(path.join(TOOLS, 'content', p.src))) });
  if (hasHiddenWord(html) || /\{\{[A-Z_]+/.test(html)) throw new Error(`${p.out}: a placeholder or a word it must not have`);
  write(path.join(ROOT, p.out), html);
}

console.log(`Built PolyKit ${VERSION}: ${pages.length} docs pages, ${rels.length} releases, ${Show.ids().length} demos, ${Sandbox.ids().length} sandboxes.`);

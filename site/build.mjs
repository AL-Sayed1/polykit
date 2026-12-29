#!/usr/bin/env node
'use strict';

// Builds the PolyKit website and PolyKit Docs from a PolyKit source checkout (in CI, the latest published
// release tag; in PR checks, the PR checkout with --offline).
//
//   node site/build.mjs [--src <polykit-dir>] [--out <out-dir>] [--offline] [--store]
//
// On Windows the site offers the Microsoft Store first, from the build after the listing goes live. --store shows
// that version before then, for a look at it.

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { addonPages } from './addons.mjs';

const require = createRequire(import.meta.url);
const path = require('path');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const crypto = require('crypto');
const fs = require('fs');
const vm = require('vm');

const SITE_DIR = __dirname;
const MAIN_ROOT = path.resolve(SITE_DIR, '..');

function argVal(flag, fallback = null) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? path.resolve(process.argv[i + 1]) : fallback;
}

const SRC = argVal('--src', MAIN_ROOT);
const OUT = argVal('--out', path.join(MAIN_ROOT, 'dist-site'));
const OFFLINE = process.argv.includes('--offline');

const read = (p) => fs.readFileSync(p, 'utf8');
const write = (p, data) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, data);
};
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const copyDir = (from, to, filter = () => true) => {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from)) {
    const src = path.join(from, f);
    const dst = path.join(to, f);
    const st = fs.statSync(src);
    if (st.isDirectory()) copyDir(src, dst, filter);
    else if (filter(f)) fs.copyFileSync(src, dst);
  }
};

function requireFromSrcOrMain(rel) {
  const fromSrc = path.join(SRC, rel);
  if (fs.existsSync(fromSrc)) return require(fromSrc);
  return require(path.join(MAIN_ROOT, rel));
}

if (!fs.existsSync(path.join(SRC, 'src', 'shared', 'helpDocs.js'))) {
  console.error(`No PolyKit checkout at ${SRC}. Pass --src <path>.`);
  process.exit(1);
}

const pkg = JSON.parse(read(path.join(SRC, 'package.json')));
const VERSION = String(pkg.version || '').split(/[+-]/)[0];
if (!VERSION) throw new Error(`Missing version in ${path.join(SRC, 'package.json')}`);

const { parseVersion, compareVersions, repoFromPackage } = requireFromSrcOrMain('src/services/updates.js');
const Meta = requireFromSrcOrMain('src/shared/projectMeta.js');
const QuestionTypes = requireFromSrcOrMain('src/shared/questionTypes.js');
const repoInfo = repoFromPackage(pkg) || Meta.REPO;
const REPO = `${repoInfo.owner}/${repoInfo.repo}`;
const SITE_URL = Meta.REPO.siteUrl;

// ------------------------------------------------------------------ load the app's own showcase/kip/shortcut scripts
const indexHtmlPath = path.join(SRC, 'src', 'renderer', 'index.html');
const indexHtml = read(indexHtmlPath);
const indexScripts = [...indexHtml.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
const resolveAppScript = (rel) => {
  const fromSrc = path.join(SRC, 'src', rel);
  if (fs.existsSync(fromSrc)) return fromSrc;
  return path.join(MAIN_ROOT, 'src', rel);
};

// Scripts under renderer/kip* are taken only when the app loads them: a release has either the first Kip demo or this one.
const APP_JS = [
  'shared/escape.js', 'shared/projectMeta.js', 'shared/questionTypes.js', 'shared/mcpCatalog.js',
  'shared/views.js', 'shared/platform.js', 'shared/shortcuts.js', 'shared/bentoGrid.js',
  'renderer/core/icons.js', 'renderer/core/shortcutState.js', 'renderer/core/companionStorage.js',
  'renderer/kip/data.js', 'renderer/kip/levels.js',
  'renderer/kip/pixel.js', 'renderer/kip/icons.js', 'renderer/kip/looks.js', 'renderer/kip/extras.js', 'renderer/kip/wear.js', 'renderer/kip/faces.js',
  'renderer/kip/channels.js', 'renderer/kip/sprite.js', 'renderer/kip/art.js', 'renderer/kip/bubble.js', 'renderer/kip/outside.js',
  'renderer/kip/room.js', 'renderer/kip/life.js', 'renderer/kip/stage.js', 'renderer/kip/shelf.js', 'renderer/kipPet/body.js',
  'renderer/kipPet/poses.js', 'renderer/kipPet/petals.js',
  'renderer/spotlightRepeat.js', 'renderer/taskWhen.js', 'renderer/taskKind.js',
  'renderer/spotlightParser.js',
  'renderer/features/help/icons.js', 'renderer/features/help/showcase/stage.js',
  'renderer/features/help/showcase/kip.js', 'renderer/features/help/showcase/day.js', 'renderer/features/help/showcase/study.js',
  'renderer/features/help/showcase/notebooks.js', 'renderer/features/help/showcase/reader.js', 'renderer/features/help/showcase/coursework.js',
  'renderer/features/help/showcase/power.js', 'renderer/features/help/showcase/extra.js',
  'renderer/features/help/sandbox.js', 'renderer/features/help/sandboxes/basics.js',
  'renderer/features/spotlight/view.js',
].filter((rel) => !/^renderer\/(?:kip|task)/.test(rel) || indexScripts.includes(`./${rel.slice('renderer/'.length)}`));

// Verify every script present in SRC's index.html preserves its relative load order.
let prevIdx = -1;
for (const rel of APP_JS) {
  const htmlSrc = rel.startsWith('shared/') ? `../${rel}` : `./${rel.slice('renderer/'.length)}`;
  const at = indexScripts.indexOf(htmlSrc);
  if (at >= 0) {
    if (at < prevIdx) throw new Error(`APP_JS load order out of sync with index.html at ${rel}`);
    prevIdx = at;
  }
}

function patchAssets(code, file) {
  const out = code
    .replace(/const ASSET = '\.\.\/\.\.\/assets';/g, 'const ASSET = PK_ASSETS;')
    .replace(/src: '\.\.\/\.\.\/assets\/([^']+)'/g, "src: PK_ASSETS + '/$1'")
    .replace(/const DIR = '\.\.\/\.\.\/assets\/([^']+)';/g, "const DIR = PK_ASSETS + '/$1';")
    .replace(/="\.\.\/\.\.\/assets\//g, '="${PK_ASSETS}/');
  if (out.includes('../../assets')) throw new Error(`${file}: an asset path the build does not know how to move`);
  return out;
}

// Backwards-compatibility fallback only if building an older release tag that still contains `.pk-sd-p-banner`.
function legacyDayPatch(code, file) {
  if (file !== 'renderer/features/help/showcase/day.js' || !code.includes('pk-sd-p-banner')) return code;
  return code
    .replace(/\n\s*<div class="pk-sd-p-banner">[\s\S]*?<\/span>\n\s*<\/div>/, '')
    .replace("const banner = $('.pk-sd-p-banner');", "const banner = document.createElement('div');")
    .replace('const playBtn = banner.querySelector(\'[data-sd="play"]\');', "const playBtn = host.querySelector('.pk-sd-p-play');")
    .replace('play: stagePos(playBtn, world, { x: 640, y: 300 }),', 'play: (() => { const had = host.classList.contains(\'has-game\'); host.classList.add(\'has-game\'); const p = stagePos(playBtn, world, { x: 300, y: 420 }); host.classList.toggle(\'has-game\', had); return p; })(),');
}

const appSources = APP_JS.map((f) => {
  const abs = resolveAppScript(f);
  return { f, code: legacyDayPatch(patchAssets(read(abs), f), f) };
});

const bundleOf = (what, sources) => [
  `/* ${what}, built from the PolyKit app (GPL-3.0-only). Source: https://github.com/${REPO} */`,
  "var PK_ASSETS = (function () { try { return new URL('img', document.currentScript.src).href; } catch (e) { return 'assets/app/img'; } })();",
  ...sources.map(({ f, code }) => `/* ${f} */\n${code}`),
].join('\n');
write(path.join(OUT, 'assets/app/demos.js'), bundleOf('PolyKit docs demos', appSources));
// Only what draws Kip, for a page that has him and no demos.
const KIP_JS = ['pixel', 'looks', 'extras', 'wear', 'faces', 'channels', 'sprite', 'life'].map((f) => `renderer/kip/${f}.js`);
write(path.join(OUT, 'assets/app/kip.js'), bundleOf("PolyKit's Kip", appSources.filter(({ f }) => KIP_JS.includes(f))));

// Evaluate APP_JS in a lightweight Node vm context (zero jsdom needed).
const sandboxEnv = {
  console,
  PK_ASSETS: 'IMG',
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: () => {},
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  Promise,
  URL,
  Date,
  Math,
  JSON,
  document: {
    documentElement: { dataset: {}, classList: { add() {}, remove() {}, toggle() {} } },
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, appendChild() {}, querySelector: () => null, querySelectorAll: () => [] }),
  },
  navigator: { userAgent: 'node', platform: 'Win32' },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
};
sandboxEnv.window = sandboxEnv;
sandboxEnv.globalThis = sandboxEnv;
sandboxEnv.self = sandboxEnv;
vm.createContext(sandboxEnv);
for (const { f, code } of appSources) {
  try {
    vm.runInContext(code, sandboxEnv, { filename: f });
  } catch (e) {
    throw new Error(`${f} did not load: ${e.message}`);
  }
}

const Icons = sandboxEnv.PolyKitHelpIcons;
const Platform = sandboxEnv.PolyKitPlatform;
const Shortcuts = sandboxEnv.PolyKitShortcuts;
const Show = sandboxEnv.PolyKitHelpShowcase;
const Sandbox = sandboxEnv.PolyKitHelpSandbox;
const icon = (name, size) => Icons.svg(name, size);

// ------------------------------------------------------------------ CSS, fonts, and pictures
const cssFiles = [...indexHtml.matchAll(/<link rel="stylesheet" href="\.\/([^"]+\.css)"/g)].map((m) => m[1]);
let css = cssFiles.map((f) => `/* ${f} */\n${read(path.join(SRC, 'src/renderer', f))}`).join('\n');
css = css
  .replace(/url\((['"]?)\.\.\/\.\.\/assets\/fonts\//g, 'url($1fonts/')
  .replace(/url\((['"]?)\.\.\/\.\.\/\.\.\/assets\//g, 'url($1img/')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\n\s*\n+/g, '\n')
  .replace(/^\s+/gm, '');
if (/url\(['"]?\.\./.test(css)) throw new Error('app.css: an url() the build does not know how to move');
write(path.join(OUT, 'assets/app/app.css'), `/* PolyKit's own stylesheets (GPL-3.0-only), from https://github.com/${REPO} */\n${css}`);

copyDir(path.join(SRC, 'assets/fonts'), path.join(OUT, 'assets/app/fonts'), (f) => f.endsWith('.woff2'));
copyDir(path.join(SRC, 'assets/kip'), path.join(OUT, 'assets/app/img/kip'));
for (const dir of ['kip-pet', 'kip-pixel'].filter((d) => fs.existsSync(path.join(SRC, 'assets', d)))) copyDir(path.join(SRC, 'assets', dir), path.join(OUT, 'assets/app/img', dir));
fs.copyFileSync(path.join(SRC, 'assets/logo.svg'), path.join(OUT, 'assets/app/img/logo.svg'));

// Static site assets from main's site/ folder (never touching OUT/assets/media, where the trailer lives)
copyDir(path.join(SITE_DIR, 'assets'), path.join(OUT, 'assets'));
fs.copyFileSync(path.join(SITE_DIR, 'googlec92cc55088d81f41.html'), path.join(OUT, 'googlec92cc55088d81f41.html'));
fs.copyFileSync(path.join(SITE_DIR, 'favicon.ico'), path.join(OUT, 'favicon.ico'));
write(path.join(OUT, '.nojekyll'), '');

// ------------------------------------------------------------------ Load Help pages automatically in index.html order
const Docs = require(path.join(SRC, 'src', 'shared', 'helpDocs.js'));
global.PolyKitViews = require(path.join(SRC, 'src', 'shared', 'views.js'));
global.PolyKitProjectMeta = Meta;
global.PolyKitQuestionTypes = QuestionTypes;
global.PolyKitMcpCatalog = requireFromSrcOrMain('src/shared/mcpCatalog.js');
global.PolyKitHelpDocs = Docs;

const pagesDir = path.join(SRC, 'src', 'renderer', 'features', 'help', 'pages');
const diskPages = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.js')).sort();
const htmlPageOrder = indexScripts
  .filter((s) => s.startsWith('./features/help/pages/'))
  .map((s) => s.slice('./features/help/pages/'.length));
const orderedPageFiles = [
  ...htmlPageOrder.filter((f) => diskPages.includes(f)),
  ...diskPages.filter((f) => !htmlPageOrder.includes(f)),
];
for (const file of orderedPageFiles) {
  require(path.join(pagesDir, file));
}

// What only the website says (docs-extra.js), added to the release's own pages.
const DocsExtra = require('./docs-extra.js');
for (const { page, after, section } of DocsExtra.sections) Docs.addSections(page, [section], { after });
for (const { page, section, block: extra } of DocsExtra.notes) Docs.get(page)?.sections.find((s) => s.id === section)?.blocks.push(extra);

const HOME = 'welcome';
const pageFile = (id) => (id === HOME ? './' : `${id}.html`);

// Derive view -> docs page mapping from shared/views.js (plus Study Hub sub-sections).
const OPEN_TO_PAGE = {
  'study:practice': 'decks',
  'study:notes': 'notebooks',
  'study:overview': 'study-hub',
};
const FALLBACK_DOC_PAGES = {
  dashboard: 'today-board',
  tasks: 'tasks',
  calendar: 'calendar',
  study: 'study-hub',
  ide: 'ai-mcp',
  settings: 'settings',
  help: 'welcome',
};
for (const v of global.PolyKitViews.VIEWS || []) {
  OPEN_TO_PAGE[v.id] = v.docPage || FALLBACK_DOC_PAGES[v.id] || v.id;
}

const OS_OPEN = '\u0001';
const OS_MID = '\u0002';
const OS_END = '\u0003';
function webInline(text) {
  const marked = String(text ?? '').replace(/\{os:([^|{}]*)\|([^{}]*)\}/g, (_, a, b) => `${OS_OPEN}${a}${OS_MID}${b}${OS_END}`);
  const opts = {
    platform: 'win32',
    version: VERSION,
    keys: (accel) => accel,
    action: (id) => id,
    title: (id) => (Docs.get(id) ? Docs.get(id).title : id),
  };
  let html = Docs.inline(marked, opts);
  html = html.replace(new RegExp(`${OS_OPEN}([\\s\\S]*?)${OS_MID}([\\s\\S]*?)${OS_END}`, 'g'), '$1');
  html = html.replace(/<kbd class="pk-doc-kbd" data-kbd="([^"]+)">[^<]*<\/kbd>/g, (_, accel) => kbdFor(accel, 'pk-doc-kbd'));
  html = html.replace(/<kbd class="pk-doc-kbd" data-shortcut="([^"]+)">[^<]*<\/kbd>/g, (_, id) => kbdForAction(id, 'pk-doc-kbd'));
  html = html.replace(/<a href="#" class="pk-doc-link" data-doc-link="([a-z0-9-]+)"(?: data-doc-section="([a-z0-9-]+)")?>/g, (_, id, section) => `<a href="${pageFile(id)}${section ? `#${section}` : ''}" class="pk-doc-link">`);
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
const plain = (t) => Docs.plain(String(t ?? '').replace(/\{os:([^|{}]*)\|[^{}]*\}/g, '$1'), {
  version: VERSION,
  keys: (a) => fmtKeys(a, 'win'),
  action: (id) => actionKeys(id)?.win || id,
});

const SKILL_COMMANDS = require('../src/shared/projectMeta.js').aiSkillCommands(VERSION);
const AI_SKILL = `<div class="pk-doc-aiskill"><div class="pk-ai-skill">
  <p>Building an addon with AI? Copy the install command for
    <button type="button" data-copy="${esc(SKILL_COMMANDS.claude)}">Claude Code</button> or
    <button type="button" data-copy="${esc(SKILL_COMMANDS.other)}">another agent</button>.</p>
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
    case 'code': {
      const src = Docs.resolveTokens ? Docs.resolveTokens(c, { version: VERSION }) : c;
      return `<figure class="pk-doc-code"><div class="pk-doc-code-head"><span>${esc(a || 'code')}</span><button type="button" class="btn btn-ghost btn-xs" data-doc-copy>Copy</button></div><pre><code>${esc(src)}</code></pre></figure>`;
    }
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
    case 'official': return '<p><a class="btn btn-sm" href="../addons.html">See the Addons</a></p>';
    case 'aiskill': return AI_SKILL;
    default: throw new Error(`${page.id} #${at}: unknown block ${kind}`);
  }
}

function guideMarkup(page) {
  const text = page.webGuide || page.guide;
  if (!text) return '';
  return `
      <div class="pk-doc-guide" data-guide>
        <div class="pk-doc-guide-bubble" role="note" aria-label="A tip from Kip"><p>${webInline(text)}</p></div>
        <div class="pk-doc-guide-peek" data-kip-guide aria-hidden="true"></div>
      </div>`;
}

const groupTitle = (id) => Docs.GROUPS.find((g) => g.id === id)?.title || '';
const HIDDEN_HINT = /very old game/i;
const HIDDEN_WORD = '6c58bc00fea09c8d7fdb97c7b58741ad37bd7ba8e5c76d35076e3b57071b172b';
const hasHiddenWord = (text) => (String(text).toLowerCase().match(/[a-z]+/g) || []).some((w) => crypto.createHash('sha256').update(w).digest('hex') === HIDDEN_WORD);

function webBlocks(page, sec) {
  return sec.blocks.flatMap((b, i) => {
    if (HIDDEN_HINT.test(JSON.stringify(b))) return [];
    const meta = b[2] && typeof b[2] === 'object' && !Array.isArray(b[2]) ? b[2] : null;
    if (meta && meta.web !== undefined && ['p', 'list', 'steps'].includes(b[0])) {
      return [[[b[0], meta.web], i]];
    }
    return [[b, i]];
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

function blockPlain(b) {
  const [kind, a, c] = b;
  if (['p', 'tip', 'note', 'warn'].includes(kind)) return [a, typeof c === 'string' ? c : null].filter(Boolean);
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
const index = pages.map((p) => ({
  id: p.id, url: pageFile(p.id), title: p.title, group: groupTitle(p.group), kicker: p.kicker || '', summary: plain(p.summary),
  keywords: p.keywords || [],
  sections: p.sections.map((s) => {
    const blocks = webBlocks(p, s).map(([b]) => b);
    return { id: s.id, title: plain(s.title), text: blocks.flatMap(blockPlain).map(plain).join(' ') };
  }),
}));
write(path.join(OUT, 'docs/search.json'), JSON.stringify(index));

// ------------------------------------------------------------------ Shared site chrome & download URLs
const DOWNLOADS = {
  win: { label: 'Windows', file: Meta.RELEASE_ARTIFACTS.windowsSetup(VERSION) },
  mac: { label: 'macOS', file: Meta.RELEASE_ARTIFACTS.macDmg(VERSION, 'arm64') },
  linux: { label: 'Linux', file: Meta.RELEASE_ARTIFACTS.linuxAppImage(VERSION, 'x86_64') },
  linuxTar: { label: 'Linux .tar.gz', file: Meta.RELEASE_ARTIFACTS.linuxTarGz(VERSION, 'x64') },
};
const dl = (os) => `https://github.com/${REPO}/releases/download/v${VERSION}/${DOWNLOADS[os].file}`;
const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;

/** Read from main, not from the release being shown: the Store listing is newer than PolyKit 4.2.0's tag. */
const STORE = require(path.join(MAIN_ROOT, 'src', 'shared', 'projectMeta.js')).MICROSOFT_STORE;

/** Whether people can open the Store listing. When Microsoft does not answer, the site keeps what it shows now. */
async function storeIsLive() {
  if (process.argv.includes('--store')) return true;
  if (OFFLINE) return false;
  try {
    const res = await fetch(STORE.catalogUrl, { signal: AbortSignal.timeout(15000) });
    if (res.ok) return true;
    if (res.status === 404) return false;
    throw new Error(String(res.status));
  } catch (e) {
    const published = path.join(OUT, 'index.html');
    const kept = fs.existsSync(published) && read(published).includes(STORE.url);
    console.warn(`Microsoft Store not reached (${e.message}): the site ${kept ? 'keeps' : 'stays without'} the Store button`);
    return kept;
  }
}
const STORE_LIVE = await storeIsLive();
/** {{#STORE}}shown when the listing is live{{:STORE}}shown until then{{/STORE}} */
const storeBlocks = (s) => s.replace(/\{\{#STORE\}\}([\s\S]*?)(?:\{\{:STORE\}\}([\s\S]*?))?\{\{\/STORE\}\}/g, (_, live, before = '') => (STORE_LIVE ? live : before));

/** The Microsoft Store and GitHub pages open in a new tab. Links that download a file stay in this one. */
const newTabs = (html) => html.replace(/<a (?![^>]*\btarget=)([^>]*\bhref="(https:\/\/(?:apps\.microsoft\.com|github\.com)\/[^"]*)")/g,
  (tag, attrs, url) => (/\/releases\/(?:latest\/)?download\//.test(url) ? tag : `<a target="_blank" rel="noopener" ${attrs}`));

const ARROW = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const SUN = '<svg class="i-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>';
const MOON = '<svg class="i-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/></svg>';

function siteNav(rel, active) {
  const cur = (k) => (active === k ? ' aria-current="page"' : '');
  // Features and the downloads are sections of the home page: from any other page, the link has to go there first.
  const home = active === 'home' ? '' : rel || './';
  const links = [
    [`${home}#features`, 'Features', ''],
    [`${rel}docs/`, 'Docs', 'docs'],
    [`${rel}addons.html`, 'Addons', 'addons'],
    [`${rel}whats-new.html`, "What's new", 'new'],
    [`${home}#download`, 'Downloads', ''],
    [`https://github.com/${REPO}`, 'GitHub', ''],
  ];
  return `
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-nav" data-nav>
    <div class="wrap nav-row">
      <a class="brand" href="${rel}./" aria-label="PolyKit home"><img src="${rel}assets/app/img/icon-96.png" alt="" width="30" height="30" /><span>PolyKit</span></a>
      <nav class="nav-links" aria-label="Main">
        ${links.map(([href, label, k]) => `<a class="nav-link" href="${href}"${k ? cur(k) : ''}>${label}</a>`).join('\n        ')}
      </nav>
      <div class="nav-end">
        <button type="button" class="icon-btn theme-btn" data-theme-toggle aria-label="Switch to light theme" title="Switch theme">${SUN}${MOON}</button>
        <a class="btn-pill btn-pill-primary nav-cta" href="${home}#download">Download</a>
        <button type="button" class="icon-btn menu-btn" data-menu aria-expanded="false" aria-controls="phone-menu" aria-label="Open the menu"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
      </div>
    </div>
    <div class="phone-menu" id="phone-menu" hidden>
      <div class="wrap">
        <nav class="phone-group" aria-label="Menu">${links.map(([href, label, k]) => `<a href="${href}"${k ? cur(k) : ''}>${label}</a>`).join('')}</nav>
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
        <p>Your whole semester, in one warm workspace. Free and open source under ${esc(Meta.LICENSE)}.</p>
      </div>
      <div class="footer-col"><div class="footer-title">Get PolyKit</div>
        ${STORE_LIVE ? `<a href="${STORE.url}">Windows (Microsoft Store)</a><a href="${dl('win')}">Windows (installer)</a>` : `<a href="${dl('win')}">Windows</a>`}<a href="${dl('mac')}">macOS (Apple Silicon)</a><a href="${dl('linux')}">Linux (AppImage)</a><a href="${RELEASES_URL}">All downloads</a></div>
      <div class="footer-col"><div class="footer-title">Learn</div>
        <a href="${rel}docs/">Docs</a><a href="${rel}docs/setup.html">Set up your accounts</a><a href="${rel}addons.html">Addons</a><a href="${rel}docs/addon-guide.html">Build an addon</a><a href="${rel}whats-new.html">What's new</a></div>
      <div class="footer-col"><div class="footer-title">Project</div>
        <a href="https://github.com/${REPO}">Source code</a><a href="https://github.com/${REPO}/issues">Report a problem</a><a href="${rel}docs/privacy.html">Privacy and safety</a><a href="${rel}docs/licenses.html">Licenses</a></div>
    </div>
    <div class="wrap footer-base">
      <p>PolyKit is an open-source, LMS-agnostic desktop companion. Third-party LMS trademarks belong to their respective owners.</p>
      <p>Version ${esc(VERSION)}</p>
    </div>
  </footer>`;
}

// Browsers keep a file for ten minutes. Its hash in the address makes a page always load the scripts and styles it was
// built with, never one from before the last deploy.
const stamps = new Map();
function stamped(html, rel) {
  return html.replace(/((?:src|href|data-demos)=")([^":]*?)(assets\/[^"?]+\.(?:js|css))"/g, (all, attr, base, file) => {
    if (base !== rel) return all;
    if (!stamps.has(file)) stamps.set(file, crypto.createHash('sha256').update(fs.readFileSync(path.join(OUT, file))).digest('hex').slice(0, 10));
    return `${attr}${base}${file}?v=${stamps.get(file)}"`;
  });
}

function layout({ title, description, rel, body, active = '', bodyClass = '', canonical = '', extraHead = '', scripts = '', styles = [] }) {
  return stamped(newTabs(`<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="color-scheme" content="dark light" />
  <meta name="theme-color" content="#141210" />
  <link rel="icon" href="/polykit/favicon.ico" sizes="48x48" />
  <link rel="icon" type="image/png" href="/polykit/assets/app/img/icon-96.png" sizes="96x96" />
  <link rel="icon" type="image/png" href="/polykit/assets/app/img/icon-192.png" sizes="192x192" />
  <link rel="apple-touch-icon" href="/polykit/assets/app/img/apple-touch-icon.png" />
  <link rel="canonical" href="${SITE_URL}${canonical}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:image" content="${SITE_URL}assets/img/og.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <script>document.documentElement.classList.add('js');try{var t=localStorage.getItem('pk-site-theme');if(!t&&matchMedia('(prefers-color-scheme: light)').matches)t='light';if(t)document.documentElement.dataset.theme=t;}catch(e){}</script>
  <link rel="preload" href="${rel}assets/app/fonts/newsreader-700.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="${rel}assets/app/fonts/plus-jakarta-sans-500.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="${rel}assets/app/app.css" />${styles.map((f) => `
  <link rel="stylesheet" href="${rel}assets/${f}" />`).join('')}
  <link rel="stylesheet" href="${rel}assets/site.css" />${extraHead}
</head>
<body class="${bodyClass}">
${siteNav(rel, active)}
${body}
${siteFooter(rel)}
  <script src="${rel}assets/site.js" defer></script>${scripts}
</body>
</html>
`), rel);
}

// ------------------------------------------------------------------ Write docs and prune stale docs/*.html
const expectedDocs = new Set(['search.json']);
for (const page of pages) {
  const relFile = page.id === HOME ? 'index.html' : `${page.id}.html`;
  expectedDocs.add(relFile);
  const html = layout({
    title: page.id === HOME ? 'PolyKit Docs' : `${page.title} · PolyKit Docs`,
    description: plain(page.summary),
    rel: '../',
    body: docsBody(page),
    active: 'docs',
    bodyClass: 'is-docs',
    canonical: page.id === HOME ? 'docs/' : `docs/${page.id}.html`,
    scripts: '\n  <script src="../assets/app/demos.js" defer></script>\n  <script src="../assets/kip.js" defer></script>\n  <script src="../assets/docs.js" defer></script>',
  });
  if (hasHiddenWord(html)) throw new Error(`${page.id}: has a word it must not`);
  write(path.join(OUT, 'docs', relFile), html);
}
const docsOutDir = path.join(OUT, 'docs');
if (fs.existsSync(docsOutDir)) {
  for (const entry of fs.readdirSync(docsOutDir)) {
    if (entry.endsWith('.html') && !expectedDocs.has(entry)) {
      fs.rmSync(path.join(docsOutDir, entry), { force: true });
    }
  }
}

// ------------------------------------------------------------------ Releases (GitHub API when online, .github/release-notes offline)
function localReleases() {
  const dir = path.join(SRC, '.github', 'release-notes');
  if (!fs.existsSync(dir)) return [{ tag: `v${VERSION}`, date: new Date().toISOString(), url: RELEASES_URL, body: '' }];
  const list = fs.readdirSync(dir)
    .filter((f) => /^v\d+\.\d+\.\d+\.md$/.test(f))
    .map((f) => {
      const tag = f.replace(/\.md$/, '');
      const st = fs.statSync(path.join(dir, f));
      const body = read(path.join(dir, f))
        .split(/\r?\n/)
        .filter((line) => !hasHiddenWord(line))
        .join('\n');
      return {
        tag,
        date: st.mtime.toISOString(),
        url: `https://github.com/${REPO}/releases/tag/${tag}`,
        body,
      };
    })
    .sort((a, b) => compareVersions(b.tag, a.tag));
  return list.length ? list : [{ tag: `v${VERSION}`, date: new Date().toISOString(), url: RELEASES_URL, body: '' }];
}

async function releases() {
  if (OFFLINE) return localReleases();
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'polykit-site-build',
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers });
    if (!res.ok) throw new Error(String(res.status));
    const list = (await res.json())
      .filter((r) => r && !r.draft && !r.prerelease && parseVersion(r.tag_name))
      .map((r) => ({ tag: r.tag_name, date: r.published_at, url: r.html_url, body: r.body }))
      .sort((a, b) => compareVersions(b.tag, a.tag));
    if (!list.length) throw new Error('no published semver releases');
    return list;
  } catch (e) {
    console.warn(`Releases fallback to local notes (${e.message})`);
    return localReleases();
  }
}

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

// Official addons release on their own, so their catalog comes from main (like the site's templates), not the release,
// read the way the app reads it. A repository that cannot be reached fails the build rather than publishing half a page.
async function addonCatalog() {
  if (OFFLINE) return [];
  const { createAddonSources, pictureType, OFFICIAL_SOURCE } = require(path.join(MAIN_ROOT, 'src', 'services', 'addonSources.js'));
  const index = read(path.join(MAIN_ROOT, 'official-addons.json'));
  const sources = createAddonSources({
    appVersion: '999.0.0',
    fetchImpl: (url, options) => (url === OFFICIAL_SOURCE.url ? Promise.resolve({ ok: true, text: async () => index }) : fetch(url, options)),
  });
  const { addons, missing } = await sources.catalog();
  if (missing.length) throw new Error(`Addon lists unreachable: ${missing.join(', ')}`);
  const dir = path.join(OUT, 'assets', 'addons');
  for (const old of [dir, path.join(OUT, 'addons')]) fs.rmSync(old, { recursive: true, force: true });
  await Promise.all(addons.map(async (a) => {
    if (a.logo) write(path.join(dir, `${a.id}.png`), Buffer.from(a.logo.split(',')[1], 'base64'));
    a.pictures = await Promise.all(a.pictures.map(async (p, i) => {
      const bytes = await sources.picture(p);
      const type = pictureType(bytes).replace('image/', '');
      write(path.join(dir, `${a.id}-${i + 1}.${type}`), bytes);
      return { ...p, type };
    }));
  }));
  const { CATEGORIES } = require(path.join(MAIN_ROOT, 'src', 'shared', 'addonCategories.js'));
  return addons.sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
}

(async () => {
  const rels = await releases();
  const ADDONS = await addonCatalog();
  const AddonCategories = require(path.join(MAIN_ROOT, 'src', 'shared', 'addonCategories.js'));
  // The store is drawn by the app's own code and styles, as they are on main.
  globalThis.PolyKitIcons = require(path.join(MAIN_ROOT, 'src', 'renderer', 'core', 'icons.js'));
  const Addons = addonPages({ esc, icon, md, Pages: require(path.join(MAIN_ROOT, 'src', 'renderer', 'features', 'store', 'pages.js')) });
  write(path.join(OUT, 'assets', 'app', 'addon-store.css'), read(path.join(MAIN_ROOT, 'src', 'renderer', 'styles', '86-addon-store.css')));
  // The page's filter and its large pictures are the app's own.
  write(path.join(OUT, 'assets', 'app', 'addon-store.js'), ['shared/addonCategories.js', 'renderer/features/store/filter.js', 'renderer/features/store/viewer.js'].map((rel) => read(path.join(MAIN_ROOT, 'src', rel))).join('\n'));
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

  const licenseShort = Meta.LICENSE.replace(/-only$/i, '');
  const fill = (s) => storeBlocks(s)
    .replaceAll('{{STORE_URL}}', esc(STORE.url))
    .replaceAll('{{STORE_APP_URL}}', esc(`ms-windows-store://pdp/?ProductId=${STORE.id}`))
    .replaceAll('{{VERSION}}', esc(VERSION))
    .replaceAll('{{QUESTION_TYPE_COUNT}}', esc(String(QuestionTypes.QUESTION_TYPE_COUNT)))
    .replaceAll('{{LICENSE}}', esc(Meta.LICENSE))
    .replaceAll('{{LICENSE_SHORT}}', esc(licenseShort))
    .replaceAll('{{REPO_OWNER}}', esc(repoInfo.owner))
    .replaceAll('{{REPO_NAME}}', esc(repoInfo.repo))
    .replaceAll('{{REPO_SLUG}}', esc(REPO))
    .replaceAll('{{APPIMAGE_NAME}}', esc(DOWNLOADS.linux.file))
    .replaceAll('{{DL_WIN}}', dl('win'))
    .replaceAll('{{DL_MAC}}', dl('mac'))
    .replaceAll('{{DL_LINUX}}', dl('linux'))
    .replaceAll('{{DL_LINUX_TAR}}', dl('linuxTar'))
    .replaceAll('{{RELEASES}}', RELEASES_URL)
    .replaceAll('{{REPO}}', `https://github.com/${REPO}`)
    .replaceAll('{{RELEASE_LIST}}', releaseHtml)
    .replaceAll('{{ADDON_COUNT}}', esc(String(ADDONS.length)))
    .replaceAll('{{ADDON_DATA}}', Addons.data(ADDONS))
    .replaceAll('{{ADDON_FOUND}}', Addons.found(ADDONS))
    .replaceAll('{{ADDON_DISCOVER}}', Addons.discover(JSON.parse(read(path.join(MAIN_ROOT, 'official-addons.json'))).featured || [], ADDONS, AddonCategories.CATEGORIES))
    .replaceAll('{{LATEST_DATE}}', esc(fmtDate(rels[0].date)))
    .replace(/\{\{STORE_ICON:([a-z]+):(\d+)\}\}/g, (_, n, sz) => globalThis.PolyKitIcons.svg(n, Number(sz)))
    .replace(/\{\{ICON:([a-zA-Z]+)(?::(\d+))?\}\}/g, (_, n, sz) => icon(n, Number(sz) || 18))
    .replace(/\{\{KBD:([^}]+)\}\}/g, (_, a) => kbdFor(a))
    .replace(/\{\{ACTION:([^}]+)\}\}/g, (_, id) => kbdForAction(id));

  // The words for what the official addons add come from their own categories, so a new kind shows on the next build.
  const KIND_WORDS = { Miscellaneous: 'a few extras' };
  const kindList = AddonCategories.CATEGORIES.filter((c) => ADDONS.some((a) => a.category === c)).map((c) => KIND_WORDS[c] || c.toLowerCase());
  const addonKinds = kindList.length ? (kindList.length > 1 ? `${kindList.slice(0, -1).join(', ')} and ${kindList.at(-1)}` : kindList[0]) : 'new features';
  const addonKindsCap = addonKinds[0].toUpperCase() + addonKinds.slice(1);

  const KIP_SCRIPTS = (rel) => `\n  <script src="${rel}assets/app/kip.js" defer></script>\n  <script src="${rel}assets/kip.js" defer></script>`;
  const PAGES = [
    { src: 'addons.html', out: 'addons.html', title: 'Addons · PolyKit', description: `${addonKindsCap} for PolyKit, the free study app: see what each official addon adds, with pictures, and get it.`, rel: '', active: 'addons', bodyClass: 'is-addons', canonical: 'addons.html', styles: ['app/addon-store.css'], scripts: `${KIP_SCRIPTS('')}\n  <script src="assets/app/addon-store.js" defer></script>\n  <script src="assets/addons.js" defer></script>` },
    { src: 'home.html', out: 'index.html', title: 'PolyKit · Your whole semester, in one warm workspace', description: 'PolyKit is a free, open-source study app for students: classes, deadlines, notes that turn into flashcards, Pomodoro, LMS addons and a tiny CRT companion called Kip. For Windows, macOS and Linux.', rel: '', active: 'home', bodyClass: 'is-home', canonical: '', scripts: '\n  <script src="assets/kip.js" defer></script>\n  <script src="assets/home.js" defer></script>' },
    { src: 'whats-new.html', out: 'whats-new.html', title: "What's new in PolyKit", description: `Every change in PolyKit ${VERSION} and the releases before it.`, rel: '', active: 'new', bodyClass: 'is-news', canonical: 'whats-new.html' },
    // The README links here: GitHub allows neither new-tab links nor links that open an app.
    { src: 'store.html', out: 'store.html', title: 'PolyKit in the Microsoft Store', description: 'Opens PolyKit in the Microsoft Store.', rel: '', bodyClass: 'is-store', canonical: 'store.html', extraHead: '\n  <meta name="robots" content="noindex" />', scripts: `${KIP_SCRIPTS('')}\n  <script src="assets/store.js" defer></script>` },
    { src: '404.html', out: '404.html', title: 'Page not found · PolyKit', description: 'This page is not here.', rel: '/polykit/', bodyClass: 'is-404', canonical: '', scripts: KIP_SCRIPTS('/polykit/') },
  ];
  for (const p of PAGES) {
    const html = layout({ ...p, body: fill(read(path.join(SITE_DIR, 'content', p.src))) });
    if (hasHiddenWord(html) || /\{\{[A-Z_]+/.test(html)) throw new Error(`${p.out}: a placeholder or a word it must not have`);
    write(path.join(OUT, p.out), html);
  }
  for (const a of ADDONS) {
    const canonical = `addons/${a.id}.html`;
    const html = layout({ title: `${a.name} · PolyKit addon`, description: a.summary, rel: '../', active: 'addons', bodyClass: 'is-addon', canonical, body: Addons.page(a, ADDONS), styles: ['app/addon-store.css'], scripts: '\n  <script src="../assets/app/addon-store.js" defer></script>\n  <script src="../assets/addons.js" defer></script>' });
    if (hasHiddenWord(html)) throw new Error(`${canonical}: a word it must not have`);
    write(path.join(OUT, canonical), html);
  }

  console.log(`Built PolyKit ${VERSION}: ${pages.length} docs pages, ${rels.length} releases, ${Show.ids().length} demos, ${Sandbox.ids().length} sandboxes.`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

'use strict';

// Settings page: grouped sections, the side list built from them (one shows at a time), and rows that are macOS only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const { factory } = require('../../src/renderer/features/settings/layout');

const html = readSourceGroup('html');
const view = html.slice(html.indexOf('<section id="view-settings"'), html.indexOf('<section id="view-help"'));

test('every Settings card sits in its section, in order', () => {
  const expected = {
    Accounts: ['set-accounts-empty'],
    General: ['set-autostart-enabled', 'settings-win-bg-row', 'settings-topbar-row', 'settings-shortcuts-card'],
    Appearance: ['settings-theme-cards', 'settings-zoom-controls'],
    Notifications: ['settings-notifications-card'],
    Study: ['settings-study-card'],
    Calendar: ['set-timetable-card', 'set-ics-subscriptions-list'],
    Addons: ['set-addons-card', 'set-addon-file', 'btn-set-addons-store'],
    'Storage &amp; Data': ['settings-offline-card', 'btn-set-export', 'btn-set-import', 'btn-set-clear-all'],
    About: ['set-about-version', 'btn-set-show-data', 'btn-set-restart', 'btn-set-restart-safe'],
  };
  const parts = view.split('<section class="pk-set-section"').slice(1);
  const titles = parts.map((p) => p.match(/data-title="([^"]+)"/)[1]);
  // New sections and cards may be added anywhere; the known ones keep their section and their order.
  assert.deepEqual(titles.filter((t) => t in expected), Object.keys(expected));
  for (const [title, ids] of Object.entries(expected)) {
    for (const id of ids) assert.ok(parts[titles.indexOf(title)].includes(`id="${id}"`), `${id} is in ${title}`);
  }
});

function run(platform) {
  const element = (tag) => {
    const classes = new Set();
    const listeners = {};
    const el = { tag, value: '', children: [], dataset: {}, listeners, setAttribute() {} };
    el.classList = {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); },
      contains: (name) => classes.has(name),
    };
    el.addEventListener = (type, fn) => { listeners[type] = fn; };
    el.prepend = (child) => el.children.unshift(child);
    el.appendChild = (child) => el.children.push(child);
    el.querySelectorAll = () => [];
    return el;
  };
  const sections = ['Accounts', 'General'].map((title) => Object.assign(element('section'), { id: `set-sec-${title.toLowerCase()}`, dataset: { title } }));
  const page = Object.assign(element('div'), { ownerDocument: { createElement: element }, querySelectorAll: (q) => (q === '.pk-set-section' ? sections : []) });
  const topbar = element('div');
  factory({ polykit: { platform }, $: (id) => (id === 'view-settings' ? page : id === 'settings-topbar-row' ? topbar : null) });
  const shell = page.children.at(-1);
  const [side] = shell.children;
  const [searchBox, picker, nav] = side.children;
  const [search, clear] = searchBox.children;
  return { sections, topbar, picker, nav, search, clear };
}

test('each section gets a heading, a list entry and a dropdown option, and one shows at a time', () => {
  const { sections, nav, picker, search } = run('win32');
  assert.deepEqual(sections.map((s) => s.children[0].textContent), ['Accounts', 'General']);
  assert.deepEqual(nav.children.map((b) => b.textContent), ['Accounts', 'General']);
  assert.deepEqual(picker.children.map((o) => o.textContent), ['Accounts', 'General']);
  assert.equal(search.id, 'settings-search-input');
  const shown = () => sections.map((s) => s.classList.contains('is-current'));
  assert.deepEqual(shown(), [true, false]);
  nav.children[1].listeners.click();
  assert.deepEqual(shown(), [false, true]);
  picker.value = 'set-sec-accounts';
  picker.listeners.change();
  assert.deepEqual(shown(), [true, false]);
});

test('the clear button empties the search', () => {
  const { search, clear } = run('win32');
  search.value = 'zoom';
  search.listeners.input();
  assert.equal(clear.classList.contains('hidden'), false);
  clear.listeners.click();
  assert.equal(search.value, '');
  assert.equal(clear.classList.contains('hidden'), true);
});

test('the menu bar row is offered on macOS only', () => {
  assert.deepEqual(['darwin', 'win32', 'linux'].map((p) => run(p).topbar.classList.contains('hidden')), [false, true, true]);
});

test('every card and row of PolyKit in Settings has a name addons can stand next to', () => {
  const { SETTINGS_PLACES, SETTINGS_SECTIONS } = require('../../src/shared/projectMeta');
  const names = [...view.matchAll(/data-place="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...names].sort(), Object.keys(SETTINGS_PLACES).sort(), 'index.html and SETTINGS_PLACES name the same places, each once');
  // A new card or row needs one too: add data-place in index.html and what it is to SETTINGS_PLACES.
  const unnamed = [...view.matchAll(/<div class="(?:card|settings-row)[ "][^>]*>/g)].map((m) => m[0]).filter((tag) => !tag.includes('data-place='));
  assert.deepEqual(unnamed, []);
  for (const part of view.split('<section class="pk-set-section"').slice(1)) {
    const section = part.match(/id="set-sec-([^"]+)"/)[1];
    assert.ok(SETTINGS_SECTIONS.includes(section));
    for (const m of part.matchAll(/data-place="([^".]+)\./g)) assert.equal(m[1], section, 'a name starts with its section');
  }
});

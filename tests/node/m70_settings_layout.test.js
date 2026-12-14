'use strict';

// Settings page: grouped sections, the jump bar built from them, and rows that are macOS only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const { factory } = require('../../src/renderer/features/settings/layout');

const html = readSourceGroup('html');
const view = html.slice(html.indexOf('<section id="view-settings"'), html.indexOf('<section id="view-help"'));

test('every Settings card sits in its section, in order', () => {
  const expected = {
    Accounts: ['btn-set-moodle-save'],
    Addons: ['set-addons-card', 'set-addon-file', 'set-addons-list'],
    Calendar: ['set-timetable-card', 'set-ics-subscriptions-list'],
    Appearance: ['settings-theme-cards', 'settings-zoom-controls'],
    General: ['set-autostart-enabled', 'settings-win-bg-row', 'settings-topbar-row', 'settings-arcade-fs-row', 'settings-shortcuts-card'],
    Notifications: ['settings-notifications-card'],
    Study: ['settings-study-card', 'settings-coderunner-root'],
    'Storage &amp; Data': ['settings-offline-card', 'btn-set-clear-all'],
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
  const element = () => {
    const el = { value: '', children: [], hidden: false, dataset: {}, setAttribute() {}, addEventListener() {} };
    el.classList = { toggle: (_, on) => { el.hidden = on; } };
    el.prepend = (child) => el.children.unshift(child);
    el.appendChild = (child) => el.children.push(child);
    return el;
  };
  const sections = ['Accounts', 'General'].map((title) => Object.assign(element(), { dataset: { title } }));
  const page = Object.assign(element(), { ownerDocument: { createElement: element }, querySelectorAll: () => sections });
  const topbar = element();
  factory({ polykit: { platform }, $: (id) => (id === 'view-settings' ? page : topbar) });
  return { page, sections, topbar };
}

test('each section gets a heading and a jump button', () => {
  const { page, sections } = run('win32');
  assert.deepEqual(sections.map((s) => s.children[0].textContent), ['Accounts', 'General']);
  const bar = page.children[0].children;
  assert.deepEqual(bar.filter((el) => el.type === 'button').map((b) => b.textContent), ['Accounts', 'General']);
  assert.ok(bar.some((el) => el.id === 'settings-search-input'));
});

test('the menu bar row is offered on macOS only', () => {
  assert.deepEqual(['darwin', 'win32', 'linux'].map((p) => run(p).topbar.hidden), [false, true, true]);
});

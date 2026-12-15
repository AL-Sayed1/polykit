const test = require('node:test');
const assert = require('node:assert/strict');
const Pages = require('../../src/renderer/core/sidebarPages.js');

const DEFAULT = ['dashboard', 'tasks', 'calendar', 'moodle', 'study', 'ide'];

test('with nothing saved, the sidebar keeps its default order', () => {
  assert.deepEqual(Pages.arrange(DEFAULT, null), { order: DEFAULT, hidden: [] });
});

test('Today stays first and cannot be hidden, whatever was saved', () => {
  const r = Pages.arrange(DEFAULT, { order: ['study', 'dashboard', 'tasks'], hidden: ['dashboard', 'moodle'] });
  assert.equal(r.order[0], 'dashboard');
  assert.deepEqual(r.hidden, ['moodle']);
  assert.deepEqual(Pages.PINNED, ['dashboard']);
});

test('a saved order is followed, and a page it does not know goes after the page before it by default', () => {
  const r = Pages.arrange([...DEFAULT, 'kip-arcade'], { order: ['dashboard', 'study', 'tasks', 'calendar', 'moodle', 'ide'] });
  assert.deepEqual(r.order, ['dashboard', 'study', 'tasks', 'calendar', 'moodle', 'ide', 'kip-arcade']);
  const mid = Pages.arrange(['dashboard', 'tasks', 'grades', 'calendar'], { order: ['dashboard', 'calendar', 'tasks'] });
  assert.deepEqual(mid.order, ['dashboard', 'calendar', 'tasks', 'grades']);
});

test('saved ids that are not valid are dropped', () => {
  const r = Pages.cleanSaved({ order: ['tasks', 7, '../x', 'tasks', null], hidden: 'nope' });
  assert.deepEqual(r, { order: ['tasks'], hidden: [] });
  assert.deepEqual(Pages.cleanSaved('junk'), { order: [], hidden: [] });
});

test('pages that are away (an addon switched off) keep their place and their hidden state', () => {
  const saved = { order: ['dashboard', 'kip-arcade', 'tasks', 'calendar'], hidden: ['grades'] };
  const next = Pages.remember(saved, ['dashboard', 'calendar', 'tasks'], []);
  assert.deepEqual(next.order, ['dashboard', 'kip-arcade', 'calendar', 'tasks']);
  assert.deepEqual(next.hidden, ['grades']);
  // When the addon comes back, it is where it was.
  assert.deepEqual(Pages.arrange(['dashboard', 'tasks', 'calendar', 'kip-arcade'], next).order, ['dashboard', 'kip-arcade', 'calendar', 'tasks']);
});

test('move never goes in front of a pinned page, and Today never moves', () => {
  assert.deepEqual(Pages.move(DEFAULT, 'calendar', -1), ['dashboard', 'calendar', 'tasks', 'moodle', 'study', 'ide']);
  assert.equal(Pages.move(DEFAULT, 'tasks', -5), DEFAULT, 'already first after Today');
  assert.equal(Pages.move(DEFAULT, 'dashboard', 2), DEFAULT);
  assert.deepEqual(Pages.move(DEFAULT, 'tasks', 99), ['dashboard', 'calendar', 'moodle', 'study', 'ide', 'tasks']);
  assert.equal(Pages.move(DEFAULT, 'nope', 1), DEFAULT);
});

test('without a #sidebar-pages element there is nothing to run', () => {
  assert.equal(Pages.create({ doc: { getElementById: () => null } }), null);
  assert.equal(Pages.create({}), null);
});

test('reset restores the original sidebar order and unhides removed pages even after DOM reordering', () => {
  const { createDocument } = require('../../ai-skill/skills/polykit-addon/scripts/lib/dom.js');
  const doc = createDocument();
  const nav = doc.createElement('div');
  nav.id = 'sidebar-pages';
  for (const id of DEFAULT) {
    const btn = doc.createElement('button');
    btn.className = 'nav-btn';
    btn.dataset.nav = id;
    btn.dataset.navTitle = id;
    nav.appendChild(btn);
  }
  doc.body.appendChild(nav);

  const store = new Map();
  let removedKey = null;
  const prefs = {
    getJSON: (k, fb) => (store.has(k) ? JSON.parse(store.get(k)) : fb),
    setJSON: (k, v) => store.set(k, JSON.stringify(v)),
    remove: (k) => { removedKey = k; store.delete(k); },
  };
  const domOrder = () => [...nav.children].filter((el) => el.dataset?.nav).map((el) => el.dataset.nav);

  const ctrl = Pages.create({ doc, prefs });
  assert.deepEqual(domOrder(), DEFAULT);
  assert.equal(ctrl.movePage('study', -3), true);
  assert.equal(ctrl.removePage('calendar'), true);
  assert.notDeepEqual(domOrder(), DEFAULT);
  assert.deepEqual(ctrl.removed().map((r) => r.id), ['calendar']);

  ctrl.reset();
  assert.equal(removedKey, Pages.STORAGE_KEY);
  assert.deepEqual(ctrl.order(), DEFAULT);
  assert.deepEqual(ctrl.removed(), []);
  assert.deepEqual(domOrder(), DEFAULT);
  for (const btn of nav.children) {
    assert.equal(btn.hidden, false);
    assert.equal(btn.classList.contains('is-removed'), false);
  }
});

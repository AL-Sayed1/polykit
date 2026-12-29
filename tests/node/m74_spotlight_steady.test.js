'use strict';
// Spotlight stays put while you type: old file rows are kept until the new search answers, the list holds its
// height while it waits, and the sheet hangs from a fixed line.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { REPO_ROOT } = require('../shared/sourceTree');

const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

function loadView(reducedMotion = false) {
  const root = { matchMedia: () => ({ matches: reducedMotion }) };
  new Function('window', read('src/renderer/features/spotlight/view.js'))(root);
  return root.PolyKitSpotlightView;
}

/** A results box whose height follows the number of rows drawn into it. */
function fakeBox() {
  const animations = [];
  const box = {
    style: { height: '' },
    html: '',
    get firstElementChild() { return box.html ? {} : null; },
    get offsetHeight() { return parseInt(box.style.height, 10) || 40 * (box.html.match(/<i>/g) || []).length; },
    set innerHTML(v) { box.html = v; },
    getAnimations: () => [],
    animate: (frames) => animations.push(frames.map((f) => f.height)),
  };
  return { box, animations };
}

test('the list holds its height while searching and glides once results settle', () => {
  const view = loadView();
  const { box, animations } = fakeBox();
  view.applyResults(box, '<i><i><i>', false);
  assert.deepEqual(animations, [], 'the first draw does not animate');
  view.applyResults(box, '<i>', true);
  assert.equal(box.style.height, '120px');
  assert.deepEqual(animations, []);
  view.applyResults(box, '<i><i>', false);
  assert.equal(box.style.height, '');
  assert.deepEqual(animations, [['120px', '80px']]);
});

test('reduced motion resizes without animating', () => {
  const view = loadView(true);
  const { box, animations } = fakeBox();
  view.applyResults(box, '<i><i>', false);
  view.applyResults(box, '<i>', false);
  assert.deepEqual(animations, []);
});

// ---- the real feature, with the rows read through the headless query desktop Kip's panel uses ------------------
function loadSpotlight() {
  const els = new Map();
  const el = (id) => {
    if (!els.has(id)) {
      els.set(id, { value: '', textContent: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {}, contains: () => true }, addEventListener() {}, setAttribute() {}, replaceChildren() {}, focus() {} });
    }
    return els.get(id);
  };
  const searches = [];
  const vault = {
    search: (text) => new Promise((resolve) => searches.push({ text, resolve })),
  };
  const state = { moodleAuth: false, courses: [], todos: [], assignments: [], pomodoro: { config: { focus_minutes: 25, short_break_minutes: 5 } } };
  const appApi = { polykit: { vault }, $: el, state, VIEW_REGISTRY: { spotlightCommands: () => [{ label: 'Calendar', view: 'calendar' }] }, FEAT: {} };
  const before = { window: global.window, document: global.document };
  global.window = { PolyKitSpotlightView: loadView() };
  global.document = { addEventListener() {}, querySelectorAll: () => [] };
  const { factory } = require('../../src/renderer/features/spotlight.js');
  const feature = factory({ api: appApi, features: { tasks: require('../shared/taskModel').tasksFeature(appApi) } });
  return {
    feature,
    searches,
    restore: () => Object.assign(global, before),
  };
}

const hit = (filename) => ({ filename, ext: 'pdf', snippet: filename });
const answer = async (searches, hits) => {
  await new Promise((r) => setTimeout(r, 200));
  searches.at(-1).resolve({ hits });
};

test('typing on keeps the last file rows, marked stale, until the new search answers', async (t) => {
  const { feature, searches, restore } = loadSpotlight();
  t.after(restore);
  const first = await feature.queryHeadless('norm');
  assert.equal(first.pending, true);
  assert.deepEqual(first.items, []);
  assert.match(first.empty, /^Searching/);
  await answer(searches, [hit('normal-forms.pdf')]);
  await feature.moreHeadless(first.seq);

  const second = await feature.queryHeadless('normal');
  const kept = second.items.find((i) => i.filename === 'normal-forms.pdf');
  assert.ok(kept && kept.stale, 'the old row stays while searching');
  await answer(searches, []);
  const settled = await feature.moreHeadless(second.seq);
  assert.deepEqual(settled.items, [], 'and goes when the new search has nothing');
  assert.equal(settled.empty, 'No results');

  const scoped = await feature.queryHeadless('files: joins');
  assert.deepEqual(scoped.items, [], 'another scope never shows these rows');
});

test('the sheet hangs from the top with a capped list and honours reduced motion', () => {
  const css = read('src/renderer/styles/10-modals-spotlight.css');
  assert.match(css, /#spotlight-sheet \{\s*align-items: flex-start;\s*padding-top: clamp\(72px, 14vh, 130px\)/);
  assert.match(css, /max-height: min\(400px, calc\(100vh - 230px\)\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

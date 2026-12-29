'use strict';

// Everyday setup in the real app: a timetable whose rare options stay closed, cards from a pasted list, a task that
// repeats and has steps, a picture in an answer, and the one question about opening PolyKit at sign-in.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');
const { createHermeticEnv, runElectronSmoke, stageAddon } = require('./helpers/testEnv');

const HELPERS = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => document.querySelector(s);
  const all = (s) => [...document.querySelectorAll(s)];
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (!(v = await fn()) && Date.now() < end) await sleep(60); return v; };
  const shown = (el) => Boolean(el && el.offsetParent);
  const type = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const go = async (view) => { q('[data-nav="' + view + '"]').click(); await until(() => q('#view-' + view + '.active') || shown(q('#view-' + view))); await sleep(200); };
  const out = {};`;

async function inApp(body, { prepare } = {}) {
  const env = createHermeticEnv();
  try {
    prepare?.(env);
    const smoke = await runElectronSmoke({
      dataDir: env.dataDir,
      configPath: env.configPath,
      electronUserData: env.electronUserData,
      script: `(async () => {${HELPERS}\n${body}\nreturn out; })()`,
    });
    assert.ok(smoke.report, smoke.stderr);
    assert.deepEqual(smoke.report.pageErrors, []);
    assert.deepEqual(smoke.report.consoleErrors, []);
    return smoke.report.customResult;
  } finally {
    await env.cleanup();
  }
}

describe('Tier 3: everyday setup', () => {
  it('T3-ED-01: a class needs one short form, and alternating weeks stay closed until switched on', async () => {
    const r = await inApp(`
      await go('settings');
      window.PolyKitSettingsTimetable.render();
      out.moreBefore = shown(q('#btn-set-timetable-more'));
      q('#btn-set-timetable-open').click();
      await until(() => shown(q('[data-tt="save"]')));
      out.weeksInForm = all('.pk-tt-sheet').filter(shown).some((el) => /week a|alternating|holiday/i.test(el.innerText));
      type(q('[data-tt="code"]'), 'BIO 101');
      type(q('[data-tt="title"]'), 'Cell Biology');
      all('.pk-tt-meeting .pk-tt-day')[0].click();
      const times = all('.pk-tt-meeting input');
      type(times[0], '09:00'); type(times[1], '10:30');
      q('[data-tt="save"]').click();
      await until(() => shown(q('#btn-set-timetable-more')));
      out.moreAfter = shown(q('#btn-set-timetable-more'));
      q('#btn-set-timetable-more').click();
      await until(() => shown(q('[data-ttw="on-weeks"]')?.closest('label')));
      out.closed = ['weeks', 'term', 'holidays'].map((id) => shown(q('[data-ttw="' + id + '"]')));
      q('[data-ttw="on-weeks"]').click();
      await until(() => shown(q('[data-ttw="weeks"]')));
      out.opened = ['weeks', 'term', 'holidays'].map((id) => shown(q('[data-ttw="' + id + '"]')));
      q('[data-ttw="save"]').click();
      await until(() => /Week A now/.test(q('#set-timetable-meta')?.textContent || ''));
      out.meta = q('#set-timetable-meta').textContent;`);
    assert.equal(r.moreBefore, false, 'nothing extra before the first class');
    assert.equal(r.weeksInForm, false, 'the class form does not mention weeks or holidays');
    assert.equal(r.moreAfter, true);
    assert.deepEqual(r.closed, [false, false, false]);
    assert.deepEqual(r.opened, [true, false, false]);
    assert.match(r.meta, /Week A now/);
  });

  it('T3-ED-02: a pasted list becomes a deck, with its text kept as text', async () => {
    const r = await inApp(`
      await go('study');
      q('#study-tab-practice').click();
      const importButton = await until(() => [q('#btn-study-empty-import'), q('#btn-study-import')].find(shown));
      importButton.click();
      (await until(() => all('[role="menuitem"]').find((el) => /Paste/.test(el.textContent)))).click();
      await until(() => shown(q('[data-imp="text"]')));
      out.waits = [q('[data-imp="save"]').disabled, shown(q('[data-imp="separator"]'))];
      type(q('[data-imp="text"]'), 'mitochondria\\tmakes energy\\n<img src=x>\\tstays text\\nribosome\\tbuilds proteins');
      await until(() => !q('[data-imp="save"]').disabled);
      out.pictures = all('.pk-imp-preview img').length;
      type(q('[data-imp="name"]'), 'Cells');
      q('[data-imp="save"]').click();
      const deck = await until(async () => (await window.polykit.study.listDecks()).decks.find((d) => d.title === 'Cells'));
      out.cards = (await window.polykit.study.getDeck(deck.id)).deck.cards.map((c) => [c.prompt, c.answerText]);`);
    assert.deepEqual(r.waits, [true, false]);
    assert.equal(r.pictures, 0);
    assert.deepEqual(r.cards, [['mitochondria', 'makes energy'], ['<img src=x>', 'stays text'], ['ribosome', 'builds proteins']]);
  });

  it('T3-ED-03: a repeating task with steps makes its next one when it is finished', async () => {
    const r = await inApp(`
      const saved = async () => (await window.polykit.tasks.getState()).todos;
      await go('tasks');
      q('#btn-tasks-new').click();
      await until(() => shown(q('[data-tp-title]')));
      out.closed = [all('.pk-tp-add button').filter(shown).map((el) => el.textContent), all('.task-step-edit').length, shown(q('.task-repeat select'))];
      type(q('[data-tp-title]'), 'Lab report');
      for (const name of ['repeat', 'steps']) q('[data-tp-add="' + name + '"]').click();
      await until(() => q('.task-step-edit input[type="text"]'));
      type(q('.task-step-edit input[type="text"]'), '<b>Draw the graph</b>');
      q('[data-tp="add"]').click();
      const first = await until(async () => (await saved())[0]);
      (await until(() => q('[data-t-steps]'))).click();
      (await until(() => q('[data-t-step]'))).click();
      await until(async () => (await saved())[0].steps[0].done);
      out.bold = all('.task-steps b').length;
      out.stillOpen = (await saved())[0].completed;
      q('[data-t-toggle]').click();
      const both = await until(async () => { const t = await saved(); return t.length === 2 && t; });
      const next = both.find((t) => !t.completed);
      out.next = [next.title, next.steps.map((s) => s.done), Math.round((new Date(next.dueDate) - new Date(first.dueDate)) / 86400000)];`);
    assert.deepEqual(r.closed, [['Reminder', 'Repeat', 'Checklist', 'Link', 'Exam'], 0, false]);
    assert.equal(r.bold, 0, 'a step is shown as text');
    assert.equal(r.stillOpen, false, 'ticking every step does not finish the task');
    assert.deepEqual(r.next, ['Lab report', [false], 7]);
  });

  it('T3-ED-04: an answer picture shows with the answer only, and Today asks once about opening at sign-in', async () => {
    const r = await inApp(`
      const banner = () => q('#dash-connect-banners');
      (await until(() => q('[data-dismiss-lms-onboard]'))).click();
      (await until(() => q('[data-login-start="no"]'))).click();
      await until(() => !banner().innerHTML);
      const settings = await window.polykit.settings.get();
      out.login = [settings.autostart, settings.ask_autostart];
      await go('tasks');
      await go('dashboard');
      await sleep(400);
      out.askedAgain = Boolean(q('[data-login-start]'));

      const canvas = document.createElement('canvas');
      canvas.width = 40; canvas.height = 30;
      canvas.getContext('2d').fillRect(0, 0, 40, 30);
      const cards = [{ type: 'flashcard', prompt: 'Draw it', answerText: '', answerImage: canvas.toDataURL('image/png') }];
      const deck = (await window.polykit.study.createDeck({ title: 'Pictures', cards })).deck;
      await go('study');
      q('#study-tab-practice').click();
      (await until(() => q('[data-deck-id="' + deck.id + '"]'))).click();
      await until(() => q('.study-prompt-text')?.textContent === 'Draw it');
      await sleep(400); // opening a deck draws its first card twice in a row
      out.before = all('.is-answer-picture').filter(shown).length;
      q('#btn-practice-reveal').click();
      const picture = await until(() => { const img = q('.is-answer-picture img'); return img?.naturalWidth && img; });
      out.after = picture?.naturalWidth;`, { prepare: (env) => fs.rmSync(env.configPath, { force: true }) });
    assert.deepEqual(r.login, [false, false]);
    assert.equal(r.askedAgain, false);
    assert.equal(r.before, 0, 'the picture would give the answer away');
    assert.equal(r.after, 40);
  });

  it('T3-ED-05: redrawing Today while a button is pressed does not lose the click', async () => {
    const r = await inApp(`
      const demo = await until(() => window.demoAccount);
      demo.connected = true;
      const redraw = async () => { demo.render(); await sleep(120); };
      await redraw();
      const no = await until(() => q('[data-login-start="no"]'));
      for (let i = 0; i < 5; i += 1) await redraw();
      out.sameQuestion = no.isConnected && all('[data-login-start]').length === 2;
      no.click();
      await until(() => !q('[data-login-start]'));
      await redraw();
      out.gone = all('[data-login-start]').length;

      await go('settings');
      const manage = await until(() => q('[data-account-connect="demo-lms:account"]'));
      for (let i = 0; i < 5; i += 1) await redraw();
      out.sameButton = manage.isConnected;
      manage.click();
      await sleep(100);
      out.opened = demo.opened;
      demo.connected = false;
      await redraw();
      out.label = q('[data-account-connect="demo-lms:account"]').textContent;`, {
      prepare: (env) => {
        fs.rmSync(env.configPath, { force: true });
        stageAddon(env.dataDir, 'demo-lms', `window.PolyKitAddons.register('demo-lms', (api) => {
          const demo = window.demoAccount = { connected: false, opened: 0, render: () => api.render() };
          api.accounts.register({ id: 'account', label: 'Demo', description: 'A made-up account.', courses: true, isConnected: () => demo.connected, openConnect: async () => { demo.opened += 1; } });
        });`);
      },
    });
    assert.equal(r.sameQuestion, true);
    assert.equal(r.gone, 0);
    assert.equal(r.sameButton, true);
    assert.equal(r.opened, 1);
    assert.equal(r.label, 'Connect', 'a real change is still drawn');
  });

  it('T3-ED-06: a task made for an assignment in an older PolyKit opens it, or the quiz it is graded as', async () => {
    const r = await inApp(`
      await until(() => window.demoOpened);
      await go('tasks');
      out.opened = {};
      const linked = await until(async () => { const t = (await window.polykit.tasks.getState()).todos; return t.filter((x) => x.coursework).length === 2 && t; });
      for (const t of linked || []) {
        q('[data-t-open="' + t.id + '"]').click();
        window.demoOpened.length = 0;
        q('[data-tp="work"]')?.click();
        await sleep(150);
        out.opened[t.assignmentId] = window.demoOpened.slice();
      }
      out.dates = (linked || []).map((t) => t.dueDate);`, {
      prepare: (env) => {
        const store = require('../../src/services/todoStore').createTodoStore({ dataDir: env.dataDir });
        for (const [title, assignmentId] of [['Essay', 5], ['Unit quiz', 10], ['Gone', 99]]) store.createTodo({ title, assignmentId, dueDate: '2031-05-01' });
        stageAddon(env.dataDir, 'demo-lms', `window.PolyKitAddons.register('demo-lms', (api) => {
        window.demoOpened = [];
        api.coursework.registerProvider({
          id: 'demo-lms', label: 'Demo LMS', capabilities: ['assignments', 'assessments'],
          getData: (kind) => ({ assignments: [{ id: 5, title: 'Essay', courseId: 1 }], assessments: [{ id: 30, title: 'Unit quiz', courseId: 1, assignmentId: 10 }] })[kind] || [],
          openItem: ({ kind, id }) => window.demoOpened.push(kind + ' ' + id),
        });
      });`);
      },
    });
    assert.deepEqual(r.opened, { 5: ['assignments 5'], 10: ['assessments 30'], 99: [] });
    assert.deepEqual(r.dates, ['2031-05-01', '2031-05-01', '2031-05-01'], 'a course without a date leaves the person\'s own');
  });

  it('T3-ED-KIP: Kip wears what was picked for him in the welcome popup and in Help tips too', async () => {
    const custom = { phosphorTheme: 'mint', accessories: { glasses: true, headphones: false, grad_cap: true }, windowScene: 'auto' };
    const kip = { schemaVersion: 1, xp: 6000, level: 12, celebratedLevel: 12, custom };
    const out = await inApp(`
      const draw = window.PolyKitKipPortrait.portrait;
      const now = () => draw('happy').toDataURL();
      const same = async (sel) => (await until(() => q(sel + ' canvas'))).toDataURL() === now();
      out.dressed = now() !== draw('happy', { plain: true }).toDataURL();
      const before = now();
      out.invite = await same('.pk-docs-invite-kip');
      await go('help');
      out.tip = await same('.pk-doc-guide-peek');
      window.PolyKitKipLevels.saveKipCustomization({ phosphorTheme: 'amber', accessories: { glasses: false, headphones: true } }, 12);
      out.newLook = now() !== before;
      await go('dashboard');
      await go('help');
      out.changed = await same('.pk-doc-guide-peek');`,
    { prepare: (env) => fs.writeFileSync(`${env.dataDir}/companion.json`, JSON.stringify(kip)) });
    assert.deepEqual(out, { dressed: true, invite: true, tip: true, newLook: true, changed: true });
  });

  it('T3-ED-07: a card on Today keeps the size it was given, with and without something in it', async () => {
    const r = await inApp(`
      await go('dashboard');
      const rows = () => ['timetable', 'quick-tasks'].map((id) => q('.pk-bento-cell[data-widget="' + id + '"]').style.gridRow.split('span ')[1]).join();
      const box = () => q('#dash-weekly-courses');
      await until(() => q('.pk-tt-empty'));
      out.empty = [rows(), all('.pk-tt-blank span').length > 4, box().scrollHeight <= box().clientHeight];
      window.PolyKitSettingsTimetable.openClass();
      await until(() => shown(q('[data-tt="save"]')));
      type(q('[data-tt="code"]'), 'BIO 101');
      all('.pk-tt-meeting .pk-tt-day')[0].click();
      const times = all('.pk-tt-meeting input');
      type(times[0], '09:00'); type(times[1], '10:30');
      q('[data-tt="save"]').click();
      await until(() => q('#dash-weekly-courses .uni-tt-block'));
      out.filled = rows();`);
    assert.deepEqual(r, { empty: ['13,13', true, true], filled: '13,13' });
  });
});

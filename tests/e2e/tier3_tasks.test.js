'use strict';

// Tasks and Calendar in the real app: add, change, finish, delete and undo, one at a time and several at once, with the
// mouse and with the keyboard alone, for the person's own tasks, repeating ones and what a course addon supplies.
require('../shared/isolate');
const { describe } = require('node:test');
const assert = require('node:assert/strict');
const { it } = require('./helpers/shard');
const { createHermeticEnv, runElectronSmoke, stageAddon } = require('./helpers/testEnv');

const HELPERS = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => document.querySelector(s);
  const all = (s) => [...document.querySelectorAll(s)];
  const until = async (fn, ms = 6000) => { const end = Date.now() + ms; let v; while (!(v = await fn()) && Date.now() < end) await sleep(50); return v; };
  const shown = (el) => Boolean(el && el.offsetParent);
  const type = (el, value) => { el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const key = (name, extra = {}) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...extra }));
  const click = (el, extra = {}) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...extra }));
  const mod = window.polykit.platform === 'darwin' ? { metaKey: true } : { ctrlKey: true };
  const go = async (view) => { q('[data-nav="' + view + '"]').click(); await until(() => q('#view-' + view) && shown(q('#view-' + view))); await sleep(200); };
  const saved = async () => (await window.polykit.tasks.getState()).todos;
  const rows = () => all('#tasks-main-list [data-task-id]');
  const titles = () => rows().map((r) => r.querySelector('.task-title').textContent);
  const row = (title) => rows().find((r) => r.querySelector('.task-title').textContent === title);
  const undo = () => q('#toast .toast-action-btn').click();
  const button = (label, root = document) => [...root.querySelectorAll('button')].find((b) => shown(b) && b.textContent.trim() === label);
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const badge = () => Number(q('#nav-tasks-badge')?.textContent || 0);
  const out = {};`;

async function inApp(body, { prepare } = {}) {
  const env = createHermeticEnv();
  try {
    prepare?.(env);
    const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, script: `(async () => {${HELPERS}\n${body}\nreturn out; })()` });
    assert.ok(smoke.report, smoke.stderr);
    assert.ok(smoke.report.customResult, smoke.report.error || smoke.stderr);
    assert.deepEqual(smoke.report.pageErrors, []);
    assert.deepEqual(smoke.report.consoleErrors, []);
    return smoke.report.customResult;
  } finally {
    await env.cleanup();
  }
}

const ymd = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const seed = (tasks) => (env) => {
  const store = require('../../src/services/todoStore').createTodoStore({ dataDir: env.dataDir });
  for (const task of [...tasks].reverse()) store.createTodo(task);
};
const stageCourse = (env) => stageAddon(env.dataDir, 'campus', `window.PolyKitAddons.register('campus', (api) => {
  const at = (n) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(17, 0, 0, 0); return Math.floor(d / 1000); };
  const work = window.campusWork = [
    { id: 1, title: 'Essay', courseCode: 'EN5010', dueAt: at(2), status: 'pending' },
    { id: 2, title: 'Lab sheet', courseCode: 'IT6030', dueAt: at(4), status: 'pending' },
  ];
  window.campusOpened = [];
  api.coursework.registerProvider({ id: 'campus', label: 'Campus', capabilities: ['assignments'], getData: (kind) => (kind === 'assignments' ? work : []), openItem: (item) => window.campusOpened.push(item.id) });
});`);
/** What a person would call the same list: everything but the marks a save leaves. */
const SAME = '(list) => JSON.stringify(list.map(({ updatedAt, rev, seriesId, ...t }) => Object.entries(t).sort()))';

describe('Tier 3: Tasks and Calendar', () => {
  it('T3-TK-01: one typed line makes a task with its day, reminder and course; the panel changes everything else and saves by itself', async () => {
    const r = await inApp(`
      await go('tasks');
      const input = q('#tasks-add-input');
      type(input, 'Lab report tomorrow 5pm !high, remind me 1 day before');
      out.said = q('#tasks-add-said').textContent.replace(/\\s+/g, ' ').trim();
      q('#tasks-add').requestSubmit();
      await until(() => row('Lab report'));
      out.empty = input.value;
      out.focus = document.activeElement === input;
      row('Lab report').querySelector('.task-title').click();
      await until(() => shown(q('#task-panel')));
      type(q('[data-tp-notes]'), 'Use the template');
      type(q('[data-tp-title]'), 'Lab report 3');
      q('[data-tp-add="steps"]').click();
      const step = await until(() => q('#task-panel .task-step-edit input[type="text"], #task-panel .task-step-edit input:not([type="checkbox"])'));
      type(step, '<b>Draw</b>');
      await until(async () => (await saved())[0].steps?.length === 1);
      key('Escape');
      await until(() => !shown(q('#task-panel')));
      const [t] = await saved();
      out.task = [t.title, t.notes, t.dueDate === day(1), t.dueTime, t.priority, t.reminders, t.steps.map((s) => [s.text, s.done])];
      out.bold = all('#tasks-main-list b').length;
      out.back = document.activeElement?.dataset?.taskId === t.id;`);
    assert.match(r.said, /Due Tomorrow.*17:00/);
    assert.match(r.said, /High priority/);
    assert.deepEqual([r.empty, r.focus], ['', true], 'ready for the next one');
    assert.deepEqual(r.task, ['Lab report 3', 'Use the template', true, '17:00', 'high', [{ daysBefore: 1, time: '18:00' }], [['<b>Draw</b>', false]]]);
    assert.equal(r.bold, 0);
    assert.equal(r.back, true, 'closing the panel goes back to the row');
  });

  it('T3-TK-02: several at once, own tasks, a repeating one and coursework together; Undo brings back exactly what was there', async () => {
    const r = await inApp(`
      const same = ${SAME};
      await go('tasks');
      await until(() => rows().length === 5);
      const before = same(await saved());
      const listed = JSON.stringify(titles());
      const back = async () => { await until(async () => JSON.stringify(titles()) === listed && same(await saved()) === before); return [same(await saved()) === before, JSON.stringify(titles()) === listed]; };
      const pickAll = async () => { document.activeElement.blur(); click(rows()[0].querySelector('.task-title'), mod); click(rows()[4].querySelector('.task-title'), { shiftKey: true }); await sleep(50); };

      await pickAll();
      out.count = q('.pk-task-count').textContent;
      q('[data-bar="delete"]').click();
      await until(() => q('.pk-sheet'));
      out.asked = [q('.pk-sheet-title').textContent, q('.pk-sheet').textContent];
      out.safe = document.activeElement.textContent;
      key('Escape');
      await until(() => !q('.pk-sheet'));
      out.cancelled = same(await saved()) === before;
      q('[data-bar="delete"]').click();
      await until(() => q('.pk-sheet .pk-btn-danger'));
      q('.pk-sheet .pk-btn-danger').click();
      await until(() => rows().length === 2);
      out.stays = titles().sort();
      undo();
      out.deleteBack = await back();

      await pickAll();
      q('[data-bar="done"]').click();
      await until(() => rows().length === 1);
      out.nextOne = titles();
      out.done = (await saved()).filter((t) => t.completed).length;
      undo();
      out.finishBack = await back();

      await pickAll();
      q('[data-bar="plan"]').click();
      await until(() => q('.pk-popover, .pk-menu'));
      (button('Today', q('.pk-popover, .pk-menu')) || all('.pk-popover button, .pk-menu button').find((b) => /^(Do it )?today/i.test(b.textContent.trim()))).click();
      await until(async () => (await saved()).filter((t) => t.planDate === day(0)).length === 5);
      out.badge = badge();
      undo();
      out.planBack = await back();`, {
      prepare: (env) => {
        seed([
          { title: 'Read chapter 2', dueDate: ymd(1), notes: 'to page 40', planDate: ymd(1) },
          { title: 'Weekly quiz', dueDate: ymd(3), repeat: { every: 1, unit: 'week' }, reminders: [{ daysBefore: 1, time: '18:00' }] },
          { title: 'Call the library' },
        ])(env);
        stageCourse(env);
      },
    });
    assert.equal(r.count, '5 selected');
    assert.equal(r.asked[0], 'Delete 3 tasks?');
    assert.match(r.asked[1], /2 come from your courses and stay/);
    assert.match(r.asked[1], /stop repeating/);
    assert.equal(r.safe, 'Cancel');
    assert.equal(r.cancelled, true);
    assert.deepEqual(r.stays, ['Essay', 'Lab sheet']);
    assert.deepEqual(r.deleteBack, [true, true]);
    assert.deepEqual([r.nextOne, r.done], [['Weekly quiz'], 5], 'only the next one of the repeating task is left');
    assert.deepEqual(r.finishBack, [true, true]);
    assert.equal(r.badge, 5);
    assert.deepEqual(r.planBack, [true, true]);
  });

  it('T3-TK-03: the keyboard alone: go through the list, plan, open, finish, delete, undo, pick several', async () => {
    const r = await inApp(`
      await go('tasks');
      await until(() => rows().length === 3);
      rows().find((x) => x.tabIndex === 0).focus();
      const at = () => document.activeElement.querySelector?.('.task-title')?.textContent;
      out.first = at();
      key('ArrowDown'); out.second = at();
      key('End'); out.last = at();
      key('Home');
      key('t');
      await until(async () => (await saved()).find((t) => t.title === 'One').planDate === day(0));
      out.stays = await until(() => at() === 'One' && at());
      key('Enter');
      await until(() => shown(q('#task-panel')));
      out.inPanel = q('#task-panel').contains(document.activeElement);
      key('Escape');
      await until(() => !shown(q('#task-panel')));
      out.backOn = at();
      key('ArrowDown');
      key('Delete');
      await until(() => rows().length === 2);
      out.asked = Boolean(q('.pk-sheet'));
      out.next = await until(() => at());
      undo();
      await until(() => rows().length === 3);
      rows()[0].focus();
      key(' ');
      await until(() => rows().length === 2);
      out.finished = (await saved()).filter((t) => t.completed).map((t) => t.title);
      undo();
      await until(() => rows().length === 3);
      rows()[0].focus();
      key('a', mod);
      out.selected = q('.pk-task-count').textContent;
      key('Escape');
      out.cleared = shown(q('.pk-task-bar'));
      key('n', { ...mod, shiftKey: true, code: 'KeyN' });
      await until(() => shown(q('#task-panel')));
      out.typing = document.activeElement.matches('[data-tp-title]');
      type(q('[data-tp-title]'), 'Four friday');
      key('Enter');
      await until(async () => (await saved()).length === 4);
      const four = (await saved()).find((t) => t.title === 'Four friday');
      out.made = [four.dueDate, four.courseCode];
      q('#btn-tasks-new').click();
      type(q('[data-tp-title]'), 'Five friday');
      q('[data-tp="fill"]').click();
      out.filled = [q('[data-tp-title]').value, q('[data-tp="due"]').textContent];
      q('[data-tp="unfill"]').click();
      out.unfilled = [q('[data-tp-title]').value, q('[data-tp="due"]').textContent];`, {
      prepare: seed([{ title: 'One', dueDate: ymd(1) }, { title: 'Two', dueDate: ymd(2) }, { title: 'Three', dueDate: ymd(3) }]),
    });
    assert.deepEqual([r.first, r.second, r.last], ['One', 'Two', 'Three']);
    assert.deepEqual([r.stays, r.inPanel, r.backOn], ['One', true, 'One']);
    assert.equal(r.asked, false, 'one plain task goes at once, with Undo');
    assert.ok(r.next, 'the keyboard stays in the list');
    assert.deepEqual(r.finished, ['One']);
    assert.deepEqual([r.selected, r.cleared], ['3 selected', false]);
    assert.deepEqual([r.typing, r.made], [true, ['', '']], 'the form keeps a title as it was typed');
    assert.equal(r.filled[0], 'Five');
    assert.match(r.filled[1], /Fri/);
    assert.deepEqual(r.unfilled, ['Five friday', 'Set a date']);
  });

  it('T3-TK-04: coursework is a task by itself, follows its course, opens there, and is never deleted here', async () => {
    const r = await inApp(`
      await go('tasks');
      await until(() => rows().length === 2);
      out.stored = (await saved()).length;
      row('Essay').querySelector('.task-title').click();
      await until(() => shown(q('#task-panel')));
      out.panel = q('#task-panel').textContent.replace(/\\s+/g, ' ');
      out.due = Boolean(q('[data-tp="due"]'));
      out.del = Boolean(button('Delete', q('#task-panel')));
      q('[data-tp="work"]').click();
      await until(() => window.campusOpened.length);
      out.opened = window.campusOpened.map(String);
      type(q('[data-tp-notes]'), 'three sources');
      await until(async () => (await saved()).length === 1);
      await until(() => q('#task-panel').dataset.taskOpen === undefined || !q('#task-panel').dataset.taskOpen.startsWith('work:'));
      key('Escape');
      const [mine] = await saved();
      out.mine = [mine.title, mine.notes, mine.coursework.provider, rows().length];
      window.campusWork[0].dueAt += 86400;
      window.PolyKitAddonSlots.refresh?.();
      await go('dashboard'); await go('tasks');
      out.moved = await until(async () => (await saved())[0].dueDate === day(3));
      window.campusWork[0].status = 'submitted';
      await go('dashboard'); await go('tasks');
      out.handedIn = await until(async () => (await saved())[0].completed);
      await until(() => rows().length === 1);
      out.left = titles();`, { prepare: stageCourse });
    assert.equal(r.stored, 0, 'nothing is copied until something is added to it');
    assert.match(r.panel, /in Campus/);
    assert.deepEqual([r.due, r.del, r.opened], [false, false, ['1']]);
    assert.deepEqual(r.mine, ['Essay', 'three sources', 'campus', 2]);
    assert.deepEqual([r.moved, r.handedIn, r.left], [true, true, ['Lab sheet']]);
  });

  it('T3-TK-05: Calendar, Today, the sidebar and Tasks show the same tasks, and dragging one to another day moves it', async () => {
    const r = await inApp(`
      const drop = async (from, to) => {
        const dataTransfer = new DataTransfer();
        const fire = (el, name) => el.dispatchEvent(new DragEvent(name, { bubbles: true, cancelable: true, dataTransfer }));
        fire(from, 'dragstart'); await sleep(50); fire(to, 'dragenter'); fire(to, 'dragover'); fire(to, 'drop'); fire(from, 'dragend');
      };
      await go('tasks');
      await until(() => rows().length === 3);
      out.today = (await until(() => badge() && [badge(), q('#tasks-summary').textContent])).concat(all('.pk-week-day').map((d) => d.getAttribute('aria-label'))[0]);
      await go('dashboard');
      out.quick = all('#dash-todo-list [data-task-id] .task-title').map((el) => el.firstChild.textContent);
      await go('calendar');
      button('Month').click();
      const chip = () => all('#cal-main-stage [data-task-id]').find((el) => /Poster/.test(el.textContent));
      await until(chip);
      const target = q('#cal-main-stage [data-drop-day="' + day(1) + '"]') || q('#cal-main-stage [data-drop-day="' + day(-1) + '"]');
      out.to = target.dataset.dropDay;
      await drop(chip(), target);
      out.moved = await until(async () => (await saved()).find((t) => t.title === 'Poster').dueDate === target.dataset.dropDay);
      undo();
      out.back = await until(async () => (await saved()).find((t) => t.title === 'Poster').dueDate === day(0));
      type(q('#cal-add-input'), 'Buy paper');
      q('#cal-add').requestSubmit();
      const made = await until(async () => (await saved()).find((t) => t.title === 'Buy paper'));
      out.made = made.dueDate === day(0);`, {
      prepare: seed([{ title: 'Late one', dueDate: ymd(-1) }, { title: 'Poster', dueDate: ymd(0) }, { title: 'Later', dueDate: ymd(5) }]),
    });
    assert.equal(r.today[0], 2);
    assert.match(r.today[1], /1 for today.*1 overdue.*3 to do/);
    assert.match(r.today[2], /1 due/);
    assert.deepEqual(r.quick, ['Late one', 'Poster', 'Later']);
    assert.deepEqual([r.moved, r.back, r.made], [true, true, true], `dragged to ${r.to}`);
  });

  it('T3-TK-06: a change made elsewhere while the panel is open is never overwritten', async () => {
    const r = await inApp(`
      await go('tasks');
      await until(() => rows().length === 1);
      row('Shared').querySelector('.task-title').click();
      await until(() => shown(q('#task-panel')));
      const [t] = await saved();
      await window.polykit.tasks.update(t.id, { notes: 'from the other computer' });
      type(q('[data-tp-notes]'), 'typed here');
      await sleep(1200);
      out.kept = (await saved())[0].notes;
      out.bar = q('#task-panel').textContent;`, { prepare: seed([{ title: 'Shared' }]) });
    assert.equal(r.kept, 'from the other computer');
    assert.match(r.bar, /changed elsewhere/);
  });

  it('T3-TK-07: in the smallest window the week shows every course code whole, also in a class of 50 or 30 minutes and in two at once', async () => {
    const course = (subject, courseNumber, days, beginTime, endTime) => ({ id: subject + courseNumber, subject, courseNumber, title: subject, instructor: '', meetings: [{ days, beginTime, endTime, building: '', room: '', locationLabel: 'B25 25.104' }] });
    const schedule = { term: 'S1', courses: [course('IT', '6011', ['SUN', 'TUE'], '0900', '0950'), course('EN', '5010', ['MON', 'WED'], '1000', '1120'), course('MATH', '1010', ['THU', 'FRI'], '0900', '0950'), course('ICT', '3001', ['THU'], '0915', '1005'), course('EN', '5011', ['SAT'], '1000', '1030')] };
    const r = await inApp(`
      await go('calendar');
      button('Week').click();
      await until(() => q('.pk-cp-week'));
      const cut = async (width) => {
        window.resizeTo(width, 620);
        await until(() => Math.abs(window.outerWidth - width) < 3);
        await sleep(400);
        return all('.pk-cp-block.is-code').filter((block) => {
          const text = document.createRange();
          text.selectNodeContents(block.querySelector('b'));
          const box = block.getBoundingClientRect();
          return [...text.getClientRects()].some((line) => line.right > box.right || line.bottom > box.bottom);
        }).map((block) => block.title + ' at ' + width);
      };
      out.small = await cut(780);
      out.wider = await cut(1100);
      out.codes = all('.pk-cp-block.is-code b').map((b) => b.textContent.replace(' ', '')).sort();`, { prepare: (env) => env.seedSharedData({ schedule }) });
    assert.deepEqual([r.small, r.wider], [[], []]);
    assert.deepEqual(r.codes, ['EN5010', 'EN5010', 'EN5011', 'ICT3001', 'IT6011', 'IT6011', 'MATH1010', 'MATH1010']);
  });
});
